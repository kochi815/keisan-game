/*
 * ほしのぼり — 絵の部品。起動時に小さな Canvas へ1回だけ描いておき、毎フレームは drawImage で使い回す
 * （shadowBlur・毎フレームのグラデーション生成は使わない）。大きさは 1024×768 基準の px。
 *
 *   NB.Art.init(playerColor)  →  NB.Art.spr.<名前>（canvas。.w / .h が論理サイズ）、NB.Art.chara.<id>、NB.Art.sky[zoneId]
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var SS = 2;                       // 部品は 2 倍の解像度で描いておく（Retina 用）
  var TAU = Math.PI * 2;
  var INK = '#27336e';              // ふちどりの色（切り絵の黒ではなく、空になじむ紺）

  function mk(w, h, fn) {
    var c = document.createElement('canvas');
    c.width = Math.ceil(w * SS);
    c.height = Math.ceil(h * SS);
    var g = c.getContext('2d');
    g.scale(SS, SS);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    fn(g, w, h);
    c.w = w;
    c.h = h;
    return c;
  }
  function ell(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, TAU); }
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
  function starPath(g, cx, cy, R, r, n, rot) {
    g.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var a = (rot || -Math.PI / 2) + i * Math.PI / n, rad = i % 2 ? r : R;
      if (i === 0) g.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      else g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    g.closePath();
  }
  function lin(g, x0, y0, x1, y1, stops) {
    var gr = g.createLinearGradient(x0, y0, x1, y1);
    for (var i = 0; i < stops.length; i += 2) gr.addColorStop(stops[i], stops[i + 1]);
    return gr;
  }
  function rad(g, x, y, r, stops) {
    var gr = g.createRadialGradient(x, y, 0, x, y, r);
    for (var i = 0; i < stops.length; i += 2) gr.addColorStop(stops[i], stops[i + 1]);
    return gr;
  }
  // #rrggbb → 'r,g,b'
  function rgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  }

  // ---------------------------------------------------------------- 光・粒

  function glow(size, stops) {
    return mk(size, size, function (g) {
      g.fillStyle = rad(g, size / 2, size / 2, size / 2, stops);
      g.fillRect(0, 0, size, size);
    });
  }

  function spark4() {            // 十字のきらめき
    return mk(48, 48, function (g) {
      g.fillStyle = rad(g, 24, 24, 24, [0, 'rgba(255,255,255,0.9)', 0.25, 'rgba(255,255,255,0.35)', 1, 'rgba(255,255,255,0)']);
      g.fillRect(0, 0, 48, 48);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(24, 1); g.quadraticCurveTo(26, 22, 47, 24); g.quadraticCurveTo(26, 26, 24, 47);
      g.quadraticCurveTo(22, 26, 1, 24); g.quadraticCurveTo(22, 22, 24, 1);
      g.fill();
    });
  }

  function star5(size, c0, c1, edge) {
    return mk(size, size, function (g) {
      var c = size / 2;
      starPath(g, c, c + size * 0.03, size * 0.44, size * 0.22, 5);
      g.lineWidth = size * 0.1;
      g.strokeStyle = edge;
      g.stroke();
      g.fillStyle = lin(g, 0, 0, 0, size, [0, c0, 1, c1]);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.75)';
      ell(g, c - size * 0.1, c - size * 0.1, size * 0.07, size * 0.045, -0.6);
      g.fill();
    });
  }

  // ---------------------------------------------------------------- 雲

  var PUFFS = [
    // [x, y, r]（幅 1・高さ 1 の箱の中）
    [[0.2, 0.62, 0.19], [0.4, 0.42, 0.26], [0.63, 0.5, 0.22], [0.82, 0.66, 0.16], [0.5, 0.7, 0.24]],
    [[0.16, 0.66, 0.15], [0.33, 0.5, 0.2], [0.55, 0.38, 0.25], [0.76, 0.56, 0.2], [0.9, 0.7, 0.1], [0.5, 0.7, 0.22]],
    [[0.22, 0.6, 0.2], [0.48, 0.46, 0.24], [0.74, 0.6, 0.2], [0.5, 0.72, 0.2]],
  ];
  function puffs(g, w, h, list, dy, grow) {
    g.beginPath();
    for (var i = 0; i < list.length; i++) {
      var p = list[i], r = p[2] * h * 1.25 + (grow || 0);
      g.moveTo(p[0] * w + r, p[1] * h + dy);
      g.arc(p[0] * w, p[1] * h + dy, r, 0, TAU);
    }
  }
  // tint = { body, shade, hi, alpha }
  function cloud(w, h, shape, tint) {
    return mk(w, h, function (g) {
      var list = PUFFS[shape];
      g.globalAlpha = tint.alpha;
      puffs(g, w, h, list, h * 0.05, 0);
      g.fillStyle = tint.shade;
      g.fill();
      puffs(g, w, h, list, -h * 0.03, -h * 0.015);
      g.fillStyle = tint.body;
      g.fill();
      g.globalAlpha = tint.alpha * 0.9;
      g.fillStyle = tint.hi;
      ell(g, w * 0.42, h * 0.3, w * 0.12, h * 0.05, -0.2);
      g.fill();
    });
  }

  // 足場の雲：上はもこもこ、下は平ら。ふちどりつきで「乗れる」ことがわかるように
  function platCloud(w, h, body, shade, edge) {
    return mk(w, h, function (g) {
      var list = [[0.14, 0.56, 0.17], [0.32, 0.42, 0.23], [0.52, 0.36, 0.26], [0.72, 0.44, 0.22], [0.88, 0.58, 0.15]];
      function shapeAt(dy, grow) {
        puffs(g, w, h, list, dy, grow);
        g.rect(w * 0.08, h * 0.52 + dy, w * 0.84, h * 0.2);
      }
      shapeAt(h * 0.06, 3);
      g.fillStyle = edge;
      g.fill();
      shapeAt(h * 0.05, 0);
      g.fillStyle = shade;
      g.fill();
      shapeAt(-h * 0.04, -1.5);
      g.fillStyle = body;
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      ell(g, w * 0.46, h * 0.2, w * 0.13, h * 0.045, -0.12);
      g.fill();
    });
  }

  // ばね雲：金のばねの上に、うす桃色の雲
  function springCoil(w, h) {
    return mk(w, h, function (g) {
      var n = 4, i, y;
      g.lineWidth = 5;
      for (var pass = 0; pass < 2; pass++) {
        g.strokeStyle = pass ? '#ffd23e' : '#b9720a';
        g.lineWidth = pass ? 4 : 7.5;
        g.beginPath();
        for (i = 0; i <= n * 2; i++) {
          y = 4 + (h - 8) * i / (n * 2);
          var x = i % 2 ? w * 0.82 : w * 0.18;
          if (i === 0) g.moveTo(w * 0.5, y); else g.lineTo(i === n * 2 ? w * 0.5 : x, y);
        }
        g.stroke();
      }
    });
  }

  // ふみきり星：上から見おろした、平たい星の台。キャラクター（白いうさぎ・黄色いながれ星）と色も形もかぶらないよう、
  // こいオレンジ金・白いふち・まん中に足もとのかげ
  function stepStar(w, h) {
    return mk(w, h, function (g) {
      g.save();
      g.translate(w / 2, h * 0.5);
      g.scale(1, 0.4);
      // 厚み（下にずらした影色）
      starPath(g, 0, w * 0.07, w * 0.47, w * 0.25, 5);
      g.lineWidth = 12;
      g.strokeStyle = '#a65a06';
      g.stroke();
      g.fillStyle = '#c9780c';
      g.fill();
      starPath(g, 0, 0, w * 0.47, w * 0.25, 5);
      g.lineWidth = 12;
      g.strokeStyle = '#a65a06';
      g.stroke();
      g.lineWidth = 5;
      g.strokeStyle = '#fff3c4';
      g.stroke();
      g.fillStyle = lin(g, 0, -w * 0.5, 0, w * 0.5, [0, '#ffd866', 0.5, '#ffb52e', 1, '#ff8f1f']);
      g.fill();
      g.fillStyle = 'rgba(120,60,0,0.28)';
      ell(g, 0, w * 0.02, w * 0.2, w * 0.13);
      g.fill();
      g.restore();
    });
  }

  function rainbow(w, h) {
    return mk(w, h, function (g) {
      var cols = ['#ff6b7d', '#ffa94d', '#ffe066', '#7be08a', '#5bc0ff', '#a48bff'], i;
      g.lineCap = 'butt';
      for (i = 0; i < cols.length; i++) {
        g.strokeStyle = cols[i];
        g.lineWidth = h * 0.085;
        g.globalAlpha = 0.92;
        g.beginPath();
        g.ellipse(w / 2, h * 1.02, w * 0.47 - i * h * 0.08, h * 0.95 - i * h * 0.08, 0, Math.PI, TAU);
        g.stroke();
      }
      // 両端を空にとかす
      g.globalCompositeOperation = 'destination-out';
      g.globalAlpha = 1;
      g.fillStyle = lin(g, 0, h * 0.45, 0, h, [0, 'rgba(0,0,0,0)', 1, 'rgba(0,0,0,1)']);
      g.fillRect(0, 0, w, h);
    });
  }

  function balloon(w, h, c0, c1) {
    return mk(w, h, function (g) {
      var cx = w / 2, r = w * 0.44;
      g.strokeStyle = 'rgba(39,51,110,0.55)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(cx - r * 0.55, h * 0.56); g.lineTo(cx - w * 0.1, h * 0.84);
      g.moveTo(cx + r * 0.55, h * 0.56); g.lineTo(cx + w * 0.1, h * 0.84);
      g.stroke();
      g.beginPath();
      g.moveTo(cx - r, h * 0.36);
      g.bezierCurveTo(cx - r, -h * 0.1, cx + r, -h * 0.1, cx + r, h * 0.36);
      g.bezierCurveTo(cx + r, h * 0.52, cx + r * 0.3, h * 0.66, cx, h * 0.68);
      g.bezierCurveTo(cx - r * 0.3, h * 0.66, cx - r, h * 0.52, cx - r, h * 0.36);
      g.closePath();
      g.fillStyle = c0;
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = c1;
      g.fillRect(cx - r * 0.62, 0, r * 0.42, h);
      g.fillRect(cx + r * 0.2, 0, r * 0.42, h);
      g.fillStyle = 'rgba(255,255,255,0.28)';
      ell(g, cx - r * 0.35, h * 0.2, r * 0.3, h * 0.16, -0.3);
      g.fill();
      g.restore();
      g.fillStyle = '#9a6a3a';
      rrect(g, cx - w * 0.12, h * 0.84, w * 0.24, h * 0.13, 2);
      g.fill();
    });
  }

  function moon(size) {
    return mk(size, size, function (g) {
      var c = size / 2, r = size * 0.42;
      ell(g, c, c, r, r);
      g.fillStyle = lin(g, 0, c - r, 0, c + r, [0, '#fffbe0', 1, '#ffe38a']);
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = 'rgba(214,170,70,0.35)';
      ell(g, c - r * 0.3, c - r * 0.2, r * 0.22, r * 0.2); g.fill();
      ell(g, c + r * 0.3, c + r * 0.35, r * 0.16, r * 0.14); g.fill();
      ell(g, c + r * 0.15, c - r * 0.5, r * 0.1, r * 0.09); g.fill();
      g.fillStyle = 'rgba(120,140,220,0.28)';       // 三日月の影
      ell(g, c + r * 0.55, c - r * 0.1, r * 0.95, r * 1.05); g.fill();
      g.restore();
      g.lineWidth = 2;
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      ell(g, c, c, r, r);
      g.stroke();
    });
  }


  // 出発点の町（丘・家・木）。0m のすぐ下に見えて、すぐ流れていく
  function town(w, h) {
    return mk(w, h, function (g) {
      var i, x;
      g.fillStyle = '#9fe0a2';
      g.beginPath(); g.moveTo(0, h);
      for (i = 0; i <= 20; i++) g.lineTo(w * i / 20, h * 0.42 + Math.sin(i * 0.9 + 1) * h * 0.1 + Math.sin(i * 0.37) * h * 0.08);
      g.lineTo(w, h); g.closePath(); g.fill();
      g.fillStyle = '#5fbf6a';
      g.beginPath(); g.moveTo(0, h);
      for (i = 0; i <= 20; i++) g.lineTo(w * i / 20, h * 0.66 + Math.sin(i * 0.6 + 4) * h * 0.09);
      g.lineTo(w, h); g.closePath(); g.fill();
      var roofs = ['#ff6b7d', '#ffa94d', '#5bc0ff', '#ff6b7d', '#a48bff', '#ffa94d', '#5bc0ff'];
      for (i = 0; i < 7; i++) {
        x = w * (0.06 + i * 0.137) + (i % 2 ? 14 : 0);
        var by = h * 0.62 + Math.sin(i * 0.6 * 2.9 + 4) * h * 0.05, bw = 34 + (i % 3) * 8, bh = 26 + (i % 2) * 10;
        g.fillStyle = '#fff6e4';
        g.fillRect(x, by - bh, bw, bh + 8);
        g.fillStyle = roofs[i];
        g.beginPath(); g.moveTo(x - 6, by - bh + 2); g.lineTo(x + bw / 2, by - bh - 20); g.lineTo(x + bw + 6, by - bh + 2); g.closePath(); g.fill();
        g.fillStyle = '#7fb4e8';
        g.fillRect(x + 7, by - bh + 9, 8, 8);
        if (bw > 36) g.fillRect(x + bw - 15, by - bh + 9, 8, 8);
        // 木
        g.fillStyle = '#3f9d55';
        ell(g, x + bw + 20, by - 12, 12, 15); g.fill();
        g.fillStyle = '#8a5a34';
        g.fillRect(x + bw + 18, by, 4, 9);
      }
    });
  }

  // おまもり（ミスを1回身代わり）
  function charm() {
    return mk(26, 30, function (g) {
      g.strokeStyle = '#ffd23e';
      g.lineWidth = 2.4;
      g.beginPath(); g.arc(13, 6, 3.6, 0, TAU); g.stroke();
      rrect(g, 3, 8, 20, 20, 5);
      g.lineWidth = 4;
      g.strokeStyle = INK;
      g.stroke();
      g.fillStyle = lin(g, 0, 8, 0, 28, [0, '#ff7d94', 1, '#e8456a']);
      g.fill();
      g.fillStyle = '#ffe9a6';
      starPath(g, 13, 18.5, 6, 2.9, 5);
      g.fill();
    });
  }

  // ゴースト（さっきの じぶん）の印
  function ghostMark() {
    return mk(26, 28, function (g) {
      g.beginPath();
      g.moveTo(3, 26); g.lineTo(3, 12); g.arc(13, 12, 10, Math.PI, 0); g.lineTo(23, 26);
      g.lineTo(19.5, 22.5); g.lineTo(16.3, 26); g.lineTo(13, 22.5); g.lineTo(9.7, 26); g.lineTo(6.5, 22.5);
      g.closePath();
      g.lineWidth = 4;
      g.strokeStyle = INK;
      g.stroke();
      g.fillStyle = '#ffffff';
      g.fill();
      g.fillStyle = INK;
      ell(g, 9.5, 12, 2, 2.8); g.fill();
      ell(g, 16.5, 12, 2, 2.8); g.fill();
    });
  }

  // ---------------------------------------------------------------- キャラクター（丸と楕円の合成）
  // 返す形：{ body, ax, ay（足もとの中心。body の中の位置）, neck:[x,y]（マフラー・尾の付け根）, ear（あれば。うさぎの耳）, earAt:[x,y] }
  // まず全部の部品を太い線でなぞり、その上から塗る（重なった所の線が消えて、外側だけふちどりになる）

  function outlined(g, parts, lw) {
    var i;
    g.strokeStyle = INK;
    g.lineWidth = lw * 2;
    for (i = 0; i < parts.length; i++) { parts[i].path(g); g.stroke(); }
    for (i = 0; i < parts.length; i++) { parts[i].path(g); g.fillStyle = parts[i].fill; g.fill(); }
  }
  function face(g, cx, cy, s, cheek) {
    g.fillStyle = INK;
    ell(g, cx - 9 * s, cy, 3.3 * s, 4.6 * s); g.fill();
    ell(g, cx + 9 * s, cy, 3.3 * s, 4.6 * s); g.fill();
    g.fillStyle = '#ffffff';
    ell(g, cx - 10 * s, cy - 1.6 * s, 1.2 * s, 1.4 * s); g.fill();
    ell(g, cx + 8 * s, cy - 1.6 * s, 1.2 * s, 1.4 * s); g.fill();
    g.fillStyle = cheek;
    ell(g, cx - 16 * s, cy + 7 * s, 5 * s, 3.2 * s); g.fill();
    ell(g, cx + 16 * s, cy + 7 * s, 5 * s, 3.2 * s); g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.8 * s;
    g.beginPath();
    g.arc(cx, cy + 5 * s, 3.4 * s, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
  }

  function usagi() {
    var W = 96, H = 92;
    var body = mk(W, H, function (g) {
      outlined(g, [
        { fill: '#ffffff', path: function (g) { ell(g, 34, 84, 11, 6); } },                 // 足
        { fill: '#ffffff', path: function (g) { ell(g, 62, 84, 11, 6); } },
        { fill: '#ffffff', path: function (g) { ell(g, 48, 66, 24, 20); } },                // 体
        { fill: '#ffffff', path: function (g) { ell(g, 48, 34, 29, 26); } },                // 頭
      ], 2.6);
      g.fillStyle = 'rgba(190,210,245,0.55)';        // 下側の影
      ell(g, 48, 78, 18, 7); g.fill();
      face(g, 48, 34, 1, 'rgba(255,140,170,0.6)');
      g.fillStyle = '#ffb3c7';
      ell(g, 48, 37.5, 2.6, 1.9); g.fill();
    });
    var ear = mk(26, 54, function (g) {
      outlined(g, [{ fill: '#ffffff', path: function (g) { ell(g, 13, 28, 8.5, 24); } }], 2.6);
      g.fillStyle = '#ffc2d2';
      ell(g, 13, 27, 4, 17); g.fill();
    });
    return { body: body, ax: 48, ay: 89, neck: [48, 56], ear: ear, earAt: [[34, 14], [62, 14]], h: 92 };
  }

  function neko() {
    var W = 104, H = 88;
    var body = mk(W, H, function (g) {
      function earPath(x, dir) {
        return function (g) {
          g.beginPath();
          g.moveTo(x - 12 * dir, 22); g.quadraticCurveTo(x - 4 * dir, 0, x + 2 * dir, 3); g.quadraticCurveTo(x + 12 * dir, 12, x + 13 * dir, 26);
          g.closePath();
        };
      }
      outlined(g, [
        { fill: '#ffb24d', path: function (g) { g.beginPath(); g.moveTo(74, 70); g.bezierCurveTo(98, 72, 100, 50, 90, 40); g.bezierCurveTo(96, 54, 90, 62, 74, 60); g.closePath(); } },   // しっぽ
        { fill: '#ffb24d', path: function (g) { ell(g, 38, 80, 10, 6); } },
        { fill: '#ffb24d', path: function (g) { ell(g, 62, 80, 10, 6); } },
        { fill: '#ffb24d', path: function (g) { ell(g, 50, 64, 24, 19); } },
        { fill: '#ffb24d', path: earPath(30, 1) },
        { fill: '#ffb24d', path: earPath(70, -1) },
        { fill: '#ffb24d', path: function (g) { ell(g, 50, 36, 29, 25); } },
      ], 2.6);
      g.fillStyle = '#fff3dc';
      ell(g, 50, 44, 17, 12); g.fill();
      ell(g, 50, 70, 13, 10); g.fill();
      g.fillStyle = '#ff9fb5';
      g.beginPath(); g.moveTo(26, 19); g.quadraticCurveTo(29, 9, 33, 10); g.quadraticCurveTo(36, 14, 37, 20); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(74, 19); g.quadraticCurveTo(71, 9, 67, 10); g.quadraticCurveTo(64, 14, 63, 20); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(214,120,30,0.8)';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(44, 13); g.lineTo(45, 20); g.moveTo(50, 12); g.lineTo(50, 20); g.moveTo(56, 13); g.lineTo(55, 20); g.stroke();
      face(g, 50, 36, 1, 'rgba(255,120,120,0.5)');
      g.fillStyle = '#ff8fa6';
      ell(g, 50, 39.5, 2.4, 1.8); g.fill();
    });
    return { body: body, ax: 50, ay: 85, neck: [50, 55], h: 88 };
  }

  function hikouki() {
    var W = 110, H = 70;
    var body = mk(W, H, function (g) {
      // 右上へ飛ぶ紙ひこうき（3枚の面）
      var nose = [104, 14], tail = [8, 30], low = [36, 62], fold = [46, 40];
      g.strokeStyle = INK;
      g.lineWidth = 5.2;
      g.beginPath(); g.moveTo(nose[0], nose[1]); g.lineTo(tail[0], tail[1]); g.lineTo(fold[0], fold[1]); g.lineTo(low[0], low[1]); g.closePath(); g.stroke();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.moveTo(nose[0], nose[1]); g.lineTo(tail[0], tail[1]); g.lineTo(fold[0], fold[1]); g.closePath(); g.fill();
      g.fillStyle = '#cfe3fb';
      g.beginPath(); g.moveTo(nose[0], nose[1]); g.lineTo(fold[0], fold[1]); g.lineTo(low[0], low[1]); g.closePath(); g.fill();
      g.fillStyle = '#a9c8ef';
      g.beginPath(); g.moveTo(fold[0], fold[1]); g.lineTo(low[0], low[1]); g.lineTo(54, 44); g.closePath(); g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(nose[0], nose[1]); g.lineTo(fold[0], fold[1]); g.stroke();
      // 小さな顔（面の上）
      g.fillStyle = INK;
      ell(g, 62, 24, 2.4, 3.2); g.fill();
      ell(g, 74, 21.5, 2.4, 3.2); g.fill();
      g.fillStyle = 'rgba(255,140,170,0.6)';
      ell(g, 58, 30, 3.6, 2.2); g.fill();
    });
    return { body: body, ax: 46, ay: 64, neck: [22, 32], tilt: true, h: 70 };
  }

  function hoshi() {
    var W = 96, H = 96;
    var body = mk(W, H, function (g) {
      var c = 48;
      // 角を丸めた星：太い線でなぞって丸みを出す
      starPath(g, c, c + 2, 37, 19, 5);
      g.lineWidth = 15;
      g.strokeStyle = '#b9720a';
      g.stroke();
      g.lineWidth = 9.5;
      g.strokeStyle = '#ffd23e';
      g.stroke();
      g.fillStyle = lin(g, 0, 8, 0, 90, [0, '#fff6a8', 0.55, '#ffd23e', 1, '#ffb01f']);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)';
      ell(g, c - 9, c - 17, 8, 4.4, -0.5); g.fill();
      face(g, c, c + 2, 0.92, 'rgba(255,120,90,0.55)');
    });
    return { body: body, ax: 48, ay: 86, neck: [48, 54], spin: true, h: 96 };
  }

  // ---------------------------------------------------------------- 空

  var SKY = {
    town: ['#2f8de8', '#62bcff', '#c4ecff'],
    cloud: ['#3d9df2', '#93d8ff', '#f4fcff'],
    sunset: ['#5a6fd8', '#f38fb4', '#ffd685'],
    stars: ['#0b1046', '#1c2a7c', '#4a3f9c'],
    aurora: ['#050a2c', '#0d2b5c', '#1a6170'],
    moon: ['#02041c', '#0a1032', '#22205a'],
  };
  function skyStrip(cols) {
    var c = document.createElement('canvas');
    c.width = 4;
    c.height = 256;
    var g = c.getContext('2d');
    g.fillStyle = lin(g, 0, 0, 0, 256, [0, cols[0], 0.55, cols[1], 1, cols[2]]);
    g.fillRect(0, 0, 4, 256);
    return c;
  }
  // 雲の色合い（ゾーンごと）
  var CLOUD_TINT = {
    day: { body: '#ffffff', shade: '#cfe6fa', hi: '#ffffff', alpha: 0.96 },
    dusk: { body: '#fff0e2', shade: '#f6a9bb', hi: '#fffaf0', alpha: 0.95 },
    night: { body: '#8f9be8', shade: '#5a63c0', hi: '#c4cbff', alpha: 0.5 },
  };

  var Art = {
    spr: {},
    chara: {},
    sky: {},
    INK: INK,
    CHARA_IDS: ['usagi', 'hoshi', 'neko', 'hikouki'],
    rgb: rgb,
    // art2.js（あとから増えるキャラクター・図鑑・くもり星・ゾーンのしかけ）と分け合う道具
    _: { mk: mk, ell: ell, rrect: rrect, starPath: starPath, lin: lin, rad: rad, glow: glow, star5: star5, outlined: outlined, face: face, moon: moon, puffs: puffs, SKY: SKY },
    cloudSet: function (zoneId) { return zoneId === 'sunset' ? 'dusk' : zoneId === 'stars' || zoneId === 'aurora' || zoneId === 'moon' ? 'night' : 'day'; },

    init: function (color) {
      var s = Art.spr, c = rgb(color || '#ff6b9a'), k, i;
      s.glow = glow(128, [0, 'rgba(255,255,255,1)', 0.3, 'rgba(255,255,255,0.5)', 1, 'rgba(255,255,255,0)']);
      s.glowWarm = glow(128, [0, 'rgba(255,250,210,1)', 0.35, 'rgba(255,220,110,0.5)', 1, 'rgba(255,190,60,0)']);
      s.glowMe = glow(96, [0, 'rgba(255,255,255,1)', 0.3, 'rgba(' + c + ',0.7)', 1, 'rgba(' + c + ',0)']);
      s.dot = glow(24, [0, 'rgba(255,255,255,1)', 0.5, 'rgba(255,255,255,0.8)', 1, 'rgba(255,255,255,0)']);
      s.dotMe = glow(24, [0, 'rgba(255,255,255,1)', 0.4, 'rgba(' + c + ',0.95)', 1, 'rgba(' + c + ',0)']);
      s.spark = spark4();
      s.star = star5(44, '#fff6a8', '#ffc21f', '#b9720a');
      s.starSmall = star5(22, '#fffbd0', '#ffd84a', 'rgba(185,114,10,0.7)');
      s.platCloud = platCloud(190, 76, '#ffffff', '#c3ddf6', '#7da3d6');
      s.platDusk = platCloud(190, 76, '#fff3e6', '#f7b0bd', '#c9789a');
      s.platNight = platCloud(190, 76, '#dfe4ff', '#9aa5ea', '#5560b8');
      s.platSpring = platCloud(200, 78, '#ffe9f2', '#ffb3cf', '#e06c9c');
      s.coil = springCoil(60, 46);
      s.stepStar = stepStar(210, 120);
      s.rainbow = rainbow(360, 150);
      s.balloonA = balloon(64, 96, '#ff6b7d', '#ffd23e');
      s.balloonB = balloon(64, 96, '#5bc0ff', '#ffffff');
      s.moon = moon(72);
      s.town = town(800, 210);
      s.charm = charm();
      s.ghost = ghostMark();
      s.wave = mk(8, 160, function (g) {
        g.fillStyle = lin(g, 0, 0, 0, 160, [0, 'rgba(255,255,255,0)', 0.45, 'rgba(255,255,255,0.7)', 0.6, 'rgba(255,255,255,0.35)', 1, 'rgba(255,255,255,0)']);
        g.fillRect(0, 0, 8, 160);
      });
      s.windLine = mk(6, 120, function (g) {
        g.fillStyle = lin(g, 0, 0, 0, 120, [0, 'rgba(255,255,255,0)', 0.5, 'rgba(255,255,255,0.75)', 1, 'rgba(255,255,255,0)']);
        rrect(g, 1.5, 0, 3, 120, 1.5);
        g.fill();
      });
      // ながれ星モード（ギア5）の空：金色のもや（下ほど濃い）、ななめに降る流れ星、キャラクターの後ろで回る光の輪
      s.goldFog = mk(4, 64, function (g) {
        g.fillStyle = lin(g, 0, 0, 0, 64, [0, 'rgba(255,214,92,0)', 0.55, 'rgba(255,214,92,0.28)', 1, 'rgba(255,170,60,0.7)']);
        g.fillRect(0, 0, 4, 64);
      });
      s.overFog = mk(4, 64, function (g) {
        g.fillStyle = lin(g, 0, 0, 0, 64, [0, 'rgba(255,120,80,0)', 0.5, 'rgba(255,120,80,0.3)', 1, 'rgba(255,90,90,0.8)']);
        g.fillRect(0, 0, 4, 64);
      });
      // 上のふち用（上ほど濃い）。drawImage は負の高さでは裏返らないので、別に持つ
      s.overFogTop = mk(4, 64, function (g) {
        g.fillStyle = lin(g, 0, 0, 0, 64, [0, 'rgba(255,90,90,0.75)', 0.5, 'rgba(255,120,80,0.25)', 1, 'rgba(255,120,80,0)']);
        g.fillRect(0, 0, 4, 64);
      });
      // 流れ星：細い尾と明るい頭（たて向きに描いておき、回して使う。ななめの絵を四角ごと描くと、すきまだらけで重い）
      s.meteor = mk(16, 160, function (g) {
        g.fillStyle = lin(g, 0, 0, 0, 150, [0, 'rgba(255,255,255,0)', 0.6, 'rgba(255,244,190,0.5)', 1, 'rgba(255,255,255,1)']);
        rrect(g, 6, 0, 4, 152, 2);
        g.fill();
        g.fillStyle = rad(g, 8, 151, 8, [0, 'rgba(255,255,255,1)', 0.45, 'rgba(255,240,170,0.75)', 1, 'rgba(255,220,120,0)']);
        g.fillRect(0, 143, 16, 16);
      });
      s.rays = mk(200, 200, function (g) {
        var i, n = 10, a;
        g.translate(100, 100);
        g.fillStyle = rad(g, 0, 0, 100, [0, 'rgba(255,246,190,0.95)', 0.5, 'rgba(255,224,110,0.45)', 1, 'rgba(255,210,80,0)']);
        for (i = 0; i < n; i++) {
          a = i * TAU / n;
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(Math.cos(a - 0.14) * 100, Math.sin(a - 0.14) * 100);
          g.lineTo(Math.cos(a + 0.14) * 100, Math.sin(a + 0.14) * 100);
          g.closePath();
          g.fill();
        }
      });
      // 雲：形3つ × 色合い3つ × 大きさ2つ
      s.cloud = {};
      for (k in CLOUD_TINT) {
        s.cloud[k] = [];
        for (i = 0; i < 3; i++) s.cloud[k].push(cloud(220, 110, i, CLOUD_TINT[k]));
      }
      for (k in SKY) Art.sky[k] = skyStrip(SKY[k]);
      Art.chara.usagi = usagi();
      Art.chara.neko = neko();
      Art.chara.hikouki = hikouki();
      Art.chara.hoshi = hoshi();
      Art.chara.hikouki.noScarf = true;
      Art.chara.hoshi.noScarf = true;
      Art.chara.hoshi.glowTail = true;
      if (Art.more) Art.more();          // art2.js
    },
  };

  NB.Art = Art;
})();
