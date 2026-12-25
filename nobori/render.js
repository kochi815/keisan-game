/*
 * ほしのぼり — 空の Canvas を描く（空・雲のパララックス・足場・キャラクター・光の尾・エフェクト・高度ものさし・時計の月）。
 * ロジックは game.js（NB.Game.S を読むだけ）。部品は art.js、エフェクトの状態は fx.js。
 *
 * 座標：Canvas の CSS px。u = 1024×768 での 1px。キャラクターは定位置（式バーのすぐ横）にいて、世界のほうが下へ流れる。
 * 式バーとテンキー（DOM）の上には何も描かない。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var TAU = Math.PI * 2;

  var cv, ctx, fit, Art, Fx, T, S, tx;
  var geo = { w: 0, h: 0, u: 1, vis: 0, flip: false, cx: 0, foot: 0, ppm: 7, hudX: 0, gearX: 0, gearY: 0, left: 0 };
  var color = '#ff6b9a', colorRgb = '255,107,154';
  var charaId = 'usagi';
  var tail = [];                 // マフラー・光の尾（点を鎖でつないだ簡易物理）
  var earA = 0, earV = 0;        // うさぎの耳のゆれ
  var time = 0;
  var hud = { altPop: 0, gearPop: 0, banner: null, queue: [], lastAlt: 0 };
  var windLines = [];
  var trailAcc = 0, trailN = 0;
  var feverA = 0;                // ギア5「ながれ星モード」の濃さ（0〜1。ふわっと入って、ふわっと出る）
  var stepScroll = 0;            // この1フレームで世界が下へ流れた px（はなれた星の足場を流す）
  var overPop = 0;               // 延長フライトの回数がふえた瞬間のポン

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function hash(a, b, c) {       // 0〜1 の決まった乱数（雲の並びを毎回同じにする）
    var x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function zoneAt(alt) {
    var z = T.ZONES, i, k = 0;
    for (i = 0; i < z.length; i++) if (alt >= z[i].from) k = i;
    return k;
  }

  function resize(w, h) {
    geo.w = w;
    geo.h = h;
    geo.u = KG.Platform.size().w ? Math.min(KG.Platform.size().w / 1024, KG.Platform.size().h / 768) : 1;
    // 右（左きき設定なら左）の 3% ぶんは式バーの列の下にもぐっている
    var side = document.getElementById('side');
    var sr = side ? side.getBoundingClientRect() : null, cr = cv.getBoundingClientRect();
    geo.flip = document.getElementById('app').getAttribute('data-side') === 'left';
    geo.left = geo.flip && sr ? Math.max(0, sr.right - cr.left) : 0;
    geo.vis = sr ? (geo.flip ? w - geo.left : Math.max(100, sr.left - cr.left)) : w;
    var u = geo.u;
    geo.cx = geo.flip ? geo.left + 172 * u : geo.vis - 172 * u;
    geo.foot = h * 0.6;
    geo.ppm = T.PX_PER_M * u;
    // 高度とギアは、キャラクターが跳ねる列にかからない所まで寄せる（せまい画面ほど端へ）
    var hx = Math.min(geo.vis * 0.4, geo.vis - 172 * u - 262 * u);
    geo.hudX = geo.flip ? geo.left + geo.vis - hx : geo.left + hx;
    geo.gearX = geo.hudX;
    geo.gearY = 126 * u;
    geo.ox = cr.left;
    geo.oy = cr.top;
  }

  // ------------------------------------------------------------------ 空と遠くの層

  function drawSky() {
    var w = geo.w, h = geo.h, alt = S.camAlt, zi = zoneAt(alt), z = T.ZONES, B = T.ZONE_BLEND_M, a;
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
    var alt = S.camAlt, from = T.ZONES[3].from, a = clamp((alt - (from - 500)) / 500, 0, 1), i, n = 46, w = geo.w, h = geo.h, x, y, s, tw;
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
      var zid = T.ZONES[zoneAt(S.camAlt)].id, set = Art.spr.cloud[Art.cloudSet(zid)];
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
    var u = geo.u, w = geo.w, h = geo.h, i, m = Art.spr.meteor, n = 8;
    var bp = NB.Sfx.beatPhase(), beat = bp == null ? 0.5 : (1 - bp) * (1 - bp);
    // 光を足す（夜の空に金色をふつうに重ねると、にごった色になる）
    // 延長フライト中は、あかね色のふち（frame の最後）にまかせる。光を足す広い面を2枚重ねると重い
    if (!S.over) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = feverA * (0.46 + 0.22 * beat);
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

  // ------------------------------------------------------------------ 足場

  function platSprite(type, alt) {
    if (type === 'spring') return Art.spr.platSpring;
    var set = Art.cloudSet(T.ZONES[zoneAt(alt)].id);
    return set === 'dusk' ? Art.spr.platDusk : set === 'night' ? Art.spr.platNight : Art.spr.platCloud;
  }

  function drawPlats() {
    var u = geo.u, i, pl, y, spr, w, hh, dy, cur = S.plats[S.plats.length - 1];
    for (i = 0; i < S.plats.length; i++) {
      pl = S.plats[i];
      y = geo.foot - (pl.alt - S.camAlt) * geo.ppm;
      // はなれた足場はすぐ消える（1回の高さが小さいと、雲がはしごのように重なって見えるため）
      var fade = pl === cur ? 1 : clamp(1 - (S.gt - (pl.leftGt || S.gt)) / (pl.type === 'star' ? 700 : 380), 0, 1);
      if (fade <= 0) continue;
      if (pl.type !== 'star' && (y > geo.h + 80 * u || y < -120 * u)) continue;
      ctx.globalAlpha = fade;
      dy = Math.sin(pl.dip * Math.PI) * 8 * u;                       // 着地で 8px 沈んで戻る
      var bob = Math.sin(time * 1.6 + i * 2.1) * 2.5 * u;
      var px = geo.cx + (pl.dx || 0) * u;
      if (pl.type === 'star') {
        // ふみきり星は世界に置かず、キャラクターの足もとについて飛ぶ（下から飛んできて受けとめ、波にのるようにゆれる）。
        // 跳びたったあとは、その場に残って世界といっしょに流れる
        spr = Art.spr.stepStar; w = spr.w * u; hh = spr.h * u;
        var pulse = 0.5 + 0.5 * Math.sin(time * 3.2), cr = pl === cur ? S.cruise : 0, on = pl === cur && S.ch.onStar;
        if (on) {
          var se = clamp((S.gt - S.ch.t0) / T.STAR_CATCH_MS, 0, 1), sIn = 1 - (1 - se) * (1 - se);
          pl.sx = charX() + (geo.flip ? 1 : -1) * (1 - sIn) * 150 * u;
          pl.sy = charY() + 6 * u + (1 - sIn) * 190 * u;
          fade = Math.min(1, se * 2.5);
        } else if (pl.sy != null) pl.sy += stepScroll;
        if (pl.sy == null) continue;
        ctx.globalAlpha = (0.5 + 0.3 * pulse) * fade;
        ctx.drawImage(Art.spr.glowWarm, pl.sx - w * 0.7, pl.sy - w * 0.36, w * 1.4, w * 0.8);
        ctx.globalAlpha = fade;
        ctx.save();
        ctx.translate(pl.sx, pl.sy);
        ctx.rotate(Math.cos(time * 2.4) * 0.06 * cr);
        ctx.drawImage(spr, -w / 2, -hh * 0.5, w, hh);
        ctx.restore();
        continue;
      }
      spr = platSprite(pl.type, pl.alt); w = spr.w * u; hh = spr.h * u;
      if (pl.type === 'spring') {
        // ばねは、つぎで走り切る合図。小さくはずんで待つ
        var cs = Art.spr.coil, boing = pl === cur ? 1 + 0.12 * Math.sin(time * 7) : 1 + pl.pop * 0.6;
        var ch = cs.h * u * boing;
        ctx.drawImage(cs, px - cs.w * u / 2, y + hh * 0.42 + dy, cs.w * u, ch);
        ctx.drawImage(spr, px - w / 2, y - hh * 0.3 + dy - (ch - cs.h * u), w, hh);
      } else {
        ctx.drawImage(spr, px - w / 2, y - hh * 0.3 + dy + bob, w, hh);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ キャラクター

  // ひとけり：正解の瞬間にその場で上へはねて、世界が流れるのに合わせて戻る
  function kickOff() {
    var c = S.ch, t = S.gt - c.kickGt;
    if (!(c.kickAmp > 0) || t < 0 || t > 1600) return 0;
    if (t < T.KICK_UP_MS) { var a = 1 - t / T.KICK_UP_MS; return c.kickAmp * geo.u * (1 - a * a); }
    return c.kickAmp * geo.u * Math.exp(-(t - T.KICK_UP_MS) / T.KICK_BACK_MS);
  }
  function charX() { return geo.cx + S.ch.x * geo.u; }
  function charY() {
    return geo.foot - S.ch.y * geo.h - kickOff();
  }

  // 時間の圧をかけない問題（ふみきり星・重い問題）を考えている間：星がまわりを回りながら増えていく（力をためる絵）。
  // 1秒後・3秒後・6秒後で数も明るさも違うので、絵が止まって見えない。front=false で奥の半分、true で手前の半分を描く
  function chargeNow() {
    var c = S.ch;
    if (S.scene !== 'play' || !S.item) return 0;
    if (!((c.mode === 'stand' && S.clockStopped) || (c.mode === 'fly' && c.hover))) return 0;
    return clamp((S.gt - (S.shownGt || 0) - 500) / 6500, 0, 1);
  }
  function drawCharge(cy, front) {
    var ch = chargeNow();
    if (ch <= 0) return;
    var u = geo.u, n = 3 + Math.floor(ch * 9), i, a, sn, sp = Art.spr.starSmall || Art.spr.star, sz;
    var rx = (78 + 26 * ch) * u, ry = rx * 0.36, w = time * (1.5 + 1.6 * ch);
    if (!front) {
      ctx.globalAlpha = 0.3 + 0.55 * ch;
      var gs = (160 + 190 * ch) * u * (1 + 0.06 * Math.sin(time * 5));
      ctx.drawImage(Art.spr.glowWarm, charX() - gs / 2, cy - 52 * u - gs / 2, gs, gs);
    }
    for (i = 0; i < n; i++) {
      a = w + i * TAU / n;
      sn = Math.sin(a);
      if ((sn >= 0) !== front) continue;
      sz = (21 + 11 * ch) * u * (0.8 + 0.25 * sn);
      ctx.globalAlpha = front ? 1 : 0.75;
      ctx.drawImage(sp, charX() + Math.cos(a) * rx - sz / 2, cy - 50 * u + sn * ry - sz / 2 + Math.sin(time * 3 + i) * 3 * u, sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  // 足場に落ちるかげ：高いほど小さくうすく、着地が近づくと大きくこくなる（「そろそろ着地」が足もとで分かる）
  function drawShadow() {
    var c = S.ch, u = geo.u, cur = S.plats[S.plats.length - 1];
    if (!cur || c.mode !== 'fly' || c.hover || !(S.scene === 'play' || S.scene === 'pause')) return;
    var y = geo.foot - (cur.alt - S.camAlt) * geo.ppm;
    if (y > geo.h || y < 0) return;
    var near = clamp(1 - c.y / 0.34, 0, 1), rx = (22 + 40 * near) * u, ry = rx * 0.26;
    ctx.save();
    ctx.globalAlpha = 0.1 + 0.3 * near;
    ctx.fillStyle = Art.INK;
    ctx.translate(geo.cx + (cur.dx || 0) * u, y + 2 * u);
    ctx.scale(1, ry / rx);
    ctx.beginPath(); ctx.arc(0, 0, rx, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function updateTail(dt, scrollPx) {
    // ギアが上がるほど長い（ギア1：みじかいマフラー → ギア5：体の3倍の光の尾）
    var u = geo.u, c = S.ch, A = Art.chara[charaId], n = 5 + S.gear * 3, i, p, q, dx, dy, d, seg = (6.5 + S.gear * 1.1) * u;
    var dir = geo.flip ? 1 : -1;
    var nx = charX() + (A.neck[0] - A.ax) * u * 0.9, ny = charY() + (A.neck[1] - A.ay) * u * c.sy * 0.9;
    while (tail.length < n) tail.push({ x: nx + dir * tail.length * seg, y: ny });
    tail.length = n;
    tail[0].x = nx; tail[0].y = ny;
    // 世界が流れたぶんは少しだけ引きずる（全部のせると、大ジャンプのたびに真下へ棒のように伸びる）
    var windX = dir * (90 + 30 * S.gear + 120 * S.cruise) * u, drag = Math.min(scrollPx, 3.2 * u);
    for (i = 1; i < n; i++) {
      p = tail[i]; q = tail[i - 1];
      p.x += windX * dt;
      p.y += (18 * u + Math.sin(time * (8 + S.gear) - i * 0.9) * (70 + 12 * S.gear) * u * (i / n)) * dt + drag;
      dx = p.x - q.x; dy = p.y - q.y;
      d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d > seg) { p.x = q.x + dx / d * seg; p.y = q.y + dy / d * seg; }
    }
  }

  function drawTail() {
    var u = geo.u, n = tail.length, i, a, b, glowy = S.gear >= 3 || charaId === 'hoshi';
    if (n < 2) return;
    if (glowy) {
      var gk = S.gear >= 5 ? 1.7 : S.gear >= 4 ? 1.2 : 0.85, gspr = S.gear >= 5 ? Art.spr.glowWarm : Art.spr.glowMe;
      // 光の玉は1つおき（重ねすぎると、ぬりつぶす面積ばかり増えて重い）
      for (i = n - 1; i >= 1; i -= 2) {
        var s = (30 - i * 22 / n) * u * gk;
        ctx.globalAlpha = (S.gear >= 5 ? 0.8 : 0.62) * (1 - i / n);
        ctx.drawImage(gspr, tail[i].x - s, tail[i].y - s, s * 2, s * 2);
      }
      ctx.globalAlpha = 1;
    }
    if (charaId === 'hoshi') return;        // ながれ星は光の尾だけ
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? color : Art.INK;
      for (i = 1; i < n; i++) {
        a = tail[i - 1]; b = tail[i];
        ctx.lineWidth = (pass ? 9 : 13.5) * u * (1 - 0.55 * i / n);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  function drawChara(x, yFeet, alpha, ghost) {
    var u = geo.u, c = S.ch, A = Art.chara[charaId], b = A.body, sy = ghost ? 1 : c.sy, sx = ghost ? 1 : 1 / Math.sqrt(sy);
    var w = b.w * u, h = b.h * u, rot = 0;
    if (!ghost && c.mode === 'stand' && S.scene === 'play') {
      // 雲の上で待っている間：拍に合わせて小さくはずむ（「いつでも とべる」。立ったまま固まって見せない）
      var ibp = NB.Sfx.beatPhase(), ib = ibp == null ? Math.max(0, Math.sin(time * 5.8)) : (1 - ibp) * (1 - ibp);
      sy *= 1 - 0.07 * ib;
      sx = 1 / Math.sqrt(sy);
    }
    if (!ghost) {
      if (A.tilt) rot = clamp(-c.vy * 0.5, -0.5, 0.5) * (geo.flip ? -1 : 1);
      else if (A.spin) rot = c.spin * c.spin * TAU * (geo.flip ? -1 : 1);
      else rot = clamp(-c.vy * 0.12, -0.14, 0.14) * (geo.flip ? -1 : 1);
      if (!A.spin) rot += 0.08 * S.cruise;          // 星にのってすべっている間は、進むほうへ少しかたむく
    }
    ctx.save();
    ctx.translate(x, yFeet);
    if (geo.flip) ctx.scale(-1, 1);
    if (A.spin && !ghost) { ctx.translate(0, -h * 0.45); ctx.rotate(rot); ctx.translate(0, h * 0.45); } else ctx.rotate(rot);
    ctx.scale(sx, sy);
    ctx.globalAlpha = alpha;
    if (A.ear) {
      // 耳：上がるときは後ろへなびき、落ちるときは立つ
      for (var i = 0; i < 2; i++) {
        var e = A.earAt[i];
        ctx.save();
        ctx.translate((e[0] - A.ax) * u, (e[1] - A.ay) * u);
        ctx.rotate((i ? 0.16 : -0.16) + (ghost ? 0 : earA) * (i ? 1.1 : 0.9));
        ctx.drawImage(A.ear, -A.ear.w * u / 2, -A.ear.h * u * 0.9, A.ear.w * u, A.ear.h * u);
        ctx.restore();
      }
    }
    ctx.drawImage(b, -A.ax * u, -A.ay * u, w, h);
    if (!ghost && charaId !== 'hoshi' && charaId !== 'hikouki') {
      // 首のマフラー（結び目）
      ctx.fillStyle = Art.INK;
      ctx.beginPath(); ctx.ellipse((A.neck[0] - A.ax) * u, (A.neck[1] - A.ay) * u, 19 * u, 7.5 * u, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse((A.neck[0] - A.ax) * u, (A.neck[1] - A.ay) * u, 16.5 * u, 5.2 * u, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ エフェクト

  function drawFx() {
    var u = geo.u, i, p, a, s, spr;
    var ps = Fx.parts;
    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      if (p.t < 0) continue;
      a = 1 - p.t / p.life;
      spr = Art.spr[p.spr] || Art.spr.dot;
      s = p.size * u * (p.to ? 1 : 0.5 + 0.5 * a);
      ctx.globalAlpha = Math.min(1, a * 1.6) * p.a;
      if (p.spin) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.drawImage(spr, -s, -s, s * 2, s * 2);
        ctx.restore();
      } else ctx.drawImage(spr, p.x - s, p.y - s, s * 2, s * 2);
    }
    var rs = Fx.rings;
    for (i = 0; i < rs.length; i++) {
      p = rs[i];
      a = p.t / p.life;
      var e = 1 - (1 - a) * (1 - a), r = (p.r0 + (p.r1 - p.r0) * e) * u;
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(' + p.color + ',' + (0.85 * (1 - a)).toFixed(3) + ')';
      ctx.lineWidth = Math.max(0.5, p.w * u * (1 - a));
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * p.squash, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawWaves() {
    var i, wv, a, w = geo.w, h = geo.h, band = h * 0.5;
    for (i = 0; i < Fx.waves.length; i++) {
      wv = Fx.waves[i];
      a = wv.t / wv.life;
      var y = h + band * 0.2 - (h + band * 1.2) * a;
      ctx.globalAlpha = 0.75 * (1 - a * 0.5);
      ctx.drawImage(Art.spr.wave, 0, 0, Art.spr.wave.width, Art.spr.wave.height, 0, y - band / 2, w, band);
      ctx.globalAlpha = 0.16 * (1 - a);
      ctx.fillStyle = 'rgb(' + wv.color + ')';
      ctx.fillRect(0, y, w, h - y);
    }
    if (Fx.flash.a > 0) {
      ctx.globalAlpha = Math.min(0.85, Fx.flash.a);
      ctx.fillStyle = 'rgb(' + Fx.flash.color + ')';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 1;
  }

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

  function drawLabels() {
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

  // ------------------------------------------------------------------ 画面の上の表示（高度・ギア・時計の月・ものさし）

  function drawHud(dt) {
    var u = geo.u, x = geo.hudX, st = S.stats, i;
    var play = S.scene === 'play' || S.scene === 'pause' || S.scene === 'result' || S.scene === 'ready';
    if (!play) return;

    // ---- 時計：月が空を左から右へ渡る（数字は出さない）。止まっている間は月が光る
    var x0 = geo.left + (geo.flip ? 56 : 104) * u, x1 = geo.left + geo.vis - (geo.flip ? 104 : 56) * u, f = clamp(S.clockMs / (T.PLAY_SEC * 1000), 0, 1);
    var mx = x0 + (x1 - x0) * f, my = 46 * u - Math.sin(f * Math.PI) * 18 * u, ms = Art.spr.moon.w * u * 0.78;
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
      ctx.drawImage(Art.spr.glowWarm, mx - ms * (1.1 + 0.2 * pg), my - ms * (1.1 + 0.2 * pg), ms * (2.2 + 0.4 * pg), ms * (2.2 + 0.4 * pg));
      ctx.globalAlpha = 1;
      text(tx.clockStop, mx + (f > 0.6 ? -1 : 1) * (ms * 0.62 + 4 * u), my - 2 * u, 17 * u, '#fff3b0', 5 * u, null, f > 0.6 ? 'right' : 'left');
    } else if (S.over) {
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(time * 9);
      ctx.drawImage(Art.spr.glowWarm, mx - ms * 1.2, my - ms * 1.2, ms * 2.4, ms * 2.4);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(Art.spr.moon, mx - ms / 2, my - ms / 2, ms, ms);

    if (S.scene === 'result' && !(S.ending > 0)) return;      // 結果のカードが同じ数字を大きく出している

    // ---- 高度（大きく。跳ぶたびに高速で回る）
    var shown = Math.round(S.camAlt);
    if (shown !== hud.lastAlt) { hud.altPop = Math.min(1, hud.altPop + 0.5); hud.lastAlt = shown; }
    hud.altPop = Math.max(0, hud.altPop - dt * 5);
    var as = (50 + 7 * hud.altPop) * u, str = tx.meters(shown);
    ctx.font = Math.round(as) + "px 'KG Impact', 'KG Round', sans-serif";
    var tw = ctx.measureText(str).width;
    text(str, x - 12 * u, 92 * u, as, '#ffffff', 9 * u, "'KG Impact', 'KG Round', sans-serif");
    text('m', x - 12 * u + tw / 2 + 16 * u, 98 * u, 26 * u, '#ffffff', 7 * u, "'KG Impact', 'KG Round', sans-serif");

    // ---- ギア：5つの粒。いまのギアまで色がつき、次の粒に「粒」がたまっていく
    hud.gearPop = Math.max(0, hud.gearPop - dt * 2.2);
    var pw = 36 * u, phh = 18 * u, gap = 6 * u, gx = x - (pw * 5 + gap * 4) / 2 + 22 * u, gy = geo.gearY;
    var grain = NB.Game.grainsNow() / (T.GEAR_NEED[Math.min(S.gear, T.GEAR_MAX - 1)] || 1);
    var bp = NB.Sfx.beatPhase(), beat = bp == null ? Math.max(0, Math.sin(time * 5.8)) * 0.6 : (1 - bp) * (1 - bp);
    text(tx.gearLabel, gx - 32 * u, gy + phh / 2 + 1 * u, 20 * u, '#ffffff', 5.5 * u);
    for (i = 0; i < 5; i++) {
      var bx = gx + i * (pw + gap), on = i < S.gear, by = gy - (on && i === S.gear - 1 ? hud.gearPop * 8 * u : 0);
      pill(bx - 2.5 * u, by - 2.5 * u, pw + 5 * u, phh + 5 * u, Art.INK);
      pill(bx, by, pw, phh, on ? (S.gear >= 5 ? '#ffe066' : color) : 'rgba(255,255,255,0.28)');
      if (i === S.gear && S.gear < 5 && grain > 0) {
        ctx.save();
        ctx.beginPath(); ctx.rect(bx, by, pw * clamp(grain, 0, 1), phh); ctx.clip();
        pill(bx, by, pw, phh, 'rgba(255,255,255,0.95)');
        ctx.restore();
      }
      if (on) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(bx + 5 * u, by + 3 * u, pw - 10 * u, 2.5 * u); }
      // ギアの光は BGM の拍で脈打つ（考えている間も、止まって見せない）
      if (on && beat > 0.02 && S.scene === 'play') { ctx.globalAlpha = 0.5 * beat; pill(bx, by, pw, phh, '#ffffff'); ctx.globalAlpha = 1; }
    }
    geo.gearX = gx + Math.min(S.gear, 4) * (pw + gap) + pw / 2;
    if (S.gear >= 5) {
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(time * 6);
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
    overPop = Math.max(0, overPop - dt * 4);
    if (S.over && S.scene === 'play') {
      text(tx.overCount(S.over.n), tagX, tagY + 4 * u, (27 + 12 * overPop) * u, '#ffd23e', 7 * u, "'KG Pop', 'KG Round', sans-serif");
    } else if (S.gear >= 5 && S.scene === 'play') {
      ctx.drawImage(Art.spr.starSmall, tagX - ctxTextW(tx.gearMaxTag, 18 * u) / 2 - 24 * u, tagY - 11 * u, 22 * u, 22 * u);
      text(tx.gearMaxTag, tagX + 6 * u, tagY, 18 * u, '#ffe066', 5 * u);
    }

    // ---- 大きなことば（ラストスパート・ギアアップなど）。重なったら順番に出す。キャラクターにはかぶせない
    if (!hud.banner && hud.queue.length) hud.banner = hud.queue.shift();
    if (hud.banner) {
      var b = hud.banner;
      b.t += dt;
      if (b.t >= b.life || (hud.queue.length && b.t > 0.7)) hud.banner = null;
      else {
        var sc = b.t < 0.1 ? 0.5 + 0.65 * (b.t / 0.1) : b.t < 0.2 ? 1.15 - 0.15 * ((b.t - 0.1) / 0.1) : 1;
        ctx.globalAlpha = b.t > b.life - 0.25 ? (b.life - b.t) / 0.25 : 1;
        // キャラクターの列にかからない幅におさめる（長いことばは小さくする）
        var avail = geo.vis - 172 * u - 130 * u - 38 * u, bfont = "'KG Pop', 'KG Round', sans-serif", bs = b.size * u;
        ctx.font = Math.round(bs) + 'px ' + bfont;
        var bw = ctx.measureText(b.text).width;
        if (bw > avail) bs *= avail / bw;
        var bxc = geo.flip ? geo.left + geo.vis - 38 * u - avail / 2 : geo.left + 38 * u + avail / 2;   // 高度のものさし（端の線）にかけない
        text(b.text, bxc, geo.gearY + 96 * u, bs * sc, b.color, 9 * u, bfont);
        ctx.globalAlpha = 1;
      }
    }
  }

  function ctxTextW(str, size) {
    ctx.font = Math.round(size) + "px 'KG Round', sans-serif";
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

  // 高度ものさし：じぶん・ゴースト（さっきの じぶん）・自己ベストの線・ゾーンの境目
  function drawRuler() {
    var u = geo.u, x = geo.flip ? geo.left + geo.vis - 26 * u : geo.left + 26 * u, y0 = geo.h * 0.94, y1 = geo.h * 0.2, i;
    var best = S.save ? S.save.best || 0 : 0, gh = S.ghost ? S.ghost.alt : 0;
    var top = Math.max(200, gh * 1.12, best * 1.05, S.alt * 1.12);
    function yy(m) { return y0 + (y1 - y0) * clamp(m / top, 0, 1); }
    ctx.lineCap = 'round';
    ctx.strokeStyle = Art.INK;
    ctx.lineWidth = 9 * u;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5 * u;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    // のぼったぶんを色で
    ctx.strokeStyle = color;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, yy(S.camAlt)); ctx.stroke();
    // ゾーンの境目
    for (i = 1; i < T.ZONES.length; i++) {
      if (T.ZONES[i].from > top) break;
      var zy = yy(T.ZONES[i].from);
      ctx.fillStyle = Art.INK;
      ctx.fillRect(x - 9 * u, zy - 2 * u, 18 * u, 4 * u);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 8 * u, zy - 1 * u, 16 * u, 2 * u);
    }
    var dir = geo.flip ? -1 : 1;
    if (best > 0) {
      var by = yy(best);
      ctx.drawImage(Art.spr.starSmall, x - 11 * u, by - 11 * u, 22 * u, 22 * u);
    }
    if (S.ghost) {
      var gy = yy(S.scene === 'play' || S.scene === 'pause' ? S.ghostAlt : gh);
      ctx.globalAlpha = 0.95;
      ctx.drawImage(Art.spr.ghost, x + dir * 6 * u - (dir < 0 ? 26 * u : 0), gy - 14 * u, 26 * u, 28 * u);
      ctx.globalAlpha = 1;
    }
    var my = yy(S.camAlt);
    ctx.fillStyle = Art.INK;
    ctx.beginPath(); ctx.arc(x, my, 10 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, my, 7.5 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x - 2 * u, my - 2.5 * u, 2.4 * u, 0, TAU); ctx.fill();
  }

  // ------------------------------------------------------------------ 1フレーム

  function frame(dt) {
    if (!geo.w) return;
    var u = geo.u, c = S.ch, fdt = dt * S.slow, dir = geo.flip ? 1 : -1;
    time += dt;
    var scrollPx = (S.scrollM || 0) * geo.ppm;
    Fx.update(fdt, scrollPx);
    // 耳のばね
    var earT = clamp(c.vy * 1.6, -1.1, 0.9);
    earV += ((earT - earA) * 160 - earV * 13) * dt;
    earA += earV * dt;
    updateTail(dt, scrollPx);
    stepScroll = scrollPx;
    var cx = charX(), cy = charY();

    ctx.setTransform(fit.dpr, 0, 0, fit.dpr, 0, 0);
    // ラストジャンプ：スローモーションのあいだ、キャラクターへゆっくり寄る（ゆれは使わない）
    var zoom = 1;
    if (S.ending > 0) { var ze = 1 - S.ending / 1250; zoom = 1 + 0.14 * (1 - (1 - ze) * (1 - ze)); }
    ctx.save();
    if (zoom !== 1) { ctx.translate(cx, cy - 40 * u); ctx.scale(zoom, zoom); ctx.translate(-cx, -(cy - 40 * u)); }
    drawSky();
    drawStars();
    drawCloudLayer(1, 0.1, 210 * u, 1.5, 0.5, 0.4, 0.25);
    drawTown();
    drawFever(dt);
    drawCloudLayer(2, 0.32, 250 * u, 1.0, 0.82, 0.75, 0.6);
    drawWaves();
    drawBits(dt, scrollPx);
    drawWind(dt, scrollPx);

    // ゴースト（近いときだけ空にも出す）
    var gx = geo.cx + (geo.flip ? 150 : -150) * u;
    if (S.ghost && (S.scene === 'play' || S.scene === 'pause')) {
      var gy = geo.foot - (S.ghostAlt - S.camAlt) * geo.ppm;
      if (gy > -60 * u && gy < geo.h + 90 * u) {
        ctx.globalAlpha = 0.3;
        ctx.drawImage(Art.spr.glow, gx - 60 * u, gy - 100 * u, 120 * u, 120 * u);
        drawChara(gx, gy, 0.38, true);
      }
    }

    // にじの足場（ふみきり星を決めたあと。世界といっしょに流れていく）
    if (S.rainbowAt) {
      var ry = geo.foot - (S.rainbowAt.alt - S.camAlt) * geo.ppm, rb = Art.spr.rainbow, rw = rb.w * u, rh = rb.h * u;
      if (ry - rh > geo.h + 20 * u) S.rainbowAt = null;
      else {
        ctx.globalAlpha = clamp((time - S.rainbowAt.t) / 0.25, 0, 1) * 0.95;
        ctx.drawImage(rb, geo.cx - rw * (geo.flip ? 0.28 : 0.72), ry - rh * 0.92, rw, rh);
        ctx.globalAlpha = 1;
      }
    }
    // 着地の手ごたえ：足場とキャラクターが 4px だけ下へ押されて 150ms で戻る（強い画面ゆれは使わない）
    var bt = S.bumpGt ? (S.gt - S.bumpGt) / 150 : 1, bump = bt < 1 ? Math.sin(bt * Math.PI) * 4 * u : 0;
    ctx.save();
    ctx.translate(0, bump);
    drawPlats();
    drawShadow();
    var playing = S.scene === 'play' || S.scene === 'pause';
    // ギア5「ながれ星モード」：光の輪がゆっくり回り、全身が光の尾をひく
    if (feverA > 0.02) {
      var rs = (250 + 16 * Math.sin(time * 6)) * u;
      ctx.save();
      ctx.translate(cx, cy - 44 * u);
      ctx.rotate(time * 0.55);
      ctx.globalAlpha = 0.6 * feverA;
      ctx.drawImage(Art.spr.rays, -rs / 2, -rs / 2, rs, rs);
      ctx.restore();
      ctx.globalAlpha = (0.6 + 0.2 * Math.sin(time * 8)) * feverA;
      ctx.drawImage(Art.spr.glowWarm, cx - 105 * u, cy - 150 * u, 210 * u, 210 * u);
      ctx.globalAlpha = 1;
    } else if (S.gear >= 4 && playing) {
      ctx.globalAlpha = 0.4;
      ctx.drawImage(Art.spr.glowMe, cx - 80 * u, cy - 124 * u, 160 * u, 160 * u);
      ctx.globalAlpha = 1;
    }
    // こぼれる光（考えている間も、絵を止めない）
    trailAcc += dt;
    if (S.scene === 'play' && trailAcc > 0.05) {
      trailAcc = 0;
      trailN++;
      var star5 = S.gear >= 5;
      if (c.mode === 'fly' && Math.abs(c.vy) > 0.25) {
        Fx.dot(cx + (Math.random() - 0.5) * 30 * u, cy - 30 * u, { spr: S.gear >= 4 ? 'spark' : 'dotMe', size: 10 + S.gear * 2, life: 0.35 + S.gear * 0.05, vy: 60 * u, alpha: 0.85 });
      } else if (c.mode === 'fly' && !c.hover && (S.driftVy || 0) < -0.015) {
        // 落ちている間：光の粒が体の横を上へぬけていく
        if (trailN % 2 === 0) Fx.dot(cx + (Math.random() < 0.5 ? -1 : 1) * (26 + Math.random() * 34) * u, cy - Math.random() * 60 * u, { spr: 'dot', size: 7, life: 0.45, vy: -(150 + Math.random() * 90) * u, alpha: 0.6, world: false });
      } else if (c.mode === 'fly' && !c.hover) {
        // 上がっている間：足もとから光の粒がこぼれつづける（ギアが高いほど多い）
        if (trailN % (star5 ? 1 : S.gear >= 3 ? 2 : 3) === 0) Fx.dot(cx + (Math.random() - 0.5) * 26 * u, cy - 8 * u, { spr: star5 && trailN % 3 === 0 ? 'starSmall' : S.gear >= 4 ? 'spark' : 'dotMe', size: 8 + S.gear * 1.5, life: 0.55 + (star5 ? 0.25 : 0), vx: dir * (20 + Math.random() * 60) * u, vy: (70 + Math.random() * 50) * u, alpha: 0.75, world: false });
      }
      if (S.cruise > 0.25) {
        // 星にのってすべる：きらめきが後ろへ流れていく。力をためる光も集まる
        var by = c.mode === 'stand' ? cy + 6 * u : cy - 20 * u;
        Fx.dot(cx + dir * (30 + Math.random() * 60) * u, by + (Math.random() - 0.5) * 30 * u, { spr: trailN % 2 ? 'spark' : 'starSmall', size: 9 + Math.random() * 6, life: 0.7 + Math.random() * 0.4, vx: dir * (260 + Math.random() * 200) * u * S.cruise, vy: (Math.random() - 0.6) * 50 * u, alpha: 0.9, world: false });
        if (trailN % 2 === 0) {
          var an = Math.random() * TAU, rr = (70 + Math.random() * 50) * u;
          Fx.dot(cx + Math.cos(an) * rr, cy - 45 * u + Math.sin(an) * rr, { spr: 'spark', size: 9, life: 0.7, vx: -Math.cos(an) * rr * 1.3, vy: -Math.sin(an) * rr * 1.3, alpha: 0.8, world: false });
        }
      } else if (c.mode === 'stand') {
        // 雲の上で待っている間も、尾から光がこぼれ、足場のまわりから光がたちのぼる
        var tp = tail[tail.length - 1];
        if (tp && S.gear >= 3 && trailN % 4 === 0) Fx.dot(tp.x, tp.y, { spr: 'dotMe', size: 8, life: 0.5, vx: dir * 40 * u, vy: 30 * u, alpha: 0.7, world: false });
        if (trailN % 5 === 0) Fx.dot(cx + (Math.random() - 0.5) * 170 * u, geo.foot + (8 + Math.random() * 14) * u, { spr: trailN % 10 ? 'dot' : 'spark', size: 6 + Math.random() * 4, life: 0.9 + Math.random() * 0.5, vx: dir * 14 * u, vy: -(34 + Math.random() * 30) * u, alpha: 0.65, world: false });
        // ギアの粒がへっている間：ためた光が体からこぼれて後ろへ流れていく（時間が、数字でなく絵で見える）
        if (S.item && S.item.timed && !S.clockStopped && !S.over && S.grains > 0 && NB.Game.grainsNow() < S.grains && trailN % 3 === 0) {
          Fx.dot(cx + (Math.random() - 0.5) * 36 * u, cy - (30 + Math.random() * 50) * u, { spr: trailN % 2 ? 'starSmall' : 'spark', size: 11 + Math.random() * 6, life: 0.8, vx: dir * (90 + Math.random() * 80) * u, vy: (20 + Math.random() * 70) * u, alpha: 0.9, world: false });
        }
      }
    }
    drawTail();
    // 打っている間は、首もと（マフラーの付け根）が光る
    if (c.crouch > 0.05) {
      var A0 = Art.chara[charaId], gs = (46 + 30 * c.crouch) * u;
      ctx.globalAlpha = 0.55 * c.crouch;
      ctx.drawImage(Art.spr.glowMe, cx + (A0.neck[0] - A0.ax) * u - gs, cy + (A0.neck[1] - A0.ay) * u - gs, gs * 2, gs * 2);
      ctx.globalAlpha = 1;
    }
    drawCharge(cy, false);
    drawChara(cx, cy, 1, false);
    drawCharge(cy, true);
    ctx.restore();
    drawFx();
    ctx.restore();
    // 延長フライト：空のふちが あかね色に脈打つ（「まだ飛んでいる」ことが、式を見ていても目のはしで分かる）
    if (S.over && S.scene === 'play') {
      var left = S.over.total > 0 ? clamp(S.over.left / S.over.total, 0, 1) : 0;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (0.3 + 0.3 * (1 - left)) * (0.65 + 0.35 * Math.sin(time * (8 + 10 * (1 - left))));
      ctx.drawImage(Art.spr.overFog, 0, 0, 8, 128, 0, geo.h * 0.62, geo.w, geo.h * 0.38);
      ctx.drawImage(Art.spr.overFogTop, 0, 0, 8, 128, 0, 0, geo.w, geo.h * 0.13);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    drawLabels();
    drawRuler();
    drawHud(dt);
    geo.charX = cx;
    geo.charY = cy - 40 * u;
  }

  function pushBanner(b) {
    if (hud.queue.length >= 2) hud.queue.shift();
    hud.queue.push(b);
  }

  // ------------------------------------------------------------------ 起こすエフェクト（game.js → ui.js から呼ばれる）

  var R = {
    geo: geo,
    init: function (canvas, o) {
      cv = canvas;
      ctx = cv.getContext('2d');
      Art = NB.Art; Fx = NB.Fx; T = NB.Tune; S = NB.Game.S;
      tx = o.tx;
      color = o.color;
      colorRgb = Art.rgb(color);
      charaId = o.chara;
      fit = KG.Platform.fitCanvas(cv, { maxDpr: 2, onResize: resize });
      window.addEventListener('resize', function () { if (fit.w) resize(fit.w, fit.h); });
    },
    relayout: function () { if (fit && fit.w) resize(fit.w, fit.h); },
    setChara: function (id) { charaId = id; tail.length = 0; },
    frame: frame,
    // キャラクターの画面上の位置（光の筋のゴール）
    charPoint: function () { return { x: geo.ox + charX(), y: geo.oy + charY() - 40 * geo.u }; },

    correct: function (o) {
      var u = geo.u, x = charX(), y = geo.foot - S.ch.y * geo.h, g = S.gear;
      if (o.spring) {
        // ばね雲：空全体が光る
        Fx.flashSky(0.7, '255,244,200');
        Fx.wave('255,220,240');
        Fx.burst(x, y, { n: 34, speed: 620 * u, life: 0.9, size: 16, spr: 'star', g: 700 * u, spin: 8, dir: -Math.PI / 2, spread: 2.2 });
        Fx.ring(x, y, { r0: 20, r1: 260, life: 0.6, w: 10, color: '255,214,92', squash: 0.4 });
        Fx.ring(x, y, { r0: 10, r1: 170, life: 0.45, w: 8, color: '255,255,255', squash: 0.4 });
        pushBanner({ text: tx.spring + (o.bonus >= 1 ? ' +' + tx.meters(o.bonus) + 'm' : ''), t: 0, life: 1.25, size: 40, color: '#ffe066' });
        var top = S.plats[S.plats.length - 2];
        if (top) top.pop = 1;
      } else if (o.step) {
        Fx.flashSky(0.35, '255,255,255');
        Fx.burst(x, y, { n: 24, speed: 520 * u, life: 0.8, size: 15, spr: 'star', g: 600 * u, spin: 8, dir: -Math.PI / 2, spread: 2.6 });
        Fx.ring(x, y, { r0: 20, r1: 220, life: 0.55, w: 9, color: '255,214,92', squash: 0.42 });
        NB.Game.S.rainbowAt = { alt: S.camAlt, t: time };
      } else if (o.inAir) {
        // くうちゅうジャンプ：小さな星をける
        Fx.burst(x, y + 4 * u, { n: 1, speed: 120 * u, life: 0.55, size: 20, spr: 'star', g: 900 * u, dir: Math.PI / 2, spread: 0.6, spin: 10 });
        Fx.burst(x, y, { n: 5 + g, speed: 260 * u, life: 0.4, size: 11, spr: 'spark', g: 300 * u, dir: Math.PI / 2, spread: 2.4 });
        Fx.ring(x, y + 2 * u, { r0: 8, r1: 46 + g * 6, life: 0.28, w: 5, squash: 0.4 });
      } else {
        // 足もとの雲が輪になってはじける
        Fx.ring(x, y + 6 * u, { r0: 30, r1: 120 + g * 10, life: 0.38, w: 8, squash: 0.36 });
        Fx.burst(x, y + 4 * u, { n: 9, speed: 240 * u, life: 0.5, size: 20, spr: 'dot', g: 120 * u, dir: -Math.PI / 2, spread: 3.4, alpha: 0.9 });
      }
      // 光の粒の尾（ギア×8 個）
      if (!o.item.light) Fx.burst(x, y - 20 * u, { n: g * 8, speed: (200 + g * 60) * u, life: 0.55 + g * 0.05, size: 12 + g, spr: g >= 4 ? 'spark' : 'dotMe', g: 500 * u, dir: Math.PI / 2, spread: 1.5 });
      // ギアゲージへ粒が飛ぶ
      if (o.grains > 0.25) Fx.fly(x, y - 50 * u, geo.gearX, geo.gearY + 8 * u, Math.min(6, 1 + Math.round(o.grains * 2)), 'dotMe');
      // はやい！ 1.8びょう（軽い手・ミスのあとは出さない）
      if (o.rank && !o.item.light && !o.spring) {
        var col = o.rank === 'S' ? '#ffe066' : o.rank === 'A' ? '#ffffff' : '#d6e4ff';
        // キャラクターのすぐ横に出す（目はキャラクターか式にある。はなれた所に出しても読まれない）
        Fx.label(x + (geo.flip ? 185 : -185) * u, clamp(y + 74 * u, geo.gearY + 200 * u, geo.h - 60 * u), tx.rank[o.rank], { size: o.rank === 'S' ? 38 : 30, color: col, sub: tx.secs(o.ms), life: 0.95, vy: -22 });
      }
      if (o.showAir && !o.spring) pushBanner({ text: tx.air, t: 0, life: 0.95, size: 30, color: '#bff0ff' });
      if (o.over) overPop = 1;
      hud.altPop = 1;
    },

    landed: function (type) {
      var u = geo.u, x = charX(), y = type === 'star' ? charY() + 4 * u : geo.foot;
      Fx.ring(x, y + 8 * u, { r0: 24, r1: type === 'star' ? 130 : 96, life: 0.3, w: 6, squash: 0.32, color: type === 'star' ? '255,226,120' : '255,255,255', world: false });
      Fx.burst(x, y + 6 * u, { n: 6, speed: 150 * u, life: 0.35, size: 13, spr: 'dot', g: 0, dir: -Math.PI / 2, spread: 3.6, alpha: 0.8, world: false });
    },

    gearUp: function (g, label) {
      hud.gearPop = 1;
      pushBanner({ text: label, t: 0, life: 1.0, size: 38, color: g >= 5 ? '#ffe066' : '#ffffff' });
    },
    banner: function (label, kind) {
      pushBanner({ text: label, t: 0, life: 1.3, size: kind === 'zone' ? 30 : 38, color: kind === 'spurt' || kind === 'over' ? '#ffd23e' : kind === 'pass' ? '#bfffd9' : '#ffffff' });
    },
    lastJump: function (label) {
      var u = geo.u;
      Fx.flashSky(0.5, '255,244,200');
      Fx.burst(charX(), charY(), { n: 40, speed: 420 * u, life: 1.6, size: 16, spr: 'star', g: 260 * u, spin: 6, dir: -Math.PI / 2, spread: 3 });
      Fx.ring(charX(), charY(), { r0: 30, r1: 330, life: 0.9, w: 12, color: '255,236,150', squash: 0.42 });
      hud.queue.length = 0;
      hud.banner = { text: label, t: 0, life: 1.25, size: 40, color: '#ffe066' };
    },
    restart: function () { Fx.flashSky(0.9, '255,255,255'); tail.length = 0; },

    // タイトルの絵：雲の上のキャラクターと星（1回だけ描く）
    portrait: function (canvas, id) {
      var g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
      var keep = { ctx: ctx, u: geo.u, flip: geo.flip, id: charaId };
      ctx = g; geo.u = W / 300; geo.flip = false; charaId = id || charaId;
      var u = geo.u, sp = Art.spr, i, pts = [[40, 50, 30, 0.3], [252, 34, 40, -0.2], [272, 120, 22, 0.5], [22, 130, 20, -0.4], [150, 16, 18, 0.1]];
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.drawImage(sp.glowWarm, 40 * u, 0, 220 * u, 220 * u);
      for (i = 0; i < pts.length; i++) {
        g.save(); g.translate(pts[i][0] * u, pts[i][1] * u); g.rotate(pts[i][3]);
        g.drawImage(sp.star, -pts[i][2] * u / 2, -pts[i][2] * u / 2, pts[i][2] * u, pts[i][2] * u);
        g.restore();
      }
      g.drawImage(sp.platCloud, 55 * u, 150 * u, 190 * u, 76 * u);
      drawChara(150 * u, 176 * u, 1, false);
      ctx = keep.ctx; geo.u = keep.u; geo.flip = keep.flip; charaId = keep.id;
    },
  };

  NB.Render = R;
})();
