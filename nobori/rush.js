/*
 * ほしのぼり — ジャンプの大きさを見せる絵（docs/spec-final3.md 4.3）と、記録をこえた瞬間。render.js の frame() から呼ばれる。数字・入力には関係しない。
 * 大きさは flight.js の S.fl（pw ＝ 0〜1.5、tier ＝ 0〜4）。段が上がるほど、絵に新しいものが足される：
 *   0 ぴょん    雲を1つ こえるだけ。風も残像も無い
 *   1 びゅん    通りすぎた雲が 左右にわれる・残像1つ・風の線
 *   2 ずばっ    ＋ ため・ふみきりの輪・手前を流れる雲・残像2つ
 *   3 ごおっ    ＋ 画面が ぐっと寄ってから とび出す・残像3つ・手前の雲がふえる
 *   4 どーん    ＋ 雲のかべ（雲の無い空では 光の輪）を つきぬける
 *
 *   NB.Rush.update(dt, scrollPx) / start(o)（正解の瞬間）/ pass(k)（足場 k を通りすぎた）/ split(k) → { e, side } | null / zoom() / back()（キャラクターの うしろ）/ front()（手前）/ record(m) / gold()（記録をこえた光の こさ 0〜1）/ reset()
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var TAU = Math.PI * 2;
  var R, geo, Art, T, S, Fx, RC, Sky, F, E;
  var fg = [];                   // 手前を流れる雲 { x, y, s, i, a }
  var hole = {};                 // 通りすぎた足場 k → { t, pw, side }
  var last = null, walls = {};   // さいごに とび出した S.fl・雲のかべの絵（雲の色ごとに1まい）
  var rec = null;                // 記録をこえた { t }
  var punch = 0, goldSky = null;

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function u() { return geo.u; }

  // 手前に出す雲は、足場と同じ すきとおらない雲（遠くの雲は うすい色が重なって、近くで大きく見せると 安っぽい）
  var SOLID = { day: 'platCloud', dusk: 'platDusk', night: 'platNight', candy: 'platCandy', leaf: 'platCloud' };
  function puffy(tint) { return Art.spr[tint === 'candy' ? 'platCloud' : SOLID[tint]] || Art.spr.platCloud; }
  // 雲のかべ：雲を3段に ならべた帯（はば 960 × 高さ 380。雲の色ごとに1まいだけ作る）
  function wall(tint) {
    if (walls[tint]) return walls[tint];
    var q = puffy(tint), c = document.createElement('canvas'), g, i, j, w, h, row = [[0.22, 300, 0], [0.46, 330, 110], [0.71, 350, 30]];      // 上の段から描いて、平らな底を 下の段の もくもくで かくす
    c.width = 1200; c.height = 475; c.w = 960; c.h = 380;
    g = c.getContext('2d'); g.scale(1.25, 1.25);
    for (j = 0; j < 3; j++) for (i = -1; i < 6; i++) { w = row[j][1] * (0.92 + 0.2 * ((i * 7 + j * 3 + 21) % 5) / 5); h = w * q.h / q.w; g.drawImage(q, i * 215 + row[j][2] - w / 2, 380 * row[j][0] - h / 2 + ((i + j) % 2 ? 10 : -8), w, h); }
    return (walls[tint] = c);
  }

  // 正解の瞬間：手前の雲を上に ならべておく（とび出してから 流れてくる）
  function start(o) {
    var tr = o.tier, n = tr < 2 ? 0 : tr === 2 ? 3 : tr === 3 ? 5 : 8, i, far = o.hop * T.STEP_PX * u() * 1.7, s, room;
    if (!Sky.look().cloud) n = Math.ceil(n / 2);
    for (i = 0; i < n; i++) {
      s = (120 + 90 * Math.random()) * u();
      room = far - geo.h - s * 1.6;                        // 止まるまでに、下へ ぬけきる分だけ
      if (room < 0) continue;
      fg.push({ x: geo.left + geo.vis * (i % 2 ? 0.86 + 0.2 * Math.random() : -0.04 + 0.26 * Math.random()), y: -s - room * (i + Math.random()) / n, s: s, i: i, a: 0.92 });
    }
    if (fg.length > 14) fg.splice(0, fg.length - 14);
  }
  // とび出した瞬間（ためが終わった）：けむりと輪は、ここで
  function release(f) {
    var x = RC.charX(), y = geo.foot - (S.lastK * T.STEP_PX - S.camPx) * u(), k = u(), pw = Math.min(1.2, f.pw), i, pf = R.puffName();
    if (f.end || f.tier < 1) return;
    NB.Fx.burst(x, y + 6 * k, { n: Math.round(3 + 6 * pw), speed: (220 + 380 * pw) * k, life: 0.4 + 0.3 * pw, size: 18 + 20 * pw, spr: pf, g: 90 * k, dir: Math.PI / 2, spread: 2.6, alpha: 0.95, grow: true, jitter: 30 });
    for (i = 0; i < Math.min(3, f.tier); i++) Fx.ring(x, y - (30 + 70 * i) * k, { r0: 14, r1: (70 + 130 * pw) * (1 - 0.2 * i), life: 0.3 + 0.14 * pw + 0.05 * i, w: 5 + 8 * pw, squash: 0.3 });      // ふみきりの輪（音のかべを やぶるような）
  }
  // 待機・結果の間に、この回で使う大きな絵を 1フレームに1まいずつ 用意しておく（はじめての大ジャンプで 0.1 秒 止まらないように）
  var warmed = null;
  function warm() {
    var w = S.way, k, l;
    if (!w || warmed === w.id) return;
    for (k in w.looks) { l = w.looks[k].cloud; if (l && !walls[l]) { wall(l); return; } }
    if (!goldSky) { makeGold(); return; }
    if (R.warmRival()) return;
    warmed = w.id;
  }
  function update(dt, scroll) {
    var i, c, f = S.fl, a = F.air(), k, zt;
    if (S.scene === 'ready' || (S.scene === 'result' && !(S.ending > 0))) warm();
    for (k in hole) { hole[k].t += dt; if (hole[k].t > 1.6) delete hole[k]; }
    for (i = fg.length - 1; i >= 0; i--) {
      c = fg[i]; c.y += scroll * 1.7 + 30 * u() * dt;
      if (c.y > geo.h + c.s) { fg.splice(i, 1); continue; }
      if (Math.abs(a.v) < 260 && c.y > -c.s) { c.a -= dt * 2.2; if (c.a <= 0) fg.splice(i, 1); }      // 止まりかけたら うすくなって消える（手前に のこらない）
    }
    if (f && f.go && f !== last) { last = f; if (S.scene === 'play') release(f); }
    // 雲のかべを つきぬけた
    if (f && f.wall && !f.hit && f.go && S.camPx + (geo.foot - RC.charY()) / u() + 40 >= f.wall) { f.hit = true; pierce(f); }
    zt = f && f.tier >= 3 && !f.end ? a.tame : 0;
    punch += (zt - punch) * (1 - Math.exp(-dt * (zt > punch ? 30 : 14)));
    if (rec && (rec.t += dt) > 1.6) rec = null;
  }
  function pierce(f) {
    var k = u(), x = RC.charX(), y = RC.charY() - 50 * k, cl = Sky.look().cloud;
    if (f.first) Fx.flashSky(0.75, '255,255,255');         // （大ジャンプでは、正解の瞬間の光が まだ残っているので 重ねない）
    if (cl) { Fx.burst(x, y, { n: 9, speed: 520 * k, life: 0.75, size: 42, spr: R.puffName(), g: 200 * k, spread: TAU, alpha: 0.95, grow: true, jitter: 60 }); Fx.burst(x, y, { n: 7, speed: 640 * k, life: 0.7, size: 15, spr: 'spark', g: 200 * k, spread: TAU }); }
    else Fx.burst(x, y, { n: 14, speed: 560 * k, life: 0.8, size: 16, spr: 'star', g: 200 * k, spin: 7, spread: TAU });
    Fx.ring(x, y, { r0: 30, r1: 330, life: 0.5, w: 13, squash: 0.36 });
    if (NB.Sfx.pierce) NB.Sfx.pierce(!!cl, !!f.first);
    NB.Game._.ev('pierce', { first: !!f.first });
  }

  // うしろ：残像（1まい絵を うすく重ねるだけ。動く部品までは描かない）
  function back(cx, cy) {
    var f = S.fl, a = F.air(), n, i, al, gap;
    if (!f || f.end || !f.go || S.scene !== 'play') return;
    n = [0, 1, 2, 3, 3][f.tier]; al = clamp((a.v - 1050) / 1700, 0, 1);
    if (!n || al < 0.03) return;
    gap = 26 + 0.012 * a.v;
    for (i = n; i >= 1; i--) RC.echo(cx, cy + i * gap * u(), al * 0.5 * (1 - i / (n + 1.2)));
  }
  // 雲の無い空：光の輪（奥の半分は キャラクターの うしろ）
  function gate(ctx, y, near) {
    var k = u(), t = E.time, rx = 190 * k, ry = 46 * k, x = RC.charX(), i;
    if (y < -80 * k || y > geo.h + 80 * k) return;
    ctx.save(); ctx.translate(x, y); ctx.lineCap = 'round';
    [['rgba(120,220,255,0.55)', 26], ['#fff3b0', 11], ['#ffffff', 4]].forEach(function (q) { ctx.strokeStyle = q[0]; ctx.lineWidth = q[1] * k; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, near ? 0.02 : Math.PI, near ? Math.PI : TAU); ctx.stroke(); });
    for (i = 0; i < 6; i++) { var an = t * 1.4 + i * TAU / 6, s = 15 * k; if ((Math.sin(an) >= 0) !== near) continue; ctx.drawImage(Art.spr.starSmall, Math.cos(an) * rx - s, Math.sin(an) * ry - s, s * 2, s * 2); }
    ctx.restore();
  }
  function wallY(f) { return geo.foot - (f.wall - S.camPx) * u(); }
  function gateBack(ctx) { var f = S.fl; if (f && f.wall && !f.end && S.scene === 'play' && !Sky.look().cloud) gate(ctx, wallY(f), false); }

  // 手前：雲のかべ・流れる雲
  function front(ctx) {
    var f = S.fl, i, c, l = Sky.look(), set, q, w, h, y;
    if (S.scene !== 'play' && S.scene !== 'pause') { fg.length = 0; return; }
    if (f && f.wall && !f.end) {
      y = wallY(f);
      if (!l.cloud) gate(ctx, y, true);
      else {
        q = wall(l.cloud); w = geo.vis * 1.16; h = w * q.h / q.w * (f.first ? 1.5 : 1.1);
        if (y > -h && y < geo.h + h) { ctx.globalAlpha = f.hit ? 0.9 : 1; ctx.drawImage(q, geo.left - geo.vis * 0.08, y - h / 2, w, h); ctx.globalAlpha = 1; }
      }
    }
    if (!fg.length) return;
    set = l.cloud ? puffy(l.cloud) : null;
    for (i = 0; i < fg.length; i++) {
      c = fg[i];
      if (c.y < -c.s || c.a <= 0) continue;
      ctx.globalAlpha = c.a;
      if (set) { w = c.s * 2.1; h = w * set.h / set.w; ctx.drawImage(set, c.x - w / 2, c.y - h / 2, w, h); }
      else { q = Art.spr.meteor; ctx.globalAlpha = c.a * 0.8; ctx.drawImage(q, c.x - 9 * u(), c.y - c.s * 1.6, 18 * u(), c.s * 2.4); }
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ 記録をこえた：1秒、空ぜんたいが金色になる（式は出したまま）
  //   ふっと入って 0.7秒 つづき、さいごは 金色の空が下へ流れて ぬける（うすくして消すと、夜の空と まざって にごる）
  var IN = 0.09, HOLD = 0.72, OUT = 0.42;
  function gold() { return !rec ? 0 : rec.t < IN ? rec.t / IN : rec.t < HOLD ? 1 : clamp(1 - (rec.t - HOLD) / OUT, 0, 1); }
  function makeGold() { var g, r; goldSky = document.createElement('canvas'); goldSky.width = goldSky.height = 128; g = goldSky.getContext('2d'); r = g.createRadialGradient(64, 64, 4, 64, 64, 64); r.addColorStop(0, '#fffdf0'); r.addColorStop(0.28, '#ffeb8f'); r.addColorStop(0.62, '#ffc02e'); r.addColorStop(1, '#ff8f1f'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }
  function drawGold(ctx, cx, cy) {
    var a = gold(), k = u(), r, i, t, off;
    if (a <= 0) return;
    t = rec.t;
    off = t > HOLD ? (geo.h * 1.25) * Math.pow(1 - a, 1.6) - geo.h * 0.12 : -geo.h;
    if (!goldSky) makeGold();
    ctx.save();
    ctx.beginPath(); ctx.rect(0, Math.max(0, off), geo.w, geo.h); ctx.clip();
    ctx.globalAlpha = t < IN ? a : 1; r = geo.h * 1.25; ctx.drawImage(goldSky, cx - r, cy - 60 * k - r, r * 2, r * 2);
    ctx.translate(cx, cy - 60 * k); ctx.rotate(t * 0.6);
    ctx.fillStyle = '#fffbe0'; ctx.globalAlpha = 0.5 * (t < IN ? a : 1); ctx.beginPath();
    for (i = 0; i < 14; i++) { r = i * TAU / 14; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(r - 0.075) * geo.h * 1.4, Math.sin(r - 0.075) * geo.h * 1.4); ctx.lineTo(Math.cos(r + 0.075) * geo.h * 1.4, Math.sin(r + 0.075) * geo.h * 1.4); }
    ctx.fill();
    ctx.restore();
    if (off > -80 * k) { ctx.globalAlpha = 1; r = 130 * k; ctx.drawImage(Art.spr.wave, 0, 0, Art.spr.wave.width, Art.spr.wave.height, 0, off - r / 2, geo.w, r); }      // ぬけていく さかいめ：明るい光の帯
  }
  // 切れたロープが、左右へ はじけとぶ
  function drawRope(ctx) {
    if (!rec || rec.t > 0.8) return;
    var k = u(), t = rec.t, i, d, x, y, cx = RC.charX();
    ctx.lineCap = 'round'; ctx.globalAlpha = clamp((0.8 - t) / 0.3, 0, 1);
    for (i = 0; i < 2; i++) {
      d = i ? 1 : -1; x = cx + d * (24 + 200 * t) * k; y = rec.y + (S.camPx - rec.px) * k * 0.4 + 520 * k * t * t;
      [['rgba(120,70,0,0.55)', 9], ['#ffd84a', 5]].forEach(function (q) { ctx.strokeStyle = q[0]; ctx.lineWidth = q[1] * k; ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + d * 60 * k, y - (70 - 160 * t) * k, x + d * 130 * k, y + 60 * k * Math.sin(t * 16), x + d * 230 * k, y + 90 * t * k); ctx.stroke(); });
    }
    ctx.globalAlpha = 1;
  }

  NB.Rush = {
    init: function (env) { E = env; R = NB.Render; geo = R.geo; Art = NB.Art; T = NB.Tune; S = NB.Game.S; Fx = NB.Fx; RC = NB.RenderChara; Sky = NB.Sky; F = NB.Flight; },
    update: update, start: start, back: back, front: front, gateBack: gateBack, gold: gold, drawGold: drawGold, drawRope: drawRope,
    zoom: function () { return 1 + 0.05 * punch; },
    pass: function (k) { hole[k] = { t: 0, pw: S.fl ? S.fl.pw : 0, side: k % 2 ? 1 : -1, tier: S.fl ? S.fl.tier : 0 }; },
    split: function (k) { return hole[k] || null; },
    record: function () {
      var k = u(), i, x = RC.charX(), y = RC.charY() - 50 * k;
      rec = { t: 0, y: y, px: S.camPx };
      Fx.flashSky(0.9, '255,250,220');
      Fx.burst(x, y, { n: 40, speed: 760 * k, life: 1.25, size: 19, spr: 'star', g: 420 * k, spin: 8, spread: TAU, world: false });
      for (i = 0; i < 3; i++) Fx.ring(x, y, { r0: 40, r1: 330 + 190 * i, life: 0.6 + 0.16 * i, w: 18, color: ['255,255,255', '255,236,150', '255,190,120'][i], squash: 0.95, world: false });
      for (i = 0; i < 2; i++) Fx.burst(geo.left + geo.vis * (i ? 0.8 : 0.16), geo.h * 0.34, { n: 14, speed: 460 * k, life: 1.2, size: 17, spr: 'star', g: 320 * k, spin: 7, spread: TAU, world: false });
    },
    reset: function () { fg.length = 0; hole = {}; last = null; rec = null; punch = 0; },
  };
})();
