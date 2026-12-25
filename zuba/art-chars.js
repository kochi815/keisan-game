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

  // ------------------------------------------------------------ 主人公（150×150、足もと 75,142）
  function drawHero(g, col) {
    ell(g, 75, 142, 44, 6, 'rgba(22,24,72,0.3)');
    // 足（白いたび）
    ell(g, 49, 136, 13, 6.5, '#f6f2e4', INK, 3);
    ell(g, 99, 136, 13, 6.5, '#f6f2e4', INK, 3);
    // はかま
    poly(g, [57, 94, 95, 94, 113, 131, 85, 131, 76, 114, 67, 131, 37, 131]);
    fillStroke(g, '#2f3780', INK, 6); g.fill();
    line(g, 64, 100, 52, 128, '#4852aa', 2);
    line(g, 88, 100, 99, 128, '#4852aa', 2);
    // うしろの そで
    disc(g, 101, 78, 12.5, INK); disc(g, 101, 78, 9.5, col.lo);
    // はっぴ
    poly(g, [53, 66, 99, 66, 103, 100, 51, 100]);
    fillStroke(g, col.main, INK, 6); g.fill();
    poly(g, [51.5, 92, 102.5, 92, 103, 100, 51, 100]);
    g.fillStyle = col.lo; g.fill();
    poly(g, [63, 66, 76, 88, 89, 66, 83, 66, 76, 78, 69, 66]);       // えり
    g.fillStyle = '#ffffff'; g.fill();
    rrect(g, 52, 89, 50, 8.5, 3);                                    // おび
    fillStroke(g, GOLD, INK, 4.4); g.fill();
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
    g.beginPath(); g.moveTo(52, 18); g.quadraticCurveTo(64, 11, 80, 13);
    g.strokeStyle = '#4a55b8'; g.lineWidth = 3; g.stroke();
    disc(g, 100, 25, 5.4, INK); disc(g, 100, 25, 3.2, GOLD);
    // 顔（きりっと）
    ell(g, 55.5, 47, 4, 6.2, INK);
    ell(g, 77.5, 47, 4, 6.2, INK);
    disc(g, 54.4, 44.6, 1.5, '#ffffff');
    disc(g, 76.4, 44.6, 1.5, '#ffffff');
    line(g, 47.5, 36.5, 60, 40.5, INK, 3);
    line(g, 86.5, 37, 73.5, 40.5, INK, 3);
    line(g, 61.5, 59.5, 69, 58.2, INK, 2.3);
    ell(g, 47.5, 55, 4, 2.4, 'rgba(255,150,140,0.65)');
    // くびに まいたマフラー（なびく部分は render.js）
    ell(g, 76, 69, 23, 8, col.scarf, INK, 3);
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
  };

  function drawBossBase(g, p) {
    ell(g, 100, 206, 78, 9, 'rgba(22,24,72,0.32)');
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
    function (g, p, kind) {                                         // かぶと
      g.beginPath(); g.moveTo(100, 50); g.quadraticCurveTo(70, 40, 62, 6);
      g.moveTo(100, 50); g.quadraticCurveTo(130, 40, 138, 6);
      g.strokeStyle = INK; g.lineWidth = 17; g.stroke();
      g.strokeStyle = GOLD; g.lineWidth = 10; g.stroke();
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

  // 旗（スキルの印つき）。mark = '+' '−' '×' '÷' または短い文字
  function drawBanner(g, mark, kind) {
    line(g, 10, 150, 10, 6, INK, 6);
    line(g, 10, 150, 10, 6, '#8a5a2a', 2.6);
    disc(g, 10, 6, 5.5, INK); disc(g, 10, 6, 3.2, GOLD);
    rrect(g, 13, 12, 58, 84, 4);
    fillStroke(g, kind === 'gen' ? '#262b66' : '#fff7e0', INK, 5.5); g.fill();
    g.fillStyle = kind === 'gen' ? GOLD : '#e8553d';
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

  // 武将ひとりぶんの絵をまとめて作る
  Art.makeBoss = function (kind, mark) {
    var p = BOSS_PAL[kind] || BOSS_PAL.duel;
    return {
      base: T.sprite(200, 220, 100, 206, function (g) { drawBossBase(g, p); }),
      plates: PLATES.map(function (fn) { return T.sprite(200, 220, 100, 206, function (g) { fn(g, p, kind); }); }),
      banner: T.sprite(76, 156, 10, 150, function (g) { drawBanner(g, mark || '★', kind); }),
      // 部品が割れて飛ぶときの中心（基準点からの位置）
      plateAt: [[-70, -64], [70, -64], [0, -30], [0, -150]],
    };
  };

  Art.buildChars = function (col) {
    Art.hero = T.sprite(150, 150, 75, 142, function (g) { drawHero(g, col); });
    Art.brush = T.sprite(236, 60, 64, 30, function (g) { drawBrush(g, col); });
    Art.heroHand = { x: -2, y: -52 };      // 体の基準点から見た にぎりの位置（論理 px）
    Art.heroNeck = { x: 20, y: -73 };      // マフラーのつけ根
    Art.heroShoulder = { x: 18, y: -64 };
    Art.brushTip = 150;                    // にぎりから穂先まで
  };
})();
