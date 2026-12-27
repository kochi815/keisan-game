/*
 * ホームに出す「その日のことば」を決める所（DOM を使わない。早回しの検査からも、そのまま呼べる）。画面に置くのは launcher.js、文言は text.js。
 *   KG.LauncherDay.facts(profile, recs, m, now, base) → { zuba: '…', nobori: '…' }（言うことがあるカードだけ）
 *       きょうのできごとの札。recs ＝ { ゲーム: KG.Growth.gameRecord() }、m ＝ KG.Growth.model()、base ＝ 朝の KG.LauncherGames.base()
 *   KG.LauncherDay.due(X, rv, playedToday, grade, said) → { text, done } | null   復習の札（X ＝ 'A' ズバッと | 'B' ほしのぼり、rv ＝ KG.Growth.model().review、
 *       said ＝ 同じカードのできごとの札が もう「とりかえした」と言っている）
 *   KG.LauncherDay.head(m, cards, now) → 名前の横の1行
 *   KG.LauncherDay.cardLine(card, kanji) → みてみてカードを1行で（良い知らせのカードだけ。それ以外は ''）
 *   KG.LauncherDay.isNear(rec)   「あと ◯で こえる！」を出すか        KG.LauncherDay.widthOf(text)   全角いくつぶんの幅か
 *
 * ここで決めたこと:
 * - できごとを出すのは、きょう遊んで、新記録も「あと ◯で こえる！」も出ないカードだけ（祝いの札は1枚に1つ）。言えることが無ければ出さない。
 * - ゲームごとのできごと（国・おうかん・なかま・相手に勝った・ずかん・ぜんぶ せいかい・メダル）を先に、無ければ学習の記録（KG.Growth.facts）から。
 *   学習の記録と、ほとんど毎回あるもの（見つけた星座）は、解いた数で始まりを回す（毎日「ほしが ついた」だけにならないように）。ノートのボタンに出ているカードと同じ種類の話・もう1枚のカードと同じ話は、あとまわし。
 * - 復習の人数は、ゲームの地図・待機画面と同じ数（peekBack）をそのまま出す。6 より多い日は「6人 いじょう」（ゲームと同じ。1回に出せる復習には上限がある）。
 *   「あと」と言うのは、その日いちばん少なくなったときだけ。きょう新しくまちがえて ふえた日は「つぎに もどってくる ◯人」。
 *   とり返した式もあるのに ふえた回（3日目からの 2〜13%。ゆっくりな子に多い）は「とりかえした！ つぎは ◯人」（倒したのに ふえただけ、に見せない）。
 *   6 より多い日は、何人とり返しても「6人 いじょう」のままなので、朝より へったか とり返した式があれば「とりかえした！ あと 6人 いじょう」と言う（数は書かない。軽い復習は一覧に無く、ゲームの結果の人数と合わない日がある）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var D = (KG.LauncherDay = {});
  var DUE_MAX = 6;
  var NEAR_BEST = 0.8;                   // 「あと ◯で こえる！」を出すのは、きょうの いちばんが自己ベストのこの割合以上のとき
  var MEDAL = { bronze: 1, silver: 2, gold: 3 };
  var IDS = ['zuba', 'nobori'];

  function comma(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function T(key, grade, vars) { return KG.LauncherText.t(key, grade, vars); }
  D.widthOf = function (text) { var n = 0, i; for (i = 0; i < text.length; i++) n += text.charCodeAt(i) > 0x2e7f ? 1 : 0.6; return n; };
  D.isNear = function (rec) { return rec.today >= rec.best * NEAR_BEST && rec.today < rec.best; };

  D.due = function (X, rv, playedToday, grade, said) {
    function amount(n) { return T((n > DUE_MAX ? 'dueMany' : 'dueN') + X, grade, { n: Math.min(n, DUE_MAX) }); }
    function out(key, n, done, q) { return { text: T(key + X, grade, { n: amount(n), q: q }), done: !!done }; }
    if (rv.back > 0) {
      if (rv.left && rv.back <= DUE_MAX) return out('dueLeft', rv.back);
      if (rv.back > DUE_MAX && (rv.left || rv.won.length)) return out(said ? 'dueNew' : 'dueStill', rv.back);
      if (rv.back !== rv.n ? !rv.left : playedToday) return out(rv.won.length && !said ? 'dueWon' : 'dueNew', rv.back);
      // 朝：だれが もどってくるか（かならず もどる式が分かるときだけ。ズバッとは にげ武将の名前、ほしのぼりは式）
      var q = rv.who ? (X === 'A' ? KG.LauncherGames.nigeName(rv.who, grade) : rv.who.text.replace(/\s+/g, '')) : '';
      if (!playedToday && q && D.widthOf(q) <= 6 && rv.back <= DUE_MAX) return rv.back === 1 ? out('dueWho1', 1, false, q) : out('dueWho', rv.back - 1, false, q);
      return out('due', rv.back);
    }
    if (rv.n > 0) return out(rv.next > 0 ? 'dueNext' : 'dueDone', rv.next, true);
    return rv.next > 0 && playedToday ? out('dueTom', rv.next, true) : null;
  };

  // そのカードで言えること（大事な順）
  function sayable(id, rec, profile, m, now, base) {
    var grade = profile.grade, X = id === 'nobori' ? 'B' : 'A';
    var out = [], turnBy = [];
    KG.LauncherGames.facts(id, profile, now, base).forEach(function (f) {
      (f.often ? turnBy : out).push({ id: f.k, text: T('fact.' + (f.k === 'beat' ? f.m + (f.far ? 'Far' : '') : f.k), grade, { s: f.s }) });
    });
    if (rec.perfect) out.push({ id: 'perfect', text: T('fact.perfect', grade, { n: rec.perfect }) });
    if (id === 'nobori' && m.news.medal) out.push({ id: 'medal', text: T('fact.medal', grade, { s: m.news.medal.name, m: T('note.medal', grade)[MEDAL[m.news.medal.medal]] }) });
    KG.Growth.facts(m).forEach(function (f) {
      turnBy.push({ id: f.k, text: T('fact.' + (f.k === 'won' ? 'won' + X : f.k === 'star' && f.n < 2 ? 'star1' : f.k), grade, { s: f.s, q: f.q && f.q.replace(/\s+/g, ''), n: f.n }) });
    });
    var turn = turnBy.length ? m.totals.n % turnBy.length : 0;
    return out.concat(turnBy.slice(turn), turnBy.slice(0, turn));
  }
  D.facts = function (profile, recs, m, now, base) {
    var out = {}, used = {};
    used[m.mite.kind] = 1;                                          // ノートのボタンに出ているカード
    IDS.slice().sort(function (a, b) { return recs[b].at - recs[a].at; }).forEach(function (id) {       // さいごに遊んだほうから選ぶ
      var r = recs[id], list, x;
      if (!r.at && !(id === 'nobori' && m.news.medal)) return;
      if (r.isNew || r.first || D.isNear(r)) return;
      list = sayable(id, r, profile, m, now, base);
      x = list.filter(function (f) { return !used[f.id]; })[0] || list.filter(function (f) { return used[f.id] !== 2; })[0];
      if (x) { used[x.id] = 2; out[id] = x.text; }
    });
    return out;
  };

  D.cardLine = function (card, kanji) {
    var k = kanji ? 5 : 2;
    if (!card || !KG.Growth.GOOD[card.kind]) return '';
    switch (card.kind) {
      case 'speed': return card.skill + ' ' + card.before + ' \u2192 ' + card.after + T('note.sec', k) + '！';
      case 'star': return T('note.lineStar', k, { s: card.skill, n: card.stars });
      case 'record': return T('note.' + (card.first ? 'chipFirst.' : 'chipRecord.') + card.game, k) + ' ' + T(card.game === 'nobori' ? 'bestB' : 'bestA', k, { n: comma(card.score) }) + '！';
      case 'medal': return card.skill + ' ' + (T('note.medal', k)[MEDAL[card.medal]] || '') + T('note.chipMedal', k) + '！';
      case 'lit': return T('note.lineLit', k, { n: card.lit }) + '！';
      default: return T('note.lineCleared', k, { s: card.text.replace(/\s+/g, '') });
    }
  };

  // きょうの数。まだなら、前に遊んだ日の良い知らせ（1週間まで）→ きのうの数 →「きょうも がんばろう」
  D.head = function (m, cards, now) {
    var U = KG.Growth.util, top = cards[0], ago = top ? U.keyNum(m.dayKey) - U.keyNum(top.d) : 99, s = '', g = m.grade;
    if (m.today.n > 0) return T('homeToday', g, { n: m.today.n });
    var yest = m.sm.days.filter(function (x) { return x.date === U.dayKey(now - 86400000) && x.n > 0; })[0];
    if (ago === 1 || (ago <= 7 && !yest)) s = D.cardLine(top, m.kanji);
    return s ? T(ago === 1 ? 'homeYestCard' : 'homeLastCard', g, { s: s }) : yest ? T('homeYest', g, { n: yest.n }) : T('homeFirst', g);
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = D;
})();
