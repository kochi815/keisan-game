/*
 * ほしのぼり — 空と遠くの層を描く。render.js の frame() から、奥から順に far → （zonefx.js の back）→ mid → near と呼ばれる。
 *   far  空の色（夜は、星・天の川・星座まで入れた1まいの背景）・太陽／夕日・またたく星・空に動くもの（fx）・ゴールの星
 *   mid  大きなもの（put）・遠くの雲・雲の海・地球のふち・出発の場所・よこの柱・ながれ星モードの空・手前の雲
 *   near 空のつぶ（はしごの px と 1:1 で流れる）・風の線
 * なにを描くかは、いまの道（S.way。ways.js）の LOOK が決める。境目は S.zones.sky（meta.js。その子の基準高度から）。
 * 延長フライトの間は、道の空のかわりに 専用の空（ways.js の OVER）：3問とぶごとに色が変わる 光のトンネル。5問ごとに、なにかが大きく通りすぎる（passer）。
 * 1フレームのはじめに W（いまの絵 a と、となりの絵 b を どれだけ まぜるか k）を1回だけ決めて、どの層も それを使う。
 * 量は tune.js の上限で落とせる。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var ctx, geo, Art, T, S;
  var TAU = Math.PI * 2, time = 0;
  var windLines = [];
  var duskT = 0, frameDt = 0;    // 夕日の空に入ってからの時間（0〜1。夕日が時計でも しずむ）
  var feverA = 0;                // 流れ星モードの濃さ（0〜1。ふわっと入って、ふわっと出る）
  var EMPTY = {}, W = { a: { id: 'town', look: EMPTY }, b: { id: 'town', look: EMPTY }, k: 1, i: 0 };

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function hash(a, b, c) {       // 0〜1 の決まった乱数（雲の並びを毎回同じにする）
    var x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function bands() { return S.zones.sky; }
  // 延長の空：k ＝ 0（道の空）〜 1（延長の空）、a・b ＝ いまの色と つぎの色、m ＝ その まぜぐあい
  var ov = { k: 0, i: 0, a: null, b: null, m: 1 };
  function overSky(dt) {
    var L = NB.Ways.OVER, on = !!S.over && (S.scene === 'play' || S.scene === 'pause'), i;
    if (on) {
      i = Math.min(L.length - 1, Math.floor(S.over.n / T.OVER_PASS));
      if (ov.k < 0.02) { ov.i = i; ov.a = ov.b = L[i]; ov.m = 1; } else if (i !== ov.i) { ov.a = ov.b; ov.b = L[i]; ov.i = i; ov.m = 0; }
    }
    ov.k = clamp(ov.k + (on ? dt / 0.7 : -dt / 0.45), 0, 1);
    if (ov.m < 1) ov.m = Math.min(1, ov.m + dt / 0.9);
    if (ov.k <= 0) return;
    if (ov.k < 1) { W.a = W.k > 0.5 ? W.b : W.a; W.b = ov.b; W.k = ov.k; } else if (ov.m < 1) { W.a = ov.a; W.b = ov.b; W.k = ov.m; } else { W.a = W.b = ov.b; W.k = 1; }
  }
  // いまの絵と、となりの絵の まぜぐあい。境目の手前 B で 0 → 0.6、こえてから 0.6B で 1 まで
  function blend() {
    var z = bands(), alt = S.camSky, B = S.zones.blend, i = 0, k;
    for (k = 0; k < z.length; k++) if (alt >= z[k].from) i = k;
    W.i = i;
    if (i + 1 < z.length && alt > z[i + 1].from - B) { W.a = z[i]; W.b = z[i + 1]; W.k = clamp((alt - (z[i + 1].from - B)) / B, 0, 1) * 0.6; }
    else if (i > 0 && alt < z[i].from + B * 0.6) { W.a = z[i - 1]; W.b = z[i]; W.k = 0.6 + 0.4 * clamp((alt - z[i].from) / (B * 0.6), 0, 1); }
    else { W.a = W.b = z[i]; W.k = 1; }
  }
  // その性質（LOOK の key が val のもの。val を省けば、あるもの）の濃さ 0〜1
  function has(l, key, val) { return val === undefined ? (l[key] ? 1 : 0) : l[key] === val ? 1 : 0; }
  function weight(key, val) { return has(W.a.look, key, val) * (1 - W.k) + has(W.b.look, key, val) * W.k; }
  function cur() { return ov.k > 0 ? (W.k > 0.5 ? W.b : W.a) : bands()[W.i]; }
  // その絵の中の進み（0〜1）
  function progress(i) { var z = bands(), to = i + 1 < z.length ? z[i + 1].from : z[i].from + Math.max(60, S.zones.ref * 0.35); return clamp((S.camSky - z[i].from) / Math.max(1, to - z[i].from), 0, 1); }

  // ---------------------------------------------------------------- 空
  // 昼は、空の色の帯を引きのばすだけ（いちばん軽い）。夜は、空の色に 敷きつめた星・天の川・星座 を重ねた絵を、画面と同じ大きさで先に作っておき、
  // 毎フレームは それを写すだけ。持つのは2まいまで（いまの絵と、先に作っておく次の絵）。星座の形と場所は回ごとに変わる（S.look）
  var CON_AT = [[[0.06, 0.36], [0.5, 0.64], [0.56, 0.1]], [[0.08, 0.6], [0.3, 0.16], [0.62, 0.42]], [[0.1, 0.24], [0.42, 0.5], [0.6, 0.72]]];
  var slots = [{ id: '', key: '', c: null, g: null, step: 0 }, { id: '', key: '', c: null, g: null, step: 0 }], STEPS = 3, starPat = null;
  function keyOf(b) { return b.id + (b.look.con ? S.look % 18 : ''); }
  // 背景を1段ずつ描く（0：空の色 → 1：敷きつめた星 → 2：天の川・光・星座）。先に作っておくときは、1フレームに1段だけ進める
  function paintStep(sl) {
    var cv = ctx.canvas, c = sl.c, l = sl.look, sp = Art.spr, w = geo.w, h = geo.h, u = geo.u, g, i;
    if (sl.step === 0) {
      if (c.width !== cv.width || c.height !== cv.height) { c.width = cv.width; c.height = cv.height; }
      c.flip = geo.flip;
      sl.g = c.getContext('2d', { alpha: false });
    }
    g = sl.g;
    g.setTransform(cv.width / w, 0, 0, cv.width / w, 0, 0);
    g.globalAlpha = 1;
    if (sl.step === 0) {
      g.drawImage(Art.sky[sl.id], 0, 0, 4, 256, 0, 0, w, h);
    } else if (sl.step === 1) {
      if (!starPat) starPat = ctx.createPattern(sp.starTile, 'repeat');
      g.fillStyle = starPat;
      if (sl.id === 'yo0' || sl.id === 'uc0') { g.save(); g.beginPath(); g.rect(0, 0, w, h * 0.62); g.clip(); g.globalAlpha = 0.8; g.fillRect(0, 0, w, h); g.restore(); } else g.fillRect(0, 0, w, h);
    } else {
      if (l.tint) {              // 遠くの光（道ごとの夜の色）
        [[0.2, 0.3, 0.75], [0.78, 0.66, 0.6]].forEach(function (q) {
          var x = geo.left + geo.vis * (geo.flip ? 1 - q[0] : q[0]), y = h * q[1], r = geo.vis * q[2], gr = g.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, 'rgba(' + l.tint + ',0.26)'); gr.addColorStop(1, 'rgba(' + l.tint + ',0)');
          g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalCompositeOperation = 'source-over';
        });
      }
      if (l.milky > 0) {         // 天の川（ななめの帯）。1 をこえるぶんは、もう1まい光を足す
        var mk = sp.milky, big = l.milky > 1, mw = Math.max(geo.vis * 1.5, h * 1.3) * (big ? 1.35 : 1), mh = mw * mk.h / mk.w, rot = big ? 0.75 : 0.6;
        g.save();
        g.translate(geo.left + geo.vis * 0.5, h * 0.43);
        g.rotate(geo.flip ? rot : -rot);
        g.globalAlpha = Math.min(1, l.milky);
        g.drawImage(mk, -mw / 2, -mh / 2, mw, mh);
        if (big) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, l.milky - 0.6); g.drawImage(mk, -mw * 0.46, -mh * 0.32, mw * 0.92, mh * 0.64); g.globalCompositeOperation = 'source-over'; }
        g.restore();
      }
      for (i = 0; l.con && i < 3; i++) {
        var at = CON_AT[S.look % 3][i], cs = sp.constel[(S.look + i * 2) % sp.constel.length], cw = cs.w * u * 1.25, chh = cs.h * u * 1.25, fx = geo.flip ? 1 - at[0] : at[0];
        g.globalAlpha = 0.95;
        g.drawImage(cs, geo.left + fx * geo.vis - (geo.flip ? cw : 0), h * at[1], cw, chh);
      }
    }
    sl.step++;
  }
  // 夜の絵 b の背景。なければ、keep（いま使っている絵の id）ではないほうの1まいを作りなおす。
  // ahead = 先に作っておく呼び方（1回に1段だけ進める。できあがるまでは null）
  function backOf(b, keep, ahead) {
    var cv = ctx.canvas, p = slots[0], q = slots[1], key = keyOf(b), sl = p.key === key ? p : q.key === key ? q : null;
    if (sl && (sl.c.width !== cv.width || sl.c.height !== cv.height || sl.c.flip !== geo.flip)) sl.step = 0;   // 画面の大きさ・向きが変わった
    if (!sl) {
      sl = p.id === keep ? q : p;
      if (!sl.c) sl.c = document.createElement('canvas');
      sl.id = b.id; sl.key = key; sl.look = b.look; sl.step = 0;
    }
    if (sl.step >= STEPS) return sl.c;
    if (ahead) { paintStep(sl); return null; }
    while (sl.step < STEPS) paintStep(sl);
    return sl.c;
  }

  // もう できあがっている背景だけ（再発射で 0m まで一気に下りる間は、作りなおさない＝一瞬も止めない）
  function ready(id) {
    var i;
    for (i = 0; i < 2; i++) if (slots[i].id === id && slots[i].step >= STEPS && slots[i].c.width === ctx.canvas.width && slots[i].c.height === ctx.canvas.height) return slots[i].c;
    return null;
  }

  // 2つの空の色の帯（4×256）を、小さい紙の上で まぜておく（画面いっぱいの面を2回ぬらない。昼の空の境目は、ここがいちばん重かった）
  var strip = null, stripG = null;
  function mixStrip(a, b, k) {
    if (!strip) { strip = document.createElement('canvas'); strip.width = 4; strip.height = 256; stripG = strip.getContext('2d', { alpha: false }); }
    stripG.globalAlpha = 1; stripG.drawImage(a, 0, 0, 4, 256, 0, 0, 4, 256);
    stripG.globalAlpha = k; stripG.drawImage(b, 0, 0, 4, 256, 0, 0, 4, 256);
    return strip;
  }

  // 空：いまの絵を全面に。境目の前後は、となりの絵の「空の色」の帯を上からうすく重ねる
  function drawSky() {
    var w = geo.w, h = geo.h, z = bands(), c = cur(), nx = ov.k > 0 ? NB.Ways.OVER[Math.min(NB.Ways.OVER.length - 1, ov.i + 1)] : S.phase === 'spurt' && S.mode === 'fly' ? NB.Ways.OVER[0] : z[W.i + 1], other = W.a === c ? W.b : W.a, mix = W.a === W.b ? 0 : c === W.b ? 1 - W.k : W.k;
    var bk = c.dark ? (S.diving ? ready(c.id) : backOf(c, '')) : null;
    ctx.globalAlpha = 1;
    if (bk) {
      ctx.drawImage(bk, 0, 0, w, h);
      if (mix > 0) { ctx.globalAlpha = mix; ctx.drawImage(Art.sky[other.id], 0, 0, 4, 256, 0, 0, w, h); }
    } else ctx.drawImage(mix > 0 ? mixStrip(Art.sky[c.id], Art.sky[other.id], mix) : Art.sky[c.id], 0, 0, 4, 256, 0, 0, w, h);
    ctx.globalAlpha = 1;
    // つぎが夜の絵なら、背景を先に作っておく（1フレームに1段ずつ。境目で一瞬止まらないように）。さいごの10秒の間は、延長の空を
    if (nx && nx !== c && nx.dark && !S.diving) backOf(nx, c.dark ? c.id : '', true);
  }

  // 昼の太陽（左上）：光のすじは、細い三角を 12 本ぬる（1まいの大きな絵を回して重ねるより、ぬる面が ずっと少ない）。ゆっくり回る。
  // 夕やけでは、夕日が雲の海へしずんでいく
  var RAY = null, rayGrad = null;
  function drawSun() {
    var u = geo.u, h = geo.h, sp = Art.spr, i, day = weight('sun', 'day'), dusk = weight('sun', 'dusk'), up = S.zoneIdx >= 1 ? 1 : 0, x, y, s;
    if (day > 0.01) {
      x = geo.flip ? geo.left + geo.vis * 0.86 : geo.left + geo.vis * 0.14;
      y = h * 0.2;
      var bright = 0.75 + 0.25 * up;             // 雲の上は まぶしい
      if (T.SKY_SUN_RAYS > 0) {
        if (!RAY) {
          RAY = [];
          for (i = 0; i < 12; i++) {
            var an = i * Math.PI / 6, len = i % 2 ? 0.72 : 1, wd = i % 2 ? 0.07 : 0.1;
            RAY.push(Math.cos(an - wd) * len, Math.sin(an - wd) * len, Math.cos(an + wd) * len, Math.sin(an + wd) * len);
          }
          rayGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
          rayGrad.addColorStop(0, 'rgba(255,250,210,0.6)');
          rayGrad.addColorStop(0.5, 'rgba(255,246,190,0.22)');
          rayGrad.addColorStop(1, 'rgba(255,246,190,0)');
        }
        s = 280 * u * (0.9 + 0.25 * up);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(time * 0.045);
        ctx.scale(s, s);
        ctx.globalAlpha = day * bright * (0.8 + 0.2 * Math.sin(time * 0.9)) * T.SKY_SUN_RAYS;
        ctx.fillStyle = rayGrad;
        for (i = 0; i < 48; i += 4) {
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(RAY[i], RAY[i + 1]); ctx.lineTo(RAY[i + 2], RAY[i + 3]); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      }
      s = sp.sunDay.w * u * 0.9;
      ctx.globalAlpha = day * bright;
      ctx.drawImage(sp.sunDay, x - s / 2, y - s / 2, s, s);
    }
    if (dusk > 0.01) {
      // 夕日は、高さだけでなく時計でも しずむ（考えている間も、少しずつ進む）
      var p = S.zones.list.length > 3 ? clamp((S.camSky - S.zones.list[2].from) / Math.max(1, S.zones.list[3].from - S.zones.list[2].from), 0, 1) : 0;
      if (S.zoneIdx >= 2) duskT = Math.min(1, duskT + frameDt / T.SUNSET_SEC); else duskT = 0;
      p = clamp(0.7 * p + 0.45 * duskT, 0, 1);
      s = sp.sunSet.w * u * (1.1 + 0.25 * p);
      x = geo.flip ? geo.left + geo.vis * 0.68 : geo.left + geo.vis * 0.32;
      y = h * (0.6 + 0.36 * p);
      ctx.globalAlpha = dusk;
      ctx.drawImage(sp.sunSet, x - s / 2, y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  // またたく星（夜の絵だけ。敷きつめた星・天の川・星座は、背景の1まいに入っている）
  function drawStars() {
    var a = W.a.dark && W.b.dark ? 1 : W.b.dark ? W.k : W.a.dark ? 1 - W.k : 0, i, w = geo.w, h = geo.h, u = geo.u, n = T.SKY_TWINKLE, x, y, s, tw;
    if (a <= 0) return;
    for (i = 0; i < n; i++) {
      x = hash(i, 3, 1) * w; y = hash(i, 7, 2) * h; s = (5 + hash(i, 5, 3) * 7) * u;
      tw = 0.5 + 0.5 * Math.sin(time * (1.2 + hash(i, 1, 9) * 2.4) + i * 2.1);
      ctx.globalAlpha = a * tw * tw;
      ctx.drawImage(Art.spr.spark, x - s, y - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 空に動くもの（LOOK の fx）。a ＝ 濃さ
  function wrap01(x) { return x - Math.floor(x); }
  // ひらひら落ちるもの（雪・葉・花・こんぺいとう）。n こ、sprs のどれか。のぼるほど速く下へ流れる
  function falling(a, n, sprs, size, fall, sway, spin, alpha) {
    var u = geo.u, w = geo.vis, h = geo.h, i, ph, s, x, y, spr, go = S.camPx * 0.00038;
    for (i = 0; i < n; i++) {
      ph = wrap01(time * fall * (0.6 + 0.8 * hash(i, 1, 11)) + hash(i, 2, 11) + go * (0.6 + 0.8 * hash(i, 3, 11)));
      s = size * (0.6 + 0.8 * hash(i, 4, 11)) * u; spr = sprs[i % sprs.length];
      x = geo.left + wrap01(hash(i, 5, 11) + (geo.flip ? 1 : -1) * S.windX * 0.0004) * w + Math.sin(time * 0.9 + i) * sway * u; y = -20 * u + (h + 40 * u) * ph;
      ctx.globalAlpha = a * alpha * (0.65 + 0.35 * hash(i, 6, 11));
      if (spin) { ctx.save(); ctx.translate(x, y); ctx.rotate(time * spin * (hash(i, 7, 11) - 0.5) * 4 + i); ctx.scale(1, 0.5 + 0.5 * Math.abs(Math.sin(time * 1.4 + i * 1.3))); ctx.drawImage(spr, -s, -s, s * 2, s * 2); ctx.restore(); }
      else ctx.drawImage(spr, x - s, y - s, s * 2, s * 2);
    }
  }
  // 下からのぼるもの（シャボン玉・ランタン・ほたる）
  function rising(a, n, spr, size, up, sway, alpha, glow) {
    var u = geo.u, w = geo.vis, h = geo.h, i, ph, s, x, y;
    for (i = 0; i < n; i++) {
      ph = wrap01(time * up * (0.7 + 0.6 * hash(i, 1, 61)) + hash(i, 2, 61) - S.camPx * 0.00014 * (0.5 + hash(i, 3, 61)));
      s = size * (0.6 + 0.7 * hash(i, 4, 61)) * u;
      x = geo.left + w * hash(i, 5, 61) + Math.sin(time * (0.6 + hash(i, 6, 61)) + i * 1.7) * sway * u; y = h * (1.08 - 1.18 * ph);
      if (glow) { ctx.globalAlpha = a * 0.5; ctx.drawImage(Art.spr.glowWarm, x - s * 2, y - s * 2, s * 4, s * 4); }
      ctx.globalAlpha = a * (alpha > 0 ? alpha : 0.55 + 0.45 * Math.sin(time * 2.6 + i * 2.2)) * Math.min(1, (1 - ph) * 5);
      ctx.drawImage(spr, x - s, y - s * (spr.h ? spr.h / spr.w : 1), s * 2, s * 2 * (spr.h ? spr.h / spr.w : 1));
    }
  }
  var FX = {
    gull: function (a) {          // かもめ（2組）
      var u = geo.u, dir = geo.flip ? 1 : -1, k, j, x, y, gs, gw;
      for (k = 0; k < 2; k++) for (j = 0; j < 3; j++) {
        x = geo.left + wrap01(hash(k, 1, 5) + dir * time * (0.045 + 0.02 * k)) * (geo.vis + 160 * u) - 80 * u - dir * j * 34 * u;
        y = geo.h * wrap01(0.24 + 0.4 * k + S.camPx * 0.00022) + (j % 2 ? -16 : 12) * u * j + Math.sin(time * 1.3 + j) * 4 * u;
        gs = Art.spr[Math.sin(time * 6 + k + j * 1.7) > 0 ? 'gullA' : 'gullB']; gw = gs.w * u * (0.72 - j * 0.07);
        ctx.globalAlpha = 0.95 * a; ctx.drawImage(gs, x, y, gw, gw * gs.h / gs.w);
      }
    },
    wind: function (a) {          // 横へ流れる風のすじ
      var u = geo.u, dir = geo.flip ? 1 : -1, i, ph, len, wx, wy;
      ctx.save(); ctx.rotate(Math.PI / 2);
      for (i = 0; i < 6; i++) { ph = wrap01(time * (0.5 + 0.13 * i) + i * 0.37); len = (120 + 40 * i) * u; wx = geo.left + geo.vis * (dir < 0 ? 1.1 - 1.3 * ph : -0.1 + 1.3 * ph); wy = geo.h * (0.14 + 0.13 * i); ctx.globalAlpha = 0.34 * a * Math.sin(ph * Math.PI); ctx.drawImage(Art.spr.windLine, wy, -wx - len / 2, 4 * u, len); }
      ctx.restore();
    },
    firststar: function (a) {     // 一番星
      var u = geo.u, x = geo.left + geo.vis * (geo.flip ? 0.7 : 0.3), y = geo.h * 0.36, s = (30 + 8 * Math.sin(time * 2.6)) * u, i;
      ctx.globalAlpha = 0.6 * a; ctx.drawImage(Art.spr.glow, x - s * 1.5, y - s * 1.5, s * 3, s * 3); ctx.globalAlpha = a; ctx.drawImage(Art.spr.spark, x - s, y - s, s * 2, s * 2);
      for (i = 0; i < 12; i++) { s = (5 + 5 * hash(i, 4, 51)) * u; ctx.globalAlpha = a * (0.35 + 0.4 * (0.5 + 0.5 * Math.sin(time * (1.4 + hash(i, 5, 51)) + i))); ctx.drawImage(Art.spr.spark, geo.left + geo.vis * hash(i, 1, 51) - s, geo.h * 0.5 * hash(i, 2, 51) - s, s * 2, s * 2); }
    },
    lantern: function (a) { rising(a, 9, Art.spr.lantern, 20, 0.04, 10, 1, true); },
    bubble: function (a) { rising(a, 12, NB.SkyShow.bubble(), 19, 0.06, 18, 0.9, false); },
    firefly: function (a) { rising(a, 18, Art.spr.firefly, 13, 0.03, 34, 0, false); },
    snow: function (a) { falling(a, 30, [Art.spr.dot], 6, 0.07, 16, 0, 0.95); },
    sprinkle: function (a) { falling(a, 18, Art.spr.konpei, 7, 0.06, 14, 1, 0.95); },
    konpei: function (a) { falling(a, 16, Art.spr.konpei, 12, 0.05, 20, 1, 1); },
    leafred: function (a) { falling(a, 20, [Art.spr.leafRed], 13, 0.08, 26, 1.4, 1); },
    leafgreen: function (a) { falling(a, 12, [Art.spr.leafGreen], 11, 0.06, 26, 1.4, 1); },
    dust: function (a) {          // ダイヤモンドダスト：きらっと光って消える
      var u = geo.u, i, t, s, x, y;
      for (i = 0; i < 22; i++) { t = time * (0.5 + 0.4 * hash(i, 1, 91)) + hash(i, 2, 91) * 9; s = Math.sin(wrap01(t) * Math.PI); x = geo.left + geo.vis * hash(i, 3 + Math.floor(t), 91); y = geo.h * wrap01(hash(i, 5 + Math.floor(t), 91) + S.camPx * 0.0003); ctx.globalAlpha = a * s; s *= (9 + 9 * hash(i, 4, 91)) * u; ctx.drawImage(Art.spr.spark, x - s, y - s, s * 2, s * 2); }
    },
    hanabi: function (a) {
      var u = geo.u, w = geo.vis, h = geo.h, k, ph, seed, x, y, r, fa;
      for (k = 0; k < 3; k++) {
        ph = time * 0.42 + k / 3; seed = Math.floor(ph); ph -= seed;
        if (ph > 0.75) continue;
        x = geo.left + w * (0.12 + 0.6 * hash(seed, k, 71)); y = h * (0.22 + 0.36 * hash(seed, k + 5, 71)); r = (72 + 74 * hash(seed, k + 9, 71)) * u * (1 - Math.pow(1 - Math.min(1, ph / 0.42), 3)); fa = a * (ph < 0.3 ? 1 : 1 - (ph - 0.3) / 0.45);
        ctx.globalAlpha = fa * 0.5; ctx.drawImage(Art.spr.glow, x - r, y - r, r * 2, r * 2); ctx.globalAlpha = fa; ctx.drawImage(Art.spr.hanabi[(seed + k) % 3], x - r, y - r + 26 * u * ph * ph, r * 2, r * 2);
      }
    },
    whale: function (a) {         // くじら座：星と線のくじらが、ゆっくり およいで横切る
      var u = geo.u, wh = Art.spr.whale, dir = geo.flip ? -1 : 1, s = 1.3 * u, ph = wrap01(time * 0.03 + 0.16), x = geo.left + geo.vis * (geo.flip ? 1.25 - 1.5 * ph : -0.25 + 1.5 * ph), y = geo.h * 0.36 + Math.sin(time * 0.7) * 16 * u;
      ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1); ctx.rotate(Math.sin(time * 0.7 + 1) * 0.06); ctx.globalAlpha = a; ctx.drawImage(wh, -wh.w * s / 2, -wh.h * s / 2, wh.w * s, wh.h * s); ctx.restore();
    },
    meteor: function (a) {        // 流星群：ななめに、つぎつぎ流れる
      var u = geo.u, w = geo.vis, h = geo.h, i, ph, seed, r, an = geo.flip ? -0.95 : 0.95, x, y, k;
      for (i = 0; i < 7; i++) {
        ph = time * (0.3 + 0.12 * hash(i, 1, 81)) + hash(i, 2, 81); seed = Math.floor(ph); ph -= seed;
        if (ph > 0.55) continue;
        r = (150 + 130 * hash(seed, i, 81)) * u; x = geo.left + w * (0.25 + 0.95 * hash(seed, i + 3, 81)); y = h * (-0.05 + 0.4 * hash(seed, i + 6, 81)); k = ph / 0.55 * 430 * u;
        ctx.save(); ctx.translate(x - Math.sin(an) * k, y + Math.cos(an) * k); ctx.rotate(an); ctx.globalAlpha = a * 0.9 * Math.sin(ph / 0.55 * Math.PI); ctx.drawImage(Art.spr.meteor, -6 * u, -r, 12 * u, r); ctx.restore();
      }
    },
    comets: function (a) {        // すい星の群れ：尾をひいて、ゆっくり ななめに横切る
      var u = geo.u, dir = geo.flip ? -1 : 1, i, ph, s, x, y, k;
      for (i = 0; i < 6; i++) {
        ph = wrap01(time * (0.05 + 0.03 * hash(i, 1, 141)) + hash(i, 2, 141)); s = (0.5 + 0.9 * hash(i, 3, 141)) * u; k = (-0.2 + 1.4 * ph) * geo.vis;
        x = geo.left + (dir > 0 ? k : geo.vis - k); y = geo.h * (0.06 + 0.72 * hash(i, 4, 141)) - k * 0.24 + wrap01(S.camPx * 0.00012 + hash(i, 5, 141)) * geo.h * 0.3;
        ctx.save(); ctx.translate(x, y); ctx.rotate(dir * 1.8); ctx.globalAlpha = a * 0.85; ctx.drawImage(Art.spr.meteor, -11 * s, -190 * s, 22 * s, 190 * s); ctx.restore();
        ctx.globalAlpha = a; ctx.drawImage(Art.spr.glow, x - 24 * s, y - 24 * s, 48 * s, 48 * s); ctx.drawImage(Art.spr.starPale, x - 12 * s, y - 12 * s, 24 * s, 24 * s);
      }
    },
    ringdust: function (a) {      // 土星の輪の つぶ：氷と石が、輪にそって ななめに流れる
      var u = geo.u, i, t, x, y, s, row, dir = geo.flip ? -1 : 1;
      for (i = 0; i < 34; i++) {
        row = i % 3; t = wrap01(time * (0.03 + 0.012 * row) + hash(i, 1, 151) + S.camPx * 0.00006); s = (4 + 9 * hash(i, 2, 151)) * u;
        x = geo.left + geo.vis * (dir > 0 ? -0.1 + 1.2 * t : 1.1 - 1.2 * t); y = geo.h * wrap01(0.2 + 0.3 * row + 0.12 * (hash(i, 3, 151) - 0.5) + S.camPx * 0.00016) - (t - 0.5) * 120 * u;
        ctx.globalAlpha = a * (0.5 + 0.5 * hash(i, 4, 151)); if (i % 4 === 0) { ctx.save(); ctx.translate(x, y); ctx.rotate(time * (hash(i, 5, 151) - 0.5) * 2 + i); ctx.drawImage(Art.spr.hzmeteorite, -s * 1.4, -s * 1.3, s * 2.8, s * 2.6); ctx.restore(); } else ctx.drawImage(i % 4 === 1 ? Art.spr.starPale : Art.spr.dot, x - s, y - s, s * 2, s * 2);
      }
    },
    babystar: function (a) { rising(a, 13, Art.spr.starSmall, 15, 0.035, 26, 1, true); },
    swirl: function (a) {         // ブラックホールへ すいこまれる光（うずをまいて、まん中で消える）
      var u = geo.u, z = bands()[W.i], q = progress(W.i), cx = geo.left + geo.vis * (geo.flip ? 0.64 : 0.36), cy = geo.h * (0.1 + 1.1 * q), i, t, an, r, x, y, s;
      if (!z.look || !z.look.put) return;
      for (i = 0; i < 30; i++) { t = wrap01(time * 0.11 + hash(i, 1, 161)); r = (1 - t) * (1 - t) * 430 * u + 70 * u; an = hash(i, 2, 161) * TAU + 5.2 * t * t + time * 0.2; x = cx + Math.cos(an) * r; y = cy + Math.sin(an) * r * 0.62; s = (5 + 8 * hash(i, 3, 161)) * u * (1 - 0.6 * t); ctx.globalAlpha = a * Math.min(1, t * 5) * (1 - t * t * t); ctx.drawImage(i % 3 ? Art.spr.dot : Art.spr.starSmall, x - s, y - s, s * 2, s * 2); }
    },
    hikari: function (a) { falling(a, 14, [Art.spr.starSmall, Art.spr.konpei[0], Art.spr.starSmall, Art.spr.konpei[2]], 13, 0.045, 24, 1, 1); rising(a, 8, NB.SkyShow.bubble(), 20, 0.05, 20, 0.9, false); },
    tunnel: function (a) {        // 延長の空：上の1点から光がひろがって、うしろへ とんでいく（どんどん 上がっている感じ）
      var u = geo.u, cx = geo.left + geo.vis * (geo.flip ? 0.62 : 0.38), cy = geo.h * 0.2, R0 = geo.h * 1.05, i, t, an, r, k;
      ctx.lineWidth = 5 * u; ctx.strokeStyle = '#ffffff';
      for (i = 0; i < 3; i++) { t = wrap01(time * 0.34 + i / 3 + S.camPx * 0.0002); ctx.globalAlpha = a * 0.3 * Math.min(1, t * 3) * (1 - t); ctx.beginPath(); ctx.ellipse(cx, cy + t * t * 120 * u, t * t * R0 * 0.9 + 10 * u, (t * t * R0 * 0.9 + 10 * u) * 0.72, 0, 0, TAU); ctx.lineWidth = (3 + 14 * t) * u; ctx.stroke(); }
      for (i = 0; i < 26; i++) {
        t = wrap01(time * (0.55 + 0.5 * hash(i, 1, 171)) + hash(i, 2, 171)); an = i * 2.399 + hash(i, 3, 171); r = (0.06 + t * t) * R0; k = (30 + 260 * t * t) * u;
        ctx.save(); ctx.translate(cx + Math.cos(an) * r, cy + Math.sin(an) * r); ctx.rotate(an - Math.PI / 2); ctx.globalAlpha = a * Math.min(1, t * 4) * 0.8 * (1 - 0.5 * t); ctx.drawImage(Art.spr.windLine, -3.4 * u * (0.5 + t), 0, 6.8 * u * (0.5 + t), k); ctx.restore();
      }
      ctx.globalAlpha = 0.6 * a; ctx.drawImage(Art.spr.glow, cx - 120 * u, cy - 120 * u, 240 * u, 240 * u);
    },
    search: function (a) {        // サーチライト（地上から空へ）
      var u = geo.u, i, an, x, L = geo.h * 1.1;
      a *= clamp(1 - (S.camPx + S.scenePx) / 2600, 0, 1); if (a <= 0) return;
      ctx.fillStyle = 'rgba(255,246,200,0.13)';
      for (i = 0; i < 3; i++) { an = Math.sin(time * (0.35 + 0.1 * i) + i * 2) * 0.45; x = geo.left + geo.vis * (0.2 + 0.3 * i); ctx.globalAlpha = a; ctx.beginPath(); ctx.moveTo(x - 6 * u, geo.h); ctx.lineTo(x + Math.sin(an - 0.07) * L, geo.h - Math.cos(an - 0.07) * L); ctx.lineTo(x + Math.sin(an + 0.07) * L, geo.h - Math.cos(an + 0.07) * L); ctx.lineTo(x + 6 * u, geo.h); ctx.closePath(); ctx.fill(); }
    },
    rocks: function (a) {         // 小惑星：大小の岩が、ゆっくり回りながら流れる
      var u = geo.u, sp = Art.spr.hzmeteorite, i, s, x, y;
      for (i = 0; i < 9; i++) { s = (16 + 46 * Math.pow(hash(i, 1, 33), 2)) * u; x = geo.left + wrap01(hash(i, 2, 33) + (geo.flip ? 1 : -1) * (time * 0.012 + S.windX * 0.0003) * (0.4 + s / (60 * u))) * (geo.vis + 160 * u) - 80 * u; y = geo.h * 1.2 * wrap01(hash(i, 3, 33) + S.camPx * 0.0004 * (0.4 + s / (60 * u))) - geo.h * 0.1; ctx.save(); ctx.translate(x, y); ctx.rotate(time * (hash(i, 4, 33) - 0.5) + i); ctx.globalAlpha = a; ctx.drawImage(sp, -s, -s * 0.92, s * 2, s * 1.84); ctx.restore(); }
    },
  };
  // 図鑑の なかまと同じものは、会うまで空に出さない（会ったあとは、その空で およぐ）。いまは、海の道の くじらだけ（オーロラ・ほたる・地球は、見えたときに かならず会う＝collect.js の free）
  function fxName(l) { return l.fx === 'whale' && S.way && S.way.id === 'umi' && !(S.save && S.save.zoo.kujira) && S.met.indexOf('kujira') < 0 ? 'dust' : l.fx; }
  function drawFx() {
    if (!(T.SKY_FX > 0) || S.scene === 'title') return;
    var fa = fxName(W.a.look), fb = fxName(W.b.look), aa = 1 - W.k, bb = W.k;
    if (fa === fb) { aa = 0; bb = 1; }
    if (FX[fa] && aa > 0.02) FX[fa](aa * T.SKY_FX);
    if (FX[fb] && bb > 0.02) FX[fb](bb * T.SKY_FX);
    ctx.globalAlpha = 1;
  }

  // 空におく大きなもの（LOOK の put）：その絵の間に、上から下へ ゆっくり通りすぎる
  function drawPut() {
    var z = bands(), i, a;
    for (i = Math.max(0, W.i - 1); i <= Math.min(z.length - 1, W.i + 1); i++) {
      a = z[i] === W.b ? W.k : z[i] === W.a ? 1 - W.k : 0;
      if (a > 0.02 && z[i].look && z[i].look.put) puts(z[i].look.put, a, progress(i));
    }
  }
  function puts(list, a, q) {
    var u = geo.u, i, p, spr, w, h, x, y;
    for (i = 0; i < list.length; i++) {
      p = list[i];
      spr = p[0] === 'tower' ? null : Art.need(p[0]);
      x = geo.left + geo.vis * (geo.flip ? 1 - p[1] : p[1]) + (p[5] ? Math.sin(time * 0.6 + i * 2) * 10 * u : 0);
      h = spr ? spr.h * p[2] * u : 0;
      y = geo.h * (p[3] + (Math.max(p[4], spr && p[4] > 0.6 ? 1.04 + h / 2 / geo.h : 0) - p[3]) * q) + (p[5] ? Math.sin(time * 0.9 + i) * 8 * u : 0);
      if (p[0] === 'tower') { var tw = NB.SkyShow.tower('day', geo.vis * p[2], geo.h * p[2]), dq = NB.Render.dpr(); if (y - tw.h < geo.h && y > -20) { ctx.globalAlpha = a; ctx.drawImage(tw.cv, Math.round((x - tw.w / 2) * dq) / dq, Math.round((y - tw.h + tw.below) * dq) / dq, tw.w, tw.h); } continue; }
      if (!spr) continue;
      w = spr.w * p[2] * u;
      if (y - h / 2 > geo.h || y + h / 2 < 0) continue;
      ctx.globalAlpha = a;
      if (p[5]) { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(time * 0.5 + i) * 0.12); ctx.drawImage(spr, -w / 2, -h / 2, w, h); ctx.restore(); } else ctx.drawImage(spr, x - w / 2, y - h / 2, w, h);
    }
    ctx.globalAlpha = 1;
  }

  // ゴールの星（道の goal。月・土星・ぎんが…）：星空で小さく見えはじめ、のぼるほど大きくなり、段5では空いっぱいに近づく
  function drawGoal() {
    var z = S.zones.list, u = geo.u, alt = S.camSky, id = S.way ? S.way.goal : 'moonBig', B = S.zones.blend;
    if (z.length < 6) return;
    var a = clamp((alt - (z[3].from - B)) / (B * 2), 0, 1) * (1 - ov.k), out = z[6] ? clamp((alt - z[5].from) / Math.max(1, z[6].from - z[5].from), 0, 1) : 0;
    if (a <= 0.01 || (z[6] && alt >= z[6].from)) return;
    // 段5：はじめの 35% で空いっぱいに近づき、そのあと 足もとへ流れて消える（■ 前は、ここから先ずっと同じ月の前だった）
    var k = alt < z[5].from ? clamp((alt - z[3].from) / Math.max(1, z[5].from - z[3].from), 0, 1) : 1 + clamp(out / 0.35, 0, 1), away = clamp((out - 0.42) / 0.5, 0, 1);
    var m = Art.need(id) || Art.spr[id], size = (k <= 1 ? 66 + 170 * k * k : 236 + 330 * (k - 1)) * u * (id === 'saturn' || id === 'galaxyBig' ? 1.35 : 1), kk = Math.min(k, 1), e = kk * kk * (3 - 2 * kk), fx = 0.66 - 0.36 * e;
    var mx = geo.left + geo.vis * (geo.flip ? 1 - fx : fx), my = geo.h * (0.2 + 0.11 * e) + (k > 1 ? (k - 1) * 40 * u : 0) + Math.sin(time * 0.6) * 3 * u + away * away * (geo.h * 0.75 + size * 0.6), gl = size * (k > 1 ? 0.66 : 0.9);
    ctx.globalAlpha = 0.5 * a * T.GLOW_SCALE;
    ctx.drawImage(Art.spr.glowWarm, mx - gl, my - gl, gl * 2, gl * 2);
    ctx.globalAlpha = a;
    ctx.drawImage(m, mx - size / 2, my - size / 2, size, size * (m.h && m.w ? m.h / m.w : 1));
    ctx.globalAlpha = 1;
  }

  // 雲の層。layer 1 = 遠く（うすい色の雲）、2 = 手前（かげのついた雲）。f = 流れる割合、cell = 1ますの高さ(px)、sc = 大きさ
  function drawCloudLayer(layer, f, cell, sc, al, wind, extra) {
    var w = geo.w, h = geo.h, u = geo.u, dir = geo.flip ? 1 : -1, sp = Art.spr, l = cur().look, tint = l.cloud, n = tint ? l.n || 0 : 0;
    if (!n) return;
    var scroll = S.camPx * u * f + S.drift * extra, night = tint === 'night', k0 = Math.floor((scroll - 140 * u) / cell), k1 = Math.floor((scroll + h + 140 * u) / cell), k, i;
    var set = layer === 1 ? sp.cloudFar[tint] : sp.cloud[tint], wisp = tint === 'dusk' ? sp.cirrusDusk : night ? sp.cirrusNight : sp.cirrusDay;
    for (k = k0; k <= k1; k++) {
      if (k < 0) continue;
      for (i = 0; i < n; i++) {
        var r = hash(k, i, layer), r2 = hash(k, i + 9, layer), r3 = hash(k + 3, i, layer + 5);
        var useWisp = tint === 'candy' || tint === 'leaf' ? false : r3 > (night ? 0.78 : tint === 'dusk' ? 0.62 : 0.86);
        var spr = useWisp ? wisp : set[(r3 * 97 | 0) % set.length], cw = spr.w * sc * u * (0.7 + r2 * 0.7) * (useWisp ? 1.1 : 1), chh = cw * spr.h / spr.w, span = w + cw * 2;
        // 横の流れ：ふだんは弱い風、星にのってすべっている間は速く流れる（マフラーがなびく向きと同じ）
        var x = ((r * span + dir * S.windX * wind * u * (0.75 + r2 * 0.5)) % span + span) % span - cw, y = h - (k * cell + r2 * cell * 0.8 - scroll);
        ctx.globalAlpha = al;
        ctx.drawImage(spr, x, y - chh / 2, cw, chh);
      }
    }
    ctx.globalAlpha = 1;
  }

  // 雲の海：2問目のあと、画面の上に雲の層が見えてきて、3問目でつきぬける。そのあとは足もとにひろがって、ゆっくり遠ざかる
  var SEA_AT = 23;               // 何段目にあるか（出発の町と雲の海の進みは S.camPx ＋ S.scenePx。はじめの3問で 10 → 19 → 28 段。tune.js の LIFT_SCENE）
  function drawSea() {
    if (!(T.SKY_SEA > 0)) return;
    var la = W.a.look.sea, lb = W.b.look.sea, up = null, i, z = bands();
    if (!la && !lb) { for (i = W.i + 1; i < z.length && !up && i < W.i + 2; i++) up = z[i].look.sea; if (!up || S.zoneIdx > 0) return; la = lb = up; }      // まだ下にいるとき：上の段の雲の色で見せておく
    var u = geo.u, h = geo.h, d = (S.camPx + S.scenePx - SEA_AT * T.STEP_PX) * u, sea = Art.spr.sea, bandH = sea.day.h * u * 1.16, y = d < 0 ? h * 0.62 + d : h * 0.62 + h * 0.3 * (1 - Math.exp(-d * 0.16 / (h * 0.3)));
    if (S.zoneIdx > 0 && d < 0) y = h * 0.62;
    if (y > h + 4 || y + bandH * 1.3 < 0) return;
    if (la === lb) seaBand(sea[la], y, 1); else { if (la) seaBand(sea[la], y, lb ? 1 : 1 - W.k); if (lb) seaBand(sea[lb], y, W.k); }
    ctx.globalAlpha = 1;
  }
  function seaBand(img, y, a) {
    var u = geo.u, dir = geo.flip ? 1 : -1, sw = img.w * u * 1.16, sh = img.h * u * 1.16, off = ((dir * S.windX * 0.5 * u) % sw + sw) % sw, k;
    ctx.globalAlpha = a;
    for (k = 0; k * sw - off < geo.w; k++) ctx.drawImage(img, k * sw - off, y, sw + 1, sh);
  }

  // 地球のふち（宇宙の入口の絵）：足もとに大きな弧と、うすい大気の光
  function drawLimb() {
    var a = weight('limb'), u = geo.u, sp = Art.spr.earthLimb;
    if (a <= 0.01) return;
    var w = Math.max(geo.vis * 1.25, sp.w * u), hh = w * sp.h / sp.w;
    ctx.globalAlpha = a;
    ctx.drawImage(sp, geo.left + geo.vis / 2 - w / 2, geo.h - hh * 0.62 + (1 - a) * hh * 0.5, w, hh);
    ctx.globalAlpha = 1;
  }

  // 出発の場所：1問ごとに小さくなる（1問目で半分、2問目で4分の1）。3問目の雲で見えなくなる
  var BASE = { town: '#3f9d55', candy: '#7a4320', island: '#0f6cc0', snowmt: '#cfe4f8', forest: '#123f3a', city: '#0f1238', port: '#123a92' };
  function drawGround() {
    var id = S.way ? S.way.ground : 'town', g = Art.ground[id], u = geo.u, h = geo.h, q = (S.camPx + S.scenePx) / (28 * T.STEP_PX);
    if (!g || q >= 1.02 || S.zoneIdx > 1) return;
    var s = Math.exp(-2.1 * q), e = clamp(q * 1.7, 0, 1), y = geo.foot + 62 * u + (h * 0.885 - geo.foot - 62 * u) * (1 - (1 - e) * (1 - e)), w = Math.max(geo.vis * 1.08, 860 * u) * s, gh = w * g.h / g.w, x = geo.left + geo.vis * 0.42 - w * 0.5, k, n = Math.ceil(geo.w / w) + 1;
    ctx.globalAlpha = clamp((1.02 - q) / 0.2, 0, 1);
    ctx.fillStyle = BASE[id];
    ctx.fillRect(0, y + gh - 2, geo.w, Math.max(0, h - y - gh + 4));
    for (k = -n; k <= n; k++) { if (x + k * w > geo.w || x + (k + 1) * w < 0) continue; ctx.drawImage(g, x + k * w, y, w + 0.6, gh); }
    // 高い所から見るほど、うすく かすむ
    if (q > 0.05) { ctx.globalAlpha *= clamp(q * 0.55, 0, 0.45); ctx.fillStyle = cur().dark ? '#2a357c' : '#e4f4ff'; ctx.fillRect(0, y + gh * 0.1, geo.w, h - y); }
    ctx.globalAlpha = 1;
  }

  // よこの柱（あめのつえ・氷のがけ・大きな木・高いビル・宇宙エレベーター）：足場と同じ速さで下へ流れる。どれだけ のぼったかが、いちばんよく分かる
  function drawPillar() {
    var id = S.way && S.way.pillar, u = geo.u, img = id && Art.spr['pil' + id];
    if (!img || S.scene === 'title') return;
    var w = img.w * u * 0.92, h = img.h * u * 0.92, top = S.pillarTop ? geo.foot - (S.pillarTop - S.camPx) * u : -h, base = geo.foot + 120 * u + S.camPx * u, y;
    if (top > geo.h) return;
    ctx.save();
    if (geo.flip) { ctx.translate(geo.left * 2 + geo.vis, 0); ctx.scale(-1, 1); }
    var x = geo.left - 26 * u, y0 = base - Math.ceil(base / h + 1) * h;
    if (S.pillarTop) { ctx.beginPath(); ctx.rect(x, Math.max(-h, top), w, geo.h + h * 2); ctx.clip(); }
    for (y = y0; y < Math.min(base, geo.h); y += h) if (y + h > Math.max(0, top)) ctx.drawImage(img, x, y, w, h + 0.6);
    ctx.restore();
    // てっぺん：旗のかわりに、星の玉
    if (S.pillarTop && top > -60 * u) { var sx = geo.flip ? geo.left + geo.vis - 26 * u : geo.left + 26 * u, ss = (34 + 3 * Math.sin(time * 4)) * u; ctx.globalAlpha = 0.7; ctx.drawImage(Art.spr.glowWarm, sx - ss * 1.6, top - ss * 1.8, ss * 3.2, ss * 3.2); ctx.globalAlpha = 1; ctx.drawImage(Art.spr.star, sx - ss, top - ss * 1.2, ss * 2, ss * 2); }
  }

  // 空のつぶ：足場のはしごと 1:1 で流れる小さな光（遠くの雲は少ししか流れないので、これが「どれだけ跳んだか」を見せる）。
  // 速く流れるほど、上へ尾をひく（スピード線になる）
  function drawBits(dt, scrollPx) {
    var u = geo.u, h = geo.h, cell = 44 * u, dir = geo.flip ? 1 : -1, k, r, r2, r3, x, y, sz, spr;
    var scroll = S.camPx * geo.u + S.drift;
    var sp = scrollPx / Math.max(dt, 0.001);
    // ◆ 尾の長さは、流れる速さに合わせて：+12m では つぶのまま、+42m で線、大ジャンプで画面の3分の1の線
    var streak = clamp((sp - 1150 * u) * 0.075, 0, 300 * u);
    var k0 = Math.max(2, Math.floor((scroll - 40 * u) / cell)), k1 = Math.floor((scroll + h + (40 * u + streak)) / cell);
    var night = cur().dark, span = geo.vis + 80 * u;
    for (k = k0; k <= k1; k++) {
      r = hash(k, 1, 77); r2 = hash(k, 2, 77); r3 = hash(k, 3, 77);
      x = geo.left + ((r * span + dir * S.windX * u * 1.15) % span + span) % span - 40 * u;
      y = h - (k * cell + r2 * cell * 0.7 - scroll);
      sz = (6 + r3 * 9) * u;
      if (streak > 6 * u) {
        ctx.globalAlpha = clamp(streak / (190 * u), 0.12, 0.7);
        ctx.drawImage(Art.spr.windLine, x - 2.5 * u, y - streak * (0.6 + r3 * 0.8), (4 + 3 * streak / (300 * u)) * u, streak * (0.6 + r3 * 0.8));
      }
      spr = night ? (k % 3 === 0 ? Art.spr.starPale : Art.spr.spark) : (k % 4 === 0 ? Art.spr.spark : Art.spr.dot);
      if (spr === Art.spr.spark) sz *= 1.5;
      ctx.globalAlpha = (0.5 + 0.4 * r2) * (spr === Art.spr.spark ? 0.6 + 0.4 * Math.sin(time * 5 + k) : 1);
      ctx.drawImage(spr, x - sz, y - sz, sz * 2, sz * 2);
    }
    ctx.globalAlpha = 1;
  }

  // 延長で3問ごとに通りすぎるもの（図鑑の なかま）：奥を、大きく ゆっくり横切る。星の粉をひく
  var pas = null;
  function drawPasser(dt) {
    if (!pas) return;
    pas.t += dt;
    var L0 = 5.4, q = pas.t / L0, u = geo.u, spr = Art.zooBig(pas.id, 240), dir = geo.flip ? -1 : 1, s = 250 * u, x, y, i, k;
    if (q >= 1 || !spr) { pas = null; return; }
    k = -0.28 + 1.56 * (q < 0.5 ? 0.5 * Math.pow(q * 2, 0.8) : 1 - 0.5 * Math.pow((1 - q) * 2, 0.8));          // まん中で すこし ゆっくり
    x = geo.left + geo.vis * (dir > 0 ? k : 1 - k); y = geo.h * 0.37 + Math.sin(pas.t * 2.4) * 16 * u;
    for (i = 1; i < 10; i++) { var tx1 = x - dir * (90 + i * 30) * u, ty = geo.h * 0.37 + Math.sin(pas.t * 2.4 - i * 0.35) * 16 * u + (i % 2 ? 26 : -18) * u, ss = (17 - i * 1.2) * u; ctx.globalAlpha = 0.9 * (1 - i / 10); ctx.drawImage(i % 3 ? Art.spr.starSmall : Art.spr.spark, tx1 - ss, ty - ss, ss * 2, ss * 2); }
    ctx.globalAlpha = 0.75; ctx.drawImage(Art.spr.glow, x - s * 0.85, y - s * 0.85, s * 1.7, s * 1.7); ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(pas.t * 1.7) * 0.07); if (dir < 0) ctx.scale(-1, 1); ctx.drawImage(spr, -s / 2, -s / 2, s, s); ctx.restore();
  }

  // 流れ星の絵を、段の色に染めたもの（1回だけ作る）
  var TINT = ['', '#ff8a5c', '#ff8fd2', '#a9a4ff', '#8ff0e0'], tints = {};
  function tinted(k) {
    if (tints[k]) return tints[k];
    var s = Art.spr.meteor, c = document.createElement('canvas'), g; c.width = s.width; c.height = s.height; g = c.getContext('2d');
    g.drawImage(s, 0, 0); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.72; g.fillStyle = TINT[k]; g.fillRect(0, 0, c.width, c.height);
    return (tints[k] = c);
  }
  // 流れ星モードの空：金色のもやと、ななめに降る流れ星
  function drawFever(dt) {
    var on = S.gear >= T.FEVER && (S.scene === 'play' || S.scene === 'pause') ? 1 : 0;
    feverA += (on - feverA) * (1 - Math.exp(-dt * (on ? 5 : 2.5)));
    if (feverA < 0.02) return;
    var u = geo.u, w = geo.w, h = geo.h, i, lv = clamp(S.gear - T.FEVER, 0, 4), m = lv ? tinted(lv) : Art.spr.meteor, n = T.FEVER_METEORS + 3 * lv;      // ★ ×5 から先：段ごとに 流れ星がふえて 速くなり、色が変わる（金 → 赤 → 桃 → 青むらさき → 虹）
    var bp = NB.Sfx.beatPhase(), beat = bp == null ? 0.5 : (1 - bp) * (1 - bp);
    // 光を足す（夜の空に金色をふつうに重ねると、にごった色になる）
    // 延長フライト中は、あかね色のふち（frame の最後）にまかせる。光を足す広い面を2枚重ねると重い
    // 暗い空（星空より上）では出さない（黒に金色を広く足すと、茶色くにごる。流れ星と、後ろの光の輪で見せる）
    var fog = cur().dark ? 0 : 1;
    if (!S.over && fog > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = feverA * (0.46 + 0.22 * beat) * T.GLOW_SCALE * fog;
      ctx.drawImage(Art.spr.goldFog, 0, 0, 8, 128, 0, h * 0.5, w, h * 0.5);
      ctx.globalCompositeOperation = 'source-over';
    }
    // ななめ（左下へ 38°）に降る。細い絵を回して描く
    var ang = geo.flip ? -0.66 : 0.66, ca = Math.cos(ang), sa = Math.sin(ang);
    for (i = 0; i < n; i++) {
      var sp = (0.5 + hash(i, 4, 21) * 0.55) * (1 + 0.22 * lv), ph = (time * sp + hash(i, 9, 21)) % 1;
      var len = (170 + hash(i, 2, 21) * 190) * u, run = (h + len) * 1.25 * ph;
      var x = geo.left + geo.vis * (0.2 + hash(i, 6, 21) * 1.15) - sa * run, y = -len * 0.3 + ca * run;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.globalAlpha = feverA * (0.45 + 0.5 * hash(i, 8, 21)) * Math.sin(ph * Math.PI);
      ctx.drawImage(lv === 4 ? tinted(1 + i % 4) : m, -(7 + lv) * u, -len, (14 + 2 * lv) * u, len);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 風の線：世界が速く流れるほど長く・多く
  function drawWind(dt, scrollPx) {
    // （ラストスパートの間は、いつも多め）
    var u = geo.u, sp = scrollPx / Math.max(dt, 0.001), i, l, ws = clamp((sp / u - 1300) / 3400, 0, 1.3), want = Math.round(ws * 14) + (S.gear >= 4 && S.ch.mode === 'fly' ? S.gear - 3 : 0) + (S.phase === 'spurt' && S.scene === 'play' ? 4 : 0);      // ◆ ws ＝ 風の強さ：+12m（いちばん速い所で 1,300px/秒）では 0、+42m で 0.4、大ジャンプで 1
    while (windLines.length < want) windLines.push({ x: geo.left + Math.random() * geo.vis, y: (Math.random() * 1.3 - 0.3) * geo.h, v: 0.8 + Math.random() * 0.6, s: 0.5 + Math.random() });
    for (i = windLines.length - 1; i >= 0; i--) {
      l = windLines[i];
      l.y += (Math.max(sp, 0) * 1.25 + 420 * u) * l.v * dt;
      if (l.y > geo.h + 80 * u) { if (windLines.length > want) { windLines.splice(i, 1); continue; } l.y = -80 * u; l.x = geo.left + Math.random() * geo.vis; }
      var len = (26 + 330 * ws) * u * l.s;
      ctx.globalAlpha = 0.1 + 0.55 * Math.min(1, ws);
      ctx.drawImage(Art.spr.windLine, l.x, l.y - len, (4 + 5 * ws) * u, len);
    }
    ctx.globalAlpha = 1;
  }

  NB.Sky = {
    init: function (o) { ctx = o.ctx; geo = o.geo; Art = NB.Art; T = NB.Tune; S = NB.Game.S; },
    // いちばん奥：空 → 太陽 → 星 → 動くもの → ゴールの星
    far: function (dt, t) {
      time = t;
      frameDt = S.scene === 'play' ? dt : 0;
      blend();
      overSky(dt);
      // 結果の画面の間に、つぎの道の出発の夜空を作っておく（再発射の瞬間に止まらないように）
      if (S.scene === 'result' && !(S.ending > 0) && S.nextWay) { var nw = NB.Ways.get(S.nextWay), nl = nw.looks[nw.tiers[0]]; if (nl.dark) backOf({ id: nw.tiers[0], look: nl }, cur().dark ? cur().id : '', true); }
      drawSky();
      drawSun();
      drawStars();
      drawFx();
      drawGoal();
    },
    // オーロラ（zonefx.js）より手前
    mid: function (dt, t) {
      var u = geo.u;
      time = t;
      drawCloudLayer(1, 0.12, 230 * u, 1.18, 1, 0.4, 0.25);
      drawPut();
      drawPasser(dt);
      drawLimb();
      drawGround();
      drawSea();
      drawPillar();
      drawFever(dt);
      drawCloudLayer(2, 0.4, 270 * u, 0.9, 0.96, 0.75, 0.6);
    },
    near: function (dt, t, scrollPx) {
      time = t;
      drawBits(dt, scrollPx);
      drawWind(dt, scrollPx);
    },
    passer: function (id) { pas = id ? { id: id, t: 0 } : null; },
    over: function () { return ov.k; },
    fever: function () { return feverA; },
    dark: function () { return !!cur().dark; },                  // 夜の絵か（光の重ね方・粒の色を変える）
    look: function () { return cur().look; },
    base: function (id) { return BASE[id]; },                     // 地面の絵の、下につづく色（タイトルの絵が使う）
    weight: weight,
    // 夜の空の背景（まちの道の 'stars'・'galaxy'）。タイムアタックの空（drillview.js）が使う
    night: function (id) { var l = NB.Ways.get('machi').looks; return backOf({ id: l[id] ? id : 'stars', look: l[id] || l.stars }, ''); },
  };
})();
