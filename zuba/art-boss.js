/*
 * ズバッと！ほしがえし — 武将の絵（一騎打ち・総大将）と、名乗りの旗。1体ごとの動き・武器・わざは lords.js、にげモクは art-foe.js、主人公は art-chars.js。
 * 体・よろい・かぶとを別々の絵にしておき、1問ごとに よろいが1つずつ割れる（割れたら描かないだけ）。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art;
  var T = Art.tools;
  var INK = ZB.Ink;
  var ell = T.ell, disc = T.disc, rrect = T.rrect, fillStroke = T.fillStroke, line = T.line;
  var GOLD = '#ffc93c';

  function poly(g, pts) {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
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
    duelR: look('#d8584c', '#f28a78', '#a83a36', '#2f3580', '#20245c', '#2f3580', '#20245c', { crest: 'hi' }),
    duelB: look('#4a7fd6', '#82b0f4', '#325aa4', '#e8553d', '#b93a2a', '#e8553d', '#b93a2a', { crest: 'yari' }),
    duelY: look('#e6ac3c', '#ffd47a', '#b67f22', '#a5302e', '#7a2022', '#a5302e', '#7a2022', { crest: 'kuwagata' }),
    duelG: look('#4ca274', '#84cc9e', '#347553', '#d8742c', '#a4521c', '#d8742c', '#a4521c', { crest: 'ushi' }),
    duelP: look('#8a62c8', '#b892ec', '#644296', '#2f9a8c', '#1f6e66', '#2f9a8c', '#1f6e66', { crest: 'hane' }),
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

  // 一騎打ちの5人の、かぶとの かざり（形で だれか分かる）：赤＝ほのお・青＝とがった1本・黄＝くわがた虫・緑＝牛のつの・紫＝羽
  var CREST = {
    hi: function (g) { g.beginPath(); g.moveTo(104, -14); g.bezierCurveTo(126, 10, 142, 20, 130, 50); g.lineTo(70, 50); g.bezierCurveTo(60, 24, 80, 22, 82, 2); g.bezierCurveTo(92, 8, 94, 16, 96, 22); g.bezierCurveTo(104, 12, 106, 0, 104, -14); g.closePath(); fillStroke(g, '#ff7a2c', INK, 6); g.fill(); g.beginPath(); g.moveTo(106, 14); g.bezierCurveTo(116, 28, 122, 34, 116, 50); g.lineTo(86, 50); g.bezierCurveTo(82, 36, 92, 34, 94, 28); g.bezierCurveTo(100, 34, 106, 26, 106, 14); g.closePath(); g.fillStyle = '#ffd84a'; g.fill(); },
    yari: function (g) { poly(g, [100, -34, 116, 22, 108, 50, 92, 50, 84, 22]); fillStroke(g, '#eef2ff', INK, 6); g.fill(); poly(g, [100, -34, 116, 22, 108, 50, 100, 50]); g.fillStyle = '#b4c2e8'; g.fill(); rrect(g, 80, 40, 40, 12, 5); fillStroke(g, GOLD, INK, 5); g.fill(); },
    kuwagata: function (g) { [-1, 1].forEach(function (s) { g.beginPath(); g.moveTo(100 + s * 10, 48); g.bezierCurveTo(100 + s * 54, 40, 100 + s * 56, 0, 100 + s * 22, -20); g.moveTo(100 + s * 45, 14); g.lineTo(100 + s * 26, 14); g.strokeStyle = INK; g.lineWidth = 19; g.stroke(); g.strokeStyle = '#5a3a20'; g.lineWidth = 11; g.stroke(); }); disc(g, 100, 46, 11, INK); disc(g, 100, 46, 7.6, GOLD); },
    ushi: function (g) { [-1, 1].forEach(function (s) { g.beginPath(); g.moveTo(100 + s * 30, 58); g.bezierCurveTo(100 + s * 62, 60, 100 + s * 84, 40, 100 + s * 72, 6); g.bezierCurveTo(100 + s * 66, 26, 100 + s * 50, 34, 100 + s * 26, 36); g.closePath(); fillStroke(g, '#fff3d0', INK, 6); g.fill(); }); T.starPath(g, 100, 42, 15, 6.6); fillStroke(g, GOLD, INK, 5); g.fill(); },
    hane: function (g) { [[-0.5, '#ff8fc0', 48], [0.5, '#ff8fc0', 48], [0, '#ffd84a', 66]].forEach(function (q) { g.save(); g.translate(100, 52); g.rotate(q[0]); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-22, -q[2] * 0.6, 0, -q[2] - 10); g.quadraticCurveTo(22, -q[2] * 0.6, 0, 0); g.closePath(); fillStroke(g, q[1], INK, 5.5); g.fill(); line(g, 0, -6, 0, -q[2] + 6, 'rgba(27,32,80,0.4)', 3); g.restore(); }); disc(g, 100, 50, 9, INK); disc(g, 100, 50, 6, '#ffffff'); },
  };

  // 大王ごとの、体のまわりの形（体より先に かく）
  function spikes(g, list, col, hi) { list.forEach(function (q) { poly(g, q); fillStroke(g, col, INK, 5.5); g.fill(); poly(g, [q[0], q[1], q[2], q[3], (q[0] + q[4]) / 2, (q[1] + q[5]) / 2]); g.fillStyle = hi; g.fill(); }); }
  var BACK = {
    himawari: function (g) { var i, a; for (i = 0; i < 13; i++) { a = 2.5 + i * 0.342; g.save(); g.translate(100 + Math.cos(a) * 72, 126 + Math.sin(a) * 66); g.rotate(a + 1.57); g.beginPath(); g.ellipse(0, 0, 15, 27, 0, 0, 6.283); fillStroke(g, i % 2 ? '#ffd23c' : '#ffb52e', INK, 5); g.fill(); g.restore(); } },
    takenoko: function (g) { [[-0.9, 34, 150], [-0.5, 26, 120], [0.9, 166, 150], [0.5, 174, 120], [-1.3, 26, 176], [1.3, 174, 176]].forEach(function (q) { g.save(); g.translate(q[1], q[2]); g.rotate(q[0]); g.beginPath(); g.moveTo(0, 16); g.quadraticCurveTo(-15, -14, 0, -46); g.quadraticCurveTo(15, -14, 0, 16); fillStroke(g, '#6cc05a', INK, 5); g.fill(); g.restore(); }); },
    baketsu: function (g) { [[26, 176, 26], [174, 176, 26], [8, 192, 16], [192, 192, 16]].forEach(function (q) { disc(g, q[0], q[1], q[2] + 5, INK); disc(g, q[0], q[1], q[2], '#ffffff'); disc(g, q[0] + 5, q[1] + 6, q[2] * 0.72, '#dbe6fa'); }); },
    nami: function (g) { [[1, 0], [-1, 200]].forEach(function (q) { g.save(); g.translate(q[1], 0); g.scale(q[0], 1); g.beginPath(); g.moveTo(58, 200); g.bezierCurveTo(-10, 204, -34, 150, 2, 112); g.bezierCurveTo(-4, 142, 24, 150, 30, 126); g.bezierCurveTo(46, 150, 52, 170, 58, 200); g.closePath(); fillStroke(g, '#54b8e8', INK, 5.5); g.fill(); g.beginPath(); g.moveTo(2, 176); g.bezierCurveTo(-10, 158, -10, 140, 0, 126); g.strokeStyle = '#e8faff'; g.lineWidth = 5; g.stroke(); g.restore(); }); },
    hono: function (g) { spikes(g, [[34, 198, -16, 176, 40, 128], [42, 140, -10, 104, 60, 96], [166, 198, 216, 176, 160, 128], [158, 140, 210, 104, 140, 96]], '#4a2c38', '#7a4a50'); },
    chochin: function (g) { [[8, 118], [192, 118]].forEach(function (q) { line(g, 100, 60, q[0], q[1] - 22, INK, 6); line(g, 100, 60, q[0], q[1] - 22, '#ffc93c', 2.6); ell(g, q[0], q[1], 19, 23, '#ffb03a', INK, 5); ell(g, q[0], q[1], 9, 15, 'rgba(255,248,190,0.9)'); g.fillStyle = INK; g.fillRect(q[0] - 10, q[1] - 26, 20, 6); g.fillRect(q[0] - 10, q[1] + 20, 20, 6); }); },
    inazuma: function (g) { var i, a, x, y; g.beginPath(); g.arc(100, 118, 96, Math.PI * 1.02, Math.PI * 1.98); g.strokeStyle = INK; g.lineWidth = 11; g.stroke(); g.strokeStyle = '#ffc93c'; g.lineWidth = 5; g.stroke(); for (i = 0; i < 5; i++) { a = Math.PI * (1.08 + i * 0.21); x = 100 + Math.cos(a) * 96; y = 118 + Math.sin(a) * 96; disc(g, x, y, 21, INK); disc(g, x, y, 16.5, '#e8553d'); disc(g, x, y, 11, '#fff3d0'); } },
    suisho: function (g) { spikes(g, [[46, 176, -26, 150, 40, 128], [44, 134, -20, 78, 66, 96], [154, 176, 226, 150, 160, 128], [156, 134, 220, 78, 134, 96]], '#b48cff', '#ecdcff'); },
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
    if (kind === 'gen' && BACK[p.orn]) BACK[p.orn](g, p);              // 大王ごとの 体のまわり（花びら・葉・岩・たいこ…）：黒い影だけでも だれか分かる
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
      if (kind !== 'gen' && CREST[p.crest]) CREST[p.crest](g);
      g.beginPath();
      if (kind === 'gen') {
        g.moveTo(100, 52); g.bezierCurveTo(60, 50, 40, 26, 44, -12);
        g.moveTo(100, 52); g.bezierCurveTo(140, 50, 160, 26, 156, -12);
      } else if (!p.crest) {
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
      else if (!p.crest) {
        disc(g, 100, 52, 9, INK); disc(g, 100, 52, 6, GOLD);
      }
    },
  ];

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
    var key = BOSS_LOOK[String(name || '').split('@')[0]] ? name : kind, p = lookFor(key, kind), list = PLATES;
    if (bodies[key]) return bodies[key];
    bodyKeys.push(key);
    while (bodyKeys.length > BODY_MAX) delete bodies[bodyKeys.shift()];      // 古い見た目から捨てる（1種類で 4MB ほど）
    // 総大将は、マントと大きな くわがた のぶん、絵のまわりに余白を足す（基準点は同じ足もと）
    var px = kind === 'gen' ? 30 : 0, py = 34;
    function spr(fn) { return T.sprite(200 + px * 2, 220 + py, 100 + px, 206 + py, function (g) { g.translate(px, py); fn(g); }); }
    return (bodies[key] = {
      base: spr(function (g) { drawBossBase(g, p, kind); }),
      ko: T.sprite(126, 100, 38, 134, function (g) { g.translate(-62, -72); drawKo(g, p); }),      // 基準点は体の絵と同じ足もと
      plates: list.map(function (fn) { return spr(function (g) { fn(g, p, kind); }); }),
      // 部品が割れて飛ぶときの中心（基準点からの位置）
      plateAt: [[-70, -64], [70, -64], [0, -30], [0, -150]],
    });
  }
  Art.bannerOf = function (kind, mark, flag) {
    var key = kind + '|' + (mark || '★') + '|' + (flag | 0), bn = banners.get(key);
    if (!bn) {
      bn = T.sprite(76, 156, 10, 150, function (g) { drawBanner(g, mark || '★', kind, flag); });
      if (banners.size > 24) banners.delete(banners.keys().next().value);
      banners.set(key, bn);
    }
    return bn;
  };
  Art.makeBoss = function (kind, mark, flag, name) {
    var b = bodyOf(kind, name);
    return { base: b.base, ko: b.ko, plates: b.plates, plateAt: b.plateAt, banner: Art.bannerOf(kind, mark, flag) };
  };
  // 先に作っておく（1回に1種類。数 ms ずつ）
  Art.warmBoss = function (kind, name) { Art.makeBoss(kind, kind === 'gen' ? '★' : '+', 0, name); };
  // 図鑑：小さな Canvas に じかに描く（よろい・かぶと こみ）。shade を渡すと、その色の かげ絵
  Art.bossTo = function (g, kind, name, x, y, k, shade) {
    var p = lookFor(name, kind), s = T.sprite(270, 260, 135, 240, function (q) { q.translate(35, 34); drawBossBase(q, p, kind); PLATES.forEach(function (fn) { fn(q, p, kind); }); if (shade) { q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = shade; q.fillRect(0, 0, 9999, 9999); } }, Math.max(1, Math.min(2, k * 2.4)));
    Art.put(g, s, x, y, k);
  };
  Art.resetBoss = function () { bodies = {}; bodyKeys.length = 0; banners.clear(); };
})();
