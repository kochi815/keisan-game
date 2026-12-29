/*
 * ズバッと！ほしがえし — 必殺技の見せ場（docs/spec-final2.md 3.5）。1.2 秒。入力・式・テンキー・問題の時計は さわらない（戦場の Canvas の中だけ）
 *   0.00  戦場が すっと暗くなる
 *   0.05  ななめの帯が走りこみ、主人公が 大きく割りこむ（いま着ている服のまま）＋ 技の名前
 *   0.46  帯が ぬけて、主人公ごとの技：すず＝花ふぶき ／ ごう＝大なみ ／ コン＝きつね火の列 ／ かげ＝分身
 *   0.84  白い一線
 *   HIT   ぜんぶ とぶ（群れは全滅・たて・竹・船も。武将は2目もり）＋ 点
 * 流星タイムは「上から星がふる・明るい」。こちらは「暗い・横に走る・一線」で、ひと目で ちがう。
 * 絵の1こまは Fx.slash の k:'waza'（render-x.js から X.waza として呼ばれる）。数（星・群れ・目もり）は game.js / war.js / acts.js が押した瞬間に決めている。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Tune = ZB.Tune, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, T = Art.tools, INK = ZB.Ink, R = ZB.Render, Sfx = ZB.Sfx;
  var Z = (ZB.Waza = {});
  Z.LEN = 1.2; Z.HIT = 0.9; Z.FX = 0.44;
  var LOOK = {                                                    // 帯の色・字のふち・光の色
    girl: { a: '#e8558f', b: '#ff9cc4', c: '#ffe0ee', edge: '#c42a6a', glow: 'rgba(255,170,205,' },
    boy: { a: '#1c5fc0', b: '#4aa8f0', c: '#d4f0ff', edge: '#1a4aa8', glow: 'rgba(120,200,255,' },
    fox: { a: '#33267a', b: '#5a6ae0', c: '#bfe4ff', edge: '#2a3ac0', glow: 'rgba(110,190,255,' },
    kage: { a: '#241a54', b: '#6a4ac8', c: '#dccfff', edge: '#4a2aa0', glow: 'rgba(180,140,255,' },
  };
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function seg(t, a, b) { return clamp((t - a) / (b - a), 0, 1); }
  function eo(k) { k = 1 - k; return 1 - k * k * k; }
  function ei(k) { return k * k * k; }
  function back(k) { var c = 1.7, q = k - 1; return 1 + (c + 1) * q * q * q + c * q * q; }

  // ------------------------------------------------------------ 絵（はじめて使う前に、main.js が1つずつ作っておく）
  var pics = {};
  function pic(name, w, h, ax, ay, fn, ss) { return pics[name] || (pics[name] = T.sprite(w, h, ax, ay, fn, ss)); }
  function petal() { return pic('petal', 40, 40, 20, 20, function (g) { g.beginPath(); g.moveTo(20, 37); g.bezierCurveTo(-2, 26, 4, 4, 14, 3); g.lineTo(20, 11); g.lineTo(26, 3); g.bezierCurveTo(36, 4, 42, 26, 20, 37); g.closePath(); T.fillStroke(g, '#ff9cc4', '#c42a6a', 3); g.fill(); g.beginPath(); g.moveTo(20, 34); g.quadraticCurveTo(12, 22, 13, 9); g.strokeStyle = '#ffe0ee'; g.lineWidth = 4; g.stroke(); }); }
  function bloom() { return pic('bloom', 300, 300, 150, 150, function (g) {      // 大きな さくら1りん
    var i; for (i = 0; i < 5; i++) { g.save(); g.translate(150, 150); g.rotate(i * 1.2566); g.beginPath(); g.moveTo(0, -8); g.bezierCurveTo(-74, -40, -56, -132, -20, -138); g.lineTo(0, -114); g.lineTo(20, -138); g.bezierCurveTo(56, -132, 74, -40, 0, -8); g.closePath(); T.fillStroke(g, '#ff9cc4', INK, 8); g.fill(); g.beginPath(); g.moveTo(0, -14); g.bezierCurveTo(-40, -44, -34, -100, -18, -118); g.bezierCurveTo(-6, -90, -4, -50, 0, -14); g.closePath(); g.fillStyle = '#ffd0e2'; g.fill(); g.restore(); }
    for (i = 0; i < 10; i++) { T.line(g, 150, 150, 150 + Math.cos(i * 0.628) * 40, 150 + Math.sin(i * 0.628) * 40, '#e8558f', 4); T.disc(g, 150 + Math.cos(i * 0.628) * 42, 150 + Math.sin(i * 0.628) * 42, 6, '#ffe45c'); } T.disc(g, 150, 150, 17, INK); T.disc(g, 150, 150, 12, '#ffe45c');
  }, 1.4); }
  function wave() { return pic('wave', 940, 400, 300, 390, function (g) {       // 左へ くずれる大波（白い つめが前に。うしろは なだらかに さがる）
    g.beginPath(); g.moveTo(960, 420); g.lineTo(960, 330); g.bezierCurveTo(780, 318, 640, 250, 540, 150); g.bezierCurveTo(480, 90, 420, 52, 330, 40); g.bezierCurveTo(220, 4, 100, 30, 44, 116); g.bezierCurveTo(30, 140, 60, 150, 76, 134); g.bezierCurveTo(70, 166, 100, 172, 116, 148); g.bezierCurveTo(116, 178, 150, 180, 160, 154); g.bezierCurveTo(196, 176, 210, 250, 150, 320); g.bezierCurveTo(110, 366, 60, 390, 0, 400); g.closePath(); T.fillStroke(g, '#2f7fe0', INK, 10); g.fill();
    g.save(); g.clip(); g.lineCap = 'round';
    [[930, 392, 700, 372, 560, 240, 440, 150], [780, 400, 640, 380, 560, 300, 500, 230], [500, 400, 490, 200, 400, 110, 300, 90], [440, 400, 440, 240, 380, 170, 296, 140], [370, 400, 380, 300, 340, 230, 270, 196], [300, 400, 310, 340, 290, 290, 240, 262]].forEach(function (q, i) { g.beginPath(); g.moveTo(q[0], q[1]); g.bezierCurveTo(q[2], q[3], q[4], q[5], q[6], q[7]); g.strokeStyle = i % 2 ? '#1c5fc0' : '#8fd4ff'; g.lineWidth = 17; g.stroke(); });
    g.beginPath(); g.moveTo(960, 318); g.bezierCurveTo(780, 306, 640, 236, 540, 138); g.bezierCurveTo(430, 20, 150, 0, 40, 120); g.strokeStyle = '#ffffff'; g.lineWidth = 34; g.stroke(); g.restore();
    [[52, 112, 25], [86, 78, 27], [130, 50, 28], [184, 32, 27], [240, 28, 24], [294, 36, 20], [28, 142, 15], [70, 146, 17], [112, 160, 18], [156, 164, 17]].forEach(function (q) { T.disc(g, q[0], q[1], q[2] + 4.5, INK); }); [[52, 112, 25], [86, 78, 27], [130, 50, 28], [184, 32, 27], [240, 28, 24], [294, 36, 20], [28, 142, 15], [70, 146, 17], [112, 160, 18], [156, 164, 17]].forEach(function (q) { T.disc(g, q[0], q[1], q[2], '#ffffff'); });
    [[70, 104, 13], [120, 66, 14], [178, 50, 13], [232, 46, 11]].forEach(function (q) { T.disc(g, q[0], q[1], q[2], '#cfeaff'); });
  }, 1.2); }
  function hi(g, k, c, lw) { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-36 * k, -4 * k, -36 * k, -44 * k, -13 * k, -64 * k); g.bezierCurveTo(-15 * k, -82 * k, -2 * k, -96 * k, 8 * k, -108 * k); g.bezierCurveTo(6 * k, -84 * k, 38 * k, -60 * k, 30 * k, -28 * k); g.bezierCurveTo(28 * k, -8 * k, 14 * k, 0, 0, 0); g.closePath(); if (lw) { g.strokeStyle = INK; g.lineWidth = lw; g.stroke(); } g.fillStyle = c; g.fill(); }
  function foxfire() { return pic('fire', 96, 130, 48, 122, function (g) { g.translate(48, 122); hi(g, 1, '#3a6af0', 9); g.translate(1, -5); hi(g, 0.7, '#5ac0ff'); g.translate(0, -3); hi(g, 0.38, '#f0fbff'); }); }
  function spirit() { return pic('spirit', 360, 220, 150, 190, function (g) {    // 青い ほのおの 大ぎつね（左へ走る。しっぽ3本）
    function body(c, lw, k) {
      g.save(); g.translate(180, 120); g.scale(k, k); g.translate(-180, -120); g.beginPath();
      g.moveTo(24, 104); g.quadraticCurveTo(56, 74, 84, 70); g.lineTo(84, 26); g.lineTo(112, 58); g.lineTo(134, 24); g.lineTo(138, 70); g.quadraticCurveTo(170, 84, 214, 82); g.quadraticCurveTo(256, 18, 336, 14); g.quadraticCurveTo(300, 40, 288, 72); g.quadraticCurveTo(330, 60, 356, 74); g.quadraticCurveTo(312, 88, 292, 104); g.quadraticCurveTo(330, 112, 346, 134); g.quadraticCurveTo(292, 134, 262, 124); g.lineTo(300, 182); g.lineTo(270, 190); g.lineTo(224, 142); g.quadraticCurveTo(180, 150, 144, 138); g.lineTo(104, 196); g.lineTo(76, 188); g.lineTo(108, 128); g.quadraticCurveTo(66, 128, 24, 104); g.closePath();
      if (lw) { g.strokeStyle = INK; g.lineWidth = lw; g.stroke(); } g.fillStyle = c; g.fill(); g.restore();
    }
    body('#3a6af0', 10, 1); g.save(); g.translate(2, 4); body('#66c4ff', 0, 0.84); g.restore(); g.save(); g.translate(-8, 0); body('#d8f4ff', 0, 0.56); g.restore();
    g.beginPath(); g.moveTo(74, 88); g.lineTo(100, 96); g.lineTo(82, 102); g.closePath(); g.fillStyle = INK; g.fill();
  }, 1.4); }
  // かげの分身：斬る姿勢を その色の かげにする
  function shade(id) { return pics.shade && pics.shadeId === id ? pics.shade : (pics.shadeId = id, pics.shade = (function () { var s = Art.heroPose('slash'), c = T.canvas(s.c.width, s.c.height), g = c.getContext('2d'); g.drawImage(s.c, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(74,42,160,0.62)'; g.fillRect(0, 0, c.width, c.height); return { c: c, w: s.w, h: s.h, ax: s.ax, ay: s.ay }; })()); }
  // 割りこむ主人公：いまの服で、むねから上を大きく（着がえたら作り直す）
  var bust = null, bustKey = '';
  function bustOf() {
    var key = Art.heroId + JSON.stringify(Art.wear) + Art.color.main;
    if (bustKey !== key || !bust) { bustKey = key; delete pics.shade; bust = T.sprite(316, 176, 184, 176, function (g) { Art.heroSample(g, Art.heroId, Art.color, Art.wear, 'waza', 184, 214, 1, -2.36); }, 3.4); }
    return bust;
  }
  // 1フレームに1つずつ作る（main.js の warmHero から）
  Z.warm = function () {
    var id = Art.heroId, L = [function () { bustOf(); }, function () { nameOf(id); }];
    if (id === 'girl') L.push(bloom, petal); else if (id === 'boy') L.push(wave); else if (id === 'fox') L.push(foxfire, spirit); else L.push(function () { shade(id); });
    return L;
  };
  function nameOf(id) { return Art.label(ZB.T('wazaName')[id] || '', 'waza_' + id); }

  // ------------------------------------------------------------ うつ。n = 点、r = 群れの幕なら { goal, clear }・武将なら null。onHit = 当たった瞬間に すること（目もり・国のもの）
  Z.fire = function (n, r, onHit) {
    var u = F.u, id = Art.heroId, b = r ? null : F.boss, res, x = F.W * 0.34;
    Fx.hush();
    F.heroSwing('meteor', 0);
    if (r) { res = F.strike('all', 9999, { stars: n, pw: 1, delay: Z.HIT }); if (res.hit < n) F.extraStars(n - res.hit, Z.HIT + 0.1); } else F.extraStars(n, Z.HIT);
    Fx.slash({ k: 'waza', d: Z.LEN, id: id, seed: Math.random() * 100, boss: !!b });
    Fx.slash({ k: 'none', d: 0.01, delay: Z.HIT, keep: true, onStart: function () {
      var i, q = F.boss, now = performance.now();
      F.heroSwing('thrust', 0);
      if (b && q === b && q.dying < 0) { q.flinch = 1; q.wind = 0; q.shove = 0.12; x = q.x * F.W; Fx.shards(x, F.gy(q.z) - 100 * u, u, 16, 1.7); Fx.sparks(x, F.gy(q.z) - 100 * u, u, 26, 1.6, Art.star); }
      F.startle(1);
      if (onHit) onHit();
      Fx.hitstop(90, now); Fx.shake(19); Fx.flash(0.2); Fx.lines(0.7);
      Fx.slash({ k: 'ring', ground: true, d: 0.7, x: x, y: F.gy(0.5), r0: 60, r1: 860, flat: 0.36, gold: true });
      for (i = 0; i < 6; i++) Fx.dust(F.W * (0.04 + 0.11 * i), F.gy(0.15 + 0.15 * i), u, 4, 1.5);
      after(id, x, u);
      Fx.text('num', Art.label('+' + n, 'wazaN'), F.W * 0.4, F.H * 0.4, { k: 1, d: 1.15 });
    } });
    Sfx.waza(id);
  };
  // 当たったあとに のこる もの（花びら・しぶき・青い火・けむり）
  function after(id, x, u) {
    var i, a, s = id === 'girl' ? petal() : id === 'boy' ? pic('spray', 34, 34, 17, 17, function (g) { T.disc(g, 17, 17, 14, INK); T.disc(g, 17, 17, 11, '#ffffff'); T.disc(g, 20, 21, 6, '#bfe4ff'); }) : id === 'fox' ? foxfire() : Art.puff;
    for (i = 0; i < 26; i++) { a = i / 26 * 6.283; Fx.spawn(s, F.W * (0.05 + 0.62 * ((i * 0.618) % 1)), F.gy(0.1 + 0.85 * ((i * 0.381) % 1)) - 20 * u, Math.cos(a) * 240 * u, -(180 + 420 * ((i * 0.27) % 1)) * u, 0.75 + 0.5 * ((i * 0.41) % 1), (id === 'fox' ? 0.5 : id === 'kage' ? 1.6 : 0.8) * u, (id === 'fox' ? 0.15 : 0.5) * u, 1, 0, (id === 'fox' ? -120 : 620) * u, id === 'fox' ? 0 : 0.1 + i, id === 'fox' ? 0 : 6 - (i % 7) * 2, 0.6); }
  }

  // ------------------------------------------------------------ 1こま。t = 押してからの秒
  function band(ctx, t, W, H, u, L, o) {                           // ななめの帯と 大きな主人公・技の名前
    var in1 = eo(seg(t, 0.03, 0.15)), out = ei(seg(t, 0.44, 0.58)), yc = H * 0.47, h2 = H * 0.215 * (0.25 + 0.75 * in1) * (1 - 0.25 * out), sl = H * 0.045, x0 = W * (1.25 - 1.3 * in1) - out * W * 0, i, y, w, b, s, n, k;
    if (t < 0.03 || out >= 1) return;
    ctx.save(); ctx.translate(-out * W * 1.25, 0);
    ctx.beginPath(); ctx.moveTo(x0, yc - h2 + sl); ctx.lineTo(W + 60, yc - h2 - sl); ctx.lineTo(W + 60 + out * W, yc + h2 - sl); ctx.lineTo(x0, yc + h2 + sl); ctx.closePath();
    ctx.lineJoin = 'miter'; ctx.strokeStyle = INK; ctx.lineWidth = 22 * u; ctx.stroke(); ctx.strokeStyle = '#ffe45c'; ctx.lineWidth = 9 * u; ctx.stroke();
    ctx.save(); ctx.clip();
    ctx.fillStyle = L.a; ctx.fillRect(-40, yc - h2 - 60 * u, W * 2 + 80, h2 * 2 + 120 * u);
    ctx.fillStyle = L.b; ctx.beginPath(); ctx.moveTo(W * 0.4, yc + h2 + 60 * u); ctx.lineTo(W * 0.56, yc - h2 - 60 * u); ctx.lineTo(W * 2, yc - h2 - 60 * u); ctx.lineTo(W * 2, yc + h2 + 60 * u); ctx.closePath(); ctx.fill();
    for (i = 0; i < 15; i++) {                                    // 横に走る線
      k = (t * (3.4 + (i % 4) * 0.7) + i * 0.371) % 1; y = yc - h2 + (i + 0.5) / 15 * 2 * h2; w = (120 + (i * 53) % 190) * u;
      ctx.globalAlpha = 0.5; ctx.fillStyle = i % 3 ? L.c : '#ffffff'; ctx.fillRect(W * 1.2 - k * (W * 1.4 + w), y, w, (3 + (i * 7) % 6) * u);
    }
    ctx.globalAlpha = 1;
    b = bustOf(); s = H * 0.43 / 100; k = back(seg(t, 0.06, 0.22));
    ctx.globalAlpha = 0.5; Art.put(ctx, Art.glowW, W * 0.7, yc, s * 2.6); ctx.globalAlpha = 1;
    Art.put(ctx, b, W * (1.35 - 0.6 * k) - (t - 0.2) * 34 * u, yc + 62 * s, s);
    ctx.restore();
    n = nameOf(o.id); k = seg(t, 0.12, 0.2);                       // 技の名前：たたきつける
    if (k > 0) { s = u * Math.min(1.35, W * 0.56 / (n.w * u)) * (1.7 - 0.7 * back(k)); ctx.save(); if (R.mirror) { ctx.translate(W * 0.31, yc + h2 * 0.62); ctx.scale(-1, 1); } else ctx.translate(W * 0.31, yc + h2 * 0.62); ctx.rotate(-0.1); ctx.globalAlpha = Math.min(1, k * 2); Art.put(ctx, n, 0, 0, s); ctx.restore(); ctx.globalAlpha = 1; }
    ctx.restore();
  }
  var DO = {
    // 花ふぶき：大きな さくらが ひらいて、花びらの うずが 右から左へ
    girl: function (ctx, t, W, H, u, o) {
      var q = seg(t, 0.44, 0.9), i, p, a, x, y, s, f = back(seg(t, 0.44, 0.66)), out = 1 - seg(t, 0.9, 1.03), cy = F.gy(0.45) - 40 * u;
      ctx.save(); ctx.translate(W * 0.36, cy); ctx.rotate(t * 2.4); ctx.globalAlpha = 0.95 * out; s = u * 1.5 * f * (1 + 0.6 * seg(t, 0.9, 1.05)); if (s > 0) Art.put(ctx, bloom(), 0, 0, s); ctx.restore();
      for (i = 0; i < 64; i++) {
        p = clamp(q * 1.5 - (i % 16) * 0.03, 0, 1); if (p <= 0 || p >= 1) continue; a = i * 2.4 + t * 9;
        x = W * (1.0 - 1.15 * p) + Math.cos(a) * (40 + 90 * p) * u; y = cy + ((i % 8) - 3.5) * 52 * u * (0.3 + 0.9 * p) + Math.sin(a) * 60 * u; s = u * (0.7 + 0.14 * (i % 6));
        ctx.save(); ctx.globalAlpha = Math.min(1, p * 8, (1 - p) * 5); ctx.translate(x, y); ctx.rotate(a); ctx.scale(1, 0.55 + 0.45 * Math.sin(t * 17 + i)); Art.put(ctx, petal(), 0, 0, s); ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
    // 大なみ：主人公の うしろから もり上がって、戦場を まるごと のみこむ
    boy: function (ctx, t, W, H, u) {
      var p = seg(t, 0.44, 1.04), e = p * p * (3 - 2 * p), up = eo(seg(t, 0.44, 0.62)), s = u * 1.36, x = W * (1.02 - 1.35 * e), y = F.gy(1) + 84 * u + (1 - up) * 330 * u, i, k;
      k = 1 - seg(t, 0.92, 1.1); y += (1 - k) * 160 * u;
      ctx.globalAlpha = 0.7 * k; Art.putX(ctx, wave(), x + 190 * u, y - 46 * u, s * 0.9, s * 1.06); ctx.globalAlpha = k;
      Art.put(ctx, wave(), x, y, s);
      ctx.fillStyle = '#ffffff'; for (i = 0; i < 16; i++) { k = (t * 2.2 + i * 0.31) % 1; ctx.globalAlpha = (1 - k) * (1 - seg(t, 0.92, 1.1)); ctx.beginPath(); ctx.arc(x - (250 - 40 * (i % 5)) * u - k * 90 * u, y - (330 - 26 * (i % 7)) * u - Math.sin(k * 3) * 60 * u + k * k * 160 * u, (5 + (i % 4) * 3) * u, 0, 6.283); ctx.fill(); }
      ctx.globalAlpha = 1;
    },
    // きつね火：青い火が1つずつ ともって列になり、大ぎつねが かけぬける
    fox: function (ctx, t, W, H, u) {
      var i, k, x, y, z, s, f = foxfire(), h = seg(t, 0.9, 1.12), p;
      for (i = 0; i < 16; i++) {
        k = back(seg(t, 0.44 + (i >> 1) * 0.035, 0.56 + (i >> 1) * 0.035)); if (k <= 0) continue;
        z = i % 2 ? 0.92 : 0.1; x = W * (0.72 - 0.098 * (i >> 1)); y = F.gy(z); s = u * (i % 2 ? 1.05 : 0.7) * k * (1 + 0.1 * Math.sin(t * 24 + i)) * (1 + 1.6 * h);
        ctx.globalAlpha = 0.6 * (1 - h); Art.putX(ctx, Art.glowW, x, y - 40 * s, s * 3, s * 3); ctx.globalAlpha = 1 - h; Art.putX(ctx, f, x, y, s * (1 - 0.4 * h), s * (1 + 1.2 * h));
      }
      p = seg(t, 0.6, 0.98); if (p > 0 && p < 1) { x = W * (1.05 - 1.4 * p); y = F.gy(0.62) - Math.sin(p * 3.14) * 96 * u; for (i = 3; i >= 0; i--) { ctx.globalAlpha = i ? 0.3 - i * 0.07 : 1; Art.put(ctx, spirit(), x + i * 58 * u, y + i * 5 * u, u * 1.5); } }
      ctx.globalAlpha = 1;
    },
    // 分身：かげが 7人に ふえて、ななめに 切りぬける
    kage: function (ctx, t, W, H, u) {
      var i, p, x, y, z, s = shade('kage'), k = Tune.heroH * u / 150, y0, y1, a = 1 - seg(t, 0.98, 1.16);
      ctx.lineCap = 'round';
      for (i = 0; i < 7; i++) {
        p = eo(seg(t, 0.44 + i * 0.035, 0.7 + i * 0.035)); if (p <= 0) continue;
        y0 = F.gy(i % 2 ? 0.02 : 1.05); y1 = F.gy(i % 2 ? 1.05 : 0.02) - (i % 2 ? 0 : 90 * u); x = W * (0.92 - 0.02 * i) - W * (0.62 + 0.07 * i) * p; y = y0 + (y1 - y0) * p; z = 0.8 + 0.24 * (y - F.hz) / F.G;
        ctx.globalAlpha = 0.85 * a; ctx.strokeStyle = i % 3 ? '#b48cff' : '#ffffff'; ctx.lineWidth = (17 - i) * u * (1 - 0.5 * seg(t, 0.8, 1.1)); ctx.beginPath(); ctx.moveTo(W * (0.92 - 0.02 * i), y0 - 60 * u); ctx.lineTo(x, y - 60 * u); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4 * u; ctx.stroke();
        if (p < 0.985) { ctx.globalAlpha = 1; Art.put(ctx, s, x, y, k * z * 1.05); }
      }
      ctx.globalAlpha = 1;
    },
  };
  // 主人公えらび・きがえの札の うしろ：その子の必殺技の絵（字を読まなくても、4人の技が ちがうと分かる）。(w, h) = 札の絵の大きさ
  var ghost = null;
  Z.card = function (g, id, w, h) {
    var L = LOOK[id] || LOOK.boy, gr = g.createLinearGradient(0, 0, 0, h), i, a, s = Math.min(w / 200, h / 260);
    gr.addColorStop(0, L.a); gr.addColorStop(1, L.b); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w * 0.5, h * 0.5); g.fillStyle = 'rgba(255,255,255,0.13)'; for (i = 0; i < 9; i++) { a = i * 0.698; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a - 0.11) * w * 1.4, Math.sin(a - 0.11) * w * 1.4); g.lineTo(Math.cos(a + 0.11) * w * 1.4, Math.sin(a + 0.11) * w * 1.4); g.closePath(); g.fill(); } g.restore();
    if (id === 'girl') {
      g.save(); g.translate(w * 0.62, h * 0.3); g.rotate(0.3); Art.put(g, bloom(), 0, 0, s * 0.78); g.restore();
      for (i = 0; i < 15; i++) { g.save(); g.translate(w * ((i * 0.618 + 0.05) % 1), h * (0.05 + 0.9 * ((i * 0.381 + 0.1) % 1))); g.rotate(i * 1.7); g.scale(1, 0.7); Art.put(g, petal(), 0, 0, s * (0.7 + 0.12 * (i % 4))); g.restore(); }
    } else if (id === 'boy') {
      g.globalAlpha = 0.6; Art.putX(g, wave(), w * 0.62, h * 1.0, s * 0.62, s * 0.86); g.globalAlpha = 1; Art.put(g, wave(), w * 0.42, h * 1.09, s * 0.66);
      g.fillStyle = '#ffffff'; for (i = 0; i < 12; i++) { g.beginPath(); g.arc(w * ((i * 0.618) % 1), h * (0.08 + 0.34 * ((i * 0.381) % 1)), (3 + (i % 3) * 2.4) * s, 0, 6.283); g.fill(); }
    } else if (id === 'fox') {
      Art.put(g, spirit(), w * 0.42, h * 0.36, s * 0.66);
      [[0.1, 0.62, 0.8], [0.9, 0.56, 0.8], [0.06, 0.96, 1.05], [0.94, 0.96, 1.1], [0.72, 0.24, 0.6]].forEach(function (q) { g.globalAlpha = 0.55; Art.put(g, Art.glowW, w * q[0], h * q[1] - 40 * s * q[2], s * 2.4 * q[2]); g.globalAlpha = 1; Art.put(g, foxfire(), w * q[0], h * q[1], s * 0.62 * q[2]); });
    } else {
      if (!ghost) ghost = T.sprite(330, 260, 170, 232, function (q) { Art.heroSample(q, 'kage', Art.color, { w: 'fude', s: 'base', h: 'none', c: 'none' }, 'slash', 170, 232, 1, null); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-atop'; q.fillStyle = 'rgba(158,122,246,0.72)'; q.fillRect(0, 0, 9999, 9999); });
      g.lineCap = 'round';
      [[0.24, 0.4, 0.66], [0.84, 0.36, 0.66], [0.1, 0.76, 0.84], [0.94, 0.78, 0.84]].forEach(function (q) { g.strokeStyle = 'rgba(220,207,255,0.75)'; g.lineWidth = 6 * s; g.beginPath(); g.moveTo(w * 0.5, h * 0.62); g.lineTo(w * q[0], h * q[1] - 40 * s); g.stroke(); Art.put(g, ghost, w * q[0], h * q[1], s * q[2]); });
    }
  };
  Z.draw = function (ctx, o, u) {
    var t = o.t, W = F.W, H = F.H, L = LOOK[o.id] || LOOK.boy, v = Math.min(1, t / 0.1) * (1 - seg(t, 0.92, 1.16)), k, x, y, i;
    ctx.save();
    ctx.globalAlpha = 0.84 * v * (t > 0.5 ? 0.86 : 1); ctx.fillStyle = '#0c0f3a'; ctx.fillRect(-40, -40, W + 80, H + 80);
    ctx.globalAlpha = 1;
    if (t >= Z.FX) (DO[o.id] || DO.boy)(ctx, t, W, H, u, o);
    band(ctx, t, W, H, u, L, o);
    // 白い一線：右から左へ走って、上下に ひらく
    k = seg(t, 0.8, 0.9); if (k > 0 && t < 1.12) {
      y = F.gy(0.42) - 34 * u; x = W * (1 - k * 1.06); i = seg(t, 0.9, 1.12);
      ctx.globalAlpha = 1 - i; ctx.fillStyle = L.glow + '0.75)'; ctx.beginPath(); ctx.moveTo(W + 20, y - (15 + 110 * i) * u); ctx.lineTo(x, y); ctx.lineTo(W + 20, y + (15 + 110 * i) * u); ctx.closePath(); if (i > 0) { ctx.beginPath(); ctx.rect(-20, y - (12 + 120 * i) * u, W + 40, (24 + 240 * i) * u); } ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); if (i > 0) ctx.rect(-20, y - 9 * (1 - i) * u, W + 40, 18 * (1 - i) * u); else { ctx.moveTo(W + 20, y - 9 * u); ctx.lineTo(x, y); ctx.lineTo(W + 20, y + 9 * u); ctx.closePath(); } ctx.fill();
      if (!i) { ctx.globalAlpha = 1; Art.put(ctx, Art.spark, x, y, 4.6 * u); }
    }
    ctx.restore(); ctx.globalAlpha = 1;
  };
})();
