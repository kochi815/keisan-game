/*
 * ズバッと！ほしがえし — 一騎打ちの8人の絵（国ごとに1人。stages.js の ZB.Rivals）
 *   r_kusa  かぶと虫 … 大きな まるい たて（2回で 半分ずつ割れる）
 *   r_take  たぬき   … 葉っぱで ふえる。竹の かさ
 *   r_yuki  氷の おひめさま … 三角の きもの・長い かみ・扇が2つ
 *   r_umi   かに     … よこ長。大きな はさみ
 *   r_kazan 炎の とかげ … たて長。もえる かみと しっぽ
 *   r_machi 花火の 女の子 … 小さくて おだんご頭。花火の つつが2本
 *   r_kumo  からす天ぐ … つばさ・くちばし・羽の うちわ
 *   r_hoshi 月の ひめ … 三日月に すわって うかぶ
 * 形は「黒い かげだけで だれか分かる」ように。顔は2種類：小2（まるい目・ほっぺ）と 小5（切れ長の目・まゆが太い）。
 * 200×220 の箱、足もと (100, 206)、右向き（主人公を見る）。base ＝ ふつう／ko ＝ 目を回した顔（絵ぜんぶ）／plates ＝ 割れて飛ぶ部品3つ（一撃ごとに1つ）／wings ＝ 体のうしろで はばたく つばさ（天ぐだけ）
 * 動き（登場・技・受けたとき・負け方）は rival.js。
 */
(function () {
  'use strict';
  var ZB = window.ZB, Art = ZB.Art, T = Art.tools, INK = ZB.Ink, GOLD = '#ffc93c', TAU = Math.PI * 2;
  var ell = T.ell, disc = T.disc, rrect = T.rrect, fillStroke = T.fillStroke, line = T.line, star = T.starPath;

  function poly(g, p) { g.beginPath(); g.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); }
  function bez(g, p) { g.beginPath(); g.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 6) g.bezierCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5]); g.closePath(); }
  function shape(g, p, c, lw) { bez(g, p); fillStroke(g, c, INK, lw || 7); g.fill(); }
  function cut(g, p, c, lw) { poly(g, p); fillStroke(g, c, INK, lw || 6.4); g.fill(); }
  function inside(g, p, fn) { g.save(); bez(g, p); g.clip(); fn(); g.restore(); }
  function limb(g, p, c, w) { g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[2], p[3], p[4], p[5]); g.strokeStyle = INK; g.lineWidth = w + 7; g.stroke(); g.strokeStyle = c; g.lineWidth = w; g.stroke(); }
  function curve(g, p, c, w) { g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[2], p[3], p[4], p[5]); g.strokeStyle = c; g.lineWidth = w; g.stroke(); }
  function flake(g, x, y, r, c, w) { for (var i = 0; i < 3; i++) { var a = i * Math.PI / 3 + 0.52; line(g, x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r, c, w); } }

  // ------------------------------------------------------------ 顔。(x, y) = 目と目の まん中、s = 大きさ、d = 目の間の半分
  // o = { kid, ko, d, lash: まつげ, skin2: ほっぺの色, girl, mouth: false なら口なし }
  function face(g, x, y, s, o) {
    var d = (o.d || 19) * s, i, e, a, r;
    g.lineCap = g.lineJoin = 'round';
    if (o.ko) {                                        // うずまきの目・ぽかんと開いた口
      for (i = -1; i < 2; i += 2) { e = x + i * d; ell(g, e, y, 12.5 * s, 13.5 * s, '#ffffff', INK, 3.6 * s); g.beginPath(); for (a = 0; a <= 24; a++) { r = 0.6 + a * 0.38; g.lineTo(e + Math.cos(a * 0.54) * r * s, y + Math.sin(a * 0.54) * r * s); } g.strokeStyle = INK; g.lineWidth = 3 * s; g.stroke(); }
      line(g, x - d - 9 * s, y - 16 * s, x - d + 9 * s, y - 21 * s, INK, 5 * s); line(g, x + d - 9 * s, y - 21 * s, x + d + 9 * s, y - 16 * s, INK, 5 * s);
      if (o.mouth !== false) { ell(g, x, y + 21 * s, 8 * s, 6.4 * s, '#8a2438', INK, 3.6 * s); ell(g, x, y + 24 * s, 4.6 * s, 2.6 * s, '#ff9a9a'); }
      g.beginPath(); g.moveTo(x + d + 17 * s, y - 24 * s); g.quadraticCurveTo(x + d + 26 * s, y - 10 * s, x + d + 17 * s, y - 8 * s); g.quadraticCurveTo(x + d + 8 * s, y - 10 * s, x + d + 17 * s, y - 24 * s); fillStroke(g, '#bfe8ff', INK, 3 * s); g.fill();
      return;
    }
    if (o.kid) {                                       // 小2：まるくて大きい目。いたずらっぽい
      for (i = -1; i < 2; i += 2) {
        e = x + i * d;
        ell(g, e, y, 12 * s, 14.5 * s, '#ffffff', INK, 3.8 * s); ell(g, e + 3 * s, y + 1.4 * s, 7.4 * s, 9.6 * s, INK); disc(g, e + 0.6 * s, y - 3 * s, 3.4 * s, '#ffffff'); disc(g, e + 5.6 * s, y + 5 * s, 1.7 * s, o.eye || '#9fd4ff');
        if (o.girl) { line(g, e + i * 10 * s, y - 9 * s, e + i * 16 * s, y - 14 * s, INK, 3.4 * s); line(g, e + i * 12 * s, y - 4 * s, e + i * 18.5 * s, y - 6 * s, INK, 3 * s); }
      }
      line(g, x - d - 9 * s, y - 24 * s, x - d + 8 * s, y - 19 * s, INK, 4.6 * s); line(g, x + d + 9 * s, y - 24 * s, x + d - 8 * s, y - 19 * s, INK, 4.6 * s);
      ell(g, x - d - 11 * s, y + 15 * s, 7 * s, 4.4 * s, 'rgba(255,110,120,0.6)'); ell(g, x + d + 11 * s, y + 15 * s, 7 * s, 4.4 * s, 'rgba(255,110,120,0.6)');
      if (o.mouth !== false) { g.beginPath(); g.moveTo(x - 8 * s, y + 17 * s); g.quadraticCurveTo(x + 2 * s, y + 30 * s, x + 13 * s, y + 15 * s); g.closePath(); fillStroke(g, '#a02c44', INK, 3.6 * s); g.fill(); poly(g, [x + 3 * s, y + 17 * s, x + 10 * s, y + 16 * s, x + 7 * s, y + 22 * s]); g.fillStyle = '#ffffff'; g.fill(); }
      return;
    }
    for (i = -1; i < 2; i += 2) {                      // 小5：切れ長の目。上まぶたを まゆで切る
      e = x + i * d;
      g.save(); g.beginPath(); g.moveTo(e - 16 * s, y - (i < 0 ? 13 : 3) * s); g.lineTo(e + 16 * s, y - (i < 0 ? 3 : 13) * s); g.lineTo(e + 18 * s, y + 18 * s); g.lineTo(e - 18 * s, y + 18 * s); g.closePath(); g.clip();
      ell(g, e, y, 13 * s, 11.5 * s, '#ffffff', INK, 3.8 * s); ell(g, e + 4 * s, y + 1 * s, 6 * s, 8 * s, o.eye || INK); ell(g, e + 4.4 * s, y + 1.4 * s, 3.4 * s, 5.4 * s, INK); disc(g, e + 2.2 * s, y - 1.6 * s, 2.2 * s, '#ffffff'); g.restore();
      line(g, e - 15 * s, y - (i < 0 ? 13 : 3.4) * s, e + 15 * s, y - (i < 0 ? 3.4 : 13) * s, INK, 5 * s);
      if (o.girl) line(g, e + i * 14 * s, y - 11 * s, e + i * 21 * s, y - 17 * s, INK, 3.6 * s); else line(g, e - i * 6 * s, y - 12.5 * s, e + i * 15 * s, y - 20 * s, INK, 5.6 * s);
    }
    if (o.mouth !== false) { g.beginPath(); if (o.girl) { g.moveTo(x - 5 * s, y + 19 * s); g.quadraticCurveTo(x + 3 * s, y + 24 * s, x + 11 * s, y + 17 * s); } else { g.moveTo(x - 11 * s, y + 21 * s); g.quadraticCurveTo(x + 3 * s, y + 25 * s, x + 15 * s, y + 16 * s); } g.strokeStyle = INK; g.lineWidth = 4 * s; g.stroke(); if (!o.girl) { poly(g, [x + 5 * s, y + 22 * s, x + 12 * s, y + 19 * s, x + 10 * s, y + 27 * s]); fillStroke(g, '#ffffff', INK, 2.4 * s); g.fill(); } }
  }
  function mix(o, more) { var q = {}, k; for (k in o) q[k] = o[k]; for (k in more) q[k] = more[k]; return q; }
  function belly(g, x, y, r) { star(g, x, y, r, r * 0.45); fillStroke(g, '#ffd84a', INK, 4); g.fill(); }       // のみこんだ星

  // ------------------------------------------------------------ 8人。base(g, o)・plates = [{ box: [x, y, w, h], draw(g, o) }]（割れる順）・hue = ひけらかしの色（帯・光）
  var R = {};

  // ---- かぶと虫：どっしり まるい体・Yの字の つの・まるい大だて
  R.r_kusa = {
    hue: '#7cc04a',
    base: function (g, o) {
      var S = [18, 150, 6, 92, 44, 52, 92, 52, 146, 52, 182, 92, 176, 148, 172, 190, 140, 204, 98, 204, 52, 204, 24, 190, 18, 150], H = [66, 96, 64, 62, 92, 46, 118, 48, 150, 50, 172, 72, 170, 102, 168, 132, 146, 146, 118, 146, 88, 146, 68, 130, 66, 96];
      limb(g, [40, 176, 14, 176, 4, 196], '#5a2f18', 9); limb(g, [34, 150, 4, 144, -8, 158], '#5a2f18', 9);
      ell(g, 70, 203, 20, 9, '#5a2f18', INK, 5); ell(g, 134, 203, 20, 9, '#5a2f18', INK, 5);
      shape(g, S, '#8a4a22');
      inside(g, S, function () { ell(g, 58, 84, 40, 34, '#b8703a'); ell(g, 100, 214, 100, 26, '#5e3016'); line(g, 84, 50, 60, 206, '#5e3016', 6); ell(g, 44, 80, 13, 8, 'rgba(255,232,190,0.6)'); });
      // つの：太い1本から先が二またに
      g.beginPath(); g.moveTo(98, 60); g.bezierCurveTo(98, 26, 108, 2, 132, -12); g.moveTo(132, -12); g.quadraticCurveTo(132, -34, 116, -48); g.moveTo(132, -12); g.quadraticCurveTo(152, -14, 172, -30); g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 25; g.stroke(); g.strokeStyle = '#6e3a1a'; g.lineWidth = 17; g.stroke();
      g.beginPath(); g.moveTo(95, 46); g.bezierCurveTo(96, 24, 106, 4, 124, -10); g.strokeStyle = '#b8703a'; g.lineWidth = 5; g.stroke();
      shape(g, H, '#f2c078'); inside(g, H, function () { ell(g, 118, 44, 60, 22, '#6e3a1a'); ell(g, 118, 58, 44, 9, '#b8703a'); });
      bez(g, H); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
      face(g, 128, 98, 0.92, mix(o, {}));
      belly(g, 92, 172, 15);
      limb(g, [44, 118, 24, 130, 34, 152], '#5a2f18', 11);
    },
    plates: [
      { box: [140, 104, 76, 112], draw: function (g) { shield(g, 1); } },
      { box: [82, 104, 76, 112], draw: function (g) { shield(g, -1); } },
      { box: [48, 40, 124, 48], draw: function (g) {             // ひたいの 葉っぱ かぶと
        cut(g, [58, 74, 76, 50, 118, 42, 156, 52, 168, 76, 118, 66], '#5cb04a', 6); line(g, 118, 44, 118, 64, '#2f7a34', 4); line(g, 86, 54, 92, 68, '#2f7a34', 3.4); line(g, 146, 54, 142, 68, '#2f7a34', 3.4); disc(g, 118, 58, 8, INK); disc(g, 118, 58, 5, GOLD);
      } },
    ],
  };
  function shield(g, side) {                                      // まるい木の大だて。side = 1 右半分 / −1 左半分（ぎざぎざに割れる）
    var cx = 148, cy = 160, r = 47, i;
    g.save();
    g.beginPath(); g.moveTo(cx, cy - 80); g.lineTo(cx + 9, cy - 36); g.lineTo(cx - 8, cy - 12); g.lineTo(cx + 9, cy + 14); g.lineTo(cx - 6, cy + 40); g.lineTo(cx, cy + 80); g.lineTo(cx + side * 90, cy + 80); g.lineTo(cx + side * 90, cy - 80); g.closePath(); g.clip();
    disc(g, cx, cy, r + 4, INK); disc(g, cx, cy, r, '#c88a48');
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip(); for (i = -2; i < 3; i++) line(g, cx + i * 21, cy - r, cx + i * 21, cy + r, '#8f5a26', 4); disc(g, cx - 26, cy - 30, 26, 'rgba(255,236,190,0.35)'); g.restore();
    g.beginPath(); g.arc(cx, cy, r - 6, 0, TAU); g.strokeStyle = '#f0c050'; g.lineWidth = 9; g.stroke();
    disc(g, cx, cy, 22, INK); disc(g, cx, cy, 18, '#f0c050'); star(g, cx, cy + 1, 13, 5.8); g.fillStyle = '#fff6c4'; g.fill();
    for (i = 0; i < 8; i++) disc(g, cx + Math.cos(i * 0.785 + 0.39) * (r - 6), cy + Math.sin(i * 0.785 + 0.39) * (r - 6), 3, INK);
    g.restore();
  }

  // ---- たぬき：しましまの大きな しっぽ・まるい はら・頭に 葉っぱ
  R.r_take = {
    hue: '#4ab07a',
    base: function (g, o) {
      var Tl = [52, 178, 20, 206, -36, 196, -40, 148, -44, 100, -14, 74, 8, 88, 28, 100, 12, 124, 22, 142, 30, 156, 48, 158, 52, 178], B = [42, 150, 40, 104, 68, 88, 102, 88, 140, 88, 164, 106, 162, 150, 160, 188, 136, 204, 102, 204, 66, 204, 44, 188, 42, 150], H = [40, 74, 30, 34, 62, 12, 104, 12, 148, 12, 176, 36, 168, 76, 180, 84, 184, 94, 176, 100, 160, 112, 136, 116, 104, 116, 72, 116, 48, 112, 34, 100, 26, 92, 30, 82, 40, 74];
      shape(g, Tl, '#8c7a68'); inside(g, Tl, function () { [[-50, 158, 30, 176], [-54, 122, 24, 134], [-34, 84, 30, 100]].forEach(function (q) { line(g, q[0], q[1], q[2], q[3], '#4a3e3c', 15); }); });
      cut(g, [40, 38, 36, -4, 70, 16], '#8c7a68', 7); cut(g, [166, 38, 168, -4, 136, 16], '#8c7a68', 7); poly(g, [46, 26, 44, 8, 58, 18]); g.fillStyle = '#4a3e3c'; g.fill(); poly(g, [160, 26, 161, 8, 148, 18]); g.fill();
      ell(g, 74, 203, 19, 8.6, '#4a3e3c', INK, 5); ell(g, 132, 203, 19, 8.6, '#4a3e3c', INK, 5);
      shape(g, B, '#8c7a68'); inside(g, B, function () { ell(g, 108, 158, 42, 44, '#f4e4c4'); });
      shape(g, H, '#a89480'); inside(g, H, function () { ell(g, 104, 122, 60, 40, '#f4e4c4'); ell(g, 80, 66, 24, 20, '#4a3e3c'); ell(g, 138, 64, 23, 20, '#4a3e3c'); disc(g, 66, 26, 22, '#c4b29c'); });
      face(g, 110, 64, 0.94, mix(o, { mouth: true, d: 24 }));
      ell(g, 112, 78, 6, 4.4, INK); disc(g, 110, 76.6, 1.5, '#ffffff');
      belly(g, 108, 176, 15);
      limb(g, [50, 128, 24, 126, 22, 108], '#8c7a68', 14);
      // 指のしるし（へんしんの ポーズ）：右手は 前へ
      limb(g, [152, 132, 178, 134, 176, 112], '#8c7a68', 14);
      // 葉っぱ
      g.save(); g.translate(104, 10); g.rotate(-0.16); g.beginPath(); g.moveTo(-6, 4); g.quadraticCurveTo(-34, -14, -4, -40); g.quadraticCurveTo(30, -24, -6, 4); fillStroke(g, '#6cc84e', INK, 6); g.fill(); line(g, -5, 2, -3, -32, '#3a8a34', 3.6); g.restore();
    },
    plates: [
      { box: [22, -34, 168, 74], draw: function (g) {             // 竹の かさ
        cut(g, [30, 34, 104, -28, 178, 34, 146, 28, 104, 24, 62, 28], '#e0c070', 6.6); [[104, -26, 60, 28], [104, -26, 88, 26], [104, -26, 120, 26], [104, -26, 150, 28]].forEach(function (q) { line(g, q[0], q[1], q[2], q[3], '#a8843a', 3.6); }); curve(g, [50, 18, 104, 4, 160, 18], '#a8843a', 3.6);
      } },
      { box: [54, 106, 104, 40], draw: function (g) { rrect(g, 60, 112, 90, 26, 8); fillStroke(g, '#3f9a68', INK, 6); g.fill(); [78, 96, 114, 132].forEach(function (x) { line(g, x, 115, x, 135, '#2a6e48', 4); }); g.fillStyle = '#a4dc80'; g.fillRect(64, 116, 82, 4); } },
      { box: [40, 92, 130, 34], draw: function (g) { limb(g, [54, 104, 106, 126, 158, 102], '#e8553d', 12); cut(g, [58, 104, 44, 96, 46, 120], '#e8553d', 5); } },
    ],
  };

  // ---- 氷の おひめさま：大きな三角の きもの・まっすぐ長い かみ・扇2つ。足は見えない（ういている）
  R.r_yuki = {
    hue: '#8fd8ff', girl: true,
    base: function (g, o) {
      var Hr = [64, 40, 40, 70, 40, 130, 22, 190, 40, 184, 48, 196, 60, 186, 70, 198, 80, 184, 92, 178, 92, 120, 96, 60, 90, 40, 74, 30, 64, 40], Hr2 = [140, 40, 166, 62, 158, 120, 176, 176, 162, 172, 154, 184, 146, 172, 134, 170, 126, 110, 122, 60, 126, 36, 134, 32, 140, 40], K = [104, 92, 132, 92, 146, 104, 152, 128, 166, 164, 184, 184, 194, 200, 168, 194, 160, 210, 140, 198, 122, 212, 110, 198, 92, 212, 76, 198, 60, 210, 46, 196, 18, 202, 34, 184, 48, 160, 58, 126, 64, 104, 78, 92, 104, 92];
      g.globalAlpha = 0.5; ell(g, 104, 208, 74, 8, '#bfe4ff'); g.globalAlpha = 1;
      shape(g, Hr, '#a9c4f4'); shape(g, Hr2, '#a9c4f4'); curve(g, [58, 74, 50, 130, 40, 176], '#dcebff', 5);
      shape(g, K, '#ffffff'); inside(g, K, function () { ell(g, 106, 214, 100, 34, '#a8d8ff'); ell(g, 106, 222, 90, 26, '#6cb4f0'); [[64, 172, 10], [146, 168, 11], [104, 184, 9], [84, 146, 6]].forEach(function (q) { flake(g, q[0], q[1], q[2], q[2] > 9 ? '#ffffff' : '#8fc4f8', 3.4); }); poly(g, [82, 90, 106, 128, 130, 90]); g.fillStyle = '#cfe4ff'; g.fill(); line(g, 80, 90, 106, 128, '#7a8ae0', 6); line(g, 132, 90, 106, 128, '#7a8ae0', 6); });
      rrect(g, 66, 124, 80, 19, 5); fillStroke(g, '#7a6ad8', INK, 5.6); g.fill(); star(g, 106, 134, 9, 4); g.fillStyle = '#ffd84a'; g.fill();
      // そで：左右に ひろがる
      cut(g, [70, 102, 34, 96, 10, 124, 30, 146, 66, 124], '#ffffff', 6); poly(g, [16, 122, 30, 142, 40, 136, 24, 116]); g.fillStyle = '#8fc4f8'; g.fill();
      cut(g, [140, 102, 172, 92, 194, 114, 178, 138, 146, 124], '#ffffff', 6); poly(g, [188, 112, 176, 134, 166, 130, 180, 104]); g.fillStyle = '#8fc4f8'; g.fill();
      disc(g, 20, 126, 9, INK); disc(g, 20, 126, 6, '#fff0e8'); disc(g, 188, 116, 9, INK); disc(g, 188, 116, 6, '#fff0e8');
      // 顔と前髪
      ell(g, 106, 58, 41, 39, '#fff4ee', INK, 6); face(g, 114, 62, 0.86, mix(o, { girl: 1, eye: '#5a8cf0', d: 18 }));
      shape(g, [62, 66, 54, 20, 82, 10, 106, 10, 140, 10, 156, 34, 150, 66, 146, 56, 142, 44, 136, 40, 124, 44, 112, 36, 106, 26, 98, 42, 82, 44, 72, 46, 66, 52, 64, 60, 62, 66], '#bcd4fa', 6); curve(g, [76, 26, 90, 16, 116, 17], '#f0f7ff', 6);
    },
    plates: [
      { box: [176, 52, 74, 84], draw: function (g) { fan(g, 190, 116, 0.5); } },
      { box: [-40, 58, 74, 84], draw: function (g) { fan(g, 18, 126, -0.62); } },
      { box: [66, -34, 80, 60], draw: function (g) { [[80, 18, 74, -4, 88, 4, 92, 18], [132, 18, 138, -4, 124, 4, 120, 18], [94, 18, 98, -14, 106, -28, 114, -14, 118, 18]].forEach(function (q, i) { cut(g, q, i > 1 ? '#8fe0ff' : '#c8f0ff', 5.4); }); poly(g, [106, -24, 100, -12, 104, 14, 106, 14]); g.fillStyle = '#ffffff'; g.fill(); disc(g, 106, 14, 6, INK); disc(g, 106, 14, 3.6, '#ffd84a'); } },
    ],
  };
  function fan(g, x, y, r) {
    g.save(); g.translate(x, y); g.rotate(r);
    var i, a; g.beginPath(); g.moveTo(0, 6); g.arc(0, 0, 56, -2.36, -0.78); g.closePath(); fillStroke(g, '#d8f2ff', INK, 6); g.fill();
    g.beginPath(); g.arc(0, 0, 47, -2.3, -0.84); g.strokeStyle = '#6cb4f0'; g.lineWidth = 9; g.stroke();
    for (i = 0; i < 5; i++) { a = -2.3 + i * 0.365; line(g, Math.cos(a) * 8, Math.sin(a) * 8, Math.cos(a) * 54, Math.sin(a) * 54, 'rgba(60,90,180,0.45)', 2.6); }
    flake(g, 0, -31, 8, '#ffffff', 3.6); disc(g, 0, 2, 6, INK); disc(g, 0, 2, 3.4, GOLD); g.restore();
  }

  // ---- かに：いちばん よこに長い。目は とび出している
  R.r_umi = {
    hue: '#ff7a4a',
    base: function (g, o) {
      var S = [22, 154, 14, 112, 54, 92, 102, 92, 152, 92, 190, 112, 182, 154, 176, 186, 142, 196, 102, 196, 60, 196, 28, 186, 22, 154], i;
      [[40, 176, 10, 176, 4, 204], [58, 188, 34, 196, 34, 208], [164, 176, 192, 176, 198, 204], [146, 188, 168, 196, 168, 208]].forEach(function (q) { limb(g, q, '#d8482c', 10); });
      limb(g, [36, 130, -14, 130, -16, 84], '#ff7a4a', 17); limb(g, [168, 130, 208, 128, 212, 92], '#ff7a4a', 17);
      claw(g, -20, 60, -0.28, 0.94); claw(g, 214, 62, 0.34, 1.16);
      limb(g, [82, 104, 78, 84, 80, 72], '#ff7a4a', 9); limb(g, [132, 104, 136, 82, 136, 68], '#ff7a4a', 9);
      shape(g, S, '#ff7a4a'); inside(g, S, function () { ell(g, 62, 112, 42, 22, '#ffaa80'); ell(g, 102, 204, 90, 26, '#d8482c'); [[44, 144, 7], [160, 142, 7], [150, 122, 5], [52, 124, 4]].forEach(function (q) { disc(g, q[0], q[1], q[2], '#ffd0a8'); }); });
      // 目
      if (o.ko) face(g, 108, 66, 1, mix(o, { d: 28, mouth: false }));
      else face(g, 108, 66, 1.02, mix(o, { d: 28, mouth: false }));
      // 口と あわ
      g.beginPath(); if (o.ko) g.ellipse(106, 140, 12, 9, 0, 0, TAU); else { g.moveTo(82, 132); g.quadraticCurveTo(108, 156, 134, 130); g.closePath(); } fillStroke(g, '#8a2438', INK, 5); g.fill();
      if (!o.ko) { poly(g, [92, 134, 102, 137, 98, 145]); g.fillStyle = '#ffffff'; g.fill(); poly(g, [116, 137, 126, 133, 122, 144]); g.fill(); }
      belly(g, 104, 172, 14);
    },
    plates: [
      { box: [36, 94, 60, 62], draw: function (g) { shell(g, 64, 124); } },
      { box: [118, 142, 66, 60], draw: function (g) { shell(g, 150, 170); } },
      { box: [74, 78, 64, 42], draw: function (g) { star(g, 106, 100, 25, 12, 5, -1.4); fillStroke(g, '#ffd84a', INK, 6); g.fill(); [[106, 100], [106, 88], [96, 104], [116, 104]].forEach(function (q) { disc(g, q[0], q[1], 2.6, '#e88a2c'); }); } },
    ],
  };
  function claw(g, x, y, r, k) {                                  // はさみ：上に ひらく
    g.save(); g.translate(x, y); g.rotate(r); g.scale(k, k);
    var A = [-20, 26, -40, 6, -40, -34, -14, -52, -20, -30, -10, -14, 2, -8, 2, -26, 14, -44, 30, -46, 42, -20, 32, 12, 14, 26, 4, 34, -10, 34, -20, 26];
    shape(g, A, '#ff7a4a', 7); inside(g, A, function () { ell(g, -26, -8, 9, 24, '#ffaa80'); });
    curve(g, [-10, 24, 0, 30, 12, 22], '#d8482c', 5); g.restore();
  }
  function shell(g, x, y) { var P = [x - 26, y + 8, x - 30, y - 18, x - 10, y - 26, x, y - 26, x + 14, y - 26, x + 30, y - 14, x + 26, y + 8, x + 12, y + 24, x - 12, y + 24, x - 26, y + 8]; shape(g, P, '#ffe0ec', 6); [-16, -5, 6, 17].forEach(function (d) { line(g, x, y + 17, x + d, y - 18, '#f08cb4', 3.4); }); disc(g, x, y + 17, 6, INK); disc(g, x, y + 17, 3.4, '#ffffff'); }

  // ---- 炎の とかげ：ひょろ長い体・もえ上がる かみ・火のついた しっぽ
  R.r_kazan = {
    hue: '#ff5a2c',
    base: function (g, o) {
      var B = [66, 160, 62, 128, 70, 104, 102, 104, 134, 104, 144, 126, 142, 160, 140, 190, 126, 204, 104, 204, 80, 204, 68, 190, 66, 160], H = [56, 84, 52, 58, 74, 44, 102, 44, 136, 44, 164, 58, 170, 82, 176, 100, 156, 114, 130, 116, 96, 118, 62, 114, 56, 84];
      limb(g, [74, 182, 24, 200, 6, 160], '#4a2c3c', 17); if (!o.out) flameAt(g, 4, 156, 0.74, -0.3);
      ell(g, 82, 203, 18, 8.4, '#4a2c3c', INK, 5); ell(g, 126, 203, 18, 8.4, '#4a2c3c', INK, 5);
      if (!o.out) flameHair(g); else { limb(g, [92, 52, 84, 26, 100, 18], '#8a90ac', 6); limb(g, [106, 50, 108, 20, 126, 14], '#8a90ac', 6); limb(g, [80, 56, 62, 38, 66, 24], '#8a90ac', 6); }      // 火が消えたら、ちりちりの かみだけ
      shape(g, B, '#4a2c3c'); inside(g, B, function () { ell(g, 110, 166, 27, 44, '#ffb45a'); [142, 158, 174, 190].forEach(function (y) { line(g, 86, y, 134, y, '#e07a2c', 3.6); }); });
      shape(g, H, '#5a3648'); inside(g, H, function () { ell(g, 116, 112, 58, 22, '#ffb45a'); ell(g, 76, 58, 26, 13, '#8a5a70'); });
      face(g, 116, 80, 0.92, mix(o, { eye: '#e83a1c', d: 20 }));
      disc(g, 158, 88, 2.6, INK); disc(g, 164, 95, 2.4, INK);
      belly(g, 108, 186, 12);
      limb(g, [74, 124, 48, 134, 54, 158], '#5a3648', 12); limb(g, [136, 124, 164, 130, 176, 140], '#5a3648', 12);
    },
    plates: [
      { box: [124, 108, 64, 48], draw: function (g) { shape(g, [130, 128, 130, 118, 146, 116, 158, 119, 174, 123, 180, 134, 175, 148, 164, 143, 148, 140, 132, 142, 128, 136, 128, 132, 130, 128], '#c43a34', 6); line(g, 138, 125, 170, 135, GOLD, 4); } },
      { box: [62, 124, 90, 48], draw: function (g) { cut(g, [72, 130, 142, 130, 146, 158, 108, 168, 68, 158], '#c43a34', 6); line(g, 74, 139, 141, 139, GOLD, 4); star(g, 107, 152, 9, 4); g.fillStyle = GOLD; g.fill(); } },
      { box: [28, 40, 146, 48], draw: function (g) { limb(g, [58, 66, 112, 46, 168, 64], '#ffffff', 11); cut(g, [62, 64, 34, 54, 40, 70, 30, 82, 60, 74], '#ffffff', 5); disc(g, 122, 56, 7, '#e8553d'); } },
    ],
  };
  function flamePath(g, k) { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-34 * k, -4 * k, -34 * k, -40 * k, -12 * k, -60 * k); g.bezierCurveTo(-14 * k, -76 * k, -2 * k, -88 * k, 8 * k, -98 * k); g.bezierCurveTo(6 * k, -76 * k, 34 * k, -56 * k, 28 * k, -26 * k); g.bezierCurveTo(26 * k, -8 * k, 14 * k, 0, 0, 0); g.closePath(); }
  function flameAt(g, x, y, k, r) { g.save(); g.translate(x, y); g.rotate(r || 0); g.scale(k, k); flamePath(g, 1); fillStroke(g, '#ff5a2c', INK, 8); g.fill(); g.translate(1, -4); flamePath(g, 0.62); g.fillStyle = '#ffb03a'; g.fill(); g.translate(0, -2); flamePath(g, 0.32); g.fillStyle = '#fff0a0'; g.fill(); g.restore(); }
  function flameHair(g) {
    function hair(k, c, lw) { g.save(); g.translate(104, 74); g.scale(k, k); g.beginPath(); g.moveTo(-54, 14); g.bezierCurveTo(-72, -10, -66, -40, -46, -58); g.bezierCurveTo(-44, -44, -38, -38, -30, -38); g.bezierCurveTo(-36, -64, -20, -96, 10, -122); g.bezierCurveTo(4, -96, 14, -82, 26, -72); g.bezierCurveTo(30, -84, 36, -90, 46, -96); g.bezierCurveTo(42, -70, 66, -50, 56, -8); g.lineTo(40, 14); g.closePath(); if (lw) { g.strokeStyle = INK; g.lineWidth = lw; g.stroke(); } g.fillStyle = c; g.fill(); g.restore(); }
    hair(1, '#ff4a24', 14); hair(0.76, '#ff8a2c'); hair(0.5, '#ffd84a');
  }

  // ---- 花火の 女の子：小さい体・大きな おだんご2つ・花火の つつ2本・かた足立ち
  R.r_machi = {
    hue: '#ff5aa8', girl: true,
    base: function (g, o) {
      var B = [70, 158, 66, 132, 78, 114, 102, 114, 130, 114, 142, 132, 136, 158, 130, 172, 76, 172, 70, 158];
      // 足：かた足は うしろに はね上げる
      limb(g, [88, 168, 70, 190, 44, 180], '#ffe2c4', 11); ell(g, 38, 178, 13, 8, '#ffd84a', INK, 5); limb(g, [112, 168, 116, 186, 112, 196], '#ffe2c4', 11); ell(g, 116, 203, 17, 8, '#ffd84a', INK, 5);
      // うしろの かみ・おだんご（花の かざり）
      [[46, 28, 29], [162, 24, 29]].forEach(function (q) { disc(g, q[0], q[1], q[2] + 3.6, INK); disc(g, q[0], q[1], q[2], '#c23a8c'); disc(g, q[0] - 9, q[1] - 10, 10, '#f07ac0'); g.beginPath(); g.arc(q[0], q[1], 17, 0.4, 3.4); g.strokeStyle = '#8f2468'; g.lineWidth = 4.4; g.stroke(); });
      shape(g, B, '#ffd23c'); inside(g, B, function () { for (var i = 0; i < 6; i++) line(g, 62 + i * 17, 110, 54 + i * 17, 178, '#ff5aa8', 6); }); bez(g, B); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
      rrect(g, 70, 144, 66, 13, 5); fillStroke(g, '#4a3aa8', INK, 5); g.fill(); star(g, 103, 151, 8, 3.6); g.fillStyle = '#ffd84a'; g.fill();
      ell(g, 104, 72, 49, 45, '#ffe8d2', INK, 6.4); face(g, 112, 78, 1, mix(o, { girl: 1, eye: '#c23a8c', d: 20 }));
      shape(g, [54, 82, 44, 34, 72, 18, 104, 18, 142, 18, 164, 40, 154, 82, 150, 68, 146, 56, 138, 50, 118, 58, 84, 52, 78, 40, 74, 56, 62, 60, 54, 82], '#c23a8c', 6.4); curve(g, [70, 36, 86, 25, 114, 25], '#f07ac0', 7);
      // うで（つつは 部品）
      limb(g, [76, 126, 50, 128, 34, 116], '#ffd23c', 12); limb(g, [130, 126, 156, 130, 172, 118], '#ffd23c', 12); disc(g, 32, 114, 9, INK); disc(g, 32, 114, 6, '#ffe2c4'); disc(g, 174, 116, 9, INK); disc(g, 174, 116, 6, '#ffe2c4');
    },
    plates: [
      { box: [6, 116, 74, 78], draw: function (g) {               // せなかの 大きな ちょうむすび
        shape(g, [70, 146, 40, 116, 12, 122, 16, 146, 14, 172, 44, 176, 70, 152], '#ff5aa8', 6); shape(g, [66, 152, 56, 164, 50, 176, 40, 190, 58, 192, 68, 174, 72, 156], '#d8388a', 5); curve(g, [58, 144, 40, 134, 26, 138], '#d8388a', 4.4);
      } },
      { box: [-24, 50, 76, 78], draw: function (g) { tube(g, 30, 112, -0.82); } },
      { box: [164, 44, 82, 88], draw: function (g) { tube(g, 176, 116, 0.86); } },
    ],
  };
  function tube(g, x, y, r) {                                     // 花火の つつ：竹に 紙をまいた もの。先から 火花
    g.save(); g.translate(x, y); g.rotate(r); rrect(g, -12, -58, 24, 70, 5); fillStroke(g, '#4a3aa8', INK, 6); g.fill(); g.fillStyle = '#ff5aa8'; g.fillRect(-12, -44, 24, 9); g.fillStyle = '#ffd84a'; g.fillRect(-12, -24, 24, 9); g.fillStyle = '#ffffff'; g.fillRect(-12, -6, 24, 7);
    ell(g, 0, -58, 15, 6, '#ffd84a', INK, 5); ell(g, 0, -58, 8, 3, INK); g.restore();
  }

  // ---- からす天ぐ：黄色い くちばし・小さな ずきん・一本ばの げた。つばさは うしろで はばたく（rival.js）
  R.r_kumo = {
    hue: '#2f9ad8',
    base: function (g, o) {
      var B = [52, 142, 48, 104, 72, 90, 104, 90, 140, 90, 158, 108, 154, 144, 150, 178, 130, 192, 104, 192, 76, 192, 56, 178, 52, 142], H = [58, 72, 52, 34, 78, 14, 108, 14, 144, 14, 162, 38, 158, 72, 154, 98, 134, 108, 108, 108, 80, 108, 62, 98, 58, 72];
      cut(g, [56, 150, 20, 158, 26, 172, 8, 180, 60, 178], '#24407c', 6);
      [[82, 0], [126, 0]].forEach(function (q) { line(g, q[0], 184, q[0], 198, INK, 11); line(g, q[0], 184, q[0], 198, '#ffb52e', 5); rrect(g, q[0] - 17, 196, 34, 7, 3); fillStroke(g, '#c98a3e', INK, 4.6); g.fill(); rrect(g, q[0] - 5, 202, 10, 8, 2); fillStroke(g, '#c98a3e', INK, 4); g.fill(); });
      shape(g, B, '#2f5aa8'); inside(g, B, function () { ell(g, 112, 154, 34, 46, '#ffffff'); [130, 146, 162].forEach(function (y, i) { [92, 112, 132].forEach(function (x) { g.beginPath(); g.arc(x + (i % 2) * 10 - 5, y, 9, 0.1 * Math.PI, 0.9 * Math.PI); g.strokeStyle = '#c4d8f8'; g.lineWidth = 3.4; g.stroke(); }); }); });
      // とさか
      cut(g, [66, 34, 40, 2, 68, 8, 62, -22, 90, -2, 96, -14, 112, 18], '#2f5aa8', 6);
      shape(g, H, '#2f5aa8'); inside(g, H, function () { ell(g, 118, 74, 42, 32, '#ffffff'); disc(g, 80, 30, 24, '#5a8cdc'); });
      face(g, 118, 62, 0.94, mix(o, { mouth: false, d: 21, eye: '#2f9ad8' }));
      if (o.ko) { cut(g, [112, 78, 160, 74, 176, 82, 152, 90], '#ffb52e', 5.6); cut(g, [114, 92, 154, 96, 146, 106, 116, 102], '#e8902c', 5); } else { shape(g, [108, 78, 126, 70, 160, 72, 182, 92, 164, 92, 140, 98, 116, 96, 106, 92, 104, 84, 108, 78], '#ffb52e', 6); line(g, 114, 86, 158, 87, '#b8641c', 4); }
      belly(g, 108, 174, 12);
      limb(g, [58, 122, 38, 132, 44, 150], '#2f5aa8', 12); limb(g, [150, 122, 174, 124, 182, 108], '#2f5aa8', 12);
    },
    plates: [
      { box: [156, 36, 100, 100], draw: function (g) {              // 羽の うちわ（やつで）
        g.save(); g.translate(190, 116); g.rotate(0.62); line(g, 0, 8, 0, -22, INK, 11); line(g, 0, 8, 0, -22, '#a5302e', 5); [-1.15, -0.76, -0.38, 0, 0.38, 0.76, 1.15].forEach(function (a) { g.save(); g.translate(0, -20); g.rotate(a); g.beginPath(); g.moveTo(-5, 0); g.quadraticCurveTo(-14, -34, 0, -54); g.quadraticCurveTo(14, -34, 5, 0); g.closePath(); fillStroke(g, '#5cc06a', INK, 5.4); g.fill(); line(g, 0, -6, 0, -42, '#2f8a44', 2.6); g.restore(); }); disc(g, 0, -20, 7, INK); disc(g, 0, -20, 4, GOLD); g.restore();
      } },
      { box: [56, 100, 104, 70], draw: function (g) { line(g, 70, 108, 100, 160, INK, 11); line(g, 146, 108, 116, 160, INK, 11); line(g, 70, 108, 100, 160, '#e8553d', 5.6); line(g, 146, 108, 116, 160, '#e8553d', 5.6); [[78, 122], [92, 144], [138, 122], [124, 144]].forEach(function (q) { disc(g, q[0], q[1], 9.4, INK); disc(g, q[0], q[1], 6.6, '#ffd84a'); }); } },
      { box: [84, -20, 56, 50], draw: function (g) { cut(g, [94, 22, 98, -2, 112, -8, 126, -3, 130, 21], '#262b66', 6); g.fillStyle = '#5a64c8'; g.fillRect(101, 0, 6, 18); limb(g, [88, 26, 112, 30, 136, 24], '#e8553d', 4.4); disc(g, 112, 27, 5.4, INK); disc(g, 112, 27, 3.2, GOLD); } },
    ],
    // つばさ1まい（つけ根 (0,0)・左へ のびる）。右は うら返す
    wing: { w: 150, h: 150, ax: 138, ay: 60, draw: function (g) {
      g.translate(138, 60);
      [[-0.02, 124, '#24407c'], [0.36, 116, '#2f5aa8'], [0.74, 98, '#24407c'], [1.12, 74, '#2f5aa8']].forEach(function (q) { g.save(); g.rotate(-q[0]); g.beginPath(); g.moveTo(4, -12); g.quadraticCurveTo(-q[1] * 0.6, -26, -q[1], 0); g.quadraticCurveTo(-q[1] * 0.6, 14, 4, 12); g.closePath(); fillStroke(g, q[2], INK, 6); g.fill(); line(g, -14, -3, -q[1] * 0.74, -2, '#6c9cec', 4); g.restore(); });
      ell(g, -22, -4, 30, 20, '#5a8cdc', INK, 6); ell(g, -26, -8, 14, 7, '#9cc4ff');
    } },
  };

  // ---- 月の ひめ：大きな 三日月に すわって うかんでいる。白い ふたつ結び・星の つえ
  R.r_hoshi = {
    hue: '#c08cff', girl: true,
    base: function (g, o) {
      // 三日月（口は 右上）
      g.beginPath(); g.arc(86, 118, 92, 0.12 * Math.PI, 1.36 * Math.PI); g.arc(112, 92, 78, 1.18 * Math.PI, 0.3 * Math.PI, true); g.closePath(); fillStroke(g, '#ffd23c', INK, 7); g.fill();
      g.beginPath(); g.arc(88, 118, 82, 0.55 * Math.PI, 1.2 * Math.PI); g.strokeStyle = '#fff0a0'; g.lineWidth = 7; g.stroke(); [[52, 186, 7], [22, 150, 5], [104, 200, 5]].forEach(function (q) { disc(g, q[0], q[1], q[2], '#e8a82c'); });
      // うしろの ふたつ結び
      shape(g, [70, 40, 34, 30, 20, 66, 30, 96, 36, 120, 22, 136, 12, 144, 40, 150, 62, 128, 60, 100, 60, 84, 68, 74, 76, 62], '#f0ecff', 6); curve(g, [44, 52, 34, 84, 42, 116], '#c4b4f0', 5);
      shape(g, [138, 40, 172, 28, 190, 60, 182, 90, 178, 112, 190, 126, 202, 132, 176, 140, 154, 120, 154, 94, 152, 78, 146, 70, 136, 62], '#f0ecff', 6); curve(g, [168, 50, 178, 80, 170, 108], '#c4b4f0', 5);
      // ドレス：ひざを おって すわる
      var D = [84, 98, 100, 92, 118, 92, 130, 98, 138, 116, 142, 132, 156, 142, 178, 156, 176, 176, 156, 184, 128, 196, 92, 188, 78, 168, 70, 150, 76, 118, 84, 98];
      ell(g, 164, 186, 15, 8, '#c08cff', INK, 5);
      shape(g, D, '#4a2f9c'); inside(g, D, function () { ell(g, 130, 200, 70, 34, '#2f1c70'); [[98, 140, 5], [122, 158, 7], [148, 164, 5], [104, 172, 4], [116, 124, 4]].forEach(function (q) { star(g, q[0], q[1], q[2], q[2] * 0.45); g.fillStyle = '#ffe98a'; g.fill(); }); });
      curve(g, [82, 176, 124, 200, 174, 172], '#ffd84a', 5);
      belly(g, 108, 112, 10);
      limb(g, [92, 110, 72, 126, 82, 142], '#c08cff', 11); limb(g, [128, 108, 154, 112, 170, 100], '#c08cff', 11); disc(g, 172, 98, 8.6, INK); disc(g, 172, 98, 5.6, '#ffe8d8');
      // 顔・前髪
      ell(g, 106, 58, 40, 37, '#fff0e6', INK, 6); face(g, 113, 62, 0.86, mix(o, { girl: 1, eye: '#8a4ae0', d: 18 }));
      shape(g, [62, 64, 54, 20, 82, 10, 106, 10, 140, 10, 156, 30, 150, 64, 142, 54, 142, 46, 136, 38, 126, 46, 116, 34, 112, 28, 100, 44, 80, 46, 70, 46, 66, 52, 64, 58, 62, 64], '#f0ecff', 6); curve(g, [78, 26, 92, 16, 118, 17], '#ffffff', 5);
      disc(g, 62, 40, 9, INK); disc(g, 62, 40, 6, '#ffd84a'); disc(g, 150, 40, 9, INK); disc(g, 150, 40, 6, '#ffd84a');
    },
    plates: [
      { box: [156, 8, 74, 104], draw: function (g) { g.save(); g.translate(174, 100); g.rotate(0.34); line(g, 0, 8, 0, -50, INK, 10); line(g, 0, 8, 0, -50, '#ffffff', 4.6); star(g, 0, -62, 24, 11); fillStroke(g, '#ffe45c', INK, 6); g.fill(); star(g, -2, -64, 11, 5); g.fillStyle = '#fffbe0'; g.fill(); g.restore(); } },
      { box: [66, 84, 80, 36], draw: function (g) { shape(g, [74, 98, 76, 88, 94, 88, 106, 90, 120, 88, 136, 88, 138, 98, 134, 112, 120, 110, 106, 112, 92, 112, 78, 112, 74, 98], '#ffffff', 5.4); disc(g, 106, 102, 7, INK); disc(g, 106, 102, 4.4, '#8ff0ff'); } },
      { box: [70, -34, 74, 52], draw: function (g) { cut(g, [80, 14, 76, -10, 90, 0, 106, -28, 122, 0, 136, -10, 132, 14], '#ffd23c', 6); disc(g, 106, 2, 6, INK); disc(g, 106, 2, 3.8, '#e86ab0'); } },
    ],
  };

  Art.RIVALS = Object.keys(R);
  Art.isRival = function (name) { return !!R[name]; };
  Art.rivalHue = function (name) { return R[name] ? R[name].hue : '#ffd84a'; };

  // ------------------------------------------------------------ 組み立て。絵のまわりに余白（つの・はさみ・つばさ・月が はみ出す分）
  var PX = 70, PT = 62, PB = 12, SSR = 1.6, made = {}, keys = [];
  function whole(g, id, o) { g.lineCap = g.lineJoin = 'round'; ell(g, 100, 207, id === 'r_umi' ? 96 : 74, 8, 'rgba(22,24,72,0.3)'); R[id].base(g, o); if (o.again) patch(g, id, o); }
  // 2回目からは、ひたいに ばんそうこう（前の しょうぶの あと）
  var PATCH = { r_kusa: [84, 84, -0.4], r_take: [64, 44, -0.5], r_yuki: [140, 82, 0.5], r_umi: [156, 116, 0.4], r_kazan: [148, 62, 0.4], r_machi: [146, 100, 0.5], r_kumo: [84, 84, -0.4], r_hoshi: [140, 80, 0.5] };
  function patch(g, id) { var q = PATCH[id]; g.save(); g.translate(q[0], q[1]); g.rotate(q[2]); [0, 1.57].forEach(function (r) { g.save(); g.rotate(r + 0.785); rrect(g, -14, -5, 28, 10, 5); fillStroke(g, '#ffe2b8', INK, 3.6); g.fill(); g.restore(); }); g.fillStyle = '#ffffff'; g.fillRect(-4, -4, 8, 8); g.restore(); }
  function full(id, o) { return T.sprite(200 + PX * 2, 206 + PT + PB, 100 + PX, 206 + PT, function (g) { g.translate(PX, PT); whole(g, id, o); }, SSR); }
  // 武将の形（field.js / render.js）。again = 前にも会った相手
  Art.rivalBoss = function (id, mark, again) {
    var kid = !(ZB.Text && ZB.Text.kid === false), key = id + (kid ? 'k' : 'b') + (again ? '2' : ''), q = made[key], D = R[id];
    if (!q) {
      q = made[key] = {
        base: full(id, { kid: kid, again: again }), hurt: full(id, { kid: kid, ko: true, again: again }), ko: null, rival: id,
        plates: D.plates.map(function (p) { var b = p.box; return T.sprite(b[2], b[3], 100 - b[0], 206 - b[1], function (g) { g.translate(-b[0], -b[1]); g.lineCap = g.lineJoin = 'round'; p.draw(g); }, SSR); }),
        plateAt: D.plates.map(function (p) { var b = p.box; return [b[0] + b[2] / 2 - 100, b[1] + b[3] / 2 - 206]; }),
        out: id === 'r_kazan' ? full(id, { kid: kid, ko: true, out: true, again: again }) : null,
        wing: D.wing ? T.sprite(D.wing.w, D.wing.h, D.wing.ax, D.wing.ay, D.wing.draw, SSR) : null,
      };
      q.bits = q.plates.map(function (s) { return { c: s.c, w: s.w, h: s.h, ax: s.w / 2, ay: s.h / 2 }; });      // 割れて飛ぶとき：まん中を中心に回る
      keys.push(key); while (keys.length > 3) delete made[keys.shift()];
    }
    return { base: q.base, hurt: q.hurt, ko: null, rival: id, plates: q.plates, plateAt: q.plateAt, bits: q.bits, out: q.out, wing: q.wing, banner: Art.bannerOf('duel', mark, 0) };
  };
  Art.resetRival = function () { made = {}; keys.length = 0; };
  // 図鑑・一覧：小さな Canvas に じかに描く。mood = 'ko' など。shade を渡すと その色の かげ絵
  Art.rivalTo = function (g, id, x, y, k, o) {
    o = o || {};
    var kid = o.kid != null ? o.kid : !(ZB.Text && ZB.Text.kid === false), s = T.sprite(200 + PX * 2, 206 + PT + PB, 100 + PX, 206 + PT, function (q) {
      q.translate(PX, PT); q.lineCap = q.lineJoin = 'round';
      if (R[id].wing) [-1, 1].forEach(function (d) { q.save(); q.translate(100 + d * -34, 112); q.scale(d, 1); q.rotate(0.3); q.translate(-R[id].wing.ax, -R[id].wing.ay); R[id].wing.draw(q); q.restore(); });
      whole(q, id, { kid: kid, ko: o.ko, again: o.again });
      R[id].plates.forEach(function (p, i) { if (i >= (o.broken | 0)) p.draw(q); });
      if (o.shade) { q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = o.shade; q.fillRect(0, 0, 9999, 9999); }
    }, Math.max(1, Math.min(2, k * 2)));
    Art.put(g, s, x, y, k);
  };
})();
