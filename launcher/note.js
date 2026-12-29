/*
 * 成長ノートの画面（わく・タブ・共通の道具）。小5のノートと、おうちの人が見る くわしい記録に使う。小2までの子が見るのは えにっき（diary.js）。
 * 中身の集計は shared/growth.js（KG.Growth.model）、各ページは launcher/note-me.js・note-pages.js・note-speed.js、見た目は launcher/note.css・me.css、文言は launcher/text.js の note.* 。
 *
 *   var note = KG.Growth.render(el, profile, { tab: 'me', onBack: fn, now: Date.now(), sound: fn(kind) });
 *       el は大きさの決まった要素（その中いっぱいに描く）。onBack を渡すと「もどる」ボタンが出る。
 *       events（launcher/day.js の events(profile)）を渡すと、今日の1枚が ゲームのできごと（国をとった など）も題材にする。
 *       onToku(id, el) / onDrill(el) / onHonban(el) … 弱点から とっくんへ・腕だめしから タイムアタックと本番へ。渡さなければ、ボタンは出ない
 *       adult: true … おうちの人が見る形（どちらの子でも漢字まじり。ゲームへのボタンなし。1ページ目は「できる計算」）
 *       → { el, tab(id), refresh(), model(), destroy() }
 *   KG.Growth.TABS   タブの id の一覧
 *   KG.GrowthView    ページを書くための道具（h / add / tx / prep / softStar …）と、ページの登録先 PAGES
 *
 * 押せるもの：data-kg-act = tab-me（自分の図鑑）/ tab-skill（できる計算）/ tab-weak（弱点と直し）/ tab-speed / tab-table / tab-drill（記録があるときだけ）/ tab-log（記録と 今日の1枚）/
 *              back / table-<id> / card-today / card-<日付> / toku-<id> / drill-go
 * 1ページ目は「自分の図鑑」（取った国・仲間・もらった物・最高記録）。できる計算 → 弱点 → 速さ（正確さが先）は2ページ目から：弱点と正答率で始まるノートは、通知表に見えた。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var G = (KG.Growth = KG.Growth || {});
  var V = (KG.GrowthView = { PAGES: {} });
  var doc = document;

  // ---------------------------------------------------------------- 文言・数字
  V.tx = function (k, kanji, vars) { return KG.LauncherText.t('note.' + k, kanji ? 5 : 2, vars); };
  V.nm = function (name, kanji) { return kanji ? KG.LauncherText.skill(name, V.track || 5) : KG.LauncherText.tidy(name, 2); };      // 計算の名前（どのタブでも同じ名前。わかち書きは取る）。V.track ＝ いま見ている子の系統
  V.sec1 = function (ms) { return (Math.round(ms / 100) / 10).toFixed(1); };
  V.comma = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  V.clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };

  // ---------------------------------------------------------------- DOM の道具
  function h(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  V.h = h;
  V.add = add;
  V.star = function (on) { return h('i', 'gr-star' + (on ? ' gr-on' : '')); };
  V.arrow = function () { return h('i', 'gr-arrow'); };
  // 数字＋小さな単位
  V.withUnit = function (numText, unit, cls) { var s = h('span', 'gr-num' + (cls ? ' ' + cls : ''), numText); s.appendChild(h('span', 'gr-unit', unit)); return s; };
  // 式の文字列（'2/3 + 1/4（小数で）'・帯分数 '1と1/2 − 3/4'）を、分数だけ上下に積んで入れる。「（小数で）」「を約分」のような注は、小さい字で横に
  V.mathInto = function (el, text) {
    KG.LauncherText.math(text).split(/(\d+と\d+\/\d+|\d+\/\d+|（[^）]*で）|を約分)/).forEach(function (part) {
      var m = /^(?:(\d+)と)?(\d+)\/(\d+)$/.exec(part);
      if (!m) { if (part) el.appendChild(/^[（を]/.test(part) ? h('small', 'gr-mnote', part) : doc.createTextNode(part)); return; }
      if (m[1]) el.appendChild(h('span', 'gr-whole', m[1]));
      el.appendChild(add(h('span', 'gr-frac'), h('i', '', m[2]), h('i', '', m[3])));
    });
    return el;
  };
  // 式と正しい答え。□の式は、□に答えを入れて見せる（「25 ÷ □ = 5 5」と、うしろに答えを足すと読めなかった）。make() ＝ 答えを入れる要素
  V.solved = function (el, text, ans, make) {
    var at = text.indexOf('\u25a1'), box;
    if (!ans) return V.mathInto(el, text);
    box = V.mathInto(make(), ans);
    if (at >= 0 && text.indexOf('\u25a1', at + 1) < 0) {
      box.classList.add('gr-inbox');
      return V.mathInto(add(V.mathInto(el, text.slice(0, at)), box), text.slice(at + 1));
    }
    V.mathInto(el, text);
    el.appendChild(doc.createTextNode(/=/.test(text) ? '\u3000' : ' = '));
    return add(el, box);
  };
  // 長い式は字を小さくして、切らずに見せる（全角は 2 文字ぶんに数える）
  V.longCls = function (text) {
    var n = 0, t = String(text), i;
    for (i = 0; i < t.length; i++) n += t.charCodeAt(i) > 0x2e7f ? 2 : 1;
    return n > 11 ? 'gr-vlong' : n > 7 ? 'gr-long' : '';
  };
  V.dateText = function (key, kanji, withWd) {
    var p = G.util.keyParts(key);
    if (!p) return '';
    var s = p.m + '月' + p.d + '日';
    if (withWd) s += '（' + V.tx('wd', kanji)[(new Date(p.y, p.m - 1, p.d).getDay() + 6) % 7] + '）';
    return s;
  };
  V.onTap = function (el, fn) {
    if (KG.Platform && KG.Platform.onTap) return KG.Platform.onTap(el, fn, { sound: false });
    el.addEventListener('pointerdown', fn);
    return function () { el.removeEventListener('pointerdown', fn); };
  };

  // ---------------------------------------------------------------- Canvas の道具
  V.FONT = "'KG Round','Hiragino Maru Gothic ProN',sans-serif";
  V.prep = function (canvas) {
    var r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width)), hh = Math.max(1, Math.round(r.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); }
    var c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, hh);
    return { c: c, w: w, h: hh };
  };
  V.unitPx = function (el) {
    var v = parseFloat(getComputedStyle(el).getPropertyValue('--kg-u'));
    return v > 0 ? v : 1;
  };
  function starPath(c, x, y, R, r, rot) {
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = (rot || 0) - Math.PI / 2 + i * Math.PI / 5, rr2 = i % 2 ? r : R;
      if (i) c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); else c.moveTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
    }
    c.closePath();
  }
  function softStar(c, x, y, R, color, rot) {
    c.fillStyle = color; c.strokeStyle = color; c.lineJoin = 'round'; c.lineWidth = R * 0.28;
    starPath(c, x, y, R * 0.88, R * 0.44, rot);
    c.fill(); c.stroke();
  }
  function rr(c, x, y, w, hh, r) {
    r = Math.min(r, w / 2, hh / 2);
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + hh - r); c.quadraticCurveTo(x + w, y + hh, x + w - r, y + hh);
    c.lineTo(x + r, y + hh); c.quadraticCurveTo(x, y + hh, x, y + hh - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }
  V.starPath = starPath;
  V.softStar = softStar;
  // 白いふちどりつきの文字（線や点に重なっても読める）
  V.label = function (c, text, x, y, size, color, align) {
    c.font = size + 'px ' + V.FONT; c.textAlign = align || 'left'; c.lineJoin = 'round';
    c.strokeStyle = '#fff'; c.lineWidth = Math.max(3, size * 0.3); c.strokeText(text, x, y);
    c.fillStyle = color; c.fillText(text, x, y);
  };
  // まだ何も無いページ：にこにこ星と、ひとこと
  V.emptyBox = function (body, text) {
    var box = h('div', 'gr-empty'), cv = h('canvas');
    add(body, add(box, cv, h('div', '', text)));
    return function () {
      var p = V.prep(cv), c = p.c, s = p.w;
      c.globalAlpha = 0.9;
      softStar(c, s * 0.5, s * 0.52, s * 0.42, '#f6cf66');
      c.fillStyle = '#7a5200';
      c.beginPath(); c.arc(s * 0.41, s * 0.5, s * 0.035, 0, 7); c.arc(s * 0.59, s * 0.5, s * 0.035, 0, 7); c.fill();
      c.strokeStyle = '#7a5200'; c.lineWidth = s * 0.028; c.lineCap = 'round';
      c.beginPath(); c.arc(s * 0.5, s * 0.55, s * 0.07, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    };
  };

  // ---------------------------------------------------------------- タブの小さな絵
  var ICONS = {
    me: function (c, s) {
      // 冠をかぶった星（自分）
      softStar(c, s / 2, s * 0.6, s * 0.38, '#fff');
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(s * 0.24, s * 0.3); c.lineTo(s * 0.2, s * 0.04); c.lineTo(s * 0.37, s * 0.15); c.lineTo(s * 0.5, s * 0.0); c.lineTo(s * 0.63, s * 0.15); c.lineTo(s * 0.8, s * 0.04); c.lineTo(s * 0.76, s * 0.3); c.closePath(); c.fill();
    },
    log: function (c, s) {
      c.fillStyle = '#fff'; rr(c, s * 0.12, s * 0.18, s * 0.76, s * 0.7, s * 0.12); c.fill();
      c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(s * 0.12, s * 0.36, s * 0.76, s * 0.05);
      for (var i = 0; i < 6; i++) { c.beginPath(); c.arc(s * (0.3 + (i % 3) * 0.2), s * (0.56 + Math.floor(i / 3) * 0.18), s * 0.05, 0, 7); c.fill(); }
      c.fillStyle = '#fff'; rr(c, s * 0.28, s * 0.08, s * 0.08, s * 0.2, s * 0.04); c.fill(); rr(c, s * 0.64, s * 0.08, s * 0.08, s * 0.2, s * 0.04); c.fill();
    },
    speed: function (c, s) {
      c.strokeStyle = '#fff'; c.lineWidth = s * 0.12; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(s * 0.12, s * 0.78); c.lineTo(s * 0.38, s * 0.52); c.lineTo(s * 0.56, s * 0.64); c.lineTo(s * 0.86, s * 0.26); c.stroke();
      c.beginPath(); c.moveTo(s * 0.62, s * 0.22); c.lineTo(s * 0.88, s * 0.22); c.lineTo(s * 0.88, s * 0.48); c.stroke();
    },
    skill: function (c, s) { softStar(c, s / 2, s / 2 + s * 0.02, s * 0.5, '#fff'); },
    table: function (c, s) {
      c.fillStyle = '#fff';
      for (var i = 0; i < 9; i++) { c.globalAlpha = [1, 0.55, 1, 0.55, 1, 1, 1, 0.55, 0.55][i]; rr(c, s * (0.12 + (i % 3) * 0.27), s * (0.12 + Math.floor(i / 3) * 0.27), s * 0.22, s * 0.22, s * 0.05); c.fill(); }
      c.globalAlpha = 1;
    },
    drill: function (c, s) {
      c.strokeStyle = '#fff'; c.lineWidth = s * 0.11; c.lineCap = 'round';
      c.beginPath(); c.arc(s / 2, s * 0.56, s * 0.32, 0, 7); c.stroke();
      c.beginPath(); c.moveTo(s / 2, s * 0.56); c.lineTo(s * 0.5, s * 0.38); c.moveTo(s / 2, s * 0.56); c.lineTo(s * 0.63, s * 0.6); c.stroke();
      c.beginPath(); c.moveTo(s * 0.4, s * 0.1); c.lineTo(s * 0.6, s * 0.1); c.stroke();
    },
    weak: function (c, s) {
      // ふたば（にがては、これから のびる め）
      c.strokeStyle = '#fff'; c.lineWidth = s * 0.1; c.lineCap = 'round';
      c.beginPath(); c.moveTo(s * 0.5, s * 0.9); c.lineTo(s * 0.5, s * 0.5); c.stroke();
      c.fillStyle = '#fff';
      c.beginPath(); c.moveTo(s * 0.5, s * 0.54); c.quadraticCurveTo(s * 0.14, s * 0.6, s * 0.1, s * 0.22); c.quadraticCurveTo(s * 0.46, s * 0.18, s * 0.5, s * 0.54); c.fill();
      c.beginPath(); c.moveTo(s * 0.5, s * 0.46); c.quadraticCurveTo(s * 0.56, s * 0.1, s * 0.92, s * 0.14); c.quadraticCurveTo(s * 0.9, s * 0.5, s * 0.5, s * 0.46); c.fill();
    }
  };
  function drawIcon(canvas, id, color) {
    var s = 60;
    canvas.width = canvas.height = s;
    var c = canvas.getContext('2d');
    if (color) {
      // 選んだタブ（紙の色の地）では、色のついた丸の上に白で描く
      c.fillStyle = color; c.beginPath(); c.arc(s / 2, s / 2, s / 2, 0, 7); c.fill();
      c.translate(s * 0.14, s * 0.14); c.scale(0.72, 0.72);
    }
    ICONS[id](c, s);
  }

  var TABS = [
    { id: 'me', t: 'tabMe', h: 'hMe', c: '#8a6cf0' },
    { id: 'skill', t: 'tabSkill', h: 'hSkill', c: '#f0a81e' },
    { id: 'weak', t: 'tabWeak', h: 'hWeak', c: '#2aa5bd' },
    { id: 'speed', t: 'tabSpeed', h: 'hSpeed', c: '#3f82ee' },
    { id: 'table', t: 'tabTable', h: 'hTable', c: '#e8793a' },
    { id: 'drill', t: 'tabDrill', h: 'hDrill', c: '#e25f86' },
    { id: 'log', t: 'tabLog', h: 'hLog', c: '#2fa87a' }
  ];
  G.TABS = TABS.map(function (t) { return t.id; });

  // ================================================================ render
  // 各ページは V.PAGES[id](body, m, ctx) → 後から描く関数（大きさが決まってから Canvas を描く）か null
  G.render = function (container, profile, opts) {
    opts = opts || {};
    var tx = V.tx, kanji = !!opts.adult || (profile.grade || 2) >= 5, more = { events: opts.events };
    var root = h('div', 'gr'), rail = h('div', 'gr-rail'), tabsEl = h('div', 'gr-tabs'), page = h('div', 'gr-page');
    var head = h('div', 'gr-head'), title = h('h2'), sub = h('p'), body = h('div', 'gr-body');
    var name = h('div', 'gr-name', tx(opts.adult ? 'titleAdult' : 'title', kanji));
    name.appendChild(h('small', '', KG.Away ? KG.Away.nameOf(profile) : profile.name || ''));
    var offs = [], btns = {}, m = null, cur = null, redrawFn = null, ctx = { state: { table: '' }, cleanup: null, toku: opts.onToku || null, drill: opts.onDrill || null, honban: opts.onHonban || null, profile: profile };
    V.track = (profile.grade || 2) >= 5 ? 5 : 2;
    var dead = false, ro = null;
    function fresh() { m = G.model(profile, opts.now, more); m.kanji = kanji; m.unit = tx('sec', kanji); }
    fresh();
    // うでだめしは、記録が1つも無いあいだはタブごと出さない（「まだ」だけの一覧を見せない）
    var tabs = TABS.filter(function (t) { return t.id === 'drill' ? m.drillDone > 0 || !!m.honban : t.id !== 'me' || !opts.adult; });
    function has(id) { return tabs.some(function (t) { return t.id === id; }); }

    ctx.sound = function (kind) {
      if (typeof opts.sound === 'function') { opts.sound(kind); return; }
      var A = KG.Audio;
      if (A && typeof A.ui === 'function') { try { A.ui(kind); } catch (e) { /* 音が出なくても続行 */ } }
    };
    ctx.redraw = function () { show(cur, true); };

    tabs.forEach(function (t) {
      var b = h('button', 'gr-tab'), ic = h('i'), cv = h('canvas');
      b.type = 'button';
      b.style.setProperty('--c', t.c);
      b.setAttribute('data-kg-act', 'tab-' + t.id);
      add(b, add(ic, cv), h('span', '', tx(t.t, kanji)));
      drawIcon(cv, t.id);
      offs.push(V.onTap(b, function () { if (cur !== t.id) { ctx.sound('select'); show(t.id); } }));
      btns[t.id] = { b: b, cv: cv, t: t };
      tabsEl.appendChild(b);
    });
    add(rail, name, tabsEl);
    if (typeof opts.onBack === 'function') {
      var back = h('button', 'kg-btn kg-btn-sub kg-btn-small gr-back', tx('back', kanji));
      back.type = 'button';
      back.setAttribute('data-kg-act', 'back');
      offs.push(V.onTap(back, function () { ctx.sound('back'); opts.onBack(); }));
      rail.appendChild(back);
    }
    add(root, rail, add(page, add(head, title, sub), body));
    container.appendChild(root);

    function paint() { if (!dead && redrawFn) { try { redrawFn(); } catch (e) { setTimeout(function () { throw e; }, 0); } } }

    function show(id, keep) {
      if (!V.PAGES[id] || !has(id)) id = tabs[0].id;
      if (!m) fresh();
      if (ctx.cleanup) { ctx.cleanup(); ctx.cleanup = null; }
      cur = id;
      tabs.forEach(function (t) {
        var on = t.id === id, x = btns[t.id];
        if (x.b.classList.contains('gr-on') !== on) { x.b.classList.toggle('gr-on', on); drawIcon(x.cv, t.id, on ? t.c : null); }
        if (on) {
          title.textContent = tx(t.h, kanji);
          sub.textContent = t.id === 'table' ? tx('tbTap', kanji) : '';
        }
      });
      body.textContent = '';
      body.className = 'gr-body' + (keep ? '' : ' gr-in');
      redrawFn = V.PAGES[id](body, m, ctx);
      paint();
      if (typeof opts.onTab === 'function') opts.onTab(id);
    }

    show(opts.tab || tabs[0].id, true);
    // フォントが入ってから・大きさが変わったら Canvas を描き直す
    if (KG.Platform && KG.Platform.loadFonts) KG.Platform.loadFonts(['KG Round', 'KG Pop']).then(paint);
    if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(function () { paint(); }); ro.observe(body); }
    window.addEventListener('resize', paint);

    return {
      el: root,
      tab: function (id) { if (id == null) return cur; show(id); return cur; },
      refresh: function () { m = null; show(cur, true); },
      model: function () { return m; },
      destroy: function () {
        dead = true;
        if (ctx.cleanup) ctx.cleanup();
        offs.forEach(function (f) { f(); });
        if (ro) ro.disconnect();
        window.removeEventListener('resize', paint);
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };
  };
})();
