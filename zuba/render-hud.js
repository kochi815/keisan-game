/*
 * ズバッと！ほしがえし — 戦場の上の表示（星カウンター・いきおい・流星タイムの残り・武将の名前）
 * 前線と はたの数は、戦場の はた3本そのもので見せる（ゲージや数字は出さない）。流星のゲージ・おまもり・前線の棒は なくした（だれも意味が分からなかった）。
 * Canvas に描く（DOM を毎フレームさわらない）。値は ZB.Game.hud を読むだけ。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art, F = ZB.Field, R = ZB.Render, Fx = ZB.Fx;
  var INK = ZB.Ink;
  var PLATE = 'rgba(20,24,74,0.62)';

  function rrect(g, x, y, w, h, r) { Art.tools.rrect(g, x, y, w, h, r); }
  // 札（切り絵の うすい藍の板。上のふちに明るい線を1本）
  function plate(g, x, y, w, h, r, u) {
    rrect(g, x, y, w, h, r); g.fillStyle = PLATE; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 2 * u; g.stroke();
  }

  function outlined(g, text, x, y, px, fill, lw) {
    g.font = Art.font(px, 'impact');
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = lw;
    g.strokeText(text, x, y);
    g.fillStyle = fill;
    g.fillText(text, x, y);
  }

  // しまっている門（小さな絵）
  R.gateIcon = function (g, x, y, k, ajar) {
    g.save(); g.translate(x, y); g.scale(k, k); g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-18, 18); g.lineTo(-18, -4); g.arc(0, -4, 18, Math.PI, 0); g.lineTo(18, 18); g.closePath(); g.strokeStyle = INK; g.lineWidth = 7; g.stroke(); g.fillStyle = '#a8643a'; g.fill();
    g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -22); g.lineTo(0, 18); g.stroke();
    if (ajar) { g.beginPath(); g.moveTo(-5, 18); g.lineTo(-4, -20); g.lineTo(4, -20); g.lineTo(5, 18); g.closePath(); g.fillStyle = '#fff3a0'; g.fill(); g.lineWidth = 2.4; g.stroke(); [-9, 9].forEach(function (d) { g.beginPath(); g.arc(d, 2, 2.4, 0, 6.283); g.fillStyle = '#ffc93c'; g.fill(); g.stroke(); }); } else {
    g.strokeStyle = INK; g.lineWidth = 9; g.beginPath(); g.moveTo(-15, 4); g.lineTo(15, 4); g.stroke(); g.strokeStyle = '#ffc93c'; g.lineWidth = 5; g.stroke(); }
    g.restore();
  };

  var hitT = 0, foeWas = -1;
  function foeBar(g, f, t, x, y, w, u) {
    var h = 64 * u, k = Math.max(0, Math.min(1, f.left / Math.max(1, f.hp))), low = k <= ZB.Tune.strong.low && k > 0, r = 37 * u, bx = x + 62 * u, by = y + 26 * u, bw = w - 72 * u, bh = 31 * u, nm = Art.label(f.name, 'name'), s, i, jx, lv;
    if (foeWas >= 0 && f.left < foeWas) hitT = 1;
    foeWas = f.left; hitT = Math.max(0, hitT - 0.07);
    jx = hitT > 0 ? Math.sin(t * 60) * 4 * u * hitT : 0;
    x += jx; bx += jx;
    plate(g, x, y, w, h, 20 * u, u);
    R.foeA = R.foeA == null || R.foeA < k ? k : R.foeA + (k - R.foeA) * 0.07;
    rrect(g, bx, by, bw, bh, 11 * u); g.strokeStyle = INK; g.lineWidth = 7 * u; g.stroke(); g.fillStyle = '#3a2350'; g.fill();
    if (R.foeA > 0.004) { rrect(g, bx, by, Math.max(20 * u, bw * R.foeA), bh, 11 * u); g.fillStyle = '#fff3c4'; g.fill(); }
    if (k > 0.004) { rrect(g, bx, by, Math.max(20 * u, bw * k), bh, 11 * u); g.fillStyle = low ? (Math.sin(t * 12) > 0 ? '#ffd23c' : '#ff8a2e') : k <= ZB.Tune.strong.half ? '#ff7a2e' : '#f0403a'; g.fill(); rrect(g, bx + 6 * u, by + 5 * u, Math.max(8 * u, bw * k - 12 * u), 6 * u, 3 * u); g.fillStyle = 'rgba(255,255,255,0.42)'; g.fill(); }
    g.fillStyle = 'rgba(27,32,80,0.55)'; g.fillRect(bx + bw * ZB.Tune.strong.half - 1.5 * u, by + 2 * u, 3 * u, bh - 4 * u);      // 半分の しるし
    g.textAlign = 'center'; outlined(g, f.left > 0 ? String(f.left) : ZB.T('strongZeroS'), bx + bw / 2, by + bh / 2 + 1.5 * u, (f.left > 0 ? 25 : 21) * u, f.left > 0 ? '#ffffff' : '#ffe45c', 6 * u); g.textAlign = 'left';
    s = Math.min(0.78 * u, (bw - 60 * u) / nm.w); Art.put(g, nm, bx + nm.w * s / 2 + 4 * u, y + 13 * u, s);
    if (f.lv > 1) { lv = Art.label(ZB.T('strongLv', f.lv), 'noteGold'); s = 0.72 * u; Art.put(g, lv, bx + bw - lv.w * s / 2, y + 13 * u, s); }
    Art.put(g, Art.bossFace(f.look, f.left <= 0 ? 'worry' : low ? 'worry' : ''), x + 29 * u, y + h / 2 + 1 * u, r / 62 * (1 + 0.16 * hitT));
  }

  R.drawHud = function (g, t, W, H, u) {
    var hud = ZB.Game && ZB.Game.hud;
    if (!hud || !hud.show) return;
    // 一時停止ボタン（DOM）は、テンキーから遠いほうの角にある。きき手が左のときは右上なので、そちらを空ける
    var mir = !!R.mirror, x0 = (mir ? 12 : 76) * u, y0 = 10 * u, i, k, x, y, w;

    // ---- 星カウンター（回る数字）。強敵の合戦では出さない：かえした星＝けずった体力なので、同じ場所を 太い体力の棒に
    k = Math.max(0, 1 - hud.starPulse * 6);
    if (!hud.foe) {
      plate(g, x0, y0, 142 * u, 46 * u, 23 * u, u);
      Art.put(g, Art.star, x0 + 25 * u, y0 + 23 * u, 36 * u / 48 * (1 + 0.35 * k));
      g.textAlign = 'left';
      outlined(g, String(hud.stars), x0 + 50 * u, y0 + 24 * u - k * 3 * u, 28 * u, k > 0.05 ? '#ffe45c' : '#ffffff', 6 * u);
    }
    // ---- 強敵の 体力：顔・名前つきの 太い棒。合戦の ぜんぶの一撃で へっていく（白い所＝いま へった ぶん）。のこり1割で あせった顔・棒が点めつ
    if (hud.foe) foeBar(g, hud.foe, t, x0, y0 - 3 * u, W - x0 - (mir ? 74 : 10) * u - 214 * u, u);
    else { R.foeA = null; hitT = 0; foeWas = -1; }
    // ---- 門が まだ しまっている（このままでは 取れない）：おうかんの棒の かわりに「あと ◯もん」
    if (hud.gate && !hud.rushOn && !hud.last && !hud.foe) {
      x = x0 + 150 * u;
      plate(g, x - 2 * u, y0, 162 * u, 46 * u, 23 * u, u);
      R.gateIcon(g, x + 24 * u, y0 + 24 * u, 0.86 * u);
      var gl = Art.label(hud.gate.need <= ZB.Tune.gateMax ? ZB.T('gateS', hud.gate.need) : ZB.T('gateShut'), 'noteGold'); Art.put(g, gl, x + 100 * u, y0 + 24 * u, Math.min(1.15, 108 / gl.w) * u);
    } else
    // ---- おうかん（まだ線が無ければ自己ベスト）までの進み。ふだんは かんむりと細い棒だけ（始まった瞬間から「あと 4369」と出ると、やる気が出ない）。
    // 残りが tune.nearK まで近づいたら、数で言う。こえたら金色の1行に変わる。はじめの2合戦では出さない（hud.goalOn）。星カウンターの右どなり
    if (hud.goalOn && (hud.prevBest > 0 || hud.crown > 0) && !hud.rushOn) {
      x = x0 + 150 * u;
      plate(g, x - 2 * u, y0, 112 * u, 46 * u, 12 * u, u);
      var cr = hud.toCrown > 0;                    // まず おうかんまで（いつも手が届く所にある）。こえたら自己ベストまで
      var goal = cr ? hud.crown : hud.prevBest, rest = cr ? hud.toCrown : hud.toBest;
      if (rest > goal * (cr ? ZB.Tune.nearCrown : ZB.Tune.nearK) && rest > 0 && !(hud.crown > 0 && hud.crownPulse < 1.6)) {
        k = Math.max(0, Math.min(1, 1 - rest / goal));
        if (cr) Art.put(g, Art.crowns[1], x + 20 * u, y0 + 23 * u, 0.7 * u); else Art.put(g, Art.star, x + 20 * u, y0 + 23 * u, 0.5 * u);
        rrect(g, x + 40 * u, y0 + 18 * u, 62 * u, 10 * u, 5 * u); g.fillStyle = 'rgba(255,255,255,0.2)'; g.fill();
        if (k > 0.01) { rrect(g, x + 40 * u, y0 + 18 * u, Math.max(10 * u, 62 * u * k), 10 * u, 5 * u); g.fillStyle = '#ffe45c'; g.fill(); }
      } else if (cr || (hud.toBest > 0 && !(hud.crown > 0 && hud.crownPulse < 1.6))) {
        var tb = Art.label(ZB.T(cr ? 'hudToCrown' : 'hudToBest'), 'note'), left = cr ? hud.toCrown : hud.toBest;
        Art.put(g, tb, x + 54 * u, y0 + 12 * u, Math.min(0.64, 106 / tb.w) * u);
        g.textAlign = 'center'; outlined(g, String(left), x + (cr ? 66 : 54) * u, y0 + 33 * u, (cr && left > 999 ? 20 : 22) * u, '#ffe45c', 5 * u); g.textAlign = 'left';
        if (cr) Art.put(g, Art.crowns[1], x + 16 * u, y0 + 32 * u, 0.56 * u);
      } else if (hud.crown > 0 && hud.crownPulse < 1.6) {        // おうかんの線を こえた：かんむりが ぽんと出る
        k = Math.max(0, 1 - hud.crownPulse * 3);
        Art.put(g, Art.glow, x + 54 * u, y0 + 17 * u, (1.6 + 2 * k) * u); Art.put(g, Art.crowns[1], x + 54 * u, y0 + 17 * u, (0.85 + 1.2 * k) * u);
        var cl = Art.label(ZB.T('hudCrown'), 'noteGold'); Art.put(g, cl, x + 54 * u, y0 + 37 * u, Math.min(0.62, 108 / cl.w) * u);
      } else {
        ZB.T('hudBest').split(' ').forEach(function (s, i) { var l = Art.label(s, 'noteGold'); Art.put(g, l, x + 54 * u, y0 + (13 + 20 * i) * u, Math.min(0.74, 106 / l.w) * u); });
      }
    }

    // ---- いきおい（4つの火）。生まれてはじめての合戦では、1つ目の火がともるまで出さない（はじめは 部品を へらす）
    if (hud.goalOn || hud.ikioi > 0 || hud.old) {
    w = 204 * u; x = W - (mir ? 74 : 10) * u - w;
    plate(g, x, y0, w, 46 * u, 23 * u, u);
    var full = ZB.Game.X.B && ZB.Game.X.B.waza && ZB.Game.X.B.waza.ready && ZB.Game.scene === 'play';      // 満タン：ふちが金に光る（ここを押しても 必殺技が出る。touch.js）
    if (full) { var gp = 0.5 + 0.5 * Math.sin(t * 6); g.globalAlpha = 0.35 + 0.3 * gp; Art.putX(g, Art.glow, x + w / 2, y0 + 23 * u, w / 46, 2.2 * u); g.globalAlpha = 1; rrect(g, x, y0, w, 46 * u, 23 * u); g.strokeStyle = '#ffe45c'; g.lineWidth = (3 + 2 * gp) * u; g.stroke(); }
    // 小5：火が ともったら「勢い」のかわりに「星 ×1.5」。火がふえると 何が得なのか、見れば分かる（数は tune.ikioiMul のまま）
    var lm = hud.ikioi > 0 ? ZB.T('ikioiX', ZB.Tune.ikioiMul[hud.ikioi]) : '', lb = Art.label(lm || ZB.T('ikioi'), lm ? 'noteGold' : 'note');
    Art.put(g, lb, x + 12 * u + lb.w * 0.39 * u, y0 + 23 * u, 0.78 * u);
    for (i = 0; i < 4; i++) {
      var on = i < hud.ikioi, px = x + w - 20 * u - (3 - i) * 21 * u, py = y0 + 23 * u;
      k = on && i === hud.ikioi - 1 ? Math.max(0, 1 - hud.ikioiPulse * 3) : 0;
      var r = (on ? 9.5 : 6.5) * u * (1 + k * 0.8) * (on ? 1 + Math.sin(t * 9 + i) * 0.07 : 1);
      if (on) {                                    // ともった火：切り絵の ほのお（段が上がるほど大きい）。うしろに藍の かげ
        var fk = r / 9.5 * (0.56 + 0.05 * i);
        g.beginPath(); g.moveTo(px, py - r * 1.75); g.quadraticCurveTo(px + r * 1.5, py - r * 0.1, px, py + r * 1.12); g.quadraticCurveTo(px - r * 1.5, py - r * 0.1, px, py - r * 1.75);
        g.fillStyle = INK; g.fill();
        Art.putX(g, Art.flameR, px, py + r * 0.95, fk * (1 + Math.sin(t * 13 + i * 2) * 0.06), fk);
      } else {                                     // まだの火：小さな しずくの あと
        g.beginPath(); g.moveTo(px, py - r * 1.5); g.quadraticCurveTo(px + r * 1.3, py - r * 0.1, px, py + r); g.quadraticCurveTo(px - r * 1.3, py - r * 0.1, px, py - r * 1.5);
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.fill();
      }
    }
    }

    // ---- 流星タイム：数と残り時間
    if (hud.rushOn) {
      if (hud.foe) { g.save(); g.translate(0, 26 * u); }        // 太い体力の棒の下へ
      k = Math.max(0, 1 - hud.rushPulse * 5);
      if (hud.rushGoal) {                          // ゆっくりな子：時計の線のかわりに、灯が goal こ。1問ごとに ともる
        rrect(g, W / 2 - (hud.rushGoal * 27 + 14) * u, 58 * u, (hud.rushGoal * 54 + 28) * u, 54 * u, 27 * u); g.fillStyle = PLATE; g.fill();
        for (i = 0; i < hud.rushGoal; i++) R.lamp(g, W / 2 + (i - (hud.rushGoal - 1) / 2) * 54 * u, 85 * u, 17 * u, i < hud.rushCount, i === hud.rushCount - 1 ? k : 0);
      } else if (hud.rushCount > 0) Art.put(g, Art.label(ZB.T('resQ', hud.rushCount), 'bannerGold'), W / 2, 74 * u, u * (1 + 0.4 * k));      // 1発目から「1もん」。大きな「0」は出さない（点が 0 になったように見えた）
      if (!hud.rushLast && !hud.rushGoal) { rrect(g, W / 2 - 90 * u, 108 * u, 180 * u, 12 * u, 6 * u); g.fillStyle = PLATE; g.fill(); }
      if (hud.rushLast) {                          // 12 秒たった：いま出ている1問が「ラスト1発」（時計は 0 で止まっている）
        var la = Art.label(ZB.T('rushLast'), 'bannerGold');
        Art.put(g, la, W / 2, 128 * u, u * (0.62 + 0.03 * Math.sin(t * 8) + 0.3 * k));
      } else if (!hud.rushGoal) { rrect(g, W / 2 - 90 * u, 108 * u, Math.max(12 * u, 180 * u * hud.rushLeft), 12 * u, 6 * u); g.fillStyle = hud.rushHold ? 'rgba(255,228,92,0.45)' : '#ffe45c'; g.fill(); }
      if (hud.foe) g.restore();
    }

    // ---- おだい（2しゅうめ から）：戦場の左下（ゲージの上）に、小さな札で出しておく。たっせいすると 花まる
    var od = hud.odai;
    if (od) {
      var ot = Art.label(ZB.Text.odai(od), 'note'), ok2 = od.done, cnt2 = od.n > 0 && od.k !== 'quick' && !ok2 && !od.lost ? Art.label(od.k === 'miss' ? ZB.T('odaiNow', od.now) : od.now + ' / ' + od.n, 'noteGold') : null;
      var os = 0.74 * u, ow = 44 * u + ot.w * os + (cnt2 ? cnt2.w * os + 4 * u : 0), ox = mir ? W - 14 * u - ow : 14 * u, oy = H - 70 * u;
      k = Math.max(0, 1 - hud.odaiPulse * 2.2);
      g.globalAlpha = od.lost ? 0.45 : 1;
      plate(g, ox, oy, ow, 32 * u, 16 * u, u);
      if (ok2) { rrect(g, ox, oy, ow, 32 * u, 16 * u); g.strokeStyle = '#ffe45c'; g.lineWidth = 3 * u; g.stroke(); }
      if (k > 0) Art.put(g, Art.glow, ox + 20 * u, oy + 16 * u, 5 * k * u);
      Art.put(g, Art.hanamaru[ok2 ? 1 : 0], ox + 20 * u, oy + 16 * u, (0.74 + 1.3 * k) * u);
      Art.put(g, ot, ox + 36 * u + ot.w * os / 2, oy + 16 * u, os);
      if (cnt2) Art.put(g, cnt2, ox + 38 * u + ot.w * os + cnt2.w * os / 2, oy + 16 * u, os);
      g.globalAlpha = 1;
    }

    // ---- さいごの しょうぶ：灯が n 個。一発で解けたら ともる（まちがえた分は 暗いまま小さく）。need の所に 旗のしるし
    if (hud.last) {
      var q = hud.last, gap2 = 62 * u, lx = W / 2 - gap2 * (q.total - 1) / 2, ly = 106 * u;
      rrect(g, lx - 40 * u, ly - 34 * u, gap2 * (q.total - 1) + 80 * u, 68 * u, 34 * u); g.fillStyle = PLATE; g.fill(); g.strokeStyle = '#ffc93c'; g.lineWidth = 3 * u; g.stroke();
      for (i = 0; i < q.total; i++) R.lamp(g, lx + gap2 * i, ly, (q.marks[i] === 0 ? 12 : 19) * u, q.marks[i] === 1, i === q.n - 1 ? Math.max(0, 1 - (R.lastT = (R.lastN === q.n ? R.lastT + 0.016 : 0)) * 3) : 0);
      R.lastN = q.n;
      if (q.n < q.total) { g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 5); g.strokeStyle = '#ffe45c'; g.lineWidth = 3 * u; g.beginPath(); g.arc(lx + gap2 * q.n, ly, 27 * u, 0, 6.283); g.stroke(); g.globalAlpha = 1; }
      if (!Fx.banner) { var ll = Art.label(ZB.T('lastLeft', Math.max(0, q.need - q.ok)), 'noteGold'); Art.put(g, ll, W / 2, ly + 54 * u, 1.15 * u); }
    }
    // ---- のこり1本：右上（勢いの下。はたの光の柱の中）に 灯が3つ。つづけて3問で ぎゃくてん
    if (hud.pinch) {
      var pn = ZB.Tune.last.back, px2 = mir ? 74 * u + 102 * u : W - 112 * u, py2 = 88 * u, pg = 46 * u;
      rrect(g, px2 - pg - 32 * u, py2 - 27 * u, pg * (pn - 1) + 64 * u, 54 * u, 27 * u); g.fillStyle = PLATE; g.fill(); g.strokeStyle = 'rgba(255,201,60,0.8)'; g.lineWidth = 2.4 * u; g.stroke();
      for (i = 0; i < pn; i++) R.lamp(g, px2 + (i - (pn - 1) / 2) * pg, py2, 15 * u, i < F.lamps, i === F.lamps - 1 ? Math.max(0, 1 - F.lampT * 3) : 0);
    }

    // ---- 武将の名前と のこり（よろいの数）。戦場の上のまん中に固定する（スタンプや「+18」と重ならない場所）
    var b = F.boss;
    if (b && b.dying < 0 && hud.bossName && !hud.last) {
      var nm = Art.label(hud.bossName, 'name'), fit = Math.min(1, (W * 0.62) / (nm.w * u)), by = 97 * u;      // 星カウンターの下の流星ゲージより下
      var left = b.total - b.hits, pw = 22 * u, gap = 6 * u, tw = b.total * pw + (b.total - 1) * gap;
      var bw = Math.max(nm.w * u * fit, tw) + 34 * u;
      rrect(g, W / 2 - bw / 2, by - 20 * u, bw, 54 * u, 14 * u); g.fillStyle = PLATE; g.fill();
      if (hud.bossTag) {                           // 計算の種類（小5だけ）か「かてば なかま！」：名札の右下に、小さな札
        var want = hud.bossTag === ZB.T('nigeGoal') || hud.bossTag === ZB.T('nigePal'), tk = want ? 1 : 0.66;          // 「かてば なかま！」は 名札の下のまん中に、すこし大きく
        var tg = Art.label(hud.bossTag, 'sign'), tw2 = tg.w * tk * u + 6 * u, tx = want ? W / 2 : W / 2 + bw / 2 - tw2 * 0.12, th = want ? 30 * u : 21 * u;
        rrect(g, tx - tw2 / 2, by + (want ? 33 : 26) * u, tw2, th, 6 * u); g.fillStyle = want ? '#ffd1dc' : '#ffe9a0'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.6 * u; g.stroke();
        Art.put(g, tg, tx, by + (want ? 48.5 : 36.5) * u, tk * u);
      }
      Art.put(g, nm, W / 2, by, u * fit);
      for (i = 0; i < b.total; i++) {
        rrect(g, W / 2 - tw / 2 + i * (pw + gap), by + 19 * u, pw, 9 * u, 3.5 * u);
        g.strokeStyle = INK; g.lineWidth = 3.5 * u; g.stroke();
        g.fillStyle = i < left ? '#ff5a4a' : 'rgba(255,255,255,0.25)'; g.fill();
      }
    }

  };
})();
