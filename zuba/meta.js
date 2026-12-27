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
 *   slowMs{式: ms}（つまずいた式に まえに かかった時間。acts.js の compareMs）, slowMiss{式: 1}（そのとき まちがえていた）, slowDay{式: 通しの日数}（それは いつか）, saki（小5の先どりを さいごに出した日）,
 *   recent[{f: 合戦の形, s: 星, r: 流星の問数, q: 九九1もんの ms, m: まちがえた問題の数, c: いちばん長い れんぞく正解, k: しんそくの れんぞく, z: 総くずれ}]（さいきんの合戦。新しいものが後ろ）,
 *   crown{ステージ: おうかんを取った回数}, odai{ステージ: 1}（おだいを たっせいした）, lap（いま何しゅうめ か。1〜）, lapSeen（はじまりの場面を見た しゅう）,
 *   gotAt（さいごに何かが開いた合戦の番号）, openAt（つぎの解放を「あと◯かっせん」と言った、その合戦の番号。ここまでに必ず開く）, noCrown（おうかんを続けて取れなかった合戦の数）,
 *   flagTop{計算: これまでに取った いちばん高い旗 1〜3}（旗ちょうに出すのは こちら。いまの星が下がっても、取った旗は消さない）, nigeMet（にげ武将に会った数。帯の知らせは はじめの数回だけ）, quick0[ms]（はじめの3合戦の 九九1もん）, rushV（流星の数え方の版）
 *   2しゅうめ からの ステージは id が 'kusa1_2' の形（stages.js）。star3・best・crown・odai は この id で持つので、前の しゅう の記録も のこる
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
    bestForm: { short: 0, full: 0 }, bestQuick: 0, slowMs: {}, slowMiss: {}, slowDay: {}, saki: '',
    recent: [], crown: {}, odai: {}, lap: 1, lapSeen: 1, gotAt: 0, openAt: 0, noCrown: 0, flagTop: {}, nigeMet: 0, quick0: [], rushV: 2,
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
  M.dayN = function (now) { return dayNum(M.dayKey(now)); };        // きょうの 通しの日数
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
    if (isObj(raw)) {
      // 流星タイムの数え方が変わった（時間になったとき画面に出ていた1問も「ラスト1発」として数える）：前の記録には1問足して、同じ物差しにする
      if (!raw.rushV) { if (raw.bestRush > 0) raw.bestRush++; raw.rushV = 2; }
      // 「九九・わり算 1もん」に入れる計算を名前どおりのものだけにした：前の「さいこう」は中身がちがうので、はじめから
      if (!Array.isArray(raw.quick0)) { raw.quick0 = []; raw.bestQuick = 0; }
      if (raw.gotAt == null) raw.gotAt = raw.battles | 0;
      if (raw.nigeMet == null) raw.nigeMet = raw.battles > 2 ? Tune.nigeTeach : 0;
      if (!raw.lap) raw.lap = raw.lapSeen = 1;
    }
    s = KG.Store.game(profile, 'zuba', JSON.parse(JSON.stringify(SAVE0)));
    if (!isObj(s.wear)) s.wear = JSON.parse(JSON.stringify(SAVE0.wear));
    if (!isObj(s.day)) s.day = { k: '', n: 0 };
    if (!isObj(s.last)) s.last = { t: 0, stage: '', k: '' };
    tidy(s);
    // その しゅう の 24 こを取り終えているのに、つぎの しゅう が始まっていない保存（2しゅうめ が無かったころ・途中で切れた保存）：つぎに地図を開いたとき始まる
    while (s.lap < 9999 && allOf(s, s.lap)) s.lap++;
    return s;
  };
  function allOf(s, lap) { for (var i = 0; i < Stages.N; i++) if (!(s.star3[Stages.at(i, lap).id] > 0)) return false; return true; }

  // こわれた値を直す（手で書きかえた控えを読みこんだ・途中で切れた保存）。数は 0 以上の整数に、入れものは正しい形に。
  // 正しい保存は何も変わらない。直さないと、文字の入った totalStars に星を「足して」文字列になる・pace が数でなくて前線が動かない、などが起きる
  function num(v, max) { v = Math.floor(+v); return isFinite(v) && v > 0 ? Math.min(v, max || 1e9) : 0; }
  function tidy(s) {
    ['battles', 'bestStars', 'bestRush', 'bestQuick', 'totalStars', 'fracOk', 'nigeWon', 'gotAt', 'openAt', 'noCrown', 'nigeMet'].forEach(function (k) { s[k] = num(s[k]); });
    s.maxIkioi = num(s.maxIkioi, 4); s.got = num(s.got, Tune.unlocks.length); s.seen = num(s.seen, Tune.unlocks.length);
    if (s.pace != null && !(typeof s.pace === 'number' && s.pace > 0 && isFinite(s.pace))) delete s.pace;
    s.lap = Math.max(1, num(s.lap, 9999)); s.lapSeen = Math.min(s.lap, Math.max(1, num(s.lapSeen, 9999)));
    s.recent = (Array.isArray(s.recent) ? s.recent : []).filter(isObj).slice(-Tune.recentKeep).map(function (x) {
      return { f: x.f === 'short' ? 'short' : 'full', s: num(x.s), r: num(x.r), q: num(x.q, 600000), m: num(x.m), c: num(x.c), k: num(x.k), z: num(x.z) };
    });
    s.quick0 = (Array.isArray(s.quick0) ? s.quick0 : []).map(function (v) { return num(v, 600000); }).filter(function (v) { return v > 0; }).slice(0, Tune.quickBase);
    if (!isObj(s.slowMiss)) s.slowMiss = {};
    if (!isObj(s.slowDay)) s.slowDay = {};
    ['best', 'star3', 'took', 'crown', 'odai', 'flagTop'].forEach(function (k) {
      if (!isObj(s[k])) s[k] = {};
      Object.keys(s[k]).forEach(function (id) { s[k][id] = k === 'star3' || k === 'flagTop' ? num(s[k][id], 3) : k === 'took' ? num(s[k][id], 1e14) : num(s[k][id]); });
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

  // ------------------------------------------------------------ おうかん・おだい（どちらも「さいきんの自分」とくらべる）
  function lastOf(save, n, form) { return (save.recent || []).filter(function (x) { return !form || x.f === form; }).slice(-n); }
  function pickMax(list, k) { return list.reduce(function (a, x) { return Math.max(a, x[k]); }, 0); }
  function vals(list, k) { return list.map(function (x) { return x[k]; }).filter(function (v) { return v > 0; }); }
  // おうかんの線：同じ形の合戦の さいきん3回で いちばん多い星。これを こえたら おうかん（まだ2回たまっていなければ 0）。
  // 同じ力なら、4回のうち いちばん良い回になる見込みは だれでも 1/4：速い子にも ゆっくりな子にも、日によって ゆれの大きい子にも、同じくらいの割合で取れる。
  // 運が悪くて crownDry 回続けて取れなかったら、線を「2番目に良い回」に下げる（下げたことは言わない。地図・合戦中・結果の数は、どれも この線からの本当の数）
  M.crownLine = function (save, st) {
    var a = lastOf(save, Tune.crownOf, M.form(st)), v;
    if (a.length < Tune.crownMin) return 0;
    if ((save.noCrown | 0) < Tune.crownDry) return pickMax(a, 's');
    v = a.map(function (x) { return x.s; }).sort(function (x, y) { return y - x; });
    return v[1];
  };
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  // この合戦の おだい（2しゅうめ から）：{ k: 種類, n: 線 }。無ければ null。
  // 線は さいきん3回の自分の「まん中」（いつもの自分なら半分は届く。おうかんが「自分をこえる」ほうの物差しなので、おだいまで最高にすると、取れない日は両方だめになる）。
  // 流星の問数と総くずれは、数が小さく ゆれも小さいので「いちばん良い回」のまま
  M.odaiLine = function (save, st) {
    var k = st && st.odai, a = lastOf(save, Tune.odaiOf, 'full'), q;
    function mid(key) { return Math.round(Score.median(vals(a, key)) || 0); }
    if (!k) return null;
    if (k === 'rush') return { k: k, n: clamp(pickMax(a, 'r'), 3, 25) };                       // 流星タイムで ◯もん いじょう
    if (k === 'combo') return { k: k, n: clamp(mid('c'), 6, 20) };                      // ◯れんぞく せいかい
    if (k === 'kami') return { k: k, n: clamp(mid('k'), 3, 10) };                       // しんそく ◯れんぞく
    if (k === 'kuzure') return { k: k, n: clamp(pickMax(a, 'z'), 1, 3) };                      // そうくずれ ◯回
    if (k === 'miss') return { k: k, n: clamp(a.length ? Math.round(Score.median(a.map(function (x) { return x.m; }))) : 2, 1, 4) };      // まちがい ◯つ まで
    if (k === 'quick') { q = mid('q'); if (q) return { k: k, n: q }; }                          // 九九を 1もん ◯びょう いない
    return { k: 'duel', n: 0 };                                                                // 一騎打ちを まちがえずに
  };

  // ------------------------------------------------------------ 地図（lap を省くと、いまの しゅう）
  M.cleared = function (save, id) { return (save.star3 && save.star3[id]) > 0; };
  // そのステージに行けるか：1つ前を とっていれば開く（とった所・前の しゅう は、いつでも やり直せる）
  M.open = function (save, id) {
    var st = Stages.get(id);
    if (!st || st.lap > save.lap) return false;
    return st.i === 0 || M.cleared(save, id) || M.cleared(save, Stages.at(st.i - 1, st.lap).id);
  };
  // つぎに行く所：いまの しゅう の道順で、最初の「まだ とっていない」合戦（24 こ取ると、apply が つぎの しゅう を始める）
  M.next = function (save) {
    var lap = save.lap || 1, i, st;
    for (i = 0; i < Stages.N; i++) { st = Stages.at(i, lap); if (!M.cleared(save, st.id)) return st; }
    return Stages.at(0, lap + 1);
  };
  // 国の様子：{ id, state: 'done'（取った）|'open'（合戦中）|'lock'（まだ行けない）, stars: [★, ★, ★], crowns: [おうかんの回数×3], odai: [0|1 ×3], gold: 3つとも おうかん, sum, cur: つぎに行く合戦の番号（0〜2。無ければ −1）}
  M.kuni = function (save, kuniId, lap) {
    var k = Stages.kuni(kuniId), next = M.next(save), L = lap || save.lap || 1, sts = [1, 2, 3].map(function (n) { return Stages.of(kuniId, n, L); });
    var stars = sts.map(function (s) { return save.star3[s.id] | 0; }), crowns = sts.map(function (s) { return save.crown[s.id] | 0; });
    return { id: k.id, i: k.i, state: stars[2] > 0 ? 'done' : M.open(save, sts[0].id) ? 'open' : 'lock', stars: stars, sum: stars[0] + stars[1] + stars[2],
      crowns: crowns, gold: crowns.every(function (n) { return n > 0; }), odai: sts.map(function (s) { return save.odai[s.id] ? 1 : 0; }),
      cur: next.lap === L && next.kuni === k.id && !M.cleared(save, next.id) ? next.n - 1 : -1 };
  };
  // とった国の数。lap を省くと「これまでに取ったことのある国」（2しゅうめ に入っても 8 のまま。ランチャーの旗の数）
  M.kuniCount = function (save, lap) {
    if (!lap && save.lap >= 2) return Stages.KUNI.length;
    return Stages.KUNI.filter(function (k) { return (save.star3[Stages.of(k.id, 3, lap || 1).id] | 0) > 0; }).length;
  };
  function countOf(map) { var n = 0, id; for (id in map) if (map[id] > 0) n++; return n; }
  function sumOf(map) { var n = 0, id; for (id in map) n += map[id] | 0; return n; }
  M.starCount = function (save) { return sumOf(save.star3); };             // あつめた★（ぜんぶの しゅう）
  M.crownCount = function (save, lap) {                                    // おうかんのある合戦の数（lap を省くと ぜんぶの しゅう）
    var n = 0, i;
    if (!lap) return countOf(save.crown);
    for (i = 0; i < Stages.N; i++) if (save.crown[Stages.at(i, lap).id] > 0) n++;
    return n;
  };
  M.odaiCount = function (save) { return countOf(save.odai); };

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
  // つぎに開くもの：{ item: { lv, k, id }, n: あと何合戦で開くか（1〜）, done: 前に開いてから何合戦たったか, of: 丸ポチの数（done + n）}。ぜんぶ開いていれば null。
  // 星の数（あと 25172こ）では言わない：2週目からは星だけだと 10〜70 合戦ぶんの遠い数になるのに、本当は unlockEvery までに必ず開く。
  // n ＝「さいきんの星のたまり方で届くまで」と「おそくとも開く合戦」の近いほう。一度言った数は openAt におぼえて、必ず守る（言った日までに開く・のびない）
  M.nextUnlock = function (save) {
    var i = M.unlocked(save), it = Tune.unlocks[i], b = save.battles | 0, a = lastOf(save, 3), left, n, done;
    if (!it) return null;
    left = Score.levelAt(it.lv) - (save.totalStars | 0);
    n = waitOf(save);
    if (a.length) n = Math.min(n, Math.max(1, Math.ceil(left / Math.max(1, Tune.unlockEst * a.reduce(function (t, x) { return t + x.s; }, 0) / a.length))));
    if (save.openAt > b) n = Math.min(n, save.openAt - b);
    done = Math.max(0, Math.min(Tune.unlockEvery - n, b - (save.gotAt | 0)));
    return { item: it, i: i, n: n, done: done, of: done + n };
  };
  // ぜんぶ開いたあとの めあて：いまの しゅう で、あと少しで「金の国」（3つとも おうかん）になる国。{ kuni, got: おうかんの数, left: あといくつ, gold: 金の国の数 }。ぜんぶ金なら kuni は ''
  M.goldNext = function (save, lap) {
    var L = lap || save.lap || 1, best = null, gold = 0;
    Stages.KUNI.forEach(function (k) {
      var v = M.kuni(save, k.id, L), got = v.crowns.filter(function (n) { return n > 0; }).length;
      if (v.gold) gold++;
      else if (v.state !== 'lock' && (!best || got > best.got)) best = { kuni: k.id, got: got, left: 3 - got };
    });
    return { kuni: best ? best.kuni : '', got: best ? best.got : 3, left: best ? best.left : 0, gold: gold };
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
    try { due = (KG.Learn.peekBack || KG.Learn.peekDue)(learn, t) | 0; } catch (e) { due = 0; }     // 「つぎに遊んだら もどってくる数」（同じ回のうちに戻る相手も数える）
    return { has: (save.battles | 0) > 0, ago: save.last && save.last.k ? M.daysAgo(save.last.k, t) : -1, next: M.next(save), today: n,
      left: Math.max(0, Tune.dailyGoal - n), due: due };
  };

  // ------------------------------------------------------------ 合戦の結果を保存に足す
  // r = { stage, stars, star3（★の数）, rush, quick（即答型1問の ms。無ければ 0）, maxIkioi, pace, nigeWon, nakama[],
  //       miss（まちがえた問題の数）, streak（いちばん長い れんぞく正解）, kami（しんそくの れんぞく）, kuzure（総くずれの回数）, odai（おだいを たっせいしたか）,
  //       flags{計算: いまの旗 0〜3}（省ける）}。戻り値＝知らせ：
  //   { first: このステージを初めて とったか, took: 取った国の id（無ければ ''）, all: 8つの国を ぜんぶ取ったか, lap: 始まった しゅう（ふだんは 0）, lvFrom, lvTo,
  //     crown: おうかんを もらったか, crownLine: その線, crownNew: この合戦では はじめてか, gold: これで その国の3つが ぜんぶ おうかんに なったか,
  //     odai: 'done'（はじめて たっせい）|'again'|'miss'|''（おだいの無い合戦）,
  //     unlocks: [新しく開いたもの { lv, k, id }], daily: きょうの合戦の数, dailyDone: ちょうど きょうのぶんに届いたか, next: つぎに行くステージ }
  M.apply = function (save, r, now) {
    var t = now == null ? Date.now() : now, s = save, st = Stages.get(r.stage) || Stages.list[0], key = M.dayKey(t), i, k, has = {}, form = M.form(st);
    var lv0 = Score.level(s.totalStars | 0).lv, got0 = M.unlocked(s), first = !M.cleared(s, st.id);
    var line = M.crownLine(s, st), crown = line > 0 && r.stars > line, crownNew = crown && !(s.crown[st.id] > 0), odai = st.odai ? (r.odai ? (s.odai[st.id] ? 'again' : 'done') : 'miss') : '';
    var quiet = waitOf(s) <= 1 || (s.openAt > 0 && (s.battles | 0) + 1 >= s.openAt);      // この合戦で、レベルに届いていなくても1つ開けるか（合戦の前の地図で決める＝地図の「つぎの かっせんで ひらく！」と同じ）
    s.battles = (s.battles | 0) + 1;
    s.bestStars = Math.max(s.bestStars || 0, r.stars);
    s.best[st.id] = Math.max(s.best[st.id] || 0, r.stars);
    s.bestForm[form] = Math.max(M.bestOf(s, st), r.stars);
    s.recent.push({ f: form, s: r.stars | 0, r: r.rush | 0, q: Math.round(r.quick) || 0, m: r.miss | 0, c: r.streak | 0, k: r.kami | 0, z: r.kuzure | 0 });
    trimRecent(s.recent);
    if (crown) s.crown[st.id] = (s.crown[st.id] | 0) + 1;
    if (line > 0) s.noCrown = crown ? 0 : (s.noCrown | 0) + 1;
    for (k in r.flags || {}) if (r.flags[k] > (s.flagTop[k] | 0)) s.flagTop[k] = r.flags[k];
    if (r.odai && st.odai) s.odai[st.id] = 1;
    if (r.quick > 0) {
      s.bestQuick = s.bestQuick > 0 ? Math.min(s.bestQuick, Math.round(r.quick)) : Math.round(r.quick);
      if (s.quick0.length < Tune.quickBase) s.quick0.push(Math.round(r.quick));
    }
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
    // 国とり。24 こ ぜんぶ取ったら、つぎの しゅう が始まる
    var took = '', all = false, lap = 0;
    if (st.n === 3 && first) { took = st.kuni; s.took[st.kuni] = t; }
    if (took && st.lap === s.lap && allOf(s, s.lap)) { all = true; lap = s.lap = st.lap + 1; prune(s); }
    var news = unlockNew(s, got0, quiet);
    return { first: first, took: took, all: all, lap: lap, lvFrom: lv0, lvTo: Score.level(s.totalStars).lv,
      crown: crown, crownLine: line, crownNew: crownNew, gold: crownNew && M.kuni(s, st.kuni, st.lap).gold, odai: odai,
      unlocks: news, daily: s.day.n, dailyDone: s.day.n === Tune.dailyGoal, next: M.next(s) };
  };
  // さいきんの合戦：recentKeep 回ぶん。ただし短い合戦（草原の とりで2つ）の記録も crownOf 回ぶんは残す（あとから おうかんを取りに もどれるように）
  function trimRecent(a) {
    var i, n;
    function same(x) { return x.f === a[i].f; }
    while (a.length > Tune.recentKeep) {
      for (i = 0, n = -1; i < a.length && n < 0; i++) if (a.filter(same).length > Tune.crownOf) n = i;
      a.splice(Math.max(0, n), 1);
    }
  }
  // 古い しゅう の、合戦ごとの自己ベスト（どこにも出していない）は消す：保存が ふえつづけない
  function prune(s) { Object.keys(s.best).forEach(function (id) { var st = Stages.get(id); if (!st || (st.lap > 1 && st.lap < s.lap - 1)) delete s.best[id]; }); }

  // しずかな合戦が続いたとき、おそくとも あと何合戦で次が開くか：前に開いてから unlockEvery 合戦。二のとりで なら unlockMid 合戦でよい（つぎの城＝国とりまで、1日あくことがある）
  function waitOf(s) {
    var j, g = (s.battles | 0) - (s.gotAt | 0), at = M.next(s).n;
    for (j = 1; j < Tune.unlockEvery; j++) if (g + j >= Tune.unlockEvery || (g + j >= Tune.unlockMid && (at + j - 2) % 3 === 1)) return j;
    return Tune.unlockEvery;
  }
  // 解放：新しく開いたものは、すぐ身につける（次の合戦で手ざわりが変わる。きがえの画面で もどせる）。戻り値＝新しく開いたもの
  // quiet = しずかな合戦が続いたので、レベルに届いていなくても次を1つ開ける（waitOf と、前に言った約束 openAt）
  function unlockNew(s, got0, quiet) {
    var got1 = unlockedBy(s), news = [], i;
    if (quiet && got1 <= got0 && got0 < Tune.unlocks.length) got1 = got0 + 1;
    if (got1 > got0) s.gotAt = s.battles | 0;
    for (i = got0; i < got1; i++) { news.push(Tune.unlocks[i]); s.wear[Tune.unlocks[i].k] = Tune.unlocks[i].id; }
    s.got = Math.max(s.got | 0, got1);
    // つぎの約束を言い直す（開いたら新しい数から。開いていなければ、前に言った数より のびない）
    if (got1 > got0) s.openAt = 0;
    var nu = M.nextUnlock(s); s.openAt = nu ? (s.battles | 0) + nu.n : 0;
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
  // なかまに いる式が また復習に戻っているとき（卒業のあとの見守りで まちがえた）は、なかまの側だけに出す（同じ相手が両方に ならばない）
  M.camp = function (save, sum) {
    var seats = [], i, w, weak = M.weakOf(save, sum), flags = [0, 0, 0, 0], nk = save.nakama || [];
    for (i = nk.length - 1; i >= 0 && seats.length < Tune.campSlots; i--) seats.push({ kind: 'nakama', name: nk[i].n, flag: 3 });
    weak = weak.slice().sort(function (a, b) { return (a.left - b.left) || (b.box - a.box); });     // もうすぐ なかまになる順
    for (i = 0; i < weak.length && seats.length < Tune.campSlots; i++) {
      w = weak[i];
      if (Score.flag(w.box, w.left) > 0) seats.push({ kind: 'nige', name: M.nigeName(w), flag: Score.flag(w.box, w.left) });
    }
    ((sum && sum.skills) || []).forEach(function (s) { flags[M.flagOf(save, s)]++; });
    return { nakama: nk.length, seats: seats, nige: weak.length, flags: flags };
  };
  // にげ武将（復習待ち）のうち、まだ なかまに いない相手
  M.weakOf = function (save, sum) {
    var has = {};
    (save.nakama || []).forEach(function (x) { has[x.k] = 1; });
    return ((sum && sum.weakAll) || []).filter(function (w) { return !has[w.key]; });
  };
  // 計算の旗（0〜3）：これまでに取った いちばん高い旗。s = summary().skills の1つ
  M.flagOf = function (save, s) { return Math.max(0, Math.min(3, Math.max(s.stars | 0, (save.flagTop && save.flagTop[s.id]) | 0))); };
  // もうすぐ なかまになる相手（あと1回 勝てば なかま）を1人だけ：名前。いなければ ''
  M.nearFriend = function (save, sum) {
    var a = M.weakOf(save, sum).filter(function (w) { return w.left === 1; }).sort(function (p, q) { return (q.misses | 0) - (p.misses | 0) || (q.box - p.box); });
    return a.length ? M.nigeName(a[0]) : '';
  };
  // にげ武将の名前（復習待ちの項目から）
  M.nigeName = function (w) {
    var sk = KG.Learn.skill ? KG.Learn.skill(w.skill) : null;
    return ZB.Text.nigeName({ recall: !!(sk && sk.recall), text: w.text, key: w.key }, sk);
  };
})();
