/*
 * ズバッと！ほしがえし — 演出の部品（粒・飛ぶ星・斬撃・文字・ゆれ・ヒットストップ）
 * 座標は戦場の論理 px。時計は2つ：
 *   実時間 … 斬撃・文字・ゆれ・フラッシュ（ヒットストップ中も動く）
 *   戦場の時間 … 粒・飛ぶ星・モクモク（ヒットストップで止まり、スローでゆっくりになる）
 * 描くのは render.js。ここは状態を進めるだけ。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var Tune = ZB.Tune;
  var Fx = (ZB.Fx = {});

  var parts = (Fx.parts = []);   // 粒（プール。先頭 Fx.pn 個が生きている）
  Fx.pn = 0;
  var stars = (Fx.stars = []);   // 空へ飛ぶ星
  var slashes = (Fx.slashes = []);
  var texts = (Fx.texts = []);
  Fx.banner = null;
  Fx.shakeX = 0; Fx.shakeY = 0;
  Fx.flashA = 0;                 // 白フラッシュ（1〜2フレーム）
  Fx.linesA = 0;                 // 集中線
  Fx.onStarLand = null;          // 星が空に着いたとき fn(star)
  Fx.low = false;                // 「かるい絵」：粒と飛ぶ星を tune.lowK 倍にへらす（render.js が解像度の自動調整を見て決める）

  var shakeAmp = 0, shakeT = 0;
  var stopUntil = 0, slowUntil = 0, slowK = 1;

  function rnd(a, b) { return a + Math.random() * (b - a); }

  Fx.reset = function () {
    Fx.pn = 0; stars.length = 0; slashes.length = 0; texts.length = 0;
    Fx.banner = null; shakeAmp = 0; Fx.shakeX = Fx.shakeY = 0; Fx.flashA = 0; Fx.linesA = 0;
    stopUntil = slowUntil = 0; slowK = 1;
  };

  // ------------------------------------------------------------ 時間
  Fx.hitstop = function (ms, now) { stopUntil = Math.max(stopUntil, now + ms); };
  Fx.slow = function (k, ms, now) { slowK = k; slowUntil = now + ms; };
  // 戦場の時間の進み方（0 = 止まっている）
  Fx.timeScale = function (now) {
    if (now < stopUntil) return 0;
    if (now < slowUntil) return slowK;
    return 1;
  };
  Fx.shake = function (px) { if (px > shakeAmp) shakeAmp = px; shakeT = 0; };
  Fx.flash = function (a) { Fx.flashA = Math.max(Fx.flashA, a); };
  Fx.lines = function (a) { Fx.linesA = Math.max(Fx.linesA, a); };

  // ------------------------------------------------------------ 粒
  // spr = ZB.Art のスプライト。s0→s1 = 大きさ（倍率）、a0→a1 = 不透明度、g = 重力
  function spawn(spr, x, y, vx, vy, life, s0, s1, a0, a1, g, rot, vr, drag) {
    if (Fx.pn >= Tune.particleMax * (Fx.low ? Tune.lowK : 1)) return null;
    var p = parts[Fx.pn] || (parts[Fx.pn] = {});
    Fx.pn++;
    p.spr = spr; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.t = 0;
    p.s0 = s0; p.s1 = s1; p.a0 = a0; p.a1 = a1; p.g = g || 0; p.rot = rot || 0; p.vr = vr || 0; p.drag = drag || 0;
    return p;
  }
  Fx.spawn = spawn;

  // モクモクが「ぽんっ」と星を吐き出す：輪＋白い小雲
  Fx.pop = function (x, y, u, cloud) {
    var A = ZB.Art;
    spawn(A.popRing, x, y, 0, 0, 0.24, 0.3 * u, 1.35 * u, 1, 0, 0);
    spawn(A.spark, x, y, rnd(-60, 60) * u, rnd(-150, -60) * u, 0.4, 0.9 * u, 0.2 * u, 1, 0.3, 0);
    if (cloud) spawn(A.cloudlet, x, y, rnd(-26, 6) * u, rnd(-34, -14) * u, rnd(1.3, 2.0), 0.5 * u, 0.9 * u, 1, 0, -6 * u, 0, 0, 0.6);
    else spawn(A.puff, x, y, rnd(-30, 30) * u, rnd(-40, -10) * u, 0.5, 0.5 * u, 1.1 * u, 0.9, 0, 0);
  };
  // 土けむりの輪
  Fx.dust = function (x, y, u, n, power) {
    var A = ZB.Art, i, a, sp;
    for (i = 0; i < n; i++) {
      a = Math.PI * (1 + Math.random());           // 上半分へ
      sp = rnd(60, 190) * u * (power || 1);
      spawn(A.dust, x + Math.cos(a) * 8 * u, y, Math.cos(a) * sp, Math.sin(a) * sp * 0.45, rnd(0.4, 0.75), 0.5 * u, 1.5 * u, 0.85, 0, 60 * u, 0, 0, 2.2);
    }
  };
  // 火花（きらめき）
  Fx.sparks = function (x, y, u, n, power, spr) {
    var A = ZB.Art, i, a, sp;
    for (i = 0; i < n; i++) {
      a = Math.random() * Math.PI * 2;
      sp = rnd(120, 420) * u * (power || 1);
      spawn(spr || A.spark, x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.25, 0.55), rnd(0.5, 1.1) * u, 0.1 * u, 1, 0.2, 200 * u, 0, 0, 2.5);
    }
  };
  // よろい・たての破片。k = 大きさの倍率（武将のよろいは大きく）
  Fx.shards = function (x, y, u, n, k) {
    var A = ZB.Art, i, a, sp;
    k = k || 1;
    for (i = 0; i < n; i++) {
      a = -Math.PI * rnd(0.1, 0.9);
      sp = rnd(200, 520) * u * (0.8 + 0.2 * k);
      spawn(A.shards[i % 3], x + rnd(-14, 14) * u, y + rnd(-14, 14) * u, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.6, 1.0), rnd(1.0, 2.0) * u * k, 0.8 * u * k, 1, 0.7, 1500 * u, rnd(0, 6), rnd(-14, 14));
    }
  };

  // ------------------------------------------------------------ 空へ飛ぶ星
  // (x, y) から空の (tx, ty) へ。飛んでいる間は大きく光り、着く手前で空の星の大きさまで縮む。
  // 尾は「少し前の位置」を同じ曲線から求めて描く（render.js）
  Fx.starFly = function (x, y, tx, ty, size, delay, big) {
    if (stars.length >= Tune.starFlyMax * (Fx.low ? Tune.lowK : 1)) { if (Fx.onStarLand) Fx.onStarLand({ x: tx, y: ty, size: size, big: big, late: true }); return; }
    var dx = tx - x;
    stars.push({
      x0: x, y0: y, x1: tx, y1: ty, x: x, y: y, px: x, py: y, size: size, big: !!big, k: 0,
      cx: x + dx * 0.25 + rnd(-40, 40), cy: Math.min(y, ty) - rnd(30, 110),
      t: -(delay || 0), dur: rnd(0.34, 0.56) * (big ? 1.7 : 1), rot: rnd(0, 6),
    });
  };
  function starAt(s, k, out) {
    var e = k * k * (3 - 2 * k), w = 1 - e;      // ふわっと出て、すっと着く
    out.x = w * w * s.x0 + 2 * w * e * s.cx + e * e * s.x1;
    out.y = w * w * s.y0 + 2 * w * e * s.cy + e * e * s.y1;
  }
  var tmp = { x: 0, y: 0 };

  // ------------------------------------------------------------ 斬撃など（実時間で進む）
  // o = { k:'sweep'|'thrust'|'crack'|'ring'|'meteor'|'bigstar'|'none'（絵なし。onStart だけ使う）, d: 長さ秒, delay, a: 濃さ, …形ごとの値 }
  Fx.slash = function (o) {
    o.t = -(o.delay || 0);
    slashes.push(o);
    return o;
  };

  // ------------------------------------------------------------ 文字
  // kind: 'stamp'（ランク。叩きつける）/ 'num'（+18。浮き上がる）/ 'roll'（回る数字。o.from → o.to。絵は使わない）。o.plate = 下に敷く絵（筆のひとはけ）
  Fx.text = function (kind, spr, x, y, o) {
    if (texts.length >= Tune.textMax) texts.shift();
    var t = { kind: kind, spr: spr, x: x, y: y, t: 0, d: (o && o.d) || (kind === 'stamp' ? 0.85 : 0.8), sub: (o && o.sub) || null,
      rot: (o && o.rot) || 0, k: (o && o.k) || 1, burst: !!(o && o.burst), plate: (o && o.plate) || null, keep: !!(o && o.keep), from: (o && o.from) || 0, to: (o && o.to) || 0 };
    if (kind === 'stamp') for (var i = texts.length - 1; i >= 0; i--) if (texts[i].kind === 'stamp') texts.splice(i, 1);   // スタンプは同時に1つ（重なると読めない）
    texts.push(t);
    return t;
  };
  // 新しい相手が出る瞬間は、ほかを消す：前の一撃の字・光を すぐ しまう（飛んでいる星と、なかまの知らせは そのまま）
  Fx.hush = function () {
    var i, o;
    for (i = 0; i < texts.length; i++) if (!texts[i].keep) texts[i].d = Math.min(texts[i].d, texts[i].t + 0.1);      // keep ＝ 極（めったに出ない）：つぎの相手が出ても 消さない
    for (i = slashes.length - 1; i >= 0; i--) {
      o = slashes[i];
      if (o.k === 'none' && o.soft) { slashes.splice(i, 1); continue; }
      if (o.keep || o.k === 'none' || o.k === 'waza' || o.k === 'join' || o.k === 'icon' || o.k === 'bigstar' || o.onEnd) continue;
      if (o.t < 0) slashes.splice(i, 1); else o.d = Math.min(o.d, o.t + 0.09);
    }
    Fx.banner = null; Fx.linesA = 0;
  };
  Fx.setBanner = function (main, sub, d) { Fx.banner = { main: main, sub: sub || null, t: 0, d: d || 1.5 }; };

  // ------------------------------------------------------------ 進める
  Fx.update = function (dt, simDt, u) {
    var i, p, s, k, e, w;
    // 粒（戦場の時間）
    for (i = Fx.pn - 1; i >= 0; i--) {
      p = parts[i];
      p.t += simDt;
      if (p.t >= p.life) { Fx.pn--; parts[i] = parts[Fx.pn]; parts[Fx.pn] = p; continue; }
      if (p.drag) { k = Math.max(0, 1 - p.drag * simDt); p.vx *= k; p.vy *= k; }
      p.vy += p.g * simDt;
      p.x += p.vx * simDt; p.y += p.vy * simDt; p.rot += p.vr * simDt;
    }
    // 星
    for (i = stars.length - 1; i >= 0; i--) {
      s = stars[i];
      s.t += simDt;
      if (s.t < 0) continue;
      k = s.t / s.dur;
      if (k >= 1) {
        stars[i] = stars[stars.length - 1]; stars.pop();
        if (Fx.onStarLand) Fx.onStarLand(s);
        continue;
      }
      s.k = k;
      starAt(s, k, tmp); s.x = tmp.x; s.y = tmp.y;
      starAt(s, Math.max(0, k - 0.16), tmp); s.px = tmp.x; s.py = tmp.y;     // 尾のはし
      s.rot += simDt * 7;
    }
    // 斬撃・文字・のぼり（実時間）
    for (i = slashes.length - 1; i >= 0; i--) {
      s = slashes[i];
      w = s.t;
      s.t += dt;
      if (w < 0 && s.t >= 0 && s.onStart) s.onStart(s);
      if (s.t >= s.d) { if (s.onEnd) s.onEnd(s); slashes.splice(i, 1); }
    }
    for (i = texts.length - 1; i >= 0; i--) {
      texts[i].t += dt;
      if (texts[i].t >= texts[i].d) texts.splice(i, 1);
    }
    if (Fx.banner) { Fx.banner.t += dt; if (Fx.banner.t >= Fx.banner.d) Fx.banner = null; }
    // ゆれ（すばやく減る）
    if (shakeAmp > 0.2) {
      shakeT += dt;
      Fx.shakeX = Math.sin(shakeT * 78) * shakeAmp * u;
      Fx.shakeY = Math.cos(shakeT * 61) * shakeAmp * 0.6 * u;
      shakeAmp *= Math.pow(0.0006, dt);            // 0.3 秒でほぼ止まる
    } else { shakeAmp = 0; Fx.shakeX = Fx.shakeY = 0; }
    if (Fx.linesA > 0) Fx.linesA = Math.max(0, Fx.linesA - dt * 2.6);
  };

  // フラッシュは描いたら消す（render.js が呼ぶ）
  Fx.eatFlash = function () { var a = Fx.flashA; Fx.flashA = a > 0.08 ? a * 0.35 : 0; return a; };
})();
