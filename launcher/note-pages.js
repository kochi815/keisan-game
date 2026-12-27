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
  var sec1 = V.sec1, comma = V.comma, clamp = V.clamp, nm = V.nm, X = '\u00d7';

  // ---------------------------------------------------------------- みてみてカード（小5は「今日の1枚」）
  // 良いことがあった日だけ、後光と星をちらす。無い日は数だけ（無理にほめない）。
  // カードの下の札は2つまで：きょうの数と、カードにしなかった大きな知らせ1つ（前は同じ大きさの札が5つ並び、新記録や金メダルも うもれていた）。
  // 下に、前の日のカードがならぶ（アルバム。押すと大きく出る）。きょう まだ遊んでいない日は、いちばん新しいカードから見せる
  var HEAD = { grew: 'mSpeed', speed: 'mSpeed', star: 'mStar', cleared: 'mCleared', record: 'mRecord', lit: 'mLit', count: 'mCount', rest: 'mRest', 'new': 'mNew' };
  var MEDAL = { bronze: 1, silver: 2, gold: 3 };
  function medalName(card, k) { return tx('medal', k)[MEDAL[card.medal]] || ''; }
  function gameName(card, k) { return KG.LauncherText.t(card.game === 'nobori' ? 'gameB' : 'gameA', k ? 5 : 2); }
  function amount(card, k) { return KG.LauncherText.t(card.game === 'nobori' ? 'bestB' : 'bestA', k ? 5 : 2, { n: comma(card.score) }); }

  // 計算・式・ゲームの名前の1行。字数が多いときは小さく
  function pill(text) { return mathInto(h('div', 'gr-card-skill' + (KG.LauncherText.math(text).length > 9 ? ' gr-long' : '')), text); }
  // カードの まん中（大きい所）
  function cardBody(el, card, m) {
    var k = m.kanji, q = tx('q', k), big = h('div', 'gr-card-big'), i;
    function word(text) { big.className += ' gr-word' + (text.length > 9 ? ' gr-vlong' : text.length > 6 ? ' gr-long' : ''); mathInto(big, text); }
    if (card.skill || card.kind === 'grew') el.appendChild(pill(card.skill ? nm(card.skill, k) : card.text));
    if (card.kind === 'speed' || card.kind === 'grew') add(big, withUnit(card.before, m.unit, 'gr-was'), arrow(), withUnit(card.after, m.unit, 'gr-is'));
    else if (card.kind === 'star') for (i = 0; i < 3; i++) big.appendChild(star(i < card.stars));
    else if (card.kind === 'record') { el.appendChild(pill(gameName(card, k))); big.appendChild(h('span', 'gr-num gr-is', amount(card, k))); }
    else if (card.kind === 'medal') add(big, h('i', 'gr-medal gr-' + card.medal), add(h('span', 'gr-post2'), withUnit(sec1(card.ms), m.unit)));
    else if (card.kind === 'lit') add(big, h('span', 'gr-num gr-is', '+' + card.lit));
    else if (card.kind === 'cleared') { big.className += ' gr-math'; mathInto(big, card.text); }
    else if (card.kind === 'event') {
      if (/^(bronze|silver)/.test(card.ev)) { el.appendChild(pill(gameName({ game: 'nobori' }, k))); big.appendChild(h('span', 'gr-num gr-is', card.s + 'm')); }
      else if (card.ev === 'perfect') add(big, withUnit(card.s, q, 'gr-is'));
      else if (card.ev === 'won') { big.className += ' gr-math'; mathInto(big, card.s); }
      else word(card.ev === 'kuni' ? tx('evKuni', k, { s: card.s }) : card.s);
    }
    else if (card.kind === 'count') add(big, h('span', 'gr-pre', tx('mCountA', k)), withUnit(comma(m.today.n), q), h('span', 'gr-post', tx('mCountB', k)));
    else if (card.kind === 'rest') add(big, h('span', 'gr-pre', tx('mRestA', k)), withUnit(comma(m.totals.n), q), h('span', 'gr-post', tx('mRestB', k)));
    else { el.appendChild(h('div', 'gr-card-msg', tx('mNewA', k))); return; }
    el.appendChild(big);
    if (card.kind === 'cleared') el.appendChild(h('div', 'gr-card-msg', tx('mCleared2', k)));
    if (card.kind === 'lit') el.appendChild(h('div', 'gr-card-msg', tx('mTotal', k, { n: card.total })));
  }
  function headText(card, k) {
    return card.kind === 'medal' ? tx('mMedal', k, { m: medalName(card, k) }) : card.kind === 'event' ? tx('mEvent.' + card.ev, k) : tx(card.first ? 'mFirst' : HEAD[card.kind] || 'mCount', k);
  }
  // アルバムの小さなカードの1行
  function miniText(card, k) {
    var s;
    switch (card.kind) {
      case 'grew': s = card.text.replace(/\s+/g, '').replace(/（[^）]*）/, ''); return s + ' ' + card.after + tx('sec', k);
      case 'speed': return nm(card.skill, k) + ' ' + card.after + tx('sec', k);
      case 'star': return nm(card.skill, k) + ' \u2605' + card.stars;
      case 'record': return tx((card.first ? 'chipFirst.' : 'chipRecord.') + card.game, k);
      case 'medal': return nm(card.skill, k) + ' ' + medalName(card, k);
      case 'lit': return tx('chipLit', k) + ' +' + card.lit;
      case 'cleared': return KG.LauncherText.math(card.text).replace(/\s+/g, '');
      case 'event': return card.ev === 'kuni' ? tx('evKuni', k, { s: card.s }) : /^(chara|zoo|con|won)$/.test(card.ev) ? card.s : headText(card, k);
      default: return tx(card.kind === 'count' ? 'mCount' : 'mRest', k);
    }
  }
  PAGES.mite = function (body, m, ctx) {
    var k = m.kanji, G = KG.Growth, old = m.cards, today = m.mite, playedToday = m.today.n > 0;
    var pick = ctx.state.card, card = null;
    old.forEach(function (c) { if (c.d === pick) card = c; });
    if (!card) card = pick === m.dayKey || playedToday || !old.length ? today : old[0];
    var isToday = card === today, good = !!G.GOOD[card.kind], wrap = h('div', 'gr-fill gr-mite' + (old.length ? ' gr-has-old' : '')), el = h('div', 'gr-card'), cv = h('canvas');
    var chips = h('div', 'gr-chips'), news = m.news, show = tx('mShow', k);
    add(el, cv, h('div', 'gr-card-date', V.dateText(isToday ? m.dayKey : card.d, k, true) + '　' + m.name), h('div', 'gr-card-head', headText(card, k)));
    cardBody(el, card, m);
    function chip(label, val, unit, cls) {
      var c = h('span', 'gr-chip' + (cls ? ' ' + cls : ''), label);
      if (val != null) add(c, mathInto(h('b', 'gr-num'), String(val)));
      if (unit) c.appendChild(doc.createTextNode(unit));
      chips.appendChild(c);
    }
    if (isToday && playedToday) {
      if (card.kind !== 'count') chip(tx('today', k), comma(m.today.n), tx('q', k));
      // カードにしなかった、きょうの大きな知らせを1つ：新記録 → メダル → とり返した式
      var rec = news.records.filter(function (r) { return !(card.kind === 'record' && card.game === r.game); })[0];
      var won = news.won.filter(function (x) { return x.text.length <= 12 && !(card.kind === 'event' && card.ev === 'won'); })[0];
      if (rec) chip(tx('chipRecord.' + rec.game, k), amount(rec, k), '', 'gr-chip-gold');
      else if (news.medal && card.kind !== 'medal') chip(nm(news.medal.name, k), medalName(news.medal, k) + tx('chipMedal', k), '', 'gr-chip-gold');
      else if (won) chip(tx('chipWon', k), won.text);
    } else if (card.kind === 'rest') chip(tx('chipDays', k), m.totals.days, tx('days', k));
    if (chips.firstChild) el.appendChild(chips);
    add(wrap, el, good && show ? h('div', 'gr-mite-foot', show) : null);

    // アルバム：きょう ＋ 前の日のカード（新しい順に5枚まで）
    var offs = [];
    if (old.length) {
      var strip = h('div', 'gr-album');
      [today].concat(old.slice(0, 5)).forEach(function (c) {
        var b = h('button', 'gr-mini' + (c === card ? ' gr-on' : '') + (G.GOOD[c.kind] ? '' : ' gr-plain')), p = c === today ? null : G.util.keyParts(c.d);
        b.type = 'button';
        b.setAttribute('data-kg-act', c === today ? 'card-today' : 'card-' + c.d);
        add(b, h('b', '', p ? p.m + '/' + p.d : tx('today', k)), h('span', '', miniText(c, k)));
        offs.push(V.onTap(b, function () { if (c === card) return; ctx.state.card = c === today ? m.dayKey : c.d; ctx.sound('select'); ctx.redraw(); }));
        strip.appendChild(b);
      });
      add(wrap, strip);
      ctx.cleanup = function () { offs.forEach(function (f) { f(); }); };
    }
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
      var pos = [[0.07, 0.15, 0.036, 0.2], [0.09, 0.42, 0.018, -0.3], [0.93, 0.14, 0.03, -0.25], [0.905, 0.42, 0.016, 0.4], [0.055, 0.9, 0.024, -0.2], [0.945, 0.89, 0.034, 0.25], [0.85, 0.94, 0.015, 0], [0.15, 0.95, 0.013, 0.5]];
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
    // せいかい：小2は数（「62もん といて せいかい 54もん」）、小5は正答率
    function right(x) { return k ? tile(tx('acc', k), x.acc, '%') : tile(tx('acc', k), x.n > 0 ? comma(x.ok) : null, tx('q', k)); }
    add(tiles,
      group(tx('today', k), '', [tile(tx('solved', k), comma(m.today.n), tx('q', k), m.today.n > 0), right(m.today)]),
      group(tx('total', k), 'gr-w3', [tile(tx('solved', k), comma(m.totals.n), tx('q', k)), right(m.totals), tile(tx('played', k), m.totals.days, tx('days', k))]));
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
  // いちばん上に「あと すこしで ほしが ふえる」計算を2つ（満点の計算の列から始めない）。そのあと、教わる順に仲間ごと。
  // 星は「これまでの最高」。いま届いていないぶんは、わくだけの金色（黙って消さない）
  function starRow(s) {
    var box = h('span', 'gr-stars'), i, e;
    for (i = 0; i < 3; i++) { e = star(i < s.stars); if (i >= s.stars && i < s.best) e.className += ' gr-kept'; box.appendChild(e); }
    return box;
  }
  function skillCard(s, m) {
    var k = m.kanji, card = h('div', 'gr-sk'), a = h('div', 'gr-sk-a'), b = h('div', 'gr-sk-b'), nx = s.next, note = h('small', nx.kind === 'max' ? 'gr-good' : ''), fill = null;
    add(a, h('b', '', nm(s.name, k)), starRow(s));
    b.appendChild(s.sec != null ? add(h('strong', 'gr-num', sec1(s.sec)), h('span', 'gr-unit', m.unit)) : h('strong', '', '-'));
    if (k && s.n > 0 && s.acc != null) b.appendChild(h('span', 'gr-sk-acc', tx('skRate', k) + ' ' + Math.round(s.acc * 100) + '%'));
    if (s.gain) note.appendChild(h('i', 'gr-up'));            // はじめより はやい（のびポイントに数えている計算）
    note.appendChild(doc.createTextNode(nx.kind === 'max' ? tx('skMax', k) : nx.kind === 'acc' ? tx('skAcc', k) : nx.kind === 'more' ? tx('skMore', k, { n: nx.n })
      : tx(nx.kind === 'to2' ? 'skTo2' : 'skTo3', k) + ' ' + sec1(nx.ms) + m.unit));
    b.appendChild(note);
    add(card, a, b);
    // 棒は、下の文と同じものを指す：つぎの星までの近さ（はやさ）／あと何問（回数）。「まずは まちがえずに」のときは出さない
    // （はやさは足りているので、いっぱいの棒なのに星 0 こ、に見える）
    if (nx.kind === 'more') fill = clamp(s.n / (s.n + nx.n), 0.06, 1);
    else if (nx.kind !== 'acc' && s.sec != null) fill = s.stars >= 3 ? 1 : clamp((s.stars >= 2 ? 0.7 : 1) * s.targetMs / s.ms, 0.06, 1);
    if (fill != null) {
      var meter = h('div', 'gr-meter' + (s.stars >= 2 ? ' gr-done' : '')), bar = h('i');
      bar.style.width = fill * 100 + '%';
      card.appendChild(add(meter, bar));
    }
    return card;
  }
  PAGES.skill = function (body, m) {
    var k = m.kanji, kept = false;
    if (!m.skills.length) return V.emptyBox(body, tx('skNone', k));
    var list = h('div', 'gr-list kg-scroll');
    function section(name, items, cls) {
      var grid = h('div', 'gr-sgrid');
      items.forEach(function (s) { if (s.best > s.stars) kept = true; grid.appendChild(skillCard(s, m)); });
      list.appendChild(h('div', 'gr-ghead' + (cls || ''), name));
      list.appendChild(grid);
    }
    if (m.almost.length) section(tx('skAlmost', k), m.almost, ' gr-almost');
    m.skills.forEach(function (g) { section(nm(g.name, k), g.items); });
    var lg = h('div', 'gr-legend', tx('skLegend', k) + '　');
    if (kept) { var ks = star(false); ks.className += ' gr-kept'; add(lg, ks, doc.createTextNode(tx('skWas', k) + '　')); }
    add(lg, h('i', 'gr-up'), doc.createTextNode(tx('skUp', k)));
    list.insertBefore(lg, list.firstChild);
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
      if (!it) { detail.appendChild(h('small', '', tx('tbHow', k))); return; }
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
      grid.style.setProperty('--n', cur.rows.length);
      grid.appendChild(h('div', 'gr-hd gr-x', X));
      for (b = cur.from; b <= 9; b++) grid.appendChild(h('div', 'gr-hd', String(b)));
      for (a = cur.from; a <= 9; a++) {
        // はじめより はやくなった だんは、見出しに ▲（その ますの秒でなく、だんごとの速さ。1つの ますは2週間に2〜3回しか とかない）
        grid.appendChild(add(h('div', 'gr-hd' + (cur.ups[a] ? ' gr-hd-up' : ''), String(a)), cur.ups[a] ? h('i', 'gr-up') : null));
        for (b = cur.from; b <= 9; b++) {
          var it = cur.rows[a - cur.from][b - cur.from], c = cell(it);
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
    // 見出しの大きな数は「おぼえた」（2回以上 せいかい。速さは問わない。数はへらない）。金の ますは あれば下の小さい行に、無いあいだは「といた ます」
    var gb = h('b', 'gr-num', String(cur.known)), bar = h('div', 'gr-bar'), fill = h('i'), gline = h('em');
    gb.appendChild(h('small', '', ' / ' + cur.total));
    fill.style.width = (cur.known / cur.total * 100) + '%';
    if (cur.gold > 0) add(gline, h('i', 'gr-l4'), doc.createTextNode(tx('tbGold', k)), h('b', 'gr-num', String(cur.gold)));
    else add(gline, h('i', 'gr-l1'), doc.createTextNode(tx('tbDone', k)), h('b', 'gr-num', String(cur.done)));
    add(gold, h('span', '', tx('tbKnown', k)), gb, add(bar, fill), gline);
    // 色の見かた。▲のある日は「まだ」（見れば分かる）のかわりに、▲の意味を書く
    var key = h('div', 'gr-key'), up = cur.ups && Object.keys(cur.ups).length > 0;
    tx('lv', k).forEach(function (name, i) {
      if (i || !up) key.insertBefore(add(h('div'), h('i', 'gr-l' + i), h('span', '', name)), key.firstChild);
    });
    if (up) key.appendChild(add(h('div'), add(h('i', 'gr-key-up'), h('i', 'gr-up')), h('span', '', tx('tbUp', k))));
    // はじめは「とくいな ます」を出しておく（空の箱にしない。良い知らせから見せる）。まだ1つも おぼえて いないときは、おぼえ方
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
  // 3つの箱を左から右へ：れんしゅう中 → おぼえて きた → こくふく！（正解のたびに右へ進むのが見える）。
  // 「こくふく」は小5の言葉。小2の画面では「できた もんだい」「できるように なった」
  PAGES.weak = function (body, m) {
    var k = m.kanji, wrap = h('div', 'gr-fill gr-weak'), cols = h('div', 'gr-wcols'), LIMIT = 40, slot = null;
    function col(cls, title, count, items, none, each, sub, tail) {
      var c = h('div', 'gr-wcol ' + cls), head = h('div', 'gr-wh', title), s = h('div', 'gr-wlist kg-scroll');
      head.appendChild(h('b', 'gr-num', String(count)));
      if (sub) s.appendChild(h('div', 'gr-wsub', sub));             // ゲームの中での呼び名（なかま・せいざ）とつなぐ
      if (!items.length && !tail) {
        var box = h('div', 'gr-wnone');
        if (sub) { slot = h('canvas'); box.appendChild(slot); }
        box.appendChild(doc.createTextNode(none));
        s.appendChild(box);
      }
      if (tail) s.appendChild(h('div', 'gr-wtail', tail));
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
      // 1回まちがえて すぐ直した・まよった問題（軽い復習）は一覧に入らない。「1人 にげた！」と言われて見に来た子に「いまは ないよ」と言わない
      col('gr-wc1', tx('wkWeak', k), m.weak.length, m.weak, tx('wkNone', k), row, null, m.review.light > 0 ? tx('wkLight', k, { n: m.review.light }) : ''),
      arrow(),
      col('gr-wc2', tx('wkMid', k), m.near.length, m.near, tx('wkMidNone', k), row),
      arrow(),
      col('gr-wc3', tx('wkCleared', k), m.cleared.length >= 300 ? '300+' : m.cleared.length, m.cleared, tx('wkClNone', k), function (it) {
        var r = h('div', 'gr-witem gr-cl');
        return add(r, star(true), mathInto(h('b', longCls(it.text)), it.text), h('small', '', V.dateText(it.date, k)));
      }, tx('wkSame', k)));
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
