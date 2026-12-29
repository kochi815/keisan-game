/*
 * ズバッと！ほしがえし — たたかいの張り（群れが へっていくこと・敵の「1歩」・はた・来るぞ・つばぜり合い・必殺技）
 * 数の決まりだけ（絵は field.js / render-war.js / strike.js、音は sfx.js）。tools/sim-zuba.js も このファイルをそのまま回す。
 * はたが1本になったとき・0本の「さいごの しょうぶ」は last.js、「強敵」の決まりは strong.js。
 *
 * 子どもが覚えるのは3つだけ：切ると 敵が ほんとうに へる ／ まちがえると 敵が1歩 来る ／ 来るぞ（赤い輪）の間に答えると はねかえす。
 *   群れ（wave）… 1つの かたまり。補充しない。正解1つで 1/hits ずつ へって、からっぽになると「そうくずれ」。
 *                  すこし地面だけの間があって、つぎの群れが走りこむ。hits は その子の1発の間隔から（1つの群れ＝約 15 秒）
 *   1歩（B.step 0/1）… 時計では動かない緊張。まちがえた問題1つで 敵が はたの手前まで来る（1）。そこで もう1つ まちがえると はたが1本たおれる。
 *                  つづけて tune.step.back 問 一発で解くか、群れ（相手）を たおすと、もとの所へ下がる（0）。考えている間は いつまでも待つ。
 *                  小2と ゆっくりな子は、1合戦に何回か、まちがえても 自分で直せば「ふみとどまった！」（B.kept）。上手な子（本気度）と 武将の前では、1つの まちがいで はたが1本（B.edge）
 *                  **まちがえた直後と、ヒントを読んでいる間は、何も起きない**（docs/spec-final3.md 3.2）。決めるのは 解き終わったとき（settle）で、見せるのは その一撃の少しあと：はたが ゆれる（step）／かたむいて もどる（held）／たおれる（fall）。
 *                  その一撃で 群れを からっぽにした・武将を たおしたなら、何も起きない。答えを写しただけ（まちがえていない）なら、1歩 来るだけ
 *   来るぞ（B.threat）… 突撃（charge）・大技（boss。1合戦に ring.bigMax 回まで）。急かしてよい問題（par.calm でも heavy でもない・重さ ring.std まで・復習でも弱点でもない・助けが出ていない・前の問題をまちがえていない）だけ。
 *                  時間は 出題エンジンの par.fair（その子の実力が物差し。掛け直さない）。ms のうちに答える → はねかえす／間に合わない → はたが1本。
 *                  同じ問題で まちがえた・ヒントを押した → 輪は青くなって「まってるよ」。そのあと自分で解ければ はねかえしたことになる
 *                  ゆっくりな子（W.gentle）には はじめから青い輪：待っていて、はねかえせたら得をするだけ。はじめての日（B.day1）は、間に合わなくても 輪が青くなるだけで、はたは たおれない
 *   寄ってくる（c.lure）… 小5で 本気度1以上・ゆっくりでない子が、かんたんな式（lure.std まで）で ふだんの lure.k 倍 止まったときだけ、敵が 目に見えて はたの手前まで寄る。はたは たおれない
 *   考える問題（heavy・calm）の間は つばぜり合い（c.clash）：待っている間も戦っていて、正しい1字ごとに押す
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
  function word(key, style) { return ZB.Art.label(T(key), style); }

  // ------------------------------------------------------------ 合戦のはじめ（heat = 本気度 0〜3。出題エンジンの begin の返事）
  W.begin = function (B) {
    var n = X.save.battles | 0, a, R = Tune.ring, h = B.heat | 0;
    B.speed = B.slow ? 'slow' : B.kidPace > 0 && B.kidPace < Tune.paceFast ? 'fast' : 'mid';
    B.maxFlags = B.strong ? Tune.strong.flags : n < 3 ? Tune.flags : Math.min(Tune.flags, Tune.heatFlags[h]);
    B.flags = B.maxFlags;
    // 1歩の きびしさ：edge 0 まちがい2つで はたが1本／1 武将・大将の前では まちがい1つで1本／2 いつでも1つで1本（本気の敵）。kept = 自分で直せば ふみとどまれる回数
    a = Tune.step[G.gradeKey()];
    B.edge = B.strong ? 2 : n < a.from ? 0 : h >= a.all ? 2 : h >= a.boss && B.speed !== 'slow' ? 1 : 0;      // はじめの日の3合戦は、いつも やさしいまま（「敵が 本気を出した！」と言ってから きびしくする）
    B.day1 = ZB.Meta.today(X.save) >= n;          // はじめての日（いままでの合戦が ぜんぶ きょう）：大技・突撃で はたを たおさない
    B.pace1 = []; B.nBig = 0; B.fell = false; B.stepAt = 0;      // この合戦での 1問ごとの（かかった時間 ÷ 目安）・大技の数・いま はたが たおれた（まちがいで）・敵が1歩 出る時刻
    B.kept = B.speed === 'slow' ? Tune.step.slowSave : a.save;
    a = n < 1 ? R.first : n < 3 ? R.early : R.later;
    B.due = { van: a.van | 0, duel: a.duel | 0, melee: a.melee | 0, gen: a.gen | 0 };       // この幕で、まだ来る突撃・大技の数
    if (n >= 3 && h >= R.heatMore) B.due.melee++;
    if (n >= R.castleFrom && X.stage.n === 3) B.due.gen++;
    if (B.strong) { B.due.melee++; B.due.duel = 0; B.due.gen = 1; }      // 強敵：大技は 大王の2連続だけ（1合戦に2回まで）
    B.chargeAt = 1 + Math.floor(X.rng() * (B.speed === 'slow' ? 2 : 3));      // 群れに何発入れたら 突撃してくるか（毎回 同じ所で来ない）
    B.gap = 0;                   // つぎの「来るぞ」まで、軽い問題をあと何問はさむか
    B.chain = 0;                 // 強敵の大技は2連続：のこり
    B.after = false;             // 直前の問題を まちがえた・助けが出た（つぎの1問では「来るぞ」を出さない）
    B.step = 0; B.good = 0;      // 敵の1歩・それからの つづけて一発
    B.threat = null; B.wave = null;
    B.war = { n: 0, won: 0, lost: 0, up: 0, steps: 0, held: 0 };      // 来た数・はねかえした数・たおれた はた・もどった はた・敵の1歩・ふみとどまった数
    B.waza = { ready: false, shown: false, want: 0, n: 0, at: -99 };
    B.quiet = B.plan.odd === 'yoru';               // 夜の見回り：先陣の敵は ねている
    B.beats = [];                // 1発の間隔（つぎの合戦の群れの大きさを決める）
    F.flags(B.flags, false, B.maxFlags);
  };

  // ------------------------------------------------------------ 群れ
  // 群れ1つを何発で からっぽにするか
  function hitsOf() { var b = X.save.beat > 0 ? X.save.beat : Tune.beat0; return clamp(Math.round(Tune.waveSecs / b), Tune.waveHits[0], Tune.waveHits[1]); }
  // つぎの群れ。wait = 走りこむまでの ms（からっぽの地面を見せる間）。hits を省くと、その子の1発の間隔から
  W.wave = function (kind, wait, hits) {
    var B = X.B, now = performance.now();
    B.wave = { kind: kind, left: 1, hits: hits || (kind === 'saki' ? Tune.sakiHits : hitsOf()), size: Math.round(Tune.waveSize[kind] * Tune.heatSize[B.strong ? 3 : B.heat | 0]), at: now + (wait || 0), on: false, n: 0 };
    B.front = 0; B.step = 0; B.good = 0;
    if (!(wait > 0)) arrive(B);
  };
  function arrive(B) {
    var w = B.wave;
    if (!w || w.on) return;
    w.on = true; w.onAt = performance.now();
    B.front = B.quiet ? 0 : Tune.front0;
    F.waveIn(w.size, { kind: w.kind, sleep: B.quiet });
    Sfx.waveIn(w.kind === 'saki' ? 0 : w.kind === 'melee' ? 2 : 1);
    G.log('wave', { kind: w.kind, hits: w.hits });
  }
  // 正解1つぶん へらす。戻り値 { cut: 絵で飛ばす数, goal: のこる数, clear: からっぽになったか }
  W.cut = function (rank, copied, parry, all) {
    var B = X.B, w = B.wave, d, was, q;
    if (!w) return { cut: 0, goal: 0, clear: false };
    arrive(B);                   // まだ走りこむ前に つぎの正解が来た（速い子）：待たせずに入ってくる
    was = w.left;
    d = copied ? Tune.waveCut.copy : Tune.waveCut[rank || 'none'] * (parry ? Tune.waveCut.parry : 1);
    w.left -= d / w.hits;
    w.n++;
    if (all || w.left <= 0.35 / w.hits) w.left = 0;        // さいごの数ひきだけ のこさない
    q = Math.round(w.size * was) - Math.round(w.size * w.left);
    return { cut: Math.max(1, q), goal: Math.round(w.size * w.left), clear: w.left <= 0 };
  };

  // ------------------------------------------------------------ 敵の1歩（時計では動かない）
  // 歩が効く場面か：群れ・一騎打ち・総大将の連撃と おしあい。にげモク・流星タイム・とどめ・さいごの しょうぶ では動かない
  function stepping(B, c) { return !c.nige && !c.lost && !B.quiet && !(B.firstEver && B.asked <= 5) && (c.phase === 'duel' || horde(c.phase) || (c.phase === 'gen' && c.step <= B.gen.combo)) && B.flags > 0; }
  // （生まれてはじめての合戦の はじめの5問では 動かない）
  // ゆっくりな子か：ふだんが目安の gentle 倍から。まだ記録の無い日（はじめての合戦）は、この合戦の はじめの数問の速さで
  W.gentle = function () { var B = X.B, a = B.pace1; return B.kidPace >= Tune.ring.gentle || (a.length >= 3 && ZB.Score.median(a) >= Tune.ring.gentleNow); };
  // 敵が1歩 来る（解き終わった すぐあと）：はたが 大きく ゆれるだけ。字は出さない
  function forward(B) {
    B.step = 1; B.stepAt = performance.now() + Tune.step.late; B.war.steps++;
    G.after(Tune.step.late, function () { if (X.B === B && B.step && B.phase !== 'fin') { F.stepIn(1); Sfx.stepIn(); } });
    G.log('step', { n: B.war.steps, flags: B.flags });
  }
  function backward(B) { B.step = 0; B.good = 0; F.stepIn(0); }
  // 解き終わった：まちがえて直した・写した・一発。戻り値：つぎの W.after が見せること（'' なし／'step' 1歩 来る／'held' ふみとどまった／'fall' はたが1本）
  function settle(c, right, copied) {
    var B = X.B;
    if (!stepping(B, c)) return '';
    if (!c.settled && !copied) { if (right && B.step && ++B.good >= Tune.step.back) backward(B); return ''; }
    B.good = 0;
    if (!c.settled) return B.step ? '' : 'step';      // まちがえていないのに 答えが出た（小2の、時間の助け）：1歩 来るだけ
    if (!B.step && !(B.edge > 1 || (B.edge > 0 && !horde(c.phase)))) return 'step';
    if (B.kept > 0) { B.kept--; if (copied) return ''; B.war.held++; G.log('held', { flags: B.flags }); return 'held'; }      // 1合戦に step.save 回まで：はたが かたむいて、もどる
    return 'fall';
  }
  // 一撃の絵が出たあとに（game.js の correct）。gone = その一撃で 相手が いなくなった（群れが からっぽ・武将を たおした）：はたは ぶじ
  W.after = function (v, gone, now) {
    var B = X.B;
    if (v === 'held') { G.after(140, function () { F.risk(true); }); G.after(900, function () { F.risk(false); }); return; }
    if (!v || gone) return;
    if (v === 'step') forward(B); else land(null, now, 'step');
  };
  // 相手が いなくなった（群れが からっぽ・武将が たおれた・幕が変わった）
  W.clearStep = function () { var B = X.B; if (B.step) F.stepIn(0); B.step = 0; B.good = 0; };

  // ------------------------------------------------------------ 来るぞ
  // この問題を 急かしてよいか（docs/spec-final2.md 2.4・3.3）
  var TWO = /\d\d\s*×\s*\d\d|3\.14\s*×\s*\d\d/;                // 2けた×2けた・3.14×2けた：重さの目安は軽くても、時間では急かさない
  W.mayRush = function (c) { var p = c.p; return !TWO.test(String(p.text)) && c.par.std <= Tune.ring.std[G.gradeKey()] && !c.par.calm && !c.par.heavy && !p.review && !p.weak && !p.kin && !c.nige && !c.mid; };
  function full(B) { return B.war.n + (B.phase === 'gen' ? 0 : B.due.gen | 0) >= Tune.threatCap + (B.strong ? 2 : 0); }

  W.present = function (c, now) {
    var B = X.B, h = horde(B.phase), g = B.gen, combo = B.phase === 'gen' && c.step < g.combo, due = B.phase === 'saki' || B.phase === 'last' ? 0 : B.due[B.phase] | 0, light = W.mayRush(c);
    c.light = light;
    c.pressed = light && h && !B.quiet && !(B.rally > 0) && !B.calmQ && !B.after;      // 群れが 足ぶみして じりじり寄る（見た目だけ。はたまでは来ない）
    c.clash = !c.nige && !c.mid && !!c.par.heavy && (h || B.phase === 'duel' || (B.phase === 'gen' && c.step <= g.combo));
    B.calmQ = false; B.soft = W.gentle();
    F.clash(c.clash ? (h ? 'guard' : 'boss') : '');
    // かんたんな式（小5・本気度1から・ゆっくりでない子）：ふだんの lure.k 倍 止まったら、敵が寄ってくる（下の tick）
    c.lure = G.gradeKey() === 5 && B.hot >= 1 && !B.quiet && !c.nige && !c.mid && !c.par.heavy && !p1(c) && c.par.std <= Tune.lure.std && !W.gentle() && (h || B.phase === 'duel' || (B.phase === 'gen' && c.step <= g.combo)) ? Math.max(Tune.lure.min, c.par.usual * Tune.lure.k) : 0;
    if (!light || B.after || B.rally > 0 || B.lastDue || B.flags <= 0) return;
    if (B.chain > 0 && B.phase === 'gen' && combo) { B.chain--; start(c, 'boss', now); return; }      // 強敵：はねかえした すぐ次に もう1発
    if (B.gap > 0) { B.gap--; return; }
    if (due <= 0 || B.asked <= 2 || (h && full(B))) return;
    if (!h && B.nBig >= Tune.ring.bigMax) return;
    if (h ? B.wave && B.wave.on && B.wave.n >= at(B) && !B.quiet && now - B.wave.onAt > Tune.ring.calm : B.phase === 'duel' ? B.duel.made && B.duel.left < B.duel.total : combo && c.step >= 1) {
      B.due[B.phase]--;
      B.gap = h ? (B.speed === 'slow' ? 2 : 3) : 1; B.chargeAt = 1 + Math.floor(X.rng() * (B.speed === 'slow' ? 2 : 3));
      if (B.strong && B.phase === 'gen') { B.chain = Tune.strong.chain - 1; B.gap = 0; }
      start(c, h ? 'charge' : 'boss', now);
    }
  };
  function p1(c) { return !!(c.p.review || c.p.weak || c.p.kin); }
  // 群れの幕で、つぎの1問に「来るぞ」を出したい所か（acts.js の pick：小5は 急かさない計算が多く、待っているだけだと1度も来ない）
  W.wantRing = function () { var B = X.B, w = B.wave; return horde(B.phase) && B.due[B.phase] > 0 && B.asked > 2 && !!w && w.on && w.n >= at(B) && B.gap <= 0 && !B.after && !(B.rally > 0) && !B.quiet && !B.lastDue && B.flags > 0 && !full(B); };
  function at(B) { return Math.min(B.chargeAt, Math.max(1, B.wave.hits - 1)); }      // 小さな群れ（ゆっくり考える小5は 2〜3発）でも、さいごの1発までに
  function start(c, kind, now) {
    var B = X.B, first = !X.save.ringN, ms = c.par.fair * (first ? Tune.ring.firstK : 1), soft = W.gentle();
    if (kind === 'boss') B.nBig++;
    X.save.ringN = (X.save.ringN | 0) + 1;                      // はじめての輪は見本：長めに
    B.threat = { kind: kind, t0: now, ms: ms, f0: B.front, beatAt: now + 600, wait: soft, soft: soft, two: B.chain > 0 && kind === 'boss' };
    B.war.n++;
    if (soft) {                  // ゆっくりな子：はじめから青い輪「まってるよ」。時計は無い。解けたら はねかえせる（得をするだけ）
      X.ui.threat(-1); F.threat(kind, true); Sfx.threatWait();
      if (first) Fx.setBanner(word(kind === 'boss' ? 'oowazaSoft' : 'chargeSoft', 'banner'), word('parrySoft', 'sub'), 1.9); else Fx.text('num', word(kind === 'boss' ? 'oowazaSoft' : 'chargeSoft', 'wait'), F.W * 0.5, F.H * (kind === 'boss' ? 0.3 : Fx.banner ? 0.38 : 0.22), { k: 1, d: 1.7 });
      G.log('danger', { n: B.war.n, kind: kind, ms: 0, soft: true, key: c.p.key });
      return;
    }
    c.timed = true;
    X.ui.threat(ms);             // 式の上に「来るまでの時間」の線（ふだんは出ていない）
    F.threat(kind);
    Sfx.threat(kind);
    // やることを言葉で：はじめての輪と、強敵の 2れんぱつ。あとは小さく
    if (first) Fx.setBanner(word(kind === 'boss' ? 'oowaza' : 'charge', 'banner'), word('parryGo', 'sub'), 1.7);
    else Fx.text('num', word(B.threat.two ? 'oowaza2' : kind === 'boss' ? 'oowaza' : 'charge', 'warn'), F.W * 0.5, F.H * (kind === 'boss' ? 0.3 : Fx.banner ? 0.38 : 0.2), { k: 1, d: 1.1 });      // 総大将の名札（上から 0.17 まで）に重ねない
    G.log('danger', { n: B.war.n, kind: kind, ms: Math.round(ms), key: c.p.key });
  }
  function clear() { var B = X.B; B.threat = null; F.threat('', 0); X.ui.threat(0); }
  W.calm = function () { if (X.B && X.B.threat) clear(); };
  // 同じ問題で まちがえた・ヒントを押した・考え方が出た：輪は止まって青くなる（「まってるよ」）。答えが出たら 静かに消える
  W.hold = function (lv) {
    var th = X.B && X.B.threat;
    if (!th) return;
    if (lv >= 3) { clear(); return; }
    if (th.wait) return;
    th.wait = true; if (X.cur) X.cur.timed = false; X.ui.threat(-1); F.threatWait(); Sfx.threatWait();
    Fx.text('num', word('waiting', 'wait'), F.W * 0.5, F.H * (th.kind === 'boss' ? 0.3 : 0.22), { k: 1, d: 1.6 });
    G.log('hold', { kind: th.kind });
  };

  // 間に合わなかった・はたの手前で まちがえた：はたが1本たおれる。主人公がのけぞって、いきおいが1段下がる。敵は 勝ちほこって いちど さがる
  // why = 'step'（まちがい）：数は いま決まり、絵は その問題を解いた一撃の すこしあと（step.late）
  function land(c, now, why) {
    var B = X.B, kind = why || B.threat.kind, late = why ? Tune.step.late : 0;
    if (B.threat) clear();
    F.risk(false);
    B.step = 0; B.good = 0; B.chain = 0; F.stepIn(0);
    if (c) { c.pressed = c.timed = false; c.lost = true; c.lure = 0; }
    if (B.flags > 0 && ZB.Acts.friendGuard()) { B.front = Tune.front0; F.startle(1); return; }     // なかまが 受けとめてくれた：はたは たおれない（1合戦に1回）
    B.war.lost++;
    if (B.flags > 0) B.flags--;
    if (!B.flags) B.lastDue = true;
    if (why) B.fell = true;
    B.front = Tune.front0;
    B.gap = Math.max(B.gap, 2);
    G.log('flag', { left: B.flags, kind: kind });
    if (!why) G.dropIkioi();      // まちがいのぶんは、もう 下がっている（game.js）
    function show() {
      if (X.B !== B || B.phase === 'fin') return;
      F.flags(B.flags, false, B.maxFlags);
      F.struck(kind);
      Sfx.flagDown();
      ZB.Last.flagDown(kind);
    }
    if (late) G.after(late, show); else show();
  }

  // ------------------------------------------------------------ 毎フレーム（打っている問題 c がある間）
  W.tick = function (dt, now, c) {
    var B = X.B, th = B.threat, open = !!c && !c.done, k, w = B.wave;
    if (w && !w.on && now >= w.at && B.phase !== 'last') arrive(B);
    F.noAnger = !!B.soft || !!(th && th.wait) || X.help.level > 0;      // 「待ってるよ」と言いながら おこった顔を見せない・考え方を読んでいる子を おこって見ない
    if (!open || c.pick) return;
    // 武将・総大将が相手：すぐ答えが出ないときは、軽い問題でも つばぜり合いに（向かい合って立っているだけ、にしない）
    if (!th && !c.clash && !c.nige && !c.mid && now - c.shownAt >= Tune.clashAfter && F.boss && (B.phase === 'last' || (B.phase === 'duel' && B.duel.made) || (B.phase === 'gen' && c.step <= B.gen.combo))) { c.clash = true; F.clash('boss'); }
    // 群れの幕の 急かさない問題：しばらく考えていたら、群れから がんこものが とび出してくる（すぐ解ける子には出ない。毎回 同じ絵にしない）
    if (!th && !c.clash && !c.light && !c.nige && !c.mid && horde(B.phase) && w && w.on && w.left > 0 && now - c.shownAt >= Tune.clashHorde) { c.clash = true; F.clash('guard'); }
    if ((c.nige || c.mid) && !c.clash && now - c.shownAt >= Tune.clashAfter * 1.4) { c.clash = true; if (c.nige) F.nigeClash(); else F.clash('boss'); }
    if (th) {
      if (th.wait) return;
      k = clamp((now - th.t0) / th.ms, 0, 1);
      F.threatK = k;
      // 突撃：いきなり はたの手前まで走ってきて、そこから じりじり
      if (th.kind !== 'boss') B.front = Math.max(B.front, k < 0.12 ? th.f0 + (Tune.dangerAt - th.f0) * k / 0.12 : Tune.dangerAt + (1 - Tune.dangerAt) * (k - 0.12) / 0.88);
      if (now >= th.beatAt) { th.beatAt = now + Math.max(260, 620 - 380 * k); Sfx.threatBeat(k); }
      // 輪が しまりきっても、すこしだけ待つ（grace）：0.02 秒おくれの正解で はたを たおさない。打っている途中なら、その字のあと typing ms まで（graceMax まで）
      if (k >= 1 && now - th.t0 - th.ms >= (c.judge.count > 0 ? clamp(c.idleFrom + Tune.ring.typing - th.t0 - th.ms, Tune.ring.grace, Tune.ring.graceMax) : Tune.ring.grace)) { if (B.day1) W.hold(0); else land(c, now); }      // はじめての日は、輪が青くなって 待つ
      return;
    }
    // かんたんな式で 手が止まった：敵が 目に見えて寄ってくる（はたは たおれない。解けば すぐ押し返す）
    if (c.lure && !c.lured && now - c.idleFrom >= c.lure && X.help.level === 0 && !c.judge.misses) {
      c.lured = true; B.lured = (B.lured | 0) + 1;
      F.lure(true); Sfx.stepIn(); G.log('lure', { key: c.p.key, ms: Math.round(now - c.shownAt) });
    }
    if (!horde(B.phase)) return;
    // 群れの先頭：1歩 来ていれば はたの手前。そうでなければ、急かしてよい問題の間だけ 足ぶみして 少し寄る
    if (c.lured) B.front += (Tune.lure.at - B.front) * Math.min(1, dt * 0.75);
    else if (B.step) { if (now >= B.stepAt) B.front += (Tune.step.at - B.front) * Math.min(1, dt * 7); }
    else if (c.pressed && w && w.on && B.front < Tune.front0 + Tune.creep) B.front += Tune.creep * dt * 1000 / Math.max(900, c.par.usual);
  };

  // 正解した瞬間：来ていた突撃・大技を はねかえしたか。敵を押し返す。戻り値 { parry: はねかえした, held: ふみとどまった, v: このあと W.after が見せること }
  W.solve = function (c, rank, clean, right, copied, now) {
    var B = X.B, th = B.threat, parry = false, v;
    if (c.lured) { F.lure(false); B.front = Math.min(B.front, Tune.front0); }
    if (th) {
      if (copied) clear();
      else { parry = true; clear(); B.war.won++; G.log('pushback', { kind: th.kind, left: th.wait ? 0 : Math.max(0, Math.round(th.ms - (now - th.t0))), wait: th.wait }); }
    }
    v = settle(c, right, copied);
    if (parry && right && B.step) backward(B);
    if (parry && !right) B.chain = 0;
    B.front = parry ? Math.min(B.front, 0.12) : copied ? B.front : clamp(B.front - (right ? Tune.push[rank || 'A'] : Tune.push.none), 0, 1);
    B.after = !right;
    return { parry: parry, held: v === 'held', v: v };
  };
  // れんぞく正解で、はたが1本もどる（1本のときの「ぎゃくてん」は last.js）
  W.streak = function (run) {
    var B = X.B;
    if (run > 0 && run % Tune.flagRun === 0 && B.flags > 1 && B.flags < B.maxFlags) { W.flagUp(); return true; }
    return false;
  };
  W.flagUp = function () { var B = X.B; B.flags = Math.min(B.maxFlags, B.flags + 1); B.war.up++; F.flags(B.flags, true, B.maxFlags); Sfx.flagUp(); G.log('flagup', { left: B.flags }); };

  // ------------------------------------------------------------ 必殺技：いきおいが満タンのとき、すきな時に撃てる（1合戦目から。1合戦に2回まで）
  W.charge = function () {       // 正解のたびに：ためられるか
    var B = X.B, z = B.waza, first;
    if (z.ready || z.n >= Tune.waza.max || B.ikioi < 4 || B.n - z.at < Tune.waza.run) return;
    z.ready = z.shown = true; z.want = 0; X.ui.waza(true); Sfx.wazaReady();
    first = !X.save.wazaN;
    if (first && B.phase !== 'fin') Fx.setBanner(word('wazaFull', 'bannerGold'), word('wazaPush', 'sub'), 1.6);      // はじめて満タンになったとき 1回だけ
    G.log('waza', { state: 'ready', first: first });
  };
  // loose = ボタンを見せてよい場面か。撃てるのは、群れが もう入ってきているとき（だれもいない地面に落とさない：押した分は waza.keep の間 おぼえておいて、入ってきたら落とす）
  W.canWaza = function (loose) { var B = X.B, c = X.cur, w = B && B.wave; if (c && c.pick) return false; if (!loose && F.boss && F.boss.dying < 0 && F.boss.t < F.boss.inMs) return false; if (!loose && B && horde(B.phase) && !(c && c.mid) && !(w && w.on && performance.now() - w.onAt > 650)) return false; return !!B && B.waza.ready && G.scene === 'play' && !KG.Platform.paused && ((horde(B.phase) && !(c && c.nige)) || (B.phase === 'rush' && B.rush.on && !B.rush.last) || (B.phase === 'duel' && B.duel.made && !!c && !c.nige) || (B.phase === 'gen' && B.gen.startAt > 0 && !(c && c.step > B.gen.combo))); };
  // 必殺技の点：この合戦の「ふつうの正解1つ」の まん中の waza.worth 倍か、「いまの正解1つ」（さいごの3問）の waza.now 倍の 大きいほう。
  // 合戦の まん中だけだと、1問で 200 こ飛ぶ 総大将戦で +192 になり、「ふつうの1問より弱い必殺技」に もどってしまう
  W.wazaStars = function () { var B = X.B, m = ZB.Score.median(B.kills) || Tune.waza.stars / Tune.waza.worth; return Math.round(Math.max(m * Tune.waza.worth, (ZB.Score.median(B.lastKills) || 0) * Tune.waza.now)); };
  W.fire = function () {         // 押した。戻り値：群れの幕なら W.cut の戻り値（全滅）。相手が武将なら null
    var B = X.B, z = B.waza, h = horde(B.phase), r = null, c = X.cur;
    z.ready = false; z.n++; z.at = B.n;
    X.save.wazaN = (X.save.wazaN | 0) + 1;
    X.ui.waza(false);
    z.stars = W.wazaStars();
    B.stars += z.stars;
    if (B.threat) { clear(); B.war.won++; if (c) c.saved = true; }       // 来ていた大技も ふきとばす
    B.front = 0; W.clearStep();
    if (h && !(c && c.mid)) r = W.cut('S', false, false, true);
    G.log('waza', { state: 'fire', phase: B.phase, n: z.stars });
    return r;
  };

  W.debugLand = function (c) { land(c, performance.now(), 'step'); };
  // 一時停止から戻った
  W.shift = function (d) { var B = X.B; B.stepAt += d; if (B.threat) { B.threat.t0 += d; B.threat.beatAt += d; } if (B.wave) B.wave.at += d; };
  W.link = function (game) { G = game; X = game.X; };
})();
