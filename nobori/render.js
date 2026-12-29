/*
 * ほしのぼり — 空の Canvas を描く（足場・エフェクト）。1フレームの順番もここ。
 * 空と遠くの層（空の色・太陽・星・雲のパララックス・町・ながれ星モードの空・風）は sky.js、ゾーンの見ものは zonefx.js、
 * 計算が空に描くもの（星座さがし・大ジャンプの流れ星）と 回ごとの空の ちがいは skyshow.js、
 * キャラクター・マフラー・光の弧は renderchara.js、タイトルの絵は rendertitle.js、
 * ジャンプの大きさ（残像・雲のかべ・手前の雲・記録をこえた金色の空）は rush.js、考えている間の お客さんは guest.js、
 * 上に重ねる表示（時計・高度・いきおい・ことば）は hud.js。はらはら（いっしょに とぶ相手＝rival.js・ベストのロープ・よけるもの・ずり落ちる）の絵は、ここ。
 * ロジックは game.js / frame.js（NB.Game.S を読むだけ）。部品は art*.js、エフェクトの状態は fx.js。
 *
 * 座標：Canvas の CSS px。u = 1024×768 での 1px。キャラクターは定位置（式バーのすぐ横）にいて、世界のほうが下へ流れる。
 * 式バーとテンキー（DOM）の上には何も描かない。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var TAU = Math.PI * 2;

  var cv, fit, Art, Fx, T, S, tx, Hud, Sky, RC;
  var geo = { w: 0, h: 0, u: 1, vis: 0, flip: false, cx: 0, foot: 0, ppm: 7, hudX: 0, gearX: 0, gearY: 0, left: 0 };
  // renderchara.js / rendertitle.js と分け合うもの（ctx は、タイトルの絵を描く間だけ別の canvas にさしかわる）
  var E = { ctx: null, geo: geo, color: '#ff6b9a', charaId: 'usagi', time: 0 };
  var ctx;
  var trailAcc = 0, trailN = 0;
  var stepScroll = 0;            // この1フレームで世界が下へ流れた px（はなれた星の足場を流す）

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  var found = null;              // はじめて会った図鑑のなかま { id, t }（空を横切って、キャラクターのそばへ来る）
  var sky = null;                // こくふくした星が空へのぼって、星座の線につながる { t, x, y, text }
  var rival = { y: null, vy: 0, pop: 0, pts: [] };      // むかしの自分（画面の上の位置を、なめらかに追う）
  var okN = 0;                   // 「ナイス！」を出す間かくの数え
  var gemAt = null;              // もらった 星のかけら { t, x, y }（キャラの上で くるっと回って、高さの数字のほうへ とんでいく）
  var drop = 0;                  // ラストジャンプ：足場の雲が、画面の下へ見えなくなるまで流れた度合い（0〜1）。結果のカードと同時に もどってくる
  var down = 0;                  // 結果の画面で、足場を下げた度合い（0〜1）。カードの行がふえても、キャラクターの顔にかからない
  function resize(w, h) {
    geo.w = w;
    geo.h = h;
    geo.u = KG.Platform.size().w ? Math.min(KG.Platform.size().w / 1024, KG.Platform.size().h / 768) : 1;
    // 右（左きき設定なら左）の 3% ぶんは式バーの列の下にもぐっている
    var side = document.getElementById('side');
    var sr = side ? side.getBoundingClientRect() : null, cr = cv.getBoundingClientRect();
    geo.flip = document.getElementById('app').getAttribute('data-side') === 'left';
    geo.left = geo.flip && sr ? Math.max(0, sr.right - cr.left) : 0;
    geo.vis = sr ? (geo.flip ? w - geo.left : Math.max(100, sr.left - cr.left)) : w;
    var u = geo.u;
    geo.cx = geo.flip ? geo.left + 172 * u : geo.vis - 172 * u;
    geo.foot = h * 0.6;
    // 高度とギアは、キャラクターが跳ねる列にかからない所まで寄せる（せまい画面ほど端へ）
    var hx = Math.min(geo.vis * 0.4, geo.vis - 172 * u - 262 * u);
    geo.hudX = geo.flip ? geo.left + geo.vis - hx : geo.left + hx;
    geo.gearX = geo.hudX;
    geo.gearY = 126 * u;
    geo.ox = cr.left;
    geo.oy = cr.top;
    if (NB.RenderTitle) NB.RenderTitle.redraw();
  }

  // ------------------------------------------------------------------ 足場

  // 足場の絵：道ごと（ways.js の plat）。上の空（段2から）では、雲と空の色に合わせた雲になる道もある
  var PLAT = { candy: 'platCandy', ring: 'platRing', leaf: 'platLeaf', snow: 'platSnow', rock: 'platRock' };
  // その道の足場の絵の名前（high ＝ 段2から上。タイトルの絵も使う）
  function platOf(way, l, high) {
    var own = way && PLAT[way.plat];
    if (own && (!high || way.plat !== 'ring')) return own;
    return l.dark ? 'platNight' : l.cloud === 'dusk' ? 'platDusk' : 'platCloud';
  }
  // その空の雲のかけら（ふみきり・着地ではじける）
  function puffName() { var l = Sky.look(); return l.dark ? 'puffNight' : l.cloud === 'dusk' || l.cloud === 'candy' ? 'puffDusk' : 'puff'; }

  // 足場のはしご：STEP_PX ごとに続く足場のうち、画面に入る分だけ描く。いま向かっている段（S.step）は、落ちつくまで揺れる・沈む。
  // 上に見えている足場には小さな星。とばして通りすぎると集まる（passStep）
  function drawPlats() {
    var u = geo.u, time = E.time, cur = S.plats[S.plats.length - 1], base = S.camPx / T.STEP_PX, off = drop * drop * geo.h * 0.62, pn = platOf(S.way, Sky.look(), S.zoneIdx >= 2), spr = Art.spr[pn], w = spr.w * u, hh = spr.h * u;
    NB.Rush.cloudy = /^plat(Night|Dusk|Cloud)$/.test(pn);
    var k0 = Math.max(0, Math.ceil(base - (geo.h - geo.foot + 60 * u) / (T.STEP_PX * u))), k1 = Math.floor(base + (geo.foot + 60 * u) / (T.STEP_PX * u)), k, y, px, dy, me, spring, fade;
    if (S.scene === 'result' && !(S.ending > 0)) k0 = k1 = S.step;                       // 結果の画面：乗っている足場だけ（カードの後ろを、さわがしくしない）
    for (k = k0; k <= k1; k++) {
      me = k === S.step;
      if (S.ch.onStar && me) continue;                                                   // 重い問題では、星が受けとめる
      if (S.scene === 'ready' && k > 1 && k % 2) continue;
      spring = me && cur && S.scene === 'play' && !S.fork && NB.Game._.bigNext();           // つぎに まちがえずに答えたら、大ジャンプ（5・10・15…れんぞく）
      y = me && S.fork ? RC.charY() + 2 * u : geo.foot - (k * T.STEP_PX - S.camPx) * u + off;
      px = me && (S.fork || S.scene === 'result' && !(S.ending > 0)) ? RC.charX() : geo.cx + NB.Game.dxOf(k) * u * (geo.flip ? -1 : 1);      // 結果では、立っている子の まん中に（前は 足場のはしに ロケットが はみ出して立っていた）
      dy = 0;
      fade = k < S.step ? clamp(1 - (S.step - k) * 0.12, 0.35, 1) : me ? 1 : 0.92;
      if (me && cur) {
        dy = Math.sin(cur.dip * Math.PI) * 8 * u;                                        // 着地で 8px 沈んで戻る
        if (S.sink > 0) dy += RC.sinkOff();                                              // 時計が動いている間だけ、少し しずむ（くずれない）
      }
      // ◆ 通りすぎた雲：大きいジャンプほど、左右に大きく われて とぶ（道のうしろに、つきぬけた穴が ならぶ）。雲でない足場は、横へ おされて かたむく
      var hl = k < S.step && !S.diving ? NB.Rush.split(k) : null;
      if (hl) {
        var he = 1 - Math.pow(1 - Math.min(1, hl.t / 0.32), 3), hp = Math.min(1.2, hl.pw), sc2 = 0.94;
        if (hl.tier < 1) y += Math.sin(Math.min(1, hl.t / 0.35) * Math.PI) * 9 * u;
        else {
          ctx.globalAlpha = Math.max(0, 1 - 0.4 * he - Math.max(0, hl.t - 0.4) * 1.5);
          if (ctx.globalAlpha < 0.03) continue;
          if (NB.Rush.cloudy) {
            // ちぎれた雲：小さい雲2つになって、左右へ とばされる
            for (var hs = -1; hs <= 1; hs += 2) { sc2 = 0.62 - 0.08 * hp; ctx.save(); ctx.translate(px + hs * (w * 0.2 + (14 + 62 * hp) * he * u), y + (4 + 14 * hp) * he * u); ctx.rotate(hs * (0.08 + 0.26 * hp) * he); ctx.drawImage(spr, -w * sc2 / 2, -hh * 0.3 * sc2, w * sc2, hh * sc2); ctx.restore(); }
          } else { ctx.save(); ctx.translate(px + hl.side * (20 + 50 * hp) * he * u, y + 14 * he * u); ctx.rotate(hl.side * (0.12 + 0.35 * hp) * he); ctx.drawImage(spr, -w / 2, -hh * 0.3, w * sc2, hh * sc2); ctx.restore(); }
          continue;
        }
      }
      ctx.globalAlpha = fade;
      if (spring) {
        // ばねは、つぎで大ジャンプの合図。小さくはずんで待つ
        var cs = Art.spr.coil, sp2 = Art.spr.platSpring, ch = cs.h * u * (1 + 0.12 * Math.sin(time * 7)), sw = sp2.w * u, sh = sp2.h * u;
        ctx.drawImage(cs, px - cs.w * u / 2, y + sh * 0.42 + dy, cs.w * u, ch);
        ctx.drawImage(sp2, px - sw / 2, y - sh * 0.3 + dy - (ch - cs.h * u), sw, sh);
      } else ctx.drawImage(spr, px - w / 2, y - hh * 0.3 + dy + (me ? 0 : Math.sin(time * 1.6 + k * 2.1) * 3 * u), w * (k > S.step ? 0.94 : 1), hh * (k > S.step ? 0.94 : 1));
      if (k > S.step && S.scene === 'play') { var s2 = (15 + 2 * Math.sin(time * 4 + k)) * u; ctx.globalAlpha = 1; ctx.drawImage(Art.spr.starSmall, px - s2, y - 34 * u - s2, s2 * 2, s2 * 2); }
    }
    ctx.globalAlpha = 1;
    drawStar();
  }

  // 重い問題の星：キャラクターの足もとについて飛ぶ（下から飛んできて受けとめ、波にのるようにゆれる）。跳びたったあとは、世界といっしょに流れる
  function drawStar() {
    var u = geo.u, time = E.time, i, pl, spr = Art.spr.stepStar, w = spr.w * u, hh = spr.h * u;
    for (i = 0; i < S.plats.length; i++) {
      pl = S.plats[i];
      if (pl.type !== 'star') continue;
      var on = i === S.plats.length - 1 && S.ch.onStar, fade = on ? 1 : clamp(1 - (S.gt - (pl.leftGt || S.gt)) / 700, 0, 1);
      if (fade <= 0) continue;
      // 復習の問題は、くもった星として飛んでくる。きれいに答えると金色にかわる
      var shine = !pl.cloudy ? 1 : pl.polishGt ? clamp((S.gt - pl.polishGt) / 250, 0, 1) : 0, pulse = 0.5 + 0.5 * Math.sin(time * 3.2), pw = 1 + 0.05 * S.charge;
      if (on) {
        var se = clamp((S.gt - S.ch.t0) / T.STAR_CATCH_MS, 0, 1), sIn = 1 - (1 - se) * (1 - se);
        pl.sx = RC.charX() + (geo.flip ? 1 : -1) * (1 - sIn) * 150 * u;
        pl.sy = RC.charY() + 6 * u + (1 - sIn) * 190 * u;
        fade = Math.min(1, se * 2.5);
      } else if (pl.sy != null) pl.sy += stepScroll;
      if (pl.sy == null) continue;
      ctx.globalAlpha = Math.min(1, 0.5 + 0.3 * pulse + 0.06 * S.charge) * fade * (0.35 + 0.65 * shine);
      ctx.drawImage(shine > 0.5 ? Art.spr.glowWarm : Art.spr.glow, pl.sx - w * 0.7 * pw, pl.sy - w * 0.36 * pw, w * 1.4 * pw, w * 0.8 * pw);
      ctx.save();
      ctx.translate(pl.sx, pl.sy);
      ctx.rotate(Math.cos(time * 2.4) * 0.06 * S.cruise + (on ? RC.slipTilt() : 0));
      if (shine < 1) { ctx.globalAlpha = fade * (1 - shine); ctx.drawImage(Art.spr.stepCloudy, -w / 2, -hh * 0.5, w, hh); }
      if (shine > 0) { ctx.globalAlpha = fade * shine; ctx.drawImage(spr, -w / 2, -hh * 0.5, w, hh); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ はらはら

  // いっしょに とぶ相手（rival.js の S.rv）：いつも画面の中を、いっしょに飛ぶ（式バーと反対の側。高さの差が大きいほど、上か下の はしへ）。
  //   むかしの自分・自己ベストの自分 ＝ うすい絵、みらいの自分 ＝ 金色。ぬいて はなすと、くるくる回って落ちて消える（S.rvFall）
  var gilt = {};
  function goldOf(id) {
    if (gilt[id]) return gilt[id];
    var A = Art.chara[id], c = document.createElement('canvas'), g, h, gr, k = 2, W = 170, Hh = 190;
    c.width = W * k; c.height = Hh * k; c.w = W; c.h = Hh;
    h = document.createElement('canvas'); h.width = c.width; h.height = c.height;
    g = h.getContext('2d'); g.scale(k, k); Art.putChara(g, id, W / 2, Hh - 34, 1, 'up');
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop';
    gr = g.createLinearGradient(0, 0, 0, h.height); gr.addColorStop(0, 'rgba(255,250,200,0.86)'); gr.addColorStop(0.6, 'rgba(255,205,60,0.86)'); gr.addColorStop(1, 'rgba(255,150,30,0.86)');
    g.fillStyle = gr; g.fillRect(0, 0, h.width, h.height);
    c.getContext('2d').drawImage(h, 0, 0); c.foot = 34; c.tall = A.top;
    return (gilt[id] = c);
  }
  function rivalPic(kind, x, y, k, a, rot) {
    var u = geo.u, spr;
    if (kind === 'future') {
      spr = goldOf(E.charaId);
      ctx.save(); ctx.translate(x, y - 50 * u); ctx.rotate(rot); ctx.globalAlpha = 0.8 * a; ctx.drawImage(Art.spr.glowWarm, -100 * u * k, -100 * u * k, 200 * u * k, 200 * u * k); ctx.globalAlpha = 0.95 * a; ctx.drawImage(spr, -spr.w * u * k / 2, 50 * u - (spr.h - spr.foot) * u * k, spr.w * u * k, spr.h * u * k); ctx.restore();
      return;
    }
    ctx.globalAlpha = 0.35 * a; ctx.drawImage(kind === 'best' ? Art.spr.glowWarm : Art.spr.glow, x - 62 * u, y - 100 * u, 124 * u, 124 * u);
    if (rot) { ctx.save(); ctx.translate(x, y - 50 * u); ctx.rotate(rot); ctx.translate(-x, -(y - 50 * u)); RC.chara(x, y, 0.62 * a, true); ctx.restore(); } else RC.chara(x, y, (0.56 + 0.2 * rival.pop) * a, true);
  }
  function drawRival(dt) {
    var v = S.rv, f = S.rvFall, u = geo.u, dir = geo.flip ? 1 : -1, x = geo.cx + dir * (178 + 16 * Math.sin(E.time * 1.3)) * u, gs = NB.Guest.shift(), i, p, q, a, w;
    if (gs > 0.01) x += (clamp(NB.Guest.side() + dir * 112 * u, geo.left + 50 * u, geo.left + geo.vis - 50 * u) - x) * gs;      // お客さんが となりにいる間は、その向こうがわへ よける（足場が左よりの とき、ちょうど重なっていた）
    rival.pop = Math.max(0, rival.pop - dt * 1.8);
    if (f && rival.last != null) {                            // 落ちていく：くるくる回って、下へ小さくなって消える
      q = f.t / 1000;
      rivalPic(f.kind, rival.lastX - dir * 40 * u * q, rival.last - 60 * u * q + 900 * u * q * q, 1 - 0.45 * q, clamp((1 - q) * 2.2, 0, 1), -dir * 7 * q);
      ctx.globalAlpha = 1;
    }
    if (!v || !(S.scene === 'play' || S.scene === 'pause') || S.ending > 0) { rival.y = null; rival.pts.length = 0; return; }
    var fresh = v.t < 700 ? Math.pow(1 - v.t / 700, 2) : 0, first = v.kind === 'ghost' && S.clockMs < 5000 && !S.over;
    var n = NB.Thrill.near(v.alt - S.camAlt, S.zones.ref), want = geo.foot - 70 * u - n * geo.h * T.RIVAL_SPAN + Math.sin(E.time * 2.1) * 9 * u;
    want = clamp(want, geo.gearY + (S.rec && S.rec.over ? 196 : 150) * u, geo.h - 24 * u);            // 高さの数字・時計（と、きろく +◯m）の上には かからない
    if (rival.y == null) rival.y = v.kind === 'ghost' && first ? want : v.alt > S.camAlt ? -60 * u : geo.h + 120 * u;      // つぎの相手は、上から すべりこんでくる
    var was = rival.y;
    rival.y += (want - rival.y) * (1 - Math.exp(-dt * (fresh ? 3.4 : 5)));
    rival.last = rival.y; rival.lastX = x;
    // うすい光の尾（相手は、いつも進んでいる）
    if (E.time - (rival.at || 0) > 0.06) { rival.at = E.time; rival.pts.unshift({ x: x, y: rival.y - 30 * u }); if (rival.pts.length > 9) rival.pts.pop(); }
    for (i = 1; i < rival.pts.length; i++) { p = rival.pts[i]; p.y += (rival.y - was) * 0.2 + 90 * u * dt; p.x += dir * 60 * u * dt; ctx.globalAlpha = 0.34 * (1 - i / rival.pts.length); var r = (17 - i * 1.4) * u; ctx.drawImage(v.kind === 'ghost' ? Art.spr.glow : Art.spr.glowWarm, p.x - r, p.y - r, r * 2, r * 2); }
    rivalPic(v.kind, x, rival.y, v.kind === 'future' ? 0.92 : 1, 1, 0);
    // だれなのか：出てすぐと、追いぬいた所・もう少しで こえる所で名前（自己ベストと みらいの自分は、高さも）
    a = first ? clamp((5000 - S.clockMs) / 600, 0, 1) : v.kind === 'ghost' ? (rival.pop > 0.1 ? 1 : 0) : v.t < 3200 ? clamp((3200 - v.t) / 500, 0, 1) : v.alt - S.camAlt < S.zones.ref * 0.05 ? 1 : 0;
    if (a > 0) {
      ctx.globalAlpha = a;
      if (v.kind === 'ghost') Hud.text(tx.ghostName(S.ghost.kind, S.ghost.far, S.ghost.old), x, rival.y - 112 * u, 17 * u, '#ffffff', 5 * u);
      else {
        w = v.kind === 'best' ? tx.ghostName('best') : tx.future;
        Hud.text(w, x, rival.y + 26 * u, 18 * u, '#fff0b0', 5.5 * u); Hud.text(tx.meters(v.alt) + 'm', x, rival.y + 49 * u, 23 * u, '#ffe066', 6.5 * u);      // 足もとの下に（上は 高さの数字がある）
      }
    }
    ctx.globalAlpha = 1;
  }

  // 自己ベストの高さ：金のロープ。近づくと上から下りてきて、こえると はじける
  function drawRope() {
    var best = S.rec ? S.rec.base : 0, u = geo.u, d = best - S.camAlt, lim = S.zones.ref * T.BEST_NEAR, i;
    if (!(best > 0) || S.scene !== 'play' || d > lim || d < -lim) return;
    if (!S.rec || S.rec.over) return;                        // ◆ こえた瞬間は rival.js → rush.js（空ぜんたいが金色になって、ロープが はじけとぶ）
    var y = geo.foot - 90 * u - NB.Thrill.near(d, S.zones.ref) * geo.h * 0.56, x0 = geo.left + 70 * u, x1 = geo.left + geo.vis - 20 * u, a = clamp((lim - Math.abs(d)) / (lim * 0.25), 0, 1);
    ctx.globalAlpha = a;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(120,70,0,0.55)'; ctx.lineWidth = 9 * u; ctx.beginPath(); ctx.moveTo(x0, y); ctx.quadraticCurveTo((x0 + x1) / 2, y + 26 * u, x1, y); ctx.stroke();
    ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 5 * u; ctx.stroke();
    for (i = 1; i < 8; i++) { var f = i / 8, px = x0 + (x1 - x0) * f, py = y + 26 * u * 2 * f * (1 - f) + 8 * u, s = 9 * u; ctx.drawImage(Art.spr.starSmall, px - s, py - s, s * 2, s * 2); }
    if (d > 0 && !(S.rv && S.rv.kind === 'best') && y > geo.gearY + 60 * u && !Hud.over(y - 20 * u)) Hud.text(tx.bestLine, x0 + 74 * u, y - 20 * u, 19 * u, '#ffe066', 5.5 * u);
    ctx.globalAlpha = 1;
  }

  // よけるもの：空の はしから、だんだん大きくなって来る。よけたら、とびこえた下をころがっていく。間に合わなければ、ぶつかって（1段おちる）、横へ ぬけていく
  function drawHazard() {
    var h = S.hz, u = geo.u, spr = h && Art.spr['hz' + h.type], dir = geo.flip ? -1 : 1, x, y, s, a = 1, q, rot = 0, cx = RC.charX(), cy = RC.charY() - 40 * u;
    if (!h || !spr) return;
    if (h.state === 'come') {
      q = clamp(h.t / h.dur, 0, 1);
      var e = q * q * (1.6 - 0.6 * q);
      x = geo.left + (geo.flip ? geo.vis + 60 * u : -60 * u) + dir * e * (Math.abs(cx - (geo.left + (geo.flip ? geo.vis : 0))) - 60 * u);
      y = geo.h * 0.3 + (cy - geo.h * 0.3) * e + Math.sin(E.time * 3 + h.seed) * 16 * u * (1 - q);
      s = (0.6 + 0.55 * q) * u;
      if (q > 0.72) { x += Math.sin(E.time * 40) * 3 * u; }
      h.x = x; h.sy = y;
      if (q > 0.12) { ctx.globalAlpha = 0.25 + 0.2 * Math.sin(E.time * 10); ctx.drawImage(Art.spr.glowWarm, x - 90 * s, y - 90 * s, 180 * s, 180 * s); }
    } else {
      q = clamp(h.out / 1100, 0, 1);
      // よけた：とびこえた下をころがる／やりすごした：しゃがんだ頭の上を ぬけていく／もう急かさない（away）：遠くの空を、来たほうへ もどっていく
      x = h.x + (h.state === 'dodged' ? dir * 90 * u * q : h.state === 'away' ? -dir * 260 * u * q : dir * 620 * u * q); y = h.sy + (h.state === 'dodged' ? h.y * u + 260 * u * q * q : h.state === 'away' ? -120 * u * q : -96 * u * Math.sin(Math.min(1, q * 1.7) * Math.PI / 2)); s = 1.15 * u * (h.state === 'dodged' ? 1 - 0.3 * q : 1); a = 1 - q * q;
    }
    if (h.type !== 'thunder') rot = E.time * 3 * dir;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = a; ctx.drawImage(spr, -spr.w * s / 2, -spr.h * s / 2, spr.w * s, spr.h * s); ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ エフェクト

  function drawFx() {
    var u = geo.u, i, p, a, s, spr;
    var ps = Fx.parts;
    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      if (p.t < 0) continue;
      a = 1 - p.t / p.life;
      spr = Art.spr[p.spr] || Art.spr.dot;
      s = p.size * u * (p.to ? 1 : p.grow ? 0.7 + 0.6 * (1 - a) : 0.5 + 0.5 * a);
      ctx.globalAlpha = Math.min(1, a * 1.6) * p.a;
      if (p.spin) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.drawImage(spr, -s, -s, s * 2, s * 2);
        ctx.restore();
      } else ctx.drawImage(spr, p.x - s, p.y - s, s * 2, s * 2);
    }
    var rs = Fx.rings;
    for (i = 0; i < rs.length; i++) {
      p = rs[i];
      a = p.t / p.life;
      var e = 1 - (1 - a) * (1 - a), r = (p.r0 + (p.r1 - p.r0) * e) * u;
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(' + p.color + ',' + (0.85 * (1 - a)).toFixed(3) + ')';
      ctx.lineWidth = Math.max(0.5, p.w * u * (1 - a));
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * p.squash, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // 色の波（ギアアップ・ゾーン・ばね雲）：下から上へ、明るい線と色の面がぬりかわっていく
  function darkSky() { return Sky.dark(); }
  var NIGHT_FLASH = '185,160,255';       // 夜の空の光（うすむらさき。青い空に金色を足すと、やはり灰色になる。金色は、とぶ星と輪が受け持つ）
  function drawWaves() {
    var i, wv, a, w = geo.w, h = geo.h, band = h * 0.5;
    // 夜の空（星空・オーロラ・月）では「光を足す」重ね方にする。クリーム色をふつうに重ねると むらさきの空が灰色ににごり、
    // いちばん気持ちいい所（ばね雲・ギア5・ラストジャンプ）が くすんで見えた
    // （夕やけの後半の「夕ぐれ」も、赤むらさきなので同じ）
    var night = (S.scene === 'play' || S.scene === 'result') && darkSky();
    for (i = 0; i < Fx.waves.length; i++) {
      wv = Fx.waves[i];
      if (wv.t < 0) continue;
      a = wv.t / wv.life;
      var y = h + band * 0.2 - (h + band * 1.2) * a;
      if (night) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (night ? 0.45 : 0.8) * (1 - a * 0.5);
      ctx.drawImage(Art.spr.wave, 0, 0, Art.spr.wave.width, Art.spr.wave.height, 0, y - band / 2, w, band);
      ctx.globalAlpha = 0.2 * (1 - a);
      ctx.fillStyle = 'rgb(' + wv.color + ')';
      ctx.fillRect(0, y, w, h - y);
    }
    if (Fx.flash.a > 0) {
      if (night) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.85, Fx.flash.a) * (night ? 0.6 : 1);
      ctx.fillStyle = 'rgb(' + (night ? NIGHT_FLASH : Fx.flash.color) + ')';
      ctx.fillRect(0, 0, w, h);
    }
    if (night) ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // こぼれる光（考えている間も、絵を止めない）
  function emitTrail(dt, cx, cy) {
    var u = geo.u, c = S.ch, dir = geo.flip ? 1 : -1;
    trailAcc += dt;
    if (S.scene !== 'play' || trailAcc <= 0.05) return;
    trailAcc = 0;
    trailN++;
    var star5 = S.gear >= 5;
    if (c.mode === 'fly' && Math.abs(c.vy) > 0.25) {
      Fx.dot(cx + (Math.random() - 0.5) * 30 * u, cy - 30 * u, { spr: S.gear >= 4 ? 'spark' : 'dotMe', size: 10 + S.gear * 2, life: 0.35 + S.gear * 0.05, vy: 60 * u, alpha: 0.85 });
    } else if (c.mode === 'fly' && !c.hover && (S.driftVy || 0) < -0.015) {
      // 落ちている間：光の粒が体の横を上へぬけていく
      if (trailN % 2 === 0) Fx.dot(cx + (Math.random() < 0.5 ? -1 : 1) * (26 + Math.random() * 34) * u, cy - Math.random() * 60 * u, { spr: 'dot', size: 7, life: 0.45, vy: -(150 + Math.random() * 90) * u, alpha: 0.6, world: false });
    } else if (c.mode === 'fly' && !c.hover) {
      // 上がっている間：足もとから光の粒がこぼれつづける（ギアが高いほど多い）
      if (trailN % (star5 ? 1 : S.gear >= 3 ? 2 : 3) === 0) Fx.dot(cx + (Math.random() - 0.5) * 26 * u, cy - 8 * u, { spr: star5 && trailN % 3 === 0 ? 'starSmall' : S.gear >= 4 ? 'spark' : 'dotMe', size: 8 + S.gear * 1.5, life: 0.55 + (star5 ? 0.25 : 0), vx: dir * (20 + Math.random() * 60) * u, vy: (70 + Math.random() * 50) * u, alpha: 0.75, world: false });
    }
    if (S.cruise > 0.25) {
      // 星にのってすべる：きらめきが後ろへ流れていく。力をためる光も集まる
      var by = c.mode === 'stand' ? cy + 6 * u : cy - 20 * u;
      Fx.dot(cx + dir * (30 + Math.random() * 60) * u, by + (Math.random() - 0.5) * 30 * u, { spr: trailN % 2 ? 'spark' : 'starSmall', size: 9 + Math.random() * 6, life: 0.7 + Math.random() * 0.4, vx: dir * (260 + Math.random() * 200) * u * S.cruise, vy: (Math.random() - 0.6) * 50 * u, alpha: 0.9, world: false });
      if (trailN % 2 === 0) {
        var an = Math.random() * TAU, rr = (70 + Math.random() * 50) * u;
        Fx.dot(cx + Math.cos(an) * rr, cy - 45 * u + Math.sin(an) * rr, { spr: 'spark', size: 9, life: 0.7, vx: -Math.cos(an) * rr * 1.3, vy: -Math.sin(an) * rr * 1.3, alpha: 0.8, world: false });
      }
    } else if (c.mode === 'stand') {
      // 雲の上で待っている間も、尾から光がこぼれ、足場のまわりから光がたちのぼる
      var tp = RC.tailEnd();
      if (tp && S.gear >= 3 && trailN % 4 === 0) Fx.dot(tp.x, tp.y, { spr: 'dotMe', size: 8, life: 0.5, vx: dir * 40 * u, vy: 30 * u, alpha: 0.7, world: false });
      if (trailN % 5 === 0) Fx.dot(cx + (Math.random() - 0.5) * 170 * u, geo.foot + (8 + Math.random() * 14) * u, { spr: trailN % 10 ? 'dot' : 'spark', size: 6 + Math.random() * 4, life: 0.9 + Math.random() * 0.5, vx: dir * 14 * u, vy: -(34 + Math.random() * 30) * u, alpha: 0.65, world: false });
    }
  }

  // はじめて会ったなかま：空の外がわから飛んできて、しばらくいっしょに飛び、上へぬけていく（2.6 秒。遊びの じゃまをしない大きさ）
  function drawFound(dt) {
    if (!found) return;
    found.t += dt;
    var L0 = 2.6, t = found.t, u = geo.u, spr = Art.zoo[found.id];
    if (t >= L0 || !spr) { found = null; return; }
    var dir = geo.flip ? 1 : -1, a = clamp(t / 0.55, 0, 1), e = 1 - (1 - a) * (1 - a), out = clamp((t - 2.0) / 0.6, 0, 1);
    var x = geo.cx + dir * (235 * u + (1 - e) * 420 * u), y = geo.foot - 175 * u + Math.sin(t * 5) * 9 * u - out * out * 260 * u;
    var s = 104 * u * (t < 0.7 ? 0.7 + 0.3 * e : 1 + 0.05 * Math.sin(t * 6));
    ctx.globalAlpha = (0.65 + 0.2 * Math.sin(t * 8)) * (1 - out);
    ctx.drawImage(Art.spr.glowWarm, x - s, y - s, s * 2, s * 2);
    ctx.globalAlpha = 1 - out;
    ctx.drawImage(spr, x - s / 2, y - s / 2, s, s);
    ctx.globalAlpha = 1;
  }

  // この回で なかまになった子：結果の画面で、となりに ぴょんと来て よろこぶ
  var pal = { id: '', t: 0 };
  function drawFriend(id, cx, cy, dt) {
    if (pal.id !== id || pal.of !== S.result) { pal.id = id; pal.of = S.result; pal.t = 0; }
    pal.t += dt;
    var t = pal.t - 0.7, u = geo.u, dir = geo.flip ? -1 : 1, k = clamp(t / 0.5, 0, 1), x = cx + dir * (84 + 150 * (1 - k)) * u, y = cy - Math.sin(k * Math.PI) * 90 * u;
    if (t < 0) return;
    var m = NB.Moves.of(id, { t: E.time, mode: k < 1 ? 'up' : 'stand', ft: t, p: k, typed: 0, think: 0, land: k < 1 ? 99 : t - 0.5, slip: 99, joy: t > 1.2 ? (t - 1.2) % 3.4 : 99, poke: 99, pk: 0, gear: 2, blink: false });
    ctx.globalAlpha = 0.6 * k; ctx.drawImage(Art.spr.glowWarm, x - 80 * u, y - 130 * u, 160 * u, 160 * u); ctx.globalAlpha = 1;
    RC.rig(ctx, id, x, y, u * 0.86, geo.flip, m, 1, 1, 0, 0);
  }

  // にがてを こくふくした：足もとの星が空へのぼり、星座の線につながる（1.5 秒。入力は止めない）
  var CONSTEL_TO = [[-0.12, 0.05], [-0.05, -0.05], [0.05, -0.02], [0.12, -0.09], [0.2, 0.0]];
  function drawToSky(dt) {
    if (!sky) return;
    sky.t += dt;
    var t = sky.t, u = geo.u, i;
    if (t >= 1.7) { sky = null; return; }
    var cx = geo.left + geo.vis * (geo.flip ? 0.64 : 0.36), cy = geo.h * 0.38, up = clamp(t / 0.5, 0, 1), e = 1 - (1 - up) * (1 - up), fade = clamp((1.7 - t) / 0.35, 0, 1);
    function pt(i) { return { x: cx + CONSTEL_TO[i][0] * geo.vis, y: cy + CONSTEL_TO[i][1] * geo.h }; }
    // 線は、星が着いてから1本ずつのびる
    ctx.strokeStyle = 'rgba(255,240,170,0.95)';
    ctx.lineWidth = 3 * u;
    ctx.lineCap = 'round';
    ctx.globalAlpha = fade;
    for (i = 0; i < 4; i++) {
      var k = clamp((t - 0.5 - Math.abs(i - 1.5) * 0.1) / 0.18, 0, 1), a = pt(i < 2 ? i + 1 : i), b = pt(i < 2 ? i : i + 1);
      if (k <= 0) continue;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k); ctx.stroke();
    }
    for (i = 0; i < 5; i++) {
      var p = pt(i), on = i === 2 ? 1 : clamp((t - 0.62 - Math.abs(i - 2) * 0.1) / 0.15, 0, 1), s = (i === 2 ? 50 + 8 * Math.sin(t * 12) : 26) * u;
      if (i === 2) { p.x = sky.x + (p.x - sky.x) * e; p.y = sky.y + (p.y - sky.y) * e; }
      ctx.globalAlpha = fade * on * 0.7;
      ctx.drawImage(Art.spr.glowWarm, p.x - s, p.y - s, s * 2, s * 2);
      ctx.globalAlpha = fade * on;
      ctx.drawImage(Art.spr.star, p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  // 星のかけら：頭の上で大きく くるっと回って（0.9秒）、倍率の札のほうへ とんでいく
  function drawGem(dt) {
    if (!gemAt) return;
    gemAt.t += dt;
    var t = gemAt.t, u = geo.u, spr = NB.Fork.gem(), up = clamp(t / 0.25, 0, 1), go = clamp((t - 0.95) / 0.4, 0, 1), e = go * go, x, y, s;
    if (t > 1.35) { gemAt = null; Fx.burst(geo.gearX, geo.gearY + 14 * geo.u, { n: 10, speed: 220 * u, life: 0.5, size: 13, spr: 'spark', g: 0, spread: TAU, world: false }); return; }
    x = RC.charX() + (geo.gearX - RC.charX()) * e; y = RC.charY() - (150 + 24 * Math.sin(up * Math.PI)) * u; y += (geo.gearY - y) * e;
    s = (92 * (up < 1 ? 0.4 + 0.75 * up : 1 + 0.15 * Math.max(0, 1 - (t - 0.25) * 6)) * (1 - 0.55 * e)) * u;
    ctx.globalAlpha = 0.8 * (1 - e); ctx.drawImage(Art.spr.glow, x - s * 1.1, y - s * 1.1, s * 2.2, s * 2.2);
    ctx.save(); ctx.translate(x, y); ctx.scale(Math.cos(t * 7) * 0.35 + 0.65, 1); ctx.rotate(Math.sin(t * 5) * 0.16); ctx.globalAlpha = 1; ctx.drawImage(spr, -s / 2, -s / 2, s, s); ctx.restore();
  }

  // ラストジャンプ：キャラクターの後ろで、大きな光の輪がひらいて回る（夜の空では「足す」重ね方。空の色をぬりつぶさない）
  function drawLastLight(cx, cy, time) {
    var u = geo.u, k = 1 - S.ending / S.endingMs, a = Math.sin(Math.PI * Math.pow(clamp(k, 0, 1), 0.7)), night = darkSky(), r = (300 + 420 * (1 - (1 - k) * (1 - k))) * u;
    ctx.save();
    ctx.translate(cx, cy - 50 * u);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (night ? 0.42 : 0.5) * a;
    ctx.drawImage(night ? Art.spr.glow : Art.spr.glowWarm, -r, -r, r * 2, r * 2);        // 夜の空に黄色を足すと にごるので、白い光で
    ctx.rotate(time * 0.8);
    ctx.globalAlpha = (night ? 0.6 : 0.75) * a;
    ctx.drawImage(Art.spr.rays, -r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
    ctx.restore();
  }

  // 延長 15 問：ゴールの星が下から せり上がってきて、その上に おりたつ
  function drawArrive(cx, cy) {
    var u = geo.u, k = 1 - S.ending / S.endingMs, e = 1 - Math.pow(1 - clamp(k * 1.35, 0, 1), 3), m = Art.need(S.way.goal) || Art.spr[S.way.goal], s = 620 * u * (0.7 + 0.5 * e), y = geo.h * (1.35 - 0.52 * e) + s * 0.2;
    ctx.globalAlpha = 0.6 * e; ctx.drawImage(Art.spr.glowWarm, cx - s * 0.75, y - s * 0.75, s * 1.5, s * 1.5);
    ctx.globalAlpha = 1; ctx.drawImage(m, cx - s / 2, y - s / 2, s, s * (m.h && m.w ? m.h / m.w : 1));
  }

  // ------------------------------------------------------------------ 1フレーム

  function frame(dt) {
    if (!geo.w) return;
    var u = geo.u, c = S.ch, fdt = dt * S.slow;
    E.time += dt;
    var time = E.time;
    var wantDown = S.scene === 'result' && !(S.ending > 0) ? 1 : 0;
    down += (wantDown - down) * (1 - Math.exp(-dt * 9));
    if (Math.abs(wantDown - down) < 0.004) down = wantDown;
    drop = S.ending > 0 ? Math.min(1, drop + dt * 1.9) : drop * Math.exp(-dt * 11);
    if (drop < 0.004) drop = 0;
    geo.foot = geo.h * (0.6 + down * T.RESULT_FOOT);
    var scrollPx = (S.scrollPx || 0) * u;
    Fx.update(fdt, scrollPx, dt);
    RC.update(dt, scrollPx);
    NB.Rush.update(dt, scrollPx);
    NB.Guest.update(dt, scrollPx);
    stepScroll = scrollPx;
    var cx = RC.charX(), cy = RC.charY();

    ctx.setTransform(fit.dpr, 0, 0, fit.dpr, 0, 0);
    // ラストジャンプ：スローモーションのあいだ、キャラクターへゆっくり寄る（ゆれは使わない）
    var zoom = 1;
    if (S.ending > 0) { var ze = 1 - S.ending / S.endingMs; zoom = 1 + T.LAST_JUMP_ZOOM * (1 - (1 - ze) * (1 - ze) * (1 - ze)); }
    else zoom = NB.Rush.zoom();                               // ◆ 大きいジャンプの ため：ぐっと寄ってから、とび出す
    ctx.save();
    if (zoom !== 1) { ctx.translate(cx, cy - 40 * u); ctx.scale(zoom, zoom); ctx.translate(-cx, -(cy - 40 * u)); }
    // 奥から：空・太陽・星 → 月・オーロラ → 雲・雲の海・町 → にじ・星座の道・わたり鳥 → 色の波 → 空のつぶ・風
    Sky.far(dt, time);
    NB.ZoneFx.back(dt, time);
    Sky.mid(dt, time);
    NB.ZoneFx.draw(dt, time);
    drawWaves();
    NB.Rush.drawGold(ctx, cx, cy);
    if (S.ending > 0 && S.result && S.result.why === 'clear') drawArrive(cx, cy);
    if (S.ending > 0) drawLastLight(cx, cy, time);
    Sky.near(dt, time, scrollPx);
    var feverA = Sky.fever();

    drawRope();
    drawRival(dt);

    // にじ（重い問題を決めたあと。世界といっしょに流れていく）
    if (S.rainbowAt) {
      var ry = geo.foot - (S.rainbowAt.px - S.camPx) * u, rb = Art.spr.rainbow, rw = rb.w * u, rh = rb.h * u;
      if (ry - rh > geo.h + 20 * u) S.rainbowAt = null;
      else {
        ctx.globalAlpha = clamp((time - S.rainbowAt.t) / 0.25, 0, 1) * 0.95;
        ctx.drawImage(rb, geo.cx - rw * (geo.flip ? 0.28 : 0.72), ry - rh * 0.92, rw, rh);
        ctx.globalAlpha = 1;
      }
    }
    // 着地の手ごたえ：足場とキャラクターが 4px だけ下へ押されて 150ms で戻る（強い画面ゆれは使わない）
    var bt = S.bumpGt ? (S.gt - S.bumpGt) / 150 : 1, bump = bt < 1 ? Math.sin(bt * Math.PI) * 4 * u : 0;
    ctx.save();
    ctx.translate(0, bump);
    if (!(S.rest && S.scene === 'result')) {                  // 小2の結果では描かない：いっしょに とんだ子は、右に大きく立っている（ui.js の rest）
    drawPlats();
    NB.Guest.draw(ctx);                                       // ◆ 考えている間の お客さん（キャラクターの うしろ）
    RC.shadow();
    var playing = S.scene === 'play' || S.scene === 'pause';
    // 流れ星モード：光の輪がゆっくり回り、全身が光の尾をひく
    if (feverA > 0.02) {
      var rs = (250 + 16 * Math.sin(time * 6)) * u;
      ctx.save();
      ctx.translate(cx, cy - 44 * u);
      ctx.rotate(time * 0.55);
      ctx.globalAlpha = 0.6 * feverA;
      ctx.drawImage(Art.spr.rays, -rs / 2, -rs / 2, rs, rs);
      ctx.restore();
      ctx.globalAlpha = (0.6 + 0.2 * Math.sin(time * 8)) * feverA;
      ctx.drawImage(Art.spr.glowWarm, cx - 105 * u, cy - 150 * u, 210 * u, 210 * u);
      ctx.globalAlpha = 1;
    } else if (S.gear >= 4 && playing) {
      ctx.globalAlpha = 0.4;
      ctx.drawImage(Art.spr.glowMe, cx - 80 * u, cy - 124 * u, 160 * u, 160 * u);
      ctx.globalAlpha = 1;
    }
    emitTrail(dt, cx, cy);
    NB.Rush.gateBack(ctx);
    NB.Rush.back(cx, cy);
    RC.arc();
    RC.tail();
    // 打っている間は、首もと（マフラーの付け根）が光る
    if (c.crouch > 0.05) {
      var np = RC.neckPoint(), gs = (46 + 30 * c.crouch) * u;
      ctx.globalAlpha = 0.55 * c.crouch;
      ctx.drawImage(Art.spr.glowMe, np.x - gs, np.y - gs, gs * 2, gs * 2);
      ctx.globalAlpha = 1;
    }
    RC.charge(cy, false);
    RC.chara(cx, cy, 1, false);
    RC.charge(cy, true);
    if (S.scene === 'result' && !(S.ending > 0) && S.result && S.result.collect && S.result.collect.charas.length) drawFriend(S.result.collect.charas[0], cx, cy, dt);
    RC.streak(cx, cy);
    }
    ctx.restore();
    NB.Rush.front(ctx);
    NB.Rush.drawRope(ctx);
    drawHazard();
    NB.SkyShow.draw(dt, time);
    drawFx();
    drawFound(dt);
    drawToSky(dt);
    drawGem(dt);
    ctx.restore();
    // ラストスパート：空の下のふちが金色に脈打つ（「かせぎ時」が、式を見ていても目のはしで分かる。延長フライトのあかね色と同じしくみ）
    if (S.phase === 'spurt' && S.scene === 'play' && !(feverA > 0.3 && !Sky.dark())) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.34 + 0.2 * Math.sin(time * 9);
      ctx.drawImage(Art.spr.goldFog, 0, 0, 8, 128, 0, geo.h * 0.66, geo.w, geo.h * 0.34);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    // 延長フライト：空のふちが あかね色に脈打つ（「まだ飛んでいる」ことが、式を見ていても目のはしで分かる）
    if (S.over && S.scene === 'play') {
      var left = S.over.total > 0 ? clamp(S.over.left / S.over.total, 0, 1) : 0;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (0.3 + 0.3 * (1 - left)) * (0.65 + 0.35 * Math.sin(time * (8 + 10 * (1 - left))));
      ctx.drawImage(Art.spr.overFog, 0, 0, 8, 128, 0, geo.h * 0.62, geo.w, geo.h * 0.38);
      ctx.drawImage(Art.spr.overFogTop, 0, 0, 8, 128, 0, 0, geo.w, geo.h * 0.13);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    Hud.labels();
    Hud.draw(dt);
    if (S.way && !(S.scene === 'play' && S.clockMs < 1500)) Art.wayReady(NB.Ways.get(S.scene === 'result' ? S.nextWay : S.way.id));       // この道・つぎの道の大きな絵を、1フレームに1まいずつ用意する
    geo.charX = cx;
    geo.charY = cy - 40 * u;
  }

  // ------------------------------------------------------------------ 起こすエフェクト（game.js → ui.js から呼ばれる）

  var R = {
    geo: geo,
    init: function (canvas, o) {
      cv = canvas;
      // すきとおらない紙にする（毎フレーム、空の背景で全面をぬるので。ブラウザがページと重ねる手間がへる）
      ctx = E.ctx = cv.getContext('2d', { alpha: false });
      Art = NB.Art; Fx = NB.Fx; T = NB.Tune; S = NB.Game.S; Hud = NB.Hud; Sky = NB.Sky; RC = NB.RenderChara;
      tx = o.tx;
      E.color = o.color;
      E.charaId = o.chara;
      RC.init(E);
      NB.Rush.init(E);
      NB.Guest.init(E, { tx: tx });
      Hud.init({ ctx: ctx, geo: geo, tx: tx, color: E.color });
      Sky.init({ ctx: ctx, geo: geo });
      NB.SkyShow.init({ ctx: ctx, geo: geo, tx: tx });
      fit = KG.Platform.fitCanvas(cv, { maxDpr: 2, onResize: resize });
      window.addEventListener('resize', function () { if (fit.w) resize(fit.w, fit.h); });
    },
    relayout: function () { if (fit && fit.w) resize(fit.w, fit.h); },
    setChara: function (id) { if (Art.chara[id]) { E.charaId = id; RC.reset(); if (NB.RenderTitle) NB.RenderTitle.redraw(); } },
    charaId: function () { return E.charaId; },
    frame: frame,
    // キャラクターの画面上の位置（光の筋のゴール）。タイムアタックの間は、階段の上のキャラクター
    charPoint: function () {
      if (NB.Drill && NB.Drill.open && NB.Drill.active()) return NB.DrillView.charPoint();
      return { x: geo.ox + RC.charX(), y: geo.oy + RC.charY() - 40 * geo.u };
    },
    // drillview.js・zonefx.js・rendertitle.js に貸す道具
    env: E,
    ctx: function () { return ctx; },
    dpr: function () { return fit.dpr; },
    chara: function (x, y, alpha, ghost, pose) { RC.chara(x, y, alpha, ghost, pose); },
    fx: function () { drawWaves(); drawFx(); },
    puffName: puffName,
    platOf: platOf,

    // 正解の瞬間。粒・輪の大きさは いきおい、とぶ星の数は問題の重さ（w）、見た目の段は 連続の数（10・25・50。o.streak）で変わる。
    // ことばは KG.Learn.report の word だけ（o.word）。秒は o.sec があるとき（自分の最速・本物の神速）だけ
    correct: function (o) {
      var u = geo.u, x = RC.charX(), y = geo.foot - S.ch.y * geo.h, g = S.gear, heavy = clamp((o.w - 1) / 2, 0, 1), pw = Math.min(1.2, o.pw || 0), pf = puffName(), i, side = geo.flip ? 1 : -1;
      if (!o.own) {
        // 答えを写した：小さく1段だけ
        NB.Guest.solved(false);
        Fx.ring(x, y + 6 * u, { r0: 24, r1: 80, life: 0.3, w: 5, squash: 0.36 });
        if (tx.words.copy) Fx.label(x + side * 185 * u, clamp(y + 74 * u, geo.gearY + 190 * u, geo.h - 60 * u), tx.words.copy, { size: 25, color: '#d6e4ff', life: 1, vy: -14, slot: 'rank' });
        return;
      }
      NB.Guest.solved(o.own);
      NB.Rush.start(o);                                        // ◆ 大きさに合わせた絵（残像・手前の雲・雲のかべ・ふみきりの輪）
      if (o.first) {
        // ◆ その子の いちばん最初の1ジャンプ：ロケットのような けむりと、大きな輪。町が ぐんと小さくなって、雲を つきぬける
        Fx.flashSky(0.4, '255,250,225');
        Fx.burst(x, y + 16 * u, { n: 18, speed: 460 * u, life: 1.05, size: 38, spr: pf, g: 120 * u, dir: Math.PI / 2, spread: 2.1, alpha: 0.95, grow: true, jitter: 40 });
        Fx.burst(x, y, { n: 26, speed: 700 * u, life: 0.9, size: 16, spr: 'star', g: 500 * u, spin: 8, dir: Math.PI / 2, spread: 1.7 });
        Fx.ring(x, y + 8 * u, { r0: 30, r1: 320, life: 0.55, w: 13, color: '255,236,150', squash: 0.38 });
        Fx.ring(x, y + 8 * u, { r0: 14, r1: 200, life: 0.42, w: 9, squash: 0.38 });
      } else if (o.liftN >= 1 && o.liftN <= 3) {
        // はじめの3問：小さな けむりと輪（大きさは、3問目に向けて少しずつ）
        Fx.flashSky(0.12 + 0.08 * o.liftN, '255,250,225');
        Fx.burst(x, y + 14 * u, { n: 7 + o.liftN, speed: 300 * u, life: 0.7, size: 26, spr: pf, g: 120 * u, dir: Math.PI / 2, spread: 2.2, alpha: 0.95, grow: true, jitter: 30 });
        Fx.ring(x, y + 8 * u, { r0: 20, r1: 130 + 20 * o.liftN, life: 0.42, w: 8, color: '255,236,150', squash: 0.36 });
      }
      if (o.x3 || o.hard) {
        // むずかしい みちを 自分で解いた：金の光の輪と、星のかけら（まちがえずに解けたら ×3 の大ジャンプ）
        Fx.flashSky(o.x3 ? 0.5 : 0.3, '255,244,200');
        if (o.x3) Fx.wave('255,236,150');
        Fx.burst(x, y, { n: o.x3 ? 40 : 16, speed: (o.x3 ? 680 : 420) * u, life: 1.1, size: 17, spr: 'star', g: 620 * u, spin: 8, dir: -Math.PI / 2, spread: o.x3 ? TAU : 2.4 });
        for (i = 0; i < (o.x3 ? 3 : 1); i++) Fx.ring(x, y - 20 * u, { r0: 30, r1: 260 + 110 * i, life: 0.6 + 0.14 * i, w: 12, color: ['255,214,92', '255,190,230', '190,240,255'][i], squash: 0.6 });
        Hud.banner(tx.treasure(o.x3), 'big', { life: 1.4, size: 42 });
        gemAt = { t: 0, x: x, y: y - 60 * u };
        S.rainbowAt = { px: S.camPx, t: E.time };
      } else if (o.big > 0) {
        // 5・10・15…れんぞくの大ジャンプ：1問目のような けむりと大きな輪。空全体が光る。つづくほど色の波がふえ、10 からは流れ星がいっせいに流れる
        Fx.flashSky(0.42, '255,244,200');
        Fx.wave('255,220,240');
        Fx.burst(x, y + 14 * u, { n: 7, speed: 420 * u, life: 0.9, size: 36, spr: pf, g: 120 * u, dir: Math.PI / 2, spread: 2.2, alpha: 0.95, grow: true, jitter: 40 });
        Fx.burst(x, y, { n: 17 + Math.min(11, o.streak), speed: 640 * u, life: 0.95, size: 16, spr: 'star', g: 620 * u, spin: 8, dir: -Math.PI / 2, spread: 2.6 });
        Fx.ring(x, y, { r0: 24, r1: 300, life: 0.6, w: 12, color: '255,214,92', squash: 0.4 });
        Fx.ring(x, y, { r0: 10, r1: 190, life: 0.45, w: 8, squash: 0.4 });
        if (o.streak >= 10) NB.SkyShow.volley(Math.min(9, 3 + Math.floor(o.streak / 5)));
        if (!o.stageUp || o.streak !== 10) Hud.banner(tx.bigJump(o.streak, o.gain), 'big', { life: 1.15 });
      } else if (o.step) {
        // 重い問題を決めた：ためた星が ぜんぶ飛び出す（考えた時間と、打った字の数だけ ふえている）
        Fx.flashSky(0.35, '255,255,255');
        Fx.burst(x, y, { n: 16 + 9 * o.charge, speed: (480 + 40 * o.charge) * u, life: 0.9, size: 15, spr: 'star', g: 520 * u, spin: 8, spread: o.charge >= 3 ? TAU : 2.6, dir: -Math.PI / 2 });
        Fx.ring(x, y, { r0: 20, r1: 220 + 34 * o.charge, life: 0.6, w: 9, color: '255,214,92', squash: 0.42 });
        for (i = 0; i < Math.floor(o.charge / 2); i++) Fx.ring(x, y - 10 * u, { r0: 40, r1: 300 + 80 * i, life: 0.7 + 0.12 * i, w: 9, color: ['255,224,102', '255,208,236', '191,240,255'][i], squash: 0.5 });
        S.rainbowAt = { px: S.camPx, t: E.time };
        if (o.toSky) sky = { t: 0, x: x, y: y };
      } else if (o.inAir) {
        // 空中からのジャンプ：小さな星をける
        Fx.burst(x, y + 4 * u, { n: 1, speed: 120 * u, life: 0.55, size: 20, spr: 'star', g: 900 * u, dir: Math.PI / 2, spread: 0.6, spin: 10 });
        Fx.burst(x, y, { n: Math.round(3 + 12 * pw), speed: (200 + 260 * pw) * u, life: 0.4, size: 11, spr: 'spark', g: 300 * u, dir: Math.PI / 2, spread: 2.4 });
        Fx.ring(x, y + 2 * u, { r0: 8, r1: 50 + 90 * pw, life: 0.28 + 0.1 * pw, w: 4 + 5 * pw, squash: 0.4 });
      } else {
        // 足もとの雲が輪になってはじける
        Fx.ring(x, y + 6 * u, { r0: 30, r1: 96 + 110 * pw, life: 0.34 + 0.1 * pw, w: 6 + 6 * pw, squash: 0.36 });
        Fx.burst(x, y + 6 * u, { n: Math.round(5 + 8 * pw), speed: (200 + 240 * pw) * u, life: 0.45 + 0.2 * pw, size: 18 + 12 * pw, spr: pf, g: 60 * u, dir: -Math.PI / 2, spread: 3.7, alpha: 0.95, grow: true });
      }
      if (o.dodged) { Fx.burst(x + side * 60 * u, y, { n: 12, speed: 420 * u, life: 0.7, size: 14, spr: 'star', g: 300 * u, spin: 7, spread: TAU }); Hud.banner(tx.dodge, 'dodge', { life: 1.0 }); }
      // 光の粒の尾
      if (!o.item.light) Fx.burst(x, y - 20 * u, { n: Math.round(4 + 16 * pw), speed: (200 + 330 * pw) * u, life: 0.5 + 0.35 * pw, size: 12 + 5 * pw, spr: g >= 4 ? 'spark' : 'dotMe', g: 500 * u, dir: Math.PI / 2, spread: 1.5 });
      // つけている「とんだ あと」（ハート・星・さくら・おんぷ）が、ふみきった所で はじける
      var tl = S.save && S.save.deco ? S.save.deco.on.tail : '', bn;
      if (tl && NB.Deco.bit(tl, 0, E.charaId)) for (i = 0; i < 2; i++) { bn = 'bit_' + tl + i; if (!Art.spr[bn]) Art.spr[bn] = NB.Deco.bit(tl, i + 1); Fx.burst(x, y - 6 * u, { n: 3 + (o.big || o.step || o.x3 ? 5 : g >= 4 ? 2 : 1), speed: (250 + 40 * g) * u, life: 0.85, size: 17, spr: bn, g: 260 * u, spin: 3, dir: Math.PI / 2, spread: 2.6 }); }
      if (heavy > 0.15 && !o.big && !o.step) Fx.burst(x, y - 10 * u, { n: Math.round(4 + 10 * heavy), speed: (300 + 200 * heavy) * u, life: 0.7, size: 13, spr: 'star', g: 600 * u, spin: 8, dir: -Math.PI / 2, spread: 2.4 });
      // いきおいのゲージへ粒が飛ぶ（ゲージが出ている子だけ）
      if (o.grains > 0.25 && S.run > 1) Fx.fly(x, y - 50 * u, geo.gearX, geo.gearY + 8 * u, Math.min(6, 1 + Math.round(o.grains * 2)), 'dotMe');
      // 連続の段が上がった（10・25・50）：空ぜんたいが変わる
      if (o.stageUp && !o.x3) {
        Fx.flashSky(0.35 + 0.18 * o.stageUp, '255,244,200');
        for (i = 0; i < o.stageUp; i++) { Fx.wave(['255,236,150', '255,200,236', '190,240,255'][i], 0.14 * i); Fx.ring(x, y - 40 * u, { r0: 30, r1: 260 + 130 * i, life: 0.7 + 0.15 * i, w: 13, color: ['255,236,150', '255,190,230', '190,240,255'][i], squash: 0.85 }); }
        for (i = 0; i < 1 + o.stageUp; i++) Fx.burst(geo.left + geo.vis * (0.15 + 0.7 * i / Math.max(1, o.stageUp)), geo.h * 0.24, { n: 14, speed: 460 * u, life: 1.3, size: 17, spr: 'star', g: 380 * u, spin: 7, spread: TAU, world: false });
      }
      // ひとこと：キャラクターのすぐ横に1つだけ（目はキャラクターか式にある）。大きな見せ場と重なったら、そちらにまかせる
      var word = '', size = 31, col = '#ffffff', big = false, sub = o.sec ? tx.secs(o.sec) : '', w0 = o.word;
      // ★ 極（1回の 3〜8%。めったに出ない）：色のちがう いちばん大きい字と、桃色の輪が2つ・星がはじける。大ジャンプと重なっても言う
      if (w0 === 'kiwami') {
        word = tx.words.kiwami; size = 50; col = '#ff9cf0'; big = true;
        for (i = 0; i < 2; i++) Fx.ring(x, y - 40 * u, { r0: 24 + 30 * i, r1: 230 + 130 * i, life: 0.55 + 0.18 * i, w: 13, color: i ? '190,210,255' : '255,150,238', squash: 0.9, world: false });
        Fx.burst(x, y - 40 * u, { n: 16, speed: 460 * u, life: 0.9, size: 17, spr: 'star', g: 240 * u, spin: 7, world: false });
      } else if (o.toSky) { word = tx.constel; size = 40; col = '#fff6c2'; big = true; sub = NB.Text.plain(o.text); }
      else if (o.big > 0 || o.hard) word = '';              // 大きなことば（「5れんぞく 大ジャンプ！」「星の かけら」）に まかせる。1回の正解に、大きな字は1つ
      else if (o.stageUp) { word = tx.streakUp[o.stageUp]; size = 40 + 4 * o.stageUp; col = '#fff6c2'; big = true; sub = ''; }
      else if (w0 === 'best') { word = tx.words.best; size = 38; col = '#fff6c2'; big = true; }
      else if (w0 === 'swift') { word = tx.words.swift; size = 36; col = '#ffe066'; }
      else if (o.streak && T.STREAK_SAY.indexOf(o.streak) >= 0) { word = tx.streak(o.streak); size = 34; col = '#ffe066'; }
      else if (w0 === 'ok') { okN++; if (okN % T.OK_SAY_EVERY === 1) { word = tx.oks[Math.floor(okN / T.OK_SAY_EVERY) % tx.oks.length]; size = 29; } }
      else if (tx.words[w0]) { word = tx.words[w0]; size = w0 === 'again' || w0 === 'fixed' || w0 === 'deep' || w0 === 'kin' ? 34 : 31; col = w0 === 'again' || w0 === 'fixed' || w0 === 'kin' ? '#bfffd9' : '#ffffff'; if (w0 === 'kin' && o.of) sub = NB.Text.plain(o.of); }
      if (o.back > 0 && !word) { word = tx.slipBack; col = '#bfffd9'; }
      if (o.dodged && !big && (w0 === 'ok' || w0 === 'hint')) word = '';      // 「よけた」と、いっしょに言わない
      if (o.first) { word = tx.goUp; size = 58; col = '#ffe066'; big = true; sub = ''; }      // その子の いちばん最初の1ジャンプ：「ナイス！」のかわりに、いちばん大きい字
      if (o.liftN === 3 && !big) word = '';                 // 雲の上に出た瞬間は、着いた空の名前だけ（2つ同時に言わない）
      if (word) Fx.label(x + side * 185 * u, clamp(y + 74 * u, geo.gearY + 190 * u, geo.h - 60 * u), word, { size: size, color: col, sub: sub, life: o.toSky ? 2 : big ? 1.3 : 0.95, vy: o.toSky ? -8 : -22, big: big, slot: 'rank' });
      // のぼった高さ（+43m）：数字のほうへ とぶ
      Hud.gain(o.gain + o.back);
      if (o.over) Hud.pop('over');
      Hud.pop('alt');
      if (o.own && (o.big || o.step || o.stageUp || o.word === 'best' || o.word === 'kiwami' || o.toSky)) RC.joy(o.item && o.step ? 0.5 : 0.95);      // とび上がりの しぐさのあとに、その子の よろこび方
      NB.ZoneFx.correct(o, x, y);
    },

    // 待機の1問目を まちがえた：首をかしげて「うーん？」（考え方の行は、式の下に KG.Help が出す）
    think: function () { var u = geo.u; Fx.label(RC.charX() + (geo.flip ? 1 : -1) * 96 * u, RC.charY() - (RC.top() - 12) * u, tx.think, { size: 28, color: '#ffffff', life: 1.5, vy: -8, slot: 'poke' }); },
    // 正しい字を1つ打った：体のまわりに小さな光（重い問題では、ためた星が1つ ふえる）
    typed: function (n) { var u = geo.u, x = RC.charX(), y = RC.charY() - 40 * u; Fx.burst(x, y + 30 * u, { n: 3 + n, speed: 150 * u, life: 0.35, size: 9, spr: 'dotMe', g: -120 * u, spread: TAU, world: false }); },
    charge: function (n) { var u = geo.u, x = RC.charX(), y = RC.charY() - 40 * u; Fx.ring(x, y + 44 * u, { r0: 120, r1: 40, life: 0.32, w: 5, color: '255,236,150', squash: 0.4, world: false }); if (n >= T.CHARGE_MAX) Fx.burst(x, y, { n: 8, speed: 200 * u, life: 0.5, size: 12, spr: 'spark', g: 0, spread: TAU, world: false }); },

    // ずり落ちた（m ＝ 減った高さ。n ＝ この問題で何回目）：足場のかけらが落ち、すぐ下の雲がふわっと受けとめる
    slip: function (m, n) {
      NB.Guest.oh();
      var u = geo.u, x = RC.charX(), y = S.ch.onStar ? RC.charY() : geo.foot;
      Fx.burst(x, y + 8 * u, { n: 12, speed: 190 * u, life: 0.8, size: 22, spr: puffName(), g: 520 * u, dir: Math.PI / 2, spread: 2.4, alpha: 0.95 });
      Fx.ring(x, y + 26 * u, { r0: 20, r1: 110, life: 0.45, w: 6, squash: 0.32, world: false });
      if (n <= 1) Fx.label(x + (geo.flip ? 185 : -185) * u, clamp(y - 10 * u, geo.gearY + 170 * u, geo.h - 90 * u), tx.slip, { size: 30, color: '#e4efff', life: 0.85, vy: 26, slot: 'rank' });
      if (m >= 1) Hud.gain(-m);
    },
    hazardPass: function () { var u = geo.u; Fx.ring(RC.charX(), RC.charY() - 44 * u, { r0: 24, r1: 170, life: 0.34, w: 10, color: '255,236,150', squash: 0.9, world: false }); Fx.burst(RC.charX(), RC.charY() - 70 * u, { n: 8, speed: 320 * u, life: 0.5, size: 16, spr: puffName(), g: 0, dir: geo.flip ? Math.PI : 0, spread: 0.8, world: false }); },
    // 足場を1段とばした：そこにあった星が、高さの数字へ集まる
    passStep: function (k) {
      var u = geo.u, px = geo.cx + NB.Game.dxOf(k) * u * (geo.flip ? -1 : 1);
      NB.Rush.pass(k);
      if (!S.fl || S.fl.tier < 3) Fx.ring(px, geo.foot + 6 * u, { r0: 12, r1: 70, life: 0.26, w: 4, squash: 0.32 });
      Fx.fly(px, geo.foot - 60 * u, geo.hudX, 92 * u, 1, 'starSmall');
    },
    // 雲の海をつきぬけた（3問目）：雲のかけらが左右へはじけて、空がひらける
    burstCloud: function () {
      var u = geo.u, i;
      Fx.flashSky(0.75, '255,255,255');
      for (i = 0; i < 5; i++) Fx.burst(geo.left + geo.vis * (0.1 + 0.2 * i), geo.h * 0.42, { n: 5, speed: 420 * u, life: 0.9, size: 44, spr: puffName(), g: 260 * u, spread: TAU, alpha: 0.9, grow: true });
      Fx.ring(RC.charX(), RC.charY() - 40 * u, { r0: 40, r1: 420, life: 0.7, w: 14, squash: 0.7, world: false });
    },
    // むかしの自分を追いぬいた
    passed: function () { rival.pop = 1; if (rival.y != null && S.rv) Fx.ring(geo.cx + (geo.flip ? 178 : -178) * geo.u, rival.y - 40 * geo.u, { r0: 20, r1: 120, life: 0.45, w: 6, color: '190,255,220', squash: 0.8 }); },

    // つぎの道の絵ボタンの中身：出発の場所の空と地面を、小さく写す
    wayPic: function (cv2, id) {
      var w = NB.Ways.get(id), g = cv2.getContext('2d'), W = cv2.width, H = cv2.height;
      Art.wayReady(w);
      var gr = Art.ground[w.ground], s = H * 0.72 / gr.h, pic = NB.Render.wayFocus[w.ground] || 0.3;
      g.drawImage(Art.sky[w.tiers[0]], 0, 0, 4, 256, 0, 0, W, H);
      g.drawImage(gr, -gr.w * s * pic, H - gr.h * s, gr.w * s, gr.h * s);
    },
    wayFocus: { town: 0.24, candy: 0.24, island: 0.5, snowmt: 0.24, forest: 0.1, city: 0.6, port: 0.12 },

    // そらランクが上がった：空いっぱいに星がふる
    celebrate: function () {
      var u = geo.u, i;
      Fx.flashSky(0.6, '255,244,200');
      Fx.wave('255,236,150');
      for (i = 0; i < 4; i++) Fx.burst(geo.left + geo.vis * (0.15 + 0.23 * i), geo.h * 0.2, { n: 14, speed: 420 * u, life: 1.8, size: 18, spr: 'star', g: 360 * u, spin: 6, spread: TAU });
      Fx.ring(RC.charX(), RC.charY() - 40 * u, { r0: 30, r1: 360, life: 1, w: 12, color: '255,236,150', squash: 0.6, world: false });
    },

    landed: function (type) {
      if (type !== 'star') RC.land();
      var u = geo.u, x = RC.charX(), y = type === 'star' ? RC.charY() + 4 * u : geo.foot;
      Fx.ring(x, y + 8 * u, { r0: 24, r1: type === 'star' ? 130 : 96, life: 0.3, w: 6, squash: 0.32, color: type === 'star' ? '255,226,120' : '255,255,255', world: false });
      Fx.burst(x, y + 8 * u, { n: 6, speed: 170 * u, life: 0.4, size: type === 'star' ? 13 : 18, spr: type === 'star' ? 'spark' : puffName(), g: 0, dir: -Math.PI / 2, spread: 3.8, alpha: 0.9, world: false, grow: type !== 'star' });
    },
    gearUp: function (g, label) {
      Hud.pop('gear');
      if (label) Hud.banner(label, 'fever', { life: 1.0 });
    },
    banner: function (label, kind) { Hud.banner(label, kind); },
    // きれいに答えた：星座の星がともる（skyshow.js）
    star: function (con, r) { NB.SkyShow.star(con, r, RC.charX(), RC.charY()); },
    starShow: function (con) { NB.SkyShow.starShow(con); },
    // ラストジャンプ：のぼった高さは、目の前の高度の数字にも足される（frame.js）。1プレイでいちばん大きいジャンプに見せる：
    // ばね雲と同じ 空全体の光 ＋ 色の波を2回 ＋ キャラクターの後ろの光の輪、足場の雲は下へ見えなくなるまで流れる。星はキャラクターにかからないよう下へ とぶ。
    // best（勝った回・新記録の回）は、もう1段：波をもう1回・左右で星がはじける
    // kind 'perfect'（全問正解の金の輪）・'clear'（延長 15 問。空の はしまで とんだ）は、もう1段ずつ大きく
    lastJump: function (label, sub, best, kind) {
      var u = geo.u, x = RC.charX(), y = RC.charY(), i;
      Fx.flashSky(0.75, '255,244,200');
      Fx.wave('255,220,240');
      Fx.wave('255,236,150', 0.3);
      Fx.burst(x, y + 14 * u, { n: 44, speed: 560 * u, life: 1.5, size: 17, spr: 'star', g: 420 * u, spin: 7, dir: Math.PI / 2, spread: 2.5 });
      Fx.burst(x, y + 6 * u, { n: 12, speed: 320 * u, life: 0.9, size: 28, spr: puffName(), g: 80 * u, dir: Math.PI / 2, spread: 2.8, alpha: 0.95, grow: true });
      Fx.ring(x, y, { r0: 30, r1: 360, life: 0.6, w: 14, color: '255,236,150', squash: 0.42 });
      Fx.ring(x, y, { r0: 14, r1: 240, life: 0.45, w: 9, color: '255,255,255', squash: 0.42 });
      if (best) {
        Fx.wave('190,255,220', 0.62);
        for (i = 0; i < 2; i++) Fx.burst(geo.left + geo.vis * (i ? 0.78 : 0.2), geo.h * 0.3, { n: 22, speed: 560 * u, life: 1.6, size: 18, spr: 'star', g: 300 * u, spin: 6, spread: TAU, world: false });
        Fx.ring(x, y - 40 * u, { r0: 40, r1: 520, life: 0.8, w: 14, color: '190,255,220', squash: 0.8 });
      }
      if (kind) {
        Fx.labels.length = 0;                               // 「神速」などの小さい言葉は消して、いちばん大きいことだけを言う
        for (i = 0; i < 3; i++) Fx.ring(x, y - 50 * u, { r0: 60 + 40 * i, r1: 300 + 170 * i, life: 1 + 0.2 * i, w: 18, color: '255,214,92', squash: 0.92, world: false });
        for (i = 0; i < (kind === 'clear' ? 5 : 2); i++) Fx.burst(geo.left + geo.vis * (0.12 + 0.19 * i), geo.h * (0.18 + 0.1 * (i % 2)), { n: 16, speed: 520 * u, life: 1.8, size: 19, spr: 'star', g: 260 * u, spin: 6, spread: TAU, world: false });
        if (kind === 'clear') { Fx.wave('255,190,230', 0.5); Fx.wave('190,240,255', 0.75); }
      }
      Hud.only(label, sub);
    },
    // 結果から再発射：空が 0m まで一気に下りる（game.js が S.diving を立てる）。白くとばさず、うすい光だけ重ねる
    restart: function () { NB.Rush.reset(); Fx.flashSky(0.55, '255,255,255'); Sky.passer(null); drop = 0; found = null; sky = null; gemAt = null; okN = 0; S.rainbowAt = null; rival.y = null; rival.last = null; rival.pts.length = 0; RC.reset(); },
    // つつかれた：その子の しぐさ（3とおりを順に）と、ひとこと。計算も時計も止めない（game.js は何も知らない）
    pokeChara: function () {
      var u = geo.u, k, drill = NB.Drill && NB.Drill.open && NB.Drill.active(), x = drill ? geo.charX : RC.charX(), y = drill ? geo.charY + 40 * u : RC.charY();
      k = RC.poke();
      var side = !drill && S.scene === 'result';           // 結果の画面では、カードに かくれないよう、頭の上の 少しテンキー側に言う
      Fx.label(side ? x + (geo.flip ? -1 : 1) * 40 * u : x, side ? y - (RC.top() + 12) * u : clamp(y - (RC.top() + 22) * u, 40 * u, geo.h), tx.pokeSay[E.charaId][k], { size: 26, color: '#ffffff', life: 0.95, vy: -16, slot: 'poke' });
      Fx.burst(x, y - 60 * u, { n: 5, speed: 170 * u, life: 0.5, size: 12, spr: 'spark', g: 0, spread: TAU, world: false });
      return k;
    },
    // つついた所が、キャラクターの上か（画面の座標）
    onChara: function (cx, cy) {
      var u = geo.u, drill = NB.Drill && NB.Drill.open && NB.Drill.active(), x = geo.ox + (drill ? geo.charX : RC.charX()), y = geo.oy + (drill ? geo.charY + 40 * u : RC.charY());
      return Math.abs(cx - x) < 78 * u && cy > y - (RC.top() + 26) * u && cy < y + 34 * u;
    },
    joy: function (late) { RC.joy(late); },
    // みらいの自分の絵を 先に作っておく（rush.js の warm）。作ったら true
    warmRival: function () { if (gilt[E.charaId]) return false; goldOf(E.charaId); return true; },
    // ◆ 自分の記録を こえた（rival.js）
    record: function (base) { NB.Rush.record(); RC.joy(0); Hud.record(base); },
    // 延長の空で、3問ごとに大きく通りすぎる
    passer: function (id) { Sky.passer(id); },
    // はじめて会った図鑑のなかまが、空にあらわれる
    found: function (id) { found = { id: id, t: 0 }; },

    // タイトルの絵（rendertitle.js）
    portrait: function (canvas, id) { if (NB.RenderTitle) NB.RenderTitle.draw(canvas, id || E.charaId); },
  };

  NB.Render = R;
})();
