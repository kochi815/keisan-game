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
      g.beginPath(); g.arc(x + 1, y - 17, 19, -0.18 * Math.PI, 1.18 * Math.PI); g.arc(x + 1, y - 25.5, 16.2, 1.03 * Math.PI, -0.03 * Math.PI, true); g.closePath();     // つのが上へ のびた細い月（帯に うもれない高さ）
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
    // 2しゅうめ の ごほうび：季節の かざり
    else if (orn === 'sakura') { [[0, -16, 2.5], [-17, -7, 1.7], [18, -7, 1.7]].forEach(function (q) { Art.drawHat(g, 'haru', x + q[0], y + q[1], q[2]); }); }
    else if (orn === 'momiji') { [[-14, -9, 1.9], [16, -9, 1.9], [1, -18, 2.4]].forEach(function (q) { Art.drawHat(g, 'aki', x + q[0], y + q[1], q[2]); }); }
    else if (orn === 'yuki') { Art.drawHat(g, 'fuyu', x + 1, y - 17, 2.9); }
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
  // 見た目の設定：体・よろい・かぶとの色と、頭のかざり（orn）、マントの色（cape。総大将だけ）。体の形は どれも同じ（動き・武器・わざは lords.js）。
  //   一騎打ち（duel…）＝計算のしるしで体の色が決まる（＋赤・−青・×黄・÷緑・小数と分数は紫。acts.js の lookOf）
  //   総大将 ＝ 一のとりで gen（隊長）／二のとりで gen2（番長）／城 lord_◯◯（国ごとの大王。stages.js の look）
  function look(body, hi, lo, armor, armorLo, helm, helmLo, more) {
    var o = { body: body, hi: hi, lo: lo, armor: armor, armorLo: armorLo, helm: helm, helmLo: helmLo }, k;
    for (k in more) o[k] = more[k];
    return o;
  }
  var BOSS_LOOK = {
    duel: look('#5a60ac', '#7c83cf', '#40457f', '#e8553d', '#b93a2a', '#e8553d', '#b93a2a'),
    duelR: look('#d8584c', '#f28a78', '#a83a36', '#2f3580', '#20245c', '#2f3580', '#20245c'),
    duelB: look('#4a7fd6', '#82b0f4', '#325aa4', '#e8553d', '#b93a2a', '#e8553d', '#b93a2a'),
    duelY: look('#e6ac3c', '#ffd47a', '#b67f22', '#a5302e', '#7a2022', '#a5302e', '#7a2022'),
    duelG: look('#4ca274', '#84cc9e', '#347553', '#d8742c', '#a4521c', '#d8742c', '#a4521c'),
    duelP: look('#8a62c8', '#b892ec', '#644296', '#2f9a8c', '#1f6e66', '#2f9a8c', '#1f6e66'),
    gen: look('#c4486a', '#e2708c', '#96304e', '#2f3580', '#20245c', '#2a2f72', '#191c4c', { cape: '#a3263c', capeLo: '#7c1a30', orn: 'tsuki' }),
    gen2: look('#3f8fb8', '#74bfe0', '#2a6588', '#e8553d', '#b93a2a', '#2a2f72', '#191c4c', { cape: '#f0ead6', capeLo: '#c4bca2', orn: 'regent' }),
    lord_kusa: look('#74a83e', '#a6d268', '#4f7a28', '#b8452c', '#8a2f20', '#c4572e', '#8f3a1e', { cape: '#e8a02c', capeLo: '#b4741a', orn: 'himawari' }),
    lord_take: look('#3f9a72', '#74c8a0', '#2a6e50', '#5a3a20', '#3e2814', '#20483c', '#143028', { cape: '#d8c050', capeLo: '#a08c30', orn: 'takenoko' }),
    lord_yuki: look('#eef2ff', '#ffffff', '#b4c2e8', '#3a5ab0', '#28407e', '#3a5ab0', '#28407e', { cape: '#8fb8f4', capeLo: '#6088c8', orn: 'baketsu' }),
    lord_umi: look('#2f8fc0', '#6cc4e8', '#1f6490', '#1c4a80', '#12305a', '#e88a5a', '#b8603a', { cape: '#f4f0e0', capeLo: '#bcc8d8', orn: 'nami' }),
    lord_kazan: look('#cc4830', '#f47a50', '#962c20', '#3a2230', '#24121e', '#3a2230', '#24121e', { cape: '#ff8a2e', capeLo: '#c4581a', orn: 'hono' }),
    lord_machi: look('#c08038', '#e8b068', '#8c5824', '#7a2430', '#561820', '#3a3a80', '#26265a', { cape: '#3f3f94', capeLo: '#2a2a68', orn: 'chochin' }),
    lord_kumo: look('#f0c83a', '#ffe88a', '#c09a20', '#4a4aa0', '#32327a', '#4a4aa0', '#32327a', { cape: '#8fc0f8', capeLo: '#6094d0', orn: 'inazuma' }),
    lord_hoshi: look('#6a4ac0', '#9c7cec', '#4a3090', '#2a1c5c', '#1a1040', '#2a1c5c', '#1a1040', { cape: '#e86ab0', capeLo: '#b04484', orn: 'suisho' }),
    nige: look('#9aa4c4', '#c2cae2', '#727c9e', '#2f7a55', '#1f5a3e', '#2f7a55', '#1f5a3e'),
  };
  // 見た目の名前 → 設定。'lord_kusa@haru' のように季節が付いていたら、よろいとマントを季節の色に替えて、肩に季節の かざりを付ける（stages.js の SEASONS）
  function lookFor(name, kind) {
    var q = String(name || '').split('@'), base = BOSS_LOOK[q[0]] || BOSS_LOOK[kind] || BOSS_LOOK.duel, se = q[1] && ZB.Stages.SEASONS.filter(function (x) { return x.id === q[1]; })[0], o, k;
    if (!se) return base;
    o = {}; for (k in base) o[k] = base[k];
    for (k in se.boss) o[k] = se.boss[k];
    o.season = se.id;
    return o;
  }
  // 総大将の かぶとの上の かざり（(100, 40) のあたり。くわがた の間に立つ）
  var ORN = {
    tsuki: function (g) {                                           // 三日月の前立て
      g.beginPath(); g.arc(100, 40, 20, 0.1 * Math.PI, 0.9 * Math.PI); g.arc(100, 31, 19, 0.82 * Math.PI, 0.18 * Math.PI, true); g.closePath();
      fillStroke(g, GOLD, INK, 5); g.fill();
    },
    regent: function (g) {                                          // 番長：前に つき出た リーゼントと、白い はちまき
      g.beginPath(); g.moveTo(50, 64); g.bezierCurveTo(40, 40, 52, 22, 74, 18); g.bezierCurveTo(92, -14, 150, -22, 186, -8); g.bezierCurveTo(222, 6, 220, 46, 190, 52); g.bezierCurveTo(172, 55, 168, 42, 158, 44); g.bezierCurveTo(150, 46, 152, 58, 150, 64); g.closePath();
      fillStroke(g, '#1c2050', INK, 6); g.fill();
      g.beginPath(); g.moveTo(84, 26); g.bezierCurveTo(104, 0, 150, -8, 182, 4); g.strokeStyle = '#5a68d0'; g.lineWidth = 7; g.stroke();      // つや
      g.beginPath(); g.moveTo(98, 38); g.bezierCurveTo(116, 18, 150, 10, 176, 18); g.bezierCurveTo(194, 24, 194, 38, 182, 38); g.strokeStyle = '#3a4498'; g.lineWidth = 4; g.stroke();
      rrect(g, 46, 60, 108, 15, 6); fillStroke(g, '#ffffff', INK, 5); g.fill();
      disc(g, 100, 67, 5.4, '#e8553d');
    },
    himawari: function (g) {                                        // ひまわり
      var i;
      for (i = 0; i < 12; i++) { g.save(); g.translate(100, 26); g.rotate(i * Math.PI / 6); g.beginPath(); g.ellipse(0, -22, 7, 13, 0, 0, 6.283); fillStroke(g, i % 2 ? '#ffd23c' : '#ffb52e', INK, 4); g.fill(); g.restore(); }
      disc(g, 100, 26, 15, INK); disc(g, 100, 26, 12, '#8a5024');
      for (i = 0; i < 7; i++) disc(g, 100 + Math.cos(i * 0.9) * 7, 26 + Math.sin(i * 0.9) * 7, 1.6, '#c98a4a');
    },
    takenoko: function (g) {                                        // たけのこ
      poly(g, [76, 54, 84, 20, 100, -20, 116, 20, 124, 54]); fillStroke(g, '#a8803c', INK, 6); g.fill();
      [[80, 54, 100, 26, 120, 54], [84, 36, 100, 6, 116, 36], [90, 16, 100, -14, 110, 16]].forEach(function (q, i) { poly(g, q); fillStroke(g, i % 2 ? '#d8b870' : '#8a6428', INK, 3.4); g.fill(); });
      poly(g, [96, -12, 100, -22, 104, -12]); g.fillStyle = '#8fd060'; g.fill();
    },
    baketsu: function (g) {                                         // 雪だるまの バケツ
      g.save(); g.translate(100, 40); g.rotate(-0.12);
      poly(g, [-30, 18, -22, -34, 22, -34, 30, 18]); fillStroke(g, '#e8553d', INK, 6); g.fill();
      poly(g, [-28, 4, -26.6, -6, 26.6, -6, 28, 4]); g.fillStyle = '#ffffff'; g.fill();
      ell(g, 0, 18, 32, 6, '#b93a2a', INK, 4);
      g.beginPath(); g.arc(0, -34, 20, Math.PI, 0); g.strokeStyle = INK; g.lineWidth = 6; g.stroke(); g.strokeStyle = '#c8d0e8'; g.lineWidth = 2.6; g.stroke();
      g.restore();
    },
    nami: function (g) {                                            // 大波
      g.beginPath(); g.moveTo(62, 58); g.bezierCurveTo(58, 10, 84, -22, 122, -14); g.bezierCurveTo(146, -8, 146, 18, 126, 20); g.bezierCurveTo(134, 6, 116, -2, 106, 10); g.bezierCurveTo(98, 24, 112, 42, 138, 58); g.closePath();
      fillStroke(g, '#3aa0d8', INK, 6); g.fill();
      g.beginPath(); g.moveTo(74, 52); g.bezierCurveTo(72, 18, 92, -6, 118, -4); g.strokeStyle = '#c8ecff'; g.lineWidth = 5; g.stroke();
      [[122, -14, 7], [138, -4, 6], [134, 12, 6]].forEach(function (q) { disc(g, q[0], q[1], q[2] + 2.4, INK); disc(g, q[0], q[1], q[2], '#ffffff'); });
    },
    hono: function (g) {                                            // 火口と ほのお
      g.beginPath(); g.moveTo(100, -22); g.bezierCurveTo(118, 0, 138, 8, 130, 36); g.lineTo(70, 36); g.bezierCurveTo(60, 12, 78, 12, 80, -6); g.bezierCurveTo(90, 2, 92, 8, 94, 12); g.bezierCurveTo(100, 2, 102, -8, 100, -22); g.closePath();
      fillStroke(g, '#ff6a2c', INK, 6); g.fill();
      g.beginPath(); g.moveTo(104, 2); g.bezierCurveTo(112, 14, 120, 20, 116, 36); g.lineTo(84, 36); g.bezierCurveTo(82, 24, 90, 22, 92, 16); g.bezierCurveTo(98, 22, 104, 14, 104, 2); g.closePath(); g.fillStyle = '#ffd84a'; g.fill();
      poly(g, [62, 58, 74, 34, 126, 34, 138, 58]); fillStroke(g, '#4a2c30', INK, 5); g.fill();
    },
    chochin: function (g) {                                         // ちょうちん
      var i;
      ell(g, 100, 18, 27, 32, '#ff5a3c', INK, 6);
      for (i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(100, 18 + i * 11, Math.sqrt(1 - Math.pow(i * 11 / 32, 2)) * 26, 3.4, 0, 0.1, Math.PI - 0.1); g.strokeStyle = 'rgba(120,20,20,0.6)'; g.lineWidth = 2; g.stroke(); }
      ell(g, 100, 18, 12, 20, 'rgba(255,240,150,0.75)');
      rrect(g, 84, -20, 32, 9, 3); fillStroke(g, INK, INK, 3); g.fill(); rrect(g, 84, 46, 32, 9, 3); fillStroke(g, INK, INK, 3); g.fill();
    },
    inazuma: function (g) {                                         // いなずま
      poly(g, [112, -24, 72, 18, 94, 20, 80, 56, 130, 8, 106, 6, 124, -24]); fillStroke(g, '#ffe45c', INK, 6.5); g.fill();
      poly(g, [108, -14, 84, 13, 100, 14, 92, 34, 116, 11, 98, 10]); g.fillStyle = '#ffffff'; g.fill();
    },
    suisho: function (g) {                                          // 水晶
      [[74, 54, 60, 22, 74, 4, 88, 22, 86, 54], [126, 54, 114, 22, 126, 4, 140, 22, 126, 54], [100, 56, 82, 10, 100, -24, 118, 10, 108, 56]].forEach(function (q, i) {
        poly(g, q); fillStroke(g, i === 2 ? '#c8a0ff' : '#9a78ec', INK, 5.5); g.fill();
        poly(g, [q[2], q[3], q[4], q[5], q[4], q[1], q[0], q[1]]); g.fillStyle = 'rgba(255,255,255,0.4)'; g.fill();
      });
    },
  };

  function drawBossBase(g, p, kind) {
    ell(g, 100, 206, kind === 'gen' ? 104 : 78, 9, 'rgba(22,24,72,0.32)');
    if (kind === 'gen') {                                            // 総大将だけ：うしろに ひろがる 朱の マント（金の ふち）。ひと目で 格がちがう
      g.beginPath();
      g.moveTo(64, 70); g.quadraticCurveTo(0, 96, -24, 190); g.lineTo(-4, 204); g.lineTo(20, 190); g.lineTo(44, 206); g.lineTo(72, 194); g.lineTo(100, 204);
      g.lineTo(128, 194); g.lineTo(156, 206); g.lineTo(180, 190); g.lineTo(204, 204); g.lineTo(224, 190); g.quadraticCurveTo(200, 96, 136, 70); g.closePath();
      fillStroke(g, p.cape || '#a3263c', INK, 5.5); g.fill();
      g.beginPath(); g.moveTo(-16, 186); g.lineTo(-4, 195); g.lineTo(20, 181); g.lineTo(44, 197); g.moveTo(156, 197); g.lineTo(180, 181); g.lineTo(204, 195); g.lineTo(216, 186);
      g.strokeStyle = GOLD; g.lineWidth = 3.6; g.stroke();
      g.beginPath(); g.moveTo(64, 70); g.quadraticCurveTo(22, 92, 4, 150); g.lineTo(30, 160); g.quadraticCurveTo(40, 110, 74, 88); g.closePath(); g.fillStyle = p.capeLo || '#7c1a30'; g.fill();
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

  // 目を回した顔（気絶しているとき・たおれるとき。どの武将も同じ）：顔の所だけ体の色で塗りなおして、うずまきの目・下がった まゆ・ぽかんと開いた口にする
  function drawKo(g, p) {
    g.save();
    T.blobPath(g, BOSS_BODY, 0); g.clip();
    g.beginPath(); g.ellipse(127, 122, 60, 45, 0, 0, Math.PI * 2); g.clip();
    g.fillStyle = p.body; g.fillRect(60, 70, 130, 100);
    disc(g, 62, 62, 56, p.hi);
    g.restore();
    [[104, 114], [149, 112]].forEach(function (q) {
      var i, a, r;
      ell(g, q[0], q[1], 14.5, 15.5, '#ffffff', INK, 3.4);
      g.beginPath();
      for (i = 0; i <= 26; i++) { a = i * 0.52; r = 0.6 + i * 0.4; if (i) g.lineTo(q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r); else g.moveTo(q[0], q[1]); }
      g.strokeStyle = INK; g.lineWidth = 3.2; g.stroke();
    });
    line(g, 88, 97, 112, 88, INK, 6.5); line(g, 140, 87, 165, 95, INK, 6.5);
    ell(g, 128, 151, 9.5, 8, '#8a2438', INK, 4); ell(g, 129, 155, 5.5, 3, '#ff9a9a');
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
      if (p.season) [[72, 178], [128, 178]].forEach(function (q) { Art.drawHat(g, p.season, q[0], q[1], 1.35); });
      g.beginPath(); g.moveTo(70, 156); g.lineTo(130, 156);
      g.strokeStyle = GOLD; g.lineWidth = 4; g.stroke();
      T.starPath(g, 100, 177, 10, 4.5); g.fillStyle = GOLD; g.fill();
    },
    function (g, p, kind) {                                         // かぶと（総大将は、大きく ひらいた くわがた と、大王ごとの かざり）
      if (p.orn === 'regent') { ORN.regent(g); if (p.season) Art.drawHat(g, p.season, 150, 67, 1.6); return; }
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
      if (p.season) [[62, 68], [138, 68]].forEach(function (q) { Art.drawHat(g, p.season, q[0], q[1], 1.9); });      // かぶとの両わきに、季節の かざり
      if (kind === 'gen') (ORN[p.orn] || ORN.tsuki)(g);
      else {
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

  // 武将ひとりぶんの絵。体とよろいは見た目ごとに1回だけ作って使い回す（登場の瞬間に作ると、そのフレームが長くなる）。
  // main.js が、タイトルや結果の画面の間に Art.warmBoss() で先に作っておく（つぎのステージの総大将・その学年の一騎打ちの色）
  var bodies = {}, bodyKeys = [], BODY_MAX = 9, banners = new Map();
  function bodyOf(kind, name) {
    var key = BOSS_LOOK[String(name || '').split('@')[0]] ? name : kind, p = lookFor(key, kind), list = kind === 'nige' ? [plateHood] : PLATES;
    if (bodies[key]) return bodies[key];
    bodyKeys.push(key);
    while (bodyKeys.length > BODY_MAX) delete bodies[bodyKeys.shift()];      // 古い見た目から捨てる（1種類で 4MB ほど）
    // 総大将は、マントと大きな くわがた のぶん、絵のまわりに余白を足す（基準点は同じ足もと）
    var px = kind === 'gen' ? 30 : 0, py = kind === 'gen' ? 26 : 0;
    function spr(fn) { return T.sprite(200 + px * 2, 220 + py, 100 + px, 206 + py, function (g) { g.translate(px, py); fn(g); }); }
    return (bodies[key] = {
      base: spr(function (g) { drawBossBase(g, p, kind); }),
      ko: kind === 'nige' ? null : T.sprite(126, 100, 38, 134, function (g) { g.translate(-62, -72); drawKo(g, p); }),      // 基準点は体の絵と同じ足もと
      plates: list.map(function (fn) { return spr(function (g) { fn(g, p, kind); }); }),
      // 部品が割れて飛ぶときの中心（基準点からの位置）
      plateAt: kind === 'nige' ? [[0, -150]] : [[-70, -64], [70, -64], [0, -30], [0, -150]],
    });
  }
  Art.makeBoss = function (kind, mark, flag, name) {
    var b = bodyOf(kind, name), key = kind + '|' + (mark || '★') + '|' + (flag | 0), bn = banners.get(key);
    if (!bn) {
      bn = T.sprite(76, 156, 10, 150, function (g) { drawBanner(g, mark || '★', kind, flag); });
      if (banners.size > 24) banners.delete(banners.keys().next().value);
      banners.set(key, bn);
    }
    return { base: b.base, ko: b.ko, plates: b.plates, plateAt: b.plateAt, banner: bn };
  };
  // 先に作っておく（1回に1種類。数 ms ずつ）
  Art.warmBoss = function (kind, name) { Art.makeBoss(kind, kind === 'gen' ? '★' : '+', 0, name); };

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

  // 結果の画面で空から落ちてくる、開いたものの絵（大きく見せる）。マフラー（k = 's'）は結んだ帯、わざの光（k = 't'）は その色の三日月
  Art.prizeIcon = function (k, id, col) {
    var c, wp;
    if (k === 'w') { wp = WEAPON[id] || WEAPON.fude; return T.sprite(wp.w + 12, wp.h + 12, (wp.w + 12) / 2, (wp.h + 12) / 2, function (g) { g.translate(6, 6); wp.fn(g, col); }); }
    if (k === 't') return Art.crescentOf(ZB.Wear.t[id] || col);
    if (k === 's') {
      c = ZB.Wear.s[id] || col.scarf;
      return T.sprite(150, 136, 75, 68, function (g) {
        var i, a = [], b = [];
        for (i = 0; i < 8; i++) { a.push({ x: 40 + i * 13, y: 40 + i * 6 + Math.sin(i * 0.9) * 6 }); b.push({ x: 38 + i * 11, y: 44 + i * 9 + Math.cos(i * 0.9) * 5 }); }
        Art.ribbon(g, b, 1.7, c); Art.ribbon(g, a, 1.7, c);
        ell(g, 36, 38, 26, 14, c, INK, 5);
        ell(g, 30, 34, 12, 4.5, 'rgba(255,255,255,0.4)');
      });
    }
    return T.sprite(72, 50, 36, 25, function (g) { drawOrnament(g, id, 35, 41); });
  };

  Art.buildChars = function () {
    bodies = {}; bodyKeys.length = 0; banners.clear();              // 主人公と武器の絵は Art.setWear → Art.buildHero が作る
    Art.heroHand = { x: -2, y: -52 };      // 体の基準点から見た にぎりの位置（論理 px）
    Art.heroNeck = { x: 20, y: -73 };      // マフラーのつけ根
    Art.heroShoulder = { x: 18, y: -64 };
  };
})();
