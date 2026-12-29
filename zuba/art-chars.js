/*
 * ズバッと！ほしがえし — 主人公たち（すず・ごう・コン・かげ）と、着がえ・武器の絵（art.js の続き）。ランチャーも このファイルを そのまま使う。
 * 主人公は左向き（敵は左から来る）。1人につき姿勢が6つ：stand かまえ／slash 斬る／tame ためる／ouch のけぞる／joy よろこぶ／think 考える。
 *   体は「足 → こし（HIP）を中心に かたむく胴 → くび（NECK）を中心に かたむく頭」の3つに分けて、姿勢ごとの角度で組み立てる。
 *   だから、着がえ（かぶりもの・はおり・マフラー）は どの姿勢・どの子でも、同じ部品が正しい所に付く。
 *   絵は使うときに1枚ずつ作る（Art.heroPose(姿勢)）。武器と、武器を持つ そで、なびくマフラーは別に描く（render.js・art-map.js・ランチャー）。
 * Art.buildHero(その子の色, マフラーの色, wear, 主人公の id) → Art.hero（かまえの絵）・Art.heroHand / heroNeck / heroShoulder（足もとから見た位置）・Art.brush / brush1（両手・片手の武器）
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art;
  var T = Art.tools;
  var INK = ZB.Ink;
  var ell = T.ell, disc = T.disc, rrect = T.rrect, fillStroke = T.fillStroke, line = T.line, circ = T.circ;
  var SKIN = '#ffe2c4';
  var GOLD = '#ffc93c';

  function poly(g, pts) {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
  }
  // なめらかな形：[x, y] から始まり、6こずつの数でベジエ曲線
  function blobby(g, p) {
    g.beginPath(); g.moveTo(p[0], p[1]);
    for (var i = 2; i < p.length; i += 6) g.bezierCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5]);
    g.closePath();
  }
  function shape(g, p, fill, lw) { blobby(g, p); fillStroke(g, fill, INK, lw || 6); g.fill(); }
  function cut(g, p, fill, lw) { poly(g, p); fillStroke(g, fill, INK, lw || 5.6); g.fill(); }

  // ============================================================ 姿勢
  // dx, dy = こしの位置のずれ・rot = 胴のかたむき・head = 頭のかたむき（右まわりが正）・feet = 足の置き方・mood = 顔・arm = あいている手（無ければ両手で武器）・air = とんでいる
  var HIP = [75, 100], NECK = [74, 64];
  var POSE = {
    stand: { dx: 0, dy: 0, rot: 0, head: 0, feet: 'stand', mood: 'cool' },
    slash: { dx: -9, dy: 5, rot: -0.2, head: 0.13, feet: 'lunge', mood: 'shout' },
    tame: { dx: 5, dy: 9, rot: -0.07, head: 0.03, feet: 'crouch', mood: 'grit' },
    ouch: { dx: 7, dy: 1, rot: 0.27, head: 0.1, feet: 'stagger', mood: 'ouch', arm: 'flail' },
    joy: { dx: 0, dy: -9, rot: 0.03, head: -0.07, feet: 'jump', mood: 'joy', arm: 'up', air: 1 },
    think: { dx: 3, dy: 1, rot: 0.03, head: -0.09, feet: 'rest', mood: 'think', arm: 'chin' },
    waza: { dx: -6, dy: 3, rot: -0.14, head: 0.08, feet: 'lunge', mood: 'shout' },                    // 必殺技の 割りこみの絵だけ（waza.js）
  };
  Art.POSES = ['stand', 'slash', 'tame', 'ouch', 'joy', 'think'];
  // 前の足 x, y, かたむき・うしろの足 x, y, かたむき
  var FEET = { stand: [44, 134.5, 0, 104, 134.5, 0], lunge: [22, 134.5, 0, 123, 133.5, 0.3], crouch: [38, 134.5, 0, 113, 134.5, 0], stagger: [40, 124, -0.55, 99, 134.5, 0], jump: [50, 128, -0.35, 101, 123, 0.55], rest: [55, 134.5, 0, 97, 134.5, 0] };

  function inTorso(g, P, fn) { g.save(); g.translate(HIP[0] + P.dx, HIP[1] + P.dy); g.rotate(P.rot); g.translate(-HIP[0], -HIP[1]); fn(); g.restore(); }
  function inHead(g, P, fn) { inTorso(g, P, function () { g.translate(NECK[0], NECK[1]); g.rotate(P.head); g.translate(-NECK[0], -NECK[1]); fn(); }); }
  // 胴についている点が、姿勢で どこへ行くか（足もと 75,142 から見た位置で返す）
  function at(P, x, y) {
    var c = Math.cos(P.rot), s = Math.sin(P.rot), a = x - HIP[0], b = y - HIP[1];
    return { x: HIP[0] + P.dx + a * c - b * s - 75, y: HIP[1] + P.dy + a * s + b * c - 142 };
  }

  // ============================================================ 顔
  // 目：藍の だ円の上を まっすぐ切り、白い光を2つ。m = 顔、h = たての大きさ
  function eye(g, x, y, big) {
    var k = big || 1;
    g.save();
    g.beginPath(); g.rect(x - 8 * k, y - 4.6 * k, 16 * k, 13.5 * k); g.clip();
    ell(g, x, y, 4.5 * k, 6.8 * k, INK);
    g.restore();
    disc(g, x - 1.3 * k, y - 1.7 * k, 1.7 * k, '#ffffff');
    disc(g, x + 1.4 * k, y + 3.2 * k, 0.9 * k, '#9fb4ff');
  }
  function arcEye(g, x, y, r, up) { g.beginPath(); if (up) g.arc(x, y + r * 0.5, r, 1.12 * Math.PI, 1.88 * Math.PI); else g.arc(x, y - r * 0.4, r, 0.12 * Math.PI, 0.88 * Math.PI); g.strokeStyle = INK; g.lineWidth = 3.4; g.stroke(); }
  function xEye(g, x, y, d) { g.beginPath(); g.moveTo(x - 4.4 * d, y - 4.4); g.lineTo(x + 3.6 * d, y); g.lineTo(x - 4.4 * d, y + 4.4); g.strokeStyle = INK; g.lineWidth = 3.4; g.stroke(); }
  function mouthOpen(g, x, y, rx, ry, tongue) {
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); fillStroke(g, '#8a2438', INK, 3.2); g.fill();
    g.save(); g.clip(); ell(g, x, y + ry * 0.75, rx * 0.8, ry * 0.55, '#ff8f9c'); if (!tongue) { g.fillStyle = '#ffffff'; g.fillRect(x - rx, y - ry, rx * 2, ry * 0.5); } g.restore();
  }
  function sweat(g, x, y) { g.beginPath(); g.moveTo(x, y - 7); g.quadraticCurveTo(x + 6, y + 2, x, y + 4); g.quadraticCurveTo(x - 6, y + 2, x, y - 7); fillStroke(g, '#bfe8ff', INK, 2.4); g.fill(); }
  // 人の顔。o = { lash: まつげ, big: 目の大きさ, brow: まゆの太さ }
  function face(g, mood, o) {
    var L = 55.5, R = 77.5, y = 47.5, k = o.big || 1, bw = o.brow || 3.4;
    if (mood === 'ouch') { xEye(g, L, y, 1); xEye(g, R, y, -1); line(g, 47, 38, 59, 36, INK, bw); line(g, 87, 38.5, 75, 36, INK, bw); mouthOpen(g, 65, 60, 6.5, 4.6); sweat(g, 40, 33); }
    else if (mood === 'joy') { arcEye(g, L, y, 6, 1); arcEye(g, R, y, 6, 1); line(g, 49, 37.5, 60, 36, INK, bw); line(g, 85, 37.5, 74, 36, INK, bw); mouthOpen(g, 65.5, 58.5, 8, 6, 1); ell(g, 46.5, 55, 4.6, 2.8, 'rgba(255,120,120,0.65)'); ell(g, 87, 55, 3.8, 2.6, 'rgba(255,120,120,0.55)'); }
    else {
      eye(g, L, y, k); eye(g, R, y, k);
      if (mood === 'think') {                          // 目は左上（問題のほう）を見る
        disc(g, L - 1.8, y - 2.4, 2.1, '#ffffff'); disc(g, R - 1.8, y - 2.4, 2.1, '#ffffff');
        line(g, 47, 36, 60, 37.8, INK, bw); line(g, 86, 38.6, 73, 40.6, INK, bw);
        line(g, 62, 60, 69, 58.6, INK, 2.8);
      } else if (mood === 'shout') { line(g, 45.5, 36.8, 60.5, 42.4, INK, bw * 1.15); line(g, 88.5, 37, 73, 42.4, INK, bw * 1.15); mouthOpen(g, 64, 59.8, 7.4, 5.4); }
      else if (mood === 'grit') { line(g, 46, 38.2, 60.5, 42.6, INK, bw * 1.15); line(g, 88, 38.6, 73, 42.6, INK, bw * 1.15); rrect(g, 58, 56.4, 14, 6, 2.6); fillStroke(g, '#ffffff', INK, 2.8); g.fill(); line(g, 65, 57, 65, 62, INK, 1.6); }
      else { line(g, 46.5, 37.2, 60.5, 41.2, INK, bw); line(g, 87.5, 37.6, 73, 41.2, INK, bw); g.beginPath(); g.moveTo(60.5, 59.2); g.quadraticCurveTo(65, 61.8, 70, 57.6); g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke(); }
      if (o.lash) { line(g, L - 5.5, y - 3.6, L - 9.6, y - 6, INK, 2.6); line(g, R + 5.5, y - 3.6, R + 9.6, y - 6, INK, 2.6); }
      ell(g, 46.5, 55.5, 4.2, 2.4, 'rgba(255,140,130,0.6)');
    }
  }

  // ============================================================ 髪の色・くつ・おび（きがえの 小さい品。どの子にも・どの姿勢にも付く）
  // いま描いている子の えらんだ品（drawHero が はじめに入れる）
  var pick = { r: 'none', k: 'none', o: 'none' };
  function rainbow(g, x0, y0, x1, y1) { var q = g.createLinearGradient(x0, y0, x1, y1); ['#ff5a6a', '#ff9a3c', '#ffe04a', '#5ad06a', '#4ab4ff', '#a070f0'].forEach(function (c, i) { q.addColorStop(i / 5, c); }); return q; }
  // 髪の色：m 前の髪・h つや・b うしろの髪・bh うしろの つや（コンは 毛・かげは ずきん）
  var HAIR = {
    kin: { m: '#f6c63e', h: '#fff2ae', b: '#d49c20', bh: '#ffe588' },
    momo: { m: '#ff92c4', h: '#ffd6ea', b: '#e0649e', bh: '#ffbada' },
    ao: { m: '#3f8eea', h: '#a4d4ff', b: '#2868bc', bh: '#7cbafa' },
    gin: { m: '#dde3f4', h: '#ffffff', b: '#a8b0cc', bh: '#f2f5ff' },
    niji: { m: function (g) { return rainbow(g, 40, 8, 108, 52); }, h: 'rgba(255,255,255,0.6)', b: function (g) { return rainbow(g, 112, -6, 154, 112); }, bh: 'rgba(255,255,255,0.55)' },
  };
  function hair(g, role, def) { var q = HAIR[pick.r], c = q && q[role]; return !c ? def : typeof c === 'function' ? c(g) : c; }
  function shoe(g, x, y, r, col, sole) {
    var k = pick.k;
    g.save(); g.translate(x, y); g.rotate(r);
    if (k === 'none') { ell(g, -1, 3, 15, 4.2, sole || INK); ell(g, 0, 0, 13, 6.2, col, INK, 3); g.restore(); return; }
    if (k === 'hane') {                              // はねの くつ：かかとに 白い つばさ
      ell(g, -1, 3.4, 17, 4.6, INK); ell(g, -1, -1, 14.6, 7.6, '#5ac0ff', INK, 3.2); line(g, -9, -2, 3, -4, '#d4f0ff', 2.6);
      shape(g, [6, -2, 10, -14, 20, -22, 32, -22, 30, -17, 28, -14, 26, -13, 28, -10, 26, -7, 22, -6, 20, -1, 12, 2, 6, -2], '#ffffff', 3.2); line(g, 12, -6, 25, -17, '#b8d4ff', 2);
    } else if (k === 'boots') {                      // 黒い ブーツ：足首まで。金の ふち
      rrect(g, -6, -17, 17, 18, 4); fillStroke(g, '#2f3560', INK, 5); g.fill(); ell(g, -1, 3.4, 17, 4.6, INK); ell(g, -1, -1, 14.6, 7.8, '#2f3560', INK, 3.2);
      g.fillStyle = GOLD; g.fillRect(-5, -16, 15, 4.4); line(g, -10, -2.6, 0, -5, '#6a74b0', 2.8);
    } else if (k === 'hoshi') {                      // 星の くつ
      ell(g, -1, 3.4, 17, 4.6, INK); ell(g, -1, -1, 14.6, 7.8, '#ffcf3a', INK, 3.2); line(g, -9, -3, -2, -5, '#fff6c4', 2.4); T.starPath(g, 7, -4, 9.5, 4.2); fillStroke(g, '#ff6a8a', INK, 3); g.fill();
    } else {                                         // 赤い くつ：白い ストラップ
      ell(g, -1, 3.4, 17, 4.6, INK); ell(g, -1, -1, 14.6, 7.8, '#f0342e', INK, 3.2); line(g, -10, -2.6, -3, -5, '#ff9c8c', 2.6); line(g, 4, -7.4, 7, 2, '#ffffff', 3.4); disc(g, 5.4, -2.4, 1.9, GOLD);
    }
    g.restore();
  }
  // おび：[明るい色, かげの色, つや]
  var OBI = { aka: ['#f0403a', '#b8262a', '#ff9a8c'], ao: ['#5ac4f4', '#2f8cc4', '#c8f0ff'], kin: ['#ffd23c', '#d8941c', '#fff6b8'], niji: null };
  function obiCol(g, i) { var q = OBI[pick.o]; return q ? q[i] : i === 2 ? 'rgba(255,255,255,0.65)' : i ? rainbow(g, 98, 122, 122, 92) : rainbow(g, 100, 70, 134, 98); }
  function obiBand(g) { rrect(g, 50.5, 87.5, 53, 11.5, 3.6); fillStroke(g, pick.o === 'niji' ? rainbow(g, 52, 90, 102, 90) : obiCol(g, 0), INK, 4.6); g.fill(); g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(53.5, 89.6, 46, 2.6); }
  function obiKnot(g) {                              // うしろの 大きな ちょうむすび
    shape(g, [98, 94, 114, 98, 130, 114, 124, 130, 112, 130, 100, 112, 96, 96], obiCol(g, 1), 5);
    shape(g, [94, 90, 88, 66, 104, 56, 116, 62, 114, 76, 106, 88, 94, 90], obiCol(g, 1), 5);
    shape(g, [94, 90, 106, 68, 140, 62, 142, 82, 142, 100, 112, 102, 94, 92], obiCol(g, 0), 5.4);
    g.beginPath(); g.moveTo(106, 86); g.quadraticCurveTo(118, 78, 131, 78); g.strokeStyle = obiCol(g, 2); g.lineWidth = 4.4; g.stroke();
    disc(g, 98, 90, 8.6, INK); disc(g, 98, 90, 5.8, pick.o === 'niji' ? '#fff6c4' : obiCol(g, 2));
  }

  // ============================================================ 足と服
  function hakama(g, P, c0, c1, hi) {                  // すそが広がった はかま。前の足は明るく、うしろの足は かげの色
    var f = FEET[P.feet], x = P.dx, y = P.dy, m = [79 + x * 0.7, 112 + y * 0.6], F = [56 + x, 93 + y, m[0], m[1], f[0] + 22, f[1] - 4.5, f[0] - 14, f[1] - 4.5 - (f[2] ? 3 : 0)], B = [m[0], m[1], 87 + x, 95 + y, 96 + x, 93 + y, f[3] + 15, f[4] - 4.5, f[3] - 13, f[4] - 4.5];
    shoe(g, f[3], f[4], f[5], '#f6f2e4'); shoe(g, f[0], f[1], f[2], '#f6f2e4');
    g.beginPath(); [[56 + x, 91 + y, 96 + x, 91 + y, 88 + x, 100 + y, m[0], m[1], 62 + x, 100 + y], F, B].forEach(function (q) { g.moveTo(q[0], q[1]); for (var i = 2; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); g.closePath(); });
    fillStroke(g, c0, INK, 5.6); g.fill();
    poly(g, B); g.fillStyle = c1; g.fill();
    line(g, 62 + x, 99 + y, f[0] + 1, f[1] - 8, hi, 2); line(g, 71 + x, 99 + y, f[0] + 14, f[1] - 8, hi, 2);
  }
  function legs2(g, P, w, c0, cuff, cuffAt, shoeC) {   // 2本の細い足（女の子・きつね・しのび）。cuffAt から下は cuff の色
    var f = FEET[P.feet], q = [[86 + P.dx, 102 + P.dy, f[3] - 2, f[4] - 5, f[5]], [65 + P.dx, 102 + P.dy, f[0] + 2, f[1] - 5, f[2]]];
    q.forEach(function (a, i) {
      var kx = (a[0] + a[2]) / 2 + (P.feet === 'jump' ? (i ? -8 : 8) : P.feet === 'crouch' || P.feet === 'lunge' ? (i ? -5 : 5) : 0), ky = (a[1] + a[3]) / 2 - (P.feet === 'jump' ? 2 : 0), cx = a[0] + (a[2] - a[0]) * cuffAt, cy = a[1] + (a[3] - a[1]) * cuffAt;
      g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(kx, ky, a[2], a[3]); g.strokeStyle = INK; g.lineWidth = w + 5.4; g.stroke(); g.strokeStyle = c0; g.lineWidth = w; g.stroke();
      g.beginPath(); g.moveTo(cx + (kx - (a[0] + a[2]) / 2) * 0.8, cy); g.lineTo(a[2], a[3]); g.lineCap = 'butt'; g.strokeStyle = cuff; g.lineWidth = w; g.stroke(); g.lineCap = 'round';
      shoe(g, a[2] - 2, a[3] + 5, a[4], shoeC);
    });
  }
  // はっぴ（えりは白、むねに星、金のおび）
  function happi(g, c, obi) {
    cut(g, [53, 66, 99, 66, 103, 100, 51, 100], c.main);
    poly(g, [88, 66, 99, 66, 103, 100, 91, 100]); g.fillStyle = c.lo; g.fill();
    poly(g, [63, 66, 76, 88, 89, 66, 83, 66, 76, 78, 69, 66]); g.fillStyle = '#ffffff'; g.fill();
    T.starPath(g, 60.5, 80, 5.2, 2.3); g.fillStyle = '#ffffff'; g.fill();
    rrect(g, 51.5, 89, 51, 8.5, 3); fillStroke(g, obi || GOLD, INK, 4.4); g.fill();
    g.fillStyle = 'rgba(120,60,0,0.28)'; g.fillRect(91, 90.2, 10, 6.2);
  }
  // あいている手：太い線の うで＋そで口＋手。pts = [かた, ひじ, 手]
  var ARMS = { chin: [[60, 77], [40, 93], [54, 66]], up: [[59, 74], [38, 66], [28, 38]], flail: [[59, 74], [40, 74], [22, 58]] };
  function freeArm(g, kind, sleeve, cuff, hand) {
    var a = ARMS[kind], s = a[0], e = a[1], h = a[2], dx = h[0] - e[0], dy = h[1] - e[1], d = Math.sqrt(dx * dx + dy * dy), cx = h[0] - dx / d * 9, cy = h[1] - dy / d * 9, bx = h[0] - dx / d * 15, by = h[1] - dy / d * 15;
    g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(e[0], e[1]); g.lineTo(cx, cy); g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 20; g.stroke(); g.strokeStyle = sleeve; g.lineWidth = 14; g.stroke();
    g.lineCap = 'butt'; g.beginPath(); g.moveTo(bx, by); g.lineTo(cx, cy); g.strokeStyle = cuff; g.lineWidth = 14; g.stroke(); g.lineCap = 'round';
    disc(g, h[0], h[1], 9.6, INK); disc(g, h[0], h[1], 6.9, hand);
  }

  // ============================================================ 主人公たち
  // back = 胴のうしろ（しっぽ・帯のむすび目）/ hairBack = 頭のうしろの長い髪 / legs / body / head（顔と前髪）/ top = かぶりものを のせる所 / hand・sleeve・cuff = 手と そでの色
  var HERO = {
    // すず：高く結んだ長いポニーテールと、ひらひらの はかまスカート
    girl: {
      hand: SKIN, cuff: '#ffffff', shoe: '#e8485a',
      back: function (g) {                             // うしろの帯：大きな ちょうむすび（おびを えらんでいれば、そちらが付く）
        if (pick.o !== 'none') return;
        shape(g, [96, 88, 104, 72, 130, 70, 128, 86, 128, 98, 108, 98, 96, 92], '#ffd84a', 5);
        shape(g, [98, 92, 112, 96, 124, 108, 118, 120, 108, 120, 100, 106, 96, 94], '#f0b02c', 5);
      },
      hairBack: function (g) {
        shape(g, [92, 14, 122, -14, 164, 10, 152, 52, 146, 76, 168, 88, 156, 116, 150, 104, 138, 102, 132, 90, 126, 76, 134, 56, 122, 42, 114, 32, 104, 34, 94, 32], hair(g, 'b', '#8a4560'));
        g.beginPath(); g.moveTo(120, 8); g.bezierCurveTo(144, 6, 146, 32, 138, 52); g.bezierCurveTo(134, 66, 140, 76, 146, 86); g.strokeStyle = hair(g, 'bh', '#c9788e'); g.lineWidth = 6; g.stroke();
      },
      legs: function (g, P, c) {
        var x = P.dx, y = P.dy, w = P.feet === 'lunge' ? 9 : P.feet === 'jump' ? 6 : P.feet === 'crouch' ? 6 : 0, j = P.air ? -5 : 0, hem = 121 + y * 0.6 + j, i, px;
        legs2(g, P, 10.5, SKIN, '#ffffff', 0.62, this.shoe);
        // スカート：ひだ5つ。すそは三角に ゆれる
        g.beginPath(); g.moveTo(56 + x, 91 + y); g.lineTo(98 + x, 91 + y); g.lineTo(118 + x + w, hem - 2);
        for (i = 0; i < 5; i++) { px = 118 + x + w - (i + 0.5) * (82 + 2 * w) / 5; g.lineTo(px, hem + 5); g.lineTo(118 + x + w - (i + 1) * (82 + 2 * w) / 5, hem - 1); }
        g.closePath(); fillStroke(g, '#ff8fb4', INK, 5.6); g.fill();
        g.save(); g.clip();
        for (i = 0; i < 3; i++) { px = 107 + x + w * 0.7 - i * (82 + 2 * w) / 2.6; poly(g, [70 + x + i * -4 + 16, 91 + y, 76 + x + i * -5 + 16, 91 + y, px + 6, hem + 8, px - 10, hem + 8]); g.fillStyle = '#e8698f'; g.fill(); }
        g.fillStyle = '#ffffff'; g.fillRect(20, hem - 9.5, 120, 3.4);
        g.restore();
      },
      body: function (g, c) { happi(g, c, '#ffd84a'); },
      head: function (g, mood) {
        g.beginPath(); circ(g, 72, 41, 30); fillStroke(g, SKIN, INK, 6); g.fill();
        face(g, mood, { lash: 1, big: 1.12, brow: 2.6 });
        // 前髪は まるく、ほおの横に ひとふさ
        shape(g, [40, 60, 30, 26, 44, 5, 74, 5, 106, 5, 114, 34, 105, 66, 102, 74, 96, 70, 95, 62, 96, 50, 92, 42, 86, 34, 80, 40, 70, 42, 62, 38, 56, 41, 52, 42, 49, 40, 47, 48, 50, 56, 48, 63, 46, 70, 41, 66, 40, 60], hair(g, 'm', '#a85672'));
        g.beginPath(); g.moveTo(47, 24); g.bezierCurveTo(56, 11, 74, 8, 92, 14); g.bezierCurveTo(74, 14, 60, 18, 53, 28); g.closePath(); g.fillStyle = hair(g, 'h', '#dd90a6'); g.fill();
        // 髪かざり：星のピンと、結び目の玉
        T.starPath(g, 50, 24, 9.5, 4.2); fillStroke(g, GOLD, INK, 4); g.fill();
        disc(g, 101, 17, 8, INK); disc(g, 101, 17, 5.2, '#ffffff');
      },
    },
    // ごう：とがった髪と はちまき。いちばん はじめからいる子
    boy: {
      hand: SKIN, cuff: '#ffffff',
      legs: function (g, P) { hakama(g, P, '#2f3780', '#262d6c', '#4852aa'); },
      body: function (g, c) { happi(g, c); },
      head: function (g, mood) {
        var H = hair(g, 'm', '#232a66');
        g.beginPath(); circ(g, 72, 41, 30); fillStroke(g, SKIN, INK, 6); g.fill();
        g.beginPath();
        g.moveTo(98, 20); g.quadraticCurveTo(124, 4, 136, 22); g.quadraticCurveTo(122, 22, 114, 36); g.quadraticCurveTo(106, 30, 98, 31);
        g.closePath(); fillStroke(g, H, INK, 6); g.fill();
        g.beginPath();
        g.moveTo(41, 42); g.quadraticCurveTo(37, 7, 73, 7); g.quadraticCurveTo(108, 7, 104, 50);
        g.lineTo(97, 39); g.lineTo(92, 53); g.lineTo(84, 37); g.lineTo(73, 34); g.lineTo(66, 43); g.lineTo(60, 31); g.lineTo(51, 41); g.lineTo(46, 33);
        g.closePath(); fillStroke(g, H, INK, 6); g.fill();
        g.beginPath(); g.moveTo(47, 24); g.quadraticCurveTo(58, 9.5, 79, 10.5); g.quadraticCurveTo(62, 14, 54, 25); g.closePath(); g.fillStyle = hair(g, 'h', '#3d48a8'); g.fill();
        g.beginPath(); g.moveTo(40.5, 31.5); g.quadraticCurveTo(70, 15.5, 104, 27.5);
        g.strokeStyle = INK; g.lineWidth = 10.4; g.lineCap = 'butt'; g.stroke();
        g.strokeStyle = '#ffffff'; g.lineWidth = 5.6; g.stroke(); g.lineCap = 'round';
        T.starPath(g, 59, 24.2, 7.2, 3.2); fillStroke(g, GOLD, INK, 3.6); g.fill();
        disc(g, 100, 25, 5.4, INK); disc(g, 100, 25, 3.2, GOLD);
        face(g, mood, {});
      },
    },
    // コン：きつね。大きな耳と、ふとい しっぽ
    fox: {
      hand: '#fff6ea', cuff: '#ffffff',
      back: function (g) {
        shape(g, [90, 104, 116, 122, 150, 116, 152, 84, 154, 60, 138, 44, 122, 40, 130, 54, 128, 66, 118, 74, 106, 82, 92, 88, 90, 104], hair(g, 'b', '#ff9a3c'));
        shape(g, [152, 80, 154, 60, 138, 44, 122, 40, 127, 49, 129, 57, 126, 64, 134, 60, 137, 70, 141, 66, 146, 76, 148, 74, 152, 80], '#fff6ea', 5);
        g.beginPath(); g.moveTo(104, 100); g.bezierCurveTo(118, 108, 136, 106, 142, 92); g.strokeStyle = hair(g, 'bh', '#ffc07a'); g.lineWidth = 6; g.stroke();
      },
      legs: function (g, P) { legs2(g, P, 14, '#2f3780', pick.r === 'niji' ? '#ff9a3c' : hair(g, 'm', '#ff9a3c'), 0.6, '#6a3326'); cut(g, [56 + P.dx, 92 + P.dy, 97 + P.dx, 92 + P.dy, 100 + P.dx, 110 + P.dy * 0.8, 79 + P.dx, 112 + P.dy * 0.8, 53 + P.dx, 110 + P.dy * 0.8], '#2f3780'); },
      body: function (g, c) { happi(g, c); },
      head: function (g, mood) {
        var y = 41, L = 56, R = 80;
        // 耳：大きな三角。先は こげ茶、中は うすい桃
        [[46, 22, 30, -26, 68, 6, -0.02], [80, 8, 112, -28, 106, 26, 0]].forEach(function (q) {
          cut(g, [q[0], q[1], q[2], q[3], q[4], q[5]], hair(g, 'm', '#ff9a3c'), 6);
          g.save(); poly(g, [q[0], q[1], q[2], q[3], q[4], q[5]]); g.clip(); g.fillStyle = '#6a3326'; g.fillRect(20, -40, 110, 28); g.restore();
          poly(g, [q[0] + (q[2] - q[0]) * 0.1 + 4, q[1] - 5, q[2] + (q[2] < 72 ? 5 : -5), q[3] + 18, q[4] - 5, q[5] - 1]); g.fillStyle = '#ffd9c4'; g.fill();
        });
        // 顔：ほおが とがった形。口もとは白
        shape(g, [38, 40, 38, 14, 54, 8, 73, 8, 96, 8, 108, 22, 107, 42, 107, 48, 116, 54, 118, 62, 106, 62, 98, 72, 74, 72, 52, 72, 44, 64, 30, 62, 32, 54, 38, 48, 38, 40], hair(g, 'm', '#ff9a3c'));
        g.save(); blobby(g, [38, 40, 38, 14, 54, 8, 73, 8, 96, 8, 108, 22, 107, 42, 107, 48, 116, 54, 118, 62, 106, 62, 98, 72, 74, 72, 52, 72, 44, 64, 30, 62, 32, 54, 38, 48, 38, 40]); g.clip();
        disc(g, 52, 16, 20, hair(g, 'h', '#ffb968')); ell(g, 62, 67, 34, 20, '#fff6ea'); ell(g, 112, 66, 16, 14, '#fff6ea'); T.starPath(g, 70, 21, 7.5, 3.3); g.fillStyle = '#fff6ea'; g.fill();
        g.restore();
        if (mood === 'ouch') { xEye(g, L, y, 1); xEye(g, R, y, -1); mouthOpen(g, 65, 58.5, 5, 3.8); sweat(g, 36, 24); }
        else if (mood === 'joy') { arcEye(g, L, y, 6.4, 1); arcEye(g, R, y, 6.4, 1); mouthOpen(g, 65, 58.8, 6.6, 4.6, 1); }
        else {
          eye(g, L, y, 1.05); eye(g, R, y, 1.05);
          if (mood === 'think') { disc(g, L - 1.9, y - 2.4, 2.2, '#ffffff'); disc(g, R - 1.9, y - 2.4, 2.2, '#ffffff'); line(g, 48, 30, 60, 32, INK, 3); line(g, 88, 32, 76, 34, INK, 3); line(g, 62, 58.6, 69, 57.6, INK, 2.6); }
          else {
            line(g, 47, 31, 61, 35.4, INK, 3.4); line(g, 90, 31, 75, 35.4, INK, 3.4);
            if (mood === 'shout') mouthOpen(g, 64.5, 58.8, 6.4, 4.4); else if (mood === 'grit') { rrect(g, 58, 55.8, 13, 5.2, 2.4); fillStroke(g, '#ffffff', INK, 2.6); g.fill(); line(g, 64.5, 56.4, 64.5, 60.6, INK, 1.5); }
            else { g.beginPath(); g.moveTo(57, 56.4); g.quadraticCurveTo(61, 61, 65, 56.8); g.quadraticCurveTo(69, 61, 74, 55.4); g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke(); }
          }
        }
        ell(g, 65, 51.2, 4.6, 3.3, INK); disc(g, 63.6, 50, 1.1, '#ffffff');      // はな
        line(g, 45, 52, 35, 50, INK, 2); line(g, 45, 56, 36, 57.5, INK, 2); line(g, 96, 52, 105, 49.5, INK, 2); line(g, 96, 56, 105, 56.5, INK, 2);
      },
    },
    // かげ：しのび。顔は見えない。ずきんの中で 目だけが光る
    kage: {
      hand: '#4a5290', cuff: '#1a1e4a', sleeve: '#2f3672',
      back: function (g, c) {                          // こしの帯が 2本、うしろへ ながれる
        shape(g, [90, 92, 116, 86, 134, 96, 156, 84, 152, 100, 132, 114, 112, 104, 104, 102, 96, 102, 90, 100], c.main, 5);
        shape(g, [90, 96, 108, 102, 120, 118, 142, 116, 132, 130, 112, 128, 102, 112, 98, 106, 94, 104, 90, 102], c.lo, 5);
      },
      legs: function (g, P) { legs2(g, P, 14, '#2f3672', '#1a1e4a', 0.55, '#1a1e4a'); cut(g, [57 + P.dx, 92 + P.dy, 96 + P.dx, 92 + P.dy, 98 + P.dx, 108 + P.dy * 0.8, 79 + P.dx, 111 + P.dy * 0.8, 55 + P.dx, 108 + P.dy * 0.8], '#262c62'); },
      body: function (g, c) {
        cut(g, [55, 66, 97, 66, 98, 100, 55, 100], '#2f3672');
        poly(g, [86, 66, 97, 66, 98, 100, 89, 100]); g.fillStyle = '#232858'; g.fill();
        g.save(); poly(g, [55, 66, 97, 66, 98, 100, 55, 100]); g.clip(); line(g, 56, 64, 92, 94, c.main, 7); line(g, 94, 64, 60, 94, c.main, 7); g.restore();
        disc(g, 76, 80, 7.4, INK); T.starPath(g, 76, 80.4, 6.4, 2.8); g.fillStyle = GOLD; g.fill();
        cut(g, [92, 64, 112, 68, 114, 80, 96, 80], '#434c96', 5);      // 肩あて
        rrect(g, 53.5, 90, 46, 8, 3); fillStroke(g, c.main, INK, 4.4); g.fill();
      },
      head: function (g, mood, c) {
        var i, e, y = 45;
        // ずきん：うしろへ とがって ながれる
        shape(g, [40, 44, 34, 14, 54, 2, 78, 3, 100, 4, 122, -4, 148, -20, 144, 6, 130, 20, 112, 30, 116, 50, 104, 74, 74, 73, 48, 73, 38, 62, 40, 44], hair(g, 'm', '#343c80'));
        g.beginPath(); g.moveTo(48, 24); g.bezierCurveTo(56, 8, 78, 6, 100, 10); g.bezierCurveTo(80, 12, 62, 16, 55, 28); g.closePath(); g.fillStyle = hair(g, 'h', '#5a64b8'); g.fill();
        shape(g, [40, 40, 52, 30, 86, 30, 99, 39, 102, 48, 100, 56, 94, 60, 78, 56, 60, 56, 46, 61, 39, 56, 38, 48, 40, 40], '#0e1136', 4.4);      // 顔のまど（まっくら）
        cut(g, [47, 14, 92, 14, 95, 27, 44, 28], '#c9d4f0', 4.6); T.starPath(g, 69, 21, 6.4, 2.8); g.fillStyle = '#e8553d'; g.fill();      // ひたいの板
        disc(g, 49, 21, 1.6, INK); disc(g, 89, 21, 1.6, INK);
        // 目：光る。姿勢で形が変わる（顔は見えなくても 気持ちが分かる）
        for (i = 0; i < 2; i++) {
          e = i ? 82 : 57;
          g.save(); g.translate(e, y); if (i) g.scale(-1, 1);
          g.globalAlpha = 0.3; ell(g, 0, 1, 10.5, 5, c.hi); g.globalAlpha = 1; g.lineJoin = 'round';
          if (mood === 'joy') { g.beginPath(); g.arc(0, 4, 6.6, 1.1 * Math.PI, 1.9 * Math.PI); g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.stroke(); }
          else if (mood === 'ouch') { g.beginPath(); g.moveTo(-5, -4.6); g.lineTo(4, 0); g.lineTo(-5, 4.6); g.strokeStyle = '#ffffff'; g.lineWidth = 3.6; g.stroke(); }
          else if (mood === 'think') { ell(g, -1.5, -0.6, 6.4, 4, '#ffffff'); disc(g, -3.4, -1.6, 2, c.lo); }
          else { poly(g, mood === 'shout' ? [-9, -5, 8, 1, 6, 6, -4, 5] : mood === 'grit' ? [-8, -1.6, 8, 1.6, 7, 4.4, -6, 3] : [-8.5, -4, 8, 0.8, 6, 4.4, -5, 3.6]); g.strokeStyle = c.hi; g.lineWidth = 5; g.stroke(); g.fillStyle = '#ffffff'; g.fill(); }
          g.restore();
        }
        line(g, 58, 66, 84, 66, '#232858', 2.6);
      },
    },
  };
  Art.HEROES = ['girl', 'boy', 'fox', 'kage'];

  // ============================================================ かぶりもの（形で分かる大きさ）。(x, y) = 頭のてっぺん（すぐ前髪の上）
  function catEar(g, x, y, r, col, inn) { g.save(); g.translate(x, y); g.rotate(r); cut(g, [-15, 10, -10, -22, 0, -24, 15, 8], col, 5); poly(g, [-8, 4, -6, -13, 0, -15, 8, 4]); g.fillStyle = inn; g.fill(); g.restore(); }
  function ribbonOf(A, B, C) {                         // 大きな リボン（A 前・B かげ・C まん中の玉）
    return function (g, x, y) {
      g.save(); g.translate(x + 24, y - 2); g.rotate(0.12);
      shape(g, [2, 4, 14, 14, 28, 26, 24, 40, 14, 40, 6, 28, -2, 8], B, 5);
      shape(g, [0, 2, -16, -24, -44, -24, -40, -2, -38, 16, -16, 18, 0, 2], A, 5.6);
      shape(g, [0, 2, 16, -26, 44, -24, 40, -2, 38, 18, 16, 18, 0, 2], A, 5.6);
      [[-4, 2, -18, -8, -32, -10], [4, 2, 18, -9, 32, -10]].forEach(function (q) { g.beginPath(); g.moveTo(q[0], q[1]); g.quadraticCurveTo(q[2], q[3], q[4], q[5]); g.strokeStyle = B; g.lineWidth = 4; g.stroke(); });
      disc(g, 0, 2, 10, INK); disc(g, 0, 2, 7.2, C);
      g.restore();
    };
  }
  function nekoOf(A, inn, band, bell) { return function (g, x, y) { catEar(g, x - 20, y - 2, -0.34, A, inn); catEar(g, x + 28, y - 3, 0.34, A, inn); g.beginPath(); g.moveTo(x - 32, y + 14); g.quadraticCurveTo(x + 4, y - 10, x + 42, y + 14); g.strokeStyle = INK; g.lineWidth = 8.6; g.stroke(); g.strokeStyle = band; g.lineWidth = 4.2; g.stroke(); disc(g, x + 34, y + 9, 7, INK); disc(g, x + 34, y + 9, 4.6, bell); }; }
  function boushiOf(A, hiC, brim, star) {              // 星の とんがりぼうし
    return function (g, x, y) {
      shape(g, [x - 24, y + 8, x - 16, y - 20, x + 4, y - 40, x + 44, y - 58, x + 34, y - 40, x + 34, y - 18, x + 40, y + 8, x + 20, y + 14, x - 8, y + 14, x - 24, y + 8], A);
      g.beginPath(); g.moveTo(x - 14, y - 2); g.quadraticCurveTo(x - 6, y - 24, x + 16, y - 38); g.strokeStyle = hiC; g.lineWidth = 6; g.stroke();
      g.save(); g.translate(x + 7, y + 9); g.rotate(0.02); ell(g, 0, 0, 52, 10, brim, INK, 6); ell(g, 0, -4, 33, 6.4, star, INK, 4); g.restore();
      T.starPath(g, x + 10, y - 14, 10, 4.4); fillStroke(g, star, INK, 3.6); g.fill(); T.starPath(g, x + 27, y - 30, 5, 2.2); g.fillStyle = star; g.fill();
      disc(g, x + 45, y - 58, 8, INK); disc(g, x + 45, y - 58, 5.4, star);
    };
  }
  var GEAR = {
    ribbon: ribbonOf('#ff7fb4', '#e84c8a', '#ffd0e4'), ribbon_ao: ribbonOf('#7cd0ff', '#3f94dc', '#ffffff'),
    neko: nekoOf('#3a3f86', '#ff9ac8', '#ff9ac8', GOLD), neko_shiro: nekoOf('#ffffff', '#ffb4d4', '#5ac0ff', '#ff6a8a'),
    boushi: boushiOf('#6a4ac0', '#9c7cec', '#7e5cd8', '#ffd84a'), boushi_aka: boushiOf('#d8343e', '#ff8a7a', '#ec5a50', '#fff6e0'),
    omen: function (g, x, y) {                         // 頭の横につけた きつねの お面
      g.save(); g.translate(x + 33, y + 16); g.rotate(0.3);
      cut(g, [-17, -8, -20, -32, -3, -20], '#ffffff', 5); cut(g, [17, -8, 20, -32, 3, -20], '#ffffff', 5);
      shape(g, [-20, -10, -20, -26, 20, -26, 20, -10, 20, 6, 10, 20, 0, 24, -10, 20, -20, 6, -20, -10], '#ffffff', 5);
      poly(g, [-16, -14, -17, -25, -9, -19]); g.fillStyle = '#e8485a'; g.fill(); poly(g, [16, -14, 17, -25, 9, -19]); g.fill();
      line(g, -13, -5, -5, -2, '#e8485a', 3.4); line(g, 13, -5, 5, -2, '#e8485a', 3.4); T.starPath(g, 0, -13, 5, 2.2); g.fill();
      line(g, -8, 5, -16, 3, '#e8485a', 2); line(g, 8, 5, 16, 3, '#e8485a', 2); disc(g, 0, 10, 2.6, INK); line(g, -4, 16, 4, 16, INK, 2);
      g.restore();
      line(g, x - 26, y + 14, x + 14, y - 1, INK, 5.4); line(g, x - 26, y + 14, x + 14, y - 1, '#e8485a', 2.4);
    },
    kabuto: function (g, x, y) {                       // ほんものの かぶと
      shape(g, [x + 34, y + 8, x + 52, y + 16, x + 66, y + 30, x + 66, y + 48, x + 54, y + 52, x + 46, y + 46, x + 40, y + 34], '#b93a2a', 5.6);
      shape(g, [x + 40, y + 12, x + 54, y + 20, x + 60, y + 28, x + 62, y + 36, x + 54, y + 36, x + 46, y + 30, x + 40, y + 24], '#e8553d', 4);
      [[-1, 0], [1, 8]].forEach(function (q) { g.beginPath(); g.moveTo(x + 4 + q[0] * 7, y - 12); g.bezierCurveTo(x + 4 + q[0] * 30, y - 16, x + 4 + q[0] * 38, y - 36, x + 4 + q[0] * 30, y - 56); g.strokeStyle = INK; g.lineWidth = 14; g.stroke(); g.strokeStyle = GOLD; g.lineWidth = 8; g.stroke(); });
      shape(g, [x - 32, y + 20, x - 34, y - 14, x - 12, y - 24, x + 8, y - 24, x + 32, y - 24, x + 48, y - 8, x + 46, y + 20, x + 24, y + 8, x - 8, y + 8, x - 32, y + 20], '#e8553d', 6);
      g.save(); blobby(g, [x - 32, y + 20, x - 34, y - 14, x - 12, y - 24, x + 8, y - 24, x + 32, y - 24, x + 48, y - 8, x + 46, y + 20, x + 24, y + 8, x - 8, y + 8, x - 32, y + 20]); g.clip(); disc(g, x - 14, y - 16, 20, '#ff8a6a'); [-14, 6, 28].forEach(function (d) { line(g, x + d, y - 26, x + d * 1.25 - 1, y + 16, '#b93a2a', 3); }); g.restore();
      g.beginPath(); g.moveTo(x - 38, y + 23); g.quadraticCurveTo(x + 6, y + 2, x + 50, y + 22); g.strokeStyle = INK; g.lineWidth = 13; g.stroke(); g.strokeStyle = GOLD; g.lineWidth = 7; g.stroke();
      T.starPath(g, x + 2, y - 2, 12, 5.4); fillStroke(g, '#fff6c4', INK, 4); g.fill();
    },
    // ---- 強敵の品（4つ）：ほかの かぶりものより ひとまわり大きい
    oni: function (g, x, y) {                          // 鬼の お面：頭の上に はね上げて。つの2本・ぎょろ目・きば・もじゃもじゃの かみ
      g.save(); g.translate(x + 6, y - 8); g.rotate(-0.08);
      shape(g, [-34, 16, -48, 6, -50, -18, -36, -26, -40, -40, -18, -46, -10, -36, 0, -48, 20, -48, 24, -36, 40, -42, 54, -22, 42, -14, 54, 0, 44, 18, 30, 20, 10, 26, -14, 24, -34, 16], '#2a2350', 6);
      [[-20, -30, -34, -44, -30, -66, -16, -76, -14, -56, -8, -44, -4, -34], [24, -32, 40, -44, 44, -66, 32, -78, 26, -58, 16, -46, 8, -34]].forEach(function (q) { g.beginPath(); g.moveTo(q[0], q[1]); g.bezierCurveTo(q[2], q[3], q[4], q[5], q[6], q[7]); g.bezierCurveTo(q[8], q[9], q[10], q[11], q[12], q[13]); g.closePath(); fillStroke(g, '#ffd84a', INK, 5.4); g.fill(); });
      line(g, -27, -54, -19, -50, '#c88a1c', 3); line(g, 38, -54, 30, -51, '#c88a1c', 3);
      shape(g, [-32, 0, -34, -28, -16, -36, 2, -36, 24, -36, 40, -26, 38, 0, 36, 20, 18, 26, 2, 26, -16, 26, -30, 18, -32, 0], '#e8362a', 6); g.save(); blobby(g, [-32, 0, -34, -28, -16, -36, 2, -36, 24, -36, 40, -26, 38, 0, 36, 20, 18, 26, 2, 26, -16, 26, -30, 18, -32, 0]); g.clip(); disc(g, -14, -22, 18, '#ff7a5a'); g.restore();
      [[-14, -1], [18, 1]].forEach(function (q) { ell(g, q[0], -9, 8.4, 8, '#fff6c4', INK, 3.4); disc(g, q[0] - 1, -8, 3.4, INK); line(g, q[0] - 11 * q[1], -22 + (q[1] > 0 ? 7 : 7), q[0] + 9 * q[1], -20, INK, 6); });
      ell(g, 2, 2, 6, 4, '#a82030', INK, 2.6);
      g.beginPath(); g.moveTo(-18, 9); g.quadraticCurveTo(2, 20, 24, 9); g.lineTo(20, 18); g.quadraticCurveTo(2, 25, -14, 18); g.closePath(); fillStroke(g, '#8a1428', INK, 3.4); g.fill(); poly(g, [-14, 12, -6, 14, -9, 3]); fillStroke(g, '#ffffff', INK, 2.6); g.fill(); poly(g, [12, 14, 20, 12, 16, 3]); fillStroke(g, '#ffffff', INK, 2.6); g.fill();
      g.restore();
    },
    shinju: function (g, x, y) {                       // 真珠の かざり：ひらいた貝と、ほほの横へ たれる真珠
      var i, q = [[-28, 16], [-33, 27], [-35, 38], [-34, 49]];
      g.beginPath(); g.moveTo(x - 34, y + 18); g.quadraticCurveTo(x + 6, y - 8, x + 44, y + 18); g.strokeStyle = INK; g.lineWidth = 12; g.stroke(); g.strokeStyle = '#8fe0e8'; g.lineWidth = 6.4; g.stroke();
      for (i = 0; i < 4; i++) { disc(g, x + q[i][0] - 2, y + q[i][1], 6.4, INK); disc(g, x + q[i][0] - 2, y + q[i][1], 4.4, '#fff6fa'); disc(g, x + q[i][0] - 3.4, y + q[i][1] - 1.4, 1.5, '#ffffff'); }
      [[-24, 8], [-10, 1], [32, 4], [42, 12]].forEach(function (p) { disc(g, x + p[0], y + p[1], 7.4, INK); disc(g, x + p[0], y + p[1], 5.2, '#ffe6f0'); });
      g.save(); g.translate(x + 12, y + 3); g.rotate(0.06);
      g.beginPath(); g.moveTo(0, 6); g.bezierCurveTo(-32, 2, -46, -20, -40, -38); g.quadraticCurveTo(-34, -46, -26, -42); g.quadraticCurveTo(-22, -56, -11, -51); g.quadraticCurveTo(0, -63, 11, -51); g.quadraticCurveTo(22, -56, 26, -42); g.quadraticCurveTo(34, -46, 40, -38); g.bezierCurveTo(46, -20, 32, 2, 0, 6); g.closePath(); fillStroke(g, '#ff9cc4', INK, 6); g.fill();
      g.save(); g.clip(); [[-29, -36], [-15, -46], [0, -50], [15, -46], [29, -36]].forEach(function (p) { line(g, 0, 4, p[0], p[1], '#ffd6e6', 5.4); }); g.restore();
      disc(g, 0, -8, 13, INK); disc(g, 0, -8, 10, '#ffffff'); disc(g, 3, -5, 6, '#e4dcf8'); disc(g, -3.4, -11.6, 3, '#ffffff');
      g.restore();
      T.starPath(g, x - 22, y - 4, 12, 5.6); fillStroke(g, '#ffb03a', INK, 4); g.fill();
    },
    chouchin: function (g, x, y) {                     // ちょうちん帽子：頭に 大きな ちょうちん（明かりつき）
      var i;
      g.globalAlpha = 0.5; Art.glow && Art.put(g, Art.glow, x + 6, y - 28, 2.3); g.globalAlpha = 1;
      [[-40, 22, -1], [52, 22, 1]].forEach(function (q) { line(g, x + 6 + q[2] * 26, y + 4, x + q[0], y + 8, INK, 4.6); ell(g, x + q[0], y + q[1] + 2, 9.4, 12, '#ffd84a', INK, 4); line(g, x + q[0] - 5, y + q[1] - 10, x + q[0] + 5, y + q[1] - 10, INK, 4); line(g, x + q[0] - 5, y + q[1] + 14, x + q[0] + 5, y + q[1] + 14, INK, 4); ell(g, x + q[0], y + q[1] + 2, 4, 7, '#fff6c4'); });
      ell(g, x + 6, y - 27, 37, 34, '#ff5a3c', INK, 6);
      g.save(); g.beginPath(); g.ellipse(x + 6, y - 27, 37, 34, 0, 0, Math.PI * 2); g.clip(); ell(g, x + 4, y - 26, 22, 24, '#ffb04a'); ell(g, x + 2, y - 25, 12, 15, '#fff0a8');
      for (i = -2; i < 3; i++) { g.beginPath(); g.ellipse(x + 6, y - 27 + i * 12, 38 - Math.abs(i) * 4, 5, 0, 0.1, Math.PI - 0.1); g.strokeStyle = 'rgba(150,30,20,0.7)'; g.lineWidth = 2.6; g.stroke(); } g.restore();
      T.starPath(g, x + 4, y - 25, 13, 5.8); fillStroke(g, '#e8362a', '#fff6c4', 3.4); g.fill();
      rrect(g, x - 14, y - 67, 40, 11, 4); fillStroke(g, '#2a2350', INK, 5); g.fill(); rrect(g, x - 17, y + 0, 46, 12, 4); fillStroke(g, '#2a2350', INK, 5); g.fill(); g.fillStyle = GOLD; g.fillRect(x - 13, y + 4, 38, 3); g.fillRect(x - 10, y - 63, 32, 3);
      g.beginPath(); g.arc(x + 6, y - 68, 11, Math.PI, 0); g.strokeStyle = INK; g.lineWidth = 6.4; g.stroke(); g.strokeStyle = GOLD; g.lineWidth = 2.6; g.stroke();
    },
    daiou: function (g, x, y) {                        // 大王の かんむり：いちばん大きい。水晶と 金の つの・星の光
      [[-1, 0], [1, 10]].forEach(function (q) { g.beginPath(); g.moveTo(x + 2 + q[0] * 22, y + 4); g.bezierCurveTo(x + 2 + q[0] * 54, y - 2, x + 2 + q[0] * 62, y - 30, x + 2 + q[0] * 44, y - 58); g.bezierCurveTo(x + 2 + q[0] * 48, y - 32, x + 2 + q[0] * 38, y - 20, x + 2 + q[0] * 16, y - 18); g.closePath(); fillStroke(g, GOLD, INK, 5.6); g.fill(); });
      cut(g, [x - 32, y + 14, x - 36, y - 22, x - 18, y - 8, x + 4, y - 44, x + 26, y - 8, x + 46, y - 22, x + 42, y + 14], GOLD, 6);
      g.save(); poly(g, [x - 32, y + 14, x - 36, y - 22, x - 18, y - 8, x + 4, y - 44, x + 26, y - 8, x + 46, y - 22, x + 42, y + 14]); g.clip(); g.fillStyle = '#fff0a8'; g.fillRect(x - 40, y - 50, 26, 80); g.fillStyle = '#d8901c'; g.fillRect(x - 40, y + 7, 90, 9); g.restore();
      cut(g, [x + 4, y - 84, x + 17, y - 60, x + 11, y - 32, x - 3, y - 32, x - 9, y - 60], '#b48cff', 5.6); poly(g, [x + 4, y - 80, x - 6, y - 60, x, y - 36, x + 4, y - 36]); g.fillStyle = '#ecdcff'; g.fill();
      [[-34, -24, '#ff5a8a'], [46, -24, '#4ad0e8']].forEach(function (q) { disc(g, x + q[0], y + q[1], 7.6, INK); disc(g, x + q[0], y + q[1], 5, q[2]); });
      [[-20, 0, '#4ad0e8'], [28, 0, '#ff5a8a']].forEach(function (q) { disc(g, x + q[0], y + q[1], 6, INK); disc(g, x + q[0], y + q[1], 3.8, q[2]); }); T.starPath(g, x + 4, y - 9, 13, 5.8); fillStroke(g, '#fff6c4', INK, 4); g.fill();
    },
  };
  Art.GEAR = GEAR;

  // ============================================================ はおり・ふく（胴といっしょに かたむく）。back = 体のうしろ / front = 体の前 / sleeve・cuff = そでの色
  var COAT_B = [54, 63, 46, 82, 36, 106, 30, 126, 52, 132, 78, 128, 104, 134, 128, 126, 148, 132, 164, 124, 148, 104, 126, 80, 102, 63, 90, 59, 66, 59, 54, 63];
  var COAT_L = [53, 65, 60, 62, 64, 66, 64, 70, 60, 88, 60, 106, 62, 125, 52, 130, 40, 129, 30, 125, 36, 104, 46, 82, 53, 65], COAT_R = [99, 65, 92, 62, 88, 66, 87, 70, 92, 88, 92, 106, 94, 126, 108, 133, 124, 130, 138, 124, 126, 102, 110, 82, 99, 65];
  function coat(main, lo, trim, mark) {
    return {
      back: function (g) { shape(g, COAT_B, lo, 5.6); },
      front: function (g) {
        [COAT_L, COAT_R].forEach(function (q, i) {
          shape(g, q, main, 5.2);
          g.save(); blobby(g, q); g.clip();
          g.beginPath(); if (i) { g.moveTo(90, 60); g.quadraticCurveTo(88, 90, 95, 134); } else { g.moveTo(62, 60); g.quadraticCurveTo(64, 90, 62, 134); } g.strokeStyle = trim; g.lineWidth = 8; g.stroke();
          g.beginPath(); if (i) { g.moveTo(92, 131); g.quadraticCurveTo(116, 134, 142, 120); } else { g.moveTo(66, 129); g.quadraticCurveTo(46, 134, 26, 122); } g.lineWidth = 5; g.stroke();
          g.restore();
        });
        mark(g);
      },
    };
  }
  var SAKURA = coat('#ffaed0', '#f27fae', '#ffffff', function (g) { [[46, 110, 1.35], [51, 86, 0.95], [112, 104, 1.5], [104, 82, 1], [126, 119, 0.9]].forEach(function (q) { Art.drawHat(g, 'haru', q[0], q[1], q[2]); }); });
  SAKURA.sleeve = '#ffaed0'; SAKURA.cuff = '#ffffff'; SAKURA.open = true;      // open ＝ 前が あいている（おびは 下に見える）
  var AOZAKURA = coat('#8accff', '#5296dc', '#ffffff', function (g) { [[46, 110, 1.35], [51, 86, 0.95], [112, 104, 1.5], [104, 82, 1], [126, 119, 0.9]].forEach(function (q) { disc(g, q[0], q[1], 7.4 * q[2], 'rgba(255,255,255,0.55)'); Art.drawHat(g, 'haru', q[0], q[1], q[2] * 0.9); }); });
  AOZAKURA.sleeve = '#8accff'; AOZAKURA.cuff = '#ffffff'; AOZAKURA.open = true;
  var YORU = coat('#33287a', '#221a58', GOLD, function (g) { [[46, 108, 6.5], [51, 86, 4], [113, 102, 8], [105, 82, 4], [126, 117, 4.4]].forEach(function (q) { T.starPath(g, q[0], q[1], q[2], q[2] * 0.44); g.fillStyle = '#fff2a8'; g.fill(); }); [[43, 96], [54, 116], [101, 92], [120, 92], [108, 120]].forEach(function (q) { disc(g, q[0], q[1], 1.5, '#b9c4ff'); }); });
  YORU.sleeve = '#33287a'; YORU.cuff = GOLD; YORU.open = true;
  var ASA = coat('#ff9668', '#e2624e', '#fff3bc', function (g) {      // 朝やけ：のぼる日と 雲
    disc(g, 114, 108, 11, '#fff3bc'); [0, 1, 2, 3, 4, 5, 6, 7].forEach(function (i) { var a = i * 0.785; line(g, 114 + Math.cos(a) * 14, 108 + Math.sin(a) * 14, 114 + Math.cos(a) * 18, 108 + Math.sin(a) * 18, '#fff3bc', 3); });
    [[44, 112, 1], [106, 84, 0.72], [52, 92, 0.7]].forEach(function (q) { disc(g, q[0] - 6 * q[2], q[1], 5 * q[2], '#ffe0e8'); disc(g, q[0], q[1] - 3 * q[2], 6.4 * q[2], '#ffe0e8'); disc(g, q[0] + 7 * q[2], q[1], 4.6 * q[2], '#ffe0e8'); });
  });
  ASA.sleeve = '#ff9668'; ASA.cuff = '#fff3bc'; ASA.open = true;
  function mantOf(A, B) { return {                     // マント：うしろへ 大きく ふくらむ
      back: function (g) {
        shape(g, [60, 62, 50, 88, 46, 112, 40, 132, 60, 126, 72, 138, 92, 130, 112, 142, 128, 128, 148, 134, 168, 130, 172, 104, 146, 78, 106, 62, 92, 57, 72, 57, 60, 62], A);
        g.save(); blobby(g, [60, 62, 50, 88, 46, 112, 40, 132, 60, 126, 72, 138, 92, 130, 112, 142, 128, 128, 148, 134, 168, 130, 172, 104, 146, 78, 106, 62, 92, 57, 72, 57, 60, 62]); g.clip();
        [[104, 60, 118, 100, 112, 142], [112, 62, 146, 94, 150, 138]].forEach(function (q) { g.beginPath(); g.moveTo(q[0], q[1]); g.quadraticCurveTo(q[2], q[3], q[4], q[5]); g.strokeStyle = B; g.lineWidth = 8; g.stroke(); });
        g.beginPath(); g.moveTo(60, 128); g.quadraticCurveTo(100, 136, 168, 126); g.strokeStyle = GOLD; g.lineWidth = 6; g.stroke();
        g.restore();
      },
      front: function (g) { shape(g, [49, 72, 50, 60, 64, 58, 76, 58, 90, 58, 102, 60, 104, 72, 94, 80, 58, 80, 49, 72], A, 5); disc(g, 62, 77, 7.4, INK); disc(g, 62, 77, 5, GOLD); },
    }; }
  function haneOf(A, B, C) { return {                  // はね（A 羽・B すじ・C さきの星。無ければ なし）
      back: function (g) {
        var W = [[94, 86, 104, 44, 138, 12, 184, 10, 182, 28, 172, 34, 164, 38, 176, 46, 170, 58, 156, 60, 162, 70, 152, 80, 140, 80, 140, 90, 124, 96, 110, 96, 102, 96, 96, 92, 94, 86], [58, 84, 46, 50, 24, 28, -10, 28, -10, 42, 0, 50, 8, 52, -2, 60, 4, 70, 18, 70, 14, 80, 24, 88, 34, 86, 38, 94, 52, 94, 58, 84]];
        W.forEach(function (q, i) {
          shape(g, q, A, 5.6);
          g.save(); blobby(g, q); g.clip(); g.strokeStyle = B; g.lineWidth = 5;
          (i ? [[52, 74, 30, 52, 2, 46], [52, 84, 34, 70, 10, 64], [52, 90, 40, 82, 26, 82]] : [[104, 76, 134, 42, 168, 34], [104, 86, 134, 62, 160, 58], [104, 92, 126, 80, 146, 78]]).forEach(function (z) { g.beginPath(); g.moveTo(z[0], z[1]); g.quadraticCurveTo(z[2], z[3], z[4], z[5]); g.stroke(); });
          g.restore();
        });
        if (C) [[160, 24, 6.4], [142, 40, 4], [150, 62, 5], [6, 40, 5.6], [24, 54, 3.8], [26, 74, 4.4]].forEach(function (q) { T.starPath(g, q[0], q[1], q[2], q[2] * 0.44); g.fillStyle = C; g.fill(); });
      },
      front: null,
    }; }
  function dressOf(F3, F2, F1, bow) { return {         // ドレス：3だんの フリル（下・中・上の色と、うしろの むすび目の かげ）
      back: function (g) { shape(g, [92, 88, 104, 72, 134, 70, 130, 88, 134, 104, 108, 102, 92, 92], '#ffffff', 5); shape(g, [94, 92, 110, 98, 126, 114, 118, 128, 106, 126, 98, 110, 92, 96], bow, 5); },
      front: function (g) {
        [[126, 21, 131, F3], [112, 32, 119, F2], [98, 44, 107, F1]].forEach(function (q) {
          var y = q[0], a = q[1], b = q[2], n = 6, i;
          g.beginPath(); g.moveTo(56, 90); g.lineTo(98, 90); g.lineTo(b, y - 4);
          for (i = 0; i < n; i++) { var x0 = b - (b - a) * i / n, x1 = b - (b - a) * (i + 1) / n; g.quadraticCurveTo((x0 + x1) / 2, y + 9, x1, y - 4); }
          g.closePath(); fillStroke(g, q[3], INK, 5); g.fill();
        });
        [[48, 119, 4.6], [76, 122, 5.6], [106, 118, 4.6], [62, 105, 4], [94, 105, 4.4]].forEach(function (q) { T.starPath(g, q[0], q[1], q[2], q[2] * 0.44); g.fillStyle = '#ffffff'; g.fill(); });
        shape(g, [54, 66, 60, 60, 92, 60, 99, 66, 101, 80, 101, 88, 100, 94, 84, 98, 68, 98, 53, 94, 51, 84, 52, 76, 54, 66], F2, 5);
        poly(g, [64, 64, 76, 80, 88, 64]); g.fillStyle = '#ffffff'; g.fill(); T.starPath(g, 76, 88, 7.6, 3.4); fillStroke(g, GOLD, INK, 3); g.fill();
      },
      sleeve: F2, cuff: '#ffffff',
    }; }
  function yoroiOf(A, B, hiC, S1, S2, trim, star) { return {      // よろい（A 板・B かげ・hiC つや・S1 S2 おどしの色・trim ふち・star むねの星）
      back: null,
      front: function (g) {
        [[50, 98, 60, 116, 44, 122, 38, 104], [62, 100, 78, 100, 78, 122, 60, 122], [81, 100, 96, 99, 104, 120, 82, 122]].forEach(function (q, i) { cut(g, q, i === 1 ? S1 : S2, 5); line(g, q[0] + 5, q[1] + 10, q[2] - 3, q[3] + 10, trim, 3); });
        shape(g, [52, 66, 62, 60, 90, 60, 100, 66, 104, 82, 103, 92, 99, 100, 84, 104, 68, 104, 53, 100, 49, 92, 48, 80, 52, 66], A, 5.6);
        g.save(); blobby(g, [52, 66, 62, 60, 90, 60, 100, 66, 104, 82, 103, 92, 99, 100, 84, 104, 68, 104, 53, 100, 49, 92, 48, 80, 52, 66]); g.clip(); g.fillStyle = B; g.fillRect(88, 58, 20, 50); disc(g, 60, 70, 10, hiC); g.restore();
        line(g, 54, 92, 99, 92, B, 3); T.starPath(g, 74, 80, 9, 4); fillStroke(g, star, INK, 3.4); g.fill();
        [[42, 64, 0], [94, 62, 1]].forEach(function (q) { rrect(g, q[0], q[1], 19, 9, 3); fillStroke(g, A, INK, 4.4); g.fill(); rrect(g, q[0] - 3 + q[2] * 4, q[1] + 9, 21, 9, 3); fillStroke(g, S1, INK, 4.4); g.fill(); });
      },
      sleeve: S2, cuff: trim,
    }; }
  var CLOTH = {
    sakura: SAKURA, sakura_ao: AOZAKURA,
    yoru: YORU, yoru_asa: ASA,
    mant: mantOf('#d8364a', '#a82038'), mant_ao: mantOf('#2f78dc', '#1c509c'),
    hane: haneOf('#ffffff', '#b8d4ff', ''), hane_yoru: haneOf('#3a3590', '#6a62d0', '#ffe45c'),
    dress: dressOf('#5fb4f4', '#8fd4ff', '#c4ecff', '#e4f2ff'), dress_momo: dressOf('#f470a8', '#ff9cc8', '#ffd2e6', '#ffe8f2'),
    yoroi: yoroiOf('#ffcf4a', '#d48e20', '#fff0a8', '#e8553d', '#c43a34', GOLD, '#e8485a'), yoroi_gin: yoroiOf('#d4dcf0', '#94a0c4', '#ffffff', '#3f78d8', '#2a549c', '#f2f5ff', '#ffc93c'),
    // ---- 強敵の品（2つ）
    yukihime: { open: true,                                        // 雪姫の衣：ふわふわの えり・長い そで・雪の もよう・うしろに 羽衣
      back: function (g) {
        g.beginPath(); g.moveTo(58, 74); g.bezierCurveTo(-6, 40, 10, -20, 74, -30); g.bezierCurveTo(150, -40, 190, 10, 162, 60); g.bezierCurveTo(150, 84, 176, 92, 184, 112); g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 17; g.stroke(); g.strokeStyle = 'rgba(190,240,255,0.95)'; g.lineWidth = 10.4; g.stroke(); g.beginPath(); g.moveTo(58, 70); g.bezierCurveTo(-2, 38, 14, -18, 74, -27); g.bezierCurveTo(146, -36, 184, 10, 158, 58); g.strokeStyle = '#ffffff'; g.lineWidth = 3.4; g.stroke();
        shape(g, [54, 63, 42, 86, 30, 112, 20, 130, 46, 142, 78, 134, 104, 144, 130, 134, 158, 142, 174, 128, 156, 106, 130, 80, 102, 63, 90, 59, 66, 59, 54, 63], '#9cc8f8', 5.6);
      },
      front: function (g) {
        [[53, 65, 60, 62, 64, 66, 64, 70, 60, 88, 60, 106, 62, 128, 50, 136, 34, 136, 20, 130, 30, 106, 44, 82, 53, 65], [99, 65, 92, 62, 88, 66, 87, 70, 92, 88, 92, 106, 94, 130, 112, 138, 134, 136, 150, 128, 132, 104, 112, 82, 99, 65]].forEach(function (q, i) {
          shape(g, q, '#ffffff', 5.2); g.save(); blobby(g, q); g.clip(); ell(g, i ? 122 : 38, 142, 44, 22, '#a8dcff'); (i ? [[112, 104, 9], [126, 122, 6.4], [103, 84, 5]] : [[46, 108, 8.4], [52, 86, 5], [36, 124, 5.4]]).forEach(function (f) { for (var k = 0; k < 3; k++) { var a = k * Math.PI / 3 + 0.5; line(g, f[0] - Math.cos(a) * f[2], f[1] - Math.sin(a) * f[2], f[0] + Math.cos(a) * f[2], f[1] + Math.sin(a) * f[2], '#6cb0f4', 2.6); } }); g.beginPath(); if (i) { g.moveTo(90, 60); g.quadraticCurveTo(88, 90, 95, 140); } else { g.moveTo(62, 60); g.quadraticCurveTo(64, 90, 62, 140); } g.strokeStyle = '#7a8ae0'; g.lineWidth = 7; g.stroke(); g.restore();
        });
        T.blob(g, [[52, 70, 9], [62, 65, 9], [74, 63, 9], [86, 64, 9], [97, 68, 9.4]], '#ffffff', INK, 3); [[56, 66], [70, 60], [84, 60], [95, 65]].forEach(function (q) { disc(g, q[0], q[1], 3.4, '#e4f2ff'); });
        T.starPath(g, 76, 82, 8, 3.6); fillStroke(g, '#8fe0ff', INK, 3.4); g.fill();
      },
      sleeve: '#ffffff', cuff: '#8fc8ff',
    },
    ryu: {                                             // 竜の よろい：うろこの どう・かたに 竜の頭・うしろに つばさと とげの しっぽ
      back: function (g) {
        g.beginPath(); g.moveTo(88, 98); g.bezierCurveTo(130, 140, 172, 134, 178, 100); g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 27; g.stroke(); g.strokeStyle = '#1f8a7a'; g.lineWidth = 18; g.stroke(); [[120, 118, 122, 102, 134, 116], [140, 122, 146, 104, 154, 118], [160, 116, 170, 100, 173, 116]].forEach(function (q) { cut(g, q, GOLD, 4); }); cut(g, [168, 104, 164, 74, 180, 84, 196, 72, 190, 104], GOLD, 5);
        [[92, 78, 112, 26, 150, 4, 188, 2, 182, 26, 196, 40, 178, 50, 184, 68, 162, 68, 150, 84, 124, 82, 104, 92]].forEach(function (q) { cut(g, q, '#2fae98', 6); [[112, 76, 184, 6], [112, 78, 192, 40], [112, 80, 180, 66]].forEach(function (z) { line(g, z[0], z[1], z[2], z[3], '#14685c', 4.4); }); });
        cut(g, [60, 78, 46, 34, 18, 16, -12, 20, -4, 38, -14, 50, 4, 56, 2, 72, 22, 72, 34, 84, 50, 88], '#2fae98', 6); [[46, 76, -8, 23], [44, 78, -10, 50], [44, 80, 4, 70]].forEach(function (z) { line(g, z[0], z[1], z[2], z[3], '#14685c', 4.4); });
      },
      front: function (g) {
        var B = [52, 66, 62, 60, 90, 60, 100, 66, 104, 82, 103, 94, 98, 104, 84, 108, 68, 108, 54, 104, 49, 94, 48, 80, 52, 66], i, j;
        [[50, 100, 60, 116, 44, 124, 36, 104], [62, 102, 78, 102, 78, 124, 60, 124], [81, 102, 97, 100, 106, 122, 82, 124]].forEach(function (q, k) { cut(g, q, k === 1 ? '#1f8a7a' : '#14685c', 5); line(g, q[0] + 5, q[1] + 11, q[2] - 3, q[3] + 10, GOLD, 3); });
        shape(g, B, '#2fae98', 5.6); g.save(); blobby(g, B); g.clip(); for (i = 0; i < 4; i++) for (j = 0; j < 5; j++) { g.beginPath(); g.arc(50 + j * 13 + (i % 2) * 6.5, 64 + i * 11, 7, 0.05 * Math.PI, 0.95 * Math.PI); g.strokeStyle = '#14685c'; g.lineWidth = 3; g.stroke(); } ell(g, 74, 106, 34, 9, '#ffe9b0'); g.restore();
        disc(g, 74, 83, 11, INK); disc(g, 74, 83, 8, '#ff5a3c'); disc(g, 71.4, 80, 2.8, '#ffd8c8');
        // かたの 竜の頭（左の 手前）と、右の かたあて
        shape(g, [58, 70, 52, 58, 38, 56, 30, 62, 22, 60, 12, 66, 12, 74, 14, 82, 28, 84, 36, 80, 46, 84, 56, 80, 58, 70], '#2fae98', 5); cut(g, [48, 60, 54, 42, 40, 56], GOLD, 4); cut(g, [38, 58, 40, 44, 30, 60], GOLD, 4); ell(g, 36, 66, 4, 3.6, '#ffe45c', INK, 2.2); disc(g, 35, 66.4, 1.5, INK); disc(g, 17, 70, 1.6, INK); g.beginPath(); g.moveTo(14, 77); g.lineTo(36, 77); g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke(); poly(g, [20, 77, 25, 77, 22, 82]); g.fillStyle = '#ffffff'; g.fill();
        shape(g, [92, 64, 100, 56, 114, 60, 118, 70, 118, 78, 108, 82, 96, 80, 90, 74, 90, 68, 92, 64], '#2fae98', 5); cut(g, [104, 60, 112, 44, 116, 64], GOLD, 4);
      },
      sleeve: '#1f8a7a', cuff: GOLD,
    },
  };
  Art.CLOTH = CLOTH;

  // ============================================================ 組み立て
  var GRIP = { think: [98, 92], joy: [107, 62], ouch: [106, 86] };
  function drawHero(g, id, col, scarf, wear, pose) {
    var H = HERO[id] || HERO.boy, P = POSE[pose] || POSE.stand, K = CLOTH[wear.c] || null, sl = (K && K.sleeve) || H.sleeve || col.main, cf = (K && K.cuff) || H.cuff, top = H.top || [66, 9];
    pick = { r: wear.r || 'none', k: wear.k || 'none', o: wear.o || 'none' };
    ell(g, 73, 142, P.air ? 36 : P.feet === 'lunge' ? 62 : 50, P.air ? 4.5 : 6.5, 'rgba(22,24,72,0.3)');
    inTorso(g, P, function () { if (K && K.back) K.back(g, col); if (H.back) H.back(g, col); if (pick.o !== 'none') obiKnot(g); });
    if (H.hairBack) inHead(g, P, function () { H.hairBack(g, col); });
    if (!P.arm) inTorso(g, P, function () {            // うしろの そで
      cut(g, [94, 68, 117, 76, 114, 95, 96, 91], K && K.sleeve ? sl : H.sleeve || col.lo);
      poly(g, [110.5, 74, 117, 76, 114, 95, 107.5, 93.5, 111, 89, 106.5, 84.5, 110.5, 80, 106.5, 77]); g.fillStyle = cf; g.fill();
    });
    H.legs(g, P, col);
    inTorso(g, P, function () { H.body(g, col); if (pick.o !== 'none' && K && K.open) obiBand(g); if (K && K.front) K.front(g, col); if (pick.o !== 'none' && !(K && K.open)) obiBand(g); });
    inHead(g, P, function () { H.head(g, P.mood, col); drawOrnament(g, wear.h, top[0], top[1]); });
    inTorso(g, P, function () { ell(g, 76, 69, 23, 8, scarf || col.scarf, INK, 3); if (P.arm) freeArm(g, P.arm, sl, cf, H.hand); });
  }
  function hands(g, y, hand, one) { disc(g, 64, y, 10, INK); disc(g, 64, y, 7.2, hand || SKIN); if (!one) { disc(g, 104, y, 9.4, INK); disc(g, 104, y, 6.8, hand || SKIN); } }

  // なびくマフラー：点の鎖（pts = [{x, y}…]）を「帯」にして描く。つけ根は細く、すぐ広がって、先は二またに割れる（切り絵の はちまき・マフラーの形）。
  // 毎フレーム呼ばれる（戦場の主人公）。パスは1本・点は 20 こほど
  var rbL = [], rbR = [];
  Art.ribbon = function (g, pts, k, col) {
    var n = pts.length, i, p, q, dx, dy, d, w;
    if (n < 3) return;
    for (i = 0; i < n; i++) {
      p = pts[i ? i - 1 : 0]; q = pts[i < n - 1 ? i + 1 : n - 1];
      dx = q.x - p.x; dy = q.y - p.y; d = Math.sqrt(dx * dx + dy * dy) || 1;
      w = (2.6 + 4.2 * Math.min(1, i / 2.2) + (i === n - 1 ? 1.4 : 0)) * k;
      rbL[i * 2] = pts[i].x - dy / d * w; rbL[i * 2 + 1] = pts[i].y + dx / d * w;
      rbR[i * 2] = pts[i].x + dy / d * w; rbR[i * 2 + 1] = pts[i].y - dx / d * w;
    }
    p = pts[n - 1]; q = pts[n - 2];
    g.beginPath();
    g.moveTo(rbL[0], rbL[1]);
    for (i = 1; i < n; i++) g.lineTo(rbL[i * 2], rbL[i * 2 + 1]);
    g.lineTo(p.x + (q.x - p.x) * 0.7, p.y + (q.y - p.y) * 0.7);          // 二またの谷
    for (i = n - 1; i >= 0; i--) g.lineTo(rbR[i * 2], rbR[i * 2 + 1]);
    g.closePath();
    g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 5 * k; g.stroke();
    g.fillStyle = col; g.fill();
    // 先のほうに白い帯を1本（ひらひらの向きが見える）
    i = n - 3;
    g.beginPath();
    g.moveTo(rbL[i * 2], rbL[i * 2 + 1]); g.lineTo(rbL[i * 2 + 2], rbL[i * 2 + 3]); g.lineTo(rbR[i * 2 + 2], rbR[i * 2 + 3]); g.lineTo(rbR[i * 2], rbR[i * 2 + 1]);
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,0.42)'; g.fill();
  };

  // そで：かた (sx, sy) から、武器をにぎる手 (gx, gy) へ。先が広がる そでと そで口（色は いまの主人公と着がえから）。毎フレーム呼ばれる
  var sleeveCol = '', cuffCol = '#ffffff';
  Art.sleeve = function (g, sx, sy, gx, gy, k, col) {
    var dx = gx - sx, dy = gy - sy, d = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / d, ny = dx / d, w0 = 6.2 * k, w1 = 9.4 * k;
    var ex = sx + dx * 0.84, ey = sy + dy * 0.84, bx = sx + dx * 0.62, by = sy + dy * 0.62, wb = w0 + (w1 - w0) * 0.74;
    g.beginPath();
    g.moveTo(sx + nx * w0, sy + ny * w0); g.lineTo(ex + nx * w1, ey + ny * w1); g.lineTo(ex - nx * w1, ey - ny * w1); g.lineTo(sx - nx * w0, sy - ny * w0);
    g.closePath();
    g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 5.5 * k; g.stroke();
    g.fillStyle = sleeveCol || col.main; g.fill();
    g.beginPath();
    g.moveTo(bx + nx * wb, by + ny * wb); g.lineTo(ex + nx * w1, ey + ny * w1); g.lineTo(ex - nx * w1, ey - ny * w1); g.lineTo(bx - nx * wb, by - ny * wb);
    g.closePath();
    g.fillStyle = cuffCol; g.fill();
  };

  // かぶと飾り（頭のてっぺんの少し前に立つ。金の切り絵）。(x, y) = つけ根
  function drawOrnament(g, orn, x, y, icon) {
    if (!orn || orn === 'none') return;
    if (orn === 'mikazuki') {                                        // 三日月の前立て
      g.beginPath(); g.arc(x + 1, y - 17, 19, -0.18 * Math.PI, 1.18 * Math.PI); g.arc(x + 1, y - 25.5, 16.2, 1.03 * Math.PI, -0.03 * Math.PI, true); g.closePath();     // つのが上へ のびた細い月（帯に うもれない高さ）
      fillStroke(g, GOLD, INK, 5); g.fill();
    } else if (orn === 'hoshi') {                                    // 星
      T.starPath(g, x, y - 12, 15, 6.6);
      fillStroke(g, GOLD, INK, 5); g.fill();
      T.starPath(g, x - 1, y - 13, 7.5, 3.4); g.fillStyle = '#fff6c4'; g.fill();
    } else if (orn === 'tsuno') {                                    // 二本の つの
      g.beginPath(); g.moveTo(x - 9, y + 1); g.quadraticCurveTo(x - 25, y - 6, x - 26, y - 27);
      g.moveTo(x + 13, y); g.quadraticCurveTo(x + 30, y - 8, x + 30, y - 29);
      g.strokeStyle = INK; g.lineWidth = 13; g.stroke();
      g.strokeStyle = GOLD; g.lineWidth = 7; g.stroke();
    } else if (orn === 'kanmuri') {                                  // かんむり
      poly(g, [x - 19, y + 2, x - 22, y - 20, x - 10, y - 9, x + 1, y - 25, x + 11, y - 9, x + 24, y - 20, x + 21, y + 2]);
      fillStroke(g, GOLD, INK, 5); g.fill();
      disc(g, x + 1, y - 6, 4.2, INK); disc(g, x + 1, y - 6, 2.6, '#e8553d');
    }
    // 2しゅうめ の ごほうび：季節の かざり
    else if (orn === 'sakura') { [[0, -16, 2.5], [-17, -7, 1.7], [18, -7, 1.7]].forEach(function (q) { Art.drawHat(g, 'haru', x + q[0], y + q[1], q[2]); }); }
    else if (orn === 'momiji') { [[-14, -9, 1.9], [16, -9, 1.9], [1, -18, 2.4]].forEach(function (q) { Art.drawHat(g, 'aki', x + q[0], y + q[1], q[2]); }); }
    else if (orn === 'yuki') { Art.drawHat(g, 'fuyu', x + 1, y - 17, 2.9); }
    else if (GEAR[orn]) { GEAR[orn](g, x, y, icon); return; }
    rrect(g, x - 17, y - 2, 36, 7, 3.5);                             // つけ根の帯
    fillStroke(g, GOLD, INK, 4); g.fill();
  }
  // ------------------------------------------------------------ 武器「星のやり」（276×60、にぎり 64,30、右が穂先）。つきぬける
  function drawSpear(g, col, hand, one) {
    rrect(g, 6, 26, 188, 8, 4);
    fillStroke(g, '#34408f', INK, 6); g.fill();
    [18, 96, 146].forEach(function (x) { g.fillStyle = GOLD; g.fillRect(x, 26, 7, 8); });
    disc(g, 6, 30, 7.5, INK); disc(g, 6, 30, 4.8, GOLD);
    g.beginPath(); g.moveTo(182, 36); g.quadraticCurveTo(170, 50, 158, 47); g.quadraticCurveTo(170, 42, 174, 34); g.closePath();   // ふさ
    fillStroke(g, '#e8553d', INK, 4); g.fill();
    poly(g, [186, 21, 200, 21, 200, 39, 186, 39]);                   // 口金
    fillStroke(g, GOLD, INK, 5.5); g.fill();
    poly(g, [200, 30, 216, 14, 268, 30, 216, 46]);                   // 穂（ほそ長い ひし形）
    fillStroke(g, '#fffbea', INK, 6); g.fill();
    g.save(); g.clip();
    poly(g, [200, 30, 268, 30, 216, 48]); g.fillStyle = col.main; g.fill();
    poly(g, [246, 0, 280, 0, 280, 60, 246, 60]); g.fillStyle = '#ffd84a'; g.fill();
    g.restore();
    line(g, 210, 25, 236, 26, '#ffffff', 2.4);
    hands(g, 30, hand, one);
  }

  // ------------------------------------------------------------ 武器「風の大うちわ」（250×132、にぎり 64,66）。たつまきを起こす
  function drawFan(g, col, hand, one) {
    rrect(g, 8, 61, 126, 10, 5);
    fillStroke(g, '#a5302e', INK, 6); g.fill();
    [16, 92].forEach(function (x) { g.fillStyle = GOLD; g.fillRect(x, 61, 8, 10); });
    disc(g, 8, 66, 8, INK); disc(g, 8, 66, 5.2, GOLD);
    g.beginPath(); g.ellipse(184, 66, 60, 58, 0, 0, Math.PI * 2);    // うちわの面
    fillStroke(g, '#fffbea', INK, 6); g.fill();
    g.save(); g.clip();
    g.fillStyle = col.main; g.fillRect(124, 98, 130, 40);
    g.fillStyle = col.hi; g.fillRect(124, 0, 130, 22);
    g.strokeStyle = 'rgba(27,32,80,0.22)'; g.lineWidth = 2;          // ほね
    [-0.9, -0.45, 0, 0.45, 0.9].forEach(function (a) { g.beginPath(); g.moveTo(128, 66); g.lineTo(128 + Math.cos(a) * 130, 66 + Math.sin(a) * 130); g.stroke(); });
    g.restore();
    T.starPath(g, 190, 66, 24, 10.5, 5, 0);
    fillStroke(g, '#ffd84a', INK, 4.5); g.fill();
    poly(g, [120, 54, 136, 50, 136, 82, 120, 78]);                   // 金の つけ根
    fillStroke(g, GOLD, INK, 5.5); g.fill();
    hands(g, 66, hand, one);
  }

  // ------------------------------------------------------------ 武器「流れ星の大筆」（230×60、にぎり 64,30、右が穂先）
  function drawBrush(g, col, hand, one) {
    rrect(g, 8, 25, 144, 10, 5);
    fillStroke(g, '#a5302e', INK, 6); g.fill();
    [16, 96, 140].forEach(function (x) { g.fillStyle = GOLD; g.fillRect(x, 25, 8, 10); });
    disc(g, 8, 30, 8, INK); disc(g, 8, 30, 5.2, GOLD);
    poly(g, [150, 22, 166, 15, 166, 45, 150, 38]);                   // 金の つけ根
    fillStroke(g, GOLD, INK, 6); g.fill();
    g.beginPath();                                                   // 穂
    g.moveTo(166, 13); g.quadraticCurveTo(202, 8, 227, 30); g.quadraticCurveTo(202, 52, 166, 47); g.closePath();
    fillStroke(g, '#fffbea', INK, 6); g.fill();
    g.save(); g.clip();
    poly(g, [196, 0, 204, 14, 198, 24, 206, 34, 198, 46, 202, 60, 240, 60, 240, 0]);
    g.fillStyle = col.main; g.fill();
    poly(g, [213, 0, 218, 22, 213, 34, 219, 60, 240, 60, 240, 0]);
    g.fillStyle = '#ffd84a'; g.fill();
    g.restore();
    line(g, 172, 21, 190, 19, '#ffffff', 2.4);
    // 手
    hands(g, 30, hand, one);
  }
  // 武器の絵：{ fn, w, h, ax, ay, tip（にぎりから光る先まで）}
  var WEAPON = {
    fude: { fn: drawBrush, w: 236, h: 60, ax: 64, ay: 30, tip: 150 },
    yari: { fn: drawSpear, w: 276, h: 60, ax: 64, ay: 30, tip: 178 },
    uchiwa: { fn: drawFan, w: 250, h: 132, ax: 64, ay: 66, tip: 122 },
  };
  var BOX = { x: 62, y: 70, w: 290, h: 220 };       // 絵の余白（つの・ぼうし・しっぽ・はね が切れない大きさ）。(75, 142) が足もと

  // ------------------------------------------------------------ 主人公を用意する。wear = { w: 武器, h: かぶりもの, c: はおり, o: おび, k: くつ, r: 髪の色 … }（省くと最初の形）、who = 主人公の id
  var now = null, poses = {};                       // いまの主人公の材料と、作ってある姿勢の絵
  function sprite(o, pose) { return T.sprite(BOX.w, BOX.h, 75 + BOX.x, 142 + BOX.y, function (g) { g.translate(BOX.x, BOX.y); drawHero(g, o.id, o.col, o.scarf, o.wear, pose); }); }
  Art.buildHero = function (col, scarf, wear, who) {
    var w = Art.realWear(wear || {}), wp = WEAPON[w.w] || WEAPON.fude, id = HERO[who] ? who : 'boy', H = HERO[id], K = CLOTH[w.c], st = Art.heroAt('stand');
    now = { id: id, col: col, scarf: scarf, wear: w }; poses = {};
    Art.heroId = id;
    sleeveCol = (K && K.sleeve) || H.sleeve || ''; cuffCol = (K && K.cuff) || H.cuff;
    Art.hero = poses.stand = sprite(now, 'stand');
    Art.brush = T.sprite(wp.w, wp.h, wp.ax, wp.ay, function (g) { wp.fn(g, col, H.hand, false); });
    Art.brush1 = T.sprite(wp.w, wp.h, wp.ax, wp.ay, function (g) { wp.fn(g, col, H.hand, true); });      // 片手で持つ（考える・よろこぶ・のけぞる）
    Art.brushTip = wp.tip;                          // にぎりから穂先まで
    Art.heroHand = st.hand; Art.heroNeck = st.neck; Art.heroShoulder = st.shoulder;
  };
  // 姿勢 pose の絵（はじめて使うときに作る。main.js が、合戦の前に1つずつ先に作っておく）
  Art.heroPose = function (pose) { return poses[pose] || (poses[pose] = sprite(now, pose)); };
  // 姿勢 pose の、にぎり・くび・かたの位置（足もとから）。one = 片手で武器を持つ
  var spots = {};
  Art.heroAt = function (pose) {
    var P = POSE[pose] || POSE.stand, gr = GRIP[pose] || [73, 90];
    return spots[pose] || (spots[pose] = { hand: at(P, gr[0], gr[1]), neck: at(P, 95, 69), shoulder: GRIP[pose] ? at(P, 95, 74) : at(P, 93, 78), one: !!GRIP[pose] });
  };
  // 応援に来る ほかの主人公（考えている間。idle.js）：うでを上げた姿を1枚。足もとが基準。はじめて使うときに1回だけ描く
  var pals = {};
  Art.pal = function (id) { return pals[id] || (pals[id] = Art.tools.sprite(230, 240, 115, 212, function (g) { Art.heroSample(g, id, ZB.Colors[{ girl: 'aoi', boy: 'guest', fox: 'yuki', kage: 'yuki' }[id]] || Art.color, ZB.Wear.first, 'joy', 105, 212, 1.06, 'free'); })); };
  // 主人公えらび・着がえの見本：いまの主人公に関係なく、1人ぶんを g に描く。(x, y) = 足もと、k = 倍率、an = 武器の角度（null なら武器なし・'free' なら 武器なしで うでだけ）
  Art.heroSample = function (g, id, col, wear, pose, x, y, k, an) {
    var H = HERO[id] || HERO.boy, w = Art.realWear(wear || {}), scarf = ZB.Wear.s[w.s] || col.scarf, wp = WEAPON[w.w] || WEAPON.fude, a = Art.heroAt(pose), K = CLOTH[w.c], keep = [sleeveCol, cuffCol], i, pts = [], hx, hy;
    g.save(); g.translate(x, y); g.scale(k, k); g.lineCap = g.lineJoin = 'round';
    for (i = 0; i < 8; i++) pts.push({ x: a.neck.x + i * 8.6, y: a.neck.y + i * 2.4 + Math.sin(i * 1.1) * 4 });
    Art.ribbon(g, pts, 1, scarf);
    g.save(); g.translate(-75, -142); drawHero(g, id, col, scarf, w, pose); g.restore();
    if (an === 'free') {                               // 武器を持たない：うしろの手は こしに（もらった服を まるごと見せるとき）
      sleeveCol = (K && K.sleeve) || H.sleeve || ''; cuffCol = (K && K.cuff) || H.cuff; hx = a.shoulder.x + 27; hy = a.shoulder.y + 25;
      Art.sleeve(g, a.shoulder.x, a.shoulder.y, hx, hy, 1, col); disc(g, hx - 2, hy + 1, 10, INK); disc(g, hx - 2, hy + 1, 7.2, H.hand);
      sleeveCol = keep[0]; cuffCol = keep[1];
    } else if (an != null) {
      sleeveCol = (K && K.sleeve) || H.sleeve || ''; cuffCol = (K && K.cuff) || H.cuff;
      hx = a.hand.x; hy = a.hand.y;
      Art.sleeve(g, a.shoulder.x, a.shoulder.y, a.one ? hx : hx + Math.cos(an) * 40, a.one ? hy : hy + Math.sin(an) * 40, 1, col);
      g.translate(hx, hy); g.rotate(an); g.translate(-wp.ax, -wp.ay); wp.fn(g, col, H.hand, a.one);
      sleeveCol = keep[0]; cuffCol = keep[1];
    }
    g.restore();
  };

  // きがえの画面の小さな絵：武器（w）・かぶりもの（h）・はおり（c：ころもだけを、人に着せない形で）
  // 強敵の品は大きいので、まん中の位置と倍率を1つずつ持つ [x, y, 倍率]
  var ICON = { oni: [8, -34, 0.6], shinju: [7, -2, 0.56], chouchin: [8, -22, 0.52], daiou: [3, -35, 0.55], yukihime: [95, 53, 0.37], ryu: [93, 70, 0.36] };
  var CI = { sakura: [97, 97, 0.57], yoru: [97, 97, 0.57], mant: [108, 99, 0.6], dress: [78, 98, 0.66], yoroi: [74, 91, 0.86], hane: [87, 53, 0.4] };      // ふくの絵の まん中と倍率（80×72 に いっぱい）
  function clothIcon(g, id0, col) { var K = CLOTH[id0], q = ICON[id0] || CI[id0.split('_')[0]] || CI.sakura; g.save(); g.translate(40, 36); g.scale(q[2], q[2]); g.translate(-q[0], -q[1]); if (K.back) K.back(g, col); if (K.front) K.front(g, col); g.restore(); }
  function none(g) { g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 4; g.beginPath(); g.arc(40, 36, 15, 0, Math.PI * 2); g.stroke(); }
  function gearIcon(g, id0) { var id = id0.split('_')[0], big = !!GEAR[id0], q = ICON[id0]; if (q) { g.save(); g.translate(40, 36); g.scale(q[2], q[2]); GEAR[id0](g, -q[0], -q[1], true); g.restore(); return; } g.save(); g.translate(40, 36); g.scale(big ? 0.66 : 0.9, big ? 0.66 : 0.9); drawOrnament(g, id0, big ? (id === 'omen' ? -26 : id === 'ribbon' ? -24 : id === 'kabuto' ? -14 : -8) : 0, big ? (id === 'omen' ? -12 : id === 'boushi' ? 26 : id === 'kabuto' ? 12 : 4) : 16, true); g.restore(); }
  // 小さい品の絵：おび（むすび目つき）・くつ（1足）・髪の色（いまの子の 頭）
  function smallIcon(k, id, col, ss) {
    var was = pick, who = HERO[Art.heroId] ? Art.heroId : 'girl', H = HERO[who];
    if (id === 'none' && k !== 'r') return T.sprite(80, 72, 40, 36, none);
    pick = { r: k === 'r' ? id : 'none', k: k === 'k' ? id : 'none', o: k === 'o' ? id : 'none' };
    var s = T.sprite(80, 72, 40, 36, function (g) {
      if (k === 'o') { g.translate(40, 36); g.scale(0.78, 0.78); g.translate(-97, -93); obiKnot(g); obiBand(g); }
      else if (k === 'k') { g.translate(k === 'k' && id === 'hane' ? 33 : 40, 38); g.scale(1.24, 1.24); shoe(g, 9, -6, 0, '#ffffff'); shoe(g, -9, 11, 0, '#ffffff'); }
      else { g.translate(40, 36); g.scale(0.62, 0.62); g.translate(who === 'girl' ? -100 : who === 'kage' ? -88 : -76, who === 'fox' ? -28 : -36); if (H.hairBack) H.hairBack(g, col); H.head(g, 'cool', col); }
    }, ss);
    pick = was;
    return s;
  }
  Art.wearIcon = function (k, id, col) {
    var wp;
    id = Art.real(k, id);
    if (k === 'o' || k === 'k' || k === 'r') return smallIcon(k, id, col);
    if (k === 'w') { wp = WEAPON[id] || WEAPON.fude; return T.sprite(wp.w, wp.h, wp.w / 2, wp.h / 2, function (g) { wp.fn(g, col, null, false); }); }
    return T.sprite(80, 72, 40, 36, function (g) { if (id === 'none') none(g); else if (k === 'c') clothIcon(g, id, col); else gearIcon(g, id); });
  };

  // 結果の画面で空から落ちてくる、もらったものの絵（大きく見せる）。マフラー（s）は結んだ帯、わざの光（t）は その色の三日月、相棒（p）は art-foe.js
  // ss = 細かさ（「もらった！」で画面いっぱいに出すとき 5。省くと いつもの大きさ）
  Art.prizeIcon = function (k, id, col, ss) {
    var c, wp;
    id = Art.real(k, id);
    if (k === 'p' && Art.petIcon) return Art.petIcon(id);
    if (k === 'o' || k === 'k' || k === 'r') return smallIcon(k, id, col, ss);
    if (k === 'w') { wp = WEAPON[id] || WEAPON.fude; return T.sprite(wp.w + 12, wp.h + 12, (wp.w + 12) / 2, (wp.h + 12) / 2, function (g) { g.translate(6, 6); wp.fn(g, col, null, false); }, ss); }
    if (k === 't') return Art.crescentOf(ZB.Wear.t[id] || col);
    if (k === 's') {
      c = ZB.Wear.s[id] || col.scarf;
      return T.sprite(150, 136, 75, 68, function (g) {
        var i, a = [], b = [];
        for (i = 0; i < 8; i++) { a.push({ x: 40 + i * 13, y: 40 + i * 6 + Math.sin(i * 0.9) * 6 }); b.push({ x: 38 + i * 11, y: 44 + i * 9 + Math.cos(i * 0.9) * 5 }); }
        Art.ribbon(g, b, 1.7, c); Art.ribbon(g, a, 1.7, c);
        ell(g, 36, 38, 26, 14, c, INK, 5);
        ell(g, 30, 34, 12, 4.5, 'rgba(255,255,255,0.4)');
      }, ss);
    }
    return T.sprite(80, 72, 40, 36, function (g) { if (k === 'c') clothIcon(g, id, col); else gearIcon(g, id); }, ss);
  };

  // 絵の作り直しのはじめに呼ぶ（ランチャーも呼ぶ）。主人公と武器の絵は Art.setWear → Art.buildHero が作る
  Art.buildChars = function () {
    var st = Art.heroAt('stand');
    if (Art.resetBoss) Art.resetBoss();
    if (Art.resetFoe) Art.resetFoe();
    Art.heroHand = st.hand; Art.heroNeck = st.neck; Art.heroShoulder = st.shoulder;
  };
})();
