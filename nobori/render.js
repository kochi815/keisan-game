/*
 * ほしのぼり — 空の Canvas を描く（足場・キャラクター・光の尾・エフェクト）。1フレームの順番もここ。
 * 空と遠くの層（空の色・星・雲のパララックス・ながれ星モードの空・風）は sky.js、
 * 上に重ねる表示（時計の月・高度・ギア・ことば・高度ものさし）は hud.js。
 * ロジックは game.js / frame.js（NB.Game.S を読むだけ）。部品は art.js、エフェクトの状態は fx.js。
 *
 * 座標：Canvas の CSS px。u = 1024×768 での 1px。キャラクターは定位置（式バーのすぐ横）にいて、世界のほうが下へ流れる。
 * 式バーとテンキー（DOM）の上には何も描かない。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var TAU = Math.PI * 2;

  var cv, ctx, fit, Art, Fx, T, S, tx, Hud, Sky;
  var geo = { w: 0, h: 0, u: 1, vis: 0, flip: false, cx: 0, foot: 0, ppm: 7, hudX: 0, gearX: 0, gearY: 0, left: 0 };
  var color = '#ff6b9a', colorRgb = '255,107,154';
  var charaId = 'usagi';
  var tail = [];                 // マフラー・光の尾（点を鎖でつないだ簡易物理）
  var earA = 0, earV = 0;        // うさぎの耳のゆれ
  var time = 0;
  var trailAcc = 0, trailN = 0;
  var stepScroll = 0;            // この1フレームで世界が下へ流れた px（はなれた星の足場を流す）

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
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

  // ------------------------------------------------------------------ 足場

  function platSprite(type, alt) {
    if (type === 'spring') return Art.spr.platSpring;
    var set = Art.cloudSet(Sky.zoneId(alt));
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
      // 時間の圧つきの問題で待っている間：雲が少しずつ沈み、こきざみにゆれる（時間が絵で減る）
      if (pl === cur && S.sink > 0) { dy += sinkOff(); px += Math.sin(time * 17) * 2.2 * u * S.sink; bob *= 1 - S.sink; }
      if (pl.type === 'star') {
        // ふみきり星は世界に置かず、キャラクターの足もとについて飛ぶ（下から飛んできて受けとめ、波にのるようにゆれる）。
        // 跳びたったあとは、その場に残って世界といっしょに流れる
        spr = Art.spr.stepStar; w = spr.w * u; hh = spr.h * u;
        // くもり星（復習の問題）：くもった星として飛んでくる。みがかれると 0.25 秒で金色にかわる
        var shine = !pl.cloudy ? 1 : pl.polishGt ? clamp((S.gt - pl.polishGt) / 250, 0, 1) : 0;
        var pulse = 0.5 + 0.5 * Math.sin(time * 3.2), cr = pl === cur ? S.cruise : 0, on = pl === cur && S.ch.onStar;
        if (on) {
          var se = clamp((S.gt - S.ch.t0) / T.STAR_CATCH_MS, 0, 1), sIn = 1 - (1 - se) * (1 - se);
          pl.sx = charX() + (geo.flip ? 1 : -1) * (1 - sIn) * 150 * u;
          pl.sy = charY() + 6 * u + (1 - sIn) * 190 * u;
          fade = Math.min(1, se * 2.5);
        } else if (pl.sy != null) pl.sy += stepScroll;
        if (pl.sy == null) continue;
        ctx.globalAlpha = (0.5 + 0.3 * pulse) * fade * (0.35 + 0.65 * shine);
        ctx.drawImage(shine > 0.5 ? Art.spr.glowWarm : Art.spr.glow, pl.sx - w * 0.7, pl.sy - w * 0.36, w * 1.4, w * 0.8);
        ctx.save();
        ctx.translate(pl.sx, pl.sy);
        ctx.rotate(Math.cos(time * 2.4) * 0.06 * cr);
        if (shine < 1) { ctx.globalAlpha = fade * (1 - shine); ctx.drawImage(Art.spr.stepCloudy, -w / 2, -hh * 0.5, w, hh); }
        if (shine > 0) { ctx.globalAlpha = fade * shine; ctx.drawImage(spr, -w / 2, -hh * 0.5, w, hh); }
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
  // 雲に着地して待っている間に、雲ごと沈んだ量（px）
  function sinkOff() { return S.ch.mode === 'stand' ? S.sink * T.SINK_PX * geo.u : 0; }
  function charY() {
    return geo.foot - S.ch.y * geo.h - kickOff() + sinkOff();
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
    var u = geo.u, c = S.ch, A = Art.chara[charaId], i, p, q, dx, dy, d, seg = (6.5 + S.gear * 1.1) * u;
    var n = Math.max(4, Math.min(T.TAIL_MAX, Math.round((5 + S.gear * 3) * (1 - (1 - T.SINK_TAIL) * (c.mode === 'stand' ? S.sink : 0)))));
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
    var u = geo.u, n = tail.length, i, a, b, glowy = S.gear >= 3 || !!Art.chara[charaId].glowTail;
    if (n < 2) return;
    if (glowy) {
      var gk = S.gear >= 5 ? 1.7 : S.gear >= 4 ? 1.2 : 0.85, gspr = S.gear >= 5 ? Art.spr.glowWarm : Art.spr.glowMe;
      // 光の玉は1つおき（重ねすぎると、ぬりつぶす面積ばかり増えて重い）
      for (i = n - 1; i >= 1; i -= 2) {
        var s = (30 - i * 22 / n) * u * gk;
        ctx.globalAlpha = (S.gear >= 5 ? 0.8 : 0.62) * (1 - i / n) * T.GLOW_SCALE;
        ctx.drawImage(gspr, tail[i].x - s, tail[i].y - s, s * 2, s * 2);
      }
      ctx.globalAlpha = 1;
    }
    if (Art.chara[charaId].glowTail) return;        // ながれ星・ロケットは光の尾だけ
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
    if (!ghost && !A.noScarf) {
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
    if (S.ending > 0) { var ze = 1 - S.ending / T.LAST_JUMP_MS; zoom = 1 + 0.14 * (1 - (1 - ze) * (1 - ze)); }
    ctx.save();
    if (zoom !== 1) { ctx.translate(cx, cy - 40 * u); ctx.scale(zoom, zoom); ctx.translate(-cx, -(cy - 40 * u)); }
    Sky.far(dt, time);
    NB.ZoneFx.draw(dt, time, scrollPx);       // ゾーンのしかけ（にじ・わたり鳥・星座の線・オーロラ・大きな月）。足場とキャラクターより奥
    drawWaves();
    Sky.near(dt, time, scrollPx);
    var feverA = Sky.fever();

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
        // 雲が沈んでいる間：雲の切れはしが下へちぎれていく（沈むほど多い）
        if (S.sink > 0.12 && trailN % (S.sink > 0.6 ? 2 : 4) === 0) {
          Fx.dot(cx + (Math.random() - 0.5) * 150 * u, geo.foot + sinkOff() + (10 + Math.random() * 10) * u, { spr: 'dot', size: 12 + Math.random() * 8, life: 0.7, vx: (Math.random() - 0.5) * 30 * u, vy: (50 + Math.random() * 50) * u, alpha: 0.75, world: false });
        }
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
    Hud.labels();
    Hud.ruler();
    Hud.draw(dt);
    geo.charX = cx;
    geo.charY = cy - 40 * u;
  }

  // ------------------------------------------------------------------ 起こすエフェクト（game.js → ui.js から呼ばれる）

  var R = {
    geo: geo,
    init: function (canvas, o) {
      cv = canvas;
      ctx = cv.getContext('2d');
      Art = NB.Art; Fx = NB.Fx; T = NB.Tune; S = NB.Game.S; Hud = NB.Hud; Sky = NB.Sky;
      tx = o.tx;
      color = o.color;
      colorRgb = Art.rgb(color);
      charaId = o.chara;
      Hud.init({ ctx: ctx, geo: geo, tx: tx, color: color });
      Sky.init({ ctx: ctx, geo: geo });
      fit = KG.Platform.fitCanvas(cv, { maxDpr: 2, onResize: resize });
      window.addEventListener('resize', function () { if (fit.w) resize(fit.w, fit.h); });
    },
    relayout: function () { if (fit && fit.w) resize(fit.w, fit.h); },
    setChara: function (id) { if (Art.chara[id]) { charaId = id; tail.length = 0; } },
    charaId: function () { return charaId; },
    frame: frame,
    // キャラクターの画面上の位置（光の筋のゴール）。タイムアタックの間は、階段の上のキャラクター
    charPoint: function () {
      if (NB.Drill && NB.Drill.active()) return NB.DrillView.charPoint();
      return { x: geo.ox + charX(), y: geo.oy + charY() - 40 * geo.u };
    },
    // drillview.js・zonefx.js に貸す道具
    ctx: function () { return ctx; },
    dpr: function () { return fit.dpr; },
    chara: drawChara,
    fx: function () { drawWaves(); drawFx(); },

    // 正解の瞬間。演出の段は「しんそくかどうか」だけで決めない（ARCHITECTURE 12.2）：
    // 粒・輪の大きさはギア、とぶ星の数は問題の重さ（w）、ことばは しんそくの連続で変わる
    correct: function (o) {
      var u = geo.u, x = charX(), y = geo.foot - S.ch.y * geo.h, g = S.gear, heavy = clamp((o.w - 1) / 2, 0, 1);
      if (o.spring) {
        // ばね雲：空全体が光る
        Fx.flashSky(0.7, '255,244,200');
        Fx.wave('255,220,240');
        Fx.burst(x, y, { n: 34, speed: 620 * u, life: 0.9, size: 16, spr: 'star', g: 700 * u, spin: 8, dir: -Math.PI / 2, spread: 2.2 });
        Fx.ring(x, y, { r0: 20, r1: 260, life: 0.6, w: 10, color: '255,214,92', squash: 0.4 });
        Fx.ring(x, y, { r0: 10, r1: 170, life: 0.45, w: 8, color: '255,255,255', squash: 0.4 });
        Hud.banner(tx.spring + (o.bonus >= 1 ? ' +' + tx.meters(o.bonus) + 'm' : ''), 'spring', { life: 1.25 });
        var top = S.plats[S.plats.length - 2];
        if (top) top.pop = 1;
      } else if (o.step) {
        if (o.polished) {
          // くもり星をみがいた：雲がとんで、星が光る
          Fx.burst(x, y + 10 * u, { n: 10, speed: 300 * u, life: 0.6, size: 24, spr: 'dot', g: 200 * u, spread: TAU, alpha: 0.9 });
          Fx.burst(x, y, { n: 12, speed: 380 * u, life: 0.9, size: 14, spr: 'spark', g: 100 * u, spread: TAU });
          Fx.label(x + (geo.flip ? 185 : -185) * u, clamp(y + 20 * u, geo.gearY + 150 * u, geo.h - 110 * u), o.toSky ? tx.constel : tx.polished, { size: o.toSky ? 40 : 34, color: '#fff6c2', life: 1.2, vy: -18, big: true });
        }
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
      // 重い問題ほど、星が多くとぶ（軽い問題の しんそく と、重い問題の正解が同じ絵にならない）
      if (heavy > 0.15 && !o.spring && !o.step) Fx.burst(x, y - 10 * u, { n: Math.round(4 + 10 * heavy), speed: (300 + 200 * heavy) * u, life: 0.7, size: 13, spr: 'star', g: 600 * u, spin: 8, dir: -Math.PI / 2, spread: 2.4 });
      // ランチ連鎖：1手ごとに、足もとから光の輪がひろがる（最初の数手を、絵で「発射」にする）
      if (o.launch && !o.spring) Fx.ring(x, y + 4 * u, { r0: 16, r1: 90 + o.chainLen * 34, life: 0.42, w: 7, color: '255,236,150', squash: 0.36 });
      // ギアゲージへ粒が飛ぶ
      if (o.grains > 0.25) Fx.fly(x, y - 50 * u, geo.gearX, geo.gearY + 8 * u, Math.min(6, 1 + Math.round(o.grains * 2)), 'dotMe');
      // はやい！ 1.8びょう（軽い手・ミスのあとは出さない）。しんそくが続いたら、ことばと大きさが変わる
      if (o.rank && !o.item.light && !o.spring && !o.polished) {
        var st = o.rank === 'S' ? o.streak : 0, word = st >= 3 ? tx.rankStreak(st) : tx.rank[o.rank];
        var col = o.rank === 'S' ? (st >= 6 ? '#fff6c2' : '#ffe066') : o.rank === 'A' ? '#ffffff' : '#d6e4ff';
        var size = o.rank === 'S' ? 38 + Math.min(10, Math.max(0, st - 2) * 2) : 30;
        // キャラクターのすぐ横に出す（目はキャラクターか式にある。はなれた所に出しても読まれない）
        Fx.label(x + (geo.flip ? 185 : -185) * u, clamp(y + 74 * u, geo.gearY + 200 * u, geo.h - 60 * u), word, { size: size, color: col, sub: tx.secs(o.ms), life: 0.95, vy: -22, big: st >= 6 });
      }
      if (o.showAir && !o.spring) Hud.banner(tx.air, 'air', { life: 0.95 });
      if (o.over) Hud.pop('over');
      Hud.pop('alt');
      NB.ZoneFx.correct(o, x, y);
    },

    // くもり星が足もとに届いた（復習の問題）：なにが起きたかを、ひとこと
    cloudy: function () {
      Fx.label(charX() + (geo.flip ? 185 : -185) * geo.u, clamp(charY() - 10 * geo.u, geo.gearY + 150 * geo.u, geo.h - 110 * geo.u), tx.cloudy, { size: 32, color: '#dfe6ff', sub: tx.cloudySub, life: 1.5, vy: -10 });
    },
    // そらランクが上がった：空いっぱいに星がふる
    celebrate: function () {
      var u = geo.u, i;
      Fx.flashSky(0.6, '255,244,200');
      Fx.wave('255,236,150');
      for (i = 0; i < 4; i++) Fx.burst(geo.left + geo.vis * (0.15 + 0.23 * i), geo.h * 0.2, { n: 14, speed: 420 * u, life: 1.8, size: 18, spr: 'star', g: 360 * u, spin: 6, spread: TAU });
      Fx.ring(charX(), charY() - 40 * u, { r0: 30, r1: 360, life: 1, w: 12, color: '255,236,150', squash: 0.6, world: false });
    },

    landed: function (type) {
      var u = geo.u, x = charX(), y = type === 'star' ? charY() + 4 * u : geo.foot;
      Fx.ring(x, y + 8 * u, { r0: 24, r1: type === 'star' ? 130 : 96, life: 0.3, w: 6, squash: 0.32, color: type === 'star' ? '255,226,120' : '255,255,255', world: false });
      Fx.burst(x, y + 6 * u, { n: 6, speed: 150 * u, life: 0.35, size: 13, spr: 'dot', g: 0, dir: -Math.PI / 2, spread: 3.6, alpha: 0.8, world: false });
    },
    // 止まって減速した（ギア −1）：沈みきった雲がちぎれて、もとの高さへ浮きなおす
    stalled: function () {
      var u = geo.u, x = charX(), y = geo.foot + T.SINK_PX * u;
      Fx.burst(x, y, { n: 12, speed: 170 * u, life: 0.6, size: 22, spr: 'dot', g: 220 * u, dir: Math.PI / 2, spread: 2.6, alpha: 0.85, world: false });
      Fx.ring(x, y, { r0: 30, r1: 130, life: 0.4, w: 6, squash: 0.3, world: false });
    },

    gearUp: function (g, label) {
      Hud.pop('gear');
      Hud.banner(label, g >= 5 ? 'gold' : 'gear', { life: 1.0 });
    },
    banner: function (label, kind) { Hud.banner(label, kind); },
    lastJump: function (label) {
      var u = geo.u;
      Fx.flashSky(0.5, '255,244,200');
      Fx.burst(charX(), charY(), { n: 40, speed: 420 * u, life: 1.6, size: 16, spr: 'star', g: 260 * u, spin: 6, dir: -Math.PI / 2, spread: 3 });
      Fx.ring(charX(), charY(), { r0: 30, r1: 330, life: 0.9, w: 12, color: '255,236,150', squash: 0.42 });
      Hud.only(label);
    },
    // 結果から再発射：空が 0m まで一気に下りる（game.js が S.diving を立てる）。白くとばさず、うすい光だけ重ねる
    restart: function () { Fx.flashSky(0.3, '255,255,255'); tail.length = 0; },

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
