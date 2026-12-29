/*
 * KG.Platform — iPad 対策・画面・ループ・タップ。仕様は docs/ARCHITECTURE.md の 2。
 * どのページも最初に KG.Platform.init() を呼ぶ（shared/core.css とセットで使う）。
 *
 * 契約に書かれていない細部（ここで決めたこと）:
 * - CSS 変数 --kg-vw / --kg-vh は表示領域の幅・高さそのもの（例 1180px / 700px）。
 *   あわせて --kg-u（= min(幅/1024, 高さ/768) px）を入れる。1024×768 での 1px を基準に画面に合わせて
 *   伸び縮みする単位で、 font-size: calc(var(--kg-u) * 28) のように使う。
 * - onTap(el, handler, opts) は handler(event, el) を呼び、解除関数を返す。
 *     opts.on === 'up'  指を離したときに発火する。iOS は touch の pointerdown を「ユーザー操作」と認めないので、
 *                       音の解錠・ファイル選択・共有などはこちらを使う（「タップしてスタート」もこれ）。
 *     opts.sound === false  既定のタップ音を鳴らさない（音は setTapSound(fn) で差し替えできる）。
 *                       既定のタップ音は KG.Audio.ready を確かめずに頼む（最初のタップの音は、解除された瞬間に鳴る）。
 *   disabled / .kg-disabled / aria-disabled="true" の要素は反応しない。
 *   onTap を付けた要素が入れ子のときは、いちばん内側だけが反応する（「画面のどこでもタップでスタート」の中に
 *   置いた設定ボタンを押しても、スタートは発火しない。内側が disabled でも外側へは抜けない）。
 *   tapGuard(ms) を呼ぶと、その間はすべての onTap が反応しない（画面を切り替えた直後の押しまちがい防止）。
 * - onPause(cb) / onResume(cb) は cb(reason) を呼び、解除関数を返す。reason は 'hidden' | 'portrait' | 自分で付けた名前。
 *   pause(reason) / resume(reason) でゲーム側からも止められる（ポーズボタン用）。理由が全部なくなったときに再開する。
 * - 音の解錠・画面を暗くしない設定・保存の永続化の要求は、すべてのタッチの終わり（touchend/pointerup/click）で
 *   自動的に試みる。KG.Audio は遅延参照（無ければ何もしない）。
 * - 画面を暗くしない設定（Wake Lock）は 3 分さわらなければ手放す（置きっぱなしで電池が減らないように）。
 *   断られたら 30 秒は頼み直さない。
 * - 縦長のときのオーバーレイは、本体を縦に持っていれば「よこむきに してね」、本体は横向きなのに表示だけが縦長
 *   （Split View・Slide Over・小さくした窓）なら「がめんを ひろげてね」（.kg-rotate-narrow）。
 * - go(url) は location.replace で移動する（履歴を積まない。Safari の「画面の端スワイプで戻る」で
 *   ゲームが途中で消える事故を減らすため）。履歴に残したいときは go(url, { push: true })。
 *   保存先が使えない環境（Cookie をすべてブロック等）では、今のプレイヤーを URL の ?player= に付けて次のページへ引き継ぐ。
 * - 「戻る」「進む」でページが丸ごと復元されたとき（bfcache）と、ほかのタブ・窓が同じ人の保存データを書きかえたときは、
 *   ページを読み込み直す（保存データもゲームの状態も古いままなので。方針は shared/store.js の冒頭）。
 *   見えていないページは、見えるようになった時点で読み込み直す。くり返しは 10 秒に 1 回まで。
 * - 文字入力欄（input / textarea / .kg-native）にフォーカスがある間は、スクロール位置を 0 に戻さない
 *   （キーボードが出たときに iOS が入力欄を見える位置へ動かすのを邪魔しないため）。
 * - requirePlayer(launcher) は未選択なら launcher（既定 '../index.html'）へ移動して null を返す。
 * - fitCanvas の戻り値は生きたオブジェクト { w, h, dpr, canvas, refresh(), destroy() }。解像度の自動調整は
 *   全キャンバス共通で、loop が毎フレーム reportFrame(ms) を呼ぶ。下げても速くならないとき（低電力モードで
 *   30fps に制限されている等）は元に戻して調整をやめる。止めたいときは opts.auto === false。
 *   行ったり来たりしないための決まり：下げるときは一気にいちばん下へ → 8 秒なめらかなら 1 段ずつ上げる →
 *   上げて 20 秒以内に遅くなった・コマ落ちが出はじめた段へは二度と上げない。
 * - perf = { fps, frameMs, scale }（window.__KG.perf にそのまま使える）。?debug=1 で左上に表示する。
 * - query(name) は URL の ?name=value を返す（無ければ null）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  if (KG.Platform && KG.Platform._loaded) return;
  var P = (KG.Platform = {});
  P._loaded = true;

  var win = window;
  var doc = document;
  var root = doc.documentElement;
  var noop = function () {};

  function now() { return performance.now(); }
  // その出来事が起きた時刻。画面の切りかえが重くて受け取りがおくれても、「指を離してからの時間」を正しく測れる
  // （時刻が無い・時計の種類がちがう・先の時刻のときは、いまの時刻で代える）
  function evT(e) {
    var n = now(), t = e && e.timeStamp;
    return typeof t === 'number' && t > 0 && t <= n ? t : n;
  }
  function on(target, type, fn, opt) { target.addEventListener(type, fn, opt === undefined ? false : opt); }
  function later(err) { setTimeout(function () { throw err; }, 0); }   // 他の処理を止めずにエラーを表に出す
  function closest(t, sel) { return t && t.closest ? t.closest(sel) : null; }
  // ブラウザ本来の動作を残す要素（文字入力・リンク・ファイル選択など）
  function isNative(t) { return !!closest(t, 'input,textarea,select,a[href],label,[contenteditable],.kg-native'); }
  function prevent(e) { if (e.cancelable) e.preventDefault(); }
  function flushStore() {
    var S = KG.Store;
    if (S && typeof S.flush === 'function') {
      try { S.flush(); } catch (e) { /* 保存の失敗でゲームを止めない */ }
    }
  }

  // ------------------------------------------------------------------ URL

  var params = null;
  P.query = function (name) {
    if (!params) {
      try { params = new URLSearchParams(location.search); } catch (e) { params = { get: function () { return null; } }; }
    }
    return params.get(name);
  };

  // ------------------------------------------------------------------ 一時停止

  var reasons = Object.create(null);
  var pauseCbs = [];
  var resumeCbs = [];
  var clockReset = true;       // 次のフレームの dt を飛ばさないための印

  function isPaused() {
    for (var k in reasons) return true;   // eslint-disable-line no-unreachable-loop
    return false;
  }
  Object.defineProperty(P, 'paused', { get: isPaused, enumerable: true });

  function emit(list, reason) {
    list.slice().forEach(function (cb) {
      try { cb(reason); } catch (e) { later(e); }
    });
  }

  function setPaused(reason, flag) {
    var was = isPaused();
    if (flag) reasons[reason] = true; else delete reasons[reason];
    var is = isPaused();
    if (is === was) return;
    if (is) {
      releaseAll();
      emit(pauseCbs, reason);
      flushStore();
    } else {
      clockReset = true;
      emit(resumeCbs, reason);
    }
  }

  function subscribe(list, cb) {
    list.push(cb);
    return function () {
      var i = list.indexOf(cb);
      if (i >= 0) list.splice(i, 1);
    };
  }
  P.onPause = function (cb) { return subscribe(pauseCbs, cb); };
  P.onResume = function (cb) { return subscribe(resumeCbs, cb); };
  P.pause = function (reason) { setPaused(reason || 'manual', true); };
  P.resume = function (reason) { setPaused(reason || 'manual', false); };

  // ------------------------------------------------------------------ 画面の大きさ・向き

  var vw = 0;
  var vh = 0;
  var orientation = 'landscape';
  var portrait = false;
  var overlay = null;

  function measure() {
    var vv = win.visualViewport;
    var w, h;
    // 拡大中の visualViewport は見えている一部分の大きさになるので使わない
    if (vv && vv.width > 0 && Math.abs((vv.scale || 1) - 1) < 0.01) { w = vv.width; h = vv.height; }
    else { w = win.innerWidth; h = win.innerHeight; }
    w = Math.round(w);
    h = Math.round(h);
    if (!(w > 0 && h > 0)) return;
    if (w !== vw || h !== vh) {
      vw = w;
      vh = h;
      root.style.setProperty('--kg-vw', w + 'px');
      root.style.setProperty('--kg-vh', h + 'px');
      root.style.setProperty('--kg-u', Math.min(w / 1024, h / 768).toFixed(4) + 'px');
    }
    var p = orientation === 'landscape' && h > w;
    if (p !== portrait) {
      portrait = p;
      root.classList.toggle('kg-portrait', p);
      if (p) ensureOverlay();
      setPaused('portrait', p);
    }
    if (p) overlayReason();
  }

  // 本体は横向きなのに表示が縦長（Split View・Slide Over・小さくした窓）か。わからなければ false
  function narrowWindow() {
    try {
      var so = win.screen && win.screen.orientation;
      if (so && typeof so.type === 'string') return so.type.indexOf('landscape') === 0;
      if (typeof win.orientation === 'number') return Math.abs(win.orientation) === 90;
    } catch (e) { /* 判定できない */ }
    return false;
  }

  // 回しても直らないときに「よこむきに してね」と言い続けない
  function overlayReason() {
    if (!overlay) return;
    var narrow = narrowWindow();
    if (overlay.__kgNarrow === narrow) return;
    overlay.__kgNarrow = narrow;
    overlay.classList.toggle('kg-rotate-narrow', narrow);
    overlay.querySelector('.kg-rotate-text').textContent = narrow ? 'がめんを ひろげてね' : 'よこむきに してね';
  }

  // 文字入力中か（キーボードが出ている間は、iOS が入力欄を見える位置へ動かすのを邪魔しない）
  function editing() {
    var a = doc.activeElement;
    return !!a && a !== doc.body && !!closest(a, 'input,textarea,select,[contenteditable],.kg-native');
  }

  function unscroll() {
    if ((win.scrollX || win.scrollY) && !editing()) win.scrollTo(0, 0);
  }

  function settle() {
    measure();
    unscroll();
  }

  // 回転の直後は iOS が古い大きさを返すことがあるので、少し間をおいて測り直す
  function settleSoon() {
    settle();
    requestAnimationFrame(settle);
    setTimeout(settle, 120);
    setTimeout(settle, 400);
    setTimeout(settle, 1000);
  }

  function ensureOverlay() {
    if (overlay || !doc.body) return;
    overlay = doc.createElement('div');
    overlay.className = 'kg-rotate';
    overlay.innerHTML =
      '<div class="kg-rotate-box">' +
      '<div class="kg-rotate-dev"><i></i></div>' +
      '<div class="kg-rotate-text">よこむきに してね</div>' +
      '</div>';
    doc.body.appendChild(overlay);
    if (portrait) overlayReason();
  }

  P.size = function () {
    if (!vw) measure();
    return { w: vw, h: vh };
  };

  P.isStandalone = function () {
    try {
      return navigator.standalone === true ||
        (!!win.matchMedia && win.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches);
    } catch (e) { return false; }
  };

  // ------------------------------------------------------------------ 拡大・スクロール・長押しを止める

  var EDGE = 20;               // 画面の端からこの幅で始まるタッチは「戻る」スワイプ扱いされやすい
  var touchScroller = null;
  var touchY0 = 0;
  var lastTouchEnd = 0;

  function onTouchStart(e) {
    var t = e.touches[0];
    touchScroller = closest(e.target, '.kg-scroll');
    touchY0 = t ? t.clientY : 0;
    // 端から始まるスワイプ（Safari の戻る・進む）を止める。pointer イベントは止まらないのでボタンは効く
    if (t && e.touches.length === 1 && vw && (t.clientX < EDGE || t.clientX > vw - EDGE) && !isNative(e.target)) prevent(e);
  }

  function onTouchMove(e) {
    if (!e.cancelable) return;
    if (e.touches.length > 1) { e.preventDefault(); return; }      // ピンチ
    var sc = touchScroller;
    if (!sc) { e.preventDefault(); return; }
    // .kg-scroll の中でも、端まで来ているのにさらに引っ張ると画面全体が跳ねるので、そのときだけ止める
    var dy = e.touches[0].clientY - touchY0;
    var max = sc.scrollHeight - sc.clientHeight;
    if (max <= 0 || (dy > 0 && sc.scrollTop <= 0) || (dy < 0 && sc.scrollTop >= max - 1)) e.preventDefault();
  }

  function onTouchEnd(e) {
    // touch-action が効かない古い WebKit のためのダブルタップ拡大よけ（2回目のタップの既定動作を止める）
    var t = now();
    if (t - lastTouchEnd < 350 && !isNative(e.target)) prevent(e);
    lastTouchEnd = t;
  }

  function setViewportMeta() {
    var want = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
    var m = doc.querySelector('meta[name="viewport"]');
    if (!m) {
      m = doc.createElement('meta');
      m.name = 'viewport';
      (doc.head || root).appendChild(m);
    }
    if (m.getAttribute('content') !== want) m.setAttribute('content', want);
  }

  // ------------------------------------------------------------------ ユーザー操作のたびに試みること

  var WAKE_IDLE = 3 * 60 * 1000;
  var wake = null;
  var wakeBusy = false;
  var wakeRetryAt = 0;
  var lastInput = 0;
  var persistAsked = false;
  P.persisted = null;          // navigator.storage.persist() の結果（まだなら null）

  function unlockAudio() {
    var A = KG.Audio;
    if (!A || A.ready || typeof A.unlock !== 'function') return;
    try {
      var r = A.unlock();
      if (r && typeof r.catch === 'function') r.catch(noop);
    } catch (e) { /* 次のタッチでまた試す */ }
  }

  function requestWake() {
    if (wake || wakeBusy || !navigator.wakeLock || doc.visibilityState !== 'visible') return;
    if (now() < wakeRetryAt) return;
    wakeBusy = true;
    // 断られたら（低電力モード、古い iOS のホーム画面アプリなど）30 秒は試さない。タッチのたびに頼み直さない
    var failed = function () { wakeBusy = false; wakeRetryAt = now() + 30000; };
    try {
      navigator.wakeLock.request('screen').then(function (s) {
        wakeBusy = false;
        wake = s;
        s.addEventListener('release', function () { if (wake === s) wake = null; });
      }, failed);
    } catch (e) { failed(); }
  }

  function releaseWake() {
    var s = wake;
    wake = null;
    if (s) {
      try { s.release().catch(noop); } catch (e) { /* すでに手放されている */ }
    }
  }

  function requestPersist() {
    if (persistAsked) return;
    persistAsked = true;
    try {
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().then(function (ok) { P.persisted = !!ok; }, noop);
      }
    } catch (e) { /* 使えない環境 */ }
  }

  function onGesture() {
    lastInput = now();
    unlockAudio();
    requestWake();
    requestPersist();
  }

  // ------------------------------------------------------------------ タップ

  var MIN_PRESS = 80;          // 一瞬のタップでも押した見た目が見える最短時間
  var GHOST_MS = 700;
  var pressed = new Map();     // pointerId -> [el…]
  var lastTap = { t: -1e9, x: 0, y: 0, el: null };   // onTap が処理した直近のタッチ
  var pressEvt = null;         // 直近に押下を記録した pointerdown
  var guardUntil = 0;

  var tapSound = function () {
    var A = KG.Audio;
    // A.ready は見ない：鳴らせないときはエンジンが捨てる。最初のタップの音は、解除された瞬間に鳴る（shared/audio.js の冒頭）
    if (!A || typeof A.tone !== 'function') return;
    try {
      A.tone({ freq: 740, type: 'triangle', dur: 0.05, vol: 0.18, attack: 0.002, release: 0.04, slideTo: 1100, slideTime: 0.04 });
    } catch (e) { /* 音が出なくても続行 */ }
  };
  P.setTapSound = function (fn) { tapSound = typeof fn === 'function' ? fn : noop; };

  P.tapGuard = function (ms) {
    guardUntil = Math.max(guardUntil, now() + (ms == null ? 400 : ms));
  };

  function pressEl(el, id) {
    el.classList.add('kg-pressed');
    el.__kgPressAt = now();
    el.__kgPressN = (el.__kgPressN || 0) + 1;
    var list = pressed.get(id);
    if (!list) pressed.set(id, (list = []));
    if (list.indexOf(el) < 0) list.push(el);
    else el.__kgPressN--;                                      // 同じ要素に onTap を2つ付けたとき、押下は1回ぶん
  }

  function unpress(el) {
    if (el.__kgPressN > 0 && --el.__kgPressN > 0) return;    // 別の指がまだ押している
    var left = MIN_PRESS - (now() - el.__kgPressAt);
    if (left > 0) setTimeout(function () { if (!el.__kgPressN) el.classList.remove('kg-pressed'); }, left);
    else el.classList.remove('kg-pressed');
  }

  function releasePointer(id, e) {
    var list = pressed.get(id);
    if (!list) return;
    pressed.delete(id);
    var t = now();
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      el.__kgTapAt = t;
      if (el === lastTap.el && e && e.pointerType !== 'mouse') lastTap.t = t;   // 長押しのあとの click も捨てられるように
      unpress(el);
      if (e && el.__kgUps) el.__kgUps.slice().forEach(function (up) { up(e); });
    }
  }

  function releaseAll() {
    Array.from(pressed.keys()).forEach(function (id) { releasePointer(id, null); });
  }

  P.onTap = function (el, handler, o) {
    o = o || {};
    var upMode = o.on === 'up';
    var armed = null;

    function disabled() {
      return el.disabled || el.classList.contains('kg-disabled') || el.getAttribute('aria-disabled') === 'true';
    }
    function fire(e) {
      if (o.sound !== false) tapSound();
      handler.call(el, e, el);
    }
    function down(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.__kgTap && e.__kgTap !== el) return;               // 内側の onTap がもう受けた
      e.__kgTap = el;                                          // （同じ要素に複数付けたものは全部呼ぶ）
      var t = now();
      if (disabled() || t < guardUntil) return;
      // 離した知らせが来なかった指の後始末（同じ pointerdown を、同じ要素の別の onTap が先に受けた場合は別）
      if (pressed.has(e.pointerId) && pressEvt !== e) releasePointer(e.pointerId, null);
      pressEvt = e;
      pressEl(el, e.pointerId);
      el.__kgTapAt = t;
      if (e.pointerType === 'mouse') {
        if (!isNative(e.target)) e.preventDefault();          // フォーカスの枠や文字選択を出さない
      } else {
        lastTap.t = t;
        lastTap.x = e.clientX;
        lastTap.y = e.clientY;
        lastTap.el = el;
      }
      if (upMode) { armed = e.pointerId; return; }
      fire(e);
    }
    function up(e) {                                           // on:'up' のときだけ使う
      if (armed !== e.pointerId) return;
      armed = null;
      if (e.type !== 'pointerup' || disabled() || now() < guardUntil) return;
      var r = el.getBoundingClientRect();
      var m = 16;                                              // 指が少しずれて離れても押したことにする
      if (e.clientX < r.left - m || e.clientX > r.right + m || e.clientY < r.top - m || e.clientY > r.bottom + m) return;
      fire(e);
    }
    function click(e) {
      // タッチやマウスは pointerdown で処理済みなので、あとから来る click は捨てる。
      // ここで拾うのは pointer を伴わない起動（キーボード、VoiceOver、el.click()）だけ
      if (e.__kgTap && e.__kgTap !== el) return;
      e.__kgTap = el;
      var t = now();
      var at = evT(e);
      if (at - (el.__kgTapAt || -1e9) < GHOST_MS || at - lastTap.t < GHOST_MS) return;
      if (disabled() || t < guardUntil) return;
      fire(e);
    }

    if (upMode) (el.__kgUps = el.__kgUps || []).push(up);
    on(el, 'pointerdown', down);
    on(el, 'click', click);
    return function () {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('click', click);
      var i = el.__kgUps ? el.__kgUps.indexOf(up) : -1;
      if (i >= 0) el.__kgUps.splice(i, 1);
    };
  };

  // iOS は指を離したあと「そのとき指の下にある要素」へ click を送る。pointerdown で画面を切り替えると、
  // 新しい画面の同じ位置にあるリンクなどが押されてしまう（ゴーストクリック）ので、ここで捨てる
  function bustGhostClick(e) {
    if (!lastTap.el || evT(e) - lastTap.t > GHOST_MS) return;
    if (lastTap.el.contains(e.target)) return;                 // 自分への click は onTap 側で捨てる
    if (Math.abs(e.clientX - lastTap.x) > 30 || Math.abs(e.clientY - lastTap.y) > 30) return;
    e.stopPropagation();
    e.preventDefault();
  }

  // ------------------------------------------------------------------ ループ

  var loops = [];
  var rafOn = false;
  var lastT = 0;
  var perf = (P.perf = { fps: 60, frameMs: 1000 / 60, scale: 1 });

  function frame(t) {
    if (!loops.length) { rafOn = false; return; }
    requestAnimationFrame(frame);
    if (isPaused()) { clockReset = true; return; }
    var raw;
    if (clockReset) {
      clockReset = false;
      raw = 1000 / 60;         // 始めた直後・再開直後の1フレーム目は時間を飛ばさない
    } else {
      raw = t - lastT;
      P.reportFrame(raw);
    }
    lastT = t;
    var dt = Math.min(Math.max(raw, 0), 50) / 1000;
    var dead = false;
    for (var i = 0; i < loops.length; i++) {
      var item = loops[i];
      if (item.dead) { dead = true; continue; }
      try { item.fn(dt, t); } catch (e) { later(e); }
    }
    if (dead) loops = loops.filter(function (x) { return !x.dead; });
  }

  P.loop = function (fn) {
    var item = { fn: fn, dead: false };
    loops.push(item);
    if (!rafOn) {
      rafOn = true;
      clockReset = true;
      requestAnimationFrame(frame);
    }
    return { stop: function () { item.dead = true; } };
  };

  // ------------------------------------------------------------------ Canvas と解像度の自動調整

  var QUALITY = [1, 0.85, 0.7, 0.6, 0.5];   // DPR に掛ける倍率
  var LOWEST = QUALITY.length - 1;
  var SLOW_MS = 21;                         // これより遅い（約48fps未満）が続いたら下げる
  var FAST_MS = 17.5;                       // これより速いのが続いたら1段戻してみる
  var fitted = [];
  // floor: これより上（きれい）には戻さない段。climbed: 「上げたばかり」とみなす残り区間数（1区間は約1秒）
  var q = { level: 0, floor: 0, sum: 0, n: 0, slow: 0, fast: 0, worse: 0, climbed: 0, locked: false, probe: null };

  function applyQuality(level) {
    q.level = level;
    perf.scale = QUALITY[level];
    fitted.forEach(function (f) { f.refresh(); });
  }

  // 約1秒ごとの平均フレーム時間で判断する。
  // 画面の更新は 16.7ms の倍数に丸められるので、少し下げただけでは効果が見えないことがある。
  // そこで遅いときはいったん一番下まで下げて「解像度が原因か」を確かめ、速くなったら少しずつ戻す。
  function evaluate(avg) {
    if (q.probe) {
      if (--q.probe.wait > 0) return;       // 切り替え直後の1区間は捨てる
      var pr = q.probe;
      q.probe = null;
      if (avg > pr.before * 0.85) {
        // 一番下まで下げても速くならない＝描画の重さが原因ではない（低電力モードの 30fps 制限など）。
        // ぼやけるだけ損なので元に戻して、以後は調整しない
        q.locked = true;
        applyQuality(pr.prev);
        return;
      }
    }
    if (q.climbed > 0) q.climbed--;
    // 1段上げたら、遅いとまでは言えないが滑らかでもない（17.5〜21ms ＝ ときどきコマ落ち）状態になった。
    // 「下げる」にも「上げる」にも当たらないので放っておくと居座る。上げる前は滑らかだったのだから戻す
    if (q.climbed > 0 && avg >= FAST_MS && avg <= SLOW_MS && q.level < LOWEST) {
      if (++q.worse >= 3) {
        q.worse = 0;
        q.slow = 0;
        q.fast = 0;
        q.climbed = 0;
        q.floor = q.level + 1;
        applyQuality(q.level + 1);
        return;
      }
    } else q.worse = 0;
    if (avg > SLOW_MS) {
      q.fast = 0;
      if (++q.slow < 2 || q.level >= LOWEST) return;
      q.slow = 0;
      if (q.climbed > 0) {
        // 上げてから20秒以内に遅くなった → その段は重すぎる。1段戻して、もうそこより上げない
        q.climbed = 0;
        q.floor = q.level + 1;
        applyQuality(q.level + 1);
      } else {
        q.probe = { before: avg, prev: q.level, wait: 2 };
        applyQuality(LOWEST);
      }
    } else if (avg < FAST_MS) {
      q.slow = 0;
      if (++q.fast >= 8 && q.level > q.floor) {
        q.fast = 0;
        q.climbed = 20;
        applyQuality(q.level - 1);
      }
    } else {
      q.slow = 0;
      q.fast = 0;
    }
  }

  P.reportFrame = function (ms) {
    if (!(ms > 0) || ms > 250) return;      // 復帰直後などの飛びは数えない
    perf.frameMs += (ms - perf.frameMs) * 0.1;
    perf.fps = 1000 / perf.frameMs;
    if (q.locked || !fitted.length) return;
    q.sum += ms;
    q.n++;
    if (q.sum < 1000) return;               // 約1秒ごとに平均を見る
    var avg = q.sum / q.n;
    q.sum = 0;
    q.n = 0;
    evaluate(avg);
  };

  P.fitCanvas = function (canvas, o) {
    o = o || {};
    var maxDpr = o.maxDpr || 2;
    var info = { w: 0, h: 0, dpr: 1, canvas: canvas };
    var ro = null;

    function refresh() {
      var par = canvas.parentElement;
      if (!par) return;
      var w = par.clientWidth;
      var h = par.clientHeight;
      if (!(w > 0 && h > 0)) return;        // 非表示の間は触らない
      var base = Math.min(win.devicePixelRatio || 1, maxDpr);
      // 自動調整で下げるのは DPR 1 まで（それ以下は文字が読めなくなる）
      var dpr = o.auto === false ? base : Math.max(Math.min(base, 1), base * QUALITY[q.level]);
      var pw = Math.max(1, Math.round(w * dpr));
      var ph = Math.max(1, Math.round(h * dpr));
      if (pw === canvas.width && ph === canvas.height && w === info.w && h === info.h && dpr === info.dpr) return;
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      info.w = w;
      info.h = h;
      info.dpr = dpr;
      if (typeof o.onResize === 'function') o.onResize(w, h, dpr);
    }

    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    info.refresh = refresh;
    info.destroy = function () {
      var i = fitted.indexOf(info);
      if (i >= 0) fitted.splice(i, 1);
      if (ro) ro.disconnect();
      win.removeEventListener('resize', refresh);
    };
    fitted.push(info);
    refresh();
    if (typeof ResizeObserver === 'function' && canvas.parentElement) {
      ro = new ResizeObserver(refresh);
      ro.observe(canvas.parentElement);
    }
    on(win, 'resize', refresh);
    return info;
  };

  // ------------------------------------------------------------------ ページ移動・プレイヤー・フォント

  var navigating = false;
  var RELOAD_KEY = 'kg1:reloadAt';
  var RELOAD_GAP = 10000;
  var reloadWanted = false;
  var reloadTimer = 0;

  // 保存先に残せていない「今のプレイヤー」を ?player= で次のページへ渡す
  function carryPlayer(url) {
    var S = KG.Store;
    var id = null;
    try { id = S && typeof S.volatileCurrent === 'function' ? S.volatileCurrent() : null; } catch (e) { /* 付けないだけ */ }
    if (!id || /[?&]player=/.test(url)) return url;
    var hash = '';
    var i = url.indexOf('#');
    if (i >= 0) { hash = url.slice(i); url = url.slice(0, i); }
    return url + (url.indexOf('?') < 0 ? '?' : '&') + 'player=' + encodeURIComponent(id) + hash;
  }

  // 保存データやページの状態が古くなったので読み込み直す。force = 回数の制限を見ない（bfcache からの復元）
  function reloadFresh(force) {
    if (navigating) return;
    if (doc.visibilityState === 'hidden') { reloadWanted = true; return; }   // 見えるようになってから
    var t = Date.now();
    if (!force) {
      // 2つの窓で同じ人が同時に遊んでいると、たがいの保存のたびに読み込み直しになる。くり返さない
      var last = 0;
      try { last = Number(sessionStorage.getItem(RELOAD_KEY)) || 0; } catch (e) { /* 使えなければ制限なし */ }
      if (t - last < RELOAD_GAP) {
        // 古いままでは保存できないので、あきらめずに間をおいて読み込み直す
        if (!reloadTimer) reloadTimer = setTimeout(function () { reloadTimer = 0; reloadFresh(false); }, RELOAD_GAP - (t - last) + 100);
        return;
      }
    }
    try { sessionStorage.setItem(RELOAD_KEY, String(t)); } catch (e) { /* 同上 */ }
    reloadWanted = false;
    navigating = true;
    flushStore();                    // 古くなった人のぶんは Store が書かない。ほかの人の書き残しだけが書かれる
    try { location.reload(); } catch (e) { navigating = false; }
    setTimeout(function () { navigating = false; }, 1500);
  }
  P._reloadFresh = reloadFresh;      // テスト用

  P.go = function (url, o) {
    if (navigating) return;
    navigating = true;
    flushStore();
    url = carryPlayer(String(url));
    try {
      if (o && o.push) location.href = url; else location.replace(url);
    } catch (e) { location.href = url; }
    setTimeout(function () { navigating = false; }, 1500);   // 戻るで復元されたページが固まらないように
  };

  P.requirePlayer = function (launcher) {
    var S = KG.Store;
    if (!S) throw new Error('KG.Platform.requirePlayer: 先に shared/store.js を読み込むこと');
    var want = P.query('player');                             // テスト用: ?player=aoi
    if (want && S.player(want)) S.setCurrentId(want);
    var id = S.getCurrentId();
    if (!id) {
      P.go(launcher || '../index.html');
      return null;
    }
    return S.load(id);
  };

  P.loadFonts = function (families, timeoutMs) {
    families = families || ['KG Round'];
    if (!doc.fonts || typeof doc.fonts.load !== 'function') return Promise.resolve(false);
    var loads = families.map(function (f) {
      try { return doc.fonts.load('32px "' + f + '"', 'あ1').catch(noop); } catch (e) { return null; }
    });
    var timeout = new Promise(function (resolve) {
      setTimeout(function () { resolve(false); }, timeoutMs == null ? 3000 : timeoutMs);
    });
    return Promise.race([Promise.all(loads).then(function () { return true; }), timeout]);
  };

  // ------------------------------------------------------------------ デバッグ表示

  function startDebug() {
    var el = doc.createElement('div');
    el.className = 'kg-debug';
    doc.body.appendChild(el);
    setInterval(function () {
      el.textContent = perf.fps.toFixed(0) + 'fps ' + perf.frameMs.toFixed(1) + 'ms x' + perf.scale +
        (q.locked ? ' lock' : '') + ' ' + vw + '×' + vh + (isPaused() ? ' PAUSE' : '');
    }, 500);
  }

  // ------------------------------------------------------------------ init

  var inited = false;

  P.init = function (o) {
    if (o && o.orientation) orientation = o.orientation;
    if (inited) { measure(); return P; }
    inited = true;

    setViewportMeta();
    root.classList.add('kg-on');
    if (P.isStandalone()) root.classList.add('kg-standalone');
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';   // 消音スイッチでも鳴らす
    } catch (e) { /* 対応していない */ }

    // 拡大（ピンチ・ダブルタップ・トラックパッド）
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
      on(doc, type, prevent, { passive: false });
    });
    on(doc, 'dblclick', prevent);
    on(win, 'wheel', function (e) { if (e.ctrlKey) prevent(e); }, { passive: false });

    // スクロール・跳ね返り
    on(doc, 'touchstart', onTouchStart, { passive: false });
    on(doc, 'touchmove', onTouchMove, { passive: false });
    on(doc, 'touchend', onTouchEnd, { passive: false });
    on(win, 'scroll', unscroll);

    // 長押しのメニュー・選択・ドラッグ
    on(doc, 'contextmenu', function (e) { if (!isNative(e.target)) prevent(e); });
    on(doc, 'selectstart', function (e) { if (!isNative(e.target)) prevent(e); });
    on(doc, 'dragstart', prevent);

    // ユーザー操作のたびに試みること（音の解錠など）。on:'up' のハンドラより先に走るよう、先に登録する
    ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (type) { on(win, type, onGesture, true); });
    on(win, 'pointerdown', function () { lastInput = now(); }, true);
    // 押した見た目の後始末（on:'up' の発火もここ）
    on(win, 'pointerup', function (e) { releasePointer(e.pointerId, e); }, true);
    on(win, 'pointercancel', function (e) { releasePointer(e.pointerId, e); }, true);
    on(win, 'blur', releaseAll);
    on(doc, 'click', bustGhostClick, true);
    setInterval(function () { if (wake && now() - lastInput > WAKE_IDLE) releaseWake(); }, 30000);

    // 画面の大きさ・向き
    on(win, 'resize', settleSoon);
    on(win, 'orientationchange', settleSoon);
    if (win.visualViewport) {
      on(win.visualViewport, 'resize', settle);
      on(win.visualViewport, 'scroll', unscroll);
      // 入力を終えてキーボードが閉じたら、ずれたままにしない
      on(doc, 'focusout', function () { setTimeout(settle, 60); });
    }

    // 別のアプリへ・画面オフ
    on(doc, 'visibilitychange', function () {
      var hidden = doc.visibilityState === 'hidden';
      if (hidden) flushStore();
      setPaused('hidden', hidden);
      if (hidden) flushStore();                          // 止まるときにゲームが頼んだ保存（とちゅうまでの記録）も、いま書く
      if (!hidden) {
        lastInput = now();
        settleSoon();
        unlockAudio();
        requestWake();
        if (reloadWanted) reloadFresh(false);
      }
    });
    on(win, 'pagehide', function () {
      flushStore();
      setPaused('hidden', true);
      flushStore();
    });
    on(win, 'pageshow', function (e) {
      // 「戻る」「進む」で前のページが丸ごと復元された。保存データも場面も古いままなので、最初から読み込み直す
      if (e.persisted) { navigating = false; reloadFresh(true); return; }
      if (doc.visibilityState !== 'hidden') setPaused('hidden', false);
      settleSoon();
    });
    // ほかのタブ・窓が同じ人の保存データを書きかえた（このページの内容は古く、もう保存できない）
    if (KG.Store && typeof KG.Store.onExternalChange === 'function') {
      KG.Store.onExternalChange(function () { reloadFresh(false); });
    }

    measure();
    if (doc.visibilityState === 'hidden') setPaused('hidden', true);

    var ready = function () {
      if (orientation === 'landscape') ensureOverlay();
      settle();
      if (P.query('debug') === '1') startDebug();
    };
    if (doc.body) ready(); else on(doc, 'DOMContentLoaded', ready);
    return P;
  };
})();
