/*
 * KG.Growth — 「せいちょうノート」（成長の見える化）。仕様は docs/spec-launcher.md の 1-3 と ARCHITECTURE 11.1-7。
 * ランチャーからもゲームからも開ける。読み込むのはこの1ファイルだけでよい（CSS もここから入れる）。
 *
 *   var note = KG.Growth.render(el, profile, { tab: 'mite', onBack: fn, now: Date.now() });
 *       el は大きさの決まった要素（その中いっぱいに描く）。onBack を渡すと「もどる」ボタンが出る。
 *       → { el, tab(id), refresh(), destroy() }
 *   KG.Growth.snapshot(profile, now)  スキルごとの秒数を1日1回ぶん控える（「まえ → いま」の「まえ」になる）。
 *       変わったら true。保存は呼んだ側（KG.Store.saveSoon）。ランチャーがホームを開くたびに呼ぶ
 *   KG.Growth.model(profile, now)     画面に出す中身（DOM なし。Node でも動く）
 *   KG.Growth.week(profile, now)      おうちの人ページ用の「この7日間」
 *
 * ここで決めたこと:
 * - 成長の指標は「同じもの同士の比較」だけ：スピード＝100÷pace（日ごと）、スキルごとの秒数の「まえ → いま」、
 *   うでだめし、highlight。easyAvgMs は使わない（出題が先へ進むと上がるため）。
 * - 秒数は「考えた時間の中央値＋その子の打つ時間（keyMs×典型的なキー数）」で出す（summary().highlight と同じ足し方）。
 * - 「まえ」は profile.games.growth.snaps（日ごとの控え。直近10日は毎日、その前は週に1つ、最大16）から、
 *   5日以上前でいちばん14日前に近いもの。無ければそのスキルを初めて控えた日の値、それも無ければ summary の trend から逆算。
 * - スピードのグラフは、日ごとの値（うすい点）ではなく「数日ぶんをならした太い線」を主役にする。日ごとの値は出題の中身で
 *   上下するので、そのままだと伸びが読めない。見出しの「はじめのころ → さいきん」は太い線の左はし・右はしと同じ数字で、
 *   3 以上のびたときだけ矢印つきで出す（のびていない日に、のびたように言わない）。
 *   新しいスキルの記録が始まった日には ＋ のしるしを付ける（その日から少し下がるのは、問題が先へ進んだため）。
 *   はじめの1週間は、はじめた日を左はしにして右へのびる形（これからの日は点線の丸）。
 * - のびた計算（同じスキルどうしの「まえ → いま」）があるときは、グラフより先にそれを見せる。数（◯こ）も出す。
 * - 九九の表は、まだ（夜空）→ ゆっくり（あい色）→ ふつう（空色）→ はやい（うすい黄）→ とてもはやい（金＋星のしるし）。
 *   茶色の濃淡だけだと段のちがいが読めなかったので、色みと明るさの両方を変える。見出しの数は「ひかった ます」（はやい以上）。
 *   とてもはやい（★3 と同じ基準）だけを数えると何週間も 0 のままで進みが見えない。金の数は小さく併記する。
 *   はじめから「いま いちばん はやい」マスを選んでおく。マスを押すと式と秒数が出る。
 * - うでだめしのタブは、記録が1つも無いあいだは出さない（「まだ」だけの一覧と、まだ無いかもしれない計測の案内を見せない）。
 *   グラフは上ほど速い。はじめと最新の秒数をじかに書き、メダルの線には名前を付ける。ちぢんだ秒数を言葉で出す。
 * - にがて → こくふく は3つの箱（れんしゅう中＝箱0〜2 → おぼえて きた＝箱3〜5 → こくふく）。卒業には最短でも4週間かかるので、
 *   2つの箱だと「こくふく 0」が1か月つづく。途中の進みが右へ動いて見えるようにした。一覧は summary().weak（箱の低い12こ）
 *   ではなく profile.learn.srs（契約外）を読む。読めなければ summary にもどる。
 * - カレンダーは、はじめて遊んだ週が5週間以内なら、その週を1行目にして先の週を空けておく（始める前の日を「休んだ日」に見せない）。
 * - 小5の 3.14・平方数・分数と小数 の一覧は summary() に無いので、profile.learn.facts（[回数, 考えた時間, 正答率×100, …]）を直接読む。
 * - 文言は下の TX にまとめた。[小2まで（ひらがな中心・小2までの漢字）, 小5から（漢字まじり）]。
 * - 押せるもの：data-kg-act = tab-mite / tab-log / tab-speed / tab-skill / tab-table / tab-drill（記録があるときだけ）/ tab-weak / back / table-<id>
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var G = (KG.Growth = {});
  var DAY = 86400000, SHIFT = 3 * 3600000;           // 日付の境目は午前3時（KG.Learn と同じ）
  var X = '\u00d7', M = '\u2212';

  // ================================================================ 文言
  var TX = {
    title: ['せいちょうノート', 'せいちょうノート'],
    back: ['もどる', 'もどる'],
    tabMite: ['みてみて', 'みてみて'], tabLog: ['きろく', '記録'], tabSpeed: ['はやさ', '速さ'], tabSkill: ['スキル', 'スキル'],
    tabTable: ['九九', 'おぼえる表'], tabDrill: ['うでだめし', 'うでだめし'], tabWeak: ['にがて', '苦手'],
    hMite: ['みてみてカード', 'みてみてカード'], hLog: ['きょうと これまで', '今日と これまで'], hSpeed: ['はやさの グラフ', '速さの グラフ'],
    hSkill: ['スキルの ほし', 'スキルの 星'], hTable: ['九九の ほしぞら', 'おぼえる計算の 星空'], hDrill: ['うでだめしの きろく', 'うでだめしの 記録'],
    hWeak: ['にがて から こくふく へ', '苦手 から こくふく へ'],
    sec: ['びょう', '秒'], q: ['もん', '問'], times: ['かい', '回'], days: ['日', '日'], ko: ['こ', 'こ'],
    today: ['きょう', '今日'], total: ['これまで', 'これまで'], solved: ['といた かず', 'といた数'], acc: ['せいかい', '正答率'],
    played: ['あそんだ日', '遊んだ日'], cal: ['あそんだ日の カレンダー', '遊んだ日の カレンダー'],
    calNote: ['ほしが 大きいほど たくさん といた日', '星が大きいほど たくさん といた日'],
    wd: [['月', '火', '水', '木', '金', '土', '日'], ['月', '火', '水', '木', '金', '土', '日']],
    mSpeed: ['はやく なった！', '速く なった！'], mStar: ['ほしが ふえた！', '星が ふえた！'], mCleared: ['にがてを こくふく！', '苦手を こくふく！'],
    mCount: ['きょうの きろく', '今日の 記録'], mRest: ['きょうは これから', '今日は これから'], mNew: ['ようこそ！', 'ようこそ！'],
    mCountA: ['きょうは', '今日は'], mCountB: ['といたよ', 'といたよ'],
    mRestA: ['これまで', 'これまで'], mRestB: ['といたよ', 'といたよ'],
    mNewA: ['あそぶと ここに きょうの いちばんが でるよ', '遊ぶと、ここに 今日のいちばんが 出るよ'],
    mCleared2: ['を こくふく', 'を こくふく'], mShow: ['おうちの 人に みせよう', 'おうちの人に 見せよう'],
    chipAcc: ['せいかい', '正答率'], chipCleared: ['こくふく', 'こくふく'], chipDays: ['あそんだ日', '遊んだ日'],
    speed: ['スピード', 'スピード'], spFirst: ['はじめ', 'はじめ'], spNow: ['いま', '今'], spFirstN: ['はじめのころ', 'はじめのころ'], spNowN: ['さいきん', '最近'],
    spNote: ['すうじが 大きいほど はやい。100が めやす', '数字が大きいほど速い。100が目安'],
    spNew: ['＝あたらしい けいさんが ふえた日', '＝新しい計算がふえた日'],
    spNewDown: ['。すこし 下がっても だいじょうぶ', '。少し下がっても だいじょうぶ'],
    spFast: ['はやい', '速い'], spGoal: ['めやす', '目安'], spBest: ['さいこう', '最高'],
    spOne: ['あしたも あそぶと せんが のびるよ', '明日も遊ぶと 線がのびるよ'],
    spNext: ['つぎは ここ', '次は ここ'],
    spNone: ['あそぶと ここに グラフが でるよ', '遊ぶと、ここに グラフが 出るよ'],
    gainT: ['はやく なった けいさん', '速くなった計算'], gainTop: ['のびた じゅんに 3つ', 'のびた順に3つ'], gainNone: ['つづけると ここに「まえ → いま」が でるよ', '続けると、ここに「前 → 今」が 出るよ'],
    before: ['まえ', '前'], daysAgo: ['日まえ', '日前'], now: ['いま', '今'],
    skNone: ['あそぶと ここに スキルが ならぶよ', '遊ぶと、ここに スキルが ならぶよ'],
    skAcc: ['まずは まちがえずに', 'まずは 正確に'], skTo2: ['めやすまで あと', '目安まで あと'], skTo3: ['ほし3つまで あと', '星3つまで あと'],
    skMax: ['とても はやい！', 'とても速い！'], skGoal: ['めやす', '目安'], skLegend: ['ほし1つ＝せいかく　2つ＝はやい　3つ＝とても はやい', '星1つ＝正確　2つ＝速い　3つ＝とても速い'], skUp: ['＝まえより はやい', '＝前より速い'],
    lv: [['まだ', 'ゆっくり', 'ふつう', 'はやい', 'とても はやい'], ['まだ', 'ゆっくり', 'ふつう', '速い', 'とても速い']],
    tbLit: ['ひかった ます', '光ったマス'],
    tbGold: ['とても はやい', 'とても速い'], tbTap: ['ますを おすと びょうが 見えるよ', 'マスを押すと 秒数が 見えるよ'],
    tbNot: ['まだ といて いないよ', 'まだ といていない'], tbPractice: ['れんしゅう中', '練習中'], tbBest: ['いま いちばん はやい', '今 いちばん速い'],
    tMul: ['九九', '九九'], tPi: ['3.14', '3.14'], tSq: ['', '平方数'], tFd: ['', '分数と小数'],
    drBest: ['ベスト', 'ベスト'], drPer: ['1もん', '1問'], drNot: ['まだ', 'まだ'], drLine: ['せんを こえると メダル', '線をこえると メダル'], drNote: ['いつも おなじ もんだい だから、まえの じぶんと くらべられるよ', 'いつも同じ問題だから、前の自分と 正直に くらべられる'],
    drGain: ['はじめより {s} はやい', 'はじめより {s} 速い'],
    wkWeak: ['れんしゅう中', '練習中'], wkMid: ['おぼえて きた', 'おぼえてきた'], wkCleared: ['こくふく！', 'こくふく！'], wkNone: ['いまは ないよ', '今は なし'],
    wkMidNone: ['せいかいが つづくと ここに うつるよ', '正解がつづくと ここに うつる'],
    wkClNone: ['こくふく すると ここに ならぶよ', 'こくふくすると ここに ならぶ'], wkMore: ['ほかに {n}こ', 'ほかに {n}こ'],
    wkLast: ['あと 1かい', 'あと 1回'],
    wkNote: ['まちがえた もんだいは、日を あけて もどってくるよ。せいかいの たびに 右へ すすむよ', 'まちがえた問題は、日をあけて もどってくる。正解のたびに 右へ進む'],
    medal: [['', 'どう', 'ぎん', '金'], ['', '銅', '銀', '金']]
  };
  function tx(k, kanji) { var v = TX[k]; return v ? v[kanji ? 1 : 0] : k; }

  // ================================================================ 小道具（DOM なし）
  function L() { return KG.Learn; }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(t) { var d = new Date(t - SHIFT); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function keyNum(k) { var m = /^(\d+)-(\d+)-(\d+)$/.exec(k || ''); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : NaN; }
  function numKey(n) { var d = new Date(n * DAY); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }
  function keyParts(k) { var m = /^(\d+)-(\d+)-(\d+)$/.exec(k || ''); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; }
  function sec1(ms) { return (Math.round(ms / 100) / 10).toFixed(1); }
  function comma(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function pct(ok, n) { return n > 0 ? Math.round(ok / n * 100) : null; }
  function nowOf(x) { return typeof x === 'number' && isFinite(x) ? x : Date.now(); }

  // そのスキルの「典型的なキー数」。KG.Learn の表（契約外）にあればそれ、無ければ 1.8
  function tkOf(id) {
    var Lr = L(), d = Lr && Lr._ && Lr._.DEF ? Lr._.DEF[id] : null;
    return d && d.tk > 0 ? d.tk : 1.8;
  }

  function gameData(profile) {
    if (!isObj(profile.games)) profile.games = {};
    var g = profile.games.growth;
    if (!isObj(g)) g = profile.games.growth = {};
    if (!Array.isArray(g.snaps)) g.snaps = [];
    if (!isObj(g.base)) g.base = {};
    g.snaps = g.snaps.filter(function (s) { return isObj(s) && typeof s.d === 'string' && isObj(s.s); });
    return g;
  }

  // ================================================================ 控え（まえ → いま の「まえ」）
  G.snapshot = function (profile, now) {
    var Lr = L();
    if (!Lr || !isObj(profile) || !isObj(profile.learn) || !isObj(profile.learn.skills)) return false;
    now = nowOf(now);
    var sm;
    try { sm = Lr.summary(profile.learn, now); } catch (e) { return false; }
    var s = {}, any = false;
    sm.skills.forEach(function (k) { if (k.ms != null && k.n >= 5) { s[k.id] = k.ms; any = true; } });
    if (!any) return false;
    var g = gameData(profile), key = dayKey(now), last = g.snaps[g.snaps.length - 1];
    var entry = { d: key, k: sm.keyMs, s: s };
    if (last && last.d > key) return false;                       // 時計がもどった：新しいほうを残す
    if (last && last.d === key) {
      if (JSON.stringify(last) === JSON.stringify(entry)) return false;
      g.snaps[g.snaps.length - 1] = entry;
    } else g.snaps.push(entry);
    for (var id in s) if (!g.base[id]) g.base[id] = [s[id], sm.keyMs, key];
    // 直近10日は毎日、その前は1週間に1つ（その週の最後）だけ残す
    var today = keyNum(key), keep = [], seen = {};
    for (var i = g.snaps.length - 1; i >= 0; i--) {
      var n = keyNum(g.snaps[i].d), w;
      if (today - n <= 10) { keep.unshift(g.snaps[i]); continue; }
      w = Math.floor(n / 7);
      if (!seen[w]) { seen[w] = 1; keep.unshift(g.snaps[i]); }
    }
    g.snaps = keep.slice(-16);
    return true;
  };

  // そのスキルの「まえ」。→ { ms（考えた時間）, keyMs, days（何日前。分からなければ 0） } か null
  function beforeOf(g, id, todayN, sk) {
    var best = null, bd = 1e9, oldest = null, i, s, age;
    for (i = 0; i < g.snaps.length; i++) {
      s = g.snaps[i]; age = todayN - keyNum(s.d);
      if (!(age >= 1) || !(s.s[id] > 0)) continue;
      if (!oldest) oldest = { ms: s.s[id], keyMs: s.k, days: age };
      if (age >= 5 && age <= 28 && Math.abs(age - 14) < bd) { bd = Math.abs(age - 14); best = { ms: s.s[id], keyMs: s.k, days: age }; }
    }
    if (best) return best;
    var b = g.base[id];
    if (Array.isArray(b) && b[0] > 0 && todayN - keyNum(b[2]) >= 1) {
      age = todayN - keyNum(b[2]);
      if (!oldest || age > oldest.days) return { ms: b[0], keyMs: b[1], days: age };
    }
    if (oldest) return oldest;
    if (sk.trend >= 0.05 && sk.ms > 0) return { ms: Math.round(sk.ms / (1 - Math.min(0.6, sk.trend))), keyMs: 0, days: 0 };
    return null;
  }

  // ================================================================ 画面に出す中身
  function tableLevel(n, ms, acc, T) {
    if (!n) return 0;
    if (ms == null || !(ms > 0) || (acc != null && acc < 0.6)) return 1;
    var r = ms / T;
    return r <= 0.7 ? 4 : r <= 1 ? 3 : r <= 1.6 ? 2 : 1;
  }
  function targetOf(id, def) { var Lr = L(), s = Lr && Lr.skill ? Lr.skill(id) : null; return s && s.targetMs > 0 ? s.targetMs : def; }
  function factOf(st, key) {
    var f = isObj(st.facts) ? st.facts[key] : null;
    return Array.isArray(f) && f[0] > 0 ? { n: f[0], ms: f[1] > 0 ? f[1] : null, acc: typeof f[2] === 'number' ? f[2] / 100 : null } : { n: 0, ms: null, acc: null };
  }
  function decOf(n, d) { var s = String(Math.round(n / d * 100000) / 100000); return s; }

  function buildTables(st, sm, grade, keyMs) {
    var out = [], a, b, rows = [], gold = 0, lit = 0, done = 0, star = null;
    var Tmix = targetOf(grade >= 5 ? 'mul_mix_5' : 'mul_mix', 2200);
    for (a = 1; a <= 9; a++) {
      rows.push([]);
      for (b = 1; b <= 9; b++) {
        var c = sm.table.cells[a - 1][b - 1] || { n: 0, ms: null, acc: null };
        var T = grade >= 5 ? Tmix : targetOf('mul_' + a, Tmix);
        var lv = tableLevel(c.n, c.ms, c.acc, T);
        if (lv === 4) gold++;
        if (lv >= 3) lit++;
        if (lv > 0) done++;
        var cellIt = { a: a, b: b, label: a + X + b, ans: String(a * b), n: c.n, ms: c.ms, sec: c.ms ? (c.ms + keyMs * (a * b >= 10 ? 2 : 1)) : null, level: lv, r: c.ms ? c.ms / T : null };
        // 「いま いちばん はやい」：1のだん・2回以下のものは外す（まぐれを出さない）
        if (a > 1 && b > 1 && lv >= 2 && c.n >= 3 && (!star || cellIt.r < star.r)) star = cellIt;
        rows[a - 1].push(cellIt);
      }
    }
    out.push({ id: 'mul9', kind: 'grid', rows: rows, gold: gold, lit: lit, done: done, total: 81, star: star });
    if (grade < 5) return out;
    function list(id, skill, defT, items) {
      var T2 = targetOf(skill, defT), g2 = 0, l2 = 0, d2 = 0, st2 = null;
      items.forEach(function (it) {
        var f = it.facts.map(function (k) { return factOf(st, k); });
        var lvs = f.map(function (x) { return tableLevel(x.n, x.ms, x.acc, T2); });
        var tried = lvs.filter(function (x) { return x > 0; });
        it.level = !tried.length ? 0 : tried.length < lvs.length ? Math.min(3, Math.min.apply(null, tried)) : Math.min.apply(null, lvs);
        it.n = f.reduce(function (s, x) { return s + x.n; }, 0);
        var mss = f.filter(function (x) { return x.ms; }).map(function (x) { return x.ms; });
        it.ms = mss.length ? Math.max.apply(null, mss) : null;
        it.sec = it.ms ? it.ms + keyMs * it.keys : null;
        it.r = it.ms ? it.ms / T2 : null;
        if (it.level === 4) g2++;
        if (it.level >= 3) l2++;
        if (it.level > 0) d2++;
        if (it.level >= 2 && it.n >= 3 && (!st2 || it.r < st2.r)) st2 = it;
      });
      out.push({ id: id, kind: 'list', items: items, gold: g2, lit: l2, done: d2, total: items.length, star: st2 });
    }
    list('pi', 'pi_mul', 3750, [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 16, 18, 20, 24, 25, 36].map(function (n) {
      return { label: '3.14' + X + n, ans: decOf(314 * n, 100), facts: ['3.14' + X + n], keys: String(decOf(314 * n, 100)).length };
    }));
    list('sq', 'sq', 3300, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25].map(function (n) {
      return { label: n + X + n, ans: String(n * n), facts: [n + X + n], keys: 3 };
    }));
    list('fd', 'frac_dec', 4100, [[1, 2], [1, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5], [1, 8], [3, 8], [5, 8], [7, 8], [1, 10], [3, 10], [7, 10], [9, 10], [1, 20], [3, 20], [1, 25], [1, 50], [1, 40], [1, 125]].map(function (x) {
      var dec = decOf(x[0], x[1]);
      return { label: x[0] + '/' + x[1], ans: dec, facts: [x[0] + '/' + x[1] + '|小数で', dec + '|分数で'], keys: 3.5, frac: true };
    }));
    return out;
  }

  G.model = function (profile, now) {
    var Lr = L();
    now = nowOf(now);
    var grade = profile && profile.grade >= 1 ? profile.grade : 2, kanji = grade >= 5;
    var st = profile && isObj(profile.learn) && isObj(profile.learn.skills) ? profile.learn : (Lr ? Lr.create(grade) : null);
    var sm = Lr.summary(st, now);
    var key = dayKey(now), todayN = keyNum(key), keyMs = sm.keyMs || (kanji ? 320 : 480);
    var g = isObj(profile) ? gameData(profile) : { snaps: [], base: {} };
    var m = { grade: grade, kanji: kanji, name: (profile && profile.name) || '', id: profile && profile.id, now: now, dayKey: key, unit: tx('sec', kanji), sm: sm };

    m.today = { n: sm.today.n, ok: sm.today.ok, acc: pct(sm.today.ok, sm.today.n) };
    m.totals = { n: sm.totals.n, ok: sm.totals.ok, acc: pct(sm.totals.ok, sm.totals.n), days: sm.totals.days };

    // ---- カレンダー（5週間）。ふだんは、きょうをふくむ週が最後の行。
    //      はじめて遊んだ日が5週間以内なら、その週を1行目にして、これからの週を下にあける
    //      （始める前の日が「休んだ日」に見えないように。しるしが上から下へたまっていく）
    var byDay = {}, firstN = todayN;
    sm.days.forEach(function (d) { byDay[d.date] = d; if (d.n > 0 && keyNum(d.date) < firstN) firstN = keyNum(d.date); });
    var wd = (todayN + 3) % 7;                                     // 月曜はじまり（1970-01-01 は木曜）
    var start = todayN - wd - 28, weeks = [], w, i, n;
    if (firstN - (firstN + 3) % 7 > start) start = firstN - (firstN + 3) % 7;
    for (w = 0; w < 5; w++) {
      weeks.push([]);
      for (i = 0; i < 7; i++) {
        n = start + w * 7 + i;
        var k = numKey(n), kp = keyParts(k), dd = byDay[k];
        weeks[w].push({ date: k, d: kp.d, m: kp.m, n: dd ? dd.n : 0, level: !dd || !dd.n ? 0 : dd.n < 20 ? 1 : dd.n < 60 ? 2 : 3,
          today: n === todayN, future: n > todayN, pre: n < firstN });
      }
    }
    m.calendar = { weeks: weeks };

    // ---- スピード（100 ÷ pace。上がるほど良い）。直近5週間
    //      日ごとの値は出題の中身で上下するので、主役は「数日ぶんをならした線」（trend）。
    //      見出しの「はじめのころ → さいきん」は、その線の左はしと右はしと同じ数字
    //      10問に満たない日は点にしない（数問だけの日の値は当てにならず、グラフ全体をゆがめる）。ならすときは問題数で重みをつける
    var pts = sm.days.filter(function (d) { return d.pace > 0 && d.n >= 10 && keyNum(d.date) <= todayN && todayN - keyNum(d.date) <= 34; })
      .map(function (d) { return { date: d.date, x: keyNum(d.date), v: Math.round(100 / d.pace), n: d.n }; });
    var sp = { points: pts, first: null, last: null, up: 0, avgOf: 1, trend: [] };
    var kk = pts.length >= 6 ? 3 : pts.length >= 4 ? 2 : 1;
    pts.forEach(function (q, j) {
      var a = Math.max(0, j - kk + 1), b = Math.min(pts.length - 1, Math.max(j, kk - 1)), s = 0, wsum = 0, t;
      for (t = a; t <= b; t++) { s += pts[t].v * pts[t].n; wsum += pts[t].n; }
      sp.trend.push(Math.round(s / wsum));
    });
    if (pts.length >= 2) { sp.first = sp.trend[0]; sp.last = sp.trend[pts.length - 1]; sp.up = sp.last - sp.first; sp.avgOf = kk; }
    else if (pts.length === 1) sp.last = pts[0].v;
    sp.latest = pts.length ? pts[pts.length - 1].v : null;        // いちばん新しい日そのものの値
    // 新しい計算（スキル）がふえた日。その日からしばらくは目安より遅い問題がまざるので、線が下がることがある。
    // 下がった理由が子どもにも見えるよう、グラフにしるしを付ける（はじめて控えた日＝スキルの記録が5問たまった日）
    var newDays = {}, firstBase = 1e9, bid, bn;
    for (bid in g.base) { bn = Array.isArray(g.base[bid]) ? keyNum(g.base[bid][2]) : NaN; if (bn < firstBase) firstBase = bn; }
    for (bid in g.base) { bn = Array.isArray(g.base[bid]) ? keyNum(g.base[bid][2]) : NaN; if (bn > firstBase && bn <= todayN) newDays[bn] = 1; }
    sp.newDays = Object.keys(newDays).map(Number).sort(function (p, q) { return p - q; });
    m.speed = sp;

    // ---- スキル
    var groups = [], gmap = {}, gains = [];
    var GR = (Lr.GROUPS || []);
    sm.skills.forEach(function (s) {
      var tk = tkOf(s.id), type = keyMs * tk;
      var it = { id: s.id, name: s.name, short: s.short || s.name, stars: s.stars | 0, n: s.n, acc: s.acc,
        sec: s.ms != null ? s.ms + type : null, targetSec: s.targetMs + type, ms: s.ms, targetMs: s.targetMs, gain: null };
      it.next = s.stars >= 3 ? { kind: 'max' } : s.ms == null || s.stars < 1 ? { kind: 'acc' }
        : s.stars === 1 ? { kind: 'to2', ms: Math.max(100, s.ms - s.targetMs) } : { kind: 'to3', ms: Math.max(100, s.ms - 0.7 * s.targetMs) };
      if (s.ms != null && s.n >= 5) {
        var b = beforeOf(g, s.id, todayN, s);
        if (b) {
          var bt = b.ms + (b.keyMs || keyMs) * tk, nt = it.sec;
          if (bt - nt >= 100 && (bt - nt) / bt >= 0.04) {
            it.gain = { before: bt, now: nt, days: b.days, rate: (bt - nt) / bt };
            gains.push({ id: s.id, name: it.short, before: bt, now: nt, days: b.days, rate: it.gain.rate });
          }
        }
      }
      var gi = gmap[s.group];
      if (!gi) {
        var def = null;
        for (var j = 0; j < GR.length; j++) if (GR[j].id === s.group) def = GR[j];
        gi = gmap[s.group] = { id: s.group, name: def ? def.name : '', items: [], order: def ? GR.indexOf(def) : 99 };
        groups.push(gi);
      }
      gi.items.push(it);
    });
    groups.sort(function (p, q) { return p.order - q.order; });
    gains.sort(function (p, q) { return q.rate - p.rate; });
    m.skills = groups;
    m.gains = gains.slice(0, 3);
    m.gainCount = gains.length;
    var sc = [0, 0, 0, 0];
    sm.skills.forEach(function (s) { sc[clamp(s.stars | 0, 0, 3)]++; });
    m.starCount = sc[1] + sc[2] * 2 + sc[3] * 3;
    m.skillCount = sm.skills.length;

    // ---- 表
    m.tables = buildTables(st, sm, grade, keyMs);

    // ---- うでだめし
    var defs = Lr.drillsFor ? Lr.drillsFor(grade) : (Lr.DRILLS || []).filter(function (d) { return d.grade === (grade >= 5 ? 5 : 2); });
    m.drills = sm.drills.map(function (d) {
      var def = null;
      defs.forEach(function (x) { if (x.id === d.id) def = x; });
      return { id: d.id, name: d.name, best: d.best, medal: d.medal, history: d.history, count: def ? def.n : 0, medalMs: def ? def.medal : null };
    });
    m.drillDone = m.drills.filter(function (d) { return d.best; }).length;

    // ---- にがて → こくふく
    //      summary().weak は「箱の低い順に12こ」だけなので、進んだ問題（箱3〜5）が見えない。
    //      子どもに見せたいのは進みぐあいなので、復習の一覧（契約外の st.srs）を自分で読む。読めなければ summary にもどる
    var weakAll = null;
    try {
      if (Array.isArray(st.srs) && Lr.problemFromKey && Lr.skill) {
        weakAll = [];
        st.srs.forEach(function (it) {
          if (!it || it.lt || typeof it.k !== 'string') return;
          var sd = Lr.skill(it.s);
          if (!sd || (sd.track != null && sd.track !== sm.grade)) return;
          var pr = Lr.problemFromKey(it.s, it.k, it.a);
          if (pr && pr.text) weakAll.push({ key: it.k, text: pr.text, box: clamp(it.b | 0, 0, 5), misses: it.m | 0 });
        });
      }
    } catch (e) { weakAll = null; }
    if (!weakAll) weakAll = sm.weak.map(function (x) { return { key: x.key, text: x.text, box: clamp(x.box | 0, 0, 5), misses: x.misses | 0 }; });
    weakAll.sort(function (p, q) { return (q.box - p.box) || (p.misses - q.misses); });   // こくふくに近い順
    m.weak = weakAll.filter(function (x) { return x.box < 3; });   // れんしゅう中（丸 0〜2）
    m.near = weakAll.filter(function (x) { return x.box >= 3; });  // おぼえてきた（丸 3〜5。日をあけて3回つづけて正解した）
    m.weakCount = weakAll.length;
    m.cleared = sm.cleared.slice().reverse().map(function (x) { return { key: x.key, text: x.text, date: x.date }; });
    m.clearedToday = sm.cleared.filter(function (x) { return x.date === key; }).length;

    // ---- みてみてカード
    var h = sm.highlight || { kind: 'none', text: '' }, sk = h.skill && Lr.skill ? Lr.skill(h.skill) : null, mm;
    var card = { kind: h.kind, text: h.text, skill: sk ? (sk.short || sk.name) : '' };
    if (h.kind === 'speed' && (mm = /([\d.]+)\D+\u2192\s*([\d.]+)/.exec(h.text))) { card.before = mm[1]; card.after = mm[2]; if (!card.skill) card.skill = h.text.split(' ')[0]; }
    else if (h.kind === 'speed') card.kind = 'count';
    if (h.kind === 'star') { mm = /\u2605(\d)/.exec(h.text); card.stars = mm ? +mm[1] : 1; if (!card.skill) card.skill = h.text.replace(/\s*\u2605\d.*$/, ''); }
    if (h.kind === 'cleared') card.text = h.text.replace(/\s*を\s*こくふく\s*$/, '');
    if (card.kind === 'count' && !(sm.today.n > 0)) card.kind = 'none';
    if (card.kind === 'none' || !card.kind) card.kind = sm.totals.n > 0 ? 'rest' : 'new';
    m.mite = card;
    return m;
  };

  // おうちの人ページ用：この7日間
  G.week = function (profile, now) {
    var Lr = L();
    now = nowOf(now);
    var m = G.model(profile, now), sm = m.sm, todayN = keyNum(m.dayKey), n = 0, ok = 0, days = 0, est = 0;
    sm.days.forEach(function (d) {
      var age = todayN - keyNum(d.date);
      if (age < 0 || age > 6) return;
      n += d.n; ok += d.ok; days++;
      if (d.avgMs) est += d.avgMs * d.n;
    });
    // 遊んだ時間：ゲームが sessions に長さを残していればそれ、無ければ「計算していた時間」の見積もり
    var from = now - 7 * DAY, logged = 0, withDur = 0, cnt = 0, rough = 0;
    (Array.isArray(profile.sessions) ? profile.sessions : []).forEach(function (s) {
      if (!isObj(s) || !(s.t >= from) || s.t > now + DAY) return;
      cnt++;
      var d = s.durMs > 0 ? s.durMs : s.playMs > 0 ? s.playMs : s.timeMs > 0 ? s.timeMs : s.dur > 0 ? (s.dur > 5000 ? s.dur : s.dur * 1000) : s.sec > 0 ? s.sec * 1000 : 0;
      if (d > 0) { withDur++; logged += d; } else if (s.avgMs > 0 && s.n > 0) rough += s.avgMs * s.n;
    });
    // 長さを残すゲームと残さないゲームがまざるときは、残っていない分だけ見積もりで足す（そのときは「およそ」と出す）
    var exact = cnt > 0 && withDur === cnt, ms = exact ? logged : withDur > 0 ? logged + rough : est;
    var slow = [];
    sm.skills.forEach(function (s) {
      if (s.ms == null || s.n < 5 || !(s.ms > s.targetMs)) return;
      var type = (sm.keyMs || 400) * tkOf(s.id);
      slow.push({ name: s.name, sec: s.ms + type, targetSec: s.targetMs + type, ratio: s.ms / s.targetMs, stars: s.stars });
    });
    slow.sort(function (a, b) { return b.ratio - a.ratio; });
    var cleared = sm.cleared.filter(function (c) { var a = todayN - keyNum(c.date); return a >= 0 && a <= 6; });
    return { n: n, ok: ok, acc: pct(ok, n), days: days, minutes: ms / 60000, exact: exact, perMin: ms > 0 ? n / (ms / 60000) : null,
      sessions: cnt, slow: slow.slice(0, 5), cleared: cleared, weakCount: m.weakCount, gains: m.gains, speed: m.speed, totals: m.totals, unit: m.unit, placing: !!sm.placing };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = G;
  if (typeof document === 'undefined') return;

  // ================================================================ ここから下は画面（DOM）
  var doc = document;

  var CSS = [
    '.gr{--u:var(--kg-u,1px);--gr-paper:#fff9ea;--gr-ink:#2b2f5a;--gr-soft:#70739a;--gr-line:#eadfc3;--gr-gold:#f2a007;--gr-blue:#2f6fe4;--gr-night:#1c2150;',
    'position:absolute;left:0;top:0;right:0;bottom:0;display:flex;padding:calc(var(--u)*14) calc(var(--u)*16) calc(var(--u)*14) calc(var(--u)*10);',
    'font-family:var(--kg-font,sans-serif);color:var(--gr-ink);line-height:1.3}',
    '.gr *{box-sizing:border-box}',
    '.gr-rail{flex:none;width:calc(var(--u)*184);display:flex;flex-direction:column;position:relative;z-index:2}',
    '.gr-name{flex:none;padding:calc(var(--u)*2) calc(var(--u)*8) calc(var(--u)*8);color:#fff;font-family:var(--kg-font-pop,inherit);font-size:calc(var(--u)*19.5);line-height:1.3;text-shadow:0 2px 0 rgba(8,10,48,.5);white-space:nowrap}',
    '.gr-name small{display:block;font-family:var(--kg-font,inherit);font-size:.85em;color:rgba(255,255,255,.8)}',
    '.gr-tabs{flex:1 1 0;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:calc(var(--u)*5)}',
    '.gr-tab{position:relative;flex:0 1 calc(var(--u)*76);min-height:64px;display:flex;align-items:center;gap:calc(var(--u)*10);margin:0 0 0 calc(var(--u)*12);padding:0 calc(var(--u)*8) 0 calc(var(--u)*12);',
    'border:0;border-radius:calc(var(--u)*18) 0 0 calc(var(--u)*18);background:var(--c);color:#fff;font:inherit;font-size:calc(var(--u)*21);text-align:left;white-space:nowrap;cursor:pointer;outline:none;-webkit-appearance:none;appearance:none;',
    'box-shadow:inset 0 2px 0 rgba(255,255,255,.35),inset calc(var(--u)*-10) 0 calc(var(--u)*12) calc(var(--u)*-8) rgba(10,12,50,.55);text-shadow:0 1px 0 rgba(0,0,0,.25);filter:saturate(.82) brightness(.9);',
    'transition:margin .14s cubic-bezier(.2,.9,.3,1.5),filter .14s}',
    '.gr-tab.kg-pressed{filter:brightness(1.15);transition:none}',
    '.gr-tab.gr-on{margin-left:0;margin-right:calc(var(--u)*-4);background:var(--gr-paper);color:var(--gr-ink);text-shadow:none;filter:none;box-shadow:inset 0 2px 0 #fff,inset calc(var(--u)*7) 0 0 var(--c)}',
    '.gr-tab i{flex:none;display:block;width:calc(var(--u)*30);height:calc(var(--u)*30)}',
    '.gr-tab canvas{display:block;width:100%;height:100%}',
    '.gr-back{flex:none;align-self:flex-start;margin:calc(var(--u)*8) 0 var(--kg-btn-depth,5px) calc(var(--u)*12);min-width:88px;min-height:64px}',
    '.gr-page{flex:1 1 0;min-width:0;position:relative;z-index:1;display:flex;flex-direction:column;border-radius:calc(var(--u)*26);overflow:hidden;background-color:var(--gr-paper);',
    'background-image:radial-gradient(rgba(190,160,90,.16) 1px,transparent 1.6px);background-size:calc(var(--u)*22) calc(var(--u)*22);',
    'box-shadow:0 calc(var(--u)*12) calc(var(--u)*32) rgba(5,6,30,.5),inset 0 0 0 calc(var(--u)*3) rgba(255,255,255,.75)}',
    '.gr-head{flex:none;display:flex;align-items:baseline;gap:calc(var(--u)*16);padding:calc(var(--u)*18) calc(var(--u)*30) calc(var(--u)*4)}',
    '.gr-head h2{margin:0;font-family:var(--kg-font-pop,inherit);font-weight:normal;font-size:calc(var(--u)*29);white-space:nowrap}',
    '.gr-head p{margin:0;min-width:0;font-size:calc(var(--u)*16);color:var(--gr-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.gr-body{flex:1 1 0;min-height:0;position:relative;margin:calc(var(--u)*8) calc(var(--u)*26) calc(var(--u)*22)}',
    '.gr-fill{position:absolute;left:0;top:0;right:0;bottom:0}',
    '.gr-in{animation:gr-in .2s ease-out both}',
    '@keyframes gr-in{from{opacity:0;transform:translateY(calc(var(--u)*10))}to{opacity:1;transform:none}}',
    '.gr-num{font-variant-numeric:tabular-nums}',
    '.gr-unit{font-size:.48em;margin-left:.12em}',
    '.gr-star{display:inline-block;width:1em;height:1em;background:#d9d2bd;-webkit-clip-path:polygon(50% 2%,62% 35%,98% 36%,69% 58%,80% 93%,50% 72%,20% 93%,31% 58%,2% 36%,38% 35%);clip-path:polygon(50% 2%,62% 35%,98% 36%,69% 58%,80% 93%,50% 72%,20% 93%,31% 58%,2% 36%,38% 35%)}',
    '.gr-star.gr-on{background:linear-gradient(160deg,#ffd84a,#f29a00)}',
    '.gr-empty{position:absolute;left:0;top:0;right:0;bottom:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*18);text-align:center;font-size:calc(var(--u)*24);color:var(--gr-soft)}',
    '.gr-empty canvas{width:calc(var(--u)*150);height:calc(var(--u)*150)}',
    '.gr-frac{display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;font-size:.72em;line-height:1.05;margin:0 .12em}',
    '.gr-frac i{font-style:normal;display:block;flex:none;padding:0 .15em}',
    '.gr-frac i+i{border-top:.11em solid currentColor;margin-top:.06em;padding-top:.04em}',
    '.gr-arrow{display:inline-block;position:relative;width:1.3em;height:.9em;vertical-align:middle;margin:0 .22em}',
    '.gr-arrow:before{content:"";position:absolute;left:0;right:.3em;top:50%;height:.2em;margin-top:-.1em;border-radius:.1em;background:currentColor}',
    '.gr-arrow:after{content:"";position:absolute;right:.08em;top:50%;width:.46em;height:.46em;margin-top:-.23em;border-top:.2em solid currentColor;border-right:.2em solid currentColor;transform:rotate(45deg);border-radius:.06em;box-sizing:border-box}',

    /* ---- みてみてカード */
    '.gr-mite{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*14)}',
    '.gr-card{position:relative;width:calc(var(--u)*700);max-width:calc(100% - var(--u)*24);min-height:calc(var(--u)*430);max-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:calc(var(--u)*26) calc(var(--u)*30) calc(var(--u)*24);border-radius:calc(var(--u)*30);text-align:center;',
    'background:linear-gradient(180deg,#ffffff,#fff3cf);box-shadow:0 0 0 calc(var(--u)*4) #f5c04a,0 0 0 calc(var(--u)*9) #fffdf5,0 0 0 calc(var(--u)*11) #ecd18d,0 calc(var(--u)*22) calc(var(--u)*30) rgba(130,90,0,.2)}',
    '.gr-card>canvas{position:absolute;left:0;top:0;width:100%;height:100%;border-radius:inherit;pointer-events:none}',
    '.gr-card>*{position:relative}',
    '.gr-card-date{font-size:calc(var(--u)*18);color:var(--gr-soft)}',
    '.gr-card-head{margin:calc(var(--u)*6) 0 calc(var(--u)*12);font-family:var(--kg-font-pop,inherit);font-size:calc(var(--u)*46);line-height:1.25;color:#e2620a;text-shadow:0 calc(var(--u)*2) 0 #fff}',
    '.gr-card-skill{display:inline-block;padding:.18em 1em .22em;border-radius:999px;font-size:calc(var(--u)*31);color:#fff;background:#2b2f5a}',
    '.gr-card-big{display:flex;align-items:baseline;justify-content:center;flex-wrap:wrap;margin:calc(var(--u)*6) 0 calc(var(--u)*4);font-size:calc(var(--u)*92);line-height:1.15;white-space:nowrap}',
    '.gr-card-big .gr-was{font-size:.56em;color:var(--gr-soft)}',
    '.gr-card-big .gr-arrow{font-size:.5em;color:#f2a007;align-self:center}',
    '.gr-card-big .gr-is{padding:0 .12em;background:linear-gradient(transparent 62%,#ffe07a 62%,#ffe07a 92%,transparent 92%)}',
    '.gr-card-big .gr-pre,.gr-card-big .gr-post{font-size:.34em;margin:0 .4em}',
    '.gr-card-big .gr-star{font-size:.95em;margin:0 .06em;align-self:center}',
    '.gr-card-big.gr-math{font-size:calc(var(--u)*66)}',
    '.gr-card-msg{font-size:calc(var(--u)*24);color:var(--gr-ink)}',
    '.gr-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:calc(var(--u)*10);margin-top:calc(var(--u)*14)}',
    '.gr-chip{padding:.28em .95em .32em;border-radius:999px;font-size:calc(var(--u)*22);background:#fff;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line);white-space:nowrap}',
    '.gr-chip b{font-weight:inherit;font-size:1.25em;margin-left:.3em}',
    '.gr-mite-foot{font-size:calc(var(--u)*19);color:var(--gr-soft)}',

    /* ---- きろく */
    '.gr-log{display:flex;flex-direction:column;gap:calc(var(--u)*12)}',
    '.gr-tiles{flex:none;display:flex;gap:calc(var(--u)*12)}',
    '.gr-tgroup{flex:2 1 0;display:flex;flex-direction:column;gap:calc(var(--u)*6);min-width:0}',
    '.gr-tgroup.gr-w3{flex:3 1 0}',
    '.gr-tgroup>span{font-size:calc(var(--u)*18);color:var(--gr-soft);padding-left:calc(var(--u)*4)}',
    '.gr-tgroup>div{display:flex;gap:calc(var(--u)*8)}',
    '.gr-tile{flex:1 1 0;min-width:0;padding:calc(var(--u)*8) calc(var(--u)*6) calc(var(--u)*10);border-radius:calc(var(--u)*18);background:#fff;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line);text-align:center;white-space:nowrap}',
    '.gr-tile span{display:block;font-size:calc(var(--u)*16);color:var(--gr-soft)}',
    '.gr-tile b{display:block;font-weight:inherit;font-size:calc(var(--u)*40);line-height:1.15}',
    '.gr-tile.gr-hot{background:linear-gradient(180deg,#fff,#fff0c4);box-shadow:inset 0 0 0 calc(var(--u)*2) #f5c04a}',
    '.gr-cal{flex:1 1 0;min-height:0;display:flex;flex-direction:column;padding:calc(var(--u)*10) calc(var(--u)*14) calc(var(--u)*12);border-radius:calc(var(--u)*20);background:#fff;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line)}',
    '.gr-cal-top{flex:none;display:flex;align-items:baseline;justify-content:space-between;gap:1em;font-size:calc(var(--u)*18);white-space:nowrap}',
    '.gr-cal-top span{font-size:.85em;color:var(--gr-soft)}',
    '.gr-cal-grid{flex:1 1 0;min-height:0;display:grid;grid-template-columns:repeat(7,1fr);grid-template-rows:calc(var(--u)*26) repeat(5,1fr);gap:calc(var(--u)*4);margin-top:calc(var(--u)*4)}',
    '.gr-cal-wd{align-self:center;text-align:center;font-size:calc(var(--u)*16);color:var(--gr-soft)}',
    '.gr-day{position:relative;min-height:0;border-radius:calc(var(--u)*12);background:#f7f1df}',
    '.gr-day.gr-future{background:transparent;box-shadow:inset 0 0 0 calc(var(--u)*1.5) #f1e9d3}',
    '.gr-day.gr-pre{background:transparent}',
    '.gr-day.gr-pre em{color:#d8d0b8}',
    '.gr-day.gr-played{background:#fff3c9}',
    '.gr-day.gr-today{box-shadow:inset 0 0 0 calc(var(--u)*3) #2b2f5a}',
    '.gr-day em{position:absolute;left:calc(var(--u)*7);top:calc(var(--u)*3);font-style:normal;font-size:calc(var(--u)*15.5);color:var(--gr-soft)}',
    '.gr-day.gr-future em{color:#cfc6ad}',
    '.gr-day .gr-star{position:absolute;left:50%;top:54%;transform:translate(-50%,-50%)}',
    '.gr-day u{position:absolute;right:calc(var(--u)*7);bottom:calc(var(--u)*2);text-decoration:none;font-size:calc(var(--u)*16);color:#8a6a1c}',
    '.gr-day u small{font-size:.72em;margin-left:.1em}',

    /* ---- はやさ */
    '.gr-speed{display:flex;flex-direction:column;gap:calc(var(--u)*10)}',
    '.gr-sp-top{flex:none;display:flex;align-items:center;gap:calc(var(--u)*18);white-space:nowrap}',
    '.gr-sp-hero{display:flex;align-items:baseline;gap:calc(var(--u)*8);font-size:calc(var(--u)*50);line-height:1.1}',
    '.gr-sp-hero span{font-size:.36em;color:var(--gr-soft)}',
    '.gr-sp-hero .gr-arrow{font-size:.5em;color:#f2a007;align-self:center}',
    '.gr-sp-hero .gr-was{font-size:.7em;color:var(--gr-soft)}',
    '.gr-sp-hero.gr-grew{font-size:calc(var(--u)*44)}',
    '.gr-speed.gr-has-gains .gr-sp-hero{font-size:calc(var(--u)*40)}',
    '.gr-sp-note{flex:1 1 0;min-width:0;font-size:calc(var(--u)*16);line-height:1.3;color:var(--gr-soft);white-space:normal;word-break:keep-all}',
    '.gr-chart{flex:1 1 0;min-height:calc(var(--u)*150);position:relative;border-radius:calc(var(--u)*20);background:#fff;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line);overflow:hidden}',
    '.gr-chart canvas{position:absolute;left:0;top:0;width:100%;height:100%}',
    '.gr-gains{flex:none}',
    '.gr-gains>span{display:block;font-size:calc(var(--u)*18);color:var(--gr-soft);margin-bottom:calc(var(--u)*6)}',
    '.gr-gains>span b{font-weight:inherit;font-size:1.5em;line-height:1;color:#e2620a;margin:0 .1em 0 .5em}',
    '.gr-gains>span small{font-size:.85em;margin-left:1em}',
    '.gr-plus{display:inline-block;position:relative;width:1em;height:1em;margin-right:.2em;border-radius:50%;background:#2fa87a;vertical-align:-.12em}',
    '.gr-plus:before,.gr-plus:after{content:"";position:absolute;left:50%;top:50%;width:.56em;height:.16em;margin:-.08em 0 0 -.28em;border-radius:.08em;background:#fff}',
    '.gr-plus:after{transform:rotate(90deg)}',
    '.gr-gains>div{display:flex;gap:calc(var(--u)*10)}',
    '.gr-gain{flex:1 1 0;min-width:0;padding:calc(var(--u)*8) calc(var(--u)*12) calc(var(--u)*10);border-radius:calc(var(--u)*18);background:linear-gradient(180deg,#fff,#fff3cf);box-shadow:inset 0 0 0 calc(var(--u)*2) #f5c04a;white-space:nowrap;overflow:hidden}',
    '.gr-gain b{display:block;font-weight:inherit;font-size:calc(var(--u)*20);overflow:hidden;text-overflow:ellipsis}',
    '.gr-gain div{display:flex;align-items:baseline;font-size:calc(var(--u)*36);line-height:1.2}',
    '.gr-gain div .gr-was{font-size:.68em;color:var(--gr-soft)}',
    '.gr-gain div .gr-arrow{font-size:.52em;color:#f2a007;align-self:center}',
    '.gr-gain small{display:block;font-size:calc(var(--u)*14);color:var(--gr-soft)}',
    '.gr-gain-none{padding:calc(var(--u)*14);border-radius:calc(var(--u)*18);background:#fff;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line);font-size:calc(var(--u)*18);color:var(--gr-soft);text-align:center}',

    /* ---- スキル */
    '.gr-list{position:absolute;left:0;top:0;right:calc(var(--u)*-12);bottom:0;padding-right:calc(var(--u)*12)}',
    '.gr-legend{font-size:calc(var(--u)*15);color:var(--gr-soft);margin-bottom:calc(var(--u)*4)}',
    '.gr-ghead{display:flex;align-items:center;gap:.6em;margin:calc(var(--u)*12) 0 calc(var(--u)*6);font-size:calc(var(--u)*19)}',
    '.gr-ghead:first-child{margin-top:0}',
    '.gr-ghead:after{content:"";flex:1;height:calc(var(--u)*2);background:var(--gr-line)}',
    '.gr-sgrid{display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--u)*8)}',
    '.gr-sk{min-width:0;padding:calc(var(--u)*9) calc(var(--u)*13) calc(var(--u)*10);border-radius:calc(var(--u)*16);background:#fff;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line)}',
    '.gr-sk-a{display:flex;align-items:flex-start;gap:calc(var(--u)*8)}',
    '.gr-sk-a b{flex:1 1 0;min-width:0;font-weight:inherit;font-size:calc(var(--u)*19);line-height:1.25}',
    '.gr-sk-a .gr-stars{flex:none;font-size:calc(var(--u)*23);line-height:1;display:flex;gap:calc(var(--u)*1)}',
    '.gr-sk-b{display:flex;align-items:baseline;gap:calc(var(--u)*8);margin-top:calc(var(--u)*2);white-space:nowrap}',
    '.gr-sk-b strong{flex:none;font-weight:inherit;font-size:calc(var(--u)*27);line-height:1.15}',
    '.gr-sk-b small{flex:1 1 0;min-width:0;font-size:calc(var(--u)*14.5);color:var(--gr-soft);overflow:hidden;text-overflow:ellipsis;text-align:right}',
    '.gr-sk-b small.gr-good{color:#b06a00}',
    '.gr-meter{position:relative;height:calc(var(--u)*8);margin-top:calc(var(--u)*5);border-radius:999px;background:#e9eefc}',
    '.gr-meter i{position:absolute;left:0;top:0;bottom:0;border-radius:999px;background:var(--gr-blue)}',
    '.gr-meter.gr-done{background:#ffe9ad}',
    '.gr-meter.gr-done i{background:var(--gr-gold)}',
    '.gr-up{display:inline-block;width:0;height:0;margin-right:.3em;border-left:.36em solid transparent;border-right:.36em solid transparent;border-bottom:.56em solid #f2a007;vertical-align:.05em}',

    /* ---- 九九の星空 */
    '.gr-table{display:flex;gap:calc(var(--u)*16)}',
    '.gr-sky{flex:none;position:relative;height:100%;border-radius:calc(var(--u)*22);background:radial-gradient(120% 90% at 30% 10%,#2c2f73 0%,#1c2150 55%,#141840 100%);padding:calc(var(--u)*10);box-shadow:inset 0 0 0 calc(var(--u)*2) rgba(255,255,255,.12)}',
    '.gr-grid{display:grid;width:100%;height:100%;grid-template-columns:repeat(10,1fr);grid-template-rows:repeat(10,1fr);gap:calc(var(--u)*3)}',
    '.gr-hd{display:flex;align-items:center;justify-content:center;font-size:calc(var(--u)*19);color:rgba(255,255,255,.75)}',
    '.gr-hd.gr-x{font-size:calc(var(--u)*17);color:rgba(255,255,255,.45)}',
    '.gr-cell{position:relative;min-width:0;min-height:0;display:flex;align-items:center;justify-content:center;border:0;padding:0;margin:0;border-radius:calc(var(--u)*9);font:inherit;font-size:calc(var(--u)*19);cursor:pointer;outline:none;-webkit-appearance:none;appearance:none;color:#2a1c00;background:var(--lv)}',
    '.gr-cell.gr-l0{background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 calc(var(--u)*1.5) rgba(255,255,255,.13);color:rgba(255,255,255,.3)}',
    '.gr-l1{--lv:#5863c6}.gr-l2{--lv:#49b1e4}.gr-l3{--lv:#ffe68c}.gr-l4{--lv:linear-gradient(170deg,#ffd84a,#ffab00)}',
    '.gr-cell.gr-l1{color:#eef0ff}.gr-cell.gr-l2{color:#06243f}.gr-cell.gr-l3,.gr-cell.gr-l4{color:#3a2400}',
    '.gr-cell.gr-l4{box-shadow:0 0 calc(var(--u)*10) rgba(255,200,60,.9),inset 0 calc(var(--u)*2) 0 rgba(255,255,255,.55)}',
    '.gr-cell.gr-l4:after,.gr-key i.gr-l4:after{content:"";position:absolute;right:calc(var(--u)*-4);top:calc(var(--u)*-5);width:calc(var(--u)*17);height:calc(var(--u)*17);background:#fff;-webkit-clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%);clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%)}',
    '.gr-cell.gr-sel{outline:calc(var(--u)*3) solid #fff;outline-offset:calc(var(--u)*1);z-index:1}',
    '.gr-cell.kg-pressed{transform:scale(.9)}',
    '.gr-side{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:calc(var(--u)*10)}',
    '.gr-subtabs{flex:none;display:flex;flex-wrap:wrap;gap:calc(var(--u)*6)}',
    '.gr-sub{flex:1 1 40%;min-height:64px;min-width:88px;padding:0 calc(var(--u)*10);border:0;border-radius:calc(var(--u)*14);font:inherit;font-size:calc(var(--u)*18);color:var(--gr-ink);background:#fff;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line);cursor:pointer;outline:none;-webkit-appearance:none;appearance:none;white-space:nowrap}',
    '.gr-sub.gr-on{color:#fff;background:var(--gr-ink);box-shadow:none}',
    '.gr-sub.kg-pressed{transform:scale(.95)}',
    '.gr-goldbox{flex:none;padding:calc(var(--u)*10) calc(var(--u)*14);border-radius:calc(var(--u)*18);background:linear-gradient(180deg,#fff,#fff0c4);box-shadow:inset 0 0 0 calc(var(--u)*2) #f5c04a;white-space:nowrap}',
    '.gr-goldbox span{display:block;font-size:calc(var(--u)*16);color:var(--gr-soft)}',
    '.gr-goldbox b{display:block;font-weight:inherit;font-size:calc(var(--u)*42);line-height:1.15}',
    '.gr-goldbox b small{font-size:.5em;color:var(--gr-soft)}',
    '.gr-goldbox em{display:flex;align-items:center;gap:calc(var(--u)*7);margin-top:calc(var(--u)*6);font-style:normal;font-size:calc(var(--u)*16);color:#8a5a00}',
    '.gr-goldbox em i{flex:none;position:relative;width:calc(var(--u)*18);height:calc(var(--u)*18);border-radius:calc(var(--u)*5);background:var(--lv)}',
    '.gr-goldbox em b{display:inline;font-size:1.3em;line-height:1}',
    '.gr-bar{height:calc(var(--u)*10);margin-top:calc(var(--u)*6);border-radius:999px;background:#ffe9ad;overflow:hidden}',
    '.gr-bar i{display:block;height:100%;border-radius:999px;background:var(--gr-gold)}',
    '.gr-key{flex:none;display:flex;flex-direction:column;gap:calc(var(--u)*5);font-size:calc(var(--u)*16)}',
    '.gr-key div{display:flex;align-items:center;gap:calc(var(--u)*9);white-space:nowrap}',
    '.gr-key i{flex:none;position:relative;width:calc(var(--u)*24);height:calc(var(--u)*24);border-radius:calc(var(--u)*6);background:var(--lv);box-shadow:0 0 0 calc(var(--u)*3) var(--gr-night)}',
    '.gr-key i.gr-l0{background:#3a3f72}',
    '.gr-detail{flex:1 1 0;min-height:calc(var(--u)*84);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:calc(var(--u)*8);border-radius:calc(var(--u)*18);background:#fff;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line);text-align:center;overflow:hidden}',
    '.gr-detail b{font-weight:inherit;font-size:calc(var(--u)*34);line-height:1.2;white-space:nowrap}',
    '.gr-detail b.gr-long{font-size:calc(var(--u)*25)}.gr-detail b.gr-vlong{font-size:calc(var(--u)*19)}',
    '.gr-detail span{font-size:calc(var(--u)*19);white-space:nowrap}',
    '.gr-detail small{font-size:calc(var(--u)*15);color:var(--gr-soft)}',
    '.gr-detail em{font-style:normal;font-size:calc(var(--u)*15);color:#b06a00;margin-bottom:calc(var(--u)*4)}',
    '.gr-items{display:grid;width:100%;height:100%;grid-template-columns:repeat(var(--cols,4),1fr);grid-auto-rows:1fr;gap:calc(var(--u)*5)}',
    '.gr-items .gr-cell{flex-direction:column;font-size:calc(var(--u)*21);line-height:1.2;border-radius:calc(var(--u)*11)}',
    '.gr-items .gr-cell small{font-size:.78em;opacity:.8}',

    /* ---- うでだめし */
    '.gr-dgrid{display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--u)*10)}',
    '.gr-dr{min-width:0;display:flex;flex-direction:column;padding:calc(var(--u)*10) calc(var(--u)*14) calc(var(--u)*10);border-radius:calc(var(--u)*18);background:#fff;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line)}',
    '.gr-dr.gr-none{background:rgba(255,255,255,.55)}',
    '.gr-dr-a{display:flex;align-items:center;gap:calc(var(--u)*10);white-space:nowrap}',
    '.gr-dr-a b{flex:1 1 0;min-width:0;font-weight:inherit;font-size:calc(var(--u)*20);overflow:hidden;text-overflow:ellipsis}',
    '.gr-medal{flex:none;position:relative;width:calc(var(--u)*38);height:calc(var(--u)*38);border-radius:50%;background:var(--m1);box-shadow:inset 0 0 0 calc(var(--u)*4) var(--m2),0 calc(var(--u)*2) 0 var(--m3)}',
    '.gr-medal:after{content:"";position:absolute;left:24%;top:24%;width:52%;height:52%;background:var(--m3);-webkit-clip-path:polygon(50% 2%,62% 35%,98% 36%,69% 58%,80% 93%,50% 72%,20% 93%,31% 58%,2% 36%,38% 35%);clip-path:polygon(50% 2%,62% 35%,98% 36%,69% 58%,80% 93%,50% 72%,20% 93%,31% 58%,2% 36%,38% 35%)}',
    '.gr-medal.gr-gold{--m1:#ffd84a;--m2:#f5b301;--m3:#b97a00}',
    '.gr-medal.gr-silver{--m1:#e6ebf5;--m2:#b8c2d6;--m3:#7c879f}',
    '.gr-medal.gr-bronze{--m1:#f0b98a;--m2:#d58a4f;--m3:#93521f}',
    '.gr-medal.gr-no{background:transparent;box-shadow:inset 0 0 0 calc(var(--u)*3) #e2d9c0}',
    '.gr-medal.gr-no:after{display:none}',
    '.gr-dr-b{display:flex;align-items:baseline;gap:calc(var(--u)*10);white-space:nowrap}',
    '.gr-dr-b strong{font-weight:inherit;font-size:calc(var(--u)*34);line-height:1.2}',
    '.gr-dr-b small{font-size:calc(var(--u)*15);color:var(--gr-soft)}',
    '.gr-dr-b small:last-child{flex:1 1 0;min-width:0;text-align:right}',
    '.gr-dr-g{align-self:flex-start;margin-top:calc(var(--u)*2);padding:.1em .8em .15em;border-radius:999px;font-size:calc(var(--u)*15.5);color:#7a4a00;background:#ffe9ad;white-space:nowrap}',
    '.gr-dr-c{position:relative;height:calc(var(--u)*112);margin-top:calc(var(--u)*4)}',
    '.gr-dr-c canvas{position:absolute;left:0;top:0;width:100%;height:100%}',
    '.gr-dr-n{font-size:calc(var(--u)*16);color:var(--gr-soft)}',
    '.gr-note{margin:0 0 calc(var(--u)*10);font-size:calc(var(--u)*16);color:var(--gr-soft)}',

    /* ---- にがて → こくふく */
    '.gr-weak{display:flex;flex-direction:column;gap:calc(var(--u)*8)}',
    '.gr-wcols{flex:1 1 0;min-height:0;display:flex;align-items:stretch;gap:calc(var(--u)*4)}',
    '.gr-wcols>.gr-arrow{flex:none;align-self:flex-start;margin:calc(var(--u)*20) 0 0;font-size:calc(var(--u)*17);color:#f2a007}',
    '.gr-wcol{flex:1 1 0;min-width:0;display:flex;flex-direction:column;border-radius:calc(var(--u)*18);background:rgba(255,255,255,.7);box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line);overflow:hidden}',
    '.gr-wh{flex:none;display:flex;align-items:baseline;justify-content:center;gap:.4em;padding:calc(var(--u)*6) calc(var(--u)*8) calc(var(--u)*7);font-size:calc(var(--u)*19);white-space:nowrap;color:#fff;background:var(--wc)}',
    '.gr-wh b{font-weight:inherit;font-size:1.75em;line-height:1.05}',
    '.gr-wc1{--wc:#7b83b8}.gr-wc2{--wc:#3f82ee}.gr-wc3{--wc:#f2a007}',
    '.gr-wc3{background:linear-gradient(180deg,#fffdf4,#fff1c9);box-shadow:inset 0 0 0 calc(var(--u)*2) #f5c04a}',
    '.gr-wlist{flex:1 1 0;min-height:0;padding:calc(var(--u)*7)}',
    '.gr-witem{display:flex;align-items:center;gap:calc(var(--u)*5);min-height:calc(var(--u)*48);margin-bottom:calc(var(--u)*6);padding:calc(var(--u)*4) calc(var(--u)*9);border-radius:calc(var(--u)*14);background:#fff;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--gr-line);white-space:nowrap}',
    '.gr-witem b{flex:1 1 0;min-width:0;font-weight:inherit;font-size:calc(var(--u)*22);overflow:hidden;text-overflow:ellipsis}',
    '.gr-witem b.gr-long{font-size:calc(var(--u)*17.5)}',
    '.gr-witem b.gr-vlong{font-size:calc(var(--u)*14.5);white-space:normal;line-height:1.2;word-break:keep-all;overflow-wrap:anywhere}',
    '.gr-witem small{flex:none;font-size:calc(var(--u)*14);color:var(--gr-soft)}',
    '.gr-witem em{flex:none;font-style:normal;padding:.15em .55em .2em;border-radius:999px;font-size:calc(var(--u)*13);color:#7a4a00;background:#ffe08a}',
    '.gr-pips{flex:none;display:flex;gap:calc(var(--u)*3)}',
    '.gr-pips i{width:calc(var(--u)*11);height:calc(var(--u)*11);border-radius:50%;background:#e6e0cf}',
    '.gr-pips i.gr-on{background:var(--gr-gold)}',
    '.gr-witem.gr-cl{background:linear-gradient(180deg,#fff,#fff3cf);box-shadow:inset 0 0 0 calc(var(--u)*2) #f5c04a}',
    '.gr-witem .gr-star{flex:none;font-size:calc(var(--u)*22)}',
    '.gr-wnone canvas{display:block;width:calc(var(--u)*96);height:calc(var(--u)*96);margin:0 auto calc(var(--u)*8)}',
    '.gr-wnone{padding:calc(var(--u)*20) calc(var(--u)*8);text-align:center;font-size:calc(var(--u)*17);line-height:1.4;color:var(--gr-soft);word-break:keep-all}'
  ].join('');

  function injectCss() {
    if (doc.getElementById('kg-growth-css')) return;
    var s = doc.createElement('style');
    s.id = 'kg-growth-css';
    s.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(s);
  }

  function h(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  function star(on) { return h('i', 'gr-star' + (on ? ' gr-on' : '')); }
  function arrow() { return h('i', 'gr-arrow'); }
  // 数字＋小さな単位
  function withUnit(numText, unit, cls) { var s = h('span', 'gr-num' + (cls ? ' ' + cls : ''), numText); s.appendChild(h('span', 'gr-unit', unit)); return s; }
  // 式の文字列（'2/3 + 1/4（小数で）'）を、分数だけ上下に積んで入れる
  function mathInto(el, text) {
    String(text).split(/(\d+\/\d+)/).forEach(function (part) {
      var m = /^(\d+)\/(\d+)$/.exec(part);
      if (!m) { if (part) el.appendChild(doc.createTextNode(part)); return; }
      var f = h('span', 'gr-frac');
      add(f, h('i', '', m[1]), h('i', '', m[2]));
      el.appendChild(f);
    });
    return el;
  }
  // 長い式は字を小さくして、切らずに見せる（全角は 2 文字ぶんに数える）
  function longCls(text) {
    var n = 0, t = String(text), i;
    for (i = 0; i < t.length; i++) n += t.charCodeAt(i) > 0x2e7f ? 2 : 1;
    return n > 11 ? 'gr-vlong' : n > 7 ? 'gr-long' : '';
  }
  function dateText(key, kanji, withWd) {
    var p = keyParts(key);
    if (!p) return '';
    var s = p.m + '月' + p.d + '日';
    if (withWd) s += '（' + tx('wd', kanji)[(new Date(p.y, p.m - 1, p.d).getDay() + 6) % 7] + '）';
    return s;
  }
  function onTap(el, fn) {
    if (KG.Platform && KG.Platform.onTap) return KG.Platform.onTap(el, fn, { sound: false });
    el.addEventListener('pointerdown', fn);
    return function () { el.removeEventListener('pointerdown', fn); };
  }

  // ---------------------------------------------------------------- Canvas の道具
  function prep(canvas) {
    var r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width)), hh = Math.max(1, Math.round(r.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); }
    var c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, hh);
    return { c: c, w: w, h: hh };
  }
  function unitPx(el) {
    var v = parseFloat(getComputedStyle(el).getPropertyValue('--kg-u'));
    return v > 0 ? v : 1;
  }
  var FONT = "'KG Round','Hiragino Maru Gothic ProN',sans-serif";
  function starPath(c, x, y, R, r, rot) {
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = (rot || 0) - Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R;
      if (i) c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.closePath();
  }
  function softStar(c, x, y, R, color, rot) {
    c.fillStyle = color; c.strokeStyle = color; c.lineJoin = 'round'; c.lineWidth = R * 0.28;
    starPath(c, x, y, R * 0.88, R * 0.44, rot);
    c.fill(); c.stroke();
  }
  function rr(c, x, y, w, hh, r) {
    r = Math.min(r, w / 2, hh / 2);
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + hh - r); c.quadraticCurveTo(x + w, y + hh, x + w - r, y + hh);
    c.lineTo(x + r, y + hh); c.quadraticCurveTo(x, y + hh, x, y + hh - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  // タブの小さな絵
  var ICONS = {
    mite: function (c, s) { softStar(c, s / 2, s / 2 + s * 0.02, s * 0.5, '#fff'); },
    log: function (c, s) {
      c.fillStyle = '#fff'; rr(c, s * 0.12, s * 0.18, s * 0.76, s * 0.7, s * 0.12); c.fill();
      c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(s * 0.12, s * 0.36, s * 0.76, s * 0.05);
      for (var i = 0; i < 6; i++) { c.beginPath(); c.arc(s * (0.3 + (i % 3) * 0.2), s * (0.56 + Math.floor(i / 3) * 0.18), s * 0.05, 0, 7); c.fill(); }
      c.fillStyle = '#fff'; rr(c, s * 0.28, s * 0.08, s * 0.08, s * 0.2, s * 0.04); c.fill(); rr(c, s * 0.64, s * 0.08, s * 0.08, s * 0.2, s * 0.04); c.fill();
    },
    speed: function (c, s) {
      c.strokeStyle = '#fff'; c.lineWidth = s * 0.12; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(s * 0.12, s * 0.78); c.lineTo(s * 0.38, s * 0.52); c.lineTo(s * 0.56, s * 0.64); c.lineTo(s * 0.86, s * 0.26); c.stroke();
      c.beginPath(); c.moveTo(s * 0.62, s * 0.22); c.lineTo(s * 0.88, s * 0.22); c.lineTo(s * 0.88, s * 0.48); c.stroke();
    },
    skill: function (c, s) {
      // メダル：リボンと、星の入った丸
      c.fillStyle = 'rgba(255,255,255,.7)';
      c.beginPath(); c.moveTo(s * 0.26, s * 0.06); c.lineTo(s * 0.46, s * 0.06); c.lineTo(s * 0.56, s * 0.4); c.lineTo(s * 0.4, s * 0.46); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(s * 0.74, s * 0.06); c.lineTo(s * 0.54, s * 0.06); c.lineTo(s * 0.44, s * 0.4); c.lineTo(s * 0.6, s * 0.46); c.closePath(); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(s * 0.5, s * 0.62, s * 0.3, 0, 7); c.fill();
      c.save(); c.globalCompositeOperation = 'destination-out'; softStar(c, s * 0.5, s * 0.63, s * 0.2, '#000'); c.restore();
    },
    table: function (c, s) {
      c.fillStyle = '#fff';
      for (var i = 0; i < 9; i++) { c.globalAlpha = [1, 0.55, 1, 0.55, 1, 1, 1, 0.55, 0.55][i]; rr(c, s * (0.12 + (i % 3) * 0.27), s * (0.12 + Math.floor(i / 3) * 0.27), s * 0.22, s * 0.22, s * 0.05); c.fill(); }
      c.globalAlpha = 1;
    },
    drill: function (c, s) {
      c.strokeStyle = '#fff'; c.lineWidth = s * 0.11; c.lineCap = 'round';
      c.beginPath(); c.arc(s / 2, s * 0.56, s * 0.32, 0, 7); c.stroke();
      c.beginPath(); c.moveTo(s / 2, s * 0.56); c.lineTo(s * 0.5, s * 0.38); c.moveTo(s / 2, s * 0.56); c.lineTo(s * 0.63, s * 0.6); c.stroke();
      c.beginPath(); c.moveTo(s * 0.4, s * 0.1); c.lineTo(s * 0.6, s * 0.1); c.stroke();
    },
    weak: function (c, s) {
      // ふたば（にがては、これから のびる め）
      c.strokeStyle = '#fff'; c.lineWidth = s * 0.1; c.lineCap = 'round';
      c.beginPath(); c.moveTo(s * 0.5, s * 0.9); c.lineTo(s * 0.5, s * 0.5); c.stroke();
      c.fillStyle = '#fff';
      c.beginPath(); c.moveTo(s * 0.5, s * 0.54); c.quadraticCurveTo(s * 0.14, s * 0.6, s * 0.1, s * 0.22); c.quadraticCurveTo(s * 0.46, s * 0.18, s * 0.5, s * 0.54); c.fill();
      c.beginPath(); c.moveTo(s * 0.5, s * 0.46); c.quadraticCurveTo(s * 0.56, s * 0.1, s * 0.92, s * 0.14); c.quadraticCurveTo(s * 0.9, s * 0.5, s * 0.5, s * 0.46); c.fill();
    }
  };
  function drawIcon(canvas, id, color) {
    var s = 60;
    canvas.width = canvas.height = s;
    var c = canvas.getContext('2d');
    if (color) {
      // 選んだタブ（紙の色の地）では、色のついた丸の上に白で描く
      c.fillStyle = color; c.beginPath(); c.arc(s / 2, s / 2, s / 2, 0, 7); c.fill();
      c.translate(s * 0.14, s * 0.14); c.scale(0.72, 0.72);
    }
    ICONS[id](c, s);
  }

  var TABS = [
    { id: 'mite', t: 'tabMite', h: 'hMite', c: '#f0a81e' },
    { id: 'log', t: 'tabLog', h: 'hLog', c: '#2fa87a' },
    { id: 'speed', t: 'tabSpeed', h: 'hSpeed', c: '#3f82ee' },
    { id: 'skill', t: 'tabSkill', h: 'hSkill', c: '#8a63e6' },
    { id: 'table', t: 'tabTable', h: 'hTable', c: '#e8793a' },
    { id: 'drill', t: 'tabDrill', h: 'hDrill', c: '#e25f86' },
    { id: 'weak', t: 'tabWeak', h: 'hWeak', c: '#2aa5bd' }
  ];
  G.TABS = TABS.map(function (t) { return t.id; });

  // ================================================================ 各ページ
  // どれも build(body, m, ctx) → 後から描く関数（大きさが決まってから Canvas を描く）か null

  function emptyBox(body, text) {
    var box = h('div', 'gr-empty'), cv = h('canvas');
    add(body, add(box, cv, h('div', '', text)));
    return function () {
      var p = prep(cv), c = p.c, s = p.w;
      c.globalAlpha = 0.9;
      softStar(c, s * 0.5, s * 0.52, s * 0.42, '#f6cf66');
      c.fillStyle = '#7a5200';
      c.beginPath(); c.arc(s * 0.41, s * 0.5, s * 0.035, 0, 7); c.arc(s * 0.59, s * 0.5, s * 0.035, 0, 7); c.fill();
      c.strokeStyle = '#7a5200'; c.lineWidth = s * 0.028; c.lineCap = 'round';
      c.beginPath(); c.arc(s * 0.5, s * 0.55, s * 0.07, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    };
  }

  var PAGES = {};

  PAGES.mite = function (body, m) {
    var k = m.kanji, card = m.mite, wrap = h('div', 'gr-fill gr-mite'), el = h('div', 'gr-card'), cv = h('canvas');
    var q = tx('q', k), big = h('div', 'gr-card-big'), chips = h('div', 'gr-chips');
    var head = { speed: 'mSpeed', star: 'mStar', cleared: 'mCleared', count: 'mCount', rest: 'mRest', 'new': 'mNew' }[card.kind];
    var good = card.kind === 'speed' || card.kind === 'star' || card.kind === 'cleared';
    add(el, cv, h('div', 'gr-card-date', dateText(m.dayKey, k, true) + '　' + m.name), h('div', 'gr-card-head', tx(head, k)));
    function chip(label, val, unit) { var c = h('span', 'gr-chip', label); add(c, h('b', 'gr-num', val)); if (unit) c.appendChild(doc.createTextNode(unit)); chips.appendChild(c); }
    if (card.kind === 'speed') {
      add(el, h('div', 'gr-card-skill', card.skill));
      add(big, withUnit(card.before, m.unit, 'gr-was'), arrow(), withUnit(card.after, m.unit, 'gr-is'));
      el.appendChild(big);
    } else if (card.kind === 'star') {
      add(el, h('div', 'gr-card-skill', card.skill));
      for (var i = 0; i < 3; i++) big.appendChild(star(i < card.stars));
      el.appendChild(big);
    } else if (card.kind === 'cleared') {
      big.className += ' gr-math';
      mathInto(big, card.text);
      add(el, big, h('div', 'gr-card-msg', tx('mCleared2', k).replace(/^を\s*/, '') + '！'));
    } else if (card.kind === 'count') {
      add(big, h('span', 'gr-pre', tx('mCountA', k)), withUnit(comma(m.today.n), q), h('span', 'gr-post', tx('mCountB', k)));
      el.appendChild(big);
    } else if (card.kind === 'rest') {
      add(big, h('span', 'gr-pre', tx('mRestA', k)), withUnit(comma(m.totals.n), q), h('span', 'gr-post', tx('mRestB', k)));
      el.appendChild(big);
    } else {
      add(el, h('div', 'gr-card-msg', tx('mNewA', k)));
    }
    if (m.today.n > 0) {
      if (card.kind !== 'count') chip(tx('today', k), comma(m.today.n), q);
      if (m.today.acc != null && m.today.n >= 5) chip(tx('chipAcc', k), m.today.acc, '%');
      if (m.clearedToday > 0 && card.kind !== 'cleared') chip(tx('chipCleared', k), m.clearedToday, tx('ko', k));
    } else if (card.kind === 'rest') chip(tx('chipDays', k), m.totals.days, tx('days', k));
    if (chips.firstChild) el.appendChild(chips);
    add(wrap, el, good ? h('div', 'gr-mite-foot', tx('mShow', k)) : null);
    body.appendChild(wrap);
    return function () {
      // カードの飾り：よい知らせのときだけ、後光と星をちらす
      var p = prep(cv), c = p.c, w = p.w, hh = p.h, i;
      if (!good) {
        c.globalAlpha = 0.5;
        softStar(c, w * 0.09, hh * 0.16, w * 0.028, '#f6d57a', 0.3); softStar(c, w * 0.91, hh * 0.84, w * 0.028, '#f6d57a', -0.2);
        return;
      }
      c.save(); c.translate(w / 2, hh * 0.52);
      c.fillStyle = 'rgba(255,214,92,.16)';
      for (i = 0; i < 14; i++) { c.rotate(Math.PI * 2 / 14); c.beginPath(); c.moveTo(0, 0); c.lineTo(-w * 0.055, -w); c.lineTo(w * 0.055, -w); c.closePath(); c.fill(); }
      c.restore();
      var pos = [[0.07, 0.15, 0.036, 0.2], [0.15, 0.3, 0.018, -0.3], [0.93, 0.14, 0.03, -0.25], [0.86, 0.3, 0.016, 0.4], [0.055, 0.9, 0.024, -0.2], [0.945, 0.89, 0.034, 0.25], [0.85, 0.94, 0.015, 0], [0.15, 0.95, 0.013, 0.5]];
      pos.forEach(function (q2, j) { softStar(c, w * q2[0], hh * q2[1], w * q2[2], j % 3 === 1 ? '#ff9f43' : '#ffc93c', q2[3]); });
    };
  };

  PAGES.log = function (body, m) {
    var k = m.kanji, wrap = h('div', 'gr-fill gr-log'), tiles = h('div', 'gr-tiles');
    function tile(label, val, unit, hot) {
      var t = h('div', 'gr-tile' + (hot ? ' gr-hot' : ''));
      add(t, h('span', '', label), val == null ? h('b', '', '-') : add(h('b', 'gr-num', val), unit ? h('span', 'gr-unit', unit) : null));
      return t;
    }
    function group(title, cls, list) {
      var g = h('div', 'gr-tgroup' + (cls ? ' ' + cls : '')), row = h('div');
      list.forEach(function (t) { row.appendChild(t); });
      return add(g, h('span', '', title), row);
    }
    add(tiles,
      group(tx('today', k), '', [tile(tx('solved', k), comma(m.today.n), tx('q', k), m.today.n > 0), tile(tx('acc', k), m.today.acc, '%')]),
      group(tx('total', k), 'gr-w3', [tile(tx('solved', k), comma(m.totals.n), tx('q', k)), tile(tx('acc', k), m.totals.acc, '%'), tile(tx('played', k), m.totals.days, tx('days', k))]));
    var cal = h('div', 'gr-cal'), top = h('div', 'gr-cal-top'), grid = h('div', 'gr-cal-grid');
    add(top, h('b', '', tx('cal', k)), h('span', '', tx('calNote', k)));
    tx('wd', k).forEach(function (w) { grid.appendChild(h('div', 'gr-cal-wd', w)); });
    m.calendar.weeks.forEach(function (week) {
      week.forEach(function (d) {
        var c = h('div', 'gr-day' + (d.future ? ' gr-future' : d.pre ? ' gr-pre' : '') + (d.n ? ' gr-played' : '') + (d.today ? ' gr-today' : ''));
        c.appendChild(h('em', '', d.d === 1 || (d === week[0] && week === m.calendar.weeks[0]) ? d.m + '/' + d.d : String(d.d)));
        if (d.n) {
          var s = star(true);
          s.style.fontSize = 'calc(var(--u) * ' + [0, 20, 28, 37][d.level] + ')';
          add(c, s, add(h('u', 'gr-num', String(d.n)), h('small', '', tx('q', k))));
        }
        grid.appendChild(c);
      });
    });
    add(body, add(wrap, tiles, add(cal, top, grid)));
    return null;
  };

  function drawSpeed(cv, m) {
    var p = prep(cv), c = p.c, w = p.w, hh = p.h, u = unitPx(cv), k = m.kanji, sp = m.speed, pts = sp.points, tr = sp.trend;
    if (!pts.length) return;
    var fs = Math.max(11, 14 * u), padL = 50 * u, padR = 108 * u, padT = 34 * u, padB = 34 * u;
    var lo = 100, hi = 100, i, todayN = keyNum(m.dayKey), smooth = sp.avgOf > 1;
    pts.forEach(function (q) { lo = Math.min(lo, q.v); hi = Math.max(hi, q.v); });
    lo = Math.floor((lo - 8) / 20) * 20; hi = Math.ceil((hi + 8) / 20) * 20;
    if (hi - lo < 60) { hi += 20; lo = Math.max(0, lo - 20); }
    // はじめの1週間は、はじめた日を左はしにして右へのびていく（これからの日は点線の丸）。そのあとは、きょうが右はし
    var x0 = pts[0].x, x1 = Math.max(pts[pts.length - 1].x, todayN), early = x1 - x0 < 6;
    if (early) x1 = x0 + 6;
    function X(v) { return padL + (v - x0) / (x1 - x0) * (w - padL - padR); }
    function Y(v) { return hh - padB - (v - lo) / (hi - lo) * (hh - padT - padB); }
    function dot(x, y, r, fill) {
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r + 2 * u, 0, 7); c.fill();
      c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    }
    // 白いふちどりつきの文字（線や点に重なっても読める）
    function label(text, x, y, size, color, align) {
      c.font = size + 'px ' + FONT; c.textAlign = align || 'left'; c.lineJoin = 'round';
      c.strokeStyle = '#fff'; c.lineWidth = Math.max(3, size * 0.3); c.strokeText(text, x, y);
      c.fillStyle = color; c.fillText(text, x, y);
    }
    c.font = fs + 'px ' + FONT; c.textBaseline = 'middle';
    // 目もり（うすい実線）
    var step = hi - lo > 120 ? 40 : 20;
    for (i = lo; i <= hi; i += step) {
      c.strokeStyle = '#efe6cf'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(padL, Math.round(Y(i)) + 0.5); c.lineTo(w - padR, Math.round(Y(i)) + 0.5); c.stroke();
      c.fillStyle = '#8d8fae'; c.textAlign = 'right'; c.fillText(String(i), padL - 8 * u, Y(i));
    }
    // 上向きの矢印と「はやい」
    c.fillStyle = '#8d8fae'; c.textAlign = 'left'; c.fillText(tx('spFast', k), padL + 12 * u, padT - 16 * u);
    c.strokeStyle = '#8d8fae'; c.lineWidth = 2 * u; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(padL + 3 * u, padT - 10 * u); c.lineTo(padL + 3 * u, padT - 23 * u); c.moveTo(padL - 2 * u, padT - 18 * u); c.lineTo(padL + 3 * u, padT - 23 * u); c.lineTo(padL + 8 * u, padT - 18 * u); c.stroke();
    // 日付
    c.textAlign = 'center'; c.fillStyle = '#8d8fae';
    var every = early ? 1 : x1 - x0 > 21 ? 7 : x1 - x0 > 10 ? 4 : 2, lastLabelX = -1e9;
    for (i = early ? x0 : x1; early ? i <= x1 : i >= x0; i += early ? 1 : -every) {
      var kp = keyParts(numKey(i)), lx = X(i);
      if (Math.abs(lx - lastLabelX) < 44 * u) continue;
      lastLabelX = lx;
      c.fillText(i === todayN ? tx('today', k) : kp.m + '/' + kp.d, lx, hh - padB + 17 * u);
    }
    // 目安の線（100）
    c.strokeStyle = '#8d8fae'; c.lineWidth = 1.5; c.setLineDash([6, 4]);
    c.beginPath(); c.moveTo(padL, Y(100)); c.lineTo(w - padR + 4 * u, Y(100)); c.stroke(); c.setLineDash([]);
    c.textAlign = 'left'; c.fillStyle = '#70739a'; c.fillText(tx('spGoal', k) + ' 100', w - padR + 9 * u, Y(100));
    // 新しい計算がふえた日のしるし（横じくの上の、みどりの ＋）
    (sp.newDays || []).forEach(function (d) {
      if (d < x0 || d > x1) return;
      var px = X(d), py = hh - padB, r = 7 * u;
      c.fillStyle = '#fff'; c.beginPath(); c.arc(px, py, r + 2 * u, 0, 7); c.fill();
      c.fillStyle = '#2fa87a'; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 2.2 * u; c.lineCap = 'round';
      c.beginPath(); c.moveTo(px - r * 0.5, py); c.lineTo(px + r * 0.5, py); c.moveTo(px, py - r * 0.5); c.lineTo(px, py + r * 0.5); c.stroke();
    });
    var n = pts.length, ex = X(pts[n - 1].x), ey = Y(tr[n - 1]);
    // これからの日：右へつづく点線と、からの丸（「あしたも あそぶと せんが のびる」を絵で見せる）
    if (early && pts[n - 1].x < x1) {
      c.strokeStyle = '#a9c2f3'; c.lineWidth = 2 * u; c.setLineDash([2 * u, 7 * u]);
      c.beginPath(); c.moveTo(ex, ey); c.lineTo(X(x1), ey); c.stroke(); c.setLineDash([]);
      for (i = pts[n - 1].x + 1; i <= x1; i++) {
        c.fillStyle = '#fff'; c.beginPath(); c.arc(X(i), ey, 6 * u, 0, 7); c.fill();
        c.strokeStyle = '#a9c2f3'; c.lineWidth = 2 * u; c.beginPath(); c.arc(X(i), ey, 6 * u, 0, 7); c.stroke();
      }
      if (n === 1 || pts[n - 1].x === todayN) { c.font = fs + 'px ' + FONT; c.textAlign = 'center'; c.fillStyle = '#7f9be0'; c.fillText(tx('spNext', k), X(pts[n - 1].x + 1), ey - 20 * u); }
    }
    // 日ごとの値（わき役：うすい線と小さな点）。ならす日数が1のときは、これが主役の線と同じなので描かない
    if (smooth) {
      c.strokeStyle = 'rgba(47,111,228,.3)'; c.lineWidth = Math.max(1, 1.5 * u);
      c.beginPath();
      pts.forEach(function (q, j) { if (j) c.lineTo(X(q.x), Y(q.v)); else c.moveTo(X(q.x), Y(q.v)); });
      c.stroke();
      pts.forEach(function (q) { dot(X(q.x), Y(q.v), 3.2 * Math.max(0.9, u), '#a9c2f3'); });
    }
    // 主役：ならした線（太い）。下をうすく塗る
    if (n > 1) {
      c.fillStyle = 'rgba(47,111,228,.1)';
      c.beginPath(); c.moveTo(X(pts[0].x), Y(lo));
      pts.forEach(function (q, j) { c.lineTo(X(q.x), Y(tr[j])); });
      c.lineTo(ex, Y(lo)); c.closePath(); c.fill();
      c.strokeStyle = '#2f6fe4'; c.lineWidth = Math.max(3, 4.5 * u); c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath();
      pts.forEach(function (q, j) { if (j) c.lineTo(X(q.x), Y(tr[j])); else c.moveTo(X(q.x), Y(tr[j])); });
      c.stroke();
      if (!smooth) pts.forEach(function (q, j) { if (j && j < n - 1) dot(X(q.x), Y(q.v), 4.5 * Math.max(0.9, u), '#2f6fe4'); });
      dot(X(pts[0].x), Y(tr[0]), 6 * Math.max(0.9, u), '#2f6fe4');
    }
    dot(ex, ey, 8.5 * Math.max(0.9, u), '#2f6fe4');
    // いちばん速かった日（日ごとの値）。小さな星と数字
    var best = 0;
    pts.forEach(function (q, j) { if (q.v > pts[best].v) best = j; });
    if (n >= 3 && best !== n - 1 && pts[best].v - tr[n - 1] >= 3) {
      var bp = pts[best], bx = X(bp.x), by = Y(bp.v);
      softStar(c, bx, by, 9 * u, '#f5b301');
      label(tx('spBest', k) + ' ' + bp.v, clamp(bx, padL + 40 * u, w - padR - 30 * u), by - 18 * u, fs, '#8a5a00', 'center');
    }
    // じかに書く数字は、線の左はし（はじめ）と右はし（いま）。見出しと同じ数字
    var lfs = Math.max(17, 26 * u), ly = ey;
    if (Math.abs(ly - Y(100)) < 20 * u) ly = Y(100) + (tr[n - 1] >= 100 ? -1 : 1) * 22 * u;
    label(String(tr[n - 1]), ex + 15 * u, ly, lfs, '#2b2f5a', 'left');
    if (n > 1 && X(pts[n - 1].x) - X(pts[0].x) > 80 * u) {
      var sy = Y(tr[0]) + (tr[1] > tr[0] ? 1 : -1) * 22 * u;       // 線の進む向きと反対がわに置く
      label(String(tr[0]), X(pts[0].x) + 2 * u, clamp(sy, padT + 10 * u, hh - padB - 12 * u), Math.max(14, 19 * u), '#70739a', 'left');
    }
  }

  PAGES.speed = function (body, m) {
    var k = m.kanji, sp = m.speed;
    if (!sp.points.length) return emptyBox(body, tx('spNone', k));
    var wrap = h('div', 'gr-fill gr-speed'), top = h('div', 'gr-sp-top'), hero = h('div', 'gr-sp-hero'), chart = h('div', 'gr-chart'), cv = h('canvas');
    hero.appendChild(h('span', '', tx('speed', k)));
    // のびたときだけ「はじめのころ → さいきん」（太い線の左はしと右はし）。そうでなければ、線の右はしの数字だけを出す
    var grew = sp.first != null && sp.up >= 3, many = sp.avgOf > 1;
    if (grew) {
      hero.className += ' gr-grew';
      add(hero, h('span', '', many ? tx('spFirstN', k) : tx('spFirst', k)), h('b', 'gr-num gr-was', String(sp.first)));
      hero.lastChild.style.fontWeight = 'inherit';
      add(hero, arrow(), h('span', '', many ? tx('spNowN', k) : tx('spNow', k)));
    }
    var nowEl = h('b', 'gr-num', String(sp.last));
    nowEl.style.fontWeight = 'inherit';
    hero.appendChild(nowEl);
    var noteEl = h('div', 'gr-sp-note', sp.points.length === 1 ? tx('spOne', k) : tx('spNote', k));
    // 線が下がっているときだけ「下がっても だいじょうぶ」と添える（問題が先へ進んだぶん、目安より遅い問題がまざるため）
    if (sp.newDays.length && sp.points.length > 1) add(noteEl, h('br'), h('i', 'gr-plus'), doc.createTextNode(tx('spNew', k) + (sp.up < 0 ? tx('spNewDown', k) : '')));
    add(top, hero, noteEl);
    var gains = h('div', 'gr-gains'), row = h('div');
    var gt = h('span', '', tx('gainT', k));
    if (m.gainCount > 0) { add(gt, h('b', 'gr-num', String(m.gainCount)), doc.createTextNode(tx('ko', k))); if (m.gainCount > 3) gt.appendChild(h('small', '', tx('gainTop', k))); }
    gains.appendChild(gt);
    if (m.gains.length) {
      m.gains.forEach(function (g) {
        var card = h('div', 'gr-gain'), line = h('div');
        add(line, withUnit(sec1(g.before), m.unit, 'gr-was'), arrow(), withUnit(sec1(g.now), m.unit));
        add(card, h('b', '', g.name), line, h('small', '', (g.days > 0 ? g.days + tx('daysAgo', k) : tx('before', k)) + ' → ' + tx('now', k)));
        row.appendChild(card);
      });
      gains.appendChild(row);
    } else gains.appendChild(h('div', 'gr-gain-none', tx('gainNone', k)));
    // のびた計算があるときは、それを先に見せる（同じ計算どうしの「まえ → いま」が、いちばん正直で分かりやすい）
    if (m.gains.length) { wrap.className += ' gr-has-gains'; add(body, add(wrap, gains, top, add(chart, cv))); }
    else add(body, add(wrap, top, add(chart, cv), gains));
    return function () { drawSpeed(cv, m); };
  };

  PAGES.skill = function (body, m) {
    var k = m.kanji;
    if (!m.skills.length) return emptyBox(body, tx('skNone', k));
    var list = h('div', 'gr-list kg-scroll');
    var lg = h('div', 'gr-legend', tx('skLegend', k) + '　');
    add(lg, h('i', 'gr-up'), doc.createTextNode(tx('skUp', k)));
    list.appendChild(lg);
    m.skills.forEach(function (g) {
      list.appendChild(h('div', 'gr-ghead', g.name));
      var grid = h('div', 'gr-sgrid');
      g.items.forEach(function (s) {
        var card = h('div', 'gr-sk'), a = h('div', 'gr-sk-a'), b = h('div', 'gr-sk-b'), stars = h('span', 'gr-stars'), i;
        for (i = 0; i < 3; i++) stars.appendChild(star(i < s.stars));
        add(a, h('b', '', s.name), stars);
        b.appendChild(s.sec != null ? add(h('strong', 'gr-num', sec1(s.sec)), h('span', 'gr-unit', m.unit)) : h('strong', '', '-'));
        var nx = s.next, note = h('small', nx.kind === 'max' ? 'gr-good' : '');
        if (s.gain) note.appendChild(h('i', 'gr-up'));
        note.appendChild(doc.createTextNode(nx.kind === 'max' ? tx('skMax', k) : nx.kind === 'acc' ? tx('skAcc', k)
          : tx(nx.kind === 'to2' ? 'skTo2' : 'skTo3', k) + ' ' + sec1(nx.ms) + m.unit));
        b.appendChild(note);
        add(card, a, b);
        if (s.sec != null) {
          // つぎの星までの近さ（星1つまでは目安、星2つからは「とてもはやい」の線。右はしまで届いたら到達）
          var meter = h('div', 'gr-meter' + (s.stars >= 2 ? ' gr-done' : '')), bar = h('i');
          bar.style.width = (s.stars >= 3 ? 1 : clamp((s.stars >= 2 ? 0.7 : 1) * s.targetMs / s.ms, 0.06, 1)) * 100 + '%';
          add(meter, bar);
          card.appendChild(meter);
        }
        grid.appendChild(card);
      });
      list.appendChild(grid);
    });
    body.appendChild(list);
    return null;
  };

  PAGES.table = function (body, m, ctx) {
    var k = m.kanji, wrap = h('div', 'gr-fill gr-table'), sky = h('div', 'gr-sky'), side = h('div', 'gr-side');
    var names = { mul9: tx('tMul', k), pi: tx('tPi', k), sq: tx('tSq', k), fd: tx('tFd', k) };
    var cur = null, detail = h('div', 'gr-detail'), gold = h('div', 'gr-goldbox'), selEl = null, offs = [];
    m.tables.forEach(function (t) { if (t.id === ctx.state.table) cur = t; });
    if (!cur) cur = m.tables[0];
    function show(it, caption) {
      detail.textContent = '';
      if (!it) { detail.appendChild(h('small', '', tx('tbTap', k))); return; }
      if (caption) detail.appendChild(h('em', '', caption));
      var eq = it.label + ' = ' + it.ans, b = h('b', eq.length > 13 ? 'gr-vlong' : eq.length > 9 ? 'gr-long' : '');
      mathInto(b, eq);
      detail.appendChild(b);
      if (!it.n) detail.appendChild(h('small', '', tx('tbNot', k)));
      else {
        detail.appendChild(it.sec ? add(h('span', 'gr-num', sec1(it.sec)), h('span', 'gr-unit', m.unit)) : h('span', '', tx('tbPractice', k)));
        if (it.sec) detail.lastChild.lastChild.style.fontSize = '.8em';
        detail.appendChild(h('small', '', tx('lv', k)[it.level] + '・' + it.n + tx('times', k)));
      }
    }
    function cell(it) {
      var c = h('button', 'gr-cell gr-l' + it.level);
      c.type = 'button';
      return c;
    }
    function pick(c, it) {
      if (it === cur.star) { selEl = c; c.classList.add('gr-sel'); }
      offs.push(onTap(c, function () {
        if (selEl) selEl.classList.remove('gr-sel');
        selEl = c; c.classList.add('gr-sel');
        show(it);
        ctx.sound('tap');
      }));
    }
    if (cur.kind === 'grid') {
      var grid = h('div', 'gr-grid'), a, b;
      grid.appendChild(h('div', 'gr-hd gr-x', X));
      for (b = 1; b <= 9; b++) grid.appendChild(h('div', 'gr-hd', String(b)));
      for (a = 1; a <= 9; a++) {
        grid.appendChild(h('div', 'gr-hd', String(a)));
        for (b = 1; b <= 9; b++) {
          var it = cur.rows[a - 1][b - 1], c = cell(it);
          c.textContent = it.ans;
          pick(c, it);
          grid.appendChild(c);
        }
      }
      sky.appendChild(grid);
    } else {
      var items = h('div', 'gr-items');
      items.style.setProperty('--cols', cur.items.length > 17 ? 4 : cur.items.length > 12 ? 4 : 3);
      cur.items.forEach(function (it2) {
        var c2 = cell(it2), top = h('span');
        mathInto(top, it2.label);
        add(c2, top, h('small', 'gr-num', it2.ans));
        pick(c2, it2);
        items.appendChild(c2);
      });
      sky.appendChild(items);
    }
    if (m.tables.length > 1) {
      var subs = h('div', 'gr-subtabs');
      m.tables.forEach(function (t) {
        var bt = h('button', 'gr-sub' + (t === cur ? ' gr-on' : ''), names[t.id]);
        bt.type = 'button';
        bt.setAttribute('data-kg-act', 'table-' + t.id);
        offs.push(onTap(bt, function () { if (t === cur) return; ctx.state.table = t.id; ctx.sound('select'); ctx.redraw(); }));
        subs.appendChild(bt);
      });
      side.appendChild(subs);
    }
    // 見出しの数は「ひかった ます」（はやい以上）。とてもはやい（金）だけだと何週間も 0 のままで、進みが見えない
    var gb = h('b', 'gr-num', String(cur.lit)), bar = h('div', 'gr-bar'), fill = h('i'), gline = h('em');
    gb.appendChild(h('small', '', ' / ' + cur.total));
    fill.style.width = (cur.lit / cur.total * 100) + '%';
    add(gline, h('i', 'gr-l4'), doc.createTextNode(tx('tbGold', k)), h('b', 'gr-num', String(cur.gold)));
    add(gold, h('span', '', tx('tbLit', k)), gb, add(bar, fill), gline);
    var key = h('div', 'gr-key');
    tx('lv', k).forEach(function (name, i) {
      var row = h('div'), sw = h('i', 'gr-l' + i);
      key.insertBefore(add(row, sw, h('span', '', name)), key.firstChild);
    });
    // はじめは「いま いちばん はやい」マスを出しておく（空の箱にしない。良い知らせから見せる）
    show(cur.star || null, cur.star ? tx('tbBest', k) : null);
    add(side, gold, key, detail);
    add(body, add(wrap, sky, side));
    ctx.cleanup = function () { offs.forEach(function (f) { f(); }); };
    return function () {
      // 夜空の板は正方形に近い形で、高さいっぱい
      var bh = body.clientHeight, bw = body.clientWidth, u = unitPx(body);
      var sideMin = (m.tables.length > 1 ? 236 : 200) * u;
      sky.style.width = Math.max(200, Math.min(cur.kind === 'grid' ? bh * 1.06 : bw - sideMin - 16 * u, bw - sideMin - 16 * u)) + 'px';
    };
  };

  function drawDrill(cv, d, m) {
    var p = prep(cv), c = p.c, w = p.w, hh = p.h, u = unitPx(cv), hs = d.history, md = d.medalMs, k = m.kanji;
    if (!hs.length) return;
    var fs = Math.max(11, 14 * u), padL = 14 * u, padR = 58 * u, padT = 24 * u, padB = 12 * u, lo = 1e9, hi = 0;
    hs.forEach(function (x) { lo = Math.min(lo, x.ms); hi = Math.max(hi, x.ms); });
    if (md) { lo = Math.min(lo, md.gold); hi = Math.max(hi, Math.min(md.bronze, Math.max(hi, md.silver) * 1.15)); }
    var span = Math.max(hi - lo, 1000); lo -= span * 0.12; hi += span * 0.08;
    function X(j) { return hs.length === 1 ? (padL + w - padR) / 2 : padL + 10 * u + j / (hs.length - 1) * (w - padL - padR - 20 * u); }
    function Y(ms) { return padT + (ms - lo) / (hi - lo) * (hh - padT - padB); }      // 上ほど速い
    c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineCap = 'round';
    // メダルの線（点線）と、右はしのメダルの名前
    var names = tx('medal', k), lastY = -1e9;
    if (md) [['gold', '#e6a700', names[3]], ['silver', '#8f9bb3', names[2]], ['bronze', '#c9793c', names[1]]].forEach(function (q) {
      var y = Y(md[q[0]]);
      if (y < padT - 8 * u || y > hh - padB + 2) return;
      c.strokeStyle = q[1]; c.globalAlpha = 0.55; c.lineWidth = Math.max(1, 1.5 * u); c.setLineDash([5 * u, 4 * u]);
      c.beginPath(); c.moveTo(padL, Math.round(y) + 0.5); c.lineTo(w - padR + 4 * u, Math.round(y) + 0.5); c.stroke();
      c.setLineDash([]); c.globalAlpha = 1;
      if (y - lastY < fs * 1.05) return;                        // 線が近すぎるときは名前を重ねない
      lastY = y;
      c.font = fs + 'px ' + FONT; c.textAlign = 'left'; c.fillStyle = q[1]; c.fillText(q[2], w - padR + 10 * u, y);
    });
    c.strokeStyle = '#2f6fe4'; c.lineWidth = Math.max(2.5, 3 * u);
    if (hs.length > 1) { c.beginPath(); hs.forEach(function (x, j) { if (j) c.lineTo(X(j), Y(x.ms)); else c.moveTo(X(j), Y(x.ms)); }); c.stroke(); }
    hs.forEach(function (x, j) {
      var last = j === hs.length - 1, r = (last ? 6.5 : 4) * Math.max(0.9, u);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(X(j), Y(x.ms), r + 2, 0, 7); c.fill();
      c.fillStyle = '#2f6fe4'; c.beginPath(); c.arc(X(j), Y(x.ms), r, 0, 7); c.fill();
    });
    // 数字は、はじめの回と、いちばん新しい回だけ（白いふちどり）
    function label(text, x, y, size, color, align) {
      c.font = size + 'px ' + FONT; c.textAlign = align; c.strokeStyle = '#fff'; c.lineWidth = Math.max(3, size * 0.3);
      c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y);
    }
    var f = hs[0], l = hs[hs.length - 1];
    function above(ms) { var y = Y(ms) - 15 * u; return y < 9 * u ? Y(ms) + 16 * u : y; }
    if (hs.length > 1) label(sec1(f.ms), X(0), above(f.ms), fs, '#70739a', 'left');
    label(sec1(l.ms), X(hs.length - 1), above(l.ms), Math.max(13, 17 * u), '#2b2f5a', hs.length > 1 ? 'right' : 'center');
  }

  PAGES.drill = function (body, m) {
    var k = m.kanji, list = h('div', 'gr-list kg-scroll'), grid = h('div', 'gr-dgrid'), draws = [];
    var note = h('p', 'gr-note', tx('drNote', k) + '　' + tx('drLine', k));
    list.appendChild(note);
    var order = m.drills.slice().sort(function (a, b) { return (b.best ? 1 : 0) - (a.best ? 1 : 0); });
    order.forEach(function (d) {
      var card = h('div', 'gr-dr' + (d.best ? '' : ' gr-none')), a = h('div', 'gr-dr-a'), b = h('div', 'gr-dr-b');
      add(a, h('i', 'gr-medal ' + (d.medal ? 'gr-' + d.medal : 'gr-no')), h('b', '', d.name));
      if (d.best) {
        a.appendChild(h('span', 'gr-dr-n', d.history.length + tx('times', k)));
        // 同じ種目どうしの比較なので、ちぢんだ秒数をそのまま言ってよい
        var gainMs = d.history.length > 1 ? d.history[0].ms - d.best : 0;
        add(b, add(h('strong', 'gr-num', sec1(d.best)), h('span', 'gr-unit', m.unit)), h('small', '', tx('drBest', k)),
          d.count ? h('small', '', tx('drPer', k) + ' ' + (d.best / d.count / 1000).toFixed(2) + m.unit) : null);
        var box = h('div', 'gr-dr-c'), cv = h('canvas');
        add(card, a, b, gainMs >= 300 ? h('div', 'gr-dr-g', tx('drGain', k).replace('{s}', sec1(gainMs) + m.unit)) : null, add(box, cv));
        draws.push(function () { drawDrill(cv, d, m); });
      } else {
        a.appendChild(h('span', 'gr-dr-n', tx('drNot', k)));
        card.appendChild(a);
      }
      grid.appendChild(card);
    });
    add(body, add(list, grid));
    return function () { draws.forEach(function (f) { f(); }); };
  };

  PAGES.weak = function (body, m) {
    var k = m.kanji, wrap = h('div', 'gr-fill gr-weak'), cols = h('div', 'gr-wcols'), LIMIT = 40, slot = null;
    // 3つの箱を左から右へ：れんしゅう中 → おぼえて きた → こくふく！（正解のたびに右へ進むのが見える）
    function col(cls, title, count, items, none, each, emptyArt) {
      var c = h('div', 'gr-wcol ' + cls), head = h('div', 'gr-wh', title), s = h('div', 'gr-wlist kg-scroll');
      head.appendChild(h('b', 'gr-num', String(count)));
      if (!items.length) {
        var box = h('div', 'gr-wnone');
        if (emptyArt) { slot = h('canvas'); box.appendChild(slot); }
        box.appendChild(doc.createTextNode(none));
        s.appendChild(box);
      }
      items.slice(0, LIMIT).forEach(function (it) { s.appendChild(each(it)); });
      if (items.length > LIMIT) s.appendChild(h('div', 'gr-wnone', tx('wkMore', k).replace('{n}', items.length - LIMIT)));
      return add(c, head, s);
    }
    function row(it) {
      var r = h('div', 'gr-witem'), pips = h('span', 'gr-pips'), i;
      for (i = 0; i < 5; i++) pips.appendChild(h('i', i < it.box ? 'gr-on' : ''));
      return add(r, mathInto(h('b', longCls(it.text)), it.text), it.box >= 5 ? h('em', '', tx('wkLast', k)) : pips);
    }
    add(cols,
      col('gr-wc1', tx('wkWeak', k), m.weak.length, m.weak, tx('wkNone', k), row),
      arrow(),
      col('gr-wc2', tx('wkMid', k), m.near.length, m.near, tx('wkMidNone', k), row),
      arrow(),
      col('gr-wc3', tx('wkCleared', k), m.cleared.length >= 30 ? '30+' : m.cleared.length, m.cleared, tx('wkClNone', k), function (it) {
        var r = h('div', 'gr-witem gr-cl');
        return add(r, star(true), mathInto(h('b', longCls(it.text)), it.text), h('small', '', dateText(it.date, k)));
      }, true));
    add(body, add(wrap, cols, h('p', 'gr-note', tx('wkNote', k))));
    wrap.lastChild.style.margin = '0';
    return function () {
      // こくふくの箱がまだ空のとき：これから星が入る「わく」を描いておく
      if (!slot) return;
      var p = prep(slot), c = p.c, sz = p.w;
      c.setLineDash([sz * 0.07, sz * 0.06]); c.lineWidth = sz * 0.035; c.strokeStyle = '#e6b84a'; c.lineJoin = 'round';
      starPath(c, sz / 2, sz * 0.53, sz * 0.42, sz * 0.21, 0); c.stroke(); c.setLineDash([]);
    };
  };

  // ================================================================ render
  G.render = function (container, profile, opts) {
    opts = opts || {};
    injectCss();
    var kanji = (profile.grade || 2) >= 5;
    var root = h('div', 'gr'), rail = h('div', 'gr-rail'), tabsEl = h('div', 'gr-tabs'), page = h('div', 'gr-page');
    var head = h('div', 'gr-head'), title = h('h2'), sub = h('p'), body = h('div', 'gr-body');
    var name = h('div', 'gr-name', tx('title', kanji));
    name.appendChild(h('small', '', profile.name || ''));
    var offs = [], btns = {}, m = G.model(profile, opts.now), cur = null, redrawFn = null, ctx = { state: { table: 'mul9' }, cleanup: null };
    var dead = false, ro = null;
    // うでだめしは、記録が1つも無いあいだはタブごと出さない（はかる場所がまだ無いゲームもある。「まだ」だけの一覧を見せない）
    var tabs = TABS.filter(function (t) { return t.id !== 'drill' || m.drillDone > 0; });
    function has(id) { return tabs.some(function (t) { return t.id === id; }); }

    ctx.sound = function (kind) {
      if (typeof opts.sound === 'function') { opts.sound(kind); return; }
      var A = KG.Audio;
      if (A && typeof A.ui === 'function') { try { A.ui(kind); } catch (e) { /* 音が出なくても続行 */ } }
    };
    ctx.redraw = function () { show(cur, true); };

    tabs.forEach(function (t) {
      var b = h('button', 'gr-tab'), ic = h('i'), cv = h('canvas');
      b.type = 'button';
      b.style.setProperty('--c', t.c);
      b.setAttribute('data-kg-act', 'tab-' + t.id);
      add(b, add(ic, cv), h('span', '', tx(t.t, kanji)));
      drawIcon(cv, t.id);
      offs.push(onTap(b, function () { if (cur !== t.id) { ctx.sound('select'); show(t.id); } }));
      btns[t.id] = { b: b, cv: cv, t: t };
      tabsEl.appendChild(b);
    });
    add(rail, name, tabsEl);
    if (typeof opts.onBack === 'function') {
      var back = h('button', 'kg-btn kg-btn-sub kg-btn-small gr-back', tx('back', kanji));
      back.type = 'button';
      back.setAttribute('data-kg-act', 'back');
      offs.push(onTap(back, function () { ctx.sound('back'); opts.onBack(); }));
      rail.appendChild(back);
    }
    add(root, rail, add(page, add(head, title, sub), body));
    container.appendChild(root);

    function paint() { if (!dead && redrawFn) { try { redrawFn(); } catch (e) { setTimeout(function () { throw e; }, 0); } } }

    function show(id, keep) {
      if (!PAGES[id] || !has(id)) id = 'mite';
      if (!m) m = G.model(profile, opts.now);
      if (ctx.cleanup) { ctx.cleanup(); ctx.cleanup = null; }
      cur = id;
      tabs.forEach(function (t) {
        var on = t.id === id, x = btns[t.id];
        if (x.b.classList.contains('gr-on') !== on) { x.b.classList.toggle('gr-on', on); drawIcon(x.cv, t.id, on ? t.c : null); }
        if (on) {
          title.textContent = tx(t.h, kanji);
          sub.textContent = t.id === 'table' ? tx('tbTap', kanji) : t.id === 'log' ? '' : '';
        }
      });
      body.textContent = '';
      body.className = 'gr-body' + (keep ? '' : ' gr-in');
      redrawFn = PAGES[id](body, m, ctx);
      paint();
      if (typeof opts.onTab === 'function') opts.onTab(id);
    }

    show(opts.tab || 'mite', true);
    // フォントが入ってから・大きさが変わったら Canvas を描き直す
    if (KG.Platform && KG.Platform.loadFonts) KG.Platform.loadFonts(['KG Round', 'KG Pop']).then(paint);
    if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(function () { paint(); }); ro.observe(body); }
    window.addEventListener('resize', paint);

    return {
      el: root,
      tab: function (id) { if (id == null) return cur; show(id); return cur; },
      refresh: function () { m = null; show(cur, true); },
      model: function () { return m; },
      destroy: function () {
        dead = true;
        if (ctx.cleanup) ctx.cleanup();
        offs.forEach(function (f) { f(); });
        if (ro) ro.disconnect();
        window.removeEventListener('resize', paint);
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };
  };
})();
