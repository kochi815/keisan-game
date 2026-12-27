/*
 * ほしのぼり — ゲームのロジック（spec §3〜§7）：場面・1問を出す・キー入力と判定・正解/ミス・ギア・飛び方。
 * 毎フレームの進行と1プレイの終わりは frame.js、プレイをまたぐ記録（ゴースト・ゾーン・保存）は meta.js、
 * 出題の順番は flow.js、描画は render.js / hud.js、DOM は ui.js、音は sfx.js。
 *
 * 時刻は2種類を使い分ける：
 *   now（performance.now()）… 考えた時間・テスト用フック・KG.Judge。一時停止したぶんは onResume でずらす
 *   S.gt（進んだ dt の合計 ms）… 飛び方・時計・ギアの減速・助け。一時停止中は進まない
 *
 * 二本立て（ARCHITECTURE 12.1）：高度＝BASE_M × par().w（絶対基準）× ギア倍率 × 速さ。ギアの粒＝速さランク × par().T（本人基準）。
 * 時計は「ふみきり星（1問だけの core / review / hard）」の間だけ止まる。それ以外の問題では進むが、
 * 時間の圧をかけてよい問題（item.timed＝即答型）でなければ、着地もギアの減速もしない（ただよって待つ）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var T, L, tx, Sfx, Fx, UI, P, M;
  var I = {};                    // frame.js と分け合う中身（NB.Game._）

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function median(a) {
    if (!a.length) return null;
    var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }

  var S = {
    scene: 'title',
    profile: null, save: null, flow: null,
    flowMemo: {},                // 出題の組み立てが、プレイをまたいで覚えておくこと（flow.js）
    gt: 0,                       // ゲーム内の時刻（ms）
    item: null, judge: null,
    shownAt: 0, shownGt: 0, firstKeyAt: null, lastKeyAt: 0, idleFrom: 0, inputGt: 0,
    pausedInProblem: false, revealed: false, assisted: false, nudged: false, charmUsedHere: false, gearCut: false,
    readyHinted: false,          // 待機の画面で1文字目を光らせた（「助けが出た問題」としては記録しない）
    preMiss: 0,                  // 待機・結果で出ている1問目の打ちまちがい（発射前なので、ミスに数えない）
    guardUntil: 0,               // これより前（now）は入力を受けない
    guardMax: 0,                 // 結果の画面・スタートの直後に、たたき続けている間 guardUntil を延ばしてよい上限
    padOff: false,               // 受け付けない間は、テンキーそのものを止める（沈まない・光らない。「まだ」が見て分かる）
    doneKey: '', doneAt: -1e9,   // さいごに答えを打ち終えたキーと時刻（指のはね返りを、次の問題のミスにしない）
    midKey: '', midAt: -1e9,     // さいごに受け取ったキーと時刻（答えの途中のキーの2度押しを、ミスにしない）
    lastNow: 0,                  // 前のフレームの時刻（時計は、頭打ちなしの実時間で進める。frame.js の update）
    clockMs: 0, phase: 'main', clockStopped: false,
    gear: 1, grains: 0, fuel: 0, feverAlt: 0, landGt: 0, stallGt: 0, drainFrom: 0,
    charm: true, sinceMiss: 0, combo: 0, streakS: 0,
    looseLeft: 0,                // はじめて遊ぶ子の「目安がゆるい」間の残りの問題数（S を A として数える）
    alt: 0, camAlt: 0, camK: 6.5, diving: false,
    chainSum: 0, chainClean: true, chainLen: 0,
    over: null,                  // { n, total, left }（延長フライト）
    final: null,                 // { gt, why }（さいごの1問。延長フライトの猶予が切れた・まちがえたあと、答えた瞬間が ラストジャンプ）
    lastM: 0,                    // ラストジャンプの高さ（m。高度の記録には入れず、つきまでの たびに足す）
    ending: 0,                   // ラストジャンプの残り（ms）
    slow: 1,                     // 演出の時間の進み方（ラストジャンプのスローモーション）
    stats: null,
    series: [], ghost: null, ghostAlt: 0, ghostAhead: false,
    passN: 0, overBehind: false, overPass: false,   // 相手をぬいた回数／延長フライトに負けたまま入った／延長フライトで逆転した
    nextGhost: null,             // 次の回の相手（結果・待機の間に決めておく）
    zones: null, zoneIdx: 0,     // この回のゾーンの境目 { ref, fixed, blend, list, sky }（その子の基準高度から）
    townFound: false,            // はじめての回で、町の空のなかま（ことり）を見せた
    skyIdx: 0,                   // 空の絵の番号（zones.sky の中。夕ぐれ・天の川は、ゾーンではなく絵だけの切りかわり）
    run: 1,                      // 何回目のプレイか（いまの物差しで。はじめての子に言うことばを しぼるのに使う）
    look: 0,                     // この回の空の「ちがい」の番号（通算の回数から。夜の星座の形・通りすぎるものは sky.js、町〜夕やけの天気は skyshow.js）
    cleanSky: false,             // 前の回が ノーミスだった（大きな にじの空から始まる）
    con: null,                   // この回の星座さがし { id, k, need, miss, done }（stars.js）
    starWait: false,             // 星座は つなぎ終わったが、大きな見せ場と重なったので、大きく見せるのを次の正解まで待っている
    dash: null,                  // いまの流星ダッシュ { n, lit, miss }（答えるたびに流れ星が1つたまる。skyshow.js が描く）
    plats: [],                   // 足場 { alt, type, dip, pop, born }
    ch: { y: 0, mode: 'stand', t0: 0, y0: 0, yA: 0, H: 0.2, apexMs: 500, landMs: 1000, hover: false, sy: 1, sv: 0, crouch: 0, rot: 0, spin: 0, vy: 0, big: 0,
      x: 0, x0: 0, xT: 0, side: 1, kickGt: -1e9, kickAmp: 0, onStar: false, starIn: false },
    drift: 0, driftV: 0,         // 飛んでいる間、遠くの雲が流れつづける量（px）
    cruise: 0, windX: 0,         // 星にのって横へすべっている度合い（0〜1）と、雲が横へ流れた量（px）
    sink: 0,                     // 雲に着地して待っている間、時間がどこまで減ったか（0〜1。雲が沈み、尾が短くなる）
    result: null,
    events: [],
  };

  function newStats() {
    return { n: 0, ok: 0, miss: 0, air: 0, gear5Ms: 0, gear3At: null, gear5At: null, maxGear: 1, fevers: 0, times: [], grew: null,
      steps: 0, stepMs: 0, springs: 0, wallStart: 0, stoppedMs: 0, labelsAir: 0, polished: 0, clouded: 0, cleared: 0,
      skills: {}, clearedText: '',         // skills：きれいに解いた数（計算の種類ごと）、clearedText：こくふくした式（さいごの1つ）
      S: 0, fast: {}, ups: [], asks: {} }; // asks：解いた数（まちがえた問題も。計算の種類ごと）、S：しんそくの数、fast：計算ごとの、この回いちばん速かった1問（ms）、ups：★が上がった計算 [{ id, stars }]
  }

  function ev(type, extra) {
    var e = extra || {};
    e.t = performance.now();
    e.type = type;
    S.events.push(e);
    if (S.events.length > 2000) S.events.splice(0, 300);
  }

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
    S.judge = KG.Judge.create(item.p);
    S.shownAt = now;
    S.firstKeyAt = null;
    S.lastKeyAt = 0;
    S.idleFrom = S.gt;
    S.inputGt = S.gt;
    S.shownGt = S.gt;
    S.pausedInProblem = false;
    S.revealed = false;
    S.assisted = false;
    S.readyHinted = false;
    S.preMiss = 0;
    S.nudged = false;
    S.charmUsedHere = false;
    S.gearCut = false;
    S.clockStopped = item.kind === 'step';
    Sfx.hush(S.clockStopped, !!item.p.review);           // ふみきり星の間は BGM が静まる（くもり星は、くもった音）
    S.stallGt = S.gt + item.par.T * T.STALL_FIRST;
    UI.showProblem(item, mode);
    if (item.fresh) UI.banner(tx.ahead(L.skill(item.p.skill).short), 'ahead');       // 3年生の先取りに、はじめて会った
    else if (S.scene === 'play' && !S.stats.tokuTold) {
      // とっくんを選んだ回：選んだ計算が はじめて来た所で、1度だけ言う（とんでいる間、選んだことが どこにも見えなかった）
      var tk = tokuNow();
      if (tk && tk.skills.indexOf(item.p.skill) >= 0) { S.stats.tokuTold = true; UI.banner(tx.tokuGo(tx.toku[tk.id]), 'toku'); }
    }
    ev('problem', { key: item.p.key, text: item.p.text, tier: item.p.tier, skill: item.p.skill, kind: item.kind, timed: item.timed, T: Math.round(item.par.T), w: item.par.w });
  }

  function placeStart() {
    // 待機・結果の画面：雲の上に立って待つ
    var c = S.ch;
    c.mode = 'stand'; c.y = 0; c.hover = false;
    c.x = c.x0 = c.xT = 0; c.side = 1; c.kickAmp = 0; c.onStar = false;
    S.plats.length = 0;
    S.plats.push({ alt: S.alt, type: 'cloud', dip: 0, pop: 0, born: S.gt, dx: 0 });
  }

  function resetRun() {
    S.clockMs = 0; S.phase = 'main'; S.clockStopped = false;
    S.gear = 1; S.grains = 0; S.fuel = 0; S.charm = true; S.sinceMiss = 0; S.combo = 0; S.streakS = 0;
    S.alt = 0; S.camAlt = 0; S.camK = 6.5; S.diving = false;
    S.chainSum = 0; S.chainClean = true; S.chainLen = 0;
    S.over = null; S.final = null; S.lastM = 0; S.ending = 0; S.slow = 1;
    S.dash = null;
    S.starWait = false;
    S.stats = newStats();
    S.series = [0];
    S.ghostAlt = 0; S.ghostAhead = false; S.passN = 0; S.overBehind = false; S.overPass = false;
    S.zoneIdx = 0;
    S.skyIdx = 0;
    S.drift = 0;
    S.cruise = 0;
    S.sink = 0;
    UI.setGear(1);
    UI.setOver(false);
    UI.setFinal(false);
    UI.setSpurt(false);
    Fx.clear();
    placeStart();
  }

  // 選んでいる「とっくん」の組（おまかせなら null）
  function tokuNow() { return NB.Toku ? NB.Toku.current(S.save, S.profile.grade, Date.now()) : null; }
  // はじめての子には、言うことばを しぼる（tune.js の TELL_FROM）
  function tell(what) { return S.run >= (T.TELL_FROM[what] || 1); }

  // 次の1プレイの用意（待機・結果の画面で）：学習のセッションを始め、出題を組み、相手を決めて、1問目を出す。
  // セッションを先に始めるのは、ここで作るランチ連鎖の手を、やめたときに取り消せるようにするため（KG.Learn.discard）
  function prepare(now) {
    var learn = S.profile.learn, wall = Date.now();
    L.startSession(learn, wall);
    S.sessionOpen = true;
    S.flow = NB.Flow.create({ L: L, learn: learn, tune: T, rng: S.rng, memo: S.flowMemo, focus: S.save.focus ? S.save.focus.id : null, toku: tokuNow(), now: function () { return Date.now(); } });
    S.nextGhost = M.opponent(S.save, wall);
    // はじめて遊ぶ子：エンジンの目安がゆるい間（通算 LOOSE_N 問まで）は、S を A として数える
    var done = 0;
    var looseN = learn.grade >= 5 ? T.LOOSE_N.g5 : T.LOOSE_N.g2;
    try { done = L.summary(learn, wall).totals.n || 0; } catch (e) { done = looseN; }
    S.looseLeft = Math.max(0, looseN - done);
    present(S.flow.begin(), 'first', now);
    if (NB.Hub) NB.Hub.refresh();             // 待機・結果の画面の「きょうの やること」と入口（相手が決まったので作りなおす）
  }

  // この回の相手とゾーンを入れる
  function armRun() {
    S.ghost = S.nextGhost;
    S.zones = M.zones(S.save, S.profile.grade);
    S.look = S.save.flights || 0;
    S.run = S.look + 1;
    S.cleanSky = !!(S.save.prev && S.save.prev.miss === 0);
    S.con = NB.Stars ? NB.Stars.arm(S.save, S.profile.grade, Date.now()) : null;
    UI.setRun({ ghost: S.ghost, zones: S.zones, save: S.save });
  }

  // タイトルの「タップしてスタート」→ 待機（1問目が出ている）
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
      var keep = S.item, from = S.camAlt;
      resetRun();
      S.item = keep;
      // 空は高い所から 0m まで一気に下りる（地上へもどる短い絵。入力は止めない）
      if (from > 5) { S.camAlt = from; S.camK = T.DIVE_K; S.diving = true; }
      UI.hideResult();
    }
    armRun();
    S.stats.miss = 0;                         // 発射する前の打ちまちがいは、数えない
    S.stats.wallStart = now;
    setScene('play');
    Sfx.startBgm(1);
    ev('launch', { ghost: S.ghost ? S.ghost.kind : null, ref: S.zones.ref, refFixed: S.zones.fixed });
  }

  // ------------------------------------------------------------------ ギア

  // 雲に着地して待っている間、時間がどこまで減ったか（0〜1）。減りきると減速（ギア −1）
  function drainFrac() {
    if (!S.item || !S.item.timed || S.item.kind === 'launch' || S.ch.mode !== 'stand' || S.scene !== 'play' || S.over) return 0;
    var span = S.stallGt - S.drainFrom;
    return span <= 0 ? 0 : clamp((S.gt - S.drainFrom) / span, 0, 1);
  }
  // 着地してからは、ギアの粒がだんだん減って見える（止まると減速、の前ぶれ）
  function grainsNow() { return S.grains * (1 - drainFrac()); }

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
      UI.gearUp(g, g >= T.GEAR_MAX ? tx.gearMax : S.run <= T.GEAR_TELL_RUNS && g <= T.GEAR_TELL_MAX ? tx.gear(g) : '');
    } else if (why === 'burn') {
      Sfx.feverEnd();
    } else {
      Sfx.gearDown(g);
    }
    ev('gear', { gear: g, up: up, why: why || '' });
  }

  // ながれ星モードが終わった（もえつきた・ミス・止まった・回の終わり）。その間にのぼった高さを知らせる
  function endFever(why) {
    var gain = Math.round(S.alt - S.feverAlt);
    S.fuel = 0;
    ev('feverend', { why: why || '', gain: gain });
    if (why === 'burn' && tell('feverend')) UI.banner(tx.feverEnd(gain), 'feverend');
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

  // 次の問題の重さで飛び方を決める：timed なら目安の時間で着地する弧、ふみきり星ならすぐ着地、ほかはただよう
  function launch(next, o) {
    var c = S.ch, moon = !!S.zones && S.scene === 'play' && S.zones.list[S.zoneIdx].id === 'moon';
    c.t0 = S.gt;
    c.y0 = c.y;
    c.H = T.AIR_BY_GEAR[S.gear] * (o.big ? 1.18 : o.light ? 0.82 : 1);
    // ふみきりで一気に上がるのは半分まで。残りは「考えている間」に上がりつづける（止まって見せない）
    c.yA = Math.min(Math.max(c.y0 + 0.4 * c.H, 0.5 * c.H), 1.08 * c.H);
    c.hover = false;
    c.onStar = false;
    // 終わりのラストジャンプ：スローモーション（LAST_JUMP_MS × 0.38 ＝ 475ms ぶん）の間に頂点をすぎ、結果のカードが出るころに すっと下りる（カードの裏に残らない）
    if (!next) { c.landMs = 690; c.apexMs = 420; c.H = T.LAST_JUMP_AIR; c.yA = Math.max(c.y0 + 0.4 * c.H, 0.6 * c.H); }
    else if (next.kind === 'step') {
      // ふみきり星：下りて着地するのではなく、星のほうが足もとへ飛んできて受けとめる（正解のあとに下がる絵にしない）。
      // そのまま星にのって横へすべりながら考える
      c.hover = true; c.onStar = true; c.starIn = false; c.landMs = Infinity; c.apexMs = 600;
    } else if (next.timed) {
      c.landMs = Math.max(T.LAND_MIN_MS, next.par.T * T.LAND_AT);
      // 月のゾーンのしかけ：低重力。ふわりと高く、長く飛ぶ（絵だけ。ギアの減速の時計は変えない）
      if (moon) { c.landMs *= T.MOON_FLOAT; c.H *= T.MOON_AIR; }
      c.apexMs = c.landMs * T.APEX_AT;
    } else { c.hover = true; c.landMs = Infinity; c.apexMs = 900; }
    c.mode = 'fly';
    c.sy = o.light ? 0.78 : 0.64;   // つぶれてから、のびる
    c.sv = o.big ? 15 : o.light ? 8 : 11.5;
    // ひとけり：その場で上へはねる（空中ジャンプでも「跳んだ」が見える）。足場は左右に互いちがい
    c.kickGt = S.gt;
    c.kickAmp = T.KICK_BY_GEAR[S.gear] * (o.big ? 1.5 : o.light ? 0.55 : 1);
    c.side = -c.side;
    c.x0 = c.x;
    c.xT = !next ? 0 : c.side * T.HOP_DX * (o.light ? 0.6 : 1);
    c.big = o.big ? 1 : 0;
    c.spin = o.air || o.big ? 1 : 0.5;
    S.sink = 0;
    // 着地する足場（次の問題がふみきり星なら星、次で連鎖を走り切るなら ばね雲）
    var type = !next ? 'cloud' : next.kind === 'step' ? 'star' : next.last ? 'spring' : 'cloud';
    if (S.plats.length) S.plats[S.plats.length - 1].leftGt = S.gt;
    // 復習の問題の ふみきり星は「くもり星」（くもった星として飛んでくる。正解すると みがかれて光る）
    S.plats.push({ alt: S.alt, type: type, dip: 0, pop: 0, born: S.gt, dx: c.xT, cloudy: type === 'star' && !!next.p.review });
    if (S.plats.length > 7) S.plats.shift();
  }

  // 空中では、いつも小さくゆれている（頂点のあたりで絵が止まらないように）
  function floatBob(t) { return Math.sin(t / 760 * Math.PI * 2) * 0.007 * Math.min(1, t / 400); }
  function flightY(c, t) {
    var tA = 170, u;
    if (t < tA) { u = 1 - t / tA; return c.y0 + (c.yA - c.y0) * (1 - u * u * u); }
    if (c.hover || t < c.apexMs) {
      u = clamp((t - tA) / (c.apexMs - tA), 0, 1);
      var y = c.yA + (c.H - c.yA) * (1 - (1 - u) * (1 - u));
      if (c.hover && t > c.apexMs) y += Math.sin((t - c.apexMs) / T.HOVER_BOB_MS * Math.PI * 2) * 0.012;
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
    if (top) { top.dip = 1; }
    S.landGt = S.gt;
    S.bumpGt = S.gt;               // 画面が下へ少し押されて 150ms で戻る（描くのは render.js）
    S.drainFrom = S.gt;
    Sfx.land({ note: S.landNote });
    UI.landed(top ? top.type : 'cloud');
    ev('land', {});
  }

  // 延長フライトの猶予（ms）：最初は目安の 2 倍（上限 6 秒）、1問ごとに 0.85 倍（下限は目安の 0.6 倍）
  function graceFor(it, n) {
    var t = it.par.T;
    return Math.max(t * T.OVER_GRACE_MIN, Math.min(T.OVER_GRACE_CAP_MS, t * T.OVER_GRACE) * Math.pow(T.OVER_SHRINK, n));
  }

  // ------------------------------------------------------------------ 正解

  function correct(now) {
    var it = S.item, p = it.p, j = S.judge, st = S.stats, par = it.par;
    var ms = now - S.shownAt;
    var first = S.scene !== 'play' ? false : st.n === 0;
    var rep = L.report(S.profile.learn, p, {
      ms: ms, firstKeyMs: S.firstKeyAt != null ? S.firstKeyAt - S.shownAt : ms,
      misses: j.misses, revealed: S.revealed, assisted: S.assisted && !S.readyHinted, quickFix: j.quickFix,
      noTime: first || S.pausedInProblem, wrong: j.wrong, now: Date.now(),
    }) || {};
    var rank = rep.rank || null, fin = !!S.final;          // fin：さいごの1問（高度は動かさず、ラストジャンプになる）
    var clean = j.misses === 0 && !S.revealed;
    var inAir = S.ch.mode === 'fly' && !S.ch.onStar;
    var air = st.n > 0 && (inAir || rank === 'S');
    // はじめて遊ぶ子の、目安がゆるい間：高さと粒は S を A として数える（見せる手応えは S のまま）
    var loose = S.looseLeft > 0;
    if (loose) S.looseLeft--;
    var scoreRank = loose && rank === 'S' ? 'A' : rank;

    // ---- ギア（粒 = 速さ × 問題の重さ。重さは本人基準 = par.T）
    var wT = clamp(par.T / T.WEIGHT_BASE_MS, T.WEIGHT_MIN, T.WEIGHT_MAX);
    var rate, speed, fuel;
    if (S.revealed) { rate = 0; speed = T.SPEED_REVEALED; fuel = 0; }
    else if (j.misses > 0 && !j.quickFix) { rate = T.GRAIN_AFTER_MISS; speed = T.SPEED_AFTER_MISS; fuel = 0; }
    else if (it.light) { rate = T.GRAIN_LIGHT; speed = T.SPEED_NORANK; fuel = T.FEVER_ADD_LIGHT; }      // 息つぎ・つなぎの手は速さランクを見ない（記録に数えない手）
    else if (scoreRank) { rate = T.GRAIN[scoreRank]; speed = T.SPEED[scoreRank]; fuel = T.FEVER_ADD[scoreRank]; }
    else { rate = T.GRAIN_NORANK; speed = T.SPEED_NORANK; fuel = T.FEVER_ADD.A; }
    var gearBefore = S.gear;
    var gained = rate * wT * (S.phase !== 'main' ? T.SPURT_GRAIN : 1);
    // ランチ連鎖は、きれいに答えれば必ずこれだけ入る（2問でギア3。必ず最初に加速を体験させる）。この間は粒も減らない
    var guarded = S.charmUsedHere && j.misses === 1;      // おまもりが身代わりしたミスは、無かったことにする
    if (it.kind === 'launch' && !S.revealed && S.gear < T.LAUNCH_GUARD_GEAR) gained = Math.max(gained, clean || j.quickFix || guarded ? T.LAUNCH_GRAIN_MIN : T.LAUNCH_GRAIN_MIN_MISS);
    if (S.gear >= T.GEAR_MAX) { S.fuel = Math.min(T.FEVER_MS, S.fuel + fuel * wT); gained = 0; }   // ながれ星モード：正解で燃料が足される
    else addGrains(gained);

    // ---- 高さ（m）= 問題の重さ（絶対基準 par.w）× ギア倍率 × 速さ
    var m = T.BASE_M * par.w * T.GEAR_MULT[S.gear] * speed;
    if (S.phase !== 'main') m *= T.SPURT_MULT;
    if (it.kind === 'step') m *= T.STEP_MULT;
    var chainKind = it.kind === 'launch' || it.kind === 'chain';
    if (chainKind) {
      if (it.first) { S.chainSum = 0; S.chainClean = true; S.chainLen = 0; }
      S.chainSum += m;
      S.chainLen++;
      if (!clean) S.chainClean = false;
    } else S.chainLen = 0;
    var spring = chainKind && it.last && !S.revealed && !fin;
    var bonus = spring ? S.chainSum * (S.chainClean ? T.SPRING_BONUS_CLEAN : T.SPRING_BONUS) : 0;
    if (fin) m = 0;                                        // さいごの1問の高さは、記録の高度でなく「つきまでの たび」に足す（下の LAST_JUMP_RATE）
    S.alt += m + bonus;

    // ---- 記録
    st.n++;
    if (clean) { st.ok++; S.combo++; S.sinceMiss++; if (!S.charm && S.sinceMiss >= T.CHARM_RECOVER) S.charm = true; }
    S.streakS = clean && rank === 'S' ? S.streakS + 1 : it.light && clean ? S.streakS : 0;
    if (clean && !first && !S.pausedInProblem && !it.light) st.times.push(ms);
    if (!it.light) st.asks[p.skill] = (st.asks[p.skill] || 0) + 1;
    if (clean && !it.light) st.skills[p.skill] = (st.skills[p.skill] || 0) + 1;
    if (clean && !it.light && !first && !S.pausedInProblem) st.fast[p.skill] = Math.min(st.fast[p.skill] || Infinity, ms);
    if (rank === 'S') st.S++;
    (rep.skillUp || []).forEach(function (u) { st.ups.push(u); });
    if (air) st.air++;
    if (it.kind === 'step') { st.steps++; st.stepMs += ms; }
    if (spring) st.springs++;
    // のびた所：そのスキルの本人ベスト（中央値）が縮んだ。結果に出すのは、はっきり縮んだものだけ（tune.js の GREW_MIN_*。
    // 「3.0 → 2.9びょう」のような ゆれの範囲では出さない）。はじめて遊ぶ子の最初の数問（記録が少なく、数字がゆれるだけ）も数えない
    var gain = rep.parBefore && rep.parAfter ? rep.parBefore - rep.parAfter : 0;
    var grewOk = rep.parBefore < T.GREW_FAST_MS ? gain >= rep.parBefore * T.GREW_FAST_RATE : gain >= T.GREW_MIN_MS && gain >= rep.parBefore * T.GREW_MIN_RATE;
    if (gain > 0 && grewOk && !loose) {
      if (!st.grew || rep.parBefore - rep.parAfter > st.grew.before - st.grew.after) st.grew = { skill: p.skill, before: rep.parBefore, after: rep.parAfter };
    }
    // くもり星（復習）：きれいに答えると みがかれる。卒業（箱5で正解）で星座に加わる。新しくくもった数も数えておく
    // 時計を止めずに出した軽い復習（流星ダッシュの中）も、みがいた数には入れる。大きな合図は出さない
    var cloudy = it.kind === 'step' && !!p.review, polished = cloudy && clean, toSky = polished && !!rep.review && !!rep.review.cleared;
    if (!cloudy && p.review && clean) st.polished++;
    if (polished) {
      st.polished++;
      if (toSky) { st.cleared++; st.clearedText = p.text; }
      var star = S.plats[S.plats.length - 1];
      if (star && star.cloudy) star.polishGt = S.gt;
      ev('polish', { key: p.key, box: rep.review ? rep.review.box : null, cleared: toSky });
    }
    if (rep.addedToReview === 'days') st.clouded++;
    // 星座さがし：きれいに答えるたびに星がともる（しんそくは 1.5 こぶん）。まちがえると 金でなく銀になる（すぐ打ち直した指すべりは のぞく）
    var sky = S.con ? NB.Stars.add(S.con, rank, clean, j.quickFix) : null;
    // 流星ダッシュ：答えるたびに流れ星が1つたまる
    if (it.dash && tell('dash')) { if (!S.dash) S.dash = { n: it.dash.n, lit: 0, miss: 0 }; if (clean) S.dash.lit++; else S.dash.miss++; }
    // 途中で閉じても、ここまでの学習の記録は残す（1秒後にまとめて書かれる。失敗しても結果のときに書き直す）
    if (st.n % 6 === 0) KG.Store.saveSoon(S.profile);
    ev('correct', { key: p.key, rank: rank, ms: Math.round(ms), misses: j.misses, kind: it.kind, air: air, gain: Math.round(m + bonus), gear: S.gear, w: par.w });
    if (air) ev('airjump', {});

    // ---- 延長フライト：答えるたびに猶予がちぢむ
    var endNow = fin;
    if (S.over && !fin) {
      S.over.n++;
      if (S.over.n >= T.OVER_MAX) endNow = true;
    }

    // ---- 次の問題（同じフレームで出す。すべり込みの間も打てる）
    var next = null;
    if (!endNow) {
      next = S.flow.next({ phase: S.phase, misses: j.misses, revealed: S.revealed, assisted: S.assisted, stopLeftMs: T.STOP_BUDGET_MS - st.stoppedMs, stepMs: st.steps ? st.stepMs / st.steps : 0, clockMs: S.clockMs, lastMs: ms });
      S.flow.refresh(next);
    }
    // 流星ダッシュの組が終わった（最後まで・長さの上限・延長に入った）：たまった流れ星が、いっせいに流れる
    var dashEnd = S.dash && (endNow || next.dashEnd) ? { hit: S.dash.lit, clean: S.dash.miss === 0 && S.dash.lit >= S.dash.n } : null;
    if (dashEnd) S.dash = null;
    if (next && next.dash && next.dash.i === 0 && tell('dash')) S.dash = { n: next.dash.n, lit: 0, miss: 0 };

    // ---- 演出（入力は止めない）
    S.landNote = Sfx.landNote(S.combo);
    S.camK = spring ? 3.6 : it.kind === 'step' ? 4.6 : 6.5;
    S.diving = false;
    launch(next, { big: spring || it.kind === 'step', light: it.light, air: inAir });
    Sfx.launch({ combo: S.combo, gear: S.gear, rank: rank, light: it.light, air: air, over: S.over ? S.over.n : 0, w: par.w, streak: S.streakS, launchN: it.kind === 'launch' ? S.chainLen : 0 });
    if (spring) { Sfx.spring(); ev('spring', { bonus: Math.round(bonus) }); }
    else if (it.kind === 'step' && clean) { Sfx.stepJump(); ev('stepjump', {}); }
    UI.correct({
      item: it, rank: rank, ms: ms, clean: clean, air: air, inAir: inAir, spring: spring, step: it.kind === 'step',
      gain: m + bonus, bonus: bonus, grains: gained, gearUp: S.gear > gearBefore, showAir: air && tell('air') && st.labelsAir++ < 2,
      over: !!S.over, overN: S.over ? S.over.n : 0, streak: S.streakS, w: par.w, chainLen: S.chainLen, launch: it.kind === 'launch',
      cloudy: cloudy, polished: polished, toSky: toSky, pb: !!rep.pb && !loose, text: p.text, waited: S.gt - S.shownGt,
    });
    if (polished) Sfx.polish(toSky);
    // 星座が つながった：ばね雲・ふみきり星・ギア5 と同じ瞬間なら、大きく見せるのは次の正解まで待つ（見せ場が重なって打ち消し合い、
    // そのあと 15〜30 秒 何も起きなかった。記録は いま済んでいる）
    if (sky && clean && (sky.done || !S.con.done)) UI.star(S.con, sky);
    var showStar = S.starWait || (sky && sky.done && (endNow || !(spring || it.kind === 'step' || (S.gear >= T.GEAR_MAX && S.gear > gearBefore))));
    S.starWait = !!(sky && sky.done && !showStar);
    if (showStar) { UI.starShow(S.con); Sfx.star(S.con.miss === 0); ev('star', { id: S.con.id, gold: S.con.miss === 0 }); }
    if (dashEnd) {
      var show = dashEnd.hit >= T.DASH_SHOW_MIN;
      UI.dashEnd(dashEnd.hit, dashEnd.clean, show);
      if (show) { Sfx.dashEnd(dashEnd.hit, dashEnd.clean); ev('dashend', { hit: dashEnd.hit, clean: dashEnd.clean }); }
    }

    if (endNow) {
      var r = T.LAST_JUMP_RATE;
      I.endPlay(now, fin ? 'final' : 'max', !fin ? r.max : S.revealed ? r.revealed : !clean && !j.quickFix && !guarded ? r.miss : rank ? r[rank] : r.A);
      return;
    }

    if (S.over) {
      S.over.total = graceFor(next, S.over.n);
      S.over.left = S.over.total;
    }
    present(next, next.p.chain && !next.first && p.answer.text === next.p.chain.from ? 'slide' : 'swap', now);
  }

  // ------------------------------------------------------------------ ミス・助け

  function miss(key, r, now) {
    var st = S.stats, j = S.judge;
    st.miss++;
    // 待機・結果の画面に出ている1問目：まだ飛んでいないので、ミスに数えない（おまもりも使わない）。2回つづいたら答えを見せる
    if (S.scene !== 'play') {
      S.preMiss++;
      ev('miss', { key: key, problemKey: S.item.p.key, expected: r.expected, misses: S.preMiss, pre: true });
      Sfx.miss();
      UI.miss(key);
      if (S.revealed) { UI.hint(j.assist(now)); return; }
      if (S.preMiss >= 2) { reveal(now); return; }
      S.judge = KG.Judge.create(S.item.p);
      S.judge.ignoreUntil = now + 350;                   // ミス直後の間（作りなおした判定にも。すぐ正しく打ち直した子は、この間でも受け取る＝retype）
      UI.msg(tx.miss, 'miss');
      return;
    }
    S.idleFrom = S.gt;                                   // 助けまでの時計は、受理されたキーとミスでだけ戻す
    ev('miss', { key: key, problemKey: S.item.p.key, expected: r.expected, misses: j.misses });
    // 延長フライトはミスで終わる（おまもりが守ったときは続く）。終わるときは「おしい」の音もゆれも出さず、
    // そのまま「さいごの1問」へ（同じ式を打ち直して、答えた瞬間が ラストジャンプ。まちがいで終わらせない）
    if (S.over && !S.final && !(S.charm && j.misses === 1)) {
      S.sinceMiss = 0;
      S.combo = 0;
      S.streakS = 0;
      UI.missEnd(key);
      I.enterFinal('miss');
      return;
    }
    Sfx.miss();
    UI.miss(key);
    if (S.charm && j.misses === 1) {
      // おまもり：1プレイに1回、最初のミスを身代わり（粒もれんさ音もそのまま）
      S.charm = false;
      S.charmUsedHere = true;
      S.sinceMiss = 0;
      UI.msg(tx.charm, 'charm');
      Sfx.charm();
      ev('charm', {});
    } else {
      S.sinceMiss = 0;
      S.combo = 0;
      S.streakS = 0;
      if (j.misses === 1 || (S.charmUsedHere && j.misses === 2)) {
        // 1回目：粒が半分こぼれる（ギアは落ちない）。ながれ星モード中は燃料がへる。
        // ランチ連鎖と ふみきり星（のばしたい問題。まちがえて当たり前の所）では減らさない
        if (S.item.kind !== 'launch' && S.item.kind !== 'step') {
          if (S.gear >= T.GEAR_MAX) S.fuel = Math.max(1, S.fuel - T.FEVER_MISS_MS);
          else S.grains *= T.MISS_KEEP;
        }
        UI.msg(tx.miss, 'miss');
      } else if (!S.gearCut) {
        S.gearCut = true;                                // 同じ問題で2回目：ギア −1（ランチ連鎖・ふみきり星の間は落とさない。spec §6-3）
        if (S.item.kind !== 'launch' && S.item.kind !== 'step') { S.grains = 0; setGear(S.gear - 1, 'miss'); }
      }
    }
    if (j.misses >= 2 && !S.revealed) reveal(now);
    else if (S.revealed) UI.hint(j.assist(now));
  }

  // 答えを薄く見せる（2回ミス・長く固まった）。見せている間は、次に打つキーを光らせつづける
  function reveal(now) {
    S.revealed = true;
    if (S.final) S.inputGt = S.gt;                       // さいごの1問：見せた答えを読んで打つ時間（FINAL_READ_MS）は、ここから
    UI.reveal();
    S.judge.strict = true;       // 見えている答えのとおりにだけ受け取る（ProblemView.reveal() も入れる。絵なしの早回しでも同じ判定にする）
    UI.hint(S.judge.assist(now));
    UI.msg(tx.reveal, 'miss');
    Sfx.reveal();
    ev('reveal', { key: S.item.p.key });
  }

  // ------------------------------------------------------------------ キー入力（pointerdown と同じティックで呼ばれる）

  function accepting(now) {
    return !!S.item && !!S.judge && (S.scene === 'ready' || S.scene === 'play' || S.scene === 'result') &&
      !P.paused && !S.padOff && now >= S.guardUntil && now >= S.judge.ignoreUntil && !S.judge.done;
  }

  // 答えの最後のキーを強くたたいた指のはね返り（同じキーが、すぐもう一度）。次の式の1文字目として正しいなら、そのまま受け取る。
  // 「次の式は 0 秒から受け付ける」は変えない（ほかのキーは、いつでもすぐ打てる）。タイムアタック（drill.js）でも使う
  // 答えの途中のキー（「32」の 3）を2度たたいた指も同じ（ごく短い間だけ。33 のように、続けて同じ数字が正しいときは受け取る）
  function bounced(key, now, judge, p) {
    if (judge.count === 0) return key === S.doneKey && now - S.doneAt < T.BOUNCE_MS && p.answer.keys[0] !== key;
    return key === S.midKey && now - S.midAt < T.BOUNCE_MID_MS && p.answer.keys[judge.count] !== key;
  }
  // ミスの直後 0.35 秒は入力を受けない（でたらめ連打のため）。ただし、自分で気づいてすぐ打ち直した子の 正しい答えは、その間でも受け取る：
  // 答えの1文字目として正しいキーと、その続き。前は1文字目だけが消えて、2文字目に「大きい くらいから！」と言っていた。
  // 戻り値 = 判定に渡す時刻（受け取れないときは 0）。タイムアタックでも使う
  function retype(key, now, judge, p) {
    if (now >= judge.ignoreUntil || judge.done) return 0;
    return judge.count > 0 || p.answer.keys[0] === key ? judge.ignoreUntil : 0;
  }

  // 吹き出し・キャラクター・式バーを押した子への案内（「答えると発射」は変えない。どこで答えるのかを見せる）。
  // はじめて遊ぶ子の待機の画面では、8 秒待たずに1文字目のキーを光らせる
  function poke() {
    var now = performance.now(), drill = !!(NB.Drill && NB.Drill.active());
    if (drill ? !NB.Drill.waiting(now) : !(S.scene === 'ready' || S.scene === 'result') || !accepting(now)) return false;
    ev('poke', {});
    UI.poke();
    if (!drill && S.scene === 'ready' && S.save && !S.save.flights && !S.revealed) readyHint(now);
    return true;
  }
  function readyHint(now) {
    if (!S.assisted) ev('assist', { key: S.item.p.key, scene: 'ready' });
    S.assisted = true;
    S.readyHinted = true;
    S.nudged = true;
    UI.hint(S.judge.assist(now));
  }

  // 光らせるキーの決まり（ARCHITECTURE 13.2）：光らせるのは r.light と judge.assist() / nudge() の戻り値だけ。
  // 光らせたキーは次に受理されたキーで消す（答えを見せている間だけ、次のキーを光らせつづける）。
  // form / unreduced / order / ignored は、コンボ・ミス・助けまでの時計に影響させない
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
    switch (r.status) {
      case 'ok':
        if (S.scene !== 'play') startPlay(now);
        S.midKey = key;
        S.midAt = now;
        if (S.firstKeyAt == null) S.firstKeyAt = now;
        S.lastKeyAt = now;
        S.idleFrom = S.gt;
        S.nudged = false;
        S.stallGt = S.gt + S.item.par.T * T.STALL_FIRST;
        S.drainFrom = S.gt;
        S.sink = 0;
        UI.typed(j, key);
        UI.hint(S.revealed && !r.done ? j.assist(now) : null);
        if (r.done) {
          S.doneKey = key;
          S.doneAt = now;
          UI.streak(key);
          correct(now);
        } else {
          Sfx.key(r.index);
          S.ch.crouch = Math.min(1, j.count / 3);
        }
        break;
      case 'miss':
        miss(key, r, now);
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
        // 分数の打ち方のまちがい（ミスにしない。ギアも減らさない）。光らせてよいキーは r.light だけ（null なら消える）
        UI.typed(j, key);
        UI.hint(r.light);
        S.nudged = true;
        UI.msg(r.reason === 'decimal' ? tx.formDec : tx.form, 'soft', 1000);
        Sfx.soft();
        ev('form', { reason: r.reason, light: r.light == null ? null : r.light });
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ 公開

  NB.Game = {
    S: S,
    init: function (o) {
      T = NB.Tune; L = KG.Learn; Sfx = NB.Sfx; Fx = NB.Fx; UI = NB.UI; P = KG.Platform; M = NB.Meta;
      S.profile = o.profile;
      tx = NB.Text.get(o.profile.grade);
      S.save = M.open(o.profile);
      S.zones = M.zones(S.save, o.profile.grade);
      S.rng = o.rng || null;
      S.stats = newStats();
      placeStart();
      I.init({ T: T, L: L, tx: tx, Sfx: Sfx, Fx: Fx, UI: UI, P: P, M: M });
      ev('scene', { scene: 'title' });
    },
    start: function () { if (S.scene === 'title') toReady(performance.now()); },
    holdStart: function () { if (S.scene === 'ready') S.guardUntil = Math.max(S.guardUntil, Math.min(S.guardMax, performance.now() + T.START_GUARD_MS)); },
    onKey: onKey,
    poke: poke,
    // とっくんを選びなおした（hub.js から）。出ている1問目と出だしの連鎖は そのまま（打ちかけの答えを消さない）
    setToku: function () { if (S.flow) S.flow.setToku(tokuNow()); },
    padTap: function () { I.padTap(performance.now()); },      // 止めている間のテンキーがたたかれた（ui.js から）
    update: function (dt, now) { I.update(dt, now); },
    accepting: accepting,
    grainsNow: grainsNow,
    drainFrac: drainFrac,
    pause: function (why) { if (S.scene === 'play') { P.pause('nobori'); ev('autopause', { why: why || '' }); } },
    resume: function () { P.resume('nobori'); },
    quit: function () {
      try {
        // 出したが答えなかった問題（次の回の1問目・連鎖の残り）は取り消してから、セッションを閉じる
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
      var now = performance.now(), it = S.item, st = S.stats || newStats();
      if (NB.Drill && NB.Drill.active()) {
        // タイムアタック：scene は drill（よーい・計っている間）か drillend（結果。よーいの1問が出ていて、答えると もう1回）
        var d = NB.Drill.hook(now);
        return {
          scene: d.scene, player: S.profile ? S.profile.id : null, problem: d.problem, typed: d.typed, accepting: d.accepting,
          stats: { n: d.drill.i, ok: d.drill.i, miss: d.drill.misses, combo: d.drill.i, score: 0, drill: d.drill },
        };
      }
      // 入口の先の画面（種目の一覧・図鑑・星空・キャラクター）の間は、問題は出ていない扱い（かぶせた画面の下にある）
      var sheet = !!(NB.Hub && NB.Hub.isSheet(S.scene));
      if (sheet) it = null;
      return {
        scene: S.scene,
        player: S.profile ? S.profile.id : null,
        problem: it ? {
          key: it.p.key, text: it.p.text, keys: it.p.answer.keys.slice(), tier: it.p.tier, review: !!it.p.review, skill: it.p.skill,
          revealed: S.revealed, shownAt: S.shownAt, timed: !!it.timed && !S.clockStopped && !S.final, light: !!it.light, std: it.par.std,
        } : null,
        typed: S.judge ? S.judge.count : 0,
        accepting: accepting(now),
        stats: {
          n: st.n, ok: st.ok, miss: st.miss, combo: S.combo, score: Math.round(S.alt), alt: Math.round(S.alt), gear: S.gear,
          timeLeft: Math.max(0, Math.round((T.PLAY_SEC * 1000 - S.clockMs) / 100) / 10), clockStopped: S.clockStopped,
          overtime: !!S.over, final: !!S.final, star: S.con ? S.con.id + ' ' + Math.round(S.con.k * 10) / 10 + '/' + S.con.need : null, chainLen: S.chainLen, air: st.air, gear5Sec: Math.round(st.gear5Ms / 100) / 10,
          ghost: S.ghost ? S.ghost.kind : null, zone: S.zones ? S.zones.list[S.zoneIdx].id : null,
          flights: S.save ? S.save.flights : 0, rec: sheet && S.scene === 'drills' ? NB.Hub.rec() : null,
        },
      };
    },
    // frame.js と分け合う中身
    _: I,
  };
  I.S = S; I.ev = ev; I.clamp = clamp; I.median = median; I.setScene = setScene; I.present = present; I.prepare = prepare;
  I.launch = launch; I.land = land; I.flightY = flightY; I.setGear = setGear; I.endFever = endFever; I.reveal = reveal;
  I.graceFor = graceFor; I.tell = tell; I.drainFrac = drainFrac; I.bounced = bounced; I.retype = retype; I.readyHint = readyHint;
})();
