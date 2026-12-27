/*
 * ランチャーの絵（すべて Canvas で描く。画像ファイル・絵文字は使わない）。
 *   KG.LauncherArt.sky(skyCanvas, fxCanvas)  夜明け前の星空。→ { burst(x, y, opts), resize() }
 *   KG.LauncherArt.emblem(canvas, id)         プレイヤーのしるし（あおい＝星、ゆき＝三日月、おためし＝わっかの星）
 *   KG.LauncherArt.gameA(canvas, look) / gameB(canvas, look)   ゲームカードの見出し絵（A＝夕やけの戦場、B＝空へのぼる雲の階段）
 *       look ＝ KG.LauncherGames.look(id, profile)。主人公・敵・キャラクターはゲーム本体の絵で、着がえ・とった国の旗・届いた空の色が入る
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

  // ================================================================ ゲームA：夕やけの戦場（主人公と敵は、ゲーム本体の絵）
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

  // look（launcher/games.js の look('zuba', …)）が無いときは、背景だけを描く
  Art.gameA = function (canvas, look) {
    var p = prep(canvas), c = p.c, w = p.w, h = p.h, g, i, R = rng(7), u = h / 230;
    g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#4b2470'); g.addColorStop(0.26, '#9a3a72'); g.addColorStop(0.52, '#ee5f45'); g.addColorStop(0.78, '#ff9f45'); g.addColorStop(1, '#ffd874');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // 夕日と、うちわのような光のすじ
    var sx = w * 0.36, sy = h * 0.78;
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
    // 遠くの山と、とった国の旗（国を1つ取るたびに1本ふえる）。3つとも おうかんの国は、金の旗と きらめき
    c.fillStyle = '#8a4283'; hill(c, w, h, h * 0.78, h * 0.05, 1.3, 0.6); c.fill();
    for (i = 0; i < (look ? look.flags : 0); i++) {
      var fx = w * (0.06 + i * 0.125), fy = h * 0.78 + Math.sin(fx / w * 1.3 * TAU + 0.6) * h * 0.05 + 2 * u;
      c.strokeStyle = '#1b2050'; c.lineWidth = 2.6 * u; c.lineCap = 'round'; c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx, fy - 27 * u); c.stroke();
      var gold = look.gold && look.gold[i];
      if (gold) glow(c, fx + 6 * u, fy - 21 * u, 26 * u, '255,232,140', 0.9);
      c.fillStyle = gold ? '#ffd84a' : '#ffffff'; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(fx, fy - 27 * u); c.lineTo(fx + 17 * u, fy - 21.5 * u); c.lineTo(fx, fy - 15 * u); c.closePath(); c.fill(); c.stroke();
      if (gold) { star(c, fx + 1 * u, fy - 30 * u, 5.5 * u, '#fff3b0', 0); sparkle(c, fx + 15 * u, fy - 29 * u, 5 * u, '#fff'); }
    }
    c.fillStyle = '#c65a52'; hill(c, w, h, h * 0.87, h * 0.022, 1.9, 2.2); c.fill();
    c.fillStyle = '#8f3d54'; hill(c, w, h, h * 0.955, h * 0.02, 1.1, 4.2); c.fill();

    // 斬撃：主人公の手もとを中心にした金色の三日月（敵は左から来る。ゲームと同じ向き）
    var hx = w * 0.655, hy = h * 0.965, k = u * 1.04, bx = hx - 4 * u, by = hy - 56 * u, BR = h * 0.6, PI = Math.PI;
    blade(c, bx, by, BR * 1.06, PI - 0.3, PI + 1.75, BR * 0.2, 'rgba(255,214,92,.3)');
    blade(c, bx, by, BR, PI - 0.22, PI + 1.65, BR * 0.13, '#ffd84a');
    blade(c, bx, by, BR * 0.985, PI - 0.14, PI + 1.52, BR * 0.06, '#fffbe0');

    if (look) {
      // 左から おしよせる群れと、吹き飛ぶモクモク（刃の外がわ）・いきおいの線
      [[0.03, 0.9, 0.5], [0.13, 0.93, 0.56], [0.23, 0.9, 0.5], [0.07, 1.0, 0.66], [0.19, 1.02, 0.7]].forEach(function (m, j) { look.mob(c, w * m[0], h * m[1] - 28 * m[2] * u, m[2] * u, 0, j); });
      var ms = [[-0.1, 1.22, 0.86, -0.7], [0.34, 1.3, 0.98, -0.25], [0.78, 1.28, 0.9, 0.5], [0.12, 1.72, 0.66, -1.0], [0.56, 1.7, 0.62, 0.8]];
      c.strokeStyle = 'rgba(255,250,220,.8)'; c.lineCap = 'round'; c.lineWidth = 2.4 * u;
      ms.forEach(function (m, j) {
        var a = PI + m[0], cos = Math.cos(a), sin = Math.sin(a), r = BR * m[1], q, aa, r1 = r - 34 * m[2] * u;
        for (q = -1; q <= 1; q++) {
          aa = a + q * 0.09;
          if (r1 - BR * 1.08 < 4 * u) break;
          c.beginPath(); c.moveTo(bx + Math.cos(aa) * r1, by + Math.sin(aa) * r1); c.lineTo(bx + Math.cos(aa) * Math.max(BR * 1.08, r1 - (q ? 9 : 16) * u), by + Math.sin(aa) * Math.max(BR * 1.08, r1 - (q ? 9 : 16) * u)); c.stroke();
        }
        look.mob(c, bx + cos * r, by + sin * r, m[2] * u, m[3], j + 1);
      });
    }
    // 空へ帰る星（右上へ）
    var stars = [[0.6, 0.1, 10, 0.4], [0.71, 0.17, 13, -0.3], [0.8, 0.08, 16, 0.2], [0.92, 0.17, 20, -0.15], [0.94, 0.42, 12, 0.3], [0.44, 0.07, 9, -0.5]];
    stars.forEach(function (s) {
      glow(c, w * s[0], h * s[1], s[2] * u * 2.3, '255,236,150', 0.55);
      star(c, w * s[0], h * s[1], s[2] * u, '#ffe98a', s[3]);
      star(c, w * s[0], h * s[1] - u, s[2] * u * 0.6, '#fffbe0', s[3]);
    });
    for (i = 0; i < 12; i++) sparkle(c, w * (0.36 + R() * 0.6), h * (0.03 + R() * 0.3), (2 + R() * 4) * u, 'rgba(255,250,210,.9)');
    if (look) look.hero(c, hx, hy, k, PI + 0.62);
  };

  // ================================================================ ゲームB：届いた空の色（キャラクターは、ゲーム本体の絵）
  // いちばん上に届いた空（0 まちの空・1 くもの上・2 夕やけ・3 星空・4 オーロラ・5 月）で、空の色が変わる
  var SKY = [
    ['#0d1648', '#1b3f9e', '#2f86e6', '#79cbff', '#c9efff'],
    ['#0d1648', '#1b3f9e', '#2f86e6', '#79cbff', '#c9efff'],
    ['#1a1f63', '#5a3f9e', '#e06a8a', '#ffab6b', '#ffe6a8'],
    ['#060a2c', '#141c5c', '#2a3a94', '#5a63c4', '#b0a6ea'],
    ['#050a2a', '#0e2458', '#14606e', '#3aa88a', '#b8f0c8'],
    ['#04061c', '#0e1040', '#2a2270', '#5a4aa8', '#cfc4f4']
  ];
  // 雲の上の式（答えが次の式の先頭になる）。小5は小数・分数も出て、日ごとに替わる
  var CHAIN = { 2: [['24', '+8', '\u00d73']], 5: [['0.6', '\u00d75', '+\u00bd'], ['1.2', '\u00f70.3', '\u00d725'], ['\u00be', '\u00d78', '\u00f70.5'], ['3.14', '\u00d75', '\u22120.7']] };
  Art.gameB = function (canvas, look, grade, day) {
    var p = prep(canvas), c = p.c, w = p.w, h = p.h, g, i, R = rng(11), u = h / 230, zone = look ? look.zone : 0, col = SKY[zone] || SKY[0];
    g = c.createLinearGradient(0, 0, 0, h);
    [0, 0.2, 0.48, 0.78, 1].forEach(function (at, j) { g.addColorStop(at, col[j]); });
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // 上のほうは星空（星空より上に届いた子は、下まで星が見える）
    var deep = zone >= 3 ? 0.62 : 0.36;
    for (i = 0; i < (zone >= 3 ? 80 : 46); i++) {
      var sy = R() * h * deep;
      c.fillStyle = 'rgba(255,255,255,' + (0.9 - sy / (h * deep) * 0.75).toFixed(2) + ')';
      c.beginPath(); c.arc(R() * w, sy, (0.5 + R() * 1.3) * u, 0, TAU); c.fill();
    }
    if (zone === 4) {
      // オーロラの帯
      for (i = 0; i < 2; i++) {
        g = c.createLinearGradient(0, h * (0.1 + i * 0.12), 0, h * (0.5 + i * 0.12));
        g.addColorStop(0, 'rgba(120,255,200,0)'); g.addColorStop(0.45, i ? 'rgba(190,140,255,.4)' : 'rgba(120,255,200,.5)'); g.addColorStop(1, 'rgba(120,255,200,0)');
        c.fillStyle = g;
        c.beginPath(); c.moveTo(0, h * (0.3 + i * 0.1)); c.bezierCurveTo(w * 0.3, h * (0.02 + i * 0.1), w * 0.6, h * (0.42 + i * 0.1), w, h * (0.1 + i * 0.1));
        c.lineTo(w, h * (0.42 + i * 0.1)); c.bezierCurveTo(w * 0.6, h * (0.72 + i * 0.1), w * 0.3, h * (0.34 + i * 0.1), 0, h * (0.62 + i * 0.1)); c.closePath(); c.fill();
      }
    }
    if (zone === 5) {
      // 月（大きな丸と、うすいクレーター）
      glow(c, w * 0.83, h * 0.24, 92 * u, '255,250,220', 0.55);
      c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(w * 0.83, h * 0.24, 46 * u, 0, TAU); c.fill();
      c.fillStyle = 'rgba(214,190,130,.4)';
      [[-14, -10, 9], [12, 6, 12], [-6, 20, 6], [18, -20, 5]].forEach(function (q) { c.beginPath(); c.arc(w * 0.83 + q[0] * u, h * 0.24 + q[1] * u, q[2] * u, 0, TAU); c.fill(); });
    } else {
      glow(c, w * 0.86, h * 0.17, 46 * u, '255,240,170', 0.5);
      star(c, w * 0.86, h * 0.17, 19 * u, '#ffe27a', 0.2);
      star(c, w * 0.86, h * 0.17 - u, 12 * u, '#fffbe0', 0.2);
    }
    sparkle(c, w * 0.7, h * 0.1, 6 * u, '#fff'); sparkle(c, w * 0.95, h * 0.33, 4 * u, '#fff'); sparkle(c, w * 0.56, h * 0.2, 4 * u, '#dff1ff');
    // 遠くのうすい雲
    cloud(c, w * 0.12, h * 0.5, 22 * u, 'rgba(255,255,255,.35)');
    cloud(c, w * 0.93, h * 0.62, 26 * u, 'rgba(255,255,255,.4)');
    // 足場の雲（左下から右上へ。上ほど小さい）と、連鎖の式の札
    var sets = CHAIN[grade >= 5 ? 5 : 2], eq = sets[(+String(day || '').slice(-2) || 0) % sets.length];
    var steps = [[0.13, 0.86, 40, eq[0]], [0.37, 0.7, 34, eq[1]], [0.58, 0.53, 28, eq[2]], [0.74, 0.36, 22, '']];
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
    // いちばん新しく ずかんに入ったもの・なかまになった子を、左上の丸い しるしに（まえは5日目から ほとんど同じ絵だった）
    if (look && look.news) {
      var zx = w * 0.17, zy = h * 0.24, zr = 33 * u;
      glow(c, zx, zy, zr * 1.7, '255,240,180', 0.5);
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(zx, zy, zr + 4 * u, 0, TAU); c.fill();
      c.save(); c.beginPath(); c.arc(zx, zy, zr, 0, TAU); c.clip();
      g = c.createLinearGradient(0, zy - zr, 0, zy + zr); g.addColorStop(0, '#7cc0ff'); g.addColorStop(1, '#dff2ff');
      c.fillStyle = g; c.fillRect(zx - zr, zy - zr, zr * 2, zr * 2);
      look.news(c, zx, zy, zr);
      c.restore();
      sparkle(c, zx + zr * 0.92, zy - zr * 0.82, 8 * u, '#fff8c0');
    }
    if (look) look.chara(c, w * 0.49, h * 0.485, 0.86 * u, -0.16);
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
