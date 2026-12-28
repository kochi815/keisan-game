/*
 * ズバッと！ほしがえし — たたかいの張り（群れが へっていくこと・前線・はた3本・突撃と大技・つばぜり合い・必殺技）
 * 数の決まりだけ（絵は field.js / render-war.js / strike.js、音は sfx.js）。tools/sim-zuba.js も このファイルをそのまま回す。
 *
 * 子どもが覚えるのは3つだけ：切ると 敵が ほんとうに へる ／ 敵は はたを たおしに来る ／ 来るぞ（赤い）の間に答えると はねかえす。
 *   群れ（wave）… 1つの かたまり。補充しない。正解1つで 1/hits ずつ へって、からっぽになると「そうくずれ」。
 *                  すこし地面だけの間があって、つぎの群れが走りこむ。hits は その子の1発の間隔から（1つの群れ＝約 15 秒）
 *   前線（B.front 0〜1）… その子の「ふだんの時間」（par.usual）で frontIn だけ進む。きれいな正解で push だけ押し返す
 *   来るぞ（B.threat）… 突撃（charge）・大技（boss）・前線が はたの手前まで来た（front）。仕組みは1つ：
 *                  ms のうちに答える → はねかえす（一撃が大きくなる）／間に合わない → はたが1本たおれる（のけぞり・いきおい1段ダウン）。3本ともたおれても合戦は続く
 *   重い問題（par.heavy）の間は、前線も「来るぞ」も止まる。かわりに つばぜり合い（c.clash）：待っている間も戦っていて、正しい1字ごとに押す
 *   同じ問題で2回目が来るのは againMs あと。ヒントを自分で押した問題では、答えるまで敵が待つ
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Tune = ZB.Tune, F = ZB.Field, Fx = ZB.Fx, Sfx = ZB.Sfx, T = ZB.T;
  var G, X;
  var W = (ZB.War = {});

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function horde(ph) { return ph === 'saki' || ph === 'van' || ph === 'melee'; }
  W.horde = horde;

  // ------------------------------------------------------------ 合戦のはじめ
  W.begin = function (B) {
    var n = X.save.battles | 0, a;
    B.flags = Tune.flags;
    B.speed = B.slow ? 'slow' : B.kidPace > 0 && B.kidPace < Tune.paceFast ? 'fast' : 'mid';
    a = n < 2 ? Tune.threats.first : n < Tune.laterFrom ? Tune.threats.early : Tune.threats.later;
    B.due = { van: a.van | 0, duel: a.duel | 0, melee: a.melee | 0, gen: a.gen | 0 };       // この幕で、まだ来る突撃・大技の数
    if (B.speed === 'fast' && n >= 2) B.due.melee++;
    if (n >= Tune.laterFrom && X.stage.n === 3) B.due.gen++;
    B.chargeAt = 1 + Math.floor(X.rng() * (B.speed === 'slow' ? 2 : 3));      // 群れに何発入れたら 突撃してくるか（毎回 同じ所で来ない）
    B.gap = 0;                   // つぎの「来るぞ」まで、軽い問題をあと何問はさむか
    B.threat = null; B.wave = null;
    B.war = { n: 0, won: 0, lost: 0, up: 0 };      // 来た数・はねかえした数・はたを取られた数・もどした数
    B.waza = { ready: false, shown: false, want: 0, n: 0, at: -99 };
    B.quiet = B.plan.odd === 'yoru';               // 夜の見回り：先陣の敵は ねている
    B.beats = [];                // 1発の間隔（つぎの合戦の群れの大きさを決める）
    F.flags(B.flags);
  };

  // ------------------------------------------------------------ 群れ
  // 群れ1つを何発で からっぽにするか
  function hitsOf() { var b = X.save.beat > 0 ? X.save.beat : Tune.beat0; return clamp(Math.round(Tune.waveSecs / b), Tune.waveHits[0], Tune.waveHits[1]); }
  // つぎの群れ。wait = 走りこむまでの ms（からっぽの地面を見せる間）
  W.wave = function (kind, wait) {
    var B = X.B, now = performance.now();
    B.wave = { kind: kind, left: 1, hits: kind === 'saki' ? Tune.sakiHits : hitsOf() + (kind === 'melee' ? 1 : 0), size: Tune.waveSize[kind], at: now + (wait || 0), on: false, n: 0 };
    B.front = 0;
    if (!(wait > 0)) arrive(B);
  };
  function arrive(B) {
    var w = B.wave;
    if (!w || w.on) return;
    w.on = true;
    B.front = B.quiet ? 0 : Tune.front0;
    F.waveIn(w.size, { kind: w.kind, sleep: B.quiet });
    Sfx.waveIn(w.kind === 'saki' ? 0 : w.kind === 'melee' ? 2 : 1);
    G.log('wave', { kind: w.kind, hits: w.hits });
  }
  // 正解1つぶん へらす。戻り値 { cut: 絵で飛ばす数, goal: のこる数, clear: からっぽになったか }
  W.cut = function (rank, copied, parry, all, k) {
    var B = X.B, w = B.wave, d, was, q;
    if (!w) return { cut: 0, goal: 0, clear: false };
    arrive(B);                   // まだ走りこむ前に つぎの正解が来た（速い子）：待たせずに入ってくる
    was = w.left;
    d = copied ? Tune.waveCut.copy : Tune.waveCut[rank || 'none'] * (parry ? Tune.waveCut.parry : 1);
    w.left -= k || d / w.hits;
    w.n++;
    if (all || w.left <= 0.35 / w.hits) w.left = 0;        // さいごの数ひきだけ のこさない
    q = Math.round(w.size * was) - Math.round(w.size * w.left);
    return { cut: Math.max(1, q), goal: Math.round(w.size * w.left), clear: w.left <= 0 };
  };

  // この合戦の「来るぞ」は もう十分（大将の大技のぶんは とっておく）。自分で解けていない子（でたらめ・写してばかり）には、かかわらず来る
  function full(B) { return B.war.n + (B.phase === 'gen' ? 0 : B.due.gen | 0) >= Tune.threatCap && B.own >= 0.5 * B.n; }

  // でたらめ打ち：答えを見せてもらった式を3回以上まちがえていて、この合戦の半分も自分で解けていない（まじめに苦戦している子は ここに来ない）
  function mashing(c) { var B = X.B; return !c.nige && X.help.level >= 3 && c.judge.misses >= Tune.mashMiss && B.own < 0.5 * B.n; }

  // ------------------------------------------------------------ 問題が出た
  W.present = function (c, now) {
    var B = X.B, light = !c.par.heavy && !c.p.review && !c.nige, h = horde(B.phase), due = B.phase === 'saki' ? 0 : B.due[B.phase] | 0, g = B.gen, combo = B.phase === 'gen' && c.step < g.combo;
    c.light = light;
    c.pressed = light && h && !B.quiet && !(B.rally > 0) && !B.calmQ;
    c.clash = !!c.par.heavy && !c.nige && (h || B.phase === 'duel' || (B.phase === 'gen' && c.step <= g.combo));
    c.againAt = 0;
    B.calmQ = false;
    F.clash(c.clash ? (h ? 'guard' : 'boss') : '');
    if (due <= 0 && B.phase === 'gen' && combo && c.step >= 1 && B.flags > 0 && B.own < 0.5 * B.n) due = B.due.gen = 1;      // 写してばかりだと、大将が強気になる
    if (B.gap > 0 && B.own >= 0.5 * B.n) { if (light) B.gap--; return; }
    // 「来るぞ」：軽い問題だけ。先陣・大乱戦は 群れに1〜3発入れてから、一騎打ちは2問目、総大将は連撃の2発目から
    if (!light || due <= 0 || B.asked <= 2 || (h && full(B))) return;
    if (h ? c.pressed && B.wave && B.wave.n >= B.chargeAt : B.phase === 'duel' ? B.duel.made && B.duel.left < B.duel.total : combo && c.step >= 1) {
      B.due[B.phase]--;
      B.gap = h ? (B.speed === 'slow' ? 2 : 3) : 1; B.chargeAt = 1 + Math.floor(X.rng() * (B.speed === 'slow' ? 2 : 3));      // ゆっくりな子は 1合戦の問数が少ない：間を1問つめる
      start(c, h ? 'charge' : 'boss', now);
    }
  };
  function start(c, kind, now, ms) {
    var B = X.B, first = X.save.battles < 2, k = Tune.threatK[first ? 'first' : B.speed];
    ms = ms || Math.min(Tune.threatMax, Math.max(Tune.threatMin[first ? 'slow' : B.speed], c.par.usual * k));
    B.threat = { kind: kind, t0: now, ms: ms, f0: B.front, beatAt: now + 600, wait: false };
    B.war.n++;
    c.timed = true;
    X.ui.threat(ms);             // 式の上に「来るまでの時間」の線（ふだんは出ていない）
    F.threat(kind, ms / 1000);
    Sfx.threat(kind);
    // はじめての大技は、やることを言葉で1回だけ
    if (kind === 'boss' && !X.save.oowaza) { X.save.oowaza = 1; Fx.setBanner(ZB.Art.label(T('oowaza'), 'banner'), ZB.Art.label(T('oowazaSub'), 'sub'), 1.7); }
    else if (kind !== 'front') Fx.text('num', ZB.Art.label(T(kind === 'boss' ? 'oowaza' : 'charge'), 'warn'), F.W * 0.5, F.H * (kind === 'boss' ? 0.3 : Fx.banner ? 0.38 : 0.2), { k: 1, d: 1.1 });      // 総大将の名札（上から 0.17 まで）に重ねない
    G.log('danger', { n: B.war.n, kind: kind, ms: Math.round(ms), front: Math.round(B.front * 100) / 100 });
  }
  function clear() { var B = X.B; B.threat = null; F.threat('', 0); X.ui.threat(0); }
  W.calm = function () { if (X.B && X.B.threat) clear(); };

  // 間に合わなかった：はたが1本たおれる。主人公がのけぞって、いきおいが1段下がる。敵は 勝ちほこって いちど さがる
  function land(c, now) {
    var B = X.B, kind = B.threat.kind, had = B.flags > 0;
    clear();
    if (B.flags > 0 && ZB.Acts.friendGuard()) {     // なかまが 受けとめてくれた：はたは たおれない（1合戦に1回）
      B.front = Tune.front0; F.startle(1); if (c) { c.pressed = c.timed = false; c.againAt = now + Tune.againMs; c.lost = true; }
      return;
    }
    B.war.lost++;
    if (B.flags > 0) { B.flags--; F.flags(B.flags); }
    B.front = Tune.front0;
    G.dropIkioi();
    F.struck(kind);
    Sfx.flagDown();
    Fx.setBanner(ZB.Art.label(T(had ? 'flagDown' : 'ouch'), 'banner'), ZB.Art.label(T('flagLeft', B.flags), 'sub'), 1.1);
    if (c) { c.pressed = c.timed = false; c.againAt = now + Tune.againMs; c.lost = true; }
    G.log('flag', { left: B.flags, kind: kind });
  }

  // ------------------------------------------------------------ 毎フレーム（打っている問題 c がある間）
  W.tick = function (dt, now, c) {
    var B = X.B, th = B.threat, open = !!c && !c.done, wait, k, w = B.wave;
    if (w && !w.on && now >= w.at) arrive(B);
    if (!open) return;
    // 武将・総大将が相手：すぐ答えが出ないときは、軽い問題でも つばぜり合いに（向かい合って立っているだけ、にしない）
    if (!th && !c.clash && !c.nige && now - c.shownAt >= Tune.clashAfter && F.boss && ((B.phase === 'duel' && B.duel.made) || (B.phase === 'gen' && c.step <= B.gen.combo))) { c.clash = true; F.clash('boss'); }
    if (c.nige && !c.clash && now - c.shownAt >= Tune.clashAfter * 1.4) { c.clash = true; F.nigeClash(); }
    wait = c.hintAsked;                            // 自分でヒントを押した：敵も待つ
    if (th) {
      if (wait) { th.t0 += dt * 1000; if (!th.wait) { th.wait = true; X.ui.threat(-1); } } else {
        k = clamp((now - th.t0) / th.ms, 0, 1);
        F.threatK = k;
        // 突撃：いきなり はたの手前まで走ってきて、そこから じりじり。前線：いまの所から そのまま
        if (th.kind !== 'boss') B.front = th.kind === 'charge' ? Math.max(B.front, k < 0.12 ? th.f0 + (Tune.dangerAt - th.f0) * k / 0.12 : Tune.dangerAt + (1 - Tune.dangerAt) * (k - 0.12) / 0.88) : th.f0 + (1 - th.f0) * k;
        if (now >= th.beatAt) { th.beatAt = now + Math.max(260, 620 - 380 * k); Sfx.threatBeat(k); }
        if (k >= 1) land(c, now);
      }
      return;
    }
    if (c.pressed && !wait && B.wave && B.wave.on) {
      B.front += Tune.frontIn * dt * 1000 / Math.max(900, c.par.usual);
      if (now - B.t0 < Tune.quietMs || ((B.asked <= 2 || full(B)) && now - c.shownAt < 2.5 * c.par.usual)) B.front = Math.min(B.front, Tune.dangerAt - 0.04);
      if (B.front >= Tune.dangerAt) start(c, 'front', now, Math.max(Tune.threatMin[B.speed] * 0.8, (1 - Tune.dangerAt) / Tune.frontIn * c.par.usual * 0.8));
    } else if (!c.lost && !wait && B.flags > 0 && mashing(c) && (horde(B.phase) ? B.wave && B.wave.on : B.phase === 'duel' ? B.duel.made : B.phase === 'gen' && c.step <= B.gen.combo)) {
      start(c, horde(B.phase) ? 'charge' : 'boss', now, Tune.threatMin.slow);      // 答えが出ているのに でたらめに たたいている：重い問題でも 敵は待たない
    } else if (c.againAt && now >= c.againAt && !wait) {   // ほうっておかれている：もう一度来る
      c.againAt = 0;
      start(c, horde(B.phase) ? 'charge' : 'boss', now);
    }
  };

  W.miss = function (c) { var B = X.B; if (c.pressed && !B.threat && B.wave && B.wave.on) B.front = Math.min(Tune.dangerAt, B.front + Tune.missStep); };

  // 正解した瞬間：来ていた突撃・大技を はねかえしたか。前線を押し返す。戻り値 true ＝ はねかえした
  W.solve = function (c, rank, clean, copied, now) {
    var B = X.B, th = B.threat, parry = false;
    if (th) {
      if (copied) land(null, now);                 // 答えを写している間に、来てしまった
      else { parry = true; clear(); B.war.won++; G.log('pushback', { kind: th.kind, left: Math.round(th.ms - (now - th.t0)) }); }
    }
    if (parry) B.front = Math.min(B.front, 0.12);
    else if (copied) { if (W.horde(c.phase) && c.light && !c.lost) B.front += Tune.copyStep; } else B.front -= c.pressed ? Tune.push[clean ? rank || 'A' : 'none'] : Tune.pushStep;
    B.front = clamp(B.front, 0, 1);
    return parry;
  };
  // れんぞく正解で、はたが1本もどる
  W.streak = function (run) {
    var B = X.B;
    if (run > 0 && run % Tune.flagRun === 0 && B.flags < Tune.flags) { B.flags++; B.war.up++; F.flags(B.flags, true); Sfx.flagUp(); G.log('flagup', { left: B.flags }); return true; }
    return false;
  };

  // ------------------------------------------------------------ 必殺技：いきおいが満タンのとき、すきな時に撃てる
  W.charge = function () {       // 正解のたびに：ためられるか
    var B = X.B, z = B.waza, on = !!(X.save.took && Object.keys(X.save.took).length) || X.save.lap >= 2;
    if (!on || z.ready || z.n >= Tune.waza.max || B.ikioi < 4 || B.n - z.at < Tune.waza.run) return;
    z.ready = z.shown = true; z.want = 0; X.ui.waza(true); Sfx.wazaReady();
    G.log('waza', { state: 'ready' });
  };
  W.canWaza = function () { var B = X.B, c = X.cur; return !!B && B.waza.ready && G.scene === 'play' && !KG.Platform.paused && (horde(B.phase) || (B.phase === 'rush' && B.rush.on && !B.rush.last) || (B.phase === 'duel' && B.duel.made && !!c && !c.nige) || (B.phase === 'gen' && B.gen.startAt > 0 && !(c && c.step > B.gen.combo))); };
  W.fire = function () {         // 押した。戻り値：からっぽになったか（呼んだ側が「そうくずれ」にする）
    var B = X.B, z = B.waza, h = horde(B.phase), r = null, c = X.cur;
    z.ready = false; z.n++; z.at = B.n;
    X.ui.waza(false);
    B.stars += Tune.waza.stars;
    if (B.threat) { clear(); B.war.won++; if (c) c.saved = true; }       // 来ていた大技も ふきとばす
    B.front = 0;
    if (h) r = W.cut('S', false, false, false, Tune.waza.cut);
    G.log('waza', { state: 'fire', phase: B.phase });
    return r;
  };

  // 一時停止から戻った
  W.shift = function (d) { var B = X.B, c = X.cur; if (B.threat) { B.threat.t0 += d; B.threat.beatAt += d; } if (B.wave) B.wave.at += d; if (c && c.againAt) c.againAt += d; };
  W.link = function (game) { G = game; X = game.X; };
})();
