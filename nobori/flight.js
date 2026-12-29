/*
 * ほしのぼり — 1回のジャンプの「大きさ」（docs/spec-final3.md 4.3）。+m が そのまま、通りすぎる雲の数・画面の流れる速さ・ふみきりの ため・残像・風の線になる。
 * 絵の見せ方だけ：高さ（m）・着地の時刻・入力・次の式には関係しない（ためている間も、次の式は もう出ていて打てる）。DOM に依存しない。
 *
 *   var F = NB.Flight;
 *   F.hop(m, o)        → 足場を何段とぶか。o ＝ { big（大ジャンプ・星のかけら ×3）, lift（はじめの3問）, first（その子の いちばん最初の1ジャンプ） }
 *                        +12m ＝ 2段（雲1つを通りすぎる）、+42m ＝ 5段（4つ）、大ジャンプ ＝ 12段から（画面2つぶん）、+150m ＝ 14段。どこまでも伸びるが、HOP_MAX 段で止める
 *   F.pow(hop)         → 0（いちばん小さい）〜 1（14段）〜 1.5。絵の量は、ぜんぶ これに くらべる
 *   F.tier(hop)        → 0 ぴょん（〜3段）・1 びゅん（4〜5）・2 ずばっ（6〜8）・3 ごおっ（9〜11）・4 どーん（12〜）。段が上がると、絵に新しいものが足される
 *   F.start(o)         とびはじめる（game.js の launch）。o ＝ { hop, big, first, lift, star, end, fork }。S.fl に入れる：
 *                        { hop, pw, tier, t0（gt）, tame（ms。ためる長さ）, wall（つきぬける雲の かべ。はしごの px。無ければ 0）, hit（もう つきぬけた）, first, from }
 *   F.cam(dt, fdt)     カメラ（はしごの px）を進める。ためている間は待ち、そのあと ばね（なめらかに速くなって、なめらかに止まる）で追いつく。
 *                        速く続けて答えると、前の速さのまま つぎへ つながる（止まって見えない・遅れない）
 *   F.air()            → いまの飛び方 { k（0〜1。とび出してからの いきおいの残り）, v（画面の流れる速さ px/秒。1024×768 基準）, tame（ためている度合い 0〜1） }
 *   保存するものは無い
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var S, T, AIR = { k: 0, v: 0, tame: 0 };

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function mix(a, b, k) { return a + (b - a) * clamp(k, 0, 1); }

  function hop(m, o) {
    o = o || {};
    if (o.first) return T.HOP_FIRST;
    var n = Math.round(T.HOP_A * Math.pow(Math.max(0, m), T.HOP_P));
    return Math.round(clamp(Math.max(n, o.big ? T.HOP_BIG : 0, o.lift ? T.HOP_LIFT : 0), 1, T.HOP_MAX));
  }
  function pow(h) { return h <= 2 ? 0 : Math.min(1.5, Math.pow((h - 2) / 12, 0.85)); }
  function tier(h) { return h >= 12 ? 4 : h >= 9 ? 3 : h >= 6 ? 2 : h >= 4 ? 1 : 0; }

  function start(o) {
    var h = o.hop, pw = Math.min(1.5, pow(h) + (o.star ? 0.12 : 0)), tr = tier(h), was = S.fl, v = Math.abs(S.camV || 0), tame;
    // ため：大きいほど長い。まだ速く飛んでいる最中（1秒に1問の子）なら、ほとんど ためずに そのまま つなぐ
    tame = o.end || o.fork ? 0 : mix(0, T.TAME_MS, (h - 4) / 8) * clamp(1 - v / T.TAME_SKIP_V, 0.2, 1);
    S.fl = { hop: h, pw: pw, tier: tr, t0: S.gt, tame: tame, go: false, first: !!o.first, big: !!o.big, from: S.camPx, goal0: was && !was.go ? was.goal0 : S.camGoal == null ? S.camPx : S.camGoal, wall: 0, hit: false, end: !!o.end };
    // つきぬける 雲のかべ：大ジャンプと、いちばん最初の1ジャンプ（とぶ道の まん中より 少し手前）
    if (!o.end && !o.fork && tr >= 4) S.fl.wall = S.camPx + (S.step * T.STEP_PX - S.camPx) * 0.42 + T.WALL_UP;
    S.camW = o.end ? T.CAM_W_END : mix(T.CAM_W[0], T.CAM_W[1], pw);
    S.camMode = 'spring';
    if (S.camV < 0) S.camV = 0;
  }

  // 臨界減衰のばね（行きすぎない。dt が大きくても こわれない式）
  function spring(goal, w, dt) {
    var d = S.camPx - goal, e = Math.exp(-w * dt), q = (S.camV + w * d) * dt;
    S.camPx = goal + (d + q) * e;
    S.camV = (S.camV - w * q) * e;
  }

  function cam(dt, fdt) {
    var px0 = S.camPx, goal = S.step * T.STEP_PX, f = S.fl, t, ex0 = S.scenePx;
    if (S.camMode === 'spring' && !S.diving) {
      t = f ? S.gt - f.t0 : 1e9;
      if (f && !f.go && t >= f.tame) f.go = true;
      S.camGoal = f && !f.go ? f.goal0 : goal;
      if (fdt > 0) spring(S.camGoal, S.camW, fdt);
    } else {
      S.camGoal = goal;
      S.camPx += (goal - S.camPx) * (1 - Math.exp(-fdt * S.pxK));
      S.camV = 0;
    }
    if (Math.abs(S.camGoal - S.camPx) < 0.4 && Math.abs(S.camV) < 8) { S.camPx = S.camGoal; S.camV = 0; }
    // 出発の町・雲の海だけが よけいに進む分（はじめの3問で、かならず 雲の上まで。足場は +m のとおりに進むので、べつに数える）
    if (!f || f.go) S.scenePx += (S.sceneGoal - S.scenePx) * (1 - Math.exp(-fdt * (S.diving ? S.pxK : 4.2)));
    if (Math.abs(S.sceneGoal - S.scenePx) < 0.4) S.scenePx = S.sceneGoal;
    S.sceneV = fdt > 0 ? (S.scenePx - ex0) / fdt : 0;
    S.scrollPx = S.camPx - px0;
    AIR.v = dt > 0 ? S.scrollPx / dt : 0;
    AIR.k = f && f.go ? Math.exp(-(S.gt - f.t0 - f.tame) / (260 + 420 * f.pw)) : 0;
    AIR.tame = f && !f.go && f.tame > 0 ? clamp((S.gt - f.t0) / f.tame, 0, 1) : 0;
  }

  NB.Flight = {
    init: function () { S = NB.Game.S; T = NB.Tune; },
    hop: hop, pow: pow, tier: tier, start: start, cam: cam,
    air: function () { return AIR; },
    // 新しい回・出発の場所へもどる
    reset: function () { S.fl = null; S.camV = 0; S.camW = T.CAM_W[0]; S.camMode = 'ease'; S.camGoal = null; S.scenePx = 0; S.sceneGoal = 0; S.sceneV = 0; AIR.k = AIR.v = AIR.tame = 0; },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Flight;
})();
