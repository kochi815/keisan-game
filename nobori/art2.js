/*
 * ほしのぼり — 絵の部品 その2（art.js の続き。起動時に1回だけ描く）。
 * 図鑑の 12 まい、くもり星、星のみがき具合（6 だん）。
 * （キャラクターは artchara.js、ゾーンのしかけの部品＝わたり鳥・オーロラ・大きな月と地球は artsky.js）
 *
 *   NB.Art.zoo[id]                              図鑑の絵（96×96）。NB.Art.shade(canvas) で影の絵を作れる
 *   NB.Art.spr.stepCloudy                       くもった ふみきり星
 *   NB.Art.starLv[0〜5]                         星のみがき具合（0＝くもり → 5＝星座のひとつ前）
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var Art = NB.Art, H = Art._, mk = H.mk, ell = H.ell, rrect = H.rrect, starPath = H.starPath, lin = H.lin, rad = H.rad;
  var TAU = Math.PI * 2, INK = Art.INK;

  function tri(g, a, b, c) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); }

  // ---------------------------------------------------------------- 図鑑（96×96。カードの地は、そのゾーンの空の色）

  function vbird(g, x, y, s, col) {          // 遠くの鳥（「へ」の字）
    g.strokeStyle = col; g.lineWidth = 3.2 * s; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - 11 * s, y + 3 * s); g.quadraticCurveTo(x - 5 * s, y - 6 * s, x, y); g.quadraticCurveTo(x + 5 * s, y - 6 * s, x + 11 * s, y + 3 * s); g.stroke();
  }
  var ZOO = {
    bird: function (g) {
      H.outlined(g, [
        { fill: '#58b8ff', path: function (g) { tri(g, [18, 52], [4, 44], [8, 62]); } },
        { fill: '#58b8ff', path: function (g) { ell(g, 46, 52, 30, 25); } },
      ], 2.6);
      g.fillStyle = '#ffffff'; ell(g, 52, 60, 19, 14); g.fill();
      g.fillStyle = '#2f8de8'; ell(g, 36, 52, 14, 10, 0.5); g.fill();
      g.fillStyle = '#ffa52e'; g.strokeStyle = '#c96f0a'; g.lineWidth = 1.6;
      tri(g, [74, 46], [90, 51], [74, 56]); g.fill(); g.stroke();
      g.fillStyle = INK; ell(g, 62, 44, 3.4, 4.2); g.fill();
      g.fillStyle = '#ffffff'; ell(g, 61, 42.6, 1.2, 1.4); g.fill();
      g.fillStyle = 'rgba(255,140,170,0.6)'; ell(g, 66, 54, 5, 3); g.fill();
      g.strokeStyle = '#c96f0a'; g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(42, 76); g.lineTo(42, 86); g.moveTo(54, 76); g.lineTo(54, 86); g.stroke();
    },
    balloon: function (g) { var b = Art.spr.balloonA; g.drawImage(b, 20, 2, 58, 87); },
    rainbow: function (g) { var r = Art.spr.rainbow; g.drawImage(r, 2, 22, 92, 38); g.drawImage(Art.spr.cloud.day[2], -4, 52, 44, 22); g.drawImage(Art.spr.cloud.day[0], 56, 52, 44, 22); },
    plane: function (g) {
      g.strokeStyle = lin(g, 4, 70, 60, 40, [0, 'rgba(255,255,255,0)', 1, 'rgba(255,255,255,0.95)']);
      g.lineWidth = 9; g.lineCap = 'round';
      g.beginPath(); g.moveTo(6, 72); g.lineTo(56, 44); g.stroke();
      g.save(); g.translate(64, 38); g.rotate(-0.5);
      H.outlined(g, [
        { fill: '#dfe9f7', path: function (g) { tri(g, [-6, -2], [-16, -22], [4, -2]); } },
        { fill: '#dfe9f7', path: function (g) { tri(g, [-6, 2], [-16, 22], [4, 2]); } },
        { fill: '#ff6b7d', path: function (g) { tri(g, [-22, 0], [-30, -10], [-18, 0]); } },
        { fill: '#ffffff', path: function (g) { rrect(g, -24, -6, 48, 12, 6); } },
      ], 2.4);
      g.fillStyle = '#7fb4e8'; rrect(g, 10, -3.5, 9, 5, 2); g.fill();
      g.restore();
    },
    geese: function (g) {
      var p = [[70, 26, 1.15], [52, 40, 1], [86, 44, 1], [34, 56, 0.9], [22, 74, 0.8], [66, 64, 0.9]], i;
      for (i = 0; i < p.length; i++) vbird(g, p[i][0], p[i][1], p[i][2], '#4a2f6e');
    },
    firststar: function (g) {
      g.drawImage(Art.spr.glowWarm, 6, 4, 84, 84);
      g.drawImage(Art.spr.star, 28, 24, 40, 40);
      g.drawImage(Art.spr.spark, 62, 14, 18, 18);
      g.drawImage(Art.spr.town, -22, 58, 140, 44);
    },
    meteor: function (g) {
      g.save(); g.translate(30, 68); g.rotate(-2.3);
      g.fillStyle = lin(g, 0, 0, 0, -76, [0, 'rgba(255,255,255,0.95)', 0.5, 'rgba(255,236,150,0.5)', 1, 'rgba(255,236,150,0)']);
      g.beginPath(); g.moveTo(-9, 0); g.lineTo(0, -80); g.lineTo(9, 0); g.closePath(); g.fill();
      g.restore();
      g.drawImage(Art.spr.glowWarm, 4, 42, 52, 52);
      g.drawImage(Art.spr.star, 14, 52, 32, 32);
      g.drawImage(Art.spr.spark, 60, 20, 14, 14);
    },
    sat: function (g) {
      g.save(); g.translate(48, 48); g.rotate(-0.4);
      H.outlined(g, [
        { fill: '#4f8dea', path: function (g) { rrect(g, -42, -9, 26, 18, 2); } },
        { fill: '#4f8dea', path: function (g) { rrect(g, 16, -9, 26, 18, 2); } },
        { fill: '#eef3fb', path: function (g) { rrect(g, -14, -14, 28, 28, 5); } },
      ], 2.4);
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(-33, -9); g.lineTo(-33, 9); g.moveTo(-25, -9); g.lineTo(-25, 9); g.moveTo(25, -9); g.lineTo(25, 9); g.moveTo(33, -9); g.lineTo(33, 9); g.stroke();
      g.fillStyle = '#ffd23e'; ell(g, 0, 0, 6, 6); g.fill();
      g.strokeStyle = INK; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(0, -14); g.lineTo(0, -26); g.stroke();
      g.fillStyle = '#ff6b7d'; ell(g, 0, -28, 3.4, 3.4); g.fill();
      g.restore();
      g.drawImage(Art.spr.spark, 70, 66, 14, 14);
    },
    aurora: function (g) {
      var A = Art.spr.auroraA, B = Art.spr.auroraB;
      g.drawImage(B, 60, 0, 300, 256, 2, 2, 92, 58);
      g.drawImage(A, 200, 0, 300, 256, 2, 22, 92, 62);
      g.drawImage(Art.spr.spark, 12, 8, 12, 12);
      g.drawImage(Art.spr.spark, 74, 74, 10, 10);
    },
    comet: function (g) {
      g.save(); g.translate(66, 30); g.rotate(2.2);
      g.fillStyle = lin(g, 0, 0, 0, -74, [0, 'rgba(190,240,255,0.95)', 0.6, 'rgba(120,200,255,0.35)', 1, 'rgba(120,200,255,0)']);
      g.beginPath(); g.moveTo(-15, 0); g.lineTo(-26, -78); g.lineTo(26, -78); g.lineTo(15, 0); g.closePath(); g.fill();
      g.restore();
      g.fillStyle = rad(g, 66, 30, 20, [0, '#ffffff', 0.5, '#bfeaff', 1, 'rgba(120,200,255,0)']);
      g.fillRect(44, 8, 44, 44);
      g.fillStyle = '#ffffff'; ell(g, 66, 30, 8, 8); g.fill();
    },
    moonrabbit: function (g) {
      g.drawImage(Art.spr.glowWarm, 0, 0, 96, 96);
      g.drawImage(H.moon(88), 4, 4, 88, 88);
      H.outlined(g, [
        { fill: '#ffffff', path: function (g) { ell(g, 40, 30, 5, 13, -0.2); } },
        { fill: '#ffffff', path: function (g) { ell(g, 54, 30, 5, 13, 0.2); } },
        { fill: '#ffffff', path: function (g) { ell(g, 47, 62, 15, 12); } },
        { fill: '#ffffff', path: function (g) { ell(g, 47, 47, 13, 11); } },
      ], 2.2);
      g.fillStyle = INK; ell(g, 43, 46, 1.8, 2.4); g.fill(); ell(g, 51, 46, 1.8, 2.4); g.fill();
      g.fillStyle = 'rgba(255,140,170,0.7)'; ell(g, 39, 51, 3, 2); g.fill(); ell(g, 55, 51, 3, 2); g.fill();
    },
    earth: function (g) {
      g.fillStyle = rad(g, 48, 48, 48, [0, 'rgba(120,200,255,0.55)', 0.7, 'rgba(120,200,255,0.25)', 1, 'rgba(120,200,255,0)']);
      g.fillRect(0, 0, 96, 96);
      ell(g, 48, 48, 33, 33);
      g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
      g.fillStyle = lin(g, 0, 15, 0, 81, [0, '#58b8ff', 1, '#2f6fe0']); g.fill();
      g.save(); g.clip();
      g.fillStyle = '#6fd67c';
      ell(g, 36, 38, 15, 11, 0.4); g.fill(); ell(g, 60, 62, 16, 10, -0.3); g.fill(); ell(g, 68, 34, 7, 5); g.fill(); ell(g, 28, 66, 6, 8); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      ell(g, 50, 26, 16, 3.4, 0.2); g.fill(); ell(g, 38, 54, 13, 3, -0.2); g.fill(); ell(g, 62, 74, 11, 2.6); g.fill();
      g.fillStyle = 'rgba(10,20,80,0.25)';
      ell(g, 66, 60, 30, 34); g.fill();
      g.restore();
    },
  };

  // 影の絵（図鑑の「まだ会っていない」・キャラクターの「まだ」）
  function shade(src, color) {
    var c = document.createElement('canvas'), g;
    c.width = src.width; c.height = src.height; c.w = src.w; c.h = src.h;
    g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color || 'rgba(16,22,78,0.78)';
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  // ---------------------------------------------------------------- くもり星

  // くもった ふみきり星：art.js の stepStar と同じ形で、色がくすみ、雲がかかっている
  function stepCloudy(w, h) {
    return mk(w, h, function (g) {
      g.save();
      g.translate(w / 2, h * 0.5);
      g.scale(1, 0.4);
      starPath(g, 0, w * 0.07, w * 0.47, w * 0.25, 5);
      g.lineWidth = 12; g.strokeStyle = '#4d5a8e'; g.stroke();
      g.fillStyle = '#6c7ab0'; g.fill();
      starPath(g, 0, 0, w * 0.47, w * 0.25, 5);
      g.lineWidth = 12; g.strokeStyle = '#4d5a8e'; g.stroke();
      g.lineWidth = 5; g.strokeStyle = '#e4e9fb'; g.stroke();
      g.fillStyle = lin(g, 0, -w * 0.5, 0, w * 0.5, [0, '#c3cdee', 0.5, '#a3afdc', 1, '#8792c6']);
      g.fill();
      g.fillStyle = 'rgba(40,50,110,0.25)';
      ell(g, 0, w * 0.02, w * 0.2, w * 0.13); g.fill();
      g.restore();
      // かかっている雲
      g.globalAlpha = 0.92;
      g.fillStyle = '#ffffff';
      [[0.2, 0.44, 0.1], [0.29, 0.38, 0.12], [0.39, 0.43, 0.1], [0.66, 0.6, 0.09], [0.75, 0.55, 0.11], [0.85, 0.6, 0.085]].forEach(function (p) {
        ell(g, p[0] * w, p[1] * h, p[2] * w, p[2] * w * 0.62); g.fill();
      });
    });
  }

  // 星のみがき具合（0〜5）。くもった灰色 → だんだん金色に → 光がつく
  function starLevel(lv) {
    var body = ['#aab4dc', '#c2c4d6', '#e3d9a6', '#ffe37a', '#ffd84a', '#ffd23e'][lv], top = ['#cfd6f0', '#dedfe8', '#f3ecc6', '#fff3b8', '#fffbd0', '#ffffff'][lv];
    var edge = lv < 2 ? '#5a6699' : lv < 3 ? '#8f8456' : '#b9720a';
    return mk(48, 48, function (g) {
      if (lv >= 3) { g.globalAlpha = 0.35 + 0.25 * (lv - 3); g.drawImage(Art.spr.glowWarm, 0, 0, 48, 48); g.globalAlpha = 1; }
      starPath(g, 24, 25, 15.5, 7.6, 5);
      g.lineWidth = 4; g.strokeStyle = edge; g.stroke();
      g.fillStyle = lin(g, 0, 8, 0, 42, [0, top, 1, body]); g.fill();
      if (lv >= 2) { g.fillStyle = 'rgba(255,255,255,0.8)'; ell(g, 20, 20, 3, 1.8, -0.6); g.fill(); }
      if (lv >= 5) g.drawImage(Art.spr.spark, 31, 5, 13, 13);
      if (lv <= 2) {
        g.globalAlpha = lv === 0 ? 0.95 : lv === 1 ? 0.85 : 0.6;
        g.fillStyle = '#ffffff';
        var cl = lv === 0 ? [[14, 31, 8], [23, 28, 9.5], [33, 31, 8], [24, 34, 9]] : lv === 1 ? [[17, 33, 6.5], [26, 31, 7.5], [34, 34, 6]] : [[22, 35, 5], [30, 34, 5.5]];
        cl.forEach(function (p) { ell(g, p[0], p[1], p[2], p[2] * 0.66); g.fill(); });
      }
    });
  }

  Art.shade = shade;
  Art.zoo = {};
  Art.starLv = [];
  // art.js の init の最後に呼ばれる
  Art.more = function () {
    var s = Art.spr, k, i;
    for (k in ZOO) Art.zoo[k] = mk(96, 96, ZOO[k]);
    s.stepCloudy = stepCloudy(210, 120);
    for (i = 0; i <= 5; i++) Art.starLv[i] = starLevel(i);
  };
})();
