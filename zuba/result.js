/*
 * ズバッと！ほしがえし — 合戦の結果（集計・保存・結果の画面に渡す中身）。docs/spec-zuba.md §7・§8・§10
 * 画面は「いちばん大きいこと1つ（head）＋小さい1行（sub）」。小2の子は結果を1〜2秒しか見ないので、大事な1つが はなれて見ても分かるようにする：
 * 取れなかった回（d.gate）は はっきり そう言う：near「門が あと すこし」（点が5割以上・一発が3分の1以上）／lost「とりでに にげこまれた」／soft「ゆっくり いこう」（3割を切った）。大きいボタンは「なおして とる！」（5問。全部できたら ごほうびも もらえる）。
 * 最高記録・おうかんは、一発（＋なおしで直した数）が tune.recordRate（8割）以上の回だけ（d.rec）。足りない回でも、なおしで届けば そこで記録になる。
 * 強敵（d.strong = { hp, left, won, lack: 8割まで あと何問 }）は、体力の のこりを いちばん大きく言う。
 *   自己ベスト（d.best）は head の順番に入らない：どの見出しの回でも、星の数の所が「前 3,903 → 7,860」と回る金の わくに かわる（ui.js の bestBox。docs/spec-final3.md 3.1）
 *   head の順（docs/spec-final.md 7.6）：ぜんぶの国 ＞ 強敵 ＞ なおして取った ＞（取れなかった）＞ 全問正解 ＞ 国を取った ＞ 金の国 ＞ おうかん ＞ 新しい なかま ＞ おしろを はじめて取った ＞ 前より +◯（自己ベストの のび） ＞
 *     あと少し（おうかんの線の 85% から・自己ベストまで 9割以上）＞ もっと なかよしに なった子 ＞ なおせた ＞ こんどは せいかい（小5は 秒が縮んだ式も）＞ おだい ＞ つづけて正解 ＞ ◯もん せいかい
 *   head に出したことは、sub にも左の戦場にも くり返さない。もらったもの（ごほうび）は、結果の画面より先に「もらった！」の画面で見せる（present.js。「つぎへ」を押すまで消えない）ので、head にしない。
 *   まちがえた問題は「きょうの なおし」（shared/naoshi.js）として左の戦場の下に最大3つ。自分で直すと 1つ +naoStars こ（おうかんに届くこともある）。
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

  function skillName(id) { var sk = KG.Learn.skill ? KG.Learn.skill(id) : null; return sk ? sk.short || sk.name || '' : ''; }
  function sec1(ms) { return (ms / 1000).toFixed(1); }

  // いちばん大きいこと：{ k: 種類（text.js の hd_◯◯ / near_◯◯）, args, tone: 'gold'（とった・自分をこえた）|'win'（なかま・おだい）|'grow'（直せた・のびた）|'near'（あと少し・ふつう）}
  function pickHead(d) {
    var q = d.quick0 || d.quickPrev, kid = ZB.Text.kid, st = ZB.Stages.get(d.stage), near = nearOf(d);
    if (d.strong) return d.strong.won ? { k: 'strong', args: [], tone: 'gold' } : d.strong.left > 0 ? { k: 'near_strong', args: [d.strong.left], tone: 'aim' } : d.strong.lack > 0 ? { k: 'strongRate', args: [d.strong.lack], tone: 'near' } : { k: 'strongLost', args: [], tone: 'near' };
    if (d.news.all) return { k: 'all', args: [], tone: 'gold' };
    if (d.taken) return { k: 'taken', args: [], tone: 'gold' };
    if (d.gate) return { k: d.gate === 'near' ? 'gate' : d.gate, args: [], tone: 'near' };          // まだ取れない：責めない。大きいボタンは「なおして とる！」
    if (d.perfect) return { k: 'perfect', args: [], tone: 'gold' };
    if (d.news.took) return { k: 'took', args: [ZB.Text.kuniName(d.news.took)], tone: 'gold' };
    if (d.news.gold) return { k: 'gold', args: [ZB.Text.kuniName(st.kuni)], tone: 'gold' };
    if (d.crown) return { k: 'crown', args: [], tone: 'gold' };
    // はじめて取った回は「とった！」を いちばん大きく（負けることがあるので、これが いちばんの知らせ）。おうかん・自己ベストまで あと1割の数は、そのすぐ下に黄色で（pickSub）
    if (d.joined > 0) return { k: 'nakama', args: [d.friends[0].n, false], tone: 'win' };
    if (d.news.first) return { k: 'castle', args: [ZB.Ti('stageKind', st.n - 1)], tone: 'win' };
    if (d.best && d.prevBest > 0) return { k: 'best', args: [d.stars - d.prevBest], tone: 'gold' };
    if (near) return { k: 'near_' + near.kind, args: [near.n], tone: 'aim' };
    if (d.friends.length) return { k: 'nakama', args: [d.friends[0].n, d.friends[0].more], tone: 'win' };
    if (d.solved > 0) return { k: 'solved', args: [d.solved], tone: 'grow' };
    if (d.fixed) return { k: 'fixed', args: [d.fixed.name], tone: 'grow' };
    if (!kid && d.shrink) return { k: 'shrink', args: [d.shrink.name, sec1(d.shrink.a), sec1(d.shrink.b)], tone: 'grow' };
    if (!kid && d.quickBest && q - d.quick >= 100) return { k: 'quick', args: [sec1(q), sec1(d.quick)], tone: 'grow' };
    if (d.odai && d.odai.done) return { k: 'odai', args: [ZB.Text.odai(d.odai)], tone: 'win' };
    if (d.streak >= 8) return { k: 'streak', args: [d.streak], tone: 'near' };
    return { k: 'ok', args: [d.ok], tone: 'near' };
  }
  // おうかん・自己ベストまで あと少し：記録に入れてよい回（一発＋直した が8割以上）だけ
  function nearOf(d) { return d.rec && d.near && (d.near.kind === 'crown' || d.near.kind === 'best') ? d.near : null; }
  // 下の1行（1つだけ。無ければ何も出さない）：head に出していないことのうち、大事な順に1つ。{ k, text, tone }
  function pickSub(d, h) {
    var c = [], near = nearOf(d);
    function add(k, key, args, tone) { if (k !== h.k) c.push({ k: k, key: key, args: args || [], tone: tone || 'gold' }); }
    if (d.strong && !d.strong.won) return d.strong.left > 0 ? { k: 'tip', text: ZB.T('strongTip'), tone: 'note' } : null;      // 負けた強敵：どうすれば もっと けずれるかを1行
    if (d.gate) return null;
    if (d.strong) return { k: 'strongLv', text: ZB.T('strongNext', ZB.Text.lordName(d.strong.kuni), d.strong.lv + 1), tone: 'grow' };      // 勝った：つぎは もっと強くなって もどってくる
    // 取った回・全問正解の回でも、おうかんの線の 85%・自己ベストの 9割をこえていれば、見出しのすぐ下に 黄色で数を
    if (near && h.tone !== 'aim') c.push({ k: 'near', text: ZB.T('near_' + near.kind, near.n).join(' '), tone: 'aim' });
    if (d.close && d.won) add('pinch', 'closeCall', [], 'gold');
    if (d.news.first && !d.news.took && h.k !== 'castle' && h.k !== 'taken') c.push({ k: 'castle', text: ZB.T('hd_castle', ZB.Ti('stageKind', ZB.Stages.get(d.stage).n - 1)).join(' '), tone: 'gold' });
    if (!d.rec && d.nao && d.nao.left().length && h.tone !== 'gold') add('rec', 'recNote', [], 'grow');
    if (d.news.took && !d.news.all) add('took', 'took', [ZB.Text.kuniName(d.news.took)]);
    if (d.news.gold) add('gold', 'kuniGold', [ZB.Text.kuniName(ZB.Stages.get(d.stage).kuni)]);
    if (d.crown && h.k !== 'gold') add('crown', 'hudCrown');
    if (d.joined > 0) add('nakama', 'resNakama', [d.joined]);
    else if (d.friends.length && h.k !== 'nakama') c.push({ k: 'nakama', text: ZB.T('hd_nakama', d.friends[0].n, true).join(' '), tone: 'gold' });
    if (d.mateUp) add('mate', 'mateUp', [d.mateUp.name]);
    if (d.odai && d.odai.done) add('odai', 'resOdai', [ZB.Text.odai(d.odai)]);
    if (d.news.dailyDone) add('daily', 'dailyDone', [], 'grow');
    if (d.fixed) add('fixed', 'resFixed', [d.fixed.name], 'grow');
    if (d.near && d.near.kind === 'starOk' && h.tone === 'near') c.push({ k: 'near', text: ZB.T('near_starOk', d.near.n, d.near.to).join(' '), tone: 'note' });
    if (d.nearFriend) add('friend', 'nearFriend', [d.nearFriend.name, d.nearFriend.today]);
    if (!c.length) return null;
    if (!c[0].text) c[0].text = ZB.T.apply(null, [c[0].key].concat(c[0].args));
    return c[0];
  }
  // 大きいボタンの役（ui.js が字と行き先を決める）：take なおして とる ／ map 地図を見る（国を取った）／ aim もう1回 ねらう ／ next つぎへ ／ again もう1回
  function pickMain(d, h) {
    if (d.strong && !d.strong.won) return d.strong.left > 0 && d.strong.left <= canAdd(d) && !(d.strong.lack > 0) ? 'take' : 'dare';      // 直した星で とどくなら「なおして とる！」、とどかなければ「もう1回 いどむ！」
    if (d.gate) return todo(d).length ? 'take' : 'again';
    if (d.news.took || d.strong) return 'map';
    if (h.tone === 'aim' || (nearOf(d) && d.near.kind === 'crown')) return 'aim';
    return d.advance ? 'next' : 'again';
  }
  // こんど直す問題（最大5）。取れなかった合戦は、写した式が5問に足りなければ 自分で直した式も足す（小2。shared/naoshi.js の left(need)）
  function todo(d) { return d.nao ? d.nao.left(!d.won ? 5 : 0).slice(0, 5) : []; }
  R.todo = todo;
  // なおしで足せる星（今回の1組を ぜんぶ直したとき）
  function canAdd(d) { return todo(d).length * Tune.naoStars; }
  function finish(d) { d.head = pickHead(d); d.sub = pickSub(d, d.head); d.main = pickMain(d, d.head); return d; }

  R.show = function () {
    X.help.opts({ still: true }); X.help.echo(null);
    var b = X.B, save = X.save, profile = X.profile, med = Score.median(b.times), qms = b.quick.length >= Tune.quickMin ? Score.median(b.quick) : 0, prevQ = save.bestQuick | 0;
    var perfect = b.n > 0 && b.right === b.n, starsNow = G.learnNow().stars || {}, who = ZB.Meta.heroOf(save, profile);
    var prevBest = b.prevBest, first = !(prevBest > 0), quick0 = save.quick0 && save.quick0.length >= Tune.quickBase ? Score.median(save.quick0) : 0, isBest = !first && b.stars > prevBest;
    var st3 = Score.stars3({ n: b.n, ok: b.right, own: b.own, won: b.won }), od = ZB.Acts.odaiEnd(qms), now = performance.now(), wall = Date.now(), news = null;
    // 同じ式どうし（まえに つまずいた式が、速く解けた）：重い式を優先して1つ（「3×1 が速くなった」より「12÷2 が速くなった」）。小5の九九・わり算は、ほかに無いときだけ。重さが同じくらいなら、よく縮んだほう
    var shrink = null, fixed = null;
    function worth(x) { return x.w * 10 + Math.min(4, x.a / Math.max(1, x.b)) - (x.base ? 100 : 0); }
    b.shrink.forEach(function (x) { if (x.real && (!shrink || worth(x) > worth(shrink))) shrink = x; if (x.wrong && (!fixed || worth(x) > worth(fixed))) fixed = x; });
    // 出題エンジンの1回を しめる：一発・自分で直した・ヒント・写した の数と、本気度
    var run = { heat: 0, up: false, n: b.n, first: b.right, fixed: b.own - b.right, hint: 0, copy: b.nCopy }, e2 = null;
    try { e2 = KG.Learn.end(X.learn, { now: wall }); } catch (e) { console.warn('end', e); }
    if (e2 && e2.n === b.n) run = e2; else if (e2) { run.heat = e2.heat; run.up = e2.up; }
    var heavy = run.copied === true || run.copy * 2 > b.n;                // 写した問題が半分をこえた：つぎのごほうびの数え方を 進めない（docs/spec-final3.md 1章）
    var rec = b.n > 0 && b.right >= Tune.recordRate * b.n - 1e-9, left = b.strong ? Math.max(0, b.hp - b.stars) : 0, lack = 0;
    if (b.strong) lack = Math.max(0, Math.ceil(Tune.strong.rate * b.n - b.pts - 1e-9));
    if (!rec || b.strong) isBest = false;
    var entry = { game: 'zuba', n: b.n, ok: b.right, first: run.first, fixed: run.fixed, copy: run.copy, avgMs: med == null ? 0 : Math.round(med), score: b.stars, rush: b.rush.count,
      ikioi: b.maxIkioi, sec: Math.round(((b.endAt || now) - b.t0) / 1000), stage: b.stage, hero: who };
    if (b.strong) entry.strong = b.won ? 1 : 0;
    if (!b.won) entry.lost = 1;
    if (shrink) entry.grew = { q: shrink.name, a: Math.round(shrink.a), b: Math.round(shrink.b) };
    // 旗ちょうの旗は、上がったぶんを覚えておく（いまの星が下がっても消さない）。合戦のはじめに持っていた旗も入れる（flagTop が無かったころの保存）
    var tops = {}, id; for (id in starsNow) tops[id] = Math.max(starsNow[id], (b.stars0 && b.stars0[id]) | 0);
    function apply(pr) {
      var s = Meta.load(pr);
      if (b.strong) news = Meta.applyStrong(s, { kuni: ZB.Stages.get(b.stage).kuni, stage: b.stage, stars: b.stars, won: b.won, hp: b.hp, copyHeavy: heavy, beat: b.beats.length >= 4 ? Score.median(b.beats) : 0, maxIkioi: b.maxIkioi, flags: tops, nigeWon: b.nige.won, nakama: b.nige.nakama }, wall);
      else news = Meta.apply(s, { rec: rec, copyHeavy: heavy, stage: b.stage, stars: b.stars, star3: st3.count, beat: b.beats.length >= 4 ? Score.median(b.beats) : 0, plan: b.plan, rush: b.rush.goal ? 0 : b.rush.count, rushKeen: !!b.rush.keen, kiwa: b.kiwa, quick: qms, maxIkioi: b.maxIkioi, pace: b.pace, flags: tops,
        nigeWon: b.nige.won, nakama: b.nige.nakama, miss: b.wrong, streak: b.maxStreak, kami: b.maxKami, kuzure: b.kuzure, parry: b.war.won, odai: !!od && od.done }, wall);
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
    if (!news) news = { won: b.won !== false, gate: false, first: false, took: '', all: false, lap: 0, crown: false, crownLine: 0, crownNew: false, gold: false, odai: '', lvFrom: 1, lvTo: 1, unlocks: [], daily: 0, dailyDone: false, next: Meta.next(save) };

    var sum = null;
    try { sum = KG.Learn.summary(X.learn, wall); } catch (e) { sum = null; }
    // なかまが育ったか（計算の★が ふえた）：いちばん育った1人
    var grow0 = ZB.Art.grow || {}, grow1 = Meta.growAll(save, sum), mateUp = null;
    Object.keys(grow1).forEach(function (k) { if (grow0[k] != null && grow1[k] > grow0[k] && (!mateUp || grow1[k] > mateUp.stage)) mateUp = { id: k, name: ZB.Text.foe(k), stage: grow1[k] }; });
    ZB.Art.grow = grow1;
    // 行き先：初めて とった合戦のあとは つぎへ進む。やり直し（もう とってある合戦）は、同じ合戦をもう1回
    var nx = news.next, advance = news.first && !b.strong && !!nx && nx.id !== b.stage, nu = Meta.nextUnlock(save), fled = ZB.Acts.pendingFled();
    var near = b.strong ? null : Score.near({ stars: b.stars, prevBest: isBest ? 0 : prevBest, crown: news.crownLine, crowned: news.crown, star: st3, n: b.n, shiro: advance && nx.n === 3 && !Meta.cleared(save, nx.id) });
    var d = {
      stars: b.stars, best: isBest, prevBest: prevBest, first: first, near: near, star3: st3, stage: b.stage, n: b.n, ok: b.right, streak: b.maxStreak, perfect: perfect,
      quick: qms, quick0: qms > 0 && quick0 - qms >= 150 ? quick0 : 0, quickPrev: prevQ, quickBest: qms > 0 && prevQ > 0 && Math.round(qms / 100) < Math.round(prevQ / 100),
      shrink: shrink, fixed: fixed, nigeWon: b.nige.won, nigeFled: fled, friends: b.nige.nakama.slice().sort(function (p, q) { return (p.more ? 1 : 0) - (q.more ? 1 : 0); }), joined: b.nige.nakama.filter(function (x) { return !x.more; }).length,
      mateUp: mateUp, crown: news.crown, crownLine: news.crownLine, odai: od, nearFriend: Meta.nearFriend(save, sum),
      news: news, advance: advance, target: (advance || b.strong) && nx ? nx.id : b.stage, unlock: nu,
      won: news.won, gate: news.gate && !b.strong ? ZB.Acts.softness() : '', gold: st3.gold, own: b.own, nao: b.nao, flagsLeft: b.flags, words: b.words,
      run: run, rec: rec, right0: b.right, close: !!b.won && ZB.Acts.close(), heatUp: !!run.up && !b.strong && save.battles >= 3,
      strong: b.strong ? { kuni: ZB.Stages.get(b.stage).kuni, hp: b.hp, left: left, lack: lack, won: !!b.won, lv: news.strong ? news.strong.lv : 1 } : null, dareAt: '',
      kiwa: b.kiwa,
      // はじめて会えるようになった（小5は★2・小2は★3で勝った）：'new' ＝ 大きいボタンを2つ（強敵に挑む／つぎへ）。もう知っている子には、まだ勝っていない相手がいれば 小さいボタンで
      dare: '',
    };
    if (!b.strong && news.won && (nx = ZB.Strong.target(save, ZB.Stages.get(b.stage).kuni)) && !ZB.Strong.won(save, nx)) { d.dare = save.strongOn === save.battles ? 'new' : 'old'; d.dareAt = nx; }
    finish(d);
    last = d;
    G.hud.show = false;
    G.hud.stars = b.stars;
    G.lastNews = news;
    G.setScene('result');
    // テンキーのあった場所に「もう1回」が出る。とどめのあとも画面をたたき続けている間は効かせない（main.js の G.touch → R.touch）
    // もらったものがある回は、先に「もらった！」（present.js。「つぎへ」を押すまで 消えない）。それから 結果の画面・なおしの紙（順番で決める。時間では決めない）
    function show() { R.guard(performance.now(), d.head.tone === 'gold' || d.head.tone === 'win' || d.head.tone === 'aim' ? Tune.resMinNews : Tune.resMin); X.ui.showResult(d); if (G.onShown) G.onShown(d); }
    if (news.unlocks.length && G.onGift) G.onGift(d, show); else show();
    G.log('result', { n: b.n, ok: b.right, clean: b.ok, miss: b.miss, stars: b.stars, score: b.stars, avgMs: entry.avgMs, quick: Math.round(qms), rush: b.rush.count, sec: entry.sec, best: isBest, perfect: perfect,
      head: d.head.k, main: d.main, nao: d.nao ? d.nao.count() : 0, sub: d.sub ? d.sub.k : '', grew: entry.grew ? [entry.grew.q, entry.grew.a, entry.grew.b] : null, crown: news.crown, line: news.crownLine, dry: save.noCrown | 0,
      odai: od ? od.k + ':' + od.n + ':' + news.odai : '', danger: b.war.n, back: b.war.won,
      stage: b.stage, strong: b.strong, lvS: d.strong ? d.strong.lv : 0, dare: d.dare, hp: b.hp, left: left, hold: save.hold | 0, heat: run.heat, up: run.up, pts: Math.round(b.pts * 10) / 10, first: run.first, fixed: run.fixed, hint: run.hint, copy: run.copy, rec: rec, star3: st3.count, won: news.won, gate: d.gate, own: b.own, flags: b.flags, threat: b.war.n, parry: b.war.won, flagLost: b.war.lost, steps: b.war.steps, held: b.war.held, pinch: b.wasPinch, revs: b.revs, last: b.last.used ? (b.last.ok >= b.last.need ? 'win' : 'lose') : '', waza: b.waza.n, plan: b.plan.id, odd: b.plan.odd, words: b.words, nigeWon: b.nige.won, nigeFled: fled, nakama: d.friends.length, near: near ? near.kind : '', wait: nu ? nu.n : 0,
      lv: news.lvTo, took: news.took, unlock: news.unlocks.map(function (u) { return u.k + ':' + u.id; }).join(','), daily: news.daily, next: d.target, total: save.totalStars });
    if (news.took) G.log('kuni', { id: news.took });
    if (news.lap) G.log('lap', { lap: news.lap });
    if (news.unlocks.length) G.log('unlock', { n: news.unlocks.length, lv: news.lvTo });
    if (G.onResult) G.onResult(d);                 // 次の合戦の絵の準備（main.js）
    return d;
  };

  // ------------------------------------------------------------ なおし（docs/spec-final.md 6 章・7.3。画面は shared/naoshi.js、開くのは ui.js）
  // なおしが終わった：r = KG.Naoshi の onDone。直せた数だけ星を足す（おうかんの線を こえたら、おうかんも もらえる）。
  // 取れなかった合戦（gate）で 今回出した分を全部直せたら（r.all）、おしろを取る。戻り値 { d: 作り直した中身, add: 足した星, crown: いま おうかんを取ったか, took: いま おしろを取ったか }
  var last = null;
  R.solved = function (r) {
    var d = last, save = X.save, o = null, add = (r.solved | 0) * Tune.naoStars, got = null, was, q, held = false, more = [];
    if (!d) return null;
    d.solved = (d.solved | 0) + (r.solved | 0);
    was = d.rec; d.rec = d.rec || (!d.strong && d.right0 + d.solved >= Tune.recordRate * d.n - 1e-9);      // 直したら 8割に届いた：この合戦が 記録に入る
    if (add && !d.strong) {
      got = Meta.addStars(save, d.stage, add, d.crownLine, d.rec, d.rec && !was);
      if (got.best && !d.best) d.best = held = true;
      d.stars += add; X.B.stars = d.stars; G.hud.stars = d.stars;
      if (got.crown) d.crown = true;
      if (d.near && d.near.kind === 'crown' && got.crown) d.near = null; else if (d.near && (d.near.kind === 'crown' || d.near.kind === 'best')) { d.near.n -= add; if (d.near.n <= 0) d.near = null; }
    } else if (add) { d.stars += add; X.B.stars = d.stars; G.hud.stars = d.stars; save.totalStars = (save.totalStars | 0) + add; }
    o = X.profile.sessions; o = o && o[o.length - 1];                // 遊んだ記録も そろえる（成長ノートと同じ数に）。nao = なおしを ぜんぶ やった（絵にっきのシール）
    if (o && o.game === 'zuba' && o.stage === d.stage && o.score >= 0) { o.score += add; if (r.all) o.nao = true; }
    o = null;
    // 写した問題が半分をこえた回：3もん なおしたら、ごほうびの数え方も進む（約束の回だったら いま もらえる）
    if (save.hold > 0 && r.solved > 0 && !(d.strong && !d.strong.won)) { save.hold = Math.max(0, save.hold - r.solved); if (!save.hold) { more = Meta.giftBack(save); d.back = true; } }
    if (d.strong && !d.strong.won) {
      d.strong.left = Math.max(0, d.strong.hp - d.stars); ZB.Strong.lastLost(save, d.strong.kuni, d.strong.left, Date.now());
      if (r.all && !d.strong.left && !(d.strong.lack > 0) && (q = ZB.Strong.takeAfter(save, d.strong.kuni, Date.now()))) {
        d.strong.won = d.won = true; d.news.won = true;
        d.news.unlocks = q.gift ? [{ k: q.gift.split(':')[0], id: q.gift.split(':')[1], plus: false, strong: true, prev: q.prev }] : [];
        d.news.unlocks = d.news.unlocks.concat(Meta.giftBack(save));      // 勝った回と同じに、ごほうびの数にも入れる
        o = { strong: true, unlocks: d.news.unlocks };
      }
    } else if (d.gate && r.all && (o = R.take(d.back))) {
      d.gate = ''; d.taken = !o.took; d.won = true; d.star3 = { count: 1, gold: false, needOk: 0, next: 0, may: 0 };
      d.news.first = true; d.news.took = o.took; d.news.all = o.all; d.news.lap = o.lap; d.news.next = o.next; d.news.unlocks = more.concat(o.unlocks || []);
      d.unlock = Meta.nextUnlock(save);
      d.advance = !!o.next && o.next.id !== d.stage; d.target = d.advance ? o.next.id : d.stage;
      G.lastNews = d.news;
    } else if (more.length) { d.news.unlocks = more; o = { gift: true, unlocks: more }; }
    G.softSave();
    G.log('naoshi', { asked: r.asked, solved: r.solved, all: r.all, add: add, took: !!o && !o.gift, best: held, crown: !!(got && got.crown), rec: d.rec, gift: o && o.unlocks ? o.unlocks.length : 0 });
    // gift ＝ 直して もらえたものがある：画面（ui.js）が、結果にもどる前に「もらった！」を出す
    return { d: finish(d), add: add, crown: !!(got && got.crown), best: held, took: !!o && !o.gift, gift: !!(o && o.unlocks && o.unlocks.length) };
  };
  // おしろを取って保存する。戻り値 { took: 取った国の id, all, lap, next: つぎのステージ }（もう取ってあれば null）
  R.take = function (counted) {
    var o = Meta.takeAfter(X.save, X.stage.id, null, counted);
    if (!o) return null;
    G.log('take', { stage: X.stage.id, took: o.took, next: o.next && o.next.id });
    if (o.took) G.log('kuni', { id: o.took });
    if (o.lap) G.log('lap', { lap: o.lap });
    return o;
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
