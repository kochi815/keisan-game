/*
 * ズバッと！ほしがえし — 幕の進行（① 先陣 → ② 一騎打ち → ③ 流星タイム → ④ 大乱戦 → ⑤ 総大将）と にげ武将
 * game.js から呼ばれる：begin（合戦のはじめ）/ pick（次の問題）/ onPresent（問題が出た）/ strike（正解の一撃）/ advance（幕を進める）/ tick（毎フレーム）。
 * 時間で区切る幕（①③④）は「時間を過ぎた次の正解」で終わる。問題数で区切る幕（②⑤）も、長引いたら次の正解で切り上げる
 * （ゆっくりな子でも合戦が 170 秒以内に終わり、総大将まで届くように）。
 * にげ武将＝復習（SRS）の顔：まちがえた問題は覆面のモクモクが持って逃げ、同じ合戦の中・次の合戦・あした…と、もどってくる。
 * 勝つたびに旗が銅 → 銀 → 金、卒業（review.cleared）で「まいった！」→ なかま。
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
    B.duel = { left: 0, total: 0, made: false, startAt: 0, pre: false, preAt: 0, skill: '', shown: '', owe: false };
    B.rush = { on: false, done: false, startAt: 0, lastTick: 0, left: Tune.rushMs, count: 0, best: false };
    B.melee = { on: !!st.melee, ms: Tune.meleeMs, i: 0 };
    // 総大将のくせ（stages.js の gen）：連撃の数・層・即答型だけか。tiers があれば、層を順にくり返す（ふたご）
    B.gen = { step: 0, combo: gen.combo || Tune.genCombo[gk] + (gen.comboAdd | 0), tier: gen.tier || Tune.genTier[gk], tiers: gen.tiers || null, own: !!(gen.tier || gen.tiers),
      quick: !!gen.quick, kuse: gen.kuse || '', startAt: 0, minHits: 2, slow: false };
    B.rv = { n: 0, since: 9 };   // にげ武将の割り込み（この幕での数・前の割り込みからの問題数）
    B.nige = { fled: [], won: 0, lost: 0, nakama: [], slowUsed: false };
    B.shrink = [];               // まえより速く解けた式 [{ name, a: まえ ms, b: いま ms }]
    B.lastLight = false;         // 直前の問題が、やさしすぎる計算だったか
    B.calmNext = false;          // つぎの1問は時間の圧をかけない（はじめて なかまになった所を見てもらう）
  };

  // ------------------------------------------------------------ 出題
  function ask(tier, extra) {
    var o = { tier: tier, now: Date.now(), rng: X.rng }, k;
    if (extra) for (k in extra) o[k] = extra[k];
    return KG.Learn.next(X.learn, o);
  }

  // 気に入らない問題（bad）なら、出さなかったことにして引き直す（n 回まで）
  function askUntil(tier, extra, bad, n) {
    var p = ask(tier, extra);
    while (p && n-- > 0 && bad(p) && KG.Learn.discard(X.learn, p)) p = ask(tier, extra);
    return p;
  }
  // すぐ答えの出る問題。やさしすぎる計算（tune.light）が2問つづくときは1回だけ引き直す
  // （生まれて初めての合戦と、目安よりゆっくりな子は、そのまま：やさしい計算の連打が、その子の「なぎ払う」になる）
  function askQuick(tier, extra) {
    var o = { quick: true }, k, B = X.B, p;
    for (k in extra) o[k] = extra[k];
    p = askUntil(tier, o, function (q) { return B.lastLight && !B.firstEver && B.kidPace < Tune.slowPace && Tune.light[q.skill]; }, 1);
    B.lastLight = !!(p && Tune.light[p.skill]);
    return p;
  }
  // 小5の「先どり」：まだ数えるほどしか解いていない受験の計算を、日に1回だけ やさしい型で。無ければ ''
  function sakiSkill() {
    var list = Tune.saki[G.gradeKey()], s = X.save, day = ZB.Meta.dayKey(Date.now()), seen = {}, best = '', bn = 6, sum;
    if (!list || (s.battles | 0) < 2 || s.saki === day || (s.day && s.day.k === day && s.battles === s.day.n)) return '';   // 1日目は出さない
    try { sum = KG.Learn.summary(X.learn, Date.now()); } catch (e) { return ''; }
    sum.skills.forEach(function (k) { seen[k.id] = k.n; });
    list.forEach(function (id) { if ((seen[id] | 0) < bn) { bn = seen[id] | 0; best = id; } });
    if (best) s.saki = day;
    return best;
  }

  // にげ武将（期限の来た復習・同じ合戦の中でもどってくる相手）を、いま割り込ませてよいか
  function wantReview() {
    var B = X.B, cap;
    if (B.rally > 0) return false;
    if (B.phase === 'van') { if (B.asked < Tune.vanReviewAfter) return false; cap = 2; }
    else if (B.phase === 'melee') cap = Tune.reviewMax;
    else return false;
    if (B.rv.n >= cap || B.rv.since < Tune.reviewGap) return false;
    return KG.Learn.peekDue(X.learn, Date.now()) > 0;
  }

  A.pick = function () {
    if (forced.length) return forced.shift();
    var B = X.B, g = B.gen, rally = B.rally > 0, p = null, tier, id;
    switch (B.phase) {
      case 'duel':               // 一騎打ち：いま伸ばしたいスキルを同じ種類で（エンジンが 1 問目をやさしい型にする）。
        // 2問目から、武将の名乗りとちがう計算が返ってきたら、名乗った計算を名指しして引き直す（腕だめし中は、2問で つぎの計算へ移ってしまう）。
        // はじめから名指しにすると、同じ計算の復習の割り込みと「ひと息」（2問つづけてつまずいたら確実な問題）がはたらかない
        // 先陣で見送った重い相手がいる・期限の来た相手がたまっている：圧のない ここで、武将の前に にげ武将として1人
        if (!B.duel.made && !B.duel.pre && (B.duel.owe || KG.Learn.peekDue(X.learn, Date.now()) >= Tune.duelReviewAt)) p = ask('review');
        if (!p) p = ask('core');
        if (B.duel.skill && B.fail < 2 && p.skill !== B.duel.skill && KG.Learn.discard(X.learn, p)) p = ask('core', { skill: B.duel.skill });
        break;
      case 'rush':               // 流星タイム：即答型だけ（ARCHITECTURE 12.3）で、答えが2打まで。null を返さない
        p = askQuick('sure', { maxKeys: Tune.rushKeys });
        break;
      case 'melee':              // 大乱戦：easy 7：core 3。にげ武将が 1〜3 回わりこむ
        id = Tune.meleePattern[G.gradeKey()]; id = id.charAt(B.melee.i % id.length);
        tier = rally ? 'sure' : id === 'c' ? 'core' : 'easy';
        if (wantReview()) p = ask('review');     // null のことがある（ARCHITECTURE 11.1-1）。そのときは下でふつうの層
        if (!p) { p = id === 'q' && !rally ? askQuick(tier) : ask(tier); B.melee.i++; }
        break;
      case 'gen':
        if (g.step < g.combo) {
          tier = rally ? 'sure' : g.tiers ? g.tiers[g.step % g.tiers.length] : g.tier;
          // くせ「にがてを連れてくる」：期限の来た にげ武将がいれば、それを先に（いなければ、ふつうの連撃）
          if (tier === 'review') p = (KG.Learn.peekDue(X.learn, Date.now()) > 0 ? ask('review') : null) || ask(g.slow ? 'easy' : Tune.genTier[G.gradeKey()]);
          else p = g.quick ? askQuick(tier) : ask(tier);
        }
        // じっくり：期限の来た復習があればそれを。無ければ一段むずかしい問題（目安どおりに解ける小5は、日に1回だけ先どり。ゆっくりな子は、いま伸ばしている計算）
        else if (g.step === g.combo) {
          p = KG.Learn.peekDue(X.learn, Date.now()) > 0 ? ask('review') : null;
          if (!p && !g.slow && B.fail < 2 && (id = sakiSkill())) p = ask('hard', { skill: id, lvl: 0 });
          if (!p) p = ask(g.slow ? 'core' : 'hard');
        }
        // とどめ：必ず決まる問題。ただし 1打で終わらない（ためて「カッ、ズバーン」）
        else p = askUntil('sure', { quick: true, maxKeys: 2 }, function (q) { return q.answer.keys.length < 2; }, Tune.todomeTry);
        break;
      default:                   // 先陣：はじめは sure、つぎも すぐ答えの出る問題（連打でなぎ払う）。いきおいが上がってから、ふつうの easy
        tier = B.asked < (B.firstEver ? Tune.vanSureFirst : Tune.vanSure) || rally ? 'sure' : 'easy';
        // 期限の来た相手。重いものは先陣の連打を止めてしまうので見送り（もう1つ軽い相手をさがす）、一騎打ちの前に出す
        if (wantReview() && (p = ask('review')) && KG.Learn.par(X.learn, p).std > Tune.vanReviewStd && KG.Learn.discard(X.learn, p)) {
          B.duel.owe = true;
          p = ask('review', { avoid: [p.key] });
          if (p && KG.Learn.par(X.learn, p).std > Tune.vanReviewStd && KG.Learn.discard(X.learn, p)) p = null;
        }
        if (!p) p = B.asked < Tune.vanQuick && (tier === 'sure' || !B.firstEver) ? askQuick(tier) : ask(tier);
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
  function compareMs(c, hit, res) {
    var B = X.B, key = c.p.key, prev = prevMs(key), m = X.save.slowMs || (X.save.slowMs = {}), ks;
    if (c.noTime) return;
    if (hit.clean && prev - c.ms >= Tune.shrinkMin && c.ms <= prev * Tune.shrinkK) {
      hit.from = prev; hit.raw = c.ms;
      B.shrink.push({ name: exprOf(c.p), a: prev, b: c.ms });
      G.log('shrink', { key: key, a: Math.round(prev), b: Math.round(c.ms) });
    }
    if (hit.clean ? !prev && !(res && res.addedToReview) : false) return;       // つまずいていない式は覚えない
    delete m[key];                                                              // 入れ直して、いちばん新しい所へ
    if (!(res && res.review && res.review.cleared)) m[key] = Math.round(hit.clean ? c.ms : Math.max(prev, c.ms));
    ks = Object.keys(m);
    if (ks.length > Tune.slowKeys) delete m[ks[0]];
  }

  A.onPresent = function (c, now) {
    var B = X.B, p = c.p, prev = prevMs(p.key);
    // もどってきた相手：まえに かかった時間を、式の下に小さく出しておく（時間の線は出さない）
    if (prev >= 1500 && (p.review || fledOf(p.key))) c.note = T('prevMs', ZB.sec(prev));
    if (B.calmNext) { B.calmNext = false; c.eligible = false; }
    if (B.phase === 'gen' && p.review && B.gen.step === B.gen.combo) {          // じっくりの問題が、にげた相手だった
      Fx.setBanner(label(T('stun'), 'bannerGold'), label(T('nigeAlly', ZB.Text.nigeName(p, skillOf(p))), 'sub'), 1.7);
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
      S.rush(c, hit, t, Math.max(B.rush.count, (t - B.rush.startAt) / Tune.rushMs * Tune.rushArtMs));     // 絵の段は「何発目か」と「どこまで来たか」の大きいほう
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
    switch (B.phase) {
      case 'van':
        if (t - B.phaseAt >= Tune.vanMs) enterDuel(t);
        break;
      case 'duel':
        if (c.nige) { B.duel.preAt = t; break; }   // 一騎打ちの前の にげ武将：武将のよろいは へらない（次の問題で武将が名乗る）
        B.duel.left--;
        if (c.last) {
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
        if (B.rush.done) afterRush(t);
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
          Fx.setBanner(label(T('stun'), 'bannerGold'), label(T('jikkuri'), 'sub'), 1.3);
          G.log('boss', { state: 'stun' });
        } else if (g.step === g.combo + 1) {
          Fx.setBanner(label(T('todome'), 'bannerGold'), null, 1.3);
          Sfx.bgmMode('gen');
          G.log('boss', { state: 'todome' });
        }
        break;
    }
    G.schedule(Math.max(delay, c.hold));
  };

  function enterDuel(now) {
    var B = X.B;
    G.softSave();
    B.phase = 'duel'; B.phaseAt = now;
    B.duel.left = B.duel.total = Tune.duelN[G.gradeKey()];
    B.duel.made = false;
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
    var B = X.B, name = ZB.Text.bossName(skillOf(p), p.mix);      // p.mix：2問目から別の計算に替わる → 1つのスキルの名前では名乗らない（「分数奉行」）
    B.duel.made = true;
    B.duel.startAt = now;
    B.duel.skill = B.duel.shown = p.mix ? '' : p.skill;
    F.bossEnter('duel', markOf(p), B.duel.total, 0, lookOf(p));
    G.hud.bossName = name;
    Sfx.bossIn();
    // 直前に にげ武将をたおしたところなら、その知らせ（「うちとったり！」「どうの はた！」）を読むひまを残してから名乗る（名前は上の札にすぐ出る）
    var show = function () { if (X.B === B && B.phase === 'duel') Fx.setBanner(label(T('bossIn', name), 'banner'), label(T('bossInSub'), 'sub'), 1.5); };
    if (B.duel.preAt && now - B.duel.preAt < 1000) G.after(850, show); else show();
    G.log('boss', { state: 'in', kind: 'duel', name: name, skill: p.skill });
  }

  // それでも名乗りとちがう計算が出たとき（つまずきが続いて、確実な問題に替えた など）：武将が わざを かえる（名前と旗のしるしを、その計算に）
  function changeWaza(p) {
    var B = X.B, name = ZB.Text.bossName(skillOf(p), '');
    B.duel.shown = p.skill;
    F.bossTurn(markOf(p), lookOf(p));
    G.hud.bossName = name;
    Fx.setBanner(label(T('bossTurn'), 'banner'), label(name, 'sub'), 1.1);
    Sfx.stomp();
    G.log('boss', { state: 'turn', kind: 'duel', name: name, skill: p.skill });
  }

  function startRush(now) {
    var B = X.B, r = B.rush, h = G.hud;
    r.on = true; r.startAt = r.lastTick = now; r.left = Tune.rushMs; r.count = 0;
    F.arena = false;
    B.front = 0.66;              // 群れがなだれこんでくる（なぎ払う相手）
    F.nightT = 1;                // 空が一気に夜になる
    h.rushOn = true; h.rushCount = 0; h.rushLeft = 1;
    Sfx.bgmMode('rush'); Sfx.rushStart();
    Fx.setBanner(label(T('rushStart'), 'bannerGold'), label(T('rushSub'), 'sub'), 1.1);
    G.log('rush', { state: 'start' });
  }

  // 流星タイムは壁時計で 12 秒ちょうど。毎回同じ条件なので、問数は正直に比べられる記録になる
  function endRush(now) {
    var B = X.B, r = B.rush, c = X.cur;
    r.on = false; r.done = true;
    G.hud.rushOn = false;
    r.best = X.save.bestRush > 0 && r.count > X.save.bestRush;   // 自己最高のときだけ祝う（はじめての回は比べる相手がいない）
    Sfx.rushEnd(r.best);
    // 少ない回は、数を大きく言わない（結果の画面には小さく出る）
    Fx.setBanner(label(r.count >= 4 || r.best ? T('rushEnd', r.count, Math.round(Tune.rushMs / 1000)) : T('rushEndFew'), 'bannerGold'), r.best ? label(T('rushBest'), 'sub') : null, 1.4);
    G.log('rush', { state: 'end', count: r.count, best: r.best, ms: Math.round(now - r.startAt) });
    G.softSave();
    // いま解いている問題は、圧なしでそのまま解ける（打っている最中に入れ替えない）。その正解で次の幕へ
    if (c && !c.done) { c.timed = false; X.ui.calm(); }
    else afterRush(now);         // 問題と問題のすき間で終わった：次に出る問題から次の幕
  }

  function afterRush(now) { if (X.B.melee.on) enterMelee(now); else enterGen(now); }

  function enterMelee(now) {
    var B = X.B;
    B.phase = 'melee'; B.phaseAt = now;
    // ⑤に入る予定の時刻まで。予定より遅れている合戦では、遅れのぶん短くなる（ゆっくりな子でも総大将まで届く）
    B.melee.ms = clamp(Tune.planGenAt - (now - B.t0), Tune.meleeMinMs, Tune.meleeMs);
    B.melee.i = 0;
    B.rv.n = 0; B.rv.since = 1;  // 1問はさんでから、まず1回
    F.arena = false;
    F.dense = true;              // 密度最大。左奥からも流れ込む
    B.front = Tune.meleeFront0;
    G.hud.frontOn = true;
    Sfx.bgmMode('melee'); Sfx.meleeIn();
    Fx.setBanner(label(T('meleeIn'), 'banner'), label(T('meleeSub'), 'sub'), 1.1);
    G.log('melee', { state: 'start', ms: Math.round(B.melee.ms) });
  }

  function enterGen(now) {
    var B = X.B, g = B.gen, late = now - B.t0 - (Tune.planGenAt - (B.melee.on ? 0 : 27000));
    G.softSave();
    if (B.melee.on) G.log('melee', { state: 'end' });
    B.phase = 'gen'; B.phaseAt = now;
    g.step = 0; g.startAt = 0;
    g.minHits = 2;
    if (late >= Tune.lateGen) { if (g.combo > 2) g.combo--; g.minHits = 1; }   // 予定より遅れていたら、連撃を1問へらし、1発目からでも切り上げる
    // ゆっくりな子：連撃が1発20秒ずつ止まらないように、小5の連撃は easy に（ステージのくせで層が決まっているときは、そのまま）。じっくりは core
    g.slow = G.learnNow().pace >= Tune.slowPace;
    if (g.slow && !g.own && g.tier === 'core') g.tier = 'easy';
    F.dense = false;
    F.bossEnter('gen', '★', g.combo + 2, 0, ZB.Stages.lookOf(X.stage));
    var name = ZB.Text.genName(X.stage);         // 城は国ごとの大王、とりでは隊長
    G.hud.bossName = name;
    G.hud.frontOn = false;
    Sfx.genIn(); Sfx.bgmMode('gen');
    Fx.setBanner(label(name, 'banner'), label(T('genSub_' + g.kuse) || T(X.stage.kind === 'shiro' ? 'genSub' : 'fortSub'), 'sub'), 1.5);
    G.log('boss', { state: 'in', kind: 'gen', combo: g.combo, slow: g.slow });
  }

  function finish(now) {
    var B = X.B;
    B.phase = 'fin';
    B.endAt = now;
    G.hud.bossName = '';
    Sfx.bgmStop(0.2);
    X.ui.clearProblem(true);     // とどめの答えは金色のまま残す。テンキーは「もう打たなくてよい」見た目に
    G.log('finisher', {});
    G.after(700, function () { Fx.setBanner(label(T('dawn'), 'bannerGold'), null, 1.3); });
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
    Fx.setBanner(label(T(f ? 'nigeBack' : 'nigeIn'), 'banner'), label(name, 'sub'), 1.2);
    G.log('nige', { state: 'in', key: p.key, name: name, back: !!f, box: box });
  }

  // 復習の結果を見せる。won = きれいに勝ったか。res.review = { cleared, box, up, light?, done? }（無いこともある）
  function settleText(c, won, res) {
    var B = X.B, p = c.p, rv = res && res.review, f = fledOf(p.key), name = (c.nige && c.nige.name) || ZB.Text.nigeName(p, skillOf(p)), flag;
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
    else { F.bossFlee(); Sfx.flee(); }
    Fx.setBanner(label(s.main, won ? 'bannerGold' : 'banner'), s.sub ? label(s.sub, 'sub') : null, 1.25);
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
    slow = c.judge.misses === 0 && !c.revealed && !c.assisted;
    if (slow) { if (B.nige.slowUsed) return; B.nige.slowUsed = true; }
    name = ZB.Text.nigeName(p, skillOf(p));
    B.nige.fled.push({ key: p.key, name: name, at: B.n, back: false, beaten: false, slow: slow });
    ZB.Strike.flee(name, slow);
    if (slow) Sfx.hint(); else Sfx.flee();
    G.log('nige', { state: 'fled', key: p.key, name: name, slow: slow, to: res.addedToReview });
  }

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
      if (r.left <= 0) endRush(now);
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
