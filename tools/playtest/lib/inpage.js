'use strict';
/*
 * ページの中に入れる観測用スクリプト（context.addInitScript で、ゲームのスクリプトより先に実行される）。
 * ゲームの関数は呼ばない。やるのは「見る」ことだけ：
 *   - __KG.state() / __KG.events の読み取り（poll）
 *   - 画面に届いた pointerdown の記録（ボットのタップが、いつ・どの要素に届いたか）
 *   - requestAnimationFrame の間隔（ゲームの申告とは別に測る fps）
 *   - WebAudio の発音回数と、そのときの AudioContext の状態
 * 例外として、テスト条件を作るために次の2つだけはページの状態を変える：
 *   - localStorage の復元とプレイヤーの選択（タブごとに最初の1回だけ）
 *   - Date をずらす（「次の日」の再現。dayOffsetMs が 0 でないときだけ）
 *
 * この関数は文字列化されてページへ送られるので、外側の変数を参照してはいけない。
 */
module.exports = function inpage(cfg) {
  if (window.__kgBot || window !== window.top) return;
  var B = (window.__kgBot = { v: 1 });
  var perfNow = function () { return performance.now(); };
  var getKG = function () { return window.__KG; };   // ゲームのフック。ここから読むのは game / state() / events / perf だけ

  // ---- Date をずらす
  if (cfg && cfg.dayOffsetMs) {
    var off = cfg.dayOffsetMs;
    var RealDate = Date;
    var Shifted = function Date() {
      var a = arguments;
      if (!(this instanceof Shifted)) return new RealDate(RealDate.now() + off).toString();
      return a.length === 0 ? new RealDate(RealDate.now() + off) : new (Function.prototype.bind.apply(RealDate, [null].concat([].slice.call(a))))();
    };
    Shifted.prototype = RealDate.prototype;
    Shifted.now = function () { return RealDate.now() + off; };
    Shifted.parse = RealDate.parse;
    Shifted.UTC = RealDate.UTC;
    window.Date = Shifted;
    B.realNow = function () { return RealDate.now(); };
  } else {
    B.realNow = function () { return Date.now(); };
  }

  // ---- localStorage の復元とプレイヤーの選択（タブごとに1回。ページ移動のたびに上書きしない）
  try {
    if (cfg && (cfg.storage || cfg.player) && !sessionStorage.getItem('__kgBotInit')) {
      sessionStorage.setItem('__kgBotInit', '1');
      if (cfg.storage) for (var sk in cfg.storage) localStorage.setItem(sk, cfg.storage[sk]);
      if (cfg.player) localStorage.setItem('kg1:current', cfg.player);
    }
  } catch (e) { /* about:blank などでは保存に触れない */ }

  function desc(el) {
    if (!el || !el.tagName) return null;
    var s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    var c = typeof el.className === 'string' ? el.className.trim() : '';
    if (c) s += '.' + c.split(/\s+/).slice(0, 3).join('.');
    return s;
  }
  function closestAttr(el, attr) {
    var hit = el && el.closest ? el.closest('[' + attr + ']') : null;
    return hit ? hit.getAttribute(attr) : null;
  }

  // ---- 届いた pointerdown の記録
  B.taps = [];
  B.tapSeq = 0;
  B.sndLat = [];
  var lastTap = null;
  window.addEventListener('pointerdown', function (e) {
    var rec = {
      seq: ++B.tapSeq, t: perfNow(), x: e.clientX, y: e.clientY, pt: e.pointerType,
      key: closestAttr(e.target, 'data-kg-key'), act: closestAttr(e.target, 'data-kg-act'), el: desc(e.target),
    };
    // キー以外に当たったタップは、その瞬間の場面も残す（場面が変わった直後に、出てきたボタンを押してしまったかを後で判定する）
    if (rec.key == null) {
      try { var K = getKG(); var s0 = K && typeof K.state === 'function' ? K.state() : null; rec.scene = s0 ? s0.scene : null; } catch (err) { rec.scene = null; }
    }
    lastTap = { seq: rec.seq, t: rec.t, snd: false };
    B.taps.push(rec);
    if (B.taps.length > 300) B.taps.splice(0, 150);
  }, { capture: true, passive: true });

  // ---- フレーム間隔
  var fN = 0, fSum = 0, fMax = 0, fLong = 0, fOver = 0, fLast = 0;
  var fLongs = [];   // 34ms を超えたフレーム [始まりの時刻, 長さ]。どのイベントのときに落ちたかを後で突き合わせる
  function onFrame() {
    // rAF に渡される時刻（フレームの予定時刻）ではなく、実際に呼ばれた時刻で測る。
    // メインスレッドが固まっていた時間は、予定時刻の差には全部は出ない（90ms 固まっても 67ms に見える）
    var t = perfNow();
    if (fLast) {
      var d = t - fLast;
      if (d < 1000) {
        fN++; fSum += d; if (d > fMax) fMax = d; if (d > 50) fLong++;
        if (d > 34) { fOver++; if (fLongs.length < 400) fLongs.push([Math.round(fLast * 10) / 10, Math.round(d * 10) / 10]); }
      }
    }
    fLast = t;
    requestAnimationFrame(onFrame);
  }
  requestAnimationFrame(onFrame);
  document.addEventListener('visibilitychange', function () { fLast = 0; });
  B.takeFrames = function () {
    var r = { n: fN, sum: fSum, max: fMax, long: fLong, over: fOver, longs: fLongs };
    fN = 0; fSum = 0; fMax = 0; fLong = 0; fOver = 0; fLongs = [];
    return r;
  };

  // ---- 音の観測
  var A = (B.audio = { starts: 0, notRunning: 0, ctxs: [] });
  if (!cfg || cfg.audioProbe !== false) {
    try {
      var patchStart = function (Ctor) {
        if (!Ctor || !Ctor.prototype || !Object.prototype.hasOwnProperty.call(Ctor.prototype, 'start')) return;
        var orig = Ctor.prototype.start;
        Ctor.prototype.start = function (when) {
          try {
            var ctx = this.context;
            A.starts++;
            if (ctx.state !== 'running') A.notRunning++;
            if (A.ctxs.indexOf(ctx) < 0) A.ctxs.push(ctx);
            if (lastTap && !lastTap.snd) {
              var t = perfNow();
              if (t - lastTap.t < 500) {
                lastTap.snd = true;
                B.sndLat.push([lastTap.seq, Math.round((t - lastTap.t + Math.max(0, ((when || 0) - ctx.currentTime)) * 1000) * 10) / 10]);
              }
            }
          } catch (e) { /* 観測の失敗でゲームを止めない */ }
          return orig.apply(this, arguments);
        };
      };
      patchStart(window.AudioScheduledSourceNode);
      patchStart(window.AudioBufferSourceNode);
      patchStart(window.OscillatorNode);
      patchStart(window.ConstantSourceNode);
      var wrapCtx = function (name) {
        var AC = window[name];
        if (!AC) return null;
        var W = function () {
          var ctx = Reflect.construct(AC, arguments, new.target || W);
          try { if (A.ctxs.indexOf(ctx) < 0) A.ctxs.push(ctx); } catch (e) { /* 同上 */ }
          return ctx;
        };
        W.prototype = AC.prototype;
        Object.setPrototypeOf(W, AC);
        window[name] = W;
        return W;
      };
      var W1 = wrapCtx('AudioContext');
      if (window.webkitAudioContext) { if (W1) window.webkitAudioContext = W1; else wrapCtx('webkitAudioContext'); }
    } catch (e) { /* WebAudio が無い環境 */ }
  }
  B.audioInfo = function () {
    var states = [];
    for (var i = 0; i < A.ctxs.length; i++) states.push(A.ctxs[i].state);
    return { starts: A.starts, notRunning: A.notRunning, states: states };
  };

  // ---- 要素の位置と見え方
  function elInfo(el) {
    var r = el.getBoundingClientRect();
    var cs = getComputedStyle(el);
    var inView = r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
    var shown = el.checkVisibility
      ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      : cs.visibility !== 'hidden' && cs.display !== 'none';
    var cx = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
    var cy = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    var hit = null, covered = false;
    if (inView && shown) {
      hit = document.elementFromPoint(cx, cy);
      covered = !(hit && (hit === el || el.contains(hit)));
    }
    return {
      x: r.left, y: r.top, w: r.width, h: r.height,
      visible: inView && shown,
      covered: covered, coveredBy: covered ? desc(hit) : null,
      disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
      clipped: inView && (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5),
    };
  }
  B.findKey = function (k) {
    var els = document.querySelectorAll('[data-kg-key]');
    var best = null;
    for (var i = 0; i < els.length; i++) {
      if (els[i].getAttribute('data-kg-key') !== k) continue;
      var info = elInfo(els[i]);
      if (!best || (info.visible && !best.visible) || (info.visible && best.covered && !info.covered)) best = info;
    }
    return best;
  };
  B.allKeys = function () {
    var els = document.querySelectorAll('[data-kg-key]');
    var out = [];
    for (var i = 0; i < els.length; i++) {
      var info = elInfo(els[i]);
      info.key = els[i].getAttribute('data-kg-key');
      out.push(info);
    }
    return out;
  };
  // テンキーの中に「押しても反応しない所」が無いかを調べる（契約：当たり判定はすき間なく敷き詰める）。
  // 見えているキー全体を囲む四角の中を細かく打診し、どのキーにも当たらない点を数える
  B.padDead = function () {
    var els = document.querySelectorAll('[data-kg-key]');
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
    for (var i = 0; i < els.length; i++) {
      var info = elInfo(els[i]);
      if (!info.visible) continue;
      n++;
      x0 = Math.min(x0, info.x); y0 = Math.min(y0, info.y); x1 = Math.max(x1, info.x + info.w); y1 = Math.max(y1, info.y + info.h);
    }
    if (!n) return null;
    var step = 5, total = 0, dead = 0, examples = [];
    for (var y = y0 + 2; y < y1 - 1; y += step) {
      for (var x = x0 + 2; x < x1 - 1; x += step) {
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        total++;
        var hit = document.elementFromPoint(x, y);
        if (!(hit && hit.closest && hit.closest('[data-kg-key]'))) {
          dead++;
          if (examples.length < 3) examples.push({ x: Math.round(x), y: Math.round(y), el: desc(hit) });
        }
      }
    }
    return { total: total, dead: dead, examples: examples };
  };
  B.acts = function () {
    var els = document.querySelectorAll('[data-kg-act]');
    var out = [];
    for (var i = 0; i < els.length; i++) {
      var info = elInfo(els[i]);
      info.name = els[i].getAttribute('data-kg-act');
      info.text = (els[i].textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      out.push(info);
    }
    return out;
  };
  B.env = function () {
    var vv = window.visualViewport;
    var de = document.documentElement, se = document.scrollingElement || de;
    var meta = document.querySelector('meta[name="viewport"]');
    return {
      scale: vv ? vv.scale : 1, vvTop: vv ? vv.offsetTop : 0, vvLeft: vv ? vv.offsetLeft : 0,
      sx: window.scrollX, sy: window.scrollY, st: se.scrollTop, sl: se.scrollLeft,
      iw: innerWidth, ih: innerHeight, docW: de.scrollWidth, docH: de.scrollHeight,
      viewport: meta ? meta.getAttribute('content') : null,
      hidden: document.hidden, url: location.href, title: document.title,
      sel: String(window.getSelection ? window.getSelection() : '').length,
    };
  };
  B.skills = function () {
    try {
      var list = window.KG && window.KG.Learn && window.KG.Learn.SKILLS;
      if (!list || !list.length) return null;
      var out = {};
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (s && s.id) out[s.id] = { targetMs: s.targetMs, grade: s.grade, name: s.name, group: s.group };
      }
      return out;
    } catch (e) { return null; }
  };
  B.storage = function () {
    var out = {};
    try {
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); out[k] = localStorage.getItem(k); }
    } catch (e) { return null; }
    return out;
  };

  function jsonSafe(v) {
    if (v == null) return v;
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return { __unserializable: String(e) }; }
  }

  // ---- まとめて読む。q = { key, keys, acts, frames, env, skills, audio }
  var lastEv = null;
  B.poll = function (q) {
    var out = { origin: performance.timeOrigin, now: perfNow(), epoch: B.realNow(), dateNow: Date.now() };
    var K = getKG();
    out.hasKG = !!K;
    if (K) {
      out.game = typeof K.game === 'string' ? K.game : null;
      if (typeof K.state === 'function') {
        try {
          var s = K.state();
          if (s && typeof s === 'object') {
            var p = s.problem;
            out.st = {
              scene: s.scene, player: s.player, typed: s.typed, accepting: s.accepting,
              problem: p ? {
                key: p.key, text: p.text, keys: Array.isArray(p.keys) ? p.keys.slice() : p.keys,
                tier: p.tier, review: p.review, skill: p.skill, revealed: p.revealed, shownAt: p.shownAt, timed: p.timed,
              } : null,
              stats: jsonSafe(s.stats),
            };
          } else {
            out.stErr = 'state() が オブジェクトを返さない';
          }
        } catch (e) { out.stErr = 'state() が例外: ' + (e && e.message ? e.message : e); }
      } else {
        out.stErr = '__KG.state が関数でない';
      }
      var ev = K.events;
      if (Array.isArray(ev)) {
        var n = ev.length;
        if (n && ev[n - 1] !== lastEv) {
          var i = lastEv ? ev.lastIndexOf(lastEv) : -1;
          if (lastEv && i < 0) out.evLost = true;   // 前回読んだ所が配列から消えていた（取りこぼしたかもしれない）
          var fresh = ev.slice(i + 1);
          if (fresh.length > 1000) { fresh = fresh.slice(-1000); out.evLost = true; }
          lastEv = ev[n - 1];
          out.ev = jsonSafe(fresh);
        }
      } else {
        out.evErr = '__KG.events が配列でない';
      }
      if (K.perf && typeof K.perf === 'object') out.perf = { fps: K.perf.fps, frameMs: K.perf.frameMs };
    }
    if (B.taps.length) out.taps = B.taps.splice(0, B.taps.length);
    if (B.sndLat.length) out.snd = B.sndLat.splice(0, B.sndLat.length);
    if (q) {
      if (q.key != null) out.key = B.findKey(q.key);
      if (q.keys) out.keys = B.allKeys();
      if (q.acts) out.acts = B.acts();
      if (q.padDead) out.padDead = B.padDead();
      if (q.frames) out.frames = B.takeFrames();
      if (q.env) out.env = B.env();
      if (q.skills) out.skills = B.skills();
      if (q.audio) out.audio = B.audioInfo();
      if (q.storage) out.storage = B.storage();
    }
    return out;
  };
};
