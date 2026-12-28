/*
 * KG.Naoshi — なおし。回の終わりに、まちがえた問題を自分で直す時間（2本のゲームで同じ部品）。
 * 仕様は docs/spec-final.md 6 章。shared/pad.js・shared/help.js のあとに読む。見た目は shared/core.css の .kg-nao*。
 *
 * 1. 集める（回のはじめに作り、1問終わるたびに呼ぶ）
 *      var nao = KG.Naoshi.collect();
 *      nao.done(problem, { misses: judge.misses, help: help.level, slip: judge.quickFix });
 *    まちがえた問題（打ちすべりは のぞく）と、答えを見て写した問題が入る。あとで同じ式が もう一度出て、まちがえず・答えを見ずに
 *    解けたら fixed（直した）になる。自分で決めたいときは nao.add(problem, { fixed: true / false })。
 *      nao.items … 全部（{ problem, key, misses, help, fixed, weight }）／ nao.left() … まだ直していないもの（重い順）／ nao.count()
 *
 * 2. 結果に並べる
 *      host.appendChild(KG.Naoshi.list(nao.items, { max: 3, grade: 2, onStart: function () { … open … } }));
 *    見出し「きょうの なおし／今日の直し」・式と正しい答え（まだのもの → 重い順に max 件）・直したものには印。
 *    onStart を渡すと、まだのものがあるときだけ「なおす」ボタン（data-kg-act="naoshi"）が付く。集めたものが無ければ null を返す。
 *
 * 3. 1問ずつ解き直す
 *      var ctl = KG.Naoshi.open({ host: el, learn: profile.learn, items: nao.left(), grade: 2, padSide: 'right', padLayout: 'phone',
 *                                 symbols: KG.Pad.symbolsFor(profile), max: 3, sfx: { key, ok, miss, hint, done }, onDone: function (r) { … } });
 *    host いっぱいにかぶさる（テンキーは、ゲームと同じ側）。答えはかくす。ヒントボタンは はじめから出ている。時間では何も出ない。
 *    まちがえた1回目のあとに考え方が出るのは、ゲームの中と同じ。答えを見て写したときは、印は付かず、さいごに もう1回だけ出す。
 *    r = { asked, solved, all（今回 出した分を全部直せたか）, rest（max に入りきらず、まだ のこっている数）, quit（とちゅうで「おわる」を押したか）,
 *          items: [{ problem, key, solved, help, misses }] }。rest があるときは「ぜんぶ なおした！」と言わず「3つ なおした！」と言う
 *    直せたものは、渡した items の要素の fixed を true にする（結果にもどって list を作り直せば、印が付く）。
 *    KG.Learn.report は、1問解くたびに、この中で呼ぶ（naoshi: true。問題数・正答率・★・⚡・復習の箱には数えず、「直せた」の印だけが残る。
 *    あしたの朝は、直せていないものが先に来る）。ゲームは呼ばない。保存（KG.Store）はゲームがする。
 *    ctl = { el, stage（左の場所。キャラクターなどを足してよい）, state(), close() }
 *    KG.Naoshi.state() … 開いている間は { scene: 'naoshi', problem, typed, accepting }、閉じていれば null（__KG.state() にまぜる）
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});

  var TUNE = {
    NEXT: 820,             // 解けてから、つぎの問題まで（印がつくのを見る間）
    END: 1700,             // さいごの ひとことを見せる時間
    TAIL: 700,             // まちがえた答えの続きを受け流す時間（KG.Judge の tail）
  };

  var TEXT = {
    kid: {
      list: 'きょうの なおし', start: 'なおす', did: 'なおした',
      title: 'なおしタイム', quit: 'おわる',
      ok: ['なおった！', 'できた！', 'やったね！'], hint: 'ヒントで とけた！', seen: 'あとで もう1回',
      again: 'こんどは こたえを 見ないで', all: 'ぜんぶ なおした！', some: function (n) { return n + 'つ なおした！'; }, none: 'また あとで やってみよう',
    },
    big: {
      list: '今日の直し', start: '直す', did: '直した',
      title: '今日の直し', quit: '終わる',
      ok: ['直った！', 'できた！', 'その調子！'], hint: 'ヒントで解けた！', seen: 'あとでもう1回',
      again: '今度は答えを見ないで', all: '全部直した！', some: function (n) { return n + '問 直した！'; }, none: 'また今度やってみよう',
    },
  };

  var STAR = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3.5l6.2 12.9 14.2 1.9-10.4 9.8 2.6 14.1L24 35.3 11.4 42.2 14 28.1 3.6 18.3l14.2-1.9z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>';
  var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.8l5 5L19.5 7" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function wall() { return performance.now(); }
  function words(grade) { return grade > 3 ? TEXT.big : TEXT.kid; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }
  function weightOf(p) { return ((p && p.targetMs) || 0) + 350 * (((p && p.answer && p.answer.keys) || []).length); }
  // まだ直していないもの → 重いもの → まちがいの多いもの
  function order(items) {
    return (items || []).map(function (x) { return x && x.problem ? x : { problem: x, key: x && x.key, fixed: false, misses: 1, help: 0, weight: weightOf(x) }; })
      .filter(function (x) { return x.problem && x.problem.answer; })
      .sort(function (a, b) { return (a.fixed ? 1 : 0) - (b.fixed ? 1 : 0) || (b.weight || 0) - (a.weight || 0) || (b.misses || 0) - (a.misses || 0); });
  }

  // ------------------------------------------------------------------ 集める

  function collect() {
    var items = [];
    function find(key) { for (var i = 0; i < items.length; i++) if (items[i].key === key) return items[i]; return null; }
    var c = {
      items: items,
      add: function (p, o) {
        if (!p || !p.answer) return null;
        o = o || {};
        var it = find(p.key);
        if (!it) { it = { problem: p, key: p.key, misses: 0, help: 0, fixed: false, weight: weightOf(p) }; items.push(it); }
        it.misses += o.misses || 0;
        it.help = Math.max(it.help, o.help || 0);
        it.fixed = !!o.fixed;
        return it;
      },
      done: function (p, o) {
        o = o || {};
        var bad = (o.misses > 0 && !o.slip) || o.help >= 3;
        if (bad) return c.add(p, { misses: o.misses, help: o.help, fixed: false });
        var it = p && find(p.key);
        if (it) it.fixed = true;
        return it;
      },
      left: function () { return order(items).filter(function (x) { return !x.fixed; }); },
      count: function () { return items.length; },
    };
    return c;
  }

  // ------------------------------------------------------------------ 結果に並べる

  function list(items, o) {
    o = o || {};
    var T = words(o.grade), all = order(items), show = all.slice(0, o.max || 3);
    if (!show.length) return null;
    var root = el('div', 'kg-naoshi');
    root.setAttribute('data-n', String(show.length));
    var head = el('div', 'kg-naoshi-head');
    head.appendChild(el('b', '', T.list));
    root.appendChild(head);
    var ul = el('div', 'kg-naoshi-rows');
    show.forEach(function (x) {
      var r = el('div', 'kg-naoshi-row' + (x.fixed ? ' kg-fixed' : ''));
      var eq = el('span', 'kg-naoshi-eq');
      eq.appendChild(KG.ProblemView.equation(x.problem));
      r.appendChild(eq);
      var mark = el('span', 'kg-naoshi-mark');
      if (x.fixed) { mark.innerHTML = CHECK; mark.appendChild(el('small', '', T.did)); }
      r.appendChild(mark);
      ul.appendChild(r);
    });
    root.appendChild(ul);
    if (o.onStart && all.some(function (x) { return !x.fixed; })) {
      var b = el('button', 'kg-btn kg-btn-small kg-naoshi-go', T.start);
      b.type = 'button';
      b.setAttribute('data-kg-act', 'naoshi');
      KG.Platform.onTap(b, function () { o.onStart(); }, { sound: o.sound !== false });
      head.appendChild(b);
    }
    return root;
  }

  // ------------------------------------------------------------------ 1問ずつ解き直す

  var active = null;

  function open(o) {
    if (active) active.close();
    var T = words(o.grade), P = KG.Platform, sfx = o.sfx || {};
    var every = order(o.items), items = every.slice(0, o.max || 3);
    var rest = every.slice(items.length).filter(function (x) { return !x.fixed; }).length;      // max に入りきらず、今回は出さないもの
    var left = o.padSide === 'left';
    var phase = 'in';          // 'ask'（打てる）・'gap'（印を見る間）・'end'
    var cur = null, judge = null, shownAt = 0, firstKeyAt = null, pausedHere = false, timers = [], dead = false, endAt = 0;
    var res = { asked: 0, solved: 0, all: false, quit: false, rest: rest, items: [] };
    var queue = items.map(function (x, i) { return { it: x, i: i, again: false }; });
    items.forEach(function (x) { res.items.push({ problem: x.problem, key: x.key, solved: false, help: 0, misses: 0 }); });

    // ---- 画面
    var root = el('div', 'kg-nao');
    root.setAttribute('data-side', left ? 'left' : 'right');
    root.setAttribute('data-n', String(items.length));
    var stage = el('div', 'kg-nao-stage'), side = el('div', 'kg-nao-side');
    stage.appendChild(el('div', 'kg-nao-title', o.title || T.title));
    var cardsEl = el('div', 'kg-nao-cards'), cards = [];
    items.forEach(function (x) {
      var c = el('div', 'kg-nao-card'), eq = el('span', 'kg-nao-card-eq'), st = el('span', 'kg-nao-star');
      eq.appendChild(KG.ProblemView.equation(x.problem, { answer: false }));
      st.innerHTML = STAR;
      c.appendChild(eq); c.appendChild(st);
      cardsEl.appendChild(c);
      cards.push({ el: c, eq: eq, star: st });
    });
    stage.appendChild(cardsEl);
    var word = el('div', 'kg-nao-word');
    stage.appendChild(word);
    var quit = el('button', 'kg-btn kg-btn-small kg-btn-sub kg-nao-quit', T.quit);
    quit.type = 'button';
    quit.setAttribute('data-kg-act', 'naoshi-quit');
    stage.appendChild(quit);
    var panel = el('div', 'kg-nao-panel'), eqBox = el('div', 'kg-nao-eq'), padBox = el('div', 'kg-nao-pad');
    panel.appendChild(eqBox); side.appendChild(panel); side.appendChild(padBox);
    root.appendChild(stage); root.appendChild(side);
    o.host.appendChild(root);

    var pad = KG.Pad.mount(padBox, { layout: o.padLayout === 'calc' ? 'calc' : 'phone', symbols: o.symbols || KG.Pad.symbolsFor({ grade: o.grade }) });
    var view = KG.ProblemView.mount(eqBox);
    var help = KG.Help.create({ view: view, pad: pad, grade: o.grade, side: left ? 'left' : 'right', onChange: function (level, info) { play('hint', level, info); } });
    help.opts({ auto: false, soon: true });         // さっき まちがえた問題なので、ヒントのボタンは はじめから見せておく
    pad.onKey(onKey);
    var offs = [P.onTap(quit, function () { finish(true); }), P.onTap(root, skip, { sound: false }),
      P.onPause(function () { pausedHere = true; }), P.onResume(function () { firstKeyAt = null; })];
    var loop = P.loop(function (dt, now) { if (phase === 'ask') help.tick(now); });
    fitCards();
    window.addEventListener('resize', fitCards);
    P.tapGuard(300);
    anim(root, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });

    function play(name, a, b) { if (typeof sfx[name] === 'function') { try { sfx[name](a, b); } catch (e) { console.warn('KG.Naoshi sfx', e); } } }
    function later(ms, fn) { timers.push(setTimeout(function () { if (!dead) fn(); }, ms)); }
    function event(type, x) {
      var K = window.__KG;
      if (!K || !Array.isArray(K.events)) return;
      K.events.push(Object.assign({ t: wall(), type: type, naoshi: true }, x));
    }

    // 長い式の札は、字を小さくして1行に収める
    function fitCards() {
      cards.forEach(function (c) {
        var e = c.eq.firstChild;
        c.eq.style.fontSize = '';
        var w = c.eq.clientWidth, t = e ? e.offsetWidth : 0;
        if (t > w && w > 0) c.eq.style.fontSize = Math.floor(parseFloat(getComputedStyle(c.eq).fontSize) * w / t * 98) / 100 + 'px';
      });
    }

    function say(text, cls) {
      word.textContent = text;
      word.className = 'kg-nao-word' + (cls ? ' ' + cls : '');
      anim(word, [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'scale(1.14)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260, easing: 'ease-out' });
    }

    // ---- 出題
    function ask() {
      if (dead) return;
      if (!queue.length) { finish(false); return; }
      cur = queue.shift();
      // 復習や連鎖の印は外す（ここで解けても、あしたの復習は予定どおり来る）
      var p = Object.assign({}, cur.it.problem, { review: null, chain: null });
      cur.p = p;
      judge = KG.Judge.create(p, { keep: true, tail: TUNE.TAIL });
      cards.forEach(function (c, i) { c.el.classList.toggle('kg-now', i === cur.i); });
      word.textContent = cur.again ? T.again : '';
      word.className = 'kg-nao-word' + (cur.again ? ' kg-soft' : '');
      view.show(p);
      shownAt = wall(); firstKeyAt = null; pausedHere = false;
      var par = {};
      try { par = o.learn ? KG.Learn.par(o.learn, p) : {}; } catch (e) { /* 目安が無くても進められる */ }
      help.start(p, judge, par, shownAt);
      if (!cur.again) res.asked++;
      phase = 'ask';
      event('problem', { key: p.key, skill: p.skill });
    }

    function open1() { return phase === 'ask' && !P.paused && !!judge && !judge.done; }

    function onKey(key) {
      if (!open1()) return;
      var now = wall(), r = judge.press(key, now);
      if (r.status !== 'ignored' && firstKeyAt == null) firstKeyAt = now;
      help.press(r, key, now);
      switch (r.status) {
        case 'ok':
          pad.flash(key, 'ok');
          if (r.done) solved(now); else play('key', r.index);
          break;
        case 'miss':
          pad.flash(key, 'ng');
          play('miss', judge.misses);
          event('miss', { key: key, problemKey: cur.p.key, misses: judge.misses });
          break;
        case 'form': case 'order': case 'unreduced':
          play('soft', r.status);
          event(r.status, { key: cur.p.key });
          break;
        default: break;
      }
    }

    function solved(now) {
      var lv = help.level, good = lv < 3, rec = res.items[cur.i], card = cards[cur.i];
      phase = 'gap';
      if (o.learn) {
        try {
          KG.Learn.report(o.learn, cur.p, {
            ms: now - shownAt, firstKeyMs: (firstKeyAt || now) - shownAt, misses: judge.misses, wrong: judge.wrong, quickFix: judge.quickFix,
            revealed: lv >= 3, assisted: lv === 2, help: lv, noTime: true, naoshi: true, now: Date.now(),
          });
        } catch (e) { console.warn('KG.Naoshi report', e); }
      }
      rec.help = Math.max(rec.help, lv);
      rec.misses += judge.misses;
      event('correct', { key: cur.p.key, ms: Math.round(now - shownAt), rank: null, misses: judge.misses, help: lv, revealed: lv >= 3, solved: good });
      view.ok();
      if (good) {
        rec.solved = true;
        cur.it.fixed = true;
        res.solved++;
        play('ok', res.solved, items.length);
        gold(card, cur.p);
        say(lv > 0 ? T.hint : T.ok[(res.solved - 1) % T.ok.length], 'kg-gold');
        if (typeof o.onSolve === 'function') o.onSolve({ problem: cur.it.problem, solved: res.solved, of: items.length });
      } else {
        play('copy');
        if (!cur.again) queue.push({ it: cur.it, i: cur.i, again: true });
        say(cur.again ? T.none : T.seen, 'kg-soft');
      }
      card.el.classList.remove('kg-now');
      later(good ? TUNE.NEXT : TUNE.NEXT + 300, ask);
    }

    // 光の玉が、答えのわくから札へ飛んで、金の印になる
    function gold(card, p) {
      var a = view.answerRect(), b = card.star.getBoundingClientRect(), h = root.getBoundingClientRect();
      card.eq.textContent = '';
      card.eq.appendChild(KG.ProblemView.equation(p));
      fitCards();
      function stamp() {
        card.el.classList.add('kg-done');
        anim(card.star, [{ transform: 'scale(2.3) rotate(-30deg)', opacity: 0 }, { transform: 'scale(0.88) rotate(4deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1) rotate(0)', opacity: 1 }], { duration: 300, easing: 'ease-in' });
        anim(card.el, [{ transform: 'scale(1)' }, { transform: 'scale(1.045)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 300, delay: 120, easing: 'ease-out' });
        for (var i = 0; i < 9; i++) spark(b.left + b.width / 2 - h.left, b.top + b.height / 2 - h.top, i / 9 * 6.283);
      }
      if (!a || typeof root.animate !== 'function') { stamp(); return; }
      var orb = el('i', 'kg-nao-orb');
      orb.style.left = a.left + a.width / 2 - h.left + 'px';
      orb.style.top = a.top + a.height / 2 - h.top + 'px';
      root.appendChild(orb);
      var dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2;
      var an = anim(orb, [{ transform: 'translate(0,0) scale(1.4)' }, { transform: 'translate(' + dx * 0.5 + 'px,' + (dy * 0.5 - 60) + 'px) scale(1.1)', offset: 0.5 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(0.7)' }], { duration: 230, easing: 'ease-in' });
      var once = false;
      function land() { if (once || dead) return; once = true; if (orb.parentNode) orb.parentNode.removeChild(orb); stamp(); }
      if (an) an.onfinish = land;
      later(280, land);
    }

    function spark(x, y, a) {
      var s = el('i', 'kg-nao-spark');
      s.style.left = x + 'px'; s.style.top = y + 'px';
      root.appendChild(s);
      var d = 58 + (a * 37 % 26);
      var an = anim(s, [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + Math.cos(a) * d + 'px,' + Math.sin(a) * d + 'px) scale(0.2)', opacity: 0 }], { duration: 460, delay: 130, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'both' });
      var gone = function () { if (s.parentNode) s.parentNode.removeChild(s); };
      if (an) an.onfinish = gone; else gone();
    }

    // ---- 終わり
    function finish(quitted) {
      if (phase === 'end' || dead) return;
      phase = 'end';
      help.stop();
      pad.setEnabled(false);
      res.quit = !!quitted;
      res.all = res.solved === items.length && items.length > 0;
      event('naoshi', { asked: res.asked, solved: res.solved, all: res.all, quit: res.quit });
      if (quitted) { close(); return; }
      cards.forEach(function (c) { c.el.classList.remove('kg-now'); });
      root.classList.add('kg-end');
      say(res.all && !rest ? T.all : res.solved ? T.some(res.solved) : T.none, res.solved ? 'kg-gold kg-huge' : 'kg-soft');
      play('done', res);
      endAt = wall();
      if (res.all) cards.forEach(function (c, i) { anim(c.el, [{ transform: 'translateY(0)' }, { transform: 'translateY(-14px)', offset: 0.4 }, { transform: 'translateY(0)' }], { duration: 380, delay: i * 90, easing: 'ease-out' }); });
      later(TUNE.END, close);
    }
    // さいごの ひとことは、押せば とばせる
    function skip() { if (phase === 'end' && wall() - endAt > 450) close(); }

    function close() {
      if (dead) return;
      dead = true;
      timers.forEach(clearTimeout);
      loop.stop();
      offs.forEach(function (f) { f(); });
      window.removeEventListener('resize', fitCards);
      help.destroy();
      view.destroy();
      pad.destroy();
      if (root.parentNode) root.parentNode.removeChild(root);
      if (active === ctl) active = null;
      P.tapGuard(400);           // テンキーのあった所に出てくる結果のボタンを、続けて押してしまわない
      if (phase !== 'end') { res.quit = true; res.all = false; }
      if (typeof o.onDone === 'function') o.onDone(res);
    }

    var ctl = {
      el: root,
      stage: stage,
      result: res,
      close: close,
      state: function () {
        var p = phase === 'ask' && cur ? cur.p : null;
        return {
          scene: 'naoshi',
          problem: p ? { key: p.key, text: p.text, keys: p.answer.keys.slice(), tier: p.tier, review: false, skill: p.skill, revealed: help.level >= 3, shownAt: shownAt, timed: false, help: help.level } : null,
          typed: judge && p ? judge.count : 0,
          accepting: open1() && wall() >= judge.ignoreUntil,
        };
      },
    };
    active = ctl;
    if (!items.length) { phase = 'end'; close(); return ctl; }
    later(260, ask);
    return ctl;
  }

  KG.Naoshi = {
    collect: collect, list: list, open: open, TEXT: TEXT, TUNE: TUNE,
    state: function () { return active ? active.state() : null; },
  };
  if (typeof module !== 'undefined') module.exports = KG.Naoshi;
})();
