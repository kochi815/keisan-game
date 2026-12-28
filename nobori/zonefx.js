/*
 * ほしのぼり — 空のしかけ（正解に反応して変わるもの）。絵だけで、高さ・いきおいの数字は変えない。どの空で出るかは LOOK（ways.js）が決める。
 *   にじの足場（fx 'bow'）     ：跳びうつる先の足場に、にじがかかる
 *   星座の道（con のある夜空） ：跳んだ跡が星になって、線でつながる
 *   光の帯（fx 'aurora'）      ：いきおいが あるほど大きくゆれ、正解のたびに明るくなる
 * render.js の frame() から、back（空のすぐあと。オーロラ＝雲より奥）と draw（雲のあと。にじ・星座の道）で呼ばれる。量は tune.js の上限で落とせる。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var R, geo, Art, T, S, Sky;
  var bows = [];                 // にじ { px, x }
  var trail = [];                // 星座の点 { px, x }（px ＝ はしごの高さ）
  var kick = 0;                  // 正解の直後の明るさ（オーロラ）
  var lastStats = null;

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function screenY(px) { return geo.foot - (px - S.camPx) * geo.u; }

  function drawBows(ctx, a) {
    var u = geo.u, rb = Art.spr.rainbow, w = rb.w * u * 0.7, h = rb.h * u * 0.7, i, y;
    for (i = bows.length - 1; i >= 0; i--) {
      y = screenY(bows[i].px);
      if (y - h > geo.h + 20 * u) { bows.splice(i, 1); continue; }
      ctx.globalAlpha = 0.85 * a;
      ctx.drawImage(rb, bows[i].x - w / 2, y - h * 0.62, w, h);
    }
    ctx.globalAlpha = 1;
  }

  function drawTrail(ctx, a, time) {
    var u = geo.u, i, p, q, n = trail.length;
    if (!n) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6 * u;
    ctx.strokeStyle = 'rgba(220,230,255,' + (0.7 * a).toFixed(3) + ')';
    ctx.beginPath();
    for (i = 0; i < n; i++) { p = trail[i]; if (i === 0) ctx.moveTo(p.x, screenY(p.px)); else ctx.lineTo(p.x, screenY(p.px)); }
    if (S.scene === 'play') ctx.lineTo(geo.cx + S.ch.x * u, geo.foot - S.ch.y * geo.h - 30 * u);
    ctx.stroke();
    for (i = 0; i < n; i++) {
      q = trail[i];
      var s = (17 + 4 * Math.sin(time * 3 + i * 1.7)) * u, y = screenY(q.px);
      if (y > geo.h + 30 * u) continue;
      ctx.globalAlpha = a * 0.55; ctx.drawImage(Art.spr.glow, q.x - s, y - s, s * 2, s * 2);
      ctx.globalAlpha = a; ctx.drawImage(Art.spr.starSmall, q.x - s / 2, y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    while (trail.length && screenY(trail[0].px) > geo.h * 1.8) trail.shift();
  }

  // オーロラ：光のカーテン。よこにつながる絵を n 枚に切り、となりと高さをつないで（ななめにずらして）波うたせる。
  // 広い面を、ななめにずらしながら直接ぬると重いので、小さな紙（512×160）に先に描いて、それを1回だけ引きのばして写す
  var AW = 512, AH = 160, aur = null, aurG = null;
  function drawAurora(ctx, a, time) {
    var u = geo.u, n = clamp(T.AURORA_SEG | 0, 4, 32), bands = T.AURORA_BANDS, g = S.scene === 'play' ? S.gear : 2, b, i;
    if (!aur) { aur = document.createElement('canvas'); aur.width = AW; aur.height = AH; aurG = aur.getContext('2d'); }
    var bp = NB.Sfx.beatPhase(), beat = bp == null ? 0.5 : (1 - bp) * (1 - bp);
    var amp = (26 + 9 * g + 30 * kick) * u, h = geo.h, RH = h * 0.82, ky = AH / RH;
    aurG.setTransform(1, 0, 0, 1, 0, 0);
    aurG.clearRect(0, 0, AW, AH);
    for (b = 0; b < bands; b++) {
      var spr = b % 2 ? Art.spr.auroraB : Art.spr.auroraA, half = spr.width / 2, srcW = half / n;
      var base = h * (0.03 + 0.19 * b), hh = h * (0.37 + 0.03 * b) * (0.9 + 0.04 * g) * ky;
      var scroll = ((time * (9 + 6 * b) + b * 170) % half + half) % half;
      var w1 = time * (0.5 + 0.17 * b) + b * 2.1, w2 = time * 1.3 + b;
      aurG.globalAlpha = clamp(0.62 + 0.07 * g + 0.2 * kick + 0.07 * beat, 0, 1);
      var y0 = (base + Math.sin(w1) * amp + Math.sin(w2) * amp * 0.4) * ky, y1, x0 = 0, x1;
      for (i = 0; i < n; i++) {
        y1 = (base + Math.sin(w1 + (i + 1) * 5.2 / n) * amp + Math.sin(w2 + (i + 1) * 12.4 / n) * amp * 0.4) * ky;
        x1 = Math.round((i + 1) * AW / n);                 // つなぎ目は、点のさかいめにそろえる（すきまも重なりも出ない）
        aurG.setTransform(1, (y1 - y0) / (x1 - x0), 0, 1, x0, y0);
        aurG.drawImage(spr, scroll + i * srcW, 0, srcW, spr.height, 0, 0, x1 - x0, hh);
        y0 = y1; x0 = x1;
      }
    }
    ctx.globalAlpha = a;
    ctx.drawImage(aur, geo.left, 0, geo.vis, RH);
    ctx.globalAlpha = 1;
  }

  NB.ZoneFx = {
    init: function () { R = NB.Render; geo = R.geo; Art = NB.Art; T = NB.Tune; S = NB.Game.S; Sky = NB.Sky; },
    back: function (dt, time) {
      if (!S.zones || !geo.w) return;
      if (S.stats !== lastStats) { lastStats = S.stats; bows.length = 0; trail.length = 0; kick = 0; }   // 新しい回
      kick = Math.max(0, kick - dt * 1.8);
      var a = Sky.weight('fx', 'aurora');
      if (a > 0.01) drawAurora(R.ctx(), a, time);
    },
    draw: function (dt, time) {
      if (!S.zones || !geo.w) return;
      if (bows.length) drawBows(R.ctx(), 1);
      if (trail.length) drawTrail(R.ctx(), 1, time);
    },
    // 正解の瞬間（render.js の correct から）。x・y＝ふみきった所（画面上）
    correct: function (o, x, y) {
      if (!S.zones || S.scene !== 'play') return;
      var l = Sky.look(), u = geo.u;
      kick = 1;
      if (l.fx === 'bow') { bows.push({ px: S.step * T.STEP_PX, x: geo.cx + S.ch.xT * u * (geo.flip ? -1 : 1) }); if (bows.length > T.CLOUD_BOWS) bows.shift(); }
      else if (l.con) { trail.push({ px: S.camPx + (geo.foot - y) / u, x: x }); if (trail.length > T.STARS_LINE) trail.shift(); }
    },
  };
})();
