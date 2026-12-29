/*
 * ズバッと！ほしがえし — 「どっちを 切る？」（docs/spec-final3.md 3.3・§1）。1合戦に1回、右に2つの式が ならぶ
 *   大物（重い式）… 解けたら 点が pick.big 倍・いきおいが2つ。がんこものが 群れの前に のっしのっしと出てくる
 *   群れ（軽い式）… ふつうの1問
 * えらび方は2つ：札を押す／そのまま答えを打つ（1字目が ちがう2つを ならべるので、打った字で どちらか分かる）。
 *   どちらの1字目でもない字は、まちがいに数えない（「どっちか えらんでね」）。pick.wait だれも えらばなければ、軽いほうに決まる。計算の流れは止めない。
 * 問題を2つ えらぶのは acts.js の A.pair。えらばなかったほうは「出さなかった」ことにする（KG.Learn.discard）。式の札は ui.js の showPicks。
 * ここは、いつ出すか・どちらに決まったか・戦場の絵（大物と、上の札）。tools/sim-zuba.js も このファイルを そのまま回す。
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var Tune = ZB.Tune, F = ZB.Field, Fx = ZB.Fx, Sfx = ZB.Sfx, Art = ZB.Art, T = ZB.T, G = ZB.Game, X = G.X;
  var P = (ZB.Pick2 = {});
  P.big = null;                  // 戦場の大物 { t, x, tx, z, v, out: 去っていく秒（−1 まだ）}

  // いま出すか。大乱戦の2つめの群れから。大乱戦の無い短い合戦では、先陣の2つめの群れ
  P.want = function () {
    var B = X.B, m = B.melee, w = B.wave, gk = G.gradeKey();
    if (B.wantPick) return true;
    if (B.picks || (X.save.battles | 0) < Tune.pick.from[gk] || B.rally > 0 || B.quiet || B.lastDue || B.threat || B.after || B.hpZero || !w) return false;
    if (B.phase === 'melee') return !m.midDue && m.n >= 1 && m.n < m.cap && (w.n <= 1 || (w.n <= 2 && w.left >= 0.5));      // 群れが まだ半分より多く いる間（まちがえた すぐあとで見送っても、つぎの1問で出せる）
    return B.phase === 'van' && !m.on && B.asked >= 4 && (w.n <= 1 || (w.n <= 2 && w.left >= 0.5)) && B.kuzure > 0;
  };
  // 出すなら { a: 重い問題, b: 軽い問題 }。出さないときは null
  P.pair = function () {
    var B = X.B, q;
    if (!P.want()) return null;
    B.wantPick = false; B.pickTry = (B.pickTry | 0) + 1;
    q = ZB.Acts.pair();
    if (q || B.pickTry > 3) B.picks = 1;           // ちょうどよい2問が見つからなければ、あと3回まで ためす
    if (!q) G.log('pick', { state: 'none' });
    return q;
  };
  P.show = function (c, now) {
    var q = c.pick;
    P.big = { t: 0, x: -0.2, tx: 0.33, z: 0.5, v: Math.random() < 0.5 ? 0 : 1, out: -1, said: false, mx: 0, my: 0 };
    X.B.front = Math.max(X.B.front, Tune.front0);      // 切られて さがっていた群れも、えらぶ間は 見える所まで 出てくる
    X.ui.showPicks(q, function (which) { P.choose(which); });
    Fx.setBanner(Art.label(T('pick'), 'bannerGold'), Art.label(T('pickSub2'), 'sub'), 1.5);
    Sfx.pickIn();
    G.log('pick', { state: 'ask', a: q.a.key, b: q.b.key });
  };
  // 札を押した・待ちすぎた。typed = 答えの1字目を打って えらんだ
  P.choose = function (which, typed) {
    var c = X.cur, q = c && c.pick, now = performance.now(), b = P.big;
    if (!q || G.scene !== 'play') return false;
    KG.Learn.discard(X.learn, which === 'a' ? q.b : q.a);
    c.pick = null;
    X.ui.showPicks(null);
    if (b) { if (which === 'a') { P.big = null; F.guardAt = b.x; } else { b.out = 0; } }
    X.B.front = Math.min(X.B.front, Tune.front0);
    G.picked(which === 'a' ? q.a : q.b, which, !!typed, now);
    if (which === 'a') { F.clash('guard'); if (F.guard) { F.guard.x = F.guardAt; F.guard.big = 1.22; F.guard.v = b ? b.v : 0; } X.cur.clash = true; }
    Sfx.pickOn(which === 'a');
    G.log('pick', { state: which, typed: !!typed, key: X.cur.p.key });
    return true;
  };
  P.typed = function (key, now) {
    var q = X.cur.pick, w = q.b.answer.keys[0] === key ? 'b' : q.a.answer.keys[0] === key ? 'a' : '';
    if (w) { P.choose(w, true); return true; }
    X.ui.pickMiss(); Sfx.keyOff(); G.log('ignored', { key: key, pick: true });
    return false;
  };
  P.tick = function (c, now) { if (now - c.shownAt > Tune.pick.wait) P.choose('b'); };
  P.off = function () { P.big = null; if (X.ui) X.ui.showPicks(null); };

  // ------------------------------------------------------------ 戦場の絵（render.js の R.draw から。群れのあと）
  P.update = function (dt) {
    var b = P.big;
    if (!b) return;
    b.t += dt;
    if (b.out >= 0) { b.out += dt; b.x -= dt * 1.1; if (b.x < -0.25) P.big = null; return; }
    b.x += (b.tx - b.x) * Math.min(1, dt * 6);
    // 前のほうから切られて のこりが 画面の外にいるときは、見える所まで 前に出てもらう（えらんだら もとの所へ）
    if (X.B && X.cur && X.cur.pick && seen() < 16 && X.B.front < 0.95) X.B.front += dt * 0.7;
    if (!b.said && b.x > b.tx - 0.03) { b.said = true; Fx.shake(7); Fx.dust(b.x * F.W, F.gy(b.z), F.u, 14, 1.6); }
  };
  // 札：下向きの しっぽつき。よく見えるように ゆれる
  function tag(ctx, text, x, y, u, t, col, ph) {
    var l = Art.label(text, 'sign'), k = 1.5 * u, w = l.w * k + 26 * u, h = 44 * u, yy = y + Math.sin(t * 4.4 + ph) * 5 * u;
    ctx.save();
    if (ZB.Render.mirror) { ctx.translate(x, 0); ctx.scale(-1, 1); ctx.translate(-x, 0); }
    ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x - 13 * u, yy + h / 2 - 3 * u); ctx.lineTo(x, yy + h / 2 + 17 * u); ctx.lineTo(x + 13 * u, yy + h / 2 - 3 * u); ctx.closePath();
    ctx.strokeStyle = ZB.Ink; ctx.lineWidth = 7 * u; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
    Art.tools.rrect(ctx, x - w / 2, yy - h / 2, w, h, 14 * u); ctx.stroke(); ctx.fill();
    ctx.fillStyle = col; ctx.fillRect(x - 10 * u, yy + h / 2 - 6 * u, 20 * u, 7 * u);
    Art.put(ctx, l, x, yy, k);
    ctx.restore();
  }
  // 大物の左に 見えている数
  function seen() { var i, j, a, n = 0; for (i = 0; i < F.lanes.length; i++) { a = F.lanes[i]; for (j = 0; j < a.length; j++) if (a[j].x > 0.02 && a[j].x < 0.24) n++; } return n; }
  // 大物に かくれていない所で、いちばん奥の 見えている列の まん中
  function mobSpot() {
    var i, j, a, n, sx;
    for (i = 0; i < F.lanes.length; i++) {
      a = F.lanes[i]; n = sx = 0;
      for (j = 0; j < a.length; j++) if (a[j].x > 0.02 && a[j].x < 0.24) { n++; sx += a[j].x; }
      if (n >= 2) return { x: sx / n, z: a[0].z };
    }
    return null;
  }
  P.draw = function (ctx, t, u, W) {
    var b = P.big, sp, k, x, y, hop, c = X.cur;
    if (!b) return;
    sp = Art.guards && Art.guards[b.v]; if (!sp) return;
    k = 178 * 1.22 * u / 64; x = b.x * W; y = F.gy(b.z);
    hop = b.out >= 0 || b.x < b.tx - 0.03 ? Math.abs(Math.sin(b.t * 13)) * 20 * u : Math.max(0, Math.sin(b.t * 5)) * 9 * u;
    ctx.fillStyle = 'rgba(22,24,72,0.3)'; ctx.beginPath(); ctx.ellipse(x, y, 82 * u, 12 * u, 0, 0, 6.283); ctx.fill();
    ctx.globalAlpha = 0.65; Art.put(ctx, Art.glow, x, y - 96 * u, 5.6 * u); ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(x, y - hop); ctx.rotate(Math.sin(b.t * 2.6) * 0.03); Art.put(ctx, sp, 0, 0, k); ctx.restore();
    if (b.out < 0 && c && c.pick && b.t > 0.3) {
      tag(ctx, T('pickBig'), x, y - 268 * u, u, t, '#ffe45c', 0);
      sp = mobSpot();                              // 「群れ」の札は、いま見えている敵の頭の上（船の国などで、だれもいない所を さしていた）
      if (sp) { x = sp.x * W; y = F.gy(sp.z) - 104 * u; if (!b.mx) { b.mx = x; b.my = y; } b.mx += (x - b.mx) * 0.12; b.my += (y - b.my) * 0.12; }
      if (b.mx) tag(ctx, T('pickMob'), Math.max(64 * u, b.mx), b.my, u, t, '#d5e4ff', 1.6);
    }
  };
})();
