/*
 * ほしのぼり — 空の上に重ねる表示（Canvas）：時計（はっきりしたゲージ。さいごの10秒は数字）・高度・いきおいと 流れ星モードの残り（別のゲージ）・
 * 大きなことば・正解のひとこと。render.js の frame() から呼ばれる。式バーとテンキー（DOM）の上には何も描かない。
 * はじめての回に出すのは、時計と高度だけ（tune.js の SHOW_FROM）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var TAU = Math.PI * 2;
  var ctx, geo, Art, T, S, tx, Fx;
  var color = '#ff6b9a';
  var time = 0;
  var st = { altPop: 0, gearPop: 0, overPop: 0, gain: null, banner: null, queue: [], lastAlt: 0, runAt: 0 };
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

  // 残り時間：はっきりした横のゲージ。のこりが減ると左へ ちぢむ。さいごの10秒は、数字も出る。止まっている間は むらさき＋「とけい ストップ」。
  // とっくんでは、時計のかわりに「なん問目か」。延長では、数えた数
  function drawClock(dt) {
    var u = geo.u, pad = 104 * u, x0 = geo.flip ? geo.left + 30 * u : geo.left + pad, x1 = geo.left + geo.vis - (geo.flip ? pad : 30 * u), y = 30 * u, r = 20 * u, h = 23 * u, bx = x0 + r * 2 + 6 * u, w = Math.min(x1 - bx, 430 * u);
    var leftMs = T.PLAY_SEC * 1000 - S.clockMs, f = clamp(leftMs / (T.PLAY_SEC * 1000), 0, 1), stop = S.clockStopped && S.scene === 'play' && !S.final, sec = Math.ceil(leftMs / 1000), i;
    if (S.scene === 'result') return;
    var toku = S.scene === 'ready' ? !!S.nextToku : S.mode === 'toku';
    if (toku) {
      // とっくん：15 このしるしが、解くたびに うまっていく
      var n = T.TOKU_N, done = S.stats ? S.stats.n : 0, gap = Math.min(30 * u, (x1 - x0 - 110 * u) / n);
      for (i = 0; i < n; i++) { var px = x0 + 12 * u + i * gap, on = i < done, rr = (i === done ? 9.5 + 1.5 * Math.sin(time * 6) : 8.5) * u; ctx.fillStyle = Art.INK; ctx.beginPath(); ctx.arc(px, y, rr + 2.6 * u, 0, TAU); ctx.fill(); ctx.fillStyle = on ? '#ffd84a' : i === done ? '#ffffff' : 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.arc(px, y, rr, 0, TAU); ctx.fill(); }
      text(tx.tokuCount(Math.min(n, done + (S.scene === 'play' ? 1 : 0)), n), x0 + 12 * u + n * gap + 8 * u, y + 1 * u, 21 * u, '#ffffff', 5.5 * u, null, 'left');
      return;
    }
    if (S.over || S.final) {
      st.overPop = Math.max(0, st.overPop - dt * 4);
      if (S.over) { var hi = S.over.n > (S.save.overBest || 0) && S.save.flights > 0 && S.over.n > 1; text(hi ? tx.overHi(S.over.n) : tx.overCount(S.over.n), x0 + 4 * u, y + 4 * u, (28 + 12 * st.overPop) * u, hi ? '#fff6c2' : '#ffd23e', 7 * u, "'KG Pop', 'KG Round', sans-serif", 'left'); }
      return;
    }
    var col = stop ? '#c3aeff' : sec <= 10 ? '#ff8a4a' : sec <= 20 ? '#ffd84a' : '#7fe0ff', show = sec <= 10 && S.scene === 'play';
    pill(bx - 3.5 * u, y - h / 2 - 3.5 * u, w + 7 * u, h + 7 * u, Art.INK);
    pill(bx, y - h / 2, w, h, 'rgba(255,255,255,0.3)');
    if (f > 0.004) { ctx.save(); ctx.beginPath(); ctx.rect(bx, y - h, Math.max(h * 0.6, w * f), h * 2); ctx.clip(); pill(bx, y - h / 2, w, h, col); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(bx + 8 * u, y - h / 2 + 3 * u, w - 16 * u, 4 * u); ctx.restore(); }
    // 10 秒ごとの きざみ
    ctx.fillStyle = 'rgba(39,51,110,0.35)'; for (i = 1; i < 6; i++) ctx.fillRect(bx + w * i / 6 - 1 * u, y - h / 2, 2 * u, h);
    clockFace(x0 + r, y, r, f, stop, col);
    if (stop) { ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * 4); text(tx.clockStop, bx + w * 0.5, y + 1 * u, 19 * u, '#ffffff', 5 * u); ctx.globalAlpha = 1; }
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

  function draw(dt) {
    var u = geo.u, x = geo.hudX, i;
    time += dt;
    var play = S.scene === 'play' || S.scene === 'pause' || S.scene === 'result' || S.scene === 'ready';
    if (!play) return;
    drawClock(dt);

    if (S.scene === 'result' && !(S.ending > 0)) return;      // 結果のカードが同じ数字を大きく出している

    // ---- 高度（大きく。跳ぶたびに高速で回る）。いちばん大事な数字なので、いちばん大きい
    var shown = Math.round(S.camAlt);
    if (shown !== st.lastAlt) { st.altPop = Math.min(1, st.altPop + 0.5); st.lastAlt = shown; }
    st.altPop = Math.max(0, st.altPop - dt * 5);
    var as = (56 + 9 * st.altPop) * u, str = tx.meters(shown), impact = "'KG Impact', 'KG Round', sans-serif";
    var tw = textW(str, as, impact);
    text(str, x - 12 * u, 94 * u, as, '#ffffff', 9 * u, impact);
    text('m', x - 12 * u + tw / 2 + 17 * u, 101 * u, 27 * u, '#ffffff', 7 * u, impact);
    // この1問で のぼった高さ（+43m）。ずり落ちたときは −（すぐ もどせる）
    if (st.gain && st.gain.t < 0.95) {
      var g = st.gain, ga = g.t > 0.65 ? (0.95 - g.t) / 0.3 : 1, gs = (g.v >= 30 ? 34 : 27) * (g.t < 0.1 ? 0.7 + 4.5 * g.t : 1.15 - 0.15 * Math.min(1, (g.t - 0.1) * 10));
      g.t += dt;
      ctx.globalAlpha = clamp(ga, 0, 1);
      // 数字の右に。右に入りきらないとき（左きき・せまい画面）は、数字の左に
      var gt = (g.v < 0 ? '−' : '+') + tx.meters(Math.abs(g.v)) + 'm', pop = "'KG Pop', 'KG Round', sans-serif", gx0 = x - 12 * u + tw / 2 + 36 * u, over = gx0 + textW(gt, (g.v >= 30 ? 39 : 31) * u, pop) > geo.left + geo.vis - 10 * u;
      text(gt, over ? x - 12 * u - tw / 2 - 10 * u : gx0, (84 - 16 * g.t) * u, gs * u, g.v < 0 ? '#d6e4ff' : '#ffe066', 6 * u, pop, over ? 'right' : 'left');
      ctx.globalAlpha = 1;
    }

    // ---- いきおい：●4つ ＋ 星。星が満ちると流れ星モード（下に、別のゲージ）。2回目のプレイから出る
    st.gearPop = Math.max(0, st.gearPop - dt * 2.2);
    var fever = S.gear >= T.GEAR_MAX, gy = geo.gearY;
    if (NB.Game.shows('gear')) {
      var pw = 34 * u, phh = 16 * u, gap2 = 6 * u, gx = x - (pw * 4 + gap2 * 4 + 28 * u) / 2, lit = Math.min(S.gear, 4), grain = fever ? 0 : S.grains / (T.GEAR_NEED[Math.min(S.gear, T.GEAR_MAX - 1)] || 1);
      var bp = NB.Sfx.beatPhase(), beat2 = bp == null ? Math.max(0, Math.sin(time * 5.8)) * 0.6 : (1 - bp) * (1 - bp);
      for (i = 0; i < 4; i++) {
        var bx = gx + i * (pw + gap2), on = i < lit, by2 = gy - (on && i === lit - 1 ? st.gearPop * 8 * u : 0);
        pill(bx - 2.5 * u, by2 - 2.5 * u, pw + 5 * u, phh + 5 * u, Art.INK);
        pill(bx, by2, pw, phh, on ? color : 'rgba(255,255,255,0.28)');
        if (i === S.gear && grain > 0) { ctx.save(); ctx.beginPath(); ctx.rect(bx, by2, pw * clamp(grain, 0, 1), phh); ctx.clip(); pill(bx, by2, pw, phh, 'rgba(255,255,255,0.95)'); ctx.restore(); }
        if (on) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(bx + 5 * u, by2 + 3 * u, pw - 10 * u, 2.5 * u); }
        if (on && beat2 > 0.02 && S.scene === 'play') { ctx.globalAlpha = 0.5 * beat2; pill(bx, by2, pw, phh, '#ffffff'); ctx.globalAlpha = 1; }
      }
      // 星：いきおいが4つ そろってから、下から金色が たまっていく
      var sx = gx + 4 * (pw + gap2) + 15 * u, sy = gy + phh / 2, fill = fever ? 1 : S.gear === 4 ? clamp(grain, 0, 1) : 0, ss = (21 + (fever ? 3 * Math.sin(time * 8) : 0) + 6 * st.gearPop * (S.gear >= 4 ? 1 : 0)) * u;
      ctx.globalAlpha = 0.4; ctx.drawImage(Art.spr.starPale, sx - ss, sy - ss, ss * 2, ss * 2); ctx.globalAlpha = 1;
      if (fill > 0) { ctx.save(); ctx.beginPath(); ctx.rect(sx - ss, sy + ss * 0.8 - ss * 1.6 * fill, ss * 2, ss * 2); ctx.clip(); ctx.drawImage(Art.spr.star, sx - ss, sy - ss, ss * 2, ss * 2); ctx.restore(); }
      geo.gearX = S.gear >= 4 ? sx : gx + S.gear * (pw + gap2) + pw / 2;
    }
    if (fever && S.scene === 'play') {
      // 流れ星モードの残り：いきおいとは別の、金色のゲージ。時計が止まっている間は止まる（むらさき）。さいごの10秒と延長では減らない
      var fy = gy + 34 * u, fw = 190 * u, fx = x - fw / 2 + 12 * u, fu = S.phase === 'main' ? clamp(S.fuel / T.FEVER_MS, 0, 1) : 1, low = fu < 0.3 && !S.clockStopped ? 0.6 + 0.4 * Math.sin(time * 14) : 1;
      pill(fx - 3 * u, fy - 3 * u, fw + 6 * u, 20 * u, Art.INK);
      if (fu > 0.02) { ctx.save(); ctx.beginPath(); ctx.rect(fx, fy - 2 * u, fw * fu, 20 * u); ctx.clip(); ctx.globalAlpha = low; pill(fx, fy, fw, 14 * u, S.clockStopped ? '#d9c4ff' : '#ffd84a'); ctx.restore(); ctx.globalAlpha = 1; }
      ctx.drawImage(Art.spr.star, fx - 26 * u, fy - 12 * u, 36 * u, 36 * u);
      text(tx.gearMaxTag, fx + fw / 2, fy + 7.5 * u, 15.5 * u, '#ffffff', 4.5 * u);
    }

    // ---- 大きなことば（着いた空・ばね雲・よけた…）。重なったら順番に出す。キャラクターにはかぶせない
    if (!st.banner && st.queue.length) st.banner = st.queue.shift();
    if (st.banner) {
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

  var SIZE = { zone: 38, found: 36, ahead: 36, spring: 40, star: 40, close: 40, dodge: 40, pass: 44, fresh: 26 };
  var COLOR = { spurt: '#ffd23e', pass: '#bfffd9', fever: '#ffe066', feverend: '#ffe066', spring: '#ffe066', found: '#ffe066', ahead: '#ffe066', star: '#ffe066', dash: '#bff0ff', close: '#bfffd9', dodge: '#bff0ff', fresh: '#d6e4ff' };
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
    only: function (label, sub) { st.queue.length = 0; st.banner = { text: label, sub: sub || '', t: 0, at: time, pr: 100, life: 1.25, size: 46, color: '#ffe066' }; },
    pop: function (what) { if (what === 'alt') st.altPop = 1; else if (what === 'gear') st.gearPop = 1; else if (what === 'over') st.overPop = 1; },
    // この1問で のぼった高さ（m。ずり落ちたら −）
    gain: function (m) { m = Math.round(m); if (m) st.gain = { v: m, t: 0 }; },
    MEDAL: MEDAL,
  };
})();
