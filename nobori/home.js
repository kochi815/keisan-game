/*
 * ほしのぼり — 待機・結果の画面まわりの DOM（spec §8・§9）：きょうの やること・下の入口・図鑑に ふえたものの札・
 * そらランクのお祝い・入口の先の画面（とっくん／タイムアタックの種目／図鑑／キャラクター）・はじめの「だれと とぶ？」・タイムアタックの結果。
 * にがての一覧は ここには出さない（まちがえた問題は 結果の「なおし」で直し、一覧は 成長ノートとおうちの人ページに）。
 * 押せるものは「白くて影がある」、押せないものは平らな字、にそろえる（結果の札がボタンと同じ見た目なのに、押しても何も起きなかった）。
 * 場面の切りかえは hub.js、中身の決まりは collect.js。絵は art.js / art2.js の部品を小さな canvas に写して使う（絵文字は使わない）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var $ = function (id) { return document.getElementById(id); };
  var tx, Art, profile, taps = [], stand = null;
  var DOCK = ['quit', 'toku', 'drills', 'zukan', 'more'];
  var DOCK_ID = { more: 'btnMore', quit: 'btnQuit', toku: 'btnToku', drills: 'btnDrills', zukan: 'btnZukan' };
  var TAB_ID = { zukan: 'tabZukan', chara: 'tabChara', deco: 'tabDeco' };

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
  // キャラクターの絵（耳・首まきつき）。locked なら影にする
  //   on ＝ つけている かざり（省ける）
  function charaIcon(id, px, locked, on) {
    var A = Art.chara[id], c = el('canvas', 'nb-ico'), g, k = px * 2 / Math.max(132, A.w);
    c.width = c.height = px * 2;
    c.style.width = c.style.height = px + 'px';
    g = c.getContext('2d');
    Art.putChara(g, id, px + (A.ax - A.w / 2) * k * 0.6, px + Math.min(A.top + 6, A.ay) * k / 2 + 4 * k, k, 'stand', on);
    if (locked) { g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(16,22,78,0.8)'; g.fillRect(0, 0, c.width, c.height); }
    return c;
  }
  // まだ もらっていないものの影（うすい白のふちで、形が分かる）
  function shadow(spr, px) { var c = icon(spr, px, 'nb-shadow'), g = c.getContext('2d'); g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(14,20,76,0.88)'; g.fillRect(0, 0, c.width, c.height); return c; }
  // 全問正解の金の輪（結果の見出しの絵）：輪のまわりに星
  function ring() {
    var c = el('canvas', 'nb-ico nb-ring'), g, i, a, spr = Art.spr.starSmall;
    c.width = c.height = 160;
    g = c.getContext('2d'); g.translate(80, 80);
    [['#8a5a06', 21], ['#ffd23e', 15], ['#fff3b0', 5]].forEach(function (q) { g.strokeStyle = q[0]; g.lineWidth = q[1]; g.beginPath(); g.arc(0, 0, 50, 0, 7); g.stroke(); });
    for (i = 0; i < 8; i++) { a = i * Math.PI / 4 - Math.PI / 2; g.drawImage(spr, Math.cos(a) * 54 - 15, Math.sin(a) * 54 - 15, 30, 30); }
    return c;
  }
  // 炎1〜3：いまの本気度（ズバッとの地図と同じ印）。上手になって 問題が手ごわくなったことを、だまっていない
  function flames(n) {
    var f = el('span', 'nb-heat'), i, c, g;
    for (i = 0; i < n; i++) {
      c = el('canvas', 'nb-ico'); c.width = c.height = 48; g = c.getContext('2d'); g.lineJoin = 'round';
      [['#27336e', 24, 1, 8], ['#ff7a2e', 24, 1, 0], ['#ffd84a', 32, 0.56, 0]].forEach(function (q) {
        var y = q[1], k = q[2];
        g.beginPath(); g.moveTo(25, y - 20 * k); g.bezierCurveTo(27, y - 8 * k, 24 + 17 * k, y - 4 * k, 24 + 15 * k, y + 9 * k); g.bezierCurveTo(24 + 13 * k, y + 22 * k, 24 - 13 * k, y + 22 * k, 24 - 15 * k, y + 9 * k); g.bezierCurveTo(24 - 16 * k, y + 1 * k, 24 - 7 * k, y - 1 * k, 24 - 7 * k, y - 9 * k); g.bezierCurveTo(23, y - 8 * k, 25, y - 14 * k, 25, y - 20 * k); g.closePath();
        if (q[3]) { g.lineWidth = q[3]; g.strokeStyle = q[0]; g.stroke(); } else { g.fillStyle = q[0]; g.fill(); }
      });
      f.appendChild(c);
    }
    return f;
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

  // 待機（mode 'ready'）とタイトル（'title'）の札。2行まで：いっしょに とぶ相手（待機だけ）と、つぎの めあて1つ（collect.js の aimOf）
  function todoRows(box, info, mode) {
    clear(box);
    var rows = [], row, head, o = info.goal, A = Art;
    if (mode === 'ready' && info.ghost && info.ghost.alt >= 1) rows.push([icon(A.spr.ghost, 26), tx.todoGhost(tx.ghostName(info.ghost.kind, info.ghost.far, info.ghost.old), info.ghost.alt)]);
    if (o && !info.tokuNow) rows.push([o.kind === 'chara' ? charaIcon(o.id, 30, false) : o.kind === 'deco' ? icon(NB.Deco.icon(o.id, 0, NB.Render.charaId()), 30) : o.kind === 'zoo' ? icon(A.shade(A.zoo[o.id], '#cfd8ff'), 28) : o.kind === 'ring' ? ring() : icon(A.spr.star, 26), tx.goal(o, tx)]);
    if (profile.grade >= 4 && mode === 'ready' && rows.length > 1) rows.shift();      // ★ 小5の待機は むずかしさの札が ふえたので、ここは1行だけ（めあて。無ければ相手）
    box.classList.toggle('nb-on', info.flights > 0 && rows.length > 0);
    if (!(info.flights > 0) || !rows.length) return;
    head = el('div', 'nb-todo-head');
    head.appendChild(el('span', '', mode === 'title' && info.cont ? tx.cont[info.cont] : tx.todo));
    if (mode === 'ready' && NB.Game.S.heat > 0 && !info.tokuNow) head.appendChild(flames(NB.Game.S.heat));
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

  // ★ 小2の「あそびかた」：とけいの ありなし・とっくん・タイムアタック。待機のボタンを へらすため、ここに まとめた（どれも 押すと すぐ始められる所へ）
  function sheetMore(info, o) {
    var body = sheet(tx.more, ''), grid = el('div', 'nb-tkgrid nb-moregrid');
    [['jiku', o.jiku], ['fly', o.jiku], ['toku', info && info.dock.toku], ['drills', info && info.dock.drills]].forEach(function (q) {
      var k = q[0], on = (k === 'fly' || k === 'jiku') && !(info && info.tokuNow) && o.mode === k, b, inv = k === 'drills' && info && info.invite;
      if (!q[1]) return;
      b = el('button', 'nb-tkcard' + (on ? ' nb-cur' : ''));
      b.setAttribute('data-kg-act', k === 'toku' || k === 'drills' ? k : 'play-' + k);
      b.appendChild(moreIcon(k));
      b.appendChild(el('b', '', tx.mores[k][0]));
      b.appendChild(el('span', '', k === 'toku' && info.tokuNow ? 'いま ' + tx.toku[info.tokuNow] : inv ? (tx.drShort[inv.id] || inv.name) + (tx.drInvite(inv) ? '：' + tx.drInvite(inv) : '') : tx.mores[k][1]));
      if (on || (k === 'toku' && info.tokuNow)) b.appendChild(el('i', 'nb-tk-tag', tx.tkNow));
      tap(b, function () { if (k === 'toku' || k === 'drills') NB.Hub.open(k); else NB.Hub.pickPlay(k); });
      grid.appendChild(b);
    });
    body.appendChild(grid);
  }
  // 「あそびかた」の絵：時計（ありは 針が動く色・なしは うすい時計に ななめの線でなく 雲と15この丸）・とっくん（本）・タイムアタック（ストップウォッチ）
  function moreIcon(k) {
    var c = el('canvas', 'nb-ico nb-more-ico'), g, i, I = Art.INK;
    c.width = 184; c.height = 152; g = c.getContext('2d'); g.lineJoin = g.lineCap = 'round';
    function dot(x, y, r, f, w) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = f; g.fill(); if (w) { g.lineWidth = w; g.strokeStyle = I; g.stroke(); } }
    function clock(x, y, r, a, face) { dot(x, y, r, face, 9); g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * 0.76, -Math.PI / 2, -Math.PI / 2 + a); g.closePath(); g.fillStyle = '#ffc93c'; g.fill(); g.strokeStyle = I; g.lineWidth = 8; g.beginPath(); g.moveTo(x, y - r * 0.55); g.lineTo(x, y); g.lineTo(x + r * 0.4, y + r * 0.2); g.stroke(); }
    if (k === 'fly') clock(92, 78, 58, 4.4, '#ffffff');
    else if (k === 'drills') { g.fillStyle = I; g.fillRect(80, 4, 24, 26); g.save(); g.translate(92, 84); g.rotate(0.75); g.fillRect(-8, -74, 16, 20); g.restore(); clock(92, 88, 54, 1.9, '#ffe9a8'); }
    else if (k === 'jiku') { i = Art.spr.platCloud; g.drawImage(i, 12, 66, 160, 160 * i.h / i.w); for (i = 0; i < 5; i++) dot(28 + i * 32, 40 + 6 * Math.sin(i * 1.4), 12, i < 3 ? '#ffd84a' : '#ffffff', 6); }
    else {
      // ひらいた ノート
      g.lineWidth = 9; g.strokeStyle = I; g.fillStyle = '#ffffff';
      [[-1, '#ffffff'], [1, '#eef4ff']].forEach(function (q) { g.beginPath(); g.moveTo(92, 40); g.quadraticCurveTo(92 + q[0] * 40, 18, 92 + q[0] * 76, 34); g.lineTo(92 + q[0] * 76, 122); g.quadraticCurveTo(92 + q[0] * 40, 106, 92, 128); g.closePath(); g.fillStyle = q[1]; g.fill(); g.stroke(); });
      g.font = "46px 'KG Round', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ff6b9a'; g.fillText('7', 52, 74); g.fillStyle = '#4f7cff'; g.fillText('×', 132, 74);
    }
    return c;
  }

  function sheetDrills(list, honban) {
    var body = sheet(tx.drTitle, tx.drSub), grid = el('div', 'nb-drgrid' + (list.length > 9 ? ' nb-many' : ''));
    if (honban) {
      // 本番 10問：横に長い1まい（ほかの種目と、打ち方も記録もちがう）
      var hb = el('button', 'nb-hbcard'), hx = el('span', '');
      hb.setAttribute('data-kg-act', 'drill-honban');
      hx.appendChild(el('b', '', tx.honban)); hx.appendChild(el('small', '', tx.hbSub));
      hb.appendChild(hx);
      hb.appendChild(el('em', '', honban.best ? tx.hbBest(honban.best.ok, honban.best.ms) : tx.hbNone));
      tap(hb, function () { NB.Hub.startDrill('honban'); });
      body.appendChild(hb);
    }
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

  // 月の先・延長の段の、見出しの絵
  function farPic(cv, id) {
    var g = cv.getContext('2d'), W = cv.width, H2 = cv.height, p = Art.need(id === 'saki' ? 'ringbig' : 'cometbig'), k = W * 1.05 / p.w;
    g.drawImage(id === 'saki' ? Art.sky.fr_ring : Art.sky.over1, 0, 0, 4, 256, 0, 0, W, H2); g.drawImage(p, (W - p.w * k) / 2, (H2 - p.h * k) / 2, p.w * k, p.h * k);
  }
  function skyCss(z) {
    if (z.way === 'saki' || z.way === 'encho') { var q = z.way === 'saki' ? NB.Ways.FAR[z.sky].sky : NB.Ways.OVER[Math.max(0, Math.round(z.need / NB.Tune.OVER_PASS) - 1) % NB.Ways.OVER.length].look.sky; return 'linear-gradient(180deg,' + q[0] + ' 0%,' + q[1] + ' 55%,' + q[2] + ' 100%)'; }
    var w = NB.Ways.get(z.way), id = w.tiers[z.tier], c = w.looks[id].sky || Art._.SKY[id];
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

  // 図鑑：道ごとに1段（道の絵と名前 → その道の なかま）。まだ とんでいない道は、影だけ（会い方は、とんでから出す）
  function sheetZukan(list, tabi, save, news) {
    var body = sheet(tx.zkTitle, '');
    var open = list.filter(function (z) { return z.open; }).length;
    body.appendChild(el('h3', 'nb-zk-h nb-zk-top', tx.zkNakama + '  ' + open + ' / ' + list.length));
    NB.Ways.LIST.concat([{ id: 'saki' }, { id: 'encho' }]).forEach(function (w) {
      var mine = list.filter(function (z) { return z.way === w.id; }), been = mine[0] && (mine[0].been || mine.some(function (z) { return z.open; })), row = el('div', 'nb-zkway' + (been ? '' : ' nb-yet'));
      if (!mine.length) return;
      var head = el('div', 'nb-zkway-head'), cv = el('canvas', '');
      cv.width = 168; cv.height = 120;
      if (w.looks) NB.Render.wayPic(cv, w.id); else farPic(cv, w.id);
      head.appendChild(cv);
      head.appendChild(el('b', '', tx.ways[w.id] || tx.zkRow[w.id]));
      if (!been) head.appendChild(el('small', '', tx.zkYet));
      row.appendChild(head);
      var grid = el('div', 'nb-zoogrid');
      mine.forEach(function (z) {
        var card = el('div', 'nb-zoocard' + (z.open ? ' nb-open' : '') + (news && news.zoo.indexOf(z.id) >= 0 ? ' nb-new' : '')), pic = el('div', 'nb-zoo-pic');
        pic.style.background = skyCss(z);
        pic.appendChild(icon(z.open ? Art.zoo[z.id] : Art.shade(Art.zoo[z.id], !w.looks || w.looks[w.tiers[z.tier]].dark ? 'rgba(150,165,235,0.5)' : 'rgba(16,22,78,0.5)'), 84));
        card.appendChild(pic);
        card.appendChild(el('b', '', z.open ? tx.zoo[z.id] : tx.zkLock));
        // まだ会っていない なかまは、影と「どうすれば会えるか」が見えている
        card.appendChild(el('span', '', z.open || !been ? '' : tx.zkHow(z)));
        grid.appendChild(card);
      });
      row.appendChild(grid);
      body.appendChild(row);
    });
    body.appendChild(tabiBar(tabi, NB.Render.charaId()));
    starGrid(body, save, news);
    // これまでに取ったメダル（きのう取った銀が、つぎの日に消えたように見えないように）
    var mn = save.medals || {}, mrow = el('div', 'nb-zk-medals');
    if ((mn.gold || 0) + (mn.silver || 0) + (mn.bronze || 0) > 0) {
      mrow.appendChild(el('b', '', tx.zkMedals));
      ['gold', 'silver', 'bronze'].forEach(function (k) { if (!mn[k]) return; var sp = el('span', ''); sp.appendChild(medal(k, true)); sp.appendChild(document.createTextNode('×' + mn[k])); mrow.appendChild(sp); });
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

  function sheetChara(list, cur, tabi, fresh) {
    var body = sheet(tx.chTitle, ''), grid = el('div', 'nb-chgrid');
    grid.setAttribute('data-n', String(list.length));
    list.forEach(function (c) {
      var b = el('button', 'nb-chcard' + (c.open ? '' : ' nb-lock') + (c.id === cur ? ' nb-cur' : '') + (fresh && fresh.indexOf(c.id) >= 0 ? ' nb-new' : ''));
      b.setAttribute('data-kg-act', 'chara-' + c.id);
      if (!c.open) b.setAttribute('aria-disabled', 'true');
      b.appendChild(charaIcon(c.id, 110, !c.open, c.id === cur ? NB.RenderChara.worn() : null));
      b.appendChild(el('b', '', c.open ? tx.charas[c.id] : tx.zkLock));
      b.appendChild(el('span', '', !c.open ? tx.chLock(c.left) : fresh && fresh.indexOf(c.id) >= 0 ? tx.chNew : tx.traits[c.id]));
      if (c.open) tap(b, function () { NB.Hub.pickChara(c.id); });
      grid.appendChild(b);
    });
    body.appendChild(grid);
    body.appendChild(tabiBar(tabi, cur));
  }

  // ますの中の名前：長いものは、ことばの切れ目で2行に
  function cellName(s) { return s.indexOf(' ') > 0 ? s.replace(' ', '\n') : s.length > 4 ? s.replace(/^(.{2,}?)(ぼうし|マフラー|マント|ゴーグル|首かざり|翼|噴射|カラー|レッド|メッキ|ライン|ブラック|フェイス|ノーズ|アンテナ|ライト|エンブレム|ステッカー|ジェット|ウェーブ|バーナー|スパーク|フレイム|かざり|カチューシャ|リボン|足あと|あしあと|メダル|ふぶき|かんむり|流れ星|ホン)$/, '$1\n$2') : s; }
  // かざり：左に、いま いっしょに とぶ子が 身につけて立つ。右に、付ける所ごとの3段（もらった物・まだの物は影）。1画面に ぜんぶ入る
  function sheetDeco(save, grade) {
    var body = sheet('', ''), D = NB.Deco, d = D.repair(save), nx = D.next(save, grade), all = D.LIST.length, n = D.count(save), rideId = NB.Render.charaId(), wrap = el('div', 'nb-deco'), left = el('div', 'nb-deco-me'), right = el('div', 'nb-deco-rows'), cv = el('canvas', ''), p, line;
    $('sheetSub').textContent = tx.tabs.deco + ' ' + n + ' / ' + all;
    if (stand) { stand.off(); stand = null; }
    left.appendChild(cv); left.appendChild(el('b', '', tx.charas[NB.Render.charaId()]));
    line = el('div', 'nb-deco-next' + (nx && nx.left <= 1 ? ' nb-soon' : ''));
    if (nx) { line.appendChild(shadow(D.icon(nx.id, 0, rideId), 58)); p = el('span', ''); p.appendChild(el('small', '', tx.gotNext + ' ' + nx.name)); p.appendChild(el('b', '', nx.left <= 1 ? tx.decoNext : tx.decoLeft(nx.left))); line.appendChild(p); } else line.appendChild(el('span', '', tx.decoAll));
    left.appendChild(line);
    if (nx && n >= 3) left.appendChild(el('p', 'nb-deco-gem', tx.decoGem));
    D.SLOTS.forEach(function (slot) {
      var row = el('div', 'nb-deco-row'), grid = el('div', 'nb-deco-grid'), items = D.order(grade).filter(function (id) { return D.get(id).slot === slot; });
      row.appendChild(el('h3', '', (D.rides(rideId) ? tx.slotsRide : tx.slots)[slot]));
      row.setAttribute('data-n', String(items.length));
      function cell(id, own) {
        var on = id ? d.on[slot] === id : !d.on[slot], b = el(own ? 'button' : 'div', 'nb-dcell' + (on && own ? ' nb-cur' : '') + (own ? '' : ' nb-lock') + (nx && id === nx.id ? ' nb-soonest' : ''));
        if (own) { b.setAttribute('data-kg-act', id ? 'deco-' + id : 'deco-none-' + slot); tap(b, function () { NB.Hub.wearDeco(id, slot); }); }
        if (id) b.appendChild(own ? icon(D.icon(id, 0, rideId), 74) : shadow(D.icon(id, 0, rideId), 74)); else b.appendChild(el('i', 'nb-dnone'));
        b.appendChild(el('span', '', !id ? tx.decoNone : own ? cellName(D.name(id, rideId, grade)) : nx && id === nx.id ? (nx.left <= 1 ? tx.decoNext : tx.decoLeft(nx.left)) : ''));
        if (id && own && b.lastChild.textContent.split('\n').some(function (x) { return x.length > 5; })) b.lastChild.className = 'nb-long';
        grid.appendChild(b);
      }
      cell('', true);
      items.forEach(function (id) { cell(id, !!d.own[id]); });
      row.appendChild(grid); right.appendChild(row);
    });
    wrap.appendChild(left); wrap.appendChild(right); body.appendChild(wrap);
    stand = NB.Puppet.create(cv, NB.Render.charaId(), { plat: true, foot: 0.8, k: Math.min(cv.clientHeight / 205, cv.clientWidth / 175) || 1.2, wear: true, trail: true });
    KG.Platform.onTap(cv, function () { NB.Sfx.poke(NB.Render.charaId(), stand.poke()); }, { sound: false });
    return stand;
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
    var cols = { kiwami: '#ffffff', rainbow: '#ff9fe0', gold: '#ffe066', silver: '#dfe7f5', bronze: '#e9a05c' };
    ['kiwami', 'rainbow', 'gold', 'silver', 'bronze'].forEach(function (k) {
      var v = NB.Collect.medalAt(r.def, k);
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

  // 「本番 10問」の結果：主役は「一発で合った数」。まちがえた問題は、本人の答え → 正しい答え。直すのは「直す」を押してから（答えの見える一覧と、なおしの一覧を 同時に並べない）
  function honbanEnd(r) {
    var box = $('honbanEnd'), list = $('hbList'), row, wrong, act = $('hbActs'), b;
    if (!r) { box.classList.remove('nb-on'); return; }
    wrong = r.sheet.filter(function (x) { return !x.ok; });
    $('hbScore').textContent = r.ok;
    $('hbOf').textContent = tx.hbOf(r.n);
    $('hbLine').textContent = [r.ok >= r.n ? tx.hbAll : r.first ? '' : r.best ? tx.hbNewBest : tx.hbBestIs(r.prev.ok, r.prev.ms), r.saved > 0 ? tx.hbSaved(r.saved) : ''].filter(Boolean).join('　');
    $('hbTime').textContent = tx.hbTime(r.ms);
    $('hbDay').textContent = r.day ? tx.hbDay(r.day) : '';
    clear(list);
    wrong.forEach(function (x) {
      row = el('div', 'nb-hbrow');
      row.appendChild(KG.ProblemView.equation(x.p, { typed: x.typed }));
      row.appendChild(el('i', '', x.reason === 'unreduced' ? tx.hbReduce : '→'));
      b = el('span', 'nb-hbans'); b.appendChild(KG.ProblemView.answer(x.p)); row.appendChild(b);
      list.appendChild(row);
    });
    list.classList.toggle('nb-many', wrong.length > 5);
    dropTaps(); clear(act);
    if (r.nao && r.nao.left().length) {
      b = el('button', 'kg-btn'); b.setAttribute('data-kg-act', 'naoshi'); b.textContent = tx.hbFix(Math.min(5, r.nao.left().length));      // なおしは1組 5問まで（shared/naoshi.js）
      tap(b, function () { NB.UI.openNaoshi({ nao: r.nao, done: function (x) { KG.Store.save(profile); r.fixed = (r.fixed || 0) + x.solved; honbanEnd(r); } }); });
      act.appendChild(b);
    } else if (r.fixed) act.appendChild(el('span', 'nb-hbdone', tx.hbFixed(r.fixed)));
    b = el('button', 'kg-btn' + (r.nao && r.nao.left().length ? ' kg-btn-sub' : '')); b.setAttribute('data-kg-act', 'honban-again'); b.textContent = tx.hbAgain;
    tap(b, function () { NB.Drill.again(); });
    act.appendChild(b);
    if (!box.classList.contains('nb-on')) anim(box, [{ transform: 'translateY(24px) scale(0.94)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' });
    box.classList.add('nb-on');
  }

  function drillEnd(r) {
    var box = $('drillEnd');
    if (!r) { box.classList.remove('nb-on'); return; }
    $('deName').textContent = r.name + '  ' + tx.drN(r.n);
    var md = $('deMedals'), order = NB.Collect.MEDALS, rank = NB.Collect.medalRank(r.bestMedal);
    clear(md);
    order.forEach(function (k, i) { if (i < 3 || i <= rank) md.appendChild(medal(k, i < rank)); });      // 虹・極は、そこまで来た子にだけ見せる（金を取ると 虹の影、虹を取ると 極の影が出る）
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
        b.textContent = k === 'more' ? tx.more : tx.dock[k];
        b.appendChild(el('i', 'nb-dot'));
      });
      Object.keys(TAB_ID).forEach(function (k) { $(TAB_ID[k]).textContent = tx.tabs[k]; $(TAB_ID[k]).appendChild(el('i', 'nb-dot')); });
      $('btnBack').textContent = tx.back;
      $('btnDrillBack').setAttribute('aria-label', tx.back);
    },
    icon: icon, charaIcon: charaIcon, medal: medal, ring: ring, shadow: shadow,

    // きょうの やること（待機の、左の札。結果の画面には出さない：言うことは カードの3つまで）
    flames: flames,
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
    // 図鑑・キャラクターの見出し（どれを見ているか・新しいものの印）
    tabs: function (fresh) { Object.keys(TAB_ID).forEach(function (k) { $(TAB_ID[k]).classList.toggle('nb-fresh', !!fresh[k]); }); },
    showNew: showNew,

    // はじめの「だれと とぶ？」：4人が ならんで うごいている。1人を押すと、その子で すぐ始まる（onPick(id)）
    pick: function (ids, onPick) {
      var row = $('pickRow');
      $('pickTitle').textContent = tx.pickTitle;
      clear(row);
      ids.forEach(function (id, i) {
        var b = el('button', 'nb-pickcard'), cv = el('canvas', '');
        b.setAttribute('data-kg-act', i ? 'pick-' + id : 'start');
        b.setAttribute('data-chara', id);
        b.appendChild(cv);
        b.appendChild(el('b', '', tx.charas[id]));
        row.appendChild(b);
        NB.Puppet.create(cv, id, { foot: 0.92 });
        KG.Platform.onTap(b, function () { onPick(id); }, { on: 'up', sound: false });
      });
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

    sheetToku: sheetToku, sheetMore: sheetMore, sheetDrills: sheetDrills, sheetZukan: sheetZukan, sheetChara: sheetChara, sheetDeco: sheetDeco,
    drillEnd: drillEnd, honbanEnd: honbanEnd,
  };
})();
