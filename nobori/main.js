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
  // ランチャーから直接入る入口：?go=toku:pi・toku:kuku7（とっくんが そのまま始まる）・?go=ta（タイムアタックの種目の一覧）・?go=honban（本番 10問。小5）。
  //   &back=table ＝「おわる」でランチャーの九九の表へ もどる。&from=launcher ＝ ランチャーから来た（「タップして スタート」をはさまない。きょうの控えは ランチャーが もう取っている）
  var go = String(P.query('go') || ''), honban = go === 'honban' && profile.grade >= 4, fromHome = P.query('from') === 'launcher', goTa = /^ta:([a-z0-9_]+)$/.exec(go), goToku = /^toku:([a-z]+[2-9]?)$/.exec(go), goId = goToku ? ({ rev: 'inv', gyaku: 'inv', kufu: 'trick' }[goToku[1]] || goToku[1]) : '';
  if (goId && !NB.Toku.find(profile.grade, goId)) goId = '';
  if (P.query('back') === 'table') { NB.backTo = '../index.html?open=table'; tx.quit = tx.backTable; tx.dock.quit = tx.backTableDock; app.setAttribute('data-back', 'table'); }
  G.init({ profile: profile, rng: rng, way: P.query('way'), keepToku: false, direct: !fromHome && !go });      // ?way=umi は確認用（その道から始める）
  var save = G.S.save;
  if (goId) NB.Toku.pick(save, goId, Date.now());
  // キャラクター：?chara= は確認用（まだ なかまでないキャラクターも出せる）。保存にあるものは、なかまになっているときだけ
  var picked = C.charaOpen(save, save.chara), chara = NB.Art.chara[P.query('chara')] ? P.query('chara') : picked ? save.chara : C.starters(profile.grade)[0];
  var pickFirst = (!picked && !P.query('chara')) || P.query('pick') === '1';      // まだ選んでいない子：タイトルに「だれと とぶ？」を出す（1タップで選んで、そのまま始まる）
  UI.init({ tx: tx, profile: profile, pad: pad, save: save });
  R.init($('sky'), { tx: tx, color: color, chara: chara });
  Home.init({ tx: tx, profile: profile });
  NB.ZoneFx.init();
  NB.Present.init({ tx: tx, profile: profile });
  NB.DrillView.init({ tx: tx });
  Drill.init();
  Hub.init();
  NB.onProfile = function (p) { profile = p; };
  // タイトル：2日目からは「きのうの続き」と「きょうやること」が見える
  Home.titleTodo(Hub.titleInfo());

  pad.onKey(G.onKey);

  // 最初のタップ：指を離した瞬間に音を解除する（iOS は pointerdown を「ユーザー操作」と認めない）
  function start() {
    Sfx.unlock();
    Sfx.start();
    G.start();
    requestAnimationFrame(G.holdStart);       // 待機の画面が1回 描かれてから、もう一度数えなおす（画面づくりが重い端末でも、2度たたきの守りが短くならない）
  }
  P.onTap($('btnStart'), start, { on: 'up', sound: false });
  if (pickFirst) {
    app.setAttribute('data-pick', '1');
    Home.pick(C.starters(profile.grade), function (id) {
      if (G.S.scene !== 'title') return;
      Hub.wear(id);
      start();
      Sfx.poke(id, 0);
      R.joy(0.1);
      app.removeAttribute('data-pick');
      NB.Game._.ev('pick', { id: id });
    });
  }
  // タイトルに立っている子を つつくと、その子が こたえる
  P.onTap($('titleChara'), function () { NB.RenderTitle.poke(tx.pokeSay[R.charaId()], function (k) { Sfx.unlock(); Sfx.poke(R.charaId(), k); }); }, { on: 'up', sound: false });
  P.onTap($('btnPause'), function () { G.pause('button'); });
  P.onTap($('btnResume'), function () { G.resume(); }, { on: 'up' });
  P.onTap($('btnQuit'), function () { G.quit(); }, { on: 'up' });
  P.onTap($('btnQuit2'), function () { G.quit(); }, { on: 'up' });
  P.onTap($('btnTitleBack'), function () { G.quit(); }, { on: 'up' });
  // 待機・結果の画面の下の入口 → 入口の先の画面 → もどる。図鑑の中の見出し（ずかん・キャラ）も同じ
  ['toku', 'drills', 'more', 'zukan'].forEach(function (name) {
    P.onTap(document.querySelector('.nb-dock [data-kg-act="' + name + '"]'), function () { Hub.open(name === 'zukan' ? Hub.album() : name); }, { on: 'up', sound: false });
  });
  ['zukan', 'chara', 'deco'].forEach(function (name) {
    P.onTap(document.querySelector('.nb-tabs [data-kg-act="' + name + '"]'), function () { Hub.open(name); }, { on: 'up', sound: false });
  });
  // タイトルの絵を押した子に、どこを押すのかを見せる（ボタンが1回はずむ）
  P.onTap($('title'), function (e) { if (e.target !== $('titleChara') && (!e.target.closest || !e.target.closest('button'))) UI.pokeStart(); }, { sound: false });
  P.onTap($('btnBack'), function () { Hub.back(); }, { on: 'up' });
  P.onTap($('btnDrillBack'), function () { Hub.back(); }, { on: 'up' });

  // 直接入る入口・ランチャーから来たとき：タイトルをとばして、すぐ始められる所へ（まだ だれと とぶか えらんでいない子は、えらぶ画面から）。音は、最初に画面をさわって 指を離したときに解除される
  function goStart() {
    if (!goToku && go !== 'ta' && !goTa && !honban && (!fromHome || pickFirst)) return;      // その学年に無い特訓なら、ふつうの回の待機の画面を出す
    var off = function () { Sfx.unlock(); };
    window.addEventListener('pointerup', off, { once: true });
    G.start();
    if (go === 'ta' || goTa || honban) Hub.open('drills', { list: true });
    if (honban || goTa) Hub.startDrill(honban ? 'honban' : goTa[1]);
  }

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
    goStart();
    P.loop(function (dt, now) {
      if (Drill.active()) {
        // タイムアタックの間は、階段の絵（drillview.js）
        Drill.update(dt, now);
        NB.DrillView.frame(dt);
        return;
      }
      NB.Puppet.tick(dt);
      if (G.S.scene === 'title') { NB.RenderTitle.frame(dt); return; }        // タイトルの間は、かくれている空を描かない
      G.update(dt, now);
      UI.tick(dt);
      if (NB.Present.active()) { NB.Present.frame(dt); return; }              // 「もらった！」の間は、うしろの空を描かない
      R.frame(dt);
    });
  });
})();
