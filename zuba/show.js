/*
 * ズバッと！ほしがえし — 大将の見せ場（docs/spec-final3.md 3.4・3.5）。戦場の Canvas の上の絵と動きだけ。数・決まり・入力には関係しない（問題は すぐ出て、いつでも打てる）
 *   強敵の合戦：はじめの 1.5 秒、大王が空から ドスンと出てきて名乗る → 群れの奥（城の前）へ とび下がって、合戦の間 ずっと見えている
 *              → 体力が 半分・のこり1割で 反応する（はねる・ふきだし・あせった顔）→ 総大将の幕で、前へ とびこんでくる
 *   負けたとき：門が ドンと閉まり、大将が門の前で「まだまだだな！」と笑う（1.2 秒。ばかにした顔・こわい顔にしない）。門と大将は 結果の画面にも のこる
 *   なおし（KG.Naoshi）：同じ合戦の絵のまま。1問 直すごとに 主人公が斬って、門に ひびが入り、さいごの1問で割れて、大将が星になる
 *              （取った合戦の なおしでは、逃げた にげモクが ならんでいて、1問ごとに1人ずつ 星にもどす）
 * 状態は S.lord（奥の大王）・S.gen（門の前の大将）・S.gate（門）・S.foes（なおしの相手）。描くのは S.back（群れの奥）・S.front（群れの手前）・S.over（いちばん手前＝名乗る大王）を render.js が呼ぶ。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Tune = ZB.Tune, Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, T = Art.tools, INK = ZB.Ink, Sfx = ZB.Sfx;
  var S = (ZB.Show = {});
  var FRONT = { x: 0.35, z: 0.74, size: 262 }, REAR = { x: 0.185, z: -0.03, size: 138 };      // 名乗るときの場所と、奥で見ている場所（x 0〜1・z 奥行き・u の大きさ）
  var DROP = 0.3, LEAP = 0.46;
  S.lord = S.gen = S.gate = S.foes = null;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function label(key, style, a, b) { return Art.label(ZB.T(key, a, b), style || 'sign'); }
  // ふきだし。(x, y) = 頭の上（px）。k = 大きさ
  function say(text, x, y, d, k, delay) { if (text) Fx.slash({ k: 'bubble', d: d || 1.5, delay: delay || 0, x: x, y: y, spr: Art.label(text, 'sign'), size: k || 1.5 }); }
  S.reset = function () { S.lord = S.gen = S.gate = S.foes = null; };

  // ------------------------------------------------------------ 強敵の大王
  // look = 見た目の名前（'lord_kusa'）、line = 名乗りのせりふ
  S.lordIn = function (look, line) {
    S.lord = { look: look, art: Art.makeBoss('gen', '★', 0, look), st: 'in', t: 0, x: FRONT.x, z: FRONT.z, size: FRONT.size, hop: F.H, sq: 0, mood: '', land: false, line: line, pulse: 0, ph: Math.random() * 6, a: 1 };
  };
  function lordHead(L) { return { x: L.x * F.W, y: F.gy(L.z) - L.hop - L.size * F.u * 1.16 }; }
  // 体力が へった：'half' 半分 ／ 'low' のこり1割。いまいる所（奥か、前に出ている総大将）が はねて ひとこと
  S.react = function (when) {
    var L = S.lord, b = F.boss, u = F.u, p, low = when === 'low', line = ZB.T(low ? 'strongLow' : 'strongHalf');
    if (b && b.kind === 'gen' && b.dying < 0) {
      if (!b.stun) { b.pulse = 1; b.charge = low ? 0 : 0.8; }
      say(line, b.x * F.W, F.gy(b.z) - b.size * u * 1.1, 1.7, 1.7);
      Fx.shake(low ? 6 : 10); Fx.dust(b.x * F.W, F.gy(b.z), u, 12, 1.5);
    } else if (L && L.st !== 'in') {
      L.pulse = 1.5; if (low) L.mood = 'worry';
      p = lordHead(L); say(line, p.x + 26 * u, Math.max(p.y - 18 * u, 118 * u), 1.7, 1.7);
      Fx.slash({ k: 'ring', d: 0.6, x: p.x, y: F.gy(L.z) - 60 * u, r0: 30, r1: 330, flat: 1, gold: !low });
      Fx.shake(low ? 6 : 10);
    }
    if (L && low) L.mood = 'worry';
    Sfx.lordReact(low);
  };
  // 総大将の幕：奥から とび上がって いなくなる → 前に 空から とびこんでくる（F.boss.drop。field.js）
  S.lordOut = function () { var L = S.lord; if (L && L.st !== 'out') { L.st = 'out'; L.t = 0; } };
  function stepLord(L, dt) {
    var u = F.u, k, e, b = F.boss;
    L.t += dt; L.pulse = Math.max(0, L.pulse - dt);
    L.sq = Math.max(0, L.sq - dt * 4);
    if (L.st === 'in') {
      k = clamp(L.t / DROP, 0, 1);
      L.hop = (F.gy(L.z) + 60 * u) * (1 - k * k);
      if (k >= 1 && !L.land) {                     // ドスン！
        L.land = true; L.sq = 1; Fx.shake(17); Fx.flash(0.12); Fx.dust(L.x * F.W, F.gy(L.z), u, 26, 2); F.startle(1);
        Fx.slash({ k: 'ring', ground: true, d: 0.6, x: L.x * F.W, y: F.gy(L.z), r0: 70, r1: 620, flat: 0.32, gold: true });
        Fx.slash({ k: 'ring', ground: true, d: 0.8, delay: 0.1, x: L.x * F.W, y: F.gy(L.z), r0: 50, r1: 460, flat: 0.32 });
        F.heroRecoil();
        say(L.line, L.x * F.W + 176 * u, F.gy(L.z) - L.size * u * 1.04, Tune.strong.inMs / 1000 - DROP + 0.1, 1.9, 0.18);
        Sfx.lordLand();
      }
      if (L.t >= Tune.strong.inMs / 1000) { L.st = 'leap'; L.t = 0; Fx.dust(L.x * F.W, F.gy(L.z), u, 12, 1.4); }
    } else if (L.st === 'leap') {                  // 奥へ とび下がる
      k = clamp(L.t / LEAP, 0, 1); e = k * k * (3 - 2 * k);
      L.x = lerp(FRONT.x, REAR.x, e); L.z = lerp(FRONT.z, REAR.z, e); L.size = lerp(FRONT.size, REAR.size, e); L.hop = Math.sin(k * Math.PI) * 150 * u;
      if (k >= 1) { L.st = 'rear'; L.t = 0; L.hop = 0; L.sq = 0.7; Fx.dust(L.x * F.W, F.gy(L.z), u, 6, 1); }
    } else if (L.st === 'rear') {                  // 奥で見ている：ゆっくり ゆれて、ときどき どんと足ぶみ。反応したら 2回はねる
      L.hop = L.pulse > 0 ? Math.abs(Math.sin(L.pulse * 9.4)) * 44 * u : Math.max(0, Math.sin(L.t * 1.1 + L.ph) - 0.94) * 260 * u;
      if (b && b.kind === 'gen' && b.dying < 0) { L.st = 'hid'; L.a = 0; } else if (ZB.Game.X.B && ZB.Game.X.B.phase === 'fin' && ZB.Game.X.B.won) S.lordOut();      // 勝ったのに 奥に のこらない
    } else if (L.st === 'out') { L.hop += dt * 1500 * u; if (L.t > 0.5) { L.st = 'hid'; L.a = 0; } }
    else if (L.st === 'hid' && !b && ZB.Game.X.B && ZB.Game.X.B.phase !== 'gen' && ZB.Game.X.B.phase !== 'fin') { L.st = 'rear'; L.a = 1; L.hop = 0; L.t = 0; }      // さいごの しょうぶ に出たあと、もとの幕へ
  }

  // ------------------------------------------------------------ 大将の絵（体・顔・よろい）
  function aura(ctx, t, x, y, k) {                 // 強敵の むらさきの ほのお
    for (var i = 0; i < 9; i++) {
      var ap = (t * (0.7 + 0.11 * (i % 3)) + i * 0.29) % 1, ax = (i / 8 - 0.5) * 214 * k;
      ctx.globalAlpha = Math.sin(ap * Math.PI) * 0.9; Art.putX(ctx, Art.flameV, x + ax + Math.sin(t * 6 + i) * 5 * k, y - (10 + 60 * (1 - Math.abs(i / 4 - 1))) * k - ap * 120 * k, (i % 2 ? -1 : 1) * k * (2.1 - 0.7 * ap), k * (2.6 - 0.8 * ap));
    }
    ctx.globalAlpha = 1;
  }
  S.aura = aura;
  function figure(ctx, art, mood, x, y, kx, ky, rot) {
    var i;
    ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot);
    Art.putX(ctx, art.base, 0, 0, kx, ky);
    if (mood === 'ko') Art.putX(ctx, art.ko, 0, 0, kx, ky); else if (mood) Art.putX(ctx, Art.moodOf('gen', art.look, mood), 0, 0, kx, ky);
    for (i = 0; i < art.plates.length; i++) Art.putX(ctx, art.plates[i], 0, 0, kx, ky);
    ctx.restore();
  }
  function drawLord(ctx, L, t) {
    var u = F.u, k = L.size * u / 220, x = L.x * F.W, gy = F.gy(L.z), y = gy - L.hop, sq = 0.2 * L.sq;
    if (L.a <= 0) return;
    if (L.st === 'in' && !L.land) { ctx.globalAlpha = 0.4; ctx.fillStyle = '#12123c'; ctx.beginPath(); ctx.ellipse(x, gy, 110 * k, 18 * k, 0, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1; }
    aura(ctx, t, x, y, k);
    Art.put(ctx, Art.bannerOf('gen', '★', 0), x - 70 * k, y - 26 * k + Math.sin(t * 3) * 2 * u, k);
    figure(ctx, L.art, L.mood, x + (L.mood === 'worry' ? Math.sin(t * 38) * 1.4 * u : 0), y, k * (1 + sq + 0.012 * Math.sin(t * 2.6)), k * (1 - sq + 0.018 * Math.sin(t * 2.6)), L.st === 'rear' ? Math.sin(t * 1.3) * 0.02 : 0);
    if (L.pulse > 0.2 && L.mood !== 'worry') Art.put(ctx, Art.anger, x + 62 * k, y - 176 * k, k * (1.7 + 0.2 * Math.sin(t * 13)));
  }

  // ------------------------------------------------------------ 門
  var frame = null, door = null;
  function pics() {                                // 門のわく（石の柱・かわら屋根）と、とびら（340×250。まん中の下が基準）
    if (frame) return;
    frame = T.sprite(380, 330, 190, 318, function (g) {
      var i;
      T.ell(g, 190, 318, 176, 11, 'rgba(22,24,72,0.32)');
      [[34, 96], [296, 96]].forEach(function (q) { T.rrect(g, q[0], q[1], 50, 220, 7); T.fillStroke(g, '#8a90b8', INK, 7); g.fill(); g.fillStyle = '#a8aed2'; g.fillRect(q[0] + 5, q[1] + 6, 13, 208); g.strokeStyle = 'rgba(27,32,80,0.45)'; g.lineWidth = 3; for (i = 0; i < 4; i++) { g.beginPath(); g.moveTo(q[0] + 3, q[1] + 48 + i * 44); g.lineTo(q[0] + 47, q[1] + 48 + i * 44); g.stroke(); } });
      T.rrect(g, 20, 74, 340, 34, 7); T.fillStroke(g, '#a5302e', INK, 7); g.fill(); g.fillStyle = '#c9504a'; g.fillRect(27, 80, 326, 7);
      g.beginPath(); g.moveTo(4, 76); g.quadraticCurveTo(46, 60, 66, 18); g.lineTo(314, 18); g.quadraticCurveTo(334, 60, 376, 76); g.closePath(); T.fillStroke(g, '#2f3a80', INK, 8); g.fill();
      g.save(); g.clip(); g.fillStyle = '#4a58ac'; g.fillRect(0, 14, 380, 17); g.strokeStyle = '#1f2766'; g.lineWidth = 5; for (i = 0; i < 13; i++) { g.beginPath(); g.moveTo(78 + i * 18.6, 18); g.lineTo(18 + i * 28.6, 78); g.stroke(); } g.restore();
      T.rrect(g, 56, 8, 268, 17, 8); T.fillStroke(g, '#ffc93c', INK, 6); g.fill();
      T.starPath(g, 190, 52, 23, 10); T.fillStroke(g, '#ffd84a', INK, 6); g.fill();
    });
    door = T.sprite(222, 214, 111, 210, function (g) {
      var i;
      T.rrect(g, 5, 5, 212, 206, 5); T.fillStroke(g, '#a8643a', INK, 7); g.fill();
      for (i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#9a5830' : '#b8744a'; g.fillRect(9 + i * 34, 9, 34, 198); g.fillStyle = 'rgba(27,32,80,0.4)'; g.fillRect(9 + i * 34, 9, 3, 198); }
      [38, 160].forEach(function (y) { T.rrect(g, 6, y, 210, 19, 3); T.fillStroke(g, '#4a5290', INK, 5); g.fill(); for (i = 0; i < 6; i++) { T.disc(g, 25 + i * 34, y + 9.5, 5.6, INK); T.disc(g, 25 + i * 34, y + 9.5, 3.6, '#ffc93c'); } });
      g.fillStyle = INK; g.fillRect(108.6, 8, 5, 200);
      T.rrect(g, 34, 94, 154, 30, 7); T.fillStroke(g, '#c4823c', INK, 6); g.fill(); g.fillStyle = '#e4a860'; g.fillRect(41, 99, 140, 6);      // かんぬき
      [58, 164].forEach(function (x) { T.rrect(g, x - 9, 86, 18, 46, 4); T.fillStroke(g, '#4a5290', INK, 5); g.fill(); });
    });
  }
  // ひび：1問ぶんずつ ふえる（とびらの中の点。左上 0,0）
  var CRACK = [[111, 16, 92, 44, 118, 66, 98, 92], [36, 206, 60, 170, 40, 142, 72, 116, 58, 84], [190, 26, 164, 58, 186, 90, 150, 112, 170, 146], [111, 206, 128, 176, 104, 152, 138, 128, 120, 104, 148, 78], [18, 60, 52, 70, 74, 46, 104, 74, 134, 50, 168, 72, 204, 56]];
  function drawGate(ctx, G, t) {
    var u = F.u, k = 0.86 * u, x = G.x * F.W + (G.shake > 0 ? Math.sin(t * 70) * 7 * u * G.shake : 0), y = F.gy(G.z) - G.hop, i, j, c, n, q, a;
    pics();
    if (G.open) {                                  // 割れた：中から 光
      ctx.globalAlpha = 0.55; ctx.save(); ctx.translate(x, y - 96 * k); ctx.rotate(t * 0.3); ctx.drawImage(Art.rays.c, -230 * k, -230 * k, 460 * k, 460 * k); ctx.restore(); ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff3a0'; ctx.fillRect(x - 106 * k, y - 206 * k, 212 * k, 204 * k); Art.put(ctx, Art.glow, x, y - 96 * k, 4.6 * k);
    } else Art.put(ctx, door, x, y, k);
    if (!G.open && G.crack > 0) {
      ctx.save(); ctx.translate(x - 111 * k, y - 210 * k); ctx.scale(k, k); ctx.lineCap = 'round'; ctx.lineJoin = 'miter';
      ctx.beginPath();
      for (i = 0; i < G.crack && i < CRACK.length; i++) { c = CRACK[i]; n = i === G.crack - 1 ? Math.max(2, Math.ceil(c.length / 2 * clamp(G.crackT / 0.16, 0, 1))) : c.length / 2; ctx.moveTo(c[0], c[1]); for (j = 1; j < n; j++) ctx.lineTo(c[j * 2], c[j * 2 + 1]); }
      ctx.strokeStyle = INK; ctx.lineWidth = 13; ctx.stroke(); ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 6.4; ctx.stroke(); ctx.strokeStyle = '#fffbe0'; ctx.lineWidth = 2.6; ctx.stroke();
      ctx.restore();
      a = Math.max(0, 1 - G.crackT / 0.3); if (a > 0) { ctx.globalAlpha = a; Art.put(ctx, Art.glow, x, y - 110 * k, 5 * k); ctx.globalAlpha = 1; }
    }
    Art.put(ctx, frame, x, y, k);
    if (G.lit >= 0 && !G.open) for (i = 0; i < G.of; i++) {      // なおしの間：はりの上に 星が n こ。1問 直すごとに ともる（あと何問か）
      a = G.of > 1 ? (i / (G.of - 1) - 0.5) * Math.min(276, 64 * (G.of - 1)) : 0; c = i < G.lit; n = c && i === G.lit - 1 ? 1 + 0.9 * Math.max(0, 1 - G.crackT / 0.3) : 1;
      if (c) { ctx.globalAlpha = 0.8; Art.put(ctx, Art.glow, x + a * k, y - 227 * k, 1.5 * k * n); ctx.globalAlpha = 1; }
      T.starPath(ctx, x + a * k, y - 226 * k, 25 * k * n, 11 * k * n); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 8 * k; ctx.stroke(); ctx.fillStyle = c ? '#ffd84a' : '#4a3a6a'; ctx.fill();
    }
    if (G.open) {                                  // とった しるし：屋根に その子の旗
      a = clamp((G.t - 0.5) / 0.25, 0, 1);
      if (a > 0) { ctx.save(); ctx.translate(x + 74 * k, y - 306 * k); ctx.scale(k * a, k * a); T.line(ctx, 0, 4, 0, -92, INK, 11); T.line(ctx, 0, 4, 0, -92, '#ffc93c', 5); ctx.beginPath(); ctx.moveTo(3, -90); for (i = 0; i <= 5; i++) ctx.lineTo(3 + i * 14, -90 + Math.sin(t * 5 - i) * 3); for (i = 5; i >= 0; i--) ctx.lineTo(3 + i * 14, -42 + Math.sin(t * 5 - i) * 3); ctx.closePath(); ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.stroke(); ctx.fillStyle = Art.color.main; ctx.fill(); Art.put(ctx, Art.star, 37, -66, 0.72); ctx.restore(); }
    }
    for (i = 0; i < G.bits.length; i++) {          // とびらの破片
      q = G.bits[i]; if (q.y > F.H + 90 * u) continue;
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.r); ctx.scale(q.s, q.s);
      ctx.beginPath(); q.p.forEach(function (v, m) { if (m % 2) return; if (m) ctx.lineTo(v, q.p[m + 1]); else ctx.moveTo(v, q.p[m + 1]); }); ctx.closePath(); ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = q.c; ctx.fill();
      ctx.restore();
    }
  }
  function stepGate(G, dt) {
    var u = F.u, k, i, q;
    G.t += dt; G.crackT += dt; G.shake = Math.max(0, G.shake - dt * 3);
    if (!G.land && G.t >= 0) { k = clamp(G.t / 0.24, 0, 1); G.hop = F.gy(G.z) * (1 - k * k); if (k >= 1) { G.land = true; G.hop = 0; Fx.shake(13); Fx.dust(G.x * F.W - 110 * u, F.gy(G.z), u, 9, 1.6); Fx.dust(G.x * F.W + 110 * u, F.gy(G.z), u, 9, 1.6); F.startle(1); Sfx.gateDown(); } }
    for (i = 0; i < G.bits.length; i++) { q = G.bits[i]; q.vy += 1500 * u * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.r += q.vr * dt; }
  }
  // z を手前にしすぎない：下に「なおし」の紙や札が出ても、とびらが見える所
  var GX = 0.215, GZ = 0.36, NX = 0.475;
  function gateOf(delay) { return { x: GX, z: GZ, t: -(delay || 0), hop: 9999, land: false, crack: 0, crackT: 9, of: 5, lit: -1, shake: 0, open: false, bits: [] }; }
  function genOf(look, delay, strong) { return { look: look, art: Art.makeBoss('gen', '★', 0, look), x: NX, z: GZ + 0.03, size: 188, t: -(delay || 0), hop: 0, sq: 0, mood: 'laugh', land: false, strong: !!strong, flinch: 0, fly: -1, r: 0, a: 1 }; }

  // 負けたとき。o = { look, strong, delay: 何秒後に門が落ちるか, line: せりふ }
  S.taunt = function (o) {
    var d = o.delay || 0;
    S.lord = null; if (ZB.Rules) ZB.Rules.reset();      // 国の決まりの もの（竹・船・雪玉）は かたづける：大将の顔に かさならない
    S.gate = gateOf(d); S.gen = genOf(o.look, d + 0.26, o.strong); S.gen.line = o.line; S.gen.quiet = false;
  };
  // 門と大将を、はじめから立たせる（なおしを 開き直した・開発用）
  S.stand = function (look, strong) { S.gate = gateOf(0); S.gate.land = true; S.gate.hop = 0; S.gate.t = 9; S.gen = genOf(look, 0, strong); S.gen.land = true; S.gen.t = 9; S.gen.quiet = true; };
  function stepGen(N, dt) {
    var u = F.u, k;
    N.t += dt; N.sq = Math.max(0, N.sq - dt * 4); N.flinch = Math.max(0, N.flinch - dt * 2.6);
    if (N.t < 0) return;
    if (N.fly >= 0) {                              // 目を回して 空へ → 星になる
      N.fly += dt; k = clamp(N.fly / 0.75, 0, 1); N.mood = 'ko'; N.r -= dt * 13;
      N.fx = lerp(N.x, 0.24, k); N.hop = (F.gy(N.z) - F.hz * 0.26) * (1 - (1 - k) * (1 - k));
      if (Math.random() < dt * 40) Fx.sparks(N.fx * F.W, F.gy(N.z) - N.hop, u, 1, 0.5, Art.star);
      if (k >= 1 && N.a > 0) { N.a = 0; Fx.slash({ k: 'ring', d: 0.5, x: N.fx * F.W, y: F.hz * 0.26, r0: 10, r1: 230, flat: 1, gold: true }); Fx.sparks(N.fx * F.W, F.hz * 0.26, u, 26, 1.4, Art.star); F.landStar({ x1: N.fx * F.W, y1: F.hz * 0.26, size: 18, big: true }); Sfx.starLand(); }
      return;
    }
    if (!N.land) {                                 // 門の前に とびおりる
      k = clamp(N.t / 0.26, 0, 1); N.hop = 300 * u * (1 - k * k);
      if (k >= 1) { N.land = true; N.hop = 0; N.sq = 1; Fx.dust(N.x * F.W, F.gy(N.z), u, 10, 1.4); Fx.shake(6); if (!N.quiet) { /* とどめの合計の数字と せりふを重ねない */ Fx.texts.forEach(function (x) { if (x.kind === 'roll') x.t = Math.max(x.t, x.d); }); say(N.line, N.x * F.W + 26 * u, F.gy(N.z) - N.size * u * 1.17, 1.75, 1.9, 0.1); Sfx.taunt(); } }
    } else N.hop = N.mood === 'laugh' && N.t < 2.1 ? Math.abs(Math.sin(N.t * 11)) * 12 * u : 0;      // 「わっはっは」と おなかを ゆらす
  }
  function drawGen(ctx, N, t) {
    var u = F.u, k = N.size * u / 220, x = (N.fly >= 0 ? N.fx : N.x) * F.W, gy = F.gy(N.z), y = gy - N.hop, s, sq = 0.16 * N.sq;
    if (N.t < 0 || N.a <= 0) return;
    if (N.fly >= 0) { s = k * (1 - 0.72 * clamp(N.fly / 0.75, 0, 1)); ctx.save(); ctx.translate(x, y - 100 * s); ctx.rotate(N.r); figure(ctx, N.art, 'ko', 0, 100 * s, s, s, 0); ctx.restore(); return; }
    if (N.strong) aura(ctx, t, x, y, k);
    x += N.flinch * -26 * u + (N.flinch > 0 ? Math.sin(t * 50) * 4 * u * N.flinch : 0);
    figure(ctx, N.art, N.flinch > 0.35 ? 'worry' : N.mood, x, y, k * (1 + sq), k * (1 - sq), N.mood === 'laugh' && N.t < 2.1 ? -0.07 + 0.03 * Math.sin(N.t * 11) : -0.12 * N.flinch);
    if (N.flinch > 0.6) { ctx.globalAlpha = (N.flinch - 0.6) * 1.6; Art.put(ctx, Art.glowW, x, y - 100 * k, k * 5); ctx.globalAlpha = 1; }
  }

  // ------------------------------------------------------------ なおし
  var hits = 0;
  // gate = 門の合戦（「なおして とる！」）か。list = 直す問題（shared/naoshi.js の items）。gate でなければ、その計算を持って逃げる にげモクが ならぶ
  S.naoIn = function (gate, look, strong, list) {
    var i, n = Math.min(5, list.length);
    hits = 0; if (ZB.Rules) ZB.Rules.reset(); F.hero.victory = 0; F.runners.length = 0; F.party = 0;
    if (gate) { if (!S.gate || !S.gen || S.gate.open) S.stand(look, strong); S.gate.of = n; S.gate.crack = 0; S.gate.lit = 0; S.gen.mood = ''; S.foes = null; } else {
      S.gate = S.gen = null; S.foes = [];
      for (i = 0; i < n; i++) S.foes.push({ key: list[i].key, id: ZB.Foes.of(list[i].problem.skill), x: 0.12 + (n > 1 ? 0.44 / (n - 1) * i : 0.24), z: i % 2 ? 0.62 : 0.34, t: -0.12 * i, st: 0, ph: i * 1.7 });
    }
  };
  // 1問 直せた：主人公が斬る。戻り値 true ＝ さいごの1問（割れた）
  S.naoHit = function (key, solved, of) {
    var u = F.u, h = F.hero, o = { x: h.x * F.W - 40 * u, y: F.gy(h.z) - 62 * u }, G = S.gate, N = S.gen, i, q, tx, ty, all = solved >= of;
    F.heroSwing(hits++ % 2 ? 'thrust' : 'sweep', hits % 3); F.heroCharge(0);
    if (G) {
      tx = N.x * F.W; ty = F.gy(N.z) - 90 * u;
      Fx.slash({ k: 'sweep', d: 0.24, delay: 0.02, x0: o.x, y0: ty, x1: G.x * F.W - 40 * u, y1: ty - 20 * u, size: all ? 420 : 300, tall: 1.2 });
      later(0.09, function () {
        G.lit = solved; G.crack = Math.min(CRACK.length, Math.max(1, Math.round(solved / Math.max(1, of) * CRACK.length))); G.crackT = 0; G.shake = 1; N.flinch = 1; if (solved >= of / 2) N.mood = 'worry';
        Fx.shake(all ? 18 : 11); Fx.shards(G.x * F.W, F.gy(G.z) - 110 * u, u, 12, 1.4); Fx.sparks(G.x * F.W, F.gy(G.z) - 110 * u, u, 12, 1.2);
        if (all) breakGate(); else Sfx.gateCrack(solved);
      });
    } else if (S.foes) {
      for (i = 0; i < S.foes.length; i++) if (S.foes[i].key === key && !S.foes[i].st) { q = S.foes[i]; break; }
      if (!q) for (i = 0; i < S.foes.length; i++) if (!S.foes[i].st) { q = S.foes[i]; break; }
      if (!q) return all;
      tx = q.x * F.W; ty = F.gy(q.z) - 50 * u;
      Fx.slash({ k: 'sweep', d: 0.22, delay: 0.02, x0: o.x, y0: o.y, x1: tx - 40 * u, y1: ty, size: 260, tall: 1.1 });
      q.st = 1; q.t = -0.1;
      later(0.1, function () { Fx.shake(8); Fx.pop(tx, ty, u, true); Fx.sparks(tx, ty, u, 16, 1.4, Art.star); Fx.slash({ k: 'ring', d: 0.4, x: tx, y: ty, r0: 20, r1: 220, flat: 1, gold: true }); F.extraStars(6, 0.1); });
    }
    return all;
  };
  function later(sec, fn) { Fx.slash({ k: 'none', d: 0.01, delay: sec, onStart: fn }); }
  S.naoMiss = function () { F.heroRecoil(); if (S.gen) S.gen.sq = 0.6; };
  function breakGate() {
    var G = S.gate, N = S.gen, u = F.u, k = 0.86 * u, x = G.x * F.W, y = F.gy(G.z), i, a, cx, cy, w, h;
    G.open = true; G.t = 0; G.crack = 0;
    for (i = 0; i < 12; i++) {                     // とびらが 12まいの板に
      cx = (i % 4 - 1.5) * 52; cy = -34 - Math.floor(i / 4) * 68; w = 20 + (i * 7) % 12; h = 26 + (i * 11) % 14; a = 0.3 * ((i * 5) % 7 - 3) / 3;
      G.bits.push({ x: x + cx * k, y: y + cy * k, vx: (cx * 5 + 260 + (i * 97) % 220) * u, vy: -(420 + (i * 131) % 420) * u, r: a, vr: ((i * 5) % 9 - 4) * 2.4, s: k, c: i % 3 ? '#a8643a' : i % 2 ? '#c4823c' : '#8a4e2a', p: [-w, -h, w * 0.7, -h * 0.9, w, h * 0.6, w * 0.2, h, -w * 0.8, h * 0.8] });
    }
    N.fly = 0; N.fx = N.x; N.flinch = 0;
    Fx.flash(0.2); Fx.lines(0.7); Fx.shake(20);
    Fx.sparks(x, y - 100 * k, u, 40, 2, Art.star); Fx.shards(x, y - 100 * k, u, 26, 1.8); Fx.dust(x, y, u, 20, 2);
    Fx.slash({ k: 'ring', d: 0.7, x: x, y: y - 100 * k, r0: 40, r1: 700, flat: 1, gold: true });
    for (i = 0; i < 5; i++) Fx.slash({ k: 'pillar', d: 0.55, delay: 0.05 * i, x: x + (i - 2) * 58 * u, y: y, h: 420, w: 28 });
    F.extraStars(30, 0.4); F.dawnT = 1; F.party = 0.4; F.hero.victory = 1; ZB.Strike.shoot(4);
    Sfx.gateBreak();
  }
  // なおしが終わった。all = ぜんぶ 直した。門は 割れたまま（旗つき）で結果へ。のこっているなら、門と大将も そのまま立っている
  S.naoOut = function (won) { S.foes = null; if (S.gate) S.gate.lit = -1; F.heroCharge(0); if (S.gen && S.gen.fly < 0) S.gen.mood = ''; if (won) { F.hero.victory = 1; if (!S.gate) F.party = 0.6; } };
  function drawFoes(ctx, t) {
    var i, q, u = F.u, k, x, y, a;
    for (i = 0; i < S.foes.length; i++) {
      q = S.foes[i]; x = q.x * F.W; y = F.gy(q.z); k = 128 * F.sc(q.z) * u / 220;
      if (q.st) { if (q.t < 0) { Art.put(ctx, Art.foe(q.id, 'ko'), x, y, k); continue; } a = clamp(1 - (q.t - 0.6) / 0.5, 0, 1); if (a <= 0) continue; ctx.globalAlpha = a; Art.put(ctx, Art.glow, x, y - 40 * u - q.t * 110 * u, 3.4 * u); Art.put(ctx, Art.foe(q.id, 'joy'), x, y - q.t * 110 * u - Math.abs(Math.sin(q.t * 9)) * 10 * u, k); ctx.globalAlpha = 1; continue; }
      if (q.t < 0) continue;
      Art.put(ctx, Art.foe(q.id, 'iji'), x + Math.sin(t * 2 + q.ph) * 4 * u, y - Math.max(0, 1 - q.t / 0.3) * 200 * u - Math.abs(Math.sin(t * 3.4 + q.ph)) * 6 * u, k);
    }
  }

  // ------------------------------------------------------------ 毎フレーム（field.js の F.update・render.js の R.draw から）
  S.update = function (dt) {
    var i;
    if (S.lord) stepLord(S.lord, dt);
    if (S.gate) stepGate(S.gate, dt);
    if (S.gen) stepGen(S.gen, dt);
    if (S.foes) for (i = 0; i < S.foes.length; i++) S.foes[i].t += dt;
  };
  S.back = function (ctx, t) { if (S.lord && S.lord.st === 'rear') drawLord(ctx, S.lord, t); if (S.gate && S.gate.t >= 0) drawGate(ctx, S.gate, t); };
  S.over = function (ctx, t) { if (S.lord && S.lord.st !== 'rear' && S.lord.st !== 'hid') drawLord(ctx, S.lord, t); };
  S.front = function (ctx, t) { if (S.gen) drawGen(ctx, S.gen, t); if (S.foes) drawFoes(ctx, t); };
  S.standing = function () { return !!S.gate && !S.gate.open; };      // 門が閉まっている（結果の画面の ならべ方に使う）
  S.warm = function () { pics(); };
})();
