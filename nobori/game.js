/*
 * ほしのぼり — ゲームのロジック：場面・1問を出す・キー入力と判定・正解/まちがい・いきおい・飛び方。
 * 毎フレームの進行と1プレイの終わりは frame.js、はらはら（ずり落ちる・ぎりぎり・よける・むかしの自分）は thrill.js、プレイをまたぐ記録は meta.js、
 * 出題の順番は flow.js、道すじは ways.js、描画は render.js / hud.js、DOM は ui.js、音は sfx.js、助けの段（考え方 → 1けた → 答え）は shared/help.js。
 *
 * 時刻は2種類を使い分ける：
 *   now（performance.now()）… 考えた時間・テスト用フック・KG.Judge。一時停止したぶんは onResume でずらす
 *   S.gt（進んだ dt の合計 ms）… 飛び方・足場。一時停止中は進まない
 *
 * 二本立て：高度＝BASE_M × par().w（絶対基準）× いきおいの倍率 × 速さ ＋ 打ち上げ（はじめの6問。だれでも同じ数）。いきおいの粒＝速さランク × par().T（本人基準）。
 * 画面の言葉は report の word だけで決める（rank は一撃の強さだけに使う）。秒は showSec のときだけ出す。
 * 時計は、星に乗って考える問題（item.star ＝ 重い問題・じっくりの1問・とっくん）と、助けの文を読んでいる間は止まる。解き終わるまで動かない。
 *
 * 画面の高さは2つある：
 *   S.alt / S.camAlt … 高度の数字（m。記録に残る）。空の色や景色は S.camSky（ふだんは camAlt と同じ。とっくんでは 問題の進みで決める）
 *   S.step / S.camPx … 足場のはしご（何段目か）と、カメラの位置（1024×768 基準の px）。正解1問で必ず大きく動く（stepsOf）
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var T, L, tx, Sfx, Fx, UI, P, M, Th;
  var I = {};                    // frame.js・thrill.js と分け合う中身（NB.Game._）

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function median(a) {
    if (!a.length) return null;
    var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }

  var S = {
    scene: 'title',
    profile: null, save: null, flow: null,
    mode: 'fly',                 // 'fly'（ふつうの1プレイ）| 'toku'（とっくん。時計なし・15問）
    toku: null,                  // とっくんの組 { id, skills }
    gt: 0,                       // ゲーム内の時刻（ms）
    item: null, judge: null,
    shownAt: 0, shownGt: 0, firstKeyAt: null, lastKeyAt: 0, idleFrom: 0, inputGt: 0,
    pausedInProblem: false, gearCut: false, poked: false,
    guardUntil: 0,               // これより前（now）は入力を受けない
    guardMax: 0,                 // たたき続けている間 guardUntil を延ばしてよい上限
    padOff: false,               // 受け付けない間は、テンキーそのものを止める（沈まない・光らない。「まだ」が見て分かる）
    doneKey: '', doneAt: -1e9,   // さいごに答えを打ち終えたキーと時刻（指のはね返りを、次の問題のミスにしない）
    midKey: '', midAt: -1e9,     // さいごに受け取ったキーと時刻（答えの途中のキーの2度押し）
    lastNow: 0,                  // 前のフレームの時刻（時計は、頭打ちなしの実時間で進める）
    clockMs: 0, phase: 'main', clockStopped: false, stopWhy: '', helpStop: 0,      // stopWhy：'star' | 'help' | ''、helpStop：この問題で、助けの文のために止めた時間
    gear: 1, grains: 0, fuel: 0, feverAlt: 0, landGt: 0, sinkMs: 0,
    combo: 0, comboWas: 0,       // きれいに答えた連続（続けて遊べば、回をまたいで続く）。comboWas：指すべりを自分ですぐ直したときに もどす値
    solvedBefore: null,          // この回の前に、1回でも きれいに解けたことのある計算（「はじめて とけた」を言うため）
    looseLeft: 0,                // はじめて遊ぶ子の「目安がゆるい」間の残りの問題数（S を A として数える）
    alt: 0, camAlt: 0, skyAlt: 0, camSky: 0, camK: 6.5, diving: false,
    step: 0, camPx: 0, pxK: 5, passK: 0, lastK: 0, scrollPx: 0,      // はしご：いまの段・カメラ・通りすぎた段（絵の「チリン」）・1つ前にいた段
    lifts: 0,                    // 打ち上げを もらった数（自分で解いた問題の数。6 まで）
    slip: { m: 0, k: 0, n: 0, gt: -1e9 },      // ずり落ちた分（この問題で。自分で答えれば もどる）と、その時刻
    chainSum: 0, chainClean: true, chainLen: 0,
    over: null,                  // { n, total, left }（延長フライト）
    final: null,                 // { gt, why }（さいごの1問。答えた瞬間が ラストジャンプ）
    lastM: 0,                    // ラストジャンプの高さ（m。つきまでの たびに足す）
    ending: 0, endingMs: 1250,   // ラストジャンプの残りと、その長さ（ms）
    slow: 1,                     // 演出の時間の進み方（ラストジャンプのスローモーション）
    stats: null, nao: null,      // nao：まちがえた問題の控え（KG.Naoshi.collect。結果の「なおし」が使う）
    series: [], ghost: null, ghostAlt: 0, ghostAhead: false,
    passN: 0, overBehind: false, overPass: false,
    nextGhost: null,             // 次の回の相手（結果・待機の間に決めておく）
    way: null, nextWay: '',      // いま飛んでいる道（NB.Ways.get）と、つぎの道の id
    zones: null, zoneIdx: 0,     // この回の段の境目 { ref, fixed, blend, list, sky }
    skyIdx: 0,                   // 空の絵の番号（zones.sky の中）
    pillarTop: 0,                // よこの柱の てっぺん（はしごの px。まだなら 0 ＝ ずっと続く）
    run: 1,                      // 何回目のプレイか（はじめての子に見せる部品・言うことばを しぼるのに使う）
    look: 0,                     // 通算の回数（星座の形などを、回ごとに変える）
    con: null,                   // この回の星座さがし（stars.js）
    starWait: false,             // 星座は つなぎ終わったが、大きな見せ場と重なったので、大きく見せるのを次の正解まで待っている
    dash: null,                  // いまの流星の組 { n, lit, miss }
    metN: 0,                     // そのうち、1回に会える数に数えるもの（景色のものは数えない）
    met: [],                     // この回に はじめて会った なかま（図鑑）の id
    hz: null,                    // いま横から来ている よけるもの（thrill.js）
    charge: 0,                   // 重い問題を考えている間に たまった星の数
    plats: [],                   // 特別な足場 { k（段）, type:'spring'|'star'|'', dip, pop, leftGt }（ふつうの足場は、はしごとして render.js が描く）
    ch: { y: 0, mode: 'stand', t0: 0, y0: 0, yA: 0, H: 0.2, apexMs: 500, landMs: 1000, hover: false, sy: 1, sv: 0, crouch: 0, rot: 0, spin: 0, vy: 0, big: 0,
      x: 0, x0: 0, xT: 0, kickGt: -1e9, kickAmp: 0, onStar: false, starIn: false },
    drift: 0, driftV: 0,         // 飛んでいる間、遠くの雲が流れつづける量（px）
    cruise: 0, windX: 0,         // 星にのって横へすべっている度合い（0〜1）と、雲が横へ流れた量（px）
    sink: 0,                     // 雲に着地して待っている間、どこまで沈んだか（0〜1）
    result: null,
    events: [],
  };

  function newStats() {
    return { n: 0, ok: 0, miss: 0, own: 0, copy: 0, air: 0, gear5Ms: 0, gear3At: null, gear5At: null, maxGear: 1, fevers: 0, times: [], grew: null,
      steps: 0, springs: 0, wallStart: 0, stoppedMs: 0, helpMs: 0, polished: 0, clouded: 0, cleared: 0, dodges: 0, slips: 0, closes: 0, topCombo: 0,
      skills: {}, clearedText: '', clearedP: null, firsts: [], agains: [],      // skills：きれいに解いた数（計算の種類ごと）、cleared*：こくふくした式（さいごの1つ）、firsts：はじめて解けた計算・agains：前にまちがえて 今度は1回で解けた式 [{ p, w, … }]（結果の見出し。news.js）
      S: 0, fast: {}, ups: [], bolts: [], asks: {}, words: {} };      // asks：解いた数（まちがえた問題も）、S：rank S の数、fast：計算ごとの この回いちばん速かった1問、ups：★が上がった計算、words：ほめ言葉の数
  }

  function ev(type, extra) {
    var e = extra || {};
    e.t = performance.now();
    e.type = type;
    S.events.push(e);
    if (S.events.length > 2000) S.events.splice(0, 300);
  }
  function helpLevel() { return UI.help ? UI.help.level : 0; }

  // ------------------------------------------------------------------ 場面

  function setScene(name) {
    if (S.scene === name) return;
    S.scene = name;
    UI.setScene(name);
    ev('scene', { scene: name });
  }

  // 1問を出す。mode = 'slide'（前の答えが先頭にすべり込む）| 'swap'（式がくるっと入れ替わる）| 'first'
  function present(item, mode, now) {
    S.flow.refresh(item);
    S.item = item;
    S.judge = KG.Judge.create(item.p, { keep: true, tail: 700 });
    S.shownAt = now;
    S.firstKeyAt = null;
    S.lastKeyAt = 0;
    S.idleFrom = S.gt;
    S.inputGt = S.gt;
    S.shownGt = S.gt;
    S.pausedInProblem = false;
    S.gearCut = false;
    S.helpStop = 0;
    S.charge = 0;
    S.slip.m = 0; S.slip.k = 0; S.slip.n = 0;
    S.clockStopped = item.star;
    S.stopWhy = item.star ? 'star' : '';
    Sfx.hush(item.star && S.mode !== 'toku', !!item.p.review);
    UI.showProblem(item, mode);
    startHelp(now);
    if (S.scene === 'play') {
      if (item.ahead) UI.banner(tx.ahead(L.skill(item.p.skill).short), 'ahead');       // 3年生の先取りに、はじめて会った
      Th.onProblem(item);
    }
    ev('problem', { key: item.p.key, text: item.p.text, tier: item.p.tier, skill: item.p.skill, kind: item.kind, timed: item.timed, star: item.star, linked: item.linked, heavy: !!item.par.heavy, T: Math.round(item.par.T), w: item.par.w });
  }
  // 助けの段：待機・結果に出ている1問目では、時間の助けもボタンも出さない（まだ始まっていない。まちがえたときの考え方だけ）
  function startHelp(now) {
    if (!UI.help) return;
    var on = S.scene === 'play';
    UI.help.opts({ auto: on, button: on });
    UI.help.start(S.item.p, S.judge, S.item.par, now, { note: UI.fracNote ? UI.fracNote(S.item.p) : null });
  }
  // 段が上がった（shared/help.js から）。絵と式の文は KG.Help が出すので、ここは音と、答えを見せたあとの待ち時間だけ
  function onHelp(level) {
    if (NB.Drill && NB.Drill.active()) { NB.Drill.onHelp(level); return; }
    if (level >= 3) { Sfx.reveal(); if (S.final) S.inputGt = S.gt; } else Sfx.assist();
  }

  function dxOf(k) {
    // 足場は左右に互いちがい（1024×768 基準の px。まん中から見て、空の広いほうへ少し寄せる）。k ＝ 段の番号
    var x = Math.sin(k * 127.1 + 311.7) * 43758.5453, r = x - Math.floor(x);
    return k <= 0 ? 0 : (k % 2 ? -1 : 1) * (26 + 46 * r) - 16;
  }

  function placeStart() {
    // 待機・結果の画面：足場の上に立って待つ
    var c = S.ch;
    c.mode = 'stand'; c.y = 0; c.hover = false; c.onStar = false; c.starIn = false;
    c.x = c.x0 = c.xT = dxOf(S.step); c.kickAmp = 0;
    S.plats.length = 0;
    S.lastK = S.step;
  }

  function resetRun() {
    S.clockMs = 0; S.phase = 'main'; S.clockStopped = false; S.stopWhy = '';
    S.gear = 1; S.grains = 0; S.fuel = 0;
    S.alt = 0; S.camAlt = 0; S.skyAlt = 0; S.camSky = 0; S.camK = 6.5; S.diving = false;
    S.step = 0; S.camPx = 0; S.pxK = T.CAM_K; S.passK = 0; S.lastK = 0; S.lifts = 0; S.pillarTop = 0;
    S.slip = { m: 0, k: 0, n: 0, gt: -1e9 };
    S.chainSum = 0; S.chainClean = true; S.chainLen = 0;
    S.over = null; S.final = null; S.lastM = 0; S.ending = 0; S.slow = 1;
    S.dash = null; S.hz = null; S.charge = 0;
    S.starWait = false;
    S.met = []; S.metN = 0; S.metAt = 0;
    S.stats = newStats();
    S.nao = KG.Naoshi ? KG.Naoshi.collect() : null;
    S.series = [0];
    S.ghostAlt = 0; S.ghostAhead = false; S.passN = 0; S.overBehind = false; S.overPass = false;
    S.zoneIdx = 0; S.skyIdx = 0;
    S.drift = 0; S.cruise = 0; S.sink = 0; S.sinkMs = 0;
    UI.setGear(1); UI.setOver(false); UI.setFinal(false); UI.setSpurt(false);
    Fx.clear();
    placeStart();
  }

  // 選んでいる「とっくん」の組（おまかせなら null）
  function tokuNow() { return NB.Toku ? NB.Toku.current(S.save, S.profile.grade, Date.now()) : null; }
  function tell(what) { return S.run >= (T.TELL_FROM[what] || 1); }
  function shows(what) { return S.run >= (T.SHOW_FROM[what] || 1); }

  // 次の1プレイの用意（待機・結果の画面で）：学習のセッションを始め、出題を組み、相手と道を決めて、1問目を出す
  function prepare(now) {
    var learn = S.profile.learn, wall = Date.now(), done = 0, looseN = learn.grade >= 5 ? T.LOOSE_N.g5 : T.LOOSE_N.g2;
    L.startSession(learn, wall);
    S.sessionOpen = true;
    S.nextToku = tokuNow();
    S.flow = NB.Flow.create({ L: L, learn: learn, tune: T, rng: S.rng, toku: S.nextToku, now: function () { return Date.now(); } });
    S.nextGhost = S.nextToku ? null : M.opponent(S.save, wall);
    S.nextWay = NB.Ways ? NB.Ways.next(S.save, S.profile.grade, wall) : 'machi';
    if (S.wayForced) S.nextWay = S.wayForced;
    UI.setWay(S.nextWay);
    try { var sm = L.summary(learn, wall); done = sm.totals.n || 0; S.solvedBefore = {}; sm.skills.forEach(function (k) { if (k.n > 0 && (!k.recent || k.recent.ok > 0 || k.n > 20)) S.solvedBefore[k.id] = 1; }); } catch (e) { done = looseN; S.solvedBefore = null; }
    S.looseLeft = Math.max(0, looseN - done);
    present(S.flow.begin(), 'first', now);
    if (NB.Hub) NB.Hub.refresh();
  }

  // この回の道・相手・段の境目を入れる
  function armRun() {
    S.mode = S.nextToku ? 'toku' : 'fly';
    S.toku = S.nextToku || null;
    S.ghost = S.nextGhost;
    S.way = NB.Ways ? NB.Ways.get(S.nextWay) : null;
    S.zones = M.zones(S.save, S.profile.grade, S.way);
    S.look = S.save.flights || 0;
    S.run = S.look + 1;
    S.con = NB.Stars && shows('con') && S.mode === 'fly' ? NB.Stars.arm(S.save, S.profile.grade, Date.now()) : null;
    UI.setRun({ ghost: S.ghost, zones: S.zones, save: S.save });
  }

  // タイトルの「スタート」→ 待機（1問目が出ている）
  function toReady(now) {
    resetRun();
    setScene('ready');
    prepare(now);
    armRun();
    // ボタンを2度たたいた指が、下のテンキー（7・8・0 の所）に当たって、いきなりミスにならないように
    S.guardUntil = now + T.START_GUARD_MS;
    S.guardMax = now + T.START_GUARD_MAX_MS;
    Sfx.startBgm(1);
    Sfx.calm();
  }

  // 1問目の最初の1文字で、その回が始まる（時計が動き出す）
  function startPlay(now) {
    if (S.scene === 'result') {
      var keep = S.item, from = S.camSky, px = S.camPx;
      resetRun();
      S.item = keep;
      // 空は高い所から 地上まで一気に下りる（入力は止めない）
      if (from > 5) { S.camAlt = S.camSky = from; S.camPx = Math.min(px, 12 * T.STEP_PX); S.camK = S.pxK = T.DIVE_K; S.diving = true; }
      UI.hideResult();
    }
    armRun();
    S.clockStopped = S.item.star; S.stopWhy = S.item.star ? 'star' : '';
    S.stats.wallStart = now;
    setScene('play');
    if (UI.help) UI.help.opts({ auto: true, button: true });
    Sfx.startBgm(1);
    Sfx.way(S.way ? S.way.bgm : null);
    ev('launch', { ghost: S.ghost ? S.ghost.kind : null, ref: S.zones.ref, refFixed: S.zones.fixed, way: S.way ? S.way.id : '', mode: S.mode, toku: S.toku ? S.toku.id : null });
  }

  // ------------------------------------------------------------------ いきおい（1〜4）と 流れ星モード（5）

  function setGear(g, why) {
    g = clamp(g, 1, T.GEAR_MAX);
    if (g === S.gear) return;
    var up = g > S.gear, was = S.gear;
    S.gear = g;
    UI.setGear(g);
    if (was >= T.GEAR_MAX) endFever(why);
    if (up) {
      S.stats.maxGear = Math.max(S.stats.maxGear, g);
      if (g >= 3 && S.stats.gear3At == null) S.stats.gear3At = S.clockMs + S.stats.stoppedMs;
      if (g >= 5 && S.stats.gear5At == null) S.stats.gear5At = S.clockMs + S.stats.stoppedMs;
      if (g >= T.GEAR_MAX) { S.fuel = T.FEVER_MS; S.feverAlt = S.alt; S.stats.fevers++; ev('fever', { n: S.stats.fevers }); }
      Sfx.gearUp(g);
      Fx.wave(g >= 5 ? '255,236,150' : '255,255,255');
      UI.gearUp(g, g >= T.GEAR_MAX ? tx.gearMax : '');
    } else if (why === 'burn') {
      Sfx.feverEnd();
    } else {
      Sfx.gearDown(g);
    }
    ev('gear', { gear: g, up: up, why: why || '' });
  }

  // 流れ星モードが終わった（切れた・まちがえた・回の終わり）。その間にのぼった高さを知らせる
  function endFever(why) {
    var gain = Math.round(S.alt - S.feverAlt);
    S.fuel = 0;
    ev('feverend', { why: why || '', gain: gain });
    if (why === 'burn' && gain > 0 && tell('feverend')) UI.banner(tx.feverEnd(gain), 'feverend');
  }
  function burn(ms) {
    if (S.gear < T.GEAR_MAX) return;
    S.fuel -= ms;
    if (S.fuel <= 0) { S.grains = T.GEAR_NEED[T.GEAR_MAX - 1] * T.FEVER_BACK; setGear(T.GEAR_MAX - 1, 'burn'); }
  }

  function addGrains(n) {
    if (S.gear >= T.GEAR_MAX) return;
    S.grains += n;
    var need = T.GEAR_NEED[S.gear];
    while (S.gear < T.GEAR_MAX && S.grains >= need) {
      S.grains -= need;
      setGear(S.gear + 1, 'grains');
      need = T.GEAR_NEED[S.gear];
    }
    if (S.gear >= T.GEAR_MAX) S.grains = 0;
  }

  // ------------------------------------------------------------------ 飛ぶ

  // 高さ m のぶん、足場を何段とばすか（m が大きいほど多い）。打ち上げは決まった段数
  function stepsOf(m, lift) { return Math.max(lift > 0 ? T.LIFT_STEPS[S.lifts - 1] || 0 : 0, clamp(Math.round(1.2 + Math.sqrt(Math.max(0, m)) * T.STEP_K), T.STEP_LIM[0], T.STEP_LIM[1])); }

  // 次の問題の重さで飛び方を決める：timed なら目安の時間で着地する弧、重い問題なら星が受けとめる、ほかはただよう
  function launch(next, o) {
    var c = S.ch, top = !!S.zones && S.scene === 'play' && S.zoneIdx >= 5, big = o.big ? 1.18 : 1;
    c.t0 = S.gt;
    c.y0 = c.y;
    c.H = T.AIR_BY_GEAR[S.gear] * (o.lift ? 1.5 : big) * (o.weak ? 0.6 : 1);
    // ふみきりで一気に上がるのは半分まで。残りは「考えている間」に上がりつづける（止まって見せない）
    c.yA = Math.min(Math.max(c.y0 + 0.4 * c.H, 0.5 * c.H), 1.08 * c.H);
    c.hover = false;
    c.onStar = false;
    // 終わりのラストジャンプ：スローモーション（LAST_JUMP_MS × 0.38 ＝ 475ms ぶん）の間に頂点をすぎ、結果のカードが出るころに すっと下りる
    if (!next) { c.landMs = 690; c.apexMs = 420; c.H = T.LAST_JUMP_AIR; c.yA = Math.max(c.y0 + 0.4 * c.H, 0.6 * c.H); }
    else if (next.star) {
      // 重い問題：下りて着地するのではなく、星のほうが足もとへ飛んできて受けとめる。そのまま星にのって横へすべりながら考える
      c.hover = true; c.onStar = true; c.starIn = false; c.landMs = Infinity; c.apexMs = 600;
    } else if (next.timed) {
      c.landMs = Math.max(T.LAND_MIN_MS, next.par.T * T.LAND_AT);
      if (top) { c.landMs *= T.MOON_FLOAT; c.H *= T.MOON_AIR; }      // ゴールの星の近く：ふわりと高く、長く飛ぶ（絵だけ）
      c.apexMs = c.landMs * T.APEX_AT;
    } else { c.hover = true; c.landMs = Infinity; c.apexMs = 900; }
    c.mode = 'fly';
    c.sy = 0.64;                    // つぶれてから、のびる
    c.sv = o.big || o.lift ? 15 : 11.5;
    c.kickGt = S.gt;
    c.kickAmp = T.KICK_BY_GEAR[S.gear] * (o.lift ? 2.3 : o.big ? 1.5 : o.weak ? 0.5 : 1);
    c.x0 = c.x;
    c.xT = !next ? 0 : dxOf(S.step);
    c.big = o.big || o.lift ? 1 : 0;
    c.spin = o.air || o.big || o.lift ? 1 : 0.5;
    S.sink = 0; S.sinkMs = 0;
    var was = S.plats[S.plats.length - 1];
    if (was) was.leftGt = S.gt;
    S.plats.push({ k: S.step, type: !next ? '' : next.star ? 'star' : next.last ? 'spring' : '', dip: 0, pop: 0, cloudy: !!next && next.star && !!next.p.review });
    if (S.plats.length > 4) S.plats.shift();
  }

  // 空中では、いつも小さくゆれている（頂点のあたりで絵が止まらないように）
  function floatBob(t) { return Math.sin(t / 760 * Math.PI * 2) * 0.007 * Math.min(1, t / 400); }
  function flightY(c, t) {
    var tA = 170, u;
    if (t < tA) { u = 1 - t / tA; return c.y0 + (c.yA - c.y0) * (1 - u * u * u); }
    if (c.hover || t < c.apexMs) {
      u = clamp((t - tA) / (c.apexMs - tA), 0, 1);
      var y = c.yA + (c.H - c.yA) * (1 - (1 - u) * (1 - u));
      if (c.hover && t > c.apexMs) y += Math.sin((t - c.apexMs) / T.HOVER_BOB_MS * Math.PI * 2) * 0.014;
      if (c.onStar) y += 0.06 * (1 - Math.exp(-t / 9000));          // 考えている間も、星は じりじり のぼる
      return y + floatBob(t - tA);
    }
    u = (t - c.apexMs) / (c.landMs - c.apexMs);
    if (u >= 1) return 0;
    return c.H * (1 - u * u) + floatBob(t - tA) * (1 - u);
  }

  function land() {
    var c = S.ch, top = S.plats[S.plats.length - 1];
    c.mode = 'stand';
    c.y = 0;
    c.sy = 0.74; c.sv = 3.5;
    if (top) top.dip = 1;
    S.landGt = S.gt;
    S.bumpGt = S.gt;               // 画面が下へ少し押されて 150ms で戻る（描くのは render.js）
    S.sinkMs = 0;
    Sfx.land({ note: S.landNote });
    UI.landed(top ? top.type : '');
    ev('land', {});
  }

  // 延長フライトの1問の持ち時間（ms）：その式の重さ（par.std。その子の記録で動かない）から。1問ごとに短くなる
  function graceFor(it, n) { return clamp(it.par.std * T.OVER_K * Math.pow(T.OVER_SHRINK, n), T.OVER_MIN_MS, T.OVER_CAP_MS); }

  // ------------------------------------------------------------------ 正解

  function correct(now) {
    var it = S.item, p = it.p, j = S.judge, st = S.stats, par = it.par, lv = helpLevel(), ms = now - S.shownAt;
    var first = st.n === 0, fin = !!S.final;               // fin：さいごの1問（高度は動かさず、ラストジャンプになる）
    var rep = L.report(S.profile.learn, p, {
      ms: ms, firstKeyMs: S.firstKeyAt != null ? S.firstKeyAt - S.shownAt : ms,
      misses: j.misses, help: lv, quickFix: j.quickFix, noTime: first || S.pausedInProblem, wrong: j.wrong, now: Date.now(),
    }) || {};
    var rank = rep.rank || null, word = rep.word || (lv >= 3 ? 'copy' : 'ok');
    var clean = j.misses === 0 && lv < 2, own = lv < 3, slipOk = j.misses > 0 && j.quickFix && lv < 2;      // own：自分で打ち終えた（写していない）、slipOk：指すべりを すぐ自分で直した
    var inAir = S.ch.mode === 'fly' && !S.ch.onStar, close = Th.close();
    // はじめて遊ぶ子の、目安がゆるい間：高さと粒は S を A として数える
    var loose = S.looseLeft > 0;
    if (loose) S.looseLeft--;
    var scoreRank = loose && rank === 'S' ? 'A' : rank;
    if (S.nao) S.nao.done(p, { misses: j.misses, help: lv, slip: j.quickFix });

    // ---- いきおい（粒 = 速さ × 問題の重さ。重さは本人基準 = par.T）
    var wT = clamp(par.T / T.WEIGHT_BASE_MS, T.WEIGHT_MIN, T.WEIGHT_MAX), rate, speed, fuel = 0;
    if (lv >= 3) { rate = 0; speed = T.SPEED_HELP[3]; }
    else if (lv > 0) { rate = T.GRAIN_AFTER_MISS; speed = T.SPEED_HELP[lv]; }
    else if (j.misses > 0 && !j.quickFix) { rate = T.GRAIN_AFTER_MISS; speed = T.SPEED_AFTER_MISS; }
    else if (it.light) { rate = T.GRAIN_LIGHT; speed = T.SPEED_NORANK; fuel = T.FEVER_ADD_LIGHT; }
    else if (scoreRank) { rate = T.GRAIN[scoreRank]; speed = T.SPEED[scoreRank]; fuel = T.FEVER_ADD[scoreRank]; }
    else { rate = T.GRAIN_NORANK; speed = T.SPEED_NORANK; fuel = T.FEVER_ADD.A; }
    var gearBefore = S.gear, dodged = Th.solved(own && !fin);
    var gained = rate * wT * (S.phase !== 'main' ? T.SPURT_GRAIN : 1) + (dodged ? T.GRAIN_DODGE : 0);
    if (it.kind === 'launch' && own && S.gear < T.LAUNCH_GUARD_GEAR) gained = Math.max(gained, clean || slipOk ? T.LAUNCH_GRAIN_MIN : T.LAUNCH_GRAIN_MIN_MISS);
    if (S.gear >= T.GEAR_MAX) { S.fuel = Math.min(T.FEVER_MS, S.fuel + fuel * wT); gained = 0; if (S.mode === 'toku') burn(T.FEVER_TOKU_MS); }
    else addGrains(gained);

    // ---- 高さ（m）
    var m = T.BASE_M * par.w * T.GEAR_MULT[S.gear] * speed;
    if (S.phase !== 'main') m *= S.over ? T.OVER_MULT : T.SPURT_MULT;
    if (it.star) m *= T.STEP_MULT;
    var chained = it.kind === 'chain';
    if (chained) {
      if (it.pos === 0) { S.chainSum = 0; S.chainClean = true; S.chainLen = 0; }
      S.chainSum += m;
      S.chainLen++;
      if (!clean) S.chainClean = false;
    } else S.chainLen = 0;
    var spring = chained && it.last && own && !fin && S.chainSum > 0;
    var bonus = spring ? S.chainSum * (S.chainClean ? T.SPRING_BONUS_CLEAN : T.SPRING_BONUS) : 0;
    var back = own ? S.slip.m : 0, lift = 0;               // back：ずり落ちた分が もどる
    if (own && !fin && S.lifts < T.LIFT.length) lift = T.LIFT[S.lifts++];
    if (fin) m = 0;                                        // さいごの1問の高さは、記録の高度でなく「つきまでの たび」に足す（LAST_JUMP_RATE）
    var gain = m + bonus + lift;
    S.alt += gain + back;
    var hop = fin ? 4 : own ? stepsOf(gain, lift) + S.slip.k : 1;
    S.lastK = S.step;
    S.step += hop;

    // ---- 記録
    st.n++;
    if (own) st.own++; else st.copy++;
    st.words[word] = (st.words[word] || 0) + 1;
    if (clean) { st.ok++; S.combo++; } else if (slipOk) { S.combo = S.comboWas + 1; }
    st.topCombo = Math.max(st.topCombo, S.combo);
    if (clean && !first && !S.pausedInProblem && !it.light) st.times.push(ms);
    if (!it.light) st.asks[p.skill] = (st.asks[p.skill] || 0) + 1;
    if (clean && !it.light) st.skills[p.skill] = (st.skills[p.skill] || 0) + 1;
    if (clean && lv === 0 && !it.light && !first && !S.pausedInProblem) st.fast[p.skill] = Math.min(st.fast[p.skill] || Infinity, ms);
    if (rank === 'S') st.S++;
    (rep.skillUp || []).forEach(function (u) { st.ups.push(u); });
    (rep.boltUp || []).forEach(function (u) { st.bolts.push(u); });
    if (inAir) st.air++;
    if (it.star) st.steps++;
    if (spring) st.springs++;
    var gainMs = rep.parBefore && rep.parAfter ? rep.parBefore - rep.parAfter : 0;
    var grewOk = rep.parBefore < T.GREW_FAST_MS ? gainMs >= rep.parBefore * T.GREW_FAST_RATE : gainMs >= T.GREW_MIN_MS && gainMs >= rep.parBefore * T.GREW_MIN_RATE;
    if (gainMs > 0 && grewOk && !loose && (!st.grew || gainMs > st.grew.before - st.grew.after)) st.grew = { skill: p.skill, before: rep.parBefore, after: rep.parAfter };
    // 復習：きれいに答えると みがかれる（こくふくで cleared）。大きな合図は、こくふくだけ
    var toSky = clean && !!p.review && !!rep.review && !!rep.review.cleared;
    if (p.review && clean) st.polished++;
    if (toSky) { st.cleared++; st.clearedText = p.review.of || p.text; st.clearedP = p.review.of && p.review.of !== p.text ? null : p; }
    if (word === 'again') st.agains.push({ p: p, w: par.w });
    if (clean && S.solvedBefore && !S.solvedBefore[p.skill]) { S.solvedBefore[p.skill] = 1; var sk = L.skill(p.skill); st.firsts.push({ skill: p.skill, name: sk ? sk.short || sk.name : '', p: p, w: par.w }); }
    if (p.review && clean) { var sp0 = S.plats[S.plats.length - 1]; if (sp0 && sp0.cloudy) sp0.polishGt = S.gt; ev('polish', { key: p.key, box: rep.review ? rep.review.box : null, cleared: toSky }); }
    if (rep.addedToReview === 'days') st.clouded++;
    var sky = S.con ? NB.Stars.add(S.con, rank, clean && own, j.quickFix) : null;
    if (it.dash && shows('dash')) { if (!S.dash) S.dash = { n: it.dash.n, lit: 0, miss: 0 }; if (clean) S.dash.lit++; else S.dash.miss++; }
    if (st.n % 6 === 0) KG.Store.saveSoon(S.profile);
    ev('correct', { key: p.key, rank: rank, word: word, sec: !!rep.showSec, ms: Math.round(ms), misses: j.misses, help: lv, kind: it.kind, star: it.star, linked: it.linked, air: inAir, gain: Math.round(gain), steps: hop, gear: S.gear, w: par.w });
    if (inAir) ev('airjump', {});

    // ---- 延長フライト：1問ごとに持ち時間がちぢむ
    var endNow = fin, clear30 = false;
    if (S.over && !fin) {
      S.over.n++;
      if (S.over.n >= T.OVER_MAX) endNow = clear30 = true;
    }

    // ---- 次の問題（同じフレームで出す。すべり込みの間も打てる）
    var next = null;
    if (!endNow) {
      next = S.flow.next({ phase: S.phase, misses: j.quickFix ? 0 : j.misses, help: lv, stoppedMs: st.stoppedMs, clockMs: S.clockMs });
      if (next) S.flow.refresh(next); else endNow = true;              // とっくんの 15 問が終わった
    }
    var dashEnd = S.dash && (endNow || next.dashEnd) ? { hit: S.dash.lit, clean: S.dash.miss === 0 && S.dash.lit >= S.dash.n } : null;
    if (dashEnd) S.dash = null;
    if (next && next.dash && next.dash.i === 0 && shows('dash')) S.dash = { n: next.dash.n, lit: 0, miss: 0 };
    if (S.mode === 'toku') S.skyAlt = NB.Meta.tokuSky(S.zones.list, st.n / T.TOKU_N); else S.skyAlt = S.alt;

    // ---- 演出（入力は止めない）
    var streak = S.combo, stage = 0, i;
    for (i = 0; i < T.STREAK_AT.length; i++) if (streak >= T.STREAK_AT[i]) stage = i + 1;
    var stageUp = clean && T.STREAK_AT.indexOf(streak) >= 0 ? stage : 0;
    S.streakStage = stage;
    S.landNote = Sfx.landNote(S.combo);
    S.camK = spring || it.star || lift ? 4 : 6.5;
    S.pxK = lift || spring || it.star ? T.CAM_K_BIG : T.CAM_K;
    S.diving = false;
    var charge = S.charge;
    launch(next, { big: spring || it.star, lift: lift >= 30, weak: !own, air: inAir });
    Sfx.launch({ combo: S.combo, gear: S.gear, rank: rank, light: it.light, air: inAir, over: S.over ? S.over.n : 0, w: par.w, streak: rank === 'S' ? Math.min(4, S.combo) : 0, launchN: it.kind === 'launch' ? S.lifts : 0 });
    if (spring) { Sfx.spring(); ev('spring', { bonus: Math.round(bonus) }); }
    else if (it.star && own) { Sfx.stepJump(); ev('stepjump', {}); }
    if (stageUp) { Sfx.streak(stageUp); ev('streak', { n: streak, stage: stageUp }); }
    if (close) { st.closes++; ev('close', {}); }
    UI.correct({
      item: it, rank: rank, word: word, sec: rep.showSec ? ms : 0, ms: ms, clean: clean, own: own, inAir: inAir, spring: spring, step: it.star,
      gain: gain, back: back, bonus: bonus, lift: lift, liftN: lift ? S.lifts : 0, grains: gained, gearUp: S.gear > gearBefore, over: !!S.over, overN: S.over ? S.over.n : 0, streak: clean ? streak : 0, stageUp: stageUp,
      w: par.w, toSky: toSky, polished: p.review && clean, text: p.review && p.review.of ? p.review.of : p.text, charge: charge, close: close, dodged: dodged, fresh: !!next && next.fresh, hop: hop, fin: fin,
    });
    if (toSky) Sfx.polish(true);
    // 星座が つながった：大きな見せ場と同じ瞬間なら、大きく見せるのは次の正解まで待つ
    if (sky && clean && (sky.done || !S.con.done)) UI.star(S.con, sky);
    var showStar = S.starWait || (sky && sky.done && (endNow || !(spring || it.star || (S.gear >= T.GEAR_MAX && S.gear > gearBefore))));
    S.starWait = !!(sky && sky.done && !showStar);
    if (showStar) { UI.starShow(S.con); Sfx.star(S.con.miss === 0); ev('star', { id: S.con.id, gold: S.con.miss === 0 }); }
    if (dashEnd) {
      var show = dashEnd.hit >= T.DASH_SHOW_MIN;
      UI.dashEnd(dashEnd.hit, dashEnd.clean, show);
      if (show) { Sfx.dashEnd(dashEnd.hit, dashEnd.clean); ev('dashend', { hit: dashEnd.hit, clean: dashEnd.clean }); }
    }

    if (endNow) {
      var r = T.LAST_JUMP_RATE;
      I.endPlay(now, fin ? 'final' : clear30 ? 'clear' : 'toku', clear30 ? r.max : lv >= 3 ? r.revealed : !clean && !j.quickFix ? r.miss : rank ? r[rank] : r.A);
      return;
    }
    if (S.over) {
      S.over.total = graceFor(next, S.over.n);
      S.over.left = S.over.total;
    }
    present(next, next.linked ? 'slide' : 'swap', now);
  }

  // ------------------------------------------------------------------ まちがい（式と助けの文は KG.Help が出す）

  function miss(key, r, now) {
    var st = S.stats, j = S.judge;
    // 待機・結果の画面に出ている1問目：まだ飛んでいないので、数えない（判定も作りなおす。考え方の段だけは KG.Help が覚えている）
    if (S.scene !== 'play') {
      ev('miss', { key: key, problemKey: S.item.p.key, expected: r.expected, misses: j.misses, pre: true });
      Sfx.miss();
      UI.miss(key);
      if (helpLevel() >= 3) return;
      S.judge = KG.Judge.create(S.item.p, { keep: true, tail: 700 });
      S.judge.ignoreUntil = now + 350;
      if (UI.help) UI.help.start(S.item.p, S.judge);
      return;
    }
    st.miss++;
    S.idleFrom = S.gt;
    ev('miss', { key: key, problemKey: S.item.p.key, expected: r.expected, misses: j.misses });
    if (j.misses === 1) S.comboWas = S.combo;
    S.combo = 0;
    S.streakStage = 0;
    // 延長フライトは、まちがえたら終わる。音もゆれも出さず、そのまま「さいごの1問」へ（同じ式を打ち直して、答えた瞬間が ラストジャンプ）
    if (S.over && !S.final) { UI.missEnd(key); I.enterFinal('miss'); return; }
    Sfx.miss();
    UI.miss(key);
    Th.slip(j.misses);
    var safe = S.item.star || S.item.kind === 'launch';    // のばしたい問題・打ち上げ：まちがえて当たり前の所では、いきおいを減らさない
    if (j.misses === 1) {
      if (!safe) { if (S.gear >= T.GEAR_MAX) S.fuel = Math.max(1, S.fuel - T.FEVER_MISS_MS); else S.grains *= T.MISS_KEEP; }
    } else if (!S.gearCut) {
      S.gearCut = true;                                    // 同じ問題で2回目：いきおい −1
      if (!safe) { S.grains = 0; setGear(S.gear - 1, 'miss'); }
    }
  }

  // ------------------------------------------------------------------ キー入力（pointerdown と同じティックで呼ばれる）

  function accepting(now) {
    return !!S.item && !!S.judge && (S.scene === 'ready' || S.scene === 'play' || S.scene === 'result') &&
      !P.paused && !S.padOff && now >= S.guardUntil && now >= S.judge.ignoreUntil && !S.judge.done;
  }

  // 答えの最後のキーを強くたたいた指のはね返り（同じキーが、すぐもう一度）。次の式の1文字目として正しいなら、そのまま受け取る。タイムアタック（drill.js）でも使う
  function bounced(key, now, judge, p) {
    if (judge.count === 0) return key === S.doneKey && now - S.doneAt < T.BOUNCE_MS && p.answer.keys[0] !== key;
    return key === S.midKey && now - S.midAt < T.BOUNCE_MID_MS && p.answer.keys[judge.count] !== key;
  }
  // ミスの直後 0.35 秒は入力を受けない（でたらめ連打のため）。ただし、自分で気づいてすぐ打ち直した子の 正しい答えは、その間でも受け取る。
  // 戻り値 = 判定に渡す時刻（受け取れないときは 0）。タイムアタックでも使う
  function retype(key, now, judge, p) {
    if (now >= judge.ignoreUntil || judge.done) return 0;
    return p.answer.keys[judge.count] === key || p.answer.keys[0] === key ? judge.ignoreUntil : 0;
  }

  // 吹き出し・キャラクター・式バーを押した子への案内（どこで答えるのかを見せる。答えのキーは教えない）
  function poke() {
    var now = performance.now(), drill = !!(NB.Drill && NB.Drill.active());
    if (drill ? !NB.Drill.waiting(now) : !(S.scene === 'ready' || S.scene === 'result') || !accepting(now)) return false;
    ev('poke', {});
    UI.poke();
    return true;
  }

  function onKey(key) {
    if (NB.Drill && NB.Drill.active()) { NB.Drill.onKey(key); return; }      // タイムアタックの間は drill.js が受ける
    var now = performance.now(), at = now;
    var open = accepting(now);
    if (!open && S.judge && S.item && now < S.judge.ignoreUntil && accepting(S.judge.ignoreUntil) && now >= S.guardUntil && (at = retype(key, now, S.judge, S.item.p))) open = true;
    if (open && bounced(key, now, S.judge, S.item.p)) { ev('key', { key: key, accepted: false }); ev('bounce', { key: key }); return; }
    ev('key', { key: key, accepted: open });
    if (!open) {
      // スタートのボタンを3度・4度たたいている指：止まるまで待つ
      if (S.scene === 'ready' && now < S.guardUntil && now < S.guardMax) S.guardUntil = Math.min(S.guardMax, now + T.START_GUARD_MS);
      return;
    }
    S.inputGt = S.gt;
    var j = S.judge, r = j.press(key, Math.max(at, now));
    if (r.status === 'ok' && S.scene !== 'play') startPlay(now);
    if (UI.help) UI.help.press(r, key, now);
    switch (r.status) {
      case 'ok':
        S.midKey = key;
        S.midAt = now;
        if (S.firstKeyAt == null) S.firstKeyAt = now;
        S.lastKeyAt = now;
        S.idleFrom = S.gt;
        S.sinkMs = Math.max(0, S.sinkMs - 700);              // 打つたびに、雲が少し持ちなおす
        if (r.done) {
          S.doneKey = key;
          S.doneAt = now;
          UI.streak(key);
          correct(now);
        } else {
          Sfx.key(r.index);
          S.ch.crouch = Math.min(1, j.count / 3);
          UI.typedOk(j.count);
          if (S.item.star) S.charge = Math.min(T.CHARGE_MAX, S.charge + 1);
        }
        break;
      case 'miss':
        miss(key, r, now);
        break;
      case 'unreduced':
        S.idleFrom = S.gt;
        Sfx.soft();
        ev('unreduced', {});
        break;
      case 'order':
        Sfx.soft();
        ev('order', { key: key });
        break;
      case 'form':
        Sfx.soft();
        ev('form', { reason: r.reason, light: r.light == null ? null : r.light });
        break;
      default:
        ev('ignored', { key: key, reason: r.reason || '' });
        break;
    }
  }

  // ------------------------------------------------------------------ 公開

  NB.Game = {
    S: S,
    init: function (o) {
      T = NB.Tune; L = KG.Learn; Sfx = NB.Sfx; Fx = NB.Fx; UI = NB.UI; P = KG.Platform; M = NB.Meta; Th = NB.Thrill;
      S.profile = o.profile;
      tx = NB.Text.get(o.profile.grade);
      S.save = M.open(o.profile);
      if (!o.keepToku) S.save.toku = null;                 // とっくんは、選んだその場だけ（つぎに開いたら、ふつうのフライト）
      S.wayForced = o.way && NB.Ways && NB.Ways.has(o.way) ? o.way : '';
      S.way = NB.Ways ? NB.Ways.get(S.wayForced || NB.Ways.next(S.save, o.profile.grade, Date.now())) : null;
      S.zones = M.zones(S.save, o.profile.grade, S.way);
      S.run = (S.save.flights || 0) + 1;
      S.rng = o.rng || null;
      S.stats = newStats();
      placeStart();
      I.init({ T: T, L: L, tx: tx, Sfx: Sfx, Fx: Fx, UI: UI, P: P, M: M, Th: Th });
      Th.init({ T: T, tx: tx, Sfx: Sfx, Fx: Fx, UI: UI });
      ev('scene', { scene: 'title' });
    },
    start: function () { if (S.scene === 'title') toReady(performance.now()); },
    holdStart: function () { if (S.scene === 'ready') S.guardUntil = Math.max(S.guardUntil, Math.min(S.guardMax, performance.now() + T.START_GUARD_MS)); },
    onKey: onKey,
    onHelp: onHelp,
    onErase: function () { S.inputGt = S.idleFrom = S.gt; Sfx.soft(); },
    poke: poke,
    // とっくんを選びなおした（hub.js から）：出しておいた1問目を取り消して、選んだ計算の1問目を出す（言ったことと、出るものを合わせる）
    setToku: function () {
      if (!S.flow || !(S.scene === 'ready' || S.scene === 'result' || S.scene === 'toku')) return;
      S.flow.end(S.item);
      S.item = null;
      S.judge = null;
      if (UI.help) UI.help.stop();
      if (S.sessionOpen) { try { L.endSession(S.profile.learn, Date.now()); } catch (e) { /* つづける */ } S.sessionOpen = false; }
      prepare(performance.now());
      if (S.scene !== 'result' && S.result == null) armRun();
    },
    // つぎの道を選びなおした（待機・結果の「道」のボタン）
    cycleWay: function () {
      if (!NB.Ways || !(S.scene === 'ready' || S.scene === 'result')) return;
      S.wayForced = '';
      S.nextWay = NB.Ways.cycle(S.save, S.profile.grade, Date.now());
      KG.Store.saveSoon(S.profile);
      if (S.scene === 'ready') armRun();
      UI.setWay(S.nextWay, true);
      // めあては つぎの道の話なので、いっしょに替える（道を替えたのに、前の道の「オーロラの夜まで いこう」が残っていた）
      if (NB.Hub) NB.Hub.refresh();
      if (S.scene === 'result' && S.result && !(S.result.goal && S.result.goal.kind === 'chara')) { S.result.goal = NB.Collect.aimOf(S.save, S.profile.grade, Date.now(), S.nextWay); UI.resultGoal(S.result); }
      Sfx.tap();
      ev('way', { id: S.nextWay });
    },
    padTap: function () { I.padTap(performance.now()); },      // 止めている間のテンキーがたたかれた（ui.js から）
    update: function (dt, now) { I.update(dt, now); },
    accepting: accepting,
    shows: shows,
    dxOf: dxOf,
    pause: function (why) { if (S.scene === 'play') { P.pause('nobori'); ev('autopause', { why: why || '' }); } },
    resume: function () { P.resume('nobori'); },
    quit: function () {
      try {
        // 出したが答えなかった問題（次の回の1問目・先に作った1問）は取り消してから、セッションを閉じる
        if (S.flow) S.flow.end(S.item);
        if (S.sessionOpen) L.endSession(S.profile.learn, Date.now());
        S.sessionOpen = false;
        if (I.halfAlt() != null) I.saveHalf();
        else KG.Store.save(S.profile);
      } catch (e) { /* 移動は止めない */ }
      Sfx.stopBgm(0.2);
      P.resume('nobori');
      P.go('../index.html');
    },
    // テスト用フック（ARCHITECTURE 7章）
    hook: function () {
      var now = performance.now(), it = S.item, st = S.stats || newStats(), nao = KG.Naoshi && KG.Naoshi.state ? KG.Naoshi.state() : null;
      if (nao) return Object.assign({ player: S.profile ? S.profile.id : null, stats: { n: st.n, ok: st.ok, miss: st.miss, combo: S.combo, score: Math.round(S.alt) } }, nao);
      if (NB.Drill && NB.Drill.active()) {
        // タイムアタック：scene は drill（よーい・計っている間）か drillend（結果。よーいの1問が出ていて、答えると もう1回）
        var d = NB.Drill.hook(now);
        return {
          scene: d.scene, player: S.profile ? S.profile.id : null, problem: d.problem, typed: d.typed, accepting: d.accepting,
          stats: { n: d.drill.i, ok: d.drill.i, miss: d.drill.misses, combo: d.drill.i, score: 0, drill: d.drill },
        };
      }
      // 入口の先の画面（種目の一覧・図鑑・星空・キャラクター）の間は、問題は出ていない扱い（かぶせた画面の下にある）
      var sheet = !!(NB.Hub && NB.Hub.isSheet(S.scene)), lv = helpLevel();
      if (sheet) it = null;
      return {
        scene: S.scene,
        player: S.profile ? S.profile.id : null,
        problem: it ? {
          key: it.p.key, text: it.p.text, keys: it.p.answer.keys.slice(), tier: it.p.tier, review: !!it.p.review, skill: it.p.skill,
          revealed: lv >= 3, help: lv, shownAt: S.shownAt, timed: !!it.timed && !S.clockStopped && !S.final, light: !!it.light, std: it.par.std, heavy: !!it.par.heavy, linked: !!it.linked,
        } : null,
        typed: S.judge ? S.judge.count : 0,
        accepting: accepting(now),
        stats: {
          n: st.n, ok: st.ok, miss: st.miss, combo: S.combo, score: Math.round(S.alt), alt: Math.round(S.alt), gear: S.gear,
          timeLeft: S.mode === 'toku' ? null : Math.max(0, Math.round((T.PLAY_SEC * 1000 - S.clockMs) / 100) / 10), clockStopped: S.clockStopped,
          overtime: !!S.over, overN: S.over ? S.over.n : 0, final: !!S.final, star: S.con ? S.con.id + ' ' + Math.round(S.con.k * 10) / 10 + '/' + S.con.need : null, chainLen: S.chainLen, air: st.air, gear5Sec: Math.round(st.gear5Ms / 100) / 10,
          ghost: S.ghost ? S.ghost.kind : null, zone: S.zones ? S.zones.sky[S.skyIdx].id : null, way: S.way ? S.way.id : null, mode: S.mode,
          flights: S.save ? S.save.flights : 0, rec: sheet && S.scene === 'drills' ? NB.Hub.rec() : null,
        },
      };
    },
    // frame.js・thrill.js と分け合う中身
    _: I,
  };
  I.S = S; I.ev = ev; I.clamp = clamp; I.median = median; I.setScene = setScene; I.present = present; I.prepare = prepare; I.armRun = armRun;
  I.launch = launch; I.land = land; I.flightY = flightY; I.setGear = setGear; I.burn = burn; I.helpLevel = helpLevel;
  I.graceFor = graceFor; I.tell = tell; I.shows = shows; I.bounced = bounced; I.retype = retype; I.poke = poke; I.dxOf = dxOf;
})();
