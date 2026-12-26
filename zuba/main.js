/*
 * ズバッと！ほしがえし — 起動（プレイヤー・フォント・絵の準備・ループ・テスト用のフック）
 * 画面の流れ：タイトル →（はじめての子は そのまま最初の合戦／2回目からは 地図）→ 合戦 → 結果 →「つぎへ！・もう1回！」か「ちずへ」。
 * 重い準備は合戦のはじめの1フレームに集めない：
 *   - タイトルを出している間に、1フレームに1つずつ：合戦の大きさの背景（タイトルは全画面、合戦は左 61%）・武将の絵・よく出る文字
 *   - タイトルのタップの直後に：音の解錠と BGM の譜面の読み取り。合戦の開始はその次のフレーム
 *   - 地図で合戦をえらんだとき・結果の画面の間に：次のステージの配色の背景
 * 地図・旗ちょう・きがえ の間は、戦場を描かない（絵の準備だけ1フレームに1つ進める）。
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var P = KG.Platform;
  var G = ZB.Game, R = ZB.Render, F = ZB.Field, Fx = ZB.Fx, Sfx = ZB.Sfx, UI = ZB.UI, Art = ZB.Art, Meta = ZB.Meta, Home = ZB.Home;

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
  var started = false, starting = false, lastD = null;
  var fixed = P.query('stage') || null;          // ?stage= でステージを固定しているときは、地図を通らない（タイトル → その合戦）

  // 合戦のときの戦場の大きさ（タイトルの間は右の列が隠れていて、戦場が全画面になっている）
  function playSize() {
    var side = document.getElementById('side'), field = document.getElementById('field'), w, h;
    side.style.display = 'flex'; side.style.visibility = 'hidden';
    w = field.clientWidth; h = field.clientHeight;
    side.style.display = ''; side.style.visibility = '';
    return { w: w, h: h };
  }

  // 次の合戦で使う絵を、少しずつ先に作る
  var warmed = false;
  function prewarm(stage) {
    var s = playSize();
    R.prepare(s.w, s.h, stage.bg);
    R.later(function () { Art.label(ZB.T('battleGo'), 'banner'); Art.label(ZB.Text.stageName(stage), 'sub'); });
    if (warmed) return;                            // ここから下は1回だけ（ステージによらない絵）
    warmed = true;
    ['duel', 'gen', 'nige'].forEach(function (k) { R.later(function () { Art.warmBoss(k); }); });
    R.later(ZB.Strike.warm);
    R.later(function () { Art.label(ZB.T('ikioi'), 'note'); Art.label(ZB.T('hudToBest'), 'note'); });
  }

  // 合戦をはじめる。音の準備（解錠・譜面の読み取り）を先に済ませ、合戦の開始は次のフレームに回す。
  // stageId を省くと、つぎに行く所（地図の道順。?stage= があれば そのステージ）
  function begin(sound, stageId) {
    if (starting) return;
    starting = true;
    sound();
    Sfx.warm();
    // rAF 1回だと、タップと同じフレームの中で呼ばれる（入力の処理 → rAF の順）。2回で、確実に次のフレームへ
    requestAnimationFrame(function () { requestAnimationFrame(function () { starting = false; G.startBattle(fixed ? null : stageId); }); });
  }
  function onMap() { var sc = G.scene; return sc === 'home' || sc === 'flags' || sc === 'dress'; }

  function boot() {
    if (started) return;
    started = true;
    var save0 = G.loadSave(profile), stage0 = ZB.Stages.pick(save0, fixed);
    Art.build(profile.id, 2, stage0, Meta.wear(save0));
    R.init(canvas);
    R.setStage(stage0);
    var fit = P.fitCanvas(canvas, { maxDpr: 2, onResize: function (w, h, dpr) { R.resize(w, h, dpr); } });
    if (fit.w) R.resize(fit.w, fit.h, fit.dpr);
    R.mirror = (P.query('side') || (profile.settings && profile.settings.padSide)) === 'left';

    UI.init(profile, {
      key: G.onKey,
      // タイトルのタップ（音の解錠）：はじめての子は そのまま最初の合戦へ。2回目からは 地図へ
      start: function () {
        if (G.scene !== 'title' || starting) return;
        if (G.X.save.battles > 0 && !fixed) { Sfx.enter(); G.toHome(null); } else begin(Sfx.start, null);
      },
      retry: function () { if (G.scene === 'result') begin(Sfx.retry, lastD ? lastD.target : null); },             // つぎへ！・もう1回！・おいかける！
      again: function () { if (G.scene === 'result') begin(Sfx.retry, lastD ? lastD.stage : null); },              // 同じ合戦を もう1回
      map: function () { if (G.scene === 'result' && !starting) { Sfx.page(); G.toHome(G.lastNews); G.lastNews = null; } },
      pause: G.pause,
      resume: G.resume,
      quit: function () { if (fixed) P.go('../index.html'); else G.quitBattle(); },                                // 合戦をやめて 地図へ
    });
    Home.init(profile, {
      go: function (stageId) { if (G.scene === 'home' && Meta.open(G.X.save, stageId)) begin(Sfx.go, stageId); },   // しゅつじん！
      back: function () { P.go('../index.html'); },                                                                // ランチャーへ
      picked: function (st) { prewarm(st); },                                                                      // えらんだ合戦の背景を先に作る
    });
    F.onStomp = function () { Sfx.stomp(); };
    G.onBattle = function (st) { R.setStage(st); };              // 配色・敵の見た目をステージに合わせる
    G.onHome = function (news) { Home.show(news); };
    G.onResult = function (d) {                                  // 結果の画面の間に、次のステージの絵を用意する
      lastD = d;
      var next = ZB.Stages.get(d.target);
      if (next && next.bg !== G.X.stage.bg) prewarm(next);
      // 新しく開いたものは、すぐ身につく（結果の画面の主人公が変わる。きがえの画面で もどせる）
      if (d.news && d.news.unlocks.length) R.later(function () { Art.setWear(Meta.wear(G.X.save)); });
    };
    G.init({ profile: profile, ui: UI, rng: rng, stage: fixed });
    Home.title();                                                // 2日目からは「きのうの つづき」と「きょうやること」
    P.onPause(G.onPause);
    P.onResume(G.onResume);
    // 開いたまま日付が変わっていることがある：もどってきたら「きょうのこと」を数え直す
    P.onResume(function () { if (G.scene === 'title') Home.title(); else if (G.scene === 'home') Home.refresh(null); });
    window.addEventListener('pointerdown', G.touch, true);
    prewarm(stage0);

    var last = 0;
    P.loop(function (dt, now) {
      if (last) { frames.push(now - last); if (frames.length > 1200) frames.shift(); }
      last = now;
      var t = performance.now();
      G.update(dt, t);
      if (onMap()) { R.pump(); return; }           // 地図・旗ちょう・きがえ：戦場は見えないので描かない
      var simDt = dt * Fx.timeScale(t);
      F.update(dt, simDt);
      Fx.update(dt, simDt, F.u);
      R.draw(F.rt);
    });
  }

  // Canvas に文字を描く前にフォントを待つ（待たないと最初の文字が別の書体になる）
  P.loadFonts(['KG Round', 'KG Impact', 'KG Pop'], 2500).then(boot, boot);
})();
