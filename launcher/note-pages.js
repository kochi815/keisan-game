/*
 * せいちょうノートのページ：みてみてカード／きろく（カレンダー）／スキル／九九の星空（おぼえる表）／にがて → こくふく。
 * どれも KG.GrowthView.PAGES[id](body, m, ctx) → 後から描く関数（大きさが決まってから Canvas を描く）か null。
 * m は KG.Growth.model() の戻り値（m.unit は「びょう／秒」）。はやさ・うでだめしは note-speed.js。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var V = KG.GrowthView, PAGES = V.PAGES, doc = document;
  var h = V.h, add = V.add, tx = V.tx, star = V.star, arrow = V.arrow, withUnit = V.withUnit, mathInto = V.mathInto, longCls = V.longCls;
  var sec1 = V.sec1, comma = V.comma, clamp = V.clamp, X = '\u00d7';

  // ---------------------------------------------------------------- みてみてカード
  // 良いことがあった日だけ、後光と星をちらす。無い日は数だけ（無理にほめない）
  PAGES.mite = function (body, m) {
    var k = m.kanji, card = m.mite, wrap = h('div', 'gr-fill gr-mite'), el = h('div', 'gr-card'), cv = h('canvas');
    var q = tx('q', k), big = h('div', 'gr-card-big'), chips = h('div', 'gr-chips');
    var head = { speed: 'mSpeed', star: 'mStar', cleared: 'mCleared', count: 'mCount', rest: 'mRest', 'new': 'mNew' }[card.kind];
    var good = card.kind === 'speed' || card.kind === 'star' || card.kind === 'cleared';
    add(el, cv, h('div', 'gr-card-date', V.dateText(m.dayKey, k, true) + '　' + m.name), h('div', 'gr-card-head', tx(head, k)));
    function chip(label, val, unit, cls) {
      var c = h('span', 'gr-chip' + (cls ? ' ' + cls : ''), label);
      add(c, h('b', 'gr-num', val));
      if (unit) c.appendChild(doc.createTextNode(unit));
      chips.appendChild(c);
    }
    if (card.kind === 'speed') {
      add(el, h('div', 'gr-card-skill', card.skill));
      add(big, withUnit(card.before, m.unit, 'gr-was'), arrow(), withUnit(card.after, m.unit, 'gr-is'));
      el.appendChild(big);
    } else if (card.kind === 'star') {
      add(el, h('div', 'gr-card-skill', card.skill));
      for (var i = 0; i < 3; i++) big.appendChild(star(i < card.stars));
      el.appendChild(big);
    } else if (card.kind === 'cleared') {
      big.className += ' gr-math';
      mathInto(big, card.text);
      add(el, big, h('div', 'gr-card-msg', tx('mCleared2', k)));
    } else if (card.kind === 'count') {
      add(big, h('span', 'gr-pre', tx('mCountA', k)), withUnit(comma(m.today.n), q), h('span', 'gr-post', tx('mCountB', k)));
      el.appendChild(big);
    } else if (card.kind === 'rest') {
      add(big, h('span', 'gr-pre', tx('mRestA', k)), withUnit(comma(m.totals.n), q), h('span', 'gr-post', tx('mRestB', k)));
      el.appendChild(big);
    } else {
      add(el, h('div', 'gr-card-msg', tx('mNewA', k)));
    }
    if (m.today.n > 0) {
      if (card.kind !== 'count') chip(tx('today', k), comma(m.today.n), q);
      if (m.today.acc != null && m.today.n >= 5) chip(tx('chipAcc', k), m.today.acc, '%');
      if (card.nobi > 0) chip(tx('chipNobi', k), '+' + comma(card.nobi), '', 'gr-chip-up');   // きょう ふえた分（ふえた日だけ）
      if (m.clearedToday > 0 && card.kind !== 'cleared') chip(tx('chipCleared', k), m.clearedToday, tx('ko', k));
    } else if (card.kind === 'rest') chip(tx('chipDays', k), m.totals.days, tx('days', k));
    if (chips.firstChild) el.appendChild(chips);
    add(wrap, el, good ? h('div', 'gr-mite-foot', tx('mShow', k)) : null);
    body.appendChild(wrap);
    return function () {
      var p = V.prep(cv), c = p.c, w = p.w, hh = p.h, i;
      if (!good) {
        c.globalAlpha = 0.5;
        V.softStar(c, w * 0.09, hh * 0.16, w * 0.028, '#f6d57a', 0.3); V.softStar(c, w * 0.91, hh * 0.84, w * 0.028, '#f6d57a', -0.2);
        return;
      }
      c.save(); c.translate(w / 2, hh * 0.52);
      c.fillStyle = 'rgba(255,214,92,.16)';
      for (i = 0; i < 14; i++) { c.rotate(Math.PI * 2 / 14); c.beginPath(); c.moveTo(0, 0); c.lineTo(-w * 0.055, -w); c.lineTo(w * 0.055, -w); c.closePath(); c.fill(); }
      c.restore();
      var pos = [[0.07, 0.15, 0.036, 0.2], [0.15, 0.3, 0.018, -0.3], [0.93, 0.14, 0.03, -0.25], [0.86, 0.3, 0.016, 0.4], [0.055, 0.9, 0.024, -0.2], [0.945, 0.89, 0.034, 0.25], [0.85, 0.94, 0.015, 0], [0.15, 0.95, 0.013, 0.5]];
      pos.forEach(function (q2, j) { V.softStar(c, w * q2[0], hh * q2[1], w * q2[2], j % 3 === 1 ? '#ff9f43' : '#ffc93c', q2[3]); });
    };
  };

  // ---------------------------------------------------------------- きろく（きょう／これまで・カレンダー）
  PAGES.log = function (body, m) {
    var k = m.kanji, wrap = h('div', 'gr-fill gr-log'), tiles = h('div', 'gr-tiles');
    function tile(label, val, unit, hot) {
      var t = h('div', 'gr-tile' + (hot ? ' gr-hot' : ''));
      add(t, h('span', '', label), val == null ? h('b', '', '-') : add(h('b', 'gr-num', val), unit ? h('span', 'gr-unit', unit) : null));
      return t;
    }
    function group(title, cls, list) {
      var g = h('div', 'gr-tgroup' + (cls ? ' ' + cls : '')), row = h('div');
      list.forEach(function (t) { row.appendChild(t); });
      return add(g, h('span', '', title), row);
    }
    add(tiles,
      group(tx('today', k), '', [tile(tx('solved', k), comma(m.today.n), tx('q', k), m.today.n > 0), tile(tx('acc', k), m.today.acc, '%')]),
      group(tx('total', k), 'gr-w3', [tile(tx('solved', k), comma(m.totals.n), tx('q', k)), tile(tx('acc', k), m.totals.acc, '%'), tile(tx('played', k), m.totals.days, tx('days', k))]));
    var cal = h('div', 'gr-cal'), top = h('div', 'gr-cal-top'), grid = h('div', 'gr-cal-grid');
    add(top, h('b', '', tx('cal', k)), h('span', '', tx('calNote', k)));
    tx('wd', k).forEach(function (w) { grid.appendChild(h('div', 'gr-cal-wd', w)); });
    m.calendar.weeks.forEach(function (week) {
      week.forEach(function (d) {
        var c = h('div', 'gr-day' + (d.future ? ' gr-future' : d.pre ? ' gr-pre' : '') + (d.n ? ' gr-played' : '') + (d.today ? ' gr-today' : ''));
        c.appendChild(h('em', '', d.d === 1 || (d === week[0] && week === m.calendar.weeks[0]) ? d.m + '/' + d.d : String(d.d)));
        if (d.n) {
          var s = star(true);
          s.style.fontSize = 'calc(var(--u) * ' + [0, 20, 28, 37][d.level] + ')';
          add(c, s, add(h('u', 'gr-num', String(d.n)), h('small', '', tx('q', k))));
        }
        grid.appendChild(c);
      });
    });
    add(body, add(wrap, tiles, add(cal, top, grid)));
    return null;
  };

  // ---------------------------------------------------------------- スキル（星・秒・つぎの星までの近さ）
  PAGES.skill = function (body, m) {
    var k = m.kanji;
    if (!m.skills.length) return V.emptyBox(body, tx('skNone', k));
    var list = h('div', 'gr-list kg-scroll');
    var lg = h('div', 'gr-legend', tx('skLegend', k) + '　');
    add(lg, h('i', 'gr-up'), doc.createTextNode(tx('skUp', k)));
    list.appendChild(lg);
    m.skills.forEach(function (g) {
      list.appendChild(h('div', 'gr-ghead', g.name));
      var grid = h('div', 'gr-sgrid');
      g.items.forEach(function (s) {
        var card = h('div', 'gr-sk'), a = h('div', 'gr-sk-a'), b = h('div', 'gr-sk-b'), stars = h('span', 'gr-stars'), i;
        for (i = 0; i < 3; i++) stars.appendChild(star(i < s.stars));
        add(a, h('b', '', s.name), stars);
        b.appendChild(s.sec != null ? add(h('strong', 'gr-num', sec1(s.sec)), h('span', 'gr-unit', m.unit)) : h('strong', '', '-'));
        var nx = s.next, note = h('small', nx.kind === 'max' ? 'gr-good' : '');
        if (s.gain) note.appendChild(h('i', 'gr-up'));            // はじめより はやい（のびポイントに数えている計算）
        note.appendChild(doc.createTextNode(nx.kind === 'max' ? tx('skMax', k) : nx.kind === 'acc' ? tx('skAcc', k) : nx.kind === 'more' ? tx('skMore', k, { n: nx.n })
          : tx(nx.kind === 'to2' ? 'skTo2' : 'skTo3', k) + ' ' + sec1(nx.ms) + m.unit));
        b.appendChild(note);
        add(card, a, b);
        if (s.sec != null) {
          // つぎの星までの近さ（星1つまでは目安、星2つからは「とてもはやい」の線。右はしまで届いたら到達）
          var meter = h('div', 'gr-meter' + (s.stars >= 2 ? ' gr-done' : '')), bar = h('i');
          bar.style.width = (s.stars >= 3 ? 1 : clamp((s.stars >= 2 ? 0.7 : 1) * s.targetMs / s.ms, 0.06, 1)) * 100 + '%';
          card.appendChild(add(meter, bar));
        }
        grid.appendChild(card);
      });
      list.appendChild(grid);
    });
    body.appendChild(list);
    return null;
  };

  // ---------------------------------------------------------------- 九九の星空（小5は 3.14・平方数・分数と小数 も）
  PAGES.table = function (body, m, ctx) {
    var k = m.kanji, wrap = h('div', 'gr-fill gr-table'), sky = h('div', 'gr-sky'), side = h('div', 'gr-side');
    var names = { mul9: tx('tMul', k), pi: tx('tPi', k), sq: tx('tSq', k), fd: tx('tFd', k) };
    var cur = null, detail = h('div', 'gr-detail'), gold = h('div', 'gr-goldbox'), selEl = null, offs = [];
    m.tables.forEach(function (t) { if (t.id === ctx.state.table) cur = t; });
    if (!cur) cur = m.tables[0];
    function show(it, caption) {
      detail.textContent = '';
      if (!it) { detail.appendChild(h('small', '', tx('tbTap', k))); return; }
      if (caption) detail.appendChild(h('em', '', caption));
      var eq = it.label + ' = ' + it.ans, b = h('b', eq.length > 13 ? 'gr-vlong' : eq.length > 9 ? 'gr-long' : '');
      mathInto(b, eq);
      detail.appendChild(b);
      if (!it.n) detail.appendChild(h('small', '', tx('tbNot', k)));
      else {
        detail.appendChild(it.sec ? add(h('span', 'gr-num', sec1(it.sec)), h('span', 'gr-unit', m.unit)) : h('span', '', tx('tbPractice', k)));
        detail.appendChild(h('small', '', tx('lv', k)[it.level] + '・' + it.n + tx('times', k)));
      }
    }
    function cell(it) {
      var c = h('button', 'gr-cell gr-l' + it.level);
      c.type = 'button';
      return c;
    }
    function pick(c, it) {
      if (it === cur.star) { selEl = c; c.classList.add('gr-sel'); }
      offs.push(V.onTap(c, function () {
        if (selEl) selEl.classList.remove('gr-sel');
        selEl = c; c.classList.add('gr-sel');
        show(it);
        ctx.sound('tap');
      }));
    }
    if (cur.kind === 'grid') {
      var grid = h('div', 'gr-grid'), a, b;
      grid.appendChild(h('div', 'gr-hd gr-x', X));
      for (b = 1; b <= 9; b++) grid.appendChild(h('div', 'gr-hd', String(b)));
      for (a = 1; a <= 9; a++) {
        grid.appendChild(h('div', 'gr-hd', String(a)));
        for (b = 1; b <= 9; b++) {
          var it = cur.rows[a - 1][b - 1], c = cell(it);
          c.textContent = it.ans;
          pick(c, it);
          grid.appendChild(c);
        }
      }
      sky.appendChild(grid);
    } else {
      var items = h('div', 'gr-items');
      items.style.setProperty('--cols', cur.items.length > 12 ? 4 : 3);
      cur.items.forEach(function (it2) {
        var c2 = cell(it2), top = h('span');
        mathInto(top, it2.label);
        add(c2, top, h('small', 'gr-num', it2.ans));
        pick(c2, it2);
        items.appendChild(c2);
      });
      sky.appendChild(items);
    }
    if (m.tables.length > 1) {
      var subs = h('div', 'gr-subtabs');
      m.tables.forEach(function (t) {
        var bt = h('button', 'gr-sub' + (t === cur ? ' gr-on' : ''), names[t.id]);
        bt.type = 'button';
        bt.setAttribute('data-kg-act', 'table-' + t.id);
        offs.push(V.onTap(bt, function () { if (t === cur) return; ctx.state.table = t.id; ctx.sound('select'); ctx.redraw(); }));
        subs.appendChild(bt);
      });
      side.appendChild(subs);
    }
    // 見出しの数は「ひかった ます」（はやい以上）。とてもはやい（金）だけだと何週間も 0 のままで、進みが見えない
    var gb = h('b', 'gr-num', String(cur.lit)), bar = h('div', 'gr-bar'), fill = h('i'), gline = h('em');
    gb.appendChild(h('small', '', ' / ' + cur.total));
    fill.style.width = (cur.lit / cur.total * 100) + '%';
    add(gline, h('i', 'gr-l4'), doc.createTextNode(tx('tbGold', k)), h('b', 'gr-num', String(cur.gold)));
    add(gold, h('span', '', tx('tbLit', k)), gb, add(bar, fill), gline);
    var key = h('div', 'gr-key');
    tx('lv', k).forEach(function (name, i) {
      key.insertBefore(add(h('div'), h('i', 'gr-l' + i), h('span', '', name)), key.firstChild);
    });
    // はじめは「いま いちばん はやい」マスを出しておく（空の箱にしない。良い知らせから見せる）
    show(cur.star || null, cur.star ? tx('tbBest', k) : null);
    add(side, gold, key, detail);
    add(body, add(wrap, sky, side));
    ctx.cleanup = function () { offs.forEach(function (f) { f(); }); };
    return function () {
      // 夜空の板は正方形に近い形で、高さいっぱい
      var bh = body.clientHeight, bw = body.clientWidth, u = V.unitPx(body);
      var sideMin = (m.tables.length > 1 ? 236 : 200) * u;
      sky.style.width = Math.max(200, Math.min(cur.kind === 'grid' ? bh * 1.06 : bw - sideMin - 16 * u, bw - sideMin - 16 * u)) + 'px';
    };
  };

  // ---------------------------------------------------------------- にがて → こくふく
  // 3つの箱を左から右へ：れんしゅう中 → おぼえて きた → こくふく！（正解のたびに右へ進むのが見える）
  PAGES.weak = function (body, m) {
    var k = m.kanji, wrap = h('div', 'gr-fill gr-weak'), cols = h('div', 'gr-wcols'), LIMIT = 40, slot = null;
    function col(cls, title, count, items, none, each, emptyArt) {
      var c = h('div', 'gr-wcol ' + cls), head = h('div', 'gr-wh', title), s = h('div', 'gr-wlist kg-scroll');
      head.appendChild(h('b', 'gr-num', String(count)));
      if (!items.length) {
        var box = h('div', 'gr-wnone');
        if (emptyArt) { slot = h('canvas'); box.appendChild(slot); }
        box.appendChild(doc.createTextNode(none));
        s.appendChild(box);
      }
      items.slice(0, LIMIT).forEach(function (it) { s.appendChild(each(it)); });
      if (items.length > LIMIT) s.appendChild(h('div', 'gr-wnone', tx('wkMore', k, { n: items.length - LIMIT })));
      return add(c, head, s);
    }
    function row(it) {
      // 丸＝こくふくまでの正解の回数（式によって 2〜5。summary().weakAll[].left）。ぬれている丸が、もう正解したぶん
      var r = h('div', 'gr-witem'), pips = h('span', 'gr-pips'), i, all = Math.min(5, it.box + it.left - 1);
      for (i = 0; i < all; i++) pips.appendChild(h('i', i < it.box ? 'gr-on' : ''));
      return add(r, mathInto(h('b', longCls(it.text)), it.text), it.left <= 1 ? h('em', '', tx('wkLast', k)) : pips);
    }
    add(cols,
      col('gr-wc1', tx('wkWeak', k), m.weak.length, m.weak, tx('wkNone', k), row),
      arrow(),
      col('gr-wc2', tx('wkMid', k), m.near.length, m.near, tx('wkMidNone', k), row),
      arrow(),
      col('gr-wc3', tx('wkCleared', k), m.cleared.length >= 300 ? '300+' : m.cleared.length, m.cleared, tx('wkClNone', k), function (it) {
        var r = h('div', 'gr-witem gr-cl');
        return add(r, star(true), mathInto(h('b', longCls(it.text)), it.text), h('small', '', V.dateText(it.date, k)));
      }, true));
    add(body, add(wrap, cols, h('p', 'gr-note', tx('wkNote', k))));
    wrap.lastChild.style.margin = '0';
    return function () {
      // こくふくの箱がまだ空のとき：これから星が入る「わく」を描いておく
      if (!slot) return;
      var p = V.prep(slot), c = p.c, sz = p.w;
      c.setLineDash([sz * 0.07, sz * 0.06]); c.lineWidth = sz * 0.035; c.strokeStyle = '#e6b84a'; c.lineJoin = 'round';
      V.starPath(c, sz / 2, sz * 0.53, sz * 0.42, sz * 0.21, 0); c.stroke(); c.setLineDash([]);
    };
  };
})();
