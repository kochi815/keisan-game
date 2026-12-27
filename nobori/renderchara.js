/*
 * ほしのぼり — キャラクターまわりを描く（render.js の続き）：ポーズのさしかえ・つぶれのび・うさぎの耳・マフラー／光の尾・
 * ジャンプの光の弧・足場に落ちるかげ・力をためる星。render.js の frame() から呼ばれる。
 * 状態は NB.Game.S を読むだけ。絵は artchara.js（NB.Art.chara[id].poses）。
 *
 *   ポーズ：立つ（ときどき まばたき）／ふみきって上がる／ただよう／落ちる。どれも同じ大きさの絵なので、さしかえるだけ。
 *   マフラー：点を鎖でつないだ簡易物理。帯（先ほど細い）として1つの多角形で描く。ギアが上がるほど長く、光る。
 *   ながれ星・ロケットは、マフラーのかわりに光の尾（プレイヤーの色）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var TAU = Math.PI * 2;
  var E, geo, S, Art, T;
  var tail = [];                 // マフラー・光の尾の節
  var arc = [];                  // ジャンプの光の弧 { x, y, t }
  var earA = 0, earV = 0;        // うさぎの耳のゆれ
  var blinkIn = 2.4, blinkT = 0; // まばたき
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
    return c.kickAmp * geo.u * Math.exp(-(t - T.KICK_UP_MS) / T.KICK_BACK_MS);
  }
  function charX() { return geo.cx + S.ch.x * geo.u; }
  // 雲に着地して待っている間に、雲ごと沈んだ量（px）
  function sinkOff() { return S.ch.mode === 'stand' ? S.sink * T.SINK_PX * geo.u : 0; }
  function charY() { return geo.foot - S.ch.y * geo.h - kickOff() + sinkOff(); }

  // いまのポーズ
  function poseNow() {
    var c = S.ch, t = S.gt - c.t0, idle = blinkT > 0 ? 'blink' : 'stand';
    if (S.ending > 0) return 'up';
    if (S.scene !== 'play' && S.scene !== 'pause') return idle;
    if (c.mode !== 'fly') return idle;
    if (c.onStar) return c.starIn ? idle : 'up';
    if (t < 420 || S.gt - c.kickGt < 420) return 'up';
    if (c.hover) return 'float';
    return t < c.apexMs * 0.92 ? 'up' : 'fall';
  }

  // ------------------------------------------------------------------ マフラー・光の尾

  function update(dt, scrollPx) {
    var u = geo.u, c = S.ch, a = A(), i, p, q, dx, dy, d;
    // 耳のばね
    var earT = clamp(c.vy * 1.6, -1.1, 0.9);
    earV += ((earT - earA) * 160 - earV * 13) * dt;
    earA += earV * dt;
    // まばたき
    if (blinkT > 0) blinkT -= dt;
    else if ((blinkIn -= dt) <= 0) { blinkT = 0.13; blinkIn = 2.2 + Math.random() * 2.6; }

    // ギアが上がるほど長い（ギア1：みじかいマフラー → ギア5：体の3倍の光の尾）
    var seg = (6.5 + S.gear * 1.1) * u;
    var n = Math.max(4, Math.min(T.TAIL_MAX, MAXN, Math.round((5 + S.gear * 3) * (1 - (1 - T.SINK_TAIL) * (c.mode === 'stand' ? S.sink : 0)))));
    var dir = geo.flip ? 1 : -1;
    // 付け根：マフラーは結び目（首の、なびく側）。光の尾・吹き流しは決まった点
    var off = a.noScarf || a.tilt ? 0 : 17;
    var nx = charX() + ((a.neck[0] - a.ax) * (geo.flip ? -1 : 1) + dir * off) * u, ny = charY() + (a.neck[1] - a.ay + (off ? 3 : 0)) * u * c.sy;
    while (tail.length < n) tail.push({ x: nx + dir * tail.length * seg, y: ny });
    tail.length = n;
    tail[0].x = nx; tail[0].y = ny;
    // 世界が流れたぶんは少しだけ引きずる（全部のせると、大ジャンプのたびに真下へ棒のように伸びる）
    var windX = dir * (90 + 30 * S.gear + 120 * S.cruise) * u, drag = Math.min(scrollPx, 3.2 * u), time = E.time;
    for (i = 1; i < n; i++) {
      p = tail[i]; q = tail[i - 1];
      p.x += windX * dt;
      p.y += (18 * u + Math.sin(time * (8 + S.gear) - i * 0.9) * (70 + 12 * S.gear) * u * (i / n)) * dt + drag;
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
    if (S.scene === 'play' && c.mode === 'fly' && S.gt - c.kickGt < 520 && arc.length < MAXN - 1) {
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
  // 節の列を、いまのキャラクターの尾として描く（タイトルの絵は、止めた形の節を渡す）
  function paintTail(pts, n, gear) {
    var ctx = E.ctx, u = geo.u, i, a = A(), comet = !!a.glowTail, glowy = gear >= 3 || comet;
    if (n < 2) return;
    if (glowy) {
      var gk = gear >= 5 ? 1.7 : gear >= 4 ? 1.2 : 0.85, gspr = gear >= 5 ? Art.spr.glowWarm : Art.spr.glowMe;
      // 光の玉は1つおき（重ねすぎると、ぬりつぶす面積ばかり増えて重い）
      for (i = n - 1; i >= 1; i -= 2) {
        var s = (30 - i * 22 / n) * u * gk;
        ctx.globalAlpha = (gear >= 5 ? 0.8 : 0.62) * (1 - i / n) * T.GLOW_SCALE;
        ctx.drawImage(gspr, pts[i].x - s, pts[i].y - s, s * 2, s * 2);
      }
      ctx.globalAlpha = 1;
    }
    ctx.lineJoin = 'round';
    if (comet) {
      // ながれ星・ロケット：光の尾（外がプレイヤーの色、しんが白）
      var w0 = (26 + 5 * gear) * u;
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = gear >= 5 ? '#fff0b8' : lightCol();
      ribbon(pts, n, w0, 0); ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#ffffff';
      ribbon(pts, Math.max(2, Math.round(n * 0.7)), w0 * 0.42, 0); ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }
    // マフラー・吹き流し：ふちどりつきの帯。まん中にあかるい すじ
    var wr = (a.tilt ? 9 : 11.5) * u, wt = 4.2 * u;
    ribbon(pts, n, wr, wt);
    ctx.lineWidth = 5 * u;
    ctx.strokeStyle = Art.INK;
    ctx.stroke();
    ctx.fillStyle = E.color;
    ctx.fill();
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#ffffff';
    ribbon(pts, n, wr * 0.34, wt * 0.2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ジャンプの光の弧（足場から足場へ。指 → 光の筋 → 弧、で因果がつながる）
  function drawArc() {
    var ctx = E.ctx, u = geo.u, n = arc.length, k;
    if (n < 3 || T.ARC_SEC <= 0) return;
    // 新しい点ほど太い。古い点（arc[0]）は細く消えていく
    k = clamp(1 - arc[n - 1].t / 0.25, 0, 1) * (S.gear >= 5 ? 1 : 0.8);
    if (k <= 0.02) return;
    var w = (26 + 6 * S.gear) * u;
    ctx.globalAlpha = 0.55 * k * T.GLOW_SCALE;
    ctx.fillStyle = S.gear >= 5 ? '#fff0b8' : lightCol();
    ribbon(arc, n, w * 0.15, w); ctx.fill();
    ctx.globalAlpha = 0.7 * k;
    ctx.fillStyle = '#ffffff';
    ribbon(arc, n, 0, w * 0.42); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ キャラクター

  // pose を渡すと、そのポーズで描く（タイムアタックの階段・タイトルの絵）
  function drawChara(x, yFeet, alpha, ghost, pose) {
    var ctx = E.ctx, u = geo.u, c = S.ch, a = A(), sy = ghost ? 1 : c.sy, sx = ghost ? 1 : 1 / Math.sqrt(sy), rot = 0, i;
    var name = pose || (ghost ? 'up' : poseNow()), b = (a.poses && a.poses[name]) || a.body;
    var w = b.w * u, h = b.h * u;
    if (!ghost && !pose && c.mode === 'stand' && S.scene === 'play') {
      // 雲の上で待っている間：拍に合わせて小さくはずむ（「いつでも とべる」。立ったまま固まって見せない）
      var ibp = NB.Sfx.beatPhase(), ib = ibp == null ? Math.max(0, Math.sin(E.time * 5.8)) : (1 - ibp) * (1 - ibp);
      sy *= 1 - 0.07 * ib;
      sx = 1 / Math.sqrt(sy);
    }
    if (!ghost && !pose) {
      if (a.tilt) rot = clamp(-c.vy * 0.5, -0.5, 0.5) * (geo.flip ? -1 : 1);
      else if (a.spin) rot = c.spin * c.spin * TAU * (geo.flip ? -1 : 1);
      else rot = clamp(-c.vy * 0.12, -0.14, 0.14) * (geo.flip ? -1 : 1);
      if (!a.spin) rot += 0.08 * S.cruise;          // 星にのってすべっている間は、進むほうへ少しかたむく
    }
    ctx.save();
    ctx.translate(x, yFeet);
    if (geo.flip) ctx.scale(-1, 1);
    if (a.spin && !ghost) { ctx.translate(0, -h * 0.45); ctx.rotate(rot); ctx.translate(0, h * 0.45); } else ctx.rotate(rot);
    ctx.scale(sx, sy);
    ctx.globalAlpha = alpha;
    // ロケットの火（飛んでいる間。ちらちら伸び縮みする）
    if (a.flame && !ghost && (c.mode === 'fly' || pose === 'up')) {
      var fl = Art.spr.flame, fk = 0.8 + 0.3 * Math.sin(E.time * 31) + 0.12 * S.gear;
      ctx.drawImage(fl, (a.flame[0] - a.ax) * u - fl.w * u / 2, (a.flame[1] - a.ay) * u, fl.w * u, fl.h * u * fk);
    }
    if (a.ear) {
      // 耳：上がるときは後ろへなびき、落ちるときは立つ
      for (i = 0; i < 2; i++) {
        var e = a.earAt[i];
        ctx.save();
        ctx.translate((e[0] - a.ax) * u, (e[1] - a.ay) * u);
        ctx.rotate((i ? 0.17 : -0.17) + (ghost || pose ? 0 : earA) * (i ? 1.1 : 0.9));
        ctx.drawImage(a.ear, -a.ear.w * u / 2, -a.ear.h * u * 0.9, a.ear.w * u, a.ear.h * u);
        ctx.restore();
      }
    }
    ctx.drawImage(b, -a.ax * u, -a.ay * u, w, h);
    if (!ghost && !a.noScarf && !a.tilt) {
      // 首のマフラー（結び目は、なびく側）
      var sc = Art.spr.scarf;
      ctx.drawImage(sc, (a.neck[0] - a.ax) * u - sc.w * u / 2, (a.neck[1] - a.ay) * u - sc.h * u / 2, sc.w * u, sc.h * u);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // 時間の圧をかけない問題（ふみきり星・重い問題）を考えている間：星がまわりを回りながら増えていく（力をためる絵）。
  // 1秒後・3秒後・6秒後で数も明るさも違うので、絵が止まって見えない。front=false で奥の半分、true で手前の半分を描く
  function chargeNow() {
    var c = S.ch;
    if (S.scene !== 'play' || !S.item) return 0;
    if (!((c.mode === 'stand' && S.clockStopped) || (c.mode === 'fly' && c.hover))) return 0;
    return clamp((S.gt - (S.shownGt || 0) - 500) / 6500, 0, 1);
  }
  function drawCharge(cy, front) {
    var ch = chargeNow();
    if (ch <= 0) return;
    var ctx = E.ctx, u = geo.u, time = E.time, n = 3 + Math.floor(ch * 9), i, a, sn, sp = Art.spr.starSmall, sz;
    var rx = (78 + 26 * ch) * u, ry = rx * 0.36, w = time * (1.5 + 1.6 * ch);
    if (!front) {
      ctx.globalAlpha = 0.3 + 0.55 * ch;
      var gs = (160 + 190 * ch) * u * (1 + 0.06 * Math.sin(time * 5));
      ctx.drawImage(Art.spr.glowWarm, charX() - gs / 2, cy - 52 * u - gs / 2, gs, gs);
    }
    for (i = 0; i < n; i++) {
      a = w + i * TAU / n;
      sn = Math.sin(a);
      if ((sn >= 0) !== front) continue;
      sz = (21 + 11 * ch) * u * (0.8 + 0.25 * sn);
      ctx.globalAlpha = front ? 1 : 0.75;
      ctx.drawImage(sp, charX() + Math.cos(a) * rx - sz / 2, cy - 50 * u + sn * ry - sz / 2 + Math.sin(time * 3 + i) * 3 * u, sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  // 足場に落ちるかげ：高いほど小さくうすく、着地が近づくと大きくこくなる（「そろそろ着地」が足もとで分かる）
  function drawShadow() {
    var ctx = E.ctx, c = S.ch, u = geo.u, cur = S.plats[S.plats.length - 1];
    if (!cur || c.mode !== 'fly' || c.hover || !(S.scene === 'play' || S.scene === 'pause')) return;
    var y = geo.foot - (cur.alt - S.camAlt) * geo.ppm;
    if (y > geo.h || y < 0) return;
    var near = clamp(1 - c.y / 0.34, 0, 1), rx = (22 + 40 * near) * u, ry = rx * 0.26;
    ctx.save();
    ctx.globalAlpha = 0.1 + 0.3 * near;
    ctx.fillStyle = Art.INK;
    ctx.translate(geo.cx + (cur.dx || 0) * u, y + 2 * u);
    ctx.scale(1, ry / rx);
    ctx.beginPath(); ctx.arc(0, 0, rx, 0, TAU); ctx.fill();
    ctx.restore();
  }

  NB.RenderChara = {
    init: function (env) { E = env; geo = env.geo; S = NB.Game.S; Art = NB.Art; T = NB.Tune; },
    update: update,
    reset: function () { tail.length = 0; arc.length = 0; },
    charX: charX, charY: charY, sinkOff: sinkOff,
    tailEnd: function () { return tail[tail.length - 1]; },
    chara: drawChara, tail: drawTail, paintTail: paintTail, arc: drawArc, charge: drawCharge, shadow: drawShadow,
    neckPoint: function () { var a = A(); return { x: charX() + (a.neck[0] - a.ax) * geo.u, y: charY() + (a.neck[1] - a.ay) * geo.u }; },
  };
})();
