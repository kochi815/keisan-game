/*
 * ズバッと！ほしがえし — 続ける理由のしくみ（国とり地図の進み・レベルと解放・きょうのぶん・保存の形）。docs/spec-zuba.md §8・§10
 * 純粋な計算だけ（DOM・絵・音に触らない。tools/sim-zuba.js が Node でそのまま回す）。画面は home.js、絵は art-map.js。
 * 決まり：ここで増えるのは「見た目と行き先」だけ。合戦の威力・かえした星の数には、レベルも解放も地図も影響しない。
 *
 * 保存（profile.games.zuba。v:3）：
 *   battles, bestStars（全ステージの最高）, best{ステージ: 星}, bestForm{short, full}（合戦の形ごとの自己ベスト。下の M.bestOf）,
 *   star3{ステージ: ★ 1〜3。★が1つでもあれば「とった」}, bestRush（流星タイムの最高。bestRushK ＝ 手ごたえを上げた小5の、答えが5打までの流星タイム：べつの記録）, bestQuick（「九九・たし算 1もん」のいちばん速い合戦の ms）, maxIkioi, pace,
 *   totalStars（経験値＝かえした星の合計）, fracOk, nakama[{k: 式, n: 名前, t, c: にげモクの id}], nigeWon,
 *   took{国: 取った時刻 ms}, day{k: 日付の鍵, n: その日の合戦の数}, last{t, stage, k}（さいごに遊んだ合戦）,
 *   hero（主人公 'girl'|'boy'|'fox'|'kage'。まだ えらんでいなければ null）, wear{w, s, h, t, c, p, o, k, r}（身につけている武器・マフラー・かぶりもの・尾の色・はおり・相棒・おび・くつ・髪の色）,
 *   own{'h:ribbon': 1}（もらったもの）, fresh['h:ribbon']（もらって、まだ きがえの画面で見ていないもの）, giftN（もらった回数）, openAt（つぎに もらえる合戦の番号）, got（もらったものの数。前の版の名前）,
 *   foe{にげモクの id: { m: 会った数, w: たおした数 }}（図鑑）, helpAt（なかまが さいごに助けに来た合戦）,
 *   slowMs{式: ms}（つまずいた式に まえに かかった時間。acts.js の compareMs）, slowMiss{式: 1}（そのとき まちがえていた）, slowDay{式: 通しの日数}（それは いつか）, 
 *   ringN（赤い輪が来た数。0 なら 次が見本）・wazaN（必殺技を撃った数）・heatSeen（「本気を 出した」と言った本気度）・rival{相手の id: 会った数}・strongOn・strong・strongLog（強敵。strong.js）,
 *   recent[{f: 合戦の形, s: 星, r: 流星の問数, q: 九九1もんの ms, m: まちがえた問題の数, c: いちばん長い れんぞく正解, k: 速さS の れんぞく, z: 総くずれ, p: はねかえした数}]（さいきんの合戦。新しいものが後ろ）,
 *   crown{ステージ: おうかんを取った回数}, lines{ステージ: その とりでの おうかんの線（1度見せた数。上げない）}, hold（写した問題が半分をこえた回のあと：あと何問 なおすと ごほうびの数え方が進むか。0＝ふつう）, odai{ステージ: 1}（おだいを たっせいした）, lap（いま何しゅうめ か。1〜）, lapSeen（はじまりの場面を見た しゅう）,
 *   gotAt（さいごに もらった合戦の番号）, noCrown（おうかんを続けて取れなかった合戦の数）,
 *   flagTop{計算: これまでに取った いちばん高い旗 1〜3}（旗ちょうに出すのは こちら。いまの星が下がっても、取った旗は消さない）, nigeMet（にげ武将に会った数。帯の知らせは はじめの数回だけ）, quick0[ms]（はじめの3合戦の 九九1もん）, rushV（流星の数え方の版）
 *   beat（群れの幕で、1発に かかる ms。つぎの合戦の 群れ1つを何発で からっぽにするか）, order・oddAt・oddK（幕の順番の型と「今日はちがう」。plan.js）,
 *   gate{ステージ: 1}（取れるだけの点に届かなかった・はたを ぜんぶ取られた 合戦。取ると消える）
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
  var SAVE0 = { beat: 0, order: '', oddAt: 0, oddK: '', hero: null, v: 3, battles: 0, bestStars: 0, bestRush: 0, bestRushK: 0, maxIkioi: 0, totalStars: 0, fracOk: 0, best: {}, star3: {}, nakama: [], nigeWon: 0,
    bestForm: { short: 0, full: 0 }, bestQuick: 0, slowMs: {}, slowMiss: {}, slowDay: {},
    recent: [], crown: {}, lines: {}, hold: 0, odai: {}, lap: 1, lapSeen: 1, strongOn: 0, strong: {}, strongLog: [], rival: {}, ringN: 0, wazaN: 0, heatSeen: 0, gotAt: 0, openAt: 0, noCrown: 0, flagTop: {}, nigeMet: 0, quick0: [], rushV: 2,
    took: {}, day: { k: '', n: 0 }, last: { t: 0, stage: '', k: '' }, wear: { w: 'fude', s: 'base', h: 'none', t: 'base', c: 'none', p: 'none', o: 'none', k: 'none', r: 'none' }, got: 0, own: {}, fresh: [], giftN: 0, foe: {}, helpAt: 0, kid: 1 };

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
      raw.got = oldCount(raw);                     // もう開いている分は、新しく開いた知らせを出さない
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
      if (!isObj(raw.own)) fromOld(raw);           // レベルで開いていた版：持っているものは そのまま、つぎからは 新しい順番で もらう
      if (raw.nigeMet == null) raw.nigeMet = raw.battles > 2 ? Tune.nigeTeach : 0;
      if (!raw.lap) raw.lap = raw.lapSeen = 1;
    }
    s = KG.Store.game(profile, 'zuba', JSON.parse(JSON.stringify(SAVE0)));
    s.kid = profile.grade >= 4 ? 0 : 1;            // もらえる順番（tune.gifts）は学年で ちがう
    if (!isObj(s.wear)) s.wear = JSON.parse(JSON.stringify(SAVE0.wear));
    if (!isObj(s.day)) s.day = { k: '', n: 0 };
    if (!isObj(s.last)) s.last = { t: 0, stage: '', k: '' };
    tidy(s);
    // その しゅう の 24 こを取り終えているのに、つぎの しゅう が始まっていない保存（2しゅうめ が無かったころ・途中で切れた保存）：つぎに地図を開いたとき始まる
    while (s.lap < 9999 && allOf(s, s.lap)) s.lap++;
    if (!(s.openAt > s.battles) && nextGift(s)) s.openAt = s.battles + gapOf(s);
    return s;
  };
  // 前の版：レベルと合戦の数で開いた数 → 持っているもの
  function oldCount(raw) { var lv = Score.level(raw.totalStars | 0).lv, n = 0, L = [3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 30, 33, 36, 39, 42, 45, 48, 51]; while (n < L.length && L[n] <= lv) n++; return n < 1 && (raw.battles | 0) >= 2 ? 1 : n; }
  function fromOld(raw) {
    var i, n = Math.min(Tune.oldUnlocks.length, Math.max(raw.got | 0, raw.battles > 0 ? oldCount(raw) : 0));
    raw.own = {}; raw.fresh = []; raw.openAt = 0; raw.giftN = n;
    for (i = 0; i < n; i++) raw.own[Tune.oldUnlocks[i]] = 1;
  }
  function allOf(s, lap) { for (var i = 0; i < Stages.N; i++) if (!(s.star3[Stages.at(i, lap).id] > 0)) return false; return true; }

  // こわれた値を直す（手で書きかえた控えを読みこんだ・途中で切れた保存）。数は 0 以上の整数に、入れものは正しい形に。
  // 正しい保存は何も変わらない。直さないと、文字の入った totalStars に星を「足して」文字列になる・pace が数でなくて前線が動かない、などが起きる
  function num(v, max) { v = Math.floor(+v); return isFinite(v) && v > 0 ? Math.min(v, max || 1e9) : 0; }
  function tidy(s) {
    ['battles', 'bestStars', 'bestRush', 'bestRushK', 'bestQuick', 'totalStars', 'fracOk', 'nigeWon', 'gotAt', 'openAt', 'noCrown', 'nigeMet'].forEach(function (k) { s[k] = num(s[k]); });
    s.maxIkioi = num(s.maxIkioi, 4); s.giftN = num(s.giftN); s.helpAt = num(s.helpAt);
    if (!isObj(s.own)) s.own = {};
    s.fresh = (Array.isArray(s.fresh) ? s.fresh : []).filter(function (x) { return typeof x === 'string' && s.own[x]; }); s.got = Object.keys(s.own).length;
    if (typeof s.hero !== 'string') s.hero = null;
    if (!isObj(s.foe)) s.foe = {};
    Object.keys(s.foe).forEach(function (id) { var f = isObj(s.foe[id]) ? s.foe[id] : {}; s.foe[id] = { m: num(f.m), w: num(f.w), d: num(f.d), l: num(f.l) }; });
    s.beat = num(s.beat, 20000); s.oddAt = num(s.oddAt); if (typeof s.order !== 'string') s.order = ''; if (typeof s.oddK !== 'string') s.oddK = '';
    if (!isObj(s.gate)) s.gate = {};
    if (s.pace != null && !(typeof s.pace === 'number' && s.pace > 0 && isFinite(s.pace))) delete s.pace;
    s.lap = Math.max(1, num(s.lap, 9999)); s.lapSeen = Math.min(s.lap, Math.max(1, num(s.lapSeen, 9999)));
    s.recent = (Array.isArray(s.recent) ? s.recent : []).filter(isObj).slice(-Tune.recentKeep).map(function (x) {
      return { f: x.f === 'short' ? 'short' : 'full', s: num(x.s), r: num(x.r), q: num(x.q, 600000), m: num(x.m), c: num(x.c), k: num(x.k), z: num(x.z), p: num(x.p) };
    });
    s.quick0 = (Array.isArray(s.quick0) ? s.quick0 : []).map(function (v) { return num(v, 600000); }).filter(function (v) { return v > 0; }).slice(0, Tune.quickBase);
    if (!isObj(s.slowMiss)) s.slowMiss = {};
    if (!isObj(s.slowDay)) s.slowDay = {};
    ['best', 'star3', 'took', 'crown', 'lines', 'odai', 'flagTop'].forEach(function (k) {
      if (!isObj(s[k])) s[k] = {};
      Object.keys(s[k]).forEach(function (id) { s[k][id] = k === 'star3' || k === 'flagTop' ? num(s[k][id], 3) : k === 'took' ? num(s[k][id], 1e14) : num(s[k][id]); });
    });
    if (!isObj(s.bestForm)) s.bestForm = {};
    s.bestForm.short = num(s.bestForm.short); s.bestForm.full = num(s.bestForm.full);
    if (!isObj(s.slowMs)) s.slowMs = {};
    Object.keys(s.slowMs).forEach(function (k) { s.slowMs[k] = num(s.slowMs[k], 600000); if (!s.slowMs[k]) delete s.slowMs[k]; });
    delete s.saki; delete s.oowaza;
    if (!isObj(s.rival)) s.rival = {};
    s.hold = num(s.hold, 9); s.ringN = num(s.ringN); s.wazaN = num(s.wazaN); s.heatSeen = num(s.heatSeen, 3);
    if (ZB.Strong) ZB.Strong.tidy(s);
    s.nakama = (Array.isArray(s.nakama) ? s.nakama : []).filter(function (x) { return isObj(x) && typeof x.k === 'string' && typeof x.n === 'string'; });
    s.nakama.forEach(function (x) { if (ZB.Foes.list.indexOf(x.c) < 0) { x.c = ZB.Foes.guess(x.k + x.n); } });
    if (typeof s.day.k !== 'string') s.day.k = '';
    s.day.n = num(s.day.n);
    if (typeof s.last.k !== 'string') s.last.k = '';
    if (typeof s.last.stage !== 'string') s.last.stage = '';
    s.last.t = num(s.last.t, 1e14);
  }

  // 主人公：えらんだ子。まだなら、あおい・友だち＝すず／ゆき＝ごう（ランチャーの絵と同じ決まり。launcher/games.js の heroOf）
  M.heroOf = function (save, profile) { return (save && save.hero) || (profile && (profile.id === 'yuki' || profile.grade >= 5) ? 'boy' : 'girl'); };

  // ------------------------------------------------------------ 自己ベスト
  // くらべる相手は「合戦の形」ごと：④のない短い合戦どうし・5幕の合戦どうし。ステージごとにすると、次のステージへ進む子には
  // くらべる相手がいつまでも現れない（8つの国を取り終わるまで、1度も自己ベストが出なかった）。同じ形なら、同じ速さの子の星はほぼ横ばい
  M.form = function (st) { return st && st.melee ? 'full' : 'short'; };
  M.bestOf = function (save, st) { return (save.bestForm && save.bestForm[M.form(st)]) | 0; };

  // ------------------------------------------------------------ おうかん・おだい（どちらも「さいきんの自分」とくらべる）
  function lastOf(save, n, form) { return (save.recent || []).filter(function (x) { return !form || x.f === form; }).slice(-n); }
  // おうかんの線：とりでごとに 決まった数。はじめて見せるとき（地図でえらんだ・合戦をはじめた）に その子の さいきんの まん中の点から決めて、保存する（save.lines）。
  // 1度見せた数は 上げない。偶数回のときは 低いほうの まん中＝1回だけの大当たりでは上がらない。crownDry 回つづけて取れなかったら、いまの力から作り直して ひくいほうに。
  // もう おうかんを取った とりで・まだ2回たまっていない子は 0（線が無い。めあては自己ベスト）
  M.crownLine = function (save, st) {
    var a, v, was, dry = (save.noCrown | 0) - Tune.crownDry;      // dry ＝ おうかんが とぎれて何回め
    if (!st || save.crown[st.id] > 0) return 0;
    if (!save.lines) save.lines = {};
    was = save.lines[st.id] | 0;
    if (was > 0 && dry < 0) return was;
    a = lastOf(save, Tune.crownOf, M.form(st)).map(function (x) { return x.s; }).filter(function (x) { return x > 0; }).sort(function (x, y) { return x - y; });
    if (a.length < Tune.crownMin) return was;
    v = Math.max(10, Math.round(a[(a.length - 1) >> 1] * Tune.crownK * Tune.crownAt[st.n - 1] * (dry >= 0 ? Math.pow(Tune.crownEase, 1 + Math.floor(dry / 3)) : 1) / 10) * 10);
    return (save.lines[st.id] = was > 0 ? Math.min(was, v) : v);
  };
  function pickMax(list, k) { return list.reduce(function (a, x) { return Math.max(a, x[k]); }, 0); }
  function vals(list, k) { return list.map(function (x) { return x[k]; }).filter(function (v) { return v > 0; }); }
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
    if (k === 'kaeshi') return { k: k, n: clamp(pickMax(a, 'p'), 2, 4) };                      // はねかえし ◯回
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

  // ------------------------------------------------------------ レベルと ごほうび（きがえ）
  M.level = function (save) { return Score.level(save.totalStars | 0); };
  // もらえる順番。小2の はじめの1つは、すず＝大きなリボン／ごう・コン・かげ＝きんの かぶと（リボンは あとで もらう）
  var KID_B = Tune.gifts.kid.map(function (g) { return g[0] === 'h:ribbon' ? ['h:kabuto'] : g[0] === 'h:kabuto' ? ['h:ribbon'] : g; });
  function gifts(save) { return save.kid === 0 ? Tune.gifts.big : save.hero && save.hero !== 'girl' ? KID_B : Tune.gifts.kid; }
  function part(key) { var q = key.split(':'); return { k: q[0], id: q[1], key: key }; }
  // つぎに もらえる組（まだ持っていない「形の変わるもの」の、いちばん はじめ）。ぜんぶ持っていれば null
  function nextGift(save) { var L = gifts(save), i; for (i = 0; i < L.length; i++) if (!save.own[L[i][0]]) return L[i]; return null; }
  function gapOf(save) { var G = Tune.giftGap; return G[Math.min(G.length - 1, save.giftN | 0)]; }
  M.has = function (save, k, id) { return ZB.Wear.first[k] === id || !!(save.own && save.own[k + ':' + id]); };
  M.gotN = function (save) { return Object.keys(save.own || {}).length; };
  // つぎに もらえるもの：{ item: { k, id }, n: あと何合戦か（1〜。いつも本当の数）, done: 前に もらってから何合戦たったか, of: 丸ポチの数 }。ぜんぶ もらっていれば null
  M.nextUnlock = function (save) {
    var it = nextGift(save), b = save.battles | 0, of, n;
    if (!it) return null;
    of = gapOf(save); n = Math.max(1, save.openAt > b ? save.openAt - b : of);
    of = Math.max(of, n);
    return { item: part(it[0]), n: n, done: of - n, of: of };
  };
  // これから もらえるものを 近い順に m こ（きがえの右の列）：[{ k, id, n: あと何合戦か }]。1つ目は nextUnlock と同じ数
  M.coming = function (save, m) {
    var nu = M.nextUnlock(save), out = [], G = Tune.giftGap, n, j = 0;
    if (!nu) return out;
    n = nu.n;
    gifts(save).forEach(function (g) {
      if (out.length >= m || save.own[g[0]]) return;
      if (out.length) n += G[Math.min(G.length - 1, (save.giftN | 0) + (++j))];
      out.push({ k: part(g[0]).k, id: part(g[0]).id, n: n });
    });
    return out;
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
  // r = { stage, stars, star3（★の数。0 ＝ とりでは まだ取れない）, beat（1発に かかった ms）, plan（幕の順番。plan.js）, rush, quick（即答型1問の ms。無ければ 0）, maxIkioi, pace, nigeWon, nakama[],
  //       miss（まちがえた問題の数）, streak（いちばん長い れんぞく正解）, kami（しんそくの れんぞく）, kuzure（総くずれの回数）, parry（はねかえした数）, odai（おだいを たっせいしたか）,
  //       flags{計算: いまの旗 0〜3}（省ける）}。戻り値＝知らせ：
  //   { first: このステージを初めて とったか, took: 取った国の id（無ければ ''）, all: 8つの国を ぜんぶ取ったか, lap: 始まった しゅう（ふだんは 0）, lvFrom, lvTo,
  //     crown: おうかんを もらったか, crownLine: その線, crownNew: この合戦では はじめてか, gold: これで その国の3つが ぜんぶ おうかんに なったか,
  //     odai: 'done'（はじめて たっせい）|'again'|'miss'|''（おだいの無い合戦）,
  //     unlocks: [もらったもの { k, id, plus: おまけか }], daily: きょうの合戦の数, dailyDone: ちょうど きょうのぶんに届いたか, next: つぎに行くステージ }
  M.apply = function (save, r, now) {
    var t = now == null ? Date.now() : now, s = save, st = Stages.get(r.stage) || Stages.list[0], key = M.dayKey(t), i, k, has = {}, form = M.form(st);
    var lv0 = Score.level(s.totalStars | 0).lv, won = r.star3 == null || r.star3 > 0, first = won && !M.cleared(s, st.id);
    var line = M.crownLine(s, st), crown = line > 0 && r.stars > line, crownNew = crown && !(s.crown[st.id] > 0), odai = st.odai ? (r.odai ? (s.odai[st.id] ? 'again' : 'done') : 'miss') : '';
    // 最高記録と おうかんは、一発が 8割以上の回だけ（r.rec === false なら 入れない。なおしで 8割に届いたら addStars が入れる）
    if (r.rec === false) crown = crownNew = false;
    s.battles = (s.battles | 0) + 1;
    if (r.rec !== false) {
      s.bestStars = Math.max(s.bestStars || 0, r.stars);
      s.best[st.id] = Math.max(s.best[st.id] || 0, r.stars);
      s.bestForm[form] = Math.max(M.bestOf(s, st), r.stars);
    }
    s.bestKiwa = Math.max(s.bestKiwa | 0, r.kiwa | 0);      // 極（めったに出ない速さ）の、1合戦の さいこう
    s.recent.push({ f: form, s: r.stars | 0, r: r.rush | 0, q: Math.round(r.quick) || 0, m: r.miss | 0, c: r.streak | 0, k: r.kami | 0, z: r.kuzure | 0, p: r.parry | 0 });
    trimRecent(s.recent);
    if (crown) s.crown[st.id] = (s.crown[st.id] | 0) + 1;
    if (line > 0 && r.rec !== false) s.noCrown = crown ? 0 : (s.noCrown | 0) + 1;
    for (k in r.flags || {}) if (r.flags[k] > (s.flagTop[k] | 0)) s.flagTop[k] = r.flags[k];
    if (r.odai && st.odai) s.odai[st.id] = 1;
    if (r.quick > 0) {
      s.bestQuick = s.bestQuick > 0 ? Math.min(s.bestQuick, Math.round(r.quick)) : Math.round(r.quick);
      if (s.quick0.length < Tune.quickBase) s.quick0.push(Math.round(r.quick));
    }
    if (won && ZB.Strong && !(s.strongOn > 0) && (r.star3 | 0) >= ZB.Strong.star(s) && s.battles >= ZB.Strong.from(s)) s.strongOn = s.battles;      // 小5は★2・小2は★3で勝った：強敵が やって来る
    if (won) { s.star3[st.id] = Math.max(s.star3[st.id] || 0, r.star3 | 0, 1); delete s.gate[st.id]; } else if (!M.cleared(s, st.id)) s.gate[st.id] = 1;
    if (r.beat > 0) s.beat = Math.round(s.beat > 0 ? s.beat * 0.5 + r.beat * 0.5 : r.beat);
    if (r.plan) ZB.Plan.done(s, r.plan);
    if (r.rushKeen) s.bestRushK = Math.max(s.bestRushK | 0, r.rush | 0); else s.bestRush = Math.max(s.bestRush || 0, r.rush | 0);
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
    var tk = takeKuni(s, st, first, t), took = tk.took, all = tk.all, lap = tk.lap;
    s.hold = won && r.copyHeavy ? Tune.holdN : 0;   // 取れたけれど、写した問題が半分をこえた：つぎのごほうびの数え方は 進まない（取り上げない。3もん なおすと 進む＝giftBack）
    if ((!won || s.hold) && s.openAt > 0) s.openAt++;      // 取れなかった合戦は、ごほうびの数に入れない（でたらめに押しただけで もらえない）。なおして取ったら もどす
    var news = won && !s.hold ? gift(s) : [];
    return { won: won, gate: !won && !M.cleared(s, st.id), first: first, took: took, all: all, lap: lap, lvFrom: lv0, lvTo: Score.level(s.totalStars).lv,
      crown: crown, crownLine: line, crownNew: crownNew, gold: crownNew && M.kuni(s, st.kuni, st.lap).gold, odai: odai,
      unlocks: news, daily: s.day.n, dailyDone: s.day.n === Tune.dailyGoal, next: M.next(s) };
  };
  // 国とり。24 こ ぜんぶ取ったら、つぎの しゅう が始まる
  function takeKuni(s, st, first, t) {
    var o = { took: '', all: false, lap: 0 };
    if (st.n === 3 && first) { o.took = st.kuni; s.took[st.kuni] = t; }
    if (o.took && st.lap === s.lap && allOf(s, s.lap)) { o.all = true; o.lap = s.lap = st.lap + 1; prune(s); }
    return o;
  }
  // 「なおして とる！」：取れなかった合戦の まちがいを、ぜんぶ自分で直せた → とりで（しろ）を取る（★1）。合戦の数・星・おうかんは もう数えてあるので 足さない。
  // 戻り値 { took, all, lap, next, unlocks: もらったもの }（もう取ってあれば null）
  // counted = ごほうびの数は、もう もどしてある（下の giftBack）
  M.takeAfter = function (save, stageId, now, counted) {
    var st = Stages.get(stageId), o;
    if (!st || M.cleared(save, stageId)) return null;
    save.star3[stageId] = 1; delete save.gate[stageId];
    if (save.openAt > 0 && !counted) save.openAt--;             // ごほうびも、取れた合戦と同じに数える：この回が約束の回だったら いま もらえる
    o = takeKuni(save, st, true, now == null ? Date.now() : now);
    o.unlocks = gift(save);
    o.next = M.next(save);
    return o;
  };
  // 写した問題が半分をこえた回（save.hold）のあと、holdN 問 なおした：この回も ごほうびの数に入れる。戻り値＝もらったもの
  M.giftBack = function (save) { save.hold = 0; if (save.openAt > 0) save.openAt--; return gift(save); };
  // なおしで直せたぶんの星を、いまの合戦に足す（記録・おうかんの線・合計ぜんぶ）。line = この合戦の おうかんの線。戻り値 { stars: 足したあとの この合戦の星, crown: これで おうかんを もらったか }
  // rec = 記録に入れてよいか（一発＋直した数が 8割以上）。fresh = いま はじめて 入れてよくなった（この合戦の星まるごとが 記録になる）
  M.addStars = function (save, stageId, n, line, rec, fresh) {
    var st = Stages.get(stageId), row = save.recent[save.recent.length - 1], was, now, out = { stars: 0, crown: false, best: false };
    if (!st || !row || !(n > 0)) return out;
    was = row.s; now = row.s = was + n;
    save.totalStars = (save.totalStars | 0) + n;
    out.stars = now;
    if (rec === false) return out;                 // まだ 8割に届いていない：星の合計だけ
    save.bestStars = Math.max(save.bestStars | 0, now);
    save.best[st.id] = Math.max(save.best[st.id] | 0, now);
    out.best = now > M.bestOf(save, st) && M.bestOf(save, st) > 0;
    save.bestForm[M.form(st)] = Math.max(M.bestOf(save, st), now);
    if (line > 0 && (was <= line || fresh) && now > line) { save.crown[st.id] = (save.crown[st.id] | 0) + 1; save.noCrown = 0; out.crown = true; }
    return out;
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
  function prune(s) { Object.keys(s.best).forEach(function (id) { var st = Stages.get(id); if (!st || (st.lap > 1 && st.lap < s.lap - 1)) { delete s.best[id]; delete s.lines[id]; } }); }

  // ごほうび：約束の合戦（openAt）に来たら、つぎの組を もらう。すぐ身につける（「もらった！」の画面と きがえの画面で もどせる。prev = その場所に いままで付けていたもの）。おまけ（組の2つ目から）は、その場所が はじめのままのときだけ
  function gift(s) {
    var it = nextGift(s), out = [];
    if (!it) { s.openAt = 0; return out; }
    if (!(s.openAt > 0)) s.openAt = s.battles;
    if (s.battles < s.openAt) return out;
    it.forEach(function (key, i) {
      var q = part(key), prev = s.wear[q.k] || ZB.Wear.first[q.k];
      if (s.own[key]) return;
      s.own[key] = 1; s.fresh.push(key);
      if (!i || s.wear[q.k] === ZB.Wear.first[q.k]) s.wear[q.k] = q.id;
      out.push({ k: q.k, id: q.id, plus: i > 0, prev: prev });
    });
    s.got = M.gotN(s); s.gotAt = s.battles | 0; s.giftN = (s.giftN | 0) + 1;
    s.openAt = nextGift(s) ? s.battles + gapOf(s) : 0;
    return out;
  }
  // 合戦を途中でやめた：かえした星だけ持って帰る（計算したぶんは むだにしない）。合戦の数・自己ベスト・★・国とり・ごほうびには入れない
  M.bring = function (save, stars) {
    save.totalStars = (save.totalStars || 0) + Math.max(0, stars | 0);
    return { stars: Math.max(0, stars | 0), unlocks: [] };
  };

  // 一騎打ちの相手に会った。戻り値 true ＝ 前にも会った（「前より つよくなって もどってきた！」）
  M.metRival = function (save, id) { var n = save.rival[id] | 0; save.rival[id] = n + 1; return n > 0; };
  // 強敵の合戦のあと。合戦の数・星の合計・きょうのぶんは ふつうの合戦と同じに数える。自己ベスト・おうかん・★・地図は 変えない（strong.js が 国の印と品を持つ）
  // r = { kuni, stage, stars, won, hp, beat, nakama, nigeWon, maxIkioi, flags }。戻り値は apply と同じ形
  M.applyStrong = function (save, r, now) {
    var t = now == null ? Date.now() : now, s = save, key = M.dayKey(t), lv0 = Score.level(s.totalStars | 0).lv, o, k, i, has = {}, news;
    s.battles = (s.battles | 0) + 1;
    s.totalStars = (s.totalStars || 0) + r.stars;
    s.nigeWon = (s.nigeWon || 0) + (r.nigeWon | 0);
    s.maxIkioi = Math.max(s.maxIkioi || 0, r.maxIkioi | 0);
    if (r.beat > 0) s.beat = Math.round(s.beat > 0 ? s.beat * 0.5 + r.beat * 0.5 : r.beat);
    for (k in r.flags || {}) if (r.flags[k] > (s.flagTop[k] | 0)) s.flagTop[k] = r.flags[k];
    s.nakama.forEach(function (x) { has[x.k] = 1; });
    for (i = 0; i < (r.nakama || []).length; i++) if (!has[r.nakama[i].k]) s.nakama.push(r.nakama[i]);
    if (s.day.k !== key) s.day = { k: key, n: 0 };
    s.day.n++;
    s.last = { t: t, stage: r.stage, k: key };
    o = ZB.Strong.apply(s, r, t);
    s.hold = r.won && r.copyHeavy ? Tune.holdN : 0;
    if ((!r.won || s.hold) && s.openAt > 0) s.openAt++;
    news = r.won && !s.hold ? gift(s) : [];
    if (o.gift) news = [{ k: o.gift.split(':')[0], id: o.gift.split(':')[1], plus: false, strong: true, prev: o.prev }].concat(news);
    return { won: r.won, gate: !r.won, strong: o, first: false, took: '', all: false, lap: 0, lvFrom: lv0, lvTo: Score.level(s.totalStars).lv, crown: false, crownLine: 0, crownNew: false, gold: false, odai: '',
      unlocks: news, daily: s.day.n, dailyDone: s.day.n === Tune.dailyGoal, next: M.next(s) };
  };

  // ------------------------------------------------------------ にげモク（図鑑）と なかま
  M.met = function (save, id) { var f = save.foe[id] || (save.foe[id] = { m: 0, w: 0 }); f.m++; };
  // つかまえた（自分で解けた）。d ＝ つかまえた日の数、l ＝ さいごに つかまえた日
  M.beat = function (save, id, now) {
    var f = save.foe[id] || (save.foe[id] = { m: 0, w: 0 }), t = M.dayN(now);
    f.w++; if (!f.m) f.m = 1;
    if ((f.l | 0) !== t) { f.l = t; f.d = (f.d | 0) + 1; }
  };
  // なかまに なるまで あと何日 つかまえればよいか（1〜）。もう なかまなら 0。today = きょうの ぶんは もう つかまえたか
  M.friendLeft = function (save, id) { return M.friends(save).indexOf(id) >= 0 ? 0 : Math.max(1, Tune.friendDays - ((save.foe[id] && save.foe[id].d) | 0)); };
  M.caughtToday = function (save, id, now) { return !!save.foe[id] && (save.foe[id].l | 0) === M.dayN(now); };
  // 図鑑の1人ぶん：{ id, met: 会ったか, won: たおした数, heart: なかまの しるしの数（直しきった式の数。0 ＝ まだ なかまではない）, runs: いま にげている数 }
  M.foes = function (save, sum) {
    var hearts = {}, runs = {};
    (save.nakama || []).forEach(function (x) { hearts[x.c] = (hearts[x.c] | 0) + 1; });
    M.weakOf(save, sum).forEach(function (w) { var id = ZB.Foes.of(w.skill); runs[id] = (runs[id] | 0) + 1; });
    return ZB.Foes.list.map(function (id) { var f = save.foe[id] || { m: 0, w: 0 }; return { id: id, met: f.m > 0 || hearts[id] > 0 || runs[id] > 0, won: f.w, heart: hearts[id] | 0, runs: runs[id] | 0, left: M.friendLeft(save, id) }; });
  };
  // なかまに なった子（新しい順・同じ子は1回）
  M.friends = function (save) {
    var out = [], nk = save.nakama || [], i;
    for (i = nk.length - 1; i >= 0; i--) if (out.indexOf(nk[i].c) < 0) out.push(nk[i].c);
    return out;
  };
  // なかまの育ち 0〜3：その子が持ってくる計算の ★（いちばん高いもの。いちど育ったら 下がらない）。まだ なかまでない子は 0。sum = KG.Learn.summary()
  M.friendStage = function (save, id, sum) {
    if (M.friends(save).indexOf(id) < 0) return 0;
    return ((sum && sum.skills) || []).reduce(function (a, k) { return ZB.Foes.of(k.id) === id && k.n > 0 ? Math.max(a, M.flagOf(save, k)) : a; }, 0);
  };
  // なかま ぜんいんの育ち { id: 段 }（絵の側の Art.grow に入れる）
  M.growAll = function (save, sum) { var o = {}; M.friends(save).forEach(function (id) { o[id] = M.friendStage(save, id, sum); }); return o; };
  // この合戦で助けに来る子：なかまに なったばかりの子が先。そのあとは順番に。いなければ ''
  M.helper = function (save) {
    var a = M.friends(save), nk = save.nakama || [], last = nk[nk.length - 1], n = save.battles | 0;
    if (!a.length) return '';
    return last && !last.h ? last.c : a[n % a.length];
  };

  // ------------------------------------------------------------ 本陣・図鑑（出題エンジンの集計から）
  // 本陣にならぶ顔ぶれ：なかま（新しい順）→ にげモクのうち旗の高い順（もうすぐ なかま）。同じ子は1つの席だけ。
  // 戻り値 { nakama: なかまの人数, seats: [{ kind: 'nakama'|'nige', id, name, flag: 0〜3 }]（席の数まで）, nige: 復習待ちの式の数, flags: [無, 銅, 銀, 金 の わざの旗の数] }
  M.camp = function (save, sum) {
    var seats = [], i, w, weak = M.weakOf(save, sum), flags = [0, 0, 0, 0];
    var in1 = {};                                     // 同じ子は1つの席だけ
    M.friends(save).forEach(function (id) { in1[id] = 1; if (seats.length < Tune.campSlots) seats.push({ kind: 'nakama', id: id, name: ZB.Text ? ZB.Text.foe(id) : id, flag: 3 }); });
    weak = weak.slice().sort(function (a, b) { return (a.left - b.left) || (b.box - a.box); });     // もうすぐ なかまになる順
    for (i = 0; i < weak.length && seats.length < Tune.campSlots; i++) {
      w = weak[i];
      if (Score.flag(w.box, w.left) > 0 && !in1[ZB.Foes.of(w.skill)]) in1[ZB.Foes.of(w.skill)] = 1, seats.push({ kind: 'nige', id: ZB.Foes.of(w.skill), name: M.nigeName(w), flag: Score.flag(w.box, w.left) });
    }
    ((sum && sum.skills) || []).forEach(function (s) { flags[M.flagOf(save, s)]++; });
    return { nakama: M.friends(save).length, seats: seats, nige: weak.length, flags: flags };
  };
  // にげ武将（復習待ち）のうち、まだ なかまに いない相手
  M.weakOf = function (save, sum) {
    var has = {};
    (save.nakama || []).forEach(function (x) { has[x.k] = 1; });
    return ((sum && sum.weakAll) || []).filter(function (w) { return !has[w.key]; });
  };
  // 計算の旗（0〜3）：これまでに取った いちばん高い旗。s = summary().skills の1つ
  M.flagOf = function (save, s) { return Math.max(0, Math.min(3, Math.max(s.stars | 0, (save.flagTop && save.flagTop[s.id]) | 0))); };
  // あと1回 つかまえれば なかまになる子を1人だけ：{ id, name, today: きょうの ぶんは もう つかまえた（＝あした つかまえれば なかま） }。いなければ null。
  // いま にげている子だけ（来ない子の話はしない）。きょう なかまに できる子が先
  M.nearFriend = function (save, sum, now) {
    var out = null, seen = {};
    M.weakOf(save, sum).forEach(function (w) {
      var id = ZB.Foes.of(w.skill), t;
      if (seen[id]) return;
      seen[id] = 1;
      if (M.friendLeft(save, id) !== 1) return;
      t = M.caughtToday(save, id, now);
      if (!out || (out.today && !t)) out = { id: id, name: ZB.Text.foe(id), today: t };
    });
    return out;
  };
  // にげ武将の名前（復習待ちの項目から）
  M.nigeName = function (w) {
    return ZB.Text.foe(ZB.Foes.of(w.skill));
  };
})();
