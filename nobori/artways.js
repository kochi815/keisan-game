/*
 * ほしのぼり — 道すじの絵（ways.js の7本の道）。art.js の init の最後（art2.js のあと）に1回だけ描く。
 *   NB.Art.ground[id]    出発の場所（900×260。のぼるにつれて小さくなる。よこに ならべてもよい絵）
 *   NB.Art.spr.<名前>    空におく大きなもの（ways.js の put）・ゴールの星（goal）・足場（plat*）・よこの柱（pil*。たてにつながる）・よけるもの（hz*）
 *   NB.Art.zoo[id]       道で会える なかま（96×96。図鑑と、空に あらわれる絵）
 * ground・put・goal は、その道を とぶときに はじめて描く（起動を重くしない）。NB.Art.wayReady(id) がまとめて用意する。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var Art = NB.Art, H = Art._, mk = H.mk, ell = H.ell, rrect = H.rrect, starPath = H.starPath, lin = H.lin, rad = H.rad, outlined = H.outlined;
  var TAU = Math.PI * 2, INK = Art.INK, GW = 900, GH = 260;

  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function poly(g, pts) { g.beginPath(); for (var i = 0; i < pts.length; i++) if (i) g.lineTo(pts[i][0], pts[i][1]); else g.moveTo(pts[i][0], pts[i][1]); g.closePath(); }
  function dot(g, x, y, r, c) { g.fillStyle = c; ell(g, x, y, r, r); g.fill(); }
  function el(g, x, y, rx, ry, c, rot) { g.fillStyle = c; ell(g, x, y, rx, ry, rot); g.fill(); }
  function box(g, x, y, w, h, r, c) { g.fillStyle = c; rrect(g, x, y, w, h, r); g.fill(); }
  // 波うつ丘。よこにつながるように、周期は幅にそろえる
  function wave(y0, amp, n, ph) { return function (x) { return y0 + Math.sin(x / GW * TAU * n + ph) * amp + Math.sin(x / GW * TAU * n * 2 + ph * 1.7) * amp * 0.35; }; }
  function hill(g, f, c0, c1, top) {
    g.fillStyle = lin(g, 0, top, 0, GH, [0, c0, 1, c1]);
    g.beginPath(); g.moveTo(0, GH);
    for (var x = 0; x <= GW; x += 12) g.lineTo(x, f(x));
    g.lineTo(GW, f(GW)); g.lineTo(GW, GH); g.closePath(); g.fill();
  }

  // ---------------------------------------------------------------- 出発の場所
  function pine(g, x, y, s, snow) {
    g.fillStyle = '#7a4f2e'; g.fillRect(x - 1.8 * s, y - 5 * s, 3.6 * s, 7 * s);
    for (var k = 0; k < 3; k++) {
      g.fillStyle = k % 2 ? '#3f9d63' : '#2f8a58';
      poly(g, [[x - (12 - k * 2.6) * s, y - (5 + k * 9) * s], [x, y - (23 + k * 9) * s], [x + (12 - k * 2.6) * s, y - (5 + k * 9) * s]]); g.fill();
      if (snow) { g.fillStyle = '#ffffff'; poly(g, [[x - 5.4 * s, y - (14.5 + k * 9) * s], [x, y - (23 + k * 9) * s], [x + 5.4 * s, y - (14.5 + k * 9) * s], [x + 1.6 * s, y - (16.5 + k * 9) * s]]); g.fill(); }
    }
  }
  var GROUND = {
    candy: function (g) {
      var r = rng(41), i, x, f1 = wave(96, 20, 2, 0.6), f2 = wave(140, 14, 3, 2.1), f3 = wave(190, 10, 2, 4), c;
      hill(g, f1, '#ffe0f0', '#ffb9da', 70);
      // プリンの山
      [[150, 74], [690, 92]].forEach(function (p) { g.fillStyle = '#ffd98a'; poly(g, [[p[0] - 48, p[1] + 62], [p[0] - 32, p[1]], [p[0] + 32, p[1]], [p[0] + 48, p[1] + 62]]); g.fill(); el(g, p[0], p[1], 32, 9, '#a8561f'); g.fillStyle = '#a8561f'; g.fillRect(p[0] - 31, p[1], 11, 15); g.fillRect(p[0] + 6, p[1], 10, 21); el(g, p[0], p[1] - 9, 9, 9, '#ff5d74'); });
      hill(g, f2, '#c9f2d8', '#8fdcb4', 124);
      // ペロペロキャンディの木・ジンジャーの家
      for (i = 0; i < 11; i++) {
        x = 40 + i * 80 + r() * 26; c = ['#ff6b9a', '#6cc8ff', '#ffc63d', '#a48bff'][i % 4];
        g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, f2(x) + 4); g.lineTo(x, f2(x) - 34); g.stroke();
        dot(g, x, f2(x) - 48, 18, '#ffffff'); dot(g, x, f2(x) - 48, 15.5, c);
        g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 3; g.beginPath(); for (var k = 0; k <= 22; k++) { var a = k * 0.55, q = k * 0.62; g.lineTo(x + Math.cos(a) * q, f2(x) - 48 + Math.sin(a) * q); } g.stroke();
      }
      [[236, 0], [520, 1], [806, 2]].forEach(function (p) {
        var y = f2(p[0]) + 6, w = 58; x = p[0];
        box(g, x - w / 2, y - 36, w, 38, 4, '#c98147'); g.fillStyle = '#ffffff'; poly(g, [[x - w / 2 - 9, y - 32], [x, y - 70], [x + w / 2 + 9, y - 32]]); g.fill();
        g.fillStyle = '#ff8fb8'; poly(g, [[x - w / 2 - 1, y - 35], [x, y - 63], [x + w / 2 + 1, y - 35]]); g.fill();
        box(g, x - 7, y - 20, 14, 22, 6, '#7a4320'); box(g, x + 12, y - 25, 11, 11, 3, '#fff1b0'); box(g, x - 23, y - 25, 11, 11, 3, '#fff1b0');
        for (i = -2; i <= 2; i++) dot(g, x + i * 12, y - 34 - (2 - Math.abs(i)) * 12, 2.6, ['#ffe066', '#6cc8ff', '#8ee59c'][Math.abs(i)]);
      });
      // チョコの川
      hill(g, f3, '#a5602f', '#7a4320', 178);
      g.strokeStyle = 'rgba(255,214,170,0.55)'; g.lineWidth = 3; for (i = 0; i < 14; i++) { x = i * 64 + r() * 30; g.beginPath(); g.moveTo(x, 210 + (i % 3) * 14); g.quadraticCurveTo(x + 16, 204 + (i % 3) * 14, x + 34, 210 + (i % 3) * 14); g.stroke(); }
      for (i = 0; i < 9; i++) { x = 60 + i * 96; box(g, x, f3(x) - 7, 34, 13, 6, ['#ffd1e3', '#fff1b0', '#cfeaff'][i % 3]); }
    },
    island: function (g) {
      var r = rng(17), i, x, y;
      g.fillStyle = lin(g, 0, 40, 0, GH, [0, '#7fe0ec', 0.3, '#2fb1e2', 1, '#0f6cc0']); g.fillRect(0, 44, GW, GH);
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(0, 43, GW, 2.4);
      // 遠くの島・ヨット
      g.save(); g.beginPath(); g.rect(0, 0, GW, 44); g.clip(); el(g, 120, 46, 74, 16, '#5cb98a'); el(g, 160, 42, 40, 16, '#74cd9a'); g.restore();
      [[330, 62, 1], [770, 58, 0.8]].forEach(function (p) { g.save(); g.translate(p[0], p[1]); g.scale(p[2], p[2]); g.fillStyle = '#ffffff'; poly(g, [[0, -46], [0, -6], [30, -6]]); g.fill(); g.fillStyle = '#ff8fa8'; poly(g, [[-4, -38], [-4, -6], [-22, -6]]); g.fill(); g.fillStyle = '#c96f3a'; g.beginPath(); g.moveTo(-26, 0); g.lineTo(32, 0); g.quadraticCurveTo(24, 14, 4, 14); g.quadraticCurveTo(-18, 14, -26, 0); g.fill(); g.restore(); });
      for (i = 0; i < 46; i++) { x = r() * GW; y = 66 + r() * 180; g.strokeStyle = 'rgba(255,255,255,' + (0.25 + 0.4 * r()).toFixed(2) + ')'; g.lineWidth = 2 + y / 120; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 10, y - 5, x + 22, y); g.quadraticCurveTo(x + 32, y - 5, x + 42, y); g.stroke(); }
      // 手前の島：砂浜・やしの木・海の家
      el(g, 560, 214, 210, 46, '#bff3ec'); el(g, 560, 208, 190, 38, '#ffe8b0'); el(g, 540, 196, 130, 26, '#7fd07a'); el(g, 575, 190, 80, 20, '#93de88');
      function palm(px, py, s, d) {
        g.strokeStyle = '#a8703a'; g.lineWidth = 8 * s; g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + 6 * d * s, py - 40 * s, px + 24 * d * s, py - 76 * s); g.stroke();
        var tx = px + 24 * d * s, ty = py - 76 * s, a;
        for (a = 0; a < 6; a++) { g.fillStyle = a % 2 ? '#3fae62' : '#58c878'; g.save(); g.translate(tx, ty); g.rotate(-2.9 + a * 0.62 + (a > 2 ? 0.35 : 0)); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(24 * s, -14 * s, 48 * s, 6 * s); g.quadraticCurveTo(24 * s, 4 * s, 0, 0); g.fill(); g.restore(); }
        dot(g, tx - 3, ty + 5, 5 * s, '#8a5a34'); dot(g, tx + 6, ty + 6, 5 * s, '#a06a3e');
      }
      palm(476, 200, 1.1, -1); palm(640, 198, 0.95, 1); palm(510, 196, 0.8, 1);
      box(g, 556, 160, 50, 34, 3, '#fff1d0'); g.fillStyle = '#ff8f5c'; poly(g, [[546, 164], [581, 138], [616, 164]]); g.fill(); box(g, 574, 174, 14, 20, 4, '#8a5a34');
      g.fillStyle = '#ff5d74'; g.beginPath(); g.arc(700, 204, 24, Math.PI, TAU); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(700, 180); g.arc(700, 204, 24, Math.PI * 1.25, Math.PI * 1.5); g.closePath(); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.beginPath(); g.moveTo(700, 184); g.lineTo(700, 222); g.stroke();
      // 手前の岩とサンゴ礁
      el(g, 210, 220, 96, 20, '#5fdcd6'); el(g, 230, 226, 40, 9, '#8fece0');
    },
    snowmt: function (g) {
      var r = rng(23), i, x;
      function mt(cx, top, w, c0, c1, cap) {
        g.fillStyle = lin(g, 0, top, 0, GH, [0, c0, 1, c1]); poly(g, [[cx - w, GH], [cx - w * 0.42, top + (GH - top) * 0.44], [cx - w * 0.2, top + (GH - top) * 0.3], [cx, top], [cx + w * 0.24, top + (GH - top) * 0.34], [cx + w * 0.5, top + (GH - top) * 0.52], [cx + w, GH]]); g.fill();
        g.fillStyle = 'rgba(90,130,200,0.22)'; poly(g, [[cx, top], [cx + w * 0.24, top + (GH - top) * 0.34], [cx + w * 0.5, top + (GH - top) * 0.52], [cx + w, GH], [cx + w * 0.2, GH], [cx + w * 0.06, top + (GH - top) * 0.4]]); g.fill();
        if (cap) { g.fillStyle = '#ffffff'; var k = GH - top; poly(g, [[cx, top], [cx - w * 0.2, top + k * 0.3], [cx - w * 0.12, top + k * 0.27], [cx - w * 0.06, top + k * 0.37], [cx + w * 0.02, top + k * 0.28], [cx + w * 0.1, top + k * 0.39], [cx + w * 0.16, top + k * 0.3], [cx + w * 0.24, top + k * 0.34]]); g.fill(); }
      }
      mt(130, 34, 210, '#c7dcf4', '#e8f4ff', true); mt(780, 26, 230, '#bcd4f0', '#e8f4ff', true); mt(460, 4, 260, '#a9c6ea', '#e2f0ff', true);
      var f1 = wave(150, 16, 2, 1.1), f2 = wave(198, 12, 3, 3);
      hill(g, f1, '#ffffff', '#dcecfb', 130);
      for (i = 0; i < 17; i++) { x = i * 54 + r() * 24; pine(g, x, f1(x) + 8, 1 + 0.35 * r(), true); }
      // 山小屋（まどに あかり）
      [[300, 1.15], [640, 1]].forEach(function (p) { x = p[0]; var y = f1(x) + 20, s = p[1]; g.save(); g.translate(x, y); g.scale(s, s); box(g, -32, -34, 64, 36, 3, '#a8683a'); g.strokeStyle = 'rgba(80,44,20,0.45)'; g.lineWidth = 2; for (i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-32, -25 + i * 10); g.lineTo(32, -25 + i * 10); g.stroke(); } g.fillStyle = '#ffffff'; poly(g, [[-46, -28], [0, -66], [46, -28], [38, -24], [0, -54], [-38, -24]]); g.fill(); g.fillStyle = '#d6e8fa'; poly(g, [[-38, -30], [0, -58], [38, -30]]); g.fill(); box(g, -22, -24, 15, 14, 2, '#ffe79a'); box(g, 6, -24, 15, 14, 2, '#ffe79a'); box(g, 18, -66, 9, 20, 1, '#8a5a34'); el(g, 26, -74, 9, 6, 'rgba(255,255,255,0.85)'); el(g, 36, -84, 12, 8, 'rgba(255,255,255,0.65)'); g.restore(); });
      hill(g, f2, '#ffffff', '#cfe4f8', 186);
      // スキーのあと・雪だるま
      g.strokeStyle = 'rgba(120,160,214,0.5)'; g.lineWidth = 2.5; g.beginPath(); for (x = 60; x < 420; x += 10) g.lineTo(x, 226 + Math.sin(x * 0.045) * 12); g.stroke(); g.beginPath(); for (x = 60; x < 420; x += 10) g.lineTo(x, 232 + Math.sin(x * 0.045) * 12); g.stroke();
      dot(g, 500, 222, 17, '#ffffff'); dot(g, 500, 200, 12.5, '#ffffff'); g.strokeStyle = 'rgba(110,150,210,0.6)'; g.lineWidth = 1.8; ell(g, 500, 222, 17, 17); g.stroke(); ell(g, 500, 200, 12.5, 12.5); g.stroke(); dot(g, 496, 198, 1.7, INK); dot(g, 504, 198, 1.7, INK); g.fillStyle = '#ff9a3e'; poly(g, [[500, 201], [513, 204], [500, 205]]); g.fill(); box(g, 488, 208, 24, 5, 2.5, '#ff5d74');
    },
    forest: function (g) {
      var r = rng(61), i, x, y, f1 = wave(90, 18, 2, 0.4), f2 = wave(140, 14, 3, 2.6), f3 = wave(194, 9, 2, 5);
      hill(g, f1, '#4fae8c', '#2f8a72', 70);
      for (i = 0; i < 20; i++) { x = i * 46 + r() * 20; y = f1(x); el(g, x, y - 8, 20 + 8 * r(), 24 + 8 * r(), i % 2 ? '#3f9d80' : '#4aab88'); }
      hill(g, f2, '#2f8a68', '#1f6a58', 120);
      for (i = 0; i < 15; i++) { x = i * 62 + r() * 24; y = f2(x); g.fillStyle = '#5a3f2a'; g.fillRect(x - 4, y - 26, 8, 32); el(g, x, y - 42, 25, 27, i % 2 ? '#2a7a5e' : '#348a66'); el(g, x - 6, y - 49, 14, 14, 'rgba(150,222,150,0.35)'); }
      // 大きなきのこ（あかりが ともる）
      [[130, 1.25, '#ff6b6b'], [330, 0.85, '#ffb03e'], [560, 1.1, '#c77dff'], [770, 0.9, '#ff6b6b']].forEach(function (p) {
        g.save(); g.translate(p[0], f3(p[0]) + 8); g.scale(p[1], p[1]);
        g.globalAlpha = 0.6; g.fillStyle = rad(g, 0, -44, 70, [0, 'rgba(255,240,170,0.75)', 1, 'rgba(255,240,170,0)']); g.fillRect(-70, -114, 140, 140); g.globalAlpha = 1;
        g.fillStyle = '#fff3da'; g.beginPath(); g.moveTo(-11, 0); g.quadraticCurveTo(-7, -26, -12, -40); g.lineTo(12, -40); g.quadraticCurveTo(7, -26, 11, 0); g.closePath(); g.fill();
        g.fillStyle = p[2]; g.beginPath(); g.moveTo(-42, -36); g.quadraticCurveTo(-38, -82, 0, -84); g.quadraticCurveTo(38, -82, 42, -36); g.quadraticCurveTo(0, -26, -42, -36); g.fill();
        [[-20, -56, 7], [6, -66, 8], [24, -48, 6], [-4, -44, 5]].forEach(function (q) { el(g, q[0], q[1], q[2], q[2] * 0.8, 'rgba(255,255,255,0.9)'); });
        box(g, -5, -20, 10, 14, 5, '#ffe28a'); g.restore();
      });
      hill(g, f3, '#256b52', '#123f3a', 180);
      for (i = 0; i < 60; i++) { x = r() * GW; y = 206 + r() * 46; g.strokeStyle = i % 2 ? 'rgba(120,210,140,0.55)' : 'rgba(70,160,110,0.7)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 2, y - 9, x + 7, y - 14); g.stroke(); }
      for (i = 0; i < 26; i++) { x = r() * GW; y = 90 + r() * 150; g.fillStyle = rad(g, x, y, 8, [0, 'rgba(255,255,190,0.95)', 0.35, 'rgba(230,255,130,0.6)', 1, 'rgba(230,255,130,0)']); g.fillRect(x - 8, y - 8, 16, 16); }
    },
    city: function (g) {
      var r = rng(77), i, x, w, h, cx, cy, k;
      function blocks(n, y0, hmin, hmax, col, lit, seed) {
        var q = rng(seed), step = GW / n, px;
        for (var b = 0; b < n; b++) {
          px = b * step + q() * 6; w = step * (0.72 + 0.24 * q()); h = hmin + (hmax - hmin) * q();
          g.fillStyle = col; g.fillRect(px, y0 - h, w, h + 90);
          if (q() > 0.6) { g.fillRect(px + w * 0.4, y0 - h - 14, 3, 14); if (lit) dot(g, px + w * 0.4 + 1.5, y0 - h - 15, 2.4, '#ff6b7d'); }
          if (!lit) continue;
          for (var yy = y0 - h + 9; yy < y0 + 30; yy += 11) for (var xx = px + 6; xx < px + w - 8; xx += 10) { if (q() > 0.52) { g.fillStyle = q() > 0.25 ? '#ffe08a' : '#9fe8ff'; g.fillRect(xx, yy, 5, 6); } }
        }
      }
      g.fillStyle = lin(g, 0, 60, 0, GH, [0, 'rgba(255,170,120,0)', 1, 'rgba(255,170,120,0.35)']); g.fillRect(0, 60, GW, GH - 60);
      blocks(26, 150, 30, 96, '#3a3f8c', false, 5);
      blocks(20, 178, 24, 112, '#282c70', true, 9);
      // 観覧車
      cx = 640; cy = 112;
      g.strokeStyle = '#20255f'; g.lineWidth = 7; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - 34, 206); g.moveTo(cx, cy); g.lineTo(cx + 34, 206); g.stroke();
      g.strokeStyle = '#ff9ad0'; g.lineWidth = 4; ell(g, cx, cy, 62, 62); g.stroke(); g.strokeStyle = 'rgba(255,220,240,0.55)'; g.lineWidth = 1.6; for (k = 0; k < 12; k++) { g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(k * TAU / 12) * 62, cy + Math.sin(k * TAU / 12) * 62); g.stroke(); }
      for (k = 0; k < 12; k++) { x = cx + Math.cos(k * TAU / 12) * 62; h = cy + Math.sin(k * TAU / 12) * 62; dot(g, x, h, 7.5, ['#ffe066', '#7fe3ff', '#ff8fb8', '#a8ff9e'][k % 4]); dot(g, x - 2, h - 2, 2.4, '#ffffff'); }
      blocks(15, 216, 14, 60, '#191c52', true, 13);
      // 電車
      g.fillStyle = '#0f1238'; g.fillRect(0, 214, GW, 60); g.fillStyle = '#343a86'; g.fillRect(0, 212, GW, 5);
      for (i = 0; i < 4; i++) { box(g, 120 + i * 70, 194, 66, 19, 5, '#f3f6ff'); for (k = 0; k < 4; k++) box(g, 127 + i * 70 + k * 14.5, 198, 10, 7, 2, '#ffe08a'); g.fillStyle = '#ff6b7d'; g.fillRect(120 + i * 70, 207, 66, 3); }
      for (i = 0; i < 34; i++) { x = i * 27 + 8; dot(g, x, 232 + (i % 2) * 12, 2.4, i % 3 ? '#ffe9a8' : '#ff8f8f'); }
    },
    port: function (g) {
      var i, x, k;
      // 地球のふち（青い弧と うすい大気）の上に、宇宙の港
      g.fillStyle = lin(g, 0, 76, 0, 150, [0, 'rgba(120,210,255,0)', 1, 'rgba(120,210,255,0.55)']); g.fillRect(0, 76, GW, 80);
      g.fillStyle = lin(g, 0, 150, 0, GH, [0, '#58c0ff', 0.25, '#2a7ade', 1, '#123a92']); g.fillRect(0, 148, GW, GH);
      var r = rng(3); for (i = 0; i < 12; i++) { x = r() * GW; el(g, x, 172 + r() * 70, 34 + r() * 60, 7 + r() * 9, i % 3 ? 'rgba(255,255,255,0.75)' : 'rgba(110,210,130,0.9)'); }
      function pod(px, s) {
        g.save(); g.translate(px, 128); g.scale(s, s);
        box(g, -70, 0, 140, 16, 6, '#8d97c8'); box(g, -58, -4, 116, 8, 4, '#dfe6ff'); g.fillStyle = '#5a649c'; g.fillRect(-46, 16, 8, 30); g.fillRect(38, 16, 8, 30);
        g.fillStyle = lin(g, 0, -58, 0, 0, [0, 'rgba(190,240,255,0.85)', 1, 'rgba(110,190,255,0.5)']); g.beginPath(); g.arc(-22, -4, 36, Math.PI, TAU); g.fill(); g.strokeStyle = '#eef6ff'; g.lineWidth = 3; g.beginPath(); g.arc(-22, -4, 36, Math.PI, TAU); g.stroke();
        el(g, -28, -10, 9, 8, '#58c878'); el(g, -13, -9, 7, 7, '#7fe39a'); box(g, 26, -44, 14, 40, 4, '#c3cdf5'); g.strokeStyle = '#eef6ff'; g.beginPath(); g.arc(33, -52, 13, Math.PI * 0.9, Math.PI * 1.9); g.stroke(); dot(g, 33, -56, 3.4, '#ff6b7d');
        for (k = 0; k < 6; k++) dot(g, -46 + k * 19, 8, 3, k % 2 ? '#ffe066' : '#7fffd0'); g.restore();
      }
      pod(210, 1.15); pod(560, 0.95); pod(810, 0.75);
      g.strokeStyle = '#aab4e6'; g.lineWidth = 6; g.beginPath(); g.moveTo(290, 138); g.lineTo(494, 138); g.moveTo(624, 138); g.lineTo(758, 138); g.stroke();
    },
  };

  // ---------------------------------------------------------------- 空におく大きなもの・ゴールの星
  function ballOf(g, c, R, cols, paint) { g.save(); ell(g, c, c, R, R); g.fillStyle = rad(g, c - R * 0.35, c - R * 0.4, R * 1.55, cols); g.fill(); g.clip(); if (paint) paint(g); g.restore(); }
  function band(g, c, R, y, h, col) { el(g, c, c + y * R, R * 1.3, h * R, col); }
  function ringOf(g, c, R, front, cols) { g.save(); g.translate(c, c); g.rotate(-0.35); cols.forEach(function (q) { g.beginPath(); g.ellipse(0, 0, R * q[0], R * q[0] * 0.27, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); g.lineWidth = R * q[1]; g.strokeStyle = q[2]; g.stroke(); }); g.restore(); }
  var BIG = {
    donut: [180, 180, function (g) {
      el(g, 90, 94, 80, 76, '#d98f4e'); el(g, 90, 88, 78, 73, '#ff8fbd'); g.fillStyle = '#ffb3d3'; g.beginPath(); g.ellipse(66, 56, 38, 18, -0.6, 0, TAU); g.fill();
      var r = rng(4), i, a, q; for (i = 0; i < 26; i++) { a = r() * TAU; q = 40 + r() * 28; g.save(); g.translate(90 + Math.cos(a) * q, 88 + Math.sin(a) * q); g.rotate(r() * 3); box(g, -6, -2, 12, 4, 2, ['#ffe066', '#7fe3ff', '#ffffff', '#a8ff9e'][i % 4]); g.restore(); }
      g.globalCompositeOperation = 'destination-out'; ell(g, 90, 92, 25, 23); g.fill(); g.globalCompositeOperation = 'source-over'; g.strokeStyle = '#c07a3e'; g.lineWidth = 5; ell(g, 90, 92, 27, 25); g.stroke();
    }],
    lolly: [110, 220, function (g) {
      g.strokeStyle = '#ffffff'; g.lineWidth = 9; g.beginPath(); g.moveTo(55, 100); g.lineTo(55, 214); g.stroke(); dot(g, 55, 55, 52, '#ffffff'); dot(g, 55, 55, 47, '#ff6b9a');
      g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.beginPath(); for (var k = 0; k <= 44; k++) g.lineTo(55 + Math.cos(k * 0.4) * k, 55 + Math.sin(k * 0.4) * k); g.stroke(); el(g, 38, 30, 14, 7, 'rgba(255,255,255,0.7)', -0.6);
    }],
    cakeisle: [260, 220, function (g) {
      el(g, 130, 176, 112, 30, '#a5602f'); g.fillStyle = '#a5602f'; poly(g, [[24, 172], [130, 218], [236, 172]]); g.fill(); el(g, 130, 168, 112, 24, '#8fdcb4');
      box(g, 62, 104, 136, 62, 8, '#fff1d6'); box(g, 62, 128, 136, 12, 2, '#ff9ab8'); el(g, 130, 104, 68, 15, '#ffffff'); for (var i = 0; i < 6; i++) { box(g, 64 + i * 23, 104, 17, 18 + (i % 3) * 8, 8, '#ffffff'); }
      box(g, 88, 56, 84, 46, 7, '#ffd3e2'); el(g, 130, 56, 42, 11, '#ffffff'); for (i = 0; i < 4; i++) { dot(g, 100 + i * 20, 48, 9, '#ff4d6a'); dot(g, 97 + i * 20, 45, 2.6, 'rgba(255,255,255,0.9)'); }
      box(g, 126, 14, 8, 30, 3, '#7fe3ff'); g.fillStyle = '#ffc63d'; g.beginPath(); g.moveTo(130, 0); g.quadraticCurveTo(139, 10, 130, 16); g.quadraticCurveTo(121, 10, 130, 0); g.fill();
    }],
    choco: [240, 240, function (g) {
      ringOf(g, 120, 78, false, [[1.5, 0.16, '#ffe1b8'], [1.3, 0.1, '#ff9ab8']]);
      ballOf(g, 120, 78, [0, '#c98147', 0.5, '#8a4f28', 1, '#4f2812'], function () { band(g, 120, 78, -0.75, 0.34, '#fff1d6'); [[70, 74, 13], [104, 84, 17], [150, 76, 14]].forEach(function (q) { el(g, q[0], q[1], q[2], q[2] * 1.3, '#fff1d6'); }); dot(g, 96, 140, 12, 'rgba(60,28,12,0.4)'); dot(g, 150, 126, 9, 'rgba(60,28,12,0.4)'); dot(g, 132, 164, 7, 'rgba(60,28,12,0.4)'); });
      ringOf(g, 120, 78, true, [[1.5, 0.16, '#ffe1b8'], [1.3, 0.1, '#ff9ab8']]); dot(g, 116, 36, 11, '#ff4d6a'); dot(g, 112, 32, 3, '#ffffff');
    }],
    pancake: [512, 512, function (g) {
      [[300, 62], [252, 66], [204, 70]].forEach(function (p, i) { el(g, 256, p[0] + 34, 178 - i * 4, p[1], '#a8612a'); el(g, 256, p[0] + 16, 178 - i * 4, p[1], '#e2a558'); el(g, 256, p[0], 178 - i * 4, p[1], i === 2 ? '#f7cf86' : '#eebc70'); });
      el(g, 256, 202, 140, 48, '#d98a3a'); el(g, 250, 197, 132, 42, '#f0ab52');
      [[120, 214, 24, 84], [388, 210, 26, 104], [300, 236, 22, 80]].forEach(function (q) { box(g, q[0], q[1], q[2], q[3], 12, '#c06a1e'); box(g, q[0] + 4, q[1] + 6, 6, q[3] - 20, 3, 'rgba(255,220,150,0.8)'); });
      g.save(); g.translate(258, 176); g.rotate(-0.12); box(g, -42, -26, 84, 44, 8, '#fff6c8'); box(g, -42, 4, 84, 16, 6, '#ffe48f'); g.restore(); [[180, 176], [340, 178], [330, 150]].forEach(function (q) { dot(g, q[0], q[1], 17, '#ff4d6a'); dot(g, q[0] - 5, q[1] - 6, 4.5, 'rgba(255,255,255,0.9)'); });
    }],
    crystal: [160, 160, function (g) {
      g.translate(80, 80); var i, k; g.strokeStyle = 'rgba(120,190,240,0.75)'; g.lineWidth = 12;
      function arms() { for (i = 0; i < 6; i++) { g.save(); g.rotate(i * TAU / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -70); for (k = 0; k < 3; k++) { g.moveTo(0, -24 - k * 16); g.lineTo(-15 + k * 3, -38 - k * 16); g.moveTo(0, -24 - k * 16); g.lineTo(15 - k * 3, -38 - k * 16); } g.stroke(); g.restore(); } }
      arms(); g.strokeStyle = '#ffffff'; g.lineWidth = 6; arms(); dot(g, 0, 0, 11, '#ffffff'); dot(g, 0, 0, 5, '#a8dcff');
    }],
    peaks: [520, 200, function (g) {
      [[120, 60, 170, '#a86fae', '#7f5a9e'], [390, 40, 190, '#b87ab0', '#8a60a4'], [250, 4, 210, '#e08fa8', '#9a68ac']].forEach(function (p) {
        g.fillStyle = lin(g, 0, p[1], 0, 200, [0, p[3], 1, p[4]]); poly(g, [[p[0] - p[2], 200], [p[0] - p[2] * 0.36, p[1] + 74], [p[0], p[1]], [p[0] + p[2] * 0.4, p[1] + 86], [p[0] + p[2], 200]]); g.fill();
        g.fillStyle = '#fff0ea'; poly(g, [[p[0], p[1]], [p[0] - p[2] * 0.3, p[1] + 62], [p[0] - p[2] * 0.14, p[1] + 52], [p[0] - p[2] * 0.04, p[1] + 74], [p[0] + p[2] * 0.08, p[1] + 54], [p[0] + p[2] * 0.2, p[1] + 70], [p[0] + p[2] * 0.33, p[1] + 71]]); g.fill();
        g.fillStyle = 'rgba(255,170,150,0.55)'; poly(g, [[p[0], p[1]], [p[0] + p[2] * 0.33, p[1] + 71], [p[0] + p[2] * 0.2, p[1] + 70], [p[0] + p[2] * 0.08, p[1] + 54]]); g.fill();
      });
      g.globalCompositeOperation = 'destination-in'; g.fillStyle = lin(g, 0, 0, 0, 200, [0, 'rgba(0,0,0,1)', 0.6, 'rgba(0,0,0,1)', 1, 'rgba(0,0,0,0)']); g.fillRect(0, 0, 520, 200);
    }],
    iceplanet: [220, 220, function (g) { ballOf(g, 110, 84, [0, '#ffffff', 0.45, '#a9e3fb', 1, '#3f7fc8'], function () { band(g, 110, 84, -0.3, 0.1, 'rgba(255,255,255,0.65)'); band(g, 110, 84, 0.25, 0.14, 'rgba(255,255,255,0.45)'); g.strokeStyle = 'rgba(60,120,200,0.5)'; g.lineWidth = 3; g.beginPath(); g.moveTo(70, 60); g.lineTo(96, 88); g.lineTo(88, 120); g.moveTo(96, 88); g.lineTo(140, 96); g.lineTo(162, 132); g.stroke(); }); g.strokeStyle = 'rgba(214,244,255,0.8)'; g.lineWidth = 3; ell(g, 110, 110, 84, 84); g.stroke(); }],
    crescent: [200, 200, function (g) { g.fillStyle = rad(g, 100, 100, 100, [0, 'rgba(255,246,200,0.5)', 1, 'rgba(255,246,200,0)']); g.fillRect(0, 0, 200, 200); g.save(); ell(g, 100, 100, 66, 66); g.fillStyle = '#ffeeb0'; g.fill(); g.globalCompositeOperation = 'destination-out'; ell(g, 130, 84, 58, 58); g.fill(); g.restore(); }],
    station: [260, 160, function (g) {
      g.translate(130, 80); g.rotate(-0.14); [-1, 1].forEach(function (d) { var i; for (i = 0; i < 2; i++) { box(g, d * (52 + i * 36) - 16, -46, 32, 92, 3, '#2f62c8'); g.strokeStyle = 'rgba(170,210,255,0.8)'; g.lineWidth = 2; for (var k = 0; k < 5; k++) { g.beginPath(); g.moveTo(d * (52 + i * 36) - 16, -30 + k * 17); g.lineTo(d * (52 + i * 36) + 16, -30 + k * 17); g.stroke(); } } });
      box(g, -112, -4, 224, 8, 4, '#c3cdf5'); box(g, -34, -20, 68, 40, 14, '#eef3ff'); box(g, -34, 4, 68, 16, 8, '#c3cdf5'); box(g, -13, -50, 26, 34, 10, '#dfe6ff'); [-20, 0, 20].forEach(function (x) { dot(g, x, -4, 5.5, '#ffe28a'); }); dot(g, 0, -54, 4, '#ff6b7d');
    }],
    jupiter: [300, 300, function (g) { ballOf(g, 150, 132, [0, '#ffe9c4', 0.5, '#f3cf9e', 1, '#a8703f'], function () { [[-0.72, 0.08, '#c98f5c'], [-0.42, 0.13, '#b8744a'], [-0.12, 0.07, '#fff3dc'], [0.14, 0.14, '#c07a4c'], [0.46, 0.08, '#e6b27a'], [0.7, 0.1, '#a8683e']].forEach(function (b) { band(g, 150, 132, b[0], b[1], b[2]); }); el(g, 196, 172, 28, 16, '#d8563c'); el(g, 196, 170, 18, 9, '#f08a64'); }); }],
    saturn: [320, 320, function (g) { var c = [[1.62, 0.13, 'rgba(222,190,140,0.95)'], [1.42, 0.15, 'rgba(255,232,186,0.95)'], [1.2, 0.08, 'rgba(190,150,100,0.9)']]; ringOf(g, 160, 92, false, c); ballOf(g, 160, 92, [0, '#fff3d0', 0.5, '#f0cf90', 1, '#b07f44'], function () { band(g, 160, 92, -0.45, 0.1, 'rgba(200,150,84,0.6)'); band(g, 160, 92, 0.1, 0.12, 'rgba(200,150,84,0.5)'); band(g, 160, 92, 0.55, 0.1, 'rgba(170,120,64,0.5)'); }); ringOf(g, 160, 92, true, c); }],
    blue: [300, 300, function (g) { g.fillStyle = rad(g, 150, 150, 150, [0, 'rgba(120,190,255,0.6)', 0.7, 'rgba(120,190,255,0.35)', 1, 'rgba(120,190,255,0)']); g.fillRect(0, 0, 300, 300); ballOf(g, 150, 108, [0, '#c9f4ff', 0.4, '#4fa8ff', 1, '#1a3cae'], function () { band(g, 150, 108, -0.36, 0.06, 'rgba(255,255,255,0.7)'); band(g, 150, 108, 0.05, 0.09, 'rgba(255,255,255,0.35)'); band(g, 150, 108, 0.5, 0.05, 'rgba(255,255,255,0.6)'); el(g, 118, 176, 22, 10, 'rgba(20,50,150,0.5)'); }); }],
    galaxyBig: [420, 420, function (g) {
      var r = rng(9), i, a, q, x, y; g.translate(210, 210); g.scale(1, 0.62); g.rotate(0.3);
      g.fillStyle = rad(g, 0, 0, 200, [0, 'rgba(255,250,220,1)', 0.12, 'rgba(255,226,170,0.9)', 0.3, 'rgba(210,150,255,0.45)', 1, 'rgba(90,110,255,0)']); g.fillRect(-210, -210, 420, 420);
      for (i = 0; i < 620; i++) { a = r() * 9; q = 14 + a * 20 + (r() - 0.5) * 22; x = Math.cos(a + (i % 2) * Math.PI) * q; y = Math.sin(a + (i % 2) * Math.PI) * q; g.fillStyle = ['rgba(255,255,255,0.95)', 'rgba(255,190,230,0.9)', 'rgba(170,210,255,0.95)'][i % 3]; ell(g, x, y, 0.8 + r() * 2.1, 0.8 + r() * 2.1); g.fill(); }
    }],
  };

  // ---------------------------------------------------------------- 足場・柱・よけるもの（いつも作っておく。小さい）
  function plats(s) {
    s.platCandy = mk(150, 74, function (g) {            // マカロン
      outlined(g, [{ fill: '#ff9cc4', path: function (g) { rrect(g, 9, 12, 132, 28, 14); } }, { fill: '#fff3dc', path: function (g) { rrect(g, 14, 33, 122, 13, 6); } }, { fill: '#ff86b6', path: function (g) { rrect(g, 9, 42, 132, 24, 12); } }], 2.8);
      el(g, 52, 20, 26, 5, 'rgba(255,255,255,0.75)'); var i; for (i = 0; i < 9; i++) { dot(g, 18 + i * 14.3, 32, 4.4, '#ffbfd9'); dot(g, 18 + i * 14.3, 47, 4.4, '#ffa6cb'); }
    });
    s.platRing = mk(160, 74, function (g) {             // うきわ
      outlined(g, [{ fill: '#ffffff', path: function (g) { ell(g, 80, 38, 70, 27); } }], 3);
      g.save(); ell(g, 80, 38, 70, 27); g.clip(); var i; for (i = 0; i < 8; i += 2) { g.fillStyle = i % 4 ? '#ff6b7d' : '#3fa9f5'; g.beginPath(); g.moveTo(80, 34); g.arc(80, 34, 120, i * TAU / 8 + 0.2, (i + 1) * TAU / 8 + 0.2); g.closePath(); g.fill(); } g.fillStyle = 'rgba(20,60,140,0.22)'; ell(g, 80, 52, 72, 22); g.fill(); g.restore();
      el(g, 80, 30, 34, 10, '#1f86cc'); el(g, 80, 33, 30, 7, '#7fdcf5'); el(g, 42, 24, 16, 4.5, 'rgba(255,255,255,0.85)', -0.3);
    });
    s.platLeaf = mk(170, 70, function (g) {             // 大きな葉っぱ
      outlined(g, [{ fill: '#63c574', path: function (g) { g.beginPath(); g.moveTo(8, 34); g.quadraticCurveTo(46, 2, 104, 10); g.quadraticCurveTo(142, 16, 162, 40); g.quadraticCurveTo(120, 62, 74, 58); g.quadraticCurveTo(30, 56, 8, 34); g.closePath(); } }], 2.8);
      g.strokeStyle = '#2f8a58'; g.lineWidth = 3; g.beginPath(); g.moveTo(12, 35); g.quadraticCurveTo(80, 26, 156, 40); g.stroke(); g.lineWidth = 1.8; [46, 74, 102, 128].forEach(function (x) { g.beginPath(); g.moveTo(x, 31 + (x - 46) * 0.06); g.lineTo(x + 14, 17); g.moveTo(x, 33 + (x - 46) * 0.06); g.lineTo(x + 10, 49); g.stroke(); });
      el(g, 66, 19, 24, 4, 'rgba(255,255,255,0.45)', -0.14); dot(g, 122, 24, 4.6, 'rgba(220,250,255,0.95)');
    });
    s.platSnow = mk(180, 78, function (g) {             // 雪のつもった氷
      outlined(g, [{ fill: '#8fd0f5', path: function (g) { g.beginPath(); g.moveTo(16, 32); g.lineTo(164, 32); g.lineTo(150, 50); g.lineTo(136, 46); g.lineTo(122, 68); g.lineTo(106, 50); g.lineTo(88, 74); g.lineTo(70, 50); g.lineTo(52, 62); g.lineTo(38, 46); g.closePath(); } }, { fill: '#ffffff', path: function (g) { g.beginPath(); g.moveTo(8, 34); g.quadraticCurveTo(10, 14, 38, 16); g.quadraticCurveTo(60, 2, 90, 10); g.quadraticCurveTo(122, 2, 142, 16); g.quadraticCurveTo(172, 14, 172, 34); g.quadraticCurveTo(150, 44, 128, 36); g.quadraticCurveTo(104, 46, 84, 37); g.quadraticCurveTo(60, 47, 42, 37); g.quadraticCurveTo(20, 44, 8, 34); g.closePath(); } }], 2.8);
      g.fillStyle = 'rgba(255,255,255,0.6)'; poly(g, [[62, 46], [70, 48], [58, 58]]); g.fill(); poly(g, [[112, 48], [120, 50], [120, 62]]); g.fill(); el(g, 58, 18, 22, 4, 'rgba(200,226,250,0.8)');
    });
    s.platRock = mk(160, 78, function (g) {             // いん石
      outlined(g, [{ fill: '#8c86b4', path: function (g) { g.beginPath(); g.moveTo(12, 28); g.lineTo(40, 13); g.lineTo(88, 9); g.lineTo(132, 15); g.lineTo(150, 32); g.lineTo(128, 56); g.lineTo(84, 70); g.lineTo(42, 58); g.closePath(); } }], 3);
      g.fillStyle = '#b8b2dc'; poly(g, [[16, 27], [42, 15], [88, 11], [130, 17], [144, 30], [84, 35], [40, 34]]); g.fill(); [[56, 23, 10, 4], [104, 21, 13, 5], [80, 50, 8, 6], [118, 44, 7, 5]].forEach(function (q) { el(g, q[0], q[1], q[2], q[3], 'rgba(70,62,120,0.5)'); });
    });
    // よこの柱：110×240 で たてに つながる。のぼった量が、いちばんよく分かる目じるし
    s.pilcane = mk(110, 240, function (g) { box(g, 30, 0, 50, 240, 0, '#ffffff'); g.save(); g.beginPath(); g.rect(30, 0, 50, 240); g.clip(); g.fillStyle = '#ff5d84'; for (var i = -1; i < 4; i++) { poly(g, [[30, i * 80 + 44], [80, i * 80], [80, i * 80 + 38], [30, i * 80 + 82]]); g.fill(); } g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(37, 0, 7, 240); g.fillStyle = 'rgba(120,20,70,0.16)'; g.fillRect(66, 0, 14, 240); g.restore(); g.fillStyle = INK; g.fillRect(27, 0, 3, 240); g.fillRect(80, 0, 3, 240); });
    s.pilcliff = mk(110, 240, function (g) { g.fillStyle = '#9cc4ea'; poly(g, [[0, 0], [74, 0], [92, 36], [68, 74], [98, 118], [72, 160], [86, 204], [74, 240], [0, 240]]); g.fill(); g.fillStyle = '#ffffff'; [[52, 0, 50, 13], [50, 74, 52, 14], [54, 158, 46, 13]].forEach(function (q) { rrect(g, q[0], q[1], q[2], q[3], 6); g.fill(); }); g.fillStyle = 'rgba(90,140,210,0.4)'; poly(g, [[0, 30], [36, 60], [20, 118], [44, 176], [0, 210]]); g.fill(); g.fillStyle = 'rgba(255,255,255,0.45)'; poly(g, [[74, 20], [84, 38], [66, 66]]); g.fill(); poly(g, [[84, 100], [90, 118], [70, 148]]); g.fill(); });
    s.piltree = mk(110, 240, function (g) {
      g.fillStyle = lin(g, 0, 0, 90, 0, [0, '#6a4426', 0.6, '#8f6238', 1, '#5a3a20']); g.fillRect(0, 0, 78, 240); g.strokeStyle = 'rgba(50,28,12,0.4)'; g.lineWidth = 4; [[14, 0], [34, 120], [56, 40]].forEach(function (q) { g.beginPath(); g.moveTo(q[0], q[1]); g.quadraticCurveTo(q[0] + 9, q[1] + 40, q[0] - 2, q[1] + 92); g.stroke(); });
      g.fillStyle = '#7a5230'; poly(g, [[70, 60], [94, 44], [98, 52], [74, 82]]); g.fill(); [[88, 34, 17], [76, 26, 14], [95, 46, 13]].forEach(function (q, i) { dot(g, q[0], q[1], q[2], i % 2 ? '#58b870' : '#6fcf80'); }); g.fillStyle = '#5a3a20'; ell(g, 40, 176, 17, 21); g.fill(); g.fillStyle = '#ffe28a'; ell(g, 40, 178, 12, 16); g.fill(); g.fillStyle = 'rgba(255,240,170,0.35)'; ell(g, 40, 178, 30, 34); g.fill();
    });
    s.piltower = mk(110, 240, function (g) { g.fillStyle = lin(g, 0, 0, 90, 0, [0, '#1c2160', 0.8, '#30388c', 1, '#1c2160']); g.fillRect(0, 0, 88, 240); g.fillStyle = '#4a54b4'; g.fillRect(84, 0, 5, 240); var r = rng(31), x, y; for (y = 10; y < 236; y += 24) for (x = 9; x < 76; x += 17) { g.fillStyle = r() > 0.34 ? (r() > 0.3 ? '#ffe08a' : '#9fe8ff') : 'rgba(255,255,255,0.1)'; g.fillRect(x, y, 10, 14); } });
    s.pilcable = mk(110, 240, function (g) { [18, 62].forEach(function (x) { box(g, x, 0, 9, 240, 0, '#aab4e6'); g.fillStyle = '#eef3ff'; g.fillRect(x + 1.5, 0, 3, 240); }); g.strokeStyle = '#7c86c0'; g.lineWidth = 4; for (var i = 0; i < 3; i++) { g.beginPath(); g.moveTo(25, i * 80); g.lineTo(64, i * 80 + 40); g.lineTo(25, i * 80 + 80); g.stroke(); } dot(g, 45, 40, 6, '#ffe066'); dot(g, 45, 120, 6, '#7fffd0'); dot(g, 45, 200, 6, '#ff8fa8'); });
    // よけるもの
    s.hzthunder = mk(150, 120, function (g) {
      outlined(g, [{ fill: '#ffd23e', path: function (g) { poly(g, [[70, 62], [52, 96], [70, 92], [58, 118], [96, 82], [78, 84], [92, 62]]); } }], 2.6);
      outlined(g, [{ fill: '#6c72b4', path: function (g) { H.puffs(g, 150, 100, [[0.2, 0.5, 0.17], [0.4, 0.36, 0.22], [0.62, 0.36, 0.23], [0.82, 0.52, 0.16], [0.5, 0.56, 0.2]], 0, 0); } }], 2.8);
      el(g, 62, 26, 18, 8, 'rgba(255,255,255,0.35)', -0.3); g.strokeStyle = INK; g.lineWidth = 3.4; g.beginPath(); g.moveTo(54, 42); g.lineTo(66, 47); g.moveTo(98, 42); g.lineTo(86, 47); g.stroke(); dot(g, 63, 53, 3.6, INK); dot(g, 89, 53, 3.6, INK); g.beginPath(); g.arc(76, 66, 6, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    });
    function roller(c0, c1, paint) { return mk(104, 104, function (g) { outlined(g, [{ fill: c1, path: function (g) { ell(g, 52, 52, 43, 43); } }], 3); g.save(); ell(g, 52, 52, 43, 43); g.clip(); g.fillStyle = rad(g, 38, 34, 62, [0, c0, 1, c1]); g.fillRect(0, 0, 104, 104); paint(g); g.restore(); el(g, 38, 27, 13, 6, 'rgba(255,255,255,0.75)', -0.6); }); }
    s.hzsnowball = roller('#ffffff', '#b9d9f6', function (g) { g.strokeStyle = 'rgba(120,170,226,0.6)'; g.lineWidth = 4; g.beginPath(); g.arc(56, 60, 24, 0.4, 2.2); g.stroke(); g.beginPath(); g.arc(44, 40, 14, 3.4, 5); g.stroke(); });
    s.hzcandyball = roller('#ffffff', '#ff7fb0', function (g) { g.strokeStyle = '#ffffff'; g.lineWidth = 9; for (var i = 0; i < 4; i++) { g.beginPath(); g.arc(52 + Math.cos(i * 1.57) * 46, 52 + Math.sin(i * 1.57) * 46, 34, i * 1.57 + 2, i * 1.57 + 4.4); g.stroke(); } });
    s.hzacorn = mk(90, 110, function (g) { outlined(g, [{ fill: '#d9954a', path: function (g) { g.beginPath(); g.moveTo(14, 44); g.quadraticCurveTo(14, 92, 45, 102); g.quadraticCurveTo(76, 92, 76, 44); g.closePath(); } }, { fill: '#8a5a34', path: function (g) { ell(g, 45, 36, 38, 21); } }, { fill: '#6a4426', path: function (g) { rrect(g, 40, 4, 10, 18, 4); } }], 2.8); el(g, 32, 66, 7, 15, 'rgba(255,240,200,0.6)', 0.2); g.strokeStyle = 'rgba(60,34,14,0.4)'; g.lineWidth = 2; for (var i = 0; i < 4; i++) { g.beginPath(); g.arc(18 + i * 18, 34, 9, 0.2, 2.9); g.stroke(); } });
    s.hzmeteorite = mk(120, 110, function (g) { outlined(g, [{ fill: '#8a6f8c', path: function (g) { poly(g, [[16, 52], [30, 20], [66, 10], [100, 26], [108, 62], [84, 94], [44, 98], [22, 80]]); } }], 3); g.fillStyle = '#b298b2'; poly(g, [[20, 50], [32, 23], [66, 14], [90, 26], [62, 38], [34, 56]]); g.fill(); [[52, 34, 9, 6], [82, 56, 11, 9], [46, 72, 8, 6], [70, 82, 6, 4]].forEach(function (q) { el(g, q[0], q[1], q[2], q[3], 'rgba(70,46,80,0.55)'); }); });
    s.leafRed = mk(26, 26, function (g) { g.translate(13, 14); for (var i = 0; i < 5; i++) { g.save(); g.rotate(-1.25 + i * 0.62); g.fillStyle = i % 2 ? '#ff7a3e' : '#e8502e'; g.beginPath(); g.moveTo(0, 4); g.quadraticCurveTo(-5, -5, 0, -13); g.quadraticCurveTo(5, -5, 0, 4); g.fill(); g.restore(); } g.strokeStyle = '#a83a1e'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, 2); g.lineTo(0, 11); g.stroke(); });
    s.leafGreen = mk(24, 24, function (g) { g.fillStyle = '#5cc06c'; g.beginPath(); g.moveTo(3, 20); g.quadraticCurveTo(2, 4, 21, 3); g.quadraticCurveTo(21, 20, 3, 20); g.fill(); g.strokeStyle = '#2f8a58'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(3, 20); g.lineTo(17, 7); g.stroke(); });
    s.firefly = mk(30, 30, function (g) { g.fillStyle = rad(g, 15, 15, 15, [0, 'rgba(255,255,220,1)', 0.25, 'rgba(236,255,130,0.85)', 1, 'rgba(200,255,90,0)']); g.fillRect(0, 0, 30, 30); });
    s.konpei = ['#ff8fc0', '#ffe27a', '#8fe8ff', '#b6ffa8'].map(function (c) { return mk(30, 30, function (g) { starPath(g, 15, 15, 13, 9, 9); g.fillStyle = c; g.fill(); dot(g, 11, 10, 3.4, 'rgba(255,255,255,0.85)'); }); });
  }

  // ---------------------------------------------------------------- 道で会える なかま
  function eyes(g, x, y, d, r) { dot(g, x, y, r || 3.4, INK); dot(g, x + d, y, r || 3.4, INK); dot(g, x - 1, y - 1.2, (r || 3.4) * 0.36, '#ffffff'); dot(g, x + d - 1, y - 1.2, (r || 3.4) * 0.36, '#ffffff'); }
  function cheeks(g, x, y, d) { el(g, x, y, 4.6, 2.8, 'rgba(255,120,150,0.55)'); el(g, x + d, y, 4.6, 2.8, 'rgba(255,120,150,0.55)'); }
  function P(fill, path) { return { fill: fill, path: path }; }
  function E(x, y, rx, ry, rot) { return function (g) { ell(g, x, y, rx, ry, rot); }; }
  var ZOO = {
    ice: function (g) {      // アイスの ききゅう
      outlined(g, [P('#f2b56b', function (g) { poly(g, [[36, 62], [60, 62], [48, 90]]); }), P('#ff9cc4', E(35, 42, 18, 17)), P('#fff3dc', E(61, 42, 18, 17)), P('#a8e6c8', E(48, 24, 18, 17))], 2.6);
      g.strokeStyle = '#c98147'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(41, 64); g.lineTo(52, 82); g.moveTo(55, 64); g.lineTo(44, 80); g.stroke(); dot(g, 48, 6, 5.5, '#ff4d6a'); eyes(g, 42, 27, 12, 2.8); cheeks(g, 38, 33, 20); el(g, 28, 34, 5, 3, 'rgba(255,255,255,0.7)');
    },
    gumi: function (g) {     // グミの くま
      outlined(g, [P('#ff7d94', E(30, 20, 10, 10)), P('#ff7d94', E(66, 20, 10, 10)), P('#ff7d94', E(48, 34, 25, 22)), P('#ff7d94', E(48, 68, 22, 20)), P('#ff7d94', E(23, 58, 9, 9)), P('#ff7d94', E(73, 58, 9, 9)), P('#ff7d94', E(34, 86, 10, 7)), P('#ff7d94', E(62, 86, 10, 7))], 2.6);
      el(g, 48, 68, 13, 12, 'rgba(255,220,228,0.75)'); el(g, 48, 41, 9, 7, 'rgba(255,230,236,0.95)'); eyes(g, 39, 32, 18); el(g, 48, 38, 3.4, 2.4, INK); el(g, 36, 20, 7, 4, 'rgba(255,255,255,0.65)', -0.5);
    },
    konpei: function (g) {   // こんぺいとうの 王さま
      g.fillStyle = rad(g, 48, 52, 46, [0, 'rgba(255,240,170,0.9)', 1, 'rgba(255,240,170,0)']); g.fillRect(0, 0, 96, 96);
      starPath(g, 48, 56, 36, 25, 11); g.lineJoin = 'round'; g.lineWidth = 5.2; g.strokeStyle = INK; g.stroke(); g.fillStyle = lin(g, 0, 20, 0, 92, [0, '#ffc2de', 1, '#ff83ba']); g.fill();
      outlined(g, [P('#ffd23e', function (g) { poly(g, [[30, 28], [28, 6], [39, 16], [48, 3], [57, 16], [68, 6], [66, 28]]); })], 2.6); dot(g, 48, 20, 3.4, '#ff4d6a'); dot(g, 36, 22, 2.4, '#5bb8ff'); dot(g, 60, 22, 2.4, '#5bb8ff');
      el(g, 34, 42, 7, 4, 'rgba(255,255,255,0.75)', -0.5); eyes(g, 40, 54, 16); cheeks(g, 32, 62, 32); g.strokeStyle = INK; g.lineWidth = 2.2; g.beginPath(); g.arc(48, 60, 4, 0.3, 2.84); g.stroke();
    },
    firststar: function (g) { // もみじの ほし
      g.fillStyle = rad(g, 48, 48, 46, [0, 'rgba(255,224,150,0.95)', 1, 'rgba(255,200,120,0)']); g.fillRect(0, 0, 96, 96);
      starPath(g, 48, 52, 34, 18, 5); g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = INK; g.stroke(); g.lineWidth = 7; g.strokeStyle = '#ff9a3c'; g.stroke(); g.fillStyle = lin(g, 0, 16, 0, 88, [0, '#ffd27a', 1, '#ff7a2e']); g.fill();
      [[26, 20, -0.5], [72, 78, 0.7]].forEach(function (q) { g.save(); g.translate(q[0], q[1]); g.rotate(q[2]); g.scale(1.25, 1.25); g.drawImage(Art.spr.leafRed, -13, -13, 26, 26); g.restore(); });
      eyes(g, 41, 50, 14); cheeks(g, 34, 57, 28); g.strokeStyle = INK; g.lineWidth = 2.2; g.beginPath(); g.arc(48, 55, 4, 0.3, 2.84); g.stroke();
    },
    meteor: function (g) {    // ねがいぼし：たんざくを もった ながれ星
      g.save(); g.translate(40, 58); g.rotate(0.85); g.fillStyle = lin(g, 0, 0, 0, -78, [0, 'rgba(255,255,255,0.95)', 0.5, 'rgba(255,214,240,0.6)', 1, 'rgba(190,220,255,0)']); g.beginPath(); g.moveTo(-15, 0); g.lineTo(0, -84); g.lineTo(15, 0); g.closePath(); g.fill(); g.restore();
      starPath(g, 38, 60, 24, 12.5, 5); g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = INK; g.stroke(); g.lineWidth = 5; g.strokeStyle = '#ffd23e'; g.stroke(); g.fillStyle = '#ffe680'; g.fill();
      eyes(g, 32, 59, 11, 2.8); cheeks(g, 27, 65, 21); g.strokeStyle = INK; g.lineWidth = 1.8; g.beginPath(); g.arc(37.5, 63, 3, 0.3, 2.84); g.stroke();
      g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.moveTo(58, 66); g.lineTo(70, 62); g.stroke(); outlined(g, [P('#ff8fc0', function (g) { poly(g, [[66, 60], [78, 60], [78, 90], [66, 90]]); })], 2.2); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(72, 66); g.lineTo(72, 84); g.stroke();
    },
    purin: function (g) {     // プリンの 王さま
      el(g, 48, 86, 40, 7, 'rgba(255,255,255,0.85)');
      outlined(g, [P('#ffd76a', function (g) { g.beginPath(); g.moveTo(26, 36); g.lineTo(70, 36); g.quadraticCurveTo(76, 62, 80, 80); g.quadraticCurveTo(48, 92, 16, 80); g.quadraticCurveTo(20, 62, 26, 36); g.closePath(); }), P('#a8562a', function (g) { g.beginPath(); g.moveTo(24, 40); g.quadraticCurveTo(26, 27, 48, 26); g.quadraticCurveTo(70, 27, 72, 40); g.quadraticCurveTo(70, 52, 64, 46); g.quadraticCurveTo(58, 40, 54, 48); g.quadraticCurveTo(48, 56, 42, 46); g.quadraticCurveTo(36, 40, 32, 48); g.quadraticCurveTo(25, 52, 24, 40); g.closePath(); })], 2.6);
      outlined(g, [P('#ffe066', function (g) { poly(g, [[36, 26], [34, 8], [42, 16], [48, 5], [54, 16], [62, 8], [60, 26]]); })], 2.2); dot(g, 48, 19, 3, '#ff4d6a');
      el(g, 38, 31, 7, 2.6, 'rgba(255,255,255,0.5)', -0.2); eyes(g, 39, 62, 18); cheeks(g, 32, 70, 32); g.strokeStyle = INK; g.lineWidth = 2.2; g.beginPath(); g.arc(48, 68, 4, 0.3, 2.84); g.stroke();
    },
    kurage: function (g) {    // 光る くらげ
      g.fillStyle = rad(g, 48, 40, 46, [0, 'rgba(160,240,255,0.7)', 1, 'rgba(160,240,255,0)']); g.fillRect(0, 0, 96, 96); g.lineCap = 'round';
      [[28, '#ff9fd0'], [41, '#9fe8ff'], [55, '#ff9fd0'], [68, '#9fe8ff']].forEach(function (q, i) { function t(g) { g.beginPath(); g.moveTo(q[0], 48); g.bezierCurveTo(q[0] - 8, 62, q[0] + 9, 72, q[0] - (i % 2 ? 2 : -2), 90); g.stroke(); } g.strokeStyle = INK; g.lineWidth = 8.4; t(g); g.strokeStyle = q[1]; g.lineWidth = 4.4; t(g); });
      outlined(g, [P('#d6c4ff', function (g) { g.beginPath(); g.moveTo(14, 50); g.quadraticCurveTo(12, 8, 48, 8); g.quadraticCurveTo(84, 8, 82, 50); g.quadraticCurveTo(76, 58, 70, 50); g.quadraticCurveTo(64, 58, 59, 50); g.quadraticCurveTo(53, 58, 48, 50); g.quadraticCurveTo(43, 58, 37, 50); g.quadraticCurveTo(32, 58, 26, 50); g.quadraticCurveTo(20, 58, 14, 50); g.closePath(); })], 2.6);
      el(g, 34, 20, 10, 5, 'rgba(255,255,255,0.7)', -0.5); dot(g, 62, 18, 3, 'rgba(255,255,255,0.6)'); eyes(g, 39, 34, 18); cheeks(g, 32, 41, 32); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(48, 39, 3.4, 0.3, 2.84); g.stroke();
    },
    kame: function (g) {      // 星の こうらの うみがめ
      outlined(g, [P('#7fd6a0', E(20, 38, 17, 8, 0.7)), P('#7fd6a0', E(26, 76, 13, 7, -0.6)), P('#7fd6a0', E(66, 80, 13, 7, 0.6)), P('#7fd6a0', E(60, 28, 9, 17, 0.6)), P('#7fd6a0', E(80, 46, 14, 13)), P('#2f8fd0', E(44, 56, 31, 25))], 2.6);
      el(g, 44, 56, 26, 20, '#3fb0ee'); starPath(g, 44, 56, 14, 7, 5); g.fillStyle = '#ffe680'; g.fill(); [[24, 48], [62, 44], [28, 70], [62, 68]].forEach(function (q) { dot(g, q[0], q[1], 3.4, 'rgba(255,255,255,0.6)'); });
      dot(g, 84, 43, 3.6, INK); dot(g, 83, 41.8, 1.3, '#ffffff'); cheeks(g, 82, 51, 0); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(89, 48, 3.4, 0.6, 2.2); g.stroke();
    },
    yukidaruma: function (g) {
      outlined(g, [P('#ffffff', E(48, 68, 27, 23)), P('#ffffff', E(48, 34, 21, 19))], 2.6);
      g.strokeStyle = INK; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(23, 62); g.lineTo(6, 48); g.moveTo(12, 53); g.lineTo(6, 58); g.moveTo(73, 62); g.lineTo(90, 46); g.moveTo(84, 51); g.lineTo(91, 56); g.stroke();
      outlined(g, [P('#ff5d6c', function (g) { rrect(g, 28, 47, 40, 9, 4.5); }), P('#ff5d6c', function (g) { rrect(g, 57, 52, 10, 19, 4); }), P('#3f6fd0', function (g) { rrect(g, 34, 5, 28, 15, 3); }), P('#3f6fd0', function (g) { rrect(g, 27, 17, 42, 6, 3); })], 2.4);
      el(g, 38, 80, 16, 5, 'rgba(170,200,240,0.5)'); dot(g, 48, 68, 2.8, INK); dot(g, 48, 78, 2.8, INK); eyes(g, 40, 32, 16, 3); cheeks(g, 34, 39, 28); g.fillStyle = '#ff9a3c'; poly(g, [[47, 36], [60, 40], [47, 41]]); g.fill();
    },
    fune: function (g) {      // 空とぶ ふね
      outlined(g, [P('#ffffff', function (g) { g.beginPath(); g.moveTo(47, 12); g.quadraticCurveTo(82, 20, 78, 54); g.lineTo(47, 56); g.closePath(); }), P('#ff8fa8', function (g) { g.beginPath(); g.moveTo(43, 18); g.quadraticCurveTo(18, 30, 18, 54); g.lineTo(43, 56); g.closePath(); }), P('#8a5a34', function (g) { rrect(g, 42.5, 6, 5, 56, 2); }), P('#b9743a', function (g) { g.beginPath(); g.moveTo(8, 58); g.lineTo(90, 58); g.quadraticCurveTo(84, 82, 66, 84); g.lineTo(28, 84); g.quadraticCurveTo(12, 80, 8, 58); g.closePath(); })], 2.6);
      g.fillStyle = '#8a5228'; g.fillRect(14, 65, 70, 4); [28, 48, 68].forEach(function (x) { dot(g, x, 75, 4.6, INK); dot(g, x, 75, 3, '#ffe680'); }); starPath(g, 60, 36, 10, 5, 5); g.fillStyle = '#ffd23e'; g.fill(); outlined(g, [P('#ffd23e', function (g) { poly(g, [[47, 4], [64, 8], [47, 13]]); })], 2);
      [[18, 90, 9], [36, 92, 11], [58, 92, 11], [78, 90, 9]].forEach(function (q) { dot(g, q[0], q[1], q[2], 'rgba(255,255,255,0.9)'); });
    },
    robo: function (g) {
      g.strokeStyle = INK; g.lineWidth = 3.4; g.beginPath(); g.moveTo(48, 14); g.lineTo(48, 4); g.stroke(); dot(g, 48, 5, 5, INK); dot(g, 48, 5, 3.2, '#ff5d6c');
      outlined(g, [P('#8fa4d6', E(17, 66, 8, 13, 0.3)), P('#8fa4d6', E(79, 66, 8, 13, -0.3)), P('#8fa4d6', function (g) { rrect(g, 32, 80, 12, 14, 4); }), P('#8fa4d6', function (g) { rrect(g, 52, 80, 12, 14, 4); }), P('#cfdcf8', function (g) { rrect(g, 26, 52, 44, 32, 9); }), P('#e9f0ff', function (g) { rrect(g, 17, 13, 62, 42, 14); })], 2.6);
      g.fillStyle = '#1d2a66'; rrect(g, 24, 20, 48, 28, 9); g.fill(); g.strokeStyle = '#7dffea'; g.lineWidth = 3.6; g.lineCap = 'round'; g.beginPath(); g.arc(37, 34, 4.6, 3.4, 6.02); g.moveTo(63.6, 32.6); g.arc(59, 34, 4.6, 3.4, 6.02); g.stroke(); g.beginPath(); g.arc(48, 38, 4, 0.3, 2.84); g.stroke();
      starPath(g, 48, 68, 9, 4.5, 5); g.fillStyle = '#ffd23e'; g.fill();
    },
    iruka: function (g) {
      outlined(g, [P('#4fa8e8', function (g) { poly(g, [[12, 60], [2, 42], [20, 48]]); }), P('#4fa8e8', function (g) { poly(g, [[46, 28], [42, 8], [62, 28]]); }), P('#4fa8e8', function (g) { g.beginPath(); g.moveTo(8, 58); g.quadraticCurveTo(24, 20, 60, 24); g.quadraticCurveTo(82, 28, 84, 46); g.lineTo(94, 52); g.quadraticCurveTo(86, 58, 76, 57); g.quadraticCurveTo(56, 70, 34, 62); g.quadraticCurveTo(20, 58, 8, 58); g.closePath(); }), P('#3b8fd0', function (g) { poly(g, [[48, 58], [44, 78], [60, 60]]); })], 2.6);
      g.fillStyle = '#e8f6ff'; g.beginPath(); g.moveTo(34, 60); g.quadraticCurveTo(58, 62, 78, 54); g.quadraticCurveTo(58, 68, 34, 60); g.fill(); dot(g, 72, 41, 3.4, INK); dot(g, 71, 39.8, 1.2, '#ffffff'); cheeks(g, 68, 49, 0); [[14, 82], [40, 88], [70, 84]].forEach(function (q) { el(g, q[0], q[1], 9, 4, 'rgba(255,255,255,0.8)'); });
    },
    kujira: function (g) {   // そらとぶ くじら
      outlined(g, [P('#5b7fe0', function (g) { g.beginPath(); g.moveTo(78, 50); g.quadraticCurveTo(84, 34, 94, 26); g.quadraticCurveTo(80, 28, 76, 34); g.quadraticCurveTo(70, 26, 60, 24); g.quadraticCurveTo(70, 34, 72, 48); g.closePath(); }), P('#5b7fe0', function (g) { g.beginPath(); g.moveTo(4, 56); g.quadraticCurveTo(6, 34, 34, 34); g.quadraticCurveTo(66, 36, 80, 48); g.quadraticCurveTo(76, 80, 38, 82); g.quadraticCurveTo(8, 80, 4, 56); g.closePath(); })], 2.6);
      g.fillStyle = '#e4edff'; g.beginPath(); g.moveTo(6, 62); g.quadraticCurveTo(32, 74, 64, 68); g.quadraticCurveTo(52, 82, 36, 80); g.quadraticCurveTo(12, 78, 6, 62); g.fill(); dot(g, 22, 54, 3.4, INK); cheeks(g, 28, 62, 0); g.strokeStyle = '#9fe8ff'; g.lineWidth = 3.4; g.beginPath(); g.moveTo(34, 32); g.quadraticCurveTo(34, 18, 24, 14); g.moveTo(34, 32); g.quadraticCurveTo(35, 18, 45, 13); g.stroke(); g.drawImage(Art.spr.starSmall, 44, 42, 15, 15); g.drawImage(Art.spr.starSmall, 56, 54, 10, 10);
    },
    yukiusagi: function (g) { outlined(g, [P('#5cb868', E(30, 24, 8, 17, -0.25)), P('#5cb868', E(50, 21, 8, 17, 0.12)), P('#ffffff', E(48, 58, 38, 29))], 2.6); el(g, 48, 78, 30, 7, 'rgba(150,190,236,0.5)'); dot(g, 28, 52, 4, '#ff4d6a'); dot(g, 50, 52, 4, '#ff4d6a'); cheeks(g, 24, 61, 32); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(39, 58, 4, 0.2, 2.9); g.stroke(); dot(g, 82, 58, 7, '#ffffff'); },
    kessho: function (g) { g.save(); g.scale(0.6, 0.6); BIG.crystal[2](g); g.restore(); eyes(g, 41.5, 47, 13, 2.6); },
    shirokuma: function (g) { outlined(g, [P('#ffffff', E(28, 20, 9, 9)), P('#ffffff', E(68, 20, 9, 9)), P('#ffffff', E(48, 38, 28, 24)), P('#ffffff', E(48, 74, 26, 18))], 2.6); el(g, 28, 20, 4.6, 4.6, '#ffc9d8'); el(g, 68, 20, 4.6, 4.6, '#ffc9d8'); el(g, 48, 45, 11, 8, '#eef4fb'); el(g, 48, 41, 4.4, 3, INK); eyes(g, 37, 34, 22); cheeks(g, 30, 44, 36); box(g, 26, 58, 44, 9, 4, '#ff5d74'); box(g, 58, 62, 9, 20, 4, '#ff5d74'); },
    hotaru: function (g) { g.fillStyle = rad(g, 48, 66, 34, [0, 'rgba(240,255,130,1)', 0.4, 'rgba(230,255,110,0.6)', 1, 'rgba(220,255,90,0)']); g.fillRect(8, 26, 80, 70); outlined(g, [P('rgba(230,246,255,0.95)', E(26, 42, 17, 9, 0.5)), P('rgba(230,246,255,0.95)', E(70, 42, 17, 9, -0.5)), P('#f4ff8a', E(48, 64, 13, 17)), P('#3d4b7a', E(48, 46, 14, 13)), P('#ff7a5c', E(48, 30, 13, 11))], 2.4); eyes(g, 43, 31, 10, 2.6); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(43, 20); g.quadraticCurveTo(38, 12, 32, 12); g.moveTo(53, 20); g.quadraticCurveTo(58, 12, 64, 12); g.stroke(); },
    fukuro: function (g) { outlined(g, [P('#a8703a', function (g) { poly(g, [[24, 24], [22, 4], [42, 16]]); }), P('#a8703a', function (g) { poly(g, [[72, 24], [74, 4], [54, 16]]); }), P('#a8703a', E(48, 52, 32, 38)), P('#8a5a34', E(19, 58, 9, 22, 0.2)), P('#8a5a34', E(77, 58, 9, 22, -0.2))], 2.6); el(g, 48, 66, 20, 20, '#ffe8c4'); el(g, 35, 38, 14, 14, '#fff6e0'); el(g, 61, 38, 14, 14, '#fff6e0'); dot(g, 36, 39, 6.4, INK); dot(g, 60, 39, 6.4, INK); dot(g, 34, 36, 2.2, '#ffffff'); dot(g, 58, 36, 2.2, '#ffffff'); g.fillStyle = '#ffb03e'; poly(g, [[43, 47], [53, 47], [48, 57]]); g.fill(); g.strokeStyle = '#d9954a'; g.lineWidth = 2; [[40, 62], [54, 62], [47, 72]].forEach(function (q) { g.beginPath(); g.arc(q[0], q[1], 5, 0.2, 2.9); g.stroke(); }); },
    ryu: function (g) {      // 木の葉の りゅう
      outlined(g, [P('#4fc08a', function (g) { g.beginPath(); g.moveTo(10, 82); g.quadraticCurveTo(4, 60, 26, 58); g.quadraticCurveTo(48, 56, 40, 42); g.quadraticCurveTo(34, 18, 60, 16); g.quadraticCurveTo(90, 18, 88, 38); g.quadraticCurveTo(84, 48, 68, 46); g.quadraticCurveTo(66, 74, 40, 74); g.quadraticCurveTo(22, 74, 22, 84); g.closePath(); }), P('#ffd84a', function (g) { poly(g, [[54, 18], [46, 2], [62, 14]]); }), P('#ffd84a', function (g) { poly(g, [[68, 16], [74, 1], [76, 17]]); }), P('#ff8f5c', function (g) { poly(g, [[36, 40], [20, 32], [38, 28]]); })], 2.6);
      g.fillStyle = '#dff7c4'; g.beginPath(); g.moveTo(64, 46); g.quadraticCurveTo(60, 68, 38, 68); g.quadraticCurveTo(56, 60, 54, 44); g.closePath(); g.fill(); dot(g, 66, 30, 3.6, INK); dot(g, 65, 29, 1.3, '#ffffff'); cheeks(g, 70, 39, 0); dot(g, 84, 33, 1.8, INK);
    },
    kuroneko: function (g) { outlined(g, [P('#3a3f7a', function (g) { g.beginPath(); g.moveTo(72, 78); g.quadraticCurveTo(96, 74, 88, 48); g.quadraticCurveTo(84, 44, 80, 48); g.quadraticCurveTo(86, 66, 68, 68); g.closePath(); }), P('#3a3f7a', function (g) { poly(g, [[22, 32], [22, 8], [44, 20]]); }), P('#3a3f7a', function (g) { poly(g, [[72, 32], [72, 8], [50, 20]]); }), P('#3a3f7a', E(47, 68, 25, 20)), P('#3a3f7a', E(47, 38, 28, 24))], 2.6); el(g, 36, 38, 6.4, 7.4, '#ffe066'); el(g, 58, 38, 6.4, 7.4, '#ffe066'); el(g, 36, 38, 2.2, 6, INK); el(g, 58, 38, 2.2, 6, INK); cheeks(g, 28, 48, 38); el(g, 47, 46, 2.6, 2, '#ff9ab8'); box(g, 32, 56, 30, 6, 3, '#ff6b7d'); dot(g, 47, 62, 4, '#ffd23e'); },
    ufo: function (g) { g.fillStyle = 'rgba(180,255,190,0.4)'; poly(g, [[34, 58], [62, 58], [80, 94], [16, 94]]); g.fill(); outlined(g, [P('rgba(190,240,255,0.95)', function (g) { g.beginPath(); g.arc(48, 40, 22, Math.PI, TAU); g.closePath(); }), P('#a8b2e8', E(48, 48, 42, 14))], 2.6); el(g, 48, 32, 9, 9, '#8fe89a'); eyes(g, 44.5, 32, 7, 2.2); el(g, 48, 44, 34, 6, 'rgba(255,255,255,0.5)'); [16, 32, 48, 64, 80].forEach(function (x, i) { dot(g, x, 50 + (i === 0 || i === 4 ? -1 : 3), 3.6, ['#ffe066', '#ff8fa8', '#7fffd0'][i % 3]); }); },
    hikoushi: function (g) { outlined(g, [P('#dfe6ff', E(48, 70, 22, 20)), P('#ffffff', E(22, 60, 9, 13, 0.7)), P('#ffffff', E(76, 52, 9, 13, -0.8)), P('#ffffff', E(36, 88, 10, 7)), P('#ffffff', E(60, 88, 10, 7)), P('#ffffff', E(48, 34, 28, 26))], 2.6); el(g, 48, 36, 20, 16, '#27336e'); el(g, 48, 37, 17, 13, '#ffd9c0'); eyes(g, 42, 37, 12, 2.8); cheeks(g, 37, 43, 22); el(g, 38, 28, 7, 3, 'rgba(255,255,255,0.8)', -0.4); box(g, 40, 62, 16, 11, 3, '#6cc8ff'); dot(g, 45, 67, 2, '#ff6b7d'); dot(g, 51, 67, 2, '#ffe066'); },
    alien: function (g) { g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(36, 22); g.lineTo(28, 6); g.moveTo(60, 22); g.lineTo(68, 6); g.stroke(); dot(g, 28, 6, 5, '#ffe066'); dot(g, 68, 6, 5, '#ffe066'); outlined(g, [P('#c9a2ff', E(48, 72, 18, 20)), P('#c9a2ff', E(24, 66, 7, 11, 0.8)), P('#c9a2ff', E(74, 60, 7, 12, -0.9)), P('#c9a2ff', E(48, 40, 30, 23))], 2.6); el(g, 36, 40, 7.4, 9.4, INK, 0.2); el(g, 60, 40, 7.4, 9.4, INK, -0.2); dot(g, 33.6, 36, 2.6, '#ffffff'); dot(g, 57.6, 36, 2.6, '#ffffff'); cheeks(g, 26, 51, 44); g.strokeStyle = INK; g.lineWidth = 2.2; g.beginPath(); g.arc(48, 51, 5, 0.3, 2.8); g.stroke(); },
  };

  // ---------------------------------------------------------------- 用意する
  Art.ground = {};
  function need(name) {
    var s = Art.spr, b = BIG[name];
    if (b && !s[name]) s[name] = mk(b[0], b[1], b[2], name === 'galaxyBig' ? 1 : 1.5);
    return s[name] || null;
  }
  // その道で使う大きな絵を、先に描いておく（とぶ前の待機・結果の画面で呼ぶ。2回目からは何もしない）。
  // すこしずつ描く：1回の呼び出しで1まい。ぜんぶ そろったら true
  Art.wayReady = function (way, all) {
    var list = [], id, k = way.ground;
    if (!Art.ground[k]) { Art.ground[k] = k === 'town' ? Art.spr.town : mk(GW, GH, GROUND[k], 1.5); if (!all) return false; }
    for (id in way.looks) (way.looks[id].put || []).forEach(function (p) { list.push(p[0]); });
    list.push(way.goal);
    for (k = 0; k < list.length; k++) if (BIG[list[k]] && !Art.spr[list[k]]) { need(list[k]); if (!all) return false; }
    return true;
  };
  Art.need = need;
  // 夜の空の絵・昼の空の帯（ways.js の sky があるもの）
  Art.wayMore = function () {
    var s = Art.spr, k;
    plats(s);
    if (NB.Ways) NB.Ways.LIST.forEach(function (w) { for (k in w.looks) if (w.looks[k].sky && !Art.sky[k]) Art.sky[k] = H.skyStrip(w.looks[k].sky); });
    if (NB.Ways && NB.Ways.OVER) NB.Ways.OVER.forEach(function (o) { if (!Art.sky[o.id]) Art.sky[o.id] = H.skyStrip(o.look.sky); });
    Object.keys(ZOO).forEach(function (id) { Art.zooDraw[id] = ZOO[id]; Art.zoo[id] = Art.zooPic(ZOO[id]); });
  };
  Art.big = BIG;                             // 下の つづきが、月の先の大きな絵を足す
  Art.wayZoo = ZOO;                          //   〃  、月の先・延長で会える なかまを足す
})();

/*
 * 月の先の絵（上の続き。ランチャーのホーム・絵にっきも この1ファイルを読むので、図鑑の絵は分けない）。
 *   大きな絵（Art.big に足す。はじめて使うときに1回だけ描く）：ringbig 土星の わ・cometbig すい星・nebula 星のゆりかご・hole ブラックホール・goldgalaxy 光のうずまき・minigal 遠くの ぎんが
 *   図鑑の なかま（Art.wayZoo に足す）：
 *     月の先 … wakka わっか星・hoshitori 星の鳥・akahoshi 赤ちゃん星・kuroana ブラックホールくん・hikari 光の王様
 *     延長で5問ごとに通りすぎる … ressha 星の列車・shiro 空飛ぶ城・kinryu 金の竜・daiya ダイヤの星・kanran 星の観覧車
 * 背景の大きな絵は ふちどりなし、なかまは紺のふちどり（ほかの絵と同じ決まり）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var Art = NB.Art, H = Art._, ell = H.ell, rrect = H.rrect, starPath = H.starPath, lin = H.lin, rad = H.rad, outlined = H.outlined;
  var TAU = Math.PI * 2, PI = Math.PI, INK = Art.INK, B = Art.big, Z = Art.wayZoo;

  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function poly(g, pts) { g.beginPath(); for (var i = 0; i < pts.length; i++) if (i) g.lineTo(pts[i][0], pts[i][1]); else g.moveTo(pts[i][0], pts[i][1]); g.closePath(); }
  function dot(g, x, y, r, c) { g.fillStyle = c; ell(g, x, y, r, r); g.fill(); }
  function el(g, x, y, rx, ry, c, rot) { g.fillStyle = c; ell(g, x, y, rx, ry, rot); g.fill(); }
  function box(g, x, y, w, h, r, c) { g.fillStyle = c; rrect(g, x, y, w, h, r); g.fill(); }
  function P(fill, path) { return { fill: fill, path: path }; }
  function E(x, y, rx, ry, rot) { return function (g) { ell(g, x, y, rx, ry, rot); }; }
  function Q(pts) { return function (g) { poly(g, pts); }; }
  function R(x, y, w, h, r) { return function (g) { rrect(g, x, y, w, h, r); }; }

  // ---------------------------------------------------------------- 大きな絵
  // 土星：すぐ近くを通る。輪は画面のはばより広い
  B.ringbig = [720, 460, function (g) {
    var cx = 360, cy = 236, i;
    function rings(front) {
      g.save(); g.translate(cx, cy); g.rotate(-0.3);
      [[338, 26, '#ffe9bd'], [306, 22, '#d9a871'], [280, 14, '#fff4d8'], [256, 20, '#e8bd86'], [228, 10, '#b98755'], [212, 8, '#ffe2b0']].forEach(function (q) {
        g.beginPath(); g.ellipse(0, 0, q[0], q[0] * 0.24, 0, front ? -0.03 : PI - 0.03, front ? PI + 0.03 : TAU + 0.03); g.lineWidth = q[1]; g.strokeStyle = q[2]; g.lineCap = 'butt'; g.stroke();
      });
      if (front) { g.globalAlpha = 0.5; g.beginPath(); g.ellipse(0, 0, 318, 318 * 0.24, 0, 0.3, 1.6); g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.stroke(); g.globalAlpha = 1; }
      g.restore();
    }
    rings(false);
    g.save(); ell(g, cx, cy, 158, 148); g.fillStyle = rad(g, cx - 56, cy - 62, 262, [0, '#fff6d8', 0.42, '#f6cf8c', 0.8, '#c98a4c', 1, '#8a5632']); g.fill(); g.clip();
    g.translate(cx, cy); g.rotate(-0.3);
    [[-92, 14, 'rgba(255,250,226,0.6)'], [-58, 18, 'rgba(208,140,78,0.55)'], [-22, 10, 'rgba(255,246,214,0.55)'], [14, 20, 'rgba(202,128,66,0.5)'], [52, 12, 'rgba(255,236,190,0.4)'], [88, 24, 'rgba(150,86,50,0.45)']].forEach(function (q) { el(g, 0, q[0], 190, q[1], q[2]); });
    el(g, 56, 26, 26, 11, 'rgba(255,248,222,0.8)'); el(g, 56, 26, 15, 6, 'rgba(214,120,66,0.8)');
    // 輪の かげ
    g.beginPath(); g.ellipse(0, -6, 236, 58, 0, 0.1, PI - 0.1); g.lineWidth = 16; g.strokeStyle = 'rgba(96,52,40,0.35)'; g.stroke();
    g.restore();
    rings(true);
    var r = rng(8); for (i = 0; i < 26; i++) { var a = r() * TAU, q = 214 + r() * 128, x = Math.cos(a) * q, y = Math.sin(a) * q * 0.24, c = Math.cos(-0.3), s = Math.sin(-0.3); g.fillStyle = 'rgba(255,255,255,' + (0.5 + 0.5 * r()).toFixed(2) + ')'; ell(g, cx + x * c - y * s, cy + x * s + y * c, 1.4 + r() * 2.6, 1.2 + r() * 1.8); g.fill(); }
  }];
  // すい星：青白い頭と、2本の尾（まっすぐな青い尾・まがった白い尾）
  B.cometbig = [560, 420, function (g) {
    function tail(c0, c1, w, bend) { g.fillStyle = lin(g, 430, 100, 20, 380, [0, c0, 1, c1]); g.beginPath(); g.moveTo(446, 66 - w * 0.1); g.quadraticCurveTo(250 + bend, 120 + bend, 8, 330 - w); g.lineTo(60, 410 - w * 0.2); g.quadraticCurveTo(300 + bend, 250 + bend * 0.6, 470, 122); g.closePath(); g.fill(); }
    tail('rgba(120,235,255,0.85)', 'rgba(70,150,255,0)', 40, -56); tail('rgba(255,255,255,0.9)', 'rgba(190,240,255,0)', -10, 26);
    g.fillStyle = lin(g, 440, 96, 90, 330, [0, 'rgba(255,255,255,1)', 1, 'rgba(255,255,255,0)']); g.beginPath(); g.moveTo(436, 78); g.quadraticCurveTo(270, 170, 70, 350); g.quadraticCurveTo(300, 210, 458, 112); g.closePath(); g.fill();
    g.fillStyle = rad(g, 452, 92, 104, [0, 'rgba(255,255,255,1)', 0.3, 'rgba(176,246,255,0.75)', 1, 'rgba(120,220,255,0)']); g.fillRect(340, -10, 220, 210);
    dot(g, 452, 92, 34, '#d8fbff'); dot(g, 446, 86, 24, '#ffffff'); el(g, 462, 104, 10, 7, 'rgba(110,190,230,0.55)', 0.4); el(g, 438, 104, 6, 4, 'rgba(110,190,230,0.5)');
    var r = rng(21), i, t; for (i = 0; i < 34; i++) { t = r(); g.fillStyle = 'rgba(255,255,255,' + (0.9 - 0.7 * t).toFixed(2) + ')'; starPath(g, 430 - 390 * t + (r() - 0.5) * 60 * t, 104 + 262 * t + (r() - 0.5) * 120 * t, 3 + 5 * r(), 1.3, 4); g.fill(); }
  }];
  // 星のゆりかご：色とりどりの もくもく（星雲）の中で、赤ちゃん星が ねむっている
  B.nebula = [600, 430, function (g) {
    var r = rng(12);
    function layer(list, c0, c1, c2, y0) {                  // 同じ ぬりで重ねて ひとつながりに。そのあと、こぶごとに 左上の光
      var gr = lin(g, 0, y0, 0, 430, [0, c0, 0.45, c1, 1, c2]);
      g.fillStyle = gr; list.forEach(function (q) { ell(g, q[0], q[1], q[2], q[2] * 0.86); g.fill(); });
      list.forEach(function (q) { g.fillStyle = rad(g, q[0] - q[2] * 0.3, q[1] - q[2] * 0.36, q[2] * 0.72, [0, 'rgba(255,255,255,0.34)', 1, 'rgba(255,255,255,0)']); ell(g, q[0], q[1], q[2], q[2] * 0.86); g.fill(); });
    }
    function baby(x, y, s) {
      g.fillStyle = rad(g, x, y, s * 2.8, [0, 'rgba(255,255,230,0.95)', 0.4, 'rgba(255,240,170,0.45)', 1, 'rgba(255,240,170,0)']); g.fillRect(x - s * 2.8, y - s * 2.8, s * 5.6, s * 5.6);
      starPath(g, x, y, s, s * 0.56, 5); g.lineJoin = 'round'; g.lineWidth = s * 0.5; g.strokeStyle = '#fff3b0'; g.stroke(); g.fillStyle = '#fffbe0'; g.fill();
      g.strokeStyle = '#b06a3a'; g.lineWidth = s * 0.1; g.lineCap = 'round'; [-1, 1].forEach(function (d) { g.beginPath(); g.arc(x + d * s * 0.3, y, s * 0.15, 0.2, PI - 0.2); g.stroke(); }); el(g, x - s * 0.48, y + s * 0.24, s * 0.13, s * 0.08, 'rgba(255,130,130,0.7)'); el(g, x + s * 0.48, y + s * 0.24, s * 0.13, s * 0.08, 'rgba(255,130,130,0.7)');
    }
    layer([[120, 190, 72], [214, 130, 84], [318, 104, 88], [420, 146, 80], [500, 214, 68], [300, 200, 130]], '#9a5ae0', '#7a3fc0', '#3a1f80', 20);
    baby(318, 58, 27);
    layer([[74, 262, 62], [156, 220, 72], [254, 210, 74], [360, 222, 78], [456, 240, 70], [534, 282, 56], [300, 290, 120]], '#ff8fc0', '#e0508e', '#7a2a86', 140);
    baby(168, 176, 23); baby(446, 190, 21);
    layer([[104, 322, 58], [190, 300, 66], [286, 290, 72], [388, 300, 70], [480, 326, 58], [290, 350, 100]], '#ffd48a', '#ff9a6a', '#c0508a', 220);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = lin(g, 0, 300, 0, 430, [0, 'rgba(0,0,0,0)', 1, 'rgba(0,0,0,1)']); g.fillRect(0, 296, 600, 140); g.globalCompositeOperation = 'source-over';
    for (var i = 0; i < 40; i++) dot(g, 60 + r() * 480, 60 + r() * 290, 1 + r() * 2.4, 'rgba(255,255,255,' + (0.5 + 0.5 * r()).toFixed(2) + ')');
  }];
  // ブラックホール：まっ黒な玉と、もえる輪（後ろの輪は、重力で上へ もち上がって見える）
  B.hole = [560, 480, function (g) {
    var cx = 280, cy = 232;
    g.fillStyle = rad(g, cx, cy, 236, [0, 'rgba(255,170,80,0.55)', 0.5, 'rgba(255,110,60,0.28)', 1, 'rgba(255,90,60,0)']); g.fillRect(30, 0, 500, 470);
    function disk(front) {
      g.save(); g.translate(cx, cy + 8); g.rotate(-0.1);
      [[232, 40, '#d83a2e'], [214, 34, '#ff7a34'], [194, 28, '#ffb84a'], [174, 18, '#ffe9a8'], [160, 8, '#ffffff']].forEach(function (q) { g.beginPath(); g.ellipse(0, 0, q[0], q[0] * 0.2, 0, front ? -0.03 : PI - 0.03, front ? PI + 0.03 : TAU + 0.03); g.lineWidth = q[1] * 0.62; g.strokeStyle = q[2]; g.lineCap = 'butt'; g.stroke(); });
      g.restore();
    }
    disk(false);
    [[136, 26, '#ff6a34'], [130, 18, '#ffb84a'], [124, 9, '#fff2c4']].forEach(function (q) { g.beginPath(); g.arc(cx, cy, q[0], 0, TAU); g.lineWidth = q[1]; g.strokeStyle = q[2]; g.stroke(); });
    dot(g, cx, cy, 116, '#05030c'); el(g, cx - 42, cy - 56, 26, 11, 'rgba(255,255,255,0.1)', -0.6);
    disk(true);
    var r = rng(5), i, a, q; for (i = 0; i < 30; i++) { a = r() * PI; q = 200 + r() * 56; dot(g, cx + Math.cos(a) * q, cy + 16 + Math.sin(a) * q * 0.2, 1 + r() * 2.6, 'rgba(255,248,214,0.9)'); }
  }];
  // 光のうずまき（いちばん先の空。まぶしい金色）
  B.goldgalaxy = [560, 400, function (g) {
    var r = rng(33), i, a, q, x, y; g.translate(280, 200); g.scale(1, 0.62); g.rotate(-0.25);
    g.fillStyle = rad(g, 0, 0, 270, [0, 'rgba(255,255,255,1)', 0.16, 'rgba(255,250,214,0.95)', 0.42, 'rgba(255,214,140,0.5)', 1, 'rgba(255,190,220,0)']); g.fillRect(-280, -320, 560, 640);
    [0, PI].forEach(function (o) { for (i = 70; i >= 0; i--) { a = i * 0.078; q = 18 + a * 43; x = Math.cos(a + o) * q; y = Math.sin(a + o) * q; var w = 52 - 0.42 * i; g.fillStyle = rad(g, x, y, w, [0, i % 5 ? 'rgba(255,255,255,0.34)' : 'rgba(255,190,220,0.4)', 0.5, 'rgba(255,238,176,0.3)', 1, 'rgba(255,226,150,0)']); ell(g, x, y, w, w); g.fill(); } });
    for (i = 0; i < 420; i++) { a = r() * 5.5; q = 14 + a * 43 + (r() - 0.5) * (60 - a * 6); a += (i % 2) * PI; var z = r(), z2 = 1.2 + z * z * 4.2; g.fillStyle = ['#ffffff', '#ff9fcf', '#7fd8ff', '#ffc928', '#ffffff'][i % 5]; if (z > 0.86) { starPath(g, Math.cos(a) * q, Math.sin(a) * q, z2 * 1.9, z2 * 0.8, 5, i); g.fill(); } else { ell(g, Math.cos(a) * q, Math.sin(a) * q, z2, z2); g.fill(); } }
    g.fillStyle = rad(g, 0, 0, 74, [0, '#ffffff', 0.5, 'rgba(255,255,255,0.9)', 1, 'rgba(255,255,255,0)']); g.fillRect(-80, -80, 160, 160);
  }];
  B.minigal = [200, 150, function (g) { var r = rng(3), i, a, q; g.translate(100, 75); g.scale(1, 0.5); g.rotate(0.5); g.fillStyle = rad(g, 0, 0, 96, [0, 'rgba(255,255,255,1)', 0.2, 'rgba(210,200,255,0.8)', 1, 'rgba(120,140,255,0)']); g.fillRect(-100, -150, 200, 300); for (i = 0; i < 150; i++) { a = r() * 6; q = 6 + a * 14 + (r() - 0.5) * 12; a += (i % 2) * PI; g.fillStyle = i % 2 ? 'rgba(255,255,255,0.95)' : 'rgba(190,210,255,0.95)'; ell(g, Math.cos(a) * q, Math.sin(a) * q, 0.8 + r() * 1.4, 0.8 + r() * 1.4); g.fill(); } }];

  // ---------------------------------------------------------------- 図鑑の なかま（96×96）
  function eyes(g, x, y, d, r) { r = r || 3.4; dot(g, x, y, r, INK); dot(g, x + d, y, r, INK); dot(g, x - 1, y - 1.2, r * 0.36, '#ffffff'); dot(g, x + d - 1, y - 1.2, r * 0.36, '#ffffff'); }
  function cheeks(g, x, y, d) { el(g, x, y, 4.6, 2.8, 'rgba(255,120,150,0.55)'); el(g, x + d, y, 4.6, 2.8, 'rgba(255,120,150,0.55)'); }
  function smile(g, x, y, r) { g.strokeStyle = INK; g.lineWidth = 2.2; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r || 4, 0.3, 2.84); g.stroke(); }
  function aura(g, c, r) { g.fillStyle = rad(g, 48, 48, r || 47, [0, 'rgba(' + c + ',0.9)', 1, 'rgba(' + c + ',0)']); g.fillRect(0, 0, 96, 96); }
  function st(g, x, y, r, c) { starPath(g, x, y, r, r * 0.48, 5); g.lineJoin = 'round'; g.lineWidth = r * 0.55; g.strokeStyle = INK; g.stroke(); g.fillStyle = c; g.fill(); }

  Z.wakka = function (g) {        // わっか星（ちいさな 土星の子）
    aura(g, '255,224,160');
    function ring(front) { g.save(); g.translate(48, 52); g.rotate(-0.28); [[8.6, INK, 40], [4.6, '#ff9fc4', 40]].forEach(function (q) { g.beginPath(); g.ellipse(0, 0, q[2], 11, 0, front ? 0.06 : PI - 0.06, front ? PI - 0.06 : TAU + 0.06); g.lineWidth = q[0]; g.lineCap = 'butt'; g.strokeStyle = q[1]; g.stroke(); }); g.restore(); }
    ring(false); outlined(g, [P('#ffd98a', E(48, 48, 27, 26))], 2.6); g.save(); ell(g, 48, 48, 27, 26); g.clip(); el(g, 48, 31, 30, 5, 'rgba(255,255,255,0.45)', -0.2); el(g, 50, 66, 30, 6, 'rgba(232,150,84,0.5)', -0.2); g.restore(); ring(true);
    el(g, 37, 33, 6, 3, 'rgba(255,255,255,0.8)', -0.5); eyes(g, 39, 45, 18, 3.8); cheeks(g, 33, 52, 30); smile(g, 48, 48, 3.6); st(g, 74, 18, 7, '#ffe066');
  };
  Z.hoshitori = function (g) {    // 星の鳥：すい星の尾をもつ 青い鳥
    aura(g, '150,240,255');
    outlined(g, [P('#ffe066', function (g) { g.beginPath(); g.moveTo(34, 58); g.quadraticCurveTo(16, 66, 2, 90); g.quadraticCurveTo(24, 82, 44, 70); g.closePath(); }), P('#7fe8ff', function (g) { g.beginPath(); g.moveTo(32, 50); g.quadraticCurveTo(12, 52, 1, 68); g.quadraticCurveTo(22, 68, 40, 64); g.closePath(); }), P('#ff9fd0', function (g) { g.beginPath(); g.moveTo(40, 62); g.quadraticCurveTo(28, 76, 26, 94); g.quadraticCurveTo(42, 84, 52, 68); g.closePath(); }),
      P('#4fa8ff', function (g) { g.beginPath(); g.moveTo(42, 46); g.quadraticCurveTo(26, 28, 20, 4); g.quadraticCurveTo(44, 10, 60, 34); g.closePath(); }), P('#5fc0ff', E(54, 52, 22, 18, -0.35)), P('#5fc0ff', E(68, 34, 16, 15)), P('#ffc13d', Q([[81, 30], [95, 36], [82, 41]]))], 2.6);
    el(g, 54, 60, 13, 8, '#e6fbff', -0.35); g.strokeStyle = '#ffffff'; g.lineWidth = 2.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(30, 16); g.quadraticCurveTo(40, 24, 48, 36); g.moveTo(27, 25); g.quadraticCurveTo(34, 32, 42, 42); g.stroke();
    dot(g, 72, 31, 4, INK); dot(g, 70.8, 29.6, 1.5, '#ffffff'); el(g, 67, 40, 4.4, 2.6, 'rgba(255,120,150,0.6)'); outlined(g, [P('#ffe066', Q([[62, 20], [60, 6], [67, 15], [72, 4], [74, 18]]))], 2);
  };
  Z.akahoshi = function (g) {     // 赤ちゃん星：三日月の ゆりかごで ねている
    aura(g, '255,210,230');
    outlined(g, [P('#ffe9a0', function (g) { g.beginPath(); g.arc(48, 46, 41, 0.12, PI - 0.12); g.quadraticCurveTo(28, 66, 48, 67); g.quadraticCurveTo(68, 66, 88.6, 51); g.closePath(); })], 2.6); el(g, 26, 72, 10, 3.6, 'rgba(255,255,255,0.7)', 0.7);
    starPath(g, 48, 42, 27, 16, 5); g.lineJoin = 'round'; g.lineWidth = 11; g.strokeStyle = INK; g.stroke(); g.lineWidth = 6; g.strokeStyle = '#ffc8dc'; g.stroke(); g.fillStyle = lin(g, 0, 14, 0, 70, [0, '#fff0f6', 1, '#ffb3d0']); g.fill();
    g.strokeStyle = INK; g.lineWidth = 2.4; g.lineCap = 'round'; [39, 57].forEach(function (x) { g.beginPath(); g.arc(x, 39, 4, 0.2, PI - 0.2); g.stroke(); }); cheeks(g, 33, 47, 30); dot(g, 48, 48, 2.4, INK);
    outlined(g, [P('#8fd8ff', function (g) { g.beginPath(); g.moveTo(24, 57); g.quadraticCurveTo(48, 48, 72, 57); g.quadraticCurveTo(66, 70, 48, 70); g.quadraticCurveTo(30, 70, 24, 57); g.closePath(); })], 2.4); [[38, 61], [48, 59], [58, 61]].forEach(function (p) { dot(g, p[0], p[1], 2, '#ffffff'); });
    st(g, 80, 16, 6, '#ffe066'); st(g, 15, 24, 5, '#ffffff');
  };
  Z.kuroana = function (g) {      // ブラックホールくん
    aura(g, '255,150,80');
    function ring(front) { g.save(); g.translate(48, 54); g.rotate(-0.16); [[13, INK], [8.4, '#ff8a3a'], [3, '#fff0b0']].forEach(function (q) { g.beginPath(); g.ellipse(0, 0, 39, 12, 0, front ? 0 : PI, front ? PI : TAU); g.lineWidth = q[0]; g.lineCap = 'butt'; g.strokeStyle = q[1]; g.stroke(); }); g.restore(); }
    g.strokeStyle = '#ffb84a'; g.lineWidth = 7; g.beginPath(); g.arc(48, 46, 33, PI, TAU); g.stroke(); g.strokeStyle = '#fff0b0'; g.lineWidth = 2; g.beginPath(); g.arc(48, 46, 33, PI, TAU); g.stroke();
    ring(false); outlined(g, [P('#2a1f52', E(48, 47, 28, 27))], 2.6); el(g, 38, 30, 8, 4, 'rgba(255,255,255,0.28)', -0.5); ring(true);
    [[37, 40], [59, 40]].forEach(function (p) { el(g, p[0], p[1], 6.6, 7.8, '#ffffff'); dot(g, p[0] + 1, p[1] + 1, 3.6, INK); dot(g, p[0], p[1] - 1, 1.3, '#ffffff'); }); g.fillStyle = '#ff7d94'; g.beginPath(); g.arc(48, 50, 4.6, 0, PI); g.closePath(); g.fill();
    st(g, 14, 20, 5, '#ffe066'); st(g, 84, 24, 6, '#ffffff');
  };
  Z.hikari = function (g) {       // 光の王様（太陽の顔・かんむり）
    aura(g, '255,244,190');
    g.save(); g.translate(48, 54); var i; for (i = 0; i < 12; i++) { g.save(); g.rotate(i * TAU / 12); outlined(g, [P(i % 2 ? '#ffb01f' : '#ffd23e', Q([[-7, -26], [0, -42], [7, -26]]))], 2.2); g.restore(); } g.restore();
    outlined(g, [P('#ffe680', E(48, 54, 27, 26))], 2.6); el(g, 37, 40, 8, 4, 'rgba(255,255,255,0.8)', -0.5); eyes(g, 39, 52, 18, 3.8); cheeks(g, 32, 60, 32);
    outlined(g, [P('#ffffff', function (g) { g.beginPath(); g.moveTo(48, 60); g.quadraticCurveTo(34, 57, 30, 66); g.quadraticCurveTo(40, 70, 48, 65); g.quadraticCurveTo(56, 70, 66, 66); g.quadraticCurveTo(62, 57, 48, 60); g.closePath(); })], 2);
    outlined(g, [P('#ff6b9a', Q([[31, 30], [28, 8], [39, 18], [48, 3], [57, 18], [68, 8], [65, 30]]))], 2.6); dot(g, 48, 22, 3.6, '#ffffff'); dot(g, 37, 24, 2.4, '#8fe8ff'); dot(g, 59, 24, 2.4, '#8fe8ff');
  };
  Z.ressha = function (g) {       // 星の列車
    g.fillStyle = lin(g, 0, 78, 96, 78, [0, 'rgba(255,240,170,0)', 1, 'rgba(255,240,170,0.95)']); g.fillRect(0, 80, 96, 6);
    outlined(g, [P('#4f7fe8', R(2, 42, 34, 34, 6)), P('#ff5d6c', R(40, 38, 22, 38, 5)), P('#ff5d6c', R(56, 48, 34, 28, 12)), P('#ffd23e', R(37, 32, 28, 8, 4)), P('#5a3f8a', R(74, 32, 11, 18, 3)), P('#ffd23e', R(71, 28, 17, 7, 3.4))], 2.6);
    [[7, 49], [21, 49]].forEach(function (p) { box(g, p[0], p[1], 10, 11, 3, '#fff1a8'); }); box(g, 45, 44, 13, 12, 3, '#bdf0ff'); g.fillStyle = '#ffffff'; g.fillRect(2, 65, 34, 3);
    eyes(g, 70, 58, 12, 3); cheeks(g, 65, 65, 21); smile(g, 76, 61, 3); dot(g, 91, 58, 4, INK); dot(g, 91, 58, 2.4, '#fff3a0');
    [[12, 80, 7], [27, 80, 7], [48, 79, 8.5], [66, 80, 7], [81, 80, 7]].forEach(function (p) { dot(g, p[0], p[1], p[2], INK); dot(g, p[0], p[1], p[2] - 2.6, '#ffd23e'); dot(g, p[0], p[1], 1.6, INK); });
    st(g, 68, 16, 8, '#ffe066'); st(g, 50, 10, 6.4, '#ff9fcf'); st(g, 34, 17, 5, '#8fe8ff');
  };
  Z.shiro = function (g) {        // 空飛ぶ城
    aura(g, '200,220,255', 46);
    outlined(g, [P('#a98ad8', Q([[14, 66], [82, 66], [66, 84], [52, 94], [36, 84]])), P('#7fd68c', E(48, 66, 36, 7))], 2.6);
    outlined(g, [P('#f4f0ff', R(16, 38, 14, 28, 2)), P('#f4f0ff', R(66, 38, 14, 28, 2)), P('#ffffff', R(30, 44, 36, 22, 2)), P('#f4f0ff', R(38, 26, 20, 40, 2)), P('#ff7fa8', Q([[12, 39], [23, 18], [34, 39]])), P('#ff7fa8', Q([[62, 39], [73, 18], [84, 39]])), P('#5f8ff0', Q([[34, 27], [48, 3], [62, 27]]))], 2.5);
    g.fillStyle = '#8a5a34'; g.beginPath(); g.moveTo(41, 66); g.lineTo(41, 57); g.arc(48, 57, 7, PI, TAU); g.lineTo(55, 66); g.closePath(); g.fill(); [[48, 36], [23, 47], [73, 47]].forEach(function (p) { box(g, p[0] - 3.4, p[1] - 4, 6.8, 9, 3.2, '#ffe28a'); });
    g.strokeStyle = 'rgba(39,51,110,0.35)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(31, 50); g.lineTo(37, 50); g.moveTo(59, 50); g.lineTo(65, 50); g.stroke(); st(g, 48, 5, 6, '#ffe066');
    [[10, 74, 9], [22, 82, 8], [76, 82, 9], [88, 74, 8]].forEach(function (p) { dot(g, p[0], p[1], p[2], 'rgba(255,255,255,0.92)'); });
  };
  Z.kinryu = function (g) {       // 金の竜
    aura(g, '255,226,130');
    g.lineCap = 'round'; g.lineJoin = 'round'; function body() { g.beginPath(); g.moveTo(58, 40); g.bezierCurveTo(40, 66, 78, 70, 64, 82); g.bezierCurveTo(50, 94, 34, 74, 22, 82); g.bezierCurveTo(12, 88, 6, 76, 14, 66); g.stroke(); }
    g.strokeStyle = INK; g.lineWidth = 21; body(); g.strokeStyle = '#ffc928'; g.lineWidth = 15.6; body(); g.strokeStyle = '#fff0b0'; g.lineWidth = 5; g.setLineDash([1, 7]); body(); g.setLineDash([]);
    outlined(g, [P('#ff6b6b', Q([[14, 66], [4, 52], [18, 56], [22, 44], [26, 64]])), P('#ff6b6b', Q([[40, 34], [18, 26], [30, 42], [20, 48], [42, 50]])), P('#ff8f5c', Q([[42, 20], [36, 2], [52, 14]])), P('#ff8f5c', Q([[62, 14], [72, 0], [72, 18]])), P('#ffd84a', E(56, 32, 23, 19)), P('#ffe680', E(74, 40, 14, 10))], 2.6);
    dot(g, 80, 37, 1.8, INK); dot(g, 72, 36, 1.8, INK); eyes(g, 52, 27, 15, 4); el(g, 48, 37, 5, 3, 'rgba(255,110,90,0.55)'); g.strokeStyle = INK; g.lineWidth = 2.2; g.beginPath(); g.moveTo(64, 45); g.quadraticCurveTo(74, 50, 84, 44); g.stroke(); g.strokeStyle = '#ff6b6b'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(86, 38); g.quadraticCurveTo(95, 34, 93, 24); g.stroke(); st(g, 86, 74, 7, '#8fe8ff');
  };
  Z.daiya = function (g) {        // ダイヤの星
    aura(g, '180,250,255');
    outlined(g, [P('#bff4ff', Q([[26, 18], [70, 18], [90, 42], [48, 90], [6, 42]]))], 2.8);
    [['#ffffff', [[26, 18], [38, 42], [6, 42]]], ['#8fe4ff', [[26, 18], [48, 18], [38, 42]]], ['#e4fbff', [[48, 18], [58, 42], [38, 42]]], ['#7fd4ff', [[70, 18], [58, 42], [48, 18]]], ['#d3f8ff', [[70, 18], [90, 42], [58, 42]]], ['#a5ecff', [[6, 42], [38, 42], [48, 90]]], ['#ffffff', [[38, 42], [58, 42], [48, 90]]], ['#6cc4f4', [[58, 42], [90, 42], [48, 90]]]].forEach(function (q) { g.fillStyle = q[0]; poly(g, q[1]); g.fill(); });
    eyes(g, 41, 51, 14, 3); cheeks(g, 36, 57, 24); smile(g, 48, 54, 3); [[14, 18, 7], [86, 22, 9], [80, 76, 7]].forEach(function (p) { starPath(g, p[0], p[1], p[2], p[2] * 0.26, 4); g.fillStyle = '#ffffff'; g.fill(); });
  };
  Z.kanran = function (g) {       // 星の観覧車
    var i, a, x, y, c = ['#ff7d94', '#ffd23e', '#7fdc92', '#6cc8ff', '#c9a2ff', '#ff9a5c', '#ff9fd0', '#8fe8ff'];
    outlined(g, [P('#5f6fd0', Q([[44, 46], [52, 46], [74, 92], [64, 92], [48, 58], [32, 92], [22, 92]]))], 2.4);
    g.strokeStyle = INK; g.lineWidth = 8; ell(g, 48, 42, 32, 32); g.stroke(); g.strokeStyle = '#ffffff'; g.lineWidth = 3.4; g.stroke();
    g.lineWidth = 2.4; g.strokeStyle = '#dfe6ff'; for (i = 0; i < 8; i++) { a = i * TAU / 8 + 0.2; g.beginPath(); g.moveTo(48, 42); g.lineTo(48 + Math.cos(a) * 31, 42 + Math.sin(a) * 31); g.stroke(); }
    for (i = 0; i < 8; i++) { a = i * TAU / 8 + 0.2; x = 48 + Math.cos(a) * 32; y = 42 + Math.sin(a) * 32; outlined(g, [P(c[i], E(x, y + 2, 7.6, 7))], 2.2); el(g, x - 1, y, 4, 2.4, 'rgba(255,255,255,0.75)'); }
    st(g, 48, 42, 13, '#ffe066'); dot(g, 44, 42, 1.8, INK); dot(g, 52, 42, 1.8, INK); smile(g, 48, 43.4, 2.2);
  };
})();
