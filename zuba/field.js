/*
 * ズバッと！ほしがえし — 戦場の中身（モクモクの群れ・主人公・武将・はた・空の星）
 * 絵は描かない（render.js・render-war.js）。計算の正解・不正解も知らない（game.js / war.js / strike.js が呼ぶ）。
 * 群れは「1つの かたまり（wave）」で、補充しない：waveIn で走りこみ、strike で切られたぶん ほんとうに へる。
 *   列（lane）ごとに、先頭からの距離（m.off）を持つ。切った穴は 次の一撃まで そのまま残り、次の一撃と同時に列が詰まる（regroup）。
 *   だから、連続の画像で見ても「さっき切った穴」と「小さくなっていく かたまり」と「見えてきた地面」がちがう。
 * x は 0〜1（左端〜右端）、z は 0〜1（奥〜手前）。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var Tune = ZB.Tune;
  var Fx = ZB.Fx;
  var F = (ZB.Field = {});

  var WALK = 0, WAIT = 1, SQUASH = 2, FLY = 3;
  var lanes = (F.lanes = []);
  var fliers = (F.fliers = []);  // 打たれて列を離れたモクモク
  var free = [];
  var stagger = [];
  var center = { x: 0.3, z: 0.5 };   // さいごに切った所

  F.W = 625; F.H = 768; F.u = 1; F.hz = 330; F.G = 438;
  F.simT = 0; F.rt = 0;
  F.front = Tune.front0;         // 0〜1（game.js が決める）
  F.arena = false;               // 一騎打ち：群れがさがって見ている
  F.hush = false;                // にげ武将との一騎打ち：群れが一歩引く
  F.marching = false;            // 群れが迫っている間だけ足ぶみが速い
  F.gold = false;                // 「金の群れ」の日
  F.gust = 0;                    // 旗がはためく強さ（考えている間の「ため」）
  F.th = null; F.threatK = 0; F.threatA = 0;      // 「来るぞ」：{ kind: 'charge'|'front'|'boss', t }・進み 0〜1・絵の濃さ
  F.stepOn = false; F.stepA = 0; F.riskOn = false; F.riskA = 0;      // 敵が1歩 来ている（はたが ふるえる）・はたが かたむいている（自分で直せば ふみとどまる）
  F.pinchT = 0; F.pinchA = 0; F.lamps = 0; F.lampT = 9;               // はたが のこり1本：空と はたの光・ともった灯の数（3つで ぎゃくてん）
  F.lastOn = false; F.awayOn = false; F.waitA = 0;                    // さいごの しょうぶ・群れが とりでへ にげこむ・来るぞの輪が 青い（まっている）
  F.poles = [];                  // はた3本 [{ x, z, up, t（たおれて／立ってからの秒）}]
  F.guard = null;                // がんこもの（重い問題のとき、群れから とび出してきて つばぜり合いをする大きな1体）
  F.clashOn = '';                // つばぜり合い：'' | 'guard' | 'boss'
  F.clashA = 0;
  F.gap = 0; F.gapA = 0; F.gapN = 0; F.dash = 9; F.lockT = 0;      // 押し合いの めりはり：はじき合って はなれている残り秒・その絵の濃さ・何回目か・ぶつかり直してからの秒・押し合っている秒
  F.comboT = 0; F.comboA = 0; F.comboPulse = 0;   // れんぞくの段（10・25・50 → 1・2・3）
  F.leaving = [];                // 去っていく武将（倒れた・逃げた）。次の武将が出てきても、最後まで描く
  F.runners = [];                // 逃げていく にげモク・駆け抜ける なかま
  F.help = null;                 // 助けに来た なかま（1合戦に1回）：{ id, guard: はたの前で受けとめる / false = いっしょに押す, t, x, z, out }
  F.pet = { x: 0, y: 0, joy: 0, hop: 0, ph: 0 };      // 相棒（きがえの p）：主人公の うしろを ついてくる
  F.mix = [0.62, 0.17, 0.13, 0.08];
  F.night = 0; F.dawn = 0; F.nightT = 0; F.dawnT = 0;
  F.boss = null;
  F.lureOn = false; F.stepT = 0; F.pushX = 0; F.pushT = 0;            // 敵が寄ってきている（かんたんな式で止まった）・はたが 大きく ゆれる のこり秒・つばぜり合いの2人の 横のずれ（px。いま／めあて。左が 押している）
  F.sky = { stars: [], seq: 0 };
  F.alive = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  F.gy = function (z) { return F.hz + (0.13 + 0.71 * z) * F.G; };       // 地面の y（px）
  F.sc = function (z) { return 0.6 + 0.4 * z; };                        // 奥ほど小さい
  F.frontX = function () {
    var x = Tune.frontX0 + (Tune.frontX1 - Tune.frontX0) * F.front;
    return F.awayOn ? -0.45 : F.arena ? Math.min(x, Tune.arenaX + (F.stepOn ? 0.07 : 0) + (F.lureOn ? 0.13 : 0)) : F.hush ? Math.min(x, Tune.nigeX) : x;
  };

  F.resize = function (W, H, u) {
    F.W = W; F.H = H; F.u = u;
    F.hz = Math.round(H * Tune.horizon);
    F.G = H - F.hz;
    var h = F.hero;
    if (h) scarfReset(h);
  };

  // ------------------------------------------------------------ モクモク
  function gapOf(m) { return Tune.mobGap * F.u * F.sc(m.z) * m.big / F.W; }
  // 敵4種の割合（ステージの設定の mix。main.js が合戦ごとに F.mix に入れる）。5種目は その国だけの敵（F.localRate）
  function pickKind(r) { var a = F.mix, i = 0; if (F.localRate > 0 && Math.random() < F.localRate) return 4; while (i < 3 && r >= a[i]) r -= a[i++]; return i; }
  F.localRate = 0;

  function addMob(lane, x) {
    var m = free.pop() || {}, n = Tune.lanes;
    m.lane = lane;
    m.z = clamp((lane + 0.5 + rnd(-0.3, 0.3)) / n, 0.01, 0.99);
    m.x = x;
    m.v = pickKind(Math.random());
    m.big = Math.random() < 0.09 ? 1.32 : Math.random() < 0.3 ? 0.86 : 1;
    m.gap = gapOf(m) * rnd(0.9, 1.25);
    m.off = 0; m.sleep = false; m.gone = false; m.ship = null; m.tripT = 0;
    m.ph = rnd(0, 6.28);
    m.spd = rnd(0.8, 1.25);        // 足の速さをばらつかせる（列がそろって縦のすじに見えないように）
    m.amp = 0; m.st = WALK; m.d = 0; m.sq = 0; m.rot = 0; m.jump = 0; m.wave = 0; m.wait = 0;
    lanes[lane].push(m);
    F.alive++;
    return m;
  }
  // 列を詰める：先頭からの距離を数え直す（切った穴は、ここで はじめて うまる）
  function regroup() {
    var i, j, lane, o;
    if (ZB.Rules && ZB.Rules.regroup()) return;             // 海の国：船の上の場所のまま
    for (i = 0; i < lanes.length; i++) {
      lane = lanes[i]; o = stagger[i];
      for (j = 0; j < lane.length; j++) { lane[j].off = o; o += lane[j].gap; }
    }
  }
  F.regroup = regroup;

  F.reset = function (front) {
    var n = Tune.lanes, i, mid = (n - 1) / 2, k;
    for (i = 0; i < lanes.length; i++) while (lanes[i].length) free.push(lanes[i].pop());
    while (fliers.length) free.push(fliers.pop());
    lanes.length = 0;
    F.alive = 0;
    F.front = front == null ? Tune.front0 : front;
    F.arena = false; F.hush = false; F.marching = false; F.boss = null; F.party = 0; F.gust = 0; F.gold = false;
    F.stepOn = F.riskOn = F.lastOn = F.awayOn = F.lureOn = false; F.stepT = F.pushX = F.pushT = 0; if (ZB.Pick2) ZB.Pick2.big = null; F.stepA = F.riskA = F.waitA = 0; F.pinchT = F.pinchA = 0; F.lamps = 0; F.lampT = 9;
    F.th = null; F.threatK = F.threatA = 0; F.guard = null; F.clashOn = ''; F.clashA = 0; F.gap = F.gapA = F.gapN = F.lockT = 0; F.dash = 9;
    F.comboT = 0; F.comboA = F.comboPulse = 0;
    F.leaving.length = 0; F.runners.length = 0; F.help = null;
    if (ZB.Show) ZB.Show.reset();
    F.simT = 0;
    F.night = F.nightT = 0; F.dawn = F.dawnT = 0;
    F.sky.stars.length = 0; F.sky.seq++;
    slotI = 0;
    for (i = 0; i < n; i++) {
      lanes.push([]);
      k = (i - mid) / mid;
      stagger[i] = 0.05 * k * k + rnd(0, 0.012);
    }
    F.poles = polesOf(3);
    heroReset();
    if (ZB.Rules) ZB.Rules.reset();
  };
  // タイトル：はじめから大群が立っている
  F.crowd = function (n) { F.waveIn(n, { kind: 'title' }); var i, j; for (i = 0; i < lanes.length; i++) for (j = 0; j < lanes[i].length; j++) lanes[i][j].x = F.frontX() - lanes[i][j].off; };

  // 新しい群れが どどっと走りこむ。n = 数、o = { kind, sleep: ねている（夜の見回り） }
  F.waveIn = function (n, o) {
    var i, lane, L = Tune.lanes, x;
    o = o || {};
    for (i = 0; i < n; i++) { lane = i < L ? i : Math.floor(Math.random() * L); addMob(lane, 0); }
    if (ZB.Rules) ZB.Rules.wave(o.kind);             // 国の決まりの用意（竹・大だて・船に乗せる）
    regroup();
    for (i = 0; i < L; i++) lanes[i].forEach(function (q) {
      x = F.frontX() - q.off;
      if (q.x === 0) { q.x = o.sleep ? x : x - 1.02 - rnd(0, 0.16); q.sleep = !!o.sleep; q.wait = 0; }
    });
    if (!o.sleep && o.kind !== 'title') { Fx.shake(5); F.dustIn = 0.9; }      // 地ひびきと土けむり
  };
  // ねていた群れが とび起きる
  F.wake = function () { lanes.forEach(function (l) { l.forEach(function (m) { if (m.sleep) { m.sleep = false; m.jump = 1; m.wave = rnd(0.01, 0.25); } }); }); };

  function updateMobs(simDt) {
    var u = F.u, i, j, lane, m, dx, sp, fx = F.frontX(), want;
    F.dustIn = Math.max(0, (F.dustIn || 0) - simDt);
    for (i = 0; i < lanes.length; i++) {
      lane = lanes[i];
      for (j = 0; j < lane.length; j++) {
        m = lane[j];
        if (m.wait > 0) { m.wait -= simDt; m.mv = 0; } else {
          dx = fx - m.off - m.x;
          if (dx > 0.0006) {
            sp = Math.min(dx, (Tune.walk + Math.min(Tune.rushIn, dx * 5)) * m.spd * simDt);
            m.x += sp;
            m.mv = dx > 0.02 ? 2 : 1;
            if (F.dustIn > 0 && m.mv === 2 && Math.random() < simDt * 1.1) Fx.dust(m.x * F.W - 12 * u, F.gy(m.z), u, 1, 0.7);
          } else if (dx < -0.0006) { m.x += Math.max(dx, -(F.awayOn ? 0.85 * m.spd : 0.62) * simDt); m.mv = F.awayOn ? 2 : -1; } else m.mv = 0;
        }
        // 足ぶみ：走っているときは大きく速く、止まっているときは息をするだけ
        want = m.sleep ? 0.03 : m.mv === 2 ? 1 : m.mv ? 0.7 : F.marching ? 0.5 : 0.12;
        m.amp += (want - m.amp) * Math.min(1, simDt * 7);
        m.ph += simDt * (m.mv === 2 ? 15 : m.mv || F.marching ? 10.5 : 3.4);
        if (m.tripT > 0) m.tripT = Math.max(0, m.tripT - simDt);
        if (m.jump > 0) m.jump = Math.max(0, m.jump - simDt * 3.2);
        if (m.wave > 0) { m.wave -= simDt; if (m.wave <= 0) m.jump = 1; }       // ざわざわの波
      }
    }
    // ざわざわ：止まっている間も、あちこちで1体ずつ はねる（戦場が止まった絵に見えないように）
    if (!F.marching && Math.random() < simDt * 7) {
      lane = lanes[Math.floor(Math.random() * lanes.length)];
      if (lane && lane.length) { m = lane[Math.floor(Math.random() * Math.min(lane.length, 9))]; if (m.jump <= 0 && !m.sleep) m.jump = 1; }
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
        m.vy += (m.fall ? 2600 : 1700) * u * simDt;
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

  // モクモクが星を吐き出して、白い小雲になる（数字より多く とんだぶんは、小雲だけ）
  function popMob(m) {
    var slot;
    Fx.pop(m.px, m.py, F.u * F.sc(m.z), (m.seq & 1) === 0);
    if (!m.star) return;
    slot = F.starSlot();
    Fx.starFly(m.px, m.py, slot.x, slot.y, slot.size, 0);
  }

  // value(m, tx) が大きい順に n 体えらんで、列から外す
  function pickBy(n, value) {
    var all = [], i, j, lane, m, fx = F.frontX(), out;
    for (i = 0; i < lanes.length; i++) for (j = 0; j < lanes[i].length; j++) { m = lanes[i][j]; m.val = value(m, fx - m.off) + rnd(0, 0.02); all.push(m); }
    if (n < all.length) { all.sort(function (a, b) { return b.val - a.val; }); out = all.slice(0, n); } else out = all;
    for (i = 0; i < out.length; i++) out[i].gone = true;
    for (i = 0; i < lanes.length; i++) { lane = lanes[i]; for (j = lane.length - 1; j >= 0; j--) if (lane[j].gone) { lane[j].gone = false; lane.splice(j, 1); } }
    return out;
  }
  F.pickBy = pickBy;

  // pw = 一撃の強さ 0〜1（強いほど高く飛ぶ）
  // kk = 飛ぶ速さの倍率（段ごと。小さい一撃は低く短く、大きい一撃は空の上まで広く）
  function launch(m, delay, shape, seq, pw, kk, star) {
    var u = F.u, k = kk || 1 + 0.3 * (pw || 0), h = kk ? 0.5 + 0.5 * kk : 1;
    // 先頭の波は、当たった瞬間にもう ぺちゃんこ（ヒットストップの間、つぶれて白く光った形で止まる＝「当たった！」の絵）。
    // 後ろは順にずれて つぶれる（将棋倒し）
    m.inst = delay <= 0.07;
    m.st = m.inst ? SQUASH : WAIT;
    m.d = m.inst ? 0.025 + delay : delay;
    m.sq = m.inst ? 1 : 0; m.seq = seq; m.star = star !== false; m.fall = false; m.sleep = false;
    // 地平線をこえて空まで舞い上がる速さ（0.25 秒で 200〜350px）。形ごとに飛ぶ向きを変える
    if (shape === 'thrust') { m.vx = -rnd(520, 940) * u * h; m.vy = -rnd(640, 1180) * u * k; }      // 左へ つきぬける
    else if (shape === 'quake') { m.vx = rnd(-170, 110) * u; m.vy = -rnd(1150, 1650) * u * k; }      // まっすぐ上へ ふき上がる
    else if (shape === 'whirl') { m.vx = rnd(-360, 320) * u; m.vy = -rnd(1020, 1560) * u * k; }      // たつまき：うずを巻いて まき上がる
    else if (shape === 'meteor') { m.vx = rnd(-300, 220) * u; m.vy = -rnd(900, 1450) * u; }
    else if (shape === 'bowl') { m.vx = -rnd(260, 640) * u; m.vy = -rnd(760, 1350) * u; }
    else if (shape === 'all') { m.vx = rnd(-420, 260) * u; m.vy = -rnd(900, 1600) * u; }
    else if (shape === 'fall') { m.vx = rnd(-90, 90) * u; m.vy = -rnd(120, 320) * u; m.fall = true; }                     // 雲の穴から 下へ おちる
    else { m.vx = rnd(-600, 190) * u * h; m.vy = -rnd(820, 1400) * u * k; }                          // おうぎ形に ひろがる
    m.vr = shape === 'whirl' ? rnd(-24, 24) : rnd(-13, 13);
    m.rot = 0;
    m.fly = 0;                     // 飛んでいる時間（大きさの変化に使う）
    m.life = rnd(0.2, 0.34) * (shape === 'fall' ? 1.3 : 1);
    fliers.push(m);
    F.alive--;
  }
  F.launch = launch;

  // 技の形ごとの「えぐり方」：value が大きい所から とぶ。＋ 三日月にえぐる ／ − 一直線の道 ／ × 3本の道 ／ ÷・たつまき まん中に まるい穴 ／ 流星 4か所の まるい穴
  function carve(shape, tilt) {
    var h = F.hero.z, c = [], i, fx = F.frontX();
    if (shape === 'thrust') return function (m, tx) { return tx * 0.18 - Math.abs(m.z - h - tilt * 0.2); };
    if (shape === 'triple') return function (m, tx) { return tx * 0.18 - Math.min(Math.abs(m.z - 0.14), Math.abs(m.z - 0.5), Math.abs(m.z - 0.86)); };
    if (shape === 'quake' || shape === 'whirl') { center.x = fx - Math.min(0.24, F.alive * 0.0013); center.z = 0.5 + tilt * 0.14; return function (m, tx) { var a = (tx - center.x) * 1.25, b = (m.z - center.z) * 0.62; return -Math.sqrt(a * a + b * b); }; }
    if (shape === 'meteor') { for (i = 0; i < 4; i++) c.push([fx - rnd(0.02, 0.5), rnd(0.1, 0.9)]); return function (m, tx) { var v = -9, q, a, b; for (q = 0; q < 4; q++) { a = tx - c[q][0]; b = (m.z - c[q][1]) * 0.5; v = Math.max(v, -Math.sqrt(a * a + b * b)); } return v; }; }
    if (shape === 'bowl') return function (m, tx) { return tx * 0.5 - Math.abs(m.z - h) * 0.3; };
    return function (m, tx) { var d = m.z - 0.5 - tilt * 0.26; return tx - d * d * 0.75; };
  }

  // 一撃：n 体を吹き飛ばす。戻り値 { hit, cx, cy（まとまりの中心 px）, far / near（いちばん左／右の x。0〜1）}
  //   shape: 'sweep' 横なぎ / 'thrust' つきぬけ / 'triple' 三連 / 'quake' 衝撃波 / 'whirl' たつまき / 'meteor' 流星 / 'bowl' 武将の星 / 'all' ぜんぶ / 'fall' 下へ
  //   o = { delay: 全体を遅らせる秒, pw: 強さ 0〜1, k: 飛ぶ速さの倍率（あれば pw より優先）, tilt: -1〜1, stars: 星を出す数（省くと全部）, carve: えぐる形（省くと shape）, value: 選び方 }
  F.strike = function (shape, n, o) {
    var list, i, m, res, xmax = -1, xmin = 9, sx = 0, sy = 0, gap = Tune.mobGap * F.u / F.W, L = Tune.lanes, d, col;
    o = o || {};
    regroup();                     // 前の穴は、この一撃と いっしょに うまる
    list = pickBy(shape === 'all' ? 9999 : n, o.value || carve(o.carve || shape, o.tilt || 0));
    res = { hit: list.length, cx: 0, cy: 0, far: 1, near: 0 };
    if (!list.length) { res.cx = F.frontX() * F.W; res.cy = F.gy(0.5); res.far = F.frontX(); return res; }
    list.sort(function (a, b) { return b.x - a.x; });
    for (i = 0; i < list.length; i++) { m = list[i]; if (m.x > xmax) xmax = m.x; if (m.x < xmin) xmin = m.x; sx += m.x; sy += F.gy(m.z); }
    for (i = 0; i < list.length; i++) {
      m = list[i];
      col = (xmax - m.x) / gap;
      // 流星：落ちてきた所から順に（0.05〜0.3 秒）
      if (shape === 'meteor') d = rnd(0.05, 0.3);
      // ぜんぶ：大将から外へ波のように。スローモーションの間（戦場の時間で 0.2 秒ほど）に全部が打ち上がる
      else if (shape === 'all') d = 0.01 + Math.abs(m.x - Tune.bossX) * 0.3 + rnd(0, 0.03);
      else if (shape === 'triple') d = Math.floor(m.lane * 3 / L) * 0.075 + col * 0.015;
      else if (shape === 'fall') d = rnd(0.02, 0.16);
      else d = col * 0.028;           // 手前から奥へ、将棋倒しのように
      launch(m, Math.min(0.24, d) + rnd(0, 0.02) + (o.delay || 0), shape, i, o.pw, o.k, o.stars == null || i < o.stars);
    }
    res.cx = sx / list.length * F.W; res.cy = sy / list.length - 20 * F.u;
    res.far = xmin; res.near = xmax;
    return res;
  };

  // 答えの とちゅうの、正しい1字ごとの小さな一撃。つばぜり合いなら ぐいっと押す。ふだんは、いちばん前の1〜2体が ぽんっ
  // big = 分数の下の数を打ちおえて「分の」：半分 できた。一撃らしい三日月を1つ
  F.chip = function (n, clash, big) {
    var u = F.u, h = F.hero, list, m, x, y;
    h.jab = 1;
    if (big) {
      x = F.boss && F.boss.dying < 0 ? F.boss.x * F.W : clash && F.guard ? F.guard.x * F.W : F.frontX() * F.W; y = F.gy(h.z) - 60 * u;
      Fx.slash({ k: 'sweep', d: 0.16, x0: h.x * F.W - 34 * u, y0: y, x1: x - 40 * u, y1: y, size: 170, tall: 1 }); Fx.shake(7); Fx.sparks(x, y, u, 14, 1.2);
      if (F.boss && F.boss.dying < 0) F.boss.flinch = Math.max(F.boss.flinch, 0.6);
    }
    if (clash && F.gap > 0 && !(h.dodge > 0)) { F.gap = 0; F.dash = 0; F.gapA = Math.min(F.gapA, 0.45); }      // はなれて にらみ合っていた：とびこんで ぶつかる
    if (clash) {
      if (F.guard) F.guard.push = Math.min(0.17, F.guard.push + 0.085); else if (F.boss) { F.boss.shove = Math.min(0.17, (F.boss.shove || 0) + 0.085); F.boss.hop = 18 * u; F.bossChip(n); }
      F.pushT = Math.max(-170 * u, Math.min(0, F.pushT) - 58 * u);      // 1字 打つたびに、2人とも 目に見えて 左へ：押し返した
      h.stride = 1;
      x = h.x * F.W - 176 * u; y = F.gy(h.z) - 58 * u;
      Fx.sparks(x, y, u, 12, 1.3); Fx.slash({ k: 'ring', d: 0.24, x: x, y: y, r0: 14, r1: 120, flat: 1, gold: true }); Fx.slash({ k: 'thrust', d: 0.14, x0: x + 120 * u, y0: y, x1: x - 130 * u, size: 34 }); Fx.dust(x - 60 * u, F.gy(h.z), u, 6, 1.3); Fx.shake(5);
      return;
    }
    if (F.boss && (F.boss.kind !== 'nige' || F.clashOn) && F.boss.dying < 0) { F.bossChip(n); return; }
    if (F.alive < 12) return;
    list = pickBy(F.alive > 60 ? 3 : 2, function (q) { return q.x - Math.abs(q.z - h.z) * 0.12; });
    lanes.forEach(function (l) { if (l[0]) { l[0].x -= 0.012; l[0].jump = Math.max(l[0].jump, 0.5); } });      // いちばん前の列が、のけぞって下がる
    m = list[0]; x = m.x * F.W; y = F.gy(m.z) - 24 * u;
    list.forEach(function (q) { launch(q, 0, 'sweep', 1, 0.2, 0.72, false); });
    Fx.slash({ k: 'thrust', d: 0.13, x0: h.x * F.W - 34 * u, y0: y, x1: x - 20 * u, size: 24 });
    Fx.sparks(x, y, u, 4, 0.7);
  };

  // 群れがびっくりして跳ねる（ミス・武将への一撃）
  F.startle = function (k) {
    for (var i = 0; i < lanes.length; i++) for (var j = 0; j < lanes[i].length; j++) lanes[i][j].jump = Math.min(1, k * rnd(0.6, 1));
  };

  // ざわざわ：群れのはしからはしへ、波のように はねる（考えている間の「ため」）
  F.crowdWave = function () {
    var fx = F.frontX(), i, j, m;
    for (i = 0; i < lanes.length; i++) for (j = 0; j < lanes[i].length && j < 14; j++) { m = lanes[i][j]; m.wave = 0.02 + Math.max(0, fx - m.x) * 1.5 + i * 0.012; }
  };

  // 考えている間の 小さな出来事（idle.js から 3〜4 秒に1つ）。'trip' いちばん前の1匹が ころぶ／'cheer' なかま（か 相棒）が 走ってきて えいっと押す
  F.trip = function () {
    var l = lanes[Math.floor(Math.random() * lanes.length)], m = l && l[Math.floor(Math.random() * Math.min(3, l.length))], u = F.u;
    if (!m || m.sleep) return false;
    m.tripT = 0.9; m.jump = 0; Fx.dust(m.x * F.W, F.gy(m.z), u, 5, 0.8); Fx.sparks(m.x * F.W, F.gy(m.z) - 34 * u, u, 3, 0.4);
    return true;
  };
  // q = { id: なかま（にげモク）か、hero: ほかの主人公 }、say = ひとこと（スプライト）。いっしょに押して、stay 秒 そばにいる
  F.cheer = function (q, say, stay) {
    if (F.help || !(q.id || q.hero)) return false;
    F.help = { id: q.id || '', hero: q.hero || '', guard: false, mini: true, cheer: true, say: say || null, stay: stay || 4.2, t: 0, x: 1.12, z: 0.86, tx: Tune.cheerX, out: -1, hit: false };
    return true;
  };
  // 敵が 仕掛けてくる：とびかかって ひと振り → 主人公が ひらりと とびこえて、突き返す（絵だけ。はたも いきおいも 変わらない）。戻り値 false ＝ 相手がいない
  F.attack = function () {
    var b = F.boss, g = F.guard, h = F.hero, u = F.u, x = h.x * F.W, y = F.gy(h.z), ok = b && b.dying < 0 && b.flee < 0 && !b.stun;
    if (!ok && !(g && g.out < 0)) return false;
    F.gap = 1.0; F.gapN++; F.lockT = 0;
    if (ok) { b.lunge = 1; b.charge = Math.max(b.charge, 0.5); b.pulse = 1; } else g.atk = 0.5;
    h.dodge = 0.62;
    Fx.slash({ k: 'sweep', d: 0.24, delay: 0.16, x0: x - 210 * u, y0: y - 34 * u, x1: x + 90 * u, y1: y - 34 * u, size: 230, tall: 0.62, rot: 3.14 });
    later(0.24, function () { Fx.dust(x - 20 * u, y, u, 12, 1.5); Fx.shake(9); });
    later(0.66, function () {                      // 着地 → 突き返す
      var tx = ok && F.boss === b && b.dying < 0 ? b.x * F.W : g ? g.x * F.W : x - 200 * u;
      if (ZB.Game.scene !== 'play') return;
      h.jab = 1; F.pushT = Math.min(F.pushT, 0) - 34 * u; if (ok) b.flinch = Math.max(b.flinch, 0.45);
      Fx.slash({ k: 'thrust', d: 0.16, x0: x - 20 * u, y0: y - 60 * u, x1: tx - 20 * u, size: 46 }); Fx.sparks(tx + 30 * u, y - 60 * u, u, 14, 1.3); Fx.slash({ k: 'ring', d: 0.26, x: tx + 40 * u, y: y - 60 * u, r0: 14, r1: 130, flat: 1, gold: true });
    });
    return true;
  };
  // 押したり 押されたり：つばぜり合いのまま、ぐいっと 場所が動く（dir −1 左へ押しこむ・1 押しもどされる）
  F.surge = function (dir) {
    var u = F.u, h = F.hero, x = h.x * F.W - 150 * u, y = F.gy(h.z);
    if (!F.clashOn) return false;
    F.pushT = (dir < 0 ? -84 : 34) * u; h.stride = 1;
    Fx.shake(6); Fx.dust(x + (dir < 0 ? 130 : -60) * u, y, u, 12, 1.4); Fx.sparks(x, y - 64 * u, u, 16, 1.4);
    return true;
  };
  function later(sec, fn) { Fx.slash({ k: 'none', d: 0.01, delay: sec, onStart: fn, soft: true }); }
  // かんたんな式で 手が止まった：敵が じりじり はたの手前まで寄ってくる（off で もとの所へ）
  F.lure = function (on) {
    var b = F.boss, u = F.u, i, j;
    on = !!on;
    if (F.lureOn === on) return;
    F.lureOn = on;
    if (b && b.kind !== 'nige' && b.dying < 0) { b.to = Tune.bossX + (on ? Tune.lure.x : F.stepOn ? Tune.step.x : 0); if (on) { b.pulse = 1; b.charge = Math.max(b.charge, 0.7); } }
    if (!on) { F.pushT = Math.min(0, F.pushT); return; }
    F.stepT = Math.max(F.stepT, 0.9); regroup(); Fx.shake(8);
    for (i = 0; i < lanes.length; i++) for (j = 0; j < lanes[i].length && j < 8; j++) lanes[i][j].jump = rnd(0.4, 1);
    Fx.text('num', ZB.Art.label(ZB.T('lure'), 'name'), F.W * 0.36, F.gy(0.1) - 96 * u, { k: 1.25, d: 1.7 });
  };

  // 左の画面外から星だけが飛んでくる（画面にいる数より多く倒したぶん）
  F.extraStars = function (n, delay) {
    for (var i = 0; i < n; i++) {
      var slot = F.starSlot();
      Fx.starFly(-12 * F.u, F.gy(Math.random()) - 20 * F.u, slot.x, slot.y, slot.size, (delay || 0.25) + i * 0.012);
    }
  };

  // ------------------------------------------------------------ はた・来るぞ・つばぜり合い・れんぞく（war.js から）
  function polesOf(n) { return Tune.poles[n === 2 ? 2 : 3].map(function (q) { return { x: q[0], z: q[1], up: true, t: 9 }; }); }
  // はたの のこり n 本。up = もどった、max = この合戦の はたの数（3。強敵と 本気度3 は 2）
  F.flags = function (n, up, max) {
    var order, i, p, u = F.u;
    max = max || Tune.flags;
    if (F.poles.length !== max) F.poles = polesOf(max);
    order = Tune.flagFall[max < 3 ? 2 : 3];
    for (i = 0; i < max; i++) {
      p = F.poles[order[i]];
      if (!p || p.up === (i >= max - n)) continue;
      p.up = i >= max - n; p.t = 0;
      if (p.up) Fx.sparks(p.x * F.W, F.gy(p.z) - 90 * u, u, 18, 1.2, ZB.Art.star); else { Fx.dust(p.x * F.W, F.gy(p.z), u, 12, 1.6); Fx.shards(p.x * F.W, F.gy(p.z) - 60 * u, u, 6, 1.2); }
    }
  };
  // 敵が1歩 来た（on）・もとの所へ下がった。群れは war.js の B.front で寄る。武将・大将は じりっと前へ
  F.stepIn = function (on) {
    var b = F.boss, u = F.u, i, j;
    on = !!on;
    if (F.stepOn === on) return;
    F.stepOn = on; if (on) F.stepT = 1.3;      // はたが 大きく ゆれる（字は出さない）
    if (b && b.kind !== 'nige' && b.dying < 0) { b.to = Tune.bossX + (on ? Tune.step.x : 0); if (on) { Fx.dust(b.x * F.W + 40 * u, F.gy(b.z), u, 9, 1.3); b.pulse = 1; b.charge = Math.max(b.charge, 0.4); } }
    if (on) { regroup(); Fx.shake(6); for (i = 0; i < lanes.length; i++) for (j = 0; j < lanes[i].length && j < 6; j++) lanes[i][j].jump = rnd(0.4, 1); }
  };
  F.risk = function (on) { F.riskOn = !!on; if (on) Fx.shake(5); };
  // はたが のこり1本（a = 1）。lamps = はたの上に ともった灯の数
  F.pinch = function (a, lamps) { var p = F.lastPole(), u = F.u; F.pinchT = a; if (lamps !== F.lamps) { F.lamps = lamps | 0; F.lampT = 0; if (lamps && p) Fx.sparks(p.x * F.W, F.gy(p.z) - 150 * F.sc(p.z) * u, u, 8, 0.8, ZB.Art.star); } };
  F.lastPole = function () { return F.nextPole(); };
  F.nextPole = function () { var o = Tune.flagFall[F.poles.length < 3 ? 2 : 3], i; for (i = 0; i < o.length; i++) if (F.poles[o[i]].up) return F.poles[o[i]]; return null; };      // つぎに たおれる はた
  F.lastStand = function (on) { F.lastOn = !!on; };
  // 来るぞの輪が止まって 青くなった
  F.threatWait = function () { if (F.th) { F.th.wait = true; F.threatK = Math.min(F.threatK, 0.42); F.marching = false; if (F.boss) F.boss.wind = 0; } };
  // とりでに にげこむ：群れが 左へ走っていく
  F.away = function () { F.awayOn = true; F.arena = false; F.hush = false; F.clash(''); };
  // 突撃・大技が はじまった（'' で消す）
  // soft = はじめから 青い輪で「まってるよ」（ゆっくりな子）：赤いふちも 足ぶみも 無し
  F.threat = function (kind, soft) {
    var b = F.boss;
    if (!kind) { F.th = null; F.threatK = 0; if (b) b.wind = 0; return; }
    F.th = { kind: kind, t: 0, wait: !!soft }; F.threatK = soft ? 0.42 : 0;
    F.clashOn = '';
    F.waitA = soft ? 1 : 0;
    if (soft) { if (b && kind === 'boss') { b.charge = 0.35; b.pulse = 1; } return; }
    if (kind === 'boss' && b) { b.wind = 1; b.charge = 0.3; b.stomp = -99; }
    else F.startle(0.8);
  };
  // 間に合わなかった：敵の一撃が 主人公に とどく
  F.struck = function (kind) {
    var u = F.u, h = F.hero, x = h.x * F.W, y = F.gy(h.z);
    h.knock = 0.62; h.charge = 0; h.swing = -1;
    if (kind === 'boss' && F.boss) { F.boss.lunge = 1; Fx.slash({ k: 'sweep', d: 0.24, x0: F.boss.x * F.W + 60 * u, y0: y - 60 * u, x1: x + 60 * u, y1: y - 60 * u, size: 260, tall: 1.2, rot: 3.14 }); }
    Fx.slash({ k: 'ring', ground: true, d: 0.5, x: x - 60 * u, y: y, r0: 40, r1: 420, flat: 0.34 });
    Fx.dust(x - 40 * u, y, u, 16, 1.8); Fx.shake(15); Fx.lines(0.35);
    F.startle(1);
  };
  F.clash = function (kind) {
    if (kind === F.clashOn) return;
    F.clashOn = kind; F.gap = 0; F.lockT = 0; if (!kind) F.pushT = 0;
    if (kind === 'guard') { F.guard = { x: F.frontX() - 0.06, tx: Tune.guardX, z: F.hero.z + 0.01, t: 0, push: 0, v: Math.random() < 0.5 ? 0 : 1, out: -1 }; Fx.dust(F.guard.x * F.W, F.gy(F.guard.z), F.u, 10, 1.4); Fx.shake(4); }
    else if (F.guard && F.guard.out < 0) F.guard = null;
  };
  // にげ武将も、しばらく考えていると 打ちかかってきて つばぜり合いになる（立って待っているだけ、にしない）
  F.nigeClash = function () { var b = F.boss; if (b && b.kind === 'nige' && b.dying < 0 && b.to == null) { b.to = Tune.bossX + 0.02; F.clash('boss'); } };
  // 押し合いが続くと 同じ絵のまま止まって見えるので、2〜3 秒ごとに「カキン！」と はじき合って はなれ（その間に、大王は 自分のわざを見せる）、また ぶつかる。
  // idle.js が「ため」と同じ拍で呼ぶ。sec ＝ はなれている秒。押し合いが始まったばかりなら 何もしない。戻り値 true ＝ はなれた
  F.clashSplit = function (sec) {
    var u = F.u, h = F.hero, b = F.boss, x, y;
    if (!F.clashOn || F.gap > 0 || F.lockT < 0.8) return false;
    F.gap = sec; F.gapN++; F.lockT = 0;
    x = h.x * F.W + h.lunge - 142 * u; y = F.gy(h.z) - 64 * u;
    Fx.sparks(x, y, u, 15, 1.4); Fx.slash({ k: 'ring', d: 0.26, x: x, y: y, r0: 16, r1: 130, flat: 1, gold: true }); Fx.shake(4);
    h.jab = 1;
    if (F.clashOn === 'boss' && b) { Fx.dust(b.x * F.W, F.gy(b.z), u, 6, 1.1); b.stomp = -0.3; if (b.w) b.w.next = Math.min(b.w.next, 0.22); }
    else if (F.guard) Fx.dust(F.guard.x * F.W, F.gy(F.guard.z), u, 6, 1.1);
    return true;
  };
  F.locked = function () { return F.clashOn === 'boss' && !(F.gap > 0); };
  // 答えた：がんこものが、群れの中へ まっすぐ吹っとぶ
  F.guardBlow = function () {
    var g = F.guard;
    if (!g) return null;
    g.out = 0; F.clashOn = '';
    return { x: g.x * F.W, y: F.gy(g.z) - 60 * F.u };
  };
  function updateWar(dt, simDt) {
    var g = F.guard, i, x, y, u = F.u, h = F.hero, on = !!F.clashOn && (F.clashOn === 'boss' ? !!F.boss && F.boss.dying < 0 && !F.boss.stun && F.boss.x >= F.boss.tx - 0.06 : !!g && g.x >= g.tx - 0.1);
    if (!F.clashOn) F.gap = 0; else if (!(F.gap > 0)) F.pushT = Math.min((F.lureOn ? 84 : 26) * u, F.pushT + (F.lureOn ? 26 : 5) * u * dt);      // 考えている間、少しずつ 押されてくる（はたには関係ない）。1字 打つと 押し返す
    F.pushX += (F.pushT - F.pushX) * Math.min(1, dt * 9);
    if (F.stepT > 0) F.stepT = Math.max(0, F.stepT - dt);
    if (F.lureOn && Math.random() < dt * 5) Fx.dust((F.boss && F.boss.dying < 0 && F.arena ? F.boss.x : F.frontX() - 0.02) * F.W, F.gy(F.boss && F.arena ? F.boss.z : Math.random()), u, 2, 1.1);
    F.dash += dt;
    if (F.gap > 0) { F.gap -= dt; if (F.gap <= 0) { F.gap = 0; F.dash = 0; } }
    F.gapA += ((F.gap > 0 ? 1 : 0) - F.gapA) * Math.min(1, dt * (F.gap > 0 ? 10 : F.clashOn ? 8 : 14));
    on = on && !(F.gap > 0) && F.gapA < 0.3 && !(F.clashOn === 'boss' && F.boss.hop > 40 * u);
    if (on && !F.lockT && F.gapN) {              // ぶつかり直した：火花と 地ひびき
      x = h.x * F.W - 172 * u; y = F.gy(h.z) - 64 * u;
      Fx.sparks(x, y, u, 12, 1.3); Fx.slash({ k: 'ring', d: 0.24, x: x, y: y, r0: 14, r1: 110, flat: 1 }); Fx.shake(5); Fx.dust(x - 40 * u, F.gy(h.z), u, 5, 1);
      if (F.onClash) F.onClash(F.gapN);
    }
    F.lockT = on ? F.lockT + dt : 0;
    for (i = 0; i < F.poles.length; i++) F.poles[i].t += dt;
    if (F.th) F.th.t += dt;
    F.threatA += ((F.th ? 1 : 0) - F.threatA) * Math.min(1, dt * (F.th ? 9 : 12));
    F.waitA += ((F.th && F.th.wait ? 1 : 0) - F.waitA) * Math.min(1, dt * 8);
    F.stepA += ((F.stepOn ? 1 : 0) - F.stepA) * Math.min(1, dt * 8); F.riskA += ((F.riskOn ? 1 : 0) - F.riskA) * Math.min(1, dt * 12);
    F.pinchA += (F.pinchT - F.pinchA) * Math.min(1, dt * 2.6); F.lampT += dt;
    F.clashA += ((on ? 1 : 0) - F.clashA) * Math.min(1, dt * 8);
    if (g) {
      g.t += simDt;
      if (g.out >= 0) { g.out += simDt; g.x -= simDt * 2.5; if (g.x < -0.3) F.guard = null; } else {
        g.push = Math.max(0, g.push - simDt * 0.035);                      // 押しても、じりじり押し返してくる
        if (g.atk > 0) g.atk = Math.max(0, g.atk - dt);
        x = g.tx - g.push - 0.12 * F.gapA + Math.sin(g.t * 1.9) * 0.008 + (g.atk > 0 ? Math.sin(g.atk / 0.5 * 3.14) * 0.26 : 0);
        g.x += (x - g.x) * Math.min(1, simDt * (g.t < 0.5 ? 7 : 9));
      }
    }
    if (on && Math.random() < dt * 7) {            // つばぜり合いの火花
      x = h.x * F.W + h.lunge - 142 * u; y = F.gy(h.z) - 64 * u;
      Fx.sparks(x, y, u, 2 + Math.floor(Math.random() * 3), 0.8);
    }
    F.comboA += ((F.comboT > 0 ? 1 : 0) - F.comboA) * Math.min(1, dt * 4);
    if (F.comboPulse > 0) F.comboPulse = Math.max(0, F.comboPulse - dt * 0.9);
  }
  F.wide = function () { return ZB.Art.wear && ZB.Art.wear.w === 'uchiwa' ? 38 : 0; };      // 大うちわは はばが広い：相手の顔にかぶらないよう、少し引いて構える
  // つばぜり合いの じりじりした押し引き：ふたりとも いっしょに、押したり押されたり
  F.tug = function () { return ((Math.sin(F.rt * 1.15) * 20 + Math.sin(F.rt * 2.9) * 7) * F.u + F.pushX) * F.clashA; };
  F.combo = function (run) {
    var a = Tune.comboAt, t = run >= a[2] ? 3 : run >= a[1] ? 2 : run >= a[0] ? 1 : 0;
    if (t > F.comboT) F.comboPulse = 1;
    F.comboT = t;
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
    h.poke = 0; h.pokeAs = 'joy'; h.knock = 0; h.jab = 0; h.dodge = 0; h.stride = 0; h.hopY = 0; h.focus = 0; h.focusPulse = 0; h.power = 0; h.powerA = 0; h.powerPulse = 0;
    scarfReset(h);
  }
  F.stunned = function () { var b = F.boss; return !!b && b.stun && b.dying < 0; };      // 総大将が目を回している（とどめの1問を考えている間）
  // いまの姿勢（絵は art-chars.js の POSE）。毎フレーム聞かれる
  F.heroPose = function () {
    var h = F.hero, d;
    if (h.knock > 0.06 || h.recoil > 0.05) return 'ouch';
    if (h.swing >= 0) { d = SWINGS[h.shape].d; return h.shape === 'meteor' ? (h.swing < 0.34 ? 'joy' : 'stand') : h.swing < d + 0.2 ? 'slash' : 'stand'; }
    if (h.poke > 0) return h.pokeAs;
    if (h.dodge > 0) return h.dodge > 0.14 ? 'joy' : 'tame';
    if (h.victory) return Math.abs(Math.sin(h.bob * 6)) > 0.3 ? 'joy' : 'stand';
    if (h.stride > 0.25 && F.clashA > 0.2) return 'slash';
    if (F.stunned()) return 'tame';
    if (F.clashA > 0.4 || F.threatA > 0.5 || h.charge > 1 || h.power >= 2) return 'tame';
    return h.focus > 0.02 ? 'think' : 'stand';
  };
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
    h.swing = 0; h.charge = 0; h.recoil = 0; h.poke = 0;
    F.pet.joy = 0.75;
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
    var guard = F.threatA * (F.th && F.th.kind === 'boss' ? 0.8 : 1), cl = F.clashA;      // 来るぞ：足をふんばって、武器を前に構える。つばぜり合い：武器を ぶつけて押し合う
    if (h.jab > 0) h.jab = Math.max(0, h.jab - dt * 7);
    if (h.stride > 0) h.stride = Math.max(0, h.stride - dt * 3.4);
    if (h.dodge > 0) h.dodge = Math.max(0, h.dodge - dt);
    h.hopY = h.dodge > 0 ? Math.sin(Math.min(1, h.dodge / 0.62) * Math.PI) * 104 * u : 0;      // ひらり：敵の ひと振りを とびこえる
    if (h.poke > 0) h.poke = Math.max(0, h.poke - dt);
    var fin = F.stunned();
    if (fin) h.focus = Math.min(1, h.focus + dt * 0.24);      // とどめ：考えている間、筆を高く ふりかぶって 光が どんどん集まる（立って待っているだけの絵にしない）
    var idle = -1.05 - (fin ? 0.62 * h.focus - Math.sin(F.rt * 30) * 0.02 * h.focus : 0) - 0.75 * guard + Math.sin(h.bob * 2.1) * 0.04 + Math.sin(F.rt * 34) * 0.025 * guard - h.charge * 0.13 + (h.charge ? Math.sin(F.rt * 40) * 0.02 : 0);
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
    } else {
      h.angle = idle + (-3.0 + Math.sin(F.rt * 31) * 0.03 - idle) * cl; h.lunge = 13 * u * guard * (1 - cl) + (-30 + F.wide() + Math.sin(F.rt * 37) * 1.5) * u * cl + F.tug();
      if (h.jab > 0) h.lunge -= 22 * u * h.jab;    // 1字ごとの小さな突き
      if (h.dodge > 0) h.lunge += Math.sin(h.dodge / 0.62 * 3.14) * 20 * u;
    }
    if (h.knock > 0) {                             // のけぞり：うしろへ はじかれて、すぐ ふんばる
      h.knock = Math.max(0, h.knock - dt);
      k = h.knock / 0.62; h.lunge += Math.sin(Math.min(1, k * 1.15) * Math.PI) * 34 * u; h.angle = idle + Math.sin(k * Math.PI) * 1.25;
    }
    // マフラー：くびに結んだ点の鎖。風は右へ（主人公の後ろへ）
    k = Tune.heroH * u / 150;
    var nk = ZB.Art.heroAt(F.heroPose()).neck, ax = h.x * F.W + h.lunge + nk.x * k, ay = F.gy(h.z) + nk.y * k - (h.victory ? Math.abs(Math.sin(h.bob * 6)) * 10 * u : 0) - h.hopY;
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
    updatePet(dt);
  }
  // 相棒：主人公の うしろ（右）の手前を ついてくる。とぶ子は かたの高さ、歩く子は 足もと。一撃のたびに とびはねる
  function updatePet(dt) {
    var q = F.pet, h = F.hero, u = F.u, id = ZB.Art.wear && ZB.Art.wear.p, fly = id && ZB.Art.petFly && ZB.Art.petFly[id];
    if (!id || id === 'none') return;
    var tx = Math.min(F.W - 40 * u, h.x * F.W + h.lunge * 0.5 + (fly ? 74 : 70) * u), over = h.x * F.W + h.lunge + 78 * u - (F.W - 40 * u), ty = fly ? F.gy(h.z) - (112 + Math.max(0, Math.min(70, over / u * 1.4))) * u : F.gy(h.z) + 30 * u;      // はしに つまったら、とぶ子は頭の上へ よける（顔に かぶらない）
    q.ph += dt; q.joy = Math.max(0, q.joy - dt);
    if (!q.x || Math.abs(q.x - tx) > 400 * u) { q.x = tx; q.y = ty; }
    q.x += (tx - q.x) * Math.min(1, dt * 6); q.y += (ty - q.y) * Math.min(1, dt * 6);
    q.hop = (fly ? Math.sin(q.ph * 3.1) * 7 : Math.abs(Math.sin(q.ph * 2.4)) * 2.5) * u + (q.joy > 0 ? Math.abs(Math.sin(q.joy * 8.4)) * 26 * u : 0);
  }

  // ------------------------------------------------------------ 武将（一騎打ち 'duel'・総大将 'gen'・にげ武将 'nige'）
  var SIZE = { duel: 172, gen: 210, nige: 162 };
  // total = たおすまでの問題数（よろいの数）。flag = にげ武将の旗（0 なし / 1 銅 / 2 銀 / 3 金）
  // look = 見た目の名前（art-chars.js の BOSS_LOOK。省くと種類ごとの標準）
  F.bossEnter = function (kind, mark, total, flag, look) {
    var old = F.boss;
    if (old && (old.dying >= 0 || old.flee >= 0)) { old.hurry = true; F.leaving.push(old); }       // 去っていく途中の相手は、最後まで描く
    F.boss = {
      kind: kind, art: kind === 'nige' ? ZB.Art.foeBoss(look, mark, flag | 0) : ZB.Art.makeBoss(kind, mark, flag | 0, look), x: -0.22, tx: kind === 'nige' ? Tune.nigeBossX : Tune.bossX, z: Tune.heroZ + 0.01,
      t: 0, hits: 0, total: total, broken: 0, flinch: 0, stun: false, dying: -1, flee: -1, hop: 0, landed: 0, size: SIZE[kind] || 172,
      wind: 0, shove: 0, lunge: 0, charge: 0, pulse: 0, bubble: 0, spin: 0, back: 0, flag: flag | 0, inMs: kind === 'nige' ? 0.6 : 0.95, crack: 0, fly: false,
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
      if (b.rival) ZB.RivalAct.bit(b, b.broken, bx + at[0] * k, by + at[1] * k - b.hop, k);      // 一騎打ちの8人：部品の絵そのものが 飛んでいく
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
    if (!b || b.dying >= 0 || b.flee >= 0 || (b.kind === 'nige' && !F.clashOn)) return;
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
    return { x: (b.x - Tune.clashBack * F.gapA) * F.W, y: F.gy(b.z) - b.size * F.u * 0.5 - b.hop * 0.8 };
  };

  function stepBoss(b, simDt) {
    var u = F.u;
    b.t += simDt;
    if (b.pulse > 0) b.pulse = Math.max(0, b.pulse - simDt * 1.5);
    if (b.spin > 0) b.spin = Math.max(0, b.spin - simDt * 2.6);
    // 主人公に力がたまってくると、じりじり あとずさりする（気絶中は動かない）
    b.back += ((b.stun || F.clashOn ? 0 : Math.min(3, F.hero.power)) - b.back) * Math.min(1, simDt * 4);
    if (b.lunge > 0) b.lunge = Math.max(0, b.lunge - simDt * 2.2);
    if (b.shove > 0) b.shove = Math.max(0, b.shove - simDt * 0.03);
    if (b.wind) b.charge = Math.min(1, 0.3 + 0.7 * F.threatK);      // 大技の ため
    if (b.flee >= 0) {                             // ぴょんぴょん はねて、左へ走り去る
      b.flee += simDt;
      b.x -= simDt * (0.5 + b.flee * 1.6);
      b.hop = Math.abs(Math.sin(b.flee * 13)) * 26 * u;
      return b.x > -0.3;
    }
    if (b.drop >= 0 && b.dying < 0) {              // 強敵の大王：空から とびこんでくる（ドスン）
      b.drop += simDt; b.x = b.tx;
      var dq = Math.min(1, b.drop / 0.34);
      b.hop = F.gy(b.z) * (1 - dq * dq);
      if (dq >= 1) { b.drop = -1; b.hop = 0; b.flinch = 0.3; Fx.shake(17); Fx.flash(0.1); Fx.dust(b.x * F.W, F.gy(b.z), u, 24, 2); F.startle(1); Fx.slash({ k: 'ring', ground: true, d: 0.6, x: b.x * F.W, y: F.gy(b.z), r0: 70, r1: 620, flat: 0.32, gold: true }); }
      return true;
    }
    if (b.rival && b.dying < 0 && b.t < b.inMs + 0.05 && !b.inn) { if (ZB.RivalAct.enter(b, simDt)) return true; b.inn = true; }      // 1人ずつ ちがう 登場
    if (b.to != null && b.dying < 0 && b.t > b.inMs) { var spd = F.lureOn ? 0.045 : 0.5; b.tx += Math.max(-spd * simDt, Math.min(spd * simDt, b.to - b.tx)); b.x = b.tx; }      // にげ武将：つばぜり合いの間合いへ、じりっと動く
    if (b.x < b.tx - 0.002 && b.dying < 0) {       // ずしん、ずしんと入ってくる
      var prev = Math.sin(Math.min(1, b.t / b.inMs) * Math.PI * 3);
      b.x = -0.22 + (b.tx + 0.22) * Math.min(1, b.t / b.inMs);
      b.hop = Math.abs(prev) * 34 * u;
      var step = Math.floor(Math.min(1, b.t / b.inMs) * 3);
      if (step > b.landed) { b.landed = step; Fx.dust(b.x * F.W, F.gy(b.z), u, b.kind === 'nige' ? 5 : 10, 1.2); Fx.shake(b.kind === 'nige' ? 2 : 5); }
    } else if (b.dying < 0) {
      var own = ZB.Lords.step(b, b.wind || (F.locked() && !(b.w && b.w.j >= 0)) ? simDt * 0.001 : simDt);           // 大王・武将ごとの動き（true ＝ 下の足ぶみは しない）
      if (!own || b.stun) b.hop = b.stun ? 0 : Math.abs(Math.sin(b.t * 3.2)) * 5 * u;
      // 足ぶみ：ときどき大きくとんで「ずしん」。子どもが考えている間も、にらみ合いが続いて見えるように
      if (!b.stun && !own && !b.wind && (!F.clashOn || F.gap > 0)) {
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
      if (b.rival) return ZB.RivalAct.loseStep(b, simDt);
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
  //       'friend'（なかま。右から左へ駆け抜ける）/ 'stand'（結果の画面：なかまになった相手が、主人公のとなりで はねている）。sign = 名前の札（スプライト。無くてもよい）、id = だれか（stages.js の ZB.Foes）
  F.runner = function (kind, x, z, sign, delay, id) {
    if (F.runners.length >= 14) return;
    F.runners.push({ kind: kind, id: id || 'moku', x: x, z: z, t: -(delay || 0), sign: sign || null, v: kind === 'friend' ? rnd(0.75, 1.0) : 0.5, ph: rnd(0, 6) });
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

  // ------------------------------------------------------------ 助けに来た なかま
  // stage = 育ち 0〜3：着いたときの「ドン！」が大きくなる
  F.helpIn = function (id, guard, stage) { F.help = { id: id, guard: guard, stage: stage | 0, t: 0, x: 1.12, z: guard ? 0.5 : 0.9, tx: guard ? Tune.flagX - 0.05 : Tune.palX, out: -1, hit: false }; };
  function updateHelp(dt) {
    var q = F.help, u = F.u, i;
    if (!q) return;
    q.t += dt;
    if (q.cheer && q.out < 0 && q.hit && ZB.Game.scene !== 'play') q.out = 0;      // 応援の子は、合戦が終わったら 帰る
    if (q.out >= 0) { q.out += dt; if (q.out > 0.7) q.x += dt * 0.9; if (q.x > 1.2) F.help = null; return; }
    q.x += (q.tx - q.x) * Math.min(1, dt * 9);
    if (!q.hit && q.x - q.tx < 0.02) {               // 着いた：ドン！
      q.hit = true; Fx.shake((q.guard ? 12 : 7) + 2 * (q.stage | 0));
      for (i = 0; i < (q.stage | 0); i++) Fx.slash({ k: 'ring', d: 0.5, delay: 0.06 + i * 0.07, x: q.x * F.W - 40 * u, y: F.gy(q.z) - 56 * u, r0: 30, r1: 300 + 110 * i, flat: 1, gold: i % 2 === 0 });
      if (q.stage > 1) Fx.slash({ k: 'sweep', d: 0.24, delay: 0.03, x0: q.x * F.W, y0: F.gy(q.z) - 60 * u, x1: q.x * F.W - 330 * u, y1: F.gy(q.z) - 60 * u, size: 190 + 50 * q.stage, tall: 1.2 });      // そだった子の一撃は、三日月つき
      if (q.stage > 2) { Fx.lines(0.45); Fx.sparks(q.x * F.W - 60 * u, F.gy(q.z) - 70 * u, u, 22, 1.5, ZB.Art.star); }
      Fx.slash({ k: 'ring', d: 0.45, x: q.x * F.W - 40 * u, y: F.gy(q.z) - 56 * u, r0: 24, r1: q.guard ? 300 : 200, flat: 1, gold: true });
      Fx.sparks(q.x * F.W - 46 * u, F.gy(q.z) - 56 * u, u, 18, 1.4, ZB.Art.star); Fx.dust(q.x * F.W, F.gy(q.z), u, 8, 1.2);
      if (q.mini && F.guard) F.guard.push = 0.15;
      if (!q.guard && F.boss) { F.boss.shove = 0.13; F.boss.flinch = Math.max(F.boss.flinch, 0.5); }
      if (q.cheer) { F.pushT = Math.min(0, F.pushT) - 46 * u; F.hero.stride = 1; if (q.say) Fx.slash({ k: 'bubble', d: 2.3, delay: 0.12, x: q.x * F.W + 26 * u, y: F.gy(q.z) - 168 * u, spr: q.say, size: 1.35, soft: true }); }
    }
    if (q.hit && !q.guard && F.clashOn === 'boss' && Math.random() < dt * 5) Fx.sparks(q.x * F.W - 50 * u, F.gy(q.z) - 50 * u, u, 2, 0.7);
    if (q.t > (q.cheer ? q.stay : q.mini ? 1.5 : q.guard ? 1.5 : F.clashOn === 'boss' ? 14 : 1.2)) q.out = 0;
  }

  // ------------------------------------------------------------ 進める
  F.update = function (dt, simDt) {
    F.rt += dt;
    F.simT += simDt;
    updateMobs(simDt);
    updateWar(dt, simDt);
    if (ZB.Rules) ZB.Rules.update(dt, simDt);
    updateHero(dt, simDt);
    updateBoss(simDt);
    updateRunners(simDt);
    updateHelp(dt);
    if (ZB.Show) ZB.Show.update(dt);
    if (ZB.Pick2) ZB.Pick2.update(dt);
    if (F.gust > 0) F.gust = Math.max(0, F.gust - dt * 0.9);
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
