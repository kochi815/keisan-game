/*
 * 成長ノートのページ：速さ（はじめ → いま と のびポイント）／うでだめし。グラフは Canvas に自前で描く。
 * 数え方の決まりは shared/growth.js の冒頭（KG.Growth.NOBI）。
 *
 * はやさのページで決めたこと:
 * - 上は「はやく なった けいさん」（3枚まで）。いちばん左は、ゲームの結果で見た同じ式の伸び（m.grew。「7×7 まえ 7.4 → きょう 3.3びょう」）。
 *   きょう遊んでいない・きょうは伸びた式が無い日は、7日前までの いちばん新しいもの（日付を付ける）。そのあとに、計算ごとの「はじめ → いま」を のびた順に。
 *   みてみてカードが「はやく なった！」の日は、同じ計算を「いつも → きょう」で出す（2つのページで同じ話をする。きょうの話が先）。1枚も無い日は、上の段ごと出さない。
 *   見出しの「◯こ」は、札より多くあるときだけ書く（札の数と合わない数を書かない）。カードに のびポイントの「+◯」は書かない（足し算しても合わない）。
 * - 下の箱は1つだけ。何を出すかは、その子に「うごいているもの」で決める：
 *     小5 … 受験の計算（通分・約分・逆算・小数のわり算・割合・比・3.14・くふう だけ。□の九九や 25×2 は数えない）の、といた数と いまの速さ。はっきり速くなった計算だけ「はじめ → 今」と ▲。遅くなった行に下向きの印は付けない（数字はそのまま）。
 *           のびポイントは、遅い子では2週目から45日目まで同じ数・同じ絵だった。といた数は、遅い子でも1週間で倍になる。
 *     小2 … のびポイントが さいごの7日に ふえた子は、その線（下）。はじめの5日で まだ 0 なら「スタートの はやさ」＝これから くらべる元の秒数。
 *           どちらでもない子（速さの変わらない子）は「ふえて いるよ」：おぼえた 九九・できるように なった もんだい・ほしが ついた けいさん（どれも毎日ふえる本当の数）。
 *           前は 20日・863問の子に「ここから スタート！」と言い、「つぎの 50てんまで あと 17」の同じ絵が45日目まで続いた。
 * - のびポイントの線：たての目もりは引きのばさない（m.nobi.top。はかりのゆれだけの子は下のほうで横ばい、のびている子は上まで届く）。
 *   線は、0 より大きい控えが2つ そろってから。のびポイントが目もりの 1/4 に届くまでは、線でなく「ほしの みち」を出す：
 *   50・100・200… の節目に星がならび、通った星は金色、「つぎの 100てんまで あと 65」（線だと地面をはって見える）。
 * - 「きょう +◯」は、ふえた日だけ出す。はじめの1週間は、はじめた日を左はしにして右へのびる形（これからの日は点線の丸）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var V = KG.GrowthView, PAGES = V.PAGES, G = KG.Growth;
  var h = V.h, add = V.add, tx = V.tx, arrow = V.arrow, withUnit = V.withUnit, sec1 = V.sec1, comma = V.comma, clamp = V.clamp, nm = V.nm;

  var START_DAYS = 5;                                               // 「スタートの はやさ」を出すのは、遊んだ日が これまで

  // ---------------------------------------------------------------- のびポイントの積み上がり
  function drawNobi(cv, m) {
    var p = V.prep(cv), c = p.c, w = p.w, hh = p.h, u = V.unitPx(cv), k = m.kanji, nb = m.nobi, rec = nb.series;
    if (!rec.length) return;
    var U = Math.max(0.9, u), fs = Math.max(13, 15 * u), padL = 58 * u, padR = 26 * u, padT = 16 * u, padB = 30 * u;
    var todayN = G.util.keyNum(m.dayKey), top = nb.top, i;
    // 横じく：直近5週間。はじめの1週間は、はじめた日から7日ぶん（これからの日を右にあけておく）
    var x0 = Math.max(rec[0].x, todayN - 34), x1 = todayN, early = x1 - x0 < 6;
    if (early) x1 = x0 + 6;
    function X(v) { return padL + (v - x0) / (x1 - x0) * (w - padL - padR); }
    function Y(v) { return hh - padB - clamp(v / top, 0, 1) * (hh - padT - padB); }
    // 線にする点：左はしより前の控えは、左はしの値として引きつぐ
    var pts = [], carry = 0;
    rec.forEach(function (e) { if (e.x <= x0) carry = e.v; else if (e.x <= todayN) pts.push({ x: e.x, v: e.v }); });
    pts.unshift({ x: x0, v: rec[0].x >= x0 ? rec[0].v : carry });
    if (pts.length > 1 && pts[1].x === x0) pts.shift();
    var last = pts[pts.length - 1];
    c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineCap = 'round';
    // 目もり（0・まん中・いちばん上）
    [0, top / 2, top].forEach(function (v) {
      var y = Math.round(Y(v)) + 0.5;
      c.strokeStyle = v ? '#efe6cf' : '#d9cfb2'; c.lineWidth = v ? 1 : 1.5;
      c.beginPath(); c.moveTo(padL, y); c.lineTo(w - padR, y); c.stroke();
      c.font = fs + 'px ' + V.FONT; c.fillStyle = '#8d8fae'; c.textAlign = 'right'; c.fillText(comma(v), padL - 15 * u, Y(v));   // きょうの点（左はし）と重ならない所に
    });
    // 日付（きょうから 7 日おき。はじめの1週間は毎日、2週間目は2日おき）
    c.textAlign = 'center'; c.fillStyle = '#8d8fae'; c.font = fs + 'px ' + V.FONT;
    var lastLabelX = 1e9, step = early ? 1 : x1 - x0 < 14 ? 2 : 7, d, kp, lx;
    for (d = early ? x1 : todayN; d >= x0; d -= step) {
      lx = X(d);
      if (lastLabelX - lx < 46 * u) continue;
      lastLabelX = lx;
      kp = G.util.keyParts(G.util.numKey(d));
      c.fillStyle = d === todayN ? '#2b2f5a' : '#8d8fae';
      c.fillText(d === todayN ? tx('today', k) : kp.m + '/' + kp.d, lx, hh - padB + 16 * u);
    }
    var ex = X(last.x), ey = Y(last.v);
    // これからの日：右へつづく点線と、からの丸（「つづけると のびる」を絵で見せる）
    if (early && last.x < x1) {
      c.strokeStyle = '#a9c2f3'; c.lineWidth = 2 * u; c.setLineDash([2 * u, 7 * u]);
      c.beginPath(); c.moveTo(ex, ey); c.lineTo(X(x1), ey); c.stroke(); c.setLineDash([]);
      for (i = last.x + 1; i <= x1; i++) {
        c.fillStyle = '#fff'; c.beginPath(); c.arc(X(i), ey, 6 * u, 0, 7); c.fill();
        c.strokeStyle = '#a9c2f3'; c.lineWidth = 2 * u; c.beginPath(); c.arc(X(i), ey, 6 * u, 0, 7); c.stroke();
      }
      c.font = fs + 'px ' + V.FONT; c.textAlign = 'center'; c.fillStyle = '#7f9be0';
      c.fillText(tx('nbNext', k), X(last.x + 1), ey - 18 * u);
    }
    // 線と、その下のうすい色
    if (pts.length > 1) {
      c.fillStyle = 'rgba(47,111,228,.12)';
      c.beginPath(); c.moveTo(X(pts[0].x), Y(0));
      pts.forEach(function (q) { c.lineTo(X(q.x), Y(q.v)); });
      c.lineTo(ex, Y(0)); c.closePath(); c.fill();
      c.strokeStyle = '#2f6fe4'; c.lineWidth = Math.max(3, 4.5 * u);
      c.beginPath();
      pts.forEach(function (q, j) { if (j) c.lineTo(X(q.x), Y(q.v)); else c.moveTo(X(q.x), Y(q.v)); });
      c.stroke();
      // 遊んだ日の小さな点（日が多いときは描かない）
      if (pts.length <= 22) pts.forEach(function (q, j) {
        if (!j || j === pts.length - 1) return;
        c.fillStyle = '#fff'; c.beginPath(); c.arc(X(q.x), Y(q.v), 4.4 * U, 0, 7); c.fill();
        c.fillStyle = '#2f6fe4'; c.beginPath(); c.arc(X(q.x), Y(q.v), 2.8 * U, 0, 7); c.fill();
      });
    }
    // きょうの点（数字は左の大きな数と同じなので、ここには書かない）
    c.fillStyle = '#fff'; c.beginPath(); c.arc(ex, ey, 10.5 * U, 0, 7); c.fill();
    c.fillStyle = '#2f6fe4'; c.beginPath(); c.arc(ex, ey, 8 * U, 0, 7); c.fill();
  }

  // ---------------------------------------------------------------- ほしの みち（のびポイントが小さいあいだ）
  var MILES = [50, 100, 200, 300, 500, 800, 1200, 1600, 2000, 2500, 3000], LOW = 0.25;
  function nextMile(v) { for (var i = 0; i < MILES.length; i++) if (MILES[i] > v) return i; return -1; }
  // 左下の「はじめ」から右上へ。通った節目は金の星、つぎの節目は点線のわく。いまの点までの道だけ太く塗る
  function drawMiles(cv, m) {
    var p = V.prep(cv), c = p.c, w = p.w, hh = p.h, u = V.unitPx(cv), k = m.kanji, v = m.nobi.total, ni = nextMile(v), i;
    var from = Math.max(0, ni - 2), list = MILES.slice(from, from + 5), nodes = (from ? [] : [0]).concat(list), N = nodes.length;
    var padL = 34 * u, padR = 62 * u, padT = 74 * u, padB = 50 * u;
    function X(j) { return padL + j / (N - 1) * (w - padL - padR); }
    function Y(j) { return hh - padB - Math.pow(j / (N - 1), 1.25) * (hh - padT - padB); }
    var at = 0;                                                    // いまの点の場所（節目と節目の間は、点数の割合）
    for (i = 0; i < N - 1; i++) if (v >= nodes[i]) at = i + clamp((v - nodes[i]) / (nodes[i + 1] - nodes[i]), 0, 1);
    function trace(to) {
      c.beginPath(); c.moveTo(X(0), Y(0));
      for (var q = 0.1; q < to; q += 0.1) c.lineTo(X(q), Y(q));
      c.lineTo(X(to), Y(to)); c.stroke();
    }
    c.lineCap = c.lineJoin = 'round'; c.textBaseline = 'middle'; c.textAlign = 'center';
    c.strokeStyle = '#d5def2'; c.lineWidth = 5 * u; c.setLineDash([1, 13 * u]); trace(N - 1); c.setLineDash([]);
    if (at > 0) { c.strokeStyle = '#2f6fe4'; c.lineWidth = 11 * u; trace(at); }
    nodes.forEach(function (q, j) {
      var x = X(j), y = Y(j), next = q === MILES[ni], on = q <= v, R = (next ? 34 : on ? 27 : 22) * u;
      if (!q) { c.fillStyle = '#2f6fe4'; c.beginPath(); c.arc(x, y, 7 * u, 0, 7); c.fill(); return; }
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, R * 1.05, 0, 7); c.fill();
      if (on) V.softStar(c, x, y, R, '#ffb300', 0);
      else {
        V.softStar(c, x, y, R, next ? '#fff3c4' : '#eef1fa', 0);
        c.strokeStyle = next ? '#f0a51c' : '#c3cbe2'; c.lineWidth = (next ? 3.5 : 2.5) * u; c.setLineDash(next ? [] : [5 * u, 5 * u]);
        V.starPath(c, x, y, R * 1.0, R * 0.5, 0); c.stroke(); c.setLineDash([]);
      }
      c.font = Math.max(15, (next ? 25 : 19) * u) + 'px ' + V.FONT; c.fillStyle = on || next ? '#2b2f5a' : '#8d8fae'; c.fillText(comma(q), x, y + R + (next ? 17 : 15) * u);
    });
    // いまの点
    var ex = X(at), ey = Y(at), U = Math.max(0.9, u);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(ex, ey, 13 * U, 0, 7); c.fill();
    c.fillStyle = '#2f6fe4'; c.beginPath(); c.arc(ex, ey, 9.5 * U, 0, 7); c.fill();
  }

  // 「まえ → いま」のカード1枚。g = { name, before, now }（ms）。labels = [左の字, 右の字]、tag = 右上の札（きょう！・12/25。無ければ null）
  // 単位は「いま」の数字にだけ付ける（「はじめ 5.1 → いま 4.2びょう」。カードの幅に収める）
  function gainCard(g, m, labels, tag, today) {
    var k = m.kanji, card = h('div', 'gr-gain' + (tag ? ' gr-gain-tag' : '') + (today ? ' gr-gain-today' : '')), ba = h('div', 'gr-ba' + (g.before >= 9950 || g.now >= 9950 ? ' gr-long' : ''));
    add(ba, h('small', '', labels[0]), h('small', '', labels[1]),
      h('span', 'gr-num gr-was', sec1(g.before)), arrow(), withUnit(sec1(g.now), m.unit, 'gr-is'));
    // ちぢんだ秒数は、見えている2つの数の差（画面の上で引き算が合う）
    var by = (Math.round(g.before / 100) - Math.round(g.now / 100)) / 10;
    return add(card, V.mathInto(h('b', KG.LauncherText.math(g.name).length >= 8 ? 'gr-long' : ''), g.name), tag ? h('em', '', tag) : null, ba, h('u', 'gr-by', tx('gainBy', k, { s: by.toFixed(1) + m.unit })));
  }
  // これから くらべる元（はじめの5日で、のびポイントが まだ無い子）
  function startBox(m, starts, alone) {
    var k = m.kanji, st = h('div', 'gr-start'), cards = h('div', 'gr-start-row');
    starts.forEach(function (g) {
      cards.appendChild(add(h('div', 'gr-start-c'), h('b', g.name.length >= 8 ? 'gr-long' : '', nm(g.name, k)), withUnit(sec1(g.sec), m.unit), h('em', '', tx('stHere', k))));
    });
    return add(st, starts.length ? h('span', 'gr-start-h', tx('stT', k)) : null, starts.length ? cards : null, h('small', '', tx(starts.length ? 'stNote' : alone ? 'nbNone' : 'nbNote', k)));
  }
  // 本当に増えている数（速さの変わらない子）
  function growBox(m, alone) {
    var k = m.kanji, box = h('div', 'gr-start gr-grow'), row = h('div', 'gr-start-row');
    [['stayLit', m.lit.n, m.lit.today], ['stayCleared', m.cleared.length, m.clearedToday], ['stayStars', m.starred, m.starredToday], ['stayNear', m.near.length, 0]].filter(function (q) { return q[1] > 0; }).slice(0, 3)
      .forEach(function (q) {
        row.appendChild(add(h('div', 'gr-start-c'), h('b', '', tx(q[0], k)), withUnit(comma(q[1]), tx('ko', k)), q[2] > 0 && m.today.n > 0 ? h('em', '', tx('today', k) + ' +' + q[2]) : null));
      });
    return add(box, h('span', 'gr-start-h', tx(alone ? 'stayT' : 'growT', k)), row);
  }
  // 小5：受験の計算を1か所に（8つ。2列）
  function examBox(m) {
    var k = m.kanji, x = m.exam, q = tx('q', k), box = h('div', 'gr-exam'), head = h('div', 'gr-exam-h'), grid = h('div', 'gr-exam-g');
    add(head, h('span', '', tx('exT', k)), withUnit(comma(x.n), q, 'gr-is'), h('small', '', tx('exNote', k)));
    x.rows.forEach(function (r) {
      var row = h('div', 'gr-exam-r' + (r.n ? '' : ' gr-none')), t = h('span', 'gr-exam-t');
      if (r.now) {
        if (r.before) add(t, h('span', 'gr-num gr-was', sec1(r.before)), arrow(), withUnit(sec1(r.now), m.unit, 'gr-is'), h('i', 'gr-up'));
        else add(t, h('small', '', tx('exNow', k)), withUnit(sec1(r.now), m.unit));
      }
      grid.appendChild(add(row, h('b', '', tx('exam.' + r.id, k)), r.n ? withUnit(comma(r.n), q, 'gr-exam-n') : h('span', 'gr-exam-n', tx('exNone', k)), t));
    });
    return add(box, head, grid);
  }

  PAGES.speed = function (body, m) {
    var k = m.kanji, nb = m.nobi, c = m.mite, list = m.gains, w = m.grew, cards = [];
    if (!(m.totals.n > 0)) return V.emptyBox(body, tx('nbNone', k));
    var wrap = h('div', 'gr-fill gr-speed'), top = h('div', 'gr-gains'), head = h('div', 'gr-gains-h'), row = h('div', 'gr-gain-row'), base = [tx('from', k), tx('now', k)];
    if (w) {
      var p = G.util.keyParts(w.d), day = p.m + '/' + p.d;
      // 計算の名前で言ったものは「はじめ → いま」（下の札と同じ物差し）、式で言ったものは「まえ → きょう」
      cards.push(gainCard({ name: w.skill ? nm(w.q, k) : w.q, before: w.a, now: w.b }, m, w.skill ? base : [tx('prev', k), w.today ? tx('today', k) : day], w.today ? tx('gainToday', k) : null, w.today));
      list = list.filter(function (g) { return g.id !== w.skill; });
    }
    if (c.kind === 'speed' && !(w && w.skill === c.id)) {
      cards[w && !w.today ? 'unshift' : 'push'](gainCard({ name: nm(c.skill, k), before: parseFloat(c.before) * 1000, now: parseFloat(c.after) * 1000 }, m, [tx('usual', k), tx('today', k)], tx('gainToday', k), true));
      list = list.filter(function (g) { return g.id !== c.id; });
    }
    list.forEach(function (g) { if (cards.length < 3) cards.push(gainCard({ name: nm(g.full || g.name, k), before: g.before, now: g.now }, m, base)); });
    if (cards.length) {
      head.appendChild(h('span', '', tx('gainT', k)));
      if (m.gainCount > cards.length) add(head, h('b', 'gr-num', String(m.gainCount)), h('span', '', tx('ko', k)));
      cards.forEach(function (e) { row.appendChild(e); });
      if (cards.length === 1) row.className += ' gr-one';
      wrap.appendChild(add(top, head, row)); wrap.className += ' gr-has-gains';
    }

    if (k && m.exam) { add(body, add(wrap, examBox(m))); return null; }
    if (!(nb.total > 0) && (m.totals.days <= START_DAYS || !(m.lit.n + m.cleared.length + m.starred > 0))) { add(body, add(wrap, startBox(m, m.starts, !cards.length))); return null; }
    if (!nb.moving) { add(body, add(wrap, growBox(m, !cards.length))); return null; }
    var box = h('div', 'gr-nobi'), side = h('div', 'gr-nb-side'), chart = h('div', 'gr-nb-chart'), cv = h('canvas');
    var ready = nb.series.filter(function (e) { return e.v > 0; }).length >= 2, ni = nextMile(nb.total), miles = ni >= 0 && (!ready || nb.total < nb.top * LOW);
    add(side, h('span', '', tx('nbT', k)), h('b', 'gr-num' + (nb.total >= 10000 ? ' gr-vlong' : nb.total >= 1000 ? ' gr-long' : ''), comma(nb.total)));
    if (nb.today >= G.NOBI.todayMin && m.today.n > 0) side.appendChild(h('em', 'gr-num', tx('today', k) + ' +' + comma(nb.today)));
    side.appendChild(h('small', '', tx('nbNote', k)));
    if (miles) {
      var goal = h('div', 'gr-nb-goal');
      add(goal, h('b', '', tx('nbGoal', k, { g: comma(MILES[ni]), n: comma(MILES[ni] - nb.total) })), h('small', '', tx('nbGoalNote', k)));
    }
    add(body, add(wrap, add(box, side, add(chart, miles || ready ? cv : h('div', 'gr-nb-soon', tx('nbSoon', k)), goal))));
    return miles ? function () { drawMiles(cv, m); } : ready ? function () { drawNobi(cv, m); } : null;
  };

  // ---------------------------------------------------------------- うでだめし（タイムアタックの記録）
  // グラフは上ほど速い。はじめと最新の秒数をじかに書き、メダルの線には名前を付ける
  function drawDrill(cv, d, m) {
    var p = V.prep(cv), c = p.c, w = p.w, hh = p.h, u = V.unitPx(cv), hs = d.history, md = d.medalMs, k = m.kanji;
    if (!hs.length) return;
    var fs = Math.max(13, 15 * u), padL = 14 * u, padR = 58 * u, padT = 24 * u, padB = 12 * u, lo = 1e9, hi = 0;
    hs.forEach(function (x) { lo = Math.min(lo, x.ms); hi = Math.max(hi, x.ms); });
    if (md) { lo = Math.min(lo, md.gold); hi = Math.max(hi, Math.min(md.bronze, Math.max(hi, md.silver) * 1.15)); }
    var span = Math.max(hi - lo, 1000); lo -= span * 0.12; hi += span * 0.08;
    function X(j) { return hs.length === 1 ? (padL + w - padR) / 2 : padL + 10 * u + j / (hs.length - 1) * (w - padL - padR - 20 * u); }
    function Y(ms) { return padT + (ms - lo) / (hi - lo) * (hh - padT - padB); }      // 上ほど速い
    c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineCap = 'round';
    // メダルの線（点線）と、右はしのメダルの名前
    var names = tx('medal', k), lastY = -1e9;
    if (md) [['gold', '#e6a700', names[3]], ['silver', '#8f9bb3', names[2]], ['bronze', '#c9793c', names[1]]].forEach(function (q) {
      var y = Y(md[q[0]]);
      if (y < padT - 8 * u || y > hh - padB + 2) return;
      c.strokeStyle = q[1]; c.globalAlpha = 0.55; c.lineWidth = Math.max(1, 1.5 * u); c.setLineDash([5 * u, 4 * u]);
      c.beginPath(); c.moveTo(padL, Math.round(y) + 0.5); c.lineTo(w - padR + 4 * u, Math.round(y) + 0.5); c.stroke();
      c.setLineDash([]); c.globalAlpha = 1;
      if (y - lastY < fs * 1.05) return;                        // 線が近すぎるときは名前を重ねない
      lastY = y;
      c.font = fs + 'px ' + V.FONT; c.textAlign = 'left'; c.fillStyle = q[1]; c.fillText(q[2], w - padR + 10 * u, y);
    });
    c.strokeStyle = '#2f6fe4'; c.lineWidth = Math.max(2.5, 3 * u);
    if (hs.length > 1) { c.beginPath(); hs.forEach(function (x, j) { if (j) c.lineTo(X(j), Y(x.ms)); else c.moveTo(X(j), Y(x.ms)); }); c.stroke(); }
    hs.forEach(function (x, j) {
      var last = j === hs.length - 1, r = (last ? 6.5 : 4) * Math.max(0.9, u);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(X(j), Y(x.ms), r + 2, 0, 7); c.fill();
      c.fillStyle = '#2f6fe4'; c.beginPath(); c.arc(X(j), Y(x.ms), r, 0, 7); c.fill();
    });
    // 数字は、はじめの回と、いちばん新しい回だけ（白いふちどり）
    var f = hs[0], l = hs[hs.length - 1];
    function above(ms) { var y = Y(ms) - 15 * u; return y < 9 * u ? Y(ms) + 16 * u : y; }
    if (hs.length > 1) V.label(c, sec1(f.ms), X(0), above(f.ms), fs, '#70739a', 'left');
    V.label(c, sec1(l.ms), X(hs.length - 1), above(l.ms), Math.max(14, 17 * u), '#2b2f5a', hs.length > 1 ? 'right' : 'center');
  }

  PAGES.drill = function (body, m, ctx) {
    var k = m.kanji, list = h('div', 'gr-list kg-scroll'), grid = h('div', 'gr-dgrid'), rest = h('div', 'gr-dgrid'), draws = [];   // 記録のある種目と、まだの種目は高さがちがうので分ける
    var note = h('div', 'gr-drill-go');
    list.appendChild(add(note, h('p', 'gr-note', tx('drNote', k) + '　' + tx('drLine', k))));
    // 本番 10問（最後まで打ってから判定）の記録：速さでなく、一発で合った数
    var hon = m.honban, offH = null;
    if (hon) {
      var hc = add(h('div', 'gr-hon'), h('b', '', tx('meHon', k)), add(h('span', 'gr-hon-b'), h('small', '', tx('honBest', k)), h('strong', 'gr-num', hon.best + ' / ' + hon.of)), h('span', 'gr-hon-l')), hl = hc.lastChild, hg;
      hon.list.slice(-6).forEach(function (n) { hl.appendChild(h('i', 'gr-num' + (n >= hon.of * 0.9 ? ' gr-on' : ''), String(n))); });
      if (ctx.honban) { hg = h('button', 'kg-btn kg-btn-small gr-go', tx('toHonban', k)); hg.type = 'button'; hg.setAttribute('data-kg-act', 'honban-go'); offH = V.onTap(hg, function () { ctx.honban(hg); }); hc.appendChild(hg); }
      list.insertBefore(hc, note);
      ctx.cleanup = offH;
    }
    if (ctx.drill) {                                                  // 小5の自分のノートだけ：そのまま計りに行ける
      var go = h('button', 'kg-btn kg-btn-small gr-go', tx('toDrill', k)); go.type = 'button'; go.setAttribute('data-kg-act', 'drill-go');
      var off = V.onTap(go, function () { ctx.drill(go); });
      ctx.cleanup = function () { off(); if (offH) offH(); };
      note.appendChild(go);
    }
    var order = m.drills.slice().sort(function (a, b) { return (b.best ? 1 : 0) - (a.best ? 1 : 0); });
    order.forEach(function (d) {
      var card = h('div', 'gr-dr' + (d.best ? '' : ' gr-none')), a = h('div', 'gr-dr-a'), b = h('div', 'gr-dr-b');
      add(a, h('i', 'gr-medal ' + (d.medal ? 'gr-' + d.medal : 'gr-no')), h('b', '', KG.LauncherText.tidy(d.name, 5)));
      if (d.best) {
        a.appendChild(h('span', 'gr-dr-n', d.history.length + tx('times', k)));
        // 同じ種目どうしの比較なので、ちぢんだ秒数をそのまま言ってよい
        var gainMs = d.history.length > 1 ? d.history[0].ms - d.best : 0;
        add(b, add(h('strong', 'gr-num', sec1(d.best)), h('span', 'gr-unit', m.unit)), h('small', '', tx('drBest', k)),
          d.count ? h('small', '', tx('drPer', k) + ' ' + (d.best / d.count / 1000).toFixed(2) + m.unit) : null);
        var box = h('div', 'gr-dr-c'), cv = h('canvas');
        add(card, a, b, gainMs >= 300 ? h('div', 'gr-dr-g', tx('drGain', k, { s: sec1(gainMs) + m.unit })) : null, add(box, cv));
        draws.push(function () { drawDrill(cv, d, m); });
      } else {
        a.appendChild(h('span', 'gr-dr-n', tx('drNot', k)));
        card.appendChild(a);
      }
      (d.best ? grid : rest).appendChild(card);
    });
    add(list, grid.firstChild ? grid : null, rest.firstChild ? rest : null);
    // まだ計っていない種目があるとき：どこで計れるかを書く
    if (m.drillDone < m.drills.length) { list.appendChild(h('p', 'gr-note', tx('drWhere', k))); list.lastChild.style.margin = 'calc(var(--u)*10) 0 0'; }
    body.appendChild(list);
    return function () { draws.forEach(function (f) { f(); }); };
  };
})();
