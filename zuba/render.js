/*
 * ズバッと！ほしがえし — 戦場を描く（Canvas）。状態は ZB.Field / ZB.Fx / ZB.Game.hud を読むだけで、変えない。
 * 毎フレームやるのは drawImage と少しの線だけ（グラデーション生成・shadowBlur・getImageData は使わない）。
 * 画面のゆれは戦場の絵にだけかける。文字（スタンプ・のぼり）と HUD はゆらさない。HUD は render-hud.js。
 * 背景の絵（山と地面）は、画面の大きさかステージの配色が変わったときにだけ作り直す。解像度の自動調整（KG.Platform）で
 * 内部解像度だけが変わったときは、まとめ用の1枚を取り直すだけ（作り直しに 25ms かかっていたのを、数 ms に）。
 * 重い準備（次のステージの背景・武将の絵）は R.later(fn) に積むと、1フレームに1つずつ済ませる。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var Tune = ZB.Tune, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field;
  var R = (ZB.Render = {});
  var INK = ZB.Ink;
  var ctx = null, cv = null;
  var W = 0, H = 0, dpr = 1, u = 1;
  var skyCv = null, skyCtx = null, baked = 0, bakedSeq = -1, skySS = 0;
  var pal = 'kusa', builtPal = '';
  var jobs = [];                 // あとでやる準備（1フレームに1つ）
  // 動かない背景（空・太陽・星・山と地面）は1枚にまとめておき、ふだんは毎フレーム1回の drawImage ですませる
  var backCv = null, backCtx = null, backNight = -1, backM = 0;
  var twinkle = [];

  R.init = function (canvas) {
    cv = canvas;
    ctx = canvas.getContext('2d', { alpha: false });
  };

  // 背景の絵は「幅×高さ×配色」ごとに取っておく（タイトルの大きさと合戦の大きさ、いまと次の配色）。4枚まで
  var bgs = {}, bgKeys = [];
  function bgKey(w, h, p) { return w + 'x' + h + '|' + p; }
  function keep(key, bg) {
    if (!bgs[key]) bgKeys.push(key);
    bgs[key] = bg;
    while (bgKeys.length > 4) delete bgs[bgKeys.shift()];
  }
  function horizon(h) { return Math.round(h * Tune.horizon); }

  R.resize = function (w, h, d) {
    var sized = w !== W || h !== H, key = bgKey(w, h, pal);
    W = w; H = h; dpr = d;
    var s = KG.Platform.size();
    u = Math.min(s.w / 1024, s.h / 768);
    R.u = u; R.W = W; R.H = H;
    if (sized) F.resize(W, H, u);
    backM = Math.ceil(20 * u);                     // 画面のゆれで端が見えないための余白
    if (!skySS) skySS = Math.min(2, Math.max(1, d));
    if (sized || builtPal !== pal || !Art.bg) {    // 大きさか配色が変わった：背景の絵を取り出す（無ければ作る）
      if (!bgs[key]) Art.backdropSteps(W, H, F.hz, u, skySS, pal, function (bg) { keep(key, bg); }).forEach(function (f) { f(); });
      Art.bg = bgs[key];
      skyCv = Art.tools.canvas(W * skySS, F.hz * skySS);
      skyCtx = skyCv.getContext('2d');
      baked = 0; bakedSeq = -1;
      builtPal = pal;
    }
    // 内部解像度だけが変わった（解像度の自動調整）：まとめ用の1枚を取り直すだけ
    backCv = Art.tools.canvas((W + 2 * backM) * dpr, (H + 2 * backM) * dpr);
    backCtx = backCv.getContext('2d', { alpha: false });
    backNight = -1;
  };

  // これから使う大きさ・配色の背景を、先に少しずつ作っておく（1フレームに1枚）。
  // タイトルの間に「合戦の大きさ」ぶんを、結果の画面の間に「次のステージの配色」ぶんを作る
  R.prepare = function (w, h, palName) {
    var p = palName || pal, key = bgKey(w, h, p);
    if (bgs[key] || !w || !h) return;
    bgs[key] = null;                               // 予約（二重に作らない）
    var s = KG.Platform.size(), uu = Math.min(s.w / 1024, s.h / 768);
    Art.backdropSteps(w, h, horizon(h), uu, skySS || 1, p, function (bg) { keep(key, bg); }).forEach(function (f) { jobs.push(f); });
  };

  // ステージの配色と敵の見た目に合わせる（合戦のはじめに呼ぶ。背景は R.prepare で作ってあれば、取り出すだけ）
  R.setStage = function (stage) {
    var name = (stage && (stage.bg || stage.pal)) || 'kusa';
    Art.setMobs((stage && stage.mobs) || 'kusa');
    if (name === pal && builtPal === pal) return;
    pal = name;
    if (W) { var w = W; W = 0; R.resize(w, H, dpr); }
  };
  R.later = function (fn) { jobs.push(fn); };
  R.soon = function (list) { jobs = list.concat(jobs); };          // すぐ要る絵：ほかの準備より先に、1フレームに1つずつ
  R.busy = function () { return jobs.length; };
  R.pump = function () { if (jobs.length) jobs.shift()(); };     // 戦場を描かない間（地図・図鑑・きがえ）も、準備を1フレームに1つ進める

  // ------------------------------------------------------------ 空
  function starAlpha(night, dawn) { return (0.78 + 0.22 * night) * (1 - dawn * 0.55); }
  function putStar(g, s) {
    var k = s.size * u / 40;
    if (s.big) { var a = g.globalAlpha; g.globalAlpha = a * 0.5; Art.put(g, Art.glow, s.fx * W, s.fy * F.hz, k * 2.2); g.globalAlpha = a; }
    Art.put(g, Art.star, s.fx * W, s.fy * F.hz, k);
  }
  // 着いた星は空のレイヤーに1回だけ描きこむ（毎フレーム何百個も描かない）。まとめた背景にも同じ星を足す
  function bakeStars() {
    var sky = F.sky, list = sky.stars, i;
    if (bakedSeq !== sky.seq) {
      skyCtx.setTransform(1, 0, 0, 1, 0, 0); skyCtx.clearRect(0, 0, skyCv.width, skyCv.height);
      baked = 0; bakedSeq = sky.seq; backNight = -1;
    }
    if (baked >= list.length) return;
    skyCtx.setTransform(skySS, 0, 0, skySS, 0, 0);
    skyCtx.globalAlpha = 1;
    var live = backNight >= 0;
    if (live) { backCtx.setTransform(dpr, 0, 0, dpr, backM * dpr, backM * dpr); backCtx.globalAlpha = starAlpha(backNight, 0); }
    for (i = baked; i < list.length; i++) {
      putStar(skyCtx, list[i]);
      if (live) putStar(backCtx, list[i]);
    }
    baked = list.length;
  }

  // 空 → 太陽 → 星 → 山と地面。g は画面か、まとめ用の Canvas
  function paintBack(g, night, dawn, t) {
    var bg = Art.bg, m = backM, a, i, w;
    // 上の絵にすっかり隠れる層は描かない（夜明けのあとは朝の空だけ、真夜中は夜の空だけ）
    var full = dawn >= 0.995, dark = night >= 0.995;
    g.globalAlpha = 1;
    if (!full && !dark) g.drawImage(bg.sky[0], 0, 0, 2, 256, -m, -m, W + 2 * m, F.hz + m + 10);
    if (!full && night > 0.01) { g.globalAlpha = dark ? 1 : night; g.drawImage(bg.sky[1], 0, 0, 2, 256, -m, -m, W + 2 * m, F.hz + m + 10); }
    if (dawn > 0.01) { g.globalAlpha = full ? 1 : dawn; g.drawImage(bg.sky[2], 0, 0, 2, 256, -m, -m, W + 2 * m, F.hz + m + 10); }
    // 夕日はしずみ、夜明けの太陽がのぼる
    a = (1 - night) * (1 - dawn);
    if (a > 0.02) {
      g.globalAlpha = a;
      if (bg.moon) Art.put(g, bg.sun, W * 0.62, F.hz * 0.52 - night * H * 0.05, W * 0.3 / 340);      // 月夜：高い所の月
      else Art.put(g, bg.sun, W * 0.34, F.hz - 6 * u + night * H * 0.3, W * 0.4 / 340);
    }
    if (dawn > 0.02) {
      // 朝日の光の筋（ゆっくり回る）。大きな絵を回すより、三角を塗るほうが軽い
      g.save();
      g.translate(W * 0.5, F.hz + (1 - dawn) * H * 0.2);
      g.rotate(t * 0.12);
      g.globalAlpha = dawn * 0.3;
      g.fillStyle = '#fff6cf';
      g.beginPath();
      for (i = 0; i < 14; i++) {
        a = i / 14 * Math.PI * 2; w = i % 2 ? 0.07 : 0.11;
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a - w) * W * 0.8, Math.sin(a - w) * W * 0.8);
        g.lineTo(Math.cos(a + w) * W * 0.8, Math.sin(a + w) * W * 0.8);
        g.closePath();
      }
      g.fill();
      g.restore();
      g.globalAlpha = dawn;
      Art.put(g, bg.sunDawn, W * 0.5, F.hz + (1 - dawn) * H * 0.2, W * 0.42 / 340);
    }
    // 返ってきた星
    g.globalAlpha = starAlpha(night, dawn);
    g.drawImage(skyCv, 0, 0, W, F.hz);
    // 山と地面
    g.globalAlpha = 1;
    if (!full && !dark) g.drawImage(bg.land[0], -m, bg.landY, W + 2 * m, bg.landH + m);
    if (!full && night > 0.01) { g.globalAlpha = dark ? 1 : night; g.drawImage(bg.land[1], -m, bg.landY, W + 2 * m, bg.landH + m); }
    if (dawn > 0.01) { g.globalAlpha = full ? 1 : dawn; g.drawImage(bg.land[2], -m, bg.landY, W + 2 * m, bg.landH + m); }
    g.globalAlpha = 1;
  }

  function drawSky(t) {
    var bg = Art.bg, m = backM, night = F.night, dawn = F.dawn, i, a;
    bakeStars();
    if (dawn > 0.01) {                             // 夜明け（とどめ〜結果）：光の筋が回るので、まとめずにそのまま描く
      paintBack(ctx, night, dawn, t);
      backNight = -1;
    } else {
      if (backNight < 0 || Math.abs(night - backNight) > 1 / 64) {
        backCtx.setTransform(dpr, 0, 0, dpr, m * dpr, m * dpr);
        paintBack(backCtx, night, 0, t);
        backNight = night;
      }
      ctx.drawImage(backCv, -m, -m, W + 2 * m, H + 2 * m);
    }
    var list = F.sky.stars, n = list.length, s, tw;
    if (n) {
      for (i = 0; i < 14; i++) {                   // またたき
        tw = twinkle[i] || (twinkle[i] = { i: 0, t: 9 });
        tw.t += 0.016;
        if (tw.t > 0.9) { tw.t = Math.random() * -0.6; tw.i = Math.floor(Math.random() * n); }
        if (tw.t < 0 || tw.i >= n) continue;
        s = list[tw.i];
        a = Math.sin(tw.t / 0.9 * Math.PI);
        ctx.globalAlpha = a * (1 - dawn * 0.5);
        Art.put(ctx, Art.spark, s.fx * W, s.fy * F.hz, s.size * u / 9 * (0.6 + a));
      }
    }
    // 雲（ゆっくり流れる。山より上の空だけ）
    for (i = 0; i < 4; i++) {
      var span = W + 320 * u, x = ((i * 0.31 + 0.1) * span + t * (5 + i * 3) * u) % span - 160 * u, y = F.hz * (0.14 + i * 0.16), k = u * (1.2 - i * 0.14);
      a = (1 - night) * (1 - dawn * 0.4);
      if (a > 0.02) { ctx.globalAlpha = a * 0.85; Art.put(ctx, bg.clouds[0][i & 1], x, y, k); }
      if (night > 0.02) { ctx.globalAlpha = night * (1 - dawn) * 0.8; Art.put(ctx, bg.clouds[1][i & 1], x, y, k); }
    }
    ctx.globalAlpha = 1;
  }

  // 集中線（画面のふちから中心へ向かう細い三角）。大きな絵を引きのばすより、線だけ塗るほうがずっと軽い
  var RAYS = (function () {
    var r = Art.tools.rng(7), n = 44, out = [], i;
    for (i = 0; i < n; i++) out.push((i + r() * 0.7) / n * Math.PI * 2, 0.012 + r() * 0.03, 0.39 + r() * 0.19);
    return out;
  })();
  function drawLines(alpha) {
    var cx = W / 2, cy = H / 2, rx = W * 0.9, ry = H * 0.9, i, a, wd, inner;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (i = 0; i < RAYS.length; i += 3) {
      a = RAYS[i]; wd = RAYS[i + 1]; inner = RAYS[i + 2];
      ctx.moveTo(cx + Math.cos(a - wd) * rx, cy + Math.sin(a - wd) * ry);
      ctx.lineTo(cx + Math.cos(a + wd) * rx, cy + Math.sin(a + wd) * ry);
      ctx.lineTo(cx + Math.cos(a) * rx * inner, cy + Math.sin(a) * ry * inner);
      ctx.closePath();
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 一騎打ちの舞台：武将と主人公の足もとだけ、地面が ほんのり明るい（群れが引いて、ふたりの間に目が集まる）。絵だけの状態（stageA）
  var stageA = 0, stageT = 0;
  function drawStage(t) {
    var b = F.boss, want = b && b.dying < 0 && b.flee < 0 && b.x > 0.12 ? 1 : 0, dt = Math.min(0.05, Math.max(0, t - stageT));
    stageT = t;
    stageA += (want - stageA) * Math.min(1, dt * 5);
    if (stageA < 0.02) return;
    var bx = (b ? b.x : Tune.bossX) * W, hx = F.hero.x * W, cx = (bx + hx) / 2, cy = F.gy(Tune.heroZ) + 6 * u;
    var rx = Math.max(170 * u, (hx - bx) / 2 + 130 * u), ry = 64 * u;
    ctx.fillStyle = '#fff3c4';
    ctx.globalAlpha = 0.1 * stageA;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, 6.283); ctx.fill();
    ctx.globalAlpha = 0.12 * stageA;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx * 0.72, ry * 0.66, 0, 0, 6.283); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ モクモク・武将・主人公
  var tNow = 0;
  function mobPic(m) { return F.gold ? Art.goldMobs[m.v % Art.goldMobs.length] : m.sleep && Art.sleepMobs ? Art.sleepMobs[m.v] || Art.mobs[m.v] : Art.mobs[m.v] || Art.mobs[0]; }
  function drawMob(m) {
    var s = F.sc(m.z) * m.big * Tune.mobSize * u / 64, x = m.x * W, y = F.gy(m.z);
    if (F.threatA > 0.02 && F.th && F.th.kind !== 'boss' && m.x > F.frontX() - 0.12) { s *= 1 + 0.16 * F.threatA; x += 7 * u * F.threatA; }       // 来るぞ：先頭が大きく、前のめりに
    y -= ZB.Rules.mobY(m, tNow);                   // 船の上（海の国）
    if (m.sleep) { Art.putX(ctx, mobPic(m), x, y, s * 1.12, s * (0.8 + 0.03 * Math.sin(tNow * 2 + m.ph))); return; }      // ねている：ぺたんと つぶれて、すうすう
    var step = Math.abs(Math.sin(m.ph)), hop = step * 6.5 * u * m.amp * F.sc(m.z) + (m.jump > 0 ? Math.sin(m.jump * Math.PI) * 16 * u : 0);
    var ky = 1 + (step - 0.5) * 0.09;              // 着地でつぶれ、とぶと伸びる
    if (m.tripT > 0) {                             // ころんだ：前のめりに ぺたん → 起き上がる
      var tk = m.tripT > 0.7 ? (0.9 - m.tripT) / 0.2 : m.tripT > 0.25 ? 1 : m.tripT / 0.25;
      ctx.save(); ctx.translate(x, y); ctx.rotate(1.35 * tk); Art.putX(ctx, mobPic(m), 0, 6 * s * tk, s, s); ctx.restore(); return;
    }
    Art.putX(ctx, mobPic(m), x, y - hop, s * (2 - ky), s * ky);
  }

  function drawFlier(m) {
    var s = F.sc(m.z) * m.big * Tune.mobSize * u / 64, spr = mobPic(m);
    if (m.st === F.MOB.WAIT) { Art.put(ctx, spr, m.x * W, F.gy(m.z), s); return; }
    if (m.st === F.MOB.SQUASH) {                   // 当たった瞬間：白く光って ぺちゃんこ
      ctx.globalAlpha = 0.85;
      Art.put(ctx, Art.glowW, m.x * W, F.gy(m.z) - 20 * s, s * 1.5);
      ctx.globalAlpha = 1;
      Art.putX(ctx, spr, m.x * W, F.gy(m.z), s * (1 + 0.55 * m.sq), s * (1 - 0.58 * m.sq));
      return;
    }
    // 宙に舞う：手前へ飛んでくるように少しずつ大きくなる（空で目立つ）
    s *= 1.15 + 0.5 * Math.min(1, m.fly / 0.4);
    ctx.save();
    ctx.translate(m.px, m.py);
    ctx.rotate(m.rot);
    ctx.drawImage(spr.c, -32 * s, -36 * s, 64 * s, 64 * s);
    ctx.restore();
  }

  var pose = { x: 0, y: 0, sx: 1, sy: 1, rot: 0 };
  // とどめ：総大将が目を回したまま くるくる空へ飛んでいく（だんだん小さく）→ キランと星になる（field.js の stepBoss）
  function drawFlyAway(t, b) {
    var q = b.flyK || 0, k = b.size * u / 220 * (1.06 - 0.8 * q), x = b.x * W, y = F.gy(b.z) - b.hop, i;
    ctx.globalAlpha = 0.9 * (1 - 0.6 * q); Art.put(ctx, Art.glow, x, y - 90 * k, k * 8); ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(x, y - 100 * k); ctx.rotate(-q * q * 11);
    Art.put(ctx, b.art.base, 0, 100 * k, k);
    if (b.art.ko) Art.put(ctx, b.art.ko, 0, 100 * k, k);
    for (i = b.broken; i < b.art.plates.length; i++) Art.put(ctx, b.art.plates[i], 0, 100 * k, k);
    ctx.restore();
    if (q < 0.12) { ctx.globalAlpha = 0.8 * (1 - q / 0.12); Art.put(ctx, Art.glowW, x, y - 100 * k, k * 6); ctx.globalAlpha = 1; }
  }

  function drawBoss(t, b) {
    if (!b) return;
    if (b.fly && b.dying >= 0) { drawFlyAway(t, b); return; }
    if (b.rival && b.dying >= 0) { ZB.RivalAct.drawLose(ctx, b, t); return; }
    var k = b.size * u / 220, x = b.x * W - b.flinch * 16 * u, y = F.gy(b.z) - b.hop;
    // 力をためている間は、体が少しふくらんで ふるえる
    var puff = 1 + b.charge * 0.07 + b.pulse * 0.05, kx = k * puff * (1 + 0.16 * b.flinch), ky = k * puff * (1 - 0.18 * b.flinch), i, n = b.art.plates.length;
    // 主人公の力がたまるほど じりじり あとずさり・つばぜり合いで押されたぶん
    x -= (b.back * 13 + (b.shove || 0) * W / u * 0.9) * u;
    if (F.clashOn === 'boss' && !b.stun) x += (0.005 * W + Math.sin(t * 37) * 1.4 * u) * F.clashA + F.tug();
    if (F.gapA > 0.01) x -= Tune.clashBack * W * F.gapA;      // はじき合って はなれている間（答えた瞬間も、もとの場所へ すべって もどる）
    if (F.clashOn === 'boss' && F.dash < 0.42 && F.gapN % 3 === 2) y -= Math.sin(F.dash / 0.42 * Math.PI) * 96 * u;      // 3回に1回は、とび上がって ぶつかってくる
    if (b.lunge > 0) x += Math.sin(b.lunge * 3.14) * 120 * u;      // 大技が とどいた
    if (b.spin > 0) kx *= Math.cos(b.spin * 6.283);   // わざを かえる：くるっと ひと回り
    if (b.stun) x += (Math.sin(t * 9) * 3 + Math.sin(t * 1.7) * 15) * u;      // ふらふら よろける
    else if (b.charge > 0.05) x += Math.sin(t * 31) * 1.6 * u * b.charge;
    if (b.dying >= 0) { kx = k * (1 + b.dying * 2.2); ky = k * (1 - b.dying * 2.6); }
    ZB.Lords.pose(b, t, pose);                     // 大王・武将ごとの立ち方（lords.js）
    x += pose.x; y += pose.y; kx *= pose.sx; ky *= pose.sy;
    if (b.rival) { kx *= b.es; ky *= b.es; }
    var lean = pose.rot + (b.er || 0) + (F.clashOn === 'boss' && !b.stun ? 0.1 * F.clashA : 0) + (b.stun ? -0.13 + Math.sin(t * 2.3) * 0.05 : 0), out = b.dying >= 0 || b.stun;      // 気絶：体を うしろへ かたむけて ふらふら
    if (b.aura && b.dying < 0 && !b.stun) for (i = 0; i < 9; i++) {      // 強敵：体のうしろで いつも もえている
      var ap = (t * (0.7 + 0.11 * (i % 3)) + i * 0.29) % 1, ax = (i / 8 - 0.5) * 214 * k;
      ctx.globalAlpha = Math.sin(ap * Math.PI) * 0.9; Art.putX(ctx, Art.flameV, x + ax + Math.sin(t * 6 + i) * 5 * k, y - (10 + 60 * (1 - Math.abs(i / 4 - 1))) * k - ap * 120 * k, (i % 2 ? -1 : 1) * k * (2.1 - 0.7 * ap), k * (2.6 - 0.8 * ap)); ctx.globalAlpha = 1;
    }
    ZB.Lords.behind(ctx, b, x, y, k, t);
    var by0 = F.gy(b.z), ch = b.charge;
    if (ch > 0.02 && b.dying < 0) {
      // ための絵：足もとの輪（たまるほど大きい）と ひろがっていく輪・朱い光・体のまわりから立ちのぼる ほのお（たまるほど多く、高く）
      var nf = Math.round(Math.min(Tune.tameFlames, 3 + Math.round(ch * 5)) * (Fx.low ? 0.5 : 1)), fl = b.kind === 'nige' || b.way === 'r_yuki' || b.way === 'r_hoshi' ? Art.flameB : Art.flameR, ph, fa, fs, w2 = (t * 0.75) % 1;
      ctx.globalAlpha = 0.3 + 0.45 * ch;
      Art.putX(ctx, Art.ringRed, x, by0 - 4 * k, k * (0.9 + 0.5 * ch + (1 - b.pulse) * 0.5), k * (0.3 + 0.16 * ch + (1 - b.pulse) * 0.16));
      ctx.globalAlpha = (1 - w2) * (0.25 + 0.45 * ch);
      Art.putX(ctx, Art.ringRed, x, by0 - 4 * k, k * (0.7 + 1.3 * w2), k * (0.22 + 0.42 * w2));
      ctx.globalAlpha = 0.24 * ch + 0.3 * b.pulse;
      Art.put(ctx, Art.glowR, x, y - 105 * k, k * (5.5 + 1.5 * b.pulse));
      for (i = 0; i < nf; i++) {
        ph = (t * (0.62 + 0.1 * (i % 3)) + i * 0.37) % 1;
        fa = i / nf * 6.283 + 0.6;
        fs = k * (0.95 + 0.6 * ch) * (1.25 - 0.55 * ph);
        ctx.globalAlpha = Math.sin(ph * Math.PI) * (0.6 + 0.4 * ch);
        Art.putX(ctx, fl, x + Math.cos(fa) * (64 + 12 * (i % 2)) * k + Math.sin(t * 7 + i * 2) * 4 * k,
          y - (26 + (Math.sin(fa) * 0.5 + 0.5) * 70) * k - ph * (70 + 80 * ch) * k, i % 2 ? -fs : fs, fs * 1.15);
      }
      ctx.globalAlpha = 1;
    }
    if (!b.rival) Art.put(ctx, b.art.banner, x - 66 * k, y - 26 * k + Math.sin(t * (3 + 6 * b.pulse)) * (2 + 4 * b.pulse) * u, k);
    if (lean) { ctx.save(); ctx.translate(x, y); ctx.rotate(lean); ctx.translate(-x, -y); }
    Art.putX(ctx, b.art.foe ? Art.foe(b.art.foe, b.flee >= 0 ? 'bye' : b.dying >= 0 || b.flinch > 0.35 ? 'ko' : b.pal ? 'joy' : 'iji') : b.rival && (b.flinch > 0.3 || b.stun) ? b.art.hurt : b.art.base, x, y, kx, ky);
    if (out && b.art.ko) Art.putX(ctx, b.art.ko, x, y, kx, ky);        // 目を回した顔（気絶・たおれるとき。どの武将も同じ）
    // 一騎打ちの8人：1字 打つたびに、つぎに はずれる部品が ぐらぐらする（ほかの武将は よろいに ひび）
    for (i = b.broken; i < n; i++) if (b.rival && i === b.broken && b.crack) Art.putX(ctx, b.art.plates[i], x + Math.sin(t * 41) * 1.5 * b.crack * k, y - (1.6 * b.crack + Math.abs(Math.sin(t * 29)) * 2) * k, kx, ky); else Art.putX(ctx, b.art.plates[i], x, y, kx, ky);
    if (b.dying < 0 && !b.rival) ZB.Lords.cracks(ctx, b.crack, x, y, kx, ky);
    if (lean) ctx.restore();
    ZB.Lords.front(ctx, b, x, y, k, t);
    if (ch > 0.3 && b.dying < 0 && !b.stun && b.kind !== 'nige' && !F.noAnger) {       // いかりの しるし（ぴくぴく）。待っている間・ゆっくりな子には出さない（war.js）
      ctx.globalAlpha = Math.min(1, (ch - 0.3) * 3);
      Art.put(ctx, Art.anger, x + 62 * k, y - 172 * k, k * (1.5 + 0.5 * ch) * (1 + Math.sin(t * 11) * 0.12));
      ctx.globalAlpha = 1;
    }
    if (b.back > 0.4 && b.dying < 0 && b.flinch <= 0) {                    // ひやあせ
      for (i = 0; i < Math.round(b.back); i++) {
        ph = (t * 0.9 + i * 0.4) % 1;
        ctx.globalAlpha = Math.sin(ph * Math.PI);
        ctx.fillStyle = '#c8ecff'; ctx.strokeStyle = INK; ctx.lineWidth = 2.2 * u;
        var swx = x + (i % 2 ? 78 : -62) * k, swy = y - (150 - ph * 46) * k;
        ctx.beginPath(); ctx.moveTo(swx, swy - 13 * k); ctx.quadraticCurveTo(swx + 9 * k, swy + 3 * k, swx, swy + 6 * k); ctx.quadraticCurveTo(swx - 9 * k, swy + 3 * k, swx, swy - 13 * k); ctx.stroke(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (b.flinch > 0.4 || b.dying >= 0) {          // 当たった瞬間は白く光る
      ctx.globalAlpha = b.dying >= 0 ? 0.9 : (b.flinch - 0.4) * 1.3;
      Art.put(ctx, Art.glowW, x, y - 105 * k, k * 5.2);
      ctx.globalAlpha = 1;
    }
    if (b.stun) {
      for (i = 0; i < 3; i++) Art.put(ctx, Art.star, x + Math.cos(t * 5 + i * 2.1) * 50 * k, y - 215 * k + Math.sin(t * 5 + i * 2.1) * 12 * k, k * 0.55);
      if (b.bubble > 0.02) {                       // 鼻ちょうちん（ふくらんで、ぱちん）
        var br = (10 + 30 * b.bubble) * k * (1 + Math.sin(t * 6) * 0.04);
        ctx.beginPath(); ctx.arc(x + 44 * k + br * 0.8, y - 128 * k - br * 0.3, br, 0, 6.283);
        ctx.fillStyle = 'rgba(190,230,255,0.55)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.5 * u; ctx.stroke();
      }
    }
  }

  // 帰っていく にげモク（「また くるね」。答えを写した子を からかわない）・駆け抜ける なかま。絵は右向きなので、左へ走る なかまは ひっくり返す
  function drawRunners(t) {
    var list = F.runners, i, r, x, y, s, hop, k;
    for (i = 0; i < list.length; i++) {
      r = list[i];
      if (r.t < 0) continue;
      s = F.sc(r.z) * u; x = r.x * W; hop = Math.abs(Math.sin(r.t * 13 + r.ph)) * 18 * s; y = F.gy(r.z) - hop;
      if (r.kind === 'friend') { k = 82 * s / 220; Art.putX(ctx, Art.foe(r.id, 'joy'), x, y, -k, k); continue; }
      if (r.kind === 'stand') { drawStand(r, x, F.gy(r.z), s, t); continue; }
      k = 118 * s / 220;                           // ほかのモクモクより ずっと大きい（どれが逃げているか、ひと目で分かる）
      ctx.globalAlpha = 0.5; Art.put(ctx, Art.glowW, x, y - 48 * s, s * 3.4); ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(r.t * 13 + r.ph) * 0.1); Art.put(ctx, Art.foe(r.id, 'bye'), 0, 0, k); ctx.restore();
      R.bubble(ctx, Art.label(ZB.T('bye'), 'sign'), x + 62 * s, y - 124 * s, u * 1.05, -1);
    }
  }
  // ふきだし（字は、戦場を左右反転していても読める向きに）。dir = しっぽの向き（−1 左下・1 右下・0 なし）
  R.bubble = function (g, spr, x, y, k, dir) {
    var bw = spr.w * k + 14 * k, bh = 34 * k, sx = dir * bw * 0.22;
    g.save();
    if (R.mirror) { g.translate(x, 0); g.scale(-1, 1); g.translate(-x, 0); }
    g.beginPath();
    if (dir) { g.moveTo(x + sx - 7 * k, y + bh * 0.4); g.lineTo(x + sx + dir * 10 * k, y + bh * 0.5 + 13 * k); g.lineTo(x + sx + 8 * k, y + bh * 0.4); g.closePath(); g.strokeStyle = INK; g.lineWidth = 6 * k; g.lineJoin = 'round'; g.stroke(); }
    Art.tools.rrect(g, x - bw / 2, y - bh / 2, bw, bh, 15 * k); g.strokeStyle = INK; g.lineWidth = 6 * k; g.stroke(); g.fillStyle = '#ffffff'; g.fill();
    if (dir) { g.beginPath(); g.moveTo(x + sx - 7 * k, y + bh * 0.4); g.lineTo(x + sx + dir * 10 * k, y + bh * 0.5 + 13 * k); g.lineTo(x + sx + 8 * k, y + bh * 0.4); g.closePath(); g.fill(); }
    Art.put(g, spr, x, y, k);
    g.restore();
  };

  // 名前の札（字は、戦場を左右反転していても読める向きに）
  function drawSign(sg, x, y, s) {
    var k = Math.min(1, 150 / sg.w) * s * 0.8, bw = sg.w * k + 10 * s, bh = 26 * s;
    ctx.save();
    if (R.mirror) { ctx.translate(x, 0); ctx.scale(-1, 1); ctx.translate(-x, 0); }
    Art.tools.rrect(ctx, x - bw / 2, y - bh / 2, bw, bh, 6 * s);
    ctx.fillStyle = '#fff7e0'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3 * s; ctx.stroke();
    Art.put(ctx, sg, x, y, k);
    ctx.restore();
  }
  // 結果の画面：この合戦で なかまになった相手が、名札つきで主人公のとなりに立つ
  function drawStand(r, x, y, s, t) {
    var k = 190 * s / 220 * Math.min(1, r.t / 0.2), hop = Math.abs(Math.sin(t * 5 + r.ph)) * 14 * s;
    Art.put(ctx, Art.foe(r.id, 'joy'), x, y - hop, k);
    if (r.sign) drawSign(r.sign, x, y + 24 * s, s * 1.25);
  }
  // 助けに来た なかま：名前つき。はたの前で受けとめる／主人公のとなりで いっしょに押す
  R.drawHelp = function (g, t) {
    var q = F.help, s, x, y, k;
    if (!q) return;
    s = F.sc(q.z) * u; k = 158 * s / 220 * (1 + 0.1 * (q.mini ? 0 : q.stage | 0)); x = q.x * W + (q.hit && q.out < 0 ? Math.sin(t * 34) * 1.6 * u + (q.guard ? 0 : F.tug() * 0.6) : 0); y = F.gy(q.z) - (q.out >= 0 ? Math.abs(Math.sin(q.out * 11)) * 30 * u : q.hit ? 0 : Math.abs(Math.sin(q.t * 15)) * 20 * u);
    g.globalAlpha = 0.6; Art.put(g, Art.glow, x, y - 60 * s, 5 * s); g.globalAlpha = 1;
    if (q.cheer && q.hit && q.out < 0) y -= Math.max(0, Math.sin(q.t * 5.2)) * 16 * u;      // 応援：ぴょん、ぴょん
    g.save(); g.translate(x, y); g.rotate(q.hit && q.out < 0 ? -0.12 : 0); if (q.hero) Art.put(g, Art.pal(q.hero), 0, 0, 0.86 * s); else Art.putX(g, Art.foe(q.id, 'joy'), 0, 0, -k, k); g.restore();
    drawSign(Art.label(q.hero ? ZB.Text.heroName(q.hero) : ZB.Text.foe(q.id), 'sign'), x, F.gy(q.z) + 20 * s, s * 1.15);
  };

  // 主人公の頭の上にたまる星の玉（考えている間。段が上がるほど大きく、まわる光と粒がふえる）。残り時間ではなく「たまる」絵：へらない
  function drawOrb(t) {
    var h = F.hero, a = h.powerA, o, i, an, n, k, p = h.powerPulse;
    if (a < 0.05) return;
    o = F.orbPos(); k = o.r / 24 * (1 + 0.28 * p + Math.sin(t * 5) * 0.03);
    ctx.globalAlpha = 0.75; Art.put(ctx, Art.glow, o.x, o.y, k * 2.6);
    ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(t * 0.7);
    ctx.globalAlpha = 0.5 + 0.12 * a; ctx.drawImage(Art.rays.c, -64 * k * 0.9, -64 * k * 0.9, 128 * k * 0.9, 128 * k * 0.9);
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 0.92, 0, 6.283); ctx.fillStyle = 'rgba(255,250,214,0.55)'; ctx.fill();
    ctx.strokeStyle = '#fff6c4'; ctx.lineWidth = 2.6 * u; ctx.stroke();
    ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(Math.sin(t * 2.2) * 0.25); ctx.drawImage(Art.star.c, -24 * k * 0.86, -24 * k * 0.86, 48 * k * 0.86, 48 * k * 0.86); ctx.restore();
    n = Math.round(a) * 3;                         // まわりを回る光の粒と、足もとから のぼっていく粒
    for (i = 0; i < n; i++) {
      an = t * (1.6 + 0.3 * (i % 3)) + i * 6.283 / n;
      ctx.globalAlpha = 0.9;
      Art.put(ctx, Art.spark, o.x + Math.cos(an) * o.r * 1.75, o.y + Math.sin(an) * o.r * 0.72, u * (0.4 + 0.14 * a));
      an = (t * 0.8 + i / n) % 1;
      ctx.globalAlpha = Math.sin(an * Math.PI) * 0.9;
      Art.put(ctx, Art.spark, o.x + Math.sin(i * 2.3) * 46 * u * (1 - an), F.gy(h.z) - 10 * u - an * (F.gy(h.z) - 10 * u - o.y), u * 0.6);
    }
    if (p > 0.02) {                                // 1段大きくなった瞬間：輪が ひろがる
      ctx.globalAlpha = p; ctx.strokeStyle = '#ffe45c'; ctx.lineWidth = 5 * u * p;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r * (1.1 + (1 - p) * 2.4), 0, 6.283); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawHero(t) {
    var h = F.hero, col = Art.color, k = Tune.heroH * u / 150;
    var pose = F.heroPose(), A = Art.heroAt(pose), spr = Art.heroPose(pose), poke = h.poke > 0 ? Math.sin(Math.min(1, h.poke / 0.55) * Math.PI) : 0;
    var x = h.x * W + h.lunge, y = F.gy(h.z) - (h.victory ? Math.abs(Math.sin(h.bob * 6)) * 14 * u : 0) - poke * 26 * u - h.hopY, i;
    var br = 1 + Math.sin(h.bob * 2.4) * 0.008 * (pose === 'stand' ? 1.6 : 1), breathe = 0;      // 息をする：足もとを中心に、少しだけ のびちぢみ
    // マフラー（点の鎖を、先が二またの帯にして描く）
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    Art.ribbon(ctx, h.scarf, k, Art.scarf || col.scarf);
    if (h.focus > 0.02) {                          // 考えている間：足もとに金の輪がひろがり、光の粒が立ちのぼる（力が集まってくる絵）
      var gy0 = F.gy(h.z), w3 = (t * 0.7) % 1;
      ctx.globalAlpha = 0.3 + 0.5 * h.focus;
      Art.putX(ctx, Art.ringGold, x, gy0 - 2 * k, k * (0.42 + 0.14 * h.focus + 0.1 * h.focusPulse), k * (0.13 + 0.05 * h.focus + 0.03 * h.focusPulse));
      ctx.globalAlpha = (1 - w3) * (0.3 + 0.5 * h.focus);
      Art.putX(ctx, Art.ringGold, x, gy0 - 2 * k, k * (0.3 + 0.75 * w3), k * (0.09 + 0.23 * w3));
      for (i = 0; i < 5; i++) {
        var pr = (t * 0.75 + i * 0.2) % 1;
        ctx.globalAlpha = Math.sin(pr * Math.PI) * (0.45 + 0.55 * h.focus);
        Art.put(ctx, Art.spark, x + Math.cos(i * 2.4 + 1) * 48 * k, gy0 - 6 * k - pr * (60 + 70 * h.focus) * k, k * (0.45 + 0.45 * h.focus));
      }
      ctx.globalAlpha = 1;
    }
    Art.putX(ctx, spr, x, y, k * (2 - br), k * br);
    // そで と 武器
    var hx = x + A.hand.x * k, hy = y + A.hand.y * k * br + breathe;
    var sx = x + A.shoulder.x * k, sy = y + A.shoulder.y * k * br + breathe;
    var gx = A.one ? hx : hx + Math.cos(h.angle) * 40 * k, gy2 = A.one ? hy : hy + Math.sin(h.angle) * 40 * k;
    Art.sleeve(ctx, sx, sy, gx, gy2, k, col);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(h.angle);
    var b = A.one ? Art.brush1 : Art.brush, tip = Art.brushTip * k;
    // 穂先の光：速さの残り時間で静かに弱まる。打った数だけ輪がたまる
    ctx.globalAlpha = 0.25 + 0.6 * h.glow;
    Art.put(ctx, Art.glowP, tip, 0, k * (1.5 + 0.5 * h.glow + h.charge * 0.35 + h.focus * 1.1 + h.focusPulse * 0.9));
    ctx.globalAlpha = 1;
    if (h.focus > 0.02) {                          // 考えている間：穂先のうしろで光の すじが回り、光の粒が集まってくる（たまる絵。残り時間ではない）
      var rs = k * (0.7 + 0.8 * h.focus + 0.45 * h.focusPulse);
      ctx.save(); ctx.translate(tip, 0); ctx.rotate(t * 0.9);
      ctx.globalAlpha = Math.min(1, 0.3 + 0.5 * h.focus + 0.3 * h.focusPulse);
      ctx.drawImage(Art.rays.c, -64 * rs, -64 * rs, 128 * rs, 128 * rs);
      ctx.restore();
      for (i = 0; i < 5; i++) {
        var ph = (t * 0.9 + i * 0.2) % 1, rr = (1 - ph) * (46 + 26 * h.focus) * k, an = i * 1.2566 + t * 2.2;
        ctx.globalAlpha = ph * (0.35 + 0.6 * h.focus);
        Art.put(ctx, Art.spark, tip + Math.cos(an) * rr, Math.sin(an) * rr, k * (0.35 + 0.5 * ph));
      }
      if (h.focusPulse > 0.02) {
        ctx.beginPath(); ctx.arc(tip - 6 * k, 0, (14 + (1 - h.focusPulse) * 46) * k, 0, 6.283);
        ctx.strokeStyle = '#fff6c4'; ctx.lineWidth = 3 * k; ctx.globalAlpha = h.focusPulse * 0.9; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(b.c, -b.ax * k, -b.ay * k, b.w * k, b.h * k);
    for (i = 0; i < h.charge && i < 5; i++) {
      ctx.beginPath(); ctx.arc(tip - 14 * k, 0, (20 + i * 9) * k * (1 + Math.sin(t * 22 + i) * 0.05), 0, 6.283);
      ctx.strokeStyle = i % 2 ? '#ffffff' : '#ffe45c'; ctx.lineWidth = 3.2 * k; ctx.globalAlpha = 0.9; ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    drawPet();
    drawOrb(t);
  }
  function drawPet() {
    var id = Art.wear.p, q = F.pet, k = 62 * u / 110;
    if (!id || id === 'none' || !Art.petTo) return;
    if (!Art.petFly[id]) { ctx.fillStyle = 'rgba(22,24,72,0.28)'; ctx.beginPath(); ctx.ellipse(q.x, q.y + 1, 24 * u, 4.4 * u, 0, 0, 6.283); ctx.fill(); }
    Art.petTo(ctx, id, q.joy > 0, q.x, q.y - q.hop, k);
  }

  // 2しゅうめ から：空からふるもの（花びら・もみじ・雪・ほたる）。位置は時刻から決まる（状態を持たない・数は一定）
  var FALLS = { haru: ['petal', 26, 46, 34], aki: ['leaf', 20, 58, 30], fuyu: ['snow', 34, 40, 12], natsu: ['firefly', 18, -10, 16] };   // [絵, 数, 落ちる速さ, 横に流れる速さ]
  function drawSeason(t) {
    var f = FALLS[Art.bg.season], spr, n, i, a, b, x, y, s, k, H2 = H + 60 * u, W2 = W + 60 * u;
    if (!f) return;
    spr = Art.falls[f[0]]; n = Fx.low ? f[1] >> 1 : f[1];
    for (i = 0; i < n; i++) {
      a = (i * 0.618034) % 1; b = (i * 0.381966 + 0.13) % 1; k = 0.7 + 0.6 * b;
      if (f[0] === 'firefly') {                    // ほたる：地面の近くを ふわふわ、ついたり消えたり
        x = ((a * W2 + Math.sin(t * 0.35 * k + i) * 90 * u + t * 9 * u * (i % 2 ? 1 : -1)) % W2 + W2) % W2 - 30 * u; y = F.hz + F.G * (0.02 + 0.75 * b) + Math.sin(t * 0.8 * k + i * 2) * 26 * u;
        ctx.globalAlpha = (0.25 + 0.75 * Math.max(0, Math.sin(t * 1.5 * k + i * 1.7))) * (1 - 0.6 * F.night);
        Art.put(ctx, spr, x, y, u * (1.1 + 0.7 * b));
        continue;
      }
      y = (b * H2 + t * f[2] * k * u) % H2 - 30 * u;
      x = ((a * W2 + t * f[3] * k * u + Math.sin(t * 1.3 * k + i * 1.9) * 24 * u) % W2 + W2) % W2 - 30 * u;
      s = u * (0.62 + 0.5 * b);
      ctx.globalAlpha = 0.92;
      if (f[0] === 'snow') Art.put(ctx, spr, x, y, s * 0.8);
      else { ctx.save(); ctx.translate(x, y); ctx.rotate(t * 1.4 * k + i); ctx.drawImage(spr.c, -12 * s, -12 * s * Math.cos(t * 2.1 * k + i), 24 * s, 24 * s * Math.cos(t * 2.1 * k + i)); ctx.restore(); }
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ 粒・星・斬撃
  function drawParts() {
    var parts = Fx.parts, n = Fx.pn, i, p, k, s, a;
    for (i = 0; i < n; i++) {
      p = parts[i];
      k = p.t / p.life;
      s = p.s0 + (p.s1 - p.s0) * k;
      a = p.a0 + (p.a1 - p.a0) * k;
      if (a <= 0.01 || s <= 0) continue;
      ctx.globalAlpha = a > 1 ? 1 : a;
      if (p.rot) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.drawImage(p.spr.c, -p.spr.ax * s, -p.spr.ay * s, p.spr.w * s, p.spr.h * s);
        ctx.restore();
      } else Art.put(ctx, p.spr, p.x, p.y, s);
    }
    ctx.globalAlpha = 1;
  }

  // 空へ帰る星：金色の尾（線を1回でまとめて引く）＋光＋星。飛んでいる間は大きく、着く手前で空の星の大きさに縮む
  function drawStars() {
    var list = Fx.stars, i, s, k, land, fly, n = 0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (i = 0; i < list.length; i++) {
      s = list[i];
      if (s.t < 0) continue;
      ctx.moveTo(s.px, s.py); ctx.lineTo(s.x, s.y);
      n++;
    }
    if (!n) return;
    // 「かるい絵」（解像度の自動調整が大きく下がっている）のときは、尾は細い1本・光なし
    if (Tune.starTrail && !Fx.low) { ctx.strokeStyle = 'rgba(255,226,120,0.34)'; ctx.lineWidth = 9 * u; ctx.stroke(); }
    if (Tune.starTrail) { ctx.strokeStyle = 'rgba(255,250,214,0.8)'; ctx.lineWidth = 3.4 * u; ctx.stroke(); }
    for (i = 0; i < list.length; i++) {
      s = list[i];
      if (s.t < 0) continue;
      land = s.size * u / 40;
      fly = (s.big ? 1.25 : 0.4 + s.size * 0.022) * u;
      k = s.k < 0.12 ? fly * (0.4 + 5 * s.k) : s.k < 0.62 ? fly : fly + (land * 1.3 - fly) * ((s.k - 0.62) / 0.38);
      if (!Fx.low) { ctx.globalAlpha = 0.8; Art.put(ctx, Art.glow, s.x, s.y, k * 1.9); ctx.globalAlpha = 1; }
      Art.put(ctx, Art.star, s.x, s.y, k);
    }
  }

  function ease(k) { return 1 - (1 - k) * (1 - k); }

  function drawSlashes(ground) {
    var list = Fx.slashes, i, o, k, e, a, x, y, s;
    for (i = 0; i < list.length; i++) {
      o = list[i];
      if (o.t < 0 || !!o.ground !== ground || o.k === 'waza') continue;
      k = Math.min(1, o.t / o.d);
      e = ease(k);
      a = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
      switch (o.k) {
        case 'sweep':                              // 三日月が左へ走りぬける
          x = o.x0 + (o.x1 - o.x0) * e; y = o.y0 + (o.y1 - o.y0) * e;
          s = o.size * u / 256 * (0.6 + 0.55 * e);
          ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0);
          ctx.globalAlpha = a * (o.a || 1);
          ctx.drawImage(Art.crescent.c, -128 * s, -128 * s * (o.tall || 1), 256 * s, 256 * s * (o.tall || 1));
          ctx.restore();
          break;
        case 'thrust':                             // 光のやり
          x = o.x0 + (o.x1 - o.x0) * Math.min(1, e * 1.5);
          ctx.globalAlpha = a;
          ctx.drawImage(Art.streak.c, x, o.y0 - o.size * u * 0.5, o.x0 - x, o.size * u);
          break;
        case 'crack':                              // 地面を走るひび（太い藍のふち＋金の光。小さい一撃でも はっきり見える太さ）
          var n = Math.max(2, Math.ceil(o.pts.length / 2 * Math.min(1, k * 2.6))), j, cw = (o.w || 1);
          ctx.beginPath(); ctx.moveTo(o.pts[0], o.pts[1]);
          for (j = 1; j < n; j++) ctx.lineTo(o.pts[j * 2], o.pts[j * 2 + 1]);
          ctx.globalAlpha = a; ctx.lineJoin = 'miter';
          ctx.strokeStyle = INK; ctx.lineWidth = 19 * u * cw; ctx.stroke();
          ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 11 * u * cw; ctx.stroke();
          ctx.strokeStyle = '#fff6c4'; ctx.lineWidth = 4.5 * u * cw; ctx.stroke();
          ctx.lineJoin = 'round';
          // ひびの角から、光の柱が ふき上がる
          ctx.fillStyle = '#fff3b0';
          for (j = 1; j < n - 1; j += 2) {
            var ph2 = Math.min(1, Math.max(0, k * 2.6 - j / n)), hh = Math.sin(ph2 * Math.PI) * (40 + 60 * cw) * u, ww = (5 + 4 * cw) * u;
            if (hh <= 1) continue;
            ctx.globalAlpha = a * 0.75;
            ctx.beginPath(); ctx.moveTo(o.pts[j * 2] - ww, o.pts[j * 2 + 1]); ctx.lineTo(o.pts[j * 2], o.pts[j * 2 + 1] - hh); ctx.lineTo(o.pts[j * 2] + ww, o.pts[j * 2 + 1]); ctx.closePath(); ctx.fill();
          }
          break;
        case 'ring':                               // 衝撃波の輪（地面にねかせる）
          s = (o.r0 + (o.r1 - o.r0) * e) * u / 128;
          ctx.globalAlpha = (1 - k) * (o.a || 1);
          Art.putX(ctx, o.gold ? Art.ringGold : Art.ring, o.x, o.y, s, s * (o.flat || 0.3));
          break;
        case 'pillar':                             // 光の柱が地面から ふき上がる
          var ph3 = Math.sin(k * Math.PI), pw3 = o.w * u * (0.5 + 0.5 * ph3), hh3 = o.h * u * Math.min(1, k * 3);
          ctx.globalAlpha = 0.85 * ph3;
          ctx.fillStyle = '#fff6c4';
          ctx.beginPath(); ctx.moveTo(o.x - pw3, o.y); ctx.lineTo(o.x - pw3 * 0.35, o.y - hh3); ctx.lineTo(o.x + pw3 * 0.35, o.y - hh3); ctx.lineTo(o.x + pw3, o.y); ctx.closePath(); ctx.fill();
          ctx.globalAlpha = 0.5 * ph3;
          Art.putX(ctx, Art.glow, o.x, o.y, pw3 / 14, pw3 / 40);
          break;
        case 'icon':                               // 小さな絵が ぽんと出て、ゆっくり上がる（旗・なかま）
          s = (o.size || 1) * u * (k < 0.12 ? 0.4 + 5 * k : 1 + 0.12 * Math.max(0, 0.3 - k) / 0.3);
          ctx.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;
          ctx.save();
          if (R.mirror) { ctx.translate(o.x, 0); ctx.scale(-1, 1); ctx.translate(-o.x, 0); }
          Art.put(ctx, Art.glow, o.x, o.y - o.rise * u * e - 14 * s, s * 1.6);
          Art.put(ctx, o.spr, o.x, o.y - o.rise * u * e, s);
          ctx.restore();
          break;
        case 'meteor':
          ctx.globalAlpha = 1;
          Art.put(ctx, Art.meteor, o.x + (1 - k) * o.fall * u, o.y - (1 - k) * o.fall * u, o.size * u / 100);
          break;
        case 'bigstar':                            // 武将が大きな星になって転がり、空へ
          x = o.x0 + (o.x1 - o.x0) * k; y = o.y0 + (o.y1 - o.y0) * k * k - Math.sin(k * Math.PI) * o.arc * u;
          s = o.size * u / 40;
          ctx.globalAlpha = 0.8; Art.put(ctx, Art.glow, x, y, s * 1.6);
          ctx.save(); ctx.translate(x, y); ctx.rotate(-o.t * 14);
          ctx.globalAlpha = 1;
          ctx.drawImage(Art.star.c, -24 * s, -24 * s, 48 * s, 48 * s);
          ctx.restore();
          break;
        default:                                   // 武器ごとの技の絵（たつまき など）は render-x.js
          if (R.slashX) R.slashX(ctx, o, k, e, a, u);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ 文字（ゆらさない）
  function drawTexts() {
    var list = Fx.texts, i, t, k, s, a, y, cut = false;
    for (i = 0; i < Fx.slashes.length; i++) if (Fx.slashes[i].k === 'waza' && Fx.slashes[i].t < 0.56) cut = true;      // 必殺技の 割りこみの間：技の名前の上に、一撃の字と数を重ねない
    for (i = 0; i < list.length; i++) {
      t = list[i];
      if (cut && (t.kind === 'stamp' || t.kind === 'plus')) continue;
      k = t.t / t.d;
      var tx = R.mirror ? W - t.x : t.x;
      a = t.t > t.d - 0.22 ? Math.max(0, (t.d - t.t) / 0.22) : 1;
      if (t.kind === 'stamp') {                    // 160% → 100% で叩きつける
        s = t.t < 0.085 ? 1.65 - 0.71 * (t.t / 0.085) : t.t < 0.16 ? 0.94 + 0.06 * ((t.t - 0.085) / 0.075) : 1;
        s *= t.k * u;
        if (t.burst) { ctx.globalAlpha = a * 0.55 * Math.max(0, 1 - k * 1.6); Art.put(ctx, Art.glow, tx, t.y, s * 7.5); }
        if (t.plate) {                             // 筆のひとはけ（はやい・しんそく）。左から右へ さっと のびる
          var pk = Math.min(1, t.t / 0.09), pw2 = Math.max(t.spr.w + 30, 190) / 300 * s;
          ctx.globalAlpha = a * 0.92;
          ctx.drawImage(t.plate.c, 0, 0, t.plate.c.width * pk, t.plate.c.height, tx - 150 * pw2, t.y - 38 * s * 0.92 + 4 * s, 300 * pw2 * pk, 76 * s * 0.92);
        }
        ctx.globalAlpha = a * Math.min(1, t.t / 0.03 + 0.4);
        if (t.rot) {
          ctx.save(); ctx.translate(tx, t.y); ctx.rotate(t.rot);
          ctx.drawImage(t.spr.c, -t.spr.ax * s, -t.spr.ay * s, t.spr.w * s, t.spr.h * s);
          ctx.restore();
        } else Art.put(ctx, t.spr, tx, t.y, s);
        if (t.sub && t.t > 0.07) Art.put(ctx, t.sub, tx + 6 * u, t.y + (t.spr.h * 0.5 + 12) * t.k * u, t.k * u);
      } else if (t.kind === 'roll') {              // とどめ：この合戦でかえした星の合計が、大きく回って止まる
        s = t.k * u * (t.t < 0.1 ? 1.5 - 5 * t.t : 1);
        var rv = Math.round(t.from + (t.to - t.from) * ease(Math.min(1, Math.max(0, t.t - 0.12) / 0.75))), rx = String(rv), px = 58 * s, tw;
        ctx.globalAlpha = a;
        ctx.font = Art.font(px, 'impact'); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
        tw = ctx.measureText(rx).width;
        Art.put(ctx, Art.star, tx - tw / 2 - 30 * s, t.y, 62 * s / 48);
        ctx.strokeStyle = INK; ctx.lineWidth = 17 * s; ctx.strokeText(rx, tx - tw / 2 + 8 * s, t.y);
        ctx.strokeStyle = '#e8362a'; ctx.lineWidth = 9 * s; ctx.strokeText(rx, tx - tw / 2 + 8 * s, t.y);
        ctx.fillStyle = '#ffe45c'; ctx.fillText(rx, tx - tw / 2 + 8 * s, t.y);
      } else {                                     // +18 が浮き上がる
        s = (t.t < 0.1 ? 1.5 - 5 * t.t : 1) * t.k * u;
        y = t.y - 44 * u * ease(Math.min(1, k * 1.3));
        ctx.globalAlpha = a;
        Art.put(ctx, t.spr, tx, y, s);
      }
    }
    ctx.globalAlpha = 1;
    var b = Fx.banner;
    if (b) {                                       // 幕の名乗り（帯＋文字）
      var open = Math.min(1, b.t / 0.12), out = b.t > b.d - 0.25 ? Math.max(0, (b.d - b.t) / 0.25) : 1;
      var by = H * 0.255, bh = (b.sub ? 104 : 78) * u * open, slide = (1 - ease(Math.min(1, b.t / 0.22))) * 90 * u;
      var fit = Math.min(1, (W - 28 * u) / (b.main.w * u));
      ctx.globalAlpha = 0.62 * out;
      ctx.fillStyle = '#141a4a';
      ctx.fillRect(0, by - bh / 2, W, bh);
      ctx.globalAlpha = out;
      ctx.fillStyle = '#ffc93c';
      ctx.fillRect(0, by - bh / 2, W, 3 * u);
      ctx.fillRect(0, by + bh / 2 - 3 * u, W, 3 * u);
      if (open >= 1) {
        Art.put(ctx, b.main, W / 2 + slide, by - (b.sub ? 14 : 0) * u, u * fit);
        if (b.sub) Art.put(ctx, b.sub, W / 2 - slide, by + 32 * u, u * Math.min(1, (W - 28 * u) / (b.sub.w * u)));
      }
      ctx.globalAlpha = 1;
    }
  }

  // タイトルのロゴ（太い輪郭つきの文字は Canvas で描く）
  function drawLogo(t) {
    var a = Art.label('ズバッと！', 'logoA'), b = Art.label('ほしがえし', 'logoB');
    var k = Math.min(u, (W - 40 * u) / (b.w + 40)), y = H * 0.2 + Math.sin(t * 1.6) * 4 * u, i, ph, sw = 1.12 * k;
    ctx.save();
    ctx.translate(W / 2, y);
    ctx.rotate(-0.06);
    Art.put(ctx, Art.glow, 0, 30 * k, k * 13);
    // ロゴのうしろを走る ひとふり（三日月の斬撃）と、こぼれる星
    ctx.save(); ctx.translate(-292 * k, 4 * k); ctx.rotate(0.3);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(Art.crescent.c, -128 * sw, -128 * sw * 1.25, 256 * sw, 256 * sw * 1.25);
    ctx.restore();
    for (i = 0; i < 6; i++) {
      ph = (t * 0.35 + i * 0.167) % 1;
      ctx.globalAlpha = Math.sin(ph * Math.PI);
      Art.put(ctx, i % 2 ? Art.star : Art.spark, (-330 + i * 34 + ph * 60) * k, (-150 + i * 62 - ph * 40) * k, k * (i % 2 ? 0.55 : 1.1));
    }
    ctx.globalAlpha = 1;
    Art.put(ctx, a, -40 * k, -34 * k, k);
    Art.put(ctx, b, 46 * k, 70 * k, k);
    ctx.restore();
  }

  // 主人公と同じ奥行きに立つもの：去っていく武将 → 武将 → 主人公
  function drawMid(t) {
    for (var i = 0; i < F.leaving.length; i++) drawBoss(t, F.leaving[i]);
    drawBoss(t, F.boss);
    if (ZB.Game && ZB.Game.scene === 'title') {    // タイトルでは主人公を大きく見せる（足もとを中心に、絵だけ大きくする。戦場の中身は変えない）
      var hx = F.hero.x * W, hy = F.gy(F.hero.z), k = Tune.titleHero || 1.5;
      ctx.save(); ctx.translate(hx, hy); ctx.scale(k, k); ctx.translate(-hx, -hy);
      drawHero(t);
      ctx.restore();
    } else drawHero(t);
  }

  // ------------------------------------------------------------ 1フレーム
  var nightA = 0;
  R.draw = function (t) {
    if (!ctx || !W) return;
    var i, j, lane, drawn = false, hz = F.hero.z, m, fight = !!ZB.Game && ZB.Game.scene !== 'title' && ZB.Game.scene !== 'boot';
    if (jobs.length) jobs.shift()();               // あとでやる準備を1つ（次のステージの背景・武将の絵など）
    // 解像度の自動調整が大きく下がっていたら「かるい絵」に（粒と飛ぶ星をへらす。fx.js が Fx.low を見る）
    Fx.low = !!(KG.Platform.perf && KG.Platform.perf.scale <= Tune.lowScale);
    // きき手が左のときは、戦場の絵だけ左右を入れかえる（主人公がテンキーのそばに立つ）
    if (R.mirror) ctx.setTransform(-dpr, 0, 0, dpr, (W + Fx.shakeX) * dpr, Fx.shakeY * dpr);
    else ctx.setTransform(dpr, 0, 0, dpr, Fx.shakeX * dpr, Fx.shakeY * dpr);
    tNow = t;
    drawSky(t);
    R.warSky(ctx, t, u, W, H);
    R.warPinch(ctx, t, u, W, H);                   // のこり1本・さいごの しょうぶ：空が 深い藍に、はたから 光の柱
    drawStage(t);
    if (ZB.Show) ZB.Show.back(ctx, t);             // 奥で見ている 強敵の大王・閉まった門
    ZB.Rules.back(ctx, t);                         // 国の決まり：花・雲の穴・船・竹
    if (fight) R.warBack(ctx, t, u, W);            // はた・主人公のうしろの光
    drawSlashes(true);
    for (i = 0; i < F.lanes.length; i++) {
      lane = F.lanes[i];
      if (!drawn && lane.length && lane[0].z > hz) { drawMid(t); drawn = true; }
      for (j = lane.length - 1; j >= 0; j--) drawMob(lane[j]);
    }
    if (!drawn) drawMid(t);
    if (ZB.Show) ZB.Show.front(ctx, t);            // 門の前の大将・なおしの相手
    drawRunners(t);                                // 逃げる覆面のモクモク・なかまは、群れにうもれないよう上に描く
    ZB.Rules.front(ctx, t);
    if (ZB.Show) ZB.Show.over(ctx, t);             // 名乗っている強敵（大だて・竹より手前）
    if (ZB.Pick2 && fight) ZB.Pick2.draw(ctx, t, u, W);      // 「どっちを 切る？」の大物と札
    if (fight) R.warFront(ctx, t, u, W, H);        // 手前の はた・つばぜり合い・赤い輪
    R.drawHelp(ctx, t);
    nightA += ((fight && ZB.Game.X.B && ZB.Game.X.B.quiet ? 1 : 0) - nightA) * 0.08;
    R.warNight(ctx, t, u, W, H, nightA);
    for (i = 0; i < F.fliers.length; i++) { m = F.fliers[i]; drawFlier(m); }
    if (Art.bg.season) drawSeason(t);
    drawParts();
    drawStars();
    drawSlashes(false);
    for (i = 0; i < Fx.slashes.length; i++) if (Fx.slashes[i].k === 'waza' && Fx.slashes[i].t >= 0) R.slashX(ctx, Fx.slashes[i], 0, 0, 1, u);      // 必殺技の見せ場は、いちばん手前
    if (Fx.linesA > 0.01) drawLines(Math.min(0.5, Fx.linesA));     // 集中線（しんそく）
    var fl = Fx.eatFlash();
    if (fl > 0.01) {                               // 白フラッシュ（20% 以下）
      ctx.globalAlpha = Math.min(0.2, fl);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.globalAlpha = 1;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    R.warEdge(ctx, t, u, W, H);
    drawTexts();
    if (ZB.Game && ZB.Game.scene === 'title') drawLogo(t);
    if (R.drawHud) R.drawHud(ctx, t, W, H, u);
  };
})();
