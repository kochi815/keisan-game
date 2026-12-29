/*
 * ズバッと！ほしがえし — 合戦の心臓部（1問の流れ：出題 → キー入力 → 判定 → 正解／ミス、いきおい・一時停止）
 * 幕の進行と にげ武将は acts.js、幕の順番は plan.js、群れ・はた・敵の1歩・来るぞは war.js、のこり1本と「さいごの しょうぶ」は last.js、強敵は strong.js、結果は result.js、点数の計算は score.js、ステージの設定は stages.js。
 * 出題エンジンの1回は begin（startBattle）→ next / report … → end（result.js の R.show か quitBattle）。取れるかどうかの点（B.pts）は、一発 1・自分で直した 0.5・写した 0。
 * 助け（考え方 → 1けた → 答え）・打った字の表示・光るキー・式の下の文は shared/help.js（KG.Help）。ここは音と演出だけを付ける。
 *   数え方（一発・自分で直した・考え方を見て・写した）は KG.Help.howOf だけで決める（押していないのに「ヒントで とけた！」と書かない）。まちがえて直した式・写した式は、つぎの式の下に 1.5 秒のこす（help.echo）。
 * まちがえた直後と ヒントを読んでいる間は静かに：いきおい・敵の1歩・はたは、解き終わったときに決める（missSettle は印を付けるだけ。W.solve → W.after）
 * 絵は描かない（field.js / render.js / strike.js）、音は鳴らし方を知らない（sfx.js）、DOM にも触らない（ui.js）。
 * 幕の切り替えは必ず「正解した瞬間」に行う（打っている最中に問題を入れ替えない）。
 * tools/sim-zuba.js は、このファイルと acts.js / war.js / plan.js / result.js / score.js / tune.js を Node でそのまま回す（絵と音は空の代役）。
 * だから「かえした星」の数は、戦場の絵の状態（画面にいる敵の数など）に左右させない。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var KG = window.KG;
  var Tune = ZB.Tune, Score = ZB.Score, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, Sfx = ZB.Sfx, T = ZB.T, W = ZB.War, L = ZB.Last;
  var G = (ZB.Game = {});
  // acts.js / war.js / result.js と分け合う状態
  var X = (G.X = { profile: null, learn: null, save: null, ui: null, help: null, rng: Math.random, B: null, cur: null, stage: null });
  W.link(G); L.link(G);

  var battleSeq = 0, presentSeq = 0, pendingPresent = false;
  var timers = [];               // 実時間の予約（一時停止中は進まない）
  var pausedAt = 0, lastInput = 0, prevInput = 0, landed = 0;
  var doneKey = null;            // 前の問題を終えたキー（2度押しの見分けに使う）
  var okKey = null, okAt = 0;    // さいごに受け取った（合っていた）キーと時刻（とちゅうの字の「トトン」の見分けに使う）
  // さいごの1字だけ残った答え（25.1_）を、はじめから打ち直した子：1字目（2）で正解になってしまうと、続き（5.12）が次の問題に流れこむ。その続きを受け流す
  var echo = { keys: [], at: 0 };
  var events = (G.events = []);

  G.scene = 'boot';
  G.hud = { show: false, stars: 0, starPulse: 9, ikioi: 0, ikioiPulse: 9, rushOn: false, rushLeft: 0, rushCount: 0, rushPulse: 9, rushHold: false, rushLast: false, bossName: '', bossTag: '',
    gate: null, foe: null, last: null, toBest: 0, prevBest: 0, crown: 0, toCrown: 0, goalOn: false, crownPulse: 9, odai: null, odaiPulse: 9 };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function label(text, style) { return Art.label(text, style); }
  G.gradeKey = function () { return X.profile.grade >= 4 ? 5 : 2; };

  function log(type, extra) {
    var e = extra || {};
    e.t = performance.now();
    e.type = type;
    events.push(e);
    if (events.length > 2000) events.splice(0, 200);
  }
  G.log = log;

  function setScene(name) {
    if (G.scene === name) return;
    G.scene = name;
    X.ui.setScene(name);
    log('scene', { scene: name });
  }
  G.setScene = setScene;
  G.after = function (ms, fn) { timers.push({ at: performance.now() + ms, fn: fn, id: battleSeq }); };
  G.direct = false;               // ランチャーを通らずに 直接 開かれた（main.js）
  G.softSave = function () { try { KG.Store.saveSoon(X.profile); } catch (e) { /* 保存できなくても続行 */ } };

  // 保存の形と、古い形の読み直しは meta.js（地図・解放・きょうのぶん も そこ）
  G.loadSave = function (profile) { return ZB.Meta.load(profile); };

  // ------------------------------------------------------------ はじめる
  G.init = function (o) {
    X.profile = o.profile; X.ui = o.ui; X.learn = o.profile.learn; X.help = o.help;
    if (o.rng) X.rng = o.rng;
    X.save = G.loadSave(X.profile);
    G.wantStage = o.stage || null;                 // 地図や URL（?stage=）で選んだステージ
    X.stage = ZB.Stages.pick(X.save, G.wantStage);
    Fx.onStarLand = function (s) {
      landed++;
      G.hud.starPulse = 0;
      F.landStar(s);
      // 空に着いた瞬間の「キラッ」（多すぎるときは間引く）
      if (!s.late && Fx.pn < 240) Fx.spawn(Art.spark, s.x1, s.y1, 0, 0, 0.28, (s.big ? 2.2 : 1) * F.u, 0.15 * F.u, 1, 0, 0);
      Sfx.starLand();
    };
    F.reset(0.55);
    setScene('title');
    lastInput = performance.now();
  };

  // 出題エンジンの公開の集計から、いまの様子：
  //   stars{スキル: 星}（わざの旗。結果の画面で「たし算の はたが きんに なった！」を言うために、合戦のはじめに控える）
  //   ms{スキル: ふだん考える時間}（「まえ → いま」が、たまたま遅かった1回とくらべただけでないかを見る）
  //   pace（いちばん新しい日の速さが、流暢の目安の何倍か。目安どおり＝1。分からなければ 1）、keyMs（キーを打つ間）
  G.learnNow = function () {
    var o = { stars: null, ms: {}, pace: 1, keyMs: 0 }, s, i;
    try { s = KG.Learn.summary(X.learn, Date.now()); } catch (e) { return o; }
    o.stars = {}; o.sum = s; o.keyMs = s.keyMs || 0;
    s.skills.forEach(function (k) { o.stars[k.id] = k.stars | 0; o.ms[k.id] = k.ms || 0; });
    for (i = s.days.length - 1; i >= 0; i--) if (s.days[i].pace > 0) { o.pace = s.days[i].pace; break; }
    return o;
  };

  // stageId を省くと、ZB.Stages.pick が決める（最初の数合戦は短い合戦、そのあとは標準）
  // o = { strong: true } … 強敵の合戦（stageId の国の城で。strong.js）
  G.startBattle = function (stageId, o) {
    var now = performance.now(), save = X.save, st = ZB.Stages.pick(save, stageId || G.wantStage), h = G.hud, strong = !!(o && o.strong), wall = Date.now(), run;
    if (strong && st.n !== 3) st = ZB.Stages.of(st.kuni, 3, st.lap);
    var before = G.learnNow(), line = strong ? 0 : ZB.Meta.crownLine(save, st);
    Art.grow = ZB.Meta.growAll(save, before.sum);
    // きょう はじめて さわる直前の控え：ランチャーを通って来たときは ランチャーがしている
    if (G.direct) { try { KG.Store.snapDay(X.profile, wall); } catch (e) { console.warn('snapDay', e); } }
    try { run = KG.Learn.begin(X.learn, { game: 'zuba', mode: strong ? 'strong' : 'play', now: wall }); } catch (e) { console.warn('begin', e); run = { heat: 0 }; }
    X.help.opts({ auto: true, button: true, toku: false, stop: true, still: false }); X.help.echo(null);
    battleSeq++;
    timers.length = 0;
    X.cur = null; X.stage = st; landed = 0; pendingPresent = false;
    var B = (X.B = {
      id: battleSeq, t0: now, stage: st.id, phase: '', phaseAt: now, firstEver: save.battles === 0, heat: run.heat | 0, hot: strong ? Math.max(2, run.heat | 0) : run.heat | 0, strong: strong,      // heat ＝ はじまりの本気度（はたの決まり）・hot ＝ いまの本気度（強敵は はじめから2。この合戦の中でも上がる：問題・寄ってくる敵・流星タイムの中身）
      hp: strong ? ZB.Strong.hpOf(save, st.kuni, before.pace) : 0,
      plan: strong ? { id: 'K', acts: Tune.strong.acts.slice(), odd: '', lord: '' } : G.wantPlan ? { id: 'X', acts: G.wantPlan.acts, odd: G.wantPlan.odd || '', lord: G.wantPlan.lord || '' } : ZB.Plan.pick(save, st, X.rng),      // 幕の順番と「今日はちがう」
      n: 0, ok: 0, miss: 0, stars: 0, asked: 0,
      right: 0, wrong: 0,        // はじめの1回で正解した数（打ちすべり・考え方を見ただけの問題も入る。結果の「せいかい」と★）・まちがえた問題の数
      own: 0,                    // 自分で解けた数（答えを見て写したものだけが入らない）
      pts: 0, nCopy: 0,         // 取れるかどうかの点（一発 1・自分で直した 0.5・写した 0）・写した数
      kills: [], lastKills: [],  // ふつうの正解1つの星（必殺技の点の物差し）・さいごの3問ぶん
      nao: KG.Naoshi ? KG.Naoshi.collect({ skipFixed: G.gradeKey() === 2 }) : null,      // 「なおし」に出す問題（結果の画面が使う）。小2は 自分で直した式を のせない（取れなかった回は、5問に足りるまで足す）
      maxStreak: 0, okRun: 0, maxKami: 0, kami: 0, kuzure: 0,
      streak: 0, ikioi: 0, maxIkioi: 0, front: 0,
      recent: [], rally: 0, weapon: ZB.Meta.wear(save).w, seen0: 0,
      times: [], quick: [], grown: [], ranks: { S: 0, A: 0, B: 0 }, words: {}, kiwa: 0, topRun: 0, bySkill: {}, fail: 0, lastAt: 0,
      sum0: before.sum || null, prevBest: ZB.Meta.bestOf(save, st), crownLine: line, stars0: before.stars, ms0: before.ms, kidPace: before.pace, slow: before.pace >= Tune.slowPace,
      tailMs: clamp((before.keyMs || 300) * Tune.tailK, Tune.tailMin, Tune.tailMax),
      mashed: G.scene === 'result' && lastInput - prevInput < Tune.mashGap,      // 結果の画面をたたき続けて始まった
    });
    F.reset(0);
    Fx.reset();
    W.begin(B);
    L.begin(B);
    ZB.Acts.begin(B, now);
    if (G.onBattle) G.onBattle(st, B.plan);        // 絵の側（配色・敵の見た目・国の決まり）をステージに合わせる（main.js）
    ZB.Acts.enter(now);                            // 1つ目の幕の群れが、もう こちらへ走ってくる
    h.show = true; h.stars = 0; h.ikioi = 0; h.rushOn = false; h.rushCount = 0; h.bossName = h.bossTag = '';
    h.toBest = B.prevBest; h.prevBest = B.prevBest; h.crown = line; h.toCrown = line; h.crownPulse = 9; h.goalOn = save.battles >= 2 && !strong; h.foe = strong ? { hp: B.hp, left: B.hp, look: ZB.Stages.lookOf(st), name: ZB.Text.lordName(st.kuni), lv: ZB.Strong.lv(save, st.kuni) } : null; B.foeAt = 1; h.gate = null; h.last = null; h.old = save.battles > 0; h.odai = B.odai; h.odaiPulse = 9; h.rushLast = false;
    X.ui.clearProblem();                           // 前の合戦のとどめの色（金）を消してから始める
    X.ui.waza(false); X.ui.threat(0);
    Sfx.bgmStart();
    setScene('play');
    lastInput = now;
    ZB.Acts.opening(st);
    log('battle', { n: save.battles + 1, stage: st.id, strong: strong, hp: B.hp, heat: B.heat, plan: B.plan.id, odd: B.plan.odd, acts: B.plan.acts.join('>') });
    G.schedule(Tune.firstDelay);
  };

  // ------------------------------------------------------------ 出題
  G.schedule = function (delay) {
    var id = battleSeq, seq = ++presentSeq;
    // フレームが遅れても 0.15 秒以内に出せるよう、描画ループではなくタイマーで出す
    setTimeout(function () {
      if (!X.B || battleSeq !== id || presentSeq !== seq) return;
      if (KG.Platform.paused || G.scene !== 'play') { pendingPresent = true; return; }
      present();
    }, delay);
  };

  function fresh(p, now) {
    var B = X.B, c = {
      p: p, judge: KG.Judge.create(p, { keep: true, tail: B.tailMs }), par: KG.Learn.par(X.learn, p), shownAt: now, idleFrom: now, firstKeyAt: null,
      missed: false, settled: false, done: false, dropAt: 0, kept: 0, hintAsked: false, copied: false,
      noTime: B.asked === 0, phase: B.phase, step: B.gen ? B.gen.step : 0, timed: false, pressed: false, clash: false, light: false, lure: 0, lured: false, pick: null, picked: '',
      frac: p.answer.keys.indexOf('/') >= 0, nige: null, mid: false, lost: false, beatAt: now + Tune.idleFirst, beatN: 0, sceneN: 0, sceneAt: 0, power: 0, hold: 0, ms: 0,
      usual: 0,                  // この式・この計算を ふだん考える時間（出題エンジンの記録の、短いほう。無ければ 0）
      big: false,                // 大きい一撃で終わったか（じっくり・一騎打ちの最後・ためた一撃。つぎの話の帯を少し待たせる）
      early: B.asked === 0 && B.mashed ? Tune.earlyMash : 0,
    };
    try { c.usual = KG.Learn.factStat(X.learn, p.key).ms || 0; } catch (e) { c.usual = 0; }
    if (B.ms0[p.skill] > 0) c.usual = c.usual > 0 ? Math.min(c.usual, B.ms0[p.skill]) : B.ms0[p.skill];
    return c;
  }
  function present() {
    var B = X.B, now = performance.now(), pair, c;
    if (!B || B.phase === 'fin') return;
    pair = ZB.Pick2 && ZB.Pick2.pair();            // 「どっちを 切る？」（choice.js）：えらぶまでは 軽いほうが X.cur（そのまま打てば 軽いほう）
    if (pair) { c = X.cur = fresh(pair.b, now); c.pick = pair; X.ui.clearProblem(); ZB.Pick2.show(c, now); return; }
    open((X.cur = fresh(ZB.Acts.pick(), now)), now);
  }
  function open(c, now) {
    var B = X.B, p = c.p, par = c.par;
    ZB.Acts.onPresent(c, now);                     // 武将の登場・流星タイムの開始・にげ武将の登場。c.phase はここで決まった幕
    B.asked++;
    F.hero.glow = 1;
    F.heroCharge(0);
    F.heroFocus(0);
    F.heroPower(0);
    X.ui.showProblem(p);
    W.present(c, now);                             // 前線・突撃・大技・つばぜり合い
    // 「来るぞ」の問題では、ヒントのボタンを すぐ出しておく（ふだんは 4.5 秒から＝輪が しまるほうが先で、止まった子が「待って」と言えなかった）。押せば 輪は青くなって待つ。とても速い子には出さない
    X.help.opts({ soon: c.timed && B.speed !== 'fast' });
    // はじめて分数の答えが出る子には、打ち方を小さく出しておく（ARCHITECTURE 11.2）
    X.help.start(p, c.judge, par, now, { note: c.frac && !(X.profile.settings && X.profile.settings.fracIntro) ? KG.Help.TEXT[X.profile.grade > 3 ? 'big' : 'kid'].form : '' });
    log('problem', { key: p.key, text: p.text, tier: p.tier, skill: p.skill, timed: c.timed || c.pressed || (B.phase === 'rush'), phase: B.phase, review: !!p.review, morn: !!(p.review && p.review.morning) || undefined, weak: p.weak || undefined, kin: p.kin || undefined, mid: c.mid || undefined, pick: c.picked || undefined, role: p.role || undefined, calm: !!par.calm, w: par.w, quick: !!p.quick, T: Math.round(par.T), usual: Math.round(par.usual), std: par.std, heavy: !!par.heavy });
  }
  // えらんだ（choice.js）：p = えらんだ問題、typed = 答えを打って えらんだ（考えた時間は はかれない）
  G.picked = function (p, which, typed, now) {
    var c = X.cur, early = c.early, t0 = c.shownAt;
    X.cur = c = fresh(p, now);
    c.picked = which; c.early = early;
    if (typed) { c.noTime = true; c.shownAt = c.idleFrom = t0; }
    open(c, now);
  };

  // ------------------------------------------------------------ キー入力（pointerdown と同じティックで呼ばれる）
  // 打った字・光るキー・式の下の文・段は KG.Help がまとめて出す（help.press）。ここは音・いきおい・敵だけ
  G.onKey = function (key) {
    var t = performance.now(), ui = X.ui;
    lastInput = t;
    var c = X.cur;
    var open = !!c && !c.done && G.scene === 'play' && !KG.Platform.paused;
    // 問題が出た直後の1打は、前の答えの最後のキーの2度押し（「トトン」と押すくせ）。何もしない（ミスにも、考えた時間にも、学習の記録にも入れない）
    var early = open && c.firstKeyAt == null && c.judge.count === 0 && c.judge.misses === 0 && t - c.shownAt < Math.max(c.early, key === doneKey ? Tune.earlySame : Tune.earlyKey);
    log('key', { key: key, accepted: open && !early, early: early || undefined });
    if (open && echo.keys.length) {
      if (c.firstKeyAt == null && t - echo.at <= X.B.tailMs && key === echo.keys[0]) { echo.keys.shift(); echo.at = t; log('ignored', { key: key }); Sfx.keyOff(); return; }
      if (!early) echo.keys = [];
    }
    if (!open || early) return;
    if (c.pick) { if (!ZB.Pick2.typed(key, t)) return; c = X.cur; }                 // 答えを打って えらんだ：その式の1字目として つづける
    var j = c.judge, ks = c.p.answer.keys, r, redo = c.kept > 0 && key === ks[0];
    // 答えの とちゅうの「トトン」：いま受け取ったばかりの字と同じキーが すぐもう1回来て、つぎの字は それではない。計算は合っているので、何もしない（44 のように つぎも同じ字なら、ふつうに受け取る）
    if (key === okKey && t - okAt <= Tune.twinMs && !c.kept && j.count > 0 && key !== ks[j.count]) { okAt = t; log('ignored', { key: key, twin: true }); Sfx.keyOff(); return; }
    r = X.help.press(j.press(key, t), key, t);
    if (r.status === 'ignored') {                  // ミスの直後 0.35 秒・まちがえた答えの続きの字：判定は受け取らない。押したことは小さな音で返す
      log('ignored', { key: key, reason: r.reason });
      Sfx.keyOff();
      return;
    }
    if (c.firstKeyAt == null) c.firstKeyAt = t;    // 考えた時間は、最初に何か押すまで
    switch (r.status) {
      case 'ok':
        c.idleFrom = t; c.kept = 0; c.sceneAt = 0; c.beatAt = Math.max(c.beatAt, t + 1900);      // 打っている間は、はなれない（1字ごとに 押しこむ）
        if (c.lured) { c.lured = false; F.lure(false); }                // 打ちはじめた：もう にげ腰
        if (c.dropAt && t <= c.dropAt) c.dropAt = 0;     // 打ちすべり：すぐ自分で打ち直した。いきおいは下げない
        okKey = key; okAt = t;
        ui.flash(key, 'ok');
        if (r.done) { doneKey = key; echo.keys = redo ? ks.slice(1) : []; echo.at = t; correct(c, t); break; }
        Sfx.key(r.index);
        F.heroCharge(j.count);
        if (c.phase !== 'rush') { F.chip(j.count, c.clash, key === '/'); Sfx.chip(j.count, c.clash); }      // 正しい1字ごとの小さな一撃（つばぜり合いなら ぐいっと押す）
        break;
      case 'miss':
        c.idleFrom = t; c.kept = j.count;
        onMiss(c, key, r, t);
        break;
      default:                   // form（分数の打ち方）・unreduced（約分わすれ）・order（一の位から）：ミスにしない。文は KG.Help が出す
        Sfx.hint();
        log(r.status, { key: c.p.key, reason: r.reason });
    }
  };

  // 助けの段が上がった（KG.Help の onChange）。ここは音と演出だけ
  G.onHelp = function (level, info) {
    var c = X.cur;
    if (!c || c.done) return;
    if (info.by === 'button') c.hintAsked = true;
    W.hold(level);                                 // 助けが出た：来ていた輪は 青くなって待つ（答えが出たら消える）
    if (level >= 3) { c.power = 0; F.heroPower(0); Sfx.reveal(); log('reveal', { key: c.p.key, by: info.by }); }
    else Sfx.assist();
  };
  G.onErase = function () { F.heroCharge(0); Sfx.keyOff(); };

  function setIkioi(level, up) {
    var B = X.B;
    if (level === B.ikioi) return;
    B.ikioi = level;
    B.maxIkioi = Math.max(B.maxIkioi, level);
    G.hud.ikioi = level;
    G.hud.ikioiPulse = up ? 0 : 9;
    Sfx.bgmLevel(level);
    if (up) Sfx.ikioi(level);
    log('ikioi', { level: level, up: !!up });
  }
  // いきおいが1段下がる（まちがえた・はたが たおれた）
  G.dropIkioi = function () { var B = X.B, lv = Math.max(0, B.ikioi - 1); B.streak = Score.streakAt(lv, B.weapon, G.gradeKey()); setIkioi(lv, false); };

  function onMiss(c, key, r, now) {
    var B = X.B;
    B.miss++;
    X.ui.flash(key, 'ng');
    Sfx.miss();
    F.heroRecoil();              // 武器が「コツン」とはじかれ、モクモクが一歩前へ
    W.hold(X.help.level);                          // 同じ問題で まちがえた：もう急かさない
    c.missed = true; c.lure = 0; if (c.lured) { c.lured = false; F.lure(false); }
    if (!c.settled && !c.dropAt) c.dropAt = now + Tune.slipMs;      // いきおいが下がるのは1問に1回・1段だけ。すぐ打ち直した「打ちすべり」では下げない
    log('miss', { key: key, problemKey: c.p.key, expected: r.expected, misses: c.judge.misses, keep: c.judge.count });
  }
  // 打ちすべりでは なかった：この問題は「まちがえた問題」。画面では何も起こさない（ヒントを読んでいる子を おどかさない）。いきおいと敵の1歩は、解き終わったときに
  function missSettle(c) { var B = X.B; c.dropAt = 0; c.settled = true; B.wrong++; B.kami = 0; B.okRun = 0; }

  // ------------------------------------------------------------ 正解（最後の1文字と同じティック）
  function correct(c, t) {
    var B = X.B, p = c.p, j = c.judge, ms = t - c.shownAt, res, profile = X.profile, lv = X.help.level, copied = lv >= 3, slip = j.quickFix && j.misses === 1 && !!c.missed && !c.lost;
    c.done = true; c.ms = ms; c.copied = copied;
    if (c.dropAt) { if (slip) c.dropAt = 0; else missSettle(c); }
    if (c.settled) G.dropIkioi();                  // いきおいが下がるのは1問に1回・1段だけ
    // 数え方：'one' 一発（時間で考え方が出ていても）／'seen' 考え方を見て（押した・1けた光った）／'self' 自分で直した／'copy' 写した
    var asked = !!X.help.asked, how = KG.Help.howOf({ misses: j.misses, help: lv, asked: asked, slip: slip });
    var clean = j.misses === 0 && how === 'one', right = how === 'one' || (how === 'seen' && !j.misses && lv <= 1), lvUp = 0, speed, i;
    try {
      res = KG.Learn.report(X.learn, p, {
        ms: ms, firstKeyMs: c.firstKeyAt - c.shownAt, misses: j.misses, help: lv, asked: asked,
        quickFix: j.quickFix, noTime: c.noTime, wrong: j.wrong, now: Date.now(),
      });
    } catch (e) { console.warn('KG.Learn.report', e); res = { rank: null, word: 'ok' }; }
    if (res.heatUp) hotUp(B);
    if (B.nao) B.nao.done(p, { misses: j.misses, help: lv, slip: j.quickFix });
    if ((j.misses > 0 && !slip) || copied) X.help.echo(p, { kind: copied ? 'copied' : 'fixed' });      // 直した式・写した式を、つぎの式の下に 小さく残す
    var rank = res.rank || null, word = copied ? 'copy' : res.word || 'ok';
    speed = clean && lv === 0 ? res.speed | 0 : 0;      // 0 ふつう／1 速い／2 神速／3 極（めったに出ない）。言葉と 極の絵だけに使う（星の数は rank のまま）
    if (speed > 2) { B.kiwa++; word = 'kiwa'; }
    if (clean && !c.noTime && !c.nige) { B.pace1.push(ms / Math.max(600, c.par.std)); if (B.pace1.length > 9) B.pace1.shift(); }
    B.n++;
    B.words[word] = (B.words[word] | 0) + 1;
    if (copied) B.nCopy++; else { B.own++; B.pts += right ? 1 : Tune.half; }
    B.recent.push(right ? 0 : 1);
    if (B.recent.length > 5) B.recent.shift();
    B.fail = clean ? 0 : B.fail + 1;
    if (B.fail === 2 && B.hot > 0) B.hot--;       // 2問つづけて つまずいた：この合戦の手ごたえを1つ下げる（出題エンジンと同じ。だまって下げる）
    if (right) { B.right++; B.okRun++; B.maxStreak = Math.max(B.maxStreak, B.okRun); } else B.okRun = 0;
    if (rank === 'S') { B.kami++; B.maxKami = Math.max(B.maxKami, B.kami); } else B.kami = 0;
    if (right) {
      B.streak++;
      if (Score.ikioiLevel(B.streak, B.weapon, G.gradeKey()) > B.ikioi) { lvUp = B.maxIkioi < B.ikioi + 1 ? B.ikioi + 1 : 0; setIkioi(Score.ikioiLevel(B.streak, B.weapon, G.gradeKey()), true); }
    }
    if (clean) {
      B.ok++;
      B.times.push(ms);
      if (Tune.quickSkills[G.gradeKey()][p.skill] && !p.review && !c.noTime && p.answer.keys.length <= Tune.rushKeys) B.quick.push(ms);      // 九九・1けたの計算（名前どおりのものだけ）：合戦どうしで正直にくらべられる秒
      (B.bySkill[p.skill] || (B.bySkill[p.skill] = [])).push(ms);
      if (rank) B.ranks[rank]++;
    }
    ZB.Acts.brisk();                               // はじめての合戦の、速くて正しい小5：軽い出し方を やめる
    if (W.horde(c.phase) && !c.nige && !c.noTime && !c.par.heavy) B.beats.push(Math.min(9000, ms));      // つぎの合戦の、群れ1つの大きさを決める
    if (res.parBefore && res.parAfter) B.grown.push({ skill: p.skill, a: res.parBefore, b: res.parAfter });
    if (c.frac && clean && !(profile.settings && profile.settings.fracIntro)) {
      X.save.fracOk = (X.save.fracOk || 0) + 1;
      if (X.save.fracOk >= 3 && profile.settings) profile.settings.fracIntro = 1;
    }
    // 直近5問で2ミス → 立て直し（次の2問は確実な問題。その間は前線も止まる）
    if (B.recent.reduce(function (a, x) { return a + x; }, 0) >= Tune.rallyMiss) { B.rally = Tune.rallyN; B.recent.length = 0; log('rally', {}); }

    // 間に合ったか（突撃・大技を はねかえしたか）・前線・群れが どれだけへるか。絵を決める前に
    var horde = W.horde(c.phase) && !c.nige && !c.mid, war = W.solve(c, rank, clean, right, copied, t), parry = war.parry, cut = horde ? W.cut(rank, copied, parry, ZB.Acts.timeUp(t)) : null, rev = L.solve(right);
    var vr = copied ? null : rank || (clean ? 'A' : 'B');      // 見た目の強さ：時間を使わない1問目は A、まちがえて直した・ヒントで解けた は B
    var n = Score.kill({
      w: c.par.w, rank: rank, ikioi: B.ikioi, revealed: copied, first: B.n === 1, weapon: B.weapon, boss: !horde && c.phase !== 'rush' && !c.nige,
      rush: c.phase === 'rush' && B.rush.on, rushStep: B.rush.count, comboStep: c.phase === 'gen' ? Math.min(c.step, Tune.comboTop) : null,      // 「じっくり」と とどめは、連撃の次の段（いちばん考えた1問の数字が、軽い連撃より小さくならない）
      loose: B.firstEver,
    });
    if (parry) n = Math.round(n * Tune.parryMul);
    if (c.picked === 'a' && !copied) {              // 「どっちを 切る？」で 大物を えらんで、自分で解いた：点が大きく、いきおいが2つ
      n = Math.round(n * (right ? Tune.pick.big : 1.2));
      if (right && B.ikioi < 4) { i = Math.min(4, B.ikioi + 2 - (lvUp ? 1 : 0)); B.streak = Math.max(B.streak, Score.streakAt(i, B.weapon, G.gradeKey())); setIkioi(i, true); }
    }
    if (!copied && c.phase !== 'rush') B.kills.push(n);
    if (!copied) { B.lastKills.push(n); if (B.lastKills.length > 3) B.lastKills.shift(); }
    X.ui.pop(vr || 'B');
    // 段（小・中・大・特大）は倒す数で決まる。S は最低でも「中」。特大が続いたら、次は「大」の絵にする（毎回最大にしない）
    var tier = Math.max(Score.tierOf(n, G.gradeKey()), vr === 'S' ? 1 : 0);
    // 重い計算を解いた一撃は、絵と音の段を上げる（14 秒がんばっても 2 秒の九九と同じ絵、にしない。星の数はそのまま）
    var hard = !copied && c.par.std >= Tune.heavyStd, jik = c.phase === 'gen' && c.step === B.gen.combo, power = copied ? 0 : c.power;
    if (hard || (!copied && ms >= Tune.heavyMs)) tier = Math.max(tier, B.ikioi >= Tune.heavyIkioi ? 3 : 2);
    if (!copied && jik) power = Math.max(power, Tune.jikkuriPower); else if (!copied && c.clash && c.par.heavy) power = Math.max(power, hard ? Tune.heavyPower : 1);
    if (tier === 3 && B.topRun >= Tune.tierRun) { tier = 2; B.topRun = 0; } else B.topRun = tier === 3 ? B.topRun + 1 : 0;
    // 生まれて初めての合戦で、はじめて いきおいが上がった一撃は、絵だけ「特大」：この先に もっとすごい一撃がある、と見せる
    if (B.firstEver && lvUp === 1) tier = 3;
    if (parry) tier = Math.min(3, tier + 1);
    if (c.picked === 'a' && right) tier = 3; else if (speed > 2) tier = Math.max(2, tier);
    // 総大将の連撃：問題数の多い城では、1発の星を そのぶん割り引く（絵の段は、割り引く前の数で決めてある）
    var pw = Score.powOf(n);
    if (c.phase === 'gen' && c.step < B.gen.combo) { n = Score.comboFair(n, B.gen.combo, B.gen.std); B.gen.top = Math.max(B.gen.top, n); }
    if (right && c.phase === 'gen' && c.step >= B.gen.combo) { n = Math.max(n, Math.round(B.gen.top * Tune.jikkuriTop)); B.gen.top = Math.max(B.gen.top, n); }
    var up = right && W.streak(B.okRun);           // 10 れんぞく：たおれた はたが もどる
    // power = 考えている間に たまった力（idle.js）。絵と音だけが派手になる（星の数は同じ）
    var hit = { vr: vr, n: n, cut: cut ? cut.cut : 0, goal: cut ? cut.goal : 0, clear: !!cut && cut.clear, ms: res.showSec ? ms : null, combo: B.okRun, stamp: Score.stamp(word, right ? B.okRun : 0, B.n), clean: clean,
      tier: tier, pw: pw, kind: '', power: power, note: '', back: parry, guard: horde && (c.clash || c.picked === 'a'), up: up, right: right, kiwa: speed > 2, big: c.picked === 'a' && right };
    // スタンプの下の ひとことは1つだけ（ぎゃくてんは 帯で大きく：strike.js の S.reverse）：はねかえした ＞ ふみとどまった ＞ はじめて解けた ＞ もとの式と同じ型 ＞ はたが もどった
    if (parry) { hit.note = T('pushBack'); Sfx.pushBack(); } else if (war.held) { hit.note = T('held'); Sfx.held(); }
    else if (res.firstHard && !copied) { hit.note = T('firstHard'); hit.first = true; } else if (word === 'kin' && res.of && T('kinOf')) hit.note = T('kinOf', res.of); else if (up) hit.note = T('flagUp'); else if (hit.big) hit.note = T('pickWon');
    hit.rev = rev;
    F.combo(right ? B.okRun : 0);                  // 主人公と空の見た目（10・25・50 れんぞく）
    var got = ZB.Acts.strike(c, hit, t, res);      // 幕ごとの一撃の絵と音。戻り値＝この正解で返した星（武将の星などを足した数）
    B.stars += got;
    log('correct', { key: p.key, ms: Math.round(ms), rank: rank, word: word, n: got, tier: hit.tier, kind: hit.kind, misses: j.misses, revealed: copied, help: lv, how: how, asked: asked, speed: speed, pick: c.picked || undefined,
      quickFix: j.quickFix, phase: c.phase, w: c.par.w, ikioi: B.ikioi, heavy: !!c.par.heavy, left: B.wave && horde ? Math.round(B.wave.left * 100) / 100 : undefined });
    c.big = !!c.last || jik || power >= 2;
    X.cur = null;
    W.after(war.v, hit.clear || !!c.last || c.mid || !!c.nige, t);      // まちがえた問題の あとしまつ（はたが ゆれる・かたむいて もどる・たおれる）
    if (hit.clear) { W.clearStep(); kuzure(false, hit.n, rev); }
    if (rev) ZB.Strike.reverse();
    if (!(c.phase === 'gen' && c.step > B.gen.combo)) W.charge();      // 必殺技が たまったか（とどめの一撃では ためない：もう撃つ所が無い）
    ZB.Acts.advance(c, t, hit);
    ZB.Acts.odaiTick();
  }

  // 合戦の途中で本気度が上がった（出題エンジンの report().heatUp：6問つづけて一発・ふだんより速い小5）。1合戦に1回だけ、小さく知らせる：速く正しく解いたら、その場で 手ごわくなる
  function hotUp(B) {
    B.hot = Math.min(3, B.hot + 1); log('hot', { heat: B.hot });
    if (B.hotSaid) return;
    B.hotSaid = true;
    // 帯や「来るぞ」と重ねない（出ていたら、少し待って もう1度。5回まで）
    (function say(k) {
      G.after(k ? 700 : Tune.hotSay, function () {
        if (X.B !== B || B.phase === 'fin') return;
        if ((Fx.banner || B.threat) && k < 5) { say(k + 1); return; }
        Fx.text('num', Art.label(T('hotUp'), 'warn'), F.W * 0.5, F.H * 0.3, { k: 1, d: 1.7 }); Sfx.heatUp(B.hot);
      });
    })(0);
  }

  // 総くずれ：群れが からっぽになった（星の数は一定）
  function kuzure(quiet, own, rev) {
    if (quiet) { X.B.kuzure++; X.B.stars += Tune.kuzureBonus; return; }      // 必殺技で からっぽ：絵は必殺技のもの（waza.js）
    var B = X.B, n = Tune.kuzureBonus * (B.plan.odd === 'kin' ? Tune.kinBonus : 1), i, nk = ZB.Meta.friends(X.save).slice(0, 4);
    ZB.Strike.kuzure(n, ZB.Acts.waveNote(), own, rev);
    for (i = 0; i < nk.length; i++) F.runner('friend', 1.04 + i * 0.03, 0.3 + 0.17 * i, null, i * 0.12, nk[i]);   // なかまが駆け抜ける
    B.stars += n; B.kuzure++;
    ZB.Acts.odaiTick();
    Sfx.kuzure();
    log('kuzure', { n: n, kind: B.wave.kind });
  }

  // 必殺技のボタン（いきおいが満タンのとき。式も打ちかけの答えも そのまま）
  G.waza = function () {
    var B = X.B, rush, r, w;
    if (!B || !B.waza.ready) return;
    if (!W.canWaza()) { B.waza.want = performance.now() + Tune.waza.keep; return; }      // 問題と問題のすき間に押した：つぎの問題が出たら すぐ出す
    B.waza.want = 0;
    rush = B.phase === 'rush';
    r = W.fire() || (rush ? { goal: 0, clear: false } : null);
    // 点・群れ・目もりは いま決まる。絵は 0.9 秒後の「一線」で いっせいに（waza.js）。たて・竹・船も そのときに
    ZB.Waza.fire(B.waza.stars, r, function () { if (X.B === B && w && B.wave === w && !w.on) ZB.Rules.smash(); });
    if (rush) ZB.Acts.rushMore(1250);                       // 流星タイム：大群を まるごと。つぎの大群が すぐ来る（問数には数えない＝記録は計算だけで決まる）
    else if (!r) ZB.Acts.wazaBoss();
    else { kuzure(true); ZB.Acts.wazaWave(); w = B.wave; }          // 幕は変えない（いま出ている問題が、前の幕のものになってしまう）
    ZB.Acts.odaiTick();
  };

  // ------------------------------------------------------------ 毎フレーム
  G.update = function (dt, now) {
    var h = G.hud, i, tm, c = X.cur, B = X.B;
    for (i = timers.length - 1; i >= 0; i--) {
      tm = timers[i];
      if (tm.at <= now) { timers.splice(i, 1); if (tm.id === battleSeq) tm.fn(); }
    }
    h.starPulse += dt; h.ikioiPulse += dt; h.rushPulse += dt; h.crownPulse += dt; h.odaiPulse += dt;
    if (G.scene === 'result') ZB.Result.tick(now);
    if (!B || G.scene !== 'play') { F.marching = false; return; }
    if (c && !c.done) {
      if (c.pick) ZB.Pick2.tick(c, now); else {
      if (c.dropAt && now >= c.dropAt) missSettle(c);
      X.help.tick(now, now - c.idleFrom);
      }
      F.hero.glow = c.light ? clamp(1 - (now - c.shownAt) / Math.max(1200, c.par.usual), 0.2, 1) : 1;
    }
    ZB.Acts.tick(dt, now, c);                      // 流星タイムの時計・考えている間の「ため」
    W.tick(dt, now, c);                            // 群れの登場・前線・突撃と大技
    if (B.waza.ready && c && !c.done) {             // 押しても出ない場面（にげ武将・とどめ）では、ボタンを しまっておく
      tm = W.canWaza(true);
      if (tm !== B.waza.shown) { B.waza.shown = tm; X.ui.waza(tm); }
      if (tm && B.waza.want > now && W.canWaza()) G.waza();
    }
    F.marching = (!!B.threat && !B.threat.wait) || (!!c && !c.done && (c.pressed || c.lured));
    F.front += (clamp(B.front, 0, 1.02) - F.front) * Math.min(1, dt * (B.threat && !B.threat.wait ? 10 : 6));
    if (B.phase !== 'fin' && !B.rush.on) F.nightT = Math.max(F.nightT, Math.min(0.9, B.stars / Tune.nightStars), B.plan.odd === 'yoru' && !B.rush.done ? 1 : 0);
    h.stars = Math.min(B.stars, landed);
    h.rushLeft = B.rush.on ? clamp(B.rush.left / B.rush.ms, 0, 1) : 0; h.rushGoal = B.rush.on ? B.rush.goal : 0;
    h.rushHold = B.rush.on && !!c && !c.done && X.help.level >= 3;    // 答えを見せている間は時計が止まっている
    h.toBest = B.prevBest > 0 ? Math.max(0, B.prevBest - B.stars + 1) : 0;
    if (h.foe) {                                   // 強敵の体力。半分・のこり1割で、大王が反応する（show.js）
      h.foe.left = Math.max(0, B.hp - B.stars); i = h.foe.left / Math.max(1, B.hp);
      if (i > 0 && B.phase !== 'fin' && !Fx.banner) { if (B.foeAt > Tune.strong.low && i <= Tune.strong.low) { B.foeAt = i; if (ZB.Show) ZB.Show.react('low'); log('foe', { at: 'low', left: h.foe.left }); } else if (B.foeAt > Tune.strong.half && i <= Tune.strong.half) { B.foeAt = i; if (ZB.Show) ZB.Show.react('half'); log('foe', { at: 'half', left: h.foe.left }); } }
    }
    h.gate = B.phase === 'fin' ? null : ZB.Acts.gateNow();
    h.last = B.last.on ? B.last : null; h.pinch = B.pinch && B.phase !== 'fin';
    i = B.crownLine > 0 ? Math.max(0, B.crownLine - B.stars + 1) : 0;
    if (h.toCrown > 0 && i === 0) { h.crownPulse = 0; Sfx.crown(); log('crown', { stars: B.stars, line: B.crownLine }); }     // おうかんの線を こえた瞬間
    h.toCrown = i;
    if (B.phase !== 'fin' && X.help.asleep) G.pause();       // だれも さわっていない（KG.Help が 助けを出しきって、読む時間もすぎた）
  };

  // ------------------------------------------------------------ 一時停止
  G.pause = function () {
    if (G.scene !== 'play') return;
    setScene('pause');
    KG.Platform.pause('zuba');
  };
  G.resume = function () {
    if (G.scene !== 'pause') return;
    setScene('play');
    KG.Platform.tapGuard(250);
    KG.Platform.resume('zuba');
  };
  G.touch = function () { prevInput = lastInput; lastInput = performance.now(); if (ZB.Present && ZB.Present.active()) { ZB.Present.touch(lastInput, lastInput - prevInput); return; } if (G.scene === 'result') ZB.Result.touch(lastInput, lastInput - prevInput); };
  // 合戦を途中でやめて、地図へもどる（ひとやすみの画面から）。合戦の数・自己ベスト・★には入れないが、ここまでにかえした星は持って帰る
  // （計算したぶんがゼロにならない）。学習の記録も、ここまでのぶんを残す
  G.quitBattle = function () {
    if (G.scene !== 'pause' && G.scene !== 'play') return;
    var c = X.cur, B = X.B, news = B && B.stars > 0 ? ZB.Meta.bring(X.save, B.stars) : null, med;
    // 解いたぶんは きろくに残す（成長ノートの「きょう 解いた数・時間」に入る。mode: 'half' の行には星の数を入れない＝自己ベストや星の一覧にはまざらない）
    if (B && B.n >= Tune.halfMin) {
      med = Score.median(B.times);
      try { KG.Store.logSession(X.profile, { game: 'zuba', mode: 'half', n: B.n, ok: B.right, first: B.right, fixed: B.own - B.right, copy: B.nCopy, avgMs: med == null ? 0 : Math.round(med), sec: Math.round(((pausedAt || performance.now()) - B.t0) / 1000), stage: B.stage }); } catch (e) { console.warn('logSession', e); }
    }
    battleSeq++; presentSeq++; timers.length = 0; pendingPresent = false;
    if (c && !c.done) { try { KG.Learn.discard(X.learn, c.p); if (c.pick) KG.Learn.discard(X.learn, c.pick.a); } catch (e) { /* 取り消せなくても続行 */ } }
    if (ZB.Pick2) ZB.Pick2.off();
    X.cur = null; X.B = null; X.help.stop(); X.ui.waza(false); X.ui.threat(0); F.threat('', 0); F.pinch(0, 0); Sfx.pinch(false);
    G.hud.show = false;
    Sfx.bgmStop(0.2);
    X.ui.clearProblem();
    try { KG.Learn.end(X.learn, { now: Date.now() }); } catch (e) { console.warn('end', e); }
    G.softSave();
    G.hud.odai = null; G.hud.foe = G.hud.gate = G.hud.last = null; G.hud.pinch = false;
    log('quit', { n: B ? B.n : 0, stars: news ? news.stars : 0, total: X.save.totalStars });
    G.toHome(null, news);
    KG.Platform.resume('zuba');
  };
  // 地図（ホーム）へ。news = 直前の合戦の知らせ（国を取った瞬間を地図で見せる。無ければ null）、brought = 途中でやめて持って帰った星（meta.js の bring）
  G.toHome = function (news, brought) {
    X.help.opts({ still: true }); X.help.echo(null);      // 地図・結果の間：時間の助けは 出さない（つぎの合戦の1問目は 15 秒まで待つ）
    G.from = G.scene;                              // どこから来たか（home.js：「しゅつじん！」を どのくらい待たせるか）
    setScene('home');
    KG.Platform.tapGuard(news && news.took ? 1400 : G.from === 'result' ? 800 : 350);
    // 800：結果の「ちずへ」のすぐ下に「しゅつじん！」が来る。300 では、トン・トンの2つ目（0.25〜0.5 秒あと）で そのまま合戦が始まり、地図が見られなかった。この間に押した「しゅつじん！」は home.js が おぼえておく
    if (G.onHome) G.onHome(news || null, brought || null);
  };
  // KG.Platform が止まった（自分で止めた・画面が隠れた・縦向き）
  G.onPause = function (reason) {
    pausedAt = performance.now();
    X.ui.freeze(true);
    G.softSave();
    if (reason !== 'zuba' && G.scene === 'play') G.pause();      // 戻ってきたら「つづける」を押してから
    log('pause', { reason: reason });
  };
  G.onResume = function (reason) {
    var now = performance.now(), d = pausedAt ? now - pausedAt : 0, i, c = X.cur, B = X.B;
    pausedAt = 0;
    // この問題の時間は記録に使わない
    if (c) { c.shownAt += d; c.idleFrom += d; c.beatAt += d; c.noTime = true; if (c.dropAt) c.dropAt += d; if (c.firstKeyAt != null) c.firstKeyAt += d; }
    if (B) { B.phaseAt += d; B.t0 += d; W.shift(d); ZB.Acts.shift(d); }
    for (i = 0; i < timers.length; i++) timers[i].at += d;
    lastInput = now;
    X.ui.freeze(false);
    log('resume', { reason: reason });
    if (pendingPresent && G.scene === 'play') { pendingPresent = false; present(); }
  };

  // ------------------------------------------------------------ テスト用のフック（ARCHITECTURE 7）
  G.state = function () {
    var nao = KG.Naoshi && KG.Naoshi.state();
    if (nao) return Object.assign({ player: X.profile ? X.profile.id : null, stats: { n: X.B ? X.B.n : 0, ok: X.B ? X.B.ok : 0, miss: X.B ? X.B.miss : 0, stars: X.B ? X.B.stars : 0, phase: 'naoshi' } }, nao);      // なおしの間：問題は shared/naoshi.js が出している
    var c = X.cur && !X.cur.done ? X.cur : null, now = performance.now(), B = X.B;
    return {
      scene: ZB.Present && ZB.Present.active() ? 'present' : G.scene,
      player: X.profile ? X.profile.id : null,
      problem: c ? {
        key: c.p.key, text: c.p.text, keys: c.p.answer.keys.slice(), tier: c.p.tier, review: !!c.p.review, skill: c.p.skill,
        help: X.help.level, line: X.help.line, lines: X.help.lines, weak: c.p.weak || null, kin: c.p.kin || null, revealed: X.help.level >= 3, shownAt: c.shownAt, timed: c.timed, pick: c.pick ? 'ask' : c.picked || undefined,
      } : null,
      typed: c ? c.judge.count : 0,
      accepting: !!c && G.scene === 'play' && !KG.Platform.paused && now >= c.judge.ignoreUntil,
      stats: B ? { n: B.n, ok: B.ok, miss: B.miss, combo: B.streak, score: B.stars, stars: B.stars, ikioi: B.ikioi, front: Math.round(B.front * 100) / 100,
        flags: B.flags, wave: B.wave ? Math.round(B.wave.left * 100) / 100 : 0, danger: B.threat && !B.threat.wait ? B.threat.kind : '', step: B.step, pinch: B.pinch, heat: B.heat, strong: B.strong, left: B.strong ? Math.max(0, B.hp - B.stars) : undefined, pts: B.pts, waza: B.waza.ready && B.waza.shown, phase: B.phase, rush: B.rush.on, stage: B.stage } : { n: 0, ok: 0, miss: 0, combo: 0, score: 0, stars: 0, ikioi: 0, front: 0, phase: '', rush: false, stage: '' },
    };
  };

  // 開発用（性能の計測・画面の確認）。ボットは使わない
  G.debug = {
    battle: function () { return X.B; },
    cur: function () { return X.cur; },
    counts: function () { return { mobs: F.alive, fliers: F.fliers.length, parts: Fx.pn, stars: Fx.stars.length, sky: F.sky.stars.length }; },
    // 同じ条件で段だけ変えて見る：strike('S', '+', 48)。o = hit に足すもの（{ back: true } など）
    strike: function (rank, shape, n, o) {
      var fake = { p: { parts: [{ t: 'op', v: shape || '+' }] }, par: { T: 3000 } }, k, hit;
      n = n || { S: 48, A: 36, B: 24 }[rank] || 14;
      hit = { vr: rank, n: n, cut: 26, goal: Math.max(0, F.alive - 26), ms: 1800, combo: 3, stamp: Score.stamp(rank === 'S' ? 'swift' : rank === 'A' ? 'fast' : 'ok', 3, 1), clean: true, tier: Math.max(Score.tierOf(n, G.gradeKey()), rank === 'S' ? 1 : 0), pw: Score.powOf(n) };
      for (k in o) hit[k] = o[k];
      return ZB.Strike.normal(fake, hit, performance.now());
    },
    pick: function (w) { return ZB.Pick2.choose(w || 'a'); }, wantPick: function () { X.B.wantPick = true; },
    pace: function (v) { X.B.kidPace = v; X.B.slow = v >= Tune.slowPace; X.B.speed = X.B.slow ? 'slow' : 'mid'; }, day1: function (v) { X.B.day1 = !!v; },
    plan: function (acts, odd, lord) { G.wantPlan = acts ? { acts: acts, odd: odd, lord: lord } : null; },
    front: function (v) { if (X.B) X.B.front = v; F.front = v; },
    combo: function (v) { if (X.B) X.B.okRun = v; F.combo(v); },
    waza: function () { X.B.waza.ready = true; X.ui.waza(true); },
    flags: function (n) { X.B.flags = n + 1; X.B.helped = true; W.debugLand(X.cur); },
    heat: function (n) { X.learn.ht = { v: n, d: 99999999, u: 0 }; },
    strong: function (kuni) { X.save.strongOn = 1; X.save.took[kuni || 'kusa'] = X.save.took[kuni || 'kusa'] || 2; G.startBattle((kuni || 'kusa') + '3', { strong: true }); },
    hp: function (n) { X.B.hp = n; G.hud.foe.hp = n; },
    end: function (won) { ZB.Acts.debugEnd(won); },
    skip: function (to) { ZB.Acts.skip(to); },
    force: function (p) { return ZB.Acts.force(p); },
    result: function () { ZB.Result.show(); },
  };
})();
