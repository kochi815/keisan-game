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
  var Sfx = NB.Sfx, G = NB.Game, UI = NB.UI, R = NB.Render, Hub = NB.Hub, Home = NB.Home, Drill = NB.Drill, C = NB.Collect;
  // 記号キーは人ごとに固定（小2は数字だけ、小5は ． と 分の）
  var pad = KG.Pad.mount($('pad'), { layout: settings.padLayout === 'calc' ? 'calc' : 'phone', symbols: KG.Pad.symbolsFor(profile) });

  Sfx.setVolume(settings);
  NB.Art.init(color);
  G.init({ profile: profile, rng: rng });
  var save = G.S.save;
  // キャラクター：?chara= は確認用（まだ なかまでないキャラクターも出せる）。保存にあるものは、なかまになっているときだけ
  var chara = NB.Art.chara[P.query('chara')] ? P.query('chara') : C.charaOpen(save, save.chara) ? save.chara : profile.grade >= 4 ? 'hoshi' : 'usagi';
  UI.init({ tx: tx, profile: profile, pad: pad, save: save });
  R.init($('sky'), { tx: tx, color: color, chara: chara });
  Home.init({ tx: tx, profile: profile });
  NB.ZoneFx.init();
  NB.DrillView.init({ tx: tx });
  Drill.init();
  Hub.init();
  NB.onProfile = function (p) { profile = p; };
  // タイトル：2日目からは「きのうの続き」と「きょうやること」が見える
  Home.titleTodo(Hub.titleInfo());

  pad.onKey(G.onKey);

  // 最初のタップ：指を離した瞬間に音を解除する（iOS は pointerdown を「ユーザー操作」と認めない）
  P.onTap($('btnStart'), function () {
    Sfx.unlock();
    Sfx.start();
    G.start();
    requestAnimationFrame(G.holdStart);       // 待機の画面が1回 描かれてから、もう一度数えなおす（画面づくりが重い端末でも、2度たたきの守りが短くならない）
  }, { on: 'up', sound: false });
  P.onTap($('btnPause'), function () { G.pause('button'); });
  P.onTap($('btnResume'), function () { G.resume(); }, { on: 'up' });
  P.onTap($('btnQuit'), function () { G.quit(); }, { on: 'up' });
  P.onTap($('btnQuit2'), function () { G.quit(); }, { on: 'up' });
  P.onTap($('btnTitleBack'), function () { G.quit(); }, { on: 'up' });
  // 待機・結果の画面の下の入口 → 入口の先の画面 → もどる。図鑑の中の見出し（ずかん・キャラ・にがて）も同じ
  ['toku', 'drills', 'zukan'].forEach(function (name) {
    P.onTap(document.querySelector('.nb-dock [data-kg-act="' + name + '"]'), function () { Hub.open(name); }, { on: 'up', sound: false });
  });
  ['zukan', 'chara', 'hoshi'].forEach(function (name) {
    P.onTap(document.querySelector('.nb-tabs [data-kg-act="' + name + '"]'), function () { Hub.open(name); }, { on: 'up', sound: false });
  });
  // 結果の知らせ：なかまになった子・図鑑に ふえたものは、押すと その場所へ行く
  P.onTap($('resHead'), function () { if ($('resHead').classList.contains('nb-press')) Hub.open('chara', { fresh: true }); }, { on: 'up', sound: false });
  P.onTap($('resTag'), function () { Hub.open('zukan', { fresh: true }); }, { on: 'up', sound: false });
  // タイトルの絵を押した子に、どこを押すのかを見せる（ボタンが1回はずむ）
  P.onTap($('title'), function (e) { if (!e.target.closest || !e.target.closest('button')) UI.pokeStart(); }, { sound: false });
  P.onTap($('btnBack'), function () { Hub.back(); }, { on: 'up' });
  P.onTap($('btnDrillBack'), function () { Hub.back(); }, { on: 'up' });

  window.__KG = {
    game: 'nobori',
    state: G.hook,
    events: G.S.events,
    perf: P.perf,
  };

  // 止まっている間に画面の大きさ・向きが変わったら、空を1回だけ描きなおす（一時停止のまま縦にして戻すと、うしろの空が真っ暗になった）
  function redraw() {
    if (!P.paused) return;
    R.relayout();
    if (Drill.active()) NB.DrillView.frame(0); else R.frame(0);
  }
  window.addEventListener('resize', function () { [60, 350, 900].forEach(function (ms) { setTimeout(redraw, ms); }); });

  // Canvas に文字を描く前にフォントを待つ（待たないと最初の数フレームが別の書体になる）
  R.portrait($('titleArt'), chara);
  P.loadFonts(['KG Round', 'KG Impact', 'KG Pop'], 2500).then(function () {
    R.relayout();
    P.loop(function (dt, now) {
      if (Drill.active()) {
        // タイムアタックの間は、階段の絵（drillview.js）
        Drill.update(dt, now);
        NB.DrillView.frame(dt);
        return;
      }
      G.update(dt, now);
      UI.tick(dt);
      R.frame(dt);
    });
  });
})();
