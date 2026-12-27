/*
 * ズバッと！ほしがえし — 合戦の結果（集計・保存・結果の画面に渡す中身）。docs/spec-zuba.md §7・§8・§10
 * 画面は「いちばん大きいこと1つ（head）＋小さい1行（sub）」。小2の子は結果を1〜2秒しか見ないので、大事な1つが はなれて見ても分かるようにする：
 *   head の順：国とり ＞ 金の国 ＞ じこベスト ＞ おうかん ＞ なかま ＞ 全問正解 ＞ 開いたもの ＞ おだい ＞ わざの旗 ＞ 九九1もんの最高 ＞ 同じ式の「まえ → いま」＞ はじめての記録 ＞「あと少し」＞ はじめ → いま ＞ こんどは せいかい ＞ 続けて正解
 *   「あと少し」は、何も取れなかった回だけ。しかも本当に近いとき（tune.nearK まで）だけ。head に出したことは、sub にも左の戦場の帯にも くり返さない。
 *   開いたもの・なかまは、head にならない回も左の戦場に絵で出る（main.js の onResult）。流星タイムの問数は、合戦中の帯で言うので ここには出さない。
 * 正答率・★・全問正解は、まちがえずに答えた数（B.right）で数える。考えているうちに次のキーが光っただけの問題は、正解のうち
 *   （コンボ・速さ・学習の記録では、今までどおり「きれいな正解」に入れない）。
 * おうかん（★3つの上）と おだい（2しゅうめ から）は meta.js（crownLine / odaiLine）。どちらも物差しは「さいきんの自分」。
 * 自己ベストは合戦の形ごと（短い合戦どうし・5幕どうし。meta.js の M.bestOf）。お世辞は言わない（書くのは事実だけ）。
 * 秒の数字は、正直にくらべられるものだけを出す：
 *   「九九・たし算 1もん」＝ 答え2打までの即答型だけの中央値（問題のむずかしさがそろうので、合戦どうしでくらべられる）。くらべる相手は「はじめの3合戦の ふつう」
 *   「7×8　5.7 → 2.0びょう」＝ まえの日に つまずいた同じ式どうしで、いまが その式の ふだんより はっきり速いとき（acts.js の compareMs の real）。
 *     成長ノートが読めるように、遊んだ記録（logSession の行）にも grew: { q: 式, a: まえ ms, b: いま ms } で残す。画面の数字と同じ値。無い回は付けない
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

  // この合戦で上がった わざの旗：いちばん高い旗を1つ。{ name, flag }。くらべる相手は「これまでに取った いちばん高い旗」（同じ旗を2回もらわない）
  function newFlags(now, top, before) {
    var best = null, id;
    for (id in now) if (now[id] > Math.max(top[id] | 0, before[id] | 0) && (!best || now[id] > best.flag)) best = { name: skillName(id), flag: now[id] };
    return best;
  }

  function skillName(id) { var sk = KG.Learn.skill ? KG.Learn.skill(id) : null; return sk ? sk.short || sk.name || '' : ''; }
  function sec1(ms) { return (ms / 1000).toFixed(1); }

  // いちばん大きいこと：{ k: 種類（text.js の hd_◯◯ / near_◯◯）, args, tone: 'gold'（とった・自分をこえた）|'win'（なかま・開いたもの・おだい・旗）|'grow'（のびた）|'near'（あと少し）}
  // 金の札は「国とり・金の国・じこベスト・おうかん・全問正解」だけ（合戦の半分ほど）。どの回も金だと、いちばん うれしい回が ふつうに見える
  function pickHead(d) {
    var q = d.quick0 || d.quickPrev;
    if (d.news.all) return { k: 'all', args: [], tone: 'gold' };
    if (d.news.took) return { k: 'took', args: [ZB.Text.kuniName(d.news.took)], tone: 'gold' };
    if (d.news.gold) return { k: 'gold', args: [ZB.Text.kuniName(ZB.Stages.get(d.stage).kuni)], tone: 'gold' };
    if (d.best) return { k: 'best', args: [], tone: 'gold' };
    if (d.crown) return { k: 'crown', args: [], tone: 'gold' };
    if (d.friends.length) return { k: 'nakama', args: [d.friends[0].n], tone: 'win' };
    if (d.perfect) return { k: 'perfect', args: [], tone: 'gold' };
    if (d.news.unlocks.length) return { k: 'unlock', args: [ZB.Text.wearLong(d.news.unlocks[0].k, d.news.unlocks[0].id)], tone: 'win' };
    if (d.odai && d.odai.done) return { k: 'odai', args: [ZB.Text.odai(d.odai)], tone: 'win' };
    if (d.flags) return { k: 'flag', args: [d.flags.name, d.flags.flag], tone: 'win' };
    if (d.quickBest && q - d.quick >= 100) return { k: 'quick', args: [sec1(q), sec1(d.quick)], tone: 'grow' };
    if (d.shrink) return { k: 'shrink', args: [d.shrink.name, sec1(d.shrink.a), sec1(d.shrink.b)], tone: 'grow' };
    if (d.first) return { k: 'first', args: [], tone: 'near' };
    if (d.near) return { k: 'near_' + d.near.kind, args: [d.near.n, d.near.to], tone: 'near' };
    if (d.quick0) return { k: 'quick', args: [sec1(d.quick0), sec1(d.quick)], tone: 'grow' };
    if (d.fixed) return { k: 'fixed', args: [d.fixed.name], tone: 'grow' };
    if (d.streak >= 8) return { k: 'streak', args: [d.streak], tone: 'near' };
    return { k: 'ok', args: [d.ok], tone: 'near' };
  }
  // 下の1行（1つだけ）：head に出していないことのうち、大事な順に1つ。{ k, text の鍵, args, tone }
  function pickSub(d, h) {
    var c = [];
    function add(k, key, args, tone) { if (k !== h.k) c.push({ k: k, key: key, args: args || [], tone: tone || 'gold' }); }
    if (d.news.gold) add('gold', 'kuniGold', [ZB.Text.kuniName(ZB.Stages.get(d.stage).kuni)]);
    if (d.best) add('best', 'hudBestSub');
    if (d.shrink) add('shrink', 'resShrink', [d.shrink.name, sec1(d.shrink.a), sec1(d.shrink.b)], 'grow');
    if (d.friends.length && h.k !== 'nakama') add('nakama', 'resNakama', [d.friends.length]);
    if (d.odai && d.odai.done) add('odai', 'resOdai', [ZB.Text.odai(d.odai)]);
    if (d.flags) add('flag', 'resFlag', [d.flags.name, d.flags.flag]);
    if (d.news.dailyDone) add('daily', 'dailyDone', [], 'grow');
    if (h.tone !== 'gold' && h.tone !== 'win' && h.k.indexOf('near') !== 0 && d.near) { var t = ZB.T('near_' + d.near.kind, d.near.n, d.near.to); c.push({ k: 'near', text: t.join(' '), tone: 'note' }); }
    if (d.fixed) add('fixed', 'resFixed', [d.fixed.name], 'grow');
    if (d.quick0 && ZB.Text.kid) add('quick', 'resQuick', [sec1(d.quick0), sec1(d.quick)], 'grow');       // 小5は、下の表に いつも出ている
    if (d.nigeWon > 0) add('nige', 'resNigeWon', [d.nigeWon]);
    if (d.grow) add('grow', 'resGrow', [d.grow.name, sec1(d.grow.a), sec1(d.grow.b)], 'grow');
    if (d.nearFriend) add('friend', 'nearFriend', [d.nearFriend]);
    if (d.news.lvTo > d.news.lvFrom) add('lv', 'lvUp', [d.news.lvTo], 'note');
    if (!c.length) return null;
    if (!c[0].text) c[0].text = ZB.T.apply(null, [c[0].key].concat(c[0].args));
    return c[0];
  }

  R.show = function () {
    var b = X.B, save = X.save, profile = X.profile, med = Score.median(b.times), qms = b.quick.length >= Tune.quickMin ? Score.median(b.quick) : 0, prevQ = save.bestQuick | 0;
    var perfect = b.n > 0 && b.right === b.n, starsNow = G.learnNow().stars || {}, flags = newFlags(starsNow, save.flagTop || {}, b.stars0 || {});
    var prevBest = b.prevBest, first = !(prevBest > 0), quick0 = save.quick0 && save.quick0.length >= Tune.quickBase ? Score.median(save.quick0) : 0, isBest = !first && b.stars > prevBest;
    var st3 = Score.stars3({ n: b.n, ok: b.right, s: b.ranks.S, battles: save.battles }), od = ZB.Acts.odaiEnd(qms), now = performance.now(), wall = Date.now(), news = null;
    // 同じ式どうし（まえに つまずいた式が、速く解けた）：重い式を優先して1つ（「3×1 が速くなった」より「12÷2 が速くなった」）。小5の九九・わり算は、ほかに無いときだけ。重さが同じくらいなら、よく縮んだほう
    var shrink = null, fixed = null;
    function worth(x) { return x.w * 10 + Math.min(4, x.a / Math.max(1, x.b)) - (x.base ? 100 : 0); }
    b.shrink.forEach(function (x) { if (x.real && (!shrink || worth(x) > worth(shrink))) shrink = x; if (x.wrong && (!fixed || worth(x) > worth(fixed))) fixed = x; });
    try { KG.Learn.endSession(X.learn, wall); } catch (e) { console.warn('endSession', e); }
    var entry = { game: 'zuba', n: b.n, ok: b.right, avgMs: med == null ? 0 : Math.round(med), score: b.stars, rush: b.rush.count,
      ikioi: b.maxIkioi, sec: Math.round(((b.endAt || now) - b.t0) / 1000), stage: b.stage };
    if (shrink) entry.grew = { q: shrink.name, a: Math.round(shrink.a), b: Math.round(shrink.b) };
    // 旗ちょうの旗は、上がったぶんを覚えておく（いまの星が下がっても消さない）。合戦のはじめに持っていた旗も入れる（flagTop が無かったころの保存）
    var tops = {}, id; for (id in starsNow) tops[id] = Math.max(starsNow[id], (b.stars0 && b.stars0[id]) | 0);
    function apply(pr) {
      var s = Meta.load(pr);
      news = Meta.apply(s, { stage: b.stage, stars: b.stars, star3: st3.count, rush: b.rush.count, quick: qms, maxIkioi: b.maxIkioi, pace: b.pace, flags: tops,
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
    // 行き先：初めて とった合戦のあとは つぎへ進む。やり直し（もう とってある合戦）は、同じ合戦をもう1回
    var nx = news.next, advance = news.first && !!nx && nx.id !== b.stage, nu = Meta.nextUnlock(save), fled = ZB.Acts.pendingFled();
    var near = Score.near({ stars: b.stars, prevBest: isBest ? 0 : prevBest, crown: news.crownLine, crowned: news.crown, star: st3, n: b.n, shiro: advance && nx.n === 3 && !Meta.cleared(save, nx.id) });
    var d = {
      stars: b.stars, best: isBest, first: first, near: near, star3: st3, stage: b.stage, n: b.n, ok: b.right, streak: b.maxStreak, perfect: perfect,
      quick: qms, quick0: qms > 0 && quick0 - qms >= 150 ? quick0 : 0, quickPrev: prevQ, quickBest: qms > 0 && prevQ > 0 && Math.round(qms / 100) < Math.round(prevQ / 100),
      shrink: shrink, fixed: fixed, flags: flags, grow: grow, nigeWon: b.nige.won, nigeFled: fled, chase: fled > 0, friends: b.nige.nakama.slice(),
      crown: news.crown, crownLine: news.crownLine, odai: od, nearFriend: Meta.nearFriend(save, sum),
      news: news, advance: advance, target: advance ? nx.id : b.stage, unlock: nu,
    };
    d.head = pickHead(d); d.sub = pickSub(d, d.head);
    G.hud.show = false;
    G.hud.stars = b.stars;
    G.lastNews = news;
    G.setScene('result');
    // テンキーのあった場所に「もう1回」が出る。とどめのあとも画面をたたき続けている間は効かせない（main.js の G.touch → R.touch）
    R.guard(now, d.head.tone === 'gold' || d.head.tone === 'win' ? Tune.resMinNews : Tune.resMin);
    X.ui.showResult(d);
    G.log('result', { n: b.n, ok: b.right, clean: b.ok, miss: b.miss, stars: b.stars, score: b.stars, avgMs: entry.avgMs, quick: Math.round(qms), rush: b.rush.count, sec: entry.sec, best: isBest, perfect: perfect,
      head: d.head.k, sub: d.sub ? d.sub.k : '', grew: entry.grew ? [entry.grew.q, entry.grew.a, entry.grew.b] : null, crown: news.crown, line: news.crownLine, dry: save.noCrown | 0,
      odai: od ? od.k + ':' + od.n + ':' + news.odai : '', danger: b.danger.n, back: b.danger.back,
      stage: b.stage, star3: st3.count, nigeWon: b.nige.won, nigeFled: fled, nakama: d.friends.length, near: near ? near.kind : '', wait: nu ? nu.n : 0,
      lv: news.lvTo, took: news.took, unlock: news.unlocks.map(function (u) { return u.k + ':' + u.id; }).join(','), daily: news.daily, next: d.target, total: save.totalStars });
    if (news.took) G.log('kuni', { id: news.took });
    if (news.lap) G.log('lap', { lap: news.lap });
    if (news.unlocks.length) G.log('unlock', { n: news.unlocks.length, lv: news.lvTo });
    if (G.onResult) G.onResult(d);                 // 次の合戦の絵の準備（main.js）
    return d;
  };

  // ------------------------------------------------------------ 結果のボタンを押せるようにする時刻
  // うれしくて（いきおいで）テンキーの場所をたたき続ける子が、いちばん大きい知らせを見ないまま次の合戦へ飛ばないように：
  // 結果が出てから min たつまでと、たたき続けている間（前のさわりとの間が resTap より短い）は、指が resQuiet 止まるまで押せない（長くても resMax まで）。
  // 「もう1回」を押したくて トン・トンと押す子は待たせない：min を過ぎた次の1打は、必ず効く
  var openAt = 0, limitAt = 0, ready = true;
  R.guard = function (now, min) { openAt = now + min; limitAt = now + Tune.resMax; ready = false; KG.Platform.tapGuard(min); X.ui.resultReady(false); };
  // 画面にさわるたび（capture の pointerdown＝ボタンの処理より先）。gap = 前のさわりからの ms
  R.touch = function (now, gap) {
    if (ready || now >= openAt) return;
    if (gap < Tune.resTap) { openAt = Math.max(openAt, Math.min(limitAt, now + Tune.resQuiet)); KG.Platform.tapGuard(openAt - now); }
    X.ui.resultWait();                             // まだ押せない：ボタンが小さく ゆれる（こわれて見えないように）
  };
  R.tick = function (now) { if (!ready && now >= openAt) { ready = true; X.ui.resultReady(true); } };   // 押せるようになったら、ボタンがぽんと出る
})();
