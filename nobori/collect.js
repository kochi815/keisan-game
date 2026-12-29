/*
 * ほしのぼり — あつめるもの（spec §8・§9）。DOM に依存しない（Node からも require できる）。
 * 図鑑・つきまでの たび・キャラクター・タイムアタックの控え・待機画面の「きょうの やること」。
 * どれも高度（記録に残る数字）には関係しない。1プレイの結果を入れる所（meta.js の finish）から afterRun が呼ばれるので、
 * tools/seed-profile.js が作る「何日か遊んだ子」のデータにも、本物と同じ決まりで入る。
 *
 *   NB.Collect.repair(save)                         保存の足りない所を補う（meta.js の repair から）
 *   NB.Collect.afterRun(save, grade, gained, zone, now, extra) → { zoo:[id…], charas:[id…], deco（この回に もらった かざり | null。artdeco.js）, moon（この回に行き先に着いたら、着いた数。1＝月・2＝火星…。着いていなければ 0）, star（見つけた星座 | null）}
 *   NB.Collect.tabi(save, grade)   → { total, goal, lap, into, left, frac, dest（いまの行き先の id）, marks:[{ id, at, open }] }
 *                                    はじめの行き先は月（goal＝TABI_PLAYS 回ぶん）。着いたら 火星 → 木星 → 土星 …（DESTS。1つ 10〜30 回ぶん）。lap＝着いた数、into・goal は いまの区間の中
 *   NB.Collect.destOf(i)           → { id, plays }   i 番目の行き先（0＝月）
 *   NB.Collect.zooList(save)       → [{ id, way, tier, zone, kind, need, open, left（あと何回。visits のとき）, reached（その段に届いたことがある）, been（その道に行ったことがある）}]
 *   NB.Collect.charaList(save, grade) → [{ id, open, left（あと何 m）}]   はじめから選べる子（学年で順がちがう）→ なかまになる順
 *   NB.Collect.starters(grade)     → はじめに選ぶ画面に出す4人の id（先頭が、選ばないときの1人）
 *   NB.Collect.nearReward(save, grade) → { id（キャラクター。全部なかまになったら null）, left（あと何 m） }  たびの いちばん近い ごほうび
 *   NB.Collect.meet(save, { way, tier, miss, combo, over, met, free }) → id | null   いま会える なかま（とんでいる間に frame.js が呼ぶ。free ＝ もう この回の数だけ会った：景色のものだけ）
 *   NB.Collect.addHalf(save, grade, alt, now, con) → { charas }   途中でやめた回の高さを、累計にだけ足す（ベスト・メダル・基準高度には使わない。星座さがしは つづきを持ちこす）
 *   NB.Collect.today(save, learn, grade, now, opp)  → { flights, ghost, cont, due, tabi, reward, usual（いつもの高さ）, medals, medalN（これまでの合計）, dock:{…}, fresh:{…}, tabs:{…}（ずかんの中の印）,
 *                                                      goal（つぎの回の めあて。aimOf）, invite, toku（とっくんの組の一覧）, tokuNow（選んでいる組の id）, star（つぎに さがす星座の id）, starUp（それが銀→金の回か）}
 *   NB.Collect.invite(learn, save, now, list)       → null | { id, name, kind:'medal'|'self'|'first', medal, gap, best, n }   タイムアタックへの さそい
 *   NB.Collect.drillList(learn, save, now)          → [{ id, name, n, best, medal, next, last, when, plays, rec }]（その子に合う種目だけ。
 *                                                      うしろに、まだ開いていない種目 { id, name, n, locked:true, need（あと何問） } がつく）
 *   NB.Collect.nextGoal(def, best)                  → 次の目標 { kind:'bronze'|'silver'|'gold'|'rainbow'|'kiwami'|'self', at, gap }（つぎのメダルが遠いとき・ぜんぶ取ったあとは、自分のベストの少し先）
 *   NB.Collect.medalAt(def, kind)                   → そのメダルの タイム（ms。虹・極は tune.js の DRILL_TOP から）／medalOf(def, ms) → そのタイムで取れる いちばん上のメダル | null
 *   NB.Collect.aimOf(save, grade, now, way)        → つぎの回の めあて | null。{ kind:'chara'（つぎの1回で なかまになる id）|'zoo'（つぎの道で会えそう：how, z）|'over'（延長の記録 n）|'ring'（全問正解の金の輪）}
 *   NB.Collect.cardGoal(save, grade, now, o)         → 結果の画面の めあて（1つだけ）{ kind:'chara'|'deco'（id, name, left）|'zone'（way, z, m）|'charaFar'（id, left）|'ring' }
 *   NB.Collect.drillDone(save, id, run, rep)        タイムアタック1回ぶんを控える（ゴースト用の、1問ごとの通過タイム）
 *   NB.Collect.drillGhost(save, id, n, bestMs)      → [ms…] | null  ベストの回の通過タイム
 *
 * 保存に足したもの（profile.games.nobori。どれも無ければ空から始まる＝古い保存をそのまま読める）:
 *   zoo { id: はじめて会った日 }, zoneDays { zoneId: { n: 届いた日の数, d: さいごに届いた日 } },
 *   tabiGoal（たびのゴール m。はじめの1プレイの高度から決めて、動かさない＝「つきまで あと◯m」が遠ざからない）, charas { id: なかまになった日 },
 *   drills { id: { n, best:{ ms, splits, t }, last:{ ms, t } } },
 *   seen { drills, zukan, chara, zoo, charas, cleared, stars, n:{ 入口: 結果の画面で見た回数 } }（入口の「あたらしい」印）
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});

  // 図鑑の なかま：道（ways.js）ごとに、会える段（tier 0〜5）と 会い方が決まっている。会うまでは、空にもタイトルにも出さない。
  //   kind  'reach' はじめて その段に届いた／'visits' その段に need 回 届いた（同じ道に くり返し行くほど会える）／
  //         'clean' まちがえずに その段まで来た／'combo' れんぞく need 問で その段にいる
  //         'over' 延長フライトで need 問 とんだ（その段まで来た回で）
  //   free ＝ 1回に会える数（MET_PER_RUN）に数えない：空の景色に見えるもの（オーロラ・ほたる・地球）は、見えたときに かならず会う（「さっき見たのに ？？？」にしない）。also ＝ ほかの道の、同じものが見える段
  //   need の数は、2週間（1日3回）で全部は そろわないように置いた。腕前（clean・combo・over）なら、はじめの日からでも会える
  var ZOO = [
    { id: 'bird', way: 'machi', tier: 0, kind: 'reach' }, { id: 'rainbow', way: 'machi', tier: 1, kind: 'reach' },
    { id: 'ice', way: 'okashi', tier: 1, kind: 'reach' }, { id: 'gumi', way: 'okashi', tier: 2, kind: 'visits', need: 4 }, { id: 'balloon', way: 'okashi', tier: 2, kind: 'combo', need: 20 }, { id: 'konpei', way: 'okashi', tier: 4, kind: 'clean' }, { id: 'purin', way: 'okashi', tier: 5, kind: 'over', need: 5 },
    { id: 'iruka', way: 'umi', tier: 1, kind: 'reach' }, { id: 'plane', way: 'umi', tier: 2, kind: 'visits', need: 3 }, { id: 'kujira', way: 'umi', tier: 3, kind: 'combo', need: 25 }, { id: 'kurage', way: 'umi', tier: 3, kind: 'visits', need: 6 }, { id: 'kame', way: 'umi', tier: 5, kind: 'clean' },
    { id: 'kessho', way: 'yuki', tier: 1, kind: 'reach' }, { id: 'yukiusagi', way: 'yuki', tier: 2, kind: 'visits', need: 4 }, { id: 'aurora', way: 'yuki', tier: 3, kind: 'reach', free: true, also: { machi: 4, yoru: 4 } }, { id: 'shirokuma', way: 'yuki', tier: 4, kind: 'clean' }, { id: 'yukidaruma', way: 'yuki', tier: 3, kind: 'combo', need: 35 },
    { id: 'hotaru', way: 'mori', tier: 0, kind: 'reach', free: true }, { id: 'fukuro', way: 'mori', tier: 3, kind: 'visits', need: 4 }, { id: 'firststar', way: 'mori', tier: 2, kind: 'combo', need: 15 }, { id: 'ryu', way: 'mori', tier: 4, kind: 'clean' }, { id: 'moonrabbit', way: 'mori', tier: 5, kind: 'reach' },
    { id: 'kuroneko', way: 'yoru', tier: 1, kind: 'reach' }, { id: 'geese', way: 'yoru', tier: 2, kind: 'visits', need: 6 }, { id: 'meteor', way: 'yoru', tier: 3, kind: 'combo', need: 30 }, { id: 'ufo', way: 'yoru', tier: 4, kind: 'clean' }, { id: 'fune', way: 'yoru', tier: 5, kind: 'over', need: 7 },
    { id: 'earth', way: 'uchuu', tier: 1, kind: 'reach', free: true, also: { machi: 4, umi: 4, mori: 4, yoru: 4 } }, { id: 'sat', way: 'uchuu', tier: 2, kind: 'visits', need: 3 }, { id: 'comet', way: 'uchuu', tier: 3, kind: 'visits', need: 8 }, { id: 'alien', way: 'uchuu', tier: 4, kind: 'clean' }, { id: 'hikoushi', way: 'uchuu', tier: 5, kind: 'reach' }, { id: 'robo', way: 'uchuu', tier: 3, kind: 'combo', need: 40 },
    // ■ ゴールの星の先（saki。sky ＝ その空の絵の id。どの道からでも、その空に着いたら会う）
    { id: 'wakka', way: 'saki', tier: 6, sky: 'fr_ring', kind: 'reach', free: true }, { id: 'hoshitori', way: 'saki', tier: 6, sky: 'fr_comet', kind: 'reach', free: true }, { id: 'akahoshi', way: 'saki', tier: 7, sky: 'fr_nest', kind: 'reach', free: true }, { id: 'kuroana', way: 'saki', tier: 8, sky: 'fr_hole', kind: 'reach', free: true }, { id: 'hikari', way: 'saki', tier: 9, sky: 'fr_end', kind: 'reach', free: true },
    // ■ 延長で 3問ごとに通りすぎるもの（encho。game.js の passOver）
    { id: 'ressha', way: 'encho', tier: 9, kind: 'over', need: 3, free: true }, { id: 'shiro', way: 'encho', tier: 9, kind: 'over', need: 6, free: true }, { id: 'kanran', way: 'encho', tier: 9, kind: 'over', need: 9, free: true }, { id: 'kinryu', way: 'encho', tier: 9, kind: 'over', need: 12, free: true }, { id: 'daiya', way: 'encho', tier: 9, kind: 'over', need: 15, free: true },
  ];
  var ENCHO = ZOO.filter(function (e) { return e.way === 'encho'; }).map(function (e) { return e.id; });
  // はじめから選べる子（小5は、ロケットも）。はじめの画面に出す順。先頭が、選ばないときの1人
  var BASE = { g2: ['usagi', 'neko', 'hoshi', 'hikouki'], g5: ['rocket', 'hikouki', 'hoshi', 'neko', 'usagi'] };
  var BASE_CHARAS = BASE.g2, EXTRA_CHARAS = ['penguin', 'kitsune', 'doragon', 'glider', 'rocket'];      // どの学年でも選べる子／なかまになる子（ぜんぶ）
  // 学年のはじめの種目（まだ記録の少ない子にも、いつも出す）
  var DRILL_BASE = { 2: ['tashi10', 'hiki10'], 5: ['inv10', 'pi', 'kuku_all_5', 'div_all'] };
  var MEDALS = ['bronze', 'silver', 'gold', 'rainbow', 'kiwami'];      // タイムアタック。虹・極は、エンジンの3つの上にゲームで足したもの

  function T() { return NB.Tune; }
  function M() { return NB.Meta; }
  function L() { return globalThis.KG.Learn; }
  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }

  function repair(g) {
    var k;
    g.zoo = obj(g.zoo);
    g.zoneDays = obj(g.zoneDays);
    g.metN = obj(g.metN);
    for (k in g.metN) if (!Array.isArray(g.metN[k])) delete g.metN[k];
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
    if (NB.Deco) NB.Deco.repair(g);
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
  // たびの行き先と、1つに何回ぶんか。月のあとは近くに区切る（同じ「月まで」をもう1周すると、66 回ぶん先の数が出たまま動かなかった）
  var DESTS = [{ id: 'moon' }, { id: 'mars', plays: 10 }, { id: 'jupiter', plays: 12 }, { id: 'saturn', plays: 14 }, { id: 'uranus', plays: 16 }, { id: 'neptune', plays: 18 }, { id: 'galaxy', plays: 30 }];
  function destOf(i) { return DESTS[Math.max(0, Math.min(DESTS.length - 1, i))]; }       // さいごの「となりの ぎんが」は、くり返す
  function goalOf(save, grade) {
    return save.tabiGoal > 0 ? save.tabiGoal : goalFrom(save.ref, grade);
  }
  function rate(grade) { return grade >= 4 ? T().TABI_CHARA.g5 : T().TABI_CHARA.g2; }
  function extras(grade) { return Object.keys(rate(grade)); }          // なかまになる順
  function charaAt(goal, id, grade) { return Math.max(100, Math.round(goal * rate(grade)[id] / 100) * 100); }

  function legOf(goal, k) { return Math.max(500, Math.round(goal * destOf(k).plays / T().TABI_PLAYS / 100) * 100); }
  // 累計 total のとき、何番目の行き先へ向かっているか { lap, into, len }
  function legAt(goal, total) {
    if (total < goal) return { lap: 0, into: total, len: goal };
    var k = 1, rest = total - goal;
    while (rest >= legOf(goal, k)) { rest -= legOf(goal, k); k++; }
    return { lap: k, into: rest, len: legOf(goal, k) };
  }
  function tabi(save, grade) {
    var goal = goalOf(save, grade), total = Math.max(0, save.total || 0), a = legAt(goal, total);
    return {
      total: total, goal: a.len, lap: a.lap, into: a.into, left: a.len - a.into, frac: a.into / a.len, dest: destOf(a.lap).id,
      marks: extras(grade).map(function (id) { return { id: id, at: charaAt(goal, id, grade), open: !!save.charas[id] }; }),
    };
  }

  function charaList(save, grade) {
    var goal = goalOf(save, grade), total = save.total || 0;
    return (grade >= 4 ? BASE.g5 : BASE.g2).map(function (id) { return { id: id, open: true, left: 0 }; })
      .concat(extras(grade).map(function (id) { return { id: id, open: !!save.charas[id], left: Math.max(0, charaAt(goal, id, grade) - total) }; }));
  }
  function nearReward(save, grade) {
    var goal = goalOf(save, grade), total = save.total || 0, i;
    var ex = extras(grade);
    for (i = 0; i < ex.length; i++) if (!save.charas[ex[i]]) return { id: ex[i], left: Math.max(1, charaAt(goal, ex[i], grade) - total) };
    return { id: null, left: tabi(save, grade).left };
  }
  // なかまになる高さに届いたキャラクターを開く
  function openCharas(save, grade, day) {
    var goal = goalOf(save, grade), got = [];
    extras(grade).forEach(function (id) {
      if (!save.charas[id] && (save.total || 0) >= charaAt(goal, id, grade)) { save.charas[id] = day; got.push(id); }
    });
    return got;
  }
  // 小5は ロケットが はじめから（meta.js の open が、save.charas.rocket に「前から」の印を入れる。ランチャーからは学年が分からないので、保存を見れば分かるように）
  function charaOpen(save, id) { return BASE_CHARAS.indexOf(id) >= 0 || (EXTRA_CHARAS.indexOf(id) >= 0 && !!save.charas[id]); }

  function met1(save, id) { return !!save.charas[id] && save.charas[id] !== true; }        // たびで なかまになった（はじめから いる子は のぞく）
  function starters(grade) { return (grade >= 4 ? BASE.g5 : BASE.g2).slice(0, 4); }

  // メダルの合計と、マフラーにつく金の星の数（tune.js の MEDAL_STARS）
  function medalTotal(save) { var m = save.medals || {}; return (m.bronze || 0) + (m.silver || 0) + (m.gold || 0); }
  function medalStars(n) { return T().MEDAL_STARS.filter(function (x) { return n >= x; }).length; }

  // ---------------------------------------------------------------- 図鑑

  // zone は 段の名前（ランチャーの絵が、地の色を決めるのに使う）
  function zooList(save) {
    return ZOO.map(function (e) {
      var n = seenAt(save, e.way, e.tier), need = e.need || 1, zd = save.zoneDays || {}, extra = e.way === 'saki' ? !!(zd.moon && zd.moon.n > 0) : e.way === 'encho' ? (save.flights || 0) > 0 : null;      // 月の先・延長の段は、ゴールの星に1回 着いた子・1回とんだ子から 会い方が見える
      return { id: e.id, way: e.way, tier: e.tier, sky: e.sky || null, zone: M().ZONE_IDS[Math.min(5, e.tier)], kind: e.kind, need: need, open: !!save.zoo[e.id], left: e.kind === 'visits' ? Math.max(1, e.need - n) : 1, reached: extra != null ? extra : n > 0, been: extra != null ? extra : !!(save.way && save.way.seen && save.way.seen[e.way]) };
    });
  }
  // その道で、その段に届いた回の数
  function seenAt(save, way, tier) { var w = save.metN && save.metN[way]; return w ? num(w[tier], 0) : 0; }
  // いま会える なかま（まだ会っていないもの）。o = { way, tier, miss, combo, met:[この回に会った id] }
  function meet(save, o) {
    var i, e;
    for (i = 0; i < ZOO.length; i++) {
      e = ZOO[i];
      if (save.zoo[e.id] || o.met.indexOf(e.id) >= 0 || (o.free && !e.free)) continue;
      if (e.way === 'encho') continue;                       // 延長のものは、通りすぎる所で（game.js）
      if (e.way === 'saki') { if (o.sky === e.sky) return e.id; continue; }
      if (e.also && o.tier >= e.also[o.way]) return e.id;
      if (e.way !== o.way || o.tier < e.tier) continue;
      if (e.kind === 'reach' || (e.kind === 'visits' && seenAt(save, e.way, e.tier) + 1 >= e.need) || (e.kind === 'clean' && o.miss === 0) || (e.kind === 'combo' && o.combo >= e.need) || (e.kind === 'over' && o.over >= e.need)) return e.id;
    }
    return null;
  }
  function isFree(id) { return ZOO.some(function (e) { return e.id === id && !!e.free; }); }
  function zooCount(save) { var n = 0, k; for (k in save.zoo) if (save.zoo[k]) n++; return n; }

  // ---------------------------------------------------------------- 1プレイの結果を入れたあと（meta.js の finish から）

  // alt＝この回に足した高さ（ラストジャンプの分も。save.total にはもう足してある）、zone＝この回に届いたゾーンの番号、extra.con＝この回の星座さがし
  function afterRun(save, grade, alt, zone, now, extra) {
    var tn = T(), day = M().dayKey(now), ids = M().ZONE_IDS.concat(M().FAR_IDS), out = { zoo: [], charas: [], moon: 0, star: null, medalStar: 0, deco: null }, i;
    var mt = medalTotal(save), got = extra ? extra.gotMedals || 0 : 0;
    if (medalStars(mt) > medalStars(mt - got)) out.medalStar = mt;          // この回のメダルで、マフラーの星がふえた（合計を知らせる）
    repair(save);
    // たびのゴールは、はじめの1プレイで決める（あとから動かすと「つきまで あと◯m」が遠ざかって見える）
    if (!(save.tabiGoal > 0)) save.tabiGoal = goalFrom(save.ref > 0 ? save.ref : alt, grade);
    for (i = 0; i <= zone && i < ids.length; i++) {
      var zd = save.zoneDays[ids[i]] || (save.zoneDays[ids[i]] = { n: 0, d: '' });
      if (zd.d !== day) { zd.n++; zd.d = day; }
    }
    // 図鑑：とんでいる間に会った なかま（extra.met）。本物の回でないとき（作った保存）は、その段まで届いたものとして決める
    var way = extra && extra.way ? extra.way : null, met = extra && extra.met ? extra.met : [];
    if (!extra && NB.Ways) { way = NB.Ways.next(save, grade, now); NB.Ways.fly(save, way, now); var m1; while (met.length < tn.MET_PER_RUN && (m1 = meet(save, { way: way, tier: zone, miss: 1, combo: 0, met: met }))) met.push(m1); }
    if (way) { var wn = save.metN[way] || (save.metN[way] = []); for (i = 0; i <= zone; i++) wn[i] = num(wn[i], 0) + 1; }
    met.forEach(function (id) { if (!save.zoo[id]) { save.zoo[id] = day; out.zoo.push(id); } });
    var goal = goalOf(save, grade), total = save.total || 0, lap = legAt(goal, total).lap;
    if (lap > legAt(goal, Math.max(0, total - alt)).lap) out.moon = lap;
    out.charas = openCharas(save, grade, day);
    // かざり（着せかえ）：1回とぶと星2つ、分かれ道の宝（星の かけら）1こで星1つ（artdeco.js）
    var wore = save.deco && save.deco.on ? Object.assign({}, save.deco.on) : {};
    if (NB.Deco) out.deco = NB.Deco.earn(save, grade, { own: extra ? num(extra.own, 0) : 20, kakera: extra ? num(extra.kakera, 0) : 0, copied: !!(extra && extra.copied), now: now, day: day });
    if (out.deco) out.decoWas = wore[NB.Deco.get(out.deco).slot] || '';      // ◆ その所に 前に付けていた物（「あとで」を えらんだら もどす。present.js）
    if (NB.Stars) {
      var con = extra ? extra.con : NB.Stars.arm(save, grade, now);        // extra が無い（作った保存）：1回に1つ見つけたことにする
      if (con && (con.done || !extra)) out.star = NB.Stars.found(save, con, day);
      else if (con) save.con = { id: con.id, k: con.k, need: con.need, miss: con.miss };       // つづきは 次の回に
    }
    // 結果の画面で、まだ開いていない入口を見せた回数（赤い丸を いつまでも出さない）
    var f = M().runs(save), sn = save.seen.n = obj(save.seen.n);
    Object.keys(tn.DOCK_AT).forEach(function (k) { if (f >= tn.DOCK_AT[k] && !save.seen[k]) sn[k] = num(sn[k], 0) + 1; });
    return out;
  }

  // 途中でやめた回：のぼった高さを、累計（たび）にだけ足す
  function addHalf(save, grade, alt, now, con, met) {
    repair(save);
    (met || []).forEach(function (id) { if (!save.zoo[id]) save.zoo[id] = M().dayKey(now); });
    if (con && NB.Stars) { if (con.done) NB.Stars.found(save, con, M().dayKey(now)); else save.con = { id: con.id, k: con.k, need: con.need, miss: con.miss }; }
    save.total = Math.max(0, Math.round((save.total || 0) + Math.max(0, alt)));
    return { charas: openCharas(save, grade, M().dayKey(now)) };
  }

  // ---------------------------------------------------------------- 待機・タイトルの「きょうの やること」

  // opp＝この回の相手（NB.Meta.opponent の戻り値）。cont＝前に遊んだのが きのう（'yesterday'）・もっと前（'far'）・きょう（null）
  function today(save, learn, grade, now, opp) {
    var tn = T(), last = save.lastRun, cont = null, due = 0, sm = null;
    if (last && M().dayKey(last.t) !== M().dayKey(now)) cont = M().dayKey(now - 86400000) === M().dayKey(last.t) ? 'yesterday' : 'far';
    // 相手が「きのう／このまえの じぶん」のときは、見出しも同じ言い方にそろえる（meta.js の far と同じ決まり）
    if (cont && opp && opp.kind === 'silver') cont = opp.far ? 'far' : 'yesterday';
    try { due = L().peekBack(learn, now) || 0; sm = L().summary(learn, now); } catch (e) { due = 0; }
    var f = M().runs(save), seen = save.seen || {};
    var extra = 0, stN = NB.Stars ? NB.Stars.count(save) : 0;
    EXTRA_CHARAS.forEach(function (id) { if (met1(save, id)) extra++; });
    // 入口は、遊んだ回数で1つずつ出す（とっくんは、選べる組ができてから）。キャラクターと ほしぞらは「ずかん」の中
    var toku = NB.Toku && f >= (grade >= 4 ? tn.DOCK_AT_G5 : tn.DOCK_AT).toku ? NB.Toku.list(save, learn, grade, now, sm) : [], cur = NB.Toku ? NB.Toku.current(save, grade, now) : null;
    var dk = grade >= 4 ? tn.DOCK_AT_G5 : tn.DOCK_AT, dock = { quit: true, toku: toku.length > 0, drills: f >= dk.drills, zukan: f >= dk.zukan || zooCount(save) > 0 };
    dock.more = grade < 4 && f > 1 && (dock.toku || dock.drills);          // ★ 小2：とけい・とっくん・タイムアタックは「あそびかた」1つの中
    var inv = dock.drills ? invite(learn, save, now, sm) : null, fresh = {}, shown = seen.n || {}, k;
    var day = M().dayKey(now), newZoo = zooCount(save) > (seen.zoo || 0) && (!!seen.zukan || (shown.zukan || 0) <= tn.SEEN_SHOWS || Object.keys(save.zoo).some(function (x) { return save.zoo[x] === day; }));
    var tabs = { chara: extra > (seen.charas || 0), deco: !!NB.Deco && NB.Deco.count(save) > (seen.decos || 0), zukan: newZoo || (!!seen.zukan && stN >= (seen.stars || 0) + 5) };
    // 「あたらしい」の印は、同時に1つだけ（全部に付いていると、どれも新しく見えない）：図鑑・なかまに増えたもの ＞ まだ開いていない入口（SEEN_SHOWS 回まで）。
    // （前は、図鑑を開いたことの無い子で「ずかんに ふえた！」と言いながら、印がタイムアタックに付いていた）
    k = tabs.chara || tabs.zukan || tabs.deco ? 'zukan' : ['drills', 'toku'].filter(function (x) { return dock[x] && !seen[x] && (shown[x] || 0) <= tn.SEEN_SHOWS && !(x === 'drills' && inv); })[0];
    if (k && dock[k] && (grade >= 4 || k === 'zukan')) fresh[k] = true;
    var star = NB.Stars && f > 0 ? (save.con && save.con.k > 0 ? save.con.id : NB.Stars.next(save, now).id) : null;
    return {
      flights: f, ghost: opp || null, cont: cont, due: due, goal: f > 0 ? aimOf(save, grade, now, save.way && save.way.next) : null, tabi: tabi(save, grade), reward: nearReward(save, grade), usual: f >= tn.USUAL_MIN ? M().usual(save) : 0,
      medals: save.today && save.today.medals ? save.today.medals.slice() : [],
      medalN: { bronze: save.medals ? save.medals.bronze || 0 : 0, silver: save.medals ? save.medals.silver || 0 : 0, gold: save.medals ? save.medals.gold || 0 : 0 },
      dock: dock, fresh: fresh, tabs: tabs, invite: inv, toku: toku, tokuNow: cur ? cur.id : null,
      star: star, starUp: !!star && !!save.stars[star] && !save.stars[star].g,       // つぎに さがす星座（ぜんぶ見つけたあとは、銀を金に）
    };
  }
  // 図鑑を開くときに、見せて光らせるもの：前に開いたあとに ふえた なかま（きょう会ったもの）・この回に見つけた星座。無ければ null
  function freshZoo(save, now, tapped, res) {
    var day = M().dayKey(now), more = zooCount(save) > ((save.seen || {}).zoo || 0), zoo = [], k;
    if (res && res.collect && tapped) zoo = res.collect.zoo.slice();
    else if (more) for (k in save.zoo) if (save.zoo[k] === day) zoo.push(k);
    var star = res && res.star && (tapped || zoo.length) ? res.star.id : null;
    return zoo.length || star ? { zoo: zoo, star: star } : null;
  }
  // 入口を開いた：「あたらしい」の印を消す
  function markSeen(save, what) {
    var s = save.seen = obj(save.seen);
    if (what === 'zukan') { s.zoo = zooCount(save); s.stars = NB.Stars ? NB.Stars.count(save) : 0; }
    else if (what === 'chara') { var n = 0; EXTRA_CHARAS.forEach(function (id) { if (met1(save, id)) n++; }); s.charas = n; }
    else if (what === 'deco' && NB.Deco) s.decos = NB.Deco.count(save);
    s[what] = 1;
  }

  // ---------------------------------------------------------------- タイムアタック

  function medalRank(m) { return m ? MEDALS.indexOf(m) + 1 : 0; }
  // つぎのメダルと、そこまでの差（ms）。ベストがまだなら、銅メダルのタイムを見せる
  function nextMedal(def, best) {
    var i, at;
    for (i = 0; i < MEDALS.length; i++) { at = medalAt(def, MEDALS[i]); if (!(best > 0) || best > at) return { kind: MEDALS[i], at: at, gap: best > 0 ? best - at : null }; }
    return null;
  }
  // 虹・極のタイム：中身の けた数から（1回だけ数える）
  var keysOf = {};
  function medalAt(def, kind) {
    if (def.medal[kind]) return def.medal[kind];
    if (!keysOf[def.id]) { var g5 = def.grade >= 5; keysOf[def.id] = L().drill(L().create(g5 ? 5 : 2), def.id, function () { return 0.5; }).reduce(function (a, p) { return a + p.answer.keys.length; }, 0); }
    var q = (def.grade >= 5 ? T().DRILL_TOP.g5 : T().DRILL_TOP.g2)[kind];
    return Math.min(Math.round((q[0] * def.n + q[1] * keysOf[def.id]) * 2) * 500, Math.round(def.medal.gold * (kind === 'kiwami' ? 0.7 : 0.85) / 500) * 500);
  }
  function medalOf(def, ms) { var i; if (!(ms > 0)) return null; for (i = MEDALS.length - 1; i >= 0; i--) if (ms <= medalAt(def, MEDALS[i])) return MEDALS[i]; return null; }
  // 次の目標：つぎのメダル。金まで取って 虹が遠い間は「自分のベストの少し先」
  function nextGoal(def, best) {
    var m = nextMedal(def, best);
    if (m && best > 0 && m.gap > best * T().DRILL_NEXT_FAR && MEDALS.indexOf(m.kind) >= 3) m = null;      // 虹・極が まだ遠い：自分のベストの少し先を
    return m || { kind: 'self', at: Math.floor(best * T().DRILL_SELF_NEXT / 10) * 10, gap: best - Math.floor(best * T().DRILL_SELF_NEXT / 10) * 10 };
  }

  function long5(d) { return d.skill === 'mul_mix_5' || d.skill === 'div_basic_5'; }
  // その子の学年・進み具合に合う種目だけ（教わる順）。おすすめを1つ（rec:true）。うしろに、まだ開いていない種目を影のカードで見せる
  function drillList(learn, save, now, sm0) {
    var tn = T(), sm = sm0 || L().summary(learn, now), day = M().dayKey(now), skills = {}, hist = {}, out = [], lock = [], base = DRILL_BASE[sm.grade >= 5 ? 5 : 2] || [];
    sm.skills.forEach(function (s) { skills[s.id] = s; });
    sm.drills.forEach(function (d) { hist[d.id] = d; });
    L().drillsFor(sm.grade).forEach(function (def) {
      var s = skills[def.skill], h = hist[def.id] || { best: null, medal: null, history: [] };
      var open = sm.grade >= 5 || base.indexOf(def.id) >= 0 || h.history.length > 0 || (!!s && (s.stars >= 1 || (s.n >= tn.DRILL_OPEN_N && s.acc >= tn.DRILL_OPEN_ACC)));
      if (!open) { lock.push({ id: def.id, name: def.name, n: def.n, locked: true, need: Math.max(1, tn.DRILL_OPEN_N - (s ? s.n : 0)), rec: false }); return; }
      var last = h.history.length ? h.history[h.history.length - 1] : null, sk = L().skill(def.skill);
      var days = last ? Math.round((Date.parse(day) - Date.parse(last.date)) / 86400000) : null;
      out.push({
        id: def.id, name: def.name, n: def.n, skill: def.skill, order: sk ? sk.order : 999, def: def,
        best: h.best, medal: medalOf(def, h.best), next: nextGoal(def, h.best), last: last, days: days, plays: h.history.length,
        stars: s ? s.stars : 0, bolt: s ? s.bolt || 0 : 0, seen: !!s && s.n >= tn.DRILL_OPEN_N, rec: false,
      });
    });
    out.sort(function (a, b) { return a.order - b.order; });
    // おすすめ：まだ やっていない得意な種目（はじめてのメダルが取れそう）＞ きょうまだの種目で、つぎのメダルに近いもの ＞ しばらく やっていない種目
    var bestI = -1, bestS = -99, any = out.some(function (d) { return d.plays > 0; }), short = out.some(function (d) { return !d.plays && !long5(d); });
    out.forEach(function (d, i) {
      var sc;
      // まだの種目：正確（★）だが まだ速くない（⚡3でない）ものを先に、同じなら むずかしいほう（教わる順のうしろ）。
      // （★が多いほど・教わる順の前ほど高い点だったので、九九を終えた子に ずっと「10までの たし算」をすすめていた）
      // その計算にまだ会っていない種目（小5の はじめの 3.14）は、少し下げる
      // はじめてのタイムアタックは、短い種目から（36 問の種目は、1分半ずっと同じことのくり返しに見えた）
      // 小5の 九九・わり算 36 問は、やっていない短い種目があるうちは すすめない（もう知っている数字を1分以上打ちつづける）
      if (long5(d) && short) sc = -10;
      else if (!d.plays) sc = (d.seen ? 50 : 42) + (d.bolt >= 3 ? 5 : Math.min(2, d.stars) * 10) + Math.min(9, d.order * 0.3) - (!any && d.n > tn.DRILL_FIRST_N ? 45 : 0);
      else if (d.days === 0) sc = 10;                        // きょうはもう遊んだ
      else sc = 60 + Math.min(10, d.days || 0) + (d.next && d.next.kind !== 'self' && d.next.gap != null && d.next.gap < d.next.at * 0.15 ? 30 : 0);
      if (sc > bestS) { bestS = sc; bestI = i; }
    });
    if (bestI >= 0) out[bestI].rec = true;
    return out.concat(sm.grade >= 5 ? lock : lock.slice(0, tn.DRILL_LOCK_SHOW));
  }

  // 本編からの さそい：その日の INVITE_FROM 回目からの結果・待機で、タイムアタックをまだしていない日に1つ。
  //   つぎのメダルが すぐそこ（自分のベストの INVITE_GAP 以内）＞ 前に遊んだ種目（相手は自分のベスト。遠いメダルの秒数は言わない）＞ まだの種目のうち短いもの。
  //   いま のばしている計算と同じ種目を先に。小5の九九・わり算は さそわない（もう知っている数字なので）
  function invite(learn, save, now, sm) {
    var tn = T(), runs = save.today && save.today.date === M().dayKey(now) ? save.today.runs.length : 0, f = save.focus, list, best = null, bs = -1;
    if (runs < tn.INVITE_FROM) return null;
    try { list = drillList(learn, save, now, sm).filter(function (d) { return !d.locked; }); } catch (e) { return null; }
    if (list.some(function (d) { return d.days === 0; })) return null;
    var any = list.some(function (d) { return d.plays > 0; });
    list.forEach(function (d) {
      var near = d.best && d.next && d.next.kind !== 'self' && d.next.gap <= d.best * tn.INVITE_GAP, sc;
      if (long5(d)) return;
      if (!d.plays && (!d.seen || (!any && d.n > tn.DRILL_FIRST_N))) return;      // はじめての1つは、短くて（10 問まで）メダルに届く種目から
      sc = (near ? 100 : d.plays ? 60 + Math.min(10, d.days || 0) : 40 + Math.min(9, d.order * 0.2)) + (f && (f.id === d.skill || (f.id === 'kuku69' && /^mul_[6-9]$/.test(d.skill))) ? 15 : 0);
      if (sc > bs) { bs = sc; best = { id: d.id, name: d.name, n: d.n, kind: near ? 'medal' : d.plays ? 'self' : 'first', medal: near ? d.next.kind : null, gap: near ? d.next.gap : 0, best: d.best || 0 }; }
    });
    return best;
  }

  // ★ いちばん惜しい種目：もう記録があって、つぎのメダルまでの差が、自分のベストに くらべて いちばん小さいもの（差が 12% より大きいものは「惜しい」と言わない）。
  //   小5は、受験で すぐ言えると得をする種目（平方数・3.14・分数と小数・25×・％と小数・比）を先に。□の九九・小数の九九は そのつぎ、九九 ぜんぶ・わり算 36 は、ほかに惜しい種目が無いときだけ（受験勉強中の子の いちばんの めあてが「九九」になっていた）
  //   ランチャーのホームが「あと0.78秒で虹」と言うのに使う：NB.Drill.near(profile) → { id, name, best（ms）, left（ms）, medal（'bronze'|'silver'|'gold'|'rainbow'|'kiwami'）} | null
  function nearDrill(profile, now) {
    var best = null, by = {}, sm;
    try { sm = L().summary(profile.learn, now || Date.now()); } catch (e) { return null; }
    L().drillsFor(sm.grade).forEach(function (d) { by[d.id] = d; });
    sm.drills.forEach(function (d) {
      var def = by[d.id], m, k, late;
      if (!def || !(d.best > 0)) return;
      m = nextMedal(def, d.best);
      if (!m || !(m.gap > 0)) return;
      k = m.gap / d.best;
      late = sm.grade < 5 ? 0 : long5(def) ? 2 : T().DRILL_NEAR_LATE.indexOf(d.id) >= 0 ? 1 : 0;
      if (k <= T().DRILL_NEXT_FAR && (!best || late < best.late || late === best.late && k < best.k)) best = { id: d.id, name: def.name, best: d.best, left: m.gap, medal: m.kind, k: k, late: late };
    });
    if (best) { delete best.k; delete best.late; }
    return best;
  }
  NB.Drill = Object.assign(NB.Drill || {}, { near: nearDrill });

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

  // ---------------------------------------------------------------- つぎの回の めあて（待機の札と、結果のさいごの1行）
  // 相手を弱くするのでなく、めあてを変える：つぎの1回で なかまになる ＞（回ごとに順に）つぎの道で会えそうな なかま・延長の記録・全問正解の金の輪
  function aimOf(save, grade, now, way) {
    var rew = nearReward(save, grade), alts = (save.recent || []).slice(-5).map(function (r) { return r.alt; }), list = [], z;
    if (rew.id && alts.length && rew.left <= Math.min.apply(null, alts)) return { kind: 'chara', id: rew.id };
    var d = NB.Deco ? NB.Deco.next(save, grade) : null;
    if (d && d.left <= 1) return { kind: 'deco', id: d.id, name: d.name, left: 1 };       // 結果の画面で「つぎの 1回で もらえる！」と言ったことを、待機でも
    z = zooList(save).filter(function (e) { return !e.open && e.way === way && (e.left === 1 || e.kind !== 'visits') && (e.reached || e.kind === 'reach') && !(e.kind === 'reach' && e.tier === 0); });      // 出発の場所で会えるものは、めあてにしない（「まちまで いこう」になる）
    z.sort(function (a, b) { return (b.kind === 'reach') - (a.kind === 'reach') || a.tier - b.tier; });
    if (z.length) list.push({ kind: 'zoo', id: z[0].id, z: z[0] });
    if (save.overBest >= 3) list.push({ kind: 'over', n: save.overBest });
    // 金の輪を とったばかりの回のすぐあとには、同じことを言わない
    var last = (save.recent || []).slice(-1)[0];
    if (!(last && last.raw)) list.push({ kind: 'ring' });
    return list.length ? list[M().runs(save) % list.length] : null;
  }

  // 結果の画面の めあて（1つだけ。4.6）：つぎの1回で かならず もらえるもの ＞ あと少しの空 ＞ かざり（あと2〜3回） ＞ なかま（あと◯回くらい） ＞ つぎの空 ＞ 金の輪。
  //   o ＝ { alt, tier（着いた空）, way（とんだ道）, next（つぎの道）, toku, jiku }
  function cardGoal(save, grade, now, o) {
    var rew = nearReward(save, grade), alts = (save.recent || []).slice(-5).map(function (r) { return r.alt; }), low = alts.length ? Math.min.apply(null, alts) : 0, mid = alts.length ? alts.slice().sort(function (a, b) { return a - b; })[alts.length >> 1] : 0;
    var d = NB.Deco ? NB.Deco.next(save, grade) : null, z = null, list, zone = null;
    if (rew.id && low > 0 && rew.left <= low) return { kind: 'chara', id: rew.id };
    // ★ 写した問題が半分をこえた回：取り上げないが、数え方を進めない。3問 直せば もらえる（artdeco.js の earn・frame.js の naoshiDone）
    if (d && o.copied) return { kind: 'deco', id: d.id, name: d.name, left: d.left, fix: NB.Deco.FIX_N };
    // 答えを写してばかりの回には かざりの星が たまらない（artdeco.js の OWN_MIN）。「つぎの 1回で もらえる」と言わずに、どうすれば もらえるかを言う
    if (d && o.own != null && o.own < NB.Deco.OWN_MIN) return { kind: 'deco', id: d.id, name: d.name, left: 1, own: NB.Deco.OWN_MIN };
    if (d && d.left <= 1) return { kind: 'deco', id: d.id, name: d.name, left: 1 };
    if (!o.toku && !o.jiku && o.way && NB.Ways) {
      list = M().zones(save, grade, NB.Ways.get(o.way)).list; z = list[o.tier + 1];
      if (z && z.from > o.alt) zone = { kind: 'zone', way: o.way, z: o.tier + 1, m: Math.ceil(z.from - o.alt) };
      if (zone && zone.m <= Math.max(60, o.alt * 0.12)) return zone;
    }
    if (d) return { kind: 'deco', id: d.id, name: d.name, left: d.left };
    if (rew.id && mid > 0 && rew.left <= mid * 12) return { kind: 'charaFar', id: rew.id, left: Math.max(2, Math.ceil(rew.left / mid)) };
    // かざりを ぜんぶ もらったあと（3週目から）：届くものを順に。たびの つぎの星・まだ会っていない なかま・まちがえるまで とぶ記録・金の輪。遠すぎる空（あと 2,000m）は言わない
    var leg = tabi(save, grade), a = aimOf(save, grade, now, o.next);
    list = [];
    if (mid > 0 && leg.left <= mid * 12) list.push({ kind: 'tabi', id: leg.dest, left: Math.max(1, Math.ceil(leg.left / mid)) });
    if (a && !(a.kind === 'over' && (o.jiku || o.toku))) list.push(a);
    if (zone && zone.m <= Math.max(80, o.alt * 0.3)) list.push(zone);
    return list.length ? list[M().runs(save) % list.length] : zone || { kind: 'ring' };
  }

  NB.Collect = {
    cardGoal: cardGoal, ZOO: ZOO, ENCHO: ENCHO, starters: starters, extras: extras, aimOf: aimOf, isFree: isFree, medalAt: medalAt, medalOf: medalOf, BASE_CHARAS: BASE_CHARAS, EXTRA_CHARAS: EXTRA_CHARAS, CHARA_IDS: BASE_CHARAS.concat(EXTRA_CHARAS), MEDALS: MEDALS,
    repair: repair, afterRun: afterRun, tabi: tabi, charaList: charaList, charaOpen: charaOpen, zooList: zooList, zooCount: zooCount, meet: meet,
    today: today, freshZoo: freshZoo, markSeen: markSeen, drillList: drillList, drillDone: drillDone, drillGhost: drillGhost, nextMedal: nextMedal, nextGoal: nextGoal, medalRank: medalRank,
    destOf: destOf, medalTotal: medalTotal, medalStars: medalStars, nearReward: nearReward, addHalf: addHalf, invite: invite,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Collect;
})();
