/*
 * ズバッと！ほしがえし — 起動（プレイヤー・フォント・絵の準備・ループ・テスト用のフック）
 * ランチャーから来たとき（?from=launcher）は、タイトルを出さない：主人公えらびか 地図（はじめての子は 最初の合戦）から すぐ。音は 最初のタップで鳴りはじめる。
 * 画面の流れ：タイトル →（まだ主人公を えらんでいない子だけ：主人公えらび）→（はじめての子は そのまま最初の合戦／2回目からは 地図）→ 合戦 → 結果 →「つぎへ！・もう1回！」か「ちずへ」。
 * 重い準備は合戦のはじめの1フレームに集めない：
 *   - タイトルを出している間に、1フレームに1つずつ：合戦の大きさの背景（タイトルは全画面、合戦は左 61%）・武将の絵・よく出る文字
 *   - タイトルのタップの直後に：音の解錠と BGM の譜面の読み取り。合戦の開始はその次のフレーム
 *   - 地図で合戦をえらんだとき・結果の画面の間に：次のステージの配色の背景
 * 地図・図鑑・きがえ の間は、戦場を描かない（絵の準備だけ1フレームに1つ進める）。
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var P = KG.Platform, Tune = ZB.Tune;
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
  var warmed = false, wearLate = false;
  function prewarm(stage) {
    var s = playSize();
    R.prepare(s.w, s.h, stage.bg);
    R.later(function () { Art.label(ZB.T('battleGo'), 'banner'); Art.label(ZB.Text.stageName(stage), 'sub'); });
    R.later(function () { Art.warmBoss('gen', ZB.Stages.lookOf(stage)); ZB.Lords.warm(ZB.Stages.lookOf(stage)); });      // つぎのステージの総大将
    warmShow(ZB.Stages.lookOf(stage));
    var foe = G.X.save ? ZB.Strong.target(G.X.save) : '', lord = foe && ZB.Stages.lookOf(ZB.Stages.of(foe, 3, G.X.save.lap || 1));      // 地図で すぐ挑める強敵
    if (foe) { R.later(function () { Art.warmBoss('gen', lord); }); R.later(function () { ZB.Lords.warm(lord); }); warmShow(lord); }
    warmRival(stage);
    if (warmed) { warmFoes(); return; }            // ここから下は1回だけ（ステージによらない絵）
    warmed = true;
    warmHero(); warmFoes();
    R.later(ZB.Strike.warm);
    R.later(function () { Art.label(ZB.T('ikioi'), 'note'); Art.label(ZB.T('hudToBest'), 'note'); Art.label(ZB.T('pushBack'), 'timeGold'); Art.label(ZB.T('flagDown'), 'banner'); });
  }

  // 合戦をはじめる。音の準備（解錠・譜面の読み取り）を先に済ませ、合戦の開始は次のフレームに回す。
  // stageId を省くと、つぎに行く所（地図の道順。?stage= があれば そのステージ）
  // o = { strong: true } … 強敵の合戦
  function begin(sound, stageId, o) {
    if (starting) return;
    starting = true;
    sound();
    Sfx.warm();
    // rAF 1回だと、タップと同じフレームの中で呼ばれる（入力の処理 → rAF の順）。2回で、確実に次のフレームへ
    requestAnimationFrame(function () { requestAnimationFrame(function () { starting = false; G.startBattle(fixed ? null : stageId, o); }); });
  }
  // 戦場が見えない場面（描かない）
  function onMap() { var sc = G.scene; return sc === 'home' || sc === 'flags' || sc === 'dress' || sc === 'pick'; }
  // 大将の見せ場（show.js）：門・わらい顔・あせった顔・体力の棒の顔
  function warmShow(look) {
    R.later(ZB.Show.warm); ['laugh', 'worry'].forEach(function (m) { R.later(function () { Art.moodOf('gen', look, m); }); });
    if (look.indexOf('lord_') === 0) ['', 'worry'].forEach(function (m) { R.later(function () { Art.bossFace(look, m); }); });
  }
  // 主人公の姿勢の絵を、1フレームに1枚ずつ先に作る（はじめて斬る・のけぞるフレームを長くしない）
  function warmHero() { Art.POSES.forEach(function (p) { R.later(function () { Art.heroPose(p); }); }); ZB.Waza.warm().forEach(function (f) { R.later(f); }); if (Art.wear.p !== 'none') R.later(function () { Art.pet(Art.wear.p, false); Art.pet(Art.wear.p, true); }); }
  // その国の 一騎打ちの相手と、大乱戦の ばんちょう
  function warmRival(stage) {
    var rv = ZB.Rivals.of(stage), look = rv.id + (G.X.save && (G.X.save.rival[rv.id] | 0) > 0 ? '+' : '');
    R.later(function () { Art.warmBoss('duel', look); }); R.later(function () { ZB.Lords.warm(rv.id); });
    if (stage.melee) R.later(function () { Art.warmBoss('duel', ZB.Stages.midOf(stage)); });
  }
  // 合戦に出てくる なかまと、もどってきそうな にげモクの絵も先に（出てきたフレームを長くしない）
  function warmFoes() {
    var ids = [];
    try { Meta.weakOf(G.X.save, KG.Learn.summary(profile.learn, Date.now())).forEach(function (w) { var k = ZB.Foes.of(w.skill); if (ids.indexOf(k) < 0) ids.push(k); }); } catch (e) { ids = []; }
    var pals = Meta.friends(G.X.save);
    ids.slice(0, 4).forEach(function (k) { R.later(function () { Art.foe(k, pals.indexOf(k) >= 0 ? 'joy' : 'iji'); }); });
    var id = Meta.helper(G.X.save); Meta.friends(G.X.save).slice(0, 4).concat(id ? [id] : []).forEach(function (k) { R.later(function () { Art.foe(k, 'joy'); }); });
  }

  function boot() {
    if (started) return;
    started = true;
    var save0 = G.loadSave(profile), stage0 = ZB.Stages.pick(save0, fixed);
    Art.build(profile.id, 2, stage0, Meta.wear(save0), Meta.heroOf(save0, profile));
    R.init(canvas);
    R.setStage(stage0);
    var fit = P.fitCanvas(canvas, { maxDpr: 2, onResize: function (w, h, dpr) {
      R.resize(w, h, dpr);
      // 一時停止中（縦向きから横へ戻したとき）は描画のループが止まっている。大きさが変わると Canvas の中身は消えるので、1回だけ描き直す
      if (P.paused && !onMap()) requestAnimationFrame(function () { R.draw(F.rt); });
    } });
    if (fit.w) R.resize(fit.w, fit.h, fit.dpr);
    R.mirror = (P.query('side') || (profile.settings && profile.settings.padSide)) === 'left';

    UI.init(profile, {
      key: G.onKey, waza: G.waza,
      help: function (lv, info) { G.onHelp(lv, info); }, erase: function () { G.onErase(); },      // 助けの段が上がった・わくを たたいて消した（音と演出だけ）
      // タイトルのタップ（音の解錠）：はじめての子は そのまま最初の合戦へ。2回目からは 地図へ
      start: function () {
        if (G.scene !== 'title' || starting) return;
        if (!G.X.save.hero) { Sfx.enter(); G.setScene('pick'); P.tapGuard(350); ZB.Pick.show(picked); return; }      // だれで たたかう？（1回だけ。もう遊んでいる子にも）
        enter();
      },
      next: function () { if (G.scene === 'result') begin(Sfx.retry, lastD ? lastD.target : null); },             // つぎへ
      again: function () { if (G.scene === 'result') begin(Sfx.retry, lastD ? lastD.stage : null); },              // 同じ合戦を もう1回
      dare: function () { if (G.scene === 'result' && lastD) begin(Sfx.retry, (lastD.strong ? lastD.strong.kuni : lastD.dareAt || ZB.Stages.get(lastD.stage).kuni) + '3' + lapTail(lastD.stage), { strong: true }); },      // 強敵に いどむ
      map: function () { if (G.scene === 'result' && !starting) { wearNow(); Sfx.page(); G.toHome(G.lastNews); G.lastNews = null; } },
      pause: G.pause,
      resume: G.resume,
      quit: function () { if (fixed) P.go('../index.html'); else G.quitBattle(); },                                // 合戦をやめて 地図へ
      leave: function () { if (G.scene === 'title' && !starting) P.go('../index.html'); },                         // タイトルから ランチャーへ（ちがう子のタイトルが開いていたとき）
    });
    function lapTail(id) { var st = ZB.Stages.get(id); return st && st.lap > 1 ? '_' + st.lap : ''; }
    function enter() { if (G.X.save.battles > 0 && !fixed) { Sfx.enter(); G.toHome(null); } else begin(Sfx.start, null); }
    function picked(id) {
      if (G.scene !== 'pick') return;
      G.X.save.hero = id; Art.setWear(Meta.wear(G.X.save), id); warmHero(); G.softSave();
      G.log('hero', { id: id });
      enter();
    }
    // もらったもの・えらび直したものを、合戦と地図の絵に反映する
    function wearNow() { if (wearLate) { wearLate = false; Art.setWear(Meta.wear(G.X.save)); warmHero(); } }
    ZB.Touch.init(canvas);
    Home.init(profile, {
      go: function (stageId) { if (G.scene === 'home' && Meta.open(G.X.save, stageId)) begin(Sfx.go, stageId); },   // しゅつじん！
      dare: function (kuni, lap) { if (G.scene === 'home' && ZB.Strong.open(G.X.save, kuni)) begin(Sfx.go, ZB.Stages.of(kuni, 3, lap).id, { strong: true }); },      // 強敵に いどむ
      back: function () { P.go('../index.html'); },                                                                // ランチャーへ
      picked: function (st) { prewarm(st); },                                                                      // えらんだ合戦の背景を先に作る
    });
    F.onStomp = function () { Sfx.stomp(); };
    F.onClash = function (n) { Sfx.chip(1 + n % 3, true); };       // 押し合い：はなれたあと、また ぶつかった
    G.onBattle = function (st, plan) {                           // 配色・敵の見た目と割合・国の決まりをステージに合わせる
      R.setStage(st);
      F.mix = st.mix || F.mix;
      F.localRate = Tune.localRate;
      F.gold = plan.odd === 'kin';
      ZB.Rules.use(st.kuni);
      wearNow();
    };
    G.onHome = function (news, brought) { Home.show(news, brought); };
    // もらったもの：結果の画面より先に、画面いっぱいの「もらった！」（present.js）。「つぎへ」を押してから done（結果・なおしの紙）
    ZB.Present.init({ revert: function (k, id) { Meta.setWear(G.X.save, k, id); wearLate = true; G.softSave(); } });
    G.onGift = function (d, done) {
      var list = d.news.unlocks.filter(function (q) { return !q.plus; }), w = list.filter(function (q) { return q.k === 'w'; })[0], before = {}, k;
      for (k in Art.wear) before[k] = Art.wear[k];
      if (!list.length) { done(); return; }
      wearLate = true;
      if (w) ZB.Strike.fresh = ZB.Text.wearLong('w', w.id);         // つぎの合戦の最初の一撃で、武器の名前をもう1回 言う
      ZB.Present.open(list, before, function () { wearNow(); done(); });
    };
    G.onResult = function (d) {                                  // 結果の画面の間に、次のステージの絵を用意する
      var next = ZB.Stages.get(d.target);
      lastD = d;
      if (next && next !== G.X.stage) prewarm(next);
    };
    G.onShown = function (d) {                                   // 結果の画面が出た（「もらった！」があった回は、それを閉じたあと）
      // なかまになった相手が、名札つきで主人公のとなりに立つ。「きょうの なおし」の札が高いときは、札の上に見えるよう 奥に
      var gate = ZB.Show.standing(), back = gate ? 0.66 : [0.5, 0.5, 0.4, 0.24, 0.1, 0.02][Math.min(d.main === 'take' || !ZB.Text.kid ? 5 : 3, d.nao ? d.nao.count() : 0)];
      if (gate) { d.friends.slice(0, 1).forEach(function (f) { F.runner('stand', 0.62, back, Art.label(f.n, 'sign'), 0.1, f.c); }); return; }      // 門と大将が立っている：じゃましない所に1人だけ
      if (d.mateUp && !d.friends.length) F.runner('stand', 0.5, back, Art.label(d.mateUp.name, 'sign'), 0.1, d.mateUp.id);      // 育った なかまが、あたらしい姿で
      d.friends.slice(0, 2).forEach(function (f, i) { F.runner('stand', 0.56 - i * 0.26, back, Art.label(f.n, 'sign'), 0.1 + i * 0.12, f.c); });
      if (d.perfect) ZB.Strike.perfect(0.6, true);
    };
    G.direct = P.query('from') !== 'launcher';
    G.init({ profile: profile, ui: UI, help: UI.help, rng: rng, stage: fixed });
    F.crowd(Tune.waveSize.van);
    Home.title();                                                // 2日目からは「きのうの つづき」と「きょうやること」
    P.onPause(G.onPause);
    P.onResume(G.onResume);
    // 開いたまま日付が変わっていることがある：もどってきたら「きょうのこと」を数え直す
    P.onResume(function () { if (G.scene === 'title') Home.title(); else if (G.scene === 'home') Home.refresh(null); });
    window.addEventListener('pointerdown', G.touch, true);
    prewarm(stage0);
    // ランチャーの大きいカードを押して来た：もう一度「タップして スタート」を押させない
    if (!G.direct && !fixed) { P.tapGuard(300); R.later(function () { if (G.scene !== 'title') return; if (!G.X.save.hero) { G.setScene('pick'); ZB.Pick.show(picked); } else enter(); }); }

    var last = 0;
    P.loop(function (dt, now) {
      if (last) { frames.push(now - last); if (frames.length > 1200) frames.shift(); }
      last = now;
      var t = performance.now();
      G.update(dt, t);
      if (onMap()) { R.pump(); return; }           // 地図・図鑑・きがえ：戦場は見えないので描かない
      if (ZB.Present.active()) { ZB.Present.frame(dt); if (ZB.Present.ready()) R.pump(); return; }      // もらった！：戦場は うしろに かくれている
      var simDt = dt * Fx.timeScale(t);
      F.update(dt, simDt);
      Fx.update(dt, simDt, F.u);
      R.draw(F.rt);
    });
  }

  // Canvas に文字を描く前にフォントを待つ（待たないと最初の文字が別の書体になる）
  P.loadFonts(['KG Round', 'KG Impact', 'KG Pop'], 2500).then(boot, boot);
})();
