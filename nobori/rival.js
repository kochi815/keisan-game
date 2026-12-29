/*
 * ほしのぼり — 記録と、いっしょに とぶ相手（docs/spec-final3.md 4.3 の3つめ）。DOM に依存しない（絵は render.js・hud.js、音は sfx.js）。高さの数字は変えない。
 *
 *   記録 S.rec ＝ { base（こえる高さ m）, over（こえた）, gt（こえた時刻） }：時計あり ＝ 自己ベスト、じっくり ＝ じっくりの さいこう。とっくんと、はじめての回には無い。
 *     こえた瞬間に UI.record（画面ぜんたいで1秒。式は出したまま）。そのあとは、高さの数字が金色になり「きろく +120m」が のびつづける（hud.js）
 *   相手 S.rv ＝ { kind, alt, name, t（出てからの ms）, seen }：1人ずつ。ぬいて はなすと 落ちて消え（S.rvFall）、つぎの相手が上に出る
 *     'ghost' むかしの自分（meta.js の opponent。時計といっしょに登る）→ 'best' 自己ベストの自分（その高さで待っている）→ 'future' みらいの自分（あと3〜5問ぶん上の、きりのいい高さ。金色。こえるたびに つぎが出る）
 *     ■ 前は、2,600m はなしても 同じ下の場所に はりついたままで、勝った感じが無かった
 *   NB.Rival.arm()（回のはじめ）/ update(ms)（毎フレーム。frame.js）/ goal(alt, gain) → きりのいい つぎの高さ
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var S, T, I, away = 0, wait = 0, gone = false;

  function arm() {
    I = NB.Game._; S = NB.Game.S; T = NB.Tune;
    var g = S.save, base = S.mode === 'fly' ? g.best || 0 : S.mode === 'jiku' ? g.jikuBest || 0 : 0;
    S.rec = S.run >= 2 && base > T.CLOUD_AT ? { base: base, over: false, gt: 0 } : null;
    S.rv = S.ghost ? { kind: 'ghost', alt: 0, t: 0 } : null;
    S.rvFall = null;
    away = 0; wait = 0; gone = false;
  }

  // きりのいい つぎの高さ：いまの1歩（gain m）の 4つ分くらい上
  function goal(alt, gain) {
    var d = Math.max(30, gain * 4), st = d < 60 ? 50 : d < 160 ? 100 : d < 330 ? 200 : 500;
    return Math.ceil((alt + d * 0.6) / st) * st;
  }
  function step() { var a = S.stats.gains.slice(-4), n = 0; a.forEach(function (x) { n += x; }); return a.length ? n / a.length : 20; }

  // いまの相手が落ちる → すこし おいて、つぎの相手
  function fall() {
    if (!S.rv) return;
    S.rvFall = { kind: S.rv.kind, t: 0 };
    I.ev('rivalfall', { kind: S.rv.kind });
    S.rv = null;
    wait = T.RV_WAIT_MS;
  }
  function call(kind, alt) { S.rv = { kind: kind, alt: alt, t: 0 }; I.ev('rival', { kind: kind, alt: Math.round(alt) }); }

  function update(ms) {
    var r = S.rec, v = S.rv, d, far;
    if (S.rvFall && (S.rvFall.t += ms) > 1000) S.rvFall = null;
    if (S.scene !== 'play' || S.ending > 0) return;
    if (r && !r.over && S.camAlt >= r.base) {
      r.over = true; r.gt = S.gt;
      NB.UI.record(r.base);
      NB.Sfx.record();
      I.ev('ropepass', {}); I.ev('record', { base: r.base, alt: Math.round(S.alt) });
    }
    if (v) {
      v.t += ms;
      if (v.kind === 'ghost') {
        v.alt = S.ghostAlt;
        // はっきり はなした（1.2 秒つづいた）：落ちて消える
        far = S.alt - S.ghostAlt > Math.max(T.RV_DROP_M, S.zones.ref * T.RV_DROP);
        away = far && S.clockMs > T.RV_FROM_MS ? away + ms : 0;
        if (away > T.RV_DROP_MS) { gone = true; fall(); }
      } else if (S.camAlt >= v.alt) {
        if (v.kind === 'future') { NB.UI.passAgain(); NB.Sfx.passed(); I.ev('future', { alt: v.alt }); }
        fall();
      }
      return;
    }
    if (!S.ghost && !r) return;                            // はじめての回・とっくん：だれも出さない
    if (gone && S.ghostAlt > S.alt) { gone = false; away = 0; call('ghost', S.ghostAlt); return; }      // 落ちた相手に また ぬかれた：下から もどってくる
    if ((wait -= ms) > 0) return;
    if (S.ghost && !gone) { call('ghost', S.ghostAlt); return; }
    if (r && !r.over) { d = r.base - S.camAlt; if (d > 0 && d < S.zones.ref * T.RV_SEE) call('best', r.base); return; }
    if (!S.final) call('future', goal(S.alt, step()));
  }

  NB.Rival = { arm: arm, update: update, goal: goal };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Rival;
})();
