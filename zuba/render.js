/*
 * ズバッと！ほしがえし — 戦場を描く（Canvas）。状態は ZB.Field / ZB.Fx / ZB.Game.hud を読むだけで、変えない。
 * 毎フレームやるのは drawImage と少しの線だけ（グラデーション生成・shadowBlur・getImageData は使わない）。
 * 画面のゆれは戦場の絵にだけかける。文字（スタンプ・のぼり）と HUD はゆらさない。HUD は render-hud.js。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var Tune = ZB.Tune, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field;
  var R = (ZB.Render = {});
  var INK = ZB.Ink;
  var ctx = null, cv = null;
  var W = 0, H = 0, dpr = 1, u = 1;
  var skyCv = null, skyCtx = null, baked = 0, bakedSeq = -1;
  // 動かない背景（空・太陽・星・山と地面）は1枚にまとめておき、ふだんは毎フレーム1回の drawImage ですませる
  var backCv = null, backCtx = null, backNight = -1, backM = 0;
  var twinkle = [];

  R.init = function (canvas) {
    cv = canvas;
    ctx = canvas.getContext('2d', { alpha: false });
  };

  R.resize = function (w, h, d) {
    W = w; H = h; dpr = d;
    var s = KG.Platform.size();
    u = Math.min(s.w / 1024, s.h / 768);
    R.u = u; R.W = W; R.H = H;
    F.resize(W, H, u);
    Art.buildBackdrop(W, H, F.hz, u, dpr);
    skyCv = Art.tools.canvas(W * dpr, F.hz * dpr);
    skyCtx = skyCv.getContext('2d');
    baked = 0; bakedSeq = -1;
    backM = Math.ceil(20 * u);                     // 画面のゆれで端が見えないための余白
    backCv = Art.tools.canvas((W + 2 * backM) * dpr, (H + 2 * backM) * dpr);
    backCtx = backCv.getContext('2d', { alpha: false });
    backNight = -1;
  };

  // ------------------------------------------------------------ 空
  function starAlpha(night, dawn) { return (0.78 + 0.22 * night) * (1 - dawn * 0.55); }
  function putStar(g, s) {
    var k = s.size * u / 40;
    if (s.big) { var a = g.globalAlpha; g.globalAlpha = a * 0.5; Art.put(g, Art.glow, s.fx * W, s.fy * F.hz, k * 2.2); g.globalAlpha = a; }
    Art.put(g, Art.star, s.fx * W, s.fy * F.hz, k);
  }
  // 着いた星は空のレイヤーに1回だけ描きこむ（毎フレーム何百個も描かない）。まとめた背景にも同じ星を足す
  function bakeStars() {
    var sky = F.sky, list = sky.stars, i;
    if (bakedSeq !== sky.seq) {
      skyCtx.setTransform(1, 0, 0, 1, 0, 0); skyCtx.clearRect(0, 0, skyCv.width, skyCv.height);
      baked = 0; bakedSeq = sky.seq; backNight = -1;
    }
    if (baked >= list.length) return;
    skyCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    skyCtx.globalAlpha = 1;
    var live = backNight >= 0;
    if (live) { backCtx.setTransform(dpr, 0, 0, dpr, backM * dpr, backM * dpr); backCtx.globalAlpha = starAlpha(backNight, 0); }
    for (i = baked; i < list.length; i++) {
      putStar(skyCtx, list[i]);
      if (live) putStar(backCtx, list[i]);
    }
    baked = list.length;
  }

  // 空 → 太陽 → 星 → 山と地面。g は画面か、まとめ用の Canvas
  function paintBack(g, night, dawn, t) {
    var bg = Art.bg, m = backM, a, i, w;
    // 上の絵にすっかり隠れる層は描かない（夜明けのあとは朝の空だけ、真夜中は夜の空だけ）
    var full = dawn >= 0.995, dark = night >= 0.995;
    g.globalAlpha = 1;
    if (!full && !dark) g.drawImage(bg.sky[0], 0, 0, 2, 256, -m, -m, W + 2 * m, F.hz + m + 10);
    if (!full && night > 0.01) { g.globalAlpha = dark ? 1 : night; g.drawImage(bg.sky[1], 0, 0, 2, 256, -m, -m, W + 2 * m, F.hz + m + 10); }
    if (dawn > 0.01) { g.globalAlpha = full ? 1 : dawn; g.drawImage(bg.sky[2], 0, 0, 2, 256, -m, -m, W + 2 * m, F.hz + m + 10); }
    // 夕日はしずみ、夜明けの太陽がのぼる
    a = (1 - night) * (1 - dawn);
    if (a > 0.02) { g.globalAlpha = a; Art.put(g, bg.sun, W * 0.34, F.hz - 6 * u + night * H * 0.3, W * 0.4 / 340); }
    if (dawn > 0.02) {
      // 朝日の光の筋（ゆっくり回る）。大きな絵を回すより、三角を塗るほうが軽い
      g.save();
      g.translate(W * 0.5, F.hz + (1 - dawn) * H * 0.2);
      g.rotate(t * 0.12);
      g.globalAlpha = dawn * 0.3;
      g.fillStyle = '#fff6cf';
      g.beginPath();
      for (i = 0; i < 14; i++) {
        a = i / 14 * Math.PI * 2; w = i % 2 ? 0.07 : 0.11;
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a - w) * W * 0.8, Math.sin(a - w) * W * 0.8);
        g.lineTo(Math.cos(a + w) * W * 0.8, Math.sin(a + w) * W * 0.8);
        g.closePath();
      }
      g.fill();
      g.restore();
      g.globalAlpha = dawn;
      Art.put(g, bg.sunDawn, W * 0.5, F.hz + (1 - dawn) * H * 0.2, W * 0.42 / 340);
    }
    // 返ってきた星
    g.globalAlpha = starAlpha(night, dawn);
    g.drawImage(skyCv, 0, 0, W, F.hz);
    // 山と地面
    g.globalAlpha = 1;
    if (!full && !dark) g.drawImage(bg.land[0], -m, bg.landY, W + 2 * m, bg.landH + m);
    if (!full && night > 0.01) { g.globalAlpha = dark ? 1 : night; g.drawImage(bg.land[1], -m, bg.landY, W + 2 * m, bg.landH + m); }
    if (dawn > 0.01) { g.globalAlpha = full ? 1 : dawn; g.drawImage(bg.land[2], -m, bg.landY, W + 2 * m, bg.landH + m); }
    g.globalAlpha = 1;
  }

  function drawSky(t) {
    var bg = Art.bg, m = backM, night = F.night, dawn = F.dawn, i, a;
    bakeStars();
    if (dawn > 0.01) {                             // 夜明け（とどめ〜結果）：光の筋が回るので、まとめずにそのまま描く
      paintBack(ctx, night, dawn, t);
      backNight = -1;
    } else {
      if (backNight < 0 || Math.abs(night - backNight) > 1 / 64) {
        backCtx.setTransform(dpr, 0, 0, dpr, m * dpr, m * dpr);
        paintBack(backCtx, night, 0, t);
        backNight = night;
      }
      ctx.drawImage(backCv, -m, -m, W + 2 * m, H + 2 * m);
    }
    var list = F.sky.stars, n = list.length, s, tw;
    if (n) {
      for (i = 0; i < 14; i++) {                   // またたき
        tw = twinkle[i] || (twinkle[i] = { i: 0, t: 9 });
        tw.t += 0.016;
        if (tw.t > 0.9) { tw.t = Math.random() * -0.6; tw.i = Math.floor(Math.random() * n); }
        if (tw.t < 0 || tw.i >= n) continue;
        s = list[tw.i];
        a = Math.sin(tw.t / 0.9 * Math.PI);
        ctx.globalAlpha = a * (1 - dawn * 0.5);
        Art.put(ctx, Art.spark, s.fx * W, s.fy * F.hz, s.size * u / 9 * (0.6 + a));
      }
    }
    // 雲（ゆっくり流れる。山より上の空だけ）
    for (i = 0; i < 4; i++) {
      var span = W + 320 * u, x = ((i * 0.31 + 0.1) * span + t * (5 + i * 3) * u) % span - 160 * u, y = F.hz * (0.14 + i * 0.16), k = u * (1.2 - i * 0.14);
      a = (1 - night) * (1 - dawn * 0.4);
      if (a > 0.02) { ctx.globalAlpha = a * 0.85; Art.put(ctx, bg.clouds[0][i & 1], x, y, k); }
      if (night > 0.02) { ctx.globalAlpha = night * (1 - dawn) * 0.8; Art.put(ctx, bg.clouds[1][i & 1], x, y, k); }
    }
    ctx.globalAlpha = 1;
  }

  // 集中線（画面のふちから中心へ向かう細い三角）。大きな絵を引きのばすより、線だけ塗るほうがずっと軽い
  var RAYS = (function () {
    var r = Art.tools.rng(7), n = 44, out = [], i;
    for (i = 0; i < n; i++) out.push((i + r() * 0.7) / n * Math.PI * 2, 0.012 + r() * 0.03, 0.39 + r() * 0.19);
    return out;
  })();
  function drawLines(alpha) {
    var cx = W / 2, cy = H / 2, rx = W * 0.9, ry = H * 0.9, i, a, wd, inner;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (i = 0; i < RAYS.length; i += 3) {
      a = RAYS[i]; wd = RAYS[i + 1]; inner = RAYS[i + 2];
      ctx.moveTo(cx + Math.cos(a - wd) * rx, cy + Math.sin(a - wd) * ry);
      ctx.lineTo(cx + Math.cos(a + wd) * rx, cy + Math.sin(a + wd) * ry);
      ctx.lineTo(cx + Math.cos(a) * rx * inner, cy + Math.sin(a) * ry * inner);
      ctx.closePath();
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 主人公のうしろの のぼり旗（風でゆれる。考えている間も戦場が動いて見えるように）
  function drawFlag(x, z, t, col, h) {
    var y = F.gy(z), s = F.sc(z) * u, top = y - h * s, fw = 30 * s, fh = h * 0.72 * s, seg = 6, i, wv, yy;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = 4.5 * s;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, top - 8 * s); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, top);
    for (i = 0; i <= seg; i++) {                   // 旗は主人公のうしろ（左）へなびく
      yy = top + fh * i / seg;
      wv = Math.sin(t * 4.4 + i * 0.95 + x * 0.05) * 3.4 * s * (0.4 + i / seg);
      ctx.lineTo(x - fw + wv, yy);
    }
    ctx.lineTo(x, top + fh);
    ctx.closePath();
    ctx.lineWidth = 5 * s; ctx.stroke();
    ctx.fillStyle = col; ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - fw + 4 * s, top + fh * 0.1, fw - 6 * s, fh * 0.07);
    Art.put(ctx, Art.star, x - fw * 0.5, top + fh * 0.4, 17 * s / 48);
  }

  // ------------------------------------------------------------ モクモク・武将・主人公
  function drawMob(m) {
    var s = F.sc(m.z) * m.big * Tune.mobSize * u / 64, x = m.x * W, y = F.gy(m.z);
    var step = Math.abs(Math.sin(m.ph)), hop = step * 6.5 * u * m.amp * F.sc(m.z) + (m.jump > 0 ? Math.sin(m.jump * Math.PI) * 16 * u : 0);
    var ky = 1 + (step - 0.5) * 0.09;              // 着地でつぶれ、とぶと伸びる
    Art.putX(ctx, Art.mobs[m.v], x, y - hop, s * (2 - ky), s * ky);
  }

  function drawFlier(m) {
    var s = F.sc(m.z) * m.big * Tune.mobSize * u / 64, spr = Art.mobs[m.v];
    if (m.st === F.MOB.WAIT) { Art.put(ctx, spr, m.x * W, F.gy(m.z), s); return; }
    if (m.st === F.MOB.SQUASH) {                   // 当たった瞬間：白く光って ぺちゃんこ
      ctx.globalAlpha = 0.85;
      Art.put(ctx, Art.glowW, m.x * W, F.gy(m.z) - 20 * s, s * 1.5);
      ctx.globalAlpha = 1;
      Art.putX(ctx, spr, m.x * W, F.gy(m.z), s * (1 + 0.55 * m.sq), s * (1 - 0.58 * m.sq));
      return;
    }
    // 宙に舞う：手前へ飛んでくるように少しずつ大きくなる（空で目立つ）
    s *= 1.15 + 0.5 * Math.min(1, m.fly / 0.4);
    ctx.save();
    ctx.translate(m.px, m.py);
    ctx.rotate(m.rot);
    ctx.drawImage(spr.c, -32 * s, -36 * s, 64 * s, 64 * s);
    ctx.restore();
  }

  function drawBoss(t) {
    var b = F.boss;
    if (!b) return;
    var k = b.size * u / 220, x = b.x * W - b.flinch * 16 * u, y = F.gy(b.z) - b.hop;
    var kx = k * (1 + 0.16 * b.flinch), ky = k * (1 - 0.18 * b.flinch), i;
    if (b.stun) x += Math.sin(t * 9) * 3 * u;
    if (b.dying >= 0) { kx = k * (1 + b.dying * 2.2); ky = k * (1 - b.dying * 2.6); }
    Art.put(ctx, b.art.banner, x - 66 * k, y - 26 * k + Math.sin(t * 3) * 2 * u, k);
    Art.putX(ctx, b.art.base, x, y, kx, ky);
    for (i = b.broken; i < 4; i++) Art.putX(ctx, b.art.plates[i], x, y, kx, ky);
    if (b.flinch > 0.4 || b.dying >= 0) {          // 当たった瞬間は白く光る
      ctx.globalAlpha = b.dying >= 0 ? 0.9 : (b.flinch - 0.4) * 1.3;
      Art.put(ctx, Art.glowW, x, y - 105 * k, k * 5.2);
      ctx.globalAlpha = 1;
    }
    if (b.stun) for (i = 0; i < 3; i++) Art.put(ctx, Art.star, x + Math.cos(t * 5 + i * 2.1) * 50 * k, y - 215 * k + Math.sin(t * 5 + i * 2.1) * 12 * k, k * 0.55);
  }

  function drawHero(t) {
    var h = F.hero, col = Art.color, k = Tune.heroH * u / 150;
    var x = h.x * W + h.lunge, y = F.gy(h.z) - (h.victory ? Math.abs(Math.sin(h.bob * 6)) * 10 * u : 0), i, p;
    var breathe = Math.sin(h.bob * 2.4) * 1.2 * u;
    // マフラー
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    p = h.scarf[0]; ctx.moveTo(p.x, p.y);
    for (i = 1; i < h.scarf.length; i++) { p = h.scarf[i]; ctx.lineTo(p.x, p.y); }
    ctx.strokeStyle = INK; ctx.lineWidth = 13 * k; ctx.stroke();
    ctx.strokeStyle = col.scarf; ctx.lineWidth = 7.5 * k; ctx.stroke();
    Art.put(ctx, Art.hero, x, y + breathe, k);
    // そで と 武器
    var hx = x + Art.heroHand.x * k, hy = y + Art.heroHand.y * k + breathe;
    var sx = x + Art.heroShoulder.x * k, sy = y + Art.heroShoulder.y * k + breathe;
    var gx = hx + Math.cos(h.angle) * 40 * k, gy2 = hy + Math.sin(h.angle) * 40 * k;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(gx, gy2);
    ctx.strokeStyle = INK; ctx.lineWidth = 17 * k; ctx.stroke();
    ctx.strokeStyle = col.main; ctx.lineWidth = 10.5 * k; ctx.stroke();
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(h.angle);
    var b = Art.brush, tip = Art.brushTip * k;
    // 穂先の光：速さの残り時間で静かに弱まる。打った数だけ輪がたまる
    ctx.globalAlpha = 0.25 + 0.6 * h.glow;
    Art.put(ctx, Art.glowP, tip, 0, k * (1.5 + 0.5 * h.glow + h.charge * 0.35));
    ctx.globalAlpha = 1;
    ctx.drawImage(b.c, -b.ax * k, -b.ay * k, b.w * k, b.h * k);
    for (i = 0; i < h.charge && i < 5; i++) {
      ctx.beginPath(); ctx.arc(tip - 14 * k, 0, (20 + i * 9) * k * (1 + Math.sin(t * 22 + i) * 0.05), 0, 6.283);
      ctx.strokeStyle = i % 2 ? '#ffffff' : '#ffe45c'; ctx.lineWidth = 3.2 * k; ctx.globalAlpha = 0.9; ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ 粒・星・斬撃
  function drawParts() {
    var parts = Fx.parts, n = Fx.pn, i, p, k, s, a;
    for (i = 0; i < n; i++) {
      p = parts[i];
      k = p.t / p.life;
      s = p.s0 + (p.s1 - p.s0) * k;
      a = p.a0 + (p.a1 - p.a0) * k;
      if (a <= 0.01 || s <= 0) continue;
      ctx.globalAlpha = a > 1 ? 1 : a;
      if (p.rot) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.drawImage(p.spr.c, -p.spr.ax * s, -p.spr.ay * s, p.spr.w * s, p.spr.h * s);
        ctx.restore();
      } else Art.put(ctx, p.spr, p.x, p.y, s);
    }
    ctx.globalAlpha = 1;
  }

  // 空へ帰る星：金色の尾（線を1回でまとめて引く）＋光＋星。飛んでいる間は大きく、着く手前で空の星の大きさに縮む
  function drawStars() {
    var list = Fx.stars, i, s, k, land, fly, n = 0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (i = 0; i < list.length; i++) {
      s = list[i];
      if (s.t < 0) continue;
      ctx.moveTo(s.px, s.py); ctx.lineTo(s.x, s.y);
      n++;
    }
    if (!n) return;
    ctx.strokeStyle = 'rgba(255,226,120,0.34)'; ctx.lineWidth = 9 * u; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,250,214,0.8)'; ctx.lineWidth = 3.4 * u; ctx.stroke();
    for (i = 0; i < list.length; i++) {
      s = list[i];
      if (s.t < 0) continue;
      land = s.size * u / 40;
      fly = (s.big ? 1.25 : 0.4 + s.size * 0.022) * u;
      k = s.k < 0.12 ? fly * (0.4 + 5 * s.k) : s.k < 0.62 ? fly : fly + (land * 1.3 - fly) * ((s.k - 0.62) / 0.38);
      ctx.globalAlpha = 0.8;
      Art.put(ctx, Art.glow, s.x, s.y, k * 1.9);
      ctx.globalAlpha = 1;
      Art.put(ctx, Art.star, s.x, s.y, k);
    }
  }

  function ease(k) { return 1 - (1 - k) * (1 - k); }

  function drawSlashes(ground) {
    var list = Fx.slashes, i, o, k, e, a, x, y, s;
    for (i = 0; i < list.length; i++) {
      o = list[i];
      if (o.t < 0 || !!o.ground !== ground) continue;
      k = Math.min(1, o.t / o.d);
      e = ease(k);
      a = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
      switch (o.k) {
        case 'sweep':                              // 三日月が左へ走りぬける
          x = o.x0 + (o.x1 - o.x0) * e; y = o.y0 + (o.y1 - o.y0) * e;
          s = o.size * u / 256 * (0.6 + 0.55 * e);
          ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0);
          ctx.globalAlpha = a * (o.a || 1);
          ctx.drawImage(Art.crescent.c, -128 * s, -128 * s * (o.tall || 1), 256 * s, 256 * s * (o.tall || 1));
          ctx.restore();
          break;
        case 'thrust':                             // 光のやり
          x = o.x0 + (o.x1 - o.x0) * Math.min(1, e * 1.5);
          ctx.globalAlpha = a;
          ctx.drawImage(Art.streak.c, x, o.y0 - o.size * u * 0.5, o.x0 - x, o.size * u);
          break;
        case 'crack':                              // 地面を走るひび
          var n = Math.max(2, Math.ceil(o.pts.length / 2 * Math.min(1, k * 2.2))), j;
          ctx.beginPath(); ctx.moveTo(o.pts[0], o.pts[1]);
          for (j = 1; j < n; j++) ctx.lineTo(o.pts[j * 2], o.pts[j * 2 + 1]);
          ctx.globalAlpha = a; ctx.lineJoin = 'miter';
          ctx.strokeStyle = INK; ctx.lineWidth = 11 * u; ctx.stroke();
          ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = 4.5 * u; ctx.stroke();
          ctx.lineJoin = 'round';
          break;
        case 'ring':                               // 衝撃波の輪（地面にねかせる）
          s = (o.r0 + (o.r1 - o.r0) * e) * u / 128;
          ctx.globalAlpha = (1 - k) * (o.a || 1);
          Art.putX(ctx, Art.ring, o.x, o.y, s, s * (o.flat || 0.3));
          break;
        case 'meteor':
          ctx.globalAlpha = 1;
          Art.put(ctx, Art.meteor, o.x + (1 - k) * o.fall * u, o.y - (1 - k) * o.fall * u, o.size * u / 100);
          break;
        case 'bigstar':                            // 武将が大きな星になって転がり、空へ
          x = o.x0 + (o.x1 - o.x0) * k; y = o.y0 + (o.y1 - o.y0) * k * k - Math.sin(k * Math.PI) * o.arc * u;
          s = o.size * u / 40;
          ctx.globalAlpha = 0.8; Art.put(ctx, Art.glow, x, y, s * 1.6);
          ctx.save(); ctx.translate(x, y); ctx.rotate(-o.t * 14);
          ctx.globalAlpha = 1;
          ctx.drawImage(Art.star.c, -24 * s, -24 * s, 48 * s, 48 * s);
          ctx.restore();
          break;
      }
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ 文字（ゆらさない）
  function drawTexts() {
    var list = Fx.texts, i, t, k, s, a, y;
    for (i = 0; i < list.length; i++) {
      t = list[i];
      k = t.t / t.d;
      var tx = R.mirror ? W - t.x : t.x;
      a = t.t > t.d - 0.22 ? Math.max(0, (t.d - t.t) / 0.22) : 1;
      if (t.kind === 'stamp') {                    // 160% → 100% で叩きつける
        s = t.t < 0.085 ? 1.65 - 0.71 * (t.t / 0.085) : t.t < 0.16 ? 0.94 + 0.06 * ((t.t - 0.085) / 0.075) : 1;
        s *= t.k * u;
        if (t.burst) { ctx.globalAlpha = a * 0.55 * Math.max(0, 1 - k * 1.6); Art.put(ctx, Art.glow, tx, t.y, s * 7.5); }
        ctx.globalAlpha = a * Math.min(1, t.t / 0.03 + 0.4);
        if (t.rot) {
          ctx.save(); ctx.translate(tx, t.y); ctx.rotate(t.rot);
          ctx.drawImage(t.spr.c, -t.spr.ax * s, -t.spr.ay * s, t.spr.w * s, t.spr.h * s);
          ctx.restore();
        } else Art.put(ctx, t.spr, tx, t.y, s);
        if (t.sub && t.t > 0.07) Art.put(ctx, t.sub, tx + 6 * u, t.y + (t.spr.h * 0.5 + 12) * t.k * u, t.k * u);
      } else {                                     // +18 が浮き上がる
        s = (t.t < 0.1 ? 1.5 - 5 * t.t : 1) * t.k * u;
        y = t.y - 44 * u * ease(Math.min(1, k * 1.3));
        ctx.globalAlpha = a;
        Art.put(ctx, t.spr, tx, y, s);
      }
    }
    ctx.globalAlpha = 1;
    var b = Fx.banner;
    if (b) {                                       // 幕の名乗り（帯＋文字）
      var open = Math.min(1, b.t / 0.12), out = b.t > b.d - 0.25 ? Math.max(0, (b.d - b.t) / 0.25) : 1;
      var by = H * 0.255, bh = (b.sub ? 104 : 78) * u * open, slide = (1 - ease(Math.min(1, b.t / 0.22))) * 90 * u;
      var fit = Math.min(1, (W - 28 * u) / (b.main.w * u));
      ctx.globalAlpha = 0.62 * out;
      ctx.fillStyle = '#141a4a';
      ctx.fillRect(0, by - bh / 2, W, bh);
      ctx.globalAlpha = out;
      ctx.fillStyle = '#ffc93c';
      ctx.fillRect(0, by - bh / 2, W, 3 * u);
      ctx.fillRect(0, by + bh / 2 - 3 * u, W, 3 * u);
      if (open >= 1) {
        Art.put(ctx, b.main, W / 2 + slide, by - (b.sub ? 14 : 0) * u, u * fit);
        if (b.sub) Art.put(ctx, b.sub, W / 2 - slide, by + 32 * u, u * Math.min(1, (W - 28 * u) / (b.sub.w * u)));
      }
      ctx.globalAlpha = 1;
    }
  }

  // タイトルのロゴ（太い輪郭つきの文字は Canvas で描く）
  function drawLogo(t) {
    var a = Art.label('ズバッと！', 'logoA'), b = Art.label('ほしがえし', 'logoB');
    var k = Math.min(u, (W - 40 * u) / (b.w + 40)), y = H * 0.2 + Math.sin(t * 1.6) * 4 * u;
    ctx.save();
    ctx.translate(W / 2, y);
    ctx.rotate(-0.06);
    Art.put(ctx, Art.glow, 0, 30 * k, k * 13);
    Art.put(ctx, a, -40 * k, -34 * k, k);
    Art.put(ctx, b, 46 * k, 70 * k, k);
    ctx.restore();
  }

  // ------------------------------------------------------------ 1フレーム
  R.draw = function (t) {
    if (!ctx || !W) return;
    var i, j, lane, drawn = false, hz = F.hero.z, m;
    // きき手が左のときは、戦場の絵だけ左右を入れかえる（主人公がテンキーのそばに立つ）
    if (R.mirror) ctx.setTransform(-dpr, 0, 0, dpr, (W + Fx.shakeX) * dpr, Fx.shakeY * dpr);
    else ctx.setTransform(dpr, 0, 0, dpr, Fx.shakeX * dpr, Fx.shakeY * dpr);
    drawSky(t);
    drawFlag(W * 0.93, 0.06, t, Art.color.main, 150);
    drawFlag(W * 0.985, 0.3, t, Art.color.hi, 165);
    drawSlashes(true);
    for (i = 0; i < F.lanes.length; i++) {
      lane = F.lanes[i];
      if (!drawn && lane.length && lane[0].z > hz) { drawBoss(t); drawHero(t); drawn = true; }
      for (j = lane.length - 1; j >= 0; j--) drawMob(lane[j]);
    }
    if (!drawn) { drawBoss(t); drawHero(t); }
    for (i = 0; i < F.fliers.length; i++) { m = F.fliers[i]; drawFlier(m); }
    drawParts();
    drawStars();
    drawSlashes(false);
    if (Fx.linesA > 0.01) drawLines(Math.min(0.5, Fx.linesA));     // 集中線（しんそく）
    var fl = Fx.eatFlash();
    if (fl > 0.01) {                               // 白フラッシュ（20% 以下）
      ctx.globalAlpha = Math.min(0.2, fl);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.globalAlpha = 1;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawTexts();
    if (ZB.Game && ZB.Game.scene === 'title') drawLogo(t);
    if (R.drawHud) R.drawHud(ctx, t, W, H, u);
  };
})();
