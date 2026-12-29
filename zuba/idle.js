/*
 * ズバッと！ほしがえし — 考えている間の「ため」（戦場が止まって見えないための、小さな動きと音。長く考えるほど、つぎの一撃が派手になる）
 * 時間の圧をかけない問題（重い問題・一騎打ち・総大将・にげ武将）は、群れが迫ってこない。
 * そのままだと、子どもが考えている数秒〜十数秒、絵も音も止まる。そこで 2〜3 秒ごとに「ため」を1つ入れる：
 *   （つばぜり合い ＝ 武器をぶつけた押し合いは war.js と field.js。ここの「ため」は その上に重なる）
 *   武将がいる  ：武将が力をためる（体がふくらみ、光の輪）／気絶中は鼻ちょうちん ⇄ 主人公の大筆に光がたまる
 *   武将がいない：大筆に光がたまる → 群れが ざわざわ（波のように はねる）→ 旗が はためく
 *   どちらも 3〜4回に1回は 小さな出来事：いちばん前の1匹が ころぶ（trip）・なかまか相棒が走ってきて えいっと押す（cheer。1問に1回）
 * 3回目（約7秒）からは、主人公の頭の上に「星の玉」がたまっていく（段 1〜4。tune の powerAt）：玉は消えずに大きくなり、武将は あとずさりし、
 *   群れがざわつき、空に流れ星が走る。5秒おきに見ても、必ず ちがう絵になっている。答えたとき、玉が飛んで一撃が派手になる（strike.js の unleash）。
 *   かえす星の数は変えない（わざと待っても得はない。考えた時間が むだに見えないだけ）。
 * どれも「たまっていく絵」で、残り時間ではない（カウントダウンに見せない・急かさない）。得点にも前線にも関係しない。
 * 群れが迫っている間・「来るぞ」の間（c.pressed・c.timed）は入れない：絵はもう動いている。
 * acts.js の tick から毎フレーム呼ばれる。入れるたびに G.log('idle', …) を残す（「5秒以上なにも起きない所が無い」を測れるように）。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Tune = ZB.Tune, F = ZB.Field, Sfx = ZB.Sfx, G = ZB.Game;
  var I = (ZB.Idle = {});
  var NO_BOSS = ['hero', 'trip', 'crowd', 'cheer', 'flag', 'trip'], BOSS = ['boss', 'hero', 'trip', 'boss', 'cheer', 'hero'];

  // 加勢に来る子：なかま（じゅんばん）。まだ いなければ だれも来ない
  function friend() { var a = ZB.Meta.friends(G.X.save); return a.length ? a[Math.floor(Math.random() * a.length)] : ''; }
  I.tick = function (now, c, B) {
    if (!c || c.done || B.phase === 'fin') return;
    if (c.timed || c.pressed) { c.beatAt = Math.max(c.beatAt, now + 900); return; }       // 迫っている間は入れない（圧が切れたら、少し待ってから）
    if (now < c.beatAt) return;
    var b = F.boss, withBoss = !!b && b.dying < 0 && b.flee < 0 && b.x >= b.tx - 0.01, n = c.beatN++, kind, up = 0;
    if (G.X.help.level < 3) { while (up < Tune.powerAt.length && n + 1 >= Tune.powerAt[up]) up++; }
    if (withBoss) { kind = b.stun ? (n % 2 ? 'hero' : 'sleep') : BOSS[n % BOSS.length]; }
    else kind = NO_BOSS[n % NO_BOSS.length];
    switch (kind) {
      case 'boss': case 'sleep': F.bossCharge(0.34); break;
      case 'hero': F.heroFocus(0.34); break;
      case 'crowd': F.crowdWave(); break;
      case 'flag': F.gust = 1; break;
      case 'trip': if (!F.trip()) F.heroFocus(0.2); break;
      case 'cheer': if (c.cheered || !F.cheer(friend())) F.heroFocus(0.34); else c.cheered = true; break;
    }
    if (F.clashOn && F.clashSplit(Tune.clashGap)) Sfx.chip(2 + (n & 1), true);      // つばぜり合い：はじき合って、また ぶつかる
    if (up > c.power) {                            // 星の玉が1段大きくなる
      c.power = up;
      F.heroPower(up);
      F.heroFocus(0.2);
      if (up >= 2) { F.crowdWave(); ZB.Strike.shoot(up - 1); }
      Sfx.tame('power', up);
    } else {
      if (up) { F.gust = Math.max(F.gust, 0.7); ZB.Strike.shoot(1); }        // いちばん大きくなったあとも、流れ星は続く
      Sfx.tame(kind, n >> 1);
    }
    c.beatAt = now + Tune.idleEvery[0] + Math.random() * (Tune.idleEvery[1] - Tune.idleEvery[0]);
    G.log('idle', { kind: kind, n: n, power: c.power, phase: B.phase });
  };
})();
