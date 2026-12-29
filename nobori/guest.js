/*
 * ほしのぼり — 考えている間の お客さん（docs/spec-final3.md 4.4）。4秒より長く考えていると、その空の生き物や なかまが となりへ遊びに来る。
 * 急がせない：時計・高さ・音・式には何もしない。見ているだけ・いっしょに考える・ひとりで遊ぶ・うとうと を、4秒ごとに かえる（同じ絵が続かない）。
 * 解いたら：いっしょに とんでついてくる（つぎの問題も となりにいる）か、手をふって帰る。1ぴきが いるのは 1〜3問。帰ったら しばらく おいてから、べつの子。
 *
 *   render.js から：NB.Guest.update(dt, scrollPx) → NB.Guest.draw(ctx)（足場の手前・キャラクターの うしろ）。NB.Guest.shift()・side() → むかしの自分が よける度合い（0〜1）と、お客さんの立つ所（px）
 *   render.js の correct から：NB.Guest.solved()。まちがい：NB.Guest.oh()
 *   だれが来るか：空（道・段・昼か夜か）で決まる（BY）。3回に1回は、もう いっしょに とべる なかま（顔のある子。collect.js）
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var E, geo, S, T, RC, Sky, tx, Art;
  var me = null;                 // いまの お客さん { id, pal（なかまの子か）, st:'in'|'stay'|'bye', t, x, y, vx, vy, n（いっしょに解いた数）, max, say, sayT, joy, oh, act }
  var visits = 0, last = '', rest = 0, order = {}, of = null, side = 0;

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

  // 空ごとの お客さん。段 0〜1（出発・雲の上）・2（高い空）・3（星空）・4（宇宙）・5（ゴールの星）・6〜（その先・延長）
  var BY = {
    machi: [['kotori', 'kumoko'], ['tako', 'kotori'], ['hoshiko', 'komori'], ['wanko', 'hoshiko']],
    okashi: [['cookie', 'kumoko'], ['cookie', 'tako'], ['hoshiko', 'cookie'], ['cookie', 'wanko']],
    umi: [['tobiuo', 'kotori'], ['tobiuo', 'tako'], ['hoshiko', 'tobiuo'], ['wanko', 'tobiuo']],
    yuki: [['yukinko', 'kumoko'], ['yukinko', 'tako'], ['yukinko', 'hoshiko'], ['wanko', 'yukinko']],
    mori: [['momonga', 'kotori'], ['momonga', 'tako'], ['momonga', 'komori'], ['hoshiko', 'momonga']],
    yoru: [['komori', 'hoshiko'], ['komori', 'momonga'], ['hoshiko', 'komori'], ['wanko', 'hoshiko']],
    uchuu: [['wanko', 'hoshiko'], ['hoshiko', 'wanko'], ['wanko', 'chou'], ['chou', 'wanko']],
  }, GOAL = ['hitsuji', 'wanko'], FAR = ['chou', 'hoshiko', 'hitsuji'], FACE = ['usagi', 'neko', 'hoshi', 'penguin', 'kitsune', 'doragon'];

  function pals() { var c = NB.Collect; return FACE.filter(function (id) { return id !== E.charaId && id !== last && c && c.charaOpen(S.save, id) && NB.Meta.runs(S.save) > 0; }); }
  function choose() {
    var z = S.zoneIdx, w = BY[S.way ? S.way.id : 'machi'] || BY.machi, list = S.over || z > 5 ? FAR : z === 5 ? GOAL : w[Math.max(0, z - 1)], p = pals(), k = list.join(), i, id;
    if (visits % 3 === 2 && p.length) return { id: p[(visits + S.run) % p.length], pal: true };
    i = order[k] == null ? 0 : order[k] + 1;
    id = list[i % list.length]; if (id === last && list.length > 1) id = list[++i % list.length];
    order[k] = i;
    return { id: id, pal: false };
  }
  function call() {
    var c = choose(), d = geo.flip ? 1 : -1;
    me = { id: c.id, pal: c.pal, st: 'in', t: 0, x: 0, y: 0, vx: 0, vy: 0, n: 0, max: 1 + (visits * 2 + 1) % 3, say: tx.guestHi[visits % tx.guestHi.length], sayT: 0, joy: 0, oh: 0, act: visits % 4, actT: 0, px: 0 };
    visits++; last = c.id;
    me.x = geo.flip ? geo.left + geo.vis + 70 * geo.u : geo.left - 70 * geo.u; me.y = RC.charY() - 150 * geo.u; me.d = d;
    NB.Game._.ev('guest', { id: c.id, pal: c.pal });
  }
  // 立つ所：キャラクターの となり（式バーと反対の側）
  function spot() { var u = geo.u, d = geo.flip ? 1 : -1; return { x: clamp(RC.charX() + d * 134 * u, geo.left + 58 * u, geo.left + geo.vis - 58 * u), y: Math.min(RC.charY() - 34 * u, geo.h - 40 * u) }; }      // （尾は 首から よこへ なびくので、その上に うかぶ）

  function update(dt, scroll) {
    var u = geo.u, p, k, think, w;
    if (of !== S.stats) { of = S.stats; me = null; rest = 0; }
    side += ((me && me.st !== 'bye' ? 1 : 0) - side) * (1 - Math.exp(-dt * 5));
    if (S.scene !== 'play') { if (S.scene !== 'pause') me = null; return; }
    if (S.ending > 0) { me = null; return; }
    rest = Math.max(0, rest - dt);
    if (!me) {
      think = S.item && !S.fork && !S.hz && !(S.over && !S.final) && !(NB.Flight.air().tame > 0) && S.gt - S.shownGt >= T.GUEST_MS && S.gt - S.inputGt > 700 && S.judge && !S.judge.done;
      if (think && !(rest > 0)) call(); else return;
    }
    me.t += dt; me.actT += dt; me.sayT += dt; me.joy = Math.max(0, me.joy - dt); me.oh = Math.max(0, me.oh - dt);
    if (me.st === 'bye') {
      // 手をふりながら、世界といっしょに下へ。さいごは 横へ とんでいく
      me.y += scroll * 0.55 + (me.t < 0.9 ? 6 : 30) * u * dt; me.x += me.d * (me.t < 0.8 ? 10 : 260 * (me.t - 0.8)) * u * dt; me.y -= (me.t > 0.8 ? 120 * (me.t - 0.8) : 0) * u * dt;
      if (me.t > 2 || me.y > geo.h + 90 * u || me.x < geo.left - 90 * u || me.x > geo.left + geo.vis + 90 * u) { me = null; rest = T.GUEST_REST; }
      return;
    }
    if (S.fork || (S.hz && S.hz.state === 'come')) { bye(); return; }
    p = spot();
    // ひとり遊び（act 2）：まわりを くるっと1周
    if (me.st === 'stay' && me.act === 2 && me.actT < 2.2) { k = me.actT / 2.2; w = k * k * (3 - 2 * k) * Math.PI * 2; p.x += me.d * (Math.cos(w) - 1) * 40 * u; p.y -= Math.sin(w) * 74 * u; }
    k = me.st === 'in' ? 3.6 : 7.5;                        // 来るときは ふわっと、いっしょに とぶときは すぐ うしろを
    me.px = me.x;
    me.x += (p.x - me.x) * (1 - Math.exp(-dt * k)); me.y += (p.y - me.y) * (1 - Math.exp(-dt * k));
    if (me.st === 'in' && me.t > 1.15) { me.st = 'stay'; me.actT = 0; }
    if (me.st === 'stay' && me.actT > 4.2) { me.actT = 0; me.act = (me.act + 1) % 4; }      // 0 いっしょに式を見る・1 星で遊ぶ・2 くるっと とぶ・3 うとうと（長く考えているとき）
  }
  function bye() { if (!me || me.st === 'bye') return; me.st = 'bye'; me.t = 0; me.joy = 2; me.say = tx.guestBye[visits % tx.guestBye.length]; me.sayT = 0; }

  function draw(ctx) {
    var u = geo.u, q, y, bob, d = geo.flip ? 1 : -1, a, w, f, m, spd;
    if (!me || !(S.scene === 'play' || S.scene === 'pause')) return;
    bob = Math.sin(E.time * 2.3) * 5 * u; y = me.y + bob;
    a = me.st === 'bye' ? clamp((2 - me.t) / 0.5, 0, 1) : clamp(me.t / 0.25, 0, 1);
    q = { t: E.time, flap: me.st === 'in' || me.joy > 0 ? 1.5 : 1, look: 0, joy: me.joy > 0 ? 1 : 0, wave: me.st === 'bye' || (me.st === 'in' && me.t > 0.5) || (me.st === 'stay' && me.actT < 0.7 && me.n === 0) ? 1 : 0, nap: 0, oh: me.oh > 0 ? 1 : 0 };
    if (me.st === 'stay' && !q.joy) { if (me.act === 0) q.look = 1; if (me.act === 3 && me.actT > 0.6) q.nap = 1; }
    spd = clamp((me.x - me.px) / (6 * u), -1, 1);
    ctx.globalAlpha = 0.4 * a; w = 96 * u; ctx.drawImage(Art.spr.glow, me.x - w, y - 52 * u - w, w * 2, w * 2);
    ctx.globalAlpha = a;
    ctx.save(); ctx.translate(me.x, y); ctx.rotate(spd * 0.16 + (me.act === 0 && me.st === 'stay' ? -d * 0.07 * Math.sin(E.time * 1.7) : 0)); if (geo.flip) ctx.scale(-1, 1);
    if (me.pal) {
      m = NB.Moves.of(me.id, { t: E.time, mode: me.st === 'in' ? 'up' : 'hover', ft: me.t, p: 0.5, typed: 0, think: q.look, land: 99, slip: 99, joy: me.joy > 0 ? 1.25 - Math.min(1.24, me.joy) : 99, poke: 99, pk: 0, gear: 1, blink: q.nap === 1 });
      RC.rig(ctx, me.id, 0, 0, u * 0.98, false, m, a, 1, 0, 0);
    } else NB.GuestArt.draw(ctx, me.id, 0, 0, u * 1.24, q);
    ctx.restore();
    // もちもの・ようす：考え中の「・・・」、おてだまの星、ねいき
    if (me.st === 'stay' && !q.joy && !q.oh) {
      f = clamp(me.actT * 3, 0, 1) * clamp((4.2 - me.actT) * 3, 0, 1);
      if (me.act === 0) { ctx.globalAlpha = 0.95 * f; ctx.fillStyle = Art.INK; ctx.beginPath(); ctx.ellipse(me.x, y - 138 * u, 30 * u, 17 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(me.x, y - 138 * u, 27 * u, 14 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#6f86d8'; for (w = 0; w < 3; w++) { ctx.globalAlpha = f * (0.35 + 0.65 * Math.max(0, Math.sin(E.time * 3.2 - w * 0.9))); ctx.beginPath(); ctx.arc(me.x + (w - 1) * 13 * u, y - 138 * u, 4 * u, 0, 7); ctx.fill(); } }
      else if (me.act === 1) for (w = 0; w < 2; w++) { m = (E.time * 0.75 + w * 0.5) % 1; spd = 13 * u; ctx.globalAlpha = f; ctx.drawImage(Art.spr.starSmall, me.x + (m - 0.5) * (w ? -50 : 50) * u - spd, y - (112 + 58 * Math.sin(m * Math.PI)) * u - spd, spd * 2, spd * 2); }
      else if (me.act === 3) for (w = 0; w < 2; w++) { m = (E.time * 0.4 + w * 0.5) % 1; ctx.globalAlpha = f * Math.sin(m * Math.PI) * 0.9; NB.Hud.text('Z', me.x + (32 + 22 * m) * u, y - (104 + 40 * m) * u, (15 + 9 * m) * u, '#ffffff', 5 * u); }
    }
    // ひとこと（来たとき・帰るとき）
    if (me.say && me.sayT < 1.9 && (me.st !== 'in' || me.t > 0.55)) bubble(ctx, me.say, me.x, y - 146 * u, clamp((1.9 - me.sayT) * 4, 0, 1));
    ctx.globalAlpha = 1;
  }
  function bubble(ctx, str, x, y, a) {
    var u = geo.u, w, h = 34 * u, r = 15 * u, x0;
    ctx.font = Math.round(18 * u) + "px 'KG Round', sans-serif"; w = ctx.measureText(str).width + 26 * u;
    x0 = clamp(x - w / 2, geo.left + 8 * u, geo.left + geo.vis - w - 8 * u);
    ctx.globalAlpha = a; ctx.fillStyle = '#ffffff'; ctx.strokeStyle = Art.INK; ctx.lineWidth = 3 * u; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x0 + r, y - h / 2); ctx.arcTo(x0 + w, y - h / 2, x0 + w, y + h / 2, r); ctx.arcTo(x0 + w, y + h / 2, x0, y + h / 2, r); ctx.lineTo(x + 7 * u, y + h / 2); ctx.lineTo(x, y + h / 2 + 10 * u); ctx.lineTo(x - 7 * u, y + h / 2); ctx.arcTo(x0, y + h / 2, x0, y - h / 2, r); ctx.arcTo(x0, y - h / 2, x0 + w, y - h / 2, r); ctx.closePath();
    ctx.stroke(); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = Art.INK; ctx.fillText(str, x0 + w / 2, y + 1 * u);
  }

  NB.Guest = {
    init: function (env, o) { E = env; geo = env.geo; S = NB.Game.S; T = NB.Tune; RC = NB.RenderChara; Sky = NB.Sky; Art = NB.Art; tx = o.tx; },
    update: update, draw: draw,
    // 解けた：いっしょに とぶ（そのまま つぎの問題も となりに）か、手をふって帰る
    solved: function (own) { if (!me || me.st === 'bye') return; var brief = me.t < 2.5 && own; if (!brief) me.n++; me.joy = 1.2;      // 来たばかりで解けた：すぐ帰らずに、いっしょに とぶ
       me.oh = 0; if (me.st === 'in') me.st = 'stay'; if (!brief && (me.n >= me.max || !own)) bye(); else { me.act = 1; me.actT = 0; } },
    oh: function () { if (me && me.st !== 'bye') me.oh = 0.8; },
    who: function () { return me ? me.id : ''; },
    shift: function () { return side; },
    side: function () { return spot().x; },      // お客さんの立つ所（px）
    BY: BY, GOAL: GOAL, FAR: FAR,
  };
})();
