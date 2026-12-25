/*
 * ほしのぼり — 起動。部品をつなぎ、テスト用フック（window.__KG）を公開する。
 */
(function () {
  'use strict';
  var KG = globalThis.KG, NB = globalThis.NB, P = KG.Platform;
  var $ = function (id) { return document.getElementById(id); };

  P.init({ orientation: 'landscape' });
  var profile = P.requirePlayer('../index.html');
  if (!profile) return;                       // ランチャーへ移動中

  // 尾・マフラーの色＝プレイヤーの色（青い空の上で見分けやすい色）
  var COLORS = { aoi: '#ff6b9a', yuki: '#ffc93c', guest: '#7be08a' };
  var color = COLORS[profile.id] || COLORS.guest;
  var app = $('app');
  var settings = profile.settings || {};
  document.documentElement.style.setProperty('--nb-me', color);
  app.setAttribute('data-side', settings.padSide === 'left' ? 'left' : 'right');
  app.setAttribute('data-grade', profile.grade >= 4 ? 'hi' : 'lo');

  // ?seed=123 で出題の乱数を固定する
  var rng = null, seed = parseInt(P.query('seed'), 10);
  if (!isNaN(seed)) {
    var a = seed >>> 0;
    rng = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var tx = NB.Text.get(profile.grade);
  var Sfx = NB.Sfx, G = NB.Game, UI = NB.UI, R = NB.Render;
  // 記号キーは人ごとに固定（小2は数字だけ、小5は ． と 分の）
  var pad = KG.Pad.mount($('pad'), { layout: settings.padLayout === 'calc' ? 'calc' : 'phone', symbols: KG.Pad.symbolsFor(profile) });

  Sfx.setVolume(settings);
  NB.Art.init(color);
  G.init({ profile: profile, rng: rng });
  var save = G.S.save;
  var ids = NB.Art.CHARA_IDS;
  var chara = ids.indexOf(P.query('chara')) >= 0 ? P.query('chara') : ids.indexOf(save.chara) >= 0 ? save.chara : profile.grade >= 4 ? 'hoshi' : 'usagi';
  UI.init({ tx: tx, profile: profile, pad: pad });
  R.init($('sky'), { tx: tx, color: color, chara: chara });
  NB.onProfile = function (p) { profile = p; };

  pad.onKey(G.onKey);

  // 最初のタップ：指を離した瞬間に音を解除する（iOS は pointerdown を「ユーザー操作」と認めない）
  P.onTap($('btnStart'), function () {
    Sfx.unlock();
    Sfx.start();
    G.start();
  }, { on: 'up', sound: false });
  P.onTap($('btnPause'), function () { G.pause('button'); });
  P.onTap($('btnResume'), function () { G.resume(); }, { on: 'up' });
  P.onTap($('btnQuit'), function () { G.quit(); }, { on: 'up' });
  P.onTap($('btnQuit2'), function () { G.quit(); }, { on: 'up' });
  P.onTap($('btnChara'), function () {
    chara = ids[(ids.indexOf(chara) + 1) % ids.length];
    R.setChara(chara);
    G.S.save.chara = chara;
    KG.Store.saveSoon(G.S.profile);
  });

  window.__KG = {
    game: 'nobori',
    state: G.hook,
    events: G.S.events,
    perf: P.perf,
  };

  // Canvas に文字を描く前にフォントを待つ（待たないと最初の数フレームが別の書体になる）
  R.portrait($('titleArt'), chara);
  P.loadFonts(['KG Round', 'KG Impact', 'KG Pop'], 2500).then(function () {
    R.relayout();
    P.loop(function (dt, now) {
      G.update(dt, now);
      UI.tick(dt);
      R.frame(dt);
    });
  });
})();
