/*
 * ズバッと！ほしがえし — 起動（プレイヤー・フォント・絵の準備・ループ・テスト用のフック）
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var P = KG.Platform;
  var G = ZB.Game, R = ZB.Render, F = ZB.Field, Fx = ZB.Fx, Sfx = ZB.Sfx, UI = ZB.UI;

  P.init({ orientation: 'landscape' });
  var profile = P.requirePlayer('../index.html');
  if (!profile) return;          // ランチャーへ移動中

  ZB.Text.use(profile.grade);
  Sfx.init(profile);

  // ?seed=123 で出題の乱数を固定できる
  var rng = null, seed = parseInt(P.query('seed'), 10);
  if (!isNaN(seed)) {
    rng = function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var frames = [];               // 直近のフレーム時間（性能の計測用）
  window.__KG = {
    game: 'zuba',
    state: function () { return G.state(); },
    events: G.events,
    perf: P.perf,
    debug: { frames: frames, game: G.debug },
  };

  var canvas = document.getElementById('cv');
  var started = false;

  function boot() {
    if (started) return;
    started = true;
    ZB.Art.build(profile.id, 2);
    R.init(canvas);
    var fit = P.fitCanvas(canvas, { maxDpr: 2, onResize: function (w, h, dpr) { R.resize(w, h, dpr); } });
    if (fit.w) R.resize(fit.w, fit.h, fit.dpr);
    R.mirror = (P.query('side') || (profile.settings && profile.settings.padSide)) === 'left';

    UI.init(profile, {
      key: G.onKey,
      start: function () { Sfx.start(); G.startBattle(); },
      retry: function () { Sfx.retry(); G.startBattle(); },
      pause: G.pause,
      resume: G.resume,
      quit: function () { P.go('../index.html'); },
    });
    G.init({ profile: profile, ui: UI, rng: rng });
    P.onPause(G.onPause);
    P.onResume(G.onResume);
    window.addEventListener('pointerdown', G.touch, true);

    var last = 0;
    P.loop(function (dt, now) {
      if (last) { frames.push(now - last); if (frames.length > 1200) frames.shift(); }
      last = now;
      var t = performance.now();
      G.update(dt, t);
      var simDt = dt * Fx.timeScale(t);
      F.update(dt, simDt);
      Fx.update(dt, simDt, F.u);
      R.draw(F.rt);
    });
  }

  // Canvas に文字を描く前にフォントを待つ（待たないと最初の文字が別の書体になる）
  P.loadFonts(['KG Round', 'KG Impact', 'KG Pop'], 2500).then(boot, boot);
})();
