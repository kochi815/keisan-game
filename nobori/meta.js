/*
 * ほしのぼり — プレイをまたぐ記録（spec §7・§9-2・§11）。DOM に依存しない（Node からも require できる）。
 * 保存の形（profile.games.nobori）・ゴーストの相手えらびとメダル・その子の基準高度（ref）とゾーンの境目・そらランク。
 *
 *   var save = NB.Meta.open(profile);                      // 保存を開く（古い形 v1 は読んで直す）
 *   var zones = NB.Meta.zones(save, grade, way);           // { ref, fixed, blend, list:[{ id, from }], sky:[{ id, from, tier, look, dark }] }  空の段の境目（m）。段は どの道でも同じ。sky は、その道（ways.js）の空の絵の境目。way を省くと sky は list と同じ
 *   var a = NB.Meta.tokuSky(list, frac);                   // とっくん（問題の進み frac 0〜1）で見せる空の高さ（m）
 *   var opp = NB.Meta.opponent(save, now);                 // null | { kind, alt, series, far, t, old }  この回の相手。◎ 名前と中身は いつも同じ・負けても弱い相手にすり替えない（docs/spec-final.md 8.5）
 *      //   小5：'silver' ＝ きのうのベスト（きょう まだ こえていない間）→ 'best' ＝ 自己ベスト。小2：'last' ＝ ひとつ前の回（さっきの じぶん。old ＝ 前の日の回なので「まえの じぶん」）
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
 *
 * 保存の形（v3。v2 との ちがいは高さの物差しだけ：どの回にも打ち上げの LIFT_SUM ＝ 200m が足されるようになったので、
 *   v2 の保存を開くときに、ベスト・ゴーストの控え・基準高度・いつもの高さ・遊んだ記録（profile.sessions の score）へ同じ 200m を足して引きつぐ。
 *   たび（total・tabiGoal）は、進んだ割合が変わらないように同じ比で のばす。メダル・図鑑・勝ち負けは そのまま）:
 *   plays（遊んだ回数）, flights（いまの物差しで遊んだ回数）, best（1プレイの最高高度 m）, total（累計の高さ＝つきまでの たび）,
 *   ref（基準高度。0＝まだ決まっていない。4 回目で決め、10 回目までは下げることだけある。上がるのは そらランクが上がるときだけ）, rank（そらランク）,
 *   firstAlt（1回目の高度。基準が決まるまでの空の境目にだけ使う）, refSamples（2〜10 回目の高度）, hist（ref が決まってからの直近 10 プレイの高度）,
 *   lastRun / bestRun / dayBest / dayMedian（ゴースト用。{ alt, series:[1秒ごとの高度], t }）, day（dayBest・dayMedian の日）,
 *   today { date, runs:[run…], medals:[kind…] }（きょうの回と、きょう取ったメダル）,
 *   hi（小5か。相手の決まりが学年でちがうので、開くときに控える）, recent（直近 10 プレイ。いつもの高さに使う）, usualHi・usualD（いつもの高さの これまでの最高と、のびたと言った日）,
 *   medals { bronze, silver, gold }（これまでに取った数。bronze は前の版のぶんだけ）, chara,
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
  var ZONE_IDS = ['town', 'cloud', 'sunset', 'stars', 'aurora', 'moon'];
  var RUNGS = ['bronze', 'silver', 'gold'];            // bronze は、前の版で取った分の数だけが残る

  var DEFAULTS = {
    v: 3, way: null, tokuRuns: 0, overBest: 0, metN: null, plays: 0, flights: 0, best: 0, total: 0,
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
    var B = T().LIFT_SUM, seen = [], was = g.ref > 0 ? g.ref : 0, k;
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

  function repair(g, profile) {
    if (num(g.v, 1) < 2) {
      // v1（核の試作）：高さの物差しがちがうので、最高高度とゴーストは引きつがない
      if (num(g.best, 0) > 0) g.bestV1 = g.best;
      g.best = 0; g.bestRun = null; g.lastRun = null;
      g.flights = 0; g.ref = 0; g.rank = 0;
      g.v = 3;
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
  // 基準高度が決まるまで（1〜4 回目）の仮の基準：1回目は学年の仮の値、2回目からは それまでの回のまん中（仮の値の 半分〜1倍）。打ち上げの LIFT_SUM は別に足す
  function provisional(save, grade) {
    var tn = T(), p = grade >= 4 ? tn.REF_PROVISIONAL.g5 : tn.REF_PROVISIONAL.g2, a = (save.firstAlt > 0 ? [save.firstAlt] : []).concat(save.refSamples);
    return tn.LIFT_SUM + (a.length ? Math.round(Math.max(p * 0.5, Math.min(p, median(a) - tn.LIFT_SUM))) : p);
  }
  function zones(save, grade, way) {
    var tn = T(), fixed = save.ref > 0, ref = fixed ? save.ref : provisional(save, grade), r = Math.max(60, ref - tn.LIFT_SUM);
    var at = fixed ? tn.ZONE_AT : tn.ZONE_AT_PROVISIONAL, list = [{ id: ZONE_IDS[0], from: 0 }, { id: ZONE_IDS[1], from: tn.CLOUD_AT }], sky = [], i, v, look;
    for (i = 0; i < at.length; i++) {
      v = nice(tn.LIFT_SUM + r * at[i]);
      if (v <= list[i + 1].from) v = list[i + 1].from + 10;
      list.push({ id: ZONE_IDS[i + 2], from: v });
    }
    if (!way) sky = list.slice();
    else list.forEach(function (z, k) {
      look = way.looks[way.tiers[k]];
      sky.push({ id: way.tiers[k], from: z.from, tier: k, look: look, dark: !!look.dark });
      var mid = way.mids[k], m = mid ? Math.round(tn.LIFT_SUM + r * tn.SKY_LATE_AT[k - 2]) : 0;
      if (mid && m > z.from && m < list[k + 1].from) sky.push({ id: mid, from: m, tier: k, look: way.looks[mid], dark: !!way.looks[mid].dark });
    });
    return { ref: ref, fixed: fixed, blend: Math.max(tn.ZONE_BLEND_MIN_M, r * tn.ZONE_BLEND), list: list, sky: sky };
  }
  // とっくん：問題の進み（0〜1）に合わせて、段0 → 段5 を順に見せる
  function tokuSky(list, frac) {
    var k = Math.max(0, Math.min(0.999, frac)) * list.length, i = Math.floor(k), a = list[i].from, b = i + 1 < list.length ? list[i + 1].from : a * 1.25;
    return a + (b - a) * (k - i);
  }
  function zoneOf(list, alt) {
    var k = 0, i;
    for (i = 0; i < list.length; i++) if (alt >= list[i].from) k = i;
    return k;
  }

  // ---------------------------------------------------------------- ゴースト（相手えらび）

  // 相手は うそをつかない：「きのうのベスト」なら きのうのベスト。勝てなくても、弱い相手に替えない（新記録の次の回の楽しみは、相手でなく めあて＝collect.js の aimOf で作る）
  function opponent(save, now) {
    roll(save, now);
    var last = save.lastRun, day = save.dayBest, best = save.bestRun, far = !!save.day && dayKey(now - 86400000) !== save.day, top = topOf(save.today);
    function of(kind, run) { return { kind: kind, alt: run.alt, series: run.series, far: far, t: run.t, old: kind === 'last' && dayKey(run.t) !== dayKey(now) }; }
    if (!last) return null;
    if (!save.hi) return of('last', last);
    if (day && top < day.alt && !(best && best.t === day.t)) return of('silver', day);
    return best ? of('best', best) : of('last', last);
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
    res.zone = zoneOf(zBefore.list, alt);
    res.nextZone = res.zone + 1 < zBefore.list.length ? zBefore.list[res.zone + 1] : null;
    // 4 回目で決めてゾーンを出し、そのあとも REF_PLAYS 回ぶんたまるまでは、まん中の値を取り直す。ただし下げるだけ
    // （1回ごとの高度は同じ力でも ±20〜30% ゆれる。たまたま良かった3回で決めて固定すると、オーロラと月が何週間も遠いままになった。
    //   上げるほうも取り直すと、4人に1人は「きのう着いた空に、きょうは同じ高さで着かない」が起きる。上げるのは そらランクだけ）
    var had = save.ref > 0;
    if (!(save.rank > 0) && save.refSamples.length < tn.REF_PLAYS) {
      if (save.flights >= 2) save.refSamples.push(alt);
      if (save.refSamples.length >= 3) {
        var mid = Math.max(tn.LIFT_SUM + tn.REF_MIN, Math.round(median(save.refSamples)));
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
        if (med - tn.LIFT_SUM > (save.ref - tn.LIFT_SUM) * tn.RANK_UP) {
          res.rankUp = { rank: save.rank + 1, ref: Math.round(med), before: save.ref };
          save.rank++;
          save.ref = Math.round(med);
          save.hist = [];
        }
      }
    }
    // ---- 図鑑・つきまでの たび・キャラクター（collect.js。届いたゾーンは、この回の境目で数える）
    if (extra && num(extra.over, 0) > save.overBest) save.overBest = extra.over;
    if (extra && extra.way && NB.Ways) NB.Ways.fly(save, extra.way);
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
    if (extra && extra.way && NB.Ways) NB.Ways.fly(save, extra.way);
    if (NB.Collect) res.collect = NB.Collect.afterRun(save, grade, alt + jump, res.zone, now, Object.assign({ con: null }, extra));
    return res;
  }

  NB.Meta = {
    DEFAULTS: DEFAULTS, ZONE_IDS: ZONE_IDS, RUNGS: RUNGS,
    open: open, repair: repair, roll: roll, dayKey: dayKey,
    zones: zones, zoneOf: zoneOf, tokuSky: tokuSky, finishToku: finishToku, addNao: addNao, opponent: opponent, finish: finish, usual: usual, rawUsual: rawUsual,
  };
  if (typeof module !== 'undefined' && module.exports) {
    try { require('./ways.js'); require('./stars.js'); require('./toku.js'); require('./collect.js'); require('./news.js'); } catch (e) { /* 無くても、ゴーストとゾーンは動く */ }
    module.exports = NB.Meta;
  }
})();
