/*
 * ズバッと！ほしがえし — 主人公「ほしまもり」と武将の絵（art.js の続き）
 * 主人公は左向き（敵は左から来る）。体・武器（流れ星の大筆）は別のスプライトで、武器だけ回して振る。
 * マフラーと そで は render.js が毎フレーム線で描く。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art;
  var T = Art.tools;
  var INK = ZB.Ink;
  var ell = T.ell, disc = T.disc, rrect = T.rrect, fillStroke = T.fillStroke, line = T.line, circ = T.circ;
  var SKIN = '#ffe2c4';
  var HAIR = '#232a66';
  var GOLD = '#ffc93c';

  function poly(g, pts) {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
  }

  // 主人公の目：藍の だ円の上を まっすぐ切り、白い光を2つ（大きいのと小さいの）
  function eye(g, x, y) {
    g.save();
    g.beginPath(); g.rect(x - 7, y - 4.6, 14, 13); g.clip();
    ell(g, x, y, 4.5, 6.8, INK);
    g.restore();
    disc(g, x - 1.3, y - 1.7, 1.7, '#ffffff');
    disc(g, x + 1.4, y + 3.2, 0.9, '#9fb4ff');
  }

  // ------------------------------------------------------------ 主人公（150×150、足もと 75,142。頭の上に かぶと飾りのぶんの余白を足して使う）
  // scarf = マフラーの色、orn = かぶと飾り（'none' | 'mikazuki' | 'hoshi' | 'tsuno' | 'kanmuri'）
  function drawHero(g, col, scarf, orn) {
    ell(g, 73, 142, 50, 6.5, 'rgba(22,24,72,0.3)');
    // 足（白いたび と ぞうり）。前の足（左＝敵のほう）をふみ出した かまえ
    ell(g, 43, 137.5, 15, 4.2, INK);
    ell(g, 105, 137.5, 15, 4.2, INK);
    ell(g, 44, 134.5, 13, 6.2, '#f6f2e4', INK, 3);
    ell(g, 104, 134.5, 13, 6.2, '#f6f2e4', INK, 3);
    // はかま（前の足は明るく、うしろの足は かげの色：切り絵の2色）
    poly(g, [56, 93, 96, 93, 119, 130, 91, 130, 79, 112, 66, 130, 30, 130]);
    fillStroke(g, '#2f3780', INK, 5.6); g.fill();
    poly(g, [79, 112, 88, 96, 96, 93, 119, 130, 91, 130]);
    g.fillStyle = '#262d6c'; g.fill();
    line(g, 62, 99, 47, 127, '#4852aa', 2);
    line(g, 71, 99, 62, 127, '#4852aa', 2);
    line(g, 92, 99, 104, 127, '#3a438f', 2);
    // うしろの そで（そで口に白い山形）
    poly(g, [94, 68, 117, 76, 114, 95, 96, 91]);
    fillStroke(g, col.lo, INK, 5.6); g.fill();
    poly(g, [110.5, 74, 117, 76, 114, 95, 107.5, 93.5, 111, 89, 106.5, 84.5, 110.5, 80, 106.5, 77]);
    g.fillStyle = '#ffffff'; g.fill();
    // はっぴ（うしろ側に かげの色）
    poly(g, [53, 66, 99, 66, 103, 100, 51, 100]);
    fillStroke(g, col.main, INK, 5.6); g.fill();
    poly(g, [88, 66, 99, 66, 103, 100, 91, 100]);
    g.fillStyle = col.lo; g.fill();
    poly(g, [63, 66, 76, 88, 89, 66, 83, 66, 76, 78, 69, 66]);       // えり
    g.fillStyle = '#ffffff'; g.fill();
    T.starPath(g, 60.5, 80, 5.2, 2.3); g.fillStyle = '#ffffff'; g.fill();    // むねの星じるし
    rrect(g, 51.5, 89, 51, 8.5, 3);                                  // おび
    fillStroke(g, GOLD, INK, 4.4); g.fill();
    g.fillStyle = '#c98a1e'; g.fillRect(91, 90.2, 10, 6.2);
    // 頭
    g.beginPath(); circ(g, 72, 41, 30);
    fillStroke(g, SKIN, INK, 6); g.fill();
    // かみ（とがった前がみ＋うしろで結んだ たば）
    g.beginPath();
    g.moveTo(98, 20); g.quadraticCurveTo(124, 4, 136, 22); g.quadraticCurveTo(122, 22, 114, 36); g.quadraticCurveTo(106, 30, 98, 31);
    g.closePath(); fillStroke(g, HAIR, INK, 6); g.fill();
    g.beginPath();
    g.moveTo(41, 42); g.quadraticCurveTo(37, 7, 73, 7); g.quadraticCurveTo(108, 7, 104, 50);
    g.lineTo(97, 39); g.lineTo(92, 53); g.lineTo(84, 37); g.lineTo(73, 34); g.lineTo(66, 43); g.lineTo(60, 31); g.lineTo(51, 41); g.lineTo(46, 33);
    g.closePath(); fillStroke(g, HAIR, INK, 6); g.fill();
    // かみの つや（切り絵の明るい面）
    g.beginPath(); g.moveTo(47, 24); g.quadraticCurveTo(58, 9.5, 79, 10.5); g.quadraticCurveTo(62, 14, 54, 25); g.closePath();
    g.fillStyle = '#3d48a8'; g.fill();
    // はちまき（白い帯と金の星の板。うしろで結んで、たばの根もとに金の玉）
    g.beginPath(); g.moveTo(40.5, 31.5); g.quadraticCurveTo(70, 15.5, 104, 27.5);
    g.strokeStyle = INK; g.lineWidth = 10.4; g.lineCap = 'butt'; g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = 5.6; g.stroke();
    g.lineCap = 'round';
    T.starPath(g, 59, 24.2, 7.2, 3.2);
    fillStroke(g, GOLD, INK, 3.6); g.fill();
    disc(g, 100, 25, 5.4, INK); disc(g, 100, 25, 3.2, GOLD);
    // 顔（きりっと：上まぶたを まっすぐ切った目、太いまゆ、口もとは少しだけ上がる）
    eye(g, 55.5, 47.5); eye(g, 77.5, 47.5);
    line(g, 46.5, 37.2, 60.5, 41.2, INK, 3.4);
    line(g, 87.5, 37.6, 73, 41.2, INK, 3.4);
    g.beginPath(); g.moveTo(60.5, 59.2); g.quadraticCurveTo(65, 61.2, 70, 57.6);
    g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke();
    ell(g, 46.5, 55.5, 4.2, 2.4, 'rgba(255,150,140,0.6)');
    // くびに まいたマフラー（なびく部分は render.js）
    ell(g, 76, 69, 23, 8, scarf || col.scarf, INK, 3);
    drawOrnament(g, orn, 66, 9);
  }

  // なびくマフラー：点の鎖（pts = [{x, y}…]）を「帯」にして描く。つけ根は細く、すぐ広がって、先は二またに割れる（切り絵の はちまき・マフラーの形）。
  // 毎フレーム呼ばれる（戦場の主人公）。パスは1本・点は 20 こほど
  var rbL = [], rbR = [];
  Art.ribbon = function (g, pts, k, col) {
    var n = pts.length, i, p, q, dx, dy, d, w;
    if (n < 3) return;
    for (i = 0; i < n; i++) {
      p = pts[i ? i - 1 : 0]; q = pts[i < n - 1 ? i + 1 : n - 1];
      dx = q.x - p.x; dy = q.y - p.y; d = Math.sqrt(dx * dx + dy * dy) || 1;
      w = (2.6 + 4.2 * Math.min(1, i / 2.2) + (i === n - 1 ? 1.4 : 0)) * k;
      rbL[i * 2] = pts[i].x - dy / d * w; rbL[i * 2 + 1] = pts[i].y + dx / d * w;
      rbR[i * 2] = pts[i].x + dy / d * w; rbR[i * 2 + 1] = pts[i].y - dx / d * w;
    }
    p = pts[n - 1]; q = pts[n - 2];
    g.beginPath();
    g.moveTo(rbL[0], rbL[1]);
    for (i = 1; i < n; i++) g.lineTo(rbL[i * 2], rbL[i * 2 + 1]);
    g.lineTo(p.x + (q.x - p.x) * 0.7, p.y + (q.y - p.y) * 0.7);          // 二またの谷
    for (i = n - 1; i >= 0; i--) g.lineTo(rbR[i * 2], rbR[i * 2 + 1]);
    g.closePath();
    g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 5 * k; g.stroke();
    g.fillStyle = col; g.fill();
    // 先のほうに白い帯を1本（ひらひらの向きが見える）
    i = n - 3;
    g.beginPath();
    g.moveTo(rbL[i * 2], rbL[i * 2 + 1]); g.lineTo(rbL[i * 2 + 2], rbL[i * 2 + 3]); g.lineTo(rbR[i * 2 + 2], rbR[i * 2 + 3]); g.lineTo(rbR[i * 2], rbR[i * 2 + 1]);
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,0.42)'; g.fill();
  };

  // そで：かた (sx, sy) から、武器をにぎる手 (gx, gy) へ。先が広がる はっぴの そでと、白い そで口。毎フレーム呼ばれる
  Art.sleeve = function (g, sx, sy, gx, gy, k, col) {
    var dx = gx - sx, dy = gy - sy, d = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / d, ny = dx / d, w0 = 6.2 * k, w1 = 9.4 * k;
    var ex = sx + dx * 0.84, ey = sy + dy * 0.84, bx = sx + dx * 0.62, by = sy + dy * 0.62, wb = w0 + (w1 - w0) * 0.74;
    g.beginPath();
    g.moveTo(sx + nx * w0, sy + ny * w0); g.lineTo(ex + nx * w1, ey + ny * w1); g.lineTo(ex - nx * w1, ey - ny * w1); g.lineTo(sx - nx * w0, sy - ny * w0);
    g.closePath();
    g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 5.5 * k; g.stroke();
    g.fillStyle = col.main; g.fill();
    g.beginPath();
    g.moveTo(bx + nx * wb, by + ny * wb); g.lineTo(ex + nx * w1, ey + ny * w1); g.lineTo(ex - nx * w1, ey - ny * w1); g.lineTo(bx - nx * wb, by - ny * wb);
    g.closePath();
    g.fillStyle = '#ffffff'; g.fill();
  };

  // かぶと飾り（頭のてっぺんの少し前に立つ。金の切り絵）。(x, y) = つけ根
  function drawOrnament(g, orn, x, y) {
    if (!orn || orn === 'none') return;
    if (orn === 'mikazuki') {                                        // 三日月の前立て
      g.beginPath(); g.arc(x, y - 12, 17, 0.08 * Math.PI, 0.92 * Math.PI); g.arc(x, y - 20, 16, 0.8 * Math.PI, 0.2 * Math.PI, true); g.closePath();
      fillStroke(g, GOLD, INK, 5); g.fill();
    } else if (orn === 'hoshi') {                                    // 星
      T.starPath(g, x, y - 12, 15, 6.6);
      fillStroke(g, GOLD, INK, 5); g.fill();
      T.starPath(g, x - 1, y - 13, 7.5, 3.4); g.fillStyle = '#fff6c4'; g.fill();
    } else if (orn === 'tsuno') {                                    // 二本の つの
      g.beginPath(); g.moveTo(x - 9, y + 1); g.quadraticCurveTo(x - 25, y - 6, x - 26, y - 27);
      g.moveTo(x + 13, y); g.quadraticCurveTo(x + 30, y - 8, x + 30, y - 29);
      g.strokeStyle = INK; g.lineWidth = 13; g.stroke();
      g.strokeStyle = GOLD; g.lineWidth = 7; g.stroke();
    } else if (orn === 'kanmuri') {                                  // かんむり
      poly(g, [x - 19, y + 2, x - 22, y - 20, x - 10, y - 9, x + 1, y - 25, x + 11, y - 9, x + 24, y - 20, x + 21, y + 2]);
      fillStroke(g, GOLD, INK, 5); g.fill();
      disc(g, x + 1, y - 6, 4.2, INK); disc(g, x + 1, y - 6, 2.6, '#e8553d');
    }
    rrect(g, x - 17, y - 2, 36, 7, 3.5);                             // つけ根の帯
    fillStroke(g, GOLD, INK, 4); g.fill();
  }

  // ------------------------------------------------------------ 武器「星のやり」（276×60、にぎり 64,30、右が穂先）。つきぬける
  function drawSpear(g, col) {
    rrect(g, 6, 26, 188, 8, 4);
    fillStroke(g, '#34408f', INK, 6); g.fill();
    [18, 96, 146].forEach(function (x) { g.fillStyle = GOLD; g.fillRect(x, 26, 7, 8); });
    disc(g, 6, 30, 7.5, INK); disc(g, 6, 30, 4.8, GOLD);
    g.beginPath(); g.moveTo(182, 36); g.quadraticCurveTo(170, 50, 158, 47); g.quadraticCurveTo(170, 42, 174, 34); g.closePath();   // ふさ
    fillStroke(g, '#e8553d', INK, 4); g.fill();
    poly(g, [186, 21, 200, 21, 200, 39, 186, 39]);                   // 口金
    fillStroke(g, GOLD, INK, 5.5); g.fill();
    poly(g, [200, 30, 216, 14, 268, 30, 216, 46]);                   // 穂（ほそ長い ひし形）
    fillStroke(g, '#fffbea', INK, 6); g.fill();
    g.save(); g.clip();
    poly(g, [200, 30, 268, 30, 216, 48]); g.fillStyle = col.main; g.fill();
    poly(g, [246, 0, 280, 0, 280, 60, 246, 60]); g.fillStyle = '#ffd84a'; g.fill();
    g.restore();
    line(g, 210, 25, 236, 26, '#ffffff', 2.4);
    disc(g, 64, 30, 10, INK); disc(g, 64, 30, 7.2, SKIN);
    disc(g, 104, 30, 9.4, INK); disc(g, 104, 30, 6.8, SKIN);
  }

  // ------------------------------------------------------------ 武器「風の大うちわ」（250×132、にぎり 64,66）。たつまきを起こす
  function drawFan(g, col) {
    rrect(g, 8, 61, 126, 10, 5);
    fillStroke(g, '#a5302e', INK, 6); g.fill();
    [16, 92].forEach(function (x) { g.fillStyle = GOLD; g.fillRect(x, 61, 8, 10); });
    disc(g, 8, 66, 8, INK); disc(g, 8, 66, 5.2, GOLD);
    g.beginPath(); g.ellipse(184, 66, 60, 58, 0, 0, Math.PI * 2);    // うちわの面
    fillStroke(g, '#fffbea', INK, 6); g.fill();
    g.save(); g.clip();
    g.fillStyle = col.main; g.fillRect(124, 98, 130, 40);
    g.fillStyle = col.hi; g.fillRect(124, 0, 130, 22);
    g.strokeStyle = 'rgba(27,32,80,0.22)'; g.lineWidth = 2;          // ほね
    [-0.9, -0.45, 0, 0.45, 0.9].forEach(function (a) { g.beginPath(); g.moveTo(128, 66); g.lineTo(128 + Math.cos(a) * 130, 66 + Math.sin(a) * 130); g.stroke(); });
    g.restore();
    T.starPath(g, 190, 66, 24, 10.5, 5, 0);
    fillStroke(g, '#ffd84a', INK, 4.5); g.fill();
    poly(g, [120, 54, 136, 50, 136, 82, 120, 78]);                   // 金の つけ根
    fillStroke(g, GOLD, INK, 5.5); g.fill();
    disc(g, 64, 66, 10, INK); disc(g, 64, 66, 7.2, SKIN);
    disc(g, 104, 66, 9.4, INK); disc(g, 104, 66, 6.8, SKIN);
  }

  // ------------------------------------------------------------ 武器「流れ星の大筆」（230×60、にぎり 64,30、右が穂先）
  function drawBrush(g, col) {
    rrect(g, 8, 25, 144, 10, 5);
    fillStroke(g, '#a5302e', INK, 6); g.fill();
    [16, 96, 140].forEach(function (x) { g.fillStyle = GOLD; g.fillRect(x, 25, 8, 10); });
    disc(g, 8, 30, 8, INK); disc(g, 8, 30, 5.2, GOLD);
    poly(g, [150, 22, 166, 15, 166, 45, 150, 38]);                   // 金の つけ根
    fillStroke(g, GOLD, INK, 6); g.fill();
    g.beginPath();                                                   // 穂
    g.moveTo(166, 13); g.quadraticCurveTo(202, 8, 227, 30); g.quadraticCurveTo(202, 52, 166, 47); g.closePath();
    fillStroke(g, '#fffbea', INK, 6); g.fill();
    g.save(); g.clip();
    poly(g, [196, 0, 204, 14, 198, 24, 206, 34, 198, 46, 202, 60, 240, 60, 240, 0]);
    g.fillStyle = col.main; g.fill();
    poly(g, [213, 0, 218, 22, 213, 34, 219, 60, 240, 60, 240, 0]);
    g.fillStyle = '#ffd84a'; g.fill();
    g.restore();
    line(g, 172, 21, 190, 19, '#ffffff', 2.4);
    // 手
    disc(g, 64, 30, 10, INK); disc(g, 64, 30, 7.2, SKIN);
    disc(g, 104, 30, 9.4, INK); disc(g, 104, 30, 6.8, SKIN);
  }

  // ------------------------------------------------------------ 武将（200×220、足もと 100,206。右向き＝主人公をにらむ）
  var BOSS_BODY = [[100, 132, 60], [52, 152, 37], [148, 152, 37], [70, 94, 39], [128, 90, 43]];
  var BOSS_PAL = {
    duel: { body: '#5a60ac', hi: '#7c83cf', lo: '#40457f', armor: '#e8553d', armorLo: '#b93a2a', helm: '#e8553d', helmLo: '#b93a2a' },
    gen: { body: '#c4486a', hi: '#e2708c', lo: '#96304e', armor: '#2f3580', armorLo: '#20245c', helm: '#2a2f72', helmLo: '#191c4c' },
    nige: { body: '#9aa4c4', hi: '#c2cae2', lo: '#727c9e', armor: '#2f7a55', armorLo: '#1f5a3e', helm: '#2f7a55', helmLo: '#1f5a3e' },
  };

  function drawBossBase(g, p, kind) {
    ell(g, 100, 206, kind === 'gen' ? 104 : 78, 9, 'rgba(22,24,72,0.32)');
    if (kind === 'gen') {                                            // 総大将だけ：うしろに ひろがる 朱の マント（金の ふち）。ひと目で 格がちがう
      g.beginPath();
      g.moveTo(64, 70); g.quadraticCurveTo(0, 96, -24, 190); g.lineTo(-4, 204); g.lineTo(20, 190); g.lineTo(44, 206); g.lineTo(72, 194); g.lineTo(100, 204);
      g.lineTo(128, 194); g.lineTo(156, 206); g.lineTo(180, 190); g.lineTo(204, 204); g.lineTo(224, 190); g.quadraticCurveTo(200, 96, 136, 70); g.closePath();
      fillStroke(g, '#a3263c', INK, 5.5); g.fill();
      g.beginPath(); g.moveTo(-16, 186); g.lineTo(-4, 195); g.lineTo(20, 181); g.lineTo(44, 197); g.moveTo(156, 197); g.lineTo(180, 181); g.lineTo(204, 195); g.lineTo(216, 186);
      g.strokeStyle = GOLD; g.lineWidth = 3.6; g.stroke();
      g.beginPath(); g.moveTo(64, 70); g.quadraticCurveTo(22, 92, 4, 150); g.lineTo(30, 160); g.quadraticCurveTo(40, 110, 74, 88); g.closePath(); g.fillStyle = '#7c1a30'; g.fill();
      g.beginPath(); g.moveTo(136, 70); g.quadraticCurveTo(178, 92, 196, 150); g.lineTo(170, 160); g.quadraticCurveTo(160, 110, 126, 88); g.closePath(); g.fill();
    }
    ell(g, 72, 203, 22, 9, INK);
    ell(g, 128, 203, 22, 9, INK);
    T.blob(g, BOSS_BODY, p.body, INK, 5.5);
    g.save();
    T.blobPath(g, BOSS_BODY, 0); g.clip();
    disc(g, 62, 62, 56, p.hi);
    ell(g, 100, 210, 100, 30, p.lo);
    g.restore();
    T.starPath(g, 100, 172, 19, 8.5);                                // のみこんだ大きな星
    fillStroke(g, '#ffd84a', INK, 5); g.fill();
    // 顔
    ell(g, 104, 112, 13, 15.5, '#ffffff', INK, 3);
    ell(g, 148, 110, 13, 15.5, '#ffffff', INK, 3);
    disc(g, 109, 115, 7, INK);
    disc(g, 153, 113, 7, INK);
    disc(g, 106.5, 111.5, 2.2, '#ffffff');
    disc(g, 150.5, 109.5, 2.2, '#ffffff');
    line(g, 84, 88, 119, 99, INK, 8);
    line(g, 172, 86, 139, 97, INK, 8);
    g.beginPath(); g.arc(128, 150, 17, 1.15 * Math.PI, 1.85 * Math.PI);
    g.strokeStyle = INK; g.lineWidth = 5; g.stroke();
    poly(g, [112, 140, 118, 140, 115, 131]); fillStroke(g, '#ffffff', INK, 2.4); g.fill();   // きば
    poly(g, [138, 140, 144, 140, 141, 131]); fillStroke(g, '#ffffff', INK, 2.4); g.fill();
  }

  // よろいの部品（同じ大きさの Canvas に1つずつ。割れたら描かないだけ）
  function plateStrips(g, x, p) {
    [[x + 3, 122], [x, 137], [x + 3, 152]].forEach(function (q, i) {
      rrect(g, q[0], q[1], i === 1 ? 56 : 50, 17, 7);
      fillStroke(g, i === 1 ? p.armor : p.armorLo, INK, 5); g.fill();
      g.fillStyle = GOLD; g.fillRect(q[0] + 6, q[1] + 2.5, (i === 1 ? 56 : 50) - 12, 3);
    });
  }
  var PLATES = [
    function (g, p) { plateStrips(g, 2, p); },                      // 左のかた
    function (g, p) { plateStrips(g, 142, p); },                    // 右のかた
    function (g, p) {                                               // どう
      g.beginPath(); g.moveTo(64, 150); g.lineTo(136, 150); g.lineTo(141, 180); g.quadraticCurveTo(100, 206, 59, 180); g.closePath();
      fillStroke(g, p.armor, INK, 5.5); g.fill();
      g.beginPath(); g.moveTo(70, 156); g.lineTo(130, 156);
      g.strokeStyle = GOLD; g.lineWidth = 4; g.stroke();
      T.starPath(g, 100, 177, 10, 4.5); g.fillStyle = GOLD; g.fill();
    },
    function (g, p, kind) {                                         // かぶと（総大将は、大きく ひらいた くわがた）
      g.beginPath();
      if (kind === 'gen') {
        g.moveTo(100, 52); g.bezierCurveTo(60, 50, 40, 26, 44, -12);
        g.moveTo(100, 52); g.bezierCurveTo(140, 50, 160, 26, 156, -12);
      } else {
        g.moveTo(100, 50); g.quadraticCurveTo(70, 40, 62, 6);
        g.moveTo(100, 50); g.quadraticCurveTo(130, 40, 138, 6);
      }
      g.strokeStyle = INK; g.lineWidth = kind === 'gen' ? 19 : 17; g.stroke();
      g.strokeStyle = GOLD; g.lineWidth = kind === 'gen' ? 12 : 10; g.stroke();
      g.beginPath(); g.ellipse(100, 70, 48, 34, 0, Math.PI, 0); g.closePath();
      fillStroke(g, p.helm, INK, 5.5); g.fill();
      rrect(g, 46, 63, 108, 14, 7);
      fillStroke(g, p.helmLo, INK, 5); g.fill();
      if (kind === 'gen') {                                         // 総大将は三日月の前立て
        g.beginPath(); g.arc(100, 40, 20, 0.1 * Math.PI, 0.9 * Math.PI); g.arc(100, 31, 19, 0.82 * Math.PI, 0.18 * Math.PI, true); g.closePath();
        fillStroke(g, GOLD, INK, 5); g.fill();
      } else {
        disc(g, 100, 52, 9, INK); disc(g, 100, 52, 6, GOLD);
      }
    },
  ];

  // にげ武将の ほっかむり（緑の ふろしき）。勝つと、はらりと取れる
  function plateHood(g, p) {
    g.beginPath(); g.moveTo(36, 96); g.quadraticCurveTo(30, 30, 100, 26); g.quadraticCurveTo(170, 30, 166, 92);
    g.quadraticCurveTo(132, 76, 100, 84); g.quadraticCurveTo(66, 92, 36, 96); g.closePath();
    fillStroke(g, p.helm, INK, 5.5); g.fill();
    g.strokeStyle = '#bfe8cf'; g.lineWidth = 3.4;
    [[66, 58], [100, 46], [134, 56], [152, 78], [50, 80]].forEach(function (q) { g.beginPath(); g.arc(q[0], q[1], 8, 0.4, 5.2); g.stroke(); });
    poly(g, [112, 128, 128, 118, 144, 128, 136, 142, 120, 142]);                // はなの下の むすび目
    fillStroke(g, p.helm, INK, 4.5); g.fill();
  }
  var FLAG_BG = ['#fff7e0', '#d9925a', '#dfe6f2', '#ffc93c'];

  // 旗（スキルの印つき）。mark = '+' '−' '×' '÷' または短い文字。flag = にげ武将の旗の色（0 白 / 1 銅 / 2 銀 / 3 金）
  function drawBanner(g, mark, kind, flag) {
    line(g, 10, 150, 10, 6, INK, 6);
    line(g, 10, 150, 10, 6, '#8a5a2a', 2.6);
    disc(g, 10, 6, 5.5, INK); disc(g, 10, 6, 3.2, GOLD);
    rrect(g, 13, 12, 58, 84, 4);
    fillStroke(g, kind === 'gen' ? '#262b66' : kind === 'nige' ? FLAG_BG[flag | 0] : '#fff7e0', INK, 5.5); g.fill();
    g.fillStyle = kind === 'gen' ? GOLD : kind === 'nige' ? '#2f7a55' : '#e8553d';
    g.fillRect(15.5, 14.5, 53, 9);
    g.fillRect(15.5, 84.5, 53, 9);
    var c = kind === 'gen' ? GOLD : INK, x = 42, y = 54;
    g.fillStyle = c; g.strokeStyle = c; g.lineWidth = 7; g.lineCap = 'round';
    if (mark === '+') { line(g, x - 14, y, x + 14, y, c, 7); line(g, x, y - 14, x, y + 14, c, 7); }
    else if (mark === '−') line(g, x - 14, y, x + 14, y, c, 7);
    else if (mark === '×') { line(g, x - 11, y - 11, x + 11, y + 11, c, 7); line(g, x + 11, y - 11, x - 11, y + 11, c, 7); }
    else if (mark === '÷') { line(g, x - 14, y, x + 14, y, c, 6.5); disc(g, x, y - 11, 4.2, c); disc(g, x, y + 11, 4.2, c); }
    else if (mark === '★') { T.starPath(g, x, y + 1, 17, 7.5); g.fill(); }
    else {
      g.font = Art.font(mark.length > 2 ? 18 : mark.length > 1 ? 24 : 34, 'round');
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(mark, x, y + 1);
    }
  }

  // 武将ひとりぶんの絵。体とよろいは種類ごとに1回だけ作って使い回す（登場の瞬間に作ると、そのフレームが長くなる）。
  // main.js が、タイトルのタップの直後に Art.warmBoss() で先に作っておく
  var bodies = {}, banners = new Map();
  function bodyOf(kind) {
    var p = BOSS_PAL[kind] || BOSS_PAL.duel, list = kind === 'nige' ? [plateHood] : PLATES;
    // 総大将は、マントと大きな くわがた のぶん、絵のまわりに余白を足す（基準点は同じ足もと）
    var px = kind === 'gen' ? 30 : 0, py = kind === 'gen' ? 26 : 0;
    function spr(fn) { return T.sprite(200 + px * 2, 220 + py, 100 + px, 206 + py, function (g) { g.translate(px, py); fn(g); }); }
    return bodies[kind] || (bodies[kind] = {
      base: spr(function (g) { drawBossBase(g, p, kind); }),
      plates: list.map(function (fn) { return spr(function (g) { fn(g, p, kind); }); }),
      // 部品が割れて飛ぶときの中心（基準点からの位置）
      plateAt: kind === 'nige' ? [[0, -150]] : [[-70, -64], [70, -64], [0, -30], [0, -150]],
    });
  }
  Art.makeBoss = function (kind, mark, flag) {
    var b = bodyOf(kind), key = kind + '|' + (mark || '★') + '|' + (flag | 0), bn = banners.get(key);
    if (!bn) {
      bn = T.sprite(76, 156, 10, 150, function (g) { drawBanner(g, mark || '★', kind, flag); });
      if (banners.size > 24) banners.delete(banners.keys().next().value);
      banners.set(key, bn);
    }
    return { base: b.base, plates: b.plates, plateAt: b.plateAt, banner: bn };
  };
  // 先に作っておく（1回に1種類。数 ms ずつ）
  Art.warmBoss = function (kind) { bodyOf(kind); Art.makeBoss(kind, kind === 'gen' ? '★' : '+', 0); };

  // 武器の絵：{ fn, w, h, ax, ay, tip（にぎりから光る先まで）}
  var WEAPON = {
    fude: { fn: drawBrush, w: 236, h: 60, ax: 64, ay: 30, tip: 150 },
    yari: { fn: drawSpear, w: 276, h: 60, ax: 64, ay: 30, tip: 178 },
    uchiwa: { fn: drawFan, w: 250, h: 132, ax: 64, ay: 66, tip: 122 },
  };
  var HEAD = 34;                           // かぶと飾りのぶんの、頭の上の余白

  // 主人公と武器。wear = { w: 武器, s: マフラー, h: かぶと飾り }（省くと最初の形）。col = その子の色、scarf = マフラーの色
  Art.buildHero = function (col, scarf, wear) {
    var wp = WEAPON[wear && wear.w] || WEAPON.fude, orn = (wear && wear.h) || 'none';
    Art.hero = T.sprite(150, 150 + HEAD, 75, 142 + HEAD, function (g) { g.translate(0, HEAD); drawHero(g, col, scarf, orn); });
    Art.brush = T.sprite(wp.w, wp.h, wp.ax, wp.ay, function (g) { wp.fn(g, col); });
    Art.brushTip = wp.tip;                 // にぎりから穂先まで
  };
  // きがえの画面の小さな絵：武器（k = 'w'）と かぶと飾り（k = 'h'）
  Art.wearIcon = function (k, id, col) {
    var wp;
    if (k === 'w') { wp = WEAPON[id] || WEAPON.fude; return T.sprite(wp.w, wp.h, wp.w / 2, wp.h / 2, function (g) { wp.fn(g, col); }); }
    return T.sprite(80, 64, 40, 32, function (g) { if (id === 'none') { g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 4; g.beginPath(); g.arc(40, 32, 15, 0, Math.PI * 2); g.stroke(); } else drawOrnament(g, id, 40, 50); });
  };

  Art.buildChars = function () {
    bodies = {}; banners.clear();              // 主人公と武器の絵は Art.setWear → Art.buildHero が作る
    Art.heroHand = { x: -2, y: -52 };      // 体の基準点から見た にぎりの位置（論理 px）
    Art.heroNeck = { x: 20, y: -73 };      // マフラーのつけ根
    Art.heroShoulder = { x: 18, y: -64 };
  };
})();
