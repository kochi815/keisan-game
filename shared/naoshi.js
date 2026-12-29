/*
 * KG.Naoshi — なおし。回の終わりに、まちがえた問題を自分で直す時間（2本のゲームで同じ部品）。
 * 仕様は docs/spec-final.md 6 章と docs/spec-final2.md 2.7（食いちがうときは後のほう）。shared/pad.js・shared/help.js のあとに読む。見た目は shared/core.css の .kg-nao*。
 *
 * 1. 集める（回のはじめに作り、1問終わるたびに呼ぶ）
 *      var nao = KG.Naoshi.collect();
 *      nao.done(problem, { misses: judge.misses, help: help.level, slip: judge.quickFix });
 *    まちがえた問題（打ちすべりは のぞく）と、答えを見て写した問題が入る。あとで同じ式が もう一度出て、まちがえず・答えを見ずに
 *    解けたら fixed（直した）になる。自分で決めたいときは nao.add(problem, { fixed: true / false })。
 *      nao.items … 全部（{ problem, key, misses, help, fixed, weight, set, peek }）／ nao.left() … これから直すもの（重い順）／ nao.count()
 *      nao.rest() … 今回の1組に入らず、つぎの回に回るものの数
 *
 *    第9版：KG.Naoshi.collect({ skipFixed: true })（小2・友だち）… 自分で直した式（まちがえたあと、答えを見ずに解けた）は のせない。のせるのは、答えを見て写した式だけ。
 *      nao.items には控えてあるが（item.self）、count()・left()・list・open には出てこない。「あと5もん なおせば とれる」のように数が要るときは
 *      nao.left(5)／list(nao.items, { max: 5 })／open({ items: nao.left(5), max: 5 }) … 足りない分だけ、自分で直した式を足す（max を書いたときだけ）。
 *      items: nao.left() のまま max: 5 と書いても、足りない分は足す。
 *
 * 2. 結果に並べる（答えは かくす）
 *      host.appendChild(KG.Naoshi.list(nao.items, { grade: 2, onStart: function () { … open … } }));
 *    見出し「きょうの なおし／今日の直し」・式（答えの所は □）。行を押すと、その1つだけ答えが見える（もう一度押す・ほかの行を押すと かくれる）。直したものは 答えと印。
 *    max（省略すると 小2は3・小5は5）に入らない分があれば、下に「のこり4もんは、つぎの 回に 出てくるよ」。
 *    onStart を渡すと、まだのものがあるときだけ「なおす」ボタン（data-kg-act="naoshi"）が付く。集めたものが無ければ null を返す。
 *    hide: false で、はじめから答えを見せる（今までの見た目）。rest: false で、のこりの1行を出さない（ゲームが自分で書くとき）。
 *
 * 3. 1問ずつ解き直す
 *      var ctl = KG.Naoshi.open({ host: el, learn: profile.learn, items: nao.left(), grade: 2, padSide: 'right', padLayout: 'phone',
 *                                 symbols: KG.Pad.symbolsFor(profile), sfx: { key, ok, miss, hint, done, stamp }, onDone: function (r) { … } });
 *    host いっぱいにかぶさる（テンキーは、ゲームと同じ側）。答えはかくす。ヒントボタンは はじめから出ている。時間では何も出ない。
 *    まちがえた1回目のあとに考え方が出るのは、ゲームの中と同じ。答えを見て写したときは、印は付かず、さいごに もう1回だけ出す。
 *    出す順は重い順。ただし、ついさっき（TUNE.FRESH）答えを見た式（一覧で押して見た・直前に解いた）は後ろに回す（覚えている数字を写すだけにしない）。
 *
 *    1回の結果につき、なおしは1組だけ：はじめて open したときの max 問が「今回の1組」になる（item.set）。直し終わると、ほかの問題は もう出てこない
 *    （nao.left() は今回の1組の のこりだけを返し、list も今回の1組だけを並べる。とちゅうで「おわる」を押したときと、写しただけの式があるときは、その のこりを もう一度 開ける）。
 *    全部直したら「ぜんぶ なおした！／全部 直した！」の絵（小2は花まる、小5は大きな金の星）が出て、この部品の中で終わる。
 *    r = { asked, solved, all（今回の分を全部直せたか）, rest（つぎの回に回る数）, quit（とちゅうで「おわる」を押したか）,
 *          items: [{ problem, key, solved, help, misses, peek（一覧で答えを見てから直した） }] }
 *    直せたものは、渡した items の要素の fixed を true にする（結果にもどって list を作り直せば、印が付く）。
 *    KG.Learn.report は、1問解くたびに、この中で呼ぶ（naoshi: true。問題数・正答率・★・⚡・復習の箱には数えず、「直せた」の印だけが残る。
 *    あしたの朝は、直せていないものが先に来る）。ゲームは呼ばない。保存（KG.Store）はゲームがする。
 *    onSolve({ problem, i, n, last, how }) … 1問 自分で直すたび（さいごの1字と同じティック）。i ＝ 何問目か（1〜n）、n ＝ 今回の問題の数、last ＝ これで全部。写した問題では呼ばない。
 *      （前からの名前 solved・of も同じ値で入っている）
 *    onAsk({ problem, i, n, again }) … 1問 出すたび（i ＝ 何枚目の問題か 1〜n、again ＝ 答えを見た式の もう1回）
 *    grand: false … 全部直したときの大きな絵（花まる・金の星）と紙ふぶきを出さない（ことばだけ）
 *
 *    第9版：ゲームの場面の上で直す … open({ …, scene: true })。例：門の前で1問直すごとに、門にひびが入る（A の「直して とる！」）
 *      左は まるごとゲームのもの：札・見出し・ことばを出さない。地の色も塗らない（下の canvas が そのまま見える）。指も すり抜ける。出すのは「おわる」ボタンだけ（quit: false なら それも出さない。ctl.quit() で終われる）
 *      右は いつもの式とテンキー（地の色つき。下のゲームのテンキーは かくれる。色は --kg-nao-side-bg）
 *      「あとで もう1回」「今度は答えを見ないで」は、式の下の行に出る。全部直しても、部品は絵もことばも出さない（ゲームが見せる）
 *      待ち時間：nextMs … 解けてから つぎの式まで（scene では 420）／endMs … さいごの1問のあと onDone まで（scene では 900。門が割れる絵の長さに合わせる）
 *        KG.Naoshi.open({ host: app, scene: true, learn: L, items: nao.left(5), max: 5, grade: 2, endMs: 1600,
 *                         onSolve: function (x) { gate.crack(x.i / x.n); if (x.last) gate.burst(); }, sfx: {…}, onDone: function (r) { if (r.all) take(); } });
 *    ctl = { el, stage（左の場所。キャラクターなどを足してよい）, state(), quit()（「おわる」と同じ）, close() }
 *    KG.Naoshi.state() … 開いている間は { scene: 'naoshi', problem, typed, accepting }、閉じていれば null（__KG.state() にまぜる）
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});

  var TUNE = {
    NEXT: 820,             // 解けてから、つぎの問題まで（印がつくのを見る間）
    END: 1700,             // さいごの ひとことを見せる時間
    END_ALL: 2900,         // ぜんぶ直したとき（絵が描かれて、紙ふぶきが落ちるまで。1.2 秒から、押せば とばせる）
    FRESH: 30000,          // これより最近に答えを見た式は、後ろに回す
    NEXT_SCENE: 420,       // scene（ゲームの場面の上で直す）：つぎの問題まで。合戦のテンポに近く
    END_SCENE: 900,        // scene：さいごの1問のあと、onDone まで
    TAIL: 700,             // まちがえた答えの続きを受け流す時間（KG.Judge の tail）
  };

  var MAX = { kid: 3, big: 5 };   // 1回に出す数

  var TEXT = {
    kid: {
      list: 'きょうの なおし', start: 'なおす', did: 'なおした',
      title: 'なおしタイム', quit: 'おわる',
      ok: ['なおった！', 'できた！', 'やったね！'], hint: 'ヒントで とけた！', seen: 'あとで もう1回',
      again: 'こんどは こたえを 見ないで', all: 'ぜんぶ なおした！', some: function (n) { return n + 'つ なおした！'; }, none: 'また あとで やってみよう',
      look: '見る', rest: function (n) { return 'のこり' + n + 'もんは、つぎの 回に 出てくるよ'; },
    },
    big: {
      list: '今日の直し', start: '直す', did: '直した',
      title: '今日の直し', quit: '終わる',
      ok: ['直った！', 'できた！', 'その調子！'], hint: 'ヒントで解けた！', seen: 'あとでもう1回',
      again: '今度は答えを見ないで', all: '全部 直した！', some: function (n) { return n + '問 直した！'; }, none: 'また今度やってみよう',
      look: '見る', rest: function (n) { return '残り' + n + '問は、次の回に出てくるよ'; },
    },
  };

  var STAR = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3.5l6.2 12.9 14.2 1.9-10.4 9.8 2.6 14.1L24 35.3 11.4 42.2 14 28.1 3.6 18.3l14.2-1.9z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>';
  var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.8l5 5L19.5 7" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  var PAPER = ['#ffd84a', '#ff7aa8', '#6fe0ff', '#9dff8a', '#ffffff', '#ffb057'];

  // 放射の光・花まる・大きな星（200×200 の中に描く）。線の長さは pathLength でそろえる
  var RAYS = (function () {
    var s = '<defs><radialGradient id="kg-nao-ray" gradientUnits="userSpaceOnUse" cx="100" cy="100" r="104"><stop offset="0.25" stop-color="currentColor" stop-opacity="0.95"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient></defs>', i, a, w = 0.15;
    for (i = 0; i < 12; i++) { a = i / 12 * 6.2832; s += '<path d="M100 100L' + [a - w, a + w].map(function (t) { return (100 + 104 * Math.cos(t)).toFixed(1) + ' ' + (100 + 104 * Math.sin(t)).toFixed(1); }).join('L') + 'z" fill="url(#kg-nao-ray)"/>'; }
    return s;
  })();
  var HANAMARU = (function () {
    var spin = '', leaf = '', i, a, r, n = 60, p;
    for (i = 0; i <= n; i++) { a = -1.9 + i / n * 2.35 * 6.2832; r = 5 + 49 * Math.pow(i / n, 0.8); spin += (i ? 'L' : 'M') + (100 + r * Math.cos(a)).toFixed(1) + ' ' + (101 + r * Math.sin(a)).toFixed(1); }
    for (i = 0; i <= 8; i++) { a = -1.5708 + i / 8 * 6.2832; p = (100 + 68 * Math.cos(a)).toFixed(1) + ' ' + (101 + 68 * Math.sin(a)).toFixed(1); leaf += i ? 'A28 28 0 0 1 ' + p : 'M' + p; }
    function line(d, late, cls, w) { return '<path class="kg-nao-draw ' + cls + '" d="' + d + '"' + (late ? ' data-late="1"' : '') + ' pathLength="1000" stroke-dasharray="1000 1200" fill="none" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>'; }
    return '<svg class="kg-nao-hana" viewBox="0 0 200 200" aria-hidden="true">' + line(spin, false, 'kg-edge', 15) + line(leaf, true, 'kg-edge', 15) + line(spin, false, 'kg-ink', 8.5) + line(leaf, true, 'kg-ink', 8.5) + '</svg>';
  })();
  var BIGSTAR = '<svg class="kg-nao-big" viewBox="0 0 200 200" aria-hidden="true"><path class="kg-edge" d="M100 22l24.6 50 55.2 8-40 38.9 9.5 55L100 148l-49.3 25.9 9.5-55-40-38.9 55.2-8z" stroke-width="16" stroke-linejoin="round"/><path class="kg-ink" d="M100 22l24.6 50 55.2 8-40 38.9 9.5 55L100 148l-49.3 25.9 9.5-55-40-38.9 55.2-8z"/><path class="kg-lite" d="M100 34l20 41 6 5-26 32z"/><path class="kg-lite" d="M100 34L80 75l-46 7 66 30z" opacity=".55"/></svg>';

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
  function maxOf(o) { return o.max > 0 ? o.max : o.grade > 3 ? MAX.big : MAX.kid; }
  // さいごに その答えを見たはずの時刻（遊んでいて解いた・一覧で押して見た）
  function seenAt(x) { return Math.max(x.at || -Infinity, x.peek || -Infinity); }
  function weightOf(p) { return ((p && p.targetMs) || 0) + 350 * (((p && p.answer && p.answer.keys) || []).length); }
  // まだ直していないもの → 重いもの → まちがいの多いもの
  function order(items) {
    return (items || []).map(function (x) { return x && x.problem ? x : { problem: x, key: x && x.key, fixed: false, misses: 1, help: 0, weight: weightOf(x) }; })
      .filter(function (x) { return x.problem && x.problem.answer; })
      .sort(function (a, b) { return (a.fixed ? 1 : 0) - (b.fixed ? 1 : 0) || (b.weight || 0) - (a.weight || 0) || (b.misses || 0) - (a.misses || 0); });
  }

  function started(items) { return (items || []).some(function (x) { return x && x.set; }); }

  // 見せてよいもの（重い順）。skipFixed で集めたときは、自分で直した式・もう解けた式を のぞく。need 問に足りなければ、自分で直した式を足す
  function pick(items, need) {
    var all = order(items), show, more;
    if (!items || !items.skipFixed) return all;
    show = all.filter(function (x) { return x.set || (!x.self && !x.fixed); });
    if (started(all) || !(need > show.length)) return show;
    more = all.filter(function (x) { return x.self && !x.fixed; }).slice(0, need - show.length);
    return order(show.concat(more));
  }

  // ------------------------------------------------------------------ 集める

  function collect(opt) {
    var items = [], skip = !!(opt && opt.skipFixed);
    items.skipFixed = skip;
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
        it.self = skip && !(o.help >= 3);         // 自分で直した（まちがえたが、答えは見ていない）
        it.at = wall();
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
      // なおしを始めたあとは、今回の1組の のこりだけ（直し終わったのに、つぎの3つが出てこない）
      // need（skipFixed のときだけ）… この数に足りなければ、自分で直した式も足す
      left: function (need) { var on = started(items), a = pick(items, need).filter(function (x) { return !x.fixed && (!on || x.set); }); a.from = items; return a; },
      rest: function () { var on = started(items); return on ? items.filter(function (x) { return !x.fixed && !x.set && !x.self; }).length : 0; },
      count: function () { return pick(items).length; },
    };
    return c;
  }

  // ------------------------------------------------------------------ 結果に並べる

  function list(items, o) {
    o = o || {};
    var T = words(o.grade), all = pick(items, o.max), on = started(all), hide = o.hide !== false;
    var show = on ? all.filter(function (x) { return x.set; }) : all.slice(0, maxOf(o));
    if (!show.length) return null;
    var left = all.filter(function (x) { return !x.fixed && show.indexOf(x) < 0; }).length, clear = on && show.every(function (x) { return x.fixed; });
    var root = el('div', 'kg-naoshi' + (clear ? ' kg-naoshi-clear' : '') + (o.grade > 3 ? '' : ' kg-kid'));
    root.setAttribute('data-n', String(show.length));
    var head = el('div', 'kg-naoshi-head');
    head.appendChild(el('b', '', clear ? T.all : T.list));
    root.appendChild(head);
    var ul = el('div', 'kg-naoshi-rows'), rows = [], seen = null;
    show.forEach(function (x) {
      var r = el('div', 'kg-naoshi-row' + (x.fixed ? ' kg-fixed' : ''));
      var eq = el('span', 'kg-naoshi-eq');
      eq.appendChild(KG.ProblemView.equation(x.problem, { answer: x.fixed || !hide }));
      r.appendChild(eq);
      var mark = el('span', 'kg-naoshi-mark');
      if (x.fixed) { mark.innerHTML = CHECK; mark.appendChild(el('small', '', T.did)); }
      else if (hide) mark.appendChild(el('i', 'kg-naoshi-look', T.look));
      r.appendChild(mark);
      ul.appendChild(r);
      rows.push({ el: r, eq: eq, x: x });
    });
    // 行を押すと、その1つだけ答えが見える
    function peek(row) {
      if (row && row === seen) row = null;
      [seen, row].forEach(function (w, i) {
        if (!w) return;
        w.el.classList.toggle('kg-peek', i === 1);
        w.eq.textContent = '';
        w.eq.appendChild(KG.ProblemView.equation(w.x.problem, { answer: i === 1 }));
      });
      seen = row;
      if (row) { row.x.peek = wall(); anim(row.eq.querySelector('.kg-eq-ans'), [{ transform: 'scale(0.5)', opacity: 0 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 200, easing: 'ease-out' }); }
    }
    if (hide && rows.some(function (w) { return !w.x.fixed; })) {
      // 行は低いので、すき間や となりとの境目に当たった指も、いちばん近い行に
      KG.Platform.onTap(ul, function (e) {
        var y = e.clientY, best = null, d = Infinity;
        rows.forEach(function (w) { var b = w.el.getBoundingClientRect(), k = Math.abs(y - (b.top + b.bottom) / 2); if (k < d) { d = k; best = w; } });
        if (best && !best.x.fixed) peek(best);
      }, { sound: o.sound !== false });
    }
    root.appendChild(ul);
    if (left && o.rest !== false) root.appendChild(el('div', 'kg-naoshi-rest', T.rest(left)));
    if (o.onStart && show.some(function (x) { return !x.fixed; })) {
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
    var T = words(o.grade), P = KG.Platform, sfx = o.sfx || {}, scene = !!o.scene;
    var src = o.items && o.items.from && o.max > o.items.length && !started(o.items.from) ? o.items.from : o.items;       // nao.left() のまま max: 5 と書いても、足りない分を足す
    var every = pick(src, o.max), on = started(every), todo = every.filter(function (x) { return !x.fixed && (!on || x.set); });
    var items = on ? todo : (todo.length ? todo : every).slice(0, maxOf(o));
    // 今回の1組に入らず、つぎの回に回るもの（とちゅうで やめて開き直したときは、はじめに数えた数）
    var rest = on ? (items[0] || {}).rest | 0 : Math.max(0, todo.length - items.length);
    if (!on) items.forEach(function (x) { x.set = true; x.rest = rest; });
    var left = o.padSide === 'left';
    var phase = 'in';          // 'ask'（打てる）・'gap'（印を見る間）・'end'
    var cur = null, judge = null, shownAt = 0, firstKeyAt = null, pausedHere = false, timers = [], dead = false, endAt = 0;
    var res = { asked: 0, solved: 0, all: false, quit: false, rest: rest, items: [] };
    // ついさっき答えを見た式は、後ろへ（重い順のまま、2つに分ける）
    var born = wall(), fresh = function (q) { return born - seenAt(q.it) < TUNE.FRESH; };
    var queue = items.map(function (x, i) { return { it: x, i: i, again: false }; });
    queue = queue.filter(function (q) { return !fresh(q); }).concat(queue.filter(fresh).sort(function (a, b) { return seenAt(a.it) - seenAt(b.it); }));
    items.forEach(function (x) { res.items.push({ problem: x.problem, key: x.key, solved: false, help: 0, misses: 0, peek: !!x.peek }); });

    // ---- 画面
    var root = el('div', 'kg-nao' + (scene ? ' kg-nao-scene' : ''));
    root.setAttribute('data-side', left ? 'left' : 'right');
    root.setAttribute('data-n', String(items.length));
    var stage = el('div', 'kg-nao-stage'), side = el('div', 'kg-nao-side');
    if (!scene) stage.appendChild(el('div', 'kg-nao-title', o.title || T.title));
    var cardsEl = el('div', 'kg-nao-cards'), cards = [];
    if (!scene) items.forEach(function (x) {
      var c = el('div', 'kg-nao-card'), eq = el('span', 'kg-nao-card-eq'), st = el('span', 'kg-nao-star');
      eq.appendChild(KG.ProblemView.equation(x.problem, { answer: false }));
      st.innerHTML = STAR;
      c.appendChild(eq); c.appendChild(st);
      cardsEl.appendChild(c);
      cards.push({ el: c, eq: eq, star: st });
    });
    var word = el('div', 'kg-nao-word');
    if (!scene) { stage.appendChild(cardsEl); stage.appendChild(word); }
    var quit = el('button', 'kg-btn kg-btn-small kg-btn-sub kg-nao-quit', T.quit);
    quit.type = 'button';
    quit.setAttribute('data-kg-act', 'naoshi-quit');
    if (o.quit !== false) stage.appendChild(quit);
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
      if (typeof o.onAsk === 'function') o.onAsk({ problem: cur.it.problem, i: cur.i + 1, n: items.length, again: cur.again });
      word.textContent = cur.again ? T.again : '';
      word.className = 'kg-nao-word' + (cur.again ? ' kg-soft' : '');
      view.show(p);
      shownAt = wall(); firstKeyAt = null; pausedHere = false;
      var par = {};
      try { par = o.learn ? KG.Learn.par(o.learn, p) : {}; } catch (e) { /* 目安が無くても進められる */ }
      help.start(p, judge, par, shownAt, { note: scene && cur.again ? T.again : '' });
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
      var lv = help.level, how = KG.Help.howOf({ misses: judge.misses, help: lv, asked: help.asked, slip: judge.quickFix }), good = lv < 3, rec = res.items[cur.i], card = cards[cur.i];
      phase = 'gap';
      if (o.learn) {
        try {
          KG.Learn.report(o.learn, cur.p, {
            ms: now - shownAt, firstKeyMs: (firstKeyAt || now) - shownAt, misses: judge.misses, wrong: judge.wrong, quickFix: judge.quickFix,
            revealed: lv >= 3, assisted: lv === 2, help: lv, asked: help.asked, noTime: true, naoshi: true, now: Date.now(),
          });
        } catch (e) { console.warn('KG.Naoshi report', e); }
      }
      rec.help = Math.max(rec.help, lv);
      rec.misses += judge.misses;
      event('correct', { key: cur.p.key, ms: Math.round(now - shownAt), rank: null, misses: judge.misses, help: lv, asked: help.asked, how: how, revealed: lv >= 3, solved: good });
      view.ok();
      if (good) {
        rec.solved = true;
        cur.it.fixed = true;
        res.solved++;
        play('ok', res.solved, items.length);
        if (card) gold(card, cur.p);
        say(how === 'seen' ? T.hint : T.ok[(res.solved - 1) % T.ok.length], 'kg-gold');
        if (typeof o.onSolve === 'function') o.onSolve({ problem: cur.it.problem, i: res.solved, n: items.length, last: res.solved >= items.length, how: how, solved: res.solved, of: items.length });
      } else {
        play('copy');
        if (!cur.again) queue.push({ it: cur.it, i: cur.i, again: true });
        say(cur.again ? T.none : T.seen, 'kg-soft');
      }
      if (card) card.el.classList.remove('kg-now');
      if (scene && queue.length && (judge.misses > 0 || !good)) help.echo(cur.p, { kind: good ? 'fixed' : 'copied' });
      later((o.nextMs > 0 ? o.nextMs : scene ? TUNE.NEXT_SCENE : TUNE.NEXT) + (good ? 0 : 300), ask);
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
      res.all = items.length > 0 && items.every(function (x, i) { return res.items[i].solved; });
      event('naoshi', { asked: res.asked, solved: res.solved, all: res.all, quit: res.quit });
      if (quitted) { close(); return; }
      cards.forEach(function (c) { c.el.classList.remove('kg-now'); });
      root.classList.add('kg-end');
      say(res.all ? T.all : res.solved ? T.some(res.solved) : T.none, res.solved ? 'kg-gold kg-huge' : 'kg-soft');
      if (rest) word.appendChild(el('small', 'kg-nao-rest', T.rest(rest)));
      play('done', res);
      endAt = wall();
      var big = res.all && !scene && o.grand !== false;
      if (big) grand();
      later(o.endMs >= 0 ? o.endMs : scene ? TUNE.END_SCENE : big ? TUNE.END_ALL : TUNE.END, close);
    }

    // ぜんぶ直した：札の金の星が まん中へ集まって、1つの大きな絵になる（小2は花まる、小5は大きな金の星）。紙ふぶき
    function grand() {
      var h = root.getBoundingClientRect(), st = stage.getBoundingClientRect(), box = cardsEl.getBoundingClientRect(), u = h.height / 768;
      var size = Math.min(st.width * 0.8, h.height * 0.44), x = st.left + st.width / 2 - h.left, y = Math.max(box.top + box.height / 2 - h.top, size / 2 + 14 * u), can = typeof root.animate === 'function', once = false;
      root.classList.add('kg-all');
      var em = el('div', 'kg-nao-emblem');
      em.style.width = em.style.height = Math.round(size) + 'px';
      em.style.left = Math.round(x - size / 2) + 'px';
      em.style.top = Math.round(y - size / 2) + 'px';
      em.innerHTML = '<svg class="kg-nao-rays" viewBox="0 0 200 200" aria-hidden="true">' + RAYS + '</svg>' + (o.grade > 3 ? BIGSTAR : HANAMARU);
      function pop() {
        if (once || dead) return;
        once = true;
        root.appendChild(em);
        play('stamp', res);
        if (o.grade > 3) anim(em.lastChild, [{ transform: 'scale(2.2) rotate(-40deg)', opacity: 0 }, { transform: 'scale(0.9) rotate(5deg)', opacity: 1, offset: 0.55 }, { transform: 'scale(1.05) rotate(-2deg)', opacity: 1, offset: 0.78 }, { transform: 'scale(1) rotate(0)', opacity: 1 }], { duration: 420, easing: 'ease-in' });
        else Array.prototype.forEach.call(em.querySelectorAll('.kg-nao-draw'), function (p) {
          // 赤ペンで、うずまき → 花びら の順に描く（下の白いふちも、いっしょに）
          var L = 1040, late = p.getAttribute('data-late') ? 420 : 0;
          anim(p, [{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: late ? 460 : 440, delay: late, easing: 'cubic-bezier(0.4, 0.1, 0.5, 1)', fill: 'both' });
        });
        anim(em, [{ transform: 'scale(1)' }, { transform: 'scale(1.09)' }, { transform: 'scale(1)' }], { duration: 300, delay: o.grade > 3 ? 420 : 880, easing: 'ease-out' });
        for (var i = 0; i < 26; i++) paper(x, y, i, size);
      }
      if (!can) { pop(); return; }
      cards.forEach(function (c, i) {
        var b = c.star.getBoundingClientRect(), s = el('i', 'kg-nao-fly');
        s.innerHTML = STAR;
        s.style.left = b.left - h.left + 'px'; s.style.top = b.top - h.top + 'px';
        s.style.width = b.width + 'px'; s.style.height = b.height + 'px';
        root.appendChild(s);
        var dx = x - (b.left - h.left + b.width / 2), dy = y - (b.top - h.top + b.height / 2);
        var a = anim(s, [{ transform: 'translate(0,0) scale(1)' }, { transform: 'translate(' + dx * 0.2 + 'px,' + (dy * 0.2 - 40 * u) + 'px) scale(1.5)', offset: 0.35 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(0.6)' }], { duration: 360, delay: i * 60, easing: 'ease-in', fill: 'both' });
        if (a) a.onfinish = function () { if (s.parentNode) s.parentNode.removeChild(s); };
      });
      later(330 + cards.length * 60, pop);
    }

    function paper(x, y, i, size) {
      var s = el('i', 'kg-nao-paper'), a = i * 2.4, d = size * (0.42 + (i * 37 % 40) / 100), px = Math.cos(a) * d, py = Math.sin(a) * d * 0.8 - size * 0.18;
      s.style.left = x + 'px'; s.style.top = y + 'px';
      s.style.background = PAPER[i % PAPER.length];
      root.appendChild(s);
      var an = anim(s, [
        { transform: 'translate(0,0) rotate(0) scale(0.4)', opacity: 1 },
        { transform: 'translate(' + px + 'px,' + py + 'px) rotate(' + (i % 2 ? 220 : -200) + 'deg) scale(1)', opacity: 1, offset: 0.4, easing: 'ease-in' },
        { transform: 'translate(' + px * 1.15 + 'px,' + (py + size * 0.75) + 'px) rotate(' + (i % 2 ? 520 : -480) + 'deg) scale(0.9)', opacity: 0 },
      ], { duration: 1500 + i * 23 % 400, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)', fill: 'both' });
      var gone = function () { if (s.parentNode) s.parentNode.removeChild(s); };
      if (an) an.onfinish = gone; else gone();
    }
    // さいごの ひとことは、押せば とばせる
    function skip() { if (phase === 'end' && !scene && wall() - endAt > (res.all ? 1200 : 450)) close(); }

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
      quit: function () { finish(true); },
      close: close,
      state: function () {
        var p = phase === 'ask' && cur ? cur.p : null;
        return {
          scene: 'naoshi',
          problem: p ? { key: p.key, text: p.text, keys: p.answer.keys.slice(), tier: p.tier, review: false, skill: p.skill, revealed: help.level >= 3, shownAt: shownAt, timed: false, help: help.level, line: help.line, lines: help.lines, asked: help.asked } : null,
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
    collect: collect, list: list, open: open, TEXT: TEXT, TUNE: TUNE, MAX: MAX,
    state: function () { return active ? active.state() : null; },
  };
  if (typeof module !== 'undefined') module.exports = KG.Naoshi;
})();
