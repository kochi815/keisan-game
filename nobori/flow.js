/*
 * ほしのぼり — 出題の組み立て（spec §6）。DOM に依存しない（Node からも require できる）。
 *
 *   var flow = NB.Flow.create({ learn: profile.learn, L: KG.Learn, tune: NB.Tune, rng, now: function () { return Date.now(); } });
 *   var item = flow.begin();                  // 新しい1プレイ。待機・結果の画面に出す1問目（ランチ連鎖の1手目）
 *   item = flow.next({ phase: 'main'|'spurt'|'over', misses: n, revealed: bool, noStep: bool });   // 直前の問題の結果を渡して、次の1問
 *   item = { p（problem）, par, kind:'launch'|'chain'|'dash'|'step'|'over', timed, light,
 *            first（連鎖の1手目＝式が全部入れ替わる）, last（連鎖の最後＝決めるとばね雲）, pos, preview:[item…]（つぎの予告。最大2） }
 *
 * 連鎖は予告を出すために、始めるときに最後まで作っておく。エンジンがきれいに続けられない手を返したときは、
 * その手を選び直し → だめならそこで切る（目安が長すぎる手・息つぎの連続・同じ数にもどる手）。
 * 短く切れた出だしは、連鎖ごと選び直す（いちばん長く続いたものを使う）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});

  function create(o) {
    var L = o.L, st = o.learn, T = o.tune, rng = o.rng || Math.random;
    var clock = o.now || function () { return Date.now(); };
    var g5 = st.grade >= 5;
    var keys = g5 ? T.MAX_KEYS.g5 : T.MAX_KEYS.g2;

    var group = null;          // いまの組 { kind, left, queue:[item], seen:{}, lightRun, n, tierFlip, cut }
    var lastKinds = [];        // 直近の組（同じ組を3回続けない）
    var sinceStep = 0;         // 前のふみきり星から何手たったか
    var stepsOwed = 0;         // このあと続けて出すふみきり星の数
    var overCount = 0;
    var counts = { chain: 0, dash: 0, step: 0, launch: 0, over: 0, cut: 0, reroll: 0, broke: 0 };

    function ri(a, b) { return a + Math.floor(rng() * (b - a + 1)); }

    function timedOf(p, par) {
      // 時間の圧をかけてよい問題（ARCHITECTURE 11.1-3）
      return (p.tier === 'sure' || p.tier === 'easy') && !p.review && par.T <= 6000;
    }

    function wrap(p, kind) {
      var par = L.par(st, p);
      var light = !!(p.chain && (p.chain.bridge || p.chain.light));
      return { p: p, par: par, kind: kind, timed: timedOf(p, par), light: light, first: false, last: false, pos: 0, preview: [] };
    }

    // ---- 連鎖の1手。きれいに続かない手は選び直し、だめなら null（＝ここで切る）
    function chainStep(g, from, tier) {
      var avoid = [], tries, p, par, light, val;
      for (tries = 0; tries <= T.CHAIN_REROLL; tries++) {
        p = L.nextChain(st, { from: from, tier: tier, maxKeys: keys.chain, now: clock(), rng: rng, avoid: avoid });
        if (!p) return null;
        par = L.par(st, p);
        light = !!(p.chain.bridge || p.chain.light);
        val = p.answer.text;
        var bad = par.T > (g.kind === 'over' ? T.OVER_T_MAX_MS : T.CHAIN_T_MAX_MS) ||   // テンポが止まる重い手
          (g.kind === 'chain' && light && g.lightRun >= T.CHAIN_LIGHT_RUN) ||    // 息つぎ・つなぎばかり（本編の連鎖だけ見る）
          g.seen[val] ||                                                // この連鎖で通った数にもどる
          p.answer.type === 'rem' || p.answer.type === 'frac';          // 次の手の先頭にできない答え
        if (!bad) return p;
        counts.reroll++;
        avoid.push(p.key);
      }
      return null;
    }

    // 連鎖は始めるときに最後まで作る（予告を出すため。行き止まりの出だしを引いたら選び直すため）
    function build(kind, len) {
      var g = { kind: kind, queue: [], seen: {}, lightRun: 0, n: 0, shown: 0, cut: false };
      var from = null, flip = false;
      while (g.queue.length < len) {
        var tier = kind === 'launch' || kind === 'over' ? 'sure' : (flip = !flip) ? 'sure' : 'easy';
        var p = chainStep(g, from, tier);
        if (!p) { g.cut = true; break; }
        var it = wrap(p, kind);
        it.first = g.n === 0;
        it.pos = g.n++;
        if (it.first && p.chain) g.seen[p.chain.from] = 1;
        g.seen[p.answer.text] = 1;
        g.lightRun = it.light ? g.lightRun + 1 : 0;
        g.queue.push(it);
        from = p.answer.text;
      }
      g.len = g.queue.length;
      return g;
    }

    // 行き止まりの出だし（まっさらな小2の「2×2=4 → 続かない」など）は、選び直す。いちばん長く続いたものを使う
    function startChain(kind, len) {
      var best = null, i, g;
      for (i = 0; i < T.CHAIN_STARTS; i++) {
        g = build(kind, len);
        if (!best || g.len > best.len) best = g;
        if (best.len >= len) break;
        counts.cut++;
      }
      return best && best.len ? best : null;
    }

    function popChain(g) {
      var it = g.queue.shift();
      g.shown++;
      // 短すぎる連鎖は、ばね雲なし
      it.last = !g.queue.length && g.kind !== 'over' && g.len >= T.CHAIN_MIN;
      it.preview = g.queue.slice(0, 2);
      it.len = g.len;
      return it;
    }

    // 単発の問題。選び直しはしない（出したことになった問題を捨てると、エンジンの「のびる問題が足りているか」の見張りがくるう）。
    // 重い問題が返ってきたら、演出のほうを合わせる（timed でなければ、ただよって待つ）
    function single(kind, tier, maxKeys) {
      var now = clock(), p;
      if (kind === 'step') {
        p = L.next(st, { tier: 'review', now: now, rng: rng }) ||
            L.next(st, { tier: rng() < T.HARD_STEP_RATE && !placing() ? 'hard' : 'core', now: now, rng: rng });
      } else {
        p = L.next(st, { tier: tier, maxKeys: maxKeys, now: now, rng: rng });
      }
      var it = wrap(p, kind);
      it.first = true;
      return it;
    }

    function placing() { return !!L.summary(st, clock()).placing; }

    // ---- 次の組を決める
    function pickGroup(phase) {
      var pl = placing(), due = L.peekDue(st, clock());
      var short = pl || due >= T.DUE_MANY;
      var kind;
      var c2 = lastKinds.slice(-2);
      if (c2.length === 2 && c2[0] === c2[1]) kind = c2[0] === 'chain' ? 'dash' : 'chain';   // 同じ組を3回続けない
      else kind = rng() < (pl ? T.CHAIN_RATE_PLACING : T.CHAIN_RATE) ? 'chain' : 'dash';
      lastKinds.push(kind);
      if (lastKinds.length > 4) lastKinds.shift();
      var g = null;
      if (kind === 'chain') {
        g = startChain('chain', short ? T.CHAIN_LEN_SHORT : ri(T.CHAIN_LEN[0], T.CHAIN_LEN[1]));
        if (g) counts.chain++;
      }
      if (!g) {
        g = { kind: 'dash', left: short ? T.DASH_LEN_SHORT : ri(T.DASH_LEN[0], T.DASH_LEN[1]), queue: [], n: 0 };
        counts.dash++;
      }
      // この組のあとに出すふみきり星の数（腕だめし中は 3 手に 1 回、ふだんは 6 手に 1 回以上）
      g.stepsAfter = phase === 'main' ? (pl ? (g.kind === 'chain' ? 2 : 1) : due >= T.DUE_MANY ? 2 : rng() < 0.35 ? 2 : 1) : 0;
      return g;
    }

    function fromGroup(g) {
      if (g.kind === 'dash') {
        g.left--;
        var it = single('dash', 'easy', keys.dash);
        it.pos = g.n++;
        return it;
      }
      return popChain(g);
    }

    function groupDone(g) { return !g || (g.kind === 'dash' ? g.left <= 0 : !g.queue.length); }

    return {
      counts: counts,

      begin: function () {
        lastKinds = [];
        sinceStep = 0;
        stepsOwed = 0;
        overCount = 0;
        group = startChain('launch', T.LAUNCH_LEN);
        counts.launch++;
        if (group) group.stepsAfter = 1;
        if (!group) {            // 連鎖が作れない（ふつう起きない）：確実に解ける単発で始める
          return single('launch', 'sure', keys.dash);
        }
        return popChain(group);
      },

      // info = { phase, misses, revealed, noStep }：直前の問題の結果。noStep = もう ふみきり星を出さない
      next: function (info) {
        info = info || {};
        var phase = info.phase || 'main';
        // 2回ミス・答えを見た直後は連鎖を切る（次はエンジンの「ひと息」が出る）
        // （ランチ連鎖は切らない。確実に解ける手だけなので、最初の加速を最後まで体験させる）
        if (group && group.kind === 'chain' && group.queue.length && (info.revealed || info.misses >= 2)) { group.queue.length = 0; group.cut = true; counts.broke++; }

        if (phase === 'over') {
          // 延長フライト：確実に解ける連鎖でつなぐ（途中だった連鎖は、そのまま走り切らせる）
          overCount++;
          counts.over++;
          if (!group || group.kind === 'dash' || !group.queue.length) group = startChain('over', Math.min(6, T.OVER_MAX));
          if (group) {
            var c = popChain(group);
            c.last = false;
            c.kind = 'over';
            return c;
          }
          return single('over', 'sure', keys.over);
        }

        if (groupDone(group)) {
          if (info.noStep) stepsOwed = 0;          // 時計を止めすぎた回は、もう ふみきり星を出さない
          else if (group && group.stepsAfter && phase === 'main') { stepsOwed = group.stepsAfter; group.stepsAfter = 0; }
          if (stepsOwed > 0 && phase === 'main') {
            stepsOwed--;
            sinceStep = 0;
            counts.step++;
            group = null;
            return single('step');
          }
          group = pickGroup(phase);
        }
        sinceStep++;
        return fromGroup(group);
      },

      // 目安の時間は解くたびに変わるので、出す直前に計算し直す
      refresh: function (it) { it.par = L.par(st, it.p); it.timed = timedOf(it.p, it.par); return it; },
      // いまの連鎖をここで終わらせる（ゲーム側の都合で切るとき）
      cut: function () { if (group && group.kind !== 'dash') { group.queue.length = 0; group.cut = true; } },
      overCount: function () { return overCount; },
      timedOf: timedOf,
    };
  }

  NB.Flow = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Flow;
})();
