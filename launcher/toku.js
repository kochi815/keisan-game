/*
 * 小5のホームの「じっくり特訓（時計なし・15問）」と「力だめし」（本番 10問・タイムアタック）。どれも ほしのぼりへ そのまま入る。
 *   KG.LauncherToku.keep(profile)            特訓した日の控えを進める（遊んだ記録 sessions から。変わったら true。保存は呼んだ側）
 *   KG.LauncherToku.plan(profile, m, now)    いまの様子 → { list: [{ id, name, weak, done, rec }], days（特訓した日の合計）, card（いま何枚目）, marks（いまのカードの日付。10まで）, hon }
 *   KG.LauncherToku.panel(profile, m, now, go)   画面の部品。go(url, el) ＝ 入る
 *
 * 保存（profile.games.launcher.toku）：{ t: どこまで数えたか（時刻）, days: [特訓した日…（古い順）], n: { 組: 回数 }, last: { 組: さいごの日 }, rec: { k: 日, id: 組 } }
 *
 * ここで決めたこと:
 * - 見出しに「時計なし・15問」と書く。計算が おそくて自信のない子に いちばん合うのに、小さいボタンで、時計が無いことも書いていなかった（知らないまま大きいカードを押して、時計で いやになる）。
 * - 金色は「今日のおすすめ」の1つだけ（前はタイムアタックが金色だった）。おすすめ ＝ 弱点の計算が入っている組を、弱点の一覧（ノートの「今の弱点」と同じ並び）の上から。
 *   弱点が無ければ、しばらくやっていない組。今日やった組には「今日 完了」を付けて、つぎの組へ移る。はじめの日は分数から（受験で いちばん止まる所）。
 * - 弱点の印は、多くても3つの組まで（ぜんぶに付くと、どれからやればよいか分からない）。
 * - 特訓した日のスタンプ：カードは10こ。10こ たまると つぎのカードへ（見出しの「特訓した日 ◯日」は へらない）。休んだ日は見せない（つづけて何日、とも言わない）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var K = (KG.LauncherToku = {});
  var SLOTS = 10, WEAK_MAX = 3, ORDER = ['frac', 'rev', 'ratio', 'pi', 'trick', 'dec'];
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

  K.plan = function (profile, m, now) {
    var G = KG.LauncherGames, b = book(profile), key = U().dayKey(now), list = G.toku(profile.grade), weak = [], order, rec, n = b.days.length;
    m.weakSkills.forEach(function (s) { var id = G.tokuOf(s.id, profile.grade); if (id && weak.indexOf(id) < 0) weak.push(id); });
    var sure = [];
    m.weakSkills.forEach(function (s) { var id = !s.few && G.tokuOf(s.id, profile.grade); if (id && sure.indexOf(id) < 0) sure.push(id); });
    function has(id) { return list.some(function (g) { return g.id === id; }); }
    function done(id) { return b.last[id] === key; }
    order = weak.concat(list.map(function (g) { return g.id; }).filter(function (id) { return weak.indexOf(id) < 0; }).sort(function (p, q) {
      var a = b.last[p] || '', c = b.last[q] || '', i = ORDER.indexOf(p), j = ORDER.indexOf(q);
      return a < c ? -1 : a > c ? 1 : (i < 0 ? 9 : i) - (j < 0 ? 9 : j);
    })).filter(has);
    // 今日のおすすめは、やるまで動かさない（ふつうの回で弱点の並びが入れかわっても、同じ日は同じ）
    if (b.rec && b.rec.k === key && has(b.rec.id) && !done(b.rec.id) && !(m.totals.days <= 1 && weak.length)) rec = b.rec.id;
    else rec = order.filter(function (id) { return !done(id); })[0] || '';
    return { rec: rec, days: n, card: Math.max(1, Math.ceil(n / SLOTS)), marks: b.days.slice(n ? (Math.ceil(n / SLOTS) - 1) * SLOTS : 0), slots: SLOTS, hon: KG.Growth.honban(profile),
      list: list.map(function (g) { return { id: g.id, name: g.name, weak: sure.indexOf(g.id) >= 0 && sure.indexOf(g.id) < WEAK_MAX, done: done(g.id), rec: g.id === rec }; }) };
  };
  K.setRec = function (profile, id, now) { var d = KG.Store.game(profile, 'launcher', {}), k = U().dayKey(now); if (isObj(d.toku) && isObj(d.toku.rec) && d.toku.rec.k === k && d.toku.rec.id === id) return false; d.toku = book(profile); d.toku.rec = { k: k, id: id }; return true; };

  K.panel = function (profile, m, now, go) {
    var q = K.plan(profile, m, now), P = KG.Platform;
    if (!q.list.length) return null;
    if (K.setRec(profile, q.rec, now)) KG.Store.saveSoon(profile);
    function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function goBtn(cls, act, url) { var b = h('button', cls); b.type = 'button'; b.setAttribute('data-kg-act', act); P.onTap(b, function () { go('nobori/index.html?go=' + url, b); }, { sound: false }); return b; }
    var box = h('div', 'lc-tk'), left = h('div', 'lc-tk-l'), right = h('div', 'lc-tk-r'), head = h('div', 'lc-tk-h'), grid = h('div', 'lc-tk-g'), card = h('div', 'lc-tk-card'), i, c;
    head.appendChild(h('b', '', T('quickT'))); head.appendChild(h('span', 'lc-tk-free', T('quickSub')));
    // スタンプ
    card.appendChild(h('span', '', T(q.days ? 'quickDays' : 'quickDays0', { n: q.days })));
    for (i = 0; i < q.slots; i++) {
      c = h('i', q.marks[i] ? 'lc-on' : '');
      if (q.marks[i] === U().dayKey(now)) c.className += ' lc-now';
      card.appendChild(c);
    }
    head.appendChild(card);
    q.list.forEach(function (g) {
      var b = goBtn('lc-tk-b' + (g.rec ? ' lc-rec' : '') + (g.done ? ' lc-did' : ''), 'toku-' + g.id, 'toku:' + g.id);
      b.appendChild(h('b', '', g.name));
      if (g.done) b.appendChild(h('small', 'lc-tk-did', T('quickDone')));
      else if (g.weak) b.appendChild(h('small', 'lc-tk-weak', T('quickWeak')));
      if (g.rec) b.appendChild(h('em', '', T('quickRec')));
      grid.appendChild(b);
    });
    if (q.list.length <= 5) grid.className += ' lc-five';
    left.appendChild(head); left.appendChild(grid);
    right.appendChild(h('div', 'lc-tk-h', T('quickTest')));
    var hon = goBtn('lc-tk-t', 'honban-go', 'honban'), ta = goBtn('lc-tk-t', 'drill-go', 'ta');
    hon.appendChild(h('b', '', T('quickHon'))); hon.appendChild(h('small', '', q.hon ? T('quickHonBest', { n: q.hon.best, of: q.hon.of }) : T('quickHonSub')));
    ta.appendChild(h('b', '', T('quickTa'))); ta.appendChild(h('small', '', T('quickTaSub')));
    right.appendChild(hon); right.appendChild(ta);
    box.appendChild(left); box.appendChild(right);
    return box;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = K;
})();
