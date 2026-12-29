/*
 * ほしのぼり — プレイをまたぐ記録（spec §7・§9-2・§11）。DOM に依存しない（Node からも require できる）。
 * 保存の形（profile.games.nobori）・ゴーストの相手えらびとメダル・その子の基準高度（ref）とゾーンの境目・そらランク。
 *
 *   var save = NB.Meta.open(profile);                      // 保存を開く（古い形 v1 は読んで直す）
 *   var zones = NB.Meta.zones(save, grade, way);           // { ref, fixed, blend, list:[{ id, from }], sky:[{ id, from, tier, look, dark }] }  空の段の境目（m）。段は どの道でも同じ。sky は、その道（ways.js）の空の絵の境目。way を省くと sky は list と同じ
 *   var a = NB.Meta.tokuSky(list, frac);                   // とっくん（問題の進み frac 0〜1）で見せる空の高さ（m）
 *   var opp = NB.Meta.opponent(save, now);                 // null | { kind, alt, series, far, t, old }  この回の相手。名前と中身は いつも同じ（うそをつかない）
 *      //   小5：'silver' ＝ きのうのベスト（きょう まだ こえていない間）→ 'best' ＝ 自己ベスト。小2：'last' ＝ ひとつ前の回（さっきの じぶん。old ＝ 前の日の回なので「まえの じぶん」）
 *      //   ■ 2〜4回目と、相手が いつもの高さの RIVAL_FAR 倍より高いときは、'last'（前の回）か 'usual'（いつもの高さの回）：ずっと上にいて追いつけない相手を出さない（docs/spec-final2.md 4.7）
 *      //   far ＝ さいごに遊んだ日が「きのう」ではない（「この前のベスト」と言う）
 *   var w = NB.Meta.rawUsual(save);                        // 金の輪（全問正解）の分をのぞいた いつもの高さ。run.raw ＝ その回の、輪の分を足す前の高さ
 *   var u = NB.Meta.usual(save);                           // その子の いつもの高さ（直近10プレイのまん中。まだ少なければ 0 か、少ないなりの まん中）
 *   var res = NB.Meta.finish(save, grade, run, opp, now, extra);  // run = { alt, series, t } を保存に入れる
 *      // extra = { jump（ラストジャンプで たびに足す m）, con（この回の星座さがし。stars.js）, ok（きれいに答えた数） }。無いとき（tools/seed-profile.js）は、星座を1つ見つけた回とみなす
 *      → { best（この回の前の自己ベスト）, newBest, first（1回目）, last（ひとつ前の回の高さ）, day: null | { alt, far, win, fresh }（きのうのベストと、こえたか。fresh ＝ きょう はじめて こえた）, ghost: null | { kind, alt, win, diff, far, old },
 *          medal: null | 'silver'（きのうのベストを こえた）|'gold'（新記録。どちらも1日1回。medals ＝この回に取った全部）, refSet（基準高度が決まった）,
 *          rankUp: null | { rank, ref, before }, zone（この回に届いたゾーンの番号）, nextZone: null | { id, from },
 *          usual（この回を入れる前の いつもの高さ。まだ無ければ 0）, usualUp: null | { from, to }（いつもの高さが、これまでの最高を USUAL_UP こえた。1日1回まで）,
 *          collect: null | { zoo:[図鑑に増えた id…], charas:[なかまになった id…], moon, star（見つけた星座。stars.js の found） }（collect.js） }
 *   var r = NB.Meta.addNao(save, t, m, sessions);          // なおし：時刻 t の回の高さに m を足す（同じ回の控えを ぜんぶ・遊んだ記録も）→ { alt, newBest }
 *
 *   var res = NB.Meta.finishToku(save, grade, run, now, extra);   // とっくんの1回：たびと図鑑にだけ足す（ベスト・相手・いつもの高さ・基準高度には入れない）
 *   var res = NB.Meta.finishJiku(save, grade, run, now, extra);   // じっくり（時計なし・15問）の1回：たび・図鑑・道に足し、じっくりだけの さいこう（jikuBest）を くらべる（newBest は その話。時計ありの記録とは まぜない）
 *
 * 保存の形（v5。v4 との ちがい：第9版で ×5〜×8 と「短い時計・5〜10問の延長」にしたので、高さの物差しと、1回の長さが変わった。v4 の保存を開くときに、同じ力の子が 新しい決まりで とぶ高さに直す
 *   （conv5。学年べつの点 tune.js の V5）。むかしの自分の1秒ごとの高さは、新しい時計の長さに ちぢめる。たびは同じ割合で。延長の さいこう（問数）は ×0.37。2回目に開いても変わらない。
 *   ここから下は、前の版の話：v4。v3 との ちがいは高さの物差しだけ：第8版で、はじめの3問の +40m をやめて「つづけるほど1歩が大きい」式にした。
 *   v3 の保存を開くときに、ベスト・ゴーストの控え・基準高度・いつもの高さ・遊んだ記録（profile.sessions の score）を、同じ力の子が新しい式で とぶ高さに直す（conv4。tune.js の V4）。
 *   たび（total・tabiGoal）は、進んだ割合が変わらないように同じ比で。メダル・図鑑・勝ち負けは そのまま。v2 → v3 は、どの回にも 200m を足す（前の版の決まり）。続けて2つとも直る）:
 *   plays（遊んだ回数）, flights（いまの物差しで遊んだ回数）, best（1プレイの最高高度 m）, total（累計の高さ＝つきまでの たび）,
 *   ref（基準高度。0＝まだ決まっていない。4 回目で決め、10 回目までは下げることだけある。上がるのは そらランクが上がるときだけ）, rank（そらランク）,
 *   firstAlt（1回目の高度。基準が決まるまでの空の境目にだけ使う）, refSamples（2〜10 回目の高度）, hist（ref が決まってからの直近 10 プレイの高度）,
 *   lastRun / bestRun / dayBest / dayMedian（ゴースト用。{ alt, series:[1秒ごとの高度], t }）, day（dayBest・dayMedian の日）,
 *   today { date, runs:[run…], medals:[kind…] }（きょうの回と、きょう取ったメダル）,
 *   hi（小5か。相手の決まりが学年でちがうので、開くときに控える）, recent（直近 10 プレイ。いつもの高さに使う）, usualHi・usualD（いつもの高さの これまでの最高と、のびたと言った日）,
 *   medals { bronze, silver, gold }（これまでに取った数。bronze は前の版のぶんだけ）, chara,
 *   lastWay（さいごの遊び方 'clock' ＝ 時計あり｜'calm' ＝ 時計なし。'' ＝ まだ。ランチャーのホームが、どちらの自己ベストを出すかに使う）,
 *   clk（1 ＝ 目安よりゆっくりな小5として「時計あり」を遊びはじめた子。時計が長い PLAY_SEC5S。速くなっても もどさない：上手になったのに 時計が短くなって記録が下がらないように）,
 *   play（えらんだ遊び方 'fly'|'jiku'。'' ＝ まだ）, jikuBest・jikuN・jikuLast（じっくりの さいこう・回数・前の回）, kakera（もらった 星のかけら。分かれ道の「むずかしい みち」の宝）,
 *   way（道すじ。ways.js）, overBest（延長フライトの さいこう）, metN（道ごとに段へ届いた回数。図鑑の会い方。collect.js）,
 *   stars・con・oks（星座さがし。stars.js）, toku・tokuAt・tokuMs（とっくん。toku.js）, focus・focusOld・starHi・low・polHi・prev・nearKind（結果で なにを言うかの控え。news.js）
 * v1（核の試作）の best / bestRun / lastRun は、高さの物差しがちがう（その子の目安 par.T で重みづけしていた）ので引きつがない
 * （bestV1 に控えるだけ）。plays・total・chara は引きつぐ。
 *
 * 日付の境目は午前3時（KG.Learn と同じ。夜ふかしの回が次の日にならない）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var DAY_SHIFT = 3 * 3600000;
  var ZONE_IDS = ['town', 'cloud', 'sunset', 'stars', 'aurora', 'moon'], FAR_IDS = ['far1', 'far2', 'far3', 'far4'];      // FAR ＝ ゴールの星の先（way を渡したときだけ。ランチャーは 6つのまま）
  var RUNGS = ['bronze', 'silver', 'gold'];            // bronze は、前の版で取った分の数だけが残る

  var DEFAULTS = {
    v: 5, play: '', lastWay: '', clk: 0, jikuBest: 0, jikuN: 0, jikuLast: 0, kakera: 0, way: null, tokuRuns: 0, overBest: 0, metN: null, plays: 0, flights: 0, best: 0, total: 0,
    ref: 0, rank: 0, firstAlt: 0, refSamples: [], hist: [],
    lastRun: null, bestRun: null, dayBest: null, dayMedian: null, day: '',
    today: null, medals: null, chara: '',
    per: '',                 // 結果の秒数に出した計算（「いま のばしている計算」がまだ決まらない間。news.js）
    hi: false,
    stars: null, con: null, oks: null,                                                                     // 星座さがし（stars.js）
    focus: null, focusOld: null, starHi: null, low: null, polHi: 0, prev: null, nearKind: '',              // 結果の知らせ（news.js）
    // あつめるもの（図鑑・たび・キャラクター・タイムアタックの控え）は collect.js
    zoo: null, zoneDays: null, tabiGoal: 0, charas: null, drills: null, seen: null,
    recent: null, usualHi: 0, usualD: '', toku: null, tokuAt: null, tokuMs: null, perMs: 0, fastHi: 0,
  };

  function T() { return NB.Tune; }
  function isRun(r) { return !!r && typeof r.alt === 'number' && isFinite(r.alt) && Array.isArray(r.series) && r.series.length > 0; }
  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }
  function median(a) {
    if (!a.length) return 0;
    var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(t) {
    var d = new Date(t - DAY_SHIFT);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function newToday(date) { return { date: date, runs: [], medals: [] }; }

  // ---------------------------------------------------------------- 保存を開く・直す

  // v2 → v3：打ち上げの LIFT_SUM を、これまでの記録に足す（上の「保存の形」）。同じ回の控えが何か所にもあるので、2重に足さないように印をつけて回る
  function lift(g, profile) {
    var B = 200, seen = [], was = g.ref > 0 ? g.ref : 0, k;
    function up(r) {
      if (!isRun(r) || seen.indexOf(r) >= 0) return;
      seen.push(r);
      var n = Math.min(12, r.series.length - 1);
      r.alt += B;
      r.series = r.series.map(function (a, i) { return Math.round(a + B * (n > 0 ? Math.min(1, i / n) : 1)); });
    }
    ['lastRun', 'bestRun', 'dayBest', 'dayMedian'].forEach(function (x) { up(g[x]); });
    (g.recent || []).forEach(up);
    if (g.today) g.today.runs.forEach(up);
    ['best', 'ref', 'firstAlt', 'usualHi'].forEach(function (x) { if (g[x] > 0) g[x] += B; });
    ['refSamples', 'hist'].forEach(function (x) { g[x] = g[x].map(function (a) { return a + B; }); });
    if (was > 0) { k = g.ref / was; g.total = Math.min(1e7, Math.round(g.total * k)); g.tabiGoal = Math.round(num(g.tabiGoal, 0) * k); }
    if (profile && Array.isArray(profile.sessions)) profile.sessions.forEach(function (x) { if (x && x.game === 'nobori' && !x.mode && num(x.score, 0) > 0) x.score = Math.round(x.score + B); });
    g.v = 3;
  }
  // v3 → v4：同じ力の子が、前の式で a m とんだ回は、新しい式では何 m か（tune.js の V4 ＝ 早回しで合わせた点を、直線でつなぐ）
  function conv4(a) {
    var q = T().V4, i;
    if (!(a > 0)) return a;
    for (i = 1; i < q.length - 1 && a > q[i][0]; i++) { /* その区間へ */ }
    return Math.max(1, Math.round(q[i - 1][1] + (a - q[i - 1][0]) * (q[i][1] - q[i - 1][1]) / (q[i][0] - q[i - 1][0])));
  }
  function rescale(g, profile) {
    var seen = [], was = g.ref > 0 ? g.ref : 0, was1 = g.firstAlt, k;
    function up(r) {
      if (!isRun(r) || seen.indexOf(r) >= 0) return;
      seen.push(r);
      var to = conv4(r.alt), f = to / Math.max(1, r.alt);
      // のぼり方の形も新しい式に合わせる（前は はじめの6問で200m。いまは 後ろほど大きい）：むかしの自分が、出だしだけ ずっと上に見えないように
      r.series = r.series.map(function (a, i) { var x = r.series.length > 1 ? i / (r.series.length - 1) : 1; return Math.round(Math.min(a * f, to * (0.25 * x + 0.75 * Math.pow(x, 1.35)) + 45 * Math.min(1, i / 9) * (1 - x))); });
      r.series[r.series.length - 1] = to;
      r.alt = to;
      if (num(r.raw, 0) > 0) r.raw = Math.round(r.raw * f);
    }
    ['lastRun', 'bestRun', 'dayBest', 'dayMedian'].forEach(function (x) { up(g[x]); });
    (g.recent || []).forEach(up);
    if (g.today) g.today.runs.forEach(up);
    ['best', 'ref', 'firstAlt', 'usualHi'].forEach(function (x) { if (g[x] > 0) g[x] = conv4(g[x]); });
    ['refSamples', 'hist'].forEach(function (x) { g[x] = g[x].map(conv4); });
    k = was > 0 ? g.ref / was : was1 > 0 ? g.firstAlt / was1 : 1;
    if (g.total > 0) { g.total = Math.min(1e7, Math.round(g.total * k)); g.tabiGoal = Math.round(num(g.tabiGoal, 0) * k); }
    if (profile && Array.isArray(profile.sessions)) profile.sessions.forEach(function (x) { if (x && x.game === 'nobori' && !x.mode && num(x.score, 0) > 0) x.score = conv4(x.score); });
    g.v = 4;
  }

  // v4 → v5：高さは学年べつの点（tune.js の V5）。じっくり（時計なし15問）の さいこうは V5.jiku の倍
  function conv5(a, hi) {
    var q = hi ? T().V5.g5 : T().V5.g2, i;
    if (!(a > 0)) return a;
    for (i = 1; i < q.length - 1 && a > q[i][0]; i++) { /* その区間へ */ }
    return Math.max(1, Math.round(q[i - 1][1] + (a - q[i - 1][0]) * (q[i][1] - q[i - 1][1]) / (q[i][0] - q[i - 1][0])));
  }
  function rescale5(g, profile) {
    var hi = profile && profile.grade != null ? profile.grade >= 4 : !!g.hi, seen = [], was = g.ref > 0 ? g.ref : 0, was1 = g.firstAlt, k, len = (hi ? T().PLAY_SEC5W : T().PLAY_SEC) / 60, jk = hi ? T().V5.jiku5 : T().V5.jiku2;
    function c(a) { return conv5(a, hi); }
    function up(r) {
      if (!isRun(r) || seen.indexOf(r) >= 0) return;
      seen.push(r);
      var from = Math.max(1, r.alt), to = c(r.alt), s = r.series, n = Math.max(1, Math.round((s.length - 1) * len)), out = [], i, x, a;
      for (i = 0; i <= n; i++) { x = i / n * (s.length - 1); a = s[Math.floor(x)] + (s[Math.min(s.length - 1, Math.floor(x) + 1)] - s[Math.floor(x)]) * (x - Math.floor(x)); out.push(Math.round(to * Math.pow(Math.min(1, Math.max(0, a / from)), 1.2))); }
      for (i = 1; i <= n; i++) out[i] = Math.max(out[i], out[i - 1]);
      out[n] = to;
      r.series = out; r.alt = to;
      if (num(r.raw, 0) > 0) r.raw = Math.round(r.raw * to / from);
    }
    ['lastRun', 'bestRun', 'dayBest', 'dayMedian'].forEach(function (x) { up(g[x]); });
    (g.recent || []).forEach(up);
    if (g.today) g.today.runs.forEach(up);
    ['best', 'ref', 'firstAlt', 'usualHi'].forEach(function (x) { if (g[x] > 0) g[x] = c(g[x]); });
    ['refSamples', 'hist'].forEach(function (x) { g[x] = g[x].map(c); });
    ['jikuBest', 'jikuLast'].forEach(function (x) { if (g[x] > 0) g[x] = Math.round(g[x] * jk); });
    g.overBest = Math.min(T().OVER_MAX, Math.round(num(g.overBest, 0) * 0.37));
    k = was > 0 ? g.ref / was : was1 > 0 ? g.firstAlt / was1 : 1;
    if (g.total > 0) { g.total = Math.min(1e7, Math.round(g.total * k)); g.tabiGoal = Math.round(num(g.tabiGoal, 0) * k); }
    if (profile && Array.isArray(profile.sessions)) profile.sessions.forEach(function (x) {
      if (!x || x.game !== 'nobori') return;
      if (!x.mode && num(x.score, 0) > 0) x.score = c(x.score);
      if (x.mode === 'jiku' && num(x.alt, 0) > 0) x.alt = Math.round(x.alt * jk);
    });
    g.v = 5;
  }

  function repair(g, profile) {
    if (num(g.v, 1) < 2) {
      // v1（核の試作）：高さの物差しがちがうので、最高高度とゴーストは引きつがない
      if (num(g.best, 0) > 0) g.bestV1 = g.best;
      g.best = 0; g.bestRun = null; g.lastRun = null;
      g.flights = 0; g.ref = 0; g.rank = 0;
      g.v = 5;
    }
    g.plays = Math.max(0, Math.floor(num(g.plays, 0)));
    g.flights = Math.max(0, Math.floor(num(g.flights, 0)));
    g.best = Math.max(0, Math.round(num(g.best, 0)));
    g.total = Math.min(1e7, Math.max(0, Math.round(num(g.total, 0))));          // 上限は、こわれた保存（けた外れの数）で行き先の計算が止まらないため
    g.ref = Math.max(0, Math.round(num(g.ref, 0)));
    g.rank = Math.max(0, Math.floor(num(g.rank, 0)));
    g.firstAlt = Math.max(0, Math.round(num(g.firstAlt, 0)));
    if (!Array.isArray(g.refSamples)) g.refSamples = [];
    if (!Array.isArray(g.hist)) g.hist = [];
    g.refSamples = g.refSamples.filter(function (x) { return num(x, -1) >= 0; }).slice(0, T().REF_PLAYS);
    g.hist = g.hist.filter(function (x) { return num(x, -1) >= 0; }).slice(-T().RANK_WINDOW);
    ['lastRun', 'bestRun', 'dayBest', 'dayMedian'].forEach(function (k) { if (!isRun(g[k])) g[k] = null; });
    if (typeof g.day !== 'string') g.day = '';
    if (!g.medals || typeof g.medals !== 'object') g.medals = {};
    RUNGS.forEach(function (k) { g.medals[k] = Math.max(0, Math.floor(num(g.medals[k], 0))); });
    var td = g.today;
    if (!td || typeof td !== 'object' || typeof td.date !== 'string') g.today = null;
    else {
      td.runs = Array.isArray(td.runs) ? td.runs.filter(isRun) : [];
      td.medals = Array.isArray(td.medals) ? td.medals.filter(function (k) { return RUNGS.indexOf(k) >= 0; }) : [];
    }
    // 直近 10 プレイ：控えの無い古い保存は、残っているゴーストの回から作る
    if (Array.isArray(g.recent)) g.recent = g.recent.filter(isRun).slice(-T().RECENT_RUNS);
    else {
      var had = {};
      g.recent = [g.dayMedian, g.dayBest].concat(g.today ? g.today.runs : [], [g.lastRun]).filter(function (r) { if (!isRun(r) || had[r.t]) return false; had[r.t] = true; return true; })
        .sort(function (a, b) { return a.t - b.t; }).slice(-T().RECENT_RUNS);
    }
    g.usualHi = Math.max(0, Math.round(num(g.usualHi, 0)));
    if (typeof g.usualD !== 'string') g.usualD = '';
    if (num(g.v, 1) < 3) lift(g, profile);
    if (num(g.v, 1) < 4) rescale(g, profile);
    if (num(g.v, 1) < 5) rescale5(g, profile);
    if (g.play !== 'fly' && g.play !== 'jiku') g.play = '';
    g.clk = g.clk ? 1 : 0;
    if (g.lastWay !== 'clock' && g.lastWay !== 'calm') g.lastWay = '';
    ['jikuBest', 'jikuN', 'jikuLast', 'kakera'].forEach(function (k) { g[k] = Math.max(0, Math.round(num(g[k], 0))); });
    g.overBest = Math.max(0, Math.floor(num(g.overBest, 0)));
    if (typeof g.chara !== 'string') g.chara = '';
    ['starHi', 'low'].forEach(function (k) { if (!g[k] || typeof g[k] !== 'object' || Array.isArray(g[k])) g[k] = {}; });
    var f = g.focus;
    if (f && (typeof f !== 'object' || typeof f.id !== 'string' || typeof f.from !== 'string' || !Array.isArray(f.pts))) g.focus = null;
    else if (f) f.pts = f.pts.filter(function (p) { return Array.isArray(p) && num(p[1], 0) > 0; });
    if (g.prev && (typeof g.prev !== 'object' || !(num(g.prev.n, 0) > 0))) g.prev = null;
    if (NB.Stars) NB.Stars.repair(g);
    if (NB.Toku) NB.Toku.repair(g);
    if (NB.Ways) NB.Ways.repair(g);
    if (NB.Collect) NB.Collect.repair(g);
    return g;
  }

  function open(profile) {
    var g = KG.Store.game(profile, 'nobori', { v: 1 });      // v の無い古い保存は v1 として読む
    repair(g, profile);
    g.hi = profile.grade >= 4;
    if (g.hi && g.charas && !g.charas.rocket) g.charas.rocket = true;        // 小5は、ロケットを はじめから選べる（日付でなく true ＝ たびで なかまになった子ではない印）
    return g;
  }

  // 日付が変わっていたら、前に遊んだ日のぶんを確定する（その日のベストと、まん中の回）
  function roll(save, now) {
    var key = dayKey(now), td = save.today;
    if (td && td.date === key) return false;
    if (td && td.runs.length) {
      var runs = td.runs.slice().sort(function (a, b) { return a.alt - b.alt; });
      save.dayBest = runs[runs.length - 1];
      save.dayMedian = runs[(runs.length - 1) >> 1];           // 回数が偶数なら低いほう（「ふつうの回」。勝てる距離にする）
      save.day = td.date;
    }
    save.today = newToday(key);
    return true;
  }

  // 遊んだ回の数（時計あり＋時計なし。はじめての回から時計なしの子もいる）
  function runs(save) { return (save.flights || 0) + (save.jikuN || 0); }

  // いつもの高さ：直近 10 プレイのまん中（偶数なら低いほう。まだ少ないうちは、あるだけで）
  function usual(save) {
    var a = (save.recent || []).map(function (r) { return r.alt; }).sort(function (x, y) { return x - y; });
    return a.length ? Math.round(a[(a.length - 1) >> 1]) : 0;
  }

  // 金の輪の分をのぞいた、いつもの高さ（金の輪の「少なくとも ここまで」に使う。輪の分を入れると、全問正解が続くたびに際限なく上がる）。4 回たまるまでは 0
  function rawUsual(save) {
    var a = (save.recent || []).map(function (r) { return num(r.raw, r.alt); });
    return a.length >= T().USUAL_MIN ? median(a) : 0;
  }

  // ---------------------------------------------------------------- ゾーン（その子の基準高度から）

  function nice(x) {
    var s = x < 100 ? 5 : x < 300 ? 10 : x < 1200 ? 50 : 100;
    return Math.max(s, Math.round(x / s) * s);
  }
  // 基準高度が決まるまで（1〜4 回目）の仮の基準：1回目は学年の仮の値、2回目からは それまでの回のまん中（仮の値の 半分〜1倍）
  function provisional(save, grade) {
    var tn = T(), p = grade >= 4 ? tn.REF_PROVISIONAL.g5 : tn.REF_PROVISIONAL.g2, a = (save.firstAlt > 0 ? [save.firstAlt] : []).concat(save.refSamples);
    return a.length ? Math.round(Math.max(p * 0.5, Math.min(p, median(a)))) : p;
  }
  function zones(save, grade, way) {
    var tn = T(), fixed = save.ref > 0, ref = Math.max(100, fixed ? save.ref : provisional(save, grade));
    var at = fixed ? tn.ZONE_AT : tn.ZONE_AT_PROVISIONAL, list = [{ id: ZONE_IDS[0], from: 0 }, { id: ZONE_IDS[1], from: tn.CLOUD_AT }], sky = [], i, v, look;
    for (i = 0; i < at.length; i++) {
      v = nice(ref * at[i]);
      if (v <= list[i + 1].from + 20) v = list[i + 1].from + 25;
      list.push({ id: ZONE_IDS[i + 2], from: v });
    }
    if (!way) sky = list.slice();
    else {
      (fixed ? tn.FAR_AT : tn.FAR_AT_PROVISIONAL).forEach(function (x, k) { list.push({ id: FAR_IDS[k], from: Math.max(nice(ref * x), list[k + 5].from + 25) }); });
      list.forEach(function (z, k) {
        var id = k < 6 ? way.tiers[k] : way.far[k - 6], mid = way.mids[k], m = mid ? Math.round(k === 4 ? (z.from + list[5].from) / 2 : ref * tn.SKY_LATE_AT[k - 2]) : 0;
        look = way.looks[id];
        sky.push({ id: id, from: z.from, tier: k, look: look, dark: !!look.dark });
        if (mid && m > z.from && m < list[k + 1].from) sky.push({ id: mid, from: m, tier: k, look: way.looks[mid], dark: !!way.looks[mid].dark });
      });
    }
    return { ref: ref, fixed: fixed, blend: Math.max(tn.ZONE_BLEND_MIN_M, ref * tn.ZONE_BLEND), list: list, sky: sky };
  }
  // とっくん・じっくり：問題の進み（0〜1）に合わせて、段0 → 段5（ゴールの星）を順に見せる。list ＝ zones().sky を渡すと、途中の絵（b）も1まいずつ数える（15問で9まい）
  function tokuSky(list, frac) {
    list = list.filter(function (z) { return !(z.tier > 5) && !/^far/.test(z.id); });
    var k = Math.max(0, Math.min(0.999, frac)) * list.length, i = Math.floor(k), a = list[i].from, b = i + 1 < list.length ? list[i + 1].from : a * 1.25;
    return a + (b - a) * (k - i);
  }
  function zoneOf(list, alt) {
    var k = 0, i;
    for (i = 0; i < list.length; i++) if (alt >= list[i].from) k = i;
    return k;
  }

  // ---------------------------------------------------------------- ゴースト（相手えらび）

  // 相手は うそをつかない：「きのうのベスト」なら きのうのベスト。ただし、追いつける相手にする：
  //   2〜4回目と、相手が いつもの高さの RIVAL_FAR 倍より高いときは、前の回か、いつもの高さの回（たまたまの大きな記録に、何回も続けて負けない）
  function opponent(save, now) {
    roll(save, now);
    var tn = T(), last = save.lastRun, day = save.dayBest, best = save.bestRun, far = !!save.day && dayKey(now - 86400000) !== save.day, top = topOf(save.today), us = usual(save), pick, c;
    function of(kind, run) { return { kind: kind, alt: run.alt, series: run.series, far: far, t: run.t, old: kind === 'last' && dayKey(run.t) !== dayKey(now) }; }
    if (!last) return null;
    // いつもの高さの回：直近の回のうち、高さが まん中のもの
    function mid() { return save.recent.slice().sort(function (a, b) { return Math.abs(a.alt - us) - Math.abs(b.alt - us) || b.t - a.t; })[0] || last; }
    function near() { return save.recent.length < 3 || (last.alt <= us * tn.RIVAL_FAR && last.alt >= us * 0.8) ? of('last', last) : of('usual', mid()); }
    if (!save.hi) return near();
    c = day && top < day.alt && !(best && best.t === day.t) ? ['silver', day] : best ? ['best', best] : null;
    pick = !c || save.flights < tn.RIVAL_FROM - 1 || c[1].alt > us * tn.RIVAL_FAR;
    return pick ? near() : of(c[0], c[1]);
  }
  function topOf(td) { return td.runs.reduce(function (a, r) { return Math.max(a, r.alt); }, 0); }      // きょうの いちばん

  // ---------------------------------------------------------------- 1プレイの結果を入れる

  function finish(save, grade, run, opp, now, extra) {
    var tn = T(), alt = Math.round(run.alt), usualWas = usual(save);       // usualWas＝この回を入れる前の いつもの高さ（入れたあとだと、この回そのものが まん中になって「いつもより +0m」になる）
    roll(save, now);
    var td = save.today;
    var db = save.dayBest, top = topOf(td);                 // きのうのベストと、きょう この回までの いちばん
    var res = { best: save.best, newBest: false, first: save.flights === 0, last: save.lastRun ? save.lastRun.alt : 0, day: null, ghost: null, medal: null, medals: [], refSet: false, rankUp: null, usualUp: null, usual: usualWas, zone: 0, nextZone: null, collect: null };
    if (opp) res.ghost = { kind: opp.kind, alt: Math.round(opp.alt), win: alt >= opp.alt, diff: Math.abs(alt - Math.round(opp.alt)), far: !!opp.far, old: !!opp.old };
    if (db) res.day = { alt: Math.round(db.alt), far: dayKey(now - 86400000) !== save.day, win: alt > db.alt, fresh: alt > db.alt && top <= db.alt };
    function medal(kind) { if (td.medals.indexOf(kind) >= 0) return; td.medals.push(kind); save.medals[kind] = (save.medals[kind] || 0) + 1; res.medals.push(kind); res.medal = kind; }
    if (res.day && res.day.win) medal('silver');

    // ---- 自己ベスト・累計
    save.plays++;
    save.flights++;
    if (save.flights === 1) save.firstAlt = alt;
    var jump = extra && extra.jump > 0 ? Math.round(extra.jump) : 0;       // ラストジャンプの分は、累計（つきまでの たび）にだけ足す
    save.total = Math.round(save.total + alt + jump);
    if (extra && num(extra.ok, -1) >= 0) { save.oks.push(extra.ok); if (save.oks.length > 5) save.oks.shift(); }
    if (alt > save.best) {
      res.newBest = save.best > 0;
      if (res.newBest) medal('gold');
      save.best = alt;
      save.bestRun = run;
    }
    save.lastRun = run;
    td.runs.push(run);
    if (td.runs.length > tn.DAY_RUNS_MAX) td.runs.shift();
    save.recent.push(run);
    if (save.recent.length > tn.RECENT_RUNS) save.recent.shift();

    // ---- いつもの高さが のびた：1回ごとの高さは ±20〜30% ゆれるので、直近 10 回のまん中が、これまでの最高を USUAL_UP こえた日だけ言う（1日1回）
    if (save.flights >= tn.USUAL_FROM) {
      var us = usual(save), dk = dayKey(now);
      if (!(save.usualHi > 0)) save.usualHi = us;
      else if (us >= save.usualHi * (1 + tn.USUAL_UP) && save.usualD !== dk) { res.usualUp = { from: save.usualHi, to: us }; save.usualHi = us; save.usualD = dk; }
    }

    // ---- 基準高度（2〜10 回目の中央値。1回目は操作になれる回なので入れない）
    var zBefore = zones(save, grade);
    if (extra && extra.way && NB.Ways) zBefore = zones(save, grade, NB.Ways.get(extra.way));      // とんだ道の境目（月の先の段も）
    res.zone = Math.max(zoneOf(zBefore.list, alt), extra && num(extra.tier, 0));                  // 長く いた空は、高さが足りなくても 次の空へ進む（frame.js の skyFlow）。着いた空は、見えた空
    res.nextZone = res.zone + 1 < zBefore.list.length ? zBefore.list[res.zone + 1] : null;
    // 4 回目で決めてゾーンを出し、そのあとも REF_PLAYS 回ぶんたまるまでは、まん中の値を取り直す。ただし下げるだけ
    // （1回ごとの高度は同じ力でも ±20〜30% ゆれる。たまたま良かった3回で決めて固定すると、オーロラと月が何週間も遠いままになった。
    //   上げるほうも取り直すと、4人に1人は「きのう着いた空に、きょうは同じ高さで着かない」が起きる。上げるのは そらランクだけ）
    var had = save.ref > 0;
    if (!(save.rank > 0) && save.refSamples.length < tn.REF_PLAYS) {
      if (save.flights >= 2) save.refSamples.push(alt);
      if (save.refSamples.length >= 3) {
        var mid = Math.max(tn.REF_MIN, Math.round(median(save.refSamples)));
        save.ref = had ? Math.min(save.ref, mid) : mid;
      }
      if (!had && save.ref > 0) { save.hist = []; res.refSet = true; }
    }
    if (had) {
      // ---- そらランク：直近 10 プレイの中央値が ref の 145% をこえたら1つ上がり、ref をその中央値に置き直す
      save.hist.push(alt);
      if (save.hist.length > tn.RANK_WINDOW) save.hist.shift();
      if (save.hist.length >= tn.RANK_WINDOW) {
        var med = median(save.hist);
        if (med > save.ref * tn.RANK_UP) {
          res.rankUp = { rank: save.rank + 1, ref: Math.round(med), before: save.ref };
          save.rank++;
          save.ref = Math.round(med);
          save.hist = [];
        }
      }
    }
    // ---- 図鑑・つきまでの たび・キャラクター（collect.js。届いたゾーンは、この回の境目で数える）
    if (extra && num(extra.over, 0) > save.overBest) save.overBest = extra.over;
    if (extra && extra.way && NB.Ways) NB.Ways.fly(save, extra.way, now);
    if (extra) extra.gotMedals = res.medals.length;
    if (NB.Collect) res.collect = NB.Collect.afterRun(save, grade, alt + jump, res.zone, now, extra);
    return res;
  }

  // なおし：直した分を、その回の高さに足す。同じ回の控えが何か所にもあるので、時刻で見分けて ぜんぶに（同じものを2回は足さない）
  function addNao(save, t, m, sessions) {
    var seen = [], alt = 0, was = save.best, hit = null;
    function up(r) { if (!isRun(r) || r.t !== t || seen.indexOf(r) >= 0) return; seen.push(r); r.alt += m; r.series = r.series.slice(0, -1).concat([r.alt]); alt = r.alt; hit = r; }
    m = Math.round(m);
    if (!(m > 0)) return { alt: 0, newBest: false };
    ['lastRun', 'bestRun'].forEach(function (k) { up(save[k]); });
    (save.recent || []).forEach(up);
    if (save.today) save.today.runs.forEach(up);
    if (!hit) return { alt: 0, newBest: false };
    ['hist', 'refSamples'].forEach(function (k) { var a = save[k]; if (a.length && a[a.length - 1] === alt - m) a[a.length - 1] = alt; });
    save.total = Math.round(save.total + m);
    if (save.flights === 1) save.firstAlt = alt;
    if (alt > save.best) { save.best = alt; save.bestRun = hit; }
    if (Array.isArray(sessions)) sessions.forEach(function (x) { if (x && x.game === 'nobori' && x.t === t && num(x.score, 0) > 0) x.score = alt; });
    return { alt: alt, newBest: alt > was && was > 0 && was !== alt - m };          // もともと この回が さいこうだったときは、新記録とは言わない
  }

  // とっくんの1回：たび・図鑑・道の控えだけ。相手・ベスト・いつもの高さ・基準高度・きょうの回には入れない（問題の出かたも時計もちがうので、くらべられない）
  function finishToku(save, grade, run, now, extra) {
    roll(save, now);
    var alt = Math.round(run.alt), jump = extra && extra.jump > 0 ? Math.round(extra.jump) : 0;
    var res = { best: save.best, newBest: false, first: false, last: 0, day: null, ghost: null, medal: null, medals: [], refSet: false, rankUp: null, usualUp: null, usual: usual(save), zone: extra ? extra.tier || 0 : 0, nextZone: null, collect: null, toku: true };
    save.total = Math.round(save.total + alt + jump);
    save.tokuRuns = num(save.tokuRuns, 0) + 1;
    if (extra && extra.way && NB.Ways) NB.Ways.fly(save, extra.way, now);
    if (NB.Collect) res.collect = NB.Collect.afterRun(save, grade, alt + jump, res.zone, now, Object.assign({ con: null }, extra));
    return res;
  }

  // じっくり（時計なし・15問）の1回：たび・図鑑・道の控えと、じっくりだけの さいこう。時計ありの記録・相手・いつもの高さ・基準高度には入れない（時計がちがうので、くらべられない）
  function finishJiku(save, grade, run, now, extra) {
    var was = save.jikuBest, res = finishToku(save, grade, run, now, extra);
    save.tokuRuns--;                                         // とっくんの回数には数えない
    save.plays++;
    save.jikuN++;
    res.toku = false; res.jiku = true;
    res.first = save.jikuN === 1; res.best = was; res.last = save.jikuLast;
    save.jikuLast = Math.round(run.alt);
    if (run.alt > was) { res.newBest = was > 0; save.jikuBest = Math.round(run.alt); }
    if (extra && num(extra.ok, -1) >= 0) { save.oks.push(extra.ok); if (save.oks.length > 5) save.oks.shift(); }
    return res;
  }

  NB.Meta = {
    DEFAULTS: DEFAULTS, ZONE_IDS: ZONE_IDS, FAR_IDS: FAR_IDS, RUNGS: RUNGS,
    open: open, repair: repair, roll: roll, dayKey: dayKey,
    zones: zones, zoneOf: zoneOf, tokuSky: tokuSky, finishToku: finishToku, finishJiku: finishJiku, conv4: conv4, conv5: conv5, addNao: addNao, opponent: opponent, finish: finish, usual: usual, rawUsual: rawUsual, runs: runs,
  };
  if (typeof module !== 'undefined' && module.exports) {
    try { require('./artdeco.js'); require('./ways.js'); require('./stars.js'); require('./toku.js'); require('./collect.js'); require('./news.js'); } catch (e) { /* 無くても、ゴーストとゾーンは動く */ }
    module.exports = NB.Meta;
  }
})();
