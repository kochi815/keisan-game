/*
 * ほしのぼり — 高度ゾーンのしかけ（spec §9-2。ゾーンごとに「色以外のもの」を1つ）。絵と飛び方だけで、高さ・ギアの数字は変えない。
 *   町の空   気球（sky.js）
 *   雲の上   にじの足場：跳びうつる先の足場に、にじがかかる
 *   夕やけ   追い風：わたり鳥がいっしょに飛ぶ。続けて正解するほど群れが大きくなる（ミスで ちる）
 *   星空     星座の道：跳んだ跡が星になって、線でつながる
 *   オーロラ 光の帯：ギアが高いほど大きくゆれ、正解のたびに明るくなる
 *   月       ふわふわジャンプ：低重力（game.js の launch）。大きな月が のぼってきて、下に地球が見える
 * render.js の frame() から、空（sky.js）のすぐあと・足場とキャラクターより奥に描く。量は tune.js の上限で落とせる。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var R, geo, Art, T, S;
  var bows = [];                 // にじ { alt, x }
  var trail = [];                // 星座の点 { alt, x }
  var birds = [];                // わたり鳥 { x, y, ph }（画面上の位置。群れの形へ寄っていく）
  var kick = 0;                  // 正解の直後の明るさ（オーロラ・鳥のはばたき）
  var lastStats = null;

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function zoneIndex(id) { var z = S.zones.list, i; for (i = 0; i < z.length; i++) if (z[i].id === id) return i; return -1; }
  // そのゾーンの濃さ（0〜1）。境目の手前からふわっと入り、次のゾーンに入ると消える
  function fade(id) {
    var z = S.zones.list, i = zoneIndex(id), B = S.zones.blend, a;
    if (i < 0) return 0;
    a = clamp((S.camAlt - (z[i].from - B)) / B, 0, 1);
    if (i + 1 < z.length) a *= 1 - clamp((S.camAlt - z[i + 1].from) / B, 0, 1);
    return a;
  }
  function screenY(alt) { return geo.foot - (alt - S.camAlt) * geo.ppm; }

  function drawBows(ctx, a) {
    var u = geo.u, rb = Art.spr.rainbow, w = rb.w * u * 0.62, h = rb.h * u * 0.62, i, y;
    for (i = bows.length - 1; i >= 0; i--) {
      y = screenY(bows[i].alt);
      if (y - h > geo.h + 20 * u) { bows.splice(i, 1); continue; }
      ctx.globalAlpha = 0.85 * a;
      ctx.drawImage(rb, bows[i].x - w / 2, y - h * 0.62, w, h);
    }
    ctx.globalAlpha = 1;
  }

  function drawBirds(ctx, a, dt, time) {
    var u = geo.u, dir = geo.flip ? 1 : -1, want = S.scene === 'play' ? Math.min(T.SUNSET_BIRDS, 1 + Math.floor(S.combo / 2)) : Math.min(birds.length, 3), i, b;
    var lx = geo.cx + dir * 150 * u, ly = geo.foot - S.ch.y * geo.h - 150 * u;
    while (birds.length < want) birds.push({ x: geo.cx + dir * (geo.vis * 0.9 + Math.random() * 80 * u), y: ly + (Math.random() - 0.5) * 200 * u, ph: Math.random() * 6 });
    for (i = birds.length - 1; i >= 0; i--) {
      b = birds[i];
      var row = Math.floor((i + 1) / 2), side = i % 2 ? 1 : -1;
      // 群れの形（V の字。先頭はキャラクターの少し後ろ）。数が減ったら、後ろへ流れて消える
      var tx = i < want ? lx + dir * row * 40 * u : b.x + dir * 900 * u, ty = i < want ? ly + side * row * 27 * u + Math.sin(time * 1.4 + b.ph) * 8 * u : b.y;
      b.x += (tx - b.x) * (1 - Math.exp(-dt * (i < want ? 2.6 : 0.9)));
      b.y += (ty - b.y) * (1 - Math.exp(-dt * 2.6));
      if (i >= want && Math.abs(b.x - geo.cx) > geo.vis) { birds.splice(i, 1); continue; }
      var flap = Math.sin(time * (7 + 6 * kick) + b.ph) > 0, spr = flap ? Art.spr.birdA : Art.spr.birdB, s = (1 - row * 0.06) * u;
      ctx.globalAlpha = a;
      ctx.drawImage(spr, b.x - spr.w * s / 2, b.y - spr.h * s / 2, spr.w * s, spr.h * s);
    }
    // 追い風の線（横に流れる）
    ctx.save();
    ctx.rotate(Math.PI / 2);
    for (i = 0; i < 5; i++) {
      var ph = (time * (0.5 + 0.13 * i) + i * 0.37) % 1, len = (120 + 40 * i) * u;
      var wx = dir < 0 ? geo.left + geo.vis * (1.1 - 1.3 * ph) : geo.left + geo.vis * (-0.1 + 1.3 * ph), wy = geo.h * (0.16 + 0.15 * i);
      ctx.globalAlpha = 0.3 * a * Math.sin(ph * Math.PI);
      ctx.drawImage(Art.spr.windLine, wy, -wx - len / 2, 4 * u, len);     // 回してあるので (x, y) → (y, −x)
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawTrail(ctx, a, time) {
    var u = geo.u, i, p, q, n = trail.length;
    if (!n) return;
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.6 * u;
    ctx.strokeStyle = 'rgba(220,230,255,' + (0.7 * a).toFixed(3) + ')';
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      p = trail[i];
      if (i === 0) ctx.moveTo(p.x, screenY(p.alt)); else ctx.lineTo(p.x, screenY(p.alt));
    }
    // さいごの点から、いまのキャラクターまで（のびていく線）
    if (S.scene === 'play') ctx.lineTo(geo.cx + S.ch.x * u, geo.foot - S.ch.y * geo.h - 30 * u);
    ctx.stroke();
    for (i = 0; i < n; i++) {
      q = trail[i];
      var s = (15 + 4 * Math.sin(time * 3 + i * 1.7)) * u, y = screenY(q.alt);
      if (y > geo.h + 30 * u) continue;
      ctx.globalAlpha = a;
      ctx.drawImage(Art.spr.starSmall, q.x - s / 2, y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    while (trail.length && screenY(trail[0].alt) > geo.h * 1.6) trail.shift();
  }

  function drawAurora(ctx, a, time) {
    var u = geo.u, n = T.AURORA_STRIPS, bands = T.AURORA_BANDS, g = S.scene === 'play' ? S.gear : 2, b, i;
    var bp = NB.Sfx.beatPhase(), beat = bp == null ? 0.5 : (1 - bp) * (1 - bp), sw = geo.vis / n;
    var amp = (10 + 8 * g + 26 * kick) * u;
    for (b = 0; b < bands; b++) {
      var spr = b % 2 ? Art.spr.auroraB : Art.spr.auroraA, base = geo.h * (0.06 + 0.17 * b);
      ctx.globalAlpha = a * clamp(0.3 + 0.09 * g + 0.25 * kick + 0.08 * beat, 0, 0.95);
      for (i = 0; i < n; i++) {
        var y = base + Math.sin(time * (0.6 + 0.2 * b) + i * 0.42 + b * 2.1) * amp + Math.sin(time * 1.7 + i * 0.19) * amp * 0.4;
        var hh = (170 + 60 * Math.sin(time * 0.9 + i * 0.6 + b)) * u * (0.8 + 0.08 * g);
        ctx.drawImage(spr, 0, 0, spr.width, spr.height, geo.left + i * sw, y, sw + 1, hh);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMoon(ctx, a, time) {
    var u = geo.u, z = S.zones.list, from = z[z.length - 1].from, up = clamp((S.camAlt - from) / Math.max(40, S.zones.ref * 0.25), 0, 1);
    var m = Art.spr.moonBig, ms = m.w * u * 1.25, e = Art.spr.earth, es = 150 * u;
    var mx = geo.flip ? geo.left + geo.vis * 0.72 : geo.left + geo.vis * 0.3, my = geo.h * (0.02 + 0.2 * up) + Math.sin(time * 0.6) * 4 * u;
    ctx.globalAlpha = 0.5 * a;
    ctx.drawImage(Art.spr.glowWarm, mx - ms * 0.8, my - ms * 0.8, ms * 1.6, ms * 1.6);
    ctx.globalAlpha = a;
    ctx.drawImage(m, mx - ms / 2, my - ms / 2, ms, ms);
    ctx.globalAlpha = a * 0.95;
    ctx.drawImage(e, (geo.flip ? geo.left + geo.vis * 0.8 : geo.left + geo.vis * 0.16) - es / 2, geo.h * (0.84 + 0.06 * up) - es / 2, es, es);
    ctx.globalAlpha = 1;
  }

  NB.ZoneFx = {
    init: function () { R = NB.Render; geo = R.geo; Art = NB.Art; T = NB.Tune; S = NB.Game.S; },

    draw: function (dt, time) {
      if (!S.zones || !geo.w) return;
      if (S.stats !== lastStats) { lastStats = S.stats; bows.length = 0; trail.length = 0; birds.length = 0; kick = 0; }   // 新しい回
      var ctx = R.ctx(), a;
      kick = Math.max(0, kick - dt * 1.8);
      if (S.camAlt < S.zones.list[1].from - S.zones.blend) return;          // 町の空（気球は sky.js）
      if ((a = fade('aurora')) > 0.01) drawAurora(ctx, a, time);
      if ((a = fade('moon')) > 0.01) drawMoon(ctx, a, time);
      if ((a = fade('cloud')) > 0.01 || bows.length) drawBows(ctx, Math.max(a, 0.01));
      if ((a = fade('stars')) > 0.01 || trail.length) drawTrail(ctx, Math.max(a, 0.01), time);
      if ((a = fade('sunset')) > 0.01 || birds.length) drawBirds(ctx, Math.max(a, 0.01), dt, time);
    },

    // 正解の瞬間（render.js の correct から）。x・y＝ふみきった所（画面上）
    correct: function (o, x, y) {
      if (!S.zones || S.scene !== 'play') return;
      var id = S.zones.list[S.zoneIdx].id, u = geo.u;
      kick = 1;
      if (id === 'cloud' && !o.item.light) {
        // 跳びうつる先の足場（S.alt はもう次の高さ）に、にじがかかる
        bows.push({ alt: S.alt, x: geo.cx + S.ch.xT * u });
        if (bows.length > T.CLOUD_BOWS) bows.shift();
      } else if (id === 'stars') {
        trail.push({ alt: S.camAlt + (geo.foot - y) / geo.ppm, x: x });
        if (trail.length > T.STARS_LINE) trail.shift();
      }
    },
    // ミス：わたり鳥が ちる（S.combo が 0 になるので、次のフレームで後ろへ流れていく）
    _state: function () { return { bows: bows.length, trail: trail.length, birds: birds.length }; },
  };
})();
