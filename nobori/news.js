/*
 * ほしのぼり — 1プレイの結果で「なにを言うか」を決める（DOM に依存しない。Node からも require できる）。
 * うそを言わない：どれも、起きた事実か、記録にある数字だけ。言うことが無ければ null（お世辞で埋めない）。
 *
 * 第8版（docs/spec-final2.md 4.6）：結果は「もう1回」のための画面。はなれて見ても分かる いちばん大きい1つ（head）は、着いた空（か 全問正解・新記録）。
 * まちがえた式・計算の話を見出しにしない。計算の秒数は、結果には出さない（ノートと おうちの人ページへ）。
 *   head = 主役の1つ（いちばん大きく）。HEAD の順に、起きたことのうち いちばん上のもの
 *   mini = 計算について、本当にあったことを1つ（小さい1行。無ければ null）。MINI の順
 *   cmp  = 高さの下の小さい1行：自己ベストの数字だけ（下がっても、マイナスは書かない）。1割以内なら「あと ◯m！」
 *   goal = つぎの めあて 1つ（collect.js の cardGoal）
 *
 *   NB.News.close(save, learn, st, res, now, info)  → { head, mini, cmp, goal, grew }   1プレイの結果を保存するとき（frame.js の endPlay。控えも更新する）
 *      st = その回の数字（game.js の newStats）、res = NB.Meta.finish の戻り値 ＋ { alt }、
 *      info = { perfect, over（延長で さいこうを出した数。でなければ 0）, run（何回目か）, toku（とっくんの組。ふつうの回は null）, jiku, way（つぎの道）, flown（とんだ道）, tier（着いた空の段 0〜9） }
 *   head = { kind, … }：'perfect'（全問正解 n）'best'（新記録）'jiku'（じっくりの さいこう m）'toku'（とっくんの組 id）'arrive'（着いた空：way, z）
 *   mini = { kind, … }：'learned'（とっくんで おぼえた式 p:[…]）'over'（延長の さいこう n）'first'（学年相当より上の計算が はじめて解けた：name, p）'clear'（こくふく：text, n）'again'（前にまちがえた まったく同じ式が、今度は1回で：p, n）
 *          'kin'（同じ型が できた：p, of ＝ もとの式）'win'（きのうのベストを こえた m, far）'usualUp'（いつもの高さが のびた from, to）'up'（★が上がった：name, stars。小5だけ）'grew'（計算が速くなった：name。秒は言わない）
 *   cmp = { kind:'was'（新記録の回の、これまでの さいこう m）|'near'（さいこうまで あと m）|'nearDay'（きのうのベストまで あと m）|'best'（さいこう m）, … } | null
 *   grew = { q（計算の名前）, a（はじめの ms）, b（いまの ms）} | null   遊んだ記録に残す のび（成長ノートの「まえ → いま」）
 *
 * 「いま のばしている計算」（save.focus）：伸びしろのある計算（tune.js の FOCUS_ORDER）から、目安より遅いものを1つ選び、FOCUS_DAYS 日つづけて、日ごとの点を控える。
 *   画面には出さない（遊んだ記録の grew と、タイムアタックのさそいに使う）。秒数の物差しは成長ノートと同じ（ARCHITECTURE 13.1）：summary() の ms ＋ keyMs × tk を 0.1 秒に丸める。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KUKU = ['mul_6', 'mul_7', 'mul_8', 'mul_9'];          // 「6〜9のだん」（1つずつだと、1回に1問しか会わない段が多い）
  function T() { return NB.Tune; }
  function L() { return globalThis.KG.Learn; }
  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }

  function sec(sum, s, ms) { return Math.round((ms + sum.keyMs * (s.tk > 0 ? s.tk : 1.8)) / 100) * 100; }

  // ---------------------------------------------------------------- いま のばしている計算
  function table(sum) {
    var by = {}, n = 0, ms = 0, star = 9, bolt = 9, tg = 0, tk = 0;
    sum.skills.forEach(function (s) { by[s.id] = s; });
    KUKU.forEach(function (id) { var s = by[id], w; if (s && s.n > 0 && s.ms > 0) { w = Math.min(10, s.n); n += w; ms += s.ms * w; tg += s.targetMs * w; tk += s.tk * w; star = Math.min(star, s.stars); bolt = Math.min(bolt, s.bolt || 0); } });
    if (n > 0) by.kuku69 = { id: 'kuku69', n: n, ms: ms / n, targetMs: tg / n, tk: tk / n, stars: star, bolt: bolt, short: '' };
    return by;
  }
  function solved(st, id) { return (id === 'kuku69' ? KUKU : [id]).reduce(function (a, k) { return a + (st.skills[k] || 0); }, 0); }      // この回に きれいに解いた数

  function pickFocus(save, by, grade, not) {
    var best = null, bs = -1;
    (grade >= 4 ? T().FOCUS_ORDER.g5 : T().FOCUS_ORDER.g2).forEach(function (id, i) {
      var s = by[id], k, v;
      if (!s || !(s.ms > 0) || s.n < T().FOCUS_N || s.bolt >= 3 || not.indexOf(id) >= 0) return;
      k = s.ms / s.targetMs;                                 // 目安より どれだけ遅いか
      v = Math.min(2.2, k) + (s.ms >= 2500 && s.ms <= 9000 ? 0.3 : 0) + Math.min(20, s.n) / 60 - i * 0.07;      // 1.4 秒の計算は、速くなっても 0.1 秒しか動かない。先頭の、同じ式にくり返し会うもの（九九・平方数・3.14）ほど、のびが見えやすい
      if (v > bs) { bs = v; best = id; }
    });
    return best;
  }
  function daysFrom(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000) || 0; }

  // 控えを進めて、はじめの日より はやくなっていれば { id, was, ms }（どちらも 0.1 秒に丸めた値）
  function focusOf(save, sum, st, grade, day) {
    var by = table(sum), f = save.focus, id, s, v, was, t;
    if (f && (!by[f.id] || !(by[f.id].ms > 0))) f = null;
    if (f && (daysFrom(f.from, day) >= T().FOCUS_DAYS || (by[f.id].bolt >= 3 && daysFrom(f.from, day) >= T().FOCUS_MIN_DAYS))) {
      save.focusOld = [f.id].concat(save.focusOld || []).slice(0, 2);
      id = pickFocus(save, by, grade, save.focusOld);
      if (id) f = null;                                      // かわりがあるときだけ替える
    }
    if (!f) {
      id = id || pickFocus(save, by, grade, save.focusOld || []);
      f = id ? { id: id, from: day, pts: [], last: 0 } : null;
    }
    save.focus = f;
    if (!f || !solved(st, f.id)) return null;                // この回に1問も解いていない計算の話は、しない
    s = by[f.id];
    v = sec(sum, s, s.ms);
    // 日ごとの点 ＝ その日の回の平均（1回ごとの値は、出題の重さで ゆれる）
    t = f.pts.length ? f.pts[f.pts.length - 1] : null;
    if (t && t[0] === day) { t[2] = num(t[2], 1) + 1; t[1] = Math.round(t[1] + (v - t[1]) / t[2]); } else f.pts.push(t = [day, v, 1]);
    if (f.pts.length > 10) f.pts.splice(1, 1);               // はじめの点は、いつも残す
    f.last = v;
    was = Math.round(f.pts[0][1] / 100) * 100;
    return f.pts.length >= 2 && t[1] <= was * T().FOCUS_SLACK && was - v >= 100 ? { id: f.id, was: was, ms: v } : null;
  }

  // ---------------------------------------------------------------- 計算についての知らせ。控え（★の最高・計算ごとのいちばん速い値）は、言わなかったものも更新する
  function skillNews(save, sum, st, grade) {
    var tn = T(), hi = save.starHi, by = {}, ups = [], out = [], g, s;
    sum.skills.forEach(function (x) { by[x.id] = x; });
    st.ups.forEach(function (u) { if (u.stars > num(hi[u.id], 0) && by[u.id]) { ups.push(u); hi[u.id] = u.stars; } });
    sum.skills.forEach(function (x) { if (x.stars > num(hi[x.id], 0)) hi[x.id] = x.stars; });
    if (st.cleared > 0) out.push({ kind: 'clear', text: st.clearedText, p: st.clearedP || null, n: st.cleared });
    if (ups.length && grade >= 4) {                          // ★は ノートの印。小2のノートは絵日記なので、小2には言わない
      ups.sort(function (a, b2) { return b2.stars - a.stars || by[b2.id].targetMs - by[a.id].targetMs; });
      out.push({ kind: 'up', skill: ups[0].id, name: by[ups[0].id].short || by[ups[0].id].name, stars: ups[0].stars, n: ups.length });
    }
    if (st.grew && (s = by[st.grew.skill]) && s.baseMs > 0 && s.ms > 0 && s.ms < s.baseMs) {
      g = { before: sec(sum, s, s.baseMs), after: sec(sum, s, s.ms) };
      if (g.before - g.after >= (g.before < tn.GREW_FAST_MS ? g.before * tn.GREW_FAST_RATE : tn.GREW_MIN_MS)) out.push({ kind: 'grew', skill: s.id, name: s.short || s.name, before: g.before, after: g.after });
    }
    return out;
  }
  // いちばん重い1問を選ぶ
  function heaviest(list) { return list.slice().sort(function (a, b) { return b.w - a.w; })[0]; }

  // 見出し（第8版 4.6）：全問正解 → 新記録 → 着いた空。もらった・会えたは、その前の画面いっぱいの「もらった！」（present.js）が言う。
  // 計算の話（はじめて解けた・こんどは正解・同じ型…）は、本当にあったときだけ 小さい1行（mini）。まちがえた式を見出しにしない
  var HEAD = ['perfect', 'best', 'jiku', 'toku', 'arrive'], MINI = ['learned', 'over', 'first', 'clear', 'again', 'kin', 'win', 'usualUp', 'up', 'grew'];
  function first(list, order) { return list.filter(function (o) { return order.indexOf(o.kind) >= 0; }).sort(function (p, q) { return order.indexOf(p.kind) - order.indexOf(q.kind); })[0] || null; }
  function headOf(save, st, res, list, info) {
    var f = st.firsts || [], a = st.agains || [], kn = st.kins || [], x;
    if (info.toku) list.push({ kind: 'toku', id: info.toku.id, n: st.ok });
    else {
      if (info.perfect) list.push({ kind: 'perfect', n: st.n });
      if (res.newBest) list.push(res.jiku ? { kind: 'jiku', m: res.alt } : { kind: 'best' });
      list.push({ kind: 'arrive', way: info.flown || 'machi', z: info.tier || 0 });
    }
    if (info.toku && (st.learnt || []).length) list.push({ kind: 'learned', p: st.learnt });
    if (info.over > 0) list.push({ kind: 'over', n: info.over });
    if (res.usualUp) list.push({ kind: 'usualUp', from: res.usualUp.from, to: res.usualUp.to });
    if (res.day && res.day.fresh && !info.toku) list.push({ kind: 'win', m: res.alt - res.day.alt, far: res.day.far });
    if (f.length) { x = heaviest(f); list.push({ kind: 'first', skill: x.skill, name: x.name, p: x.p, n: f.length }); }
    if (a.length) { x = heaviest(a); list.push({ kind: 'again', p: x.p, n: a.length }); }
    if (kn.length) { x = heaviest(kn); list.push({ kind: 'kin', p: x.p, of: x.of, n: kn.length }); }
    return first(list, HEAD);
  }

  // 高さの下の1行：うそを言わない・大げさに言わない。小5は きのうのベストと自己ベストだけ
  function cmpOf(save, res, info) {
    var best = res.best || 0, near = Math.max(T().NEAR_M, best * T().NEAR_RATE), d;       // ■ 自己ベストの数字だけ。1割以内に近いときだけ「あと 60m！」（マイナスは書かない）
    if (info.toku || res.first || !(best > 0)) return null;
    if (res.newBest) return { kind: 'was', m: best, d: res.alt - best };      // d ＝ どれだけ のびたか（大きく言う）
    if (best - res.alt <= near) return { kind: 'near', m: best - res.alt + 1 };
    if (save.hi && !res.jiku && res.day && !res.day.win && res.day.alt - res.alt <= near) return { kind: 'nearDay', m: res.day.alt - res.alt + 1, far: res.day.far };
    d = res.alt - best;
    return { kind: 'best', m: best, d: d };
  }

  function close(save, learn, st, res, now, info) {
    var sum = null, out = { head: null, mini: null, cmp: null, goal: null, grew: null }, day = NB.Meta.dayKey(now), f, list;
    info = info || {};
    try { sum = L().summary(learn, now); } catch (e) { return out; }
    if (NB.Toku) NB.Toku.note(save, learn.grade, st.asks || {});
    f = focusOf(save, sum, st, learn.grade, day);
    list = skillNews(save, sum, st, learn.grade);
    if (info.toku) list = list.filter(function (o) { return !/^(up|grew)$/.test(o.kind) || info.toku.skills.indexOf(o.skill) >= 0; });      // とっくんでは、選んでいない計算の話をしない
    out.head = headOf(save, st, res, list, info);
    out.mini = first(list, info.toku ? ['learned', 'first', 'clear', 'again', 'kin', 'up'] : MINI);
    out.cmp = cmpOf(save, res, info);
    out.goal = NB.Collect.cardGoal(save, learn.grade, now, { alt: res.alt, tier: info.tier || 0, way: info.flown, next: info.way, toku: !!info.toku, jiku: !!info.jiku, own: st.own, copied: !!info.copied });
    // 遊んだ記録に残す のび
    var g = list.filter(function (o) { return o.kind === 'grew'; })[0];
    if (g) out.grew = { q: g.name, a: g.before, b: g.after };
    else if (f) out.grew = { q: nameById(sum, learn.grade, f.id), a: f.was, b: f.ms };
    return out;
  }
  function nameById(sum, grade, id) {
    var s = sum.skills.filter(function (x) { return x.id === id; })[0];
    return s ? s.short || s.name : NB.Text ? NB.Text.get(grade).focus69 : '6〜9のだん';
  }

  NB.News = { close: close, sec: sec, HEAD: HEAD, MINI: MINI };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.News;
})();
