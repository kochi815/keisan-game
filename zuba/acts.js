/*
 * ズバッと！ほしがえし — 幕の進行（群れ・一騎打ち・流星タイム・大乱戦・総大将。順番は plan.js）と にげ武将
 * game.js から呼ばれる：begin・enter（合戦のはじめ）/ pick（次の問題）/ onPresent（問題が出た）/ strike（正解の一撃）/ advance（幕を進める）/ tick（毎フレーム）。
 * 群れの幕（saki・van・melee）は「群れを からっぽにして、時間も過ぎていたら」終わる。時間を大きく過ぎたら、つぎの正解で のこりが ちりぢりに にげる（timeUp）。
 *   大乱戦は「むれ いくつ」で区切る（あと◯つの むれ！と言う。12 問まで。はじめての大王の城は8問まで）。まん中で、弱点の問題を持った ばんちょうが1体 とび出す（c.mid）。
 *   幕 'last' ＝ はたが0本になったときの「さいごの しょうぶ」（last.js）。もとの幕の つづきへ もどるか、そこで終わる（finishLost）。
 *   流星タイムは 12 秒（ゆっくりな子は、時計なしで rushSlow 問ぶん。r.goal）：時間になったとき画面に出ている1問が「ラスト1発」で、それが落ちてから問数を言って締める。
 *   問題数で区切る幕（一騎打ち・総大将）も、長引いたら次の正解で切り上げる（ゆっくりな子でも合戦が 170 秒以内に終わり、総大将まで届くように）。
 * 武将と総大将は、自分の手下を連れて走りこんでくる（なぜ敵が増えたか分かる）。たおれると、手下ごと なぎ倒されて からっぽになる。
 * にげ武将＝復習（SRS）の顔：答えを見て写した問題だけが 覆面のモクモクになって逃げ、同じ合戦の中・次の合戦・あした…と、もどってくる。
 *   自分で解けた問題では、どんなに おそくても 必ず たおれる（にげない）。勝つたびに旗が銅 → 銀 → 金、卒業（review.cleared）で なかま。
 * 帯（大きい字）は「幕の変わり目・なかま・はたが たおれた・記録」だけ。にげ武将の出入りは、はじめの数回を過ぎたら名札と旗の絵と小さな字で見せる
 *   （帯が一撃の絵にかぶると、いちばん見てほしい「正解した瞬間」がかくれ、3日目には読まれなくなる）。
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var Tune = ZB.Tune, Score = ZB.Score, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, Sfx = ZB.Sfx, T = ZB.T, W = ZB.War, L = ZB.Last;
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
    B.duel = { left: 0, total: 0, made: false, startAt: 0, pre: false, preAt: 0, skill: '', shown: '', owe: false, easy: false, mixed: false };
    B.act = -1;                  // いま何番目の幕か（plan.acts の添え字）
    B.rush = { on: false, done: false, startAt: 0, lastTick: 0, left: Tune.rushMs, ms: Tune.rushMs, count: 0, best: false, last: false, goal: 0, asked: 0 };      // goal = 時計のかわりに この問題数で終わる（ゆっくりな子。0 なら 12 秒）
    B.melee = { on: B.plan.acts.indexOf('melee') >= 0, ms: Tune.meleeMs, i: 0, n: 0, cap: 0, waves: 0, left: 0, hits: 4, mid: false, midDue: false };      // left = のこりの群れ・mid = まん中の ばんちょうが まだ来ていない
    // はじめての子むけの 軽い出し方（すぐ書ける計算から・武将も やさしい計算）を するか。外すのは、
    //   ・自分で「むずかしい・受験」を えらんだ子：1合戦目の はじめから（操作に慣れる1問目だけは 軽い）
    //   ・おまかせの小5で、はじめの3問が どれも一発で、目安より はっきり速い子：4問目から（A.brisk）
    //   ・ほしのぼりで もう本気度が上がっている小5：はじめから
    // 外したあとは 2合戦目からと同じ決まり。まだ腕だめしの途中（B.placing）なら、はじめの数問は tune.firstUp から名指し
    B.mild = B.firstEver && KG.Learn.level(X.learn) === 'auto' && !(gk === 5 && B.heat > 0);
    B.placing = !!(B.sum0 && B.sum0.placing);
    B.weakVan = B.mild;          // 先陣の さいごに、弱点の問題を1つ
    // 総大将のくせ（stages.js の gen）：連撃の数・層・即答型だけか。tiers があれば、層を順にくり返す（ふたご）
    B.gen = { step: 0, combo: gen.combo || Tune.genCombo[gk] + (gen.comboAdd | 0), tier: gen.tier || Tune.genTier[gk], tiers: gen.tiers || null, own: !!(gen.tier || gen.tiers),
      quick: !!gen.quick, kuse: gen.kuse || '', startAt: 0, minHits: 2, slow: false, top: 0, skip: 0, noJik: gk === 2, order: '' };      // top = 連撃で いちばん大きかった一撃の星・noJik = おしあいの「じっくり」が無い（小2・ゆっくりな子：連撃から すぐ とどめ）
    B.gen.std = Tune.genCombo[gk];
    if (B.strong) B.gen.combo = Math.max(B.gen.combo, Tune.strong.combo[gk]);
    B.vanRv = Tune.vanReviewAfter[(X.save.battles | 0) % Tune.vanReviewAfter.length];
    B.seen = {};                 // この合戦で、その式が出た回数
    B.ones = 0;                  // 1×□・□×1 が出た数
    B.n2d = 0;                   // 2けた±2けたが出た数（小2。tune.big2d）
    B.nSkill = {}; B.nLight = B.nDull = 0; B.nBase = {};   // 計算ごとの出た数・やさしすぎる計算（tune.light）の数・小5の基礎（tune.baseSkills）の幕ごとの数
    B.copied = {};               // 答えを写して終わった、重い式（この合戦の群れの幕には もう出さない）
    B.bandAt = 0;                // これより前には、つぎの話の帯を出さない（大きい一撃の絵に かぶせない）
    B.fleeing = null; B.intro = null;
    B.odai = ZB.Meta.odaiLine(X.save, st);       // おだい（2しゅうめ から）：{ k, n }
    if (B.odai && B.odai.k === 'rush' && B.slow) B.odai.n = Math.min(B.odai.n, Tune.rushSlow);
    if (B.odai) { B.odai.done = B.odai.lost = false; B.odai.now = 0; B.odai.said = false; }
    // きょうの1合戦目は、ゆっくりな子の一騎打ちを 筆算3問から始めない（2日目の最初がいちばん重かった）
    B.softStart = !B.firstEver && B.slow && ZB.Meta.today(X.save) === 0;
    B.rv = { n: 0, since: 9 };   // にげ武将の割り込み（この幕での数・前の割り込みからの問題数）
    B.nige = { fled: [], won: 0, lost: 0, nakama: [] };
    B.helper = ZB.Meta.helper(X.save); B.helped = false; B.helpStage = B.helper ? ZB.Meta.friendStage(X.save, B.helper, B.sum0) : 0;      // helpStage = その子の育ち（0〜3。一撃の絵が大きくなる）。この合戦で助けに来る なかま（id。いなければ ''）
    B.shrink = [];               // まえより速く解けた式 [{ name, a: まえ ms, b: いま ms }]
    B.lastLight = false;         // 直前の問題が、やさしすぎる計算だったか
    B.calmQ = false;             // つぎの1問は時間の圧をかけない（はじめて なかまになった所を見てもらう）
  };

  // 幕の話の帯（武将の名乗り・気絶・とどめ など）。直前の一撃が大きかったら（B.bandAt）、その絵を味わってから出す。問題は もう出ている
  function band(main, sub, d) {
    var B = X.B, ph = B.phase, step = B.gen.step, wait = B.bandAt - performance.now();
    if (!(wait > 30)) { Fx.hush(); Fx.setBanner(main, sub, d); return; }
    G.after(wait, function () { if (X.B === B && B.phase === ph && B.gen.step === step) { Fx.hush(); Fx.setBanner(main, sub, d); } });      // 新しい相手の名乗り：前の一撃の字と光は しまう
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
  // 小2の一騎打ちには重すぎる問題か（その子の ふだんの時間で。同じ計算が3問つづくので、15 秒の 71+83 が来ると 1分で5発しか打てない）。重い計算は「じっくり」の1問と大乱戦で会う
  function tooSlow(p) { var m = Tune.duelUsual[G.gradeKey()]; return !!m && KG.Learn.par(X.learn, p).usual > m; }
  // 3・4年の おためし（band '34'）に、1年生の計算（9+5・14−8）を出さない：出題エンジンの割合の決まりを通らない所（弱点の枠・一騎打ち・総大将）からも来ていた。はじめの2問と復習は そのまま
  function baby(q) { return X.learn.band === '34' && !q.review && X.B.asked >= 2 && !!Tune.g1[q.skill]; }
  // 3.14×18 のような、暗算では すぐ出ない 3.14（×10・×20 は すぐ出る）：重さの目安は 3.14×9 と同じだが、連打の幕には出さない
  function longPi(q) { return /3\.14\s*×\s*\d*[1-9]\d*[1-9]$/.test(String(q.text)); }
  // 1×□・□×1（九九の いちばん軽いもの）
  function isOne(p) { return /^mul_(mix|\d)/.test(p.skill) && /(^1 ?×)|(× ?1$)/.test(String(p.text)); }
  function tooManyOnes(p) { return X.B.ones >= Tune.onesMax && isOne(p); }
  // 手ごたえを上げた小5か（この合戦の途中からでも）。流星タイム・群れの幕の「すぐ答えの出る問題」を、受験で すぐ言いたい計算にする
  function keen() { return G.gradeKey() === 5 && (KG.Learn.level(X.learn) !== 'auto' || (X.B.hot >= 1 && !X.B.slow && !W.gentle())); }
  // この合戦では もう多すぎる計算か（同じ計算・やさしすぎる計算・小5の基礎。上限は tune.js）
  // lax：引き直しても ほかに無かったとき：「見た瞬間に書ける計算」だけは もう通す
  function tooMuch(q, lax) {
    var B = X.B, n = X.save.battles | 0, g5 = G.gradeKey() === 5;
    if (tooManyOnes(q) || baby(q)) return true;
    if (!g5 && !q.review && Tune.big2d[q.skill] && B.n2d >= Tune.big2dMax) return true;
    if (B.mild) return false;
    if (Tune.light[q.skill] && n >= Tune.lightMaxFrom && B.nLight >= Tune.lightMax + (B.phase === 'rush' && B.slow ? 1 : 0)) return true;      // ゆっくりな子の流星タイムだけ、もう1問
    if (!lax && !q.review && !q.weak && Tune.keenDull[q.skill] && B.nDull >= Tune.keenDullMax && keen()) return true;
    if (g5) return !!Tune.baseSkills[q.skill] && n >= Tune.lightFrom && B.phase !== 'rush' && (B.nBase[B.phase] | 0) >= Tune.baseMax;
    return (B.nSkill[q.skill] | 0) >= Tune.sameMax;
  }
  // すぐ答えの出る問題。やさしすぎる計算（tune.light）が2問つづくときは引き直す
  // （生まれて初めての合戦と、目安よりゆっくりな子の はじめの数合戦は、そのまま：やさしい計算の連打が、その子の「なぎ払う」になる）
  // bad = ほかに ことわる理由（省ける）
  function askQuick(tier, extra, bad) {
    var o = { quick: true }, k, i = 0, B = X.B, p, strict = !B.mild && (!B.slow || X.save.battles >= Tune.lightFrom);
    for (k in extra) o[k] = extra[k];
    p = askUntil(tier, o, function (q) { return (strict && B.lastLight && Tune.light[q.skill]) || tooMuch(q, ++i > 4) || longPi(q) || (bad && bad(q)); }, keen() ? Tune.quickTry + 4 : Tune.quickTry);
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
    var B = X.B, g5 = G.gradeKey() === 5, p, id, i, list, fb = Tune.firstBoss[G.gradeKey()], du = { role: 'duel' };
    function dull(q) { var sk = skillOf(q); return !!Tune.duelDull[q.skill] || isOne(q) || baby(q) || (g5 ? !!sk && sk.group === Tune.duelBase : !!Tune.big2d[q.skill]); }
    // 復習は、はじめの1人だけ にげ武将として出る（onPresent）。2人目は武将の名前になるので、やさしすぎる式なら見送る（大乱戦か総大将で会う）
    function bad(q) { return q.review ? B.duel.pre && dull(q) : dull(q) || tooSlow(q) || (B.softStart && stdOf(q) > Tune.vanReviewStd); }
    if (B.mild) {
      p = askUntil('core', null, baby, 3); list = fb && X.learn.band === '34' ? fb.list.filter(function (k) { return !Tune.g1[k]; }).concat('div_basic') : fb && fb.list;
      if (p && fb && (stdOf(p) > fb.max || baby(p)) && KG.Learn.discard(X.learn, p)) p = ask('core', { skill: list[Math.floor(X.rng() * list.length) % list.length], lvl: fb.lvl });
      return p;
    }
    // 軽い出し方を外した子の はじめての武将：まだ腕だめしの途中なので、エンジンに任せると その関門（3.6−0.9・8×6+20）ばかり来る
    fb = firstUp(); list = fb && B.fail < 2 && !W.gentle() ? fb.duel.filter(function (k) { return !B.nSkill[k]; }) : [];
    if (list.length && (p = ask('core', { skill: list[Math.floor(X.rng() * list.length) % list.length], lvl: 0 }))) return p;
    p = askUntil('core', du, bad, Tune.duelTry);
    // それでも「8 − 4」のような計算しか来ない（エンジンが、さっき つまずいた 10までの計算に ずっと戻っている）：もう会ったことのある計算を名指しする。
    // つまずいた式のほうは、にげ武将として いつもどおり戻ってくる。2問つづけて つまずいた直後（ひと息）は、やさしいままにする
    if (p && B.fail < 2 && (dull(p) || tooSlow(p)) && (!p.review || B.duel.pre) && (id = steadySkill(0)) && KG.Learn.discard(X.learn, p)) {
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
      if (!sk || !s.unlocked || s.n < 3 || s.acc < 0.6 || (s.stars > 2 && s.bolt > 1) || Tune.duelDull[s.id] || (g5 ? sk.group === Tune.duelBase : Tune.big2d[s.id])) return false;
      return think ? !sk.recall && sk.targetMs >= Tune.steadyMin && sk.targetMs <= think : (s.ms || sk.targetMs) <= (Tune.duelUsual[G.gradeKey()] || Tune.steadyMax);
    }).slice(-5);
    return a.length ? a[Math.floor(X.rng() * a.length) % a.length].id : '';
  }
  // 総大将と とどめ（role 'boss'。last = いちばん重い1問／小2は とくいな1問）
  // エンジンは「その子に できる重い式」まで返す（ふだん 20 秒の □ の3手 など）ので、ここで 時間の上限をかける：いちばん盛り上がる所で 画面を止めない。こえる式ばかりなら、その中で いちばん軽いもの
  function askBossRole(last) {
    var g5 = G.gradeKey() === 5, lim = Tune.bossMax[g5 ? (X.B.slow || X.B.gen.slow ? 'slow' : 5) : 2][last ? 1 : 0], best = null, bv = 1e9, i, p, v, avoid = [];
    if (g5 && X.B.gen.late) lim = Math.min(lim, Tune.bossLate);      // 予定より大きく遅れて総大将に着いた：少し軽い受験の計算で しめる（合戦が 200 秒をこえない）
    for (i = 0; i < 7; i++) {
      p = KG.Learn.next(X.learn, { role: 'boss', last: !!last, avoid: avoid.slice(), now: Date.now(), rng: X.rng });
      if (!p) break;
      v = KG.Learn.par(X.learn, p).usual;
      if (baby(p)) v += 60000;
      if (v <= lim && !tooManyOnes(p)) { if (best) KG.Learn.discard(X.learn, best); return p; }
      if (v < bv) { if (best) KG.Learn.discard(X.learn, best); best = p; bv = v; } else KG.Learn.discard(X.learn, p);
      avoid.push(p.key);
    }
    return best;
  }
  // はじめての合戦で 軽い出し方を外した子の、先陣の2問：計算を名指しで頼む（tune.firstUp）
  //   えらんだ子の 2問目・3問目 … 名指しでないと、出題エンジンは「はじめの3問」（25×2・0.6×5・40の25%）を かならず返す
  //   おまかせの速い子の 4問目・5問目 … エンジンの本気度が上がる6問目までの つなぎ（通分か逆算 → 3.14）
  function firstUp() { return X.B.firstEver && !X.B.mild && X.B.placing ? Tune.firstUp[KG.Learn.level(X.learn)] : null; }
  function dull5(q) { return !!Tune.keenDull[q.skill]; }      // 「40の50%・25×2」のような、見た瞬間に書ける計算
  function askFirstUp() {
    var K = firstUp(), a = K && K.van[X.B.asked - K.from], p;
    a = a && a.filter(function (id) { return !X.B.nSkill[id]; });
    p = a && a.length && X.B.fail < 2 ? ask('hard', { skill: a[Math.floor(X.rng() * a.length) % a.length], lvl: 0 }) : null;      // 'core' と頼むと、つぎの一騎打ちが この計算の つづきになってしまう
    if (p && p.tier === 'hard') p.tier = p.quick ? 'easy' : 'core';      // lvl 0（やさしい型）なので、段の名前も 中身に合わせる
    return p;
  }
  // はじめての合戦の おまかせの小5が、はじめから どれも一発で、目安の tune.brisk.k 倍より速い：軽い出し方を やめる（出題エンジンの本気度は 6問で上がる。その前から 手ごたえを）。
  // 2問つづけて つまずいた・ゆっくりに なったら、もとの軽い出し方に もどす（game.js の correct が呼ぶ）
  A.brisk = function () {
    var B = X.B, a = B.pace1, K = Tune.brisk;
    if (!B.firstEver || G.gradeKey() !== 5 || KG.Learn.level(X.learn) !== 'auto') return;
    if (!B.mild) { if (B.fail >= 2 || W.gentle()) B.mild = true; return; }
    if (B.n < K.n || B.ok < B.n || a.length < K.n - 1 || a.reduce(function (s, x) { return s + x; }, 0) / a.length > K.k) return;
    B.mild = false; G.log('brisk', { n: B.n });
  };
  // 弱点の枠（出題エンジンの role 'weak'）：先陣の さいごと、大乱戦の まん中の ばんちょう。足りない分は エンジンが自分で足す
  function askWeak() { var p = KG.Learn.next(X.learn, { role: 'weak', now: Date.now(), rng: X.rng }); return p && baby(p) && KG.Learn.discard(X.learn, p) ? askUntil('easy', null, tooMuch, 4) : p; }
  // 「どっちを 切る？」（choice.js）：{ a: 重い式, b: 軽い式 }。答えの1字目が ちがう2つ（打って えらべるように）。できなければ null
  A.pair = function () {
    var g5 = G.gradeKey() === 5, K = Tune.pick, slow = Math.max(1, Math.min(1.8, X.B.kidPace || 1)), quickK = Math.max(0.35, Math.min(1, X.B.kidPace || 1)), a, b, first, lb, hv;      // quickK：とても速い子には、5秒かかる式が ほとんど無い（重さの下限も その子の速さで）
    function done() { if (a) KG.Learn.discard(X.learn, a); if (b) KG.Learn.discard(X.learn, b); return null; }
    b = g5 ? askUntil('easy', { role: 'rush' }, function (q) { return !!q.review || tooMuch(q) || stdOf(q) > K.light || KG.Learn.par(X.learn, q).heavy; }, 6) : askQuick('easy', null, function (q) { return !!q.review || hasBlank(q) || KG.Learn.par(X.learn, q).usual > K.kidLight * slow; });
    if (!b) return null;
    first = b.answer.keys[0]; lb = KG.Learn.par(X.learn, b).usual;
    hv = function (q) { var r = KG.Learn.par(X.learn, q); return q.answer.keys[0] === first || r.usual < Math.max(K.min[g5 ? 5 : 2] * quickK, lb * 1.35) || r.usual > K.max[g5 ? 5 : 2] * slow; };
    a = askUntil('hard', { role: 'calm', avoid: [b.key] }, hv, 6);
    if (a && hv(a) && KG.Learn.discard(X.learn, a)) a = askUntil('core', { role: 'calm', avoid: [b.key] }, hv, 6);
    if (!a || hv(a)) return done();
    return { a: a, b: b };
  };
  // 急かしてよい問題（来るぞを出せる）を さがす：出したい所で 急かさない問題ばかり来ると、「大技」が1度も来ない
  function calmish(q) { var p = KG.Learn.par(X.learn, q); return p.calm || p.heavy || !!q.review || !!q.weak || !!q.kin; }
  // 大技の1問：まず ふつうの層から、無ければ すぐ答えの出る問題から（小5と強敵は、急かさない計算と弱点が多い）
  function askRing() {
    var bad = function (q) { return calmish(q) || stdOf(q) > Tune.ring.std[G.gradeKey()] || tooMuch(q); }, p = askUntil('easy', { role: 'rush' }, bad, Tune.ringTry);
    return p && calmish(p) && KG.Learn.discard(X.learn, p) ? askUntil('sure', { role: 'rush', quick: true }, bad, Tune.ringTry) : p;
  }

  // にげ武将（期限の来た復習・同じ合戦の中でもどってくる相手）を、いま割り込ませてよいか
  function wantReview() {
    var B = X.B, cap;
    if (B.rally > 0 || B.threat || B.lastDue) return false;
    if (B.phase === 'van') { if (B.asked < B.vanRv) return false; cap = 2; }
    else if (B.phase === 'melee') cap = Tune.reviewMax;
    else return false;
    if (B.rv.n >= cap || B.rv.since < Tune.reviewGap) return false;
    return KG.Learn.peekDue(X.learn, Date.now()) > 0;
  }

  function hasBlank(q) { return /[□？?]/.test(String(q.text)); }       // □ + 8 = 10 のような、答えのマスが式の中にある問題

  // 先陣の さいごの1発か（この1発で群れが からっぽになり、時間も来ている）
  function vanEnding(B) { var w = B.wave; return B.phase === 'van' && B.asked >= 4 && !!w && w.left * w.hits <= 1.15 && performance.now() - B.phaseAt >= Tune.vanMin[G.gradeKey()] - 6000; }

  A.pick = function () {
    if (forced.length) return forced.shift();
    var B = X.B, g = B.gen, rally = B.rally > 0, p = null, tier, id;
    // hot ＝ 手ごたえを上げた小5。群れを なぎ払う所の「すぐ答えの出る問題」は 受験で すぐ言いたい計算（3.14×7・18×18・3/8＝0.375）で：役 rush と頼む。
    // quick だけだと、出題エンジンが 手ごたえのために 8〜20 秒の式に取りかえて、大乱戦が 2〜3発で終わっていた（重い式は 一騎打ち・総大将・「どっちを 切る？」に）
    // 自分で「受験」を えらんだ子は、群れの幕も 出題エンジンに任せる（受験の計算が半分以上。重さは 本人が えらんだ）
    var hot = keen() && KG.Learn.level(X.learn) !== 'exam';
    switch (B.phase) {
      case 'duel':               // 一騎打ち：いま伸ばしたいスキルを同じ種類で（エンジンが 1 問目をやさしい型にする）。
        // 2問目から、武将の名乗りとちがう計算が返ってきたら、名乗った計算を名指しして引き直す（腕だめし中は、2問で つぎの計算へ移ってしまう）。
        // はじめから名指しにすると、同じ計算の復習の割り込みと「ひと息」（2問つづけてつまずいたら確実な問題）がはたらかない
        // 先陣で見送った重い相手がいる・期限の来た相手がたまっている：圧のない ここで、武将の前に にげ武将として1人
        if (!B.duel.made && !B.duel.pre && (B.duel.owe || KG.Learn.peekDue(X.learn, Date.now()) >= Tune.duelReviewAt)) p = askReview(0);
        // 3問のうち1問（まん中）は、とくいな計算：同じだんの九九が3つ続くと「スキップしたい」になる
        if (B.duel.made && !B.duel.mixed && B.duel.left === B.duel.total - 1 && B.duel.left > 1 && B.fail < 2 && !B.duel.easy) { B.duel.mixed = true; p = askUntil('easy', { role: 'rush' }, function (q) { return q.skill === B.duel.skill || !!Tune.duelDull[q.skill] || (!!firstUp() && dull5(q)) || isOne(q) || tooMuch(q) || (B.due.duel > 0 && calmish(q)); }, 5); break; }
        if (!p) p = B.duel.made ? ask('core', { role: 'duel' }) : askBoss();
        if (B.duel.easy && B.duel.skill && B.fail < 2 && KG.Learn.discard(X.learn, p)) {        // 1問目に長くかかった：同じ計算の やさしい型で決着。それでも重いなら、エンジンに任せる
          p = ask('core', { skill: B.duel.skill, lvl: 0 });
          if (p && stdOf(p) > Tune.duelEasyStd && KG.Learn.discard(X.learn, p)) p = ask('core');
        } else if (B.duel.skill && B.fail < 2 && p.skill !== B.duel.skill && KG.Learn.discard(X.learn, p)) p = ask('core', { skill: B.duel.skill });
        break;
      case 'rush':               // 流星タイム：即答型だけ（ARCHITECTURE 12.3）で、答えが2打まで。null を返さない
        // 目安よりゆっくりな子は、軽いものを優先（12 秒で3発、で終わらない）
        p = askQuick('sure', { role: 'rush', maxKeys: B.rush.keen ? Tune.rushKeen : Tune.rushKeys }, B.slow ? function (q) { return stdOf(q) > Tune.rushSlowStd; } : null);
        break;
      case 'last':               // さいごの しょうぶ：自分の力で解ける重さ（時間なし。急かさない）
        id = B.heat >= Tune.last.hard ? Tune.last.stdHard : Tune.last.std;      // 本気度3の子には むずかしい計算で（時間は なし）：やさしい5問だと 必ず勝ってしまう
        p = askUntil(B.heat >= Tune.last.hard ? 'hard' : B.strong || B.heat >= Tune.last.core ? 'core' : 'easy', null, function (q) { return Tune.light[q.skill] || isOne(q) || q.review || stdOf(q) > id; }, 5);
        break;
      case 'melee':              // 大乱戦：easy 7：core 3。にげ武将が 1〜3 回わりこむ
        if (B.melee.midDue) { p = askWeak(); break; }      // まん中：弱点を持った ばんちょう
        if (G.gradeKey() === 5 && B.hot >= 1 && !W.gentle() && W.wantRing()) { p = askRing(); if (p) { B.melee.i++; break; } }      // 小5の上手な子：「来るぞ」に使える問題を さがす（急かさない計算ばかりで、1度も来なかった）
        id = Tune.meleePattern[B.slow ? 'slow' : G.gradeKey()]; id = id.charAt(B.melee.i % id.length);
        tier = rally ? 'sure' : id === 'c' ? 'core' : 'easy';
        if (wantReview()) p = askReview(Tune.vanReviewStd);     // null のことがある（ARCHITECTURE 11.1-1）。そのときは下でふつうの層
        if (!p && id === 'q' && !rally && Tune.thinMelee.indexOf(B.melee.i) >= 0 && (p = askThin(tier))) B.melee.i++;
        if (!p) { p = id === 'q' && !rally ? askQuick(tier, hot ? { role: 'rush', maxKeys: Tune.rushKeen } : null) : askUntil(tier, null, function (q) { return tooMuch(q) || stdOf(q) > Tune.meleeStd; }, 3); B.melee.i++; }
        break;
      case 'gen':                // 総大将：出題エンジンの role 'boss'（docs/spec-final3.md 3.3）
        // 小2＝ふだん5秒以内で解けている式だけ：ズバズバッと やっつける。大技が来る番も、そのまま（急かしてよい式ばかり）
        // 小5＝はじめの1問・おしあいの1問・とどめ（いちばん重い1問）が 受験の計算。あいだは 軽めの2問で、そこに 大技が来る
        if (g.step > g.combo) p = askBossRole(true);
        else if (G.gradeKey() === 2) p = (g.tier === 'review' && !g.step && KG.Learn.peekDue(X.learn, Date.now()) > 0 ? askReview(Tune.bossLight) : null) || askBossRole(false);
        else if (g.step === g.combo || !g.step) p = (g.tier === 'review' && !g.step && KG.Learn.peekDue(X.learn, Date.now()) > 0 ? askReview(g.slow ? Tune.vanReviewStd : 0) : null) || askBossRole(false);
        else {
          if (!rally && !B.after && (B.due.gen > 0 || B.chain > 0) && B.nBig < Tune.ring.bigMax && B.gap <= 0) p = askRing();
          id = g.tiers ? g.tiers[g.step % g.tiers.length] : g.tier;
          if (!p && !rally && B.hot >= 1 && !g.slow && !g.quick && id !== 'easy' && id !== 'sure') p = askUntil('core', null, function (q) { return stdOf(q) > Tune.bossMid || tooMuch(q); }, 3);
          if (!p) p = askUntil(rally ? 'sure' : 'easy', rally ? null : { role: 'rush' }, function (q) { return stdOf(q) > Tune.vanReviewStd || tooMuch(q) || q.answer.keys.length < 2; }, 4);
        }
        break;
      default:                   // 先陣（と 先ぶれ）：はじめは sure、つぎも すぐ答えの出る問題（連打でなぎ払う）。いきおいが上がってから、ふつうの easy
        if (B.asked === 0) { p = askUntil('sure', { role: 'first' }, B.firstEver ? hasBlank : tooManyOnes, 3); break; }
        tier = B.asked < (B.mild ? Tune.vanSureFirst : Tune.vanSure) || rally ? 'sure' : 'easy';
        if (!rally && (p = askFirstUp())) break;
        // 期限の来た相手。重いものは先陣の連打を止めてしまうので見送り（もう1つ軽い相手をさがす）、一騎打ちの前に出す
        if (wantReview()) p = askReview(Tune.vanReviewStd);
        if (!p && G.gradeKey() === 5 && B.hot >= 1 && !W.gentle() && W.wantRing()) p = askRing();
        if (!p && !rally && !B.weakVan && vanEnding(B)) { B.weakVan = true; p = askWeak(); break; }      // 群れの さいごの1発は 弱点：いちばん考える1問で からっぽにする
        if (!p && B.asked === Tune.thinVan && !rally) p = askThin(tier);
        if (!p) p = B.asked < Tune.vanQuick && (tier === 'sure' || !B.mild) ? askQuick(tier, hot && !B.mild ? { role: 'rush', maxKeys: Tune.rushKeen } : null, B.firstEver && B.asked < Tune.firstPlain ? hasBlank : firstUp() ? dull5 : null) : askUntil(tier, null, tooMuch, 2);
    }
    if (rally) B.rally--;
    p = p || ask('easy');
    if (!p.quick) B.lastLight = false;
    return p;
  };

  // ------------------------------------------------------------ まえに かかった時間
  // つまずいた式（まちがえた・助けが出た・遅かった）だけ、かかった時間を覚えておく（save.slowMs）。つぎに きれいに解けたとき
  // 「5.7 → 2.0びょう！」とくらべる。同じ式どうしなので、正直にくらべられる「のび」の数字になる
  function exprOf(p) { var t = String(p.text || p.key || '').replace(/\s+/g, '').replace(/[（(][^）)]*[）)]$/, ''), sk;      // 「12/16（やくぶんして）」の 札の ぶんは のぞく
    if (t.length <= 12) return t; sk = skillOf(p); return (sk && (sk.short || sk.name)) || t.slice(0, 12); }
  function prevMs(key) { var m = X.save.slowMs; return (m && m[key]) || 0; }
  // ほめるのは、つまずいた手応えのある式だけ：10までの計算・1×□ は対象にしない（「3×1　6.2 → 3.1びょう！」は うそっぽく、本物の のび まで軽くなる）。
  // 前が「まちがい」だった式は、秒でくらべない（打ちまちがえて時間がかかっただけ）：「こんどは せいかい！」と言う
  function compareMs(c, hit, res) {
    var B = X.B, p = c.p, key = p.key, prev = prevMs(key), m = X.save.slowMs || (X.save.slowMs = {}), wrong = X.save.slowMiss || (X.save.slowMiss = {}), missed = c.judge.misses > 0 || c.copied, ks,
      day = X.save.slowDay || (X.save.slowDay = {}), today = ZB.Meta.dayN(Date.now());
    if (c.noTime || Tune.light[p.skill] || isOne(p)) { if (hit.clean && prev) { delete m[key]; delete wrong[key]; delete day[key]; } return; }
    if (hit.clean && prev && (wrong[key] ? c.ms <= prev : prev - c.ms >= Tune.shrinkMin && c.ms <= prev * Tune.shrinkK)) {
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

  function foeName(p) { return ZB.Text.foe(ZB.Foes.of(p.skill)); }
  // 名札の下の小さな札（小5だけ）：計算の種類
  function tagOf(p, mix) { return ZB.Text.tag(skillOf(p), mix); }

  A.onPresent = function (c, now) {
    var B = X.B, p = c.p, prev = prevMs(p.key);
    A.flush();                   // 前の幕の締めのあとに待たせていた登場（総大将）が まだなら、いま出す（一時停止をはさんだとき）
    B.seen[p.key] = (B.seen[p.key] | 0) + 1;
    if (isOne(p)) B.ones++;
    B.nSkill[p.skill] = (B.nSkill[p.skill] | 0) + 1;
    if (Tune.light[p.skill]) B.nLight++;
    if (Tune.keenDull[p.skill]) B.nDull++;
    if (Tune.big2d[p.skill]) B.n2d++;
    if (Tune.baseSkills[p.skill]) B.nBase[B.phase] = (B.nBase[B.phase] | 0) + 1;
    if (B.phase === 'gen' && p.review && B.gen.step === B.gen.combo) {          // じっくりの問題が、にげた相手だった
      band(label(T('clash'), 'banner'), label(T('nigeAlly', foeName(p)), 'sub'), 1.7);
    }
    if (B.phase === 'duel' && !B.duel.made) {
      // 一騎打ちの1問目が復習（この合戦で逃げた相手・期限の来た相手）だった：武将の問題にまぜずに、にげ武将として先に1回だけ出す。
      // まぜると「7+6丸が にげた！」のあと だまって武将の問題になり、武将の名前（1問目のスキル）と そのあとの問題が食いちがう
      if (p.review && !B.duel.pre) { B.duel.pre = true; nigeEnter(c); }
      else makeDuelBoss(p, now);
    } else if (B.phase === 'duel' && B.duel.shown && p.skill !== B.duel.shown) changeWaza(p);
    if (B.phase === 'melee' && B.melee.midDue) { B.melee.midDue = false; midEnter(c); }
    if (B.phase === 'rush' && !B.rush.on && !B.rush.done) startRush(now);
    if (B.rush.on && B.rush.goal && ++B.rush.asked >= B.rush.goal && !B.rush.last) { B.rush.last = true; G.hud.rushLast = true; G.hud.rushPulse = 0; Sfx.rushLast(); }      // 時計の無い流星：さいごの1問が「ラスト1発」
    if (B.phase === 'gen' && !B.gen.startAt) B.gen.startAt = now;
    if (W.horde(B.phase) && !c.mid && !c.picked) {
      if (p.review) { B.rv.n++; B.rv.since = 0; nigeEnter(c); } else B.rv.since++;
    }
    if (p.review && p.review.morning && !c.nige) ZB.Strike.word(mornOf(p), '', false);      // きのう まちがえた式：もどってきた理由を ひとこと
  };

  // ------------------------------------------------------------ 正解の一撃（幕ごとの絵と音）
  // hit は game.js の correct が作る。戻り値＝この正解で返した星
  A.strike = function (c, hit, t, res) {
    var B = X.B, S = ZB.Strike, n = hit.n, got = n, h = G.hud;
    compareMs(c, hit, res);
    if (c.copied && (!c.p.quick || c.ms >= Tune.copyMs)) B.copied[c.p.key] = 1;
    if (c.phase === 'duel' && !c.nige) c.last = B.duel.left <= 1 || t - B.duel.startAt >= Tune.duelSoftMs;
    if (c.phase === 'gen' && c.step > B.gen.combo) {             // とどめ：必ず決まる（答えを見て打っても、総大将はたおれる）
      got = n + Tune.genBonus + Tune.finAll;
      if (B.waza.ready) { B.waza.ready = false; B.waza.n++; got += W.wazaStars(); hit.waza = true; X.ui.waza(false); }      // 使わなかった必殺技は、とどめに乗る（ためておいても損はしない）
      hit.kind = 'fin';
      B.won = A.passed() && B.flags > 0 && !(B.strong && B.stars + got + B.flags * Tune.flagStars < B.hp);      // 強敵は、はたの ぶんも さいごの一撃に乗る
      S.finisher(c, hit, got, t, B.nige.nakama.map(function (x) { return x.c; }).concat(ZB.Meta.friends(X.save)), B.stars, !B.won);   // なかまが駆け抜ける
    } else if (c.phase === 'last') {                             // さいごの しょうぶ：一発なら灯が1つ ともる
      hit.kind = 'last';
      S.last(c, hit, t, hit.right);
    } else if (c.copied) {                                       // 答えを見て打った：小突き
      hit.kind = 'small';
      S.small(hit, c.phase === 'duel' || c.phase === 'gen' || !!c.nige || c.mid, !!c.last || c.mid);
      if (c.nige) nigeSettle(c, false, res);
    } else if (c.nige) {
      hit.kind = 'nige';
      if (res && res.review && res.review.cleared) hit.stamp = null;      // 「なかまに なった！」の瞬間は、ほかの字を出さない
      S.nige(c, hit, t, true);
      nigeSettle(c, true, res);
    } else if (c.phase === 'duel' || c.mid) {
      hit.kind = 'boss';
      S.boss(c, hit, t, c.last || c.mid);
    } else if (c.phase === 'rush' && B.rush.on) {
      hit.kind = 'rush';
      S.rush(c, hit, t, B.rush.last ? 99 : B.rush.goal ? B.rush.count * 2 : Math.max(B.rush.count, (t - B.rush.startAt) / B.rush.ms * Tune.rushArtMs), B.rush.last);     // 絵の段は「何発目か」と「どこまで来たか」の大きいほう。ラスト1発は いちばん大きい絵で、のこりを全部
      B.rush.count++; h.rushCount = B.rush.count; h.rushPulse = 0;
      A.rushMore();
    } else if (c.phase === 'gen') {
      hit.kind = 'gen';
      S.general(c, hit, t, c.step === B.gen.combo);
    } else {
      hit.kind = 'normal';
      S.normal(c, hit, t);
    }
    // 復習の印なしで たまたま出た式が、ちょうど卒業の回だったときも、なかまに入れる（知らせる）
    if ((c.p.review || (res && res.review && res.review.cleared)) && !c.nige) nigeQuiet(c, !c.copied, res);
    if (c.copied) fleeCheck(c, res);
    return got;
  };

  // ------------------------------------------------------------ 幕を進める
  function kindOf(i) { return X.B.plan.acts[i]; }
  // 合戦のはじめ：1つ目の幕へ。opening = はじまりの帯
  A.enter = function (now) { X.B.act = -1; next(now, 0); };
  A.opening = function (st) {
    var B = X.B, o = B.plan.odd, r = ZB.Text.rule(st, X.save.battles | 0);      // 国の決まりは、その国の はじめの2回だけ言う。「今日はちがう」が先
    if (B.strong) {                                // 強敵：大王が 空からドスンと出てきて名乗る（1.5 秒。問題は もう出ていて、打てる）→ 奥へ下がって ずっと見ている
      r = X.save.strong[st.kuni];
      if (ZB.Show) ZB.Show.lordIn(ZB.Stages.lookOf(st), T(ZB.Strong.lv(X.save, st.kuni) > 1 ? 'strongSayLv' : r && r.n > 0 ? 'strongSayAgain' : 'strongSay'));
      G.after(260, function () { if (X.B === B) Fx.setBanner(label(ZB.Text.lordName(st.kuni), 'bannerGold'), label((ZB.Strong.lv(X.save, st.kuni) > 1 ? T('strongLv', ZB.Strong.lv(X.save, st.kuni)) + '　' : '') + T('strongSub', B.hp), 'sub'), 1.75); });
      Sfx.strongIn(); return;
    }
    if (B.heat > 0 && !o && X.save.battles >= 3 && B.heat > (X.save.heatSeen | 0)) { X.save.heatSeen = B.heat; Fx.setBanner(label(T('heatUp'), 'bannerGold'), label(T('heatSub', B.heat), 'sub'), 1.7); Sfx.heatUp(B.heat); return; }      // 本気度が上がって はじめての合戦
    if (B.heat < (X.save.heatSeen | 0)) X.save.heatSeen = B.heat;
    Fx.setBanner(label(o ? T('odd_' + o) : T('battleGo'), o ? 'bannerGold' : 'banner'), label(o ? T('oddSub_' + o) : B.odai ? T('odai') + '　' + ZB.Text.odai(B.odai) : r || ZB.Text.stageName(st) || T('goSub'), 'sub'), o || r || B.odai ? 1.8 : 1.2);
  };
  // つぎの幕へ。wait = 群れや武将が走りこむまでの ms（からっぽの地面・締めの帯を見せる間）
  function next(now, wait) {
    var B = X.B, ph;
    if (B.hpZero && kindOf(B.act + 1) !== 'gen') B.act = B.plan.acts.length - 2;      // 強敵の体力を もう けずりきった：のこりの幕をとばして 大王へ
    if ((B.phase === 'van' || B.phase === 'duel') && B.due[B.phase] > 0) { B.due[B.phase]--; B.due[B.melee.on ? 'melee' : 'gen']++; }      // 出せなかった「来るぞ」は あとの幕へ
    W.clearStep();
    B.act++;
    ph = B.phase = kindOf(B.act);
    B.phaseAt = now;
    if (B.act > 0) G.softSave();
    W.calm();
    F.arena = false;
    if (ph === 'saki' || ph === 'van') { W.wave(ph, wait); if (B.act > 0) { Sfx.bgmMode('battle'); G.after(wait, function () { Fx.setBanner(label(T('vanIn'), 'banner'), null, 0.9); }); } }
    else if (ph === 'duel') enterDuel(now);
    else if (ph === 'rush') { B.wave = null; B.rush.on = B.rush.done = false; B.rush.keen = keen(); }      // keen：手ごたえを上げた小5。3.14 や平方数も出る（tune.rushKeen）
    else if (ph === 'melee') enterMelee(now, wait);
    else enterGen(now, wait);
  }
  // 時間を大きく過ぎた（大乱戦は 問題の数）：つぎの正解で、のこりの敵が ちりぢりに にげる（群れの幕だけ。game.js が一撃の前に聞く）
  A.timeUp = function (t) { var B = X.B, m = B.melee; return B.hpZero && W.horde(B.phase) ? true : B.phase === 'van' ? t - B.phaseAt >= Tune.vanMs : B.phase === 'melee' ? m.n + 1 >= m.cap || t - B.phaseAt >= m.ms + 9000 : false; };
  // 群れを からっぽにした：幕を終えるか、つぎの群れを呼ぶ。戻り値 true ＝ 幕が変わった
  A.cleared = function (t) {
    var B = X.B, m = B.melee, el = t - B.phaseAt, over;
    if (B.phase === 'melee') {
      m.left--;
      over = B.hpZero || m.left <= 0 || m.n >= m.cap || t - B.phaseAt >= m.ms + 9000;
      if (!over && m.mid && m.n >= m.cap * Tune.midFrom && m.n < m.cap - 1) { m.mid = false; m.midDue = true; B.wave = null; return false; }      // つぎの1問は ばんちょう（たおすと、つぎの群れ）
      if (!over) { W.wave('melee', Tune.emptyMs, Math.min(m.hits, Math.max(2, m.cap - m.n))); return false; }
    } else over = B.hpZero || B.phase === 'saki' || el >= Tune.vanMin[G.gradeKey()];
    if (over) { next(t, Tune.emptyMs); return true; }
    W.wave(B.phase, Tune.emptyMs);
    return false;
  };
  // 総くずれの帯の下に出す 1行：大乱戦の のこりの群れ（いま からっぽにした1つを引いた数）
  A.waveNote = function () { var B = X.B, n = B.phase === 'melee' ? B.melee.left - 1 : 0; return n > 0 && B.melee.n + 1 < B.melee.cap ? T('meleeLeft', n) : ''; };
  // 必殺技で からっぽ：大乱戦なら のこりの群れが1つ へる。いま出ている問題は そのまま（幕は変えない）
  A.wazaWave = function () {
    var B = X.B, m = B.melee, two = B.phase === 'melee' && m.left > 1;
    if (two) m.left--;
    W.wave(B.phase, Tune.waza.empty, B.phase === 'melee' ? m.hits : 0);
  };
  // 取れるだけの点があるか（一発 1・自分で直した 0.5・写した 0。7割。強敵は8割）
  function rateOf(B) { return B.strong ? Tune.strong.rate : Tune.winRate; }
  A.passed = function () { var B = X.B; return B.pts + 1e-9 >= rateOf(B) * B.n; };
  // 門が まだ しまっているか：{ need: つづけて あと何問 一発で解けば 開くか } か null。4問目から見る（1問目を まちがえただけで言わない）
  A.gateNow = function () {
    var B = X.B, k;
    if (B.gateN !== B.n) {
      B.gateN = B.n; k = rateOf(B);
      B.gate = B.n >= Tune.gateFrom && !A.passed() ? { need: Math.max(1, Math.ceil((k * B.n - B.pts) / (1 - k) - 1e-9)) } : null;
    }
    return B.gate;
  };
  A.advance = function (c, t, hit) {
    var B = X.B, delay = Tune.nextDelay, g = B.gen, d, fell = B.fell;
    B.fell = false;
    B.bandAt = hit.rev ? t + Tune.bandRev : hit.clear ? t + Tune.bandClear : hit.kiwa ? t + Tune.bandKiwa : c.big ? t + Tune.bandWait : 0;      // 大きい一撃（じっくり・一騎打ちの最後・ためた一撃）のあとは、つぎの話を少し待つ
    if (B.quiet && W.horde(B.phase) && (B.wave.n >= 3 || hit.clear)) { B.quiet = false; B.gap = Math.max(B.gap, 1); F.wake(); Sfx.wake(); if (!hit.clear) { B.front = Tune.front0; Fx.setBanner(label(T('wake'), 'banner'), null, 0.9); } }      // 夜の見回り：3発で みんな起きる
    switch (c.phase) {
      case 'last':
        d = L.count(hit.right, t);
        if (d.lose) { finishLost(t); return; }
        G.schedule(d.delay);
        return;
      case 'saki': case 'van': case 'melee':
        if (B.phase === 'melee') B.melee.n++;
        if (c.mid) { ZB.Strike.bossDown(Tune.midStars, true); B.stars += Tune.midStars; G.hud.bossName = G.hud.bossTag = ''; delay = Tune.holdMid; F.arena = false; W.wave('melee', Tune.holdMid + 100, Math.min(B.melee.hits, Math.max(2, B.melee.cap - B.melee.n))); G.log('boss', { state: 'down', kind: 'mid' }); }
        else if (hit.clear && !c.nige) A.cleared(t);
        else if (c.nige && A.timeUp(t)) { ZB.Strike.sweepUp(); next(t, Tune.emptyMs); }      // にげ武将の相手をしている間に時間が過ぎた：のこりは ちりぢりに
        break;
      case 'duel':
        if (c.nige) { B.duel.preAt = t; break; }   // 一騎打ちの前の にげ武将：武将のよろいは へらない（次の問題で武将が名乗る）
        B.duel.left--;
        // 1問目に長くかかった：つぎの1問で決着（そのぶんの よろいも割る）
        if (!c.last && !B.duel.easy && B.duel.left > 1 && c.ms >= Tune.duelLongMs) { F.bossSkip(B.duel.left - 1); B.duel.left = 1; B.duel.easy = true; }
        if (c.judge.misses > 0 || c.copied) B.duel.bad = true;
        if (c.last) {
          B.duel.won = true;
          B.stars += Tune.bossBowl;
          ZB.Strike.bossDown(Tune.bossBowl);
          G.log('boss', { state: 'down', kind: 'duel' });
          G.hud.bossName = G.hud.bossTag = '';
          delay = Tune.holdBossDown;               // 見せ場（0.8 秒。合戦に3回まで）
          next(t, Tune.holdBossDown - 150);
        }
        break;
      case 'rush':
        if (B.rush.last) { delay = closeRush(t); }
        break;
      case 'gen':
        if (c.step > g.combo) { finish(t); return; }
        g.step++;
        if (g.skip && g.step < g.combo) { g.step = Math.min(g.combo, g.step + g.skip); }
        g.skip = 0;
        // 連撃が長引いたら、2発目からは次で つばぜり合いへ（ゆっくりな子の合戦を長引かせない）
        if (g.step < g.combo && g.step >= g.minHits && t - g.startAt >= Tune.genSoftMs[G.gradeKey()]) { F.bossSkip(g.combo - g.step); g.step = g.combo; }
        if (g.noJik && g.step === g.combo) g.step++;                         // 小2・ゆっくりな子：おしあい（じっくり）は無し。そのまま気絶 → とどめ
        if (g.noJik && g.step === 2) G.after(400, function () { if (X.B === B && B.phase === 'gen' && g.step <= g.combo) friendPush(); });
        if (g.step === g.combo) {                  // 連撃が終わった：総大将と つばぜり合い → じっくり1問（圧なし。考えている間も 押し合っている）
          Sfx.bgmMode('calm');
          B.bandAt = Math.max(B.bandAt, t + Tune.bandStun);
          band(label(T('clash'), 'banner'), label(T('clashSub'), 'sub'), 1.3);
          G.log('boss', { state: 'clash' });
          G.after(900, function () { if (X.B === B && B.phase === 'gen' && g.step === g.combo) friendPush(); });
        } else if (g.step === g.combo + 1) {       // 押し勝った：総大将が気絶 → とどめ
          F.bossStun();
          Sfx.stun();
          band(label(T('todome'), 'bannerGold'), null, 1.3);
          Sfx.bgmMode('gen');
          G.log('boss', { state: 'todome' });
        }
        break;
    }
    showFlee();
    if (B.strong && !B.hpZero && B.stars >= B.hp) {      // 強敵の体力が 0：あとは大王に とどめ
      B.hpZero = true; B.bandAt = 0;
      G.after(520, function () { if (X.B === B && B.phase !== 'fin') { Fx.setBanner(label(T('strongZero'), 'bannerGold'), label(T('strongZeroSub'), 'sub'), 1.4); Sfx.odai(); } });
      G.log('hpzero', { n: B.n, phase: B.phase });
    }
    if (B.lastDue && fell) {                       // いまの まちがいで、さいごの1本が たおれる：それを見てから
      G.after(Tune.last.fall, function () { var now = performance.now(), e; if (X.B !== B || B.phase === 'fin') return; e = L.enter(now); if (e < 0) finishLost(now); else G.schedule(e); });
      return;
    }
    if (B.lastDue) {                               // はたが0本に なっていた：さいごの しょうぶ（2回目なら ここで終わり）
      d = L.enter(t);
      if (d < 0) { finishLost(t); return; }
      delay = Math.max(delay, d);
    }
    G.schedule(Math.max(delay, c.hold));
  };
  // 必殺技を 武将・総大将に撃った：よろいを waza.boss 枚ぶん 割る（さいごの1問は のこす）
  A.wazaBoss = function () {
    var B = X.B, g = B.gen, n;
    if (B.phase === 'melee') return;               // まん中の ばんちょう：よろいは1枚だけ（点は入る）。いまの問題で たおれる
    if (B.phase === 'duel' && B.duel.made) { n = Math.min(Tune.waza.boss, B.duel.left - 1); if (n > 0) { B.duel.left -= n; skipAtHit(n); } }
    else if (B.phase === 'gen') { n = Math.min(Tune.waza.boss, g.combo - 1 - g.step - g.skip); if (n > 0) { g.skip += n; skipAtHit(n); } }
  };
  // 目もりと よろいは、「一線」が当たった瞬間に へる（それまでに たおれていたら 何もしない）
  function skipAtHit(n) { var b = F.boss; G.after(ZB.Waza.HIT * 1000, function () { if (b && F.boss === b && b.dying < 0) F.bossSkip(n); }); }
  // 待たせている登場（締めの帯を読んでから出すもの）を、いま出す
  A.flush = function () { var f = X.B && X.B.phase !== 'last' && X.B.intro; if (f) { X.B.intro = null; f(); } };

  function enterDuel(now) {
    var B = X.B;
    B.wave = null;
    B.duel.left = B.duel.total = Tune.duelN[G.gradeKey() === 5 && B.slow ? 'slow' : G.gradeKey()];
    B.duel.made = false;
    F.arena = true;              // 武将は最初の問題のスキルを名乗る（onPresent で作る）
    Sfx.bgmMode('duel');
  }

  function markOf(p) {
    var mark = { sweep: '+', thrust: '−', triple: '×', quake: '÷' }[ZB.Strike.shapeOf(p)];
    if (p.answer.type === 'frac') mark = '分'; else if (p.answer.type === 'dec') mark = '0.1';
    return mark;
  }

  // 旗の しるし：小2は名前の はじめの字、小5は計算のしるし（小2の画面に、計算の種類は出さない）
  function signOf(name, p) { return ZB.Text.kid ? name.charAt(0) : markOf(p); }

  function makeDuelBoss(p, now) {
    var B = X.B, ran = B.plan.odd === 'ran', rv = ZB.Rivals.of(X.stage), name = ran ? ZB.Text.lordName(B.plan.lord) : ZB.Text.rivalName(rv.id), again = ZB.Meta.metRival(X.save, rv.id), amb = kindOf(B.act - 1) === 'saki';
    B.duel.made = true;
    B.duel.startAt = now;
    B.duel.skill = B.duel.shown = p.mix ? '' : p.skill;
    F.waveIn(Tune.waveSize.duel, { kind: 'duel' });              // 手下を連れて走りこむ
    F.bossEnter(ran ? 'gen' : 'duel', ran ? '★' : signOf(name, p), B.duel.total, 0, ran ? 'lord_' + B.plan.lord : rv.id + (again ? '+' : ''));
    G.hud.bossName = name; G.hud.bossTag = tagOf(p, p.mix);      // p.mix：2問目から別の計算に替わる → 札は 仲間の名前（「分数」）
    Sfx.bossIn();
    // 直前に にげ武将をたおしたところなら、その知らせ（「うちとったり！」「どうの はた！」）を読むひまを残してから名乗る（名前は上の札にすぐ出る）
    if (B.duel.preAt && now - B.duel.preAt < 1000) B.bandAt = Math.max(B.bandAt, now + 850);
    band(label(T('bossIn', name), 'banner'), label(T(ran ? 'odd_ran' : amb ? 'ambush' : again ? 'rivalAgain' : 'bossInSub'), 'sub'), 1.5);
    if (!ran) G.after(1050, function () { var b = F.boss; if (b && b.rival && b.dying < 0) Fx.slash({ k: 'bubble', d: 1.5, x: b.x * F.W, y: F.gy(b.z) - b.size * F.u * 1.14, spr: label(ZB.Text.rivalSay(again ? 'again' : 'first', rv.id), 'sign'), soft: true }); });      // ひとこと
    G.log('boss', { state: 'in', kind: 'duel', name: name, rival: ran ? '' : rv.id, again: again, skill: p.skill });
  }

  // 名乗りとちがう計算（まん中の とくいな1問・つまずきが続いて 確実な問題に替えた など）：名札の札だけ替わる。相手は その国の1人のまま
  function changeWaza(p) {
    var B = X.B;
    B.duel.shown = p.skill;
    if (B.plan.odd === 'ran') return;
    G.hud.bossTag = tagOf(p, '');
    G.log('boss', { state: 'turn', kind: 'duel', skill: p.skill });
  }

  function startRush(now) {
    var B = X.B, r = B.rush, h = G.hud;
    r.on = true; r.last = false; r.startAt = r.lastTick = now; r.ms = r.keen ? Tune.rushMsKeen : Tune.rushMs; r.left = r.ms; r.count = 0; r.asked = 0;
    r.goal = B.slow || W.gentle() ? Tune.rushSlow : 0;       // ゆっくりな子には 秒でなく 4問ぶん：いちばん派手な所が 1問で終わらない
    F.waveIn(Tune.waveSize.rush, { kind: 'rush' });              // 夜空の下に、見わたすかぎりの大群（これを ぜんぶ なぎ払う）
    F.nightT = 1;                // 空が一気に夜になる
    h.rushOn = true; h.rushCount = 0; h.rushLeft = 1;
    Sfx.bgmMode('rush'); Sfx.rushStart();
    Fx.setBanner(label(T('rushStart'), 'bannerGold'), label(r.goal ? T('rushSubN', r.goal) : T('rushSub'), 'sub'), 1.1);
    G.log('rush', { state: 'start', goal: r.goal, keen: r.keen || undefined });
  }

  // 終わる前に からっぽにした（とても速い子・必殺技）：つぎの大群が すぐ走りこむ（だれもいない地面に 流星を落とさせない）
  A.rushMore = function (ms) {
    var r = X.B.rush;
    if (r.on && !r.last && F.alive <= 12 && r.left > Tune.rushMore) G.after(ms || 300, function () { if (r.on && !r.last && F.alive <= 12) { F.waveIn(Math.round(Tune.waveSize.rush * 0.6), { kind: 'rush' }); Sfx.waveIn(1); } });
  };
  // 流星タイムは壁時計で 12 秒ちょうど。そのとき画面に出ている問題が「ラスト1発」（答えたら流星として数える）。
  // 「12 秒のあいだに出た問題を、いくつ落としたか」で だれでも同じ条件なので、問数は正直に比べられる記録になる。時計は 0 で止まり、圧もかけない
  function lastRush(now) {
    var B = X.B, r = B.rush, c = X.cur;
    G.log('rush', { state: 'last', count: r.count, ms: Math.round(now - r.startAt) });
    r.last = true; r.left = 0;
    if (!c || c.done) { G.schedule(closeRush(now)); return; }     // 問題と問題のすき間で終わった：次に出る問題から次の幕
    if (X.help.level < 3) { G.hud.rushLast = true; G.hud.rushPulse = 0; Sfx.rushLast(); }      // 答えを写している途中なら、写し終わったら締める
  }
  // 締め：問数を言って次の幕へ。帯は1枚にまとめる。戻り値＝次の問題を出すまでの ms
  function closeRush(now) {
    var B = X.B, r = B.rush, big, ph = B.hpZero ? 'gen' : kindOf(B.act + 1);
    r.on = false; r.done = true; r.last = false;
    G.hud.rushOn = false; G.hud.rushLast = false;
    if (F.alive > 0) ZB.Strike.sweepUp();                        // のこりも 星になって、からっぽに
    big = X.save[r.keen ? 'bestRushK' : 'bestRush'] | 0;
    r.best = !r.goal && big > 0 && r.count > big;                // 自己最高のときだけ祝う（はじめての回は比べる相手がいない）
    big = r.count >= 3 || r.best;                                // 少ない回は、数を大きく言わない（結果の画面には小さく出る）
    Fx.setBanner(label(r.goal ? (r.count >= r.goal ? T('rushEndAll', r.count) : T('rushEndFew')) : big ? T('rushEnd', r.count, Math.round(r.ms / 1000)) : T('rushEndFew'), 'bannerGold'),
      r.best || ph === 'melee' ? label([r.best ? T('rushBest') : '', ph === 'melee' ? T('meleeNext') : ''].filter(Boolean).join('　'), 'sub') : null, ph === 'melee' ? 1.5 : 0.95);
    G.log('rush', { state: 'end', count: r.count, best: r.best, ms: Math.round(r.ms) });
    if (ph === 'gen') { Sfx.rushEnd(r.best); next(now, Tune.holdRushGen - 200); return Tune.holdRushGen; }
    if (ph === 'melee') { next(now, 700); if (r.best) G.after(480, function () { Sfx.rushEnd(true); }); return Tune.holdRush; }      // 祝いの曲は、流星と大乱戦の合図が鳴りおわってから（声の数の上限に当てない）
    Sfx.rushEnd(r.best);
    next(now, 700);
    return Tune.holdRush;
  }

  function enterMelee(now, wait) {
    var B = X.B, m = B.melee, i, left = 0;
    for (i = B.act + 1; i < B.plan.acts.length; i++) left += (Tune.planLeft[B.plan.acts[i]] | 0) * (B.slow ? Tune.planSlowK : 1);      // このあとに残っている 一騎打ち・流星の ぶん
    // ⑤に入る予定の時刻までに解ける数を、その子の1発の間隔から。12 問まで（はじめての大王の城は 8 問まで：1日目の3回目に「長い」と言われた）
    m.ms = clamp(((B.slow ? Tune.planGenSlow : Tune.planGenAt)[G.gradeKey()]) - left - (now - B.t0), Tune.meleeMinMs, Tune.meleeMs);
    m.cap = clamp(Math.round((m.ms - Tune.midMs) / clamp(X.save.beat || Tune.beat0, 1800, 9000)), Tune.meleeN[0], !B.strong && X.save.battles < 3 ? Tune.meleeFirst : Tune.meleeN[1]);
    m.waves = m.left = m.cap >= 9 ? 3 : 2;
    m.hits = Math.max(2, Math.round((m.cap - 1) / m.waves));
    m.mid = m.cap >= 5; m.midDue = false;
    m.i = m.n = 0;
    B.rv.n = 0; B.rv.since = Tune.reviewGap - Tune.meleeReviewFrom;  // 入りの数問は、にげ武将を割り込ませない（連打でなぎ払う）
    W.wave('melee', wait, m.hits);
    G.after(wait, function () { if (X.B === B && B.phase === 'melee') Fx.setBanner(label(T('meleeLeft', m.waves), 'banner'), null, 1.1); });
    Sfx.bgmMode('melee'); Sfx.meleeIn();
    G.log('melee', { state: 'start', ms: Math.round(m.ms), waves: m.waves, cap: m.cap, hits: m.hits });
  }

  // 大乱戦の まん中：弱点の問題を持った ばんちょうが 手下を連れて とび出してくる。急かさない（来るぞ・足ぶみ なし）。解くと、手下ごと なぎ倒されて つぎの群れ
  function midEnter(c) {
    var B = X.B, name = T('midBoss');
    c.mid = true;
    F.waveIn(Tune.waveSize.duel, { kind: 'duel' });
    F.bossEnter('duel', signOf(name, c.p), 1, 0, ZB.Stages.midOf(X.stage));
    G.hud.bossName = name; G.hud.bossTag = tagOf(c.p, '');
    Sfx.bossIn();
    band(label(name, 'banner'), label(T('midSub'), 'sub'), 1.2);
    G.log('boss', { state: 'in', kind: 'mid', skill: c.p.skill });
  }

  // wait = 総大将が出てくるまでの ms（流星の締めの帯を読む間）。省くと すぐ
  function enterGen(now, wait) {
    var B = X.B, g = B.gen, late = now - B.t0 - (((B.slow ? Tune.planGenSlow : Tune.planGenAt)[G.gradeKey()]) - (B.melee.on ? 0 : 27000));
    B.wave = null;
    g.step = 0; g.startAt = 0;
    g.minHits = 2;
    g.late = late >= Tune.bossLateBy;
    if (late >= Tune.lateGen) { if (g.combo > 2) g.combo--; g.minHits = 1; }   // 予定より遅れていたら、連撃を1問へらし、1発目からでも切り上げる
    // ゆっくりな子：連撃から すぐ とどめへ（重い1問は、はじめと とどめの2つ）
    g.slow = G.learnNow().pace >= Tune.slowPace || W.gentle();
    g.noJik = G.gradeKey() === 2 || g.slow || B.strong || g.combo >= 5 || X.stage.n !== 3;      // 小5の「おしあい」の1問は、城だけ（とりでは はじめの1問と とどめの2つが重い）
    if (g.noJik && G.gradeKey() === 5) g.combo = Math.min(g.combo, Tune.genSlowCombo + (B.strong ? 1 : 0));
    if (B.strong && ZB.Show) ZB.Show.lordOut();      // 奥で見ていた大王が とび上がる → 前へ とびこんでくる
    B.intro = function () {
      var name = ZB.Text.genName(X.stage), gate;       // 城は国ごとの大王、とりでは隊長
      F.waveIn(Tune.waveSize.gen, { kind: 'gen' });              // 手下を連れて走りこむ
      F.arena = true;
      F.bossEnter('gen', '★', g.combo + (g.noJik ? 1 : 2), 0, ZB.Stages.lookOf(X.stage));
      if (B.strong) { F.boss.aura = true; F.boss.size = 236; F.boss.drop = 0; F.boss.inMs = 0.34; }      // 強敵：ひと回り大きく、むらさきの ほのおを まとって、空から とびこんでくる
      G.hud.bossName = name; G.hud.bossTag = '';
      Sfx.genIn(); Sfx.bgmMode('gen');
      gate = A.gateNow(); if (gate && gate.need > g.combo + (g.noJik ? 1 : 2)) gate = null;                          // 点が足りない：ここが さいごの とり返しどころ
      band(label(name, 'banner'), label(gate ? T('gateNeed', gate.need) : T('genSub_' + g.kuse) || T(X.stage.kind === 'shiro' ? 'genSub' : 'fortSub'), 'sub'), 1.5);
      G.log('boss', { state: 'in', kind: 'gen', combo: g.combo, slow: g.slow });
    };
    if (wait > 0) G.after(wait, function () { if (X.B === B) A.flush(); }); else A.flush();
  }

  // はたを ぜんぶ取られた：とりでに にげこまれる。取れない（結果の大きいボタンは「なおして とる！」）
  function finishLost(now) {
    var B = X.B;
    B.phase = 'fin'; B.won = false; B.lostBy = 'flags'; B.endAt = now; B.lastDue = false;
    G.hud.bossName = G.hud.bossTag = '';
    W.calm(); F.pinch(0, 0); Sfx.pinch(false);
    Sfx.bgmStop(0.35);
    X.ui.clearProblem(true);
    ZB.Strike.lost();
    Sfx.lost();
    G.log('finisher', { won: false, flags: 0, lost: true });
    taunt(0.5);
    G.after(Tune.lostMs, function () { ZB.Result.show(); });
  }
  // 負けた：門が閉まって、大将が その前で「まだまだだな！」（show.js）。見せ場のあとに 帯で どうなったか
  function taunt(sec) {
    var B = X.B, left = B.strong ? Math.max(0, B.hp - B.stars) : 0;
    if (ZB.Show) ZB.Show.taunt({ look: ZB.Stages.lookOf(X.stage), strong: B.strong, delay: sec, line: T(B.strong && left ? 'tauntStrong' : 'taunt') });
    G.after(sec * 1000 + 1850, function () { Fx.setBanner(label(left ? T('strongLeft', left) : T(A.softness() === 'near' && !B.strong ? 'gate' : 'lostRun'), 'banner'), label(T('lostNext'), 'sub'), 1.2); });
  }

  // 「あぶなかった！」と言う勝ち：さいごの1本を守りきった・さいごの しょうぶから もどってきた（途中で ぎゃくてんして 立て直した回では言わない）
  A.close = function () { var B = X.B; return B.flags === 1 || B.last.used; };
  // 取れなかったときの 言い方：near もう少しだった ／ lost にげこまれた ／ soft ゆっくり いこう（docs/spec-final2.md 3.1）
  A.softness = function () { var B = X.B, n = Math.max(1, B.n), p = B.pts / n; return p < Tune.softRate ? 'soft' : B.flags > 0 && p >= Tune.nearRate && B.right / n >= Tune.nearFirst ? 'near' : 'lost'; };
  function finish(now) {
    var B = X.B, extra = B.flags * Tune.flagStars;
    B.phase = 'fin';
    B.endAt = now;
    G.hud.bossName = G.hud.bossTag = '';
    Sfx.bgmStop(0.2);
    X.ui.clearProblem(true);     // とどめの答えは金色のまま残す。テンキーは「もう打たなくてよい」見た目に
    B.stars += extra;            // まもりきった はた 1本ごとに
    G.log('finisher', { won: B.won, flags: B.flags });
    F.pinch(0, 0); Sfx.pinch(false);
    if (!B.won) { taunt(0.75); G.after(Tune.lostMs + 350, function () { ZB.Result.show(); }); return; }
    G.after(1050, function () {  // 総大将が空へ飛んでいくのを見てから
      var keep = extra ? T(B.flags === B.maxFlags ? 'flagAll' : 'flagKeep', B.flags, extra) : '';
      Fx.setBanner(label(T(B.strong ? 'strongWon' : A.close() ? 'closeCall' : X.stage.season ? 'fin_' + X.stage.season : 'dawn'), 'bannerGold'), keep ? label(keep, 'sub') : null, 1.05);
    });
    G.after(Tune.finaleMs, function () { ZB.Result.show(); });
  }

  // ------------------------------------------------------------ にげ武将
  function fledOf(key) {
    var a = X.B.nige.fled, i;
    for (i = 0; i < a.length; i++) if (a[i].key === key) return a[i];
    return null;
  }

  // 復習の問題が出た：覆面のモクモクが、その式の旗を持ってあらわれる。群れは一歩引く（圧なし）
  // もどってきた わけ：「きのうの 4×6！」。数字ちがいの類題なら、同じ式だとは言わない
  function mornOf(p) { var w = ZB.Ti('mornWhen', Math.min(2, p.review.ago | 0)); return w + (p.kin ? T('mornKin') : ' ' + exprOf(p) + '！'); }      // さっき・きのう・まえ
  function nigeEnter(c) {
    var B = X.B, p = c.p, id = ZB.Foes.of(p.skill), name = ZB.Text.foe(id), f = fledOf(p.key), box = (p.review && p.review.box) | 0, pal;
    c.nige = { name: name, id: id, box: box, back: !!f };
    ZB.Meta.met(X.save, id);
    if (f) f.back = true;
    F.bossEnter('nige', signOf(name, p), 1, p.review && p.review.light ? 0 : Score.flag(box, p.review && p.review.left), id);
    // もう なかまの子：にこにこ顔で「ちょうせん」しに来る（いじわる顔に もどさない）。つかまえれば なかま、のときだけ「かてば なかま！」と書く
    pal = F.boss.pal = ZB.Meta.friends(X.save).indexOf(id) >= 0 || B.nige.nakama.some(function (x) { return x.c === id; });
    G.hud.bossName = name;
    G.hud.bossTag = p.review && p.review.morning ? mornOf(p) : pal ? T('nigePal') : !f && ZB.Meta.friendLeft(X.save, id) === 1 && !ZB.Meta.caughtToday(X.save, id) ? T('nigeGoal') : tagOf(p, '');
    Sfx.nigeIn();
    // はじめの数人だけ、帯で「にげぶしょう」を教える。あとは名札と、出てくる絵だけ。生まれて初めての合戦では教えない（新しい言葉は、なぎ払う・武将・流星・とどめ だけにする）
    c.teach = !B.firstEver && !pal && (X.save.nigeMet | 0) < Tune.nigeTeach;
    if (!B.firstEver) X.save.nigeMet = (X.save.nigeMet | 0) + 1;
    if (c.teach) band(label(T(f ? 'nigeBack' : 'nigeIn'), 'banner'), label(name, 'sub'), 1.2);
    G.log('nige', { state: 'in', key: p.key, name: name, back: !!f, box: box });
  }

  // 復習の結果を見せる。won = きれいに勝ったか。res.review = { cleared, box, up, light?, done? }（無いこともある）
  function settleText(c, won, res) {
    var B = X.B, p = c.p, rv = res && res.review, f = fledOf(p.key), id = ZB.Foes.of(p.skill), name = ZB.Text.foe(id), flag, more, join;
    if (!won) {                                    // また逃げた（エンジンが同じ合戦の中か、次の合戦にもう一度出す）
      B.nige.lost++;
      if (f) f.back = false; else B.nige.fled.push({ key: p.key, id: id, name: name, at: B.n, back: false, beaten: false });
      G.log('nige', { state: 'again', key: p.key, name: name });
      return { main: T('nigeAgain'), sub: name, kind: 'again', flag: 0 };
    }
    B.nige.won++;
    more = ZB.Meta.friends(X.save).indexOf(id) >= 0 || B.nige.nakama.some(function (x) { return x.c === id; });      // もう なかまの子：もっと なかよし（図鑑の ハートが ふえる）
    ZB.Meta.beat(X.save, id);
    join = !more && ((X.save.foe[id].d | 0) >= Tune.friendDays);      // ちがう日にも つかまえた → なかま
    if (f) f.beaten = true;
    if (join || (rv && rv.cleared)) {              // なかまになる（式を直しきったら、もう なかまの子でも ハートが1つ ふえる）
      B.nige.nakama.push({ k: rv && rv.cleared ? p.key : 'c:' + id, n: name, t: Date.now(), c: id, more: more });
      G.log('nige', { state: 'nakama', key: p.key, name: name });
      return { main: T('nakama'), sub: name + ' ' + T(more ? 'nakamaMore' : 'nakamaSub'), kind: 'nakama', flag: 3 };
    }
    flag = rv && rv.up ? Score.flag(rv.box, rv.left) : 0;
    G.log('nige', { state: 'won', key: p.key, name: name, box: rv ? rv.box : -1, flag: flag });
    if (flag) return { main: ZB.Ti('nigeFlag', flag), sub: ZB.Ti(rv.left === 1 ? 'nigeLast' : 'nigeNext', rv.box), kind: 'flag', flag: flag };
    return { main: T('bossDown'), sub: name, kind: 'won', flag: 0 };
  }

  function nigeSettle(c, won, res) {
    var s = settleText(c, won, res);
    G.hud.bossName = G.hud.bossTag = '';
    if (s.kind === 'nakama') {                     // なかまに なった：つぎの1問は圧をかけない。生まれてはじめての1人だけは、武将をたおしたときと同じ間を取る
      X.B.calmQ = true;
      if (!(X.save.nakama || []).length && X.B.nige.nakama.length === 1) c.hold = Tune.holdBossDown;
    }
    if (won) { ZB.Strike.nigeDown(s.kind === 'nakama', s.flag, ZB.Foes.of(c.p.skill)); Sfx.nigeWin(s.flag, s.kind === 'nakama'); }
    else { ZB.Strike.byeBoss(); F.bossFlee(); Sfx.flee(); }
    if (s.kind === 'nakama' || c.teach) Fx.setBanner(label(s.main, won ? 'bannerGold' : 'banner'), s.sub ? label(s.sub, 'sub') : null, 1.25);
    else if (won) ZB.Strike.word(s.main, s.kind === 'flag' ? s.sub : '', won);      // 足もとに小さな字（一撃の絵に かぶせない）
  }

  // 一騎打ち・総大将の最中に出た復習（武将の問題として解いた）：旗となかまの知らせだけ出す
  function nigeQuiet(c, won, res) {
    var s = settleText(c, won, res);
    // 式の下の1行はすぐ次の問題に替わるので、主人公のそばに絵で出す
    if (s.kind === 'nakama') { X.B.calmQ = true; ZB.Strike.friendIn(ZB.Foes.of(c.p.skill)); Sfx.nigeWin(s.flag, true); }
    else if (s.kind === 'flag') { ZB.Strike.flagUp(s.flag); Sfx.nigeWin(s.flag, false); }
  }

  // 新しく逃げた相手：答えを見て写した問題だけ（自分で解けた問題では、おそくても にげない。遅かった式の復習は、エンジンが だまって予約する）
  function fleeCheck(c, res) {
    var B = X.B, p = c.p, id = ZB.Foes.of(p.skill), name = ZB.Text.foe(id);
    if (!res || !res.addedToReview || fledOf(p.key)) return;
    ZB.Meta.met(X.save, id);
    B.nige.fled.push({ key: p.key, id: id, name: name, at: B.n, back: false, beaten: false });
    B.fleeing = { name: name, id: id };                    // 絵は showFlee（幕を進めたあと：帯が出るなら字は出さない）
    Sfx.flee();
    G.log('nige', { state: 'fled', key: p.key, name: name, to: res.addedToReview });
  }

  // 帰っていく絵（にこにこ顔で「また くるね」。答えを写したばかりの子を からかわない）
  function showFlee() {
    var B = X.B, f = B.fleeing;
    if (!f) return;
    B.fleeing = null;
    ZB.Strike.flee(f.id);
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
    else if (o.k === 'kaeshi') { o.now = B.war.won; o.done = o.now >= o.n; }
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

  // ------------------------------------------------------------ なかまの助け：1合戦に1回だけ、直しきって なかまに なった子が来てくれる
  //   はたが たおされる その瞬間なら、かわりに 受けとめてくれる（war.js の land）。そうでなければ、総大将との つばぜり合いで いっしょに押してくれる。星の数は変えない
  A.friendGuard = function () {
    var B = X.B, id = B.helper;
    if (!id || B.helped) return false;
    helpDone(id);
    ZB.Strike.help(id, ZB.Text.foe(id), true, B.helpStage); Sfx.friend(true);
    return true;
  };
  function friendPush() {
    var B = X.B, id = B.helper;
    if (!id || B.helped) return;
    helpDone(id);
    ZB.Strike.help(id, ZB.Text.foe(id), false, B.helpStage); Sfx.friend(false);
  }
  function helpDone(id) {
    var nk = X.save.nakama, i;
    X.B.helped = true; X.save.helpAt = X.save.battles | 0;
    for (i = 0; i < nk.length; i++) if (nk[i].c === id) nk[i].h = 1;
    G.log('friend', { id: id });
  }

  // 結果の画面用：まだもどってきていない（＝次の合戦で追いかける）相手の数
  A.pendingFled = function () {
    var a = X.B ? X.B.nige.fled : [], n = 0, i;
    for (i = 0; i < a.length; i++) if (!a[i].beaten) n++;
    return n;
  };

  // ------------------------------------------------------------ 毎フレーム
  A.tick = function (dt, now, c) {
    var B = X.B, r = B.rush;
    if (r.on && r.goal) r.lastTick = now;          // 時計の無い流星（ゆっくりな子）
    else if (r.on) {
      // 流星タイムの時計は壁時計。止めるのは、答えを見せている間だけ（一時停止は shift が面倒を見る）
      if (c && !c.done && X.help.level >= 3) r.startAt += now - r.lastTick;
      r.lastTick = now;
      r.left = r.ms - (now - r.startAt);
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
    G.hud.bossName = G.hud.bossTag = '';
    var at = B.plan.acts.indexOf(to === 'jikkuri' || to === 'todome' ? 'gen' : to);
    if (at < 0) { B.plan.acts.splice(B.act + 1, 0, to); at = B.act + 1; }
    B.act = at - 1; B.melee.on = B.melee.on || to === 'melee';
    next(now, 0);
    if (to === 'jikkuri') { B.gen.step = B.gen.combo; F.bossSkip(B.gen.combo); }
    if (to === 'todome') { B.gen.step = B.gen.combo + 1; F.bossSkip(B.gen.combo + 1); F.bossStun(); }
  };
  // 合戦を いま終わらせる（結果の画面を見る）。won = 勝ち・負け・'flags'（はたを ぜんぶ取られた）
  A.debugEnd = function (won) { var B = X.B, now = performance.now(); if (!B || B.phase === 'fin') return; X.ui.clearProblem(); X.cur = null; if (won === 'flags') { B.flags = 0; F.flags(0, false, B.maxFlags); finishLost(now); return; } B.phase = 'gen'; B.won = !!won; if (F.boss) { if (won) F.bossDie(); else F.bossFlee(); } ZB.Strike.sweepUp(); finish(now); };
  A.force = function (p) { if (p) { if (!p.tier) p.tier = 'core'; forced.push(p); } return forced.length; };
})();
