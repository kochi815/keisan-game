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
  var MOB_VARIANTS = [
    { body: '#8e96d2', hi: '#b5bcec', lo: '#6b73b2', helm: '#e8553d', helmLo: '#b93a2a', kind: 0 },
    { body: '#e59aa9', hi: '#f8c5ce', lo: '#c7768a', helm: '#3a4190', helmLo: '#272c6b', kind: 1 },
    { body: '#b6a2e2', hi: '#d8caf6', lo: '#9280c6', helm: '#e8553d', helmLo: '#b93a2a', kind: 2 },
    { body: '#7fa6d8', hi: '#a9c9ee', lo: '#5f84ba', helm: '#f0a23a', helmLo: '#c47a1c', kind: 0 },
  ];
  var MOB_BODY = [[32, 38, 17.5], [17.5, 43, 11], [46.5, 43, 11], [23, 28, 11], [40, 27, 12.5]];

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
    ell(g, 31, 34, 4.2, 5.2, '#ffffff');
    ell(g, 45, 33.5, 4.2, 5.2, '#ffffff');
    disc(g, 32.5, 34.8, 2.4, INK);
    disc(g, 46.5, 34.3, 2.4, INK);
    line(g, 25.5, 26.8, 35, 30, INK, 2.6);        // いたずらっぽい まゆ
    line(g, 51.5, 26.3, 42.5, 29.5, INK, 2.6);
    g.beginPath(); g.arc(38.5, 41.2, 3, 0.15 * Math.PI, 0.85 * Math.PI);
    g.strokeStyle = INK; g.lineWidth = 1.9; g.stroke();
    // かぶと
    g.beginPath(); g.moveTo(32, 13.5); g.quadraticCurveTo(24.5, 10, 22.5, 2.5);
    g.moveTo(32, 13.5); g.quadraticCurveTo(39.5, 10, 41.5, 2.5);
    g.strokeStyle = INK; g.lineWidth = 6.4; g.stroke();
    g.strokeStyle = '#ffc93c'; g.lineWidth = 3.2; g.stroke();
    g.beginPath(); g.ellipse(32, 19.5, 13, 9.5, 0, Math.PI, 0); g.closePath();
    fillStroke(g, v.helm, INK, 4.8); g.fill();
    rrect(g, 17, 17.6, 30, 4.8, 2.4);
    fillStroke(g, v.helmLo, INK, 4.4); g.fill();
    if (v.kind === 1) {          // たて
      g.beginPath(); circ(g, 53, 47, 9.2);
      fillStroke(g, '#f2b44a', INK, 4.8); g.fill();
      disc(g, 53, 47, 4, '#fff1bf');
      disc(g, 53, 47, 1.8, '#c47a1c');
    }
  }

  // 星を返して、白い小雲になったモクモク（にっこり）
  function drawCloudlet(g) {
    var cs = [[24, 28, 12.5], [13, 31, 8], [35, 31, 8], [19, 21, 8], [29, 20.5, 8.6]];
    blob(g, cs, '#ffffff', '#aab3ea', 1.8);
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
  function drawRing(g, col) {         // 衝撃波の輪
    g.beginPath(); circ(g, 128, 128, 108);
    g.strokeStyle = col.hi; g.lineWidth = 22; g.globalAlpha = 0.45; g.stroke();
    g.globalAlpha = 1; g.strokeStyle = '#ffffff'; g.lineWidth = 10; g.stroke();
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
    stampS: { font: 'impact', size: 56, fill: '#ffe45c', edge: '#e8362a', ew: 9, ink: 17 },
    stampA: { font: 'impact', size: 50, fill: '#ffffff', edge: null, ew: 8, ink: 15 },      // edge はプレイヤーの色
    stampB: { font: 'impact', size: 40, fill: '#ffffff', edge: null, ew: 0, ink: 12 },
    time: { font: 'round', size: 27, fill: '#ffffff', edge: null, ew: 0, ink: 8 },
    num: { font: 'impact', size: 32, fill: '#ffe45c', edge: null, ew: 0, ink: 9 },
    banner: { font: 'impact', size: 50, fill: '#ffffff', edge: '#e8553d', ew: 9, ink: 17 },
    bannerGold: { font: 'impact', size: 50, fill: '#ffe45c', edge: '#e8362a', ew: 9, ink: 17 },
    sub: { font: 'round', size: 25, fill: '#ffe9a0', edge: null, ew: 0, ink: 8 },
    name: { font: 'pop', size: 27, fill: '#ffffff', edge: null, ew: 0, ink: 8 },
    note: { font: 'round', size: 22, fill: '#ffffff', edge: null, ew: 0, ink: 7 },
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
      g.strokeStyle = INK; g.lineWidth = st.ink;
      g.strokeText(text, w / 2, h / 2 + st.size * 0.06);       // 影のぶん少し下にも太らせる
      g.strokeText(text, w / 2, h / 2);
      if (edge) { g.strokeStyle = edge; g.lineWidth = st.ew; g.strokeText(text, w / 2, h / 2); }
      g.fillStyle = st.fill;
      g.fillText(text, w / 2, h / 2);
    });
    if (labels.size > 70) labels.delete(labels.keys().next().value);   // 古いものから捨てる
    labels.set(key, s);
    return s;
  };
  Art.font = function (px, name) { return Math.round(px) + 'px ' + FONTS[name || 'impact']; };

  // ------------------------------------------------------------ まとめて作る
  Art.color = ZB.Colors.aoi;
  Art.build = function (playerId, ss) {
    SS = ss || 2;
    Art.SS = SS;
    Art.color = ZB.Colors[playerId] || ZB.Colors.guest;
    var col = Art.color;
    labels.clear();
    Art.mobs = MOB_VARIANTS.map(function (v) {
      return sprite(64, 64, 32, 61, function (g) { drawMob(g, v); });
    });
    Art.cloudlet = sprite(48, 44, 24, 30, drawCloudlet);
    Art.star = sprite(48, 48, 24, 24, drawStar);
    Art.glow = sprite(64, 64, 32, 32, function (g) { drawGlow(g, '255,236,150', 64); }, 1);
    Art.glowP = sprite(64, 64, 32, 32, function (g) { drawGlow(g, col.glow, 64); }, 1);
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
    Art.crescent = sprite(256, 256, 128, 128, function (g) { drawCrescent(g, col); });
    Art.streak = sprite(384, 64, 0, 32, function (g) { drawStreak(g, col); });
    Art.ring = sprite(256, 256, 128, 128, function (g) { drawRing(g, col); }, 1);
    Art.meteor = sprite(160, 160, 30, 130, function (g) { drawMeteor(g, col); });
    if (Art.buildChars) Art.buildChars(col);
  };
})();
