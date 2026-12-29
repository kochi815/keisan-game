/*
 * ズバッと！ほしがえし — 画面いっぱいの「もらった！」（docs/spec-final3.md 3.1）。結果の画面より先に出て、「つぎへ」を押すまで消えない。
 * ほしのぼり（nobori/present.js）と同じ形：品が空から落ちてきて（0.5秒）→ 主人公が身につけて よろこぶ → 名前。閉じてから、結果の画面・なおしの紙が出る（順番で決める。時間では決めない）。
 *   1回に2つ以上もらったとき（強敵の品と ごほうび）は、1つずつ。もらったものは もう身についている。いやなら「もとに もどす」（その場所に 何か付けていたときだけ出る）。
 *   ボタンは 0.7 秒たってから。結果のときと同じで、画面をたたき続けている間は 出さない（tune.resTap・resQuiet。長くても resMax まで）
 *   ZB.Present.init({ revert: fn(k, id) })
 *   ZB.Present.open(list, before, onClose)   list = [{ k, id, prev, strong }]（meta.js の unlocks）・before = もらう前に 身につけていたもの（meta.js の wear と同じ形）
 *   ZB.Present.active() / frame(dt) / touch(now, gap)
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var Art = ZB.Art, T = Art.tools, INK = ZB.Ink, Tune = ZB.Tune;
  var P = (ZB.Present = {});
  var $ = function (id) { return document.getElementById(id); };
  var TAU = Math.PI * 2, HIT = 0.5, OPEN = 0.7;
  var cv, g, cur = null, bits = [], hd = null, ready = false, openAt = 0, limitAt = 0;
  // 上に のびる かぶりものは、少し小さく（つのの先まで 画面に入る）
  var TALL = { oni: 0.84, daiou: 0.84, chouchin: 0.86, kabuto: 0.88, shinju: 0.92, boushi: 0.9, boushi_aka: 0.9 };
  // 地の色 [まん中, 中ほど, ふち]：品の種類で変わる（強敵の品は 赤と黒）
  var BG = { c: ['#ff8ac0', '#c43a8a', '#4c1450'], h: ['#6ab4ff', '#2f5fd0', '#161c60'], w: ['#ffb05a', '#e0582e', '#5a1428'], p: ['#7ce0a0', '#2a9a7a', '#0c3a4c'], strong: ['#ff6a4a', '#a81c34', '#24081e'], x: ['#a58af4', '#5c40c0', '#20144c'] };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  P.init = function (o) {
    hd = o || {}; cv = $('preCv');
    $('preNext').textContent = ZB.T('gotNext'); $('preBack').textContent = ZB.T('gotBack');
    KG.Platform.onTap($('preNext'), function () { finish(false); }, { on: 'up', sound: false });
    KG.Platform.onTap($('preBack'), function () { finish(true); }, { on: 'up', sound: false });
  };
  P.active = function () { return !!cur; };
  P.ready = function () { return !!cur && ready; };
  function hero(wear, pose, an) { return T.sprite(360, 330, 172, 292, function (q) { Art.heroSample(q, Art.heroId, Art.color, wear, pose, 172, 292, 1, an); }, 2.6); }

  P.open = function (list, before, onClose) {
    cur = { list: list.slice(), done: onClose, before: before, i: -1 };
    $('present').classList.add('zb-on'); $('app').setAttribute('data-present', '1');
    next();
  };
  function next() {
    var it = cur.list[++cur.i], now = {}, k, w = it.k === 'w', big;
    if (cur.i) KG.Platform.tapGuard(350);
    cur.it = it; cur.t = 0; cur.hit = false; bits.length = 0; ready = false;
    openAt = performance.now() + OPEN * 1000; limitAt = performance.now() + Tune.resMax;
    for (k in cur.before) now[k] = cur.before[k];
    cur.old = hero(now, 'stand', w ? -1.2 : 'free');       // 身につける前の すがた
    now[it.k] = it.id; cur.wear = now; cur.before = now;
    cur.now = hero(now, 'joy', w ? -1.3 : 'free');
    big = Art.prizeIcon(it.k, it.id, Art.color, it.k === 'w' ? 3 : 5); cur.icon = big;
    cur.pet = now.p && now.p !== 'none' ? now.p : '';
    cur.name = ZB.Text.wearLong(it.k, it.id);
    cur.bg = BG[it.strong ? 'strong' : it.k] || BG.x;
    cur.word = ZB.T('unlockedSub'); cur.top = it.strong ? ZB.T('gotStrong') : '';
    $('present').classList.remove('zb-ready');
    // 「もとに もどす」：その場所に 何か付けていたときだけ（はじめの ふくを とりかえされた、と思わせない）
    $('preBack').style.display = it.prev && it.prev !== ZB.Wear.first[it.k] ? '' : 'none';
    ZB.Game.log('present', { k: it.k, id: it.id, i: cur.i, of: cur.list.length, strong: !!it.strong });
  }
  function finish(back) {
    var c = cur, done;
    if (!c || !ready) return;
    if (back) { if (hd.revert) hd.revert(c.it.k, c.it.prev); c.before[c.it.k] = c.it.prev; ZB.Sfx.wear(); } else ZB.Sfx.page();
    if (c.i < c.list.length - 1) { next(); return; }
    done = c.done; cur = null; bits.length = 0;
    $('present').classList.remove('zb-on', 'zb-ready'); $('app').removeAttribute('data-present');
    ZB.Game.log('presentend', { back: !!back });
    if (done) done();
  }
  // さわった（連打している間は、ボタンを出すのを 先へのばす）
  P.touch = function (now, gap) { if (cur && !ready && gap < Tune.resTap) openAt = Math.max(openAt, Math.min(limitAt, now + Tune.resQuiet)); };

  // ------------------------------------------------------------ 絵
  function text(str, x, y, size, col, lw, font, sc, rot) {
    g.save(); g.translate(x, y); g.rotate(rot || 0); g.scale(sc, sc);
    g.font = Art.font(size, font); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = lw; g.strokeStyle = INK; g.strokeText(str, 0, 0); g.fillStyle = col; g.fillText(str, 0, 0); g.restore();
  }
  function fit(str, size, font, max) { g.font = Art.font(size, font); var w = g.measureText(str).width; return w > max ? size * max / w : size; }
  function burst(x, y, u) { var i, a, v, c = ['#ffe45c', '#ff9ac8', '#8fe8ff', '#b6ffa8', '#ffffff']; for (i = 0; i < 52; i++) { a = i * TAU / 52 + Math.random() * 0.2; v = (280 + 460 * Math.random()) * u; bits.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 180 * u, s: (9 + 13 * Math.random()) * u, r: Math.random() * 6, w: (Math.random() - 0.5) * 9, c: c[i % 5], t: 0, L: 1.6 + Math.random() * 1.4, star: i % 2 }); } }

  P.frame = function (dt) {
    var W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), it, t, u, cx, feet, k, i, a, p, pop, ease, gr, x, y, s, hy, icx, spr, now = performance.now();
    if (!cur || !W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g = cv.getContext('2d');
    cur.t += Math.min(dt, 0.05); it = cur.it; t = cur.t;
    if (!ready && now >= openAt && t >= OPEN) { ready = true; $('present').classList.add('zb-ready'); }
    u = Math.min(W / 1180, H / 820); cx = W * 0.5; feet = H * 0.69; pop = clamp((t - HIT) / 0.22, 0, 1); ease = 1 - (1 - pop) * (1 - pop);
    s = H * 0.51 / 178 * (TALL[cur.wear.h] || 1) * (cur.wear.w === 'uchiwa' ? 0.8 : it.k === 'w' ? 0.88 : 1); hy = feet - 96 * s; icx = it.k === 'p' ? cx : cx - 372 * u;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineCap = g.lineJoin = 'round';
    gr = g.createRadialGradient(cx, H * 0.45, 20 * u, cx, H * 0.45, W * 0.62); gr.addColorStop(0, cur.bg[0]); gr.addColorStop(0.5, cur.bg[1]); gr.addColorStop(1, cur.bg[2]);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // 回る光のすじ
    g.save(); g.translate(cx, H * 0.45); g.rotate(t * 0.22); g.fillStyle = 'rgba(255,236,150,' + (0.26 * ease).toFixed(3) + ')'; g.beginPath();
    for (i = 0; i < 12; i++) { a = i * TAU / 12; g.moveTo(0, 0); g.lineTo(Math.cos(a - 0.1) * W, Math.sin(a - 0.1) * W); g.lineTo(Math.cos(a + 0.1) * W, Math.sin(a + 0.1) * W); }
    g.fill(); g.restore();
    g.globalAlpha = 0.3 + 0.6 * ease; Art.put(g, Art.glow, cx, H * 0.45, (13 + 0.7 * Math.sin(t * 3)) * u); g.globalAlpha = 1;
    if (!cur.hit && t >= HIT) { cur.hit = true; burst(cx, hy, u); ZB.Sfx.unlock(); if (it.strong) ZB.Sfx.best(); }
    // 足もと：金の丸い台
    T.ell(g, cx, feet + 14 * u, 236 * u, 40 * u, INK); T.ell(g, cx, feet + 8 * u, 230 * u, 36 * u, '#e8a02c'); T.ell(g, cx, feet, 226 * u, 33 * u, '#ffd84a'); T.ell(g, cx, feet, 196 * u, 24 * u, '#fff0a8');
    // 主人公（よろこんで はねる）
    y = feet + 4 * u - (cur.hit ? Math.abs(Math.sin((t - HIT) * 4.6)) * 26 * u * Math.max(0.25, 1 - (t - HIT) * 0.24) : 0); a = cur.hit ? 1 + 0.12 * Math.max(0, 1 - (t - HIT) / 0.2) : 1;
    if (it.k === 't' && cur.hit) { g.save(); g.translate(cx - 60 * u, hy); g.rotate(-0.4 + 0.05 * Math.sin(t * 2)); k = 1.9 * u * ease; spr = cur.icon; g.globalAlpha = 0.95; g.drawImage(spr.c, -spr.w * k * 0.62, -spr.h * k / 2, spr.w * k, spr.h * k); g.globalAlpha = 1; g.restore(); }
    Art.putX(g, cur.hit ? cur.now : cur.old, cx, y, s * a, s * (2 - a));
    if (cur.pet) { k = it.k === 'p' ? s * 1.5 : s * 0.62; x = it.k === 'p' ? cx + 322 * u : cx + 236 * u; p = it.k === 'p' ? clamp((t - 0.05) / HIT, 0, 1) : 1; if (it.k !== 'p' || cur.hit || p > 0) Art.petTo(g, cur.pet, cur.hit, x + (1 - p) * W * 0.5, feet + 26 * u - (Art.petFly[cur.pet] ? 60 * u : 0) - (cur.hit ? Math.abs(Math.sin((t - HIT) * 5.4 + 1)) * 26 * u : Math.sin(p * Math.PI) * 170 * u), k); }
    // もらった品：落ちてきて → となりに 大きく（どれが ふえたのか）
    spr = cur.icon;
    if (it.k !== 'p' && it.k !== 't') {
      k = Math.min(250 / spr.w, 210 / spr.h) * u;
      if (!cur.hit) { p = t / HIT; g.save(); g.translate(cx, -150 * u + (hy + 90 * u) * p * p); g.rotate((1 - p) * -6); g.drawImage(spr.c, -spr.w * k / 2, -spr.h * k / 2, spr.w * k, spr.h * k); g.restore(); }
      else {
        k *= ease * (it.k === 'w' ? 1.5 : 1.12); g.save(); g.translate(icx, H * 0.42 + Math.sin(t * 2.6) * 9 * u); g.globalAlpha = 0.95; Art.put(g, Art.glow, 0, 0, 6.6 * u * ease); g.globalAlpha = 1; T.disc(g, 0, 0, 134 * u * ease, 'rgba(27,32,80,0.34)');
        g.rotate(Math.sin(t * 1.7) * 0.07 + (it.k === 'w' ? -0.7 : 0)); g.drawImage(spr.c, -spr.w * k / 2, -spr.h * k / 2, spr.w * k, spr.h * k); g.restore();
      }
    }
    // 星が まわる
    if (ease > 0) for (i = 0; i < 14; i++) { a = i * TAU / 14 + t * 0.5; g.globalAlpha = ease * (0.5 + 0.5 * Math.sin(t * 4 + i)); Art.put(g, i % 2 ? Art.star : Art.spark, cx + Math.cos(a) * 292 * u, H * 0.43 + Math.sin(a) * 232 * u, (i % 2 ? 0.62 : 1.3) * u); }
    g.globalAlpha = 1;
    for (i = bits.length - 1; i >= 0; i--) {      // 紙ふぶきと星
      p = bits[i]; p.t += dt; if (p.t > p.L) { bits.splice(i, 1); continue; }
      p.vy += 640 * u * dt; p.vx *= 1 - 0.9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.w * dt;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.globalAlpha = Math.min(1, (p.L - p.t) * 2.4);
      if (p.star) Art.put(g, Art.star, 0, 0, p.s / 18); else { g.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(p.t * 7 + i))); g.fillStyle = p.c; g.fillRect(-p.s * 0.6, -p.s * 0.36, p.s * 1.2, p.s * 0.72); }
      g.restore();
    }
    if (t > HIT && t < HIT + 0.16) { g.globalAlpha = 0.8 * (1 - (t - HIT) / 0.16); g.fillStyle = '#fffbe0'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (cur.hit) {                                 // ことば：上に「もらった！」、下に 名前
      text(cur.word, cx, H * 0.105, fit(cur.word, 88 * u, 'impact', W * 0.8), '#ffe45c', 20 * u, 'impact', pop < 1 ? 0.4 + 0.75 * pop : 1 + 0.14 * Math.max(0, 1 - (t - HIT - 0.22) / 0.14), -0.035);
      if (cur.top) text(cur.top, cx, H * 0.105 + 62 * u, 27 * u, '#ffd0a0', 7 * u, 'round', ease);
      text(cur.name, cx, H * 0.79, fit(cur.name, 50 * u, 'pop', W * 0.62), '#ffffff', 12 * u, 'pop', 0.6 + 0.4 * ease);
    }
  };
})();
