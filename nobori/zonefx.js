/*
 * ほしのぼり — 高度ゾーンのしかけ（spec §9-2。ゾーンごとに「色以外のもの」を1つ）。絵と飛び方だけで、高さ・ギアの数字は変えない。
 *   町の空   気球・かもめ（sky.js）
 *   雲の上   にじの足場：跳びうつる先の足場に、にじがかかる（足もとには、つきぬけた雲の海。sky.js）
 *   夕やけ   追い風：わたり鳥がいっしょに飛ぶ。続けて正解するほど群れが大きくなる（ミスで ちる）
 *   星空     星座の道：跳んだ跡が星になって、線でつながる
 *   オーロラ 光の帯：ギアが高いほど大きくゆれ、正解のたびに明るくなる
 *   月       ふわふわジャンプ：低重力（game.js の launch）。大きな月が近づいてきて、下に地球が見える
 * render.js の frame() から、back（空のすぐあと。月・地球・オーロラ＝雲より奥）と draw（雲のあと。にじ・星座の道・わたり鳥）で呼ばれる。
 * 月は星空のゾーンから小さく見えはじめ、登るほど大きくなる（「あそこまで行きたい」）。量は tune.js の上限で落とせる。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var R, geo, Art, T, S, Sky;
  var bows = [];                 // にじ { alt, x }
  var trail = [];                // 星座の点 { alt, x }
  var birds = [];                // わたり鳥 { x, y, ph }（画面上の位置。群れの形へ寄っていく）
  var kick = 0;                  // 正解の直後の明るさ（オーロラ・鳥のはばたき）
  var dest = null;               // たびの行き先 { id, frac }（月に着いた子だけ）
  var lastStats = null;

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function zoneIndex(id) { var z = S.zones.list, i; for (i = 0; i < z.length; i++) if (z[i].id === id) return i; return -1; }
  // そのゾーンの濃さ（0〜1）。境目の手前からふわっと入り、次のゾーンに入ると消える
  function fade(id) {
    var z = S.zones.list, i = zoneIndex(id), B = S.zones.blend, a;
    if (i < 0) return 0;
    a = clamp((S.camAlt - (z[i].from - B)) / B, 0, 1);
    if (i + 1 < z.length) a *= 1 - clamp((S.camAlt - z[i + 1].from) / B, 0, 1);
    return a;
  }
  function screenY(alt) { return geo.foot - (alt - S.camAlt) * geo.ppm; }

  function drawBows(ctx, a) {
    var u = geo.u, rb = Art.spr.rainbow, w = rb.w * u * 0.62, h = rb.h * u * 0.62, i, y;
    for (i = bows.length - 1; i >= 0; i--) {
      y = screenY(bows[i].alt);
      if (y - h > geo.h + 20 * u) { bows.splice(i, 1); continue; }
      ctx.globalAlpha = 0.85 * a;
      ctx.drawImage(rb, bows[i].x - w / 2, y - h * 0.62, w, h);
    }
    ctx.globalAlpha = 1;
  }

  function drawBirds(ctx, a, dt, time) {
    var u = geo.u, dir = geo.flip ? 1 : -1, want = S.scene === 'play' ? Math.min(T.SUNSET_BIRDS, 1 + Math.floor(S.combo / 2)) : Math.min(birds.length, 3), i, b;
    var lx = geo.cx + dir * 150 * u, ly = geo.foot - S.ch.y * geo.h - 150 * u;
    while (birds.length < want) birds.push({ x: geo.cx + dir * (geo.vis * 0.9 + Math.random() * 80 * u), y: ly + (Math.random() - 0.5) * 200 * u, ph: Math.random() * 6 });
    for (i = birds.length - 1; i >= 0; i--) {
      b = birds[i];
      var row = Math.floor((i + 1) / 2), side = i % 2 ? 1 : -1;
      // 群れの形（V の字。先頭はキャラクターの少し後ろ）。数が減ったら、後ろへ流れて消える
      var tx = i < want ? lx + dir * row * 40 * u : b.x + dir * 900 * u, ty = i < want ? ly + side * row * 27 * u + Math.sin(time * 1.4 + b.ph) * 8 * u : b.y;
      b.x += (tx - b.x) * (1 - Math.exp(-dt * (i < want ? 2.6 : 0.9)));
      b.y += (ty - b.y) * (1 - Math.exp(-dt * 2.6));
      if (i >= want && Math.abs(b.x - geo.cx) > geo.vis) { birds.splice(i, 1); continue; }
      var flap = Math.sin(time * (7 + 6 * kick) + b.ph) > 0, spr = flap ? Art.spr.birdA : Art.spr.birdB, s = (1 - row * 0.06) * u;
      ctx.globalAlpha = a;
      ctx.drawImage(spr, b.x - spr.w * s / 2, b.y - spr.h * s / 2, spr.w * s, spr.h * s);
    }
    // 追い風の線（横に流れる）
    ctx.save();
    ctx.rotate(Math.PI / 2);
    for (i = 0; i < 5; i++) {
      var ph = (time * (0.5 + 0.13 * i) + i * 0.37) % 1, len = (120 + 40 * i) * u;
      var wx = dir < 0 ? geo.left + geo.vis * (1.1 - 1.3 * ph) : geo.left + geo.vis * (-0.1 + 1.3 * ph), wy = geo.h * (0.16 + 0.15 * i);
      ctx.globalAlpha = 0.3 * a * Math.sin(ph * Math.PI);
      ctx.drawImage(Art.spr.windLine, wy, -wx - len / 2, 4 * u, len);     // 回してあるので (x, y) → (y, −x)
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawTrail(ctx, a, time) {
    var u = geo.u, i, p, q, n = trail.length;
    if (!n) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6 * u;
    ctx.strokeStyle = 'rgba(220,230,255,' + (0.7 * a).toFixed(3) + ')';
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      p = trail[i];
      if (i === 0) ctx.moveTo(p.x, screenY(p.alt)); else ctx.lineTo(p.x, screenY(p.alt));
    }
    // さいごの点から、いまのキャラクターまで（のびていく線）
    if (S.scene === 'play') ctx.lineTo(geo.cx + S.ch.x * u, geo.foot - S.ch.y * geo.h - 30 * u);
    ctx.stroke();
    for (i = 0; i < n; i++) {
      q = trail[i];
      var s = (17 + 4 * Math.sin(time * 3 + i * 1.7)) * u, y = screenY(q.alt);
      if (y > geo.h + 30 * u) continue;
      ctx.globalAlpha = a * 0.55;
      ctx.drawImage(Art.spr.glow, q.x - s, y - s, s * 2, s * 2);
      ctx.globalAlpha = a;
      ctx.drawImage(Art.spr.starSmall, q.x - s / 2, y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    while (trail.length && screenY(trail[0].alt) > geo.h * 1.6) trail.shift();
  }

  // オーロラ：よこにつながる「光の布」の絵を、たてに切って波の形にならべる。となりどうしは ずらし（せん断）でつなぐので、
  // つなぎ目に段ができない。布の絵そのものも、ゆっくり横へ流れる（すじが ゆらめく）
  // オーロラ：光のカーテン。よこにつながる絵を n 枚に切り、となりと高さをつないで（ななめにずらして）波うたせる。
  // 広い面を、ななめにずらしながら直接ぬると重いので、小さな紙（512×160）に先に描いて、それを1回だけ引きのばして写す。
  // （もとの絵も よこ 512 なので、よこの細かさは変わらない。たては なめらかな ぼかしなので、あらくてよい）
  var AW = 512, AH = 160, aur = null, aurG = null;
  function drawAurora(ctx, a, time) {
    var u = geo.u, n = clamp(T.AURORA_SEG | 0, 4, 32), bands = T.AURORA_BANDS, g = S.scene === 'play' ? S.gear : 2, b, i;
    if (!aur) { aur = document.createElement('canvas'); aur.width = AW; aur.height = AH; aurG = aur.getContext('2d'); }
    var bp = NB.Sfx.beatPhase(), beat = bp == null ? 0.5 : (1 - bp) * (1 - bp);
    var amp = (26 + 9 * g + 30 * kick) * u, h = geo.h, RH = h * 0.82, ky = AH / RH;
    aurG.setTransform(1, 0, 0, 1, 0, 0);
    aurG.clearRect(0, 0, AW, AH);
    for (b = 0; b < bands; b++) {
      var spr = b % 2 ? Art.spr.auroraB : Art.spr.auroraA, half = spr.width / 2, srcW = half / n;
      var base = h * (0.03 + 0.19 * b), hh = h * (0.37 + 0.03 * b) * (0.9 + 0.04 * g) * ky;
      var scroll = ((time * (9 + 6 * b) + b * 170) % half + half) % half;
      var w1 = time * (0.5 + 0.17 * b) + b * 2.1, w2 = time * 1.3 + b;
      aurG.globalAlpha = clamp(0.62 + 0.07 * g + 0.2 * kick + 0.07 * beat, 0, 1);
      var y0 = (base + Math.sin(w1) * amp + Math.sin(w2) * amp * 0.4) * ky, y1, x0 = 0, x1;
      for (i = 0; i < n; i++) {
        y1 = (base + Math.sin(w1 + (i + 1) * 5.2 / n) * amp + Math.sin(w2 + (i + 1) * 12.4 / n) * amp * 0.4) * ky;
        x1 = Math.round((i + 1) * AW / n);                 // つなぎ目は、点のさかいめにそろえる（すきまも重なりも出ない）
        aurG.setTransform(1, (y1 - y0) / (x1 - x0), 0, 1, x0, y0);
        aurG.drawImage(spr, scroll + i * srcW, 0, srcW, spr.height, 0, 0, x1 - x0, hh);
        y0 = y1; x0 = x1;
      }
    }
    ctx.globalAlpha = a;
    ctx.drawImage(aur, geo.left, 0, geo.vis, RH);
    ctx.globalAlpha = 1;
  }

  // めざす月：星空で小さく見えはじめ、オーロラで大きくなり、月のゾーンでは空いっぱいに近づく。下には地球
  function drawMoon(ctx, time) {
    var z = S.zones.list, u = geo.u, n = z.length;
    if (n < 6) return;
    var a = Sky.into(3, 2), alt = S.camAlt;
    if (a <= 0.01) return;
    // 近づき具合：星空の入口 0 → 月の入口 1 → その先 2 まで
    var k = alt < z[5].from ? clamp((alt - z[3].from) / Math.max(1, z[5].from - z[3].from), 0, 1)
      : 1 + clamp((alt - z[5].from) / Math.max(40, S.zones.ref * 0.3), 0, 1);
    var m = Art.spr.moonBig;
    var size = (k <= 1 ? 70 + 150 * k * k : 220 + 330 * (k - 1)) * u;
    // 小さいうちは、高度・ギアの表示にかくれない 上のまん中より（遠くに ぽつんと見える）。近づくにつれて、左上で大きくなる
    var kk = Math.min(k, 1), e = kk * kk * (3 - 2 * kk), fx = 0.68 - 0.38 * e;
    var mx = geo.left + geo.vis * (geo.flip ? 1 - fx : fx);
    var my = geo.h * (0.115 + 0.145 * e) + (k > 1 ? (k - 1) * 40 * u : 0) + Math.sin(time * 0.6) * 3 * u;
    ctx.globalAlpha = 0.55 * a * T.GLOW_SCALE;
    // 光の輪は、月のまわりだけ（月より ずっと大きくぬると、それだけで画面いっぱいの面になって重い）
    var gl = size * (k > 1 ? 0.66 : 0.9);
    ctx.drawImage(Art.spr.glowWarm, mx - gl, my - gl, gl * 2, gl * 2);
    ctx.globalAlpha = a;
    ctx.drawImage(m, mx - size / 2, my - size / 2, size, size);
    // 地球（月のゾーン）：ふちから、丸い星へ
    var e = Sky.into(5);
    if (e > 0.01) {
      var es = (230 - 60 * clamp(k - 1, 0, 1)) * u, ex = geo.flip ? geo.left + geo.vis * 0.74 : geo.left + geo.vis * 0.26;
      ctx.globalAlpha = e;
      ctx.drawImage(Art.spr.earthBig, ex - es / 2, geo.h * (0.86 + 0.05 * clamp(k - 1, 0, 1)) - es / 2 + (1 - e) * 80 * u, es, es);
    }
    ctx.globalAlpha = 1;
  }

  function destNow() {
    var t = NB.Collect && S.save && S.profile ? NB.Collect.tabi(S.save, S.profile.grade) : null;
    return t && t.lap > 0 ? { id: t.dest, frac: t.frac } : null;
  }
  // たびの行き先（月に着いたあと）：火星・木星・土星…が、夜の空に小さく見える。たびが進むほど大きくなる（回ごとに少しずつ近づく）。
  // 月（1プレイでめざす場所。左へ大きくなっていく）とも、とんでいるキャラクターとも重ならない 外がわに。まだ月に着いていない子には出ない
  function drawDest(ctx, time) {
    if (!dest) return;
    var a = Sky.into(3), u = geo.u, s = (70 + 120 * dest.frac) * u, x = geo.left + geo.vis * (geo.flip ? 0.14 : 0.86), y = geo.h * 0.22 + Math.sin(time * 0.5) * 5 * u;
    if (a <= 0.01) return;
    ctx.globalAlpha = 0.45 * a * T.GLOW_SCALE;
    ctx.drawImage(Art.spr.glow, x - s, y - s, s * 2, s * 2);
    ctx.globalAlpha = a;
    ctx.drawImage(Art.dest(dest.id), x - s / 2, y - s * 0.5, s, s);
    ctx.globalAlpha = 1;
  }

  NB.ZoneFx = {
    init: function () { R = NB.Render; geo = R.geo; Art = NB.Art; T = NB.Tune; S = NB.Game.S; Sky = NB.Sky; },

    // 雲より奥：オーロラ・月と地球
    back: function (dt, time) {
      if (!S.zones || !geo.w) return;
      if (S.stats !== lastStats) { lastStats = S.stats; bows.length = 0; trail.length = 0; birds.length = 0; kick = 0; dest = destNow(); }   // 新しい回
      kick = Math.max(0, kick - dt * 1.8);
      var ctx = R.ctx(), a;
      if (S.camAlt < S.zones.list[1].from - S.zones.blend) return;          // 町の空
      // 月は、オーロラより手前に描く（めざす場所なので、光のカーテンにすけて ぼやけないように）
      if ((a = fade('aurora')) > 0.01) drawAurora(ctx, a, time);
      drawMoon(ctx, time);
      drawDest(ctx, time);
    },
    // 雲より手前：にじ・星座の道・わたり鳥
    draw: function (dt, time) {
      if (!S.zones || !geo.w) return;
      var ctx = R.ctx(), a;
      if (S.camAlt < S.zones.list[1].from - S.zones.blend) return;
      if ((a = fade('cloud')) > 0.01 || bows.length) drawBows(ctx, Math.max(a, 0.01));
      if ((a = fade('stars')) > 0.01 || trail.length) drawTrail(ctx, Math.max(a, 0.01), time);
      if ((a = fade('sunset')) > 0.01 || birds.length) drawBirds(ctx, Math.max(a, 0.01), dt, time);
    },

    // 正解の瞬間（render.js の correct から）。x・y＝ふみきった所（画面上）
    correct: function (o, x, y) {
      if (!S.zones || S.scene !== 'play') return;
      var id = S.zones.list[S.zoneIdx].id, u = geo.u;
      kick = 1;
      if (id === 'cloud' && !o.item.light) {
        // 跳びうつる先の足場（S.alt はもう次の高さ）に、にじがかかる
        bows.push({ alt: S.alt, x: geo.cx + S.ch.xT * u });
        if (bows.length > T.CLOUD_BOWS) bows.shift();
      } else if (id === 'stars') {
        trail.push({ alt: S.camAlt + (geo.foot - y) / geo.ppm, x: x });
        if (trail.length > T.STARS_LINE) trail.shift();
      }
    },
    // ミス：わたり鳥が ちる（S.combo が 0 になるので、次のフレームで後ろへ流れていく）
    _state: function () { return { bows: bows.length, trail: trail.length, birds: birds.length }; },
  };
})();
