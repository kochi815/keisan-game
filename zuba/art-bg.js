/*
 * ズバッと！ほしがえし — 背景（夕やけ → 夜 → 夜明け）
 * 空・山と地面・太陽・雲を、画面の大きさかステージの配色が変わったときにだけ描いておく（Art.buildBackdrop）。
 * 解像度の自動調整（内部解像度だけが変わる）では作り直さない：絵は決まった細かさ（ss）で持っておき、描くときに伸び縮みさせる。
 * 作り直しは3つの時間帯ぶんで 25ms ほどかかるので、Art.backdropSteps で1枚ずつ（1フレームに1枚）に分けられる。
 * 毎フレームは、3つの時間帯の絵を不透明度でまぜて drawImage するだけ（グラデーションを毎フレーム作らない）。
 *
 * 絵の作り（切り絵を重ねた奥行き）：遠い山 → 近い山 → 国ごとの中景（丘と木・竹やぶ・雪の峰と もみの木・海と鳥居 …）→ 門か城 →
 *   地面の帯5本（1本ごとに紙のふちの明るい線）→ 国ごとの近景（すすき・手前の竹・雪だまり …）。
 * 国1〜3（草原・竹林・雪山）は、形だけで別の場所と分かるように作り込む。4〜8 は中景の しるしを1つずつ。
 * 夜の絵には、国ごとの見ものを1つ（竹林＝ほたる・雪山＝オーロラ・海＝海ほたる・火山＝火口の あかり・城下町＝花火・雲の上＝大きな月・星の都＝光る水晶）：
 *   流星のあとの後半（合戦の半分以上）が、どの国も同じ暗い夜に見えないように。どれも作るときに1回だけ描く（毎フレームの量は同じ）。
 * 2しゅうめ から（配色に season がある。stages.js の seasonPal）は、時間の順が 夜 → 朝 → ひる に替わり（P.ti）、中景に季節の木、地面に花びら・落ち葉・雪がのる。
 * 夜明けの絵だけ、地面に花や きらめきを足す（星がかえって朝が来た、ごほうびの絵）。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art;
  var T = Art.tools;

  // 配色（夕やけ・夜・夜明けの3つの時間帯ぶん）はステージの設定（stages.js の PAL）から

  function skyStrip(stops) {
    var c = T.canvas(2, 256), g = c.getContext('2d');
    var gr = g.createLinearGradient(0, 0, 0, 256);
    stops.forEach(function (s) { gr.addColorStop(s[0], s[1]); });
    g.fillStyle = gr;
    g.fillRect(0, 0, 2, 256);
    return c;
  }
  // 2つの色をまぜる（'#rrggbb'。t = b の割合）
  function mix(a, b, t) {
    var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), o = 0, i, c;
    for (i = 16; i >= 0; i -= 8) { c = Math.round(((x >> i) & 255) * (1 - t) + ((y >> i) & 255) * t); o = (o << 8) | c; }
    return '#' + ('000000' + o.toString(16)).slice(-6);
  }
  function tri(g, x0, y0, x1, y1, x2, y2) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.closePath(); g.fill(); }

  // 切り絵の山なみ（まっすぐな辺でできた峰）
  function ridge(g, W, base, amp, step, seed, fill) {
    var r = T.rng(seed), x = -30, up = true;
    g.beginPath();
    g.moveTo(-30, base + 400);
    g.lineTo(-30, base - amp * 0.3);
    while (x < W + 40) {
      x += step * (0.55 + r() * 0.9);
      g.lineTo(x, up ? base - amp * (0.45 + 0.55 * r()) : base - amp * 0.28 * r());
      up = !up;
    }
    g.lineTo(W + 40, base + 400);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }
  // なだらかな丘（まるい線）。中景に1〜2枚重ねて、山と地面の間に奥行きを作る
  function hills(g, W, base, amp, span, seed, fill) {
    var r = T.rng(seed), x = -span * r(), w, h;
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(-40, base + 200);
    g.lineTo(-40, base);
    while (x < W + 40) {
      w = span * (0.7 + 0.7 * r()); h = amp * (0.45 + 0.55 * r());
      g.quadraticCurveTo(x + w * 0.5, base - h * 2, x + w, base);
      x += w * (0.72 + 0.2 * r());
      g.lineTo(x, base);
    }
    g.lineTo(W + 40, base + 200);
    g.closePath();
    g.fill();
  }

  // 波うった紙のふちで区切られた地面の帯。edge があれば、ふちに明るい線を1本（紙の厚み）
  function band(g, W, y, bottom, wob, seed, fill, edge, u) {
    var r = T.rng(seed), ph = r() * 6, x;
    function top() { for (x = -30; x <= W + 30; x += 24) g.lineTo(x, y + Math.sin(x * 0.011 + ph) * wob + Math.sin(x * 0.037 + ph * 2) * wob * 0.4); }
    g.beginPath();
    g.moveTo(-30, bottom + 30);
    top();
    g.lineTo(W + 30, bottom + 30);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (edge) {
      g.beginPath(); g.moveTo(-30, y); top();
      g.strokeStyle = edge; g.lineWidth = 1.5 * u; g.globalAlpha = 0.55; g.stroke(); g.globalAlpha = 1;
    }
  }

  // 敵陣の門（左の奥。ここから群れが出てくる）
  function gate(g, x, y, s, fill, flag) {
    g.fillStyle = fill;
    g.fillRect(x - 44 * s, y - 26 * s, 88 * s, 30 * s);
    [-44, 24].forEach(function (dx) {
      g.fillRect(x + dx * s, y - 52 * s, 20 * s, 56 * s);
      g.beginPath();
      g.moveTo(x + (dx - 6) * s, y - 52 * s); g.lineTo(x + (dx + 10) * s, y - 70 * s); g.lineTo(x + (dx + 26) * s, y - 52 * s);
      g.closePath(); g.fill();
    });
    g.beginPath();
    g.moveTo(x - 30 * s, y - 26 * s); g.lineTo(x, y - 46 * s); g.lineTo(x + 30 * s, y - 26 * s);
    g.closePath(); g.fill();
    g.fillRect(x - 1.5 * s, y - 62 * s, 3 * s, 18 * s);
    g.fillStyle = flag;
    g.beginPath(); g.moveTo(x + 1.5 * s, y - 62 * s); g.lineTo(x + 20 * s, y - 56 * s); g.lineTo(x + 1.5 * s, y - 50 * s); g.closePath(); g.fill();
  }

  // 城（国の3つめの合戦）：門のかわりに、三重の天守のかげ。lit = まどの あかりの色（夜明けは無し）
  function castle(g, x, y, s, fill, flag, lit) {
    var i, w, yy = y + 4 * s;
    g.fillStyle = fill;
    g.fillRect(x - 62 * s, y - 22 * s, 124 * s, 28 * s);                    // 石がき
    for (i = 0; i < 3; i++) {
      w = (46 - i * 11) * s; yy = y - (22 + i * 26) * s;
      g.fillRect(x - w, yy - 22 * s, w * 2, 22 * s);
      g.beginPath();                                                        // そり上がった屋根
      g.moveTo(x - w - 16 * s, yy - 18 * s); g.quadraticCurveTo(x - w - 4 * s, yy - 24 * s, x - w + 4 * s, yy - 34 * s);
      g.lineTo(x + w - 4 * s, yy - 34 * s); g.quadraticCurveTo(x + w + 4 * s, yy - 24 * s, x + w + 16 * s, yy - 18 * s);
      g.closePath(); g.fill();
    }
    g.fillRect(x - 1.5 * s, yy - 60 * s, 3 * s, 28 * s);
    g.fillStyle = flag;
    g.beginPath(); g.moveTo(x + 1.5 * s, yy - 60 * s); g.lineTo(x + 24 * s, yy - 53 * s); g.lineTo(x + 1.5 * s, yy - 46 * s); g.closePath(); g.fill();
    if (lit) {
      g.fillStyle = lit;
      for (i = 0; i < 3; i++) { w = (30 - i * 9) * s; yy = y - (22 + i * 26) * s; g.fillRect(x - w, yy - 14 * s, 7 * s, 8 * s); g.fillRect(x + w - 7 * s, yy - 14 * s, 7 * s, 8 * s); }
    }
  }

  // ------------------------------------------------------------ 国ごとの中景（地平線の上に立つもの）と近景（地面の上のもの）
  // 木：まるい こんもりした木（草原の丘の上）
  function roundTree(g, x, y, s, fill) {
    g.fillStyle = fill;
    g.fillRect(x - 1.6 * s, y - 14 * s, 3.2 * s, 16 * s);
    T.blobPath(g, [[x, y - 22 * s, 10 * s], [x - 8 * s, y - 16 * s, 7 * s], [x + 8 * s, y - 17 * s, 7.5 * s], [x + 2 * s, y - 30 * s, 7 * s]], 0); g.fill();
  }
  // すすき（夕ぐれの草原の近景）：しなった くきと、ふさふさの穂
  function susuki(g, x, y, s, lean, stem, plume) {
    var i, a, tx, ty, r = T.rng(Math.round(x * 7 + 3));
    for (i = 0; i < 5; i++) {
      a = lean + (i - 2) * 0.2 + (r() - 0.5) * 0.12;
      tx = x + Math.sin(a) * 78 * s * (0.75 + 0.3 * r()); ty = y - Math.cos(a) * 78 * s * (0.75 + 0.3 * r());
      g.beginPath(); g.moveTo(x + (i - 2) * 2.4 * s, y); g.quadraticCurveTo(x + (i - 2) * 2 * s, y - 44 * s, tx, ty);
      g.strokeStyle = stem; g.lineWidth = 2.2 * s; g.lineCap = 'round'; g.stroke();
      g.save(); g.translate(tx, ty); g.rotate(a + 0.5);
      g.beginPath(); g.ellipse(4 * s, -7 * s, 4.2 * s, 13 * s, 0.25, 0, 6.283); g.fillStyle = plume; g.fill();
      g.restore();
    }
  }
  // 竹：ふしのある幹と、ささの葉。big = 手前の太い竹（葉は多め）
  function bambooStalk(g, x, y, w, h, lean, fill, leaf) {
    var k, n = Math.max(3, Math.round(h / (w * 5.2))), tx = x + lean * h;
    g.fillStyle = fill;
    g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(tx - w * 0.36, y - h); g.lineTo(tx + w * 0.36, y - h); g.lineTo(x + w / 2, y); g.closePath(); g.fill();
    for (k = 1; k < n; k++) g.fillRect(x + lean * h * k / n - w * 0.66, y - h * k / n - w * 0.12, w * 1.32, w * 0.24);
    g.fillStyle = leaf || fill;
    for (k = 0; k < 4; k++) {
      var ly = y - h * (0.97 - k * 0.11), lx = x + lean * h * (0.97 - k * 0.11), d = k % 2 ? -1 : 1, L = w * (4.6 - k * 0.5);
      g.beginPath(); g.moveTo(lx, ly); g.quadraticCurveTo(lx + d * L * 0.5, ly - L * 0.42, lx + d * L, ly + L * 0.1); g.quadraticCurveTo(lx + d * L * 0.45, ly + L * 0.02, lx, ly); g.fill();
      g.beginPath(); g.moveTo(lx, ly); g.quadraticCurveTo(lx + d * L * 0.3, ly - L * 0.75, lx + d * L * 0.72, ly - L * 0.62); g.quadraticCurveTo(lx + d * L * 0.3, ly - L * 0.4, lx, ly); g.fill();
    }
  }
  function bambooGrove(g, W, hz, u, fill, leaf) {
    var r = T.rng(41), x = 10 * u;
    while (x < W) {
      bambooStalk(g, x, hz + 3, (4 + r() * 4) * u, (58 + r() * 66) * u, (r() - 0.5) * 0.12, fill, leaf);
      x += (20 + r() * 46) * u;
    }
  }
  // もみの木（雪山の中景）：三角を3段。snow があれば、段の上に雪
  function pine(g, x, y, s, fill, snow) {
    var i, w, yy;
    g.fillStyle = fill;
    g.fillRect(x - 1.8 * s, y - 8 * s, 3.6 * s, 10 * s);
    for (i = 0; i < 3; i++) { w = (13 - i * 3) * s; yy = y - (6 + i * 11) * s; tri(g, x - w, yy, x, yy - 17 * s, x + w, yy); }
    if (snow) {
      g.fillStyle = snow;
      for (i = 0; i < 3; i++) { w = (13 - i * 3) * s; yy = y - (6 + i * 11) * s; g.beginPath(); g.moveTo(x, yy - 17 * s); g.lineTo(x - w * 0.52, yy - 8 * s); g.lineTo(x - w * 0.2, yy - 10.5 * s); g.lineTo(x + w * 0.08, yy - 7.5 * s); g.lineTo(x + w * 0.5, yy - 8.5 * s); g.closePath(); g.fill(); }
    }
  }
  // 大きな雪の峰（富士のような形）。頂の雪は ぎざぎざに切る
  function snowPeak(g, x, hz, w, h, fill, snow) {
    g.fillStyle = fill;
    g.beginPath(); g.moveTo(x - w, hz + 4); g.quadraticCurveTo(x - w * 0.42, hz - h * 0.42, x - w * 0.13, hz - h); g.lineTo(x + w * 0.13, hz - h); g.quadraticCurveTo(x + w * 0.42, hz - h * 0.42, x + w, hz + 4); g.closePath(); g.fill();
    g.fillStyle = snow;
    g.beginPath(); g.moveTo(x - w * 0.13, hz - h); g.lineTo(x + w * 0.13, hz - h);
    g.lineTo(x + w * 0.33, hz - h * 0.56); g.lineTo(x + w * 0.2, hz - h * 0.66); g.lineTo(x + w * 0.1, hz - h * 0.5); g.lineTo(x - w * 0.02, hz - h * 0.68);
    g.lineTo(x - w * 0.14, hz - h * 0.5); g.lineTo(x - w * 0.23, hz - h * 0.64); g.lineTo(x - w * 0.33, hz - h * 0.56); g.closePath(); g.fill();
  }
  // 鳥居（海の中景）
  function torii(g, x, y, s, fill) {
    g.fillStyle = fill;
    g.fillRect(x - 20 * s, y - 44 * s, 5 * s, 46 * s); g.fillRect(x + 15 * s, y - 44 * s, 5 * s, 46 * s);
    g.fillRect(x - 24 * s, y - 36 * s, 48 * s, 4 * s);
    g.beginPath(); g.moveTo(x - 32 * s, y - 52 * s); g.quadraticCurveTo(x, y - 46 * s, x + 32 * s, y - 52 * s); g.lineTo(x + 29 * s, y - 44 * s); g.quadraticCurveTo(x, y - 40 * s, x - 29 * s, y - 44 * s); g.closePath(); g.fill();
  }
  // 火山：遠くに、口のあいた大きな山と ふき上がる火。hot = 火の色
  function volcano(g, W, hz, u, fill, hot) {
    var x = W * 0.62, w = 190 * u, h = 150 * u;
    g.fillStyle = fill;
    g.beginPath(); g.moveTo(x - w, hz + 4); g.lineTo(x - w * 0.22, hz - h); g.lineTo(x - w * 0.06, hz - h * 0.9); g.lineTo(x + w * 0.1, hz - h); g.lineTo(x + w * 0.24, hz - h * 0.94); g.lineTo(x + w, hz + 4); g.closePath(); g.fill();
    g.fillStyle = hot;
    g.beginPath(); g.moveTo(x - w * 0.2, hz - h); g.lineTo(x - w * 0.06, hz - h * 0.9); g.lineTo(x + w * 0.1, hz - h); g.lineTo(x + w * 0.04, hz - h * 0.8); g.lineTo(x - w * 0.12, hz - h * 0.82); g.closePath(); g.fill();
    // 山はだを下る 火のすじ
    g.strokeStyle = hot; g.lineWidth = 3.2 * u; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x - w * 0.08, hz - h * 0.82); g.lineTo(x - w * 0.16, hz - h * 0.6); g.lineTo(x - w * 0.1, hz - h * 0.44); g.lineTo(x - w * 0.24, hz - h * 0.22);
    g.moveTo(x + w * 0.03, hz - h * 0.8); g.lineTo(x + w * 0.12, hz - h * 0.56); g.lineTo(x + w * 0.08, hz - h * 0.4); g.stroke();
  }
  // 城下町：地平線に屋根のならび。lit = まどの あかり
  function town(g, W, hz, u, fill, lit) {
    var r = T.rng(17), x = 150 * u, w, h, rh;
    while (x < W) {
      w = (34 + r() * 30) * u; h = (22 + r() * 26) * u; rh = (14 + r() * 8) * u;
      g.fillStyle = fill;
      g.fillRect(x, hz - h, w, h + 4);
      g.beginPath(); g.moveTo(x - 9 * u, hz - h); g.lineTo(x + w * 0.5, hz - h - rh); g.lineTo(x + w + 9 * u, hz - h); g.closePath(); g.fill();
      if (lit) { g.fillStyle = lit; g.fillRect(x + w * 0.2, hz - h * 0.62, 6 * u, 7 * u); if (w > 46 * u) g.fillRect(x + w * 0.62, hz - h * 0.62, 6 * u, 7 * u); }
      x += w + (8 + r() * 46) * u;
    }
  }
  // 星の都：水晶の塔。hi = 明るい面
  function crystal(g, W, hz, u, fill, hi) {
    var r = T.rng(29), x = 130 * u, w, h;
    while (x < W) {
      w = (10 + r() * 14) * u; h = (60 + r() * 110) * u;
      g.fillStyle = fill;
      g.beginPath(); g.moveTo(x - w, hz + 4); g.lineTo(x - w * 0.7, hz - h * 0.8); g.lineTo(x, hz - h); g.lineTo(x + w * 0.7, hz - h * 0.8); g.lineTo(x + w, hz + 4); g.closePath(); g.fill();
      g.fillStyle = hi;
      g.beginPath(); g.moveTo(x - w * 0.7, hz - h * 0.8); g.lineTo(x, hz - h); g.lineTo(x - w * 0.1, hz + 4); g.lineTo(x - w, hz + 4); g.closePath(); g.fill();
      x += (40 + r() * 80) * u;
    }
  }
  // 小さな花（夜明けの草原）
  function flower(g, x, y, s, col) {
    var i;
    g.fillStyle = col;
    for (i = 0; i < 5; i++) T.disc(g, x + Math.cos(i * 1.2566 - 1.57) * 2.6 * s, y + Math.sin(i * 1.2566 - 1.57) * 2.6 * s, 2.1 * s, col);
    T.disc(g, x, y, 1.6 * s, '#ffd84a');
  }
  // 草むら
  function tuft(g, x, y, s) {
    g.beginPath();
    g.moveTo(x - s, y); g.lineTo(x - s * 0.5, y - s * 1.3); g.lineTo(x - s * 0.1, y);
    g.lineTo(x + s * 0.2, y - s * 1.8); g.lineTo(x + s * 0.5, y); g.lineTo(x + s * 0.9, y - s * 1.1); g.lineTo(x + s * 1.2, y);
    g.closePath(); g.fill();
  }

  // ti = 時間帯（0 夕やけ / 1 夜 / 2 夜明け）、kind = 国の しるし（配色の名前）
  // かがり火（草原の城）：三本足の台と ほのお。ti 2（夜明け）は消えている
  function kagari(g, x, y, s, ink, on) {
    g.strokeStyle = ink; g.lineWidth = 4 * s; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - 15 * s, y); g.lineTo(x + 5 * s, y - 44 * s); g.moveTo(x + 15 * s, y); g.lineTo(x - 5 * s, y - 44 * s); g.moveTo(x, y + 3 * s); g.lineTo(x, y - 44 * s); g.stroke();
    if (on) {
      g.globalAlpha = 0.24; T.disc(g, x, y - 66 * s, 58 * s, '#ffb03a'); g.globalAlpha = 0.3; T.disc(g, x, y - 64 * s, 36 * s, '#ffd86a'); g.globalAlpha = 1;
      g.beginPath(); g.moveTo(x - 17 * s, y - 50 * s); g.bezierCurveTo(x - 24 * s, y - 74 * s, x - 6 * s, y - 80 * s, x - 6 * s, y - 100 * s); g.bezierCurveTo(x + 8 * s, y - 88 * s, x + 6 * s, y - 80 * s, x + 10 * s, y - 78 * s); g.bezierCurveTo(x + 24 * s, y - 66 * s, x + 18 * s, y - 56 * s, x + 16 * s, y - 50 * s); g.closePath(); g.fillStyle = '#ff6a2c'; g.fill();
      g.beginPath(); g.moveTo(x - 9 * s, y - 50 * s); g.bezierCurveTo(x - 12 * s, y - 64 * s, x, y - 68 * s, x - 1 * s, y - 80 * s); g.bezierCurveTo(x + 10 * s, y - 68 * s, x + 10 * s, y - 58 * s, x + 8 * s, y - 50 * s); g.closePath(); g.fillStyle = '#ffe07a'; g.fill();
    }
    g.fillStyle = ink; g.beginPath(); g.moveTo(x - 20 * s, y - 54 * s); g.lineTo(x + 20 * s, y - 54 * s); g.lineTo(x + 13 * s, y - 38 * s); g.lineTo(x - 13 * s, y - 38 * s); g.closePath(); g.fill();
  }

  // ぼんやりした光（作るときだけ使う）
  function halo(g, x, y, r, rgb, a) {
    var gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 国ごとの、夜の見もの（山なみの うしろ）
  function nightBack(g, W, hz, u, kind) {
    var r = T.rng(71), i, j, x, y, a, gr;
    if (kind === 'yuki') {                         // オーロラ：ゆれる光の幕を3枚
      [['120,255,190', 0.6, 108, 0.5], ['140,200,255', 0.5, 92, 1.4], ['220,150,255', 0.42, 76, 2.6]].forEach(function (q, k) {
        for (x = -10; x < W + 10; x += 5 * u) {
          y = hz - (q[2] + 14 * Math.sin(x / u * 0.012 + q[3]) + 8 * Math.sin(x / u * 0.031 + q[3] * 2)) * u;
          gr = g.createLinearGradient(0, y, 0, y + 74 * u);
          a = q[1] * (0.55 + 0.45 * Math.sin(x / u * 0.05 + k * 2 + q[3]));
          gr.addColorStop(0, 'rgba(' + q[0] + ',0)'); gr.addColorStop(0.25, 'rgba(' + q[0] + ',' + a.toFixed(3) + ')'); gr.addColorStop(1, 'rgba(' + q[0] + ',0)');
          g.fillStyle = gr; g.fillRect(x, y, 5 * u + 0.6, 74 * u);
        }
      });
    } else if (kind === 'machi') {                 // 花火
      [[0.36, 112, 46, '#ffd86a', '#ff8a5a'], [0.64, 96, 36, '#ff9ac8', '#ffe45c'], [0.88, 118, 30, '#8fe0ff', '#ffffff']].forEach(function (q) {
        x = W * q[0]; y = hz - q[1] * u;
        halo(g, x, y, q[2] * 1.5 * u, '255,220,150', 0.3);
        for (j = 0; j < 3; j++) for (i = 0; i < 16; i++) {
          a = i * Math.PI / 8 + j * 0.2;
          T.line(g, x + Math.cos(a) * q[2] * (0.28 + 0.24 * j) * u, y + Math.sin(a) * q[2] * (0.28 + 0.24 * j) * u, x + Math.cos(a) * q[2] * (0.42 + 0.27 * j) * u, y + Math.sin(a) * q[2] * (0.42 + 0.27 * j) * u, j % 2 ? q[4] : q[3], 2.4 * u);
        }
        T.disc(g, x, y, 3 * u, '#ffffff');
      });
    } else if (kind === 'kumo') {                  // 雲のむこうの 大きな月
      halo(g, W * 0.68, hz - 26 * u, 72 * u, '255,250,210', 0.45); T.disc(g, W * 0.68, hz - 18 * u, 46 * u, '#fff8dc');
      T.disc(g, W * 0.68 - 14 * u, hz - 30 * u, 8 * u, '#ece2b4'); T.disc(g, W * 0.68 + 16 * u, hz - 38 * u, 5 * u, '#ece2b4');
    } else if (kind === 'kazan') {                 // 火口の あかり
      halo(g, W * 0.61, hz - 136 * u, 54 * u, '255,140,60', 0.95);
      for (i = 0; i < 26; i++) { x = W * 0.61 + (r() - 0.5) * 110 * u; y = hz - (120 + r() * 34) * u; T.disc(g, x, y, (1.2 + r() * 2.2) * u, r() < 0.5 ? '#ffd06a' : '#ff8a3a'); }
    } else if (kind === 'hoshi') {                 // 光る水晶
      for (i = 0; i < 6; i++) halo(g, W * (0.2 + 0.15 * i), hz - (50 + 50 * r()) * u, (44 + 28 * r()) * u, i % 2 ? '200,150,255' : '130,190,255', 0.5);
    }
  }
  // 夜の見もの（地面の上）：竹林の ほたる・海ほたる
  function nightFront(g, W, hz, G, u, kind) {
    var r = T.rng(83), i, x, y, z;
    if (kind === 'take') for (i = 0; i < 34; i++) { x = r() * W; y = hz + G * (0.5 * r() - 0.14); halo(g, x, y, 11 * u, '210,255,110', 0.75); T.disc(g, x, y, 1.9 * u, '#f6ffc0'); }
    else if (kind === 'umi') {
      for (i = 0; i < 60; i++) { z = r(); x = r() * W; y = hz + G * (0.04 + 0.9 * z); g.globalAlpha = 0.35 + 0.5 * r(); T.rrect(g, x, y, (14 + 46 * z) * u, (1.8 + 2.4 * z) * u, 2 * u); g.fillStyle = i % 3 ? '#4fe0ff' : '#a8fff0'; g.fill(); }
      g.globalAlpha = 1;
      for (i = 0; i < 40; i++) { z = r(); x = r() * W; y = hz + G * (0.05 + 0.9 * z); halo(g, x, y, (6 + 9 * z) * u, '110,240,255', 0.7); }
    }
  }
  // 季節の木（2しゅうめ から。中景の丘の上）と、地面に落ちたもの
  function seasonTrees(g, W, hz, u, p, P, mood) {
    var r = T.rng(47), i, x;
    for (i = 0; i < 9; i++) {
      x = W * (0.2 + 0.1 * i + (r() - 0.5) * 0.05);
      if (P.snow) pine(g, x, hz + 3, (1.05 + r() * 0.5) * u, i % 2 ? p.tree : p.tree2, mood === 1 ? '#c4d8f6' : '#ffffff');
      else roundTree(g, x, hz + (3 - r() * 4) * u, (1.0 + r() * 0.42) * u, i % 2 ? p.tree : p.tree2);
    }
  }
  function seasonGround(g, W, hz, G, u, p, P, mood) {
    var r = T.rng(59), i, x, y, z, s;
    for (i = 0; i < 70; i++) {
      z = r(); x = r() * W; y = hz + G * (0.05 + 0.92 * z); s = (0.6 + z) * 3.4 * u;
      if (P.season === 'fuyu') { if (i % 2) { g.globalAlpha = 0.8; T.ell(g, x, y, s * 3, s * 0.8, mood === 1 ? '#9fb4e6' : '#ffffff'); g.globalAlpha = 1; } }
      else if (P.season === 'natsu') { if (mood === 1) { if (i < 26) { halo(g, x, y, s * 4, '210,255,110', 0.6); T.disc(g, x, y, s * 0.5, '#f6ffc0'); } } else if (i < 30) flower(g, x, y, s * 0.42, ['#ffffff', '#8fc8ff', '#ffd84a'][i % 3]); }
      else { g.globalAlpha = mood === 1 ? 0.6 : 0.9; T.ell(g, x, y, s, s * 0.5, i % 3 ? p.tree : p.tree2); g.globalAlpha = 1; }
    }
  }

  function landLayer(W, landH, top, u, dpr, p, kind, shiro, ti, P) {
    var c = T.canvas(W * dpr, landH * dpr), g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.lineJoin = 'round';
    var hz = top;                // このレイヤーの中での地平線の y
    var G = landH - hz, i, r, x, y, z, s;
    var midC = mix(p.near, p.g[0], 0.45), lit = ti === 2 ? null : ti === 1 ? '#ffd98a' : '#ffe9a8';
    // ---- 遠景・中景
    if (ti === 1 && !P.season) nightBack(g, W, hz, u, kind);
    ridge(g, W, hz + 2, 62 * u, 84 * u, 11, p.far);
    if (kind === 'yuki') {       // 雪山：大きな峰と、遠い峰の雪
      g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,255,255,0.72)'; g.fillRect(-10, 0, W + 20, hz - 30 * u); g.restore();
      snowPeak(g, W * 0.58, hz + 2, 230 * u, 118 * u, p.far, ti === 1 ? '#c9d2f6' : '#ffffff');
    }
    ridge(g, W, hz + 2, 34 * u, 60 * u, 23, p.near);
    if (kind === 'take') {
      bambooGrove(g, W, hz, u, p.near, p.near);
      hills(g, W, hz + 3, 9 * u, 150 * u, 3, midC);
    } else if (kind === 'yuki') {
      hills(g, W, hz + 3, 13 * u, 170 * u, 5, mix(p.near, p.g[0], 0.6));
      r = T.rng(19);
      for (x = 26 * u; x < W; x += (34 + r() * 62) * u) pine(g, x, hz + 2, (0.8 + r() * 0.55) * u, p.near, ti === 1 ? '#b9c4ee' : '#ffffff');
    } else if (kind === 'kazan') {
      volcano(g, W, hz + 2, u, p.near, ti === 2 ? 'rgba(255,190,120,0.6)' : 'rgba(255,150,70,0.9)');
    } else if (kind === 'machi') {
      town(g, W, hz + 2, u, p.near, lit);
    } else if (kind === 'hoshi') {
      crystal(g, W, hz + 2, u, p.near, mix(p.near, p.g[0], 0.5));
    } else if (kind === 'umi') {
      torii(g, W * 0.3, hz + 3, 1.15 * u, p.gate);
      g.fillStyle = p.near;
      T.blobPath(g, [[W * 0.72, hz + 4, 22 * u], [W * 0.76, hz + 4, 13 * u], [W * 0.69, hz + 6, 12 * u]], 0); g.fill();
    } else if (kind === 'kumo') {
      r = T.rng(13); g.fillStyle = midC;
      for (x = -10; x < W; x += (30 + r() * 30) * u) T.disc(g, x, hz + 6 * u, (14 + r() * 16) * u, midC);
    } else {                     // 草原：なだらかな丘が2枚と、丘の上の木
      hills(g, W, hz + 3, 20 * u, 210 * u, 7, mix(p.near, p.g[0], 0.3));
      hills(g, W, hz + 3, 10 * u, 130 * u, 2, midC);
      r = T.rng(8);
      for (i = 0; i < 6; i++) roundTree(g, W * (0.24 + 0.135 * i + r() * 0.05), hz + (1 - r() * 5) * u, (0.62 + r() * 0.35) * u, p.near);
    }
    if (P.season) seasonTrees(g, W, hz, u, p, P, ti);
    if (shiro) castle(g, W * 0.105, hz + 3 * u, u * 0.82, p.gate, '#e8553d', lit);
    else gate(g, W * 0.085, hz + 3 * u, u * 0.82, p.gate, '#e8553d');
    // ---- 地面：帯5本。1本ごとに、紙のふちの明るい線
    var f = [0, 0.1, 0.27, 0.5, 0.76];
    for (i = 0; i < 5; i++) band(g, W, hz + G * f[i], landH, i ? 3.5 * u : 1.2 * u, 31 + i * 7, p.g[i], i ? p.edge : null, u);
    g.strokeStyle = p.edge; g.lineWidth = 2 * u;
    g.beginPath(); g.moveTo(-10, hz + 0.5); g.lineTo(W + 10, hz + 0.5); g.stroke();
    // 太陽の下の 光の たまり（地平線のすぐ下が明るい）
    if (ti !== 1) {
      g.save(); g.beginPath(); g.rect(-10, hz, W + 20, G); g.clip();
      g.globalAlpha = ti === 2 ? 0.5 : 0.3; T.ell(g, W * (ti === 2 ? 0.5 : 0.34), hz, W * 0.3, G * 0.085, '#fff3c0');
      g.restore();
    }
    // 海：波の きらめき
    if (kind === 'umi') {
      r = T.rng(61); g.fillStyle = p.edge;
      for (i = 0; i < 46; i++) { z = r(); y = hz + G * (0.03 + 0.5 * z * z); g.globalAlpha = 0.3 + 0.5 * r(); T.rrect(g, r() * W, y, (10 + 30 * z) * u, (1.6 + 1.8 * z) * u, 2 * u); g.fill(); }
      g.globalAlpha = 1;
    }
    if (P.season) seasonGround(g, W, hz, G, u, p, P, ti); else if (ti === 1) nightFront(g, W, hz, G, u, kind);
    // ---- 草むら（手前ほど大きい）。雪山は雪の こぶ、雲の上は小さな雲
    r = T.rng(5);
    g.fillStyle = p.tuft;
    for (i = 0; i < 26; i++) {
      z = 0.08 + r() * 0.9; x = r() * W; y = hz + G * z; s = (0.5 + z) * 7 * u;
      if (kind === 'yuki' || kind === 'kumo' || P.snow) { g.globalAlpha = 0.55; T.blobPath(g, [[x, y, s * 1.3], [x - s * 1.4, y + s * 0.3, s * 0.9], [x + s * 1.5, y + s * 0.3, s]], 0); g.save(); g.clip(); g.fillRect(x - s * 3, y - s * 2, s * 6, s * 2.2); g.restore(); g.globalAlpha = 1; } else tuft(g, x, y, s);
    }
    // ---- 国ごとの近景
    if (kind === 'take') {       // 手前に太い竹（画面の両はしと、うしろのほう）
      r = T.rng(77);
      [0.015, 0.2, 0.39, 0.6, 0.79, 0.965].forEach(function (fx, k) {
        var zz = k === 0 || k === 5 ? 0.3 : 0.02 + r() * 0.05;
        bambooStalk(g, W * fx + (r() - 0.5) * 30 * u, hz + G * zz, (k === 0 || k === 5 ? 13 : 8) * u, top + G * zz - 6 * u, (r() - 0.5) * 0.08, mix(p.near, p.gate, 0.5), p.tuft);
      });
    } else if (kind === 'yuki') { // 雪の きらめき
      r = T.rng(91); g.fillStyle = '#ffffff';
      for (i = 0; i < 34; i++) { x = r() * W; y = hz + G * (0.06 + 0.9 * r()); s = (1.2 + 2 * r()) * u; g.globalAlpha = ti === 1 ? 0.5 : 0.9; g.beginPath(); g.moveTo(x, y - s * 1.6); g.lineTo(x + s * 0.5, y); g.lineTo(x, y + s * 1.6); g.lineTo(x - s * 0.5, y); g.closePath(); g.fill(); }
      g.globalAlpha = 1;
    } else if (kind === 'kusa') { // すすき（画面の下の両はし。群れと主人公の じゃまをしない所）
      var stem = mix(p.tuft, p.g[4], 0.3), plume = ti === 1 ? '#8f98dc' : ti === 2 ? '#fff6d8' : '#ffe2b0';
      susuki(g, W * 0.045, landH + 6 * u, 1.35 * u, 0.3, stem, plume);
      susuki(g, W * 0.15, landH + 14 * u, 1.0 * u, 0.18, stem, plume);
      susuki(g, W * 0.965, landH + 4 * u, 1.3 * u, -0.34, stem, plume);
      susuki(g, W * 0.87, landH + 16 * u, 0.95 * u, -0.16, stem, plume);
    }
    if (P && P.torch) [[0.24, 0.035, 0.62], [0.47, 0.02, 0.56], [0.7, 0.02, 0.56], [0.9, 0.05, 0.66]].forEach(function (q) { kagari(g, W * q[0], hz + G * q[1] + 4 * u, q[2] * u, p.gate, ti !== 2); });
    // ---- 夜明けの ごほうび：花が咲く（草原・竹林・城下町）
    if (ti === 2 && (kind === 'kusa' || kind === 'take' || kind === 'machi')) {
      r = T.rng(123);
      for (i = 0; i < 38; i++) { z = 0.07 + r() * 0.9; flower(g, r() * W, hz + G * z, (0.7 + z * 0.9) * u, ['#ffffff', '#ffd0dc', '#fff3a0'][i % 3]); }
    }
    return c;
  }

  function sunSprite(R, core, halo) {
    return T.sprite(R * 2, R * 2, R, R, function (g) {
      g.globalAlpha = 0.16; T.disc(g, R, R, R, halo);
      g.globalAlpha = 0.3; T.disc(g, R, R, R * 0.8, halo);
      g.globalAlpha = 1; T.disc(g, R, R, R * 0.6, core);
    }, 1);
  }

  // 月（二のとりで）：うすい光の輪と、うさぎの もようの代わりの クレーター
  function moonSprite(R, core) {
    return T.sprite(R * 2, R * 2, R, R, function (g) {
      g.globalAlpha = 0.12; T.disc(g, R, R, R, core);
      g.globalAlpha = 0.2; T.disc(g, R, R, R * 0.74, core);
      g.globalAlpha = 1; T.disc(g, R, R, R * 0.52, core);
      g.globalAlpha = 0.5;
      T.disc(g, R - 26, R - 18, 17, '#e4dcae'); T.disc(g, R + 26, R + 16, 22, '#e4dcae'); T.disc(g, R - 12, R + 40, 11, '#e4dcae'); T.disc(g, R + 24, R - 40, 9, '#e4dcae');
      g.globalAlpha = 1;
    }, 1);
  }

  // 横に長い切り絵の雲（下はまっすぐ）。下半分に、かげの色を1段
  function cloudSprite(seed, col, lo) {
    return T.sprite(260, 60, 130, 50, function (g) {
      var r = T.rng(seed), cs = [], x = 30;
      while (x < 232) { var rad = 12 + r() * 16; cs.push([x, 50 - rad * 0.5, rad]); x += rad * (0.9 + r() * 0.5); }
      g.save();
      g.beginPath(); g.rect(0, 0, 260, 50); g.clip();
      T.blobPath(g, cs, 0); g.fillStyle = col; g.fill();
      g.restore();
      g.fillStyle = col;
      T.rrect(g, 16, 42, 228, 10, 5); g.fill();
      if (lo) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = lo; g.globalAlpha = 0.5; g.fillRect(0, 41, 260, 20); }
    }, 1);
  }

  var MOUNT = { take: 150, yuki: 134, kazan: 190, hoshi: 176, machi: 158, kumo: 100 };

  // 作る手順を、1枚ずつの関数の並びで返す（全部呼ぶと done(bg) が呼ばれる。省くと Art.bg が新しくなる）。
  // ss = 絵の細かさ（1〜2）、pal = 背景の鍵（配色の名前。うしろに '#c' が付くと城）
  Art.backdropSteps = function (W, H, hz, u, ss, pal, done) {
    var P = ZB.Stages.palOf(pal), shiro = /#c$/.test(String(pal));      // pal = 背景の鍵（'kusa' / 'kusa#c'＝城）
    var kind = String(pal || 'kusa').replace('#c', '');
    if (!ZB.Stages.PAL[kind]) kind = 'kusa';
    if (P.kind) kind = P.kind;                     // 同じ国の、時間帯ちがいの配色（草原の月夜・まっかな夕やけ）
    ss = Math.min(Math.max(ss || 1, 1), 2);
    // 地平線より上に出る絵の高さ（国ごと。高い絵のある国だけ大きく取る：竹・雪の峰・火山・水晶の塔。絵が大きいほど、空の色が変わるときの重ね描きが重い）
    var mount = Math.ceil(Math.max(MOUNT[kind] || 76, shiro ? 116 : 0) * u);      // 城（天守と旗）は 110u ほどの高さ
    var landH = Math.ceil(H - hz + mount);
    var bg = { W: W, H: H, hz: hz, ss: ss, pal: pal, landY: hz - mount, landH: landH, sky: null, land: [], sun: null, sunDawn: null, clouds: null };
    var steps = [function () {
      bg.sky = P.sky.map(skyStrip);
      bg.sun = P.moon ? moonSprite(170, P.sun) : sunSprite(170, P.sun || '#fff1b8', '#fff6d2');
      bg.moon = !!P.moon;
      bg.season = P.season || '';
      bg.sunDawn = sunSprite(170, '#ffffff', '#fff8d8');
      bg.clouds = P.cloud.map(function (cols) { return [cloudSprite(3, cols[0], cols[1]), cloudSprite(9, cols[1], null)]; });
    }];
    P.land.forEach(function (lp, i) { steps.push(function () { bg.land[i] = landLayer(W, landH, mount, u, ss, lp, kind, shiro, P.ti ? P.ti[i] : i, P); }); });
    steps.push(function () { if (done) done(bg); else Art.bg = bg; });
    return steps;
  };
  Art.buildBackdrop = function (W, H, hz, u, ss, pal) {
    Art.backdropSteps(W, H, hz, u, ss, pal).forEach(function (f) { f(); });
    return Art.bg;
  };
})();
