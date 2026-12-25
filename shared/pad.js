/*
 * KG.Pad / KG.Judge / KG.ProblemView — テンキー・判定・問題表示。
 * 仕様は docs/ARCHITECTURE.md（第2版）の 5 と 4.1・4.2。見た目は shared/core.css の .kg-pad / .kg-problem。
 *
 * 契約に書かれていない細部（ここで決めたこと）:
 *
 * Pad
 * - mount(container, { layout, symbols, keyboard })。container は大きさの決まった要素にする（その中いっぱいに広がる）。
 *   キー（当たり判定）の大きさはコンテナから JS が計算する：72px 以上、--kg-key-max 以下、縦横比は 横1.4:縦1 〜 横1:縦1.25。
 *   3×72 より狭いコンテナでははみ出す（キーを 72px より小さくはしない）。
 * - 当たり判定はすき間なく敷き詰める。見た目の溝（--kg-pad-gap）はキーの内側に描く。
 *   テンキーのまわり 14px までの空振りも、いちばん近いキーとして拾う。
 * - 下段：記号なしは「0」が横いっぱい。'.' は左下、'/' は右下。片方だけのときは「0」が残り2列ぶんに広がる。
 * - KG.Pad.symbolsFor(profile)：KG.Learn があれば、その学年に出るスキル（KG.Learn.skillsFor）が使う記号。
 *   無ければ 3年生までは []、4年生からは ['.', '/']。
 * - onKey(fn) は fn(key, event) を pointerdown の中で同期的に呼ぶ。解除関数を返す。複数登録できる。
 * - setEnabled(false) の間は押しても何も起きない（沈みもしない）。0.4 秒以上続くと全体が薄くなる。
 * - 追加: setLayout(layout) / setSymbols(list)（設定画面で学年や並びを変えたとき用。問題ごとには呼ばないこと）/ el / destroy()
 * - パソコンでの確認用にキーボードの 0〜9 . / でも打てる（opts.keyboard === false で無効）。
 *   文字入力欄にフォーカスがある間は拾わない。
 * - 音は鳴らさない（各ゲームが onKey の中で鳴らす）。
 *
 * Judge
 * - press(key, nowMs) の nowMs は省略すると performance.now()。戻り値には status のほか
 *   ok（status==='ok'）、count（受理済みの数）、typed（受理済みのキーの配列）も入る。
 * - 約分わすれ：分母が「約分前の分母」になりうる間は受理を続け、同じ値の分数を打ち終えたら 'unreduced'。
 *   約分前の分母として認めるのは、正解の分母の 2〜99 倍（999 まで）と、10・100・1000・10000（小数を分数に直したとき）。
 *   このため分数の答えでは、分母の打ちまちがいは「分の」を押した所でミスになることがある（1文字目では決まらない）。
 *   倍率に上限があるので、「分の」を押し忘れて分子を続けて打ったとき（3分の2 を 3 → 2）は、その場でミスになり、
 *   戻り値の expected が '/' になる（どんな数字も受理し続けて、分母の枠に 32 と出たまま止まることがない）。
 * - 'order'・'unreduced' のあとは無視時間なし（すぐ打ち直せる）。'miss' のあとだけ 350ms 無視する。
 * - 正解が確定したあとの press は 'ignored'。
 * - quickFix は正解確定時に決まる（ミスが1回だけで、そのミスから 700ms 以内に打ち直しを始めた）。
 * - 追加: typed（受理済みのキー。約分前の分数を打っている間は正解の並びと違う）/ done / keys /
 *         expected（次に打つべきキー。pad.hint にそのまま渡せる）/ unreduced・order（起きた回数）/
 *         ignoreUntil（ミス直後の無視が明ける時刻。__KG.state().accepting を
 *         「now >= judge.ignoreUntil」にしておくと、ボットがこの間に打って空振りしない）。
 *   reset() は入力だけを戻す（misses などは残す）。
 *
 * ProblemView
 * - 答えの形は answer.keys と answer.split から決める（'/' があれば分数、split があれば「□ あまり □」）。
 * - □ が無く、parts の最後が「=」でなければ「=」を補ってから答えの枠を置く。
 *   answer.unit は □ が無いときだけ答えの枠の後ろに出す（□ があるときは parts に書かれたとおりに描く）。
 * - 答えの枠は、答えの文字数ぶんの幅を最初から取る（最低2文字ぶん）。打っても式が動かない。
 * - setTyped(n)：同じ problem から作った judge があれば、実際に打ったキー（約分前の分数など）を表示する。
 *   自分で渡すなら setTyped(judge.typed)（配列）。
 * - reveal() は、約分前の分数を打っている途中なら、その入力を消してから正しい答えを薄く見せる
 *   （同じ problem から作った judge の入力も reset() する。打ちかけが残ると薄い答えが隠れたままになるため）。
 * - 小さい文字（単位などの漢字・「あまり」・note の札）は、式を縮めても 15px より小さくしない（core.css）。
 * - note は式の右に札として、hint は reveal() のときに式の下に出す。reveal() しても式は動かない
 *   （下の余白に hint が入りきらない低いコンテナでは、最初から式を少し上に寄せておく）。
 *   長い hint は、式ではなく hint だけを縮めて幅に収める。
 *   hint の大きさは式の 0.36 倍。ただし長い式を縮めたときも、元の式の大きさの 0.2 倍（式の 0.7 倍まで）より小さくしない。
 * - 長い式は、コンテナの幅（高さが決まっていれば高さも）に収まるまで全体を縮める。コンテナが変われば合わせ直す。
 *   1行では数字が 32px より小さくなる式（幅のせまい式パネルに出した 3.14×19+3.14×11 など）は、かっこの外の ＋ − ＝ の前で
 *   2行に折る（.kg-problem-row.kg-two の中に .kg-p-line が2つ）。折っても 1.3 倍以上大きくならないなら折らない。
 *   折るのは高さの決まったコンテナだけ。1行のときの DOM（トークンが行の直下に並ぶ）は変えない。
 * - マイナス（U+2212）は同梱フォントに無いので CSS で棒を描く。'-' や '*' が来ても「−」「×」として描く。
 * - 追加: show(problem, { animate:false }) / ok()（枠が光る）/ answerRect()（答えの枠の画面上の位置）/
 *         el / problem / typed / destroy()
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});

  function now() { return (typeof performance !== 'undefined' ? performance : Date).now(); }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // 飾りのアニメーション。Web Animations が使えなければ何もしない（動作には影響しない）
  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }

  function plainRect(r) {
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, x: r.left, y: r.top };
  }

  function prevent(e) { if (e.cancelable) e.preventDefault(); }
  function isDigit(k) { return k.length === 1 && k >= '0' && k <= '9'; }

  // 分数の答えなら { slash, den, num }、そうでなければ null
  function fractionOf(keys) {
    var slash = keys.indexOf('/');
    if (slash <= 0 || slash >= keys.length - 1 || keys.lastIndexOf('/') !== slash) return null;
    var d = keys.slice(0, slash);
    var n = keys.slice(slash + 1);
    if (!d.every(isDigit) || !n.every(isDigit)) return null;
    return { slash: slash, den: parseInt(d.join(''), 10), num: parseInt(n.join(''), 10) };
  }

  function isPrefix(a, b) {
    if (a.length > b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  // ================================================================== Judge

  var IGNORE_MS = 350;         // ミス直後、この間の入力は無視する
  var QUICK_MS = 700;          // ミスからこの時間内に打ち直しを始めて正解したら「指すべり」
  var MAX_DEN = 999;           // 約分前の分母として認める上限（下の 10 の累乗は別）
  var MAX_MULT = 99;           // 同じく倍率の上限
  var POW10 = [10, 100, 1000, 10000];
  var judgeOf = typeof WeakMap === 'function' ? new WeakMap() : null;   // problem → いちばん新しい judge

  var Judge = {
    IGNORE_MS: IGNORE_MS,
    QUICK_MS: QUICK_MS,

    create: function (problem) {
      var ans = (problem && problem.answer) || {};
      var keys = (ans.keys || []).map(String);
      var frac = fractionOf(keys);
      // 「一の位から打った」を見るのは、2けた以上の整数の答えだけ
      var plainInt = keys.length >= 2 && keys.every(isDigit) && ans.split == null;
      var typed = [];
      var loose = false;       // 約分前の分数を打っている途中か
      var orderUsed = false;
      var missAt = -Infinity;
      var restartAt = null;    // ミスのあと、打ち直しを始めた時刻

      // 約分前の分母として認める数（ヘッダ参照）。分数の答えのときだけ、最初に使うときに作る
      var looseDens = null;
      function looseDenoms() {
        if (looseDens) return looseDens;
        looseDens = [];
        for (var k = 2; k <= MAX_MULT && k * frac.den <= MAX_DEN; k++) looseDens.push(k * frac.den);
        POW10.forEach(function (v) {
          if (v > frac.den && v % frac.den === 0 && looseDens.indexOf(v) < 0) looseDens.push(v);
        });
        return looseDens;
      }

      // 打った並びが「約分前の同じ値の分数」になりうるか。0 = ならない、1 = 途中、2 = 打ち終えた
      function looseState(seq) {
        var s = seq.join('');
        var i = s.indexOf('/');
        var dens = looseDenoms();
        if (i < 0) {
          if (!/^[1-9]\d*$/.test(s)) return 0;
          for (var k = 0; k < dens.length; k++) {
            if (String(dens[k]).indexOf(s) === 0) return 1;
          }
          return 0;
        }
        var d = s.slice(0, i);
        var n = s.slice(i + 1);
        if (!/^[1-9]\d*$/.test(d) || !/^\d*$/.test(n)) return 0;
        var dv = parseInt(d, 10);
        if (dens.indexOf(dv) < 0) return 0;
        var want = String(frac.num * (dv / frac.den));
        if (want.indexOf(n) !== 0) return 0;
        return n === want ? 2 : 1;
      }

      function clearInput() {
        typed = [];
        loose = false;
        j.typed = typed;
        j.count = 0;
      }

      function result(status, extra) {
        var r = extra || {};
        r.status = status;
        r.ok = status === 'ok';
        if (r.done === undefined) r.done = false;
        r.count = typed.length;
        r.typed = typed;
        return r;
      }

      function accept(key, t) {
        if (typed.length === 0 && j.misses > 0 && restartAt == null) restartAt = t;
        typed.push(key);
        j.count = typed.length;
      }

      var j = {
        keys: keys,
        count: 0,
        typed: typed,
        misses: 0,
        wrong: [],             // [{ at, key }] ミスになったキーと、その位置
        quickFix: false,
        unreduced: 0,
        order: 0,
        done: false,
        ignoreUntil: 0,

        press: function (key, nowMs) {
          key = String(key);
          var t = typeof nowMs === 'number' ? nowMs : now();
          if (j.done || t - missAt < IGNORE_MS) return result('ignored');
          var at = typed.length;

          if (!loose && key === keys[at]) {
            accept(key, t);
            if (typed.length < keys.length) return result('ok', { index: at });
            j.done = true;
            j.quickFix = j.misses === 1 && restartAt != null && restartAt - missAt <= QUICK_MS;
            return result('ok', { done: true, index: at });
          }

          if (frac) {
            var st = looseState(typed.concat(key));
            if (st === 1) {
              loose = true;
              accept(key, t);
              return result('ok', { index: at, loose: true });
            }
            if (st === 2) {
              // 値は合っている。ミスにせず、約分して打ち直してもらう
              j.unreduced++;
              var entered = typed.concat(key);
              clearInput();
              return result('unreduced', { entered: entered });
            }
          }

          if (plainInt && at === 0 && !orderUsed && key === keys[keys.length - 1] && key !== keys[0]) {
            // 筆算のくせで一の位から打った。1問に1回だけ見のがす
            orderUsed = true;
            j.order++;
            return result('order');
          }

          var expected = loose ? null : keys[at];
          j.misses++;
          j.wrong.push({ at: at, key: key });
          missAt = t;
          j.ignoreUntil = t + IGNORE_MS;
          restartAt = null;
          clearInput();
          return result('miss', { expected: expected, got: key, index: at });
        },

        reset: function () {
          clearInput();
          j.done = false;
        },
      };

      Object.defineProperty(j, 'expected', {
        enumerable: true,
        get: function () {
          if (j.done) return null;
          return isPrefix(typed, keys) ? keys[typed.length] : null;
        },
      });

      if (judgeOf && problem && typeof problem === 'object') judgeOf.set(problem, j);
      return j;
    },
  };

  // ================================================================== Pad

  var DIGITS = {
    phone: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    calc: ['7', '8', '9', '4', '5', '6', '1', '2', '3'],
  };
  var SYMBOLS = ['.', '/'];    // '.' は左下、'/' は右下
  var SYM_LABEL = { '.': '．', '/': '分の' };
  var SYM_ARIA = { '.': '小数点', '/': '分の' };
  var MIN_KEY = 72;
  var MIN_PRESS = 80;          // 一瞬のタップでも押した見た目が見える最短時間（ms）
  var EDGE_REACH = 14;         // テンキーの外側、ここまでの空振りは近いキーとして拾う（px）

  function cleanSymbols(list) {
    return SYMBOLS.filter(function (k) { return !!list && list.indexOf(k) >= 0; });
  }

  function symbolsFor(profile) {
    var grade = profile && typeof profile.grade === 'number' ? profile.grade : 2;
    var L = KG.Learn;
    if (L && typeof L.skillsFor === 'function') {
      try {
        var set = [];
        L.skillsFor(grade).forEach(function (s) {
          (s && Array.isArray(s.symbols) ? s.symbols : []).forEach(function (k) { if (set.indexOf(k) < 0) set.push(k); });
        });
        return cleanSymbols(set);
      } catch (e) { /* 下の既定値を使う */ }
    }
    return grade >= 4 ? ['.', '/'] : [];
  }

  function mountPad(container, opts) {
    opts = opts || {};
    var layout = DIGITS[opts.layout] ? opts.layout : 'phone';
    var enabled = true;
    var listeners = [];
    var keyEls = Object.create(null);   // key -> button（いま出ているキーだけ）
    var symEls = {};                    // '.' と '/' のボタン（出ていないときも持っておく）
    var pressed = new Map();            // pointerId -> button
    var hinted = null;
    var fxToken = 0;
    var ro = null;

    var root = el('div', 'kg-pad');

    function makeKey(cls) {
      var b = el('button', 'kg-key' + (cls ? ' ' + cls : ''));
      b.type = 'button';
      b.tabIndex = -1;
      var face = el('span', 'kg-key-face');
      var label = el('span', 'kg-key-label');
      var fx = el('span', 'kg-key-fx');
      face.appendChild(label);
      face.appendChild(fx);
      b.appendChild(face);
      b._label = label;
      b._fx = fx;
      b._n = 0;                          // 押している指の数
      b._at = 0;
      return b;
    }

    for (var d = 0; d <= 9; d++) {
      var digit = String(d);
      var b = makeKey(d === 0 ? 'kg-key-zero' : '');
      b.setAttribute('data-kg-key', digit);
      b._label.textContent = digit;
      keyEls[digit] = b;
    }
    SYMBOLS.forEach(function (k) {
      var s = makeKey('kg-key-sym kg-key-off');
      if (k === '.') s._label.appendChild(el('span', 'kg-key-dot'));
      else s._label.textContent = SYM_LABEL[k];
      s.setAttribute('aria-label', SYM_ARIA[k]);
      symEls[k] = s;
    });

    function arrange() {
      DIGITS[layout].forEach(function (k) { root.appendChild(keyEls[k]); });
      root.appendChild(symEls['.']);
      root.appendChild(keyEls['0']);
      root.appendChild(symEls['/']);
      root.setAttribute('data-kg-layout', layout);
    }

    function setLayout(name) {
      if (!DIGITS[name] || name === layout) return;
      layout = name;
      arrange();
    }

    function setSymbols(list) {
      var want = cleanSymbols(list);
      SYMBOLS.forEach(function (k) {
        var s = symEls[k];
        var on = want.indexOf(k) >= 0;
        if (on === !!keyEls[k]) return;
        if (on) {
          s.setAttribute('data-kg-key', k);
          s.classList.remove('kg-key-off');
          keyEls[k] = s;
        } else {
          if (s === hinted) hint(null);
          s.removeAttribute('data-kg-key');
          s.classList.add('kg-key-off');
          delete keyEls[k];
        }
      });
      // 「0」は記号キーの無い側へ広がる（CSS が data-kg-sym を見て列を決める）
      root.setAttribute('data-kg-sym', keyEls['.'] ? (keyEls['/'] ? 'both' : 'left') : (keyEls['/'] ? 'right' : 'none'));
    }

    // コンテナの大きさからキーの大きさを決める。数字の大きさなどは CSS が --kg-key-s から計算する
    function fit() {
      var w = root.clientWidth;
      var h = root.clientHeight;
      if (!(w > 0 && h > 0)) return;      // 非表示の間は触らない
      var max = parseFloat(getComputedStyle(root).getPropertyValue('--kg-key-max')) || 140;
      var kw = Math.max(MIN_KEY, Math.min(max, Math.floor(w / 3)));
      var kh = Math.max(MIN_KEY, Math.min(max, Math.floor(h / 4)));
      kw = Math.min(kw, Math.round(kh * 1.4));
      kh = Math.min(kh, Math.round(kw * 1.25));
      root.style.setProperty('--kg-key-w', kw + 'px');
      root.style.setProperty('--kg-key-h', kh + 'px');
      root.style.setProperty('--kg-key-s', Math.min(kw, kh) + 'px');
    }

    // ---- 押した見た目

    function press(btn, id) {
      if (pressed.has(id)) release(id);   // 離した知らせが来なかった指の後始末
      pressed.set(id, btn);
      btn._n++;
      btn._at = now();
      btn.classList.add('kg-pressed');
    }

    function unpress(btn) {
      if (btn._n > 0 && --btn._n > 0) return;   // 別の指がまだ押している
      var left = MIN_PRESS - (now() - btn._at);
      if (left > 0) setTimeout(function () { if (btn._n <= 0) btn.classList.remove('kg-pressed'); }, left);
      else btn.classList.remove('kg-pressed');
    }

    function release(id) {
      var btn = pressed.get(id);
      if (!btn) return;
      pressed.delete(id);
      unpress(btn);
    }

    function releaseAll() {
      Array.from(pressed.keys()).forEach(release);
    }

    function emit(k, e) {
      var ls = listeners.length === 1 ? listeners : listeners.slice();
      for (var i = 0; i < ls.length; i++) ls[i](k, e);
    }

    // テンキーのすぐ外側を押したとき用：いちばん近いキー（遠ければ null）
    function nearestKey(x, y) {
      var best = null;
      var bestD = Infinity;
      for (var k in keyEls) {
        var r = keyEls[k].getBoundingClientRect();
        var dx = Math.max(r.left - x, 0, x - r.right);
        var dy = Math.max(r.top - y, 0, y - r.bottom);
        var dist = Math.max(dx, dy);
        if (dist < bestD) { bestD = dist; best = keyEls[k]; }
      }
      return bestD <= EDGE_REACH ? best : null;
    }

    // ---- 入力。イベント委譲で受け、指ごとに独立に処理する（setPointerCapture は使わない）

    function onDown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var t = e.target;
      var btn = t && t.closest ? t.closest('.kg-key') : null;
      if (!btn && t === root) btn = nearestKey(e.clientX, e.clientY);
      if (!btn || !btn.hasAttribute('data-kg-key')) return;
      if (e.pointerType === 'mouse') e.preventDefault();      // フォーカスの枠や文字選択を出さない
      e.__kgTap = root;            // テンキーを KG.Platform.onTap の付いた要素の中に置いても、外側は反応させない
      if (!enabled) return;
      press(btn, e.pointerId);
      emit(btn.getAttribute('data-kg-key'), e);
    }

    function onUp(e) { release(e.pointerId); }

    function onKeyDown(e) {
      if (!enabled || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      // 文字入力欄で打った数字を横取りしない（おうちの人メニューなど）
      if (e.target && e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
      var btn = keyEls[e.key];
      if (!btn || !root.getClientRects().length) return;      // 出ていないキー・表示されていないテンキー
      e.preventDefault();
      btn._n++;
      btn._at = now();
      btn.classList.add('kg-pressed');
      setTimeout(function () { unpress(btn); }, MIN_PRESS);
      emit(e.key, e);
    }

    root.addEventListener('pointerdown', onDown);
    // タッチの既定動作（click の合成・ダブルタップ判定・長押しメニュー）をテンキーの上では全部止める。
    // pointer イベントは touchstart を止めても届く
    root.addEventListener('touchstart', prevent, { passive: false });
    root.addEventListener('contextmenu', prevent);
    // 指を離す・キャンセルされるのはテンキーの外かもしれないので window で受ける
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    window.addEventListener('blur', releaseAll);
    if (opts.keyboard !== false) window.addEventListener('keydown', onKeyDown);

    // ---- 公開する操作

    function flash(k, kind) {
      var btn = keyEls[String(k)];
      if (!btn) return;
      var token = ++fxToken;
      btn._fx.style.background = kind === 'ng' ? 'var(--kg-ng)' : 'var(--kg-ok)';
      var a = anim(btn._fx, [{ opacity: 0.9 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' });
      if (a) a.onfinish = function () { if (token === fxToken) btn._fx.style.background = ''; };
      if (kind === 'ng') {
        // 面の transform は押下の沈み込みに使っているので、震えるのは文字だけ
        anim(btn._label, [
          { transform: 'translateX(0)' }, { transform: 'translateX(-12%)' }, { transform: 'translateX(10%)' },
          { transform: 'translateX(-6%)' }, { transform: 'translateX(0)' },
        ], { duration: 240, easing: 'ease-out' });
      }
    }

    function hint(k) {
      if (hinted) hinted.classList.remove('kg-hint');
      hinted = k == null ? null : keyEls[String(k)] || null;
      if (hinted) hinted.classList.add('kg-hint');
    }

    function rectOf(k) {
      var btn = keyEls[String(k)];
      return btn ? plainRect(btn.getBoundingClientRect()) : null;
    }

    arrange();
    setSymbols(opts.symbols || []);
    container.appendChild(root);
    fit();
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(fit);
      ro.observe(root);
    }
    window.addEventListener('resize', fit);

    return {
      el: root,
      onKey: function (fn) {
        listeners.push(fn);
        return function () {
          var i = listeners.indexOf(fn);
          if (i >= 0) listeners.splice(i, 1);
        };
      },
      setEnabled: function (v) {
        enabled = !!v;
        root.classList.toggle('kg-disabled', !enabled);
      },
      setLayout: setLayout,
      setSymbols: setSymbols,
      flash: flash,
      hint: hint,
      rectOf: rectOf,
      destroy: function () {
        root.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true);
        window.removeEventListener('blur', releaseAll);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('resize', fit);
        if (ro) ro.disconnect();
        if (root.parentNode) root.parentNode.removeChild(root);
        listeners.length = 0;
      },
    };
  }

  // ================================================================== ProblemView

  var TWO_LINE_BELOW = 32;     // 1行だと数字がこの大きさ（px）より小さくなる式は、2行に折ることを考える
  var TWO_LINE_GAIN = 1.3;     // 折ると、これ以上大きくなるときだけ折る
  var OP_MAP = { '-': '−', '－': '−', '‐': '−', '*': '×', 'x': '×', '＋': '+', '＝': '=' };

  function minusNode(cls) {
    var m = el('span', (cls ? cls + ' ' : '') + 'kg-p-minus');
    m.setAttribute('role', 'img');
    m.setAttribute('aria-label', 'ひく');
    return m;
  }

  function opNode(v) {
    v = OP_MAP[v] || v;
    return v === '−' ? minusNode('kg-p-op') : el('span', 'kg-p-op', v);
  }

  function fracNode(n, d, w) {
    var wrap = el('span', 'kg-p-f');
    if (w != null && w !== '') wrap.appendChild(el('span', 'kg-p-fw', String(w)));
    var f = el('span', 'kg-frac');
    f.appendChild(el('span', 'kg-frac-n', String(n)));
    f.appendChild(el('span', 'kg-frac-bar'));
    f.appendChild(el('span', 'kg-frac-d', String(d)));
    wrap.appendChild(f);
    return wrap;
  }

  // 「の」「分」などの文字は小さく、% などの半角記号は少しだけ小さく
  function textNode(v, extra) {
    return el('span', (/^[\x20-\x7e]+$/.test(v) ? 'kg-p-xs' : 'kg-p-xt') + (extra ? ' ' + extra : ''), v);
  }

  // 文章の中のマイナス（U+2212）だけ、描いた棒に置きかえる
  function fillText(node, text) {
    String(text).split('−').forEach(function (part, i) {
      if (i > 0) node.appendChild(minusNode(''));
      if (part) node.appendChild(document.createTextNode(part));
    });
    return node;
  }

  function mountView(container) {
    var root = el('div', 'kg-problem');
    var row = el('div', 'kg-problem-row');
    root.appendChild(row);
    container.appendChild(root);

    var problem = null;
    var keys = [];
    var frac = null;             // 分数の答えのときだけ { slash, den, num }
    var cells = [];              // 正解のキー1つにつき1要素（数字の文字、分数の横棒）
    var boxes = [];
    var freeCells = [];          // 約分前の分数を打っている間だけ出す文字
    var ansEl = null;
    var numBox = null;
    var denBox = null;
    var barEl = null;
    var hintEl = null;
    var typed = 0;
    var scale = 1;
    var lineEls = null;          // 2行に折っているときだけ [1行目, 2行目]
    var heightFixed = false;     // コンテナの高さが中身と無関係に決まっているか
    var missTimer = 0;
    var okTimer = 0;
    var ro = null;

    function box(from, to) {
      var b = el('span', 'kg-ans-box');
      for (var i = from; i < to; i++) {
        var c = el('span', 'kg-ans-ch' + (keys[i] === '.' ? ' kg-ans-dot' : ''), keys[i]);
        c._box = b;
        cells[i] = c;
        b.appendChild(c);
      }
      boxes.push(b);
      return b;
    }

    function answerNode() {
      var a;
      var split = problem.answer ? problem.answer.split : null;
      if (frac) {
        // 分数：keys は「分母 / 分子」の順。見た目は上が分子、下が分母
        a = el('span', 'kg-ans kg-ans-frac');
        var f = el('span', 'kg-frac');
        barEl = el('span', 'kg-frac-bar kg-ans-sep');
        cells[frac.slash] = barEl;
        numBox = box(frac.slash + 1, keys.length);
        denBox = box(0, frac.slash);
        f.appendChild(numBox);
        f.appendChild(barEl);
        f.appendChild(denBox);
        a.appendChild(f);
      } else if (typeof split === 'number' && split > 0 && split < keys.length) {
        // □ あまり □：先頭から split 個が商。打ち終えるとカーソルが自動であまりの枠へ移る
        a = el('span', 'kg-ans kg-ans-rem');
        a.appendChild(box(0, split));
        a.appendChild(el('span', 'kg-ans-word', 'あまり'));
        a.appendChild(box(split, keys.length));
      } else {
        a = el('span', 'kg-ans kg-ans-line');
        a.appendChild(box(0, keys.length));
      }
      return a;
    }

    function clearFree() {
      for (var i = 0; i < freeCells.length; i++) {
        if (freeCells[i].parentNode) freeCells[i].parentNode.removeChild(freeCells[i]);
      }
      freeCells = [];
    }

    function freeCell(parent, text, cls) {
      var c = el('span', 'kg-ans-ch kg-free-ch' + (cls ? ' ' + cls : ''), text);
      parent.appendChild(c);
      freeCells.push(c);
      return c;
    }

    // list = 実際に打ったキーの並び（正解の並びの先頭と同じなら null でよい）。最後に打った文字の要素を返す
    function mark(list) {
      var free = !!(frac && list && !isPrefix(list, keys));
      clearFree();
      if (ansEl) ansEl.classList.toggle('kg-free', free);
      var active = null;
      var last = null;
      var i;
      if (free) {
        // 約分前の分数を打っている途中：正解の文字は隠し、打ったとおりに見せる
        var s = list.indexOf('/');
        var den = s < 0 ? list : list.slice(0, s);
        for (i = 0; i < den.length; i++) last = freeCell(denBox, den[i], 'kg-on');
        barEl.classList.toggle('kg-on', s >= 0);
        barEl.classList.remove('kg-next');
        // カーソルのマスには見えない「0」を入れて、数字と同じ大きさにする
        if (s < 0) {
          freeCell(denBox, '0', 'kg-next');
          active = denBox;
        } else {
          last = barEl;
          var num = list.slice(s + 1);
          for (i = 0; i < num.length; i++) last = freeCell(numBox, num[i], 'kg-on');
          // 同じ値の分数を打ち終えた所（'unreduced' で見せる形）ではカーソルを出さない
          var whole = num.length > 0 && parseInt(num.join(''), 10) * frac.den === frac.num * parseInt(den.join(''), 10);
          if (!whole) {
            freeCell(numBox, '0', 'kg-next');
            active = numBox;
          }
        }
      } else {
        for (i = 0; i < cells.length; i++) {
          cells[i].classList.toggle('kg-on', i < typed);
          cells[i].classList.toggle('kg-next', i === typed);
        }
        active = cells[typed] ? cells[typed]._box || null : null;
        last = typed > 0 ? cells[typed - 1] : null;
      }
      for (i = 0; i < boxes.length; i++) boxes[i].classList.toggle('kg-active', boxes[i] === active);
      if (ansEl) ansEl.classList.toggle('kg-full', !free && cells.length > 0 && typed >= cells.length);
      return last;
    }

    // 2行に折る（before = 2行目の先頭にする要素）／1行に戻す（before = null）
    function setLines(before) {
      if (lineEls) {
        lineEls.forEach(function (ln) {
          while (ln.firstChild) row.insertBefore(ln.firstChild, ln);
          row.removeChild(ln);
        });
        lineEls = null;
        row.classList.remove('kg-two');
      }
      if (!before) return;
      var a = el('span', 'kg-p-line');
      var b = el('span', 'kg-p-line');
      var kids = Array.prototype.slice.call(row.children).filter(function (k) { return k !== hintEl; });
      var at = kids.indexOf(before);
      kids.forEach(function (k, n) { (n < at ? a : b).appendChild(k); });
      row.insertBefore(b, row.firstChild);     // hint は行の直下に残す（式全体の下に出る）
      row.insertBefore(a, b);
      lineEls = [a, b];
      row.classList.add('kg-two');
    }

    // 折る場所：かっこの外の ＋ − ＝ のうち、長いほうの行がいちばん短くなる所。1行のときに測る
    function bestBreak() {
      var kids = row.children;
      var total = row.offsetWidth;
      var depth = 0;
      var best = null;
      var bestW = Infinity;
      for (var i = 0; i < kids.length; i++) {
        var k = kids[i];
        if (k === hintEl) continue;
        if (k.classList.contains('kg-p-p')) {
          if (/[(（]/.test(k.textContent)) depth++;
          else if (/[)）]/.test(k.textContent)) depth--;
          continue;
        }
        // × や ÷ の前では折らない（ひとまとまりの項を2行に割ると読みにくい）
        if (i === 0 || depth > 0 || !k.classList.contains('kg-p-op') || /[×÷]/.test(k.textContent)) continue;
        var w = Math.max(k.offsetLeft, total - k.offsetLeft);
        if (w < bestW) { bestW = w; best = k; }
      }
      return best;
    }

    // 式がコンテナに収まるよう、行の font-size を下げて全体を縮める。
    function fit() {
      if (!problem) return;
      if (heightFixed === null) {
        if (!(root.clientWidth > 0)) return;                   // まだ非表示
        row.style.display = 'none';
        heightFixed = root.clientHeight > 0;
        row.style.display = '';
      }
      if (hintEl) {
        hintEl.style.fontSize = '';
        row.style.marginBottom = '';
      }
      setLines(null);
      fitScale();
      if (heightFixed && scale < 1 && parseFloat(getComputedStyle(row).fontSize) < TWO_LINE_BELOW) {
        var one = scale;
        var br = bestBreak();
        if (br) {
          setLines(br);
          fitScale();
          if (scale < one * TWO_LINE_GAIN) {       // 折っても大して大きくならない。1行のほうが読みやすい
            setLines(null);
            fitScale();
          }
        }
      }
      if (hintEl) fitHint();
    }

    // offsetWidth は transform の影響を受けないので、登場アニメーション中でも正しく測れる。
    // 小さい文字には下限（px）があって式ときれいに比例しないので、収まるまで何度か詰める
    function fitScale() {
      for (var i = 0; i < 6; i++) {
        var cw = root.clientWidth;
        var ch = root.clientHeight;
        var w = row.offsetWidth;
        // ヒントの場所は式の下に margin で取ってある（CSS の .kg-has-hint）。高さにはそれも入れる
        var h = row.offsetHeight + (hintEl ? parseFloat(getComputedStyle(row).marginBottom) || 0 : 0);
        if (!(cw > 0 && w > 0)) return;
        var s = Math.min(1, (cw - 2) / (w / scale));
        if (heightFixed && ch > 0) s = Math.min(s, ch / (h / scale));
        if (Math.abs(s - scale) < 0.004 && w <= cw) break;
        if (s >= scale && w > cw) s = scale * 0.98;            // 丸め誤差でまだはみ出しているとき
        scale = s;
        row.style.fontSize = s >= 1 ? '' : (Math.floor(s * 1000) / 1000) + 'em';
      }
    }

    // ヒントの大きさと置き場所。
    // 大きさはふだん式の 0.36 倍（CSS）。長い式を縮めたときにヒントまで読めない大きさにならないよう下限を持たせ、
    // 長いヒントは（式ではなく）ヒントだけを縮めて幅に収める。
    // 置き場所は式の下。式は中央のまま、下の余白にヒントが入りきらないときだけ、足りない分だけ式を上へ寄せておく
    function fitHint() {
      var hp = parseFloat(getComputedStyle(hintEl).fontSize);
      var hw = hintEl.offsetWidth;
      var room = root.clientWidth - 2;
      if (!(hp > 0 && hw > 0 && room > 0)) return;
      var rowPx = parseFloat(getComputedStyle(row).fontSize);
      var free = root.clientHeight - row.offsetHeight;        // 式の上下の余白の合計
      var size = Math.max(hp, Math.min(rowPx / scale * 0.2, rowPx * 0.7));
      // ヒントの行は、すき間こみで文字の約 1.75 倍の高さを使う
      if (heightFixed) size = Math.max(hp, Math.min(size, free / 1.75));
      size = Math.min(size, hp * room / hw);
      if (Math.abs(size - hp) >= 0.25) hintEl.style.fontSize = (Math.floor(size * 100) / 100) + 'px';
      else size = hp;
      var block = Math.ceil(size * 1.75);
      if (heightFixed) row.style.marginBottom = Math.max(0, Math.min(block, 2 * block - free)) + 'px';
      else if (size > hp) row.style.marginBottom = block + 'px';
    }

    function show(p, o) {
      clearTimeout(missTimer);
      clearTimeout(okTimer);
      root.classList.remove('kg-revealed', 'kg-miss', 'kg-ok');
      row.textContent = '';
      row.style.fontSize = '';
      row.classList.remove('kg-has-hint', 'kg-two');
      lineEls = null;
      // 空にした状態で高さがあれば「高さの決まったコンテナ」。高さが中身しだいのコンテナでは高さに合わせて縮めない
      // （縮めた結果の高さに合わせてしまい、元の大きさに戻れなくなるため）。
      // コンテナが非表示の間は決められないので null にしておき、表示されたときの fit() で決める
      heightFixed = root.clientWidth > 0 ? root.clientHeight > 0 : null;
      cells = [];
      boxes = [];
      freeCells = [];
      ansEl = numBox = denBox = barEl = hintEl = null;
      typed = 0;
      scale = 1;
      problem = p || null;
      view.problem = problem;
      view.typed = 0;
      if (!p) return;

      keys = ((p.answer && p.answer.keys) || []).map(String);
      frac = fractionOf(keys);
      var unit = p.answer && p.answer.unit ? String(p.answer.unit) : '';
      var parts = p.parts || [];
      var frag = document.createDocumentFragment();

      parts.forEach(function (t) {
        if (!t) return;
        switch (t.t) {
          case 'n': frag.appendChild(el('span', 'kg-p-n', String(t.v).replace(/−/g, '-'))); break;
          case 'op': frag.appendChild(opNode(String(t.v))); break;
          case 'f': frag.appendChild(fracNode(t.n, t.d, t.w)); break;
          case 'p': frag.appendChild(el('span', 'kg-p-p', String(t.v))); break;
          case 'x': frag.appendChild(textNode(String(t.v))); break;
          case 'b':
            if (!ansEl) { ansEl = answerNode(); frag.appendChild(ansEl); }
            else frag.appendChild(el('span', 'kg-ans-box'));   // 2つ目以降の □ はただの枠
            break;
          default:
            if (t.v != null) frag.appendChild(el('span', 'kg-p-n', String(t.v)));
        }
      });
      if (!ansEl) {
        var last = parts[parts.length - 1];
        if (!(last && last.t === 'op' && (last.v === '=' || last.v === '＝'))) frag.appendChild(opNode('='));
        ansEl = answerNode();
        frag.appendChild(ansEl);
        if (unit) frag.appendChild(textNode(unit, 'kg-p-unit'));
      }
      // 答え方の指定（「小数で」「分数で」など）は、いつも式の右に出しておく
      if (p.note) frag.appendChild(fillText(el('span', 'kg-p-note'), p.note));
      // 考え方の1行。reveal() するまでは見えない
      if (p.hint) {
        hintEl = fillText(el('span', 'kg-problem-hint'), p.hint);
        frag.appendChild(hintEl);
      }
      row.classList.toggle('kg-has-hint', !!hintEl);
      row.appendChild(frag);
      mark(null);
      fit();
      if (!(o && o.animate === false)) {
        // 似た問題が続いても「次が出た」とわかるよう、短く弾ませる（最初から読める濃さで、0.1 秒で終わる）
        anim(row, [{ opacity: 0.4, transform: 'scale(0.92)' }, { opacity: 1, transform: 'scale(1)' }],
          { duration: 100, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.4)' });
      }
    }

    function setTyped(arg) {
      if (!problem) return;
      var list = null;
      var n;
      if (Array.isArray(arg)) {
        list = arg.map(String);
        n = list.length;
      } else {
        n = arg | 0;
        // 同じ problem の judge が同じ数だけ受理しているなら、その中身（実際に打ったキー）を見せる
        var j = judgeOf ? judgeOf.get(problem) : null;
        if (j && n > 0 && j.count === n) list = j.typed.slice();
      }
      var max = list && frac && !isPrefix(list, keys) ? list.length : cells.length;
      n = Math.max(0, Math.min(max, n));
      var grew = n > typed;
      typed = n;
      view.typed = n;
      var last = mark(list);
      if (grew && last) anim(last, [{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 150, easing: 'ease-out' });
    }

    function miss() {
      clearTimeout(missTimer);
      root.classList.add('kg-miss');
      missTimer = setTimeout(function () { root.classList.remove('kg-miss'); }, 320);
      anim(row, [
        { transform: 'translateX(0)' }, { transform: 'translateX(-0.16em)' }, { transform: 'translateX(0.13em)' },
        { transform: 'translateX(-0.08em)' }, { transform: 'translateX(0.04em)' }, { transform: 'translateX(0)' },
      ], { duration: 300, easing: 'ease-out' });
    }

    function ok() {
      clearTimeout(okTimer);
      root.classList.add('kg-ok');
      okTimer = setTimeout(function () { root.classList.remove('kg-ok'); }, 420);
      anim(ansEl, [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }],
        { duration: 220, easing: 'ease-out' });
    }

    if (typeof ResizeObserver === 'function') {
      // コンテナの大きさが変わったとき・フォントが読み込まれて式の幅が変わったときに合わせ直す
      ro = new ResizeObserver(fit);
      ro.observe(root);
      ro.observe(row);
    }
    window.addEventListener('resize', fit);

    var view = {
      el: root,
      problem: null,
      typed: 0,
      show: show,
      setTyped: setTyped,
      miss: miss,
      ok: ok,
      reveal: function () {
        if (!problem) return;
        if (ansEl && ansEl.classList.contains('kg-free')) {
          // 約分前の分数を打ちかけたままだと、薄い答えが打った字に隠れて見えない。入力を消してから見せる
          var j = judgeOf ? judgeOf.get(problem) : null;
          if (j && !j.done) j.reset();
          typed = 0;
          view.typed = 0;
          mark(null);
        }
        root.classList.add('kg-revealed');
      },
      clear: function () { show(null); },
      answerRect: function () { return ansEl ? plainRect(ansEl.getBoundingClientRect()) : null; },
      destroy: function () {
        clearTimeout(missTimer);
        clearTimeout(okTimer);
        if (ro) ro.disconnect();
        window.removeEventListener('resize', fit);
        if (root.parentNode) root.parentNode.removeChild(root);
      },
    };
    return view;
  }

  KG.Judge = Judge;
  KG.Pad = { mount: mountPad, symbolsFor: symbolsFor, SYMBOLS: SYMBOLS };
  KG.ProblemView = { mount: mountView };

  if (typeof module !== 'undefined') module.exports = { Pad: KG.Pad, Judge: KG.Judge, ProblemView: KG.ProblemView };
})();
