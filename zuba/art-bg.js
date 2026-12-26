/*
 * ズバッと！ほしがえし — 背景（夕やけ → 夜 → 夜明け）
 * 空・山と地面・太陽・雲を、画面の大きさかステージの配色が変わったときにだけ描いておく（Art.buildBackdrop）。
 * 解像度の自動調整（内部解像度だけが変わる）では作り直さない：絵は決まった細かさ（ss）で持っておき、描くときに伸び縮みさせる。
 * 作り直しは3つの時間帯ぶんで 20ms ほどかかるので、Art.backdropSteps で1枚ずつ（1フレームに1枚）に分けられる。
 * 毎フレームは、3つの時間帯の絵を不透明度でまぜて drawImage するだけ（グラデーションを毎フレーム作らない）。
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

  // 城（国の3つめの合戦）：門のかわりに、三重の天守のかげ
  function castle(g, x, y, s, fill, flag) {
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
  }

  // 火山：遠くに、口のあいた大きな山と ふき上がる火
  function volcano(g, W, hz, u, fill) {
    var x = W * 0.62, w = 190 * u, h = 150 * u;
    g.fillStyle = fill;
    g.beginPath(); g.moveTo(x - w, hz + 4); g.lineTo(x - w * 0.22, hz - h); g.lineTo(x - w * 0.06, hz - h * 0.9); g.lineTo(x + w * 0.1, hz - h); g.lineTo(x + w * 0.24, hz - h * 0.94); g.lineTo(x + w, hz + 4); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,150,70,0.85)';
    g.beginPath(); g.moveTo(x - w * 0.2, hz - h); g.lineTo(x - w * 0.06, hz - h * 0.9); g.lineTo(x + w * 0.1, hz - h); g.lineTo(x + w * 0.04, hz - h * 0.8); g.lineTo(x - w * 0.12, hz - h * 0.82); g.closePath(); g.fill();
  }
  // 城下町：地平線に屋根のならび
  function town(g, W, hz, u, fill) {
    var r = T.rng(17), x = 150 * u, w, h;
    g.fillStyle = fill;
    while (x < W) {
      w = (34 + r() * 30) * u; h = (22 + r() * 26) * u;
      g.fillRect(x, hz - h, w, h + 4);
      g.beginPath(); g.moveTo(x - 9 * u, hz - h); g.lineTo(x + w * 0.5, hz - h - (14 + r() * 8) * u); g.lineTo(x + w + 9 * u, hz - h); g.closePath(); g.fill();
      x += w + (8 + r() * 46) * u;
    }
  }
  // 星の都：水晶の塔
  function crystal(g, W, hz, u, fill) {
    var r = T.rng(29), x = 130 * u, w, h;
    g.fillStyle = fill;
    while (x < W) {
      w = (10 + r() * 14) * u; h = (60 + r() * 110) * u;
      g.beginPath(); g.moveTo(x - w, hz + 4); g.lineTo(x - w * 0.7, hz - h * 0.8); g.lineTo(x, hz - h); g.lineTo(x + w * 0.7, hz - h * 0.8); g.lineTo(x + w, hz + 4); g.closePath(); g.fill();
      x += (40 + r() * 80) * u;
    }
  }

  // 竹林：地平線に竹の かげ（まっすぐな幹と ふし）
  function bamboo(g, W, hz, u, fill) {
    var r = T.rng(41), x = 10 * u, w, h, k;
    g.fillStyle = fill;
    while (x < W) {
      w = (4 + r() * 5) * u; h = (70 + r() * 80) * u;
      g.fillRect(x, hz - h, w, h + 4);
      for (k = 1; k < 5; k++) g.fillRect(x - 1.2 * u, hz - h * k / 5, w + 2.4 * u, 1.6 * u);
      g.beginPath(); g.moveTo(x + w / 2, hz - h); g.lineTo(x + w / 2 + 22 * u, hz - h - 8 * u); g.lineTo(x + w / 2 + 6 * u, hz - h + 9 * u); g.closePath(); g.fill();
      x += (26 + r() * 58) * u;
    }
  }

  function landLayer(W, landH, top, u, dpr, p, decor, shiro) {
    var c = T.canvas(W * dpr, landH * dpr), g = c.getContext('2d');
    g.scale(dpr, dpr);
    var hz = top;                // このレイヤーの中での地平線の y
    var G = landH - hz, i;
    ridge(g, W, hz + 2, 62 * u, 84 * u, 11, p.far);
    if (decor === 'snow') {      // 雪山：遠い峰の上のほうを白く
      g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,255,255,0.72)'; g.fillRect(-10, 0, W + 20, hz - 30 * u); g.restore();
    }
    ridge(g, W, hz + 2, 34 * u, 60 * u, 23, p.near);
    if (decor === 'bamboo') bamboo(g, W, hz + 2, u, p.near);
    else if (decor === 'volcano') volcano(g, W, hz + 2, u, p.near);
    else if (decor === 'town') town(g, W, hz + 2, u, p.near);
    else if (decor === 'crystal') crystal(g, W, hz + 2, u, p.near);
    if (shiro) castle(g, W * 0.105, hz + 3 * u, u * 0.82, p.gate, '#e8553d');
    else gate(g, W * 0.085, hz + 3 * u, u * 0.82, p.gate, '#e8553d');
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

  // 作る手順を、1枚ずつの関数の並びで返す（全部呼ぶと done(bg) が呼ばれる。省くと Art.bg が新しくなる）。
  // ss = 絵の細かさ（1〜2）、pal = 背景の鍵（配色の名前。うしろに '#c' が付くと城）
  Art.backdropSteps = function (W, H, hz, u, ss, pal, done) {
    var P = ZB.Stages.palOf(pal), shiro = /#c$/.test(String(pal));      // pal = 背景の鍵（'kusa' / 'kusa#c'＝城）
    ss = Math.min(Math.max(ss || 1, 1), 2);
    var mount = Math.ceil(72 * u);               // 地平線より上に出る山の高さ
    var landH = Math.ceil(H - hz + mount);
    var bg = { W: W, H: H, hz: hz, ss: ss, pal: pal, landY: hz - mount, landH: landH, sky: null, land: [], sun: null, sunDawn: null, clouds: null };
    var steps = [function () {
      bg.sky = P.sky.map(skyStrip);
      bg.sun = sunSprite(170, P.sun || '#fff1b8', '#fff6d2');
      bg.sunDawn = sunSprite(170, '#ffffff', '#fff8d8');
      bg.clouds = P.cloud.map(function (cols) { return [cloudSprite(3, cols[0]), cloudSprite(9, cols[1])]; });
    }];
    P.land.forEach(function (lp, i) { steps.push(function () { bg.land[i] = landLayer(W, landH, mount, u, ss, lp, P.decor, shiro); }); });
    steps.push(function () { if (done) done(bg); else Art.bg = bg; });
    return steps;
  };
  Art.buildBackdrop = function (W, H, hz, u, ss, pal) {
    Art.backdropSteps(W, H, hz, u, ss, pal).forEach(function (f) { f(); });
    return Art.bg;
  };
})();
