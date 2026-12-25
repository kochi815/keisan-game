/*
 * ズバッと！ほしがえし — DOM の画面（式のパネル・テンキー・タイトル・結果・ひとやすみ）
 * ボタンとテンキーは DOM（Canvas に描かない）。押せるものには data-kg-act。
 * 毎フレームの DOM 操作はしない（速さの線は Web Animations に任せる）。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var KG = window.KG;
  var T = ZB.T;
  var UI = (ZB.UI = {});
  var $ = function (id) { return document.getElementById(id); };

  var app, panel, eq, bar, ring, msgEl, pad, view;
  var barAnim = null, ringAnim = null, popAnim = null;
  var msgTimer = 0, sticky = '', countTimer = 0;

  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }
  function cancel(a) { if (a) { try { a.cancel(); } catch (e) { /* もう終わっている */ } } return null; }

  // h = { start, retry, pause, resume, quit, key }
  UI.init = function (profile, h) {
    app = $('app'); panel = $('panel'); eq = $('problem'); bar = $('bar'); ring = $('ring'); msgEl = $('msg');
    var set = profile.settings || {};
    var side = KG.Platform.query('side') || set.padSide;
    app.setAttribute('data-side', side === 'left' ? 'left' : 'right');
    app.setAttribute('data-grade', ZB.Text.kid ? 'kid' : 'big');
    pad = KG.Pad.mount($('pad'), { layout: set.padLayout === 'calc' ? 'calc' : 'phone', symbols: KG.Pad.symbolsFor(profile) });
    view = KG.ProblemView.mount(eq);
    pad.onKey(h.key);
    UI.pad = pad; UI.view = view;

    $('start').textContent = T('start');
    $('titleSub').textContent = T('sub');
    $('who').textContent = profile.name;
    $('retry').textContent = T('retry');
    $('resHead').textContent = T('resHead');
    $('resPerL').textContent = T('resPer');
    $('resAccL').textContent = T('resAcc');
    $('resRushL').textContent = T('resRush');
    $('pauseTitle').textContent = T('pause');
    $('resume').textContent = T('resume');
    $('quit').textContent = T('quit');

    // 最初のタップ（指を離した瞬間）で音が解錠される。画面のどこを押してもよい
    KG.Platform.onTap($('title'), h.start, { on: 'up', sound: false });
    KG.Platform.onTap($('start'), h.start, { on: 'up', sound: false });
    KG.Platform.onTap($('retry'), h.retry, { sound: false });
    KG.Platform.onTap(document.querySelector('[data-kg-act="pause"]'), h.pause);
    KG.Platform.onTap($('resume'), h.resume);
    KG.Platform.onTap($('quit'), h.quit);
  };

  UI.setScene = function (name) {
    app.setAttribute('data-scene', name);
    if (name !== 'result') clearInterval(countTimer);
  };

  // ------------------------------------------------------------ 式のパネル
  // o = { T: しんそくの目安 ms, timed: 時間の圧をかけてよい問題か, note: 式の下に出しておく案内 }
  UI.showProblem = function (p, o) {
    popAnim = cancel(popAnim);
    panel.classList.remove('zb-pop', 'zb-pop-S', 'zb-pop-A', 'zb-pop-B');
    pad.hint(null);
    view.show(p);
    sticky = o.note || '';
    clearTimeout(msgTimer);
    msgEl.textContent = sticky;
    barAnim = cancel(barAnim); ringAnim = cancel(ringAnim);
    panel.classList.toggle('zb-calm', !o.timed);
    if (o.timed) {
      barAnim = anim(bar, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: o.T, easing: 'linear', fill: 'forwards' });
      ringAnim = anim(ring, [{ opacity: 0.9 }, { opacity: 0 }], { duration: o.T, easing: 'ease-in', fill: 'forwards' });
    }
  };
  UI.clearProblem = function () {
    barAnim = cancel(barAnim); ringAnim = cancel(ringAnim);
    panel.classList.add('zb-calm');
    pad.hint(null);
    msgEl.textContent = '';
  };
  UI.calm = function () {
    barAnim = cancel(barAnim); ringAnim = cancel(ringAnim);
    panel.classList.add('zb-calm');
  };
  UI.typed = function (n) { view.setTyped(n); };
  UI.flash = function (key, kind) { pad.flash(key, kind); };
  UI.hint = function (key) { pad.hint(key == null ? null : key); };
  UI.miss = function () { view.miss(); };
  UI.reveal = function () { view.reveal(); };

  // 正解の瞬間：式が金色に光って 118% にポップ（パネルの中だけ）
  UI.pop = function (rank) {
    barAnim = cancel(barAnim); ringAnim = cancel(ringAnim);
    pad.hint(null);
    panel.classList.add('zb-pop', 'zb-pop-' + rank);
    // 長い式は 118% にするとパネルからはみ出すので、収まる倍率までにする
    var row = view.el.firstChild, rw = row ? row.offsetWidth : 0, s = rw > 0 ? Math.min(1.18, (panel.clientWidth - 10) / rw) : 1.18;
    s = Math.max(1, Math.min(s, (panel.clientHeight - 30) / Math.max(1, row ? row.offsetHeight : 1)));
    popAnim = anim(eq, [{ transform: 'scale(1)' }, { transform: 'scale(' + s + ')', offset: 0.5 }, { transform: 'scale(' + (1 + (s - 1) * 0.85) + ')' }],
      { duration: 100, easing: 'ease-out', fill: 'forwards' });
  };

  // 式の下の1行（「やくぶん！」など）。ms = 0 なら次の問題まで出したまま
  UI.msg = function (text, ms) {
    clearTimeout(msgTimer);
    msgEl.textContent = text;
    anim(msgEl, [{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
    if (ms > 0) msgTimer = setTimeout(function () { msgEl.textContent = sticky; }, ms);
  };

  // 一時停止の間は、速さの線も止める
  UI.freeze = function (on) {
    [barAnim, ringAnim].forEach(function (a) {
      if (!a) return;
      try { if (on) a.pause(); else a.play(); } catch (e) { /* 終わっている */ }
    });
  };

  // ------------------------------------------------------------ 結果
  // d = { stars, best, first, toBest, med, n, ok, rush, rushBest, grow }
  UI.showResult = function (d) {
    var Sfx = ZB.Sfx, el = $('resStars'), best = $('resBest'), i = 0, steps = Math.max(1, Math.min(16, d.stars)), tick = 0;
    view.clear();
    best.className = 'zb-res-best';
    best.textContent = '';
    $('resPer').textContent = d.med == null ? '-' : ZB.sec(d.med);
    $('resAcc').textContent = d.n ? Math.round(d.ok / d.n * 100) + '%' : '-';
    $('resRush').textContent = T('resQ', d.rush);
    $('resGrow').textContent = d.grow ? T('resGrow', d.grow.name, (d.grow.a / 1000).toFixed(1), (d.grow.b / 1000).toFixed(1)) : '';
    el.textContent = '0';
    clearInterval(countTimer);
    // かえした星が、音程を上げながらカウントアップ（その間も「もう1回」は押せる）
    countTimer = setInterval(function () {
      i++;
      el.textContent = String(Math.round(d.stars * i / steps));
      Sfx.count(tick++, i >= steps);
      if (i < steps) return;
      clearInterval(countTimer);
      anim(el.parentNode, [{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.5)' });
      // 自己ベストのときだけ祝う（お世辞は言わない）。そうでなければ「あと少し」を1つだけ
      if (d.best) { best.textContent = T('resBest'); best.className = 'zb-res-best zb-is-best'; Sfx.best(); }
      else if (d.first) best.textContent = T('resFirst');
      else if (d.toBest > 0) best.textContent = T('resToBest', d.toBest);
    }, 62);
  };
})();
