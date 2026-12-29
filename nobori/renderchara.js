/*
 * ほしのぼり — キャラクターまわりを描く（render.js の続き）：ポーズのさしかえ・つぶれのび・うさぎの耳・マフラー／光の尾・
 * ジャンプの光の弧・足場に落ちるかげ・力をためる星。render.js の frame() から呼ばれる。
 * 状態は NB.Game.S を読むだけ。絵は artchara.js（NB.Art.chara[id].poses）。
 *
 *   絵は1まい絵（bare）と、動く部品（しっぽ・つばさ・火・うで。artchara.js の back / front）。動きは moves.js（1人ずつ ちがう）。ここは、いまの状態を moves.js の言葉に直して、描くだけ。
 *   尾：点を鎖でつないだ簡易物理。いきおいが上がるほど長く、光る。描き方は1人ずつ ちがう（artchara.js の trail）：
 *     scarf マフラー・ribbon 2本のリボン・water 水しぶき・fire きつね火・spark 星の粉・comet 光の尾・lines ひこうきぐも・smoke けむり・wings つばさの先の光
 *   NB.Puppet（下）：遊んでいない所（タイトル・えらぶ画面・なおし）に立つ1人。つつくと こたえる。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var TAU = Math.PI * 2;
  var E, geo, S, Art = NB.Art, T = NB.Tune;
  var tail = [];                 // マフラー・光の尾の節
  var arc = [];                  // ジャンプの光の弧 { x, y, t }
  var earA = 0, earV = 0;        // うさぎの耳のゆれ
  var blinkIn = 2.4, blinkT = 0; // まばたき
  var act = { land: -99, joy: -99, poke: -99, pk: -1, think: 0, pop: false }, mv = null;      // しぐさが はじまった時刻（E.time）と、いまの動き
  var MAXN = 40;
  var LX = new Float32Array(MAXN), LY = new Float32Array(MAXN), RX = new Float32Array(MAXN), RY = new Float32Array(MAXN);
  var PX = new Float32Array(MAXN), PY = new Float32Array(MAXN);

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function A() { return Art.chara[E.charaId]; }

  // ひとけり：正解の瞬間にその場で上へはねて、世界が流れるのに合わせて戻る
  function kickOff() {
    var c = S.ch, t = S.gt - c.kickGt;
    if (!(c.kickAmp > 0) || t < 0 || t > 1600) return 0;
    if (t < T.KICK_UP_MS) { var a = 1 - t / T.KICK_UP_MS; return c.kickAmp * geo.u * (1 - a * a); }
    return c.kickAmp * geo.u * Math.exp(-(t - T.KICK_UP_MS) / (T.KICK_BACK_MS + T.KICK_BACK_ADD * Math.min(1.2, S.fl ? S.fl.pw : 0)));
  }
  function charX() { return geo.cx + S.ch.x * geo.u * (geo.flip ? -1 : 1); }
  // 雲に着地して待っている間に、雲ごと沈んだ量（px）
  function sinkOff() { return S.ch.mode === 'stand' ? S.sink * T.SINK_PX * geo.u : 0; }
  // ずり落ちた直後（0.6秒）：ストンと落ちて、下の雲でふわっとはね返る（px）。星に乗っているときは、星がぐらっとかたむく
  function slipOff() {
    var t = (S.gt - S.slip.gt) / 1000;
    if (t < 0 || t > 0.62) return 0;
    var k = S.ch.onStar ? 0.55 : 1;
    return k * geo.u * (t < 0.2 ? 84 * (t / 0.2) * (t / 0.2) : t < 0.42 ? 84 - 104 * Math.sin((t - 0.2) / 0.22 * Math.PI / 2) : -20 * (1 - (t - 0.42) / 0.2));
  }
  function slipTilt() { var t = (S.gt - S.slip.gt) / 1000; return t < 0 || t > 0.8 ? 0 : 0.42 * Math.sin(t * 13) * (1 - t / 0.8) * (geo.flip ? -1 : 1); }
  // ◆ ためている間：足場ごと 少し下へ しずむ（とび出す前の ぎゅっ）
  function tameOff() { var f = S.fl, a = NB.Flight.air().tame; return a > 0 && f ? Math.sin(a * Math.PI / 2) * (8 + 12 * Math.min(1, f.pw)) * geo.u : 0; }
  function charY() { return Math.max(geo.foot - S.ch.y * geo.h - kickOff() + sinkOff() + slipOff() + tameOff(), Math.min(geo.foot, (S.ending > 0 ? 120 : 172) * geo.u)); }      // 頭が 画面の上の時計を こえない

  // いまの状態を、moves.js の言葉に直す
  function moveNow() {
    var c = S.ch, t = S.gt - c.t0, time = E.time, play = S.scene === 'play' || S.scene === 'pause', q = Q;
    q.t = time; q.mode = 'stand'; q.ft = 9; q.p = 0; q.typed = c.crouch; q.think = act.think; q.gear = S.gear; q.blink = blinkT > 0;
    q.land = time - act.land; q.joy = time - act.joy; q.poke = time - act.poke; q.pk = act.pk; q.slip = (S.gt - S.slip.gt) / 1000;
    if (S.ending > 0) { q.mode = 'end'; q.ft = (S.endingMs - S.ending) / 1000 * 0.75; }
    else if (play && c.mode === 'fly') {
      if (NB.Flight.air().tame > 0) { q.mode = 'stand'; q.typed = 1; q.think = 0; }                 // ◆ ため：しゃがんで力をためる（ロケットは ふるえて 火をふく）
      else if (c.onStar) { q.mode = c.starIn ? 'hover' : 'up'; q.ft = t / 1000; }
      else if (c.hover) { q.mode = t < 900 ? 'up' : 'hover'; q.ft = t / 1000; }
      else if (t < c.apexMs * 0.92) { q.mode = 'up'; q.ft = t / 1000; q.p = t / c.apexMs; }
      else { q.mode = 'fall'; q.ft = t / 1000; q.p = clamp((t - c.apexMs) / Math.max(1, c.landMs - c.apexMs), 0, 1); }
    }
    return NB.Moves.of(E.charaId, q);
  }
  var Q = {};
  // いま つけている かざり（artdeco.js）
  function worn() { var d = S && S.save && S.save.deco; return d ? d.on : null; }

  // ------------------------------------------------------------------ マフラー・光の尾

  function update(dt, scrollPx) {
    var u = geo.u, c = S.ch, a = A(), i, p, q, dx, dy, d, W = WIND[a.trail] || WIND.scarf;
    // 耳のばね
    var earT = clamp(c.vy * 1.6, -1.1, 0.9);
    earV += ((earT - earA) * 160 - earV * 13) * dt;
    earA += earV * dt;
    // まばたき
    if (blinkT > 0) blinkT -= dt;
    else if ((blinkIn -= dt) <= 0) { blinkT = 0.13; blinkIn = 2.2 + Math.random() * 2.6; }
    // 考えている度合い：手が止まって しばらくすると 1 へ。打つと すぐ もどる
    //   待機の1問目を まちがえたとき（S.tilt）も、首をかしげる。分かれ道では、左右の雲を 見くらべている
    var idle = S.scene === 'play' && S.item && c.crouch < 0.05 ? S.gt - S.idleFrom : 0, th = S.tilt || S.fork || idle > (c.onStar ? 900 : 1700) ? 1 : 0;
    act.think += (th - act.think) * (1 - Math.exp(-dt * (th ? 5 : 16)));
    mv = moveNow();
    fxOf(a, c, dt);

    // ギアが上がるほど長い（ギア1：みじかいマフラー → ギア5：体の3倍の光の尾）
    var seg = (6.5 + S.gear * 1.1) * u;
    var n = Math.max(4, Math.min(T.TAIL_MAX, MAXN, Math.round((5 + S.gear * 3) * (1 - (1 - T.SINK_TAIL) * (c.mode === 'stand' ? S.sink : 0)) * (c.mode === 'stand' && S.ending <= 0 ? W.rest : 1))));
    var dir = geo.flip ? 1 : -1;
    // 付け根：マフラーは結び目（首の、なびく側）。光の尾・吹き流しは決まった点
    var off = a.noScarf ? 0 : 17, neck = neckNow(a);
    var nx = neck.x + dir * off * u, ny = neck.y + (off ? 3 * u : 0);
    while (tail.length < n) tail.push({ x: nx + dir * tail.length * seg, y: ny });
    tail.length = n;
    tail[0].x = nx; tail[0].y = ny;
    // 世界が流れたぶんは少しだけ引きずる（全部のせると、大ジャンプのたびに真下へ棒のように伸びる）
    var windX = dir * (90 + 30 * S.gear + 120 * S.cruise) * u * W.x, drag = Math.min(scrollPx, 3.2 * u), time = E.time;
    for (i = 1; i < n; i++) {
      p = tail[i]; q = tail[i - 1];
      p.x += windX * dt;
      p.y += ((18 + W.y) * u + Math.sin(time * (8 + S.gear) - i * 0.9) * (70 + 12 * S.gear) * u * (i / n)) * dt + drag;
      dx = p.x - q.x; dy = p.y - q.y;
      d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d > seg) { p.x = q.x + dx / d * seg; p.y = q.y + dy / d * seg; }
    }

    // ジャンプの光の弧：ふみきってから 0.4 秒ぶんの通り道を、世界といっしょに流しながら覚えておく
    for (i = arc.length - 1; i >= 0; i--) {
      arc[i].y += scrollPx;
      arc[i].t += dt;
      if (arc[i].t > T.ARC_SEC) arc.splice(i, 1);
    }
    if (S.scene === 'play' && c.mode === 'fly' && S.gt >= c.kickGt && S.gt - c.kickGt < 300 + 260 * (S.fl ? S.fl.pw : 0) && arc.length < MAXN - 1) {
      arc.push({ x: charX(), y: charY() - a.h * 0.3 * u, t: 0 });
    }
  }

  // 節の列から、帯の多角形を作る。w0 = 根もとの幅、w1 = 先の幅
  // 節はくさりなので、着地の直後などに角ばる。となりとならして、布らしい曲線にしてから幅をつける
  function ribbon(pts, n, w0, w1) {
    var ctx = E.ctx, i, k, dx, dy, d, w;
    for (i = 0; i < n; i++) { PX[i] = pts[i].x; PY[i] = pts[i].y; }
    for (k = 0; k < 2; k++) {
      var px = PX[0], py = PY[0], tx, ty;
      for (i = 1; i < n - 1; i++) {
        tx = PX[i]; ty = PY[i];
        PX[i] = (px + tx * 2 + PX[i + 1]) * 0.25; PY[i] = (py + ty * 2 + PY[i + 1]) * 0.25;
        px = tx; py = ty;
      }
    }
    for (i = 0; i < n; i++) {
      var i0 = i > 0 ? i - 1 : 0, i1 = i < n - 1 ? i + 1 : n - 1;
      dx = PX[i1] - PX[i0]; dy = PY[i1] - PY[i0]; d = Math.sqrt(dx * dx + dy * dy) || 1;
      w = (w0 + (w1 - w0) * i / (n - 1)) * 0.5;
      LX[i] = PX[i] - dy / d * w; LY[i] = PY[i] + dx / d * w;
      RX[i] = PX[i] + dy / d * w; RY[i] = PY[i] - dx / d * w;
    }
    ctx.beginPath();
    ctx.moveTo(LX[0], LY[0]);
    for (i = 1; i < n; i++) ctx.lineTo(LX[i], LY[i]);
    for (i = n - 1; i >= 0; i--) ctx.lineTo(RX[i], RY[i]);
    ctx.closePath();
  }

  // プレイヤーの色に白をまぜた、光の色（色が変わったときだけ作りなおす）
  var lightOf = '', lightC = '#ffffff';
  function lightCol() {
    if (lightOf !== E.color) { lightOf = E.color; lightC = Art.lighter(E.color, 0.55); }
    return lightC;
  }

  function drawTail() {
    paintTail(tail, tail.length, S.gear);
    // これまでのメダルの数だけ、尾の先のほうに金の星がつく（5・10・20・50 こで1つずつ。見た目だけ）
    var k = S.save ? NB.Collect.medalStars(NB.Collect.medalTotal(S.save)) : 0, n = tail.length, i, p, s, u = geo.u;
    for (i = 0; i < k && n > 4; i++) {
      p = tail[Math.max(2, n - 1 - i * 2)];
      s = (10 + 1.2 * Math.sin(E.time * 4 + i)) * u;
      E.ctx.drawImage(Art.spr.starSmall, p.x - s, p.y - s, s * 2, s * 2);
    }
  }
  // 尾の風のうけ方：x ＝ 横へ なびく強さ、y ＝ 下へ ひかれる速さ（px/秒）、rest ＝ 立っている間の長さ
  var WIND = { scarf: { x: 1, y: 0, rest: 1 }, ribbon: { x: 1, y: 0, rest: 0.8 }, water: { x: 0.5, y: 210, rest: 0 }, fire: { x: 0.9, y: 60, rest: 0.55 }, spark: { x: 0.7, y: 120, rest: 0 }, comet: { x: 1, y: 0, rest: 1 }, lines: { x: 1.15, y: 40, rest: 0 }, smoke: { x: 0.25, y: 330, rest: 0 }, wings: { x: 0.2, y: 330, rest: 0 } };
  // きつね火の小さな玉（はじめて使うときに1回だけ描く）
  function foxfire() {
    if (Art.spr.foxfire) return Art.spr.foxfire;
    var H = Art._;
    return (Art.spr.foxfire = H.mk(40, 52, function (g) {
      [['rgba(58,168,255,0.9)', 1], ['#8fe6ff', 0.68], ['#ffffff', 0.36]].forEach(function (c) { var s = c[1]; g.fillStyle = c[0]; g.beginPath(); g.moveTo(20, 34 - 32 * s); g.bezierCurveTo(20 + 20 * s, 34 - 14 * s, 20 + 18 * s, 34 + 14 * s, 20, 34 + 15 * s); g.bezierCurveTo(20 - 18 * s, 34 + 14 * s, 20 - 20 * s, 34 - 8 * s, 20, 34 - 32 * s); g.fill(); });
    }));
  }
  var TP = [];                                          // 2本めの線のための、ずらした節
  function shifted(pts, n, dx, dy, wave, ph) {
    var i, u = geo.u;
    for (i = 0; i < n; i++) { if (!TP[i]) TP[i] = { x: 0, y: 0 }; TP[i].x = pts[i].x + dx * (1 - 0.5 * i / n); TP[i].y = pts[i].y + dy + Math.sin(E.time * 7 - i * 0.8 + ph) * wave * u * (i / n); }
    return TP;
  }
  // 節の列を、いまのキャラクターの尾として描く（タイトルの絵は、止めた形の節を渡す）
  function paintTail(pts, n, gear) {
    var on = worn(), a = A(), cl = on && NB.Deco ? NB.Deco.cloth(on, E.charaId) : null, ctx = E.ctx, u = geo.u, i, own = on && on.tail, kind = a.trail;
    if (on && on.neck && !cl && (kind === 'scarf' || kind === 'ribbon')) kind = 'comet';      // 首に べつの かざりを付けた：布の尾のかわりに、光の尾
    var glowy = gear >= 3 || (kind === 'comet' && !own), s, k, spr, warm = gear >= 5, cx2;
    if (n < 2) return;
    if (glowy) {
      var gk = gear >= 5 ? 1.7 : gear >= 4 ? 1.2 : 0.85, gspr = warm ? Art.spr.glowWarm : Art.spr.glowMe;
      // 光の玉は1つおき（重ねすぎると、ぬりつぶす面積ばかり増えて重い）
      for (i = n - 1; i >= 1; i -= 2) {
        s = (30 - i * 22 / n) * u * gk;
        ctx.globalAlpha = (gear >= 5 ? 0.8 : 0.62) * (1 - i / n) * T.GLOW_SCALE;
        ctx.drawImage(gspr, pts[i].x - s, pts[i].y - s, s * 2, s * 2);
      }
      ctx.globalAlpha = 1;
    }
    if (own && NB.Deco.trail(ctx, own, pts, n, u, gear, E.time, ribbon, E.charaId)) { ctx.globalAlpha = 1; return; }
    ctx.lineJoin = 'round';
    function band(p2, w, w1, col, al) { ctx.globalAlpha = al; ctx.fillStyle = col; ribbon(p2, n, w * u, w1 * u); ctx.fill(); ctx.globalAlpha = 1; }
    function cloth(p2, w, w1) {                          // ふちどりつきの布。まん中にあかるい すじ
      ribbon(p2, n, w * u, w1 * u);
      ctx.lineWidth = 5 * u; ctx.strokeStyle = Art.INK; ctx.stroke();
      ctx.fillStyle = cl ? cl[0] : E.color; ctx.fill();
      if (cl) {                                          // かざりのマフラー：同じ しま（か 星）の布
        ctx.save(); ctx.clip();
        for (var j = 1; j < n; j += 2) { if (cl[2]) { ctx.drawImage(Art.spr.starSmall, p2[j].x - 6 * u, p2[j].y - 6 * u, 12 * u, 12 * u); } else { var q0 = p2[j - 1], q1 = p2[Math.min(n - 1, j + 1)], ex = q1.x - q0.x, ey = q1.y - q0.y, el = Math.sqrt(ex * ex + ey * ey) || 1; ctx.strokeStyle = cl[1]; ctx.lineWidth = 4.6 * u; ctx.beginPath(); ctx.moveTo(p2[j].x - ey / el * 12 * u, p2[j].y + ex / el * 12 * u); ctx.lineTo(p2[j].x + ey / el * 12 * u, p2[j].y - ex / el * 12 * u); ctx.stroke(); } }
        ctx.restore(); return;
      }
      band(p2, w * 0.34, w1 * 0.2, '#ffffff', 0.45);
    }
    if (kind === 'comet' || kind === 'spark') {
      // ながれ星・ドラゴン：光の尾（外がプレイヤーの色、しんが白）。ドラゴンは 星の粉がまじる
      band(pts, 26 + 5 * gear, 0, warm ? '#fff0b8' : lightCol(), kind === 'spark' ? 0.5 : 0.78);
      ctx.globalAlpha = 0.85; ctx.fillStyle = '#ffffff'; ribbon(pts, Math.max(2, Math.round(n * 0.7)), (26 + 5 * gear) * 0.42 * u, 0); ctx.fill(); ctx.globalAlpha = 1;
      if (kind === 'spark') for (i = 1; i < n; i += 2) { s = (13 - 7 * i / n) * u * (0.8 + 0.3 * Math.sin(E.time * 9 + i)); ctx.drawImage(Art.spr.starSmall, pts[i].x - s + 7 * u * Math.sin(i * 2.4), pts[i].y - s + 7 * u * Math.cos(i * 1.9), s * 2, s * 2); }
      return;
    }
    if (kind === 'ribbon') { cloth(shifted(pts, n, 0, 7 * u, 13, 2.2), 6.5, 3); cloth(pts, 7.5, 3.2); return; }
    if (kind === 'water') {                             // 水しぶき
      band(pts, 34 + 4 * gear, 2, '#bfeaff', 0.55); band(pts, 15 + 2 * gear, 0, '#ffffff', 0.8);
      for (i = 1; i < n; i += 2) { s = (8 + 3 * Math.sin(i * 3.1)) * u; ctx.globalAlpha = 0.9 * (1 - i / n); ctx.drawImage(Art.spr.dot, pts[i].x - s + 20 * u * Math.sin(i * 2.4 + E.time * 6), pts[i].y - s, s * 2, s * 2); }
      ctx.globalAlpha = 1; return;
    }
    if (kind === 'fire') {                              // きつね火の玉が、つらなって ついてくる
      spr = foxfire();
      band(pts, 8, 0, warm ? '#fff0b8' : lightCol(), 0.6);
      for (i = n - 1; i >= 2; i -= 3) { k = 1 - 0.55 * i / n; s = 40 * k * u * (1 + 0.08 * Math.sin(E.time * 17 + i)); ctx.globalAlpha = 0.95 * k + 0.05; ctx.drawImage(spr, pts[i].x - s / 2, pts[i].y - s * 0.86 + 4 * u * Math.sin(E.time * 5 + i), s, s * 1.3); }
      ctx.globalAlpha = 1; return;
    }
    if (kind === 'lines') {                             // ひこうきぐも 2本 ＋ プレイヤーの色の光
      band(pts, 9 + 1.5 * gear, 0, warm ? '#ffe58a' : lightCol(), 0.85);
      band(shifted(pts, n, 0, -9 * u, 3, 0), 5, 1.5, '#ffffff', 0.85); band(shifted(pts, n, 0, 12 * u, 3, 1), 5, 1.5, '#ffffff', 0.85);
      return;
    }
    if (kind === 'wings') {                             // つばさの先の光の線
      cx2 = 52; band(shifted(pts, n, -cx2 * u, -26 * u, 4, 0), 7 + gear, 0, '#aef8ff', 0.9); band(shifted(pts, n, cx2 * u, -26 * u, 4, 0), 7 + gear, 0, '#aef8ff', 0.9);
      band(pts, 12 + 2 * gear, 0, warm ? '#fff0b8' : lightCol(), 0.8); return;
    }
    if (kind === 'smoke') {                             // けむり：下へ行くほど ふくらんで うすくなる
      for (i = n - 1; i >= 1; i--) { k = i / n; s = (13 + 20 * k) * u; ctx.globalAlpha = 0.85 * (1 - k); ctx.drawImage(Art.spr[NB.Render.puffName()], pts[i].x - s + 8 * u * Math.sin(i * 2.1), pts[i].y - s, s * 2, s * 2); }
      ctx.globalAlpha = 1; if (gear >= 2) band(pts, 10 + 3 * gear, 0, warm ? '#fff0b8' : lightCol(), 0.7); return;
    }
    cloth(pts, 11.5, 4.2);
  }

  // ジャンプの光の弧（足場から足場へ。指 → 光の筋 → 弧、で因果がつながる）
  function drawArc() {
    var ctx = E.ctx, u = geo.u, n = arc.length, k;
    if (n < 3 || T.ARC_SEC <= 0) return;
    // 新しい点ほど太い。古い点（arc[0]）は細く消えていく
    k = clamp(1 - arc[n - 1].t / 0.25, 0, 1) * (S.gear >= 5 ? 1 : 0.8);
    if (k <= 0.02) return;
    // ◆ 太さは ジャンプの大きさで（前は倍率だけで決めていて、+12m でも 太い光の柱が立った）
    var pw = Math.min(1.2, S.fl ? S.fl.pw : 0), w = (12 + 52 * pw) * u;
    ctx.globalAlpha = (0.3 + 0.35 * pw) * k * T.GLOW_SCALE;
    ctx.fillStyle = S.gear >= 5 ? '#fff0b8' : lightCol();
    ribbon(arc, n, w * 0.15, w); ctx.fill();
    ctx.globalAlpha = (0.45 + 0.35 * pw) * k;
    ctx.fillStyle = '#ffffff';
    ribbon(arc, n, 0, w * 0.42); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ キャラクター

  // 1人を描く。m ＝ moves.js の動き、a2 ＝ こさ、sy0 ＝ ばねの つぶれ・のび、rot0 ＝ いっしょに かたむける分、ears ＝ 耳のゆれ、
  //   on ＝ つけている かざり（省ける）、t ＝ かざりの ゆれの時刻（秒）、live ＝ 大きく見せる所（かざりを 線から描く）
  function rig(ctx, id, x, y, u, flip, m, a2, sy0, rot0, ears, on, t, live) {
    var a = Art.chara[id], i, d = flip ? -1 : 1, sy = a.hard ? 1 + (sy0 - 1) * 0.3 : sy0, sx = 1 / Math.sqrt(sy), img = a.bare[m.pose], sc = Art.spr.scarf, k;
    m.parts.pose = m.pose; m.parts.hat = !!(on && on.head);
    var D = on && NB.Deco ? { x: a.ax, y: a.ay, k: 1, layer: 'back', pose: m.pose, t: t || 0, still: false, live: live } : null;
    for (k = m.twins > 2 ? -1 : 0; k <= (m.twins > 2 ? 1 : 0); k++) {
      ctx.save();
      ctx.globalAlpha = a2 * (k ? 0.55 : 1);
      ctx.translate(x + (m.x + k * m.twins) * d * u, y - m.y * u);
      ctx.scale(d * u, u);
      if (m.mid) ctx.translate(0, -a.mid);
      ctx.rotate(m.rot + rot0);
      ctx.scale((Math.abs(m.sx) < 0.2 ? 0.2 : m.sx) * sx, m.sy * sy);
      if (m.mid) ctx.translate(0, a.mid);
      ctx.translate(-a.ax, -a.ay);
      if (D) { D.layer = 'back'; NB.Deco.draw(ctx, id, on, D); }
      if (a.earAt) for (i = 0; i < 2; i++) {            // 耳：上がるときは後ろへなびき、落ちるときは立つ
        ctx.save(); ctx.translate(a.earAt[i][0], a.earAt[i][1]); ctx.rotate((i ? 0.17 : -0.17) + ears * (i ? 1.1 : 0.9) + (m.ear ? m.ear[i] : 0)); ctx.drawImage(a.ear, -a.ear.w / 2, -a.ear.h * 0.9, a.ear.w, a.ear.h); ctx.restore();
      }
      // ◆ 乗り物に かざりを付けている：機体は NB.Deco が ぜんぶ描く（ここは 足・炎だけ。噴射の かざりがあれば、もとの炎は出さない）
      var rd = D && NB.Deco.rides(id) && (on.neck || on.head || on.tail), pf = m.parts.flame;
      if (D) D.parts = m.parts;
      if (rd && on.tail) m.parts.flame = 0;
      if (a.back) a.back(ctx, m.parts);
      m.parts.flame = pf;
      if (!rd) ctx.drawImage(img, 0, 0, img.w, img.h);
      if (a.front) a.front(ctx, m.parts);
      if (!a.noScarf && !(on && on.neck)) ctx.drawImage(sc, a.neck[0] - sc.w / 2, a.neck[1] - sc.h / 2, sc.w, sc.h);      // 首のマフラー（結び目は、なびく側）
      if (D) { D.layer = 'front'; NB.Deco.draw(ctx, id, on, D); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  // 尾の付け根が、いま画面のどこにあるか（動きに ついていく）
  function neckNow(a) {
    var u = geo.u, d = geo.flip ? -1 : 1, m = mv, sy = a.hard ? 1 + (S.ch.sy - 1) * 0.3 : S.ch.sy, piv = m && m.mid ? a.mid : 0, px = a.neck[0] - a.ax, py = a.neck[1] - a.ay + piv, r = m ? m.rot : 0;
    if (!m) return { x: charX() + px * d * u, y: charY() + py * u * sy };
    px *= m.sx; py *= m.sy * sy;
    return { x: charX() + (m.x + px * Math.cos(r) - py * Math.sin(r)) * d * u, y: charY() + (-m.y - piv + px * Math.sin(r) + py * Math.cos(r)) * u };
  }

  // しぐさに合わせて こぼれるもの（粒は fx.js。量は少しだけ）
  function fxOf(a, c, dt) {
    var u = geo.u, x = charX(), y = charY(), id = E.charaId, t = E.time, joy = t - act.joy, fly = S.scene === 'play' && c.mode === 'fly' ? (S.gt - c.t0) / 1000 : -1;
    if (id === 'kitsune' && fly > 0.6 && fly < 0.8 && !act.pop) { act.pop = true; NB.Fx.burst(x, y - 60 * u, { n: 7, speed: 190 * u, life: 0.5, size: 20, spr: NB.Render.puffName(), g: 0, spread: TAU, alpha: 0.9, world: false, grow: true }); }
    if (fly >= 0 && fly < 0.3) act.pop = false;
    if (id === 'doragon' && joy > 0.1 && joy < 0.9 && (act.em = (act.em || 0) + dt) > 0.07) { act.em = 0; NB.Fx.burst(x + (geo.flip ? -34 : 34) * u, y - 64 * u, { n: 3, speed: 420 * u, life: 0.6, size: 14, spr: 'star', g: -120 * u, spin: 8, dir: geo.flip ? -2.4 : -0.74, spread: 0.5, world: false }); }
  }

  // キャラクターを描く。ghost ＝ むかしの自分（同じ子の、うすい絵）。pose ＝ タイムアタックの階段（'up' ＝ とび上がる・null ＝ いまの動き）
  function drawChara(x, yFeet, alpha, ghost, pose) {
    var u = geo.u, c = S.ch, m, rot = 0, sy = c.sy;
    if (ghost) {
      m = NB.Moves.of(E.charaId, { t: E.time * 0.8 + 3, mode: pose === 'stand' ? 'stand' : pose === 'up' ? 'up' : 'fall', ft: pose === 'up' ? 0.1 : 2, p: 0.5, typed: 0, think: 0, land: 99, slip: 99, joy: 99, poke: 99, pk: 0, gear: 1, blink: false });
      rig(E.ctx, E.charaId, x, yFeet, u, geo.flip, m, alpha, 1, 0, 0);
      return;
    }
    if (pose) m = NB.Moves.of(E.charaId, { t: E.time, mode: 'up', ft: 0.12, p: 0, typed: 0, think: 0, land: 99, slip: 99, joy: 99, poke: 99, pk: 0, gear: 3, blink: false });
    else m = mv && S.scene !== 'drill' && S.scene !== 'drillend' ? mv : (mv = moveNow());
    if (!pose && c.mode === 'stand' && S.scene === 'play') {
      // 雲の上で待っている間：拍に合わせて小さくはずむ（「いつでも とべる」。立ったまま固まって見せない）
      var ibp = NB.Sfx.beatPhase(), ib = ibp == null ? Math.max(0, Math.sin(E.time * 5.8)) : (1 - ibp) * (1 - ibp);
      sy *= 1 - 0.07 * ib;
    }
    if (!pose) rot = (m.mid ? 0 : clamp(-c.vy * 0.12, -0.14, 0.14)) + slipTilt() * (geo.flip ? -1 : 1) + (m.mid ? 0 : 0.08 * S.cruise);          // 星にのってすべっている間は、進むほうへ少しかたむく
    rig(E.ctx, E.charaId, x, yFeet, u, geo.flip, m, alpha, sy, rot, pose ? 0 : earA, worn(), E.time);
  }

  // 残像（rush.js）：いまの しせいのまま、かざりなしで うすく
  function echo(x, y, a) {
    var on = worn(), ctx = E.ctx, u = geo.u, A0 = A(), img;
    if (a <= 0.01) return;
    if (on && on.neck && NB.Deco.rides(E.charaId) && mv) { rig(ctx, E.charaId, x, y, u, geo.flip, mv, a, 1, 0, 0, { neck: on.neck }, E.time); return; }      // 色を ぬりかえた乗り物は、その色で
    img = A0.poses.up; ctx.globalAlpha = a; ctx.drawImage(img, x - A0.ax * u, y - A0.ay * u, img.w * u, img.h * u); ctx.globalAlpha = 1;
  }

  // 重い問題を考えている間：力の星が、まわりを回りながら1つずつ ふえていく（2.5 秒ごと・正しい1字ごと。S.charge）。答えた瞬間に ぜんぶ飛び出す。
  // front=false で奥の半分、true で手前の半分を描く
  var chS = 0;
  function drawCharge(cy, front) {
    var want = S.scene === 'play' && S.item && S.item.star && S.ch.onStar ? 1 + S.charge : 0;
    if (!front) chS += (want - chS) * 0.12;
    if (chS < 0.05) return;
    var ctx = E.ctx, u = geo.u, time = E.time, n = Math.max(1, Math.round(chS)), i, a, sn, sp = Art.spr.starSmall, sz, k = chS / (1 + T.CHARGE_MAX);
    var rx = (74 + 34 * k) * u, ry = rx * 0.36, w = time * (1.4 + 2 * k);
    if (!front) {
      ctx.globalAlpha = 0.3 + 0.55 * k;
      var gs = (160 + 230 * k) * u * (1 + 0.06 * Math.sin(time * 5));
      ctx.drawImage(Art.spr.glowWarm, charX() - gs / 2, cy - 52 * u - gs / 2, gs, gs);
    }
    for (i = 0; i < n; i++) {
      a = w + i * TAU / n;
      sn = Math.sin(a);
      if ((sn >= 0) !== front) continue;
      sz = (27 + 9 * k) * u * (0.8 + 0.25 * sn);
      ctx.globalAlpha = front ? 1 : 0.75;
      ctx.drawImage(sp, charX() + Math.cos(a) * rx - sz / 2, cy - 50 * u + sn * ry - sz / 2 + Math.sin(time * 3 + i) * 3 * u, sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  // 連続正解の段（10・25・50。S.streakStage）：頭の上に光の輪 → 羽のような光 → 体ぜんたいの虹の輪。数字だけを増やさない
  function drawStreak(cx, cy) {
    var st = S.streakStage || 0, ctx = E.ctx, u = geo.u, t = E.time, i, r, a;
    if (!st || !(S.scene === 'play' || S.scene === 'pause')) return;
    ctx.globalAlpha = 0.9; ctx.lineWidth = 5 * u; ctx.strokeStyle = '#ffe066';
    ctx.beginPath(); ctx.ellipse(cx, cy - 104 * u + 3 * u * Math.sin(t * 3), 24 * u, 7.5 * u, 0, 0, TAU); ctx.stroke();
    if (st >= 2) for (i = 0; i < 6; i++) { a = (i % 3) * 0.42 + 0.15 + 0.12 * Math.sin(t * 9); r = (62 - (i % 3) * 11) * u; ctx.save(); ctx.translate(cx + (i < 3 ? -1 : 1) * 24 * u, cy - 48 * u); ctx.rotate((i < 3 ? 1 : -1) * (1.25 - a)); ctx.globalAlpha = 0.72; ctx.drawImage(Art.spr.glow, -9 * u, -r, 18 * u, r * 1.15); ctx.restore(); }
    if (st >= 3) for (i = 0; i < 5; i++) { ctx.globalAlpha = 0.6; ctx.strokeStyle = ['#ff8fa8', '#ffd84a', '#8ee59c', '#7fd0ff', '#c9a2ff'][i]; ctx.lineWidth = 4.5 * u; r = (74 + i * 6 + 4 * Math.sin(t * 5)) * u; ctx.beginPath(); ctx.arc(cx, cy - 46 * u, r, t * 2.2 + i * 0.5, t * 2.2 + i * 0.5 + 4.2); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }

  // 足場に落ちるかげ：高いほど小さくうすく、着地が近づくと大きくこくなる（「そろそろ着地」が足もとで分かる）
  function drawShadow() {
    var ctx = E.ctx, c = S.ch, u = geo.u;
    if (c.mode !== 'fly' || c.hover || !(S.scene === 'play' || S.scene === 'pause')) return;
    var y = geo.foot - (S.step * T.STEP_PX - S.camPx) * u;
    if (y > geo.h || y < 0) return;
    var near = clamp(1 - c.y / 0.34, 0, 1), rx = (22 + 40 * near) * u, ry = rx * 0.26;
    ctx.save();
    ctx.globalAlpha = 0.1 + 0.3 * near;
    ctx.fillStyle = Art.INK;
    ctx.translate(geo.cx + NB.Game.dxOf(S.step) * u * (geo.flip ? -1 : 1), y + 2 * u);
    ctx.scale(1, ry / rx);
    ctx.beginPath(); ctx.arc(0, 0, rx, 0, TAU); ctx.fill();
    ctx.restore();
  }

  NB.RenderChara = {
    init: function (env) { E = env; geo = env.geo; S = NB.Game.S; Art = NB.Art; T = NB.Tune; },
    update: update,
    reset: function () { tail.length = 0; arc.length = 0; act.land = act.joy = act.poke = -99; act.think = 0; mv = null; },
    // しぐさを はじめる：着地・よろこび（late ＝ とび上がりの しぐさが終わってから）・つつかれた（3とおりを順に。戻り値 ＝ 何番目か）
    land: function () { act.land = E.time; },
    joy: function (late) { act.joy = E.time + (late || 0); act.poke = -99; },
    poke: function () { act.poke = E.time; act.joy = -99; act.pk = (act.pk + 1) % 3; return act.pk; },
    rig: rig, worn: worn,
    top: function () { return Art.chara[E.charaId].top; },
    charX: charX, charY: charY, sinkOff: sinkOff, slipTilt: slipTilt, streak: drawStreak,
    tailEnd: function () { return tail[tail.length - 1]; },
    chara: drawChara, echo: echo, tail: drawTail, paintTail: paintTail, arc: drawArc, charge: drawCharge, shadow: drawShadow,
    neckPoint: function () { var a = A(); return a.trail === 'scarf' || a.trail === 'ribbon' ? neckNow(a) : { x: charX(), y: charY() - a.mid * geo.u }; },
  };

  // ------------------------------------------------------------------ 遊んでいない所に立つ1人（タイトル・えらぶ画面・なおし）
  // NB.Puppet.create(canvas, id, { k（倍率。1 ＝ 100px くらい）, foot（足もとの高さ 0〜1）, plat（足もとの雲を描く）, wear（いま つけている かざりを付ける。関数なら その戻り値）, live（大きく見せる）, trail（とんだ あとも うしろに ゆらす）, shy（自分からは うごかない＝しぐさの間を長く） })
  //   → { id, set(id), poke()（つつく。何番目か）, joy(), think(on), frame(dt) }。frame は main.js の1つのループから NB.Puppet.tick(dt) で まとめて呼ぶ
  var pups = [];
  function create(cv, id, o) {
    var p = { cv: cv, id: id, o: o || {}, t: Math.random() * 5, act: { joy: -99, poke: -99, pk: -1, think: 0, on: false }, next: 2 + Math.random() * 3, blink: 0, ear: 0, earV: 0 };
    p.set = function (x) { p.id = x; p.act.poke = p.act.joy = -99; };
    p.poke = function () { p.act.poke = p.t; p.act.joy = -99; p.act.pk = (p.act.pk + 1) % 3; return p.act.pk; };
    p.joy = function () { p.act.joy = p.t; p.act.poke = -99; };
    p.think = function (on) { p.act.on = !!on; };
    p.off = function () { var i = pups.indexOf(p); if (i >= 0) pups.splice(i, 1); };
    p.frame = function (dt) {
      var r = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), g, k, m, a = p.act, q;
      if (!r || !h || !Art.chara[p.id]) return;
      if (cv.width !== Math.round(r * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(r * dpr); cv.height = Math.round(h * dpr); }
      p.t += dt;
      if (p.blink > 0) p.blink -= dt; else if (Math.random() < dt * 0.35) p.blink = 0.13;
      if (!p.o.shy && (p.next -= dt) <= 0 && p.t - a.joy > 2 && p.t - a.poke > 2) { p.next = 4 + Math.random() * 4; if (Math.random() < 0.5) p.joy(); else { a.on = true; setTimeout(function () { a.on = false; }, 1800); } }
      a.think += ((a.on ? 1 : 0) - a.think) * (1 - Math.exp(-dt * 6));
      g = cv.getContext('2d');
      k = p.o.k || h / 150;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, r, h);
      var fx = r / 2, fy = h * (p.o.foot || 0.9);
      if (p.o.plat) { var pc = Art.spr.platCloud, pw = pc.w * k, ph = pc.h * k; g.drawImage(pc, fx - pw / 2, fy - ph * 0.3, pw, ph); }
      q = { t: p.t, mode: 'stand', ft: 9, p: 0, typed: 0, think: a.think, land: 99, slip: 99, joy: p.t - a.joy, poke: p.t - a.poke, pk: a.pk, gear: 1, blink: p.blink > 0 };
      m = NB.Moves.of(p.id, q);
      var on = typeof p.o.wear === 'function' ? p.o.wear() : p.o.wear ? worn() : null, ch = Art.chara[p.id];
      if (p.o.trail && on && on.tail) NB.Deco.wave(g, on.tail, fx + (m.x + ch.neck[0] - ch.ax) * k, fy + (ch.neck[1] - ch.ay - m.y) * k, k, p.t, p.id);
      if (p.o.trail && on && on.tail && NB.Deco.rides(p.id)) { m.parts.flame = Math.max(m.parts.flame, 0.75); m.parts.legs = 0; m.y += 13 + 3 * Math.sin(p.t * 2.4); }      // ◆ 噴射を えらんだ乗り物：立っている間も ふかして見せる
      rig(g, p.id, fx, fy, k, !!p.o.flip, m, 1, 1 + 0.02 * Math.sin(p.t * 3), 0, 0.06 * Math.sin(p.t * 1.9), on, p.t, k > 1.5);
    };
    pups.push(p);
    return p;
  }
  NB.Puppet = { create: create, tick: function (dt) { for (var i = 0; i < pups.length; i++) if (pups[i].cv.isConnected && pups[i].cv.offsetParent) pups[i].frame(dt); }, clear: function () { pups.length = 0; } };
})();
