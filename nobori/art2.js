/*
 * ほしのぼり — 絵の部品 その2（art.js の続き。起動時に1回だけ描く）。
 * 図鑑の 12 まい、くもり星、星のみがき具合（6 だん）。
 * （キャラクターは artchara.js、ゾーンのしかけの部品＝わたり鳥・オーロラ・大きな月と地球は artsky.js）
 *
 *   NB.Art.zoo[id]                              図鑑の絵（96×96）。NB.Art.shade(canvas) で影の絵を作れる
 *   NB.Art.spr.stepCloudy                       くもった ふみきり星
 *   NB.Art.starLv[0〜5]                         星のみがき具合（0＝くもり → 5＝そらにのぼるひとつ前）
 *   NB.Art.dest(id)                             たびの行き先の絵（moon / mars / jupiter / saturn / uranus / neptune / galaxy。はじめて使うときに1回だけ描く）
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
      g.save(); g.translate(30, 68); g.rotate(0.85);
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
      g.save(); g.translate(66, 30); g.rotate(-2.2);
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

  // ---------------------------------------------------------------- たびの行き先（月に着いたあとの 火星・木星・土星…）。空の星の世界と、札・図鑑で使う
  function ball(g, c, R, cols, paint) {
    ell(g, c, c, R, R);
    g.fillStyle = lin(g, 0, c - R, 0, c + R, cols); g.fill();
    g.save(); g.clip();
    paint(g);
    g.fillStyle = rad(g, c - R * 0.4, c - R * 0.45, R * 2, [0, 'rgba(255,255,255,0.34)', 0.35, 'rgba(255,255,255,0)', 0.62, 'rgba(6,8,50,0)', 1, 'rgba(6,8,50,0.72)']);
    g.fillRect(c - R, c - R, R * 2, R * 2);
    g.restore();
    g.lineWidth = R * 0.05; g.strokeStyle = 'rgba(255,255,255,0.4)'; ell(g, c, c, R, R); g.stroke();
  }
  function band(g, c, R, y, h, col) { g.fillStyle = col; ell(g, c, c + y * R, R * 1.3, h * R); g.fill(); }
  function ring(g, c, R, front, tilt, cols) {
    g.save(); g.translate(c, c); g.rotate(tilt);
    cols.forEach(function (q) { g.beginPath(); g.ellipse(0, 0, R * q[0], R * q[0] * 0.27, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); g.lineWidth = R * q[1]; g.strokeStyle = q[2]; g.stroke(); });
    g.restore();
  }
  var RINGS = [[1.5, 0.2, '#d9b77a'], [1.78, 0.2, '#f1dcae'], [2.0, 0.08, '#b9965c']];
  var DEST = {
    mars: function (g, c, R) {
      ball(g, c, R, [0, '#ffb07a', 0.5, '#e8704a', 1, '#b8452e'], function (g) {
        g.fillStyle = 'rgba(130,40,26,0.45)';
        ell(g, c - R * 0.3, c + R * 0.05, R * 0.42, R * 0.17, 0.25); g.fill(); ell(g, c + R * 0.38, c + R * 0.32, R * 0.36, R * 0.14, -0.3); g.fill(); ell(g, c + R * 0.25, c - R * 0.36, R * 0.24, R * 0.09, 0.2); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.92)'; ell(g, c, c - R * 0.98, R * 0.42, R * 0.2); g.fill(); ell(g, c + R * 0.05, c + R * 1.0, R * 0.3, R * 0.13); g.fill();
      });
    },
    jupiter: function (g, c, R) {
      ball(g, c, R, [0, '#f0d9b5', 0.5, '#fbeccd', 1, '#d8b184'], function (g) {
        band(g, c, R, -0.62, 0.1, 'rgba(176,116,72,0.55)'); band(g, c, R, -0.3, 0.14, 'rgba(196,122,74,0.75)'); band(g, c, R, 0.02, 0.06, 'rgba(255,250,236,0.8)');
        band(g, c, R, 0.28, 0.13, 'rgba(188,112,66,0.7)'); band(g, c, R, 0.62, 0.09, 'rgba(160,104,70,0.55)');
        g.fillStyle = '#d8603c'; ell(g, c + R * 0.36, c + R * 0.33, R * 0.2, R * 0.12); g.fill();
        g.strokeStyle = 'rgba(255,240,220,0.9)'; g.lineWidth = R * 0.03; ell(g, c + R * 0.36, c + R * 0.33, R * 0.23, R * 0.15); g.stroke();
      });
    },
    saturn: function (g, c, R0) {
      var R = R0 * 0.56;
      ring(g, c, R, false, -0.32, RINGS);
      ball(g, c, R, [0, '#fff0c4', 0.5, '#f3d590', 1, '#cf9f58'], function (g) { band(g, c, R, -0.45, 0.1, 'rgba(190,140,70,0.45)'); band(g, c, R, 0.05, 0.1, 'rgba(200,150,80,0.4)'); band(g, c, R, 0.5, 0.12, 'rgba(180,126,64,0.4)'); });
      ring(g, c, R, true, -0.32, RINGS);
    },
    uranus: function (g, c, R0) {
      var R = R0 * 0.72, rs = [[1.42, 0.045, 'rgba(220,250,255,0.85)']];
      ring(g, c, R, false, 1.25, rs);
      ball(g, c, R, [0, '#d6fbff', 0.5, '#9fe8ee', 1, '#5cbccb'], function (g) { band(g, c, R, -0.35, 0.16, 'rgba(255,255,255,0.3)'); });
      ring(g, c, R, true, 1.25, rs);
    },
    neptune: function (g, c, R) {
      ball(g, c, R, [0, '#7fb8ff', 0.5, '#3f78ee', 1, '#2446b0'], function (g) {
        band(g, c, R, -0.4, 0.09, 'rgba(255,255,255,0.22)'); band(g, c, R, 0.4, 0.12, 'rgba(20,40,130,0.3)');
        g.fillStyle = 'rgba(20,34,110,0.6)'; ell(g, c - R * 0.25, c + R * 0.08, R * 0.26, R * 0.14); g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = R * 0.05; g.lineCap = 'round';
        g.beginPath(); g.moveTo(c - R * 0.02, c - R * 0.2); g.lineTo(c + R * 0.36, c - R * 0.25); g.moveTo(c + R * 0.1, c + R * 0.3); g.lineTo(c + R * 0.36, c + R * 0.27); g.stroke();
      });
    },
    galaxy: function (g, c, R) {
      var i, k, a, d, s;
      g.save(); g.translate(c, c); g.rotate(-0.45); g.scale(1, 0.5);
      g.fillStyle = rad(g, 0, 0, R, [0, 'rgba(255,240,200,1)', 0.16, 'rgba(255,214,190,0.85)', 0.4, 'rgba(190,150,255,0.5)', 1, 'rgba(120,130,255,0)']);
      g.fillRect(-R, -R, R * 2, R * 2);
      for (k = 0; k < 2; k++) for (i = 0; i < 70; i++) {
        a = i / 70 * 4.4 + k * Math.PI; d = R * (0.14 + 0.82 * i / 70); s = R * (0.05 + 0.03 * Math.sin(i * 2.7));
        g.fillStyle = i % 3 ? 'rgba(206,214,255,0.55)' : 'rgba(255,196,232,0.65)';
        ell(g, Math.cos(a) * d, Math.sin(a) * d, s, s); g.fill();
      }
      g.restore();
      g.fillStyle = '#ffffff';
      for (i = 0; i < 9; i++) { ell(g, c + Math.cos(i * 2.4) * R * (0.4 + 0.06 * i), c + Math.sin(i * 2.4) * R * (0.3 + 0.05 * i), R * 0.02, R * 0.02); g.fill(); }
    },
  };
  var destPic = {};
  Art.dest = function (id) {
    if (!DEST[id]) return Art.spr.moon;
    return destPic[id] || (destPic[id] = mk(200, 200, function (g) { DEST[id](g, 100, 88); }));
  };

  Art.shade = shade;
  Art.zoo = {};
  Art.zooDraw = {};                          // 描き方（id → 関数）。大きく見せるとき（もらった！・延長で通りすぎる所）は、ここから描きなおす
  var bigs = {};
  Art.zooBig = function (id, px) {
    var key = id + px, d = Art.zooDraw[id];
    if (!d) return null;
    return bigs[key] || (bigs[key] = mk(px, px, function (g) { g.scale(px / 96, px / 96); g.translate(4.8, 4.8); g.scale(0.9, 0.9); d(g); }, 1.5));
  };
  // 図鑑の絵の1まい。まわりに5%ずつ あける（つばさ・しっぽ・足が、わくの はしで まっすぐ切れて見えた）
  Art.zooPic = function (draw) { return mk(96, 96, function (g) { g.translate(4.8, 4.8); g.scale(0.9, 0.9); draw(g); }); };
  Art.starLv = [];
  // art.js の init の最後に呼ばれる
  Art.more = function () {
    var s = Art.spr, k, i;
    Object.keys(ZOO).forEach(function (id) { Art.zooDraw[id] = ZOO[id]; Art.zoo[id] = Art.zooPic(ZOO[id]); });
    s.stepCloudy = stepCloudy(210, 120);
    for (i = 0; i <= 5; i++) Art.starLv[i] = starLevel(i);
  };
})();
