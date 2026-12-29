/*
 * ほしのぼり — 空の上に重ねる表示（Canvas）：時計（はっきりしたゲージ。考えている間は 青くなって止まる。さいごの10秒は数字）・高度・倍率の札（×1〜×8 と、つぎまでの 進み）・
 * 大きなことば・正解のひとこと。render.js の frame() から呼ばれる。式バーとテンキー（DOM）の上には何も描かない。
 * はじめての回に出すのは、時計と高度だけ。倍率の札は、×2 になったときに はじめて出る。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var TAU = Math.PI * 2;
  var ctx, geo, Art, T, S, tx, Fx;
  var color = '#ff6b9a';
  var time = 0;
  var st = { stopK: 0, stopAt: 0, wasStop: false, badge: 0, altPop: 0, gearPop: 0, overPop: 0, gain: null, banner: null, queue: [], lastAlt: 0, runAt: 0 };
  var MEDAL = { bronze: ['#e9a05c', '#a8612a'], silver: ['#eef3fb', '#8f9fba'], gold: ['#ffe066', '#d99a12'], rainbow: ['#ffffff', '#ff8fc8'], kiwami: ['#3a2f7a', '#ffd84a'] };
  var ARC = ['#ff7d8f', '#ffc05c', '#ffee80', '#8ee59c', '#6cc8ff', '#c09cff'];

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

  function text(str, x, y, size, fill, strokeW, font, align) {
    ctx.font = Math.round(size) + 'px ' + (font || "'KG Round', sans-serif");
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if (strokeW) {
      ctx.lineWidth = strokeW;
      ctx.strokeStyle = Art.INK;
      ctx.strokeText(str, x, y);
    }
    ctx.fillStyle = fill;
    ctx.fillText(str, x, y);
  }
  function textW(str, size, font) {
    ctx.font = Math.round(size) + 'px ' + (font || "'KG Round', sans-serif");
    return ctx.measureText(str).width;
  }
  function pill(x, y, w, h, fill) {
    var r = h / 2;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
  }
  // メダルの色の丸（文字や絵文字は使わない）
  function medalDot(x, y, r, kind) {
    var c = MEDAL[kind];
    if (!c) return;
    ctx.fillStyle = Art.INK;
    ctx.beginPath(); ctx.arc(x, y, r + 2.5 * geo.u, 0, TAU); ctx.fill();
    ctx.fillStyle = c[1];
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = c[0];
    ctx.beginPath(); ctx.arc(x, y - r * 0.12, r * 0.78, 0, TAU); ctx.fill();
    // 虹：ふちが 6色の輪／極：夜の色に 金の星
    if (kind === 'rainbow') { ctx.lineCap = 'butt'; ctx.lineWidth = r * 0.42; for (var i = 0; i < 6; i++) { ctx.strokeStyle = ARC[i]; ctx.beginPath(); ctx.arc(x, y, r * 0.78, i * TAU / 6 - 1.6, (i + 1.06) * TAU / 6 - 1.6); ctx.stroke(); } }
    else if (kind === 'kiwami') ctx.drawImage(Art.spr.starSmall, x - r * 0.95, y - r * 1.05, r * 1.9, r * 1.9);
  }

  // ------------------------------------------------------------------ 正解のひとこと（はやい！ 1.8びょう）

  function labels() {
    var u = geo.u, i, l, a, sc;
    for (i = 0; i < Fx.labels.length; i++) {
      l = Fx.labels[i];
      a = l.t / l.life;
      // ポンと出て（0.6 → 1.15 → 1）、最後の3割で消える
      sc = l.t < 0.09 ? 0.6 + 0.55 * (l.t / 0.09) : l.t < 0.18 ? 1.15 - 0.15 * ((l.t - 0.09) / 0.09) : 1;
      ctx.globalAlpha = a > 0.7 ? (1 - a) / 0.3 : 1;
      var x = clamp(l.x, geo.left + 90 * u, geo.left + geo.vis - 90 * u);
      text(l.text, x, l.y, l.size * u * sc, l.color, (l.big ? 9 : 6.5) * u, l.big ? "'KG Pop', 'KG Round', sans-serif" : null);
      if (l.sub) text(l.sub, x, l.y + l.size * u * 0.95, l.size * 0.62 * u * sc, '#ffffff', 5 * u);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ 時計・高度・いきおい・大きなことば

  // 時計の丸い絵（針が回る。止まっている間は「‖」）
  function clockFace(x, y, r, frac, stop, col) {
    ctx.fillStyle = Art.INK; ctx.beginPath(); ctx.arc(x, y, r + 3.5 * geo.u, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r * 0.86, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(frac, 0.001, 0.9999)); ctx.closePath(); ctx.fill();
    ctx.fillStyle = Art.INK;
    if (stop) { ctx.fillRect(x - r * 0.4, y - r * 0.46, r * 0.26, r * 0.92); ctx.fillRect(x + r * 0.14, y - r * 0.46, r * 0.26, r * 0.92); }
    else { ctx.strokeStyle = Art.INK; ctx.lineWidth = 3 * geo.u; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(TAU * frac) * r * 0.62, y - Math.cos(TAU * frac) * r * 0.62); ctx.stroke(); }
  }

  // 残り時間：はっきりした横のゲージ（動いている間は あたたかい黄色）。のこりが減ると左へ ちぢむ。さいごの10秒は、数字も出る。
  // 考えている間は止まる：青くなって「考え中」。答えると、また動く。じっくり・とっくんでは、時計のかわりに「なん問目か」。延長では、数えた数
  function drawClock(dt) {
    var u = geo.u, pad = 104 * u, x0 = geo.flip ? geo.left + 30 * u : geo.left + pad, x1 = geo.left + geo.vis - (geo.flip ? pad : 30 * u), y = 30 * u, r = 20 * u, h = 23 * u, bx = x0 + r * 2 + 6 * u, w = Math.min(x1 - bx, 430 * u);
    var leftMs = S.playMs - S.clockMs, f = clamp(leftMs / S.playMs, 0, 1), cuts = S.playMs / 10000, stop = S.clockStopped && S.scene === 'play' && !S.final, sec = Math.ceil(leftMs / 1000), i;
    if (S.scene === 'result') return;
    var dots = S.scene === 'ready' ? S.nextMode !== 'fly' : S.mode !== 'fly';
    if (dots) {
      // じっくり・とっくん：15 このしるしが、解くたびに うまっていく
      var n = (S.scene === 'ready' ? S.nextMode : S.mode) === 'jiku' ? T.JIKU_N : T.TOKU_N, done = S.stats ? S.stats.n : 0, gap = Math.min(30 * u, (x1 - x0 - 110 * u) / n);
      for (i = 0; i < n; i++) { var px = x0 + 12 * u + i * gap, on = i < done, rr = (i === done ? 9.5 + 1.5 * Math.sin(time * 6) : 8.5) * u; ctx.fillStyle = Art.INK; ctx.beginPath(); ctx.arc(px, y, rr + 2.6 * u, 0, TAU); ctx.fill(); ctx.fillStyle = on ? '#ffd84a' : i === done ? '#ffffff' : 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.arc(px, y, rr, 0, TAU); ctx.fill(); }
      text(tx.tokuCount(Math.min(n, done + (S.scene === 'play' ? 1 : 0)), n), x0 + 12 * u + n * gap + 8 * u, y + 1 * u, 21 * u, '#ffffff', 5.5 * u, null, 'left');
      return;
    }
    if (S.over || S.final) {
      st.overPop = Math.max(0, st.overPop - dt * 4);
      if (S.over) { var hi = S.over.n > (S.save.overBest || 0) && S.save.flights > 0 && S.over.n > 1; text(hi ? tx.overHi(S.over.n) : tx.overCount(S.over.n), x0 + 4 * u, y + 4 * u, (28 + 12 * st.overPop) * u, hi ? '#fff6c2' : '#ffd23e', 7 * u, "'KG Pop', 'KG Round', sans-serif", 'left'); }
      return;
    }
    st.stopK += ((stop ? 1 : 0) - st.stopK) * (1 - Math.exp(-dt * 14));
    var col = stop ? '#4f9bff' : sec <= 10 ? '#ff7a4a' : '#ffd84a', show = sec <= 10 && S.scene === 'play';
    pill(bx - 3.5 * u, y - h / 2 - 3.5 * u, w + 7 * u, h + 7 * u, Art.INK);
    pill(bx, y - h / 2, w, h, 'rgba(255,255,255,0.3)');
    if (f > 0.004) { ctx.save(); ctx.beginPath(); ctx.rect(bx, y - h, Math.max(h * 0.6, w * f), h * 2); ctx.clip(); pill(bx, y - h / 2, w, h, col); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(bx + 8 * u, y - h / 2 + 3 * u, w - 16 * u, 4 * u); ctx.restore(); }
    // 10 秒ごとの きざみ
    ctx.fillStyle = 'rgba(39,51,110,0.35)'; for (i = 1; i < cuts; i++) ctx.fillRect(bx + w * i / cuts - 1 * u, y - h / 2, 2 * u, h);
    clockFace(x0 + r, y, r, f, stop, col);
    if (st.stopK > 0.02) {
      // 考え中：青い光がゲージを ゆっくり なぞる（待っている。急がなくていい）
      if (S.stopWhy !== 'fork') {
        ctx.globalAlpha = st.stopK;
        text(tx.clockStop, bx + w * 0.5, y + 1 * u, (19 + 5 * Math.max(0, 1 - (time - (st.stopAt || 0)) * 3)) * u, '#ffffff', 5.5 * u);
        for (i = 0; i < 3; i++) { ctx.globalAlpha = st.stopK * (0.35 + 0.65 * Math.max(0, Math.sin(time * 3.4 - i * 0.9))); ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(bx + w * 0.5 + (40 + 11 * i) * u, y + 5 * u, 3.1 * u, 0, TAU); ctx.fill(); }
        ctx.globalAlpha = 1;
      }
    }
    if (stop && !st.wasStop) st.stopAt = time;
    st.wasStop = stop;
    if (show && !stop) {
      // さいごの10秒：ゲージのすぐ下に、大きな数字（1秒ごとに はずむ）
      var beat = 1 - (leftMs / 1000 - Math.floor(leftMs / 1000)), k = 1 + 0.4 * Math.max(0, 1 - beat * 4);
      text(String(sec), bx + w * f + 20 * u, y + 2 * u, 34 * u * k, '#ffffff', 8 * u, "'KG Impact', 'KG Round', sans-serif", 'left');
    }
    // はじめの1回だけ：これが とけい（はじめの5秒。時計が止まっていても消える。右はしに寄せて、「+44m」と重ねない）
    if (S.run === 1 && S.scene === 'play') { if (st.tipOf !== S.stats) { st.tipOf = S.stats; st.tip = 0; } st.tip += dt; }
    if (S.run === 1 && S.scene === 'play' && st.tip < 5) {
      var a = clamp((5 - st.tip) / 0.5, 0, 1), by = y + 42 * u, tw = textW(tx.clockIs, 21 * u) + 34 * u, px0 = bx + w * 0.92, bxx = Math.min(px0 - tw * 0.5, x1 + 16 * u - tw);
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(px0 - 10 * u, by - 14 * u); ctx.lineTo(px0, by - 30 * u); ctx.lineTo(px0 + 10 * u, by - 14 * u); ctx.fill();
      pill(bxx, by - 19 * u, tw, 38 * u, '#ffffff');
      ctx.font = Math.round(21 * u) + "px 'KG Round', sans-serif"; ctx.textAlign = 'left'; ctx.fillStyle = Art.INK; ctx.fillText(tx.clockIs, bxx + 17 * u, by + 1 * u);
      ctx.globalAlpha = 1;
    }
  }

  // 倍率の札（1つだけ）：「×2」と、つぎの倍率までの 進み。いっぱいになると「ポン」と大きくなって上がる。×4（流れ星モード）は金色で、進みのかわりに星が回る
  // ★ ×5 から先（gear 6〜9）：段ごとに 炎の色が変わる（赤 → 桃 → 青むらさき → 虹）。札のまわりに 炎がゆれて、段が上がるほど大きい
  var MULT = { 6: ['#ffc9a0', '#ff5a36', '#7a1a00'], 7: ['#ffc2ea', '#f03f9e', '#6a0a44'], 8: ['#cfd0ff', '#6a5cff', '#1e1470'], 9: ['#ffffff', '#ff7ad9', '#4a1a7a'], 1: ['#eef3ff', '#b9c6ee', '#27336e'], 3: ['#a8f5b8', '#3fc26b', '#0f4a2a'], 4: ['#ffd9a0', '#ff9a3c', '#7a3200'], 5: ['#fff6b0', '#ffc928', '#7a4a00'] };
  // 札のうしろで ゆれる炎（×5 から。色は札と同じ。×8 は 1本ずつ ちがう色）
  function flames(cx, y, wd, h, g, a) {
    var u = geo.u, n = 7, i, lv = g - T.FEVER, k, x, hh, col, w = wd / n * 1.05;
    for (k = 0; k < 2; k++) {
      ctx.globalAlpha = a * (k ? 1 : 0.95);
      for (i = 0; i < n; i++) {
        x = cx + (i - (n - 1) / 2) * wd / n * 0.98;
        hh = h * (1.5 + 0.17 * lv) * (0.72 + 0.28 * Math.sin(time * (9 + i * 1.7) + i * 2.1)) * (1 - Math.abs(i - (n - 1) / 2) * 0.07) * (k ? 0.55 : 1);
        col = g >= T.GEAR_MAX ? ARC[(i + (time * 5 | 0)) % 6] : MULT[g][1];
        ctx.fillStyle = k ? (g >= 8 ? '#e8f4ff' : '#ffe98a') : col;
        ctx.beginPath(); ctx.moveTo(x - w * 0.55, y); ctx.quadraticCurveTo(x - w * 0.62, y - hh * 0.55, x + Math.sin(time * 7 + i) * w * 0.22, y - hh); ctx.quadraticCurveTo(x + w * 0.62, y - hh * 0.5, x + w * 0.55, y); ctx.closePath();
        if (!k) { ctx.lineWidth = 5 * u; ctx.strokeStyle = Art.INK; ctx.lineJoin = 'round'; ctx.stroke(); }
        ctx.fill();
      }
    }
    ctx.globalAlpha = a;
  }
  function drawMult(dt, x) {
    var u = geo.u, g = S.gear, hot = g >= T.FEVER, fever = g >= T.GEAR_MAX, c = MULT[g] || MULT[1], impact = "'KG Impact', 'KG Round', sans-serif", y = geo.gearY + 14 * u, i;
    st.gearPop = Math.max(0, st.gearPop - dt * 1.9);
    geo.gearX = x;
    var want = S.scene === 'play' || S.scene === 'pause' ? (g > 1 || S.run > 1 ? 1 : 0) : 0;      // はじめての回は、×2 になってから
    st.badge += (want - st.badge) * (1 - Math.exp(-dt * 9));
    if (st.badge < 0.02) return;
    var need = T.GEAR_NEED[g] || 1, f = fever ? 1 : clamp(S.grains / need, 0, 1), k = 1 + 0.32 * Math.sin(Math.min(1, st.gearPop) * Math.PI) * (st.gearPop > 0 ? 1 : 0), wd = (fever ? 136 : 206) * u, h = 40 * u, bx = x - 12 * u - wd / 2, bp = NB.Sfx.beatPhase(), beat = bp == null ? Math.max(0, Math.sin(time * 5.8)) * 0.6 : (1 - bp) * (1 - bp);
    st.fill = st.fill == null || f < st.fill - 0.3 ? f : st.fill + (f - st.fill) * (1 - Math.exp(-dt * 10));
    ctx.save();
    ctx.globalAlpha = st.badge;
    ctx.translate(x - 12 * u, y - h * 0.55); ctx.scale(k, k); ctx.translate(-(x - 12 * u), -(y - h * 0.55));      // ポンと ふくらむときは 下へ（上の 高さの数字に かぶっていた）
    if (hot) { ctx.globalAlpha = st.badge * (0.5 + 0.3 * beat); ctx.drawImage(Art.spr.glowWarm, x - 112 * u, y - 62 * u, 200 * u, 124 * u); ctx.globalAlpha = st.badge; }
    pill(bx - 3.5 * u, y - h / 2 - 3.5 * u, wd + 7 * u, h + 8.5 * u, Art.INK);
    pill(bx, y - h / 2, wd, h, c[1]);
    ctx.save(); ctx.beginPath(); ctx.rect(bx, y - h / 2, wd, h * 0.52); ctx.clip(); pill(bx + 2 * u, y - h / 2 + 2 * u, wd - 4 * u, h - 4 * u, c[0]); ctx.restore();
    var nx = fever ? x - 12 * u : bx + 38 * u;
    text(tx.mult(T.GEAR_MULT[g]), nx, y + 1.5 * u, (fever ? 38 : hot ? 34 : 31) * u, '#ffffff', 6.5 * u, impact);
    if (fever) {
      for (i = 0; i < 2; i++) { var sx = x - 12 * u + (i ? 1 : -1) * 47 * u, ss = (15 + 3 * beat) * u; ctx.save(); ctx.translate(sx, y); ctx.rotate((i ? 1 : -1) * time * 1.6); ctx.drawImage(Art.spr.starSmall, -ss, -ss, ss * 2, ss * 2); ctx.restore(); }
    } else {
      // 進み：つぎの倍率（右はしに小さく）まで
      var px = bx + 74 * u, pw = 84 * u, ph = 13 * u, up = T.GEAR_UP[g];
      pill(px - 2.5 * u, y - ph / 2 - 2.5 * u, pw + 5 * u, ph + 5 * u, Art.INK);
      pill(px, y - ph / 2, pw, ph, 'rgba(255,255,255,0.35)');
      if (st.fill > 0.03) { ctx.save(); ctx.beginPath(); ctx.rect(px, y - ph, pw * st.fill, ph * 2); ctx.clip(); pill(px, y - ph / 2, pw, ph, '#ffffff'); ctx.globalAlpha = st.badge * 0.55; ctx.fillStyle = c[1]; ctx.fillRect(px, y, pw, ph / 2); ctx.restore(); }
      if (up) text(tx.mult(T.GEAR_MULT[up]), px + pw + 22 * u, y + 1 * u, 18 * u, '#ffffff', 4.5 * u, impact);
      geo.gearX = px + pw * st.fill;
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function draw(dt) {
    var u = geo.u, x = geo.hudX, i;
    time += dt;
    var play = S.scene === 'play' || S.scene === 'pause' || S.scene === 'result' || S.scene === 'ready';
    if (!play) return;
    drawClock(dt);

    if (S.scene === 'result' && !(S.ending > 0)) return;      // 結果のカードが同じ数字を大きく出している

    // ★ ×5 からの炎は、高度の数字の うしろで もえる（数字と札には かけない）
    if (S.gear > T.FEVER && st.badge > 0.02 && S.scene !== 'result') flames(x - 12 * u, geo.gearY + 4 * u, (S.gear >= T.GEAR_MAX ? 200 : 196) * u, 40 * u, S.gear, st.badge * 0.95);
    // ---- 高度（大きく。跳ぶたびに高速で回る）。いちばん大事な数字なので、いちばん大きい
    var shown = Math.round(S.camAlt);
    if (shown !== st.lastAlt) { st.altPop = Math.min(1, st.altPop + 0.5); st.lastAlt = shown; }
    st.altPop = Math.max(0, st.altPop - dt * 5);
    var as = (56 + 9 * st.altPop) * u, str = tx.meters(shown), impact = "'KG Impact', 'KG Round', sans-serif";
    var tw = textW(str, as, impact);
    // ◆ 自分の記録を こえたら、そのあとは ずっと金色（こえた瞬間は 大きくはずむ）
    var rc = S.rec && S.rec.over ? S.rec : null, col = rc ? '#ffe066' : '#ffffff';
    if (rc) { var rs = 1 + 0.45 * Math.max(0, 1 - (S.gt - rc.gt) / 420); as *= rs; tw *= rs; }
    text(str, x - 12 * u, 94 * u, as, col, 9 * u, impact);
    text('m', x - 12 * u + tw / 2 + 17 * u, 101 * u, 27 * u, col, 7 * u, impact);
    // この1問で のぼった高さ（+43m）。大きく のぼるほど、字も大きい。ずり落ちたときは −（すぐ もどせる）
    if (st.gain && st.gain.t < 1.05) {
      var g = st.gain, ga = g.t > 0.75 ? (1.05 - g.t) / 0.3 : 1, g0 = g.v < 0 ? 27 : Math.min(60, 22 + 3.6 * Math.sqrt(g.v)), gs = g0 * (g.t < 0.1 ? 0.7 + 4.8 * g.t : 1.18 - 0.18 * Math.min(1, (g.t - 0.1) * 8));
      g.t += dt;
      ctx.globalAlpha = clamp(ga, 0, 1);
      // 数字の右に。右に入りきらないとき（左きき・せまい画面）は、数字の左に
      var gt = (g.v < 0 ? '−' : '+') + tx.meters(Math.abs(g.v)) + 'm', pop = "'KG Pop', 'KG Round', sans-serif", gx0 = x - 12 * u + tw / 2 + 36 * u, over = gx0 + textW(gt, g0 * 1.1 * u, pop) > geo.left + geo.vis - 10 * u;
      text(gt, over ? x - 12 * u - tw / 2 - 10 * u : gx0, (88 - 14 * g.t) * u, gs * u, g.v < 0 ? '#d6e4ff' : g.v >= 60 ? '#fff6c2' : '#ffe066', (g0 > 40 ? 8 : 6) * u, pop, over ? 'right' : 'left');
      ctx.globalAlpha = 1;
    }
    drawMult(dt, x);
    // ◆ 「きろく +120m」：倍率の札の下で、のびつづける
    if (rc && S.scene !== 'result' && !S.fork) {               // （分かれ道の「どっちの道へ？」と重ねない）
      st.recUp = st.recOf === S.stats ? st.recUp + (Math.max(0, S.camAlt - rc.base) - st.recUp) * (1 - Math.exp(-dt * 10)) : 0; st.recOf = S.stats;
      ctx.globalAlpha = clamp((S.gt - rc.gt - 500) / 300, 0, 1);
      text(tx.recUp(Math.round(st.recUp)), x - 12 * u, geo.gearY + 55 * u, 25 * u, '#ffe066', 6.5 * u, "'KG Pop', 'KG Round', sans-serif");
      ctx.globalAlpha = 1;
    }

    // ---- 大きなことば（着いた空・ばね雲・よけた…）。重なったら順番に出す。キャラクターにはかぶせない
    if (!st.banner && st.queue.length) st.banner = st.queue.shift();
    if (st.rec && (st.rec.t += dt) < 1.5) drawRecord(st.rec.t);
    else if (st.banner && !S.fork) {                                // 分かれ道の雲とは重ねない（選んだあとに出る）
      var b = st.banner;
      b.t += dt;
      if (b.t >= b.life || (st.queue.length && b.t > 0.7)) st.banner = null;
      else {
        var sc = b.t < 0.1 ? 0.5 + 0.65 * (b.t / 0.1) : b.t < 0.2 ? 1.15 - 0.15 * ((b.t - 0.1) / 0.1) : 1;
        ctx.globalAlpha = b.t > b.life - 0.25 ? (b.life - b.t) / 0.25 : 1;
        // キャラクターの列にかからない幅におさめる（長いことばは小さくする）
        var avail = geo.vis - 172 * u - 130 * u - 50 * u, bfont = "'KG Pop', 'KG Round', sans-serif", bs = b.size * u;
        var bw = textW(b.text, bs, bfont);
        if (bw > avail) bs *= avail / bw;
        var bxc = geo.flip ? geo.left + geo.vis - 50 * u - avail / 2 : geo.left + 50 * u + avail / 2;   // 高度のものさし（端の線と、じぶんの印）にかけない
        text(b.text, bxc, geo.gearY + 100 * u, bs * sc, b.color, 9 * u, bfont);
        if (b.sub) {
          // ラストジャンプの2行目（たびに足した高さ）：少しおくれて、下から上へ のぼりながら出る
          var su = clamp((b.t - 0.18) / 0.22, 0, 1), ss = Math.min(27 * u, 27 * u * avail / Math.max(1, textW(b.sub, 27 * u)));
          ctx.globalAlpha *= su;
          text(b.sub, bxc, geo.gearY + (160 - 8 * su - 4 * clamp(b.t - 0.4, 0, 1)) * u, ss, '#ffe066', 7 * u);
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  // ◆ 自分の記録を こえた：空の まん中に いちばん大きく（1.5秒。ほかの大きなことばは、そのあとに）
  function drawRecord(t) {
    var u = geo.u, av = geo.vis - 60 * u, f = "'KG Pop', 'KG Round', sans-serif", w = tx.recNow, size = 84 * u, x = geo.left + geo.vis / 2, y = geo.h * 0.56, k = t < 0.1 ? 0.4 + 0.85 * t / 0.1 : t < 0.22 ? 1.25 - 0.25 * (t - 0.1) / 0.12 : 1 + 0.02 * Math.sin(t * 14), tw = textW(w, size, f);
    if (tw > av) size *= av / tw;
    ctx.globalAlpha = clamp((1.5 - t) / 0.3, 0, 1);
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.05); ctx.scale(k, k);
    text(w, 0, 0, size, '#ffe066', 16 * u, f);
    ctx.restore();
    if (t > 0.2) text(tx.recWas(st.rec.base), x, y + 64 * u, 25 * u, '#ffffff', 7 * u);
    ctx.globalAlpha = 1;
  }

  // 大きなことばは、1回の正解に1つ。SAY_GAP 秒のうちに重なったら、大事なほうだけを残す（tune.js の SAY_RANK）
  function push(b) {
    var last = st.queue.length ? st.queue[st.queue.length - 1] : st.banner;
    if (!b.text) return;
    b.at = time;
    if (last && time - last.at < T.SAY_GAP) {
      if (b.pr <= last.pr) return;
      if (st.queue.length) st.queue[st.queue.length - 1] = b; else st.banner = b;
      return;
    }
    if (st.queue.length >= 2) st.queue.shift();
    st.queue.push(b);
  }

  var SIZE = { zone: 38, found: 36, ahead: 36, big: 40, star: 40, dodge: 40, pass: 44, fresh: 26, fever: 44, over: 40, heat: 40 };
  var COLOR = { spurt: '#ffd23e', pass: '#bfffd9', fever: '#ffe066', big: '#ffe066', found: '#ffe066', ahead: '#ffe066', star: '#ffe066', dodge: '#bff0ff', fresh: '#d6e4ff', over: '#ffd23e', heat: '#ffc6f0' };
  NB.Hud = {
    init: function (o) { ctx = o.ctx; geo = o.geo; Art = NB.Art; T = NB.Tune; S = NB.Game.S; Fx = NB.Fx; tx = o.tx; color = o.color; },
    draw: draw,
    labels: labels,
    text: text,
    medalDot: medalDot,
    // 大きなことば。kind（tune.js の SAY_RANK と同じ名前）で、色・大きさ・大事さが決まる
    banner: function (label, kind, o) {
      o = o || {};
      push({ text: label, t: 0, pr: T.SAY_RANK[kind] || 0, life: o.life || 1.3, size: o.size || SIZE[kind] || 38, color: o.color || COLOR[kind] || '#ffffff' });
    },
    busy: function () { return !!st.banner && st.banner.t < 0.8; },
    // 高さ y に、いま大きなことばが出ているか（ロープの「自己ベスト」と重ねない）
    over: function (y) { return !!st.banner && Math.abs(y - geo.gearY - 100 * geo.u) < 44 * geo.u; },
    // ほかの言葉を消して、これだけを出す（ラストジャンプ）
    only: function (label, sub) { st.queue.length = 0; st.rec = null; st.banner = { text: label, sub: sub || '', t: 0, at: time, pr: 100, life: 1.25, size: 46, color: '#ffe066' }; },
    pop: function (what) { if (what === 'alt') st.altPop = 1; else if (what === 'gear') st.gearPop = 1; else if (what === 'over') st.overPop = 1; },
    // この1問で のぼった高さ（m。ずり落ちたら −）
    gain: function (m) { m = Math.round(m); if (m) st.gain = { v: m, t: 0 }; },
    record: function (base) { st.rec = { t: 0, base: base }; st.banner = null; st.queue.length = 0; Fx.labels.length = 0; },
    MEDAL: MEDAL,
  };
})();
