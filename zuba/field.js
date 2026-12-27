/*
 * ズバッと！ほしがえし — 戦場の中身（モクモクの群れ・主人公・武将・空の星）
 * 絵は描かない（render.js）。計算の正解・不正解も知らない（game.js が strike などを呼ぶ）。
 * 群れは「列（lane）」ごとの行列：先頭は前線で止まり、後ろは前の1体の後ろに並ぶ。先頭が吹き飛ぶと後ろが走って埋める。
 * x は 0〜1（左端〜右端）、z は 0〜1（奥〜手前）。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var Tune = ZB.Tune;
  var Fx = ZB.Fx;
  var F = (ZB.Field = {});

  var WALK = 0, WAIT = 1, SQUASH = 2, FLY = 3;
  var SPAWN_X = -0.09;
  var lanes = (F.lanes = []);
  var fliers = (F.fliers = []);  // 打たれて列を離れたモクモク
  var free = [];
  var stagger = [];
  var flinchUntil = 0;

  F.W = 625; F.H = 768; F.u = 1; F.hz = 330; F.G = 438;
  F.simT = 0; F.rt = 0;
  F.front = Tune.front0;         // 0〜1（game.js が決める）
  F.arena = false;               // 一騎打ち：群れがさがって見ている
  F.hush = false;                // にげ武将との一騎打ち：群れが一歩引く
  F.dense = false;               // 大乱戦：密度最大
  F.marching = false;            // 群れが迫っている間だけ足ぶみが速い
  F.gust = 0;                    // 旗がはためく強さ（考えている間の「ため」）
  F.danger = 0; F.dangerA = 0; F.dangerE = 0; F.dangerPulse = 0;   // 前線が主人公のそばまで来た（game.js の dangerTick）：0/1・いまの強さ・なめらかにした強さ・来た瞬間の光
  var holeUntil = 0;             // 一撃の穴が残っている時刻（戦場の時間）
  F.leaving = [];                // 去っていく武将（倒れた・逃げた）。次の武将が出てきても、最後まで描く
  F.runners = [];                // 逃げていく覆面のモクモク・駆け抜ける なかま
  F.mix = [0.62, 0.17, 0.13, 0.08];
  F.night = 0; F.dawn = 0; F.nightT = 0; F.dawnT = 0;
  F.boss = null;
  F.sky = { stars: [], seq: 0 };
  F.alive = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  F.gy = function (z) { return F.hz + (0.13 + 0.71 * z) * F.G; };       // 地面の y（px）
  F.sc = function (z) { return 0.6 + 0.4 * z; };                        // 奥ほど小さい
  F.frontX = function () {
    var x = Tune.frontX0 + (Tune.frontX1 - Tune.frontX0) * F.front;
    return F.arena ? Math.min(x, Tune.arenaX) : F.hush ? Math.min(x, Tune.nigeX) : x;
  };

  F.resize = function (W, H, u) {
    F.W = W; F.H = H; F.u = u;
    F.hz = Math.round(H * Tune.horizon);
    F.G = H - F.hz;
    var h = F.hero;
    if (h) scarfReset(h);
  };

  // ------------------------------------------------------------ モクモク
  function gapOf(m) { return (F.dense ? Tune.mobGapMelee : Tune.mobGap) * F.u * F.sc(m.z) * m.big / F.W; }
  function mobCap() { return F.dense ? Tune.mobMaxMelee : Tune.mobMax; }

  // 敵4種の割合（ステージの設定の mix。main.js が合戦ごとに F.mix に入れる）
  function pickKind(r) { var a = F.mix, i = 0; while (i < 3 && r >= a[i]) r -= a[i++]; return i; }

  function addMob(lane, x) {
    var m = free.pop() || {};
    var n = Tune.lanes;
    m.lane = lane;
    m.z = clamp((lane + 0.5 + rnd(-0.3, 0.3)) / n, 0.01, 0.99);
    m.x = x;
    m.v = pickKind(Math.random());
    m.big = Math.random() < 0.09 ? 1.32 : Math.random() < 0.3 ? 0.86 : 1;
    m.gap = gapOf(m) * rnd(0.9, 1.25);
    m.ph = rnd(0, 6.28);
    m.spd = rnd(0.8, 1.25);        // 足の速さをばらつかせる（列がそろって縦のすじに見えないように）
    m.amp = 0; m.st = WALK; m.d = 0; m.sq = 0; m.rot = 0; m.jump = 0; m.wave = 0;
    lanes[lane].push(m);
    F.alive++;
    return m;
  }

  function laneLimit(i) { return F.frontX() - stagger[i]; }

  F.reset = function (front) {
    var n = Tune.lanes, i, x, m, mid = (n - 1) / 2;
    for (i = 0; i < lanes.length; i++) while (lanes[i].length) free.push(lanes[i].pop());
    while (fliers.length) free.push(fliers.pop());
    lanes.length = 0;
    F.alive = 0;
    F.front = front == null ? Tune.front0 : front;
    F.arena = false; F.hush = false; F.dense = false; F.marching = false; F.boss = null; F.spawning = true; F.party = 0; F.gust = 0;
    F.leaving.length = 0; F.runners.length = 0;
    F.simT = 0; flinchUntil = 0; holeUntil = 0;
    F.danger = F.dangerA = F.dangerE = F.dangerPulse = 0;
    F.night = F.nightT = 0; F.dawn = F.dawnT = 0;
    F.sky.stars.length = 0; F.sky.seq++;
    slotI = 0;
    for (i = 0; i < n; i++) {
      lanes.push([]);
      var k = (i - mid) / mid;
      stagger[i] = 0.05 * k * k + rnd(0, 0.012);
    }
    for (i = 0; i < n; i++) {                      // 最初から群れがいる
      x = laneLimit(i);
      while (x > SPAWN_X && F.alive < mobCap()) { m = addMob(i, x); x -= m.gap; }
    }
    heroReset();
  };

  function updateMobs(simDt) {
    var u = F.u, i, j, lane, m, prev, target, dx, sp, limit, last, pv;
    var hold = F.simT < flinchUntil ? 0.014 : 0, rushIn = F.simT < holeUntil ? Tune.holeIn : Tune.rushIn;
    for (i = 0; i < lanes.length; i++) {
      lane = lanes[i];
      limit = laneLimit(i) - hold;
      prev = Infinity; pv = 0;
      for (j = 0; j < lane.length; j++) {
        m = lane[j];
        target = Math.min(limit, prev - m.gap);
        dx = target - m.x;
        // 穴があいた直後：先頭の2体だけがたじろいで、すぐには埋めない。その後ろは止まらずに詰めてくる
        // （全員を止めると、連続で打たれたときに群れがやせ細る）
        if (hold && dx > 0 && j < 2) dx = -0.004;
        if (dx > 0.0006) {
          // 前の1体が走っていれば同じ速さでついていく（追いつく速さだけで決めると、走る列がのびて群れが まばらになる）
          sp = Math.max((Tune.walk + Math.min(rushIn, dx * 4.2)) * m.spd, pv);
          sp = Math.min(dx, sp * simDt);
          m.x += sp;
          pv = simDt > 0 ? sp / simDt : 0;
          m.mv = dx > 0.01 ? 2 : 1;
        } else if (dx < -0.0006) {
          m.x += Math.max(dx, -0.45 * simDt);
          m.mv = -1; pv = 0;
        } else { m.mv = 0; pv = 0; }
        prev = m.x;
        // 足ぶみ：走っているときは大きく速く、止まっているときは息をするだけ
        var want = m.mv === 2 ? 1 : m.mv ? 0.7 : F.marching ? 0.5 : 0.12;
        m.amp += (want - m.amp) * Math.min(1, simDt * 7);
        m.ph += simDt * (m.mv === 2 ? 15 : m.mv || F.marching ? 10.5 : 3.4);
        if (m.jump > 0) m.jump = Math.max(0, m.jump - simDt * 3.2);
        if (m.wave > 0) { m.wave -= simDt; if (m.wave <= 0) m.jump = 1; }       // ざわざわの波
      }
      // 左の門から次が流れ込む
      last = lane[lane.length - 1];
      if (F.spawning && F.alive < mobCap() && (!last || last.x - SPAWN_X >= last.gap)) addMob(i, SPAWN_X - (last ? 0 : rnd(0, 0.05)));
    }
    // ざわざわ：止まっている間も、あちこちで1体ずつ はねる（戦場が止まった絵に見えないように）
    if (!F.marching && Math.random() < simDt * 7) {
      lane = lanes[Math.floor(Math.random() * lanes.length)];
      if (lane && lane.length) { m = lane[Math.floor(Math.random() * Math.min(lane.length, 9))]; if (m.jump <= 0) m.jump = 1; }
    }
    // 打たれたモクモク：ぺちゃんこ → 斜め上へ → ぽんっ
    for (i = fliers.length - 1; i >= 0; i--) {
      m = fliers[i];
      if (m.st === WAIT) {
        m.d -= simDt;
        if (m.d <= 0) { m.st = SQUASH; m.d = 0.05; }
      } else if (m.st === SQUASH) {
        m.d -= simDt;
        if (!m.inst) m.sq = 1 - Math.max(0, m.d) / 0.05;
        if (m.d <= 0) {
          m.st = FLY;
          m.px = m.x * F.W; m.py = F.gy(m.z) - 14 * u;
          m.d = m.life;
        }
      } else {
        m.px += m.vx * simDt; m.py += m.vy * simDt;
        m.vy += 1700 * u * simDt;
        m.rot += m.vr * simDt;
        m.fly += simDt;
        m.d -= simDt;
        if (m.d <= 0) {
          popMob(m);
          fliers[i] = fliers[fliers.length - 1]; fliers.pop();
          free.push(m);
        }
      }
    }
  }

  // モクモクが星を吐き出して、白い小雲になる
  function popMob(m) {
    var slot = F.starSlot();
    Fx.pop(m.px, m.py, F.u * F.sc(m.z), (m.seq & 1) === 0);
    Fx.starFly(m.px, m.py, slot.x, slot.y, slot.size, 0);
  }

  // 列の先頭側から n 体えらぶ。bias(lane) が大きい列ほど深く取る
  function pick(n, bias) {
    var idx = [], out = [], i, best, bv, v, m;
    for (i = 0; i < lanes.length; i++) idx[i] = 0;
    while (out.length < n) {
      best = -1; bv = -1e9;
      for (i = 0; i < lanes.length; i++) {
        m = lanes[i][idx[i]];
        if (!m || m.x < -0.04) continue;
        v = m.x + bias(i) + m.gap * 0.3 * Math.sin(m.ph * 7);    // 少しだけ乱して、きれいな線で切れないように
        if (v > bv) { bv = v; best = i; }
      }
      if (best < 0) break;
      out.push(lanes[best][idx[best]++]);
    }
    for (i = 0; i < lanes.length; i++) if (idx[i]) lanes[i].splice(0, idx[i]);
    return out;
  }

  // pw = 一撃の強さ 0〜1（強いほど高く飛ぶ）
  // kk = 飛ぶ速さの倍率（段ごと。小さい一撃は低く短く、大きい一撃は空の上まで広く）
  function launch(m, delay, shape, seq, pw, kk) {
    var u = F.u, k = kk || 1 + 0.3 * (pw || 0), h = kk ? 0.5 + 0.5 * kk : 1;
    // 先頭の波は、当たった瞬間にもう ぺちゃんこ（ヒットストップの間、つぶれて白く光った形で止まる＝「当たった！」の絵）。
    // 後ろは順にずれて つぶれる（将棋倒し）
    m.inst = delay <= 0.07;
    m.st = m.inst ? SQUASH : WAIT;
    m.d = m.inst ? 0.025 + delay : delay;
    m.sq = m.inst ? 1 : 0; m.seq = seq;
    // 地平線をこえて空まで舞い上がる速さ（0.25 秒で 200〜350px）。形ごとに飛ぶ向きを変える
    if (shape === 'thrust') { m.vx = -rnd(520, 940) * u * h; m.vy = -rnd(640, 1180) * u * k; }      // 左へ つきぬける
    else if (shape === 'quake') { m.vx = rnd(-170, 110) * u; m.vy = -rnd(1150, 1650) * u * k; }      // まっすぐ上へ ふき上がる
    else if (shape === 'whirl') { m.vx = rnd(-360, 320) * u; m.vy = -rnd(1020, 1560) * u * k; }      // たつまき：うずを巻いて まき上がる
    else if (shape === 'meteor') { m.vx = rnd(-300, 220) * u; m.vy = -rnd(900, 1450) * u; }
    else if (shape === 'bowl') { m.vx = -rnd(260, 640) * u; m.vy = -rnd(760, 1350) * u; }
    else if (shape === 'all') { m.vx = rnd(-420, 260) * u; m.vy = -rnd(900, 1600) * u; }
    else { m.vx = rnd(-600, 190) * u * h; m.vy = -rnd(820, 1400) * u * k; }                          // おうぎ形に ひろがる
    m.vr = shape === 'whirl' ? rnd(-24, 24) : rnd(-13, 13);
    m.rot = 0;
    m.fly = 0;                     // 飛んでいる時間（大きさの変化に使う）
    m.life = rnd(0.2, 0.34);
    fliers.push(m);
    F.alive--;
  }

  // 一撃：n 体を吹き飛ばす。戻り値 { hit, cx, cy（まとまりの中心 px）, far / near（いちばん左／右の x。0〜1）}
  //   shape: 'sweep' 横なぎ / 'thrust' つきぬけ / 'triple' 三連 / 'quake' 衝撃波 / 'whirl' たつまき / 'meteor' 流星 / 'bowl' 武将の星 / 'all' 総くずれ
  //   o = { delay: 全体を遅らせる秒, pw: 強さ 0〜1, k: 飛ぶ速さの倍率（あれば pw より優先）, tilt: -1〜1（横なぎのとき、奥／手前のどちらを深くえぐるか）}
  F.strike = function (shape, n, o) {
    o = o || {};
    var mid = Math.round(F.hero.z * Tune.lanes - 0.5), L = Tune.lanes, list, i, m, tilt = o.tilt || 0;
    if (shape === 'thrust' || shape === 'bowl') list = pick(n, function (l) { return -Math.abs(l - mid) * 0.085; });
    else if (shape === 'quake' || shape === 'whirl') list = pick(n, function (l) { return -Math.abs(l - mid) * 0.03; });
    else if (shape === 'meteor' || shape === 'all') list = pickAny(n, shape === 'all');
    else list = pick(n, function (l) { return tilt * (l - mid) * 0.022; });
    var res = { hit: list.length, cx: 0, cy: 0, far: 1, near: 0 };
    if (!list.length) { res.cx = F.frontX() * F.W; res.cy = F.gy(0.5); res.far = F.frontX(); return res; }
    var xmax = -1, xmin = 9, sx = 0, sy = 0, gap = Tune.mobGap * F.u / F.W;
    for (i = 0; i < list.length; i++) { m = list[i]; if (m.x > xmax) xmax = m.x; if (m.x < xmin) xmin = m.x; sx += m.x; sy += F.gy(m.z); }
    for (i = 0; i < list.length; i++) {
      m = list[i];
      var col = (xmax - m.x) / gap, d;
      // 流星：落ちてきた所から順に（0.05〜0.3 秒）
      if (shape === 'meteor') d = rnd(0.05, 0.3);
      // 総くずれ：総大将から外へ波のように。スローモーションの間（戦場の時間で 0.2 秒ほど）に全部が打ち上がる
      else if (shape === 'all') d = 0.01 + Math.abs(m.x - Tune.bossX) * 0.36 + rnd(0, 0.03);
      else if (shape === 'triple') d = Math.floor(m.lane * 3 / L) * 0.075 + col * 0.02;
      else if (shape === 'quake' || shape === 'whirl') d = col * 0.04;
      else if (shape === 'bowl') d = col * 0.035;
      else d = col * 0.03;           // 手前から奥へ、将棋倒しのように
      launch(m, Math.min(0.22, d) + rnd(0, 0.02) + (o.delay || 0), shape, i, o.pw, o.k);
    }
    res.cx = sx / list.length * F.W; res.cy = sy / list.length - 20 * F.u;
    res.far = xmin; res.near = xmax;
    flinchUntil = F.simT + 0.4;
    return res;
  };

  // 群れ全体からばらばらに n 体（流星・総くずれ）
  function pickAny(n, offscreen) {
    var all = [], i, j, lane, out = [], m;
    for (i = 0; i < lanes.length; i++) for (j = 0; j < lanes[i].length; j++) if (offscreen || lanes[i][j].x > -0.03) all.push(lanes[i][j]);
    if (n >= all.length) out = all;
    else {
      for (i = 0; i < n; i++) {                    // 部分的なシャッフル
        j = i + Math.floor(Math.random() * (all.length - i));
        m = all[i]; all[i] = all[j]; all[j] = m;
        out.push(all[i]);
      }
    }
    for (i = 0; i < out.length; i++) out[i].pk = true;
    for (i = 0; i < lanes.length; i++) {
      lane = lanes[i];
      for (j = lane.length - 1; j >= 0; j--) if (lane[j].pk) { lane[j].pk = false; lane.splice(j, 1); }
    }
    return out;
  }

  // 一撃の穴を sec 秒のこす。前の穴がまだ残っているうちに次の一撃が来たら、そこは ほかの列が詰めてくるので、短めに
  F.hole = function (sec) { holeUntil = F.simT < holeUntil ? F.simT + sec * 0.5 : F.simT + sec; };

  // 群れが一歩前へ（ミス）／びっくりして跳ねる（武将への一撃）
  F.startle = function (k) {
    for (var i = 0; i < lanes.length; i++) for (var j = 0; j < lanes[i].length; j++) lanes[i][j].jump = Math.min(1, k * rnd(0.6, 1));
  };

  // ざわざわ：群れのはしからはしへ、波のように はねる（考えている間の「ため」）
  F.crowdWave = function () {
    var fx = F.frontX(), i, j, m;
    for (i = 0; i < lanes.length; i++) for (j = 0; j < lanes[i].length && j < 14; j++) { m = lanes[i][j]; m.wave = 0.02 + Math.max(0, fx - m.x) * 1.5 + i * 0.012; }
  };

  // 左の画面外から星だけが飛んでくる（画面にいる数より多く倒したぶん）
  F.extraStars = function (n, delay) {
    for (var i = 0; i < n; i++) {
      var slot = F.starSlot();
      Fx.starFly(-12 * F.u, F.gy(Math.random()) - 20 * F.u, slot.x, slot.y, slot.size, (delay || 0.25) + i * 0.012);
    }
  };

  // ------------------------------------------------------------ 空の星
  function halton(i, b) { var f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
  var slotI = 0;
  // 次に星が入る場所（空にまんべんなく散らばる）
  F.starSlot = function () {
    slotI++;
    var fx = 0.02 + 0.96 * halton(slotI, 2), fy = 0.05 + 0.7 * halton(slotI, 3);   // 山にかからない高さまで
    return { x: fx * F.W, y: fy * F.hz, fx: fx, fy: fy, size: Math.random() < 0.07 ? rnd(7, 9.5) : rnd(3, 5.2) };
  };
  F.landStar = function (s) {
    var sky = F.sky.stars;
    if (sky.length < Tune.skyStarMax) sky.push({ fx: s.x1 != null ? s.x1 / F.W : s.x / F.W, fy: (s.y1 != null ? s.y1 : s.y) / F.hz, size: s.size, big: !!s.big, ph: Math.random() * 6.28 });
  };

  // ------------------------------------------------------------ 主人公
  function heroReset() {
    var h = (F.hero = F.hero || { scarf: [] });
    h.x = Tune.heroX; h.z = Tune.heroZ;
    h.swing = -1; h.shape = 'sweep'; h.charge = 0; h.recoil = 0; h.lunge = 0; h.angle = -1.05; h.victory = 0; h.bob = 0; h.glow = 1;
    h.focus = 0; h.focusPulse = 0; h.power = 0; h.powerA = 0; h.powerPulse = 0;
    scarfReset(h);
  }
  function scarfReset(h) {
    var u = F.u, k = Tune.heroH * u / 150, ax = h.x * F.W + ZB.Art.heroNeck.x * k, ay = F.gy(h.z) + ZB.Art.heroNeck.y * k, i;
    h.scarf.length = 0;
    for (i = 0; i < 8; i++) h.scarf.push({ x: ax + i * 9 * u, y: ay + i * 2 * u, vx: 0, vy: 0 });
  }
  // 武器の角度（ラジアン。右が0、上が−π/2）。振りは「当たった瞬間」の形から始める
  var SWINGS = {
    sweep: { a0: -2.5, a1: -3.75, lunge: -16, d: 0.13 },
    sweepUp: { a0: -3.9, a1: -2.7, lunge: -18, d: 0.13 },      // 下からすくい上げる
    sweepDown: { a0: -2.2, a1: -3.6, lunge: -20, d: 0.12 },    // 上から切りおろす
    thrust: { a0: -3.14, a1: -3.14, lunge: -58, d: 0.1 },
    triple: { a0: -2.3, a1: -4.0, lunge: -14, d: 0.24 },
    quake: { a0: -3.3, a1: -4.25, lunge: -8, d: 0.1 },
    meteor: { a0: -1.75, a1: -1.5, lunge: 0, d: 0.12 },
    jab3: { a0: -3.14, a1: -3.14, lunge: -50, d: 0.24 },       // やりの三段づき
    fan: { a0: -1.9, a1: -4.0, lunge: -10, d: 0.15 },          // 大うちわを大きく あおぐ
  };
  // v = 同じ形の中での ふり方のちがい（0 / 1 / 2）
  F.heroSwing = function (shape, v) {
    var h = F.hero;
    if (shape === 'sweep' && v) shape = v === 1 ? 'sweepUp' : 'sweepDown';
    h.shape = SWINGS[shape] ? shape : 'sweep';
    h.swing = 0; h.charge = 0; h.recoil = 0;
  };
  F.heroCharge = function (n) { F.hero.charge = n; };
  // 大筆に光がたまっていく（考えている間の「ため」。残り時間ではなく、たまる絵）。k = 0 で消す、それ以外は足す
  F.heroFocus = function (k) { var h = F.hero; if (!k) { h.focus = 0; h.focusPulse = 0; } else { h.focus = Math.min(1, h.focus + k); h.focusPulse = 1; } };
  // 頭の上の星の玉（考えるほど大きくなる。idle.js）。n = 段 0〜4。0 で消える
  F.heroPower = function (n) { var h = F.hero; if (n > h.power) h.powerPulse = 1; h.power = n; if (!n) h.powerPulse = 0; };
  // 星の玉の中心と大きさ（px）
  F.orbPos = function () {
    var h = F.hero, u = F.u, r = Tune.orbR, a = h.powerA, i = Math.floor(a), R = (r[i] + ((r[i + 1] || r[i]) - r[i]) * (a - i)) * u;
    return { x: h.x * F.W - 6 * u, y: F.gy(h.z) - (Tune.heroH + 22) * u - R * 1.1, r: R };
  };
  F.heroRecoil = function () { F.hero.recoil = 0.26; F.hero.charge = 0; };

  function updateHero(dt, simDt) {
    var h = F.hero, u = F.u, sw, k, i, p, q, dx, dy, d, rest;
    h.bob += simDt;
    if (h.focusPulse > 0) h.focusPulse = Math.max(0, h.focusPulse - dt * 1.8);
    if (h.powerPulse > 0) h.powerPulse = Math.max(0, h.powerPulse - dt * 1.5);
    h.powerA += (h.power - h.powerA) * Math.min(1, dt * (h.power ? 5 : 14));
    if (!h.power && h.powerA < 0.05) h.powerA = 0;
    var guard = F.dangerE;                         // あぶない：足をふんばって、武器を前に構える
    var idle = -1.05 - 0.75 * guard + Math.sin(h.bob * 2.1) * 0.04 + Math.sin(F.rt * 34) * 0.025 * guard - h.charge * 0.13 + (h.charge ? Math.sin(F.rt * 40) * 0.02 : 0);
    if (h.victory) idle = -1.45 + Math.sin(h.bob * 3) * 0.06;
    h.lunge = 0;
    if (h.swing >= 0) {
      sw = SWINGS[h.shape];
      h.swing += simDt;
      if (h.swing < sw.d) {
        k = h.swing / sw.d;
        h.angle = sw.a0 + (sw.a1 - sw.a0) * (1 - (1 - k) * (1 - k));
        if (h.shape === 'triple') h.angle = sw.a0 + (sw.a1 - sw.a0) * (0.5 - 0.5 * Math.cos(k * Math.PI * 3));
        h.lunge = sw.lunge * u * (h.shape === 'jab3' ? 0.35 + 0.65 * Math.abs(Math.sin(k * Math.PI * 3)) : Math.sin(Math.min(1, k * 1.4) * Math.PI * 0.5));
      } else if (h.swing < sw.d + 0.1) {
        h.angle = sw.a1; h.lunge = sw.lunge * u;
      } else if (h.swing < sw.d + 0.36) {
        k = (h.swing - sw.d - 0.1) / 0.26; k = k * k * (3 - 2 * k);
        // 行きと同じ側（頭の上）を通って構えにもどる
        h.angle = sw.a1 + (idle - sw.a1) * k;
        h.lunge = sw.lunge * u * (1 - k);
      } else { h.swing = -1; h.angle = idle; }
    } else if (h.recoil > 0) {
      h.recoil = Math.max(0, h.recoil - simDt);
      k = h.recoil / 0.26;
      h.angle = idle + Math.sin(k * Math.PI) * 0.75;     // はじかれて後ろへ
      h.lunge = Math.sin(k * Math.PI) * 7 * u;
    } else { h.angle = idle; h.lunge = 13 * u * guard; }
    // マフラー：くびに結んだ点の鎖。風は右へ（主人公の後ろへ）
    k = Tune.heroH * u / 150;
    var ax = h.x * F.W + h.lunge + ZB.Art.heroNeck.x * k, ay = F.gy(h.z) + ZB.Art.heroNeck.y * k - (h.victory ? Math.abs(Math.sin(h.bob * 6)) * 10 * u : 0);
    p = h.scarf[0]; p.x = ax; p.y = ay;
    rest = 8.5 * u;
    for (i = 1; i < h.scarf.length; i++) {
      p = h.scarf[i]; q = h.scarf[i - 1];
      p.vx += (150 + Math.sin(F.rt * 5.2 + i * 0.9) * 110) * u * dt;
      p.vy += (40 + Math.cos(F.rt * 7.1 + i * 1.3) * 190) * u * dt;
      p.vx *= 0.9; p.vy *= 0.9;
      p.x += p.vx * dt * 6; p.y += p.vy * dt * 6;
      dx = p.x - q.x; dy = p.y - q.y; d = Math.sqrt(dx * dx + dy * dy) || 1;
      p.x = q.x + dx / d * rest; p.y = q.y + dy / d * rest;
    }
  }

  // ------------------------------------------------------------ 武将（一騎打ち 'duel'・総大将 'gen'・にげ武将 'nige'）
  var SIZE = { duel: 172, gen: 210, nige: 128 };
  // total = たおすまでの問題数（よろいの数）。flag = にげ武将の旗（0 なし / 1 銅 / 2 銀 / 3 金）
  // look = 見た目の名前（art-chars.js の BOSS_LOOK。省くと種類ごとの標準）
  F.bossEnter = function (kind, mark, total, flag, look) {
    var old = F.boss;
    if (old && (old.dying >= 0 || old.flee >= 0)) F.leaving.push(old);       // 去っていく途中の相手は、最後まで描く
    F.boss = {
      kind: kind, art: ZB.Art.makeBoss(kind, mark, flag | 0, look), x: -0.22, tx: kind === 'nige' ? Tune.nigeBossX : Tune.bossX, z: Tune.heroZ + 0.01,
      t: 0, hits: 0, total: total, broken: 0, flinch: 0, stun: false, dying: -1, flee: -1, hop: 0, landed: 0, size: SIZE[kind] || 172,
      charge: 0, pulse: 0, bubble: 0, spin: 0, back: 0, flag: flag | 0, inMs: kind === 'nige' ? 0.6 : 0.95, crack: 0, fly: false,
    };
    ZB.Lords.attach(F.boss, look);                 // 1体ずつちがう見せ場（lords.js）
    if (kind === 'nige') F.hush = true; else F.arena = true;
    return F.boss;
  };
  function breakPlates(b, want) {                  // よろいの部品が大きな破片になって飛ぶ
    var u = F.u, bx = b.x * F.W, by = F.gy(b.z), k = b.size * u / 220, at, n = b.art.plates.length;
    want = Math.min(want, n);
    while (b.broken < want) {
      at = b.art.plateAt[b.broken];
      Fx.shards(bx + at[0] * k, by + at[1] * k, u, 12, 1.7);
      Fx.sparks(bx + at[0] * k, by + at[1] * k, u, 6, 1);
      b.broken++;
    }
  }
  // 1問ぶんの一撃。よろいが割れ、星を n こ吐き出す。spread = 星が出つづける秒数（とどめは長く）
  F.bossHit = function (n, last, spread) {
    var b = F.boss, u = F.u, i, np;
    if (!b) return null;
    np = b.art.plates.length;
    b.hits++;
    b.flinch = 1;
    b.charge = 0; b.bubble = 0; b.crack = 0;       // ためていた力が ふきとぶ
    ZB.Lords.hit(b, !!last);
    b.stomp = -rnd(2.4, 3.4);                      // 打たれた直後は足ぶみしない
    var bx = b.x * F.W, by = F.gy(b.z), k = b.size * u / 220;
    breakPlates(b, last ? np : Math.min(np - 1, Math.round(b.hits / b.total * np)));
    for (i = 0; i < n; i++) {
      var slot = F.starSlot();
      Fx.starFly(bx + rnd(-40, 40) * k, by - rnd(60, 170) * k, slot.x, slot.y, slot.size, rnd(0.02, 0.3 + (spread || 0)));
    }
    Fx.sparks(bx, by - 110 * k, u, 14, 1.2);
    F.startle(1);
    return { x: bx, y: by - 110 * k };
  };
  // 答えの とちゅうの、正しい1字（n = 何字目か）：よろいに ひびが1本入って、破片が少し飛ぶ（さいごの1字の一撃で割れる）
  F.bossChip = function (n) {
    var b = F.boss, u = F.u, k;
    if (!b || b.dying >= 0 || b.flee >= 0 || b.kind === 'nige') return;
    k = b.size * u / 220;
    b.crack = Math.max(b.crack, Math.min(5, n)); b.flinch = Math.max(b.flinch, 0.3);
    Fx.shards(b.x * F.W + rnd(-30, 40) * k, F.gy(b.z) - rnd(70, 130) * k - b.hop, u, 3, 0.8);
  };
  // 連撃を切り上げた：そのぶんのよろいも割る
  F.bossSkip = function (n) { var b = F.boss; if (!b || n <= 0) return; b.hits += n; breakPlates(b, Math.round(b.hits / b.total * b.art.plates.length)); };
  F.bossStun = function () { if (F.boss) { F.boss.stun = true; F.boss.charge = 0; } };
  // 総大将は、目を回したまま空へ飛んでいって星になる（FLY_SEC。とどめのスローモーションの間に ゆっくり うき上がる）
  var FLY_SEC = 0.6;
  F.bossDie = function () { var b = F.boss; if (b) { b.dying = 0; b.fly = b.kind === 'gen'; b.fx = b.x; b.fhop = b.hop; if (b.kind === 'nige') F.hush = false; } };
  // にげ武将が また逃げる（左へ走り去る）
  F.bossFlee = function () { var b = F.boss; if (b) { b.flee = 0; b.stun = false; F.hush = false; Fx.dust(b.x * F.W, F.gy(b.z), F.u, 8, 1.2); } };
  // わざを かえる：ひと回りして、体の色と旗のしるしが変わる（よろいの割れぐあいは そのまま）
  F.bossTurn = function (mark, look) {
    var b = F.boss, u = F.u;
    if (!b || b.dying >= 0 || b.flee >= 0) return;
    b.art = ZB.Art.makeBoss(b.kind, mark, b.flag, look);
    ZB.Lords.turn(b, look);
    b.spin = 1; b.stomp = -rnd(2.4, 3.4);
    Fx.dust(b.x * F.W, F.gy(b.z), u, 10, 1.3);
    Fx.sparks(b.x * F.W, F.gy(b.z) - b.size * u * 0.5, u, 12, 1);
  };
  // 考えている間の「ため」：武将が力をためる（体がふくらみ、光の輪がひろがり、旗がはためく）。気絶中は鼻ちょうちん
  F.bossCharge = function (k) {
    var b = F.boss;
    if (!b || b.dying >= 0 || b.flee >= 0) return false;
    if (b.stun) { b.bubble = b.bubble > 0.75 ? 0.01 : b.bubble + 0.4; b.pulse = 0.5; return true; }
    b.charge = Math.min(1, b.charge + (k || 0.34));
    b.pulse = 1;
    Fx.sparks(b.x * F.W, F.gy(b.z) - b.size * F.u * 0.45, F.u, 7, 0.7);        // 火の粉
    return true;
  };
  F.bossPos = function () {
    var b = F.boss;
    if (!b) return { x: F.frontX() * F.W, y: F.gy(0.5) - 40 * F.u };
    return { x: b.x * F.W, y: F.gy(b.z) - b.size * F.u * 0.5 - b.hop * 0.8 };
  };

  function stepBoss(b, simDt) {
    var u = F.u;
    b.t += simDt;
    if (b.pulse > 0) b.pulse = Math.max(0, b.pulse - simDt * 1.5);
    if (b.spin > 0) b.spin = Math.max(0, b.spin - simDt * 2.6);
    // 主人公に力がたまってくると、じりじり あとずさりする（気絶中は動かない）
    b.back += ((b.stun ? 0 : Math.min(3, F.hero.power)) - b.back) * Math.min(1, simDt * 4);
    if (b.flee >= 0) {                             // ぴょんぴょん はねて、左へ走り去る
      b.flee += simDt;
      b.x -= simDt * (0.5 + b.flee * 1.6);
      b.hop = Math.abs(Math.sin(b.flee * 13)) * 26 * u;
      return b.x > -0.3;
    }
    if (b.x < b.tx - 0.002 && b.dying < 0) {       // ずしん、ずしんと入ってくる
      var prev = Math.sin(Math.min(1, b.t / b.inMs) * Math.PI * 3);
      b.x = -0.22 + (b.tx + 0.22) * Math.min(1, b.t / b.inMs);
      b.hop = Math.abs(prev) * 34 * u;
      var step = Math.floor(Math.min(1, b.t / b.inMs) * 3);
      if (step > b.landed) { b.landed = step; Fx.dust(b.x * F.W, F.gy(b.z), u, b.kind === 'nige' ? 5 : 10, 1.2); Fx.shake(b.kind === 'nige' ? 2 : 5); }
    } else if (b.dying < 0) {
      var own = ZB.Lords.step(b, simDt);           // 大王・武将ごとの動き（true ＝ 下の足ぶみは しない）
      if (!own || b.stun) b.hop = b.stun ? 0 : Math.abs(Math.sin(b.t * 3.2)) * 5 * u;
      // 足ぶみ：ときどき大きくとんで「ずしん」。子どもが考えている間も、にらみ合いが続いて見えるように
      if (!b.stun && !own) {
        if (b.stomp == null) b.stomp = -rnd(2.0, 3.0);
        b.stomp += simDt;
        if (b.stomp >= 0.34) {
          b.stomp = -rnd(2.8, 4.4);
          Fx.dust(b.x * F.W, F.gy(b.z), u, 8, 1.1);
          Fx.shake(2.5);
          F.startle(0.45);
          if (F.onStomp) F.onStomp(b.kind);
        } else if (b.stomp >= 0) b.hop = Math.sin(b.stomp / 0.34 * Math.PI) * 30 * u;
      }
    }
    if (b.flinch > 0) b.flinch = Math.max(0, b.flinch - simDt * 3.4);
    if (b.dying >= 0) {
      b.dying += simDt;
      if (b.fly) {
        var q = Math.min(1, b.dying / FLY_SEC), e = q * q * (3 - 2 * q);
        b.flyK = q; b.x = b.fx + (0.15 - b.fx) * (1 - (1 - e) * (1 - e)); b.hop = b.fhop + (F.gy(b.z) - F.hz * 0.3 - b.fhop) * e;      // 先に左へ、それから上へ（まん中の大きな数字の下に かくれない）
        if (q < 1) { if (Math.random() < simDt * 40) Fx.sparks(b.x * F.W, F.gy(b.z) - b.hop, u, 1, 0.5, ZB.Art.star); return true; }
        // キラン：空の星になる
        Fx.slash({ k: 'ring', d: 0.45, x: b.x * F.W, y: F.hz * 0.3, r0: 10, r1: 190, flat: 1, gold: true });
        Fx.sparks(b.x * F.W, F.hz * 0.3, u, 20, 1.2, ZB.Art.star);
        F.landStar({ x1: b.x * F.W, y1: F.hz * 0.3, size: 17, big: true });
        return false;
      }
      if (b.dying > 0.2) return false;
    }
    return true;
  }
  function updateBoss(simDt) {
    var i;
    if (F.boss && !stepBoss(F.boss, simDt)) F.boss = null;
    for (i = F.leaving.length - 1; i >= 0; i--) if (!stepBoss(F.leaving[i], simDt)) F.leaving.splice(i, 1);
  }

  // ------------------------------------------------------------ 走っていく小さな相手
  // kind: 'nige'（式を持って左の門へ逃げる覆面のモクモク）/ 'peek'（正解したけれど ゆっくりだった式：逃げずに 地面から顔を出して見ていて、手をふって もぐる）/
  //       'friend'（なかま。右から左へ駆け抜ける）/ 'stand'（結果の画面：なかまになった相手が、主人公のとなりで はねている）。sign = 持っている札（スプライト。無くてもよい）
  F.runner = function (kind, x, z, sign, delay) {
    if (F.runners.length >= 14) return;
    F.runners.push({ kind: kind, x: x, z: z, t: -(delay || 0), sign: sign || null, v: kind === 'friend' ? rnd(0.75, 1.0) : 0.5, ph: rnd(0, 6) });
  };
  function updateRunners(simDt) {
    var i, r, u = F.u;
    for (i = F.runners.length - 1; i >= 0; i--) {
      r = F.runners[i];
      r.t += simDt;
      if (r.t < 0 || r.kind === 'stand') continue;
      if (r.kind === 'peek') { if (r.t > 2.1) F.runners.splice(i, 1); continue; }
      r.x -= simDt * (r.kind === 'nige' ? Math.min(0.9, 0.12 + r.t * 0.55) : r.v);   // はじめは ゆっくり（式が読める）、だんだん速く
      if (Math.random() < simDt * 9) Fx.dust(r.x * F.W + 14 * u, F.gy(r.z), u, 1, 0.6);
      if (r.x < -0.12) F.runners.splice(i, 1);
    }
  }

  // ------------------------------------------------------------ 進める
  F.update = function (dt, simDt) {
    F.rt += dt;
    F.simT += simDt;
    updateMobs(simDt);
    updateHero(dt, simDt);
    updateBoss(simDt);
    updateRunners(simDt);
    if (F.gust > 0) F.gust = Math.max(0, F.gust - dt * 0.9);
    F.dangerE += (F.dangerA - F.dangerE) * Math.min(1, dt * 7);
    if (F.dangerPulse > 0) F.dangerPulse = Math.max(0, F.dangerPulse - dt * 1.3);
    if (F.party) {                                 // 夜明け：星を返したモクモクが、白い小雲になって気持ちよさそうに浮かぶ
      F.party -= dt;
      if (F.party <= 0) {
        F.party = 0.22;
        Fx.spawn(ZB.Art.cloudlet, rnd(0.02, 0.78) * F.W, F.gy(Math.random()) - 10 * F.u, rnd(-8, 14) * F.u, rnd(-34, -16) * F.u, rnd(2.4, 3.6), 0.7 * F.u, 1.1 * F.u, 1, 0, 0);
      }
    }
    F.night += (F.nightT - F.night) * Math.min(1, dt * 1.3);
    F.dawn += (F.dawnT - F.dawn) * Math.min(1, dt * 1.1);
  };

  F.MOB = { WALK: WALK, WAIT: WAIT, SQUASH: SQUASH, FLY: FLY };
})();
