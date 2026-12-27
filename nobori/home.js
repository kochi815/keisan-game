/*
 * ほしのぼり — 待機・結果の画面まわりの DOM（spec §8・§9）：きょうの やること・下の入口・図鑑や なかまの知らせ・
 * そらランクのお祝い・入口の先の画面（タイムアタックの種目／図鑑／わたしの星空／キャラクター）・タイムアタックの結果。
 * 場面の切りかえは hub.js、中身の決まりは collect.js。絵は art.js / art2.js の部品を小さな canvas に写して使う（絵文字は使わない）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var $ = function (id) { return document.getElementById(id); };
  var tx, Art, profile, taps = [], toastSeq = 0;
  var DOCK = ['quit', 'chara', 'drills', 'zukan', 'hoshi'];
  var DOCK_ID = { quit: 'btnQuit', chara: 'btnChara', drills: 'btnDrills', zukan: 'btnZukan', hoshi: 'btnHoshi' };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }
  // 部品の絵を、px 四方の小さな canvas に写す（たて横の比はそのまま）
  function icon(spr, px, cls) {
    var c = el('canvas', 'nb-ico' + (cls ? ' ' + cls : '')), g, w = spr.w || spr.width, h = spr.h || spr.height, k = Math.min(1, w / h), k2 = Math.min(1, h / w);
    c.width = c.height = px * 2;
    c.style.width = c.style.height = px + 'px';
    g = c.getContext('2d');
    g.drawImage(spr, px * (1 - k), px * (1 - k2), px * 2 * k, px * 2 * k2);
    return c;
  }
  function medal(kind, on) {
    var i = el('i', 'nb-medal' + (on ? ' nb-on' : ''));
    i.setAttribute('data-kind', kind);
    return i;
  }
  // キャラクターの絵（耳つき）。locked なら影にする
  function charaIcon(id, px, locked) {
    var A = Art.chara[id], c = el('canvas', 'nb-ico'), g, s = px * 2 / 124, i;
    c.width = c.height = px * 2;
    c.style.width = c.style.height = px + 'px';
    g = c.getContext('2d');
    g.save();
    g.translate(px, px * 2 - 8 * s);
    g.scale(s, s);
    if (A.ear) for (i = 0; i < 2; i++) {
      g.save();
      g.translate(A.earAt[i][0] - A.ax, A.earAt[i][1] - A.ay);
      g.rotate(i ? 0.16 : -0.16);
      g.drawImage(A.ear, -A.ear.w / 2, -A.ear.h * 0.9, A.ear.w, A.ear.h);
      g.restore();
    }
    g.drawImage(A.body, -A.ax, -A.ay, A.body.w, A.body.h);
    g.restore();
    if (locked) { g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(16,22,78,0.8)'; g.fillRect(0, 0, c.width, c.height); }
    return c;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  // 作りなおすたびに、前の画面のタップの受け口を外す
  function dropTaps() { taps.forEach(function (off) { try { off(); } catch (e) { /* ない */ } }); taps = []; }
  function tap(node, fn) { taps.push(KG.Platform.onTap(node, fn, { on: 'up' })); }

  // ------------------------------------------------------------------ きょうの やること

  // たびの のこりが、ラストジャンプのぶんだけ へっていく（0.9 秒）
  function countDown(node, row, info, m) {
    var name = info.reward.id ? tx.charas[info.reward.id] : '', to = info.reward.left, t0 = performance.now(), plus = el('em', 'nb-todo-plus', '+' + tx.meters(m) + 'm');
    row.appendChild(plus);
    node.textContent = tx.todoTabi(to + m, name);
    (function step() {
      if (!node.isConnected) return;
      var u = Math.max(0, Math.min(1, (performance.now() - t0 - 700) / 900));
      node.textContent = tx.todoTabi(to + Math.round(m * (1 - u)), name);
      if (u < 1) requestAnimationFrame(step);
    })();
    anim(plus, [{ transform: 'translateY(-26px) scale(1.5)', opacity: 0 }, { transform: 'translateY(0) scale(1.15)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)', opacity: 1 }], { duration: 700, delay: 150, fill: 'backwards', easing: 'ease-out' });
  }

  function todoRows(box, info, mode, jump) {
    clear(box);
    var on = info.flights > 0 && (!!info.ghost || info.due > 0 || info.tabi.total > 0);
    box.classList.toggle('nb-on', on);
    if (!on) return;
    // きょうのメダル（取ったものは色つき）。待機・タイトルでは見出しの右、結果では相手の行の右
    var md = null, row, head = null;
    if (info.ghost && info.rungs.length) {
      md = el('span', 'nb-todo-medals');
      info.rungs.forEach(function (k) { md.appendChild(medal(k, info.medals.indexOf(k) >= 0)); });
    }
    if (mode !== 'res') {
      head = el('div', 'nb-todo-head');
      head.appendChild(el('span', '', info.cont ? tx.cont[info.cont] : tx.todo));
      if (md && mode === 'ready') head.appendChild(md);
      box.appendChild(head);
    }
    if (info.ghost) {
      row = el('div', 'nb-todo-row');
      row.appendChild(icon(Art.spr.ghost, 26));
      row.appendChild(el('span', '', tx.todoGhost(tx.ghostName(info.ghost.kind, info.ghost.far, info.ghost.old), info.ghost.alt)));
      if (md && mode !== 'ready') row.appendChild(md);
      box.appendChild(row);
    }
    // じこベスト（待機の画面だけ。ものさしの星の印と同じ絵。相手が じこベスト のときは、上の行が同じことを言っている）
    if (mode === 'ready' && info.best > 0 && !(info.ghost && info.ghost.kind === 'gold')) {
      row = el('div', 'nb-todo-row');
      row.appendChild(icon(Art.spr.starSmall, 26));
      row.appendChild(el('span', '', tx.todoBest(info.best)));
      box.appendChild(row);
    }
    if (info.due > 0) {
      row = el('div', 'nb-todo-row');
      row.appendChild(icon(Art.starLv[0], 26));
      row.appendChild(el('span', '', tx.todoDue(info.due)));
      box.appendChild(row);
    }
    // たび：いちばん近い ごほうび（つぎに なかまになるキャラクター）まで。みんな そろったら、ゴールまで
    row = el('div', 'nb-todo-row');
    row.appendChild(info.reward.id ? charaIcon(info.reward.id, 26, false) : icon(Art.spr.moon, 26));
    var tabiTx = el('span', '', tx.todoTabi(info.reward.left, info.reward.id ? tx.charas[info.reward.id] : ''));
    row.appendChild(tabiTx);
    box.appendChild(row);
    // 結果の画面：ラストジャンプの金色の「+43m」が、ここへ入る（のこりが へる所を見せる）
    if (mode === 'res' && jump > 0) countDown(tabiTx, row, info, jump);
    // タイトル：つぎに さがす星座（きょう遊ぶと見つかるもの）
    if (mode === 'title' && info.star) {
      row = el('div', 'nb-todo-row');
      row.appendChild(icon(Art.spr.starSmall, 26));
      row.appendChild(el('span', '', tx.todoStar(tx.star(info.star))));
      box.appendChild(row);
    }
    if (mode === 'res') return;          // 結果の画面では、進みの線は出さない（低い画面で吹き出しにかからない高さにする）
    var bar = el('div', 'nb-tabibar'), fill = el('i');
    fill.style.width = Math.max(2, Math.min(100, info.tabi.frac * 100)).toFixed(1) + '%';
    bar.appendChild(fill);
    box.appendChild(bar);
  }

  // ------------------------------------------------------------------ 入口の先の画面

  function sheet(title, sub) {
    dropTaps();
    $('sheetTitle').textContent = title;
    $('sheetSub').textContent = sub || '';
    var body = $('sheetBody');
    clear(body);
    body.scrollTop = 0;
    return body;
  }

  function sheetDrills(list) {
    var body = sheet(tx.drTitle, tx.drSub), grid = el('div', 'nb-drgrid' + (list.length > 9 ? ' nb-many' : ''));
    list.forEach(function (d) {
      if (d.locked) {
        // まだ開いていない種目：影のカードで見せる（こんな種目が待っている、と分かるように）
        var lk = el('div', 'nb-drcard nb-lock');
        lk.appendChild(el('b', 'nb-dr-name', d.name));
        lk.appendChild(el('span', 'nb-dr-n', tx.drN(d.n)));
        lk.appendChild(el('span', 'nb-dr-best', tx.drLock(d.need)));
        grid.appendChild(lk);
        return;
      }
      var b = el('button', 'nb-drcard' + (d.rec ? ' nb-rec' : ''));
      b.setAttribute('data-kg-act', 'drill-' + d.id);
      if (d.rec) b.appendChild(el('span', 'nb-dr-rec', tx.drRec));
      b.appendChild(el('b', 'nb-dr-name', d.name));
      b.appendChild(el('span', 'nb-dr-n', tx.drN(d.n) + (d.days != null ? '・' + tx.drWhen(d.days) : '')));
      var best = el('span', 'nb-dr-best');
      if (d.medal) best.appendChild(medal(d.medal, true));
      best.appendChild(document.createTextNode(tx.drBest + ' ' + (d.best ? tx.drTime(d.best) : tx.drNone)));
      b.appendChild(best);
      var nx = el('span', 'nb-dr-next');
      if (d.next && d.next.kind === 'self') {
        nx.appendChild(icon(Art.spr.starSmall, 18));
        nx.appendChild(document.createTextNode(tx.drSelfNext(d.next.at)));
      } else if (d.next) {
        nx.appendChild(medal(d.next.kind, true));
        nx.appendChild(document.createTextNode(d.next.gap != null ? tx.drMedalNext(d.next.gap, tx.resMedal[d.next.kind]) : tx.drTime(d.next.at)));
      }
      b.appendChild(nx);
      tap(b, function () { NB.Hub.startDrill(d.id); });
      grid.appendChild(b);
    });
    body.appendChild(grid);
  }

  function tabiBar(tabi, cur) {
    var wrap = el('div', 'nb-tabi');
    var head = el('div', 'nb-tabi-head');
    head.appendChild(el('b', '', tx.tabiTitle));
    head.appendChild(el('span', '', tx.tabiLine(tabi.into, tabi.goal) + (tabi.lap > 0 ? '　' + tx.tabiLap(tabi.lap) : '')));
    wrap.appendChild(head);
    var line = el('div', 'nb-tabi-line'), fill = el('i');
    fill.style.width = Math.max(1, Math.min(100, tabi.frac * 100)).toFixed(1) + '%';
    line.appendChild(fill);
    tabi.marks.forEach(function (m) {
      var mk = el('div', 'nb-tabi-mark' + (m.open ? ' nb-open' : ''));
      mk.style.left = (m.at / tabi.goal * 100).toFixed(1) + '%';
      mk.appendChild(charaIcon(m.id, 44, !m.open));
      line.appendChild(mk);
    });
    var me = el('div', 'nb-tabi-me');
    me.style.left = Math.max(0, Math.min(100, tabi.frac * 100)).toFixed(1) + '%';
    me.appendChild(charaIcon(cur, 40, false));
    line.appendChild(me);
    var moon = el('div', 'nb-tabi-mark nb-tabi-moon nb-open');
    moon.style.left = '100%';
    moon.appendChild(icon(Art.spr.moon, 50));
    line.appendChild(moon);
    wrap.appendChild(line);
    return wrap;
  }

  function skyCss(zone) {
    var c = Art._.SKY[zone];
    return 'linear-gradient(180deg,' + c[0] + ' 0%,' + c[1] + ' 55%,' + c[2] + ' 100%)';
  }

  // 空で見つけた星座（新しい順。見つけていないものは、数と、つぎにうかぶ2つの影だけ）
  function starGrid(body, save) {
    var St = NB.Stars, ids = Object.keys(save.stars).filter(function (id) { return St.get(id); }), n = ids.length, all = St.LIST.length, hi = document.getElementById('app').getAttribute('data-grade') === 'hi';
    var h = el('h3', 'nb-zk-h', tx.zkStars + '  ' + n + ' / ' + all), g = St.golds(save);
    if (g > 0) { h.appendChild(icon(Art.spr.starSmall, 22)); h.appendChild(document.createTextNode('×' + g)); }
    body.appendChild(h);
    body.appendChild(el('p', 'nb-zk-how', tx.zkStarsHow));
    var grid = el('div', 'nb-stargrid');
    ids.reverse().forEach(function (id) {
      var c = St.get(id), e = save.stars[id], card = el('div', 'nb-starcard' + (e.g ? ' nb-gold' : ''));
      card.appendChild(NB.SkyShow.icon(id, 118, 84, !!e.g));
      card.appendChild(el('b', '', hi ? c.kanji : c.kana));
      card.appendChild(el('span', '', tx.zkSeason[c.season] + (hi && c.note ? '\n' + c.note : '')));
      grid.appendChild(card);
    });
    if (n < all) {
      var more = el('div', 'nb-starcard nb-lock');
      more.appendChild(el('b', '', tx.zkLock));
      more.appendChild(el('span', '', tx.zkStarsMore(all - n)));
      grid.appendChild(more);
    }
    body.appendChild(grid);
  }

  function sheetZukan(list, tabi, save) {
    var body = sheet(tx.zkTitle, '');
    body.appendChild(tabiBar(tabi, NB.Render.charaId()));
    // これまでに取ったメダル（きのう取った銀が、つぎの日に消えたように見えないように）
    var mn = save.medals || {}, mrow = el('div', 'nb-zk-medals');
    if ((mn.gold || 0) + (mn.silver || 0) + (mn.bronze || 0) > 0) {
      mrow.appendChild(el('b', '', tx.zkMedals));
      ['gold', 'silver', 'bronze'].forEach(function (k) { var sp = el('span', ''); sp.appendChild(medal(k, true)); sp.appendChild(document.createTextNode('×' + (mn[k] || 0))); mrow.appendChild(sp); });
      body.appendChild(mrow);
    }
    starGrid(body, save);
    var open = list.filter(function (z) { return z.open; }).length;
    body.appendChild(el('h3', 'nb-zk-h', tx.zkNakama + '  ' + open + ' / ' + list.length));
    var grid = el('div', 'nb-zoogrid');
    list.forEach(function (z) {
      var card = el('div', 'nb-zoocard' + (z.open ? ' nb-open' : '')), pic = el('div', 'nb-zoo-pic');
      pic.style.background = skyCss(z.zone);
      pic.appendChild(icon(z.open ? Art.zoo[z.id] : Art.shade(Art.zoo[z.id], z.zone === 'stars' || z.zone === 'aurora' || z.zone === 'moon' ? 'rgba(150,165,235,0.5)' : 'rgba(16,22,78,0.5)'), 84));
      card.appendChild(pic);
      card.appendChild(el('b', '', z.open ? tx.zoo[z.id] : tx.zkLock));
      // まだ会っていない なかまは、影と「どうすれば会えるか」が見えている
      card.appendChild(el('span', '', z.open ? tx.zones[z.zone] : z.kind === 'days' && z.reached ? tx.zkDays(tx.zones[z.zone], z.left) : tx.zkReach(tx.zones[z.zone])));
      grid.appendChild(card);
    });
    body.appendChild(grid);
  }

  function starItem(lv, text) {                 // text には答え方の指定（「分数で」など）がもう入っている
    var it = el('div', 'nb-hs-item');
    it.appendChild(icon(lv >= 6 ? Art.spr.star : Art.starLv[Math.max(0, Math.min(5, lv))], 34));
    it.appendChild(el('span', '', text));
    return it;
  }
  // 星座の絵：卒業した式が星1つ。できた順に線でつながっていく（12 こで1つの星座。次の星座は となりに始まる。4つ目からは、新しい3つを見せる）
  function constel(n) {
    var W = 330, H = 132, c = document.createElement('canvas'), g, i, PER = 12;
    c.width = W * 2; c.height = H * 2;
    c.className = 'nb-hs-sky';
    g = c.getContext('2d');
    g.scale(2, 2);
    function pt(i) {
      var k = Math.floor(i / PER), j = i % PER, s = Math.sin((k * 13 + j) * 12.9898) * 43758.5453, r = s - Math.floor(s);
      var cols = 3, bx = (k % cols) * (W / cols) + 14, by = 14 + Math.floor(k / cols) * 0;
      return { x: bx + (j % 4) * 24 + r * 12, y: by + Math.floor(j / 4) * 36 + ((j * 7 + k * 3) % 5) * 5 };
    }
    var first = Math.max(0, Math.ceil(n / PER) - 3) * PER, shown = n - first;
    g.lineWidth = 1.6; g.strokeStyle = 'rgba(255,236,150,0.75)'; g.lineCap = 'round';
    for (i = 1; i < shown; i++) {
      if (i % PER === 0) continue;
      var a = pt(first + i - 1), b = pt(first + i);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    for (i = 0; i < shown; i++) { var p = pt(first + i), s2 = i === shown - 1 ? 22 : 16; g.drawImage(Art.spr.starSmall, p.x - s2 / 2, p.y - s2 / 2, s2, s2); }
    return c;
  }

  function sheetHoshi(sm, due) {
    var body = sheet(tx.hsTitle, due > 0 ? tx.hsDue(due) : '');
    body.appendChild(el('p', 'nb-hs-how', tx.hsHow));
    var cols = el('div', 'nb-hs-cols'), MAX = 12;          // 低い画面（1180×700）でも1画面におさまる数
    var groups = [
      { key: 'practice', items: sm.weakAll.filter(function (w) { return w.stage === 'practice'; }).map(function (w) { return [w.box, w.text]; }) },
      { key: 'near', items: sm.weakAll.filter(function (w) { return w.stage === 'near'; }).map(function (w) { return [w.box, w.text]; }) },
      { key: 'done', items: sm.cleared.slice().reverse().map(function (c) { return [6, c.text]; }) },
    ];
    groups.forEach(function (g) {
      var col = el('section', 'nb-hs-col nb-hs-' + g.key), head = el('h3');
      head.appendChild(document.createTextNode(tx.hsStage[g.key]));
      head.appendChild(el('em', '', String(g.items.length)));
      col.appendChild(head);
      if (!g.items.length) col.appendChild(el('div', 'nb-hs-empty', tx.hsEmpty));
      else if (g.key === 'done') col.appendChild(constel(g.items.length));
      var max = g.key === 'done' ? MAX - 4 : MAX;          // 星座の絵が4行ぶん
      g.items.slice(0, max).forEach(function (a) { col.appendChild(starItem(a[0], a[1])); });
      if (g.items.length > max) col.appendChild(el('div', 'nb-hs-empty', tx.hsMore(g.items.length - max)));
      cols.appendChild(col);
    });
    body.appendChild(cols);
  }

  function sheetChara(list, cur, tabi) {
    var body = sheet(tx.chTitle, ''), grid = el('div', 'nb-chgrid');
    list.forEach(function (c) {
      var b = el('button', 'nb-chcard' + (c.open ? '' : ' nb-lock') + (c.id === cur ? ' nb-cur' : ''));
      b.setAttribute('data-kg-act', 'chara-' + c.id);
      if (!c.open) b.setAttribute('aria-disabled', 'true');
      b.appendChild(charaIcon(c.id, 110, !c.open));
      b.appendChild(el('b', '', c.open ? tx.charas[c.id] : tx.zkLock));
      if (!c.open) b.appendChild(el('span', '', tx.chLock(c.left)));
      if (c.open) tap(b, function () { NB.Hub.pickChara(c.id); });
      grid.appendChild(b);
    });
    body.appendChild(grid);
    body.appendChild(tabiBar(tabi, cur));
  }

  // ------------------------------------------------------------------ タイムアタックの結果

  // これまでの きろく（折れ線。上ほど速い）。メダルのタイムの線も引く
  function histChart(r) {
    var W = 300, Hh = 92, c = el('canvas', 'nb-de-chart'), g, h = r.history, i;
    c.width = W * 2; c.height = Hh * 2;
    g = c.getContext('2d');
    g.scale(2, 2);
    if (h.length < 2) return null;
    var ms = h.map(function (x) { return x.ms; }), lo = Math.min.apply(null, ms), hi = Math.max.apply(null, ms);
    var pad = Math.max(400, (hi - lo) * 0.25);
    lo -= pad; hi += pad;
    function yy(v) { return 10 + (Hh - 22) * (v - lo) / (hi - lo); }
    function xx(k) { return 16 + (W - 32) * (h.length === 1 ? 0.5 : k / (h.length - 1)); }
    var cols = { gold: '#ffe066', silver: '#dfe7f5', bronze: '#e9a05c' };
    ['gold', 'silver', 'bronze'].forEach(function (k) {
      var v = r.def.medal[k];
      if (v < lo || v > hi) return;
      g.strokeStyle = cols[k]; g.globalAlpha = 0.6; g.lineWidth = 2; g.setLineDash([4, 5]);
      g.beginPath(); g.moveTo(6, yy(v)); g.lineTo(W - 6, yy(v)); g.stroke();
      g.setLineDash([]); g.globalAlpha = 1;
    });
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3; g.lineJoin = 'round';
    g.beginPath();
    for (i = 0; i < h.length; i++) { if (i === 0) g.moveTo(xx(i), yy(h[i].ms)); else g.lineTo(xx(i), yy(h[i].ms)); }
    g.stroke();
    for (i = 0; i < h.length; i++) {
      var last = i === h.length - 1;
      g.fillStyle = last ? '#ffe066' : '#ffffff';
      g.beginPath(); g.arc(xx(i), yy(h[i].ms), last ? 6.5 : 4.2, 0, Math.PI * 2); g.fill();
    }
    return c;
  }

  function drillEnd(r) {
    var box = $('drillEnd');
    if (!r) { box.classList.remove('nb-on'); return; }
    $('deName').textContent = r.name + '  ' + tx.drN(r.n);
    var md = $('deMedals'), order = NB.Collect.MEDALS, rank = NB.Collect.medalRank(r.bestMedal);
    clear(md);
    order.forEach(function (k, i) { md.appendChild(medal(k, i < rank)); });
    md.classList.add('nb-on');
    $('deTime').textContent = tx.drSec(r.ms);
    $('deUnit').textContent = tx.drUnit;
    var b = $('deBest');
    clear(b);
    b.classList.add('nb-on');
    b.classList.toggle('nb-win', r.best);
    if (r.medal) b.appendChild(medal(r.medal, true));
    b.appendChild(document.createTextNode(r.first ? tx.drFirst : r.best ? tx.drNewBest : tx.drVsBest(r.ms - r.prevBest)));
    $('dePer').textContent = tx.drPer(r.per);
    $('deMiss').textContent = (r.misses > 0 ? tx.drMiss(r.misses) : '') + (r.reveals > 0 ? '  ' + tx.drPenalty : '');
    // まえの回との差（速くなっても遅くなっても、そのまま言う）
    // ベストを出した回は、どれだけ速くなったか。そうでない回は、まえの回との差
    $('deLast').textContent = r.first ? '' : r.best ? tx.drVsBest(r.ms - r.prevBest) : r.prevLast != null ? tx.drVsLast(r.ms - r.prevLast) : '';
    var nx = $('deNext');
    clear(nx);
    if (r.next && r.next.kind === 'self') { nx.appendChild(icon(Art.spr.starSmall, 22)); nx.appendChild(document.createTextNode(tx.drSelfNext(r.next.at))); }
    else if (r.next && r.next.gap != null) { nx.appendChild(medal(r.next.kind, true)); nx.appendChild(document.createTextNode(tx.drMedalNext(r.next.gap, tx.resMedal[r.next.kind]))); }
    var hs = $('deHist'), ch = histChart(r);
    clear(hs);
    if (ch) { hs.appendChild(el('span', '', tx.drHist)); hs.appendChild(ch); }
    box.classList.add('nb-on');
    anim(box, [{ transform: 'translateY(24px) scale(0.94)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' });
    anim($('deTime'), [{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.4)' });
  }

  // ------------------------------------------------------------------ 公開

  NB.Home = {
    init: function (o) {
      tx = o.tx; profile = o.profile; Art = NB.Art;
      DOCK.forEach(function (k) {
        var b = $(DOCK_ID[k]);
        b.textContent = tx.dock[k];
        b.appendChild(el('i', 'nb-dot'));
      });
      $('btnBack').textContent = tx.back;
      $('btnDrillBack').setAttribute('aria-label', tx.back);
    },
    icon: icon, charaIcon: charaIcon,

    // きょうの やること（待機：左の札／結果：カードの下）
    todo: function (info, scene, jump) {
      todoRows($('readyTodo'), info, 'ready');
      todoRows($('resTodo'), info, 'res', jump);
    },
    titleTodo: function (info) { todoRows($('titleTodo'), info, 'title'); },

    // 下の入口：遊んだ回数で1つずつ出る。まだ開いていない・新しいものがある入口には印
    dock: function (info) {
      DOCK.forEach(function (k) {
        var b = $(DOCK_ID[k]);
        b.classList.toggle('nb-on', !!info.dock[k]);
        b.classList.toggle('nb-fresh', !!info.fresh[k] && k !== 'quit');
      });
      // タイムアタックへの さそい（collect.js の invite）
      var d = $('btnDrills'), v = info.invite, sm;
      clear(d);
      d.classList.toggle('nb-invite', !!v);
      if (!v) d.appendChild(document.createTextNode(tx.dock.drills));
      else {
        d.appendChild(el('span', '', v.name));
        sm = el('small', '', '');
        if (v.kind === 'medal') sm.appendChild(medal(v.medal, true));
        sm.appendChild(document.createTextNode(tx.drInvite(v, tx.resMedal)));
        d.appendChild(sm);
      }
      d.appendChild(el('i', 'nb-dot'));
    },

    // 結果：この回に見つけた星座（カードの下。ほぼ毎回ある）
    foundStar: function (r) {
      var box = $('resCon');
      clear(box);
      box.classList.toggle('nb-on', !!r);
      if (!r) return;
      box.setAttribute('data-gold', r.gold ? '1' : '0');
      box.appendChild(NB.SkyShow.icon(r.id, 76, 58, r.gold));
      box.appendChild(el('span', '', tx.starRes(r, tx.star(r.id), r.count, NB.Stars.LIST.length)));
      anim(box, [{ transform: 'translateX(-30px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 260, delay: 320, fill: 'backwards', easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' });
    },

    // 結果：図鑑に増えた・なかまになった・月に着いた（いちばん大きい知らせを1つだけ）。delay（秒）＝お祝いのカードが消えてから出す
    toast: function (res, delay) {
      var box = $('toast'), c = res && res.collect, seq = ++toastSeq;
      clear(box);
      box.classList.remove('nb-on');
      if (!c) return null;
      var kind = c.charas.length ? 'chara' : c.moon ? 'moon' : c.medalStar ? 'medal' : c.zoo.length ? 'zoo' : null;
      if (!kind) return null;
      if (kind === 'chara') { box.appendChild(charaIcon(c.charas[0], 52, false)); box.appendChild(el('span', '', tx.chNew(tx.charas[c.charas[0]]))); }
      else if (kind === 'medal') { box.appendChild(icon(Art.spr.starSmall, 46)); box.appendChild(el('span', '', tx.medalStar(c.medalStar))); }
      else if (kind === 'moon') { box.appendChild(icon(Art.spr.moon, 46)); box.appendChild(el('span', '', tx.moonArrive)); }
      else {
        // いくつも増えた回は、増えたものの絵を小さく横にならべる（どれに会ったのかが分かる）
        var many = c.zoo.length > 1, pics = el('span', 'nb-toast-pics' + (many ? ' nb-many' : ''));
        c.zoo.slice(-6).forEach(function (id) { pics.appendChild(icon(Art.zoo[id], 52)); });
        box.appendChild(pics);
        box.appendChild(el('span', '', many ? tx.zooNewN(c.zoo.length) : tx.zooNew(tx.zoo[c.zoo[0]])));
      }
      if (delay > 0) setTimeout(function () { if (seq === toastSeq && $('result').classList.contains('nb-on')) { box.classList.add('nb-on'); NB.Sfx.unlock2(kind); } }, delay * 1000);
      else box.classList.add('nb-on');
      anim(box, [{ transform: 'translateX(-30px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 260, delay: 500, fill: 'backwards', easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' });
      return kind;
    },

    // そらランクが上がった：空のまん中に大きく出て、2.8 秒で消える（式バーとテンキーにはかけない。入力は止めない）
    celebrate: function (ru) {
      var box = $('cele');
      $('celeBig').textContent = tx.rankCele(ru.rank);
      $('celeSub').textContent = tx.rankCeleSub(ru.before, ru.ref);
      box.classList.add('nb-on');
      anim(box, [
        { transform: 'scale(0.3) rotate(-8deg)', opacity: 0 }, { transform: 'scale(1.12) rotate(2deg)', opacity: 1, offset: 0.14 },
        { transform: 'scale(1) rotate(0deg)', opacity: 1, offset: 0.22 }, { transform: 'scale(1) rotate(0deg)', opacity: 1, offset: 0.86 },
        { transform: 'scale(0.9) translateY(-30px)', opacity: 0 },
      ], { duration: 2800, easing: 'ease-out' });
      setTimeout(function () { box.classList.remove('nb-on'); }, 2800);
    },

    sheetDrills: sheetDrills, sheetZukan: sheetZukan, sheetHoshi: sheetHoshi, sheetChara: sheetChara,
    drillEnd: drillEnd,
  };
})();
