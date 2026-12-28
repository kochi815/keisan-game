/*
 * 成長ノート（小5と、おうちの人が見る くわしい記録）のページ：できた計算／弱点と直し／覚える表／記録（今日の1枚・カレンダー）。
 * どれも KG.GrowthView.PAGES[id](body, m, ctx) → 後から描く関数（大きさが決まってから Canvas を描く）か null。
 * m は KG.Growth.model() の戻り値（m.unit は「秒」）。速さ・腕だめしは note-speed.js。小2までの子が見るのは えにっき（diary.js）で、ここからは九九の表だけを借りる（m.kid）。
 *
 * 決めたこと（spec-final 4章・9章）:
 * - いちばん上は「できるようになった計算の数」（★1つ以上＝正答率90%以上に なった計算の種類）。秒は「速さ」のページにだけ出す。
 * - ★＝正確さ、⚡＝速さ。つぎの★までの目あては、秒でなく「あと◯問 続けて正解」で言う。直近が 90% を切った計算は「みがき直し」（★は消さない）。
 * - 弱点は計算の種類で（summary().weakSkills。おうちの人ページと同じもの）。言い切りの「ない」は、解いた計算が足りていて、全部が 90% をこえたときだけ。
 * - まちがえた式は、直したものも消さずに右の列へ残す。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var V = KG.GrowthView, PAGES = V.PAGES, doc = document;
  var h = V.h, add = V.add, tx = V.tx, star = V.star, arrow = V.arrow, withUnit = V.withUnit, mathInto = V.mathInto, longCls = V.longCls;
  var sec1 = V.sec1, comma = V.comma, clamp = V.clamp, nm = V.nm, X = '\u00d7';

  // ---------------------------------------------------------------- 今日の1枚（「記録」のページに置く小さなカード）
  // その日の いちばん良かったこと1つ。良いことがあった日だけ、後光と星をちらす。無い日は数だけ（無理にほめない）。下に、前の日のカード（アルバム。押すと大きく出る）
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

  // ---------------------------------------------------------------- 記録（今日とこれまで・カレンダー・今日の1枚とアルバム）
  PAGES.log = function (body, m, ctx) {
    var k = m.kanji, G = KG.Growth, wrap = h('div', 'gr-fill gr-log'), tiles = h('div', 'gr-tiles'), low = h('div', 'gr-log-low');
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
          s.style.fontSize = 'calc(var(--u) * ' + [0, 17, 23, 30][d.level] + ')';
          add(c, s, add(h('u', 'gr-num', String(d.n)), h('small', '', tx('q', k))));
        }
        grid.appendChild(c);
      });
    });
    // 今日の1枚（きょう まだ遊んでいなければ、いちばん新しい日のもの）と、前の日のカード
    var old = m.cards, playedToday = m.today.n > 0, pick = ctx.state.card, card = null, album = h('div', 'gr-mites'), offs = [];
    old.forEach(function (c) { if (c.d === pick) card = c; });
    if (!card) card = pick === m.dayKey || playedToday || !old.length ? m.mite : old[0];
    var good = !!G.GOOD[card.kind], el = h('div', 'gr-card' + (good ? '' : ' gr-plain')), cv = h('canvas');
    add(el, cv, h('div', 'gr-card-date', V.dateText(card === m.mite ? m.dayKey : card.d, k, true)), h('div', 'gr-card-head', headText(card, k)));
    cardBody(el, card, m);
    album.appendChild(el);
    if (old.length) {
      var strip = h('div', 'gr-album');
      (playedToday ? [m.mite] : []).concat(old).slice(0, 4).forEach(function (c) {
        var b = h('button', 'gr-mini' + (c === card ? ' gr-on' : '') + (G.GOOD[c.kind] ? '' : ' gr-plain')), p = c === m.mite ? null : G.util.keyParts(c.d);
        b.type = 'button';
        b.setAttribute('data-kg-act', p ? 'card-' + c.d : 'card-today');
        add(b, h('b', '', p ? p.m + '/' + p.d : tx('today', k)), h('span', '', miniText(c, k)));
        offs.push(V.onTap(b, function () { if (c === card) return; ctx.state.card = p ? c.d : m.dayKey; ctx.sound('select'); ctx.redraw(); }));
        strip.appendChild(b);
      });
      album.appendChild(strip);
      ctx.cleanup = function () { offs.forEach(function (f) { f(); }); };
    }
    add(body, add(wrap, tiles, add(low, add(cal, top, grid), album)));
    return function () {
      var p = V.prep(cv), c = p.c, w = p.w, hh = p.h, i;
      if (!good) return;
      c.save(); c.translate(w / 2, hh * 0.56);
      c.fillStyle = 'rgba(255,214,92,.16)';
      for (i = 0; i < 14; i++) { c.rotate(Math.PI * 2 / 14); c.beginPath(); c.moveTo(0, 0); c.lineTo(-w * 0.07, -w); c.lineTo(w * 0.07, -w); c.closePath(); c.fill(); }
      c.restore();
      [[0.1, 0.12, 0.05, 0.2], [0.9, 0.11, 0.045, -0.25], [0.08, 0.9, 0.034, -0.2], [0.92, 0.88, 0.05, 0.25]].forEach(function (q2, j) { V.softStar(c, w * q2[0], hh * q2[1], w * q2[2], j % 3 === 1 ? '#ff9f43' : '#ffc93c', q2[3]); });
    };
  };

  // ---------------------------------------------------------------- できた計算（★＝正確さ・⚡＝速さ）
  // いちばん上に数、つぎに「あと少しで★が増える」計算を2つ。そのあと、受験 → 分数 → … の順に仲間ごと
  function marks(s) {
    var box = h('span', 'gr-marks'), a = h('span', 'gr-stars'), b = h('span', 'gr-bolts'), i;
    for (i = 0; i < 3; i++) { a.appendChild(star(i < s.stars)); b.appendChild(h('i', 'gr-bolt' + (i < s.bolt ? ' gr-on' : ''))); }
    return add(box, a, b);
  }
  function nextText(s, k) {
    var nx = s.next;
    return nx.kind === 'max' ? (s.recent.ok >= s.recent.n * 0.95 ? tx('skMax', k) : '') : nx.k ? tx(nx.kind === 'star2' ? 'skTo2' : 'skTo1', k, { n: nx.k }) : tx({ star3: 'skTo3', acc95: 'skAt2', acc90: 'skAt1' }[nx.kind], k);
  }
  function skillCard(s, m) {
    var k = m.kanji, card = h('div', 'gr-sk'), a = h('div', 'gr-sk-a'), b = h('div', 'gr-sk-b'), r = s.recent, few = r.n < 8, pct = r.n ? Math.round(r.ok / r.n * 100) : null;
    var note = h('small', s.next.kind === 'max' && !s.polish ? 'gr-good' : s.polish ? 'gr-polish' : '', s.polish ? tx('skPolish', k) : few && r.ok < r.n ? tx('skFew', k, { n: 8 - r.n }) : nextText(s, k));
    add(a, h('b', '', nm(s.name, k)), marks(s));
    // 8問までは割合を言わない（1問まちがえただけの はじめの日に「0%」「50%」と赤く出ていた）。問題数だけ
    if (few) b.appendChild(add(h('strong', 'gr-num'), doc.createTextNode(String(r.ok)), h('span', 'gr-unit', tx('skOkN', k))));
    else b.appendChild(add(h('strong', 'gr-num' + (pct < 90 ? ' gr-low' : '')), doc.createTextNode(String(pct)), h('span', 'gr-unit', '%')));
    if (r.n && !few) b.appendChild(h('span', 'gr-sk-acc', tx('skRecent', k, { n: r.n, ok: r.ok })));
    b.appendChild(note);
    add(card, a, b);
    if (few) {                                                       // 判定まで あと何問か（8つの点）
      var dots = h('div', 'gr-few');
      for (var i = 0; i < 8; i++) dots.appendChild(h('i', i < r.ok ? 'gr-on' : i < r.n ? 'gr-half' : ''));
      card.appendChild(dots);
    } else {
      // 正答率の棒（50〜100%）。90% と 95% の所に めもり
      var meter = h('div', 'gr-meter' + (pct >= 90 && r.n >= 8 ? ' gr-done' : '')), bar = h('i');
      bar.style.width = clamp((pct - 50) * 2, 3, 100) + '%';
      card.appendChild(add(meter, bar, h('u', 'gr-t90'), h('u', 'gr-t95')));
    }
    return card;
  }
  // 「1つ＝90%」の途中で行を折らない（全角の空白で区切った1かたまりずつ）
  function keyLine(text) { var e = h('span'); text.split('　').forEach(function (s, i) { if (i) e.appendChild(doc.createTextNode(' ')); e.appendChild(h('span', 'gr-keep', s)); }); return e; }
  PAGES.skill = function (body, m) {
    var k = m.kanji, q = m.mastered;
    if (!m.skills.length) return V.emptyBox(body, tx('skNone', k));
    var list = h('div', 'gr-list kg-scroll'), top = h('div', 'gr-master'), num = h('div', 'gr-master-n'), key = h('div', 'gr-master-key');
    // まだ1つも無いあいだは「0種類」と書かず、出てきた計算の数と、入り方を
    add(num, add(h('b', 'gr-num', String(q.n || q.seen)), h('span', 'gr-unit', tx(q.n ? 'kinds' : 'mast0', k))), h('small', '', tx(q.n ? 'mastOf' : 'mast0Of', k, { n: q.seen })), q.week ? h('em', '', tx('mastWeek', k, { n: q.week })) : null);
    add(key, add(h('p'), star(true), keyLine(tx('keyStar', k))), add(h('p'), h('i', 'gr-bolt gr-on'), h('span', '', tx('keyBolt', k))));
    var bar = h('div', 'gr-bar'), fill = h('i');
    fill.style.width = q.n / Math.max(1, q.seen) * 100 + '%';
    add(num, add(bar, fill));
    list.appendChild(add(top, num, key));
    function section(name, items, cls) {
      var grid = h('div', 'gr-sgrid');
      items.forEach(function (s) { grid.appendChild(skillCard(s, m)); });
      list.appendChild(h('div', 'gr-ghead' + (cls || ''), name));
      list.appendChild(grid);
    }
    if (m.almost.length) section(tx('skAlmost', k), m.almost, ' gr-almost');
    m.skills.forEach(function (g) {                                 // 上に出した2つは、下では くり返さない
      var rest = g.items.filter(function (s) { return m.almost.indexOf(s) < 0; });
      if (rest.length) section(nm(g.name, k), rest);
    });
    body.appendChild(list);
    return null;
  };

  // えにっきの九九：4×7 なら、4この星を7れつ ならべる（1つぶんの数 × いくつぶん。教科書のアレイ図と同じ向き）
  function arrayPic(cv, it) {
    var p = V.prep(cv), c = p.c, a = +it.label.split(X)[0], b = +it.label.split(X)[1], s = Math.min(p.w / 9.4, p.h / 9.4), i, j, x0 = (p.w - s * b) / 2, y0 = (p.h - s * a) / 2;
    for (j = 0; j < b; j++) {
      c.fillStyle = j % 2 ? 'rgba(127,162,242,.16)' : 'rgba(255,201,60,.2)';
      c.fillRect(x0 + s * (j + 0.04), y0, s * 0.92, s * a);
      for (i = 0; i < a; i++) V.softStar(c, x0 + s * (j + 0.5), y0 + s * (i + 0.52), s * 0.36, it.level >= 2 ? '#ffb52e' : '#a9b4e6', 0);
    }
  }
  // ---------------------------------------------------------------- 九九の星空（小5は 3.14・平方数・分数と小数 も）
  PAGES.table = function (body, m, ctx) {
    var k = m.kanji, wrap = h('div', 'gr-fill gr-table'), sky = h('div', 'gr-sky'), side = h('div', 'gr-side');
    var names = { mul9: tx('tMul', k), pi: tx('tPi', k), sq: tx('tSq', k), fd: tx('tFd', k) };
    var cur = null, detail = h('div', 'gr-detail'), gold = h('div', 'gr-goldbox'), selEl = null, offs = [], dots = null;
    m.tables.forEach(function (t) { if (t.id === ctx.state.table) cur = t; });
    if (!cur) cur = m.tables[0];                                      // 小5は 3.14 から（九九は うしろ）
    function kid(lv) { return lv === 3 ? 2 : lv; }                    // えにっきでは 4色（まだ・といた・おぼえた・ぴかぴか）。「はやい」とは言わない
    function show(it, caption) {
      detail.textContent = '';
      if (!it) { detail.appendChild(h('small', '', tx(m.kid ? 'tbHowKid' : 'tbHow', k))); return; }
      if (caption) detail.appendChild(h('em', '', caption));
      var eq = it.label + ' = ' + it.ans, b = h('b', eq.length > 13 ? 'gr-vlong' : eq.length > 9 ? 'gr-long' : '');
      mathInto(b, eq);
      detail.appendChild(b);
      if (!it.n) detail.appendChild(h('small', '', tx('tbNot', k)));
      else if (m.kid) detail.appendChild(h('small', '', tx('lvKid', k)[kid(it.level)]));
      if (m.kid && it.a) { dots = [h('canvas', 'gr-dots'), it]; detail.insertBefore(dots[0], detail.firstChild); if (wrap.parentNode) arrayPic(dots[0], it); }
      if (m.kid) return;
      if (it.n) {
        detail.appendChild(it.sec ? add(h('span', 'gr-num', sec1(it.sec)), h('span', 'gr-unit', m.unit)) : h('span', '', tx('tbPractice', k)));
        detail.appendChild(h('small', '', tx('lv', k)[it.level] + '・' + it.n + tx('times', k)));
      }
    }
    function cell(it) {
      var c = h('button', 'gr-cell gr-l' + (m.kid ? [0, 1, 3, 3, 4][it.level] : it.level));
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
        var full = m.kid && cur.rows[a - cur.from].every(function (q) { return q.level >= 2; });      // えにっき：だんを ぜんぶ おぼえたら、見出しが星に なる
        grid.appendChild(add(h('div', 'gr-hd' + (cur.ups[a] && !m.kid ? ' gr-hd-up' : '') + (full ? ' gr-hd-full' : ''), String(a)), cur.ups[a] && !m.kid ? h('i', 'gr-up') : null));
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
    // （1つも おぼえていない はじめの日は「といた ます」を大きく。遊んだ日の いちばん大きい字が 0 にならないように）
    var none = !(cur.known > 0) && cur.done > 0, gb = h('b', 'gr-num', String(none ? cur.done : cur.known)), bar = h('div', 'gr-bar'), fill = h('i'), gline = h('em');
    gb.appendChild(h('small', '', ' / ' + cur.total));
    fill.style.width = ((none ? cur.done : cur.known) / cur.total * 100) + '%';
    if (none) bar.className += ' gr-bar-done';
    if (m.kid) { if (cur.gold > 0) add(gline, h('i', 'gr-l4'), doc.createTextNode(tx('lvKid', k)[4]), h('b', 'gr-num', String(cur.gold))); }
    else if (cur.gold > 0) add(gline, h('i', 'gr-l4'), doc.createTextNode(tx('tbGold', k)), h('b', 'gr-num', String(cur.gold)));
    else if (!none) add(gline, h('i', 'gr-l1'), doc.createTextNode(tx('tbDone', k)), h('b', 'gr-num', String(cur.done)));
    add(gold, h('span', '', tx(none ? m.kid ? 'tbDoneKid' : 'tbDone' : 'tbKnown', k)), gb, add(bar, fill), gline);
    // 色の見かた。▲のある日は「まだ」（見れば分かる）のかわりに、▲の意味を書く
    var key = h('div', 'gr-key'), up = !m.kid && cur.ups && Object.keys(cur.ups).length > 0;
    if (m.kid) [4, 2, 1, 0].forEach(function (i) { key.appendChild(add(h('div'), h('i', 'gr-l' + (i === 2 ? 3 : i)), h('span', '', tx('lvKid', k)[i]))); });
    else tx('lv', k).forEach(function (name, i) {
      if (i || !up) key.insertBefore(add(h('div'), h('i', 'gr-l' + i), h('span', '', name)), key.firstChild);
    });
    if (up) key.appendChild(add(h('div'), add(h('i', 'gr-key-up'), h('i', 'gr-up')), h('span', '', tx('tbUp', k))));
    // はじめは「とくいな ます」を出しておく（空の箱にしない。良い知らせから見せる）。まだ1つも おぼえて いないときは、おぼえ方
    show(cur.star || null, cur.star ? tx(m.kid ? 'tbBestKid' : 'tbBest', k) : null);
    add(side, gold, key, detail);
    add(body, add(wrap, sky, side));
    ctx.cleanup = function () { offs.forEach(function (f) { f(); }); };
    return function () {
      // 夜空の板は正方形に近い形で、高さいっぱい
      var bh = body.clientHeight, bw = body.clientWidth, u = V.unitPx(body);
      var sideMin = (m.tables.length > 1 ? 236 : 200) * u;
      sky.style.width = Math.max(200, Math.min(cur.kind === 'grid' ? bh * 1.06 : bw - sideMin - 16 * u, bw - sideMin - 16 * u)) + 'px';
      if (dots) arrayPic(dots[0], dots[1]);
    };
  };

  // ---------------------------------------------------------------- 弱点と直し
  // 上：計算の種類の弱点（正答率・問題数つき）と、とっくんへのボタン（小5の自分のノートだけ。ctx.toku）。下：まちがえた式（まだ → 直した）
  PAGES.weak = function (body, m, ctx) {
    var k = m.kanji, wrap = h('div', 'gr-fill gr-weak'), all = m.weakSkills, sure = all.filter(function (s) { return !s.few; }), few = all.filter(function (s) { return s.few; });
    var ws = h('div', 'gr-ws'), rows = h('div', 'gr-ws-rows' + (ctx.toku ? '' : ' gr-nogo')), offs = [], show = sure.slice(0, 3);
    show.forEach(function (s) {
      var r = h('div', 'gr-wsk'), id = ctx.toku ? KG.LauncherGames.tokuOf(s.id, m.grade) : '', b;
      add(r, h('b', '', nm(s.name, k)), add(h('span', 'gr-wsk-n'), h('small', '', tx('acc', k)), h('strong', 'gr-num', String(KG.Growth.util.rate(s))), h('span', 'gr-unit', '%')), h('small', '', tx('wsRecent', k, { n: s.n, ok: s.ok })));
      if (id) {
        b = h('button', 'kg-btn kg-btn-small gr-go', tx('toToku', k)); b.type = 'button'; b.setAttribute('data-kg-act', 'toku-' + id);
        offs.push(V.onTap(b, function () { ctx.toku(id, b); }));
        r.appendChild(b);
      } else if (ctx.toku) r.appendChild(h('span', 'gr-go-no', tx('noToku', k)));
      rows.appendChild(r);
    });
    ws.appendChild(h('div', 'gr-ghead', tx('wsT', k)));
    if (show.length) ws.appendChild(rows);
    else if (!few.length) ws.appendChild(h('p', 'gr-ws-none', tx(m.totals.n >= 60 && m.skillCount >= 8 ? 'wsNone' : 'wsWait', k)));
    var more = sure.slice(3);
    if (more.length) ws.appendChild(h('p', 'gr-ws-more', tx('wsMore', k) + more.map(function (s) { return nm(s.short, k) + ' ' + KG.Growth.util.rate(s) + '%'; }).join('、')));
    if (few.length) ws.appendChild(h('p', 'gr-ws-more', tx('wsFew', k) + few.slice(0, 4).map(function (s) { return nm(s.short, k) + tx('wsFewN', k, { n: s.n, m: s.miss }); }).join('、') + (few.length > 4 ? tx('wsEtc', k) : '')));

    if (m.ahead.length) ws.appendChild(h('p', 'gr-ws-more', tx('wsAhead', k) + m.ahead.map(function (s) { return nm(s.short, k) + tx('wsAheadN', k, { n: s.n, ok: s.ok }); }).join('、')));

    var yet = m.wrongs.filter(function (x) { return !x.fixed; }), done = m.wrongs.filter(function (x) { return x.fixed; }), cols = h('div', 'gr-wcols'), LIMIT = 60;
    function row(x) {
      var r = h('div', 'gr-witem' + (x.fixed ? ' gr-cl' : '')), eq = V.solved(h('b', longCls(x.text + x.answer)), x.text, x.answer, function () { return h('span', 'gr-ans'); });
      return add(r, x.fixed ? h('i', 'gr-check') : null, eq, h('small', '', x.fixed && x.fd ? V.dateText(x.fd, k) : x.d ? V.dateText(x.d, k) : ''));
    }
    function col(cls, title, items, none) {
      var c = h('div', 'gr-wcol ' + cls), head = h('div', 'gr-wh', title), l = h('div', 'gr-wlist kg-scroll');
      head.appendChild(h('b', 'gr-num', String(items.length)));
      if (!items.length) l.appendChild(h('div', 'gr-wnone', none));
      items.slice(0, LIMIT).forEach(function (x) { l.appendChild(row(x)); });
      if (items.length > LIMIT) l.appendChild(h('div', 'gr-wnone', tx('wkMore', k, { n: items.length - LIMIT })));
      return add(c, head, l);
    }
    add(cols, col('gr-wc1', tx('wrYet', k), yet, tx(done.length ? 'wrYetNone' : 'wrNone', k)), arrow(), col('gr-wc3', tx('wrDone', k), done, tx('wrDoneNone', k)));
    add(body, add(wrap, ws, cols));
    ctx.cleanup = function () { offs.forEach(function (f) { f(); }); };
    return null;
  };
})();
