/*
 * ホームに出す「その日のことば」を決める所（DOM を使わない。早回しの検査からも、そのまま呼べる）。画面に置くのは launcher.js、文言は text.js。
 *   KG.LauncherDay.home(profile, m, now, base, up) → { head, cards: { zuba: C, nobori: C } }   ホームの言葉のぜんぶ
 *       C ＝ { goal（めあての1行。まだ遊んでいなければ ''）, tabi（めあての進みの棒。KG.LauncherGames.next の tabi）, chips: [ { kind, text, val, star } … 多くても2つ ], isNew, best }
 *       kind … 'new' 新記録・はじめての記録／'near' あと ◯で しんきろく／'fact' きょうのできごと／'best' 自己ベスト／'none' はじめての ちょうせん／'due' 復習／'won' たおした・ぜんぶ終わった
 *       m ＝ KG.Growth.model()、base ＝ 朝の KG.LauncherGames.base()、up ＝ KG.Learn.upNext()（小5の「次の復習」。出したら、つぎの回の はじめの10問で かならず出る約束）
 *   KG.LauncherDay.events(profile) → function (now)   みてみてカードの題材になる、ゲームのできごと（KG.Growth.snapshot / model の opts.events にわたす）
 *   KG.LauncherDay.cardLine(card, kanji) → みてみてカードを1行で（良い知らせのカードだけ。それ以外は ''）
 *   KG.LauncherDay.widthOf(text)   全角いくつぶんの幅か
 *
 * ここで決めたこと:
 * - 小2のホームには、秒・計算の名前・まちがえた式を出さない（「○びょうって出るの、やだ」「てきの なまえまで べんきょうじゃん」）。学習の記録からの札は「九九を 3こ おぼえた！」だけ。
 *   朝の1行は、絵にっきの さいごの1まいから 本当にあったこと1つ（国・なかま・ずかん・星座）→ 無ければ「うさぎが まってるよ！」。
 * - 1枚のカードは「めあて1行 ＋ 札1つ」。ズバッとだけ、復習の札が もう1つ付く。前は9〜10この札と文（約113字）で、小2が ぜんぶ読むと30秒かかり、
 *   いちばん言いたい1つ（しんきろく・つぎの めあて）が うもれていた。札は 新記録 ＞ あと◯で しんきろく ＞ きょうのできごと ＞ 自己ベスト の順に1つだけ。
 *   「きのう ◯m」の札は無い（めあての「きのうの じぶん 262m」のすぐ下に「きのう 651m」と ちがう数が並ぶ朝が 10〜15% あった）。
 *   めあての行は、高さの話をしない（games.js）。高さの話は、この札だけがする。
 * - できごとを出すのは、きょう遊んで、新記録も「あと ◯で しんきろく」も出ないカードだけ。言えることが無ければ出さない。
 *   ゲームごとのできごと（国・おうかん・なかま・相手に勝った・ずかん・ぜんぶ せいかい・メダル）を先に、無ければ学習の記録（KG.Growth.facts）から。
 *   学習の記録と、ほとんど毎回あるもの（見つけた星座）は、解いた数で始まりを回す（毎日「ほしが ついた」だけにならないように）。もう1枚のカードと同じ話は しない（かわりに自己ベスト）。
 * - 復習の札は、ズバッとのカードだけに出す（ズバッとを遊んだことが無い子だけ、ほしのぼりに）。復習は2本のゲームで共通で、両方に同じ数が出ていた。
 *   小5は「次の復習 3/4−1/5」＝ KG.Learn.upNext の式を いつも そのまま（出した式は、つぎの回で かならず出る。前は 一覧の先頭を書いていて、2日223問で1度も出なかった）。
 *   小2には式を書かない：朝は「にげた てきが もどってくる！」、遊んだあとは「きょう 3人 たおした！」（ズバッとの結果の人数の合計）。のこりの人数は、どこにも書かない：
 *   2〜3週目は朝の半分が「6人 いじょう」で、毎日やっても宿題が へらないように見えた。はじめて遊んだ日は、小2には出さない（だれが もどってくるのか、まだ知らない）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var D = (KG.LauncherDay = {});
  var NEAR_BEST = 0.9;                   // 「あと ◯で しんきろく」を出すのは、きょうの いちばんが自己ベストまで1割以内のとき
  var MEDAL = { bronze: 1, silver: 2, gold: 3 };
  var IDS = ['zuba', 'nobori'];

  function comma(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function T(key, grade, vars) { return KG.LauncherText.t(key, grade, vars); }
  function nm(name, grade) { return grade >= 5 ? KG.LauncherText.skill(name, grade) : KG.LauncherText.tidy(name, grade); }
  function math(text) { return KG.LauncherText.math(text).replace(/\s+/g, ''); }
  D.widthOf = function (text) { var n = 0, i; for (i = 0; i < text.length; i++) n += text.charCodeAt(i) > 0x2e7f ? 1 : 0.6; return n; };
  function isNear(rec) { return rec.today >= rec.best * NEAR_BEST && rec.today < rec.best; }

  // 復習の札。won ＝ きょう ズバッとで たおした人数、played ＝ きょう そのゲームを遊んだ、up ＝ KG.Learn.upNext
  function due(X, m, played, won, up) {
    var rv = m.review, g = m.grade, q;
    if (m.kanji) {
      q = up ? math(up.text) : '';
      if (q && D.widthOf(q) <= 13) return { kind: 'due', text: T('dueNext' + X, g, { q: q }) };
      if (q) return { kind: 'due', text: T('due' + X, g) };
    }
    if (m.totals.days <= 1) return null;
    if (won > 0) return { kind: 'won', text: T(rv.back > 0 || won < 2 ? 'dueWonA' : 'dueAllA', g, { n: won }) };
    if (m.kanji) return null;
    if (!(rv.back > 0)) return rv.n > 0 ? { kind: 'won', text: T('dueDone' + X, g) } : null;
    return played ? null : { kind: 'due', text: T('due' + X, g) };
  }

  // そのカードで言えること（大事な順）
  function sayable(id, rec, profile, m, now, base) {
    var grade = profile.grade, X = id === 'nobori' ? 'B' : 'A';
    var out = [], turnBy = [];
    KG.LauncherGames.facts(id, profile, now, base).forEach(function (f) {
      (f.often ? turnBy : out).push({ id: f.k, text: T('fact.' + (f.k === 'beat' ? f.m + (f.far ? 'Far' : '') : f.k), grade, { s: f.s }) });
    });
    if (rec.perfect) out.push({ id: 'perfect', text: T('fact.perfect', grade, { n: rec.perfects }) });
    if (id === 'nobori' && m.news.medal) out.push({ id: 'medal', text: T('fact.medal', grade, { s: nm(m.news.medal.name, grade), m: T('note.medal', grade)[MEDAL[m.news.medal.medal]] }) });
    KG.Growth.facts(m).forEach(function (f) {
      if (!m.kanji && f.k !== 'lit') return;
      if (f.s && m.kanji && D.widthOf(nm(f.s, grade)) > 13) return;      // 長い名前の計算は、札に入りきらない（ノートで見られる）
      turnBy.push({ id: f.k, text: T('fact.' + (f.k === 'won' ? 'won' + X : f.k === 'star' && f.n < 2 ? 'star1' : f.k), grade, { s: f.s && nm(f.s, grade), q: f.q && math(f.q), n: f.n }) });
    });
    var turn = turnBy.length ? m.totals.n % turnBy.length : 0;
    return out.concat(turnBy.slice(turn), turnBy.slice(0, turn));
  }
  // カードごとに1つ。won ＝ 復習の札が もう「たおした」と言っている
  function facts(profile, recs, m, now, base, won) {
    var out = {}, used = {};
    if (won > 0) used.won = 1;
    IDS.slice().sort(function (a, b) { return recs[b].at - recs[a].at; }).forEach(function (id) {       // さいごに遊んだほうから選ぶ
      var r = recs[id], list, x;
      if (!r.at && !(id === 'nobori' && m.news.medal)) return;
      if (r.isNew || r.first || isNear(r)) return;
      list = sayable(id, r, profile, m, now, base);
      x = list.filter(function (f) { return !used[f.id]; })[0];
      if (x) { used[x.id] = 1; out[id] = x.text; }
    });
    return out;
  }

  D.home = function (profile, m, now, base, up) {
    var recs = {}, g = m.grade, Games = KG.LauncherGames, cards = {}, won = Games.won(profile, base), said;
    IDS.forEach(function (id) {
      recs[id] = KG.Growth.gameRecord(profile, id, now);
    });
    said = facts(profile, recs, m, now, base, won);
    function known(id) { return recs[id].any || recs[id].best > 0; }
    IDS.forEach(function (id) {
      var X = id === 'zuba' ? 'A' : 'B', r = recs[id], next = Games.next(id, profile, now), chips = [], d;
      function amount(n) { return T('best' + X, g, { n: comma(n) }); }
      if (r.isNew || r.first) chips.push({ kind: 'new', text: T(r.isNew ? 'bestNew' : 'bestFirst', g), val: amount(r.best), star: true });
      else if (r.best > 0 && isNear(r)) chips.push({ kind: 'near', text: T('near' + X, g, { n: comma(r.best - r.today + 1) }) });
      else if (said[id]) chips.push({ kind: 'fact', text: said[id], star: true });
      else if (r.best > 0) chips.push({ kind: 'best', text: T('best', g), val: amount(r.best) });
      else if (r.jiku > 0) chips.push({ kind: 'best', text: T('bestJiku', g), val: amount(r.jiku) });
      else if (m.totals.n > 0 && !r.any) chips.push({ kind: 'none', text: T('noBest', g) });          // もう1本を遊んだ子にだけ（まっさらの画面には足さない）
      if (known(id) && (X === 'A' || !known('zuba')) && (d = due(X, m, r.at > 0, X === 'A' ? won : 0, up))) chips.push(d);
      cards[id] = { goal: next.text, tabi: next.tabi, chips: chips, isNew: r.isNew, best: r.best };
    });
    return { head: head(m, (profile.games.growth || {}).cards || [], now, profile), cards: cards };
  };

  // ゲームのできごとを、みてみてカードの題材に（うれしい順。big ＝ めったに無い話）
  D.events = function (profile) {
    return function (now) {
      var out = [], recs = {}, list = [];
      IDS.forEach(function (id) {
        recs[id] = KG.Growth.gameRecord(profile, id, now);
        KG.LauncherGames.facts(id, profile, now, null).forEach(function (f) { list.push(f); });
      });
      list.forEach(function (f) {
        if (f.k === 'tsuyo' || f.k === 'kuni' || f.k === 'chara') out.push({ ev: f.k, s: f.s, big: true });
        else if (f.k === 'beat') { if (recs.nobori.today > 0) out.push({ ev: f.m + (f.far ? 'Far' : ''), s: comma(recs.nobori.today) }); }
        else if (f.s) out.push({ ev: f.k, s: f.s });                 // ずかん・星座
      });
      IDS.forEach(function (id) { if (recs[id].perfect) out.push({ ev: 'perfect', s: String(recs[id].perfect) }); });
      return out;
    };
  };

  D.cardLine = function (card, kanji) {
    var k = kanji ? 5 : 2;
    if (!card || !KG.Growth.GOOD[card.kind]) return '';
    switch (card.kind) {
      case 'grew': return math(card.text) + ' ' + card.before + ' \u2192 ' + card.after + T('note.sec', k) + '！';
      case 'speed': return nm(card.skill, k) + ' ' + card.before + ' \u2192 ' + card.after + T('note.sec', k) + '！';
      case 'star': return T('note.lineStar', k, { s: nm(card.skill, k), n: card.stars });
      case 'record': return T('note.' + (card.first ? 'chipFirst.' : 'chipRecord.') + card.game, k) + '！';       // 数は、ゲームのカードの札にある
      case 'medal': return T('fact.medal', k, { s: nm(card.skill, k), m: T('note.medal', k)[MEDAL[card.medal]] || '' });
      case 'lit': return T('note.lineLit', k, { n: card.lit }) + '！';
      case 'event': return T('fact.' + (card.ev === 'won' ? 'wonA' : card.ev), k, { s: card.s, q: math(card.s), n: card.s });
      default: return T('note.lineCleared', k, { s: math(card.text) });
    }
  };

  // 名前の横の1行。小5：きょうの数。まだなら、前に遊んだ日の良い知らせ（1週間まで）→ きのうの数。小2は数のかわりに、きのうのできごと →「うさぎが まってるよ！」
  function head(m, cards, now, profile) {
    var U = KG.Growth.util, top = cards[0], ago = top ? U.keyNum(m.dayKey) - U.keyNum(top.d) : 99, s = '', g = m.grade;
    if (!(m.totals.n > 0)) return '';                              // まっさらの画面には、絵と ▶ と説明の1行だけ
    if (!m.kanji) {
      if (m.today.n > 0) return '';                                  // 小2：きょうのことは、カードの札と 絵にっきが言う
      top = KG.Diary ? KG.Diary.pages(profile)[0] : null;
      ago = top ? U.keyNum(m.dayKey) - U.keyNum(top.d) : 99;
      s = ago >= 1 && ago <= 7 ? KG.Diary.news(top, g) : '';
      if (s) return T(ago === 1 ? 'homeYestCard' : 'homeLastCard', g, { s: s });
      s = KG.LauncherGames.charaName(profile);
      return s ? T('homeFirst', g, { c: s }) : T('homeFirst0', g);
    }
    if (m.today.n > 0) return T('homeToday', g, { n: m.today.n });
    var yest = m.sm.days.filter(function (x) { return x.date === U.dayKey(now - 86400000) && x.n > 0; })[0];
    if (ago === 1 || (ago <= 7 && !yest)) s = D.cardLine(top, m.kanji);
    return s ? T(ago === 1 ? 'homeYestCard' : 'homeLastCard', g, { s: s }) : yest ? T('homeYest', g, { n: yest.n }) : T('homeFirst', g);
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = D;
})();
