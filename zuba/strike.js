/*
 * ズバッと！ほしがえし — 一撃の演出（docs/spec-zuba.md §3 の時系列表をここで組む）
 *   0.00s  ヒットストップ・白フラッシュ・ゆれ・太鼓と斬撃の音（式のポップは ui.js）
 *   0.03s  三日月形の斬撃が主人公から左へ
 *   0.05〜 当たったモクモクが手前から順に ぺちゃんこ → 斜め上へ（field.js）、スタンプが叩きつけられる
 *   0.20〜 宙で「ぽんっ」と星になって空へ。着くたびに「キラン」（fx.js → game.js）
 *   0.45〜 穴のあいた所に土けむり。後ろの列が詰めてくる（field.js）
 * どの関数も入力を止めない。倒す数（＝かえした星）は game.js / score.js が決めて渡す。ここは絵と音だけで、数を変えない
 * （画面にいる数より多いぶんは、左の画面外から星だけが飛んでくる）。
 * hit = { vr: 見た目のランク 'S'|'A'|'B'|null, n: 倒す数, ms: かかった時間（スタンプ用。無ければ null）, combo: 連続正解,
 *         stamp: { key, n, style, fancy }（score.js の stamp）, tier: 段 0〜3, pw: なめらかな強さ 0〜1 }
 * 技の形は演算で変わる：＋ 横なぎ / − つきぬけ / × 三連斬り / ÷ 地面を割る衝撃波。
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
  function later(sec, fn) { Fx.slash({ k: 'none', d: 0.01, delay: sec, onStart: fn }); }
  // n 体を吹き飛ばす。画面にいる数より多いぶんは、星だけが飛んでくる（返す星の数は、いつも n）
  function blow(shape, n, o) {
    var res = F.strike(shape, n, o);
    if (res.hit < n) F.extraStars(n - res.hit, 0.3);
    return res;
  }

  // ランクのスタンプ（「しんそく！ 1.8びょう」）。主人公の頭の上＝目がテンキーと式を往復する通り道のすぐ横。
  // 言葉と絵は hit.stamp（同じランクが続いた回数で変わる）。ナイスは小さい白い字だけ・時間なし
  var ROT = { stampS: -0.09, stampS2: 0.07, stampS3: -0.05, stampA: -0.04, stampA2: 0.04, stampB: 0 };
  function stamp(hit, k) {
    var st = hit.stamp;
    if (!hit.vr || !st) return;
    var u = F.u, h = F.hero, big = hit.vr === 'S', spr = Art.label(ZB.T(st.key, st.n), st.style);
    k = (k || 1) * Math.min(1, F.W * 0.66 / (spr.w * u));                // 長い言葉は戦場の幅の 2/3 に収める（「+18」や武将にかぶらない）
    var x = h.x * F.W - 64 * u, y = F.gy(h.z) - Tune.heroH * u - 68 * u, half = spr.w * 0.5 * k * u + 8 * u;
    x = Math.max(half, Math.min(x, F.W - half));                          // 右の列（式のパネル）にはみ出さない
    Fx.text('stamp', spr, x, y, {
      sub: hit.ms != null && hit.vr !== 'B' ? Art.label(ZB.sec(hit.ms), 'time') : null, rot: ROT[st.style] || 0, burst: big, k: k, d: big ? 0.95 : hit.vr === 'A' ? 0.8 : 0.6,
      plate: st.style === 'stampS2' || st.style === 'stampS3' ? Art.ribbonS : hit.vr === 'A' ? Art.ribbonA : null,
    });
    if (big) Fx.sparks(x, y, u, st.fancy ? 22 : 10, st.fancy ? 1.4 : 0.9, st.fancy ? Art.star : null);
    if (st.fancy) Fx.slash({ k: 'ring', d: 0.5, x: x, y: y, r0: 30, r1: 240, flat: 0.5, gold: true });
  }
  // 「+18」。倒した数が多いほど大きい
  function plus(n, x, y) {
    var u = F.u, k = n >= 80 ? 1.7 : n >= 50 ? 1.45 : n >= 30 ? 1.2 : 1;
    var right = F.hero.x * F.W - (250 + 50 * k) * u;             // スタンプ（主人公の頭の上）にかからない所まで
    Fx.text('num', Art.label('+' + n, 'num'), Math.max(52 * u * k, Math.min(right, x)), Math.max(F.hz * 0.55, y), { k: k });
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
    if (tier >= 2) {             // 大：しあげを順に変える（輪 / 十文字 / 光の柱）＋集中線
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

  // ------------------------------------------------------------ ふつうの一撃（先陣・大乱戦）
  S.normal = function (c, hit, now) {
    var tier = hit.tier, pw = hit.pw, n = hit.n, shape = S.shapeOf(c.p), u = F.u, v = variant++ % 3, fast = hit.vr === 'S' || hit.vr === 'A';
    var fm = formOf(shape);                        // 武器で、ふり方と飛び方が変わる（数は同じ）
    F.heroSwing(fm[0], v);
    var res = blow(fm[1], n, { pw: pw, k: LAUNCH[tier], tilt: v === 1 ? 1 : v === 2 ? -1 : 0 });
    slashFx(shape, tier, pw, v, res, fast);
    Fx.hitstop(Tune.hitstop[tier], now);
    Fx.shake(Tune.shake[tier]);
    Fx.flash(Tune.flash[tier]);
    Fx.dust(res.cx, res.cy + 34 * u, u, DUST[tier], 1 + 0.4 * pw);
    if (SHARDS[tier] || fast) Fx.shards(res.cx + 30 * u, res.cy, u, Math.max(SHARDS[tier], fast ? 6 : 0));     // たてごと割る（はやい以上）
    // 0.45 秒〜：穴のあいた所に土けむりの輪（そこへ後ろの列が詰めてくる）
    later(0.42, function () { Fx.dust(res.cx - 20 * u, res.cy + 40 * u, u, 4 + tier * 2, 0.8); });
    stamp(hit, 1);
    plus(n, res.cx, res.cy - 40 * u);
    Sfx.strike({ rank: hit.vr || 'B', tier: tier, combo: hit.combo, n: n, shape: shape, fancy: !!(hit.stamp && hit.stamp.fancy), weapon: weapon() });
    Sfx.step();
    return n;
  };

  // 答えを見て打ったときの小突き（3体だけ）。onBoss = 武将が相手（よろいは割れる）
  S.small = function (n, onBoss, last) {
    var u = F.u, o = origin(), res;
    F.heroSwing('sweep', 0);
    if (onBoss && F.boss) { res = F.bossPos(); F.bossHit(n, !!last); res = { near: res.x / F.W, cy: res.y }; }
    else res = blow('sweep', n);
    Fx.slash({ k: 'sweep', d: 0.14, x0: o.x, y0: o.y + 20 * u, x1: res.near * F.W - 20 * u, y1: res.cy, size: 90, tall: 1 });
    Fx.shake(2);
    Sfx.strike({ small: true });
    return n;
  };

  // 総くずれボーナス（前線を押し込みきった）
  S.kuzure = function (n) { blow('sweep', n, { pw: 0.5 }); };

  // ------------------------------------------------------------ 武将への一撃（よろい割り。合戦でいちばん重い）
  S.boss = function (c, hit, now, last) {
    var shape = S.shapeOf(c.p), u = F.u, o = origin(), bp = F.bossPos(), sp = Tune.special.boss, n = hit.n;
    F.heroSwing(formOf(shape)[0], 0);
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
    stamp(hit, 1);
    plus(n, bp.x - 104 * u, bp.y - 8 * u);                               // 武将の左うしろ（頭の上はスタンプが通る）
    Sfx.strike({ rank: hit.vr || 'B', tier: 3, combo: hit.combo, n: n, shape: shape, heavy: true, weapon: weapon() });
    Sfx.armor();
    return n;
  };
  // 武将への一撃に足す、武器ごとの絵（やり＝つらぬく光／大うちわ＝足もとから たつまき）
  function accent(o, bp, k) {
    var u = F.u, wp = weapon();
    if (wp === 'yari') Fx.slash({ k: 'thrust', d: 0.24, delay: 0.02, x0: o.x + 20 * u, y0: bp.y, x1: bp.x - 190 * u * k, size: 96 * k });
    else if (wp === 'uchiwa') Fx.slash({ k: 'twister', d: 0.5, delay: 0.03, x0: bp.x + 30 * u, x1: bp.x - 20 * u, y: F.gy(Tune.heroZ), h: 300 * k, w: 84 * k });
  }

  // 武将をたおした：大きな星になって転がり、後ろの群れをなぎ倒して空へ（返す星は n）
  S.bossDown = function (n) {
    var u = F.u, b = F.boss, bx = b ? b.x * F.W : F.W * 0.5, by = F.gy(Tune.heroZ) - 46 * u;
    F.bossDie();
    F.arena = false;
    var res = F.strike('bowl', n, { delay: 0.1, pw: 0.8 });
    if (res.hit < n) F.extraStars(n - res.hit, 0.5);
    Fx.slash({ k: 'bigstar', d: 0.5, delay: 0.1, x0: bx, y0: by, x1: -70 * u, y1: by, arc: 26, size: 64 });
    Fx.sparks(bx, by - 40 * u, u, 26, 1.6, Art.star);
    Fx.slash({ k: 'ring', d: 0.5, x: bx, y: by - 40 * u, r0: 30, r1: 340, flat: 1 });
    Fx.shake(12);
    Sfx.bossDown();
    Fx.setBanner(Art.label(ZB.T('bossDown'), 'bannerGold'), null, 1.0);
    return n;
  };

  // ------------------------------------------------------------ にげ武将への一撃（ほっかむりが飛ぶ）
  S.nige = function (c, hit, now, win) {
    var shape = S.shapeOf(c.p), u = F.u, o = origin(), bp = F.bossPos(), sp = Tune.special.nige, n = hit.n;
    F.heroSwing(formOf(shape)[0], 0);
    F.bossHit(n, win);
    accent(o, bp, 0.8);
    Fx.slash({ k: 'sweep', d: 0.18, delay: 0.02, x0: o.x, y0: bp.y, x1: bp.x - 60 * u, y1: bp.y, size: 260, tall: 1.15 });
    Fx.slash({ k: 'ring', d: 0.38, delay: 0.03, x: bp.x, y: bp.y, r0: 30, r1: 220, flat: 1, gold: win });
    Fx.hitstop(sp.hitstop, now);
    Fx.shake(sp.shake);
    Fx.flash(sp.flash);
    Fx.dust(bp.x, F.gy(Tune.heroZ), u, 9, 1.2);
    stamp(hit, 1);
    plus(n, bp.x - 90 * u, bp.y - 4 * u);
    Sfx.strike({ rank: hit.vr || 'B', tier: 2, combo: hit.combo, n: n, shape: shape, heavy: true, weapon: weapon() });
    return n;
  };
  // にげ武将に勝った：星になって空へ。旗が上がる（銅・銀・金）。卒業なら なかまになって、主人公のほうへ
  S.nigeDown = function (nakama, flag) {
    var u = F.u, b = F.boss, bx = b ? b.x * F.W : F.W * 0.5, by = F.gy(Tune.heroZ) - 40 * u, slot = F.starSlot(), hx = F.hero.x * F.W - 96 * u;
    F.bossDie();
    Fx.slash({ k: 'bigstar', d: 0.45, delay: 0.06, x0: bx, y0: by, x1: slot.x, y1: slot.y, arc: 60, size: 40 });
    Fx.sparks(bx, by - 30 * u, u, 16, 1.3, Art.star);
    if (nakama) {
      Fx.slash({ k: 'icon', spr: Art.friend, d: 1.5, delay: 0.25, x: hx, y: by - 20 * u, rise: 46, size: 2.3 });
      Fx.sparks(hx, by - 30 * u, u, 14, 1.0);
    } else if (flag > 0) Fx.slash({ k: 'icon', spr: Art.flags[flag], d: 1.4, delay: 0.2, x: hx, y: by - 4 * u, rise: 54, size: 2.1 });
  };
  // まちがえた問題を持って、覆面のモクモクが逃げる（左の門へ）。頭の上に式の札
  S.flee = function (name) {
    var u = F.u, x = Math.max(0.3, Math.min(0.6, F.frontX() + 0.04)), z = 0.78, spr = Art.label(ZB.T('nigeFled', name), 'name');
    F.runner('nige', x, z, Art.label(name, 'sign'));
    Fx.dust(x * F.W, F.gy(z), u, 6, 1.1);
    Fx.text('num', spr, Math.max(spr.w * 0.5 * u + 8 * u, x * F.W - 40 * u), F.gy(z) - 150 * u, { k: 1, d: 1.7 });
  };

  // ------------------------------------------------------------ 流星タイムの1発（画面全体に流星がふりそそぐ）
  S.rush = function (c, hit, now) {
    var u = F.u, i, fx = Math.max(160 * u, F.frontX() * F.W), sp = Tune.special.rush, n = hit.n;
    F.heroSwing('meteor', 0);
    var res = blow('meteor', n, { pw: 0.6 });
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
    if (hit.vr !== 'B') stamp(hit, 0.85);
    plus(n, res.cx, res.cy - 40 * u);
    Sfx.meteor(hit.combo, n);
    return n;
  };

  // ------------------------------------------------------------ 総大将への連撃（後ろの群れごと。step が進むほど大きい）
  // heavy = じっくりの1問（気絶している総大将への、よろい割り）
  S.general = function (c, hit, now, heavy) {
    var tier = Math.max(1, hit.tier), pw = hit.pw, n = hit.n, shape = S.shapeOf(c.p), u = F.u, o = origin(), bp = F.bossPos(), sp = Tune.special.boss;
    var own = heavy ? n : Math.round(n * 0.3), res = { cx: bp.x, cy: bp.y, far: 0 };
    F.heroSwing(formOf(shape)[0], 0);
    F.bossHit(own, false);
    accent(o, bp, heavy ? 1 : 0.8);
    if (!heavy) res = blow('thrust', n - own, { pw: pw });
    Fx.slash({ k: 'sweep', d: 0.22, delay: 0.02, x0: o.x, y0: bp.y + 10 * u, x1: heavy ? bp.x - 80 * u : -60 * u, y1: bp.y + 10 * u, size: heavy ? 360 : 220 + 200 * pw, tall: 1.2 });
    Fx.slash({ k: 'ring', d: 0.36, delay: 0.03, x: bp.x, y: bp.y, r0: 40, r1: heavy ? 320 : 220, flat: 1 });
    Fx.hitstop(heavy ? sp.hitstop : Tune.hitstop[tier] + 20, now);
    if (heavy) Fx.slow(0.4, sp.hitstop + 220, now);
    Fx.shake(heavy ? sp.shake : Tune.shake[tier] + 2);
    Fx.flash(heavy ? sp.flash : Tune.flash[tier]);
    if (heavy || tier >= 2) Fx.lines(0.5);
    Fx.dust(bp.x, F.gy(Tune.heroZ), u, 8, 1.2);
    stamp(hit, 1);
    plus(n, heavy ? bp.x - 120 * u : res.cx, heavy ? bp.y - 8 * u : res.cy - 40 * u);
    Sfx.strike({ rank: hit.vr || 'B', tier: heavy ? 3 : tier, combo: hit.combo, n: n, shape: shape, heavy: heavy, weapon: weapon() });
    if (heavy) Sfx.armor();
    return n;
  };

  // ------------------------------------------------------------ とどめ：スローモーションの大爆発 → 総くずれ → 夜明け
  // total = この一撃で返す星（正解のぶん＋総大将がのみこんでいた星＋総くずれ）。friends = 駆け抜ける なかまの数
  S.finisher = function (c, hit, total, now, friends) {
    var u = F.u, o = origin(), bp = F.bossPos(), gy = F.gy(Tune.heroZ), sp = Tune.special.fin, i, own = hit.n + Tune.genBonus;
    F.heroSwing('sweep', 0);
    F.bossHit(own, true, 0.5);
    F.bossDie();
    F.arena = false; F.dense = false;
    var res = F.strike('all', 9999, { delay: 0.02, pw: 1 });       // 残りの敵が全部ひとりでに星になる
    if (res.hit < total - own) F.extraStars(total - own - res.hit, 0.4);
    Fx.slash({ k: 'sweep', d: 0.5, delay: 0.02, x0: o.x, y0: bp.y + 10 * u, x1: -120 * u, y1: bp.y + 10 * u, size: 600, tall: 1.15 });
    Fx.slash({ k: 'ring', ground: true, d: 1.0, delay: 0.05, x: bp.x, y: gy, r0: 60, r1: 1000, flat: 0.36 });
    Fx.slash({ k: 'ring', d: 0.7, delay: 0.05, x: bp.x, y: bp.y, r0: 40, r1: 560, flat: 1 });
    Fx.slash({ k: 'ring', d: 0.9, delay: 0.3, x: bp.x, y: bp.y, r0: 40, r1: 760, flat: 1, a: 0.7 });
    // 総大将がのみこんでいた大きな星が、次々に空へ飛び出す
    for (i = 0; i < 5; i++) Fx.starFly(bp.x + rnd(-30, 30) * u, bp.y, F.W * (0.12 + 0.19 * i), F.hz * rnd(0.12, 0.4), rnd(11, 15), 0.03 + i * 0.05, true);
    // なかまが駆け抜ける
    for (i = 0; i < (friends | 0); i++) F.runner('friend', 1.04 + rnd(0, 0.1), rnd(0.25, 0.95), null, 0.35 + i * 0.09);
    Fx.hitstop(sp.hitstop, now);
    Fx.slow(0.25, sp.hitstop + 850, now);
    Fx.shake(sp.shake);
    Fx.flash(sp.flash);
    later(0.2, function () { Fx.shake(12); Fx.flash(0.12); });
    Fx.lines(0.7);
    Fx.sparks(bp.x, bp.y, u, 44, 1.9, Art.star);
    Fx.shards(bp.x, bp.y, u, 18, 1.6);
    Fx.dust(bp.x, gy, u, 18, 1.8);
    plus(total, bp.x, bp.y - 110 * u);
    F.dawnT = 1;
    F.hero.victory = 1;
    F.spawning = false;
    F.party = 0.6;
    Sfx.finisher();
    return total;
  };

  // タイトルのタップの直後に、よく出る文字の絵を先に作っておく（最初の一撃のフレームを長くしない）
  S.warm = function () {
    ['rankS', 'rankA', 'rankB', 'rankB2', 'rankB3'].forEach(function (k, i) { Art.label(ZB.T(k), ['stampS', 'stampA', 'stampB', 'stampB', 'stampB'][i]); });
    Art.label(ZB.T('rankS'), 'stampS2'); Art.label(ZB.T('rankA'), 'stampA2');
  };
})();
