/*
 * 「おうちの人へ」のページ（大人向け）。仕様は docs/spec-final3.md 5章・docs/spec-final2.md 5章・docs/spec-launcher.md の 1-4。
 *   KG.LauncherParent.open(root, { profile, toast, confirm, sfx, close(dirty) })
 * 中身：保存できないときの注意／この7日間のまとめ（子どもごと：答えを写している子なら その知らせ → 結論の1〜2文 → おうちでできること（紙で5問・声のかけ方）→ 数字4つ → 解き方（自分で／考え方を見て／写した）→ 弱点 → まちがえた式 →
 *       できるようになった計算・のびた計算・解いた計算 →「くわしい記録」。さいごに、このゲームで鍛えられるものの範囲）／
 *       設定（音量・テンキー・小2の先取り）／まちがえて ほかの人が遊んだとき（きょうの分を なかったことに する）／バックアップ（書き出し・読み込み・消去）／iPad での はじめかた／こまったとき。
 * 数字は KG.Growth.week()（今の実測をそのまま。子どもの画面のように「これまでの最高」にはしない）。
 * 押せるもの（data-kg-act）: back / detail-<id> / set-who-<id> / set-<項目>-<値> / undo-<id> / undo-back / export-copy / export-file / import-run / reset-<id> / audio-reset
 *
 * ここで決めたこと:
 * - 弱点は、子どものノートと同じ summary().weakSkills だけを使う（問題数つき）。「90%を切っている計算はありません」と言い切るのは、それが空で、
 *   8問以上といた計算が WELL 種類以上あるときだけ。足りないあいだは「まだ分かりません」。前は別の数え方で「つまずいている計算はありません」と言い、同じ子のノートに 75% の計算があった。
 * - 「おうちでできること」は、いちばんの弱点（無ければ、時間のかかっている計算）を、紙で5問。まちがえた式を先に入れ、のこりは同じ型の数字ちがい（KG.Learn.sample）。その日のうちは同じ5問。
 * - 小2の子の 秒・正答率・まちがえた式は、ここと「くわしい記録」（成長ノートを大人向けに開いたもの）にだけ出す。子どもの 絵にっきには出さない。
 * - 解いた数を「自分で解けた／考え方を見て解けた／答えを見て写した」に分ける（たすと解いた数に合う。前の版の日の、分けられない数は そのまま別に書く）。
 *   写したのが3割をこえたら、弱点の話より先に、それを言う：でたらめに押して答えを写した54問を「弱点は くり上がり（8問中0問）」と書くと、「うちの子は くり上がりが全然できない」と読みちがえる。
 *   割合は、この7日間か きょう（15問以上の日）の、高いほうで見る。
 * - きょうの分を なかったことに する：何が消えるかを数字で見せて、確かめてから。消した直後は、このページを閉じるまで「やっぱり、きょうの分を残す」で もどせる。土台は KG.Store.snapDay（ランチャーがゲームへ行く前に控える）・undoDay。
 * - 先取り（習っていない計算）は 切・入 の2つ。はじめは「切」。説明の「65」は KG.Learn.KUKU_KNOW、いまの数は 子どもの九九の表の「おぼえた」と同じ数。
 * - 「まだ出していない計算」（summary().untried）を、いつ出るか（理由）ごとに1行。出てきた計算の成績だけを並べると、「引き算の筆算は大丈夫なのか、ここからは分からない」。
 * - 「考え方を見て」は、ヒントか「もっと」を自分で押した問題と 1けた教わった問題（まちがえたあとに押したものも）。時間で出ただけなら「自分で」。数えるのは KG.Learn.report（asked）。
 * - 1文目：速くなった計算より遅くなった計算のほうが多い週は「横ばい」と書く（はかりのゆれで上に来た1つを「いちばんのびた」と言わない）。
 * - 記録を読み込んだ・消したあとは close(true) で閉じ、ランチャーに古い内容を捨てさせる。ともだちの学年は、ランチャーの「ともだち」を押したあとの画面で えらぶ。
 * 文言は launcher/text.js の parent.* 。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var doc = document;

  function h(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  var COPY = { share: 0.3, week: 10, today: 15 };                   // 「答えを待って写しています」：写した割合・数える最低の問題数（7日間／きょう）
  var WELL = 5;                                                     // 「弱点は ありません」と言い切ってよい、8問以上といた計算の種類の数
  // 式と答え（分数は上下に）。1つのかたまりにして、途中で行を折らない
  function eqEl(text, ans, cls) {
    var e = h('span', 'pr-eq' + (cls ? ' ' + cls : '')), V = KG.GrowthView;
    return V.solved(e, text, ans, function () { return h('b'); });
  }
  function rngOf(str) { var a = 2166136261, i; for (i = 0; i < str.length; i++) a = Math.imul(a ^ str.charCodeAt(i), 16777619) >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // 紙で5問：その計算で まちがえた式を2つまで → 同じ型の数字ちがい
  function paper(skill, wrongs, seed) {
    var out = [], have = {}, rng = rngOf(seed), i, p;
    function add1(text, ans) { if (text && ans && !have[text] && out.length < 5) { have[text] = 1; out.push({ text: text, ans: ans }); } }
    wrongs.filter(function (w) { return w.skill === skill && w.answer; }).slice(0, 2).forEach(function (w) { add1(w.text, w.answer); });
    for (i = 0; i < 40 && out.length < 5; i++) { try { p = KG.Learn.sample(skill, { rng: rng, lvl: i % 3 ? 1 : 0.6 }); } catch (e) { p = null; } if (p) add1(p.text, p.answer.text); }
    return out;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  function fill(s, vars) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; }); }
  function sec1(ms) { return (Math.round(ms / 100) / 10).toFixed(1); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function comma(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function nmOf(grade) { return function (name) { return KG.LauncherText.skill(name, grade); }; }      // 計算の名前（わかち書きの空白を取る。ノートと同じ名前）
  var nm = nmOf(5);

  // まだ出していない計算：いつ出るか（理由）ごとに1行。「次の回から出ます：長さ・重さ・かさの単位」（名前の中に「・」があるので、名前どうしは「、」で区切る）。多いときは1行に8つまで
  function untriedList(list, nm) {
    var T = KG.LauncherText.t, by = {}, keys = [], ul = h('ul', 'pr-un');
    list.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return (KG.Growth.isExam(b[0].id) ? 1 : 0) - (KG.Growth.isExam(a[0].id) ? 1 : 0) || a[1] - b[1]; })      // 小5は、受験の計算を先に
      .forEach(function (q) { var x = q[0]; if (!by[x.why]) { by[x.why] = []; keys.push(x.why); } by[x.why].push(nm(x.name)); });
    keys.sort(function (a, b) { return (/^次/.test(b) ? 1 : 0) - (/^次/.test(a) ? 1 : 0); });      // すぐ出るものから
    keys.forEach(function (k) {
      var a = by[k], li = h('li');
      add(li, h('b', '', k + '：'), doc.createTextNode(a.slice(0, 8).join('、') + (a.length > 8 ? fill(T('parent.wUntriedMore'), { n: a.length - 8 }) : '')));
      ul.appendChild(li);
    });
    return ul;
  }

  KG.LauncherParent = {
    open: function (root, api) {
      var P = KG.Platform, S = KG.Store, A = KG.Audio, TX = KG.LauncherText;
      var T = function (k) { return TX.t('parent.' + k); };
      var dirty = false, offs = [], who = api.profile ? api.profile.id : 'aoi', scrollTop = 0;
      var undo = null;                      // 直前に消した1人ぶんの控え { id, name, text }（このページを閉じるまで）

      function tap(el, fn, opts) { offs.push(P.onTap(el, fn, opts)); return el; }
      function btn(cls, actName, text) {
        var b = h('button', cls, text);
        b.type = 'button';
        b.setAttribute('data-kg-act', actName);
        return b;
      }
      function section(title) { var s = h('div', 'pr-sec'); s.appendChild(h('h2', '', title)); return s; }
      function seg(name, options, cur, onPick) {
        var box = h('div', 'pr-seg');
        options.forEach(function (o) {
          var b = btn(o.v === cur ? 'lc-on' : '', 'set-' + name + '-' + o.id, o.label);
          tap(b, function () {
            Array.prototype.forEach.call(box.children, function (c) { c.classList.toggle('lc-on', c === b); });
            onPick(o.v);
          });
          box.appendChild(b);
        });
        return box;
      }
      function row(label, control) { var r = h('div', 'pr-row'); return add(r, h('span', '', label), control); }

      // ---------------------------------------------------------- この7日間
      function kidBox(id) {
        var now = Date.now(), p = S.load(id), nm = nmOf(p.grade), w = (KG.LauncherGames.renew(p), KG.Growth.week(p, now)), box = h('div', 'pr-kid'), stats = h('div', 'pr-stats'), key = KG.Growth.util.dayKey(now);
        box.setAttribute('data-p', id);
        box.appendChild(h('b', '', p.name + '（小' + p.grade + '）'));
        function stat(label, val, unit) {
          var s = h('div', 'pr-stat'), b = h('b', '', val == null ? '-' : String(val));
          if (unit && val != null) b.appendChild(h('small', '', unit));
          stats.appendChild(add(s, h('span', '', label), b));
        }
        function doBox(list, name, say) {
          var d = h('div', 'pr-do'), eqs = h('p', 'pr-eqs'), ans = h('p', 'pr-ans', T('doPaperAns'));
          d.appendChild(h('h3', '', T('doT')));
          if (list.length) {
            add(d, h('p', '', fill(T('doPaper'), { a: name })));
            list.forEach(function (q, i) { eqs.appendChild(eqEl(q.text)); if (i) ans.appendChild(doc.createTextNode('、')); ans.appendChild(eqEl(q.ans)); });
            add(d, eqs, ans);
          }
          d.appendChild(h('p', '', say));
          return d;
        }
        if (!w.totals.n) { add(box, h('p', '', T('wNone')), doBox([], '', T('doSay').start)); return box; }
        // 答えを待って写しているなら、何よりも先に
        var pt = w.parts, td = w.today, share = function (x, min) { var n = x.n - x.old; return n >= min ? x.copy / n : 0; }, sw = share(pt, COPY.week), sd = share(td, COPY.today), copying = Math.max(sw, sd) >= COPY.share, src = sd > sw ? td : pt;
        if (copying) box.appendChild(h('p', 'pr-alert', fill(T('sCopy'), { span: T(src === td ? 'spanToday' : 'spanWeek'), n: src.n - src.old, c: src.copy })));
        // 結論の1〜2文：のびた所 → 弱点
        // のびた計算は、7日前の控えとくらべたもの → 無ければ はじめて安定して解けたときとくらべたもの（g.base）。ぜんたいでは速くなっていない週は「横ばい」と書く
        var gains = w.gains, g0 = w.pace.flat ? null : gains[0], sure = w.weak.filter(function (x) { return !x.few; }), few = w.weak.filter(function (x) { return x.few; }), bad = sure[0], bit = few.filter(function (x) { return x.miss >= 2; })[0];
        // 目安を1割もこえていない計算は「時間がかかっている」と言わない（「5.1秒。目安は 4.9秒」は、親が心配する差ではない）
        var late = w.slow.filter(function (x) { return (!g0 || x.name !== g0.name) && x.sec >= x.targetSec * 1.1; })[0], young = w.placing || w.totals.n < 60;
        var well = KG.Learn.summary(p.learn, now).skills.filter(function (x) { return x.recent && x.recent.n >= 8; }).length;      // 弱点かどうかを言えるだけ といた計算の種類
        // 写している間の正答率は、その計算が できないのか、考えずに押したのかを分けられない。「弱点は ◯◯（正答率0%）」と言い切らない
        if (copying) box.appendChild(h('p', 'pr-sum', T('sCopySum')));
        else box.appendChild(h('p', 'pr-sum', (young ? T('sFew')
          : w.pace.flat ? fill(T((w.pace.since ? 'sFlatBase' : 'sFlat') + (w.pace.up ? '' : '0')), { a: w.pace.up, b: w.pace.down })
            : g0 ? fill(T(g0.base ? 'sGainBase' : 'sGain'), { a: nm(g0.name), x: sec1(g0.before), y: sec1(g0.now) }) : T('sGainNone')) +
          (bad ? fill(T('sWeak'), { a: nm(bad.name), p: KG.Growth.util.rate(bad) }) : bit ? fill(T('sFewWeak'), { a: nm(bit.name), n: bit.n, m: bit.miss })
            : young ? '' : well < WELL ? T('wWeakYet') : late ? fill(T('sSlow'), { a: nm(late.name), s: sec1(late.sec), g: sec1(late.targetSec) }) : T('sFine'))));

        // おうちでできること
        var aim = bad || bit || few[0] || late || null, sk = aim ? KG.Learn.skill(aim.id) : null, say = T('doSay');
        var list = sk ? paper(aim.id, w.wrongs, id + key + aim.id) : [], fast = aim && aim.acc != null && KG.Learn.summary(p.learn, now).skills.some(function (x) { return x.id === aim.id && x.ms > 0 && x.ms <= x.targetMs * 0.8; });
        box.appendChild(doBox(list, aim ? nm(aim.name) : '', (!copying && !bad && !bit && !few.length && late ? T('doGood') : '') + (copying ? say.copy : !aim ? (young || well < WELL ? say.start : say.good) : aim.acc == null ? say.think : fast ? say.hasty : sk && sk.recall ? say.recall : say.think)));

        stat(T('wSolved'), w.n, T('wQ'));
        stat(T('wAcc'), w.acc, T('wPct'));
        stat(T('wDays'), w.days, T('wDay'));
        stat(w.exact ? T('wMin') : T('wMinEst'), w.minutes >= 0.5 ? Math.round(w.minutes) : w.n ? '1未満' : null, T('wMinUnit'));
        box.appendChild(stats);
        if (w.placing) box.appendChild(h('p', 'pr-small', T('wPlacing')));
        if (pt.n) partsOf(box, pt);

        // 弱点（計算の種類。悪い順に5つまで、あとは名前だけ）
        box.appendChild(h('h3', '', T('wWeakT')));
        if (copying && w.weak.length) box.appendChild(h('p', 'pr-small', T('wWeakCopy')));
        if (sure.length) {
          var ul = h('ul', 'pr-list');
          sure.slice(0, 5).forEach(function (x) { ul.appendChild(add(h('li'), h('span', '', nm(x.name)), h('small', '', fill(T('wWeakRow'), { n: x.n, ok: x.ok })), h('b', 'pr-low', KG.Growth.util.rate(x) + T('wPct')))); });
          box.appendChild(ul);
          if (sure.length > 5) box.appendChild(h('p', 'pr-small', T('wWeakMore') + sure.slice(5).map(function (x) { return nm(x.name) + ' ' + KG.Growth.util.rate(x) + T('wPct'); }).join('、')));
        }
        if (few.length) box.appendChild(h('p', '', T('wWeakFew') + few.slice(0, 5).map(function (x) { return nm(x.name) + fill(T('wWeakFewN'), { n: x.n, m: x.miss }); }).join('、')));
        if (!w.weak.length) {
          box.appendChild(h('p', '', well >= WELL ? fill(T('wWeakNone'), { n: well }) : T('wWeakYet')));
        }
        if (w.low.length) box.appendChild(h('p', '', T('wLow') + w.low.slice(0, 4).map(function (x) { return nm(x.name) + fill(T('wWeakFewN'), { n: x.n, m: x.miss }); }).join('、')));
        // 学年より上の計算は弱点と分ける（まだ習っていない計算の正答率なので、低くてふつう）
        if (w.ahead.length) box.appendChild(h('p', '', fill(T('wAhead'), { g: p.grade + 1 }) + '：' + w.ahead.map(function (x) { return nm(x.name) + fill(T('wAheadRow'), { n: x.n, ok: x.ok }); }).join('、')));

        // さいきん まちがえた式
        box.appendChild(h('h3', '', T('wWrong')));
        if (!w.wrongs.length) box.appendChild(h('p', '', T('wWrongNone')));
        else {
          var wr = h('p', 'pr-eqs');
          w.wrongs.slice(0, 8).forEach(function (x) { var e = eqEl(x.text, x.answer); if (x.fixed) e.appendChild(h('small', 'pr-fixed', T('wWrongFixed'))); wr.appendChild(e); });
          box.appendChild(wr);
        }
        // できるようになった計算：前は90%を切っていた・遅かったのに、この7日間で基準をこえたもの（ノートと同じ）
        var got = w.got.list.filter(function (g) { return KG.Growth.util.keyNum(key) - KG.Growth.util.keyNum(g.day) < 7; });
        if (got.length) {
          box.appendChild(h('h3', '', T('wGot')));
          var gu = h('ul', 'pr-list');
          got.slice(0, 4).forEach(function (g) { gu.appendChild(add(h('li'), h('span', '', nm(g.name)), h('b', '', g.by === 'speed' && g.wasMs && g.nowMs ? sec1(g.wasMs) + ' → ' + sec1(g.nowMs) + T('wSec') : g.was + ' → ' + g.now + T('wPct')))); });
          box.appendChild(gu);
          if (got.length > 4) box.appendChild(h('p', 'pr-small', T('wWeakMore') + got.slice(4).map(function (g) { return nm(g.name); }).join('、')));
        }
        // のびた計算：7日前の控えと いまを、同じ計算どうしでくらべる。控えに無い計算・まだ差の出ていない計算は「はじめ → いま」（行に「はじめ」と書く）
        box.appendChild(h('h3', '', T('wGains') + (w.gainDays > 0 ? '（' + fill(T('wGainsFrom'), { n: w.gainDays }) + '）' : '')));
        if (!gains.length) box.appendChild(h('p', '', T('wGainsNone')));
        else {
          var gl = h('ul', 'pr-list');
          gains.slice(0, 3).forEach(function (g) { gl.appendChild(add(h('li'), h('span', '', nm(g.name)), g.base ? h('small', '', T('wGainsSince')) : null, h('b', '', sec1(g.before) + ' → ' + sec1(g.now) + T('wSec')))); });
          box.appendChild(gl);
        }
        // 何をどれだけ解いたか（この7日間）。小5は、そのうち受験の計算がどれだけかを1文で
        var kinds = w.kinds.filter(function (x) { return x.n > 0; }), line = h('p', ''), ex = w.exam, all = w.kindsAll ? w.totals.n : w.n, rest = all;
        kinds.forEach(function (x) { rest -= x.n; });
        if (kinds.length && rest > 0) kinds.push({ id: 'rest', n: rest });       // 連鎖のつなぎの軽い計算など。たすと「解いた数」に合うように
        kinds.forEach(function (x, i) {
          if (i) line.appendChild(doc.createTextNode('、'));
          line.appendChild(h('span', 'pr-nb', T('kinds.' + x.id) + ' ' + comma(x.n) + T('wQ')));
        });
        if (kinds.length) {
          if (!w.kindsAll && w.totals.n > w.n) line.appendChild(h('span', 'pr-nb', fill(T('wKindsTail'), { n: comma(w.totals.n) })));
          add(box, h('h3', '', T(w.kindsAll ? 'wKindsAll' : 'wKinds')), line, p.grade >= 5 && ex > 0 && all > 0 ? h('p', '', fill(T('wExam'), { n: comma(ex), p: Math.round(ex / all * 100) })) : null);
        }
        // 小2：九九の表を1行で（子どもの表と同じ数え方。「おぼえた」＝すぐ言える）
        var tb = w.tables.filter(function (x) { return x.id === 'mul9'; })[0];
        if (p.grade < 5 && tb && tb.done > 0) {
          var lv = [0, 0, 0, 0, 0]; tb.rows.forEach(function (r) { r.forEach(function (c) { lv[c.level]++; }); });
          box.appendChild(h('p', '', fill(T('wKuku'), { n: lv[3] + lv[4], c: lv[2], p: lv[1], r: lv[0] })));
        }
        // まだ出していない計算：親は「出てきた計算」の成績だけを見て、足りていると読む
        if (w.untried.length && w.totals.n >= 20) add(box, h('h3', '', T('wUntried')), untriedList(w.untried, nm));
        if (p.grade >= 5) box.appendChild(h('p', 'pr-small', fill(T('wLevel'), { s: TX.t('level.' + KG.Learn.level(p.learn), 5) })));
        var more = btn('kg-btn kg-btn-sub kg-btn-small pr-detail', 'detail-' + id, fill(T('detail'), { n: p.name }));
        tap(more, function () { detail(id); });
        box.appendChild(more);
        return box;
      }

      // 解き方：3つに分けた棒と数（たすと「解いた数」）
      function partsOf(box, x) {
        var bar = h('div', 'pr-parts'), ul = h('ul', 'pr-list pr-legend'), self = x.first + x.fixed;
        box.appendChild(h('h3', '', T('wPartsT')));
        [['self', self, 'wSelf', x.fixed ? fill(T('wSelfNote'), { n: comma(x.fixed) }) : ''], ['hint', x.hint, 'wHint', ''], ['copy', x.copy, 'wCopy', '']].forEach(function (q) {
          var i = h('i', 'pr-c-' + q[0]);
          if (!q[1] && x.old) return;                                   // 分けられない数があるうちは「写した 0問」と言い切らない
          i.style.flexGrow = q[1];
          if (q[1]) bar.appendChild(i);
          ul.appendChild(add(h('li'), h('i', 'pr-c-' + q[0]), add(h('span', '', T(q[2])), q[3] ? h('small', '', q[3]) : null), h('b', '', comma(q[1]) + T('wQ'))));
        });
        add(box, bar, ul, h('p', 'pr-small', T('wAccNote')));
        if (x.old) box.appendChild(h('p', 'pr-small', fill(T('wOld'), { n: comma(x.old) })));
      }

      // くわしい記録：成長ノート（できた計算・弱点と直し・速さ・表・腕だめし・記録）を大人向けの言葉で
      function detail(id) {
        var old = root.querySelector('.pr-body'), box = h('div', 'pr-note');
        scrollTop = old ? old.scrollTop : 0;
        offs.forEach(function (f) { f(); });
        offs = [];
        root.textContent = '';
        root.appendChild(box);
        if (api.sfx.open) api.sfx.open();
        var p = S.load(id), note = KG.Growth.render(box, p, { adult: true, tab: 'skill', events: KG.LauncherDay.events(p), sound: function (k) { (api.sfx[k] || api.sfx.tap)(); }, onBack: function () { note.destroy(); render(); } });
      }

      // ---------------------------------------------------------- 設定
      function settingsBox() {
        var s = section(T('secSettings')), body = h('div');
        function draw() {
          body.textContent = '';
          var p = S.load(who), st = p.settings;
          function set(key, v, after) {
            st[key] = v;
            S.save(p);
            if (api.profile && api.profile.id === who) { try { A.setVolume({ sfx: st.sfx, bgm: st.bgm }); } catch (e) { /* 音が出なくても続行 */ } }
            if (after) after();
          }
          var vols = [0, 0.4, 0.7, 1], vl = T('vol');
          function volOpts() { return vols.map(function (v, i) { return { id: i, v: v, label: vl[i] }; }); }
          function near(x) { var b = 0; vols.forEach(function (v, i) { if (Math.abs(v - x) < Math.abs(vols[b] - x)) b = i; }); return vols[b]; }
          add(body,
            row(T('sfx'), seg('sfx', volOpts(), near(st.sfx), function (v) {
              set('sfx', v, function () { try { A.setVolume({ sfx: v }); A.hit({ kind: 'pop', power: 0.6, combo: 3 }); } catch (e) { /* 同上 */ } });
            })),
            row(T('bgm'), seg('bgm', volOpts(), near(st.bgm), function (v) {
              set('bgm', v, function () { try { A.setVolume({ bgm: v }); } catch (e) { /* 同上 */ } });
            })),
            row(T('layout'), seg('layout', [{ id: 'phone', v: 'phone', label: T('layoutPhone') }, { id: 'calc', v: 'calc', label: T('layoutCalc') }], st.padLayout, function (v) { set('padLayout', v); })),
            row(T('side'), seg('side', [{ id: 'right', v: 'right', label: T('sideRight') }, { id: 'left', v: 'left', label: T('sideLeft') }], st.padSide, function (v) { set('padSide', v); })));
          // 先取り（小2の系統だけ。3・4年の友だちには、ふつうの計算なので出さない）
          var sm = p.grade < 5 && p.learn && p.learn.band !== '34' ? KG.Learn.summary(p.learn, Date.now()) : null;
          if (sm && sm.ahead) {
            var av = T('aheadV');
            add(body, row(T('ahead'), seg('ahead', ['off', 'on'].map(function (v, i) { return { id: v, v: v, label: av[i] }; }), sm.ahead.mode === 'on' ? 'on' : 'off', function (v) { KG.Learn.setAhead(p.learn, v); S.save(p); tell(v); })), h('p', 'pr-small', fill(T('aheadNote'), { need: KG.Learn.KUKU_KNOW })));
            var tb = KG.Growth.model(p, Date.now(), {}).tables.filter(function (x) { return x.id === 'mul9'; })[0], live = h('p', 'pr-small'), tell = function (mode) { live.textContent = fill(T('aheadNow'), { n: tb ? tb.known : sm.ahead.known, s: T(mode === 'on' ? 'aheadOn' : 'aheadOff') }); };
            tell(sm.ahead.mode);
            body.appendChild(live);
          }
          if (who === 'guest') body.appendChild(h('p', 'pr-small', T('guestNote')));
        }
        var players = S.PLAYERS.map(function (pl) { return { id: pl.id, v: pl.id, label: KG.Away.nameOf(pl) }; });
        add(s, row(T('who'), seg('who', players, who, function (v) { who = v; draw(); })), body, h('p', '', T('settingsNote')));
        draw();
        return s;
      }

      // ---------------------------------------------------------- まちがえて ほかの人が遊んだとき（きょうの分を なかったことに する）
      var dayBack = null, dayMsg = '';                              // 直前に なかったことにした1人ぶんの控え { id, name, text }（このページを閉じるまで）
      // きょう何があったか → { t, runs, n, list } か null（きょうは遊んでいない・もどせない）
      function todayOf(id) {
        var u = S.canUndo(id), p, U = KG.Growth.util, key = U.dayKey(Date.now()), sm, runs, n, ev, t, L0 = T('undoL'), list, d;
        if (!u) return null;
        p = S.load(id); sm = KG.Learn.summary(p.learn, Date.now());
        // 控えより前に きょう遊んだ回（この しくみが入った日など）は、もどしても残る：控えのあとの回だけを数える
        ev = (p.sessions || []).filter(function (s) { return s && s.t > 0 && U.dayKey(s.t) === key; });
        runs = ev.filter(function (s) { return s.t >= u.at; });
        n = runs.length === ev.length ? sm.today.n : runs.reduce(function (a, s) { return a + (s.n | 0); }, 0);
        runs = runs.length;
        if (!n && !runs) return null;
        d = new Date(u.at); t = d.getHours() + ':' + p2(d.getMinutes());
        ev = (KG.LauncherGames.day(p, key) || { ev: [] }).ev;
        function cnt(k) { return ev.filter(function (x) { return x[0] === k; }).length; }
        list = [fill(L0.q, { n: comma(n), r: fill(T('undoRuns'), { n: runs }) })];
        if (cnt('kuni')) list.push(fill(L0.kuni, { n: cnt('kuni') }));
        if (cnt('chara') + cnt('nige')) list.push(fill(L0.mate, { n: cnt('chara') + cnt('nige') }));
        if (cnt('deco')) list.push(fill(L0.item, { n: cnt('deco') }));
        if (['zuba', 'nobori'].some(function (g) { return KG.Growth.gameRecord(p, g, Date.now()).isNew; })) list.push(L0.best);
        if (p.grade < 5 && KG.Diary.pages(p).some(function (e) { return e.d === key; })) list.push(L0.page);
        return { t: t, runs: runs, n: n, list: list };
      }
      function undoBox() {
        var s = section(T('undoT')), any = false;
        s.appendChild(h('p', '', T('undoNote')));
        ['aoi', 'yuki'].forEach(function (id) {
          var x = null, name = KG.Away.nameOf(S.player(id)), b;
          try { x = todayOf(id); } catch (e) { x = null; }
          if (!x) return;
          any = true;
          b = btn('kg-btn kg-btn-sub kg-btn-small pr-erase', 'undo-' + id, T('undoBtn'));
          tap(b, function () {
            api.confirm({ title: fill(T('undoAsk'), { name: name }), body: fill(T('undoAskBody'), { list: x.list.join('、'), t: x.t }), yes: T('undoDo'), no: T('cancel'), danger: true }).then(function (ok) {
              if (!ok) return;
              var keep = null, done = null;
              try { keep = JSON.parse(S.exportAll()).profiles[id] || null; } catch (e) { keep = null; }
              try { done = S.undoDay(id); } catch (e) { done = null; }
              if (!done) { dayMsg = T('undoFail'); api.sfx.ng(); render(); return; }
              dayBack = keep ? { id: id, name: name, text: JSON.stringify({ app: 'keisan-game', kind: 'backup', v: 1, profiles: (function () { var o = {}; o[id] = keep; return o; })() }) } : null;
              dayMsg = fill(T('undoDone'), { name: name });
              if (KG.LauncherAsk) KG.LauncherAsk.unsure();             // つぎにゲームへ入るとき、名前を確かめる
              dirty = true;
              api.sfx.ok();
              render();
            });
          });
          s.appendChild(add(h('div', 'pr-row pr-undo'), h('span', '', fill(T('undoRow'), { name: name, t: x.t, r: fill(T('undoRuns'), { n: x.runs }), n: comma(x.n) })), b));
        });
        if (!any && !dayMsg) s.appendChild(h('p', 'pr-small', T('undoNone')));
        if (dayMsg) {
          var row1 = add(h('div', 'pr-row'), h('div', 'pr-msg', dayMsg));
          if (dayBack) {
            var back = btn('kg-btn kg-btn-small', 'undo-back', T('undoBack'));
            tap(back, function () {
              var u = dayBack, r = S.importAll(u.text);
              if (!r.imported.length) { api.sfx.ng(); return; }
              dayBack = null; dayMsg = fill(T('undoBacked'), { name: u.name }); dirty = true;
              api.sfx.ok();
              render();
            });
            row1.appendChild(back);
          }
          s.appendChild(row1);
        }
        return s;
      }

      // ---------------------------------------------------------- バックアップ
      function backupBox() {
        var s = section(T('secBackup')), msg = h('div', 'pr-msg'), out = h('textarea'), inp = h('textarea');
        function say(text, ng) { msg.textContent = text; msg.className = 'pr-msg' + (ng ? ' pr-ng' : ''); }
        out.readOnly = true;
        out.className = 'kg-hidden';
        out.setAttribute('data-role', 'export');
        inp.placeholder = T('importPh');
        inp.setAttribute('data-role', 'import');
        inp.setAttribute('autocomplete', 'off');
        inp.setAttribute('autocapitalize', 'off');
        inp.setAttribute('spellcheck', 'false');

        // 書き出し（コピー・共有はユーザー操作の中でないと断られるので、指を離したときに動かす）
        var copy = btn('kg-btn kg-btn-small', 'export-copy', T('copy')), file = btn('kg-btn kg-btn-sub kg-btn-small', 'export-file', T('saveFile'));
        function showText(text) {
          out.value = text;
          out.classList.remove('kg-hidden');
          try { out.focus(); out.select(); out.setSelectionRange(0, text.length); } catch (e) { /* 選べなくても読める */ }
        }
        tap(copy, function () {
          var text = S.exportAll();
          function fallback() {
            showText(text);
            var ok = false;
            try { ok = doc.execCommand('copy'); } catch (e) { ok = false; }
            if (ok) { out.blur(); out.classList.add('kg-hidden'); say(T('copied')); } else say(T('copyFail'), true);
          }
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { say(T('copied')); }, fallback);
            else fallback();
          } catch (e) { fallback(); }
        }, { on: 'up' });
        tap(file, function () {
          var text = S.exportAll(), d = new Date();
          var name = 'hoshizora-keisan-' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '.json';
          function download() {
            try {
              var url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = h('a');
              a.href = url; a.download = name; a.style.display = 'none';
              doc.body.appendChild(a); a.click();
              setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 2000);
              say(T('saved'));
            } catch (e) { say(T('shareFail'), true); }
          }
          // iPad は共有シート（「ファイルに保存」）へ。使えなければふつうのダウンロード
          try {
            var f = typeof File === 'function' ? new File([text], name, { type: 'application/json' }) : null;
            if (f && navigator.canShare && navigator.canShare({ files: [f] })) {
              navigator.share({ files: [f], title: TX.t('app') }).then(function () { say(T('saved')); }, function (e) { if (!e || e.name !== 'AbortError') download(); });
              return;
            }
          } catch (e) { /* 下へ */ }
          download();
        }, { on: 'up' });

        // 読み込み
        var run = btn('kg-btn kg-btn-small', 'import-run', T('importBtn'));
        var pick = h('label', 'kg-btn kg-btn-sub kg-btn-small pr-file', T('chooseFile')), fin = h('input');
        fin.type = 'file';
        fin.accept = '.json,.txt,application/json,text/plain';
        pick.appendChild(fin);
        fin.addEventListener('change', function () {
          var f = fin.files && fin.files[0];
          if (!f) return;
          var rd = new FileReader();
          rd.onload = function () { inp.value = String(rd.result || ''); fin.value = ''; doImport(); };
          rd.readAsText(f);
        });
        function doImport() {
          var text = inp.value.trim();
          if (!text) { say(T('importEmpty'), true); return; }
          api.confirm({ title: T('importAsk'), body: T('importAskBody'), yes: T('importDo'), no: T('cancel') }).then(function (ok) {
            if (!ok) return;
            var r = S.importAll(text);
            if (!r.imported.length) { say(r.error || T('shareFail'), true); api.sfx.ng(); return; }
            dirty = true;
            api.sfx.ok();
            var names = r.imported.map(function (id) { return KG.Away.nameOf(S.player(id)); }).join('・');
            render(fill(T('importOk'), { who: names }) + (r.error ? '（' + r.error + '）' : ''));
          });
        }
        tap(run, doImport);

        // 消去
        function eraseBtn(id) {
          var name = KG.Away.nameOf(S.player(id)), b = btn('kg-btn kg-btn-sub kg-btn-small pr-erase', 'reset-' + id, id === 'guest' ? T('eraseGuest') : fill(T('eraseOne'), { name: name }));
          tap(b, function () {
            api.confirm({ title: fill(T('eraseAsk'), { name: name }), body: T('eraseAskBody'), yes: T('eraseDo'), no: T('cancel'), danger: true }).then(function (ok) {
              if (!ok) return;
              // 消す前の1人ぶんを控えておく（子どもが開いて消してしまっても、このページを閉じる前なら元にもどせる）
              var keep = null, had = 0;
              try { keep = JSON.parse(S.exportAll()).profiles[id] || null; } catch (e) { keep = null; }
              try { had = KG.Learn.summary(S.load(id).learn, Date.now()).totals.n; } catch (e) { had = 0; }
              var g = id === 'guest' ? S.load('guest').grade : undefined;
              S.reset(id, g ? { grade: g } : undefined);
              undo = keep && had > 0
                ? { id: id, name: name, text: JSON.stringify({ app: 'keisan-game', kind: 'backup', v: 1, profiles: (function () { var o = {}; o[id] = keep; return o; })() }) } : null;
              dirty = true;
              render(fill(T('erased'), { name: name }));
            });
          });
          return b;
        }
        // 「元にもどす」：直前に消した人の記録を、消す前の内容にもどす
        var undoBtn = null;
        if (undo) {
          undoBtn = btn('kg-btn kg-btn-small', 'erase-undo', fill(T('eraseUndo'), { name: undo.name }));
          tap(undoBtn, function () {
            var u = undo, r = S.importAll(u.text);
            if (!r.imported.length) { say(r.error || T('shareFail'), true); api.sfx.ng(); return; }
            undo = null;
            dirty = true;
            api.sfx.ok();
            render(fill(T('eraseUndone'), { name: u.name }));
          });
        }
        var r1 = h('div', 'pr-row'), r2 = h('div', 'pr-row'), r3 = h('div', 'pr-row');
        add(s, h('h3', '', T('exportT')), h('p', '', T('exportNote')), add(r1, copy, file), out,
          h('h3', '', T('importT')), h('p', '', T('importNote')), inp, add(r2, run, pick),
          h('h3', '', T('eraseT')), h('p', '', T('eraseNote')), add(r3, eraseBtn('guest'), eraseBtn('aoi'), eraseBtn('yuki')),
          add(h('div', 'pr-row'), msg, undoBtn));
        s._say = say;
        return s;
      }

      // ---------------------------------------------------------- iPad での はじめかた・こまったとき
      function startBox() {
        var s = section(T('secStart')), dl = h('dl', 'pr-steps');
        T('startBody').forEach(function (q) { add(dl, h('dt', '', q[0]), h('dd', '', q[1])); });
        return add(s, dl, h('p', 'pr-small', P.isStandalone() ? T('homeDone') : T('homeNot')));
      }
      function helpBox() {
        var s = section(T('secHelp')), msg = h('div', 'pr-msg'), fix = btn('kg-btn kg-btn-small', 'audio-reset', T('soundBtn'));
        tap(fix, function () {
          // タップの処理の中で作り直す（iOS はユーザー操作の中でしか音を始められない）
          try { A.reset(); A.unlock(); A.ui('ok'); } catch (e) { /* 次のタッチでまた試す */ }
          msg.textContent = T('soundDone');
        }, { on: 'up', sound: false });
        var ok = S.canSave(), sizes = S.PLAYERS.map(function (pl) { return KG.Away.nameOf(pl) + ' ' + Math.max(1, Math.round(S.sizeOf(S.load(pl.id)) / 1024)) + 'KB'; }).join(' ／ ');
        var ul = h('ul', 'pr-list');
        [[T('stSave'), ok ? T('stOk') : T('stNg')], [T('stPersist'), P.persisted == null ? T('stUnknown') : P.persisted ? T('stYes') : T('stNo')],
          [T('stStandalone'), P.isStandalone() ? T('homeDone') : T('homeNot')], [T('stSize'), sizes]].forEach(function (q) {
          ul.appendChild(add(h('li'), h('span', '', q[0]), h('b', '', q[1])));
        });
        ul.lastChild.firstChild.style.flex = 'none';
        return add(s, h('h3', '', T('soundT')), h('p', '', T('soundNote')), add(h('div', 'pr-row'), fix), msg,
          h('h3', '', T('gestureT')), h('p', '', T('gestureNote')), h('h3', '', T('status')), ul);
      }

      // ---------------------------------------------------------- 全体
      function render(message) {
        var old = root.querySelector('.pr-body');
        if (old) scrollTop = old.scrollTop;
        offs.forEach(function (f) { f(); });
        offs = [];
        root.textContent = '';
        var page = h('div', 'pr'), head = h('div', 'pr-head'), body = h('div', 'pr-body kg-scroll');
        var close = btn('kg-btn kg-btn-sub kg-btn-small', 'back', T('close'));
        tap(close, function () {
          api.sfx.back();
          offs.forEach(function (f) { f(); });
          offs = [];
          api.close(dirty);
        }, { sound: false });
        add(head, h('h1', '', T('title')), close);
        if (!S.canSave()) {
          var warn = h('div', 'pr-warn');
          body.appendChild(add(warn, h('b', '', T('warnSave')), h('span', '', T('warnSaveBody'))));
        }
        var week = section(T('secWeek')), cols = h('div', 'pr-cols');
        add(week, add(cols, kidBox('aoi'), kidBox('yuki')), h('p', '', T('wWhat') + T('weekNote')));
        week.lastChild.style.margin = '10px 0 0';
        var backup = backupBox();
        add(body, week, startBox(), settingsBox(), undoBox(), backup, helpBox(), h('div', 'pr-foot', T('version')));
        add(root, add(page, head, body));
        if (message) backup._say(message);
        body.scrollTop = scrollTop;
      }
      render();
    },
  };
})();
