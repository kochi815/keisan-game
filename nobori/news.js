/*
 * ほしのぼり — 1プレイの結果で「なにを言うか」を決める（DOM に依存しない。Node からも require できる）。
 * うそを言わない：どれも、起きた事実か、記録にある数字だけ。言うことが無ければ null（お世辞で埋めない）。
 *
 * プレイテスト3周目：文字のかたまりが 12〜21 こあり、いちばん大きい知らせ（じこベスト・なかま）が いちばん小さい字だった。
 * 結果で言うのは3つまで。上ほど大きい。同じことを2か所で言わない：
 *   head = 主役の1つ（高度のすぐ下に大きく）。上から順に、起きたことのうち いちばん大きいもの
 *   focus = この回に解いた計算の秒数を1行（とっくんを選んでいれば、その組）。この回に1問も出ていない計算の秒数は出さない
 *   near = 「あと少し」を1つ（次の1〜3回で届くものだけ。無ければ出さない）
 *
 *   NB.News.close(save, learn, st, res, now)  → { head, focus, near, grew }   1プレイの結果を保存するとき（frame.js の endPlay。控えも更新する）
 *      st = その回の数字（game.js の newStats）、res = NB.Meta.finish の戻り値 ＋ { alt }
 *   head = { kind, … }：'chara'（なかま id）＞ 'moon'（たびの行き先に着いた id）＞ 'best'（自己ベスト）＞ 'usualUp'（いつもの高さが のびた from, to）＞ 'medal'（段の相手に勝った）＞
 *          'clear'（こくふく）＞ 'up'（★）＞ 'perfect'（12 問以上を全問正解）＞ 'win'（相手に勝った）＞ 'low'・'grew'（計算が速くなった）＞ 'toku'（とっくんの組の正解数 ok）＞ 'faster'（はじめより速い計算の数が ふえた）＞ 'polish' ＞
 *          'nomiss' ＞ 'lose'（おしい負け）＞ 'miss'・'ok'・'fast'（前の回より良かった所）＞ 'usual'（大きくはなされた回：相手との差でなく、いつもの高さとくらべる）＞ 'solved'（正解した数。ほかに無いときだけ）| null
 *          skill（計算の話のとき、その id）。とっくんの回は、選んでいない計算の 'low'・'grew' を言わない（3.14 を選んだのに「2けたのひき算 自己最速」が いちばん大きく出ていた）
 *   focus = { id, name, mode:'now'（いまの秒数）|'up'（はじめより速い）|'best'（きょうの いちばんだけ）|'n'（正解数だけ）, ms, pts:[日ごとの ms…], was（はじめの日の値）, best, ok（きれいに解いた数）,
 *            toku（とっくんの組の id。無ければ null）, tokuOk（組の正解数） } | null
 *   near = { kind:'chara'|'lose'|'best'|'zone'|'zoo'|'con'|'tabi'|'gold', … } | null
 *   grew = { q（計算の名前）, a（はじめの ms）, b（いまの ms）} | null   画面に出した のび（遊んだ記録に残す。成長ノートの「同じ式の まえ → いま」）
 *
 * 「いま のばしている計算」（save.focus）の決まり（プレイテスト2周目）：
 *   ・伸びしろのある計算（tune.js の FOCUS_ORDER。もう覚えている 10までの計算・小5の九九とわり算は入れない）から、目安より遅いものを1つ選ぶ。
 *     縮んだものを選ぶことはしない（選ぶのは伸びる前）。
 *   ・FOCUS_DAYS 日、または ★3 になるまで（少なくとも FOCUS_MIN_DAYS 日）つづける。はじめの値は1度だけ決めて動かさない。点は1日に1つ。
 *   ・出題（flow.js の focus）も、この計算に毎回会うようにする。まだ選べない子（1日目）は、この回 いちばん多く解いた計算の秒数を出す。
 *   ・前より遅く見える回は、いまの値を出さずに「きょうの いちばん はやい1問」だけを言う（直近 12 問のまん中の値なので、重い式が続いただけで動く。
 *     続けて遊ぶほど 3.6 → 4.3 → 4.5 → 4.8 秒と、がんばりと逆に見えていた）。
 * 秒数の物差しは成長ノートと同じ（ARCHITECTURE 13.1）：summary() の ms ＋ keyMs × tk を 0.1 秒に丸める。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KUKU = ['mul_6', 'mul_7', 'mul_8', 'mul_9'];          // 「6〜9のだん」（1つずつだと、1回に1問しか会わない段が多い）
  function T() { return NB.Tune; }
  function L() { return globalThis.KG.Learn; }
  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }

  function sec(sum, s, ms) { return Math.round((ms + sum.keyMs * (s.tk > 0 ? s.tk : 1.8)) / 100) * 100; }

  function table(sum) {
    var by = {}, n = 0, ms = 0, star = 9, tg = 0, tk = 0;
    sum.skills.forEach(function (s) { by[s.id] = s; });
    KUKU.forEach(function (id) { var s = by[id], w; if (s && s.n > 0 && s.ms > 0) { w = Math.min(10, s.n); n += w; ms += s.ms * w; tg += s.targetMs * w; tk += s.tk * w; star = Math.min(star, s.stars); } });
    if (n > 0) by.kuku69 = { id: 'kuku69', n: n, ms: ms / n, targetMs: tg / n, tk: tk / n, stars: star, short: '' };
    return by;
  }
  function idsOf(id) { return id === 'kuku69' ? KUKU : [id]; }
  function fastest(st, id) { return Math.min.apply(null, idsOf(id).map(function (k) { return st.fast[k] || Infinity; })); }
  function solved(st, id) { return idsOf(id).reduce(function (a, k) { return a + (st.skills[k] || 0); }, 0); }      // この回に きれいに解いた数
  function nameOf(s) { return s.id === 'kuku69' ? null : s.short || s.name; }                                      // null ＝「6〜9のだん」（text.js の focus69）

  function pickFocus(save, by, grade, not) {
    var best = null, bs = -1;
    (grade >= 4 ? T().FOCUS_ORDER.g5 : T().FOCUS_ORDER.g2).forEach(function (id, i) {
      var s = by[id], k, v;
      if (!s || !(s.ms > 0) || s.n < T().FOCUS_N || s.stars >= 3 || not.indexOf(id) >= 0) return;
      k = s.ms / s.targetMs;                                 // 目安より どれだけ遅いか
      v = Math.min(2.2, k) + (s.ms >= 2500 && s.ms <= 9000 ? 0.3 : 0) + Math.min(20, s.n) / 60 - i * 0.07;      // 1.4 秒の計算は、速くなっても 0.1 秒しか動かない。先頭の、同じ式にくり返し会うもの（九九・平方数・3.14）ほど、のびが見えやすい
      if (v > bs) { bs = v; best = id; }
    });
    return best;
  }

  // まだ選べない（はじめの1〜2回）：この回に2問以上きれいに解いた中で、いちばん多かった計算。前の回と同じ計算があれば、それをつづける
  function firstFocus(save, sum, st, by) {
    var list = Object.keys(st.skills).filter(function (k) { return st.skills[k] >= 2 && by[k] && by[k].ms > 0; }), id, ms, prev;
    list.sort(function (a, c) { return (c === save.per) - (a === save.per) || st.skills[c] - st.skills[a]; });
    if (!list.length) return null;
    id = list[0];
    ms = sec(sum, by[id], by[id].ms);
    prev = id === save.per ? num(save.perMs, 0) : 0;
    save.per = id;
    save.perMs = ms;
    return { id: id, name: nameOf(by[id]), mode: prev > 0 && ms > prev ? 'n' : 'now', ms: ms, pts: [], was: null, best: null, ok: st.skills[id] };
  }

  function focusOf(save, sum, st, grade, day) {
    var by = table(sum), f = save.focus, id, s, v, b, up, slower, was, n;
    if (f && (!by[f.id] || !(by[f.id].ms > 0))) f = null;
    if (f && (daysFrom(f.from, day) >= T().FOCUS_DAYS || (by[f.id].stars >= 3 && daysFrom(f.from, day) >= T().FOCUS_MIN_DAYS))) {
      save.focusOld = [f.id].concat(save.focusOld || []).slice(0, 2);
      id = pickFocus(save, by, grade, save.focusOld);
      if (id) f = null;                                      // かわりがあるときだけ替える
    }
    if (!f) {
      id = id || pickFocus(save, by, grade, save.focusOld || []);
      f = id ? { id: id, from: day, pts: [], last: 0, tb: null } : null;
    }
    save.focus = f;
    if (!f) return firstFocus(save, sum, st, by);
    n = solved(st, f.id);
    if (!n) return null;                                     // この回に1問も解いていない計算の秒数は、言わない（きのうと同じ数字が ならぶだけ）
    s = by[f.id];
    v = sec(sum, s, s.ms);
    // 日ごとの点 ＝ その日の回の平均（1回ごとの値は、出題の重さで ゆれる）
    var t = f.pts.length ? f.pts[f.pts.length - 1] : null;
    if (t && t[0] === day) { t[2] = num(t[2], 1) + 1; t[1] = Math.round(t[1] + (v - t[1]) / t[2]); } else f.pts.push(t = [day, v, 1]);
    if (f.pts.length > 10) f.pts.splice(1, 1);               // はじめの点は、いつも残す
    b = fastest(st, f.id);
    if (isFinite(b)) { b = Math.round(b / 100) * 100; if (!f.tb || f.tb.d !== day || b < f.tb.ms) f.tb = { d: day, ms: b }; }
    was = Math.round(f.pts[0][1] / 100) * 100;
    up = f.pts.length >= 2 && t[1] <= was * T().FOCUS_SLACK && v <= was;       // はじめと くらべて、おそくなっていない
    slower = (f.last > 0 && v > f.last && !(up && was - v >= 100)) || (f.pts.length >= 2 && !up);
    f.last = v;
    b = f.tb && f.tb.d === day && f.tb.ms < v ? f.tb.ms : null;
    return { id: f.id, name: nameOf(s), mode: slower ? (b ? 'best' : 'n') : up ? 'up' : 'now', ms: v, pts: up && !slower ? f.pts.map(function (p) { return p[1]; }) : [],
      was: up && !slower && was - v >= 100 ? was : null, best: slower ? b : null, ok: n };
  }
  function daysFrom(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000) || 0; }

  // とっくんを選んでいる回：組の正解数と、その中で いちばん多く解いた計算の秒数（前に見せた値より 0.1 秒以上 速くなっていれば「まえ」も）
  function tokuOf(save, sum, st, grade, now) {
    var g = NB.Toku ? NB.Toku.current(save, grade, now) : null, by = {}, ok = 0, best = null, ms, was;
    if (!g) return null;
    sum.skills.forEach(function (s) { by[s.id] = s; });
    g.skills.forEach(function (id) {
      var n = st.skills[id] || 0;
      ok += n;
      if (n > 0 && by[id] && by[id].ms > 0 && (!best || n > st.skills[best])) best = id;
    });
    if (!best) return { id: null, name: null, mode: 'n', ms: null, pts: [], was: null, best: null, ok: ok, toku: g.id, tokuOk: ok };
    ms = sec(sum, by[best], by[best].ms);
    was = num(save.tokuMs[best], 0);
    save.tokuMs[best] = ms;
    return { id: best, name: g.skills.length > 1 ? nameOf(by[best]) : '', mode: was > 0 && ms > was ? 'n' : 'now', ms: ms, pts: [], was: was - ms >= 100 ? was : null, best: null, ok: st.skills[best], toku: g.id, tokuOk: ok };
  }

  // 計算についての知らせ（大きい順の一覧）。控え（★の最高・計算ごとのいちばん速い値・みがいた数の最高）は、言わなかったものも更新する。
  // shown = 秒数の行に出ている計算（同じ計算の「速くなった」を2行で言わない。はじめの値が2つ出て、数字が食いちがうこともあった）
  function skillNews(save, sum, st, shown) {
    var tn = T(), hi = save.starHi, low = save.low, by = {}, ups = [], out = [], best = null, g, s, fast = 0;
    sum.skills.forEach(function (x) { by[x.id] = x; if (x.baseMs > 0 && x.ms > 0 && x.ms <= x.baseMs * 0.9) fast++; });
    st.ups.forEach(function (u) { if (u.stars > num(hi[u.id], 0) && by[u.id]) { ups.push(u); hi[u.id] = u.stars; } });
    sum.skills.forEach(function (x) { if (x.stars > num(hi[x.id], 0)) hi[x.id] = x.stars; });
    Object.keys(st.skills).forEach(function (id) {
      var x = by[id], was = low[id];
      if (!x || !(x.ms > 0) || x.n < tn.LOW_N) return;
      if (was > 0 && st.skills[id] >= 2 && tn.LIGHT_SKILLS.indexOf(id) < 0 && was - x.ms >= tn.LOW_MIN_MS && x.ms <= was * (1 - tn.LOW_RATE) && (!best || x.ms / was < best.k)) best = { id: id, k: x.ms / was };
      if (!(was > 0) || x.ms < was) low[id] = Math.round(x.ms);
    });
    var pol = st.polished, polHi = num(save.polHi, 0);
    if (pol > polHi) save.polHi = pol;

    if (st.cleared > 0) out.push({ kind: 'clear', text: st.clearedText.replace(/ /g, ''), n: st.cleared });
    if (ups.length) {
      ups.sort(function (a, b2) { return b2.stars - a.stars || by[b2.id].targetMs - by[a.id].targetMs; });
      out.push({ kind: 'up', skill: ups[0].id, name: by[ups[0].id].short || by[ups[0].id].name, stars: ups[0].stars, n: ups.length });
    }
    if (st.grew && st.grew.skill !== shown && (s = by[st.grew.skill]) && s.baseMs > 0 && s.ms > 0 && s.ms < s.baseMs) {
      g = { before: sec(sum, s, s.baseMs), after: sec(sum, s, s.ms) };
      if (g.before - g.after >= (g.before < tn.GREW_FAST_MS ? g.before * tn.GREW_FAST_RATE : tn.GREW_MIN_MS)) out.push({ kind: 'grew', skill: s.id, name: s.short || s.name, before: g.before, after: g.after });
    }
    if (best) out.push({ kind: 'low', skill: best.id, name: by[best.id].short || by[best.id].name, ms: sec(sum, by[best.id], by[best.id].ms) });
    // はじめより 10% 以上はやくなった計算の数が、これまでの最高より ふえた（★は学年共通の速さなので、ゆっくりな子では2週目から止まる。のびは起きている）
    if (fast > num(save.fastHi, 0)) { if (fast >= 2 && num(save.fastHi, 0) > 0) out.push({ kind: 'faster', n: fast }); save.fastHi = fast; }
    if (pol >= 3 && pol > polHi && polHi > 0) out.push({ kind: 'polish', n: pol });
    return out;
  }

  var RANK = ['chara', 'moon', 'best', 'usualUp', 'medal', 'clear', 'up', 'perfect', 'win', 'low', 'grew', 'toku', 'faster', 'polish', 'nomiss', 'lose', 'miss', 'ok', 'fast', 'usual'];
  function headOf(save, st, res, list, group, tokuOk) {
    var c = res.collect || {}, gh = res.ghost, prev = save.prev, us = res.usual, far = !!gh && !gh.win && gh.diff > gh.alt * T().GHOST_FAR;
    if (group) {
      list = list.filter(function (o) { return !/^(low|grew)$/.test(o.kind) || group.skills.indexOf(o.skill) >= 0; });
      if (tokuOk >= T().TOKU_HEAD_MIN) list.push({ kind: 'toku', id: group.id, ok: tokuOk });
    }
    if (c.charas && c.charas.length) list.push({ kind: 'chara', id: c.charas[0] });
    if (c.moon) list.push({ kind: 'moon', id: NB.Collect.destOf(c.moon - 1).id });
    if (res.newBest) list.push({ kind: 'best' });
    if (res.usualUp) list.push({ kind: 'usualUp', from: res.usualUp.from, to: res.usualUp.to });
    if (gh && gh.win) list.push({ kind: res.medal ? 'medal' : 'win', name: gh.kind, far: gh.far, old: gh.old, m: gh.diff });
    if (st.miss === 0 && st.n >= 8) list.push({ kind: st.n >= T().PERFECT_N ? 'perfect' : 'nomiss', n: st.n });
    if (gh && !gh.win && !far) list.push({ kind: 'lose', name: gh.kind, far: gh.far, old: gh.old, m: gh.diff });
    // 前の回より良かった所（負けた回に、あれば事実として1つ）
    if (prev && gh && !gh.win) {
      if (prev.miss - st.miss >= 2) list.push({ kind: 'miss', a: prev.miss, b: st.miss });
      if (st.ok - prev.ok >= 3) list.push({ kind: 'ok', a: prev.ok, b: st.ok });
      if (st.S - prev.S >= 3) list.push({ kind: 'fast', a: prev.S, b: st.S });
    }
    // 相手から大きくはなされた回：「あと 446m」とは言わない。いつもの高さとくらべる。
    // いつもの高さにも遠い回（USUAL_FAR こえ）は、くらべない（「173m／いつもの 高さは 379m」が いちばん大きい字だと、しかられたように見える）
    if (far && us > 0 && save.recent.length >= T().USUAL_MIN && us - res.alt <= us * T().USUAL_FAR) list.push({ kind: 'usual', m: us, d: res.alt - us });
    save.prev = { ok: st.ok, miss: st.miss, S: st.S, n: st.n };
    list.sort(function (a, b) { return RANK.indexOf(a.kind) - RANK.indexOf(b.kind); });
    // なにも言うことが無い回（はじめての回・いつもより ずっと低い回）は、解いた数を言う
    return list[0] || (st.ok >= T().SOLVED_MIN ? { kind: 'solved', n: st.ok } : null);
  }

  // 「あと少し」1つ：近さの順でなく「次の1〜3回で届くか」で選ぶ。前の回と同じ種類は、続けて言わない（ほかにあるとき）。
  // 主役（head）が言ったことは、重ねて言わない。言うことが無ければ null
  function nearOf(save, grade, res, now, head) {
    var C = NB.Collect, day = NB.Meta.dayKey(now), gh = res.ghost, lost = !!gh && !gh.win, list = [], rew = C.nearReward(save, grade), k = null, i, z, con = save.con, us = NB.Meta.usual(save), hk = head ? head.kind : '';
    var alts = (save.today ? save.today.runs : []).slice(-5).map(function (r) { return r.alt; });
    if (rew.id && alts.length && rew.left <= Math.min.apply(null, alts)) { save.nearKind = 'chara'; return { kind: 'chara', id: rew.id }; }             // 次の1回で、まちがいなく届く
    if (lost && hk !== 'lose' && hk !== 'usual' && gh.diff <= gh.alt * T().GHOST_FAR) list.push({ kind: 'lose', name: gh.kind, far: gh.far, old: gh.old, m: gh.diff });
    var top = Math.max(res.best || 0, res.alt);
    if (!lost && !res.newBest && top > res.alt && top - res.alt + 1 <= top * 0.1) list.push({ kind: 'best', m: top - res.alt + 1 });
    z = res.nextZone;
    if (!lost && z && z.from > res.alt && z.from - res.alt <= res.alt * (save.zoneDays[z.id] ? 0.1 : 0.3)) list.push({ kind: 'zone', id: z.id, m: z.from - res.alt });
    // あした（つぎに遊んだ日に）いつもの空へ行けば、図鑑が1つふえる
    z = C.zooList(save).filter(function (e) { return !e.open && e.kind === 'days' && e.left === 1 && save.zoneDays[e.zone] && save.zoneDays[e.zone].d === day; })[0];
    if (z) list.push({ kind: 'zoo', id: z.id });
    if (us > 0 && rew.left <= us * T().TABI_NEAR) list.push({ kind: 'tabi', id: rew.id, dest: C.tabi(save, grade).dest, m: rew.left });
    if (con && con.k > 0 && NB.Stars.get(con.id)) { i = NB.Stars.get(con.id).pts.length - NB.Stars.lit(con).n; list.push({ kind: 'con', id: con.id, n: Math.max(1, i) }); }
    // 星座を ぜんぶ見つけたあと：銀の星座を金に
    else if (NB.Stars.count(save) >= NB.Stars.LIST.length && NB.Stars.golds(save) < NB.Stars.LIST.length) list.push({ kind: 'gold', n: NB.Stars.LIST.length - NB.Stars.golds(save), id: NB.Stars.next(save, now).id });
    for (i = 0; i < list.length; i++) if (list[i].kind !== save.nearKind || (list.length === 1 && list[i].kind !== 'zoo')) { k = list[i]; break; }
    save.nearKind = k ? k.kind : '';
    return k;
  }

  function close(save, learn, st, res, now) {
    var sum = null, out = { head: null, focus: null, near: null, grew: null }, day = NB.Meta.dayKey(now), f;
    try { sum = L().summary(learn, now); } catch (e) { return out; }
    if (NB.Toku) NB.Toku.note(save, learn.grade, st.asks || {});
    f = focusOf(save, sum, st, learn.grade, day);            // とっくんの回も、続けて見ている計算の点は控える
    out.focus = tokuOf(save, sum, st, learn.grade, now) || f;
    out.head = headOf(save, st, res, skillNews(save, sum, st, out.focus ? out.focus.id : null), NB.Toku ? NB.Toku.current(save, learn.grade, now) : null, out.focus && out.focus.toku ? out.focus.tokuOk : 0);
    // 主役が同じ計算の「いちばん はやい」を言った回は、秒数の行を消す（同じ数字が2つならぶ）
    if (out.head && out.head.kind === 'low' && out.focus && out.focus.id === out.head.skill && !out.focus.toku) out.focus = null;
    // 正解数だけの行（秒数を言えない回）は、少ない数なら出さない（23 問 解いたのに「九九 2問 正解」とだけ出ていた）。とっくんの回は、いつも出す
    if (out.focus && out.focus.mode === 'n' && !out.focus.toku && out.focus.ok < T().FOCUS_OK_MIN) out.focus = null;
    out.near = nearOf(save, learn.grade, res, now, out.head);
    // 遊んだ記録に残す のび：大きく見せたほうを
    if (out.head && out.head.kind === 'grew') out.grew = { q: out.head.name, a: out.head.before, b: out.head.after };
    else if (out.focus && out.focus.was > out.focus.ms) out.grew = { q: nameById(sum, learn.grade, out.focus.id), a: out.focus.was, b: out.focus.ms };
    return out;
  }
  function nameById(sum, grade, id) {
    var s = sum.skills.filter(function (x) { return x.id === id; })[0];
    return s ? s.short || s.name : NB.Text ? NB.Text.get(grade).focus69 : '6〜9のだん';
  }

  NB.News = { close: close, sec: sec };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.News;
})();
