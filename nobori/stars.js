/*
 * ほしのぼり — 星座さがし（空で見つける星座。図鑑の2まいめ）。DOM に依存しない（Node からも require できる）。絵は skyshow.js。
 *
 * 決まり（プレイテスト2周目で足した「1プレイに1つ、うそでない新しいこと」）：
 *   ・1プレイに1つ、空に星座の星がうかぶ。きれいに答えるたびに（しんそくなら 1.5 こぶん）星がともり、線がつながる。ぜんぶ ともると「◯◯ざ みつけた！」。
 *     ＝ 計算が星座を描く。待っているだけでは1つも ともらない。まちがえた・答えを見た問題では ともらない（消えもしない）
 *   ・まちがえずに つなぎ終わると 金の星座、まちがえた回は 銀の星座（銀は、あとの回で金にできる。すぐ打ち直した指すべりは のぞく）
 *   ・終わらなかった星は 次の回に持ちこす（やった計算が むだにならない）
 *   ・何問で つなぎ終わるかは、その子がいつも きれいに答えている数の STAR_SHARE（回のまん中〜後半に見つかる）。星の数の多い・少ないには よらない
 *   ・見つかる順番は、いまの季節の夜空に近く、有名なものから（オリオンざ・ふゆの だいさんかく…）。ぜんぶで 71 ＋ 金。1日3回で1か月では うまらない
 *
 *   NB.Stars.LIST / get(id)            → { id, kana, kanji, season, fame, note, pts:[{x,y}…]（−0.5〜0.5 に入る形）, edges:[[i,j]…]（星のともる順に つながる）, w, h }
 *   NB.Stars.arm(save, grade, now)     → この回の星座 { id, k（ともった分）, need, miss, done }。save.con に控える（途中のものがあれば つづき）
 *   NB.Stars.add(con, rank, clean, slip) → { lit（いま ともっている星の数）, from（前の数）, done（いま つなぎ終わった） }
 *   NB.Stars.lit(con)                  → { n, part }  ともっている星の数と、次の星の ともりかけ（0〜1）
 *   NB.Stars.found(save, con, day)     → { id, gold, first, up（銀→金） }  図鑑に入れる（1プレイの結果を保存するとき）
 *   NB.Stars.count(save) / golds(save) / next(save, now, not)
 *   保存（games.nobori）：stars { id: { d: はじめての日, g: 1＝金, n: 見つけた回数 } }, con { id, k, need, miss }, oks [直近5回の きれいに答えた数]
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var LIST = null, BY = {};
  function T() { return NB.Tune; }
  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }

  // 赤経・赤緯 → 平らな絵（まん中を向いた平射図法。東が左＝夜空を見上げた向き）。長いほうの辺を 1 にそろえる
  function project(list) {
    var D = Math.PI / 180, v = [0, 0, 0], pts, i, p, c;
    pts = list.map(function (q) {
      var a = q[0] * 15 * D, d = q[1] * D, r = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
      for (i = 0; i < 3; i++) v[i] += r[i];
      return r;
    });
    var len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
    for (i = 0; i < 3; i++) v[i] /= len;
    var rxy = Math.sqrt(v[0] * v[0] + v[1] * v[1]) || 1e-6;
    var east = [-v[1] / rxy, v[0] / rxy, 0], north = [-v[2] * v[0] / rxy, -v[2] * v[1] / rxy, rxy];
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    var out = pts.map(function (r) { c = 2 / (1 + dot(r, v)); return { x: -dot(r, east) * c, y: -dot(r, north) * c }; });
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (i = 0; i < out.length; i++) { p = out[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    var s = Math.max(x1 - x0, y1 - y0) || 1;
    out.forEach(function (q) { q.x = (q.x - (x0 + x1) / 2) / s; q.y = (q.y - (y0 + y1) / 2) / s; });
    return { pts: out, w: (x1 - x0) / s, h: (y1 - y0) / s };
  }

  function build() {
    if (LIST) return LIST;
    LIST = NB.StarData.map(function (r) {
      var pos = r[5].split(',').map(function (s) { return s.split(' ').map(Number); }), seen = {}, order = [], edges = [], pr = project(pos), ra = 0, i;
      r[6].split(',').forEach(function (s) {
        var a = s.split('-').map(Number), k;
        for (k = 0; k < a.length; k++) { if (!seen[a[k]]) { seen[a[k]] = true; order.push(a[k]); } if (k) edges.push([a[k - 1], a[k]]); }
      });
      // 星は、線をたどる順に ともる（番号をつけかえる）
      var at = {};
      order.forEach(function (o, k) { at[o] = k; });
      for (i = 0; i < pos.length; i++) ra += ((pos[i][0] - pos[0][0] + 36) % 24) - 12;          // 0 時をまたぐ星座でも まん中が合うように、1つ目の星との差でならす
      var c = { id: r[0], kana: r[1], kanji: r[2], season: r[3], fame: r[4], note: r[7] || '', ra: (pos[0][0] + ra / pos.length + 24) % 24,
        pts: order.map(function (o) { return pr.pts[o]; }), edges: edges.map(function (e) { return [at[e[0]], at[e[1]]]; }), w: pr.w, h: pr.h };
      BY[c.id] = c;
      return c;
    });
    return LIST;
  }
  function get(id) { build(); return BY[id] || null; }

  // その日の夜 9 時ごろ、南の空のまん中より少し東にある赤経（時。日本の真ん中あたり）。季節の空に近い星座から見つかるように
  function skyRa(now) {
    var d = new Date(now), doy = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 86400000;
    return (3.7 + 0.0657 * doy + 1.5) % 24;
  }
  function entry(save, id) { return save.stars && save.stars[id] ? save.stars[id] : null; }
  function count(save) { var n = 0, k; for (k in save.stars) if (save.stars[k] && get(k)) n++; return n; }
  function golds(save) { var n = 0, k; for (k in save.stars) if (save.stars[k] && save.stars[k].g && get(k)) n++; return n; }

  // つぎに空にうかぶ星座：まだ見つけていないもの → 銀のもの → （ぜんぶ金なら）いちばん会っていないもの。not = これはのぞく
  function next(save, now, not) {
    var ra = skyRa(now), best = null, bs = 1e9;
    build().forEach(function (c) {
      if (c.id === not) return;
      var e = entry(save, c.id), d = Math.abs(((c.ra - ra + 36) % 24) - 12);
      var s = (c.season >= 4 ? 5 : d) + c.fame * 3.2 + (!e ? 0 : !e.g ? 100 : 200 + 10 * num(e.n, 1));
      if (s < bs) { bs = s; best = c; }
    });
    return best;
  }

  // その子が、いつも きれいに答えている数（直近5回のまん中）。まだなら学年の仮の値
  function okUsual(save, grade) {
    var a = (save.oks || []).slice().sort(function (x, y) { return x - y; });
    return a.length ? a[a.length >> 1] : grade >= 4 ? T().STAR_OK0.g5 : T().STAR_OK0.g2;
  }
  function needOf(save, grade) { return Math.max(T().STAR_NEED[0], Math.min(T().STAR_NEED[1], Math.round(okUsual(save, grade) * T().STAR_SHARE))); }

  function arm(save, grade, now) {
    var c = save.con;
    if (c && get(c.id) && c.k > 0 && c.k < c.need) { c.done = false; return c; }           // 前の回の つづき
    var g = next(save, now);
    return (save.con = { id: g.id, k: 0, need: needOf(save, grade), miss: 0, done: false });
  }
  function lit(con) {
    var g = get(con.id), n = g ? g.pts.length : 1, f = Math.min(1, con.k / Math.max(1, con.need)) * n + 1e-6, k = Math.min(n, Math.floor(f));
    return { n: k, part: k >= n ? 0 : f - k };
  }
  function add(con, rank, clean, slip) {
    var a = lit(con).n, b;
    if (!con || con.done) return { lit: a, from: a, done: false };
    if (!clean) { if (!slip) con.miss++; return { lit: a, from: a, done: false }; }
    con.k = Math.min(con.need, con.k + (rank === 'S' ? T().STAR_S : 1));
    b = lit(con).n;
    if (con.k >= con.need) con.done = true;
    return { lit: b, from: a, done: con.done };
  }
  // 図鑑に入れる。day = はじめて会った日
  function found(save, con, day) {
    var s = save.stars, e = s[con.id], gold = con.miss === 0, r = { id: con.id, gold: gold, first: !e, up: !!e && gold && !e.g };
    if (!e) s[con.id] = { d: day, g: gold ? 1 : 0, n: 1 };
    else { e.n = num(e.n, 1) + 1; if (gold) e.g = 1; }
    save.con = null;
    return r;
  }

  function repair(g) {
    var k;
    if (!g.stars || typeof g.stars !== 'object' || Array.isArray(g.stars)) g.stars = {};
    for (k in g.stars) if (!g.stars[k] || typeof g.stars[k] !== 'object') delete g.stars[k];
    var c = g.con;
    if (c && (typeof c !== 'object' || typeof c.id !== 'string' || !(num(c.need, 0) > 0) || !(num(c.k, -1) >= 0))) g.con = null;
    else if (c) c.miss = Math.max(0, num(c.miss, 0));
    if (!Array.isArray(g.oks)) g.oks = [];
    g.oks = g.oks.filter(function (x) { return num(x, -1) >= 0; }).slice(-5);
  }

  NB.Stars = {
    get LIST() { return build(); },
    get: get, arm: arm, add: add, lit: lit, found: found, count: count, golds: golds, next: next, repair: repair, needOf: needOf, skyRa: skyRa,
  };
  if (typeof module !== 'undefined' && module.exports) { if (!NB.StarData) require('./stardata.js'); module.exports = NB.Stars; }
})();
