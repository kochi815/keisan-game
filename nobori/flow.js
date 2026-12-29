/*
 * ほしのぼり — 出題の組み立て。DOM に依存しない（Node からも require できる）。
 *
 * 決まり（第8版。docs/spec-final2.md 2章・4.4・4.7）：
 *   ・1プレイは、ずっと1本の「くさり」。前の答えが、つぎの式の頭になる（KG.Learn.nextChain の wide）。
 *     つなげられないとき（null）だけ next で仕切り直し、「新しい くさり」になる（item.fresh）。選び直しはしない。
 *   ・何を出すか（弱点・出し直し・きのうの分・約束・受験の計算・本気度）は、ぜんぶエンジンが決める（KG.Learn.begin）。ここは頼みかたの ならびだけ：
 *     はじめの LAUNCH_LEN 問は軽く → つながる計算 → CALM_EVERY 問ごとに じっくり1問（role:'calm'。時計は止まる）→ さいごの10秒と延長は、時計が止まらない手だけ。
 *   ・分かれ道：3回目のプレイからは FORK_GAP 問ごと、2回目は見本に1つ（tune.js の FORK_*。はじめての回は出さない）。じっくり1問の番に置く（考える所を ふやさない）。
 *     「むずかしい みち」＝ 弱点枠の1問（role:'weak'）、「やさしい みち」＝ つながる軽い手。看板どおりに見える組にする（heavyLook。1×7 が「むずかしい」に出ない）。2つとも先に作っておき、選ばなかったほうを取り消す（KG.Learn.discard）。
 *   ・弱点3問・（小5は）受験の5つの型3問が おくれていたら、じっくりの番を弱点枠に替え、時計が WEAK_LATE_MS をすぎたら1問おきに足す（1回が短い子でも、最低3問の約束を守る）。
 *   ・時計を止めた合計が STOP_SOFT_MS をこえたら、重い問題（par.heavy）と じっくりの番を出さない（1プレイの長さを守る。出ている問題は、解き終わるまで止まったまま）。
 *   ・延長：進むほど1段ずつ重く（OVER_TIER。小5）。
 *   ・とっくん（toku）：TOKU_N 問。1問目から選んだ計算だけ（focus）。じっくり（jiku）：JIKU_N 問。ふつうの回と同じ ならびで、時計が無い。
 *
 *   var flow = NB.Flow.create({ learn, L: KG.Learn, tune: NB.Tune, rng, now, toku, jiku, run });     // toku = 選んだ組 { id, skills } か null、jiku = じっくりか、run = 何回目のプレイか
 *   var item = flow.begin();                 // 待機・結果の画面に出す1問目（この前に KG.Learn.begin）
 *   item = flow.next({ phase:'main'|'spurt'|'over', misses, help, stoppedMs, clockMs, overN });       // 直前の問題の結果を渡して、つぎの1問。問数が決まった回が終わったら null
 *        → 分かれ道の番なら { fork: true, hard: item, easy: item }。選んだら item = flow.choose('hard'|'easy')
 *   flow.end(shown);                         // その回の終わり・やめるとき。使わなかった問題を取り消す（shown ＝ 出ていて答えなかった1問）
 *   item = { p, par, kind:'launch'|'chain'|'step'|'hard'|'over'|'toku', star（星に乗って考える＝時計が止まる）, timed（着地する弧で飛ぶ）, hurry（よけるものを出してよい）, light,
 *            linked（前の答えとつながっている）, fresh（新しい くさりの はじめ）, pos, len, no（何問目か。0 から）, preview:[つぎの item], ahead（はじめて会う先取りの計算） }
 *
 * つぎの1問（予告と、足場の絵のため）は、1つだけ先に作っておく。場面が変わった・2回まちがえた ときは取り消して作り直す（KG.Learn.discard）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});

  function create(o) {
    var L = o.L, st = o.learn, T = o.tune, rng = o.rng || Math.random;
    var clock = o.now || function () { return Date.now(); };
    var g5 = st.grade >= 5, keys = g5 ? T.MAX_KEYS.g5 : T.MAX_KEYS.g2;
    var toku = o.toku || null, jiku = !!o.jiku && !toku, run = o.run || 1;
    var made = 0, from = null;             // 作った数・つぎの式の頭になる答え
    var ahead = null;                      // 先に作った1問（か、分かれ道）
    var calmAt = 0, forkAt = 0, forks = 0;            // つぎの じっくり1問・分かれ道の番号
    var badRun = 0, phase = 'main', stopped = 0, overN = 0, clockAt = 0, lateAt = 0;
    var known = {};                        // もう会ったことのある計算（先取りに はじめて会ったかを見る）
    var counts = { linked: 0, fresh: 0, calm: 0, weak: 0, review: 0, morning: 0, must: 0, discard: 0, toku: 0, breath: 0, heavySkip: 0, fork: 0, hard: 0 };

    function ri(a, b) { return a + Math.floor(rng() * (b - a + 1)); }
    function drop(p) { if (p && L.discard(st, p)) counts.discard++; }
    function ask(x) { x.now = clock(); if (o.rng) x.rng = o.rng; return x; }

    function wrap(p, kind, linked) {
      var par = L.par(st, p), star = kind !== 'over' && (kind === 'step' || kind === 'hard' || !!par.heavy);
      return {
        p: p, par: par, kind: kind, star: star || kind === 'toku',
        timed: !star && kind !== 'toku' && kind !== 'over',
        // 急かしてよい問題（よけるもの）：急かさない種類・重い問題・出し直し・弱点は のぞく（2.4）
        hurry: !star && kind === 'chain' && !par.calm && !par.heavy && !p.review && !p.weak,
        light: !!(p.chain && (p.chain.bridge || p.chain.light)),
        linked: !!linked, fresh: !linked && made > 0, pos: 0, len: 1, no: made, preview: [],
        ahead: !g5 && T.AHEAD_SKILLS.indexOf(p.skill) >= 0 && !known[p.skill],
      };
    }

    // つなげて1問。だめなら新しいくさり。時計が止まらない場面では、重い問題をさける
    function pull(kind, chainAsk, freshAsk, noHeavy) {
      var p = from != null ? L.nextChain(st, ask(Object.assign({ from: from, wide: true }, chainAsk))) : null, linked = !!p;
      if (p && noHeavy && L.par(st, p).heavy) {
        // その子には重い手だった：もっと軽い手で、1度だけ つなぎなおす。それでも重ければ くさりを切る
        drop(p); counts.heavySkip++;
        p = L.nextChain(st, ask(Object.assign({ from: from, wide: true }, chainAsk, { maxMs: (chainAsk.maxMs || 5000) * 0.6 })));
        if (p && L.par(st, p).heavy) { drop(p); p = null; }
        linked = !!p;
      }
      if (!p) p = L.next(st, ask(noHeavy ? { role: 'rush', maxKeys: keys.dash } : freshAsk));
      return wrap(p, kind, linked);
    }
    function easy() { return pull('chain', { tier: 'easy', maxMs: T.CHAIN_MAX_MS.main, maxKeys: keys.main }, { tier: 'easy' }); }

    // 看板の「むずかしい・やさしい」が、子どもの目に そのとおりに見えるか。小5は 重さ（par.std）。小2は、九九の段・くり上がり・けた数で見る（九九は どの段も std が同じなので、1×7 が「むずかしい」に出てしまう）
    function heavyLook(it) {
      if (g5) return it.par.std / 1000 + (/^frac_/.test(it.p.skill) ? 0.5 : 0);
      var m = /^(\d+)([^\d])(\d+)$/.exec(it.p.key), a, b, lo, hi, op;
      if (!m) { m = it.p.key.match(/\d+/g) || []; return /□/.test(it.p.key) ? (/×/.test(it.p.key) || m.some(function (x) { return +x > 20; }) ? 2.4 : 1.4) : 2.3; }
      a = +m[1]; b = +m[3]; op = m[2]; lo = Math.min(a, b); hi = Math.max(a, b);
      if (op === '×') return hi >= 10 ? 3 : lo === 1 ? 0.5 : lo === 2 || a === 5 || b === 5 ? 1.2 : lo >= 6 ? 2.6 : hi >= 6 ? 2.1 : 1.7;
      if (op === '÷') return 2.6;
      if (op === '+') return hi < 10 ? (a + b <= 10 ? 0.9 : 1.7) : hi >= 100 ? 1.8 : lo < 10 ? (a % 10 + b % 10 >= 10 ? 2.3 : 1.3) : a % 10 + b % 10 >= 10 || a + b > 100 ? 3 : lo % 10 && hi % 10 ? 2.2 : 1.5;
      return a <= 10 ? 0.9 : b < 10 ? (a % 10 < b ? (a < 20 ? 1.9 : 2.5) : 1.2) : a % 10 < b % 10 ? 3 : a > 100 ? 2.4 : b % 10 ? 2.1 : 1.4;
    }
    // 分かれ道を置いてよいか
    function forkNow() { return !toku && phase === 'main' && run >= T.FORK_FROM && made >= forkAt && (run > T.FORK_FROM || forks < 1) && !(jiku && made > T.JIKU_N - 4) && badRun === 0; }

    function make() {
      // もう長く止めた回：重い問題は休み。ただし、弱点3問と（小5は）受験の5つの型3問が まだなら、先に それを出す（1回に最低3問の約束）
      var it, p, tired = stopped >= T.STOP_SOFT_MS && (stopped >= T.STOP_HARD_MS || (counts.weak >= 3 && (!g5 || counts.must >= 3)));
      if (toku) {
        if (made >= T.TOKU_N) return null;
        p = from != null ? L.nextChain(st, ask({ from: from, wide: true, focus: toku.skills })) : null;
        it = wrap(p || L.next(st, ask({ focus: toku.skills })), 'toku', !!p);
        it.len = T.TOKU_N; it.pos = made;
        if (it.p.focus || toku.skills.indexOf(it.p.skill) >= 0) counts.toku++;
      } else if (jiku && made >= T.JIKU_N) {
        return null;
      } else if (phase === 'over') {
        // 延長：時計が止まらない手だけ。小5は、進むほど1段ずつ重くなる
        var k = T.OVER_TIER.filter(function (q) { return overN >= q.n; }).pop();
        it = pull('over', { tier: g5 ? k.tier : 'easy', maxMs: g5 ? k.ms : T.CHAIN_MAX_MS.over, maxKeys: keys.over }, null, true);
      } else if (badRun >= 2) {
        // 2問つづけて つまずいた：エンジンの「ひと息」にまかせる（くさりは切れる）
        counts.breath++;
        it = wrap(L.next(st, ask({ tier: 'easy' })), 'chain', false);
      } else if (phase === 'spurt') {
        it = pull('chain', { tier: 'easy', maxMs: T.CHAIN_MAX_MS.spurt, maxKeys: keys.dash }, null, true);
      } else if (made < T.LAUNCH_LEN) {
        it = pull('launch', { tier: 'sure', maxMs: T.CHAIN_MAX_MS.launch, maxKeys: keys.chain }, { role: 'rush', maxKeys: keys.dash }, true);
        it.pos = made; it.len = T.LAUNCH_LEN;
      } else if (forkNow()) {
        // 分かれ道：むずかしいほう（つながっていない1問として先に作る）→ やさしいほう（つながる手）
        //   やさしいほうが重く見えたら（弱点が まだ無い子の「5×3」と「6×4」など）、もっと軽い手を頼みなおす。看板と中身を合わせる
        var h = wrap(L.next(st, ask({ role: 'weak' })), 'hard', false), e, k2;
        // 弱点が「1×7」や「□＋2＝10」だと、「むずかしい みち」の看板に見えない：もう一度 弱点を、それでも軽ければ じっくりの1問を頼む
        var least = g5 ? T.FORK_HARD_MIN.g5 : T.FORK_HARD_MIN.g2, named = g5 ? T.FORK_NAMED.g5 : T.FORK_NAMED.g2;
        for (k2 = 0; k2 < 4 && heavyLook(h) < least; k2++) { drop(h.p); h = wrap(L.next(st, ask(k2 < 2 ? { role: 'weak' } : k2 === 2 ? { role: 'calm' } : { tier: 'easy', skill: named[(run + forks) % named.length] })), 'hard', false); }
        e = easy();
        for (k2 = 0; k2 < 4 && (e.star || heavyLook(e) >= heavyLook(h) * 0.9); k2++) {
          drop(e.p);
          e = k2 < 2 ? pull('chain', { tier: 'sure', maxMs: Math.max(1500, Math.min(3600, h.par.std * 0.8)), maxKeys: keys.main }, { tier: 'sure' }, true) : wrap(L.next(st, ask(k2 === 2 ? { tier: 'sure' } : { tier: 'sure', maxKeys: 1 })), 'chain', false);
        }
        forks++; counts.fork++;
        forkAt = made + ri(T.FORK_GAP[0], T.FORK_GAP[1]);
        calmAt = made + T.CALM_EVERY;
        return { fork: true, hard: h, easy: e, preview: [], from: from, no: made };
      } else if (!tired && (made >= calmAt || (counts.weak < 3 && lateWeak()))) {
        // じっくりの番：弱点が おくれているときだけ、弱点枠にする（1回に最低3問の約束。エンジンの保険は問題数で数えるので、1回が短い子だと間に合わない）
        var rl = counts.weak < (made < 9 ? 1 : made < 15 ? 2 : 3) || lateWeak() && counts.weak < 3 ? 'weak' : 'calm';
        it = pull('step', { role: rl }, { role: rl });
        counts.calm++; lateAt = made + 2;
        calmAt = made + T.CALM_EVERY;
      } else if (g5 && counts.must < 3 && made >= lateAt && made > T.LAUNCH_LEN && (tired || counts.weak >= 3 && lateWeak())) {
        // 受験の5つの型だけ足りない：その中の軽いもの（約分・3.14・1/2＋1/4・まとめ算）を名指しする。時計を長く止めない
        it = wrap(L.next(st, ask({ tier: 'easy', skill: T.MUST_LIGHT[(run + made) % T.MUST_LIGHT.length] })), 'chain', false);
        lateAt = made + 2;
      } else if (tired) {
        // もう長く止めた回：重い手が入らない頼みかたで（maxMs が 6000 未満なら、エンジンが上限を守る）
        it = pull('chain', { tier: 'easy', maxMs: T.CHAIN_MAX_MS.tired, maxKeys: keys.main }, null, true);
      } else it = easy();
      return note(it);
    }
    // 弱点3問（小5は 受験の5つの型も3問）に まだ足りないか／足りないまま この回の後半に入ったか（1問おきに足す）
    function short3() { return counts.weak < 3 || (g5 && counts.must < 3); }
    function lateWeak() { return short3() && made >= lateAt && made > T.LAUNCH_LEN && (jiku ? made >= T.WEAK_LATE_N : clockAt >= T.WEAK_LATE_MS); }
    // 出すと決まった1問を数える（番号・つぎの頭・じっくりの間かく）
    function note(it) {
      if (it.linked) counts.linked++; else if (made > 0) counts.fresh++;
      if (it.p.weak) counts.weak++;
      if (T.MUST5.indexOf(it.p.skill) >= 0) counts.must++;
      if (it.p.review) { counts.review++; if (it.p.review.morning) counts.morning++; }
      it.no = made++;
      from = it.p.answer.type === 'rem' ? null : it.p.answer.text;
      if (it.star && it.kind === 'chain') calmAt = Math.max(calmAt, made + Math.floor(T.CALM_EVERY / 2));      // エンジンが重い弱点を出したすぐあとに、もう1問 じっくりを重ねない
      return it;
    }
    // 先に作ったものを なかったことにする（番号も頭も もどす）
    function undo(it, head) {
      if (it.fork) { drop(it.easy.p); drop(it.hard.p); forks--; counts.fork--; forkAt = made; from = head; return; }
      drop(it.p);
      made--;
      from = head;
      if (it.p.weak) counts.weak--;
      if (T.MUST5.indexOf(it.p.skill) >= 0) counts.must--;
      if (it.p.review) { counts.review--; if (it.p.review.morning) counts.morning--; }
      if (it.kind === 'step') { calmAt = made; counts.calm--; }
      if (it.linked) counts.linked--; else counts.fresh--;
    }

    function answerOf(it) { return it.p.answer.type === 'rem' ? null : it.p.answer.text; }
    var cur = null;
    function peekNext() {
      ahead = make();
      cur.preview = ahead && ahead.linked ? [ahead] : [];
      cur.next = ahead;
    }

    return {
      counts: counts,

      begin: function () {
        made = 0; from = null; ahead = null; badRun = 0; phase = 'main'; stopped = 0; overN = 0; known = {}; forks = 0; clockAt = 0; lateAt = 0;
        calmAt = T.LAUNCH_LEN + T.CALM_FIRST; forkAt = run > T.FORK_FROM ? ri(T.FORK_FIRST[0], T.FORK_FIRST[1]) : T.FORK_FIRST[0];
        try { L.summary(st, clock()).skills.forEach(function (s) { if (s.n > 0) known[s.id] = 1; }); } catch (e) { /* 無くても出せる */ }
        if (toku) cur = make();
        else {
          var p1 = L.next(st, ask({ role: 'first' })), k1;
          // 「もう1回」の入口なので、すぐ打てる軽いものに（■ 前は 10/12 の約分や 910＋70 が出て、もう1回の前に 宿題の顔をしていた）
          for (k1 = 0; k1 < 3 && (p1.answer.type === 'frac' || p1.answer.keys.length > T.FIRST_KEYS || L.par(st, p1).heavy || L.par(st, p1).std > T.FIRST_MAX_MS); k1++) { drop(p1); p1 = L.next(st, ask(k1 < 2 ? { role: 'rush', maxKeys: 2 } : { tier: 'sure', maxKeys: 2 })); }
          cur = wrap(p1, 'launch', false); cur.len = T.LAUNCH_LEN; note(cur); }
        cur.fresh = false;
        peekNext();
        return cur;
      },

      setToku: function (g) { toku = g || null; },
      setJiku: function (on) { jiku = !!on && !toku; },         // 1問目が出ている間に、60びょう ⇔ じっくり を選びなおした（出ている問題は そのまま）
      len: function () { return toku ? T.TOKU_N : jiku ? T.JIKU_N : 0; },

      next: function (info) {
        info = info || {};
        var was = cur, bad = info.misses > 0 || info.help >= 2, ph = info.phase || 'main';
        badRun = bad ? badRun + 1 : 0;
        stopped = info.stoppedMs || 0;
        overN = info.overN || 0;
        clockAt = info.clockMs || 0;
        known[was.p.skill] = 1;
        // 先に作った1問が、いまの場面に合わなければ作り直す
        if (ahead && (ph !== phase || (badRun >= 2 && !toku) || (!toku && ph !== 'main' && (ahead.fork || ahead.star)))) { undo(ahead, answerOf(was)); ahead = null; }
        phase = ph;
        cur = ahead || make();
        ahead = null;
        if (!cur || cur.fork) return cur;
        peekNext();
        return cur;
      },

      // 分かれ道で選んだ（kind ＝ 'hard' か 'easy'）。選ばなかったほうは取り消す
      choose: function (kind) {
        var f = cur;
        if (!f || !f.fork) return null;
        if (kind === 'hard') { drop(f.easy.p); cur = f.hard; counts.hard++; } else { drop(f.hard.p); cur = f.easy; }
        note(cur);
        peekNext();
        return cur;
      },

      end: function (shown) {
        if (ahead) { if (ahead.fork) { drop(ahead.easy.p); drop(ahead.hard.p); } else drop(ahead.p); ahead = null; }
        if (cur && cur.fork) { drop(cur.easy.p); drop(cur.hard.p); cur = null; }
        else if (shown && shown.p) drop(shown.p);
      },

      // 目安の時間は解くたびに変わるので、出す直前に計算し直す（重いかどうかは、作ったときのまま。絵と時計がくいちがわない）
      refresh: function (it) { it.par = L.par(st, it.p); return it; },
    };
  }

  NB.Flow = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Flow;
})();
