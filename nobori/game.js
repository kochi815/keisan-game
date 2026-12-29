/*
 * ほしのぼり — ゲームのロジック：場面・1問を出す・キー入力と判定・正解/まちがい・いきおい・飛び方。
 * 毎フレームの進行と1プレイの終わりは frame.js、はらはら（ずり落ちる・ぎりぎり・よける・むかしの自分）は thrill.js、プレイをまたぐ記録は meta.js、
 * ジャンプの大きさとカメラは flight.js、記録と いっしょに とぶ相手は rival.js、
 * 出題の順番は flow.js、道すじは ways.js、描画は render.js / hud.js、DOM は ui.js、音は sfx.js、助けの段（考え方 → 1けた → 答え）は shared/help.js。
 *
 * 時刻は2種類を使い分ける：
 *   now（performance.now()）… 考えた時間・テスト用フック・KG.Judge。一時停止したぶんは onResume でずらす
 *   S.gt（進んだ dt の合計 ms）… 飛び方・足場。一時停止中は進まない
 *
 * 高さ（第9版。docs/spec-final3.md 4.1）：＋m ＝ 土台（問題の重さ par().w）× 倍率（×1〜×8）× 速さ。はじめの3問だけは だれでも同じ数。5・10・15…れんぞくで大ジャンプ。
 *   倍率は、正解でたまる粒で上がり、まちがえなければ減らない。だから、つづけるほど1歩が大きくなる。×5 から上で まちがえたら ×4 へ。延長は、1問ごとに高さがふえる。
 * 助け：数え方は KG.Help.howOf の1つだけ（押していなければ「一発」）。直した式は、つぎの式の下に 1.5 秒 残す（help.echo）。待機・結果では 時間の助けを出さない（help.opts の still）。
 * はじめての回の小5で ゆっくりな子は、とちゅうから時計なしに切りかわる（slowCheck）。
 * 画面の言葉は report の word だけで決める（rank は一撃の強さだけに使う）。秒は showSec のときだけ出す。
 * 時計は、考えている間は止まる（frame.js の clockRest）：重い問題（item.star）は はじめから、ほかは ふだんの時間をすぎたら。答えると、また動く。
 * 分かれ道（S.fork）：問題のかわりに雲が2つ出る。押すと（chooseFork）、その道の1問が すぐ出る。
 *
 * 画面の高さは2つある：
 *   S.alt / S.camAlt … 高度の数字（m。記録に残る）。空の色や景色は S.camSky（ふだんは camAlt と同じ。とっくんでは 問題の進みで決める）
 *   S.step / S.camPx … 足場のはしご（何段目か）と、カメラの位置（1024×768 基準の px）。正解1問で必ず大きく動く（stepsOf）
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var T, L, tx, Sfx, Fx, UI, P, M, Th, F;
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
    mode: 'fly',                 // 'fly'（時計あり）| 'jiku'（じっくり。時計なし・15問）| 'toku'（とっくん。時計なし・15問）
    toku: null,                  // とっくんの組 { id, skills }
    gt: 0,                       // ゲーム内の時刻（ms）
    item: null, judge: null,
    shownAt: 0, shownGt: 0, firstKeyAt: null, lastKeyAt: 0, idleFrom: 0, inputGt: 0,
    pausedInProblem: false, gearCut: false, gearWas: 0, poked: false, tilt: false,      // gearWas：この問題で まちがえる前の倍率（打ちすべりを すぐ直したら もどす）、tilt：待機の1問目で まちがえた（キャラが首をかしげる）
    guardUntil: 0,               // これより前（now）は入力を受けない
    guardMax: 0,                 // たたき続けている間 guardUntil を延ばしてよい上限
    padOff: false,               // 受け付けない間は、テンキーそのものを止める（沈まない・光らない。「まだ」が見て分かる）
    doneKey: '', doneAt: -1e9,   // さいごに答えを打ち終えたキーと時刻（指のはね返りを、次の問題のミスにしない）
    midKey: '', midAt: -1e9,     // さいごに受け取ったキーと時刻（答えの途中のキーの2度押し）
    lastNow: 0,                  // 前のフレームの時刻（時計は、頭打ちなしの実時間で進める）
    playMs: 46000,               // 時計の長さ（ms。学年でちがう。tune.js の PLAY_SEC・PLAY_SEC5）
    clockMs: 0, phase: 'main', clockStopped: false, stopWhy: '',      // stopWhy：'star'（重い問題）| 'think'（考え中）| 'fork' | ''
    copyRun: 0,                  // 答えを写した問題が、いくつ続いているか（COPY_NOSTOP 問で、時計は止まらなくなる）
    prevMiss: false,             // 直前の問題で まちがえたか（つぎの1問では、よけるものを出さない）
    gear: 1, grains: 0, landGt: 0,
    combo: 0, comboWas: 0,       // きれいに答えた連続（続けて遊べば、回をまたいで続く。図鑑の会い方に使う）。comboWas：指すべりを自分ですぐ直したときに もどす値
    streak: 0, streakWas: 0,     // この回の中での連続（「5れんぞく！」・大ジャンプ・尾の段に使う。画面の数字は これだけ）
    fork: null,                  // 分かれ道 { hard, easy（flow の item）, gt, hot }。出ている間は S.item が null
    kakera: 0,                   // この回に もらった 星のかけら
    trait: null, traitN: 0,      // いっしょに とぶ子の得意（tune.js の TRAIT）と、この回に使った回数
    wave: false,                 // 波のある ならび（重い → 軽い）で飛ぶ回か（おまかせで、速くて正しい小5。tune.js の WAVE_*）
    heat: 0, heatUp: false,      // 本気度（KG.Learn.begin）と、前の回の終わりに上がったか
    looseLeft: 0,                // はじめて遊ぶ子の「目安がゆるい」間の残りの問題数（S を A として数える）
    alt: 0, camAlt: 0, skyAlt: 0, camSky: 0, camK: 6.5, diving: false,
    step: 0, camPx: 0, pxK: 5, passK: 0, lastK: 0, scrollPx: 0,      // はしご：いまの段・カメラ・通りすぎた段（絵の「チリン」）・1つ前にいた段
    fl: null, camV: 0, camW: 13, camMode: 'ease', camGoal: null, scenePx: 0, sceneGoal: 0, sceneV: 0,      // ◆ 飛び方の大きさ（flight.js）：いまのジャンプ・カメラの速さ・ばねの強さ／出発の町と雲の海だけが よけいに進む分（px）
    rec: null,                   // ◆ 記録：{ base（こえる高さ m）, over（こえた）, gt（その時刻） }。時計あり ＝ 自己ベスト、じっくり ＝ じっくりの さいこう。無ければ null
    rv: null,                    // ◆ いっしょに とぶ相手の絵（rival.js）：むかしの自分 → 自己ベスト → みらいの自分
    lifts: 0,                    // 打ち上げを もらった数（自分で解いた問題の数。3 まで）
    slip: { m: 0, k: 0, n: 0, gt: -1e9 },      // ずり落ちた分（この問題で。自分で答えれば もどる）と、その時刻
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
    skyMs: 0,                    // いまの空の絵に いる時間（ms。frame.js の skyFlow）
    zones: null, zoneIdx: 0,     // この回の段の境目 { ref, fixed, blend, list, sky }
    skyIdx: 0,                   // 空の絵の番号（zones.sky の中）
    pillarTop: 0,                // よこの柱の てっぺん（はしごの px。まだなら 0 ＝ ずっと続く）
    run: 1,                      // 何回目のプレイか（はじめての子に見せる部品・言うことばを しぼるのに使う）
    look: 0,                     // 通算の回数（星座の形などを、回ごとに変える）
    con: null,                   // この回の星座さがし（stars.js）
    starWait: false,             // 星座は つなぎ終わったが、大きな見せ場と重なったので、大きく見せるのを次の正解まで待っている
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
    rest: false,                 // 小2の結果：盤は お休み（つぎの1問は まだ用意していない。「もう1回！」で用意する）
    result: null, gift: false,   // gift：「もらった！」を画面いっぱいに見せている間（打てない・押せない）
    events: [],
  };

  function newStats() {
    return { n: 0, ok: 0, miss: 0, own: 0, copy: 0, air: 0, gear5Ms: 0, gear3At: null, gear5At: null, maxGear: 1, fevers: 0, times: [], grew: null,
      pace: [], kiwami: 0, slowed: false,      // pace：はじめての回の、自分の時間 ÷ 目安（1問ずつ。slowCheck）、kiwami：「極」の数
      steps: 0, skyPt: 0, bigs: 0, forks: 0, hards: 0, wallStart: 0, stoppedMs: 0, thinkMs: 0, forkMs: 0, gains: [], polished: 0, clouded: 0, cleared: 0, dodges: 0, slips: 0, closes: 0, topCombo: 0,
      skills: {}, clearedText: '', clearedP: null, firsts: [], agains: [], kins: [], learnt: [],      // learnt：とっくんで「おぼえた」式（2回以上といて、さいきん まちがえていない）。skills：きれいに解いた数（計算の種類ごと）、cleared*：こくふくした式（さいごの1つ）、firsts：はじめて解けた むずかしい計算（report の firstHard）・agains：前にまちがえた まったく同じ式が 今度は1回で解けた・kins：同じ型が できた（of ＝ もとの式の文）[{ p, w, of }]（結果で言うこと。news.js）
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
    S.gearWas = 0;
    S.tilt = false;
    S.charge = 0;
    S.slip.m = 0; S.slip.k = 0; S.slip.n = 0;
    S.clockStopped = item.star && S.copyRun < T.COPY_NOSTOP;
    S.stopWhy = S.clockStopped ? 'star' : '';
    Sfx.hush(item.star && S.mode === 'fly', !!item.p.review);
    UI.showProblem(item, mode);
    startHelp(now);
    if (S.scene === 'play') {
      if (item.ahead) UI.banner(tx.ahead(L.skill(item.p.skill).short), 'ahead');       // 3年生の先取りに、はじめて会った
      Th.onProblem(item);
    }
    ev('problem', { key: item.p.key, text: item.p.text, tier: item.p.tier, skill: item.p.skill, kind: item.kind, timed: item.timed, star: item.star, linked: item.linked, heavy: !!item.par.heavy, weak: item.p.weak || null, review: item.p.review ? (item.p.review.morning ? 'morning' : 'review') : null, usual: item.par.usual, T: Math.round(item.par.T), w: item.par.w });
  }
  // 助けの段。オプションは前の回のものが残るので、毎回ぜんぶ書く（ふつう・じっくり／とっくん／待機と結果の1問目）
  //   ★ 待機・結果：ボタンだけ（still。道を えらんでいる間に 勝手に考え方が出て「ヒントで とけた」と書かれていた）。遊びはじめの1問目は、15秒まで待つ（KG.Help が決める）
  function helpOpts(scene) {
    var toku = scene === 'play' ? S.mode === 'toku' : !!S.nextToku;
    return { auto: true, still: scene !== 'play', button: true, toku: toku, stop: scene === 'play' && S.mode === 'fly' && !S.over && !S.final };      // 延長は、ヒントでも持ち時間が止まらないので「とけい ストップ」と書かない
  }
  function startHelp(now) {
    if (!UI.help) return;
    UI.help.opts(helpOpts(S.scene));
    UI.help.start(S.item.p, S.judge, S.item.par, now, { note: UI.fracNote ? UI.fracNote(S.item.p) : null });
  }
  // 段が上がった（shared/help.js から）。絵と式の文は KG.Help が出すので、ここは音と、答えを見せたあとの待ち時間だけ
  function onHelp(level) {
    if (NB.Drill && NB.Drill.open && NB.Drill.active()) { NB.Drill.onHelp(level); return; }
    if (S.hz && S.hz.state === 'come') Th.calm();          // 助けが出たら、もう急かさない（来ていたものは、そのまま通りすぎる）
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
    S.gear = 1; S.grains = 0; S.streak = 0; S.streakStage = 0; S.copyRun = 0; S.prevMiss = false; S.fork = null; S.kakera = 0; S.traitN = 0;
    S.alt = 0; S.camAlt = 0; S.skyAlt = 0; S.camSky = 0; S.camK = 6.5; S.diving = false;
    S.step = 0; S.camPx = 0; S.pxK = T.CAM_K; S.passK = 0; S.lastK = 0; S.lifts = 0; S.pillarTop = 0;
    S.slip = { m: 0, k: 0, n: 0, gt: -1e9 };
    F.reset(); S.rec = null; S.rv = null;
    S.over = null; S.final = null; S.lastM = 0; S.ending = 0; S.slow = 1;
    S.hz = null; S.charge = 0;
    S.starWait = false;
    UI.rest(null);
    S.met = []; S.metN = 0; S.metAt = 0;
    S.stats = newStats();
    S.nao = KG.Naoshi ? KG.Naoshi.collect({ skipFixed: S.profile.grade < 4 }) : null;      // ★ 小2の「なおす」は、写した式だけ（自分で直した式を、もう1回 ならべない）
    S.series = [0];
    S.ghostAlt = 0; S.ghostAhead = false; S.passN = 0; S.overBehind = false; S.overPass = false;
    S.zoneIdx = 0; S.skyIdx = 0; S.skyMs = 0;
    S.drift = 0; S.cruise = 0; S.sink = 0;
    UI.fork(null); UI.setGear(1); UI.setOver(false); UI.setFinal(false); UI.setSpurt(false);
    Fx.clear();
    placeStart();
  }

  // 選んでいる「とっくん」の組（おまかせなら null）
  function tokuNow() { return NB.Toku ? NB.Toku.current(S.save, S.profile.grade, Date.now()) : null; }
  function tell(what) { return S.run >= (T.TELL_FROM[what] || 1); }
  function shows(what) { return S.run >= (T.SHOW_FROM[what] || 1); }

  // えらんでいる遊び方：'fly'（時計あり）か 'jiku'（じっくり 15もん。2回目から えらべる）。まだ えらんでいない子で、計算がゆっくりなら じっくりを先に
  function paceNow() {       // さいきんの日の速さ（自分の時間 ÷ 目安）。まだ分からなければ 0
    var day;
    try { day = L.summary(S.profile.learn, Date.now()).days.slice(-3).filter(function (x) { return x.pace > 0; }); return day.length ? day[day.length - 1].pace : 0; } catch (e) { return 0; }
  }
  function slowKid() { return paceNow() >= T.JIKU_PACE; }
  // 波のある ならび（重い → 軽い。flow.js の wave）で飛ぶ子か：おまかせの小5で、目安よりゆっくりでない子（友だちは のぞく）。むずかしい・受験を えらんだ子は、重いままでよい（選んだのは本人）
  function briskKid() { var st = S.profile.learn; return S.profile.grade >= 4 && !st.band && L.level(st) === 'auto' && !S.save.clk && paceNow() < T.WAVE_PACE; }
  //   まだ速さが分からない はじめての回は、この回の はじめの数問が 目安より はっきり速い子だけ（本気度が たまたま上がった、ゆっくりな子に出さない）
  function briskAsk() { var known = paceNow() > 0; return function () { return known || S.stats.pace.length >= 3 && median(S.stats.pace) < T.WAVE_PACE1; }; }
  // えらぶボタンを出すか：2回目から（計算がゆっくりな子・小5）、3回目から（ほかの小2。2回目は、分かれ道が はじめて出る回なので）
  function jikuOpen() { var n = (S.save.flights || 0) + (S.save.jikuN || 0) + 1; return n >= T.JIKU_FROM + (S.profile.grade >= 4 || S.save.play || slowKid() ? 0 : 1); }
  // はじめての回の小5：はじめの4〜7問が 目安より おそければ、その回から時計なし（じっくり 15問）に。だまって替えず、ひとこと言う
  //   （前は、まっさらの1回目だけ時計つきで「あと10秒！」「時間切れ！」。ゆっくりな子は、時計なしがあることを知らないまま やめてしまう）
  function slowCheck() {
    var st = S.stats, rate = 0;
    if (S.run !== 1 || S.mode !== 'fly' || S.profile.grade < 4 || S.phase === 'over' || S.save.play || st.n < T.SLOW_AT[0] || st.n > T.SLOW_AT[1] || st.pace.length < 3 || (rate = median(st.pace)) < T.SLOW_RATE * (T.SLOW_LEVEL[L.level(S.profile.learn)] || 1)) return;      // まん中の値で見る（よそ見を1回しただけの速い子が、時計なしに替わっていた）
    S.mode = S.nextMode = 'jiku';
    if (S.phase === 'spurt') { S.phase = 'main'; UI.setSpurt(false); }      // さいごの10秒に入っていても 外す（時計が短いので、4問目には もう入っていて、4人に1人が 時計つきのまま終わっていた）
    st.slowed = true;
    S.flow.setJiku(true);
    S.clockStopped = true; S.stopWhy = 'jiku';
    Sfx.clockStop();
    UI.banner(tx.slowOff, 'slow');
    ev('slowswitch', { n: st.n, rate: Math.round(rate * 100) / 100 });
  }
  function playMode() {
    var g = S.save;
    if (!jikuOpen()) return 'fly';
    return g.play === 'fly' || g.play === 'jiku' ? g.play : slowKid() || g.lastWay === 'calm' ? 'jiku' : 'fly';      // まだ選んでいない子：ゆっくりな子と、はじめての回の とちゅうで時計なしに替わった子は、時計なしから
  }
  // 次の1プレイの用意（待機・結果の画面で）：学習の1回を始め（KG.Learn.begin。出題は かならず この あと）、出題を組み、相手と道を決めて、1問目を出す
  function prepare(now) {
    var learn = S.profile.learn, wall = Date.now(), done = 0, looseN = learn.grade >= 5 ? T.LOOSE_N.g5 : T.LOOSE_N.g2, b;
    S.nextToku = tokuNow();
    S.nextMode = S.nextToku ? 'toku' : playMode();
    if (S.direct && KG.Store.snapDay) { try { KG.Store.snapDay(S.profile); } catch (e) { /* 控えられなくても遊べる */ } }      // 「きょうの分を なかったことに する」の控え。ランチャーから来たときは、ランチャーが もう控えている
    b = L.begin(learn, { game: 'nobori', mode: S.nextToku ? 'toku' : 'play', now: wall, focusKey: S.nextToku ? S.nextToku.id : undefined });
    S.sessionOpen = true;
    S.heat = b.heat;
    S.flow = NB.Flow.create({ L: L, learn: learn, tune: T, rng: S.rng, toku: S.nextToku, jiku: S.nextMode === 'jiku', brisk: briskKid() ? briskAsk() : null, run: (S.save.flights || 0) + (S.save.jikuN || 0) + 1, now: function () { return Date.now(); } });
    S.nextGhost = S.nextMode !== 'fly' ? null : M.opponent(S.save, wall);
    S.nextWay = NB.Ways ? NB.Ways.next(S.save, S.profile.grade, wall) : 'machi';
    if (S.wayForced) S.nextWay = S.wayForced;
    UI.setWay(S.nextWay);
    try { done = L.summary(learn, wall).totals.n || 0; } catch (e) { done = looseN; }
    S.looseLeft = Math.max(0, looseN - done);
    present(S.flow.begin(), 'first', now);
    if (NB.Hub) NB.Hub.refresh();
  }
  // 1回を閉じる（出したが答えなかった問題を取り消してから、KG.Learn.end）。→ 一発・自分で直した… の数（end の戻り値）
  function closeSession(shown) {
    var r = null;
    if (S.flow) S.flow.end(shown);
    if (S.sessionOpen) { try { r = L.end(S.profile.learn, { now: Date.now() }); } catch (e) { /* つづける */ } }
    S.sessionOpen = false;
    return r;
  }

  // この回の道・相手・段の境目を入れる
  function armRun() {
    S.mode = S.nextToku ? 'toku' : S.nextMode || 'fly';
    if (S.profile.grade >= 4 && S.mode === 'fly' && !S.save.clk && slowKid()) S.save.clk = 1;
    S.wave = S.mode === 'fly' && briskKid() && S.heat >= 1;
    S.playMs = (S.profile.grade >= 4 ? (S.save.clk ? T.PLAY_SEC5S : S.wave ? T.PLAY_SEC5W : T.PLAY_SEC5) : S.profile.learn.band === '34' ? T.PLAY_SEC34 : T.PLAY_SEC) * 1000;
    S.toku = S.nextToku || null;
    S.ghost = S.nextGhost;
    S.way = NB.Ways ? NB.Ways.get(S.nextWay) : null;
    S.zones = M.zones(S.save, S.profile.grade, S.way);
    S.look = (S.save.flights || 0) + (S.save.jikuN || 0);
    S.run = S.look + 1;
    S.trait = T.TRAIT[S.save.chara || (NB.Collect ? NB.Collect.starters(S.profile.grade)[0] : '')] || {};
    S.con = NB.Stars && shows('con') && S.mode !== 'toku' ? NB.Stars.arm(S.save, S.profile.grade, Date.now()) : null;
    NB.Rival.arm();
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
    S.shownGt = S.gt;
    setScene('play');
    if (UI.help) UI.help.opts(helpOpts('play'));
    Sfx.startBgm(1);
    Sfx.way(S.way ? S.way.bgm : null);
    if (S.heatUp && S.mode !== 'toku') { S.heatUp = false; UI.banner(tx.heatUp, 'heat'); ev('heatup', { heat: S.heat }); }      // だまって むずかしくしない（2.3）
    ev('launch', { heat: S.heat, ghost: S.ghost ? S.ghost.kind : null, ref: S.zones.ref, refFixed: S.zones.fixed, way: S.way ? S.way.id : '', mode: S.mode, toku: S.toku ? S.toku.id : null });
  }

  // ------------------------------------------------------------------ 倍率（gear。1 → 3 → 4 → 5 ＝ ×1 → ×2 → ×3 → 流れ星 ×4 → 6〜9 ＝ ×5〜×8）

  function setGear(g, why) {
    g = clamp(g, 1, T.GEAR_MAX);
    if (g === S.gear) return;
    var up = g > S.gear, was = S.gear;
    S.gear = g;
    UI.setGear(g);
    if (was >= T.FEVER && g < T.FEVER) ev('feverend', { why: why || '' });
    if (up) {
      S.stats.maxGear = Math.max(S.stats.maxGear, g);
      if (g >= 3 && S.stats.gear3At == null) S.stats.gear3At = S.clockMs + S.stats.stoppedMs;
      if (g >= 5 && S.stats.gear5At == null) S.stats.gear5At = S.clockMs + S.stats.stoppedMs;
      if (g >= T.FEVER && was < T.FEVER) { S.stats.fevers++; ev('fever', { n: S.stats.fevers }); }
      Sfx.gearUp(g);
      Fx.wave(g >= 9 ? '255,190,250' : g >= 7 ? '190,220,255' : g >= 5 ? '255,236,150' : '255,255,255');
      UI.gearUp(g, g > T.FEVER ? tx.gearOver(T.GEAR_MULT[g], g >= T.GEAR_MAX) : g === T.FEVER ? tx.gearMax(T.GEAR_MULT[g]) : '');
    } else Sfx.gearDown(g);
    ev('gear', { gear: g, mult: T.GEAR_MULT[g], up: up, why: why || '' });
  }
  // まちがえた：×5 から上は ×4 へ、×4 は ×3 へ。ほかは、輪が半分になるだけ（同じ問題で2回まちがえると、1つ下がる。一度 ×2 になったら ×1 へは もどらない）
  function gearMiss(second) {
    if (!S.gearWas) S.gearWas = { g: S.gear, n: S.grains };
    if (S.gear >= T.FEVER) {
      if (S.trait.keep && S.traitN < 1) { S.traitN++; ev('trait', { id: 'keep' }); return; }
      S.grains = T.GEAR_NEED[T.GEAR_DOWN[S.gear]] * T.FEVER_BACK; setGear(T.GEAR_DOWN[S.gear], 'miss');
    } else if (second && T.GEAR_DOWN[S.gear]) { S.grains = 0; setGear(T.GEAR_DOWN[S.gear], 'miss'); }
    else S.grains *= T.MISS_KEEP;
  }

  function addGrains(n) {
    if (S.gear >= T.GEAR_MAX) return;
    S.grains += n;
    // 1回の正解で上がるのは1つまで（×1 → ×3 と とばすと、なにが起きたか分からない）
    if (S.grains >= T.GEAR_NEED[S.gear]) { S.grains = Math.min(S.grains - T.GEAR_NEED[S.gear], T.GEAR_NEED[S.gear]) * 0.5; setGear(T.GEAR_UP[S.gear], 'grains'); }
    if (S.gear >= T.GEAR_MAX) S.grains = 0;
  }

  // ------------------------------------------------------------------ 飛ぶ

  // 次の問題の重さで飛び方を決める：timed なら目安の時間で着地する弧、重い問題なら星が受けとめる、ほかはただよう
  function launch(next, o) {
    var c = S.ch, top = !!S.zones && S.scene === 'play' && S.zoneIdx >= 5, fork = !!next && !!next.fork;
    c.t0 = S.gt;
    c.y0 = c.y;
    // ◆ 大きさは +m で決まる（flight.js）：とぶ段数・画面の速さ・頂点の高さ・ため。前は倍率（gear）と「大ジャンプか」だけで決めていて、+12m も +42m も同じ絵だった
    F.start({ hop: Math.max(1, S.step - S.lastK), big: o.big, first: !!o.first, lift: !!o.lift, star: !!o.star, end: !next, fork: fork || !!o.fork });
    var pw = S.fl.pw;
    c.H = (T.AIR_LOW + T.AIR_ADD * Math.min(1, pw)) * (o.weak ? 0.75 : 1);
    // ふみきりで一気に上がるのは半分まで。残りは「考えている間」に上がりつづける（止まって見せない）
    c.yA = Math.min(Math.max(c.y0 + 0.4 * c.H, 0.5 * c.H), 1.08 * c.H);
    c.hover = false;
    c.onStar = false;
    // 終わりのラストジャンプ：スローモーション（LAST_JUMP_MS × 0.38 ＝ 475ms ぶん）の間に頂点をすぎ、結果のカードが出るころに すっと下りる
    if (!next) { c.landMs = 690; c.apexMs = 420; c.H = T.LAST_JUMP_AIR; c.yA = Math.max(c.y0 + 0.4 * c.H, 0.6 * c.H); }
    else if (fork) { c.hover = true; c.landMs = Infinity; c.apexMs = 480; c.H = -0.075; c.yA = Math.max(0.05, c.y0 * 0.6); }      // 分かれ道：空のまん中へ おりて待つ（頭の上に 雲が2つ出る）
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
    c.sv = S.fl.tame > 0 ? 0 : 10 + 5 * pw;       // ためている間は つぶれたまま（frame.js）。とび出す瞬間に のびる
    c.kickGt = S.gt + S.fl.tame;
    c.kickAmp = !next ? T.KICK_END : (T.KICK_LOW + T.KICK_ADD * Math.min(1.1, pw)) * (o.weak ? 0.6 : 1);
    c.x0 = c.x;
    c.xT = !next ? 0 : fork ? UI.forkX ? UI.forkX() || 0 : 0 : dxOf(S.step);
    c.big = o.big ? 1 : 0;
    c.spin = o.air || o.big ? 1 : 0.5;
    S.sink = 0;
    var was = S.plats[S.plats.length - 1];
    if (was) was.leftGt = S.gt;
    S.plats.push({ k: S.step, type: !next || fork ? '' : next.star ? 'star' : '', dip: 0, pop: 0, cloudy: !!next && !fork && next.star && !!next.p.review });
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
    Sfx.land({ note: S.landNote });
    UI.landed(top ? top.type : '');
    ev('land', {});
  }

  // 延長フライトの1問の持ち時間（ms）：考える時間（その式の重さ par.std。その子の記録で動かない。1問ごとに短くなる）＋ その子が打つ時間
  function graceFor(it, n) {
    var type = Math.min(4000, it.par.typeMs || 0), think = Math.max(300, it.par.std - 350 * Math.max(0, it.p.answer.keys.length - 1)) * (S.profile.grade >= 5 ? T.OVER_K5 : T.OVER_K) * Math.pow(T.OVER_SHRINK, Math.min(n, T.OVER_LATE_N)) * Math.pow(T.OVER_SHRINK2, Math.max(0, n - T.OVER_LATE_N)) * (S.trait.over || 1);
    return clamp(think + type, T.OVER_MIN_MS, T.OVER_CAP_MS);
  }

  // ------------------------------------------------------------------ 正解

  // つぎに まちがえずに答えたら 大ジャンプか（足場が「ばね雲」になる）／k 問つづいたときに足す高さ
  function bigNext() { return (S.streak + 1) % T.BIG_EVERY === 0 && !S.final && S.lifts >= T.LIFT.length; }
  function bigM(k) { return T.BIG_M[clamp(Math.floor(k / T.BIG_EVERY) - 1, 0, T.BIG_M.length - 1)] * (S.trait.big || 1); }

  // 丸ごと覚える式（九九・3.14・平方数・分数と小数）の1つを、もう おぼえているか。決まりはノートの表と同じ1か所（KG.Learn.tableLevel の段3 ＝ はじめの1回で3回・2日・直近2回が3.5秒以内）
  function factKnown(p) { var f, d; try { f = L.factStat(S.profile.learn, p.key); d = L.skill(p.skill); return L.tableLevel(f, d.targetMs, p.answer.keys.length) >= 3; } catch (e) { return false; } }

  function correct(now) {
    var it = S.item, p = it.p, j = S.judge, st = S.stats, par = it.par, lv = helpLevel(), ms = now - S.shownAt;
    var first = st.n === 0, fin = !!S.final;               // fin：さいごの1問（この1問の高さは、ラストジャンプの高さになる）
    var asked = !!(UI.help && UI.help.asked), fact = S.mode === 'toku' && L.isFact(p.skill), knew = fact ? factKnown(p) : true;
    var rep = L.report(S.profile.learn, p, {
      ms: ms, firstKeyMs: S.firstKeyAt != null ? S.firstKeyAt - S.shownAt : ms,
      misses: j.misses, help: lv, asked: asked, quickFix: j.quickFix, noTime: first || S.pausedInProblem, wrong: j.wrong, now: Date.now(),
    }) || {};
    var rank = rep.rank || null, word = rep.word || (lv >= 3 ? 'copy' : 'ok');
    if (rep.speed >= 3 && /^(best|swift)$/.test(word)) word = 'kiwami';      // ★ めったに出ない「極」（1回の 3〜8%）
    // 時計の無い回（とっくん・じっくり）では、秒も「はやい」も言わない（1章）。速さの見せ場は 時計ありとタイムアタックだけ
    var calmRun = S.mode !== 'fly';
    if (calmRun && /^(best|swift|fast|kiwami)$/.test(word)) word = 'ok';
    var slipOk = j.misses > 0 && j.quickFix && lv < 2, clean = j.misses === 0 && lv < 2, own = lv < 3, good = clean || slipOk;      // own：自分で打ち終えた（写していない）、slipOk：指すべりを すぐ自分で直した
    var inAir = S.ch.mode === 'fly' && !S.ch.onStar, seen = lv > 0 && !(lv === 1 && !asked);      // seen：助けを見て解いた（時間で出ただけの考え方は、数えない）
    // はじめて遊ぶ子の、目安がゆるい間：高さと粒は、どの速さでも B として数える（1回目だけ高く出て、2回目・3回目が下がって見えるのを防ぐ）
    var loose = S.looseLeft > 0;
    if (loose) S.looseLeft--;
    var scoreRank = loose && rank ? T.LOOSE_RANK : rank;
    if (S.nao) S.nao.done(p, { misses: j.misses, help: lv, slip: j.quickFix });
    if (UI.help && ((j.misses > 0 && !slipOk) || !own)) UI.help.echo(p, { kind: own ? 'fixed' : 'copied' });      // ★ 直した・写した式を、つぎの式の下に 1.5 秒 残す
    if (!first && !S.pausedInProblem && own) S.stats.pace.push(ms / par.std);
    if (word === 'kiwami') S.stats.kiwami++;
    S.copyRun = own ? 0 : S.copyRun + 1;
    S.prevMiss = j.misses > 0 && !slipOk;

    // ---- 連続（まちがえた瞬間に 0 になっている。打ちすべりは もどす）
    if (clean) { S.combo++; S.streak++; } else if (slipOk) { S.combo = S.comboWas + 1; S.streak = S.streakWas + 1; } else if (!own) { S.combo = 0; S.streak = 0; }
    if (slipOk && S.gearWas) { S.grains = S.gearWas.n; if (S.gear !== S.gearWas.g) setGear(S.gearWas.g, 'slip'); }

    // ---- 倍率の粒（速さランクごと）。はじめの3問は、だれでも1つずつ
    var gearBefore = S.gear, dodged = Th.solved(own && !fin), lift = 0, rate, speed;
    if (own && !fin && S.lifts < T.LIFT.length) lift = T.LIFT[S.lifts++] + (S.trait.lift || 0);
    if (!own) { rate = 0; speed = T.SPEED_HELP[3]; }
    else if (seen) { rate = T.GRAIN_AFTER_MISS; speed = T.SPEED_HELP[lv]; }
    else if (j.misses > 0 && !j.quickFix) { rate = T.GRAIN_AFTER_MISS; speed = T.SPEED_AFTER_MISS; }
    else if (it.light || !scoreRank) { rate = T.GRAIN_NORANK; speed = T.SPEED_NORANK; }
    else { rate = T.GRAIN[scoreRank]; speed = T.SPEED[scoreRank]; }
    var gained = lift ? 1 : rate * (S.mode === 'toku' ? 1 : Math.max(it.star || par.heavy ? T.GRAIN_STAR : 1, 1 + T.GRAIN_W * (par.w - 1))) + (dodged ? T.GRAIN_DODGE : 0);
    if (S.wave && !lift) gained *= T.WAVE_GRAIN;            // 波の回は 問題が多い：同じ時間で 同じ倍率に とどくように
    if (S.over) gained *= T.OVER_GRAIN;
    if (S.gear >= T.GEAR_MAX) gained = 0; else addGrains(gained);

    // ---- 高さ（m）
    var mult = T.GEAR_MULT[S.gear], hard = it.kind === 'hard', x3 = hard && good, m = 0, big = 0;
    if (!lift && !fin && own) {
      m = (T.STEP_M0 + T.STEP_M1 * par.w) * mult * speed;
      if (x3) m = (T.STEP_M0 + T.STEP_M1) * mult * T.FORK_MULT * (S.trait.hard || 1);
      else if (it.star || (par.heavy && !it.light)) m *= T.STEP_MULT * (S.trait.calm || 1);
      if (S.phase !== 'main') m *= (S.over ? T.OVER_MULT + T.OVER_ADD * S.over.n : T.SPURT_MULT) * (S.trait.late || 1);
      if (S.wave) m *= T.WAVE_STEP;
      if (dodged) m += T.DODGE_M * (S.trait.dodge || 1);
      if (good && S.streak % T.BIG_EVERY === 0) big = bigM(S.streak);
    }
    var back = own ? S.slip.m : 0;                         // back：ずり落ちた分が ぜんぶ もどる（そのうえで、m だけ進む）
    var gain = m + big + lift;
    S.alt += gain + back;
    if (gain > 0) st.gains.push(Math.round(gain));
    var maiden = lift > 0 && S.lifts === 1 && S.run === 1;      // ◆ その子の いちばん最初の1ジャンプ：数字は小さいまま、絵は大ジャンプ
    var hop = fin ? 4 : own ? F.hop(gain, { big: big > 0 || x3, lift: lift > 0, first: maiden }) + S.slip.k : 1;
    S.lastK = S.step;
    S.step += hop;

    // ---- 記録
    st.n++;
    if (own) st.own++; else st.copy++;
    st.words[word] = (st.words[word] || 0) + 1;
    if (clean) st.ok++;
    st.skyPt += clean ? 1 : slipOk ? 0.9 : own ? 0.6 : 0;
    st.topCombo = Math.max(st.topCombo, S.streak);
    if (clean && !first && !S.pausedInProblem && !it.light) st.times.push(ms);
    if (!it.light) st.asks[p.skill] = (st.asks[p.skill] || 0) + 1;
    if (clean && !it.light) st.skills[p.skill] = (st.skills[p.skill] || 0) + 1;
    if (clean && lv === 0 && !it.light && !first && !S.pausedInProblem) st.fast[p.skill] = Math.min(st.fast[p.skill] || Infinity, ms);
    if (rank === 'S') st.S++;
    (rep.skillUp || []).forEach(function (u) { st.ups.push(u); });
    (rep.boltUp || []).forEach(function (u) { st.bolts.push(u); });
    if (inAir) st.air++;
    if (it.star) st.steps++;
    if (big) st.bigs++;
    if (hard) { st.hards++; if (own) S.kakera++; }
    var gainMs = rep.parBefore && rep.parAfter ? rep.parBefore - rep.parAfter : 0;
    var grewOk = rep.parBefore < T.GREW_FAST_MS ? gainMs >= rep.parBefore * T.GREW_FAST_RATE : gainMs >= T.GREW_MIN_MS && gainMs >= rep.parBefore * T.GREW_MIN_RATE;
    if (gainMs > 0 && grewOk && !loose && (!st.grew || gainMs > st.grew.before - st.grew.after)) st.grew = { skill: p.skill, before: rep.parBefore, after: rep.parAfter };
    // 復習：きれいに答えると みがかれる（こくふくで cleared）。大きな合図は、こくふくだけ
    var toSky = clean && !!p.review && !!rep.review && !!rep.review.cleared;
    if (p.review && clean) st.polished++;
    if (toSky) { st.cleared++; st.clearedText = p.review.of || p.text; st.clearedP = p.review.of && p.review.of !== p.text ? null : p; }
    // ほめ言葉のもと（うそを言わない）：again ＝ まったく同じ式、kin ＝ 同じ型（もとの式も控える）、firstHard ＝ 学年相当より上の計算が はじめて解けた
    if (word === 'again') st.agains.push({ p: p, w: par.w });
    if (word === 'kin') st.kins.push({ p: p, w: par.w, of: rep.of || (p.review && p.review.of) || '' });
    if (fact && !knew && factKnown(p)) st.learnt.push(p);
    // 「おぼえた」のあと、同じ回で またまちがえた式は言わない（九九の表では くらいままなので、「おぼえた！」がうそになる）
    else if (fact && knew && !factKnown(p)) st.learnt = st.learnt.filter(function (q) { return q.key !== p.key; });
    // （小5は、5×9×2 や 1/2＋1/4 のような軽いものでは言わない。「わたし5年生だよ」になる）
    if (rep.firstHard && (S.profile.grade < 4 || par.std >= T.FIRST_STD)) { var sk = L.skill(p.skill); st.firsts.push({ skill: p.skill, name: sk ? sk.short || sk.name : '', p: p, w: par.w }); }
    if (p.review && clean) { var sp0 = S.plats[S.plats.length - 1]; if (sp0 && sp0.cloudy) sp0.polishGt = S.gt; ev('polish', { key: p.key, box: rep.review ? rep.review.box : null, cleared: toSky }); }
    if (rep.addedToReview === 'days') st.clouded++;
    var sky = S.con ? NB.Stars.add(S.con, rank, clean && own, j.quickFix) : null;
    if (st.n % 6 === 0) KG.Store.saveSoon(S.profile);
    ev('correct', { key: p.key, rank: rank, word: word, how: KG.Help.howOf({ misses: j.misses, help: lv, asked: asked, slip: j.quickFix && j.misses === 1 }), speed: rep.speed || 0, sec: !!rep.showSec && !calmRun, ms: Math.round(ms), misses: j.misses, help: lv, kind: it.kind, star: it.star, linked: it.linked, weak: p.weak || null, air: inAir, gain: Math.round(gain), steps: hop, gear: S.gear, mult: mult, streak: S.streak, big: Math.round(big), w: par.w });
    if (inAir) ev('airjump', {});
    if (hard && own) ev('treasure', { n: S.kakera, x3: x3 });

    // ---- 延長フライト：1問ごとに持ち時間がちぢむ
    var endNow = fin, clear30 = false;
    if (S.over && S.over.carry && !fin) S.over.carry = false;      // 時間が来たときに出ていた問題：ここから延長
    else if (S.over && !fin) {
      S.over.n++;
      if (S.over.n >= T.OVER_MAX) endNow = clear30 = true;
    }

    slowCheck();
    // ---- 次の問題（同じフレームで出す。すべり込みの間も打てる）。分かれ道の番なら、雲が2つ
    var next = null, forked = false;
    if (!endNow) {
      next = S.flow.next({ phase: S.phase, misses: j.quickFix ? 0 : j.misses, help: lv, stoppedMs: st.stoppedMs, clockMs: S.clockMs, overN: S.over ? S.over.n : 0 });
      forked = !!next && !!next.fork;
      if (!next) endNow = true;                                        // とっくんの 15 問が終わった
      else if (!forked) S.flow.refresh(next);
    }
    // 空の絵の高さ：もどらない（ずり落ちても、さっき見た空のまま）。長く同じ空にいたら、この正解で つぎの空へ（frame.js の skyNext）
    S.skyAlt = Math.max(S.skyAlt, S.mode === 'toku' ? NB.Meta.tokuSky(S.zones.sky, st.n / T.TOKU_N) : S.mode === 'jiku' ? NB.Meta.tokuSky(S.zones.sky, st.skyPt / T.JIKU_N) : S.alt);
    if (own && S.mode === 'fly' && !fin) I.skyNext(next && next.par ? Math.min(next.par.usual, next.par.std * 1.5) : 3000);
    if (own && S.over && !fin && S.over.n % T.OVER_PASS === 0 && S.over.n < T.OVER_MAX) passOver(S.over.n / T.OVER_PASS - 1);

    // ---- 演出（入力は止めない）
    var streak = S.streak, stage = 0, i, wow = big > 0 || x3;
    for (i = 0; i < T.STREAK_AT.length; i++) if (streak >= T.STREAK_AT[i]) stage = i + 1;
    var stageUp = good && T.STREAK_AT.indexOf(streak) >= 0 ? stage : 0;
    S.streakStage = stage;
    S.landNote = Sfx.landNote(streak);
    S.camK = wow || it.star || lift ? 4 : 6.5;
    S.pxK = T.CAM_K;
    S.diving = false;
    var charge = S.charge;
    // はじめの3問で、町が小さくなって 雲の海をつきぬける（足場は +m のとおりに進むので、町と雲の海の進みだけ べつに数える）
    if (lift) S.sceneGoal = Math.max(S.sceneGoal, ((S.run === 1 ? T.LIFT_SCENE1 : T.LIFT_SCENE)[S.lifts - 1] - S.step) * T.STEP_PX);
    launch(next, { big: wow, lift: lift > 0, weak: !own, air: inAir, first: maiden, star: it.star && own });
    Sfx.launch({ combo: streak, gear: S.gear, rank: rank, light: it.light, air: inAir, over: S.over ? S.over.n : 0, w: par.w, streak: rank === 'S' ? Math.min(4, streak) : 0, launchN: lift ? S.lifts : 0 });
    if (own && !fin) Sfx.fly(S.fl);                          // ◆ 飛び方の大きさに合わせた風（ためのあとに鳴る）
    if (word === 'kiwami') Sfx.kiwami();
    if (x3) { Sfx.treasure(true); ev('forkjump', { m: Math.round(m) }); }
    else if (hard && own) Sfx.treasure(false);
    else if (big) { Sfx.spring(); if (streak >= 10) Sfx.dashEnd(Math.min(6, 2 + Math.floor(streak / 10)), false); ev('bigjump', { n: streak, m: Math.round(big) }); }
    else if (it.star && own) { Sfx.stepJump(); ev('stepjump', {}); }
    if (stageUp) { Sfx.streak(stageUp); ev('streak', { n: streak, stage: stageUp }); }
    UI.correct({
      item: it, rank: rank, word: word, sec: rep.showSec && !calmRun ? ms : 0, ms: ms, clean: clean, own: own, inAir: inAir, big: big, hard: hard && own, x3: x3, step: it.star,
      gain: gain, back: back, lift: lift, liftN: lift ? S.lifts : 0, grains: gained, gearUp: S.gear > gearBefore, over: !!S.over, overN: S.over ? S.over.n : 0, streak: good ? streak : 0, stageUp: stageUp,
      w: par.w, toSky: toSky, polished: p.review && clean, text: p.review && p.review.of ? p.review.of : p.text, of: rep.of || '', charge: charge, dodged: dodged, fresh: !!next && next.fresh, hop: hop, fin: fin, pw: S.fl.pw, tier: S.fl.tier, first: maiden,
    });
    if (toSky) Sfx.polish(true);
    // 星座が つながった：大きな見せ場と同じ瞬間なら、大きく見せるのは次の正解まで待つ
    if (sky && clean && (sky.done || !S.con.done)) UI.star(S.con, sky);
    var showStar = S.starWait || (sky && sky.done && (endNow || !(wow || it.star || S.gear > gearBefore)));
    S.starWait = !!(sky && sky.done && !showStar);
    if (showStar) { UI.starShow(S.con); Sfx.star(S.con.miss === 0); ev('star', { id: S.con.id, gold: S.con.miss === 0 }); }

    if (endNow) {
      var r = T.LAST_JUMP_RATE;
      I.endPlay(now, fin ? 'final' : clear30 ? 'clear' : 'toku', clear30 ? r.max : lv >= 3 ? r.revealed : !clean && !j.quickFix ? r.miss : rank ? r[rank] : r.A);
      return;
    }
    if (forked) { openFork(next, now); return; }
    if (S.over) {
      S.over.total = graceFor(next, S.over.n);
      S.over.left = S.over.total;
    }
    present(next, next.linked ? 'slide' : 'swap', now);
    if (S.mode === 'jiku' && next.no === T.JIKU_N - 1) I.enterFinal('jiku');       // じっくりの 15 問目：この1問で ラストジャンプ
  }

  // 延長の空で、3問ごとに通りすぎるもの（図鑑の「まだ とべる！」の段。はじめてなら 図鑑に入る）
  function passOver(k) {
    var id = NB.Collect ? NB.Collect.ENCHO[k] : null;
    if (!id) return;
    ev('passover', { id: id, n: S.over.n });
    UI.passer(id);
    if (S.save.zoo[id] || S.met.indexOf(id) >= 0) { UI.banner(tx.zoo[id] + '！', 'found'); return; }
    S.met.push(id);
    UI.banner(tx.zooFound(tx.zoo[id]), 'found');
    Sfx.found();
    ev('found', { id: id });
  }

  // ------------------------------------------------------------------ 分かれ道（4.4）：雲が2つ。指で押すまで待つ（時計は止まる）。迷ったら やさしいほうが光るだけ

  function openFork(f, now) {
    S.fork = { hard: f.hard, easy: f.easy, gt: S.gt, at: now, hot: false };
    S.item = null;
    S.judge = null;
    S.clockStopped = true; S.stopWhy = 'fork';
    if (S.over) UI.setGrace(null);                         // 延長の分かれ道：えらぶ間は、持ち時間の線も休み
    if (UI.help) UI.help.stop();
    UI.fork(S.fork, S.run === T.FORK_FROM);
    Sfx.fork();
    ev('forkopen', { hard: f.hard.p.key, skill: f.hard.p.skill, easy: f.easy.p.key });
  }
  function chooseFork(kind) {
    var f = S.fork, now = performance.now(), it;
    if (!f || S.scene !== 'play' || P.paused) return false;
    it = S.flow.choose(kind === 'hard' ? 'hard' : 'easy');
    S.fork = null;
    S.stats.forks++;
    S.stats.forkMs += S.gt - f.gt;
    S.flow.refresh(it);
    ev('fork', { kind: kind, ms: Math.round(S.gt - f.gt), key: it.p.key });
    UI.fork(null, false, kind);
    Sfx.forkGo(kind === 'hard');
    S.lastK = S.step;
    S.step += 2;
    launch(it, { big: false, lift: false, fork: true });
    if (S.over) { S.over.total = graceFor(it, S.over.n); S.over.left = S.over.total; }
    present(it, it.linked ? 'slide' : 'swap', now);
    return true;
  }

  // ------------------------------------------------------------------ まちがい（式と助けの文は KG.Help が出す）

  function miss(key, r, now) {
    var st = S.stats, j = S.judge;
    // 待機・結果の画面に出ている1問目：まだ飛んでいないので、数えない（判定も作りなおす。考え方の段だけは KG.Help が覚えている）
    if (S.scene !== 'play') {
      ev('miss', { key: key, problemKey: S.item.p.key, expected: r.expected, misses: j.misses, pre: true });
      S.tilt = true; UI.think();                           // キャラが 首をかしげる（■ 前は、うさぎも ねこも 知らんぷりだった）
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
    if (j.misses === 1) { S.comboWas = S.combo; S.streakWas = S.streak; }
    S.combo = 0;
    S.streak = 0;
    S.streakStage = 0;
    if (S.hz && S.hz.state === 'come') Th.calm();           // まちがえたら、もう急かさない
    // 延長フライトは、まちがえたら終わる。音もゆれも出さず、そのまま「さいごの1問」へ（同じ式を打ち直して、答えた瞬間が ラストジャンプ）
    //   ★ ただし 延長の1問目だけは、まちがえても打ち直せば つづく（10回に1回、延長0問のまま 60秒で終わっていた）
    if (S.over && !S.over.carry && !S.final && S.over.n > 0) { UI.missEnd(key); I.enterFinal('miss'); return; }
    Sfx.miss();
    UI.miss(key);
    Th.slip(j.misses);
    // のばしたい問題（重い問題・分かれ道）・打ち上げ：まちがえて当たり前の所では、倍率を減らさない
    if (S.item.star || S.item.kind === 'launch' || S.final) return;
    if (j.misses === 1) gearMiss(false);
    else if (!S.gearCut) { S.gearCut = true; gearMiss(true); }
  }

  // ------------------------------------------------------------------ キー入力（pointerdown と同じティックで呼ばれる）

  function accepting(now) {
    return !!S.item && !!S.judge && !S.gift && (S.scene === 'ready' || S.scene === 'play' || S.scene === 'result') &&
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
    var now = performance.now(), drill = !!(NB.Drill && NB.Drill.open && NB.Drill.active());
    if (drill ? !NB.Drill.waiting(now) : !(S.scene === 'ready' || S.scene === 'result') || !accepting(now)) return false;
    ev('poke', {});
    UI.poke();
    return true;
  }

  function onKey(key) {
    if (NB.Drill && NB.Drill.open && NB.Drill.active()) { NB.Drill.onKey(key); return; }      // タイムアタックの間は drill.js が受ける
    var now = performance.now(), at = now;
    var open = accepting(now);
    if (!open && S.judge && S.item && now < S.judge.ignoreUntil && accepting(S.judge.ignoreUntil) && now >= S.guardUntil && (at = retype(key, now, S.judge, S.item.p))) open = true;
    if (open && bounced(key, now, S.judge, S.item.p)) { ev('key', { key: key, accepted: false }); ev('bounce', { key: key }); return; }
    ev('key', { key: key, accepted: open });
    if (!open) {
      if (S.fork) UI.forkPoke();                             // 分かれ道でテンキーを押した：雲がはずむ（押すのは こっち）
      // スタートのボタンを3度・4度たたいている指：止まるまで待つ
      if (S.scene === 'ready' && now < S.guardUntil && now < S.guardMax) S.guardUntil = Math.min(S.guardMax, now + T.START_GUARD_MS);
      return;
    }
    S.inputGt = S.gt;
    var j = S.judge, r = j.press(key, Math.max(at, now));
    if (r.status === 'ok' && S.scene !== 'play') startPlay(now);
    if (UI.help) UI.help.press(r, key, now);
    if (r.status === 'ok') S.tilt = false;
    switch (r.status) {
      case 'ok':
        S.midKey = key;
        S.midAt = now;
        if (S.firstKeyAt == null) S.firstKeyAt = now;
        S.lastKeyAt = now;
        S.idleFrom = S.gt;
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
      T = NB.Tune; L = KG.Learn; Sfx = NB.Sfx; Fx = NB.Fx; UI = NB.UI; P = KG.Platform; M = NB.Meta; Th = NB.Thrill; F = NB.Flight;
      F.init(); F.reset();
      S.profile = o.profile;
      tx = NB.Text.get(o.profile.grade);
      S.save = M.open(o.profile);
      if (!o.keepToku) S.save.toku = null;                 // とっくんは、選んだその場だけ（つぎに開いたら、ふつうのフライト）
      S.wayForced = o.way && NB.Ways && NB.Ways.has(o.way) ? o.way : '';
      S.direct = o.direct !== false;                       // ランチャーを通らずに開かれた（きょうの控えを、自分で取る）
      S.way = NB.Ways ? NB.Ways.get(S.wayForced || NB.Ways.next(S.save, o.profile.grade, Date.now())) : null;
      S.zones = M.zones(S.save, o.profile.grade, S.way);
      S.run = (S.save.flights || 0) + (S.save.jikuN || 0) + 1;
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
      if (!S.flow || !(S.scene === 'ready' || S.scene === 'result' || S.scene === 'toku' || S.scene === 'more')) return;
      closeSession(S.item);
      S.item = null;
      S.judge = null;
      if (UI.help) UI.help.stop();
      prepare(performance.now());
      if (S.scene !== 'result' && S.result == null) armRun();
    },
    // 「時計あり」と「じっくり 15もん」を選びなおした（待機・結果）。出ている1問目は そのまま
    setPlay: function (mode) {
      if (!S.flow || S.nextToku || !(S.scene === 'ready' || S.scene === 'result') || (mode !== 'fly' && mode !== 'jiku')) return;
      S.save.play = S.nextMode = mode;
      KG.Store.saveSoon(S.profile);
      S.flow.setJiku(mode === 'jiku');
      S.nextGhost = mode === 'fly' ? M.opponent(S.save, Date.now()) : null;
      if (S.scene === 'ready') armRun();
      if (NB.Hub) NB.Hub.refresh();
      UI.setPlay(true);
      Sfx.tap();
      ev('play', { mode: mode });
    },
    // むずかしさを自分で選んだ（小5の待機）：出しておいた1問目も、その むずかしさで出しなおす
    setLevel: function (v) {
      if (!S.flow || S.scene !== 'ready' || !L.setLevel(S.profile.learn, v)) return;
      closeSession(S.item);
      S.item = null; S.judge = null;
      if (UI.help) UI.help.stop();
      prepare(performance.now());
      armRun();
      KG.Store.saveSoon(S.profile);
      UI.setLevel(true);
      Sfx.tap();
      ev('level', { level: v });
    },
    resting: function () { return S.rest; },
    chooseFork: chooseFork,
    // 結果の「もう1回！」：待機の画面へ（空は 地上まで一気に下りる。出ている1問目は そのまま。答えると始まる）
    again: function () {
      var now = performance.now(), it = S.item, j = S.judge, at = S.shownAt, from = S.camSky, px = S.camPx;
      if (S.scene !== 'result' || S.ending > 0 || S.gift || !(it || S.rest)) return false;
      if (S.rest) { S.item = null; S.judge = null; }
      UI.hideResult();
      resetRun();
      if (!S.rest) { S.item = it; S.judge = j; S.shownAt = at; }
      S.result = null;
      if (from > 5) { S.camAlt = S.camSky = from; S.camPx = Math.min(px, 12 * T.STEP_PX); S.camK = S.pxK = T.DIVE_K; S.diving = true; }
      setScene('ready');
      if (S.rest) { S.rest = false; prepare(now); }        // 小2：ここで はじめて1問目が出る
      armRun();
      if (NB.Hub) NB.Hub.refresh();
      if (UI.help) UI.help.opts(helpOpts('ready'));
      S.idleFrom = S.gt;
      S.guardUntil = now + 250; S.guardMax = now + 900;      // ボタンをおした指の 2度たたきだけ よける
      I.padOn(true);
      Sfx.start();
      ev('again', {});
      return true;
    },
    // つぎの道を選びなおした（待機・結果の「道」のボタン）
    cycleWay: function () {
      if (!NB.Ways || !(S.scene === 'ready' || S.scene === 'result')) return;
      S.wayForced = '';
      S.nextWay = NB.Ways.cycle(S.save, S.profile.grade, Date.now());
      KG.Store.saveSoon(S.profile);
      if (S.scene === 'ready') armRun();
      UI.setWay(S.nextWay, true);
      if (NB.Hub) NB.Hub.refresh();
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
        // 出したが答えなかった問題（次の回の1問目・先に作った1問）は取り消してから、1回を閉じる
        S.closed = closeSession(S.item);
        if (I.halfAlt() != null) I.saveHalf();
        else KG.Store.save(S.profile);
      } catch (e) { /* 移動は止めない */ }
      Sfx.stopBgm(0.2);
      P.resume('nobori');
      P.go(NB.backTo || '../index.html');
    },
    // テスト用フック（ARCHITECTURE 7章）
    hook: function () {
      var now = performance.now(), it = S.item, st = S.stats || newStats(), nao = KG.Naoshi && KG.Naoshi.state ? KG.Naoshi.state() : null;
      if (nao) return Object.assign({ player: S.profile ? S.profile.id : null, stats: { n: st.n, ok: st.ok, miss: st.miss, combo: S.combo, score: Math.round(S.alt) } }, nao);
      if (NB.Drill && NB.Drill.open && NB.Drill.active()) {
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
        scene: S.gift && S.scene === 'result' ? 'present' : S.scene,
        player: S.profile ? S.profile.id : null,
        problem: it && !S.gift ? {
          key: it.p.key, text: it.p.text, keys: it.p.answer.keys.slice(), tier: it.p.tier, review: !!it.p.review, skill: it.p.skill,
          revealed: lv >= 3, help: lv, asked: !!(UI.help && UI.help.asked), line: UI.help ? UI.help.line : 0, lines: UI.help ? UI.help.lines : 0, weak: it.p.weak || null, kin: it.p.kin || null, kind: it.kind, shownAt: S.shownAt, timed: !!it.timed && !S.clockStopped && !S.final, light: !!it.light, std: it.par.std, heavy: !!it.par.heavy, linked: !!it.linked,
        } : null,
        typed: S.judge ? S.judge.count : 0,
        accepting: accepting(now),
        fork: S.fork && S.scene === 'play' ? UI.forkAt(S.fork) : null,
        stats: {
          n: st.n, ok: st.ok, miss: st.miss, combo: S.combo, score: Math.round(S.alt), alt: Math.round(S.alt), gear: S.gear, mult: T ? T.GEAR_MULT[S.gear] : 1, streak: S.streak, heat: S.heat,
          timeLeft: S.mode !== 'fly' ? null : Math.max(0, Math.round((S.playMs - S.clockMs) / 100) / 10), clockStopped: S.clockStopped, stopWhy: S.stopWhy,
          overtime: !!S.over, overN: S.over ? S.over.n : 0, final: !!S.final, star: S.con ? S.con.id + ' ' + Math.round(S.con.k * 10) / 10 + '/' + S.con.need : null, air: st.air, gear5Sec: Math.round(st.gear5Ms / 100) / 10,
          ghost: S.ghost ? S.ghost.kind : null, zone: S.zones ? S.zones.sky[S.skyIdx].id : null, way: S.way ? S.way.id : null, mode: S.mode,
          flights: S.save ? S.save.flights : 0, rec: sheet && S.scene === 'drills' ? NB.Hub.rec() : null,
        },
      };
    },
    // frame.js・thrill.js と分け合う中身
    _: I,
  };
  I.S = S; I.ev = ev; I.clamp = clamp; I.median = median; I.setScene = setScene; I.present = present; I.prepare = prepare; I.armRun = armRun;
  I.launch = launch; I.land = land; I.flightY = flightY; I.setGear = setGear; I.helpLevel = helpLevel;
  I.helpOpts = helpOpts; I.closeSession = closeSession; I.bigNext = bigNext; I.chooseFork = chooseFork; I.playMode = playMode; I.jikuOpen = jikuOpen;
  I.armTrait = function () { S.trait = T.TRAIT[S.save.chara || ''] || {}; };
  I.graceFor = graceFor; I.tell = tell; I.shows = shows; I.bounced = bounced; I.retype = retype; I.poke = poke; I.dxOf = dxOf;
})();
