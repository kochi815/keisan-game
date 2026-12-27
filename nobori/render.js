/*
 * ほしのぼり — 空の Canvas を描く（足場・エフェクト）。1フレームの順番もここ。
 * 空と遠くの層（空の色・太陽・星・雲のパララックス・町・ながれ星モードの空・風）は sky.js、ゾーンの見ものは zonefx.js、
 * 計算が空に描くもの（星座さがし・流星ダッシュの しめ）と 回ごとの空の ちがいは skyshow.js、
 * キャラクター・マフラー・光の弧は renderchara.js、タイトルの絵は rendertitle.js、
 * 上に重ねる表示（時計の月・高度・ギア・ことば・高度ものさし）は hud.js。
 * ロジックは game.js / frame.js（NB.Game.S を読むだけ）。部品は art*.js、エフェクトの状態は fx.js。
 *
 * 座標：Canvas の CSS px。u = 1024×768 での 1px。キャラクターは定位置（式バーのすぐ横）にいて、世界のほうが下へ流れる。
 * 式バーとテンキー（DOM）の上には何も描かない。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var TAU = Math.PI * 2;

  var cv, fit, Art, Fx, T, S, tx, Hud, Sky, RC;
  var geo = { w: 0, h: 0, u: 1, vis: 0, flip: false, cx: 0, foot: 0, ppm: 7, hudX: 0, gearX: 0, gearY: 0, left: 0 };
  // renderchara.js / rendertitle.js と分け合うもの（ctx は、タイトルの絵を描く間だけ別の canvas にさしかわる）
  var E = { ctx: null, geo: geo, color: '#ff6b9a', charaId: 'usagi', time: 0 };
  var ctx;
  var trailAcc = 0, trailN = 0;
  var stepScroll = 0;            // この1フレームで世界が下へ流れた px（はなれた星の足場を流す）

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  var found = null;              // はじめて会った図鑑のなかま { id, t }（空を横切って、キャラクターのそばへ来る）
  var sky = null;                // こくふくした星が空へのぼって、星座の線につながる { t, x, y, text }
  var drop = 0;                  // ラストジャンプ：足場の雲が、画面の下へ見えなくなるまで流れた度合い（0〜1）。結果のカードと同時に もどってくる
  var down = 0;                  // 結果の画面で、足場を下げた度合い（0〜1）。カードの行がふえても、キャラクターの顔にかからない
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
    if (NB.RenderTitle) NB.RenderTitle.redraw();
  }

  // ------------------------------------------------------------------ 足場

  function platSprite(type, alt) {
    if (type === 'spring') return Art.spr.platSpring;
    var set = Art.cloudSet(Sky.zoneId(alt));
    return set === 'dusk' ? Art.spr.platDusk : set === 'night' ? Art.spr.platNight : Art.spr.platCloud;
  }
  // そのゾーンの雲のかけら（ふみきり・着地ではじける）
  function puffName() {
    var set = Art.cloudSet(Sky.zoneId(S.camAlt));
    return set === 'dusk' ? 'puffDusk' : set === 'night' ? 'puffNight' : 'puff';
  }

  function drawPlats() {
    var u = geo.u, i, pl, y, spr, w, hh, dy, cur = S.plats[S.plats.length - 1], time = E.time;
    for (i = 0; i < S.plats.length; i++) {
      pl = S.plats[i];
      y = geo.foot - (pl.alt - S.camAlt) * geo.ppm + drop * drop * geo.h * 0.62;
      // はなれた足場はすぐ消える（1回の高さが小さいと、雲がはしごのように重なって見えるため）
      var fade = pl === cur ? 1 : clamp(1 - (S.gt - (pl.leftGt || S.gt)) / (pl.type === 'star' ? 700 : 380), 0, 1);
      if (fade <= 0) continue;
      if (pl.type !== 'star' && (y > geo.h + 80 * u || y < -120 * u)) continue;
      ctx.globalAlpha = fade;
      dy = Math.sin(pl.dip * Math.PI) * 8 * u;                       // 着地で 8px 沈んで戻る
      var bob = Math.sin(time * 1.6 + i * 2.1) * 2.5 * u;
      var px = geo.cx + (pl.dx || 0) * u;
      // 時間の圧つきの問題で待っている間：雲が少しずつ沈み、こきざみにゆれる（時間が絵で減る）
      if (pl === cur && S.sink > 0) { dy += RC.sinkOff(); px += Math.sin(time * 17) * 2.2 * u * S.sink; bob *= 1 - S.sink; }
      if (pl.type === 'star') {
        // ふみきり星は世界に置かず、キャラクターの足もとについて飛ぶ（下から飛んできて受けとめ、波にのるようにゆれる）。
        // 跳びたったあとは、その場に残って世界といっしょに流れる
        spr = Art.spr.stepStar; w = spr.w * u; hh = spr.h * u;
        // くもり星（復習の問題）：くもった星として飛んでくる。みがかれると 0.25 秒で金色にかわる
        var shine = !pl.cloudy ? 1 : pl.polishGt ? clamp((S.gt - pl.polishGt) / 250, 0, 1) : 0;
        var pulse = 0.5 + 0.5 * Math.sin(time * 3.2), cr = pl === cur ? S.cruise : 0, on = pl === cur && S.ch.onStar;
        if (on) {
          var se = clamp((S.gt - S.ch.t0) / T.STAR_CATCH_MS, 0, 1), sIn = 1 - (1 - se) * (1 - se);
          pl.sx = RC.charX() + (geo.flip ? 1 : -1) * (1 - sIn) * 150 * u;
          pl.sy = RC.charY() + 6 * u + (1 - sIn) * 190 * u;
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

  // ------------------------------------------------------------------ エフェクト

  function drawFx() {
    var u = geo.u, i, p, a, s, spr;
    var ps = Fx.parts;
    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      if (p.t < 0) continue;
      a = 1 - p.t / p.life;
      spr = Art.spr[p.spr] || Art.spr.dot;
      s = p.size * u * (p.to ? 1 : p.grow ? 0.7 + 0.6 * (1 - a) : 0.5 + 0.5 * a);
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

  // 色の波（ギアアップ・ゾーン・ばね雲）：下から上へ、明るい線と色の面がぬりかわっていく
  function darkSky() { return S.zoneIdx >= 3 || (S.zones.sky[S.skyIdx] || {}).id === 'twilight'; }
  var NIGHT_FLASH = '185,160,255';       // 夜の空の光（うすむらさき。青い空に金色を足すと、やはり灰色になる。金色は、とぶ星と輪が受け持つ）
  function drawWaves() {
    var i, wv, a, w = geo.w, h = geo.h, band = h * 0.5;
    // 夜の空（星空・オーロラ・月）では「光を足す」重ね方にする。クリーム色をふつうに重ねると むらさきの空が灰色ににごり、
    // いちばん気持ちいい所（ばね雲・ギア5・ラストジャンプ）が くすんで見えた
    // （夕やけの後半の「夕ぐれ」も、赤むらさきなので同じ）
    var night = (S.scene === 'play' || S.scene === 'result') && darkSky();
    for (i = 0; i < Fx.waves.length; i++) {
      wv = Fx.waves[i];
      if (wv.t < 0) continue;
      a = wv.t / wv.life;
      var y = h + band * 0.2 - (h + band * 1.2) * a;
      if (night) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (night ? 0.45 : 0.8) * (1 - a * 0.5);
      ctx.drawImage(Art.spr.wave, 0, 0, Art.spr.wave.width, Art.spr.wave.height, 0, y - band / 2, w, band);
      ctx.globalAlpha = 0.2 * (1 - a);
      ctx.fillStyle = 'rgb(' + wv.color + ')';
      ctx.fillRect(0, y, w, h - y);
    }
    if (Fx.flash.a > 0) {
      if (night) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.85, Fx.flash.a) * (night ? 0.6 : 1);
      ctx.fillStyle = 'rgb(' + (night ? NIGHT_FLASH : Fx.flash.color) + ')';
      ctx.fillRect(0, 0, w, h);
    }
    if (night) ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // こぼれる光（考えている間も、絵を止めない）
  function emitTrail(dt, cx, cy) {
    var u = geo.u, c = S.ch, dir = geo.flip ? 1 : -1;
    trailAcc += dt;
    if (S.scene !== 'play' || trailAcc <= 0.05) return;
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
      var tp = RC.tailEnd();
      if (tp && S.gear >= 3 && trailN % 4 === 0) Fx.dot(tp.x, tp.y, { spr: 'dotMe', size: 8, life: 0.5, vx: dir * 40 * u, vy: 30 * u, alpha: 0.7, world: false });
      if (trailN % 5 === 0) Fx.dot(cx + (Math.random() - 0.5) * 170 * u, geo.foot + (8 + Math.random() * 14) * u, { spr: trailN % 10 ? 'dot' : 'spark', size: 6 + Math.random() * 4, life: 0.9 + Math.random() * 0.5, vx: dir * 14 * u, vy: -(34 + Math.random() * 30) * u, alpha: 0.65, world: false });
      // 雲が沈んでいる間：雲の切れはしが下へちぎれていく（沈むほど多い）
      if (S.sink > 0.12 && trailN % (S.sink > 0.6 ? 2 : 4) === 0) {
        Fx.dot(cx + (Math.random() - 0.5) * 150 * u, geo.foot + RC.sinkOff() + (10 + Math.random() * 10) * u, { spr: puffName(), size: 13 + Math.random() * 8, life: 0.7, vx: (Math.random() - 0.5) * 30 * u, vy: (50 + Math.random() * 50) * u, alpha: 0.85, world: false });
      }
      // ギアの粒がへっている間：ためた光が体からこぼれて後ろへ流れていく（時間が、数字でなく絵で見える）
      if (S.item && S.item.timed && !S.clockStopped && !S.over && S.grains > 0 && NB.Game.grainsNow() < S.grains && trailN % 3 === 0) {
        Fx.dot(cx + (Math.random() - 0.5) * 36 * u, cy - (30 + Math.random() * 50) * u, { spr: trailN % 2 ? 'starSmall' : 'spark', size: 11 + Math.random() * 6, life: 0.8, vx: dir * (90 + Math.random() * 80) * u, vy: (20 + Math.random() * 70) * u, alpha: 0.9, world: false });
      }
    }
  }

  // はじめて会ったなかま：空の外がわから飛んできて、しばらくいっしょに飛び、上へぬけていく（2.6 秒。遊びの じゃまをしない大きさ）
  function drawFound(dt) {
    if (!found) return;
    found.t += dt;
    var L0 = 2.6, t = found.t, u = geo.u, spr = Art.zoo[found.id];
    if (t >= L0 || !spr) { found = null; return; }
    var dir = geo.flip ? 1 : -1, a = clamp(t / 0.55, 0, 1), e = 1 - (1 - a) * (1 - a), out = clamp((t - 2.0) / 0.6, 0, 1);
    var x = geo.cx + dir * (235 * u + (1 - e) * 420 * u), y = geo.foot - 175 * u + Math.sin(t * 5) * 9 * u - out * out * 260 * u;
    var s = 104 * u * (t < 0.7 ? 0.7 + 0.3 * e : 1 + 0.05 * Math.sin(t * 6));
    ctx.globalAlpha = (0.65 + 0.2 * Math.sin(t * 8)) * (1 - out);
    ctx.drawImage(Art.spr.glowWarm, x - s, y - s, s * 2, s * 2);
    ctx.globalAlpha = 1 - out;
    ctx.drawImage(spr, x - s / 2, y - s / 2, s, s);
    ctx.globalAlpha = 1;
  }

  // にがてを こくふくした：足もとの星が空へのぼり、星座の線につながる（1.5 秒。入力は止めない）
  var CONSTEL_TO = [[-0.12, 0.05], [-0.05, -0.05], [0.05, -0.02], [0.12, -0.09], [0.2, 0.0]];
  function drawToSky(dt) {
    if (!sky) return;
    sky.t += dt;
    var t = sky.t, u = geo.u, i;
    if (t >= 1.7) { sky = null; return; }
    var cx = geo.left + geo.vis * (geo.flip ? 0.64 : 0.36), cy = geo.h * 0.38, up = clamp(t / 0.5, 0, 1), e = 1 - (1 - up) * (1 - up), fade = clamp((1.7 - t) / 0.35, 0, 1);
    function pt(i) { return { x: cx + CONSTEL_TO[i][0] * geo.vis, y: cy + CONSTEL_TO[i][1] * geo.h }; }
    // 線は、星が着いてから1本ずつのびる
    ctx.strokeStyle = 'rgba(255,240,170,0.95)';
    ctx.lineWidth = 3 * u;
    ctx.lineCap = 'round';
    ctx.globalAlpha = fade;
    for (i = 0; i < 4; i++) {
      var k = clamp((t - 0.5 - Math.abs(i - 1.5) * 0.1) / 0.18, 0, 1), a = pt(i < 2 ? i + 1 : i), b = pt(i < 2 ? i : i + 1);
      if (k <= 0) continue;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k); ctx.stroke();
    }
    for (i = 0; i < 5; i++) {
      var p = pt(i), on = i === 2 ? 1 : clamp((t - 0.62 - Math.abs(i - 2) * 0.1) / 0.15, 0, 1), s = (i === 2 ? 50 + 8 * Math.sin(t * 12) : 26) * u;
      if (i === 2) { p.x = sky.x + (p.x - sky.x) * e; p.y = sky.y + (p.y - sky.y) * e; }
      ctx.globalAlpha = fade * on * 0.7;
      ctx.drawImage(Art.spr.glowWarm, p.x - s, p.y - s, s * 2, s * 2);
      ctx.globalAlpha = fade * on;
      ctx.drawImage(Art.spr.star, p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  // ラストジャンプ：キャラクターの後ろで、大きな光の輪がひらいて回る（夜の空では「足す」重ね方。空の色をぬりつぶさない）
  function drawLastLight(cx, cy, time) {
    var u = geo.u, k = 1 - S.ending / T.LAST_JUMP_MS, a = Math.sin(Math.PI * Math.pow(clamp(k, 0, 1), 0.7)), night = darkSky(), r = (300 + 420 * (1 - (1 - k) * (1 - k))) * u;
    ctx.save();
    ctx.translate(cx, cy - 50 * u);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (night ? 0.42 : 0.5) * a;
    ctx.drawImage(night ? Art.spr.glow : Art.spr.glowWarm, -r, -r, r * 2, r * 2);        // 夜の空に黄色を足すと にごるので、白い光で
    ctx.rotate(time * 0.8);
    ctx.globalAlpha = (night ? 0.6 : 0.75) * a;
    ctx.drawImage(Art.spr.rays, -r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
    ctx.restore();
  }

  // ------------------------------------------------------------------ 1フレーム

  function frame(dt) {
    if (!geo.w) return;
    var u = geo.u, c = S.ch, fdt = dt * S.slow;
    E.time += dt;
    var time = E.time;
    var wantDown = S.scene === 'result' && !(S.ending > 0) ? 1 : 0;
    down += (wantDown - down) * (1 - Math.exp(-dt * 9));
    if (Math.abs(wantDown - down) < 0.004) down = wantDown;
    drop = S.ending > 0 ? Math.min(1, drop + dt * 1.9) : drop * Math.exp(-dt * 11);
    if (drop < 0.004) drop = 0;
    geo.foot = geo.h * 0.6 + down * T.RESULT_FOOT_PX * u;
    var scrollPx = (S.scrollM || 0) * geo.ppm;
    Fx.update(fdt, scrollPx, dt);
    RC.update(dt, scrollPx);
    stepScroll = scrollPx;
    var cx = RC.charX(), cy = RC.charY();

    ctx.setTransform(fit.dpr, 0, 0, fit.dpr, 0, 0);
    // ラストジャンプ：スローモーションのあいだ、キャラクターへゆっくり寄る（ゆれは使わない）
    var zoom = 1;
    if (S.ending > 0) { var ze = 1 - S.ending / T.LAST_JUMP_MS; zoom = 1 + T.LAST_JUMP_ZOOM * (1 - (1 - ze) * (1 - ze) * (1 - ze)); }
    ctx.save();
    if (zoom !== 1) { ctx.translate(cx, cy - 40 * u); ctx.scale(zoom, zoom); ctx.translate(-cx, -(cy - 40 * u)); }
    // 奥から：空・太陽・星 → 月・オーロラ → 雲・雲の海・町 → にじ・星座の道・わたり鳥 → 色の波 → 空のつぶ・風
    Sky.far(dt, time);
    NB.ZoneFx.back(dt, time);
    Sky.mid(dt, time);
    NB.SkyShow.look(dt, time);
    NB.ZoneFx.draw(dt, time);
    drawWaves();
    if (S.ending > 0) drawLastLight(cx, cy, time);
    Sky.near(dt, time, scrollPx);
    var feverA = Sky.fever();

    // ゴースト（近いときだけ空にも出す）
    // 式バーの側にならぶ（反対の側には、正解のひとことが出る。重ねない）
    var gx = geo.cx + (geo.flip ? -112 : 112) * u;
    if (S.ghost && (S.scene === 'play' || S.scene === 'pause')) {
      var gy = geo.foot - (S.ghostAlt - S.camAlt) * geo.ppm;
      if (gy > -60 * u && gy < geo.h + 90 * u) {
        ctx.globalAlpha = 0.3;
        ctx.drawImage(Art.spr.glow, gx - 60 * u, gy - 100 * u, 120 * u, 120 * u);
        RC.chara(gx, gy, 0.38, true);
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
    RC.shadow();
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
    emitTrail(dt, cx, cy);
    RC.arc();
    RC.tail();
    // 打っている間は、首もと（マフラーの付け根）が光る
    if (c.crouch > 0.05) {
      var np = RC.neckPoint(), gs = (46 + 30 * c.crouch) * u;
      ctx.globalAlpha = 0.55 * c.crouch;
      ctx.drawImage(Art.spr.glowMe, np.x - gs, np.y - gs, gs * 2, gs * 2);
      ctx.globalAlpha = 1;
    }
    RC.charge(cy, false);
    RC.chara(cx, cy, 1, false);
    RC.charge(cy, true);
    ctx.restore();
    NB.SkyShow.draw(dt, time);
    drawFx();
    drawFound(dt);
    drawToSky(dt);
    ctx.restore();
    // ラストスパート：空の下のふちが金色に脈打つ（「かせぎ時」が、式を見ていても目のはしで分かる。延長フライトのあかね色と同じしくみ）
    if (S.phase === 'spurt' && S.scene === 'play' && !(feverA > 0.3 && Sky.dayFog())) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.34 + 0.2 * Math.sin(time * 9);
      ctx.drawImage(Art.spr.goldFog, 0, 0, 8, 128, 0, geo.h * 0.66, geo.w, geo.h * 0.34);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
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
      // すきとおらない紙にする（毎フレーム、空の背景で全面をぬるので。ブラウザがページと重ねる手間がへる）
      ctx = E.ctx = cv.getContext('2d', { alpha: false });
      Art = NB.Art; Fx = NB.Fx; T = NB.Tune; S = NB.Game.S; Hud = NB.Hud; Sky = NB.Sky; RC = NB.RenderChara;
      tx = o.tx;
      E.color = o.color;
      E.charaId = o.chara;
      RC.init(E);
      Hud.init({ ctx: ctx, geo: geo, tx: tx, color: E.color });
      Sky.init({ ctx: ctx, geo: geo });
      NB.SkyShow.init({ ctx: ctx, geo: geo, tx: tx });
      fit = KG.Platform.fitCanvas(cv, { maxDpr: 2, onResize: resize });
      window.addEventListener('resize', function () { if (fit.w) resize(fit.w, fit.h); });
    },
    relayout: function () { if (fit && fit.w) resize(fit.w, fit.h); },
    setChara: function (id) { if (Art.chara[id]) { E.charaId = id; RC.reset(); if (NB.RenderTitle) NB.RenderTitle.redraw(); } },
    charaId: function () { return E.charaId; },
    frame: frame,
    // キャラクターの画面上の位置（光の筋のゴール）。タイムアタックの間は、階段の上のキャラクター
    charPoint: function () {
      if (NB.Drill && NB.Drill.active()) return NB.DrillView.charPoint();
      return { x: geo.ox + RC.charX(), y: geo.oy + RC.charY() - 40 * geo.u };
    },
    // drillview.js・zonefx.js・rendertitle.js に貸す道具
    env: E,
    ctx: function () { return ctx; },
    dpr: function () { return fit.dpr; },
    chara: function (x, y, alpha, ghost, pose) { RC.chara(x, y, alpha, ghost, pose); },
    fx: function () { drawWaves(); drawFx(); },
    puffName: puffName,

    // 正解の瞬間。演出の段は「しんそくかどうか」だけで決めない（ARCHITECTURE 12.2）：
    // 粒・輪の大きさはギア、とぶ星の数は問題の重さ（w）、ことばは しんそくの連続で変わる
    correct: function (o) {
      var u = geo.u, x = RC.charX(), y = geo.foot - S.ch.y * geo.h, g = S.gear, heavy = clamp((o.w - 1) / 2, 0, 1), pf = puffName();
      if (o.spring) {
        // ばね雲：空全体が光る
        Fx.flashSky(0.7, '255,244,200');
        Fx.wave('255,220,240');
        Fx.burst(x, y, { n: 34, speed: 620 * u, life: 0.9, size: 16, spr: 'star', g: 700 * u, spin: 8, dir: -Math.PI / 2, spread: 2.2 });
        Fx.burst(x, y + 6 * u, { n: 10, speed: 300 * u, life: 0.6, size: 26, spr: 'puff', g: 80 * u, dir: -Math.PI / 2, spread: 3.6, alpha: 0.95, grow: true });
        Fx.ring(x, y, { r0: 20, r1: 260, life: 0.6, w: 10, color: '255,214,92', squash: 0.4 });
        Fx.ring(x, y, { r0: 10, r1: 170, life: 0.45, w: 8, color: '255,255,255', squash: 0.4 });
        Hud.banner(tx.spring + (o.bonus >= 1 ? ' +' + tx.meters(o.bonus) + 'm' : ''), 'spring', { life: 1.25 });
        var top = S.plats[S.plats.length - 2];
        if (top) top.pop = 1;
      } else if (o.step) {
        if (o.polished) {
          // くもり星をみがいた：雲がとんで、星が光る
          Fx.burst(x, y + 10 * u, { n: 10, speed: 300 * u, life: 0.6, size: 24, spr: 'puff', g: 200 * u, spread: TAU, alpha: 0.9, grow: true });
          Fx.burst(x, y, { n: 12, speed: 380 * u, life: 0.9, size: 14, spr: 'spark', g: 100 * u, spread: TAU });
          if (o.toSky) sky = { t: 0, x: x, y: y };
          // こくふくした式は、名前（式）も出す。次の式がもう出ていて目は式バーにあるので、長めに残す
          Fx.label(x + (geo.flip ? 185 : -185) * u, clamp(y + 20 * u, geo.gearY + 150 * u, geo.h - 110 * u), o.toSky ? tx.constel : tx.polished, { size: o.toSky ? 40 : 34, color: '#fff6c2', sub: o.toSky ? o.text : '', life: o.toSky ? 2 : 1.2, vy: o.toSky ? -8 : -18, big: true, slot: 'rank' });
        }
        Fx.flashSky(0.35, '255,255,255');
        Fx.burst(x, y, { n: 24, speed: 520 * u, life: 0.8, size: 15, spr: 'star', g: 600 * u, spin: 8, dir: -Math.PI / 2, spread: 2.6 });
        Fx.ring(x, y, { r0: 20, r1: 220, life: 0.55, w: 9, color: '255,214,92', squash: 0.42 });
        NB.Game.S.rainbowAt = { alt: S.camAlt, t: E.time };
        // 考えている間に ふえた輪のぶんだけ、大きくはじける（高さと音は変えない）
        var wait = NB.SkyShow.stage(o.waited || 0), wi;
        for (wi = 0; wi < wait; wi++) Fx.ring(x, y - 10 * u, { r0: 40, r1: 290 + 80 * wi, life: 0.65 + 0.12 * wi, w: 9, color: ['255,224,102', '255,208,236', '191,240,255'][wi], squash: 0.5 });
        if (wait) Fx.burst(x, y - 10 * u, { n: 9 * wait, speed: 560 * u, life: 1, size: 16, spr: 'star', g: 420 * u, spin: 8, spread: TAU });
      } else if (o.inAir) {
        // くうちゅうジャンプ：小さな星をける
        Fx.burst(x, y + 4 * u, { n: 1, speed: 120 * u, life: 0.55, size: 20, spr: 'star', g: 900 * u, dir: Math.PI / 2, spread: 0.6, spin: 10 });
        Fx.burst(x, y, { n: 5 + g, speed: 260 * u, life: 0.4, size: 11, spr: 'spark', g: 300 * u, dir: Math.PI / 2, spread: 2.4 });
        Fx.ring(x, y + 2 * u, { r0: 8, r1: 46 + g * 6, life: 0.28, w: 5, squash: 0.4 });
      } else {
        // 足もとの雲が輪になってはじける（雲のかけらが左右へとぶ）
        Fx.ring(x, y + 6 * u, { r0: 30, r1: 120 + g * 10, life: 0.38, w: 8, squash: 0.36 });
        Fx.burst(x, y + 6 * u, { n: 8, speed: 260 * u, life: 0.5, size: 22, spr: pf, g: 60 * u, dir: -Math.PI / 2, spread: 3.7, alpha: 0.95, grow: true });
      }
      // 光の粒の尾（ギア×8 個）
      if (!o.item.light) Fx.burst(x, y - 20 * u, { n: g * 8, speed: (200 + g * 60) * u, life: 0.55 + g * 0.05, size: 12 + g, spr: g >= 4 ? 'spark' : 'dotMe', g: 500 * u, dir: Math.PI / 2, spread: 1.5 });
      // 重い問題ほど、星が多くとぶ（軽い問題の しんそく と、重い問題の正解が同じ絵にならない）
      if (heavy > 0.15 && !o.spring && !o.step) Fx.burst(x, y - 10 * u, { n: Math.round(4 + 10 * heavy), speed: (300 + 200 * heavy) * u, life: 0.7, size: 13, spr: 'star', g: 600 * u, spin: 8, dir: -Math.PI / 2, spread: 2.4 });
      // ランチ連鎖：1手ごとに、足もとから光の輪がひろがる（最初の数手を、絵で「発射」にする）
      if (o.launch && !o.spring) Fx.ring(x, y + 4 * u, { r0: 16, r1: 90 + o.chainLen * 34, life: 0.42, w: 7, color: '255,236,150', squash: 0.36 });
      // ギアゲージへ粒が飛ぶ
      if (o.grains > 0.25) Fx.fly(x, y - 50 * u, geo.gearX, geo.gearY + 8 * u, Math.min(6, 1 + Math.round(o.grains * 2)), 'dotMe');
      // ひとこと（軽い手・ミスのあとは出さない）。しんそく（S）は速い子だと8〜9割なので、毎回は言わない：
      // 続いた数の節目（WORD_STREAKS）・続きはじめ・自分のいちばん速い記録のときだけ ことばを出し、ほかの S は秒数だけを小さく。
      // 4 秒以上かかった S は「いつもより はやい！」（6.7 秒の「神速」は、うそに聞こえる）
      if (o.rank && !o.item.light && !o.spring && !o.polished) {
        var st = o.rank === 'S' ? o.streak : 0, mile = st >= 3 && T.WORD_STREAKS.indexOf(st) >= 0, own = o.rank === 'S' && o.ms > T.OWN_FAST_MS;
        var say = o.rank !== 'S' || mile || st <= 1 || o.pb || o.step;      // ふみきり星（じっくり考えた1問）は、いつも ことばで受けとめる
        var word = !say ? tx.secs(o.ms) : own ? tx.rankOwn : mile ? tx.rankStreak(st) : tx.rank[o.rank === 'A' && o.ms > T.OWN_FAST_MS ? 'B' : o.rank];     // 8 秒かかった1問に「はやい！」とは言わない
        var col = o.rank === 'S' ? (mile ? '#fff6c2' : '#ffe066') : o.rank === 'A' ? '#ffffff' : '#d6e4ff';
        var size = !say ? 27 : mile ? 40 + Math.min(8, st / 2) : own ? (o.step ? 36 : 31) : o.rank === 'S' ? 37 : 30;
        // キャラクターのすぐ横に出す（目はキャラクターか式にある。はなれた所に出しても読まれない）。
        // 前のひとことが残っていたら、さしかえる（2つが重なって読めなくなるので）
        Fx.label(x + (geo.flip ? 185 : -185) * u, clamp(y + 74 * u, geo.gearY + 200 * u, geo.h - 60 * u), word, { size: size, color: col, sub: say ? tx.secs(o.ms) : '', life: say ? 0.95 : 0.75, vy: -22, big: mile, slot: 'rank' });
        // 節目の回は、星もふえる
        if (mile) {
          Fx.burst(x, y - 20 * u, { n: 10 + Math.min(20, st), speed: 480 * u, life: 0.9, size: 16, spr: 'star', g: 500 * u, spin: 8, spread: TAU });
          Fx.ring(x, y - 30 * u, { r0: 20, r1: 190, life: 0.5, w: 8, color: '255,236,150', squash: 0.8 });
        }
      }
      if (o.showAir && !o.spring) Hud.banner(tx.air, 'air', { life: 0.95 });
      if (o.item.dash && o.clean) NB.SkyShow.dashHit();
      if (o.over) Hud.pop('over');
      Hud.pop('alt');
      NB.ZoneFx.correct(o, x, y);
    },

    // くもり星が足もとに届いた（復習の問題）：なにが起きたかを、ひとこと
    cloudy: function () {
      // 「せいざに なった！」（こくふく）を見せている間は、言わない（つぎの問題も くもり星だと、0.25 秒で「くもりぼし！」に おきかわって読めなかった）
      if (sky || Hud.busy()) return;          // 大きなことば（「ゆうやけに とうちゃく！」など）が出ている間も
      Fx.label(RC.charX() + (geo.flip ? 185 : -185) * geo.u, clamp(RC.charY() - 10 * geo.u, geo.gearY + 150 * geo.u, geo.h - 110 * geo.u), tx.cloudy, { size: 32, color: '#dfe6ff', sub: tx.cloudySub, life: 1.5, vy: -10, slot: 'rank' });
    },
    // そらランクが上がった：空いっぱいに星がふる
    celebrate: function () {
      var u = geo.u, i;
      Fx.flashSky(0.6, '255,244,200');
      Fx.wave('255,236,150');
      for (i = 0; i < 4; i++) Fx.burst(geo.left + geo.vis * (0.15 + 0.23 * i), geo.h * 0.2, { n: 14, speed: 420 * u, life: 1.8, size: 18, spr: 'star', g: 360 * u, spin: 6, spread: TAU });
      Fx.ring(RC.charX(), RC.charY() - 40 * u, { r0: 30, r1: 360, life: 1, w: 12, color: '255,236,150', squash: 0.6, world: false });
    },

    landed: function (type) {
      var u = geo.u, x = RC.charX(), y = type === 'star' ? RC.charY() + 4 * u : geo.foot;
      Fx.ring(x, y + 8 * u, { r0: 24, r1: type === 'star' ? 130 : 96, life: 0.3, w: 6, squash: 0.32, color: type === 'star' ? '255,226,120' : '255,255,255', world: false });
      Fx.burst(x, y + 8 * u, { n: 6, speed: 170 * u, life: 0.4, size: type === 'star' ? 13 : 18, spr: type === 'star' ? 'spark' : puffName(), g: 0, dir: -Math.PI / 2, spread: 3.8, alpha: 0.9, world: false, grow: type !== 'star' });
    },
    // 止まって減速した（ギア −1）：沈みきった雲がちぎれて、もとの高さへ浮きなおす
    stalled: function () {
      var u = geo.u, x = RC.charX(), y = geo.foot + T.SINK_PX * u;
      Fx.burst(x, y, { n: 12, speed: 170 * u, life: 0.6, size: 22, spr: puffName(), g: 220 * u, dir: Math.PI / 2, spread: 2.6, alpha: 0.9, world: false });
      Fx.ring(x, y, { r0: 30, r1: 130, life: 0.4, w: 6, squash: 0.3, world: false });
    },

    gearUp: function (g, label) {
      Hud.pop('gear');
      Hud.banner(label, g >= 5 ? 'fever' : 'gear', { life: 1.0 });
    },
    banner: function (label, kind) { Hud.banner(label, kind); },
    // きれいに答えた：星座の星がともる／流星ダッシュの組が終わった（skyshow.js）
    star: function (con, r) { NB.SkyShow.star(con, r, RC.charX(), RC.charY()); },
    starShow: function (con) { NB.SkyShow.starShow(con); },
    dashEnd: function (hit, clean, big) { NB.SkyShow.dashEnd(hit, clean, big); },
    // ラストジャンプ：高度の数字は動かさず、金色の「+43m つきまでの たびへ」を ことばの下に出す。1プレイでいちばん大きいジャンプに見せる：
    // ばね雲と同じ 空全体の光 ＋ 色の波を2回 ＋ キャラクターの後ろの光の輪、足場の雲は下へ見えなくなるまで流れる。星はキャラクターにかからないよう下へ とぶ。
    // best（勝った回・新記録の回）は、もう1段：波をもう1回・左右で星がはじける
    lastJump: function (label, sub, best) {
      var u = geo.u, x = RC.charX(), y = RC.charY(), i;
      Fx.flashSky(0.75, '255,244,200');
      Fx.wave('255,220,240');
      Fx.wave('255,236,150', 0.3);
      Fx.burst(x, y + 14 * u, { n: 44, speed: 560 * u, life: 1.5, size: 17, spr: 'star', g: 420 * u, spin: 7, dir: Math.PI / 2, spread: 2.5 });
      Fx.burst(x, y + 6 * u, { n: 12, speed: 320 * u, life: 0.9, size: 28, spr: puffName(), g: 80 * u, dir: Math.PI / 2, spread: 2.8, alpha: 0.95, grow: true });
      Fx.ring(x, y, { r0: 30, r1: 360, life: 0.6, w: 14, color: '255,236,150', squash: 0.42 });
      Fx.ring(x, y, { r0: 14, r1: 240, life: 0.45, w: 9, color: '255,255,255', squash: 0.42 });
      if (best) {
        Fx.wave('190,255,220', 0.62);
        for (i = 0; i < 2; i++) Fx.burst(geo.left + geo.vis * (i ? 0.78 : 0.2), geo.h * 0.3, { n: 22, speed: 560 * u, life: 1.6, size: 18, spr: 'star', g: 300 * u, spin: 6, spread: TAU, world: false });
        Fx.ring(x, y - 40 * u, { r0: 40, r1: 520, life: 0.8, w: 14, color: '190,255,220', squash: 0.8 });
      }
      Hud.only(label, sub);
    },
    // 結果から再発射：空が 0m まで一気に下りる（game.js が S.diving を立てる）。白くとばさず、うすい光だけ重ねる
    restart: function () { Fx.flashSky(0.3, '255,255,255'); drop = 0; found = null; sky = null; RC.reset(); },
    // はじめて会った図鑑のなかまが、空にあらわれる
    found: function (id) { found = { id: id, t: 0 }; },

    // タイトルの絵（rendertitle.js）
    portrait: function (canvas, id) { if (NB.RenderTitle) NB.RenderTitle.draw(canvas, id || E.charaId); },
  };

  NB.Render = R;
})();
