/*
 * ほしのぼり — ゲームのロジック（spec §3〜§7）。描画は render.js、DOM は ui.js、音は sfx.js、出題の順番は flow.js。
 *
 * 時刻は2種類を使い分ける：
 *   now（performance.now()）… 考えた時間・テスト用フック・KG.Judge。一時停止したぶんは onResume でずらす
 *   S.gt（進んだ dt の合計 ms）… 飛び方・時計・ギアの減速・助け。一時停止中は進まない
 *
 * 時計は「ふみきり星（1問だけの core / review / hard）」の間だけ止まる。それ以外の問題では進むが、
 * 時間の圧をかけてよい問題（item.timed。ARCHITECTURE 11.1-3）でなければ、着地もギアの減速もしない（ただよって待つ）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var T, L, tx, Sfx, Fx, UI, P;

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function median(a) {
    if (!a.length) return null;
    var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }

  var S = {
    scene: 'title',
    profile: null, save: null, flow: null,
    gt: 0,                       // ゲーム内の時刻（ms）
    item: null, judge: null,
    shownAt: 0, firstKeyAt: null, lastKeyAt: 0, idleFrom: 0, inputGt: 0,
    pausedInProblem: false, revealed: false, assisted: false, nudged: false, charmUsedHere: false, gearCut: false,
    guardUntil: 0,               // これより前（now）は入力を受けない
    clockMs: 0, phase: 'main', clockStopped: false,
    gear: 1, grains: 0, landGt: 0, stallGt: 0, drainFrom: 0,
    charm: true, sinceMiss: 0, combo: 0,
    alt: 0, camAlt: 0, camK: 6.5,
    chainSum: 0, chainClean: true, chainLen: 0,
    over: null,                  // { n, total, left }（延長フライト）
    ending: 0,                   // ラストジャンプの残り（ms）
    slow: 1,                     // 演出の時間の進み方（ラストジャンプのスローモーション）
    stats: null,
    series: [], ghost: null, ghostAlt: 0, ghostAhead: false, passCool: 0,
    zoneIdx: 0,
    plats: [],                   // 足場 { alt, type, dip, pop, born }
    ch: { y: 0, mode: 'stand', t0: 0, y0: 0, yA: 0, H: 0.2, apexMs: 500, landMs: 1000, hover: false, sy: 1, sv: 0, crouch: 0, rot: 0, spin: 0, vy: 0, big: 0,
      x: 0, x0: 0, xT: 0, side: 1, kickGt: -1e9, kickAmp: 0, onStar: false, starIn: false },
    drift: 0, driftV: 0,         // 飛んでいる間、遠くの雲が流れつづける量（px）
    cruise: 0, windX: 0,         // 星にのって横へすべっている度合い（0〜1）と、雲が横へ流れた量（px）
    result: null,
    events: [],
  };

  function newStats() {
    return { n: 0, ok: 0, miss: 0, air: 0, gear5Ms: 0, gear3At: null, gear5At: null, maxGear: 1, times: [], grew: null, steps: 0, springs: 0, wallStart: 0, stoppedMs: 0, labelsAir: 0 };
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
    S.nudged = false;
    S.charmUsedHere = false;
    S.gearCut = false;
    S.clockStopped = item.kind === 'step';
    S.stallGt = S.gt + item.par.T * T.STALL_FIRST;
    UI.showProblem(item, mode);
    ev('problem', { key: item.p.key, text: item.p.text, tier: item.p.tier, skill: item.p.skill, kind: item.kind, timed: item.timed, T: item.par.T });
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
    S.gear = 1; S.grains = 0; S.charm = true; S.sinceMiss = 0; S.combo = 0;
    S.alt = 0; S.camAlt = 0; S.camK = 6.5;
    S.chainSum = 0; S.chainClean = true; S.chainLen = 0;
    S.over = null; S.ending = 0; S.slow = 1;
    S.stats = newStats();
    S.series = [0];
    S.ghostAlt = 0; S.ghostAhead = false; S.passCool = 0;
    S.zoneIdx = 0;
    S.drift = 0;
    S.cruise = 0;
    UI.setGear(1);
    UI.setOver(false);
    Fx.clear();
    placeStart();
  }

  // タイトルの「タップしてスタート」→ 待機（1問目が出ている）
  function toReady(now) {
    resetRun();
    S.ghost = S.save.lastRun && S.save.lastRun.series ? S.save.lastRun : null;
    setScene('ready');
    present(S.flow.begin(), 'first', now);
    Sfx.startBgm(1);
    Sfx.calm();
  }

  // 1問目の最初の1文字で、その回が始まる（時計が動き出す）
  function startPlay(now) {
    if (S.scene === 'result') {
      var keep = S.item;
      resetRun();
      S.item = keep;
      UI.hideResult();
    }
    S.ghost = S.save.lastRun && S.save.lastRun.series ? S.save.lastRun : null;
    S.stats.wallStart = now;
    L.startSession(S.profile.learn, Date.now());
    setScene('play');
    Sfx.startBgm(1);
    ev('launch', {});
  }

  // ------------------------------------------------------------------ ギア

  // 着地してからは、ギアの粒がだんだん減る（止まると減速、の前ぶれ）
  function grainsNow() {
    if (!S.item || !S.item.timed || S.item.kind === 'launch' || S.ch.mode !== 'stand' || S.scene !== 'play' || S.over) return S.grains;
    var span = S.stallGt - S.drainFrom;
    if (span <= 0) return S.grains;
    return S.grains * (1 - clamp((S.gt - S.drainFrom) / span, 0, 1));
  }

  function setGear(g, why) {
    g = clamp(g, 1, T.GEAR_MAX);
    if (g === S.gear) return;
    var up = g > S.gear;
    S.gear = g;
    UI.setGear(g);
    if (up) {
      S.stats.maxGear = Math.max(S.stats.maxGear, g);
      if (g >= 3 && S.stats.gear3At == null) S.stats.gear3At = S.clockMs + S.stats.stoppedMs;
      if (g >= 5 && S.stats.gear5At == null) S.stats.gear5At = S.clockMs + S.stats.stoppedMs;
      Sfx.gearUp(g);
      Fx.wave(g >= 5 ? '255,236,150' : '255,255,255');
      UI.gearUp(g, g >= T.GEAR_MAX ? tx.gearMax : tx.gear(g));
    } else {
      Sfx.gearDown(g);
    }
    ev('gear', { gear: g, up: up, why: why || '' });
  }

  function addGrains(n) {
    S.grains += n;
    var need = T.GEAR_NEED[S.gear];
    while (S.gear < T.GEAR_MAX && S.grains >= need) {
      S.grains -= need;
      setGear(S.gear + 1, 'grains');
      need = T.GEAR_NEED[S.gear];
    }
    if (S.gear >= T.GEAR_MAX) S.grains = Math.min(S.grains, 1);
  }

  // ------------------------------------------------------------------ 飛ぶ

  // 次の問題の重さで飛び方を決める：timed なら目安の時間で着地する弧、ふみきり星ならすぐ着地、ほかはただよう
  function launch(next, o) {
    var c = S.ch;
    c.t0 = S.gt;
    c.y0 = c.y;
    c.H = T.AIR_BY_GEAR[S.gear] * (o.big ? 1.18 : o.light ? 0.82 : 1);
    // ふみきりで一気に上がるのは半分まで。残りは「考えている間」に上がりつづける（止まって見せない）
    c.yA = Math.min(Math.max(c.y0 + 0.4 * c.H, 0.5 * c.H), 1.08 * c.H);
    c.hover = false;
    c.onStar = false;
    if (!next) { c.landMs = 900; c.apexMs = 380; }                 // 終わりのラストジャンプ
    else if (next.kind === 'step') {
      // ふみきり星：下りて着地するのではなく、星のほうが足もとへ飛んできて受けとめる（正解のあとに下がる絵にしない）。
      // そのまま星にのって横へすべりながら考える
      c.hover = true; c.onStar = true; c.starIn = false; c.landMs = Infinity; c.apexMs = 600;
    } else if (next.timed) {
      c.landMs = Math.max(T.LAND_MIN_MS, next.par.T * T.LAND_AT);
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
    // 着地する足場（次の問題がふみきり星なら星、次で連鎖を走り切るなら ばね雲）
    var type = !next ? 'cloud' : next.kind === 'step' ? 'star' : next.last ? 'spring' : 'cloud';
    if (S.plats.length) S.plats[S.plats.length - 1].leftGt = S.gt;
    S.plats.push({ alt: S.alt, type: type, dip: 0, pop: 0, born: S.gt, dx: c.xT });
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

  // 高さに使う「問題の重さ」（ms）。HEIGHT_FROM が 'std' なら、その子の記録で動かない標準の時間を使う
  function heightMs(it) {
    if (T.HEIGHT_FROM !== 'std') return it.par.T;
    var p = it.p, n = p.answer && p.answer.keys ? p.answer.keys.length : 1, rest = T.STD_KEY_MS * (n - 1);
    if (it.light) return (S.profile.learn.grade >= 5 ? 1500 : 2200) + rest;
    return (p.targetMs || it.par.T) * T.STD_LOOSE + rest;
  }

  // ------------------------------------------------------------------ 正解

  function correct(now) {
    var it = S.item, p = it.p, j = S.judge, st = S.stats, par = it.par;
    var ms = now - S.shownAt;
    var first = S.scene !== 'play' ? false : st.n === 0;
    var rep = L.report(S.profile.learn, p, {
      ms: ms, firstKeyMs: S.firstKeyAt != null ? S.firstKeyAt - S.shownAt : ms,
      misses: j.misses, revealed: S.revealed, assisted: S.assisted, quickFix: j.quickFix,
      noTime: first || S.pausedInProblem, wrong: j.wrong, now: Date.now(),
    }) || {};
    var rank = rep.rank || null;
    var clean = j.misses === 0 && !S.revealed;
    var inAir = S.ch.mode === 'fly' && !S.ch.onStar;
    var air = st.n > 0 && (inAir || rank === 'S');

    // ---- ギア（粒 = 速さ × 問題の重さ）
    var w = clamp(par.T / T.WEIGHT_BASE_MS, T.WEIGHT_MIN, T.WEIGHT_MAX);
    var rate, speed;
    if (S.revealed) { rate = 0; speed = T.SPEED_REVEALED; }
    else if (j.misses > 0 && !j.quickFix) { rate = T.GRAIN_AFTER_MISS; speed = T.SPEED_AFTER_MISS; }
    else if (it.light) { rate = T.GRAIN_LIGHT; speed = T.SPEED_NORANK; }      // 息つぎ・つなぎの手は速さランクを見ない（記録に数えない手）
    else if (rank) { rate = T.GRAIN[rank]; speed = T.SPEED[rank]; }
    else { rate = T.GRAIN_NORANK; speed = T.SPEED_NORANK; }
    S.grains = grainsNow();
    var gearBefore = S.gear;
    var gained = rate * w;
    // ランチ連鎖は、きれいに答えれば必ずこれだけ入る（2問でギア3。必ず最初に加速を体験させる）。この間は粒も減らない
    var guarded = S.charmUsedHere && j.misses === 1;      // おまもりが身代わりしたミスは、無かったことにする
    if (it.kind === 'launch' && !S.revealed && S.gear < T.LAUNCH_GUARD_GEAR) gained = Math.max(gained, clean || j.quickFix || guarded ? T.LAUNCH_GRAIN_MIN : T.LAUNCH_GRAIN_MIN_MISS);
    addGrains(gained);

    // ---- 高さ（m）= 問題の重さ × ギア倍率 × 速さ
    var m = T.M_PER_SEC * (heightMs(it) / 1000) * T.GEAR_MULT[S.gear] * speed;
    if (S.phase !== 'main') m *= T.SPURT_MULT;
    if (it.kind === 'step') m *= T.STEP_MULT;
    var chainKind = it.kind === 'launch' || it.kind === 'chain';
    if (chainKind) {
      if (it.first) { S.chainSum = 0; S.chainClean = true; S.chainLen = 0; }
      S.chainSum += m;
      S.chainLen++;
      if (!clean) S.chainClean = false;
    } else S.chainLen = 0;
    var spring = chainKind && it.last && !S.revealed;
    var bonus = spring ? S.chainSum * (S.chainClean ? T.SPRING_BONUS_CLEAN : T.SPRING_BONUS) : 0;
    S.alt += m + bonus;

    // ---- 記録
    st.n++;
    if (clean) { st.ok++; S.combo++; S.sinceMiss++; if (!S.charm && S.sinceMiss >= T.CHARM_RECOVER) S.charm = true; }
    if (clean && !first && !S.pausedInProblem && !it.light) st.times.push(ms);
    if (air) st.air++;
    if (it.kind === 'step') st.steps++;
    if (spring) st.springs++;
    if (rep.parBefore && rep.parAfter && rep.parAfter < rep.parBefore) {
      if (!st.grew || rep.parBefore - rep.parAfter > st.grew.before - st.grew.after) st.grew = { skill: p.skill, before: rep.parBefore, after: rep.parAfter };
    }
    // 途中で閉じても、ここまでの学習の記録は残す（1秒後にまとめて書かれる。失敗しても結果のときに書き直す）
    if (st.n % 6 === 0) KG.Store.saveSoon(S.profile);
    ev('correct', { key: p.key, rank: rank, ms: Math.round(ms), misses: j.misses, kind: it.kind, air: air, gain: Math.round(m + bonus), gear: S.gear });
    if (air) ev('airjump', {});

    // ---- 延長フライト：答えるたびに猶予がちぢむ
    var endNow = false;
    if (S.over) {
      S.over.n++;
      if (S.over.n >= T.OVER_MAX) endNow = true;
    }

    // ---- 次の問題（同じフレームで出す。すべり込みの間も打てる）
    var next = null;
    if (!endNow) {
      next = S.flow.next({ phase: S.phase, misses: j.misses, revealed: S.revealed, noStep: st.stoppedMs >= T.STOP_BUDGET_MS });
      S.flow.refresh(next);
    }

    // ---- 演出（入力は止めない）
    S.landNote = Sfx.landNote(S.combo);
    S.camK = spring ? 3.6 : it.kind === 'step' ? 4.6 : 6.5;
    launch(next, { big: spring || it.kind === 'step', light: it.light, air: inAir });
    Sfx.launch({ combo: S.combo, gear: S.gear, rank: rank, light: it.light, air: air, over: S.over ? S.over.n : 0 });
    if (spring) { Sfx.spring(); ev('spring', { bonus: Math.round(bonus) }); }
    else if (it.kind === 'step' && clean) { Sfx.stepJump(); ev('stepjump', {}); }
    UI.correct({
      item: it, rank: rank, ms: ms, clean: clean, air: air, inAir: inAir, spring: spring, step: it.kind === 'step',
      gain: m + bonus, bonus: bonus, grains: gained, gearUp: S.gear > gearBefore, showAir: air && st.labelsAir++ < 2,
      over: !!S.over, overN: S.over ? S.over.n : 0,
    });

    if (endNow) { endPlay(now, 'max'); return; }

    if (S.over) {
      S.over.total = next.par.T * Math.max(T.OVER_GRACE_MIN, T.OVER_GRACE * Math.pow(T.OVER_SHRINK, S.over.n));
      S.over.left = S.over.total;
    }
    present(next, next.p.chain && !next.first && p.answer.text === next.p.chain.from ? 'slide' : 'swap', now);
  }

  // ------------------------------------------------------------------ ミス・助け

  function miss(key, r, now) {
    var st = S.stats, j = S.judge;
    st.miss++;
    ev('miss', { key: key, problemKey: S.item.p.key, expected: r.expected, misses: j.misses });
    // 延長フライトはミスで終わる（おまもりが守ったときは続く）。終わるときは「おしい」の音もゆれも出さず、
    // そのままラストジャンプへ（下がる音で終わらせない。いちばん気持ちいい所で終わる）
    if (S.over && !(S.charm && j.misses === 1)) {
      S.sinceMiss = 0;
      S.combo = 0;
      UI.missEnd(key);
      endPlay(now, 'miss');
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
      if (j.misses === 1 || (S.charmUsedHere && j.misses === 2)) {
        S.grains = 0;                              // 1回目：粒が空になるだけ
        UI.msg(tx.miss, 'miss');
      } else if (!S.gearCut) {
        S.gearCut = true;                          // 同じ問題で2回目：ギア −1（ランチ連鎖の間は落とさない）
        S.grains = 0;
        if (S.item.kind !== 'launch') setGear(S.gear - 1, 'miss');
      }
    }
    if (j.misses >= 2 && !S.revealed) reveal();
    if (S.revealed) UI.hint(j.expected);
  }

  function reveal() {
    S.revealed = true;
    UI.reveal();
    UI.hint(S.judge.expected);
    UI.msg(tx.reveal, 'miss');
    Sfx.reveal();
    ev('reveal', { key: S.item.p.key });
  }

  // ------------------------------------------------------------------ キー入力（pointerdown と同じティックで呼ばれる）

  function accepting(now) {
    return !!S.item && !!S.judge && (S.scene === 'ready' || S.scene === 'play' || S.scene === 'result') &&
      !P.paused && now >= S.guardUntil && now >= S.judge.ignoreUntil && !S.judge.done;
  }

  function onKey(key) {
    var now = performance.now();
    var open = accepting(now);
    ev('key', { key: key, accepted: open });
    if (!open) return;
    S.inputGt = S.gt;
    var j = S.judge, r = j.press(key, now);
    switch (r.status) {
      case 'ok':
        if (S.scene !== 'play') startPlay(now);
        if (S.firstKeyAt == null) S.firstKeyAt = now;
        S.lastKeyAt = now;
        S.idleFrom = S.gt;
        S.stallGt = S.gt + S.item.par.T * T.STALL_FIRST;
        S.drainFrom = S.gt;
        UI.typed(j, key);
        if (r.done) {
          UI.streak(key);
          correct(now);
        } else {
          Sfx.key(r.index);
          S.ch.crouch = Math.min(1, j.count / 3);
          if (S.revealed || S.assisted) UI.hint(j.expected);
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
        // 分数の打ち方のまちがい（ミスにしない。ギアも減らさない）
        UI.typed(j, key);
        UI.msg(tx.form, 'soft', 1000);
        if (r.expected != null) UI.hint(r.expected);
        Sfx.soft();
        ev('form', { reason: r.reason });
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ 終わり → 結果

  function endPlay(now, why) {
    var st = S.stats, sv = S.save, prof = S.profile;
    S.item = null;
    S.judge = null;
    S.over = null;
    UI.clearProblem();
    UI.setGrace(null);
    UI.setOver(false);
    setScene('result');
    S.ending = 1250;
    S.slow = 0.38;
    // ラストジャンプ：いちばん気持ちいい所で終わる
    S.camK = 3;
    launch(null, { big: true });
    Sfx.lastJump();
    UI.lastJump();
    ev('finisher', { why: why });

    var alt = Math.round(S.alt);
    var ghostAlt = S.ghost ? Math.round(S.ghost.alt) : null;
    var best = sv.best || 0;
    var med = median(st.times);
    S.series.push(alt);
    S.result = {
      alt: alt, n: st.n, ok: st.ok, miss: st.miss, medMs: med, ghost: ghostAlt, best: best, newBest: alt > best && best > 0,
      grew: st.grew, air: st.air, gear5Sec: st.gear5Ms / 1000, maxGear: st.maxGear,
    };
    ev('result', { n: st.n, ok: st.ok, miss: st.miss, score: alt, alt: alt, avgMs: med, air: st.air, gear5Sec: Math.round(st.gear5Ms / 100) / 10,
      gear3At: st.gear3At, gear5At: st.gear5At, wallMs: Math.round(now - st.wallStart), stoppedMs: Math.round(st.stoppedMs), why: why });

    // 保存（さっきの じぶん＝この回の高度の時系列）
    try {
      L.endSession(prof.learn, Date.now());
      var entry = { t: Date.now(), game: 'nobori', n: st.n, ok: st.ok, avgMs: med ? Math.round(med) : null, score: alt };
      var run = { alt: alt, series: S.series.slice(0, 180), t: Date.now() };
      var apply = function (pr) {
        var g = KG.Store.game(pr, 'nobori', NB.SAVE_DEFAULTS);
        g.plays = (g.plays || 0) + 1;
        g.lastRun = run;
        if (alt > (g.best || 0)) { g.best = alt; g.bestRun = run; }
        g.total = Math.round((g.total || 0) + alt);
        KG.Store.logSession(pr, entry);
        return g;
      };
      S.save = apply(prof);
      if (KG.Store.save(prof) === false && KG.Store.lastError && KG.Store.lastError.message === 'stale') {
        // ほかのタブが同じ人のデータを書きかえていた：読み直して、この回の結果だけ足す
        var fresh = KG.Store.load(prof.id, { fresh: true });
        if (fresh) { S.profile = fresh; S.save = apply(fresh); KG.Store.save(fresh); NB.onProfile && NB.onProfile(fresh); }
      }
    } catch (e) { console.warn('ほしのぼり: 保存に失敗', e); }
    Sfx.calm();
  }

  // ラストジャンプが終わったら、結果と「次の回の1問目」を出す
  function showResult(now) {
    S.slow = 1;
    S.ghost = S.save.lastRun;
    var r = S.result;
    var near = nearest(r);
    UI.showResult(r, near);
    Sfx.result(r.ghost != null ? r.alt >= r.ghost : true);
    S.flow = NB.Flow.create({ L: L, learn: S.profile.learn, tune: T, rng: S.rng, now: function () { return Date.now(); } });
    S.guardUntil = now + T.RESULT_GUARD_MS;
    // 結果のあいだは雲の上で待つ（高度はそのまま見せておく）
    present(S.flow.begin(), 'first', now);
  }

  // 「あと少し」を1行だけ（いちばん近いもの）
  function nearest(r) {
    var cands = [], i, z;
    if (r.ghost != null && r.alt < r.ghost) cands.push({ d: r.ghost - r.alt + 1, text: tx.nearGhost(r.ghost - r.alt + 1) });
    if (r.best > r.alt) cands.push({ d: r.best - r.alt + 1, text: tx.nearBest(r.best - r.alt + 1) });
    for (i = 0; i < T.ZONES.length; i++) {
      z = T.ZONES[i];
      if (z.from > r.alt) { cands.push({ d: z.from - r.alt, text: tx.nearZone(z.from - r.alt, tx.zones[z.id]) }); break; }
    }
    cands.sort(function (a, b) { return a.d - b.d; });
    return cands.length ? cands[0].text : '';
  }

  // ------------------------------------------------------------------ 毎フレーム

  function update(dt, now) {
    var dms = dt * 1000, c = S.ch, i;
    S.gt += dms;
    var fdt = dt * S.slow;        // 飛び方・エフェクトの時間（スローモーション）

    if (S.scene === 'play' && S.item) {
      var it = S.item, j = S.judge;
      // ---- 時計（ふみきり星の間は止まる）
      if (!S.clockStopped) {
        var before = S.clockMs;
        S.clockMs += dms;
        if (Math.floor(S.clockMs / 1000) > Math.floor(before / 1000)) S.series.push(Math.round(S.alt));
        if (S.phase === 'main' && S.clockMs >= (T.PLAY_SEC - T.SPURT_SEC) * 1000) {
          S.phase = 'spurt';
          Sfx.spurt();
          UI.banner(tx.spurt, 'spurt');
          ev('rush', { phase: 'spurt' });
        }
        if (S.phase !== 'over' && S.clockMs >= T.PLAY_SEC * 1000) {
          S.phase = 'over';
          S.over = { n: 0, total: it.par.T * T.OVER_GRACE, left: it.par.T * T.OVER_GRACE };
          Sfx.overtime();
          UI.setOver(true);
          Fx.wave('255,170,120');
          ev('rush', { phase: 'over' });
        }
      } else S.stats.stoppedMs += dms;
      if (S.gear >= T.GEAR_MAX) S.stats.gear5Ms += dms;

      // ---- 延長フライトの猶予（式バーの下の細い光の線）
      if (S.over) {
        S.over.left -= dms;
        UI.setGrace(clamp(S.over.left / S.over.total, 0, 1));
        // 打っている最中には終わらせない
        if (S.over.left <= 0 && now - S.lastKeyAt >= T.SWAP_QUIET_MS) { endPlay(now, 'timeout'); return; }
      } else if (it.timed && it.kind !== 'launch' && S.gt >= S.stallGt) {
        // ---- 止まると減速（時間の圧をかけてよい問題だけ）
        S.grains = 0;
        S.stallGt += it.par.T * T.STALL_NEXT;
        S.drainFrom = S.gt;
        if (S.gear > 1) setGear(S.gear - 1, 'stall');
      }

      // ---- 固まったときの助け
      var idle = S.gt - S.idleFrom;
      if (!S.assisted && !S.revealed && idle >= it.par.assistAt) {
        S.assisted = true;
        UI.hint(j.expected);
        ev('assist', { key: it.p.key });
      }
      if (!S.revealed && idle >= it.par.revealAt) reveal();
      if (!S.nudged && typeof j.nudge === 'function') {
        var k = j.nudge(now);
        if (k) { S.nudged = true; UI.hint(k); }
      }
      // ---- 20 秒さわらなければ一時停止（記録を汚さない）
      if (S.gt - S.inputGt >= T.IDLE_PAUSE_MS) { NB.Game.pause('idle'); return; }

      // ---- ゴースト（時計と同じ時間で登る）
      if (S.ghost) {
        var gs = S.ghost.series, gi = S.clockMs / 1000, g0 = Math.floor(gi);
        S.ghostAlt = g0 >= gs.length - 1 ? gs[gs.length - 1] : gs[g0] + (gs[g0 + 1] - gs[g0]) * (gi - g0);
        S.passCool -= dms;
        var ahead = S.alt > S.ghostAlt + 2;
        if (ahead && !S.ghostAhead && S.passCool <= 0 && S.clockMs > 4000) {
          S.passCool = 6000;
          Sfx.passed();
          Fx.wave('190,255,220');
          UI.banner(tx.passed, 'pass');
          ev('pass', {});
        }
        S.ghostAhead = ahead;
      }
    }

    // ---- ラストジャンプ → 結果
    if (S.ending > 0) {
      S.ending -= dms;
      if (S.ending <= 0) { S.ending = 0; showResult(now); }
    }

    // ---- 飛ぶ・着地
    if (c.mode === 'fly') {
      var t = (S.gt - c.t0);
      if (S.slow !== 1) { c.t0 += dms * (1 - S.slow); t = S.gt - c.t0; }
      var y1 = flightY(c, t);
      c.vy = (y1 - c.y) / Math.max(dt, 0.001);
      c.y = y1;
      // 足場から足場へ、横にも跳びうつる（弧に見える）
      var hx = clamp(t / T.HOP_MS, 0, 1);
      c.x = c.x0 + (c.xT - c.x0) * (1 - (1 - hx) * (1 - hx));
      if (c.onStar && !c.starIn && t >= T.STAR_CATCH_MS) {
        // 星が足もとに届いた（着地のかわり）
        c.starIn = true;
        c.sv -= 2.4;
        Sfx.land({ note: S.landNote });
        UI.landed('star');
        ev('land', { star: true });
      }
      if (!c.hover && t >= c.landMs) land();
    } else { c.vy = 0; c.x = c.xT; }
    // 立って待っている間は、その場で小さくはずむ（遊んでいる間は速く、待機・結果ではゆっくり）
    if (c.mode === 'stand') {
      S.idleT = (S.idleT || 0) + dms;
      var beat = S.scene === 'play' ? (S.clockStopped ? 900 : 620) : 1100;
      if (S.idleT >= beat) { S.idleT = 0; c.sv -= S.scene === 'play' && !S.clockStopped ? 2.6 : 1.7; }
    } else S.idleT = 0;
    // つぶれ・のび（ばね）。打っている間は一段しゃがむ
    var target = 1 - 0.1 * c.crouch;
    c.sv += ((target - c.sy) * 260 - c.sv * 15) * fdt;
    c.sy = clamp(c.sy + c.sv * fdt, 0.55, 1.5);
    if (c.crouch > 0 && (!S.judge || S.judge.count === 0)) c.crouch = Math.max(0, c.crouch - dt * 6);
    if (c.spin > 0) c.spin = Math.max(0, c.spin - fdt * 2.2);

    // ---- カメラ（世界が下へ流れる量＝実際に登った m）
    var prev = S.camAlt;
    S.camAlt += (S.alt - S.camAlt) * (1 - Math.exp(-fdt * S.camK));
    if (S.alt - S.camAlt < 0.05) S.camAlt = S.alt;
    S.scrollM = S.camAlt - prev;
    // 時間を絵にする：上がっている間は雲が下へ流れつづけ、落ちはじめると上へ流れ（＝そろそろ着地）、着地すると止まる
    var want = 0;
    if (c.mode === 'fly') {
      var vyS = S.driftVy = (S.driftVy || 0) + (c.vy - (S.driftVy || 0)) * (1 - Math.exp(-dt * 6));     // ゆれ（floatBob）はならす
      if (c.hover) want = 0;                                      // ただよって待つ間は、横へすべる（下の cruise）
      else if (vyS < -0.015) want = Math.max(-150, vyS * 700);
      else want = 26 + 12 * S.gear + Math.min(160, Math.max(0, vyS) * 420);
    } else {
      S.driftVy = 0;
    }
    S.driftV += (want - S.driftV) * (1 - Math.exp(-dt * 3));
    S.drift += S.driftV * fdt;
    // 時計が止まっている・重い問題を考えている間：星にのって横へすべる（雲が横に流れつづける。高さは変えない＝うそをつかない）
    var cr = 0;
    if (S.scene === 'play' && S.item) {
      if (S.clockStopped && (c.mode === 'stand' || c.starIn)) cr = 1;
      else if (c.mode === 'fly' && c.hover && !c.onStar && S.gt - c.t0 > 500) cr = 0.75;
    }
    S.cruise += (cr - S.cruise) * (1 - Math.exp(-dt * (cr > S.cruise ? 2.2 : 5)));
    S.windX += (T.WIND_PX + S.cruise * T.CRUISE_PX) * fdt;
    for (i = 0; i < S.plats.length; i++) {
      var pl = S.plats[i];
      if (pl.dip > 0) pl.dip = Math.max(0, pl.dip - dt * 5);
      if (pl.pop > 0) pl.pop = Math.max(0, pl.pop - dt * 3);
    }
    // ---- 高度ゾーンに入った
    var zi = 0;
    for (i = 0; i < T.ZONES.length; i++) if (S.camAlt >= T.ZONES[i].from) zi = i;
    if (zi > S.zoneIdx) {
      S.zoneIdx = zi;
      if (S.scene === 'play') { UI.banner(tx.zoneIn(tx.zones[T.ZONES[zi].id]), 'zone'); Fx.wave('255,255,255'); ev('zone', { zone: T.ZONES[zi].id }); }
    }
  }

  // ------------------------------------------------------------------ 一時停止

  var pausedAt = 0;
  function onPause(reason) {
    pausedAt = performance.now();
    if (S.scene === 'play') {
      S.sceneBefore = 'play';
      if (reason !== 'nobori') P.pause('nobori');       // 画面が戻っても、ボタンを押すまで止めておく
      setScene('pause');
      Sfx.pause();
    }
    ev('pause', { reason: reason });
  }
  function onResume(reason) {
    var d = pausedAt ? performance.now() - pausedAt : 0;
    pausedAt = 0;
    // 考えた時間に入れない
    S.shownAt += d;
    if (S.firstKeyAt != null) S.firstKeyAt += d;
    if (S.lastKeyAt) S.lastKeyAt += d;
    S.guardUntil = Math.max(S.guardUntil, performance.now() + 350);
    if (S.item) S.pausedInProblem = true;
    S.inputGt = S.gt;
    if (S.scene === 'pause') { setScene(S.sceneBefore || 'play'); Sfx.resume(); }
    ev('resume', { reason: reason });
  }

  // ------------------------------------------------------------------ 公開

  NB.SAVE_DEFAULTS = { v: 1, plays: 0, best: 0, total: 0, bestRun: null, lastRun: null, chara: '' };

  NB.Game = {
    S: S,
    init: function (o) {
      T = NB.Tune; L = KG.Learn; Sfx = NB.Sfx; Fx = NB.Fx; UI = NB.UI; P = KG.Platform;
      S.profile = o.profile;
      tx = NB.Text.get(o.profile.grade);
      S.save = KG.Store.game(o.profile, 'nobori', NB.SAVE_DEFAULTS);
      S.rng = o.rng || null;
      S.flow = NB.Flow.create({ L: L, learn: o.profile.learn, tune: T, rng: S.rng, now: function () { return Date.now(); } });
      S.stats = newStats();
      placeStart();
      P.onPause(onPause);
      P.onResume(onResume);
      ev('scene', { scene: 'title' });
    },
    start: function () { if (S.scene === 'title') toReady(performance.now()); },
    onKey: onKey,
    update: update,
    accepting: accepting,
    grainsNow: grainsNow,
    pause: function (why) { if (S.scene === 'play') { P.pause('nobori'); ev('autopause', { why: why || '' }); } },
    resume: function () { P.resume('nobori'); },
    quit: function () {
      try { if (S.scene === 'play' || S.scene === 'pause') L.endSession(S.profile.learn, Date.now()); KG.Store.save(S.profile); } catch (e) { /* 移動は止めない */ }
      Sfx.stopBgm(0.2);
      P.resume('nobori');
      P.go('../index.html');
    },
    // テスト用フック（ARCHITECTURE 7章）
    hook: function () {
      var now = performance.now(), it = S.item, st = S.stats || newStats();
      return {
        scene: S.scene,
        player: S.profile ? S.profile.id : null,
        problem: it ? {
          key: it.p.key, text: it.p.text, keys: it.p.answer.keys.slice(), tier: it.p.tier, review: !!it.p.review, skill: it.p.skill,
          revealed: S.revealed, shownAt: S.shownAt, timed: !!it.timed,
        } : null,
        typed: S.judge ? S.judge.count : 0,
        accepting: accepting(now),
        stats: {
          n: st.n, ok: st.ok, miss: st.miss, combo: S.combo, score: Math.round(S.alt), alt: Math.round(S.alt), gear: S.gear,
          timeLeft: Math.max(0, Math.round((T.PLAY_SEC * 1000 - S.clockMs) / 100) / 10), clockStopped: S.clockStopped,
          overtime: !!S.over, chainLen: S.chainLen, air: st.air, gear5Sec: Math.round(st.gear5Ms / 100) / 10,
        },
      };
    },
  };
})();
