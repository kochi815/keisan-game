/*
 * ズバッと！ほしがえし — 続ける理由のしくみ（国とり地図の進み・レベルと解放・きょうのぶん・保存の形）。docs/spec-zuba.md §8・§10
 * 純粋な計算だけ（DOM・絵・音に触らない。tools/sim-zuba.js が Node でそのまま回す）。画面は home.js、絵は art-map.js。
 * 決まり：ここで増えるのは「見た目と行き先」だけ。合戦の威力・かえした星の数には、レベルも解放も地図も影響しない。
 *
 * 保存（profile.games.zuba。v:3）：
 *   battles, bestStars（全ステージの最高）, best{ステージ: 星}, bestForm{short, full}（合戦の形ごとの自己ベスト。下の M.bestOf）,
 *   star3{ステージ: ★ 1〜3。★が1つでもあれば「とった」}, bestRush, bestQuick（「九九・たし算 1もん」のいちばん速い合戦の ms）, maxIkioi, pace,
 *   totalStars（経験値＝かえした星の合計）, fracOk, nakama[{k, n, t}], nigeWon,
 *   took{国: 取った時刻 ms}, day{k: 日付の鍵, n: その日の合戦の数}, last{t, stage, k}（さいごに遊んだ合戦）,
 *   wear{w, s, h, t}（いま身につけている武器・マフラー・かぶと飾り・尾の色）, got（開いた解放の数）, seen（きがえの画面で見た数）,
 *   slowMs{式: ms}（つまずいた式に まえに かかった時間。acts.js の compareMs）, saki（小5の先どりを さいごに出した日）
 * 古い形を読んで直す：
 *   v なし（核の試作）… 星の数え方がちがうので、自己ベストは bestStarsV1 / bestRushV1 に残して 0 から。
 *   v:2（地図の前）  … ステージは kusa1（短い合戦）と kusa2（5幕）の2つだった。kusa2 の記録は、いまの kusa3（草原の城＝5幕）へ移す。
 *                      短い合戦を2回していたら、二のとりで（いまの kusa2）も とったことにする。開いている解放は、開いたものとして数える。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var KG = window.KG;
  var Tune = ZB.Tune, Score = ZB.Score, Stages = ZB.Stages;
  var M = (ZB.Meta = {});
  var DAY = 86400000, DAY_SHIFT = 3 * 3600000;       // 日付の境目は午前3時（出題エンジンの「1日後」と同じ）
  var SAVE0 = { v: 3, battles: 0, bestStars: 0, bestRush: 0, maxIkioi: 0, totalStars: 0, fracOk: 0, best: {}, star3: {}, nakama: [], nigeWon: 0,
    bestForm: { short: 0, full: 0 }, bestQuick: 0, slowMs: {}, saki: '',
    took: {}, day: { k: '', n: 0 }, last: { t: 0, stage: '', k: '' }, wear: { w: 'fude', s: 'base', h: 'none', t: 'base' }, got: 0, seen: 0 };

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }

  // ------------------------------------------------------------ 日付
  M.dayKey = function (now) {
    var d = new Date((now == null ? Date.now() : now) - DAY_SHIFT);
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  };
  function dayNum(key) {                           // 日付の鍵 → 通しの日数（差を取るためだけに使う）
    var m = /^(\d+)-(\d+)-(\d+)$/.exec(String(key || ''));
    return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : NaN;
  }
  // 何日前か（きょう 0・きのう 1）。分からなければ −1
  M.daysAgo = function (key, now) { var a = dayNum(M.dayKey(now)), b = dayNum(key); return isNaN(a) || isNaN(b) ? -1 : Math.max(0, a - b); };

  // ------------------------------------------------------------ 保存を読む（古い形は直す）
  M.load = function (profile) {
    var raw = profile.games && profile.games.zuba, s;
    if (isObj(raw) && !(raw.v >= 2)) {             // 核の試作
      if (raw.bestStars > 0) raw.bestStarsV1 = raw.bestStars;
      if (raw.bestRush > 0) raw.bestRushV1 = raw.bestRush;
      raw.bestStars = 0; raw.bestRush = 0; raw.best = {}; raw.star3 = {};
      raw.v = 2;
    }
    if (isObj(raw)) {
      ['best', 'star3', 'took'].forEach(function (k) { if (!isObj(raw[k])) raw[k] = {}; });
      if (!Array.isArray(raw.nakama)) raw.nakama = [];
    }
    if (isObj(raw) && raw.v === 2) {               // 地図の前
      if (raw.best.kusa2 > 0) { raw.best.kusa3 = Math.max(raw.best.kusa3 || 0, raw.best.kusa2); }
      if (raw.star3.kusa2 > 0) { raw.star3.kusa3 = Math.max(raw.star3.kusa3 || 0, raw.star3.kusa2); }
      delete raw.best.kusa2; delete raw.star3.kusa2;
      if (raw.battles >= 2 && raw.star3.kusa1 > 0) raw.star3.kusa2 = raw.star3.kusa1;
      if (raw.star3.kusa3 > 0 && !(raw.star3.kusa2 > 0)) raw.star3.kusa2 = 1;
      if (raw.star3.kusa3 > 0) raw.took.kusa = raw.took.kusa || 1;
      raw.v = 3;
      raw.got = unlockedBy(raw);                   // もう開いている分は、新しく開いた知らせを出さない
    }
    if (isObj(raw) && raw.v >= 3 && !isObj(raw.bestForm)) {   // 形ごとの自己ベストが無かったころの保存：ステージごとの記録から作る
      raw.bestForm = { short: 0, full: 0 };
      Object.keys(raw.best).forEach(function (id) { var st = Stages.get(id), k; if (st) { k = M.form(st); raw.bestForm[k] = Math.max(raw.bestForm[k], num(raw.best[id])); } });
    }
    s = KG.Store.game(profile, 'zuba', JSON.parse(JSON.stringify(SAVE0)));
    if (!isObj(s.wear)) s.wear = JSON.parse(JSON.stringify(SAVE0.wear));
    if (!isObj(s.day)) s.day = { k: '', n: 0 };
    if (!isObj(s.last)) s.last = { t: 0, stage: '', k: '' };
    tidy(s);
    return s;
  };

  // こわれた値を直す（手で書きかえた控えを読みこんだ・途中で切れた保存）。数は 0 以上の整数に、入れものは正しい形に。
  // 正しい保存は何も変わらない。直さないと、文字の入った totalStars に星を「足して」文字列になる・pace が数でなくて前線が動かない、などが起きる
  function num(v, max) { v = Math.floor(+v); return isFinite(v) && v > 0 ? Math.min(v, max || 1e9) : 0; }
  function tidy(s) {
    ['battles', 'bestStars', 'bestRush', 'bestQuick', 'totalStars', 'fracOk', 'nigeWon'].forEach(function (k) { s[k] = num(s[k]); });
    s.maxIkioi = num(s.maxIkioi, 4); s.got = num(s.got, Tune.unlocks.length); s.seen = num(s.seen, Tune.unlocks.length);
    if (s.pace != null && !(typeof s.pace === 'number' && s.pace > 0 && isFinite(s.pace))) delete s.pace;
    ['best', 'star3', 'took'].forEach(function (k) {
      if (!isObj(s[k])) s[k] = {};
      Object.keys(s[k]).forEach(function (id) { s[k][id] = k === 'star3' ? num(s[k][id], 3) : k === 'took' ? num(s[k][id], 1e14) : num(s[k][id]); });
    });
    if (!isObj(s.bestForm)) s.bestForm = {};
    s.bestForm.short = num(s.bestForm.short); s.bestForm.full = num(s.bestForm.full);
    if (!isObj(s.slowMs)) s.slowMs = {};
    Object.keys(s.slowMs).forEach(function (k) { s.slowMs[k] = num(s.slowMs[k], 600000); if (!s.slowMs[k]) delete s.slowMs[k]; });
    if (typeof s.saki !== 'string') s.saki = '';
    s.nakama = (Array.isArray(s.nakama) ? s.nakama : []).filter(function (x) { return isObj(x) && typeof x.k === 'string' && typeof x.n === 'string'; });
    if (typeof s.day.k !== 'string') s.day.k = '';
    s.day.n = num(s.day.n);
    if (typeof s.last.k !== 'string') s.last.k = '';
    if (typeof s.last.stage !== 'string') s.last.stage = '';
    s.last.t = num(s.last.t, 1e14);
  }

  // ------------------------------------------------------------ 自己ベスト
  // くらべる相手は「合戦の形」ごと：④のない短い合戦どうし・5幕の合戦どうし。ステージごとにすると、次のステージへ進む子には
  // くらべる相手がいつまでも現れない（8つの国を取り終わるまで、1度も自己ベストが出なかった）。同じ形なら、同じ速さの子の星はほぼ横ばい
  M.form = function (st) { return st && st.melee ? 'full' : 'short'; };
  M.bestOf = function (save, st) { return (save.bestForm && save.bestForm[M.form(st)]) | 0; };

  // ------------------------------------------------------------ 地図
  M.cleared = function (save, id) { return (save.star3 && save.star3[id]) > 0; };
  // そのステージに行けるか：1つ前を とっていれば開く（とった所は、いつでも やり直せる）
  M.open = function (save, id) {
    var st = Stages.get(id);
    if (!st) return false;
    return st.i === 0 || M.cleared(save, id) || M.cleared(save, Stages.list[st.i - 1].id);
  };
  // つぎに行く所：道順で最初の「まだ とっていない」合戦。ぜんぶ とったあとは、★の少ない所（いくつもあれば、合戦ごとに順番に回る。同じ所ばかり すすめない）
  M.next = function (save) {
    var list = Stages.list, i, low = [], bs = 9, s;
    for (i = 0; i < list.length; i++) if (!M.cleared(save, list[i].id)) return list[i];
    for (i = 0; i < list.length; i++) { s = save.star3[list[i].id] | 0; if (s < bs) { bs = s; low = [list[i]]; } else if (s === bs) low.push(list[i]); }
    return low[(save.battles | 0) % low.length] || list[0];
  };
  M.allCleared = function (save) { return Stages.list.every(function (s) { return M.cleared(save, s.id); }); };
  // 国の様子：{ id, state: 'done'（取った）|'open'（合戦中）|'lock'（まだ行けない）, stars: [★, ★, ★], sum, cur: つぎに行く合戦の番号（0〜2。無ければ −1）}
  M.kuni = function (save, kuniId) {
    var k = Stages.kuni(kuniId), next = M.next(save), stars = k.stages.map(function (s) { return save.star3[s.id] | 0; });
    return { id: k.id, i: k.i, state: stars[2] > 0 ? 'done' : M.open(save, k.stages[0].id) ? 'open' : 'lock', stars: stars, sum: stars[0] + stars[1] + stars[2],
      cur: next.kuni === k.id && !M.cleared(save, next.id) ? next.n - 1 : -1 };
  };
  M.kuniCount = function (save) { return Stages.KUNI.filter(function (k) { return (save.star3[k.id + '3'] | 0) > 0; }).length; };
  M.starCount = function (save) { var n = 0; Stages.list.forEach(function (s) { n += save.star3[s.id] | 0; }); return n; };

  // ------------------------------------------------------------ レベルと解放
  M.level = function (save) { return Score.level(save.totalStars | 0); };
  // レベルで開いている数。最初の1つだけは、合戦の数でも開く（初日の2合戦目までに必ず1つ）
  function unlockedBy(save) {
    var lv = Score.level(save.totalStars | 0).lv, n = 0, list = Tune.unlocks;
    while (n < list.length && list[n].lv <= lv) n++;
    if (n < 1 && (save.battles | 0) >= Tune.unlockByBattle) n = 1;
    return n;
  }
  M.unlocked = function (save) { return Math.max(save.got | 0, unlockedBy(save)); };
  M.has = function (save, k, id) {
    if (ZB.Wear.first[k] === id) return true;
    var list = Tune.unlocks, n = M.unlocked(save), i;
    for (i = 0; i < n && i < list.length; i++) if (list[i].k === k && list[i].id === id) return true;
    return false;
  };
  // つぎに開くもの：{ item: { lv, k, id }, left: あと何この星か（1 以上）}。ぜんぶ開いていれば null
  M.nextUnlock = function (save) {
    var n = M.unlocked(save), it = Tune.unlocks[n];
    if (!it) return null;
    return { item: it, left: Math.max(1, Score.levelAt(it.lv) - (save.totalStars | 0)), i: n };
  };
  // いま身につけているもの（持っていないものが入っていたら、最初の形にもどす）
  M.wear = function (save) {
    var w = save.wear || {}, out = {}, k;
    for (k in ZB.Wear.first) out[k] = M.has(save, k, w[k]) ? w[k] : ZB.Wear.first[k];
    return out;
  };
  M.setWear = function (save, k, id) { if (!M.has(save, k, id)) return false; save.wear[k] = id; return true; };

  // ------------------------------------------------------------ きょうのぶん・きのうの続き
  M.today = function (save, now) { return save.day && save.day.k === M.dayKey(now) ? save.day.n | 0 : 0; };
  // 開いたときの「つづき」：{ has: 遊んだことがあるか, ago: さいごに遊んだのは何日前か, next: つぎの合戦, today: きょうの合戦の数, left: きょうのぶんまで あと,
  //                          due: きょう もどってくる にげ武将の数 }
  M.cont = function (save, learn, now) {
    var t = now == null ? Date.now() : now, n = M.today(save, t), due = 0;
    try { due = KG.Learn.peekDue(learn, t) | 0; } catch (e) { due = 0; }
    return { has: (save.battles | 0) > 0, ago: save.last && save.last.k ? M.daysAgo(save.last.k, t) : -1, next: M.next(save), today: n,
      left: Math.max(0, Tune.dailyGoal - n), due: due };
  };

  // ------------------------------------------------------------ 合戦の結果を保存に足す
  // r = { stage, stars, star3（★の数）, rush, quick（即答型1問の ms。無ければ 0）, maxIkioi, pace, nigeWon, nakama[] }。戻り値＝知らせ：
  //   { first: このステージを初めて とったか, took: 取った国の id（無ければ ''）, all: 8つの国を ぜんぶ取ったか, lvFrom, lvTo,
  //     unlocks: [新しく開いたもの { lv, k, id }], daily: きょうの合戦の数, dailyDone: ちょうど きょうのぶんに届いたか, next: つぎに行くステージ }
  M.apply = function (save, r, now) {
    var t = now == null ? Date.now() : now, s = save, st = Stages.get(r.stage) || Stages.list[0], key = M.dayKey(t), i, k, has = {};
    var lv0 = Score.level(s.totalStars | 0).lv, got0 = M.unlocked(s), first = !M.cleared(s, st.id), tookBefore = (s.star3[st.kuni + '3'] | 0) > 0;
    s.battles = (s.battles | 0) + 1;
    s.bestStars = Math.max(s.bestStars || 0, r.stars);
    s.best[st.id] = Math.max(s.best[st.id] || 0, r.stars);
    s.bestForm[M.form(st)] = Math.max(M.bestOf(s, st), r.stars);
    if (r.quick > 0) s.bestQuick = s.bestQuick > 0 ? Math.min(s.bestQuick, Math.round(r.quick)) : Math.round(r.quick);
    s.star3[st.id] = Math.max(s.star3[st.id] || 0, r.star3 | 0, 1);
    s.bestRush = Math.max(s.bestRush || 0, r.rush | 0);
    s.maxIkioi = Math.max(s.maxIkioi || 0, r.maxIkioi | 0);
    if (r.pace) s.pace = Math.round(r.pace * 100) / 100;       // 次の合戦の群れの速さを、この子のペースから始める
    s.totalStars = (s.totalStars || 0) + r.stars;
    s.nigeWon = (s.nigeWon || 0) + (r.nigeWon | 0);
    for (i = 0; i < s.nakama.length; i++) has[s.nakama[i].k] = 1;
    for (i = 0; i < (r.nakama || []).length; i++) { k = r.nakama[i]; if (!has[k.k]) { has[k.k] = 1; s.nakama.push(k); } }
    if (s.nakama.length > Tune.nakamaMax) s.nakama.splice(0, s.nakama.length - Tune.nakamaMax);
    // きょうのぶん
    if (s.day.k !== key) s.day = { k: key, n: 0 };
    s.day.n++;
    s.last = { t: t, stage: st.id, k: key };
    // 国とり
    var took = '';
    if (st.n === 3 && !tookBefore) { took = st.kuni; s.took[st.kuni] = t; }
    var news = unlockNew(s, got0);
    return { first: first, took: took, all: !!took && M.kuniCount(s) === Stages.KUNI.length, lvFrom: lv0, lvTo: Score.level(s.totalStars).lv,
      unlocks: news, daily: s.day.n, dailyDone: s.day.n === Tune.dailyGoal, next: M.next(s) };
  };

  // 解放：新しく開いたものは、すぐ身につける（次の合戦で手ざわりが変わる。きがえの画面で もどせる）。戻り値＝新しく開いたもの
  function unlockNew(s, got0) {
    var got1 = unlockedBy(s), news = [], i;
    for (i = got0; i < got1; i++) { news.push(Tune.unlocks[i]); s.wear[Tune.unlocks[i].k] = Tune.unlocks[i].id; }
    s.got = Math.max(s.got | 0, got1);
    return news;
  }
  // 合戦を途中でやめた：かえした星だけ持って帰る（計算したぶんは むだにしない）。合戦の数・自己ベスト・★・国とりには入れない。
  // 戻り値 { stars, unlocks: [新しく開いたもの] }
  M.bring = function (save, stars) {
    var got0 = M.unlocked(save);
    save.totalStars = (save.totalStars || 0) + Math.max(0, stars | 0);
    return { stars: Math.max(0, stars | 0), unlocks: unlockNew(save, got0) };
  };

  // ------------------------------------------------------------ 本陣・旗ちょう（出題エンジンの集計から）
  // 本陣にならぶ顔ぶれ：なかま（卒業した相手）→ にげ武将のうち旗の高い順（もうすぐ なかま）。
  // 戻り値 { nakama: 数, seats: [{ kind: 'nakama'|'nige', name, flag: 0〜3 }]（席の数まで）, nige: にげ武将の数, flags: [無, 銅, 銀, 金 の わざの旗の数] }
  M.camp = function (save, sum) {
    var seats = [], i, w, weak = (sum && sum.weakAll) || [], flags = [0, 0, 0, 0], nk = save.nakama || [];
    for (i = nk.length - 1; i >= 0 && seats.length < Tune.campSlots; i--) seats.push({ kind: 'nakama', name: nk[i].n, flag: 3 });
    weak = weak.slice().sort(function (a, b) { return (a.left - b.left) || (b.box - a.box); });     // もうすぐ なかまになる順
    for (i = 0; i < weak.length && seats.length < Tune.campSlots; i++) {
      w = weak[i];
      if (Score.flag(w.box, w.left) > 0) seats.push({ kind: 'nige', name: M.nigeName(w), flag: Score.flag(w.box, w.left) });
    }
    ((sum && sum.skills) || []).forEach(function (s) { flags[Math.max(0, Math.min(3, s.stars | 0))]++; });
    return { nakama: nk.length, seats: seats, nige: weak.length, flags: flags };
  };
  // にげ武将の名前（復習待ちの項目から）
  M.nigeName = function (w) {
    var sk = KG.Learn.skill ? KG.Learn.skill(w.skill) : null;
    return ZB.Text.nigeName({ recall: !!(sk && sk.recall), text: w.text, key: w.key }, sk);
  };
})();
