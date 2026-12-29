/*
 * ほしのぼり — 自分で選ぶ「とっくん」。DOM に依存しない（Node からも require できる）。
 * 待機・結果の画面の下のボタン（小5は、ランチャーのホームからも ?go=toku:pi）で、練習したい計算の組を1つ選ぶ。はじめは「おまかせ」。
 *
 * 決まり（仕上げの版。docs/spec-final.md 8.4）：
 *   ・選ぶと、つぎの1回が「とっくん」になる：時計なし・TOKU_N 問・1問目から選んだ計算（flow.js の focus）。答えるたびに空をのぼる。
 *     高さは たびに足すが、ベスト・相手・いつもの高さには入れない（meta.js の finishToku）
 *   ・組は tune.js の TOKU。小2は、会ったことのある計算の組だけ（TOKU_MIN_N 問）
 *   ・選んだものは、ゲームを閉じるまで続く。つぎに開いたら「おまかせ」（ふつうのフライト）
 *
 *   NB.Toku.list(save, learn, grade, now, sm)  → [{ id, skills, n（これまでに解いた数）, ago（何回ぶん やっていないか。Infinity＝控えが無い）, old（しばらく やっていない）}]
 *   NB.Toku.current(save, grade, now)          → null（おまかせ）| { id, skills }
 *   NB.Toku.pick(save, id, now)                id = null で おまかせ
 *   NB.Toku.note(save, grade, asks)            1プレイの終わりに：この回に出た組を控える（asks = { スキル: 解いた数 }）
 *   保存（games.nobori）：toku { id, d（選んだ日） }, tokuAt { 組: さいごに 2 問以上出た回（flights） }, tokuMs { スキル: 結果で見せた秒数 ms }
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  function T() { return NB.Tune; }
  // ★ 中身（どの計算か）は KG.Learn.TOKU が正（特訓の名前と、出るものを いつも合わせる）。ならび順は tune.js
  function groups(grade) {
    var L = globalThis.KG && globalThis.KG.Learn, by = L && L.TOKU ? (grade >= 4 ? L.TOKU.g5 : L.TOKU.g2) : null;
    return (grade >= 4 ? T().TOKU.g5 : T().TOKU.g2).map(function (g) { return { id: g.id, skills: by && by[g.id] ? by[g.id] : g.skills }; });
  }
  // DAN ＝ 一覧には並べない組（ランチャーの九九の表から ?go=toku:kuku7 で入る、その段だけの15問）
  function find(grade, id) {
    var m = /^kuku([2-9])$/.exec(id);
    if (m && grade < 4) return { id: id, skills: ['mul_' + m[1]] };
    return groups(grade).filter(function (g) { return g.id === id; })[0] || null;
  }

  function list(save, learn, grade, now, sm) {
    if (!(NB.Meta.runs(save) >= (grade >= 4 ? T().DOCK_AT_G5 : T().DOCK_AT).toku)) return [];
    var by = {}, f = save.flights || 0;
    try { sm = sm || globalThis.KG.Learn.summary(learn, now); } catch (e) { return []; }
    sm.skills.forEach(function (s) { by[s.id] = s; });
    var out = groups(grade).map(function (g, i) {
      var n = g.skills.reduce(function (a, id) { return a + (by[id] ? by[id].n : 0); }, 0), at = save.tokuAt[g.id];
      return { id: g.id, skills: g.skills, n: n, ago: at != null ? f - at : Infinity, i: i, old: false };
    }).filter(function (g) { return g.n >= (grade >= 4 ? T().TOKU_MIN_N.g5 : T().TOKU_MIN_N.g2); });
    // しばらく やっていない組（TOKU_OLD 回ぶん より前）を先頭に。ほかは決まった順（毎回ならびが替わると、位置で覚えられない）
    out.forEach(function (g) { g.old = isFinite(g.ago) && g.ago >= T().TOKU_OLD; });
    return out.sort(function (a, b) { return (b.old - a.old) || (a.old ? b.ago - a.ago : 0) || a.i - b.i; });
  }
  function current(save, grade, now) {
    var t = save.toku;
    return t && t.d === NB.Meta.dayKey(now) ? find(grade, t.id) : null;
  }
  function pick(save, id, now) { save.toku = id ? { id: id, d: NB.Meta.dayKey(now) } : null; }
  function note(save, grade, asks) {
    groups(grade).forEach(function (g) {
      var n = g.skills.reduce(function (a, id) { return a + (asks[id] || 0); }, 0);
      if (n >= 2) save.tokuAt[g.id] = save.flights || 0;
      else if (save.tokuAt[g.id] == null && n > 0) save.tokuAt[g.id] = save.flights || 0;
    });
  }
  function repair(g) {
    if (!g.toku || typeof g.toku !== 'object' || typeof g.toku.id !== 'string' || typeof g.toku.d !== 'string') g.toku = null;
    ['tokuAt', 'tokuMs'].forEach(function (k) { if (!g[k] || typeof g[k] !== 'object' || Array.isArray(g[k])) g[k] = {}; });
  }

  NB.Toku = { list: list, current: current, pick: pick, note: note, find: find, repair: repair };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Toku;
})();
