/*
 * ほしのぼり — 空の絵（art.js の続き。起動時に1回だけ描く）。背景はふちどりなしの やわらかい絵にして、
 * ふちどりのある足場・キャラクターが手前に見えるようにする。
 *   NB.Art.sky[zoneId]            空の色（たてのグラデーション。4×256）
 *   NB.Art.spr.cloud[set][i]      手前の雲（set = day / dusk / night。もこもこ4つ＋すじ雲1つ）
 *   NB.Art.spr.cloudFar[set][i]   遠くの雲（うすい色・かげなし。遠近を色で出す）
 *   NB.Art.spr.sea[set]           雲の海（よこにつながる。雲の上〜星空の足もと）
 *   NB.Art.spr.sun / sunRays / sunSet / town / balloonA・B / gullA・B / starTile / milky / constel[i] /
 *              auroraA・B / moon / moonBig / earthBig / earthLimb / clockMoon
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var Art = NB.Art, H = Art._, mk = H.mk, ell = H.ell, rrect = H.rrect, starPath = H.starPath, lin = H.lin, rad = H.rad;
  var TAU = Math.PI * 2, INK = Art.INK;

  // 決まった乱数（何度作っても同じ絵になる）
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------- 空の色
  var SKY = {
    town: ['#2581e4', '#4fb0fa', '#9bdcff', '#dff5ff'],
    cloud: ['#6cc4f7', '#c4ebfb', '#fff4d6', '#ffe9b8'],          // 雲の上：まぶしい白とクリーム色（町の空の青と、ひと目でちがう）
    sunset: ['#4458c8', '#a877d8', '#ff9bb0', '#ffd88a'],
    twilight: ['#262a86', '#6f3c9c', '#cf5a92', '#ff9a78'],       // 夕やけの後半（一番星の夕ぐれ）：橙 → 赤むらさき → 紺 の まん中
    stars: ['#060a36', '#131d68', '#2f2c7c', '#56479a'],
    galaxy: ['#0a0530', '#2a1260', '#63288c', '#b04f9c'],          // 星空の後半（天の川）：こい むらさき
    aurora: ['#03061e', '#081a48', '#0e3a5c', '#175f70'],
    moon: ['#01020e', '#050922', '#0e1238', '#1c1a4e'],
  };
  function skyStrip(c) {
    var cv = document.createElement('canvas'), g;
    cv.width = 4; cv.height = 256;
    g = cv.getContext('2d');
    g.fillStyle = lin(g, 0, 0, 0, 256, [0, c[0], 0.42, c[1], 0.8, c[2], 1, c[3]]);
    g.fillRect(0, 0, 4, 256);
    return cv;
  }

  H.skyStrip = skyStrip;           // artways.js（道すじの空の色）も使う

  // ---------------------------------------------------------------- 雲
  // もこもこ：[x, y, rx, ry]（幅 1・高さ 1 の箱の中。奥から順）
  var CUMULUS = [
    [[0.5, 0.74, 0.42, 0.2], [0.2, 0.66, 0.15, 0.2], [0.8, 0.68, 0.14, 0.18], [0.36, 0.48, 0.17, 0.3], [0.62, 0.52, 0.16, 0.26], [0.49, 0.4, 0.14, 0.26]],
    [[0.5, 0.76, 0.44, 0.18], [0.16, 0.7, 0.12, 0.16], [0.86, 0.72, 0.1, 0.13], [0.3, 0.54, 0.15, 0.26], [0.72, 0.56, 0.15, 0.25], [0.52, 0.42, 0.19, 0.32]],
    [[0.5, 0.76, 0.4, 0.17], [0.24, 0.62, 0.16, 0.24], [0.76, 0.66, 0.15, 0.2], [0.44, 0.44, 0.16, 0.3], [0.62, 0.5, 0.13, 0.24]],
    [[0.5, 0.78, 0.46, 0.15], [0.2, 0.7, 0.13, 0.15], [0.4, 0.58, 0.14, 0.22], [0.6, 0.5, 0.15, 0.27], [0.8, 0.66, 0.13, 0.18]],
  ];
  var TINT = {
    day: { hi: '#ffffff', mid: '#f1f8ff', sh: '#c2dcf7', base: '168,200,240', far: ['#eaf6ff', '#cfe7fd'], a: 1, fa: 0.75 },
    dusk: { hi: '#fff6e6', mid: '#ffd9cf', sh: '#e58fb0', base: '176,110,190', far: ['#ffc7cf', '#d79ad6'], a: 1, fa: 0.7 },
    candy: { hi: '#ffffff', mid: '#ffe3f0', sh: '#ffa9cc', base: '236,120,176', far: ['#fff0f7', '#ffd0e4'], a: 1, fa: 0.8 },     // わたあめの雲（おかしの国）
    leaf: { hi: '#f6ffe0', mid: '#cdeeb0', sh: '#7fc48c', base: '70,150,104', far: ['#d9f2c0', '#9fd8a8'], a: 1, fa: 0.7 },         // 木の葉の雲（ほたるの森）
    night: { hi: '#98a6f0', mid: '#6f7dd6', sh: '#454fa8', base: '40,44,120', far: ['#4a57b4', '#343c92'], a: 0.62, fa: 0.4 },
  };
  function cumulus(w, h, shape, t, ss) {
    return mk(w, h, function (g) {
      var list = CUMULUS[shape], i, p, x, y, rx, ry;
      g.globalAlpha = t.a;
      for (i = 0; i < list.length; i++) {
        p = list[i]; x = p[0] * w; y = p[1] * h; rx = p[2] * w; ry = p[3] * h;
        g.save();
        g.translate(x, y); g.scale(1, ry / rx);
        g.fillStyle = rad(g, -rx * 0.28, -rx * 0.4, rx * 1.25, [0, t.hi, 0.55, t.mid, 1, t.sh]);
        g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill();
        g.restore();
      }
      // 底のかげ（雲の中だけ）
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = lin(g, 0, h * 0.58, 0, h * 0.96, [0, 'rgba(' + t.base + ',0)', 1, 'rgba(' + t.base + ',0.55)']);
      g.fillRect(0, h * 0.5, w, h * 0.5);
    }, ss);
  }
  function cumulusFar(w, h, shape, t) {
    return mk(w, h, function (g) {
      var list = CUMULUS[shape], i, p;
      g.fillStyle = lin(g, 0, h * 0.1, 0, h, [0, t.far[0], 1, t.far[1]]);
      g.beginPath();
      for (i = 0; i < list.length; i++) { p = list[i]; g.moveTo(p[0] * w + p[2] * w, p[1] * h); g.ellipse(p[0] * w, p[1] * h, p[2] * w, p[3] * h, 0, 0, TAU); }
      g.fill();
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = 'rgba(0,0,0,' + t.fa + ')';
      g.fillRect(0, 0, w, h);
    }, 1);
  }
  // すじ雲（高い空のうすい雲）
  function cirrus(w, h, col, alpha, ss) {
    return mk(w, h, function (g) {
      var r = rng(11), i, y, len, x;
      for (i = 0; i < 7; i++) {
        y = h * (0.2 + 0.6 * r()); len = w * (0.4 + 0.5 * r()); x = (w - len) * r();
        g.fillStyle = lin(g, x, 0, x + len, 0, [0, 'rgba(' + col + ',0)', 0.3 + 0.3 * r(), 'rgba(' + col + ',' + (alpha * (0.5 + 0.5 * r())).toFixed(2) + ')', 1, 'rgba(' + col + ',0)']);
        ell(g, x + len / 2, y, len / 2, h * (0.035 + 0.05 * r()));
        g.fill();
      }
    }, ss);
  }

  // 雲の海：上のふちがもこもこの帯。よこにつながる（左右のはしで模様が合う）。下はとけていく
  function sea(w, h, t, seed, far) {
    return mk(w, h, function (g) {
      var r = rng(seed), i, n = far ? 13 : 11, x, y, rr, k;
      var body = far ? t.far[0] : t.mid;
      g.fillStyle = far ? lin(g, 0, 0, 0, h, [0, t.far[0], 1, t.far[1]]) : lin(g, 0, h * 0.2, 0, h, [0, t.hi, 0.5, t.mid, 1, t.sh]);
      g.fillRect(0, h * 0.42, w, h * 0.58);
      for (i = 0; i < n; i++) {
        x = (i + 0.2 + 0.6 * r()) * w / n; rr = h * (0.2 + 0.16 * r()); y = h * 0.42 + (r() - 0.5) * h * 0.08;
        for (k = -1; k <= 1; k++) {
          g.save();
          g.translate(x + k * w, y);
          g.fillStyle = far ? body : rad(g, -rr * 0.3, -rr * 0.4, rr * 1.3, [0, t.hi, 0.6, t.mid, 1, t.sh]);
          g.beginPath(); g.arc(0, 0, rr, 0, TAU); g.fill();
          g.restore();
        }
      }
      // 下へ行くほど とける
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = lin(g, 0, 0, 0, h, [0, 'rgba(0,0,0,' + (far ? t.fa + 0.15 : 0.96) + ')', 0.55, 'rgba(0,0,0,' + (far ? t.fa : 0.9) + ')', 1, 'rgba(0,0,0,0)']);
      g.fillRect(0, 0, w, h);
    }, 1);
  }

  // ---------------------------------------------------------------- 太陽
  function sun(size) {
    return mk(size, size, function (g) {
      var c = size / 2;
      g.fillStyle = rad(g, c, c, c, [0, 'rgba(255,255,255,1)', 0.16, 'rgba(255,253,224,1)', 0.2, 'rgba(255,244,170,0.75)', 0.45, 'rgba(255,236,150,0.28)', 1, 'rgba(255,236,150,0)']);
      g.fillRect(0, 0, size, size);
    }, 1);
  }
  // 本編の太陽：光のにじみを小さめにした絵（広くぬると重い。光のすじは sky.js が三角でぬる）
  function sunDay(size) {
    return mk(size, size, function (g) {
      var c = size / 2;
      g.fillStyle = rad(g, c, c, c, [0, 'rgba(255,255,255,1)', 0.25, 'rgba(255,253,224,1)', 0.31, 'rgba(255,244,170,0.78)', 0.62, 'rgba(255,236,150,0.3)', 1, 'rgba(255,236,150,0)']);
      g.fillRect(0, 0, size, size);
    }, 1);
  }
  function sunRays(size) {
    return mk(size, size, function (g) {
      var c = size / 2, i, n = 12, a, len, wd;
      g.translate(c, c);
      g.fillStyle = rad(g, 0, 0, c, [0, 'rgba(255,250,210,0.55)', 0.5, 'rgba(255,246,190,0.2)', 1, 'rgba(255,246,190,0)']);
      for (i = 0; i < n; i++) {
        a = i * TAU / n; len = c * (i % 2 ? 0.72 : 1); wd = i % 2 ? 0.07 : 0.1;
        g.beginPath(); g.moveTo(0, 0);
        g.lineTo(Math.cos(a - wd) * len, Math.sin(a - wd) * len);
        g.lineTo(Math.cos(a + wd) * len, Math.sin(a + wd) * len);
        g.closePath(); g.fill();
      }
    }, 1);
  }
  // 夕日：大きくて やわらかい。下ほど赤い
  function sunSet(size) {
    return mk(size, size, function (g) {
      var c = size / 2, r = size * 0.3;
      g.fillStyle = rad(g, c, c, c, [0, 'rgba(255,236,170,0.9)', 0.6, 'rgba(255,190,120,0.35)', 1, 'rgba(255,160,120,0)']);
      g.fillRect(0, 0, size, size);
      ell(g, c, c, r, r);
      g.fillStyle = lin(g, 0, c - r, 0, c + r, [0, '#fffbd6', 0.5, '#ffd27a', 1, '#ff8f7a']);
      g.fill();
    }, 1);
  }

  // ---------------------------------------------------------------- 町（出発点）
  function town(w, h) {
    return mk(w, h, function (g) {
      var r = rng(5), i, x, y;
      function hill(y0, amp, f, ph, c0, c1) {
        g.fillStyle = lin(g, 0, y0 - amp, 0, h, [0, c0, 1, c1]);
        g.beginPath(); g.moveTo(0, h);
        for (var k = 0; k <= 40; k++) g.lineTo(w * k / 40, y0 + Math.sin(k * f + ph) * amp + Math.sin(k * f * 2.3 + ph * 1.7) * amp * 0.35);
        g.lineTo(w, h); g.closePath(); g.fill();
      }
      function hy(xx, y0, amp, f, ph) { var k = xx / w * 40; return y0 + Math.sin(k * f + ph) * amp + Math.sin(k * f * 2.3 + ph * 1.7) * amp * 0.35; }
      function tree(x, y, s, c0, c1) {
        g.fillStyle = '#8a5a34'; g.fillRect(x - 1.6 * s, y - 6 * s, 3.2 * s, 8 * s);
        g.fillStyle = c1; ell(g, x, y - 13 * s, 9.5 * s, 11 * s); g.fill();
        g.fillStyle = c0; ell(g, x - 2 * s, y - 15.5 * s, 6.5 * s, 7.5 * s); g.fill();
      }
      function pine(x, y, s) {
        g.fillStyle = '#7a4f2e'; g.fillRect(x - 1.5 * s, y - 4 * s, 3 * s, 6 * s);
        for (var k = 0; k < 3; k++) {
          g.fillStyle = k % 2 ? '#3f9d63' : '#2f8a58';
          g.beginPath(); g.moveTo(x - (10 - k * 2.2) * s, y - (4 + k * 8) * s); g.lineTo(x, y - (19 + k * 8) * s); g.lineTo(x + (10 - k * 2.2) * s, y - (4 + k * 8) * s); g.closePath(); g.fill();
        }
      }
      function house(x, y, bw, bh, wall, roof, kind) {
        g.fillStyle = 'rgba(40,90,70,0.18)'; ell(g, x + bw / 2, y + 2, bw * 0.62, 4); g.fill();
        g.fillStyle = wall; g.fillRect(x, y - bh, bw, bh);
        g.fillStyle = 'rgba(120,140,200,0.22)'; g.fillRect(x + bw * 0.62, y - bh, bw * 0.38, bh);        // かげの面
        g.fillStyle = roof;
        if (kind === 1) {                                                                              // とんがり屋根の塔
          g.beginPath(); g.moveTo(x - 3, y - bh + 1); g.lineTo(x + bw / 2, y - bh - bw * 1.25); g.lineTo(x + bw + 3, y - bh + 1); g.closePath(); g.fill();
          g.fillStyle = '#fffbe8'; ell(g, x + bw / 2, y - bh * 0.7, bw * 0.24, bw * 0.24); g.fill();       // 時計
          g.strokeStyle = '#6a5a8a'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x + bw / 2, y - bh * 0.7); g.lineTo(x + bw / 2, y - bh * 0.7 - bw * 0.16); g.moveTo(x + bw / 2, y - bh * 0.7); g.lineTo(x + bw / 2 + bw * 0.12, y - bh * 0.7); g.stroke();
        } else {
          g.fillStyle = '#b8643c'; g.fillRect(x + bw * 0.68, y - bh - bw * 0.42, bw * 0.13, bw * 0.3);   // えんとつ
          g.fillStyle = roof;
          g.beginPath(); g.moveTo(x - 5, y - bh + 2); g.lineTo(x + bw / 2, y - bh - bw * 0.5); g.lineTo(x + bw + 5, y - bh + 2); g.closePath(); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.28)';
          g.beginPath(); g.moveTo(x - 5, y - bh + 2); g.lineTo(x + bw / 2, y - bh - bw * 0.5); g.lineTo(x + bw * 0.42, y - bh + 2); g.closePath(); g.fill();
        }
        g.fillStyle = '#7ec1f2';
        var cols = bw > 40 ? 2 : 1, rows = kind === 2 ? 2 : 1, cx2, ry;
        for (ry = 0; ry < rows; ry++) for (cx2 = 0; cx2 < cols; cx2++) {
          if (kind === 1) continue;
          rrect(g, x + bw * (cols === 2 ? 0.16 + 0.44 * cx2 : 0.3), y - bh + 7 + ry * 15, bw * (cols === 2 ? 0.24 : 0.36), 9, 2); g.fill();
        }
        g.fillStyle = '#a8683a'; rrect(g, x + bw * (kind === 1 ? 0.34 : 0.4), y - 11, bw * (kind === 1 ? 0.32 : 0.2), 11, 2.5); g.fill();
      }
      // 遠くの山と丘（かすんだ色 → こい色）
      hill(h * 0.4, h * 0.09, 0.33, 0.6, '#b9e3ee', '#a5dcc8');
      hill(h * 0.52, h * 0.07, 0.47, 2.2, '#a4e2a8', '#86d490');
      for (i = 0; i < 16; i++) { x = w * (i + r()) / 16; pine(x, hy(x, h * 0.52, h * 0.07, 0.47, 2.2) + 3, 0.7 + 0.3 * r()); }
      hill(h * 0.68, h * 0.05, 0.56, 4.1, '#7fd486', '#5fbf6a');
      var roofs = ['#ff6b7d', '#ffa94d', '#5bc0ff', '#a48bff', '#ff8fb0', '#58c9a8'], walls = ['#fff6e4', '#ffeed2', '#f3f6ff'];
      var xs = [26, 96, 170, 252, 318, 396, 470, 548, 626, 706];
      for (i = 0; i < xs.length; i++) {
        x = xs[i] + r() * 12; y = hy(x + 20, h * 0.68, h * 0.05, 0.56, 4.1) + 5;
        if (i === 3) house(x, y, 26, 58, '#fff6e4', '#6f7fd8', 1);
        else if (i === 6) house(x, y, 46, 46, '#f3f6ff', roofs[i % 6], 2);
        else house(x, y, 34 + (i % 3) * 7, 26 + (i % 2) * 8, walls[i % 3], roofs[(i * 5 + 1) % 6], 0);
        tree(x + 52 + r() * 8, y + 2, 0.9 + 0.35 * r(), '#63c574', '#3f9d55');
        if (i % 3 === 1) tree(x - 12, y + 3, 0.75, '#7fd486', '#4fae62');
      }
      // 手前の丘（しげみ・花）
      hill(h * 0.86, h * 0.035, 0.7, 1.3, '#58b862', '#3f9d55');
      for (i = 0; i < 26; i++) {
        x = w * r(); y = h * (0.9 + 0.08 * r());
        g.fillStyle = ['#fff3a0', '#ffffff', '#ffb3c9'][i % 3]; ell(g, x, y, 2.2, 2.2); g.fill();
      }
    }, 2);
  }

  function balloon(w, h, c0, c1, c2) {
    return mk(w, h, function (g) {
      var cx = w / 2, r = w * 0.45, i;
      function env(g) {
        g.beginPath(); g.moveTo(cx - r, h * 0.34);
        g.bezierCurveTo(cx - r, -h * 0.1, cx + r, -h * 0.1, cx + r, h * 0.34);
        g.bezierCurveTo(cx + r, h * 0.5, cx + r * 0.32, h * 0.64, cx + r * 0.2, h * 0.68);
        g.lineTo(cx - r * 0.2, h * 0.68);
        g.bezierCurveTo(cx - r * 0.32, h * 0.64, cx - r, h * 0.5, cx - r, h * 0.34);
        g.closePath();
      }
      g.strokeStyle = 'rgba(90,70,60,0.7)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(cx - r * 0.2, h * 0.68); g.lineTo(cx - w * 0.1, h * 0.85); g.moveTo(cx + r * 0.2, h * 0.68); g.lineTo(cx + w * 0.1, h * 0.85); g.stroke();
      env(g); g.fillStyle = c0; g.fill();
      g.save(); env(g); g.clip();
      for (i = 0; i < 5; i++) {
        g.fillStyle = i % 2 ? c1 : (i === 2 ? c2 : c0);
        var x0 = cx + r * (-1 + i * 0.4), x1 = cx + r * (-0.6 + i * 0.4);
        g.beginPath(); g.moveTo(cx + (x0 - cx) * 0.25, h * 0.7);
        g.bezierCurveTo(x0 * 1.02 - 1, h * 0.45, x0, h * 0.1, cx + (x0 - cx) * 0.5, 0);
        g.lineTo(cx + (x1 - cx) * 0.5, 0);
        g.bezierCurveTo(x1, h * 0.1, x1 * 1.02 - 1, h * 0.45, cx + (x1 - cx) * 0.25, h * 0.7);
        g.closePath(); g.fill();
      }
      g.fillStyle = rad(g, cx - r * 0.4, h * 0.16, r * 1.5, [0, 'rgba(255,255,255,0.5)', 0.4, 'rgba(255,255,255,0)', 1, 'rgba(40,30,90,0.28)']);
      g.fillRect(0, 0, w, h);
      g.restore();
      g.fillStyle = '#b07a44'; rrect(g, cx - w * 0.13, h * 0.84, w * 0.26, h * 0.13, 3); g.fill();
      g.fillStyle = '#8f5f30'; g.fillRect(cx - w * 0.13, h * 0.84, w * 0.26, h * 0.03);
    });
  }
  function birdSpr(up, col, lw) {
    return mk(44, 26, function (g) {
      g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath();
      if (up) { g.moveTo(3, 5); g.quadraticCurveTo(13, 6, 22, 16); g.quadraticCurveTo(31, 6, 41, 5); }
      else { g.moveTo(3, 20); g.quadraticCurveTo(12, 8, 22, 14); g.quadraticCurveTo(32, 8, 41, 20); }
      g.stroke();
    });
  }

  // ---------------------------------------------------------------- 星空
  // 小さな星をしきつめた1まい（上下左右につながる）。くり返して空いっぱいに敷く
  function starTile(size) {
    return mk(size, size, function (g) {
      var r = rng(21), i, x, y, s, k, m, cols = ['255,255,255', '200,220,255', '255,244,200', '255,214,230'];
      function dot(x, y, s, c, a) {
        for (k = -1; k <= 1; k++) for (m = -1; m <= 1; m++) {
          if ((k && (x + k * size < -6 || x + k * size > size + 6)) || (m && (y + m * size < -6 || y + m * size > size + 6))) continue;
          if (s > 1.3) { g.fillStyle = 'rgba(' + c + ',' + (a * 0.22).toFixed(2) + ')'; ell(g, x + k * size, y + m * size, s * 2.6, s * 2.6); g.fill(); }
          g.fillStyle = 'rgba(' + c + ',' + a.toFixed(2) + ')'; ell(g, x + k * size, y + m * size, s, s); g.fill();
        }
      }
      for (i = 0; i < 150; i++) dot(r() * size, r() * size, 0.5 + r() * 0.8, cols[(r() * 4) | 0], 0.35 + r() * 0.55);
      for (i = 0; i < 22; i++) dot(r() * size, r() * size, 1.4 + r() * 0.9, cols[(r() * 4) | 0], 0.8 + r() * 0.2);
    }, 1);
  }
  // 天の川：ななめの うすい光の帯
  function milky(w, h) {
    return mk(w, h, function (g) {
      var r = rng(8), i, x, y, s, gs;
      for (i = 0; i < 150; i++) {
        x = r() * w; gs = (r() + r() + r() - 1.5) / 1.5; y = h / 2 + gs * h * 0.2 + Math.sin(x / w * 5) * h * 0.06; s = h * (0.1 + 0.16 * r());
        g.fillStyle = rad(g, x, y, s, [0, 'rgba(' + (i % 3 ? '170,190,255' : '230,190,255') + ',0.085)', 1, 'rgba(170,190,255,0)']);
        g.fillRect(x - s, y - s, s * 2, s * 2);
      }
      for (i = 0; i < 520; i++) {
        x = r() * w; gs = (r() + r() + r() - 1.5) / 1.5; y = h / 2 + gs * h * 0.17 + Math.sin(x / w * 5) * h * 0.06; s = 0.4 + r() * 0.8;
        g.fillStyle = 'rgba(255,255,255,' + (0.25 + 0.6 * r()).toFixed(2) + ')'; ell(g, x, y, s, s); g.fill();
      }
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = lin(g, 0, 0, w, 0, [0, 'rgba(0,0,0,0)', 0.18, 'rgba(0,0,0,1)', 0.82, 'rgba(0,0,0,1)', 1, 'rgba(0,0,0,0)']);
      g.fillRect(0, 0, w, h);
    }, 1);
  }
  // 星座（遠くの空にうかぶ、線でつないだ星。名前のない形）
  var CONSTEL = [
    { p: [[20, 110], [60, 86], [98, 96], [134, 70], [170, 78], [196, 40], [160, 22]], e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] },
    { p: [[24, 30], [66, 78], [110, 40], [152, 88], [194, 46]], e: [[0, 1], [1, 2], [2, 3], [3, 4]] },
    { p: [[100, 14], [60, 60], [144, 62], [92, 84], [112, 86], [132, 88], [52, 140], [160, 134]], e: [[0, 1], [0, 2], [1, 3], [2, 5], [3, 4], [4, 5], [3, 6], [5, 7]] },
    { p: [[110, 12], [108, 52], [106, 92], [102, 146], [34, 66], [70, 60], [146, 48], [188, 56]], e: [[0, 1], [1, 2], [2, 3], [4, 5], [5, 1], [1, 6], [6, 7]] },
    { p: [[30, 84], [66, 48], [112, 36], [152, 58], [150, 104], [104, 122], [62, 112], [186, 34], [192, 118]], e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0], [3, 7], [4, 8]] },
    { p: [[60, 140], [66, 92], [58, 34], [88, 78], [120, 78], [150, 34], [142, 92], [148, 140]], e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0]] },
  ];
  function constel(def) {
    return mk(220, 160, function (g) {
      var i, a, b, s;
      g.strokeStyle = 'rgba(190,206,255,0.42)'; g.lineWidth = 1.4; g.lineCap = 'round';
      g.beginPath();
      for (i = 0; i < def.e.length; i++) { a = def.p[def.e[i][0]]; b = def.p[def.e[i][1]]; g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
      g.stroke();
      for (i = 0; i < def.p.length; i++) {
        a = def.p[i]; s = i % 3 === 0 ? 3.2 : 2.2;
        g.fillStyle = rad(g, a[0], a[1], s * 3.6, [0, 'rgba(255,255,255,0.95)', 0.3, 'rgba(210,225,255,0.45)', 1, 'rgba(210,225,255,0)']);
        g.fillRect(a[0] - s * 4, a[1] - s * 4, s * 8, s * 8);
      }
    });
  }

  // ランタン（紙ぶくろの灯り）
  function lantern() {
    return mk(40, 50, function (g) {
      rrect(g, 7, 5, 26, 36, 9);
      g.fillStyle = lin(g, 0, 5, 0, 41, [0, '#ffb45e', 0.55, '#ffd98a', 1, '#fff6cf']);
      g.fill();
      g.strokeStyle = 'rgba(190,96,40,0.55)'; g.lineWidth = 1.6; g.stroke();
      g.strokeStyle = 'rgba(200,110,50,0.35)'; g.lineWidth = 1.2;
      [15, 23, 31].forEach(function (y) { g.beginPath(); g.moveTo(8, y); g.quadraticCurveTo(20, y + 3, 32, y); g.stroke(); });
      g.fillStyle = '#b9622a'; rrect(g, 13, 40, 14, 4, 2); g.fill();
    }, 1);
  }
  // 花火（ひらいた形を1まい。ひろがりながら消える）
  function hanabi(c0, c1) {
    return mk(160, 160, function (g) {
      var i, a, r, k;
      for (i = 0; i < 16; i++) {
        a = i * TAU / 16;
        g.strokeStyle = 'rgba(' + c0 + ',0.55)'; g.lineWidth = 2; g.lineCap = 'round';
        g.beginPath(); g.moveTo(80 + Math.cos(a) * 26, 80 + Math.sin(a) * 26); g.lineTo(80 + Math.cos(a) * 66, 80 + Math.sin(a) * 66); g.stroke();
        for (k = 0; k < 3; k++) {
          r = [36, 52, 70][k];
          g.fillStyle = k === 2 ? '#ffffff' : 'rgba(' + (k ? c0 : c1) + ',1)';
          ell(g, 80 + Math.cos(a + k * 0.02) * r, 80 + Math.sin(a + k * 0.02) * r, [2, 2.8, 3.6][k], [2, 2.8, 3.6][k]); g.fill();
        }
      }
    }, 1);
  }
  // くじら座：星をつないだ、大きなくじら（右むき）
  function whale() {
    return mk(300, 170, function (g) {
      var p = [[20, 34], [44, 66], [14, 86], [92, 84], [150, 54], [216, 56], [266, 88], [258, 120], [206, 138], [140, 132], [86, 108]], i, s;
      g.beginPath();
      g.moveTo(44, 66); g.bezierCurveTo(90, 78, 110, 48, 176, 50); g.bezierCurveTo(230, 52, 272, 78, 270, 104); g.bezierCurveTo(262, 134, 200, 146, 150, 136); g.bezierCurveTo(104, 126, 78, 96, 44, 66);
      g.fillStyle = lin(g, 0, 40, 0, 140, [0, 'rgba(120,170,255,0.4)', 1, 'rgba(170,140,255,0.12)']); g.fill();
      g.beginPath(); g.moveTo(44, 66); g.quadraticCurveTo(24, 58, 20, 34); g.quadraticCurveTo(46, 42, 52, 64); g.quadraticCurveTo(34, 84, 14, 86); g.quadraticCurveTo(26, 70, 44, 66);
      g.fillStyle = 'rgba(120,170,255,0.34)'; g.fill();
      g.strokeStyle = 'rgba(206,222,255,0.8)'; g.lineWidth = 1.8; g.lineCap = 'round';
      g.beginPath();
      [[0, 1], [2, 1], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 1]].forEach(function (e) { g.moveTo(p[e[0]][0], p[e[0]][1]); g.lineTo(p[e[1]][0], p[e[1]][1]); });
      g.stroke();
      p.concat([[236, 88]]).forEach(function (q, i) {
        s = i % 3 === 0 ? 3.6 : 2.6;
        g.fillStyle = rad(g, q[0], q[1], s * 3.4, [0, 'rgba(255,255,255,1)', 0.3, 'rgba(214,228,255,0.55)', 1, 'rgba(210,225,255,0)']);
        g.fillRect(q[0] - s * 4, q[1] - s * 4, s * 8, s * 8);
      });
      // しおふき
      g.fillStyle = 'rgba(230,240,255,0.95)';
      [[214, 34, 2.4], [206, 22, 2], [224, 22, 2], [198, 14, 1.6], [232, 14, 1.6], [215, 12, 1.8]].forEach(function (q) { ell(g, q[0], q[1], q[2], q[2]); g.fill(); });
    });
  }

  // オーロラの布：たてのすじ（下のふちが明るく、上へとけていく）。よこにつながる。2 まいぶん横に並べてあり、
  // どこから切り出しても はしをまたがない
  function aurora(c0, c1, c2, seed) {
    var Wd = 512, Ht = 256;
    return mk(Wd * 2, Ht, function (g) {
      var r = rng(seed), i, x, a, top, ph = [r() * 6, r() * 6, r() * 6, r() * 6], fine = [], gr;
      for (i = 0; i < 64; i++) fine.push(r());
      for (x = 0; x < Wd; x += 2) {
        var u = x / Wd * TAU, f = fine[(x >> 3) % 64] * 0.5 + fine[((x >> 3) + 1) % 64] * 0.5;
        a = 0.5 + 0.3 * Math.sin(u * 3 + ph[0]) + 0.2 * Math.sin(u * 7 + ph[1]) + 0.14 * Math.sin(u * 13 + ph[2]) + 0.5 * (f - 0.5);
        a = Math.max(0.04, Math.min(1, a));
        top = Ht * (0.02 + 0.3 * (0.5 + 0.5 * Math.sin(u * 2 + ph[3])) + 0.3 * (1 - a) * f);
        gr = g.createLinearGradient(0, top, 0, Ht);
        gr.addColorStop(0, 'rgba(' + c0 + ',0)');
        gr.addColorStop(0.5, 'rgba(' + c0 + ',' + (a * 0.3).toFixed(3) + ')');
        gr.addColorStop(0.82, 'rgba(' + c1 + ',' + (a * 0.78).toFixed(3) + ')');
        gr.addColorStop(0.94, 'rgba(' + c2 + ',' + Math.min(1, a * 1.15).toFixed(3) + ')');
        gr.addColorStop(1, 'rgba(' + c2 + ',0)');
        g.fillStyle = gr;
        g.fillRect(x, top, 2, Ht - top);
        g.fillRect(x + Wd, top, 2, Ht - top);
      }
    }, 1);
  }

  // ---------------------------------------------------------------- 月と地球
  function moon(size) {
    return mk(size, size, function (g) {
      var c = size / 2, R = size * 0.46, r = rng(3), i, x, y, s, k = size / 100;
      ell(g, c, c, R, R);
      g.fillStyle = rad(g, c - R * 0.3, c - R * 0.35, R * 1.5, [0, '#fffef2', 0.5, '#fff1c0', 1, '#efd58e']);
      g.fill();
      g.save(); g.clip();
      // 海（こい所。ふちをぼかす）
      [[-0.24, -0.28, 0.34], [0.14, -0.06, 0.3], [-0.26, 0.26, 0.26], [0.3, 0.34, 0.2], [0.36, -0.42, 0.16]].forEach(function (m) {
        var mx = c + m[0] * R, my = c + m[1] * R, mr = m[2] * R;
        g.fillStyle = rad(g, mx, my, mr, [0, 'rgba(200,162,92,0.34)', 0.6, 'rgba(200,162,92,0.26)', 1, 'rgba(200,162,92,0)']);
        g.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
      });
      // クレーター（ふちの下が明るく、中の上が暗い）
      for (i = 0; i < (size > 150 ? 13 : 5); i++) {
        var an = r() * TAU, d = Math.sqrt(r()) * R * 0.8;
        x = c + Math.cos(an) * d; y = c + Math.sin(an) * d; s = R * (0.03 + 0.06 * r() * r());
        g.fillStyle = 'rgba(190,150,80,0.2)'; ell(g, x, y, s, s); g.fill();
        g.strokeStyle = 'rgba(255,255,244,0.6)'; g.lineWidth = Math.max(0.7, s * 0.16);
        g.beginPath(); g.arc(x, y, s, 0.12 * Math.PI, 0.88 * Math.PI); g.stroke();
        g.strokeStyle = 'rgba(150,110,50,0.26)';
        g.beginPath(); g.arc(x, y, s * 0.92, 1.12 * Math.PI, 1.88 * Math.PI); g.stroke();
      }
      // ふちのかげり
      g.fillStyle = rad(g, c - R * 0.2, c - R * 0.25, R * 1.25, [0, 'rgba(214,150,60,0)', 0.7, 'rgba(214,150,60,0)', 1, 'rgba(190,120,60,0.5)']);
      g.fillRect(0, 0, size, size);
      g.restore();
      g.lineWidth = 1.5 * k; g.strokeStyle = 'rgba(255,255,255,0.65)';
      ell(g, c, c, R - 0.5 * k, R - 0.5 * k); g.stroke();
    }, size > 300 ? 2 : undefined);
  }
  function earth(size) {
    return mk(size, size, function (g) {
      var c = size / 2, R = size * 0.4, r = rng(77), i, k;
      // 大気の光（外がわ）
      g.fillStyle = rad(g, c, c, size / 2, [0, 'rgba(120,200,255,0)', 0.76, 'rgba(120,200,255,0)', 0.81, 'rgba(150,222,255,0.7)', 1, 'rgba(120,200,255,0)']);
      g.fillRect(0, 0, size, size);
      ell(g, c, c, R, R);
      g.fillStyle = rad(g, c - R * 0.35, c - R * 0.4, R * 1.6, [0, '#7fd8ff', 0.4, '#3a8ff2', 1, '#1a3c9e']);
      g.fill();
      g.save(); g.clip();
      // 大陸：丸を重ねた、でこぼこの形（下にかげ → 本体 → 上に明るい所）
      var lands = [[-0.34, -0.3, 0.3], [-0.2, 0.2, 0.2], [0.42, 0.24, 0.26], [0.5, -0.3, 0.16], [-0.6, 0.5, 0.14], [0.08, 0.62, 0.16]];
      function land(dx, dy, col) {
        var rr = rng(5);
        g.fillStyle = col;
        g.beginPath();
        lands.forEach(function (m) {
          for (k = 0; k < 7; k++) {
            var an = rr() * TAU, d = rr() * m[2] * R * 0.8, s = m[2] * R * (0.34 + 0.4 * rr());
            var x = c + m[0] * R + Math.cos(an) * d * 1.25 + dx, y = c + m[1] * R + Math.sin(an) * d * 0.8 + dy;
            g.moveTo(x + s, y); g.arc(x, y, s, 0, TAU);
          }
        });
        g.fill();
      }
      land(R * 0.02, R * 0.03, '#2f8f5e');
      land(0, 0, '#63cf78');
      g.fillStyle = 'rgba(214,246,150,0.5)';
      lands.forEach(function (m) { ell(g, c + (m[0] - 0.04) * R, c + (m[1] - 0.05) * R, m[2] * R * 0.5, m[2] * R * 0.3, -0.4); g.fill(); });
      // 雲：緯度にそった、細長い白い すじ（はしは丸く）
      g.lineCap = 'round';
      for (i = 0; i < 9; i++) {
        var ly = c + (-0.75 + 1.5 * (i + 0.5 * r()) / 9) * R, lx = c + (r() - 0.5) * R * 1.1, lw = R * (0.25 + 0.4 * r());
        g.strokeStyle = 'rgba(255,255,255,' + (0.7 + 0.25 * r()).toFixed(2) + ')';
        g.lineWidth = R * (0.05 + 0.05 * r());
        g.beginPath(); g.moveTo(lx - lw / 2, ly); g.quadraticCurveTo(lx, ly - R * (0.02 + 0.08 * r()), lx + lw / 2, ly + R * 0.03); g.stroke();
      }
      // 夜の側のかげと、左上のてかり
      g.fillStyle = rad(g, c - R * 0.45, c - R * 0.5, R * 2, [0, 'rgba(4,8,50,0)', 0.5, 'rgba(4,8,50,0)', 0.84, 'rgba(4,8,50,0.6)', 1, 'rgba(4,8,50,0.82)']);
      g.fillRect(0, 0, size, size);
      g.fillStyle = rad(g, c - R * 0.42, c - R * 0.46, R * 0.7, [0, 'rgba(255,255,255,0.42)', 1, 'rgba(255,255,255,0)']);
      g.fillRect(0, 0, size, size);
      g.restore();
      g.strokeStyle = 'rgba(190,236,255,0.75)'; g.lineWidth = Math.max(1, size * 0.008);
      g.beginPath(); g.arc(c, c, R, 0, TAU); g.stroke();
    });
  }
  // 地球のふち（オーロラの下。宇宙の入口）：大きな弧と、うすい大気の光
  function earthLimb(w, h) {
    return mk(w, h, function (g) {
      var R = w * 1.5, cy = h * 0.34 + R;
      g.fillStyle = rad(g, w / 2, cy, R + h * 0.3, [0, 'rgba(90,200,255,0)', (R - 2) / (R + h * 0.3), 'rgba(120,220,255,0.75)', 1, 'rgba(90,200,255,0)']);
      g.fillRect(0, 0, w, h);
      ell(g, w / 2, cy, R, R);
      g.fillStyle = lin(g, 0, h * 0.34, 0, h, [0, '#2a66c8', 0.3, '#17409a', 1, '#0b1f5c']);
      g.fill();
      g.save(); g.clip();
      var r = rng(31), i;
      g.fillStyle = 'rgba(255,255,255,0.3)';
      for (i = 0; i < 16; i++) { ell(g, r() * w, h * (0.45 + 0.5 * r()), w * (0.05 + 0.09 * r()), h * (0.02 + 0.03 * r()), (r() - 0.5) * 0.3); g.fill(); }
      g.fillStyle = 'rgba(110,214,140,0.4)';
      for (i = 0; i < 5; i++) { ell(g, r() * w, h * (0.55 + 0.4 * r()), w * (0.06 + 0.08 * r()), h * (0.05 + 0.06 * r()), (r() - 0.5) * 0.4); g.fill(); }
      g.restore();
    }, 1);
  }
  // 時計の月（HUD 用。ふちどりつきの三日月。空の大きな月＝めざす場所 と見分ける）
  function clockMoon() {
    return mk(52, 52, function (g) {
      function cres(g) {
        g.beginPath();
        g.arc(26, 26, 19, 0.28 * Math.PI, 1.72 * Math.PI, false);
        g.arc(35.5, 26, 15.2, 1.38 * Math.PI, 0.62 * Math.PI, true);
        g.closePath();
      }
      g.lineJoin = 'round';
      cres(g); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
      g.fillStyle = lin(g, 0, 6, 0, 46, [0, '#fff8c4', 1, '#ffd23e']); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)'; ell(g, 14.5, 17, 2.6, 5, 0.5); g.fill();
    });
  }

  Art.SKY = SKY;
  H.SKY = SKY;                    // home.js が図鑑のカードの地に使う
  H.moon = moon;                  // art2.js が図鑑の絵に使う
  // art.js の init から呼ばれる（art2.js の more より前）
  Art.initSky = function () {
    var s = Art.spr, k, i;
    for (k in SKY) Art.sky[k] = skyStrip(SKY[k]);
    s.cloud = {}; s.cloudFar = {}; s.sea = {}; s.seaFar = {};
    for (k in TINT) {
      s.cloud[k] = []; s.cloudFar[k] = [];
      for (i = 0; i < 4; i++) { s.cloud[k].push(cumulus(260, 130, i, TINT[k])); s.cloudFar[k].push(cumulusFar(260, 130, i, TINT[k])); }
      s.sea[k] = sea(640, 190, TINT[k], 40, false);
      s.seaFar[k] = sea(640, 150, TINT[k], 77, true);
    }
    s.cirrusDay = cirrus(420, 120, '255,255,255', 0.75, 1);
    s.cirrusDusk = cirrus(420, 120, '255,214,190', 0.7, 1);
    s.cirrusNight = cirrus(420, 120, '150,170,255', 0.32, 1);
    s.sun = sun(420);
    s.sunDay = sunDay(270);
    s.sunRays = sunRays(560);
    s.sunSet = sunSet(420);
    s.town = town(800, 250);
    s.balloonA = balloon(64, 96, '#ff6b7d', '#ffd23e', '#ff6b7d');
    s.balloonB = balloon(64, 96, '#5bc0ff', '#ffffff', '#5bc0ff');
    s.birdA = birdSpr(true, '#4a2f6e', 4);
    s.birdB = birdSpr(false, '#4a2f6e', 4);
    s.gullA = birdSpr(true, '#ffffff', 3.6);
    s.gullB = birdSpr(false, '#ffffff', 3.6);
    s.starTile = starTile(512);
    s.milky = milky(760, 300);
    s.constel = CONSTEL.map(constel);
    s.lantern = lantern();
    s.hanabi = [hanabi('255,214,110', '255,150,90'), hanabi('150,226,255', '120,150,255'), hanabi('255,170,214', '214,130,255')];
    s.whale = whale();
    s.auroraA = aurora('90,150,255', '90,255,170', '210,255,225', 5);
    s.auroraB = aurora('255,130,210', '170,130,255', '160,240,255', 9);
    s.moon = moon(72);
    s.moonBig = moon(512);
    s.earthBig = earth(240);
    s.earthLimb = earthLimb(800, 200);
    s.clockMoon = clockMoon();
  };
})();
