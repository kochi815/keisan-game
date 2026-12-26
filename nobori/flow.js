/*
 * ほしのぼり — 出題の組み立て（spec §6）。DOM に依存しない（Node からも require できる）。
 *
 *   var flow = NB.Flow.create({ learn: profile.learn, L: KG.Learn, tune: NB.Tune, rng, now: function () { return Date.now(); } });
 *   var item = flow.begin();                  // 新しい1プレイ。待機・結果の画面に出す1問目（ランチ連鎖の1手目）
 *   item = flow.next({ phase: 'main'|'spurt'|'over', misses: n, revealed: bool, stopLeftMs: ms, stepMs: ms, clockMs: ms });   // 直前の問題の結果を渡して、次の1問
 *   flow.end(shown);                          // その回の終わり・やめるとき。出したが使わなかった問題を取り消す（shown = 出ていて答えなかった1問）
 *   item = { p（problem）, par, kind:'launch'|'chain'|'dash'|'step'|'over', timed, light,
 *            first（連鎖の1手目＝式が全部入れ替わる）, last（連鎖の最後＝決めるとばね雲）, pos, len, preview:[item…]（つぎの予告。最大2） }
 *
 * 連鎖は予告を出すために、始めるときに最後まで作っておく。連鎖の質（通った数にもどらない・つなぎを続けない・重い手やきたない数を
 * 出さない・行き止まりを避ける）は KG.Learn.nextChain が守るので、ここでは選び直さない（ARCHITECTURE 12.4・13.1）。
 * 重さの上限（maxMs。その子の記録で動かない std）だけを場面ごとに渡す。null が返ったら、そこで連鎖を切る。
 * 使わなかった手（2回ミスで切った残り・回の終わりの残り）は、うしろから順に KG.Learn.discard で取り消す。
 * 単発の問題は、流星ダッシュ＝即答型（next の quick:true）、ふみきり星＝復習 → のばしたい問題。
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
    var counts = { chain: 0, dash: 0, step: 0, launch: 0, over: 0, cut: 0, broke: 0, discard: 0, short: 0, probeStep: 0 };

    function ri(a, b) { return a + Math.floor(rng() * (b - a + 1)); }

    // 時間の圧をかけてよい問題（ARCHITECTURE 12.3・13.1）：即答型で、復習でなく、時計が動いている場面のもの
    function timedOf(p, kind) {
      return kind !== 'step' && !!p.quick && !p.review && (p.tier === 'sure' || p.tier === 'easy');
    }

    function wrap(p, kind) {
      var light = !!(p.chain && (p.chain.bridge || p.chain.light));
      return { p: p, par: L.par(st, p), kind: kind, timed: timedOf(p, kind), light: light, first: false, last: false, pos: 0, len: 1, preview: [] };
    }

    function drop(p) { if (L.discard(st, p)) counts.discard++; }

    // ---- 連鎖。始めるときに最後まで作る（予告を出すため）。選び直しはしない
    function build(kind, len, maxMs) {
      var g = { kind: kind, queue: [], n: 0, cut: false };
      var from = null, flip = false;
      while (g.queue.length < len) {
        var tier = kind === 'launch' || kind === 'over' ? 'sure' : (flip = !flip) ? 'sure' : 'easy';
        var p = L.nextChain(st, { from: from, tier: tier, maxKeys: keys.chain, maxMs: maxMs, now: clock(), rng: rng });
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
      if (g.cut) counts.cut++;
      return g.len ? g : null;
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

    // 単発の問題。選び直しはしない。重い問題が返ってきたら、演出のほうを合わせる（timed でなければ、ただよって待つ）
    // room = 時計を止めてよい残り（ふみきり星として出せるか。わからなければ null）
    function single(kind, tier, maxKeys, room) {
      var now = clock(), p;
      if (kind === 'step') {
        p = L.next(st, { tier: 'review', now: now, rng: rng }) ||
            L.next(st, { tier: rng() < T.HARD_STEP_RATE && !placing() ? 'hard' : 'core', now: now, rng: rng });
      } else if (kind === 'dash' && placing()) {
        // 腕だめし中の流星ダッシュ：ふつうの easy でたのむ（即答型の関門が通る。関門が 8 問出ていなければ重い型も 1 問まざる）。
        // quick だけでたのむと、関門はふみきり星でしか進まず、このゲームだけで遊ぶ子の腕だめしが 10 プレイこえても終わらなかった。
        p = L.next(st, { tier: tier, maxKeys: maxKeys, now: now, rng: rng });
        if (!(p.quick && !p.review) && L.par(st, p).std > T.CHAIN_MAX_MS.main) {
          // 重い型（「1/4 + 1/3」など）は流れを止めるので、ダッシュの中には出さない。
          // 時計を止められるなら ふみきり星として出し、止められないなら取り消して即答型にする
          if (room != null && room >= T.STEP_NEED_MS) { kind = 'step'; counts.step++; counts.probeStep++; }
          else { drop(p); p = L.next(st, { tier: tier, quick: true, maxKeys: maxKeys, now: now, rng: rng }); }
        }
      } else {
        // 流星ダッシュ・延長フライト：即答型だけ（null を返さない）
        // quiet：ダッシュでは、期限の来た即答型の復習（1回ミスした式・見守り中の式など）を印なしでまぜてよい
        p = L.next(st, { tier: tier, quick: true, quiet: kind === 'dash', maxKeys: maxKeys, now: now, rng: rng });
      }
      var it = wrap(p, kind);
      it.first = true;
      return it;
    }

    // 腕だめしの途中か。summary() は重い（1回 1ms 前後）ので、組を決めるときにだけ読み直し、組の中では控えを使う
    var placingNow = null;
    function placing(fresh) {
      if (fresh || placingNow == null) placingNow = !!L.summary(st, clock()).placing;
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
      else kind = rng() < (pl ? T.CHAIN_RATE_PLACING : T.CHAIN_RATE) ? 'chain' : 'dash';
      lastKinds.push(kind);
      if (lastKinds.length > 4) lastKinds.shift();
      var g = null;
      if (kind === 'chain') {
        g = build('chain', short ? T.CHAIN_LEN_SHORT : ri(T.CHAIN_LEN[0], T.CHAIN_LEN[1]), phase === 'main' ? T.CHAIN_MAX_MS.main : T.CHAIN_MAX_MS.spurt);
        if (g) { counts.chain++; if (g.len < T.CHAIN_MIN) counts.short++; }
      }
      if (!g) {
        g = { kind: 'dash', left: short ? T.DASH_LEN_SHORT : ri(T.DASH_LEN[0], T.DASH_LEN[1]), queue: null, n: 0 };
        counts.dash++;
      }
      // この組のあとに出すふみきり星の数（腕だめし中は 3 手に 1 回、ふだんは 6 手に 1 回以上）
      g.stepsAfter = phase === 'main' ? (pl ? (g.kind === 'chain' ? 2 : 1) : due >= T.DUE_MANY ? 2 : rng() < T.STEP_TWO_RATE ? 2 : 1) : 0;
      return g;
    }

    function fromGroup(g, info) {
      if (g.kind === 'dash') {
        g.left--;
        var it = single('dash', 'easy', keys.dash, info.phase === 'main' && info.stopLeftMs != null ? info.stopLeftMs : null);
        it.pos = g.n++;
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

    function groupDone(g) { return !g || (g.kind === 'dash' ? g.left <= 0 : !g.queue.length); }

    return {
      counts: counts,

      begin: function () {
        lastKinds = [];
        stepsOwed = 0;
        placingNow = null;
        group = build('launch', T.LAUNCH_LEN, T.CHAIN_MAX_MS.launch);
        counts.launch++;
        if (!group) return single('launch', 'sure', keys.dash);     // 連鎖が作れない（ふつう起きない）：確実に解ける単発で始める
        group.stepsAfter = 1;
        return popChain(group);
      },

      // info = { phase, misses, revealed, stopLeftMs, stepMs, clockMs, lastMs }：直前の問題の結果（lastMs = その問題にかかった時間）。
      //   stopLeftMs = 時計を止めてよい残り（ms）、stepMs = この回のふみきり星1問にかかった時間の平均（まだなら 0）、clockMs = 時計の進み
      next: function (info) {
        info = info || {};
        var phase = info.phase || 'main';
        // 2回ミス・答えを見た直後は連鎖を切る（次はエンジンの「ひと息」が出る）
        // （ランチ連鎖は切らない。確実に解ける手だけなので、最初の加速を最後まで体験させる）
        if (group && group.kind === 'chain' && group.queue.length && (info.revealed || info.misses >= 2)) { dropQueue(); group.cut = true; counts.broke++; }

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
          if (group && group.stepsAfter && phase === 'main') { stepsOwed = stepsFor(info, group.stepsAfter); group.stepsAfter = 0; }
          // 続けて出す 2 問目から：直前の ふみきり星に長くかかったら、もう出さない（重い 2 問で 20 秒より長く止まると流れが切れる）
          else if (stepsOwed > 0 && !group && info.lastMs > T.STEP_LONG_MS) stepsOwed = 0;
          // 時計を止める合計には上限がある（spec §6-3）。残りが「ふみきり星1問ぶん」に足りなければ、もう出さない
          var room = info.stopLeftMs == null ? Infinity : info.stopLeftMs;
          if (phase !== 'main' || room < Math.max(T.STEP_NEED_MS, (info.stepMs || 0) - T.STOP_OVERRUN_MS)) stepsOwed = 0;
          if (stepsOwed > 0) {
            stepsOwed--;
            counts.step++;
            group = null;
            return single('step');
          }
          group = pickGroup(phase);
        }
        return fromGroup(group, info);
      },

      // その回の終わり・やめるとき：出したが使わなかった問題を取り消す（うしろから順に。shown は最後に出ていた1問）
      end: function (shown) {
        dropQueue();
        if (shown && shown.p) drop(shown.p);
        group = null;
        stepsOwed = 0;
      },

      // 目安の時間は解くたびに変わるので、出す直前に計算し直す
      refresh: function (it) { it.par = L.par(st, it.p); return it; },
      timedOf: timedOf,
    };
  }

  NB.Flow = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Flow;
})();
