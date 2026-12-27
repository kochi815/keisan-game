/*
 * ほしのぼり — 空と遠くの層を描く。render.js の frame() から、奥から順に far → （zonefx.js の back）→ mid → near と呼ばれる。
 *   far  空の色（夜は、星・天の川・星座まで入れた1まいの背景）・太陽と光のすじ／夕日・またたく星
 *   mid  遠くの雲・雲の海・地球のふち・町・ながれ星モードの空・手前の雲（気球・かもめ）
 *   near 空のつぶ（登った m と 1:1 で流れる）・風の線
 * 空の色が変わる境目は、その子の基準高度から決めたゾーン（NB.Game.S.zones。meta.js）。
 * ゾーンごとの見もの：町の空＝町・気球・かもめ／雲の上＝まぶしい太陽と、つきぬけた雲の海／夕やけ＝雲の海にしずむ夕日／
 * 星空＝星座（後半は、空の絵だけが 天の川に変わる）。夕やけも、中ほどで 空の色が赤むらさきの夕ぐれに変わる／オーロラ＝足もとに地球のふち（オーロラの帯は zonefx.js）／月＝大きな月と地球（zonefx.js）。
 * 夜の空は、回ごとに1つ「ちがい」がある（S.look＝通算の回数）：星座の形とならび、星空を通りすぎるもの（ランタン／花火／くじら座／流星群）。
 * 量（またたく星・雲の海の層・流れ星）は tune.js の上限で落とせる。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var ctx, geo, Art, T, S;
  var time = 0;
  var windLines = [];
  var duskT = 0, frameDt = 0;    // 夕やけに入ってからの時間（0〜1。夕日が時計でも しずむ）
  var feverA = 0;                // ギア5「ながれ星モード」の濃さ（0〜1。ふわっと入って、ふわっと出る）

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function hash(a, b, c) {       // 0〜1 の決まった乱数（雲の並びを毎回同じにする）
    var x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return x - Math.floor(x);
  }
  // ゾーンの境目は、その子の基準高度から決めたもの（S.zones。meta.js）
  function zlist() { return S.zones.list; }
  function zoneAt(alt) {
    var z = zlist(), i, k = 0;
    for (i = 0; i < z.length; i++) if (alt >= z[i].from) k = i;
    return k;
  }
  // i 番目のゾーンに「入った度合い」（境目の手前 B からふわっと 0 → 1）
  function into(i, lead) {
    var z = zlist(), B = S.zones.blend * (lead || 1);
    return i < z.length ? clamp((S.camAlt - (z[i].from - B)) / B, 0, 1) : 0;
  }

  // ---------------------------------------------------------------- 空
  // 昼（町の空・雲の上・夕やけ）は、空の色の帯を引きのばすだけ（いちばん軽い）。
  // 夜（星空・オーロラ・月）は、空の色に 敷きつめた星・天の川・星座 を重ねた絵を、画面と同じ大きさで先に作っておき、毎フレームは それを写すだけ
  // （星や天の川を毎回重ねると、広い面を何度もぬることになって重い）。持つのは2まいまで（いまのゾーンと、先に作っておく次のゾーン）。
  // 夜の3つのゾーンは 星のならびが同じなので、境目では空の色だけが変わる
  // 星空は星座（うすい天の川）、後半の「天の川」は星座なしで こい天の川。オーロラと月は星だけ。
  // 星座の形と場所は回ごとに変わる（S.look）
  var NIGHT = { stars: { milky: 0.3, at: 0.44, rot: 0.6, size: 1, con: true }, galaxy: { milky: 1, at: 0.42, rot: 0.75, size: 1.35 },
    aurora: { milky: 0.7, at: 0.44, rot: 0.6, size: 1 }, moon: { milky: 0.7, at: 0.44, rot: 0.6, size: 1 } };
  var CON_AT = [[[0.06, 0.36], [0.5, 0.64], [0.56, 0.1]], [[0.08, 0.6], [0.3, 0.16], [0.62, 0.42]], [[0.1, 0.24], [0.42, 0.5], [0.6, 0.72]]];
  var slots = [{ id: '', key: '', c: null, g: null, step: 0 }, { id: '', key: '', c: null, g: null, step: 0 }], STEPS = 3, starPat = null;
  function keyOf(id) { return id === 'stars' ? id + (S.look % 18) : id; }
  function bands() { return S.zones.sky || S.zones.list; }
  // 背景を1段ずつ描く（0：空の色 → 1：敷きつめた星 → 2：天の川・星座）。先に作っておくときは、1フレームに1段だけ進める
  function paintStep(sl) {
    var cv = ctx.canvas, c = sl.c, id = sl.id, sp = Art.spr, w = geo.w, h = geo.h, u = geo.u, o = NIGHT[id], g, i;
    if (sl.step === 0) {
      if (c.width !== cv.width || c.height !== cv.height) { c.width = cv.width; c.height = cv.height; }
      c.flip = geo.flip;
      sl.g = c.getContext('2d', { alpha: false });
    }
    g = sl.g;
    g.setTransform(cv.width / w, 0, 0, cv.width / w, 0, 0);
    g.globalAlpha = 1;
    if (sl.step === 0) {
      g.drawImage(Art.sky[id], 0, 0, 4, 256, 0, 0, w, h);
    } else if (sl.step === 1) {
      if (!starPat) starPat = ctx.createPattern(sp.starTile, 'repeat');
      g.fillStyle = starPat;
      g.fillRect(0, 0, w, h);
    } else {
      // 天の川（ななめの帯）
      var mk = sp.milky, mw = Math.max(geo.vis * 1.5, h * 1.3) * o.size, mh = mw * mk.h / mk.w;
      g.save();
      g.translate(geo.left + geo.vis * 0.5, h * o.at);
      g.rotate(geo.flip ? o.rot : -o.rot);
      g.globalAlpha = o.milky;
      g.drawImage(mk, -mw / 2, -mh / 2, mw, mh);
      if (id === 'galaxy') { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.75; g.drawImage(mk, -mw * 0.46, -mh * 0.32, mw * 0.92, mh * 0.64); g.globalCompositeOperation = 'source-over'; }
      g.restore();
      // 星座（回ごとに、形とならびが変わる）
      for (i = 0; o.con && i < 3; i++) {
        var at = CON_AT[S.look % 3][i], cs = sp.constel[(S.look + i * 2) % sp.constel.length], cw = cs.w * u * 1.25, chh = cs.h * u * 1.25, fx = geo.flip ? 1 - at[0] : at[0];
        g.globalAlpha = 0.95;
        g.drawImage(cs, geo.left + fx * geo.vis - (geo.flip ? cw : 0), h * at[1], cw, chh);
      }
    }
    sl.step++;
  }
  // id の夜のゾーンの背景。なければ、keep（いま使っているゾーン）ではないほうの1まいを作りなおす。
  // ahead = 先に作っておく呼び方（1回に1段だけ進める。できあがるまでは null）
  function backOf(id, keep, ahead) {
    var cv = ctx.canvas, a = slots[0], b = slots[1], key = keyOf(id), sl = a.key === key ? a : b.key === key ? b : null;
    if (sl && (sl.c.width !== cv.width || sl.c.height !== cv.height || sl.c.flip !== geo.flip)) sl.step = 0;   // 画面の大きさ・向きが変わった
    if (!sl) {
      sl = a.id === keep ? b : a;
      if (!sl.c) sl.c = document.createElement('canvas');
      sl.id = id; sl.key = key; sl.step = 0;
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

  // 空：いまのゾーンの空を全面に。境目の前後（登る道のりの半分をしめる）は、となりのゾーンの「空の色」の帯を上からうすく重ねる。
  // 星が空いっぱいに出るのは、星空に入った瞬間（ゾーンに入った合図の、色の波・ことばと同時）
  function drawSky() {
    var alt = S.camAlt, z = bands(), zi = 0, B = S.zones.blend, w = geo.w, h = geo.h, i;
    for (i = 0; i < z.length; i++) if (alt >= z[i].from) zi = i;
    var cur = z[zi].id, nx = zi + 1 < z.length ? z[zi + 1] : null, bk = NIGHT[cur] ? (S.diving ? ready(cur) : backOf(cur, '')) : null;
    // 境目の前後で、となりの空をどれだけ まぜるか
    var to = null, mix = 0;
    if (nx && alt > nx.from - B) { to = nx.id; mix = clamp((alt - (nx.from - B)) / B, 0, 1) * 0.6; }
    else if (zi > 0 && alt < z[zi].from + B * 0.6) { to = z[zi - 1].id; mix = (1 - clamp((alt - z[zi].from) / (B * 0.6), 0, 1)) * 0.4; }
    ctx.globalAlpha = 1;
    if (bk) {
      ctx.drawImage(bk, 0, 0, w, h);
      if (mix > 0) { ctx.globalAlpha = mix; ctx.drawImage(Art.sky[to], 0, 0, 4, 256, 0, 0, w, h); }
    } else ctx.drawImage(mix > 0 ? mixStrip(Art.sky[cur], Art.sky[to], mix) : Art.sky[cur], 0, 0, 4, 256, 0, 0, w, h);
    // （ラストジャンプで、次のゾーンの空を上から重ねていたのは やめた。夕やけの橙に星空の紺を重ねると、いちばん さいごの絵が灰色ににごった。
    //   ラストジャンプの光は、色の波と 空のまん中からの光だけ。render.js）
    ctx.globalAlpha = 1;
    // 夜のゾーンに近づいたら、背景を先に作っておく（1フレームに1段ずつ。境目で一瞬止まらないように）
    if (nx && NIGHT[nx.id] && alt > nx.from - B * 2) backOf(nx.id, cur, true);
  }

  // 昼の太陽（左上）：光のすじは、細い三角を 12 本ぬる（1まいの大きな絵を回して重ねるより、ぬる面が ずっと少ない）。ゆっくり回る。
  // 夕やけでは、夕日が雲の海へしずんでいく
  var RAY = null, rayGrad = null;
  function drawSun() {
    var u = geo.u, h = geo.h, z = zlist(), alt = S.camAlt, sp = Art.spr, i;
    var day = 1 - into(2), dusk = into(2) * (1 - into(3)), x, y, s;
    if (day > 0.01) {
      x = geo.flip ? geo.left + geo.vis * 0.86 : geo.left + geo.vis * 0.14;
      y = h * 0.2 + alt * geo.ppm * 0.03;
      var bright = 0.75 + 0.25 * into(1);             // 雲の上は まぶしい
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
        s = 280 * u * (0.9 + 0.25 * into(1));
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
      // 夕日は、高さだけでなく時計でも しずむ（考えている間も、少しずつ進む）。夕やけに入ると雲の上に丸く見え、夕ぐれで半分、星空の手前で残り火
      var p = clamp((alt - z[2].from) / Math.max(1, z[3].from - z[2].from), 0, 1);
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

  // 夕ぐれ（夕やけの後半）：一番星が1つ、きらきらと出る。つづいて、星が少しずつ ふえる
  function drawFirstStar(rest) {
    var b = bands(), i, k = -1, a, x, y, s, u = geo.u;
    for (i = 0; i < b.length; i++) if (b[i].id === 'twilight') k = i;
    if (k < 0 || rest <= 0) return;
    a = clamp((S.camAlt - b[k].from) / Math.max(1, S.zones.blend), 0, 1) * rest;
    if (a <= 0) return;
    x = geo.left + geo.vis * (geo.flip ? 0.3 : 0.7); y = geo.h * 0.3; s = (26 + 7 * Math.sin(time * 2.6)) * u;
    ctx.globalAlpha = 0.6 * a;
    ctx.drawImage(Art.spr.glow, x - s * 1.5, y - s * 1.5, s * 3, s * 3);
    ctx.globalAlpha = a;
    ctx.drawImage(Art.spr.spark, x - s, y - s, s * 2, s * 2);
    for (i = 0; i < 12; i++) {
      s = (5 + 5 * hash(i, 4, 51)) * u;
      ctx.globalAlpha = a * (0.35 + 0.4 * (0.5 + 0.5 * Math.sin(time * (1.4 + hash(i, 5, 51)) + i)));
      ctx.drawImage(Art.spr.spark, geo.left + geo.vis * hash(i, 1, 51) - s, geo.h * 0.42 * hash(i, 2, 51) - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  }

  // またたく星（敷きつめた星・天の川・星座は、夜の背景の1まいに入っている。ここは動くものだけ）。
  // 夕やけの終わりには、一番星たちが先に出はじめる（星空に入った瞬間に、空いっぱいの星にかわる）
  function drawStars() {
    var a = into(3), i, w = geo.w, h = geo.h, u = geo.u, sp = Art.spr, n = T.SKY_TWINKLE, x, y, s, tw;
    drawFirstStar(1 - a);
    if (a <= 0) return;
    if (zoneAt(S.camAlt) < 3) {
      for (i = 0; i < 34; i++) {
        s = (3 + hash(i, 5, 31) * 5) * u;
        ctx.globalAlpha = a * (0.45 + 0.5 * hash(i, 2, 31));
        ctx.drawImage(i % 4 ? sp.dot : sp.starPale, hash(i, 3, 31) * w - s, hash(i, 7, 31) * h * 0.8 - s, s * 2, s * 2);
      }
    }
    for (i = 0; i < n; i++) {
      x = hash(i, 3, 1) * w;
      y = hash(i, 7, 2) * h;
      s = (5 + hash(i, 5, 3) * 7) * u;
      tw = 0.5 + 0.5 * Math.sin(time * (1.2 + hash(i, 1, 9) * 2.4) + i * 2.1);
      ctx.globalAlpha = a * tw * tw;
      ctx.drawImage(sp.spark, x - s, y - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  }

  // 星空を通りすぎるもの（回ごとに1つ。S.look）。星空〜オーロラで、雲より奥に出る。絵だけ
  function drawVisitor() {
    var a = into(3) * (1 - into(5)), kind = S.look % 4, u = geo.u, w = geo.vis, h = geo.h, sp = Art.spr, i, k, x, y, s, ph, seed, an, r;
    if (a <= 0.02 || !(T.SKY_VISITOR > 0) || S.scene === 'title') return;
    if (kind === 0) {
      // ランタン：あたたかい灯りが、いくつも ゆっくりのぼっていく
      for (i = 0; i < 8; i++) {
        ph = (time * (0.035 + 0.012 * hash(i, 1, 61)) + hash(i, 2, 61) + S.camAlt * 0.0011 * (0.5 + hash(i, 3, 61))) % 1;
        s = (0.5 + 0.6 * hash(i, 4, 61)) * u;
        x = geo.left + w * ((0.06 + 0.88 * hash(i, 5, 61)) + 0.02 * Math.sin(time * 0.8 + i)); y = h * (1.08 - 1.2 * ph);
        ctx.globalAlpha = a * (0.55 + 0.12 * Math.sin(time * 3 + i));
        ctx.drawImage(sp.glowWarm, x - 48 * s, y - 48 * s, 96 * s, 96 * s);
        ctx.globalAlpha = a;
        ctx.drawImage(sp.lantern, x - sp.lantern.w * s / 2, y - sp.lantern.h * s / 2, sp.lantern.w * s, sp.lantern.h * s);
      }
    } else if (kind === 1) {
      // 花火：遠くで、順番にひらく
      for (k = 0; k < 3; k++) {
        ph = time * 0.42 + k / 3; seed = Math.floor(ph); ph -= seed;
        if (ph > 0.75) continue;
        x = geo.left + w * (0.12 + 0.6 * hash(seed, k, 71)); y = h * (0.2 + 0.34 * hash(seed, k + 5, 71));
        r = (62 + 70 * hash(seed, k + 9, 71)) * u * (1 - Math.pow(1 - Math.min(1, ph / 0.42), 3));
        var fw = sp.hanabi[(seed + k) % 3], fa = a * (ph < 0.3 ? 1 : 1 - (ph - 0.3) / 0.45);
        ctx.globalAlpha = fa * 0.5;
        ctx.drawImage(sp.glow, x - r, y - r, r * 2, r * 2);
        ctx.globalAlpha = fa;
        ctx.drawImage(fw, x - r, y - r + 26 * u * ph * ph, r * 2, r * 2);
      }
    } else if (kind === 2) {
      // くじら座：星と線のくじらが、ゆっくり およいで横切る
      var wh = sp.whale, dir = geo.flip ? -1 : 1;
      s = 1.15 * u;
      ph = (time * 0.028 + 0.1) % 1;
      x = geo.left + w * (geo.flip ? 1.25 - 1.5 * ph : -0.25 + 1.5 * ph); y = h * 0.34 + Math.sin(time * 0.7) * 16 * u;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(dir, 1);
      ctx.rotate(Math.sin(time * 0.7 + 1) * 0.06);
      ctx.globalAlpha = a * 0.95;
      ctx.drawImage(wh, -wh.w * s / 2, -wh.h * s / 2, wh.w * s, wh.h * s);
      ctx.restore();
    } else {
      // 流星群：ななめに、つぎつぎ流れる
      for (i = 0; i < 6; i++) {
        ph = time * (0.3 + 0.12 * hash(i, 1, 81)) + hash(i, 2, 81); seed = Math.floor(ph); ph -= seed;
        if (ph > 0.55) continue;
        r = (150 + 130 * hash(seed, i, 81)) * u; an = geo.flip ? -0.95 : 0.95;
        x = geo.left + w * (0.25 + 0.95 * hash(seed, i + 3, 81)); y = h * (-0.05 + 0.4 * hash(seed, i + 6, 81));
        k = ph / 0.55 * 430 * u;
        ctx.save();
        ctx.translate(x - Math.sin(an) * k, y + Math.cos(an) * k);
        ctx.rotate(an);
        ctx.globalAlpha = a * 0.9 * Math.sin(ph / 0.55 * Math.PI);
        ctx.drawImage(sp.meteor, -6 * u, -r, 12 * u, r);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  // 雲の層。layer 1 = 遠く（うすい色の雲）、2 = 手前（かげのついた雲）。f = 流れる割合、cell = 1ますの高さ(px)、sc = 大きさ
  function drawCloudLayer(layer, f, cell, sc, al, wind, extra) {
    var w = geo.w, h = geo.h, u = geo.u, dir = geo.flip ? 1 : -1, sp = Art.spr;
    var scroll = S.camAlt * geo.ppm * f + S.drift * extra;
    var k0 = Math.floor((scroll - 140 * u) / cell), k1 = Math.floor((scroll + h + 140 * u) / cell), k, i, n;
    // 遠くの層は少ししか流れないので、雲の色合い・種類は「いまいるゾーン」で決める（上のゾーンの雲が先に見えてしまうため）
    var zid = zlist()[zoneAt(S.camAlt)].id, tint = Art.cloudSet(zid), night = tint === 'night';
    var set = layer === 1 ? sp.cloudFar[tint] : sp.cloud[tint];
    var wisp = tint === 'dusk' ? sp.cirrusDusk : night ? sp.cirrusNight : sp.cirrusDay;
    // 雲の数：雲の上がいちばん多い。星空は少しだけ。オーロラと月は、もう雲の上（宇宙）なので出さない
    n = zid === 'stars' ? 1 : night ? 0 : 2;
    if (zid === 'stars') al *= 1 - into(4, 2);
    for (k = k0; k <= k1; k++) {
      if (k < 0) continue;
      for (i = 0; i < n; i++) {
        var r = hash(k, i, layer), r2 = hash(k, i + 9, layer), r3 = hash(k + 3, i, layer + 5);
        // 高い空ほど、もこもこ雲がへって すじ雲になる
        var useWisp = night ? r3 > 0.78 : zid === 'sunset' ? r3 > 0.62 : zid === 'cloud' ? false : r3 > 0.86;
        var spr = useWisp ? wisp : set[(r3 * 97 | 0) % set.length], cw = spr.w * sc * u * (0.7 + r2 * 0.7) * (useWisp ? 1.1 : 1), chh = cw * spr.h / spr.w;
        var span = w + cw * 2;
        // 横の流れ：ふだんは弱い風、星にのってすべっている間は速く流れる（マフラーがなびく向きと同じ）
        var x = ((r * span + dir * S.windX * wind * u * (0.75 + r2 * 0.5)) % span + span) % span - cw;
        var y = h - (k * cell + r2 * cell * 0.8 - scroll);
        ctx.globalAlpha = al;
        ctx.drawImage(spr, x, y - chh / 2, cw, chh);
        if (zid !== 'town' || layer !== 2 || k <= 0) continue;
        if (i === 0 && r3 > 0.42) {
          // 町の空には気球（ゆっくり上下にゆれる）
          var bs = sp[r2 > 0.5 ? 'balloonA' : 'balloonB'], bw = bs.w * u * 0.92;
          ctx.globalAlpha = 0.97;
          ctx.drawImage(bs, (x + span * 0.37) % (w + bw) - bw * 0.5, y - cell * 0.4 + Math.sin(time * 0.8 + k) * 6 * u, bw, bw * bs.h / bs.w);
        } else if (i === 1 && r3 > 0.3) {
          // かもめ（2〜3わ。はばたきながら横切る）
          var gx = ((r2 * span + dir * time * 46 * u) % span + span) % span - 60 * u, gy = y - cell * 0.2, j;
          for (j = 0; j < 3; j++) {
            var gs = sp[Math.sin(time * 6 + k + j * 1.7) > 0 ? 'gullA' : 'gullB'], gw = gs.w * u * (0.62 - j * 0.07);
            ctx.globalAlpha = 0.9;
            ctx.drawImage(gs, gx - dir * j * 34 * u, gy + (j % 2 ? -16 : 12) * u * j + Math.sin(time * 1.3 + j) * 4 * u, gw, gw * gs.h / gs.w);
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // 雲の海：雲の上ゾーンへ下から近づくと、雲の層が上からおりてきて画面を通りすぎ（つきぬける）、
  // そのあとは足もとにひろがって、ゆっくり遠ざかる。夕やけでは夕日の色、星空では夜の色。オーロラの手前で消える
  function drawSea() {
    if (!(T.SKY_SEA > 0) || zlist().length < 5) return;
    var z = zlist(), u = geo.u, h = geo.h, sp = Art.spr, from = z[1].from, d = S.camAlt - from, y, lay, k;
    var bandH = sp.sea.day.h * u * 1.16;
    // 下から近づくとき：町が見えなくなったころ（境目までの残り半分）に、上のはしから入ってくる。手前の層なので、世界より速く流れる
    if (d < 0) y = h * 0.62 + d * geo.ppm * Math.max(0.6, (h * 0.62 + bandH * 1.3) / Math.max(1, from * 0.5 * geo.ppm));
    else y = h * 0.62 + h * 0.3 * (1 - Math.exp(-d * geo.ppm * 0.2 / (h * 0.3)));
    if (y > h + 4 || y + bandH * 1.3 < 0) return;
    var gone = 1 - into(4, 2), dir = geo.flip ? 1 : -1;
    if (gone <= 0.01) return;
    var aDusk = into(2), aNight = into(3);
    for (lay = T.SKY_SEA >= 2 ? 0 : 1; lay < 2; lay++) {
      var far = lay === 0, names = far ? sp.seaFar : sp.sea;
      var sw = names.day.w * u * (far ? 1.0 : 1.16), sh = names.day.h * u * (far ? 1.0 : 1.16);
      var yy = y - (far ? 44 * u : 0), off = ((dir * (S.windX * (far ? 0.25 : 0.5) + (far ? 180 : 0)) * u) % sw + sw) % sw;
      for (k = 0; k * sw - off < geo.w; k++) {
        var xx = k * sw - off;
        if (aDusk < 1) { ctx.globalAlpha = gone; ctx.drawImage(names.day, xx, yy, sw + 1, sh); }
        if (aDusk > 0 && aNight < 1) { ctx.globalAlpha = gone * aDusk; ctx.drawImage(names.dusk, xx, yy, sw + 1, sh); }
        if (aNight > 0) { ctx.globalAlpha = gone * aNight; ctx.drawImage(names.night, xx, yy, sw + 1, sh); }
      }
    }
    ctx.globalAlpha = 1;
  }

  // 地球のふち（オーロラのゾーン。宇宙の入口）：足もとに大きな弧と、うすい大気の光。月のゾーンでは丸い地球にかわる
  function drawLimb() {
    var z = zlist();
    if (z.length < 6) return;
    var a = into(4, 2) * (1 - into(5)), u = geo.u, sp = Art.spr.earthLimb;
    if (a <= 0.01) return;
    var w = Math.max(geo.vis * 1.25, sp.w * u), hh = w * sp.h / sp.w;
    var y = geo.h - hh * 0.62 + (1 - into(4, 2)) * hh * 0.5 + into(5) * hh * 0.6;
    ctx.globalAlpha = a;
    ctx.drawImage(sp, geo.left + geo.vis / 2 - w / 2, y, w, hh);
    ctx.globalAlpha = 1;
  }

  // 空のつぶ：実際に登った m と 1:1 で流れる小さな光（遠くの雲は少ししか流れないので、これが「どれだけ跳んだか」を見せる）。
  // 速く流れるほど、上へ尾をひく（スピード線になる）
  function drawBits(dt, scrollPx) {
    var u = geo.u, h = geo.h, cell = 44 * u, dir = geo.flip ? 1 : -1, k, r, r2, r3, x, y, sz, spr;
    var scroll = S.camAlt * geo.ppm + S.drift;
    var sp = scrollPx / Math.max(dt, 0.001);
    var streak = clamp((sp - 380 * u) * 0.055, 0, 170 * u);
    var k0 = Math.max(2, Math.floor((scroll - 40 * u) / cell)), k1 = Math.floor((scroll + h + 190 * u) / cell);
    var night = zoneAt(S.camAlt) >= 3, span = geo.vis + 80 * u;
    for (k = k0; k <= k1; k++) {
      r = hash(k, 1, 77); r2 = hash(k, 2, 77); r3 = hash(k, 3, 77);
      x = geo.left + ((r * span + dir * S.windX * u * 1.15) % span + span) % span - 40 * u;
      y = h - (k * cell + r2 * cell * 0.7 - scroll);
      sz = (6 + r3 * 9) * u;
      if (streak > 6 * u) {
        ctx.globalAlpha = clamp(streak / (150 * u), 0.15, 0.6);
        ctx.drawImage(Art.spr.windLine, x - 2.5 * u, y - streak * (0.6 + r3 * 0.8), 5 * u, streak * (0.6 + r3 * 0.8));
      }
      spr = night ? (k % 3 === 0 ? Art.spr.starPale : Art.spr.spark) : (k % 4 === 0 ? Art.spr.spark : Art.spr.dot);
      if (spr === Art.spr.spark) sz *= 1.5;
      ctx.globalAlpha = (0.5 + 0.4 * r2) * (spr === Art.spr.spark ? 0.6 + 0.4 * Math.sin(time * 5 + k) : 1);
      ctx.drawImage(spr, x - sz, y - sz, sz * 2, sz * 2);
    }
    ctx.globalAlpha = 1;
  }

  // ギア5「ながれ星モード」の空：金色のもやと、ななめに降る流れ星。ギア4までの空とは別の景色にする
  function drawFever(dt) {
    var on = S.gear >= T.GEAR_MAX && (S.scene === 'play' || S.scene === 'pause') ? 1 : 0;
    feverA += (on - feverA) * (1 - Math.exp(-dt * (on ? 5 : 2.5)));
    if (feverA < 0.02) return;
    var u = geo.u, w = geo.w, h = geo.h, i, m = Art.spr.meteor, n = T.FEVER_METEORS;
    var bp = NB.Sfx.beatPhase(), beat = bp == null ? 0.5 : (1 - bp) * (1 - bp);
    // 光を足す（夜の空に金色をふつうに重ねると、にごった色になる）
    // 延長フライト中は、あかね色のふち（frame の最後）にまかせる。光を足す広い面を2枚重ねると重い
    // 暗い空（星空より上）では出さない（黒に金色を広く足すと、茶色くにごる。流れ星と、後ろの光の輪で見せる）
    var fog = 1 - into(3, 1);
    if (!S.over && fog > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = feverA * (0.46 + 0.22 * beat) * T.GLOW_SCALE * fog;
      ctx.drawImage(Art.spr.goldFog, 0, 0, 8, 128, 0, h * 0.5, w, h * 0.5);
      ctx.globalCompositeOperation = 'source-over';
    }
    // ななめ（左下へ 38°）に降る。細い絵を回して描く
    var ang = geo.flip ? -0.66 : 0.66, ca = Math.cos(ang), sa = Math.sin(ang);
    for (i = 0; i < n; i++) {
      var sp = 0.5 + hash(i, 4, 21) * 0.55, ph = (time * sp + hash(i, 9, 21)) % 1;
      var len = (170 + hash(i, 2, 21) * 190) * u, run = (h + len) * 1.25 * ph;
      var x = geo.left + geo.vis * (0.2 + hash(i, 6, 21) * 1.15) - sa * run, y = -len * 0.3 + ca * run;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.globalAlpha = feverA * (0.45 + 0.5 * hash(i, 8, 21)) * Math.sin(ph * Math.PI);
      ctx.drawImage(m, -7 * u, -len, 14 * u, len);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 出発点の町（0m のすぐ下。すぐに流れて見えなくなる）
  function drawTown() {
    var y = geo.foot + 96 * geo.u + S.camAlt * geo.ppm * 0.55;
    if (y > geo.h + 10) return;
    var t = Art.spr.town, w = Math.max(geo.w, t.w * geo.u * 0.9), th = w * t.h / t.w;
    ctx.drawImage(t, geo.left + geo.vis / 2 - w / 2, y, w, th);
    if (y + th < geo.h) { ctx.fillStyle = '#3f9d55'; ctx.fillRect(0, y + th - 1, geo.w, geo.h - y - th + 2); }
  }

  // 風の線：世界が速く流れるほど長く・多く
  function drawWind(dt, scrollPx) {
    // （ラストスパートの間は、いつも多め）
    var u = geo.u, sp = scrollPx / Math.max(dt, 0.001), i, l, want = clamp(Math.floor(sp / (240 * u)), 0, 9) + (S.gear >= 3 && S.ch.mode === 'fly' ? S.gear - 2 : 0) + (S.phase === 'spurt' && S.scene === 'play' ? 5 : 0);
    while (windLines.length < want) windLines.push({ x: geo.left + Math.random() * geo.vis, y: -Math.random() * geo.h * 0.6, v: 0.8 + Math.random() * 0.6, s: 0.5 + Math.random() });
    for (i = windLines.length - 1; i >= 0; i--) {
      l = windLines[i];
      l.y += (sp * 1.15 + 420 * u) * l.v * dt;
      if (l.y > geo.h + 80 * u) { if (windLines.length > want) { windLines.splice(i, 1); continue; } l.y = -80 * u; l.x = geo.left + Math.random() * geo.vis; }
      var len = clamp(sp * 0.09, 26 * u, 190 * u) * l.s;
      ctx.globalAlpha = clamp(0.1 + sp / (4200 * u), 0.1, 0.5);
      ctx.drawImage(Art.spr.windLine, l.x, l.y - len, 4 * u, len);
    }
    ctx.globalAlpha = 1;
  }

  NB.Sky = {
    init: function (o) { ctx = o.ctx; geo = o.geo; Art = NB.Art; T = NB.Tune; S = NB.Game.S; },
    // いちばん奥：空 → 太陽 → 星
    far: function (dt, t) {
      time = t;
      frameDt = S.scene === 'play' ? dt : 0;
      drawSky();
      drawSun();
      drawStars();
      drawVisitor();
    },
    // 月・オーロラ（zonefx.js）より手前：遠くの雲 → 雲の海 → 地球のふち → 町 → ながれ星モードの空 → 手前の雲
    mid: function (dt, t) {
      var u = geo.u;
      time = t;
      drawCloudLayer(1, 0.1, 230 * u, 1.18, 1, 0.4, 0.25);
      drawSea();
      drawLimb();
      drawTown();
      drawFever(dt);
      drawCloudLayer(2, 0.32, 270 * u, 0.9, 0.96, 0.75, 0.6);
    },
    // 手前の層：空のつぶ（登った m と 1:1 で流れる）と風の線
    near: function (dt, t, scrollPx) {
      time = t;
      drawBits(dt, scrollPx);
      drawWind(dt, scrollPx);
    },
    fever: function () { return feverA; },
    // ながれ星モードの金のもやが出ている空か（星空より下）。ラストスパートの光と重ねないため（render.js）
    dayFog: function () { return into(3, 1) < 0.98; },
    // 夜の空の背景（空の色＋敷きつめた星＋天の川＋星座の1まい絵）。タイムアタックの空（drillview.js）が、本編の星空と同じ絵を使う
    night: function (id) { return backOf(NIGHT[id] ? id : 'stars', ''); },
    zoneId: function (alt) { return zlist()[zoneAt(alt)].id; },
    into: into,
  };
})();
