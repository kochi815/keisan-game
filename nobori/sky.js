/*
 * ほしのぼり — 空と遠くの層を描く（空の色・星・雲のパララックス・町・ながれ星モードの空・空のつぶ・風の線）。
 * render.js の frame() から呼ばれる。空の色が変わる境目は、その子の基準高度から決めたゾーン（NB.Game.S.zones。meta.js）。
 * 光の量（流れ星の数・もやの濃さ）は tune.js の上限で落とせる。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var ctx, geo, Art, T, S;
  var time = 0;
  var windLines = [];
  var feverA = 0;                // ギア5「ながれ星モード」の濃さ（0〜1。ふわっと入って、ふわっと出る）

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function hash(a, b, c) {       // 0〜1 の決まった乱数（雲の並びを毎回同じにする）
    var x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return x - Math.floor(x);
  }
  // ゾーンの境目は、その子の基準高度から決めたもの（S.zones。meta.js）
  function zlist() { return S.zones.list; }
  function zoneAt(alt) {
    var z = zlist(), i, k = 0;
    for (i = 0; i < z.length; i++) if (alt >= z[i].from) k = i;
    return k;
  }

  function drawSky() {
    var w = geo.w, h = geo.h, alt = S.camAlt, zi = zoneAt(alt), z = zlist(), B = S.zones.blend, a;
    ctx.globalAlpha = 1;
    ctx.drawImage(Art.sky[z[zi].id], 0, 0, 4, 256, 0, 0, w, h);
    // 境目の手前から、次のゾーンの色がまざりはじめる
    if (zi + 1 < z.length && alt > z[zi + 1].from - B) {
      a = clamp((alt - (z[zi + 1].from - B)) / B, 0, 1) * 0.6;
      ctx.globalAlpha = a;
      ctx.drawImage(Art.sky[z[zi + 1].id], 0, 0, 4, 256, 0, 0, w, h);
    }
    if (zi > 0 && alt < z[zi].from + B * 0.6) {
      a = (1 - clamp((alt - z[zi].from) / (B * 0.6), 0, 1)) * 0.4;
      ctx.globalAlpha = a;
      ctx.drawImage(Art.sky[z[zi - 1].id], 0, 0, 4, 256, 0, 0, w, h);
    }
    ctx.globalAlpha = 1;
  }

  // 星（星空より上）。遠いので、ほとんど流れない
  function drawStars() {
    var alt = S.camAlt, from = zlist()[3].from, lead = S.zones.blend * 3, a = clamp((alt - (from - lead)) / lead, 0, 1), i, n = 46, w = geo.w, h = geo.h, x, y, s, tw;
    if (a <= 0) return;
    var scroll = alt * geo.ppm * 0.04;
    for (i = 0; i < n; i++) {
      x = hash(i, 3, 1) * w;
      y = (hash(i, 7, 2) * (h + 60) + scroll) % (h + 60) - 30;
      s = (2 + hash(i, 5, 3) * 5) * geo.u;
      tw = 0.55 + 0.45 * Math.sin(time * (1.2 + hash(i, 1, 9) * 2.4) + i);
      ctx.globalAlpha = a * tw * (0.5 + hash(i, 2, 2) * 0.5);
      ctx.drawImage(i % 9 === 0 ? Art.spr.spark : Art.spr.dot, x - s, y - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  }

  // 雲の層。f = 流れる割合、cell = 1ますの高さ(px)、sc = 大きさ、al = 濃さ、wind = 横に流れる速さ
  function drawCloudLayer(layer, f, cell, sc, al, wind, extra) {
    var w = geo.w, h = geo.h, u = geo.u, dir = geo.flip ? 1 : -1;
    var scroll = S.camAlt * geo.ppm * f + S.drift * extra;
    var k0 = Math.floor((scroll - 140 * u) / cell), k1 = Math.floor((scroll + h + 140 * u) / cell), k, i, n;
    for (k = k0; k <= k1; k++) {
      if (k < 0) continue;
      // 遠くの層は少ししか流れないので、雲の色合い・種類は「いまいるゾーン」で決める（上のゾーンの雲が先に見えてしまうため）
      var zid = zlist()[zoneAt(S.camAlt)].id, set = Art.spr.cloud[Art.cloudSet(zid)];
      n = zid === 'cloud' ? 3 : zid === 'stars' || zid === 'aurora' || zid === 'moon' ? 1 : 2;
      for (i = 0; i < n; i++) {
        var r = hash(k, i, layer), r2 = hash(k, i + 9, layer), r3 = hash(k + 3, i, layer + 5);
        var spr = set[(r3 * 3) | 0], cw = spr.w * sc * u * (0.7 + r2 * 0.7), chh = cw * spr.h / spr.w;
        var span = w + cw * 2;
        // 横の流れ：ふだんは弱い風、星にのってすべっている間は速く流れる（マフラーがなびく向きと同じ）
        var x = ((r * span + dir * S.windX * wind * u * (0.75 + r2 * 0.5)) % span + span) % span - cw;
        var y = h - (k * cell + r2 * cell * 0.8 - scroll);
        ctx.globalAlpha = al * (zid === 'cloud' ? 1 : 0.9);
        ctx.drawImage(spr, x, y - chh / 2, cw, chh);
        // 町の空には気球
        if (zid === 'town' && layer === 2 && i === 0 && r3 > 0.45 && k > 0) {
          var bs = Art.spr[r2 > 0.5 ? 'balloonA' : 'balloonB'], bw = bs.w * u * 0.8;
          ctx.globalAlpha = 0.95;
          ctx.drawImage(bs, (x + span * 0.37) % (w + bw) - bw * 0.5, y - cell * 0.4 + Math.sin(time * 0.8 + k) * 6 * u, bw, bw * bs.h / bs.w);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // 空のつぶ：実際に登った m と 1:1 で流れる小さな光（遠くの雲は少ししか流れないので、これが「どれだけ跳んだか」を見せる）。
  // 速く流れるほど、上へ尾をひく（スピード線になる）
  function drawBits(dt, scrollPx) {
    var u = geo.u, h = geo.h, cell = 44 * u, dir = geo.flip ? 1 : -1, k, r, r2, r3, x, y, sz, spr;
    var scroll = S.camAlt * geo.ppm + S.drift;
    var sp = scrollPx / Math.max(dt, 0.001);
    var streak = clamp((sp - 380 * u) * 0.055, 0, 170 * u);
    var k0 = Math.max(2, Math.floor((scroll - 40 * u) / cell)), k1 = Math.floor((scroll + h + 190 * u) / cell);
    var night = zoneAt(S.camAlt) >= 3, span = geo.vis + 80 * u;
    for (k = k0; k <= k1; k++) {
      r = hash(k, 1, 77); r2 = hash(k, 2, 77); r3 = hash(k, 3, 77);
      x = geo.left + ((r * span + dir * S.windX * u * 1.15) % span + span) % span - 40 * u;
      y = h - (k * cell + r2 * cell * 0.7 - scroll);
      sz = (6 + r3 * 9) * u;
      if (streak > 6 * u) {
        ctx.globalAlpha = clamp(streak / (150 * u), 0.15, 0.6);
        ctx.drawImage(Art.spr.windLine, x - 2.5 * u, y - streak * (0.6 + r3 * 0.8), 5 * u, streak * (0.6 + r3 * 0.8));
      }
      spr = night ? (k % 3 === 0 ? Art.spr.starSmall : Art.spr.spark) : (k % 4 === 0 ? Art.spr.spark : Art.spr.dot);
      if (spr === Art.spr.spark) sz *= 1.5;
      ctx.globalAlpha = (0.5 + 0.4 * r2) * (spr === Art.spr.spark ? 0.6 + 0.4 * Math.sin(time * 5 + k) : 1);
      ctx.drawImage(spr, x - sz, y - sz, sz * 2, sz * 2);
    }
    ctx.globalAlpha = 1;
  }

  // ギア5「ながれ星モード」の空：金色のもやと、ななめに降る流れ星。ギア4までの空とは別の景色にする
  function drawFever(dt) {
    var on = S.gear >= T.GEAR_MAX && (S.scene === 'play' || S.scene === 'pause') ? 1 : 0;
    feverA += (on - feverA) * (1 - Math.exp(-dt * (on ? 5 : 2.5)));
    if (feverA < 0.02) return;
    var u = geo.u, w = geo.w, h = geo.h, i, m = Art.spr.meteor, n = T.FEVER_METEORS;
    var bp = NB.Sfx.beatPhase(), beat = bp == null ? 0.5 : (1 - bp) * (1 - bp);
    // 光を足す（夜の空に金色をふつうに重ねると、にごった色になる）
    // 延長フライト中は、あかね色のふち（frame の最後）にまかせる。光を足す広い面を2枚重ねると重い
    if (!S.over) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = feverA * (0.46 + 0.22 * beat) * T.GLOW_SCALE;
      ctx.drawImage(Art.spr.goldFog, 0, 0, 8, 128, 0, h * 0.5, w, h * 0.5);
      ctx.globalCompositeOperation = 'source-over';
    }
    // ななめ（左下へ 38°）に降る。細い絵を回して描く
    var ang = geo.flip ? -0.66 : 0.66, ca = Math.cos(ang), sa = Math.sin(ang);
    for (i = 0; i < n; i++) {
      var sp = 0.5 + hash(i, 4, 21) * 0.55, ph = (time * sp + hash(i, 9, 21)) % 1;
      var len = (170 + hash(i, 2, 21) * 190) * u, run = (h + len) * 1.25 * ph;
      var x = geo.left + geo.vis * (0.2 + hash(i, 6, 21) * 1.15) - sa * run, y = -len * 0.3 + ca * run;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.globalAlpha = feverA * (0.45 + 0.5 * hash(i, 8, 21)) * Math.sin(ph * Math.PI);
      ctx.drawImage(m, -7 * u, -len, 14 * u, len);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 出発点の町（0m のすぐ下。すぐに流れて見えなくなる）
  function drawTown() {
    var y = geo.foot + 150 * geo.u + S.camAlt * geo.ppm * 0.55;
    if (y > geo.h + 10) return;
    var t = Art.spr.town, w = geo.w, th = w * t.h / t.w;
    ctx.drawImage(t, 0, y, w, th);
    if (y + th < geo.h) { ctx.fillStyle = '#5fbf6a'; ctx.fillRect(0, y + th - 1, w, geo.h - y - th + 2); }
  }

  // 風の線：世界が速く流れるほど長く・多く
  function drawWind(dt, scrollPx) {
    var u = geo.u, sp = scrollPx / Math.max(dt, 0.001), i, l, want = clamp(Math.floor(sp / (240 * u)), 0, 9) + (S.gear >= 3 && S.ch.mode === 'fly' ? S.gear - 2 : 0);
    while (windLines.length < want) windLines.push({ x: geo.left + Math.random() * geo.vis, y: -Math.random() * geo.h * 0.6, v: 0.8 + Math.random() * 0.6, s: 0.5 + Math.random() });
    for (i = windLines.length - 1; i >= 0; i--) {
      l = windLines[i];
      l.y += (sp * 1.15 + 420 * u) * l.v * dt;
      if (l.y > geo.h + 80 * u) { if (windLines.length > want) { windLines.splice(i, 1); continue; } l.y = -80 * u; l.x = geo.left + Math.random() * geo.vis; }
      var len = clamp(sp * 0.09, 26 * u, 190 * u) * l.s;
      ctx.globalAlpha = clamp(0.1 + sp / (4200 * u), 0.1, 0.5);
      ctx.drawImage(Art.spr.windLine, l.x, l.y - len, 4 * u, len);
    }
    ctx.globalAlpha = 1;
  }

  NB.Sky = {
    init: function (o) { ctx = o.ctx; geo = o.geo; Art = NB.Art; T = NB.Tune; S = NB.Game.S; },
    // 奥の層：空 → 星 → 遠い雲 → 町 → ながれ星モードの空 → 近い雲
    far: function (dt, t) {
      var u = geo.u;
      time = t;
      drawSky();
      drawStars();
      drawCloudLayer(1, 0.1, 210 * u, 1.5, 0.5, 0.4, 0.25);
      drawTown();
      drawFever(dt);
      drawCloudLayer(2, 0.32, 250 * u, 1.0, 0.82, 0.75, 0.6);
    },
    // 手前の層：空のつぶ（登った m と 1:1 で流れる）と風の線
    near: function (dt, t, scrollPx) {
      time = t;
      drawBits(dt, scrollPx);
      drawWind(dt, scrollPx);
    },
    fever: function () { return feverA; },
    zoneId: function (alt) { return zlist()[zoneAt(alt)].id; },
  };
})();
