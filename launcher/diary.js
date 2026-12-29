/*
 * えにっき（小2までの せいちょうノート）。遊んだ日ごとに1まい：名場面の絵・3行の にっき・その日に もらったシール（自分ではる）。
 *   KG.Diary.keep(profile, now)      その日の1まいを作る・新しくする（ランチャーがホームを開くたびに呼ぶ。変わったら true。保存は呼んだ側）
 *   KG.Diary.pages(profile)          → [まい…]（新しい日が先）
 *   KG.Diary.stickers(page)          その日に もらったシールの id（launcher/scenes.js の sticker）
 *   KG.Diary.fresh(page)             まだ はっていないシールの数
 *   KG.Diary.lines(page, grade, chara)   にっきの文（3行まで）
 *   KG.Diary.news(page, grade)       その日の いちばん うれしかったこと1つ（国・なかま・ぜんぶ せいかい・ずかん・星座。無ければ ''）。ホームの朝の1行
 *   KG.Diary.open(el, profile, { now, tab, onBack, sound(kind), save, onDan(段, el), lit })   画面。→ { el, tab(id), destroy() }
 *       onDan ＝「この だんを やる！」。lit ＝ その段の15問から もどったとき { dan, ups: [[a, b, まえの色の段]…] }（光った ますを見せる）
 *
 * 保存（profile.games.growth.nikki。新しい日が先・KEEP まい）：
 *   { d: 日, z?: { s ステージ, k 国, h 主人公, w 着がえ }, b?: { z 空 0〜9（6 からは 月の先）, c とんだ子, r? 道すじ, d? かざり }, ev: [[種類, id]…], st: がんばりの星 1〜3, q: その日の遊んだ記録の数, p: [[シール, x, y, 向き]…]（はった場所。ページの幅・高さの 0〜1000） }
 *
 * ここで決めたこと:
 * - 秒・正答率・まちがえた式・もんだいの数は、どこにも書かない（「せいせきひょう みたいで いや」「おねえちゃんに 見られたら やだ」）。大人に要る数字は おうちの人ページにある。
 * - 1まいは その日のうちだけ書きかわる。前の日のぶんは、絵も文も あとから変わらない（はったシールの場所だけは いつでも動かせる。ホームに もどらずに終わった回があれば、次に開いたとき書き足す）。
 *   前の日の1まいが抜けていたら（ゲームの中で iPad を閉じた・この しくみの前から遊んでいた）、日付のある記録から作る。
 * - 絵に出すのは、いちばん うれしかったほうのゲーム（国をとった・なかまが ふえた ＞ 強敵に勝った ＞ ずかん・星座 ＞ 日がわり）。もう1本は、右のページに小さな写真で。
 * - うそを書かない：全問正解は 回の話として書く（「1回、ぜんぶ せいかいの ときが あったよ！」）。その日の回が ぜんぶ 全問正解だったときだけ「2回とも ぜんぶ せいかい」。
 *   1回あっただけの日に「もんだいは ぜんぶ せいかい！」と書いていて、まちがえたことを おぼえている子に「うそじゃん」と言われた。その日の回の数を控えていない前の版のページは「ぜんぶ せいかいの 回も あったよ！」。
 * - シールは、その日に本当にあったことからだけ作る（1日 3〜9まい）。はらなくても へらない。ページの外へ出すと、シールの台紙にもどる。
 * - 絵の中の子・はったシールは、さわると はねる。
 * - 九九の表は「見る所」でなく「うめる所」：まだ おぼえていない ますか だんの数字を押すと「この だんを やる！」が出て、ほしのぼりの その段の15問へ。もどったら、光った ますが1つずつ ひらく（launcher.js の openTable）。
 * - 遊んでいない日のページは無い（休んだ日を見せない）。
 * - まだ1回も さいごまで遊んでいない子（2問で「おわる」を押した友だち）には、はじめの1ページ：ぬりえの下絵（線だけ）と「1回 さいごまで あそぶと ここに 絵が できるよ」、はれるシール1まい。九九のタブは、1まいめが できてから出す
 *   （前は 絵もシールも無くて、くらい九九の表だけが開いた）。ここで はったシールは、1まいめの絵に そのまま残る（games.growth.seal0）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var D = (KG.Diary = {});
  var KEEP = 90, MAX_STICKERS = 9;
  function U() { return KG.Growth.util; }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function T(key, grade, vars) { return KG.LauncherText.t('nikki.' + key, grade, vars); }

  // ================================================================ その日の1まい
  function book(profile) {
    var g = isObj(profile.games) && isObj(profile.games.growth) ? profile.games.growth : null, a = g && Array.isArray(g.nikki) ? g.nikki : [];
    return a.filter(function (e) { return isObj(e) && !isNaN(U().keyNum(e.d)) && (isObj(e.z) || isObj(e.b)); }).map(function (e) {
      if (!Array.isArray(e.ev)) e.ev = [];
      e.ev = e.ev.filter(function (x) { return Array.isArray(x) && typeof x[0] === 'string'; });
      e.p = (Array.isArray(e.p) ? e.p : []).filter(function (x) { return Array.isArray(x) && typeof x[0] === 'string' && isFinite(x[1]) && isFinite(x[2]); });
      e.st = Math.max(1, Math.min(3, e.st | 0));
      return e;
    }).sort(function (p, q) { return p.d < q.d ? 1 : p.d > q.d ? -1 : 0; });
  }
  D.pages = book;
  function sealOk(x) { return Array.isArray(x) && x[0] === 'star' && x[1] >= 0 && x[2] >= 0; }

  function make(profile, key, sm) {
    var x = KG.LauncherGames.day(profile, key), n = 0, medal = '';
    if (!x || (!x.z && !x.b)) return null;
    sm.days.forEach(function (d) { if (d.date === key) n = d.n - (d.copy | 0); });      // がんばりの星は、写した問題を数えない
    if (sm.cleared.some(function (c) { return c.date === key; })) x.ev.push(['clear']);
    sm.drills.forEach(function (d) { if (d.medal && d.history.some(function (h) { return h.date === key && h.ms <= d.best; }) && (!medal || d.medal === 'gold')) medal = d.medal; });
    if (medal) x.ev.push(['medal', medal]);
    var e = { d: key, ev: x.ev, st: n >= 50 ? 3 : n >= 20 ? 2 : 1, p: [] };
    if (x.z) e.z = x.z;
    if (x.b) e.b = x.b;
    return e;
  }

  D.keep = function (profile, now) {
    if (!isObj(profile) || !isObj(profile.learn)) return false;
    var sm, list, before, have = {}, days = {}, today = U().dayKey(now), i, e, old;
    try { sm = KG.Learn.summary(profile.learn, now); } catch (err) { return false; }
    if (!(sm.totals.n > 0)) return false;
    if (!isObj(profile.games)) profile.games = {};
    if (!isObj(profile.games.growth)) profile.games.growth = {};
    before = JSON.stringify(profile.games.growth.nikki || null);
    list = book(profile);
    list.forEach(function (q) { have[q.d] = q; });
    (Array.isArray(profile.sessions) ? profile.sessions : []).forEach(function (s) { if (s && s.t > 0) { var k = U().dayKey(s.t); days[k] = (days[k] | 0) + 1; } });
    for (i in days) {
      // 前の日の1まいは、そのあとに もう1回あそんでいたとき（ホームに もどらずに iPad を閉じた）だけ書き足す
      if (i > today || (have[i] && i !== today && days[i] <= (have[i].q | 0))) continue;
      e = make(profile, i, sm);
      if (!e) continue;
      e.q = days[i];
      old = have[i];
      if (old) {                                                     // きょうのぶんは書き足す：はったシール・もう出たできごとは残す
        e.p = old.p; e.st = Math.max(e.st, old.st);
        old.ev.forEach(function (x) { if (!e.ev.some(function (y) { return y[0] === x[0] && (y[1] === x[1] || x[0] === 'perfect'); })) e.ev.push(x); });      // 全問正解は、数えなおしたほうだけ
        list[list.indexOf(old)] = e;
      } else {
        // はじめの1ページで はったシールを、1まいめの絵へ
        if (!list.length && sealOk(profile.games.growth.seal0) && D.stickers(e).indexOf('star') >= 0) e.p = [profile.games.growth.seal0];
        list.push(e);
      }
    }
    if (list.length && profile.games.growth.seal0) delete profile.games.growth.seal0;
    list.sort(function (p, q) { return p.d < q.d ? 1 : -1; });
    profile.games.growth.nikki = list.slice(0, KEEP);
    return JSON.stringify(profile.games.growth.nikki) !== before;
  };

  // シール：うれしいことから順に
  D.stickers = function (e) {
    var out = [], i;
    function add(id) { if (id && out.indexOf(id) < 0 && out.length < MAX_STICKERS) out.push(id); }
    function each(k, f) { e.ev.forEach(function (x) { if (x[0] === k) add(f(x[1])); }); }
    each('kuni', function (v) { return 'k:' + v; }); each('tsuyo', function (v) { return 't:' + v; }); each('chara', function (v) { return 'c:' + v; }); each('nao', function () { return 'nao'; });
    each('deco', function (v) { return 'd:' + v; }); each('nige', function () { return 'nige'; });
    each('perfect', function () { return 'hana'; }); each('medal', function (v) { return 'm:' + v; }); each('clear', function () { return 'heart'; });
    // その日に とんだ子・着いた空・主人公は、できごとが多い日も かならず入れる
    var base = [];
    if (e.b) base.push('c:' + e.b.c, 'y:' + (e.b.r || '') + ':' + (e.b.z | 0));
    if (e.z) base.push('h:' + e.z.h);
    base = base.filter(function (id) { return out.indexOf(id) < 0; });
    out = out.slice(0, MAX_STICKERS - base.length);
    each('zoo', function (v) { return out.length < MAX_STICKERS - base.length ? 'z:' + v : ''; }); each('con', function (v) { return out.length < MAX_STICKERS - base.length ? 's:' + v : ''; });
    base.forEach(add);
    if (e.z) add('moku');
    for (i = 0; i < e.st; i++) if (out.length < MAX_STICKERS) out.push('star' + (i ? ':' + i : ''));
    return out;
  };
  D.fresh = function (e) { var put = {}; e.p.forEach(function (x) { put[x[0]] = 1; }); return D.stickers(e).filter(function (id) { return !put[id]; }).length; };

  // 絵にするほう：{ main: part, sub: part | null }。part.v ＝ 立つ所・構図（日がわり）
  var JOY = { kuni: 5, chara: 5, tsuyo: 4, nige: 3, zoo: 2, con: 2, deco: 2, perfect: 0, clear: 0, medal: 0, nao: 0 }, SIDE = { kuni: 'z', tsuyo: 'z', nige: 'z', chara: 'b', zoo: 'b', con: 'b', deco: 'b' };
  D.parts = function (e) {
    var pt = { z: 0, b: 0 }, main;
    e.ev.forEach(function (x) { if (SIDE[x[0]]) pt[SIDE[x[0]]] = Math.max(pt[SIDE[x[0]]], JOY[x[0]]); });
    main = !e.b ? 'z' : !e.z ? 'b' : pt.z !== pt.b ? (pt.z > pt.b ? 'z' : 'b') : U().keyNum(e.d) % 2 ? 'z' : 'b';
    function part(k) { var o = { kind: k, ev: e.ev, v: Math.floor(U().keyNum(e.d) / 2) % 3 }, q = e[k], i; for (i in q) if (i !== 'ev' && i !== 'kind') o[i] = q[i]; return o; }
    return { main: part(main), sub: e.z && e.b ? part(main === 'z' ? 'b' : 'z') : null };
  };

  // にっきの文。1行目は絵のほう。同じ話を2回しない
  D.lines = function (e, grade) {
    var L = KG.LauncherGames.label, out = [], P = D.parts(e), v = ['', '1', '2'][U().keyNum(e.d) % 3];   // 言い方は日がわり
    function ev(k) { var x = e.ev.filter(function (y) { return y[0] === k; })[0]; return x || null; }
    function say(key, vars) { if (out.length < 3) out.push(T(key, grade, vars)); }
    function game(part) {
      var x, s;
      if (part.kind === 'z') {
        if ((x = ev('kuni')) && (s = L('kuni', x[1], grade))) { say('kuni', { s: s }); return; }
        if ((x = ev('tsuyo')) && (s = L('tsuyo', x[1], grade))) { say('tsuyo', { s: s }); return; }
        s = L('kuni', part.k, grade);
        if (ev('nige')) { say('nige'); return; }
        say(!s ? 'zuba0' : part.l ? 'zubaL' : 'zuba' + v, { s: s });      // 取れなかった日に「国に 朝が きたよ」と書かない
      } else {
        if ((x = ev('chara')) && (s = L('chara', x[1], grade))) { say('chara', { s: s }); return; }
        s = part.r ? L('place', [part.r, part.z | 0], grade) : '';
        say(s || part.z > 0 ? 'nobori' + v : 'nobori0', { c: L('chara', part.c, grade) || '', z: s || L('zone', part.z, grade) || '' });
      }
    }
    game(P.main);
    var x = ev('zoo'), s = x && L('zoo', x[1], grade), q = ev('perfect'), dc = ev('deco'), dn = dc && L('deco', dc[1], grade);
    if (q) say(perfectKey(q), { k: q[1] });
    else if (ev('nao')) say('nao');
    if (dn) say('deco', { s: dn });
    if (s) say('zoo', { s: s });
    else if ((x = ev('con')) && (s = L('con', x[1], grade))) say('con', { s: s });
    if (P.sub && out.length < 3) game(P.sub);
    if (q && ev('nao')) say('nao');
    if (ev('clear')) say('clear');
    if (ev('medal')) say('medal');
    say('end' + v);
    return out;
  };

  // 全問正解の言い方：その日の ぜんぶの回が 全問正解のときだけ「ぜんぶ」
  function perfectKey(x) { return !(x[1] > 0) || !(x[2] > 0) ? 'perfect0' : x[1] < x[2] ? 'perfect' : x[2] > 1 ? 'perfectAll' : 'perfectOne'; }

  D.news = function (e, grade) {
    var L = KG.LauncherGames.label, KEYS = [['kuni', 'kuni'], ['tsuyo', 'tsuyo'], ['chara', 'chara'], ['nige', 'nige'], ['nao', 'nao'], ['deco', 'deco'], ['perfect', 'perfect'], ['zoo', 'zoo'], ['con', 'con']], i, x, s;
    for (i = 0; e && i < KEYS.length; i++) {
      x = e.ev.filter(function (y) { return y[0] === KEYS[i][0]; })[0];
      if (x && x[0] === 'perfect') return T(perfectKey(x), grade, { k: x[1] });
      s = x && x[1] ? L(x[0], x[1], grade) : '';
      if (x && (s || !x[1])) return T(KEYS[i][1], grade, { s: s });
    }
    return '';
  };

  // ================================================================ 画面
  D.open = function (host, profile, o) {
    o = o || {};
    var V = KG.GrowthView, Sc = KG.LauncherScenes, P = KG.Platform, doc = document, h = V.h, add = V.add, grade = profile.grade, now = o.now || Date.now();
    var pages = book(profile), at = 0, cur = null, tab = '', dead = false, lit = o.lit || null, offs = [], pageOffs = [], paint = null, held = null;
    function sound(k) { if (typeof o.sound === 'function') o.sound(k); }
    function save() { if (typeof o.save === 'function') o.save(); }
    function btn(cls, act, text) { var b = h('button', cls, text); b.type = 'button'; b.setAttribute('data-kg-act', act); return b; }
    var root = h('div', 'nk'), top = h('div', 'nk-top'), back = btn('kg-btn kg-btn-sub kg-btn-small nk-back', 'back', T('back', grade));
    var title = h('div', 'nk-title', T('title', grade, { n: KG.Away ? KG.Away.nameOf(profile) : profile.name })), tabs = h('div', 'nk-tabs'), bookEl = h('div', 'nk-book'), tb = {};
    [['nikki', 'tabNikki'], ['table', 'tabTable']].forEach(function (q) {
      var b = tb[q[0]] = btn('nk-tab', 'tab-' + q[0], T(q[1], grade));
      offs.push(V.onTap(b, function () { if (tab !== q[0]) { sound('select'); show(q[0]); } }));
      tabs.appendChild(b);
    });
    offs.push(V.onTap(back, function () { sound('back'); if (o.onBack) o.onBack(); }));
    add(root, add(top, back, title, tabs), bookEl);
    host.appendChild(root);

    function clear() { pageOffs.forEach(function (f) { f(); }); pageOffs = []; paint = null; held = null; bookEl.textContent = ''; }
    function redraw() { if (!dead && paint) paint(); }
    function hop(el) { el.classList.remove('nk-hop'); void el.offsetWidth; el.classList.add('nk-hop'); }

    // ---- 九九の ほしぞら（色だけ）
    function table() {
      var m = KG.Growth.model(profile, now, {}), body = h('div', 'nk-wide gr'), ctx = { state: { table: 'mul9', lit: lit }, sound: sound, redraw: function () {}, cleanup: null, dan: o.onDan || null, burst: o.burst };
      m.kid = true; m.unit = '';
      lit = null;                                                    // 光るのは、もどってきた1回だけ
      bookEl.appendChild(body);
      paint = V.PAGES.table(body, m, ctx);
      pageOffs.push(function () { if (ctx.cleanup) ctx.cleanup(); });
      redraw();
    }

    // ---- その日の1まい
    function scene(part, cls) {
      var box = h('div', 'nk-pic ' + cls), cv = h('canvas'), act = Sc.actors(part, profile), els = [];
      box.appendChild(cv);
      act.forEach(function (a, i) {
        var e = h('div', 'nk-actor nk-sway' + a.sway), k = a.cv.width / a.cv.height;
        a.cv.style.width = '100%'; a.cv.style.height = '100%';
        e.style.height = a.h * 100 + '%';
        e.style.left = a.x * 100 + '%'; e.style.bottom = (1 - a.y) * 100 + '%';
        e.style.animationDelay = -i * 0.7 + 's';
        e.appendChild(a.cv); box.appendChild(e);
        els.push([e, k]);
        pageOffs.push(V.onTap(e, function () { hop(e); sound('boing'); }));
      });
      return { el: box, draw: function () {
        var hh = box.clientHeight;
        els.forEach(function (q, i) { var hgt = act[i].h * hh, w = hgt * q[1]; q[0].style.width = w + 'px'; q[0].style.marginLeft = -w * act[i].ax + 'px'; q[0].style.transformOrigin = act[i].ax * 100 + '% 100%'; });
        Sc.picture(cv, part, profile);
      } };
    }

    // まだ1まいも無いときの、はじめの1ページ（保存しない。はったシールだけ seal0 に）
    function blank() { var g = isObj(profile.games) && isObj(profile.games.growth) ? profile.games.growth : {}; return { d: U().dayKey(now), ev: [], st: 1, p: sealOk(g.seal0) ? [g.seal0] : [], yet: true }; }
    function keepSeal(e) { var g = KG.Store.game(profile, 'growth', {}); if (e.p.length) g.seal0 = e.p[0]; else delete g.seal0; }
    // ぬりえの下絵：いつもの主人公と いっしょに とぶ子を、えんぴつの線だけで（本物の絵の こい線だけを のこす。影の形だけだと、何の絵か分からなかった）
    function pencil(o, W, H, r) {
      var im = o.getImageData(0, 0, W, H), d = im.data, n = W + 1, dark = new Uint8Array(W * H), body = new Uint8Array(W * H), x, y, i, sd, sb, e = Math.max(1, Math.round(r * 0.6));
      for (i = 0; i < W * H; i++) {
        if (d[i * 4 + 3] <= 120) continue;
        body[i] = 1;
        if (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11 < 78) dark[i] = 1;
      }
      function sums(a) { var s = new Uint32Array(n * (H + 1)), x, y, row; for (y = 0; y < H; y++) for (x = 0, row = 0; x < W; x++) { row += a[y * W + x]; s[(y + 1) * n + x + 1] = s[y * n + x + 1] + row; } return s; }
      // まわり（たて横 q ずつ）が ぜんぶ同じ：ふちではない
      function inner(s, x, y, q) { return x >= q && y >= q && x < W - q && y < H - q && s[(y + q + 1) * n + x + q + 1] - s[(y - q) * n + x + q + 1] - s[(y + q + 1) * n + x - q] + s[(y - q) * n + x - q] === (2 * q + 1) * (2 * q + 1); }
      sd = sums(dark); sb = sums(body);
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        i = y * W + x;
        if (d[i * 4 + 3] < 30) { d[i * 4 + 3] = 0; continue; }
        // 線 ＝ こい線（こい色で ぬった広い所は、ふちだけ）と、形の ふち（こい線の無い絵：ながれぼし）
        var line = dark[i] ? !inner(sd, x, y, r) : body[i] && !inner(sb, x, y, e);
        d[i * 4] = line ? 176 : 255; d[i * 4 + 1] = line ? 158 : 252; d[i * 4 + 2] = line ? 134 : 243;
      }
      o.putImageData(im, 0, 0);
    }
    var drawn = null;                                                // { key, cv }：書体が入ったとき・同じ大きさのときは かき直さない
    function sketch() {
      var box = h('div', 'nk-pic nk-main nk-yet'), cv = h('canvas');
      box.appendChild(cv);
      return { el: box, draw: function () {
        var p = V.prep(cv), c = p.c, w = p.w, hh = p.h, k = hh / 300, off, o, A, B, key = cv.width + 'x' + cv.height;
        c.fillStyle = '#fffdf6'; c.fillRect(0, 0, w, hh);
        c.strokeStyle = '#d9cdb8'; c.lineWidth = 3 * k; c.lineCap = 'round'; c.setLineDash([2 * k, 10 * k]);
        c.beginPath(); c.moveTo(w * 0.04, hh * 0.9); c.quadraticCurveTo(w * 0.3, hh * 0.8, w * 0.96, hh * 0.92); c.stroke();
        c.beginPath(); c.arc(w * 0.88, hh * 0.18, 26 * k, 0, 7); c.stroke(); c.setLineDash([]);
        [[0.1, 0.16, 15], [0.24, 0.3, 10], [0.55, 0.12, 12]].forEach(function (q) { c.strokeStyle = '#d9cdb8'; c.lineWidth = 2.6 * k; V.starPath(c, w * q[0], hh * q[1], q[2] * k, q[2] * 0.5 * k, 0.2); c.stroke(); });
        if (!drawn || drawn.key !== key) try {
          A = KG.LauncherGames.look('zuba', profile); B = KG.LauncherGames.look('nobori', profile);
          off = doc.createElement('canvas'); off.width = cv.width; off.height = cv.height; o = off.getContext('2d'); o.scale(cv.width / w, cv.height / hh);
          if (B) B.chara(o, w * 0.76, hh * 0.5, 0.94 * k, 0.12);
          if (A) A.hero(o, w * 0.4, hh * 0.97, 1.04 * k, Math.PI + 0.7);
          pencil(o, off.width, off.height, Math.max(2, Math.round(3 * k * cv.width / w)));
          drawn = { key: key, cv: off };
        } catch (err) { drawn = null; }                              // 絵が無くても ことばは出る
        if (drawn) c.drawImage(drawn.cv, 0, 0, w, hh);
      } };
    }

    function page(dir) {
      var e = cur = pages[at] || blank(), left = h('div', 'nk-left'), right = h('div', 'nk-right'), parts = D.parts(e), pic = e.yet ? sketch() : scene(parts.main, 'nk-main'), sub = parts.sub && scene(parts.sub, 'nk-photo');
      var date = h('div', 'nk-date', V.dateText(e.d, false, true)), text = h('div', 'nk-text'), sheet = h('div', 'nk-sheet'), tray = h('div', 'nk-tray'), hint = h('div', 'nk-hint'), nav = h('div', 'nk-nav');
      if (e.d === U().dayKey(now)) date.insertBefore(h('b', '', T('today', grade)), date.firstChild);
      (e.yet ? [T('yet', grade), T('yet2', grade)] : D.lines(e, grade)).concat(['', '', '']).slice(0, 3).forEach(function (s) { var p = h('p', '', s); if (KG.LauncherDay.widthOf(s) > 19) p.className = 'nk-longline'; text.appendChild(p); });
      add(left, date, add(h('div', 'nk-frame'), pic.el), text);
      // シール：台紙（右）と、はった場所（左のページ）
      var ids = D.stickers(e), slots = {}, put = {};
      e.p = e.p.filter(function (x) { return ids.indexOf(x[0]) >= 0; });
      ids.forEach(function (id) {
        var s = h('div', 'nk-slot');
        slots[id] = s; tray.appendChild(s);
        sticker(id);
      });
      e.p.forEach(function (x) { place(x[0], x); });
      function tellHint() { var n = D.fresh(e); hint.textContent = T(n === ids.length ? 'hint0' : n ? 'hint1' : 'hint2', grade); hint.className = 'nk-hint' + (n ? ' nk-go' : ''); }
      tellHint();
      function sticker(id) {
        var el = h('div', 'nk-stick'), cv = Sc.sticker(id, profile, 128, { w: e.z && e.z.w, h: e.z && e.z.h, d: e.b && e.b.d });
        el.setAttribute('data-kg-act', 'stick-' + id.replace(/:/g, '-'));
        el.appendChild(cv); slots[id].appendChild(el);
        put[id] = el;
        drag(el, id);
        return el;
      }
      // はる：左のページの中の 0〜1000 の場所。x = [id, x, y, 向き]
      function place(id, x) {
        var el = put[id];
        left.appendChild(el);
        el.className = 'nk-stick nk-on';
        el.style.left = x[1] / 10 + '%'; el.style.top = x[2] / 10 + '%';
        el.style.transform = '';
        el.style.setProperty('--r', (x[3] || 0) + 'deg');
        slots[id].classList.add('nk-empty');
      }
      function home(id) {
        var el = put[id];
        e.p = e.p.filter(function (x) { return x[0] !== id; });
        slots[id].appendChild(el); slots[id].classList.remove('nk-empty');
        el.className = 'nk-stick'; el.style.left = el.style.top = el.style.transform = '';
        el.style.setProperty('--r', '0deg');
      }
      function drag(el, id) {
        var pid = null, sx = 0, sy = 0, moved = false, from = null;
        function down(ev) {
          if (pid != null || held || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
          ev.preventDefault(); ev.stopPropagation();
          pid = ev.pointerId; held = id; sx = ev.clientX; sy = ev.clientY; moved = false;
          from = el.getBoundingClientRect();
          try { el.setPointerCapture(pid); } catch (err) { /* 指を追えなくても、離した所で決まる */ }
          el.classList.add('nk-held');
        }
        function move(ev) {
          if (ev.pointerId !== pid) return;
          var dx = ev.clientX - sx, dy = ev.clientY - sy;
          if (!moved && Math.sqrt(dx * dx + dy * dy) < 9) return;
          if (!moved) { moved = true; sound('peel'); }
          el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)' + (el.parentNode === left ? ' translate(-50%,-50%)' : '') + ' scale(1.16)';
        }
        function up(ev) {
          if (ev.pointerId !== pid) return;
          var r = left.getBoundingClientRect(), cx = from.left + from.width / 2 + ev.clientX - sx, cy = from.top + from.height / 2 + ev.clientY - sy, was = el.parentNode === left, old = null;
          pid = null; held = null;
          el.classList.remove('nk-held');
          el.style.transform = '';
          if (!moved && ev.type === 'pointerup') {
            if (was) { hop(el); sound('boing'); return; }
            // 台紙のシールを ただ押したとき：絵の あいている所へ はる（引っぱり方を知らない子も はれる）
            var k = e.p.length, spot = [[130, 180], [870, 200], [140, 520], [860, 520], [500, 130], [320, 160], [690, 160], [640, 860], [830, 860]][k % 9];
            cx = r.left + r.width * spot[0] / 1000; cy = r.top + r.height * spot[1] / 1000;
          } else if (!moved) return;
          if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) { if (was) { home(id); if (e.yet) keepSeal(e); sound('back'); save(); tellHint(); } return; }
          e.p.forEach(function (x) { if (x[0] === id) old = x; });
          e.p = e.p.filter(function (x) { return x[0] !== id; });
          var x = [id, Math.round(V.clamp((cx - r.left) / r.width, 0.06, 0.94) * 1000), Math.round(V.clamp((cy - r.top) / r.height, 0.07, 0.93) * 1000), old ? old[3] : Math.round(Math.random() * 24 - 12)];
          e.p.push(x);
          place(id, x);
          el.classList.add('nk-stuck');
          sound('stick');
          setTimeout(function () { el.classList.remove('nk-stuck'); }, 420);
          if (typeof o.burst === 'function') o.burst(cx, cy);
          if (e.yet) keepSeal(e);
          save(); tellHint();
        }
        el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
        pageOffs.push(function () { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); });
      }
      // めくる
      var older = btn('nk-turn', 'page-old'), newer = btn('nk-turn nk-turn-r', 'page-new'), dots = h('div', 'nk-dots', pages.length > 1 ? (pages.length - at) + 'まいめ' : '');
      add(older, h('i'), h('span', '', T('older', grade))); add(newer, h('span', '', T('newer', grade)), h('i'));
      older.disabled = at >= pages.length - 1; newer.disabled = at <= 0;
      pageOffs.push(V.onTap(older, function () { if (at < pages.length - 1) turn(1); })); pageOffs.push(V.onTap(newer, function () { if (at > 0) turn(-1); }));
      if (ids.length <= 6) sheet.className += ' nk-few';
      add(sheet, hint, tray);
      if (pages.length > 1) add(nav, older, dots, newer);
      add(right, sub && sub.el, sheet, pages.length > 1 ? nav : null);
      right.className += sub ? ' nk-two' : '';
      bookEl.appendChild(add(h('div', 'nk-spread' + (dir ? dir > 0 ? ' nk-old' : ' nk-new' : '')), left, h('div', 'nk-ring'), right));
      paint = function () { pic.draw(); if (sub) sub.draw(); };
      redraw();
    }
    function turn(d) { if (held) return; at += d; sound('page'); clear(); page(d); }

    function show(id) {
      tab = id === 'table' && pages.length ? 'table' : 'nikki';
      clear();
      root.setAttribute('data-tab', tab);
      tb.table.style.display = pages.length ? '' : 'none';
      tb.nikki.classList.toggle('nk-on', tab === 'nikki'); tb.table.classList.toggle('nk-on', tab === 'table');
      if (tab === 'table') table(); else page(0);
    }
    show(o.tab);
    if (P && P.loadFonts) P.loadFonts(['KG Round', 'KG Pop']).then(redraw);
    var tm = 0;
    function resized() { clearTimeout(tm); tm = setTimeout(redraw, 60); }
    window.addEventListener('resize', resized);
    return {
      el: root,
      tab: function (id) { if (id != null) show(id); return tab; },
      destroy: function () { dead = true; clearTimeout(tm); clear(); offs.forEach(function (f) { f(); }); window.removeEventListener('resize', resized); if (root.parentNode) root.parentNode.removeChild(root); }
    };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = D;
})();
