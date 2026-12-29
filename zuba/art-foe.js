/*
 * ズバッと！ほしがえし — にげモク12人（まちがえた問題を持って にげる いたずらもの。直すと なかまになる）と、相棒5ひきの絵
 * 名前・せいかく・どの計算を持って にげるかは stages.js の ZB.Foes と text.js。ここは絵だけ。
 * にげモク：200×220、足もと (100, 206)。右向き（主人公のほうを見る）。顔は4つ：iji いたずら／beh「べー！」（にげるとき）／joy にこにこ（なかま）／ko まいった
 *   Art.foe(id, 顔, 段) → 合戦で使う絵（少しだけ覚えておく）／Art.foeTo(g, id, 顔, x, y, k, かげ絵の色, 段) → 図鑑・地図に じかに描く（段 0〜3 ＝ なかまの育ち。省くと、joy は Art.grow[id]・ほかの顔は 0）／Art.foeBoss(id, 旗のしるし, 旗の色) → 武将の形（render.js の drawBoss 用）
 * 相棒：110×110、足もと (55, 100)。左向き。Art.petTo(g, id, うれしい顔か, x, y, k)・Art.pet(id, うれしい顔か)・Art.petIcon(id)
 */
(function () {
  'use strict';
  var ZB = window.ZB, Art = ZB.Art, T = Art.tools, INK = ZB.Ink, GOLD = '#ffc93c', TAU = Math.PI * 2;
  var ell = T.ell, disc = T.disc, rrect = T.rrect, fillStroke = T.fillStroke, line = T.line;

  function poly(g, p) { g.beginPath(); g.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); }
  function bez(g, p) { g.beginPath(); g.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 6) g.bezierCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5]); g.closePath(); }
  function shape(g, p, c, lw) { bez(g, p); fillStroke(g, c, INK, lw || 9); g.fill(); }
  function cut(g, p, c, lw) { poly(g, p); fillStroke(g, c, INK, lw || 8); g.fill(); }
  function inside(g, p, fn) { g.save(); bez(g, p); g.clip(); fn(); g.restore(); }
  function feet(g, x0, x1, y, c) { ell(g, x0, y, 17, 8, c || INK, INK, 4); ell(g, x1, y, 17, 8, c || INK, INK, 4); }
  function limb(g, p, c, w) { g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[2], p[3], p[4], p[5]); g.strokeStyle = INK; g.lineWidth = w + 8; g.stroke(); g.strokeStyle = c; g.lineWidth = w; g.stroke(); }

  // ------------------------------------------------------------ 顔。(x, y) = 目と目の まん中、s = 大きさ、o = { gap: 目の間, brow: まゆ, dark: 線の色 }
  function face(g, x, y, s, mood, o) {
    var d = (o && o.gap || 21) * s, k = o && o.dark || INK, i, e;
    g.lineCap = g.lineJoin = 'round';
    function arc(cx, r, up) { g.beginPath(); g.arc(cx, y + (up ? r * 0.4 : -r * 0.3), r, (up ? 1.1 : 0.1) * Math.PI, (up ? 1.9 : 0.9) * Math.PI); g.strokeStyle = k; g.lineWidth = 5.6 * s; g.stroke(); }
    if (mood === 'joy') {
      arc(x - d, 10 * s, 1); arc(x + d, 10 * s, 1);
      g.beginPath(); g.arc(x, y + 14 * s, 13 * s, 0.02 * Math.PI, 0.98 * Math.PI); g.closePath(); fillStroke(g, '#a02c44', k, 5 * s); g.fill(); ell(g, x, y + 23 * s, 7 * s, 3.6 * s, '#ff8f9c');
      ell(g, x - d - 13 * s, y + 15 * s, 8 * s, 5 * s, 'rgba(255,110,120,0.55)'); ell(g, x + d + 13 * s, y + 15 * s, 8 * s, 5 * s, 'rgba(255,110,120,0.55)');
      return;
    }
    if (mood === 'ko') {
      for (i = -1; i < 2; i += 2) { e = x + i * d; line(g, e - 8 * s, y - 8 * s, e + 8 * s, y + 8 * s, k, 5.6 * s); line(g, e + 8 * s, y - 8 * s, e - 8 * s, y + 8 * s, k, 5.6 * s); }
      ell(g, x, y + 24 * s, 9 * s, 7 * s, '#a02c44', k, 4 * s);
      return;
    }
    if (mood === 'beh') {                              // べー！：かた目を つぶって、したを出す
      arc(x - d, 9 * s, 1);
      ell(g, x + d, y, 12.5 * s, 14.5 * s, '#ffffff', k, 4 * s); disc(g, x + d + 1 * s, y - 3 * s, 5.6 * s, k); disc(g, x + d - 1 * s, y - 5 * s, 2 * s, '#ffffff');
      g.beginPath(); g.arc(x + d, y + 15 * s, 9 * s, 0.15 * Math.PI, 0.85 * Math.PI); g.strokeStyle = '#e8485a'; g.lineWidth = 4.6 * s; g.stroke();      // あっかんべー の 下まぶた
      line(g, x - d - 12 * s, y - 17 * s, x - d + 9 * s, y - 14 * s, k, 5.6 * s); line(g, x + d - 9 * s, y - 24 * s, x + d + 13 * s, y - 22 * s, k, 5.6 * s);
      g.beginPath(); g.moveTo(x - 17 * s, y + 18 * s); g.quadraticCurveTo(x + 2 * s, y + 28 * s, x + 19 * s, y + 15 * s); g.strokeStyle = k; g.lineWidth = 5 * s; g.stroke();
      g.beginPath(); g.moveTo(x - 9 * s, y + 23 * s); g.lineTo(x - 9 * s, y + 36 * s); g.quadraticCurveTo(x, y + 48 * s, x + 10 * s, y + 36 * s); g.lineTo(x + 10 * s, y + 22 * s); g.quadraticCurveTo(x, y + 27 * s, x - 9 * s, y + 23 * s); g.closePath(); fillStroke(g, '#ff7f92', k, 4.4 * s); g.fill();
      line(g, x + 0.5 * s, y + 28 * s, x + 0.5 * s, y + 37 * s, '#d8485e', 2.6 * s);
      return;
    }
    for (i = -1; i < 2; i += 2) {                      // いたずら：主人公（右）を 横目で見る。口は かた方だけ上がって、きば1本
      e = x + i * d; ell(g, e, y, 12 * s, 14 * s, '#ffffff', k, 4 * s); disc(g, e + 4.4 * s, y + 2 * s, 6.4 * s, k); disc(g, e + 2 * s, y - 1.4 * s, 2.2 * s, '#ffffff');
    }
    if (!(o && o.noBrow)) { line(g, x - d - 13 * s, y - 23 * s, x - d + 12 * s, y - 14 * s, k, 6.4 * s); line(g, x + d + 14 * s, y - 24 * s, x + d - 10 * s, y - 15 * s, k, 6.4 * s); }
    g.beginPath(); g.moveTo(x - 12 * s, y + 24 * s); g.quadraticCurveTo(x + 5 * s, y + 34 * s, x + 21 * s, y + 18 * s); g.strokeStyle = k; g.lineWidth = 5 * s; g.stroke();
    poly(g, [x + 5 * s, y + 28 * s, x + 14 * s, y + 25 * s, x + 11 * s, y + 35 * s]); fillStroke(g, '#ffffff', k, 3 * s); g.fill();
  }

  // ------------------------------------------------------------ 12人
  var CLOUD = [[100, 140, 56], [54, 158, 35], [146, 158, 35], [72, 104, 37], [128, 100, 41]];
  var FOE = {
    // もくすけ：ほっかむりの ふるい どろぼう。大きな ふろしきに 星をつめて かついでいる
    moku: function (g, m) {
      var B = [46, 66, 10, 50, -10, 92, 4, 128, 16, 158, 62, 150, 72, 120, 80, 92, 74, 78, 46, 66];
      shape(g, B, '#3f9a68'); inside(g, B, function () { g.strokeStyle = '#a8e0bc'; g.lineWidth = 4; [[22, 84], [46, 92], [16, 118], [44, 128]].forEach(function (q) { g.beginPath(); g.arc(q[0], q[1], 9, 0.4, 5.2); g.stroke(); }); });
      cut(g, [40, 74, 22, 48, 44, 56, 54, 40, 60, 70], '#3f9a68', 7);
      T.starPath(g, 60, 60, 13, 6); fillStroke(g, '#ffd84a', INK, 5); g.fill();
      feet(g, 76, 128, 200);
      T.blob(g, CLOUD, '#a9aee0', INK, 5.5); g.save(); T.blobPath(g, CLOUD, 0); g.clip(); disc(g, 66, 78, 50, '#cdd2f4'); ell(g, 100, 208, 96, 26, '#8288c0'); g.restore();
      shape(g, [40, 104, 34, 46, 74, 34, 102, 34, 138, 34, 174, 48, 168, 98, 134, 82, 74, 84, 40, 104], '#3f9a68'); g.strokeStyle = '#a8e0bc'; g.lineWidth = 4; [[70, 66], [102, 54], [136, 64]].forEach(function (q) { g.beginPath(); g.arc(q[0], q[1], 9, 0.4, 5.2); g.stroke(); });
      if (m !== 'beh') cut(g, [112, 152, 100, 142, 88, 150, 92, 164, 108, 164], '#3f9a68', 5); else cut(g, [84, 160, 72, 152, 62, 160, 66, 172, 80, 172], '#3f9a68', 5);
      face(g, 116, 116, 1, m);
    },
    // ぴょんきち：足が はやい うさぎモク。はちまきと、せなかの にんじん
    pyon: function (g, m) {
      g.save(); g.translate(46, 122); g.rotate(-0.7); shape(g, [-15, -14, -13, 26, -4, 52, 0, 62, 6, 52, 14, 26, 15, -14, 8, -22, -8, -22, -15, -14], '#ff8a2e', 7); line(g, -8, 6, 4, 4, '#d8641c', 4); line(g, 2, 24, 9, 22, '#d8641c', 4); [[-9, -38], [2, -46], [12, -36]].forEach(function (q) { limb(g, [0, -18, q[0] * 0.5, -30, q[0], q[1]], '#5cb85c', 6); }); g.restore();
      [[70, 88, 46, 10, 60, -18, 92, 74], [118, 78, 132, 0, 160, -14, 148, 84]].forEach(function (q, i) { shape(g, i ? [104, 84, 100, 30, 122, -26, 146, -16, 166, -4, 148, 50, 138, 92] .concat([130, 96, 112, 96, 104, 84]) : [64, 88, 40, 40, 38, -20, 62, -22, 86, -22, 96, 34, 98, 84, 90, 94, 72, 96, 64, 88], '#ffffff'); });
      shape(g, [74, 74, 58, 40, 54, 0, 64, -4, 76, -4, 84, 38, 86, 74, 82, 78, 78, 78, 74, 74], '#ffb0c8', 0.1); shape(g, [114, 74, 116, 36, 128, -6, 138, -2, 148, 6, 136, 48, 128, 76, 124, 80, 116, 80, 114, 74], '#ffb0c8', 0.1);
      feet(g, 74, 132, 198, '#ffffff');
      shape(g, [44, 146, 40, 100, 66, 74, 102, 74, 140, 74, 164, 100, 160, 146, 158, 184, 132, 200, 102, 200, 70, 200, 46, 184, 44, 146], '#ffffff'); inside(g, [44, 146, 40, 100, 66, 74, 102, 74, 140, 74, 164, 100, 160, 146, 158, 184, 132, 200, 102, 200, 70, 200, 46, 184, 44, 146], function () { ell(g, 102, 206, 70, 30, '#dfe4f6'); ell(g, 118, 184, 30, 24, '#ffe6ee'); });
      limb(g, [44, 104, 100, 78, 162, 102], '#e8485a', 11); cut(g, [44, 102, 20, 92, 28, 108, 16, 120, 44, 112], '#e8485a', 6);
      face(g, 118, 132, 0.98, m);
    },
    // つぼりん：つぼの中に かくれている たこモク
    tsubo: function (g, m) {
      var B = [36, 126, 20, 150, 34, 202, 74, 204, 90, 206, 112, 206, 128, 204, 168, 202, 182, 150, 164, 126, 150, 110, 146, 106, 146, 98, 120, 98, 80, 98, 54, 98, 54, 106, 50, 110, 36, 126];
      limb(g, [66, 92, 30, 78, 20, 52], '#c46ad0', 15); limb(g, [136, 92, 174, 84, 182, 54], '#c46ad0', 15); disc(g, 21, 58, 4, '#f0b8f4'); disc(g, 180, 60, 4, '#f0b8f4');
      shape(g, [56, 98, 38, 56, 58, 12, 100, 12, 144, 12, 162, 56, 146, 98, 120, 112, 80, 112, 56, 98], '#c46ad0'); inside(g, [56, 98, 38, 56, 58, 12, 100, 12, 144, 12, 162, 56, 146, 98, 120, 112, 80, 112, 56, 98], function () { disc(g, 74, 30, 26, '#e6a4ee'); });
      face(g, 108, 60, 0.92, m);
      shape(g, B, '#e0944a'); inside(g, B, function () { g.fillStyle = '#b86c2c'; g.fillRect(140, 90, 60, 130); g.fillStyle = '#3aa0a8'; g.fillRect(0, 140, 200, 28); g.strokeStyle = '#e8fbff'; g.lineWidth = 6; g.beginPath(); g.moveTo(10, 156); for (var i = 0; i < 7; i++) g.quadraticCurveTo(22 + i * 28, 134 + (i % 2) * 30, 36 + i * 28, 154); g.stroke(); disc(g, 56, 122, 9, '#ffc890'); });
      rrect(g, 44, 92, 112, 18, 9); fillStroke(g, '#f2b070', INK, 7); g.fill();
      if (m === 'beh' || m === 'joy') face(g, 108, 60, 0.92, m);
    },
    // てるぼう：ふわふわ とんでいる てるてるぼうず
    teru: function (g, m) {
      var B = [58, 96, 40, 140, 22, 168, 14, 190, 28, 196, 38, 182, 50, 192, 62, 208, 76, 190, 90, 194, 106, 210, 120, 190, 134, 194, 150, 206, 160, 186, 180, 190, 172, 162, 154, 136, 144, 96, 120, 84, 80, 84, 58, 96];
      g.globalAlpha = 0.25; ell(g, 100, 212, 50, 6, INK); g.globalAlpha = 1;
      shape(g, B, '#f4f7ff'); inside(g, B, function () { [[60, 110, 40, 200], [92, 104, 82, 204], [124, 104, 132, 204], [148, 116, 170, 200]].forEach(function (q) { line(g, q[0], q[1], q[2], q[3], '#c8d4f4', 6); }); });
      disc(g, 102, 62, 56, INK); disc(g, 102, 62, 51.5, '#ffffff'); g.save(); g.beginPath(); g.arc(102, 62, 51.5, 0, TAU); g.clip(); ell(g, 102, 122, 62, 24, '#dce6fc'); g.restore();
      line(g, 104, 8, 112, -14, INK, 9); line(g, 104, 8, 112, -14, '#e8485a', 4);
      limb(g, [58, 108, 102, 124, 148, 106], '#e8485a', 10); cut(g, [100, 118, 74, 108, 70, 130, 100, 122], '#e8485a', 6); cut(g, [104, 118, 130, 108, 134, 130, 104, 122], '#e8485a', 6); disc(g, 102, 119, 8, INK); disc(g, 102, 119, 4.6, '#ffb0b8');
      [[36, 46], [22, 92], [176, 34]].forEach(function (q) { g.beginPath(); g.moveTo(q[0], q[1] - 15); g.quadraticCurveTo(q[0] + 12, q[1] + 4, q[0], q[1] + 9); g.quadraticCurveTo(q[0] - 12, q[1] + 4, q[0], q[1] - 15); fillStroke(g, '#7cc8ff', INK, 5); g.fill(); });
      face(g, 114, 58, 0.98, m, { gap: 20 });
    },
    // おにぎりまる：いつも おなかが すいている。はしを 刀のように こしに
    onigiri: function (g, m) {
      var B = [100, 22, 122, 22, 138, 54, 158, 92, 184, 142, 186, 186, 156, 194, 128, 200, 72, 200, 44, 194, 14, 186, 16, 142, 42, 92, 62, 54, 78, 22, 100, 22];
      g.save(); g.translate(40, 150); g.rotate(-0.72); rrect(g, -84, -9, 132, 8, 4); fillStroke(g, '#e8485a', INK, 6); g.fill(); rrect(g, -84, 5, 132, 8, 4); fillStroke(g, '#e8485a', INK, 6); g.fill(); g.restore();
      feet(g, 72, 130, 202, '#ffd84a');
      shape(g, B, '#ffffff'); inside(g, B, function () { ell(g, 100, 204, 100, 24, '#dfe4f2'); [[62, 98], [82, 48], [120, 46], [44, 142], [150, 98], [104, 34]].forEach(function (q, i) { g.save(); g.translate(q[0], q[1]); g.rotate(i); ell(g, 0, 0, 7, 3, '#dfe4f2'); g.restore(); }); g.fillStyle = '#26305c'; g.fillRect(56, 148, 92, 60); g.fillStyle = '#3a4880'; g.fillRect(56, 148, 92, 7); });
      line(g, 56, 148, 56, 196, INK, 5); line(g, 148, 148, 148, 196, INK, 5); line(g, 56, 148, 148, 148, INK, 5);
      T.starPath(g, 102, 175, 13, 5.8); g.fillStyle = '#ffd84a'; g.fill();
      limb(g, [160, 140, 186, 142, 190, 118], '#ffffff', 11);
      ell(g, 72, 118, 9, 6, 'rgba(255,120,130,0.6)'); ell(g, 148, 116, 9, 6, 'rgba(255,120,130,0.6)');
      face(g, 110, 100, 0.95, m);
    },
    // どんぐりん：石頭。はっぱの マント
    donguri: function (g, m) {
      var B = [46, 96, 40, 150, 62, 186, 92, 198, 102, 206, 108, 206, 116, 198, 146, 186, 166, 150, 160, 96, 130, 84, 76, 84, 46, 96], C = [28, 92, 24, 40, 62, 18, 102, 18, 144, 18, 184, 40, 178, 92, 172, 108, 34, 108, 28, 92];
      shape(g, [54, 100, 10, 100, -10, 140, -2, 186, 30, 178, 58, 176, 74, 150, 74, 130, 66, 110, 54, 100], '#6cc05a'); line(g, 56, 112, 10, 172, '#3f8a44', 5); line(g, 38, 136, 34, 164, '#3f8a44', 4); line(g, 38, 136, 14, 138, '#3f8a44', 4);
      feet(g, 80, 130, 200, '#7a4a20');
      shape(g, B, '#e0a04c'); inside(g, B, function () { ell(g, 70, 120, 16, 40, '#f4c880'); g.fillStyle = '#b8742c'; g.fillRect(142, 80, 40, 130); });
      shape(g, C, '#8a5424'); inside(g, C, function () { var i, j; for (i = 0; i < 5; i++) for (j = 0; j < 7; j++) { g.beginPath(); g.arc(18 + j * 28 + (i % 2) * 14, 26 + i * 18, 13, 0.1 * Math.PI, 0.9 * Math.PI); g.strokeStyle = '#5e3410'; g.lineWidth = 4; g.stroke(); } disc(g, 70, 40, 14, 'rgba(255,220,170,0.35)'); });
      limb(g, [102, 20, 104, 6, 116, -6], '#8a5424', 10);
      face(g, 112, 128, 0.94, m);
    },
    // かさのすけ：1本足の かさおばけ。げたを ならして はねる
    kasa: function (g, m) {
      var B = [104, 8, 116, 30, 160, 96, 172, 148, 158, 158, 146, 146, 134, 158, 120, 166, 112, 150, 100, 162, 88, 170, 76, 152, 66, 158, 54, 164, 40, 148, 32, 148, 46, 96, 90, 30, 104, 8];
      line(g, 102, 150, 102, 188, INK, 22); line(g, 102, 150, 102, 188, '#ffe2c4', 13);
      cut(g, [70, 188, 138, 188, 138, 198, 126, 198, 126, 208, 114, 208, 114, 198, 94, 198, 94, 208, 82, 208, 82, 198, 70, 198], '#c98a3e', 6); line(g, 94, 188, 102, 178, '#e8485a', 6); line(g, 110, 188, 102, 178, '#e8485a', 6);
      shape(g, B, '#e8553d'); inside(g, B, function () { poly(g, [104, 0, 66, 170, 100, 170]); g.fillStyle = '#ff8a6a'; g.fill(); poly(g, [104, 0, 140, 170, 190, 170]); g.fillStyle = '#b93a2a'; g.fill(); [[74, 160], [101, 166], [134, 160]].forEach(function (q) { line(g, 104, 8, q[0], q[1], INK, 4); }); g.strokeStyle = '#fff3d0'; g.lineWidth = 12; g.beginPath(); g.moveTo(70, 62); g.quadraticCurveTo(104, 76, 140, 62); g.stroke(); });
      line(g, 104, 12, 104, -12, INK, 13); line(g, 104, 10, 104, -10, GOLD, 6);
      limb(g, [52, 122, 22, 112, 10, 88], '#ffe2c4', 11); limb(g, [156, 122, 184, 112, 194, 86], '#ffe2c4', 11);
      ell(g, 108, 116, 45, 32, '#fff3d0', INK, 6); face(g, 110, 108, 0.86, m, { noBrow: 1, gap: 20 });
    },
    // ねこかぶり：いいこの ふりをした、みけねこモク。すずが じまん
    neko: function (g, m) {
      var B = [34, 82, 26, 46, 30, 16, 40, 10, 54, 14, 68, 28, 76, 34, 92, 30, 114, 30, 130, 34, 138, 26, 150, 12, 166, 10, 178, 18, 180, 48, 172, 84, 178, 118, 152, 144, 104, 144, 56, 144, 28, 118, 34, 82];
      limb(g, [46, 176, 2, 176, 14, 128], '#ffffff', 15); limb(g, [12, 146, 8, 138, 14, 126], '#3a3f5c', 15);
      feet(g, 78, 132, 200, '#ffffff'); shape(g, [58, 140, 46, 170, 54, 198, 84, 200, 98, 202, 114, 202, 126, 200, 158, 198, 164, 170, 150, 140, 120, 130, 88, 130, 58, 140], '#ffffff');
      shape(g, B, '#ffffff'); inside(g, B, function () { disc(g, 46, 30, 46, '#ff9f4a'); disc(g, 172, 34, 40, '#3a3f5c'); ell(g, 104, 146, 80, 18, '#e4e8f6'); });
      cut(g, [46, 30, 44, 48, 60, 40], '#ffd0dc', 0.1); cut(g, [164, 28, 166, 46, 150, 40], '#ffd0dc', 0.1); bez(g, B); g.strokeStyle = INK; g.lineWidth = 4.5; g.stroke();
      limb(g, [62, 142, 104, 156, 148, 142], '#e8485a', 9); disc(g, 104, 156, 13, INK); disc(g, 104, 156, 9, GOLD); line(g, 104, 156, 104, 162, INK, 4);
      face(g, 112, 86, 0.96, m); cut(g, [106, 99, 118, 99, 112, 106], '#ff8fa4', 3);
      [[52, 96, 26, 90], [52, 106, 26, 110], [168, 96, 192, 90], [168, 106, 192, 110]].forEach(function (q) { line(g, q[0], q[1], q[2], q[3], INK, 4); });
      limb(g, [150, 160, 180, 156, 178, 128], '#ffffff', 15);
    },
    // だるまっち：ころんでも すぐ おきる
    daruma: function (g, m) {
      var B = [22, 126, 18, 62, 58, 22, 102, 22, 148, 22, 184, 62, 180, 126, 178, 180, 146, 206, 102, 206, 58, 206, 24, 180, 22, 126];
      shape(g, B, '#e23a3a'); inside(g, B, function () { disc(g, 56, 58, 30, '#ff7466'); ell(g, 102, 214, 90, 28, '#a82430'); g.strokeStyle = GOLD; g.lineWidth = 7; [[40, 158, 16], [164, 158, 16]].forEach(function (q) { g.beginPath(); g.arc(q[0], q[1], q[2], 0.6, 5.4); g.stroke(); }); });
      shape(g, [46, 104, 44, 66, 72, 54, 106, 54, 144, 54, 168, 68, 164, 104, 162, 140, 136, 152, 106, 152, 72, 152, 48, 140, 46, 104], '#ffe9cc', 6);
      if (m !== 'joy') { g.save(); g.lineCap = 'round'; [[62, 78, 92, 82], [150, 78, 126, 82]].forEach(function (q) { line(g, q[0], q[1], q[2], q[3], INK, 13); }); g.restore(); }
      face(g, 110, 106, 0.92, m, { noBrow: 1 });
      T.starPath(g, 102, 180, 15, 6.6); fillStroke(g, GOLD, INK, 5); g.fill();
    },
    // ねむりん：ゆめの中でも にげる。ナイトキャップと まくら
    nemu: function (g, m) {
      var B = [34, 130, 28, 78, 62, 52, 102, 52, 144, 52, 176, 80, 170, 130, 174, 180, 148, 204, 102, 204, 56, 204, 30, 180, 34, 130];
      shape(g, B, '#6fa8e8'); inside(g, B, function () { disc(g, 64, 86, 34, '#a4ccfa'); ell(g, 102, 212, 84, 28, '#4a7cc0'); });
      shape(g, [36, 82, 44, 38, 84, 14, 130, 22, 168, 28, 196, 58, 190, 98, 184, 98, 178, 92, 176, 84, 150, 62, 80, 66, 36, 82], '#7a5cd0'); inside(g, [36, 82, 44, 38, 84, 14, 130, 22, 168, 28, 196, 58, 190, 98, 184, 98, 178, 92, 176, 84, 150, 62, 80, 66, 36, 82], function () { [[70, 48], [104, 36], [140, 48], [168, 66]].forEach(function (q) { T.starPath(g, q[0], q[1], 9, 4); g.fillStyle = '#ffe45c'; g.fill(); }); });
      disc(g, 188, 104, 15, INK); disc(g, 188, 104, 10.6, '#ffffff'); limb(g, [36, 86, 100, 58, 178, 84], '#ffffff', 11);
      if (m === 'beh' || m === 'joy' || m === 'ko') face(g, 108, 118, 0.94, m, { noBrow: 1 });
      else { [-20, 20].forEach(function (d) { g.beginPath(); g.arc(108 + d, 116, 12, 0, Math.PI); g.closePath(); fillStroke(g, '#ffffff', INK, 4); g.fill(); disc(g, 111 + d, 121, 5, INK); line(g, 95 + d, 116, 121 + d, 116, INK, 6); }); ell(g, 112, 142, 7, 5.4, '#a02c44', INK, 4); g.beginPath(); g.arc(132, 146, 9, 0, TAU); g.fillStyle = 'rgba(200,236,255,0.85)'; g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke(); }
      g.save(); g.translate(82, 180); g.rotate(-0.1); shape(g, [-44, -14, -40, -24, 38, -26, 44, -16, 50, -2, 50, 14, 42, 20, 34, 28, -36, 28, -44, 20, -50, 10, -50, -4, -44, -14], '#fff6ea', 7); line(g, -28, -8, -28, 12, '#ffc0d0', 5); line(g, 28, -10, 28, 12, '#ffc0d0', 5); g.restore();
      limb(g, [36, 160, 52, 164, 66, 176], '#6fa8e8', 13);
    },
    // はなびまる：頭の どうかせんが いつも パチパチ
    hanabi: function (g, m) {
      var i, a; feet(g, 70, 138, 200, '#ffd84a');
      limb(g, [104, 34, 108, 8, 132, 2], '#c9a070', 7); for (i = 0; i < 8; i++) { a = i * 0.785; line(g, 138 + Math.cos(a) * 9, 0 + Math.sin(a) * 9, 138 + Math.cos(a) * (i % 2 ? 19 : 26), Math.sin(a) * (i % 2 ? 19 : 26), i % 2 ? '#ff6a3c' : '#ffd84a', 6); } disc(g, 138, 0, 9, '#fff6c4');
      disc(g, 104, 118, 84, INK); disc(g, 104, 118, 79, '#2f3a8c'); g.save(); g.beginPath(); g.arc(104, 118, 79, 0, TAU); g.clip();
      for (i = 0; i < 4; i++) { g.beginPath(); g.ellipse(104, 118, 84, 22 + i * 20, 0, 0, TAU); g.strokeStyle = ['#ff5a8a', '#ffd84a', '#4ad0c8', '#ff8a3c'][i]; g.lineWidth = 9; g.stroke(); } disc(g, 62, 70, 20, 'rgba(255,255,255,0.28)'); g.restore();
      ell(g, 110, 118, 56, 42, '#ffe9cc', INK, 7); face(g, 112, 108, 0.94, m);
      limb(g, [28, 134, 2, 126, 0, 100], '#2f3a8c', 13); limb(g, [180, 134, 204, 122, 198, 98], '#2f3a8c', 13);
    },
    // くるくるごま：目が回るほど はやい こま
    koma: function (g, m) {
      var B = [10, 96, 24, 146, 78, 168, 98, 204, 102, 212, 108, 212, 112, 204, 132, 168, 184, 146, 196, 96, 150, 78, 56, 78, 10, 96];
      line(g, 104, 80, 104, 10, INK, 20); line(g, 104, 80, 104, 14, '#c98a3e', 11); rrect(g, 90, 0, 28, 16, 7); fillStroke(g, '#e8553d', INK, 6); g.fill();
      shape(g, B, '#ffb52e'); inside(g, B, function () { g.fillStyle = '#e8485a'; g.fillRect(0, 128, 220, 16); g.fillStyle = '#4ab8d8'; g.fillRect(0, 150, 220, 14); g.fillStyle = '#7a4a20'; g.fillRect(0, 180, 220, 40); });
      ell(g, 104, 88, 94, 30, '#ffd84a', INK, 8); ell(g, 104, 87, 70, 21, '#e8485a'); ell(g, 104, 86, 48, 14, '#ffffff'); line(g, 104, 82, 104, 40, INK, 20); line(g, 104, 84, 104, 40, '#c98a3e', 11);
      ell(g, 110, 126, 52, 30, '#fff3d0', INK, 6); face(g, 112, 119, 0.8, m, { noBrow: m !== 'iji', gap: 20 });
      if (m === 'beh') { g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 6; [[-8, 60], [-14, 104]].forEach(function (q) { g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(q[0] + 30, q[1] + 4); g.stroke(); }); }
    },
  };

  // ------------------------------------------------------------ なかまの育ち（計算の★1〜3）：1 持ち物 → 2 マント → 3 金の かんむりと 光。どの段も、体の形は そのまま
  // hand = 持ち物の位置と かたむき、neck = マントの むすび目 [x, y, 幅の半分]、top = かんむりの下のまん中 [x, y, 大きさ]、cape = マントの色 [外, もよう]
  var GROW = {
    moku: { hand: [170, 176, 0.3], neck: [106, 176, 58], top: [106, 40, 1], cape: ['#e8485a', '#ffd84a'], item: 'kagi' },
    pyon: { hand: [160, 168, 0.32], neck: [102, 180, 46], top: [98, 84, 0.8], cape: ['#3a8cf0', '#ffffff'], item: 'hata' },
    tsubo: { hand: [181, 58, 0.34], neck: [101, 114, 56], top: [100, 18, 0.95], cape: ['#ff9a3c', '#ffe45c'], item: 'fude' },
    teru: { hand: [178, 146, 0.3], neck: [102, 120, 56], top: [102, 14, 0.95], cape: ['#6a5ae0', '#ffe45c'], item: 'kasa' },
    onigiri: { hand: [189, 122, 0.3], neck: [101, 146, 58], top: [100, 32, 0.86], cape: ['#e8485a', '#ffffff'], item: 'shamoji' },
    donguri: { hand: [170, 168, 0.42], neck: [104, 172, 46], top: [103, 28, 1.02], cape: ['#3f9a68', '#ffe45c'], item: 'tsuchi' },
    kasa: { hand: [193, 92, 0.2], neck: [105, 152, 42], top: [104, 20, 0.74], cape: ['#4a3aa8', '#ff9cc4'], item: 'akari' },
    neko: { hand: [182, 134, 0.3], neck: [104, 152, 46], top: [104, 36, 0.98], cape: ['#3ab0c8', '#ffe45c'], item: 'sakana' },
    daruma: { hand: [176, 166, 0.36], neck: [102, 160, 64], top: [102, 28, 1], cape: ['#2f3a8c', '#ffd84a'], item: 'gunbai' },
    nemu: { hand: [186, 178, 0.24], neck: [102, 160, 62], top: [100, 24, 0.92], cape: ['#ff9cc4', '#ffffff'], item: 'tokei' },
    hanabi: { hand: [198, 102, 0.2], neck: [104, 174, 56], top: [92, 40, 0.96], cape: ['#e8362a', '#ffe45c'], item: 'senko' },
    koma: { hand: [172, 154, 0.42], neck: [104, 156, 54], top: [104, 22, 0.72], cape: ['#2fae98', '#ffffff'], item: 'himo' },
  };
  var ITEM = {
    kagi: function (g) { line(g, 0, 8, 0, -58, INK, 17); line(g, 0, 8, 0, -58, GOLD, 8.4); [[-2, 0], [-14, 0]].forEach(function (q) { cut(g, [0, q[0] + 4, 18, q[0] + 4, 18, q[0] - 5, 0, q[0] - 5], GOLD, 5); }); disc(g, 0, -68, 24, INK); disc(g, 0, -68, 19, GOLD); disc(g, 0, -68, 10.6, INK); T.starPath(g, 0, -67, 8, 3.6); g.fillStyle = '#fff6c4'; g.fill(); },
    hata: function (g) { line(g, 0, 14, 0, -88, INK, 11); line(g, 0, 14, 0, -88, '#c98a3e', 5); cut(g, [3, -86, 58, -78, 44, -62, 58, -44, 3, -38], '#ff8a2e', 6); T.starPath(g, 24, -61, 12, 5.4); g.fillStyle = '#ffffff'; g.fill(); disc(g, 0, -90, 7, INK); disc(g, 0, -90, 4, GOLD); },
    fude: function (g) { line(g, 0, 22, 0, -40, INK, 14); line(g, 0, 22, 0, -40, '#a5302e', 7); cut(g, [-10, -38, 10, -38, 12, -52, -12, -52], GOLD, 5); g.beginPath(); g.moveTo(-14, -52); g.quadraticCurveTo(-16, -74, 0, -96); g.quadraticCurveTo(16, -74, 14, -52); g.closePath(); fillStroke(g, '#fffbea', INK, 6); g.fill(); g.beginPath(); g.moveTo(-9, -74); g.quadraticCurveTo(-4, -86, 0, -94); g.quadraticCurveTo(6, -86, 10, -74); g.quadraticCurveTo(2, -68, -9, -74); g.fillStyle = '#c46ad0'; g.fill(); },
    kasa: function (g) { line(g, 0, 16, 0, -70, INK, 10); line(g, 0, 16, 0, -70, '#ffffff', 4); g.beginPath(); g.arc(0, 18, 0.1, 0, 0.1); shape(g, [-46, -48, -44, -88, -18, -102, 0, -102, 18, -102, 44, -88, 46, -48, 36, -58, 24, -58, 16, -48, 8, -58, -8, -58, -16, -48, -24, -58, -36, -58, -46, -48], '#5ac0f0', 6); line(g, 0, -100, -16, -51, INK, 3); line(g, 0, -100, 16, -51, INK, 3); disc(g, 0, -104, 6, INK); disc(g, 0, -104, 3, GOLD); },
    shamoji: function (g) { line(g, 0, 18, 0, -40, INK, 17); line(g, 0, 18, 0, -40, '#e0a860', 9); ell(g, 0, -64, 23, 32, '#e0a860', INK, 6); ell(g, -6, -72, 8, 13, '#f4d09a'); T.starPath(g, 1, -60, 12, 5.4); fillStroke(g, '#e8485a', INK, 3.4); g.fill(); },
    tsuchi: function (g) { line(g, 0, 18, 0, -56, INK, 15); line(g, 0, 18, 0, -56, '#a5642e', 7.4); rrect(g, -36, -88, 72, 38, 9); fillStroke(g, '#c98a3e', INK, 6.4); g.fill(); g.fillStyle = '#e8b468'; g.fillRect(-30, -83, 60, 8); rrect(g, -42, -84, 13, 30, 5); fillStroke(g, GOLD, INK, 5); g.fill(); rrect(g, 29, -84, 13, 30, 5); fillStroke(g, GOLD, INK, 5); g.fill(); },
    akari: function (g) { line(g, 0, 18, 0, -62, INK, 10); line(g, 0, 18, 0, -62, '#8a5a2a', 4.6); line(g, 0, -62, 26, -62, INK, 10); line(g, 0, -62, 26, -62, '#8a5a2a', 4.6); g.globalAlpha = 0.5; disc(g, 28, -28, 34, '#ffe98a'); g.globalAlpha = 1; ell(g, 28, -28, 20, 24, '#ffb03a', INK, 5.4); ell(g, 28, -28, 9, 15, '#fff6c4'); rrect(g, 17, -56, 22, 8, 3); fillStroke(g, '#e8485a', INK, 4); g.fill(); rrect(g, 17, -7, 22, 8, 3); fillStroke(g, '#e8485a', INK, 4); g.fill(); },
    sakana: function (g) { line(g, 0, 18, 0, -44, INK, 10); line(g, 0, 18, 0, -44, '#c98a3e', 4.6); g.save(); g.translate(0, -62); g.rotate(-0.3); cut(g, [22, 0, 48, -17, 41, 0, 48, 17], '#5aa8e8', 5.4); ell(g, 0, 0, 31, 20, '#5aa8e8', INK, 6); ell(g, -4, 7, 23, 10, '#dff2ff'); disc(g, -16, -4, 5, '#ffffff'); disc(g, -17, -4, 2.8, INK); g.beginPath(); g.arc(4, 0, 10, -1.1, 1.1); g.strokeStyle = '#2f78b8'; g.lineWidth = 3.4; g.stroke(); g.restore(); },
    gunbai: function (g) { line(g, 0, 20, 0, -30, INK, 13); line(g, 0, 20, 0, -30, '#5a3a20', 6); shape(g, [0, -98, 18, -100, 36, -88, 26, -66, 38, -46, 18, -28, 0, -32, -18, -28, -38, -46, -26, -66, -36, -88, -18, -100, 0, -98], '#ffd84a', 6); disc(g, 0, -66, 16, INK); disc(g, 0, -66, 12, '#e8362a'); },
    tokei: function (g) { [[-20, -78], [20, -78]].forEach(function (q) { disc(g, q[0], q[1], 14, INK); disc(g, q[0], q[1], 9.4, '#ffc93c'); }); line(g, -18, -16, -26, -4, INK, 9); line(g, 18, -16, 26, -4, INK, 9); disc(g, 0, -46, 36, INK); disc(g, 0, -46, 30, '#ff7a9c'); disc(g, 0, -46, 22, '#ffffff'); line(g, 0, -46, 0, -60, INK, 5); line(g, 0, -46, 10, -40, INK, 5); line(g, 0, -86, 0, -94, INK, 8); disc(g, 0, -92, 7, INK); },
    senko: function (g) { var i, a; line(g, 0, 16, 0, -46, INK, 9); line(g, 0, 16, 0, -46, '#ff9cc4', 4); for (i = 0; i < 12; i++) { a = i * 0.5236; line(g, Math.cos(a) * 11, -66 + Math.sin(a) * 11, Math.cos(a) * (i % 2 ? 24 : 36), -66 + Math.sin(a) * (i % 2 ? 24 : 36), i % 3 ? '#ffe45c' : '#ff7a4a', 5.4); } disc(g, 0, -66, 12, '#ffb03a'); disc(g, 0, -66, 7, '#fffbe0'); },
    himo: function (g) { line(g, 0, 18, 0, -22, INK, 15); line(g, 0, 18, 0, -22, '#a5302e', 7.4); [INK, '#fff3d0'].forEach(function (c, i) { g.beginPath(); g.moveTo(0, -24); g.bezierCurveTo(6, -64, 56, -56, 46, -28); g.bezierCurveTo(38, -8, 12, -22, 22, -46); g.bezierCurveTo(32, -74, 66, -84, 52, -104); g.strokeStyle = c; g.lineWidth = i ? 5.4 : 12; g.stroke(); }); disc(g, 52, -106, 9, INK); disc(g, 52, -106, 5.4, GOLD); },
  };
  function capeBack(g, q, gold) {                                  // マント：体の うしろに ふくらむ
    var x = q.neck[0], y = q.neck[1], w = q.neck[2], B = [x - w + 4, y - 26, x - w - 20, y + 4, x - w - 46, 176, x - w - 50, 200, x - w - 30, 194, x - w - 16, 200, x - w - 2, 210, x - 20, 200, x + 20, 200, x + w + 2, 210, x + w + 16, 200, x + w + 28, 194, x + w + 46, 200, x + w + 42, 176, x + w + 18, y + 4, x + w - 4, y - 26, x + 20, y - 40, x - 20, y - 40, x - w + 4, y - 26];
    shape(g, B, q.cape[0], 7); inside(g, B, function () { [[x - w - 26, 176], [x + w + 24, 176], [x - w - 8, 142], [x + w + 8, 142]].forEach(function (p) { T.starPath(g, p[0], p[1], 9, 4); g.fillStyle = q.cape[1]; g.fill(); }); });
    if (gold) { g.beginPath(); g.moveTo(x - w - 47, 194); g.quadraticCurveTo(x - w - 26, 188, x - w - 10, 200); g.moveTo(x + w + 43, 194); g.quadraticCurveTo(x + w + 24, 188, x + w + 10, 200); g.strokeStyle = GOLD; g.lineWidth = 7; g.stroke(); }
  }
  function capeFront(g, q) {                                       // むすび目：ふちの ひもと、星の とめ金
    var x = q.neck[0], y = q.neck[1], w = q.neck[2];
    limb(g, [x - w, y - 10, x, y + 14, x + w, y - 10], q.cape[0], 8); T.starPath(g, x, y + 3, 14, 6.4); fillStroke(g, GOLD, INK, 5); g.fill();
  }
  function crownAt(g, x, y, k) {
    g.save(); g.translate(x, y); g.scale(k, k); g.rotate(0.05);
    cut(g, [-34, 8, -40, -26, -20, -10, 0, -42, 20, -10, 40, -26, 34, 8], GOLD, 7); g.save(); poly(g, [-34, 8, -40, -26, -20, -10, 0, -42, 20, -10, 40, -26, 34, 8]); g.clip(); g.fillStyle = '#fff0a8'; g.fillRect(-44, -44, 26, 60); g.fillStyle = '#d8901c'; g.fillRect(-44, 1, 90, 9); g.restore();
    [[-40, -28, '#4ad0e8'], [0, -45, '#ff5a8a'], [40, -28, '#4ad0e8']].forEach(function (q) { disc(g, q[0], q[1], 8, INK); disc(g, q[0], q[1], 5, q[2]); }); disc(g, 0, -8, 7.4, INK); disc(g, 0, -8, 4.8, '#e8362a'); g.restore();
  }
  function shine(g) { var i, a; g.globalAlpha = 0.24; disc(g, 100, 112, 126, '#fff6c0'); disc(g, 100, 112, 104, '#fff6c0'); g.globalAlpha = 0.8; g.fillStyle = '#ffe45c'; g.beginPath(); for (i = 0; i < 12; i++) { a = i * 0.5236 + 0.2; g.moveTo(100 + Math.cos(a - 0.1) * 96, 112 + Math.sin(a - 0.1) * 96); g.lineTo(100 + Math.cos(a) * 146, 112 + Math.sin(a) * 146); g.lineTo(100 + Math.cos(a + 0.1) * 96, 112 + Math.sin(a + 0.1) * 96); } g.fill(); g.globalAlpha = 1; }
  // いまの育ち（id → 段）。home.js・game.js・result.js が入れる。stage を わたさない「なかま（joy）」の絵は、これを見る
  Art.grow = {};
  function stageOf(id, mood, stage) { return stage != null ? stage | 0 : mood === 'joy' ? Art.grow[id] | 0 : 0; }

  function drawFoe(g, id, mood, st) {
    var q = GROW[id] || GROW.moku;
    g.lineCap = g.lineJoin = 'round';
    if (st > 2) shine(g);
    ell(g, 100, 208, 74, 8, 'rgba(22,24,72,0.3)');
    if (st > 1) capeBack(g, q, st > 2);
    (FOE[id] || FOE.moku)(g, mood || 'iji');
    g.lineCap = g.lineJoin = 'round';
    if (st > 1) capeFront(g, q);
    if (st > 0) { g.save(); g.translate(q.hand[0], q.hand[1]); g.rotate(q.hand[2]); ITEM[q.item](g); g.restore(); }
    if (st > 2) crownAt(g, q.top[0], q.top[1], q.top[2]);
  }
  // 絵のまわりの余白（耳・ふろしき・花火が はみ出すぶん。育った子は 持ち物と かんむりの分も）
  var PX = 34, PY = 40, GX = 62, GY = 74, cache = {}, keys = [], banners = {};
  Art.foe = function (id, mood, stage) {
    var st = stageOf(id, mood, stage), k = id + '|' + (mood || 'iji') + st, px = st ? GX : PX, py = st ? GY : PY;
    if (cache[k]) return cache[k];
    keys.push(k); while (keys.length > 16) delete cache[keys.shift()];
    return (cache[k] = T.sprite(200 + px * 2, 220 + py, 100 + px, 206 + py, function (g) { g.translate(px, py); drawFoe(g, id, mood, st); }, 1.5));
  };
  Art.resetFoe = function () { cache = {}; keys.length = 0; banners = {}; pets = {}; };
  // 図鑑・地図：小さな Canvas に じかに描く。shade を渡すと、その色の かげ絵（まだ会っていない相手）
  Art.foeTo = function (g, id, mood, x, y, k, shade, stage) {
    var s, st = stageOf(id, mood, stage);
    if (shade) {
      s = T.sprite(200 + GX * 2, 220 + GY, 100 + GX, 206 + GY, function (q) { q.translate(GX, GY); drawFoe(q, id, mood, Math.min(st, 2)); if (st > 2) crownAt(q, GROW[id].top[0], GROW[id].top[1], GROW[id].top[2]); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = shade; q.fillRect(0, 0, 999, 999); }, 1);
      Art.put(g, s, x, y, k); return;
    }
    g.save(); g.translate(x, y); g.scale(k, k); g.translate(-100, -206); drawFoe(g, id, mood, st); g.restore();
  };
  // 武将の形にする（render.js の drawBoss が使う）：よろいは無い。旗つき
  Art.foeBoss = function (id, mark, flag) {
    return { base: Art.foe(id, 'iji'), ko: null, plates: [], plateAt: [], banner: Art.bannerOf('nige', mark, flag), foe: id };
  };

  // ============================================================ 相棒（ついてくる小さい生きもの）
  function petEyes(g, x, y, d, joy) {
    if (joy) { [-d, d].forEach(function (q) { g.beginPath(); g.arc(x + q, y + 2, 5, 1.1 * Math.PI, 1.9 * Math.PI); g.strokeStyle = INK; g.lineWidth = 3.4; g.stroke(); }); g.beginPath(); g.arc(x, y + 7, 5, 0, Math.PI); g.closePath(); fillStroke(g, '#a02c44', INK, 2.6); g.fill(); } else {
      [-d, d].forEach(function (q) { ell(g, x + q, y, 3.8, 5, INK); disc(g, x + q - 1.2, y - 1.8, 1.5, '#ffffff'); }); g.beginPath(); g.arc(x, y + 6, 3.4, 0.1 * Math.PI, 0.9 * Math.PI); g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke();
    }
    ell(g, x - d - 7, y + 7, 4, 2.6, 'rgba(255,110,120,0.55)'); ell(g, x + d + 7, y + 7, 4, 2.6, 'rgba(255,110,120,0.55)');
  }
  var PETS = {
    // ちびモク：頭に 星の あんてな
    moku: function (g, joy) {
      var C = [[55, 66, 25], [32, 74, 16], [78, 74, 16], [42, 50, 17], [69, 49, 18]];
      limb(g, [56, 34, 54, 22, 60, 16], '#ffffff', 3); T.starPath(g, 62, 11, 11, 5); fillStroke(g, '#ffd84a', INK, 4); g.fill();
      ell(g, 44, 92, 8, 4.4, INK); ell(g, 68, 92, 8, 4.4, INK);
      T.blob(g, C, '#ffffff', INK, 4); g.save(); T.blobPath(g, C, 0); g.clip(); ell(g, 55, 96, 46, 13, '#d4ddfa'); g.restore(); petEyes(g, 50, 60, 10, joy);
    },
    // こねこ：首に すず
    neko: function (g, joy) {
      limb(g, [76, 86, 104, 84, 98, 56], '#ffb35c', 8);
      bez(g, [38, 66, 30, 84, 34, 96, 44, 97, 52, 98, 66, 98, 74, 97, 86, 94, 86, 78, 76, 64, 66, 58, 48, 58, 38, 66]); fillStroke(g, '#ffb35c', INK, 6); g.fill(); ell(g, 52, 84, 11, 12, '#fff6ea'); ell(g, 46, 96, 7, 4.4, '#fff6ea', INK, 3); ell(g, 64, 96, 7, 4.4, '#fff6ea', INK, 3);
      cut(g, [28, 34, 26, 6, 46, 20], '#ffb35c', 6); cut(g, [82, 34, 86, 6, 64, 20], '#ffb35c', 6); poly(g, [32, 26, 31, 14, 40, 21]); g.fillStyle = '#ffd0dc'; g.fill(); poly(g, [79, 26, 81, 14, 70, 21]); g.fill();
      ell(g, 55, 42, 32, 26, '#ffb35c', INK, 6); ell(g, 55, 42, 32, 26, '#ffb35c'); ell(g, 49, 54, 15, 10, '#fff6ea'); [[55, 18, 55, 28], [46, 20, 48, 28], [64, 20, 62, 28]].forEach(function (q) { line(g, q[0], q[1], q[2], q[3], '#d8782c', 4); });
      petEyes(g, 49, 43, 12, joy); cut(g, [46, 49, 52, 49, 49, 53], '#ff8fa4', 2); limb(g, [38, 68, 54, 76, 72, 67], '#e8485a', 4); disc(g, 54, 73, 6, INK); disc(g, 54, 73, 3.8, GOLD);
    },
    // ことり：まるい ひよこ色。ぱたぱた とぶ
    tori: function (g, joy) {
      cut(g, [80, 56, 104, 42, 98, 58, 106, 66, 82, 68], '#ffb52e', 5);
      ell(g, 55, 56, 32, 30, '#ffe45c', INK, 6); ell(g, 55, 56, 32, 30, '#ffe45c'); ell(g, 48, 72, 19, 12, '#fff8d0'); cut(g, [50, 26, 46, 8, 56, 18, 64, 6, 62, 26], '#ffb52e', 5);
      shape(g, joy ? [66, 54, 78, 26, 102, 14, 100, 34, 98, 50, 84, 64, 68, 64] : [64, 52, 82, 44, 100, 52, 98, 64, 92, 76, 72, 76, 64, 64], '#ffc93c', 5);
      petEyes(g, 44, 50, 11, joy); cut(g, [26, 54, 10, 59, 26, 65], '#ff8a2e', 4); line(g, 48, 88, 46, 97, INK, 5); line(g, 62, 88, 62, 97, INK, 5);
    },
    // ちびりゅう：小さな はねと つの。口から ぽっと 火
    ryu: function (g, joy) {
      limb(g, [74, 86, 106, 92, 100, 66], '#5cc8a0', 10); cut(g, [100, 68, 90, 52, 110, 54], '#ffd84a', 4);
      shape(g, [64, 52, 78, 22, 104, 18, 100, 30, 106, 36, 96, 44, 98, 52, 88, 58, 76, 64, 64, 62], '#a07ce8', 5);
      shape(g, [38, 64, 28, 82, 32, 97, 46, 97, 54, 98, 66, 98, 74, 97, 86, 94, 84, 74, 74, 62, 64, 56, 48, 56, 38, 64], '#5cc8a0', 6); ell(g, 50, 84, 12, 13, '#fff3c4'); line(g, 42, 80, 58, 80, '#e8cc88', 3); line(g, 42, 87, 58, 87, '#e8cc88', 3); ell(g, 44, 97, 8, 4.4, '#5cc8a0', INK, 3); ell(g, 66, 97, 8, 4.4, '#5cc8a0', INK, 3);
      cut(g, [38, 18, 32, -2, 50, 12], '#ffd84a', 4.6); cut(g, [66, 14, 78, -4, 80, 18], '#ffd84a', 4.6);
      shape(g, [22, 42, 14, 58, 20, 66, 36, 66, 66, 68, 88, 56, 86, 36, 84, 14, 66, 8, 52, 10, 34, 10, 26, 24, 22, 42], '#5cc8a0', 6); ell(g, 30, 54, 13, 8, '#a8ecd0'); disc(g, 23, 50, 1.8, INK); disc(g, 32, 49, 1.8, INK);
      petEyes(g, 50, 36, 13, joy); if (joy) { g.save(); g.translate(8, 56); g.rotate(-1.5); g.scale(0.5, 0.42); Art.put(g, Art.flameR, 0, 6, 1); g.restore(); }
    },
    // ひのこ：青白い ほのおの こども（かっこいい）
    hinoko: function (g, joy) {
      g.globalAlpha = 0.35; disc(g, 55, 60, 44, '#8fd8ff'); g.globalAlpha = 1;
      shape(g, [55, 98, 22, 98, 14, 72, 26, 52, 32, 42, 34, 34, 32, 22, 46, 28, 50, 34, 52, 40, 58, 28, 58, 12, 50, -4, 78, 6, 92, 32, 88, 48, 94, 46, 96, 40, 96, 34, 108, 62, 96, 98, 55, 98], '#3a8cf0', 6);
      shape(g, [55, 95, 34, 95, 28, 78, 36, 66, 42, 58, 46, 56, 48, 48, 56, 54, 58, 60, 60, 64, 66, 56, 70, 50, 72, 42, 86, 62, 82, 95, 55, 95], '#c8f0ff', 0.1);
      petEyes(g, 52, 74, 11, joy);
    },
    // ---- 強敵の品（2つ）。ちびパンダ：竹の葉を もぐもぐ
    panda: function (g, joy) {
      disc(g, 30, 22, 12, INK); disc(g, 78, 20, 12, INK); disc(g, 30, 22, 5, '#5a5f8a'); disc(g, 78, 20, 5, '#5a5f8a');
      shape(g, [34, 66, 26, 84, 32, 98, 46, 98, 52, 99, 64, 99, 72, 98, 86, 96, 84, 78, 76, 64, 66, 58, 46, 58, 34, 66], '#ffffff', 6); ell(g, 38, 96, 12, 7, INK); ell(g, 72, 96, 12, 7, INK); limb(g, [36, 70, 18, 74, 22, 60], INK, 7); limb(g, [76, 70, 90, 78, 84, 88], INK, 8);
      ell(g, 54, 42, 36, 28, '#ffffff', INK, 6); ell(g, 54, 42, 36, 28, '#ffffff'); ell(g, 38, 42, 9.4, 11, INK); ell(g, 66, 42, 9.4, 11, INK);
      if (joy) { [38, 66].forEach(function (x) { g.beginPath(); g.arc(x, 45, 5, 1.1 * Math.PI, 1.9 * Math.PI); g.strokeStyle = '#ffffff'; g.lineWidth = 3.4; g.stroke(); }); g.beginPath(); g.arc(52, 53, 5.4, 0, Math.PI); g.closePath(); fillStroke(g, '#a02c44', INK, 2.6); g.fill(); } else { [38, 66].forEach(function (x) { disc(g, x, 42, 4.6, '#ffffff'); disc(g, x - 0.8, 42.6, 2.8, INK); }); g.beginPath(); g.arc(52, 53, 4, 0.1 * Math.PI, 0.9 * Math.PI); g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke(); }
      ell(g, 52, 50, 4, 2.8, INK); ell(g, 26, 53, 4.6, 3, 'rgba(255,110,120,0.55)'); ell(g, 80, 53, 4.6, 3, 'rgba(255,110,120,0.55)');
      line(g, 26, 64, 6, 34, INK, 8); line(g, 26, 64, 6, 34, '#5cb04a', 4); [[6, 34, -10, -0.7], [12, 42, 12, 0.5]].forEach(function (q) { g.save(); g.translate(q[0], q[1]); g.rotate(q[3]); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-7, -12, 0, -24); g.quadraticCurveTo(7, -12, 0, 0); fillStroke(g, '#7cd060', INK, 4); g.fill(); g.restore(); });
    },
    // 雷の子：小さい 黒雲に のって、せなかに たいこの輪。とらの パンツ
    raijin: function (g, joy) {
      var i, a, C = [[54, 92, 17], [32, 95, 13], [78, 95, 13], [44, 84, 12], [66, 84, 12]];
      g.beginPath(); g.arc(55, 50, 38, Math.PI * 0.94, Math.PI * 2.06); g.strokeStyle = INK; g.lineWidth = 8; g.stroke(); g.strokeStyle = GOLD; g.lineWidth = 3.6; g.stroke(); for (i = 0; i < 5; i++) { a = Math.PI * (1.0 + i * 0.25); disc(g, 55 + Math.cos(a) * 38, 50 + Math.sin(a) * 38, 10.4, INK); disc(g, 55 + Math.cos(a) * 38, 50 + Math.sin(a) * 38, 7.6, '#e8553d'); disc(g, 55 + Math.cos(a) * 38, 50 + Math.sin(a) * 38, 4.4, '#fff3d0'); }
      T.blob(g, C, '#5a62b8', INK, 4); disc(g, 40, 84, 6, '#8a94e0');
      shape(g, [40, 60, 36, 74, 40, 86, 54, 86, 70, 86, 74, 74, 70, 60, 62, 56, 48, 56, 40, 60], '#ffe2c4', 5); cut(g, [38, 72, 72, 72, 73, 87, 37, 87], '#ffc93c', 4.6); [[44, 74, 47, 84], [54, 74, 54, 85], [64, 74, 61, 84]].forEach(function (q) { line(g, q[0], q[1], q[2], q[3], INK, 3.4); });
      if (joy) { limb(g, [40, 64, 24, 58, 22, 42], '#ffe2c4', 6); limb(g, [70, 64, 86, 58, 88, 42], '#ffe2c4', 6); } else { limb(g, [40, 64, 28, 70, 32, 78], '#ffe2c4', 6); limb(g, [70, 64, 82, 70, 78, 78], '#ffe2c4', 6); }
      ell(g, 55, 40, 25, 22, '#ffe2c4', INK, 5.4); ell(g, 55, 40, 25, 22, '#ffe2c4');
      T.blob(g, [[34, 28, 9], [45, 20, 10], [58, 17, 10], [71, 22, 10], [78, 32, 8]], '#ffd23c', INK, 3.4); cut(g, [50, 12, 53, -8, 62, 11], '#fff6e0', 4.4);
      petEyes(g, 50, 40, 9, joy); poly(g, [92, 60, 82, 76, 90, 76, 84, 92, 102, 70, 92, 71, 98, 60]); fillStroke(g, '#ffe45c', INK, 3.6); g.fill();
    },
  };
  var pets = {};
  function drawPet(g, id, joy) { g.lineCap = g.lineJoin = 'round'; (PETS[id] || PETS.moku)(g, joy); }
  Art.pet = function (id, joy) { var k = id + (joy ? '+' : ''); return pets[k] || (pets[k] = T.sprite(130, 124, 65, 112, function (g) { g.translate(10, 12); drawPet(g, id, joy); })); };
  Art.petTo = function (g, id, joy, x, y, k) { Art.put(g, Art.pet(id, joy), x, y, k); };
  Art.petIcon = function (id) { id = Art.real('p', id); return id === 'none' ? T.sprite(80, 72, 40, 36, function (g) { g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 4; g.beginPath(); g.arc(40, 36, 15, 0, TAU); g.stroke(); }) : T.sprite(130, 124, 65, 62, function (g) { g.translate(10, 12); drawPet(g, id, true); }); };
  Art.petFly = { tori: 1, ryu: 1, hinoko: 1, raijin: 1 };          // 空中を ついてくる相棒
})();
