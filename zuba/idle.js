/*
 * ズバッと！ほしがえし — 考えている間の「ため」（戦場が止まって見えないための、小さな動きと音）
 * 時間の圧をかけない問題（一騎打ち・総大将・にげ武将・圧なしの先陣と大乱戦・答えを見せたあと）は、群れが迫ってこない。
 * そのままだと、子どもが考えている数秒〜十数秒、絵も音も止まる。そこで 2〜3 秒ごとに「ため」を1つ入れる：
 *   武将がいる  ：武将が力をためる（体がふくらみ、光の輪）／気絶中は鼻ちょうちん ⇄ 主人公の大筆に光がたまる
 *   武将がいない：大筆に光がたまる → 群れが ざわざわ（波のように はねる）→ 旗が はためく
 * どれも「たまっていく絵」で、残り時間ではない（カウントダウンに見せない・急かさない）。得点にも前線にも関係しない。
 * 群れが迫っている間（c.timed）は入れない：絵はもう動いている。
 * acts.js の tick から毎フレーム呼ばれる。入れるたびに G.log('idle', …) を残す（「5秒以上なにも起きない所が無い」を測れるように）。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Tune = ZB.Tune, F = ZB.Field, Sfx = ZB.Sfx, G = ZB.Game;
  var I = (ZB.Idle = {});
  var NO_BOSS = ['hero', 'crowd', 'flag'];

  I.tick = function (now, c, B) {
    if (!c || c.done || B.phase === 'fin') return;
    if (c.timed) { c.beatAt = Math.max(c.beatAt, now + 900); return; }       // 迫っている間は入れない（圧が切れたら、少し待ってから）
    if (now < c.beatAt) return;
    var b = F.boss, withBoss = !!b && b.dying < 0 && b.flee < 0 && b.x >= b.tx - 0.01, n = c.beatN++, kind;
    if (withBoss) kind = n % 2 === 0 ? (b.stun ? 'sleep' : 'boss') : 'hero';
    else kind = NO_BOSS[n % NO_BOSS.length];
    switch (kind) {
      case 'boss': case 'sleep': F.bossCharge(0.34); break;
      case 'hero': F.heroFocus(0.34); break;
      case 'crowd': F.crowdWave(); break;
      case 'flag': F.gust = 1; break;
    }
    Sfx.tame(kind, n >> 1);
    c.beatAt = now + Tune.idleEvery[0] + Math.random() * (Tune.idleEvery[1] - Tune.idleEvery[0]);
    G.log('idle', { kind: kind, n: n, phase: B.phase });
  };
})();
