/*
 * ほしのぼり — タイムアタック（うでだめし。spec §8）。KG.Learn.DRILLS の固定種目を、0.01 秒まで計る。
 * 毎回同じ中身（順番だけシャッフル）なので、日をまたいで正直に比べられる数字になる。
 *
 * 流れ：「よーい」（その種目の決まった1問が出ている。計らない・記録しない）→ それに答えた瞬間に計時開始 →
 *       全問（1問＝階段1段）→ ゴール（0.85 秒。式バーは空）→ 結果のカードと同時に、次の「よーい」の1問（答えると もう1回）。
 *       カードが出てから 0.7 秒は受け付けない。たたき続けている間は延ばす（のっている子ほど、記録を見のがしていた）。
 * タイム ＝ 1問目が出てから最後の1打まで。ミスは足さない（打ち直しの時間そのものが損）。答えを見たら +3 秒。
 * 途中で止まった回（一時停止・画面をはなれた・30 秒さわらない）は無かったことにして「よーい」にもどす（記録を汚さない）。
 * 各問は KG.Learn.report にも渡す（まちがえた式は、本編で くもり星になって もどってくる）。全体は KG.Learn.reportDrill。
 * ゴーストは自分のベストの回（1問ごとの通過タイム。collect.js が控える）。
 *
 * 判定と光らせ方は本編（game.js）と同じ決まり（ARCHITECTURE 13.2）。絵は drillview.js、結果のカードは home.js。
 * DOM に依存しない（絵・音・DOM は NB.DrillView / NB.Sfx / NB.UI / NB.Home の受け皿に流す）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var T, L, C, S, I, tx, Sfx, UI, V, Home, P;

  var D = {
    state: 'off',                // 'off' | 'ready'（よーい）| 'run'（計っている）| 'end'（結果。よーいの1問が出ている）
    id: null, def: null, name: '', n: 0,
    list: [], warm: null, i: 0,
    item: null, judge: null,
    shownAt: 0, firstKeyAt: null, idleFrom: 0, inputGt: 0, gt: 0,
    revealed: false, assisted: false, nudged: false,
    t0: 0, penalty: 0, misses: 0, reveals: 0, splits: [],
    ghost: null, bestMs: null, target: null,
    guardUntil: 0, guardMax: 0, result: null, runs: 0, lastDiff: null,
    armAt: 0, lastKey: null,     // ゴールのあと、次の「よーい」を出す時刻と、さいごに答えた式
    passed: false,               // 「ベストを ぬいた！」を出した（1回だけ）
    clean: 0,                    // 初回で正解した数
  };

  function ev(type, extra) { I.ev(type, extra); }
  function learn() { return S.profile.learn; }

  function present(p, mode, now) {
    D.item = { p: p, par: L.par(learn(), p), kind: 'drill', timed: false, light: false, first: true, last: false, preview: [] };
    D.judge = KG.Judge.create(p);
    D.shownAt = now;
    D.firstKeyAt = null;
    D.idleFrom = D.gt;
    D.inputGt = D.gt;
    D.revealed = false;
    D.assisted = false;
    D.nudged = false;
    UI.showProblem(D.item, mode);
    ev('problem', { key: p.key, text: p.text, tier: p.tier, skill: p.skill, kind: D.state === 'run' ? 'drill' : 'drillwarm', timed: false });
  }

  // 「よーい」：問題を並べなおして、決まった1問（その種目のいちばん上の式）を出す
  // lastKey = 直前に答えた式（ゴールの直後）。よーいの1問がそれと同じなら、次の式にする（答えたのに同じ式が残って見えないように）
  function arm(now, state, lastKey) {
    var rng = S.rng || Math.random;
    D.list = L.drill(learn(), D.id, rng);
    var def = L.drill(learn(), D.id, function () { return 0.9999999; });       // 並べかえなし＝種目の定義の順
    D.warm = lastKey && def.length > 1 && def[0].key === lastKey ? def[1] : def[0];
    // よーいの1問が、そのまま計る1問目にならないようにする（同じ式を続けて出さない）
    if (D.list.length > 1 && D.list[0].key === D.warm.key) { var t = D.list[0]; D.list[0] = D.list[1]; D.list[1] = t; }
    D.state = state;
    D.i = 0;
    D.splits = [];
    D.penalty = 0; D.misses = 0; D.reveals = 0; D.clean = 0;
    D.lastDiff = null;
    D.passed = false;
    var sm = null;
    try { sm = L.summary(learn(), Date.now()).drills.filter(function (x) { return x.id === D.id; })[0]; } catch (e) { sm = null; }
    D.bestMs = sm && sm.best ? sm.best : null;
    D.ghost = C.drillGhost(S.save, D.id, D.n, D.bestMs);
    D.target = C.nextGoal(D.def, D.bestMs);
    present(D.warm, 'swap', now);
  }

  // 種目を開く（hub.js から）
  function open(id, now) {
    var def = null;
    L.DRILLS.forEach(function (x) { if (x.id === id) def = x; });
    if (!def) return false;
    D.id = id; D.def = def; D.name = def.name; D.n = def.n;
    D.result = null; D.runs = 0;
    D.guardUntil = now + 350;
    arm(now, 'ready');
    V.reset(D);
    Sfx.startBgm(1);
    Sfx.calm();
    Sfx.drillReady();                // よーい
    ev('drill', { id: id, n: D.n, best: D.bestMs });
    return true;
  }

  function close() {
    D.state = 'off';
    D.item = null;
    D.judge = null;
    D.armAt = 0;
    UI.clearProblem();
    V.clear();
    I.padOn(true);
  }

  function accepting(now) {
    return D.state !== 'off' && !!D.item && !!D.judge && !P.paused && !S.padOff && now >= D.guardUntil && now >= D.judge.ignoreUntil && !D.judge.done;
  }

  // ------------------------------------------------------------------ 正解

  function correct(now, key) {
    var p = D.item.p, j = D.judge;
    if (D.state !== 'run') {
      // 「よーい」の1問に答えた：ここから計る
      if (!S.sessionOpen) { L.startSession(learn(), Date.now()); S.sessionOpen = true; }
      if (D.state === 'end') { Home.drillEnd(null); V.reset(D); }
      D.state = 'run';
      D.t0 = now;
      D.runs++;
      Sfx.drillGo();
      V.go();
      I.setScene('drill');
      ev('drillstart', { id: D.id });
      present(D.list[0], 'swap', now);
      return;
    }
    var ms = now - D.shownAt;
    var clean = j.misses === 0 && !D.revealed;
    // （よそ見1回を「にがて」にしない決まりは、エンジンが持っている。ARCHITECTURE 13.1 の report().idle）
    var rep = L.report(learn(), p, {
      ms: ms, firstKeyMs: D.firstKeyAt != null ? D.firstKeyAt - D.shownAt : ms,
      misses: j.misses, revealed: D.revealed, assisted: D.assisted, quickFix: j.quickFix, wrong: j.wrong, now: Date.now(),
    }) || {};
    if (clean) D.clean++;
    if (D.revealed) { D.penalty += T.DRILL_REVEAL_MS; D.reveals++; }
    var t = now - D.t0 + D.penalty;
    D.splits.push(t);
    D.i++;
    var diff = D.ghost ? t - D.ghost[D.i - 1] : null;
    ev('correct', { key: p.key, rank: rep.rank || null, ms: Math.round(ms), misses: j.misses, kind: 'drill', i: D.i, t: Math.round(t), diff: diff == null ? null : Math.round(diff) });
    // 5 段ごとの踊り場（さいごの3段は、ゴールの前なので出さない）
    var floor = D.i % T.DRILL_FLOOR === 0 && D.i < D.n - 3;
    Sfx.drillStep(D.i, D.n, clean);
    V.step(D.i, diff, clean, rep.rank || null, floor);
    if (floor) Sfx.drillFloor(D.i / T.DRILL_FLOOR);
    // のぼる間の出来事：ベストの じぶんを ぬいた（1回だけ）／はんぶん／あと3問／踊り場
    if (!D.passed && diff != null && D.lastDiff != null && D.lastDiff > 0 && diff <= 0 && D.i < D.n) { D.passed = true; V.note(tx.drPass, 'pass'); Sfx.passed(); ev('pass', { kind: 'drill', i: D.i }); }
    else if (D.n >= 9 && D.i === D.n - 3) { V.note(tx.drLeft(3), 'left'); ev('spurt', { kind: 'drill', left: 3 }); }
    else if (D.n >= 12 && D.i === Math.ceil(D.n / 2)) { V.note(tx.drHalf, 'half'); Sfx.charm(); ev('half', { kind: 'drill', i: D.i }); }
    else if (floor) { V.note(tx.drFloor(D.i), 'floor'); ev('floor', { kind: 'drill', i: D.i }); }
    D.lastDiff = diff;
    if (D.i >= D.n) finish(now, t);
    else present(D.list[D.i], 'swap', now);
  }

  // ------------------------------------------------------------------ ゴール

  function finish(now, total) {
    var wall = Date.now(), rep, info, hist = [];
    var run = { ms: total, splits: D.splits.slice(), t: wall };
    // 遊んだ記録（おうちの人ページの時間と問題数に入る。高度ではないので score は入れない。mode で見分ける）
    var entry = { t: wall, game: 'nobori', mode: 'drill', drill: D.id, n: D.n, ok: D.clean, avgMs: Math.round(total / D.n), sec: Math.round((now - D.t0) / 1000) };
    try {
      L.endSession(learn(), wall);
      S.sessionOpen = false;
      rep = I.commit(function (pr) {
        var r = L.reportDrill(pr.learn, D.id, { ms: total, misses: D.misses, now: wall });
        var g = NB.Meta.open(pr);
        info = C.drillDone(g, D.id, run, r);
        KG.Store.logSession(pr, entry);
        S.save = g;
        return r;
      });
      hist = L.summary(S.profile.learn, wall).drills.filter(function (x) { return x.id === D.id; })[0].history.slice(-T.DRILL_HISTORY);
    } catch (e) { console.warn('ほしのぼり: タイムアタックの保存に失敗', e); }
    rep = rep || { best: false, prevBest: null, medal: null };
    var bestNow = rep.best ? total : rep.prevBest;
    D.result = {
      id: D.id, name: D.name, n: D.n, ms: total, per: total / D.n, misses: D.misses, reveals: D.reveals,
      medal: rep.medal, best: !!rep.best, first: rep.prevBest == null, prevBest: rep.prevBest,
      prevLast: info && info.prevLast ? info.prevLast.ms : null,
      bestMedal: bestNow <= D.def.medal.gold ? 'gold' : bestNow <= D.def.medal.silver ? 'silver' : bestNow <= D.def.medal.bronze ? 'bronze' : null,
      next: C.nextGoal(D.def, bestNow), history: hist, def: D.def,
    };
    D.guardUntil = now + T.DRILL_GUARD_MS;
    D.guardMax = now + T.DRILL_GUARD_MAX_MS;
    I.padOn(false);                  // ゴールの直後の受け付けない間は、キーも沈まない（update でもどす）
    Sfx.drillGoal(rep.medal, !!rep.best && rep.prevBest != null);
    V.goal(D.result);
    I.setScene('drillend');          // 結果のカードは、ゴールの瞬間を見せてから drillview.js が出す
    ev('drillend', { id: D.id, ms: Math.round(total), n: D.n, misses: D.misses, reveals: D.reveals, medal: rep.medal, best: !!rep.best, prevBest: rep.prevBest });
    // 次の回の「よーい」は、結果のカードと同時に出す（update）。それまで式バーは空（ゴールの瞬間に、もう次の式が見えていた）
    D.state = 'end';
    D.lastKey = D.item ? D.item.p.key : null;
    D.item = null;
    D.judge = null;
    D.armAt = now + T.DRILL_CARD_MS;
    UI.clearProblem();
    Sfx.calm();
  }
  // 止めている間もテンキーをたたき続けている：もう少しだけ待つ（記録のカードを見ないうちに、次の回が始まらないように）
  function padTap(now) { D.guardUntil = Math.min(D.guardMax, Math.max(D.guardUntil, now + T.RESULT_GUARD_ADD_MS)); }

  // 途中で止まった（一時停止・画面をはなれた・長くさわらない）：その回は無かったことにして「よーい」にもどす
  function interrupted(why) {
    if (D.state !== 'run') return;
    var now = performance.now();
    ev('drillabort', { id: D.id, why: why || '', i: D.i });
    D.guardUntil = now + 500;
    arm(now, 'ready');
    V.reset(D);
    UI.msg(tx.drAbort, 'soft', 2600);
    Sfx.calm();
  }

  // ------------------------------------------------------------------ ミス・助け（本編と同じ決まり）

  function reveal(now) {
    D.revealed = true;
    UI.reveal();
    D.judge.strict = true;
    UI.hint(D.judge.assist(now));
    UI.msg(D.state === 'run' ? tx.drPenalty : tx.reveal, 'miss', 1600);
    Sfx.reveal();
    ev('reveal', { key: D.item.p.key });
  }

  function onKey(key) {
    var now = performance.now(), at = now, open = accepting(now);
    if (!open && D.judge && D.item && now >= D.guardUntil && accepting(Math.max(now, D.judge.ignoreUntil)) && (at = I.retype(key, now, D.judge, D.item.p))) open = true;
    if (open && I.bounced(key, now, D.judge, D.item.p)) { ev('key', { key: key, accepted: false }); ev('bounce', { key: key }); return; }
    ev('key', { key: key, accepted: open });
    if (!open) return;
    D.inputGt = D.gt;
    var j = D.judge, r = j.press(key, Math.max(at, now));
    switch (r.status) {
      case 'ok':
        S.midKey = key;
        S.midAt = now;
        if (D.firstKeyAt == null) D.firstKeyAt = now;
        D.idleFrom = D.gt;
        D.nudged = false;
        UI.typed(j, key);
        UI.hint(D.revealed && !r.done ? j.assist(now) : null);
        if (r.done) { S.doneKey = key; S.doneAt = now; UI.streak(key); correct(now, key); }
        else { Sfx.key(r.index); V.crouch(j.count); }
        break;
      case 'miss':
        if (D.state === 'run') D.misses++;
        D.idleFrom = D.gt;
        ev('miss', { key: key, problemKey: D.item.p.key, expected: r.expected, misses: j.misses });
        Sfx.miss();
        UI.miss(key);
        if (j.misses >= 2 && !D.revealed) reveal(now);
        else if (D.revealed) UI.hint(j.assist(now));
        else UI.msg(tx.miss, 'miss');
        break;
      case 'unreduced':
        UI.unreduced(r.entered);
        UI.msg(tx.unreduced, 'soft');
        Sfx.soft();
        ev('unreduced', {});
        break;
      case 'order':
        UI.typed(j, key);
        UI.msg(tx.order, 'soft');
        Sfx.soft();
        ev('order', { key: key });
        break;
      case 'form':
        UI.typed(j, key);
        UI.hint(r.light);
        D.nudged = true;
        UI.msg(r.reason === 'decimal' ? tx.formDec : tx.form, 'soft', 1000);
        Sfx.soft();
        ev('form', { reason: r.reason, light: r.light == null ? null : r.light });
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ 毎フレーム

  function update(dt, now) {
    if (D.state === 'off') return;
    D.gt += dt * 1000;
    if (D.armAt > 0 && now >= D.armAt) { D.armAt = 0; arm(now, 'end', D.lastKey); V.card(); }
    if (S.padOff && now >= D.guardUntil && !P.paused) I.padOn(true);
    if (!D.item || !D.judge) return;
    var j = D.judge, idle = D.gt - D.idleFrom, par = D.item.par;
    if (!D.nudged && !D.revealed) {
      var k = j.nudge(now);
      if (k) { D.nudged = true; UI.hint(k); }
    }
    if (D.state === 'run') {
      if (!D.assisted && !D.revealed && idle >= par.assistAt) {
        D.assisted = true;
        D.nudged = true;
        UI.hint(j.assist(now));
        Sfx.assist();
        ev('assist', { key: D.item.p.key });
      }
      if (!D.revealed && idle >= par.revealAt) reveal(now);
      if (D.gt - D.inputGt >= T.DRILL_IDLE_MS) interrupted('idle');
    }
  }

  // いまのタイム（ms。計っていなければ、さいごの回のタイムか 0）
  function elapsed(now) {
    if (D.state === 'run') return now - D.t0 + D.penalty;
    return D.state === 'end' && D.result ? D.result.ms : 0;
  }

  NB.Drill = {
    D: D,
    init: function () {
      T = NB.Tune; L = KG.Learn; C = NB.Collect; I = NB.Game._; S = I.S; Sfx = NB.Sfx; UI = NB.UI; V = NB.DrillView; Home = NB.Home; P = KG.Platform;
      tx = NB.Text.get(S.profile.grade);
    },
    open: open, close: close, onKey: onKey, update: update, accepting: accepting, interrupted: interrupted, elapsed: elapsed, padTap: padTap,
    active: function () { return D.state !== 'off'; },
    // 「よーい」の1問が出ていて、答えるのを待っている（吹き出しを押した子への案内を出してよい）
    waiting: function (now) { return (D.state === 'ready' || D.state === 'end') && accepting(now); },
    // テスト用フック（game.js の hook から）
    hook: function (now) {
      var it = D.item;
      return {
        scene: D.state === 'end' ? 'drillend' : 'drill',
        problem: it ? {
          key: it.p.key, text: it.p.text, keys: it.p.answer.keys.slice(), tier: it.p.tier, review: false, skill: it.p.skill,
          revealed: D.revealed, shownAt: D.shownAt, timed: false,
        } : null,
        typed: D.judge ? D.judge.count : 0,
        accepting: accepting(now),
        drill: { id: D.id, i: D.i, n: D.n, running: D.state === 'run', ms: Math.round(elapsed(now)), misses: D.misses, runs: D.runs },
      };
    },
  };
})();
