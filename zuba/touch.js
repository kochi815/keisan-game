/*
 * ズバッと！ほしがえし — つつくと反応する（主人公・相棒・敵・武将・なかま）。計算は止めない：判定・時計・いきおい・星・学習の記録には何も入らない。
 * 戦場の Canvas に指がふれたら、いちばん近い相手が はねて、ふきだしを出す（3通り）。式のパネルとテンキーには何も重ねない。
 *   T.hit(x, y) … 戦場の px（左右反転を直した あとの位置）→ だれに当たったか
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG, F = ZB.Field, Fx = ZB.Fx, Art = ZB.Art, Tune = ZB.Tune, R = ZB.Render;
  var T = (ZB.Touch = {}), n = {}, last = -1e9;
  function say(kind) { var a = ZB.T('poke')[kind] || [], i = (n[kind] = (n[kind] == null ? Math.floor(Math.random() * a.length) : n[kind] + 1)); return a[i % a.length]; }
  function bubble(text, x, y) { Fx.slash({ k: 'bubble', d: 1.05, x: x, y: y, spr: Art.label(text, 'sign') }); }
  function near(x, y, cx, cy, rx, ry) { var a = (x - cx) / rx, b = (y - cy) / ry; return a * a + b * b < 1; }

  T.hit = function (x, y) {
    var u = F.u, h = F.hero, k = ZB.Game.scene === 'title' ? Tune.titleHero || 1.5 : 1, hy = F.gy(h.z), b = F.boss, i, j, m, d, best = null, bd = 1e9, q;
    if (Art.wear.p && Art.wear.p !== 'none' && near(x, y, F.pet.x, F.pet.y - F.pet.hop - 28 * u, 46 * u, 48 * u) && k === 1) return { kind: 'pet', x: F.pet.x, y: F.pet.y - F.pet.hop - 78 * u };
    if (near(x, y, h.x * F.W, hy - 74 * u * k, 74 * u * k, 104 * u * k)) return { kind: 'hero', x: h.x * F.W - 20 * u, y: hy - 176 * u * k };
    if (F.help && near(x, y, F.help.x * F.W, F.gy(F.help.z) - 60 * u, 64 * u, 74 * u)) return { kind: 'friend', x: F.help.x * F.W, y: F.gy(F.help.z) - 146 * u };
    for (i = 0; i < F.runners.length; i++) { q = F.runners[i]; if (q.t > 0 && near(x, y, q.x * F.W, F.gy(q.z) - 50 * u, 80 * u, 92 * u)) return { kind: q.kind === 'nige' ? 'foe' : 'friend', x: q.x * F.W, y: F.gy(q.z) - (q.kind === 'stand' ? 200 : 128) * u, r: q }; }
    if (b && b.dying < 0 && b.flee < 0 && near(x, y, b.x * F.W, F.gy(b.z) - b.size * u * 0.5, b.size * u * 0.56, b.size * u * 0.62)) return { kind: b.kind === 'nige' ? 'foe' : 'boss', x: b.x * F.W, y: F.gy(b.z) - b.size * u * 1.12 };
    if (F.guard && F.guard.out < 0 && near(x, y, F.guard.x * F.W, F.gy(F.guard.z) - 80 * u, 86 * u, 96 * u)) return { kind: 'mob', x: F.guard.x * F.W, y: F.gy(F.guard.z) - 196 * u };
    for (i = 0; i < F.lanes.length; i++) for (j = 0; j < F.lanes[i].length; j++) { m = F.lanes[i][j]; d = Math.pow(m.x * F.W - x, 2) + Math.pow(F.gy(m.z) - 22 * u - y, 2); if (d < bd) { bd = d; best = m; } }
    if (best && bd < 3600 * u * u) return { kind: 'mob', x: best.x * F.W, y: F.gy(best.z) - 74 * u, m: best };
    return null;
  };
  T.poke = function (x, y) {
    var h = T.hit(x, y), u = F.u, i, j, m, d, hero = F.hero, b = F.boss;
    if (!h) return null;
    if (h.kind === 'hero') { hero.poke = 0.55; hero.pokeAs = 'joy'; }
    else if (h.kind === 'pet') { F.pet.joy = 0.9; Fx.sparks(F.pet.x, F.pet.y - 40 * u, u, 6, 0.6, Art.star); }
    else if (h.kind === 'boss' || h.kind === 'foe') { if (h.r) h.r.ph += 1.2; else if (b) { b.flinch = Math.max(b.flinch, 0.34); b.pulse = 0.6; } }
    else if (h.kind === 'mob' && h.m) for (i = 0; i < F.lanes.length; i++) for (j = 0; j < F.lanes[i].length; j++) { m = F.lanes[i][j]; d = Math.abs(m.x * F.W - x) + Math.abs(F.gy(m.z) - y); if (d < 120 * u && !m.sleep) m.wave = 0.01 + d / (900 * u); }      // まわりの敵も つられて はねる
    bubble(say(h.kind), h.x, h.y);
    ZB.Sfx.poke(h.kind);
    ZB.Game.log('poke', { kind: h.kind });
    return h.kind;
  };
  T.init = function (canvas) {
    canvas.addEventListener('pointerdown', function (e) {
      var now = performance.now(), sc = ZB.Game.scene, r, x, y;
      if ((sc !== 'play' && sc !== 'result') || KG.Platform.paused || now - last < 120) return;
      last = now;
      r = canvas.getBoundingClientRect(); x = (e.clientX - r.left) * F.W / Math.max(1, r.width); y = (e.clientY - r.top) * F.H / Math.max(1, r.height);
      // 右上の「勢い」の炎を おした：満タンなら 必殺技。まだなら「正解でたまるよ」と短く
      if (sc === 'play' && y < 62 * F.u && (R.mirror ? x > F.W - 74 * F.u - 208 * F.u && x < F.W - 66 * F.u : x > F.W - 218 * F.u)) {
        if (ZB.Game.X.B && ZB.Game.X.B.waza.ready) ZB.Game.waza(); else { Fx.text('num', Art.label(ZB.T('wazaNot'), 'note'), F.W - (R.mirror ? 178 : 112) * F.u, 92 * F.u, { k: 1.1, d: 1.3 }); ZB.Sfx.keyOff(); }
        return;
      }
      T.poke(R.mirror ? F.W - x : x, y);
    });
  };
})();
