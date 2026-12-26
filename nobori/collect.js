/*
 * ほしのぼり — あつめるもの（spec §8・§9）。DOM に依存しない（Node からも require できる）。
 * 図鑑・つきまでの たび・キャラクター・タイムアタックの控え・待機画面の「きょうの やること」。
 * どれも高度（記録に残る数字）には関係しない。1プレイの結果を入れる所（meta.js の finish）から afterRun が呼ばれるので、
 * tools/seed-profile.js が作る「何日か遊んだ子」のデータにも、本物と同じ決まりで入る。
 *
 *   NB.Collect.repair(save)                         保存の足りない所を補う（meta.js の repair から）
 *   NB.Collect.afterRun(save, grade, alt, zone, now) → { zoo:[id…], charas:[id…], moon（月に着いた回数。着いていなければ 0）}
 *   NB.Collect.tabi(save, grade)   → { total, goal, lap, into, left, frac, marks:[{ id, at, open }] }
 *   NB.Collect.zooList(save)       → [{ id, zone, kind, open, left（あと何日。kind が 'days' のとき）}]
 *   NB.Collect.charaList(save, grade) → [{ id, open, left（あと何 m）}]
 *   NB.Collect.today(save, learn, grade, now, opp)  → { flights, ghost, cont, due, tabi, best, medals, dock:{…}, fresh:{…} }
 *   NB.Collect.drillList(learn, save, now)          → [{ id, name, n, best, medal, next, last, when, plays, rec }]（その子に合う種目だけ）
 *   NB.Collect.drillDone(save, id, run, rep)        タイムアタック1回ぶんを控える（ゴースト用の、1問ごとの通過タイム）
 *   NB.Collect.drillGhost(save, id, n, bestMs)      → [ms…] | null  ベストの回の通過タイム
 *
 * 保存に足したもの（profile.games.nobori。どれも無ければ空から始まる＝古い保存をそのまま読める）:
 *   zoo { id: はじめて会った日 }, zoneDays { zoneId: { n: 届いた日の数, d: さいごに届いた日 } },
 *   tabiGoal（たびのゴール m。はじめの1プレイの高度から決めて、動かさない＝「つきまで あと◯m」が遠ざからない）, charas { id: なかまになった日 },
 *   drills { id: { n, best:{ ms, splits, t }, last:{ ms, t } } }, seen { drills, zukan, hoshi, chara, zoo, charas }（入口の「あたらしい」印）
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});

  // 図鑑：ゾーンごとに 2 つ。first＝はじめて届いた、days＝届いた日が ZOO_DAYS[ゾーン] たまった
  var ZOO = [
    { id: 'bird', zone: 'town', kind: 'first' }, { id: 'balloon', zone: 'town', kind: 'days' },
    { id: 'rainbow', zone: 'cloud', kind: 'first' }, { id: 'plane', zone: 'cloud', kind: 'days' },
    { id: 'geese', zone: 'sunset', kind: 'first' }, { id: 'firststar', zone: 'sunset', kind: 'days' },
    { id: 'meteor', zone: 'stars', kind: 'first' }, { id: 'sat', zone: 'stars', kind: 'days' },
    { id: 'aurora', zone: 'aurora', kind: 'first' }, { id: 'comet', zone: 'aurora', kind: 'days' },
    { id: 'moonrabbit', zone: 'moon', kind: 'first' }, { id: 'earth', zone: 'moon', kind: 'days' },
  ];
  var BASE_CHARAS = ['usagi', 'hoshi', 'neko', 'hikouki'];        // 最初から選べる
  var EXTRA_CHARAS = ['penguin', 'kitsune', 'rocket'];           // たびが進むと なかまになる
  // 学年のはじめの種目（まだ記録の少ない子にも、いつも出す）
  var DRILL_BASE = { 2: ['tashi10', 'hiki10'], 5: ['kuku_all_5', 'div_all'] };
  var MEDALS = ['bronze', 'silver', 'gold'];

  function T() { return NB.Tune; }
  function M() { return NB.Meta; }
  function L() { return globalThis.KG.Learn; }
  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }

  function repair(g) {
    var k;
    g.zoo = obj(g.zoo);
    g.zoneDays = obj(g.zoneDays);
    for (k in g.zoneDays) {
      var z = g.zoneDays[k];
      if (!z || typeof z !== 'object') { delete g.zoneDays[k]; continue; }
      z.n = Math.max(0, Math.floor(num(z.n, 0)));
      if (typeof z.d !== 'string') z.d = '';
    }
    g.tabiGoal = Math.max(0, Math.round(num(g.tabiGoal, 0)));
    g.charas = obj(g.charas);
    g.drills = obj(g.drills);
    for (k in g.drills) {
      var d = g.drills[k];
      if (!d || typeof d !== 'object') { delete g.drills[k]; continue; }
      d.n = Math.max(0, Math.floor(num(d.n, 0)));
      if (!d.best || !(num(d.best.ms, 0) > 0) || !Array.isArray(d.best.splits)) d.best = null;
      if (!d.last || !(num(d.last.ms, 0) > 0)) d.last = null;
    }
    g.seen = obj(g.seen);
    return g;
  }

  // ---------------------------------------------------------------- つきまでの たび・キャラクター

  // たびのゴール：その子の1プレイの高さ × TABI_PLAYS（速い子も ゆっくりの子も、同じくらいの回数で月に着く）。
  // per＝1プレイの高さの見当（基準高度。まだ無ければ、はじめの回の高度）。学年の仮の基準の 半分〜2倍 におさめる
  function goalFrom(per, grade) {
    var tn = T(), prov = grade >= 4 ? tn.REF_PROVISIONAL.g5 : tn.REF_PROVISIONAL.g2;
    per = Math.max(prov * 0.5, Math.min(prov * 2, per > 0 ? per : prov));
    return Math.max(5000, Math.round(per * tn.TABI_PLAYS / 1000) * 1000);
  }
  function goalOf(save, grade) {
    return save.tabiGoal > 0 ? save.tabiGoal : goalFrom(save.ref, grade);
  }
  function charaAt(goal, id) { return Math.max(100, Math.round(goal * T().TABI_CHARA[id] / 100) * 100); }

  function tabi(save, grade) {
    var goal = goalOf(save, grade), total = Math.max(0, save.total || 0), lap = Math.floor(total / goal), into = total - lap * goal;
    return {
      total: total, goal: goal, lap: lap, into: into, left: goal - into, frac: into / goal,
      marks: EXTRA_CHARAS.map(function (id) { return { id: id, at: charaAt(goal, id), open: !!save.charas[id] }; }),
    };
  }

  function charaList(save, grade) {
    var goal = goalOf(save, grade), total = save.total || 0;
    return BASE_CHARAS.map(function (id) { return { id: id, open: true, left: 0 }; })
      .concat(EXTRA_CHARAS.map(function (id) { return { id: id, open: !!save.charas[id], left: Math.max(0, charaAt(goal, id) - total) }; }));
  }
  function charaOpen(save, id) { return BASE_CHARAS.indexOf(id) >= 0 || (EXTRA_CHARAS.indexOf(id) >= 0 && !!save.charas[id]); }

  // ---------------------------------------------------------------- 図鑑

  function zooList(save) {
    var need = T().ZOO_DAYS;
    return ZOO.map(function (e) {
      var zd = save.zoneDays[e.zone], n = zd ? zd.n : 0;
      return { id: e.id, zone: e.zone, kind: e.kind, open: !!save.zoo[e.id], left: e.kind === 'days' ? Math.max(0, need[e.zone] - n) : (n > 0 ? 0 : 1), reached: n > 0 };
    });
  }
  function zooCount(save) { var n = 0, k; for (k in save.zoo) if (save.zoo[k]) n++; return n; }

  // ---------------------------------------------------------------- 1プレイの結果を入れたあと（meta.js の finish から）

  // alt＝この回の高度（save.total にはもう足してある）、zone＝この回に届いたゾーンの番号
  function afterRun(save, grade, alt, zone, now) {
    var tn = T(), day = M().dayKey(now), ids = M().ZONE_IDS, out = { zoo: [], charas: [], moon: 0 }, i;
    repair(save);
    // たびのゴールは、はじめの1プレイで決める（あとから動かすと「つきまで あと◯m」が遠ざかって見える）
    if (!(save.tabiGoal > 0)) save.tabiGoal = goalFrom(save.ref > 0 ? save.ref : alt, grade);
    for (i = 0; i <= zone && i < ids.length; i++) {
      var zd = save.zoneDays[ids[i]] || (save.zoneDays[ids[i]] = { n: 0, d: '' });
      if (zd.d !== day) { zd.n++; zd.d = day; }
    }
    ZOO.forEach(function (e) {
      if (save.zoo[e.id]) return;
      var z = save.zoneDays[e.zone];
      if (z && (e.kind === 'first' ? z.n >= 1 : z.n >= tn.ZOO_DAYS[e.zone])) { save.zoo[e.id] = day; out.zoo.push(e.id); }
    });
    var goal = goalOf(save, grade), total = save.total || 0;
    if (Math.floor(total / goal) > Math.floor(Math.max(0, total - alt) / goal)) out.moon = Math.floor(total / goal);
    EXTRA_CHARAS.forEach(function (id) {
      if (!save.charas[id] && total >= charaAt(goal, id)) { save.charas[id] = day; out.charas.push(id); }
    });
    return out;
  }

  // ---------------------------------------------------------------- 待機・タイトルの「きょうの やること」

  // opp＝この回の相手（NB.Meta.opponent の戻り値）。cont＝前に遊んだのが きのう（'yesterday'）・もっと前（'far'）・きょう（null）
  function today(save, learn, grade, now, opp) {
    var tn = T(), last = save.lastRun, cont = null, due = 0, sm = null, stars = 0;
    if (last && M().dayKey(last.t) !== M().dayKey(now)) cont = M().dayKey(now - 86400000) === M().dayKey(last.t) ? 'yesterday' : 'far';
    // 相手が「きのう／このまえの じぶん」のときは、見出しも同じ言い方にそろえる（meta.js の far と同じ決まり）
    if (cont && opp && opp.kind !== 'last') cont = opp.far ? 'far' : 'yesterday';
    try { due = L().peekDue(learn, now) || 0; sm = L().summary(learn, now); stars = sm.weakCount.total + sm.cleared.length; } catch (e) { due = 0; }
    var f = save.flights || 0, seen = save.seen || {};
    var extra = 0;
    EXTRA_CHARAS.forEach(function (id) { if (save.charas[id]) extra++; });
    return {
      flights: f, ghost: opp || null, cont: cont, due: due, stars: stars, tabi: tabi(save, grade), best: Math.round(save.best || 0),
      medals: save.today && save.today.medals ? save.today.medals.slice() : [],
      rungs: M().rungs(save).map(function (r) { return r.kind; }),
      // 入口は、遊んだ回数で1つずつ出す。ほしぞらは、星が1つでもできてから
      dock: { quit: true, chara: f >= tn.DOCK_AT.chara, drills: f >= tn.DOCK_AT.drills, zukan: f >= tn.DOCK_AT.zukan, hoshi: f >= tn.DOCK_AT.hoshi && stars > 0 },
      // 「あたらしい」の印：まだ開いていない入口・まだ見ていない図鑑のなかま・キャラクター
      fresh: { drills: !seen.drills, zukan: zooCount(save) > (seen.zoo || 0), hoshi: !seen.hoshi, chara: extra > (seen.charas || 0) },
    };
  }
  // 入口を開いた：「あたらしい」の印を消す
  function markSeen(save, what) {
    var s = save.seen = obj(save.seen);
    if (what === 'zukan') s.zoo = zooCount(save);
    else if (what === 'chara') { var n = 0; EXTRA_CHARAS.forEach(function (id) { if (save.charas[id]) n++; }); s.charas = n; }
    s[what] = 1;
  }

  // ---------------------------------------------------------------- タイムアタック

  function medalRank(m) { return m ? MEDALS.indexOf(m) + 1 : 0; }
  // つぎのメダルと、そこまでの差（ms）。ベストがまだなら、銅メダルのタイムを見せる
  function nextMedal(def, best) {
    var order = ['bronze', 'silver', 'gold'], i;
    for (i = 0; i < order.length; i++) if (!(best > 0) || best > def.medal[order[i]]) return { kind: order[i], at: def.medal[order[i]], gap: best > 0 ? best - def.medal[order[i]] : null };
    return null;
  }

  // その子の学年・進み具合に合う種目だけ（教わる順）。おすすめを1つ（rec:true）
  function drillList(learn, save, now) {
    var tn = T(), sm = L().summary(learn, now), day = M().dayKey(now), skills = {}, hist = {}, out = [], base = DRILL_BASE[sm.grade >= 5 ? 5 : 2] || [];
    sm.skills.forEach(function (s) { skills[s.id] = s; });
    sm.drills.forEach(function (d) { hist[d.id] = d; });
    L().drillsFor(sm.grade).forEach(function (def) {
      var s = skills[def.skill], h = hist[def.id] || { best: null, medal: null, history: [] };
      var open = base.indexOf(def.id) >= 0 || h.history.length > 0 || (!!s && (s.stars >= 1 || (s.n >= tn.DRILL_OPEN_N && s.acc >= tn.DRILL_OPEN_ACC)));
      if (!open) return;
      var last = h.history.length ? h.history[h.history.length - 1] : null, sk = L().skill(def.skill);
      var days = last ? Math.round((Date.parse(day) - Date.parse(last.date)) / 86400000) : null;
      out.push({
        id: def.id, name: def.name, n: def.n, skill: def.skill, order: sk ? sk.order : 999, def: def,
        best: h.best, medal: h.medal, next: nextMedal(def, h.best), last: last, days: days, plays: h.history.length,
        stars: s ? s.stars : 0, rec: false,
      });
    });
    out.sort(function (a, b) { return a.order - b.order; });
    // おすすめ：まだ やっていない得意な種目（はじめてのメダルが取れそう）＞ きょうまだの種目で、つぎのメダルに近いもの ＞ しばらく やっていない種目
    var bestI = -1, bestS = -1;
    out.forEach(function (d, i) {
      var sc;
      if (!d.plays) sc = 50 + d.stars * 10;
      else if (d.days === 0) sc = 10;
      else sc = 60 + Math.min(10, d.days || 0) + (d.next && d.next.gap != null && d.next.gap < d.next.at * 0.15 ? 30 : 0);
      if (sc > bestS) { bestS = sc; bestI = i; }
    });
    if (bestI >= 0) out[bestI].rec = true;
    return out;
  }

  // 1回ぶんを控える。run = { ms, splits:[1問ごとの通過タイム ms], t }、rep = KG.Learn.reportDrill の戻り値
  function drillDone(save, id, run, rep) {
    repair(save);
    var d = save.drills[id] || (save.drills[id] = { n: 0, best: null, last: null });
    var prevLast = d.last;
    d.n++;
    d.last = { ms: Math.round(run.ms), t: run.t };
    if (rep && rep.best) d.best = { ms: Math.round(run.ms), splits: run.splits.map(function (x) { return Math.round(x); }), t: run.t };
    return { prevLast: prevLast };
  }

  // ベストの回のゴースト（1問ごとの通過タイム）。控えが無い・合わないときは、ベストのタイムを等分する
  function drillGhost(save, id, n, bestMs) {
    var d = save.drills && save.drills[id], b = d && d.best, i, out;
    if (b && b.splits.length === n && (!(bestMs > 0) || Math.abs(b.ms - bestMs) < 50)) return b.splits.slice();
    if (!(bestMs > 0)) return null;
    out = [];
    for (i = 1; i <= n; i++) out.push(Math.round(bestMs * i / n));
    return out;
  }

  NB.Collect = {
    ZOO: ZOO, BASE_CHARAS: BASE_CHARAS, EXTRA_CHARAS: EXTRA_CHARAS, CHARA_IDS: BASE_CHARAS.concat(EXTRA_CHARAS), MEDALS: MEDALS,
    repair: repair, afterRun: afterRun, tabi: tabi, charaList: charaList, charaOpen: charaOpen, zooList: zooList, zooCount: zooCount,
    today: today, markSeen: markSeen, drillList: drillList, drillDone: drillDone, drillGhost: drillGhost, nextMedal: nextMedal, medalRank: medalRank,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Collect;
})();
