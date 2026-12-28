/*
 * ズバッと！ほしがえし — つぎの しゅう が始まる場面（8つの国をぜんぶ取り終えたとき。何しゅう目でも）
 *   ① 金の空：主人公と なかまが ならんで とびはねる。「ぜんぶの 国を とりかえした！」と、あつめた★・おうかん
 *   ② 空が夜になり、地ひびき。大王の かげが せり上がる。「2しゅうめ　さくらの きせつ」→「うけて たつ！」で地図へ
 * 地図の上に重ねる1枚（場面は home のまま）。絵は この場面の間だけ requestAnimationFrame で動かす。文言は text.js、季節は stages.js の SEASONS。
 * とちゅうで画面を閉じても、つぎに地図へ来たときに もう1回 始まる（save.lapSeen は「うけて たつ！」で進む）。
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var T = ZB.T, Art = ZB.Art, Stages = ZB.Stages;
  var L = (ZB.Lap = {});
  var $ = function (id) { return document.getElementById(id); };
  var on = false, t0 = 0, raf = 0, cv = null, g = null, W = 0, H = 0, u = 1, dpr = 1, season = null, col = null, boss = null, done = null, friends = [], timers = [];
  var FACE = [0, 4, 2, 6, 3, 5, 1, 7];             // せり上がってくる大王（国の番号）：しゅうごとに ちがう相手（草原 → 噴火 → 雪だるま → かみなり …）
  var TURN = 3.0, READY = 4.6;                     // ② が始まる秒・ボタンが出る秒

  L.init = function (fn) {
    done = fn;
    KG.Platform.onTap($('lapGo'), function () { if (on && sec() >= READY) L.close(); }, { sound: false });
  };
  L.open = function () { return on; };
  function sec() { return (performance.now() - t0) / 1000; }
  function later(s, fn) { timers.push(setTimeout(function () { if (on) fn(); }, s * 1000)); }

  L.show = function (save, color) {
    var box = $('lapShow'), lap = save.lap, st = Stages.at(0, lap);
    if (on) return;
    on = true; t0 = performance.now(); col = color; season = Stages.seasonOf(lap); friends = ZB.Meta.friends(save).slice(0, 6);
    boss = Art.makeBoss('gen', '★', 0, Stages.at(FACE[(lap - 2) % FACE.length] * 3 + 2, lap).look);
    $('lapA').textContent = T('lapAll'); $('lapASub').textContent = T('lapAllSub', ZB.Meta.starCount(save), ZB.Meta.crownCount(save));
    $('lapCome').textContent = T('lapCome'); $('lapB').textContent = T('lapN', lap); $('lapSeason').textContent = T('season_' + season.id);
    $('lapSub').textContent = T('lapSub'); $('lapGo').textContent = T('lapGo');
    box.className = 'zb-lapshow zb-on';
    cv = $('lapCv'); W = box.clientWidth; H = box.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1); u = Math.min(W / 1180, H / 820);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); g = cv.getContext('2d');
    KG.Platform.tapGuard(READY * 1000);
    ZB.Sfx.lap(0);
    later(TURN - 0.5, function () { ZB.Sfx.lap(1); });
    later(TURN, function () { box.className = 'zb-lapshow zb-on zb-turn'; });
    later(READY - 0.9, function () { ZB.Sfx.lap(2); });
    later(READY, function () { box.className = 'zb-lapshow zb-on zb-turn zb-ready'; });
    ZB.Game.log('lapshow', { lap: lap, stage: st.id });
    raf = requestAnimationFrame(frame);
  };
  L.close = function () {
    on = false; cancelAnimationFrame(raf); timers.forEach(clearTimeout); timers.length = 0;
    $('lapShow').className = 'zb-lapshow';
    ZB.Sfx.go();
    KG.Platform.tapGuard(400);
    if (done) done();
  };

  function skyOf(stops) { var gr = g.createLinearGradient(0, 0, 0, H * 0.72); stops.forEach(function (q) { gr.addColorStop(q[0], q[1]); }); return gr; }
  var GOLDSKY = [[0, '#3a6cc0'], [0.45, '#8db0e8'], [0.76, '#ffd6a0'], [1, '#fff0b8']];
  function ease(k) { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); }

  function frame() {
    if (!on) return;
    raf = requestAnimationFrame(frame);
    var t = sec(), night = ease((t - TURN + 0.6) / 1.0), hy = H * 0.72, i, a, x, y, k, s, fall = { haru: 'petal', aki: 'leaf', fuyu: 'snow', natsu: 'firefly' }[season.id];
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (night < 1) { g.globalAlpha = 1; g.fillStyle = skyOf(GOLDSKY); g.fillRect(0, 0, W, H); }
    if (night > 0) { g.globalAlpha = night; g.fillStyle = skyOf(season.sky[0]); g.fillRect(0, 0, W, H); }
    // ① 金の光の筋と、とびちる星
    if (night < 1) {
      g.save(); g.translate(W / 2, hy); g.rotate(t * 0.12); g.globalAlpha = 0.34 * (1 - night); g.fillStyle = '#fff6cf'; g.beginPath();
      for (i = 0; i < 16; i++) { a = i / 16 * 6.283; g.moveTo(0, 0); g.lineTo(Math.cos(a - 0.09) * W, Math.sin(a - 0.09) * W); g.lineTo(Math.cos(a + 0.09) * W, Math.sin(a + 0.09) * W); g.closePath(); }
      g.fill(); g.restore();
    }
    for (i = 0; i < 70; i++) {                     // 空に残っている、かえした星
      x = ((i * 0.618034) % 1) * W; y = ((i * 0.381966 + 0.07) % 1) * H * 0.62;
      g.globalAlpha = (0.5 + 0.5 * Math.sin(t * 2 + i)) * (0.5 + 0.5 * night);
      Art.put(g, i % 6 ? Art.spark : Art.star, x, y, u * (0.35 + 0.5 * ((i * 0.27) % 1)));
    }
    // ② 大王の かげが せり上がる
    k = ease((t - TURN) / 1.1);
    if (k > 0) {
      s = 2.15 * u; y = hy + 58 * u + (1 - k) * 420 * u + (t < TURN + 1.3 ? Math.sin(t * 60) * 5 * u : 0);
      g.globalAlpha = 0.55 * k; Art.put(g, Art.glowR, W * 0.5, y - 130 * s, s * 5.6 + Math.sin(t * 3) * 0.2);
      g.globalAlpha = 1;
      Art.put(g, boss.base, W * 0.5, y, s); boss.plates.forEach(function (p) { Art.put(g, p, W * 0.5, y, s); });
      g.globalAlpha = 0.34 * (1 - ease((t - TURN - 1.0) / 0.8)); g.fillStyle = '#0a0a2a'; g.fillRect(0, 0, W, H);
    }
    // 地面
    g.globalAlpha = 1; g.fillStyle = '#a8c46a'; g.beginPath(); g.ellipse(W / 2, H * 1.18, W * 0.95, H * 0.48, 0, 0, 6.283); g.fill();
    if (night > 0) { g.globalAlpha = night; g.fillStyle = season.ground[0]; g.beginPath(); g.ellipse(W / 2, H * 1.18, W * 0.95, H * 0.48, 0, 0, 6.283); g.fill(); }
    g.globalAlpha = 1;
    // 主人公と なかま：①では とびはねる、②では ふんばって見上げる
    var hop = night < 0.5 ? Math.abs(Math.sin(t * 6)) * 34 * u * (1 - night * 2) : 0, gy = H * 0.9;
    // なかま：①では 主人公の左右に3人ずつ、②では 左はしに 2列（まん中のボタンと 主人公に かくれない所）。うしろの列から描く
    for (i = friends.length - 1; i >= 0; i--) {
      x = (i < 3 ? 0.1 + 0.105 * i : 0.69 + 0.105 * (i - 3)) * (1 - night) + (0.055 + 0.088 * (i % 3) + (i < 3 ? 0 : 0.044)) * night;
      Art.put(g, Art.foe(friends[i], 'joy'), W * x, gy + 24 * u - (i < 3 ? 0 : 66 * u * night) - (night < 0.5 ? Math.abs(Math.sin(t * 6.4 + i)) * 26 * u : 0), 0.6 * u);
    }
    x = W * (0.5 + 0.34 * night);
    ZB.MapArt.heroTo(g, x, gy - hop, 1.5 * u * (1 - 0.12 * night), night < 0.5 ? (hop > 8 * u ? 'joy' : 'stand') : 'tame', night < 0.5 ? null : -1.9);
    // 季節の ふるもの
    if (night > 0) for (i = 0; i < 46; i++) {
      a = (i * 0.618034) % 1; k = 0.7 + 0.6 * ((i * 0.381966) % 1);
      x = ((a * W + t * 46 * k * u + Math.sin(t * 1.2 * k + i) * 34 * u) % (W + 60)) - 30; y = fall === 'firefly' ? H * (0.45 + 0.5 * ((i * 0.27) % 1)) + Math.sin(t * k + i) * 30 * u : ((((i * 0.381966) % 1) * H + t * 70 * k * u) % (H + 60)) - 30;
      g.globalAlpha = night * (fall === 'firefly' ? 0.4 + 0.6 * Math.max(0, Math.sin(t * 2 * k + i)) : 0.95);
      g.save(); g.translate(x, y); if (fall === 'petal' || fall === 'leaf') g.rotate(t * 1.6 * k + i); g.scale(1.5 * u * k, 1.5 * u * k); Art.put(g, Art.falls[fall], 0, 0, 1); g.restore();
    }
    g.globalAlpha = 1;
  }
})();
