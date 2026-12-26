/*
 * ズバッと！ほしがえし — 合戦の結果（集計・保存・結果の画面に渡す中身）。docs/spec-zuba.md §7・§8・§10
 * 自己ベストはステージ（合戦）ごと。お世辞は言わない：祝うのは自己ベストのときだけ。「あと少し」は いちばん近いものを1つだけ。
 * 保存の形と、地図・レベル・解放・きょうのぶんの進め方は meta.js（ZB.Meta.apply が「知らせ」を返す）。
 * 大きいボタンの行き先（d.target）：このステージを初めて とったなら つぎの合戦へ（「つぎへ！」）、やり直しなら同じ合戦（「もう1回！」）。
 * 国を取った合戦のあとは、地図へのボタンを大きくする（地図が その子の色に塗られる所を見せる）。
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var Score = ZB.Score, Meta = ZB.Meta;
  var G = ZB.Game, X = G.X;
  var R = (ZB.Result = {});

  function skillName(id) { var sk = KG.Learn.skill ? KG.Learn.skill(id) : null; return sk ? sk.short || sk.name || '' : ''; }

  R.show = function () {
    var b = X.B, save = X.save, profile = X.profile, med = Score.median(b.times);
    var prevBest = b.prevBest, first = !(prevBest > 0), isBest = !first && b.stars > prevBest, prevRush = save.bestRush || 0;
    var st3 = Score.stars3({ n: b.n, ok: b.ok, s: b.ranks.S }), now = performance.now(), wall = Date.now(), news = null;
    try { KG.Learn.endSession(X.learn, wall); } catch (e) { console.warn('endSession', e); }
    var entry = { game: 'zuba', n: b.n, ok: b.ok, avgMs: med == null ? 0 : Math.round(med), score: b.stars, rush: b.rush.count,
      ikioi: b.maxIkioi, sec: Math.round(((b.endAt || now) - b.t0) / 1000), stage: b.stage };
    function apply(pr) {
      var s = Meta.load(pr);
      news = Meta.apply(s, { stage: b.stage, stars: b.stars, star3: st3.count, rush: b.rush.count, maxIkioi: b.maxIkioi, pace: b.pace,
        nigeWon: b.nige.won, nakama: b.nige.nakama }, wall);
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
    if (!news) news = { first: false, took: '', all: false, lvFrom: 1, lvTo: 1, unlocks: [], daily: 0, dailyDone: false, next: Meta.next(save) };

    // のびた所（同じスキルどうしの比較だけ）：いちばん縮んだもの1つ
    var grow = null;
    b.grown.forEach(function (x) { if (!grow || x.a - x.b > grow.a - grow.b) grow = x; });
    if (grow) grow.name = skillName(grow.skill);
    // スキル別の秒（小5の画面用）：この合戦で多く解いたものから3つ
    var skills = Object.keys(b.bySkill).map(function (id) { return { name: skillName(id), n: b.bySkill[id].length, ms: Score.median(b.bySkill[id]) }; })
      .filter(function (s) { return s.n >= 2 && s.name; }).sort(function (x, y) { return y.n - x.n; }).slice(0, 3);
    // 行き先：初めて とった合戦のあとは つぎへ進む。やり直し（もう とってある合戦）は、同じ合戦をもう1回
    var nx = news.next, advance = news.first && !!nx && nx.id !== b.stage, nu = Meta.nextUnlock(save);
    var near = isBest ? null : Score.near({ stars: b.stars, prevBest: prevBest, star: st3, n: b.n, total: save.totalStars,
      unlock: nu ? { left: nu.left, k: nu.item.k, id: nu.item.id } : null, shiro: advance && nx.n === 3 && !Meta.cleared(save, nx.id) });
    var d = {
      stars: b.stars, best: isBest, first: first, near: near, star3: st3,
      med: med, n: b.n, ok: b.ok, rush: b.rush.count, rushBest: !!b.rush.best, rushPrev: prevRush, grow: grow, skills: skills,
      nigeWon: b.nige.won, nigeFled: ZB.Acts.pendingFled(), nakama: b.nige.nakama.length, chase: ZB.Acts.pendingFled() > 0,
      level: Score.level(save.totalStars), stage: b.stage,
      news: news, advance: advance, target: advance ? nx.id : b.stage, unlock: nu, lvFrac: lvFrac(save.totalStars),
    };
    G.hud.show = false;
    G.hud.stars = b.stars;
    G.lastNews = news;
    G.setScene('result');
    KG.Platform.tapGuard(400);   // テンキーのあった場所に「もう1回」が出る。押しまちがい防止
    X.ui.showResult(d);
    G.log('result', { n: b.n, ok: b.ok, miss: b.miss, stars: b.stars, score: b.stars, avgMs: entry.avgMs, rush: b.rush.count, sec: entry.sec, best: isBest,
      stage: b.stage, star3: st3.count, nigeWon: b.nige.won, nigeFled: d.nigeFled, nakama: d.nakama, near: near ? near.kind : '',
      lv: news.lvTo, took: news.took, unlock: news.unlocks.map(function (u) { return u.k + ':' + u.id; }).join(','), daily: news.daily, next: d.target, total: save.totalStars });
    if (news.took) G.log('kuni', { id: news.took });
    if (news.unlocks.length) G.log('unlock', { n: news.unlocks.length, lv: news.lvTo });
    if (G.onResult) G.onResult(d);                 // 次の合戦の絵の準備（main.js）
    return d;
  };

  // いまのレベルの中で、どこまで来たか（0〜1。結果の画面と地図のレベルの棒）
  function lvFrac(total) { var lv = Score.level(total | 0); return lv.need > 0 ? Math.max(0, Math.min(1, lv.have / lv.need)) : 0; }
  R.lvFrac = lvFrac;
})();
