/*
 * ほしのぼり — タイムアタックの絵（空の Canvas。本編の render.js のかわりに、タイムアタックの間だけ描く）。
 * 星空にかかる雲の階段：1問＝1段。正解のたびに1段跳びのぼり、いちばん上の星でゴール。
 * 自分のベストの回のゴーストが、となりの階段を実時間で ならんで登る（上の細い みちのり でも、どちらが前か いつも見える）。タイムは上に大きく 0.01 秒まで。
 * ロジックは drill.js（NB.Drill.D を読むだけ）。キャラクター・粒・ことばは render.js / fx.js / hud.js の部品を使う。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var TAU = Math.PI * 2;
  var R, geo, Art, Fx, Hud, T, S, tx, D;
  var time = 0;
  var v = { pos: 0, from: 0, to: 0, hopT: 1, cam: 0, sy: 1, sv: 0, crouch: 0, gpos: 0, pop: 0, goalT: -1, goT: -1, diff: null, diffT: 9, ax: null, note: null, noteT: 9, noteKind: '', runT: 0, card: false };

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function hash(a, b) { var x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); }

  // 階段の i 段目の、画面上の位置（足を置く所）
  // 立つ所：のぼる間は空のまん中。結果では、カードと重ならないよう本編と同じ側（テンキー寄り）へ寄る
  function anchorX() {
    if (!(D.state === 'end' && v.card)) return geo.left + geo.vis * 0.5;
    var r = geo.vis - 66 * geo.u, x = (geo.flip ? geo.left + geo.vis - geo.cx : geo.cx - geo.left) + 110 * geo.u;      // 記録のカードに かくれない所（空の はしから はみ出さない）
    return geo.flip ? geo.left + geo.vis - Math.min(r, x) : geo.left + Math.min(r, x);
  }
  function stepX(i) { return v.ax + (i - v.cam) * T.DRILL_STEP_DX * geo.u * (geo.flip ? -1 : 1); }
  function stepY(i) { return geo.h * 0.64 - (i - v.cam) * T.DRILL_STEP_DY * geo.u; }
  function charXY() {
    var hop = v.hopT < 1 ? Math.sin(v.hopT * Math.PI) * 34 * geo.u : 0;
    return { x: stepX(v.pos), y: stepY(v.pos) - hop };
  }

  // となりの階段（ベストの じぶん）の、いまの階段からの ずれ：すすむ向きに 直角（手前の右下）
  function laneX() { return 50 * geo.u * (geo.flip ? -1 : 1); }
  function laneY() { return 78 * geo.u; }
  // ゴーストがいま何段目にいるか（通過タイムから。段の間は、通過の直前の 0.17 秒で跳ぶ）
  function ghostPos(ms) {
    var g = D.ghost, k = 0;
    if (!g) return 0;
    while (k < g.length && g[k] <= ms) k++;
    if (k >= g.length) return g.length;
    return k + clamp((ms - (g[k] - T.DRILL_HOP_MS)) / T.DRILL_HOP_MS, 0, 1);
  }

  function frame(dt) {
    if (!geo.w) return;
    var ctx = R.ctx(), u = geo.u, w = geo.w, h = geo.h, i, now = performance.now();
    time += dt;
    R.env.time += dt;                    // キャラクターの しぐさの時計（本編の空を描いていない間も進める）
    // ---- うごき
    var axT = anchorX();
    v.ax = v.ax == null ? axT : v.ax + (axT - v.ax) * (1 - Math.exp(-dt * 7));
    if (D.state === 'run') v.runT += dt;
    v.noteT += dt;
    if (v.hopT < 1) {
      v.hopT = Math.min(1, v.hopT + dt * 1000 / T.DRILL_HOP_MS);
      var e = 1 - (1 - v.hopT) * (1 - v.hopT);
      v.pos = v.from + (v.to - v.from) * e;
      if (v.hopT >= 1) { v.sy = 0.78; v.sv = 3; }
    }
    v.cam += (v.pos - v.cam) * (1 - Math.exp(-dt * 8));
    v.sv += ((1 - 0.1 * v.crouch - v.sy) * 260 - v.sv * 15) * dt;
    v.sy = clamp(v.sy + v.sv * dt, 0.6, 1.4);
    if (v.crouch > 0 && D.judge && D.judge.count === 0) v.crouch = Math.max(0, v.crouch - dt * 6);
    v.pop = Math.max(0, v.pop - dt * 4);
    v.diffT += dt;
    var ms = NB.Drill.elapsed(now), running = D.state === 'run';
    if (running) v.gpos = ghostPos(ms);
    Fx.update(dt, 0);

    ctx.setTransform(R.dpr(), 0, 0, R.dpr(), 0, 0);
    // ---- 空（星空）と星
    ctx.globalAlpha = 1;
    // 本編の星空と同じ背景（天の川・星座つきの1まい絵。写すだけ）。作れないときは、空の色の帯だけ。
    // 長い種目（九九 ぜんぶ・わり算 36問）は、のぼるにつれて 町の空 → 雲の上 → 夕やけ → 星空 と変わる（93 秒ずっと同じ夜空だった）
    var stops = D.n >= T.DRILL_LONG ? ['town', 'cloud', 'sunset', 'stars'] : ['stars'], prog = clamp(v.pos / Math.max(1, D.n), 0, 0.999) * stops.length;
    var zi = Math.floor(prog), zt = stops[zi], nxt = stops[zi + 1], mix = nxt ? clamp((prog - zi - 0.86) / 0.14, 0, 1) : 0;
    var night = zt === 'stars' ? 1 : nxt === 'stars' ? mix : 0;
    var back = zt === 'stars' && NB.Sky && NB.Sky.night ? NB.Sky.night('stars') : null;
    if (back) ctx.drawImage(back, 0, 0, w, h);
    else ctx.drawImage(Art.sky[zt], 0, 0, 4, 256, 0, 0, w, h);
    if (mix > 0) { ctx.globalAlpha = mix; ctx.drawImage(Art.sky[nxt], 0, 0, 4, 256, 0, 0, w, h); ctx.globalAlpha = 1; }
    if (night < 1) {
      // 昼の空：雲が ゆっくり下へ流れる
      var cl = Art.spr.cloud[Art.cloudSet(zt)];
      for (i = 0; i < 9; i++) {
        var cs = cl[i % cl.length], cw = cs.w * u * (0.7 + 0.5 * hash(i, 13)), cy0 = ((hash(i, 15) + v.cam * 0.02 * (0.6 + hash(i, 17))) % 1) * (h + cw) - cw * 0.5;
        ctx.globalAlpha = 0.9 * (1 - night);
        ctx.drawImage(cs, hash(i, 19) * w - cw / 2, cy0, cw, cw * cs.h / cs.w);
      }
      ctx.globalAlpha = 1;
    }
    if (night > 0) for (i = 0; i < 40; i++) {
      var sx = (hash(i, 3) * (w + 200) - v.cam * 10 * u * (0.4 + hash(i, 9))) % (w + 40), sy = hash(i, 7) * h, ss = (2 + hash(i, 5) * 5) * u;
      if (sx < -20) sx += w + 40;
      ctx.globalAlpha = night * (0.5 + 0.5 * Math.sin(time * (1.2 + hash(i, 1) * 2.4) + i)) * (0.4 + hash(i, 2) * 0.6);
      ctx.drawImage(i % 7 === 0 ? Art.spr.spark : Art.spr.dot, sx - ss, sy - ss, ss * 2, ss * 2);
    }
    ctx.globalAlpha = 1;

    // ---- 階段（雲）。ふんだ段は明るい雲、これからの段は夜の雲。いちばん上はゴールの星
    var n = D.n, cur = Math.round(v.pos), spr, pw, ph, x, y;
    var i0 = Math.max(0, Math.floor(v.cam - 6)), i1 = Math.min(n, Math.ceil(v.cam + 7));
    if (D.ghost && D.state !== 'end') {
      spr = night > 0.5 ? Art.spr.platNight : Art.spr.platDusk; pw = spr.w * u * 0.44; ph = spr.h * u * 0.44;
      ctx.globalAlpha = 0.5;
      for (i = i0 - 1; i <= i1; i++) if (i >= 0) { x = stepX(i) + laneX(); y = stepY(i) + laneY(); if (y < h + 40 * u) ctx.drawImage(spr, x - pw / 2, y - ph * 0.3, pw, ph); }
      ctx.globalAlpha = 1;
    }
    for (i = i0; i <= i1; i++) {
      x = stepX(i); y = stepY(i);
      var done = i <= cur && (running || D.state === 'end' || i === 0);
      spr = done ? Art.spr.platCloud : night > 0.5 ? Art.spr.platNight : Art.spr.platDusk;
      // 5 段ごとの踊り場は、広い足場に小さな星がのっている
      var floor = i > 0 && i < n && i % T.DRILL_FLOOR === 0 && i < n - 3, wide = floor ? 0.78 : 0.56;
      pw = spr.w * u * wide; ph = spr.h * u * 0.56;
      ctx.globalAlpha = done ? 1 : 0.8;
      var dip = i === cur && v.hopT >= 1 ? Math.max(0, v.sv) * 0 : 0;
      ctx.drawImage(spr, x - pw / 2, y - ph * 0.3 + dip + Math.sin(time * 1.7 + i * 1.3) * 1.6 * u, pw, ph);
      if (floor && !done) {
        ctx.globalAlpha = 0.9;
        ctx.drawImage(Art.spr.starSmall, x - 13 * u, y - 40 * u + Math.sin(time * 3 + i) * 3 * u, 26 * u, 26 * u);
      }
      if (i === n) {
        // ゴールの星
        var gs = (70 + 6 * Math.sin(time * 4)) * u;
        ctx.globalAlpha = 0.8;
        ctx.drawImage(Art.spr.glowWarm, x - gs * 1.3, y - 54 * u - gs * 1.3, gs * 2.6, gs * 2.6);
        ctx.globalAlpha = 1;
        ctx.save();
        ctx.translate(x, y - 54 * u);
        ctx.rotate(Math.sin(time * 1.6) * 0.12);
        ctx.drawImage(Art.spr.star, -gs / 2, -gs / 2, gs, gs);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    // ---- ゴースト（ベストの じぶん）。となりの階段を ならんで登る
    if (D.ghost && (running || D.state === 'ready')) {
      var gp = running ? v.gpos : 0, gf = gp - Math.floor(gp), ghop = gf > 0 ? Math.sin(gf * Math.PI) * 30 * u : 0;
      var gx = stepX(gp) + laneX(), gy = stepY(gp) + laneY() - ghop;
      if (gx > geo.left - 60 * u && gx < geo.left + geo.vis + 60 * u && gy > -80 * u && gy < h + 80 * u) {
        ctx.globalAlpha = 0.4;
        ctx.drawImage(Art.spr.glow, gx - 58 * u, gy - 100 * u, 116 * u, 116 * u);
        R.chara(gx, gy, 0.62, true, ghop > 2 * u ? 'up' : 'stand');
        // 名前は、はじめの間だけ（のぼりはじめたら、ことばが重ならないように消す）
        if (!running || v.runT < 3) Hud.text(tx.drGhost, gx, gy + 34 * u, 16 * u, '#ffffff', 5 * u);
      }
    }

    // ---- キャラクター
    var c = charXY();
    S.ch.sy = v.sy; S.ch.vy = 0; S.ch.spin = 0; S.ch.crouch = v.crouch;
    if (v.crouch > 0.05) {
      ctx.globalAlpha = 0.5 * v.crouch;
      ctx.drawImage(Art.spr.glowMe, c.x - 60 * u, c.y - 100 * u, 120 * u, 120 * u);
      ctx.globalAlpha = 1;
    }
    // とんでいる間は、とび上がるポーズ
    R.chara(c.x, c.y, 1, false, v.hopT < 1 ? 'up' : null);
    R.fx();
    Hud.labels();

    // ---- タイム（大きく。0.01 秒まで）
    var cx = geo.left + geo.vis * 0.5, impact = "'KG Impact', 'KG Round', sans-serif", pop = "'KG Pop', 'KG Round', sans-serif";
    if (D.state === 'ready') {
      Hud.text(D.name, cx, 58 * u, 34 * u, '#ffffff', 8 * u, pop);
      Hud.text(tx.drReady, cx, 122 * u, (52 + 3 * Math.sin(time * 5)) * u, '#ffe066', 9 * u, pop);
    } else if (D.state !== 'end' || !v.card) {          // 結果のカード（home.js）が出たら、タイムはカードにまかせる
      // ★ 本番：解いている間は、時計を見せない（何問目かだけ。大きく）。時間は、終わってから 結果に小さく（docs/spec-final3.md 4.5）
      if (D.blind) Hud.text(Math.min(D.i + (running ? 1 : 0), n) + ' / ' + n, cx, 78 * u, (56 + 8 * v.pop) * u, running ? '#ffffff' : '#ffe066', 9 * u, impact);
      else {
      var str = tx.drSec(ms), ts = (60 + 10 * v.pop) * u;
      Hud.text(str, cx - 14 * u, 66 * u, ts, D.state === 'end' ? '#ffe066' : '#ffffff', 9 * u, impact);
      ctx.font = Math.round(ts) + 'px ' + impact;
      var tw = ctx.measureText(str).width;
      Hud.text(tx.drUnit, cx - 14 * u + tw / 2 + 8 * u, 76 * u, 22 * u, '#ffffff', 6 * u, null, 'left');
      // 何問目か
      if (running) { Hud.text(Math.min(D.i + 1, n) + ' / ' + n, cx - (D.target ? 70 * u : 0), 118 * u, 24 * u, 'rgba(255,255,255,0.9)', 6 * u); race(ctx, cx, 152 * u, ms, n); }
      else Hud.text(n + ' / ' + n, cx, 118 * u, 28 * u, '#ffe066', 6.5 * u);          // ゴール：ぜんぶ やりきった
      }
    }
    // つぎのメダルのタイム（目標。メダルの色の丸と秒数）
    if (D.target && D.state !== 'end') {
      var ty = D.state === 'ready' ? 172 * u : 118 * u, label = tx.drSec(D.target.at), lw, tx0 = cx;
      if (running) cx += 74 * u;
      ctx.font = Math.round(20 * u) + "px 'KG Round', sans-serif";
      lw = ctx.measureText(label).width;
      ctx.globalAlpha = running && ms > D.target.at ? 0.35 : 1;
      if (D.target.kind === 'self') ctx.drawImage(Art.spr.starSmall, cx - lw / 2 - 25 * u, ty - 13 * u, 26 * u, 26 * u);
      else Hud.medalDot(cx - lw / 2 - 12 * u, ty, 10 * u, D.target.kind);
      Hud.text(label, cx + 8 * u, ty + 1 * u, 20 * u, '#ffffff', 5 * u);
      ctx.globalAlpha = 1;
      cx = tx0;
    }
    // ベストとの差（1段ごと。先なら明るい緑、後ろなら白。赤は使わない）
    if (v.diff != null && v.diffT < 1.1 && running) {
      var ahead = v.diff <= 0, a = v.diffT > 0.8 ? (1.1 - v.diffT) / 0.3 : 1, sc = v.diffT < 0.1 ? 0.6 + 4 * v.diffT : 1;
      ctx.globalAlpha = a;
      Hud.text((ahead ? '\u2212' : '+') + tx.drSec(Math.abs(v.diff)), stepX(v.to) - (geo.flip ? -1 : 1) * 118 * u, stepY(v.to) - 74 * u - v.diffT * 16 * u, 30 * u * sc, ahead ? '#9dffd0' : '#ffffff', 6.5 * u, impact);
      ctx.globalAlpha = 1;
    }
    // 「ドン！」「ゴール！」
    if (v.goT >= 0 && (v.goT += dt) < 0.8) {
      ctx.globalAlpha = v.goT > 0.55 ? (0.8 - v.goT) / 0.25 : 1;
      Hud.text(tx.drGo, cx, h * 0.36, (70 + 60 * Math.min(1, v.goT * 6)) * u * (v.goT < 0.16 ? 0.7 + 1.9 * v.goT : 1), '#ffe066', 10 * u, pop);
      ctx.globalAlpha = 1;
    }
    // のぼる間のひとこと（はんぶん！・あと3もん・ベストを ぬいた！）
    if (v.note && v.noteT < 1.2 && running) {
      ctx.globalAlpha = v.noteT > 0.9 ? (1.2 - v.noteT) / 0.3 : 1;
      Hud.text(v.note, cx, 204 * u, 34 * u * (v.noteT < 0.1 ? 0.6 + 4 * v.noteT : 1), v.noteKind === 'pass' ? '#bfffd9' : '#ffe066', 7 * u, pop);
      ctx.globalAlpha = 1;
    }
    // ゴールの瞬間を見せてから（T.DRILL_CARD_MS）、結果のカードを出す
    if (v.goalT >= 0 && D.state === 'end') {
      v.goalT += dt;
      if (!v.card) {
        Hud.text(tx.drGoal, cx, h * 0.34, 78 * u * (v.goalT < 0.12 ? 0.6 + 3.3 * v.goalT : 1), '#ffe066', 11 * u, pop);
        if (v.goalT * 1000 >= T.DRILL_CARD_MS && D.result) { v.card = true; if (D.blind) { NB.Home.honbanEnd(D.result); document.getElementById('app').setAttribute('data-drill', 'end'); } else NB.Home.drillEnd(D.result); }
      }
    }
    geo.charX = c.x;
    geo.charY = c.y - 40 * u;
  }

  function C3(m) { return NB.Collect.medalRank(m) >= 3; }              // 金・虹・極
  // みちのり：スタートからゴールの星まで。いまの じぶん・ベストの じぶん・つぎのメダルの はやさ が、どこにいるか
  function race(ctx, cx, y, ms, n) {
    var u = geo.u, w = Math.min(geo.vis - 130 * u, 400 * u), x0 = cx - w / 2, d = geo.flip ? -1 : 1, i, x;
    function at(k) { return cx - d * w / 2 + d * w * clamp(k / n, 0, 1); }
    ctx.lineCap = 'round';
    ctx.strokeStyle = Art.INK; ctx.lineWidth = 13 * u; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + w, y); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 7 * u; ctx.stroke();
    ctx.strokeStyle = '#ffe066'; ctx.beginPath(); ctx.moveTo(at(0), y); ctx.lineTo(at(v.pos), y); ctx.stroke();
    ctx.fillStyle = 'rgba(39,51,110,0.55)';
    for (i = T.DRILL_FLOOR; i < n; i += T.DRILL_FLOOR) ctx.fillRect(at(i) - 1 * u, y - 4 * u, 2 * u, 8 * u);
    ctx.drawImage(Art.spr.star, at(n) - 15 * u, y - 16 * u, 30 * u, 30 * u);
    if (D.target && D.target.kind !== 'self') Hud.medalDot(at(n * ms / D.target.at), y + 1 * u, 7 * u, D.target.kind);
    if (D.ghost) { x = at(v.gpos); ctx.drawImage(Art.spr.ghost, x - 12 * u, y - 14 * u, 24 * u, 26 * u); }
    x = at(v.pos);
    ctx.fillStyle = Art.INK; ctx.beginPath(); ctx.arc(x, y, 12.5 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = R.env.color; ctx.beginPath(); ctx.arc(x, y, 9.5 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.arc(x - 3 * u, y - 3.4 * u, 2.8 * u, 0, TAU); ctx.fill();
  }

  NB.DrillView = {
    init: function (o) {
      R = NB.Render; geo = R.geo; Art = NB.Art; Fx = NB.Fx; Hud = NB.Hud; T = NB.Tune; S = NB.Game.S; tx = o.tx; D = NB.Drill.D;
    },
    frame: frame,
    // 「よーい」にもどす
    reset: function () {
      v.pos = v.from = v.to = 0; v.hopT = 1; v.cam = 0; v.sy = 1; v.sv = 0; v.crouch = 0; v.gpos = 0; v.goalT = -1; v.goT = -1; v.diff = null; v.diffT = 9; v.note = null; v.runT = 0; v.card = false;
      Fx.clear();
      document.getElementById('app').setAttribute('data-drill', 'ready');
      document.getElementById('balloon').textContent = D.blind ? tx.hbTip : tx.drStart;
    },
    go: function () {
      v.goT = 0;
      v.pop = 1;
      Fx.clear();
      var c = charXY();
      Fx.ring(c.x, c.y, { r0: 20, r1: 200, life: 0.5, w: 9, color: '255,236,150', squash: 0.4, world: false });
      document.getElementById('app').setAttribute('data-drill', 'run');
    },
    // やめた：待機・結果の画面の吹き出しが、かくれたままにならないように印を外す
    clear: function () { document.getElementById('app').removeAttribute('data-drill'); },
    crouch: function (n) { v.crouch = Math.min(1, n / 3); },
    note: function (text, kind) { v.note = text; v.noteKind = kind; v.noteT = 0; },
    // 1段のぼった。diff＝ベストの回との差（ms。なければ null）。速いほど星が大きく多い。floor＝5 段ごとの踊り場（色の輪がひろがる）
    step: function (i, diff, clean, rank, floor) {
      var u = geo.u, c = charXY();
      v.from = v.pos; v.to = i; v.hopT = 0;
      v.sy = 0.66; v.sv = 11; v.crouch = 0; v.pop = 0.6;
      v.diff = diff; v.diffT = 0;
      Fx.ring(c.x, c.y + 4 * u, { r0: 20, r1: 96, life: 0.32, w: 7, squash: 0.36, world: false });
      var q = !clean ? 0 : rank === 'S' ? 3 : rank === 'A' ? 2 : 1;
      if (floor) {
        var col = ['255,236,150', '160,240,255', '255,190,225', '190,255,210'][(i / T.DRILL_FLOOR) % 4 | 0];
        Fx.ring(c.x, c.y - 20 * u, { r0: 30, r1: 300, life: 0.7, w: 12, color: col, squash: 0.5, world: false });
        Fx.wave(col);
        Fx.burst(c.x, c.y - 30 * u, { n: 16, speed: 420 * u, life: 0.9, size: 15, spr: 'star', g: 500 * u, spin: 8, spread: TAU, world: false });
      }
      Fx.burst(c.x, c.y - 10 * u, { n: [4, 6, 10, 15][q], speed: (240 + 60 * q) * u, life: 0.5, size: [11, 11, 13, 16][q], spr: clean ? 'star' : 'dot', g: 600 * u, spin: 8, dir: -Math.PI / 2, spread: 2.2, world: false });
      Fx.burst(c.x, c.y - 20 * u, { n: 8, speed: 240 * u, life: 0.45, size: 12, spr: 'dotMe', g: 500 * u, dir: Math.PI / 2, spread: 1.5, world: false });
    },
    goal: function () {
      var u = geo.u, x = stepX(D.n), y = stepY(D.n) - 54 * u;
      v.goalT = 0;
      v.card = false;
      v.pop = 1;
      NB.RenderChara.joy(0.1);
      if (D.result && D.result.newMedal && C3(D.result.medal)) { Fx.wave('255,190,230'); Fx.wave('190,240,255', 0.25); Fx.wave('255,236,150', 0.5); for (var i = 0; i < 4; i++) Fx.burst(geo.left + geo.vis * (0.14 + 0.24 * i), geo.h * 0.26, { n: 18, speed: 480 * u, life: 1.6, size: 18, spr: 'star', g: 300 * u, spin: 7, spread: TAU, world: false }); }
      Fx.flashSky(0.5, '255,244,200');
      Fx.burst(x, y, { n: 44, speed: 480 * u, life: 1.5, size: 16, spr: 'star', g: 300 * u, spin: 6, spread: TAU, world: false });
      Fx.ring(x, y, { r0: 30, r1: 320, life: 0.9, w: 12, color: '255,236,150', squash: 0.6, world: false });
      document.getElementById('app').setAttribute('data-drill', 'goal');
    },
    // 結果のカードと、次の「よーい」の式が出た（drill.js から）
    card: function () {
      document.getElementById('app').setAttribute('data-drill', 'end');
      document.getElementById('balloon').textContent = tx.drAgain;
    },
    charPoint: function () { var c = charXY(); return { x: geo.ox + c.x, y: geo.oy + c.y - 40 * geo.u }; },
  };
})();
