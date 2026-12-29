/*
 * ほしのぼり — かざり（着せかえ）。22こ。絵と、もらう順番の決まり。DOM・ほかの art*.js に たよらない（ランチャーは、これだけを読めば描ける）。
 * 付ける所は3つ：head（あたま）・neck（くび）・tail（とんだ あと）。1か所に1つ。9人の だれにでも付く（顔のない のりもの にも）。
 *
 *   NB.Deco.LIST                            → [{ id, slot, name:[小2, 小5] }]
 *   NB.Deco.name(id, chara, grade) / get(id)   ◆ 乗り物（rocket・hikouki・glider）では、同じ id でも名前と見た目が変わる（下の「乗り物の かざり」）。name(id, grade) の古い呼び方も使える（さいごに開いた保存の子で決める）
 *   NB.Deco.rides(chara)                    → 乗り物か
 *   NB.Deco.put(save, slot, id)             その所を id（'' ＝ なし）にする（「あとで」で 前のものに もどす）
 *   NB.Deco.draw(ctx, chara, on, o)         かざりを描く。on ＝ { neck, head, tail }（id か なし）。
 *        o ＝ { x, y（その子の足もと。artchara.js の ax・ay の点）, k（倍率。1 ＝ artchara の絵の px）, layer:'back'（体の うしろ）|'front'（体の まえ。省くと front）,
 *               pose（省くと 'up'）, t（秒。ゆれ。省くと止まった絵）, live（true ＝ 控えを写さず 線から描く。大きく見せる所）, still（false ＝ とんだ あとの絵を back に描かない。ゲームの中では、尾として動かすので）,
 *               parts（乗り物の 動く部品 { sweep, flame }。moves.js の parts。省くと pose から） }
 *   NB.Deco.icon(id, px, chara)             → 1まいの絵（canvas。.w ＝ .h ＝ px。省くと 96）。chara を省くと、さいごに開いた保存の子
 *   NB.Deco.wave(ctx, id, x, y, k, t, chara) → 立っている子の うしろで ゆれる とんだ あと
 *   NB.Deco.trail(ctx, id, pts, n, u, gear, t, ribbon, chara) → とんだ あと（renderchara.js の尾の節 pts にそって描く）。戻り値 true ＝ いつもの尾は描かなくてよい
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
  var FLY = 2, FIRST = 2, NEED = [5, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7, 7, 7, 8, 8, 8, 8, 8, 8], OWN_MIN = 5, FIX_N = 3;      // OWN_MIN ＝ 自分で解いた問題が これより少ない回（写すだけ・すぐ終わった）では、星は たまらない

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  var cur = '';                  // さいごに開いた保存の子（chara を書かずに呼ばれたときの控え）
  function repair(g) {
    var d = g.deco = obj(g.deco), k;
    cur = rider(g);
    d.own = obj(d.own); d.on = obj(d.on);
    for (k in d.own) if (!BY[k]) delete d.own[k];
    ['neck', 'head', 'tail'].forEach(function (s) { var id = d.on[s]; if (id && (!BY[id] || BY[id].slot !== s || !d.own[id])) d.on[s] = ''; });
    d.pt = Math.max(0, Math.floor(num(d.pt, 0)));
    if (typeof d.d0 !== 'string') d.d0 = '';
    d.sure = d.sure === true;
    if (d.hold != null) d.hold = Math.max(0, Math.min(FIX_N, Math.floor(num(d.hold, 0))));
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
    return { id: id, slot: BY[id].slot, name: name(id, rider(save, grade), grade), left: d.sure ? 1 : Math.max(1, Math.ceil((need - d.pt) / FLY)), pt: Math.min(d.pt, need), need: need };
  }
  function earn(save, grade, o) {
    var d = repair(save), day = o.day || today(), nx, id;
    d.hold = o.copied ? FIX_N : 0;                         // ★ 写した問題が半分をこえた回：数え方を進めず、「あと なん問 なおすと もらえる」を控える（ランチャーのホームも読む）。結果で FIX_N 問 直したら、copied なしで もう1度 呼ばれる
    if (num(o.own, 0) < OWN_MIN || o.copied) return null;
    if (!d.d0) d.d0 = day;
    nx = next(save, grade, day);
    if (!nx) return null;
    d.pt += FLY + Math.max(0, Math.min(2, num(o.kakera, 0)));      // ★ 分かれ道が1回に3つになったので、星のかけらは 1回に2点まで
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
  // ◆ 「あとで」：いま もらった物を はずして、前に付けていた物（無ければ なし）に もどす
  function setOn(save, slot, id) { var d = repair(save); d.on[slot] = id && BY[id] && BY[id].slot === slot && d.own[id] ? id : ''; }
  //   ◆ name(id, chara, grade)。2つめが数字なら 前の呼び方（id, grade）。乗り物に のっているときは、乗り物用の名前
  function name(id, chara, grade) {
    if (typeof chara === 'number') { grade = chara; chara = ''; }
    return !BY[id] ? '' : (RIDE[chara || cur] ? RNAME[id] : BY[id].name)[grade >= 4 ? 1 : 0];
  }
  // その保存の子が いま のっている（いっしょに とぶ）子。まだ選んでいなければ はじめの1人（collect.js の BASE と同じ）
  function rider(save, grade) { return (save && typeof save.chara === 'string' && save.chara) || ((grade == null ? save && save.hi : grade >= 4) ? 'rocket' : 'usagi'); }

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

  // ================================================================ 乗り物（顔のない3つ：ロケット・紙ひこうき・グライダー）の かざり
  //   ◆ 同じ id・同じ付ける所のまま、見た目と名前だけが変わる：首 → 機体の色、頭 → 機首・つばさ・ステッカー、とんだ あと → 噴射の炎。
  //   （前は どうぶつと同じ ぼうし・マント・首かざりで、「赤いスカートをはいたロケット」になった）
  //   機体の色と機首・つばさは、もとの絵の上に 機体ごと描きなおす（どこから呼ばれても同じ絵になる。ランチャーは 1まい絵の上に重ねるだけ）
  var RIDE = { rocket: 1, hikouki: 1, glider: 1 };
  var RNAME = {
    yozora: ['ぎんがの 色', '銀河カラー'], mant: ['まっかな 色', 'クリムゾンレッド'], medal: ['金ぴかの 色', 'ゴールドメッキ'], shima: ['レースの しま', 'レーシングライン'], ribbon: ['オーロラの 色', 'オーロラカラー'], hanawa: ['まっ黒な 色', 'ステルスブラック'],
    goggle: ['サメの 顔', 'シャークフェイス'], phones: ['大きな つばさ', 'デルタ翼'], kaizoku: ['ドリルの 先', 'ドリルノーズ'], magic: ['くるくる アンテナ', 'レーダーアンテナ'], crown: ['りゅうの つばさ', 'ドラゴン翼'], straw: ['プロペラ', 'プロペラ'], hoshimimi: ['二つの ライト', 'ツインライト'], hanakan: ['星の マーク', '星のエンブレム'], ribbonh: ['いなずまの マーク', '稲妻ステッカー'],
    inazuma: ['いなずまの 火', 'プラズマ噴射'], ashiato: ['星の 火', 'スターダスト'], niji: ['にじの 火', 'レインボージェット'], onpu: ['音の なみ', 'サウンドウェーブ'], kinboshi: ['金の 火', 'ゴールドバーナー'], sakura: ['花火の 火', '花火スパーク'], heart: ['青い 火', 'ブルーフレイム'],
  };
  function me() { return (NB.Art && NB.Art.me) || '#ffc93c'; }
  // 機体の色：hull（上から）・nose・fin（つばさ）・fin2（つばさの かげ）・belt・trim（ふちの線）・glass（まど 上→下）・pat（もよう）
  var PAINT = {
    '': { hull: ['#ffffff', '#ffffff'], belt: '#31407f', trim: '#ffd23e', glass: ['#16205e', '#3f6fd0'] },
    yozora: { hull: ['#1d1f66', '#4a2f9c', '#b04fb8'], nose: '#ffd84a', fin: '#7a5cff', fin2: '#4a32b8', belt: '#ffd84a', trim: '#ff9fe0', glass: ['#0a1040', '#5fd8ff'], pat: 'galaxy' },
    mant: { hull: ['#ff6a5c', '#e02a48', '#b3123a'], nose: '#ffffff', fin: '#8f1230', fin2: '#5f0a24', belt: '#8f1230', trim: '#ffd84a', glass: ['#2a0a18', '#ff9a7c'], pat: 'gloss' },
    medal: { hull: ['#fff6c0', '#ffd23e', '#e08e0c'], nose: '#fff1a8', fin: '#f2a71b', fin2: '#b96e06', belt: '#fff6d0', trim: '#ffffff', glass: ['#5a3200', '#ffe9a0'], pat: 'metal' },
    shima: { hull: ['#ffffff', '#f2f6ff'], nose: '#1f55d8', fin: '#ff3b4e', fin2: '#b81430', belt: '#1f55d8', trim: '#ffffff', glass: ['#0d1c5c', '#58b8ff'], pat: 'race' },
    ribbon: { hull: ['#7ff0d8', '#8fb0ff', '#f0a0f4'], nose: '#ffffff', fin: '#6fd8ff', fin2: '#4a86e8', belt: '#ffffff', trim: '#fff6a8', glass: ['#2a2a80', '#a8fff0'], pat: 'aurora' },
    hanawa: { hull: ['#4a5168', '#262b3c', '#12151f'], nose: '#12151f', fin: '#2c3246', fin2: '#12151f', belt: '#5dff9b', trim: '#5dff9b', glass: ['#0c3a24', '#8dffc0'], pat: 'stealth' },
  };
  function grad(g, x0, y0, x1, y1, c) { var gr = g.createLinearGradient(x0, y0, x1, y1), i; for (i = 0; i < c.length; i++) gr.addColorStop(c.length > 1 ? i / (c.length - 1) : 0, c[i]); return gr; }
  function poly(pts) { return function (g) { g.beginPath(); for (var i = 0; i < pts.length; i++) if (i) g.lineTo(pts[i][0], pts[i][1]); else g.moveTo(pts[i][0], pts[i][1]); g.closePath(); }; }
  // もよう（機体の形で切りぬいた中。x0〜x1 ＝ はば、y0〜y1 ＝ 上から下）
  function pattern(g, k, x0, x1, y0, y1) {
    var w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, i;
    if (k === 'galaxy') { g.globalAlpha = 0.5; fill(g, '#ff8fe0', E(cx + w * 0.1, y0 + h * 0.62, w * 0.7, h * 0.09, -0.5)); g.globalAlpha = 0.35; fill(g, '#8fe8ff', E(cx - w * 0.1, y0 + h * 0.42, w * 0.6, h * 0.05, -0.5)); g.globalAlpha = 1; g.fillStyle = '#ffffff'; [[0.2, 0.3, 1.5], [0.74, 0.24, 1.1], [0.62, 0.74, 1.6], [0.26, 0.82, 1.2], [0.85, 0.52, 1.3], [0.14, 0.56, 0.9], [0.5, 0.9, 1]].forEach(function (p) { star4(g, x0 + w * p[0], y0 + h * p[1], p[2] * 2.6); }); }
    else if (k === 'race') { g.fillStyle = '#1f55d8'; g.fillRect(cx - w * 0.17, y0, w * 0.13, h); g.fillStyle = '#ff3b4e'; g.fillRect(cx + w * 0.04, y0, w * 0.13, h); for (i = 0; i < 8; i++) { g.fillStyle = '#1b2350'; g.fillRect(x0 + w * i / 8, y0 + h * (i % 2 ? 0.9 : 0.95), w / 8, h * 0.05); } }
    else if (k === 'metal') { g.globalAlpha = 0.75; g.fillStyle = '#fffbe6'; poly([[x0 + w * 0.12, y1], [x0 + w * 0.3, y1], [x0 + w * 0.62, y0], [x0 + w * 0.5, y0]])(g); g.fill(); g.globalAlpha = 0.5; poly([[x0 + w * 0.42, y1], [x0 + w * 0.49, y1], [x0 + w * 0.8, y0], [x0 + w * 0.73, y0]])(g); g.fill(); g.globalAlpha = 1; }
    else if (k === 'gloss') { g.globalAlpha = 0.28; fill(g, '#ffffff', E(x0 + w * 0.24, y0 + h * 0.5, w * 0.09, h * 0.32, 0.06)); g.globalAlpha = 1; [['#ffffff', 0.62], ['#ffd84a', 0.71]].forEach(function (q) { g.strokeStyle = q[0]; g.lineWidth = h * 0.045; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(x0, y0 + h * (q[1] - 0.07)); g.lineTo(cx, y0 + h * (q[1] + 0.09)); g.lineTo(x1, y0 + h * (q[1] - 0.07)); g.stroke(); }); g.lineJoin = 'round'; }
    else if (k === 'aurora') { g.globalAlpha = 0.55; g.fillStyle = '#ffffff'; for (i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x0, y0 + h * (0.34 + 0.22 * i)); g.quadraticCurveTo(cx, y0 + h * (0.22 + 0.22 * i), x1, y0 + h * (0.4 + 0.22 * i)); g.lineTo(x1, y0 + h * (0.44 + 0.22 * i)); g.quadraticCurveTo(cx, y0 + h * (0.29 + 0.22 * i), x0, y0 + h * (0.38 + 0.22 * i)); g.fill(); } g.globalAlpha = 1; }
    else if (k === 'stealth') { g.strokeStyle = '#5dff9b'; g.lineWidth = Math.max(1.4, w * 0.04); g.lineJoin = 'round'; g.beginPath(); g.moveTo(x0 + w * 0.2, y1); g.lineTo(x0 + w * 0.2, y0 + h * 0.62); g.lineTo(x0 + w * 0.34, y0 + h * 0.5); g.moveTo(x1 - w * 0.2, y1); g.lineTo(x1 - w * 0.2, y0 + h * 0.62); g.lineTo(x1 - w * 0.34, y0 + h * 0.5); g.moveTo(cx, y0 + h * 0.06); g.lineTo(cx, y0 + h * 0.22); g.stroke(); g.globalAlpha = 0.16; fill(g, '#ffffff', E(x0 + w * 0.22, y0 + h * 0.4, w * 0.08, h * 0.24, 0.06)); g.globalAlpha = 1; }
  }
  // りゅうの つばさ（付け根 (0,0) から 右へ ひろがる。f ＝ はばたき −1〜1）
  function dragonWing(g, s, f, c, c2) {
    g.save(); g.scale(s, s); g.rotate(-0.1 - 0.22 * f);
    outlined(g, [P(c, function (g) { g.beginPath(); g.moveTo(-2, 10); g.lineTo(0, -6); g.quadraticCurveTo(16, -38, 50, -40); g.quadraticCurveTo(43, -24, 49, -8); g.quadraticCurveTo(38, -12, 33, 5); g.quadraticCurveTo(24, 0, 16, 16); g.quadraticCurveTo(8, 8, -2, 10); g.closePath(); })], 2.6 / s);
    g.strokeStyle = c2; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(1, 0); g.quadraticCurveTo(18, -30, 45, -37); g.moveTo(5, -2); g.quadraticCurveTo(24, -20, 44, -13); g.moveTo(5, 3); g.quadraticCurveTo(18, -8, 30, 1); g.stroke(); fill(g, '#fff3d8', poly([[49, -41], [57, -50], [53, -37]])); g.restore();
  }
  // 機首に付けるもの（原点 ＝ 機首の先、−y ＝ 進むほう。w ＝ 機首の太さ。t ＝ 秒）
  var NOSE = {
    kaizoku: function (g, w, t) {                         // ドリル
      function cone(g) { g.beginPath(); g.moveTo(-w * 0.62, 20); g.lineTo(0, -34); g.lineTo(w * 0.62, 20); g.quadraticCurveTo(0, 27, -w * 0.62, 20); g.closePath(); }
      outlined(g, [P('#b9c4dc', function (g) { rr(g, -w * 0.72, 16, w * 1.44, 9, 3.5); }), P('#dfe6f5', cone)], 2.6);
      g.save(); cone(g); g.clip(); var i, y, o = ((t || 0) * 26) % 13; g.strokeStyle = '#8794b8'; g.lineWidth = 4.4; for (i = -1; i < 7; i++) { y = -34 + i * 13 + o; g.beginPath(); g.moveTo(-w, y + 9); g.quadraticCurveTo(0, y + 10, w, y - 5); g.stroke(); } fill(g, 'rgba(255,255,255,0.7)', poly([[-w * 0.4, 22], [-w * 0.18, 22], [-1, -30], [-3, -26]])); g.restore();
    },
    magic: function (g, w, t) {                           // レーダー
      var a = (t || 0.3) * 3.4, k = Math.cos(a), on = Math.sin((t || 0) * 7) > 0;
      g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 8.4; g.beginPath(); g.moveTo(0, 6); g.lineTo(0, -15); g.stroke(); g.strokeStyle = '#dfe6f5'; g.lineWidth = 3.6; g.stroke();
      g.save(); g.translate(0, -19); g.scale(0.35 + 0.65 * Math.abs(k), 1); g.rotate(k > 0 ? -0.35 : 0.35);
      outlined(g, [P('#ffffff', function (g) { g.beginPath(); g.moveTo(-17, -5); g.quadraticCurveTo(0, 15, 17, -5); g.quadraticCurveTo(0, 3, -17, -5); g.closePath(); }), P('#ff5d6c', E(0, -9, 3.6, 3.6))], 2.4); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -6); g.stroke(); g.restore();
      g.strokeStyle = '#6ff3ff'; g.lineWidth = 2.6; [0, 1].forEach(function (i) { g.globalAlpha *= on ? 0.95 : 0.55; g.beginPath(); g.arc(0, -26, 15 + i * 8, -PI * 0.78, -PI * 0.22); g.stroke(); }); g.globalAlpha = 1;
    },
    straw: function (g, w, t) {                           // プロペラ
      var k = t == null ? 1 : Math.cos(t * 23), fast = t != null;
      if (fast) { g.globalAlpha *= 0.32; fill(g, '#dff4ff', E(0, -7, 37, 7.6)); g.globalAlpha /= 0.32; }
      outlined(g, [P('#ffd23e', E(-19 * k, -7, Math.max(4, 19 * Math.abs(k)), 5)), P('#ffd23e', E(19 * k, -7, Math.max(4, 19 * Math.abs(k)), 5))], 2.4); fill(g, '#ff5d6c', E(-33 * k, -7, Math.max(1.5, 5 * Math.abs(k)), 3.8)); fill(g, '#ff5d6c', E(33 * k, -7, Math.max(1.5, 5 * Math.abs(k)), 3.8));
      outlined(g, [P('#ff5d6c', function (g) { g.beginPath(); g.moveTo(-8, 3); g.quadraticCurveTo(-8, -17, 0, -19); g.quadraticCurveTo(8, -17, 8, 3); g.closePath(); })], 2.4); fill(g, 'rgba(255,255,255,0.6)', E(-3, -9, 1.6, 4));
    },
  };
  // つばさの先の ひかり・ライト（(x,y) から上へ のびる光。a ＝ ひろがり）
  function lamp(g, x, y, s, t) {
    var b = 0.75 + 0.25 * Math.sin((t || 0) * 5), gr = g.createLinearGradient(0, y - 74 * s, 0, y); gr.addColorStop(0, 'rgba(255,246,170,0)'); gr.addColorStop(1, 'rgba(255,246,170,0.85)');
    g.globalAlpha *= b; fill(g, gr, poly([[x - 5 * s, y], [x - 19 * s, y - 74 * s], [x + 19 * s, y - 74 * s], [x + 5 * s, y]])); g.globalAlpha /= b;
    outlined(g, [P('#c7d2e6', function (g) { rr(g, x - 8 * s, y - 2 * s, 16 * s, 15 * s, 5 * s); }), P('#fff6b8', E(x, y - 2 * s, 9 * s, 6 * s))], 2.3); fill(g, '#ffffff', E(x - 2 * s, y - 3.4 * s, 3 * s, 1.8 * s));
  }
  // サメの目と 口（目は つり目、口は ギザギザの歯）
  function sharkEye(g, x, y, s, d) { outlined(g, [P('#ffffff', function (g) { g.beginPath(); g.moveTo(x - 7 * s * d, y - 6 * s); g.lineTo(x + 7 * s * d, y - 1 * s); g.quadraticCurveTo(x + 6 * s * d, y + 6 * s, x - 1 * s * d, y + 6 * s); g.quadraticCurveTo(x - 7 * s * d, y + 4 * s, x - 7 * s * d, y - 6 * s); g.closePath(); })], 1.7 * s); fill(g, INK, E(x + 0.6 * s * d, y + 1.2 * s, 2.5 * s, 3 * s)); }
  function sharkMouth(g, x, y, w, h, rot) {
    var i, n = 6; g.save(); g.translate(x, y); g.rotate(rot || 0);
    function lip(g) { g.beginPath(); g.moveTo(-w, -h * 0.75); g.quadraticCurveTo(0, h * 0.35, w, -h * 0.75); g.quadraticCurveTo(w * 0.8, h * 1.1, 0, h * 1.2); g.quadraticCurveTo(-w * 0.8, h * 1.1, -w, -h * 0.75); g.closePath(); }
    outlined(g, [P('#c81e3c', lip)], 2); g.save(); lip(g); g.clip(); g.fillStyle = '#ffffff';
    for (i = 0; i < n; i++) { var a = -w + (i + 0.5) * 2 * w / n, c = 1 - Math.pow(a / w, 2), yt = -h * 0.75 + c * h * 0.56, yb = h * (0.1 + 1.1 * c); poly([[a - w / n, yt - h * 0.3], [a + w / n, yt - h * 0.3], [a, yt + h * 0.62]])(g); g.fill(); poly([[a - w / n * 0.8 + w / n * 0.5, yb + h * 0.4], [a + w / n * 0.8 + w / n * 0.5, yb + h * 0.4], [a + w / n * 0.5, yb - h * 0.42]])(g); g.fill(); }
    g.restore(); g.restore();
  }
  function boltP(x, y, s, d) { return poly([[x + 5 * s * d, y - 17 * s], [x - 9 * s * d, y + 2 * s], [x - 1 * s * d, y + 2 * s], [x - 6 * s * d, y + 17 * s], [x + 10 * s * d, y - 4 * s], [x + 2 * s * d, y - 4 * s]]); }
  function emblem(g, x, y, s) { outlined(g, [P('#1f55d8', E(x, y, 13 * s, 13 * s))], 2.2); g.strokeStyle = '#ffffff'; g.lineWidth = 1.8 * s; ell(g, x, y, 11 * s, 11 * s); g.stroke(); starP(g, x, y + 0.6 * s, 9.6 * s, 4.4 * s); g.fillStyle = '#ffd84a'; g.fill(); }

  // 噴射の炎（(0,0) から +y へ。s ＝ 太さの倍、len ＝ 長さの倍、t ＝ 秒）
  var JET = {
    heart: ['#1f6bff', '#6fc8ff', '#ffffff'], kinboshi: ['#ff9a1f', '#ffd84a', '#fffbe0'], inazuma: ['#6a3cff', '#c79aff', '#ffffff'], ashiato: ['#3f8dff', '#bfe8ff', '#ffffff'], sakura: ['#ff5d84', '#ffb0c8', '#ffffff'], niji: ['#ff7d8f', '#ffe680', '#ffffff'], onpu: ['#12b8c8', '#9ffaff', '#ffffff'],
  };
  function jet(g, id, s, len, t) {
    var c = JET[id], w = 13 * s, L = 52 * s * len * (t == null ? 1 : 1 + 0.12 * Math.sin(t * 31)), i, x, y, a;
    function tongue(k, m, col) { g.fillStyle = col; g.beginPath(); g.moveTo(-w * k, 0); g.bezierCurveTo(-w * 1.35 * k, L * m * 0.4, -w * 0.5 * k, L * m * 0.72, 0, L * m); g.bezierCurveTo(w * 0.5 * k, L * m * 0.72, w * 1.35 * k, L * m * 0.4, w * k, 0); g.closePath(); g.fill(); }
    if (!c || len < 0.05) return;
    if (id === 'niji') { ['#ff6b7d', '#ffa94a', '#ffe680', '#7fe09a', '#6cc8ff', '#b48cff'].forEach(function (q, j) { tongue(1.12 - 0.16 * j, 1.1 - 0.12 * j, q); }); tongue(0.2, 0.4, '#ffffff'); return; }
    tongue(1.15, 1.1, c[0]); tongue(0.74, 0.8, c[1]); tongue(0.36, 0.5, c[2]);
    if (id === 'inazuma') { g.lineJoin = 'miter'; [[-1, 0], [1, 0.5]].forEach(function (d) { g.beginPath(); g.moveTo(d[0] * w * 0.5, 4 * s); for (i = 1; i <= 4; i++) g.lineTo(d[0] * w * (0.6 + 0.35 * i) * (i % 2 ? 1.25 : 0.7), L * (0.26 * i + 0.04 * Math.sin((t || 0) * 24 + i + d[1]))); g.strokeStyle = '#4a22c8'; g.lineWidth = 5 * s; g.stroke(); g.strokeStyle = '#fff6a8'; g.lineWidth = 2.4 * s; g.stroke(); }); }
    else if (id === 'ashiato') for (i = 0; i < 6; i++) { a = ((t || 0) * 1.6 + i / 6) % 1; x = w * 1.5 * Math.sin(i * 2.4) * a; y = L * (0.3 + 1.05 * a); star(g, x, y, (6.4 - 2.6 * a) * s, i % 2 ? '#ffe066' : '#ffffff', i + (t || 0) * 3); }
    else if (id === 'sakura') for (i = 0; i < 11; i++) { a = ((t || 0) * 1.9 + i * 0.37) % 1; x = w * 2.3 * Math.sin(i * 1.9) * (0.25 + a); y = L * (0.35 + 1.05 * a); g.strokeStyle = ['#ffe066', '#ff8fb8', '#8fe8ff', '#b6ffa8'][i % 4]; g.lineWidth = 2.6 * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x * 0.72, y - 9 * s); g.stroke(); fill(g, '#ffffff', E(x, y, 1.9 * s, 1.9 * s)); }
    else if (id === 'onpu') for (i = 0; i < 3; i++) { a = ((t || 0) * 1.5 + i / 3) % 1; g.globalAlpha *= 1 - 0.7 * a; g.strokeStyle = INK; g.lineWidth = 6 * s; g.lineCap = 'round'; g.beginPath(); g.arc(0, L * (0.2 + 0.7 * a) - 8 * s, w * (0.9 + 1.1 * a), 0.5, PI - 0.5); g.stroke(); g.strokeStyle = i % 2 ? '#ff8fe0' : '#8ffaff'; g.lineWidth = 3 * s; g.stroke(); g.globalAlpha /= 1 - 0.7 * a; }
    else if (id === 'kinboshi') for (i = 0; i < 3; i++) { a = ((t || 0) * 1.4 + i / 3) % 1; star4(g, w * 1.1 * Math.sin(i * 2.6 + 1) * (0.5 + a), L * (0.3 + 0.8 * a), 6 * s * (1 - 0.5 * a)); }
    else if (id === 'heart') { g.globalAlpha *= 0.85; for (i = 0; i < 3; i++) fill(g, '#ffffff', E(0, L * (0.2 + 0.2 * i), w * (0.5 - 0.12 * i), 2.2 * s)); g.globalAlpha /= 0.85; }
  }

  // 1台ぶん。q ＝ { sweep, flame, t }。paint・kit・jt ＝ かざりの id（なければ ''）
  var CRAFT = {
    rocket: function (g, paint, kit, jt, q) {
      var c = PAINT[paint] || PAINT[''], nose = c.nose || me(), fin = c.fin || me(), t = q.t;
      function hull(g) { g.beginPath(); g.moveTo(50, 4); g.bezierCurveTo(76, 26, 76, 62, 69, 96); g.lineTo(31, 96); g.bezierCurveTo(24, 62, 24, 26, 50, 4); g.closePath(); }
      if (kit === 'crown') [-1, 1].forEach(function (d) { g.save(); g.translate(50 + d * 20, 66); g.scale(d, 1); dragonWing(g, 1.02, t == null ? 0.3 : Math.sin(t * 7), paint ? fin : '#8a5cff', paint ? c.fin2 : '#4a2f9c'); g.restore(); });
      var fins = kit === 'phones' ? [-1, 1].map(function (d) { return P(fin, poly([[50 + d * 16, 36], [50 + d * 60, 98], [50 + d * 60, 107], [50 + d * 34, 100], [50 + d * 16, 97]])); })
        : [-1, 1].map(function (d) { return P(fin, function (g) { g.beginPath(); g.moveTo(50 + d * 19, 60); g.quadraticCurveTo(50 + d * 42, 74, 50 + d * 41, 102); g.lineTo(50 + d * 16, 94); g.closePath(); }); });
      outlined(g, fins.concat([P('#7f8fae', function (g) { rr(g, 37, 94, 26, 10, 3); }), P(grad(g, 0, 4, 0, 96, c.hull), hull)]), 2.6);
      [-1, 1].forEach(function (d) { if (kit === 'phones') { fill(g, c.fin2 || 'rgba(39,51,110,0.28)', poly([[50 + d * 26, 80], [50 + d * 58, 101], [50 + d * 58, 105], [50 + d * 35, 97], [50 + d * 22, 95]])); g.strokeStyle = c.trim; g.lineWidth = 2.8; g.lineCap = 'round'; g.beginPath(); g.moveTo(50 + d * 22, 47); g.lineTo(50 + d * 56, 95); g.stroke(); } else if (c.fin2) { fill(g, c.fin2, poly([[50 + d * 38, 84], [50 + d * 40, 100], [50 + d * 20, 93], [50 + d * 20, 88]])); } });
      g.save(); hull(g); g.clip();
      if (c.pat) pattern(g, c.pat, 25, 75, 4, 96);
      if (kit !== 'goggle') { g.fillStyle = nose; g.fillRect(0, 0, 100, 30); g.fillStyle = INK; g.fillRect(0, 30, 100, 2.4); }
      g.fillStyle = c.belt; g.fillRect(0, 76, 100, paint === 'shima' ? 0 : 9); if (!paint) { g.fillStyle = c.trim; g.fillRect(0, 85, 100, 3); }
      g.fillStyle = 'rgba(70,80,150,0.2)'; g.fillRect(62, 0, 40, 122); fill(g, 'rgba(255,255,255,0.45)', E(36, 40, 3.6, 22, 0.12));
      if (kit === 'ribbonh') { outlined(g, [P('#ffe23e', boltP(50, 82, 0.92, 1))], 2); }
      g.restore();
      if (kit === 'ribbonh') [-1, 1].forEach(function (d) { outlined(g, [P('#ffe23e', boltP(50 + d * 31, 84, 0.6, d))], 1.8); });
      ell(g, 50, 53, 14.5, 14.5); g.lineWidth = 5.6; g.strokeStyle = INK; g.stroke(); g.fillStyle = paint ? c.trim : '#c7d2e6'; g.fill();
      ell(g, 50, 53, 10.6, 10.6); g.fillStyle = grad(g, 0, 42, 0, 64, c.glass); g.fill(); g.save(); ell(g, 50, 53, 10.6, 10.6); g.clip(); fill(g, 'rgba(255,255,255,0.55)', poly([[40, 50], [51, 41], [55, 43], [41, 57]])); g.restore();
      if (kit === 'goggle') { sharkEye(g, 38.5, 28, 0.95, 1); sharkEye(g, 61.5, 28, 0.95, -1); sharkMouth(g, 50, 80, 18, 9, 0); }
      if (kit === 'hanakan') { emblem(g, 50, 82, 0.95); [-1, 1].forEach(function (d) { starP(g, 50 + d * 32, 86, 6.4, 3); g.fillStyle = '#ffffff'; g.fill(); }); }
      if (kit === 'hoshimimi') { lamp(g, 26, 38, 0.82, t); lamp(g, 74, 38, 0.82, t); }
      if (NOSE[kit]) { g.save(); g.translate(50, kit === 'kaizoku' ? 8 : 6); NOSE[kit](g, 24, t); g.restore(); }
    },
    glider: function (g, paint, kit, jt, q) {
      var c = PAINT[paint] || PAINT[''], fin = c.fin || '#e9f0ff', me1 = c.nose || me(), t = q.t, k = q.sweep;
      function hull(g) { g.beginPath(); g.moveTo(66, 4); g.bezierCurveTo(78, 24, 82, 60, 77, 100); g.quadraticCurveTo(66, 105, 55, 100); g.bezierCurveTo(50, 60, 54, 24, 66, 4); g.closePath(); }
      if (kit === 'crown') [-1, 1].forEach(function (d) { g.save(); g.translate(66 + d * 9, 60); g.scale(d, 1); dragonWing(g, 0.86, t == null ? 0.3 : Math.sin(t * 7), paint ? c.fin2 : '#8a5cff', paint ? c.trim : '#4a2f9c'); g.restore(); });
      [-1, 1].forEach(function (d) {
        var tx = 58 - 26 * k, ty = 86 + 20 * k, big = kit === 'phones';
        outlined(g, [P(fin, big ? poly([[66 + d * 8, 24], [66 + d * (tx + 12), ty - 1], [66 + d * (tx + 11), ty + 11], [66 + d * 10, 97]]) : poly([[66 + d * 8, 48], [66 + d * tx, ty - 6], [66 + d * (tx - 2), ty + 6], [66 + d * 10, 88]]))], 2.6);
        fill(g, c.fin2 || '#9fb4e6', poly([[66 + d * 9, 74], [66 + d * (tx - 2), ty + 2], [66 + d * (tx - 2), ty + 6], [66 + d * 10, 88]]));
        g.strokeStyle = paint ? c.trim : '#5ff0ff'; g.lineWidth = 3.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(66 + d * 13, big ? 36 : 55); g.lineTo(66 + d * (tx + (big ? 6 : -3)), ty - 4); g.stroke();
        g.fillStyle = me1; g.strokeStyle = INK; g.lineWidth = 2; ell(g, 66 + d * (tx + (big ? 12 : 0)), ty + (big ? 5 : 0), big ? 4.6 : 3.6, big ? 12 : 8.4, d * -0.1); g.fill(); g.stroke();
        if (kit === 'ribbonh') outlined(g, [P('#ffe23e', boltP(66 + d * (tx * 0.58), 72 + 12 * k, 0.62, d))], 1.8);
        if (kit === 'hanakan') { starP(g, 66 + d * (tx * 0.62), 76 + 12 * k, 8, 3.8); g.lineWidth = 3.4; g.strokeStyle = INK; g.stroke(); g.fillStyle = '#ffd84a'; g.fill(); }
      });
      outlined(g, [P('#31407f', poly([[56, 92], [50, 106], [60, 101]])), P('#31407f', poly([[76, 92], [82, 106], [72, 101]])), P(grad(g, 0, 4, 0, 102, c.hull), hull)], 2.6);
      g.save(); hull(g); g.clip(); if (c.pat) pattern(g, c.pat, 53, 79, 4, 102);
      g.fillStyle = 'rgba(70,80,150,0.24)'; g.fillRect(70, 0, 30, 110); g.fillStyle = c.belt; g.fillRect(40, 78, 60, 5); g.fillStyle = me1; g.fillRect(40, 84, 60, 6); g.restore();
      function glass(g) { g.beginPath(); g.moveTo(66, 26); g.bezierCurveTo(73, 34, 74, 48, 71, 58); g.quadraticCurveTo(66, 61, 61, 58); g.bezierCurveTo(58, 48, 59, 34, 66, 26); g.closePath(); }
      g.lineWidth = 4.6; g.strokeStyle = INK; glass(g); g.stroke(); g.fillStyle = paint ? grad(g, 0, 26, 0, 60, [c.glass[1], c.glass[0]]) : grad(g, 0, 26, 0, 60, ['#9ff6ff', '#2b6fd6']); g.fill(); fill(g, 'rgba(255,255,255,0.75)', E(63.4, 40, 1.8, 7.5, 0.1));
      if (kit === 'goggle') { sharkEye(g, 60, 19, 0.62, 1); sharkEye(g, 72, 19, 0.62, -1); sharkMouth(g, 66, 72, 11.5, 7.6, 0); }
      if (kit === 'hanakan') emblem(g, 66, 74, 0.66);
      if (kit === 'hoshimimi') { lamp(g, 50, 50, 0.66, t); lamp(g, 82, 50, 0.66, t); }
      if (NOSE[kit]) { g.save(); g.translate(66, 7); g.scale(0.8, 0.8); NOSE[kit](g, 19, t); g.restore(); }
    },
    hikouki: function (g, paint, kit, jt, q) {
      var c = PAINT[paint] || PAINT[''], t = q.t, nose = [126, 14], back = kit === 'phones' ? [-4, 24] : [6, 34], low = kit === 'phones' ? [34, 92] : [36, 82], fold = [48, 50], keel = [62, 60], top = paint ? grad(g, 10, 40, 126, 14, c.hull.slice().reverse()) : grad(g, 0, 14, 60, 54, ['#ffffff', '#e3eefc']), un = paint ? grad(g, 60, 30, 40, 82, [c.fin, c.fin2]) : grad(g, 60, 30, 40, 82, ['#c9def8', '#8fb3e6']);
      if (jt) { outlined(g, [P('#7f8fae', function (g) { g.save(); g.translate(28, 57); g.rotate(1.22); rr(g, -10, -4, 20, 9, 3); g.restore(); })], 2.4); }
      if (kit === 'crown') { g.save(); g.translate(64, 32); g.rotate(-0.12); g.scale(-1, 1); dragonWing(g, 1.16, t == null ? 0.3 : Math.sin(t * 7), paint ? c.fin : '#8a5cff', paint ? c.fin2 : '#4a2f9c'); g.restore(); }
      g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 6; poly([nose, back, fold, low])(g); g.stroke();
      fill(g, top, poly([nose, back, fold])); fill(g, un, poly([nose, fold, low])); fill(g, paint ? c.fin2 : '#6f97d6', poly([fold, low, keel]));
      g.save(); poly([nose, back, fold])(g); g.clip();
      if (c.pat) { g.save(); g.translate(66, 32); g.rotate(1.38); pattern(g, c.pat, -26, 26, -62, 62); g.restore(); } else { fill(g, me(), poly([[14, 33], [30, 30.5], [66, 45], [50, 50]])); fill(g, INK, poly([[36, 29.6], [41, 28.8], [76, 41.4], [71, 43.4]])); }
      if (kit === 'ribbonh') { g.save(); g.translate(62, 32); g.rotate(1.1); outlined(g, [P('#ffe23e', boltP(0, 0, 1.0, 1))], 2); g.restore(); }
      g.restore();
      g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(nose[0], nose[1]); g.lineTo(fold[0], fold[1]); g.stroke(); g.strokeStyle = paint ? c.trim : 'rgba(255,255,255,0.95)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(118, 14.6); g.lineTo(back[0] + 28, back[1] - 5.4); g.stroke();
      if (kit === 'phones') outlined(g, [P(paint ? c.trim : me(), poly([[-4, 24], [-9, 4], [30, 17.6]])), P(paint ? c.trim : me(), poly([[34, 92], [30, 109], [59, 69]]))], 2.4);      // つばさの はしを 折って立てる
      if (kit === 'goggle') { g.save(); g.translate(98, 21.4); g.rotate(-0.2); sharkEye(g, 0, 0, 0.86, -1); g.restore(); g.save(); poly([nose, fold, low])(g); g.clip(); sharkMouth(g, 88, 34, 25, 8.6, -0.42); g.restore(); }
      if (kit === 'hanakan') { g.save(); g.translate(60, 34); g.rotate(-0.16); g.scale(1, 0.72); emblem(g, 0, 0, 1); g.restore(); }
      if (kit === 'hoshimimi') { g.save(); g.translate(100, 22); g.rotate(1.22); lamp(g, 0, 0, 0.74, t); g.restore(); g.save(); g.translate(84, 42); g.rotate(1.22); lamp(g, 0, 0, 0.74, t == null ? t : t + 1); g.restore(); }
      if (NOSE[kit]) { g.save(); g.translate(122, 15.4); g.rotate(1.27); g.scale(0.74, 0.74); NOSE[kit](g, 17, t); g.restore(); }
    },
  };
  // 炎の出る所 [x, y, むき, 太さ, 長さ]。紙ひこうきは、いつも少し出ている
  var JETAT = { rocket: [[50, 101, 0, 1.02, 1.2]], glider: [[58, 98, 0, 0.62, 1.3], [74, 98, 0, 0.62, 1.3]], hikouki: [[25, 58, 1.22, 0.86, 1]] };
  function jets(g, id, jt, q) { JETAT[id].forEach(function (p, i) { g.save(); g.translate(p[0], p[1]); g.rotate(p[2]); jet(g, jt, p[3], id === 'hikouki' ? Math.max(0.6, q.flame) : q.flame * p[4], q.t == null ? null : q.t + i); g.restore(); }); }
  // うごく所の無い1まい絵のときの 部品の形（artchara.js の poses と同じ）
  function partsOf(pose) { return { sweep: pose === 'up' ? 1 : 0, flame: pose === 'up' || pose === 'joy' ? 0.64 : 0 }; }
  // 乗り物を かざりごと描く。毎フレーム線から描くと重いので、動かない組み合わせは控えを写す（動くのは ドリル・レーダー・プロペラ・りゅうの つばさ・ライト・噴射・グライダーの つばさ）
  var RSP = {}, RSN = 0, MOVE = { kaizoku: 1, magic: 1, straw: 1, crown: 1, hoshimimi: 1 }, RP = 60;
  function ride(g, id, on, q, live) {
    var kit = on.head || '', paint = on.neck || '', jt = on.tail || '', key, c, h, sw = id === 'glider' ? Math.round(clamp(q.sweep, 0, 1.4) * 5) / 5 : 0;
    g.lineJoin = g.lineCap = 'round';
    if (jt) jets(g, id, jt, q);
    if (live || MOVE[kit] || typeof document === 'undefined') { CRAFT[id](g, paint, kit, jt, q); return; }
    key = [id, paint, kit, jt ? 1 : 0, sw, me()].join();
    c = RSP[key];
    if (!c) {
      if (++RSN > 24) { RSP = {}; RSN = 1; }
      c = RSP[key] = document.createElement('canvas'); c.width = (132 + RP * 2) * 2.2; c.height = (140 + RP * 2) * 2.2; h = c.getContext('2d'); h.scale(2.2, 2.2); h.translate(RP, RP); h.lineJoin = h.lineCap = 'round'; CRAFT[id](h, paint, kit, jt, { sweep: sw, flame: 0, t: null });
    }
    g.drawImage(c, -RP, -RP, c.width / 2.2, c.height / 2.2);
  }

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
    if (RIDE[id]) {                                        // 乗り物：もとの絵の上に、機体ごと描く（うしろの層では何もしない）
      a = o.parts || partsOf(pose);
      if (o.layer !== 'back' && (on.neck || on.head || on.tail)) ride(ctx, id, on, { sweep: a.sweep || 0, flame: a.flame || 0, t: t }, o.live);
    } else if (o.layer === 'back') {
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
  function trail(g, id, pts, n, u, gear, t, ribbon, chara) {
    var i, s, a, big = 1 + 0.09 * (gear || 1), p;
    if (!id || n < 2) return false;
    if (RIDE[chara]) return jetTrail(g, id, pts, n, u, big, t, ribbon);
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
  // 乗り物の とんだ あと：噴射と同じ色の光の すじ（◆ ハートや さくらではなく、ジェットの あとに見えるもの）
  function jetTrail(g, id, pts, n, u, big, t, ribbon) {
    var c = JET[id], i, p, s, a = g.globalAlpha;
    t = t || 0;
    if (id === 'niji') { var ex = pts[n - 1].x - pts[0].x, ey = pts[n - 1].y - pts[0].y, el = Math.sqrt(ex * ex + ey * ey) || 1; for (i = 0; i < 6; i++) { s = (i - 2.5) * 5.4 * big * u; band(g, pts, n, 6.6 * big * u, RAIN[i], -ey / el * s, ex / el * s, ribbon); } return true; }      // 進むむきに 直角に ならべる（ロケットの あとは 下へ のびるので）
    if (id === 'onpu') { for (i = n - 1; i >= 1; i--) { p = pts[i]; s = (9 + 15 * i / n) * u * (1 + 0.16 * Math.sin(t * 13 - i * 1.3)); g.globalAlpha = a * (1 - 0.8 * i / n); g.strokeStyle = i % 2 ? '#ff8fe0' : '#8ffaff'; g.lineWidth = 4 * u; g.beginPath(); g.arc(p.x, p.y, s, 0, TAU); g.stroke(); } g.globalAlpha = a; return true; }
    g.globalAlpha = a * 0.6; band(g, pts, n, 34 * big * u, c[0], 0, 0, ribbon, 2); g.globalAlpha = a * 0.92; band(g, pts, n, 20 * big * u, c[1], 0, 0, ribbon, 0); g.globalAlpha = a; band(g, pts, Math.max(2, Math.round(n * 0.7)), 9 * big * u, c[2], 0, 0, ribbon, 0);
    if (id === 'inazuma') { g.lineJoin = 'miter'; g.miterLimit = 6; s = pts.filter(function (q, j) { return j < n && j % 3 === 0; }); if (s.length > 1) bolt(g, s, s.length, u, 17 * big, t); g.strokeStyle = '#4a22c8'; g.lineWidth = 7 * u; g.stroke(); g.strokeStyle = '#fff6a8'; g.lineWidth = 3.4 * u; g.stroke(); }
    else if (id === 'ashiato' || id === 'kinboshi') for (i = 1; i < n; i += 2) { p = pts[i]; s = (9 - 4 * i / n) * u * (0.8 + 0.3 * Math.sin(t * 9 + i)); if (id === 'ashiato') star(g, p.x + 16 * u * Math.sin(i * 2.4), p.y + 13 * u * Math.cos(i * 1.9), s, i % 4 === 1 ? '#ffe066' : '#ffffff', t * 2 + i); else star4(g, p.x + 13 * u * Math.sin(i * 2.4 + t * 3), p.y + 11 * u * Math.cos(i * 1.9), s * 1.5); }
    else if (id === 'sakura') for (i = 1; i < n; i++) { p = pts[i]; s = ((t * 2.1 + i * 0.37) % 1); g.globalAlpha = a * (1 - s); g.strokeStyle = ['#ffe066', '#ff8fb8', '#8fe8ff', '#b6ffa8'][i % 4]; g.lineWidth = 3.2 * u; g.lineCap = 'round'; var an = i * 2.4 + t, r0 = (7 + 20 * s) * u; g.beginPath(); g.moveTo(p.x + Math.cos(an) * r0, p.y + Math.sin(an) * r0); g.lineTo(p.x + Math.cos(an) * (r0 + 9 * u), p.y + Math.sin(an) * (r0 + 9 * u)); g.stroke(); g.globalAlpha = a; }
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
  function wave(g, id, x, y, k, t, chara) {
    if (RIDE[chara]) return;                               // 乗り物は、かわりに 噴射の炎が出る
    var pts = [], i, q;
    for (i = 0; i < 11; i++) { q = i / 10; pts.push({ x: x - (8 + 78 * q) * k, y: y + (4 + 30 * q * q + 13 * q * Math.sin(t * 3.4 - q * 5)) * k }); }
    trail(g, id, pts, 11, k * 0.95, 2, t, ribbonOn(g)); g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 1まいの絵（図鑑・きがえ・もらった！）
  var pics = {};
  //   ◆ icon(id, px, chara)。乗り物なら：機体の色＝その色の機体、機首・つばさ＝付けた所の大写し、噴射＝炎の大写し
  function icon(id, px, chara) {
    var e = BY[id], k = px || 96, rd = RIDE[chara || cur] ? chara || cur : '', key = id + k + rd + (rd ? me() : ''), c, g, i, pts;
    if (!e || typeof document === 'undefined') return null;
    if (pics[key]) return pics[key];
    if (rd) return (pics[key] = rideIcon(id, e.slot, rd, k));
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

  // [中心 x, y, 倍率, むき]：機体の色／機首・つばさ／噴射
  var SHOT = { rocket: { neck: [50, 55, 0.77, 0.3], head: [50, 54, 0.88, 0] }, glider: { neck: [66, 57, 0.76, 0.3], head: [66, 54, 0.86, 0] }, hikouki: { neck: [64, 48, 0.72, 0], head: [66, 46, 0.7, 0] } };
  var NEAR = { kaizoku: 0.78, magic: 0.76, straw: 0.86, hoshimimi: 0.8, phones: 0.84, crown: 0.76 }, UP = { kaizoku: -15, magic: -18, straw: -9, hoshimimi: -14 };
  function rideIcon(id, slot, rd, k) {
    var c = document.createElement('canvas'), g, v = SHOT[rd][slot] || SHOT[rd].neck, z = v[2] * (rd === 'hikouki' ? 1 : NEAR[id] || 1), on = {};
    c.width = c.height = k * 2; c.w = c.h = k; g = c.getContext('2d'); g.scale(k * 2 / 96, k * 2 / 96); g.lineJoin = g.lineCap = 'round';
    on[slot] = id;
    if (slot === 'tail') { g.translate(60, 14); g.rotate(0.42); g.save(); g.translate(0, 10); jet(g, id, 1.42, 0.86, 0.3); g.restore(); outlined(g, [P('#7f8fae', function (g) { rr(g, -17, -5, 34, 15, 4); }), P('#c7d2e6', function (g) { rr(g, -12, -11, 24, 9, 3); })], 2.6); return c; }
    g.translate(48, 48); g.rotate(v[3]); g.scale(z, z); g.translate(-v[0], -v[1] - (rd === 'hikouki' ? 0 : UP[id] || 0));
    CRAFT[rd](g, on.neck || '', on.head || '', '', { sweep: 0.5, flame: 1, t: 0.14 });
    return c;
  }

  // とんだ あとの1つぶ（ふみきった所で はじける。render.js）。つぶの無いもの（にじ・いなずま・金の ながれ星）は null
  function bit(id, i, chara) {
    var key = 'bit' + id + i, c, g;
    if (!BIT[id] || RIDE[chara] || typeof document === 'undefined') return null;      // 乗り物では、つぶを まかない（噴射の光だけ）
    if (pics[key]) return pics[key];
    c = document.createElement('canvas'); c.width = c.height = 72; c.w = c.h = 36; g = c.getContext('2d'); g.scale(2, 2); g.lineJoin = g.lineCap = 'round';
    BIT[id](g, 18, 18, 10.5, 0.2, i);
    return (pics[key] = c);
  }

  NB.Deco = {
    LIST: LIST, ORDER: ORDER, get: function (id) { return BY[id] || null; }, name: name, SLOTS: ['head', 'neck', 'tail'],
    draw: draw, icon: icon, bit: bit, trail: trail, wave: wave, cloth: function (on, chara) { return (on && !RIDE[chara] && CLOTH[on.neck]) || null; },
    OWN_MIN: OWN_MIN, FIX_N: FIX_N, repair: repair, next: next, earn: earn, wear: wear, off: off, put: setOn, order: order, rides: function (chara) { return !!RIDE[chara]; }, rider: rider, count: function (save) { return count(repair(save)); },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Deco;
})();
