/*
 * ズバッと！ほしがえし — 一撃の演出（docs/spec-zuba.md §3 の時系列表をここで組む）
 *   0.00s  ヒットストップ・白フラッシュ・ゆれ・太鼓と斬撃の音（式のポップは ui.js）
 *   0.03s  三日月形の斬撃が主人公から左へ
 *   0.05〜 当たったモクモクが手前から順に ぺちゃんこ → 斜め上へ（field.js）、スタンプが叩きつけられる
 *   0.20〜 宙で「ぽんっ」と星になって空へ。着くたびに「キラン」（fx.js → game.js）
 *   0.45〜 穴のあいた所に土けむり。後ろの列が詰めてくる（field.js）
 * どの関数も入力を止めない。戻り値は「返した星の数」。
 * 技の形は演算で変わる：＋ 横なぎ / − つきぬけ / × 三連斬り / ÷ 地面を割る衝撃波。
 * 技の大きさは「倒す数」（重さ×速さ×いきおい）で4段：小・中・大・特大。速さのランクはスタンプと音色に出る。
 * 同じ形が続いても同じ絵にならないよう、横なぎは3つの角度、つきは3つの高さを順に変える。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var Tune = ZB.Tune, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, Sfx = ZB.Sfx;
  var S = (ZB.Strike = {});

  var DUST = [4, 7, 11, 15];
  var SHARDS = [0, 4, 8, 12];
  var LAUNCH = [0.8, 0.98, 1.16, 1.32];      // 段ごとの飛ぶ速さ（高さは2乗で効く：小は地平線の少し上まで、特大は空のてっぺんまで）
  var variant = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // 倒す数 → 段（0 小 / 1 中 / 2 大 / 3 特大）と、なめらかな強さ 0〜1
  S.tierOf = function (n) { var a = Tune.tierAt; return n >= a[2] ? 3 : n >= a[1] ? 2 : n >= a[0] ? 1 : 0; };
  S.powOf = function (n) { return clamp((n - Tune.killMin) / (Tune.powFull - Tune.killMin), 0, 1); };

  // 式の最初の演算で技の形を決める
  S.shapeOf = function (p) {
    var parts = (p && p.parts) || [], i, v;
    for (i = 0; i < parts.length; i++) {
      if (parts[i].t !== 'op') continue;
      v = parts[i].v;
      if (v === '+') return 'sweep';
      if (v === '−' || v === '-') return 'thrust';
      if (v === '×') return 'triple';
      if (v === '÷') return 'quake';
    }
    return 'sweep';
  };

  function origin() {
    var h = F.hero, u = F.u;
    return { x: h.x * F.W - 34 * u, y: F.gy(h.z) - 62 * u, feet: F.gy(h.z) };
  }
  // 少しあとに起こす（実時間）。斬撃の列に「絵のない1件」として積む
  function later(sec, fn) { Fx.slash({ k: 'none', d: 0.01, delay: sec, onStart: fn }); }

  // ランクのスタンプ（「しんそく！ 1.8びょう」）。主人公の頭の上＝目がテンキーと式を往復する通り道のすぐ横
  function stamp(rank, ms, k) {
    if (!rank) return;
    var u = F.u, h = F.hero, big = rank === 'S', spr = Art.label(ZB.T('rank' + rank), 'stamp' + rank);
    var x = h.x * F.W - 64 * u, y = F.gy(h.z) - Tune.heroH * u - 68 * u;
    x = Math.min(x, F.W - (spr.w * 0.5 * (k || 1) + 6) * u);      // 右の列（式のパネル）にはみ出さない
    Fx.text('stamp', spr, x, y, {
      sub: ms != null ? Art.label(ZB.sec(ms), 'time') : null, rot: big ? -0.09 : rank === 'A' ? -0.04 : 0, burst: big, k: k || 1, d: big ? 0.95 : 0.8,
    });
    if (big) Fx.sparks(x, y, u, 10, 0.9);
  }
  // 「+18」。倒した数が多いほど大きい
  function plus(n, x, y) {
    var u = F.u, k = n >= 80 ? 1.7 : n >= 50 ? 1.45 : n >= 30 ? 1.2 : 1;
    var right = F.hero.x * F.W - (250 + 50 * k) * u;             // スタンプ（主人公の頭の上）にかからない所まで
    Fx.text('num', Art.label('+' + n, 'num'), Math.max(52 * u * k, Math.min(right, x)), Math.max(F.hz * 0.55, y), { k: k });
  }

  // 技の形ごとの斬撃の絵。tier 2 から戦場の端まで届き、衝撃波の輪と集中線がつく
  function slashFx(shape, tier, pw, v, res) {
    var u = F.u, o = origin(), size = 170 + 250 * pw, tall = 1.5 - 0.35 * pw, i;
    var x1 = tier >= 2 ? -80 * u : Math.min(o.x - 130 * u, res.far * F.W - 60 * u);
    var mid = F.gy(0.5) - 24 * u;
    if (shape === 'thrust') {
      var ty = o.y + (14 + (v - 1) * 44) * u;
      Fx.slash({ k: 'thrust', d: 0.24, delay: 0.02, x0: o.x + 20 * u, y0: ty, x1: x1 - 40 * u, size: size * 0.32 });
      Fx.slash({ k: 'sweep', d: 0.16, delay: 0.03, x0: o.x, y0: ty, x1: x1, y1: ty, size: size * 0.5, tall: 0.9 });
    } else if (shape === 'triple') {
      var order = v === 1 ? [0.62, -0.62, 0] : v === 2 ? [-0.5, 0, 0.5] : [-0.62, 0.62, 0];
      for (i = 0; i < 3; i++) {
        var dy = order[i] < 0 ? -1 : order[i] > 0 ? 1 : 0;
        Fx.slash({ k: 'sweep', d: 0.17, delay: 0.02 + i * 0.075, x0: o.x, y0: mid - dy * 46 * u, x1: x1, y1: mid + dy * 30 * u,
          size: size * (i === 2 ? 1 : 0.8), tall: i === 2 ? tall : 1.05, rot: order[i] });
      }
    } else if (shape === 'quake') {
      var pts = [], x = o.x, n = 9, y = o.feet + 6 * u;
      for (i = 0; i <= n; i++) pts.push(x + (x1 - x) * i / n, y + (i % 2 ? -1 : 1) * rnd(8, 20) * u * (i && i < n ? 1 : 0));
      Fx.slash({ k: 'crack', ground: true, d: 0.5, delay: 0.02, pts: pts });
      for (i = 0; i < 3; i++) Fx.slash({ k: 'ring', ground: true, d: 0.36, delay: 0.04 + i * 0.07, x: o.x + (x1 - o.x) * (0.25 + i * 0.3), y: y, r0: 20, r1: size * 0.55, flat: 0.32 });
      Fx.dust(o.x - 30 * u, o.feet, u, 6, 1.3);
    } else {
      // 横なぎ：まっすぐ / 下からすくい上げ / 上から切りおろし
      var rot = v === 1 ? 0.36 : v === 2 ? -0.36 : 0, lift = v === 1 ? 1 : v === 2 ? -1 : 0;
      Fx.slash({ k: 'sweep', d: 0.2, delay: 0.03, x0: o.x, y0: mid + lift * 52 * u, x1: x1, y1: mid - lift * 52 * u, size: size, tall: tall, rot: rot });
    }
    if (tier >= 2) {             // 大：衝撃波の輪＋集中線
      Fx.slash({ k: 'ring', ground: true, d: 0.45, delay: 0.05, x: (o.x + Math.max(x1, 0)) / 2, y: res.cy + 46 * u, r0: 50, r1: 300 + 120 * pw, flat: 0.34 });
      Fx.lines(tier >= 3 ? 0.62 : 0.4);
    }
    if (tier >= 3) {             // 特大：二重の輪と、もう1本のかげの斬撃
      Fx.slash({ k: 'ring', ground: true, d: 0.6, delay: 0.14, x: (o.x + Math.max(x1, 0)) / 2, y: res.cy + 46 * u, r0: 80, r1: 520, flat: 0.34, a: 0.7 });
      if (shape === 'sweep' || shape === 'thrust') Fx.slash({ k: 'sweep', d: 0.26, delay: 0.09, x0: o.x, y0: mid, x1: x1, y1: mid, size: size * 1.12, tall: tall, a: 0.5 });
    }
  }

  // ------------------------------------------------------------ ふつうの一撃（先陣など）
  // c = 出題の記録、vr = 見た目のランク（'S'|'A'|'B'|null）、n = 倒す数、ms = かかった時間（スタンプ用。無ければ null）
  S.normal = function (c, vr, n, ms, combo, now) {
    var tier = Math.max(S.tierOf(n), vr === 'S' ? 1 : 0), pw = S.powOf(n), shape = S.shapeOf(c.p), u = F.u, v = variant++ % 3;   // しんそくは最低でも「中」
    F.heroSwing(shape, v);
    var res = F.strike(shape, n, { pw: pw, k: LAUNCH[tier], tilt: v === 1 ? 1 : v === 2 ? -1 : 0 });
    if (res.hit < n) F.extraStars(n - res.hit, 0.3);
    slashFx(shape, tier, pw, v, res);
    Fx.hitstop(Tune.hitstop[tier], now);
    Fx.shake(Tune.shake[tier]);
    Fx.flash(Tune.flash[tier]);
    Fx.dust(res.cx, res.cy + 34 * u, u, DUST[tier], 1 + 0.4 * pw);
    if (SHARDS[tier] || vr === 'A') Fx.shards(res.cx + 30 * u, res.cy, u, SHARDS[tier] || 4);     // たてごと割る（はやい以上）
    // 0.45 秒〜：穴のあいた所に土けむりの輪（そこへ後ろの列が詰めてくる）
    later(0.42, function () { Fx.dust(res.cx - 20 * u, res.cy + 40 * u, u, 4 + tier * 2, 0.8); });
    stamp(vr, ms, 1);
    plus(n, res.cx, res.cy - 40 * u);
    Sfx.strike({ rank: vr || 'B', tier: tier, combo: combo, n: n, shape: shape });
    Sfx.step();
    return n;
  };

  // 答えを見て打ったときの小突き（3体だけ）
  S.small = function (n) {
    var u = F.u, o = origin();
    F.heroSwing('sweep', 0);
    var res = F.strike('sweep', n);
    if (res.hit < n) F.extraStars(n - res.hit, 0.2);
    Fx.slash({ k: 'sweep', d: 0.14, x0: o.x, y0: o.y + 20 * u, x1: res.near * F.W - 20 * u, y1: res.cy, size: 90, tall: 1 });
    Fx.shake(2);
    Sfx.strike({ small: true });
    return n;
  };

  // ------------------------------------------------------------ 武将への一撃（よろい割り。合戦でいちばん重い）
  S.boss = function (c, vr, n, ms, combo, last, now) {
    var shape = S.shapeOf(c.p), u = F.u, o = origin(), bp = F.bossPos(), sp = Tune.special.boss;
    F.heroSwing(shape, 0);
    F.bossHit(n, last);
    Fx.slash({ k: 'sweep', d: 0.18, delay: 0.02, x0: o.x, y0: bp.y, x1: bp.x - 70 * u, y1: bp.y, size: 330, tall: 1.15, rot: shape === 'triple' ? -0.4 : 0 });
    if (shape === 'triple') Fx.slash({ k: 'sweep', d: 0.18, delay: 0.09, x0: o.x, y0: bp.y, x1: bp.x - 70 * u, y1: bp.y, size: 330, tall: 1.15, rot: 0.4 });
    Fx.slash({ k: 'ring', d: 0.4, delay: 0.03, x: bp.x, y: bp.y, r0: 40, r1: 280, flat: 1 });
    Fx.slash({ k: 'ring', ground: true, d: 0.55, delay: 0.08, x: bp.x, y: F.gy(Tune.heroZ), r0: 60, r1: 420, flat: 0.34 });
    Fx.hitstop(sp.hitstop, now);
    Fx.slow(0.4, sp.hitstop + 200, now);
    Fx.shake(sp.shake);
    Fx.flash(sp.flash);
    Fx.lines(0.5);
    Fx.dust(bp.x, F.gy(Tune.heroZ), u, 12, 1.4);
    stamp(vr, ms, 1);
    plus(n, bp.x - 86 * u, bp.y - 96 * u);
    Sfx.strike({ rank: vr || 'B', tier: 3, combo: combo, n: n, shape: shape, heavy: true });
    Sfx.armor();
    return n;
  };

  // 武将をたおした：大きな星になって転がり、後ろの群れをなぎ倒して空へ
  S.bossDown = function () {
    var u = F.u, b = F.boss, bx = b ? b.x * F.W : F.W * 0.5, by = F.gy(Tune.heroZ) - 46 * u;
    F.bossDie();
    F.arena = false;
    var res = F.strike('bowl', Tune.bossBowl, { delay: 0.1, pw: 0.8 });
    Fx.slash({
      k: 'bigstar', d: 0.5, delay: 0.1, x0: bx, y0: by, x1: -70 * u, y1: by, arc: 26, size: 64,
      onEnd: function () {
        var slot = F.starSlot();
        Fx.starFly(-30 * u, by, F.W * 0.28, F.hz * 0.3, 15, 0, true);
        Fx.starFly(-30 * u, by, slot.x, slot.y, slot.size, 0.05);
      },
    });
    Fx.sparks(bx, by - 40 * u, u, 26, 1.6, Art.star);
    Fx.slash({ k: 'ring', d: 0.5, x: bx, y: by - 40 * u, r0: 30, r1: 340, flat: 1 });
    Fx.shake(12);
    Sfx.bossDown();
    Fx.setBanner(Art.label(ZB.T('bossDown'), 'bannerGold'), null, 1.0);
    return res.hit + 2;
  };

  // ------------------------------------------------------------ 流星タイムの1発（画面全体に流星がふりそそぐ）
  S.rush = function (c, vr, n, ms, combo, now) {
    var u = F.u, i, fx = Math.max(160 * u, F.frontX() * F.W), sp = Tune.special.rush;
    F.heroSwing('meteor', 0);
    var res = F.strike('meteor', n, { pw: 0.6 });
    if (res.hit < n) F.extraStars(n - res.hit, 0.3);
    for (i = 0; i < 11; i++) {
      Fx.slash({
        k: 'meteor', d: 0.15, delay: i * 0.024, x: (i + rnd(0.1, 0.9)) / 11 * fx, y: F.gy(rnd(0.05, 0.95)) - 10 * u, fall: 330, size: i % 4 === 0 ? rnd(170, 210) : rnd(96, 140),
        onEnd: function (o) {
          Fx.dust(o.x, o.y + 12 * u, u, 3, 1.1);
          Fx.slash({ k: 'ring', ground: true, d: 0.3, x: o.x, y: o.y + 12 * u, r0: 14, r1: o.size * 1.15, flat: 0.34 });
        },
      });
    }
    Fx.hitstop(sp.hitstop, now);
    Fx.shake(sp.shake);
    Fx.flash(sp.flash);
    later(0.1, function () { Fx.shake(sp.shake); });
    stamp(vr === 'B' ? null : vr, ms, 0.85);
    plus(n, res.cx, res.cy - 40 * u);
    Sfx.meteor(combo, n);
    return n;
  };

  // ------------------------------------------------------------ 総大将への連撃（後ろの群れごと。step が進むほど大きい）
  S.general = function (c, vr, n, ms, combo, heavy, now) {
    var tier = Math.max(1, S.tierOf(n)), pw = S.powOf(n), shape = S.shapeOf(c.p), u = F.u, o = origin(), bp = F.bossPos(), sp = Tune.special.boss;
    F.heroSwing(shape, 0);
    F.bossHit(heavy ? n : Math.round(n * 0.3), false);
    var res = { cx: bp.x, cy: bp.y, far: 0 };
    if (!heavy) {
      res = F.strike('thrust', n, { pw: pw });
      if (res.hit < n) F.extraStars(n - res.hit, 0.3);
    }
    Fx.slash({ k: 'sweep', d: 0.22, delay: 0.02, x0: o.x, y0: bp.y + 10 * u, x1: heavy ? bp.x - 80 * u : -60 * u, y1: bp.y + 10 * u, size: heavy ? 360 : 220 + 200 * pw, tall: 1.2 });
    Fx.slash({ k: 'ring', d: 0.36, delay: 0.03, x: bp.x, y: bp.y, r0: 40, r1: heavy ? 320 : 220, flat: 1 });
    Fx.hitstop(heavy ? sp.hitstop : Tune.hitstop[tier] + 20, now);
    if (heavy) Fx.slow(0.4, sp.hitstop + 220, now);
    Fx.shake(heavy ? sp.shake : Tune.shake[tier] + 2);
    Fx.flash(heavy ? sp.flash : Tune.flash[tier]);
    if (heavy || tier >= 2) Fx.lines(0.5);
    Fx.dust(bp.x, F.gy(Tune.heroZ), u, 8, 1.2);
    stamp(vr, ms, 1);
    plus(n, heavy ? bp.x - 86 * u : res.cx, heavy ? bp.y - 96 * u : res.cy - 40 * u);
    Sfx.strike({ rank: vr || 'B', tier: heavy ? 3 : tier, combo: combo, n: n, shape: shape, heavy: heavy });
    if (heavy) Sfx.armor();
    return n;
  };

  // ------------------------------------------------------------ とどめ：スローモーションの大爆発 → 総くずれ → 夜明け
  S.finisher = function (c, n, now) {
    var u = F.u, o = origin(), bp = F.bossPos(), gy = F.gy(Tune.heroZ), sp = Tune.special.fin, i;
    F.heroSwing('sweep', 0);
    F.bossHit(n + Tune.genBonus, true, 0.5);
    F.bossDie();
    F.arena = false;
    var res = F.strike('all', 9999, { delay: 0.02, pw: 1 });
    Fx.slash({ k: 'sweep', d: 0.5, delay: 0.02, x0: o.x, y0: bp.y + 10 * u, x1: -120 * u, y1: bp.y + 10 * u, size: 600, tall: 1.15 });
    Fx.slash({ k: 'ring', ground: true, d: 1.0, delay: 0.05, x: bp.x, y: gy, r0: 60, r1: 1000, flat: 0.36 });
    Fx.slash({ k: 'ring', d: 0.7, delay: 0.05, x: bp.x, y: bp.y, r0: 40, r1: 560, flat: 1 });
    Fx.slash({ k: 'ring', d: 0.9, delay: 0.3, x: bp.x, y: bp.y, r0: 40, r1: 760, flat: 1, a: 0.7 });
    // 総大将がのみこんでいた大きな星が、次々に空へ飛び出す
    for (i = 0; i < 5; i++) Fx.starFly(bp.x + rnd(-30, 30) * u, bp.y, F.W * (0.12 + 0.19 * i), F.hz * rnd(0.12, 0.4), rnd(11, 15), 0.03 + i * 0.05, true);
    Fx.hitstop(sp.hitstop, now);
    Fx.slow(0.25, sp.hitstop + 850, now);
    Fx.shake(sp.shake);
    Fx.flash(sp.flash);
    later(0.2, function () { Fx.shake(12); Fx.flash(0.12); });
    Fx.lines(0.7);
    Fx.sparks(bp.x, bp.y, u, 44, 1.9, Art.star);
    Fx.shards(bp.x, bp.y, u, 18, 1.6);
    Fx.dust(bp.x, gy, u, 18, 1.8);
    plus(n + Tune.genBonus + res.hit, bp.x, bp.y - 110 * u);
    F.dawnT = 1;
    F.hero.victory = 1;
    F.spawning = false;
    F.party = 0.6;
    Sfx.finisher();
    return n + Tune.genBonus + res.hit;
  };
})();
