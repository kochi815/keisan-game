/*
 * ほしのぼり — キャラクターの絵（art.js の続き）。丸と楕円の合成＋ふちどり。9 人。
 * どうぶつ と 星（顔がある）：うさぎ・ねこ・ペンギン・きつね・ドラゴン・ながれぼし／顔のない のりもの：紙ひこうき・ロケット・スターグライダー。
 * 1人ずつ、形も しせいも ちがう（同じ体に色をぬりかえただけ、にしない）：
 *   うさぎ＝耳でバランス／ねこ＝びよーんと のびて、丸まって、ムササビみたいに ひらく／ペンギン＝上を向いた ロケットみたいな 体・おなかで すべる／
 *   きつね＝青い きつね火になって、葉っぱの かさで おりる／ドラゴン＝つばさ／紙ひこうき＝宙返り／ロケット＝火と足／グライダー＝つばさの ひらき
 *
 * 1人ぶん（Art.chara[id]。はじめて使うときに描く）：
 *   { ax, ay（足もとの中心）, w, h（絵の紙の大きさ）, top（頭の高さ。しぐさの言葉を出す所）, mid（回すときの中心の高さ）, neck:[x,y]（尾の付け根）,
 *     poses.<名前>（動く部品も入った1まい絵。図鑑・えらぶ画面・ランチャー用）, bare.<名前>（動く部品をぬいた絵。飛んでいる間は これに部品を足して描く）,
 *     back(g, q) / front(g, q)（動く部品：しっぽ・つばさ・火・うで。q ＝ { tail, wing, arm, legs, flame, sweep, leaf, t, hat（頭に かざりを付けている。きつねの葉っぱを描かない） }）,
 *     trail（尾の描き方。renderchara.js）, hard（つぶれない＝のりもの）, ear / earAt（うさぎの耳。ばねでゆれる）, noScarf, tilt, glowTail, body（＝ poses.stand） }
 * ポーズ：stand / blink / up（ふみきって上がる）/ fall（おりる）/ float（星にのって考える）/ think（立って考える）/ joy（よろこぶ）。
 * 飛び方・着地・しぐさの動きは moves.js、描くのは renderchara.js。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var Art = NB.Art, H = Art._, mk = H.mk, ell = H.ell, rrect = H.rrect, starPath = H.starPath, lin = H.lin, rad = H.rad;
  var INK = Art.INK, PI = Math.PI;
  var POSES = ['stand', 'blink', 'up', 'fall', 'float', 'think', 'joy'];
  var ME = '#ff6b9a', MED = '#b84a6e';              // プレイヤーの色（首わ・ちょうネクタイ・のりものの線）と、その かげの色

  function E(x, y, rx, ry, rot) { return function (g) { ell(g, x, y, rx, ry, rot); }; }
  function P(fill, path) { return { fill: fill, path: path }; }
  function poly(pts) { return function (g) { g.beginPath(); for (var i = 0; i < pts.length; i++) if (i) g.lineTo(pts[i][0], pts[i][1]); else g.moveTo(pts[i][0], pts[i][1]); g.closePath(); }; }
  function fill(g, c, path) { g.fillStyle = c; path(g); g.fill(); }
  // 太い線の手足（ふちどりつき）。pts ＝ [x0,y0, cx,cy, x1,y1]
  function limb(g, p, w, col) {
    g.lineCap = 'round';
    function line() { g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[2], p[3], p[4], p[5]); g.stroke(); }
    g.strokeStyle = INK; g.lineWidth = w + 5; line();
    g.strokeStyle = col; g.lineWidth = w; line();
  }

  // 顔。eyes: open / happy（∩）/ shut（まばたき・まんぞく）/ down / look（上を見る）/ wide（びっくり）。mouth: smile / open / o / none
  function drawFace(g, cx, cy, s, o) {
    var i, x, dy, big = o.eyes === 'wide' ? 1.18 : 1;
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
        dy = o.eyes === 'down' ? 1.4 * s : o.eyes === 'look' ? -1.6 * s : 0;
        g.fillStyle = INK; ell(g, x, cy + dy, 3.6 * s * big, 5 * s * big); g.fill();
        g.fillStyle = '#ffffff';
        ell(g, x + (o.eyes === 'look' ? 0.8 : -1.1) * s, cy - 1.8 * s + dy * 1.3, 1.4 * s * big, 1.7 * s * big); g.fill();
        ell(g, x + (o.eyes === 'look' ? -1.2 : 1.3) * s, cy + 2.2 * s + dy, 0.75 * s, 0.85 * s); g.fill();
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
    } else if (o.mouth === 'cat') {
      g.strokeStyle = INK; g.lineWidth = 1.9 * s;
      g.beginPath(); g.arc(cx - 2.9 * s, my - 0.4 * s, 2.9 * s, 0.05 * PI, 0.95 * PI); g.stroke();
      g.beginPath(); g.arc(cx + 2.9 * s, my - 0.4 * s, 2.9 * s, 0.05 * PI, 0.95 * PI); g.stroke();
    } else if (o.mouth !== 'none') {
      g.strokeStyle = INK; g.lineWidth = 1.9 * s;
      g.beginPath(); g.arc(cx, my - 0.6 * s, 3.5 * s, 0.14 * PI, 0.86 * PI); g.stroke();
    }
  }
  // ポーズごとの顔（ふつうの人）
  var LOOK = { stand: ['open', 'smile'], blink: ['shut', 'smile'], up: ['happy', 'open'], fall: ['down', 'o'], float: ['look', 'smile'], think: ['look', 'smile'], joy: ['happy', 'open'] };
  function face(g, name, cx, cy, s, o) { var l = (o.look && o.look[name]) || LOOK[name]; drawFace(g, cx, cy, s, { eyes: l[0], mouth: o.beak ? 'none' : l[1] === 'smile' && o.cat ? 'cat' : l[1], cheek: o.cheek, gap: o.gap, mouthY: o.mouthY }); }

  // 絵は、はじめて使うときに1まいずつ描く（9 人 × 7 ポーズを起動時に ぜんぶ描かない）
  function lazy(obj, key, make) {
    var v = null;
    Object.defineProperty(obj, key, { enumerable: true, configurable: true, get: function () { return v || (v = make()); } });
  }
  var REST = { tail: 0, wing: 0, arm: 0, legs: 1, flame: 0, sweep: 0, leaf: 0, t: 0 };
  function chara(w, h, o, draw) {
    o.w = w; o.h = h; o.poses = {}; o.bare = {};
    POSES.forEach(function (name) {
      lazy(o.bare, name, function () { return mk(w, h, function (g) { draw(g, name); }); });
      lazy(o.poses, name, function () {
        return mk(w, h, function (g) {
          var q = Object.assign({}, REST, { pose: name, tail: 0.25, wing: name === 'up' || name === 'joy' ? 0.7 : 0, flame: name === 'up' || name === 'joy' ? 0.64 : 0, legs: name === 'up' ? 0 : 1, sweep: name === 'up' ? 1 : 0 });
          if (o.back) o.back(g, q);
          g.drawImage(o.bare[name], 0, 0, w, h);
          if (o.front) o.front(g, q);
        });
      });
    });
    lazy(o, 'body', function () { return o.poses.stand; });
    return o;
  }

  // ---------------------------------------------------------------- うさぎ：まっ白で まんまる。長い耳と、長いマフラー
  var BUN = {
    stand: { aL: [31, 73, 0.5, 6.4, 10.5], aR: [77, 73, -0.5, 6.4, 10.5], fL: [42, 91, 0, 11.5, 6.2], fR: [66, 91, 0, 11.5, 6.2], b: [54, 73, 22.5, 19.5] },
    up: { aL: [22, 48, -0.55, 6.2, 11.5], aR: [86, 48, 0.55, 6.2, 11.5], fL: [45, 92, 0.3, 6.6, 10.5], fR: [63, 92, -0.3, 6.6, 10.5], b: [54, 72, 21, 21] },
    fall: { aL: [23, 64, 1.15, 6.2, 11.5], aR: [85, 64, -1.15, 6.2, 11.5], fL: [38, 89, 0.75, 6.8, 10.5], fR: [70, 89, -0.75, 6.8, 10.5], b: [54, 72, 23, 19] },
    float: { aL: [39, 70, -0.9, 6.2, 10], aR: [69, 70, 0.9, 6.2, 10], fL: [36, 91, -0.2, 12, 6.4], fR: [72, 91, 0.2, 12, 6.4], b: [54, 75, 23, 18] },
    think: { aL: [40, 69, -1.0, 6.2, 10], aR: [77, 75, -0.4, 6.2, 10], fL: [42, 91, 0, 11.5, 6.2], fR: [66, 91, 0, 11.5, 6.2], b: [54, 73, 22.5, 19.5] },
  };
  function usagi() {
    var FUR = '#ffffff', SH = 'rgba(170,192,240,0.55)';
    var o = chara(108, 110, { ax: 54, ay: 96, top: 130, mid: 46, neck: [54, 61], trail: 'scarf', earAt: [[40, 21], [68, 21]] }, function (g, name) {
      var Q = BUN[name] || (name === 'joy' ? BUN.up : BUN.stand), b = Q.b;
      H.outlined(g, [
        P(FUR, E(Q.fL[0], Q.fL[1], Q.fL[3], Q.fL[4], Q.fL[2])), P(FUR, E(Q.fR[0], Q.fR[1], Q.fR[3], Q.fR[4], Q.fR[2])),
        P(FUR, E(34, 80, 6.5, 6)), P(FUR, E(b[0], b[1], b[2], b[3])), P(FUR, E(54, 38, 30, 27)),
        P(FUR, E(Q.aL[0], Q.aL[1], Q.aL[3], Q.aL[4], Q.aL[2])), P(FUR, E(Q.aR[0], Q.aR[1], Q.aR[3], Q.aR[4], Q.aR[2])),
      ], 2.6);
      fill(g, SH, E(b[0], b[1] + b[3] * 0.62, b[2] * 0.72, b[3] * 0.3)); fill(g, SH, E(54, 59, 19, 5));
      g.strokeStyle = 'rgba(39,51,110,0.3)'; g.lineWidth = 1.5;
      [Q.aL, Q.aR].forEach(function (a) { ell(g, a[0], a[1], a[3], a[4], a[2]); g.stroke(); });
      face(g, name, 54, 38, 1, { cheek: 'rgba(255,140,170,0.6)', mouthY: 6.6 });
      fill(g, '#ff9fb8', E(54, 42.3, 2.7, 2));
    });
    // 耳：えらぶ画面の絵（足もとから上 130 までの わく）に入る長さ
    lazy(o, 'ear', function () {
      return mk(28, 52, function (g) {
        H.outlined(g, [P(FUR, E(14, 27, 9, 23))], 2.6);
        g.fillStyle = lin(g, 0, 8, 0, 46, [0, '#ffb3c9', 1, '#ffd3de']); ell(g, 14, 27.5, 4.3, 16.5); g.fill();
      });
    });
    return o;
  }

  // ---------------------------------------------------------------- ねこ：すわる・びよーんと のびる・まるまる・ムササビみたいに ひらく。鈴つきの首わ
  function neko() {
    var FUR = '#ffb347', DARK = '#e88a1e', CREAM = '#fff4dd';
    function ears(x, y, s, ang) {                       // 頭のまん中から
      return [-1, 1].map(function (d) { return function (g) { g.save(); g.translate(x, y); g.rotate(ang || 0); g.beginPath(); g.moveTo(d * 8 * s, -21 * s); g.quadraticCurveTo(d * 21 * s, -46 * s, d * 27 * s, -39 * s); g.quadraticCurveTo(d * 33 * s, -22 * s, d * 28 * s, -8 * s); g.closePath(); g.restore(); }; });
    }
    function head(g, name, x, y, s, look) {
      [-1, 1].forEach(function (d) { g.fillStyle = '#ff9fb5'; g.beginPath(); g.moveTo(x + d * 13.5 * s, y - 21 * s); g.quadraticCurveTo(x + d * 21 * s, y - 36 * s, x + d * 24.5 * s, y - 32 * s); g.quadraticCurveTo(x + d * 27.5 * s, y - 23 * s, x + d * 25 * s, y - 14 * s); g.closePath(); g.fill(); });
      fill(g, CREAM, E(x, y + 9 * s, 18 * s, 12 * s));
      g.strokeStyle = DARK; g.lineWidth = 3 * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 7 * s, y - 24 * s); g.lineTo(x - 6 * s, y - 16 * s); g.moveTo(x, y - 25 * s); g.lineTo(x, y - 16 * s); g.moveTo(x + 7 * s, y - 24 * s); g.lineTo(x + 6 * s, y - 16 * s); g.stroke();
      g.lineWidth = 2.6 * s; [-1, 1].forEach(function (d) { g.beginPath(); g.moveTo(x + d * 29 * s, y + 1 * s); g.lineTo(x + d * 22 * s, y + 2 * s); g.moveTo(x + d * 28 * s, y + 8 * s); g.lineTo(x + d * 22 * s, y + 7.5 * s); g.stroke(); });
      face(g, name, x, y, s, { cheek: 'rgba(255,120,120,0.5)', mouthY: 6.6, cat: true, look: look });
      fill(g, '#ff8fa6', E(x, y + 4.4 * s, 2.7 * s, 2 * s));
    }
    // 首わ（プレイヤーの色）と 金の鈴
    function collar(g, x, y, w) {
      g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 9; g.beginPath(); g.moveTo(x - w, y - 2); g.quadraticCurveTo(x, y + 6, x + w, y - 2); g.stroke();
      g.strokeStyle = ME; g.lineWidth = 5; g.stroke();
      g.fillStyle = INK; ell(g, x, y + 7, 6.6, 6.6); g.fill(); g.fillStyle = '#ffd23e'; ell(g, x, y + 7, 4.6, 4.6); g.fill(); g.fillStyle = INK; ell(g, x, y + 8.6, 1.4, 1.4); g.fill(); g.fillStyle = 'rgba(255,255,255,0.8)'; ell(g, x - 1.4, y + 5.2, 1.4, 1); g.fill();
    }
    // しっぽ：付け根 (x,y) から、かたむき a でゆれる S の字
    function tail(g, x, y, a, len, w, up) {
      var s = Math.sin(a), c = Math.cos(a), x2 = x + 20 + 10 * s, y2 = y - 4, x1 = x + 24 + 26 * s, y1 = y - len;
      g.lineCap = 'round';
      function line() { g.beginPath(); g.moveTo(x, y); if (up) g.bezierCurveTo(x + 4, y - len * 0.4, x + 16 * s, y - len * 0.6, x + 20 * s, y - len); else g.bezierCurveTo(x2 + 8, y2, x2 + 14, y - len * 0.6, x1, y1); g.stroke(); }
      g.strokeStyle = INK; g.lineWidth = w + 5.2; line(); g.strokeStyle = FUR; g.lineWidth = w; line();
      g.setLineDash([5, 12]); g.lineCap = 'butt'; g.strokeStyle = DARK; g.lineWidth = w; line(); g.setLineDash([]);
      return c;
    }
    return chara(138, 142, { ax: 62, ay: 126, top: 122, mid: 52, neck: [62, 84], trail: 'ribbon', noScarf: true,
      back: function (g, q) {
        var p = q.pose;
        if (p === 'joy') return;
        if (p === 'up') tail(g, 68, 112, q.tail * 0.6, -16, 9);
        else if (p === 'fall') tail(g, 62, 92, q.tail, 62, 12, true);
        else tail(g, p === 'float' ? 88 : 80, p === 'float' ? 114 : 116, q.tail, p === 'float' ? 34 : 46, 9.5);
      },
      front: function (g, q) {
        if (q.pose !== 'think') return;                 // 顔を あらう手
        var a = q.arm, hx = 82 - 6 * a, hy = 70 - 13 * a;
        limb(g, [82, 98, 92, 86, hx, hy], 11, FUR); fill(g, CREAM, E(hx, hy, 4.6, 4.6));
      },
    }, function (g, name) {
      var i, a;
      if (name === 'joy') {                             // まるまって ころん
        H.outlined(g, ears(62, 84, 0.78).concat([ ]).map(function (f) { return P(FUR, f); }).concat([P(FUR, E(62, 88, 34, 33))]), 2.6);
        fill(g, CREAM, E(62, 106, 20, 12));
        g.strokeStyle = DARK; g.lineWidth = 4; g.lineCap = 'round'; for (i = 0; i < 3; i++) { a = -0.35 + i * 0.32; g.beginPath(); g.arc(62, 88, 30, a, a + 0.12); g.stroke(); g.beginPath(); g.arc(62, 88, 30, PI - a - 0.12, PI - a); g.stroke(); }
        head(g, name, 62, 80, 0.78);
        limb(g, [44, 114, 62, 126, 82, 112], 9, FUR);
        return;
      }
      if (name === 'up') {                              // びよーん
        g.translate(0, 3);
        limb(g, [50, 104, 48, 114, 46, 122], 11, FUR); limb(g, [74, 104, 76, 114, 78, 122], 11, FUR);
        limb(g, [48, 62, 22, 54, 20, 18], 11, FUR); limb(g, [76, 62, 102, 54, 104, 18], 11, FUR);
        H.outlined(g, ears(62, 40, 0.92).map(function (f) { return P(FUR, f); }).concat([P(FUR, function (g) { rrect(g, 45, 48, 34, 62, 17); }), P(FUR, E(62, 40, 28, 24))]), 2.6);
        fill(g, CREAM, function (g) { rrect(g, 53, 68, 18, 38, 9); });
        g.strokeStyle = DARK; g.lineWidth = 3.4; g.lineCap = 'round'; for (i = 0; i < 3; i++) { g.beginPath(); g.moveTo(46.5, 76 + i * 9); g.lineTo(51, 77 + i * 9); g.moveTo(77.5, 76 + i * 9); g.lineTo(73, 77 + i * 9); g.stroke(); }
        head(g, name, 62, 40, 0.92); collar(g, 62, 64, 14);
        fill(g, CREAM, E(20, 17, 4.4, 4.4)); fill(g, CREAM, E(104, 17, 4.4, 4.4));
        return;
      }
      if (name === 'fall') {                            // ムササビ
        [[40, 84, 26, 74, 14, 60], [84, 84, 98, 74, 110, 60], [44, 104, 32, 112, 22, 122], [80, 104, 92, 112, 102, 122]].forEach(function (p) { limb(g, p, 11, FUR); });
        fill(g, FUR, poly([[34, 78], [22, 68], [28, 114], [44, 108]])); fill(g, FUR, poly([[90, 78], [102, 68], [96, 114], [80, 108]]));
        H.outlined(g, ears(62, 62, 0.95).map(function (f) { return P(FUR, f); }).concat([P(FUR, E(62, 94, 27, 19)), P(FUR, E(62, 62, 29, 24))]), 2.6);
        fill(g, CREAM, E(62, 98, 15, 11));
        head(g, name, 62, 62, 0.95, { fall: ['wide', 'o'] }); collar(g, 62, 86, 15);
        return;
      }
      if (name === 'float') {                           // 香箱ずわり
        H.outlined(g, ears(62, 78, 0.92).map(function (f) { return P(FUR, f); }).concat([P(FUR, function (g) { rrect(g, 24, 86, 78, 38, 19); }), P(FUR, E(62, 78, 29, 24))]), 2.6);
        fill(g, CREAM, E(50, 117, 8.5, 5.4)); fill(g, CREAM, E(74, 117, 8.5, 5.4));
        g.strokeStyle = DARK; g.lineWidth = 3.4; g.lineCap = 'round'; [30, 37, 88, 95].forEach(function (x) { g.beginPath(); g.moveTo(x, 90); g.lineTo(x + (x < 62 ? 2 : -2), 98); g.stroke(); });
        head(g, name, 62, 78, 0.92); collar(g, 62, 102, 15);
        return;
      }
      // すわる（前足をそろえて）
      H.outlined(g, ears(62, 58, 1).map(function (f) { return P(FUR, f); }).concat([
        P(FUR, E(37, 118, 11, 6.4)), P(FUR, E(87, 118, 11, 6.4)), P(FUR, E(62, 104, 28, 20)), P(FUR, E(62, 90, 19, 24)), P(FUR, E(54, 118, 8, 6.6)), P(FUR, E(70, 118, 8, 6.6)), P(FUR, E(62, 58, 30, 25))]), 2.6);
      fill(g, CREAM, E(62, 98, 12, 16));
      g.strokeStyle = 'rgba(160,80,10,0.45)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(62, 106); g.lineTo(62, 121); g.stroke();
      g.strokeStyle = DARK; g.lineWidth = 3.4; g.lineCap = 'round'; [[36, 99], [35, 107], [88, 99], [89, 107]].forEach(function (p) { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] + (p[0] < 62 ? 6 : -6), p[1] + 1); g.stroke(); });
      head(g, name, 62, 58, 1, { think: ['shut', 'smile'] }); collar(g, 62, 83, 15);
    });
  }

  // ---------------------------------------------------------------- ペンギン：ひこうきのりの ゴーグル。飛べないので 体ごと つっこむ・はねを ばたばた・おなかで すべる
  function penguin() {
    var NAVY = '#2f3f8f', OR = '#ffa52e', EDGE = '#c96f0a';
    function beak(g, x, y, open) {
      g.fillStyle = OR; g.strokeStyle = EDGE; g.lineWidth = 1.6; g.lineJoin = 'round';
      if (open) {
        g.fillStyle = '#a93a5c'; poly([[x - 5, y + 3], [x + 5, y + 3], [x, y + 11]])(g); g.fill();
        g.fillStyle = OR; g.beginPath(); g.moveTo(x - 5, y + 6); g.quadraticCurveTo(x, y + 14, x + 5, y + 6); g.lineTo(x, y + 9.5); g.closePath(); g.fill(); g.stroke();
        poly([[x - 6.8, y - 0.5], [x + 6.8, y - 0.5], [x, y + 5]])(g); g.fill(); g.stroke();
      } else { poly([[x - 6.5, y], [x + 6.5, y], [x, y + 8]])(g); g.fill(); g.stroke(); }
    }
    function goggles(g, x, y, s) {                      // おでこの ゴーグル（バンドはプレイヤーの色）
      g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 8 * s; g.beginPath(); g.moveTo(x - 26 * s, y + 4 * s); g.quadraticCurveTo(x, y - 5 * s, x + 26 * s, y + 4 * s); g.stroke();
      g.strokeStyle = ME; g.lineWidth = 4.4 * s; g.stroke();
      [-1, 1].forEach(function (d) { g.fillStyle = INK; ell(g, x + d * 10 * s, y - 1 * s, 10.4 * s, 8.4 * s); g.fill(); g.fillStyle = '#d9a441'; ell(g, x + d * 10 * s, y - 1 * s, 8.6 * s, 6.8 * s); g.fill(); g.fillStyle = '#9fe2ff'; ell(g, x + d * 10 * s, y - 1 * s, 6.6 * s, 5 * s); g.fill(); g.fillStyle = 'rgba(255,255,255,0.85)'; ell(g, x + d * 10 * s - 2 * s, y - 2.6 * s, 2.4 * s, 1.3 * s, -0.4); g.fill(); });
    }
    function wing(g, x, y, d, a, len) {                 // d ＝ −1 左 / 1 右。a ＝ 0 下げる 〜 1 ま上
      g.save(); g.translate(x, y); g.rotate(-d * (0.35 + a * 2.2));
      H.outlined(g, [P(NAVY, function (g) { g.beginPath(); g.moveTo(-7, -3); g.quadraticCurveTo(-9, len * 0.6, 0, len); g.quadraticCurveTo(9, len * 0.6, 7, -3); g.closePath(); })], 2.6); g.restore();
    }
    function belly(g, name) {                            // おなかで すべる（よこ向き。進むほう＝右）
      H.outlined(g, [P(OR, E(16, 96, 13, 5, -0.25)), P(OR, E(17, 106, 13, 5, 0.1)), P(NAVY, E(56, 98, 40, 17)), P(NAVY, E(92, 82, 24, 22))], 2.6);
      fill(g, '#ffffff', function (g) { g.beginPath(); g.moveTo(26, 105); g.quadraticCurveTo(58, 118, 92, 106); g.quadraticCurveTo(112, 100, 113, 84); g.quadraticCurveTo(100, 68, 88, 82); g.quadraticCurveTo(82, 98, 26, 105); g.closePath(); });
      goggles(g, 92, 66, 0.74);
      drawFace(g, 98, 82, 0.92, { eyes: name === 'float' ? 'look' : 'happy', mouth: 'none', cheek: 'rgba(255,140,170,0.6)', gap: 8 });
      g.fillStyle = OR; g.strokeStyle = EDGE; g.lineWidth = 1.6; poly([[102, 85], [122, 89], [103, 94]])(g); g.fill(); g.stroke();
    }
    return chara(126, 128, { ax: 62, ay: 113, top: 116, mid: 54, neck: [62, 74], trail: 'water', noScarf: true,
      back: function (g, q) {
        var p = q.pose;
        if (p === 'up') { wing(g, 41, 62, -1, 0.02, 34); wing(g, 83, 62, 1, 0.02, 34); } else if (p === 'float') return;
        else { wing(g, 37, 70, -1, q.wing, 33); if (p !== 'think') wing(g, 87, 70, 1, q.wing, 33); }
      },
      front: function (g, q) {
        if (q.pose === 'float') { g.save(); g.translate(60, 92); g.rotate(2.1 + 0.3 * q.wing); H.outlined(g, [P('#3c4da3', E(12, 0, 17, 6.4))], 2.6); g.restore(); }
        if (q.pose === 'think') { g.save(); g.translate(86, 74); g.rotate(-2.1 - 0.12 * q.arm); H.outlined(g, [P(NAVY, E(0, 12, 6.6, 14))], 2.6); g.restore(); }      // あごに手
      },
    }, function (g, name) {
      if (name === 'float') { belly(g, name); return; }
      if (name === 'up') {                              // 上を向いた 弾丸：くちばしが てっぺん
        H.outlined(g, [P(OR, E(53, 110, 5, 11, 0.12)), P(OR, E(71, 110, 5, 11, -0.12)), P(NAVY, function (g) { g.beginPath(); g.moveTo(62, 10); g.bezierCurveTo(88, 20, 92, 62, 80, 100); g.quadraticCurveTo(62, 114, 44, 100); g.bezierCurveTo(32, 62, 36, 20, 62, 10); g.closePath(); })], 2.6);
        fill(g, '#ffffff', function (g) { g.beginPath(); g.moveTo(62, 26); g.bezierCurveTo(78, 28, 80, 66, 72, 98); g.quadraticCurveTo(62, 105, 52, 98); g.bezierCurveTo(44, 66, 46, 28, 62, 26); g.closePath(); });
        g.fillStyle = OR; g.strokeStyle = EDGE; g.lineWidth = 1.6; poly([[54, 24], [70, 24], [62, 5]])(g); g.fill(); g.stroke();
        goggles(g, 62, 38, 0.86);
        drawFace(g, 62, 52, 0.9, { eyes: 'happy', mouth: 'none', cheek: 'rgba(255,140,170,0.6)', gap: 9 });
        return;
      }
      var fall = name === 'fall';
      H.outlined(g, [P(OR, E(50, 110, 11.5, 5.4, fall ? 0.5 : 0)), P(OR, E(74, 110, 11.5, 5.4, fall ? -0.5 : 0)), P(NAVY, E(62, 80, 28, 30)), P(NAVY, E(62, 48, 29, 26))], 2.6);
      g.fillStyle = '#ffffff'; ell(g, 62, 85, 20, 23); g.fill(); ell(g, 51.5, 52, 13, 14); g.fill(); ell(g, 72.5, 52, 13, 14); g.fill();
      fill(g, 'rgba(170,192,240,0.55)', E(62, 100, 15, 6));
      goggles(g, 62, 31, 0.95);
      face(g, name, 62, 50, 1, { beak: true, cheek: 'rgba(255,140,170,0.6)', gap: 9.5, look: { fall: ['wide', 'o'] } });
      beak(g, 62, 55.5, name === 'joy' || fall);
      // ちょうネクタイ
      g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 4.4; g.fillStyle = ME; [-1, 1].forEach(function (d) { poly([[62, 73], [62 + d * 12, 67], [62 + d * 12, 79]])(g); g.stroke(); }); [-1, 1].forEach(function (d) { poly([[62, 73], [62 + d * 12, 67], [62 + d * 12, 79]])(g); g.fill(); }); g.fillStyle = MED; ell(g, 62, 73, 3.2, 3.6); g.fill();
    });
  }

  // ---------------------------------------------------------------- きつね：頭に葉っぱ。きつね火に ばけて飛び、葉っぱの かさで おりる。大きな しっぽ
  function kitsune() {
    var FUR = '#ff8a2b', CREAM = '#fff8ee', SOCK = '#7a3b12', LEAF = '#57c26a';
    function ears(x, y, s) { return [-1, 1].map(function (d) { return P(FUR, function (g) { g.beginPath(); g.moveTo(x + d * 6 * s, y - 20 * s); g.quadraticCurveTo(x + d * 19 * s, y - 54 * s, x + d * 26 * s, y - 45 * s); g.quadraticCurveTo(x + d * 32 * s, y - 26 * s, x + d * 27 * s, y - 6 * s); g.closePath(); }); }); }
    // ほおの とがった 三角の顔
    function headPath(x, y, s) { return function (g) { g.beginPath(); g.moveTo(x, y + 25 * s); g.bezierCurveTo(x - 13 * s, y + 25 * s, x - 22 * s, y + 16 * s, x - 36 * s, y + 9 * s); g.bezierCurveTo(x - 32 * s, y - 2 * s, x - 30 * s, y - 25 * s, x, y - 25 * s); g.bezierCurveTo(x + 30 * s, y - 25 * s, x + 32 * s, y - 2 * s, x + 36 * s, y + 9 * s); g.bezierCurveTo(x + 22 * s, y + 16 * s, x + 13 * s, y + 25 * s, x, y + 25 * s); g.closePath(); }; }
    function head(g, name, x, y, s, look) {
      g.fillStyle = SOCK; [-1, 1].forEach(function (d) { g.beginPath(); g.moveTo(x + d * 14 * s, y - 33 * s); g.quadraticCurveTo(x + d * 21 * s, y - 47 * s, x + d * 25 * s, y - 42 * s); g.quadraticCurveTo(x + d * 28 * s, y - 34 * s, x + d * 28 * s, y - 25 * s); g.closePath(); g.fill(); });
      fill(g, CREAM, function (g) { g.beginPath(); g.moveTo(x - 33 * s, y + 9 * s); g.quadraticCurveTo(x - 14 * s, y - 2 * s, x, y + 7 * s); g.quadraticCurveTo(x + 14 * s, y - 2 * s, x + 33 * s, y + 9 * s); g.bezierCurveTo(x + 20 * s, y + 15 * s, x + 12 * s, y + 23 * s, x, y + 23 * s); g.bezierCurveTo(x - 12 * s, y + 23 * s, x - 20 * s, y + 15 * s, x - 33 * s, y + 9 * s); g.closePath(); });
      face(g, name, x, y - 2 * s, s, { cheek: 'rgba(255,110,90,0.45)', mouthY: 11, gap: 11, look: look });
      fill(g, INK, E(x, y + 6 * s, 3.4 * s, 2.5 * s));
    }
    function leaf(g, x, y, s, rot) {                    // 頭の葉っぱ
      g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
      H.outlined(g, [P(LEAF, function (g) { g.beginPath(); g.moveTo(-15, 2); g.quadraticCurveTo(-6, -13, 16, -4); g.quadraticCurveTo(6, 10, -15, 2); g.closePath(); })], 2.2);
      g.strokeStyle = '#2f8a58'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-13, 2); g.quadraticCurveTo(0, -3, 13, -3.5); g.stroke(); g.restore();
    }
    // しっぽ：ふっくら。q ＝ 1 で「？」の形
    function tail(g, x, y, a, s, q) {
      g.save(); g.translate(x, y); g.rotate(a * 0.35); g.scale(s, s);
      if (q) {                                           // はてなの形に まげる
        g.lineCap = 'round'; function hook() { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(16, -4, 24, -14, 22, -26); g.bezierCurveTo(21, -34, 34, -36, 36, -46); g.bezierCurveTo(38, -60, 16, -62, 14, -48); g.stroke(); }
        g.strokeStyle = INK; g.lineWidth = 19; hook(); g.strokeStyle = FUR; g.lineWidth = 14; hook();
        g.strokeStyle = CREAM; g.lineWidth = 12; g.beginPath(); g.moveTo(19, -57); g.quadraticCurveTo(13.5, -54, 14, -48); g.stroke();
      } else {
        H.outlined(g, [P(FUR, function (g) { g.beginPath(); g.moveTo(-3, 4); g.bezierCurveTo(26, 10, 48, -14, 32, -56); g.bezierCurveTo(8, -44, 14, -20, -5, -11); g.closePath(); })], 2.6);
        fill(g, CREAM, function (g) { g.beginPath(); g.moveTo(32, -56); g.bezierCurveTo(38, -42, 38.5, -36, 37.6, -28); g.quadraticCurveTo(30, -33, 25, -29); g.quadraticCurveTo(21, -37, 15, -36); g.quadraticCurveTo(20, -49, 32, -56); g.closePath(); });
      }
      g.restore();
    }
    return chara(136, 136, { ax: 62, ay: 121, top: 118, mid: 52, neck: [62, 82], trail: 'fire', noScarf: true,
      back: function (g, q) {
        var p = q.pose;
        if (p === 'up') return;
        if (p === 'fall') { tail(g, 76, 96, 0.5 + q.tail, 0.86); return; }
        tail(g, 80, 108, q.tail, p === 'joy' ? 1.08 : 1, p === 'think' || p === 'float');
      },
      front: function (g, q) {
        if (q.pose === 'up' || q.pose === 'fall') return;
        if (!q.hat) leaf(g, 60, (q.pose === 'float' ? 64 : 58) - 25 - 9 * q.leaf, 1, -0.2 + 0.5 * q.leaf + q.tail * 0.1);
        if (q.pose === 'think') limb(g, [78, 98, 86, 88, 74 - 2 * q.arm, 80 - 2 * q.arm], 9, SOCK);     // あごに手
      },
    }, function (g, name) {
      if (name === 'up') {                              // きつね火：青い ほのおの玉に、きつねの顔
        [['#3aa8ff', 1], ['#7fe0ff', 0.78], ['#e6fbff', 0.52]].forEach(function (c, i) {
          function fl(g) {                                // 上は まるく、下は 3すじの ほのお
            var s = c[1], x = 62, y = 56; function X(a) { return x + a * s; } function Y(a) { return y + a * s; }
            g.beginPath(); g.moveTo(X(-6), Y(-46)); g.bezierCurveTo(X(38), Y(-50), X(56), Y(-10), X(46), Y(22)); g.quadraticCurveTo(X(42), Y(40), X(52), Y(56)); g.quadraticCurveTo(X(28), Y(52), X(22), Y(34));
            g.quadraticCurveTo(X(16), Y(52), X(4), Y(68)); g.quadraticCurveTo(X(-10), Y(54), X(-12), Y(36)); g.quadraticCurveTo(X(-22), Y(50), X(-42), Y(48)); g.quadraticCurveTo(X(-34), Y(32), X(-42), Y(16)); g.bezierCurveTo(X(-54), Y(-14), X(-40), Y(-44), X(-6), Y(-46)); g.closePath();
          }
          if (!i) { fl(g); g.strokeStyle = INK; g.lineWidth = 5.2; g.stroke(); }
          fill(g, c[0], fl);
        });
        H.outlined(g, ears(62, 60, 0.72).concat([P(FUR, headPath(62, 60, 0.72))]), 2.4);
        head(g, name, 62, 60, 0.72);
        return;
      }
      if (name === 'fall') {                            // 葉っぱの かさ
        limb(g, [50, 88, 44, 70, 50, 52], 9, SOCK); limb(g, [74, 88, 80, 70, 74, 52], 9, SOCK);
        H.outlined(g, [P(LEAF, function (g) { g.beginPath(); g.moveTo(6, 40); g.quadraticCurveTo(16, 8, 62, 5); g.quadraticCurveTo(108, 8, 118, 40); g.quadraticCurveTo(102, 32, 90, 38); g.quadraticCurveTo(76, 30, 62, 38); g.quadraticCurveTo(48, 30, 34, 38); g.quadraticCurveTo(22, 32, 6, 40); g.closePath(); })], 2.6);
        g.strokeStyle = '#2f8a58'; g.lineWidth = 2; [[62, 6, 62, 36], [58, 7, 32, 34], [66, 7, 92, 34]].forEach(function (l) { g.beginPath(); g.moveTo(l[0], l[1]); g.lineTo(l[2], l[3]); g.stroke(); });
        fill(g, 'rgba(255,255,255,0.35)', E(44, 17, 20, 4.4, -0.3));
        H.outlined(g, [P(SOCK, E(53, 118, 6.4, 9, 0.2)), P(SOCK, E(71, 118, 6.4, 9, -0.2)), P(FUR, E(62, 100, 17, 17))].concat(ears(62, 78, 0.8)).concat([P(FUR, headPath(62, 78, 0.8))]), 2.6);
        fill(g, CREAM, E(62, 106, 9, 9));
        head(g, name, 62, 78, 0.8, { fall: ['down', 'smile'] });
        return;
      }
      if (name === 'float') {                           // あぐらで うでぐみ
        H.outlined(g, [P(SOCK, E(42, 116, 16, 6.4, -0.12)), P(SOCK, E(82, 116, 16, 6.4, 0.12)), P(FUR, E(62, 100, 21, 19))].concat(ears(62, 64, 1)).concat([P(FUR, headPath(62, 64, 1))]), 2.6);
        fill(g, CREAM, E(62, 108, 12, 9));
        limb(g, [44, 98, 58, 106, 76, 99], 8.5, SOCK); limb(g, [80, 98, 66, 105, 50, 100], 8.5, SOCK);
        head(g, name, 62, 64, 1, { float: ['shut', 'smile'] });
        return;
      }
      // 立つ：ほっそりした体に、こい色の くつした
      var up = name === 'joy';
      if (up) { limb(g, [48, 94, 26, 98, 16, 80], 9, SOCK); limb(g, [76, 94, 98, 98, 108, 80], 9, SOCK); }
      H.outlined(g, [P(SOCK, E(51, 117, 10, 5.6)), P(SOCK, E(73, 117, 10, 5.6)), P(FUR, function (g) { g.beginPath(); g.moveTo(52, 78); g.bezierCurveTo(42, 90, 38, 110, 44, 116); g.lineTo(80, 116); g.bezierCurveTo(86, 110, 82, 90, 72, 78); g.closePath(); })].concat(ears(62, 58, 1)).concat([P(FUR, headPath(62, 58, 1))]), 2.6);
      fill(g, CREAM, function (g) { g.beginPath(); g.moveTo(52, 80); g.quadraticCurveTo(62, 92, 72, 80); g.quadraticCurveTo(76, 100, 62, 108); g.quadraticCurveTo(48, 100, 52, 80); g.closePath(); });
      if (!up) { limb(g, [48, 92, 44, 102, 48, 110], 8.5, SOCK); if (name !== 'think') limb(g, [76, 92, 80, 102, 76, 110], 8.5, SOCK); }
      head(g, name, 62, 58, 1);
    });
  }

  // ---------------------------------------------------------------- ドラゴン：つばさで はばたく。星の ほのお
  function doragon() {
    var BODY = '#46c7a4', DARK = '#2a9a86', BEL = '#fff2c0', HORN = '#ffd23e';
    function wing(g, d, a) {                            // d ＝ −1 左 / 1 右。a ＝ −1 下 〜 1 上
      g.save(); g.translate(66 + d * 16, 74); g.scale(d, 1); g.rotate(-a * 0.75);
      H.outlined(g, [P(ME, function (g) { g.beginPath(); g.moveTo(-4, 4); g.quadraticCurveTo(14, -34, 46, -34); g.quadraticCurveTo(40, -20, 45, -8); g.quadraticCurveTo(34, -10, 32, 4); g.quadraticCurveTo(22, 0, 18, 14); g.quadraticCurveTo(8, 8, -4, 12); g.closePath(); })], 2.6);
      g.strokeStyle = MED; g.lineWidth = 2.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 4); g.quadraticCurveTo(16, -26, 42, -31); g.moveTo(6, 0); g.quadraticCurveTo(24, -16, 41, -10); g.moveTo(6, 4); g.quadraticCurveTo(18, -6, 29, 1); g.stroke(); g.restore();
    }
    function tail(g, a) {
      g.lineCap = 'round'; var x = 113 + 8 * Math.sin(a), y = 90 - 10 * Math.sin(a * 0.7);
      function line() { g.beginPath(); g.moveTo(80, 110); g.quadraticCurveTo(112, 118, x, y); g.stroke(); }
      H.outlined(g, [P(HORN, function (g) { poly([[x - 11, y + 1], [x + 1, y - 17], [x + 11, y + 4], [x, y + 1]])(g); })], 2.4);
      g.strokeStyle = INK; g.lineWidth = 17; line(); g.strokeStyle = BODY; g.lineWidth = 12; line();
    }
    return chara(132, 128, { ax: 66, ay: 121, top: 120, mid: 52, neck: [66, 84], trail: 'spark', noScarf: true,
      back: function (g, q) { tail(g, q.tail); wing(g, -1, q.wing); wing(g, 1, q.wing); },
      front: function (g, q) {
        if (q.pose === 'think') limb(g, [84, 94, 94, 88, 84 - 2 * q.arm, 78 - 3 * q.arm], 9, BODY);
      },
    }, function (g, name) {
      var up = name === 'up' || name === 'joy', fall = name === 'fall', sit = name === 'float';
      H.outlined(g, [
        P(BODY, sit ? E(46, 116, 14, 6.4, -0.1) : E(50, up ? 114 : 116, up ? 8 : 12, up ? 10 : 6.4, up ? 0.3 : 0)), P(BODY, sit ? E(86, 116, 14, 6.4, 0.1) : E(82, up ? 114 : 116, up ? 8 : 12, up ? 10 : 6.4, up ? -0.3 : 0)),
        P(HORN, poly([[48, 30], [40, 8], [58, 24]])), P(HORN, poly([[84, 30], [92, 8], [74, 24]])),
        P(DARK, poly([[60, 24], [66, 10], [72, 24]])),
        P(BODY, E(66, 96, 26, 23)), P(BODY, E(66, 50, 31, 26)), P(BODY, E(66, 64, 24, 14)),
        P(BODY, E(up || fall ? 38 : 42, up ? 82 : 94, 6.4, 10.5, up ? -0.8 : fall ? 1.1 : 0.4)),
      ].concat(name === 'think' ? [] : [P(BODY, E(up || fall ? 94 : 90, up ? 82 : 94, 6.4, 10.5, up ? 0.8 : fall ? -1.1 : -0.4))]), 2.6);
      fill(g, BEL, E(66, 101, 16, 17)); g.strokeStyle = 'rgba(200,150,60,0.6)'; g.lineWidth = 2.2; g.lineCap = 'round'; [93, 101, 109].forEach(function (y) { g.beginPath(); g.moveTo(54, y); g.quadraticCurveTo(66, y + 3, 78, y); g.stroke(); });
      fill(g, '#8fe6c8', E(66, 66, 17, 9.4));                                             // 鼻先
      fill(g, INK, E(60, 62.4, 1.7, 1.4)); fill(g, INK, E(72, 62.4, 1.7, 1.4));
      fill(g, 'rgba(255,255,255,0.35)', E(50, 34, 9, 4.6, -0.5));
      face(g, name, 66, 48, 1, { cheek: 'rgba(255,130,120,0.5)', gap: 14, mouthY: 19, look: { think: ['look', 'smile'] } });
      g.strokeStyle = '#ffffff'; g.lineWidth = 2.6; if (!up && !fall) { g.beginPath(); g.moveTo(71.5, 68); g.lineTo(70.5, 71); g.stroke(); }
    });
  }

  // ---------------------------------------------------------------- ながれ星：角を丸めた星。光の尾をひいて くるくる まわる
  function hoshi() {
    return chara(100, 100, { ax: 50, ay: 90, top: 104, mid: 40, neck: [50, 56], spin: true, noScarf: true, glowTail: true, trail: 'comet' }, function (g, name) {
      var c = 50;
      starPath(g, c, c + 2, 38, 19.5, 5);
      g.lineJoin = 'round';
      g.lineWidth = 16; g.strokeStyle = '#a8650a'; g.stroke();
      g.lineWidth = 10.5; g.strokeStyle = '#ffd23e'; g.stroke();
      g.fillStyle = lin(g, 0, 8, 0, 94, [0, '#fff8b8', 0.5, '#ffd84a', 1, '#ffa81f']); g.fill();
      g.save();
      starPath(g, c, c + 2, 38, 19.5, 5); g.clip();
      g.fillStyle = 'rgba(255,255,255,0.42)'; poly([[c, 6], [c - 26, 42], [c - 6, 44]])(g); g.fill();
      g.fillStyle = 'rgba(255,150,30,0.3)'; poly([[c + 8, 96], [c + 44, 40], [c + 44, 96]])(g); g.fill();
      g.restore();
      fill(g, 'rgba(255,255,255,0.75)', E(c - 10, c - 20, 7, 3.6, -0.55));
      face(g, name, c, c + 3, 0.9, { cheek: 'rgba(255,120,70,0.5)', gap: 9, mouthY: 5.2 });
    });
  }

  // ---------------------------------------------------------------- 紙ひこうき（顔なし）：右上へ飛ぶ、するどい形。宙返りと、つばさの かたむき
  function hikouki() {
    return chara(132, 92, { ax: 60, ay: 78, top: 84, mid: 36, neck: [26, 46], tilt: true, noScarf: true, hard: true, trail: 'lines' }, function (g) {
      var nose = [126, 14], back = [6, 34], low = [36, 82], fold = [48, 50], keel = [62, 60];
      g.lineJoin = 'round';
      g.strokeStyle = INK; g.lineWidth = 6; poly([nose, back, fold, low])(g); g.stroke();
      g.fillStyle = lin(g, 0, 14, 60, 54, [0, '#ffffff', 1, '#e3eefc']); poly([nose, back, fold])(g); g.fill();               // 上の面
      g.fillStyle = lin(g, 60, 30, 40, 82, [0, '#c9def8', 1, '#8fb3e6']); poly([nose, fold, low])(g); g.fill();                 // 下の面
      g.fillStyle = '#6f97d6'; poly([fold, low, keel])(g); g.fill();
      g.save(); poly([nose, back, fold])(g); g.clip();                                                                          // つばさの線（プレイヤーの色）
      g.fillStyle = ME; poly([[14, 33], [30, 30.5], [66, 45], [50, 50]])(g); g.fill();
      g.fillStyle = INK; poly([[36, 29.6], [41, 28.8], [76, 41.4], [71, 43.4]])(g); g.fill();
      g.restore();
      g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(nose[0], nose[1]); g.lineTo(fold[0], fold[1]); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 2; g.beginPath(); g.moveTo(118, 14.6); g.lineTo(34, 28.6); g.stroke();
    });
  }

  // ---------------------------------------------------------------- ロケット（顔なし）：まるい まど・火・おりるときに ひらく足
  function rocket() {
    function hull(g) { g.beginPath(); g.moveTo(50, 4); g.bezierCurveTo(76, 26, 76, 62, 69, 96); g.lineTo(31, 96); g.bezierCurveTo(24, 62, 24, 26, 50, 4); g.closePath(); }
    return chara(100, 140, { ax: 50, ay: 116, top: 122, mid: 58, neck: [50, 104], noScarf: true, glowTail: true, hard: true, trail: 'smoke',
      back: function (g, q) {
        var f = q.flame, l = q.legs;
        if (f > 0.02) { var fl = Art.spr.flame; g.drawImage(fl, 50 - fl.w * 0.42, 100, fl.w * 0.84, fl.h * f); }
        if (l > 0.02) [-1, 1].forEach(function (d) { limb(g, [50 + d * 14, 94, 50 + d * (18 + 10 * l), 100, 50 + d * (16 + 16 * l), 98 + 13 * l], 5, '#c7d2e6'); g.fillStyle = INK; ell(g, 50 + d * (17 + 16 * l), 100 + 13 * l, 7, 3.4); g.fill(); });
      },
    }, function (g) {
      H.outlined(g, [
        P(ME, function (g) { g.beginPath(); g.moveTo(31, 60); g.quadraticCurveTo(8, 74, 9, 102); g.lineTo(34, 94); g.closePath(); }),
        P(ME, function (g) { g.beginPath(); g.moveTo(69, 60); g.quadraticCurveTo(92, 74, 91, 102); g.lineTo(66, 94); g.closePath(); }),
        P('#7f8fae', function (g) { rrect(g, 37, 94, 26, 10, 3); }), P('#ffffff', hull)], 2.6);
      g.save(); hull(g); g.clip();
      g.fillStyle = ME; g.fillRect(0, 0, 100, 30); g.fillStyle = INK; g.fillRect(0, 30, 100, 2.4);
      g.fillStyle = '#31407f'; g.fillRect(0, 76, 100, 9); g.fillStyle = '#ffd23e'; g.fillRect(0, 85, 100, 3);
      g.fillStyle = 'rgba(120,140,200,0.32)'; g.fillRect(62, 0, 40, 122);
      g.fillStyle = 'rgba(255,255,255,0.5)'; ell(g, 36, 40, 4, 24, 0.12); g.fill();
      g.restore();
      // まど：中は 星空（顔は なし）
      ell(g, 50, 53, 14.5, 14.5); g.lineWidth = 5.6; g.strokeStyle = INK; g.stroke(); g.fillStyle = '#c7d2e6'; g.fill();
      g.fillStyle = lin(g, 0, 42, 0, 64, [0, '#16205e', 1, '#3f6fd0']); ell(g, 50, 53, 10.6, 10.6); g.fill();
      g.save(); ell(g, 50, 53, 10.6, 10.6); g.clip(); g.fillStyle = '#ffffff'; [[45, 57, 1], [54, 59, 0.9], [57, 50, 0.8], [49, 51, 0.6]].forEach(function (p) { ell(g, p[0], p[1], p[2], p[2]); g.fill(); });
      g.fillStyle = 'rgba(255,255,255,0.55)'; poly([[40, 50], [51, 41], [55, 43], [41, 57]])(g); g.fill(); g.restore();
    });
  }

  // ---------------------------------------------------------------- スターグライダー（顔なし）：上から見た、星の間を すべる船。つばさが ひらく・たたむ
  function glider() {
    function wing(g, d, k) {                            // k ＝ 0 ひろげる 〜 1 たたむ
      var tx = 58 - 26 * k, ty = 86 + 20 * k;
      H.outlined(g, [P('#e9f0ff', poly([[66 + d * 8, 48], [66 + d * tx, ty - 6], [66 + d * (tx - 2), ty + 6], [66 + d * 10, 88]]))], 2.6);
      g.fillStyle = '#9fb4e6'; poly([[66 + d * 9, 74], [66 + d * (tx - 2), ty + 2], [66 + d * (tx - 2), ty + 6], [66 + d * 10, 88]])(g); g.fill();
      g.strokeStyle = '#5ff0ff'; g.lineWidth = 3.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(66 + d * 13, 55); g.lineTo(66 + d * (tx - 3), ty - 4); g.stroke();
      g.fillStyle = ME; g.strokeStyle = INK; g.lineWidth = 2; ell(g, 66 + d * tx, ty, 3.6, 8.4, d * -0.1); g.fill(); g.stroke();
    }
    return chara(132, 124, { ax: 66, ay: 112, top: 118, mid: 56, neck: [66, 98], noScarf: true, glowTail: true, hard: true, trail: 'wings',
      back: function (g, q) {
        if (q.flame > 0.02) { g.globalAlpha = 0.95; [-1, 1].forEach(function (d) { g.fillStyle = lin(g, 0, 98, 0, 98 + 22 * q.flame, [0, 'rgba(190,255,255,1)', 1, 'rgba(70,170,255,0)']); poly([[66 + d * 7 - 5, 98], [66 + d * 7 + 5, 98], [66 + d * 7, 98 + 24 * q.flame]])(g); g.fill(); }); g.globalAlpha = 1; }
        wing(g, -1, q.sweep); wing(g, 1, q.sweep);
      },
    }, function (g) {
      H.outlined(g, [P('#31407f', poly([[56, 92], [50, 106], [60, 101]])), P('#31407f', poly([[76, 92], [82, 106], [72, 101]])),
        P('#ffffff', function (g) { g.beginPath(); g.moveTo(66, 4); g.bezierCurveTo(78, 24, 82, 60, 77, 100); g.quadraticCurveTo(66, 105, 55, 100); g.bezierCurveTo(50, 60, 54, 24, 66, 4); g.closePath(); })], 2.6);
      g.save(); g.beginPath(); g.moveTo(66, 4); g.bezierCurveTo(78, 24, 82, 60, 77, 100); g.quadraticCurveTo(66, 105, 55, 100); g.bezierCurveTo(50, 60, 54, 24, 66, 4); g.closePath(); g.clip();
      g.fillStyle = 'rgba(110,130,200,0.35)'; g.fillRect(70, 0, 30, 110); g.fillStyle = '#31407f'; g.fillRect(40, 78, 60, 5); g.fillStyle = ME; g.fillRect(40, 84, 60, 6);
      g.restore();
      g.lineWidth = 4.6; g.strokeStyle = INK; function glass(g) { g.beginPath(); g.moveTo(66, 26); g.bezierCurveTo(73, 34, 74, 48, 71, 58); g.quadraticCurveTo(66, 61, 61, 58); g.bezierCurveTo(58, 48, 59, 34, 66, 26); g.closePath(); }
      glass(g); g.stroke(); g.fillStyle = lin(g, 0, 26, 0, 60, [0, '#9ff6ff', 1, '#2b6fd6']); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.75)'; ell(g, 63.4, 40, 1.8, 7.5, 0.1); g.fill();
    });
  }

  // ---------------------------------------------------------------- マフラーの首まき（プレイヤーの色。結び目つき）と、ロケットの火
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
  // 1まい絵（耳・首まきも足して）を、g の (x, y ＝ 足もと) に 倍率 k で描く（図鑑・たびの線など、動かない所）
  //   on ＝ つけている かざり（artdeco.js。省ける）
  Art.putChara = function (g, id, x, y, k, pose, on) {
    var a = Art.chara[id], i, sc = Art.spr.scarf, b = a.poses[pose || 'stand'];
    g.save(); g.translate(x, y); g.scale(k, k);
    if (on && NB.Deco) NB.Deco.draw(g, id, on, { layer: 'back', pose: pose || 'stand', still: false, live: true });
    if (a.earAt) for (i = 0; i < 2; i++) { g.save(); g.translate(a.earAt[i][0] - a.ax, a.earAt[i][1] - a.ay); g.rotate(i ? 0.17 : -0.17); g.drawImage(a.ear, -a.ear.w / 2, -a.ear.h * 0.9, a.ear.w, a.ear.h); g.restore(); }
    g.drawImage(b, -a.ax, -a.ay, b.w, b.h);
    if (!a.noScarf && !(on && on.neck)) g.drawImage(sc, a.neck[0] - a.ax - sc.w / 2, a.neck[1] - a.ay - sc.h / 2, sc.w, sc.h);
    if (on && NB.Deco) NB.Deco.draw(g, id, on, { layer: 'front', pose: pose || 'stand', live: true });
    g.restore();
  };
  // art.js の init から呼ばれる
  Art.initChara = function (color) {
    var c = Art.chara;
    ME = Art.me = color; MED = darker(color, 0.66);      // me ＝ プレイヤーの色（artdeco.js の 乗り物が使う）
    [['usagi', usagi], ['neko', neko], ['hoshi', hoshi], ['hikouki', hikouki], ['penguin', penguin], ['kitsune', kitsune], ['doragon', doragon], ['glider', glider], ['rocket', rocket]].forEach(function (q) { lazy(c, q[0], q[1]); });
    Art.spr.scarf = scarfBand(color, darker(color, 0.72));
    Art.spr.flame = flame();
  };
})();
