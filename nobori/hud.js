/*
 * ほしのぼり — 空の上に重ねる表示（Canvas）：時計の月・高度・ギア（ながれ星モードの燃料）・大きなことば・
 * 正解のひとこと・高度ものさし（じぶん・ゴースト・自己ベスト・ゾーンの境目）。render.js の frame() から呼ばれる。
 * 式バーとテンキー（DOM）の上には何も描かない。数字のタイマーは出さない（時計は空を渡る月）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var TAU = Math.PI * 2;
  var ctx, geo, Art, T, S, tx, Fx;
  var color = '#ff6b9a';
  var time = 0;
  var st = { altPop: 0, gearPop: 0, overPop: 0, ghostPop: 0, banner: null, queue: [], lastAlt: 0, runAt: 0 };
  var MEDAL = { bronze: ['#e9a05c', '#a8612a'], silver: ['#eef3fb', '#8f9fba'], gold: ['#ffe066', '#d99a12'] };
  // 高度ものさしの色：そのゾーンの空の色
  var ZONE_COL = { town: '#58b4fb', cloud: '#e6f5ff', sunset: '#ff9db2', stars: '#3b3a94', aurora: '#27a394', moon: '#ffe9a6' };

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

  // ------------------------------------------------------------------ 時計・高度・ギア・大きなことば

  function draw(dt) {
    var u = geo.u, x = geo.hudX, i;
    time += dt;
    var play = S.scene === 'play' || S.scene === 'pause' || S.scene === 'result' || S.scene === 'ready';
    if (!play) return;

    // ---- 時計：月が空を左から右へ渡る（数字は出さない）。止まっている間は月が光る
    var x0 = geo.left + (geo.flip ? 56 : 128) * u, x1 = geo.left + geo.vis - (geo.flip ? 128 : 56) * u, f = clamp(S.clockMs / (T.PLAY_SEC * 1000), 0, 1);
    var mx = x0 + (x1 - x0) * f, my = 46 * u - Math.sin(f * Math.PI) * 18 * u, cm = Art.spr.clockMoon, ms = cm.w * u * 1.02;
    ctx.strokeStyle = S.phase === 'main' ? 'rgba(255,255,255,0.4)' : 'rgba(255,226,120,0.7)';
    ctx.lineWidth = 2.5 * u;
    ctx.setLineDash([2 * u, 9 * u]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (i = 0; i <= 24; i++) {
      var ff = i / 24, px = x0 + (x1 - x0) * ff, py = 46 * u - Math.sin(ff * Math.PI) * 18 * u;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(x1, 46 * u, 4.5 * u, 0, TAU); ctx.fill();
    if (S.clockStopped && S.scene === 'play') {
      var pg = 0.6 + 0.4 * Math.sin(time * 4);
      ctx.globalAlpha = 0.55 + 0.35 * pg;
      ctx.drawImage(Art.spr.glowWarm, mx - ms * (0.95 + 0.18 * pg), my - ms * (0.95 + 0.18 * pg), ms * (1.9 + 0.36 * pg), ms * (1.9 + 0.36 * pg));
      ctx.globalAlpha = 1;
      text(tx.clockStop, mx + (f > 0.6 ? -1 : 1) * (ms * 0.5 + 4 * u), my - 2 * u, 17 * u, '#fff3b0', 5 * u, null, f > 0.6 ? 'right' : 'left');
    } else if (S.over) {
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(time * 9);
      ctx.drawImage(Art.spr.glowWarm, mx - ms, my - ms, ms * 2, ms * 2);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(cm, mx - ms / 2, my - ms / 2, ms, ms);

    if (S.scene === 'result' && !(S.ending > 0)) return;      // 結果のカードが同じ数字を大きく出している

    // ---- 高度（大きく。跳ぶたびに高速で回る）
    var shown = Math.round(S.camAlt);
    if (shown !== st.lastAlt) { st.altPop = Math.min(1, st.altPop + 0.5); st.lastAlt = shown; }
    st.altPop = Math.max(0, st.altPop - dt * 5);
    st.ghostPop = Math.max(0, st.ghostPop - dt * 1.8);
    var as = (50 + 7 * st.altPop) * u, str = tx.meters(shown), impact = "'KG Impact', 'KG Round', sans-serif";
    var tw = textW(str, as, impact);
    text(str, x - 12 * u, 92 * u, as, '#ffffff', 9 * u, impact);
    text('m', x - 12 * u + tw / 2 + 16 * u, 98 * u, 26 * u, '#ffffff', 7 * u, impact);
    // ラストスパートと延長フライトの間は、高さが 1.5 倍（かせぎ時）だと、ずっと出しておく
    if (S.phase !== 'main' && S.scene === 'play' && S.item) {
      text(tx.spurtTag, x - 12 * u + tw / 2 + 70 * u, 90 * u, (27 + 2.5 * Math.sin(time * 9)) * u, '#ffd23e', 6.5 * u, "'KG Pop', 'KG Round', sans-serif");
    }

    // ---- ギア：5つの粒。いまのギアまで色がつき、次の粒に「粒」がたまっていく。
    //      ギア5（ながれ星モード）は金色。燃料がへるにつれて、右から消えていく
    st.gearPop = Math.max(0, st.gearPop - dt * 2.2);
    var pw = 36 * u, phh = 18 * u, gap = 6 * u, gx = x - (pw * 5 + gap * 4) / 2 + 22 * u, gy = geo.gearY;
    var fever = S.gear >= T.GEAR_MAX;
    var grain = NB.Game.grainsNow() / (T.GEAR_NEED[Math.min(S.gear, T.GEAR_MAX - 1)] || 1);
    var fuel = fever ? (S.phase === 'main' ? clamp(S.fuel / T.FEVER_MS, 0, 1) : 1) : 0;
    var low = fever && S.phase === 'main' && fuel < 0.3 ? 0.55 + 0.45 * Math.sin(time * 14) : 1;
    var bp = NB.Sfx.beatPhase(), beat = bp == null ? Math.max(0, Math.sin(time * 5.8)) * 0.6 : (1 - bp) * (1 - bp);
    text(tx.gearLabel, gx - 32 * u, gy + phh / 2 + 1 * u, 20 * u, '#ffffff', 5.5 * u);
    for (i = 0; i < 5; i++) {
      var bx = gx + i * (pw + gap), on = i < S.gear, by = gy - (on && i === S.gear - 1 ? st.gearPop * 8 * u : 0);
      pill(bx - 2.5 * u, by - 2.5 * u, pw + 5 * u, phh + 5 * u, Art.INK);
      if (fever) {
        // 燃料：5つの粒ぜんたいを 1 本のゲージとして、左から fuel の所まで金色
        var part = clamp(fuel * 5 - i, 0, 1);
        pill(bx, by, pw, phh, 'rgba(255,255,255,0.28)');
        if (part > 0) {
          ctx.save();
          ctx.beginPath(); ctx.rect(bx, by - 1, pw * part, phh + 2); ctx.clip();
          ctx.globalAlpha = low;
          pill(bx, by, pw, phh, '#ffe066');
          ctx.restore();
          ctx.globalAlpha = 1;
        }
      } else {
        pill(bx, by, pw, phh, on ? color : 'rgba(255,255,255,0.28)');
        if (i === S.gear && grain > 0) {
          ctx.save();
          ctx.beginPath(); ctx.rect(bx, by, pw * clamp(grain, 0, 1), phh); ctx.clip();
          pill(bx, by, pw, phh, 'rgba(255,255,255,0.95)');
          ctx.restore();
        }
      }
      if (on && !fever) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(bx + 5 * u, by + 3 * u, pw - 10 * u, 2.5 * u); }
      // ギアの光は BGM の拍で脈打つ（考えている間も、止まって見せない）
      if (on && beat > 0.02 && S.scene === 'play' && (!fever || clamp(fuel * 5 - i, 0, 1) >= 1)) { ctx.globalAlpha = 0.5 * beat; pill(bx, by, pw, phh, '#ffffff'); ctx.globalAlpha = 1; }
    }
    geo.gearX = gx + Math.min(S.gear, 4) * (pw + gap) + pw / 2;
    if (fever && T.GLOW_SCALE > 0) {
      ctx.globalAlpha = (0.35 + 0.25 * Math.sin(time * 6)) * T.GLOW_SCALE;
      ctx.drawImage(Art.spr.glowWarm, gx - 20 * u, gy - 22 * u, pw * 5 + gap * 4 + 40 * u, phh + 44 * u);
      ctx.globalAlpha = 1;
    }
    // おまもり（1プレイに1回、ミスを身代わり）
    if (S.charm && S.scene === 'play') {
      var ox = gx + 5 * (pw + gap) + 14 * u, oy = gy + phh / 2;
      ctx.drawImage(Art.spr.charm, ox - 13 * u, oy - 15 * u, 26 * u, 30 * u);
    }
    // ギアの下の1行：延長フライトの回数（いちばん叫ぶ所）／ながれ星モードのしるし
    var tagY = gy + phh + 19 * u, tagX = gx + (pw * 5 + gap * 4) / 2;
    st.overPop = Math.max(0, st.overPop - dt * 4);
    if (S.over && S.scene === 'play') {
      text(tx.overCount(S.over.n), tagX, tagY + 4 * u, (27 + 12 * st.overPop) * u, '#ffd23e', 7 * u, "'KG Pop', 'KG Round', sans-serif");
    } else if (fever && S.scene === 'play') {
      ctx.drawImage(Art.spr.starSmall, tagX - textW(tx.gearMaxTag, 18 * u) / 2 - 24 * u, tagY - 11 * u, 22 * u, 22 * u);
      text(tx.gearMaxTag, tagX + 6 * u, tagY, 18 * u, '#ffe066', 5 * u);
    }

    // ---- 大きなことば（ラストスパート・ギアアップなど）。重なったら順番に出す。キャラクターにはかぶせない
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
        text(b.text, bxc, geo.gearY + 96 * u, bs * sc, b.color, 9 * u, bfont);
        if (b.sub) {
          // ラストジャンプの2行目（たびに足した高さ）：少しおくれて、下から上へ のぼりながら出る
          var su = clamp((b.t - 0.18) / 0.22, 0, 1), ss = Math.min(27 * u, 27 * u * avail / Math.max(1, textW(b.sub, 27 * u)));
          ctx.globalAlpha *= su;
          text(b.sub, bxc, geo.gearY + (156 - 8 * su - 4 * clamp(b.t - 0.4, 0, 1)) * u, ss, '#ffe066', 7 * u);
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  // ------------------------------------------------------------------ 高度ものさし

  // じぶん・ゴースト（相手）・自己ベストの星・ゾーンの境目（印だけ。m の数字は出さない）
  function ruler() {
    // 上のはしは、ギアの行（高い画面では はしに寄る）より下から
    var u = geo.u, x = geo.flip ? geo.left + geo.vis - 26 * u : geo.left + 26 * u, y0 = geo.h * 0.94, y1 = Math.max(geo.h * 0.2, geo.gearY + 36 * u), i;
    var best = S.save ? S.save.best || 0 : 0, playing = S.scene === 'play' || S.scene === 'pause';
    var gh = S.scene === 'ready' || (S.scene === 'result' && !(S.ending > 0)) ? S.nextGhost : S.ghost;
    var z = S.zones ? S.zones.list : [];
    // ものさしの上の端：月の境目が入る高さ（その子の基準高度の 1.45 倍の少し上）。それをこえて登ったら伸びる
    var top = Math.max(200, z.length ? z[z.length - 1].from * 1.06 : 0, gh ? gh.alt * 1.1 : 0, best * 1.04, S.alt * 1.1);
    function yy(m) { return y0 + (y1 - y0) * clamp(m / top, 0, 1); }
    var dir = geo.flip ? -1 : 1, zi, za, zb;
    // 台（紺のふち）
    ctx.lineCap = 'round';
    ctx.strokeStyle = Art.INK;
    ctx.lineWidth = 15 * u;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    // ゾーンごとの空の色（これから行く空が、下から順に見えている）。上と下のはしは丸く
    ctx.lineWidth = 9.5 * u;
    ctx.lineCap = 'butt';
    var topCol = ZONE_COL.town;
    for (zi = 0; zi < Math.max(1, z.length); zi++) {
      za = z.length ? z[zi].from : 0;
      if (za > top) break;
      zb = zi + 1 < z.length ? Math.min(top, z[zi + 1].from) : top;
      topCol = ctx.strokeStyle = ZONE_COL[z.length ? z[zi].id : 'town'] || '#ffffff';
      ctx.beginPath(); ctx.moveTo(x, yy(za) + 0.5); ctx.lineTo(x, yy(zb)); ctx.stroke();
    }
    ctx.fillStyle = ZONE_COL.town;
    ctx.beginPath(); ctx.arc(x, y0, 4.75 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = topCol;
    ctx.beginPath(); ctx.arc(x, y1, 4.75 * u, 0, TAU); ctx.fill();
    ctx.lineCap = 'round';
    // まだ登っていない所は、少し暗くしておく（登ったぶんだけ、色があざやかになる）
    ctx.strokeStyle = 'rgba(22,28,90,0.24)';
    ctx.lineWidth = 9.5 * u;
    if (yy(S.camAlt) - 4 * u > y1) { ctx.beginPath(); ctx.moveTo(x, yy(S.camAlt) - 4 * u); ctx.lineTo(x, y1); ctx.stroke(); }
    // のぼったぶん：まん中に、プレイヤーの色のしん
    ctx.strokeStyle = color;
    ctx.lineWidth = 4 * u;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, yy(S.camAlt)); ctx.stroke();
    // ゾーンの境目（白い きざみ）。いちばん上は月
    for (i = 1; i < z.length; i++) {
      if (z[i].from > top) break;
      var zy = yy(z[i].from);
      ctx.fillStyle = Art.INK;
      ctx.fillRect(x - 10.5 * u, zy - 2.5 * u, 21 * u, 5 * u);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 9 * u, zy - 1.2 * u, 18 * u, 2.4 * u);
    }
    // いちばん上は、めざす月
    if (z.length) ctx.drawImage(Art.spr.moon, x - 13 * u, y1 - 15 * u, 26 * u, 26 * u);
    if (best > 0) {
      var by = yy(best);
      ctx.drawImage(Art.spr.starSmall, x - 11 * u, by - 11 * u, 22 * u, 22 * u);
    }
    if (gh) {
      var gy = yy(playing ? S.ghostAlt : gh.alt), gxc = x + dir * 19 * u;
      // 相手のしるし：メダルの色の丸の上にゴースト（さっきの じぶん は白いまま）。もう一度ぬいたときは、印がはねるだけ
      gxc += dir * Math.sin(st.ghostPop * Math.PI) * 14 * u;
      var gk = (1 + 0.45 * st.ghostPop) * u;
      if (MEDAL[gh.kind]) medalDot(gxc, gy, 12.5 * gk, gh.kind);
      ctx.globalAlpha = 0.95;
      ctx.drawImage(Art.spr.ghost, gxc - 13 * gk, gy - 14 * gk, 26 * gk, 28 * gk);
      ctx.globalAlpha = 1;
      // 相手の名前：待機の間と、発射して 5 秒のあいだ（結果の画面では、カードの下の「つぎの あいて」が同じことを言っている）
      // （待機の間は、左の「きょうの やること」が相手を言っている）
      var showName = S.scene === 'play' && S.clockMs < 5000;
      if (showName) {
        var name = tx.ghostName(gh.kind, gh.far, gh.old);
        ctx.globalAlpha = playing ? clamp((5000 - S.clockMs) / 600, 0, 1) : 1;
        text(name, gxc + dir * 20 * u, gy + 1 * u, 17 * u, '#ffffff', 5 * u, null, geo.flip ? 'right' : 'left');
        ctx.globalAlpha = 1;
      }
    }
    var my = yy(S.camAlt);
    ctx.fillStyle = Art.INK;
    ctx.beginPath(); ctx.arc(x, my, 12.5 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, my, 10 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, my, 7.2 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(x - 2.2 * u, my - 2.6 * u, 2.2 * u, 0, TAU); ctx.fill();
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

  var SIZE = { zone: 30, zonefx: 30, air: 30, found: 36, ahead: 36, toku: 36, spring: 40, star: 40, gear: 38 };
  var COLOR = { spurt: '#ffd23e', pass: '#bfffd9', fever: '#ffe066', feverend: '#ffe066', spring: '#ffe066', found: '#ffe066', ahead: '#ffe066', toku: '#bff0ff', star: '#ffe066', dash: '#bff0ff', air: '#bff0ff', zonefx: '#bff0ff' };
  NB.Hud = {
    init: function (o) { ctx = o.ctx; geo = o.geo; Art = NB.Art; T = NB.Tune; S = NB.Game.S; Fx = NB.Fx; tx = o.tx; color = o.color; },
    draw: draw,
    ruler: ruler,
    labels: labels,
    text: text,
    medalDot: medalDot,
    // 大きなことば。kind（tune.js の SAY_RANK と同じ名前）で、色・大きさ・大事さが決まる
    banner: function (label, kind, o) {
      o = o || {};
      push({ text: label, t: 0, pr: T.SAY_RANK[kind] || 0, life: o.life || (kind === 'gear' ? 1.0 : 1.3), size: o.size || SIZE[kind] || 38, color: o.color || COLOR[kind] || '#ffffff' });
    },
    busy: function () { return !!st.banner && st.banner.t < 0.8; },
    // ほかの言葉を消して、これだけを出す（ラストジャンプ）
    only: function (label, sub) { st.queue.length = 0; st.banner = { text: label, sub: sub || '', t: 0, at: time, pr: 100, life: 1.25, size: 46, color: '#ffe066' }; },
    pop: function (what) { if (what === 'alt') st.altPop = 1; else if (what === 'gear') st.gearPop = 1; else if (what === 'over') st.overPop = 1; else if (what === 'ghost') st.ghostPop = 1; },
    MEDAL: MEDAL,
  };
})();
