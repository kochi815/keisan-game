/*
 * ほしのぼり — 道すじ（どこから出発して、どんな空をのぼるか）。DOM に依存しない（Node からも require できる）。
 *
 * 1本の道は 6つの段でできている：0 出発の場所 → 1 雲の上（3問で着く）→ 2 高い空 → 3 星空 → 4 宇宙 → 5 ゴールの星。
 * 段の境目（m）は、どの道でも同じ（meta.js の zones。だから、どの道をとんでも高さをくらべられる）。道でちがうのは景色と、会えるものと、足場と、よけるもの。
 * 段の途中で、空の絵だけがもう1回変わる所がある（b の付いた絵。段2 の 38%・段3 の 85%）。
 *
 *   NB.Ways.LIST                          → 道の一覧（下の WAYS）
 *   NB.Ways.get(id)                       → 1本の道 { id, plat, pillar, hazard, goal, bgm, looks:{ 絵の id: LOOK }, tiers:[絵の id…], mids:{ 2: 絵の id, 3: 絵の id } }
 *   NB.Ways.open(save, grade)             → いま行ける道の id（えらぶボタンで回す順）
 *   NB.Ways.next(save, grade, now)        → つぎの道の id。save.way.next に控えて、とぶまで動かさない（待機の景色・ボタンの絵・本編が同じになる）
 *   NB.Ways.cycle(save, grade, now)       → えらぶボタン：行ける道を順に1つ進めて、その id
 *   NB.Ways.fly(save, id)                 → とんだ道を控える（1プレイの結果を保存するとき）
 *   保存（games.nobori.way）：{ next, seen:{ id: とんだ回数 }, last:[直前の2本] }
 *
 * LOOK（空の絵1つ）：sky ＝ 空の4色（上から）、dark ＝ 夜の絵か（星をしきつめる・光は「足す」）、milky ＝ 天の川のこさ、con ＝ 星座、tint ＝ 遠い夜空にうすく重ねる光の色、
 *   sun ＝ 'day' | 'dusk'、cloud ＝ 雲の色（day / dusk / night / candy / leaf）、n ＝ 手前の雲の数、sea ＝ 足もとの雲の海の色、
 *   fx ＝ 空に動くもの（sky.js の FX）、put ＝ 空におく大きなもの [絵の名前, よこ 0〜1, 大きさ, 上の出発（画面の高さの割合）, 下の終わり, ゆれ]（のぼるにつれて上から下へ通りすぎる）
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});

  var WAYS = [
    {
      // 小2の、生まれてはじめての1回だけ（2回目からは通らない）。小5は 1回目が「夜の街」で、ここは ひとまわりの さいご
      id: 'machi', plat: 'cloud', hazard: 'thunder', goal: 'moonBig', bgm: [0, 1, 2, 3, 4, 5], ground: 'town',
      tiers: ['town', 'cloud', 'sunset', 'stars', 'aurora', 'moon'], mids: { 2: 'twilight', 3: 'galaxy' },
      looks: {
        town: { sky: null, sun: 'day', cloud: 'day', n: 2, fx: 'gull' },
        cloud: { sky: null, sun: 'day', cloud: 'day', n: 2, sea: 'day', fx: 'bow' },
        sunset: { sky: null, sun: 'dusk', cloud: 'dusk', n: 2, sea: 'dusk', fx: 'wind' },
        twilight: { sky: null, sun: 'dusk', cloud: 'dusk', n: 2, sea: 'dusk', fx: 'firststar' },
        stars: { sky: null, dark: true, milky: 0.3, con: true, cloud: 'night', n: 1, sea: 'night', fx: 'lantern' },
        galaxy: { sky: null, dark: true, milky: 1.6, cloud: 'night', n: 1, sea: 'night', fx: 'meteor' },
        aurora: { sky: null, dark: true, milky: 0.7, fx: 'aurora', limb: true },
        moon: { sky: null, dark: true, milky: 0.7 },
      },
    },
    {
      id: 'okashi', plat: 'candy', pillar: 'cane', hazard: 'candyball', goal: 'pancake', bgm: [2, 0, 1, 3, 5, 4], ground: 'candy',
      tiers: ['ok0', 'ok1', 'ok2', 'ok3', 'ok4', 'ok5'], mids: { 2: 'ok2b', 3: 'ok3b' },
      looks: {
        ok0: { sky: ['#ff8fbb', '#ffbcd8', '#ffe3ec', '#fff3cf'], cloud: 'candy', n: 2, fx: 'sprinkle' },
        ok1: { sky: ['#7fd0ff', '#bfe8ff', '#ffe0f2', '#fff2c8'], sun: 'day', cloud: 'candy', n: 2, sea: 'candy', fx: 'bubble', put: [['donut', 0.2, 1.25, -0.2, 1.1, 1], ['lolly', 0.52, 0.9, -0.75, 0.9, 1]] },
        ok2: { sky: ['#a86fe0', '#ff8fbd', '#ffbd7c', '#ffe9a0'], sun: 'dusk', cloud: 'candy', n: 2, sea: 'candy', fx: 'sprinkle', put: [['cakeisle', 0.24, 1.3, -0.35, 1.0, 1]] },
        ok2b: { sky: ['#5a35a0', '#b456b4', '#ff8f9c', '#ffcf86'], sun: 'dusk', cloud: 'candy', n: 2, sea: 'candy', fx: 'sprinkle', put: [['donut', 0.3, 1, -0.3, 1.1, 1]] },
        ok3: { sky: ['#2a1158', '#5a288a', '#a045a2', '#ef8ab0'], dark: true, milky: 0.5, tint: '255,150,210', cloud: 'night', n: 1, fx: 'konpei' },
        ok3b: { sky: ['#190d44', '#43207a', '#863a9e', '#d674b6'], dark: true, milky: 1.3, tint: '255,190,120', cloud: 'night', n: 0, fx: 'konpei' },
        ok4: { sky: ['#1a0a24', '#3d1b3c', '#6e3646', '#a8644e'], dark: true, milky: 0.4, fx: 'sprinkle', put: [['choco', 0.27, 1.5, -0.1, 0.75, 0]] },
        ok5: { sky: ['#120726', '#2c1350', '#56277a', '#904f9a'], dark: true, milky: 0.7, tint: '255,200,120', fx: 'konpei' },
      },
    },
    {
      id: 'umi', plat: 'ring', hazard: 'thunder', goal: 'blue', bgm: [1, 2, 0, 3, 4, 5], ground: 'island',
      tiers: ['um0', 'um1', 'um2', 'um3', 'um4', 'um5'], mids: { 2: 'um2b', 3: 'um3b' },
      looks: {
        um0: { sky: ['#1584dc', '#45b9f4', '#9ee8f6', '#eafcf0'], sun: 'day', cloud: 'day', n: 1, fx: 'gull' },
        um1: { sky: ['#1767cf', '#3b9cf0', '#8bd3ff', '#f4fcff'], sun: 'day', cloud: 'day', n: 1, fx: 'gull', put: [['tower', 0.2, 1.05, -0.5, 1.15, 0], ['tower', 0.62, 0.7, -1.0, 1.0, 0]] },
        um2: { sky: ['#1f6f9c', '#e88a72', '#ffb765', '#ffe7a2'], sun: 'dusk', cloud: 'dusk', n: 1, sea: 'dusk', fx: 'wind' },
        um2b: { sky: ['#0b1340', '#262a74', '#6a4290', '#d0628c'], dark: true, milky: 0, cloud: 'dusk', n: 1, fx: 'hanabi' },
        um3: { sky: ['#03102e', '#0b2c68', '#195f90', '#3fa9ac'], dark: true, milky: 1.5, tint: '90,220,255', cloud: 'night', n: 1, fx: 'whale' },
        um3b: { sky: ['#030c26', '#0a2256', '#124a80', '#2a8a9a'], dark: true, milky: 0.6, con: true, cloud: 'night', n: 0, fx: 'meteor' },
        um4: { sky: ['#02071c', '#081a48', '#103a6c', '#1c6c88'], dark: true, milky: 0.4, fx: 'meteor', limb: true },
        um5: { sky: ['#020316', '#061038', '#0c2358', '#14397c'], dark: true, milky: 0.8, tint: '90,150,255' },
      },
    },
    {
      id: 'yuki', plat: 'snow', pillar: 'cliff', hazard: 'snowball', goal: 'saturn', bgm: [1, 0, 2, 4, 3, 5], ground: 'snowmt',
      tiers: ['yk0', 'yk1', 'yk2', 'yk3', 'yk4', 'yk5'], mids: { 2: 'yk2b', 3: 'yk3b' },
      looks: {
        yk0: { sky: ['#6aa9e2', '#a5d3f3', '#dcf1fc', '#ffffff'], cloud: 'day', n: 2, fx: 'snow' },
        yk1: { sky: ['#58b2ea', '#b3e2fb', '#eefaff', '#ffeef4'], sun: 'day', cloud: 'day', n: 1, sea: 'day', fx: 'dust', put: [['crystal', 0.22, 1.35, -0.2, 1.1, 1], ['crystal', 0.55, 0.8, -0.8, 1.0, 1]] },
        yk2: { sky: ['#5468c4', '#c596d6', '#ffb3b0', '#ffe9c4'], sun: 'dusk', cloud: 'dusk', n: 1, sea: 'dusk', fx: 'dust', put: [['peaks', 0.42, 1.9, 0.5, 0.98, 0]] },
        yk2b: { sky: ['#2a3a90', '#645eb6', '#cc8cbc', '#ffbfa4'], sun: 'dusk', cloud: 'dusk', n: 1, sea: 'dusk', fx: 'firststar' },
        yk3: { sky: ['#030e2c', '#09284e', '#0e4d60', '#1f8a76'], dark: true, milky: 0.4, fx: 'aurora' },
        yk3b: { sky: ['#081242', '#173884', '#3a7cc0', '#a4e0f4'], dark: true, milky: 0.8, tint: '170,230,255', con: true, fx: 'dust' },
        yk4: { sky: ['#040926', '#10275a', '#255089', '#5a9ac8'], dark: true, milky: 0.6, fx: 'dust', put: [['iceplanet', 0.27, 1.35, -0.1, 0.75, 0]] },
        yk5: { sky: ['#06051e', '#19123e', '#3e265c', '#7a4a70'], dark: true, milky: 0.8, tint: '255,200,150' },
      },
    },
    {
      id: 'mori', plat: 'leaf', pillar: 'tree', hazard: 'acorn', goal: 'moonBig', bgm: [0, 2, 1, 3, 5, 4], ground: 'forest',
      tiers: ['mo0', 'mo1', 'mo2', 'mo3', 'mo4', 'mo5'], mids: { 2: 'mo2b', 3: 'mo3b' },
      looks: {
        mo0: { sky: ['#175a58', '#37937a', '#93d29a', '#f0f4b4'], cloud: 'leaf', n: 1, fx: 'firefly' },
        mo1: { sky: ['#2a9a98', '#7ad2b6', '#d3f0c2', '#fff6c8'], sun: 'day', cloud: 'day', n: 1, sea: 'leaf', fx: 'leafgreen' },
        mo2: { sky: ['#a03c42', '#e8804a', '#ffbd66', '#fff0ac'], sun: 'dusk', cloud: 'dusk', n: 1, sea: 'dusk', fx: 'leafred' },
        mo2b: { sky: ['#452a6c', '#964a74', '#e0865a', '#ffd088'], sun: 'dusk', cloud: 'dusk', n: 1, sea: 'dusk', fx: 'leafred' },
        mo3: { sky: ['#05182a', '#103848', '#215e68', '#4a9884'], dark: true, milky: 0.4, con: true, cloud: 'night', n: 1, fx: 'firefly' },
        mo3b: { sky: ['#080e30', '#1d2c68', '#3a5698', '#78a0c0'], dark: true, milky: 1.2, cloud: 'night', n: 0, fx: 'meteor' },
        mo4: { sky: ['#050922', '#131b4a', '#283676', '#48609e'], dark: true, milky: 0.7, tint: '150,255,190', limb: true, fx: 'lantern' },
        mo5: { sky: ['#09091e', '#1a1842', '#382d64', '#6a4e80'], dark: true, milky: 0.6, fx: 'firefly' },
      },
    },
    {
      id: 'yoru', plat: 'night', pillar: 'tower', hazard: 'thunder', goal: 'moonBig', bgm: [3, 1, 4, 0, 5, 4], ground: 'city',
      tiers: ['yo0', 'yo1', 'yo2', 'stars', 'yo4', 'yo5'], mids: { 2: 'yo2b', 3: 'yo3b' },
      looks: {
        yo0: { sky: ['#0b123c', '#262e7a', '#5a4a9c', '#ea8c86'], dark: true, milky: 0, cloud: 'night', n: 1, fx: 'search' },
        yo1: { sky: ['#0e1850', '#283c8c', '#5e78c6', '#b2c0ec'], dark: true, milky: 0.2, cloud: 'night', n: 2, sea: 'night', put: [['crescent', 0.24, 1.15, -0.15, 0.95, 0]] },
        yo2: { sky: ['#0a0f36', '#1c276c', '#3c479c', '#6e6cc0'], dark: true, milky: 0.3, con: true, cloud: 'night', n: 1, sea: 'night', fx: 'lantern' },
        yo2b: { sky: ['#0a0c30', '#221c60', '#4f3a8e', '#a45ea4'], dark: true, milky: 0.5, cloud: 'night', n: 1, sea: 'night', fx: 'hanabi' },
        stars: { sky: null, dark: true, milky: 0.4, con: true, cloud: 'night', n: 1, fx: 'whale' },
        yo3b: { sky: ['#0a0530', '#2a1260', '#63288c', '#b04f9c'], dark: true, milky: 1.8, fx: 'meteor' },
        yo4: { sky: ['#03061e', '#081a48', '#0e3a5c', '#175f70'], dark: true, milky: 0.6, fx: 'aurora', limb: true },
        yo5: { sky: ['#01020e', '#050922', '#0e1238', '#1c1a4e'], dark: true, milky: 0.7 },
      },
    },
    {
      id: 'uchuu', plat: 'rock', pillar: 'cable', hazard: 'meteorite', goal: 'galaxyBig', bgm: [5, 4, 3, 5, 2, 4], ground: 'port', high: true,
      tiers: ['uc0', 'uc1', 'uc2', 'uc3', 'uc4', 'uc5'], mids: { 2: 'uc2b', 3: 'uc3b' },
      looks: {
        uc0: { sky: ['#02030f', '#071238', '#12387a', '#3a86c8'], dark: true, milky: 0.4 },
        uc1: { sky: ['#03041a', '#0a1440', '#17306a', '#2a5a9c'], dark: true, milky: 0.7, con: true, limb: true, put: [['station', 0.25, 1.2, -0.3, 1.05, 1]] },
        uc2: { sky: ['#0a0614', '#221432', '#45294a', '#745058'], dark: true, milky: 0.5, fx: 'rocks' },
        uc2b: { sky: ['#080418', '#1c1040', '#3f2468', '#7c3f7e'], dark: true, milky: 0.8, fx: 'rocks' },
        uc3: { sky: ['#0a0820', '#231a40', '#5a3a50', '#a46c5a'], dark: true, milky: 0.3, put: [['jupiter', 0.28, 1.9, 0, 0.95, 0]] },
        uc3b: { sky: ['#07061e', '#1a1644', '#3c3070', '#74608e'], dark: true, milky: 0.6, fx: 'meteor', put: [['saturn', 0.28, 1.4, -0.1, 0.9, 0]] },
        uc4: { sky: ['#0a0228', '#38105a', '#882a88', '#f27aa2'], dark: true, milky: 1.8, tint: '255,110,170', fx: 'dust' },
        uc5: { sky: ['#020212', '#0a0a30', '#191a58', '#3a3a92'], dark: true, milky: 0.9, tint: '140,150,255' },
      },
    },
  ];
  var BY = {};
  WAYS.forEach(function (w) { BY[w.id] = w; });

  // はじめに回る順（小2はあかるくて目新しいものから、小5は夜空と宇宙から）。FIRST ＝ 生まれてはじめての1回
  //   小5の1回目は「夜の街」（青い空・家・虹から始まると、開いた10秒で「小さい子のゲーム」に見えた）。昼の町は、小5では ひとまわりの さいごに出てくる
  var ORDER = { lo: ['okashi', 'umi', 'yuki', 'mori', 'yoru', 'uchuu'], hi: ['yoru', 'uchuu', 'yuki', 'umi', 'mori', 'okashi', 'machi'] };
  var FIRST = { lo: ['machi'], hi: ['yoru'] }, LATE = { okashi: 2, machi: 2 };      // LATE：小5では、かわいい2本は ほかの道を2回ずつ とんでから（道のボタンなら、いつでも選べる）

  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }
  function repair(g) {
    var w = g.way;
    if (!w || typeof w !== 'object' || Array.isArray(w)) w = g.way = { next: '', seen: {}, last: [] };
    if (typeof w.next !== 'string' || (w.next && !BY[w.next])) w.next = '';
    if (!w.seen || typeof w.seen !== 'object') w.seen = {};
    if (!Array.isArray(w.last)) w.last = [];
    w.last = w.last.filter(function (id) { return !!BY[id]; }).slice(-2);
    return g;
  }
  function flown(save) { return (save.flights || 0) > 0 || (save.tokuRuns || 0) > 0; }      // 特訓だけ遊んだ子も、2回目からは町を通らない
  // 行ける道。宇宙の港は、小5は はじめから、小2は 星空に1回 とどいてから（行ったことのある高い空から始められる）
  function open(save, grade) {
    if (!flown(save)) return grade >= 4 ? FIRST.hi : FIRST.lo;
    var zd = save.zoneDays && save.zoneDays.stars;
    var z = save.zoo || {}, lo = z.bird && z.rainbow ? ORDER.lo : ORDER.lo.concat(['machi']);      // 町の なかまに まだ会っていない小2は、町にも行ける（図鑑の段が、ずっと影のままにならない）
    return (grade >= 4 ? ORDER.hi : lo).filter(function (id) { return !BY[id].high || grade >= 4 || (!!zd && zd.n > 0); });
  }
  function mixed(s) { var h = 2166136261, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }

  // いちばん とんでいない道から。直前の2本はのぞく。同じ回数なら、はじめの1周は決まった順、2周目からは周ごとに並びが変わる
  function choose(save, grade) {
    var w = save.way, list = open(save, grade), pool;
    function used(id) { return num(w.seen[id], 0) + (grade >= 4 ? LATE[id] || 0 : 0); }
    pool = list.filter(function (id) { return w.last.indexOf(id) < 0; });
    if (!pool.length) pool = list.filter(function (id) { return w.last[w.last.length - 1] !== id; });
    if (!pool.length) pool = list;
    var low = Math.min.apply(null, pool.map(used));
    pool = pool.filter(function (id) { return used(id) === low; });
    if (low > 0) pool.sort(function (a, b) { return mixed(a + low) - mixed(b + low); });
    return pool[0];
  }
  function next(save, grade) {
    repair(save);
    var w = save.way, list = open(save, grade);
    if (!w.next || list.indexOf(w.next) < 0) w.next = choose(save, grade);
    return w.next;
  }
  function cycle(save, grade) {
    var list = open(save, grade), i = list.indexOf(next(save, grade));
    save.way.next = list[(i + 1) % list.length];
    return save.way.next;
  }
  function fly(save, id) {
    repair(save);
    var w = save.way;
    w.seen[id] = num(w.seen[id], 0) + 1;
    w.last = w.last.concat([id]).slice(-2);
    if (w.next === id) w.next = '';
  }

  NB.Ways = { LIST: WAYS, get: function (id) { return BY[id] || BY.machi; }, has: function (id) { return !!BY[id]; }, open: open, next: next, cycle: cycle, fly: fly, repair: repair };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Ways;
})();
