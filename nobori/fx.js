/*
 * ほしのぼり — エフェクトの状態（粒・輪・ことば・色の波）。描くのは render.js。
 * 座標は空の Canvas の CSS px。world=true のものは、世界が流れたぶんだけ一緒に下へ流れる。
 * 上限は tune.js（MAX_PARTICLES など）。あふれたら古いものから捨てる。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});

  var parts = [];      // { x, y, vx, vy, g, t, life, size, spr, world, to, x0, y0, spin, rot, a, grow（消えながら ふくらむ＝雲のかけら） }
  var rings = [];      // { x, y, r0, r1, t, life, w, color, world, squash }
  var labels = [];     // { x, y, text, t, life, size, color, big, vy, sub, slot }
  var waves = [];      // { t, life, color }  下から上へ塗り替わる色の波
  var flash = { a: 0, color: '255,255,255' };
  var pool = [];

  function T() { return NB.Tune; }
  function part() { return pool.pop() || {}; }

  var Fx = {
    parts: parts, rings: rings, labels: labels, waves: waves, flash: flash,

    clear: function () {
      while (parts.length) pool.push(parts.pop());
      rings.length = 0; labels.length = 0; waves.length = 0; flash.a = 0;
    },

    // 粒をはじけさせる。o = { n, speed, spread（ラジアン）, dir, life, size, spr, g, world, up }
    burst: function (x, y, o) {
      o = o || {};
      var n = o.n || 8, i, p, a, sp;
      for (i = 0; i < n; i++) {
        if (parts.length >= T().MAX_PARTICLES) pool.push(parts.shift());
        p = part();
        a = (o.dir == null ? -Math.PI / 2 : o.dir) + (Math.random() - 0.5) * (o.spread == null ? Math.PI * 2 : o.spread);
        sp = (o.speed || 200) * (0.45 + Math.random() * 0.75);
        p.x = x + (Math.random() - 0.5) * (o.jitter || 8);
        p.y = y + (Math.random() - 0.5) * (o.jitter || 8);
        p.vx = Math.cos(a) * sp;
        p.vy = Math.sin(a) * sp;
        p.g = o.g == null ? 500 : o.g;
        p.t = 0;
        p.life = (o.life || 0.5) * (0.7 + Math.random() * 0.6);
        p.size = (o.size || 12) * (0.6 + Math.random() * 0.8);
        p.spr = o.spr || 'dot';
        p.world = o.world !== false;
        p.to = null;
        p.rot = Math.random() * 6.28;
        p.spin = o.spin ? (Math.random() - 0.5) * o.spin : 0;
        p.a = o.alpha == null ? 1 : o.alpha;
        p.grow = !!o.grow;
        parts.push(p);
      }
    },

    // 1粒だけ置く（尾・ただよう光）
    dot: function (x, y, o) {
      o = o || {};
      if (parts.length >= T().MAX_PARTICLES) pool.push(parts.shift());
      var p = part();
      p.x = x; p.y = y;
      p.vx = o.vx || 0; p.vy = o.vy || 0;
      p.g = o.g || 0;
      p.t = 0; p.life = o.life || 0.4;
      p.size = o.size || 10;
      p.spr = o.spr || 'dot';
      p.world = o.world !== false;
      p.to = null; p.rot = 0; p.spin = 0;
      p.a = o.alpha == null ? 1 : o.alpha;
      p.grow = false;
      parts.push(p);
    },

    // (x0,y0) から (x1,y1) へ吸いこまれる粒（ギアゲージへ飛ぶ粒）
    fly: function (x0, y0, x1, y1, n, spr) {
      for (var i = 0; i < n; i++) {
        if (parts.length >= T().MAX_PARTICLES) pool.push(parts.shift());
        var p = part();
        p.x0 = x0 + (Math.random() - 0.5) * 30;
        p.y0 = y0 + (Math.random() - 0.5) * 30;
        p.x = p.x0; p.y = p.y0;
        p.to = { x: x1, y: y1, bend: (Math.random() - 0.5) * 120 };
        p.vx = 0; p.vy = 0; p.g = 0;
        p.t = -i * 0.03;
        p.life = 0.32 + Math.random() * 0.12;
        p.size = 13;
        p.spr = spr || 'dotMe';
        p.world = false;
        p.rot = 0; p.spin = 0; p.a = 1; p.grow = false;
        parts.push(p);
      }
    },

    ring: function (x, y, o) {
      o = o || {};
      if (rings.length >= T().MAX_RINGS) rings.shift();
      rings.push({ x: x, y: y, r0: o.r0 || 6, r1: o.r1 || 60, t: 0, life: o.life || 0.35, w: o.w || 5, color: o.color || '255,255,255', world: o.world !== false, squash: o.squash == null ? 1 : o.squash });
    },

    // ことば。o.slot を付けると、同じ slot の前のことばを消してから出す（2つが重なって読めなくなるのを防ぐ）
    label: function (x, y, text, o) {
      o = o || {};
      if (o.slot) for (var i = labels.length - 1; i >= 0; i--) if (labels[i].slot === o.slot) labels.splice(i, 1);
      if (labels.length >= T().MAX_LABELS) labels.shift();
      labels.push({ x: x, y: y, text: text, t: 0, life: o.life || 0.9, size: o.size || 26, color: o.color || '#ffffff', big: !!o.big, vy: o.vy == null ? -28 : o.vy, sub: o.sub || '', slot: o.slot || '' });
    },

    // delay（秒）：おくれて出す波（ラストジャンプで、つづけて2〜3回）
    wave: function (color, delay) { if (waves.length < 4) waves.push({ t: -(delay || 0), life: 0.55, color: color || '255,255,255' }); },
    flashSky: function (a, color) { flash.a = Math.max(flash.a, a); flash.color = color || '255,255,255'; },

    // dt 秒すすめる。scrollPx = この1フレームで世界（足場の層）が下へ流れた px。
    // real = スローモーションでない時間（色の波と 空の光は、いつもの速さで進める。ゆっくり重ねると、空が1秒ちかく にごって見えた）
    update: function (dt, scrollPx, real) {
      var i, p, u;
      for (i = parts.length - 1; i >= 0; i--) {
        p = parts[i];
        p.t += dt;
        if (p.t >= p.life) { pool.push(p); parts.splice(i, 1); continue; }
        if (p.t < 0) continue;
        if (p.to) {
          u = p.t / p.life;
          u = u * u * (3 - 2 * u);
          p.x = p.x0 + (p.to.x - p.x0) * u + Math.sin(u * Math.PI) * p.to.bend;
          p.y = p.y0 + (p.to.y - p.y0) * u;
          continue;
        }
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt + (p.world ? scrollPx : 0);
        p.rot += p.spin * dt;
      }
      for (i = rings.length - 1; i >= 0; i--) {
        p = rings[i];
        p.t += dt;
        if (p.world) p.y += scrollPx;
        if (p.t >= p.life) rings.splice(i, 1);
      }
      for (i = labels.length - 1; i >= 0; i--) {
        p = labels[i];
        p.t += dt;
        p.y += p.vy * dt;
        if (p.t >= p.life) labels.splice(i, 1);
      }
      for (i = waves.length - 1; i >= 0; i--) {
        waves[i].t += real == null ? dt : real;
        if (waves[i].t >= waves[i].life) waves.splice(i, 1);
      }
      if (flash.a > 0) flash.a = Math.max(0, flash.a - (real == null ? dt : real) * 2.6);
    },
  };

  NB.Fx = Fx;
})();
