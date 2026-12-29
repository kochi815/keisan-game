/*
 * ズバッと！ほしがえし — 図鑑（にげモク12人・一騎打ちの8人・大王8人。地図の上に重ねる1枚）
 * 絵が主役。まだ会っていない相手は かげ絵と「？？？」。なかまになった子は にこにこ顔で、ハートの数＝直しきった問題の数。
 *   1まい押すと、大きな絵と せいかくの1行。押された子は はねる（中身は何も変わらない）。
 *   計算の種類と ★（正確さ）・⚡（速さ）は、小5だけ、大きい絵の下に小さく出す（小2の画面には出さない。おうちの人ページにある）。秒は出さない
 * 中身の計算は meta.js（Meta.foes）。home.js の H.open('flags') から呼ばれる。
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG, T = ZB.T, Meta = ZB.Meta, Stages = ZB.Stages, Art = ZB.Art;
  var Z = (ZB.Zukan = {});
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function dprOf() { return Math.min(2, window.devicePixelRatio || 1); }
  function sheet(cv, w, h) { var d = dprOf(), g; cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.width = w + 'px'; cv.style.height = h + 'px'; g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round'; return g; }

  // なかまの育ち 0〜3（保存しない。計算の★から）。絵（持ち物 → 服 → 金の かんむり）と、ランチャーが使う
  Z.stage = function (save, id, learn) { var sum = null; try { sum = KG.Learn.summary(learn, Date.now()); } catch (e) { sum = null; } return Meta.friendStage(save, id, sum); };

  // 1まいの絵。it = { kind: 'foe'|'lord', id, met, heart }
  // big = 大きな絵：なかまには、右うしろに つぎの姿の かげ（★で そだつ）
  function draw(cv, it, w, h, big) {
    var g = sheet(cv, w, h), k, next = big && it.heart && it.stage < 3;
    if (it.kind === 'foe') {
      k = Math.min(w / (it.heart ? 262 : 236), h / (it.heart ? 292 : 258));
      if (next) { k = Math.min(w / 380, h / 292); Art.foeTo(g, it.id, 'joy', w * 0.78, h * 0.9, k * 0.62, 'rgba(58,66,160,0.62)', it.stage + 1); }
      Art.foeTo(g, it.id, it.heart ? 'joy' : 'iji', w * (next ? 0.38 : 0.5), h * 0.95, k, it.met ? null : '#2b3384', it.heart ? it.stage : 0);
    }
    else if (it.kind === 'rival') { k = Math.min(w / 300, h / 300); Art.rivalTo(g, it.id, w * 0.5, h * 0.95, k, { shade: it.met ? null : '#2b3384' }); }
    else { k = Math.min(w / 290, h / 270); Art.bossTo(g, 'gen', 'lord_' + it.id, w * 0.5, h * 0.96, k, it.met ? null : '#2b3384'); }
  }
  function nameOf(it) { return !it.met ? T('unknown') : it.kind === 'foe' ? ZB.Text.foe(it.id) : it.kind === 'rival' ? ZB.Text.rivalName(it.id) : ZB.Text.lordName(it.id); }

  Z.build = function (body, save, learn) {
    var sum = null, foes, lords, rivals, all, big = el('div', 'zb-zu-big'), list = el('div', 'zb-zu-list kg-scroll'), bigCv = el('canvas'), info = el('div', 'zb-zu-info'), cur = null, els = [];
    try { sum = KG.Learn.summary(learn, Date.now()); } catch (e) { sum = null; }
    Art.grow = Meta.growAll(save, sum);
    foes = Meta.foes(save, sum).map(function (f) { f.kind = 'foe'; f.stage = Art.grow[f.id] | 0; return f; });
    lords = Stages.KUNI.map(function (k) { return { kind: 'lord', id: k.id, met: save.lap > 1 || Meta.cleared(save, k.id + '3') || save.gate[k.id + '3'] > 0, heart: 0 }; });
    rivals = ZB.Rivals.list.map(function (r) { return { kind: 'rival', id: r.id, kuni: r.kuni, met: (save.rival[r.id] | 0) > 0, heart: 0 }; });
    big.appendChild(bigCv); big.appendChild(info);
    body.appendChild(big); body.appendChild(list);
    function section(title, items, cls) {
      var got = items.filter(function (x) { return x.met; }).length, h = el('h3', '', title), row = el('div', 'zb-zu-row ' + cls);
      h.appendChild(el('span', '', T('zukanN', got, items.length)));
      list.appendChild(h); list.appendChild(row);
      items.forEach(function (it) {
        var b = el('button', 'zb-zu' + (it.met ? '' : ' zb-off') + (it.heart ? ' zb-friend' : '')), cv = el('canvas');
        b.type = 'button'; b.setAttribute('data-kg-act', 'foe'); b.setAttribute('data-foe', it.id);
        b.appendChild(cv); b.appendChild(el('span', '', nameOf(it)));
        if (it.heart) b.appendChild(el('i', 'zb-heart', it.heart > 1 ? '♥' + it.heart : '♥'));
        else if (it.runs) b.appendChild(el('i', 'zb-runs'));
        row.appendChild(b); els.push({ b: b, it: it });
        draw(cv, it, 92, 88);
        KG.Platform.onTap(b, function () { show(it, b, true); }, { sound: false, on: 'up' });
      });
    }
    // 大きい絵と 1行。tap = 押された（はねて、声を出す）
    function show(it, b, tap) {
      var w = big.clientWidth, h = Math.max(150, big.clientHeight * 0.56), st, sk;
      cur = it;
      els.forEach(function (x) { x.b.classList.toggle('zb-on', x.it === it); });
      draw(bigCv, it, w, h, true);
      if (tap) { if (it.met) ZB.Sfx.poke(it.kind === 'foe' ? 'foe' : 'boss'); else ZB.Sfx.locked(); if (bigCv.animate) try { bigCv.animate([{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(4px) scale(1.1,0.88)', offset: 0.18 }, { transform: 'translateY(-26px) scale(0.95,1.06)', offset: 0.5 }, { transform: 'translateY(0) scale(1,1)' }], { duration: 420, easing: 'ease-out' }); } catch (e) { /* 動かなくてもよい */ } }
      while (info.firstChild) info.removeChild(info.firstChild);
      info.appendChild(el('b', '', nameOf(it)));
      if (!it.met) { info.appendChild(el('p', '', T('zuNot'))); return; }
      if (it.kind === 'foe') {
        info.appendChild(el('p', '', ZB.Text.foeLine(it.id)));
        if (it.heart) info.appendChild(el('p', 'zb-zu-next', it.stage < 3 ? T('zuNext', it.stage + 1) : T('zuTop')));      // 育つ条件（計算の★）
        st = el('div', 'zb-zu-st');
        if (it.heart) st.appendChild(el('em', 'zb-zu-friend', T('zuFriend') + ' ' + '♥♥♥♥♥'.slice(0, Math.min(5, it.heart)) + (it.heart > 5 ? '+' : '')));
        if (it.won) st.appendChild(el('em', '', T('zuWon', it.won)));
        if (it.runs) st.appendChild(el('em', 'zb-zu-run', T('zuRun')));
        if (!it.heart) st.appendChild(el('em', 'zb-zu-hint', T('zuMeet', it.left)));
        info.appendChild(st);
        if (!ZB.Text.kid && sum) {                     // 小5だけ：この子が持って逃げる計算と ★⚡
          sk = el('div', 'zb-zu-sk');
          sum.skills.filter(function (s) { return s.n > 0 && ZB.Foes.of(s.id) === it.id; }).slice(0, 6).forEach(function (s) {
            var r = el('span', '', s.short || s.name);
            r.appendChild(el('i', '', '★★★'.slice(0, s.stars | 0) || '−'));
            if (s.bolt > 0) r.appendChild(el('u', '', String(s.bolt)));
            sk.appendChild(r);
          });
          info.appendChild(sk);
        }
      } else if (it.kind === 'rival') { info.appendChild(el('p', '', '「' + ZB.Text.rivalSay('first', it.id) + '」')); info.appendChild(el('p', '', ZB.Text.kuniName(it.kuni))); }
      else info.appendChild(el('p', '', ZB.Text.kuniName(it.id)));
    }
    section(T('secFoe'), foes, 'zb-zu-foes');
    section(T('secRival'), rivals, 'zb-zu-lords');
    section(T('secLord'), lords, 'zb-zu-lords');
    // きろく：いちばん下に1行ぶんだけ
    var rec = el('div', 'zb-zu-rec');
    [[T('recBattles'), T('times', save.battles | 0)], [T('recStars'), T('ko', save.totalStars | 0)], [T('recRush'), T('resQ', Math.max(save.bestRush | 0, save.bestRushK | 0))], [T('recKiwa'), T('times', save.bestKiwa | 0)], [T('recCrown'), T('ko', Meta.crownCount(save))]].concat(save.lap > 1 ? [[T('recOdai'), T('ko', Meta.odaiCount(save))]] : []).forEach(function (r) { var s = el('span', '', r[0]); s.appendChild(el('b', '', r[1])); rec.appendChild(s); });
    list.appendChild(rec);
    all = foes.filter(function (x) { return x.heart; })[0] || foes.filter(function (x) { return x.met; })[0] || lords.filter(function (x) { return x.met; })[0] || foes[0];
    show(all, null, false);
    KG.Platform.onTap(bigCv, function () { if (cur) show(cur, null, true); }, { sound: false });
  };
})();
