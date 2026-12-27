/*
 * ズバッと！ほしがえし — 合戦の心臓部（1問の流れ：出題 → キー入力 → 判定 → 正解／ミス、いきおい・前線・助け・一時停止）
 * 幕の進行と にげ武将は acts.js、結果は result.js、点数の計算は score.js、ステージの設定は stages.js。
 * 絵は描かない（field.js / render.js / strike.js）、音は鳴らし方を知らない（sfx.js）、DOM にも触らない（ui.js）。
 * 幕の切り替えは必ず「正解した瞬間」に行う（打っている最中に問題を入れ替えない）。
 * tools/sim-zuba.js は、このファイルと acts.js / result.js / score.js / tune.js を Node でそのまま回す（絵と音は空の代役）。
 * だから「かえした星」の数は、戦場の絵の状態（画面にいる敵の数など）に左右させない。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var KG = window.KG;
  var Tune = ZB.Tune, Score = ZB.Score, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, Sfx = ZB.Sfx, T = ZB.T;
  var G = (ZB.Game = {});
  // acts.js / result.js と分け合う状態
  var X = (G.X = { profile: null, learn: null, save: null, ui: null, rng: Math.random, B: null, cur: null, stage: null });

  var battleSeq = 0, presentSeq = 0, pendingPresent = false;
  var timers = [];               // 実時間の予約（一時停止中は進まない）
  var pausedAt = 0, lastInput = 0, prevInput = 0, landed = 0;
  var doneKey = null;            // 前の問題を終えたキー（2度押しの見分けに使う）
  var okKey = null, okAt = 0;    // さいごに受け取った（合っていた）キーと時刻（とちゅうの字の「トトン」の見分けに使う）
  // さいごの1字だけ残った答え（25.1_）を、はじめから打ち直した子：1字目（2）で正解になってしまうと、続き（5.12）が次の問題に流れこむ。その続きを受け流す
  var echo = { keys: [], at: 0 };
  var events = (G.events = []);

  G.scene = 'boot';
  G.hud = { show: false, stars: 0, starPulse: 9, ikioi: 0, ikioiPulse: 9, omamori: true, front: 0.45, frontOn: false, timed: false,
    gauge: 0, rushOn: false, rushLeft: 0, rushCount: 0, rushPulse: 9, rushHold: false, rushLast: false, bossName: '',
    toBest: 0, prevBest: 0, crown: 0, toCrown: 0, goalOn: false, crownPulse: 9, odai: null, odaiPulse: 9 };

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
  G.softSave = function () { try { KG.Store.saveSoon(X.profile); } catch (e) { /* 保存できなくても続行 */ } };

  // 保存の形と、古い形の読み直しは meta.js（地図・解放・きょうのぶん も そこ）
  G.loadSave = function (profile) { return ZB.Meta.load(profile); };

  // ------------------------------------------------------------ はじめる
  G.init = function (o) {
    X.profile = o.profile; X.ui = o.ui; X.learn = o.profile.learn;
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
    o.stars = {}; o.keyMs = s.keyMs || 0;
    s.skills.forEach(function (k) { o.stars[k.id] = k.stars | 0; o.ms[k.id] = k.ms || 0; });
    for (i = s.days.length - 1; i >= 0; i--) if (s.days[i].pace > 0) { o.pace = s.days[i].pace; break; }
    return o;
  };

  // stageId を省くと、ZB.Stages.pick が決める（最初の数合戦は短い合戦、そのあとは標準）
  G.startBattle = function (stageId) {
    var now = performance.now(), save = X.save, st = ZB.Stages.pick(save, stageId || G.wantStage), h = G.hud;
    var before = G.learnNow(), line = ZB.Meta.crownLine(save, st);
    battleSeq++;
    timers.length = 0;
    X.cur = null; X.stage = st; landed = 0; pendingPresent = false;
    var B = (X.B = {
      id: battleSeq, t0: now, stage: st.id, phase: 'van', phaseAt: now, firstEver: save.battles === 0,
      n: 0, ok: 0, miss: 0, stars: 0, asked: 0,
      right: 0, wrong: 0,        // まちがえずに答えた数（考えているうちに次のキーが光った問題も入る。結果の「せいかい」）・まちがえた問題の数
      maxStreak: 0, okRun: 0, maxKami: 0, kami: 0, kuzure: 0,
      danger: { on: false, n: 0, at: -1e9, back: 0, beatAt: 0 },      // 「あぶない → おしかえした！」
      streak: 0, ikioi: 0, maxIkioi: 0, omamori: true, omaStreak: 0,
      front: Tune.front0, frontV: save.battles < Tune.earlyBattles ? Tune.frontSpeedEarly : Tune.frontSpeed, oshi: 0,
      recent: [], rally: 0, rallyUntil: 0, routUntil: 0, gauge: 0,
      pace: clamp(save.pace || Tune.pace0, Tune.paceMin, Tune.paceMax), paceN: 0,   // この子の ms÷T（時間の圧つきの問題）の移動平均
      times: [], quick: [], grown: [], ranks: { S: 0, A: 0, B: 0 }, run: { rank: null, n: 0 }, topRun: 0, bySkill: {}, fail: 0,
      prevBest: ZB.Meta.bestOf(save, st), crownLine: line, stars0: before.stars, ms0: before.ms, kidPace: before.pace,
      tailMs: clamp((before.keyMs || 300) * Tune.tailK, Tune.tailMin, Tune.tailMax),
      mashed: G.scene === 'result' && lastInput - prevInput < Tune.mashGap,      // 結果の画面をたたき続けて始まった
    });
    ZB.Acts.begin(B, now);
    try { KG.Learn.startSession(X.learn, Date.now()); } catch (e) { console.warn('startSession', e); }
    if (G.onBattle) G.onBattle(st);                // 絵の側（配色・敵の見た目）をステージに合わせる（main.js）
    F.reset(Tune.front0);
    Fx.reset();
    h.show = true; h.stars = 0; h.ikioi = 0; h.omamori = true; h.gauge = 0; h.rushOn = false; h.rushCount = 0; h.bossName = ''; h.frontOn = true;
    h.toBest = B.prevBest; h.prevBest = B.prevBest; h.crown = line; h.toCrown = line; h.crownPulse = 9; h.goalOn = save.battles >= 2; h.odai = B.odai; h.odaiPulse = 9; h.rushLast = false;
    X.ui.clearProblem();                           // 前の合戦のとどめの色（金）を消してから始める
    Sfx.bgmStart();
    setScene('play');
    lastInput = now;
    Fx.setBanner(label(T('battleGo'), 'banner'), label(B.odai ? T('odai') + '　' + ZB.Text.odai(B.odai) : ZB.Text.stageName(st) || T('goSub'), 'sub'), B.odai ? 1.7 : 1.2);
    log('battle', { n: save.battles + 1, stage: st.id });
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

  // 時間の圧をかけてよい問題か（ARCHITECTURE 12.3）。層の名前ではなく、返ってきた問題で決める
  // 即答型はそのまま、ほかは目安が timedT までの短いものだけ（筆算・約分・通分を急がせない）
  function timedOk(p, par) { return (p.tier === 'sure' || p.tier === 'easy') && !p.review && (!!p.quick || par.T <= Tune.timedT); }

  function present() {
    var B = X.B;
    if (!B || B.phase === 'fin') return;
    var p = ZB.Acts.pick(), now = performance.now();
    var par = KG.Learn.par(X.learn, p), eligible = timedOk(p, par);
    var c = (X.cur = {
      p: p, judge: KG.Judge.create(p), par: par, shownAt: now, idleFrom: now, firstKeyAt: null,
      revealed: false, assisted: false, nudged: false, missed: false, done: false,
      noTime: B.asked === 0, eligible: eligible, phase: B.phase, step: B.gen ? B.gen.step : 0, timed: false, pressed: false,
      frac: p.answer.keys.indexOf('/') >= 0, nige: null, beatAt: now + Tune.idleFirst, beatN: 0, power: 0, note: '', hold: 0, ms: 0,
      keep: 0,                   // まちがえた字の前までの、合っていた字の数（消さずに残してある。judge には、つぎのキーのときに打ち直す）
      tail: 0, tailAt: 0,        // まちがえた答えの続きとして受け流す、残りの数と、さいごに受け流した時刻
      usual: 0,                  // この式・この計算を ふだん考える時間（出題エンジンの記録の、短いほう。無ければ 0）
      big: false,                // 大きい一撃で終わったか（じっくり・一騎打ちの最後・ためた一撃。つぎの話の帯を少し待たせる）
      stuck: false,              // 分数の打ちかけが行き止まりで、ゲームが消した（この問題の時間は記録に使わない）
      early: B.asked === 0 && B.mashed ? Tune.earlyMash : 0,
    });
    try { c.usual = KG.Learn.factStat(X.learn, p.key).ms || 0; } catch (e) { c.usual = 0; }
    if (B.ms0[p.skill] > 0) c.usual = c.usual > 0 ? Math.min(c.usual, B.ms0[p.skill]) : B.ms0[p.skill];
    ZB.Acts.onPresent(c, now);                     // 武将の登場・流星タイムの開始・にげ武将の登場。c.phase はここで決まった幕。c.note・c.eligible もここで変わることがある
    eligible = c.eligible;
    // 群れが迫るのは先陣と大乱戦。流星タイムは線だけ（時計は壁時計）
    c.pressed = eligible && !c.nige && (B.phase === 'van' || B.phase === 'melee');
    c.timed = c.pressed || (eligible && B.phase === 'rush' && B.rush.on);
    B.asked++;
    F.hero.glow = 1;
    F.heroCharge(0);
    F.heroFocus(0);
    F.heroPower(0);
    X.ui.showProblem(p, {
      T: par.T, timed: c.timed,
      // はじめて分数の答えが出る子には、打ち方を小さく出しておく（ARCHITECTURE 11.2）
      note: c.frac && !(X.profile.settings && X.profile.settings.fracIntro) ? T('form') : c.note,
    });
    log('problem', { key: p.key, text: p.text, tier: p.tier, skill: p.skill, timed: c.timed, phase: B.phase, review: !!p.review, w: par.w, quick: !!p.quick, T: Math.round(par.T) });
  }

  // 残してある「合っていた字」を、judge に打ち直す（ミスで judge の入力は空になっている）
  function putBack(c, t) { for (var i = 0; i < c.keep; i++) c.judge.press(c.p.answer.keys[i], t); c.keep = 0; }
  // まちがえた答えの続きとみなすキーか：直前のミス（か受け流し）から tailMs 以内で、正しく打ち直しを始めたキーではない
  function tailKey(c, key, t) {
    var ks = c.p.answer.keys;
    return c.tail > 0 && !c.revealed && t - c.tailAt <= X.B.tailMs && key !== ks[0] && key !== ks[c.keep];
  }

  // ------------------------------------------------------------ キー入力（pointerdown と同じティックで呼ばれる）
  // 光らせ方は ARCHITECTURE 13.2 の見本のとおり：光らせるのは r.light と judge.assist() の戻り値だけ。
  // 光らせたキーは次に受理されたキーで消す。助けまでの時計（idleFrom）を戻すのは、受理されたキーとミスだけ
  G.onKey = function (key) {
    var t = performance.now(), ui = X.ui;
    lastInput = t;
    var c = X.cur;
    var open = !!c && !c.done && G.scene === 'play' && !KG.Platform.paused;
    // 問題が出た直後の1打は、前の答えの最後のキーの2度押し（「トトン」と押すくせ）。何もしない（ミスにも、考えた時間にも、学習の記録にも入れない）
    var early = open && c.firstKeyAt == null && c.judge.count === 0 && c.judge.misses === 0 && t - c.shownAt < Math.max(c.early, key === doneKey ? Tune.earlySame : Tune.earlyKey);
    // ミスのすぐあとの続きの数字：「6×9 は 63」と思って 6・3 と打つ子の 3。考え直す前に 2回目のミスにしない（1けた目がちがうと気づいたときには、指はもう次へ向かっている）
    var tail = open && !early && tailKey(c, key, t);
    log('key', { key: key, accepted: open && !early && !tail, early: early || undefined, tail: tail || undefined });
    if (open && !tail && echo.keys.length) {
      if (c.firstKeyAt == null && t - echo.at <= X.B.tailMs && key === echo.keys[0]) { echo.keys.shift(); echo.at = t; log('ignored', { key: key }); Sfx.keyOff(); return; }
      if (!early) echo.keys = [];
    }
    if (tail) { c.tail--; c.tailAt = t; log('ignored', { key: key }); Sfx.keyOff(); return; }
    if (!open || early) return;
    var j = c.judge, r, before, redo = c.keep > 0 && key === c.p.answer.keys[0];
    // 答えの とちゅうの「トトン」：いま受け取ったばかりの字と同じキーが すぐもう1回来て、つぎの字は それではない。計算は合っているので、何もしない（44 のように つぎも同じ字なら、ふつうに受け取る）
    if (key === okKey && t - okAt <= Tune.twinMs && !c.keep && j.count > 0 && key !== c.p.answer.keys[j.count]) { okAt = t; log('ignored', { key: key, twin: true }); Sfx.keyOff(); return; }
    if (c.keep && t >= j.ignoreUntil) {            // 合っていた字が残っている：続きから。はじめから打ち直す子（1文字目のキー）は、はじめから
      if (key === c.p.answer.keys[0] && key !== c.p.answer.keys[c.keep]) c.keep = 0; else putBack(c, t);
    }
    before = j.typed.slice();
    r = j.press(key, t);
    if (r.status === 'ignored') {                  // ミスの直後 0.35 秒：判定は受け取らない（答えの残りを続けて打つ子を守る）。押したことは小さな音で返す
      if (t < j.ignoreUntil) Sfx.keyOff();
      return;
    }
    if (c.firstKeyAt == null) c.firstKeyAt = t;    // 考えた時間は、最初に何か押すまで
    switch (r.status) {
      case 'ok':
        c.idleFrom = t; c.nudged = false;
        okKey = key; okAt = t;
        ui.typed(j.count);
        ui.flash(key, 'ok');
        ui.hint(c.revealed && !r.done ? j.assist(t) : null);
        if (r.done) { doneKey = key; echo.keys = redo ? c.p.answer.keys.slice(1) : []; echo.at = t; correct(c, t); break; }
        Sfx.key(r.index);
        F.heroCharge(j.count);
        if (c.phase === 'duel' || c.phase === 'gen') F.bossChip(j.count);      // 武将が相手：正しい1字ごとに、よろいへ ひびが入る（さいごの1字で割れる）
        break;
      case 'miss':
        c.idleFrom = t;
        onMiss(c, key, r, t, before);
        break;
      case 'form':               // 分数の打ち方（分子から・「分の」わすれ・小数で）：ミスにしない。案内の文と、光らせてよいキーだけ
        ui.typed(j.count);
        ui.hint(r.light);        // null なら消える
        c.nudged = true;
        ui.msg(T(r.reason === 'decimal' ? 'formDec' : 'form'), 1400);
        Sfx.hint();
        log('form', { key: c.p.key, reason: r.reason });
        break;
      case 'unreduced':          // 約分わすれ：ミスにしない。打った分数を少し見せてから消す
        ui.typed(r.entered);           // 打った順は 分母 → 分の → 分子
        ui.msg(T('unreduced', r.entered.join('').split('/').reverse().join('/')), 0, true);      // 自分の答えは、次の問題まで式の下に残す（かけてから約分する子の途中の式）
        Sfx.hint();
        log('unreduced', { key: c.p.key });
        (function (seq) { setTimeout(function () { if (X.cur === c && !c.done && c.judge.count === 0 && seq === presentSeq) ui.typed(0); }, 600); })(presentSeq);
        break;
      case 'order':              // 一の位から打った：ミスにしない。打った数字を右のマスに少しだけ見せて、左のマスから打つことを絵で教える
        ui.typed(0);
        ui.order(key);
        ui.msg(T('order'), 1600, true);
        Sfx.hint();
        log('order', { key: c.p.key });
        break;
    }
  };

  function reveal(c, now) {
    c.keep = 0; c.tail = 0;
    X.ui.typed(0);
    c.revealed = true;
    c.revealedAt = now;
    c.power = 0; F.heroPower(0);
    c.timed = false;             // 答えを見せたあと（固まっている子）には、もう迫らない：前線も流星タイムの時計も止める
    X.ui.calm();
    X.ui.reveal();
    c.judge.strict = true;       // 見えている答えのとおりにだけ受け取る（ProblemView.reveal() も入れるが、絵に頼らずここでも入れる）
    X.ui.hint(c.judge.assist(now));
    X.ui.msg(T('reveal'), 0);
    Sfx.reveal();
    log('reveal', { key: c.p.key });
  }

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

  // typed = このキーの前までに受け取っていた字
  function onMiss(c, key, r, now, typed) {
    var B = X.B, j = c.judge, ui = X.ui, ks = c.p.answer.keys;
    B.miss++;
    // 消すのは まちがえた1字だけ。合っていた前の字は残す（3.14×18 の「56.5」まで打てた子に、5字ぜんぶ打ち直させない）。1字ごとに判定して見せているので、新しく分かることは無い
    c.keep = !c.revealed && typed.length === r.index && typed.every(function (k, i) { return k === ks[i]; }) ? typed.length : 0;
    c.tail = Math.max(1, ks.length - 1 - r.index); c.tailAt = now;
    ui.typed(c.keep ? ks.slice(0, c.keep) : 0);
    ui.miss(c.revealed ? null : key);              // 押した数字を、入るはずだったマスに赤く見せる（指で かくれて「となりを押しただけ」か「計算がちがう」かが分からない）
    ui.flash(key, 'ng');
    Sfx.miss();
    F.heroRecoil();              // 武器が「コツン」とはじかれ、モクモクが一歩前へ
    F.startle(0.45);
    if (c.pressed && !c.revealed) B.front = Math.min(0.99, B.front + Tune.missStep);
    if (!c.missed) {             // いきおいが下がるのは1問に1回、1段だけ
      c.missed = true;
      B.wrong++;
      B.kami = 0; B.okRun = 0;
      B.run.rank = null; B.run.n = 0;
      if (B.ikioi > 0 && B.omamori) {
        B.omamori = false; B.omaStreak = 0; G.hud.omamori = false;
        ui.msg(T('omamori'), 1500);
        Sfx.omamori();
        Fx.shards(ZB.Render.mirror ? 300 * F.u : F.W - 236 * F.u, 34 * F.u, F.u, 7);   // HUD のおまもりの位置から（戦場は左右が入れかわる）
        log('omamori', { used: true });
      } else {
        var lv = Math.max(0, B.ikioi - 1);
        B.streak = Score.streakAt(lv);
        setIkioi(lv, false);
      }
    }
    ZB.Acts.odaiTick();
    log('miss', { key: key, problemKey: c.p.key, expected: r.expected, misses: j.misses, keep: c.keep });
    if (j.misses >= 2 && !c.revealed) reveal(c, now);
    else if (c.revealed) ui.hint(j.assist(now));
  }

  // 「あぶない → おしかえした！」：前線が dangerAt をこえた瞬間の絵と音（主人公がふんばる・先頭が前のめり・太鼓が増える）。
  // 迫る速さも、押し返す量も変えない。文字と時間の線も変えない（せかさない）。
  // はじめの2合戦と、武将が出てくる直前（先陣の終わり）には出さない（いちばん見せたい「武将が あらわれた」に重なる）
  function dangerTick(press, now) {
    var B = X.B, d = B.danger;
    if (!d.on) {
      if (!press || B.n < Tune.dangerFrom || B.front < Tune.dangerAt || d.n >= Tune.dangerMax || now - d.at < Tune.dangerGap) return;
      if (X.save.battles < Tune.dangerBattles || (B.phase === 'van' && now - B.phaseAt > Tune.vanMs - Tune.dangerVanTail)) return;
      d.on = true; d.n++; d.at = now; d.beatAt = now + 700;
      F.danger = 1; F.dangerPulse = 1;
      Sfx.danger(true);
      log('danger', { n: d.n, front: Math.round(B.front * 100) / 100 });
    } else if (B.front < Tune.dangerOff) G.dangerOff();
    else if (press && now >= d.beatAt) { d.beatAt = now + 700; Sfx.danger(false); }
  }
  G.dangerOff = function () { if (X.B) X.B.danger.on = false; F.danger = 0; };

  // 正解で前線を押し返す。その子のいつものペース（ms÷T の移動平均）で答えていれば、寄られた分をちょうど取り返し、
  // そのうえで、きれいな正解1発ごとに step ぶん門へ押しこむ（圧のない問題も同じ）。きれいな正解が続けば、総くずれまで押しきれる
  function pushFront(c, rank, ms, clean) {
    var B = X.B;
    var step = clean ? Tune.step[rank || 'A'] : 0, was = B.front;
    if (!c.pressed) { B.front = Math.max(0, B.front - step); return was - B.front; }
    if (clean && !c.noTime) {      // はじめの3問は速く合わせる（前の合戦の記録が無い子の、最初の数問で前線が片寄らないように）
      B.pace = clamp(B.pace + (clamp(ms / c.par.T, Tune.paceMin, Tune.paceMax) - B.pace) * (B.paceN < 3 && !X.save.pace ? 0.5 : 0.3), Tune.paceMin, Tune.paceMax);
      B.paceN++;
    }
    B.front = Math.max(0, B.front - Math.min(Tune.pushMax, Tune.push[rank || 'none'] * B.frontV * B.pace * c.par.T / 1000) - step);
    return was - B.front;
  }

  // ------------------------------------------------------------ 正解（最後の1文字と同じティック）
  function correct(c, t) {
    var B = X.B, p = c.p, j = c.judge, ms = t - c.shownAt, res, profile = X.profile;
    c.done = true; c.ms = ms;
    var clean = j.misses === 0 && !c.revealed && !c.assisted, lvUp = 0;
    try {
      res = KG.Learn.report(X.learn, p, {
        ms: ms, firstKeyMs: c.firstKeyAt - c.shownAt, misses: j.misses, revealed: c.revealed, assisted: c.assisted,
        quickFix: j.quickFix, noTime: c.noTime || c.stuck, wrong: j.wrong, now: Date.now(),
      });
    } catch (e) { console.warn('KG.Learn.report', e); res = { rank: null }; }
    var rank = res.rank || null;
    B.n++;
    B.recent.push(j.misses > 0 || c.revealed ? 1 : 0);   // 答えを見て打った問題も「つまずき」に数える（固まっていた子にも 立て直しが来るように）
    if (B.recent.length > 5) B.recent.shift();
    B.fail = clean ? 0 : B.fail + 1;
    if (j.misses === 0 && !c.revealed) { B.right++; B.okRun++; B.maxStreak = Math.max(B.maxStreak, B.okRun); } else B.okRun = 0;
    if (rank === 'S') { B.kami++; B.maxKami = Math.max(B.maxKami, B.kami); } else B.kami = 0;
    if (clean) {
      B.ok++; B.streak++; B.omaStreak++;
      B.times.push(ms);
      if (Tune.quickSkills[G.gradeKey()][p.skill] && !p.review && !c.noTime && !c.stuck && p.answer.keys.length <= Tune.rushKeys) B.quick.push(ms);      // 九九・1けたの計算（名前どおりのものだけ）：合戦どうしで正直にくらべられる秒
      (B.bySkill[p.skill] || (B.bySkill[p.skill] = [])).push(ms);
      if (rank) B.ranks[rank]++;
      var lv = Score.ikioiLevel(B.streak);
      if (lv > B.ikioi) { lvUp = B.maxIkioi < lv ? lv : 0; setIkioi(lv, true); }
      if (!B.omamori && B.omaStreak >= Tune.omamoriBack) {
        B.omamori = true; G.hud.omamori = true;
        Sfx.omamoriBack();
        log('omamori', { used: false });
      }
    }
    if (res.parBefore && res.parAfter) B.grown.push({ skill: p.skill, a: res.parBefore, b: res.parAfter });
    if (c.frac && clean && !(profile.settings && profile.settings.fracIntro)) {
      X.save.fracOk = (X.save.fracOk || 0) + 1;
      if (X.save.fracOk >= 3 && profile.settings) profile.settings.fracIntro = 1;
    }
    // 直近5問で2ミス → 立て直し（次の2問は確実な問題、迫る速さを落とす）
    if (B.recent[0] + (B.recent[1] || 0) + (B.recent[2] || 0) + (B.recent[3] || 0) + (B.recent[4] || 0) >= Tune.rallyMiss) {
      B.rally = Tune.rallyN; B.rallyUntil = t + 9000; B.recent.length = 0;
      log('rally', {});
    }

    // 見た目のランク：時間を使わない1問目は「はやい」、ミスのあとは「ナイス」の大きさ（スタンプなし）
    var vr = c.revealed ? null : rank || (clean ? 'A' : null);
    // 同じランクが続いた回数（スタンプの言葉と絵を変える。S が続いても同じ言葉・同じ絵が3回続かない）
    if (vr && vr === B.run.rank) B.run.n++; else { B.run.rank = vr; B.run.n = vr ? 1 : 0; }
    var n = Score.kill({
      w: c.par.w, rank: rank, ikioi: B.ikioi, revealed: c.revealed, first: B.n === 1,
      rush: c.phase === 'rush' && B.rush.on, rushStep: B.rush.count, comboStep: c.phase === 'gen' && c.step <= B.gen.combo ? Math.min(c.step, Tune.comboTop) : null,      // 「じっくり」は、連撃の次の段（いちばん考えた1問の数字が、軽い連撃より小さくならない）
      loose: B.firstEver,
    });
    // 前線は、一撃の絵を決める前に動かす（あぶない所から押し返した一撃は、絵を1段上げる）
    var drop = c.pressed || c.phase === 'van' || c.phase === 'melee' ? pushFront(c, rank, ms, clean) : 0;
    var back = clean && B.danger.on && drop >= Tune.dangerBack;
    X.ui.pop(vr || 'B');
    // 段（小・中・大・特大）は倒す数で決まる。しんそくは最低でも「中」。特大が続いたら、次は「大」の絵にする（毎回最大にしない）
    var tier = Math.max(Score.tierOf(n, G.gradeKey()), vr === 'S' ? 1 : 0);
    // 重い計算を解いた一撃は、絵と音の段を上げる（14 秒がんばっても 2 秒の九九と同じ絵、にしない。星の数はそのまま）。一騎打ちと「じっくり」は、言葉と たまった力も
    var hard = clean && c.par.std >= Tune.heavyStd, jik = c.phase === 'gen' && c.step === B.gen.combo, power = c.revealed ? 0 : c.power;
    if (hard || (clean && ms >= Tune.heavyMs)) tier = Math.max(tier, B.ikioi >= Tune.heavyIkioi ? 3 : 2);
    if (clean && jik) power = Math.max(power, Tune.jikkuriPower); else if (hard && c.phase === 'duel' && !c.nige) power = Math.max(power, Tune.heavyPower);
    if (tier === 3 && B.topRun >= Tune.tierRun) { tier = 2; B.topRun = 0; } else B.topRun = tier === 3 ? B.topRun + 1 : 0;
    // 生まれて初めての合戦で、はじめて いきおいが上がった一撃（3連続正解。開始 6〜12 秒）は、絵だけ「特大」：この先に もっとすごい一撃がある、と見せる
    if (B.firstEver && lvUp === 1) tier = 3;
    if (back) tier = Math.min(3, tier + 1);
    // 総大将の連撃：問題数の多い城では、1発の星を そのぶん割り引く（絵の段は、割り引く前の数で決めてある）
    var pw = Score.powOf(n);
    if (c.phase === 'gen' && c.step < B.gen.combo) { n = Score.comboFair(n, B.gen.combo, B.gen.std); B.gen.top = Math.max(B.gen.top, n); }
    if (clean && jik) n = Math.max(n, Math.round(B.gen.top * Tune.jikkuriTop));
    // power = 考えている間に たまった力（idle.js）。絵と音だけが派手になる（星の数は同じ）
    var hit = { vr: vr, n: n, ms: rank ? ms : null, combo: B.streak, stamp: vr ? Score.stamp(vr, B.run.n, rank ? ms : 0) : null, clean: clean,
      tier: tier, pw: pw, kind: '', power: power, note: '' };
    if (back) { B.danger.back++; hit.back = true; hit.note = T('pushBack'); B.backUntil = t + 420; G.dangerOff(); Sfx.pushBack(); log('pushback', { drop: Math.round(drop * 100) / 100 }); }
    var got = ZB.Acts.strike(c, hit, t, res);      // 幕ごとの一撃の絵と音。戻り値＝この正解で返した星（武将の星などを足した数）
    B.afterNige = !!c.nige;                        // にげ武将に勝った直後は、旗の知らせが読めるように、総くずれを次の正解まで待つ
    B.stars += got;
    B.gauge = Math.min(1, B.gauge + got / 260);
    log('correct', { key: p.key, ms: Math.round(ms), rank: rank, n: got, tier: hit.tier, kind: hit.kind, misses: j.misses, revealed: c.revealed,
      quickFix: j.quickFix, phase: c.phase, w: c.par.w, ikioi: B.ikioi });
    c.big = !!c.last || jik || power >= 2;
    X.cur = null;
    ZB.Acts.advance(c, t, res);
    ZB.Acts.odaiTick();
  }

  // ------------------------------------------------------------ 前線（押し合い）
  function oshikura() {          // おしくらまんじゅう：自動で押し返す。失うのは流星ゲージ少しだけ
    var B = X.B;
    B.front = Tune.oshiBack;
    B.oshi++;
    if (B.oshi >= 2) B.frontV *= Tune.oshiSlow;
    B.gauge = Math.max(0, B.gauge - 0.1);
    F.startle(1);
    Fx.shake(6);
    Fx.dust(F.frontX() * F.W, F.gy(0.5), F.u, 12, 1.4);
    Fx.setBanner(label(T('oshikura'), 'banner'), null, 0.9);
    Sfx.oshikura();
    log('oshikura', { n: B.oshi });
  }
  function kuzure() {            // 総くずれボーナス（星の数は一定。画面にいる数より多いぶんは、星だけが飛んでくる）
    var B = X.B, n = Tune.kuzureBonus, i, nk = Math.min(5, X.save.nakama ? X.save.nakama.length : 0);
    ZB.Strike.kuzure(n);
    for (i = 0; i < nk; i++) F.runner('friend', 1.04 + i * 0.03, 0.3 + 0.13 * i, null, i * 0.08);   // なかまが駆け抜ける
    B.stars += n; B.kuzure++;
    B.front = Tune.kuzureBack;
    G.dangerOff();
    ZB.Acts.odaiTick();
    B.routUntil = performance.now() + Tune.routMs;     // 群れが門のほうへ どっと下がって、また押し寄せてくる（絵だけ）
    Fx.setBanner(label(T('kuzure') + ' +' + n, 'bannerGold'), null, 1.0);
    Sfx.kuzure();
    log('kuzure', { n: n });
  }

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
      var idle = now - c.idleFrom, j = c.judge, k;
      // 分数で、分母を打ち終えて止まっていたら「分の」を光らせる
      if (c.frac && !c.nudged && !c.revealed) { k = j.nudge(now); if (k) { c.nudged = true; X.ui.hint(k); } }
      // 分数の分子まで打って手が止まった：枠をさわれば打ち直せることを教えて、枠を点滅させる。それでも動かなければ、ミスにせず消す
      // （12/16 に 40分の3 と打ちかけると、約分の途中に見えるので ミスにも正解にもならず、17 秒なにも起きなかった）
      if (c.frac && !c.revealed && idle >= Tune.retypeTell && !c.told && j.typed.indexOf('/') >= 0 && j.typed[j.count - 1] !== '/') { c.told = true; X.ui.msg(T('retype'), 0); X.ui.blink(true); }
      if (c.told && !c.revealed && idle >= Tune.retypeClear && j.count > 0 && j.expected == null) {
        c.stuck = true; c.told = false; c.nudged = false;
        j.reset(); X.ui.typed(0); X.ui.blink(false); X.ui.hint(null); X.ui.msg(T('form'), 2600);
        F.heroCharge(0);
        log('unstick', { key: c.p.key });
      }
      // 固まったときの助け：次のキーが光る → 答えと考え方が薄く出る
      if (!c.assisted && !c.revealed && idle >= c.par.assistAt) {
        c.assisted = c.nudged = true;
        if (c.keep) putBack(c, now);
        X.ui.hint(j.assist(now));
        Sfx.assist();
        log('assist', { key: c.p.key });
      }
      if (!c.revealed && idle >= c.par.revealAt) reveal(c, now);
      F.hero.glow = c.timed ? clamp(1 - (now - c.shownAt) / c.par.T, 0, 1) : 1;
    }
    ZB.Acts.tick(dt, now, c);                      // 流星タイムの時計・考えている間の「ため」
    // 前線が動くのは、時間の圧をかけてよい問題が出ている間だけ（先陣と大乱戦）
    var press = !!c && !c.done && c.pressed && c.timed;
    // 1問で寄ってくるのは「はやい」の時間（目安の 1.6 倍）まで。それを過ぎたら群れは止まって待つ（考えこんだ1問だけで押し切られない。
    // 正解の押し返しは今までどおり）。止まったあとは、ほかの圧のない問題と同じ「ため」の絵になる
    if (press && now - c.shownAt >= clamp(c.par.T * Tune.holdK, Tune.holdMin, Tune.holdMax)) {
      c.timed = false; press = false;
      X.ui.calm();
      log('hold', { key: c.p.key });
    }
    if (press) {
      B.front += B.frontV * (now < B.rallyUntil ? Tune.rallySlow : 1) * dt;
      // はじめての合戦の最初の 30 秒・どの合戦も出だしの 12 秒は、押し切られを起こさない（寄ってくるが、あと一歩で止まる）
      if (now - B.t0 < (B.firstEver ? Tune.quietMs : Tune.openMs)) B.front = Math.min(B.front, Tune.quietCap);
      if (B.front >= 1) oshikura();
    }
    dangerTick(press, now);
    F.dangerA = B.danger.on ? (press ? clamp((B.front - Tune.dangerOff) / (0.95 - Tune.dangerOff), 0.5, 1) : 0.25) : 0;      // 群れが止まって待っている間は、弱く（考えている子をせかさない）
    if ((B.phase === 'van' || B.phase === 'melee') && B.front <= Tune.kuzureAt && !B.afterNige) kuzure();
    F.marching = press || B.rush.on;
    F.front += ((now < B.routUntil ? Tune.routTo : now < (B.backUntil || 0) ? Math.max(-0.1, B.front - 0.45) : clamp(B.front, 0, 1)) - F.front) * Math.min(1, dt * 6);
    if (B.phase === 'van') F.nightT = Math.min(0.8, B.stars / Tune.nightStars);
    else if (B.phase !== 'fin' && !B.rush.on) F.nightT = Math.max(F.nightT, Math.min(0.9, B.stars / Tune.nightStars));
    h.stars = Math.min(B.stars, landed);
    h.front = clamp((F.front - Tune.kuzureAt) / (1 - Tune.kuzureAt), 0, 1); h.timed = press; h.gauge = B.gauge;      // ゲージの左はし＝総くずれ
    h.rushLeft = B.rush.on ? clamp(B.rush.left / Tune.rushMs, 0, 1) : 0;
    h.rushHold = B.rush.on && !!c && !c.done && c.revealed;    // 答えを見せている間は時計が止まっている
    h.toBest = B.prevBest > 0 ? Math.max(0, B.prevBest - B.stars + 1) : 0;
    i = B.crownLine > 0 ? Math.max(0, B.crownLine - B.stars + 1) : 0;
    if (h.toCrown > 0 && i === 0) { h.crownPulse = 0; Sfx.crown(); log('crown', { stars: B.stars, line: B.crownLine }); }     // おうかんの線を こえた瞬間
    h.toCrown = i;
    // 放置：20 秒さわらなければ ひとやすみ。ただし答えを見せた直後は、読んで打つ時間（revealGrace）を待つ
    if (B.phase !== 'fin' && now - lastInput >= Tune.idlePause && !(c && c.revealed && now - c.revealedAt < Tune.revealGrace)) G.pause();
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
  G.touch = function () { prevInput = lastInput; lastInput = performance.now(); if (G.scene === 'result') ZB.Result.touch(lastInput, lastInput - prevInput); };
  // 答えの枠をさわった：分数の打ちかけを消して、はじめから打ち直す（約分前の分母を打って気づいた子が、わざとまちがえなくても直せる）。
  // ミスにも、助けまでの時計にも、考えた時間にも影響しない
  G.retype = function () {
    var c = X.cur;
    if (!c || c.done || !c.frac || c.revealed || G.scene !== 'play' || KG.Platform.paused || !(c.judge.count || c.keep)) return;
    c.judge.reset(); c.nudged = false; c.keep = 0; c.tail = 0; c.told = false;
    X.ui.typed(0); X.ui.hint(null); X.ui.blink(false); F.heroCharge(0);
    Sfx.keyOff();
    log('retype', { key: c.p.key });
  };
  // 合戦を途中でやめて、地図へもどる（ひとやすみの画面から）。合戦の数・自己ベスト・★には入れないが、ここまでにかえした星は持って帰る
  // （計算したぶんがゼロにならない）。学習の記録も、ここまでのぶんを残す
  G.quitBattle = function () {
    if (G.scene !== 'pause' && G.scene !== 'play') return;
    var c = X.cur, B = X.B, news = B && B.stars > 0 ? ZB.Meta.bring(X.save, B.stars) : null, med;
    // 解いたぶんは きろくに残す（成長ノートの「きょう 解いた数・時間」に入る。mode: 'half' の行には星の数を入れない＝自己ベストや星の一覧にはまざらない）
    if (B && B.n >= Tune.halfMin) {
      med = Score.median(B.times);
      try { KG.Store.logSession(X.profile, { game: 'zuba', mode: 'half', n: B.n, ok: B.right, avgMs: med == null ? 0 : Math.round(med), sec: Math.round(((pausedAt || performance.now()) - B.t0) / 1000), stage: B.stage }); } catch (e) { console.warn('logSession', e); }
    }
    battleSeq++; presentSeq++; timers.length = 0; pendingPresent = false;
    if (c && !c.done) { try { KG.Learn.discard(X.learn, c.p); } catch (e) { /* 取り消せなくても続行 */ } }
    X.cur = null; X.B = null;
    G.hud.show = false;
    Sfx.bgmStop(0.2);
    X.ui.clearProblem();
    try { KG.Learn.endSession(X.learn, Date.now()); } catch (e) { console.warn('endSession', e); }
    G.softSave();
    G.hud.odai = null;
    log('quit', { n: B ? B.n : 0, stars: news ? news.stars : 0, total: X.save.totalStars });
    G.toHome(null, news);
    KG.Platform.resume('zuba');
  };
  // 地図（ホーム）へ。news = 直前の合戦の知らせ（国を取った瞬間を地図で見せる。無ければ null）、brought = 途中でやめて持って帰った星（meta.js の bring）
  G.toHome = function (news, brought) {
    setScene('home');
    KG.Platform.tapGuard(news && news.took ? 1400 : 800);        // 国を取った直後は、塗りかわる所を見てから（同じ位置の「しゅつじん！」を続けて押してしまわない）
    // 800：結果の「ちずへ」のすぐ下に「しゅつじん！」が来る。300 では、トン・トンの2つ目（0.25〜0.5 秒あと）で そのまま合戦が始まり、地図が見られなかった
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
    if (c) { c.shownAt += d; c.idleFrom += d; c.beatAt += d; c.tailAt += d; c.noTime = true; if (c.firstKeyAt != null) c.firstKeyAt += d; if (c.revealedAt) c.revealedAt += d; }
    if (B) { B.phaseAt += d; B.t0 += d; B.rallyUntil += d; B.routUntil += d; B.backUntil = (B.backUntil || 0) + d; B.danger.at += d; B.danger.beatAt += d; ZB.Acts.shift(d); }
    for (i = 0; i < timers.length; i++) timers[i].at += d;
    lastInput = now;
    X.ui.freeze(false);
    log('resume', { reason: reason });
    if (pendingPresent && G.scene === 'play') { pendingPresent = false; present(); }
  };

  // ------------------------------------------------------------ テスト用のフック（ARCHITECTURE 7）
  G.state = function () {
    var c = X.cur && !X.cur.done ? X.cur : null, now = performance.now(), B = X.B;
    return {
      scene: G.scene,
      player: X.profile ? X.profile.id : null,
      problem: c ? {
        key: c.p.key, text: c.p.text, keys: c.p.answer.keys.slice(), tier: c.p.tier, review: !!c.p.review, skill: c.p.skill,
        revealed: c.revealed, shownAt: c.shownAt, timed: c.timed,
      } : null,
      typed: c ? c.keep || c.judge.count : 0,
      accepting: !!c && G.scene === 'play' && !KG.Platform.paused && now >= c.judge.ignoreUntil,
      stats: B ? { n: B.n, ok: B.ok, miss: B.miss, combo: B.streak, score: B.stars, stars: B.stars, ikioi: B.ikioi, front: Math.round(B.front * 100) / 100,
        phase: B.phase, rush: B.rush.on, stage: B.stage } : { n: 0, ok: 0, miss: 0, combo: 0, score: 0, stars: 0, ikioi: 0, front: 0, phase: '', rush: false, stage: '' },
    };
  };

  // 開発用（性能の計測・画面の確認）。ボットは使わない
  G.debug = {
    battle: function () { return X.B; },
    cur: function () { return X.cur; },
    counts: function () { return { mobs: F.alive, fliers: F.fliers.length, parts: Fx.pn, stars: Fx.stars.length, sky: F.sky.stars.length }; },
    // 同じ条件で段だけ変えて見る：strike('S', '+', 48)。run = 同じランクが続いた回数
    strike: function (rank, shape, n, run) {
      var fake = { p: { parts: [{ t: 'op', v: shape || '+' }] }, par: { T: 3000 } };
      n = n || { S: 48, A: 36, B: 24 }[rank] || 14;
      return ZB.Strike.normal(fake, { vr: rank, n: n, ms: 1800, combo: 3, stamp: rank ? Score.stamp(rank, run || 1) : null, clean: true,
        tier: Math.max(Score.tierOf(n, G.gradeKey()), rank === 'S' ? 1 : 0), pw: Score.powOf(n) }, performance.now());
    },
    front: function (v) { if (X.B) X.B.front = v; F.front = v; },
    skip: function (to) { ZB.Acts.skip(to); },
    force: function (p) { return ZB.Acts.force(p); },
    result: function () { ZB.Result.show(); },
  };
})();
