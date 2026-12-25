/*
 * ランチャーの絵（すべて Canvas で描く。画像ファイル・絵文字は使わない）。
 *   KG.LauncherArt.sky(skyCanvas, fxCanvas)  夜明け前の星空。→ { burst(x, y, opts), resize() }
 *   KG.LauncherArt.emblem(canvas, id)         プレイヤーのしるし（あおい＝星、ゆき＝三日月、おためし＝わっかの星）
 *   KG.LauncherArt.gameA(canvas) / gameB(canvas)   ゲームカードの見出し絵（A＝夕やけの朱と金の切り絵、B＝昼の空から宇宙へ）
 *   KG.LauncherArt.icon(canvas, name, color)  小さな絵（note / back / people / play / close / hand）
 *   KG.LauncherArt.star(c, x, y, r, color, rot)   角の丸い星
 * 静かな絵は大きさが決まったときに1回だけ描く。動くのは星空の上の層（fx）だけで、光は起動時に作ったスプライトを drawImage する。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var Art = (KG.LauncherArt = {});
  var TAU = Math.PI * 2;

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 要素の大きさ × DPR（最大2）に合わせる。→ { c, w, h }（c は CSS px で描ける）
  function prep(canvas) {
    var r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    var c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { c: c, w: w, h: h };
  }
  Art.prep = prep;

  function starPath(c, x, y, R, r, rot) {
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = (rot || 0) - Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R;
      if (i) c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); else c.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    c.closePath();
  }
  // 角の丸い星（同じ色の太い線でふちを丸める）
  function star(c, x, y, R, color, rot) {
    c.fillStyle = color; c.strokeStyle = color; c.lineJoin = 'round'; c.lineWidth = R * 0.3;
    starPath(c, x, y, R * 0.86, R * 0.43, rot);
    c.fill(); c.stroke();
  }
  Art.star = star;

  // 4つの光のすじ（きらめき）
  function sparkle(c, x, y, R, color) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x, y - R); c.quadraticCurveTo(x + R * 0.12, y - R * 0.12, x + R, y);
    c.quadraticCurveTo(x + R * 0.12, y + R * 0.12, x, y + R);
    c.quadraticCurveTo(x - R * 0.12, y + R * 0.12, x - R, y);
    c.quadraticCurveTo(x - R * 0.12, y - R * 0.12, x, y - R);
    c.fill();
  }
  function glow(c, x, y, r, rgb, a) {
    var g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }
  // なだらかな丘の線（左下から右下までを閉じる）
  function hill(c, w, h, y0, amp, waves, phase) {
    c.beginPath();
    c.moveTo(0, h);
    for (var x = 0; x <= w; x += 8) c.lineTo(x, y0 + Math.sin(x / w * waves * TAU + phase) * amp + Math.sin(x / w * waves * 2.7 * TAU + phase * 1.7) * amp * 0.25);
    c.lineTo(w, h);
    c.closePath();
  }
  function cloud(c, x, y, s, fill, shade) {
    var parts = [[-0.9, 0.1, 0.5], [-0.35, -0.25, 0.62], [0.3, -0.12, 0.55], [0.85, 0.12, 0.42], [0, 0.2, 0.6]];
    if (shade) {
      c.fillStyle = shade;
      c.beginPath();
      parts.forEach(function (p) { c.moveTo(x + p[0] * s + p[2] * s, y + p[1] * s + s * 0.16); c.arc(x + p[0] * s, y + p[1] * s + s * 0.16, p[2] * s, 0, TAU); });
      c.fill();
    }
    c.fillStyle = fill;
    c.beginPath();
    parts.forEach(function (p) { c.moveTo(x + p[0] * s + p[2] * s, y + p[1] * s); c.arc(x + p[0] * s, y + p[1] * s, p[2] * s, 0, TAU); });
    c.fill();
  }

  // ================================================================ プレイヤーのしるし
  Art.emblem = function (canvas, id) {
    var p = prep(canvas), c = p.c, s = Math.min(p.w, p.h), cx = p.w / 2, cy = p.h / 2, g;
    c.clearRect(0, 0, p.w, p.h);
    if (id === 'aoi') {
      glow(c, cx, cy, s * 0.5, '170,225,255', 0.55);
      c.save(); c.translate(cx, cy + s * 0.02); c.rotate(-0.12);
      star(c, 0, s * 0.03, s * 0.4, 'rgba(20,50,140,.35)');
      g = c.createLinearGradient(0, -s * 0.38, 0, s * 0.36);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#d5efff'); g.addColorStop(1, '#7cc4ff');
      star(c, 0, 0, s * 0.4, g);
      // ほほえみ
      c.fillStyle = '#2456b8';
      c.beginPath(); c.arc(-s * 0.075, -s * 0.005, s * 0.024, 0, TAU); c.arc(s * 0.075, -s * 0.005, s * 0.024, 0, TAU); c.fill();
      c.strokeStyle = '#2456b8'; c.lineWidth = s * 0.02; c.lineCap = 'round';
      c.beginPath(); c.arc(0, s * 0.03, s * 0.05, 0.18 * Math.PI, 0.82 * Math.PI); c.stroke();
      c.fillStyle = 'rgba(255,150,170,.55)';
      c.beginPath(); c.arc(-s * 0.14, s * 0.045, s * 0.03, 0, TAU); c.arc(s * 0.14, s * 0.045, s * 0.03, 0, TAU); c.fill();
      c.restore();
      sparkle(c, cx + s * 0.34, cy - s * 0.3, s * 0.09, '#fff');
      sparkle(c, cx - s * 0.38, cy + s * 0.26, s * 0.055, '#e6f6ff');
    } else if (id === 'yuki') {
      glow(c, cx, cy, s * 0.5, '225,200,255', 0.5);
      // 三日月：大きな円から、ずらした円をくりぬく
      var off = document.createElement('canvas'), k = canvas.width / p.w;
      off.width = canvas.width; off.height = canvas.height;
      var o = off.getContext('2d');
      o.setTransform(k, 0, 0, k, 0, 0);
      g = o.createLinearGradient(cx - s * 0.3, cy - s * 0.35, cx + s * 0.2, cy + s * 0.35);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#f1e3ff'); g.addColorStop(1, '#c9a8ff');
      o.fillStyle = g;
      o.beginPath(); o.arc(cx - s * 0.03, cy, s * 0.36, 0, TAU); o.fill();
      o.globalCompositeOperation = 'destination-out';
      o.beginPath(); o.arc(cx + s * 0.13, cy - s * 0.08, s * 0.3, 0, TAU); o.fill();
      c.save(); c.globalAlpha = 0.35; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(off, 0, canvas.height * 0.022); c.restore();
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(off, 0, 0); c.restore();
      star(c, cx + s * 0.2, cy - s * 0.03, s * 0.115, '#fff3b0', 0.2);
      sparkle(c, cx + s * 0.33, cy - s * 0.32, s * 0.075, '#fff');
      sparkle(c, cx + s * 0.06, cy + s * 0.3, s * 0.045, '#f4e9ff');
      sparkle(c, cx - s * 0.4, cy - s * 0.3, s * 0.04, '#f4e9ff');
    } else {
      glow(c, cx, cy, s * 0.48, '170,255,235', 0.4);
      c.save(); c.translate(cx, cy); c.rotate(-0.35);
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = s * 0.035;
      c.beginPath(); c.ellipse(0, 0, s * 0.42, s * 0.12, 0, Math.PI, TAU); c.stroke();
      g = c.createLinearGradient(0, -s * 0.25, 0, s * 0.25);
      g.addColorStop(0, '#e9fff8'); g.addColorStop(1, '#4fd1b5');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, s * 0.24, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.95)';
      c.beginPath(); c.ellipse(0, 0, s * 0.42, s * 0.12, 0, 0, Math.PI); c.stroke();
      c.restore();
      sparkle(c, cx + s * 0.32, cy - s * 0.3, s * 0.06, '#fff');
    }
  };

  // ロゴの横の星
  Art.logoStar = function (canvas) {
    var p = prep(canvas), c = p.c, s = Math.min(p.w, p.h), g;
    c.clearRect(0, 0, p.w, p.h);
    glow(c, p.w / 2, p.h / 2, s * 0.5, '255,220,120', 0.6);
    c.save(); c.translate(p.w / 2, p.h / 2 + s * 0.02); c.rotate(0.18);
    star(c, 0, s * 0.03, s * 0.36, 'rgba(140,70,0,.5)');
    g = c.createLinearGradient(0, -s * 0.36, 0, s * 0.36);
    g.addColorStop(0, '#fff6c2'); g.addColorStop(0.5, '#ffd23f'); g.addColorStop(1, '#ff9f1a');
    star(c, 0, 0, s * 0.36, g);
    c.restore();
    sparkle(c, p.w * 0.8, p.h * 0.2, s * 0.1, '#fff');
  };

  // ================================================================ ゲームA：夕やけの切り絵
  function moku(c, x, y, r, rot, eye) {
    c.save(); c.translate(x, y); c.rotate(rot || 0);
    c.fillStyle = 'rgba(40,8,30,.35)';
    c.beginPath(); c.arc(r * 0.08, r * 0.12, r, 0, TAU); c.fill();
    c.fillStyle = '#4a1d52';
    c.beginPath();
    c.arc(0, 0, r, 0, TAU);
    c.moveTo(-r * 0.2, -r * 0.62); c.arc(-r * 0.62, -r * 0.5, r * 0.46, 0, TAU);
    c.moveTo(r * 1.0, -r * 0.45); c.arc(r * 0.6, -r * 0.55, r * 0.5, 0, TAU);
    c.moveTo(r * 0.4, r * 0.55); c.arc(0, r * 0.6, r * 0.5, 0, TAU);
    c.fill();
    if (eye !== false) {
      c.fillStyle = '#fff';
      c.beginPath(); c.ellipse(-r * 0.3, -r * 0.08, r * 0.17, r * 0.22, 0, 0, TAU); c.ellipse(r * 0.3, -r * 0.08, r * 0.17, r * 0.22, 0, 0, TAU); c.fill();
      c.fillStyle = '#2a0f24';
      c.beginPath(); c.arc(-r * 0.26, -r * 0.04, r * 0.08, 0, TAU); c.arc(r * 0.34, -r * 0.04, r * 0.08, 0, TAU); c.fill();
    }
    c.restore();
  }

  // 両はしが細くなる三日月の刃（外は円弧、内はふくらみの小さい曲線）
  function blade(c, cx, cy, R, a0, a1, thick, color) {
    var am = (a0 + a1) / 2, rc = 2 * (R - thick) - R * Math.cos((a1 - a0) / 2);
    c.fillStyle = color;
    c.beginPath();
    c.arc(cx, cy, R, a0, a1);
    c.quadraticCurveTo(cx + Math.cos(am) * rc, cy + Math.sin(am) * rc, cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
    c.closePath();
    c.fill();
  }

  Art.gameA = function (canvas) {
    var p = prep(canvas), c = p.c, w = p.w, h = p.h, g, i, R = rng(7), u = h / 230;
    g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#4f1a4d'); g.addColorStop(0.28, '#a8283c'); g.addColorStop(0.55, '#ee542b'); g.addColorStop(0.8, '#ff992e'); g.addColorStop(1, '#ffd55c');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // 夕日と、うちわのような光のすじ
    var sx = w * 0.62, sy = h * 0.8;
    c.save(); c.translate(sx, sy); c.rotate(0.1);
    for (i = 0; i < 18; i++) {
      c.rotate(TAU / 18);
      c.fillStyle = i % 2 ? 'rgba(255,220,120,.17)' : 'rgba(255,240,170,.07)';
      c.beginPath(); c.moveTo(0, 0); c.lineTo(-w * 0.1, -w * 1.2); c.lineTo(w * 0.1, -w * 1.2); c.closePath(); c.fill();
    }
    c.restore();
    glow(c, sx, sy, h * 0.95, '255,235,160', 0.6);
    c.fillStyle = '#fff3c0'; c.beginPath(); c.arc(sx, sy, h * 0.33, 0, TAU); c.fill();
    c.fillStyle = '#ffe27a'; c.beginPath(); c.arc(sx, sy, h * 0.27, 0, TAU); c.fill();
    // 遠くの山（切り絵：少しずらした影を先に置く）
    c.fillStyle = 'rgba(60,10,30,.3)'; hill(c, w, h, h * 0.78, h * 0.05, 1.3, 0.6); c.fill();
    c.fillStyle = '#a3263a'; hill(c, w, h, h * 0.8, h * 0.05, 1.3, 0.6); c.fill();
    c.fillStyle = 'rgba(40,5,25,.35)'; hill(c, w, h, h * 0.87, h * 0.04, 1.9, 2.2); c.fill();
    c.fillStyle = '#6e1836'; hill(c, w, h, h * 0.89, h * 0.04, 1.9, 2.2); c.fill();

    // 斬撃：主人公の手もとを中心にした金色の三日月
    var bx = w * 0.27, by = h * 0.66, BR = h * 0.6;
    blade(c, bx, by, BR * 1.06, -1.95, 0.22, BR * 0.2, 'rgba(255,214,92,.3)');
    blade(c, bx, by, BR, -1.85, 0.14, BR * 0.13, '#ffd84a');
    blade(c, bx, by, BR * 0.985, -1.72, 0.06, BR * 0.06, '#fffbe0');

    // 吹き飛ぶモクモク（刃の外がわ）と、いきおいの線
    var ms = [[-0.98, 1.3, 18, -0.6], [-0.52, 1.3, 23, 0.4], [-0.1, 1.38, 19, -0.3], [-0.74, 1.8, 15, 0.9], [-0.3, 1.84, 16, 0.2]];
    c.strokeStyle = 'rgba(255,250,220,.7)'; c.lineCap = 'round'; c.lineWidth = 2.4 * u;
    ms.forEach(function (m) {
      var mx = bx + Math.cos(m[0]) * BR * m[1], my = by + Math.sin(m[0]) * BR * m[1];
      // 刃とモクモクのあいだに、短いいきおいの線
      for (i = -1; i <= 1; i++) {
        var aa = m[0] + i * 0.1, r0 = BR * m[1] - m[2] * u * 1.5, r1 = Math.max(BR * 1.1, r0 - (i === 0 ? 16 : 9) * u);
        if (r0 - r1 < 4 * u) continue;
        c.beginPath(); c.moveTo(bx + Math.cos(aa) * r0, by + Math.sin(aa) * r0); c.lineTo(bx + Math.cos(aa) * r1, by + Math.sin(aa) * r1); c.stroke();
      }
      moku(c, mx, my, m[2] * u, m[3]);
    });
    // 空へ帰る星（右上へ）
    var stars = [[0.67, 0.13, 12, 0.3], [0.79, 0.09, 16, -0.2], [0.9, 0.16, 21, 0.15], [0.95, 0.37, 13, -0.3], [0.56, 0.07, 9, 0.5]];
    stars.forEach(function (s) {
      glow(c, w * s[0], h * s[1], s[2] * u * 2.3, '255,236,150', 0.55);
      star(c, w * s[0], h * s[1], s[2] * u, '#ffe98a', s[3]);
      star(c, w * s[0], h * s[1] - u, s[2] * u * 0.6, '#fffbe0', s[3]);
    });
    for (i = 0; i < 12; i++) sparkle(c, w * (0.42 + R() * 0.56), h * (0.03 + R() * 0.3), (2 + R() * 4) * u, 'rgba(255,250,210,.9)');

    // 手前の丘
    c.fillStyle = '#2a0f24'; hill(c, w, h, h * 0.945, h * 0.03, 1.1, 4.2); c.fill();
    // 主人公（影絵）：ふみこんで、大筆をふりぬいた形。赤いマフラーがうしろへなびく
    c.save(); c.translate(w * 0.2, h * 0.955); c.scale(u * 1.12, u * 1.12);
    c.fillStyle = '#ff4b3a';
    c.beginPath(); c.moveTo(2, -60); c.quadraticCurveTo(-26, -78, -58, -62); c.quadraticCurveTo(-36, -62, -26, -52); c.quadraticCurveTo(-44, -50, -62, -36); c.quadraticCurveTo(-30, -40, 0, -50); c.closePath(); c.fill();
    c.fillStyle = '#2a0f24';
    c.beginPath(); c.arc(8, -74, 13, 0, TAU); c.fill();                                                  // 頭
    c.beginPath(); c.moveTo(-2, -84); c.quadraticCurveTo(-8, -102, -20, -100); c.quadraticCurveTo(-10, -94, -6, -80); c.closePath(); c.fill();   // たばねた髪
    c.beginPath(); c.moveTo(-8, -62); c.lineTo(22, -62); c.lineTo(20, -30); c.lineTo(46, -2); c.lineTo(50, 0); c.lineTo(24, 0); c.lineTo(8, -20); c.lineTo(-18, 0); c.lineTo(-44, 0); c.lineTo(-10, -32); c.closePath(); c.fill();   // 体とはかま
    c.lineCap = 'round'; c.strokeStyle = '#2a0f24'; c.lineWidth = 9;
    c.beginPath(); c.moveTo(16, -56); c.lineTo(44, -74); c.stroke();                                     // うで
    c.lineWidth = 5.5; c.beginPath(); c.moveTo(30, -60); c.lineTo(84, -116); c.stroke();                 // 筆の柄
    c.fillStyle = '#fff3c0';
    c.beginPath(); c.moveTo(78, -118); c.quadraticCurveTo(98, -130, 104, -150); c.quadraticCurveTo(84, -138, 70, -124); c.closePath(); c.fill();   // 筆の先
    c.restore();
  };

  // ================================================================ ゲームB：昼の空から宇宙へ
  function rabbit(c, x, y, s) {
    c.save(); c.translate(x, y); c.rotate(-0.22); c.scale(s, s);
    c.fillStyle = 'rgba(20,60,140,.25)'; c.beginPath(); c.ellipse(3, 6, 20, 24, 0, 0, TAU); c.fill();
    c.fillStyle = '#fff';
    c.beginPath(); c.ellipse(-9, -44, 6.5, 20, -0.18, 0, TAU); c.ellipse(9, -46, 6.5, 20, 0.2, 0, TAU); c.fill();   // 耳
    c.fillStyle = '#ffc2d4';
    c.beginPath(); c.ellipse(-9, -44, 2.8, 13, -0.18, 0, TAU); c.ellipse(9, -46, 2.8, 13, 0.2, 0, TAU); c.fill();
    c.fillStyle = '#fff';
    c.beginPath(); c.ellipse(0, 6, 18, 20, 0, 0, TAU); c.fill();                       // 体
    c.beginPath(); c.arc(0, -18, 17, 0, TAU); c.fill();                                // 頭
    c.beginPath(); c.ellipse(-17, -2, 5, 10, 0.9, 0, TAU); c.ellipse(18, -6, 5, 10, -1.0, 0, TAU); c.fill();        // 手
    c.beginPath(); c.ellipse(-10, 26, 7, 10, 0.5, 0, TAU); c.ellipse(11, 27, 7, 10, -0.2, 0, TAU); c.fill();        // 足
    c.fillStyle = '#ff5d6c'; rr(c, -13, -6, 26, 7, 3.5); c.fill();                      // マフラー
    c.beginPath(); c.moveTo(-10, -2); c.quadraticCurveTo(-30, 2, -36, 14); c.quadraticCurveTo(-24, 8, -8, 4); c.closePath(); c.fill();
    c.fillStyle = '#2b2f5a';
    c.beginPath(); c.arc(-6, -20, 2.6, 0, TAU); c.arc(7, -20, 2.6, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,140,160,.6)';
    c.beginPath(); c.arc(-11, -13, 3.4, 0, TAU); c.arc(12, -13, 3.4, 0, TAU); c.fill();
    c.restore();
  }

  Art.gameB = function (canvas) {
    var p = prep(canvas), c = p.c, w = p.w, h = p.h, g, i, R = rng(11), u = h / 230;
    g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0d1648'); g.addColorStop(0.2, '#1b3f9e'); g.addColorStop(0.48, '#2f86e6'); g.addColorStop(0.78, '#79cbff'); g.addColorStop(1, '#c9efff');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // 上のほうは星空
    for (i = 0; i < 46; i++) {
      var sy = R() * h * 0.36;
      c.fillStyle = 'rgba(255,255,255,' + (0.9 - sy / (h * 0.36) * 0.75).toFixed(2) + ')';
      c.beginPath(); c.arc(R() * w, sy, (0.5 + R() * 1.3) * u, 0, TAU); c.fill();
    }
    glow(c, w * 0.86, h * 0.17, 46 * u, '255,240,170', 0.5);
    star(c, w * 0.86, h * 0.17, 19 * u, '#ffe27a', 0.2);
    star(c, w * 0.86, h * 0.17 - u, 12 * u, '#fffbe0', 0.2);
    sparkle(c, w * 0.7, h * 0.1, 6 * u, '#fff'); sparkle(c, w * 0.95, h * 0.33, 4 * u, '#fff'); sparkle(c, w * 0.56, h * 0.2, 4 * u, '#dff1ff');
    // 遠くのうすい雲
    cloud(c, w * 0.12, h * 0.5, 22 * u, 'rgba(255,255,255,.35)');
    cloud(c, w * 0.93, h * 0.62, 26 * u, 'rgba(255,255,255,.4)');
    // 足場の雲（左下から右上へ。上ほど小さい）と、連鎖の式の札
    var steps = [[0.13, 0.86, 40, '24'], [0.37, 0.7, 34, '+8'], [0.58, 0.53, 28, '\u00d73'], [0.74, 0.36, 22, '']];
    // 跳んだあとの光の弧
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 3 * u; c.lineCap = 'round'; c.setLineDash([1, 9 * u]);
    c.beginPath(); c.moveTo(w * 0.13, h * 0.74); c.quadraticCurveTo(w * 0.24, h * 0.36, w * 0.37, h * 0.6);
    c.moveTo(w * 0.37, h * 0.6); c.quadraticCurveTo(w * 0.44, h * 0.3, w * 0.5, h * 0.33); c.stroke(); c.setLineDash([]);
    steps.forEach(function (s) {
      cloud(c, w * s[0], h * s[1], s[2] * u, '#ffffff', 'rgba(120,180,240,.55)');
      if (!s[3]) return;
      c.font = Math.round(s[2] * u * 0.62) + "px 'KG Round',sans-serif";
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#2b5fc0';
      c.fillText(s[3], w * s[0], h * s[1] + s[2] * u * 0.02);
    });
    // 下のふち：ふわっとした雲の海
    for (i = 0; i < 9; i++) cloud(c, w * (i / 8), h * 1.04 + (i % 2) * 5 * u, 30 * u, 'rgba(255,255,255,.9)');
    rabbit(c, w * 0.5, h * 0.3, 1.02 * u);
    sparkle(c, w * 0.42, h * 0.46, 7 * u, '#fff8c0'); sparkle(c, w * 0.34, h * 0.5, 4 * u, '#fff'); sparkle(c, w * 0.6, h * 0.14, 5 * u, '#fff8c0');
  };

  // ================================================================ 小さな絵
  var ICON = {
    note: function (c, s, col) {
      c.fillStyle = col; rr(c, s * 0.2, s * 0.1, s * 0.64, s * 0.8, s * 0.1); c.fill();
      c.fillStyle = 'rgba(255,255,255,.9)'; rr(c, s * 0.3, s * 0.2, s * 0.46, s * 0.6, s * 0.05); c.fill();
      star(c, s * 0.53, s * 0.42, s * 0.15, '#ffb300');
      c.fillStyle = col; c.globalAlpha = 0.5; c.fillRect(s * 0.38, s * 0.62, s * 0.3, s * 0.045); c.fillRect(s * 0.38, s * 0.7, s * 0.2, s * 0.045); c.globalAlpha = 1;
      c.fillStyle = col;
      for (var i = 0; i < 4; i++) { rr(c, s * 0.12, s * (0.2 + i * 0.17), s * 0.16, s * 0.07, s * 0.035); c.fill(); }
    },
    back: function (c, s, col) {
      c.strokeStyle = col; c.lineWidth = s * 0.14; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(s * 0.58, s * 0.2); c.lineTo(s * 0.28, s * 0.5); c.lineTo(s * 0.58, s * 0.8); c.stroke();
    },
    play: function (c, s, col) {
      c.fillStyle = col; c.strokeStyle = col; c.lineJoin = 'round'; c.lineWidth = s * 0.14;
      c.beginPath(); c.moveTo(s * 0.36, s * 0.26); c.lineTo(s * 0.74, s * 0.5); c.lineTo(s * 0.36, s * 0.74); c.closePath(); c.fill(); c.stroke();
    },
    people: function (c, s, col) {
      c.fillStyle = col;
      c.beginPath(); c.arc(s * 0.34, s * 0.34, s * 0.14, 0, TAU); c.fill();
      c.beginPath(); c.arc(s * 0.34, s * 0.82, s * 0.24, Math.PI, TAU); c.fill();
      c.globalAlpha = 0.6;
      c.beginPath(); c.arc(s * 0.68, s * 0.38, s * 0.12, 0, TAU); c.fill();
      c.beginPath(); c.arc(s * 0.68, s * 0.82, s * 0.2, Math.PI, TAU); c.fill();
      c.globalAlpha = 1;
    },
    close: function (c, s, col) {
      c.strokeStyle = col; c.lineWidth = s * 0.14; c.lineCap = 'round';
      c.beginPath(); c.moveTo(s * 0.28, s * 0.28); c.lineTo(s * 0.72, s * 0.72); c.moveTo(s * 0.72, s * 0.28); c.lineTo(s * 0.28, s * 0.72); c.stroke();
    },
    star: function (c, s, col) { star(c, s / 2, s * 0.52, s * 0.46, col); }
  };
  Art.icon = function (canvas, name, color) {
    var s = 64;
    canvas.width = canvas.height = s;
    var c = canvas.getContext('2d');
    c.clearRect(0, 0, s, s);
    (ICON[name] || ICON.star)(c, s, color || '#fff');
  };

  // ================================================================ 星空（静かな層＋動く層）
  Art.sky = function (skyCanvas, fxCanvas) {
    var P = KG.Platform, W = 0, H = 0;
    var R = rng(20261225);
    var twinkles = [], parts = [], shoot = null, shootIn = 3.5, t = 0, active = true;

    // ---- スプライト（起動時に1回だけ作る）
    function mk(size, draw) { var cv = document.createElement('canvas'); cv.width = cv.height = size; draw(cv.getContext('2d'), size); return cv; }
    var sprGlow = mk(64, function (c, s) {
      var g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,250,225,.85)'); g.addColorStop(0.5, 'rgba(210,225,255,.18)'); g.addColorStop(1, 'rgba(200,215,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, s, s);
    });
    var sprSpark = mk(64, function (c, s) {
      var g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.3);
      g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, s, s);
      sparkle(c, s / 2, s / 2, s * 0.48, '#fff');
    });
    var sprTail = mk(256, function (c, s) {
      var g = c.createLinearGradient(0, 0, s, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(255,250,220,.7)'); g.addColorStop(1, 'rgba(255,255,255,1)');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(0, s / 2); c.lineTo(s * 0.96, s / 2 - 3); c.arc(s * 0.96, s / 2, 3, -Math.PI / 2, Math.PI / 2); c.lineTo(0, s / 2); c.fill();
    });
    function starSprite(col, hi) {
      return mk(48, function (c, s) { star(c, s / 2, s / 2 + 1, s * 0.42, col); star(c, s / 2, s / 2, s * 0.26, hi); });
    }
    var sprStars = { gold: starSprite('#ffc93c', '#fff3b0'), blue: starSprite('#6cbcff', '#e3f4ff'), violet: starSprite('#b993ff', '#f1e6ff'), mint: starSprite('#63dcc0', '#e6fff8'), white: starSprite('#ffffff', '#ffffff') };

    function drawSky(w, h) {
      var c = skyCanvas.getContext('2d'), k = skyCanvas.width / w, g, i, Rs = rng(99);
      c.setTransform(k, 0, 0, k, 0, 0);
      g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#080c2e'); g.addColorStop(0.34, '#151a52'); g.addColorStop(0.58, '#2c2470'); g.addColorStop(0.76, '#5b3384'); g.addColorStop(0.9, '#b7527f'); g.addColorStop(1, '#ff9d6e');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      glow(c, w * 0.5, h * 1.12, Math.max(w, h) * 0.62, '255,196,130', 0.6);
      glow(c, w * 0.2, h * 0.16, w * 0.45, '70,80,190', 0.28);
      // 天の川のような、うすい星の帯
      for (i = 0; i < 420; i++) {
        var tt = Rs(), off = (Rs() + Rs() + Rs() - 1.5) * h * 0.2;
        var x = tt * w * 1.1 - w * 0.05, y = h * 0.62 - tt * h * 0.62 + off;
        if (y > h * 0.8) continue;
        c.fillStyle = 'rgba(' + (Rs() < 0.3 ? '255,235,200' : '215,225,255') + ',' + (0.12 + Rs() * 0.38).toFixed(2) + ')';
        c.beginPath(); c.arc(x, y, 0.4 + Rs() * 1.0, 0, TAU); c.fill();
      }
      for (i = 0; i < 150; i++) {
        var yy = Rs() * Rs() * h * 0.86;
        c.fillStyle = 'rgba(255,255,255,' + (0.35 + Rs() * 0.55).toFixed(2) + ')';
        c.beginPath(); c.arc(Rs() * w, yy, 0.5 + Rs() * 1.2, 0, TAU); c.fill();
      }
      // 地平線の丘（影絵）
      c.fillStyle = '#3a2468'; hill(c, w, h, h * 0.925, h * 0.022, 1.2, 1.0); c.fill();
      c.fillStyle = '#1d1446'; hill(c, w, h, h * 0.958, h * 0.016, 1.7, 3.1); c.fill();
      // 丘の上の木
      [[0.07, 0.955, 1], [0.1, 0.958, 0.7], [0.9, 0.947, 1.1], [0.935, 0.95, 0.75], [0.87, 0.95, 0.6]].forEach(function (q) {
        var tx = w * q[0], ty = h * q[1], s = h * 0.045 * q[2];
        c.fillStyle = '#1d1446';
        c.beginPath(); c.moveTo(tx, ty - s * 1.5); c.lineTo(tx + s * 0.45, ty); c.lineTo(tx - s * 0.45, ty); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(tx, ty - s * 2.0); c.lineTo(tx + s * 0.34, ty - s * 0.8); c.lineTo(tx - s * 0.34, ty - s * 0.8); c.closePath(); c.fill();
      });
    }

    function seedTwinkles() {
      twinkles = [];
      var n = Math.round(Math.min(90, W * H / 11000));
      for (var i = 0; i < n; i++) {
        var big = R() < 0.14;
        twinkles.push({ x: R() * W, y: R() * R() * H * 0.8 + H * 0.01, s: big ? 16 + R() * 14 : 5 + R() * 9, ph: R() * TAU, sp: 0.6 + R() * 1.6, big: big });
      }
    }

    var sky = P.fitCanvas(skyCanvas, { maxDpr: 2, auto: false, onResize: function (w, h) { W = w; H = h; drawSky(w, h); seedTwinkles(); } });
    var fx = P.fitCanvas(fxCanvas, { maxDpr: 2 });
    if (!W) { W = sky.w; H = sky.h; }

    function frame(dt) {
      var c = fxCanvas.getContext('2d'), k = fx.dpr, i, q, a;
      t += dt;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.clearRect(0, 0, fx.w, fx.h);
      if (active) {
        for (i = 0; i < twinkles.length; i++) {
          q = twinkles[i];
          a = 0.5 + 0.5 * Math.sin(q.ph + t * q.sp);
          a = q.big ? 0.25 + a * 0.75 : 0.1 + a * a * 0.9;
          c.globalAlpha = a;
          var s = q.s * (q.big ? 0.8 + a * 0.3 : 1);
          c.drawImage(q.big ? sprSpark : sprGlow, q.x - s / 2, q.y - s / 2, s, s);
        }
        // ながれ星
        shootIn -= dt;
        if (!shoot && shootIn <= 0) {
          shoot = { x: W * (0.15 + R() * 0.6), y: H * (0.04 + R() * 0.25), a: 0.35 + R() * 0.35, life: 0, max: 0.75 + R() * 0.3, len: W * (0.16 + R() * 0.1) };
          shootIn = 5 + R() * 6;
        }
        if (shoot) {
          shoot.life += dt;
          var pr = shoot.life / shoot.max;
          if (pr >= 1) shoot = null;
          else {
            var dist = shoot.len * 2.2 * pr, hx = shoot.x + Math.cos(shoot.a) * dist, hy = shoot.y + Math.sin(shoot.a) * dist;
            c.save();
            c.globalAlpha = Math.sin(pr * Math.PI);
            c.translate(hx, hy); c.rotate(shoot.a);
            c.drawImage(sprTail, -shoot.len, -shoot.len / 2, shoot.len, shoot.len);
            c.restore();
            c.globalAlpha = Math.sin(pr * Math.PI);
            c.drawImage(sprGlow, hx - 12, hy - 12, 24, 24);
          }
        }
      }
      // はじける星
      for (i = parts.length - 1; i >= 0; i--) {
        q = parts[i];
        q.life += dt;
        if (q.life >= q.max) { parts.splice(i, 1); continue; }
        q.vy += q.g * dt; q.vx *= 1 - 1.6 * dt; q.vy *= 1 - 1.2 * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
        var pp = q.life / q.max, sz = q.size * (pp < 0.15 ? pp / 0.15 : 1 - (pp - 0.15) * 0.5);
        c.globalAlpha = pp < 0.6 ? 1 : 1 - (pp - 0.6) / 0.4;
        c.save(); c.translate(q.x, q.y); c.rotate(q.rot);
        c.drawImage(q.spr, -sz / 2, -sz / 2, sz, sz);
        c.restore();
      }
      c.globalAlpha = 1;
    }
    P.loop(frame);

    return {
      // 押した所から星がはじける。opts = { n, color:'gold'|'blue'|'violet'|'mint'|'white', power, up }
      burst: function (x, y, o) {
        o = o || {};
        var n = Math.min(o.n || 10, 60), pw = o.power || 1, u = P.size().h / 768, i;
        for (i = 0; i < n && parts.length < 160; i++) {
          var a = Math.random() * TAU, v = (140 + Math.random() * 300) * pw * u;
          parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up || 80) * u, g: 380 * u, life: 0, max: 0.5 + Math.random() * 0.55,
            size: (12 + Math.random() * 20) * u * (o.size || 1), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 8,
            spr: Math.random() < 0.25 ? sprSpark : (sprStars[o.color] || sprStars.gold) });
        }
      },
      setActive: function (on) { active = !!on; },
      count: function () { return parts.length; }
    };
  };
})();
