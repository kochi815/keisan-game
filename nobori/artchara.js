/*
 * ほしのぼり — キャラクターの絵（art.js の続き。起動時に1回だけ描く）。丸と楕円の合成＋ふちどり。
 * 7 人とも同じ形で返す：
 *   { body（立ちポーズ。図鑑・えらぶ画面用）, poses: { stand, blink, up, float, fall }, ax, ay（足もとの中心）, neck:[x,y]（マフラー・尾の付け根）,
 *     ear / earAt（うさぎの耳。ばねでゆれる）, h, tilt / spin（飛び方）, noScarf, glowTail（光の尾だけ）, flame:[x,y]（ロケットの火） }
 * ポーズ：stand＝立つ／blink＝まばたき／up＝ふみきって上がる（手を上げて、口をあける）／float＝ただよう／fall＝落ちる（手足をひろげる）。
 * どのポーズも同じ大きさ・同じ足もとなので、描く側（renderchara.js）は絵をさしかえるだけ。
 * 小2がかわいいと思う どうぶつ4（うさぎ・ねこ・ペンギン・きつね）と、小5が恥ずかしくない もの3（ながれ星・紙ひこうき・ロケット）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var Art = NB.Art, H = Art._, mk = H.mk, ell = H.ell, rrect = H.rrect, starPath = H.starPath, lin = H.lin, rad = H.rad;
  var INK = Art.INK, PI = Math.PI;
  var W = 108, HH = 100, CX = 54;                   // どうぶつ4人の箱。足もとは (54, 96)

  // 手足の置き方（どうぶつ共通）。腕・足 = [x, y, かたむき, rx, ry]
  var POSE = {
    stand: { armL: [31, 73, 0.5, 6.4, 10.5], armR: [77, 73, -0.5, 6.4, 10.5], footL: [42, 91, 0, 11.5, 6.2], footR: [66, 91, 0, 11.5, 6.2], body: [54, 73, 22.5, 19.5], eyes: 'open', mouth: 'smile' },
    up: { armL: [22, 48, -0.55, 6.2, 11.5], armR: [86, 48, 0.55, 6.2, 11.5], footL: [45, 92, 0.3, 6.6, 10.5], footR: [63, 92, -0.3, 6.6, 10.5], body: [54, 72, 21, 21], eyes: 'happy', mouth: 'open' },
    fall: { armL: [23, 64, 1.15, 6.2, 11.5], armR: [85, 64, -1.15, 6.2, 11.5], footL: [38, 89, 0.75, 6.8, 10.5], footR: [70, 89, -0.75, 6.8, 10.5], body: [54, 72, 23, 19], eyes: 'down', mouth: 'o' },
    // ただよう（重い問題を考えている間）：手を横にひろげて、ふつうの顔
    float: { armL: [22, 62, 1.35, 6.2, 11.5], armR: [86, 62, -1.35, 6.2, 11.5], footL: [43, 92, 0.3, 6.6, 10.5], footR: [65, 92, -0.3, 6.6, 10.5], body: [54, 72, 22, 20], eyes: 'open', mouth: 'smile' },
  };
  function poseOf(name) {
    var P = {}, src = POSE[name === 'blink' ? 'stand' : name], k;
    for (k in src) P[k] = src[k];
    if (name === 'blink') P.eyes = 'shut';
    return P;
  }

  function limb(a) { return function (g) { ell(g, a[0], a[1], a[3], a[4], a[2]); }; }
  function part(fill, path) { return { fill: fill, path: path }; }
  // 腕と体の境目に、うすい線を入れる（同じ色どうしがつながって見えないように）
  function seam(g, list, col) {
    g.strokeStyle = col || 'rgba(39,51,110,0.3)';
    g.lineWidth = 1.5;
    for (var i = 0; i < list.length; i++) { list[i](g); g.stroke(); }
  }

  // 顔。eyes: open / happy（∩）/ shut（まばたき）/ down（下を見る）。mouth: smile / open / o / none
  function drawFace(g, cx, cy, s, o) {
    var i, x, dy;
    g.lineCap = 'round';
    for (i = -1; i <= 1; i += 2) {
      x = cx + i * (o.gap || 10) * s;
      if (o.eyes === 'happy') {
        g.strokeStyle = INK; g.lineWidth = 2.5 * s;
        g.beginPath(); g.arc(x, cy + 2.2 * s, 3.8 * s, PI * 1.12, PI * 1.88); g.stroke();
      } else if (o.eyes === 'shut') {
        g.strokeStyle = INK; g.lineWidth = 2.3 * s;
        g.beginPath(); g.arc(x, cy - 1.8 * s, 3.6 * s, PI * 0.18, PI * 0.82); g.stroke();
      } else {
        dy = o.eyes === 'down' ? 1.4 * s : 0;
        g.fillStyle = INK; ell(g, x, cy + dy, 3.6 * s, 5 * s); g.fill();
        g.fillStyle = '#ffffff';
        ell(g, x - 1.1 * s, cy - 1.8 * s + dy, 1.4 * s, 1.7 * s); g.fill();
        ell(g, x + 1.3 * s, cy + 2.2 * s + dy, 0.75 * s, 0.85 * s); g.fill();
      }
    }
    if (o.cheek) {
      g.fillStyle = o.cheek;
      ell(g, cx - (o.gap || 10) * 1.75 * s, cy + 7.6 * s, 5.2 * s, 3.3 * s); g.fill();
      ell(g, cx + (o.gap || 10) * 1.75 * s, cy + 7.6 * s, 5.2 * s, 3.3 * s); g.fill();
    }
    var my = cy + (o.mouthY == null ? 5.4 : o.mouthY) * s;
    if (o.mouth === 'open') {
      g.beginPath(); g.moveTo(cx - 4.6 * s, my); g.quadraticCurveTo(cx, my + 10.5 * s, cx + 4.6 * s, my); g.closePath();
      g.fillStyle = '#a93a5c'; g.fill();
      g.strokeStyle = INK; g.lineWidth = 1.7 * s; g.lineJoin = 'round'; g.stroke();
      g.fillStyle = '#ff9fb5'; ell(g, cx, my + 3.9 * s, 2.3 * s, 1.5 * s); g.fill();
    } else if (o.mouth === 'o') {
      g.fillStyle = INK; ell(g, cx, my + 2.2 * s, 2.1 * s, 2.5 * s); g.fill();
    } else if (o.mouth !== 'none') {
      g.strokeStyle = INK; g.lineWidth = 1.9 * s;
      g.beginPath(); g.arc(cx, my - 0.6 * s, 3.5 * s, 0.14 * PI, 0.86 * PI); g.stroke();
    }
  }

  // 4 つのポーズを作る。draw(g, P, name)
  function poses(w, h, draw) {
    var out = {};
    ['stand', 'blink', 'up', 'float', 'fall'].forEach(function (name) {
      out[name] = mk(w, h, function (g) { draw(g, poseOf(name), name); });
    });
    return out;
  }
  function chara(ps, o) {
    o.poses = ps;
    o.body = ps.stand;
    return o;
  }

  // ---------------------------------------------------------------- うさぎ
  function usagi() {
    var FUR = '#ffffff', SH = 'rgba(170,192,240,0.55)';
    var ps = poses(W, HH, function (g, P) {
      var b = P.body;
      H.outlined(g, [
        part(FUR, limb(P.footL)), part(FUR, limb(P.footR)),
        part(FUR, function (g) { ell(g, 34, 80, 6.5, 6); }),                         // しっぽ
        part(FUR, function (g) { ell(g, b[0], b[1], b[2], b[3]); }),
        part(FUR, function (g) { ell(g, CX, 38, 30, 27); }),
        part(FUR, limb(P.armL)), part(FUR, limb(P.armR)),
      ], 2.6);
      g.fillStyle = SH;                                                             // 下がわの かげ
      ell(g, b[0], b[1] + b[3] * 0.62, b[2] * 0.72, b[3] * 0.3); g.fill();
      ell(g, CX, 59, 19, 5); g.fill();
      seam(g, [limb(P.armL), limb(P.armR)]);
      drawFace(g, CX, 38, 1, { eyes: P.eyes, mouth: P.mouth, cheek: 'rgba(255,140,170,0.6)', mouthY: 6.6 });
      g.fillStyle = '#ff9fb8'; ell(g, CX, 42.3, 2.7, 2); g.fill();                   // はな
    });
    // 耳：キャラクターえらびの絵（home.js。足もとから上 116 までの わく）に入る長さにする
    var ear = mk(28, 52, function (g) {
      H.outlined(g, [part(FUR, function (g) { ell(g, 14, 27, 9, 23); })], 2.6);
      g.fillStyle = lin(g, 0, 8, 0, 46, [0, '#ffb3c9', 1, '#ffd3de']);
      ell(g, 14, 27.5, 4.3, 16.5); g.fill();
    });
    return chara(ps, { ax: CX, ay: 96, neck: [CX, 61], ear: ear, earAt: [[40, 21], [68, 21]], h: 100 });
  }

  // ---------------------------------------------------------------- ねこ
  function neko() {
    var FUR = '#ffb347', DARK = '#e88a1e', CREAM = '#fff4dd';
    function earPath(x, dir) {
      return function (g) {
        g.beginPath();
        g.moveTo(x - 13 * dir, 27); g.quadraticCurveTo(x - 6 * dir, 2, x + 1 * dir, 4); g.quadraticCurveTo(x + 12 * dir, 14, x + 14 * dir, 30);
        g.closePath();
      };
    }
    function tail(g) { g.beginPath(); g.moveTo(72, 80); g.bezierCurveTo(100, 84, 106, 60, 95, 46); g.bezierCurveTo(100, 62, 92, 70, 74, 69); g.closePath(); }
    var ps = poses(W, HH, function (g, P) {
      var b = P.body;
      H.outlined(g, [
        part(FUR, tail),
        part(FUR, limb(P.footL)), part(FUR, limb(P.footR)),
        part(FUR, function (g) { ell(g, b[0], b[1], b[2], b[3]); }),
        part(FUR, earPath(33, 1)), part(FUR, earPath(75, -1)),
        part(FUR, function (g) { ell(g, CX, 40, 30, 26); }),
        part(FUR, limb(P.armL)), part(FUR, limb(P.armR)),
      ], 2.6);
      g.fillStyle = CREAM;
      ell(g, CX, 49, 18, 12.5); g.fill();                                           // 口もと
      ell(g, b[0], b[1] + 5, b[2] * 0.56, b[3] * 0.6); g.fill();                    // おなか
      g.fillStyle = '#ff9fb5';                                                      // 耳の中
      g.beginPath(); g.moveTo(27, 23); g.quadraticCurveTo(31, 10, 35, 11); g.quadraticCurveTo(39, 16, 41, 22); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(81, 23); g.quadraticCurveTo(77, 10, 73, 11); g.quadraticCurveTo(69, 16, 67, 22); g.closePath(); g.fill();
      g.strokeStyle = DARK; g.lineWidth = 3; g.lineCap = 'round';                   // しま
      g.beginPath(); g.moveTo(47, 16); g.lineTo(48, 23); g.moveTo(54, 15); g.lineTo(54, 23); g.moveTo(61, 16); g.lineTo(60, 23); g.stroke();
      g.beginPath(); g.moveTo(92, 70); g.lineTo(98, 66); g.moveTo(97, 61); g.lineTo(102, 56); g.stroke();
      seam(g, [limb(P.armL), limb(P.armR)], 'rgba(160,80,10,0.45)');
      drawFace(g, CX, 40, 1, { eyes: P.eyes, mouth: P.mouth, cheek: 'rgba(255,120,120,0.5)', mouthY: 6.4 });
      g.fillStyle = '#ff8fa6'; ell(g, CX, 44.2, 2.5, 1.9); g.fill();
    });
    return chara(ps, { ax: CX, ay: 96, neck: [CX, 61], h: 100 });
  }

  // ---------------------------------------------------------------- ペンギン
  function penguin() {
    var NAVY = '#2f3f8f', OR = '#ffa52e';
    var ps = poses(W, HH, function (g, P) {
      var b = [54, 66, 26, 27];
      // はね（腕のかわり）。上げると大きくひらく
      var aL = [P.armL[0] + 2, P.armL[1] + (P.eyes === 'open' || P.eyes === 'shut' ? -8 : 2), P.armL[2] * 0.9, 7, 17];
      var aR = [P.armR[0] - 2, aL[1], -aL[2], 7, 17];
      var fL = [P.footL[0], 92, P.footL[2] * 0.6, 11, 5.4], fR = [P.footR[0], 92, P.footR[2] * 0.6, 11, 5.4];
      H.outlined(g, [
        part(OR, limb(fL)), part(OR, limb(fR)),
        part(NAVY, limb(aL)), part(NAVY, limb(aR)),
        part(NAVY, function (g) { ell(g, b[0], b[1], b[2], b[3]); }),
        part(NAVY, function (g) { ell(g, CX, 36, 28, 25); }),
      ], 2.6);
      g.fillStyle = '#ffffff';
      ell(g, CX, 70, 18.5, 20.5); g.fill();
      ell(g, 44.5, 39, 12.5, 13.5); g.fill();
      ell(g, 63.5, 39, 12.5, 13.5); g.fill();
      g.fillStyle = 'rgba(170,192,240,0.55)'; ell(g, CX, 84, 14, 5.5); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.22)'; ell(g, 42, 18, 9, 4, -0.5); g.fill();  // 頭のつや
      drawFace(g, CX, 37, 1, { eyes: P.eyes, mouth: 'none', cheek: 'rgba(255,140,170,0.6)', gap: 9.5 });
      // くちばし（口をあけるポーズでは、上下にひらく）
      g.fillStyle = OR; g.strokeStyle = '#c96f0a'; g.lineWidth = 1.6; g.lineJoin = 'round';
      if (P.mouth === 'open' || P.mouth === 'o') {
        g.beginPath(); g.moveTo(47.5, 42); g.lineTo(60.5, 42); g.lineTo(54, 46.5); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#a93a5c'; g.beginPath(); g.moveTo(49.5, 46.5); g.lineTo(58.5, 46.5); g.lineTo(54, 53); g.closePath(); g.fill();
        g.fillStyle = OR; g.beginPath(); g.moveTo(49, 49); g.quadraticCurveTo(54, 56, 59, 49); g.lineTo(54, 52.5); g.closePath(); g.fill(); g.stroke();
      } else {
        g.beginPath(); g.moveTo(47.5, 42.5); g.lineTo(60.5, 42.5); g.lineTo(54, 50); g.closePath(); g.fill(); g.stroke();
      }
    });
    return chara(ps, { ax: CX, ay: 96, neck: [CX, 60], h: 100 });
  }

  // ---------------------------------------------------------------- きつね
  function kitsune() {
    var FUR = '#ff9a3c', CREAM = '#fff8ee', SOCK = '#7a3b12';
    function earPath(x, dir) {
      return function (g) {
        g.beginPath();
        g.moveTo(x - 14 * dir, 30); g.quadraticCurveTo(x - 10 * dir, -4, x + 1 * dir, 5); g.quadraticCurveTo(x + 12 * dir, 16, x + 14 * dir, 33);
        g.closePath();
      };
    }
    function tail(g) { g.beginPath(); g.moveTo(70, 84); g.bezierCurveTo(108, 92, 112, 50, 94, 34); g.bezierCurveTo(102, 58, 92, 70, 72, 68); g.closePath(); }
    var ps = poses(W + 6, HH, function (g, P) {
      var b = P.body;
      H.outlined(g, [
        part(FUR, tail),
        part(SOCK, limb(P.footL)), part(SOCK, limb(P.footR)),
        part(FUR, function (g) { ell(g, b[0], b[1], b[2], b[3]); }),
        part(FUR, earPath(32, 1)), part(FUR, earPath(76, -1)),
        part(FUR, function (g) { ell(g, CX, 42, 30, 25); }),
        part(FUR, limb(P.armL)), part(FUR, limb(P.armR)),
      ], 2.6);
      g.fillStyle = CREAM;
      // 口もと（下ぶくれの白）
      g.beginPath(); g.moveTo(27, 46); g.quadraticCurveTo(42, 44, 54, 50); g.quadraticCurveTo(66, 44, 81, 46); g.quadraticCurveTo(76, 66, 54, 67); g.quadraticCurveTo(32, 66, 27, 46); g.closePath(); g.fill();
      ell(g, b[0], b[1] + 5, b[2] * 0.55, b[3] * 0.6); g.fill();
      ell(g, 97, 44, 6.5, 9.5, -0.35); g.fill();                                    // しっぽの先
      g.fillStyle = SOCK;                                                           // 耳の先
      g.beginPath(); g.moveTo(25, 25); g.quadraticCurveTo(27, 9, 32, 10); g.quadraticCurveTo(36, 15, 38, 24); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(83, 25); g.quadraticCurveTo(81, 9, 76, 10); g.quadraticCurveTo(72, 15, 70, 24); g.closePath(); g.fill();
      seam(g, [limb(P.armL), limb(P.armR)], 'rgba(150,70,10,0.45)');
      drawFace(g, CX, 41, 1, { eyes: P.eyes, mouth: P.mouth, cheek: 'rgba(255,110,90,0.5)', mouthY: 7.2 });
      g.fillStyle = INK; ell(g, CX, 45.8, 2.8, 2.1); g.fill();
    });
    return chara(ps, { ax: CX, ay: 96, neck: [CX, 62], h: 100 });
  }

  // ---------------------------------------------------------------- ながれ星
  // 角を丸めた星。顔は小さめ・きりっとした目（小5が選びやすいほう）。光の尾は renderchara.js が描く
  function hoshi() {
    var ps = poses(100, 100, function (g, P) {
      var c = 50;
      starPath(g, c, c + 2, 38, 19.5, 5);
      g.lineJoin = 'round';
      g.lineWidth = 16; g.strokeStyle = '#a8650a'; g.stroke();
      g.lineWidth = 10.5; g.strokeStyle = '#ffd23e'; g.stroke();
      g.fillStyle = lin(g, 0, 8, 0, 94, [0, '#fff8b8', 0.5, '#ffd84a', 1, '#ffa81f']);
      g.fill();
      // 面のつや（上の角から左へ）
      g.save();
      starPath(g, c, c + 2, 38, 19.5, 5); g.clip();
      g.fillStyle = 'rgba(255,255,255,0.42)';
      g.beginPath(); g.moveTo(c, 6); g.lineTo(c - 26, 42); g.lineTo(c - 6, 44); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,150,30,0.3)';
      g.beginPath(); g.moveTo(c + 8, 96); g.lineTo(c + 44, 40); g.lineTo(c + 44, 96); g.closePath(); g.fill();
      g.restore();
      g.fillStyle = 'rgba(255,255,255,0.75)';
      ell(g, c - 10, c - 20, 7, 3.6, -0.55); g.fill();
      drawFace(g, c, c + 3, 0.9, { eyes: P.eyes, mouth: P.mouth, cheek: 'rgba(255,120,70,0.5)', gap: 9, mouthY: 5.2 });
    });
    return chara(ps, { ax: 50, ay: 90, neck: [50, 56], spin: true, h: 100, noScarf: true, glowTail: true });
  }

  // ---------------------------------------------------------------- 紙ひこうき
  // 右上へ飛ぶ、するどい形。顔は面に小さく。後ろに吹き流し（マフラーのかわり）
  function hikouki() {
    var ps = poses(116, 76, function (g, P) {
      var nose = [110, 14], tail = [8, 34], low = [38, 68], fold = [48, 44], keel = [58, 49];
      g.lineJoin = 'round';
      g.strokeStyle = INK; g.lineWidth = 5.4;
      g.beginPath(); g.moveTo(nose[0], nose[1]); g.lineTo(tail[0], tail[1]); g.lineTo(fold[0], fold[1]); g.lineTo(low[0], low[1]); g.closePath(); g.stroke();
      g.fillStyle = lin(g, 0, 14, 0, 46, [0, '#ffffff', 1, '#eef5ff']);                // 上の面
      g.beginPath(); g.moveTo(nose[0], nose[1]); g.lineTo(tail[0], tail[1]); g.lineTo(fold[0], fold[1]); g.closePath(); g.fill();
      g.fillStyle = '#c4dbf8';                                                       // 下の面
      g.beginPath(); g.moveTo(nose[0], nose[1]); g.lineTo(fold[0], fold[1]); g.lineTo(low[0], low[1]); g.closePath(); g.fill();
      g.fillStyle = '#9cbdea';                                                       // 折り返し
      g.beginPath(); g.moveTo(fold[0], fold[1]); g.lineTo(low[0], low[1]); g.lineTo(keel[0], keel[1]); g.closePath(); g.fill();
      g.strokeStyle = INK; g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(nose[0], nose[1]); g.lineTo(fold[0], fold[1]); g.stroke();
      // つばさのライン（プレイヤーの色ではなく、空色の2本線）
      g.strokeStyle = '#5bb8ff'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(22, 33.5); g.lineTo(40, 36.5); g.stroke();
      g.strokeStyle = '#ff7d94';
      g.beginPath(); g.moveTo(26, 30.5); g.lineTo(44, 32.6); g.stroke();
      // 小さな顔
      var fx = 72, fy = 25.5;
      g.save(); g.translate(fx, fy); g.rotate(-0.2);
      drawFace(g, 0, 0, 0.62, { eyes: P.eyes, mouth: P.mouth === 'open' ? 'open' : P.mouth, cheek: 'rgba(255,140,170,0.6)', gap: 9.5, mouthY: 4.6 });
      g.restore();
    });
    return chara(ps, { ax: 50, ay: 70, neck: [20, 36], tilt: true, h: 76 });
  }

  // ---------------------------------------------------------------- ロケット
  function rocket() {
    function hull(g) { g.beginPath(); g.moveTo(44, 4); g.bezierCurveTo(71, 24, 70, 58, 64, 92); g.lineTo(24, 92); g.bezierCurveTo(18, 58, 17, 24, 44, 4); g.closePath(); }
    function tri(g, a, b, c) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); }
    var ps = poses(88, 108, function (g, P) {
      H.outlined(g, [
        part('#ff5d6c', function (g) { g.beginPath(); g.moveTo(25, 60); g.quadraticCurveTo(4, 74, 5, 99); g.lineTo(28, 90); g.closePath(); }),
        part('#ff5d6c', function (g) { g.beginPath(); g.moveTo(63, 60); g.quadraticCurveTo(84, 74, 83, 99); g.lineTo(60, 90); g.closePath(); }),
        part('#8f9fba', function (g) { rrect(g, 31, 90, 26, 11, 3); }),
        part('#ffffff', hull),
      ], 2.6);
      g.save();
      hull(g); g.clip();
      g.fillStyle = '#ff5d6c'; g.fillRect(0, 0, 88, 30);                              // 先の赤
      g.fillStyle = '#ffd23e'; g.fillRect(0, 76, 88, 7);                              // 金の帯
      g.fillStyle = 'rgba(170,192,240,0.5)'; g.fillRect(55, 0, 33, 108);             // かげ
      g.fillStyle = 'rgba(255,255,255,0.4)'; ell(g, 31, 22, 5, 11, 0.5); g.fill();
      g.restore();
      tri(g, [40, 92], [48, 92], [44, 99]);
      ell(g, 44, 53, 14, 14);
      g.lineWidth = 5.4; g.strokeStyle = INK; g.stroke();
      g.fillStyle = lin(g, 0, 39, 0, 67, [0, '#a6e2ff', 1, '#5bb8ff']); g.fill();
      g.lineWidth = 2; g.strokeStyle = '#dfe9f7'; ell(g, 44, 53, 11.3, 11.3); g.stroke();
      drawFace(g, 44, 51.5, 0.58, { eyes: P.eyes, mouth: P.mouth, gap: 8, mouthY: 4.8 });
      g.fillStyle = 'rgba(255,255,255,0.75)'; ell(g, 38, 46, 3.6, 1.8, -0.6); g.fill();
    });
    return chara(ps, { ax: 44, ay: 103, neck: [44, 98], h: 108, noScarf: true, glowTail: true, flame: [44, 100] });
  }

  // マフラーの首まき（プレイヤーの色。結び目つき）と、ロケットの火
  function scarfBand(color, dark) {
    return mk(52, 26, function (g) {
      function band(g) { g.beginPath(); g.moveTo(5, 8); g.quadraticCurveTo(26, 17, 47, 8); g.quadraticCurveTo(50, 13, 46, 18); g.quadraticCurveTo(26, 28, 6, 18); g.quadraticCurveTo(2, 13, 5, 8); g.closePath(); }
      function knot(g) { rrect(g, 3, 8, 12, 12, 4.5); }
      g.lineJoin = 'round';
      g.strokeStyle = INK; g.lineWidth = 4.6;
      band(g); g.stroke(); knot(g); g.stroke();
      g.fillStyle = color; band(g); g.fill();
      g.save(); band(g); g.clip();
      g.fillStyle = dark; g.beginPath(); g.moveTo(0, 20); g.quadraticCurveTo(26, 30, 52, 20); g.lineTo(52, 30); g.lineTo(0, 30); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.moveTo(10, 9.5); g.quadraticCurveTo(26, 15.5, 42, 9.5); g.quadraticCurveTo(26, 18.5, 10, 9.5); g.fill();
      g.restore();
      g.fillStyle = color; knot(g); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.4)'; ell(g, 8, 12, 3, 1.8, -0.5); g.fill();
    });
  }
  function flame() {
    return mk(40, 60, function (g) {
      function tongue(w, h, c0, c1) {
        g.fillStyle = lin(g, 0, 0, 0, h, [0, c0, 1, c1]);
        g.beginPath(); g.moveTo(20 - w, 2); g.quadraticCurveTo(20 - w * 1.1, h * 0.55, 20, h); g.quadraticCurveTo(20 + w * 1.1, h * 0.55, 20 + w, 2); g.closePath(); g.fill();
      }
      tongue(13, 58, 'rgba(255,170,60,0.95)', 'rgba(255,90,60,0)');
      tongue(8.5, 44, 'rgba(255,230,120,1)', 'rgba(255,170,60,0)');
      tongue(4.5, 28, 'rgba(255,255,255,1)', 'rgba(255,240,170,0)');
    });
  }
  // 色を少し暗くする（マフラーのかげ）
  function darker(hex, k) {
    var n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
    return 'rgb(' + Math.round(r * k + 39 * (1 - k)) + ',' + Math.round(gg * k + 51 * (1 - k)) + ',' + Math.round(b * k + 110 * (1 - k)) + ')';
  }

  // 白をまぜた明るい色（光の尾・弧。空の青に半とうめいの黄色を重ねると、にごって見えるので、明るい色をこく重ねる）
  function lighter(hex, k) {
    var n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
    return 'rgb(' + Math.round(r * k + 255 * (1 - k)) + ',' + Math.round(gg * k + 255 * (1 - k)) + ',' + Math.round(b * k + 255 * (1 - k)) + ')';
  }

  Art.drawFace = drawFace;
  Art.darker = darker;
  Art.lighter = lighter;
  // art.js の init から呼ばれる
  Art.initChara = function (color) {
    var c = Art.chara;
    c.usagi = usagi();
    c.neko = neko();
    c.hikouki = hikouki();
    c.hoshi = hoshi();
    c.penguin = penguin();
    c.kitsune = kitsune();
    c.rocket = rocket();
    Art.spr.scarf = scarfBand(color, darker(color, 0.72));
    Art.spr.flame = flame();
  };
})();
