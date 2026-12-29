/*
 * ズバッと！ほしがえし — そのほかの技と演出の絵（render.js の drawSlashes の続き）。
 *   twister … 大うちわの たつまき（解放で開く）
 *   shoot   … 夜空を走る流れ星（考えている間の「ため」）
 *   orb     … 主人公の頭の上にたまった星の玉が、敵へ飛んでいく（考えて打った一撃）
 *   join    … 「なかまに なった！」：にげモクが にこにこ顔になって、主人公のとなりで はねる
 *   bolt    … かみなり（かみなり大王の とび降り・一撃。lords.js）
 * 毎フレームやるのは drawImage と少しの線だけ（事前に描いた輪と光のスプライトを重ねる）。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art, R = ZB.Render;
  var X = {};

  // o = 斬撃の1件（fx.js）、k = 進み 0〜1、e = なめらかにした進み、a = 濃さ、u = 画面の単位
  R.slashX = function (ctx, o, k, e, a, u) { if (X[o.k]) X[o.k](ctx, o, k, e, a, u); };

  // 戦場を左右反転しているときも、字と絵の向きは そのままに見せる（x を中心に、もう1回ひっくり返す）
  function upright(ctx, x) { if (R.mirror) { ctx.translate(x, 0); ctx.scale(-1, 1); ctx.translate(-x, 0); } }

  // たつまき：地面から上へ、だんだん広がる輪を重ねる。左へ進みながら、うねる
  X.twister = function (ctx, o, k, e, a, u) {
    var i, f, x, y, rx, n, hgt, sw;
    x = o.x0 + (o.x1 - o.x0) * e;
    hgt = o.h * u * Math.min(1, k * 5);
    n = 7;
    for (i = 0; i < n; i++) {
      f = i / (n - 1);
      sw = Math.sin(o.t * 19 + i * 0.95);
      rx = (0.2 + 0.8 * f) * o.w * u * (1 + 0.1 * Math.sin(o.t * 27 + i * 1.7));
      y = o.y - hgt * f;
      ctx.globalAlpha = a * (o.a || 1) * (1 - 0.3 * f);
      Art.putX(ctx, Art.ring, x + sw * o.w * u * 0.2 * f, y, rx / 108, rx / 108 * 0.36);
      Art.putX(ctx, Art.ring, x + sw * o.w * u * 0.2 * f, y - hgt * 0.035, rx / 124, rx / 124 * 0.34);     // 二重の輪で、線を太く
    }
    ctx.globalAlpha = a * 0.5 * (o.a || 1);
    Art.putX(ctx, Art.glowP, x, o.y - hgt * 0.45, o.w * u / 36, hgt / 52);
    ctx.globalAlpha = 1;
  };

  // 金のかげの斬撃（25 れんぞくから、いつもの一撃に重なる）
  X.goldarc = function (ctx, o, k, e, a, u) {
    var x = o.x0 + (o.x1 - o.x0) * e, y = o.y0 + (o.y1 - o.y0) * e, s = o.size * u / 256 * (0.7 + 0.6 * e);
    if (!Art.crescentGold) Art.crescentGold = Art.crescentOf(ZB.Wear.t.kin);
    ctx.globalAlpha = a * 0.85; ctx.drawImage(Art.crescentGold.c, x - 128 * s, y - 160 * s, 256 * s, 320 * s); ctx.globalAlpha = 1;
  };
  // はねかえされた 赤い玉：武将へ もどっていく
  X.redorb = function (ctx, o, k, e, a, u) {
    var i, q, x, y, r;
    for (i = 5; i >= 0; i--) { q = Math.max(0, k - i * 0.08); x = o.x0 + (o.x1 - o.x0) * q; y = o.y0 + (o.y1 - o.y0) * q; r = o.r * u * (1 - i * 0.12); ctx.globalAlpha = i ? 0.42 - i * 0.06 : 1; ctx.fillStyle = i ? '#ff7a4a' : '#ff3b2f'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); if (!i) { ctx.fillStyle = '#ffe9b0'; ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, 6.283); ctx.fill(); } }
    ctx.globalAlpha = 1;
  };

  // かみなり：上から地面へ、ぎざぎざの太い線（藍のふち＋黄＋白）
  X.bolt = function (ctx, o, k, e, a, u) {
    var i, n = 6, x = o.x, y = o.y - o.h, dx;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (i = 1; i <= n; i++) { dx = i === n ? 0 : (((o.seed * 97 + i * 0.618) % 1) - 0.5) * o.h * 0.34; ctx.lineTo(o.x + dx, y + o.h * i / n); }
    ctx.lineJoin = 'miter'; ctx.globalAlpha = a;
    ctx.strokeStyle = ZB.Ink; ctx.lineWidth = 17 * u; ctx.stroke();
    ctx.strokeStyle = '#ffd83c'; ctx.lineWidth = 10 * u; ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4 * u; ctx.stroke();
    ctx.lineJoin = 'round'; ctx.globalAlpha = 1;
  };

  // 極：画面が 一瞬 むらさきに沈み、当たった所から 白い十文字の光が のびる
  X.kiwa = function (ctx, o, k, e, a, u) {
    var F = ZB.Field, L = F.W * (0.5 + 0.7 * Math.min(1, k * 3)), w = 30 * u * (1 - k) * (1 - k), i;
    ctx.globalAlpha = 0.62 * Math.max(0, 1 - k * 1.5); ctx.fillStyle = '#2a0a68'; ctx.fillRect(-20, -20, F.W + 40, F.H + 40);
    ctx.globalAlpha = Math.max(0, 1 - k); ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(-0.42);
    for (i = 0; i < 2; i++) { ctx.fillStyle = i ? '#ffffff' : '#c08aff'; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(0, -w * (i ? 0.5 : 1)); ctx.lineTo(L, 0); ctx.lineTo(0, w * (i ? 0.5 : 1)); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(0, -L); ctx.lineTo(w * (i ? 0.5 : 1), 0); ctx.lineTo(0, L); ctx.lineTo(-w * (i ? 0.5 : 1), 0); ctx.closePath(); ctx.fill(); }
    ctx.restore(); Art.put(ctx, Art.glowW, o.x, o.y, (3 + 6 * k) * u); ctx.globalAlpha = 1;
  };
  // 必殺技の見せ場（waza.js）
  X.waza = function (ctx, o, k, e, a, u) { ZB.Waza.draw(ctx, o, u); };

  // 花火の玉・星の玉：弓なりに飛んで、主人公の武器の所で はじける（rival.js の「早打ち」）
  X.shot = function (ctx, o, k, e, a, u) {
    var i, q, x, y, s = o.spr;
    for (i = 3; i >= 0; i--) { q = Math.max(0, k - i * 0.09); x = o.x0 + (o.x1 - o.x0) * q; y = o.y0 + (o.y1 - o.y0) * q - Math.sin(q * Math.PI) * o.arc * u; ctx.globalAlpha = i ? 0.34 - i * 0.08 : 1; Art.put(ctx, s, x, y, o.size * u * (1 - i * 0.16)); }
    ctx.globalAlpha = 1;
  };

  // 流れ星：空を ななめに ひとすじ
  X.shoot = function (ctx, o, k, e, a, u) {
    var x = o.x0 + (o.x1 - o.x0) * k, y = o.y0 + (o.y1 - o.y0) * k, dx = o.x1 - o.x0, dy = o.y1 - o.y0, L = Math.min(k, 0.34);
    ctx.lineCap = 'round';
    ctx.globalAlpha = Math.min(1, (1 - k) * 2.4);
    ctx.beginPath(); ctx.moveTo(x - dx * L, y - dy * L); ctx.lineTo(x, y); ctx.strokeStyle = 'rgba(255,226,120,0.5)'; ctx.lineWidth = 7 * u; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - dx * L * 0.7, y - dy * L * 0.7); ctx.lineTo(x, y); ctx.strokeStyle = '#fffbe0'; ctx.lineWidth = 2.6 * u; ctx.stroke();
    Art.put(ctx, Art.glow, x, y, 1.1 * u); Art.put(ctx, Art.star, x, y, 0.5 * u);
    ctx.globalAlpha = 1;
  };

  // 星の玉：頭の上から、大きくなりながら敵へ
  X.orb = function (ctx, o, k, e, a, u) {
    var i, q, x, y, s;
    for (i = 4; i >= 0; i--) {
      q = Math.max(0, k - i * 0.07); q = q * q;
      x = o.x0 + (o.x1 - o.x0) * q; y = o.y0 + (o.y1 - o.y0) * q - Math.sin(q * Math.PI) * 34 * u;
      s = o.r / 24 * (1 + 0.5 * k) * (1 - i * 0.14);
      ctx.globalAlpha = i ? 0.34 - i * 0.06 : 1;
      Art.put(ctx, Art.glow, x, y, s * 2.4); Art.put(ctx, Art.star, x, y, s * 1.1);
    }
    ctx.globalAlpha = 1;
  };

  // なかまに なった：ぽんと出て、2回はねて、少し とどまる。下に金の字
  X.join = function (ctx, o, k, e, a, u) {
    var t = o.t, s = 168 * u / 220 * (t < 0.14 ? 0.3 + 5 * t : 1), hop = t < 1.5 ? Math.abs(Math.sin(t * Math.PI / 0.62)) * 64 * u * (t < 0.62 ? 1 : 0.62) : 0, y = o.y - hop, sq, out = Math.min(1, (o.d - t) / 0.3), i, an;
    sq = hop < 7 * u && t > 0.3 && t < 1.6 ? 0.86 : 1;                       // 着地で つぶれる
    ctx.save(); upright(ctx, o.x);
    ctx.globalAlpha = 0.9 * out;
    ctx.save(); ctx.translate(o.x, o.y - 26 * u); ctx.rotate(t * 0.8); ctx.drawImage(Art.rays.c, -128 * u, -128 * u, 256 * u, 256 * u); ctx.restore();
    Art.put(ctx, Art.glow, o.x, y - 20 * u, 5.4 * u);
    ctx.globalAlpha = out;
    ctx.fillStyle = 'rgba(22,24,72,0.3)'; ctx.beginPath(); ctx.ellipse(o.x, o.y + 40 * u, 60 * u, 10 * u, 0, 0, 6.283); ctx.fill();
    Art.putX(ctx, Art.foe(o.id || 'moku', 'joy'), o.x, y + 44 * u, s * (2 - sq), s * sq);
    for (i = 0; i < 8; i++) { an = i * 0.785 + t * 1.4; ctx.globalAlpha = out * (0.5 + 0.5 * Math.sin(t * 9 + i)); Art.put(ctx, i % 2 ? Art.star : Art.spark, o.x + Math.cos(an) * 96 * u, o.y - 24 * u + Math.sin(an) * 66 * u, (i % 2 ? 0.45 : 0.9) * u); }
    ctx.globalAlpha = out;
    if (o.label) Art.put(ctx, o.label, o.x, o.y + 72 * u, Math.min(1, t / 0.12) * u * Math.min(0.82, 250 / o.label.w));
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  // つついたときの ふきだし（touch.js）
  X.bubble = function (ctx, o, k, e, a, u) {
    var t = o.t, s = t < 0.12 ? 0.5 + 0.6 * t / 0.12 : 1.1 - 0.1 * Math.min(1, (t - 0.12) / 0.1);
    ctx.globalAlpha = Math.min(1, (o.d - t) / 0.18);
    R.bubble(ctx, o.spr, Math.max(o.spr.w * 0.56 * u * (o.size || 1), Math.min(ZB.Field.W - o.spr.w * 0.56 * u * (o.size || 1), o.x)), Math.max(30 * u, o.y - 10 * u * k), u * s * (o.size || 1), 1);
    ctx.globalAlpha = 1;
  };

})();
