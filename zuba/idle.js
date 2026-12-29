/*
 * ズバッと！ほしがえし — 考えている間の「ため」（戦場が止まって見えないための、小さな動きと音。長く考えるほど、つぎの一撃が派手になる）
 * 時間の圧をかけない問題（重い問題・一騎打ち・総大将・にげ武将）は、群れが迫ってこない。
 * そのままだと、子どもが考えている数秒〜十数秒、絵も音も止まる。そこで 2〜3 秒ごとに「ため」を1つ入れる：
 *   （つばぜり合い ＝ 武器をぶつけた押し合いは war.js と field.js。ここの「ため」は その上に重なる）
 *   武将がいる  ：武将が力をためる（体がふくらみ、光の輪）／気絶中は鼻ちょうちん ⇄ 主人公の大筆に光がたまる
 *   武将がいない：大筆に光がたまる → 群れが ざわざわ（波のように はねる）→ 旗が はためく
 *   どちらも 3〜4回に1回は 小さな出来事：いちばん前の1匹が ころぶ（trip）
 * 6 秒をこえて考えているときは、その上に「場面」が 5 秒ごとに変わる（tune.scene。docs/spec-final3.md 3.3：同じ絵が 10 秒続かない）：
 *   attack 敵が とびかかってくる → 主人公が ひらりと とびこえて 突き返す ／ cheer なかま（まだ いなければ ほかの主人公）が 走ってきて いっしょに押し、「ゆっくりで いいよ」
 *   surge ぐいっと 押しこむ・押しもどされる（2人の場所が動く）。群れだけの幕では、まず がんこものが とび出してくる。
 *   どれも はた・いきおい・星・時計には関係しない（急がせない・おどかさない）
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
  var NO_BOSS = ['hero', 'trip', 'crowd', 'flag', 'trip'], BOSS = ['boss', 'hero', 'trip', 'boss', 'hero'];
  var SCENES = ['attack', 'cheer', 'surge', 'attack', 'surge2'], STUN = ['cheer', 'shine'], turn = 0;

  // 応援に来る子：なかま（じゅんばん）。まだ いなければ、ほかの主人公
  function friend() {
    var a = ZB.Meta.friends(G.X.save), h;
    if (a.length) return { id: a[turn++ % a.length] };
    h = ZB.Art.HEROES.filter(function (x) { return x !== ZB.Art.heroId; });
    return { hero: h[turn++ % h.length] };
  }
  // 場面を1つ。戻り値 '' ＝ いまは できない
  function scene(c, B) {
    var b = F.boss, stun = !!b && b.stun && b.dying < 0, list = stun ? STUN : SCENES, k = list[c.sceneN++ % list.length];
    if (!stun && !F.clashOn && ZB.War.horde(B.phase) && !c.nige && !c.mid) { c.clash = true; c.sceneN--; F.clash('guard'); return 'guard'; }
    if (k === 'attack' && !F.attack()) k = 'cheer';
    if (k === 'cheer' && !F.cheer(friend(), ZB.Art.label(ZB.Ti('cheerSay', Math.floor(Math.random() * 3)), 'sign'), 4.4)) k = 'surge';
    if (k === 'surge' && !F.surge(-1)) k = 'shine';
    if (k === 'surge2' && !F.surge(1)) k = 'shine';
    if (k === 'shine') { F.heroFocus(0.5); ZB.Strike.shoot(3); F.crowdWave(); }
    if (k === 'cheer') Sfx.friend(false); else if (k === 'attack') Sfx.dodge(); else Sfx.chip(3, true);
    return k;
  }
  I.tick = function (now, c, B) {
    var idle, s;
    if (!c || c.done || c.pick || B.phase === 'fin') return;
    idle = now - c.idleFrom;
    if (c.pressed && !B.threat && idle > Tune.scene.from) c.pressed = false;      // 足ぶみだけの軽い問題でも、長く考えていたら 場面を動かす
    if (!c.timed && !c.lured && B.phase !== 'rush' && idle >= Tune.scene.from + c.sceneAt && !(F.boss && F.boss.t < F.boss.inMs + 0.3)) {
      c.sceneAt += Tune.scene.every; s = scene(c, B); c.beatAt = Math.max(c.beatAt, now + 1900);
      G.log('idle', { kind: 'scene:' + s, n: c.sceneN, phase: B.phase });
      return;
    }
    if (c.timed || c.pressed) { c.beatAt = Math.max(c.beatAt, now + 900); return; }       // 迫っている間は入れない（圧が切れたら、少し待ってから）
    if (now < c.beatAt) return;
    var b = F.boss, withBoss = !!b && b.dying < 0 && b.flee < 0 && b.x >= b.tx - 0.01, n = c.beatN++, kind, up = 0;
    if (G.X.help.level < 3 && !c.lure) { while (up < Tune.powerAt.length && n + 1 >= Tune.powerAt[up]) up++; }
    if (withBoss) { kind = b.stun ? (n % 2 ? 'hero' : 'sleep') : BOSS[n % BOSS.length]; }
    else kind = NO_BOSS[n % NO_BOSS.length];
    switch (kind) {
      case 'boss': case 'sleep': F.bossCharge(0.34); break;
      case 'hero': F.heroFocus(0.34); break;
      case 'crowd': F.crowdWave(); break;
      case 'flag': F.gust = 1; break;
      case 'trip': if (!F.trip()) F.heroFocus(0.2); break;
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
