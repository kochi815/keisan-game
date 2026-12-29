/*
 * ほしのぼり — かざり（着せかえ）。22こ。絵と、もらう順番の決まり。DOM・ほかの art*.js に たよらない（ランチャーは、これだけを読めば描ける）。
 * 付ける所は3つ：head（あたま）・neck（くび）・tail（とんだ あと）。1か所に1つ。9人の だれにでも付く（顔のない のりもの にも）。
 *
 *   NB.Deco.LIST                            → [{ id, slot, name:[小2, 小5] }]
 *   NB.Deco.name(id, grade) / get(id)
 *   NB.Deco.draw(ctx, chara, on, o)         かざりを描く。on ＝ { neck, head, tail }（id か なし）。
 *        o ＝ { x, y（その子の足もと。artchara.js の ax・ay の点）, k（倍率。1 ＝ artchara の絵の px）, layer:'back'（体の うしろ）|'front'（体の まえ。省くと front）,
 *               pose（省くと 'up'）, t（秒。ゆれ。省くと止まった絵）, live（true ＝ 控えを写さず 線から描く。大きく見せる所）, still（false ＝ とんだ あとの絵を back に描かない。ゲームの中では、尾として動かすので） }
 *   NB.Deco.icon(id)                        → 1まいの絵（canvas。.w ＝ .h ＝ 96）
 *   NB.Deco.wave(ctx, id, x, y, k, t) → 立っている子の うしろで ゆれる とんだ あと
 *   NB.Deco.trail(ctx, id, pts, n, u, gear, t, ribbon) → とんだ あと（renderchara.js の尾の節 pts にそって描く）。戻り値 true ＝ いつもの尾は描かなくてよい
 *   NB.Deco.bit(id, i)                     → とんだ あとの1つぶ（canvas 36×36。つぶの無いものは null）
 *   NB.Deco.cloth(on)                       → 首のマフラーの色 [地, しま, もよう] か null（尾を、同じ布で ながす）
 *
 *   もらう決まり（保存 profile.games.nobori.deco ＝ { own:{ id: もらった時刻 }, on:{ neck, head, tail }, pt（たまった星）, d0（はじめて もらった日）, sure（つぎの1回で かならず もらえる） }）：
 *     1回とぶと星2つ、分かれ道の宝（星の かけら）は1こで星1つ。はじめの日と はじめの3こは 星2つ（＝1回）で1こ、そのあとは 5〜8つ（2〜4回。かけらがあれば もっと早い。1日3回で 2週間半ほど もつ）。
 *   NB.Deco.next(save, grade)               → つぎに もらえるもの { id, slot, name, left（あと何回とべば もらえるか）, pt, need } | null（ぜんぶ もらった）
 *   NB.Deco.earn(save, grade, o)            → 1回とんだ。o ＝ { own（自分で解いた数）, kakera, now, day } → もらった id | null（もらったら、すぐ付ける。1回に1つまで）
 *   NB.Deco.wear(save, id)                  付ける・はずす（付けている物を もう一度なら はずす）
 *   NB.Deco.repair(save)
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var INK = '#27336e', PI = Math.PI, TAU = PI * 2;

  // ---------------------------------------------------------------- 一覧ともらう順
  var LIST = [
    { id: 'ribbonh', slot: 'head', name: ['あたまの リボン', '頭のリボン'] },
    { id: 'straw', slot: 'head', name: ['むぎわらぼうし', '麦わらぼうし'] },
    { id: 'magic', slot: 'head', name: ['まほうの ぼうし', '魔法のぼうし'] },
    { id: 'hoshimimi', slot: 'head', name: ['星の ぴょこぴょこ', '星のカチューシャ'] },
    { id: 'hanakan', slot: 'head', name: ['花の かんむり', '花のかんむり'] },
    { id: 'goggle', slot: 'head', name: ['ひこうゴーグル', '飛行ゴーグル'] },
    { id: 'phones', slot: 'head', name: ['ヘッドホン', 'ヘッドホン'] },
    { id: 'kaizoku', slot: 'head', name: ['かいぞくの ぼうし', '海賊のぼうし'] },
    { id: 'crown', slot: 'head', name: ['星の かんむり', '星の王冠'] },
    { id: 'ribbon', slot: 'neck', name: ['大きな リボン', '大きなリボン'] },
    { id: 'shima', slot: 'neck', name: ['しましま マフラー', 'しまのマフラー'] },
    { id: 'hanawa', slot: 'neck', name: ['花の 首かざり', '花の首かざり'] },
    { id: 'medal', slot: 'neck', name: ['星の メダル', '星のメダル'] },
    { id: 'mant', slot: 'neck', name: ['ヒーローマント', 'ヒーローマント'] },
    { id: 'yozora', slot: 'neck', name: ['夜空の マフラー', '夜空のマフラー'] },
    { id: 'heart', slot: 'tail', name: ['ハートの あと', 'ハートの光'] },
    { id: 'ashiato', slot: 'tail', name: ['星の あしあと', '星の足あと'] },
    { id: 'sakura', slot: 'tail', name: ['さくら ふぶき', '桜ふぶき'] },
    { id: 'niji', slot: 'tail', name: ['にじの あと', 'にじの光'] },
    { id: 'onpu', slot: 'tail', name: ['おんぷの あと', '音ぷの光'] },
    { id: 'inazuma', slot: 'tail', name: ['いなずまの あと', 'いなずまの光'] },
    { id: 'kinboshi', slot: 'tail', name: ['金の ながれ星', '金の流れ星'] },
  ];
  var BY = {};
  LIST.forEach(function (e) { BY[e.id] = e; });
  // もらう順：付ける所が毎回かわるように。小2は かわいい物、小5は かっこいい物から
  var ORDER = {
    lo: ['ribbonh', 'heart', 'shima', 'straw', 'ashiato', 'ribbon', 'magic', 'sakura', 'hanawa', 'hoshimimi', 'niji', 'medal', 'hanakan', 'mant', 'onpu', 'goggle', 'yozora', 'phones', 'inazuma', 'kaizoku', 'crown', 'kinboshi'],
    hi: ['yozora', 'goggle', 'inazuma', 'mant', 'phones', 'ashiato', 'kaizoku', 'medal', 'niji', 'magic', 'shima', 'onpu', 'crown', 'kinboshi', 'straw', 'sakura', 'hoshimimi', 'ribbon', 'hanakan', 'heart', 'hanawa', 'ribbonh'],
  };
  var FLY = 2, FIRST = 2, NEED = [5, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7, 7, 7, 8, 8, 8, 8, 8, 8], OWN_MIN = 5;      // OWN_MIN ＝ 自分で解いた問題が これより少ない回（写すだけ・すぐ終わった）では、星は たまらない

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function repair(g) {
    var d = g.deco = obj(g.deco), k;
    d.own = obj(d.own); d.on = obj(d.on);
    for (k in d.own) if (!BY[k]) delete d.own[k];
    ['neck', 'head', 'tail'].forEach(function (s) { var id = d.on[s]; if (id && (!BY[id] || BY[id].slot !== s || !d.own[id])) d.on[s] = ''; });
    d.pt = Math.max(0, Math.floor(num(d.pt, 0)));
    if (typeof d.d0 !== 'string') d.d0 = '';
    d.sure = d.sure === true;
    return d;
  }
  function count(d) { return Object.keys(d.own).length; }
  function order(grade) { return grade >= 4 ? ORDER.hi : ORDER.lo; }
  function needOf(d, day) { var n = count(d); return n < 3 || (d.d0 && day && d.d0 === day) ? FIRST : NEED[Math.min(NEED.length - 1, n - 3)]; }
  function today() { var x = new Date(Date.now() - 3 * 3600000); return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2); }
  function next(save, grade, day) {
    var d = repair(save), id = order(grade).filter(function (x) { return !d.own[x]; })[0], need;
    if (!id) return null;
    need = needOf(d, day || today());
    return { id: id, slot: BY[id].slot, name: name(id, grade), left: d.sure ? 1 : Math.max(1, Math.ceil((need - d.pt) / FLY)), pt: Math.min(d.pt, need), need: need };
  }
  function earn(save, grade, o) {
    var d = repair(save), day = o.day || today(), nx, id;
    if (num(o.own, 0) < OWN_MIN) return null;
    if (!d.d0) d.d0 = day;
    nx = next(save, grade, day);
    if (!nx) return null;
    d.pt += FLY + Math.max(0, num(o.kakera, 0));
    if (d.pt < nx.need && !d.sure) { nx = next(save, grade, day); d.sure = nx.left <= 1; return null; }
    id = nx.id;
    d.own[id] = o.now || Date.now();
    d.on[BY[id].slot] = id;
    // あまった星は つぎへ。ただし、つぎの1回は かならず とぶ（続けて2つは出さない）
    d.pt = Math.max(0, Math.min(d.pt - nx.need, needOf(d, day) - FLY));
    d.sure = false;
    nx = next(save, grade, day);
    d.sure = !!nx && nx.left <= 1;                         // 「つぎの 1回で もらえる！」と言ったら、日がかわっても かならず
    return id;
  }
  function wear(save, id) {
    var d = repair(save), e = BY[id];
    if (!e || !d.own[id]) return false;
    d.on[e.slot] = d.on[e.slot] === id ? '' : id;
    return true;
  }
  function off(save, slot) { repair(save).on[slot] = ''; }
  function name(id, grade) { return BY[id] ? BY[id].name[grade >= 4 ? 1 : 0] : ''; }

  // ---------------------------------------------------------------- 描く道具
  function ell(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, TAU); }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function starP(g, cx, cy, R, r, rot) { var i, a, q; g.beginPath(); for (i = 0; i < 10; i++) { a = (rot == null ? -PI / 2 : rot) + i * PI / 5; q = i % 2 ? r : R; if (i) g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); else g.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } g.closePath(); }
  function E(x, y, rx, ry, rot) { return function (g) { ell(g, x, y, rx, ry, rot); }; }
  function P(fill, path) { return { fill: fill, path: path }; }
  // ぜんぶを太い線でなぞってから塗る（重なった所の線が消えて、外がわだけ ふちどりになる。art.js と同じ決まり）
  function outlined(g, parts, lw) {
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = lw * 2;
    parts.forEach(function (p) { p.path(g); g.stroke(); });
    parts.forEach(function (p) { p.path(g); g.fillStyle = p.fill; g.fill(); });
  }
  function fill(g, c, path) { g.fillStyle = c; path(g); g.fill(); }
  function star(g, x, y, R, c, rot) { starP(g, x, y, R, R * 0.5, rot); g.lineJoin = 'round'; g.lineWidth = R * 0.62; g.strokeStyle = INK; g.stroke(); g.lineWidth = R * 0.2; g.strokeStyle = c; g.stroke(); g.fillStyle = c; g.fill(); g.fillStyle = 'rgba(255,255,255,0.65)'; ell(g, x - R * 0.24, y - R * 0.3, R * 0.2, R * 0.12, -0.6); g.fill(); }
  function flower(g, x, y, r, c, mid, line) {
    var i, a, ps = [];
    for (i = 0; i < 5; i++) { a = i * TAU / 5 - PI / 2; ps.push(P(c, E(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.5, r * 0.5))); }
    if (line) outlined(g, ps, line); else ps.forEach(function (p) { fill(g, p.fill, p.path); });
    fill(g, mid, E(x, y, r * 0.36, r * 0.36));
  }
  function heartP(x, y, s) { return function (g) { g.beginPath(); g.moveTo(x, y + s); g.bezierCurveTo(x - s * 1.5, y - s * 0.1, x - s * 0.9, y - s * 1.05, x, y - s * 0.35); g.bezierCurveTo(x + s * 0.9, y - s * 1.05, x + s * 1.5, y - s * 0.1, x, y + s); g.closePath(); }; }
  // ちょうむすび（リボン）。s ＝ 大きさ、w ＝ ゆれ
  function bow(g, s, c, c2, w, tails) {
    function loop(d) { return function (g) { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(d * 8 * s, -17 * s, d * 29 * s, (-19 + w * 2) * s, d * 30 * s, (-2 + w * 2) * s); g.bezierCurveTo(d * 30 * s, (12 + w * 2) * s, d * 12 * s, 12 * s, 0, 0); g.closePath(); }; }
    function end(d) { return function (g) { g.beginPath(); g.moveTo(d * 2 * s, 2 * s); g.quadraticCurveTo(d * 10 * s, 12 * s, d * (13 + w) * s, 27 * s); g.lineTo(d * (8.5 + w) * s, 24.5 * s); g.lineTo(d * (3 + w) * s, 28 * s); g.quadraticCurveTo(d * 3 * s, 14 * s, 0, 3 * s); g.closePath(); }; }
    outlined(g, (tails ? [P(c2, end(-1)), P(c2, end(1))] : []).concat([P(c, loop(-1)), P(c, loop(1)), P(c, E(0, 0, 7 * s, 7.4 * s))]), 2.4);
    [-1, 1].forEach(function (d) { fill(g, c2, function (g) { g.beginPath(); g.moveTo(d * 3 * s, 0); g.quadraticCurveTo(d * 13 * s, -7 * s, d * 21 * s, -3 * s); g.quadraticCurveTo(d * 13 * s, 3 * s, d * 3 * s, 0); g.closePath(); }); fill(g, 'rgba(255,255,255,0.55)', E(d * 19 * s, -10 * s, 5 * s, 2.4 * s, d * 0.35)); });
    fill(g, c2, E(0, 1.4 * s, 5 * s, 4.6 * s)); fill(g, c, E(0, -0.6 * s, 5 * s, 4.4 * s)); fill(g, 'rgba(255,255,255,0.6)', E(-1.6 * s, -2.4 * s, 2 * s, 1.2 * s));
  }

  // ---------------------------------------------------------------- 絵。原点 ＝ 頭の てっぺん（head）・首のまん中（neck）。大きさは うさぎ・ねこの頭（よこ はば 60）に合わせる
  // band ＝ おでこに巻くもの（原点が おでこ）
  var HEAD = {
    ribbonh: function (g, q) { g.translate(15, 3); g.rotate(0.32); bow(g, 0.82, '#ff6fa5', '#d8407c', q.w, false); },
    straw: function (g) {
      outlined(g, [P('#f3cf7a', function (g) { ell(g, 0, 6, 38, 9.5); }), P('#f3cf7a', function (g) { g.beginPath(); g.moveTo(-21, 5); g.bezierCurveTo(-22, -22, 22, -22, 21, 5); g.closePath(); })], 2.6);
      fill(g, '#ff6b7d', function (g) { g.beginPath(); g.moveTo(-21.2, -2); g.quadraticCurveTo(0, 5, 21.2, -2); g.lineTo(21, 5); g.quadraticCurveTo(0, 12, -21, 5); g.closePath(); });
      g.strokeStyle = 'rgba(176,120,30,0.6)'; g.lineWidth = 1.6; g.lineCap = 'round';
      [-12, -4, 4, 12].forEach(function (x) { g.beginPath(); g.moveTo(x, -13 + Math.abs(x) * 0.16); g.lineTo(x * 1.2, -4 + Math.abs(x) * 0.02); g.stroke(); });
      g.beginPath(); g.ellipse(0, 6, 30, 6.4, 0, 0.35, PI - 0.35); g.stroke();
      fill(g, 'rgba(255,255,255,0.55)', E(-9, -10, 6, 2.6, -0.5));
      flower(g, 17, 0, 8.4, '#ffffff', '#ffc928', 2);
    },
    magic: function (g, q) {
      outlined(g, [P('#5b46c8', function (g) { ell(g, 0, 5, 36, 8.6); }), P('#6d57e0', function (g) { g.beginPath(); g.moveTo(-20, 4); g.quadraticCurveTo(-10, -26, (4 + q.w), -40); g.quadraticCurveTo(14 + q.w, -52, 25 + q.w * 2, -42); g.quadraticCurveTo(15 + q.w, -41, 14, -29); g.quadraticCurveTo(15, -12, 20, 4); g.quadraticCurveTo(0, 11, -20, 4); g.closePath(); })], 2.6);
      fill(g, '#ffd23e', function (g) { g.beginPath(); g.moveTo(-18.4, -3); g.quadraticCurveTo(0, 5, 18.2, -3); g.lineTo(20, 4); g.quadraticCurveTo(0, 11, -20, 4); g.closePath(); });
      fill(g, 'rgba(255,255,255,0.3)', function (g) { g.beginPath(); g.moveTo(-13, -6); g.quadraticCurveTo(-6, -24, 5, -37); g.quadraticCurveTo(-1, -20, -5, -5); g.closePath(); });
      starP(g, 5, -15, 6, 2.8); g.fillStyle = '#fff3b0'; g.fill(); starP(g, -6, -8, 3.4, 1.6); g.fill(); starP(g, 10, -31, 3.4, 1.6); g.fill();
      star(g, 25 + q.w * 2, -41, 6.2, '#ffd23e', q.w * 0.2 - PI / 2);
    },
    hoshimimi: function (g, q) {
      g.lineCap = 'round';
      [[-1, -14, -26], [1, 14, -28]].forEach(function (s, i) {
        var x1 = s[1] * 1.45 + q.w * 3 * (i ? 1 : 0.8), y1 = s[2] - 7;
        function spring() { var k; g.beginPath(); g.moveTo(s[1], 0); for (k = 1; k <= 6; k++) g.quadraticCurveTo(s[1] + (x1 - s[1]) * (k - 0.5) / 6 + (k % 2 ? 4.6 : -4.6), 0 + y1 * (k - 0.5) / 6, s[1] + (x1 - s[1]) * k / 6, y1 * k / 6); g.stroke(); }
        g.strokeStyle = INK; g.lineWidth = 6; spring(); g.strokeStyle = '#ffd23e'; g.lineWidth = 2.6; spring();
        star(g, x1, y1 - 5, 9.4, i ? '#ff9fcf' : '#ffe066', -PI / 2 + q.w * 0.25);
      });
      function hoop() { g.beginPath(); g.moveTo(-27, 14); g.quadraticCurveTo(-21, -1, 0, -1.4); g.quadraticCurveTo(21, -1, 27, 14); g.stroke(); }
      g.strokeStyle = INK; g.lineWidth = 9.4; hoop(); g.strokeStyle = '#ff7fb6'; g.lineWidth = 4.6; hoop(); g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-19, 3.6); g.quadraticCurveTo(-10, -1.6, -2, -2.2); g.stroke();
    },
    crown: function (g) {
      outlined(g, [P('#ffd23e', function (g) { g.beginPath(); g.moveTo(-21, 6); g.lineTo(-25, -17); g.lineTo(-12.5, -7); g.lineTo(0, -25); g.lineTo(12.5, -7); g.lineTo(25, -17); g.lineTo(21, 6); g.quadraticCurveTo(0, 12, -21, 6); g.closePath(); })], 2.6);
      fill(g, '#ffa928', function (g) { g.beginPath(); g.moveTo(-22, 0); g.quadraticCurveTo(0, 7, 22, 0); g.lineTo(21, 6); g.quadraticCurveTo(0, 12, -21, 6); g.closePath(); });
      fill(g, 'rgba(255,255,255,0.6)', function (g) { g.beginPath(); g.moveTo(-21.5, -11); g.lineTo(-13, -4); g.lineTo(-15, 0); g.lineTo(-19.6, -1); g.closePath(); });
      star(g, 0, -27, 7.6, '#fff0a0'); star(g, -25, -18, 5, '#8fe8ff'); star(g, 25, -18, 5, '#ff9fcf');
      fill(g, '#ff4d6a', E(0, 4.4, 4, 3)); fill(g, '#4fb8ff', E(-12, 2.6, 3, 2.4)); fill(g, '#4fd08a', E(12, 2.6, 3, 2.4)); fill(g, 'rgba(255,255,255,0.85)', E(-1.2, 3.4, 1.3, 0.8));
    },
    kaizoku: function (g, q) {
      // 羽かざり
      outlined(g, [P('#ff6b7d', function (g) { g.beginPath(); g.moveTo(15, -10); g.bezierCurveTo(22 + q.w, -34, 38 + q.w * 2, -38, 44 + q.w * 3, -30); g.bezierCurveTo(38 + q.w * 2, -26, 34, -12, 22, -2); g.closePath(); })], 2.4);
      outlined(g, [P('#2c3560', function (g) { g.beginPath(); g.moveTo(-37, 8); g.quadraticCurveTo(-38, -6, -24, -8); g.quadraticCurveTo(-17, -27, 0, -27); g.quadraticCurveTo(17, -27, 24, -8); g.quadraticCurveTo(38, -6, 37, 8); g.quadraticCurveTo(0, -3, -37, 8); g.closePath(); })], 2.6);
      g.strokeStyle = '#ffd23e'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(-34, 4); g.quadraticCurveTo(0, -7, 34, 4); g.stroke();
      star(g, 0, -13, 7.4, '#fff3b0'); fill(g, 'rgba(255,255,255,0.22)', E(-13, -17, 6, 3, -0.8));
    },
  };
  var BAND = {
    goggle: function (g) {
      g.lineCap = 'round';
      function strap() { g.beginPath(); g.moveTo(-29, 7); g.quadraticCurveTo(0, -7, 29, 7); g.stroke(); }
      g.strokeStyle = INK; g.lineWidth = 11; strap(); g.strokeStyle = '#8a5a34'; g.lineWidth = 6; strap();
      outlined(g, [P('#cfd8f0', E(-11, 0, 12.4, 10)), P('#cfd8f0', E(11, 0, 12.4, 10)), P('#cfd8f0', function (g) { rr(g, -3, -3, 6, 6, 2); })], 2.4);
      [-1, 1].forEach(function (d) { fill(g, '#ff9a3c', E(d * 11, 0, 9.2, 7)); fill(g, '#ffd23e', E(d * 11, 2.4, 7.4, 4)); fill(g, 'rgba(255,255,255,0.9)', E(d * 11 - 3.4, -2.6, 3, 1.6, -0.4)); });
    },
    hanakan: function (g) {
      var c = ['#ff9fc4', '#ffffff', '#ffe27a', '#c9a8ff', '#ff9fc4', '#ffffff', '#ffe27a'], i, a, xs = [-28, -19.5, -10, 0, 10, 19.5, 28];
      g.strokeStyle = INK; g.lineCap = 'round'; g.lineWidth = 7; g.beginPath(); g.moveTo(-29, 7); g.quadraticCurveTo(0, -11, 29, 7); g.stroke(); g.strokeStyle = '#4fb56a'; g.lineWidth = 3; g.stroke();
      [-24, -5, 15, 25].forEach(function (x, k) { fill(g, '#6fcf80', E(x, -7 + x * x * 0.012, 5, 2.6, k % 2 ? 0.7 : -0.6)); });
      for (i = 0; i < 7; i++) { a = xs[i]; flower(g, a, -2.4 + a * a * 0.0125, i === 3 ? 10.4 : 8.4, c[i], c[i] === '#ffe27a' ? '#ff9a3c' : '#ffc928', 2); }
    },
    phones: function (g) {
      g.lineCap = 'round';
      function arc() { g.beginPath(); g.moveTo(-31, 14); g.bezierCurveTo(-32, -25, 32, -25, 31, 14); g.stroke(); }
      g.strokeStyle = INK; g.lineWidth = 11.4; arc(); g.strokeStyle = '#3c4a9c'; g.lineWidth = 6.4; arc(); g.strokeStyle = '#6ff3ff'; g.lineWidth = 1.8; arc();
      [-1, 1].forEach(function (d) { outlined(g, [P('#f4f7ff', function (g) { rr(g, d * 32 - 7, 3, 14, 25, 6.4); })], 2.6); fill(g, '#ff5d84', function (g) { rr(g, d * 33 - 3.6, 8, 7.2, 15, 3.4); }); fill(g, 'rgba(255,255,255,0.7)', E(d * 33 - 1, 11.4, 1.4, 2.4)); });
    },
  };
  // 首に まくマフラーの布（結び目は、なびく側＝左）
  function scarf(g, q, c, c2, dot) {
    function band(g) { g.beginPath(); g.moveTo(-23, -7); g.quadraticCurveTo(0, 3, 23, -7); g.quadraticCurveTo(27, 0, 22, 6); g.quadraticCurveTo(0, 17, -22, 6); g.quadraticCurveTo(-27, 0, -23, -7); g.closePath(); }
    function end(a, len) { return function (g) { var w = q.w * 3, x = -17 + a; g.beginPath(); g.moveTo(x, 2); g.quadraticCurveTo(x - 9 - w, 10, x - 13 - w * 2, 3 + len); g.lineTo(x - 2 - w * 2, 7 + len); g.quadraticCurveTo(x + 4 - w, 14, x + 9, 6); g.closePath(); }; }
    outlined(g, [P(c, end(5, 14)), P(c, end(-2, 21)), P(c, band), P(c, function (g) { rr(g, -26, -6, 14, 14, 5.4); })], 2.5);
    g.save(); band(g); g.clip();
    if (dot) { g.fillStyle = c2; [[-10, 3, 2.2], [2, 6, 1.5], [11, 2, 2.4], [18, -1, 1.3], [-3, 9, 1.2]].forEach(function (p) { starP(g, p[0], p[1], p[2] * 1.5, p[2] * 0.7); g.fill(); }); }
    else { g.strokeStyle = c2; g.lineWidth = 5; [-8, 3, 14].forEach(function (x) { g.beginPath(); g.moveTo(x, -10); g.lineTo(x + 2, 18); g.stroke(); }); }
    g.restore();
    g.save(); end(-2, 21)(g); g.clip(); if (dot) { g.fillStyle = c2; starP(g, -30 - q.w * 5, 17, 3, 1.4); g.fill(); starP(g, -24 - q.w * 4, 9, 2, 0.9); g.fill(); } else { g.strokeStyle = c2; g.lineWidth = 4.6; [10, 19].forEach(function (y) { g.beginPath(); g.moveTo(-42, y - 3); g.lineTo(-10, y + 2); g.stroke(); }); } g.restore();
    fill(g, 'rgba(255,255,255,0.4)', E(-20, -2.4, 3.6, 1.8, -0.4)); fill(g, 'rgba(255,255,255,0.32)', E(3, 1, 10, 1.8, 0.05));
  }
  var NECK = {
    ribbon: function (g, q) { g.translate(0, 5); bow(g, 0.92, '#5fb8ff', '#2f7fd8', q.w, true); },
    shima: function (g, q) { scarf(g, q, '#ff5d6c', '#ffffff'); },
    yozora: function (g, q) { scarf(g, q, '#3a3f9e', '#ffe066', true); },
    hanawa: function (g) {
      var c = ['#ff8fb8', '#ffe066', '#ffffff', '#ff9a5c', '#ffffff', '#ffe066', '#ff8fb8'], i, x;
      for (i = 0; i < 7; i++) { x = -24 + i * 8; flower(g, x, 8.4 - x * x * 0.021, 7.4, c[i], c[i] === '#ffe066' ? '#ff9a3c' : '#ffc928', 2); }
    },
    medal: function (g, q) {
      function v(d) { return function (g) { g.beginPath(); g.moveTo(d * 21, -7); g.lineTo(d * 13, -8.4); g.lineTo(-d * 3, 13); g.lineTo(d * 5, 15); g.closePath(); }; }
      outlined(g, [P('#ff5d6c', v(-1)), P('#4f8ff0', v(1))], 2.3);
      g.save(); g.translate(q.w * 1.4, 0);
      outlined(g, [P('#ffd23e', E(0, 20, 11, 11))], 2.5); fill(g, '#ffb01f', E(0, 21.4, 8.6, 8.2)); fill(g, '#ffe680', E(0, 19.6, 8.6, 8.2)); starP(g, 0, 20, 6.6, 3.1); g.fillStyle = '#ff9a1f'; g.fill(); fill(g, 'rgba(255,255,255,0.85)', E(-4, 14.6, 2.8, 1.5, -0.6)); g.restore();
    },
    mant: function (g) {                                   // えりの金具（布は、体の うしろに）
      function band(g) { g.beginPath(); g.moveTo(-22, -7); g.quadraticCurveTo(0, 2, 22, -7); g.lineTo(21, 1); g.quadraticCurveTo(0, 10, -21, 1); g.closePath(); }
      outlined(g, [P('#e0304e', band)], 2.4); fill(g, 'rgba(255,255,255,0.3)', E(-8, -1, 7, 1.6, 0.2)); star(g, 0, 4, 7.6, '#ffd23e');
    },
  };
  var NECKBACK = {
    mant: function (g, q) {
      var w = q.w * 5, up = q.up;                          // up ＝ 上がっているとき：下へ ながく なびく
      function cape(g) {
        g.beginPath(); g.moveTo(-17, -8); g.bezierCurveTo(-30, 6, -44 - w, 26, -50 - w * 1.6, 44 + up * 16);
        g.quadraticCurveTo(-39 - w, 41 + up * 16, -33 - w, 50 + up * 17); g.quadraticCurveTo(-22 - w * 0.7, 42 + up * 14, -12 - w * 0.6, 51 + up * 15); g.quadraticCurveTo(0, 42 + up * 11, 11, 48 + up * 11); g.quadraticCurveTo(20, 40 + up * 7, 30, 44 + up * 6);
        g.bezierCurveTo(28, 22, 24, 6, 17, -8); g.closePath();
      }
      outlined(g, [P('#ff4a62', cape)], 2.7);
      g.save(); cape(g); g.clip();
      fill(g, '#c9243f', function (g) { g.beginPath(); g.moveTo(-12, -8); g.quadraticCurveTo(-20, 22, -33 - w, 72); g.lineTo(-22 - w, 72); g.quadraticCurveTo(-10, 24, -2, -8); g.closePath(); }); fill(g, '#c9243f', function (g) { g.beginPath(); g.moveTo(6, -8); g.quadraticCurveTo(10, 24, 11, 72); g.lineTo(19, 72); g.quadraticCurveTo(18, 24, 12, -8); g.closePath(); });
      fill(g, 'rgba(255,255,255,0.22)', function (g) { g.beginPath(); g.moveTo(-19, 2); g.quadraticCurveTo(-34 - w, 24, -46 - w, 46 + up * 14); g.lineTo(-40 - w, 46 + up * 14); g.quadraticCurveTo(-28, 22, -14, 0); g.closePath(); }); g.restore();
    },
  };
  var CLOTH = { shima: ['#ff5d6c', '#ffffff'], yozora: ['#3a3f9e', '#ffe066', 1] };

  // ---------------------------------------------------------------- 付ける所：h ＝ 頭の てっぺん・b ＝ おでこ（ゴーグル・花かんむり・ヘッドホン）・n ＝ 首。[x, y, 大きさ, かたむき]。null ＝ その しせいでは描かない
  //   数は artchara.js の絵の中の px（bare と同じ紙）。書いていない しせいは stand と同じ
  var AT = {
    usagi: { stand: { h: [54, 15, 0.86, 0], b: [54, 21, 0.96, 0], n: [54, 62, 0.94, 0] } },
    neko: {
      stand: { h: [62, 36, 0.84, 0], b: [62, 42, 0.95, 0], n: [62, 85, 0.94, 0] },
      up: { h: [62, 23, 0.78, 0], b: [62, 29, 0.88, 0], n: [62, 69, 0.82, 0] },
      fall: { h: [62, 41, 0.8, 0], b: [62, 47, 0.9, 0], n: [62, 88, 0.88, 0] },
      float: { h: [62, 58, 0.78, 0], b: [62, 64, 0.88, 0], n: [62, 104, 0.88, 0] },
      joy: { h: [62, 63, 0.66, 0], b: [62, 68, 0.74, 0], n: null },
    },
    penguin: {
      stand: { h: [62, 24, 0.9, 0], b: [62, 32, 0.93, 0], n: [62, 76, 1, 0] },
      up: { h: [62, 26, 0.72, 0], b: [62, 38, 0.8, 0], n: [62, 72, 1.02, 0] },
      float: { h: [94, 64, 0.74, 0.12], b: [92, 68, 0.76, 0.1], n: [77, 96, 0.72, -0.75] },
    },
    kitsune: {
      stand: { h: [62, 35, 0.88, 0], b: [62, 37, 0.96, 0], n: [62, 86, 0.84, 0] },
      up: { h: [62, 44, 0.64, 0], b: [62, 45, 0.7, 0], n: [62, 78, 0.74, 0] },
      fall: { h: [62, 59, 0.7, 0], b: [62, 61, 0.78, 0], n: [62, 99, 0.72, 0] },
      float: { h: [62, 41, 0.88, 0], b: [62, 43, 0.96, 0], n: [62, 91, 0.84, 0] },
    },
    doragon: { stand: { h: [66, 28, 0.86, 0], b: [66, 34, 1, 0], n: [66, 79, 1.04, 0] } },
    hoshi: { stand: { h: [50, 17, 0.7, 0], b: [50, 31, 0.62, 0], n: [50, 71, 1.0, 0] } },
    hikouki: { stand: { h: [62, 26, 0.76, -0.17], b: [66, 27, 0.72, -0.17], n: [56, 45, 0.78, -0.5] } },
    rocket: { stand: { h: [50, 14, 0.7, 0], b: [50, 34, 0.72, 0], n: [50, 76, 1.0, 0] } },
    glider: { stand: { h: [66, 17, 0.6, 0], b: [66, 25, 0.54, 0], n: [66, 71, 0.8, 0] } },
  };
  function at(chara, pose) { var a = AT[chara] || AT.usagi; return a[pose] || a.stand; }
  // 1つ描く。毎フレーム線から描くと重いので、ゆれを7段に分けて 1まいずつ控えておき、写すだけにする（live ＝ 大きく見せる所：控えを使わず、線から くっきり描く）
  var SP = {}, SW = 150, SS = 2.4;
  function put(g, p, fn, q, key, live) {
    if (!p || !fn) return;
    g.save(); g.translate(p[0], p[1]); g.rotate(p[3] || 0); g.scale(p[2], p[2]);
    if (live || typeof document === 'undefined') fn(g, q);
    else {
      var lv = Math.round(clamp(q.w, -0.9, 0.9) * 3.3), k = key + lv + (key === 'mantb' ? 'u' + q.up : ''), c = SP[k], h;
      if (!c) { c = SP[k] = document.createElement('canvas'); c.width = c.height = SW * SS; h = c.getContext('2d'); h.scale(SS, SS); h.translate(SW / 2, SW / 2); h.lineJoin = h.lineCap = 'round'; fn(h, { w: lv / 3.3, up: q.up }); }
      g.drawImage(c, -SW / 2, -SW / 2, SW, SW);
    }
    g.restore();
  }

  // その子の足もと（artchara.js の ax・ay）。art を読んでいないときのための控え
  var FEET = { usagi: [54, 96], neko: [62, 126], penguin: [62, 113], kitsune: [62, 121], doragon: [66, 121], hoshi: [50, 90], hikouki: [60, 78], rocket: [50, 116], glider: [66, 112] };
  var TAILAT = { usagi: [54, 86], neko: [62, 112], penguin: [62, 104], kitsune: [62, 108], doragon: [66, 110], hoshi: [50, 80], hikouki: [26, 50], rocket: [50, 110], glider: [66, 100] };

  function draw(ctx, chara, on, o) {
    if (!on) return;
    o = o || {};
    var id = FEET[chara] ? chara : 'usagi', f = FEET[id], pose = o.pose || 'up', a = at(id, pose), t = o.t, q = { w: t == null ? 0.25 : Math.sin(t * 5) * 0.6 + 0.25 * Math.sin(t * 8.3), up: pose === 'up' ? 1 : pose === 'fall' ? -0.5 : 0 };
    ctx.save();
    ctx.translate(o.x || 0, o.y || 0); ctx.scale(o.k || 1, o.k || 1); ctx.translate(-f[0], -f[1]);
    if (o.layer === 'back') {
      if (on.tail && o.still !== false) still(ctx, on.tail, TAILAT[id]);
      if (on.neck) put(ctx, a.n, NECKBACK[on.neck], q, on.neck + 'b', o.live);
    } else {
      if (on.neck) put(ctx, a.n, NECK[on.neck], q, on.neck, o.live);
      if (on.head) put(ctx, BAND[on.head] ? a.b : a.h, BAND[on.head] || HEAD[on.head], q, on.head, o.live);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- とんだ あと
  var RAIN = ['#ff7d8f', '#ffb35c', '#ffe680', '#8ee59c', '#6cc8ff', '#c09cff'];
  // 1つぶ（x, y, 大きさ, かたむき）
  var BIT = {
    heart: function (g, x, y, s, r, i) { g.save(); g.translate(x, y); g.rotate(r * 0.5); outlined(g, [P(i % 2 ? '#ff6fa5' : '#ff9fc4', heartP(0, 0, s * 0.8))], s * 0.13 + 0.6); fill(g, 'rgba(255,255,255,0.75)', E(-s * 0.36, -s * 0.34, s * 0.2, s * 0.13, -0.6)); g.restore(); },
    ashiato: function (g, x, y, s, r, i) { star(g, x, y, s * 0.9, i % 2 ? '#ffe066' : '#fff6c2', r - PI / 2); },
    sakura: function (g, x, y, s, r, i) { g.save(); g.translate(x, y); g.rotate(r); if (i % 3 === 0) flower(g, 0, 0, s * 1.05, '#ffc2da', '#ff7fae', s * 0.12 + 0.4); else { fill(g, i % 2 ? '#ffb0cf' : '#ffd6e6', function (g) { g.beginPath(); g.moveTo(0, -s * 0.8); g.quadraticCurveTo(s * 0.85, -s * 0.1, s * 0.2, s * 0.8); g.lineTo(0, s * 0.5); g.lineTo(-s * 0.2, s * 0.8); g.quadraticCurveTo(-s * 0.85, -s * 0.1, 0, -s * 0.8); g.closePath(); }); g.strokeStyle = 'rgba(214,80,130,0.55)'; g.lineWidth = Math.max(0.8, s * 0.09); g.stroke(); } g.restore(); },
    onpu: function (g, x, y, s, r, i) {
      var c = ['#ff7fae', '#5fc8ff', '#ffd23e', '#7fdc92'][i % 4];
      g.save(); g.translate(x, y); g.rotate(r * 0.35); g.lineCap = 'round'; g.lineJoin = 'round';
      function body(g) { g.beginPath(); g.moveTo(-s * 0.05, s * 0.55); g.lineTo(-s * 0.05, -s * 0.8); if (i % 2) g.lineTo(s * 0.85, -s * 0.95); else g.quadraticCurveTo(s * 0.5, -s * 0.6, s * 0.55, -s * 0.05); if (i % 2) g.lineTo(s * 0.85, s * 0.4); }
      g.strokeStyle = INK; g.lineWidth = s * 0.52; body(g); g.stroke(); ell(g, -s * 0.36, s * 0.58, s * 0.38, s * 0.28, -0.3); g.lineWidth = s * 0.32; g.stroke(); if (i % 2) { ell(g, s * 0.54, s * 0.44, s * 0.38, s * 0.28, -0.3); g.stroke(); }
      g.strokeStyle = c; g.lineWidth = s * 0.24; body(g); g.stroke(); fill(g, c, E(-s * 0.36, s * 0.58, s * 0.38, s * 0.28, -0.3)); if (i % 2) fill(g, c, E(s * 0.54, s * 0.44, s * 0.38, s * 0.28, -0.3)); g.restore();
    },
  };
  function band(g, pts, n, w, col, dx, dy, ribbon, w1) { var i, q = []; for (i = 0; i < n; i++) q.push({ x: pts[i].x + dx * (1 - 0.3 * i / n), y: pts[i].y + dy * (1 - 0.3 * i / n) }); g.fillStyle = col; ribbon(q, n, w, w1 == null ? w * 0.45 : w1); g.fill(); }
  // ギザギザの線（いなずま）
  function bolt(g, pts, n, u, amp, t) {
    var i, a, b, dx, dy, L, k = 0;
    g.beginPath();
    for (i = 0; i < n; i++) {
      a = pts[Math.max(0, i - 1)]; b = pts[Math.min(n - 1, i + 1)]; dx = b.x - a.x; dy = b.y - a.y; L = Math.sqrt(dx * dx + dy * dy) || 1;
      k = i === 0 ? 0 : (i % 2 ? 1 : -1) * amp * u * (0.75 + 0.25 * Math.sin(i * 2.3 + Math.floor((t || 0) * 14) * 1.7));
      if (i) g.lineTo(pts[i].x - dy / L * k, pts[i].y + dx / L * k); else g.moveTo(pts[i].x, pts[i].y);
    }
  }
  function trail(g, id, pts, n, u, gear, t, ribbon) {
    var i, s, a, big = 1 + 0.09 * (gear || 1), p;
    if (!id || n < 2) return false;
    if (id === 'niji') {
      for (i = 0; i < 6; i++) { a = (i - 2.5) * 5.2 * big * u; band(g, pts, n, 6 * big * u, RAIN[i], 0, a, ribbon); }
      for (i = 2; i < n; i += 3) { s = (5 + 3 * Math.sin((t || 0) * 8 + i)) * u; star4(g, pts[i].x, pts[i].y, s * 1.5); }
      return true;
    }
    if (id === 'inazuma') {
      g.lineJoin = 'miter'; g.miterLimit = 6; g.lineCap = 'round';
      bolt(g, pts, n, u, 9 * big, t); g.strokeStyle = INK; g.lineWidth = 11 * u; g.stroke(); g.strokeStyle = '#ffd23e'; g.lineWidth = 6.4 * u; g.stroke(); g.strokeStyle = '#ffffff'; g.lineWidth = 2.2 * u; g.stroke();
      return true;
    }
    if (id === 'kinboshi') {
      g.globalAlpha = 0.55; band(g, pts, n, 38 * big * u, '#ffc928', 0, 0, ribbon, 1); g.globalAlpha = 0.95; band(g, pts, n, 23 * big * u, '#ffe680', 0, 0, ribbon, 0); g.globalAlpha = 1; band(g, pts, Math.max(2, Math.round(n * 0.7)), 10 * big * u, '#ffffff', 0, 0, ribbon, 0);
      for (i = 1; i < n; i += 2) { p = pts[i]; star(g, p.x + 15 * u * Math.sin(i * 2.4), p.y + 13 * u * Math.cos(i * 1.9), (8.5 - 4 * i / n) * u * (0.85 + 0.25 * Math.sin((t || 0) * 9 + i)), '#ffd23e', (t || 0) * 2 + i); }
      return true;
    }
    if (!BIT[id]) return false;
    // つぶが つらなって ついてくる（節は つながっているので、よこに ずらして ふわふわさせる）
    for (i = n - 1; i >= 1; i--) {
      if (i % 2 === 0 && n > 7) continue;
      p = pts[i]; s = (13.5 - 5.5 * i / n) * big * u;
      BIT[id](g, p.x + Math.sin(i * 2.2 + (t || 0) * 2.4) * 11 * u, p.y + Math.cos(i * 1.7 + (t || 0) * 3) * 8 * u, s, Math.sin(i * 1.9 + (t || 0) * 2.2) * 0.8, (i + 1) >> 1);
    }
    return true;
  }
  function star4(g, x, y, s) { g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(x, y - s); g.quadraticCurveTo(x + s * 0.14, y - s * 0.14, x + s, y); g.quadraticCurveTo(x + s * 0.14, y + s * 0.14, x, y + s); g.quadraticCurveTo(x - s * 0.14, y + s * 0.14, x - s, y); g.quadraticCurveTo(x - s * 0.14, y - s * 0.14, x, y - s); g.fill(); }
  // 節の列から帯（renderchara.js の ribbon と同じ形。ランチャーでは、これを使う）
  function ribbonOn(g) {
    return function (pts, n, w0, w1) {
      var L = [], R = [], i, a, b, dx, dy, d, w;
      for (i = 0; i < n; i++) { a = pts[Math.max(0, i - 1)]; b = pts[Math.min(n - 1, i + 1)]; dx = b.x - a.x; dy = b.y - a.y; d = Math.sqrt(dx * dx + dy * dy) || 1; w = (w0 + (w1 - w0) * i / (n - 1)) / 2; L.push([pts[i].x - dy / d * w, pts[i].y + dx / d * w]); R.push([pts[i].x + dy / d * w, pts[i].y - dx / d * w]); }
      g.beginPath(); g.moveTo(L[0][0], L[0][1]); for (i = 1; i < n; i++) g.lineTo(L[i][0], L[i][1]); for (i = n - 1; i >= 0; i--) g.lineTo(R[i][0], R[i][1]); g.closePath();
    };
  }
  // 動かない所（ホーム・シール・図鑑）で見せる とんだ あと：左下へ のびる ひとすじ
  function still(g, id, p) { var pts = [], i, k; for (i = 0; i < 9; i++) { k = i / 8; pts.push({ x: p[0] - 6 * k - 44 * k * k, y: p[1] + 10 + 62 * k - 12 * k * k }); } trail(g, id, pts, 9, 1, 2, null, ribbonOn(g)); }

  // 立っている子の うしろで ゆれる とんだ あと（かざりを えらぶ画面・もらった！）。x, y ＝ 首のあたり、k ＝ 倍率、t ＝ 秒
  function wave(g, id, x, y, k, t) {
    var pts = [], i, q;
    for (i = 0; i < 11; i++) { q = i / 10; pts.push({ x: x - (8 + 78 * q) * k, y: y + (4 + 30 * q * q + 13 * q * Math.sin(t * 3.4 - q * 5)) * k }); }
    trail(g, id, pts, 11, k * 0.95, 2, t, ribbonOn(g)); g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 1まいの絵（図鑑・きがえ・もらった！）
  var pics = {};
  function icon(id, px) {
    var e = BY[id], k = px || 96, key = id + k, c, g, i, pts;
    if (!e || typeof document === 'undefined') return null;
    if (pics[key]) return pics[key];
    c = document.createElement('canvas'); c.width = c.height = k * 2; c.w = c.h = k; g = c.getContext('2d'); g.scale(k * 2 / 96, k * 2 / 96); g.lineJoin = 'round'; g.lineCap = 'round';
    var q = { w: 0.2, up: 0 };
    if (e.slot === 'tail') { pts = []; for (i = 0; i < 9; i++) pts.push({ x: 80 - 8 * i, y: 20 + 7.2 * i + 6 * Math.sin(i * 0.8) }); trail(g, id, pts, 9, 1.18, id === 'niji' ? 1 : 2, 0.4, ribbonOn(g)); if (id === 'kinboshi') star(g, 74, 25, 15, '#ffd23e', -0.9); }
    else if (id === 'ribbonh') { g.translate(48, 48); g.scale(1.5, 1.5); bow(g, 0.95, '#ff6fa5', '#d8407c', 0.2, false); }
    else if (id === 'mant') { g.translate(56, 21); g.scale(1.08, 1.08); NECKBACK.mant(g, q); NECK.mant(g, q); }
    else if (e.slot === 'neck') { g.translate(id === 'shima' || id === 'yozora' ? 56 : 48, id === 'medal' ? 38 : id === 'ribbon' ? 34 : 40); g.scale(id === 'hanawa' ? 1.42 : 1.44, id === 'hanawa' ? 1.6 : 1.44); NECK[id](g, q); }
    else if (BAND[id]) { g.translate(48, id === 'phones' ? 44 : 50); g.scale(1.22, 1.22); BAND[id](g, q); }
    else { g.translate({ magic: 46, kaizoku: 43 }[id] || 48, { magic: 72, straw: 56, crown: 62, hoshimimi: 66, kaizoku: 58 }[id] || 56); g.scale(id === 'kaizoku' ? 1.02 : 1.14, id === 'kaizoku' ? 1.02 : 1.14); HEAD[id](g, q); }
    return (pics[key] = c);
  }

  // とんだ あとの1つぶ（ふみきった所で はじける。render.js）。つぶの無いもの（にじ・いなずま・金の ながれ星）は null
  function bit(id, i) {
    var key = 'bit' + id + i, c, g;
    if (!BIT[id] || typeof document === 'undefined') return null;
    if (pics[key]) return pics[key];
    c = document.createElement('canvas'); c.width = c.height = 72; c.w = c.h = 36; g = c.getContext('2d'); g.scale(2, 2); g.lineJoin = g.lineCap = 'round';
    BIT[id](g, 18, 18, 10.5, 0.2, i);
    return (pics[key] = c);
  }

  NB.Deco = {
    LIST: LIST, ORDER: ORDER, get: function (id) { return BY[id] || null; }, name: name, SLOTS: ['head', 'neck', 'tail'],
    draw: draw, icon: icon, bit: bit, trail: trail, wave: wave, cloth: function (on) { return (on && CLOTH[on.neck]) || null; },
    OWN_MIN: OWN_MIN, repair: repair, next: next, earn: earn, wear: wear, off: off, order: order, count: function (save) { return count(repair(save)); },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Deco;
})();
