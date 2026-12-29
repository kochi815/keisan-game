/*
 * ランチャーの絵（すべて Canvas で描く。画像ファイル・絵文字は使わない）。
 *   KG.LauncherArt.sky(skyCanvas, fxCanvas)  うしろの空。→ { burst(x, y, opts), mood(name), … }
 *       mood ＝ 'who'（夜明け前の夕やけ色。だれが あそぶ？）/ 'asa'（小2のホーム：さくら色の朝）/ 'yoru'（小5のホーム：天の川の夜）
 *   KG.LauncherArt.emblem(canvas, id)         プレイヤーのしるし（あおい＝星、ゆき＝三日月、ともだち＝わっかの星。顔つき）
 *   KG.LauncherArt.gameA(canvas, look, grade) / gameB(canvas, look, grade, day)   ゲームカードの見出し絵
 *       小2＝さくらの朝・ひるの空（丸くて明るい）、小5＝月夜の一騎打ち・宇宙の入口（こい色・主人公を大きく）。
 *       look ＝ KG.LauncherGames.look(id, profile)。主人公・敵・キャラクターはゲーム本体の絵で、着がえ・とった国の旗・届いた空の色が入る
 *   KG.LauncherArt.icon(canvas, name, color)  小さな絵（note / back / people / play / close / hand）
 *   KG.LauncherArt.star(c, x, y, r, color, rot)   角の丸い星
 * 静かな絵は大きさが決まったときに1回だけ描く。動くのは星空の上の層（fx）だけで、光は起動時に作ったスプライトを drawImage する。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var Art = (KG.LauncherArt = {});
  var TAU = Math.PI * 2;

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

  // 要素の大きさ × DPR（最大2）に合わせる。→ { c, w, h }（c は CSS px で描ける）
  function prep(canvas) {
    var r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    var c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { c: c, w: w, h: h };
  }
  Art.prep = prep;

  function starPath(c, x, y, R, r, rot) {
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = (rot || 0) - Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R;
      if (i) c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); else c.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    c.closePath();
  }
  // 角の丸い星（同じ色の太い線でふちを丸める）
  function star(c, x, y, R, color, rot) {
    c.fillStyle = color; c.strokeStyle = color; c.lineJoin = 'round'; c.lineWidth = R * 0.3;
    starPath(c, x, y, R * 0.86, R * 0.43, rot);
    c.fill(); c.stroke();
  }
  Art.star = star;

  // 4つの光のすじ（きらめき）
  function sparkle(c, x, y, R, color) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x, y - R); c.quadraticCurveTo(x + R * 0.12, y - R * 0.12, x + R, y);
    c.quadraticCurveTo(x + R * 0.12, y + R * 0.12, x, y + R);
    c.quadraticCurveTo(x - R * 0.12, y + R * 0.12, x - R, y);
    c.quadraticCurveTo(x - R * 0.12, y - R * 0.12, x, y - R);
    c.fill();
  }
  function glow(c, x, y, r, rgb, a) {
    var g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }
  // なだらかな丘の線（左下から右下までを閉じる）
  function hill(c, w, h, y0, amp, waves, phase) {
    c.beginPath();
    c.moveTo(0, h);
    for (var x = 0; x <= w; x += 8) c.lineTo(x, y0 + Math.sin(x / w * waves * TAU + phase) * amp + Math.sin(x / w * waves * 2.7 * TAU + phase * 1.7) * amp * 0.25);
    c.lineTo(w, h);
    c.closePath();
  }
  function cloud(c, x, y, s, fill, shade) {
    var parts = [[-0.9, 0.1, 0.5], [-0.35, -0.25, 0.62], [0.3, -0.12, 0.55], [0.85, 0.12, 0.42], [0, 0.2, 0.6]];
    if (shade) {
      c.fillStyle = shade;
      c.beginPath();
      parts.forEach(function (p) { c.moveTo(x + p[0] * s + p[2] * s, y + p[1] * s + s * 0.16); c.arc(x + p[0] * s, y + p[1] * s + s * 0.16, p[2] * s, 0, TAU); });
      c.fill();
    }
    c.fillStyle = fill;
    c.beginPath();
    parts.forEach(function (p) { c.moveTo(x + p[0] * s + p[2] * s, y + p[1] * s); c.arc(x + p[0] * s, y + p[1] * s, p[2] * s, 0, TAU); });
    c.fill();
  }

  // ================================================================ プレイヤーのしるし
  Art.emblem = function (canvas, id) {
    var p = prep(canvas), c = p.c, s = Math.min(p.w, p.h), cx = p.w / 2, cy = p.h / 2, g;
    c.clearRect(0, 0, p.w, p.h);
    if (id === 'aoi') {
      glow(c, cx, cy, s * 0.5, '170,225,255', 0.55);
      c.save(); c.translate(cx, cy + s * 0.02); c.rotate(-0.12);
      star(c, 0, s * 0.03, s * 0.4, 'rgba(20,50,140,.35)');
      g = c.createLinearGradient(0, -s * 0.38, 0, s * 0.36);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#d5efff'); g.addColorStop(1, '#7cc4ff');
      star(c, 0, 0, s * 0.4, g);
      // ほほえみ
      c.fillStyle = '#2456b8';
      c.beginPath(); c.arc(-s * 0.075, -s * 0.005, s * 0.024, 0, TAU); c.arc(s * 0.075, -s * 0.005, s * 0.024, 0, TAU); c.fill();
      c.strokeStyle = '#2456b8'; c.lineWidth = s * 0.02; c.lineCap = 'round';
      c.beginPath(); c.arc(0, s * 0.03, s * 0.05, 0.18 * Math.PI, 0.82 * Math.PI); c.stroke();
      c.fillStyle = 'rgba(255,150,170,.55)';
      c.beginPath(); c.arc(-s * 0.14, s * 0.045, s * 0.03, 0, TAU); c.arc(s * 0.14, s * 0.045, s * 0.03, 0, TAU); c.fill();
      c.restore();
      sparkle(c, cx + s * 0.34, cy - s * 0.3, s * 0.09, '#fff');
      sparkle(c, cx - s * 0.38, cy + s * 0.26, s * 0.055, '#e6f6ff');
    } else if (id === 'yuki') {
      glow(c, cx, cy, s * 0.5, '225,200,255', 0.5);
      // 三日月：大きな円から、ずらした円をくりぬく
      var off = document.createElement('canvas'), k = canvas.width / p.w;
      off.width = canvas.width; off.height = canvas.height;
      var o = off.getContext('2d');
      o.setTransform(k, 0, 0, k, 0, 0);
      g = o.createLinearGradient(cx - s * 0.3, cy - s * 0.35, cx + s * 0.2, cy + s * 0.35);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#f1e3ff'); g.addColorStop(1, '#c9a8ff');
      o.fillStyle = g;
      o.beginPath(); o.arc(cx - s * 0.03, cy, s * 0.36, 0, TAU); o.fill();
      o.globalCompositeOperation = 'destination-out';
      o.beginPath(); o.arc(cx + s * 0.13, cy - s * 0.08, s * 0.3, 0, TAU); o.fill();
      c.save(); c.globalAlpha = 0.35; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(off, 0, canvas.height * 0.022); c.restore();
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(off, 0, 0); c.restore();
      star(c, cx + s * 0.2, cy - s * 0.03, s * 0.115, '#fff3b0', 0.2);
      sparkle(c, cx + s * 0.33, cy - s * 0.32, s * 0.075, '#fff');
      sparkle(c, cx + s * 0.06, cy + s * 0.3, s * 0.045, '#f4e9ff');
      sparkle(c, cx - s * 0.4, cy - s * 0.3, s * 0.04, '#f4e9ff');
    } else {
      glow(c, cx, cy, s * 0.48, '170,255,235', 0.4);
      c.save(); c.translate(cx, cy); c.rotate(-0.35);
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = s * 0.035;
      c.beginPath(); c.ellipse(0, s * 0.035, s * 0.42, s * 0.12, 0, Math.PI, TAU); c.stroke();
      g = c.createLinearGradient(0, -s * 0.28, 0, s * 0.28);
      g.addColorStop(0, '#e9fff8'); g.addColorStop(1, '#4fd1b5');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, s * 0.28, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.ellipse(-s * 0.09, -s * 0.14, s * 0.07, s * 0.035, -0.5, 0, TAU); c.fill();
      // ほほえみ（わっかの上に、2つの目と口）
      c.save(); c.rotate(0.35);
      c.fillStyle = '#0f6b57';
      c.beginPath(); c.arc(-s * 0.075, -s * 0.075, s * 0.024, 0, TAU); c.arc(s * 0.075, -s * 0.075, s * 0.024, 0, TAU); c.fill();
      c.strokeStyle = '#0f6b57'; c.lineWidth = s * 0.02; c.lineCap = 'round';
      c.beginPath(); c.arc(0, -s * 0.045, s * 0.05, 0.18 * Math.PI, 0.82 * Math.PI); c.stroke();
      c.fillStyle = 'rgba(255,150,170,.6)';
      c.beginPath(); c.arc(-s * 0.135, -s * 0.03, s * 0.028, 0, TAU); c.arc(s * 0.135, -s * 0.03, s * 0.028, 0, TAU); c.fill();
      c.restore();
      c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = s * 0.035; c.lineCap = 'butt';
      c.beginPath(); c.ellipse(0, s * 0.035, s * 0.42, s * 0.12, 0, 0, Math.PI); c.stroke();
      c.restore();
      sparkle(c, cx + s * 0.32, cy - s * 0.3, s * 0.07, '#fff');
      sparkle(c, cx - s * 0.36, cy + s * 0.28, s * 0.045, '#e6fff8');
    }
  };

  // ともだちの学年えらびのボタンの絵：i ＝ 0（1・2年）1（3・4年）2（5・6年）。出る計算の見本と、いっしょに遊ぶ子（pic ＝ function (c, x, y, r)。無ければ星）
  Art.band = function (canvas, i, pic) {
    var p = prep(canvas), c = p.c, w = p.w, h = p.h, u = h / 230, B = [['#8fdcff', '#e6fbd8', '#7fcf7a'], ['#7fb4ff', '#ffe2ee', '#ffffff'], ['#2a2f86', '#a05ab0', '#1a1c5c']][i], g = c.createLinearGradient(0, 0, 0, h), eq = ['8+5', '56÷7', '1.2×5'][i], j, R = rng(4 + i);
    g.addColorStop(0, B[0]); g.addColorStop(1, B[1]); c.fillStyle = g; c.fillRect(0, 0, w, h);
    if (i === 2) for (j = 0; j < 40; j++) { c.fillStyle = 'rgba(255,255,255,' + (0.3 + R() * 0.7).toFixed(2) + ')'; c.beginPath(); c.arc(R() * w, R() * h * 0.8, (0.7 + R() * 1.3) * u, 0, TAU); c.fill(); }
    if (i === 1) { cloud(c, w * 0.2, h * 1.0, 46 * u, B[2]); cloud(c, w * 0.62, h * 1.04, 52 * u, B[2]); cloud(c, w * 0.96, h * 0.98, 40 * u, B[2]); }
    else { c.fillStyle = B[2]; hill(c, w, h, h * 0.84, h * 0.04, 1.1, 0.8 + i * 2); c.fill(); }
    if (i === 0) for (j = 0; j < 14; j++) { c.fillStyle = ['#ffffff', '#ffe27a', '#ffb0cf'][j % 3]; c.beginPath(); c.arc(R() * w, h * (0.88 + R() * 0.1), (2 + R() * 2) * u, 0, TAU); c.fill(); }
    glow(c, w * 0.5, h * 0.64, h * 0.5, '255,255,255', i === 2 ? 0.25 : 0.55);
    if (pic) pic(c, w * 0.5, h * 0.66, h * 0.33); else star(c, w * 0.5, h * 0.66, h * 0.24, '#ffd23f', 0.1);
    // 計算の見本の札
    c.font = Math.round(36 * u) + "px 'KG Round',sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle';
    var bw = c.measureText(eq).width + 40 * u;
    c.fillStyle = 'rgba(20,30,90,.22)'; rr(c, w / 2 - bw / 2, 15 * u, bw, 52 * u, 18 * u); c.fill();
    c.fillStyle = '#ffffff'; rr(c, w / 2 - bw / 2, 11 * u, bw, 52 * u, 18 * u); c.fill();
    c.fillStyle = '#2b3a8c'; c.fillText(eq, w / 2, 38 * u);
  };

  // ロゴの横の星
  Art.logoStar = function (canvas) {
    var p = prep(canvas), c = p.c, s = Math.min(p.w, p.h), g;
    c.clearRect(0, 0, p.w, p.h);
    glow(c, p.w / 2, p.h / 2, s * 0.5, '255,220,120', 0.6);
    c.save(); c.translate(p.w / 2, p.h / 2 + s * 0.02); c.rotate(0.18);
    star(c, 0, s * 0.03, s * 0.36, 'rgba(140,70,0,.5)');
    g = c.createLinearGradient(0, -s * 0.36, 0, s * 0.36);
    g.addColorStop(0, '#fff6c2'); g.addColorStop(0.5, '#ffd23f'); g.addColorStop(1, '#ff9f1a');
    star(c, 0, 0, s * 0.36, g);
    c.restore();
    sparkle(c, p.w * 0.8, p.h * 0.2, s * 0.1, '#fff');
  };

  // ================================================================ ゲームA：夕やけの戦場（主人公と敵は、ゲーム本体の絵）
  // 両はしが細くなる三日月の刃（外は円弧、内はふくらみの小さい曲線）
  function blade(c, cx, cy, R, a0, a1, thick, color) {
    var am = (a0 + a1) / 2, rc = 2 * (R - thick) - R * Math.cos((a1 - a0) / 2);
    c.fillStyle = color;
    c.beginPath();
    c.arc(cx, cy, R, a0, a1);
    c.quadraticCurveTo(cx + Math.cos(am) * rc, cy + Math.sin(am) * rc, cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
    c.closePath();
    c.fill();
  }

  // look（launcher/games.js の look('zuba', …)）が無いときは、背景だけを描く
  // 小2と小5で、時間帯・構図・主人公の大きさを変える（前は 服の色がちがうだけの同じ絵で、「妹と ほとんど同じ画面」と言われた）
  var A2 = { sky: ['#58b4f4', '#a9dcfb', '#ffe9f0', '#ffcfe0', '#ffe8b8'], sun: ['#fffdf2', '#ffe9a8'], ray: ['rgba(255,255,255,.3)', 'rgba(255,236,190,.16)'],
    far: '#e58fb8', mid: '#8fcf8a', near: '#58b06c', pole: '#5a3f7a', arc: ['rgba(255,150,190,.38)', '#ff8fb8', '#fffbe8'], line: 'rgba(255,255,255,.9)' };
  var A5 = { sky: ['#070a2c', '#171b5e', '#3a2c86', '#84418f', '#f07a68'], far: '#241b5c', mid: '#171247', near: '#0d0b33', pole: '#0a0826',
    arc: ['rgba(120,200,255,.34)', '#8fd6ff', '#ffffff'], line: 'rgba(200,232,255,.85)' };
  // とった国の旗（国を1つ取るたびに1本ふえる）。3つとも おうかんの国は、金の旗と きらめき
  function flagsOn(c, w, h, u, look, S, y0) {
    for (var i = 0; i < (look ? look.flags : 0); i++) {
      var fx = w * (0.06 + i * 0.125), fy = y0 + Math.sin(fx / w * 1.3 * TAU + 0.6) * h * 0.05 + 2 * u, gold = look.gold && look.gold[i];
      c.strokeStyle = S.pole; c.lineWidth = 2.6 * u; c.lineCap = 'round'; c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx, fy - 27 * u); c.stroke();
      if (gold) glow(c, fx + 6 * u, fy - 21 * u, 26 * u, '255,232,140', 0.9);
      c.fillStyle = gold ? '#ffd84a' : '#ffffff'; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(fx, fy - 27 * u); c.lineTo(fx + 17 * u, fy - 21.5 * u); c.lineTo(fx, fy - 15 * u); c.closePath(); c.fill(); c.stroke();
      if (gold) { star(c, fx + 1 * u, fy - 30 * u, 5.5 * u, '#fff3b0', 0); sparkle(c, fx + 15 * u, fy - 29 * u, 5 * u, '#fff'); }
    }
  }
  // さくらの木（みきと、まるい花のかたまり）
  function sakura(c, x, y, s) {
    c.strokeStyle = '#8a5a6a'; c.lineCap = 'round'; c.lineWidth = s * 0.16;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - s * 0.06, y - s * 0.5, x + s * 0.08, y - s * 0.95); c.moveTo(x, y - s * 0.55); c.quadraticCurveTo(x + s * 0.28, y - s * 0.75, x + s * 0.46, y - s * 0.95); c.stroke();
    [['#ff9fc4', 0.06], ['#ffc2da', 0], ['#ffe0ec', -0.1]].forEach(function (q, j) {
      c.fillStyle = q[0]; c.beginPath();
      [[-0.42, -0.98, 0.34], [0.02, -1.26, 0.42], [0.5, -1.08, 0.36], [0.16, -0.92, 0.34], [0.78, -0.86, 0.22]].forEach(function (p) {
        var r = p[2] * s * (1 - j * 0.24), px = x + (p[0] - j * 0.03) * s, py = y + (p[1] + q[1] - j * 0.05) * s;
        c.moveTo(px + r, py); c.arc(px, py, r, 0, TAU);
      });
      c.fill();
    });
  }
  function petal(c, x, y, r, rot, col) { c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = col; c.beginPath(); c.moveTo(0, -r); c.quadraticCurveTo(r * 0.95, -r * 0.4, 0, r); c.quadraticCurveTo(-r * 0.95, -r * 0.4, 0, -r); c.fill(); c.restore(); }
  function skyFill(c, w, h, col) {
    var g = c.createLinearGradient(0, 0, 0, h);
    [0, 0.26, 0.52, 0.78, 1].forEach(function (at, j) { g.addColorStop(at, col[j]); });
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }
  function rays(c, x, y, w, col) {
    c.save(); c.translate(x, y); c.rotate(0.1);
    for (var i = 0; i < 18; i++) { c.rotate(TAU / 18); c.fillStyle = col[i % 2]; c.beginPath(); c.moveTo(0, 0); c.lineTo(-w * 0.1, -w * 1.2); c.lineTo(w * 0.1, -w * 1.2); c.closePath(); c.fill(); }
    c.restore();
  }
  // 斬撃（主人公の手もとを中心にした三日月。敵は左から来る。ゲームと同じ向き）と、吹き飛ぶモクモク・いきおいの線
  function slash(c, u, bx, by, BR, S, look, mobs) {
    var PI = Math.PI;
    blade(c, bx, by, BR * 1.06, PI - 0.3, PI + 1.75, BR * 0.2, S.arc[0]);
    blade(c, bx, by, BR, PI - 0.22, PI + 1.65, BR * 0.13, S.arc[1]);
    blade(c, bx, by, BR * 0.985, PI - 0.14, PI + 1.52, BR * 0.06, S.arc[2]);
    if (!look) return;
    c.strokeStyle = S.line; c.lineCap = 'round'; c.lineWidth = 2.4 * u;
    mobs.forEach(function (m, j) {
      var a = PI + m[0], cos = Math.cos(a), sin = Math.sin(a), r = BR * m[1], q, aa, r1 = r - 34 * m[2] * u;
      for (q = -1; q <= 1; q++) {
        aa = a + q * 0.09;
        if (r1 - BR * 1.08 < 4 * u) break;
        c.beginPath(); c.moveTo(bx + Math.cos(aa) * r1, by + Math.sin(aa) * r1); c.lineTo(bx + Math.cos(aa) * Math.max(BR * 1.08, r1 - (q ? 9 : 16) * u), by + Math.sin(aa) * Math.max(BR * 1.08, r1 - (q ? 9 : 16) * u)); c.stroke();
      }
      look.mob(c, bx + cos * r, by + sin * r, m[2] * u, m[3], j + 1);
    });
  }
  // 空へ帰る星
  function homeStars(c, w, h, u, list) {
    list.forEach(function (s) {
      glow(c, w * s[0], h * s[1], s[2] * u * 2.3, '255,236,150', 0.55);
      star(c, w * s[0], h * s[1], s[2] * u, '#ffd95a', s[3]);
      star(c, w * s[0], h * s[1] - u, s[2] * u * 0.6, '#fffbe0', s[3]);
    });
  }

  // 強敵に勝った国の数：金の丸に つの（左上。0 なら描かない）
  function strongMark(c, x, y, r, n) {
    if (!(n > 0)) return;
    glow(c, x, y, r * 2.1, '255,226,120', 0.6);
    c.fillStyle = '#ffb52e'; c.strokeStyle = '#7a4208'; c.lineWidth = r * 0.12; c.lineJoin = 'round';
    [1, -1].forEach(function (s) { c.save(); c.translate(x, y); c.scale(s * r / 38, r / 38); c.beginPath(); c.moveTo(12, -32); c.quadraticCurveTo(26, -34, 27, -51); c.quadraticCurveTo(42, -36, 31, -18); c.closePath(); c.restore(); c.fill(); c.stroke(); });
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = '#ffcf3a'; c.fill(); c.stroke();
    c.beginPath(); c.arc(x, y, r * 0.74, 0, TAU); c.fillStyle = '#fff3c4'; c.fill();
    if (n > 1) { c.fillStyle = '#7a3d00'; c.font = Math.round(r * 1.05) + "px 'KG Pop','KG Round',sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), x, y + r * 0.04); }
    else star(c, x, y + r * 0.02, r * 0.52, '#f29a00', 0);
  }
  // さいごに負けた強敵（launcher/games.js の foe）：左から にらんでいる。頭の上に、のこりの体力の棒。勝つと いなくなる
  function foeOn(c, w, h, u, foe) {
    var x = w * 0.18, y = h * 1.02, k = 0.72 * u, bw = 128 * u, bh = 15 * u, bx = Math.max(10 * u, x - bw / 2), by = h * 0.86;
    glow(c, x, y - 80 * u, 128 * u, '255,80,70', 0.6);
    foe.draw(c, x, y, k);
    c.fillStyle = '#ffffff'; rr(c, bx - 4 * u, by - 4 * u, bw + 8 * u, bh + 8 * u, 11.5 * u); c.fill();
    c.fillStyle = '#3a1024'; rr(c, bx - 1 * u, by - 1 * u, bw + 2 * u, bh + 2 * u, 8.5 * u); c.fill();
    c.fillStyle = '#ff4a36'; rr(c, bx, by, Math.max(bh, bw * foe.frac), bh, 7.5 * u); c.fill();
    c.fillStyle = 'rgba(255,255,255,.55)'; rr(c, bx + 4 * u, by + 3 * u, Math.max(6 * u, bw * foe.frac - 8 * u), 3.4 * u, 1.7 * u); c.fill();
  }
  Art.gameA = function (canvas, look, grade) {
    var p = prep(canvas), c = p.c, w = p.w, h = p.h, i, R = rng(7), u = h / 230, PI = Math.PI;
    if (grade >= 5) {
      // 小5：月夜。大きな月を背に、主人公を手前に大きく。遠くに相手の城
      var mx = w * 0.7, my = h * 0.42, mr = h * 0.4;
      skyFill(c, w, h, A5.sky);
      for (i = 0; i < 60; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.25 + R() * 0.65).toFixed(2) + ')'; c.beginPath(); c.arc(R() * w, R() * R() * h * 0.7, (0.5 + R() * 1.1) * u, 0, TAU); c.fill(); }
      glow(c, mx, my, mr * 2.1, '190,190,255', 0.5);
      c.fillStyle = '#e8dcff'; c.beginPath(); c.arc(mx, my, mr, 0, TAU); c.fill();
      c.fillStyle = '#fffaf0'; c.beginPath(); c.arc(mx - mr * 0.04, my - mr * 0.05, mr * 0.93, 0, TAU); c.fill();
      c.fillStyle = 'rgba(188,170,226,.34)';
      [[-0.45, -0.3, 0.2], [0.3, -0.5, 0.14], [-0.12, 0.42, 0.24], [0.55, 0.1, 0.12], [-0.62, 0.22, 0.1]].forEach(function (q) { c.beginPath(); c.arc(mx + q[0] * mr, my + q[1] * mr, q[2] * mr, 0, TAU); c.fill(); });
      c.fillStyle = A5.far; hill(c, w, h, h * 0.76, h * 0.05, 1.3, 0.6); c.fill();
      // 城の影絵（窓に あかり）
      c.save(); c.translate(w * 0.2, h * 0.75); c.fillStyle = '#191449';
      [[-34, 0, 68, 20], [-25, -20, 50, 21], [-16, -40, 32, 21]].forEach(function (q) { c.fillRect(q[0] * u, q[1] * u, q[2] * u, q[3] * u); });
      [[-42, 2, 84], [-33, -18, 66], [-24, -38, 48]].forEach(function (q) { c.beginPath(); c.moveTo(q[0] * u, q[1] * u); c.quadraticCurveTo((q[0] + 8) * u, (q[1] - 3) * u, (q[0] + 14) * u, (q[1] - 11) * u); c.lineTo((q[0] + q[2] - 14) * u, (q[1] - 11) * u); c.quadraticCurveTo((q[0] + q[2] - 8) * u, (q[1] - 3) * u, (q[0] + q[2]) * u, q[1] * u); c.closePath(); c.fill(); });
      c.fillStyle = '#ffcf6a'; [[-8, -30], [4, -30], [-16, -10], [-2, -10], [12, -10]].forEach(function (q) { c.fillRect(q[0] * u, q[1] * u, 5 * u, 6 * u); });
      c.restore();
      flagsOn(c, w, h, u, look, A5, h * 0.78);
      c.fillStyle = A5.mid; hill(c, w, h, h * 0.88, h * 0.022, 1.9, 2.2); c.fill();
      c.fillStyle = A5.near; hill(c, w, h, h * 0.97, h * 0.02, 1.1, 4.2); c.fill();
      var k5 = u * 1.46, x5 = w * 0.72, y5 = h * 1.1, BR5 = h * 0.72, t5 = look ? look.tall() * k5 + 5 * u : 0;
      if (t5 > y5) { y5 = Math.min(t5, h * 1.24); k5 = Math.min(k5, k5 * (y5 - 5 * u) / (t5 - 5 * u)); }      // かんむりの先まで 絵に入れる
      if (look && look.foe) foeOn(c, w, h, u, look.foe);
      else if (look) [[0.05, 0.94, 0.78], [0.2, 0.99, 0.92], [0.35, 0.96, 0.7]].forEach(function (m, j) { look.mob(c, w * m[0], h * m[1] - 28 * m[2] * u, m[2] * u, 0, j + 2); });
      slash(c, u, x5 - 4 * u, y5 - 78 * u, BR5, A5, look, look && look.foe ? [] : [[0.24, 1.2, 0.92, -0.5], [0.62, 1.2, 1.02, 0.35], [0.42, 1.62, 0.6, -0.9]]);
      homeStars(c, w, h, u, [[0.08, 0.13, 11, 0.4], [0.24, 0.07, 14, -0.3], [0.4, 0.12, 9, 0.2], [0.94, 0.12, 15, -0.15]]);
      if (look) { if (!look.foe) strongMark(c, w * 0.085, h * 0.3, 17 * u, look.strong); if (look.pet) look.pet(c, w * (look.foe ? 0.46 : 0.43), h * 0.985, 0.5 * u); look.hero(c, x5, y5, k5, PI + 0.62); }
      return;
    }
    // 小2：さくらの朝。明るい空・花びら・まるい木
    var sx = w * 0.36, sy = h * 0.78;
    skyFill(c, w, h, A2.sky);
    rays(c, sx, sy, w, A2.ray);
    glow(c, sx, sy, h * 0.95, '255,246,214', 0.75);
    c.fillStyle = A2.sun[0]; c.beginPath(); c.arc(sx, sy, h * 0.33, 0, TAU); c.fill();
    c.fillStyle = A2.sun[1]; c.beginPath(); c.arc(sx, sy, h * 0.27, 0, TAU); c.fill();
    cloud(c, w * 0.17, h * 0.2, 17 * u, 'rgba(255,255,255,.92)', 'rgba(255,190,215,.6)');
    cloud(c, w * 0.52, h * 0.12, 13 * u, 'rgba(255,255,255,.85)', 'rgba(255,190,215,.5)');
    c.fillStyle = A2.far; hill(c, w, h, h * 0.78, h * 0.05, 1.3, 0.6); c.fill();
    flagsOn(c, w, h, u, look, A2, h * 0.78);
    c.fillStyle = A2.mid; hill(c, w, h, h * 0.87, h * 0.022, 1.9, 2.2); c.fill();
    sakura(c, w * 0.9, h * 0.93, 62 * u);
    c.fillStyle = A2.near; hill(c, w, h, h * 0.955, h * 0.02, 1.1, 4.2); c.fill();
    // 足もとの花
    for (i = 0; i < 16; i++) { var fx2 = R() * w, fy2 = h * (0.955 + R() * 0.04); c.fillStyle = ['#ffffff', '#ffe27a', '#ffb0cf'][i % 3]; c.beginPath(); c.arc(fx2, fy2, (1.6 + R() * 1.6) * u, 0, TAU); c.fill(); }
    var hx = w * 0.64, hy = h * 0.965, BR = h * 0.6;
    if (look && look.foe) foeOn(c, w, h, u, look.foe);
    else if (look) [[0.03, 0.9, 0.5], [0.13, 0.93, 0.56], [0.23, 0.9, 0.5], [0.07, 1.0, 0.66], [0.19, 1.02, 0.7]].forEach(function (m, j) { look.mob(c, w * m[0], h * m[1] - 28 * m[2] * u, m[2] * u, 0, j); });
    slash(c, u, hx - 4 * u, hy - 56 * u, BR, A2, look, look && look.foe ? [[0.78, 1.28, 0.9, 0.5]] : [[-0.1, 1.22, 0.86, -0.7], [0.34, 1.3, 0.98, -0.25], [0.78, 1.28, 0.9, 0.5], [0.12, 1.72, 0.66, -1.0]]);
    homeStars(c, w, h, u, [[0.62, 0.1, 10, 0.4], [0.73, 0.17, 13, -0.3], [0.83, 0.08, 16, 0.2], [0.94, 0.17, 19, -0.15]]);
    for (i = 0; i < 26; i++) petal(c, R() * w, R() * h * 0.9, (2.6 + R() * 3) * u, R() * TAU, i % 3 ? '#ffd3e3' : '#ff9fc4');
    if (look) { if (!look.foe) strongMark(c, w * 0.085, h * 0.2, 17 * u, look.strong); if (look.pet) look.pet(c, w * 0.4, h * 0.985, 0.5 * u); look.hero(c, hx, hy, Math.min(u * 1.06, (hy - 4 * u) / look.tall()), PI + 0.62); }
  };

  // ================================================================ ゲームB：届いた空の色（キャラクターは、ゲーム本体の絵）
  // いちばん上に届いた空（0 まちの空・1 くもの上・2 夕やけ・3 星空・4 オーロラ・5 月）で、空の色が変わる。小2は いつも明るい色、小5は いつも夜から始まる
  var SKY = {
    2: [
      ['#2f8df0', '#5cb4fa', '#9bd8ff', '#cdeeff', '#f1fbff'],
      ['#3f9cf4', '#7cc9ff', '#c4ebfb', '#fff4e2', '#ffe9d0'],
      ['#6a7fe0', '#b08fe6', '#ffa9c0', '#ffd0a0', '#fff0c4'],
      ['#3a4cb8', '#6a6fd6', '#a48fe8', '#e0b0ee', '#ffdcec'],
      ['#2f6fb8', '#48a8c0', '#7cdcc0', '#c4f4d4', '#f4fff0'],
      ['#4a3fa8', '#7a5fcc', '#b48fe6', '#eec0ee', '#ffe6f0']
    ],
    5: [
      ['#04061c', '#0a1040', '#152a78', '#2f55b0', '#7fa6e8'],
      ['#04061c', '#0a1040', '#17307e', '#3a6ac4', '#9cc0f0'],
      ['#0a0a34', '#2c1e66', '#7a3a86', '#d8607a', '#ffb07a'],
      ['#03041a', '#0c1144', '#202a80', '#4a4cb0', '#8f86d8'],
      ['#03061e', '#081a48', '#0f4a5e', '#22806e', '#7fe0b0'],
      ['#02030f', '#080a2a', '#1a1a54', '#3c3288', '#8a78cc']
    ]
  };
  // 雲の上の式（答えが次の式の先頭になる）。小5は小数・分数も出て、日ごとに替わる
  var CHAIN = { 2: [['24', '+8', '\u00d73']], 5: [['0.6', '\u00d75', '+\u00bd'], ['1.2', '\u00f70.3', '\u00d725'], ['\u00be', '\u00d78', '\u00f70.5'], ['3.14', '\u00d75', '\u22120.7']] };
  function rainbow(c, x, y, r, t) {
    c.save(); c.globalAlpha = 0.62; c.lineWidth = t;
    ['#ff9aa8', '#ffc48a', '#fff0a0', '#a8ecb0', '#9ad4ff', '#c8b0ff'].forEach(function (q, i) { c.strokeStyle = q; c.beginPath(); c.arc(x, y, r - i * t * 0.96, Math.PI, TAU); c.stroke(); });
    c.restore();
  }
  function planet(c, x, y, r) {
    var g = c.createLinearGradient(x - r, y - r, x + r, y + r);
    c.save(); c.translate(x, y); c.rotate(-0.4);
    c.strokeStyle = 'rgba(255,224,170,.85)'; c.lineWidth = r * 0.17; c.beginPath(); c.ellipse(0, 0, r * 1.75, r * 0.46, 0, Math.PI, TAU); c.stroke();
    c.restore();
    g.addColorStop(0, '#ffd9a8'); g.addColorStop(0.5, '#f08aa0'); g.addColorStop(1, '#6a3f9a');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); c.translate(x, y); c.rotate(-0.4); c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(-r, -r * 0.42, r * 2, r * 0.18); c.fillRect(-r, r * 0.12, r * 2, r * 0.24); c.restore();
    c.save(); c.translate(x, y); c.rotate(-0.4);
    c.strokeStyle = 'rgba(255,236,196,.95)'; c.lineWidth = r * 0.17; c.beginPath(); c.ellipse(0, 0, r * 1.75, r * 0.46, 0, 0, Math.PI); c.stroke();
    c.restore();
  }
  function newsPic(c, look, x, y, r, u) {
    if (!look || !look.news) return;
    glow(c, x, y, r * 1.7, '255,240,180', 0.5);
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, y, r + 4 * u, 0, TAU); c.fill();
    c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip();
    var g = c.createLinearGradient(0, y - r, 0, y + r); g.addColorStop(0, '#7cc0ff'); g.addColorStop(1, '#dff2ff');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    look.news(c, x, y, r);
    c.restore();
    sparkle(c, x + r * 0.92, y - r * 0.82, 8 * u, '#fff8c0');
  }
  Art.gameB = function (canvas, look, grade, day) {
    var p = prep(canvas), c = p.c, w = p.w, h = p.h, i, g, R = rng(11), u = h / 230, big = grade >= 5, zone = look ? look.zone : 0, set = SKY[big ? 5 : 2], col = set[zone] || set[0];
    var sets = CHAIN[big ? 5 : 2], eq = sets[(+String(day || '').slice(-2) || 0) % sets.length];
    skyFill(c, w, h, col);
    var deep = big ? 0.8 : zone >= 3 ? 0.4 : 0;
    for (i = 0; i < (big ? 120 : 34) && deep; i++) {
      var sy = R() * h * deep;
      c.fillStyle = 'rgba(255,255,255,' + (0.95 - sy / (h * deep) * 0.75).toFixed(2) + ')';
      c.beginPath(); c.arc(R() * w, sy, (0.5 + R() * 1.3) * u, 0, TAU); c.fill();
    }
    if (zone === 4) {
      // オーロラの帯
      for (i = 0; i < 2; i++) {
        g = c.createLinearGradient(0, h * (0.1 + i * 0.12), 0, h * (0.5 + i * 0.12));
        g.addColorStop(0, 'rgba(120,255,200,0)'); g.addColorStop(0.45, i ? 'rgba(190,140,255,.4)' : 'rgba(120,255,200,.5)'); g.addColorStop(1, 'rgba(120,255,200,0)');
        c.fillStyle = g;
        c.beginPath(); c.moveTo(0, h * (0.3 + i * 0.1)); c.bezierCurveTo(w * 0.3, h * (0.02 + i * 0.1), w * 0.6, h * (0.42 + i * 0.1), w, h * (0.1 + i * 0.1));
        c.lineTo(w, h * (0.42 + i * 0.1)); c.bezierCurveTo(w * 0.6, h * (0.72 + i * 0.1), w * 0.3, h * (0.34 + i * 0.1), 0, h * (0.62 + i * 0.1)); c.closePath(); c.fill();
      }
    }
    if (big) {
      // 小5：宇宙の入口。ななめに飛ぶ相棒と光の尾、式は星座のように線でつないだ光る札
      glow(c, w * 0.3, h * 1.1, h * 0.9, '110,150,255', 0.45);
      if (zone === 5) {
        glow(c, w * 0.84, h * 0.22, 92 * u, '255,250,220', 0.55);
        c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(w * 0.84, h * 0.22, 44 * u, 0, TAU); c.fill();
        c.fillStyle = 'rgba(214,190,130,.4)';
        [[-14, -10, 9], [12, 6, 12], [-6, 20, 6], [18, -20, 5]].forEach(function (q) { c.beginPath(); c.arc(w * 0.84 + q[0] * u, h * 0.22 + q[1] * u, q[2] * u, 0, TAU); c.fill(); });
      } else planet(c, w * 0.86, h * 0.2, 25 * u);
      // 足もとの山と、まちの あかり
      c.fillStyle = 'rgba(6,8,34,.72)'; hill(c, w, h, h * 0.9, h * 0.045, 1.2, 2.0); c.fill();
      for (i = 0; i < 26; i++) { c.fillStyle = 'rgba(255,214,130,' + (0.5 + R() * 0.5).toFixed(2) + ')'; c.fillRect(R() * w, h * (0.945 + R() * 0.045), 2 * u, 2 * u); }
      var nodes = [[0.13, 0.78], [0.35, 0.62], [0.6, 0.63]];
      c.strokeStyle = 'rgba(170,205,255,.75)'; c.lineWidth = 2.4 * u; c.setLineDash([2 * u, 6 * u]); c.lineCap = 'round';
      c.beginPath(); nodes.forEach(function (q, j) { c[j ? 'lineTo' : 'moveTo'](w * q[0], h * q[1]); }); c.lineTo(w * 0.8, h * 0.5); c.stroke(); c.setLineDash([]);
      star(c, w * 0.8, h * 0.5, 8 * u, '#fff0a8', 0.2);
      nodes.forEach(function (q, j) {
        var x = w * q[0], y = h * q[1], bw = (eq[j].length > 3 ? 66 : 52) * u, bh = 33 * u;
        glow(c, x, y, 46 * u, '120,190,255', 0.55);
        c.fillStyle = 'rgba(10,16,64,.86)'; rr(c, x - bw / 2, y - bh / 2, bw, bh, 11 * u); c.fill();
        c.strokeStyle = '#a8dcff'; c.lineWidth = 2.4 * u; c.stroke();
        c.font = Math.round(20 * u) + "px 'KG Round',sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffffff';
        c.fillText(eq[j], x, y + u);
      });
      // 光の尾（左下から）
      var tx = w * 0.47, ty = h * 0.4;
      [['rgba(120,200,255,.22)', 40], ['rgba(190,230,255,.4)', 22], ['rgba(255,255,255,.75)', 9]].forEach(function (q) {
        c.fillStyle = q[0]; c.beginPath(); c.moveTo(w * 0.02, h * 0.62); c.quadraticCurveTo(w * 0.24, h * 0.52, tx, ty - q[1] * 0.55 * u); c.lineTo(tx, ty + q[1] * 0.45 * u); c.quadraticCurveTo(w * 0.26, h * 0.56, w * 0.02, h * 0.62); c.fill();
      });
      newsPic(c, look, w * 0.15, h * 0.24, 30 * u, u);
      if (look) look.chara(c, tx + 14 * u, ty + 26 * u, Math.min(1.02 * u, (ty + 20 * u) / (look.tall() * 0.96)), 0.42);
      sparkle(c, w * 0.62, h * 0.2, 9 * u, '#fff8c0'); sparkle(c, w * 0.33, h * 0.36, 5 * u, '#fff'); sparkle(c, w * 0.7, h * 0.34, 5 * u, '#dff1ff'); sparkle(c, w * 0.95, h * 0.46, 5 * u, '#fff');
      return;
    }
    // 小2：ひるの空。にじ・気球・ふわふわの雲の階段
    if (zone === 5) {
      glow(c, w * 0.83, h * 0.24, 92 * u, '255,250,220', 0.6);
      c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(w * 0.83, h * 0.24, 44 * u, 0, TAU); c.fill();
      c.fillStyle = 'rgba(226,196,140,.4)';
      [[-14, -10, 9], [12, 6, 12], [-6, 20, 6], [18, -20, 5]].forEach(function (q) { c.beginPath(); c.arc(w * 0.83 + q[0] * u, h * 0.24 + q[1] * u, q[2] * u, 0, TAU); c.fill(); });
    } else {
      glow(c, w * 0.86, h * 0.17, 60 * u, '255,250,200', 0.8);
      star(c, w * 0.86, h * 0.17, 21 * u, '#ffd23f', 0.2);
      star(c, w * 0.86, h * 0.17 - u, 13 * u, '#fff6c2', 0.2);
    }
    rainbow(c, w * 0.6, h * 1.02, h * 0.86, 8 * u);
    cloud(c, w * 0.12, h * 0.5, 22 * u, 'rgba(255,255,255,.55)');
    cloud(c, w * 0.93, h * 0.62, 26 * u, 'rgba(255,255,255,.6)');
    var steps = [[0.13, 0.86, 40, eq[0]], [0.37, 0.7, 34, eq[1]], [0.58, 0.53, 28, eq[2]], [0.74, 0.36, 22, '']];
    // 跳んだあとの光の弧
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 3 * u; c.lineCap = 'round'; c.setLineDash([1, 9 * u]);
    c.beginPath(); c.moveTo(w * 0.13, h * 0.74); c.quadraticCurveTo(w * 0.24, h * 0.36, w * 0.37, h * 0.6);
    c.moveTo(w * 0.37, h * 0.6); c.quadraticCurveTo(w * 0.44, h * 0.3, w * 0.5, h * 0.33); c.stroke(); c.setLineDash([]);
    steps.forEach(function (s) {
      cloud(c, w * s[0], h * s[1], s[2] * u, '#ffffff', 'rgba(120,180,240,.55)');
      if (!s[3]) return;
      c.font = Math.round(s[2] * u * 0.62) + "px 'KG Round',sans-serif";
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#2b5fc0';
      c.fillText(s[3], w * s[0], h * s[1] + s[2] * u * 0.02);
    });
    for (i = 0; i < 9; i++) cloud(c, w * (i / 8), h * 1.04 + (i % 2) * 5 * u, 30 * u, 'rgba(255,255,255,.95)', 'rgba(170,205,245,.5)');
    newsPic(c, look, w * 0.17, h * 0.24, 33 * u, u);
    if (look) look.chara(c, w * 0.49, h * 0.5, Math.min(0.94 * u, (h * 0.5 - 7 * u) / look.tall()), -0.16);      // ぼうしの先まで 絵に入れる
    sparkle(c, w * 0.4, h * 0.44, 8 * u, '#ffffff'); sparkle(c, w * 0.34, h * 0.5, 5 * u, '#fff'); sparkle(c, w * 0.6, h * 0.14, 6 * u, '#fff8c0');
  };

  // ================================================================ 小さな絵
  var ICON = {
    note: function (c, s, col) {
      c.fillStyle = col; rr(c, s * 0.2, s * 0.1, s * 0.64, s * 0.8, s * 0.1); c.fill();
      c.fillStyle = 'rgba(255,255,255,.9)'; rr(c, s * 0.3, s * 0.2, s * 0.46, s * 0.6, s * 0.05); c.fill();
      star(c, s * 0.53, s * 0.42, s * 0.15, '#ffb300');
      c.fillStyle = col; c.globalAlpha = 0.5; c.fillRect(s * 0.38, s * 0.62, s * 0.3, s * 0.045); c.fillRect(s * 0.38, s * 0.7, s * 0.2, s * 0.045); c.globalAlpha = 1;
      c.fillStyle = col;
      for (var i = 0; i < 4; i++) { rr(c, s * 0.12, s * (0.2 + i * 0.17), s * 0.16, s * 0.07, s * 0.035); c.fill(); }
    },
    back: function (c, s, col) {
      c.strokeStyle = col; c.lineWidth = s * 0.14; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(s * 0.58, s * 0.2); c.lineTo(s * 0.28, s * 0.5); c.lineTo(s * 0.58, s * 0.8); c.stroke();
    },
    play: function (c, s, col) {
      c.fillStyle = col; c.strokeStyle = col; c.lineJoin = 'round'; c.lineWidth = s * 0.14;
      c.beginPath(); c.moveTo(s * 0.36, s * 0.26); c.lineTo(s * 0.74, s * 0.5); c.lineTo(s * 0.36, s * 0.74); c.closePath(); c.fill(); c.stroke();
    },
    people: function (c, s, col) {
      c.fillStyle = col;
      c.beginPath(); c.arc(s * 0.34, s * 0.34, s * 0.14, 0, TAU); c.fill();
      c.beginPath(); c.arc(s * 0.34, s * 0.82, s * 0.24, Math.PI, TAU); c.fill();
      c.globalAlpha = 0.6;
      c.beginPath(); c.arc(s * 0.68, s * 0.38, s * 0.12, 0, TAU); c.fill();
      c.beginPath(); c.arc(s * 0.68, s * 0.82, s * 0.2, Math.PI, TAU); c.fill();
      c.globalAlpha = 1;
    },
    close: function (c, s, col) {
      c.strokeStyle = col; c.lineWidth = s * 0.14; c.lineCap = 'round';
      c.beginPath(); c.moveTo(s * 0.28, s * 0.28); c.lineTo(s * 0.72, s * 0.72); c.moveTo(s * 0.72, s * 0.28); c.lineTo(s * 0.28, s * 0.72); c.stroke();
    },
    // タイムアタックの メダル（リボンつき。col ＝ メダルの色。'rainbow' は虹）
    medal: function (c, s, col) {
      var g = c.createLinearGradient(s * 0.2, s * 0.35, s * 0.8, s * 0.95);
      if (col === 'rainbow') ['#ff7a8a', '#ffc24a', '#fff27a', '#7cf0a0', '#6cc8ff', '#b48cff'].forEach(function (q, i) { g.addColorStop(i / 5, q); }); else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, col); g.addColorStop(1, col); }
      c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(s * 0.2, s * 0.02); c.lineTo(s * 0.44, s * 0.02); c.lineTo(s * 0.6, s * 0.4); c.lineTo(s * 0.4, s * 0.46); c.closePath(); c.fill();
      c.globalAlpha = 0.75; c.beginPath(); c.moveTo(s * 0.8, s * 0.02); c.lineTo(s * 0.56, s * 0.02); c.lineTo(s * 0.4, s * 0.4); c.lineTo(s * 0.6, s * 0.46); c.closePath(); c.fill(); c.globalAlpha = 1;
      c.beginPath(); c.arc(s * 0.5, s * 0.64, s * 0.33, 0, TAU); c.fillStyle = g; c.fill(); c.lineWidth = s * 0.055; c.strokeStyle = '#ffffff'; c.stroke();
      star(c, s * 0.5, s * 0.645, s * 0.17, '#ffffff', 0);
    },
    // 本番の 答案用紙と えんぴつ
    paper: function (c, s, col) {
      c.fillStyle = '#ffffff'; rr(c, s * 0.12, s * 0.08, s * 0.58, s * 0.8, s * 0.07); c.fill();
      c.fillStyle = col; for (var i = 0; i < 4; i++) c.fillRect(s * 0.22, s * (0.22 + i * 0.16), s * (i === 3 ? 0.2 : 0.38), s * 0.055);
      c.save(); c.translate(s * 0.68, s * 0.58); c.rotate(0.6); c.fillStyle = '#ffd34d'; c.fillRect(-s * 0.075, -s * 0.36, s * 0.15, s * 0.5); c.fillStyle = '#ff7a9a'; c.fillRect(-s * 0.075, -s * 0.42, s * 0.15, s * 0.09);
      c.fillStyle = '#ffe9c4'; c.beginPath(); c.moveTo(-s * 0.075, s * 0.14); c.lineTo(s * 0.075, s * 0.14); c.lineTo(0, s * 0.33); c.closePath(); c.fill(); c.fillStyle = '#3a3050'; c.beginPath(); c.moveTo(-s * 0.03, s * 0.255); c.lineTo(s * 0.03, s * 0.255); c.lineTo(0, s * 0.33); c.closePath(); c.fill(); c.restore();
    },
    star: function (c, s, col) { star(c, s / 2, s * 0.52, s * 0.46, col); }
  };
  Art.icon = function (canvas, name, color) {
    var s = 96;
    canvas.width = canvas.height = s;
    var c = canvas.getContext('2d');
    c.clearRect(0, 0, s, s);
    (ICON[name] || ICON.star)(c, s, color || '#fff');
  };

  // ================================================================ 星空（静かな層＋動く層）
  Art.sky = function (skyCanvas, fxCanvas) {
    var P = KG.Platform, W = 0, H = 0;
    var R = rng(20261225);
    var twinkles = [], parts = [], shoot = null, shootIn = 3.5, t = 0, active = true, mood = 'who', dim = 1;

    // ---- スプライト（起動時に1回だけ作る）
    function mk(size, draw) { var cv = document.createElement('canvas'); cv.width = cv.height = size; draw(cv.getContext('2d'), size); return cv; }
    var sprGlow = mk(64, function (c, s) {
      var g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,250,225,.85)'); g.addColorStop(0.5, 'rgba(210,225,255,.18)'); g.addColorStop(1, 'rgba(200,215,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, s, s);
    });
    var sprSpark = mk(64, function (c, s) {
      var g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.3);
      g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, s, s);
      sparkle(c, s / 2, s / 2, s * 0.48, '#fff');
    });
    var sprTail = mk(256, function (c, s) {
      var g = c.createLinearGradient(0, 0, s, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(255,250,220,.7)'); g.addColorStop(1, 'rgba(255,255,255,1)');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(0, s / 2); c.lineTo(s * 0.96, s / 2 - 3); c.arc(s * 0.96, s / 2, 3, -Math.PI / 2, Math.PI / 2); c.lineTo(0, s / 2); c.fill();
    });
    function starSprite(col, hi) {
      return mk(48, function (c, s) { star(c, s / 2, s / 2 + 1, s * 0.42, col); star(c, s / 2, s / 2, s * 0.26, hi); });
    }
    var sprStars = { gold: starSprite('#ffc93c', '#fff3b0'), blue: starSprite('#6cbcff', '#e3f4ff'), violet: starSprite('#b993ff', '#f1e6ff'), mint: starSprite('#63dcc0', '#e6fff8'), white: starSprite('#ffffff', '#ffffff') };

    // うしろの空の色（stops）・星の数・天の川のこさ・丘の色。asa＝さくら色の朝（小2のホーム）、yoru＝天の川の夜（小5のホーム）
    var MOOD = {
      who: { stops: ['#080c2e', '#151a52', '#2c2470', '#5b3384', '#b7527f', '#ff9d6e'], base: '255,196,130', baseA: 0.6, milky: 420, stars: 150, dim: 1, hill: ['#3a2468', '#1d1446'], tree: 'fir' },
      asa: { stops: ['#4a7fe0', '#7fa8f0', '#b3b8f4', '#f0b8dc', '#ffc9c4', '#ffe6b0'], base: '255,250,214', baseA: 0.85, milky: 0, stars: 34, dim: 0.55, hill: ['#c98fc8', '#8f6fb8'], tree: 'sakura' },
      yoru: { stops: ['#03041a', '#070b34', '#0e1550', '#1b1f6c', '#33307f', '#5a4796'], base: '130,140,255', baseA: 0.3, milky: 900, stars: 210, dim: 1, hill: ['#15144a', '#090a2a'], tree: 'dome' }
    };
    function drawSky(w, h) {
      var c = skyCanvas.getContext('2d'), k = skyCanvas.width / w, g, i, Rs = rng(99), S = MOOD[mood];
      c.setTransform(k, 0, 0, k, 0, 0);
      g = c.createLinearGradient(0, 0, 0, h);
      [0, 0.34, 0.58, 0.76, 0.9, 1].forEach(function (at, j) { g.addColorStop(at, S.stops[j]); });
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      glow(c, w * 0.5, h * 1.12, Math.max(w, h) * 0.62, S.base, S.baseA);
      glow(c, w * 0.2, h * 0.16, w * 0.45, mood === 'asa' ? '255,255,255' : '70,80,190', 0.28);
      if (mood === 'yoru') for (i = 0; i < 7; i++) glow(c, w * (0.02 + i * 0.16), h * (0.66 - i * 0.1), h * 0.26, i % 2 ? '150,120,255' : '110,150,255', 0.16);
      // 天の川のような、うすい星の帯
      for (i = 0; i < S.milky; i++) {
        var tt = Rs(), off = (Rs() + Rs() + Rs() - 1.5) * h * 0.2;
        var x = tt * w * 1.1 - w * 0.05, y = h * 0.62 - tt * h * 0.62 + off;
        if (y > h * 0.8) continue;
        c.fillStyle = 'rgba(' + (Rs() < 0.3 ? '255,235,200' : '215,225,255') + ',' + (0.12 + Rs() * 0.38).toFixed(2) + ')';
        c.beginPath(); c.arc(x, y, 0.4 + Rs() * 1.0, 0, TAU); c.fill();
      }
      for (i = 0; i < S.stars; i++) {
        var yy = Rs() * Rs() * h * (mood === 'asa' ? 0.45 : 0.86);
        c.fillStyle = 'rgba(255,255,255,' + (0.35 + Rs() * 0.55).toFixed(2) + ')';
        c.beginPath(); c.arc(Rs() * w, yy, 0.5 + Rs() * 1.2, 0, TAU); c.fill();
      }
      if (mood === 'asa') [[0.1, 0.62, 34], [0.93, 0.5, 40], [0.78, 0.8, 26], [0.03, 0.86, 30]].forEach(function (q) { cloud(c, w * q[0], h * q[1], q[2] * h / 768, 'rgba(255,255,255,.55)'); });
      // 地平線の丘（影絵）と、丘の上：木・さくら・天文台
      c.fillStyle = S.hill[0]; hill(c, w, h, h * 0.925, h * 0.022, 1.2, 1.0); c.fill();
      c.fillStyle = S.hill[1]; hill(c, w, h, h * 0.958, h * 0.016, 1.7, 3.1); c.fill();
      if (S.tree === 'dome') {
        var dx = w * 0.225, dy = h * 0.95, ds = h * 0.05;                  // ノートの「もどる」（左下）の うしろに重ならない所
        c.fillStyle = S.hill[1]; c.fillRect(dx - ds, dy - ds * 0.7, ds * 2, ds); c.beginPath(); c.arc(dx, dy - ds * 0.7, ds, Math.PI, TAU); c.fill();
        c.save(); c.translate(dx, dy - ds * 0.9); c.rotate(-0.75); c.fillRect(0, -ds * 0.16, ds * 1.5, ds * 0.32); c.restore();
        c.fillStyle = '#ffd98a'; c.fillRect(dx - ds * 0.16, dy - ds * 0.34, ds * 0.32, ds * 0.44);
      }
      [[0.07, 0.955, 1], [0.1, 0.958, 0.7], [0.9, 0.947, 1.1], [0.935, 0.95, 0.75], [0.87, 0.95, 0.6]].forEach(function (q, j) {
        var tx = w * q[0], ty = h * q[1], s = h * 0.045 * q[2];
        if (S.tree === 'dome' && j < 2) return;
        if (S.tree === 'sakura') { sakura(c, tx, ty + s * 0.2, s * 1.35); return; }
        c.fillStyle = S.hill[1];
        c.beginPath(); c.moveTo(tx, ty - s * 1.5); c.lineTo(tx + s * 0.45, ty); c.lineTo(tx - s * 0.45, ty); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(tx, ty - s * 2.0); c.lineTo(tx + s * 0.34, ty - s * 0.8); c.lineTo(tx - s * 0.34, ty - s * 0.8); c.closePath(); c.fill();
      });
    }

    function seedTwinkles() {
      twinkles = [];
      var n = Math.round(Math.min(90, W * H / 11000));
      for (var i = 0; i < n; i++) {
        var big = R() < 0.14;
        twinkles.push({ x: R() * W, y: R() * R() * H * 0.8 + H * 0.01, s: big ? 16 + R() * 14 : 5 + R() * 9, ph: R() * TAU, sp: 0.6 + R() * 1.6, big: big });
      }
    }

    var sky = P.fitCanvas(skyCanvas, { maxDpr: 2, auto: false, onResize: function (w, h) { W = w; H = h; drawSky(w, h); seedTwinkles(); } });
    var fx = P.fitCanvas(fxCanvas, { maxDpr: 2 });
    if (!W) { W = sky.w; H = sky.h; }

    function frame(dt) {
      var c = fxCanvas.getContext('2d'), k = fx.dpr, i, q, a;
      t += dt;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.clearRect(0, 0, fx.w, fx.h);
      if (active) {
        for (i = 0; i < twinkles.length; i++) {
          q = twinkles[i];
          a = 0.5 + 0.5 * Math.sin(q.ph + t * q.sp);
          a = (q.big ? 0.25 + a * 0.75 : 0.1 + a * a * 0.9) * dim;
          c.globalAlpha = a;
          var s = q.s * (q.big ? 0.8 + a * 0.3 : 1);
          c.drawImage(q.big ? sprSpark : sprGlow, q.x - s / 2, q.y - s / 2, s, s);
        }
        // ながれ星
        shootIn -= dt;
        if (!shoot && shootIn <= 0) {
          shoot = { x: W * (0.15 + R() * 0.6), y: H * (0.04 + R() * 0.25), a: 0.35 + R() * 0.35, life: 0, max: 0.75 + R() * 0.3, len: W * (0.16 + R() * 0.1) };
          shootIn = 5 + R() * 6;
        }
        if (shoot) {
          shoot.life += dt;
          var pr = shoot.life / shoot.max;
          if (pr >= 1) shoot = null;
          else {
            var dist = shoot.len * 2.2 * pr, hx = shoot.x + Math.cos(shoot.a) * dist, hy = shoot.y + Math.sin(shoot.a) * dist;
            c.save();
            c.globalAlpha = Math.sin(pr * Math.PI) * dim;
            c.translate(hx, hy); c.rotate(shoot.a);
            c.drawImage(sprTail, -shoot.len, -shoot.len / 2, shoot.len, shoot.len);
            c.restore();
            c.globalAlpha = Math.sin(pr * Math.PI) * dim;
            c.drawImage(sprGlow, hx - 12, hy - 12, 24, 24);
          }
        }
      }
      // はじける星
      for (i = parts.length - 1; i >= 0; i--) {
        q = parts[i];
        q.life += dt;
        if (q.life >= q.max) { parts.splice(i, 1); continue; }
        q.vy += q.g * dt; q.vx *= 1 - 1.6 * dt; q.vy *= 1 - 1.2 * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
        var pp = q.life / q.max, sz = q.size * (pp < 0.15 ? pp / 0.15 : 1 - (pp - 0.15) * 0.5);
        c.globalAlpha = pp < 0.6 ? 1 : 1 - (pp - 0.6) / 0.4;
        c.save(); c.translate(q.x, q.y); c.rotate(q.rot);
        c.drawImage(q.spr, -sz / 2, -sz / 2, sz, sz);
        c.restore();
      }
      c.globalAlpha = 1;
    }
    P.loop(frame);

    return {
      // 押した所から星がはじける。opts = { n, color:'gold'|'blue'|'violet'|'mint'|'white', power, up }
      burst: function (x, y, o) {
        o = o || {};
        var n = Math.min(o.n || 10, 60), pw = o.power || 1, u = P.size().h / 768, i;
        for (i = 0; i < n && parts.length < 160; i++) {
          var a = Math.random() * TAU, v = (140 + Math.random() * 300) * pw * u;
          parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up || 80) * u, g: 380 * u, life: 0, max: 0.5 + Math.random() * 0.55,
            size: (12 + Math.random() * 20) * u * (o.size || 1), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 8,
            spr: Math.random() < 0.25 ? sprSpark : (sprStars[o.color] || sprStars.gold) });
        }
      },
      setActive: function (on) { active = !!on; },
      // うしろの空を替える（同じなら何もしない）
      mood: function (name) {
        if (!MOOD[name] || name === mood) return;
        mood = name; dim = MOOD[name].dim;
        drawSky(W, H);
      },
      count: function () { return parts.length; }
    };
  };
})();
