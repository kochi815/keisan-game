/*
 * ズバッと！ほしがえし — 武将と大王の「見せ場」（field.js / render.js から呼ばれる。絵と動きだけ）
 * どの大王も、いちばん長く見る「考えている間の動き」と「一撃を受けたとき」に、1体に1つずつ ちがう わざを持つ：
 *   kusa  くさはら   … 花びらの輪で身をまもる。受けるたびに花びらが散って、輪が うすくなる
 *   take  たけやぶ   … 目の前に竹のかべを はやす。受けるたびに1本ずつ折れる
 *   yuki  ゆきだるま … 大きい体で現れて、頭の上で雪玉をころがして大きくする。受けると雪玉が くだけ、ひと回り小さくなる
 *   umi   うずしお   … 波に乗って左右に流れる。受けると しぶきを上げて ひと回り
 *   kazan ふんか     … ときどき頭から火の玉をふく。受けると大ふんかして、火の玉が自分の群れに落ちる
 *   machi ちょうちん … 分身して入れかわる。受けるたびに分身が1つ消える
 *   kumo  かみなり   … とび上がって、足もとの影が大きくなり、ドカンと落ちる
 *   hoshi モクモク   … 水晶の輪＋受けるたびに ほかの大王の わざへ替わる（「ぜんぶの わざで しょうぶ！」）
 * 一騎打ちの武将5色（＋赤・−青・×黄・÷緑・小数と分数は紫）は、武器と、受けたときの動きがちがう。
 * 決まり：問題の数・星・進みは変えない。答えを待たせない（どの動きの間も、当たれば すぐ よろいが割れる）。式のパネルとテンキーには何も重ねない（戦場の Canvas の中だけ）。
 * 毎フレームは drawImage と少しの線だけ。小さな絵は、はじめて使うときに1回だけ作る。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, T = Art.tools, INK = ZB.Ink;
  var L = (ZB.Lords = {});
  var CLONE_MAX = 3, STALKS = 5, PETALS = 12, CRYSTALS = 6;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ------------------------------------------------------------ 小さな絵（はじめて使うときに作る）
  var pics = {};
  var DRAW = {
    petal: [22, 34, 11, 17, function (g) { T.ell(g, 11, 17, 8, 14, '#ffd23c', INK, 3); T.ell(g, 9, 13, 2.6, 7, '#fff0a0'); }],
    leaf: [18, 40, 9, 20, function (g) { g.beginPath(); g.moveTo(9, 2); g.quadraticCurveTo(18, 18, 9, 38); g.quadraticCurveTo(0, 18, 9, 2); T.fillStroke(g, '#8fd060', INK, 3); g.fill(); }],
    stalk: [26, 170, 13, 166, function (g) {
      var i; T.rrect(g, 5, 4, 16, 162, 5); T.fillStroke(g, '#5fae52', INK, 4.5); g.fill();
      g.fillStyle = '#9ad878'; g.fillRect(8, 8, 4, 154);
      for (i = 0; i < 4; i++) { T.rrect(g, 3, 32 + i * 36, 20, 6, 3); T.fillStroke(g, '#3f8a44', INK, 3); g.fill(); }
      g.beginPath(); g.moveTo(5, 6); g.lineTo(21, 1); g.lineTo(21, 12); g.lineTo(5, 14); g.closePath(); T.fillStroke(g, '#e8f4b0', INK, 3); g.fill();       // ななめの切り口
    }],
    stump: [26, 44, 13, 40, function (g) { T.rrect(g, 5, 12, 16, 28, 4); T.fillStroke(g, '#5fae52', INK, 4.5); g.fill(); g.beginPath(); g.moveTo(5, 14); g.lineTo(9, 5); g.lineTo(13, 13); g.lineTo(18, 3); g.lineTo(21, 14); g.closePath(); T.fillStroke(g, '#e8f4b0', INK, 3); g.fill(); }],
    chunk: [20, 50, 10, 25, function (g) { T.rrect(g, 3, 4, 14, 42, 4); T.fillStroke(g, '#5fae52', INK, 4); g.fill(); g.fillStyle = '#9ad878'; g.fillRect(6, 7, 3, 36); T.rrect(g, 1.5, 21, 17, 6, 3); T.fillStroke(g, '#3f8a44', INK, 2.6); g.fill(); }],
    snow: [80, 80, 40, 40, function (g) { T.disc(g, 40, 40, 36, INK); T.disc(g, 40, 40, 32, '#ffffff'); g.save(); g.beginPath(); g.arc(40, 40, 32, 0, 6.283); g.clip(); T.disc(g, 50, 56, 32, '#cfdcf6'); T.disc(g, 32, 30, 26, '#ffffff'); g.restore(); }],
    drop: [18, 26, 9, 15, function (g) { g.beginPath(); g.moveTo(9, 2); g.quadraticCurveTo(18, 15, 9, 23); g.quadraticCurveTo(0, 15, 9, 2); T.fillStroke(g, '#8fdcff', INK, 2.6); g.fill(); T.disc(g, 7, 15, 2.2, '#ffffff'); }],
    fire: [44, 44, 22, 22, function (g) { T.disc(g, 22, 22, 19, INK); T.disc(g, 22, 22, 16, '#ff5a2c'); T.disc(g, 20, 20, 11, '#ffa03a'); T.disc(g, 18, 18, 6, '#fff0a0'); }],
    crystal: [30, 56, 15, 28, function (g) { g.beginPath(); g.moveTo(15, 2); g.lineTo(27, 18); g.lineTo(23, 44); g.lineTo(15, 54); g.lineTo(7, 44); g.lineTo(3, 18); g.closePath(); T.fillStroke(g, '#b48cff', INK, 4); g.fill(); g.beginPath(); g.moveTo(15, 2); g.lineTo(3, 18); g.lineTo(13, 50); g.closePath(); g.fillStyle = '#e2ccff'; g.fill(); }],
    // 武器（にぎりが下。上が先）
    katana: [40, 132, 20, 116, function (g) { g.beginPath(); g.moveTo(14, 96); g.quadraticCurveTo(10, 44, 26, 4); g.quadraticCurveTo(32, 46, 26, 96); g.closePath(); T.fillStroke(g, '#eef2ff', INK, 5); g.fill(); g.beginPath(); g.moveTo(22, 94); g.quadraticCurveTo(20, 46, 27, 14); g.strokeStyle = '#a8b4e0'; g.lineWidth = 3; g.stroke(); T.ell(g, 20, 98, 15, 5, '#ffc93c', INK, 4); T.rrect(g, 15, 102, 10, 26, 4); T.fillStroke(g, '#2f3580', INK, 4); g.fill(); }],
    yari: [40, 176, 20, 120, function (g) { T.rrect(g, 16, 40, 8, 132, 4); T.fillStroke(g, '#a5302e', INK, 4.5); g.fill(); g.beginPath(); g.moveTo(20, 2); g.lineTo(31, 30); g.lineTo(20, 46); g.lineTo(9, 30); g.closePath(); T.fillStroke(g, '#eef2ff', INK, 5); g.fill(); T.rrect(g, 11, 44, 18, 8, 3); T.fillStroke(g, '#ffc93c', INK, 3.5); g.fill(); }],
    kama: [86, 104, 43, 90, function (g) { [-1, 1].forEach(function (s) { g.save(); g.translate(43, 90); g.rotate(s * 0.62); g.beginPath(); g.moveTo(-6, -24); g.lineTo(-7, -72); g.lineTo(0, -86); g.lineTo(7, -72); g.lineTo(6, -24); g.closePath(); T.fillStroke(g, '#eef2ff', INK, 5); g.fill(); T.rrect(g, -10, -28, 20, 7, 3); T.fillStroke(g, '#ffc93c', INK, 3.5); g.fill(); T.rrect(g, -5, -22, 10, 22, 4); T.fillStroke(g, '#a5302e', INK, 4); g.fill(); g.restore(); }); }],
    tsuchi: [92, 132, 46, 116, function (g) { T.rrect(g, 41, 44, 10, 84, 4); T.fillStroke(g, '#a5302e', INK, 4.5); g.fill(); T.rrect(g, 8, 6, 76, 44, 9); T.fillStroke(g, '#8a94b8', INK, 6); g.fill(); g.fillStyle = '#c2cae2'; g.fillRect(14, 11, 64, 8); T.rrect(g, 2, 12, 13, 32, 5); T.fillStroke(g, '#ffc93c', INK, 4.5); g.fill(); T.rrect(g, 77, 12, 13, 32, 5); T.fillStroke(g, '#ffc93c', INK, 4.5); g.fill(); }],
    gunbai: [84, 132, 42, 116, function (g) { T.rrect(g, 37, 70, 10, 58, 4); T.fillStroke(g, '#5a3a20', INK, 4.5); g.fill(); g.beginPath(); g.moveTo(42, 6); g.bezierCurveTo(62, 4, 82, 20, 72, 42); g.bezierCurveTo(84, 62, 62, 82, 42, 78); g.bezierCurveTo(22, 82, 0, 62, 12, 42); g.bezierCurveTo(2, 20, 22, 4, 42, 6); g.closePath(); T.fillStroke(g, '#2f9a8c', INK, 6); g.fill(); T.disc(g, 42, 42, 17, INK); T.disc(g, 42, 42, 13.5, '#ffd84a'); }],
  };
  function pic(name) { var d = DRAW[name]; return pics[name] || (pics[name] = T.sprite(d[0], d[1], d[2], d[3], d[4])); }
  // 先に作っておく（main.js の prewarm。出てきた瞬間のフレームを長くしない）
  var NEED = { kusa: ['petal'], take: ['stalk', 'stump', 'chunk', 'leaf'], yuki: ['snow'], umi: ['drop'], kazan: ['fire'], hoshi: ['crystal', 'fire', 'drop'], duelR: ['katana'], duelB: ['yari'], duelY: ['kama'], duelG: ['tsuchi'], duelP: ['gunbai'] };
  L.warm = function (look) { (NEED[String(look || '').split('@')[0].replace('lord_', '')] || []).forEach(pic); };

  // 粒：絵 name を n こ、(x, y) から はじけさせる。up = 上へ飛ぶ速さ、w = 横の広がり、s = 大きさ
  function burst(name, n, x, y, u, up, w, s, life) {
    for (var i = 0; i < n; i++) Fx.spawn(pic(name), x + rnd(-24, 24) * u, y + rnd(-20, 20) * u, rnd(-w, w) * u, -rnd(up * 0.5, up) * u, rnd(0.7, 1) * (life || 0.9), rnd(0.8, 1.2) * s * u, 0.6 * s * u, 1, 0.5, 1300 * u, rnd(0, 6), rnd(-9, 9));
  }

  // ------------------------------------------------------------ 出てくるとき。b = field.js の武将、look = 見た目の名前（'lord_take@haru'・'duelR' など）
  var ARMS = { duelR: 'katana', duelB: 'yari', duelY: 'kama', duelG: 'tsuchi', duelP: 'gunbai' };
  L.attach = function (b, look) {
    var id = String(look || '').split('@')[0];
    b.arm = ARMS[id] || '';
    b.way = b.kind === 'duel' ? id : id.indexOf('lord_') === 0 ? id.slice(5) : '';
    b.w = { t: 0, next: 1.4, j: -1, grow: 0, size: b.way === 'yuki' ? 1.26 : 1, kick: 0, ball: 0, mode: 0, land: 0 };
  };
  // わざを かえた武将：武器も替わる
  L.turn = function (b, look) { var id = String(look || '').split('@')[0]; if (ARMS[id]) { b.arm = ARMS[id]; b.way = id; } };

  function leftK(b) { return clamp((b.total - b.hits) / b.total, 0, 1); }
  // 分身・花びらの残り：連撃の間に へっていき、気絶したら 0
  function guardN(b, max) { var c = Math.max(1, b.total - 2); return b.stun ? 0 : Math.ceil(max * clamp((c - b.hits) / c, 0, 1)); }
  var MODES = ['kumo', 'kazan', 'umi', 'machi'];
  function wayOf(b) { return b.way === 'hoshi' ? MODES[b.w.mode % MODES.length] : b.way; }

  // ------------------------------------------------------------ 毎フレーム（立っている間だけ。戻り値 true ＝ field.js の足ぶみを しない）
  L.step = function (b, dt) {
    var w = b.w, u = F.u, way = wayOf(b), x = b.x * F.W, y = F.gy(b.z), k = b.size * u / 220, own = false;
    if (!w) return false;
    w.t += dt; w.grow = Math.min(1, w.grow + dt * 2.6);
    if (w.kick > 0) w.kick = Math.max(0, w.kick - dt * 2.2);
    if (w.land > 0) w.land = Math.max(0, w.land - dt * 2.5);
    if (b.way === 'yuki') { w.size += (1.26 - 0.5 * (1 - leftK(b)) - w.size) * Math.min(1, dt * 7); w.ball = b.stun ? 0 : Math.min(1, w.ball + dt * 0.17); }
    if (b.stun) { w.j = -1; return true; }
    if (way === 'kumo') {                          // とび上がる → 影が大きくなる → ドカン
      own = true;
      if (w.j < 0) { w.next -= dt; b.hop = 0; if (w.next <= 0) { w.j = 0; Fx.dust(x, y, u, 6, 1); } } else {
        w.j += dt;
        b.hop = (w.j < 0.34 ? Math.sin(w.j / 0.34 * 1.57) : w.j < 0.82 ? 1 : Math.max(0, 1 - Math.pow((w.j - 0.82) / 0.16, 2))) * 205 * u;
        if (w.j >= 0.98) { w.j = -1; w.next = rnd(2.0, 3.0); w.land = 1; b.hop = 0; bolt(x, y, k, 2); Fx.dust(x, y, u, 14, 1.6); Fx.shake(6); F.startle(0.9); if (F.onStomp) F.onStomp(b.kind); }
      }
    } else if (way === 'kazan') {                  // ときどき、頭から火の玉
      w.next -= dt;
      if (w.next <= 0) { w.next = rnd(1.2, 1.9); w.kick = 0.7; fire(x, y - 205 * k, u, 4, 0.85); Fx.shake(2); }
    } else if (way === 'duelB') { own = true; b.hop = 0; }
    else if (way === 'duelP') { own = true; b.hop = 0; }
    else if (way === 'duelY') { own = true; b.hop = Math.abs(Math.sin(w.t * 6.2)) * 13 * u; }
    else if (way === 'umi') { own = true; b.hop = 0; if (Math.random() < dt * 7) Fx.spawn(pic('drop'), x + rnd(-80, 80) * k, y - 8 * k, rnd(-40, 40) * u, -rnd(120, 260) * u, 0.5, 0.5 * u, 0.3 * u, 1, 0.4, 700 * u, rnd(-0.4, 0.4), 0); }
    else if (way === 'machi') own = true;
    return own;
  };
  function fire(x, y, u, n, pw) {                  // 火の玉は、左（自分の群れ）へ 弧をえがいて落ちる
    for (var i = 0; i < n; i++) Fx.spawn(pic('fire'), x + rnd(-10, 10) * u, y, -rnd(60, 420) * u * pw, -rnd(380, 720) * u * pw, rnd(0.9, 1.25), rnd(1.1, 1.8) * u, 1.0 * u, 1, 0.8, 1150 * u, 0, rnd(-6, 6));
    Fx.spawn(Art.puff, x, y - 10 * u, rnd(-20, 20) * u, -70 * u, 0.8, 1.2 * u, 2.6 * u, 0.7, 0, 0);
  }
  function bolt(x, y, k, n) { for (var i = 0; i < n; i++) Fx.slash({ k: 'bolt', d: 0.26, delay: i * 0.05, x: x + (i - (n - 1) / 2) * rnd(90, 150) * k, y: y, h: 330 * k, seed: Math.random() }); }

  // ------------------------------------------------------------ 一撃を受けた（よろいが割れるのと同時）。last = たおれる一撃
  L.hit = function (b, last) {
    var w = b.w, u = F.u, way = b.way === 'hoshi' ? 'hoshi' : b.way, x = b.x * F.W, y = F.gy(b.z), k = b.size * u / 220;
    if (!w) return;
    w.kick = 1; w.next = Math.max(w.next, 1.6);
    if (w.j >= 0) { w.j = -1; b.hop = 0; Fx.dust(x, y, u, 12, 1.5); }      // 空中で打たれた：その場に落ちる
    if (way === 'kusa') burst('petal', 14, x, y - 110 * k, u, 620, 420, 1.2, 1.1);
    else if (way === 'take') { burst('chunk', 5, x + 100 * k, y - 80 * k, u, 720, 300, 1.2); burst('leaf', 7, x + 90 * k, y - 120 * k, u, 520, 320, 1, 1.1); }
    else if (way === 'yuki') { if (w.ball > 0.12) burst('snow', 9, x, y - 250 * k * w.size, u, 560, 380, 0.5); else burst('snow', 5, x, y - 120 * k, u, 480, 340, 0.4); w.ball = 0; Fx.dust(x, y - 60 * k, u, 6, 1.4); }
    else if (way === 'umi') { b.spin = 1; burst('drop', 18, x, y - 40 * k, u, 820, 360, 1.3); }
    else if (way === 'kazan') { fire(x, y - 205 * k, u, 9, 1.15); Fx.shake(14); F.startle(1); }
    else if (way === 'machi') { popClone(b, x, y, k, u); }
    else if (way === 'kumo') bolt(x, y, k, 3);
    else if (way === 'hoshi') { burst('crystal', 4, x, y - 110 * k, u, 640, 380, 0.8); w.mode++; w.next = 0.5; }
    else if (way === 'duelB' || way === 'duelP') b.spin = 1;
    if (last && b.arm) {                           // さいごの一撃：武器が くるくる飛んでいく
      Fx.spawn(pic(b.arm), x + 76 * k, y - 90 * k, -rnd(120, 260) * u, -rnd(760, 940) * u, 1.15, k, 0.8 * k, 1, 0.9, 1500 * u, 0, -13);
      b.arm = '';
    }
  };
  function clonePos(b, i) { var a = b.w.t * 1.7 + i * 6.283 / CLONE_MAX; return { x: Math.cos(a) * 150 - 6, y: -22 + Math.sin(a) * 32, s: 0.74 + 0.1 * Math.sin(a) }; }
  function popClone(b, x, y, k, u) {
    var n = guardN(b, CLONE_MAX), q = clonePos(b, n);
    if (n >= CLONE_MAX) return;
    Fx.sparks(x + q.x * k, y + (q.y - 70) * k, u, 12, 1.1); Fx.dust(x + q.x * k, y + (q.y - 40) * k, u, 8, 1.3);
  }

  // ------------------------------------------------------------ 立ち方：絵の位置・大きさ・かたむきを変える。out = { x, y, sx, sy, rot }（加える量・倍率）
  // 大王の体つき（横・たて）：たけやぶ＝ひょろ長い ／ うずしお＝平べったい ／ ふんか＝どっしり ／ ちょうちん＝たて長 ／ かみなり＝小さくて すばやい ／ ほしの大王＝いちばん大きい
  var SHAPE = { take: [0.84, 1.2], umi: [1.24, 0.9], kazan: [1.16, 1.06], machi: [0.9, 1.1], kumo: [0.94, 0.92], hoshi: [1.1, 1.14], kusa: [1.04, 0.98] };
  L.pose = function (b, t, out) {
    var w = b.w, way, k = b.size * F.u / 220, kick;
    out.x = out.y = out.rot = 0; out.sx = out.sy = 1;
    if (!w) return;
    way = wayOf(b); kick = w.kick;
    if (SHAPE[b.way]) { out.sx = SHAPE[b.way][0]; out.sy = SHAPE[b.way][1]; }
    if (b.way === 'yuki') { out.sx = out.sy = w.size * (1 + 0.1 * Math.sin(kick * 18) * kick); }
    if (b.stun || b.dying >= 0 || (F.clashOn === 'boss' && F.gapA < 0.02) || b.wind) return;
    if (way === 'umi') { out.x = Math.sin(w.t * 1.5) * 62 * k; out.y = -(16 + 9 * Math.sin(w.t * 3)) * k; out.rot = Math.cos(w.t * 1.5) * 0.13; }
    else if (way === 'kazan') { out.x = Math.sin(t * 46) * 3.2 * k * (0.35 + kick); out.sy *= 1 + 0.1 * Math.sin(kick * 3.14); }
    else if (way === 'kumo') { if (w.land > 0) { out.sx *= 1 + 0.2 * w.land; out.sy *= 1 - 0.2 * w.land; } else if (w.j < 0 && w.next < 0.25) { out.sy = 0.88; out.sx = 1.08; } }
    else if (way === 'machi') out.x = Math.sin(w.t * 1.7) * 26 * k;
    else if (way === 'duelR') { out.x = -Math.sin(kick * 3.14) * 34 * k; out.rot = -0.12 * Math.sin(kick * 3.14); }
    else if (way === 'duelB') { out.x = Math.sin(w.t * 2.3) * 30 * k; out.rot = 0.05; }
    else if (way === 'duelY') { out.sy = 1 - 0.22 * Math.abs(Math.sin(kick * 9.4)) * kick; out.sx = 2 - out.sy; }
    else if (way === 'duelG') { out.sx = 1.07; out.rot = -0.22 * Math.sin(kick * 3.14); }
    else if (way === 'duelP') { out.y = -(20 + 12 * Math.sin(w.t * 1.9)) * k; out.rot = Math.sin(w.t * 1.2) * 0.06; }
    if (b.way === 'hoshi') out.y -= (8 + 6 * Math.sin(w.t * 2)) * k;
    if (F.clashOn === 'boss') { out.x *= F.gapA; out.y *= F.gapA; out.rot *= F.gapA; }      // 押し合いから はなれている間だけ、自分の動きを見せる
  };

  // ------------------------------------------------------------ 体のうしろに描くもの（x, y = 足もと・k = 大きさ）
  function ring(ctx, name, n, max, x, y, k, t, front, r, s) {
    for (var i = 0; i < n; i++) {
      var a = t + i * 6.283 / n, z = Math.sin(a);
      if ((z > 0) !== front) continue;
      ctx.save(); ctx.translate(x + Math.cos(a) * r * k, y - 104 * k + z * r * 0.34 * k); ctx.rotate(a + t * 0.6); ctx.scale(k * s * (0.9 + 0.2 * z), k * s * (0.9 + 0.2 * z));
      Art.put(ctx, pic(name), 0, 0, 1); ctx.restore();
    }
  }
  function drawClones(ctx, b, x, y, k) {          // いつも本物のうしろ（どれが本物かは迷わせない）
    var n = guardN(b, CLONE_MAX), i, q, j, p = b.art;
    for (i = 0; i < n; i++) {
      q = clonePos(b, i);
      ctx.globalAlpha = 0.78;
      Art.put(ctx, p.base, x + q.x * k, y + q.y * k, k * q.s);
      for (j = 0; j < p.plates.length; j++) Art.put(ctx, p.plates[j], x + q.x * k, y + q.y * k, k * q.s);
      ctx.globalAlpha = 1;
    }
  }
  L.behind = function (ctx, b, x, y, k, t) {
    var w = b.w, way, gy = F.gy(b.z), i, r;
    if (!w || b.dying >= 0 || b.flee >= 0) return;
    way = wayOf(b);
    if (b.way === 'kusa') ring(ctx, 'petal', guardN(b, PETALS), PETALS, x, y, k, w.t * (1.1 + b.charge), false, 124 + 16 * b.pulse, 1.35);
    if (b.way === 'hoshi') ring(ctx, 'crystal', guardN(b, CRYSTALS), CRYSTALS, x, y, k, w.t * 1.2, false, 132 + 14 * b.pulse, 1.05);
    if (way === 'machi' && !b.stun) drawClones(ctx, b, b.x * F.W, gy, k);
    if (way === 'kumo' && b.hop > 4) {             // 影：高いほど大きく こい（落ちてくる！）
      r = b.hop / (205 * F.u); ctx.globalAlpha = 0.28 + 0.3 * r; ctx.fillStyle = '#12123c';
      ctx.beginPath(); ctx.ellipse(b.x * F.W, gy, (70 + 86 * r) * k, (12 + 16 * r) * k, 0, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;
    }
    if (way === 'umi') {                           // うず：足もとで回る波の輪
      for (i = 0; i < 3; i++) { r = (62 + i * 30 + 6 * Math.sin(w.t * 4 + i)) * k; ctx.beginPath(); ctx.ellipse(x, gy - 2 * k, r, r * 0.27, 0, w.t * (5 - i) + i, w.t * (5 - i) + i + 4.4); ctx.strokeStyle = i % 2 ? '#e8faff' : '#54b8e8'; ctx.lineWidth = (11 - 2 * i) * k; ctx.lineCap = 'round'; ctx.stroke(); }
    }
    if (way === 'kazan') { ctx.globalAlpha = 0.5 + 0.5 * w.kick; Art.put(ctx, Art.glowR, x, y - 190 * k, k * (3 + 3 * w.kick)); ctx.globalAlpha = 1; }
  };
  // ------------------------------------------------------------ 体の前に描くもの
  L.front = function (ctx, b, x, y, k, t) {
    var w = b.w, way, gy = F.gy(b.z), i, n, a, s, c;
    if (!w || b.dying >= 0 || b.flee >= 0) return;
    way = wayOf(b);
    if (b.way === 'kusa') ring(ctx, 'petal', guardN(b, PETALS), PETALS, x, y, k, w.t * (1.1 + b.charge), true, 124 + 16 * b.pulse, 1.35);
    if (b.way === 'hoshi') ring(ctx, 'crystal', guardN(b, CRYSTALS), CRYSTALS, x, y, k, w.t * 1.2, true, 132 + 14 * b.pulse, 1.05);
    if (b.way === 'take') {                        // 竹のかべ：残っているものは立ち、折れたものは切り株
      n = guardN(b, STALKS);
      for (i = 0; i < STALKS; i++) {
        s = k * (0.92 + 0.12 * ((i * 0.37) % 1)); c = x + (62 + i * 24) * k; a = gy + (i % 2 ? 9 : -5) * k;
        if (i >= STALKS - n) { ctx.save(); ctx.translate(c, a); ctx.rotate(Math.sin(t * 1.7 + i) * 0.035 + 0.05 * b.pulse * Math.sin(t * 22 + i)); Art.putX(ctx, pic('stalk'), 0, 0, s, s * w.grow); ctx.restore(); }
        else Art.put(ctx, pic('stump'), c, a, s);
      }
    }
    if (b.way === 'yuki' && w.ball > 0.05) {       // 頭の上の雪玉：考えている間に 大きくなる
      s = w.ball; ctx.save(); ctx.translate(x + Math.sin(w.t * 2.4) * 10 * k, y - (228 * w.size + 34 * s) * k); ctx.rotate(w.t * 1.8); Art.put(ctx, pic('snow'), 0, 0, k * (0.35 + 1.15 * s)); ctx.restore();
    }
    if (way === 'umi') {                           // 前の波がしら
      ctx.beginPath(); ctx.moveTo(x - 104 * k, gy + 12 * k);
      for (i = 0; i < 5; i++) ctx.quadraticCurveTo(x + (-92 + i * 42) * k, gy - (20 + 8 * Math.sin(w.t * 5 + i)) * k, x + (-66 + i * 42) * k, gy + 2 * k);
      ctx.lineTo(x + 108 * k, gy + 12 * k); ctx.closePath(); ctx.fillStyle = '#54b8e8'; ctx.strokeStyle = INK; ctx.lineWidth = 4.5 * k; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
    }
    if (b.arm && !b.stun) {                        // 武将の武器：考えている間は ゆっくりふりかぶり、力をためると高く上げる。受けると はじかれる
      s = pic(b.arm); a = 0.32 + Math.sin(w.t * 2.1) * 0.09 - 0.62 * b.charge + (b.arm === 'kama' ? Math.sin(w.t * 4) * 0.14 : 0) + 1.25 * Math.sin(w.kick * 3.14) * w.kick;
      ctx.save(); ctx.translate(x + 90 * k, y - (64 + 16 * b.charge) * k); ctx.rotate(a); Art.put(ctx, s, 0, 0, k * 1.02); ctx.restore();
    }
  };

  // ------------------------------------------------------------ よろいの ひび（正しい1字ごとに1本ふえる。さいごの1字で割れる）
  var CRACKS = [[78, 118, 88, 132, 80, 144, 92, 160], [128, 128, 118, 142, 130, 152, 122, 170], [100, 104, 106, 122, 97, 134], [60, 140, 74, 150, 66, 164], [146, 118, 138, 134, 150, 144]];
  L.cracks = function (ctx, n, x, y, kx, ky) {
    var i, j, c;
    if (!(n > 0)) return;
    ctx.beginPath();
    for (i = 0; i < n && i < CRACKS.length; i++) { c = CRACKS[i]; ctx.moveTo(x + (c[0] - 100) * kx, y + (c[1] - 206) * ky); for (j = 2; j < c.length; j += 2) ctx.lineTo(x + (c[j] - 100) * kx, y + (c[j + 1] - 206) * ky); }
    ctx.lineJoin = 'miter'; ctx.lineCap = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = 8 * Math.abs(kx); ctx.stroke();
    ctx.strokeStyle = '#fff6c4'; ctx.lineWidth = 3.4 * Math.abs(kx); ctx.stroke();
  };
})();
