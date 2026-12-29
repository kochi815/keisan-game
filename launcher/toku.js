/*
 * 小5のホームの下の段：左＝じっくり特訓（時計なし・15問）、右＝タイムアタックと 本番 10問。どれも ほしのぼりへ そのまま入る。
 *   KG.LauncherToku.keep(profile)            特訓した日の控えを進める（遊んだ記録 sessions から。変わったら true。保存は呼んだ側）
 *   KG.LauncherToku.plan(profile, m, now)    いまの様子 → { list: [{ id, name, done, rec, grow（のびしろの札。rec の1つだけ） }], days（特訓した日の合計）, rank（下）, today（きょう特訓したか）, hon, near }
 *   KG.LauncherToku.rankOf(days)             特訓の級 → { i（0〜15）, name（「9級」）, next（つぎの名前。名人なら ''）, on, slots（いまの級の丸：ついた数・ぜんぶの数）, left（あと何日） }
 *   KG.LauncherToku.rankUp(profile, now)     前に見せたときより級が上がっていれば その名前（1回だけ）。無ければ ''
 *   KG.LauncherToku.panel(profile, m, now, go)   画面の部品。go(url, el) ＝ 入る
 *
 * 保存（profile.games.launcher.toku）：{ t: どこまで数えたか（時刻）, days: [特訓した日…（古い順）], n: { 組: 回数 }, last: { 組: さいごの日 }, rec: { k: 日, id: 組 }, rk: さいごに見せた級 }
 *
 * ここで決めたこと:
 * - 「下半分が問題集の目次」と言われた（青いボタンが6つ同じ強さで並び、赤い「弱点」が3つ、スタンプの丸が10こ）。強い色は3つだけ：金色の「今日のおすすめ」1つ・タイムアタック・本番。
 *   ほかの特訓5つは、わくだけの静かなボタン（押せば そのまま入れるのは同じ。1タップふやさない）。
 * - おすすめ ＝ 弱点の計算が入っている組を、弱点の一覧（ノートの「今の弱点」と同じ並び）の上から。弱点が無ければ、しばらくやっていない組。今日やった組は ✓ になり、つぎの組へ移る。はじめの日は分数から（受験で いちばん止まる所）。
 * - 「弱点」の赤い札は やめた。弱点から選んだおすすめにだけ、みどりの「のびしろ」を1つ。
 * - 特訓した日の数で「特訓の級」が上がる（10級 → 1級 → 初段…五段 → 名人）。スタンプの丸は、つぎの級までのぶんだけ（はじめは3日で1つ上がる）。「丸が10こ ならんでいるだけで、何のためか書いていない」。
 *   正答率では決めない：おそい子も、やった日のぶん かならず進む。休んでも下がらない・つづけて何日、とも言わない。
 * - タイムアタックには、いちばん惜しい種目の「あと0.78秒で虹！」（NB.Drill.near。無ければ説明の1行）。押すと その種目の「よーい」がすぐ出る（?go=ta:<種目の id>。無ければ ?go=ta ＝ 種目の一覧）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var K = (KG.LauncherToku = {});
  var ORDER = ['frac', 'inv', 'ratio', 'pi', 'trick', 'dec'];
  var STEP = [3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 7, 7, 7, 7, 7];          // つぎの級まで 何日か（10級 → 9級 は 3日、1級 → 初段 は 6日＝合わせて45日）
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function U() { return KG.Growth.util; }
  function T(key, vars) { return KG.LauncherText.t(key, 5, vars); }

  function book(profile) {
    var g = isObj(profile.games) && isObj(profile.games.launcher) ? profile.games.launcher.toku : null, o = { t: 0, days: [], n: {}, last: {}, rec: null };
    if (!isObj(g)) return o;
    o.t = g.t > 0 ? g.t : 0;
    o.days = (Array.isArray(g.days) ? g.days : []).filter(function (d) { return !isNaN(U().keyNum(d)); });
    if (isObj(g.n)) o.n = g.n;
    if (isObj(g.last)) o.last = g.last;
    if (isObj(g.rec) && typeof g.rec.k === 'string') o.rec = g.rec;
    if (g.rk >= 0) o.rk = g.rk | 0;
    return o;
  }
  K.keep = function (profile) {
    var b = book(profile), top = b.t, any = false, d = KG.Store.game(profile, 'launcher', {});
    (Array.isArray(profile.sessions) ? profile.sessions : []).forEach(function (s) {
      if (!isObj(s) || s.mode !== 'toku' || !(s.t > b.t) || !(s.n >= 5)) return;      // すぐ やめた回は数えない
      var k = U().dayKey(s.t), id = String(s.toku || '');
      any = true; top = Math.max(top, s.t);
      if (b.days.indexOf(k) < 0) b.days.push(k);
      if (id) { b.n[id] = (b.n[id] | 0) + 1; if (!b.last[id] || b.last[id] < k) b.last[id] = k; }
    });
    if (!any) return false;
    b.t = top; b.days.sort(); b.days = b.days.slice(-400);
    d.toku = b;
    return true;
  };

  function rankName(i) { return i < 10 ? T('rank', { n: 10 - i }) : i < 15 ? T('rankDan', { n: T('rankNum').charAt(i - 10) }) : T('rankTop'); }
  K.rankOf = function (days) {
    var i = 0, n = Math.max(0, days | 0);
    while (i < STEP.length && n >= STEP[i]) { n -= STEP[i]; i++; }
    return i >= STEP.length ? { i: i, name: rankName(i), next: '', on: 0, slots: 0, left: 0 } : { i: i, name: rankName(i), next: rankName(i + 1), on: n, slots: STEP[i], left: STEP[i] - n };
  };
  K.rankUp = function (profile) {
    var b = book(profile), r = K.rankOf(b.days.length), was = b.rk, d;
    if (was === r.i) return '';
    d = KG.Store.game(profile, 'launcher', {}); d.toku = b; b.rk = r.i; KG.Store.saveSoon(profile);
    return was >= 0 && r.i > was ? r.name : '';                      // 前の版の保存（級が無かった）では、だまって始める
  };

  K.plan = function (profile, m, now) {
    var G = KG.LauncherGames, b = book(profile), key = U().dayKey(now), list = G.toku(profile.grade), weak = [], order, rec;
    m.weakSkills.forEach(function (s) { var id = G.tokuOf(s.id, profile.grade); if (id && weak.indexOf(id) < 0) weak.push(id); });
    function has(id) { return list.some(function (g) { return g.id === id; }); }
    function done(id) { return b.last[id] === key; }
    order = weak.concat(list.map(function (g) { return g.id; }).filter(function (id) { return weak.indexOf(id) < 0; }).sort(function (p, q) {
      var a = b.last[p] || '', c = b.last[q] || '', i = ORDER.indexOf(p), j = ORDER.indexOf(q);
      return a < c ? -1 : a > c ? 1 : (i < 0 ? 9 : i) - (j < 0 ? 9 : j);
    })).filter(has);
    // 今日のおすすめは、やるまで動かさない（ふつうの回で弱点の並びが入れかわっても、同じ日は同じ）
    if (b.rec && b.rec.k === key && has(b.rec.id) && !done(b.rec.id) && !(m.totals.days <= 1 && weak.length)) rec = b.rec.id;
    else rec = order.filter(function (id) { return !done(id); })[0] || '';
    return { rec: rec, days: b.days.length, rank: K.rankOf(b.days.length), today: b.days.indexOf(key) >= 0, hon: KG.Growth.honban(profile), near: G.near(profile),
      list: list.map(function (g) { return { id: g.id, name: g.name, done: done(g.id), rec: g.id === rec, grow: g.id === rec && weak.indexOf(g.id) >= 0 }; }) };
  };
  K.setRec = function (profile, id, now) { var d = KG.Store.game(profile, 'launcher', {}), k = U().dayKey(now); if (isObj(d.toku) && isObj(d.toku.rec) && d.toku.rec.k === k && d.toku.rec.id === id) return false; d.toku = book(profile); d.toku.rec = { k: k, id: id }; return true; };

  function sec(ms) { return (ms / 1000).toFixed(2); }
  K.panel = function (profile, m, now, go) {
    var q = K.plan(profile, m, now), P = KG.Platform, Art = KG.LauncherArt, hero;
    if (!q.list.length) return null;
    if (K.setRec(profile, q.rec, now)) KG.Store.saveSoon(profile);
    function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function goBtn(cls, act, url) { var b = h('button', cls); b.type = 'button'; b.setAttribute('data-kg-act', act); P.onTap(b, function () { go('nobori/index.html?go=' + url, b); }, { sound: false }); return b; }
    var box = h('div', 'lc-tk'), left = h('div', 'lc-tk-l'), right = h('div', 'lc-tk-r'), head = h('div', 'lc-tk-h'), grid = h('div', 'lc-tk-g'), r = q.rank, rk = h('div', 'lc-tk-rank'), dots = h('span', 'lc-tk-dots'), i, c;
    head.appendChild(h('b', '', T('quickT'))); head.appendChild(h('span', 'lc-tk-free', T('quickSub')));
    // 今日のおすすめ（1つだけ金色）→ ほかの組 → 特訓の級
    hero = q.list.filter(function (g) { return g.rec; })[0] || q.list[0];
    [hero].concat(q.list.filter(function (g) { return g !== hero; })).forEach(function (g) {
      var top = g === hero, b = goBtn(top ? 'lc-tk-hero' + (g.rec ? '' : ' lc-did') : 'lc-tk-b' + (g.done ? ' lc-did' : ''), 'toku-' + g.id, 'toku:' + g.id);
      if (top) b.appendChild(h('small', '', T(g.rec ? 'quickRec' : 'quickT')));
      b.appendChild(h('b', top && KG.LauncherDay.widthOf(g.name) > 4.4 ? 'lc-long' : '', g.name));      // 「小数・整数」は、金色の札の はばに入る大きさで
      if (g.grow) b.appendChild(h('em', '', T('quickGrow')));
      grid.appendChild(b);
    });
    for (i = 0; i < r.slots; i++) { c = h('i', i < r.on ? 'lc-on' : ''); if (q.today && i === r.on - 1) c.className += ' lc-now'; dots.appendChild(c); }
    rk.appendChild(h('b', '', r.name));
    if (r.next) { c = h('span', 'lc-tk-to'); c.appendChild(dots); c.appendChild(h('small', '', T('rankLeft', { n: r.left, r: r.next }))); rk.appendChild(c); } else rk.appendChild(h('small', '', T('rankMax', { n: q.days })));
    head.appendChild(rk);
    left.appendChild(head); left.appendChild(grid);
    // タイムアタックと本番
    var ta = goBtn('lc-tk-t lc-tk-ta', 'drill-go', 'ta' + (q.near ? ':' + q.near.id : '')), hon = goBtn('lc-tk-t lc-tk-hon', 'honban-go', 'honban'), t1 = h('span'), t2 = h('span'), name;
    c = h('canvas'); Art.icon(c, 'medal', q.near && q.near.medal !== 'rainbow' ? { bronze: '#e08a4a', silver: '#b8c4de', gold: '#ffc93c', kiwami: '#ff6ac0' }[q.near.medal] || '#ffc93c' : 'rainbow'); ta.appendChild(c);
    name = h('b', '', T('quickTa')); t1.appendChild(name);
    if (q.near) {
      ta.className += ' lc-near';
      name.appendChild(h('i', '', q.near.name));
      c = h('strong', '', T('quickTaNear', { t: sec(q.near.left), m: T('taMedal.' + q.near.medal) })); c.appendChild(h('small', '', T('quickTaBest', { t: sec(q.near.best) }))); t1.appendChild(c);
    } else t1.appendChild(h('small', '', T('quickTaSub')));
    ta.appendChild(t1);
    c = h('canvas'); Art.icon(c, 'paper', '#1f8a86'); hon.appendChild(c);
    name = h('b', '', T('quickHon')); t2.appendChild(name);
    if (q.hon) name.appendChild(h('i', '', T('quickHonBest', { n: q.hon.best, of: q.hon.of })));
    t2.appendChild(h('small', '', T('quickHonSub')));
    hon.appendChild(t2);
    right.appendChild(ta); right.appendChild(hon);
    box.appendChild(left); box.appendChild(right);
    return box;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = K;
})();
