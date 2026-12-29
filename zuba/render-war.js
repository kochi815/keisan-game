/*
 * ズバッと！ほしがえし — たたかいの張りを かく（はた3本・来るぞの赤い輪・つばぜり合い・がんこもの・れんぞくの光・夜の見回り）
 * 状態は ZB.Field を読むだけ（決まりは war.js）。毎フレームは drawImage と少しの線だけ。render.js の R.draw から、下の順で呼ばれる：
 *   R.warSky（空のすぐ前）→ R.warBack（群れより先：奥の はた・主人公のうしろの光）→ R.warFront（群れのあと：手前の はた・がんこもの・火花・赤い輪・夜の暗さ）
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Tune = ZB.Tune, Art = ZB.Art, F = ZB.Field, R = ZB.Render, Fx = ZB.Fx, INK = ZB.Ink;
  var RED = '#ff3b2f';

  function ease(k) { return k * k * (3 - 2 * k); }

  // ------------------------------------------------------------ はた：主人公の前の線に3本。たおされると 右へ たおれて、地面に のこる
  function pole(ctx, p, t, u, W) {
    var s = F.sc(p.z) * u, x = p.x * W, y = F.gy(p.z), h = 176 * s, a, k, i, seg = 6, fw = 62 * s, fh = 78 * s, top = -h, wv, c = Art.color, shake = 0;
    if (p.up) { k = Math.min(1, p.t / 0.45); a = p.t < 0.45 ? 1.4 * (1 - ease(k)) - 0.2 * Math.sin(k * 3.14) : 0; }
    else { k = Math.min(1, p.t / 0.42); a = 1.42 * k * k + (p.t > 0.42 && p.t < 0.7 ? -0.12 * Math.sin((p.t - 0.42) / 0.28 * 3.14) : 0); }
    var last = p.up && F.pinchA > 0.02 && p === F.lastPole(), lit = last ? F.pinchA : 0;
    if (p.up && F.threatA > 0.1 && F.th && F.th.kind !== 'boss' && !F.th.wait) shake = Math.sin(t * 40 + p.z * 9) * 0.02 * F.threatA;      // 敵が せまると ふるえる
    k = Math.max(F.stepA, F.lureOn ? 0.8 : 0);
    if (p.up && k > 0.05) shake += Math.sin(t * 27 + p.z * 7) * 0.022 * k;                                      // 敵が あと1歩の所：かたかた ふるえる
    if (p.up && F.stepT > 0) shake += Math.sin(t * 15 + p.z * 5) * 0.2 * Math.min(1, F.stepT);                 // いま 1歩 来た：大きく ぐらり、ぐらり（字のかわりに）
    if (p.up && F.riskA > 0.05 && p === F.nextPole()) a += 0.62 * F.riskA + Math.sin(t * 21) * 0.03 * F.riskA;              // かたむいた：自分で直せば もどる
    if (lit) { h *= 1 + 0.22 * lit; top = -h; fw *= 1 + 0.26 * lit; fh *= 1 + 0.26 * lit; shake *= 0.6; }                    // さいごの1本は 大きく・金色
    if (lit) {
      k = 0.5 + 0.5 * Math.sin(t * 4.6);
      ctx.globalAlpha = lit * (0.75 + 0.2 * k); Art.put(ctx, Art.glow, x + 16 * s, y - h * 0.72, s * (4.6 + 0.6 * k));
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(22,24,72,0.28)'; ctx.beginPath(); ctx.ellipse(0, 0, 13 * s, 3.4 * s, 0, 0, 6.283); ctx.fill();
    ctx.rotate(a + shake);
    if (!p.up) ctx.globalAlpha = 0.78;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = 10 * s; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, top); ctx.stroke();
    ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 4.6 * s; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2 * s, top + 6 * s);                    // 布は うしろ（右）へ なびく
    for (i = 0; i <= seg; i++) { wv = Math.sin(t * (4.6 + F.gust * 5) - i * 1.0 + p.z * 5) * (1.5 + i * 1.1) * s * (p.up ? 1 : 0.25); ctx.lineTo(2 * s + fw * i / seg, top + 6 * s + wv); }
    for (i = seg; i >= 0; i--) { wv = Math.sin(t * (4.6 + F.gust * 5) - i * 1.0 + p.z * 5) * (1.5 + i * 1.1) * s * (p.up ? 1 : 0.25); ctx.lineTo(2 * s + fw * i / seg - (i === seg ? 12 * s : 0), top + fh + wv); }
    ctx.closePath();
    ctx.strokeStyle = INK; ctx.lineWidth = 6.4 * s; ctx.stroke();
    ctx.fillStyle = p.up ? c.main : '#8a90b4'; ctx.fill();
    if (lit) { ctx.globalAlpha = lit; ctx.fillStyle = '#ffb52e'; ctx.fill(); ctx.globalAlpha = p.up ? 1 : 0.78; }
    ctx.fillStyle = p.up ? '#ffffff' : '#c2c6da'; ctx.fillRect(3 * s, top + 13 * s, fw * 0.8, 6 * s);
    Art.put(ctx, Art.star, 2 * s + fw * 0.46, top + fh * 0.6, 34 * s / 48);
    ctx.fillStyle = '#ffc93c'; ctx.strokeStyle = INK; ctx.lineWidth = 4 * s; ctx.beginPath(); ctx.arc(0, top - 2 * s, 6 * s, 0, 6.283); ctx.stroke(); ctx.fill();
    ctx.restore();
  }
  // 灯（とうろう）：ともると 金色。n 個ならべる
  R.lamp = function (ctx, x, y, r, on, pop) {
    var k = 1 + 0.55 * pop;
    if (on) { ctx.globalAlpha *= 1; Art.put(ctx, Art.glow, x, y, r / 9 * (0.9 + pop)); }
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x, y, r * 1.28 * k, 0, 6.283); ctx.fill();
    ctx.fillStyle = on ? '#ffcf3a' : '#565c9a'; ctx.beginPath(); ctx.arc(x, y, r * k, 0, 6.283); ctx.fill();
    if (on) Art.put(ctx, Art.star, x, y, r * 1.55 * k / 48); else { ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.35, r * 0.34, 0, 6.283); ctx.fill(); }
  };

  // ------------------------------------------------------------ のこり1本・さいごの しょうぶ：空が 深い藍に沈んで、星が大きく またたく。はたの所だけ 金の光の柱（赤は使わない：赤は「来るぞ」だけ）
  var veil = null;
  R.warPinch = function (ctx, t, u, W, H) {
    var a = F.pinchA, p, x, k, i;
    if (a < 0.02) return;
    if (!veil) veil = Art.tools.sprite(8, 128, 0, 0, function (g) { var q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, 'rgba(10,12,58,0.94)'); q.addColorStop(0.5, 'rgba(30,26,104,0.86)'); q.addColorStop(0.86, 'rgba(92,52,140,0.62)'); q.addColorStop(1, 'rgba(255,176,86,0.34)'); g.fillStyle = q; g.fillRect(0, 0, 8, 128); }, 1);
    ctx.globalAlpha = a; ctx.drawImage(veil.c, -20, -20, W + 40, F.hz + 24);
    for (i = 0; i < 12; i++) { k = 0.5 + 0.5 * Math.sin(t * (1.6 + 0.2 * (i % 4)) + i * 1.9); ctx.globalAlpha = a * (0.35 + 0.65 * k); Art.put(ctx, Art.spark, W * ((i * 0.381) % 1), F.hz * (0.06 + 0.62 * ((i * 0.617) % 1)), u * (0.5 + 0.7 * k)); }
    p = F.lastPole();
    if (p) {                                       // はたから 空へ のぼる光
      x = p.x * W + 14 * u;
      for (i = 0; i < 3; i++) { k = [92, 54, 22][i] * u * (1 + 0.06 * Math.sin(t * 3 + i)); ctx.globalAlpha = a * [0.13, 0.17, 0.26][i]; ctx.fillStyle = '#ffe28a'; ctx.beginPath(); ctx.moveTo(x - k * 0.4, F.gy(p.z)); ctx.lineTo(x - k * 1.3, -20); ctx.lineTo(x + k * 1.3, -20); ctx.lineTo(x + k * 0.4, F.gy(p.z)); ctx.closePath(); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  };
  // 地面にも うすく藍をかける（主人公と はたの まわりは 明るいまま）
  var floor = null;
  function warFloor(ctx, u, W, H) {
    var a = F.pinchA;
    if (a < 0.02) return;
    if (!floor) floor = Art.tools.sprite(256, 128, 0, 0, function (g) { var q = g.createRadialGradient(208, 56, 18, 208, 56, 210); q.addColorStop(0, 'rgba(255,214,120,0.16)'); q.addColorStop(0.3, 'rgba(30,26,104,0)'); q.addColorStop(1, 'rgba(16,16,76,0.6)'); g.fillStyle = q; g.fillRect(0, 0, 256, 128); }, 1);
    ctx.globalAlpha = a; ctx.drawImage(floor.c, -20, F.hz, W + 40, H - F.hz + 20); ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ 空：25 れんぞくから 光の輪、50 れんぞくで 流れ星のあらし
  R.warSky = function (ctx, t, u, W, H) {
    var a = F.comboA, i, k, x, y, c;
    if (F.comboT < 2 || a < 0.03) return;
    x = W * 0.5; y = F.hz * 0.98;
    for (i = 0; i < 3; i++) {
      k = (t * 0.32 + i / 3) % 1;
      ctx.globalAlpha = a * (1 - k) * 0.75; ctx.strokeStyle = ['#ffe45c', '#8ff0ff', '#ff9ad0'][i]; ctx.lineWidth = (12 - 6 * k) * u;
      ctx.beginPath(); ctx.arc(x, y, (90 + 330 * k) * u, Math.PI, 0); ctx.stroke();
    }
    ctx.globalAlpha = a * 0.5; ctx.save(); ctx.translate(x, y); ctx.rotate(t * 0.16); c = W * 1.3; ctx.drawImage(Art.rays.c, -c / 2, -c / 2, c, c); ctx.restore();
    if (F.comboT > 2) {
      ctx.lineCap = 'round';
      for (i = 0; i < 9; i++) {
        k = (t * (0.7 + 0.12 * (i % 4)) + i * 0.271) % 1; x = W * (1.15 - ((i * 0.37) % 1) * 0.7) - k * W * 0.6; y = F.hz * (0.02 + ((i * 0.61) % 1) * 0.35) + k * F.hz * 0.62;
        ctx.globalAlpha = Math.sin(k * 3.14); ctx.strokeStyle = ['#ffe45c', '#8ff0ff', '#ff9ad0'][i % 3]; ctx.lineWidth = 5 * u;
        ctx.beginPath(); ctx.moveTo(x + 66 * u, y - 60 * u); ctx.lineTo(x, y); ctx.stroke(); Art.put(ctx, Art.star, x, y, 0.62 * u);
      }
    }
    ctx.globalAlpha = 1;
  };

  // 夜でも、主人公の まわりだけは 明るい（着ている服の色が見える）：足もとの明かりと、体のうしろの やわらかい光
  var lamp = null;
  function heroLight(ctx, t, u, W) {
    var h = F.hero, a = Math.max(F.night, F.pinchA, F.awayOn ? 0.8 : 0) * (1 - F.dawn), k = Tune.heroH * u / 150, x, y;
    if (a < 0.04) return;
    if (!lamp) lamp = Art.tools.sprite(256, 256, 128, 128, function (g) { var q = g.createRadialGradient(128, 128, 0, 128, 128, 128); q.addColorStop(0, 'rgba(255,246,214,0.92)'); q.addColorStop(0.42, 'rgba(255,240,196,0.52)'); q.addColorStop(1, 'rgba(255,236,180,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); }, 1);
    x = h.x * W + h.lunge * 0.5; y = F.gy(h.z);
    ctx.globalAlpha = 0.62 * a; Art.putX(ctx, lamp, x + 8 * k, y - 4 * k, 1.2 * k, 0.34 * k);
    ctx.globalAlpha = 0.6 * a; Art.putX(ctx, lamp, x + 14 * k, y - 74 * k, 1.12 * k, 1.02 * k);
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ 群れより先に
  R.warBack = function (ctx, t, u, W) {
    var i, h = F.hero, x, y, k, a = F.comboA, n, ph;
    warFloor(ctx, u, W, F.H);
    heroLight(ctx, t, u, W);
    for (i = 0; i < F.poles.length; i++) if (F.poles[i].z < h.z) pole(ctx, F.poles[i], t, u, W);
    // 10 れんぞくから：主人公が 金のほのおを まとう
    if (F.comboT > 0 && a > 0.03) {
      x = h.x * W + h.lunge; y = F.gy(h.z); k = Tune.heroH * u / 150;
      ctx.globalAlpha = a * 0.8; Art.put(ctx, Art.glow, x, y - 62 * k, k * (4.6 + 0.8 * F.comboT + 3 * F.comboPulse));
      if (F.comboT > 1) { ctx.save(); ctx.translate(x, y - 66 * k); ctx.rotate(t * 0.8); ctx.globalAlpha = a * 0.85; ctx.drawImage(Art.rays.c, -118 * k, -118 * k, 236 * k, 236 * k); ctx.restore(); }
      n = Fx.low ? 4 : 5 + 2 * F.comboT;
      for (i = 0; i < n; i++) {
        ph = (t * (0.9 + 0.13 * (i % 3)) + i * 0.31) % 1;
        ctx.globalAlpha = a * Math.sin(ph * 3.14) * 0.95;
        Art.putX(ctx, Art.flameG, x + (i / (n - 1) - 0.5) * 104 * k + Math.sin(t * 6 + i) * 4 * k, y + 4 * k - ph * (52 + 22 * F.comboT) * k, (i % 2 ? -1 : 1) * k * (1.15 - 0.45 * ph), k * (1.5 + 0.2 * F.comboT - 0.5 * ph));
      }
      ctx.globalAlpha = 1;
    }
  };

  // ------------------------------------------------------------ 群れのあとに
  function guard(ctx, g, t, u, W) {
    var k = 178 * u / 64 * (g.big || 1), x = g.x * W + (g.out < 0 ? F.tug() : 0), y = F.gy(g.z), hop = g.t < 0.45 ? Math.abs(Math.sin(g.t * 14)) * 16 * u : 0, sp = Art.guards && Art.guards[g.v], q = F.clashA;
    if (!sp) return;
    ctx.fillStyle = 'rgba(22,24,72,0.3)'; ctx.beginPath(); ctx.ellipse(x, y, 66 * u, 10 * u, 0, 0, 6.283); ctx.fill();
    ctx.save(); ctx.translate(x, y - hop - (g.out >= 0 ? 40 * u : 0));
    if (g.out >= 0) { ctx.translate(0, -70 * u); ctx.rotate(-g.out * 22); ctx.translate(0, 70 * u); } else ctx.rotate((0.09 + Math.sin(t * 33) * 0.012) * q - g.push * 1.6);
    Art.put(ctx, sp, 0, 0, k); ctx.restore();
  }
  R.warFront = function (ctx, t, u, W, H) {
    var i, h = F.hero, g = F.guard, b = F.boss, x, y, k, r, a, e;
    if (g) guard(ctx, g, t, u, W);
    for (i = 0; i < F.poles.length; i++) if (F.poles[i].z >= h.z) pole(ctx, F.poles[i], t, u, W);
    // つばぜり合い：武器の ぶつかった所が、じりじり光る
    a = F.clashA;
    if (a > 0.04) {
      x = h.x * W + h.lunge - (146 + F.wide()) * u; y = F.gy(h.z) - 64 * u;
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 7) * 0.5); r = (70 + 12 * Math.sin(t * 23) + 60 * h.focus) * u;
      ctx.globalAlpha = 0.9 * a; ctx.drawImage(Art.rays.c, -r, -r, r * 2, r * 2); ctx.restore();
      Art.put(ctx, Art.glow, x, y, u * (1.7 + 0.3 * Math.sin(t * 29)) * a); Art.put(ctx, Art.spark, x, y, u * (2.2 + 0.7 * Math.sin(t * 17)) * a);
      ctx.globalAlpha = 1;
    }
    // 来るぞ：敵のまわりの 赤い輪が ちぢんでいく（ちぢみきったら 本当に来る）。目は式とテンキーにあるので、となりの ふちも赤くともす
    e = F.threatA;
    if (e > 0.03) {
      k = F.threatK; a = 0.5 + 0.5 * Math.sin(t * (9 + 12 * k));
      var w = F.waitA, soft = ZB.Text.kid ? 0.62 : 1;      // まっている（ヒント・まちがえたあと）：赤いふちを消して、輪は青く。小2は ふちの赤を うすく
      ctx.fillStyle = '#ff2e22';
      if (w < 0.98) for (i = 0; i < 4; i++) { ctx.globalAlpha = (0.06 + 0.07 * a + 0.1 * k) * e * soft * (1 - w); ctx.fillRect(W - (10 + 14 * i) * u, -20 * u, (40 + 14 * i) * u, H + 40 * u); ctx.fillRect(-20 * u, -20 * u, (26 + 16 * i) * u, H + 40 * u); }
      if (F.th && F.th.kind === 'boss' && b) { x = b.x * W; y = F.gy(b.z) - b.size * u * 0.46 - b.hop; } else { x = (F.frontX() - 0.06) * W; y = F.gy(0.5) - 18 * u; }
      r = (92 + 190 * (1 - k)) * u;
      if (w > 0) r += Math.sin(t * 2.4) * 5 * u * w;
      ctx.globalAlpha = 0.95 * e; ctx.strokeStyle = INK; ctx.lineWidth = 17 * u; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke();
      ctx.strokeStyle = w > 0.5 ? '#4aa8ff' : RED; ctx.lineWidth = 10 * u; ctx.stroke(); ctx.strokeStyle = w > 0.5 ? '#d8f0ff' : '#ffd0a0'; ctx.lineWidth = 3 * u; ctx.stroke();
      if (F.th && F.th.kind === 'boss' && w < 0.5) { ctx.globalAlpha = 0.8 * e; ctx.setLineDash([14 * u, 10 * u]); ctx.strokeStyle = '#ffe45c'; ctx.lineWidth = 5 * u; ctx.beginPath(); ctx.arc(x, y, 88 * u, t * 1.4, t * 1.4 + 6.2); ctx.stroke(); ctx.setLineDash([]); }
      if (F.th && F.th.kind === 'boss' && w < 0.5) { r = (16 + 46 * k + 5 * a) * u; ctx.globalAlpha = e; Art.put(ctx, Art.glowR, x + 74 * u, y - 60 * u, r / 14); ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(x + 74 * u, y - 60 * u, r * 0.62, 0, 6.283); ctx.fill(); ctx.fillStyle = '#ffe9b0'; ctx.beginPath(); ctx.arc(x + 74 * u, y - 60 * u, r * 0.34, 0, 6.283); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
  };

  // 夜の見回り：主人公の ちょうちんの まわりだけが見える。ねている敵から Z
  var dark = null;
  R.warNight = function (ctx, t, u, W, H, a) {
    var i, j = 0, m, k, l, z;
    if (a < 0.02) return;
    if (!dark) dark = Art.tools.sprite(256, 256, 0, 0, function (g) { var gr = g.createRadialGradient(196, 160, 24, 196, 160, 210); gr.addColorStop(0, 'rgba(8,10,40,0)'); gr.addColorStop(0.42, 'rgba(8,10,40,0.12)'); gr.addColorStop(1, 'rgba(8,10,40,0.72)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }, 1);
    ctx.globalAlpha = a; ctx.drawImage(dark.c, -20, -20, W + 40, H + 40); ctx.globalAlpha = 1;
    z = Art.label('Z', 'note');
    for (i = 0; i < F.lanes.length; i += 2) {
      l = F.lanes[i]; m = l[1 + (i % 3)]; if (!m || !m.sleep) continue;
      k = (t * 0.5 + j * 0.3) % 1; j++;
      ctx.globalAlpha = a * Math.sin(k * 3.14); Art.put(ctx, z, m.x * W + (18 + 20 * k) * u, F.gy(m.z) - (52 + 46 * k) * u, u * (0.8 + 0.7 * k));
    }
    ctx.globalAlpha = 1;
  };
  // 50 れんぞく：画面のふちが にじ色に光る
  R.warEdge = function (ctx, t, u, W, H) {
    var i, c, n = 10;
    if (F.comboT < 3 || F.comboA < 0.05) return;
    for (i = 0; i < n; i++) {
      c = 'hsl(' + ((t * 160 + i * 36) % 360 | 0) + ',95%,64%)'; ctx.fillStyle = c; ctx.globalAlpha = F.comboA * 0.9;
      ctx.fillRect(W * i / n, 0, W / n + 1, 7 * u); ctx.fillRect(W * (n - 1 - i) / n, H - 7 * u, W / n + 1, 7 * u); ctx.fillRect(0, H * (n - 1 - i) / n, 7 * u, H / n + 1); ctx.fillRect(W - 7 * u, H * i / n, 7 * u, H / n + 1);
    }
    ctx.globalAlpha = 1;
  };
})();
