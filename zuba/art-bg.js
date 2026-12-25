/*
 * ズバッと！ほしがえし — 背景（夕やけ → 夜 → 夜明け）
 * 空・山と地面・太陽・雲を、画面の大きさが決まったときに1回だけ描いておく（Art.buildBackdrop）。
 * 毎フレームは、3つの時間帯の絵を不透明度でまぜて drawImage するだけ（グラデーションを毎フレーム作らない）。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art;
  var T = Art.tools;

  // 0 = 夕やけ、1 = 夜、2 = 夜明け
  var SKY = [
    [[0, '#33276f'], [0.32, '#7c3a86'], [0.6, '#dd5a56'], [0.84, '#ff9a4f'], [1, '#ffd27a']],
    [[0, '#060a2a'], [0.5, '#121a54'], [0.85, '#2a3384'], [1, '#474c9e']],
    [[0, '#3a6cc0'], [0.45, '#8db0e8'], [0.76, '#ffd6a0'], [1, '#fff0b8']],
  ];
  var LAND = [
    { far: '#8a4283', near: '#5e2f70', gate: '#3a2356', g: ['#ee8a5c', '#dd6f54', '#c65a52', '#aa4a53', '#8f3d54'], tuft: '#7a3350', edge: 'rgba(255,225,170,0.5)' },
    { far: '#1e2768', near: '#171e56', gate: '#0f1440', g: ['#4048a2', '#383f94', '#303684', '#292e74', '#222766'], tuft: '#1a1e54', edge: 'rgba(150,165,255,0.35)' },
    { far: '#9cb3e6', near: '#7a94d2', gate: '#6a7dbe', g: ['#f6d07a', '#eebc64', '#e2a658', '#d39250', '#c07e4a'], tuft: '#a86a40', edge: 'rgba(255,255,255,0.6)' },
  ];
  var CLOUD = [['#ffc2a0', '#ff9f8c'], ['#2a3484', '#222a70']];

  function skyStrip(stops) {
    var c = T.canvas(2, 256), g = c.getContext('2d');
    var gr = g.createLinearGradient(0, 0, 0, 256);
    stops.forEach(function (s) { gr.addColorStop(s[0], s[1]); });
    g.fillStyle = gr;
    g.fillRect(0, 0, 2, 256);
    return c;
  }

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

  // 波うった紙のふちで区切られた地面の帯
  function band(g, W, y, bottom, wob, seed, fill) {
    var r = T.rng(seed), ph = r() * 6, x;
    g.beginPath();
    g.moveTo(-30, bottom + 30);
    for (x = -30; x <= W + 30; x += 24) g.lineTo(x, y + Math.sin(x * 0.011 + ph) * wob + Math.sin(x * 0.037 + ph * 2) * wob * 0.4);
    g.lineTo(W + 30, bottom + 30);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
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

  function landLayer(W, landH, top, u, dpr, p) {
    var c = T.canvas(W * dpr, landH * dpr), g = c.getContext('2d');
    g.scale(dpr, dpr);
    var hz = top;                // このレイヤーの中での地平線の y
    var G = landH - hz, i;
    ridge(g, W, hz + 2, 62 * u, 84 * u, 11, p.far);
    ridge(g, W, hz + 2, 34 * u, 60 * u, 23, p.near);
    gate(g, W * 0.085, hz + 3 * u, u * 0.82, p.gate, '#e8553d');
    var f = [0, 0.1, 0.27, 0.5, 0.76];
    for (i = 0; i < 5; i++) band(g, W, hz + G * f[i], landH, i ? 3.5 * u : 1.2 * u, 31 + i * 7, p.g[i]);
    // 地平線の紙のふち
    g.strokeStyle = p.edge; g.lineWidth = 2 * u;
    g.beginPath(); g.moveTo(-10, hz + 0.5); g.lineTo(W + 10, hz + 0.5); g.stroke();
    // 草（手前ほど大きい）
    var r = T.rng(5);
    g.fillStyle = p.tuft;
    for (i = 0; i < 26; i++) {
      var z = 0.08 + r() * 0.9, x = r() * W, y = hz + G * z, s = (0.5 + z) * 7 * u;
      g.beginPath();
      g.moveTo(x - s, y); g.lineTo(x - s * 0.5, y - s * 1.3); g.lineTo(x - s * 0.1, y);
      g.lineTo(x + s * 0.2, y - s * 1.8); g.lineTo(x + s * 0.5, y); g.lineTo(x + s * 0.9, y - s * 1.1); g.lineTo(x + s * 1.2, y);
      g.closePath(); g.fill();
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

  // 横に長い切り絵の雲（下はまっすぐ）
  function cloudSprite(seed, col) {
    return T.sprite(260, 60, 130, 50, function (g) {
      var r = T.rng(seed), cs = [], x = 30;
      while (x < 232) { var rad = 12 + r() * 16; cs.push([x, 50 - rad * 0.5, rad]); x += rad * (0.9 + r() * 0.5); }
      g.save();
      g.beginPath(); g.rect(0, 0, 260, 50); g.clip();
      T.blobPath(g, cs, 0); g.fillStyle = col; g.fill();
      g.restore();
      g.fillStyle = col;
      T.rrect(g, 16, 42, 228, 10, 5); g.fill();
    }, 1);
  }

  Art.buildBackdrop = function (W, H, hz, u, dpr) {
    dpr = Math.min(dpr || 1, 2);
    var mount = Math.ceil(72 * u);               // 地平線より上に出る山の高さ
    var landH = Math.ceil(H - hz + mount);
    Art.bg = {
      W: W, H: H, hz: hz, landY: hz - mount, landH: landH,
      sky: SKY.map(skyStrip),
      land: LAND.map(function (p) { return landLayer(W, landH, mount, u, dpr, p); }),
      sun: sunSprite(170, '#fff1b8', '#fff6d2'),
      sunDawn: sunSprite(170, '#ffffff', '#fff8d8'),
      clouds: CLOUD.map(function (cols) { return [cloudSprite(3, cols[0]), cloudSprite(9, cols[1])]; }),
    };
    return Art.bg;
  };
})();
