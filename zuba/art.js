/*
 * ズバッと！ほしがえし — 絵の部品（起動時に小さな Canvas へ描いておき、毎フレームは drawImage するだけ）
 * 切り絵の質感：太い藍色の輪郭・フラットな色面・少ない色数（藍・朱・金・白＋プレイヤーの色）。
 * スプライトは { c: canvas, w, h（論理サイズ）, ax, ay（基準点）} の形。ZB.Art.put(ctx, spr, x, y, k) で描く。
 * 主人公・武将は art-chars.js、背景は art-bg.js。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var Art = (ZB.Art = {});
  var TAU = Math.PI * 2;
  var INK = ZB.Ink;
  var SS = 2;                    // スプライトの解像度（論理 1px あたりの画素数）

  // ------------------------------------------------------------ 道具
  function canvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  function sprite(w, h, ax, ay, draw, ss) {
    ss = ss || SS;
    var c = canvas(w * ss, h * ss);
    var g = c.getContext('2d');
    g.scale(ss, ss);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    draw(g, w, h);
    return { c: c, w: w, h: h, ax: ax, ay: ay };
  }
  function circ(g, x, y, r) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
  function disc(g, x, y, r, fill) { g.beginPath(); circ(g, x, y, r); g.fillStyle = fill; g.fill(); }
  function ell(g, x, y, rx, ry, fill, line, lw) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (line) { g.strokeStyle = line; g.lineWidth = lw; g.stroke(); }
  }
  // 円の重なり（雲の体）。輪郭は「少し大きい円を先に塗る」で、つなぎ目のない外周になる
  function blobPath(g, cs, grow) {
    g.beginPath();
    for (var i = 0; i < cs.length; i++) circ(g, cs[i][0], cs[i][1], cs[i][2] + (grow || 0));
  }
  function blob(g, cs, fill, line, lw) {
    blobPath(g, cs, lw); g.fillStyle = line; g.fill();
    blobPath(g, cs, 0); g.fillStyle = fill; g.fill();
  }
  function rrect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function starPath(g, x, y, R, r, n, rot) {
    n = n || 5;
    rot = rot == null ? -Math.PI / 2 : rot;
    g.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var a = rot + i * Math.PI / n, d = i % 2 ? r : R;
      if (i) g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); else g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    g.closePath();
  }
  function fillStroke(g, fill, line, lw) {
    if (line) { g.strokeStyle = line; g.lineWidth = lw; g.stroke(); }
    if (fill) { g.fillStyle = fill; g.fill(); }
  }
  function line(g, x0, y0, x1, y1, col, lw) {
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
    g.strokeStyle = col; g.lineWidth = lw; g.stroke();
  }
  // 決まった並びの乱数（背景などを毎回同じ形にする）
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  Art.tools = { canvas: canvas, sprite: sprite, circ: circ, disc: disc, ell: ell, blob: blob, blobPath: blobPath, rrect: rrect,
    starPath: starPath, fillStroke: fillStroke, line: line, rng: rng, TAU: TAU };

  // 基準点を (x, y) に合わせ、k 倍で描く
  Art.put = function (ctx, s, x, y, k) {
    ctx.drawImage(s.c, x - s.ax * k, y - s.ay * k, s.w * k, s.h * k);
  };
  // 回転・縦横べつの倍率つき（呼ぶ前後で setTransform を戻すのは呼び出し側）
  Art.putX = function (ctx, s, x, y, kx, ky) {
    ctx.drawImage(s.c, x - s.ax * kx, y - s.ay * ky, s.w * kx, s.h * ky);
  };

  // ------------------------------------------------------------ モクモク（雲のこども）
  // 色ちがい4種はステージの設定（stages.js の MOBS）から
  var MOB_BODY = [[32, 38, 17.5], [17.5, 43, 11], [46.5, 43, 11], [23, 28, 11], [40, 27, 12.5]];

  // 季節の かざり（2しゅうめ からの敵：かぶとの右うえに、花びら・もみじ・雪の つぶ・ほたるの光）
  function drawHat(g, id, x, y, s) {
    var i, a;
    if (id === 'haru') { for (i = 0; i < 5; i++) { a = i * 1.2566 - 1.57; disc(g, x + Math.cos(a) * 3.6 * s, y + Math.sin(a) * 3.6 * s, 3.9 * s, INK); } for (i = 0; i < 5; i++) { a = i * 1.2566 - 1.57; disc(g, x + Math.cos(a) * 3.6 * s, y + Math.sin(a) * 3.6 * s, 2.8 * s, '#ffb3cf'); } disc(g, x, y, 1.9 * s, '#fff0b0'); }
    else if (id === 'aki') { starPath(g, x, y, 8.4 * s, 3.2 * s, 5, -1.2); fillStroke(g, '#ff7a2c', INK, 2.4 * s); g.fill(); line(g, x + 2 * s, y + 5 * s, x + 5 * s, y + 9 * s, INK, 1.8 * s); }
    else if (id === 'fuyu') { for (i = 0; i < 3; i++) { a = i * Math.PI / 3; line(g, x - Math.cos(a) * 7 * s, y - Math.sin(a) * 7 * s, x + Math.cos(a) * 7 * s, y + Math.sin(a) * 7 * s, INK, 4.6 * s); } for (i = 0; i < 3; i++) { a = i * Math.PI / 3; line(g, x - Math.cos(a) * 6.4 * s, y - Math.sin(a) * 6.4 * s, x + Math.cos(a) * 6.4 * s, y + Math.sin(a) * 6.4 * s, '#ffffff', 2.4 * s); } }
    else { disc(g, x, y, 7.4 * s, 'rgba(214,255,120,0.4)'); disc(g, x, y, 4.6 * s, INK); disc(g, x, y, 3.2 * s, '#e8ff7a'); }
  }
  Art.drawHat = drawHat;

  // その国だけの敵：体の色と、頭や体に付ける もの（花・たけのこ・雪だるま・うきわ・火・大だて・たいこ・水晶）
  var LOCAL = {
    kusa: { body: '#8fcf6a', hi: '#c4ec9c', lo: '#66a048' }, take: { body: '#c9a45c', hi: '#ecd090', lo: '#9a7a38' }, yuki: { body: '#ffffff', hi: '#ffffff', lo: '#c4d2f0' }, umi: { body: '#ff9a7a', hi: '#ffc4a8', lo: '#d06a50' },
    kazan: { body: '#5a4458', hi: '#8a6a80', lo: '#3c2c3e' }, machi: { body: '#f0d090', hi: '#fff0c4', lo: '#c4a25c' }, kumo: { body: '#ffe06a', hi: '#fff4b4', lo: '#d4ac34' }, hoshi: { body: '#c08cf4', hi: '#e6ccff', lo: '#9060cc' },
  };
  function localTop(g, id) {
    var i, a;
    if (id === 'kusa') { for (i = 0; i < 6; i++) { a = i * 1.047; disc(g, 32 + Math.cos(a) * 8, 3 + Math.sin(a) * 8, 6.4, INK); } for (i = 0; i < 6; i++) { a = i * 1.047; disc(g, 32 + Math.cos(a) * 8, 3 + Math.sin(a) * 8, 4.8, '#ff9ac8'); } disc(g, 32, 3, 5.6, INK); disc(g, 32, 3, 4.2, '#ffd23c'); }
    else if (id === 'take') { g.beginPath(); g.moveTo(17, 18); g.quadraticCurveTo(20, -4, 32, -11); g.quadraticCurveTo(44, -4, 47, 18); g.closePath(); fillStroke(g, '#a8803c', INK, 4.4); g.fill(); [[20, 16, 32, 2, 44, 16], [24, 6, 32, -6, 40, 6]].forEach(function (q) { g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(q[2], q[3]); g.lineTo(q[4], q[5]); g.strokeStyle = '#6a4a1c'; g.lineWidth = 2.4; g.stroke(); }); disc(g, 32, -9, 2.6, '#8fd060'); }
    else if (id === 'yuki') { g.beginPath(); g.moveTo(20, 17); g.lineTo(23, -5); g.lineTo(43, -5); g.lineTo(46, 17); g.closePath(); fillStroke(g, '#4a7fd6', INK, 4.4); g.fill(); g.fillStyle = '#ffffff'; g.fillRect(22, 8, 22, 4); g.beginPath(); g.moveTo(37, 38); g.lineTo(54, 41); g.lineTo(37, 43.5); g.closePath(); fillStroke(g, '#ff8a2e', INK, 2.4); g.fill(); }
    else if (id === 'umi') { g.beginPath(); g.ellipse(32, 49, 23, 8, 0, 0, TAU); g.strokeStyle = INK; g.lineWidth = 11; g.stroke(); g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.stroke(); g.strokeStyle = '#ff4a4a'; for (i = 0; i < 4; i++) { g.beginPath(); g.ellipse(32, 49, 23, 8, 0, 0.3 + i * 1.571, 1.0 + i * 1.571); g.stroke(); } }
    else if (id === 'kazan') { g.beginPath(); g.moveTo(19, 18); g.quadraticCurveTo(14, 2, 24, -4); g.quadraticCurveTo(24, 3, 29, 3); g.quadraticCurveTo(28, -8, 36, -12); g.quadraticCurveTo(35, -3, 41, 0); g.quadraticCurveTo(50, 6, 45, 18); g.closePath(); fillStroke(g, '#ff6a2c', INK, 4.2); g.fill(); g.beginPath(); g.moveTo(25, 17); g.quadraticCurveTo(24, 7, 33, 3); g.quadraticCurveTo(34, 9, 39, 17); g.closePath(); g.fillStyle = '#ffd84a'; g.fill(); }
    else if (id === 'machi') { rrect(g, 30, 26, 30, 35, 5); fillStroke(g, '#c43a34', INK, 4.4); g.fill(); disc(g, 45, 43, 8, INK); disc(g, 45, 43, 6, '#ffc93c'); }
    else if (id === 'kumo') { for (i = 0; i < 5; i++) { a = 3.6 + i * 0.52; disc(g, 32 + Math.cos(a) * 25, 24 + Math.sin(a) * 25, 5.4, INK); disc(g, 32 + Math.cos(a) * 25, 24 + Math.sin(a) * 25, 4, '#ff7a4a'); } g.beginPath(); g.moveTo(34, -2); g.lineTo(25, 10); g.lineTo(32, 10); g.lineTo(28, 20); g.lineTo(40, 6); g.lineTo(33, 6); g.closePath(); fillStroke(g, '#ffffff', INK, 3); g.fill(); }
    else { [[22, 14, 18, 1, 25, -5, 29, 13], [42, 14, 46, 1, 39, -5, 35, 13], [26, 13, 26, -3, 32, -12, 38, -3, 38, 13]].forEach(function (q, k) { g.beginPath(); g.moveTo(q[0], q[1]); for (i = 2; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); g.closePath(); fillStroke(g, k === 2 ? '#8ff0ff' : '#5ab8f0', INK, 3.6); g.fill(); }); }
  }
  function drawMob(g, v) {
    ell(g, 32, 60.5, 22, 3.6, 'rgba(22,24,72,0.26)');
    if (v.kind === 2) {          // はた（体のうしろ）
      line(g, 12, 57, 12, 5, INK, 3);
      g.beginPath(); g.moveTo(12, 5); g.lineTo(0.5, 10.5); g.lineTo(12, 17); g.closePath();
      g.lineJoin = 'round'; fillStroke(g, '#e8553d', INK, 2.4); g.fill();
    }
    ell(g, 23, 58.5, 7, 3.8, INK);
    ell(g, 41, 58.5, 7, 3.8, INK);
    blob(g, MOB_BODY, v.body, INK, 2.6);
    g.save();                    // 色面：左上は明るく、足もとは暗く
    blobPath(g, MOB_BODY, 0); g.clip();
    disc(g, 21, 19, 17, v.hi);
    ell(g, 32, 61, 31, 9.5, v.lo);
    g.restore();
    starPath(g, 30.5, 47.5, 5.4, 2.4);   // のみこんだ星が おなかに見えている
    fillStroke(g, '#ffd84a', INK, 1.8); g.fill();
    if (v.sleep) { [[31, 34], [45, 33.5]].forEach(function (q) { g.beginPath(); g.arc(q[0], q[1] - 1, 4, 0.15 * Math.PI, 0.85 * Math.PI); g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke(); }); } else {
      ell(g, 31, 34, 4.2, 5.2, '#ffffff');
      ell(g, 45, 33.5, 4.2, 5.2, '#ffffff');
      disc(g, 32.5, 34.8, 2.4, INK);
      disc(g, 46.5, 34.3, 2.4, INK);
      line(g, 25.5, 26.8, 35, 30, INK, 2.6);      // いたずらっぽい まゆ
      line(g, 51.5, 26.3, 42.5, 29.5, INK, 2.6);
    }
    g.beginPath(); g.arc(38.5, 41.2, 3, 0.15 * Math.PI, 0.85 * Math.PI);
    g.strokeStyle = INK; g.lineWidth = 1.9; g.stroke();
    if (v.local) { localTop(g, v.local); if (v.local !== 'umi' && v.local !== 'machi') return; }      // その国だけの敵は、かぶとのかわりに 国のもの
    // かぶと
    g.beginPath(); g.moveTo(32, 13.5); g.quadraticCurveTo(24.5, 10, 22.5, 2.5);
    g.moveTo(32, 13.5); g.quadraticCurveTo(39.5, 10, 41.5, 2.5);
    g.strokeStyle = INK; g.lineWidth = 6.4; g.stroke();
    g.strokeStyle = '#ffc93c'; g.lineWidth = 3.2; g.stroke();
    g.beginPath(); g.ellipse(32, 19.5, 13, 9.5, 0, Math.PI, 0); g.closePath();
    fillStroke(g, v.helm, INK, 4.8); g.fill();
    rrect(g, 17, 17.6, 30, 4.8, 2.4);
    fillStroke(g, v.helmLo, INK, 4.4); g.fill();
    if (v.hat) drawHat(g, v.hat, 44, 14, 1);
    if (v.kind === 1) {          // たて
      g.beginPath(); circ(g, 53, 47, 9.2);
      fillStroke(g, '#f2b44a', INK, 4.8); g.fill();
      disc(g, 53, 47, 4, '#fff1bf');
      disc(g, 53, 47, 1.8, '#c47a1c');
    }
  }

  // 旗（にげ武将に勝つたびに 銅 → 銀 → 金）
  var FLAG_COL = ['#ffffff', '#d9925a', '#dfe6f2', '#ffc93c'];
  function drawFlag(g, level) {
    line(g, 6, 46, 6, 3, INK, 4.2);
    line(g, 6, 46, 6, 3, '#8a5a2a', 1.8);
    g.beginPath(); g.moveTo(8, 5); g.lineTo(34, 9); g.lineTo(27, 15); g.lineTo(34, 22); g.lineTo(8, 25); g.closePath();
    fillStroke(g, FLAG_COL[level] || FLAG_COL[0], INK, 3.4); g.fill();
    if (level > 0) { starPath(g, 18, 15, 5.2, 2.3); g.fillStyle = level === 3 ? '#fff6c4' : '#ffffff'; g.fill(); }
  }
  // おうかん（★3つの上）。on = もらった（金）／まだ（うすい かげ）。40×32、中心 20,16
  function drawCrown(g, on) {
    g.beginPath(); g.moveTo(5, 27); g.lineTo(3, 9); g.lineTo(12, 16); g.lineTo(20, 4); g.lineTo(28, 16); g.lineTo(37, 9); g.lineTo(35, 27); g.closePath();
    fillStroke(g, on ? '#ffc93c' : 'rgba(255,255,255,0.22)', on ? INK : 'rgba(27,32,80,0.6)', 4); g.fill();
    if (!on) return;
    g.save(); g.clip(); g.fillStyle = '#fff0a0'; g.fillRect(0, 0, 14, 40); g.restore();
    g.fillStyle = '#d8901c'; g.fillRect(6, 23, 28, 3);
    disc(g, 20, 19, 3.4, INK); disc(g, 20, 19, 2.3, '#e8553d'); disc(g, 3.6, 9, 2.2, '#fff6c4'); disc(g, 20, 4.4, 2.2, '#fff6c4'); disc(g, 36.4, 9, 2.2, '#fff6c4');
  }
  // おだい たっせい の 花まる。36×36、中心 18,18
  function drawHanamaru(g, on) {
    var i, a, c = on ? '#ff5a5a' : 'rgba(255,255,255,0.24)';
    g.strokeStyle = on ? '#ffffff' : 'rgba(0,0,0,0)'; g.lineWidth = 6.5;
    function path() { g.beginPath(); for (i = 0; i <= 8; i++) { a = i * Math.PI / 4 - 1.57; if (i) g.quadraticCurveTo(18 + Math.cos(a - 0.39) * 19, 18 + Math.sin(a - 0.39) * 19, 18 + Math.cos(a) * 12, 18 + Math.sin(a) * 12); else g.moveTo(18 + Math.cos(a) * 12, 18 + Math.sin(a) * 12); } }
    path(); if (on) g.stroke(); g.strokeStyle = c; g.lineWidth = 3; g.stroke();
    g.beginPath(); for (i = 0; i <= 26; i++) { a = i * 0.42 - 1.57; g.lineTo(18 + Math.cos(a) * (1.5 + i * 0.3), 18 + Math.sin(a) * (1.5 + i * 0.3)); } g.lineWidth = 2.6; g.stroke();
  }
  // 2しゅうめ から、空からふるもの（花びら・もみじ・雪・ほたる）。24×24、中心 12,12
  function drawFall(g, id) {
    if (id === 'petal') { g.beginPath(); g.moveTo(12, 21); g.quadraticCurveTo(1, 12, 8, 3); g.lineTo(12, 7); g.lineTo(16, 3); g.quadraticCurveTo(23, 12, 12, 21); g.closePath(); g.fillStyle = '#ffb9d2'; g.fill(); g.strokeStyle = 'rgba(200,80,130,0.55)'; g.lineWidth = 1.4; g.stroke(); }
    else if (id === 'leaf') { starPath(g, 12, 11, 10.5, 4.2, 5, -1.57); fillStroke(g, '#f0702c', 'rgba(110,40,20,0.7)', 1.8); g.fill(); line(g, 12, 13, 12, 23, 'rgba(110,40,20,0.8)', 1.6); }
    else if (id === 'snow') { disc(g, 12, 12, 7.5, 'rgba(255,255,255,0.45)'); disc(g, 12, 12, 5, '#ffffff'); }
    else { var gr = g.createRadialGradient(12, 12, 0, 12, 12, 12); gr.addColorStop(0, 'rgba(240,255,150,1)'); gr.addColorStop(0.35, 'rgba(210,255,110,0.6)'); gr.addColorStop(1, 'rgba(190,255,90,0)'); g.fillStyle = gr; g.fillRect(0, 0, 24, 24); }
  }
  // スタンプの下に敷く筆のひとはけ（「はやい」以上。ナイスには無い＝ひと目で見分けがつく）
  function drawRibbon(g, c0, c1) {
    var r = rng(3), i;
    g.fillStyle = c1;
    g.beginPath(); g.moveTo(6, 34); g.quadraticCurveTo(110, 6, 282, 22); g.lineTo(296, 40); g.quadraticCurveTo(170, 70, 14, 58); g.closePath(); g.fill();
    g.fillStyle = c0;
    g.beginPath(); g.moveTo(14, 36); g.quadraticCurveTo(110, 14, 270, 26); g.lineTo(284, 40); g.quadraticCurveTo(170, 62, 22, 54); g.closePath(); g.fill();
    g.strokeStyle = c1; g.lineWidth = 2;
    for (i = 0; i < 7; i++) { g.beginPath(); g.moveTo(250 + r() * 30, 20 + i * 5); g.lineTo(296 + r() * 4, 18 + i * 6); g.stroke(); }
  }

  // 星を返して、白い小雲になったモクモク（にっこり）
  function drawCloudlet(g) {
    var cs = [[24, 28, 12.5], [13, 31, 8], [35, 31, 8], [19, 21, 8], [29, 20.5, 8.6]];
    blob(g, cs, '#ffffff', '#8995e0', 2.4);
    g.save(); blobPath(g, cs, 0); g.clip(); ell(g, 24, 42, 24, 7, '#e4e8fb'); g.restore();
    g.strokeStyle = '#3a4190'; g.lineWidth = 1.7;
    g.beginPath(); g.arc(19.5, 28.5, 2.6, 1.1 * Math.PI, 1.9 * Math.PI); g.stroke();
    g.beginPath(); g.arc(29.5, 28.5, 2.6, 1.1 * Math.PI, 1.9 * Math.PI); g.stroke();
    g.beginPath(); g.arc(24.5, 30.5, 2.4, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    ell(g, 15, 31.5, 2.6, 1.6, 'rgba(255,150,160,0.7)');
    ell(g, 34, 31.5, 2.6, 1.6, 'rgba(255,150,160,0.7)');
  }

  // ------------------------------------------------------------ 星・光・粒
  function drawStar(g) {         // 金の星（輪郭なし。空に飛ぶ・空で光る）
    starPath(g, 24, 25, 19, 8.6);
    g.lineJoin = 'round';
    fillStroke(g, '#ffd84a', '#ffd84a', 5);
    starPath(g, 23, 23.5, 11, 5);
    fillStroke(g, '#fff6c4', '#fff6c4', 3);
  }
  function drawGlow(g, rgb, w) {
    var r = w / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, 'rgba(' + rgb + ',0.95)');
    gr.addColorStop(0.3, 'rgba(' + rgb + ',0.5)');
    gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
  }
  function drawSpark(g) {        // 4つ角のきらめき
    g.beginPath();
    g.moveTo(16, 1); g.quadraticCurveTo(17.6, 14.4, 31, 16); g.quadraticCurveTo(17.6, 17.6, 16, 31);
    g.quadraticCurveTo(14.4, 17.6, 1, 16); g.quadraticCurveTo(14.4, 14.4, 16, 1);
    g.fillStyle = '#ffffff'; g.fill();
  }
  function drawPuff(g, col, edge) {
    var cs = [[16, 18, 8.5], [9, 20, 5.5], [23, 20, 5.5], [13, 13, 5.5], [20, 12.5, 6]];
    blob(g, cs, col, edge, 1.2);
  }

  // 「ため」の絵：切り絵の ほのお（武将が力をためる間、体のまわりから立ちのぼる）。c0 = 外、c1 = 中
  function drawFlame(g, c0, c1) {
    function leaf(k, c) {
      g.beginPath();
      g.moveTo(24, 62);
      g.bezierCurveTo(24 - 22 * k, 62 - 6 * k, 24 - 17 * k, 62 - 30 * k, 24 - 5 * k, 62 - 40 * k);
      g.bezierCurveTo(24 - 9 * k, 62 - 50 * k, 24 - 1 * k, 62 - 56 * k, 24 + 3 * k, 62 - 60 * k);
      g.bezierCurveTo(24 + 3 * k, 62 - 48 * k, 24 + 20 * k, 62 - 36 * k, 24 + 17 * k, 62 - 16 * k);
      g.bezierCurveTo(24 + 16 * k, 62 - 6 * k, 24 + 8 * k, 62, 24, 62);
      g.closePath(); g.fillStyle = c; g.fill();
    }
    leaf(1, c0); leaf(0.58, c1);
  }
  // 「ため」の絵：いかりの しるし（まんがの 十字の すじ）
  function drawAnger(g) {
    var i;
    g.lineCap = 'round';
    for (i = 0; i < 4; i++) {
      g.save(); g.translate(20, 20); g.rotate(i * Math.PI / 2);
      g.beginPath(); g.moveTo(4, -15); g.quadraticCurveTo(4.5, -4.5, 15, -4);
      g.strokeStyle = INK; g.lineWidth = 7.4; g.stroke();
      g.strokeStyle = '#ff4f4f'; g.lineWidth = 3.8; g.stroke();
      g.restore();
    }
  }
  // 「ため」の絵：主人公の武器の先に集まる光の すじ（金の細い ひし形が 8 本、放射に）
  function drawRays(g) {
    var i, a, w;
    g.fillStyle = '#fff3b0';
    for (i = 0; i < 8; i++) {
      a = i * Math.PI / 4; w = i % 2 ? 0.07 : 0.11;
      g.beginPath();
      g.moveTo(64 + Math.cos(a) * 14, 64 + Math.sin(a) * 14);
      g.lineTo(64 + Math.cos(a - w) * (i % 2 ? 44 : 62), 64 + Math.sin(a - w) * (i % 2 ? 44 : 62));
      g.lineTo(64 + Math.cos(a + w) * (i % 2 ? 44 : 62), 64 + Math.sin(a + w) * (i % 2 ? 44 : 62));
      g.closePath(); g.fill();
    }
  }

  // ------------------------------------------------------------ 斬撃（白い芯＋プレイヤー色のふち）
  // 三日月：円から、ずらした円をくりぬく
  function crescentLayer(g, w, cx, cy, r, off, col, alpha) {
    var t = canvas(w * SS, w * SS), tg = t.getContext('2d');
    tg.scale(SS, SS);
    disc(tg, cx, cy, r, col);
    tg.globalCompositeOperation = 'destination-out';
    disc(tg, cx + off, cy, r * 1.07, '#000');
    g.globalAlpha = alpha;
    g.drawImage(t, 0, 0, w, w);
    g.globalAlpha = 1;
  }
  function drawCrescent(g, col) {     // ふくらみが左（進む向き）
    crescentLayer(g, 256, 136, 128, 122, 40, col.hi, 0.4);
    crescentLayer(g, 256, 136, 128, 114, 50, col.main, 1);
    crescentLayer(g, 256, 138, 128, 106, 62, '#ffffff', 1);
  }
  function drawStreak(g, col) {       // つきぬけ：左へのびる光のやり
    function lance(x0, x1, x2, hw, c, a) {
      g.globalAlpha = a; g.beginPath();
      g.moveTo(x0, 32); g.quadraticCurveTo(x1, 32 - hw, x2, 32 - hw * 0.3);
      g.lineTo(x2, 32 + hw * 0.3); g.quadraticCurveTo(x1, 32 + hw, x0, 32);
      g.fillStyle = c; g.fill(); g.globalAlpha = 1;
    }
    lance(2, 150, 380, 30, col.hi, 0.4);
    lance(10, 150, 376, 22, col.main, 1);
    lance(24, 150, 370, 12, '#ffffff', 1);
  }
  function drawRing(g, col, core) {   // 衝撃波の輪
    g.beginPath(); circ(g, 128, 128, 108);
    g.strokeStyle = col.hi; g.lineWidth = 22; g.globalAlpha = 0.45; g.stroke();
    g.globalAlpha = 1; g.strokeStyle = core || '#ffffff'; g.lineWidth = 10; g.stroke();
  }
  function drawPopRing(g) {
    g.beginPath(); circ(g, 32, 32, 25);
    g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.stroke();
  }
  function drawMeteor(g, col) {       // 右上から左下へ落ちる流星
    function tail(hw, c, a, len) {
      g.globalAlpha = a; g.beginPath();
      g.moveTo(30 - hw * 0.7, 130 - hw * 0.7);
      g.lineTo(30 + len * 0.707, 130 - len * 0.707);
      g.lineTo(30 + hw * 0.7, 130 + hw * 0.7);
      g.closePath(); g.fillStyle = c; g.fill(); g.globalAlpha = 1;
    }
    tail(17, col.hi, 0.4, 168);
    tail(12, '#ffd84a', 0.9, 150);
    tail(6, '#ffffff', 1, 120);
    disc(g, 30, 130, 15, '#ffd84a');
    disc(g, 30, 130, 9.5, '#ffffff');
  }

  // ------------------------------------------------------------ 文字のスプライト（スタンプ・数字・のぼり）
  var FONTS = {
    impact: "'KG Impact','KG Round',sans-serif",
    pop: "'KG Pop','KG Round',sans-serif",
    round: "'KG Round',sans-serif",
  };
  var STYLES = {
    // スタンプ：しんそく（金＋朱）/ 続いたとき（白金＋プレイヤーの色）/ 節目（大きい金）/ はやい（白＋プレイヤーの色）/ ナイス（小さい白・ふちなし）
    stampS: { font: 'impact', size: 56, fill: '#ffe45c', edge: '#e8362a', ew: 9, ink: 17 },
    stampS2: { font: 'impact', size: 54, fill: '#fffbe0', edge: null, ew: 9, ink: 17 },
    stampS3: { font: 'impact', size: 62, fill: '#ffe45c', edge: '#e8362a', ew: 10, ink: 19 },
    stampK: { font: 'impact', size: 94, fill: '#ffffff', edge: '#7a2ae0', ew: 13, ink: 24 },      // 極（めったに出ない）：白＋むらさき＋いなずま
    stampF: { font: 'pop', size: 36, fill: '#ffe45c', edge: null, ew: 0, ink: 10 },               // 少し速い：小さい金の字
    stampA: { font: 'impact', size: 48, fill: '#ffffff', edge: null, ew: 8, ink: 15 },      // edge はプレイヤーの色
    stampA2: { font: 'impact', size: 48, fill: '#ffe9a0', edge: null, ew: 8, ink: 15 },
    stampG: { font: 'impact', size: 47, fill: '#fff6c4', edge: '#1f8f5c', ew: 8, ink: 15 },      // 正確さ・がんばりの言葉（こんどは せいかい！・よく かんがえた！）：緑
    waza_girl: { font: 'impact', size: 74, fill: '#ffffff', edge: '#e8358a', ew: 12, ink: 24 }, waza_boy: { font: 'impact', size: 74, fill: '#ffffff', edge: '#1c5fd0', ew: 12, ink: 24 },      // 必殺技の名前（waza.js）
    waza_fox: { font: 'impact', size: 74, fill: '#ffe45c', edge: '#2a4ae0', ew: 12, ink: 24 }, waza_kage: { font: 'impact', size: 74, fill: '#ffffff', edge: '#7a3ad8', ew: 12, ink: 24 },
    wazaN: { font: 'impact', size: 84, fill: '#ffe45c', edge: '#e8362a', ew: 13, ink: 26 },
    warn: { font: 'impact', size: 44, fill: '#ffffff', edge: '#e8221a', ew: 9, ink: 16 },         // 来るぞ！
    stampB: { font: 'pop', size: 34, fill: '#eef1ff', edge: null, ew: 0, ink: 10 },
    sign: { font: 'round', size: 22, fill: '#1b2050', edge: null, ew: 0, ink: 0 },
    time: { font: 'round', size: 27, fill: '#ffffff', edge: null, ew: 0, ink: 8 },
    wait: { font: 'impact', size: 40, fill: '#ffffff', edge: '#2f8fe6', ew: 9, ink: 16 },         // まってるよ（輪が青くなったとき）
    timeGold: { font: 'round', size: 31, fill: '#ffe45c', edge: null, ew: 0, ink: 10 },     // 「5.7 → 2.0びょう！」
    num: { font: 'impact', size: 32, fill: '#ffe45c', edge: null, ew: 0, ink: 9 },
    banner: { font: 'impact', size: 50, fill: '#ffffff', edge: '#e8553d', ew: 9, ink: 17 },
    bannerGold: { font: 'impact', size: 50, fill: '#ffe45c', edge: '#e8362a', ew: 9, ink: 17 },
    sub: { font: 'round', size: 25, fill: '#ffe9a0', edge: null, ew: 0, ink: 8 },
    name: { font: 'pop', size: 27, fill: '#ffffff', edge: null, ew: 0, ink: 8 },
    note: { font: 'round', size: 22, fill: '#ffffff', edge: null, ew: 0, ink: 7 },
    noteGold: { font: 'round', size: 22, fill: '#ffe45c', edge: null, ew: 0, ink: 7 },
    logoA: { font: 'impact', size: 104, fill: '#ffe45c', edge: '#e8362a', ew: 13, ink: 28 },
    logoB: { font: 'pop', size: 74, fill: '#ffffff', edge: null, ew: 12, ink: 26 },
  };
  var labels = new Map();
  Art.label = function (text, styleName) {
    var key = styleName + '|' + text, hit = labels.get(key);
    if (hit) return hit;
    var st = STYLES[styleName] || STYLES.note;
    var edge = st.edge || (st.ew ? Art.color.main : null);
    var font = st.size + 'px ' + FONTS[st.font];
    var m = canvas(4, 4).getContext('2d');
    m.font = font;
    var pad = st.ink / 2 + 4;
    var w = Math.ceil(m.measureText(text).width + pad * 2), h = Math.ceil(st.size * 1.34 + pad * 2);
    var s = sprite(w, h, w / 2, h / 2, function (g) {
      g.font = font;
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      if (st.ink) {
        g.strokeStyle = INK; g.lineWidth = st.ink;
        g.strokeText(text, w / 2, h / 2 + st.size * 0.06);     // 影のぶん少し下にも太らせる
        g.strokeText(text, w / 2, h / 2);
      }
      if (edge) { g.strokeStyle = edge; g.lineWidth = st.ew; g.strokeText(text, w / 2, h / 2); }
      g.fillStyle = st.fill;
      g.fillText(text, w / 2, h / 2);
    });
    if (labels.size > 110) labels.delete(labels.keys().next().value);  // 古いものから捨てる
    labels.set(key, s);
    return s;
  };
  Art.font = function (px, name) { return Math.round(px) + 'px ' + FONTS[name || 'impact']; };

  // ------------------------------------------------------------ まとめて作る
  Art.color = ZB.Colors.aoi;
  // 敵の見た目をステージに合わせる（色ちがい4種を描き直すだけ。1ms ほど）
  Art.setMobs = function (name) {
    var list = ZB.Stages.mobsOf(name);
    if (Art.mobSet === name && Art.mobs) return;
    Art.mobSet = name;
    Art.mobs = list.map(function (v) { return sprite(64, 64, 32, 61, function (g) { drawMob(g, v); }); });
    var id = ZB.Stages.split(name).base.replace(/[0-9]$/, ''), lc = LOCAL[id] || LOCAL.kusa;
    var lv = { body: lc.body, hi: lc.hi, lo: lc.lo, helm: list[0].helm, helmLo: list[0].helmLo, kind: 3, local: id, hat: list[0].hat };
    Art.mobs.push(sprite(64, 76, 32, 73, function (g) { g.translate(0, 12); drawMob(g, lv); }));      // その国だけの敵（5種目）
    // がんこもの（つばぜり合いをする大きな1体）：その国の敵を、こまかい絵で
    Art.guards = [lv, list[1]].map(function (v) { return sprite(64, 76, 32, 73, function (g) { g.translate(0, 12); drawMob(g, v); drawAngry(g); }, 5); });
    // 夜の見回りの ねがお
    Art.sleepMobs = list.concat([lv]).map(function (v) { var q = {}, k; for (k in v) q[k] = v[k]; q.sleep = true; return sprite(64, 76, 32, 73, function (g) { g.translate(0, 12); drawMob(g, q); }); });
  };
  function drawAngry(g) { line(g, 24, 26, 35, 31, INK, 3.4); line(g, 53, 25, 42, 30, INK, 3.4); g.beginPath(); g.moveTo(34, 43); g.lineTo(37, 41); g.lineTo(40, 43); g.lineTo(43, 41); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); }
  // 身につけているものを絵に反映する（合戦の外で呼ぶ：きがえの画面・合戦のはじめ）。wear = { w, s, h, t, c, p, o, k, r }（meta.js）。who = 主人公の id（省くと いまの子）。
  // マフラーの色と かぶと飾り・武器は主人公の絵、尾の色は斬撃の絵（三日月・やり・輪・流星・穂先の光）を作り直す。数 ms
  // 絵が まだ無いもの（強敵の品）は、代わりの絵で（tune.js の ZB.Wear.alias。絵ができたら そこから消す）
  Art.real = function (k, id) { var a = ZB.Wear.alias && ZB.Wear.alias[k + ':' + id]; return a || id; };
  Art.realWear = function (w) { var o = {}, k; for (k in w) o[k] = Art.real(k, w[k]); return o; };
  Art.setWear = function (wear, who) {
    var col = Art.color, W = ZB.Wear, w = wear || W.first, tr;
    w = Art.realWear(w);
    Art.wear = { w: w.w || 'fude', s: w.s || 'base', h: w.h || 'none', t: w.t || 'base', c: w.c || 'none', p: w.p || 'none', o: w.o || 'none', k: w.k || 'none', r: w.r || 'none' };
    Art.scarf = W.s[Art.wear.s] || col.scarf;
    tr = Art.trail = W.t[Art.wear.t] || col;
    Art.crescent = sprite(256, 256, 128, 128, function (g) { drawCrescent(g, tr); });
    Art.streak = sprite(384, 64, 0, 32, function (g) { drawStreak(g, tr); });
    Art.ring = sprite(256, 256, 128, 128, function (g) { drawRing(g, tr); }, 1);
    Art.meteor = sprite(160, 160, 30, 130, function (g) { drawMeteor(g, tr); });
    Art.glowP = sprite(64, 64, 32, 32, function (g) { drawGlow(g, tr.glow, 64); }, 1);
    if (Art.buildHero) Art.buildHero(col, Art.scarf, Art.wear, who || Art.heroId || 'boy');
  };

  Art.crescentOf = function (col) { return sprite(256, 256, 128, 128, function (g) { drawCrescent(g, col); }, 1); };

  Art.build = function (playerId, ss, stage, wear, who) {
    SS = ss || 2;
    Art.SS = SS;
    Art.color = ZB.Colors[playerId] || ZB.Colors.guest;
    var col = Art.color;
    Art.wear = Art.realWear(wear || ZB.Wear.first);
    Art.scarf = ZB.Wear.s[Art.wear.s] || col.scarf;
    labels.clear();
    Art.mobSet = null;
    Art.setMobs((stage && stage.mobs) || 'kusa');
    Art.goldMobs = [0, 1, 2].map(function (k) { return sprite(64, 64, 32, 61, function (g) { drawMob(g, { body: ['#ffd23c', '#ffbf2e', '#ffe36a'][k], hi: '#fff3a8', lo: '#d8981c', helm: '#fff6c4', helmLo: '#e0b040', kind: k }); }); });      // 金の群れの日
    Art.flags = [0, 1, 2, 3].map(function (lv) { return sprite(38, 48, 6, 46, function (g) { drawFlag(g, lv); }); });
    Art.crowns = [false, true].map(function (on) { return sprite(40, 32, 20, 16, function (g) { drawCrown(g, on); }); });
    Art.hanamaru = [false, true].map(function (on) { return sprite(36, 36, 18, 18, function (g) { drawHanamaru(g, on); }); });
    Art.falls = {}; ['petal', 'leaf', 'snow', 'firefly'].forEach(function (k) { Art.falls[k] = sprite(24, 24, 12, 12, function (g) { drawFall(g, k); }); });
    Art.ribbonA = sprite(300, 76, 150, 38, function (g) { drawRibbon(g, col.main, col.lo); });
    Art.ribbonG = sprite(300, 76, 150, 38, function (g) { drawRibbon(g, '#2fa86c', '#1a6a44'); });
    Art.ribbonK = sprite(300, 76, 150, 38, function (g) { drawRibbon(g, '#7a2ae0', '#3c1088'); });
    Art.ribbonS = sprite(300, 76, 150, 38, function (g) { drawRibbon(g, '#e8362a', '#8f1f1a'); });
    Art.cloudlet = sprite(48, 44, 24, 30, drawCloudlet);
    Art.star = sprite(48, 48, 24, 24, drawStar);
    Art.glow = sprite(64, 64, 32, 32, function (g) { drawGlow(g, '255,236,150', 64); }, 1);
    Art.glowW = sprite(64, 64, 32, 32, function (g) { drawGlow(g, '255,255,255', 64); }, 1);
    Art.spark = sprite(32, 32, 16, 16, drawSpark);
    Art.puff = sprite(32, 32, 16, 17, function (g) { drawPuff(g, '#ffffff', '#c9cff2'); });
    Art.dust = sprite(32, 32, 16, 17, function (g) { drawPuff(g, '#f3d7a8', '#d9a877'); });
    Art.popRing = sprite(64, 64, 32, 32, drawPopRing);
    Art.shards = ['#e8553d', '#ffc93c', '#b93a2a'].map(function (c) {
      return sprite(16, 16, 8, 8, function (g) {
        g.beginPath(); g.moveTo(8, 1); g.lineTo(15, 13); g.lineTo(2, 11); g.closePath();
        fillStroke(g, c, INK, 2.4); g.fill();
      });
    });
    Art.ringRed = sprite(256, 256, 128, 128, function (g) { drawRing(g, { hi: '#ff7a5a' }, '#ffd0a0'); }, 1);       // 武将が力をためる輪
    Art.ringGold = sprite(256, 256, 128, 128, function (g) { drawRing(g, { hi: '#ffd84a' }, '#fff6c4'); }, 1);
    Art.glowR = sprite(64, 64, 32, 32, function (g) { drawGlow(g, '255,120,90', 64); }, 1);
    // 考えている間の「ため」の絵（render.js が、武将と主人公のまわりに重ねる）
    Art.flameR = sprite(48, 64, 24, 62, function (g) { drawFlame(g, '#ff6a3c', '#ffd24a'); });
    Art.flameG = sprite(48, 64, 24, 62, function (g) { drawFlame(g, '#ffb52e', '#fff6b0'); });     // れんぞくの金のほのお
    Art.flameB = sprite(48, 64, 24, 62, function (g) { drawFlame(g, '#8fb0ff', '#eef4ff'); });      // 気絶している相手・にげ武将は 青白い ゆげ
    Art.flameV = sprite(48, 64, 24, 62, function (g) { drawFlame(g, '#6a2ad0', '#d8a0ff'); });      // 強敵の まわりの むらさきの ほのお
    Art.anger = sprite(40, 40, 20, 20, drawAnger);
    Art.rays = sprite(128, 128, 64, 64, drawRays, 1);
    if (Art.buildChars) Art.buildChars(col);
    Art.setWear(Art.wear, who);                    // 斬撃の絵と主人公（尾の色・マフラー・かぶと飾り・武器）
  };
})();
