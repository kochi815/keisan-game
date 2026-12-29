/*
 * ズバッと！ほしがえし — 主人公えらび（はじめに1回だけ。あとは きがえの画面で）と、なおしの画面
 *   ZB.Pick.show(done)     … 4人の札をならべる。1タップで決まり、その子が よろこんで、done(id) が呼ばれる。左上の「もどる」は ランチャーへ
 *   ZB.Nao.open(d, done)   … 「きょうの なおし」（shared/naoshi.js）を開く。左は 合戦の絵のまま：取れなかった回は 門と大将（1問ごとに ひび → さいごに割れる）、取った回は 逃げた にげモク（1問ごとに1人 星にもどす）。
 *                            おわったら ZB.Result.solved(r) で星と おしろを足し、done(戻り値) が呼ばれる
 * 中身の決まりは result.js と meta.js。絵は art-chars.js。
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG, Art = ZB.Art, T = ZB.T;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function dprOf() { return Math.min(2, window.devicePixelRatio || 1); }
  function sheet(cv, w, h) { var d = dprOf(), g; cv.width = Math.round(w * d); cv.height = Math.round(h * d); g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round'; return g; }

  // ------------------------------------------------------------ 主人公えらび
  var P = (ZB.Pick = {}), cards = {}, busy = false;
  // 1人ぶんの絵を canvas に描く。pose = 姿勢。着がえは いま身につけているもの
  // scene ＝ うしろに その子の必殺技の絵（waza.js の card）
  P.draw = function (cv, id, pose, w, h, wear, scene) {
    var g = sheet(cv, w, h), k = Math.min(h / 222, w / 172);
    if (scene) { g.save(); Art.tools.rrect(g, 0, 0, w, h, Math.min(20, w * 0.1)); g.clip(); ZB.Waza.card(g, id, w, h); g.restore(); g.globalAlpha = 0.55; Art.put(g, Art.glowW, w * 0.46, h * 0.62, k * 3.6); g.globalAlpha = 1; }
    Art.heroSample(g, id, Art.color, wear || Art.wear, pose, w * 0.43, h * 0.93, k, pose === 'joy' ? -1.3 : -1.12);
  };
  P.show = function (done) {
    var row = $('pickRow4'), first = !row.firstChild, plain = {}, k;
    busy = false;
    for (k in Art.wear) plain[k] = Art.wear[k];
    plain.w = 'fude';              // えらぶ札では、武器は大筆（大うちわだと 顔と かみに かぶる）
    $('pickTitle').textContent = T('pickTitle'); $('pickSub').textContent = T('pickSub'); $('pickBackL').textContent = T('back');
    if (first) KG.Platform.onTap($('pickBack'), function () { if (!busy) KG.Platform.go('../index.html'); });      // まちがえて入った子：ランチャーへ（えらんだあとは きかない）
    if (first) Art.HEROES.forEach(function (id) {
      var b = el('button', 'zb-hero'), cv = el('canvas');
      b.type = 'button'; b.setAttribute('data-kg-act', 'hero-' + id); b.setAttribute('data-hero', id);
      b.appendChild(cv); b.appendChild(el('b', '', ZB.Text.heroName(id))); b.appendChild(el('span', '', T('pickWaza') + '「' + ZB.Ti('wazaName', id).replace('！', '') + '」'));      // せいかくの1行のかわりに、技の名前（絵と いっしょに）
      row.appendChild(b); cards[id] = { b: b, cv: cv };
      KG.Platform.onTap(b, function () {
        if (busy) return;
        busy = true;
        b.classList.add('zb-on'); row.classList.add('zb-picked');
        P.draw(cv, id, 'joy', cv.clientWidth, cv.clientHeight, plain, true);
        ZB.Sfx.hero();
        setTimeout(function () { P.done(id); }, 620);
      }, { sound: false });
    });
    P.done = done;
    row.classList.remove('zb-picked');
    ZB.Render.soon(Art.HEROES.map(function (id) { cards[id].b.classList.remove('zb-on'); return function () { var c = cards[id]; if (!busy) P.draw(c.cv, id, 'stand', c.cv.clientWidth, c.cv.clientHeight, plain, true); }; }));      // 1フレームに1人ずつ
  };

  // ------------------------------------------------------------ なおし
  // 左は 合戦の絵のまま（戦場の Canvas を そのまま見せる。main.js が描きつづける）。門・大将・にげモクの絵と動きは show.js
  var N = (ZB.Nao = {});
  N.active = false;
  N.open = function (d, done) {
    var X = ZB.Game.X, prof = X.profile, set = prof.settings || {}, S = ZB.Sfx, take = d.main === 'take', Show = ZB.Show, F = ZB.Field, app = $('app'), list = ZB.Result.todo(d), n = 0, last = null;
    N.active = true; app.classList.add('zb-naoing');
    KG.Naoshi.open({
      host: app, learn: X.learn, items: take ? list : d.nao.left(), max: take ? 5 : 0, grade: prof.grade,
      scene: take, nextMs: 460, endMs: take ? 2000 : undefined,      // 門の合戦：左は まるごと合戦の絵（門の ひびと、門の上の星が あと何問か）。割れて、大将が星になって、旗が立つまで見せる
      padSide: (KG.Platform.query('side') || set.padSide) === 'left' ? 'left' : 'right', padLayout: set.padLayout === 'calc' ? 'calc' : 'phone', symbols: KG.Pad.symbolsFor(prof),
      sfx: {
        key: function (i) { S.key(i); F.heroCharge((i | 0) + 1); }, ok: function (k, all) { n = k; S.naoOk(k, all); }, miss: function () { S.miss(); Show.naoMiss(); },
        hint: function () { S.assist(); }, copy: function () { S.assist(); F.heroCharge(0); }, soft: function () { S.hint(); },
        done: function (r) { if (r.solved) S.naoDone(r.all); if (r.all) F.hero.victory = 1; },
        stamp: function () { S.lamp(5); F.hero.victory = 1; },      // 花まる・金の星が出る瞬間
      },
      onSolve: function (r) { last = Show.naoHit(r.problem && r.problem.key, r.solved, r.of); },
      onDone: function (r) { N.active = false; app.classList.remove('zb-naoing'); Show.naoOut(!!last || !!d.won || r.all); done(ZB.Result.solved(r)); },
    });
    Show.naoIn(take, ZB.Stages.lookOf(X.stage), !!d.strong, (list.length ? list : d.nao.items).slice(0, take ? 5 : prof.grade > 3 ? 5 : 3));
  };
})();
