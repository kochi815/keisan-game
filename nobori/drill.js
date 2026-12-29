/*
 * ほしのぼり — タイムアタック（うでだめし。spec §8）。KG.Learn.DRILLS の固定種目を、0.01 秒まで計る。
 * 毎回同じ中身（順番だけシャッフル）なので、日をまたいで正直に比べられる数字になる。
 *
 * 流れ：「よーい」（その種目の決まった1問が出ている。計らない・記録しない）→ それに答えた瞬間に計時開始 →
 *       全問（1問＝階段1段）→ ゴール（0.85 秒。式バーは空）→ 結果のカードと同時に、次の「よーい」の1問（答えると もう1回）。
 *       カードが出てから 0.7 秒は受け付けない。たたき続けている間は延ばす（のっている子ほど、記録を見のがしていた）。
 * タイム ＝ 1問目が出てから最後の1打まで。ミスは足さない（打ち直しの時間そのものが損）。答えまで見たら +3 秒。
 * 途中で止まった回（一時停止・画面をはなれた・30 秒さわらない）は無かったことにして「よーい」にもどす（記録を汚さない）。
 * 各問は KG.Learn.report にも渡す（まちがえた式は、本編で くもり星になって もどってくる）。全体は KG.Learn.reportDrill。
 * ゴーストは自分のベストの回（1問ごとの通過タイム。collect.js が控える）。
 *
 * 助けの段（考え方 → 1けた → 答え）は本編と同じ KG.Help。時間では上がらない（考えている途中に、答えのキーを光らせない）。ヒントのボタンと、まちがいのあとだけ。
 * 判定は本編（game.js）と同じ決まり。絵は drillview.js、結果のカードは home.js。
 *
 * 「本番 10問」（id 'honban'。小5。docs/spec-final2.md 2.8）：同じ階段を、テストと同じ打ち方でのぼる。最後まで打って「決定」。1字ごとの○×・けた数・助けは無い（KG.Judge・KG.Pad・ProblemView の blind）。
 *   問題は毎回ちがう10問（KG.Learn.begin の mode 'honban' ＋ role 'calm'）。合っていてもまちがえていても 1段のぼり、合っているかは終わるまで言わない。
 *   結果：記録の主役は「一発で合った数」。時間は小さく。まちがえた問題は、本人の答えと正しい答えを並べる → 「直す」で なおし（答えの見える一覧と同時には出さない）。
 *   控え（games.nobori.honban）：{ n（回数）, best: { ok, ms, t }, last: { ok, ms, t }, day / prev: { k, ok, ms }（きょう／前にやった日の いちばん良い1回。「きのうの本番」とくらべる）}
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
    t0: 0, penalty: 0, misses: 0, reveals: 0, splits: [],
    ghost: null, bestMs: null, target: null,
    guardUntil: 0, guardMax: 0, result: null, runs: 0, lastDiff: null,
    armAt: 0, lastKey: null,     // ゴールのあと、次の「よーい」を出す時刻と、さいごに答えた式
    passed: false,               // 「ベストを ぬいた！」を出した（1回だけ）
    clean: 0,                    // 初回で正解した数
    blind: false, sheet: [], saved: 0, nao: null,      // 「本番」：1問ごとの答え [{ p, typed, ok, reason, saved, ms }]・見直して すくった数・なおし
  };

  function ev(type, extra) { I.ev(type, extra); }
  function learn() { return S.profile.learn; }

  function present(p, mode, now) {
    D.item = { p: p, par: L.par(learn(), p), kind: 'drill', blind: D.blind, timed: false, light: false, first: true, last: false, preview: [] };
    D.judge = KG.Judge.create(p, D.blind ? { blind: true } : { keep: true, tail: 700 });
    D.shownAt = now;
    D.firstKeyAt = null;
    D.idleFrom = D.gt;
    D.inputGt = D.gt;
    UI.showProblem(D.item, mode);
    if (UI.help) { UI.help.opts({ auto: false, still: false, button: D.state === 'run', toku: false, stop: false }); UI.help.start(p, D.judge, D.item.par, now, { note: UI.fracNote ? UI.fracNote(p) : null }); }
    ev('problem', { key: p.key, text: p.text, tier: p.tier, skill: p.skill, kind: D.state === 'run' ? 'drill' : 'drillwarm', timed: false });
  }

  // 本番の10問：テストの計算問題のように、軽いものから・いろいろな種類で（同じ計算は 2問まで・続けない）。
  // 答えを報告するまえに10問ぶん頼むので、そのままだと「いま伸ばしている計算」ばかりになる（はじめての子で 3.14×□ が 7問）
  function honbanList(wall) {
    var out = [], cnt = {}, plan = T.HONBAN_PLAN, fill = T.HONBAN_FILL, f = Math.floor((S.rng || Math.random)() * fill.length), i, k, p, q;
    function ok(x) { return (cnt[x.skill] || 0) < T.HONBAN_SAME && !(out.length && out[out.length - 1].skill === x.skill) && out.every(function (y) { return y.key !== x.key; }); }
    for (i = 0; i < D.n; i++) {
      for (k = 0; k < 4 + fill.length; k++) {
        q = plan[i % plan.length];
        // 頼み方を変えても 同じ計算しか出ないとき（はじめての子）は、まだ出ていない計算を 名指しする
        p = L.next(learn(), k >= 4 ? { tier: 'easy', skill: fill[f++ % fill.length], now: wall } : q === 'weak' || q === 'calm' ? { role: q, now: wall } : { tier: q, now: wall });
        if (ok(p) || k === 3 + fill.length) break;
        L.discard(learn(), p);
      }
      cnt[p.skill] = (cnt[p.skill] || 0) + 1;
      out.push(p);
    }
    return out;
  }

  // 「よーい」：問題を並べなおして、決まった1問（その種目のいちばん上の式）を出す
  // lastKey = 直前に答えた式（ゴールの直後）。よーいの1問がそれと同じなら、次の式にする（答えたのに同じ式が残って見えないように）
  function arm(now, state, lastKey) {
    var rng = S.rng || Math.random, i, wall = Date.now();
    if (D.blind) {
      // 本番：先に10問そろえる（role 'calm' が いちばん まざる）。よーいの1問は、打ち方と「決定」のための かんたんな式（計らない・記録しない）
      closeLearn(false);
      if (S.direct && KG.Store.snapDay) { try { KG.Store.snapDay(S.profile); } catch (e) { /* つづける */ } }
      L.begin(learn(), { game: 'nobori', mode: 'honban', now: wall });
      S.sessionOpen = true;
      D.list = []; D.sheet = []; D.saved = 0;
      D.list = honbanList(wall);
      UI.setBlind(true, KG.Pad.symbolsOf(D.list, ['.', '/']));
      D.nao = KG.Naoshi ? KG.Naoshi.collect() : null;
      D.warm = L.drill(learn(), 't25', function () { return 0.9999999; }).filter(function (q) { return D.list.every(function (x) { return x.key !== q.key; }); })[0] || D.list[0];
      D.state = state; D.i = 0; D.splits = []; D.penalty = 0; D.misses = 0; D.reveals = 0; D.clean = 0; D.lastDiff = null; D.passed = false;
      D.bestMs = null; D.ghost = null; D.target = null;
      present(D.warm, 'swap', now);
      return;
    }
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
    D.blind = id === 'honban' && S.profile.grade >= 4;
    if (D.blind) def = { id: 'honban', name: tx.honban, n: T.HONBAN_N };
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

  // 学習の1回を閉じる（本番で まだ答えていない問題は、うしろから取り消してから）
  function closeLearn(keep) {
    var i;
    if (!S.sessionOpen) return null;
    if (D.blind && !keep) for (i = D.list.length - 1; i >= D.i; i--) L.discard(learn(), D.list[i]);
    S.sessionOpen = false;
    try { return L.end(learn(), { now: Date.now() }); } catch (e) { return null; }
  }

  function close() {
    if (D.blind) { closeLearn(false); UI.setBlind(false); D.blind = false; D.list = []; Home.honbanEnd(null); }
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
      if (!S.sessionOpen) { L.begin(learn(), { game: 'nobori', mode: 'ta', now: Date.now() }); S.sessionOpen = true; }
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
    var lv = UI.help ? UI.help.level : 0, asked = !!(UI.help && UI.help.asked), clean = j.misses === 0 && lv < 2;
    // （よそ見1回を「にがて」にしない決まりは、エンジンが持っている。ARCHITECTURE 13.1 の report().idle）
    var rep = L.report(learn(), p, {
      ms: ms, firstKeyMs: D.firstKeyAt != null ? D.firstKeyAt - D.shownAt : ms,
      misses: j.misses, help: lv, asked: asked, quickFix: j.quickFix, wrong: j.wrong, now: Date.now(),
    }) || {};
    if (UI.help && ((j.misses > 0 && !j.quickFix) || lv >= 3)) UI.help.echo(p, { kind: lv >= 3 ? 'copied' : 'fixed' });
    if (clean) D.clean++;
    if (lv >= 3) { D.penalty += T.DRILL_REVEAL_MS; D.reveals++; }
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

  // 本番：「決定」で判定。合っていたかは言わずに（同じ音・同じ1段）、すぐ つぎの問題
  function commit(r, now) {
    var p = D.item.p, ms = now - D.shownAt;
    UI.blindSent();
    ev('commit', { key: p.key, ok: D.state === 'run' ? r.ok : null, reason: r.reason, text: r.text, edits: r.edits, saved: r.saved, ms: Math.round(ms) });
    if (D.state !== 'run') {
      D.state = 'run'; D.t0 = now; D.runs++;
      Sfx.drillGo(); V.go(); I.setScene('drill');
      ev('drillstart', { id: D.id });
      present(D.list[0], 'swap', now);
      return;
    }
    L.report(learn(), p, { ms: ms, firstKeyMs: D.firstKeyAt != null ? D.firstKeyAt - D.shownAt : ms, misses: r.ok ? 0 : 1, wrong: [], quickFix: false, help: 0, blind: true, now: Date.now() });
    D.sheet.push({ p: p, typed: r.typed, text: r.text, ok: r.ok, reason: r.reason, saved: r.saved, ms: Math.round(ms) });
    if (r.ok) D.clean++; else if (D.nao) D.nao.add(p, { misses: 1 });
    if (r.saved) D.saved++;
    D.splits.push(now - D.t0);
    D.i++;
    Sfx.drillStep(D.i, D.n, true);
    V.step(D.i, null, true, 'A', false);
    if (D.i === D.n - 3) V.note(tx.drLeft(3), 'left');
    if (D.i >= D.n) finishBlind(now); else present(D.list[D.i], 'swap', now);
  }
  // 前の日の本番（その日の いちばん良かった1回）。きょうの分は h.day、前の日の分は h.prev に置く
  function better(a, b) { return !b || a.ok > b.ok || (a.ok === b.ok && a.ms < b.ms) ? a : b; }
  function dayRun(h, run) {
    var K = NB.Meta.dayKey, k = K(run.t);
    if (!h.day && h.last && K(h.last.t) !== k) h.prev = { k: K(h.last.t), ok: h.last.ok, ms: h.last.ms };      // 前の版の控え（last だけ）から
    else if (h.day && h.day.k !== k) h.prev = h.day;
    if (!h.day || h.day.k !== k) h.day = null;
    h.day = better({ k: k, ok: run.ok, ms: run.ms }, h.day);
    return h.prev ? { ago: Math.max(1, Math.round((Date.parse(k) - Date.parse(h.prev.k)) / 86400000)), was: h.prev.ok, wasMs: h.prev.ms, ok: run.ok, ms: run.ms } : null;
  }
  function finishBlind(now) {
    var wall = Date.now(), total = now - D.t0, was = S.save.honban && S.save.honban.best, e, isBest = false, day = null;
    var entry = { t: wall, game: 'nobori', mode: 'honban', n: D.n, ok: D.clean, avgMs: Math.round(total / D.n), sec: Math.round(total / 1000), saved: D.saved };
    e = closeLearn(true);
    if (e) { entry.first = e.first; entry.fixed = e.fixed; entry.hint = e.hint; entry.copy = e.copy; }
    I.commit(function (pr) {
      var g = NB.Meta.open(pr), h = g.honban || (g.honban = { n: 0, best: null, last: null }), run = { ok: D.clean, ms: Math.round(total), t: wall };
      day = dayRun(h, run);
      h.n++; h.last = run;
      isBest = !h.best || run.ok > h.best.ok || (run.ok === h.best.ok && run.ms < h.best.ms);
      if (isBest) h.best = run;
      KG.Store.logSession(pr, entry);
      S.save = g;
    });
    D.result = { id: 'honban', t: wall, n: D.n, ok: D.clean, ms: total, saved: D.saved, sheet: D.sheet.slice(), nao: D.nao, first: !was, best: isBest, prev: was || null, day: day };
    D.guardUntil = now + T.DRILL_GUARD_MS; D.guardMax = now + T.DRILL_GUARD_MAX_MS;
    I.padOn(false);
    Sfx.drillGoal(D.clean >= D.n ? 'gold' : null, isBest && !!was);
    V.goal(D.result);
    I.setScene('drillend');
    ev('drillend', { id: 'honban', ms: Math.round(total), n: D.n, ok: D.clean, saved: D.saved, best: isBest });
    D.state = 'end'; D.item = null; D.judge = null; D.armAt = 0;
    UI.clearProblem();
    Sfx.calm();
  }
  // 結果の「もう1回」：つぎの10問の よーい へ
  function again() {
    var now = performance.now();
    if (!D.blind || D.state !== 'end' || now < D.guardUntil) return;
    Home.honbanEnd(null);
    D.guardUntil = now + 350;
    arm(now, 'ready');
    V.reset(D);
    I.setScene('drill');
    Sfx.drillReady();
  }

  // ------------------------------------------------------------------ ゴール

  function finish(now, total) {
    var wall = Date.now(), rep, info, hist = [];
    var run = { ms: total, splits: D.splits.slice(), t: wall };
    // 遊んだ記録（おうちの人ページの時間と問題数に入る。高度ではないので score は入れない。mode で見分ける）
    var entry = { t: wall, game: 'nobori', mode: 'drill', drill: D.id, n: D.n, ok: D.clean, avgMs: Math.round(total / D.n), sec: Math.round((now - D.t0) / 1000) };
    try {
      var e0 = closeLearn(true);
      if (e0) { entry.first = e0.first; entry.fixed = e0.fixed; entry.hint = e0.hint; entry.copy = e0.copy; }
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
      medal: C.medalOf(D.def, total), best: !!rep.best, first: rep.prevBest == null, prevBest: rep.prevBest,
      prevLast: info && info.prevLast ? info.prevLast.ms : null,
      bestMedal: C.medalOf(D.def, bestNow), newMedal: C.medalRank(C.medalOf(D.def, bestNow)) > C.medalRank(C.medalOf(D.def, rep.prevBest)),
      next: C.nextGoal(D.def, bestNow), history: hist, def: D.def,
    };
    D.guardUntil = now + T.DRILL_GUARD_MS;
    D.guardMax = now + T.DRILL_GUARD_MAX_MS;
    I.padOn(false);                  // ゴールの直後の受け付けない間は、キーも沈まない（update でもどす）
    Sfx.drillGoal(D.result.medal, !!rep.best && rep.prevBest != null);
    V.goal(D.result);
    I.setScene('drillend');          // 結果のカードは、ゴールの瞬間を見せてから drillview.js が出す
    ev('drillend', { id: D.id, ms: Math.round(total), n: D.n, misses: D.misses, reveals: D.reveals, medal: D.result.medal, best: !!rep.best, prevBest: rep.prevBest });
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
    if (UI.help && !D.blind) UI.help.say(tx.drAbort, { ms: 2600, big: false });
    Sfx.calm();
  }

  // ------------------------------------------------------------------ まちがい・助け（式と文は KG.Help が出す）

  // 段が上がった（game.js の onHelp から）
  function onHelp(level) {
    if (level < 3) { Sfx.assist(); return; }
    Sfx.reveal();
    if (D.state === 'run' && UI.help) V.note(tx.drPenalty, 'left');
  }

  function onKey(key) {
    var now = performance.now(), at = now, open = accepting(now);
    if (!open && !D.blind && D.judge && D.item && now >= D.guardUntil && accepting(Math.max(now, D.judge.ignoreUntil)) && (at = I.retype(key, now, D.judge, D.item.p))) open = true;
    if (open && !D.blind && I.bounced(key, now, D.judge, D.item.p)) { ev('key', { key: key, accepted: false }); ev('bounce', { key: key }); return; }
    ev('key', { key: key, accepted: open });
    if (!open) return;
    D.inputGt = D.gt;
    var j = D.judge, r = j.press(key, Math.max(at, now));
    if (D.blind) {
      if (r.status === 'ignored') { if (r.reason === 'half') UI.blindHalf(); ev('ignored', { key: key, reason: r.reason || '' }); return; }
      if (D.firstKeyAt == null) D.firstKeyAt = now;
      D.idleFrom = D.gt;
      if (r.status === 'typed') { UI.blindTyped(r.typed); Sfx.key(Math.min(3, r.typed.length - 1)); V.crouch(r.typed.length); return; }
      commit(r, now);
      return;
    }
    if (UI.help) UI.help.press(r, key, now);
    switch (r.status) {
      case 'ok':
        S.midKey = key;
        S.midAt = now;
        if (D.firstKeyAt == null) D.firstKeyAt = now;
        D.idleFrom = D.gt;
        if (r.done) { S.doneKey = key; S.doneAt = now; UI.streak(key); correct(now, key); }
        else { Sfx.key(r.index); V.crouch(j.count); }
        break;
      case 'miss':
        if (D.state === 'run') D.misses++;
        D.idleFrom = D.gt;
        ev('miss', { key: key, problemKey: D.item.p.key, expected: r.expected, misses: j.misses });
        Sfx.miss();
        UI.miss(key);
        break;
      case 'unreduced': Sfx.soft(); ev('unreduced', {}); break;
      case 'order': Sfx.soft(); ev('order', { key: key }); break;
      case 'form': Sfx.soft(); ev('form', { reason: r.reason, light: r.light == null ? null : r.light }); break;
      default: ev('ignored', { key: key, reason: r.reason || '' }); break;
    }
  }

  // ------------------------------------------------------------------ 毎フレーム

  function update(dt, now) {
    if (D.state === 'off') return;
    D.gt += dt * 1000;
    if (D.armAt > 0 && now >= D.armAt) { D.armAt = 0; arm(now, 'end', D.lastKey); V.card(); }
    if (S.padOff && now >= D.guardUntil && !P.paused) I.padOn(true);
    if (!D.item || !D.judge) return;
    if (D.blind) { if (D.state === 'run' && D.gt - D.inputGt >= T.HONBAN_IDLE_MS) interrupted('idle'); return; }      // 紙に書いて考えている子を、早く止めない
    if (UI.help) UI.help.tick(now, D.gt - D.idleFrom);
    if (D.state === 'run' && D.gt - D.inputGt >= T.DRILL_IDLE_MS && !(UI.help && UI.help.level > 0 && D.gt - D.inputGt < T.DRILL_IDLE_MS * 1.5)) interrupted('idle');
  }

  // いまのタイム（ms。計っていなければ、さいごの回のタイムか 0）
  function elapsed(now) {
    if (D.state === 'run') return now - D.t0 + D.penalty;
    return D.state === 'end' && D.result ? D.result.ms : 0;
  }

  NB.Drill = Object.assign(NB.Drill || {}, {      // near（いちばん惜しい種目）は collect.js にある（DOM なし。ランチャーも読む）
    D: D,
    init: function () {
      T = NB.Tune; L = KG.Learn; C = NB.Collect; I = NB.Game._; S = I.S; Sfx = NB.Sfx; UI = NB.UI; V = NB.DrillView; Home = NB.Home; P = KG.Platform;
      tx = NB.Text.get(S.profile.grade);
    },
    open: open, close: close, again: again, onKey: onKey, update: update, accepting: accepting, interrupted: interrupted, elapsed: elapsed, padTap: padTap, onHelp: onHelp,
    active: function () { return D.state !== 'off'; },
    // 「よーい」の1問が出ていて、答えるのを待っている（吹き出しを押した子への案内を出してよい）
    waiting: function (now) { return (D.state === 'ready' || D.state === 'end') && accepting(now); },
    // テスト用フック（game.js の hook から）
    hook: function (now) {
      var it = D.item;
      return {
        scene: D.state === 'end' ? 'drillend' : 'drill',
        problem: it ? {
          key: it.p.key, text: it.p.text, keys: (D.blind ? D.judge.keys : it.p.answer.keys).slice(), blind: D.blind || undefined, tier: it.p.tier, review: false, skill: it.p.skill,
          revealed: !D.blind && !!UI.help && UI.help.level >= 3, help: UI.help && !D.blind ? UI.help.level : 0, shownAt: D.shownAt, timed: false,
        } : null,
        typed: D.judge ? D.judge.count : 0,
        accepting: accepting(now),
        drill: { id: D.id, i: D.i, n: D.n, running: D.state === 'run', ms: Math.round(elapsed(now)), misses: D.misses, runs: D.runs },
      };
    },
  });
})();
