/*
 * ほしのぼり — 出題の組み立て（spec §6）。DOM に依存しない（Node からも require できる）。
 *
 *   var flow = NB.Flow.create({ learn: profile.learn, L: KG.Learn, tune: NB.Tune, rng, now: function () { return Date.now(); }, memo, focus, toku });
 *      // memo = プレイをまたいで覚えておくこと（game.js が持つ）、focus = 結果の画面で のびを見せている計算の id（1プレイに FOCUS_ASKS 問、名指しで出す）、
 *      // toku = 自分で選んだ「とっくん」の組 { skills:[計算の id…], rate, goal }（無ければ null。tune.js の TOKU）。流星ダッシュと ふみきり星が、ほとんど この計算になる
 *   flow.setToku(group);                        // 待機・結果の画面で とっくんを選びなおした（出ている1問目は さしかえない）
 *   var item = flow.begin();                  // 新しい1プレイ。待機・結果の画面に出す1問目（ランチ連鎖の1手目）
 *   item = flow.next({ phase: 'main'|'spurt'|'over', misses: n, revealed: bool, assisted: bool, stopLeftMs: ms, stepMs: ms, clockMs: ms });   // 直前の問題の結果を渡して、次の1問
 *   flow.end(shown);                          // その回の終わり・やめるとき。出したが使わなかった問題を取り消す（shown = 出ていて答えなかった1問）
 *   item = { p（problem）, par, kind:'launch'|'chain'|'dash'|'step'|'over', timed, light,
 *            first（連鎖の1手目＝式が全部入れ替わる）, last（連鎖の最後＝決めるとばね雲）, pos, len, preview:[item…]（つぎの予告。最大2）,
 *            dash:{ i, n }（流星ダッシュの何問目か・予定の問数）, dashEnd:{ hit, clean }（この1問の前で、流星ダッシュの組が終わった） }
 *
 * 連鎖は予告を出すために、始めるときに最後まで作っておく。連鎖の質（通った数にもどらない・つなぎを続けない・重い手やきたない数を
 * 出さない・行き止まりを避ける）は KG.Learn.nextChain が守るので、ここでは選び直さない（ARCHITECTURE 12.4・13.1）。
 * 重さの上限（maxMs。その子の記録で動かない std）だけを場面ごとに渡す。null が返ったら、そこで連鎖を切る。
 * 使わなかった手（2回ミスで切った残り・回の終わりの残り）は、うしろから順に KG.Learn.discard で取り消す。
 * 単発の問題は、流星ダッシュ＝即答型（next の quick:true）、ふみきり星＝復習 → のばしたい問題。
 *
 * 並べ方の決まり（プレイテスト1周目で直した所）：
 *   ・ばね雲（連鎖を走り切った大ジャンプ）のあとは、かならず流星ダッシュを SPRING_GAP 問まで（SPRING_GAP_MS たったら1問で）はさんでから
 *     ふみきり星を出す（すぐ星が来ると、0.2 秒で大ジャンプが止まって見えた）。
 *   ・時計が動いている間は、その子の目安（par.T）が DASH_MAX_T をこえる重い型を出さない。1組は DASH_MAX_MS まで。
 *     時計を止められない場面（ラストスパート）は、腕だめし中でも即答型だけ。
 *   ・小5：受験の計算（小数・分数・3.14・割合・逆算…）を、1プレイに EXAM_STEPS 問、ふみきり星として名指しで出す（はじめて会う計算は、
 *     時計の止まる所で）。重い計算は いちどに EXAM_ACTIVE 種類まで、★1 になるか EXAM_KEEP 問会うまで続ける（広く1問ずつだと、何も身につかない）。
 *     即答型の3つ（3.14・分数と小数・平方数）は、2回ほど正しく答えたら流星ダッシュにも混ぜる。
 *   ・小2：1プレイに、3年生の先取り（わり算）1問と、2年生の しあげ（くり上がり・くり下がりのある2けた、100からひく、□の九九）1問を ふみきり星で出す。
 *     出だし（ランチ連鎖）は、1回おきに九九から始める。ダッシュに「1+1」「3×1」が来たら頼み直す。
 *   ・「8−2」のような即答型の復習は、ばね雲のあとのダッシュで先に済ませる（時計を止める ふみきり星は、のばしたい問題に使う）。
 *     それでも ふみきり星に来たら、小2の「10までの計算・×1」（LIGHT_SKILLS）だけは、ダッシュの1問にまわす。
 *   ・結果の画面で のびを見せている計算（focus）は、毎回会うようにする（会わない回があると、数字が古いまま動かない。プレイテスト3周目で、
 *     目安より遅い子は 4〜5 割の回が空ぶりしていた）：流星ダッシュの1問に。その子の目安が FOCUS_DASH_T をこえる重い計算は ふみきり星で。
 *   ・とっくん（toku）：ダッシュの TOKU_RATE と、復習が無いときの ふみきり星（1プレイ TOKU_STEPS 問まで）を、選んだ計算にする。
 *     期限の来た復習は、いつもどおり先に出す（とっくんで にがてが止まらない）。目安が6秒をこえるダッシュの1問は急かさない（wrap）。
 *   ・できるようになった計算（★1・正しさ 85%・12 秒まで）の名指しは、1段むずかしい形にする（lvlOf。逆算の「5×(□−5)=40」、割合の「120 の 10%引き」）。
 * 出題のスキル名指し（next の opts.skill）は ARCHITECTURE 13.1 の契約。作れないときは、ふつうの core・quick が返る（p.skill で見分けて取り消す）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});

  function create(o) {
    var L = o.L, st = o.learn, T = o.tune, rng = o.rng || Math.random;
    var clock = o.now || function () { return Date.now(); };
    var g5 = st.grade >= 5;
    var keys = g5 ? T.MAX_KEYS.g5 : T.MAX_KEYS.g2;

    var group = null;          // いまの組 { kind, left, queue:[item], n, len, cut, stepsAfter }
    var lastKinds = [];        // 直近の組（同じ組を3回続けない）
    var stepsOwed = 0;         // このあと続けて出すふみきり星の数
    var held = null;           // とっておいた重い復習（ばね雲のあとのダッシュで見つけたもの。このあとの ふみきり星で出す）
    var lightRun = 0;          // 続けて「時計を止めないダッシュ」に回した、軽い復習の数
    var badRun = 0;            // 続けてつまずいた数（ミス・答えを見た・助けが出た）。2 問つづいたら名指しをやめて、エンジンの「ひと息」（確実に解ける1問）にまかせる
    var gapN = 0;              // ばね雲のあとのダッシュで出した数（次の組を そのぶん短くする）
    var examLeft = 0;          // この回に、あと何問 名指しで出すか（小5は受験の計算、小2は3年生の先取り）
    var named = {};            // この回に、もう名指しで出した計算（1プレイの中では、ちがう種類にする）
    var firstRun = false;      // 生まれてはじめての回か（小5は、ここで受験の計算を2問見せる）
    var examOk = [];           // 流星ダッシュに混ぜてよい受験の計算（組を決めるたびに作り直す）
    // プレイをまたいで覚えておくこと（game.js が持つ。Flow は1プレイごとに作り直すので）。shift = 前の回の出だしに「10倍・1/10」が入っていた
    //   kuku = 前の回は九九で始めた（小2）
    var memo = o.memo || {};
    var focus = o.focus || null, focusLeft = 0;                // のびを見せている計算と、この回にあと何問 名指しで出すか
    var toku = o.toku || null, tokuLeft = 0, tokuLast = '';   // とっくんの計算・この回にあと何問 ふみきり星で出すか・さいごに出した とっくんの計算
    var clockNow = 0;          // 時計の進み（ms）
    var spurt = false;         // ラストスパート（時計の動いている最後の 10 秒。名指しも、すぐ答えられるものだけ）
    var starred = {};          // この回に ふみきり星で出した式（同じ式で 2 度 時計を止めない）
    var counts = { chain: 0, dash: 0, step: 0, launch: 0, over: 0, cut: 0, broke: 0, discard: 0, short: 0, probeStep: 0, exam: 0, lightDash: 0, late: 0, ahead: 0, carry: 0, focus: 0, reask: 0, toku: 0, relaunch: 0 };

    function ri(a, b) { return a + Math.floor(rng() * (b - a + 1)); }

    // 時間の圧をかけてよい問題（ARCHITECTURE 12.3・13.1）：即答型で、復習でなく、時計が動いている場面のもの
    function timedOf(p, kind) {
      return kind !== 'step' && !!p.quick && !p.review && (p.tier === 'sure' || p.tier === 'easy');
    }

    function wrap(p, kind) {
      var light = !!(p.chain && (p.chain.bridge || p.chain.light)), par = L.par(st, p);
      // 頼み直しても この子には重いままのダッシュの1問は、急かさない（雲が沈まない・ギアが落ちない）
      return { p: p, par: par, kind: kind, timed: timedOf(p, kind) && !(kind === 'dash' && par.T > T.DASH_MAX_T), light: light, first: false, last: false, pos: 0, len: 1, preview: [] };
    }

    function drop(p) { if (L.discard(st, p)) counts.discard++; }

    // ---- 連鎖。始めるときに最後まで作る（予告を出すため）。選び直しはしない
    function build(kind, len, maxMs) {
      var g = { kind: kind, queue: [], n: 0, cut: false };
      var from = null, flip = false, shift = false;
      var head = kind === 'launch' ? kukuHead() : kind === 'chain' && firstRun && !g5 && !counts.chain && !badRun ? firstKuku() : null;
      if (head) { head.first = true; g.queue.push(head); g.n = 1; from = head.p.answer.text; }
      while (g.queue.length < len) {
        var tier = kind === 'launch' || kind === 'over' ? 'sure' : (flip = !flip) ? 'sure' : 'easy';
        var ask = { from: from, tier: tier, maxKeys: keys.chain, maxMs: maxMs, now: clock(), rng: rng };
        var p = L.nextChain(st, ask);
        // 「72 ÷ 0.1」「80 × 0.1」の形は、1つの連鎖に1手まで。前の回の出だしに入っていたら、今回の出だしでは さける
        // （1度だけ頼み直す。同じ from で頼むと、直前の手が取り消されて別の手が出る）
        if (p && p.skill === 'dec_shift' && (shift || (kind === 'launch' && memo.shift))) p = L.nextChain(st, ask) || L.nextChain(st, ask);
        if (p && p.skill === 'dec_shift') shift = true;
        if (!p) { g.cut = true; break; }
        // 次の手の先頭にできない答え（あまり・分数。ふつう出ない）は、取り消してそこで切る
        if (p.answer.type === 'rem' || p.answer.type === 'frac') { drop(p); g.cut = true; break; }
        var it = wrap(p, kind);
        it.first = g.n === 0;
        it.pos = g.n++;
        g.queue.push(it);
        from = p.answer.text;
      }
      g.len = g.queue.length;
      if (kind === 'launch') memo.shift = shift;
      if (g.cut) counts.cut++;
      return g.len ? g : null;
    }

    // 小2の、生まれてはじめての回：出だし（10までの たし算・ひき算）のつぎの連鎖は、2・5のだんから。
    // （ゆっくりな子は、はじめの1分の半分が1年生の計算で、九九に会うのが 45 秒後だった。出だしでつまずいた子には出さない）
    function firstKuku() {
      var p = L.next(st, { tier: 'sure', skill: T.FIRST_KUKU[Math.floor(rng() * T.FIRST_KUKU.length)], lvl: 0, quick: true, maxKeys: keys.chain, now: clock(), rng: rng });
      if (T.FIRST_KUKU.indexOf(p.skill) >= 0 && !p.review && !timesOne(p)) return wrap(p, 'chain');
      drop(p);
      return null;
    }

    // 小2の出だしの1問目を、1回おきに九九にする（正確な段から。8 → ×3 → 24 のように、答えがそのまま次の式の先頭になる）。なければ null
    function kukuHead() {
      if (g5) return null;
      memo.kuku = !memo.kuku;
      if (!memo.kuku) return null;
      var ls = T.LAUNCH_KUKU.filter(function (id) { return seen[id] && seen[id].stars >= 1 && seen[id].acc >= 0.85; }), i, p;
      for (i = 0; i < 2 && ls.length; i++) {
        p = L.next(st, { tier: 'sure', skill: ls[Math.floor(rng() * ls.length)], lvl: 0, quick: true, maxKeys: keys.chain, now: clock(), rng: rng });
        if (/^mul_[2-9]$/.test(p.skill) && !p.review && !timesOne(p)) return wrap(p, 'launch');
        drop(p);
      }
      memo.kuku = false;
      return null;
    }

    function popChain(g) {
      var it = g.queue.shift();
      // 短すぎる連鎖は、ばね雲なし
      it.last = !g.queue.length && g.kind !== 'over' && g.len >= T.CHAIN_MIN;
      it.preview = g.queue.slice(0, 2);
      it.len = g.len;
      return it;
    }

    // いまの連鎖の残りを取り消す（うしろから順に）
    function dropQueue() {
      if (!group || !group.queue) return;
      for (var i = group.queue.length - 1; i >= 0; i--) drop(group.queue[i].p);
      group.queue.length = 0;
    }

    // 名指しの むずかしさ：できるようになった計算は、1段むずかしい形で（★2 なら いちばん上。小2は1段まで）。
    // いつもの時間が LVL_MAX_MS をこえる子には上げない（時計を止める時間が足りなくなる）
    function lvlOf(id) {
      var s = seen[id];
      if (!s || s.stars < 1 || !(s.acc >= T.LVL_ACC) || !(s.n >= T.LVL_N)) return 0;
      return !g5 ? 1 : !(s.ms <= T.LVL_MAX_MS) ? 0 : s.stars >= 2 ? 2 : 1;
    }
    // 即答型（EXAM_QUICK）のうち、この子が流星ダッシュで解ける速さか。目安が DASH_MAX_T をこえる子（ゆっくりな小5の 3.14 など）には、
    // 重い計算と同じように ふみきり星で出す（「ダッシュに出るから あとでよい」と後ろに回していて、3週目は 25 回に 1 問しか会わなかった）
    function dashable(id) {
      var s = seen[id];
      return !(s && s.n >= T.EXAM_DASH_N && s.ms > 0 && s.ms + (s.tk > 0 ? s.tk : 1.8) * keyMs > T.DASH_MAX_T * 0.95);
    }

    // ---- 小5：受験の計算の名指し（ふみきり星の1問）
    //   腕だめし中は、エンジンの関門のうち受験の計算（EXAM_GATES。前提がもう通っているもの）を先に出す。関門として数えられるので、
    //   腕だめしは長引かない。なければ・腕だめしのあとは examOrder の順。
    //   この子には重すぎる（目安が EXAM_MAX_T をこえる）ものは取り消して、次の候補にする。ぜんぶだめなら null（ふつうの core に落ちる）
    function examStep(now) {
      var sm = L.summary(st, now), list = [], i, p;
      // 2回目のプレイから先の腕だめし中は、2問目は関門だけ（ほかの計算を足すと、そのぶん関門が進まず、腕だめしが長引く）
      var gatesOnly = sm.placing && !firstRun && counts.exam > 0;
      function n(id) { return seen[id] ? seen[id].n : 0; }
      function open(id) { return !!seen[id] && seen[id].unlocked; }
      seen = {};
      sm.skills.forEach(function (s) { seen[s.id] = s; });
      if (sm.placing) {
        list = T.EXAM_GATES.filter(function (g) { return !open(g[0]) && n(g[0]) < 5 && g[1].every(open); }).map(function (g) { return g[0]; });
        list.sort(function (a, b) { return (n(b) > 0) - (n(a) > 0); });          // 途中まで見た関門を先に（2問つづけて合えば通る）
      }
      if (!gatesOnly) list = list.concat(examOrder(n).filter(function (id) { return list.indexOf(id) < 0; }));
      // 生まれてはじめての回の1問目の星は、入り口の小数（0.3×8）。小数×小数だと、触って 20 秒の子が 20 秒以上かたまった
      if (firstRun && counts.exam === 0) list.unshift(T.EXAM_FIRST);
      list = list.filter(function (id) { return !named[id]; });
      for (i = 0; i < list.length && i < 3; i++) {
        p = L.next(st, { tier: 'core', skill: list[i], lvl: lvlOf(list[i]), now: now, rng: rng });
        if (p.skill === list[i] && L.par(st, p).T <= T.EXAM_MAX_T) { named[p.skill] = true; counts.exam++; return p; }
        drop(p);
      }
      return null;
    }

    // 腕だめしのあとの順番：いま のばしている重い計算（いちどに EXAM_ACTIVE 種類。★1 になるか EXAM_KEEP 問会うまで続ける。その中では、会った数の少ない順）
    // → ひととおり済んだ重い計算（★2 になるまで、会った数の少ない順）→ 即答型（ダッシュにも出るので、あとでよい）。
    function examOrder(n) {
      function open2(id) { return !(seen[id] && seen[id].stars >= 2); }
      function quickSkill(id) { return T.EXAM_QUICK.indexOf(id) >= 0 && dashable(id); }
      function done(id) { return !!seen[id] && (seen[id].stars >= 1 || n(id) >= T.EXAM_KEEP); }
      function byN(a, b) { return n(a) - n(b); }
      var heavy = T.EXAM_ORDER.filter(function (id) { return !quickSkill(id) && open2(id); });
      var act = heavy.filter(function (id) { return n(id) > 0 && !done(id); }).slice(0, T.EXAM_ACTIVE);
      heavy.forEach(function (id) { if (act.length < T.EXAM_ACTIVE && act.indexOf(id) < 0 && !done(id)) act.push(id); });
      // 即答型（3.14・平方数・分数と小数）に はじめて会う2問は、この回の1問目に。会えば流星ダッシュにも出る（あと回しにすると、1週間たっても平方数に会わなかった）
      var fresh = counts.exam === 0 ? T.EXAM_ORDER.filter(function (id) { return quickSkill(id) && n(id) < T.EXAM_DASH_N; }).slice(0, 1) : [];
      return fresh.concat(act.slice().sort(byN), heavy.filter(function (id) { return act.indexOf(id) < 0; }).sort(byN), T.EXAM_ORDER.filter(function (id) { return quickSkill(id) && open2(id); }));
    }

    // ---- 小2：ふみきり星の名指し（1プレイに AHEAD_STEPS 問）。3年生の先取り（わり算・何十のかけ算。九九の 6〜9 のだんが正確になった子だけ）と、
    // 2年生の しあげ（くり上がり・くり下がりのある2けた、100からひく、□の九九。みんなに）を、かわるがわる。もう速くなったものは出さない。なければ null
    function pickNamed(ids, count, now) {
      var i, p;
      for (i = 0; i < ids.length && i < 2; i++) {
        p = L.next(st, { tier: 'core', skill: ids[i], lvl: lvlOf(ids[i]), now: now, rng: rng });
        if (p.skill === ids[i] && L.par(st, p).T <= T.EXAM_MAX_T) { named[p.skill] = true; counts[count]++; return p; }
        drop(p);
      }
      return null;
    }
    function aheadStep(now) {
      if (placing()) return null;
      function n(id) { return seen[id] ? seen[id].n : 0; }
      function open2(id) { return !named[id] && !(seen[id] && seen[id].stars >= 2); }
      function ahead() {
        if (!T.AHEAD_REQ.every(function (id) { var s = seen[id]; return s && s.unlocked && s.n >= 2 && s.acc >= T.AHEAD_ACC; })) return null;
        // AHEAD_KEEP 問会うまでは前から順に。そのあとは、会った数の少ないもの（先取りの2つで止まって、21 日目も新しい計算に会わなかった）
        return pickNamed(T.AHEAD_ORDER.filter(open2).sort(function (a, b) { return (n(a) >= T.AHEAD_KEEP) - (n(b) >= T.AHEAD_KEEP) || (n(a) >= T.AHEAD_KEEP ? n(a) - n(b) : 0); }), 'ahead', now);
      }
      function carry() {
        // CARRY_KEEP 問会うまでは同じものを先に。ひととおり会ったら、いちばん会っていないもの
        var ids = T.CARRY_ORDER.filter(open2).sort(function (a, b) { return (n(a) >= T.CARRY_KEEP) - (n(b) >= T.CARRY_KEEP) || (n(a) >= T.CARRY_KEEP ? n(a) - n(b) : n(b) - n(a)); });
        return pickNamed(ids, 'carry', now);
      }
      var carryFirst = counts.ahead > counts.carry || (counts.ahead === counts.carry && rng() < 0.5);
      return carryFirst ? carry() || (counts.ahead ? null : ahead()) : ahead() || (counts.carry ? null : carry());
    }

    // 名指しの1問を作る。その計算でない・×1・目安が maxT をこえるものは取り消して null
    function askFor(id, tier, maxKeys, now, maxT) {
      var p = L.next(st, { tier: tier, skill: id, lvl: lvlOf(id), maxKeys: maxKeys, now: now, rng: rng });
      if (p.skill === id && !timesOne(p) && L.par(st, p).T <= maxT) return p;
      drop(p);
      return null;
    }
    // のびを見せている計算：流星ダッシュの1問として出す。小2の「6〜9のだん」（kuku69）は、4つの段のどれか。
    // 即答型でなくてよい（目安が6秒をこえる問題は、wrap が急かさない1問にする）。この子には重すぎるものは、focusStep（ふみきり星）で
    function focusDash(maxKeys, now) {
      if (!(focusLeft > 0) || !focus || badRun >= 2) return null;
      var id = focus === 'kuku69' ? T.AHEAD_REQ[Math.floor(rng() * T.AHEAD_REQ.length)] : focus, p;
      if (!seen[id] || !(seen[id].n > 0)) return null;
      p = askFor(id, 'easy', maxKeys, now, spurt ? T.DASH_MAX_T : T.FOCUS_DASH_T);
      if (p && p.review) { drop(p); p = null; }
      if (p) { focusLeft--; counts.focus++; }
      return p;
    }
    // ふみきり星で：ダッシュで出せる速さのもの（FOCUS_DASH_T まで）は、時計が後半に入ってもまだ出ていないときだけ
    function focusStep(now, late) {
      if (!(focusLeft > 0) || !focus || focus === 'kuku69' || !seen[focus]) return null;
      var p = askFor(focus, 'core', null, now, T.FOCUS_STEP_T);
      if (p && !late && L.par(st, p).T <= T.FOCUS_DASH_T) { drop(p); return null; }
      if (p) { focusLeft--; counts.focus++; named[focus] = true; }
      return p;
    }

    // ---- とっくん（自分で選んだ計算）。会ったことのある計算のうち、会った数の少ないものを少し先に。いま出したばかりの計算は、いちばん後ろ
    function tokuIds(min) {
      return toku.skills.filter(function (id) { return seen[id] && seen[id].n >= min; })
        .map(function (id) { return { id: id, k: Math.min(12, seen[id].n) / 12 + rng() * 1.6 + (id === tokuLast ? 9 : 0) }; }).sort(function (a2, b) { return a2.k - b.k; }).map(function (x) { return x.id; });
    }
    function tokuOne(tier, maxKeys, now, maxT, min) {
      var ids = tokuIds(min), i, p;
      for (i = 0; i < ids.length; i++) if ((p = askFor(ids[i], tier, maxKeys, now, maxT))) { tokuLast = p.skill; counts.toku++; return p; }
      return null;
    }

    // 即答型の1問（流星ダッシュ・延長フライト。null を返さない）。
    // quiet：ダッシュでは、期限の来た即答型の復習（1回ミスした式・見守り中の式など）を印なしでまぜてよい
    function quickOne(kind, tier, maxKeys, now) {
      var ask = { tier: tier, quick: true, quiet: kind === 'dash', maxKeys: maxKeys, now: now, rng: rng }, p, k;
      if (kind === 'dash' && toku && badRun < 2 && group && (p = tokuDash(maxKeys, now))) return p;
      if (kind === 'dash' && group && !group.gap && (p = focusDash(maxKeys, now))) return p;
      if (kind === 'dash' && badRun < 2 && examOk.length && group && !(group.exam >= T.EXAM_DASH_MAX) && rng() < T.EXAM_DASH_RATE) {
        p = L.next(st, { tier: tier, skill: examOk[Math.floor(rng() * examOk.length)], lvl: 0, maxKeys: maxKeys, now: now, rng: rng });
        if (p.quick && !p.review && T.EXAM_QUICK.indexOf(p.skill) >= 0 && L.par(st, p).T <= T.DASH_MAX_T) { group.exam = (group.exam || 0) + 1; return p; }
        drop(p);
      }
      p = L.next(st, ask);
      // 小2：もうできている とても軽い計算（1+1・3×1）は頼み直す。時計の動いている所なので、その子の目安が DASH_MAX_T をこえるものも1度だけ頼み直す
      if (kind === 'dash') {
        for (k = 0; k < T.LIGHT_REASK && !g5 && !p.review && (T.LIGHT_SKILLS.indexOf(p.skill) >= 0 || timesOne(p)) && seen[p.skill] && seen[p.skill].stars >= 1; k++) { drop(p); counts.reask++; p = L.next(st, ask); }
        if (!p.review && L.par(st, p).T > T.DASH_MAX_T) { drop(p); counts.reask++; p = L.next(st, ask); }
      }
      // 「10倍・1/10」は1組に1問まで（いちばん長い単元になっていた）
      if (kind === 'dash' && group && p.skill === 'dec_shift') {
        if (group.shift) { drop(p); p = L.next(st, ask); }
        group.shift = true;
      }
      return p;
    }

    // とっくんの問題が、時計の進みのわりに少ない（ゆっくりな子は1回 19 問ほどしか解かないので、割合だけだと 0〜2 問の回が出る）
    function tokuBehind() { return !!toku && counts.toku < (toku.goal || T.TOKU_GOAL) * Math.min(1, clockNow / T.TOKU_PACE_MS); }
    // ばね雲のあとの短いダッシュ（大ジャンプを見せきる所）は、すぐ答えられるものだけ
    function tokuDash(maxKeys, now) {
      if (!group.gap && rng() >= (toku.rate || T.TOKU_RATE) && !tokuBehind()) return null;
      return tokuOne('easy', maxKeys, now, group.gap || spurt ? T.DASH_MAX_T : T.TOKU_DASH_T, 2);
    }

    // 1 をかけるだけの九九（「1×1」「8×1」。どの段の計算として出ても）
    function timesOne(p) { return /^(1×\d+|\d+×1)$/.test(p.key); }

    // 軽い復習：即答型で、次の正解が「こくふく」でないもの（こくふくになる式は、星として見せる）
    function isLight(p) { return !!p.quick && !(p.review && p.review.left != null && p.review.left <= 1); }
    function lightDash(p) {
      var it = wrap(p, 'dash');       // 復習なので timed にはならない（急かさない）
      it.first = true;
      counts.lightDash++;
      return it;
    }

    // 単発の問題。重い問題が返ってきたら、演出のほうを合わせる（timed でなければ、ただよって待つ）
    // room = 時計を止めてよい残り（ふみきり星として出せるか。止められない場面は null）
    function single(kind, tier, maxKeys, room) {
      var now = clock(), p;
      if (kind === 'step') {
        if (held && badRun < 2) { p = held; held = null; }                                    // ばね雲のあとのダッシュで見つけた、重い復習
        else p = L.next(st, { tier: 'review', now: now, rng: rng });
        // とくに軽い復習では時計を止めない（小2の「8−2」・×1、小5の「60÷2」。この回に もう ふみきり星で出した式も）。印なしのダッシュの1問として出し、
        // 星は次の1問にまわす（受験の計算を じっくり考える席が、軽い復習で埋まっていた）
        if (p && isLight(p) && (starred[p.key] || (lightRun < T.LIGHT_RUN_MAX && (g5 ? L.par(st, p).std <= T.LIGHT_STD_G5 : T.LIGHT_SKILLS.indexOf(p.skill) >= 0)))) {
          lightRun++; stepsOwed++; counts.step--;
          return lightDash(p);
        }
        lightRun = 0;
        var fresh = false;
        if (!p && badRun < 2) {
          if (toku) { if (tokuLeft > 0 && (p = tokuOne('core', null, now, T.EXAM_MAX_T, 1))) tokuLeft--; }
          else p = focusStep(now, clockNow >= T.FOCUS_LATE_MS);
          if (p && examLeft > 0) examLeft--;
        }
        if (!p && examLeft > 0 && badRun < 2) {
          p = g5 ? examStep(now) : aheadStep(now);
          if (p) { examLeft--; fresh = !g5 && !seen[p.skill]; if (p.skill === focus && focusLeft > 0) { focusLeft--; counts.focus++; } }
        }
        if (!p) {
          var want = { tier: rng() < T.HARD_STEP_RATE && !placing() ? 'hard' : 'core', now: now, rng: rng };
          p = L.next(st, want);
          // 「8×1」では時計を止めない（1度だけ頼み直す。復習で来たものは、そのまま出す）
          if (!p.review && timesOne(p)) { drop(p); p = L.next(st, want); }
        }
      } else if (kind === 'dash' && placing() && room != null && !(toku && badRun < 2 && group && (p = tokuDash(maxKeys, now)))) {
        // 腕だめし中の流星ダッシュ：ふつうの easy でたのむ（即答型の関門が通る。関門が 8 問出ていなければ重い型も 1 問まざる）。
        // quick だけでたのむと、関門はふみきり星でしか進まず、このゲームだけで遊ぶ子の腕だめしが 10 プレイこえても終わらなかった。
        p = L.next(st, { tier: tier, maxKeys: maxKeys, now: now, rng: rng });
        var pr = L.par(st, p);
        var slow = !(p.quick && !p.review) && pr.std <= T.CHAIN_MAX_MS.main && pr.T > T.DASH_MAX_T;
        if (slow && !group.gap && !group.gate) group.gate = true;       // 目安の長い関門は、1組に1問だけ通す（続けて出さない。急かさない＝ timed ではない）
        else if (slow || (!(p.quick && !p.review) && pr.std > T.CHAIN_MAX_MS.main)) {
          // 重い型（「1/4 + 1/3」や、その子には重い「1000 − 448」）は流れを止めるので、ダッシュの中には出さない。
          // 時計を止められるなら ふみきり星として出し、止められないなら取り消して即答型にする
          // （ばね雲のすぐあとのダッシュでは、星にしない）
          if (room >= T.STEP_NEED_MS && !(group && group.gap)) { kind = 'step'; counts.step++; counts.probeStep++; }
          else { drop(p); p = quickOne(kind, tier, maxKeys, now); }
        }
      } else if (!p) {
        p = quickOne(kind, tier, maxKeys, now);
      }
      if (kind === 'step') starred[p.key] = true;
      var it = wrap(p, kind);
      it.first = true;
      it.fresh = !!fresh;              // 3年生の先取りに、はじめて会う（game.js が「わり算に ちょうせん！」と知らせる）
      return it;
    }

    // 後半の、軽めの ふみきり星：時計を止めてよい残りが少ないとき（前半の重い1問に長くかかった子）でも、残りで解けそうなものがあれば1問だけ出す。
    // 復習 → 小5は受験の即答型 → のばしたい問題、の順に見て、その子の目安が limit におさまる最初のもの。なければ null（星は出さない）
    function lateStep(limit) {
      var now = clock(), asks = [{ tier: 'review' }], i, p;
      if (g5) T.EXAM_QUICK.slice().sort(function () { return rng() - 0.5; }).forEach(function (id) { asks.push({ tier: 'core', skill: id, lvl: 0 }); });
      asks.push({ tier: 'core' });
      for (i = 0; i < asks.length; i++) {
        if (i === 0 && held) { p = held; held = null; }
        else { asks[i].now = now; asks[i].rng = rng; p = L.next(st, asks[i]); }
        if (!p) continue;
        if (L.par(st, p).T * T.STEP_LATE_K <= limit && !starred[p.key] && !(p.review && T.LIGHT_SKILLS.indexOf(p.skill) >= 0)) { starred[p.key] = true; var it = wrap(p, 'step'); it.first = true; counts.late++; return it; }
        drop(p);
      }
      return null;
    }

    // 腕だめしの途中か。summary() は重い（1回 1ms 前後）ので、組を決めるときにだけ読み直し、組の中では控えを使う
    var placingNow = null, seen = {}, keyMs = 400;      // seen = 会ったことのある計算 { id: summary().skills の1つ }、keyMs = その子の1キーの時間
    function placing(fresh) {
      if (fresh || placingNow == null) {
        var sm = L.summary(st, clock());
        placingNow = !!sm.placing;
        keyMs = sm.keyMs || keyMs;
        seen = {};
        sm.skills.forEach(function (s) { seen[s.id] = s; });
        // 小5：ダッシュに混ぜてよい受験の計算（即答型）＝もう何度か会って、だいたい合っているもの
        examOk = !g5 ? [] : sm.skills.filter(function (s) { return T.EXAM_QUICK.indexOf(s.id) >= 0 && s.n >= T.EXAM_DASH_N && s.acc >= T.EXAM_DASH_ACC && dashable(s.id); }).map(function (s) { return s.id; });
      }
      return placingNow;
    }

    // ---- 次の組を決める
    function pickGroup(phase) {
      var pl = placing(true), due = L.peekDue(st, clock());
      // 短い組にするのは、復習の多い日だけ（腕だめし中も短くすると、3 手ごとにばね雲が来て 2〜4 回目だけ高度が高く出た）
      var short = due >= T.DUE_MANY;
      var kind;
      var c2 = lastKinds.slice(-2);
      if (c2.length === 2 && c2[0] === c2[1]) kind = c2[0] === 'chain' ? 'dash' : 'chain';   // 同じ組を3回続けない
      else kind = rng() < (toku ? (tokuBehind() ? T.CHAIN_RATE_BEHIND : T.CHAIN_RATE_TOKU) : pl ? T.CHAIN_RATE_PLACING : T.CHAIN_RATE) ? 'chain' : 'dash';
      lastKinds.push(kind);
      if (lastKinds.length > 4) lastKinds.shift();
      var g = null;
      if (kind === 'chain') {
        g = build('chain', short ? T.CHAIN_LEN_SHORT : ri(T.CHAIN_LEN[0], T.CHAIN_LEN[1]) - (gapN > 0 ? T.GAP_CHAIN_CUT : 0), phase === 'main' ? T.CHAIN_MAX_MS.main : T.CHAIN_MAX_MS.spurt);
        if (g) { counts.chain++; if (g.len < T.CHAIN_MIN) counts.short++; }
      }
      if (!g) {
        g = { kind: 'dash', left: short ? T.DASH_LEN_SHORT : Math.max(T.DASH_LEN_SHORT, ri(T.DASH_LEN[0], T.DASH_LEN[1]) - gapN), queue: null, n: 0, hit: 0, clean: true };
        g.total = g.left;
        counts.dash++;
      }
      gapN = 0;
      // この組のあとに出すふみきり星の数（腕だめし中は 3 手に 1 回、ふだんは 6 手に 1 回以上）
      g.stepsAfter = phase === 'main' ? (pl ? (g.kind === 'chain' ? 2 : 1) : due >= T.DUE_MANY ? 2 : rng() < T.STEP_TWO_RATE ? 2 : 1) : 0;
      return g;
    }

    function fromGroup(g, info) {
      if (g.kind === 'dash') {
        g.left--;
        // ばね雲のあとのダッシュで、期限の来た軽い復習を済ませておく（ふみきり星の枠を「8−2」で使わない。時間も余分にかからない）。
        // 重い復習が出てきたら、このあとの ふみきり星にとっておく
        if (g.gap && !held && info.phase === 'main') {
          var rv = L.next(st, { tier: 'review', now: clock(), rng: rng });
          if (rv && isLight(rv)) { g.n++; return lightDash(rv); }
          held = rv || null;
        }
        var it = single('dash', 'easy', keys.dash, info.phase === 'main' && info.stopLeftMs != null ? roomOf(info) : null);
        it.pos = g.n++;
        if (!g.gap && it.kind === 'dash') it.dash = { i: it.pos, n: g.total };
        return it;
      }
      return popChain(g);
    }

    // 組のあとの ふみきり星の数。時計を止めた合計が「ここまでの進み」に足りなければ 1 問足す
    // （速い子は 1 問 2〜3 秒で解くので、止まる合計が 6 秒ほどにしかならず、のばしたい問題が少ないまま 75 秒で終わっていた）
    function stepsFor(info, base) {
      if (info.clockMs == null || info.stopLeftMs == null) return base;
      var used = T.STOP_BUDGET_MS - info.stopLeftMs, pace = T.STOP_TARGET_MS * Math.min(1, info.clockMs / T.STOP_PACE_MS);
      return used < pace - T.STOP_BEHIND_MS ? Math.min(T.STEP_MAX_RUN, base + 1) : base;
    }

    // 時計を止めてよい残り。後半の ふみきり星のぶんは、時計が STOP_KEEP_UNTIL_MS に来るまで取り置く
    // （前半で使い切ると、星空に入ってから終わりまで、軽い計算と同じ景色だけが続いた）
    function roomOf(info) {
      if (info.stopLeftMs == null) return Infinity;
      return info.stopLeftMs - (info.clockMs != null && info.clockMs < T.STOP_KEEP_UNTIL_MS ? T.STOP_KEEP_MS : 0);
    }

    function groupDone(g) { return !g || (g.kind === 'dash' ? g.left <= 0 : !g.queue.length); }

    // 流星ダッシュの組が、この1問の前で終わったか（組の途中の数え方もここ。info = 直前の問題の結果）
    function tallyDash(g, info) {
      if (!g || g.kind !== 'dash' || g.gap || !(g.n > 0)) return;
      if (info.misses > 0 || info.revealed) g.clean = false; else g.hit++;
    }

    // 次の1問（info は next と同じ。組の切りかえは全部ここ）
    function step(info) {
      var phase = info.phase || 'main';
      spurt = phase !== 'main';
      clockNow = info.clockMs || 0;
      badRun = info.misses > 0 || info.revealed || info.assisted ? badRun + 1 : 0;
      // 2回ミス・答えを見た直後は連鎖を切る（次はエンジンの「ひと息」が出る）
      // （ランチ連鎖は切らない。確実に解ける手だけなので、最初の加速を最後まで体験させる）
      if (group && group.kind === 'chain' && group.queue.length && (info.revealed || info.misses >= 2)) { dropQueue(); group.cut = true; group.broke = true; counts.broke++; }
      // 流星ダッシュ1組の長さの上限：2 問以上出て、合計がこれをこえたら、そこで組を終わりにする（60 秒の時計の半分を1組が使わない）
      if (group && group.kind === 'dash' && group.n > 0) {
        group.spent = (group.spent || 0) + (info.lastMs || 0);
        if (group.gap ? group.spent > T.SPRING_GAP_MS : group.n >= 2 && group.spent > T.DASH_MAX_MS) group.left = 0;
      }

      if (phase === 'over') {
        // 延長フライト：確実に解ける軽い連鎖でつなぐ（途中だった連鎖は、そのまま走り切らせる）
        counts.over++;
        if (!group || group.kind === 'dash' || !group.queue.length) group = build('over', T.OVER_MAX, T.CHAIN_MAX_MS.over);
        if (group) {
          var c = popChain(group);
          c.last = false;
          c.kind = 'over';
          return c;
        }
        return single('over', 'sure', keys.over);
      }

      if (groupDone(group)) {
        // ばね雲のあと：大ジャンプを見せきってから星へ（即答の流星ダッシュをはさむ）
        if (group && group.stepsAfter && phase === 'main' && group.kind !== 'dash' && group.len >= T.CHAIN_MIN && !group.broke && T.SPRING_GAP > 0) {
          group = { kind: 'dash', gap: true, left: T.SPRING_GAP, queue: null, n: 0, stepsAfter: group.stepsAfter };
          return fromGroup(group, info);
        }
        if (group && group.gap) gapN = group.n;
        if (group && group.stepsAfter && phase === 'main') { stepsOwed = stepsFor(info, group.stepsAfter); group.stepsAfter = 0; }
        // 続けて出す 2 問目から：直前の ふみきり星に長くかかったら、もう出さない（重い 2 問で 20 秒より長く止まると流れが切れる）
        else if (stepsOwed > 0 && !group && info.lastMs > T.STEP_LONG_MS) stepsOwed = 0;
        // 時計を止める合計には上限がある（spec §6-3）。残りが「ふみきり星1問ぶん」に足りなければ、もう出さない
        var room = roomOf(info);
        if (held && phase !== 'main') { drop(held); held = null; }
        if (phase !== 'main' || room < T.STEP_NEED_MS) stepsOwed = 0;
        else if (stepsOwed > 0 && room < (info.stepMs || 0) - T.STOP_OVERRUN_MS) {
          // この回の星に長くかかっていて、同じくらいの1問は残りに入らない：後半なら、残りで解けそうな軽めの1問にする
          stepsOwed = 0;
          var late = badRun < 2 && info.clockMs >= T.STOP_KEEP_UNTIL_MS ? lateStep(room + T.STOP_OVERRUN_MS) : null;
          if (late) { counts.step++; group = null; return late; }
        }
        if (stepsOwed > 0) {
          stepsOwed--;
          counts.step++;
          group = null;
          return single('step');
        }
        group = pickGroup(phase);
      }
      return fromGroup(group, info);
    }

    return {
      counts: counts,

      begin: function () {
        lastKinds = [];
        stepsOwed = 0;
        lightRun = 0;
        named = {};
        badRun = 0;
        gapN = 0;
        held = null;
        placingNow = null;
        placing(true);              // 出しはじめ（ランチ連鎖）の前に、その子の計算の控え（seen）を作る（九九で始める決まりが使う）
        starred = {};
        spurt = false;
        clockNow = 0;
        focusLeft = focus ? T.FOCUS_ASKS : 0;
        tokuLeft = T.TOKU_STEPS;
        tokuLast = '';
        firstRun = !(L.summary(st, clock()).totals.n > 0);
        examLeft = !g5 ? T.AHEAD_STEPS : firstRun ? T.EXAM_STEPS.first : placing() ? T.EXAM_STEPS.placing : T.EXAM_STEPS.main;
        group = build('launch', T.LAUNCH_LEN, T.CHAIN_MAX_MS.launch);
        // 出だしの連鎖が短く切れたら作り直す（ゆっくりな子の 16 回に 1 回は、1〜3 問で切れて、乗る前に時計ストップの星が来ていた）
        for (var rt = 0; rt < 4 && group && group.len < T.LAUNCH_MIN; rt++) { dropQueue(); counts.relaunch++; group = build('launch', T.LAUNCH_LEN, T.CHAIN_MAX_MS.launch); }
        counts.launch++;
        if (!group) return single('launch', 'sure', keys.dash);     // 連鎖が作れない（ふつう起きない）：確実に解ける単発で始める
        group.stepsAfter = 1;
        return popChain(group);
      },

      // とっくんを選びなおした（null で「おまかせ」）。出してある出だしの連鎖は そのまま
      setToku: function (g) { toku = g || null; tokuLeft = T.TOKU_STEPS; tokuLast = ''; },

      // info = { phase, misses, revealed, assisted, stopLeftMs, stepMs, clockMs, lastMs }：直前の問題の結果（lastMs = その問題にかかった時間）。
      //   stopLeftMs = 時計を止めてよい残り（ms）、stepMs = この回のふみきり星1問にかかった時間の平均（まだなら 0）、clockMs = 時計の進み
      next: function (info) {
        info = info || {};
        var was = group, it;
        tallyDash(was, info);
        it = step(info);
        if (was && was.kind === 'dash' && !was.gap && was !== group && !was.told) { was.told = true; it.dashEnd = { hit: was.hit, clean: was.clean }; }
        return it;
      },

      // その回の終わり・やめるとき：出したが使わなかった問題を取り消す（うしろから順に。shown は最後に出ていた1問）
      end: function (shown) {
        dropQueue();
        if (held) { drop(held); held = null; }
        if (shown && shown.p) drop(shown.p);
        group = null;
        stepsOwed = 0;
      },

      // 目安の時間は解くたびに変わるので、出す直前に計算し直す
      refresh: function (it) {
        it.par = L.par(st, it.p);
        // ふみきり星の重い問題は「時計が止まっているから じっくり考えて」と言っている所。考えている途中で答えを言わない
        // （エンジンの助けは 17 秒・答えは 19.5 秒で頭打ち。ゆっくりな子は、重い星の 2 割で あと数秒の所で答えが出ていた）
        if (it.kind === 'step' && !it.p.quick) {
          it.par.assistAt = Math.max(it.par.assistAt, T.STEP_ASSIST_MS);
          it.par.revealAt = Math.max(it.par.revealAt, T.STEP_REVEAL_MS);
        }
        return it;
      },
      timedOf: timedOf,
    };
  }

  NB.Flow = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Flow;
})();
