/*
 * ズバッと！ほしがえし — 状態と進行（合戦の幕・出題・判定・いきおい・前線・結果）
 * 絵は描かない（field.js / render.js）、音は鳴らし方を知らない（sfx.js）、DOM にも触らない（ui.js）。
 * 合戦（短縮版）：先陣 20秒 → 武将の一騎打ち → 流星タイム 10秒 → 総大将（連撃 → じっくり → とどめ）→ 結果。
 * 幕の切り替えは必ず「正解した瞬間」に行う（打っている最中に問題を入れ替えない）。
 * あとで足すもの（大乱戦・にげ武将・地図）は、phase を1つ足して pickProblem / advance に枝を足せば入る。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var KG = window.KG;
  var Tune = ZB.Tune, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, Sfx = ZB.Sfx, Strike = ZB.Strike, T = ZB.T;
  var G = (ZB.Game = {});

  var profile = null, learn = null, save = null, ui = null, rng = Math.random;
  var B = null;                  // いまの合戦
  var cur = null;                // いま出ている問題
  var battleSeq = 0, presentSeq = 0, pendingPresent = false;
  var timers = [];               // 実時間の予約（一時停止中は進まない）
  var pausedAt = 0, lastInput = 0, landed = 0;
  var events = (G.events = []);

  G.scene = 'boot';
  G.hud = { show: false, stars: 0, starPulse: 9, ikioi: 0, ikioiPulse: 9, omamori: true, front: 0.45, frontOn: false, timed: false,
    gauge: 0, rushOn: false, rushLeft: 0, rushCount: 0, rushPulse: 9, bossName: '' };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function gradeKey() { return profile.grade >= 4 ? 5 : 2; }
  function label(text, style) { return Art.label(text, style); }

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
    ui.setScene(name);
    log('scene', { scene: name });
  }

  function after(ms, fn) { timers.push({ at: performance.now() + ms, fn: fn, id: battleSeq }); }

  // ------------------------------------------------------------ はじめる
  G.init = function (o) {
    profile = o.profile; ui = o.ui; learn = profile.learn;
    if (o.rng) rng = o.rng;
    save = KG.Store.game(profile, 'zuba', { battles: 0, bestStars: 0, bestRush: 0, maxIkioi: 0, totalStars: 0, fracOk: 0 });
    Fx.onStarLand = function (s) {
      landed++;
      G.hud.starPulse = 0;
      F.landStar(s);
      // 空に着いた瞬間の「キラッ」（多すぎるときは間引く）
      if (!s.late && Fx.pn < 240) Fx.spawn(Art.spark, s.x1, s.y1, 0, 0, 0.28, (s.big ? 2.2 : 1) * F.u, 0.15 * F.u, 1, 0, 0);
      Sfx.starLand();
    };
    F.onStomp = function () { Sfx.stomp(); };
    F.reset(0.55);
    setScene('title');
    lastInput = performance.now();
  };

  G.startBattle = function () {
    var now = performance.now();
    battleSeq++;
    timers.length = 0;
    cur = null; landed = 0; pendingPresent = false;
    B = {
      id: battleSeq, t0: now, phase: 'van', phaseAt: now, firstEver: save.battles === 0,
      n: 0, ok: 0, miss: 0, stars: 0, asked: 0, streak: 0, ikioi: 0, maxIkioi: 0, omamori: true, omaStreak: 0,
      front: Tune.front0, frontV: save.battles < Tune.earlyBattles ? Tune.frontSpeedEarly : Tune.frontSpeed, oshi: 0,
      recent: [], rally: 0, rallyUntil: 0, gauge: 0, duelLeft: 0, bossMade: false,
      pace: clamp(save.pace || Tune.pace0, Tune.paceMin, Tune.paceMax), paceN: 0,   // この子の ms÷T（時間の圧つきの問題）の移動平均
      rush: { on: false, done: false, left: 0, count: 0, heavy: 0 }, gen: { step: 0, combo: Tune.genCombo[gradeKey()] },
      times: [], grown: [], ranks: { S: 0, A: 0, B: 0 },
    };
    try { KG.Learn.startSession(learn, Date.now()); } catch (e) { console.warn('startSession', e); }
    F.reset(Tune.front0);
    Fx.reset();
    var h = G.hud;
    h.show = true; h.stars = 0; h.ikioi = 0; h.omamori = true; h.gauge = 0; h.rushOn = false; h.rushCount = 0; h.bossName = ''; h.frontOn = true;
    Sfx.bgmStart();
    setScene('play');
    lastInput = now;
    Fx.setBanner(label(T('go'), 'banner'), label(T('goSub'), 'sub'), 1.2);
    log('battle', { n: save.battles + 1 });
    schedulePresent(Tune.firstDelay);
  };

  // ------------------------------------------------------------ 出題
  function ask(tier, extra) {
    var o = { tier: tier, now: Date.now(), rng: rng };
    if (extra) for (var k in extra) o[k] = extra[k];
    return KG.Learn.next(learn, o);
  }

  var forced = [];               // 開発用：次に出す問題を指定する（debug.force）
  function pickProblem() {
    if (forced.length) return forced.shift();
    var p = null, tier, g = B.gen;
    var rally = B.rally > 0;
    if (B.phase === 'duel') p = ask('core');
    else if (B.phase === 'rush') {
      // 流星タイムは軽い問題で連打する。1問目は確実に速く解ける問題（始まってすぐ流星がふる）。
      // そのあとは easy。重い問題が1問出たら、残りは確実に速く解ける問題にする
      tier = !B.rush.on || B.rush.heavy >= Tune.rushHeavyMax || rally ? 'sure' : 'easy';
      p = ask(tier, { maxKeys: Tune.rushMaxKeys }) || ask(tier);
    } else if (B.phase === 'gen') {
      if (g.step < g.combo) p = ask(rally ? 'sure' : Tune.genTier[gradeKey()]);
      else if (g.step === g.combo) {
        // じっくり：期限の来た復習があればそれを。呼び方は ARCHITECTURE 11.1-1
        p = (KG.Learn.peekDue(learn, Date.now()) > 0 ? ask('review') : null) || ask('hard');
      } else p = ask('sure');
    } else {
      tier = B.asked < (B.firstEver ? Tune.vanSureFirst : Tune.vanSure) || rally ? 'sure' : 'easy';
      p = ask(tier);
    }
    if (rally) B.rally--;
    return p || ask('easy');
  }

  function schedulePresent(delay) {
    var id = battleSeq, seq = ++presentSeq;
    // フレームが遅れても 0.15 秒以内に出せるよう、描画ループではなくタイマーで出す
    setTimeout(function () {
      if (!B || battleSeq !== id || presentSeq !== seq) return;
      if (KG.Platform.paused || G.scene !== 'play') { pendingPresent = true; return; }
      present();
    }, delay);
  }

  function present() {
    if (!B || B.phase === 'fin') return;
    var p = pickProblem(), now = performance.now();
    var par = KG.Learn.par(learn, p);
    // 時間の圧をかけてよい問題か（ARCHITECTURE 11.1-3）。層の名前ではなく、返ってきた問題で決める
    var eligible = (p.tier === 'sure' || p.tier === 'easy') && !p.review && par.T <= 6000;
    if (B.phase === 'duel' && !B.bossMade) makeDuelBoss(p);
    if (B.phase === 'rush' && !B.rush.on && !B.rush.done) startRush();
    if (B.phase === 'rush' && B.rush.on && !eligible) B.rush.heavy++;
    cur = {
      p: p, judge: KG.Judge.create(p), par: par, shownAt: now, lastAt: now, firstKeyAt: null,
      revealed: false, assisted: false, hinted: false, nudged: false, missed: false, done: false,
      noTime: B.asked === 0, eligible: eligible, phase: B.phase, step: B.gen.step,
      timed: eligible && (B.phase === 'van' || (B.phase === 'rush' && B.rush.on)),
      pressed: eligible && B.phase === 'van',        // 出たときに群れが寄ってくる問題だったか（押し返す量の計算用）
      frac: p.answer.keys.indexOf('/') >= 0,
    };
    B.asked++;
    F.hero.glow = 1;
    F.heroCharge(0);
    ui.showProblem(p, {
      T: par.T, timed: cur.timed,
      // はじめて分数の答えが出る子には、打ち方を小さく出しておく（ARCHITECTURE 11.2）
      note: cur.frac && !(profile.settings && profile.settings.fracIntro) ? T('form') : '',
    });
    log('problem', { key: p.key, text: p.text, tier: p.tier, skill: p.skill, timed: cur.timed, phase: B.phase });
  }

  // ------------------------------------------------------------ キー入力（pointerdown と同じティックで呼ばれる）
  G.onKey = function (key) {
    var t = performance.now();
    lastInput = t;
    var c = cur;
    var open = !!c && !c.done && G.scene === 'play' && !KG.Platform.paused;
    log('key', { key: key, accepted: open });
    if (!open) return;
    var j = c.judge, r = j.press(key, t);
    if (r.status === 'ignored') return;
    if (c.firstKeyAt == null) c.firstKeyAt = t;
    c.lastAt = t;
    switch (r.status) {
      case 'ok':
        ui.typed(j.count);
        ui.flash(key, 'ok');
        if (c.revealed) ui.hint(j.expected); else if (c.hinted) { ui.hint(null); c.hinted = false; }
        if (r.done) { correct(c, t); break; }
        Sfx.key(r.index);
        F.heroCharge(j.count);
        break;
      case 'miss':
        onMiss(c, key, r);
        break;
      case 'unreduced':          // 約分わすれ：ミスにしない。打った分数を少し見せてから消す
        ui.typed(r.entered);
        ui.msg(T('unreduced'), 1400);
        Sfx.hint();
        log('unreduced', { key: c.p.key });
        (function (seq) { setTimeout(function () { if (cur === c && !c.done && c.judge.count === 0 && seq === presentSeq) ui.typed(0); }, 600); })(presentSeq);
        break;
      case 'order':              // 一の位から打った：ミスにしない
        ui.typed(0);
        ui.msg(T('order'), 1400);
        Sfx.hint();
        log('order', { key: c.p.key });
        break;
      case 'form':               // 分数の打ち方（分子から・「分の」わすれ）：ミスにしない。次のキーを光らせる
        ui.typed(j.count);
        ui.msg(T('form'), 1200);
        ui.hint(r.expected != null ? r.expected : j.expected);
        c.hinted = true;
        Sfx.hint();
        log('form', { key: c.p.key, reason: r.reason });
        break;
    }
  };

  function reveal(c) {
    c.revealed = true;
    c.revealedAt = performance.now();
    c.timed = false;             // 答えを見せたあと（固まっている子）には、もう迫らない：前線も流星タイムの時計も止める
    ui.calm();
    ui.reveal();
    ui.hint(c.judge.expected);
    ui.msg(T('reveal'), 0);
    Sfx.reveal();
    log('reveal', { key: c.p.key });
  }

  function setIkioi(level, up) {
    if (level === B.ikioi) return;
    B.ikioi = level;
    B.maxIkioi = Math.max(B.maxIkioi, level);
    G.hud.ikioi = level;
    G.hud.ikioiPulse = up ? 0 : 9;
    Sfx.bgmLevel(level);
    if (up) Sfx.ikioi(level);
    log('ikioi', { level: level, up: !!up });
  }

  function onMiss(c, key, r) {
    var j = c.judge;
    B.miss++;
    ui.typed(0);
    ui.miss();
    ui.flash(key, 'ng');
    Sfx.miss();
    F.heroRecoil();              // 武器が「コツン」とはじかれ、モクモクが一歩前へ
    F.startle(0.45);
    if (c.timed && B.phase === 'van') B.front = Math.min(0.99, B.front + Tune.missStep);
    if (!c.missed) {             // いきおいが下がるのは1問に1回、1段だけ
      c.missed = true;
      if (B.ikioi > 0 && B.omamori) {
        B.omamori = false; B.omaStreak = 0; G.hud.omamori = false;
        ui.msg(T('omamori'), 1500);
        Sfx.omamori();
        Fx.shards(ZB.Render.mirror ? 300 * F.u : F.W - 236 * F.u, 34 * F.u, F.u, 7);   // HUD のおまもりの位置から（戦場は左右が入れかわる）
        log('omamori', { used: true });
      } else {
        var lv = Math.max(0, B.ikioi - 1);
        B.streak = lv ? Tune.ikioiAt[lv - 1] : 0;
        setIkioi(lv, false);
      }
    }
    log('miss', { key: key, problemKey: c.p.key, expected: r.expected, misses: j.misses });
    if (j.misses >= 2 && !c.revealed) reveal(c);
  }

  // ------------------------------------------------------------ 正解（最後の1文字と同じティック）
  function strikeCount(c, rank) {
    if (c.revealed) return Tune.killRevealed;
    var w = clamp(c.par.T / 1000 / Tune.weightSec, Tune.weightMin, Tune.weightMax);
    var n = Tune.killBase * w * (rank ? Tune.speedMul[rank] : 1) * Tune.ikioiMul[B.ikioi];
    if (c.phase === 'rush' && B.rush.on) n = clamp(n * 1.6, Tune.killRush[0], Tune.killRush[1]);
    if (c.phase === 'gen' && c.step < B.gen.combo) n *= 1 + 0.25 * c.step;     // 連撃は1発ごとに大きく
    n = Math.max(Tune.killMin, Math.round(n));
    if (B.n === 1) n = Math.max(n, Tune.killFirst);                            // 最初の1問は必ず 20 体
    return n;
  }

  // 正解で前線を押し返す。その子のいつものペース（ms÷T の移動平均）で答えていれば、寄られた分とほぼつり合う。
  // 群れが寄ってこなかった問題（時間の圧なし）は、少しだけ（その1発で総くずれにならないように）
  function pushFront(c, rank, ms, clean) {
    if (!c.pressed) { B.front = Math.max(-0.01, B.front - Tune.pushCalm); return; }
    if (clean && !c.noTime) {      // はじめの3問は速く合わせる（前の合戦の記録が無い子の、最初の数問で前線が片寄らないように）
      B.pace = clamp(B.pace + (clamp(ms / c.par.T, Tune.paceMin, Tune.paceMax) - B.pace) * (B.paceN < 3 && !save.pace ? 0.5 : 0.3), Tune.paceMin, Tune.paceMax);
      B.paceN++;
    }
    B.front = Math.max(-0.01, B.front - Math.min(Tune.pushMax, Tune.push[rank || 'none'] * B.frontV * B.pace * c.par.T / 1000));
  }

  function correct(c, t) {
    var p = c.p, j = c.judge, ms = t - c.shownAt, res;
    c.done = true;
    var clean = j.misses === 0 && !c.revealed && !c.assisted;
    try {
      res = KG.Learn.report(learn, p, {
        ms: ms, firstKeyMs: c.firstKeyAt - c.shownAt, misses: j.misses, revealed: c.revealed, assisted: c.assisted,
        quickFix: j.quickFix, noTime: c.noTime, wrong: j.wrong, now: Date.now(),
      });
    } catch (e) { console.warn('KG.Learn.report', e); res = { rank: null }; }
    var rank = res.rank || null;
    B.n++;
    B.recent.push(j.misses > 0 ? 1 : 0);
    if (B.recent.length > 5) B.recent.shift();
    if (clean) {
      B.ok++; B.streak++; B.omaStreak++;
      B.times.push(ms);
      if (rank) B.ranks[rank]++;
      var lv = 0;
      while (lv < Tune.ikioiAt.length && B.streak >= Tune.ikioiAt[lv]) lv++;
      if (lv > B.ikioi) setIkioi(lv, true);
      if (!B.omamori && B.omaStreak >= Tune.omamoriBack) {
        B.omamori = true; G.hud.omamori = true;
        Sfx.omamoriBack();
        log('omamori', { used: false });
      }
    }
    if (res.parBefore && res.parAfter) B.grown.push({ skill: p.skill, a: res.parBefore, b: res.parAfter });
    if (c.frac && clean && !(profile.settings && profile.settings.fracIntro)) {
      save.fracOk = (save.fracOk || 0) + 1;
      if (save.fracOk >= 3 && profile.settings) profile.settings.fracIntro = 1;
    }
    // 直近5問で2ミス → 立て直し（次の2問は確実な問題、迫る速さを落とす）
    if (B.recent[0] + (B.recent[1] || 0) + (B.recent[2] || 0) + (B.recent[3] || 0) + (B.recent[4] || 0) >= Tune.rallyMiss) {
      B.rally = Tune.rallyN; B.rallyUntil = t + 9000; B.recent.length = 0;
      log('rally', {});
    }

    // 見た目のランク：時間を使わない1問目は「はやい」、ミスのあとは「ナイス」の大きさ（スタンプなし）
    var vr = c.revealed ? null : rank || (clean ? 'A' : null);
    var n = strikeCount(c, rank), got, showMs = rank ? ms : null, last;
    ui.pop(vr || 'B');
    if (c.revealed) got = Strike.small(n);
    else if (c.phase === 'duel') {
      last = B.duelLeft <= 1;
      got = Strike.boss(c, vr, n, showMs, B.streak, last, t);
    } else if (c.phase === 'rush' && B.rush.on) {
      got = Strike.rush(c, vr, n, showMs, B.streak, t);
      B.rush.count++; G.hud.rushCount = B.rush.count; G.hud.rushPulse = 0;
      // 時計が止まる問題が続いても、流星タイムが長引きすぎないように、かべ時計でも区切る
      if (t - B.rush.startAt >= Tune.rushWallMax) endRush();
    } else if (c.phase === 'gen') {
      if (c.step > B.gen.combo) got = Strike.finisher(c, n, t);
      else got = Strike.general(c, vr, n, showMs, B.streak, c.step === B.gen.combo, t);
    } else {
      got = Strike.normal(c, vr, n, showMs, B.streak, t);
      if (c.phase === 'van') pushFront(c, rank, ms, clean);
    }
    B.stars += got;
    B.gauge = Math.min(1, B.gauge + got / 260);
    log('correct', { key: p.key, ms: Math.round(ms), rank: rank, n: got, misses: j.misses, revealed: c.revealed, quickFix: j.quickFix, phase: c.phase });
    cur = null;
    advance(c, t);
  }

  // ------------------------------------------------------------ 幕の進行
  function advance(c, now) {
    var delay = Tune.nextDelay, g = B.gen;
    if (B.phase === 'van') {
      if (now - B.phaseAt >= Tune.vanMs) enterDuel(now);
    } else if (B.phase === 'duel') {
      B.duelLeft--;
      if (B.duelLeft <= 0) {
        B.stars += Strike.bossDown();
        log('boss', { state: 'down', kind: 'duel' });
        B.gauge = 1;
        B.phase = 'rush';
        G.hud.bossName = '';
        delay = Tune.holdBossDown;                 // 見せ場（約1秒。合戦に3回まで）
        softSave();
      }
    } else if (B.phase === 'rush') {
      if (B.rush.done) enterGen(now);
    } else if (B.phase === 'gen') {
      if (c.step > g.combo) { finish(); return; }
      g.step++;
      if (g.step === g.combo) {                    // 連撃が終わった：総大将が気絶 → じっくり1問（圧なし）
        if (F.boss) F.boss.stun = true;
        Sfx.stun(); Sfx.bgmMode('calm');
        Fx.setBanner(label(T('stun'), 'bannerGold'), label(T('jikkuri'), 'sub'), 1.3);
        log('boss', { state: 'stun' });
      } else if (g.step === g.combo + 1) {
        Fx.setBanner(label(T('todome'), 'bannerGold'), null, 1.3);
        Sfx.bgmMode('gen');
        log('boss', { state: 'todome' });
      }
    }
    schedulePresent(delay);
  }

  // 合戦の途中でも、区切りで学習の記録を書いておく（途中でやめても、解いた分は残る）
  function softSave() { try { KG.Store.saveSoon(profile); } catch (e) { /* 保存できなくても続行 */ } }

  function enterDuel(now) {
    softSave();
    B.phase = 'duel'; B.phaseAt = now;
    B.duelLeft = Tune.duelN[gradeKey()];
    B.bossMade = false;
    F.arena = true;              // 群れが割れてさがる。武将は最初の問題のスキルを名乗る（present で作る）
    G.hud.frontOn = false;
    Sfx.bgmMode('duel');
  }

  function makeDuelBoss(p) {
    var sk = KG.Learn.skill ? KG.Learn.skill(p.skill) : null, name = ZB.Text.bossName(sk);
    var shape = Strike.shapeOf(p), mark = { sweep: '+', thrust: '−', triple: '×', quake: '÷' }[shape];
    if (p.answer.type === 'frac') mark = '分'; else if (p.answer.type === 'dec') mark = '0.1';
    B.bossMade = true;
    F.bossEnter('duel', mark, B.duelLeft);
    G.hud.bossName = name;
    Sfx.bossIn();
    Fx.setBanner(label(T('bossIn', name), 'banner'), label(T('bossInSub'), 'sub'), 1.5);
    log('boss', { state: 'in', kind: 'duel', name: name, skill: p.skill });
  }

  function startRush() {
    var r = B.rush;
    r.on = true; r.left = Tune.rushMs; r.count = 0; r.startAt = performance.now();
    F.arena = false;
    B.front = 0.66;              // 群れがなだれこんでくる（なぎ払う相手）
    F.nightT = 1;                // 空が一気に夜になる
    var h = G.hud;
    h.rushOn = true; h.rushCount = 0; h.rushLeft = 1;
    Sfx.bgmMode('rush'); Sfx.rushStart();
    Fx.setBanner(label(T('rushStart'), 'bannerGold'), label(T('rushSub'), 'sub'), 1.1);
    log('rush', { state: 'start' });
  }

  function endRush() {
    var r = B.rush;
    r.on = false; r.done = true;
    G.hud.rushOn = false;
    var best = save.battles > 0 && r.count > (save.bestRush || 0);
    r.best = best;
    Sfx.rushEnd(best);
    // 時計を止めた問題（重い問題）がはさまった回は、ちょうど 10 秒ではないので「10びょうで」とは言わない
    Fx.setBanner(label(T(r.heavy > 0 ? 'rushEndN' : 'rushEnd', r.count), 'bannerGold'), best ? label(T('rushBest'), 'sub') : null, 1.4);
    log('rush', { state: 'end', count: r.count, best: best });
    softSave();
    // いま解いている問題は、圧なしでそのまま解ける
    if (cur) { cur.timed = false; ui.calm(); }
  }

  function enterGen(now) {
    B.phase = 'gen'; B.phaseAt = now;
    B.gen.step = 0;
    F.bossEnter('gen', '★', B.gen.combo + 2);
    G.hud.bossName = T('genIn');
    G.hud.frontOn = false;
    Sfx.genIn(); Sfx.bgmMode('gen');
    Fx.setBanner(label(T('genIn'), 'banner'), label(T('genSub'), 'sub'), 1.5);
    log('boss', { state: 'in', kind: 'gen' });
  }

  function finish() {
    B.phase = 'fin';
    G.hud.bossName = '';
    Sfx.bgmStop(0.2);
    ui.clearProblem();
    log('finisher', {});
    after(700, function () { Fx.setBanner(label(T('dawn'), 'bannerGold'), null, 1.3); });
    after(Tune.finaleMs, showResult);
  }

  // ------------------------------------------------------------ 前線（押し合い）
  function oshikura() {          // おしくらまんじゅう：自動で押し返す。失うのは流星ゲージ少しだけ
    B.front = Tune.oshiBack;
    B.oshi++;
    if (B.oshi >= 2) B.frontV *= Tune.oshiSlow;
    B.gauge = Math.max(0, B.gauge - 0.1);
    F.startle(1.3);
    Fx.shake(6);
    Fx.dust(F.frontX() * F.W, F.gy(0.5), F.u, 12, 1.4);
    Fx.setBanner(label(T('oshikura'), 'banner'), null, 0.9);
    Sfx.oshikura();
    log('oshikura', { n: B.oshi });
  }
  function kuzure() {            // 総くずれボーナス
    var n = Tune.kuzureBonus, res = F.strike('sweep', n);
    if (res.hit < n) F.extraStars(n - res.hit, 0.2);
    B.stars += n;
    B.front = Tune.kuzureBack;
    Fx.setBanner(label(T('kuzure') + ' +' + n, 'bannerGold'), null, 1.0);
    Sfx.kuzure();
    log('kuzure', { n: n });
  }

  // ------------------------------------------------------------ 毎フレーム
  G.update = function (dt, now) {
    var h = G.hud, i, tm, c = cur;
    for (i = timers.length - 1; i >= 0; i--) {
      tm = timers[i];
      if (tm.at <= now) { timers.splice(i, 1); if (tm.id === battleSeq) tm.fn(); }
    }
    h.starPulse += dt; h.ikioiPulse += dt; h.rushPulse += dt;
    if (!B || G.scene !== 'play') { F.marching = false; return; }
    if (c && !c.done) {
      var idle = now - c.lastAt;
      // 固まったときの助け：次のキーが光る → 答えと考え方が薄く出る
      if (!c.hinted && !c.assisted && !c.revealed && idle >= c.par.assistAt) {
        c.hinted = c.assisted = true;
        ui.hint(c.judge.expected);
        log('assist', { key: c.p.key });
      }
      if (!c.revealed && idle >= c.par.revealAt) reveal(c);
      if (c.frac && !c.nudged && typeof c.judge.nudge === 'function') {
        var nk = c.judge.nudge(now);
        if (nk) { c.nudged = true; ui.hint(nk); }
      }
      F.hero.glow = clamp(1 - (now - c.shownAt) / c.par.T, 0, 1);
      if (B.rush.on && c.timed) {                  // 流星タイムの時計は、軽い問題が出ている間だけ進む
        B.rush.left -= dt * 1000;
        if (B.rush.left <= 0) endRush();
      }
    }
    // 前線が動くのは、時間の圧をかけてよい問題が出ている間だけ
    var press = B.phase === 'van' && !!c && !c.done && c.timed;
    if (press) {
      B.front += B.frontV * (now < B.rallyUntil ? Tune.rallySlow : 1) * dt;
      if (B.front >= 1) oshikura();
    }
    if (B.phase === 'van' && B.front <= 0) kuzure();
    F.marching = press || B.rush.on;
    F.front += (clamp(B.front, 0, 1) - F.front) * Math.min(1, dt * 6);
    if (B.phase === 'van') F.nightT = Math.min(0.8, B.stars / Tune.nightStars);
    else if (B.phase === 'duel') F.nightT = Math.max(F.nightT, Math.min(0.85, B.stars / Tune.nightStars));
    h.stars = Math.min(B.stars, landed);
    h.front = F.front; h.timed = press; h.gauge = B.gauge;
    h.rushLeft = B.rush.on ? clamp(B.rush.left / Tune.rushMs, 0, 1) : 0;
    h.rushHold = B.rush.on && !!c && !c.done && !c.timed;      // 重い問題の間は時計が止まっている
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
  G.touch = function () { lastInput = performance.now(); };
  // KG.Platform が止まった（自分で止めた・画面が隠れた・縦向き）
  G.onPause = function (reason) {
    pausedAt = performance.now();
    ui.freeze(true);
    try { KG.Store.saveSoon(profile); } catch (e) { /* 保存できなくても続行 */ }
    if (reason !== 'zuba' && G.scene === 'play') G.pause();      // 戻ってきたら「つづける」を押してから
    log('pause', { reason: reason });
  };
  G.onResume = function (reason) {
    var now = performance.now(), d = pausedAt ? now - pausedAt : 0, i;
    pausedAt = 0;
    if (cur) { cur.shownAt += d; cur.lastAt += d; cur.noTime = true; if (cur.firstKeyAt != null) cur.firstKeyAt += d; if (cur.revealedAt) cur.revealedAt += d; }   // この問題の時間は記録に使わない
    if (B) { B.phaseAt += d; B.t0 += d; B.rallyUntil += d; if (B.rush.startAt) B.rush.startAt += d; }
    for (i = 0; i < timers.length; i++) timers[i].at += d;
    lastInput = now;
    ui.freeze(false);
    log('resume', { reason: reason });
    if (pendingPresent && G.scene === 'play') { pendingPresent = false; present(); }
  };

  // ------------------------------------------------------------ 結果
  function median(a) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function showResult() {
    var b = B, med = median(b.times), prevBest = save.bestStars || 0, first = save.battles === 0;
    var isBest = !first && b.stars > prevBest;
    try { KG.Learn.endSession(learn, Date.now()); } catch (e) { console.warn('endSession', e); }
    var entry = { game: 'zuba', n: b.n, ok: b.ok, avgMs: med == null ? 0 : Math.round(med), score: b.stars, rush: b.rush.count,
      ikioi: b.maxIkioi, sec: Math.round((performance.now() - b.t0) / 1000) };
    function apply(pr) {
      var s = KG.Store.game(pr, 'zuba', { battles: 0, bestStars: 0, bestRush: 0, maxIkioi: 0, totalStars: 0, fracOk: 0 });
      s.battles++;
      s.bestStars = Math.max(s.bestStars || 0, b.stars);
      s.bestRush = Math.max(s.bestRush || 0, b.rush.count);
      s.maxIkioi = Math.max(s.maxIkioi || 0, b.maxIkioi);
      s.pace = Math.round(b.pace * 100) / 100;     // 次の合戦の群れの速さを、この子のペースから始める
      s.totalStars = (s.totalStars || 0) + b.stars;
      KG.Store.logSession(pr, entry);
      return s;
    }
    try {
      save = apply(profile);
      if (!KG.Store.save(profile) && KG.Store.lastError && KG.Store.lastError.message === 'stale') {
        // ほかのタブが同じ人のデータを書きかえていた：読み直して、結果だけ足して保存する（ARCHITECTURE 11.3）
        var fresh = KG.Store.load(profile.id, { fresh: true });
        if (fresh) { profile = fresh; learn = fresh.learn; save = apply(fresh); KG.Store.save(fresh); }
      }
    } catch (e) { console.warn('保存に失敗', e); }
    // のびた所（同じスキルどうしの比較だけ）：いちばん縮んだもの1つ
    var grow = null;
    b.grown.forEach(function (x) { if (!grow || x.a - x.b > grow.a - grow.b) grow = x; });
    if (grow) { var sk = KG.Learn.skill ? KG.Learn.skill(grow.skill) : null; grow.name = sk ? sk.short : ''; }
    G.hud.show = false;
    G.hud.stars = b.stars;
    setScene('result');
    KG.Platform.tapGuard(400);   // テンキーのあった場所に「もう1回」が出る。押しまちがい防止
    ui.showResult({
      stars: b.stars, best: isBest, first: first, toBest: !first && !isBest ? prevBest - b.stars + 1 : 0,
      med: med, n: b.n, ok: b.ok, rush: b.rush.count, rushBest: !!b.rush.best, grow: grow,
    });
    log('result', { n: b.n, ok: b.ok, miss: b.miss, stars: b.stars, avgMs: entry.avgMs, rush: b.rush.count, sec: entry.sec, best: isBest });
  }

  // ------------------------------------------------------------ テスト用のフック（ARCHITECTURE 7）
  G.state = function () {
    var c = cur && !cur.done ? cur : null, now = performance.now();
    return {
      scene: G.scene,
      player: profile ? profile.id : null,
      problem: c ? {
        key: c.p.key, text: c.p.text, keys: c.p.answer.keys.slice(), tier: c.p.tier, review: !!c.p.review, skill: c.p.skill,
        revealed: c.revealed, shownAt: c.shownAt, timed: c.timed,
      } : null,
      typed: c ? c.judge.count : 0,
      accepting: !!c && G.scene === 'play' && !KG.Platform.paused && now >= c.judge.ignoreUntil,
      stats: B ? { n: B.n, ok: B.ok, miss: B.miss, combo: B.streak, score: B.stars, stars: B.stars, ikioi: B.ikioi, front: Math.round(B.front * 100) / 100,
        phase: B.phase, rush: B.rush.on } : { n: 0, ok: 0, miss: 0, combo: 0, score: 0, stars: 0, ikioi: 0, front: 0, phase: '', rush: false },
    };
  };

  // 開発用（性能の計測など）。ボットは使わない
  G.debug = {
    battle: function () { return B; },
    cur: function () { return cur; },
    counts: function () { return { mobs: F.alive, fliers: F.fliers.length, parts: Fx.pn, stars: Fx.stars.length, sky: F.sky.stars.length }; },
    strike: function (rank, shape, n) {
      var fake = { p: { parts: [{ t: 'op', v: shape || '+' }] }, par: { T: 3000 } };
      return Strike.normal(fake, rank, n || { S: 42, A: 24, B: 14 }[rank] || 14, 1800, 3, performance.now());
    },
    front: function (v) { if (B) B.front = v; F.front = v; },
    // 幕をとばす（次の問題から）。'duel' | 'rush' | 'gen' | 'todome'
    skip: function (to) {
      var now = performance.now();
      if (!B || B.phase === 'fin') return;
      if (to === 'duel') enterDuel(now);
      else if (to === 'rush') { F.arena = false; B.gauge = 1; B.phase = 'rush'; }
      else if (to === 'gen' || to === 'todome') { enterGen(now); if (to === 'todome') B.gen.step = B.gen.combo + 1; }
    },
    force: function (p) { if (p) { if (!p.tier) p.tier = 'core'; forced.push(p); } return forced.length; },
  };
})();
