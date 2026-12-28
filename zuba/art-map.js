/*
 * ズバッと！ほしがえし — 国とり地図と本陣の絵（動かない1枚。変わったときだけ描き直す）
 * 地図：夜空に浮かぶ8つの国（切り絵の島）が、左下から上へ つづら折りの道でつながる。国ごとに 一のとりで・二のとりで・城。
 *   まだ行けない国 … 藍色のかげ＋ねむっているモクモク
 *   合戦中の国     … その国の配色（stages.js の PAL）。とった合戦は白い とりで＋★
 *   取った国       … その子の色に塗られ、金の旗が立つ
 *   おうかんを取った合戦 … とりで・城が金色に光る。3つとも おうかんの国 … 島のふちが金になり、大きな おうかんが のる
 *   2しゅうめ からは、夜空と雲の海の色・ちらばるものが季節で変わる（model.season）
 * 「つぎは ここ！」の光・国の名前・押せるところは DOM（home.js）。ここは絵だけで、位置は MapArt.layout() が決める。
 * 本陣：陣幕の前に、主人公と なかま（卒業した にげ武将）・もうすぐ なかまの にげ武将（旗つき）がならぶ。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art, T = Art.tools, INK = ZB.Ink;
  var M = (ZB.MapArt = {});
  var GOLD = '#ffc93c';

  // 国の位置（地図の箱の中の 0〜1）と、島の中の 一のとりで・二のとりで・城（島の半径に対する位置）
  var POS = [[0.2, 0.82], [0.56, 0.84], [0.83, 0.655], [0.52, 0.575], [0.19, 0.545], [0.2, 0.28], [0.52, 0.31], [0.82, 0.21]];
  var NODE = [[-0.5, 0.2], [0, 0.44], [0.5, 0.18]];
  var BLOB = [[0, 0, 0.56], [-0.46, 0.1, 0.36], [0.46, 0.08, 0.38], [-0.2, -0.26, 0.36], [0.24, -0.24, 0.4]];

  // 戻り値 { R: 島の半径, kuni: [{ x, y, r, nodes: [{ x, y }×3] }] }（px。地図の箱の左上が 0,0）
  M.layout = function (w, h) {
    var R = Math.min(w * 0.155, h * 0.122);
    return { R: R, kuni: POS.map(function (p) {
      var x = p[0] * w, y = p[1] * h;
      return { x: x, y: y, r: R, nodes: NODE.map(function (n) { return { x: x + n[0] * R, y: y + n[1] * R }; }) };
    }) };
  };

  function fit(cv, w, h, dpr) {
    cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
    var g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineJoin = 'round'; g.lineCap = 'round';
    return g;
  }
  function blobAt(k, R) { return BLOB.map(function (c) { return [k.x + c[0] * R, k.y + c[1] * R, c[2] * R]; }); }
  // 2つの色をまぜる（'#rrggbb'。t = b の割合）。まだ行けない国は、その国の色を藍色にしずめて描く
  function mix(a, b, t) {
    var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), o = 0, i, c;
    for (i = 16; i >= 0; i -= 8) { c = Math.round(((x >> i) & 255) * (1 - t) + ((y >> i) & 255) * t); o = (o << 8) | c; }
    return '#' + ('000000' + o.toString(16)).slice(-6);
  }

  // ------------------------------------------------------------ 国ごとの けしき（島の上に立つ切り絵。形だけで どの国か分かる）
  // c = { a: 地面, hi: 明るい面, lo: かげ, d: いちばん こい色, ink: ふちの色, warm: あかり・火の色（まだ行けない国は無し）}。s = 島の半径
  function poly(g, pts) { g.beginPath(); g.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); }
  function cut(g, fill, ink, lw) { g.strokeStyle = ink; g.lineWidth = lw; g.stroke(); g.fillStyle = fill; g.fill(); }
  function scenery(g, id, x, y, s, c) {
    var i, lw = s * 0.05, px, h;
    g.lineJoin = 'round'; g.lineCap = 'round';
    if (id === 'kusa') {                           // なだらかな丘と、まるい木
      g.beginPath(); g.moveTo(x - s * 0.62, y - s * 0.16); g.quadraticCurveTo(x - s * 0.28, y - s * 0.78, x + s * 0.12, y - s * 0.2); g.closePath(); cut(g, c.hi, c.ink, lw);
      g.beginPath(); g.moveTo(x - s * 0.12, y - s * 0.18); g.quadraticCurveTo(x + s * 0.3, y - s * 0.66, x + s * 0.64, y - s * 0.14); g.closePath(); cut(g, c.a, c.ink, lw);
      T.line(g, x + s * 0.34, y - s * 0.42, x + s * 0.34, y - s * 0.62, c.ink, s * 0.07);
      T.blob(g, [[x + s * 0.34, y - s * 0.7, s * 0.13], [x + s * 0.24, y - s * 0.62, s * 0.09], [x + s * 0.45, y - s * 0.63, s * 0.1]], c.lo, c.ink, lw * 0.8);
      g.fillStyle = c.lo;
      for (i = 0; i < 3; i++) { px = x - s * 0.42 + i * s * 0.2; poly(g, [px - s * 0.05, y - s * 0.32, px - s * 0.02, y - s * 0.44, px, y - s * 0.33, px + s * 0.03, y - s * 0.47, px + s * 0.06, y - s * 0.32]); g.fill(); }
    } else if (id === 'take') {                    // 竹が5本
      for (i = 0; i < 5; i++) {
        px = x + (i - 2) * s * 0.2; h = s * (0.62 + (i % 2 ? 0.16 : 0) + (i === 2 ? 0.1 : 0));
        T.line(g, px, y - s * 0.12, px + s * 0.03, y - s * 0.12 - h, c.ink, s * 0.115);
        T.line(g, px, y - s * 0.12, px + s * 0.03, y - s * 0.12 - h, i % 2 ? c.hi : c.a, s * 0.055);
        g.fillStyle = c.ink;
        g.fillRect(px - s * 0.05, y - s * 0.12 - h * 0.4, s * 0.12, s * 0.028); g.fillRect(px - s * 0.045, y - s * 0.12 - h * 0.72, s * 0.12, s * 0.028);
        poly(g, [px + s * 0.03, y - s * 0.12 - h, px + s * 0.22, y - s * 0.2 - h, px + s * 0.1, y - s * 0.04 - h]); cut(g, c.hi, c.ink, lw * 0.7);
        poly(g, [px + s * 0.03, y - s * 0.12 - h, px - s * 0.16, y - s * 0.17 - h, px - s * 0.05, y - s * 0.03 - h]); cut(g, c.a, c.ink, lw * 0.7);
      }
    } else if (id === 'yuki') {                    // 雪の峰と もみの木
      poly(g, [x - s * 0.6, y - s * 0.12, x - s * 0.08, y - s * 0.92, x + s * 0.08, y - s * 0.92, x + s * 0.6, y - s * 0.12]); cut(g, c.lo, c.ink, lw);
      poly(g, [x - s * 0.08, y - s * 0.92, x + s * 0.08, y - s * 0.92, x + s * 0.3, y - s * 0.58, x + s * 0.16, y - s * 0.66, x + s * 0.06, y - s * 0.52, x - s * 0.05, y - s * 0.68, x - s * 0.17, y - s * 0.54, x - s * 0.3, y - s * 0.58]);
      g.fillStyle = c.snow; g.fill();
      for (i = 0; i < 2; i++) { px = x + (i ? 0.5 : -0.52) * s; poly(g, [px - s * 0.11, y - s * 0.14, px, y - s * 0.46, px + s * 0.11, y - s * 0.14]); cut(g, c.d, c.ink, lw * 0.8); poly(g, [px, y - s * 0.46, px - s * 0.06, y - s * 0.3, px + s * 0.06, y - s * 0.3]); g.fillStyle = c.snow; g.fill(); }
    } else if (id === 'umi') {                     // 波と鳥居
      g.fillStyle = c.warm || c.hi;
      g.fillRect(x - s * 0.15, y - s * 0.62, s * 0.065, s * 0.46); g.fillRect(x + s * 0.09, y - s * 0.62, s * 0.065, s * 0.46);
      g.fillRect(x - s * 0.2, y - s * 0.56, s * 0.4, s * 0.05);
      poly(g, [x - s * 0.28, y - s * 0.74, x + s * 0.28, y - s * 0.74, x + s * 0.24, y - s * 0.64, x - s * 0.24, y - s * 0.64]); g.fill();
      g.strokeStyle = c.hi; g.lineWidth = s * 0.05;
      for (i = 0; i < 5; i++) { g.beginPath(); g.arc(x - s * 0.5 + i * s * 0.25, y - s * 0.1 + (i % 2) * s * 0.07, s * 0.12, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    } else if (id === 'kazan') {                   // 火山
      if (c.warm) { T.blob(g, [[x + s * 0.06, y - s * 1.0, s * 0.13], [x + s * 0.2, y - s * 1.1, s * 0.1], [x - s * 0.06, y - s * 1.1, s * 0.09]], c.hi, c.ink, lw * 0.7); }
      poly(g, [x - s * 0.62, y - s * 0.12, x - s * 0.17, y - s * 0.84, x - s * 0.04, y - s * 0.76, x + s * 0.08, y - s * 0.84, x + s * 0.19, y - s * 0.8, x + s * 0.62, y - s * 0.12]); cut(g, c.d, c.ink, lw);
      if (c.warm) {
        poly(g, [x - s * 0.17, y - s * 0.84, x - s * 0.04, y - s * 0.76, x + s * 0.08, y - s * 0.84, x + s * 0.19, y - s * 0.8, x + s * 0.1, y - s * 0.62, x + s * 0.02, y - s * 0.7, x - s * 0.08, y - s * 0.56]); g.fillStyle = c.warm; g.fill();
        g.beginPath(); g.moveTo(x - s * 0.08, y - s * 0.56); g.lineTo(x - s * 0.16, y - s * 0.36); g.lineTo(x - s * 0.1, y - s * 0.24); g.strokeStyle = c.warm; g.lineWidth = s * 0.05; g.stroke();
      }
    } else if (id === 'machi') {                   // 屋根のならびと、五重の とう
      for (i = 0; i < 3; i++) {
        px = x + (i - 1) * s * 0.36 - s * 0.08; h = s * (0.2 + (i === 1 ? 0.06 : 0));
        g.beginPath(); g.rect(px - s * 0.13, y - s * 0.14 - h, s * 0.26, h); cut(g, c.hi, c.ink, lw * 0.8);
        poly(g, [px - s * 0.2, y - s * 0.14 - h, px, y - s * 0.32 - h, px + s * 0.2, y - s * 0.14 - h]); cut(g, c.d, c.ink, lw * 0.8);
        if (c.warm) { g.fillStyle = c.warm; g.fillRect(px - s * 0.04, y - s * 0.12 - h * 0.75, s * 0.08, s * 0.09); }
      }
      for (i = 0; i < 3; i++) { h = y - s * (0.5 + i * 0.17); px = s * (0.19 - i * 0.04); poly(g, [x + s * 0.46 - px, h, x + s * 0.46, h - s * 0.14, x + s * 0.46 + px, h]); cut(g, c.d, c.ink, lw * 0.7); }
    } else if (id === 'kumo') {                    // 雲の原
      T.blob(g, [[x - s * 0.18, y - s * 0.38, s * 0.26], [x + s * 0.18, y - s * 0.44, s * 0.3], [x - s * 0.48, y - s * 0.22, s * 0.18], [x + s * 0.5, y - s * 0.24, s * 0.2], [x + s * 0.02, y - s * 0.22, s * 0.26]], c.hi, c.ink, lw);
      T.blob(g, [[x - s * 0.3, y - s * 0.78, s * 0.1], [x - s * 0.18, y - s * 0.8, s * 0.12], [x - s * 0.06, y - s * 0.77, s * 0.09]], c.hi, c.ink, lw * 0.7);
    } else {                                       // 星の都：水晶の とうと、大きな星
      [[-0.36, 0.46, 0.1], [0.34, 0.54, 0.11], [0, 0.74, 0.14]].forEach(function (q) {
        px = x + q[0] * s; h = q[1] * s;
        poly(g, [px - q[2] * s, y - s * 0.12, px - q[2] * s * 0.8, y - s * 0.12 - h * 0.78, px, y - s * 0.12 - h, px + q[2] * s * 0.8, y - s * 0.12 - h * 0.78, px + q[2] * s, y - s * 0.12]); cut(g, c.a, c.ink, lw * 0.9);
        poly(g, [px - q[2] * s * 0.8, y - s * 0.12 - h * 0.78, px, y - s * 0.12 - h, px - s * 0.01, y - s * 0.12, px - q[2] * s, y - s * 0.12]); g.fillStyle = c.hi; g.fill();
      });
      T.starPath(g, x, y - s * 1.02, s * 0.17, s * 0.075); cut(g, c.warm || c.hi, c.ink, lw * 0.9);
    }
  }

  // とりで（kind 0）と城（kind 1）。st = 0 まだ行けない / 1 つぎに行ける / 2 とった / 3 おうかん（金色に光る）
  function fort(g, x, y, s, kind, st, col) {
    var gold = st === 3, i2;
    if (gold) {
      st = 2;
      g.globalAlpha = 0.9; Art.put(g, Art.glow, x, y - s * 0.6, s * 2.9 / 32); g.globalAlpha = 1;
      g.strokeStyle = '#fff3b0'; g.lineWidth = s * 0.07;
      for (i2 = 0; i2 < 7; i2++) { var ga = -Math.PI * (i2 / 6); g.beginPath(); g.moveTo(x + Math.cos(ga) * s * 1.1, y - s * 0.6 + Math.sin(ga) * s * 1.1); g.lineTo(x + Math.cos(ga) * s * 1.5, y - s * 0.6 + Math.sin(ga) * s * 1.5); g.stroke(); }
    }
    var wall = gold ? '#ffe27a' : st === 2 ? '#fff7e0' : st === 1 ? '#c9cff2' : '#3a4190', roof = gold ? '#ff9a2c' : st === 2 ? '#e8553d' : st === 1 ? '#7e88c8' : '#2b3182', line = st ? INK : '#1b2160', i;
    g.lineWidth = s * 0.16; g.strokeStyle = line;
    if (kind) {                                    // 城：二重の屋根
      T.rrect(g, x - s * 0.7, y - s * 0.5, s * 1.4, s * 0.5, s * 0.06); g.stroke(); g.fillStyle = wall; g.fill();
      g.beginPath(); g.moveTo(x - s * 0.95, y - s * 0.46); g.lineTo(x - s * 0.5, y - s * 0.84); g.lineTo(x + s * 0.5, y - s * 0.84); g.lineTo(x + s * 0.95, y - s * 0.46); g.closePath(); g.stroke(); g.fillStyle = roof; g.fill();
      T.rrect(g, x - s * 0.42, y - s * 1.2, s * 0.84, s * 0.4, s * 0.05); g.stroke(); g.fillStyle = wall; g.fill();
      g.beginPath(); g.moveTo(x - s * 0.66, y - s * 1.16); g.lineTo(x, y - s * 1.62); g.lineTo(x + s * 0.66, y - s * 1.16); g.closePath(); g.stroke(); g.fillStyle = roof; g.fill();
      if (st === 2) { T.starPath(g, x, y - s * 1.36, s * 0.17, s * 0.075); g.fillStyle = GOLD; g.fill(); }
    } else {                                       // とりで：やぐら
      T.rrect(g, x - s * 0.5, y - s * 0.72, s, s * 0.72, s * 0.06); g.stroke(); g.fillStyle = wall; g.fill();
      for (i = -1; i <= 1; i++) { g.beginPath(); g.rect(x + i * s * 0.36 - s * 0.14, y - s * 0.98, s * 0.28, s * 0.3); g.stroke(); g.fillStyle = roof; g.fill(); }
    }
    g.fillStyle = st ? INK : '#1b2160';            // 門
    g.beginPath(); g.moveTo(x - s * 0.16, y); g.lineTo(x - s * 0.16, y - s * 0.22); g.arc(x, y - s * 0.22, s * 0.16, Math.PI, 0); g.lineTo(x + s * 0.16, y); g.closePath(); g.fill();
    if (st === 2 && col) { T.disc(g, x, y - s * (kind ? 0.28 : 0.5), s * 0.1, col.main); }
  }

  // ねむっているモクモク（まだ行けない国）
  function sleeper(g, x, y, s) {
    var cs = [[x, y, s * 0.42], [x - s * 0.36, y + s * 0.1, s * 0.27], [x + s * 0.36, y + s * 0.1, s * 0.27], [x - s * 0.14, y - s * 0.22, s * 0.27], [x + s * 0.16, y - s * 0.24, s * 0.3]];
    T.blob(g, cs, '#5a60ac', '#141a4a', s * 0.07);
    g.strokeStyle = '#141a4a'; g.lineWidth = s * 0.07;
    g.beginPath(); g.arc(x - s * 0.15, y - s * 0.02, s * 0.09, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
    g.beginPath(); g.arc(x + s * 0.17, y - s * 0.02, s * 0.09, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
  }

  function flag(g, x, y, s, col) {                 // 取った国の旗（金の地に、その子の色の星）
    T.line(g, x, y, x, y - s * 1.15, INK, s * 0.2);
    T.line(g, x, y, x, y - s * 1.15, '#fff7e0', s * 0.08);
    g.beginPath(); g.moveTo(x + s * 0.05, y - s * 1.12); g.lineTo(x + s * 0.95, y - s * 0.98); g.lineTo(x + s * 0.7, y - s * 0.78); g.lineTo(x + s * 0.95, y - s * 0.55); g.lineTo(x + s * 0.05, y - s * 0.45); g.closePath();
    g.strokeStyle = INK; g.lineWidth = s * 0.14; g.stroke(); g.fillStyle = GOLD; g.fill();
    T.starPath(g, x + s * 0.42, y - s * 0.79, s * 0.21, s * 0.09); g.fillStyle = col.main; g.fill();
  }

  // ------------------------------------------------------------ 地図
  // model = { kunis: [{ id, state: 'done'|'open'|'lock', stars: [★×3], cur }]（meta.js の kuni）, col: その子の色 }
  M.draw = function (cv, w, h, dpr, model) {
    var g = fit(cv, w, h, dpr), L = M.layout(w, h), R = L.R, r = T.rng(77), i, j, k, a, b, st, cs, pal, top, low, d, n, dx, dy, len, t, lit;
    var gr = g.createLinearGradient(0, 0, 0, h), c, sx, sy, sr;
    // [空の4色], [雲の海の3色], 散らばるもの
    var SE = { haru: [['#231248', '#5a2a78', '#a24c8c', '#e88ab0'], ['#b45c98', '#94487e', '#cc78a4'], 'petal'], aki: [['#1e1030', '#54243c', '#9a4430', '#e0903c'], ['#a85a34', '#7e3c30', '#c87a3c'], 'leaf'],
      fuyu: [['#0a1c40', '#16446c', '#3a80a0', '#a4dce0'], ['#6aa4c0', '#4a84a8', '#9cccdc'], 'snow'], natsu: [['#06182c', '#0c3c4c', '#1c6c5c', '#6cb070'], ['#2c7c64', '#1e5c54', '#469c74'], 'firefly'] }[model.season];
    var SKY = SE ? SE[0] : ['#12164e', '#252a7a', '#43348c', '#6a3f8e'], SEA = SE ? SE[1] : ['#584092', '#4c3a8c', '#6a4a9a'];
    gr.addColorStop(0, SKY[0]); gr.addColorStop(0.5, SKY[1]); gr.addColorStop(0.86, SKY[2]); gr.addColorStop(1, SKY[3]);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // 天の川（ななめの うすい帯）と星。大きい星は 4つ角の きらめき
    g.save(); g.translate(w * 0.5, h * 0.4); g.rotate(-0.42);
    g.globalAlpha = 0.07; T.ell(g, 0, 0, w * 0.75, R * 0.62, '#b9c4ff'); g.globalAlpha = 0.06; T.ell(g, 0, 0, w * 0.6, R * 0.3, '#ffffff');
    g.restore();
    for (i = 0; i < 110; i++) { g.globalAlpha = 0.25 + r() * 0.6; T.disc(g, r() * w, r() * h * 0.92, (0.6 + r() * 1.5) * R / 90, i % 7 ? '#ffffff' : '#ffe9a0'); }
    for (i = 0; i < 9; i++) {
      sx = r() * w; sy = r() * h * 0.8; sr = R * (0.05 + r() * 0.05);
      g.globalAlpha = 0.5 + r() * 0.4; g.fillStyle = '#ffffff';
      g.beginPath(); g.moveTo(sx, sy - sr); g.quadraticCurveTo(sx + sr * 0.12, sy - sr * 0.12, sx + sr, sy); g.quadraticCurveTo(sx + sr * 0.12, sy + sr * 0.12, sx, sy + sr);
      g.quadraticCurveTo(sx - sr * 0.12, sy + sr * 0.12, sx - sr, sy); g.quadraticCurveTo(sx - sr * 0.12, sy - sr * 0.12, sx, sy - sr); g.fill();
    }
    // 雲の海（下のほうに、切り絵の雲を重ねる。島が空に浮かんで見える）
    [[0.1, 0.99, 1.5, SEA[0]], [0.48, 1.01, 1.8, SEA[1]], [0.86, 0.985, 1.5, SEA[0]], [0.3, 1.04, 1.3, SEA[2]], [0.7, 1.05, 1.4, SEA[2]]].forEach(function (q, qi) {
      var rr = T.rng(qi + 3), bx = q[0] * w, by = q[1] * h, n2, cx2 = bx - R * q[2] * 1.2;
      g.globalAlpha = 0.9; g.fillStyle = q[3];
      g.beginPath();
      for (n2 = 0; n2 < 7; n2++) { sr = R * q[2] * (0.22 + rr() * 0.2); T.circ(g, cx2, by - sr * 0.3, sr); cx2 += sr * 1.15; }
      g.fill();
    });
    g.globalAlpha = 1;
    if (SE) for (i = 0; i < 46; i++) {              // 季節の ちらばるもの
      g.save(); g.translate(r() * w, r() * h); g.rotate(r() * 6.28); g.globalAlpha = 0.55 + 0.4 * r(); sr = R / 90 * (0.7 + 0.7 * r()); Art.put(g, Art.falls[SE[2]], 0, 0, sr); g.restore();
    }
    g.globalAlpha = 1;
    // 道（点線）。通った所は金色の足あと
    for (i = 0; i < L.kuni.length - 1; i++) {
      a = L.kuni[i]; b = L.kuni[i + 1];
      dx = b.x - a.x; dy = b.y - a.y; len = Math.sqrt(dx * dx + dy * dy);
      lit = model.kunis[i].state === 'done';
      for (t = R * 0.9; t < len - R * 0.9; t += R * 0.15) {
        g.globalAlpha = lit ? 1 : 0.32;
        if (lit) T.disc(g, a.x + dx * t / len, a.y + dy * t / len, R * 0.056, INK);
        T.disc(g, a.x + dx * t / len, a.y + dy * t / len, R * (lit ? 0.038 : 0.034), lit ? '#ffd84a' : '#ffffff');
      }
    }
    g.globalAlpha = 1;
    for (i = 0; i < L.kuni.length; i++) {
      k = L.kuni[i]; st = model.kunis[i]; cs = blobAt(k, R);
      pal = ZB.Stages.PAL[st.id].land[0];
      // けしきは、取ったあとも その国の色のまま（島の地面だけが その子の色に塗りかわる。どの国か分からなくならない）
      c = { a: pal.g[1], hi: pal.g[0], lo: pal.near, d: pal.gate, ink: INK, warm: st.id === 'umi' ? '#e8553d' : '#ffb03a', snow: '#ffffff' };
      if (st.state === 'done') { top = model.col.hi; low = model.col.main; d = model.col.lo; }
      else if (st.state === 'open') { top = pal.g[0]; low = pal.g[2]; d = pal.g[4]; }
      else {
        top = mix(pal.g[0], '#2a3080', 0.74); low = mix(pal.g[2], '#252b78', 0.8); d = mix(pal.g[4], '#1f2468', 0.84);
        c = { a: mix(pal.g[1], '#2a3080', 0.7), hi: mix(pal.g[0], '#303690', 0.66), lo: mix(pal.near, '#1f2468', 0.7), d: mix(pal.gate, '#1a1e5c', 0.7), ink: '#141a4a', warm: null, snow: '#7c86c8' };
      }
      // 島のかげ（下の雲の海に落ちる）と、島の下の岩（浮かんでいる）
      T.ell(g, k.x, k.y + R * 0.98, R * 0.62, R * 0.07, 'rgba(10,12,50,0.32)');
      g.beginPath(); g.moveTo(k.x - R * 0.7, k.y + R * 0.2); g.lineTo(k.x - R * 0.36, k.y + R * 0.7); g.lineTo(k.x - R * 0.16, k.y + R * 0.56); g.lineTo(k.x + R * 0.04, k.y + R * 0.8);
      g.lineTo(k.x + R * 0.26, k.y + R * 0.58); g.lineTo(k.x + R * 0.42, k.y + R * 0.68); g.lineTo(k.x + R * 0.72, k.y + R * 0.2); g.closePath();
      g.lineJoin = 'round'; g.strokeStyle = c.ink; g.lineWidth = R * 0.055; g.stroke(); g.fillStyle = mix(d, '#1b2050', 0.42); g.fill();
      if (st.gold) { T.blobPath(g, cs, R * 0.13); g.fillStyle = INK; g.fill(); T.blobPath(g, cs, R * 0.1); g.fillStyle = GOLD; g.fill(); }      // 金の国：島のふちが金
      T.blob(g, cs, low, c.ink, R * 0.055);
      g.save();
      T.blobPath(g, cs, 0); g.clip();
      T.disc(g, k.x - R * 0.3, k.y - R * 0.5, R * 0.75, top);
      T.ell(g, k.x, k.y + R * 0.72, R * 1.1, R * 0.3, d);
      g.restore();
      scenery(g, st.id, k.x, k.y - R * 0.06, R * 0.86, c);      // 島の上に立つ けしき（国ごとの形）
      if (st.state === 'lock') { sleeper(g, k.x, k.y + R * 0.16, R * 0.5); continue; }
      if (st.state === 'done') flag(g, k.x - R * 0.74, k.y - R * 0.08, R * 0.5, model.col);
      for (j = 0; j < 3; j++) {
        n = k.nodes[j];
        fort(g, n.x, n.y, R * (j === 2 ? 0.25 : 0.24), j === 2 ? 1 : 0, st.crowns && st.crowns[j] > 0 ? 3 : st.stars[j] > 0 ? 2 : (st.cur === j || (j === 0 && st.state === 'open' && st.stars[0] === 0)) ? 1 : 0, model.col);
        if (st.stars[j] > 0) for (t = 0; t < 3; t++) {         // とった合戦の★（3つまで）
          T.starPath(g, n.x + (t - 1) * R * 0.15, n.y + R * 0.125, R * 0.082, R * 0.036);
          g.strokeStyle = INK; g.lineWidth = R * 0.03; g.stroke();
          g.fillStyle = t < st.stars[j] ? '#ffd84a' : '#5a5f9a'; g.fill();
        }
      }
      if (st.gold) {                               // 3つとも おうかん：島の上に大きな おうかん
        g.globalAlpha = 0.85; Art.put(g, Art.glow, k.x + R * 0.66, k.y - R * 0.62, R * 0.9 / 32); g.globalAlpha = 1;
        g.save(); g.translate(k.x + R * 0.66, k.y - R * 0.62); g.rotate(0.16); Art.put(g, Art.crowns[1], 0, 0, R * 0.5 / 40); g.restore();
      }
    }
    return L;
  };

  // ------------------------------------------------------------ 主人公（止め絵）。(x, y) = 足もと、k = 倍率
  // pose = 姿勢（省くと かまえ）、an = 武器の角度
  M.heroTo = function (g, x, y, k, pose, an) {
    var A = Art.heroAt(pose || 'stand'), i, nx = x + A.neck.x * k, ny = y + A.neck.y * k, hx = x + A.hand.x * k, hy = y + A.hand.y * k, b = A.one ? Art.brush1 : Art.brush;
    if (an == null) an = pose === 'joy' ? -1.3 : -1.05;
    var pts = [];
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (i = 0; i < 8; i++) pts.push({ x: nx + i * 8.6 * k, y: ny + (i * 2.4 + Math.sin(i * 1.1) * 4) * k });
    Art.ribbon(g, pts, k, Art.scarf || Art.color.scarf);
    Art.put(g, Art.heroPose(pose || 'stand'), x, y, k);
    Art.sleeve(g, x + A.shoulder.x * k, y + A.shoulder.y * k, A.one ? hx : hx + Math.cos(an) * 40 * k, A.one ? hy : hy + Math.sin(an) * 40 * k, k, Art.color);
    g.save(); g.translate(hx, hy); g.rotate(an);
    g.globalAlpha = 0.7; Art.put(g, Art.glowP, Art.brushTip * k, 0, k * 1.8); g.globalAlpha = 1;
    g.drawImage(b.c, -b.ax * k, -b.ay * k, b.w * k, b.h * k);
    g.restore();
  };

  // ------------------------------------------------------------ 本陣
  // 陣幕の前に、主人公（左）と、なかまの席（右へ6つ）。席は なかま → もうすぐ なかまの にげ武将（旗つき）の順に うまる。空いた席は ざぶとん
  // model = { seats: [{ kind: 'nakama'|'nige', flag }], slots: 席の数, col }
  M.camp = function (cv, w, h, dpr, model) {
    var g = fit(cv, w, h, dpr), col = model.col, i, x, s, n = model.slots, x0 = w * 0.38, x1 = Math.min(w * 0.92, w - h * 0.42), seat, top = h * 0.17, bot = h * 0.8, gy = h * 0.9;
    g.clearRect(0, 0, w, h);      // x1：右はしの席の旗（席の右へ 0.4h 出る）が切れない所まで
    // 陣幕：白い幕に、その子の色の帯と星
    [0.03, 0.97].forEach(function (f) { T.line(g, w * f, h * 0.97, w * f, h * 0.05, INK, h * 0.05); T.line(g, w * f, h * 0.97, w * f, h * 0.05, '#a06a34', h * 0.022); });
    T.rrect(g, w * 0.03, top, w * 0.94, bot - top, h * 0.03);
    g.strokeStyle = INK; g.lineWidth = h * 0.035; g.stroke(); g.fillStyle = '#fff7e0'; g.fill();
    g.save(); g.clip();
    g.fillStyle = col.main; g.fillRect(0, top, w, h * 0.12);
    g.fillStyle = col.hi; g.fillRect(0, bot - h * 0.045, w, h * 0.05);
    g.restore();
    for (i = 0; i < 4; i++) { T.starPath(g, w * (0.37 + 0.17 * i), top + h * 0.27, h * 0.06, h * 0.027); g.fillStyle = i % 2 ? col.hi : col.main; g.globalAlpha = 0.4; g.fill(); g.globalAlpha = 1; }
    T.ell(g, w * 0.5, h * 0.93, w * 0.48, h * 0.06, 'rgba(10,12,50,0.5)');
    for (i = 0; i < n; i++) {
      x = x0 + (x1 - x0) * (n > 1 ? i / (n - 1) : 0.5); seat = model.seats[i];
      T.ell(g, x, gy, h * 0.13, h * 0.04, seat ? '#e8553d' : 'rgba(255,255,255,0.16)', seat ? INK : 'rgba(255,255,255,0.4)', h * 0.016);    // ざぶとん
      if (!seat) continue;
      s = h * 0.42 / 220;
      if (seat.kind === 'nakama') Art.foeTo(g, seat.id, 'joy', x, gy, s);
      else {
        if (seat.flag > 0) Art.put(g, Art.flags[seat.flag], x + h * 0.12, gy - h * 0.06, h * 0.42 / 48);
        g.globalAlpha = 0.85; Art.foeTo(g, seat.id, 'beh', x - h * 0.02, gy + h * 0.01, s * 0.86); g.globalAlpha = 1;
      }
    }
    M.heroTo(g, w * 0.17, h * 0.95, h * 0.56 / 150, model.pose);
    M.pet(g, w * 0.3, h * 0.97, h * 0.3 / 110, model.pose === 'joy');
  };

  // きがえの画面：主人公を大きく（身につけているものが見える）
  M.portrait = function (cv, w, h, dpr, pose) {
    var g = fit(cv, w, h, dpr), k = Math.min(h * 0.62 / 150, w * 0.64 / 150), i, s;
    g.clearRect(0, 0, w, h);
    T.ell(g, w * 0.46, h * 0.9, w * 0.4, h * 0.06, 'rgba(10,12,50,0.45)');
    // 斬撃の ひとふり（尾の色が分かるように、うしろに うすく）
    s = Math.min(w, h) * 0.9 / 256;
    g.globalAlpha = 0.9; g.drawImage(Art.crescent.c, w * 0.02, h * 0.1, 256 * s, 256 * s); g.globalAlpha = 1;
    for (i = 0; i < 3; i++) Art.put(g, Art.spark, w * (0.12 + 0.1 * i), h * (0.22 + 0.2 * i), k * (1.1 - 0.2 * i));
    M.heroTo(g, w * 0.5, h * 0.88, k, pose);
    M.pet(g, w * 0.84, h * 0.93, k * 0.62, pose === 'joy');
  };
  // 相棒（つれていれば）
  M.pet = function (g, x, y, k, joy) { var id = Art.wear.p; if (id && id !== 'none') Art.petTo(g, id, !!joy, x, y - (Art.petFly[id] ? 40 * k : 0), k); };
})();
