/*
 * 絵日記の絵とシール（すべてコードで描く）。主人公・キャラクター・ずかんの絵は、2本のゲームの本物の絵を借りる（launcher/games.js と同じ「読むだけ」）。
 *   KG.LauncherScenes.picture(canvas, part, profile)     その日の名場面の、うしろの絵。part ＝ { kind: 'z'（ズバッと）| 'b'（ほしのぼり）, … launcher/games.js の day() の z / b, ev }
 *   KG.LauncherScenes.actors(part, profile)              絵の中にいるもの → [{ x, y（足もと。絵の幅・高さの割合）, h（高さ ÷ 絵の高さ）, ax（絵の中の足もとの よこ位置 0〜1）, cv（Canvas）, sway }]。画面に置くのは diary.js（さわると はねる）
 *   KG.LauncherScenes.chara(id, on)                      ほしのぼりの子の絵（耳・マフラー・つけている かざり on）の Canvas
 *   KG.LauncherScenes.badge(kuni, 強敵に勝った)                    国のしるし（丸）の Canvas。成長ノートの「自分の図鑑」でも使う
 *   KG.LauncherScenes.sticker(id, profile, px, on)       シール1まい（白いふちの切りぬき）の Canvas。on ＝ その日の { w 着がえ, h 主人公, d かざり }
 *       id ＝ 'k:国' 't:国'（強敵に勝った）'c:なかま' 'd:かざり' 'y:道すじ:段'（着いた空の写真）'z:ずかん' 's:星座' 'h:主人公' 'm:gold|silver|bronze' 'moku'（星にもどった モクモク）'nige'（なかまに なった てき）
 *             'hana'（はなまる）'nao'（よくできました ＝ なおしを ぜんぶ した）'heart' 'star'
 * ゲーム側の絵の名前や形が変わって描けないものは、そのぶんだけ抜けるか、星のシールになる（ノートは止まらない）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var S = (KG.LauncherScenes = {});
  var TAU = Math.PI * 2;
  function safe(fn, def) { try { var v = fn(); return v == null ? def : v; } catch (e) { return def; } }
  function Art() { return KG.LauncherArt; }
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function mk(w, h, draw) {
    var cv = document.createElement('canvas'), k = 2;
    cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k); cv.w = w; cv.h = h;
    var c = cv.getContext('2d'); c.scale(k, k); draw(c, w, h);
    return cv;
  }
  function wOf(p) { return p.w || p.width; }
  function hOf(p) { return p.h || p.height; }
  // 絵のある所だけを切り出す（シールを、余白で小さくしない）
  function trim(p) {
    var w = p.width, h = p.height, d, x, y, x0 = w, y0 = h, x1 = -1, y1 = -1, c, out;
    try { c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(p, 0, 0, w, h); d = c.getContext('2d').getImageData(0, 0, w, h).data; } catch (e) { return p; }
    for (y = 0; y < h; y += 2) for (x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return p;
    x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(w, x1 + 4); y1 = Math.min(h, y1 + 4);
    out = document.createElement('canvas'); out.width = x1 - x0; out.height = y1 - y0;
    out.getContext('2d').drawImage(c, -x0, -y0);
    return out;
  }
  function put(c, p, x, y, w, h) { if (p) c.drawImage(p, x, y, w, h == null ? w * hOf(p) / wOf(p) : h); }
  function grad(c, h, cols) { var g = c.createLinearGradient(0, 0, 0, h); cols.forEach(function (q, i) { g.addColorStop(i / (cols.length - 1), q); }); return g; }
  function glow(c, x, y, r, rgb, a) { var g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
  function hill(c, w, h, y0, amp, waves, phase, col) {
    c.fillStyle = col; c.beginPath(); c.moveTo(0, h);
    for (var x = 0; x <= w; x += 6) c.lineTo(x, y0 + Math.sin(x / w * waves * TAU + phase) * amp + Math.sin(x / w * waves * 2.7 * TAU + phase * 1.7) * amp * 0.25);
    c.lineTo(w, h); c.closePath(); c.fill();
  }
  function disc(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
  function puff(c, x, y, s, col) { c.fillStyle = col; c.beginPath(); [[-0.9, 0.1, 0.5], [-0.35, -0.25, 0.62], [0.3, -0.12, 0.55], [0.85, 0.12, 0.42], [0, 0.2, 0.6]].forEach(function (p) { c.moveTo(x + p[0] * s + p[2] * s, y + p[1] * s); c.arc(x + p[0] * s, y + p[1] * s, p[2] * s, 0, TAU); }); c.fill(); }

  // ================================================================ 名場面のうしろの絵
  // ズバッと：勝ったあとの、夜明けの国（本物の背景の「夜明け」の1枚）。読めなければ、国の色の丘
  var KUNI = {
    kusa: ['#8fd0ff', '#ffe6d2', '#7ccf7a', '#4fae62'], take: ['#a8e0d0', '#fff2c4', '#8fcf8a', '#3f9a5e'], yuki: ['#9cc4f4', '#ffe4f0', '#dceaff', '#ffffff'], umi: ['#7cc8f8', '#ffe0c8', '#5cb8e0', '#ffe2a8'],
    kazan: ['#ffb48c', '#ffe6a8', '#c86a5a', '#8a4a4a'], machi: ['#a8c4ff', '#ffe0d0', '#d8a070', '#b87a50'], kumo: ['#b4d4ff', '#ffe9f4', '#ffffff', '#e8f0ff'], hoshi: ['#a89cf0', '#ffd8f0', '#8f84e0', '#6a5cc8']
  };
  function zubaBack(c, w, h, part) {
    var ZB = window.ZB, A = ZB && ZB.Art, st = ZB && safe(function () { return ZB.Stages.get(part.s); }), hz = h * 0.66, u = h / 380, bg = null, R = rng(5), i;
    if (A && A.backdropSteps && st) safe(function () {
      // 3つの時間帯のうち「夜明け」（花の咲いた、勝ったあとの絵）だけを作る
      var steps = A.backdropSteps(Math.round(w), Math.round(h), Math.round(hz), u, 1.5, st.kuni + (st.n === 3 ? '#c' : ''), function (b) { bg = b; });
      steps[0](); if (steps.length === 5) { steps[3](); steps[4](); } else { bg = null; steps.forEach(function (f) { f(); }); }
      if (!bg || !bg.sky || !bg.land || !bg.land[2]) bg = null;
    });
    if (bg) {
      c.drawImage(bg.sky[2], 0, 0, 2, 256, 0, 0, w, hz + 10);
      glow(c, w * 0.42, hz, h * 0.7, '255,250,220', 0.8);
      if (bg.sunDawn) A.put(c, bg.sunDawn, w * 0.42, hz - 6 * u, w * 0.34 / 340);
      if (bg.clouds) { A.put(c, bg.clouds[0][0], w * 0.16, h * 0.2, 0.9 * u); A.put(c, bg.clouds[0][1], w * 0.8, h * 0.14, 1.1 * u); }
      c.drawImage(bg.land[2], 0, bg.landY, w, bg.landH);
    } else {
      var q = KUNI[part.k] || KUNI.kusa;
      c.fillStyle = grad(c, hz, [q[0], q[1]]); c.fillRect(0, 0, w, h);
      glow(c, w * 0.42, hz, h * 0.7, '255,250,220', 0.8); disc(c, w * 0.42, hz, h * 0.17, '#fffdf0');
      puff(c, w * 0.16, h * 0.2, 26 * u, 'rgba(255,255,255,.9)'); puff(c, w * 0.8, h * 0.14, 30 * u, 'rgba(255,255,255,.85)');
      hill(c, w, h, hz, h * 0.05, 1.3, 0.6, q[2]); hill(c, w, h, h * 0.82, h * 0.03, 1.1, 3.2, q[3]);
      for (i = 0; i < 22; i++) disc(c, R() * w, h * (0.84 + R() * 0.15), (2 + R() * 2) * u, ['#ffffff', '#ffe27a', '#ff9fc4'][i % 3]);
    }
    // 空へ帰った星
    [[0.08, 0.1, 9], [0.3, 0.07, 7], [0.55, 0.1, 9], [0.67, 0.22, 7], [0.93, 0.3, 10]].forEach(function (s) { glow(c, w * s[0], h * s[1], s[2] * u * 2.6, '255,236,150', 0.7); Art().star(c, w * s[0], h * s[1], s[2] * u, '#ffd23f', s[0]); });
    for (i = 0; i < 14; i++) { c.save(); c.translate(R() * w, R() * h * 0.8); c.rotate(R() * 6); c.fillStyle = i % 2 ? '#ffd3e3' : '#ffe9a0'; c.beginPath(); c.ellipse(0, 0, 4.5 * u, 2.6 * u, 0, 0, TAU); c.fill(); c.restore(); }
  }

  // ほしのぼり：届いた いちばん上の空。とんだ道すじ（nobori/ways.js）が分かれば、その道の色・出発の場所・空に浮かぶもの・ゴールの星。分からなければ、空の名前から
  var ZONES = ['town', 'cloud', 'sunset', 'stars', 'aurora', 'moon'];
  var SKY = { town: ['#2581e4', '#4fb0fa', '#9bdcff', '#dff5ff'], cloud: ['#6cc4f7', '#c4ebfb', '#fff4d6', '#ffe9b8'], sunset: ['#4458c8', '#a877d8', '#ff9bb0', '#ffd88a'], stars: ['#060a36', '#131d68', '#2f2c7c', '#56479a'], aurora: ['#03061e', '#081a48', '#0e3a5c', '#175f70'], moon: ['#01020e', '#050922', '#0e1238', '#1c1a4e'] };
  function noboriBack(c, w, h, part) {
    var NB = window.NB, z = part.z | 0, id = ZONES[z], way = part.r && NB && NB.Ways ? safe(function () { return NB.Ways.get(part.r); }) : null, look = way && safe(function () { return way.looks[z > 5 ? way.far[z - 6] : way.tiers[z]]; });
    var cols = (look && look.sky) || (NB && safe(function () { return NB.Art.SKY[id]; })) || SKY[id], p = NB && safe(function () { return NB.Art.spr; }), u = h / 380, R = rng(9 + z), i, dark = z >= 3;
    KG.LauncherGames.prepare();
    p = (NB && NB.Art.spr) || {};
    if (way && NB.Art.wayReady) safe(function () { NB.Art.wayReady(way, true); });
    var ground = (way && NB.Art.ground && NB.Art.ground[way.ground]) || p.town, goal = (way && p[way.goal]) || p.moonBig;
    if (look) dark = !!look.dark;
    c.fillStyle = grad(c, h, cols); c.fillRect(0, 0, w, h);
    if (dark) for (i = 0; i < 90; i++) disc(c, R() * w, R() * h * 0.86, (0.6 + R() * 1.4) * u, 'rgba(255,255,255,' + (0.3 + R() * 0.7).toFixed(2) + ')');
    if (dark && p.milky) { c.globalAlpha = 0.7; put(c, p.milky, w * 0.02, h * 0.02, w * 0.96); c.globalAlpha = 1; }
    if (z === 0) { if (!dark) put(c, p.sunDay, w * 0.68, -h * 0.12, h * 0.6); if (ground) put(c, ground, -w * 0.02, h * 1.01 - w * 1.04 * hOf(ground) / wOf(ground), w * 1.04); if (!way) put(c, p.balloonA, w * 0.12, h * 0.18, 44 * u); }
    if (z === 1) { if (!dark) put(c, p.sunDay, w * 0.66, -h * 0.1, h * 0.55); if (!way || way.id === 'machi') rainbow(c, w * 0.42, h * 1.0, h * 0.8, 9 * u); }
    if (z === 2 && !dark) put(c, p.sunSet, w * 0.5 - h * 0.45, h * 0.3, h * 0.9);
    // その道の空に浮かぶもの（ドーナツ・氷の結しょう など）。月の先は、その空の大きな1つ（土星の わ・ほうき星）を ゴールの星と同じ所に
    if (z > 5) ((look && look.put) || []).slice(0, 1).forEach(function (q) { var pic = p[q[0]], big = h * 0.72; if (pic) put(c, pic, w * 0.74 - big / 2, h * 0.36 - big * hOf(pic) / wOf(pic) / 2, big); });
    else ((look && look.put) || []).slice(0, 2).forEach(function (q, i) { var pic = p[q[0]], big = 150 * u * Math.min(1.3, q[2]); if (pic) put(c, pic, w * (i ? 0.12 : 0.86) - big / 2, h * (i ? 0.2 : 0.3) - big * hOf(pic) / wOf(pic) / 2, big); });
    if (way ? look && look.fx === 'aurora' : z === 4) { c.globalAlpha = 0.95; if (p.auroraA) c.drawImage(p.auroraA, 0, 0, p.auroraA.width / 2, p.auroraA.height, 0, h * 0.02, w, h * 0.62); c.globalAlpha = 0.6; if (p.auroraB) c.drawImage(p.auroraB, p.auroraB.width / 4, 0, p.auroraB.width / 2, p.auroraB.height, 0, h * 0.12, w, h * 0.55); c.globalAlpha = 1; if (!look || look.limb) put(c, p.earthLimb, 0, h - w * 0.2, w); }
    if (z === 5) { glow(c, w * 0.76, h * 0.34, h * 0.5, '255,250,220', 0.5); if (goal) put(c, goal, w * 0.76 - h * 0.28, h * 0.36 - h * 0.28 * hOf(goal) / wOf(goal), h * 0.56); if (!way || way.id === 'machi') put(c, p.earthBig, w * 0.04, h * 0.1, h * 0.26); }
    var set = p.cloud && ((look && look.cloud && p.cloud[look.cloud]) || (z === 2 ? p.cloud.dusk : dark ? p.cloud.night : p.cloud.day));
    if (z >= 1 && z <= 3 && p.sea) { var sea = p.sea[z === 2 ? 'dusk' : dark ? 'night' : 'day']; if (sea) put(c, sea, -w * 0.04, h - w * 1.08 * 190 / 640 * 0.62, w * 1.08); }
    if (set) { put(c, set[0], w * 0.02, h * 0.44, 150 * u); put(c, set[1], w * 0.76, h * 0.56, 130 * u); }
    if (!dark && !set) { puff(c, w * 0.14, h * 0.5, 26 * u, 'rgba(255,255,255,.9)'); puff(c, w * 0.84, h * 0.6, 24 * u, 'rgba(255,255,255,.85)'); }
    // その日に見つけた星座を、空に大きく
    var con = (part.ev || []).filter(function (e) { return e[0] === 'con'; })[0], q = con && NB && NB.Stars && safe(function () { return NB.Stars.get(con[1]); });
    if (q && q.pts) {
      var s = h * (part.v === 2 ? 0.36 : 0.44), cx = w * (part.v === 1 ? 0.76 : part.v === 2 ? 0.19 : 0.24), cy = h * 0.32;
      if (!dark) disc(c, cx, cy, h * 0.27, 'rgba(20,29,88,.82)');
      c.strokeStyle = 'rgba(190,215,255,.9)'; c.lineWidth = 2.4 * u; c.lineCap = 'round'; c.beginPath();
      q.edges.forEach(function (e) { var a = q.pts[e[0]], b = q.pts[e[1]]; c.moveTo(cx + a.x * s, cy + a.y * s); c.lineTo(cx + b.x * s, cy + b.y * s); }); c.stroke();
      q.pts.forEach(function (a) { glow(c, cx + a.x * s, cy + a.y * s, 12 * u, '255,240,170', 0.8); Art().star(c, cx + a.x * s, cy + a.y * s, 6 * u, '#fff0a8', 0); });
    }
    if (part.plain) return;                                        // 着いた空の写真（シール）：景色だけ
    // 飛んできた光の尾（下のかどから、その子の足もとへ）。暗い空で にごらないように、光を足し合わせる
    var side = part.v === 1 ? 1 : 0, bx = side ? w * 0.98 : w * 0.02, ex = w * charaX(part), ey = h * 0.7, k;
    function qx(t) { return (1 - t) * (1 - t) * bx + 2 * (1 - t) * t * (bx + ex) * 0.5 + t * t * ex; }
    function qy(t) { return (1 - t) * (1 - t) * h * 1.0 + 2 * (1 - t) * t * h * 0.96 + t * t * ey; }
    c.save(); if (dark) c.globalCompositeOperation = 'lighter';
    for (i = 0; i <= 40; i++) { k = i / 40; glow(c, qx(k), qy(k), (8 + 26 * k) * u, dark ? '130,170,255' : '255,255,255', 0.1 + 0.16 * k); }
    for (i = 0; i <= 40; i++) { k = i / 40; glow(c, qx(k), qy(k), (3 + 10 * k) * u, '255,240,190', 0.2 + 0.5 * k); }
    c.restore();
    for (i = 0; i < 9; i++) { k = (i + 0.5) / 9; Art().star(c, qx(k) + (R() - 0.5) * 34 * u, qy(k) + (R() - 0.5) * 34 * u, (3 + 5 * k) * u, i % 2 ? '#fff3b0' : '#ffd84a', R() * 3); }
    if (part.v === 2) { glow(c, w * 0.5, h * 0.86, 110 * u, '255,230,140', 0.7); Art().star(c, w * 0.5, h * 0.92, 74 * u, '#ffb52e', 0.1); Art().star(c, w * 0.5, h * 0.91, 66 * u, '#ffd84a', 0.1); }
  }
  // 日によって立つ所が変わる（同じ絵ばかりにならないように）：v ＝ 0 右より・1 左より・2 まん中で大きな星に のる
  function charaX(part) { return part.v === 1 ? 0.4 : part.v === 2 ? 0.5 : 0.58; }
  function rainbow(c, x, y, r, t) { c.save(); c.globalAlpha = 0.6; c.lineWidth = t; ['#ff9aa8', '#ffc48a', '#fff0a0', '#a8ecb0', '#9ad4ff', '#c8b0ff'].forEach(function (q, i) { c.strokeStyle = q; c.beginPath(); c.arc(x, y, r - i * t * 0.96, Math.PI, TAU); c.stroke(); }); c.restore(); }

  S.picture = function (canvas, part, profile) {
    var p = Art().prep(canvas);
    if (!safe(function () { (part.kind === 'z' ? zubaBack : noboriBack)(p.c, p.w, p.h, part); return true; }, false)) { p.c.fillStyle = grad(p.c, p.h, ['#8fd0ff', '#ffe6f0']); p.c.fillRect(0, 0, p.w, p.h); }
  };

  // ================================================================ 絵の中にいるもの
  // 主人公（ズバッとの絵をそのまま。武器をかかげた形）。part.w・part.h ＝ その日の着がえと主人公
  function heroPic(part, profile) {
    var L = KG.LauncherGames.look('zuba', profile, part);
    return L && mk(400, 300, function (c) { L.hero(c, 236, 288, 1.16, Math.PI + 0.86); });
  }
  // その日に つけていた相棒
  function petPic(part, profile) {
    var L = KG.LauncherGames.look('zuba', profile, part);
    return L && L.pet ? mk(140, 140, function (c) { L.pet(c, 70, 128, 1); }) : null;
  }
  function mobPic(part, profile) {
    var L = KG.LauncherGames.look('zuba', profile, part);
    return function (v) { return L ? mk(72, 68, function (c) { L.mob(c, 36, 36, 1, 0, v); }) : null; };
  }
  // 星にもどって にこにこの モクモク
  function happyCloud(v) {
    var col = [['#ffffff', '#cfe0ff'], ['#ffe9f2', '#ffc6da'], ['#fff6d2', '#ffe08a']][v % 3];
    return mk(90, 66, function (c) {
      puff(c, 45, 38, 27, '#2a2f66'); puff(c, 45, 36, 24.5, col[1]); puff(c, 45, 34, 23, col[0]);
      c.strokeStyle = '#2a2f66'; c.lineWidth = 2.6; c.lineCap = 'round';
      c.beginPath(); c.arc(36, 35, 4, Math.PI * 1.1, Math.PI * 1.9); c.moveTo(58, 34); c.arc(54, 35, 4, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      c.beginPath(); c.arc(45, 38, 5, 0.12 * Math.PI, 0.88 * Math.PI); c.stroke();
      c.fillStyle = 'rgba(255,130,160,.6)'; c.beginPath(); c.ellipse(29, 41, 4.4, 2.6, 0, 0, TAU); c.ellipse(61, 41, 4.4, 2.6, 0, 0, TAU); c.fill();
    });
  }
  function charaPic(id, on) {
    return safe(function () {
      var A = window.NB.Art; if (!A.chara[id]) A.initChara('#7be08a');
      var a = A.chara[id], up = a.poses.up || a.poses.float, sc = A.spr.scarf, pad = on ? 46 : 26;
      return mk(up.w + pad * 2, up.h + pad * 2, function (c) {
        c.translate(pad, pad);
        KG.LauncherGames.deco(c, id, on, a.ax, a.ay, 'back');
        if (a.ear) a.earAt.forEach(function (e, i) { c.save(); c.translate(e[0], e[1]); c.rotate(i ? 0.17 : -0.17); c.drawImage(a.ear, -a.ear.w / 2, -a.ear.h * 0.9, a.ear.w, a.ear.h); c.restore(); });
        c.drawImage(up, 0, 0, up.w, up.h);
        if (!a.noScarf && !a.tilt && sc && !(on && on.neck)) c.drawImage(sc, a.neck[0] - sc.w / 2, a.neck[1] - sc.h / 2, sc.w, sc.h);
        KG.LauncherGames.deco(c, id, on, a.ax, a.ay, 'front');
      });
    }, null);
  }
  function zooPic(id) { KG.LauncherGames.prepare(); return safe(function () { return window.NB.Art.zoo[id]; }, null); }

  S.chara = charaPic;
  S.badge = function (id, strong) { return strong ? strongBadge(id) : badge(id); };
  S.actors = function (part, profile) {
    var out = [], ev = part.ev || [], zoo = ev.filter(function (e) { return e[0] === 'zoo' && !/^(aurora|rainbow|plane)$/.test(e[1]); }), kuni = ev.filter(function (e) { return e[0] === 'kuni'; })[0];
    function add(cv, x, y, h, sway, ax) { if (cv) out.push({ cv: cv, x: x, y: y, h: h, sway: sway || 0, ax: ax || 0.5 }); }
    if (part.kind === 'z') {
      var hx = part.v === 1 ? 0.7 : part.v === 2 ? 0.5 : 0.58;
      if (kuni) add(flagPic(kuni[1]), hx + 0.24, 0.95, 0.62, 1);
      // 1回も取れなかった日（l）は、星に かえった にこにこの雲ではなく、まだ そこにいる モクモク（勝った絵を うそで描かない）
      var cloud = part.l ? mobPic(part, profile) : happyCloud;
      add(cloud(0), 0.13, 0.9, 0.19, 2); add(cloud(1), 0.27, 0.97, 0.22, 3); add(cloud(2), kuni ? 0.95 : hx > 0.6 ? 0.42 : 0.86, 0.96, 0.19, 2);
      add(heroPic(part, profile), hx, 0.97, 0.89, 0, 236 / 400);
      add(petPic(part, profile), kuni ? hx - 0.17 : Math.min(0.93, hx + 0.25), 0.985, 0.27, 1);
    } else {
      var born = ev.filter(function (e) { return e[0] === 'chara'; })[0], me = KG.LauncherGames.flyer(profile);
      var cx = charaX(part);
      if (born && me !== born[1]) add(charaPic(me, part.d), cx - 0.24, 0.88, 0.38, 2);
      add(charaPic(part.c, born && me !== born[1] ? null : part.d), cx, part.v === 2 ? 0.82 : 0.86, 0.54, 1);
      zoo.slice(0, 2).forEach(function (e, i) { add(zooPic(e[1]), i ? 0.13 : part.v === 1 ? 0.14 : 0.86, i ? 0.97 : part.v === 1 ? 0.5 : 0.46, 0.27, 3); });
    }
    return out;
  };

  // ================================================================ シール
  // 国のしるし（丸い地に、その国の絵を1つ）
  var BADGE = {
    kusa: ['#bdf0a8', function (c) { [0, 1, 2, 3].forEach(function (i) { c.save(); c.translate(32, 30); c.rotate(i * TAU / 4 + 0.78); c.fillStyle = i % 2 ? '#3fae5c' : '#52c46c'; c.beginPath(); c.ellipse(0, -9, 6.6, 9, 0, 0, TAU); c.fill(); c.restore(); }); c.strokeStyle = '#2f8a48'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(32, 34); c.quadraticCurveTo(33, 44, 40, 50); c.stroke(); }],
    take: ['#c8f0d0', function (c) { c.fillStyle = '#4db06a'; [[20, 12, 9], [35, 8, 9]].forEach(function (b) { c.fillRect(b[0], b[1], b[2], 46); c.fillStyle = '#2f8a50'; [12, 26, 40].forEach(function (y) { c.fillRect(b[0] - 1, b[1] + y, b[2] + 2, 2.6); }); c.fillStyle = '#5fc47c'; }); c.fillStyle = '#2f9a58'; c.beginPath(); c.moveTo(29, 24); c.quadraticCurveTo(44, 14, 56, 20); c.quadraticCurveTo(44, 28, 29, 24); c.fill(); }],
    yuki: ['#cfe6ff', function (c) { disc(c, 32, 42, 15, '#ffffff'); disc(c, 32, 22, 11, '#ffffff'); disc(c, 28, 21, 1.8, '#2a3a7a'); disc(c, 36, 21, 1.8, '#2a3a7a'); c.fillStyle = '#ff8f3a'; c.beginPath(); c.moveTo(31, 24); c.lineTo(40, 26); c.lineTo(31, 27.6); c.fill(); c.strokeStyle = '#ff5d6c'; c.lineWidth = 5; c.beginPath(); c.moveTo(23, 31); c.quadraticCurveTo(32, 36, 41, 31); c.stroke(); }],
    umi: ['#a8e4ff', function (c) { c.fillStyle = '#2f8fe0'; c.beginPath(); c.moveTo(6, 40); c.quadraticCurveTo(16, 10, 38, 18); c.quadraticCurveTo(50, 24, 42, 34); c.quadraticCurveTo(36, 26, 30, 32); c.quadraticCurveTo(28, 44, 58, 42); c.lineTo(58, 54); c.lineTo(6, 54); c.closePath(); c.fill(); c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(14, 36); c.quadraticCurveTo(22, 18, 37, 22); c.stroke(); }],
    kazan: ['#ffd6b0', function (c) { c.fillStyle = '#a85a4a'; c.beginPath(); c.moveTo(8, 54); c.lineTo(25, 24); c.lineTo(39, 24); c.lineTo(56, 54); c.closePath(); c.fill(); c.fillStyle = '#ff6a2c'; c.beginPath(); c.moveTo(25, 24); c.quadraticCurveTo(22, 12, 30, 8); c.quadraticCurveTo(30, 14, 35, 10); c.quadraticCurveTo(43, 16, 39, 24); c.lineTo(36, 34); c.lineTo(32, 26); c.lineTo(28, 36); c.closePath(); c.fill(); disc(c, 32, 18, 3.4, '#ffd23f'); }],
    machi: ['#ffe4c0', function (c) { c.fillStyle = '#e8553d'; c.beginPath(); c.ellipse(32, 32, 14, 17, 0, 0, TAU); c.fill(); c.strokeStyle = '#ffd08a'; c.lineWidth = 2; [22, 32, 42].forEach(function (y) { c.beginPath(); c.moveTo(19 + Math.abs(32 - y) * 0.3, y); c.lineTo(45 - Math.abs(32 - y) * 0.3, y); c.stroke(); }); c.fillStyle = '#5a3a2a'; c.fillRect(25, 12, 14, 5); c.fillRect(25, 47, 14, 5); }],
    kumo: ['#cfe0ff', function (c) { puff(c, 32, 34, 18, '#ffffff'); c.strokeStyle = '#4a5aa0'; c.lineWidth = 2.4; c.lineCap = 'round'; c.beginPath(); c.arc(25, 34, 3, Math.PI * 1.1, Math.PI * 1.9); c.moveTo(42, 34); c.arc(39, 34, 3, Math.PI * 1.1, Math.PI * 1.9); c.moveTo(35, 37); c.arc(32, 37, 3.4, 0.1 * Math.PI, 0.9 * Math.PI); c.stroke(); }],
    hoshi: ['#d8ccff', function (c) { Art().star(c, 32, 33, 20, '#ffc93c', 0); Art().star(c, 32, 32, 11, '#fff3b0', 0); }]
  };
  function badge(id, r) {
    var q = BADGE[id] || BADGE.hoshi;
    return mk(64, 64, function (c) { disc(c, 32, 32, 31, q[0]); c.save(); c.beginPath(); c.arc(32, 32, 30, 0, TAU); c.clip(); q[1](c); c.restore(); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2.5; c.beginPath(); c.arc(32, 32, 28.5, 0, TAU); c.stroke(); });
  }
  // 強敵に勝った国：金のわくと、小さな つの
  function strongBadge(id) {
    var b = badge(id);
    return mk(92, 92, function (c) {
      c.fillStyle = '#ffb52e'; c.strokeStyle = '#8a4a08'; c.lineWidth = 3.4; c.lineJoin = 'round';
      // つの：外がわへ ふくらんで、先が上を向く（右を描いて、左は鏡うつし）
      [1, -1].forEach(function (s) { c.save(); c.translate(46, 0); c.scale(s, 1); c.beginPath(); c.moveTo(12, 20); c.quadraticCurveTo(26, 18, 27, 1); c.quadraticCurveTo(42, 16, 31, 34); c.closePath(); c.fill(); c.stroke(); c.restore(); });
      disc(c, 46, 52, 38, '#8a4a08'); disc(c, 46, 52, 35.4, '#ffc93c'); c.drawImage(b, 17, 23, 58, 58);
    });
  }
  // とった国の旗（名場面の絵に立てる）
  function flagPic(id) {
    var b = badge(id);
    return mk(120, 190, function (c) {
      c.strokeStyle = '#5a3f2a'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.moveTo(16, 184); c.lineTo(16, 12); c.stroke();
      c.strokeStyle = '#b98a4a'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(16, 182); c.lineTo(16, 14); c.stroke();
      disc(c, 16, 10, 8, '#5a3f2a'); disc(c, 16, 10, 5, '#ffd23f');
      c.fillStyle = '#ff6f86'; c.strokeStyle = '#5a2f4a'; c.lineWidth = 4; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(20, 22); c.quadraticCurveTo(62, 6, 112, 24); c.lineTo(104, 58); c.lineTo(114, 92); c.quadraticCurveTo(62, 78, 20, 94); c.closePath(); c.fill(); c.stroke();
      c.drawImage(b, 32, 26, 58, 58);
    });
  }
  function medal(kind) {
    var col = { gold: ['#ffe48a', '#ffb52e', '#c07a08'], silver: ['#ffffff', '#c2cce4', '#7f8ab0'], bronze: ['#ffd8b0', '#d99058', '#96582a'] }[kind] || ['#ffe48a', '#ffb52e', '#c07a08'];
    return mk(80, 92, function (c) {
      c.fillStyle = '#4f8df0'; c.beginPath(); c.moveTo(18, 2); c.lineTo(36, 2); c.lineTo(46, 40); c.lineTo(32, 44); c.closePath(); c.fill();
      c.fillStyle = '#ff6f86'; c.beginPath(); c.moveTo(62, 2); c.lineTo(44, 2); c.lineTo(34, 40); c.lineTo(48, 44); c.closePath(); c.fill();
      disc(c, 40, 60, 29, col[2]); disc(c, 40, 59, 26, col[1]); disc(c, 40, 59, 20, col[0]); Art().star(c, 40, 60, 14, col[1], 0);
    });
  }
  var OTHER = {
    star: function () { return mk(80, 80, function (c) { Art().star(c, 40, 42, 34, '#ffb52e', 0); Art().star(c, 40, 41, 30, '#ffd84a', 0); c.fillStyle = '#6a3a00'; c.beginPath(); c.arc(32, 40, 2.8, 0, TAU); c.arc(48, 40, 2.8, 0, TAU); c.fill(); c.strokeStyle = '#6a3a00'; c.lineWidth = 2.6; c.lineCap = 'round'; c.beginPath(); c.arc(40, 43, 5.4, 0.14 * Math.PI, 0.86 * Math.PI); c.stroke(); c.fillStyle = 'rgba(255,120,110,.55)'; c.beginPath(); c.arc(26, 46, 3.4, 0, TAU); c.arc(54, 46, 3.4, 0, TAU); c.fill(); }); },
    // はなまる
    hana: function () { return mk(88, 88, function (c) { c.strokeStyle = '#ff4f6a'; c.lineWidth = 6; c.lineCap = c.lineJoin = 'round'; c.beginPath(); var i, a, r; for (i = 0; i <= 90; i++) { a = i / 90 * TAU * 2.1 - 1.2; r = 3 + i / 90 * 19; c[i ? 'lineTo' : 'moveTo'](44 + Math.cos(a) * r, 44 + Math.sin(a) * r); } c.stroke(); c.beginPath(); for (i = 0; i < 6; i++) { a = i / 6 * TAU - 1.05; c.moveTo(44 + Math.cos(a) * 25, 44 + Math.sin(a) * 25); c.quadraticCurveTo(44 + Math.cos(a + 0.52) * 56, 44 + Math.sin(a + 0.52) * 56, 44 + Math.cos(a + 1.05) * 25, 44 + Math.sin(a + 1.05) * 25); } c.stroke(); }); },
    // できなかった問題が できるように なった日：ふたばに花が さいた はち
    heart: function () { return mk(80, 84, function (c) { c.strokeStyle = '#3fae5c'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(40, 58); c.lineTo(40, 34); c.stroke(); c.fillStyle = '#52c46c'; c.beginPath(); c.ellipse(27, 46, 12, 6, 0.5, 0, TAU); c.ellipse(53, 46, 12, 6, -0.5, 0, TAU); c.fill(); for (var i = 0; i < 6; i++) disc(c, 40 + Math.cos(i * TAU / 6) * 11, 23 + Math.sin(i * TAU / 6) * 11, 8, i % 2 ? '#ff8fb8' : '#ffa9c8'); disc(c, 40, 23, 7, '#ffd84a'); c.fillStyle = '#e07a4a'; c.beginPath(); c.moveTo(20, 56); c.lineTo(60, 56); c.lineTo(54, 82); c.lineTo(26, 82); c.closePath(); c.fill(); c.fillStyle = '#f59a66'; c.fillRect(17, 54, 46, 8); }); },
    // なおしを ぜんぶ した日：先生の さくらのはんこ「よくできました」
    nao: function () {
      return mk(100, 100, function (c) {
        var i, a;
        c.fillStyle = '#ff5f86'; c.beginPath();
        for (i = 0; i < 5; i++) { a = i * TAU / 5 - TAU / 4; c.moveTo(50, 50); c.ellipse(50 + Math.cos(a) * 26, 50 + Math.sin(a) * 26, 22, 21, a, 0, TAU); }
        c.fill(); disc(c, 50, 50, 26, '#ff5f86');
        c.strokeStyle = '#ffffff'; c.lineWidth = 2.6; c.beginPath();
        for (i = 0; i < 5; i++) { a = i * TAU / 5 - TAU / 4; c.moveTo(50 + Math.cos(a) * 42 + Math.cos(a + 1.57) * 7, 50 + Math.sin(a) * 42 + Math.sin(a + 1.57) * 7); c.lineTo(50 + Math.cos(a) * 36, 50 + Math.sin(a) * 36); c.lineTo(50 + Math.cos(a) * 42 - Math.cos(a + 1.57) * 7, 50 + Math.sin(a) * 42 - Math.sin(a + 1.57) * 7); }
        c.stroke();
        c.fillStyle = '#ffffff'; c.font = "19px 'KG Pop','KG Round',sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('よく', 50, 34); c.fillText('できま', 50, 52); c.fillText('した', 50, 70);
      });
    },
    nige: function () { return happyCloud(1); },
    moku: function () { return happyCloud(0); }
  };
  function source(id, profile, on) {
    var k = id.split(':')[0], v = id.split(':')[1];
    if (k === 'k') return badge(v);
    if (k === 't') return strongBadge(v);
    if (k === 'c') return charaPic(v, on && on.d);
    if (k === 'd') return KG.LauncherGames.decoPic(v);
    // 着いた空：その道の、その段の景色を 丸い写真に
    if (k === 'y') { var q = id.split(':'); return mk(96, 96, function (c) { c.save(); c.beginPath(); c.arc(48, 48, 47, 0, TAU); c.clip(); noboriBack(c, 96, 96, { z: q[2] | 0, r: q[1], v: 0, ev: [], plain: true });
      // ここまで のぼった しるし：光の道と星
      c.strokeStyle = 'rgba(255,244,190,.95)'; c.lineWidth = 4; c.lineCap = 'round'; c.setLineDash([1, 8]); c.beginPath(); c.moveTo(20, 86); c.quadraticCurveTo(28, 60, 46, 52); c.stroke(); c.setLineDash([]);
      glow(c, 52, 44, 30, '255,240,170', 0.9); Art().star(c, 52, 44, 17, '#d98a08', 0.12); Art().star(c, 52, 44, 14.5, '#ffd84a', 0.12); c.restore(); }); }
    // ずかん：会った空の色の丸い写真（うすい絵＝オーロラなども、白いふちの中で はっきり見える）
    if (k === 'z') {
      var zp = zooPic(v), zn = safe(function () { var e = window.NB.Collect.ZOO.filter(function (q) { return q.id === v; })[0]; return e.zone || ZONES[e.tier]; }, 'town'), sky = SKY[zn] || SKY.town;
      return zp && mk(80, 80, function (c) { c.save(); c.beginPath(); c.arc(40, 40, 39, 0, TAU); c.clip(); c.fillStyle = grad(c, 80, sky); c.fillRect(0, 0, 80, 80); KG.LauncherGames.inside(zp)(c, 40, 40, 40); c.restore(); });
    }
    if (k === 'm') return medal(v);
    if (k === 'h') return safe(function () { var L = KG.LauncherGames.look('zuba', profile, on); return mk(400, 340, function (c) { L.hero(c, 236, 326, 1.16, Math.PI + 1.15); }); }, null);
    if (k === 's') { var con = KG.LauncherGames.constellation(v); return con && mk(80, 80, function (c) { c.save(); c.beginPath(); c.arc(40, 40, 39, 0, TAU); c.clip(); con(c, 40, 40, 40); c.restore(); }); }
    return OTHER[k] ? OTHER[k]() : null;
  }
  // 切りぬき：絵の外がわに白いふち（16 方向にずらして白く塗る）と、うすいかげ
  S.sticker = function (id, profile, px, on) {                     // on ＝ その日の着がえと主人公（{ w, h }）
    var src = trim(safe(function () { return source(id, profile, on); }, null) || OTHER.star()), box = 100, edge = 5, w = wOf(src), h = hOf(src), s = (box - edge * 2 - 4) / Math.max(w, h), dw = w * s, dh = h * s, x = (box - dw) / 2, y = (box - dh) / 2, k = Math.max(1, (px || 100) / box) * Math.min(window.devicePixelRatio || 1, 2);
    var cv = document.createElement('canvas'), m = document.createElement('canvas'), c, i;
    cv.width = cv.height = m.width = m.height = Math.ceil(box * k);
    c = m.getContext('2d'); c.scale(k, k); c.drawImage(src, x, y, dw, dh); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#ffffff'; c.fillRect(0, 0, box, box);
    c = cv.getContext('2d'); c.scale(k, k);
    c.shadowColor = 'rgba(60,40,90,.35)'; c.shadowBlur = 3 * k; c.shadowOffsetY = 1.6 * k;
    c.drawImage(m, 0, 0, box, box);
    c.shadowColor = 'transparent';
    for (i = 0; i < 16; i++) c.drawImage(m, Math.cos(i * TAU / 16) * edge, Math.sin(i * TAU / 16) * edge, box, box);
    c.drawImage(src, x, y, dw, dh);
    return cv;
  };
})();
