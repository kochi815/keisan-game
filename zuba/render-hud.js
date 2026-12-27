/*
 * ズバッと！ほしがえし — 戦場の上の表示（星カウンター・いきおい・前線ゲージ・流星タイムの残り・武将の名前）
 * Canvas に描く（DOM を毎フレームさわらない）。値は ZB.Game.hud を読むだけ。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art, F = ZB.Field, R = ZB.Render;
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

  R.drawHud = function (g, t, W, H, u) {
    var hud = ZB.Game && ZB.Game.hud;
    if (!hud || !hud.show) return;
    // 一時停止ボタン（DOM）は、テンキーから遠いほうの角にある。きき手が左のときは右上なので、そちらを空ける
    var mir = !!R.mirror, x0 = (mir ? 12 : 76) * u, y0 = 10 * u, i, k, x, y, w;

    // ---- 星カウンター（回る数字）
    k = Math.max(0, 1 - hud.starPulse * 6);
    plate(g, x0, y0, 142 * u, 46 * u, 23 * u, u);
    Art.put(g, Art.star, x0 + 25 * u, y0 + 23 * u, 36 * u / 48 * (1 + 0.35 * k));
    g.textAlign = 'left';
    outlined(g, String(hud.stars), x0 + 50 * u, y0 + 24 * u - k * 3 * u, 28 * u, k > 0.05 ? '#ffe45c' : '#ffffff', 6 * u);
    // ---- 流星ゲージ（たまると流星タイム）。流星タイム中は残り時間
    y = y0 + 52 * u;
    rrect(g, x0 + 4 * u, y, 134 * u, 9 * u, 4.5 * u); g.fillStyle = PLATE; g.fill();
    k = hud.rushOn ? hud.rushLeft : hud.gauge;
    if (k > 0.01) {
      rrect(g, x0 + 4 * u, y, Math.max(9 * u, 134 * u * k), 9 * u, 4.5 * u);
      g.fillStyle = hud.rushOn ? '#ffffff' : k >= 1 ? '#ffe45c' : '#ffb03a'; g.fill();
    }

    // ---- おうかん（まだ線が無ければ自己ベスト）までの進み。ふだんは かんむりと細い棒だけ（始まった瞬間から「あと 4369」と出ると、やる気が出ない）。
    // 残りが tune.nearK まで近づいたら、数で言う。こえたら金色の1行に変わる。はじめの2合戦では出さない（hud.goalOn）。星カウンターの右どなり
    if (hud.goalOn && (hud.prevBest > 0 || hud.crown > 0) && !hud.rushOn) {
      x = x0 + 150 * u;
      plate(g, x - 2 * u, y0, 112 * u, 46 * u, 12 * u, u);
      var cr = hud.toCrown > 0;                    // まず おうかんまで（いつも手が届く所にある）。こえたら自己ベストまで
      var goal = cr ? hud.crown : hud.prevBest, rest = cr ? hud.toCrown : hud.toBest;
      if (rest > goal * ZB.Tune.nearK && rest > 0 && !(hud.crown > 0 && hud.crownPulse < 1.6)) {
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

    // ---- いきおい（4つの火）と おまもり
    w = 204 * u; x = W - (mir ? 74 : 10) * u - w;
    plate(g, x, y0, w, 46 * u, 23 * u, u);
    var lb = Art.label(ZB.T('ikioi'), 'note');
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
    // おまもり（1合戦に1回、いきおいを守る）
    x -= 34 * u;
    g.globalAlpha = hud.omamori ? 1 : 0.32;
    rrect(g, x, y0 + 7 * u, 24 * u, 32 * u, 5 * u);
    g.strokeStyle = INK; g.lineWidth = 5 * u; g.stroke();
    g.fillStyle = hud.omamori ? '#e8553d' : '#8088b8'; g.fill();
    Art.put(g, Art.star, x + 12 * u, y0 + 25 * u, 15 * u / 48);
    g.fillStyle = '#ffc93c'; g.fillRect(x + 8 * u, y0 + 3 * u, 8 * u, 5 * u);
    g.globalAlpha = 1;

    // ---- 流星タイム：数と残り時間
    if (hud.rushOn) {
      var cnt = Art.label(String(hud.rushCount), 'bannerGold');
      k = Math.max(0, 1 - hud.rushPulse * 5);
      Art.put(g, cnt, W / 2, 74 * u, u * (1 + 0.4 * k));
      if (!hud.rushLast) { rrect(g, W / 2 - 90 * u, 108 * u, 180 * u, 12 * u, 6 * u); g.fillStyle = PLATE; g.fill(); }
      if (hud.rushLast) {                          // 12 秒たった：いま出ている1問が「ラスト1発」（時計は 0 で止まっている）
        var la = Art.label(ZB.T('rushLast'), 'bannerGold');
        Art.put(g, la, W / 2, 128 * u, u * (0.62 + 0.03 * Math.sin(t * 8) + 0.3 * k));
      } else { rrect(g, W / 2 - 90 * u, 108 * u, Math.max(12 * u, 180 * u * hud.rushLeft), 12 * u, 6 * u); g.fillStyle = hud.rushHold ? 'rgba(255,228,92,0.45)' : '#ffe45c'; g.fill(); }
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

    // ---- 武将の名前と のこり（よろいの数）。戦場の上のまん中に固定する（スタンプや「+18」と重ならない場所）
    var b = F.boss;
    if (b && b.dying < 0 && hud.bossName) {
      var nm = Art.label(hud.bossName, 'name'), fit = Math.min(1, (W * 0.62) / (nm.w * u)), by = 97 * u;      // 星カウンターの下の流星ゲージより下
      var left = b.total - b.hits, pw = 22 * u, gap = 6 * u, tw = b.total * pw + (b.total - 1) * gap;
      var bw = Math.max(nm.w * u * fit, tw) + 34 * u;
      rrect(g, W / 2 - bw / 2, by - 20 * u, bw, 54 * u, 14 * u); g.fillStyle = PLATE; g.fill();
      Art.put(g, nm, W / 2, by, u * fit);
      for (i = 0; i < b.total; i++) {
        rrect(g, W / 2 - tw / 2 + i * (pw + gap), by + 19 * u, pw, 9 * u, 3.5 * u);
        g.strokeStyle = INK; g.lineWidth = 3.5 * u; g.stroke();
        g.fillStyle = i < left ? '#ff5a4a' : 'rgba(255,255,255,0.25)'; g.fill();
      }
    }

    // ---- 前線ゲージ（左＝敵陣の門、右＝主人公）
    if (hud.frontOn) {
      var gx0 = 26 * u, gx1 = W - 26 * u, gy = H - 20 * u, gw = gx1 - gx0;
      g.globalAlpha = hud.timed ? 1 : 0.55;
      rrect(g, gx0, gy - 5 * u, gw, 10 * u, 5 * u); g.fillStyle = PLATE; g.fill();
      // きき手が左のときは戦場の左右が入れかわるので、ゲージも入れかえる
      var gate = mir ? gx1 + 1 * u : gx0 - 1 * u, me = mir ? gx0 - 3 * u : gx1 + 3 * u;
      rrect(g, mir ? gx0 : gx0 + gw * 0.8, gy - 5 * u, gw * 0.2, 10 * u, 5 * u); g.fillStyle = 'rgba(232,85,61,0.7)'; g.fill();
      g.fillStyle = INK; g.fillRect(gate - 6 * u, gy - 13 * u, 12 * u, 22 * u);
      g.fillStyle = '#e8553d'; g.fillRect(gate - 3 * u, gy - 10 * u, 6 * u, 6 * u);
      g.beginPath(); g.arc(me, gy, 9 * u, 0, 6.283);
      g.strokeStyle = INK; g.lineWidth = 5 * u; g.stroke(); g.fillStyle = Art.color.main; g.fill();
      k = Math.max(0, Math.min(1, hud.front));
      x = mir ? gx1 - gw * k : gx0 + gw * k;
      Art.put(g, Art.mobs[0], x, gy + 12 * u + (hud.timed ? Math.abs(Math.sin(t * 9)) * -3 * u : 0), 34 * u / 64);
      g.globalAlpha = 1;
    }
  };
})();
