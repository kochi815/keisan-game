/*
 * ほしのぼり — 1プレイの結果で「なにを言うか」を決める（DOM に依存しない。Node からも require できる）。
 * うそを言わない：どれも、起きた事実か、記録にある数字だけ。言うことが無ければ null（お世辞で埋めない）。
 *
 *   NB.News.close(save, learn, st, res, now)  → { focus, line, near }   1プレイの結果を保存するとき（frame.js の endPlay。控えも更新する）
 *      st = その回の数字（game.js の newStats）、res = NB.Meta.finish の戻り値 ＋ { alt }
 *   focus = { id, name, ms, pts:[日ごとの ms…]・was（はじめの日の値）（点が2日ぶん たまって、はじめより遅くないときだけ）, best（きょうの いちばん はやい1問。前より遅く見える回だけ） }
 *   line  = 知らせ1つ { kind:'clear'|'up'|'grew'|'low'|'polish'|'nomiss'|'miss'|'ok'|'fast', … }（上から順に、いちばん大きい事実。無ければ null）
 *   near  = 次の回の楽しみ1つ { kind:'chara'|'opp'|'best'|'zone'|'zoo'|'con'|'next', … }
 *
 * 「いま のばしている計算」（focus）の決まり（プレイテスト2周目）：
 *   いちばん多く解いた計算を出していたので、速い子では「わり算 1.4秒」から動かず、ゆっくりな子では毎回ちがう計算になっていた。
 *   ・伸びしろのある計算（tune.js の FOCUS_ORDER。もう覚えている 10までの計算・小5の九九とわり算は入れない）から、目安より遅いものを1つ選ぶ。
 *     縮んだものを選ぶことはしない（選ぶのは伸びる前）。
 *   ・FOCUS_DAYS 日、または ★3 になるまで（少なくとも FOCUS_MIN_DAYS 日）つづける。はじめの値は1度だけ決めて動かさない。点は1日に1つ。
 *   ・出題（flow.js の focus）も、この計算に毎回会うようにする。まだ選べない子（1日目）は、この回 いちばん多く解いた計算の秒数を出す。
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

  function focusOf(save, sum, st, grade, day) {
    var by = table(sum), f = save.focus, id, s, v, list, b, slower;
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
    if (!f) {
      // まだ選べない（はじめの1〜2回）：この回に2問以上きれいに解いた中で、いちばん多かった計算。前の回と同じ計算があれば、それをつづける
      list = Object.keys(st.skills).filter(function (k) { return st.skills[k] >= 2 && by[k] && by[k].ms > 0; });
      list.sort(function (a, c) { return (c === save.per) - (a === save.per) || st.skills[c] - st.skills[a]; });
      if (!list.length) return null;
      save.per = list[0];
      return { id: list[0], name: by[list[0]].short || by[list[0]].name, ms: sec(sum, by[list[0]], by[list[0]].ms), pts: [], was: null, best: null };
    }
    s = by[f.id];
    v = sec(sum, s, s.ms);
    // 日ごとの点 ＝ その日の回の平均（1回ごとの値は、出題の重さで ゆれる）
    var t = f.pts.length ? f.pts[f.pts.length - 1] : null;
    if (t && t[0] === day) { t[2] = num(t[2], 1) + 1; t[1] = Math.round(t[1] + (v - t[1]) / t[2]); } else f.pts.push(t = [day, v, 1]);
    if (f.pts.length > 10) f.pts.splice(1, 1);               // はじめの点は、いつも残す
    b = fastest(st, f.id);
    if (isFinite(b)) { b = Math.round(b / 100) * 100; if (!f.tb || f.tb.d !== day || b < f.tb.ms) f.tb = { d: day, ms: b }; }
    var up = f.pts.length >= 2 && t[1] <= f.pts[0][1] * T().FOCUS_SLACK;       // はじめと くらべて、おそくなっていない
    slower = (f.last > 0 && v > f.last) || (f.pts.length >= 2 && !up);
    f.last = v;
    return { id: f.id, name: f.id === 'kuku69' ? null : s.short || s.name, ms: v, pts: up ? f.pts.map(function (p) { return p[1]; }) : [], was: up ? f.pts[0][1] : null,
      best: slower && f.tb && f.tb.d === day && f.tb.ms < v ? f.tb.ms : null };
  }
  function daysFrom(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000) || 0; }

  // 知らせ1つ。控え（★の最高・計算ごとのいちばん速い値・みがいた数の最高）は、言わなかったものも更新する
  function lineOf(save, sum, st, res) {
    var tn = T(), hi = save.starHi, low = save.low, by = {}, ups = [], out = null, best = null, prev = save.prev, g, s;
    sum.skills.forEach(function (x) { by[x.id] = x; });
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

    if (st.cleared > 0) out = { kind: 'clear', text: st.clearedText.replace(/ /g, ''), n: st.cleared };
    else if (ups.length) {
      ups.sort(function (a, b2) { return b2.stars - a.stars || by[b2.id].targetMs - by[a.id].targetMs; });
      out = { kind: 'up', name: by[ups[0].id].short || by[ups[0].id].name, stars: ups[0].stars, n: ups.length };
    } else if (st.grew && (s = by[st.grew.skill]) && s.baseMs > 0 && s.ms > 0 && s.ms < s.baseMs) {
      g = { before: sec(sum, s, s.baseMs), after: sec(sum, s, s.ms) };
      if (g.before - g.after >= (g.before < tn.GREW_FAST_MS ? g.before * tn.GREW_FAST_RATE : tn.GREW_MIN_MS)) out = { kind: 'grew', name: s.short || s.name, before: g.before, after: g.after };
    }
    if (!out && best) out = { kind: 'low', name: by[best.id].short || by[best.id].name, ms: sec(sum, by[best.id], by[best.id].ms) };
    if (!out && pol >= 3 && pol > polHi && polHi > 0) out = { kind: 'polish', n: pol };
    if (!out && st.miss === 0 && st.n >= 8) out = { kind: 'nomiss' };
    // 前の回より良かった所（負けた回にも、あれば事実として1つ）。良くならなかった回には言わない
    if (!out && prev && !(res.ghost && res.ghost.win)) {
      if (prev.miss - st.miss >= 2) out = { kind: 'miss', a: prev.miss, b: st.miss };
      else if (st.ok - prev.ok >= 3) out = { kind: 'ok', a: prev.ok, b: st.ok };
      else if (st.S - prev.S >= 3) out = { kind: 'fast', a: prev.S, b: st.S };
    }
    save.prev = { ok: st.ok, miss: st.miss, S: st.S, n: st.n };
    return out;
  }

  // 次の回の楽しみ1つ：近さの順でなく「次の1回で届くか」で選ぶ。前の回と同じ種類は、続けて言わない。
  // 負けた回は、すぐ上の行が「あと ◯m」と言っているので、足りない話を重ねない（じこベスト・次の空は言わない）
  function nearOf(save, grade, res, now) {
    var C = NB.Collect, day = NB.Meta.dayKey(now), lost = !!res.ghost && !res.ghost.win, list = [], rew = C.nearReward(save, grade), k, i, z, con = save.con;
    var alts = (save.today ? save.today.runs : []).slice(-5).map(function (r) { return r.alt; });
    if (rew.id && alts.length && rew.left <= Math.min.apply(null, alts)) return { kind: 'chara', id: rew.id };             // 次の1回で、まちがいなく届く
    // 続けて負けた：次の相手（さっきの じぶん）と、その子の いつもの高さを事実として並べる（「次は勝てそう」が、うそでなく数字で分かる）
    var opp = lost && save.streakL >= T().GHOST_LOSSES ? NB.Meta.opponent(save, now) : null, us = usual(save);
    if (opp && us > 0 && opp.alt <= us * 0.95) return { kind: 'opp', name: opp.kind, far: opp.far, old: opp.old, m: opp.alt, usual: us };
    var top = Math.max(res.best || 0, res.alt);
    if (!lost && !res.newBest && top > res.alt && top - res.alt + 1 <= top * 0.1) list.push({ kind: 'best', m: top - res.alt + 1 });
    z = res.nextZone;
    if (!lost && z && z.from > res.alt && z.from - res.alt <= res.alt * (save.zoneDays[z.id] ? 0.1 : 0.3)) list.push({ kind: 'zone', id: z.id, m: z.from - res.alt });
    // あした（つぎに遊んだ日に）いつもの空へ行けば、図鑑が1つふえる
    z = C.zooList(save).filter(function (e) { return !e.open && e.kind === 'days' && e.left === 1 && save.zoneDays[e.zone] && save.zoneDays[e.zone].d === day; })[0];
    if (z) list.push({ kind: 'zoo', id: z.id });
    if (con && con.k > 0 && NB.Stars.get(con.id)) { i = NB.Stars.get(con.id).pts.length - NB.Stars.lit(con).n; list.push({ kind: 'con', id: con.id, n: Math.max(1, i) }); }
    else list.push({ kind: 'next', id: NB.Stars.next(save, now).id });
    for (i = 0; i < list.length; i++) if (list[i].kind !== save.nearKind || list.length === 1) { k = list[i]; break; }
    save.nearKind = k.kind;
    return k;
  }

  // その子の いつもの高さ：直近10プレイのまん中（hist は基準高度が決まってから。はじめの数日は 2 回目からの控え。どちらも、いまの回が もう入っている）
  function usual(save) {
    var a = (save.hist && save.hist.length >= 4 ? save.hist : save.refSamples || []).slice().sort(function (x, y) { return x - y; });
    return a.length ? Math.round(a[a.length >> 1]) : 0;
  }

  function close(save, learn, st, res, now) {
    var sum = null, out = { focus: null, line: null, near: null }, day = NB.Meta.dayKey(now);
    try { sum = L().summary(learn, now); } catch (e) { return out; }
    out.focus = focusOf(save, sum, st, learn.grade, day);
    out.line = lineOf(save, sum, st, res);
    out.near = nearOf(save, learn.grade, res, now);
    return out;
  }

  NB.News = { close: close, sec: sec };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.News;
})();
