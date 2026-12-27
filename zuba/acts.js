/*
 * ズバッと！ほしがえし — 幕の進行（① 先陣 → ② 一騎打ち → ③ 流星タイム → ④ 大乱戦 → ⑤ 総大将）と にげ武将
 * game.js から呼ばれる：begin（合戦のはじめ）/ pick（次の問題）/ onPresent（問題が出た）/ strike（正解の一撃）/ advance（幕を進める）/ tick（毎フレーム）。
 * 時間で区切る幕（①③④）は「時間を過ぎた次の正解」で終わる。流星タイムも同じ：12 秒たったとき画面に出ている1問が「ラスト1発」で、
 * それが落ちてから問数を言って締める（打っている途中で おわり、続きの正解が ふつうの一撃になる、をなくす）。問題数で区切る幕（②⑤）も、長引いたら次の正解で切り上げる
 * （ゆっくりな子でも合戦が 170 秒以内に終わり、総大将まで届くように）。
 * にげ武将＝復習（SRS）の顔：まちがえた問題は覆面のモクモクが持って逃げ、同じ合戦の中・次の合戦・あした…と、もどってくる。
 * 勝つたびに旗が銅 → 銀 → 金、卒業（review.cleared）で「まいった！」→ なかま。
 * 帯（大きい字）は「幕の変わり目・なかま・総くずれ・記録」だけ。にげ武将の出入りは、はじめの数回を過ぎたら名札と旗の絵と小さな字で見せる
 *   （帯が一撃の絵にかぶると、いちばん見てほしい「正解した瞬間」がかくれ、3日目には読まれなくなる）。
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var Tune = ZB.Tune, Score = ZB.Score, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, Sfx = ZB.Sfx, T = ZB.T;
  var G = ZB.Game, X = G.X;
  var A = (ZB.Acts = {});
  var forced = [];               // 開発用：次に出す問題を指定する（debug.force）

  function label(text, style) { return Art.label(text, style); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function skillOf(p) { return KG.Learn.skill ? KG.Learn.skill(p.skill) : null; }

  // ------------------------------------------------------------ 合戦のはじめ
  A.begin = function (B) {
    var st = X.stage, gk = G.gradeKey(), gen = st.gen || {};
    // duel.skill = 武将が名乗った計算（2問目からも同じ計算を頼む）、shown = いま名札に出ている計算
    // name = 名乗った名前、easy = つぎの1問は やさしい型で決着（1問目に長くかかった）
    B.duel = { left: 0, total: 0, made: false, startAt: 0, pre: false, preAt: 0, skill: '', shown: '', owe: false, easy: false };
    B.rush = { on: false, done: false, startAt: 0, lastTick: 0, left: Tune.rushMs, count: 0, best: false, last: false };
    B.melee = { on: !!st.melee, ms: Tune.meleeMs, i: 0 };
    // 総大将のくせ（stages.js の gen）：連撃の数・層・即答型だけか。tiers があれば、層を順にくり返す（ふたご）
    B.gen = { step: 0, combo: gen.combo || Tune.genCombo[gk] + (gen.comboAdd | 0), tier: gen.tier || Tune.genTier[gk], tiers: gen.tiers || null, own: !!(gen.tier || gen.tiers),
      quick: !!gen.quick, kuse: gen.kuse || '', startAt: 0, minHits: 2, slow: false, top: 0 };      // top = 連撃で いちばん大きかった一撃の星
    B.gen.std = Tune.genCombo[gk];
    B.vanRv = Tune.vanReviewAfter[(X.save.battles | 0) % Tune.vanReviewAfter.length];
    B.seen = {};                 // この合戦で、その式が出た回数
    B.ones = 0;                  // 1×□・□×1 が出た数
    B.nSkill = {}; B.nLight = 0; B.nBase = {};   // 計算ごとの出た数・やさしすぎる計算（tune.light）の数・小5の基礎（tune.baseSkills）の幕ごとの数
    B.copied = {};               // 答えを写して終わった、重い式（この合戦の群れの幕には もう出さない）
    B.bandAt = 0;                // これより前には、つぎの話の帯を出さない（大きい一撃の絵に かぶせない）
    B.slow = B.kidPace >= Tune.slowPace;         // 目安よりゆっくりな子か
    B.fleeing = null; B.intro = null;
    B.odai = ZB.Meta.odaiLine(X.save, st);       // おだい（2しゅうめ から）：{ k, n }
    if (B.odai) { B.odai.done = B.odai.lost = false; B.odai.now = 0; B.odai.said = false; }
    // きょうの1合戦目は、ゆっくりな子の一騎打ちを 筆算3問から始めない（2日目の最初がいちばん重かった）
    B.softStart = !B.firstEver && B.slow && ZB.Meta.today(X.save) === 0;
    B.rv = { n: 0, since: 9 };   // にげ武将の割り込み（この幕での数・前の割り込みからの問題数）
    B.nige = { fled: [], won: 0, lost: 0, nakama: [], slowUsed: false };
    B.shrink = [];               // まえより速く解けた式 [{ name, a: まえ ms, b: いま ms }]
    B.lastLight = false;         // 直前の問題が、やさしすぎる計算だったか
    B.calmNext = false;          // つぎの1問は時間の圧をかけない（はじめて なかまになった所を見てもらう）
  };

  // 幕の話の帯（武将の名乗り・気絶・とどめ など）。直前の一撃が大きかったら（B.bandAt）、その絵を味わってから出す。問題は もう出ている
  function band(main, sub, d) {
    var B = X.B, ph = B.phase, step = B.gen.step, wait = B.bandAt - performance.now();
    if (!(wait > 30)) { Fx.setBanner(main, sub, d); return; }
    G.after(wait, function () { if (X.B === B && B.phase === ph && B.gen.step === step) Fx.setBanner(main, sub, d); });
  }

  // ------------------------------------------------------------ 出題
  function ask(tier, extra) {
    var o = { tier: tier, now: Date.now(), rng: X.rng }, k;
    if (extra) for (k in extra) o[k] = extra[k];
    return KG.Learn.next(X.learn, o);
  }

  // 気に入らない問題（bad）なら、出さなかったことにして引き直す（n 回まで。見送った式は、つぎに頼むとき外しておく）
  function askUntil(tier, extra, bad, n) {
    var o = {}, k, p;
    for (k in extra) o[k] = extra[k];
    o.avoid = (o.avoid || []).slice();
    p = ask(tier, o);
    while (p && n-- > 0 && bad(p) && KG.Learn.discard(X.learn, p)) { o.avoid.push(p.key); p = ask(tier, o); }
    return p;
  }
  function stdOf(p) { return KG.Learn.par(X.learn, p).std; }
  // 1×□・□×1（九九の いちばん軽いもの）
  function isOne(p) { return /^mul_(mix|\d)/.test(p.skill) && /(^1 ?×)|(× ?1$)/.test(String(p.text)); }
  function tooManyOnes(p) { return X.B.ones >= Tune.onesMax && isOne(p); }
  // この合戦では もう多すぎる計算か（同じ計算・やさしすぎる計算・小5の基礎。上限は tune.js）
  function tooMuch(q) {
    var B = X.B, n = X.save.battles | 0, g5 = G.gradeKey() === 5;
    if (tooManyOnes(q)) return true;
    if (B.firstEver) return false;
    if (Tune.light[q.skill] && n >= Tune.lightMaxFrom && B.nLight >= Tune.lightMax + (B.phase === 'rush' && B.slow ? 1 : 0)) return true;      // ゆっくりな子の流星タイムだけ、もう1問
    if (g5) return !!Tune.baseSkills[q.skill] && n >= Tune.lightFrom && B.phase !== 'rush' && (B.nBase[B.phase] | 0) >= Tune.baseMax;
    return (B.nSkill[q.skill] | 0) >= Tune.sameMax;
  }
  // すぐ答えの出る問題。やさしすぎる計算（tune.light）が2問つづくときは引き直す
  // （生まれて初めての合戦と、目安よりゆっくりな子の はじめの数合戦は、そのまま：やさしい計算の連打が、その子の「なぎ払う」になる）
  // bad = ほかに ことわる理由（省ける）
  function askQuick(tier, extra, bad) {
    var o = { quick: true }, k, B = X.B, p, strict = !B.firstEver && (!B.slow || X.save.battles >= Tune.lightFrom);
    for (k in extra) o[k] = extra[k];
    p = askUntil(tier, o, function (q) { return (strict && B.lastLight && Tune.light[q.skill]) || tooMuch(q) || (bad && bad(q)); }, Tune.quickTry);
    B.lastLight = !!(p && Tune.light[p.skill]);
    return p;
  }
  // 小2：解いた数が とびぬけて少ない九九の段（苦手な段ほど、やさしい層に出てこない）。無ければ ''
  function thinDan() {
    var sum, a;
    if (G.gradeKey() === 5 || X.B.firstEver) return '';
    try { sum = KG.Learn.summary(X.learn, Date.now()); } catch (e) { return ''; }
    a = sum.skills.filter(function (s) { return /^mul_[2-9]$/.test(s.id) && s.unlocked; }).sort(function (x, y) { return x.n - y.n; });
    return a.length >= 4 && a[0].n < a[a.length >> 1].n * Tune.thinK ? a[0].id : '';
  }
  function askThin(tier) { var id = thinDan(), p = id ? ask(tier, { quick: true, skill: id }) : null; if (p) X.B.lastLight = false; return p; }
  // 復習を頼む。この合戦で もう seenMax 回出た式は頼まない（1つの苦手に合戦の3割を使わない）。
  // light = 重い相手（std が上限をこえる）は見送って、もう1つ軽い相手をさがす（重い相手は、圧のない一騎打ちの前か「じっくり」に出す）
  function askReview(light) {
    var B = X.B, crowd = B.phase !== 'duel' && !(B.phase === 'gen' && B.gen.step >= B.gen.combo), p, i;     // 群れの幕と連撃：答えを写したばかりの重い式は、翌日に回す
    var over = Object.keys(B.seen).filter(function (k) { return B.seen[k] >= Tune.seenMax || (crowd && B.copied[k]); });
    function bad(q) { return over.indexOf(q.key) >= 0 || (light && stdOf(q) > light); }
    for (i = 0; i < 2; i++) {
      p = ask('review', { avoid: over.slice() });
      if (!p || !bad(p)) return p;
      if (!KG.Learn.discard(X.learn, p)) return p;
      if (over.indexOf(p.key) < 0) { over.push(p.key); if (B.phase === 'van') B.duel.owe = true; }
    }
    return null;
  }
  // 一騎打ちの1問目（＝武将の名前になる計算）：いま伸ばしている計算のうち、その子に やさしすぎないもの
  function askBoss() {
    var B = X.B, g5 = G.gradeKey() === 5, p, id, i, fb = Tune.firstBoss[G.gradeKey()];
    function dull(q) { var sk = skillOf(q); return !!Tune.duelDull[q.skill] || isOne(q) || (g5 && !!sk && sk.group === Tune.duelBase); }
    // 復習は、はじめの1人だけ にげ武将として出る（onPresent）。2人目は武将の名前になるので、やさしすぎる式なら見送る（大乱戦か総大将で会う）
    function bad(q) { return q.review ? B.duel.pre && dull(q) : dull(q) || (B.softStart && stdOf(q) > Tune.vanReviewStd); }
    if (B.firstEver) {
      p = ask('core');
      if (p && fb && stdOf(p) > fb.max && KG.Learn.discard(X.learn, p)) p = ask('core', { skill: fb.list[Math.floor(X.rng() * fb.list.length) % fb.list.length], lvl: fb.lvl });
      return p;
    }
    p = askUntil('core', null, bad, Tune.duelTry);
    // それでも「8 − 4」のような計算しか来ない（エンジンが、さっき つまずいた 10までの計算に ずっと戻っている）：もう会ったことのある計算を名指しする。
    // つまずいた式のほうは、にげ武将として いつもどおり戻ってくる。2問つづけて つまずいた直後（ひと息）は、やさしいままにする
    if (p && B.fail < 2 && dull(p) && (!p.review || B.duel.pre) && (id = steadySkill(0)) && KG.Learn.discard(X.learn, p)) {
      p = ask('core', { skill: id });
      for (i = 0; i < 2 && isOne(p) && KG.Learn.discard(X.learn, p); i++) p = ask('core', { skill: id, avoid: [p.key] });      // 「6×1」から始まる「6のだん大将」にしない
    }
    return p;
  }
  // 名指しする計算：もう会ったことがあって・だいたい できていて・やさしすぎず・重すぎないもののうち、教わる順の新しい5つから1つ。無ければ ''
  // think = すぐ答えの出る計算（九九など）も外す（「じっくり」用。重さは think まで）
  function steadySkill(think) {
    var sum, a, g5 = G.gradeKey() === 5;
    try { sum = KG.Learn.summary(X.learn, Date.now()); } catch (e) { return ''; }
    a = sum.skills.filter(function (s) {
      var sk = skillOf({ skill: s.id });
      if (!sk || !s.unlocked || s.n < 3 || s.acc < 0.6 || s.stars > 2 || Tune.duelDull[s.id] || (g5 && sk.group === Tune.duelBase)) return false;
      return think ? !sk.recall && sk.targetMs >= Tune.steadyMin && sk.targetMs <= think : (s.ms || sk.targetMs) <= Tune.steadyMax;
    }).slice(-5);
    return a.length ? a[Math.floor(X.rng() * a.length) % a.length].id : '';
  }
  // 「先どり」（tune.saki。小5は受験の計算・小2は3年生の入り口）：まだ数えるほどしか解いていない計算を、日に1回だけ やさしい型で。無ければ ''
  function sakiSkill(slow) {
    var list = Tune.saki[G.gradeKey()], s = X.save, day = ZB.Meta.dayKey(Date.now()), seen = {}, best = '', bn = 6, sum;
    if (!list || (s.battles | 0) < 2 || s.saki === day || (s.day && s.day.k === day && s.battles === s.day.n)) return '';   // 1日目は出さない
    try { sum = KG.Learn.summary(X.learn, Date.now()); } catch (e) { return ''; }
    sum.skills.forEach(function (k) { seen[k.id] = k.n; });
    if (slow) list = list.filter(function (id) { var sk = KG.Learn.skill ? KG.Learn.skill(id) : null; return !sk || sk.targetMs <= Tune.sakiStd; });     // ゆっくりな子には、写して終わらない重さのものだけ
    list.forEach(function (id) { if ((seen[id] | 0) < bn) { bn = seen[id] | 0; best = id; } });
    if (best) s.saki = day;
    return best;
  }

  // にげ武将（期限の来た復習・同じ合戦の中でもどってくる相手）を、いま割り込ませてよいか
  function wantReview() {
    var B = X.B, cap;
    if (B.rally > 0) return false;
    if (B.phase === 'van') { if (B.asked < B.vanRv) return false; cap = 2; }
    else if (B.phase === 'melee') cap = Tune.reviewMax;
    else return false;
    if (B.rv.n >= cap || B.rv.since < Tune.reviewGap) return false;
    return KG.Learn.peekDue(X.learn, Date.now()) > 0;
  }

  function hasBlank(q) { return /[□？?]/.test(String(q.text)); }       // □ + 8 = 10 のような、答えのマスが式の中にある問題

  A.pick = function () {
    if (forced.length) return forced.shift();
    var B = X.B, g = B.gen, rally = B.rally > 0, p = null, tier, id;
    switch (B.phase) {
      case 'duel':               // 一騎打ち：いま伸ばしたいスキルを同じ種類で（エンジンが 1 問目をやさしい型にする）。
        // 2問目から、武将の名乗りとちがう計算が返ってきたら、名乗った計算を名指しして引き直す（腕だめし中は、2問で つぎの計算へ移ってしまう）。
        // はじめから名指しにすると、同じ計算の復習の割り込みと「ひと息」（2問つづけてつまずいたら確実な問題）がはたらかない
        // 先陣で見送った重い相手がいる・期限の来た相手がたまっている：圧のない ここで、武将の前に にげ武将として1人
        if (!B.duel.made && !B.duel.pre && (B.duel.owe || KG.Learn.peekDue(X.learn, Date.now()) >= Tune.duelReviewAt)) p = askReview(0);
        if (!p) p = B.duel.made ? ask('core') : askBoss();
        if (B.duel.easy && B.duel.skill && B.fail < 2 && KG.Learn.discard(X.learn, p)) {        // 1問目に長くかかった：同じ計算の やさしい型で決着。それでも重いなら、エンジンに任せる
          p = ask('core', { skill: B.duel.skill, lvl: 0 });
          if (p && stdOf(p) > Tune.duelEasyStd && KG.Learn.discard(X.learn, p)) p = ask('core');
        } else if (B.duel.skill && B.fail < 2 && p.skill !== B.duel.skill && KG.Learn.discard(X.learn, p)) p = ask('core', { skill: B.duel.skill });
        break;
      case 'rush':               // 流星タイム：即答型だけ（ARCHITECTURE 12.3）で、答えが2打まで。null を返さない
        // 目安よりゆっくりな子は、軽いものを優先（12 秒で3発、で終わらない）
        p = askQuick('sure', { maxKeys: Tune.rushKeys }, B.slow ? function (q) { return stdOf(q) > Tune.rushSlowStd; } : null);
        break;
      case 'melee':              // 大乱戦：easy 7：core 3。にげ武将が 1〜3 回わりこむ
        id = Tune.meleePattern[B.slow ? 'slow' : G.gradeKey()]; id = id.charAt(B.melee.i % id.length);
        tier = rally ? 'sure' : id === 'c' ? 'core' : 'easy';
        if (wantReview()) p = askReview(Tune.vanReviewStd);     // null のことがある（ARCHITECTURE 11.1-1）。そのときは下でふつうの層
        if (!p && id === 'q' && !rally && Tune.thinMelee.indexOf(B.melee.i) >= 0 && (p = askThin(tier))) B.melee.i++;
        if (!p) { p = id === 'q' && !rally ? askQuick(tier) : askUntil(tier, null, function (q) { return tooMuch(q) || stdOf(q) > Tune.meleeStd; }, 3); B.melee.i++; }
        break;
      case 'gen':
        if (g.step < g.combo) {
          tier = rally ? 'sure' : g.tiers ? g.tiers[g.step % g.tiers.length] : g.tier;
          // くせ「にがてを連れてくる」：期限の来た にげ武将がいれば、それを先に（いなければ、ふつうの連撃）
          // ゆっくりな子には、重い相手は1発目だけ（連撃が 30 秒で3発になっていた）
          if (tier === 'review') p = (KG.Learn.peekDue(X.learn, Date.now()) > 0 ? askReview(g.slow && g.step > 0 ? Tune.vanReviewStd : 0) : null) || ask(g.slow ? 'easy' : Tune.genTier[G.gradeKey()]);
          else {
            // 「じっくり」で見送る すぐ答えの出る復習は、連撃の2発目で返す（ここは圧が無い。復習の量は変えない）
            if (!rally && g.step === 1 && KG.Learn.peekDue(X.learn, Date.now()) >= 2) p = askReview(Tune.genReviewStd);
            // ゆっくりな子には、くせで層が決まっている城でも、重い計算（目安 6.5 秒超）を連撃に出さない（「連撃」が1発 20 秒ずつ止まる）
            if (!p) p = g.quick ? askQuick(tier) : askUntil(tier, null, function (q) { return g.slow && stdOf(q) > Tune.vanReviewStd; }, 3);
          }
        }
        // じっくり：期限の来た重い復習があればそれを。無ければ一段むずかしい問題（小5は、日に1回だけ先どり。ゆっくりな子は、いま伸ばしている計算）。
        // すぐ答えの出る復習（8+8・3×8 など）は、音まで静まる山場にしない：見送って、次の合戦の先陣・大乱戦に回す
        else if (g.step === g.combo) {
          id = KG.Learn.peekDue(X.learn, Date.now());
          p = id > 0 ? askReview(0) : null;
          if (p && p.quick && (id < Tune.jikkuriDue || !!Tune.duelDull[p.skill] || isOne(p)) && KG.Learn.discard(X.learn, p)) p = null;
          if (!p && B.fail < 2 && (id = sakiSkill(g.slow))) p = ask('hard', { skill: id, lvl: 0 });
          if (!p) p = askUntil(g.slow ? 'core' : 'hard', null, function (q) { return q.quick || !!Tune.duelDull[q.skill] || stdOf(q) > Tune.jikkuriStd[g.slow ? 'slow' : G.gradeKey()]; }, g.slow ? 4 : 2);
          // ゆっくりな子で、引き直しても「8 − 4」「2×3」しか来ない：もう会ったことのある、少し考える計算を、やさしい型で
          if (g.slow && p && p.quick && !p.review && B.fail < 2 && (id = steadySkill(Tune.steadyThink)) && KG.Learn.discard(X.learn, p)) p = ask('core', { skill: id, lvl: 0 });
        }
        // とどめ：必ず決まる問題。ただし 1打で終わらない（ためて「カッ、ズバーン」）
        else p = askUntil('sure', { quick: true, maxKeys: 2 }, function (q) { return q.answer.keys.length < 2; }, Tune.todomeTry);
        break;
      default:                   // 先陣：はじめは sure、つぎも すぐ答えの出る問題（連打でなぎ払う）。いきおいが上がってから、ふつうの easy
        tier = B.asked < (B.firstEver ? Tune.vanSureFirst : Tune.vanSure) || rally ? 'sure' : 'easy';
        // 期限の来た相手。重いものは先陣の連打を止めてしまうので見送り（もう1つ軽い相手をさがす）、一騎打ちの前に出す
        if (wantReview()) p = askReview(Tune.vanReviewStd);
        if (!p && B.asked === Tune.thinVan && !rally) p = askThin(tier);
        if (!p) p = B.asked < Tune.vanQuick && (tier === 'sure' || !B.firstEver) ? askQuick(tier, null, B.firstEver && B.asked < Tune.firstPlain ? hasBlank : null) : askUntil(tier, null, tooMuch, 2);
    }
    if (rally) B.rally--;
    p = p || ask('easy');
    if (!p.quick) B.lastLight = false;
    return p;
  };

  // ------------------------------------------------------------ まえに かかった時間
  // つまずいた式（まちがえた・助けが出た・遅かった）だけ、かかった時間を覚えておく（save.slowMs）。つぎに きれいに解けたとき
  // 「5.7 → 2.0びょう！」とくらべる。同じ式どうしなので、正直にくらべられる「のび」の数字になる
  function exprOf(p) { var t = String(p.text || p.key || '').replace(/\s+/g, ''), sk; if (t.length <= 12) return t; sk = skillOf(p); return (sk && (sk.short || sk.name)) || t.slice(0, 12); }
  function prevMs(key) { var m = X.save.slowMs; return (m && m[key]) || 0; }
  // ほめるのは、つまずいた手応えのある式だけ：10までの計算・1×□ は対象にしない（「3×1　6.2 → 3.1びょう！」は うそっぽく、本物の のび まで軽くなる）。
  // 前が「まちがい」だった式は、秒でくらべない（打ちまちがえて時間がかかっただけ）：「こんどは せいかい！」と言う
  function compareMs(c, hit, res) {
    var B = X.B, p = c.p, key = p.key, prev = prevMs(key), m = X.save.slowMs || (X.save.slowMs = {}), wrong = X.save.slowMiss || (X.save.slowMiss = {}), missed = c.judge.misses > 0 || c.revealed, ks,
      day = X.save.slowDay || (X.save.slowDay = {}), today = ZB.Meta.dayN(Date.now());
    if (c.noTime || c.stuck || Tune.light[p.skill] || isOne(p)) { if (hit.clean && prev) { delete m[key]; delete wrong[key]; delete day[key]; } return; }
    if (hit.clean && prev && (wrong[key] ? c.ms <= prev : prev - c.ms >= Tune.shrinkMin && c.ms <= prev * Tune.shrinkK)) {
      if (wrong[key]) hit.note = T('fixed'); else hit.note = T('shrink', (prev / 1000).toFixed(1), (c.ms / 1000).toFixed(1));
      // real = 結果の画面と成長ノートに「まえ → いま」と出してよいか：前が ほかの日で、いまが その式の ふだんより はっきり速いときだけ
      // （前の1回が たまたま遅かっただけの式まで出すと、変わらない子にも 6〜7割の合戦で「のびた」と出る）
      B.shrink.push({ name: exprOf(p), a: prev, b: c.ms, w: c.par.w, wrong: !!wrong[key], base: !!Tune.baseSkills[p.skill],
        real: !wrong[key] && (day[key] | 0) !== today && (!(c.usual > 0) || c.ms - c.par.typeMs <= c.usual * Tune.growK) });
      G.log('shrink', { key: key, a: Math.round(prev), b: Math.round(c.ms), wrong: !!wrong[key] });
    }
    if (hit.clean ? !prev && !(res && res.addedToReview) : false) return;       // つまずいていない式は覚えない
    delete m[key]; delete wrong[key]; delete day[key];                          // 入れ直して、いちばん新しい所へ
    if (!(res && res.review && res.review.cleared)) { m[key] = Math.round(hit.clean ? c.ms : Math.max(prev, c.ms)); day[key] = today; if (missed) wrong[key] = 1; }
    ks = Object.keys(m);
    if (ks.length > Tune.slowKeys) { delete m[ks[0]]; delete wrong[ks[0]]; delete day[ks[0]]; }
  }

  A.onPresent = function (c, now) {
    var B = X.B, p = c.p, prev = prevMs(p.key);
    A.flush();                   // 前の幕の締めのあとに待たせていた登場（総大将）が まだなら、いま出す（一時停止をはさんだとき）
    B.seen[p.key] = (B.seen[p.key] | 0) + 1;
    if (isOne(p)) B.ones++;
    B.nSkill[p.skill] = (B.nSkill[p.skill] | 0) + 1;
    if (Tune.light[p.skill]) B.nLight++;
    if (Tune.baseSkills[p.skill]) B.nBase[B.phase] = (B.nBase[B.phase] | 0) + 1;
    // もどってきた相手：まえに かかった時間を、式の下に小さく出しておく（時間の線は出さない。まちがえた式は、秒を言わない）
    if (prev >= 1500 && (p.review || fledOf(p.key)) && !(X.save.slowMiss && X.save.slowMiss[p.key])) c.note = T('prevMs', ZB.sec(prev));
    if (B.calmNext) { B.calmNext = false; c.eligible = false; }
    if (B.phase === 'gen' && p.review && B.gen.step === B.gen.combo) {          // じっくりの問題が、にげた相手だった
      band(label(T('stun'), 'bannerGold'), label(T('nigeAlly', ZB.Text.nigeName(p, skillOf(p))), 'sub'), 1.7);
    }
    if (B.phase === 'duel' && !B.duel.made) {
      // 一騎打ちの1問目が復習（この合戦で逃げた相手・期限の来た相手）だった：武将の問題にまぜずに、にげ武将として先に1回だけ出す。
      // まぜると「7+6丸が にげた！」のあと だまって武将の問題になり、武将の名前（1問目のスキル）と そのあとの問題が食いちがう
      if (p.review && !B.duel.pre) { B.duel.pre = true; nigeEnter(c); }
      else makeDuelBoss(p, now);
    } else if (B.phase === 'duel' && B.duel.shown && p.skill !== B.duel.shown) changeWaza(p);
    if (B.phase === 'rush' && !B.rush.on && !B.rush.done) startRush(now);
    if (B.phase === 'gen' && !B.gen.startAt) B.gen.startAt = now;
    if (B.phase === 'van' || B.phase === 'melee') {
      if (p.review) { B.rv.n++; B.rv.since = 0; nigeEnter(c); } else B.rv.since++;
    }
  };

  // ------------------------------------------------------------ 正解の一撃（幕ごとの絵と音）
  // hit = { vr, n, ms, combo, stamp, clean, tier, pw, kind }。戻り値＝この正解で返した星
  A.strike = function (c, hit, t, res) {
    var B = X.B, S = ZB.Strike, n = hit.n, got = n, h = G.hud;
    compareMs(c, hit, res);
    if (c.revealed && (!c.p.quick || c.ms >= Tune.copyMs)) B.copied[c.p.key] = 1;
    if (c.phase === 'duel' && !c.nige) c.last = B.duel.left <= 1 || t - B.duel.startAt >= Tune.duelSoftMs;
    if (c.phase === 'gen' && c.step > B.gen.combo) {             // とどめ：必ず決まる（答えを見て打っても、総大将はたおれる）
      got = n + Tune.genBonus + Tune.finAll;
      hit.kind = 'fin';
      S.finisher(c, hit, got, t, Math.min(8, (X.save.nakama ? X.save.nakama.length : 0) + B.nige.nakama.length), B.stars);   // なかまが駆け抜ける
    } else if (c.revealed) {                                     // 答えを見て打った：小突き
      hit.kind = 'small';
      S.small(n, c.phase === 'duel' || c.phase === 'gen' || !!c.nige, !!c.last);
      if (c.nige) nigeSettle(c, false, res);
    } else if (c.nige) {
      hit.kind = 'nige';
      if (hit.clean && res && res.review && res.review.cleared) hit.stamp = null;      // 「なかまに なった！」の瞬間は、ほかの字を出さない
      S.nige(c, hit, t, hit.clean);
      nigeSettle(c, hit.clean, res);
    } else if (c.phase === 'duel') {
      hit.kind = 'boss';
      S.boss(c, hit, t, c.last);
    } else if (c.phase === 'rush' && B.rush.on) {
      hit.kind = 'rush';
      S.rush(c, hit, t, B.rush.last ? 99 : Math.max(B.rush.count, (t - B.rush.startAt) / Tune.rushMs * Tune.rushArtMs));     // 絵の段は「何発目か」と「どこまで来たか」の大きいほう。ラスト1発は いちばん大きい絵
      B.rush.count++; h.rushCount = B.rush.count; h.rushPulse = 0;
    } else if (c.phase === 'gen') {
      hit.kind = 'gen';
      S.general(c, hit, t, c.step === B.gen.combo);
    } else {
      hit.kind = 'normal';
      S.normal(c, hit, t);
    }
    // 復習の印なしで たまたま出た式が、ちょうど卒業の回だったときも、なかまに入れる（知らせる）
    if ((c.p.review || (res && res.review && res.review.cleared)) && !c.nige) nigeQuiet(c, hit.clean && !c.revealed, res);
    fleeCheck(c, res);
    return got;
  };

  // ------------------------------------------------------------ 幕を進める（正解した瞬間に呼ばれる）
  A.advance = function (c, t) {
    var B = X.B, delay = Tune.nextDelay, g = B.gen;
    B.bandAt = c.big ? t + Tune.bandWait : 0;      // 大きい一撃（じっくり・一騎打ちの最後・ためた一撃）のあとは、つぎの話を少し待つ
    switch (B.phase) {
      case 'van':
        if (t - B.phaseAt >= Tune.vanMs) enterDuel(t);
        break;
      case 'duel':
        if (c.nige) { B.duel.preAt = t; break; }   // 一騎打ちの前の にげ武将：武将のよろいは へらない（次の問題で武将が名乗る）
        B.duel.left--;
        // 1問目に長くかかった：つぎの1問で決着（そのぶんの よろいも割る）
        if (!c.last && !B.duel.easy && B.duel.left > 1 && c.ms >= Tune.duelLongMs) { F.bossSkip(B.duel.left - 1); B.duel.left = 1; B.duel.easy = true; }
        if (c.judge.misses > 0 || c.revealed) B.duel.bad = true;
        if (c.last) {
          B.duel.won = true;
          B.stars += Tune.bossBowl;
          ZB.Strike.bossDown(Tune.bossBowl);
          G.log('boss', { state: 'down', kind: 'duel' });
          B.gauge = 1;
          B.phase = 'rush';
          G.hud.bossName = '';
          delay = Tune.holdBossDown;               // 見せ場（約1秒。合戦に3回まで）
          G.softSave();
        }
        break;
      case 'rush':
        if (B.rush.last) { delay = closeRush(t); }
        break;
      case 'melee':
        if (t - B.phaseAt >= B.melee.ms) enterGen(t);
        break;
      case 'gen':
        if (c.step > g.combo) { finish(t); return; }
        g.step++;
        // 連撃が長引いたら、2発目からは次で気絶させる（ゆっくりな子の合戦を長引かせない）
        if (g.step < g.combo && g.step >= g.minHits && t - g.startAt >= Tune.genSoftMs) { F.bossSkip(g.combo - g.step); g.step = g.combo; }
        if (g.step === g.combo) {                  // 連撃が終わった：総大将が気絶 → じっくり1問（圧なし）
          F.bossStun();
          Sfx.stun(); Sfx.bgmMode('calm');
          B.bandAt = Math.max(B.bandAt, t + Tune.bandStun);
          band(label(T('stun'), 'bannerGold'), label(T('jikkuri'), 'sub'), 1.3);
          G.log('boss', { state: 'stun' });
        } else if (g.step === g.combo + 1) {
          band(label(T('todome'), 'bannerGold'), null, 1.3);
          Sfx.bgmMode('gen');
          G.log('boss', { state: 'todome' });
        }
        break;
    }
    showFlee();
    G.schedule(Math.max(delay, c.hold));
  };
  // 待たせている登場（締めの帯を読んでから出すもの）を、いま出す
  A.flush = function () { var f = X.B && X.B.intro; if (f) { X.B.intro = null; f(); } };

  function enterDuel(now) {
    var B = X.B;
    G.softSave();
    B.phase = 'duel'; B.phaseAt = now;
    B.duel.left = B.duel.total = Tune.duelN[G.gradeKey()];
    B.duel.made = false;
    G.dangerOff();
    F.arena = true;              // 群れが割れてさがる。武将は最初の問題のスキルを名乗る（onPresent で作る）
    G.hud.frontOn = false;
    Sfx.bgmMode('duel');
  }

  // 一騎打ちの武将の色：計算のしるしで決まる（＋赤・−青・×黄・÷緑・小数と分数は紫）。art-chars.js の BOSS_LOOK
  function lookOf(p) {
    if (p.answer.type === 'frac' || p.answer.type === 'dec') return 'duelP';
    return { sweep: 'duelR', thrust: 'duelB', triple: 'duelY', quake: 'duelG' }[ZB.Strike.shapeOf(p)] || 'duel';
  }
  function markOf(p) {
    var mark = { sweep: '+', thrust: '−', triple: '×', quake: '÷' }[ZB.Strike.shapeOf(p)];
    if (p.answer.type === 'frac') mark = '分'; else if (p.answer.type === 'dec') mark = '0.1';
    return mark;
  }

  function makeDuelBoss(p, now) {
    var B = X.B, name = B.duel.name = ZB.Text.bossName(skillOf(p), p.mix);      // p.mix：2問目から別の計算に替わる → 1つのスキルの名前では名乗らない（「分数奉行」）
    B.duel.made = true;
    B.duel.startAt = now;
    B.duel.skill = B.duel.shown = p.mix ? '' : p.skill;
    F.bossEnter('duel', markOf(p), B.duel.total, 0, lookOf(p));
    G.hud.bossName = name;
    Sfx.bossIn();
    // 直前に にげ武将をたおしたところなら、その知らせ（「うちとったり！」「どうの はた！」）を読むひまを残してから名乗る（名前は上の札にすぐ出る）
    if (B.duel.preAt && now - B.duel.preAt < 1000) B.bandAt = Math.max(B.bandAt, now + 850);
    band(label(T('bossIn', name), 'banner'), label(T('bossInSub'), 'sub'), 1.5);
    G.log('boss', { state: 'in', kind: 'duel', name: name, skill: p.skill });
  }

  // それでも名乗りとちがう計算が出たとき（つまずきが続いて、確実な問題に替えた など）：武将が わざを かえる。
  // 言葉は出さない（いま解いた手応えに かぶせない）：体の色・旗のしるし・名札が替わるだけ。さっきの名前にもどるときも同じ
  function changeWaza(p) {
    var B = X.B, name = p.skill === B.duel.skill ? B.duel.name : ZB.Text.bossName(skillOf(p), '');
    B.duel.shown = p.skill;
    F.bossTurn(markOf(p), lookOf(p));
    G.hud.bossName = name;
    G.log('boss', { state: 'turn', kind: 'duel', name: name, skill: p.skill });
  }

  function startRush(now) {
    var B = X.B, r = B.rush, h = G.hud;
    r.on = true; r.last = false; r.startAt = r.lastTick = now; r.left = Tune.rushMs; r.count = 0;
    F.arena = false;
    B.front = 0.66;              // 群れがなだれこんでくる（なぎ払う相手）
    F.nightT = 1;                // 空が一気に夜になる
    h.rushOn = true; h.rushCount = 0; h.rushLeft = 1;
    Sfx.bgmMode('rush'); Sfx.rushStart();
    Fx.setBanner(label(T('rushStart'), 'bannerGold'), label(T('rushSub'), 'sub'), 1.1);
    G.log('rush', { state: 'start' });
  }

  // 流星タイムは壁時計で 12 秒ちょうど。そのとき画面に出ている問題が「ラスト1発」（答えたら流星として数える）。
  // 「12 秒のあいだに出た問題を、いくつ落としたか」で だれでも同じ条件なので、問数は正直に比べられる記録になる。時計は 0 で止まり、圧もかけない
  function lastRush(now) {
    var B = X.B, r = B.rush, c = X.cur;
    G.log('rush', { state: 'last', count: r.count, ms: Math.round(now - r.startAt) });
    r.last = true; r.left = 0;
    if (c && !c.done && !c.revealed) { c.timed = false; X.ui.calm(); G.hud.rushLast = true; G.hud.rushPulse = 0; Sfx.rushLast(); }
    else if (!c || c.done) { G.schedule(closeRush(now)); }        // 問題と問題のすき間で終わった：次に出る問題から次の幕
    else { c.timed = false; X.ui.calm(); }                        // 答えを写している途中：写し終わったら締める（数えない）
  }
  // 締め：問数を言って次の幕へ。帯は1枚にまとめる（④があれば「だいらんせん！」も いっしょに）。戻り値＝次の問題を出すまでの ms
  function closeRush(now) {
    var B = X.B, r = B.rush, melee = B.melee.on, big;
    r.on = false; r.done = true; r.last = false;
    G.hud.rushOn = false; G.hud.rushLast = false;
    r.best = X.save.bestRush > 0 && r.count > X.save.bestRush;   // 自己最高のときだけ祝う（はじめての回は比べる相手がいない）
    big = r.count >= 3 || r.best;                                // 少ない回は、数を大きく言わない（結果の画面には小さく出る）
    Fx.setBanner(label(big ? T('rushEnd', r.count, Math.round(Tune.rushMs / 1000)) : T('rushEndFew'), 'bannerGold'),
      r.best || melee ? label([r.best ? T('rushBest') : '', melee ? T('meleeNext') : ''].filter(Boolean).join('　'), 'sub') : null, melee ? 1.5 : 0.95);
    G.log('rush', { state: 'end', count: r.count, best: r.best, ms: Math.round(Tune.rushMs) });
    G.softSave();
    if (melee) { enterMelee(now); if (r.best) G.after(480, function () { Sfx.rushEnd(true); }); return Tune.holdRush; }      // 祝いの曲は、流星と大乱戦の合図が鳴りおわってから（声の数の上限に当てない）
    Sfx.rushEnd(r.best);
    enterGen(now, Tune.holdRushGen - 200);
    return Tune.holdRushGen;
  }

  function enterMelee(now) {
    var B = X.B;
    B.phase = 'melee'; B.phaseAt = now;
    // ⑤に入る予定の時刻まで。予定より遅れている合戦では、遅れのぶん短くなる（ゆっくりな子でも総大将まで届く）
    B.melee.ms = clamp((B.slow ? Tune.planGenSlow : Tune.planGenAt) - (now - B.t0), Tune.meleeMinMs, Tune.meleeMs);
    B.melee.i = 0;
    B.rv.n = 0; B.rv.since = Tune.reviewGap - Tune.meleeReviewFrom;  // 入りの数問は、にげ武将を割り込ませない（連打でなぎ払う）
    F.arena = false;
    F.dense = true;              // 密度最大。左奥からも流れ込む
    B.front = Tune.meleeFront0;
    G.hud.frontOn = true;
    Sfx.bgmMode('melee'); Sfx.meleeIn();
    G.log('melee', { state: 'start', ms: Math.round(B.melee.ms) });
  }

  // wait = 総大将が出てくるまでの ms（流星の締めの帯を読む間）。省くと すぐ
  function enterGen(now, wait) {
    var B = X.B, g = B.gen, late = now - B.t0 - ((B.slow ? Tune.planGenSlow : Tune.planGenAt) - (B.melee.on ? 0 : 27000));
    G.softSave();
    if (B.melee.on) G.log('melee', { state: 'end' });
    B.phase = 'gen'; B.phaseAt = now;
    g.step = 0; g.startAt = 0;
    g.minHits = 2;
    if (late >= Tune.lateGen) { if (g.combo > 2) g.combo--; g.minHits = 1; }   // 予定より遅れていたら、連撃を1問へらし、1発目からでも切り上げる
    // ゆっくりな子：連撃が1発20秒ずつ止まらないように、小5の連撃は easy に（ステージのくせで層が決まっているときは、そのまま）。じっくりは core
    g.slow = G.learnNow().pace >= Tune.slowPace;
    if (g.slow && !g.own && g.tier === 'core') g.tier = 'easy';
    F.dense = false; F.arena = false;
    G.hud.frontOn = false;
    G.dangerOff();
    B.intro = function () {
      var name = ZB.Text.genName(X.stage);       // 城は国ごとの大王、とりでは隊長
      F.bossEnter('gen', '★', g.combo + 2, 0, ZB.Stages.lookOf(X.stage));
      G.hud.bossName = name;
      Sfx.genIn(); Sfx.bgmMode('gen');
      band(label(name, 'banner'), label(T('genSub_' + g.kuse) || T(X.stage.kind === 'shiro' ? 'genSub' : 'fortSub'), 'sub'), 1.5);
      G.log('boss', { state: 'in', kind: 'gen', combo: g.combo, slow: g.slow });
    };
    if (wait > 0) G.after(wait, function () { if (X.B === B) A.flush(); }); else A.flush();
  }

  function finish(now) {
    var B = X.B;
    B.phase = 'fin';
    B.endAt = now;
    G.hud.bossName = '';
    Sfx.bgmStop(0.2);
    X.ui.clearProblem(true);     // とどめの答えは金色のまま残す。テンキーは「もう打たなくてよい」見た目に
    G.log('finisher', {});
    G.after(1050, function () { Fx.setBanner(label(T(X.stage.season ? 'fin_' + X.stage.season : 'dawn'), 'bannerGold'), null, 1.05); });      // 総大将が空へ飛んでいくのを見てから
    G.after(Tune.finaleMs, function () { ZB.Result.show(); });
  }

  // ------------------------------------------------------------ にげ武将
  function fledOf(key) {
    var a = X.B.nige.fled, i;
    for (i = 0; i < a.length; i++) if (a[i].key === key) return a[i];
    return null;
  }

  // 復習の問題が出た：覆面のモクモクが、その式の旗を持ってあらわれる。群れは一歩引く（圧なし）
  function nigeEnter(c) {
    var B = X.B, p = c.p, name = ZB.Text.nigeName(p, skillOf(p)), f = fledOf(p.key), box = (p.review && p.review.box) | 0;
    c.nige = { name: name, box: box, back: !!f };
    if (f) f.back = true;
    F.bossEnter('nige', markOf(p), 1, p.review && p.review.light ? 0 : Score.flag(box, p.review && p.review.left));
    G.hud.bossName = name;
    Sfx.nigeIn();
    // はじめの数人だけ、帯で「にげぶしょう」を教える。あとは名札と、出てくる絵だけ。生まれて初めての合戦では教えない（新しい言葉は、なぎ払う・武将・流星・とどめ だけにする）
    c.teach = !B.firstEver && (X.save.nigeMet | 0) < Tune.nigeTeach;
    if (!B.firstEver) X.save.nigeMet = (X.save.nigeMet | 0) + 1;
    if (c.teach) band(label(T(f ? 'nigeBack' : 'nigeIn'), 'banner'), label(name, 'sub'), 1.2);
    G.log('nige', { state: 'in', key: p.key, name: name, back: !!f, box: box });
  }

  // 復習の結果を見せる。won = きれいに勝ったか。res.review = { cleared, box, up, light?, done? }（無いこともある）
  function settleText(c, won, res) {
    var B = X.B, p = c.p, rv = res && res.review, f = fledOf(p.key), name = (c.nige && c.nige.name) || ZB.Text.nigeName(p, skillOf(p)), flag;
    if (!won && c.judge.misses === 0 && !c.revealed) {           // 考えているうちに次のキーが光った：まちがえてはいないので「また にげた」と言わない（追いかける数にも入れない）
      if (f) { f.back = false; f.slow = true; }
      G.log('nige', { state: 'peek', key: p.key, name: name });
      return { main: T('nigePeek', name), sub: '', kind: 'peek', flag: 0 };
    }
    if (!won) {                                    // また逃げた（エンジンが同じ合戦の中か、次の合戦にもう一度出す）
      B.nige.lost++;
      if (f) f.back = false; else B.nige.fled.push({ key: p.key, name: name, at: B.n, back: false, beaten: false });
      G.log('nige', { state: 'again', key: p.key, name: name });
      return { main: T('nigeAgain'), sub: name, kind: 'again', flag: 0 };
    }
    B.nige.won++;
    if (f) f.beaten = true;
    if (rv && rv.cleared) {                        // 卒業：なかまになる
      B.nige.nakama.push({ k: p.key, n: name, t: Date.now() });
      G.log('nige', { state: 'nakama', key: p.key, name: name });
      return { main: T('nakama'), sub: name + ' ' + T('nakamaSub'), kind: 'nakama', flag: 3 };
    }
    flag = rv && rv.up ? Score.flag(rv.box, rv.left) : 0;
    G.log('nige', { state: 'won', key: p.key, name: name, box: rv ? rv.box : -1, flag: flag });
    if (flag) return { main: ZB.Ti('nigeFlag', flag), sub: ZB.Ti(rv.left === 1 ? 'nigeLast' : 'nigeNext', rv.box), kind: 'flag', flag: flag };
    return { main: T('bossDown'), sub: name, kind: 'won', flag: 0 };
  }

  function nigeSettle(c, won, res) {
    var s = settleText(c, won, res);
    G.hud.bossName = '';
    if (s.kind === 'nakama') {                     // なかまに なった：つぎの1問は圧をかけない。生まれてはじめての1人だけは、武将をたおしたときと同じ間を取る
      X.B.calmNext = true;
      if (!(X.save.nakama || []).length && X.B.nige.nakama.length === 1) c.hold = Tune.holdBossDown;
    }
    if (won) { ZB.Strike.nigeDown(s.kind === 'nakama', s.flag); Sfx.nigeWin(s.flag, s.kind === 'nakama'); }
    else { F.bossFlee(); if (s.kind === 'peek') Sfx.hint(); else Sfx.flee(); }
    if (s.kind === 'nakama' || (c.teach && s.kind !== 'peek')) Fx.setBanner(label(s.main, won ? 'bannerGold' : 'banner'), s.sub ? label(s.sub, 'sub') : null, 1.25);
    else ZB.Strike.word(s.main, s.kind === 'flag' ? s.sub : '', won);      // 足もとに小さな字（一撃の絵に かぶせない）
  }

  // 一騎打ち・総大将の最中に出た復習（武将の問題として解いた）：旗となかまの知らせだけ出す
  function nigeQuiet(c, won, res) {
    var s = settleText(c, won, res);
    // 式の下の1行はすぐ次の問題に替わるので、主人公のそばに絵で出す
    if (s.kind === 'nakama') { X.B.calmNext = true; ZB.Strike.friendIn(); Sfx.nigeWin(s.flag, true); }
    else if (s.kind === 'flag') { ZB.Strike.flagUp(s.flag); Sfx.nigeWin(s.flag, false); }
  }

  // 新しく逃げた相手：まちがえた（答えを見た・助けが出た・1回ミス）問題。
  // 覚える型でいちばん遅かった問題（合戦に1人まで）は、まちがえてはいないので「にげた」と言わない：「みていた。また くる！」（数にも入れない）
  function fleeCheck(c, res) {
    var B = X.B, p = c.p, name, slow;
    if (!res || !res.addedToReview || fledOf(p.key)) return;
    slow = c.judge.misses === 0 && !c.revealed;                 // まちがえていない（ゆっくりだった・途中で次のキーが光った）
    if (slow) { if (B.nige.slowUsed) return; B.nige.slowUsed = true; }
    name = ZB.Text.nigeName(p, skillOf(p));
    B.nige.fled.push({ key: p.key, name: name, at: B.n, back: false, beaten: false, slow: slow });
    B.fleeing = { name: name, slow: slow };        // 絵は showFlee（幕を進めたあと：帯が出るなら字は出さない）
    if (slow) Sfx.hint(); else Sfx.flee();
    G.log('nige', { state: 'fled', key: p.key, name: name, slow: slow, to: res.addedToReview });
  }

  // 逃げていく絵。字（「◯◯丸が にげた！」）は、すぐ帯が出るとき・武将や総大将が立っている間・流星タイム・生まれて初めての合戦では出さない（式の札を持って逃げる絵だけ）
  function showFlee() {
    var B = X.B, f = B.fleeing, b = Fx.banner;
    if (!f) return;
    B.fleeing = null;
    ZB.Strike.flee(f.name, f.slow, B.firstEver || !!(b && b.t < 0.7) || !!B.intro || B.phase === 'duel' || B.phase === 'rush' || B.phase === 'gen');
  }

  // ------------------------------------------------------------ おだい（2しゅうめ から。合戦ごとに1つ。線は さいきんの自分＝meta.js の odaiLine）
  // 正解・ミスのたびに game.js から呼ばれる。now = いまの数、done = たっせい、lost = もう届かない
  A.odaiTick = function () {
    var B = X.B, o = B.odai, was;
    if (!o) return;
    was = o.done;
    if (o.k === 'rush') { o.now = B.rush.count; o.done = o.now >= o.n; o.lost = B.rush.done && !o.done; }
    // 連続の おだいは「いま何連続か」を出す（今までの最高を出すと、ミスのあと 9 / 11 のまま動かず、こわれて見えた）
    else if (o.k === 'combo') { o.done = B.maxStreak >= o.n; o.now = o.done ? o.n : B.okRun; }
    else if (o.k === 'kami') { o.done = B.maxKami >= o.n; o.now = o.done ? o.n : B.kami; }
    else if (o.k === 'kuzure') { o.now = B.kuzure; o.done = o.now >= o.n; o.lost = !o.done && B.phase === 'gen'; }
    else if (o.k === 'miss') { o.now = B.wrong; o.lost = o.now > o.n; o.done = !o.lost && B.phase === 'fin'; }
    else if (o.k === 'duel') { o.lost = !!B.duel.bad; o.done = !o.lost && B.duel.won; }
    // quick（九九1もんの秒）は、結果で決まる
    if (o.done && !was) { G.log('odai', { k: o.k, n: o.n }); G.hud.odaiPulse = 0; if (B.phase !== 'fin') Sfx.odai(); }
  };
  // 結果の画面用：いまの おだい の結果 { k, n, now, done, left: あと どれだけ足りなかったか }。無ければ null
  A.odaiEnd = function (qms) {
    var o = X.B && X.B.odai;
    if (!o) return null;
    A.odaiTick();
    if (o.k === 'quick') { o.now = Math.round(qms) || 0; o.done = qms > 0 && Math.round(qms / 100) <= Math.round(o.n / 100); }
    return { k: o.k, n: o.n, now: o.now, done: o.done };
  };

  // 結果の画面用：まだもどってきていない（＝次の合戦で追いかける）相手の数
  A.pendingFled = function () {
    var a = X.B ? X.B.nige.fled : [], n = 0, i;
    for (i = 0; i < a.length; i++) if (!a[i].beaten && !a[i].slow) n++;
    return n;
  };

  // ------------------------------------------------------------ 毎フレーム
  A.tick = function (dt, now, c) {
    var B = X.B, r = B.rush;
    if (r.on) {
      // 流星タイムの時計は壁時計。止めるのは、答えを見せている間だけ（一時停止は shift が面倒を見る）
      if (c && !c.done && c.revealed) r.startAt += now - r.lastTick;
      r.lastTick = now;
      r.left = Tune.rushMs - (now - r.startAt);
      if (r.left <= 0 && !r.last) lastRush(now);
      r.left = Math.max(0, r.left);
    }
    if (ZB.Idle) ZB.Idle.tick(now, c, B);         // 考えている間の「ため」
  };

  // 一時停止から戻った：幕の時計を止まっていたぶん進める
  A.shift = function (d) {
    var B = X.B;
    if (B.rush.startAt) { B.rush.startAt += d; B.rush.lastTick += d; }
    if (B.duel.startAt) B.duel.startAt += d;
    if (B.gen.startAt) B.gen.startAt += d;
    if (B.endAt) B.endAt += d;
  };

  // ------------------------------------------------------------ 開発用（幕をとばす・問題を指定する）
  // 'duel' | 'rush' | 'melee' | 'gen' | 'jikkuri' | 'todome'。次に出る問題から
  A.skip = function (to) {
    var now = performance.now(), B = X.B;
    if (!B || B.phase === 'fin') return;
    if (F.boss) F.bossDie();
    G.hud.bossName = '';
    if (to === 'duel') enterDuel(now);
    else if (to === 'rush') { F.arena = false; B.gauge = 1; B.phase = 'rush'; B.rush.on = false; B.rush.done = false; }
    else if (to === 'melee') { B.melee.on = true; enterMelee(now); }
    else if (to === 'gen' || to === 'jikkuri' || to === 'todome') {
      enterGen(now);
      if (to === 'jikkuri') { B.gen.step = B.gen.combo; F.bossSkip(B.gen.combo); F.bossStun(); }
      if (to === 'todome') { B.gen.step = B.gen.combo + 1; F.bossSkip(B.gen.combo + 1); }
    }
  };
  A.force = function (p) { if (p) { if (!p.tier) p.tier = 'core'; forced.push(p); } return forced.length; };
})();
