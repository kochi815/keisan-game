/*
 * ほしのぼり — 絵の部品。起動時に小さな Canvas へ1回だけ描いておき、毎フレームは drawImage で使い回す
 * （shadowBlur・毎フレームのグラデーション生成は使わない）。大きさは 1024×768 基準の px。
 * ここには道具と、光・粒・足場・しるし。キャラクターは artchara.js、空（雲・町・星・オーロラ・月）は artsky.js、
 * 図鑑・くもり星は art2.js。
 *
 *   NB.Art.init(playerColor)  →  NB.Art.spr.<名前>（canvas。.w / .h が論理サイズ）、NB.Art.chara.<id>、NB.Art.sky[zoneId]
 *
 * 絵の決まり：手前のもの（足場・キャラクター・しるし）は紺のふちどり。背景（空・雲・月）はふちどりなし。光は左上から。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var SS = 2;                       // 部品は 2 倍の解像度で描いておく（Retina 用）。大きくてぼけてよい背景は 1 倍
  var TAU = Math.PI * 2;
  var INK = '#27336e';              // ふちどりの色（切り絵の黒ではなく、空になじむ紺）

  function mk(w, h, fn, ss) {
    var c = document.createElement('canvas'), k = ss || SS;
    c.width = Math.ceil(w * k);
    c.height = Math.ceil(h * k);
    var g = c.getContext('2d');
    g.scale(k, k);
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
  // まず全部の部品を太い線でなぞり、その上から塗る（重なった所の線が消えて、外側だけふちどりになる）
  function outlined(g, parts, lw) {
    var i;
    g.strokeStyle = INK;
    g.lineWidth = lw * 2;
    for (i = 0; i < parts.length; i++) { parts[i].path(g); g.stroke(); }
    for (i = 0; i < parts.length; i++) { parts[i].path(g); g.fillStyle = parts[i].fill; g.fill(); }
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

  // 角の丸い星（つやつき）。edge = ふちどりの色
  function star5(size, c0, c1, edge) {
    return mk(size, size, function (g) {
      var c = size / 2, cy = c + size * 0.03, R = size * 0.38, r = size * 0.19;
      starPath(g, c, cy, R, r, 5);
      g.lineWidth = size * 0.2; g.strokeStyle = edge; g.stroke();
      g.lineWidth = size * 0.1; g.strokeStyle = c1; g.stroke();
      g.fillStyle = lin(g, 0, size * 0.1, 0, size * 0.9, [0, c0, 1, c1]);
      g.fill();
      g.save();
      starPath(g, c, cy, R + size * 0.04, r + size * 0.03, 5); g.clip();
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.beginPath(); g.moveTo(c, 0); g.lineTo(c - size * 0.34, size * 0.44); g.lineTo(c - size * 0.06, size * 0.46); g.closePath(); g.fill();
      g.restore();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      ell(g, c - size * 0.11, c - size * 0.13, size * 0.065, size * 0.04, -0.6);
      g.fill();
    });
  }

  // 雲のかけら（ふみきりで足もとの雲がはじける・沈む雲がちぎれる）
  function puff(size, hi, sh) {
    return mk(size, size, function (g) {
      var c = size / 2, list = [[-0.14, 0.06, 0.2], [0.14, 0.08, 0.18], [0, -0.08, 0.22]], i, p;
      for (i = 0; i < list.length; i++) {
        p = list[i];
        g.fillStyle = rad(g, c + p[0] * size - p[2] * size * 0.3, c + p[1] * size - p[2] * size * 0.35, p[2] * size * 1.3, [0, hi, 0.6, hi, 1, sh]);
        ell(g, c + p[0] * size, c + p[1] * size, p[2] * size, p[2] * size); g.fill();
      }
    });
  }

  // ---------------------------------------------------------------- 足場

  function puffs(g, w, h, list, dy, grow) {
    g.beginPath();
    for (var i = 0; i < list.length; i++) {
      var p = list[i], r = p[2] * h * 1.25 + (grow || 0);
      g.moveTo(p[0] * w + r, p[1] * h + dy);
      g.arc(p[0] * w, p[1] * h + dy, r, 0, TAU);
    }
  }
  // 足場の雲：上はもこもこ、下は平ら。ふちどりつきで「乗れる」ことがわかるように。t = { hi, mid, sh, edge, base }
  function platCloud(w, h, t) {
    return mk(w, h, function (g) {
      var list = [[0.13, 0.58, 0.16], [0.3, 0.44, 0.22], [0.5, 0.37, 0.26], [0.7, 0.45, 0.22], [0.87, 0.59, 0.15]], i, p, r;
      function shapeAt(dy, grow) {
        puffs(g, w, h, list, dy, grow);
        // 下の平らな所（同じ道すじに足す。角は丸く）
        var x = w * 0.06 - grow, y = h * 0.5 + dy, ww = w * 0.88 + grow * 2, hh = h * 0.27 + grow, rr = h * 0.13;
        g.moveTo(x + rr, y);
        g.arcTo(x + ww, y, x + ww, y + hh, rr); g.arcTo(x + ww, y + hh, x, y + hh, rr);
        g.arcTo(x, y + hh, x, y, rr); g.arcTo(x, y, x + ww, y, rr);
        g.closePath();
      }
      shapeAt(h * 0.02, 3.2);
      g.fillStyle = t.edge; g.fill();
      shapeAt(0, 0);
      g.fillStyle = t.mid; g.fill();
      g.save();
      shapeAt(0, 0); g.clip();
      // ひとつひとつの こぶに、左上からの光
      for (i = 0; i < list.length; i++) {
        p = list[i]; r = p[2] * h * 1.25;
        g.fillStyle = rad(g, p[0] * w - r * 0.3, p[1] * h - r * 0.4, r * 1.3, [0, t.hi, 0.55, t.hi, 1, t.sh]);
        ell(g, p[0] * w, p[1] * h, r, r); g.fill();
      }
      g.fillStyle = lin(g, 0, h * 0.5, 0, h * 0.82, [0, 'rgba(' + t.base + ',0)', 1, 'rgba(' + t.base + ',0.75)']);
      g.fillRect(0, h * 0.48, w, h * 0.4);
      g.restore();
      g.fillStyle = 'rgba(255,255,255,0.9)';
      ell(g, w * 0.44, h * 0.19, w * 0.1, h * 0.04, -0.14); g.fill();
      ell(g, w * 0.26, h * 0.31, w * 0.04, h * 0.026, -0.3); g.fill();
    });
  }
  var PLAT = {
    day: { hi: '#ffffff', mid: '#eef6ff', sh: '#cfe2f8', edge: '#6d93cf', base: '150,186,232' },
    dusk: { hi: '#fffaf0', mid: '#ffe6dc', sh: '#f8b9c4', edge: '#c0739a', base: '236,150,176' },
    night: { hi: '#f1f3ff', mid: '#d3d9ff', sh: '#a3aeee', edge: '#4c57b0', base: '130,142,224' },
    spring: { hi: '#fff4f9', mid: '#ffd9e8', sh: '#ffaecb', edge: '#d9628f', base: '255,140,180' },
  };

  // ばね：金色のコイル（手前の半分と奥の半分をかさねて、巻いて見せる）
  function springCoil(w, h) {
    return mk(w, h, function (g) {
      var n = 4, i, y, step = (h - 10) / n, rx = w * 0.36, ry = step * 0.42;
      for (i = 0; i < n; i++) {                       // 奥
        y = 6 + step * (i + 0.5);
        g.strokeStyle = '#8a5206'; g.lineWidth = 7; g.beginPath(); g.ellipse(w / 2, y, rx, ry, 0, Math.PI, TAU); g.stroke();
        g.strokeStyle = '#d99a12'; g.lineWidth = 4; g.beginPath(); g.ellipse(w / 2, y, rx, ry, 0, Math.PI, TAU); g.stroke();
      }
      for (i = 0; i < n; i++) {                       // 手前
        y = 6 + step * (i + 0.5);
        g.strokeStyle = '#8a5206'; g.lineWidth = 7.5; g.beginPath(); g.ellipse(w / 2, y, rx, ry, 0, 0, Math.PI); g.stroke();
        g.strokeStyle = '#ffd23e'; g.lineWidth = 4.5; g.beginPath(); g.ellipse(w / 2, y, rx, ry, 0, 0, Math.PI); g.stroke();
        g.strokeStyle = '#fff6c2'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(w / 2, y - 0.8, rx * 0.9, ry * 0.9, 0, 0.55 * Math.PI, 0.85 * Math.PI); g.stroke();
      }
    });
  }

  // ふみきり星：上から見おろした、平たい星の台。キャラクター（白いうさぎ・黄色いながれ星）と色も形もかぶらないよう、
  // こいオレンジ金・白いふち・まん中に足もとのかげ。cols = [厚み, ふち, 白ふち, 面の上, 面のまん中, 面の下, かげ]
  function stepStar(w, h, cols) {
    return mk(w, h, function (g) {
      g.save();
      g.translate(w / 2, h * 0.5);
      g.scale(1, 0.4);
      // 厚み（下にずらした影色）
      starPath(g, 0, w * 0.075, w * 0.47, w * 0.25, 5);
      g.lineWidth = 12; g.strokeStyle = cols[1]; g.stroke();
      g.fillStyle = cols[0]; g.fill();
      starPath(g, 0, 0, w * 0.47, w * 0.25, 5);
      g.lineWidth = 12; g.strokeStyle = cols[1]; g.stroke();
      g.lineWidth = 5; g.strokeStyle = cols[2]; g.stroke();
      g.fillStyle = lin(g, 0, -w * 0.5, 0, w * 0.5, [0, cols[3], 0.5, cols[4], 1, cols[5]]);
      g.fill();
      // 面のつや（上の角から）
      g.save();
      starPath(g, 0, 0, w * 0.47, w * 0.25, 5); g.clip();
      g.fillStyle = 'rgba(255,255,255,0.32)';
      g.beginPath(); g.moveTo(0, -w * 0.5); g.lineTo(-w * 0.44, -w * 0.02); g.lineTo(-w * 0.1, w * 0.02); g.closePath(); g.fill();
      g.restore();
      g.fillStyle = cols[6];
      ell(g, 0, w * 0.02, w * 0.2, w * 0.13);
      g.fill();
      g.restore();
    });
  }

  function rainbow(w, h) {
    return mk(w, h, function (g) {
      var cols = ['#ff7d8f', '#ffae5c', '#ffe680', '#8ee59c', '#6cc8ff', '#b09cff'], i;
      g.lineCap = 'butt';
      for (i = 0; i < cols.length; i++) {
        g.strokeStyle = cols[i];
        g.lineWidth = h * 0.088;
        g.globalAlpha = 0.9;
        g.beginPath();
        g.ellipse(w / 2, h * 1.02, w * 0.47 - i * h * 0.08, h * 0.95 - i * h * 0.08, 0, Math.PI, TAU);
        g.stroke();
      }
      // 両端を空にとかす
      g.globalCompositeOperation = 'destination-out';
      g.globalAlpha = 1;
      g.fillStyle = lin(g, 0, h * 0.4, 0, h, [0, 'rgba(0,0,0,0)', 1, 'rgba(0,0,0,1)']);
      g.fillRect(0, 0, w, h);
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

  var Art = {
    spr: {},
    chara: {},
    sky: {},
    INK: INK,
    CHARA_IDS: ['usagi', 'hoshi', 'neko', 'hikouki'],
    rgb: rgb,
    // artchara.js / artsky.js / art2.js と分け合う道具
    _: { mk: mk, ell: ell, rrect: rrect, starPath: starPath, lin: lin, rad: rad, glow: glow, star5: star5, outlined: outlined, puffs: puffs },
    cloudSet: function (zoneId) { return zoneId === 'sunset' ? 'dusk' : zoneId === 'stars' || zoneId === 'aurora' || zoneId === 'moon' ? 'night' : 'day'; },

    init: function (color) {
      var s = Art.spr, c = rgb(color || '#ff6b9a');
      s.glow = glow(128, [0, 'rgba(255,255,255,1)', 0.3, 'rgba(255,255,255,0.5)', 1, 'rgba(255,255,255,0)']);
      s.glowWarm = glow(128, [0, 'rgba(255,250,210,1)', 0.35, 'rgba(255,220,110,0.5)', 1, 'rgba(255,190,60,0)']);
      s.glowMe = glow(96, [0, 'rgba(255,255,255,1)', 0.3, 'rgba(' + c + ',0.7)', 1, 'rgba(' + c + ',0)']);
      s.dot = glow(24, [0, 'rgba(255,255,255,1)', 0.5, 'rgba(255,255,255,0.8)', 1, 'rgba(255,255,255,0)']);
      s.dotMe = glow(24, [0, 'rgba(255,255,255,1)', 0.4, 'rgba(' + c + ',0.95)', 1, 'rgba(' + c + ',0)']);
      s.spark = spark4();
      s.star = star5(44, '#fff8b8', '#ffc21f', '#b9720a');
      s.starSmall = star5(22, '#fffbd0', '#ffd84a', 'rgba(185,114,10,0.75)');
      s.starPale = star5(22, '#ffffff', '#cfe0ff', 'rgba(110,130,220,0.55)');     // 夜の空のつぶ（金色は暗い空でにごる）
      s.puff = puff(40, '#ffffff', '#d3e6fa');
      s.puffDusk = puff(40, '#fffaf0', '#f8b9c4');
      s.puffNight = puff(40, '#eef1ff', '#a3aeee');
      s.platCloud = platCloud(190, 76, PLAT.day);
      s.platDusk = platCloud(190, 76, PLAT.dusk);
      s.platNight = platCloud(190, 76, PLAT.night);
      s.platSpring = platCloud(200, 78, PLAT.spring);
      s.coil = springCoil(60, 46);
      s.stepStar = stepStar(210, 120, ['#c9780c', '#a65a06', '#fff3c4', '#ffe07a', '#ffb52e', '#ff8f1f', 'rgba(120,60,0,0.28)']);
      s.rainbow = rainbow(360, 150);
      s.charm = charm();
      s.ghost = ghostMark();
      s.wave = mk(8, 160, function (g) {
        g.fillStyle = lin(g, 0, 0, 0, 160, [0, 'rgba(255,255,255,0)', 0.42, 'rgba(255,255,255,0.55)', 0.5, 'rgba(255,255,255,0.95)', 0.56, 'rgba(255,255,255,0.4)', 1, 'rgba(255,255,255,0)']);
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
        g.beginPath(); g.moveTo(7.2, 0); g.lineTo(8.8, 0); g.lineTo(10.4, 152); g.lineTo(5.6, 152); g.closePath();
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
      Art.initSky();                     // artsky.js
      Art.initChara(color || '#ff6b9a'); // artchara.js
      if (Art.more) Art.more();          // art2.js
    },
  };

  NB.Art = Art;
})();
