/*
 * ほしのぼり — 毎フレームの進行（時計・さいごの10秒・延長フライト・分かれ道・助けの段・むかしの自分・飛ぶ／着地・カメラ・空の段）と、
 * 1プレイの終わり（保存 → 結果 → 次の回の用意）、一時停止。
 * 1問ごとの処理は game.js（NB.Game._ で中身を分け合う）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var I = NB.Game._, S = I.S, clamp = I.clamp, ev = I.ev;
  var T, L, tx, Sfx, Fx, UI, P, M, Th;

  I.init = function (o) {
    T = o.T; L = o.L; tx = o.tx; Sfx = o.Sfx; Fx = o.Fx; UI = o.UI; P = o.P; M = o.M; Th = o.Th;
    P.onPause(onPause);
    P.onResume(onResume);
  };

  // ------------------------------------------------------------------ 保存

  // その人の保存に apply(profile) の変更を入れて書く。ほかのタブが同じ人のデータを書きかえていたら、読み直して同じ変更だけを足す
  function commit(apply) {
    var prof = S.profile, r = apply(prof);
    if (KG.Store.save(prof) === false && KG.Store.lastError && KG.Store.lastError.message === 'stale') {
      var fresh = KG.Store.load(prof.id, { fresh: true });
      if (fresh) { S.profile = fresh; r = apply(fresh); KG.Store.save(fresh); if (NB.onProfile) NB.onProfile(fresh); }
    }
    return r;
  }
  I.commit = commit;

  // 遊んだ回の控え（profile.sessions の1行）に、どの回にも入れるもの。ランチャーのノート・絵にっき・おうちの人ページが読む（docs/spec-final2.md 2.9）
  //   first・fixed・hint・copy ＝ 一発／自分で直した／考え方を見て解けた／写した（KG.Learn.end の数）、chara ＝ いっしょに とんだ子、way ＝ 道、zone ＝ 着いた空の段 0〜5、sky ＝ その空の絵の id（言葉は text.js の places[way][zone]）、
  //   kakera ＝ もらった 星のかけら、deco ＝ つけていた かざり。なおしを ぜんぶ終えたら、あとから nao: true（naoshiDone）
  function noteRun(entry, e) {
    var g = S.save;
    if (e) { entry.first = e.first; entry.fixed = e.fixed; entry.hint = e.hint; entry.copy = e.copy; }
    entry.chara = g.chara || NB.Collect.starters(S.profile.grade)[0];
    if (S.way) { entry.way = S.way.id; entry.zone = S.zoneIdx; entry.sky = S.zones.sky[S.skyIdx].id; }
    if (S.kakera) entry.kakera = S.kakera;
    return wearNote(entry, g);
  }
  function wearNote(entry, g) {
    var on = g.deco && g.deco.on, d = {}, k;
    for (k in on) if (on[k]) d[k] = on[k];
    if (Object.keys(d).length) entry.deco = d;
    return entry;
  }

  // 途中でやめる回（一時停止 →「おわる」）：HALF_MIN_N 問以上解いていれば、のぼった高さを累計（たび）に足し、遊んだ記録に残す。
  // ベスト・メダル・ゴースト・基準高度には使わない（最後まで飛んだ回だけ）。足さないときは null
  I.halfAlt = function () { return S.scene === 'pause' && S.stats && S.stats.n >= T.HALF_MIN_N ? Math.round(S.alt) : null; };
  I.saveHalf = function () {
    var alt = I.halfAlt(), st = S.stats, med = I.median(st.times), wall = Date.now();
    var entry = noteRun({ t: wall, game: 'nobori', mode: 'half', n: st.n, ok: st.ok, avgMs: med ? Math.round(med) : null, sec: Math.round(((pausedAt || performance.now()) - st.wallStart) / 1000) }, S.closed);
    commit(function (pr) {
      var g = M.open(pr), r = NB.Collect.addHalf(g, pr.grade, alt, wall, S.con, S.met);
      g.kakera = (g.kakera || 0) + S.kakera;
      KG.Store.logSession(pr, entry);
      S.save = g;
      return r;
    });
    ev('halfrun', { alt: alt, n: st.n, total: S.save.total });
  };

  // ------------------------------------------------------------------ 終わり → 結果

  // さいごの1問：延長フライトの持ち時間が切れた・まちがえた。終わりにせず、出ている式を金色にして時計を止める。答えた瞬間が ラストジャンプ。
  // ゲームは止まっているので急がせない。打ち直せる。長く何も打たなければ、そのまま終わる（update）
  I.enterFinal = function (why) {
    S.final = { gt: S.gt, why: why, n: S.over ? S.over.n : 0 };
    S.inputGt = S.gt;
    S.idleFrom = S.gt;
    UI.setGrace(null);
    UI.setOver(false);
    UI.setFinal(true);
    // なぜ終わるのかを言う（前は「神速！」のすぐあとに、だまって終わった）。★「時間切れ」とは言わず、何問とんだかを言う
    if (S.over && S.over.n > 0) UI.banner(tx.overEnd(S.over.n, why), 'over');
    if (UI.help) UI.help.say(tx.finalAsk);                 // 目は式バーにあるので、式のすぐ下に出しておく
    Sfx.finalAsk();
    ev('final', { why: why, key: S.item.p.key });
  };

  // jumpK：ラストジャンプの大きさ（この回の高度に対する割合。tune.js の LAST_JUMP_RATE）
  // why：'final'（さいごの1問に答えた）| 'timeout'（答えずに終わった）| 'clear'（延長 15 問）| 'toku'（とっくん 15 問）
  function endPlay(now, why, jumpK) {
    var st = S.stats, prof = S.profile, toku = S.mode === 'toku', jiku = S.mode === 'jiku', overN = S.over ? S.over.n : S.final ? S.final.n : 0, overWhy = S.final ? S.final.why : why === 'clear' ? 'clear' : '';
    // 答えないまま終わった式に まちがいがあれば、まちがえた問題として記録する（取り消すと、復習に入らない）。時間は記録に使わない
    var missed = why === 'timeout' && S.item && S.judge && S.judge.misses > 0;
    if (missed) {
      L.report(prof.learn, S.item.p, { ms: now - S.shownAt, misses: S.judge.misses, wrong: S.judge.wrong, help: Math.max(2, I.helpLevel()), noTime: true, now: Date.now() });
      if (S.nao) S.nao.done(S.item.p, { misses: S.judge.misses, help: 3 });
    }
    var learned = I.closeSession(why !== 'timeout' || missed ? null : S.item) || { first: st.ok, fixed: 0, hint: 0, copy: st.copy, up: false, heat: 0, weak: [] };
    S.heatUp = !!learned.up;
    if (UI.help) UI.help.stop();
    S.item = null;
    S.judge = null;
    S.over = null;
    S.final = null;
    S.fork = null;
    S.hz = null;
    // 答えないまま終わった式は、ラストジャンプの間だけ答えを薄く入れて見せる（記録には入れない）
    if (why === 'timeout') UI.lastAnswer();
    else UI.clearProblem();
    UI.setGrace(null);
    UI.setOver(false);
    UI.setFinal(false);
    UI.setSpurt(false);
    padOn(false);
    if (S.starWait) { S.starWait = false; ev('star', { id: S.con.id, gold: S.con.miss === 0, quiet: true }); }     // 大きく見せる前に終わった（結果の札が言う）
    I.setScene('result');
    S.ending = S.endingMs = why === 'clear' ? T.CLEAR_JUMP_MS : T.LAST_JUMP_MS;
    S.slow = 0.38;
    UI.setEnding(true);
    // 全問正解の金の輪：高さ +20%。少なくとも、いつもの高さの 1.3 倍までは運ぶ（足すのは、のぼった高さの半分まで。同じくらいの速さなら、まちがいのある回が上に来ない）
    var perfect = st.miss === 0 && st.copy === 0 && st.ok === st.n && st.n >= T.PERFECT_MIN, plus = 0, raw;
    // ラストジャンプ：この回の高さの LAST_JUMP_RATE 倍を、目の前の高さ（記録）にも足す。金の輪は、そのあと
    S.lastM = Math.round(S.alt * (jumpK || 0));
    S.alt += S.lastM;
    raw = Math.round(S.alt);
    if (perfect) { plus = Math.round(S.mode !== 'fly' ? S.alt * T.PERFECT_UP : Math.min(S.alt * T.PERFECT_CAP, Math.max(S.alt * T.PERFECT_UP, M.rawUsual(S.save) * T.PERFECT_FLOOR - S.alt))); S.alt += plus; ev('perfect', { n: st.n, plus: plus }); }
    if (S.mode === 'fly') S.skyAlt = Math.max(S.skyAlt, S.alt);
    else if (jiku) S.skyAlt = Math.max(S.skyAlt, NB.Meta.tokuSky(S.zones.sky, st.skyPt / T.JIKU_N));
    // 着いた空：ラストジャンプで こえた境目も入れる（絵も、そこまで進む。結果の「◯◯まで いった！」と 同じ空）
    if (!toku) { S.zoneIdx = Math.max(S.zoneIdx, M.zoneOf(S.zones.list, S.skyAlt)); S.skyIdx = Math.max(S.skyIdx, M.zoneOf(S.zones.sky, S.skyAlt)); }
    S.camK = 3;
    S.pxK = T.CAM_K_BIG;
    S.lastK = S.step;
    S.step += 5;
    I.launch(null, { big: true });
    Sfx.lastJump(why === 'clear');
    ev('finisher', { why: why, jump: S.lastM });

    var alt = Math.round(S.alt), med = I.median(st.times), wallMs = now - st.wallStart;
    S.series.push(alt);
    var run = { alt: alt, series: S.series.slice(0, T.SERIES_MAX), t: Date.now() };
    if (perfect) run.raw = raw;
    var entry = noteRun({ t: run.t, game: 'nobori', n: st.n, ok: st.ok, avgMs: med ? Math.round(med) : null, sec: Math.round(wallMs / 1000) }, learned);
    if (toku) { entry.mode = 'toku'; entry.toku = S.toku.id; } else if (jiku) { entry.mode = 'jiku'; entry.alt = alt; } else entry.score = alt;      // score ＝ 時計ありの記録（じっくりは、くらべない。高さは alt）
    if (learned.copied) entry.owe = true;                    // 写した問題が半分をこえた回：ごほうびの数え方を まだ進めていない（3問 直すと消える。ランチャーのホームの言葉も これを見る）
    var meta = null, zonesNow = S.zones, wayNow = S.way, overBest = S.mode === 'fly' && overN > (S.save.overBest || 0) && S.save.flights > 0, jikuWas = S.save.jikuBest || 0;

    // 保存（ゴースト・自己ベスト・基準高度・メダル。学習の記録は答えるたびに profile.learn へ入っている）
    try {
      meta = commit(function (pr) {
        var g = M.open(pr), x = { jump: 0, con: S.con, ok: st.ok, met: S.met, way: wayNow ? wayNow.id : '', over: overN, tier: S.zoneIdx, own: st.own, kakera: S.kakera };
        if (!toku) g.lastWay = jiku ? 'calm' : 'clock';      // さいごの遊び方（ランチャーのホームが、どちらの自己ベストを出すか決める）
        x.copied = !!learned.copied;                         // 写した問題が半分をこえた回：つぎの ごほうびの数え方を進めない（直せば 進む。naoshiDone）
        g.toku = S.save.toku; g.play = S.save.play;          // 選んでいる とっくん・遊び方（読み直した保存にも）
        g.kakera = (g.kakera || 0) + S.kakera;
        var r = toku ? M.finishToku(g, pr.grade, run, Date.now(), Object.assign(x, { toku: S.toku.id, n: st.n })) : jiku ? M.finishJiku(g, pr.grade, run, Date.now(), x) : M.finish(g, pr.grade, run, S.ghost, Date.now(), x);
        r.alt = alt;
        r.news = NB.News ? NB.News.close(g, pr.learn, st, r, Date.now(), { perfect: perfect, over: overBest && overN >= 3 ? overN : 0, run: S.run, toku: toku ? S.toku : null, jiku: jiku, way: NB.Ways ? NB.Ways.next(g, pr.grade, Date.now()) : '', flown: wayNow ? wayNow.id : '', tier: S.zoneIdx, copied: x.copied }) : null;
        wearNote(entry, g);                                  // この回で もらった かざりも、もう つけている
        if (r.news && r.news.grew) entry.grew = r.news.grew;      // 画面に出した のび（成長ノート・みてみてカードが読む）
        KG.Store.logSession(pr, entry);
        S.save = g;
        return r;
      });
    } catch (e) { console.warn('ほしのぼり: 保存に失敗', e); }
    meta = meta || { best: 0, newBest: false, first: false, ghost: null, day: null, last: 0, medal: null, medals: [], refSet: false, rankUp: null, zone: S.zoneIdx, nextZone: null };

    UI.lastJump(why === 'clear' ? tx.overMax : perfect ? tx.perfectUp(plus) : S.lastM > 0 ? tx.lastJumpM(S.lastM) : tx.lastJump, (perfect || why === 'clear') && S.lastM > 0 ? tx.lastJumpM(S.lastM) : '', perfect || why === 'clear' || meta.newBest || (meta.medals || []).length > 0, why === 'clear' ? 'clear' : perfect ? 'perfect' : '');

    // 結果の画面（ui.js・news.js）に渡すもの。mode が 'toku' の回は、相手・自己ベスト・いつもの高さの話をしない
    S.result = {
      mode: S.mode, t: run.t, base: alt, nao0: 0, toku: toku ? { id: S.toku.id, n: st.n, ok: st.ok } : null, way: wayNow ? wayNow.id : '', tier: S.zoneIdx, met: S.met.slice(), nao: S.nao,
      alt: alt, n: st.n, ok: st.ok, miss: st.miss, own: st.own, copy: st.copy, medMs: med, sec: entry.sec, why: why, overN: overN, overBest: overBest, overHi: S.save.overBest || 0,
      owe: !!learned.copied, avg: toku && learned.faster && learned.prevAvgMs > 0 ? { was: learned.prevAvgMs, ms: learned.avgMs } : null,      // avg ＝ 特訓の1問平均が 前の回より速くなった（おそくなった・はじめての回は 言わない）
      perfect: perfect, plus: plus, topCombo: st.topCombo, dodges: st.dodges, words: st.words,
      head: meta.news ? meta.news.head : null, mini: meta.news ? meta.news.mini : null, cmp: meta.news ? meta.news.cmp : null, goal: meta.news ? meta.news.goal : null,      // なにを言うか（news.js）。t ＝ その回の時刻、base ＝ なおしの分を足す前の高さ、nao0 ＝ なおしで足した数
      first1: learned.first, fixed: learned.fixed, hint: learned.hint, learned: learned, heat: learned.heat, heatUp: !!learned.up, weak: learned.weak, overWhy: overWhy, kakera: S.kakera, kakeraAll: S.save.kakera || 0, forks: st.forks, hards: st.hards, jikuWas: jikuWas, gains: st.gains, kins: st.kins,
      jump: S.lastM, star: meta.collect && meta.collect.star ? Object.assign({ count: NB.Stars.count(S.save) }, meta.collect.star) : null, air: st.air, gear5Sec: st.gear5Ms / 1000, maxGear: st.maxGear, fevers: st.fevers,
      polished: st.polished, clouded: st.clouded, cleared: st.cleared,
      best: meta.best, newBest: meta.newBest, first: meta.first, ghost: meta.ghost, day: meta.day || null, medal: meta.medal, medals: meta.medals || [],
      rankUp: meta.rankUp, refSet: meta.refSet, rank: S.save.rank,
      zone: zonesNow.list[meta.zone].id, nextZone: meta.nextZone,
      collect: meta.collect || null,      // 図鑑に増えた・なかまになった・月に着いた（collect.js）
    };
    ev('result', { n: st.n, ok: st.ok, miss: st.miss, score: alt, alt: alt, avgMs: med, sec: entry.sec, air: st.air, mode: S.mode, toku: toku ? S.toku.id : null, way: S.result.way, tier: S.zoneIdx, met: S.met.slice(),
      gear5Sec: Math.round(st.gear5Ms / 100) / 10, gear3At: st.gear3At, gear5At: st.gear5At, maxGear: st.maxGear, fevers: st.fevers,
      wallMs: Math.round(wallMs), stoppedMs: Math.round(st.stoppedMs), thinkMs: Math.round(st.thinkMs), forkMs: Math.round(st.forkMs), clockMs: Math.round(S.clockMs), forks: st.forks, hards: st.hards, bigs: st.bigs, kakera: S.kakera, gains: st.gains, first: learned.first, fixed: learned.fixed, hint: learned.hint, heat: learned.heat, heatUp: !!learned.up, weak: learned.weak, overN: overN, overBest: overBest, overWhy: overWhy, why: why, perfect: perfect, plus: plus, own: st.own, copy: st.copy, slips: st.slips, dodges: st.dodges, words: st.words, topCombo: st.topCombo,
      ghost: meta.ghost ? { kind: meta.ghost.kind, win: meta.ghost.win, alt: meta.ghost.alt } : null, medal: meta.medal,
      zone: S.result.zone, newBest: meta.newBest, rankUp: !!meta.rankUp, refSet: meta.refSet, ref: S.save.ref, rank: S.save.rank,
      polished: st.polished, clouded: st.clouded, cleared: st.cleared, flow: S.flow.counts,
      zoo: meta.collect ? meta.collect.zoo : [], deco: meta.collect ? meta.collect.deco : null, charas: meta.collect ? meta.collect.charas : [], moon: meta.collect ? meta.collect.moon : 0, total: S.save.total,
      jump: S.lastM, star: S.result.star, head: plain(S.result.head), mini: plain(S.result.mini), cmp: S.result.cmp, goal: plain(S.result.goal), grew: entry.grew || null, usualUp: meta.usualUp || null });
    (meta.medals || []).forEach(function (k) { ev('medal', { kind: k }); });
    if (meta.rankUp) ev('rankup', { rank: meta.rankUp.rank, ref: meta.rankUp.ref, before: meta.rankUp.before });
    Sfx.calm();
  }
  I.endPlay = endPlay;
  // 検査用の記録に残す形（問題そのものは、文だけにする）
  function plain(h) { if (!h) return null; var o = {}, k; for (k in h) o[k] = k === 'p' ? (Array.isArray(h.p) ? h.p.map(function (q) { return q.text; }) : h.p && h.p.text) : k === 'z' ? h.z.kind : h[k]; return o; }

  // ◆ 「もらった！」で「あとで」を えらんだ（present.js）：付けたばかりの かざりを はずして、前のものに もどす。この回の控え（絵にっき）も
  I.decoLater = function (id, was) {
    var slot = NB.Deco.get(id).slot, t = S.result ? S.result.t : 0;
    commit(function (pr) {
      var g = M.open(pr);
      NB.Deco.put(g, slot, was);
      if (Array.isArray(pr.sessions)) pr.sessions.forEach(function (x) { if (x && x.game === 'nobori' && x.t === t) { delete x.deco; wearNote(x, g); } });
      S.save = g;
    });
    ev('decolater', { id: id });
  };

  // なおし（ui.js が開いた KG.Naoshi が終わった）：自分で直せた数だけ、この回の高さに足す（NAO_UP ずつ・NAO_MAX 問まで。とっくんの回は、高さの記録が無いので たびにだけ足す）
  //   戻り値 { m（足した高さ）, newBest（それで新記録になった）}
  //   all ＝ 今回の1組を ぜんぶ直せた：遊んだ回の控えに nao: true（小2の絵にっきの シール）
  I.naoshiDone = function (solved, all) {
    var r = S.result, out = { m: 0, newBest: false }, n;
    if (!r) return out;
    n = Math.max(0, Math.min(T.NAO_MAX, r.nao0 + solved) - r.nao0);
    r.nao0 += n;
    r.naoN = (r.naoN || 0) + solved;
    out.m = Math.round(r.base * T.NAO_UP * n);
    commit(function (pr) {
      var g = M.open(pr), a, wore, id, pay = r.owe && r.naoN >= NB.Deco.FIX_N;
      if (pay) {
        wore = Object.assign({}, g.deco && g.deco.on);
        id = NB.Deco.earn(g, pr.grade, { own: NB.Deco.OWN_MIN, now: Date.now(), day: M.dayKey(Date.now()) });
        if (id) out.deco = { id: id, was: wore[NB.Deco.get(id).slot] || '' };
        r.owe = false;
        r.goal = NB.Collect.cardGoal(g, pr.grade, Date.now(), { alt: r.alt, tier: r.tier, way: r.way, next: '', toku: r.mode === 'toku', jiku: r.mode === 'jiku', own: NB.Deco.OWN_MIN });
        if (Array.isArray(pr.sessions)) pr.sessions.forEach(function (x) { if (x && x.game === 'nobori' && x.t === r.t) { delete x.owe; if (id) wearNote(x, g); } });
        out.paid = true;
      }
      if (out.m > 0) {
        if (r.mode !== 'fly') g.total = Math.round(g.total + out.m);
        else { a = M.addNao(g, r.t, out.m, pr.sessions); out.newBest = a.newBest && !r.newBest; }
      }
      if (all && Array.isArray(pr.sessions)) pr.sessions.forEach(function (x) { if (x && x.game === 'nobori' && x.t === r.t) x.nao = true; });
      S.save = g;
    });
    if (all) r.naoAll = true;
    if (out.m > 0) { r.alt += out.m; if (out.newBest) { r.newBest = true; r.cmp = { kind: 'was', m: r.best, d: r.alt - r.best }; if (!r.head || r.head.kind !== 'perfect') r.head = { kind: 'best' }; } else if (r.cmp && r.cmp.kind !== 'was') { r.cmp = r.best - r.alt + 1 <= Math.max(T.NEAR_M, r.best * T.NEAR_RATE) ? { kind: 'near', m: r.best - r.alt + 1 } : { kind: 'best', m: r.best }; } }
    ev('naoshidone', { solved: solved, plus: out.m, alt: r.alt, newBest: out.newBest });
    return out;
  };

  // テンキーを止める・もどす（受け付けない間は、沈まない・光らない。少し薄くなって「まだ」が見える）
  function padOn(on) { S.padOff = !on; UI.padOn(on); }
  I.padOn = padOn;
  // 止めている間もテンキーをたたき続けている：もう少しだけ待つ（結果を見ないうちに、次の回が始まらないように）
  I.padTap = function (now) {
    if (S.padOff && S.scene === 'result' && !(S.ending > 0) && !S.gift) S.guardUntil = Math.min(S.guardMax, Math.max(S.guardUntil, now + T.RESULT_GUARD_ADD_MS));
    else if (S.padOff && S.scene === 'drillend' && NB.Drill) NB.Drill.padTap(now);
  };

  // ラストジャンプが終わったら：もらったものが あれば画面いっぱいの「もらった！」（present.js）→ 結果と「次の回の1問目」
  function showResult(now) {
    S.slow = 1;
    UI.setEnding(false);
    var r = S.result, gift = NB.Present ? NB.Present.pick(r) : null;
    r.more = gift ? gift.rest : [];                          // 画面いっぱいで見せるのは1つだけ。のこりは結果のカードに小さく
    // ◆ 小5で、かざりが小さい知らせのほうに回った（なかまと重なった）：聞かずに付けない
    r.more.forEach(function (m) { if (m.kind === 'deco' && S.profile.grade >= 4) I.decoLater(m.id, m.was); });
    // 結果のあいだは雲の上で待つ。次の回の相手と道もここで決まる
    // ★ 小2は、盤を休ませる（「おわったのに もう問題が出てる」）。つぎの1問は「もう1回！」を押してから
    S.rest = S.profile.grade < 4;
    if (S.rest) { S.nextGhost = null; S.nextWay = NB.Ways ? NB.Ways.next(S.save, S.profile.grade, Date.now()) : 'machi'; if (NB.Hub) NB.Hub.refresh(); }
    else I.prepare(now);
    S.gift = !!gift;
    if (gift) {
      Fx.clear();                                            // ラストジャンプの言葉・粒を、カードの画面に のこさない
      S.guardUntil = Infinity;
      NB.Present.open(gift, function (fly) { S.gift = false; if (fly) I.armTrait(); card(performance.now(), r); });
    } else card(now, r);
  }
  // ★ 写した問題が半分をこえた回：3問 直したので、その場で ごほうびの数え方が進む。もらえたら、画面いっぱいの「もらった！」
  I.giftNow = function (o, done) {
    S.gift = true;
    S.guardUntil = Infinity;
    NB.Present.open(Object.assign({ kind: 'deco', rest: [] }, o), function () { S.gift = false; S.guardUntil = performance.now() + T.RESULT_GUARD_MS; S.guardMax = S.guardUntil + T.RESULT_GUARD_MAX_MS; done(); });
  };
  function card(now, r) {
    UI.showResult(r);
    Sfx.result(true, r.medal);
    if (r.head && r.head.kind !== 'arrive' && NB.Render.joy) NB.Render.joy(0.35);
    if (r.rankUp) { UI.celebrate(r.rankUp); Sfx.rankUp(); ev('celebrate', { rank: r.rankUp.rank }); }
    S.guardUntil = now + T.RESULT_GUARD_MS;
    S.guardMax = now + T.RESULT_GUARD_MAX_MS;
    ev('card', { head: r.head ? r.head.kind : null, goal: r.goal ? r.goal.kind : null });
  }

  // ------------------------------------------------------------------ 毎フレーム

  // 時計を止めるか（4.2）：考えている間は止まる。
  //   重い問題（星に乗る）は はじめから。ほかの問題は、本人のふだんの時間（par.usual）の THINK_AT 倍をすぎたら。助けの文が出ている間も。答えると、また動く
  //   答えを写した問題が COPY_NOSTOP 問つづいた子だけは、自分で1問とけるまで止まらない（待って写すだけだと、いつまでも終わらない）
  function clockRest(rms) {
    var st = S.stats, it = S.item, was = S.stopWhy, why = '';
    if (S.copyRun < T.COPY_NOSTOP) {
      if (it.star) why = 'star';
      else if (!S.over && (I.helpLevel() > 0 || S.gt - S.shownGt >= Math.max(T.THINK_MIN_MS, it.par.usual * T.THINK_AT))) why = 'think';
    }
    S.stopWhy = why;
    S.clockStopped = !!why;
    if (why === 'star') st.stoppedMs += rms; else if (why === 'think') st.thinkMs += rms;
    if (why === 'think' && was !== 'think') { Sfx.clockStop(); ev('clockstop', { at: Math.round(S.gt - S.shownGt) }); }
  }

  // 空は、高さと時間の どちらかで進む（4.3。1つの空は 長くても SKY_DWELL 秒）。ここは時間のほう：いまの空の中を、少しずつ上へ（大きな絵が 下へ流れて消える）。
  //   つぎの空へ うつるのは、正解した瞬間だけ（I.skyNext）。延長の間は、専用の空なので 進めない
  function skyFlow(ms) {
    var z = S.zones.sky, i = S.skyIdx, a = z[i].from, b = skyTop(i);
    S.skyMs += ms;
    if (!S.over && !S.final) S.skyAlt = Math.max(S.skyAlt, a + (b - a) * 0.9 * Math.min(1, S.skyMs / 1000 / T.SKY_DWELL));
  }
  function skyTop(i) { var z = S.zones.sky; return i + 1 < z.length ? z[i + 1].from : z[i].from + Math.max(60, S.zones.ref * 0.35); }
  // 正解した：この空に もう長くいる（つぎの1問を考えているうちに SKY_DWELL をこえる）なら、つぎの空へ。soon ＝ つぎの1問の見こみ（ms）
  I.skyNext = function (soon) {
    var z = S.zones.sky, nx = z[S.skyIdx + 1], sec = S.skyMs / 1000;
    if (!nx || S.over || S.final || sec < T.SKY_DWELL_MIN || sec + Math.min(9, soon / 1000) < T.SKY_DWELL) return;
    if (nx.tier > 5 && S.alt < S.zones.ref * T.SKY_FAR_MIN) return;
    S.skyAlt = Math.max(S.skyAlt, nx.from + 1);
    ev('skytime', { id: nx.id, sec: Math.round(sec * 10) / 10 });
  };

  function update(dt, now) {
    var dms = dt * 1000, c = S.ch, i;
    // 時計（延長の持ち時間・止めた時間）は、頭打ちなしの実時間で進める（描画が遅い端末で時計が遅れない）
    var rms = S.lastNow ? clamp(now - S.lastNow, 0, 250) : dms;
    S.lastNow = now;
    S.gt += dms;
    if (S.padOff && !(S.ending > 0) && !S.gift && !S.rest && now >= S.guardUntil && !P.paused) padOn(true);
    var fdt = dt * S.slow;        // 飛び方・エフェクトの時間（スローモーション）

    if (S.scene === 'play' && S.item) {
      var it = S.item, j = S.judge, st = S.stats;
      // ---- 時計（重い問題・助けの文・さいごの1問・とっくんでは止まる。むかしの自分も止まる）
      if (S.final) S.clockStopped = true;
      else if (S.mode !== 'fly') { S.clockStopped = true; S.stopWhy = S.mode; }
      else {
        clockRest(rms);
        if (!S.clockStopped) {
          var before = S.clockMs;
          S.clockMs += rms;
          if (Math.floor(S.clockMs / 1000) > Math.floor(before / 1000)) S.series.push(Math.round(S.alt));
          if (S.phase === 'main' && S.clockMs >= S.playMs - T.SPURT_SEC * 1000) {
            S.phase = 'spurt';
            Sfx.spurt();
            UI.banner(tx.spurt, 'spurt');
            UI.setSpurt(true);
            ev('rush', { phase: 'spurt' });
          }
          var leftSec = Math.ceil((S.playMs - S.clockMs) / 1000);
          if (S.phase === 'spurt' && leftSec < Math.ceil((S.playMs - before) / 1000) && leftSec > 0 && leftSec <= 5) Sfx.tick(leftSec);
          if (S.phase !== 'over' && S.clockMs >= S.playMs) {
            S.phase = 'over';
            // ★ 時間が来たときに出ていた問題は、まだ延長に数えない：持ち時間の線も出さず、解けるまで待つ（まちがえても終わらない）。つぎの問題から延長の1問目
            //   （前は、重い問題の とちゅうで時間が来た子が、延長を1問も とばないまま終わっていた：5回に1回）
            S.over = { n: 0, total: 1, left: 1, carry: true };
            if (UI.help) UI.help.opts(I.helpOpts('play'));
            UI.banner(tx.overStart, 'over');                 // 決まりを、入るときに1度だけ（「まちがえるまで 飛べる！」）
            S.overBehind = !!S.ghost && S.alt <= S.ghostAlt;
            Sfx.overtime();
            UI.setSpurt(false);
            UI.setOver(true);
            Fx.wave('255,170,120');
            ev('rush', { phase: 'over' });
          }
        }
      }

      if (S.gear >= T.FEVER) st.gear5Ms += dms;

      // ---- 延長フライトの持ち時間（式バーの下の光の線）
      if (S.final) {
        // （じっくりの さいごの1問は 待つだけ。ほかは、その子のふだんより ずっと長く さわらなければ終わる）
        if (S.mode === 'fly' && S.gt - S.inputGt >= (I.helpLevel() >= 3 ? T.FINAL_READ_MS : Math.max(T.FINAL_WAIT_MS, it.par.usual * 3))) { endPlay(now, 'timeout'); return; }
      } else if (S.over) {
        if (!S.over.carry) {
          S.over.left -= rms;
          UI.setGrace(clamp(S.over.left / S.over.total, 0, 1));
          Sfx.grace(S.over.left / S.over.total);
        }
        // 打っている最中には終わらせない（1文字でも打ってあれば、打ち終わるのを少し長く待つ）。切れた直後の正解も数える（OVER_LATE_MS）
        if (S.over.left <= -T.OVER_LATE_MS && now - S.lastKeyAt >= (j.count > 0 ? T.OVER_TYPING_MS : T.SWAP_QUIET_MS)) I.enterFinal('timeout');
      }
      // ---- 着地した雲：時計が動いている間だけ、少しずつ しずむ（くずれない・落ちない）。時計が止まると、ふわっと もどる
      var sinkTo = it.timed && c.mode === 'stand' && !S.clockStopped && !S.over && !S.slip.n ? T.SINK_MAX : 0;
      S.sink += (sinkTo - S.sink) * (1 - Math.exp(-dt * (sinkTo ? 0.6 : 5)));

      // ---- 重い問題を考えている間：力の星が ふえていく（答えた瞬間に ぜんぶ飛び出す）
      if (it.star) {
        var ch = Math.min(T.CHARGE_MAX, Math.floor((S.gt - S.shownGt) / T.CHARGE_MS) + j.count);
        if (ch > S.charge) { S.charge = ch; UI.charge(ch); }
      }

      // ---- 助けの段（考え方 → 1けた → 答え）と、自動の一時停止
      if (UI.help) {
        UI.help.tick(now, S.gt - S.idleFrom);
        if (UI.help.asleep) { NB.Game.pause('idle'); return; }
      }
      Th.update(dms);
      NB.Rival.update(dms);

      // ---- むかしの自分（時計と同じ時間で登る。時計が止まっている間は、いっしょに待つ）
      if (S.ghost) {
        var gs = S.ghost.series, gi = S.clockMs / 1000, g0i = Math.floor(gi);
        S.ghostAlt = g0i >= gs.length - 1 ? gs[gs.length - 1] : gs[g0i] + (gs[g0i + 1] - gs[g0i]) * (gi - g0i);
        // 大きな合図は、時計が PASS_FROM_MS をすぎてから はじめてぬいた1回と、延長での逆転だけ。ほかは、横を追いぬく絵だけ
        var ahead = S.alt > S.ghostAlt + T.GHOST_NEAR_M;
        if (ahead && !S.ghostAhead && S.clockMs > 4000) {
          var back = !!S.over && S.overBehind && !S.overPass;
          if ((!S.passN && S.clockMs >= Math.min(T.PASS_FROM_MS, S.playMs * T.PASS_FROM)) || back) {
            Sfx.passed();
            Fx.wave('190,255,220');
            UI.banner(back ? tx.comeback : tx.passed, 'pass');
            ev('pass', { last: back });
            if (back) S.overPass = true;
            S.passN++;
          } else ev('passmini', {});
          UI.passAgain();
        }
        S.ghostAhead = ahead;
      }
    } else if (S.scene === 'play' && S.fork) {
      // ---- 分かれ道：選ぶまで待つ（時計は止まっている）。迷ったら やさしいほうが光る。長く さわらなければ 一時停止
      var fw = S.gt - S.fork.gt;
      if (fw >= T.FORK_HOT_MS && !S.fork.hot) { S.fork.hot = true; UI.forkHot(); ev('forkhot', {}); }
      if (fw >= T.FORK_IDLE_MS) { S.fork.gt = S.gt; NB.Game.pause('idle'); return; }
      Th.update(dms);
      S.sink = 0;
    } else {
      S.sink = 0;
      // ---- 待機・結果の1問目にも、助けの段（ヒントのボタン → 考え方）。時計も一時停止も無い
      if (S.item && UI.help && !S.gift && (S.scene === 'ready' || (S.scene === 'result' && !(S.ending > 0) && !S.padOff)) && !P.paused) UI.help.tick(now, S.gt - S.idleFrom);
    }

    // ---- ラストジャンプ → 結果
    if (S.ending > 0) {
      S.ending -= dms;
      if (S.ending <= 0) { S.ending = 0; showResult(now); }
    }

    // ---- 飛ぶ・着地
    if (c.mode === 'fly') {
      var hold = S.fl ? S.fl.tame : 0, t;                     // ◆ ためている間は、まだ とび出さない（着地する時刻は 変えない）
      if (S.slow !== 1) c.t0 += dms * (1 - S.slow);
      t = Math.max(0, S.gt - c.t0 - hold);
      var y1 = I.flightY(c, t);
      c.vy = (y1 - c.y) / Math.max(dt, 0.001);
      c.y = y1;
      if (c.onStar && !c.starIn && t >= T.STAR_CATCH_MS) {
        // 星が足もとに届いた（着地のかわり）
        c.starIn = true;
        c.sv -= 2.4;
        Sfx.land({ note: S.landNote });
        UI.landed('star');
        ev('land', { star: true });
      }
      if (!c.hover && t >= c.landMs - hold) I.land();
    } else c.vy = 0;
    // 足場から足場へ、横にも跳びうつる
    c.x += (c.xT - c.x) * (1 - Math.exp(-fdt * 9));
    // 立って待っている間は、その場で小さくはずむ
    if (c.mode === 'stand') {
      S.idleT = (S.idleT || 0) + dms;
      var beat = S.scene === 'play' ? (S.clockStopped ? 900 : 620) : 1100;
      if (S.idleT >= beat) { S.idleT = 0; c.sv -= S.scene === 'play' && !S.clockStopped ? 2.6 : 1.7; }
    } else S.idleT = 0;
    // つぶれ・のび（ばね）。打っている間は一段しゃがむ
    var target = 1 - 0.1 * c.crouch, fl = S.fl;
    if (c.mode === 'fly' && fl && fl.tame > 0 && S.gt < fl.t0 + fl.tame) { c.sy = 0.6; c.sv = 0; fl.sprung = false; }      // ◆ ためている間は、ぎゅっと ちぢむ
    else {
      if (c.mode === 'fly' && fl && fl.tame > 0 && fl.sprung === false) { fl.sprung = true; c.sv = 13 + 6 * Math.min(1.2, fl.pw); }
      c.sv += ((target - c.sy) * 260 - c.sv * 15) * fdt;
      c.sy = clamp(c.sy + c.sv * fdt, 0.55, 1.55);
    }
    if (c.crouch > 0 && (!S.judge || S.judge.count === 0)) c.crouch = Math.max(0, c.crouch - dt * 6);
    if (c.spin > 0) c.spin = Math.max(0, c.spin - fdt * 2.2);

    // ---- カメラ。数字と空（m）と、はしご（px）を別々に追いかける。結果から再発射した直後は、地上まで一気に下りる
    var ease = 1 - Math.exp(-fdt * S.camK);
    S.camAlt += (S.alt - S.camAlt) * ease;
    S.camSky += (S.skyAlt - S.camSky) * ease;
    if (Math.abs(S.alt - S.camAlt) < 0.05) S.camAlt = S.alt;
    if (Math.abs(S.skyAlt - S.camSky) < 0.05) { S.camSky = S.skyAlt; if (S.diving) { S.diving = false; S.camK = 6.5; S.pxK = T.CAM_K; } }
    NB.Flight.cam(dt, fdt);                                   // ◆ はしごのカメラ（ため → ばね）。S.scrollPx ＝ この1フレームで流れた px
    // 足場を1段ずつ通りすぎる（とばした段ほど、星が多く集まる）
    var kNow = Math.floor(S.camPx / T.STEP_PX + 0.25);
    if (S.diving || kNow < S.passK) S.passK = Math.max(0, kNow);
    while (S.passK < kNow && S.scene === 'play') { S.passK++; if (S.passK < S.step) UI.passStep(S.passK); }

    // 時間を絵にする：上がっている間は遠くの雲が下へ流れつづけ、落ちはじめると上へ流れ（＝そろそろ着地）、着地すると止まる
    var want = 0;
    if (S.ending > 0) want = T.LAST_JUMP_FLOW * Math.sin(Math.PI * clamp(1 - S.ending / S.endingMs, 0, 1));
    else if (c.mode === 'fly') {
      var vyS = S.driftVy = (S.driftVy || 0) + (c.vy - (S.driftVy || 0)) * (1 - Math.exp(-dt * 6));
      if (c.hover) want = 0;
      else if (vyS < -0.015) want = Math.max(-150, vyS * 700);
      else want = 18 + 4 * S.gear + 150 * (S.fl ? S.fl.pw : 0) * NB.Flight.air().k + Math.min(120, Math.max(0, vyS) * 320);      // ◆ 大きく とんだあとほど、遠くの雲が長く流れつづける
    } else S.driftVy = 0;
    S.driftV += (want - S.driftV) * (1 - Math.exp(-dt * 3));
    S.drift += S.driftV * fdt;

    // ---- はじめて遊ぶ子の、待機の画面：しばらく何も打たなければ、テンキーを1回 光らせる（答えのキーは教えない）
    if (S.scene === 'ready' && S.item && S.judge && !S.poked && S.save && !S.save.flights && S.judge.count === 0 && now - S.shownAt >= T.READY_HINT_MS && now >= S.guardUntil) { S.poked = true; I.poke(); }

    // 重い問題を考えている間：星にのって横へすべる（雲が横に流れつづける）
    var cr = 0;
    if (S.scene === 'play' && S.item) {
      if (c.onStar && c.starIn) cr = 1;
      else if (c.mode === 'fly' && c.hover && !c.onStar && S.gt - c.t0 > 500) cr = 0.6;
    }
    S.cruise += (cr - S.cruise) * (1 - Math.exp(-dt * (cr > S.cruise ? 2.2 : 5)));
    S.windX += (T.WIND_PX + S.cruise * T.CRUISE_PX) * fdt;
    for (i = 0; i < S.plats.length; i++) {
      var pl = S.plats[i];
      if (pl.dip > 0) pl.dip = Math.max(0, pl.dip - dt * 5);
      if (pl.pop > 0) pl.pop = Math.max(0, pl.pop - dt * 3);
    }

    // ---- 空の段に入った（境目は、その子の基準高度から決めたもの。段1は だれでも3問で）
    if (S.scene === 'play' && S.zones && S.way && !(S.ending > 0)) {
      if (!S.fork) skyFlow(dms);
      var zi = M.zoneOf(S.zones.list, S.skyAlt), si = M.zoneOf(S.zones.sky, S.skyAlt), wid = S.way.id;
      if (si > S.skyIdx) {
        S.skyIdx = si;
        S.skyMs = 0;
        Fx.wave(S.zones.sky[si].dark ? '210,190,255' : '255,235,200');
        if (zi === S.zoneIdx) { if (S.zones.sky[si].dark) Sfx.galaxy(); else Sfx.twilight(); }
        ev('sky', { id: S.zones.sky[si].id, at: S.zones.sky[si].from });
      }
      if (zi > S.zoneIdx) {
        S.zoneIdx = zi;
        if (S.way.pillar && !S.pillarTop && zi >= 2) S.pillarTop = S.camPx + 1000;      // よこの柱は、段2に入ったら てっぺんが下りてくる
        if (I.tell('zone')) UI.banner(tx.placeIn(tx.place(wid, zi)), 'zone');
        Fx.wave('255,255,255');
        if (zi === 1) UI.burstCloud();
        Sfx.zone(zi);
        ev('zone', { zone: S.zones.list[zi].id, way: wid, at: S.zones.list[zi].from });
      }
      // 道で会える なかま（collect.js の ZOO）。1プレイに MET_PER_RUN まで
      if (NB.Collect && S.stats.n >= 2 && !(S.metAt > S.gt)) {
        var id = NB.Collect.meet(S.save, { way: wid, tier: S.zoneIdx, sky: S.zones.sky[S.skyIdx].id, miss: S.stats.miss, combo: S.combo, over: S.over ? S.over.n : 0, met: S.met, free: S.metN >= (S.run === 1 ? 2 : T.MET_PER_RUN) });
        if (id) {
          S.met.push(id);
          if (!NB.Collect.isFree(id)) S.metN++;
          S.metAt = S.gt + 9000;
          if (I.tell('found')) UI.banner(tx.zooFound(tx.zoo[id]), 'found');
          UI.found(id);
          Sfx.found();
          ev('found', { id: id });
        }
      }
    }
  }
  I.update = update;

  // ------------------------------------------------------------------ 一時停止

  // （長く はなれて もどったとき「だれが あそぶ？」へ出る決まりは launcher/away.js。index.html が読む）
  var pausedAt = 0;
  function onPause(reason) {
    pausedAt = performance.now();
    KG.Store.saveSoon(S.profile);                        // ふだんは 6問ごと。画面を閉じられても、とちゅうまでに解いた分を なくさない（書くのは platform.js の flush）
    // タイムアタックの途中で止まったら、その回は無かったことにする（止めて考えた回を記録にしない）
    if (NB.Drill && NB.Drill.open && NB.Drill.active()) NB.Drill.interrupted('pause');
    if (S.scene === 'play') {
      S.sceneBefore = 'play';
      if (reason !== 'nobori') P.pause('nobori');       // 画面が戻っても、ボタンを押すまで止めておく
      I.setScene('pause');
      UI.pauseInfo(I.halfAlt());
      Sfx.pause();
    }
    ev('pause', { reason: reason });
  }
  function onResume(reason) {
    var d = pausedAt ? performance.now() - pausedAt : 0;
    pausedAt = 0;
    S.lastNow = 0;
    // 考えた時間に入れない
    S.shownAt += d;
    if (S.firstKeyAt != null) S.firstKeyAt += d;
    if (S.lastKeyAt) S.lastKeyAt += d;
    S.guardUntil = Math.max(S.guardUntil, performance.now() + 350);
    if (S.item) S.pausedInProblem = true;
    // 止まっていた時間は、その回の長さ（遊んだ時間の記録 sec）にも入れない
    if (S.scene === 'pause' && S.stats && S.stats.wallStart) S.stats.wallStart += d;
    S.inputGt = S.gt;
    if (S.scene === 'pause') { I.setScene(S.sceneBefore || 'play'); Sfx.resume(); }
    ev('resume', { reason: reason });
  }
})();
