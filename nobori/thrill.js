/*
 * ほしのぼり — はらはら（docs/spec-final.md 8.3・spec-final2.md 4.2〜4.3）の決まり。DOM に依存しない（絵は render.js・音は sfx.js）。
 * どれも「責めない・大きく失わない・考えているだけの子は 1段も落ちない」。
 *
 *   ズルッ    まちがえると足場が1段くずれて ずり落ち、ふわっと受けとめられる。高さは 2%（2〜12m）。自分で直せば ぜんぶ もどって、少し進む（game.js の correct）。
 *             一度入った空より下へは落ちない（空の絵の境目が 床）。打ち上げの3問・延長・さいごの1問・じっくり と とっくんでは、絵だけ（高さは減らない）
 *   よける    急かしてよい問題（flow.js の hurry）のとき、横から何か来る（道ごとにちがう）。来るまでの時間は par.fair（その子の実力が物差し）。
 *             来る前に答えると「よけた！」＋少し高く。間に合わなくても、しゃがんで やりすごすだけ（落ちない・減らない）。
 *             まちがえた・助けが出た：来ていたものは そのまま横へ ぬけていく（calm）。直前の問題を まちがえた つぎの1問には出さない
 *   追いぬく  むかしの自分が、いつも近くを飛んでいる（はなれすぎても画面の中。near で画面の高さに直す）
 *
 *   NB.Thrill.slip(misses) / onProblem(item) / solved(own) → よけたか / calm() / update(ms) / near(m) → −1〜1
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var I, S, T, Sfx, UI, lastHz = -1e9, hzN = 0, runOf = null;

  // 1段ずり落ちる（星に乗っているときは、星がかたむくだけ）
  function drop() {
    var c = S.ch;
    S.slip.gt = S.gt;
    S.pxK = T.CAM_K_SLIP; S.camMode = 'ease'; S.camV = 0;
    if (c.onStar || S.step < 1) return;
    S.step--;
    S.slip.k++;
    S.lastK = S.step;
    c.x0 = c.x; c.xT = I.dxOf(S.step);
    S.plats.push({ k: S.step, type: '', dip: 0.6, pop: 0 });
    if (S.plats.length > 4) S.plats.shift();
    S.sink = 0;
  }
  // 一度入った空の床（m）。空の絵は時間でも進む（frame.js の skyFlow）ので、絵の番号ではなく 自分の高さで決める
  function floor() { var z = S.zones && S.zones.sky; return z ? z[NB.Meta.zoneOf(z, S.alt)].from : 0; }

  var Thrill = {
    init: function (o) { I = NB.Game._; S = I.S; T = o.T; Sfx = o.Sfx; UI = o.UI; },

    slip: function (misses) {
      var m = 0;
      if (S.final) return;
      S.stats.slips++;
      S.slip.n++;
      if (misses <= 2) {
        drop();
        if (S.mode === 'fly' && S.lifts >= T.LIFT.length) {
          if (S.trait.noslip && S.traitN < 1) { S.traitN++; I.ev('trait', { id: 'noslip' }); }      // ねこ：1回だけ おちない
          else m = Math.max(0, Math.min(I.clamp(S.alt * T.SLIP_K, T.SLIP_MIN, T.SLIP_MAX), S.alt - floor()));
          if (S.skyAlt <= S.alt + 0.01) S.skyAlt = S.alt - m;      // 空が先に進んでいるときは、空は もどさない
          S.alt -= m; S.slip.m += m;
        }
      } else S.slip.gt = S.gt;
      Sfx.slip(S.slip.n);
      UI.slip(m, S.slip.n);
      I.ev('slip', { m: Math.round(m), n: S.slip.n, floor: Math.round(floor()) });
    },

    onProblem: function (it) {
      if (runOf !== S.stats) { runOf = S.stats; lastHz = -1e9; hzN = 0; }
      if (S.hz || S.mode !== 'fly' || S.run < T.DODGE_FROM || S.phase !== 'main' || !it.hurry || S.prevMiss || S.stats.n < T.DODGE_FROM_N || hzN >= T.DODGE_MAX || S.clockMs - lastHz < T.DODGE_GAP_MS || !(it.par.fair <= T.DODGE_MAX_MS)) return;
      if ((S.rng || Math.random)() >= T.DODGE_RATE) return;
      hzN++;
      lastHz = S.clockMs;
      S.hz = { type: S.way ? S.way.hazard : 'thunder', t: 0, dur: it.par.fair, state: 'come', out: 0, y: 0, seed: S.gt % 7 };
      Sfx.hazard();
      I.ev('hazard', { kind: S.hz.type, ms: Math.round(S.hz.dur) });
    },

    // 正解した：来ていたものを よけたか
    solved: function (own) {
      var h = S.hz;
      if (!h || h.state !== 'come') return false;
      h.out = 0;
      if (!own || h.t < 300) { h.state = 'pass'; return false; }
      h.state = 'dodged';
      S.stats.dodges++;
      I.ev('dodge', { kind: h.type });
      return true;
    },

    // もう急かさない：来ていたものは、遠くの空を そのまま横へ
    calm: function () {
      var h = S.hz;
      if (!h || h.state !== 'come') return;
      h.state = 'away'; h.out = 0;
      I.ev('hazardcalm', {});
    },

    update: function (ms) {
      var h = S.hz;
      if (!h) return;
      if (h.state === 'come') {
        h.t += ms;
        if (h.t >= h.dur) {
          h.state = 'pass'; h.out = 0; S.ch.sv -= 7;       // しゃがんで やりすごす（頭の上を通りすぎる）
          Sfx.whoosh();
          UI.hazardPass();
          I.ev('hazardpass', {});
        }
      } else {
        h.out += ms;
        h.y += S.scrollPx;                                 // 世界といっしょに下へ流れる
        if (h.out > 1100) S.hz = null;
      }
    },

    // 高さの差（m）→ 画面の上の位置（−1＝ずっと下 〜 1＝ずっと上）。近いほど細かく動く
    near: function (m, ref) { return Math.tanh ? Math.tanh(m / Math.max(12, ref * T.RIVAL_NEAR)) : m > 0 ? 1 : -1; },
  };

  NB.Thrill = Thrill;
  if (typeof module !== 'undefined' && module.exports) module.exports = Thrill;
})();
