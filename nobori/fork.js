/*
 * ほしのぼり — 分かれ道の見た目（決まりは flow.js・game.js の openFork / chooseFork。docs/spec-final2.md 4.4）。
 * 正解した瞬間に、キャラクターが空のまん中へ来て、大きな雲が2つ出る。指で雲を押すと、その雲へ跳んで、式がすぐ出る。
 *   やさしい みち（テンキーから遠いほう）＝ 白い雲。むずかしい みち（テンキーに近いほう）＝ 金色の雲：「×3」の札と、星のかけら。
 *   どちらにも、出てくる計算が書いてある（小2は式そのもの、小5は計算の名前）。迷ったら（FORK_HOT_MS）やさしいほうが ふわっと光るだけ。
 * 雲は DOM のボタン（data-kg-act="fork-hard" / "fork-easy"）。絵は1回だけ描いて使いまわす。
 *
 *   NB.Fork.init({ tx, onPick(kind) })
 *   NB.Fork.open(f, first)   f ＝ { hard: item, easy: item }、first ＝ はじめての見本（押しかたを1行そえる）
 *   NB.Fork.close(kind)      選んだ雲がふくらんで消える（kind が無ければ、すぐ消す）
 *   NB.Fork.hot() / poke()   やさしいほうが光る／雲がはずむ（テンキーを押した子に「押すのは こっち」）
 *   NB.Fork.at()             → [{ id, kind, x, y }]（テスト用フック。画面の CSS px）
 *   NB.Fork.centerX()        → 空のまん中（キャラクターの定位置からの、1024×768 基準の px）
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var tx, pick = null, box, ask, el = {}, on = false, timer = 0, dirty = true;

  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }
  function make(tag, cls, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }

  // ---------------------------------------------------------------- 絵
  // 大きな雲（足場の雲と同じ描き方：紺のふちどり・下は平ら・左上から光）。c ＝ { hi, mid, sh, low }
  var LOOK = {
    easy: { hi: '#ffffff', mid: '#f3f8ff', sh: '#d3e4fb', low: '#b9d2f3' },
    hard: { hi: '#fff6cf', mid: '#ffe58c', sh: '#ffcf57', low: '#f4ae2e' },
  };
  var PUFF = [[0.12, 0.6, 0.15], [0.27, 0.4, 0.2], [0.5, 0.31, 0.25], [0.73, 0.4, 0.2], [0.88, 0.6, 0.15]];
  function paint(cv, kind) {
    var w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, window.devicePixelRatio || 1), g, c = LOOK[kind], u, i, A = NB.Art, H = A._, p, r;
    if (!(w > 0 && h > 0)) return;
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    g = cv.getContext('2d'); g.scale(k, k); u = h / 200;
    function shape(grow, dy) {
      g.beginPath();
      PUFF.forEach(function (q) { r = q[2] * h * 1.12 + grow; g.moveTo(q[0] * w + r, q[1] * h + dy); g.arc(q[0] * w, q[1] * h + dy, r, 0, 7); });
      var x = w * 0.045 - grow, y = h * 0.52 + dy - grow, ww = w * 0.91 + grow * 2, hh = h * 0.36 + grow * 2, rr = h * 0.17 + grow;
      g.moveTo(x + rr, y); g.arcTo(x + ww, y, x + ww, y + hh, rr); g.arcTo(x + ww, y + hh, x, y + hh, rr); g.arcTo(x, y + hh, x, y, rr); g.arcTo(x, y, x + ww, y, rr); g.closePath();
    }
    shape(6 * u, 7 * u); g.fillStyle = 'rgba(20,28,90,0.35)'; g.fill();
    shape(5.5 * u, 0); g.fillStyle = A.INK; g.fill();
    shape(0, 0); g.fillStyle = c.mid; g.fill();
    g.save(); shape(0, 0); g.clip();
    for (i = 0; i < PUFF.length; i++) { p = PUFF[i]; r = p[2] * h * 1.12; g.fillStyle = H.rad(g, p[0] * w - r * 0.3, p[1] * h - r * 0.4, r * 1.35, [0, c.hi, 0.6, c.hi, 1, c.sh]); H.ell(g, p[0] * w, p[1] * h, r, r); g.fill(); }
    g.fillStyle = c.hi; g.fillRect(w * 0.12, h * 0.36, w * 0.76, h * 0.34);
    g.fillStyle = c.sh; H.ell(g, w * 0.5, h * 0.98, w * 0.62, h * 0.24); g.fill();
    g.fillStyle = c.low; H.ell(g, w * 0.5, h * 1.04, w * 0.6, h * 0.22); g.fill();
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    H.ell(g, w * 0.44, h * 0.105, w * 0.075, h * 0.028, -0.1); g.fill();
    H.ell(g, w * 0.22, h * 0.25, w * 0.04, h * 0.026, -0.45); g.fill();
  }
  // 星のかけら：とがった宝石の形（星の角が1つ欠けたもの）。空の粒・結果・着せかえでも使う（NB.Art.spr.gem）
  function gem() {
    var A = NB.Art, H = A._;
    if (A.spr.gem) return A.spr.gem;
    return (A.spr.gem = H.mk(64, 64, function (g) {
      function body() { g.beginPath(); [[33, 4], [41, 20], [59, 25], [47, 39], [48, 58], [31, 50], [13, 56], [18, 37], [6, 23], [24, 20]].forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath(); }
      body(); g.lineWidth = 8; g.strokeStyle = A.INK; g.stroke();
      g.fillStyle = '#5fd6ff'; g.fill();
      g.save(); body(); g.clip();
      g.fillStyle = '#b6f3ff'; g.beginPath(); g.moveTo(33, 4); g.lineTo(24, 20); g.lineTo(6, 23); g.lineTo(31, 33); g.closePath(); g.fill();
      g.fillStyle = '#ff9fd6'; g.beginPath(); g.moveTo(47, 39); g.lineTo(48, 58); g.lineTo(31, 50); g.lineTo(31, 33); g.closePath(); g.fill();
      g.fillStyle = '#8f8dff'; g.beginPath(); g.moveTo(31, 33); g.lineTo(31, 50); g.lineTo(13, 56); g.lineTo(18, 37); g.closePath(); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(31, 9); g.lineTo(26, 21); g.lineTo(16, 23.5); g.lineTo(29, 26); g.closePath(); g.fill();
      g.restore();
    }));
  }

  // ---------------------------------------------------------------- 中身
  // 小2は式そのもの（「7×8」）、小5は計算の名前（「通分」…。分数の式は、雲の上では小さくて読めない）
  function nameOf(it, big) { var s = KG.Learn.skill(it.p.skill); return big ? (s ? s.short || s.name : it.p.text) : it.p.text; }
  function fit(node, max) { node.style.fontSize = ''; var w = node.scrollWidth; if (w > max) node.style.fontSize = (parseFloat(getComputedStyle(node).fontSize) * max / w * 0.97).toFixed(1) + 'px'; }

  NB.Fork = {
    gem: gem,
    init: function (o) {
      tx = o.tx; pick = o.onPick;
      box = document.getElementById('fork'); ask = document.getElementById('forkAsk');
      ['easy', 'hard'].forEach(function (kind) {
        var b = make('button', 'nb-fork-cloud', document.getElementById('forkRow')), g, c;
        b.setAttribute('data-kg-act', 'fork-' + kind); b.setAttribute('data-kind', kind); b.type = 'button';
        el[kind] = { b: b, cv: make('canvas', '', b), t: make('small', '', b), k: make('b', '', b) };
        el[kind].t.textContent = tx.fork[kind];
        if (kind === 'hard') {
          g = make('span', 'nb-fork-prize', b); make('i', '', g).textContent = tx.fork.x3; c = make('canvas', '', g); c.width = c.height = 96;
          el[kind].gem = c;
        }
        KG.Platform.onTap(b, function () { if (on && pick) pick(kind); }, { sound: false });
      });
      window.addEventListener('resize', function () { dirty = true; if (on) [60, 400].forEach(function (ms) { setTimeout(function () { paint(el.easy.cv, 'easy'); paint(el.hard.cv, 'hard'); }, ms); }); });
    },
    open: function (f, first) {
      var big = document.getElementById('app').getAttribute('data-grade') === 'hi', g;
      clearTimeout(timer);
      on = true;
      box.classList.add('nb-on'); box.classList.remove('nb-hot');
      box.setAttribute('data-go', '');
      ask.textContent = tx.fork.ask;
      if (first) make('small', '', ask).textContent = tx.fork.first;
      if (dirty) { dirty = false; paint(el.easy.cv, 'easy'); paint(el.hard.cv, 'hard'); g = el.hard.gem.getContext('2d'); g.clearRect(0, 0, 96, 96); g.drawImage(gem(), 0, 0, 96, 96); }
      ['easy', 'hard'].forEach(function (kind, i) {
        var e = el[kind];
        e.k.textContent = nameOf(f[kind], big);
        fit(e.k, e.b.clientWidth * 0.8);
        anim(e.b, [{ transform: 'translateY(-46px) scale(0.5)', opacity: 0 }, { transform: 'translateY(8px) scale(1.06)', opacity: 1, offset: 0.65 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 180, delay: 30 * i, fill: 'backwards', easing: 'ease-out' });      // 1回に3つ出るので、読めるまでを短く（前は 310ms）
      });
      anim(ask, [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 130, easing: 'ease-out' });
    },
    close: function (kind) {
      if (!on) return;
      on = false;
      box.setAttribute('data-go', kind || '');
      if (!kind) { box.classList.remove('nb-on'); return; }
      anim(el[kind].b, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.18)', opacity: 1, offset: 0.35 }, { transform: 'translateY(60px) scale(1.3)', opacity: 0 }], { duration: 300, fill: 'forwards', easing: 'ease-out' });
      anim(el[kind === 'hard' ? 'easy' : 'hard'].b, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'translateY(90px) scale(0.8)', opacity: 0 }], { duration: 200, fill: 'forwards', easing: 'ease-in' });
      timer = setTimeout(function () { box.classList.remove('nb-on'); ['easy', 'hard'].forEach(function (k) { if (el[k].b.getAnimations) el[k].b.getAnimations().forEach(function (a) { a.cancel(); }); }); }, 300);
    },
    hot: function () { box.classList.add('nb-hot'); },
    poke: function () { ['easy', 'hard'].forEach(function (k) { anim(el[k].b, [{ transform: 'translateY(0)' }, { transform: 'translateY(-14px)' }, { transform: 'translateY(0)' }], { duration: 260, easing: 'ease-out' }); }); },
    at: function () {
      return ['easy', 'hard'].map(function (kind) { var r = el[kind].b.getBoundingClientRect(); return { id: 'fork-' + kind, kind: kind, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height * 0.55) }; });
    },
    centerX: function () { var g = NB.Render.geo; return (g.left + g.vis / 2 - g.cx) / (g.u || 1) * (g.flip ? -1 : 1); },
  };
})();
