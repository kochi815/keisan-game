/*
 * ほしのぼり — 待機・結果の画面まわりの DOM（spec §8・§9）：きょうの やること・下の入口・図鑑に ふえたものの札・
 * そらランクのお祝い・入口の先の画面（とっくん／タイムアタックの種目／図鑑／キャラクター／にがての星空）・タイムアタックの結果。
 * 押せるものは「白くて影がある」、押せないものは平らな字、にそろえる（結果の札がボタンと同じ見た目なのに、押しても何も起きなかった）。
 * 場面の切りかえは hub.js、中身の決まりは collect.js。絵は art.js / art2.js の部品を小さな canvas に写して使う（絵文字は使わない）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var $ = function (id) { return document.getElementById(id); };
  var tx, Art, profile, taps = [], toastSeq = 0;
  var DOCK = ['quit', 'toku', 'drills', 'zukan'];
  var DOCK_ID = { quit: 'btnQuit', toku: 'btnToku', drills: 'btnDrills', zukan: 'btnZukan' };
  var TAB_ID = { zukan: 'tabZukan', chara: 'tabChara', hoshi: 'tabHoshi' };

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

  // 1行の字を、箱の中におさめる（1024×768 で「きのうの じぶん 1,285m」の右はしが、札から はみ出していた）
  function fit(node) {
    node.style.fontSize = '';
    var w = node.scrollWidth, m = node.clientWidth;
    if (m > 0 && w > m) node.style.fontSize = (parseFloat(getComputedStyle(node).fontSize) * m / w * 0.98).toFixed(1) + 'px';
  }

  // 待機（mode 'ready'）とタイトル（'title'）の札。3行まで：相手・いつもの高さ（タイトルは つぎの星座）・たび（近いときだけ）
  function todoRows(box, info, mode) {
    clear(box);
    var us = info.usual, near = us > 0 && info.reward.left <= us * NB.Tune.TABI_FAR, rows = [], row, head, md;
    if (info.ghost) rows.push([icon(Art.spr.ghost, 26), tx.todoGhost(tx.ghostName(info.ghost.kind, info.ghost.far, info.ghost.old), info.ghost.alt)]);
    if (mode === 'ready' && us > 0 && !(info.ghost && Math.abs(info.ghost.alt - us) < us * 0.03)) rows.push([icon(Art.spr.starSmall, 26), tx.todoUsual(us)]);
    if (mode === 'title' && info.star) rows.push([icon(Art.spr.starSmall, 26), tx.todoStar(tx.star(info.star), info.starUp)]);
    // たび：いちばん近い ごほうび（つぎに なかまになるキャラクター）、みんな そろったら つぎの行き先まで。
    // 残りが TABI_FAR 回ぶんより多い間は言わない（「あと 41,034m」では、近づいた気がしない）
    if (near || (info.reward.id && !(us > 0) && info.tabi.total > 0)) rows.push([info.reward.id ? charaIcon(info.reward.id, 26, false) : icon(Art.dest(info.tabi.dest), 26), tx.todoTabi(info.reward.left, info.reward.id, info.tabi.dest)]);
    box.classList.toggle('nb-on', info.flights > 0 && rows.length > 0);
    if (!(info.flights > 0) || !rows.length) return;
    head = el('div', 'nb-todo-head');
    head.appendChild(el('span', '', info.cont ? tx.cont[info.cont] : tx.todo));
    if (mode === 'ready' && info.ghost && info.rungs.length) {
      // きょうのメダル（取ったものは色つき）
      md = el('span', 'nb-todo-medals');
      info.rungs.forEach(function (k) { md.appendChild(medal(k, info.medals.indexOf(k) >= 0)); });
      head.appendChild(md);
    }
    box.appendChild(head);
    rows.forEach(function (r) {
      row = el('div', 'nb-todo-row');
      row.appendChild(r[0]);
      row.appendChild(el('span', '', r[1]));
      box.appendChild(row);
    });
    requestAnimationFrame(function () { Array.prototype.forEach.call(box.querySelectorAll('.nb-todo-row span'), function (n) { fit(n); }); });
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

  // とっくん：カードを1つ押すだけ（押すと すぐもどる）
  function sheetToku(list, cur) {
    var body = sheet(tx.tkTitle, tx.tkSub), grid = el('div', 'nb-tkgrid');
    [{ id: 'auto' }].concat(list).forEach(function (g) {
      var on = g.id === 'auto' ? !cur : g.id === cur, b = el('button', 'nb-tkcard' + (on ? ' nb-cur' : ''));
      b.setAttribute('data-kg-act', 'toku-' + g.id);
      b.appendChild(el('b', '', tx.toku[g.id]));
      b.appendChild(el('span', '', tx.tokuEx[g.id]));
      if (on) b.appendChild(el('i', 'nb-tk-tag', tx.tkNow));
      else if (g.old) b.appendChild(el('i', 'nb-tk-tag nb-old', tx.tkOld));
      tap(b, function () { NB.Hub.pickToku(g.id); });
      grid.appendChild(b);
    });
    body.appendChild(grid);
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

  // たび：はじめは月まで（とちゅうで なかまが3人）。月に着いたら、つぎの行き先まで（火星 → 木星 → 土星 …）
  function tabiBar(tabi, cur) {
    var wrap = el('div', 'nb-tabi');
    var head = el('div', 'nb-tabi-head');
    head.appendChild(el('b', '', tx.tabiTitle(tabi.dest)));
    head.appendChild(el('span', '', tx.tabiLine(tabi.into, tabi.goal) + (tabi.lap > 0 ? '　' + tx.tabiLap(NB.Collect.destOf(tabi.lap - 1).id) : '')));
    wrap.appendChild(head);
    var line = el('div', 'nb-tabi-line'), fill = el('i');
    fill.style.width = Math.max(1, Math.min(100, tabi.frac * 100)).toFixed(1) + '%';
    line.appendChild(fill);
    if (!tabi.lap) tabi.marks.forEach(function (m) {
      var mk = el('div', 'nb-tabi-mark' + (m.open ? ' nb-open' : ''));
      mk.style.left = (m.at / tabi.goal * 100).toFixed(1) + '%';
      mk.appendChild(charaIcon(m.id, 44, !m.open));
      line.appendChild(mk);
    });
    var me = el('div', 'nb-tabi-me');
    me.style.left = Math.max(0, Math.min(100, tabi.frac * 100)).toFixed(1) + '%';
    me.appendChild(charaIcon(cur, 40, false));
    line.appendChild(me);
    var end = el('div', 'nb-tabi-mark nb-tabi-moon nb-open');
    end.style.left = '100%';
    end.appendChild(icon(Art.dest(tabi.dest), 50));
    line.appendChild(end);
    wrap.appendChild(line);
    return wrap;
  }

  function skyCss(zone) {
    var c = Art._.SKY[zone];
    return 'linear-gradient(180deg,' + c[0] + ' 0%,' + c[1] + ' 55%,' + c[2] + ' 100%)';
  }

  // 空で見つけた星座（新しい順。見つけていないものは、数と、つぎにうかぶ2つの影だけ）
  // news = { zoo, star }：ふえたもの（図鑑を開いたとき、そこまで送って光らせる）
  function starGrid(body, save, news) {
    var St = NB.Stars, ids = Object.keys(save.stars).filter(function (id) { return St.get(id); }), n = ids.length, all = St.LIST.length, hi = document.getElementById('app').getAttribute('data-grade') === 'hi';
    var h = el('h3', 'nb-zk-h', tx.zkStars + '  ' + n + ' / ' + all), g = St.golds(save);
    if (g > 0) { h.appendChild(icon(Art.spr.starSmall, 22)); h.appendChild(document.createTextNode('×' + g)); }
    body.appendChild(h);
    body.appendChild(el('p', 'nb-zk-how', tx.zkStarsHow));
    var grid = el('div', 'nb-stargrid');
    ids.reverse().forEach(function (id) {
      var c = St.get(id), e = save.stars[id], card = el('div', 'nb-starcard' + (e.g ? ' nb-gold' : '') + (news && news.star === id ? ' nb-new' : ''));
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

  function sheetZukan(list, tabi, save, news) {
    var body = sheet(tx.zkTitle, '');
    body.appendChild(tabiBar(tabi, NB.Render.charaId()));
    // 空の なかま（12 こ）を先に。星座は 71 こまで ふえるので、後ろに置く（前は、星座が 10 こをこえると なかまが画面の外に出て、
    // 「ききゅうが ふえた」と言われて開いても見つからなかった）
    var open = list.filter(function (z) { return z.open; }).length;
    body.appendChild(el('h3', 'nb-zk-h', tx.zkNakama + '  ' + open + ' / ' + list.length));
    var grid = el('div', 'nb-zoogrid');
    list.forEach(function (z) {
      var card = el('div', 'nb-zoocard' + (z.open ? ' nb-open' : '') + (news && news.zoo.indexOf(z.id) >= 0 ? ' nb-new' : '')), pic = el('div', 'nb-zoo-pic');
      pic.style.background = skyCss(z.zone);
      pic.appendChild(icon(z.open ? Art.zoo[z.id] : Art.shade(Art.zoo[z.id], z.zone === 'stars' || z.zone === 'aurora' || z.zone === 'moon' ? 'rgba(150,165,235,0.5)' : 'rgba(16,22,78,0.5)'), 84));
      card.appendChild(pic);
      card.appendChild(el('b', '', z.open ? tx.zoo[z.id] : tx.zkLock));
      // まだ会っていない なかまは、影と「どうすれば会えるか」が見えている
      card.appendChild(el('span', '', z.open ? tx.zones[z.zone] : z.kind === 'days' && z.reached ? tx.zkDays(tx.zones[z.zone], z.left) : tx.zkReach(tx.zones[z.zone])));
      grid.appendChild(card);
    });
    body.appendChild(grid);
    starGrid(body, save, news);
    // これまでに取ったメダル（きのう取った銀が、つぎの日に消えたように見えないように）
    var mn = save.medals || {}, mrow = el('div', 'nb-zk-medals');
    if ((mn.gold || 0) + (mn.silver || 0) + (mn.bronze || 0) > 0) {
      mrow.appendChild(el('b', '', tx.zkMedals));
      ['gold', 'silver', 'bronze'].forEach(function (k) { var sp = el('span', ''); sp.appendChild(medal(k, true)); sp.appendChild(document.createTextNode('×' + (mn[k] || 0))); mrow.appendChild(sp); });
      body.appendChild(mrow);
    }
  }
  // ふえたもののカードまで送って、1回光らせる（画面に出てから呼ぶ）
  function showNew() {
    var body = $('sheetBody'), list = body.querySelectorAll('.nb-new'), first = list[0], a, b;
    if (!first) return;
    a = first.getBoundingClientRect(); b = body.getBoundingClientRect();
    if (a.bottom > b.bottom - 8) body.scrollTop += a.top - b.top - (b.height - a.height) / 2;
    Array.prototype.forEach.call(list, function (n, i) {
      anim(n, [{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(0.98)' }, { transform: 'scale(1)' }], { duration: 520, delay: 260 + 120 * i, easing: 'ease-out' });
    });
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

  function sheetChara(list, cur, tabi, fresh) {
    var body = sheet(tx.chTitle, ''), grid = el('div', 'nb-chgrid');
    list.forEach(function (c) {
      var b = el('button', 'nb-chcard' + (c.open ? '' : ' nb-lock') + (c.id === cur ? ' nb-cur' : '') + (fresh && fresh.indexOf(c.id) >= 0 ? ' nb-new' : ''));
      b.setAttribute('data-kg-act', 'chara-' + c.id);
      if (!c.open) b.setAttribute('aria-disabled', 'true');
      b.appendChild(charaIcon(c.id, 110, !c.open));
      b.appendChild(el('b', '', c.open ? tx.charas[c.id] : tx.zkLock));
      if (!c.open) b.appendChild(el('span', '', tx.chLock(c.left)));
      else if (fresh && fresh.indexOf(c.id) >= 0) b.appendChild(el('span', '', tx.chNew));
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

  // 入口のボタンの中身：上に小さい字・まん中に大きい字・下に小さい字（空ならその行は無い）。はばに入らない字は縮める
  function two(b, top, main, sub, md, cls) {
    clear(b);
    b.classList.toggle('nb-invite', cls === 'nb-invite');
    b.classList.toggle('nb-picked', cls === 'nb-picked');
    var a = [], sm;
    if (top) { b.appendChild(el('small', '', top)); a.push(b.lastChild); }
    b.appendChild(el('b', '', main)); a.push(b.lastChild);
    if (sub) { sm = el('small', '', ''); if (md) sm.appendChild(medal(md, true)); sm.appendChild(document.createTextNode(sub)); b.appendChild(sm); a.push(sm); }
    b.appendChild(el('i', 'nb-dot'));
    requestAnimationFrame(function () { a.forEach(function (n) { fit(n); }); });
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
      Object.keys(TAB_ID).forEach(function (k) { $(TAB_ID[k]).textContent = tx.tabs[k]; $(TAB_ID[k]).appendChild(el('i', 'nb-dot')); });
      $('btnBack').textContent = tx.back;
      $('btnDrillBack').setAttribute('aria-label', tx.back);
    },
    icon: icon, charaIcon: charaIcon, medal: medal,

    // きょうの やること（待機の、左の札。結果の画面には出さない：言うことは カードの3つまで）
    todo: function (info) { todoRows($('readyTodo'), info, 'ready'); },
    titleTodo: function (info) { todoRows($('titleTodo'), info, 'title'); },

    // 下の入口：遊んだ回数で1つずつ出る。まだ開いていない・新しいものがある入口には印。
    // ボタンのはばは、中の字が替わっても変えない（さそいが出ると列がずれて、位置で覚えた子が ちがう画面を開いていた。4:3 では板にもかかった）
    dock: function (info) {
      DOCK.forEach(function (k) {
        var b = $(DOCK_ID[k]);
        b.classList.toggle('nb-on', !!info.dock[k]);
        b.classList.toggle('nb-fresh', !!info.fresh[k] && k !== 'quit');
      });
      // とっくん：いま選んでいる組の名前
      two($('btnToku'), tx.dock.toku, tx.toku[info.tokuNow || 'auto'], '', null, info.tokuNow ? 'nb-picked' : '');
      // タイムアタック：ふだんは名前だけ。さそい（collect.js の invite）のときは、名前の下に種目と「金まで ◯びょう」
      var v = info.invite;
      if (!v) two($('btnDrills'), '', tx.dock.drills, '', null, '');
      else two($('btnDrills'), tx.dock.drills, tx.drShort[v.id] || v.name, tx.drInvite(v, tx.resMedal), v.kind === 'medal' ? v.medal : null, 'nb-invite');
    },
    // 図鑑・キャラクター・にがての見出し（どれを見ているか・新しいものの印）
    tabs: function (fresh) { Object.keys(TAB_ID).forEach(function (k) { $(TAB_ID[k]).classList.toggle('nb-fresh', !!fresh[k]); }); },
    showNew: showNew,

    // 結果：図鑑に ふえたものの札（1つにまとめる。押すと図鑑へ）と、鳴らす音の種類（無ければ null）。なかま・行き先に着いた は、カードの主役が言う。
    // delay（秒）＝お祝いのカードが消えてから出す
    toast: function (res, delay) {
      var box = $('resTag'), c = (res && res.collect) || { charas: [], zoo: [] }, st = res && res.star && (res.star.first || res.star.up) ? res.star : null, zoo = c.zoo, seq = ++toastSeq;
      var pics = el('span', 'nb-tag-pics'), text = '', kind = c.charas.length ? 'chara' : c.moon ? 'moon' : c.medalStar ? 'medal' : zoo.length ? 'zoo' : null;
      clear(box);
      box.classList.remove('nb-on');
      if (c.medalStar && !zoo.length) { pics.appendChild(icon(Art.spr.starSmall, 46)); text = tx.medalStar(c.medalStar); }
      else if (zoo.length || st) {
        if (st) pics.appendChild(NB.SkyShow.icon(st.id, 76, 58, st.gold));
        zoo.slice(st ? -1 : -3).forEach(function (id) { pics.appendChild(icon(Art.zoo[id], 48)); });
        text = !zoo.length ? tx.starRes(st, tx.star(st.id), st.count, NB.Stars.LIST.length) : zoo.length + (st ? 1 : 0) > 1 ? tx.zooNewN(zoo.length + (st ? 1 : 0)) : tx.zooNew(tx.zoo[zoo[0]]);
      }
      if (text) {
        box.appendChild(pics);
        box.appendChild(el('span', '', text));
        box.appendChild(el('i', 'nb-tag-go'));
        if (delay > 0) setTimeout(function () { if (seq === toastSeq && $('result').classList.contains('nb-on')) box.classList.add('nb-on'); }, delay * 1000);
        else box.classList.add('nb-on');
        anim(box, [{ transform: 'translateX(-30px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 260, delay: 520, fill: 'backwards', easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' });
      }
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

    sheetToku: sheetToku, sheetDrills: sheetDrills, sheetZukan: sheetZukan, sheetHoshi: sheetHoshi, sheetChara: sheetChara,
    drillEnd: drillEnd,
  };
})();
