/*
 * ほしのぼり — 画面いっぱいの「もらった！」：かざり・なかま・たびのゴール・図鑑の新しい絵（docs/spec-final2.md 4.5）。
 * ラストジャンプのあと、結果のカードの前に、1回に1つだけ（重なったら、下の RANK の上のもの。のこりは結果のカードに小さく）。
 *   かざり：空から回りながら落ちてきて（0.5秒）、いっしょに とんだ子が身につける → よろこぶ。下に「つぎは ◯◯（つぎの 1回で もらえる！）」。
 *   なかま：その子が とびこんできて よろこぶ。「この子で とぶ！」で、つぎの回から その子に。
 *   図鑑：その絵を1まい大きく。
 *   ◆ 小5は「付ける／あとで」を えらべる（あとで ＝ 前のかざりのまま。もらった物は「ずかん・かざり」に入っている）。小2は「つぎへ」だけ（付いたまま）。
 *   ◆ 乗り物（ロケット・紙ひこうき・グライダー）は、どうぶつとは べつの見せ方：下から とんできて、光の線が機体を ぬりかえる／部品が がちっと付く／炎が 色を変えて ふき出す。
 * 絵は この画面の canvas 1まい（出ている間、うしろの空は描かない。main.js）。押すボタンは DOM。計算・記録には関係しない。
 *
 *   NB.Present.init({ tx, profile })
 *   var g = NB.Present.pick(r)               結果 r（frame.js の S.result）から、大きく見せる1つ → { kind:'chara'|'moon'|'deco'|'zoo', id, rest:[{ kind, id }] } | null（見せるものが無い）
 *   NB.Present.open(g, onClose)              onClose(fly)（fly ＝ 「この子で とぶ」を押した）
 *   NB.Present.active() / NB.Present.frame(dt)
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var $ = function (id) { return document.getElementById(id); };
  var TAU = Math.PI * 2, RANK = ['chara', 'moon', 'deco', 'zoo'];
  var tx, profile, Art, cv, g, cur = null, bits = [], offs = [];

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function pick(r) {
    var c = r && r.collect, list = [], out;
    if (!c) return null;
    c.charas.forEach(function (id) { list.push({ kind: 'chara', id: id }); });
    if (c.moon) list.push({ kind: 'moon', id: NB.Collect.destOf(c.moon - 1).id });
    if (c.deco) list.push({ kind: 'deco', id: c.deco, was: c.decoWas || '' });
    c.zoo.slice().reverse().forEach(function (id) { list.push({ kind: 'zoo', id: id }); });
    if (!list.length) return null;
    list.sort(function (a, b) { return RANK.indexOf(a.kind) - RANK.indexOf(b.kind); });
    out = list[0]; out.rest = list.slice(1);
    return out;
  }

  function nameOf(o) { return o.kind === 'deco' ? NB.Deco.name(o.id, NB.Render.charaId(), profile.grade) : o.kind === 'chara' ? tx.charas[o.id] : o.kind === 'moon' ? tx.dests[o.id] : tx.zoo[o.id]; }
  function button(act, cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.setAttribute('data-kg-act', act); offs.push(KG.Platform.onTap(b, fn, { on: 'up' })); return b; }

  function open(o, onClose) {
    var S = NB.Game.S, box = $('present'), acts = $('preActs'), nx, d, n, on = {}, k;
    close();
    cv = $('preCv'); g = cv.getContext('2d'); Art = NB.Art; bits.length = 0;
    // 身につける前の すがた（落ちてくる間は、これまでのかざりのまま）
    d = S.save.deco ? S.save.deco.on : {}; for (k in d) on[k] = d[k];
    if (o.kind === 'deco') on[NB.Deco.get(o.id).slot] = o.was || '';
    cur = { o: o, t: 0, hit: false, on: on, wear: d, chara: o.kind === 'chara' ? o.id : NB.Render.charaId(), done: onClose, joy: -9, ride: o.kind === 'deco' && NB.Deco.rides(NB.Render.charaId()) };
    acts.textContent = ''; n = $('preNext'); n.textContent = ''; n.classList.remove('nb-on');
    if (o.kind === 'chara') {
      acts.appendChild(button('present-fly', 'kg-btn kg-btn-big', tx.flyWith, function () { finish(true); }));
      acts.appendChild(button('present-ok', 'kg-btn kg-btn-small kg-btn-sub', tx.gotLater, function () { finish(false); }));
    } else if (o.kind === 'deco' && profile.grade >= 4) {
      acts.appendChild(button('present-ok', 'kg-btn kg-btn-big', tx.wearIt, function () { finish(false); }));
      acts.appendChild(button('present-later', 'kg-btn kg-btn-small kg-btn-sub', tx.gotLater, function () { if (cur && cur.t >= 0.7) NB.Game._.decoLater(o.id, o.was); finish(false); }));
    } else acts.appendChild(button('present-ok', 'kg-btn kg-btn-big', tx.gotGo, function () { finish(false); }));
    // つぎに もらえるもの：影と「つぎの 1回で もらえる！」（かざりのときだけ）
    if (o.kind === 'deco') {
      nx = NB.Deco.next(S.save, profile.grade);
      if (nx) {
        n.appendChild(NB.Home.shadow(NB.Deco.icon(nx.id, 0, cur.chara), 74));
        k = el('span', ''); k.appendChild(el('small', '', tx.gotNext + ' ' + nx.name)); k.appendChild(el('b', '', nx.left <= 1 ? tx.decoNext : tx.decoLeft(nx.left))); n.appendChild(k);
        n.classList.toggle('nb-soon', nx.left <= 1);
        n.classList.add('nb-on');
      }
    }
    box.classList.add('nb-on');
    $('app').setAttribute('data-present', '1');           // うしろのテンキーは かくす（押せないものを見せない）
    box.setAttribute('data-kind', o.kind);
    box.setAttribute('data-two', o.kind === 'deco' && profile.grade >= 4 && NB.Deco.next(S.save, profile.grade) ? '1' : '0');
    KG.Platform.tapGuard(500);
    NB.Sfx.present(o.kind, cur.ride);
    NB.Game._.ev('present', { kind: o.kind, id: o.id, rest: o.rest.length });
  }
  function close() { offs.forEach(function (f) { try { f(); } catch (e) { /* ない */ } }); offs = []; $('present').classList.remove('nb-on'); $('app').removeAttribute('data-present'); cur = null; }
  function finish(fly) {
    if (!cur || cur.t < 0.7) return;
    var c = cur, done = c.done, id = c.o.id;
    close();
    if (fly) { NB.Hub.wear(id); NB.Sfx.poke(id, 0); }
    NB.Game._.ev('presentend', { fly: !!fly });
    if (done) done(!!fly);
  }

  // ------------------------------------------------------------------ 絵
  function word(str, x, y, size, col, lw, font, sc, rot) {
    g.save(); g.translate(x, y); g.rotate(rot || 0); g.scale(sc, sc);
    g.font = Math.round(size) + 'px ' + (font || "'KG Pop', 'KG Round', sans-serif"); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = lw; g.strokeStyle = '#27336e'; g.strokeText(str, 0, 0); g.fillStyle = col; g.fillText(str, 0, 0); g.restore();
  }
  function textFit(str, size, font, max) { g.font = Math.round(size) + 'px ' + font; var w = g.measureText(str).width; return w > max ? size * max / w : size; }
  function spark(x, y, u) { var i, a, v, c = ['#ffe066', '#ff9fcf', '#8fe8ff', '#b6ffa8', '#ffffff']; for (i = 0; i < 46; i++) { a = i * TAU / 46 + Math.random() * 0.2; v = (260 + 420 * Math.random()) * u; bits.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160 * u, s: (8 + 12 * Math.random()) * u, r: Math.random() * 6, w: (Math.random() - 0.5) * 9, c: c[i % 5], t: 0, L: 1.5 + Math.random() * 1.3, star: i % 2 }); } }
  // ---- ◆ 乗り物
  // 下へ流れる光の線（とんでいる最中に つけかえる）
  function speedLines(W, Hh, u, t) {
    var i, x, y, v, l; g.lineCap = 'round';
    for (i = 0; i < 34; i++) { x = W * ((i * 0.6180339) % 1); v = 0.7 + ((i * 37) % 10) / 10; l = (90 + 150 * v) * u; y = ((t * (900 + 900 * v) * u + i * 211 * u) % (Hh + l * 2)) - l; g.strokeStyle = i % 5 ? 'rgba(190,220,255,0.22)' : 'rgba(255,236,160,0.4)'; g.lineWidth = (1.6 + 2.2 * v) * u; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - l); g.stroke(); }
  }
  function drawRide(cx, feet, big, u, t, HIT, ease, W, Hh) {
    var id = cur.chara, o = cur.o, slot = NB.Deco.get(o.id).slot, A = Art.chara[id], p = clamp(t / HIT, 0, 1), sp = Art.spr, m, y, wipe = clamp((t - HIT) / 0.55, 0, 1), top, h, k, roll = cur.hit ? clamp((t - HIT - 0.75) / 0.7, 0, 1) : 0;
    y = feet - 34 * u + (1 - p) * (1 - p) * (Hh * 0.7) - 9 * u * Math.sin(t * 2.3);
    m = NB.Moves.of(id, { t: t, mode: 'hover', ft: t, p: p, typed: 0, think: 0, land: 99, slip: 99, joy: 99, poke: 99, pk: 0, gear: 4, blink: false });
    m.parts.legs = 0; m.parts.flame = (cur.hit ? 1.05 : 1.35) + 0.12 * Math.sin(t * 30) + (slot === 'tail' && cur.hit ? 0.5 * Math.max(0, 1 - (t - HIT) / 0.6) : 0); m.x = 0; m.y = 0;
    m.rot = 0.05 * Math.sin(t * 1.7); if (id === 'hikouki') m.sy = 1;
    if (roll > 0 && roll < 1 && id !== 'hikouki') m.sx = Math.cos(roll * roll * (3 - 2 * roll) * TAU);      // 見せびらかすように くるりと1回転
    function one(on) { NB.RenderChara.rig(g, id, cx, y, big, false, m, 1, 1, 0, 0, on, t, true); }
    if (!cur.hit) { one(cur.on); return; }
    if (slot === 'neck' && wipe < 1) {
      // 光の線が 下から上へ：通ったあとが 新しい色
      h = (A.top + 40) * big; top = y + 30 * big - h * wipe;
      one(cur.on);
      g.save(); g.beginPath(); g.rect(0, top, W, Hh); g.clip(); one(cur.wear); g.restore();
      g.globalAlpha = 0.95; k = 150 * u; g.drawImage(sp.wave, 0, 0, sp.wave.width, sp.wave.height, cx - 210 * u, top - k / 2, 420 * u, k); g.globalAlpha = 1;
    } else one(cur.wear);
    // もらった部品そのものを、となりに大きく
    k = 190 * u * ease; g.save(); g.translate(cx - 315 * u, Hh * 0.42 + Math.sin(t * 2.6) * 8 * u); g.rotate(Math.sin(t * 1.7) * 0.06); g.globalAlpha = 0.9; g.drawImage(sp.glow, -k * 0.95, -k * 0.95, k * 1.9, k * 1.9); g.globalAlpha = 1; g.drawImage(NB.Deco.icon(o.id, 200, id), -k / 2, -k / 2, k, k); g.restore();
  }

  function frame(dt) {
    if (!cur) return;
    var W = cv.clientWidth, Hh = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), o = cur.o, sp = Art.spr;
    if (!W || !Hh) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
    cur.t += Math.min(dt, 0.05);
    var t = cur.t, u = Math.min(W / 1180, Hh / 820), cx = W / 2, feet = Hh * 0.665, HIT = 0.5, i, a, p, k, big = u * 2.75, pop = clamp((t - HIT) / 0.22, 0, 1), ease = 1 - (1 - pop) * (1 - pop), headY = feet - 118 * big;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 地：夜の色に、まん中から光（かざり＝こい青、なかま＝むらさき、図鑑の絵・月＝みどりがかった青）
    var gr = g.createRadialGradient(cx, Hh * 0.45, 20 * u, cx, Hh * 0.45, W * 0.62);
    var bc = cur.ride ? ['#3f7fe8', '#1b3f9c', '#081240'] : o.kind === 'chara' ? ['#c07ae0', '#7038a4', '#2a1256'] : o.kind === 'deco' ? ['#5a63d0', '#2c3494', '#151a55'] : ['#46a8c8', '#1f5f94', '#0c2450'];
    gr.addColorStop(0, bc[0]); gr.addColorStop(0.55, bc[1]); gr.addColorStop(1, bc[2]);
    g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
    if (cur.ride) speedLines(W, Hh, u, t); else {
    // 回る光のすじ
    g.save(); g.translate(cx, Hh * 0.45); g.rotate(t * 0.22); g.fillStyle = 'rgba(255,232,140,' + (0.2 * ease).toFixed(3) + ')'; g.beginPath();
    for (i = 0; i < 12; i++) { a = i * TAU / 12; g.moveTo(0, 0); g.lineTo(Math.cos(a - 0.11) * W, Math.sin(a - 0.11) * W); g.lineTo(Math.cos(a + 0.11) * W, Math.sin(a + 0.11) * W); }
    g.fill(); g.restore(); }
    k = (460 + 26 * Math.sin(t * 3)) * u; g.globalAlpha = 0.25 + 0.6 * ease; g.drawImage(sp.glowWarm, cx - k, Hh * 0.45 - k, k * 2, k * 2); g.globalAlpha = 1;
    // 主役
    if (!cur.hit && t >= HIT) { cur.hit = true; cur.joy = t; spark(cx, o.kind === 'deco' ? headY + 60 * u : Hh * 0.42, u); }
    if (cur.ride) drawRide(cx, feet, big, u, t, HIT, ease, W, Hh);
    else if (o.kind === 'deco' || o.kind === 'chara') {
      var pc = sp.platCloud, pw = pc.w * big * 1.1, ph = pc.h * big * 1.1, q, m, x = cx, y = feet, wear = o.kind === 'chara' ? null : cur.hit ? cur.wear : cur.on;
      g.drawImage(pc, cx - pw / 2, feet - ph * 0.28, pw, ph);
      if (o.kind === 'chara') { p = clamp(t / HIT, 0, 1); x = cx - (1 - p) * W * 0.55; y = feet - Math.sin(p * Math.PI) * 150 * u; }      // となりの空から とびこんでくる
      q = { t: t, mode: o.kind === 'chara' && t < HIT ? 'up' : 'stand', ft: t, p: t / HIT, typed: 0, think: 0, land: cur.hit ? t - HIT : 99, slip: 99, joy: cur.hit ? (t - HIT - 0.1) % 2.6 : 99, poke: 99, pk: 0, gear: 2, blink: t % 3.1 > 2.98 };
      if (q.joy < 0) q.joy = 99;
      m = NB.Moves.of(cur.chara, q);
      var ch = Art.chara[cur.chara], isTail = o.kind === 'deco' && NB.Deco.get(o.id).slot === 'tail';
      if (isTail && cur.hit) NB.Deco.wave(g, o.id, x + (m.x + ch.neck[0] - ch.ax) * big, y + (ch.neck[1] - ch.ay - m.y) * big, big, t, cur.chara);      // とんだ あと は、うしろで ゆらす
      NB.RenderChara.rig(g, cur.chara, x, y, big, false, m, 1, 1 - (cur.hit ? 0.16 * Math.max(0, 1 - (t - HIT) / 0.2) : 0), 0, 0.06 * Math.sin(t * 2), wear, t, true);
      if (o.kind === 'deco') {
        if (!cur.hit) { p = t / HIT; k = 200 * u; g.save(); g.translate(cx, -120 * u + (headY + 90 * u + 120 * u) * p * p); g.rotate((1 - p) * -6); g.drawImage(NB.Deco.icon(o.id, 200, cur.chara), -k / 2, -k / 2, k, k); g.restore(); }
        else {                                            // もらったものそのものも、となりに大きく（どれが ふえたのか）
          k = 176 * u * ease; g.save(); g.translate(cx + (isTail ? 300 : -300) * u, Hh * 0.4 + Math.sin(t * 2.6) * 8 * u); g.rotate(Math.sin(t * 1.7) * 0.07); g.globalAlpha = 0.9; g.drawImage(sp.glow, -k * 0.95, -k * 0.95, k * 1.9, k * 1.9); g.globalAlpha = 1; g.drawImage(NB.Deco.icon(o.id, 200, cur.chara), -k / 2, -k / 2, k, k); g.restore();
        }
      }
    } else {
      var spr = o.kind === 'moon' ? Art.dest(o.id) : Art.zooBig(o.id, 240) || Art.zoo[o.id], s = (o.kind === 'moon' ? 440 : 360) * u * (cur.hit ? 1 + 0.18 * Math.max(0, 1 - (t - HIT) / 0.25) : Math.pow(t / HIT, 2));
      g.save(); g.translate(cx, Hh * 0.42 + Math.sin(t * 2.2) * 10 * u); g.rotate(cur.hit ? Math.sin(t * 1.8) * 0.05 : (1 - t / HIT) * -4); g.drawImage(spr, -s / 2, -s / 2, s, s); g.restore();
    }
    // 星が まわる
    if (ease > 0) for (i = 0; i < 12; i++) { a = i * TAU / 12 + t * 0.5; k = (13 + 7 * Math.sin(t * 5 + i * 2)) * u; g.globalAlpha = ease * (0.55 + 0.45 * Math.sin(t * 4 + i)); g.drawImage(i % 2 ? sp.star : sp.spark, cx + Math.cos(a) * 262 * u - k, Hh * 0.43 + Math.sin(a) * 218 * u - k, k * 2, k * 2); }
    g.globalAlpha = 1;
    // はじける紙ふぶきと星
    for (i = bits.length - 1; i >= 0; i--) {
      p = bits[i]; p.t += dt; if (p.t > p.L) { bits.splice(i, 1); continue; }
      p.vy += 620 * u * dt; p.vx *= 1 - 0.9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.w * dt;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.globalAlpha = Math.min(1, (p.L - p.t) * 2.4);
      if (p.star) g.drawImage(sp.star, -p.s, -p.s, p.s * 2, p.s * 2); else { g.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(p.t * 7 + i))); g.fillStyle = p.c; g.fillRect(-p.s * 0.55, -p.s * 0.34, p.s * 1.1, p.s * 0.68); }
      g.restore();
    }
    if (t > HIT && t < HIT + 0.16) { g.globalAlpha = 0.8 * (1 - (t - HIT) / 0.16); g.fillStyle = '#fffbe0'; g.fillRect(0, 0, W, Hh); g.globalAlpha = 1; }
    // ことば：上に「もらった！」、下に名前
    if (cur.hit) {
      var w1 = tx.got[o.kind], nm = nameOf(o), f2 = "'KG Round', sans-serif", s1 = textFit(w1, 92 * u, "'KG Pop', 'KG Round', sans-serif", W * 0.8), s2 = textFit(nm, 50 * u, f2, W * 0.62);
      word(w1, cx, Hh * 0.115, s1, '#ffe066', 17 * u, null, pop < 1 ? 0.4 + 0.75 * pop : 1 + 0.14 * Math.max(0, 1 - (t - HIT - 0.22) / 0.14), -0.035);
      word(nm, cx, Hh * (o.kind === 'chara' ? 0.742 : 0.79), s2, '#ffffff', 10 * u, f2, 0.6 + 0.4 * ease);
      if (o.kind === 'chara') word(tx.traits[o.id], cx, Hh * 0.742 + 43 * u, 26 * u, '#ffe78f', 6 * u, f2, ease);
    }
    $('present').classList.toggle('nb-ready', t > 0.7);
  }

  NB.Present = {
    init: function (o) { tx = o.tx; profile = o.profile; },
    pick: pick, open: open, frame: frame, nameOf: nameOf,
    active: function () { return !!cur; },
    ready: function () { return !!cur && cur.t > 0.7; },
  };
})();
