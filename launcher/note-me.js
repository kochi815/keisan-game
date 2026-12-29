/*
 * 成長ノート（小5）の1ページ目「自分の図鑑」：もう起きたこと（一発正解・自分で直した式・できる計算）→ 自分の主人公と最高記録 → 取った国・仲間・空で会った生き物・もらった物。
 * KG.GrowthView.PAGES.me(body, m, ctx) → 後から描く関数。集めたものは KG.LauncherGames.zukan（ゲームの保存と絵を読むだけ）。
 *
 * ここで決めたこと:
 * - 弱点・正答率は、このページに出さない（2ページ目から）。「正答率 70%」「今の弱点」で始まるノートは通知表にしか見えず、1回 開いて もう押さなかった。
 * - はじめの日は「今日」の数を大きく（「47問 一発正解」「4問 自分で直した」）。灰色の星だけのページで「まだ何もできていない」と言わない。2日目からは これまでの合計で、今日の分を +◯ で添える。
 * - 0 の数は大きく出さない（かわりに解いた数）。まだ持っていないものは、国・仲間・生き物は影で見せる（つぎの目標になる）。もらった物は、持っているものだけ（影はゲームの着がえにある）。
 * - 絵を押すと、名前が出る。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var V = KG.GrowthView, PAGES = V.PAGES, h = V.h, add = V.add, comma = V.comma;
  var MAX = { kuni: 8, mate: 24, zoo: 20, item: 99 };                // 1つの段に ならべる数（こえたら、さいごの1つは「ほか ◯」）
  function tx(k, vars) { return V.tx(k, true, vars); }

  function tile(num, unit, label, plus) {
    return add(h('div', 'gr-me-t'), add(h('b', 'gr-num', num), h('span', 'gr-unit', unit)), add(h('span', 'gr-me-tl'), h('span', '', label), plus ? h('em', '', plus) : null));
  }
  function rec(label, val, unit, hot) { return add(h('div', 'gr-me-r' + (hot ? '' : ' gr-none')), h('span', '', label), val == null ? h('b', 'gr-me-yet', tx('meNot')) : add(h('b', 'gr-num', val), unit ? h('span', 'gr-unit', unit) : null)); }

  PAGES.me = function (body, m, ctx) {
    var G = KG.Growth, Games = KG.LauncherGames, p = ctx.profile, now = m.now, jobs = [], offs = [], first = m.totals.days <= 1 && m.today.n > 0, part = m.parts.today;
    var wrap = h('div', 'gr-fill gr-me'), top = h('div', 'gr-me-top'), low = h('div', 'gr-me-low'), side = h('div', 'gr-me-side'), rows = h('div', 'gr-me-rows kg-scroll');
    var one = first ? part.first : m.totals.ok, fix = first ? part.fixed : m.streak1.fixed, plus = function (n) { return !first && n > 0 ? tx('gotToday', { n: comma(n) }) : ''; };

    // ---- もう起きたこと
    add(top, h('div', 'gr-me-when', tx(first ? 'meToday' : 'meTotal')));
    if (one > 0) top.appendChild(tile(comma(one), tx('meQ'), tx('meFirst'), plus(part.first)));
    if (fix > 0) top.appendChild(tile(comma(fix), tx('meQ'), tx('meFix'), plus(part.fixed)));
    if (m.mastered.n > 0) top.appendChild(tile(String(m.mastered.n), tx('kinds'), tx('meSkill'), ''));
    else top.appendChild(tile(comma(m.totals.n), tx('meQ'), tx('meSolved'), ''));

    // ---- 自分（いまの着がえの主人公と、いっしょに とぶ子）と最高記録
    var pic = h('canvas', 'gr-me-pic'), z = G.gameRecord(p, 'zuba', now), b = G.gameRecord(p, 'nobori', now), hon = G.honban(p), md = { gold: 0, silver: 0, bronze: 0 }, medals = h('span', 'gr-me-md'), any = 0;
    var tk = KG.LauncherToku && KG.LauncherToku.plan(p, m, now), rank = tk && tk.days ? tk.rank : null;      // 特訓の級（1日でも特訓した子）
    m.drills.forEach(function (d) { if (d.medal) { md[d.medal]++; any++; } });
    ['gold', 'silver', 'bronze'].forEach(function (k) { if (md[k]) add(medals, h('i', 'gr-medal gr-' + k), h('b', 'gr-num', String(md[k]))); });
    var ta = add(h('div', 'gr-me-r' + (any ? '' : ' gr-none')), h('span', '', tx('meTa')), any ? medals : h('b', 'gr-me-yet', tx('meNot')));
    add(side, pic, add(h('div', 'gr-me-recs'), h('div', 'gr-me-h', tx('meBest')),
      rec(KG.LauncherText.t('gameA', 5).replace(/！.*$/, ''), z.best > 0 ? comma(z.best) : null, tx('ko'), z.best > 0),
      rec(KG.LauncherText.t('gameB', 5), b.best > 0 ? comma(b.best) : null, 'm', b.best > 0),
      b.jiku ? rec(KG.LauncherText.t('gameB', 5) + ' ' + tx('meJiku'), comma(b.jiku), 'm', true) : null,
      rank ? rec(tx('meToku'), rank.name, '', true) : null,
      rec(tx('meHon'), hon ? hon.best + ' / ' + hon.of : null, '', !!hon), ta));
    jobs.push(function () {
      var q = V.prep(pic), c = q.c, w = q.w, hh = q.h, g = c.createLinearGradient(0, 0, 0, hh), A = Games.look('zuba', p), B = Games.look('nobori', p), i, u = hh / 190;
      g.addColorStop(0, '#141a55'); g.addColorStop(0.7, '#5a4a9c'); g.addColorStop(1, '#ea8c86');
      c.fillStyle = g; c.fillRect(0, 0, w, hh);
      for (i = 0; i < 26; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.3 + (i * 37 % 60) / 100) + ')'; c.beginPath(); c.arc((i * 73 % 100) / 100 * w, (i * 41 % 70) / 100 * hh, (0.7 + i % 3 * 0.5) * u, 0, 7); c.fill(); }
      var k = Math.min(w / 250, hh / 232);                             // 武器の先まで入る大きさ。いっしょに とぶ子は、右上の空に
      if (B) B.chara(c, w * 0.76, hh * 0.35, Math.min(0.92 * k, (hh * 0.35 - 6) / B.tall()), 0.16);
      if (A && A.pet) A.pet(c, w * 0.17, hh * 0.985, 0.62 * k);
      if (A) A.hero(c, w * 0.62, hh * 1.0, k, Math.PI + 0.7);
    });

    // ---- 集めたもの
    var zk = Games.zukan(p, p.learn);
    // 1つでも持っているものの段が先（はじめの日に「0 / 8」から始めない）
    [['kuni', 'meKuni'], ['mate', 'meMate'], ['zoo', 'meZoo'], ['item', 'meItem']].map(function (q, i) { return { q: q, i: i, has: zk[q[0]].some(function (x) { return x.on; }) }; })
      .sort(function (a, b) { return (b.has ? 1 : 0) - (a.has ? 1 : 0) || a.i - b.i; }).forEach(function (o) {
      var q = o.q;
      var list = zk[q[0]], got = list.filter(function (x) { return x.on; }), row = h('div', 'gr-me-row'), head = h('div', 'gr-me-h', tx(q[1])), cells = h('div', 'gr-me-cells gr-me-' + q[0]), cap = h('small', ''), show, strong;
      if (!list.length) return;
      if (!got.length) head.appendChild(h('span', 'gr-me-yet', tx('meNotN', { n: list.length })));
      else head.appendChild(h('b', 'gr-num', q[0] === 'item' ? String(got.length) : tx('meOf', { n: got.length, of: list.length })));
      strong = got.filter(function (x) { return x.strong; }).length;
      if (strong) head.appendChild(h('em', '', tx('meStrong') + ' ' + strong));
      head.appendChild(cap);
      show = got.concat(list.filter(function (x) { return !x.on; }));
      if (q[0] === 'kuni') show = list;                                // 国は、地図の順のまま
      show.slice(0, show.length > MAX[q[0]] ? MAX[q[0]] - 1 : MAX[q[0]]).forEach(function (x) {
        var cell = h('div', 'gr-me-c' + (x.on ? '' : ' gr-off')), cv = h('canvas');
        cell.appendChild(cv); cells.appendChild(cell);
        offs.push(V.onTap(cell, function () { cap.textContent = x.on ? x.name : '？？？'; ctx.sound('tap'); cell.classList.remove('gr-hop'); void cell.offsetWidth; cell.classList.add('gr-hop'); }));
        jobs.push(function () { var d = V.prep(cv); x.draw(d.c, d.w, d.h); });
      });
      if (show.length > MAX[q[0]]) cells.appendChild(h('div', 'gr-me-more', tx('meOver', { n: show.length - MAX[q[0]] + 1 })));
      rows.appendChild(add(row, head, cells));
    });
    add(body, add(wrap, top, add(low, side, rows)));

    // 絵は数が多いので、少しずつ描く（ページを開いた瞬間を 重くしない）
    var gen = 0;
    ctx.cleanup = function () { gen++; offs.forEach(function (f) { f(); }); };
    return function () {
      var my = ++gen, i = 0;
      (function step() {
        var t0 = performance.now();
        if (my !== gen) return;
        while (i < jobs.length && performance.now() - t0 < 9) { try { jobs[i](); } catch (e) { /* その絵だけ抜ける */ } i++; }
        if (i < jobs.length) requestAnimationFrame(step);
      })();
    };
  };
})();
