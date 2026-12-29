/*
 * ズバッと！ほしがえし — 一撃の演出（docs/spec-zuba.md §3 の時系列表をここで組む）
 *   0.00s  ヒットストップ・白フラッシュ・ゆれ・太鼓と斬撃の音（式のポップは ui.js）
 *   0.03s  三日月形の斬撃が主人公から左へ
 *   0.05〜 当たったモクモクが手前から順に ぺちゃんこ → 斜め上へ（field.js）、スタンプが叩きつけられる
 *   0.20〜 宙で「ぽんっ」と星になって空へ。着くたびに「キラン」（fx.js → game.js）
 *   0.45〜 穴のあいた所に土けむり。穴は 次の一撃まで そのまま残る（field.js）。群れは 補充しない
 * どの関数も入力を止めない。倒す数（＝かえした星。hit.n）は game.js / score.js が、群れから へる数（hit.cut / hit.goal）は war.js が決めて渡す。ここは絵と音だけで、数を変えない
 * （星の数のほうが多いときは 左の画面外から星だけが飛んでくる。へる数のほうが多いときは、星を出さずに 小雲になる）。
 * 考えている間に 星の玉がたまっていたら（hit.power 1〜4。idle.js）、玉が飛んで一撃が派手になる（unleash）。星の数は同じ。
 * hit = { vr: 見た目の強さ 'S'|'A'|'B'|null, n: 倒す数, cut / goal: 群れから へる数・のこる数, clear: からっぽになったか, ms: 出してよい秒（word が best・swift のときだけ。無ければ null）, combo: れんぞく正解,
 *         stamp: { key, n, style, fancy }（score.js の stamp。言葉は出題エンジンの word）, tier: 段 0〜3, pw: なめらかな強さ 0〜1, power: たまった段 0〜4,
 *         note: スタンプの下に出す ひとこと（「はねかえした！」）, back: 来ていた突撃・大技を はねかえした一撃か, guard: がんこものと つばぜり合いをしていたか }
 * 技の形は演算で変わる：＋ 横なぎ / − つきぬけ / × 三連斬り / ÷ 地面を割る衝撃波。
 * 国ごとの決まり（rules.js）が、群れの へり方と おまけの絵を変える。れんぞく 25 から上は、斬撃に金のかげが重なる。
 * 同じ絵を続けない：横なぎは3つの角度、つきは3つの高さ、大きい一撃のしあげ（輪・十文字・光の柱）も順に変える。
 * ナイスとはやいの差：はやい以上は、スタンプの下に筆のひとはけ・時間の表示・たての破片・残像。ナイスは小さな白い字だけ。
 * 武器（解放で開く。Art.wear.w）で技の形と音が変わる：大筆＝横なぎ／やり＝つきぬけ（ひとつき・二段づき・三段づき）／
 * 大うちわ＝たつまき（まき上げ・ふきとばし・3本のたつまき）。変わるのは絵と音だけで、倒す数・ヒットストップ・ゆれは同じ。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var Tune = ZB.Tune, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, Sfx = ZB.Sfx;
  var S = (ZB.Strike = {});

  var DUST = [4, 7, 11, 15];
  var SHARDS = [0, 4, 8, 12];
  var LAUNCH = [0.8, 0.98, 1.16, 1.32];      // 段ごとの飛ぶ速さ（高さは2乗で効く：小は地平線の少し上まで、特大は空のてっぺんまで）
  var variant = 0, flourish = 0;
  // 1回の一撃に重ねてよい 大きな光（竜巻・光の柱・流れ星・金のかげ・星の玉）は2つまで。勢い最大のとき、ぜんぶ重なって 次の相手が見えなかった
  var big2 = 0;
  function room2() { return big2 < 2 ? (big2++, true) : false; }

  function rnd(a, b) { return a + Math.random() * (b - a); }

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

  // 武器ごとの形：演算の形 → [主人公のふり, 群れの飛び方]。÷ の地割れは どの武器でも同じ
  var FORM = {
    yari: { sweep: ['thrust', 'thrust'], thrust: ['thrust', 'thrust'], triple: ['jab3', 'triple'] },
    uchiwa: { sweep: ['fan', 'whirl'], thrust: ['sweep', 'thrust'], triple: ['triple', 'triple'] },
  };
  function weapon() { return (Art.wear && Art.wear.w) || 'fude'; }
  function formOf(shape) { var f = FORM[weapon()]; return (f && f[shape]) || [shape, shape]; }

  function origin() {
    var h = F.hero, u = F.u;
    return { x: h.x * F.W - 34 * u, y: F.gy(h.z) - 62 * u, feet: F.gy(h.z) };
  }
  // 少しあとに起こす（実時間）。斬撃の列に「絵のない1件」として積む
  // soft = つぎの相手が出たら（Fx.hush）取りやめてよいもの
  function later(sec, fn, soft) { Fx.slash({ k: 'none', d: 0.01, delay: sec, onStart: fn, soft: !!soft }); }

  // ランクのスタンプ（「しんそく！ 1.8びょう」）。主人公の頭の上＝目がテンキーと式を往復する通り道のすぐ横。
  // 言葉と絵は hit.stamp（同じランクが続いた回数で変わる）。ナイスは小さい白い字だけ・時間なし
  var ROT = { stampS: -0.09, stampS2: 0.07, stampS3: -0.05, stampA: -0.04, stampA2: 0.04, stampB: 0, stampG: -0.05, stampK: -0.06, stampF: 0 };
  function stamp(hit, k) {
    var st = hit.stamp;
    if (!st) return;
    var u = F.u, h = F.hero, big = st.style !== 'stampB' && st.style !== 'stampA' && st.style !== 'stampF', K = st.style === 'stampK', spr = Art.label(ZB.T(st.key, st.n), st.style);
    var sec = hit.note || (hit.ms != null ? ZB.sec(hit.ms) : '');       // 秒は、自分の最速と 本物の神速のときだけ（game.js が res.showSec を見て渡す）
    k = (k || 1) * Math.min(1, F.W * 0.66 / (spr.w * u));                // 長い言葉は戦場の幅の 2/3 に収める（「+18」や武将にかぶらない）
    var x = h.x * F.W - 20 * u, y = F.gy(h.z) - Tune.heroH * u - 68 * u, half = spr.w * 0.5 * k * u + 8 * u;
    x = Math.max(half, Math.min(x, F.W - half));                          // 右の列（式のパネル）にはみ出さない
    Fx.text('stamp', spr, x, y, { keep: K,
      sub: sec ? Art.label(sec, hit.note ? 'timeGold' : 'time') : null, rot: ROT[st.style] || 0, burst: big, k: k, d: K ? 1.5 : hit.note ? 1.3 : st.key === 'w_copy' ? 1.15 : big ? 1.0 : st.style === 'stampA' ? 0.85 : 0.6,
      plate: K ? Art.ribbonK : st.style === 'stampS2' || st.style === 'stampS3' ? Art.ribbonS : st.style === 'stampA' || st.style === 'stampA2' ? Art.ribbonA : st.style === 'stampG' ? Art.ribbonG : null,
    });
    if (hit.combo >= 50 && room2()) { S.shoot(4); Fx.lines(0.5); }
    if (big) Fx.sparks(x, y, u, st.fancy ? 22 : 10, st.fancy ? 1.4 : 0.9, st.fancy ? Art.star : null);
    if (K) kiwa(x, y);
    if (st.fancy) Fx.slash({ k: 'ring', d: 0.5, x: x, y: y, r0: 30, r1: 240, flat: 0.5, gold: true });
  }
  // 極！：めったに出ない。空が一瞬 むらさきに沈んで、いなずまが3本 落ち、十文字の白い斬撃と 紙ふぶき
  function kiwa(x, y) {
    var u = F.u, o = origin(), mid = F.gy(0.5) - 24 * u, i, tx = F.boss && F.boss.dying < 0 ? F.boss.x * F.W : Math.max(0.2, F.frontX() - 0.12) * F.W;
    Fx.slash({ k: 'kiwa', keep: true, d: 0.8, x: tx, y: mid });
    for (i = 0; i < 3; i++) Fx.slash({ k: 'bolt', keep: true, d: 0.34, delay: 0.04 + i * 0.07, x: tx + (i - 1) * 120 * u, y: F.gy(0.3 + 0.25 * i), h: 460, seed: Math.random() });
    Fx.slash({ k: 'sweep', d: 0.26, delay: 0.1, x0: o.x, y0: mid - 90 * u, x1: -60 * u, y1: mid + 80 * u, size: 420, tall: 1, rot: -0.5 });
    Fx.slash({ k: 'sweep', d: 0.26, delay: 0.16, x0: o.x, y0: mid + 90 * u, x1: -60 * u, y1: mid - 80 * u, size: 420, tall: 1, rot: 0.5 });
    Fx.sparks(x, y, u, 30, 1.8, Art.star); Fx.lines(0.6);
    later(0.12, function () { Fx.shake(15); Fx.flash(0.16); });
    Fx.slash({ k: 'ring', keep: true, d: 0.7, delay: 0.1, x: x, y: y, r0: 40, r1: 420, flat: 0.6, gold: true });
    Sfx.kiwa();
  }
  // 「+18」。倒した数が多いほど大きい
  function plus(n, x, y) {
    var u = F.u, k = n >= 80 ? 1.7 : n >= 50 ? 1.45 : n >= 30 ? 1.2 : 1;
    var right = F.hero.x * F.W - (250 + 50 * k) * u;             // スタンプ（主人公の頭の上）にかからない所まで
    Fx.texts.forEach(function (t) { if (t.kind === 'plus' && t.t < 0.6) t.t = Math.max(t.t, t.d - 0.12); });      // 前の「+◯」が まだ大きく出ていたら、すぐ消す（早打ちの城で「+42」と「+34」が重なって「+4284」に見えた）
    Fx.text('plus', Art.label('+' + n, 'num'), Math.max(52 * u * k, Math.min(right, x)), Math.max(F.hz * 0.55, y), { k: k });
  }

  // 技の形ごとの斬撃の絵。tier 2 から戦場の端まで届く。fast = はやい以上（残像がつく）
  function slashFx(shape, tier, pw, v, res, fast) {
    var u = F.u, o = origin(), size = 170 + 250 * pw, tall = 1.5 - 0.35 * pw, i;
    var x1 = tier >= 2 ? -80 * u : Math.min(o.x - 130 * u, res.far * F.W - 60 * u);
    var mid = F.gy(0.5) - 24 * u, fl, wp = weapon();
    if (wp === 'yari' && shape !== 'quake') {
      // やり：＋ 太い ひとつき / − 二段づき（上と下）/ × 三段づき（3つの高さへ つづけて）
      var hs = [mid - 42 * u, mid + 6 * u, mid + 54 * u], ord = v === 1 ? [2, 0, 1] : v === 2 ? [1, 2, 0] : [0, 1, 2];
      if (shape === 'triple') {
        for (i = 0; i < 3; i++) Fx.slash({ k: 'thrust', d: 0.2, delay: 0.02 + i * 0.075, x0: o.x + 20 * u, y0: hs[ord[i]], x1: x1 - 40 * u, size: size * (i === 2 ? 0.34 : 0.25) });
      } else if (shape === 'thrust') {
        Fx.slash({ k: 'thrust', d: 0.22, delay: 0.02, x0: o.x + 20 * u, y0: hs[v % 2 ? 2 : 0], x1: x1 - 40 * u, size: size * 0.3 });
        Fx.slash({ k: 'thrust', d: 0.22, delay: 0.085, x0: o.x + 20 * u, y0: hs[v % 2 ? 0 : 2], x1: x1 - 40 * u, size: size * 0.3 });
      } else {
        Fx.slash({ k: 'thrust', d: 0.26, delay: 0.02, x0: o.x + 20 * u, y0: hs[v], x1: x1 - 60 * u, size: size * 0.44 });
        Fx.slash({ k: 'sweep', d: 0.16, delay: 0.03, x0: o.x, y0: hs[v], x1: x1, y1: hs[v], size: size * 0.5, tall: 0.8 });
      }
    } else if (wp === 'uchiwa' && shape !== 'quake') {
      // 大うちわ：＋ 大きな たつまきが群れをまき上げる / − ふきとばす風 / × 3本の小さな たつまき
      var far = tier >= 2 ? 40 * u : Math.max(40 * u, Math.min(o.x - 220 * u, res.far * F.W - 30 * u));
      if (shape === 'triple') {
        for (i = 0; i < 3; i++) Fx.slash({ k: 'twister', d: 0.5, delay: 0.02 + i * 0.075, x0: o.x - 70 * u, x1: far + (i - 1) * 46 * u, y: F.gy([0.22, 0.56, 0.9][(i + v) % 3]), h: 170 + 110 * pw, w: 44 + 28 * pw });
      } else if (shape === 'thrust') {
        for (i = 0; i < 3; i++) Fx.slash({ k: 'thrust', d: 0.26, delay: 0.02 + i * 0.04, x0: o.x + 10 * u, y0: mid + (i - 1) * 60 * u + (v - 1) * 12 * u, x1: x1 - 40 * u, size: size * 0.2 });
        Fx.slash({ k: 'twister', d: 0.42, delay: 0.05, x0: o.x - 90 * u, x1: far, y: o.feet, h: 150 + 80 * pw, w: 38 + 20 * pw, a: 0.75 });
      } else {
        Fx.slash({ k: 'twister', d: 0.56, delay: 0.02, x0: o.x - 60 * u, x1: far, y: o.feet + 4 * u, h: 230 + 170 * pw, w: 62 + 50 * pw });
        Fx.dust(o.x - 70 * u, o.feet, u, 5, 1.2);
      }
    } else if (shape === 'thrust') {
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
      // 地割れ：太いひびが足もとから走り、角から光の柱。小さい一撃でも はっきり見える（太さは段で少し変わるだけ）
      var pts = [], x = o.x, n = 9, y = o.feet + 6 * u, xe = tier >= 1 ? Math.min(x1, res.far * F.W - 90 * u) : x1;
      for (i = 0; i <= n; i++) pts.push(x + (xe - x) * i / n, y + (i % 2 ? -1 : 1) * rnd(10, 24) * u * (i && i < n ? 1 : 0));
      Fx.slash({ k: 'crack', ground: true, d: 0.55, delay: 0.02, pts: pts, w: 0.8 + 0.2 * tier });
      for (i = 0; i < 3; i++) Fx.slash({ k: 'ring', ground: true, d: 0.36, delay: 0.04 + i * 0.07, x: o.x + (xe - o.x) * (0.25 + i * 0.3), y: y, r0: 20, r1: Math.max(150, size * 0.55), flat: 0.32 });
      Fx.dust(o.x - 30 * u, o.feet, u, 6, 1.3);
      for (i = 1; i < 4; i++) Fx.dust(o.x + (xe - o.x) * i / 4, y, u, 3, 1.1);
    } else {
      // 横なぎ：まっすぐ / 下からすくい上げ / 上から切りおろし
      var rot = v === 1 ? 0.36 : v === 2 ? -0.36 : 0, lift = v === 1 ? 1 : v === 2 ? -1 : 0;
      Fx.slash({ k: 'sweep', d: 0.2, delay: 0.03, x0: o.x, y0: mid + lift * 52 * u, x1: x1, y1: mid - lift * 52 * u, size: size, tall: tall, rot: rot });
    }
    // はやい以上：主人公から走る残像（ナイスには無い）
    if (fast && shape !== 'thrust') Fx.slash({ k: 'thrust', d: 0.16, delay: 0.01, x0: o.x + 10 * u, y0: mid - 4 * u, x1: Math.max(x1, o.x - 330 * u), size: 34 + 30 * pw });
    if (tier >= 2 && room2()) {  // 大：しあげを順に変える（輪 / 十文字 / 光の柱）＋集中線
      fl = flourish++ % 3;
      var cx = (o.x + Math.max(x1, 0)) / 2, cy = res.cy + 46 * u;
      if (fl === 0) Fx.slash({ k: 'ring', ground: true, d: 0.45, delay: 0.05, x: cx, y: cy, r0: 50, r1: 300 + 120 * pw, flat: 0.34 });
      else if (fl === 1) {
        Fx.slash({ k: 'sweep', d: 0.2, delay: 0.1, x0: o.x, y0: mid - 70 * u, x1: x1, y1: mid + 60 * u, size: size * 0.8, tall: 1, rot: -0.5, a: 0.75 });
        Fx.slash({ k: 'sweep', d: 0.2, delay: 0.13, x0: o.x, y0: mid + 70 * u, x1: x1, y1: mid - 60 * u, size: size * 0.8, tall: 1, rot: 0.5, a: 0.75 });
      } else for (i = 0; i < 4; i++) Fx.slash({ k: 'pillar', d: 0.34, delay: 0.06 + i * 0.045, x: res.cx - (i - 1.5) * 70 * u, y: F.gy(0.2 + 0.2 * i), h: 230 + 120 * pw, w: 26 + 10 * pw });
      Fx.lines(tier >= 3 ? 0.62 : 0.4);
    }
    if (tier >= 3) {             // 特大：二重の輪と、もう1本のかげの斬撃
      Fx.slash({ k: 'ring', ground: true, d: 0.6, delay: 0.14, x: (o.x + Math.max(x1, 0)) / 2, y: res.cy + 46 * u, r0: 80, r1: 520, flat: 0.34, a: 0.7 });
      if (shape === 'sweep' || shape === 'thrust') Fx.slash({ k: 'sweep', d: 0.26, delay: 0.09, x0: o.x, y0: mid, x1: x1, y1: mid, size: size * 1.12, tall: tall, a: 0.5 });
    }
  }

  // 考えている間に たまった星の玉を放つ：玉が (x, y) へ飛んで、段のぶんだけ輪・光の柱・星がふえる（絵と音だけ。入力は止めない）
  function unleash(hit, x, y) {
    var p = hit.power | 0, u = F.u, o, i;
    if (!p) return;
    if (p > 1 && !room2()) p = 1;
    o = F.orbPos();
    F.heroPower(0); F.hero.powerA = 0;
    Fx.slash({ k: 'orb', d: 0.13, x0: o.x, y0: o.y, x1: x, y1: y, r: Math.max(o.r, 16 * u) });
    Fx.slash({ k: 'ring', d: 0.5, delay: 0.1, x: x, y: y, r0: 30, r1: 260 + 90 * p, flat: 1, gold: true });
    if (p >= 2) Fx.slash({ k: 'ring', ground: true, d: 0.7, delay: 0.14, x: x, y: F.gy(Tune.heroZ), r0: 60, r1: 420 + 130 * p, flat: 0.34, gold: true });
    for (i = 0; i < p * 2; i++) Fx.slash({ k: 'pillar', d: 0.42, delay: 0.1 + i * 0.04, x: x + (i - p + 0.5) * 84 * u, y: F.gy(0.3 + 0.5 * ((i * 0.37) % 1)), h: 220 + 90 * p, w: 22 + 6 * p });
    later(0.1, function () {
      Fx.sparks(x, y, u, 10 + 9 * p, 1.2 + 0.2 * p, Art.star);
      Fx.shake(10 + 2 * p); Fx.flash(0.08 + 0.03 * p); Fx.lines(0.3 + 0.1 * p);
    });
    if (p >= 3) S.shoot(p);
    Sfx.unleash(p);
  }
  // 夜空を走る流れ星を n 本（考えている間の「ため」・大きな玉を放ったとき）
  S.shoot = function (n) {
    var i, x;
    for (i = 0; i < n; i++) { x = rnd(0.3, 0.98) * F.W; Fx.slash({ k: 'shoot', d: rnd(0.55, 0.8), delay: i * 0.18 + rnd(0, 0.1), x0: x, y0: F.hz * rnd(0.1, 0.3), x1: x - F.W * rnd(0.28, 0.42), y1: F.hz * rnd(0.5, 0.78) }); }
  };

  // ------------------------------------------------------------ ふつうの一撃（先陣・大乱戦）
  S.normal = function (c, hit, now) {
    var tier = hit.tier, pw = hit.pw, n = hit.n, shape = S.shapeOf(c.p), u = F.u, v = variant++ % 3, fast = hit.vr === 'S' || hit.vr === 'A', o = origin(), g, res, R = ZB.Rules;
    if (hit.big) { Fx.slash({ k: 'bigstar', d: 0.5, delay: 0.08, x0: (F.guard ? F.guard.x : 0.4) * F.W, y0: F.gy(Tune.heroZ) - 60 * u, x1: -80 * u, y1: F.gy(Tune.heroZ) - 120 * u, arc: 60, size: 70 }); Fx.sparks(F.W * 0.4, F.gy(Tune.heroZ) - 70 * u, u, 30, 1.8, Art.star); }      // 「どっちを 切る？」の大物
    var fm = formOf(shape);                        // 武器で、ふり方と飛び方が変わる（数は同じ）
    var how = R.strike({ shape: hit.clear ? 'all' : fm[1], n: Math.max(4, hit.clear ? 999 : F.alive - hit.goal), clear: hit.clear, v: v });       // 国ごとの決まり
    F.heroSwing(fm[0], v);
    big2 = weapon() === 'uchiwa' && shape !== 'quake' ? 1 : 0;      // 竜巻も1つに数える
    if (hit.guard && (g = F.guardBlow())) {        // つばぜり合いに勝った：がんこものが、群れのまん中を まっすぐ吹っとんでいく
      if (!hit.clear) { how.shape = 'bowl'; how.carve = 'thrust'; how.value = null; }
      Fx.slash({ k: 'ring', d: 0.36, x: g.x, y: g.y, r0: 30, r1: 260, flat: 1, gold: true }); Fx.sparks(g.x, g.y, u, 16, 1.5); Fx.slash({ k: 'thrust', d: 0.26, x0: o.x + 20 * u, y0: g.y, x1: -60 * u, size: 130 });
      Sfx.armor();
    }
    res = F.strike(how.shape, how.n, { pw: pw, k: LAUNCH[tier], tilt: v === 1 ? 1 : v === 2 ? -1 : 0, stars: n, carve: how.carve, value: how.value });
    if (res.hit < n) F.extraStars(n - res.hit, 0.3);
    if (how.after) how.after(res);
    slashFx(shape, tier, pw, v, res, fast);
    if (!hit.clear) comboFx(res);
    Fx.hitstop(Tune.hitstop[tier] + (hit.back ? 50 : 0), now);
    Fx.shake(Tune.shake[tier]);
    Fx.flash(Tune.flash[tier]);
    Fx.dust(res.cx, res.cy + 34 * u, u, DUST[tier], 1 + 0.4 * pw);
    if (SHARDS[tier] || fast) Fx.shards(res.cx + 30 * u, res.cy, u, Math.max(SHARDS[tier], fast ? 6 : 0));     // たてごと割る
    if (hit.back) back(o);
    // 0.45 秒〜：穴のあいた所に土けむりの輪
    later(0.42, function () { Fx.dust(res.cx - 20 * u, res.cy + 40 * u, u, 4 + tier * 2, 0.8); });
    unleash(hit, res.cx, res.cy);
    if (!hit.clear || hit.rev) stamp(hit, 1);      // 群れを からっぽにした一撃：大きな字は「総くずれ！ +◯」だけ（数も そこに まとめる）
    if (!hit.clear) plus(n, res.cx, res.cy - 40 * u);
    Sfx.strike({ rank: hit.vr || 'B', tier: tier, combo: hit.combo, n: n, shape: shape, fancy: !!(hit.stamp && hit.stamp.fancy), weapon: weapon(), clear: hit.clear });
    Sfx.step();
    if (S.fresh) { Fx.setBanner(Art.label(S.fresh + '！', 'bannerGold'), null, 1.1); S.fresh = ''; }      // 新しい武器の、はじめての一撃
    return n;
  };
  // はねかえした：足もとから大きな金の輪が走り、はたの列から 光のかべが 敵のほうへ
  function back(o) {
    var u = F.u, i, x = Tune.flagX * F.W;
    Fx.slash({ k: 'ring', ground: true, d: 0.6, delay: 0.02, x: F.hero.x * F.W - 40 * u, y: F.gy(Tune.heroZ), r0: 60, r1: 660, flat: 0.36, gold: true });
    for (i = 0; i < 5; i++) Fx.slash({ k: 'sweep', d: 0.3, delay: 0.02 + i * 0.018, x0: x, y0: F.gy(0.08 + 0.21 * i) - 30 * u, x1: x - 330 * u, y1: F.gy(0.08 + 0.21 * i) - 30 * u, size: 150, tall: 1.5, a: 0.85 });
    Fx.lines(0.55); Fx.sparks(F.hero.x * F.W - 60 * u, F.gy(Tune.heroZ) - 60 * u, u, 20, 1.4, Art.star);
  }
  // れんぞく 25 から：金のかげの斬撃、50 から：もう1本と光の柱
  function comboFx(res) {
    var u = F.u, o, mid, i;
    if (F.comboT < 2 || !room2()) return;
    o = origin(); mid = F.gy(0.5) - 24 * u;
    Fx.slash({ k: 'goldarc', d: 0.3, delay: 0.07, x0: o.x, y0: mid, x1: -60 * u, y1: mid, size: 380 });
    if (F.comboT > 2) { Fx.slash({ k: 'goldarc', d: 0.34, delay: 0.14, x0: o.x, y0: mid, x1: -90 * u, y1: mid, size: 520 }); for (i = 0; i < 5; i++) Fx.slash({ k: 'pillar', d: 0.4, delay: 0.06 + i * 0.03, x: F.W * (0.08 + 0.13 * i), y: F.gy(0.1 + 0.2 * i), h: 420, w: 28 }); }
  }

  // 答えを見て打ったときの小突き（3体だけ）。onBoss = 武将が相手（よろいは割れる）
  S.small = function (hit, onBoss, last) {
    var u = F.u, o = origin(), res, n = hit.n, k;
    F.heroSwing('sweep', 0);
    F.clash('');
    if (onBoss && F.boss) { res = F.bossPos(); F.bossHit(n, !!last); res = { near: res.x / F.W, cy: res.y }; }
    else { k = hit.clear ? F.alive : hit.goal > 0 ? Math.max(n, F.alive - hit.goal) : Math.max(n, 8); res = F.strike(hit.clear ? 'all' : 'sweep', k, { stars: n, k: 0.7 }); if (hit.clear) ZB.Rules.clear(); }
    Fx.slash({ k: 'sweep', d: 0.14, x0: o.x, y0: o.y + 20 * u, x1: res.near * F.W - 20 * u, y1: res.cy, size: 90, tall: 1 });
    Fx.shake(2);
    stamp(hit, 0.9);                               // 「つぎは じぶんで！」
    Sfx.strike({ small: true });
    return n;
  };

  // 総くずれ：群れが からっぽになった。地面に朝の光がさして、しばらく だれもいない（星の数は n。own = からっぽにした一撃の星：帯の数に まとめる。note = 帯の下の1行「あと 2つの むれ！」）
  S.kuzure = function (n, note, own, rev) {
    var u = F.u, x = F.W * 0.34, i;
    F.extraStars(n, 0.2);
    ZB.Rules.clear();
    Fx.slash({ k: 'ring', ground: true, d: 0.8, x: x, y: F.gy(0.5), r0: 60, r1: 700, flat: 0.4, gold: true });
    for (i = 0; i < 6; i++) Fx.dust(x + (i - 3) * 70 * u, F.gy(0.12 + 0.15 * i), u, 4, 1.4);
    if (!rev) later(0.12, function () { Fx.setBanner(Art.label(ZB.T('kuzure') + ' +' + (n + (own | 0)), 'bannerGold'), note ? Art.label(note, 'sub') : null, note ? 1.25 : 0.95); }, true);
    Fx.lines(0.5); Fx.shake(12);
  };
  // 流星タイムの さいご：のこりも ぜんぶ 星になる
  S.sweepUp = function () { F.strike('all', 9999, { stars: 12, delay: 0.1 }); };

  // ------------------------------------------------------------ 武将への一撃（よろい割り。合戦でいちばん重い）
  S.boss = function (c, hit, now, last) {
    var shape = S.shapeOf(c.p), u = F.u, o = origin(), bp = F.bossPos(), sp = Tune.special.boss, n = hit.n;
    F.heroSwing(formOf(shape)[0], 0);
    big2 = 0;
    F.clash('');
    if (hit.back) reflect(o, bp);
    F.bossHit(n, last);
    accent(o, bp, 1);
    Fx.slash({ k: 'sweep', d: 0.18, delay: 0.02, x0: o.x, y0: bp.y, x1: bp.x - 70 * u, y1: bp.y, size: 330, tall: 1.15, rot: shape === 'triple' ? -0.4 : 0 });
    if (shape === 'triple') Fx.slash({ k: 'sweep', d: 0.18, delay: 0.09, x0: o.x, y0: bp.y, x1: bp.x - 70 * u, y1: bp.y, size: 330, tall: 1.15, rot: 0.4 });
    if (shape === 'quake') Fx.slash({ k: 'crack', ground: true, d: 0.55, delay: 0.02, pts: [o.x, o.feet + 6 * u, (o.x + bp.x) / 2, o.feet - 12 * u, bp.x + 20 * u, o.feet + 10 * u, bp.x - 90 * u, o.feet - 6 * u], w: 1.3 });
    Fx.slash({ k: 'ring', d: 0.4, delay: 0.03, x: bp.x, y: bp.y, r0: 40, r1: 280, flat: 1 });
    Fx.slash({ k: 'ring', ground: true, d: 0.55, delay: 0.08, x: bp.x, y: F.gy(Tune.heroZ), r0: 60, r1: 420, flat: 0.34 });
    Fx.hitstop(sp.hitstop, now);
    Fx.slow(0.4, sp.hitstop + 200, now);
    Fx.shake(sp.shake);
    Fx.flash(sp.flash);
    Fx.lines(0.5);
    Fx.dust(bp.x, F.gy(Tune.heroZ), u, 12, 1.4);
    unleash(hit, bp.x, bp.y);
    stamp(hit, 1);
    plus(n, bp.x - 104 * u, bp.y - 8 * u);                               // 武将の左うしろ（頭の上はスタンプが通る）
    Sfx.strike({ rank: hit.vr || 'B', tier: 3, combo: hit.combo, n: n, shape: shape, heavy: true, weapon: weapon() });
    Sfx.armor();
    return n;
  };
  // 大技を はねかえした：来ていた赤い玉が、武将へ まっすぐ もどっていく
  function reflect(o, bp) {
    var u = F.u, i;
    Fx.slash({ k: 'redorb', d: 0.16, x0: o.x - 20 * u, y0: o.y, x1: bp.x, y1: bp.y, r: 44 });
    for (i = 0; i < 3; i++) Fx.slash({ k: 'ring', d: 0.5, delay: 0.1 + i * 0.07, x: bp.x, y: bp.y, r0: 30, r1: 260 + 110 * i, flat: 1, gold: i !== 1 });
    later(0.12, function () { Fx.sparks(bp.x, bp.y, u, 26, 1.7, Art.star); Fx.shake(17); Fx.flash(0.16); Fx.lines(0.6); });
    back(o);
  }
  // 武将への一撃に足す、武器ごとの絵（やり＝つらぬく光／大うちわ＝足もとから たつまき）
  function accent(o, bp, k) {
    var u = F.u, wp = weapon();
    if (wp === 'yari') Fx.slash({ k: 'thrust', d: 0.24, delay: 0.02, x0: o.x + 20 * u, y0: bp.y, x1: bp.x - 190 * u * k, size: 96 * k });
    else if (wp === 'uchiwa') Fx.slash({ k: 'twister', d: 0.5, delay: 0.03, x0: bp.x + 30 * u, x1: bp.x - 20 * u, y: F.gy(Tune.heroZ), h: 300 * k, w: 84 * k });
  }

  // 武将をたおした：大きな星になって転がり、後ろの群れをなぎ倒して空へ（返す星は n）
  // quiet = 大乱戦の まん中の ばんちょう：帯は出さない（すぐ つぎの群れの話になる）
  S.bossDown = function (n, quiet) {
    var u = F.u, b = F.boss, bx = b ? b.x * F.W : F.W * 0.5, by = F.gy(Tune.heroZ) - 46 * u;
    F.bossDie();
    var res = F.strike('all', 9999, { delay: 0.12, pw: 0.8, stars: n });      // 手下ごと なぎ倒して、からっぽに
    if (res.hit < n) F.extraStars(n - res.hit, 0.5);
    Fx.slash({ k: 'bigstar', d: 0.5, delay: 0.1, x0: bx, y0: by, x1: -70 * u, y1: by, arc: 26, size: 64 });
    Fx.sparks(bx, by - 40 * u, u, 26, 1.6, Art.star);
    Fx.slash({ k: 'ring', d: 0.5, x: bx, y: by - 40 * u, r0: 30, r1: 340, flat: 1 });
    Fx.shake(12);
    Sfx.bossDown();
    if (!quiet) Fx.setBanner(Art.label(ZB.T('bossDown'), 'bannerGold'), null, 1.0);
    return n;
  };

  // ------------------------------------------------------------ さいごの しょうぶ（last.js）
  // 一発で解けた（ok）：灯へ 光が1つ のぼっていく。まちがえて直した：相手は ひるむだけ。よろいは へらない
  S.last = function (c, hit, now, ok) {
    var shape = S.shapeOf(c.p), u = F.u, o = origin(), bp = F.bossPos(), sp = Tune.special.boss, b = F.boss, q = ZB.Game.X.B.last, x = F.W * 0.5 + (q.n - (q.total - 1) / 2) * 62 * u;
    big2 = 1;
    F.heroSwing(formOf(shape)[0], 0);
    F.clash('');
    if (b) { b.flinch = ok ? 1 : 0.5; b.shove = ok ? 0.12 : 0.05; }
    Fx.slash({ k: 'sweep', d: 0.2, delay: 0.02, x0: o.x, y0: bp.y, x1: bp.x - 60 * u, y1: bp.y, size: ok ? 330 : 180, tall: 1.15 });
    Fx.slash({ k: 'ring', d: 0.4, delay: 0.03, x: bp.x, y: bp.y, r0: 40, r1: ok ? 280 : 150, flat: 1, gold: ok });
    if (ok) { Fx.slash({ k: 'orb', d: 0.34, delay: 0.08, x0: bp.x, y0: bp.y, x1: x, y1: 106 * u, r: 20 * u }); Fx.hitstop(sp.hitstop, now); Fx.shake(sp.shake); Fx.flash(sp.flash); Fx.lines(0.5); } else Fx.shake(4);
    F.extraStars(Math.min(hit.n, 60), 0.2);
    unleash(hit, bp.x, bp.y);
    stamp(hit, 1);
    Sfx.strike({ rank: hit.vr || 'B', tier: ok ? 3 : 1, combo: hit.combo, n: hit.n, shape: shape, heavy: ok, weapon: weapon() });
    return hit.n;
  };
  // 勝った：はたが立つ。own = この しょうぶのために出てきた相手（総大将）は、いちど 引きあげる。もとからいた武将は のけぞるだけ
  S.lastWin = function (own) {
    if (own) F.bossFlee(); else if (F.boss) F.boss.flinch = 1;
    raise();
  };
  // はたの所から 光の柱と 金の輪・主人公が よろこぶ（ぎゃくてん・さいごの しょうぶに勝った）
  function raise() {
    var u = F.u, p = { x: Tune.flagX, z: 0.3, t: 9e9 }, i;
    F.poles.forEach(function (q) { if (q.up && q.t < p.t) p = q; });      // いま 立ち直った はた
    Fx.slash({ k: 'ring', ground: true, d: 0.9, x: F.hero.x * F.W - 40 * u, y: F.gy(Tune.heroZ), r0: 60, r1: 900, flat: 0.36, gold: true });
    for (i = 0; i < 5; i++) Fx.slash({ k: 'pillar', d: 0.6, delay: i * 0.05, x: p.x * F.W + (i - 2) * 46 * u, y: F.gy(0.2 + 0.18 * i), h: 420, w: 28 });
    Fx.sparks(p.x * F.W, F.gy(p.z) - 90 * u, u, 34, 1.8, Art.star); Fx.shake(13); Fx.flash(0.16); Fx.lines(0.6);
    F.hero.victory = 1; later(1.0, function () { if (ZB.Game.scene === 'play') F.hero.victory = 0; });
  }
  // ぎゃくてん！：のこり1本から はたが立ち直った。いちばん大きな字で
  S.reverse = function () {
    raise();
    Fx.texts.forEach(function (t) { if (t.kind === 'stamp' || t.kind === 'plus') t.d = Math.min(t.d, t.t + 0.12); });
    Fx.setBanner(Art.label(ZB.T('reverse'), 'bannerGold'), Art.label(ZB.T('flagUp'), 'sub'), 1.25);
  };
  // はたを ぜんぶ取られた：群れも大将も、とりでへ にげこんでいく（こわい絵にしない）
  S.lost = function () {
    var u = F.u;
    Fx.hush();
    F.away();
    if (F.boss && F.boss.dying < 0) F.bossFlee();
    F.hero.knock = 0.62; F.startle(1);              // このあと 門と大将（show.js の taunt）
    Fx.dust(F.W * 0.3, F.gy(0.5), u, 14, 1.6); Fx.shake(7);
  };

  // ------------------------------------------------------------ にげ武将への一撃（ほっかむりが飛ぶ）
  S.nige = function (c, hit, now, win) {
    var shape = S.shapeOf(c.p), u = F.u, o = origin(), bp = F.bossPos(), sp = Tune.special.nige, n = hit.n;
    F.heroSwing(formOf(shape)[0], 0);
    F.clash('');
    F.bossHit(n, win);
    accent(o, bp, 0.8);
    Fx.slash({ k: 'sweep', d: 0.18, delay: 0.02, x0: o.x, y0: bp.y, x1: bp.x - 60 * u, y1: bp.y, size: 260, tall: 1.15 });
    Fx.slash({ k: 'ring', d: 0.38, delay: 0.03, x: bp.x, y: bp.y, r0: 30, r1: 220, flat: 1, gold: win });
    Fx.hitstop(sp.hitstop, now);
    Fx.shake(sp.shake);
    Fx.flash(sp.flash);
    Fx.dust(bp.x, F.gy(Tune.heroZ), u, 9, 1.2);
    unleash(hit, bp.x, bp.y);
    stamp(hit, 1);
    plus(n, bp.x - 90 * u, bp.y - 4 * u);
    Sfx.strike({ rank: hit.vr || 'B', tier: 2, combo: hit.combo, n: n, shape: shape, heavy: true, weapon: weapon() });
    return n;
  };
  // にげ武将に勝った：星になって空へ。旗が上がる（銅・銀・金）。卒業なら なかまになって、主人公のほうへ
  S.nigeDown = function (nakama, flag, id) {
    var u = F.u, b = F.boss, bx = b ? b.x * F.W : F.W * 0.5, by = F.gy(Tune.heroZ) - 40 * u, slot = F.starSlot(), hx = F.hero.x * F.W - 96 * u;
    F.bossDie();
    Fx.slash({ k: 'bigstar', d: 0.45, delay: 0.06, x0: bx, y0: by, x1: slot.x, y1: slot.y, arc: 60, size: 40 });
    Fx.sparks(bx, by - 30 * u, u, 16, 1.3, Art.star);
    if (nakama) S.friendIn(id);
    else if (flag > 0) Fx.slash({ k: 'icon', spr: Art.flags[flag], d: 1.4, delay: 0.2, x: hx, y: by - 4 * u, rise: 54, size: 2.1 });
  };
  // にげ武将の結果を、主人公の足もとに小さな字で（「どうの はた！　あした また くる」）。帯にすると、次の一撃の絵がかくれる
  S.word = function (main, sub, won) {
    var u = F.u, spr = Art.label(main, won ? 'num' : 'name'), s2 = sub ? Art.label(sub, 'note') : null, w = Math.max(spr.w, s2 ? s2.w : 0) * u, x = Math.max(w / 2 + 8 * u, Math.min(F.W - w / 2 - 8 * u, F.hero.x * F.W - 60 * u)), y = F.gy(Tune.heroZ) + 62 * u;
    Fx.text('num', spr, x, y + 30 * u, { k: 1, d: 1.6 });
    if (s2) Fx.text('num', s2, x, y + 64 * u, { k: 1, d: 1.6 });
  };
  // なかまに なった！：白い小雲になって、主人公のとなりで2回はねる（まちがえた問題が友だちになる、このゲームの柱。大きく見せる）
  S.friendIn = function (id) {
    var u = F.u, x = F.hero.x * F.W - 190 * u, y = F.gy(Tune.heroZ) - 46 * u;
    Fx.slash({ k: 'join', d: 2.5, delay: 0.16, x: x, y: y, id: id, label: Art.label(ZB.T('nakamaSub'), 'bannerGold') });
    later(0.2, function () { Fx.sparks(x, y - 30 * u, u, 20, 1.3, Art.star); });
  };
  // 武将の問題として解いた復習で、旗が上がった（銅・銀・金）
  S.flagUp = function (flag) { Fx.slash({ k: 'icon', spr: Art.flags[flag], d: 1.4, delay: 0.2, x: F.hero.x * F.W - 96 * F.u, y: F.gy(Tune.heroZ) - 44 * F.u, rise: 54, size: 2.1 }); };
  // 助けに来た なかま（1合戦に1回）：だれが来たか、名前の札と ふきだしで。guard = はたを まもった
  S.help = function (id, name, guard, stage) {
    var u = F.u;
    F.helpIn(id, guard, stage);
    later(0.1, function () { Fx.setBanner(Art.label(ZB.T(guard ? 'helpFlag' : 'helpIn', name), 'bannerGold'), null, 1.3); });
    if (guard) { Fx.lines(0.4); Fx.flash(0.1); }
  };
  // 答えを写した問題：にげモクが てれ笑いで「また くるね」と 帰っていく（左の門へ）。からかわない・字を ならべない
  S.flee = function (id) {
    var u = F.u, x = Math.max(0.3, Math.min(0.6, F.frontX() + 0.04)), z = 0.78;
    F.runner('nige', x, z, null, 0, id);
    Fx.dust(x * F.W, F.gy(z), u, 6, 1.1);
  };
  // 目の前にいた にげモクが 帰る（また 写した）：ひとこと
  S.byeBoss = function () { var b = F.boss; if (b) Fx.slash({ k: 'bubble', d: 1.3, x: b.x * F.W, y: F.gy(b.z) - b.size * F.u * 1.1, spr: Art.label(ZB.T('bye'), 'sign'), size: 1.2 }); };

  // ------------------------------------------------------------ 流星タイムの1発（画面全体に流星がふりそそぐ）
  // step = 何発目か（0〜）：つづけて打つほど、流星が多く・大きくなる（1〜2発目 7本 → 3〜4発目 11本 → 5発目から 18本と、画面いっぱいの光）
  S.rush = function (c, hit, now, step, last) {
    var u = F.u, i, fx = Math.max(160 * u, F.frontX() * F.W), sp = Tune.special.rush, n = hit.n, at = Tune.rushArt, lv = step >= at[2] ? 2 : step >= at[1] ? 1 : 0, cnt = [7, 11, 18][lv], sz = [0.86, 1, 1.18][lv];
    F.heroSwing('meteor', 0);
    var left = Math.max(0, 1 - (step + 1) / 8), res = F.strike(last ? 'all' : 'meteor', last ? 9999 : Math.max(12, Math.min(F.alive - Tune.waveSize.rush * left, 46)), { pw: 0.6, stars: n });      // 1発ごとに 地面が見えてきて、ラスト1発で からっぽ
    if (res.hit < n) F.extraStars(n - res.hit, 0.3);
    for (i = 0; i < cnt; i++) {
      Fx.slash({
        k: 'meteor', d: 0.15, delay: i * 0.264 / cnt, x: (i + rnd(0.1, 0.9)) / cnt * fx, y: F.gy(rnd(0.05, 0.95)) - 10 * u, fall: 330, size: (i % 4 === 0 ? rnd(170, 210) : rnd(96, 140)) * sz,
        onEnd: function (o) {
          Fx.dust(o.x, o.y + 12 * u, u, 3, 1.1);
          Fx.slash({ k: 'ring', ground: true, d: 0.3, x: o.x, y: o.y + 12 * u, r0: 14, r1: o.size * 1.15, flat: 0.34 });
        },
      });
    }
    Fx.hitstop(sp.hitstop, now);
    Fx.shake(sp.shake + 3 * lv);
    Fx.flash(sp.flash + 0.05 * lv);
    later(0.1, function () { Fx.shake(sp.shake + 3 * lv); });
    if (lv) Fx.slash({ k: 'ring', ground: true, d: 0.5, delay: 0.12, x: fx * 0.5, y: F.gy(0.5), r0: 60, r1: 300 + 160 * lv, flat: 0.36, gold: true });
    if (lv === 2) {                                // 5発目から：光の柱がならび、空にも流れ星が走る
      for (i = 0; i < 4; i++) Fx.slash({ k: 'pillar', d: 0.36, delay: 0.1 + i * 0.05, x: fx * (0.14 + 0.24 * i), y: F.gy(0.35 + 0.5 * ((i * 0.6) % 1)), h: 380, w: 30 });
      S.shoot(2); Fx.lines(0.45);
    }
    if (hit.stamp && hit.stamp.style !== 'stampB') stamp(hit, 0.85);
    plus(n, res.cx, res.cy - 40 * u);
    Sfx.meteor(hit.combo, n, lv);
    return n;
  };

  // ------------------------------------------------------------ 総大将への連撃（後ろの群れごと。step が進むほど大きい）
  // heavy = じっくりの1問（つばぜり合いに 押し勝った、よろい割り）
  S.general = function (c, hit, now, heavy) {
    var tier = Math.max(1, hit.tier), pw = hit.pw, n = hit.n, shape = S.shapeOf(c.p), u = F.u, o = origin(), bp = F.bossPos(), sp = Tune.special.boss;
    var own = heavy ? n : Math.round(n * 0.3), res = { cx: bp.x, cy: bp.y, far: 0 };
    F.heroSwing(formOf(shape)[0], 0);
    big2 = 0;
    F.clash('');
    if (hit.back) reflect(o, bp);
    F.bossHit(own, false);
    accent(o, bp, heavy ? 1 : 0.8);
    if (!heavy) { res = F.strike('bowl', Math.min(F.alive > 14 ? F.alive - 10 : 0, 13), { pw: pw, stars: n - own, carve: 'thrust' }); if (res.hit < n - own) F.extraStars(n - own - res.hit, 0.3); if (!res.hit) { res.cx = bp.x - 90 * u; res.cy = bp.y; } }      // うしろの手下も へっていく
    Fx.slash({ k: 'sweep', d: 0.22, delay: 0.02, x0: o.x, y0: bp.y + 10 * u, x1: heavy ? bp.x - 80 * u : -60 * u, y1: bp.y + 10 * u, size: heavy ? 360 : 220 + 200 * pw, tall: 1.2 });
    Fx.slash({ k: 'ring', d: 0.36, delay: 0.03, x: bp.x, y: bp.y, r0: 40, r1: heavy ? 320 : 220, flat: 1 });
    Fx.hitstop(heavy ? sp.hitstop : Tune.hitstop[tier] + 20, now);
    if (heavy) Fx.slow(0.4, sp.hitstop + 220, now);
    Fx.shake(heavy ? sp.shake : Tune.shake[tier] + 2);
    Fx.flash(heavy ? sp.flash : Tune.flash[tier]);
    if (heavy || tier >= 2) Fx.lines(0.5);
    Fx.dust(bp.x, F.gy(Tune.heroZ), u, 8, 1.2);
    unleash(hit, bp.x, bp.y);
    stamp(hit, 1);
    plus(n, heavy ? bp.x - 120 * u : res.cx, heavy ? bp.y - 8 * u : res.cy - 40 * u);
    Sfx.strike({ rank: hit.vr || 'B', tier: heavy ? 3 : tier, combo: hit.combo, n: n, shape: shape, heavy: heavy, weapon: weapon() });
    if (heavy) Sfx.armor();
    return n;
  };

  // ------------------------------------------------------------ とどめ：スローモーションの大爆発 → 総くずれ → 夜明け
  // total = この一撃で返す星（正解のぶん＋総大将がのみこんでいた星＋総くずれ）。friends = 駆け抜ける なかま（id の並び）、before = この一撃の前までに かえした星
  // gate = 自分で解けた問題が足りなかった：大将は 門の中へ にげこむ。夜は まだ明けない（責めない。「門が あと すこし」）
  S.finisher = function (c, hit, total, now, friends, before, gate) {
    var u = F.u, o = origin(), bp = F.bossPos(), gy = F.gy(Tune.heroZ), sp = Tune.special.fin, i, own = hit.n + Tune.genBonus;
    F.heroSwing('sweep', 0);
    if (hit.waza) later(0.3, function () { S.shoot(4); });
    F.bossHit(own, !gate, 0.5);
    if (gate) F.bossFlee(); else F.bossDie();
    var res = F.strike('all', 9999, { delay: 0.02, pw: 1 });       // 残りの敵が全部ひとりでに星になる
    if (res.hit < total - own) F.extraStars(total - own - res.hit, 0.4);
    Fx.slash({ k: 'sweep', d: 0.5, delay: 0.02, x0: o.x, y0: bp.y + 10 * u, x1: -120 * u, y1: bp.y + 10 * u, size: 600, tall: 1.15 });
    Fx.slash({ k: 'ring', ground: true, d: 1.0, delay: 0.05, x: bp.x, y: gy, r0: 60, r1: 1000, flat: 0.36 });
    Fx.slash({ k: 'ring', d: 0.7, delay: 0.05, x: bp.x, y: bp.y, r0: 40, r1: 560, flat: 1 });
    Fx.slash({ k: 'ring', d: 0.9, delay: 0.3, x: bp.x, y: bp.y, r0: 40, r1: 760, flat: 1, a: 0.7 });
    // 総大将がのみこんでいた大きな星が、次々に空へ飛び出す
    for (i = 0; i < 5; i++) Fx.starFly(bp.x + rnd(-30, 30) * u, bp.y, F.W * (0.12 + 0.19 * i), F.hz * rnd(0.12, 0.4), rnd(11, 15), 0.03 + i * 0.05, true);
    // なかまが駆け抜ける
    friends.slice(0, 6).forEach(function (id, j) { F.runner('friend', 1.04 + rnd(0, 0.1), rnd(0.25, 0.95), null, 0.35 + j * 0.12, id); });
    Fx.hitstop(sp.hitstop, now);
    Fx.slow(0.25, sp.hitstop + 850, now);
    Fx.shake(sp.shake);
    Fx.flash(sp.flash);
    later(0.2, function () { Fx.shake(12); Fx.flash(0.12); });
    Fx.lines(0.7);
    Fx.sparks(bp.x, bp.y, u, 44, 1.9, Art.star);
    Fx.shards(bp.x, bp.y, u, 18, 1.6);
    Fx.dust(bp.x, gy, u, 18, 1.8);
    // 数字は、この一撃のぶんではなく合戦の合計が一気に回る（合戦でいちばん大きい数字になる）
    unleash(hit, bp.x, bp.y);
    Fx.text('roll', null, F.W * 0.47, F.H * 0.4, { from: before | 0, to: (before | 0) + total, k: 1.35, d: 1.9 });
    if (gate) { F.dawnT = 0.28; Sfx.finisher(); return total; }
    F.dawnT = 1;
    F.hero.victory = 1;
    F.party = 0.6;
    Sfx.finisher();
    return total;
  };

  // ------------------------------------------------------------ 結果の画面（もらったものは present.js）
  // 全問正解：左の戦場に大きな金の札と、星の雨（told = 見出しが もう言っている：星の雨だけ）
  S.perfect = function (delay, told) {
    later(delay, function () { if (!told) Fx.setBanner(Art.label(ZB.T('resPerfect'), 'bannerGold'), null, 2.2); Fx.sparks(F.W * 0.5, F.H * 0.26, F.u, 40, 1.8, Art.star); Fx.flash(0.12); S.shoot(3); });
  };

  // タイトルのタップの直後に、よく出る文字の絵を先に作っておく（最初の一撃のフレームを長くしない）
  S.warm = function () {
    [['w_swift', 'stampS'], ['w_fast', 'stampA'], ['w_ok0', 'stampB'], ['w_ok1', 'stampB'], ['w_ok2', 'stampB'], ['w_ok3', 'stampB'], ['w_again', 'stampG'], ['charge', 'warn'], ['kuzure', 'bannerGold']].forEach(function (q) { Art.label(ZB.T(q[0]), q[1]); });
  };
})();
