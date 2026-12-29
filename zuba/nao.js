/*
 * ズバッと！ほしがえし — 主人公えらび（はじめに1回だけ。あとは きがえの画面で）と、なおしの画面に立つ主人公
 *   ZB.Pick.show(done)     … 4人の札をならべる。1タップで決まり、その子が よろこんで、done(id) が呼ばれる
 *   ZB.Nao.open(d, done)   … 「きょうの なおし」（shared/naoshi.js）を開く。左に主人公と相棒が立って、考える・よろこぶ・のけぞる。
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
  P.draw = function (cv, id, pose, w, h, wear) {
    var g = sheet(cv, w, h), k = Math.min(h / 222, w / 172);
    Art.heroSample(g, id, Art.color, wear || Art.wear, pose, w * 0.43, h * 0.93, k, pose === 'joy' ? -1.3 : -1.12);
  };
  P.show = function (done) {
    var row = $('pickRow4'), first = !row.firstChild, plain = {}, k;
    busy = false;
    for (k in Art.wear) plain[k] = Art.wear[k];
    plain.w = 'fude';              // えらぶ札では、武器は大筆（大うちわだと 顔と かみに かぶる）
    $('pickTitle').textContent = T('pickTitle'); $('pickSub').textContent = T('pickSub');
    if (first) Art.HEROES.forEach(function (id) {
      var b = el('button', 'zb-hero'), cv = el('canvas');
      b.type = 'button'; b.setAttribute('data-kg-act', 'hero-' + id); b.setAttribute('data-hero', id);
      b.appendChild(cv); b.appendChild(el('b', '', ZB.Text.heroName(id))); b.appendChild(el('span', '', ZB.Text.heroLine(id)));
      row.appendChild(b); cards[id] = { b: b, cv: cv };
      KG.Platform.onTap(b, function () {
        if (busy) return;
        busy = true;
        b.classList.add('zb-on'); row.classList.add('zb-picked');
        P.draw(cv, id, 'joy', cv.clientWidth, cv.clientHeight, plain);
        ZB.Sfx.hero();
        setTimeout(function () { P.done(id); }, 620);
      }, { sound: false });
    });
    P.done = done;
    row.classList.remove('zb-picked');
    ZB.Render.soon(Art.HEROES.map(function (id) { cards[id].b.classList.remove('zb-on'); return function () { var c = cards[id]; if (!busy) P.draw(c.cv, id, 'stand', c.cv.clientWidth, c.cv.clientHeight, plain); }; }));      // 1フレームに1人ずつ
  };

  // ------------------------------------------------------------ なおし
  var TALL = 40 / 66;             // canvas の高さ（style.css の 66%）のうち、主人公の大きさを決めるぶん。のこりは 上へ出る 武器・つばさ・とびはねる ための空き
  var N = (ZB.Nao = {}), cv = null, pose = 'stand', until = 0, raf = 0, hopAt = -9;
  function frame() {
    if (!cv || !cv.parentNode) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
    var t = performance.now() / 1000, w = cv.clientWidth, h = cv.clientHeight, g, k, hop, p = t < until ? pose : 'think';
    if (!w || !h) return;
    g = sheet(cv, w, h); k = Math.min(h * TALL / 230, w / 250); hop = Math.max(0, Math.sin((t - hopAt) * 7.5)) * (t - hopAt < 1.26 ? 34 * k : 0);
    ZB.MapArt.heroTo(g, w * 0.5, h * 0.95 - hop + Math.sin(t * 2.4) * 0.6, k, p, p === 'joy' ? -1.3 : -1.2 + Math.sin(t * 1.7) * 0.03);
    ZB.MapArt.pet(g, w * 0.86, h * 0.95 - (p === 'joy' ? Math.abs(Math.sin(t * 9)) * 18 * k : 0), k * 0.62, p === 'joy');
  }
  function act(p, sec, hop) { pose = p; until = performance.now() / 1000 + sec; if (hop) hopAt = performance.now() / 1000; }
  N.open = function (d, done) {
    var X = ZB.Game.X, prof = X.profile, set = prof.settings || {}, S = ZB.Sfx, take = d.main === 'take', ctl;
    ctl = KG.Naoshi.open({
      host: $('app'), learn: X.learn, items: d.nao.left(), max: take ? 5 : 0, grade: prof.grade,
      padSide: (KG.Platform.query('side') || set.padSide) === 'left' ? 'left' : 'right', padLayout: set.padLayout === 'calc' ? 'calc' : 'phone', symbols: KG.Pad.symbolsFor(prof),
      sfx: {
        key: function (i) { S.key(i); act('tame', 0.7); }, ok: function (n, all) { S.naoOk(n, all); act('joy', 1.3, true); }, miss: function () { S.miss(); act('ouch', 0.6); },
        hint: function () { S.assist(); }, copy: function () { S.assist(); }, soft: function () { S.hint(); },
        done: function (r) { if (r.solved) { S.naoDone(r.all); act('joy', 3, true); } },
        stamp: function () { S.lamp(5); act('joy', 3, true); },      // 花まる・金の星が出る瞬間
      },
      onDone: function (r) { cv = null; done(ZB.Result.solved(r)); },
    });
    cv = el('canvas', 'zb-nao-hero');
    ctl.stage.insertBefore(cv, ctl.stage.firstChild);      // 札の うしろに立つ（大うちわが 式の札に かぶらない）
    act('stand', 0.6);
    if (!raf) raf = requestAnimationFrame(frame);
  };
})();
