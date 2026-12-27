/*
 * ほしのぼり — 計算が空に描くもの（星座さがし・流星ダッシュの しめ・考えるほど ふえる輪）と、町〜夕やけの 回ごとの ちがい。絵だけで、数字は変えない。
 * render.js の frame() から look（雲のあと）と draw（キャラクターの手前）が呼ばれる。決まりは stars.js（星座）と flow.js（ダッシュ）。
 *
 *   ・星座さがし：空の左下に、星座の点が うすく うかぶ。きれいに答えるたびに、キャラクターから光がとんで 星がともり、線がつながる。
 *     ぜんぶ ともると、まん中へ大きく出て 名前が出る（金＝まちがえずに つないだ・銀＝まちがえた）。
 *   ・流星ダッシュ：式バーのすぐ横に、流れ星の入れものが 問題の数だけならぶ（あと何問か見える）。答えるたびに1つともり、
 *     組が終わると いっせいに空を流れる（「りゅうせい 5れんぱつ！」）。
 *   ・ふみきり星で考えている間：8 秒ごとに光の輪が1つ ふえ、答えた瞬間に ふえたぶんだけ はじける（高さと音は変えない。秒数も出さない）。
 *   ・空の ちがい（S.look＝通算の回数）：雪・風船・入道雲・シャボン玉・花びら。前の回が ノーミスなら 大きな にじ。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var TAU = Math.PI * 2;
  var ctx, geo, Art, T, S, Fx, tx;
  var time = 0, lastStats = null;
  var show = null;               // つなぎ終わった星座 { id, gold, t }
  var grow = 0;                  // 次の星の ともりかけ（なめらかに追う）
  var pops = [];                 // ともった星の「ポン」 [t…]
  var meteors = [];              // いっせいに流れる流れ星 { x, y, t, len, d }
  var slotIn = 0;                // 流れ星の入れものの出入り（0〜1）
  var lastDash = null, dashPop = 0;
  var bubble = null, petal = null, towers = {};
  var card = null, cardKey = '';  // 途中の星座を描いておく1まい

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function hash(a, b) { var x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); }
  function mk(w, h, fn) {
    var c = document.createElement('canvas'), g;
    c.width = w * 2; c.height = h * 2; c.w = w; c.h = h;
    g = c.getContext('2d'); g.scale(2, 2); fn(g);
    return c;
  }

  // ------------------------------------------------------------------ 星座

  // 置き場所：空の左下（ひとことは キャラクターの横、大きなことばは ギアの下に出る。どちらとも重ならない所）
  function box() {
    var u = geo.u, w = 196 * u, h = Math.min(190 * u, geo.h * 0.25);
    return { x: geo.flip ? geo.left + geo.vis - 60 * u - w / 2 : geo.left + 60 * u + w / 2, y: geo.h * 0.945 - h / 2, w: w, h: h };
  }
  // 星座 c を、まん中 (x, y)・はば w・高さ h の中に描く。lit = ともっている星の数、part = 次の星の ともりかけ
  function paint(g, c, x, y, w, h, lit, part, gold, u, alpha, size) {
    var k = Math.min(w / Math.max(c.w, 0.25), h / Math.max(c.h, 0.25)), i, e, a, b, s, p, sp = Art.spr;
    function X(q) { return x + q.x * k; }
    function Y(q) { return y + q.y * k; }
    g.lineCap = 'round';
    // まだの線（うすい紺の上に、うすい白。白い雲の上でも 夜の空でも、形が うっすら見える）→ つながった線（紺のふち ＋ 金・銀）
    var pass;
    for (pass = 0; pass < 2 && lit < c.pts.length; pass++) {
      g.strokeStyle = pass ? 'rgba(255,255,255,' + (0.55 * alpha).toFixed(3) + ')' : 'rgba(30,38,110,' + (0.2 * alpha).toFixed(3) + ')';
      g.lineWidth = (pass ? 1.8 : 4.2) * u;
      g.beginPath();
      for (i = 0; i < c.edges.length; i++) { e = c.edges[i]; if (e[0] < lit && e[1] < lit) continue; a = c.pts[e[0]]; b = c.pts[e[1]]; g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); }
      g.stroke();
    }
    size *= c.pts.length > 11 ? 0.8 : 1;                      // 星の多い星座は、1つずつを小さく
    for (pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass ? (gold ? 'rgba(255,232,130,' : 'rgba(226,238,255,') + (0.95 * alpha).toFixed(3) + ')' : 'rgba(30,38,110,' + (0.55 * alpha).toFixed(3) + ')';
      g.lineWidth = (pass ? 2.8 : 6) * u * size;
      g.beginPath();
      for (i = 0; i < c.edges.length; i++) { e = c.edges[i]; if (e[0] >= lit || e[1] >= lit) continue; a = c.pts[e[0]]; b = c.pts[e[1]]; g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); }
      g.stroke();
    }
    for (i = 0; i < c.pts.length; i++) {
      p = c.pts[i];
      if (i < lit) {
        var pop = pops[i] != null && pops[i] < 0.35 ? 1 + 1.1 * (1 - pops[i] / 0.35) : 1;
        s = 13 * u * size * pop;
        g.globalAlpha = 0.65 * alpha;
        g.drawImage(gold ? sp.glowWarm : sp.glow, X(p) - s * 1.7, Y(p) - s * 1.7, s * 3.4, s * 3.4);
        g.globalAlpha = alpha;
        g.drawImage(gold ? sp.starSmall : sp.starPale, X(p) - s, Y(p) - s, s * 2, s * 2);
      } else {
        // これからの星：小さな白い点（紺のふち）。次の1つは、進んだぶんだけ ふくらむ
        s = (i === lit ? 3.4 + 5.6 * part : 3.4) * u * size;
        g.globalAlpha = (i === lit ? 0.95 : 0.7) * alpha;
        g.fillStyle = 'rgba(30,38,110,0.6)'; g.beginPath(); g.arc(X(p), Y(p), s + 1.8 * u, 0, TAU); g.fill();
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(X(p), Y(p), s, 0, TAU); g.fill();
      }
    }
    g.globalAlpha = 1;
  }
  function starXY(c, i, b) { var k = Math.min(b.w / Math.max(c.w, 0.25), b.h / Math.max(c.h, 0.25)); return { x: b.x + c.pts[i].x * k, y: b.y + c.pts[i].y * k }; }

  function drawCon(dt) {
    var i, c, b = box(), u = geo.u, li, e, k;
    for (i = 0; i < pops.length; i++) pops[i] += dt;
    if (show) {
      // つなぎ終わった：左下から まん中へ大きくなって、光ってから 空へのぼって消える
      show.t += dt;
      var L0 = T.STAR_SHOW_SEC, t = show.t;
      if (t >= L0) { show = null; return; }
      c = NB.Stars.get(show.id);
      e = clamp(t / 0.32, 0, 1); e = 1 - (1 - e) * (1 - e);
      var out = clamp((t - (L0 - 0.5)) / 0.5, 0, 1), sc = 1 + 0.42 * e, cy = b.y + (geo.h * 0.63 - b.y) * e - out * out * 150 * u;
      ctx.globalAlpha = (0.5 + 0.25 * Math.sin(t * 9)) * (1 - out);
      k = b.w * 1.15 * sc;
      ctx.drawImage(show.gold ? Art.spr.glowWarm : Art.spr.glow, b.x - k / 2, cy - k / 2, k, k);
      ctx.globalAlpha = 1;
      paint(ctx, c, b.x + (geo.flip ? -1 : 1) * 14 * u * e, cy, b.w * sc, b.h * sc, c.pts.length, 0, show.gold, u, 1 - out, 1.15);
      return;
    }
    if (!S.con || (S.con.done && !S.starWait) || !(S.scene === 'play' || S.scene === 'pause') || S.ending > 0) return;
    c = NB.Stars.get(S.con.id);
    li = NB.Stars.lit(S.con);
    grow += (li.part - grow) * (1 - Math.exp(-dt * 12));
    // 星がともった直後のほかは 同じ絵なので、1まいに描いておいて写すだけにする（毎フレーム線と光を重ねると、それだけで 1ms をこえた）
    var pad = 26 * u, dpr = NB.Render.dpr(), W = Math.ceil((b.w + pad * 2) * dpr), H = Math.ceil((b.h + pad * 2) * dpr), hot = pops.some(function (p) { return p < 0.35; });
    var key = [S.con.id, li.n, Math.round(grow * 12), S.con.miss === 0, W, H].join();
    if (!card) card = document.createElement('canvas');
    if (hot || key !== cardKey) {
      cardKey = hot ? '' : key;
      if (card.width !== W || card.height !== H) { card.width = W; card.height = H; }
      e = card.getContext('2d');
      e.setTransform(1, 0, 0, 1, 0, 0);
      e.clearRect(0, 0, W, H);
      e.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(e, c, b.w / 2 + pad, b.h / 2 + pad, b.w, b.h, li.n, Math.round(grow * 12) / 12, S.con.miss === 0, u, 0.95, 1);
    }
    ctx.drawImage(card, b.x - b.w / 2 - pad, b.y - b.h / 2 - pad, b.w + pad * 2, b.h + pad * 2);
    // さいごに ともった星だけ、きらっと またたく
    if (li.n > 0) {
      i = starXY(c, li.n - 1, b);
      k = (16 + 5 * Math.sin(time * 4)) * u;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(time * 4);
      ctx.drawImage(Art.spr.spark, i.x - k, i.y - k, k * 2, k * 2);
      ctx.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------------ 流星ダッシュ

  // 入れもの：式バーのすぐ横（空の右上のはし）に、下から上へならぶ
  function slotXY(i) { var u = geo.u; return { x: geo.flip ? geo.left + 30 * u : geo.left + geo.vis - 30 * u, y: (112 + 36 * i) * u }; }
  function drawDash(dt) {
    var u = geo.u, d = S.dash, on = d && S.scene === 'play' && !S.over ? 1 : 0, i, p, s, m;
    slotIn += (on - slotIn) * (1 - Math.exp(-dt * 10));
    dashPop = Math.max(0, dashPop - dt * 4);
    if (d) lastDash = d;
    if (on && lastDash) {
      for (i = 0; i < lastDash.n; i++) {
        p = slotXY(i);
        var lit = i < lastDash.lit, x = p.x + (geo.flip ? -1 : 1) * (1 - slotIn) * 60 * u;
        ctx.globalAlpha = slotIn;
        s = (lit ? 15 + (i === lastDash.lit - 1 ? 9 * dashPop : 0) : 10) * u;
        if (lit) {
          ctx.save(); ctx.translate(x, p.y); ctx.rotate(geo.flip ? -0.95 : 0.95);
          ctx.globalAlpha = 0.85 * slotIn;
          ctx.drawImage(Art.spr.meteor, -5 * u, -34 * u, 10 * u, 34 * u);
          ctx.restore();
          ctx.globalAlpha = slotIn;
          ctx.drawImage(Art.spr.starSmall, x - s, p.y - s, s * 2, s * 2);
        } else {
          ctx.fillStyle = 'rgba(30,38,110,0.6)'; ctx.beginPath(); ctx.arc(x, p.y, s + 2 * u, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6 * u; ctx.beginPath(); ctx.arc(x, p.y, s - 1.5 * u, 0, TAU); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
    // いっせいに流れる：式バーの横から、空をななめに横切る
    for (i = meteors.length - 1; i >= 0; i--) {
      m = meteors[i];
      m.t += dt;
      if (m.t < 0) continue;
      var L0 = 0.75, a = m.t / L0;
      if (a >= 1) { meteors.splice(i, 1); continue; }
      var dir = geo.flip ? 1 : -1, run = geo.vis * 1.05 * (0.25 * a + 0.75 * a * a), mx = m.x + dir * run, my = m.y + run * 0.62;
      ctx.save();
      ctx.translate(mx, my); ctx.rotate(dir < 0 ? 0.98 + 0.03 : -1.01);
      ctx.globalAlpha = Math.sin(Math.min(1, a * 1.25) * Math.PI * 0.5 + (a > 0.8 ? (a - 0.8) * 5 * Math.PI * 0.5 : 0));
      ctx.drawImage(Art.spr.meteor, -9 * u, -m.len, 18 * u, m.len);
      ctx.restore();
      s = (m.big ? 21 : 16) * u;
      ctx.globalAlpha = a > 0.8 ? (1 - a) * 5 : 1;
      ctx.drawImage(Art.spr.starSmall, mx - s, my - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ ふみきり星で考えている間の輪

  function stage(ms) { return clamp(Math.floor(ms / 8000), 0, 3); }
  function drawRings() {
    if (S.scene !== 'play' || !S.item || !S.clockStopped || S.final) return;
    var n = stage(S.gt - S.shownGt), i, u = geo.u, RC = NB.RenderChara, x = RC.charX(), y = RC.charY() + 4 * u, age, r;
    for (i = 0; i < n; i++) {
      age = clamp((S.gt - S.shownGt - 8000 * (i + 1)) / 400, 0, 1);
      r = (96 + 30 * i + 5 * Math.sin(time * 2.2 + i)) * u * (0.6 + 0.4 * age);
      ctx.globalAlpha = age * (0.75 + 0.2 * Math.sin(time * 3 + i));
      ctx.strokeStyle = ['#ffe066', '#ffd0ec', '#bff0ff'][i];
      ctx.lineWidth = 5 * u;
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.34, 0, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ 町〜夕やけの、回ごとの ちがい

  // 入道雲の1まい：大きい雲を5つ重ねるので、毎フレームは描かずに控えを写す（雲の色が変わる空・画面の大きさごとに1まい。雲の上で 60 → 45fps に落ちた）
  function tower(set, w, h) {
    var dpr = NB.Render.dpr(), key = [set, Math.round(w * dpr), Math.round(h * dpr)].join(), cl = Art.spr.cloud[set] || Art.spr.cloud.day, i, cs, cw, g;
    if (towers[key]) return towers[key];
    if (Object.keys(towers).length > 3) towers = {};
    var ch0 = w * 0.64 * cl[1 % cl.length].h / cl[1 % cl.length].w, o = { w: w * 0.72, h: h * 0.38 + ch0, below: ch0 / 2 };
    o.cv = document.createElement('canvas');
    o.cv.width = Math.ceil(o.w * dpr); o.cv.height = Math.ceil(o.h * dpr);
    g = o.cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 上の小さい雲から描いて、下の大きい雲で 平らな底をかくす（もくもくが つながって見える）
    for (i = 4; i >= 0; i--) {
      cs = cl[(i * 2 + 1) % cl.length]; cw = w * (0.64 - 0.09 * i);
      g.drawImage(cs, o.w / 2 + (i % 2 ? 1 : -1) * w * 0.035 - cw / 2, o.h - o.below - h * 0.095 * i - cw * cs.h / cs.w / 2, cw, cw * cs.h / cs.w);
    }
    return (towers[key] = o);
  }
  function drawLook() {
    if (!(T.SKY_LOOKS > 0) || S.scene === 'title') return;
    var a = 1 - NB.Sky.into(3), kind = S.cleanSky ? 6 : S.look % 6, u = geo.u, w = geo.vis, h = geo.h, sp = Art.spr, i, x, y, s, ph, dir = geo.flip ? 1 : -1;
    if (a <= 0.02 || kind === 0) return;
    if (kind === 1) {
      // 雪
      for (i = 0; i < 30; i++) {
        ph = (time * (0.05 + 0.04 * hash(i, 1)) + hash(i, 2) + S.camAlt * 0.004 * (0.5 + hash(i, 3))) % 1;
        s = (3.5 + 4.5 * hash(i, 4)) * u;
        x = geo.left + w * hash(i, 5) + Math.sin(time * 0.9 + i) * 16 * u; y = -10 * u + (h + 20 * u) * ph;
        ctx.globalAlpha = a * (0.6 + 0.35 * hash(i, 6));
        ctx.drawImage(sp.dot, x - s, y - s, s * 2, s * 2);
      }
    } else if (kind === 2) {
      // 風船の群れ：いっしょに のぼっていく
      for (i = 0; i < 6; i++) {
        var bs = sp[i % 2 ? 'balloonA' : 'balloonB'], bw = bs.w * u * (0.42 + 0.3 * hash(i, 11));
        ph = (time * (0.03 + 0.014 * hash(i, 12)) + hash(i, 13)) % 1;
        x = geo.left + w * (0.08 + 0.78 * hash(i, 14)) + Math.sin(time * 0.7 + i * 2) * 10 * u; y = h * (1.1 - 1.25 * ph);
        ctx.globalAlpha = a * 0.95;
        ctx.drawImage(bs, x - bw / 2, y - bw * 0.7, bw, bw * bs.h / bs.w);
      }
    } else if (kind === 3) {
      // 入道雲：もくもくと高い雲が、横に立っている。のぼるほど下へ遠ざかり、夕やけに着くころには 足もとの下（追いこした、と分かる。雲の上で重ねて描く量も へる）
      var tw = tower(Art.cloudSet(NB.Sky.zoneId(S.camAlt)), w, h), dq = NB.Render.dpr();
      ctx.globalAlpha = a;
      x = geo.left + w * (geo.flip ? 0.8 : 0.2) - tw.w / 2; y = h * 0.86 - tw.h + tw.below + h * 0.62 * Math.max(0, S.camAlt) / S.zones.list[2].from;
      if (y < h) ctx.drawImage(tw.cv, Math.round(x * dq) / dq, Math.round(y * dq) / dq, tw.w, tw.h);
    } else if (kind === 4) {
      // シャボン玉
      for (i = 0; i < 13; i++) {
        ph = (time * (0.05 + 0.03 * hash(i, 21)) + hash(i, 22)) % 1;
        s = (12 + 20 * hash(i, 23)) * u;
        x = geo.left + w * hash(i, 24) + Math.sin(time * 1.1 + i * 1.7) * 18 * u; y = h * (1.05 - 1.15 * ph);
        ctx.globalAlpha = a * 0.9 * Math.min(1, (1 - ph) * 5);
        ctx.drawImage(bubble, x - s, y - s, s * 2, s * 2);
      }
    } else if (kind === 5) {
      // 花びら：風にのって、ひらひら ななめに流れていく
      for (i = 0; i < 18; i++) {
        ph = (time * (0.07 + 0.05 * hash(i, 31)) + hash(i, 32)) % 1;
        s = (8 + 6 * hash(i, 33)) * u;
        x = geo.left + (((hash(i, 34) + dir * ph * 0.7) % 1 + 1) % 1) * w; y = -14 * u + (h + 28 * u) * ph + Math.sin(time * 1.6 + i) * 14 * u;
        ctx.save();
        ctx.translate(x, y); ctx.rotate(time * (0.8 + hash(i, 35)) + i); ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.sin(time * 1.4 + i * 1.3)));
        ctx.globalAlpha = a * 0.95;
        ctx.drawImage(petal, -s, -s, s * 2, s * 2);
        ctx.restore();
      }
    } else {
      // 前の回が ノーミスだった：大きな にじ
      var rb = sp.rainbow, rw = w * 0.82, rh = rw * rb.h / rb.w * 1.15;
      ctx.globalAlpha = a * 0.7;
      ctx.drawImage(rb, geo.left + w * 0.5 - rw / 2 + dir * w * 0.12, h * 0.36 + S.camAlt * geo.ppm * 0.05, rw, rh);
    }
    ctx.globalAlpha = 1;
  }

  NB.SkyShow = {
    init: function (o) {
      ctx = o.ctx; geo = o.geo; tx = o.tx; Art = NB.Art; T = NB.Tune; S = NB.Game.S; Fx = NB.Fx;
      petal = mk(24, 24, function (g) {
        g.fillStyle = '#ffd3e4'; g.beginPath(); g.moveTo(12, 22); g.bezierCurveTo(1, 15, 3, 3, 10, 2.5); g.lineTo(12, 5.5); g.lineTo(14, 2.5); g.bezierCurveTo(21, 3, 23, 15, 12, 22); g.fill();
        g.fillStyle = 'rgba(255,140,185,0.5)'; g.beginPath(); g.moveTo(12, 22); g.bezierCurveTo(8.5, 16, 10, 11, 12, 9); g.bezierCurveTo(14, 11, 15.5, 16, 12, 22); g.fill();
      });
      bubble = mk(48, 48, function (g) {
        var r = g.createRadialGradient(24, 24, 12, 24, 24, 22);
        r.addColorStop(0, 'rgba(255,255,255,0.04)'); r.addColorStop(0.7, 'rgba(200,235,255,0.22)'); r.addColorStop(0.92, 'rgba(255,200,240,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = r; g.beginPath(); g.arc(24, 24, 22, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.4; g.beginPath(); g.arc(24, 24, 20.5, 0, TAU); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(16, 14, 4.6, 2.6, -0.7, 0, TAU); g.fill();
      });
    },
    look: function (dt, t) { time = t; drawLook(); },
    draw: function (dt, t) {
      time = t;
      if (S.stats !== lastStats) { lastStats = S.stats; show = null; pops.length = 0; meteors.length = 0; grow = 0; slotIn = 0; lastDash = null; }      // 新しい回
      drawRings();
      drawCon(dt);
      drawDash(dt);
    },
    // きれいに答えた：キャラクターから光がとんで、星がともる。r = NB.Stars.add の戻り値
    star: function (con, r, x, y) {
      var c = NB.Stars.get(con.id), b = box(), i, p;
      for (i = r.from; i < r.lit; i++) pops[i] = 0;
      p = starXY(c, Math.min(c.pts.length - 1, Math.max(0, r.lit > r.from ? r.lit - 1 : r.lit)), b);
      Fx.fly(x, y - 40 * geo.u, p.x, p.y, r.lit > r.from ? 3 : 1, 'starSmall');
    },
    // つながった星座を、大きく見せる（ほかの見せ場と重なったら、次の正解まで待ってから。game.js の starWait）
    starShow: function (con) {
      var b = box();
      show = { id: con.id, gold: con.miss === 0, t: 0 };
      Fx.burst(b.x, b.y, { n: 18, speed: 360 * geo.u, life: 1, size: 14, spr: con.miss === 0 ? 'star' : 'spark', g: 180 * geo.u, spin: 6, spread: TAU, world: false });
      Fx.ring(b.x, b.y, { r0: 30, r1: 230, life: 0.7, w: 9, color: con.miss === 0 ? '255,236,150' : '220,235,255', squash: 0.8, world: false });
      NB.Hud.banner(tx.starFound(tx.star(con.id)), 'star', { life: 1.7 });
    },
    // 流星ダッシュ：答えた（入れものの星が はずむ）／組が終わった（big＝いっせいに流す。clean＝ノーミスで さいごまで）
    dashHit: function () { dashPop = 1; },
    dashEnd: function (hit, clean, big) {
      var u = geo.u, i, p, n = hit + (clean ? 3 : 0);
      if (!big) return;
      for (i = 0; i < n; i++) {
        p = slotXY(i % 6);
        meteors.push({ x: p.x + (geo.flip ? -1 : 1) * (i >= hit ? 90 * u : 0), y: p.y - (i >= hit ? 60 : 0) * u, t: -0.055 * i, len: (150 + 40 * (i % 3)) * u, big: clean });
      }
      if (clean) Fx.wave('190,225,255');
      NB.Hud.banner(tx.dashEnd(hit), 'dash', { life: 1.15, color: clean ? '#ffe066' : null });
    },
    stage: stage,
    // 図鑑・結果の知らせに使う小さな絵（紺の夜空に、線でつないだ星座）。gold / 銀 / null＝まだ（影）
    icon: function (id, w, h, gold) {
      var c = NB.Stars.get(id), cv = document.createElement('canvas'), g, i, keep = pops;
      cv.width = w * 2; cv.height = h * 2; cv.className = 'nb-ico nb-con';
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      g = cv.getContext('2d'); g.scale(2, 2);
      var gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#1b2060'); gr.addColorStop(1, '#3a3a94');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (i = 0; i < 16; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.2 + 0.35 * hash(i, 41)).toFixed(2) + ')'; g.fillRect(w * hash(i, 42), h * hash(i, 43), 1.1, 1.1); }
      pops = [];
      paint(g, c, w / 2, h / 2, w * 0.74, h * 0.72, c.pts.length, 0, gold, 1, 1, clamp(Math.min(w, h) / 130, 0.34, 0.8));
      pops = keep;
      return cv;
    },
  };
})();
