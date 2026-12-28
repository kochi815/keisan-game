/*
 * ほしのぼり — はらはら（docs/spec-final.md 8.3）の決まり。DOM に依存しない（絵は render.js・音は sfx.js）。
 * どれも「責めない・大きく失わない」：減った高さは自分で答えれば ぜんぶ もどり、よけられなくても何も減らず、終わりにもならない。
 *
 *   ズルッ    まちがえると足場が1段くずれて ずり落ち、ふわっと受けとめられる。高さは 2%（2〜12m）。自分で直せば もどる（game.js の correct）。
 *             打ち上げの3問と、延長・さいごの1問では、絵だけ（高さは減らない）
 *   くずれる  急いでよい問題で、着地した雲が しずみきると、1段だけ下の雲へ（1問に1回。高さも いきおいも減らない）
 *   ギリギリ  しずみきる前（CLOSE_AT をこえてから）に答えた
 *   よける    急いでよい問題のとき、横から何か来る（道ごとにちがう）。来る前に答えると「よけた！」。間に合わなければ、ぶつかって1段だけ下の足場へ
 *             （くずれるときと同じ。高さも いきおいも減らない。すりぬけるだけだと「来ても なにも起きない」と、すぐ分かってしまう）
 *   追いぬく  むかしの自分が、いつも近くを飛んでいる（はなれすぎても画面の中。near で画面の高さに直す）
 *
 *   NB.Thrill.slip(misses) / onProblem(item) / solved(own) → よけたか / close() → ギリギリだったか / update(ms) / near(m) → −1〜1
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var I, S, T, Sfx, UI, lastHz = -1e9, hzN = 0, runOf = null;

  // 1段ずり落ちる（星に乗っているときは、星がかたむくだけ）
  function drop() {
    var c = S.ch;
    S.slip.gt = S.gt;
    S.pxK = T.CAM_K_SLIP;
    if (c.onStar || S.step < 1) return;
    S.step--;
    S.slip.k++;
    S.lastK = S.step;
    c.x0 = c.x; c.xT = I.dxOf(S.step);
    S.plats.push({ k: S.step, type: '', dip: 0.6, pop: 0 });
    if (S.plats.length > 4) S.plats.shift();
    S.sinkMs = 0; S.sink = 0;
  }

  var Thrill = {
    init: function (o) { I = NB.Game._; S = I.S; T = o.T; Sfx = o.Sfx; UI = o.UI; },

    slip: function (misses) {
      var m = 0;
      if (S.final) return;
      S.stats.slips++;
      S.slip.n++;
      if (misses <= 2) {
        drop();
        if (S.lifts >= 3 && S.mode === 'fly') {
          m = Math.min(I.clamp(S.alt * T.SLIP_K, T.SLIP_MIN, T.SLIP_MAX), S.alt * 0.5);
          S.alt -= m; S.slip.m += m; S.skyAlt = S.alt;
        }
      } else S.slip.gt = S.gt;
      Sfx.slip(S.slip.n);
      UI.slip(m, S.slip.n);
      I.ev('slip', { m: Math.round(m), n: S.slip.n });
    },

    // 着地した雲が しずみきった
    crumble: function () {
      if (S.slip.n > 0 || S.slip.gone) return;
      S.slip.gone = true;
      drop();
      Sfx.slip(0);
      UI.slip(0, 0);
      I.ev('crumble', {});
    },

    close: function () { return !!S.item && S.item.timed && S.ch.mode === 'stand' && S.sink >= T.CLOSE_AT && !S.slip.gone && I.helpLevel() < 2; },

    onProblem: function (it) {
      S.slip.gone = false;
      if (runOf !== S.stats) { runOf = S.stats; lastHz = -1e9; hzN = 0; }
      if (S.hz || S.mode !== 'fly' || S.run < T.DODGE_FROM || S.phase !== 'main' || !it.timed || S.stats.n < T.DODGE_FROM_N || hzN >= T.DODGE_MAX || S.clockMs - lastHz < T.DODGE_GAP_MS) return;
      if ((S.rng || Math.random)() >= T.DODGE_RATE) return;
      hzN++;
      lastHz = S.clockMs;
      S.hz = { type: S.way ? S.way.hazard : 'thunder', t: 0, dur: I.clamp(it.par.usual * T.DODGE_TIME, T.DODGE_LIM[0], T.DODGE_LIM[1]), state: 'come', out: 0, y: 0, seed: S.gt % 7 };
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

    update: function (ms) {
      var h = S.hz;
      if (!h) return;
      if (h.state === 'come') {
        h.t += ms;
        if (h.t >= h.dur) {
          h.state = 'pass'; h.out = 0; S.ch.sv -= 4;
          Sfx.whoosh();
          UI.hazardPass();
          if (!S.slip.gone && !S.slip.n) { S.slip.gone = true; drop(); Sfx.slip(0); UI.slip(0, 0); }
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
