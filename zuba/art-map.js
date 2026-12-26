/*
 * ズバッと！ほしがえし — 国とり地図と本陣の絵（動かない1枚。変わったときだけ描き直す）
 * 地図：夜空に浮かぶ8つの国（切り絵の島）が、左下から上へ つづら折りの道でつながる。国ごとに 一のとりで・二のとりで・城。
 *   まだ行けない国 … 藍色のかげ＋ねむっているモクモク
 *   合戦中の国     … その国の配色（stages.js の PAL）。とった合戦は白い とりで＋★
 *   取った国       … その子の色に塗られ、金の旗が立つ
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

  // ------------------------------------------------------------ 国ごとの しるし（島の上のほうに小さく）
  function motif(g, id, x, y, s, c0, c1) {
    var i;
    g.fillStyle = c0; g.strokeStyle = c0; g.lineWidth = s * 0.12;
    if (id === 'kusa') {
      for (i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(x + i * s * 0.55 - s * 0.22, y + s * 0.3); g.lineTo(x + i * s * 0.55 - s * 0.08, y - s * 0.3); g.lineTo(x + i * s * 0.55, y + s * 0.3); g.lineTo(x + i * s * 0.55 + s * 0.12, y - s * 0.45); g.lineTo(x + i * s * 0.55 + s * 0.24, y + s * 0.3); g.closePath(); g.fill(); }
    } else if (id === 'take') {
      for (i = -1; i <= 1; i++) { g.fillRect(x + i * s * 0.42 - s * 0.07, y - s * (0.6 + (i ? 0 : 0.2)), s * 0.14, s * (0.9 + (i ? 0 : 0.2))); g.fillRect(x + i * s * 0.42 - s * 0.11, y - s * 0.15, s * 0.22, s * 0.06); g.fillRect(x + i * s * 0.42 - s * 0.11, y - s * 0.42, s * 0.22, s * 0.06); }
    } else if (id === 'yuki' || id === 'kazan') {
      g.beginPath(); g.moveTo(x - s * 0.8, y + s * 0.3); g.lineTo(x - s * 0.1, y - s * 0.7); g.lineTo(x + s * 0.15, y - s * 0.5); g.lineTo(x + s * 0.3, y - s * 0.62); g.lineTo(x + s * 0.85, y + s * 0.3); g.closePath(); g.fill();
      g.fillStyle = c1;
      g.beginPath(); g.moveTo(x - s * 0.38, y - s * 0.3); g.lineTo(x - s * 0.1, y - s * 0.7); g.lineTo(x + s * 0.15, y - s * 0.5); g.lineTo(x + s * 0.3, y - s * 0.62); g.lineTo(x + s * 0.5, y - s * 0.3); g.lineTo(x + s * 0.2, y - s * 0.18); g.lineTo(x, y - s * 0.32); g.lineTo(x - s * 0.2, y - s * 0.16); g.closePath(); g.fill();
    } else if (id === 'umi') {
      for (i = 0; i < 3; i++) { g.beginPath(); g.arc(x - s * 0.5 + i * s * 0.5, y - s * 0.1 + (i % 2) * s * 0.22, s * 0.24, Math.PI, 0); g.stroke(); }
    } else if (id === 'machi') {
      g.fillRect(x - s * 0.5, y - s * 0.2, s, s * 0.5);
      g.beginPath(); g.moveTo(x - s * 0.72, y - s * 0.18); g.lineTo(x, y - s * 0.72); g.lineTo(x + s * 0.72, y - s * 0.18); g.closePath(); g.fill();
      T.disc(g, x, y + s * 0.06, s * 0.15, c1);
    } else if (id === 'kumo') {
      T.blobPath(g, [[x, y, s * 0.36], [x - s * 0.4, y + s * 0.08, s * 0.24], [x + s * 0.4, y + s * 0.08, s * 0.26]], 0); g.fill();
    } else {
      T.starPath(g, x, y - s * 0.1, s * 0.62, s * 0.27); g.fill();
      T.starPath(g, x, y - s * 0.1, s * 0.34, s * 0.15); g.fillStyle = c1; g.fill();
    }
  }

  // とりで（kind 0）と城（kind 1）。st = 0 まだ行けない / 1 つぎに行ける / 2 とった
  function fort(g, x, y, s, kind, st, col) {
    var wall = st === 2 ? '#fff7e0' : st === 1 ? '#c9cff2' : '#3a4190', roof = st === 2 ? '#e8553d' : st === 1 ? '#7e88c8' : '#2b3182', line = st ? INK : '#1b2160', i;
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
    var gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#171b58'); gr.addColorStop(0.55, '#272c7c'); gr.addColorStop(1, '#3a3088');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (i = 0; i < 90; i++) { g.globalAlpha = 0.25 + r() * 0.6; T.disc(g, r() * w, r() * h, (0.6 + r() * 1.5) * R / 90, '#ffffff'); }
    g.globalAlpha = 0.06;
    for (i = 0; i < 5; i++) T.ell(g, r() * w, r() * h, R * (2 + r() * 2), R * (0.35 + r() * 0.3), '#ffffff');
    g.globalAlpha = 1;
    // 道（点線）。通った所は金色
    for (i = 0; i < L.kuni.length - 1; i++) {
      a = L.kuni[i]; b = L.kuni[i + 1];
      dx = b.x - a.x; dy = b.y - a.y; len = Math.sqrt(dx * dx + dy * dy);
      lit = model.kunis[i].state === 'done';
      for (t = R * 0.86; t < len - R * 0.86; t += R * 0.17) {
        g.globalAlpha = lit ? 1 : 0.3;
        T.disc(g, a.x + dx * t / len, a.y + dy * t / len, R * (lit ? 0.045 : 0.036), lit ? '#ffd84a' : '#ffffff');
      }
    }
    g.globalAlpha = 1;
    for (i = 0; i < L.kuni.length; i++) {
      k = L.kuni[i]; st = model.kunis[i]; cs = blobAt(k, R);
      pal = ZB.Stages.PAL[st.id].land[0];
      if (st.state === 'done') { top = model.col.hi; low = model.col.main; d = model.col.lo; }
      else if (st.state === 'open') { top = pal.g[0]; low = pal.g[2]; d = pal.g[4]; }
      else { top = mix(pal.g[0], '#2a3080', 0.74); low = mix(pal.g[2], '#252b78', 0.8); d = mix(pal.g[4], '#1f2468', 0.84); }
      T.ell(g, k.x, k.y + R * 0.64, R * 0.78, R * 0.1, 'rgba(10,12,50,0.4)');
      T.blob(g, cs, low, st.state === 'lock' ? '#141a4a' : INK, R * 0.055);
      g.save();
      T.blobPath(g, cs, 0); g.clip();
      T.disc(g, k.x - R * 0.3, k.y - R * 0.5, R * 0.75, top);
      T.ell(g, k.x, k.y + R * 0.72, R * 1.1, R * 0.3, d);
      g.restore();
      if (st.state === 'lock') { g.globalAlpha = 0.5; motif(g, st.id, k.x - R * 0.02, k.y - R * 0.3, R * 0.24, d, low); g.globalAlpha = 1; sleeper(g, k.x, k.y + R * 0.16, R * 0.5); continue; }
      if (st.state === 'done') { g.globalAlpha = 0.5; motif(g, st.id, k.x - R * 0.3, k.y - R * 0.3, R * 0.24, model.col.lo, model.col.main); g.globalAlpha = 1; flag(g, k.x + R * 0.1, k.y - R * 0.2, R * 0.5, model.col); }
      else motif(g, st.id, k.x, k.y - R * 0.32, R * 0.28, pal.near, pal.g[0]);
      for (j = 0; j < 3; j++) {
        n = k.nodes[j];
        fort(g, n.x, n.y, R * (j === 2 ? 0.25 : 0.24), j === 2 ? 1 : 0, st.stars[j] > 0 ? 2 : (st.cur === j || (j === 0 && st.state === 'open' && st.stars[0] === 0)) ? 1 : 0, model.col);
        if (st.stars[j] > 0) for (t = 0; t < 3; t++) {         // とった合戦の★（3つまで）
          T.starPath(g, n.x + (t - 1) * R * 0.15, n.y + R * 0.125, R * 0.082, R * 0.036);
          g.strokeStyle = INK; g.lineWidth = R * 0.03; g.stroke();
          g.fillStyle = t < st.stars[j] ? '#ffd84a' : '#5a5f9a'; g.fill();
        }
      }
    }
    return L;
  };

  // ------------------------------------------------------------ 主人公（止め絵）。(x, y) = 足もと、k = 倍率
  M.heroTo = function (g, x, y, k) {
    var i, nx = x + Art.heroNeck.x * k, ny = y + Art.heroNeck.y * k, hx = x + Art.heroHand.x * k, hy = y + Art.heroHand.y * k, an = -1.05, b = Art.brush;
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(nx, ny);
    for (i = 1; i < 8; i++) g.lineTo(nx + i * 8.6 * k, ny + (i * 2.4 + Math.sin(i * 1.1) * 4) * k);
    g.strokeStyle = INK; g.lineWidth = 13 * k; g.stroke();
    g.strokeStyle = Art.scarf || Art.color.scarf; g.lineWidth = 7.5 * k; g.stroke();
    Art.put(g, Art.hero, x, y, k);
    g.beginPath(); g.moveTo(x + Art.heroShoulder.x * k, y + Art.heroShoulder.y * k); g.lineTo(hx + Math.cos(an) * 40 * k, hy + Math.sin(an) * 40 * k);
    g.strokeStyle = INK; g.lineWidth = 17 * k; g.stroke();
    g.strokeStyle = Art.color.main; g.lineWidth = 10.5 * k; g.stroke();
    g.save(); g.translate(hx, hy); g.rotate(an);
    g.globalAlpha = 0.7; Art.put(g, Art.glowP, Art.brushTip * k, 0, k * 1.8); g.globalAlpha = 1;
    g.drawImage(b.c, -b.ax * k, -b.ay * k, b.w * k, b.h * k);
    g.restore();
  };

  // ------------------------------------------------------------ 本陣
  // 陣幕の前に、主人公（左）と、なかまの席（右へ6つ）。席は なかま → もうすぐ なかまの にげ武将（旗つき）の順に うまる。空いた席は ざぶとん
  // model = { seats: [{ kind: 'nakama'|'nige', flag }], slots: 席の数, col }
  M.camp = function (cv, w, h, dpr, model) {
    var g = fit(cv, w, h, dpr), col = model.col, i, x, s, n = model.slots, x0 = w * 0.4, x1 = w * 0.92, seat, top = h * 0.17, bot = h * 0.8, gy = h * 0.9;
    g.clearRect(0, 0, w, h);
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
      if (seat.kind === 'nakama') { s = h * 0.4 / 44; Art.put(g, Art.friend, x, gy - h * 0.13, s); }
      else {
        s = h * 0.4 / 64;
        if (seat.flag > 0) Art.put(g, Art.flags[seat.flag], x + h * 0.1, gy - h * 0.06, h * 0.42 / 48);
        Art.put(g, Art.nigeMob, x - h * 0.03, gy + h * 0.01, s);
      }
    }
    M.heroTo(g, w * 0.17, h * 0.95, h * 0.56 / 150);
  };

  // きがえの画面：主人公を大きく（身につけているものが見える）
  M.portrait = function (cv, w, h, dpr) {
    var g = fit(cv, w, h, dpr), k = Math.min(h * 0.66 / 150, w * 0.62 / 150), i, s;
    g.clearRect(0, 0, w, h);
    T.ell(g, w * 0.46, h * 0.9, w * 0.4, h * 0.06, 'rgba(10,12,50,0.45)');
    // 斬撃の ひとふり（尾の色が分かるように、うしろに うすく）
    s = Math.min(w, h) * 0.9 / 256;
    g.globalAlpha = 0.9; g.drawImage(Art.crescent.c, w * 0.02, h * 0.1, 256 * s, 256 * s); g.globalAlpha = 1;
    for (i = 0; i < 3; i++) Art.put(g, Art.spark, w * (0.12 + 0.1 * i), h * (0.22 + 0.2 * i), k * (1.1 - 0.2 * i));
    M.heroTo(g, w * 0.52, h * 0.9, k);
  };
})();
