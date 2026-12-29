/*
 * ほしのぼり — 考えている間に となりへ遊びに来る生き物の絵（12種類。art.js の部品と artchara.js の顔を使う）。空ごとに ちがう子が来る。
 * 図鑑の なかま（collect.js の ZOO）とは べつの子たち：会う前から図鑑の中身を見せてしまわないため。来る・帰るの決まりは guest.js。
 *
 *   NB.GuestArt.IDS / NB.GuestArt.draw(g, id, x, y, k, q)
 *     (x, y) ＝ 足もとの まん中、k ＝ 倍率（1 ＝ 高さ 90px くらい）、右を向いて、となりの子を見る（向きを変えるときは、呼ぶほうで g.scale(-1, 1)）
 *     q ＝ { t（秒）, flap（はねの はやさの倍。1）, look（式を見ている 0/1）, joy（よろこぶ 0/1）, wave（手をふる 0〜1）, nap（うとうと 0/1）, oh（びっくり 0/1） }
 *   毎フレーム線から描く（1度に1ぴきだけ。動く部品が多いので、控えの絵にはしない）
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var Art = NB.Art, H = Art._, ell = H.ell, rrect = H.rrect, starPath = H.starPath, lin = H.lin, INK = Art.INK, PI = Math.PI, TAU = PI * 2, sin = Math.sin;

  function E(x, y, rx, ry, rot) { return function (g) { ell(g, x, y, rx, ry, rot); }; }
  function P(fill, path) { return { fill: fill, path: path }; }
  function fill(g, c, path) { g.fillStyle = c; path(g); g.fill(); }
  function poly(pts) { return function (g) { g.beginPath(); for (var i = 0; i < pts.length; i++) if (i) g.lineTo(pts[i][0], pts[i][1]); else g.moveTo(pts[i][0], pts[i][1]); g.closePath(); }; }
  function limb(g, x0, y0, cx, cy, x1, y1, w, col) {
    g.lineCap = 'round';
    [[INK, w + 5], [col, w]].forEach(function (s) { g.strokeStyle = s[0]; g.lineWidth = s[1]; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke(); });
  }
  function face(g, x, y, s, q, o) {
    o = o || {};
    var e = q.nap ? 'shut' : q.joy ? 'happy' : q.oh ? 'wide' : (q.t % 3.7 < 0.13) ? 'shut' : q.look ? 'look' : 'open';
    Art.drawFace(g, x, y, s, { eyes: e, mouth: o.mouth || (q.oh ? 'o' : q.joy ? 'open' : 'smile'), cheek: o.cheek || 'rgba(255,140,170,0.6)', gap: o.gap || 9.5, mouthY: o.mouthY });
  }
  // はね・手の動き：−1〜1
  function flap(q, sp) { return sin(q.t * (sp || 11) * (q.flap || 1)); }

  var G = {
    // カナリア：まるい きいろの小鳥。つばさを ぱたぱた
    kotori: function (g, q) {
      var f = flap(q, 14), w = q.wave;
      H.outlined(g, [P('#ffb52e', function (g) { g.beginPath(); g.moveTo(-20, -24); g.quadraticCurveTo(-40, -30, -46, -20); g.quadraticCurveTo(-38, -16, -44, -8); g.quadraticCurveTo(-30, -8, -18, -16); g.closePath(); }),
        P('#ffd94f', E(0, -30, 28, 26)), P('#ffd94f', function (g) { g.beginPath(); g.moveTo(-6, -53); g.quadraticCurveTo(-13, -70, -1, -68); g.quadraticCurveTo(1, -76, 9, -68); g.quadraticCurveTo(8, -58, 5, -53); g.closePath(); })], 2.6);
      fill(g, '#fff6cf', E(4, -21, 18, 15));
      face(g, 5, -37, 0.95, q, { gap: 10, mouth: 'none' });
      g.fillStyle = '#ff9a3c'; g.strokeStyle = INK; g.lineWidth = 1.8; poly([[-1, -33], [12, -33], [5.5, q.joy ? -21 : -25]])(g); g.fill(); g.stroke();
      [[-1, -22, -32, 0.4 + 0.9 * f], [1, 24, -32 - 8 * w, -0.4 - 0.9 * f - 1.1 * w]].forEach(function (s) { g.save(); g.translate(s[1], s[2]); g.rotate(s[3]); H.outlined(g, [P('#ffb52e', E(s[0] * 11, 3, 15, 8.5))], 2.4); g.restore(); });
      g.strokeStyle = '#e07b1e'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(-7, -5); g.lineTo(-7, 1); g.moveTo(8, -5); g.lineTo(8, 1); g.stroke();
    },
    // くものこ：小さい雲に 手と足。雨つぶの くつ
    kumoko: function (g, q) {
      var b = 1.4 * sin(q.t * 3), a = q.joy || q.wave > 0 ? 1 : 0;
      limb(g, -10, -14, -11, -6, -11, -1, 6, '#8fcbff'); limb(g, 10, -14, 11, -6, 11, -1, 6, '#8fcbff');
      limb(g, -27, -30, -38, a ? -40 : -24, a ? -42 : -40, a ? -50 : -18, 7, '#ffffff'); limb(g, 27, -30, 38, -36, 42 + 4 * sin(q.t * 13) * q.wave, a ? -54 : -20, 7, '#ffffff');
      H.outlined(g, [P('#ffffff', E(-20, -28, 17, 15)), P('#ffffff', E(20, -28, 17, 15)), P('#ffffff', E(-9, -44 + b, 17, 16)), P('#ffffff', E(11, -47 + b, 18, 17)), P('#ffffff', function (g) { rrect(g, -30, -34, 60, 22, 11); })], 2.6);
      fill(g, 'rgba(150,190,245,0.45)', E(0, -16, 26, 4.6));
      face(g, 1, -34, 1, q);
    },
    // クッキーぼうや：ぐるぐるキャンディの ふうせんに つかまって とんでくる
    cookie: function (g, q) {
      var s = 4 * sin(q.t * 1.7), C = '#d08a45', c = ['#ff7fb0', '#ffffff'], i;
      g.strokeStyle = '#ffffff'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(26, -44); g.quadraticCurveTo(32 + s, -70, 24 + s, -92); g.stroke();
      g.save(); g.translate(22 + s, -106); g.rotate(q.t * 0.8); H.outlined(g, [P(c[0], E(0, 0, 18, 18))], 2.6); g.lineWidth = 5; g.strokeStyle = c[1]; for (i = 0; i < 5; i++) { g.rotate(TAU / 5); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(10, -3, 13.5, 9); g.stroke(); } g.restore();
      H.outlined(g, [P(C, E(-11, -6, 8.5, 9)), P(C, E(11, -6, 8.5, 9)), P(C, E(-24, -28 - (q.joy ? 10 : 0), 10, 7.4, q.joy ? 0.8 : -0.3)), P(C, E(24, -36, 7.4, 11, 0.3)), P(C, E(0, -24, 17, 17)), P(C, E(0, -52, 23, 21))], 2.6);
      g.strokeStyle = '#fff6e6'; g.lineWidth = 2.6; g.lineCap = 'round'; g.lineJoin = 'round'; [[-17, -4], [6, -4]].forEach(function (p) { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] + 3.6, p[1] - 3); g.lineTo(p[0] + 7, p[1]); g.lineTo(p[0] + 11, p[1] - 3); g.stroke(); });
      g.beginPath(); g.moveTo(-16, -64); g.quadraticCurveTo(-8, -60, -3, -67); g.quadraticCurveTo(4, -60, 15, -65); g.stroke();
      fill(g, '#ff5d84', E(0, -29, 3.2, 3.2)); fill(g, '#5fd08a', E(0, -19, 3.2, 3.2));
      face(g, 0, -50, 0.86, q, { cheek: 'rgba(255,110,110,0.55)' });
    },
    // とびうお：大きな むなびれで すべるように とぶ
    tobiuo: function (g, q) {
      var f = flap(q, 9), t = 0.3 * sin(q.t * 7);
      g.save(); g.translate(0, -34); g.rotate(-0.12 + 0.05 * sin(q.t * 2));
      function fin(d, a) { return P(d > 0 ? '#d9f4ff' : '#a6dcf8', function (g) { var k = 1 + 0.25 * a; g.beginPath(); g.moveTo(-6, d > 0 ? 0 : -6); g.quadraticCurveTo(-18, -38 * k, -48, -48 * k); g.quadraticCurveTo(-42, -38 * k, -47, -33 * k); g.quadraticCurveTo(-36, -28 * k, -39, -20 * k); g.quadraticCurveTo(-26, -14 * k, 6, d > 0 ? 2 : -4); g.closePath(); }); }
      g.save(); g.translate(8, 0); H.outlined(g, [fin(-1, -f)], 2.4); g.restore();
      H.outlined(g, [P('#2f8de8', function (g) { g.beginPath(); g.moveTo(-34, 0); g.quadraticCurveTo(-48, -8 + 20 * t, -56, -18 + 14 * t); g.quadraticCurveTo(-48, 0, -56, 16 + 14 * t); g.quadraticCurveTo(-46, 8, -34, 2); g.closePath(); }), P('#3f9cf0', E(0, 0, 38, 17))], 2.6);
      fill(g, '#ffffff', function (g) { g.beginPath(); g.moveTo(-34, 3); g.quadraticCurveTo(0, 9, 37, 2); g.quadraticCurveTo(26, 17, 0, 16.6); g.quadraticCurveTo(-26, 15, -34, 3); g.closePath(); });
      fill(g, 'rgba(255,255,255,0.4)', E(-6, -9, 18, 3.4, -0.06));
      face(g, 20, -1, 0.82, q, { gap: 8.4, mouthY: 5.4 });
      H.outlined(g, [fin(1, f)], 2.4); g.strokeStyle = 'rgba(63,156,240,0.6)'; g.lineWidth = 1.6; [[-44, -44], [-42, -30], [-35, -18]].forEach(function (p) { g.beginPath(); g.moveTo(-4, -2); g.quadraticCurveTo(-18, p[1] * 0.6, p[0], p[1] * (1 + 0.25 * f)); g.stroke(); });
      g.restore();
    },
    // ゆきんこ：赤い ずきん。大きな雪の けっしょうに つかまって
    yukinko: function (g, q) {
      var i, a = q.t * 0.7, w = q.wave || q.joy ? 1 : 0;
      g.save(); g.translate(24, -92); g.rotate(a); [[INK, 9], ['#dff4ff', 4.6]].forEach(function (s) { g.strokeStyle = s[0]; g.lineWidth = s[1]; g.lineCap = 'round'; for (i = 0; i < 6; i++) { g.rotate(PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -20); g.moveTo(-6, -17); g.lineTo(0, -11); g.lineTo(6, -17); g.stroke(); } }); g.restore();
      limb(g, 17, -26, 28, -40, 25, -72, 8, '#ffffff'); limb(g, -17, -24, -28, w ? -34 : -18, w ? -34 + 4 * sin(q.t * 13) : -28, w ? -46 : -14, 8, '#ffffff');
      fill(g, INK, E(-10, -2, 9, 5.4)); fill(g, INK, E(10, -2, 9, 5.4)); fill(g, '#ff5d6c', E(-10, -3, 6.6, 3.4)); fill(g, '#ff5d6c', E(10, -3, 6.6, 3.4));
      H.outlined(g, [P('#ffffff', function (g) { g.beginPath(); g.moveTo(-14, -38); g.quadraticCurveTo(-26, -14, -22, -5); g.quadraticCurveTo(0, 2, 22, -5); g.quadraticCurveTo(26, -14, 14, -38); g.closePath(); }), P('#ff5d6c', function (g) { g.beginPath(); g.moveTo(-27, -44); g.quadraticCurveTo(-30, -78, 2, -80); g.quadraticCurveTo(30, -78, 27, -44); g.quadraticCurveTo(0, -26, -27, -44); g.closePath(); })], 2.6);
      fill(g, '#ffffff', E(0, -51, 23, 20)); fill(g, '#ffe6d6', E(0, -50, 19, 16.4));
      fill(g, '#ffd23e', E(0, -13, 3, 3)); fill(g, '#ffd23e', E(0, -23, 3, 3));
      face(g, 0, -50, 0.86, q, { cheek: 'rgba(255,110,110,0.65)' });
      [[25, -74], [w ? -34 + 4 * sin(q.t * 13) : -28, w ? -48 : -13]].forEach(function (p) { H.outlined(g, [P('#ff5d6c', E(p[0], p[1], 6, 6))], 2.2); });
    },
    // ももんが：手足のあいだの まくを ひろげて すべってくる
    momonga: function (g, q) {
      var s = 1 + 0.07 * flap(q, 5), F = '#b99272', D = '#8f6a4d', w = q.wave * 10 * sin(q.t * 13);
      g.save(); g.translate(0, -36); g.rotate(0.06 * sin(q.t * 2.1));
      H.outlined(g, [P(D, function (g) { g.beginPath(); g.moveTo(-7, 26); g.bezierCurveTo(-26, 40, -14, 58, 4 + 8 * sin(q.t * 2.6), 56); g.bezierCurveTo(22, 52, 18, 34, 7, 26); g.closePath(); }),
        P('#e8c8a4', function (g) { g.beginPath(); g.moveTo(-42 * s, -22); g.quadraticCurveTo(-30, 0, -36 * s, 28); g.quadraticCurveTo(-14, 22, 0, 30); g.quadraticCurveTo(14, 22, 36 * s, 28); g.quadraticCurveTo(30, 0, 42 * s, -22 - w); g.quadraticCurveTo(16, -6, 0, -8); g.quadraticCurveTo(-16, -6, -42 * s, -22); g.closePath(); })], 2.6);
      [[-42 * s, -22], [42 * s, -22 - w], [-36 * s, 28], [36 * s, 28]].forEach(function (p) { H.outlined(g, [P(F, E(p[0], p[1], 5.4, 5.4))], 2.2); });
      H.outlined(g, [P(F, E(-15, -28, 8, 9)), P(F, E(15, -28, 8, 9)), P(F, E(0, 8, 17, 20)), P(F, E(0, -12, 25, 20))], 2.6);
      fill(g, '#ffc9c9', E(-15, -28, 4, 5)); fill(g, '#ffc9c9', E(15, -28, 4, 5)); fill(g, '#fff3e0', E(0, 12, 11, 14)); fill(g, '#fff3e0', E(0, -5, 15, 10));
      g.strokeStyle = D; g.lineWidth = 3.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -31); g.lineTo(0, -21); g.stroke();
      face(g, 0, -13, 1.02, q, { gap: 11, mouthY: 8 }); fill(g, '#7a4a30', E(0, -7.6, 2.6, 2));
      g.restore();
    },
    // こうもり：大きい耳と、もも色の リボン
    komori: function (g, q) {
      var f = flap(q, 12), B = '#8d6fe0', D = '#5b3fae';
      g.save(); g.translate(0, -34 + 2.4 * f);
      [-1, 1].forEach(function (d) { g.save(); g.translate(d * 16, -4); g.scale(d, 1); g.rotate(-0.25 - 0.5 * f - (d > 0 ? 0.5 * q.wave : 0)); H.outlined(g, [P(D, function (g) { g.beginPath(); g.moveTo(0, -4); g.quadraticCurveTo(12, -26, 36, -20); g.quadraticCurveTo(30, -10, 36, 2); g.quadraticCurveTo(27, -2, 23, 9); g.quadraticCurveTo(15, 2, 10, 11); g.quadraticCurveTo(4, 8, 0, 8); g.closePath(); })], 2.5); g.strokeStyle = B; g.lineWidth = 2.2; g.beginPath(); g.moveTo(3, 0); g.quadraticCurveTo(18, -12, 32, -17); g.moveTo(4, 2); g.quadraticCurveTo(14, -4, 22, 5); g.stroke(); g.restore(); });
      H.outlined(g, [P(B, function (g) { g.beginPath(); g.moveTo(-19, -10); g.quadraticCurveTo(-26, -40, -17, -38); g.quadraticCurveTo(-8, -32, -4, -19); g.closePath(); }), P(B, function (g) { g.beginPath(); g.moveTo(19, -10); g.quadraticCurveTo(26, -40, 17, -38); g.quadraticCurveTo(8, -32, 4, -19); g.closePath(); }), P(B, E(0, 0, 24, 22))], 2.6);
      fill(g, '#ffb3d1', poly([[-17, -16], [-18, -32], [-9, -20]])); fill(g, '#ffb3d1', poly([[17, -16], [18, -32], [9, -20]])); fill(g, '#cfbfff', E(0, 9, 14, 11));
      face(g, 0, -3, 0.98, q, { gap: 10 });
      g.fillStyle = '#ffffff'; poly([[-4, 5.4], [-1, 5.6], [-2.6, 9]])(g); g.fill(); poly([[4, 5.4], [1, 5.6], [2.6, 9]])(g); g.fill();
      H.outlined(g, [P('#ff7fb0', poly([[14, -22], [25, -29], [25, -15]])), P('#ff7fb0', poly([[14, -22], [4, -29], [4, -15]]))], 2); fill(g, '#ffd1e2', E(14.4, -22, 3, 3.2));
      g.restore();
    },
    // たこ（凧）：4色の ひしがた。しっぽの リボンが ひらひら
    tako: function (g, q) {
      var i, x, y, c = ['#ff6b7d', '#ffd23e', '#4fb8ff', '#6fd08a'], sw = 0.12 * sin(q.t * 2.2) + 0.12 * q.wave * sin(q.t * 11);
      g.save(); g.translate(0, -52); g.rotate(0.14 + sw);
      g.lineCap = 'round'; [[INK, 6], ['#ffffff', 2.6]].forEach(function (s) { g.strokeStyle = s[0]; g.lineWidth = s[1]; g.beginPath(); g.moveTo(0, 38); g.bezierCurveTo(14 * sin(q.t * 3), 50, -14 * sin(q.t * 3 - 1), 62, 10 * sin(q.t * 3 - 2), 78); g.stroke(); });
      for (i = 0; i < 3; i++) { x = [6, -5, 5][i] * sin(q.t * 3 - i * 0.7); y = 49 + i * 12; H.outlined(g, [P(c[i], poly([[x, y], [x - 9, y - 5], [x - 9, y + 5]])), P(c[i], poly([[x, y], [x + 9, y - 5], [x + 9, y + 5]]))], 1.9); }
      H.outlined(g, [P('#ffffff', poly([[0, -42], [32, -4], [0, 38], [-32, -4]]))], 3);
      fill(g, c[0], poly([[0, -42], [-32, -4], [0, -4]])); fill(g, c[1], poly([[0, -42], [32, -4], [0, -4]])); fill(g, c[2], poly([[0, 38], [-32, -4], [0, -4]])); fill(g, c[3], poly([[0, 38], [32, -4], [0, -4]]));
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(0, -40); g.lineTo(0, 36); g.moveTo(-30, -4); g.lineTo(30, -4); g.stroke();
      fill(g, '#fffaf0', E(0, -4, 19, 16)); face(g, 0, -6, 0.86, q);
      g.restore();
    },
    // ほしのこ：星の ずきん。ランタンを もっている
    hoshiko: function (g, q) {
      var gl = 0.6 + 0.25 * sin(q.t * 4), w = q.wave || q.joy ? 1 : 0;
      limb(g, -14, -22, -28, w ? -24 : -14, w ? -42 + 5 * sin(q.t * 13) : -26, w ? -40 : -10, 7.4, '#5b7bf0'); limb(g, 14, -22, 26, -22, 31, -28, 7.4, '#5b7bf0');
      fill(g, INK, E(-8, -1, 8, 5)); fill(g, INK, E(8, -1, 8, 5)); fill(g, '#ffb347', E(-8, -2, 5.6, 3)); fill(g, '#ffb347', E(8, -2, 5.6, 3));
      H.outlined(g, [P('#5b7bf0', function (g) { g.beginPath(); g.moveTo(-11, -34); g.quadraticCurveTo(-23, -12, -19, -4); g.quadraticCurveTo(0, 1, 19, -4); g.quadraticCurveTo(23, -12, 11, -34); g.closePath(); })], 2.5);
      g.save(); g.translate(0, -50); g.rotate(0.05 * sin(q.t * 2)); starPath(g, 0, 2, 34, 20.5, 5); g.lineJoin = 'round'; g.lineWidth = 13; g.strokeStyle = INK; g.stroke(); g.lineWidth = 7.6; g.strokeStyle = '#ffd23e'; g.stroke(); g.fillStyle = '#ffd23e'; g.fill();
      fill(g, 'rgba(255,255,255,0.45)', E(-13, -15, 7, 3, -0.6)); fill(g, '#e89a12', E(0, 2, 18.6, 16.6)); fill(g, '#ffe6cc', E(0, 3, 17, 15)); face(g, 0, 3, 0.8, q); g.restore();
      g.globalAlpha *= gl; g.drawImage(Art.spr.glowWarm, 5, -52, 56, 56); g.globalAlpha /= gl;
      H.outlined(g, [P('#ff9a3c', function (g) { rrect(g, 25, -32, 14, 5, 2); }), P('#fff3b0', function (g) { rrect(g, 25.6, -28, 12.8, 15, 4); }), P('#ff9a3c', function (g) { rrect(g, 25, -15, 14, 4, 2); })], 2.1);
    },
    // うちゅう わんこ：まるい ヘルメット。しっぽを ふって、小さい ふんしゃで うかぶ
    wanko: function (g, q) {
      var w = q.wave || q.joy ? 1 : 0, f = 0.8 + 0.3 * sin(q.t * 26), tg = 0.5 * sin(q.t * (q.joy ? 22 : 9));
      g.drawImage(Art.spr.flame, -21, -16, 13, 22 * f); g.drawImage(Art.spr.flame, 8, -16, 13, 22 * f);
      limb(g, -18, -16, -32, -14, -36 + 8 * tg, -30, 7, '#c98a4f');
      H.outlined(g, [P('#9fb0d0', function (g) { rrect(g, -23, -38, 46, 24, 7); })], 2.4);
      limb(g, -15, -28, -30, w ? -28 : -20, w ? -43 + 5 * sin(q.t * 13) : -26, w ? -46 : -14, 8, '#ffffff'); limb(g, 15, -28, 26, -20, 26, -14, 8, '#ffffff');
      H.outlined(g, [P('#ffffff', E(-9, -7, 8, 7)), P('#ffffff', E(9, -7, 8, 7)), P('#ffffff', function (g) { rrect(g, -17, -38, 34, 30, 12); })], 2.5);
      fill(g, '#ff8a3c', function (g) { rrect(g, -17, -17, 34, 4.6, 2); }); fill(g, '#4fb8ff', function (g) { rrect(g, -7, -29, 14, 8, 2.4); }); fill(g, '#ffffff', E(-3, -25, 1.5, 1.5)); fill(g, '#ff5d6c', E(3, -25, 1.5, 1.5));
      H.outlined(g, [P('#eaf6ff', E(0, -58, 29, 27))], 2.6);
      H.outlined(g, [P('#c98a4f', E(-20, -58, 7, 13, 0.25)), P('#c98a4f', E(20, -58, 7, 13, -0.25)), P('#fff3e0', E(0, -57, 20, 18))], 2);
      fill(g, '#c98a4f', function (g) { g.beginPath(); g.moveTo(-1, -75); g.quadraticCurveTo(20, -74, 19, -56); g.quadraticCurveTo(12, -50, 5, -58); g.quadraticCurveTo(1, -66, -1, -75); g.closePath(); });
      face(g, 0, -58, 0.84, q, { gap: 9.4, mouthY: 8 }); fill(g, INK, E(0, -53.4, 3.6, 2.6)); if (q.joy) fill(g, '#ff8fa6', E(0, -44, 3.4, 4));
      g.lineWidth = 2.2; g.strokeStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(-2, -58, 24, PI * 1.08, PI * 1.4); g.stroke(); g.fillStyle = 'rgba(190,230,255,0.2)'; ell(g, 0, -58, 28, 26); g.fill();
    },
    // ひつじ：三日月の ゆりかごに のって、ゆらゆら。ねむそう
    hitsuji: function (g, q) {
      var r = 0.1 * sin(q.t * 1.8), i, a;
      g.save(); g.translate(0, -40); g.rotate(r); g.translate(0, 40);
      H.outlined(g, [P('#ffd84a', function (g) { g.beginPath(); g.moveTo(-44, -38); g.bezierCurveTo(-42, 8, 42, 8, 44, -38); g.bezierCurveTo(30, -12, -30, -12, -44, -38); g.closePath(); })], 2.7);
      fill(g, 'rgba(255,255,255,0.5)', E(-24, -12, 9, 3, 0.7));
      var ps = [P('#ffffff', E(0, -28, 24, 17))]; for (i = 0; i < 8; i++) { a = i * TAU / 8; ps.push(P('#ffffff', E(Math.cos(a) * 22, -30 + Math.sin(a) * 14, 10, 9))); }
      H.outlined(g, ps, 2.5); H.outlined(g, [P('#ffe0c4', E(-21, -52, 9, 5, -0.4)), P('#ffe0c4', E(23, -52, 9, 5, 0.4)), P('#ffeedd', E(1, -50, 18, 16.5))], 2.4);
      H.outlined(g, [P('#ffffff', E(-9, -64, 8, 7)), P('#ffffff', E(3, -67, 9, 8)), P('#ffffff', E(13, -62, 7, 6.4))], 2.2); fill(g, '#ffffff', E(2, -62, 13, 5));
      face(g, 1, -49, 0.8, q);
      if (q.wave > 0) { limb(g, 20, -30, 30, -38, 34 + 4 * sin(q.t * 13), -50, 6.4, '#ffe0c4'); }
      g.restore();
    },
    // ひかりの ちょう：4まいの光る はね
    chou: function (g, q) {
      var f = 0.62 + 0.38 * Math.abs(sin(q.t * 6 * (q.flap || 1))), al = g.globalAlpha;
      g.save(); g.translate(0, -44); g.rotate(0.12 * sin(q.t * 1.6));
      g.globalAlpha = al * 0.7; g.drawImage(Art.spr.glow, -62, -62, 124, 124); g.globalAlpha = al;
      [-1, 1].forEach(function (d) {
        g.save(); g.scale(d * f, 1);
        H.outlined(g, [P('#ff9fe0', function (g) { g.beginPath(); g.moveTo(3, 4); g.bezierCurveTo(16, 4, 40, 14, 32, 32); g.bezierCurveTo(22, 40, 6, 26, 3, 10); g.closePath(); }), P('#8fe8ff', function (g) { g.beginPath(); g.moveTo(3, 0); g.bezierCurveTo(8, -34, 40, -46, 48, -30); g.bezierCurveTo(52, -8, 28, 8, 3, 6); g.closePath(); })], 2.4);
        fill(g, '#ffffff', E(30, -22, 8, 9, 0.5)); fill(g, '#fff3b0', E(22, 20, 5.4, 6)); fill(g, 'rgba(120,140,255,0.55)', E(38, -10, 4, 5)); g.restore();
      });
      g.strokeStyle = INK; g.lineWidth = 2.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(-4, -22); g.quadraticCurveTo(-8, -36, -15, -40); g.moveTo(4, -22); g.quadraticCurveTo(8, -36, 15, -40); g.stroke(); fill(g, '#fff3b0', E(-15, -41, 3.4, 3.4)); fill(g, '#fff3b0', E(15, -41, 3.4, 3.4));
      H.outlined(g, [P('#fff6d8', E(0, 12, 7.6, 17)), P('#fff6d8', E(0, -12, 13.6, 13))], 2.4);
      face(g, 0, -12, 0.62, q, { gap: 8.6 });
      g.restore();
    },
  };

  NB.GuestArt = {
    IDS: Object.keys(G),
    draw: function (g, id, x, y, k, q) { if (!G[id]) return; g.save(); g.translate(x, y); g.scale(k, k); g.lineJoin = g.lineCap = 'round'; G[id](g, q); g.restore(); },
  };
})();
