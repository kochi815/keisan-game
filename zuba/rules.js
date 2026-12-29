/*
 * ズバッと！ほしがえし — 国ごとの決まり（8つの国に1つずつ。絵と、敵の へり方だけ）
 *   kusa  くさはら   … 切った所に 花がさく（広がっていく）
 *   take  たけばやし … 群れの前に 竹。切ると ななめに倒れて、うしろの敵を 下じきに
 *   yuki  ゆきやま   … 主人公の横の雪玉が 正解ごとに大きくなって、3つ目で ころがり、列ごとつぶす
 *   umi   うみ       … 敵は船に乗っている。手前の船から 1そうずつ しずむ
 *   kazan かざん     … 切った所から、少しおくれて 火柱がふき上がり、もう一度とぶ
 *   machi じょうかまち … 大だての列。1発目で たてが割れ、2発目で うしろが まるごと とぶ
 *   kumo  くもの うえ … 切ると 雲に穴があいて、敵は下へ おちる。穴は 群れが いなくなるまで のこる
 *   hoshi ほしの みやこ … 群れごとに、ちがう国の決まりが出る
 * 約束：答え方・問題・星の数・群れを何発で からっぽにするか は、どの国も同じ（war.js が決める）。ここは「どう へって見えるか」だけ。だから、考えなくても損はしない。
 * strike.js の normal から strike() が呼ばれ、いまの決まりに合う 飛び方・えぐり方・おまけの絵を返す。毎フレームは drawImage と少しの線だけ。
 * tools/sim-zuba.js では読まない（絵だけなので）。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Tune = ZB.Tune, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, T = Art.tools, INK = ZB.Ink;
  var L = (ZB.Rules = {});
  var kuni = 'kusa', cur = 'kusa', turn = 0, on = false;
  var decals = [];               // 地面にのこるもの：花 { x, z, k, t, s } ／ 雲の穴 { x, z, r, t }
  var things = [];               // うごくもの（倒れる竹・ころがる雪玉・しずむ船・火柱の予約）
  var stalks = [], ball = 0, ballA = 0, ships = null, shields = 0, shieldT = 0, owe = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  var pics = {};
  function pic(name, w, h, ax, ay, fn) { return pics[name] || (pics[name] = T.sprite(w, h, ax, ay, fn)); }

  L.use = function (id) { kuni = id; cur = id === 'hoshi' ? 'kusa' : id; turn = 0; };
  L.now = function () { return cur; };
  L.reset = function () { decals.length = things.length = 0; stalks.length = 0; ball = ballA = 0; ships = null; shields = 0; owe = 0; on = false; };
  var ORDER = ['yuki', 'take', 'kazan', 'umi', 'machi', 'kumo'];
  // 新しい群れが入ってきた
  L.wave = function (kind) {
    var i;
    on = kind === 'saki' || kind === 'van' || kind === 'melee';
    if (on && kuni === 'hoshi') cur = ORDER[turn++ % ORDER.length];
    ships = null; stalks.length = 0; shields = 0; owe = 0;
    if (on) decals = decals.filter(function (d) { return d.k !== 'hole'; });
    if (!on) return;
    if (cur === 'take') for (i = 0; i < 9; i++) stalks.push({ x: Tune.frontX0 + 0.09 + rnd(-0.018, 0.018) + (i % 2 ? 0.024 : 0), z: 0.03 + i * 0.118, up: true, g: Math.floor(i / 3), t: 0, h: rnd(0.9, 1.12) });
    if (cur === 'machi') { shields = 6; shieldT = 0; }
    if (cur === 'umi') board();
  };
  // 海：群れを4そうの船に分けて乗せる
  var DECK = [{ off: 0.03, z: 0.5 }, { off: 0.26, z: 0.1 }, { off: 0.27, z: 0.92 }, { off: 0.5, z: 0.5 }];
  function board() {
    var i = 0;
    ships = DECK.map(function (d, k) { return { off: d.off, z: d.z, k: k, n: 0, sink: -1, ph: k * 1.7 }; });
    F.lanes.forEach(function (lane) { lane.forEach(function (m) { var s = i++ % 4, a = rnd(0, 6.283), r = Math.sqrt(Math.random()); m.ship = s; m.sx = Math.cos(a) * r * 0.125; m.z = clamp(DECK[s].z + Math.sin(a) * r * 0.1, 0.01, 0.99); ships[s].n++; }); });
    L.regroup();
  }
  // 列の詰め方を決まりが持つとき true（海：船の上の場所のまま）
  L.regroup = function () {
    if (!ships) return false;
    F.lanes.forEach(function (lane) { lane.forEach(function (m) { if (m.ship != null) m.off = ships[m.ship].off + 0.13 - m.sx; }); lane.sort(function (a, b) { return a.off - b.off; }); });
    return true;
  };

  // 一撃：どう飛ばすか。c = { shape: 技の形, n: 飛ばす数, clear: からっぽになるか, v: 0〜2, x: 主人公の x }。戻り値 { shape, n, carve, value, tilt } ＋ 絵は after(res)
  L.strike = function (c) {
    var o = { shape: c.shape, n: c.n, carve: null, value: null, after: null }, g, u = F.u, i, fx = F.frontX(), s;
    if (!on) return o;
    flush();
    if (cur === 'kusa') o.after = function (res, list) { bloom(res, c.n); };
    else if (cur === 'take') {
      g = -1; for (i = 0; i < stalks.length; i++) if (stalks[i].up) { g = stalks[i].g; break; }
      if (g >= 0) {
        stalks.forEach(function (q, k) { if (q.g === g || c.clear) { q.up = false; things.push({ k: 'bamboo', t: -0.02 * (k % 3), d: 0.95, x: q.x, z: q.z, h: q.h }); Fx.sparks(q.x * F.W, F.gy(q.z) - 40 * u, u, 4, 0.8); } });
        o.shape = c.clear ? c.shape : 'thrust'; o.value = c.clear ? null : (function (z0) { return function (m, tx) { return tx * 0.25 - Math.abs(m.z - z0); }; })(0.15 + g * 0.35);      // 竹が倒れこんだ所
        ZB.Sfx.rule('take');
      }
    } else if (cur === 'yuki') {
      ball++;
      if (ball >= 3 || c.clear) { things.push({ k: 'ball', t: 0, d: 0.62, x: F.hero.x - 0.13, z: 0.72, r: 52 }); ball = 0; ballA = 0; o.shape = c.clear ? 'all' : 'bowl'; o.value = c.clear ? null : function (m, tx) { return tx * 0.15 - Math.abs(m.z - 0.66); }; ZB.Sfx.rule('yuki'); }
    } else if (cur === 'umi' && ships) {
      o.value = function (m, tx) { return (m.ship == null ? 9 : -m.ship * 3) + tx; };
      o.after = function () { sinkEmpty(); };
    } else if (cur === 'kazan') {
      if (!c.clear) { owe = Math.round(c.n * 0.45); o.n = c.n - owe; }
      o.after = function (res) { things.push({ k: 'fire', t: -0.5, d: 0.7, x: res.cx / F.W, y: res.cy + 34 * u, n: owe, boom: false }); };
    } else if (cur === 'machi') {
      if (shields > 0 && !c.clear) {
        for (i = 0; i < shields; i++) { s = shieldAt(i); Fx.shards(s.x, s.y - 40 * u, u, 5, 1.5); }
        shields = 0; owe = Math.round(c.n * 0.6); o.n = c.n - owe; o.value = function (m, tx) { return tx; };
        Fx.slash({ k: 'ring', d: 0.3, x: fx * F.W, y: F.gy(0.5) - 30 * u, r0: 30, r1: 300, flat: 1.1, gold: true });
        ZB.Sfx.rule('machi');
      } else { o.n = c.n + owe; owe = 0; o.shape = c.clear ? c.shape : 'thrust'; if (!c.clear) { shields = 6; shieldT = -0.55; o.value = function (m, tx) { return tx - (m.z - 0.5) * (m.z - 0.5) * 0.25; }; } }
    } else if (cur === 'kumo') {
      o.shape = 'fall'; o.carve = c.shape;
      o.after = function (res) {
        var n = c.shape === 'triple' ? 3 : c.shape === 'thrust' ? 2 : 1, k;
        for (k = 0; k < n; k++) decals.push({ k: 'hole', x: res.cx / F.W + (n > 1 ? (k - (n - 1) / 2) * 0.1 : 0), z: n > 2 ? 0.16 + 0.34 * k : clamp((res.cy + 20 * u - F.hz) / F.G * 1.4 - 0.18, 0.12, 0.88), r: (n > 1 ? 46 : 74) + rnd(-6, 10), t: 0 });
        while (decals.length > 40) decals.shift();
      };
    }
    return o;
  };
  // 必殺技が当たった：大だて・竹・船・雪玉も いっぺんに（それから からっぽ）
  L.smash = function () {
    var i, s, u = F.u;
    if (!on) return;
    for (i = 0; i < shields; i++) { s = shieldAt(i); Fx.shards(s.x, s.y - 40 * u, u, 9, 1.9); }
    stalks.forEach(function (q, k) { if (q.up) { q.up = false; things.push({ k: 'bamboo', t: -0.015 * (k % 5), d: 0.95, x: q.x, z: q.z, h: q.h }); } });
    if (ball) { things.push({ k: 'ball', t: 0, d: 0.62, x: F.hero.x - 0.13, z: 0.72, r: 52 }); ball = 0; ballA = 0; }
    L.clear();
  };
  // からっぽになった
  L.clear = function () {
    var u = F.u, i;
    if (!on) return;
    if (cur === 'kusa') { for (i = 0; i < 26; i++) Fx.spawn(petal(i % 3), rnd(0, 0.8) * F.W, F.gy(rnd(0.1, 1)), rnd(-60, 160) * u, -rnd(180, 520) * u, rnd(0.9, 1.6), 1.1 * u, 0.8 * u, 1, 0, 260 * u, rnd(0, 6), rnd(-5, 5)); for (i = 0; i < 10; i++) flower(rnd(0.03, 0.62), rnd(0.05, 0.97)); }
    if (ships) ships.forEach(sink);
    shields = 0; owe = 0;
    if (cur === 'umi') ZB.Sfx.rule('umi');
    decals.forEach(function (d) { if (d.k === 'hole') d.out = 0; });
  };
  function flush() { things.forEach(function (q) { if (q.k === 'fire' && !q.boom) erupt(q); }); }

  // ---- 花
  var COL = ['#ffd23c', '#ff9ac8', '#ffffff'];
  function petal(i) { return pic('petal' + i, 14, 14, 7, 7, function (g) { T.ell(g, 7, 7, 5.6, 3.6, COL[i], INK, 1.4); }); }
  function flowerPic(i) { return pic('flower' + i, 34, 40, 17, 38, function (g) { var k, a; T.line(g, 17, 38, 17, 20, '#2f7a3c', 3.4); T.ell(g, 11, 31, 6, 2.8, '#5fae52', INK, 1.4); for (k = 0; k < 5; k++) { a = k * 1.2566 - 1.57; T.disc(g, 17 + Math.cos(a) * 7, 14 + Math.sin(a) * 7, 6.4, INK); } for (k = 0; k < 5; k++) { a = k * 1.2566 - 1.57; T.disc(g, 17 + Math.cos(a) * 7, 14 + Math.sin(a) * 7, 4.9, COL[i]); } T.disc(g, 17, 14, 5, INK); T.disc(g, 17, 14, 3.6, i === 0 ? '#e8553d' : '#ffb03a'); }); }
  function flower(x, z) { decals.push({ k: 'flower', x: x, z: z, i: Math.floor(Math.random() * 3), t: -rnd(0.1, 0.5), s: rnd(0.75, 1.15) }); while (decals.length > 64) decals.shift(); }
  function bloom(res, n) { var i, c = Math.min(9, 3 + Math.round(n / 6)); for (i = 0; i < c; i++) flower(clamp(res.cx / F.W + rnd(-0.13, 0.13), 0.02, 0.7), clamp(rnd(0.08, 0.96), 0, 1)); }

  // ---- 船
  function hull() { return pic('hull', 260, 96, 130, 40, function (g) { g.beginPath(); g.moveTo(6, 18); g.quadraticCurveTo(130, 40, 254, 10); g.quadraticCurveTo(246, 70, 200, 86); g.lineTo(56, 86); g.quadraticCurveTo(16, 70, 6, 18); g.closePath(); T.fillStroke(g, '#a8643a', INK, 7); g.fill(); g.save(); g.clip(); g.fillStyle = '#7a4426'; g.fillRect(0, 60, 260, 40); g.strokeStyle = 'rgba(27,32,80,0.4)'; g.lineWidth = 3; [38, 52, 68].forEach(function (y) { g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(130, y + 16, 260, y - 6); g.stroke(); }); g.fillStyle = '#ffc93c'; g.fillRect(0, 26, 260, 6); g.restore(); }); }
  function sail() { return pic('sail', 90, 150, 14, 146, function (g) { T.line(g, 14, 146, 14, 6, INK, 9); T.line(g, 14, 146, 14, 6, '#8a5a2a', 4.4); g.beginPath(); g.moveTo(18, 12); g.quadraticCurveTo(92, 40, 74, 104); g.lineTo(18, 96); g.closePath(); T.fillStroke(g, '#fff7e0', INK, 5.5); g.fill(); T.starPath(g, 48, 62, 15, 6.6); g.fillStyle = '#e8553d'; g.fill(); }); }
  function sinkEmpty() { var n = [0, 0, 0, 0]; if (!ships) return; F.lanes.forEach(function (l) { l.forEach(function (m) { if (m.ship != null) n[m.ship]++; }); }); ships.forEach(function (s, k) { s.n = n[k]; if (!n[k]) sink(s); }); }
  function sink(s) { if (s.sink >= 0) return; s.sink = 0; s.x0 = F.frontX() - s.off - 0.13; splash(s.x0 * F.W, F.gy(s.z)); ZB.Sfx.rule('umi'); }
  function splash(x, y) { var i, u = F.u, d = pic('drop', 18, 26, 9, 15, function (g) { g.beginPath(); g.moveTo(9, 2); g.quadraticCurveTo(18, 15, 9, 23); g.quadraticCurveTo(0, 15, 9, 2); T.fillStroke(g, '#c8f0ff', INK, 2.4); g.fill(); }); for (i = 0; i < 16; i++) Fx.spawn(d, x + rnd(-90, 90) * u, y, rnd(-190, 190) * u, -rnd(260, 720) * u, rnd(0.5, 0.9), rnd(0.8, 1.5) * u, 0.5 * u, 1, 0.5, 1200 * u, 0, rnd(-3, 3)); Fx.slash({ k: 'ring', ground: true, d: 0.7, x: x, y: y + 10 * u, r0: 40, r1: 260, flat: 0.3 }); }
  // 船の上の敵は、波にゆられる
  L.mobY = function (m, t) { var s; if (!ships || m.ship == null || !(s = ships[m.ship])) return 0; return (Math.sin(t * 1.6 + s.ph) * 6 + 26) * F.u; };

  // ---- 大だて
  function shieldAt(i) { var z = 0.07 + i * 0.17; return { x: (F.frontX() + 0.025) * F.W, y: F.gy(z), k: F.sc(z) * F.u }; }
  function shieldPic() { return pic('shield', 72, 92, 36, 88, function (g) { T.rrect(g, 5, 5, 62, 82, 10); T.fillStroke(g, '#c43a34', INK, 7); g.fill(); g.fillStyle = '#e8655a'; g.fillRect(10, 10, 20, 70); T.disc(g, 36, 44, 19, INK); T.disc(g, 36, 44, 15, '#ffc93c'); T.starPath(g, 36, 45, 11, 4.8); g.fillStyle = '#fff6c4'; g.fill(); g.fillStyle = INK; [[14, 14], [58, 14], [14, 76], [58, 76]].forEach(function (q) { T.disc(g, q[0], q[1], 3.4, '#ffc93c'); }); }); }

  // ---- 火柱
  function erupt(q) {
    var u = F.u, i, x = q.x * F.W, res;
    q.boom = true; q.t = Math.max(q.t, 0);
    if (q.n > 0 && owe > 0) { owe = 0; var tx = q.x; res = F.pickBy(q.n, function (m, mx) { var a = (mx - tx) * 1.3, b = m.z - 0.5; return -Math.sqrt(a * a + b * b * 0.4); }); res.forEach(function (m, k) { F.launch(m, 0.02 + (k % 5) * 0.03, 'quake', k, 0.5, 1.1, false); }); }
    for (i = 0; i < 4; i++) { Fx.slash({ k: 'pillar', d: 0.42, delay: i * 0.05, x: x + (i - 1.5) * 62 * u, y: F.gy(0.2 + 0.22 * i), h: 300, w: 26 }); Fx.spawn(Art.flameR, x + (i - 1.5) * 62 * u, F.gy(0.2 + 0.22 * i), rnd(-20, 20) * u, -260 * u, 0.55, 2.4 * u, 0.8 * u, 1, 0, 0); }
    Fx.sparks(x, F.gy(0.5) - 40 * u, u, 12, 1.4); Fx.dust(x, F.gy(0.6), u, 10, 1.6); Fx.shake(8); F.startle(0.8);
    ZB.Sfx.rule('kazan');
  }

  L.update = function (dt, simDt) {
    var i, q, u = F.u;
    for (i = decals.length - 1; i >= 0; i--) { q = decals[i]; q.t += simDt; if (q.out != null) { q.out += simDt; if (q.out > 1.1) decals.splice(i, 1); } }
    for (i = things.length - 1; i >= 0; i--) {
      q = things[i]; q.t += simDt;
      if (q.k === 'fire' && !q.boom && q.t >= 0) erupt(q);
      if (q.k === 'ball' && Math.random() < simDt * 26) Fx.dust(ballX(q) * F.W + 30 * u, F.gy(q.z), u, 1, 1);
      if (q.t >= q.d) things.splice(i, 1);
    }
    ballA += (ball - ballA) * Math.min(1, dt * 9);
    if (shields) shieldT += simDt;
    if (ships) ships.forEach(function (s) { if (s.sink >= 0) s.sink += simDt; });
  };
  function ballX(q) { var k = q.t / q.d; return q.x - k * k * (3 - 2 * k) * (q.x + 0.15); }

  // ---- かく：うしろ（群れより先に）
  function stalkPic() { return pic('stalk', 34, 210, 17, 206, function (g) { var i; T.rrect(g, 8, 6, 18, 200, 5); T.fillStroke(g, '#5fae52', INK, 5); g.fill(); g.fillStyle = '#a4dc80'; g.fillRect(11, 10, 5, 190); for (i = 0; i < 5; i++) { T.rrect(g, 5, 34 + i * 36, 24, 7, 3); T.fillStroke(g, '#3f8a44', INK, 3.2); g.fill(); } g.beginPath(); g.moveTo(26, 40); g.quadraticCurveTo(40, 20, 33, 6); g.quadraticCurveTo(24, 20, 26, 40); T.fillStroke(g, '#8fd060', INK, 3); g.fill(); }); }
  function stumpPic() { return pic('stump', 34, 44, 17, 40, function (g) { T.rrect(g, 8, 14, 18, 26, 4); T.fillStroke(g, '#5fae52', INK, 5); g.fill(); g.beginPath(); g.moveTo(8, 18); g.lineTo(26, 6); g.lineTo(26, 18); g.closePath(); T.fillStroke(g, '#eef6c4', INK, 3.4); g.fill(); }); }
  function drawStalk(ctx, q, t) { var u = F.u, s = F.sc(q.z) * u * q.h, x = q.x * F.W, y = F.gy(q.z); if (!q.up) { Art.put(ctx, stumpPic(), x, y, s); return; } ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 1.4 + q.z * 9) * 0.022); Art.put(ctx, stalkPic(), 0, 0, s); ctx.restore(); }
  L.back = function (ctx, t) {
    var i, q, u = F.u, x, y, k, s;
    for (i = 0; i < decals.length; i++) {
      q = decals[i]; if (q.t < 0) continue;
      x = q.x * F.W; y = F.gy(q.z);
      if (q.k === 'flower') { k = q.t < 0.18 ? q.t / 0.18 * 1.25 : q.t < 0.3 ? 1.25 - (q.t - 0.18) / 0.12 * 0.25 : 1; Art.putX(ctx, flowerPic(q.i), x, y, F.sc(q.z) * u * q.s * k, F.sc(q.z) * u * q.s * k); continue; }
      k = Math.min(1, q.t / 0.14) * (q.out != null ? Math.max(0, 1 - q.out) : 1) * F.sc(q.z) * u;       // 雲の穴：下に 夜の空が見える
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.ellipse(x, y - 4 * u, (q.r + 13) * k, (q.r * 0.36 + 8) * k, 0, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = F.dawn > 0.5 ? '#5aa0e8' : '#1c2f86'; ctx.beginPath(); ctx.ellipse(x, y, q.r * k, q.r * 0.34 * k, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(120,170,255,0.5)'; ctx.beginPath(); ctx.ellipse(x, y + q.r * 0.1 * k, q.r * 0.78 * k, q.r * 0.2 * k, 0, 0, 6.283); ctx.fill();
    }
    if (ships) for (i = 0; i < 4; i++) {
      s = [ships[1], ships[0], ships[3], ships[2]][i];
      if (s.sink > 1.2) continue;
      x = (s.sink >= 0 ? s.x0 : shipX(s)) * F.W; y = F.gy(s.z) - Math.sin(t * 1.6 + s.ph) * 6 * u; k = F.sc(s.z) * u * 1.08;
      ctx.save();
      if (s.sink >= 0) { ctx.beginPath(); ctx.rect(x - 220 * u, y - 300 * u, 440 * u, 330 * u); ctx.clip(); }
      ctx.translate(x, y + (s.sink >= 0 ? s.sink * 130 * u : 0)); ctx.rotate(s.sink >= 0 ? -0.75 * Math.min(1, s.sink * 1.3) : Math.sin(t * 1.3 + s.ph) * 0.025);
      Art.put(ctx, sail(), 78 * k, 8 * k, k * 1.15); Art.put(ctx, hull(), 0, 0, k);
      ctx.restore();
    }
    if (!F.lastOn) for (i = 0; i < stalks.length; i++) if (stalks[i].z < 0.5 || F.boss) drawStalk(ctx, stalks[i], t);      // 1人で出てきた相手（にげモク・ばんちょう）の顔に 竹を重ねない：相手がいる間は ぜんぶ うしろ
  };
  function shipX(s) { var m = null, i, l; for (i = 0; i < F.lanes.length && !m; i++) for (l = 0; l < F.lanes[i].length && !m; l++) if (F.lanes[i][l].ship === s.k) m = F.lanes[i][l]; return m ? m.x - m.sx : F.frontX() - s.off - 0.13; }
  // ---- かく：手前（群れと主人公のあと）
  L.front = function (ctx, t) {
    var i, q, u = F.u, x, y, k, a, s;
    if (shields && shieldT > 0 && !F.lastOn) for (i = 0; i < shields; i++) { s = shieldAt(i); k = shieldT < 0.16 ? 1.5 - 0.5 * shieldT / 0.16 : 1; Art.put(ctx, shieldPic(), s.x, s.y - (F.marching ? Math.abs(Math.sin(t * 9 + i)) * 4 * u : 0), s.k * k); }
    if (!F.lastOn && !F.boss) for (i = 0; i < stalks.length; i++) if (stalks[i].z >= 0.5) drawStalk(ctx, stalks[i], t);      // さいごの しょうぶの間は、相手の前に立てない
    for (i = 0; i < things.length; i++) {
      q = things[i]; if (q.t < 0) continue;
      if (q.k === 'bamboo') {                      // ななめに切れて、左へ たおれる
        a = Math.min(1, q.t / 0.32); a = a * a * 1.52; s = F.sc(q.z) * u * q.h;
        ctx.save(); ctx.globalAlpha = q.t > 0.7 ? Math.max(0, 1 - (q.t - 0.7) / 0.25) : 1; ctx.translate(q.x * F.W - Math.min(1, q.t / 0.32) * 20 * u, F.gy(q.z) - 22 * u * (1 - Math.min(1, q.t / 0.32) * 0.6)); ctx.rotate(-a); Art.put(ctx, stalkPic(), 0, 0, s); ctx.restore();
      } else if (q.k === 'ball') { x = ballX(q) * F.W; drawBall(ctx, x, F.gy(q.z), q.r * (1 + 0.35 * q.t / q.d), x / 40); }
    }
    if (on && cur === 'yuki' && ballA > 0.05) { x = (F.hero.x - 0.135) * F.W; y = F.gy(0.86); drawBall(ctx, x, y, 14 + 17 * ballA, ballA * 2); }
  };
  function drawBall(ctx, x, y, r, rot) {
    var u = F.u, s = pic('snow', 120, 120, 60, 60, function (g) { T.disc(g, 60, 60, 56, INK); T.disc(g, 60, 60, 51, '#ffffff'); g.save(); g.beginPath(); g.arc(60, 60, 51, 0, 6.283); g.clip(); T.disc(g, 76, 82, 50, '#cfdcf6'); T.disc(g, 48, 46, 42, '#ffffff'); g.strokeStyle = '#a9bde6'; g.lineWidth = 5; g.beginPath(); g.arc(60, 60, 34, 0.4, 2.6); g.stroke(); g.beginPath(); g.arc(60, 60, 20, 3.2, 5.2); g.stroke(); g.restore(); });
    ctx.fillStyle = 'rgba(22,24,72,0.26)'; ctx.beginPath(); ctx.ellipse(x, y, r * u, r * 0.2 * u, 0, 0, 6.283); ctx.fill();
    ctx.save(); ctx.translate(x, y - r * u * 0.94); ctx.rotate(rot); Art.put(ctx, s, 0, 0, r * u / 56); ctx.restore();
  }
})();
