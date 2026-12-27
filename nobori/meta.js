/*
 * ほしのぼり — プレイをまたぐ記録（spec §7・§9-2・§11）。DOM に依存しない（Node からも require できる）。
 * 保存の形（profile.games.nobori）・ゴーストの相手えらびとメダル・その子の基準高度（ref）とゾーンの境目・そらランク。
 *
 *   var save = NB.Meta.open(profile);                      // 保存を開く（古い形 v1 は読んで直す）
 *   var zones = NB.Meta.zones(save, grade);                // { ref, fixed, blend, list:[{ id, from }], sky }  ゾーンの境目（m）。sky は空の絵の境目（list ＋ 夕やけの後半の「夕ぐれ」＋ 星空の後半の「天の川」）
 *   var opp = NB.Meta.opponent(save, now);                 // null | { kind:'last'|'usual'|'bronze'|'silver'|'gold', alt, series, far, old（'last' が ひとつ前の回でない） }  この回の相手
 *   var u = NB.Meta.usual(save);                           // その子の いつもの高さ（直近10プレイのまん中。まだ少なければ 0 か、少ないなりの まん中）
 *   var res = NB.Meta.finish(save, grade, run, opp, now, extra);  // run = { alt, series, t } を保存に入れる
 *      // extra = { jump（ラストジャンプで たびに足す m）, con（この回の星座さがし。stars.js）, ok（きれいに答えた数） }。無いとき（tools/seed-profile.js）は、星座を1つ見つけた回とみなす
 *      → { best（この回の前の自己ベスト）, newBest, first（1回目）, ghost: null | { kind, alt, win, diff, far },
 *          medal: null | 'bronze'|'silver'|'gold'（medals ＝この回に取った全部。2 つまで）, subbed（2連敗か大きな負けで相手を差し替えた）, refSet（基準高度が決まった）,
 *          rankUp: null | { rank, ref, before }, zone（この回に届いたゾーンの番号）, nextZone: null | { id, from },
 *          usual（この回を入れる前の いつもの高さ。まだ無ければ 0）, usualUp: null | { from, to }（いつもの高さが、これまでの最高を USUAL_UP こえた。1日1回まで）,
 *          collect: null | { zoo:[図鑑に増えた id…], charas:[なかまになった id…], moon, star（見つけた星座。stars.js の found） }（collect.js） }
 *
 * 保存の形（v2）:
 *   plays（遊んだ回数）, flights（いまの物差しで遊んだ回数）, best（1プレイの最高高度 m）, total（累計の高さ＝つきまでの たび）,
 *   ref（基準高度。0＝まだ決まっていない。4 回目で決め、10 回目までは下げることだけある。上がるのは そらランクが上がるときだけ）, rank（そらランク）,
 *   firstAlt（1回目の高度。基準が決まるまでの空の境目にだけ使う）, refSamples（2〜10 回目の高度）, hist（ref が決まってからの直近 10 プレイの高度）,
 *   lastRun / bestRun / dayBest / dayMedian（ゴースト用。{ alt, series:[1秒ごとの高度], t }）, day（dayBest・dayMedian の日）,
 *   today { date, runs:[run…], rung（きょう次にいどむ段）, losses（同じ相手に続けて負けた数）, sub（差し替え中）, medals:[kind…] },
 *          ＋ gold（きょうの3段目の相手。日が変わったときに決めて、その日は動かさない）,
 *   recent（直近 10 プレイ。3段目の相手と いつもの高さに使う）, usualHi・usualD（いつもの高さの これまでの最高と、のびたと言った日）,
 *   medals { bronze, silver, gold }（これまでに取った数）, chara, streakL（続けて負けた数。相手が替わっても・日をまたいでも数える）,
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
  var RUNGS = ['bronze', 'silver', 'gold'];

  var DEFAULTS = {
    v: 2, plays: 0, flights: 0, best: 0, total: 0,
    ref: 0, rank: 0, firstAlt: 0, refSamples: [], hist: [],
    lastRun: null, bestRun: null, dayBest: null, dayMedian: null, day: '',
    today: null, medals: null, chara: '',
    per: '',                 // 結果の秒数に出した計算（「いま のばしている計算」がまだ決まらない間。news.js）
    streakL: 0,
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
  function newToday(date) { return { date: date, runs: [], rung: 0, losses: 0, sub: false, medals: [] }; }

  // ---------------------------------------------------------------- 保存を開く・直す

  function repair(g) {
    if (num(g.v, 1) < 2) {
      // v1（核の試作）：高さの物差しがちがうので、最高高度とゴーストは引きつがない
      if (num(g.best, 0) > 0) g.bestV1 = g.best;
      g.best = 0; g.bestRun = null; g.lastRun = null;
      g.flights = 0; g.ref = 0; g.rank = 0;
      g.v = 2;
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
      td.rung = Math.max(0, Math.floor(num(td.rung, 0)));
      td.losses = Math.max(0, Math.floor(num(td.losses, 0)));
      td.sub = !!td.sub;
      td.medals = Array.isArray(td.medals) ? td.medals.filter(function (k) { return RUNGS.indexOf(k) >= 0; }) : [];
      if (td.gold !== undefined && !isRun(td.gold)) td.gold = null;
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
    if (typeof g.chara !== 'string') g.chara = '';
    g.streakL = Math.max(0, Math.floor(num(g.streakL, 0)));
    ['starHi', 'low'].forEach(function (k) { if (!g[k] || typeof g[k] !== 'object' || Array.isArray(g[k])) g[k] = {}; });
    var f = g.focus;
    if (f && (typeof f !== 'object' || typeof f.id !== 'string' || typeof f.from !== 'string' || !Array.isArray(f.pts))) g.focus = null;
    else if (f) f.pts = f.pts.filter(function (p) { return Array.isArray(p) && num(p[1], 0) > 0; });
    if (g.prev && (typeof g.prev !== 'object' || !(num(g.prev.n, 0) > 0))) g.prev = null;
    if (NB.Stars) NB.Stars.repair(g);
    if (NB.Toku) NB.Toku.repair(g);
    if (NB.Collect) NB.Collect.repair(g);
    return g;
  }

  function open(profile) {
    var g = KG.Store.game(profile, 'nobori', { v: 1 });      // v の無い古い保存は v1 として読む
    return repair(g);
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
    save.today.sub = save.streakL >= T().GHOST_LOSSES;        // きのう続けて負けて終わった子は、あくる日の1回目も勝てる距離の相手から
    save.today.gold = goldOf(save);
    return true;
  }

  // きょうの3段目（金メダル）の相手：直近 10 プレイのうち、2段目のすぐ上の回。無ければ null。
  // （プレイテスト3周目：ここが 自己ベストだったころは、勝てるのが 7〜11%・負けの差が 23〜37% で、金メダルがほとんど動かなかった）
  function goldOf(save) {
    var low = Math.max(save.dayMedian ? save.dayMedian.alt : 0, save.dayBest ? save.dayBest.alt : 0), day = save.today ? save.today.date : '';
    return save.recent.filter(function (r) { return r.alt > low && dayKey(r.t) !== day; }).sort(function (a, b) { return a.alt - b.alt; })[0] || null;
  }

  // いつもの高さ：直近 10 プレイのまん中（偶数なら低いほう。まだ少ないうちは、あるだけで）
  function usual(save) {
    var a = (save.recent || []).map(function (r) { return r.alt; }).sort(function (x, y) { return x - y; });
    return a.length ? Math.round(a[(a.length - 1) >> 1]) : 0;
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
  function zones(save, grade) {
    var tn = T(), fixed = save.ref > 0;
    var ref = fixed ? save.ref : provisional(save, grade);
    // 基準高度が決まるまでは、上の2つ（オーロラ・月）を遠くに置く（tune.js の ZONE_AT_PROVISIONAL）
    var at = fixed ? tn.ZONE_AT : (tn.ZONE_AT_PROVISIONAL || tn.ZONE_AT);
    var list = [{ id: ZONE_IDS[0], from: 0 }], i, v;
    for (i = 0; i < at.length; i++) {
      v = nice(ref * at[i]);
      if (v <= list[i].from) v = list[i].from + (v < 100 ? 5 : 10);
      list.push({ id: ZONE_IDS[i + 1], from: v });
    }
    // 空の絵の境目：夕やけの中ほどに「一番星の夕ぐれ」、星空の中ほどに「天の川」を足したもの（sky.js の空の色・背景だけが使う）
    var sky = list.slice(), g = Math.round(ref * tn.SKY_GALAXY_AT), d = Math.round(ref * tn.SKY_TWILIGHT_AT);
    if (g > list[3].from && g < list[4].from) sky.splice(4, 0, { id: 'galaxy', from: g });
    if (d > list[2].from && d < list[3].from) sky.splice(3, 0, { id: 'twilight', from: d });
    return { ref: ref, fixed: fixed, blend: Math.max(tn.ZONE_BLEND_MIN_M, ref * tn.ZONE_BLEND), list: list, sky: sky };
  }
  function zoneOf(list, alt) {
    var k = 0, i;
    for (i = 0; i < list.length; i++) if (alt >= list[i].from) k = i;
    return k;
  }

  // ---------------------------------------------------------------- ゴースト（相手えらび）

  // きょうの段：前に遊んだ日の「ふつうの回」（ブロンズ）→ その日のベスト（シルバー）→ 直近の回のうち そのすぐ上（ゴールド。goldOf）。同じ回は1段にまとめる
  function rungs(save) {
    var out = [], m = save.dayMedian, b = save.dayBest, top = save.today && save.today.gold !== undefined ? save.today.gold : goldOf(save);
    if (!m) return out;
    out.push({ kind: 'bronze', run: m });
    if (b && b.t !== m.t && b.alt > m.alt) out.push({ kind: 'silver', run: b });
    if (top && top.alt > out[out.length - 1].run.alt) out.push({ kind: 'gold', run: top });
    return out;
  }

  // 段の相手がいないとき（1日目・きょうの段を ぜんぶ こえた・続けて負けた）：ふつうは ひとつ前の回。
  // それが いつもより ずっと高い（出したばかりの新記録など）ときは、いつもの高さに いちばん近い回にする（新記録の次の回は 84〜92% 負けていた）
  function backup(save) {
    var last = save.lastRun, us = usual(save), rest;
    if (!last) return null;
    rest = save.recent.filter(function (r) { return r.t !== last.t; });
    if (!rest.length || !((save.bestRun && save.bestRun.t === last.t) || last.alt > us * (1 + T().GHOST_FAR))) return { kind: 'last', run: last };
    rest.sort(function (a, b) { return Math.abs(a.alt - us) - Math.abs(b.alt - us) || b.t - a.t; });
    if (rest[0].alt >= last.alt) return { kind: 'last', run: last };
    return { kind: rest.length >= T().USUAL_MIN - 1 ? 'usual' : 'last', run: rest[0], prev: true };
  }

  function opponent(save, now) {
    roll(save, now);
    var td = save.today, list = rungs(save), last = backup(save);
    var far = !!save.day && dayKey(now - 86400000) !== save.day;          // 「きのう」ではない（何日かあいた）
    function of(kind, run) { return { kind: kind, alt: run.alt, series: run.series, far: far, t: run.t, old: kind === 'last' && (!!(last && last.prev) || dayKey(run.t) !== dayKey(now)) }; }
    if (list.length && td.rung < list.length && !(td.sub && last)) return of(list[td.rung].kind, list[td.rung].run);
    return last ? of(last.kind, last.run) : null;
  }

  // ---------------------------------------------------------------- 1プレイの結果を入れる

  function finish(save, grade, run, opp, now, extra) {
    var tn = T(), alt = Math.round(run.alt), usualWas = usual(save);       // usualWas＝この回を入れる前の いつもの高さ（入れたあとだと、この回そのものが まん中になって「いつもより +0m」になる）
    var rolled = roll(save, now), td = save.today;
    var res = { best: save.best, newBest: false, first: save.flights === 0, ghost: null, medal: null, medals: [], subbed: false, refSet: false, rankUp: null, usualUp: null, usual: usualWas, zone: 0, nextZone: null, collect: null };

    // ---- ゴーストとの勝ち負け・メダル
    if (opp) {
      var win = alt >= opp.alt;
      res.ghost = { kind: opp.kind, alt: Math.round(opp.alt), win: win, diff: Math.abs(alt - Math.round(opp.alt)), far: !!opp.far, old: !!opp.old };
      save.streakL = win ? 0 : save.streakL + 1;
      if (!rolled) {
        if (win) {
          // 勝った段のメダル。次の段の高さもこえていたら、つづけて渡す（1回に MEDALS_PER_RUN まで）。
          // 相手が「さっきの じぶん」（続けて負けたあと）でも、きょうの段の高さをこえていれば、その段のメダルを渡す
          // （もう こえた「きのうの じぶん」が、次の相手として出てこない）。結果に出す相手は、いちばん上の段
          var ladder = rungs(save), up = ladder[td.rung], top = opp.alt;
          td.sub = false;                                                     // さっきの じぶんに勝ったら、もとの相手にもどる
          td.losses = 0;
          while (up && res.medals.length < tn.MEDALS_PER_RUN && alt >= up.run.alt) {
            td.medals.push(up.kind);
            save.medals[up.kind] = (save.medals[up.kind] || 0) + 1;
            res.medals.push(up.kind);
            res.medal = up.kind; top = up.run.alt;
            up = ladder[++td.rung];
          }
          if (res.medal) { res.ghost.kind = res.medal; res.ghost.old = false; res.ghost.alt = Math.round(top); res.ghost.diff = alt - Math.round(top); }
        } else if (opp.kind === 'last' || opp.kind === 'usual') {
          if (save.streakL >= tn.GHOST_LOSSES && !td.sub) { td.sub = true; res.subbed = true; }
        } else {
          td.losses++;
          // 大きくはなされた・2回続けて負けた（日をまたいでも）：次は「さっきの じぶん」（勝てる距離を保つ）。おしかった回は、同じ相手にもう一度
          if (save.streakL >= tn.GHOST_LOSSES || alt < opp.alt * (1 - tn.GHOST_FAR)) { td.sub = true; res.subbed = true; }
        }
      }
    }

    // ---- 自己ベスト・累計
    save.plays++;
    save.flights++;
    if (save.flights === 1) save.firstAlt = alt;
    var jump = extra && extra.jump > 0 ? Math.round(extra.jump) : 0;       // ラストジャンプの分は、累計（つきまでの たび）にだけ足す
    save.total = Math.round(save.total + alt + jump);
    if (extra && num(extra.ok, -1) >= 0) { save.oks.push(extra.ok); if (save.oks.length > 5) save.oks.shift(); }
    if (alt > save.best) {
      res.newBest = save.best > 0;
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
    if (extra) extra.gotMedals = res.medals.length;
    if (NB.Collect) res.collect = NB.Collect.afterRun(save, grade, alt + jump, res.zone, now, extra);
    return res;
  }

  NB.Meta = {
    DEFAULTS: DEFAULTS, ZONE_IDS: ZONE_IDS, RUNGS: RUNGS,
    open: open, repair: repair, roll: roll, dayKey: dayKey,
    zones: zones, zoneOf: zoneOf, rungs: rungs, opponent: opponent, finish: finish, usual: usual,
  };
  if (typeof module !== 'undefined' && module.exports) {
    try { require('./stars.js'); require('./toku.js'); require('./collect.js'); require('./news.js'); } catch (e) { /* 無くても、ゴーストとゾーンは動く */ }
    module.exports = NB.Meta;
  }
})();
