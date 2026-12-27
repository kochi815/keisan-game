/*
 * ズバッと！ほしがえし — 合戦の結果（集計・保存・結果の画面に渡す中身）。docs/spec-zuba.md §7・§8・§10
 * 正答率・★・全問正解・「あと正解◯もん」は、まちがえずに答えた数（B.right）で数える。考えているうちに次のキーが光っただけの問題は、正解のうち
 *   （コンボ・速さ・学習の記録では、今までどおり「きれいな正解」に入れない）。
 * おうかん（★3つの上）と おだい（2しゅうめ から）は meta.js（crownLine / odaiLine）。どちらも物差しは「さいきんの自分」。
 * 自己ベストは合戦の形ごと（短い合戦どうし・5幕どうし。meta.js の M.bestOf）。お世辞は言わない：祝うのは、自己ベストと全問正解（事実だけ）。
 * 「あと少し」は いちばん近いものを1つだけ。
 * 秒の数字は、正直にくらべられるものだけを大きく出す：
 *   「九九・たし算 1もん」＝ 答え2打までの即答型だけの中央値（問題のむずかしさがそろうので、合戦どうしでくらべられる）。くらべる相手は「はじめの3合戦の ふつう」（いままでの最高は、運の良い1回が残って、速くなっている子にも毎日「おそい」と見せる）
 *   「7×8　5.7 → 2.0びょう」＝ まえに つまずいた同じ式どうし（acts.js の compareMs）
 * 全部の問題の中央値は出さない（重い問題が出るほど大きくなり、上手になっても「おそくなった」に見える）。記録（logSession の avgMs）には今までどおり残す。
 * 保存の形と、地図・レベル・解放・きょうのぶんの進め方は meta.js（ZB.Meta.apply が「知らせ」を返す）。
 * 大きいボタンの行き先（d.target）：このステージを初めて とったなら つぎの合戦へ（「つぎへ！」）、やり直しなら同じ合戦（「もう1回！」）。
 * 国を取った合戦のあとは、地図へのボタンを大きくする（地図が その子の色に塗られる所を見せる）。
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var Tune = ZB.Tune, Score = ZB.Score, Meta = ZB.Meta;
  var G = ZB.Game, X = G.X;
  var R = (ZB.Result = {});

  // この合戦で上がった わざの旗（スキルの星）：いちばん高い旗を1つ。{ name, flag, n: 上がった数 }
  function newFlags(before) {
    var now = before ? G.learnNow().stars : null, best = null, n = 0, id;
    if (!now) return null;
    for (id in now) if (now[id] > (before[id] | 0)) { n++; if (!best || now[id] > best.flag) best = { name: skillName(id), flag: now[id] }; }
    if (best) best.n = n;
    return best;
  }

  function skillName(id) { var sk = KG.Learn.skill ? KG.Learn.skill(id) : null; return sk ? sk.short || sk.name || '' : ''; }

  R.show = function () {
    var b = X.B, save = X.save, profile = X.profile, med = Score.median(b.times), qms = b.quick.length >= Tune.quickMin ? Score.median(b.quick) : 0, prevQ = save.bestQuick | 0;
    var perfect = b.n > 0 && b.right === b.n, flags = newFlags(b.stars0);
    var prevBest = b.prevBest, first = !(prevBest > 0), quick0 = save.quick0 && save.quick0.length >= Tune.quickBase ? Score.median(save.quick0) : 0, isBest = !first && b.stars > prevBest, prevRush = save.bestRush || 0;
    var st3 = Score.stars3({ n: b.n, ok: b.right, s: b.ranks.S }), od = ZB.Acts.odaiEnd(qms), now = performance.now(), wall = Date.now(), news = null;
    try { KG.Learn.endSession(X.learn, wall); } catch (e) { console.warn('endSession', e); }
    var entry = { game: 'zuba', n: b.n, ok: b.right, avgMs: med == null ? 0 : Math.round(med), score: b.stars, rush: b.rush.count,
      ikioi: b.maxIkioi, sec: Math.round(((b.endAt || now) - b.t0) / 1000), stage: b.stage };
    function apply(pr) {
      var s = Meta.load(pr);
      news = Meta.apply(s, { stage: b.stage, stars: b.stars, star3: st3.count, rush: b.rush.count, quick: qms, maxIkioi: b.maxIkioi, pace: b.pace,
        nigeWon: b.nige.won, nakama: b.nige.nakama, miss: b.wrong, streak: b.maxStreak, kami: b.maxKami, kuzure: b.kuzure, odai: !!od && od.done }, wall);
      KG.Store.logSession(pr, entry);
      return s;
    }
    try {
      save = X.save = apply(profile);
      if (!KG.Store.save(profile) && KG.Store.lastError && KG.Store.lastError.message === 'stale') {
        // ほかのタブが同じ人のデータを書きかえていた：読み直して、結果だけ足して保存する（ARCHITECTURE 11.3）
        var fresh = KG.Store.load(profile.id, { fresh: true });
        if (fresh) { X.profile = profile = fresh; X.learn = fresh.learn; save = X.save = apply(fresh); KG.Store.save(fresh); }
      }
    } catch (e) { console.warn('保存に失敗', e); }
    if (!news) news = { first: false, took: '', all: false, lap: 0, crown: false, crownLine: 0, crownNew: false, gold: false, odai: '', lvFrom: 1, lvTo: 1, unlocks: [], daily: 0, dailyDone: false, next: Meta.next(save) };

    // 同じ式どうし（まえに つまずいた式が、速く解けた）：重い式を優先して1つ（「3×1 が速くなった」より「12÷2 が速くなった」）。重さが同じくらいなら、よく縮んだほう
    var shrink = null;
    function worth(x) { return x.w * 10 + Math.min(4, x.a / Math.max(1, x.b)); }
    b.shrink.forEach(function (x) { if (!shrink || worth(x) > worth(shrink)) shrink = x; });
    // のびた所（同じスキルどうしの比較だけ）：いちばん縮んだもの1つ
    // 秒数は成長ノートと同じ数（はじめ baseMs → いま ms に、その子の打つ時間 keyMs × tk を足す。0.1 秒の丸め方もそろえる）。
    // report() の parBefore / parAfter は「しんそくの めやす」で、その子が かかった秒数ではないので、画面には出さない
    var grow = null, sum = null, upd = {};
    b.grown.forEach(function (x) { upd[x.skill] = 1; });
    try { sum = KG.Learn.summary(X.learn, wall); } catch (e) { sum = null; }
    if (sum) sum.skills.forEach(function (s) {
      if (!upd[s.id] || !(s.baseMs > 0) || !(s.ms > 0) || s.baseMs - s.ms < 150 || (grow && s.baseMs - s.ms <= grow.d)) return;
      var ty = sum.keyMs * (s.tk > 0 ? s.tk : 1.8);
      grow = { skill: s.id, name: skillName(s.id), d: s.baseMs - s.ms, a: Math.round((s.baseMs + ty) / 100) * 100, b: Math.round((s.ms + ty) / 100) * 100 };
    });
    // スキル別の秒（小5の画面用）：この合戦で多く解いたものから3つ
    var skills = Object.keys(b.bySkill).map(function (id) { return { name: skillName(id), n: b.bySkill[id].length, ms: Score.median(b.bySkill[id]) }; })
      .filter(function (s) { return s.n >= 2 && s.name; }).sort(function (x, y) { return y.n - x.n; }).slice(0, 3);
    // 行き先：初めて とった合戦のあとは つぎへ進む。やり直し（もう とってある合戦）は、同じ合戦をもう1回
    var nx = news.next, advance = news.first && !!nx && nx.id !== b.stage, nu = Meta.nextUnlock(save);
    var near = isBest ? null : Score.near({ stars: b.stars, prevBest: prevBest, crown: news.crownLine, crowned: news.crown, star: st3, n: b.n, total: save.totalStars,
      unlock: nu ? { left: nu.left, k: nu.item.k, id: nu.item.id } : null, shiro: advance && nx.n === 3 && !Meta.cleared(save, nx.id) });
    if (news.crown && near && near.kind === 'best') near = null;       // おうかんを取った合戦では、「じこベストまで」を言わない（祝いのほうを見せる）
    var d = {
      stars: b.stars, best: isBest, first: first, near: near, star3: st3,
      quick: qms, quick0: qms > 0 && quick0 - qms >= 150 ? quick0 : 0, quickBest: qms > 0 && prevQ > 0 && Math.round(qms / 100) < Math.round(prevQ / 100), perfect: perfect, shrink: shrink, flags: flags,
      n: b.n, ok: b.right, rush: b.rush.count, rushBest: !!b.rush.best, rushPrev: prevRush, grow: grow, skills: skills,
      nigeWon: b.nige.won, nigeFled: ZB.Acts.pendingFled(), nakama: b.nige.nakama.length, chase: ZB.Acts.pendingFled() > 0,
      level: Score.level(save.totalStars), stage: b.stage,
      crown: news.crown, crownLine: news.crownLine, odai: od, nearFriend: Meta.nearFriend(sum),
      news: news, advance: advance, target: advance ? nx.id : b.stage, unlock: nu, friends: b.nige.nakama.slice(),
    };
    G.hud.show = false;
    G.hud.stars = b.stars;
    G.lastNews = news;
    G.setScene('result');
    // テンキーのあった場所に「もう1回」が出る。とどめのあとも指が動いている間は効かせない（main.js の G.touch → R.touch）
    R.guard(now, isBest || perfect || news.crown || news.took || news.unlocks.length || d.nakama ? Tune.resMinNews : Tune.resMin);
    X.ui.showResult(d);
    G.log('result', { n: b.n, ok: b.right, clean: b.ok, miss: b.miss, stars: b.stars, score: b.stars, avgMs: entry.avgMs, quick: Math.round(qms), rush: b.rush.count, sec: entry.sec, best: isBest, perfect: perfect,
      shrink: shrink ? [Math.round(shrink.a), Math.round(shrink.b)] : null, crown: news.crown, line: news.crownLine, odai: od ? od.k + ':' + od.n + ':' + news.odai : '', danger: b.danger.n, back: b.danger.back,
      stage: b.stage, star3: st3.count, nigeWon: b.nige.won, nigeFled: d.nigeFled, nakama: d.nakama, near: near ? near.kind : '',
      lv: news.lvTo, took: news.took, unlock: news.unlocks.map(function (u) { return u.k + ':' + u.id; }).join(','), daily: news.daily, next: d.target, total: save.totalStars });
    if (news.took) G.log('kuni', { id: news.took });
    if (news.lap) G.log('lap', { lap: news.lap });
    if (news.unlocks.length) G.log('unlock', { n: news.unlocks.length, lv: news.lvTo });
    if (G.onResult) G.onResult(d);                 // 次の合戦の絵の準備（main.js）
    return d;
  };

  // ------------------------------------------------------------ 結果のボタンを押せるようにする時刻
  // うれしくて（いきおいで）テンキーの場所をたたき続ける子が、星の数・★・「ひらいた！」を見ないまま次の合戦へ飛ばないように：
  // 結果が出てから min たち、さいごにさわってから resQuiet たつまで押せない（長くても resMax まで）。静かになってからの最初のタップは、そのまま通る
  var openAt = 0, limitAt = 0, ready = true;
  R.guard = function (now, min) { openAt = now + min; limitAt = now + Tune.resMax; ready = false; KG.Platform.tapGuard(min); X.ui.resultReady(false); };
  R.touch = function (now) {                       // 画面にさわるたび（capture の pointerdown＝ボタンの処理より先）
    if (ready || now >= openAt) return;
    openAt = Math.max(openAt, Math.min(limitAt, now + Tune.resQuiet));
    KG.Platform.tapGuard(openAt - now);
  };
  R.tick = function (now) { if (!ready && now >= openAt) { ready = true; X.ui.resultReady(true); } };   // 押せるようになったら、ボタンがぽんと出る
})();
