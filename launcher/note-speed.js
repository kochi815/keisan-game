/*
 * せいちょうノートのページ：はやさ（はじめ → いま と のびポイント）／うでだめし。グラフは Canvas に自前で描く。
 * 数え方の決まりは shared/growth.js の冒頭（KG.Growth.NOBI）。
 *
 * はやさのページで決めたこと:
 * - いちばん上は「はやく なった けいさん ◯こ」と、のびた順に3つの「はじめ ◯びょう → いま ◯びょう（◯びょう ちぢんだ）」。
 *   みてみてカードが「はやく なった！」の日は、同じ計算を「いつも → きょう」で先頭に出す（2つのページで同じ話をする）。
 *   カードに のびポイントの「+◯」は書かない。書くと、足し算しても大きい数と合わない（数え方がちがうので合わなくて正しいが、
 *   子どもには計算まちがいに見える。3枚以下の日は、144 日中 144 日が合わなかった）。
 * - のびた計算が無いとき：遊びはじめて7日までは出さない（下の「スタートの はやさ」が話の中身になる）。
 *   それより長く続けている子には「はやさは おなじくらい。ふえたのは…」と、本当に増えた数（できるように なった もんだい など）を出す。
 *   続けている子に「つづけると でるよ」と言わない。
 * - 下は のびポイント（これまでの最高）と、日ごとの積み上がりの線。たての目もりは引きのばさない
 *   （m.nobi.top。はかりのゆれだけの子は下のほうで横ばい、のびている子は上まで届く）。
 *   のびポイントが まだ 0 のあいだ（はじめの4〜5日。変わらない子はもっと長い）は、0 点も空のグラフも出さずに「スタートの はやさ」
 *   ＝これから くらべる元の秒数を3つ出す。グラフは、0 より大きい控えが2つ そろってから。
 *   のびポイントが付いたあとでも、「はじめ → いま」の札が1枚も無い日（はじめの1週間の 3〜5%）は、上に「スタートの はやさ」を出す。
 * - のびポイントが目もりの 1/4 に届くまで（はじめの1〜2週間。速さの変わらない子は1か月以上）は、線でなく「ほしの みち」を出す：
 *   50・100・200… の節目に星がならび、通った星は金色、「つぎの 100てんまで あと 65」。目もりは引きのばさない決まりのままなので、
 *   線だと地面をはって見え、すぐ上の「はやく なった けいさん 4こ」と話が合わなかった（7日目で高さ3〜21%）。
 * - 「きょう +◯」は、ふえた日だけ出す。はじめの1週間は、はじめた日を左はしにして右へのびる形（これからの日は点線の丸）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var V = KG.GrowthView, PAGES = V.PAGES, G = KG.Growth;
  var h = V.h, add = V.add, tx = V.tx, arrow = V.arrow, withUnit = V.withUnit, sec1 = V.sec1, comma = V.comma, clamp = V.clamp;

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

  // 「はじめ → いま」のカード1枚。g = { name, before, now }（ms）。today のときは「いつも → きょう」
  // 単位は「いま」の数字にだけ付ける（「はじめ 5.1 → いま 4.2びょう」。カードの幅に収める）
  function gainCard(g, m, today) {
    var k = m.kanji, card = h('div', 'gr-gain' + (today ? ' gr-gain-today' : '')), ba = h('div', 'gr-ba' + (g.before >= 9950 || g.now >= 9950 ? ' gr-long' : ''));
    add(ba, h('small', '', tx(today ? 'usual' : 'from', k)), h('small', '', tx(today ? 'today' : 'now', k)),
      h('span', 'gr-num gr-was', sec1(g.before)), arrow(), withUnit(sec1(g.now), m.unit, 'gr-is'));
    // ちぢんだ秒数は、見えている2つの数の差（画面の上で引き算が合う）
    var by = (Math.round(g.before / 100) - Math.round(g.now / 100)) / 10;
    return add(card, h('b', g.name.length >= 8 ? 'gr-long' : '', g.name), today ? h('em', '', tx('gainToday', k)) : null, ba, h('u', 'gr-by', tx('gainBy', k, { s: by.toFixed(1) + m.unit })));
  }

  PAGES.speed = function (body, m) {
    var k = m.kanji, nb = m.nobi, c = m.mite, today = null, list = m.gains, starts = m.starts;
    if (!(m.totals.n > 0)) return V.emptyBox(body, tx('nbNone', k));
    var wrap = h('div', 'gr-fill gr-speed'), top = h('div', 'gr-gains'), head = h('div', 'gr-gains-h'), row = h('div', 'gr-gain-row');
    if (c.kind === 'speed') {
      today = { name: c.skill, before: parseFloat(c.before) * 1000, now: parseFloat(c.after) * 1000 };
      starts = starts.filter(function (g) { return g.id !== c.id; });
      list = list.filter(function (g) { return g.id !== c.id; }).slice(0, clamp(m.gainCount - 1, 0, 2));   // きょうの札とあわせて、見出しの「◯こ」より多く ならべない
    }
    if (today || list.length) {
      head.appendChild(h('span', '', tx('gainT', k)));
      if (m.gainCount > 0) add(head, h('b', 'gr-num', String(m.gainCount)), h('span', '', tx('ko', k)));
      if (m.gainCount > 3 && !m.gainMixed) head.appendChild(h('small', '', tx('gainTop', k)));
      if (today) row.appendChild(gainCard(today, m, true));
      list.forEach(function (g) { row.appendChild(gainCard(g, m)); });
    } else if (m.totals.days >= 7) {
      head.appendChild(h('span', '', tx('stayT', k)));
      [['stayCleared', m.cleared.length, m.cleared.length >= 300], ['stayStars', m.starred], ['stayNear', m.near.length], ['stayLit', m.lit.n]].filter(function (q) { return q[1] > 0; }).slice(0, 3)
        .forEach(function (q) { row.appendChild(add(h('div', 'gr-gain gr-stay'), h('b', '', tx(q[0], k)), withUnit(comma(q[1]) + (q[2] ? '+' : ''), tx('ko', k), 'gr-is'))); });
    }
    // のびポイントは もう あるのに、いま「はじめ → いま」に出せる計算が無い日（はじめの1週間）：点と空のグラフだけのページにしない
    if (!row.firstChild && nb.total > 0 && starts.length) {
      head.appendChild(h('span', '', tx('stT', k)));
      starts.forEach(function (g) { row.appendChild(add(h('div', 'gr-gain gr-stay'), h('b', g.name.length >= 8 ? 'gr-long' : '', g.name), withUnit(sec1(g.sec), m.unit, 'gr-is'))); });
    }
    if (row.firstChild) { if (row.childNodes.length === 1) row.className += ' gr-one'; wrap.appendChild(add(top, head, row)); wrap.className += ' gr-has-gains'; }

    if (!(nb.total > 0)) {
      // まだ のびポイントが無い：これから くらべる元を見せる
      var st = h('div', 'gr-start'), cards = h('div', 'gr-start-row');
      starts.forEach(function (g) {
        cards.appendChild(add(h('div', 'gr-start-c'), h('b', g.name.length >= 8 ? 'gr-long' : '', g.name), withUnit(sec1(g.sec), m.unit), h('em', '', tx('stHere', k))));
      });
      add(st, starts.length ? h('span', 'gr-start-h', tx('stT', k)) : null, starts.length ? cards : null, h('small', '', tx(starts.length ? 'stNote' : row.firstChild ? 'nbNote' : 'nbNone', k)));
      add(body, add(wrap, st));
      return null;
    }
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

  PAGES.drill = function (body, m) {
    var k = m.kanji, list = h('div', 'gr-list kg-scroll'), grid = h('div', 'gr-dgrid'), rest = h('div', 'gr-dgrid'), draws = [];   // 記録のある種目と、まだの種目は高さがちがうので分ける
    list.appendChild(h('p', 'gr-note', tx('drNote', k) + '　' + tx('drLine', k)));
    var order = m.drills.slice().sort(function (a, b) { return (b.best ? 1 : 0) - (a.best ? 1 : 0); });
    order.forEach(function (d) {
      var card = h('div', 'gr-dr' + (d.best ? '' : ' gr-none')), a = h('div', 'gr-dr-a'), b = h('div', 'gr-dr-b');
      add(a, h('i', 'gr-medal ' + (d.medal ? 'gr-' + d.medal : 'gr-no')), h('b', '', d.name));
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
