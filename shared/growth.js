/*
 * KG.Growth — 「せいちょうノート」の中身（集計）。仕様は docs/spec-launcher.md の 1-3 と ARCHITECTURE 12.6・13.1。
 * ここは DOM を使わない（Node でも動く）。画面は launcher/note.js・note-pages.js・note-speed.js・note.css
 * （KG.Growth.render）。ゲームから開くときは、このファイルに続けてその4つと launcher/text.js を読み込む。
 *
 *   KG.Growth.snapshot(profile, now, opts)  1日ぶんの控えを取る（のびポイントの積み上がり・おうちの人ページの「7日前 → いま」・
 *       星の「これまでの最高」・おぼえた ます・みてみてカードのアルバム）。
 *       変わったら true。保存は呼んだ側（KG.Store.saveSoon）。ランチャーがホームを開くたびに呼ぶ
 *   KG.Growth.model(profile, now, opts)     画面に出す中身。profile は書きかえない
 *       opts.events(now) → その日にゲームであったこと [{ ev, s, big }]（国をとった・相手に勝った・見つけた星座 など。うれしい順。launcher/day.js の events）。
 *       省くと、みてみてカードは学習の記録だけから選ぶ
 *       .grew ＝ 同じ式の「まえ → いま」 { q（式か、計算の名前）, a, b（ms。画面に出す秒数そのまま）, d（日）, today, skill（計算の名前のとき、その id）} | null。
 *       ゲームが結果の画面で言ったものを、遊んだ記録（sessions[].grew）から読む。無い保存では null
 *       .exam ＝ 受験の計算（小5だけ。無ければ null）{ n, kinds, rows: [{ id: 'tsubun'|'yaku'|'fmul'|'mix'|'inv'|'decdiv'|'pct'|'ratio'|'pi'|'trick', n, name, now, before（はっきり速くなっていれば） }] }。
 *                 数えるのは 通分（1/2+1/4 のような かんたんなもの・1をこえる分数・帯分数も）・約分・分数の×÷・小数と分数・逆算・小数のわり算・割合・比・3.14・くふう だけ（□の九九・25×2 のような整数だけの かけ算は 入れない）
 *       .fast ＝ ホームの一言に出す、いちばん ちぢんだ計算（受験の計算を先に。九九などの基礎は出さない）{ id, name, full, before, now（ms） } | null
 *       .untried ＝ 学年の計算で、まだ1度も出していないもの [{ id, name, why }]（KG.Learn.summary().untried）、.level ＝ 自分で選んだ むずかしさ 'auto'|'hard'|'exam'
 *       .tables[] ＝ { id, can（できた ます。これまでの最高）, known（おぼえた ます。同じ）, gold, done, total, rows | items（.level 0〜4）… }
 *       .review ＝ きょうの復習 { back（つぎに遊んだら もどってくる数）, n（朝の数）,
 *       light（にがての一覧に出ない「1回まちがえて すぐ直した・まよった」軽い復習の数）, who（かならず もどってくる式の1つ。無ければ null）, won（きょう とり返した式）}
 *       .mastered ＝ できる計算（★1つ以上＝正答率90%以上に なったことのある計算の種類）{ n, seen（会ったことのある種類）, gold（★3の数）, bolts（⚡の付いた数） }
 *       .got ＝ できるようになった計算（前は だめだったのに 基準を こえたもの だけ。summary().gained）{ list: [{ id, name, by: 'acc'|'speed', was（%）| wasMs, now（%）, nowMs, day }], today, week（きょうと前の6日）, known（はじめから できていた計算の数） }
 *       .parts ＝ { today, week }（summary() の 一発・自分で直した・考え方を見て・写した）、.streak1 ＝ これまでの { first, fixed }（日ごとの記録のある分の合計）
 *       .weakSkills ＝ 計算の種類ごとの弱点（summary().weakSkills から、先取りと、小5の基礎（九九など。ふつうの回には出ない）を のぞいたもの。ノートも おうちの人ページも これだけを見る）、
 *       .low ＝ のぞいた基礎のほう、.ahead ＝ 先取り中の計算 [{ id, name, short, n, ok }]
 *       .wrongs ＝ まちがえた式の一覧 [{ key, text, answer, skill, d（さいごに まちがえた日。分からなければ ''）, fixed（直していれば true）, fd（直した日 | ''）, n（まちがえた回数） }]。
 *                 まだのもの → 直したもの。直しても消さない。もとは games.growth.miss（2本のゲームで launcher/away.js が控える）と、復習の一覧・こくふくの一覧
 *   KG.Growth.week(profile, now)      おうちの人ページ用の「この7日間」（今の実測をそのまま）と、弱点（weak ＝ weakSkills から先取りをのぞいたもの）・先取り中の計算（ahead）・
 *       何をどれだけ といたか（kinds）・ぜんたいでは速くなったか（pace）
 *   KG.Growth.wayOf(profile)          ほしのぼりの いつもの遊び方 'clock' | 'calm'（時計なし。games.nobori.lastWay。無ければ さいごの回から）
 *   KG.Growth.gameRecord(profile, id, now, way)  ゲーム1本の記録（id = 'zuba' | 'nobori'。way 'calm' ＝ じっくりの回だけで くらべる）→ { plays, best, today（きょうの いちばん。0＝まだ）,
 *       any（1回でも遊んだか。じっくり・とっくん・強敵だけの子も true）, jiku（ほしのぼりの「じっくり」の最高。無ければ 0）,
 *       last: null | { score（前に遊んだ日の いちばん）, ago（何日前か）}, isNew（きょう自己ベストを こえた）, first（はじめての1回だけの日）,
 *       perfect（きょうの ふつうの回で、10問以上といて ぜんぶ せいかいだった回の いちばん多い問題数。無ければ 0）, perfects（その回の数）, runs（きょうの ふつうの回の数）, at（さいごに遊んだ時刻 ms）}
 *   KG.Growth.honban(profile)         「本番 10問」の記録 → { n（回数）, best（一発で合った いちばん多い数）, of（問題数）, last, list（古い順の結果） } か null
 *   KG.Growth.missed(run)             遊んだ記録1つの中で、はじめの1回で合わなかった数（first があれば それで。無い古い記録は ok で）
 *   KG.Growth.facts(m)                その日にしか無い事実（ホームの札）。m は model() の戻り値。言えることから順に [{ k: 'cleared'|'star'|'won'|'lit'|'new', … }]
 *   KG.Growth.NOBI                    のびポイントの数え方（下）
 *
 * ここで決めたこと:
 * - 読むのはエンジンの公開の集計だけ：KG.Learn.summary()（skills[].tk / baseMs / pt、table、tables、weakAll、weakCount、
 *   cleared、drills、highlight、days）と KG.Learn.skill() / drillsFor() / GROUPS。KG.Learn._ や profile.learn の中は読まない。
 * - 成長の主役は「同じ計算どうしの はじめ → いま」。はじめ＝エンジンが覚えている baseMs（はじめて安定して解けたときの速さ。
 *   一度決まったら動かない）、いま＝ms。秒数は「考えた時間＋その子の打つ時間（keyMs×典型的なキー数）」で、
 *   はじめにも いまにも 同じ打つ時間を足す（summary().highlight と同じ足し方。差は考える時間だけ）。
 * - のびポイント（子どもに見せる数）＝ はやく なった計算の pt の合計 − おそく なった計算のぶん、の「これまでの最高」。
 *     ・pt が NOBI.min（10）に届かないスキルは数えない（12.6 の a）。おそく なったぶんも同じ決まり（ms÷baseMs−1 が 10% 以上）。
 *     ・差し引くのは、はかりのゆれを打ち消すため。baseMs は 5 回ぶんの中央値なので、速さの変わらない子でも
 *       1スキルあたり ±17 ほどゆれる（3 週間・34 スキルで、足すだけだと 200〜450、差し引くと 30〜350）。
 *       ゆれは はやい側と おそい側に同じだけ出るので、差を取ると本当にのびた分が残る。NOBI.net = false で、足すだけにもどせる。
 *     ・「これまでの最高」（12.6 の b）に入れるのは、直近 3 回の控えの中央の値（1日だけのゆれで最高が上がらないように）。
 *       だから、のびが数字に入るのは、次に遊んだ日になることがある。
 *     ・控えの行を足すのは、前の控えのあとで1問でも解いたときだけ（行に通算の問題数を持たせて見分ける）。遊ばずに開いただけの日は
 *       行を足さず、さいごの数をそのまま見せる（同じ実測が2回ならぶと「3回の中央の値」をすり抜けて、開いただけで数がふえるため）。
 *     ・控えは profile.games.growth.nobi（ランチャーの持ちもの。ゲームの保存には書かない）。学年が変わったら取り直す。
 *     ・「はやく なった けいさん ◯こ」の数も、同じ理由で「はやく なった数 − おそく なった数」（こちらは今の実測。最高にはしない）。
 *     ・おうちの人ページには出さない（内部の数で、「+190／−267／差し引き 0」が計算まちがいに見えた）。
 * - グラフのたての目もりは「1スキルあたり NOBI.perSkill（30）ポイントで いちばん上」を下限にする（自動で引きのばさない）。
 *   はかりのゆれだけの子は下のほうで横ばい、のびている子は上まで届く。
 * - 「まえ → いま」に出すのは、0.15 秒以上ちぢんで、表示の数でも 0.2 秒以上の差があるもの（「3.3 → 3.2」を のびた と言わない）。
 *   みてみてカードの「はやく なった！」も同じ決まり（summary().highlight が「2.7 → 2.6」のとき、数だけのカードにする）。
 *   その計算が「はじめより おそく なった」側（おくれが NOBI.min 以上）に数えられている日も、数だけのカードにする。
 * - おうちの人ページの「遊んだ時間」「1分あたり」は、「解いた数」と同じ7日（きょうと その前の6日。境目は午前3時）の回だけで数える。
 * - 九九の表は、まだ（夜空）→ といた → できた → おぼえた → とても はやい。決まりは KG.Learn.tableLevel の1か所（ここでは数えない）。
 *   できた ＝ 2回以上といて、さいきん まちがえていない（第8版までの「おぼえた」）。おぼえた ＝ ちがう日に3回・さいきん2回とも すぐ言えた：4〜6秒かけて2回といた九九が「おぼえた」になり、
 *   「おぼえたって書いてあるのに、すぐ言えなかった」。見出しの大きな数は「できた」（前と同じ数え方。へらさない）、その下に「おぼえた」。
 *   1つの ますは2週間に2〜3回しか とかないので、「その ますの はじめより速い」では光らせない（10日目 0・14日目 1）。はじめより はやくなったことは、
 *   ますでなく だんごとに出す（行の見出しの ▲。スキルのページと同じ決まり。小5の表には だんごとの記録が無い）。
 *   数は「これまでの最高」で、へらさない（games.growth.know）。小5は 2〜9 のだんの 64 ます（1のだんと ×1 は出題されないので、いつまでも暗いままの ますを作らない）。
 *   小5は、3×5 と 5×3 を同じ記録で見せる：出題は はじめの2週間ほど片方の向きだけなので（14日目で 28組のうち 18〜22 が片方だけ）、
 *   九九をぜんぶ といた子の表に「まだ」が 20 ますほど残り、「覚えた計算」が 40/64 で止まって見えた。
 *   はじめに出しておく ますは「とくいな ます」（いちばん上の色のうち、いちばん多く といたもの）。「いちばん はやい」とは言わない。
 * - にがて → こくふく は3つの箱（れんしゅう中＝箱0〜2 → おぼえて きた＝箱3〜5 → こくふく）。summary().weakAll の stage で分ける。
 * - カレンダーは、はじめて遊んだ週が5週間以内なら、その週を1行目にして先の週を空けておく（始める前の日を「休んだ日」に見せない）。
 * - 古い控え（games.growth.base、スピードのグラフ用）は使わないので、次の snapshot で消す。snaps（日ごとのスキルの秒数）は今までどおり。
 * - ★は正確さだけ・⚡は速さだけ（spec-final 4章）。★は減らない（エンジンの決まり）。直近が 90% を切ったら polish（みがき直し）。
 *   「ほしが ふえた！」と言うのは、はじめて届いた星だけ。控えは games.growth.st { スキル: [最高, 届いた日, その日のはじめ, ★1に なった日] }、版は games.growth.stv（2）。
 *   ★の意味が変わる前（stv が無い）の控えは捨てて、いまの★から日付なしで作り直す（前の「速さの★3」が残っていると、★が下がったように見え、新しい★も「ふえた」と言えない）。
 *   つぎの★までの目あては、秒でなく正確さで言う：あと何問 続けて正解すれば届くか（star1・star2）。届く数が決められないときは割合で（acc90・acc95）。
 *   おぼえた ます も同じく「これまでの最高」が ふえたときだけ（games.growth.know { v: 2, d: 日, n: { 表: [おぼえた の最高, その日のはじめ] }, c: { 表: できた の最高 } }。v の無い前の控えの n は、c に引きつぐ）。
 * - みてみてカードは、きょう本当にあったことから1つ。大きい話：同じ式の伸び（ゲームの結果で見たもの）→ はやく なった計算 → 国をとった → メダル → じこベスト →
 *   はじめての ほし → こくふく → おぼえた ます。どれも無ければ、小さい話：なかま・相手に勝った・ずかん・ぜんぶ せいかい・星座・とり返した式 →
 *   はじめて遊んだゲームの「はじめての きろく」→ 数だけ。いちばん はじめの日は、かならず「はじめての きろく」。きのうのカードと同じ種類の大きい話は、ほかに大きい話があれば ゆずる（アルバムが毎日ちがう話になる）。
 *   前は「◯問 といたよ」だけの夜のぜんぶに、相手に勝った・星座・国 など本当のできごとがあり、国をとった夜（4割）のカードが国の話をした日は0回だった。
 *   良い知らせのカードは1日1枚、games.growth.cards に 30 枚まで残す（アルバム）。
 *   ゲームの中で iPad を閉じてその日のホームを開かなかったときは、次に開いたときに、その日のカードを作って入れる。
 * - きょうの復習（review）：数は KG.Learn.peekBack ＝ ゲームの地図・待機画面と同じ数。ランチャーの側で足し引きしない（足し引きしていたときは、
 *   遊んでもどったホームの 3〜4割で、ホームとゲームの人数がちがった）。いまのホームは のこりの数を書かず、0 かどうかだけに使う（launcher/day.js）。
 *   朝の控えは games.growth.rev { k: 日, n: 朝の数, b: { 式: 箱 }, s: [朝までに会ったスキル] }（snapshot が取る）。
 *   「とり返した」と言うのは、朝の控えにあった式のうち、箱が上がったもの（きょう正解した）だけ。
 * - 「はじめ → いま」の札は、本当にちぢんだ計算（10ポイント・0.15秒以上）が1つでもあれば1枚は出す（gainCount が 0 でも。そのとき見出しの個数は書かない）。
 *   札は「1つの計算の事実」、個数と のびポイントは「合計」。合計だけを差し引く（ゲームが「のびた！」と言った直後のノートが、何も言わない日をなくす）。
 *   きょう といて ちぢんだ計算が1つでもあれば、3枚の中に かならず1枚入れる。
 * - おうちの人ページの「のびた計算」（week）は、7日前の控えに あれば それと、無い計算（その日より後に安定した計算）は「はじめ」とくらべる（base: true）。
 *   くらべる控えは、10種類以上の計算が入っている日のものだけ（はじめの日の控えは4〜6種類しか無く、6〜8日目に「まだありません」と出ていた）。
 *   弱点（weak）・時間のかかる計算（slow）には、その子の学年より上の先取りを入れない（ahead に分ける）。
 *   弱点は summary().weakSkills だけから出す（前は「10問以上といて 8割未満」を別に数えていて、ノートに 75% の計算があるのに、おうちの人ページは「ありません」と言った）。
 *   はかりのゆれで上に来た1つを「いちばん のびた」と言わないように、速くなったぶんが 遅くなったぶんを はっきり上回っていない週は pace.flat（ページの1文目が「横ばい」になる）。
 *   何をどれだけ といたか（kinds）は、7日前までの最後の控え（snaps[].q ＝ 種類ごとの問題数）との差。始めて7日以内なら ぜんぶ、控えが古い形なら「これまで」（all: true）。
 * - ゲームの記録は sessions の score（＝かえした星・高度）。mode の付いた行（タイムアタック 'drill'・途中でやめた回 'half' など）は
 *   遊んだ時間にだけ数え、自己ベスト・きのうの数には入れない。mode の無い行が、最後まで遊んだふつうの回。強敵の行（strong）と じっくり（mode 'jiku'）は、
 *   きょうの回・全問正解には数えるが、自己ベストとは くらべない（決まりが ちがう回なので）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var G = (KG.Growth = KG.Growth || {});
  var DAY = 86400000, SHIFT = 3 * 3600000;           // 日付の境目は午前3時（KG.Learn と同じ）
  var X = '\u00d7';

  // のびポイントの数え方（変えるならここだけ）
  var NOBI = (G.NOBI = {
    min: 10,          // これより小さい のび・おくれ は数えない
    net: true,        // おそく なった計算のぶんを差し引く
    smooth: 3,        // 「これまでの最高」に入れるのは、直近 3 回の控えの中央の値
    perSkill: 30,     // グラフのたての目もり：1スキルあたり 30 ポイントで いちばん上
    minTop: 300,      // グラフのいちばん上は、これより小さくしない
    keep: 120,        // 日ごとの控えを残す数（遊んだ日だけ数える）
    showGainMs: 150,  // 「はじめ → いま」に出すのは、0.15 秒以上ちぢんだもの
    todayMin: 5,      // 「きょう +◯」と言うのは、これ以上ふえた日だけ
    flat: 1.5         // おうちの人ページ：速くなったぶんが、遅くなったぶんの この倍に届かない週は「横ばい」
                      // （1 だと、速さの変わらない子でも半分の週に「いちばんのびたのは…」と出た。早回し：変わらない子 33〜57% → 49〜75%、のびる子 0〜12% → 1〜14%）
  });
  var ALMOST = { k: 3, n: 5, acc: 0.85 };             // 「あと少しで星が増える」：あと k 問以内・n 問以上といた・いまの正答率
  var CARDS_KEEP = 30;                                // みてみてカードを残す枚数（1日1枚）
  var REF_SKILLS = 10;                                // 「7日前 → いま」でくらべる控えは、これ以上の種類の計算が入っている日のもの

  // ================================================================ 小道具
  function L() { return KG.Learn; }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function sec1(ms) { return (Math.round(ms / 100) / 10).toFixed(1); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(t) { var d = new Date(t - SHIFT); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function keyNum(k) { var m = /^(\d+)-(\d+)-(\d+)$/.exec(k || ''); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : NaN; }
  function numKey(n) { var d = new Date(n * DAY); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }
  function keyParts(k) { var m = /^(\d+)-(\d+)-(\d+)$/.exec(k || ''); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; }
  function pct(ok, n) { return n > 0 ? Math.round(ok / n * 100) : null; }
  function nowOf(x) { return typeof x === 'number' && isFinite(x) ? x : Date.now(); }
  function num(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  G.util = { dayKey: dayKey, keyNum: keyNum, numKey: numKey, keyParts: keyParts,
    // 弱点の正答率（%）。問題数から出す（丸めた割合を もう一度丸めると、19問中17問＝89% が「90%」になり、「90%未満」の一覧に 90% が並ぶ）
    rate: function (x) { return Math.round(x.ok / Math.max(1, x.n) * 100); } };

  // 成長ノートの持ちもの（profile.games.growth）。形がこわれていたら直す。write=false のときは profile にさわらない
  function gameData(profile, write) {
    var g = isObj(profile) && isObj(profile.games) && isObj(profile.games.growth) ? profile.games.growth : null;
    if (!g) {
      g = {};
      if (write && isObj(profile)) { if (!isObj(profile.games)) profile.games = {}; profile.games.growth = g; }
    }
    var snaps = (Array.isArray(g.snaps) ? g.snaps : []).filter(function (s) { return isObj(s) && typeof s.d === 'string' && isObj(s.s); });
    var nb = isObj(g.nobi) ? g.nobi : {};
    var days = (Array.isArray(nb.d) ? nb.d : []).filter(function (e) { return Array.isArray(e) && typeof e[0] === 'string' && !isNaN(keyNum(e[0])); })
      .map(function (e) {
        var r = [e[0], clamp(Math.round(num(e[1])), 0, 99999), clamp(Math.round(num(e[2])), 0, 99999)];
        if (typeof e[3] === 'number' && isFinite(e[3]) && e[3] >= 0) r.push(Math.round(e[3]));   // そのときの通算の問題数（古い控えには無い）
        return r;
      })
      .sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    var nobi = { g: nb.g, d: days };
    var cards = (Array.isArray(g.cards) ? g.cards : []).filter(function (c) { return isObj(c) && !isNaN(keyNum(c.d)) && typeof c.kind === 'string'; });
    var rev = isObj(g.rev) && typeof g.rev.k === 'string' && isObj(g.rev.b) && Array.isArray(g.rev.s) ? g.rev : null;
    if (write) { g.snaps = snaps; g.nobi = nobi; g.cards = cards; }
    return { g: g, snaps: snaps, nobi: nobi, cards: cards, rev: rev };
  }

  // ================================================================ これまでの最高（星・ひかった ます）
  // さいごに遊んだ日。控えの日付は「開いた日」でなく、この日にする（前の日にふえたものを、次の朝に「きょう」と言わない）
  function playedDay(sm, key) {
    for (var i = sm.days.length - 1; i >= 0; i--) if (sm.days[i].n > 0 && sm.days[i].date <= key) return sm.days[i].date;
    return key;
  }
  // 星：{ スキル: [最高, その最高に はじめて届いた日, その日のはじめの最高, ★1に なった日] }。もとの控えは変えない。
  // 控えが無いまま何日も遊んでいた記録（この しくみの前の保存・★の意味が変わる前の控え）では、いまの星に日付を付けない（きょう ふえた ことにしない）
  var STV = 2;
  function starBook(g, sm, day) {
    var old = g && g.stv === STV && isObj(g.st) ? g.st : null, out = {}, known = !!old || sm.totals.days <= 1, k, e;
    if (old) for (k in old) { e = old[k]; if (Array.isArray(e)) out[k] = [clamp(e[0] | 0, 0, 3), typeof e[1] === 'string' ? e[1] : '', clamp(e[2] | 0, 0, 3), typeof e[3] === 'string' ? e[3] : '']; }
    sm.skills.forEach(function (s) {
      var n = clamp(s.stars | 0, 0, 3), c = out[s.id] || [0, '', 0, ''];
      if (n > c[0]) out[s.id] = [n, known ? day : '', known && c[1] === day ? c[2] : c[0], c[0] > 0 ? c[3] : known ? day : ''];
    });
    return out;
  }
  // おぼえた ますの数：{ d: 日, n: { 表の id: [最高, その日のはじめの最高] } }。控えが無いまま何日も遊んでいた記録では、いまの数から始める（きょう ふえた ことにしない）
  // 版（v: 2）：第9版で「おぼえた」が きびしくなった。前の控えの数（2回といただけの ます）は使わず、「できた」の最高（c）として引きつぐ：子どもの表の数は へらない
  var KNOWV = 2;
  function knowBook(old, sm, day, tables) {
    var was = isObj(old) && isObj(old.n) ? old.n : {}, has = isObj(old) && old.v === KNOWV && typeof old.d === 'string' && isObj(old.n), out = { v: KNOWV, d: has && old.d === day ? old.d : day, n: {}, c: {} }, oc = has ? (isObj(old.c) ? old.c : {}) : was;
    tables.forEach(function (t) { var x = oc[t.id]; out.c[t.id] = Math.max(t.can, Math.min(t.total, num(Array.isArray(x) ? x[0] : x) | 0)); });
    tables.forEach(function (t) {
      var e = has && Array.isArray(old.n[t.id]) ? old.n[t.id] : null, best = e ? Math.max(0, e[0] | 0) : 0, from = e ? (old.d === day ? Math.max(0, e[1] | 0) : best) : 0;
      if (!has && sm.totals.days > 1) best = from = t.known;
      out.n[t.id] = [Math.max(best, t.known), from];
    });
    return out;
  }

  // ================================================================ きょうの復習
  function backAt(learn, now) { var Lr = L(); try { return Math.max(0, (Lr.peekBack || Lr.peekDue)(learn, now) | 0); } catch (e) { return 0; } }
  // 朝の控え：その日はじめて開いたときに作る
  function revBook(old, sm, key, back) {
    if (old && old.k === key) return old;
    var b = {};
    sm.weakAll.forEach(function (w) { b[w.key] = w.box | 0; });
    return { k: key, n: back, b: b, s: sm.skills.map(function (s) { return s.id; }) };
  }
  function reviewOf(profile, sm, rev, key, now) {
    var back = backAt(profile && profile.learn, now), low = sm.weakAll.filter(function (w) { return w.box <= 1; }), today = rev && rev.k === key ? rev : null;
    return {
      back: back, n: today ? num(today.n) : back,
      // 軽い復習は一覧（weakAll）に入っていない。「いつでも もどってくる数」（時刻 1 で数えると、日をあける式は入らない）から、一覧の箱0・1をのぞいた残り
      light: Math.max(0, Math.min(back, backAt(profile && profile.learn, 1) - low.length)),
      who: low.length ? { key: low[0].key, text: low[0].text, skill: low[0].skill } : null,
      won: today ? sm.weakAll.filter(function (w) { return today.b[w.key] !== undefined && w.box > today.b[w.key]; })
        .map(function (w) { return { key: w.key, text: w.text, skill: w.skill, box: w.box }; }) : []
    };
  }

  // ================================================================ ゲームの記録
  var BEST_KEY = { zuba: 'bestStars', nobori: 'best' };              // ゲームが保存に置く名前（spec-zuba 10章・spec-nobori 11章）
  // さいごの遊び方：'calm'（時計なし）| 'clock'。控えは games.nobori.lastWay。無ければ（前の版の保存）、遊んだ記録の さいごの回から
  G.wayOf = function (profile) {
    var g = profile && isObj(profile.games) && isObj(profile.games.nobori) ? profile.games.nobori : {}, a = profile && Array.isArray(profile.sessions) ? profile.sessions : [], i;
    if (g.lastWay === 'calm' || g.lastWay === 'clock') return g.lastWay;
    for (i = a.length - 1; i >= 0; i--) if (isObj(a[i]) && a[i].game === 'nobori') { if (a[i].mode === 'jiku') return 'calm'; if (!a[i].mode) return 'clock'; }
    return 'clock';
  };
  G.gameRecord = function (profile, id, now, way) {
    now = nowOf(now);
    var calm = id === 'nobori' && way === 'calm';                     // じっくりの回は、高さが alt に入っている（nobori/frame.js）
    var runs = (profile && Array.isArray(profile.sessions) ? profile.sessions : []).filter(function (s) {
      return isObj(s) && s.game === id && s.t > 0 && (calm ? s.mode === 'jiku' : !s.mode) && s.strong == null && Math.round(num(calm ? s.alt : s.score)) > 0;
    }).map(function (s) { return calm ? { t: s.t, score: s.alt } : s; });
    var g = profile && isObj(profile.games) ? profile.games[id] : null, v = isObj(g) ? g[calm ? 'jikuBest' : BEST_KEY[id]] : null, best = 0;
    // ゲームが持っている数があれば、そのまま使う（ゲームが物差しを変えて 0 にもどしたとき、古い回の数をまぜない）
    if (typeof v === 'number' && isFinite(v)) best = Math.max(0, Math.round(v));
    else runs.forEach(function (s) { best = Math.max(best, Math.round(s.score)); });
    var key = dayKey(now), top = 0, day = '', dayTop = 0, at = -1, atDay = '', k = 0, perfect = 0, perfects = 0, today = 0, lastAt = 0;
    runs.forEach(function (s) {
      var sc = Math.round(s.score), d = dayKey(s.t);
      if (sc > best || d > key) return;                              // 物差しが変わる前の回・先の日付の回は くらべない
      if (d === key) top = Math.max(top, sc); else if (d !== day) { day = d; dayTop = sc; } else dayTop = Math.max(dayTop, sc);
      if (sc === best && at < 0) { at = k; atDay = d; }              // いまの自己ベストを はじめて出した回
      k++;
    });
    // きょうの回の数・全問正解の回は、くらべない回（じっくり・強敵）も入れて数える
    var any = false;
    (profile && Array.isArray(profile.sessions) ? profile.sessions : []).forEach(function (s) {
      if (!isObj(s) || s.game !== id || !(s.t > 0)) return;
      any = true;
      if (dayKey(s.t) !== key || (s.mode && s.mode !== 'jiku') || !(s.n > 0)) return;
      today++; lastAt = Math.max(lastAt, s.t);
      if (s.n >= 10 && !G.missed(s)) { perfects++; perfect = Math.max(perfect, s.n); }
    });
    return { plays: runs.length, any: any, jiku: isObj(g) && g.jikuBest > 0 ? Math.round(g.jikuBest) : 0, best: best, today: top, last: day ? { score: dayTop, ago: keyNum(key) - keyNum(day) } : null,
      isNew: at > 0 && atDay === key, first: runs.length === 1 && top > 0, perfect: perfect, perfects: perfects, runs: today, at: lastAt };
  };
  var GOT_FROM = 0.855;                  // 「できるようになった」に入れる、前の正答率（いちばん低かったとき）の上限
  G.missed = function (s) { return Math.max(0, num(s.n) - (typeof s.first === 'number' ? s.first : num(s.ok))); };
  G.honban = function (profile) {
    var out = null;
    (profile && Array.isArray(profile.sessions) ? profile.sessions : []).forEach(function (s) {
      if (!isObj(s) || s.mode !== 'honban' || !(s.n > 0)) return;
      var ok = s.n - G.missed(s);
      if (!out) out = { n: 0, best: 0, of: s.n, last: 0, list: [] };
      out.n++; out.last = ok; out.list.push(ok);
      if (ok >= out.best) { out.best = ok; out.of = s.n; }
    });
    // 回数と最高は、ゲームの控え（games.nobori.honban ＝ { n, best: { ok }, last }）が正。遊んだ記録は 200 回分しか残らない
    var h = profile && isObj(profile.games) && isObj(profile.games.nobori) ? profile.games.nobori.honban : null;
    if (isObj(h) && h.n > 0 && isObj(h.best)) {
      if (!out) out = { n: 0, best: 0, of: 10, last: isObj(h.last) ? num(h.last.ok) : 0, list: [] };
      out.n = Math.max(out.n, h.n | 0); out.best = Math.max(out.best, num(h.best.ok) | 0);
    }
    return out;
  };

  // ================================================================ のびポイント
  // いまの実測。→ { plus, minus, net, items（はやく なった計算。大きい順）, slow（おそく なった計算）, bases }
  function nobiNow(sm, keyMs) {
    var plus = 0, minus = 0, items = [], slow = [], bases = 0;
    sm.skills.forEach(function (s) {
      if (!(s.baseMs > 0) || !(s.ms > 0)) return;
      bases++;
      var type = keyMs * (s.tk > 0 ? s.tk : 1.8), back;
      var it = { id: s.id, name: s.short || s.name, full: s.name, before: s.baseMs + type, now: s.ms + type, pt: s.pt | 0 };
      if (it.pt >= NOBI.min) { plus += it.pt; items.push(it); return; }
      back = Math.round((s.ms / s.baseMs - 1) * 100);                // おそく なったぶん（pt と同じ形で、向きだけ逆）
      if (back >= NOBI.min) { it.pt = back; minus += back; slow.push(it); }
    });
    function byPt(a, b) { return b.pt - a.pt; }
    items.sort(byPt); slow.sort(byPt);
    return { plus: plus, minus: minus, net: Math.max(0, plus - (NOBI.net ? minus : 0)), items: items, slow: slow, bases: bases };
  }

  // 日ごとの控え [日付, そのときの実測, そこまでの最高, そのときの通算の問題数] に、いまの実測を入れた形を返す（もとの配列は変えない）。
  // 行を足す・きょうの行を書きかえるのは、前の控えのあとで1問でも解いたときだけ（solved＝通算の問題数で見分ける）。
  // 遊ばずに開いただけの日に行を足すと、同じ実測が2回ならんで「3回の中央の値」をすり抜け、開いただけで数がふえる
  // day ＝ さいごに遊んだ日。ゲームの中で iPad を閉じて次の日に開いたときも、行の日付は遊んだ日になる
  function nobiRows(store, grade, today, day, net, solved) {
    var rows = (store.g === grade ? store.d : []).filter(function (e) { return e[0] <= today; }).map(function (e) { return e.slice(); });
    var last = rows[rows.length - 1], kept = 0, prev, nets, mid;
    if (!(solved > 0) || (last && last[3] === solved)) return rows;
    if (last && last[0] >= day) { kept = last[2]; last[1] = net; last[3] = solved; } else { last = [day, net, 0, solved]; rows.push(last); }
    prev = rows.length > 1 ? rows[rows.length - 2][2] : 0;
    nets = rows.slice(-NOBI.smooth).map(function (e) { return e[1]; });
    while (nets.length < NOBI.smooth) nets.unshift(0);
    nets.sort(function (a, b) { return a - b; });
    mid = nets[Math.floor((nets.length - 1) / 2)];
    last[2] = Math.max(prev, kept, mid);                           // 下がって見えない。きょうのうちに一度出した数も下げない
    return rows;
  }

  // ================================================================ 控え
  G.snapshot = function (profile, now, opts) {
    var Lr = L();
    if (!Lr || !isObj(profile) || !isObj(profile.learn)) return false;
    now = nowOf(now);
    var sm;
    try { sm = Lr.summary(profile.learn, now); } catch (e) { return false; }
    var s = {}, any = false;
    sm.skills.forEach(function (k) { if (k.ms != null && k.n >= 5) { s[k.id] = k.ms; any = true; } });
    if (!(sm.totals.n > 0)) return false;
    var before = JSON.stringify(profile.games && profile.games.growth || null);
    var d = gameData(profile, true), g = d.g, key = dayKey(now), played = playedDay(sm, key), last = g.snaps[g.snaps.length - 1];
    if (last && last.d > key) return false;                         // 時計がもどった：新しいほうを残す
    var entry = { d: played, k: sm.keyMs, s: s, q: countsOf(sm) };  // 日付は、さいごに遊んだ日（開いただけの日には控えをふやさない）
    if (any) { if (last && last.d >= played) g.snaps[g.snaps.length - 1] = entry; else g.snaps.push(entry); }
    // 直近10日は毎日、その前は1週間に1つ（その週の最後）だけ残す
    var today = keyNum(key), keep = [], seen = {}, i, n, w;
    for (i = g.snaps.length - 1; i >= 0; i--) {
      n = keyNum(g.snaps[i].d);
      if (today - n <= 10) { keep.unshift(g.snaps[i]); continue; }
      w = Math.floor(n / 7);
      if (!seen[w]) { seen[w] = 1; keep.unshift(g.snaps[i]); }
    }
    g.snaps = keep.slice(-16);
    // のびポイントの積み上がり
    var grade = sm.grade || profile.grade, nn = nobiNow(sm, sm.keyMs || 400);
    g.nobi = { g: grade, d: nobiRows(g.nobi, grade, key, played, nn.net, sm.totals.n).slice(-NOBI.keep) };
    // 星・おぼえた ますの「これまでの最高」
    g.st = starBook(g, sm, played); g.stv = STV;
    g.know = knowBook(g.know, sm, played, buildTables(sm, grade, sm.keyMs || 400));
    g.rev = revBook(d.rev, sm, key, backAt(profile.learn, now));       // 朝の控え（きょう とり返した式・はじめて会った計算を言うため）
    // みてみてカードのアルバム：きょうのぶん（きょう まだなら、さいごに遊んだ日のぶんが抜けていないか）
    var top = g.cards[0], card;
    if (played === key || !top || top.d < played) {
      card = G.model(profile, played === key ? now : noonOf(played), opts).mite;
      if (top && top.d === played) g.cards.shift();
      if (GOOD[card.kind]) { card.d = played; g.cards.unshift(card); }
      else if (top && top.d === played) g.cards.unshift(top);        // きょう一度出した良い知らせは、あとで数だけの日になっても残す
      g.cards = g.cards.slice(0, CARDS_KEEP);
    }
    if (g.base) delete g.base;                                      // 古い控え（もう使わない）
    if (g.lit) delete g.lit;
    return JSON.stringify(g) !== before;
  };
  var GOOD = (G.GOOD = { grew: 1, speed: 1, medal: 1, record: 1, star: 1, cleared: 1, lit: 1, event: 1 });   // 良い知らせのカード
  function noonOf(key) { var p = keyParts(key); return new Date(p.y, p.m - 1, p.d, 15).getTime(); }

  // ================================================================ つぎの★まで（正確さだけ）
  // 直近20問の「はじめの1回で正解」：★1＝90%以上・8問から、★2＝95%以上・15問から、★3＝★2の状態で別の日に3日（KG.Learn の starNow と同じ決まり）。
  // k ＝ あと何問 続けて正解すれば届くか。20問の窓から古い まちがいが出ていくまでは決められないので、20問に収まるときだけ数で言う
  function nextStar(s) {
    var n = s.recent ? s.recent.n : 0, ok = s.recent ? s.recent.ok : 0, k;
    if (s.stars >= 3) return { kind: 'max' };
    if (s.stars === 2) return { kind: 'star3' };
    if (s.stars === 1) { k = Math.max(15 - n, Math.ceil((0.95 * n - ok) / 0.05 - 1e-6), 1); return n + k <= 20 ? { kind: 'star2', k: k } : { kind: 'acc95' }; }
    k = Math.max(8 - n, Math.ceil((0.9 * n - ok) / 0.1 - 1e-6), 1);
    return n + k <= 20 ? { kind: 'star1', k: k } : { kind: 'acc90' };
  }

  // ================================================================ まちがえた式の一覧
  // games.growth.miss の1行 ＝ [式のキー, スキル, 式の文, 答え, さいごに まちがえた日, 直した日 | '', まちがえた回数]（書くのは launcher/away.js。古いものが先）
  function wrongsOf(store, sm) {
    var out = [], by = {};
    (Array.isArray(store.g.miss) ? store.g.miss : []).forEach(function (e) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || typeof e[2] !== 'string' || !e[2] || e[2].length > 60) return;
      if (by[e[0]]) return;
      out.push(by[e[0]] = { key: e[0], skill: String(e[1] || ''), text: e[2], answer: e[3] == null ? '' : String(e[3]).slice(0, 12), d: isNaN(keyNum(e[4])) ? '' : e[4], fixed: !!e[5], fd: isNaN(keyNum(e[5])) ? '' : e[5], n: Math.max(1, e[6] | 0) });
    });
    // この しくみの前に まちがえた式：復習の一覧（箱が1つでも上がっていれば、もう自分で解けている）と、こくふくの一覧
    (sm.weakAll || []).forEach(function (w) {
      var x = by[w.key];
      if (x) { if ((w.box | 0) >= 1) x.fixed = true; return; }
      if (!(w.misses > 0)) return;                                  // 時間が かかっただけの式は「まちがえた」に入れない
      out.push(by[w.key] = { key: w.key, skill: w.skill || '', text: w.text, answer: w.answer || '', d: '', fixed: (w.box | 0) >= 1, fd: '', n: w.misses });
    });
    (sm.cleared || []).forEach(function (c) {
      if (by[c.key]) { by[c.key].fixed = true; return; }
      out.push(by[c.key] = { key: c.key, skill: '', text: c.text, answer: '', d: '', fixed: true, fd: c.date, n: 1 });
    });
    return out.map(function (x, i) { x.i = i; return x; }).sort(function (p, q) {
      var a = p.fixed ? p.fd || p.d : p.d, b = q.fixed ? q.fd || q.d : q.d;
      return (p.fixed ? 1 : 0) - (q.fixed ? 1 : 0) || (a < b ? 1 : a > b ? -1 : 0) || q.i - p.i;
    });
  }

  // ================================================================ 画面に出す中身
  // ますの段は KG.Learn.tableLevel（決まりは そこ1か所。summary() の table.cells・tables[].cells の level と同じ）：
  // 0 まだ・1 といた・2 できた・3 おぼえた（ちがう日に3回・さいきん2回とも すぐ言えた）・4 とても はやい
  var CAN = 2, KNOW = 3;
  function targetOf(id, def) { var Lr = L(), s = Lr && Lr.skill ? Lr.skill(id) : null; return s && s.targetMs > 0 ? s.targetMs : def; }

  // はじめに出しておく ます（とくいな ます）：いちばん上の色のうち、いちばん多く といたもの（同じなら はやいほう）
  function pickStar(cur, it) {
    if (it.level < 2) return cur;
    if (!cur || it.level !== cur.level) return !cur || it.level > cur.level ? it : cur;
    return it.n > cur.n || (it.n === cur.n && it.r < cur.r) ? it : cur;
  }
  function cellAt(sm, a, b) { return (sm.table && sm.table.cells[a - 1] && sm.table.cells[a - 1][b - 1]) || { n: 0, ms: null, acc: null, level: 0 }; }
  function buildTables(sm, grade, keyMs) {
    var out = [], a, b, rows = [], gold = 0, known = 0, can = 0, done = 0, star = null, from = grade >= 5 ? 2 : 1, size = 10 - from;
    var Tmix = targetOf(grade >= 5 ? 'mul_mix_5' : 'mul_mix', 2200);
    for (a = from; a <= 9; a++) {
      rows.push([]);
      for (b = from; b <= 9; b++) {
        var c = cellAt(sm, a, b), rev = grade >= 5 ? cellAt(sm, b, a) : c, la = a, lb = b;
        if (rev.n > c.n) { c = rev; la = b; lb = a; }              // 小5：3×5 と 5×3 は1つの計算。よく といたほうの記録を見せる（式も、といたほうで書く）
        var T = grade >= 5 ? Tmix : targetOf('mul_' + a, Tmix);
        var lv = c.level | 0;
        if (lv === 4) gold++;
        if (lv >= KNOW) known++;
        if (lv >= CAN) can++;
        if (lv > 0) done++;
        var cellIt = { a: a, b: b, label: la + X + lb, ans: String(a * b), n: c.n, ms: c.ms, sec: c.ms ? (c.ms + keyMs * (a * b >= 10 ? 2 : 1)) : null, level: lv, r: c.ms ? c.ms / T : null };
        if (a > 1 && b > 1) star = pickStar(star, cellIt);         // 1のだん・×1 は外す（とくいと言うほどの計算ではない）
        rows[rows.length - 1].push(cellIt);
      }
    }
    var grid = { id: 'mul9', kind: 'grid', from: from, rows: rows, gold: gold, known: known, can: can, done: done, total: size * size, star: star };
    if (grade < 5) out.push(grid);                                  // 小5は 3.14 などを先に（九九は はじめの日に確かめたら ほとんど出ない）
    // おぼえる表（小5：3.14・平方数・分数と小数）。分数と小数は、同じ組（1/8 と 0.125）の2つの向きを1ますにまとめる
    (Array.isArray(sm.tables) ? sm.tables : []).forEach(function (t) {
      var items = [], byPair = {}, g2 = 0, l2 = 0, c2 = 0, d2 = 0, st2 = null;
      t.cells.forEach(function (cell) {
        var it;
        if (cell.pair != null) {
          it = byPair[cell.pair];
          if (!it) { it = byPair[cell.pair] = { label: cell.pair, ans: '', facts: [], frac: true }; items.push(it); }
          if (cell.note === '小数で' || !it.ans) it.ans = cell.note === '小数で' ? cell.answer : String(cell.key).split('|')[0];
        } else { it = { label: cell.key, ans: cell.answer, facts: [] }; items.push(it); }
        it.facts.push(cell);
      });
      items.forEach(function (it) {
        var lvs = it.facts.map(function (f) { return f.level | 0; });
        var tried = lvs.filter(function (x) { return x > 0; });
        it.level = !tried.length ? 0 : tried.length < lvs.length ? 1 : Math.min.apply(null, lvs);      // 2つの向きの、両方を おぼえたら
        it.n = it.facts.reduce(function (s, f) { return s + f.n; }, 0);
        var mss = it.facts.filter(function (f) { return f.ms > 0; }).map(function (f) { return f.ms; });
        it.ms = mss.length ? Math.max.apply(null, mss) : null;
        it.keys = it.facts.reduce(function (s, f) { return s + (f.keys || 3); }, 0) / it.facts.length;
        it.sec = it.ms ? it.ms + keyMs * it.keys : null;
        it.r = it.ms ? it.ms / t.targetMs : null;
        if (it.level === 4) g2++;
        if (it.level >= KNOW) l2++;
        if (it.level >= CAN) c2++;
        if (it.level > 0) d2++;
        st2 = pickStar(st2, it);
        delete it.facts;
      });
      out.push({ id: t.id, kind: 'list', items: items, gold: g2, known: l2, can: c2, done: d2, total: items.length, star: st2 });
    });
    if (grade >= 5) out.push(grid);
    return out;
  }

  // ---- 何の計算か（おうちの人ページの「解いた計算」の内訳）。分数の仲間＝分数、くふう・受験の仲間は 3.14・割合・□を求める計算・のこりに分ける。ほかは仲間（GROUPS）のまま
  var KIND_OF = { pi_mul: 'pi', pct_easy: 'pct', pct_dec: 'pct', percent: 'pct', pct_off: 'pct', inv_easy: 'inv', inverse: 'inv', inv_dec: 'inv', inv_long: 'inv' };
  function kindOf(s) { return s.group === 'g5_frac' ? 'frac' : s.group === 'g5_juken' ? KIND_OF[s.id] || 'ratio' : s.group; }
  // ---- 受験の計算（小5）：塾の計算テストの大問1に出る10だけ。□の九九・25×2・単位・整数の筆算は入れない（「159問」の中身が □×4=32 で、数字が大きく見えていた）。
  // 通分には、かんたんな通分（1/2+1/4）・1をこえる分数・帯分数も数える（1/4+1/6 を といた子のノートに「通分 まだ」と出て、うそに見えた）
  var EXAM = ['tsubun', 'yaku', 'fmul', 'mix', 'inv', 'decdiv', 'pct', 'ratio', 'pi', 'trick'];
  var EXAM_OF = { frac_easy: 'tsubun', frac_add_diff: 'tsubun', frac_sub_diff: 'tsubun', frac_over_add: 'tsubun', frac_mixed: 'tsubun', frac_reduce: 'yaku', reduce_easy: 'yaku', frac_mul: 'fmul', frac_mul_int: 'fmul', frac_div: 'fmul', frac_over_mul: 'fmul', dec_frac: 'mix',
    inverse: 'inv', inv_dec: 'inv', inv_long: 'inv', dec_div: 'decdiv', percent: 'pct', pct_easy: 'pct', pct_dec: 'pct', pct_off: 'pct', ratio: 'ratio', ratio_easy: 'ratio', pi_mul: 'pi', dist_easy: 'trick', trick_dist: 'trick' };
  G.isExam = function (id) { return !!EXAM_OF[id]; };
  // 控え（snaps[].q）に入れる数。x9 ＝ 受験の計算の合計（この7日間の ぶんを出すため。数え方が変わったので、前の版の ex とは くらべない）
  function countsOf(sm) { var q = { x9: 0 }; sm.skills.forEach(function (s) { var k = kindOf(s); q[k] = (q[k] || 0) + s.n; if (EXAM_OF[s.id]) q.x9 += s.n; }); return q; }
  // 行に出す計算は1つ：はっきり速くなった計算のうち いちばん ちぢんだもの → 無ければ、いちばん多く といた計算の いまの速さ（ちがう計算の秒数を まぜて平均しない）
  function examOf(sm, gains, type) {
    var rows = EXAM.map(function (id) { return { id: id, n: 0, name: '', now: null, before: null, top: 0 }; }), n = 0, kinds = 0;
    sm.skills.forEach(function (s) {
      var r = rows[EXAM.indexOf(EXAM_OF[s.id])];
      if (!r) return;
      r.n += s.n; n += s.n;
      if (s.ms > 0 && s.n > r.top) { r.top = s.n; r.name = s.name; r.now = s.ms + type(s); }
    });
    gains.forEach(function (g) {                                     // 大きい順（shown）
      var r = rows[EXAM.indexOf(EXAM_OF[g.id])];
      if (r && r.before == null) { r.name = g.full; r.before = g.before; r.now = g.now; }
    });
    rows.forEach(function (r) { if (r.n) kinds++; });
    return n ? { n: n, kinds: kinds, rows: rows } : null;
  }
  function bare(t) { return String(t).replace(/\s+/g, ''); }        // ほしのぼりは 計算の名前で言う（小5は わかち書きなし）
  // 同じ式の「まえ → いま」：きょう（きょう遊んでいなければ、7日前までの いちばん新しい日）の、いちばん ちぢんだもの
  function grewOf(profile, key, now) {
    var best = null, Lr = L(), todayN = keyNum(key);
    (profile && Array.isArray(profile.sessions) ? profile.sessions : []).forEach(function (s) {
      var g = isObj(s) && isObj(s.grew) && s.t > 0 && s.t <= now + 60000 ? s.grew : null, d, cut;
      if (!g || typeof g.q !== 'string' || !g.q || g.q.length > 24 || !(g.a > 0) || !(g.b > 0)) return;
      d = dayKey(s.t); cut = Math.round(g.a / 100) - Math.round(g.b / 100);
      if (cut < 2 || d > key || todayN - keyNum(d) > 7) return;
      if (!best || d > best.d || (d === best.d && cut >= best.cut)) best = { q: g.q, a: g.a, b: g.b, d: d, cut: cut, today: d === key, skill: '' };
    });
    if (best) (Lr.SKILLS || []).forEach(function (k) { if (k.track === (profile.grade >= 5 ? 5 : 2) && (bare(k.short) === bare(best.q) || bare(k.name) === bare(best.q))) best.skill = k.id; });
    return best;
  }

  function isBase(id) { var sk = L().skill ? L().skill(id) : null; return !!sk && (sk.group === 'g5_base' || id === 'inv_easy'); }
  function isAhead(id, profile, grade) {
    var sk = L().skill ? L().skill(id) : null;
    return !!sk && sk.grade > (grade >= 5 ? 5 : profile && profile.learn && profile.learn.band === '34' ? 4 : 2);
  }

  G.model = function (profile, now, opts) {
    var Lr = L();
    now = nowOf(now);
    var grade = profile && profile.grade >= 1 ? profile.grade : 2, kanji = grade >= 5;
    // 学習の記録が無い・形がこわれていて集計できないときは、まっさらな人として出す
    var sm = null;
    if (profile && isObj(profile.learn)) { try { sm = Lr.summary(profile.learn, now); } catch (e) { sm = null; } }
    if (!sm) sm = Lr.summary(Lr.create(grade), now);
    var key = dayKey(now), todayN = keyNum(key), keyMs = sm.keyMs || (kanji ? 320 : 480);
    var store = gameData(profile, false);
    var m = { grade: grade, kanji: kanji, name: (profile && profile.name) || '', id: profile && profile.id, now: now, dayKey: key, sm: sm };

    // 正答率 ＝ 一発で正解した割合（結果の画面の「一発」と同じ数え方）。日ごとの記録が ぜんぶ残っている間は、これまでの分も その合計で（きょうと これまでで 数え方がちがうと、はじめの日に合わない）
    var sum1 = { n: 0, first: 0, fixed: 0 }, whole;
    sm.days.forEach(function (d) { sum1.n += d.n; sum1.first += num(d.first); sum1.fixed += num(d.fixed); });
    whole = sum1.n === sm.totals.n;
    m.today = { n: sm.today.n, ok: sm.today.first, acc: pct(sm.today.first, sm.today.n) };
    m.totals = { n: sm.totals.n, ok: whole ? sum1.first : sm.totals.ok, acc: pct(whole ? sum1.first : sm.totals.ok, sm.totals.n), days: sm.totals.days };
    m.parts = { today: sm.today, week: sm.week };
    m.streak1 = { first: sum1.first, fixed: sum1.fixed };

    // ---- カレンダー（5週間）。ふだんは、きょうをふくむ週が最後の行。
    //      はじめて遊んだ日が5週間以内なら、その週を1行目にして、これからの週を下にあける
    var byDay = {}, firstN = todayN;
    sm.days.forEach(function (d) { byDay[d.date] = d; if (d.n > 0 && keyNum(d.date) < firstN) firstN = keyNum(d.date); });
    var wd = (todayN + 3) % 7;                                     // 月曜はじまり（1970-01-01 は木曜）
    var start = todayN - wd - 28, weeks = [], w, i, n;
    if (firstN - (firstN + 3) % 7 > start) start = firstN - (firstN + 3) % 7;
    for (w = 0; w < 5; w++) {
      weeks.push([]);
      for (i = 0; i < 7; i++) {
        n = start + w * 7 + i;
        var k = numKey(n), kp = keyParts(k), dd = byDay[k];
        weeks[w].push({ date: k, d: kp.d, m: kp.m, n: dd ? dd.n : 0, level: !dd || !dd.n ? 0 : dd.n < 20 ? 1 : dd.n < 60 ? 2 : 3,
          today: n === todayN, future: n > todayN, pre: n < firstN });
      }
    }
    m.calendar = { weeks: weeks };

    // ---- のびポイント
    var nn = nobiNow(sm, keyMs), played = playedDay(sm, key), rows = nobiRows(store.nobi, sm.grade || grade, key, played, nn.net, sm.totals.n);
    // きょうの行があるのは、前の控えのあとで解いた日だけ。無い日は、さいごの控えの数をそのまま見せる（開いただけでは動かない）
    var lastRow = rows[rows.length - 1] || null, isToday = !!lastRow && lastRow[0] === key, hi = lastRow ? lastRow[2] : 0, top;
    var prevHi = isToday ? (rows.length > 1 ? rows[rows.length - 2][2] : 0) : hi, prevRaw = isToday && rows.length > 1 ? rows[rows.length - 2][1] : 0;
    var series = rows.map(function (e) { return { date: e[0], x: keyNum(e[0]), v: e[2] }; });
    if (!isToday) series.push({ date: key, x: todayN, v: hi });   // グラフの右はしは きょう（線は横に のびるだけ。保存はしない）
    top = Math.max(NOBI.minTop, NOBI.perSkill * nn.bases, hi * 1.15);
    top = Math.ceil(top / (top > 1500 ? 500 : top > 600 ? 200 : 100)) * (top > 1500 ? 500 : top > 600 ? 200 : 100);
    m.nobi = {
      total: hi,                                                   // 子どもに見せる数（これまでの最高）
      // きょう ふえた分。きょう 10 問以上といて、きょうの実測が前の回より下がっていない日だけ
      // （最高に入るのが1日おくれるので、調子の出なかった日に「きょう +◯」と言わないように）
      today: isToday && sm.today.n >= 10 && nn.net >= prevRaw ? hi - prevHi : 0,
      count: nn.items.length, slowCount: nn.slow.length, bases: nn.bases,
      items: nn.items, slow: nn.slow,
      series: series,
      top: top,
      moving: false                                                // さいごの7日に ふえたか（ふえていない子に、止まった絵を何週間も見せない）
    };
    var weekAgo = 0;
    series.forEach(function (e) { if (e.x <= todayN - 7) weekAgo = e.v; });
    m.nobi.moving = hi > weekAgo;
    // 「はやく なった けいさん ◯こ」も、おそく なった計算の数を差し引く（ゆれだけの子に「12こ」と言わない）。カードは多くても3つ
    // ならびは、カードに出す「◯びょう ちぢんだ」の大きい順（割合の順にすると「のびた じゅんに」と書いた下で 0.9 → 1.8 とならび、まちがいに見える）
    function cut(it) { return Math.round(it.before / 100) - Math.round(it.now / 100); }
    var shown = nn.items.filter(function (it) { return it.before - it.now >= NOBI.showGainMs && cut(it) >= 2; }).sort(function (a, b) { return (cut(b) - cut(a)) || (b.pt - a.pt); });
    var back = nn.slow.filter(function (it) { return it.now - it.before >= NOBI.showGainMs; });
    m.gainCount = NOBI.net ? Math.max(0, shown.length - back.length) : shown.length;
    m.gains = (kanji ? shown.filter(function (it) { return !isBase(it.id); }).concat(shown.filter(function (it) { return isBase(it.id); })) : shown).slice(0, Math.min(3, Math.max(m.gainCount, shown.length ? 1 : 0)));
    // きょう といて ちぢんだ計算が入っていなければ、いちばん下の1枚と入れかえる（きのうまでの控えと いまの速さがちがう＝きょう といた）
    var prevSnap = null, freshGain = null;
    store.snaps.forEach(function (q) { if (q.d < key) prevSnap = q; });
    if (sm.today.n > 0 && m.gains.length) {
      freshGain = shown.filter(function (it) { return !prevSnap || prevSnap.s[it.id] !== msOf(it.id); })[0];
      if (freshGain && m.gains.indexOf(freshGain) < 0) { m.gains[m.gains.length - 1] = freshGain; m.gainMixed = true; }
    }
    // ホームの一言（小5）：受験の計算の伸びを先に。九九などの基礎は言わない（「この前：九九 1.4→1.1秒！」を自慢されても うれしくない）
    m.fast = shown.filter(function (it) { return !isBase(it.id); }).sort(function (a, b) { return (EXAM_OF[b.id] ? 1 : 0) - (EXAM_OF[a.id] ? 1 : 0) || cut(b) - cut(a); })[0] || null;
    function msOf(id) { for (var j = 0; j < sm.skills.length; j++) if (sm.skills[j].id === id) return sm.skills[j].ms; return null; }

    // はやさのページの「スタートの はやさ」：のびポイントが まだ 0 のあいだに出す、これから くらべる元を3つ。
    // はじめの速さ（baseMs）が決まった計算から（多く解いた順）。足りなければ、3問以上といた計算の いまの速さ
    // 上の「はじめ → いま」に出した計算は のぞく（同じ計算が「はやく なった」と「ここから スタート！」の両方に出ない）
    m.starts = sm.skills.filter(function (s) { return (s.baseMs > 0 || (s.ms > 0 && s.n >= 3)) && !m.gains.some(function (g) { return g.id === s.id; }); })
      .sort(function (p, q) { return ((q.baseMs > 0 ? 1 : 0) - (p.baseMs > 0 ? 1 : 0)) || q.n - p.n; }).slice(0, 3)
      .map(function (s) { return { id: s.id, name: s.short || s.name, sec: (s.baseMs || s.ms) + keyMs * (s.tk > 0 ? s.tk : 1.8) }; });

    // ---- スキル
    var groups = [], gmap = {}, byId = {}, stars = starBook(store.g, sm, played);
    var GR = (Lr.GROUPS || []);
    shown.forEach(function (it) { byId[it.id] = it; });
    sm.skills.forEach(function (s) {
      var type = keyMs * (s.tk > 0 ? s.tk : 1.8);
      var it = { id: s.id, name: s.name, short: s.short || s.name, stars: s.stars | 0, bolt: s.bolt | 0, polish: !!s.polish, recent: s.recent || { n: 0, ok: 0 }, n: s.n, acc: s.acc,
        sec: s.ms != null ? s.ms + type : null, targetSec: s.targetMs + type, ms: s.ms, targetMs: s.targetMs, gain: byId[s.id] || null, next: nextStar(s) };
      var gi = gmap[s.group];
      if (!gi) {
        var def = null;
        for (var j = 0; j < GR.length; j++) if (GR[j].id === s.group) def = GR[j];
        gi = gmap[s.group] = { id: s.group, name: def ? def.name : '', items: [], order: def ? GR.indexOf(def) : 99 };
        groups.push(gi);
      }
      gi.items.push(it);
    });
    // 小5は 受験 → 分数 → 小数 → 整数 → きほん の順（知りたいものが2画面ぶん下に うもれていた）
    groups.sort(function (p, q) { return kanji ? q.order - p.order : p.order - q.order; });
    m.skills = groups;
    var sc = [0, 0, 0, 0];
    sm.skills.forEach(function (s) { sc[clamp(s.stars | 0, 0, 3)]++; });
    m.starCount = sc[1] + sc[2] * 2 + sc[3] * 3;
    m.skillCount = sm.skills.length;
    m.mastered = { n: sc[1] + sc[2] + sc[3], seen: sm.skills.length, gold: sc[3], bolts: sm.skills.filter(function (s) { return s.bolt > 0; }).length };
    // できるようになった計算：前は 90% を切っていた・遅かった計算が、基準を こえたものだけ（はじめから できていた計算は known ＝ 確認ずみ）
    m.got = { list: [], today: 0, week: 0, known: (sm.known || []).length };
    (sm.gained || []).forEach(function (g) {
      var it = null, age = todayN - keyNum(g.day);
      sm.skills.forEach(function (s) { if (s.id === g.id) it = s; });
      if (!it) return;
      // 8問か9問のうち1問まちがえただけ（88%・89%）の計算は、「だめだった」とは言わない：「88% → 90%」を見せられても、前から できていたと思うだけ。確認ずみに入れる
      if (g.by === 'acc' && g.was > GOT_FROM) { m.got.known++; return; }
      m.got.list.push({ id: g.id, name: g.name, by: g.by, was: g.was != null ? Math.round(g.was * 100) : null, wasMs: g.wasMs > 0 ? g.wasMs + keyMs * (it.tk > 0 ? it.tk : 1.8) : null,
        now: it.recent && it.recent.n ? Math.round(it.recent.ok / it.recent.n * 100) : null, nowMs: it.ms > 0 ? it.ms + keyMs * (it.tk > 0 ? it.tk : 1.8) : null, day: g.day });
      if (age >= 0 && age < 7) m.got.week++;
      if (g.day === key) m.got.today++;
    });
    // 学年より上の計算（小2の わり算・何十の かけ算など）は「先取り中」。まだ習っていないので弱点に数えない。小5の基礎（九九・1けた2けたの整数）も、ふつうの回には出ないので分ける（ノートも おうちの人ページも、ここで分けたものを使う）
    m.weakSkills = (sm.weakSkills || []).filter(function (s) { return !s.low && !s.ahead && !isAhead(s.id, profile, grade); });
    m.low = (sm.weakSkills || []).filter(function (s) { return s.low; });
    m.ahead = sm.skills.filter(function (s) { return s.n >= 3 && s.recent.n > 0 && isAhead(s.id, profile, grade); }).sort(function (a, b) { return b.n - a.n; }).slice(0, 4)
      .map(function (s) { return { id: s.id, name: s.name, short: s.short || s.name, n: s.recent.n, ok: s.recent.ok }; });
    m.wrongs = wrongsOf(store, sm);
    m.starred = 0; m.starredToday = 0;                             // ★が1つでも付いたことのある計算の数（きょう はじめて付いた数）
    // あと少しで★がふえる計算を2つ：いまの正答率が 85% 以上で、あと3問以内のものだけ（1問も合っていない計算を「あと少し」と言わない）。少ない順（同じなら、よく解いているほう）。無ければ、見出しごと出さない
    m.almost = [];
    groups.forEach(function (g) {
      g.items.forEach(function (it) {
        if (it.stars > 0) { m.starred++; if (stars[it.id] && stars[it.id][1] === key && !stars[it.id][2]) m.starredToday++; }
        if (it.next.k > 0 && it.next.k <= ALMOST.k && it.recent.n >= ALMOST.n && it.recent.ok >= it.recent.n * ALMOST.acc) m.almost.push(it);
      });
    });
    m.almost = m.almost.sort(function (p, q) { return p.next.k - q.next.k || q.n - p.n; }).slice(0, 2);

    // ---- 表
    m.tables = buildTables(sm, grade, keyMs);
    var know = knowBook(store.g.know, sm, played, m.tables);
    m.lit = { n: 0, today: 0 };                                    // おぼえた ます（表ぜんぶの合計）
    m.tables.forEach(function (t) {
      var e = know.n[t.id];
      t.known = e[0]; t.can = know.c[t.id];                        // 見出しの数は「これまでの最高」（へらさない）
      m.lit.n += e[0];
      if (know.d === key) m.lit.today += e[0] - e[1];
    });
    // はじめより はやくなった だん（小2。スキルのページの ▲ と同じ決まり）
    m.tables.forEach(function (t) {
      if (t.id !== 'mul9') return;
      t.ups = {};
      if (!kanji) shown.forEach(function (it) { var d = /^mul_(\d)$/.exec(it.id); if (d) t.ups[d[1]] = 1; });
    });

    // ---- 受験の計算（小5）・同じ式の伸び（ゲームの結果が言ったもの）
    m.exam = kanji ? examOf(sm, shown, function (s) { return keyMs * (s.tk > 0 ? s.tk : 1.8); }) : null;
    m.grew = grewOf(profile, key, now);
    // 計算の名前で言ったものは、数字を いまのものにそろえる（すぐ下の札と ちがう数を出さない）。きょうの話でなければ、いまも「はじめより はやい」計算のときだけ
    var gs = m.grew && m.grew.skill;
    if (gs && byId[gs]) { m.grew.a = byId[gs].before; m.grew.b = byId[gs].now; }
    else if (gs && (!m.grew.today || nn.slow.some(function (it) { return it.id === gs; }))) m.grew = null;

    // ---- うでだめし（記録はゲームB「ほしのぼり」のタイムアタックで付く）
    var defs = Lr.drillsFor ? Lr.drillsFor(grade) : (Lr.DRILLS || []).filter(function (d) { return d.grade === (grade >= 5 ? 5 : 2); });
    m.drills = sm.drills.map(function (d) {
      var def = null;
      defs.forEach(function (x) { if (x.id === d.id) def = x; });
      return { id: d.id, name: d.name, best: d.best, medal: d.medal, history: d.history, count: def ? def.n : 0, medalMs: def ? def.medal : null };
    });
    m.drillDone = m.drills.filter(function (d) { return d.best; }).length;
    m.untried = (sm.untried || []).slice(); m.level = sm.level || 'auto';      // まだ出していない計算（おうちの人ページ）・自分で選んだ むずかしさ
    m.honban = kanji ? G.honban(profile) : null;                    // 本番 10問（mode 'honban'。最後まで打ってから判定。一発で合った数）

    // ---- にがて → こくふく（こくふくに近い順）
    var weakAll = (Array.isArray(sm.weakAll) ? sm.weakAll : sm.weak || []).map(function (x) {
      return { key: x.key, text: x.text, box: clamp(x.box | 0, 0, 5), left: x.left > 0 ? x.left : Math.max(1, 6 - (x.box | 0)), misses: x.misses | 0, stage: x.stage || ((x.box | 0) >= 3 ? 'near' : 'practice') };
    });
    weakAll.sort(function (p, q) { return (p.left - q.left) || (q.box - p.box) || (p.misses - q.misses); });
    m.weak = weakAll.filter(function (x) { return x.stage !== 'near'; });   // れんしゅう中（箱0〜2）
    m.near = weakAll.filter(function (x) { return x.stage === 'near'; });   // おぼえてきた（箱3〜5。日をあけて3回つづけて正解した）
    m.weakCount = sm.weakCount ? sm.weakCount.total : weakAll.length;
    m.cleared = sm.cleared.slice().reverse().map(function (x) { return { key: x.key, text: x.text, date: x.date }; });
    m.clearedToday = sm.cleared.filter(function (x) { return x.date === key; }).length;

    // ---- みてみてカード：きょう本当にあったことから1つ（順番は冒頭の決まり）。ほかは m.news（下の小さな札）
    var h = sm.highlight || { kind: 'none', text: '' }, sk = h.skill && Lr.skill ? Lr.skill(h.skill) : null, mm, card = null;
    var news = m.news = { medal: newMedal(m.drills, key), records: [], firsts: [], stars: 0, lit: m.lit.today, cleared: m.clearedToday, won: [], skills: [], star: null }, newStar = null;
    ['zuba', 'nobori'].forEach(function (id) {
      var r = G.gameRecord(profile, id, now);
      if (r.isNew) news.records.push({ game: id, score: r.best });
      else if (r.today > 0 && !r.last) news.firsts.push({ game: id, score: r.best });          // このゲームを はじめて遊んだ日
    });
    sm.skills.forEach(function (s) {
      var bk = stars[s.id];
      if (!bk || bk[1] !== key || bk[0] <= bk[2]) return;
      news.stars += bk[0] - bk[2];
      if (!newStar || bk[0] >= newStar.stars) newStar = { kind: 'star', skill: s.short || s.name, stars: bk[0] };
    });
    // きょう とり返した式・きょう はじめて会った計算（朝の控えとくらべる。はじめの日は ぜんぶ はじめてなので言わない）
    m.review = reviewOf(profile, sm, store.rev, key, now);
    news.star = newStar;
    news.won = m.review.won;
    if (store.rev && store.rev.k === key && sm.totals.days > 1) news.skills = sm.skills.filter(function (s) { return store.rev.s.indexOf(s.id) < 0; }).sort(function (p, q) { return q.n - p.n; })
      .map(function (s) { return { id: s.id, name: s.short || s.name }; });
    if (h.kind === 'speed' && (mm = /([\d.]+)\D+\u2192\s*([\d.]+)/.exec(h.text))) {
      card = { kind: 'speed', id: h.skill, skill: sk ? (sk.short || sk.name) : h.text.split(' ')[0], before: mm[1], after: mm[2] };
      // 「2.7 → 2.6」のような、表示で 0.1 秒だけの差は「はやく なった！」と言わない（はかりのゆれと見分けがつかない）
      if ((parseFloat(card.before) - parseFloat(card.after)) * 1000 < NOBI.showGainMs) card = null;
      // 「はやさ」のページで「はじめより おそく なった」に数えている計算を、同じ日に「はやく なった！」と言わない（2つのページで話が合わなくなる）
      else if (nn.slow.some(function (it) { return it.id === h.skill; })) card = null;
      // 小5：九九などの基礎は題にしない。きょう といて ちぢんだ受験の計算があれば、それを（「はじめ → いま」）
      if (kanji && !(card && EXAM_OF[card.id])) {
        var ex = shown.filter(function (it) { return EXAM_OF[it.id] && sm.today.n > 0 && (!prevSnap || prevSnap.s[it.id] !== msOf(it.id)); })[0];
        if (ex) card = { kind: 'speed', id: ex.id, skill: ex.name, before: sec1(ex.before), after: sec1(ex.now), base: 1 };
        else if (card && isBase(card.id)) card = null;
      }
    }
    m.cards = store.cards.filter(function (c) { return c.d < key; });  // 前の日のカード（新しい順）
    var speed = card, big = [], small = [], events = [], yest = m.cards[0] && todayN - keyNum(m.cards[0].d) <= 3 ? m.cards[0] : null, sort;
    if (!(sm.today.n > 0)) card = { kind: sm.totals.n > 0 ? 'rest' : 'new' };
    else {
      if (opts && typeof opts.events === 'function') { try { events = opts.events(now) || []; } catch (e) { events = []; } }
      if (m.grew && m.grew.today) big.push({ kind: 'grew', text: m.grew.q, before: sec1(m.grew.a), after: sec1(m.grew.b) });
      if (speed) big.push(speed);
      events.forEach(function (e) { (e.big ? big : small).push({ kind: 'event', ev: e.ev, s: e.s }); });
      if (news.medal) big.push({ kind: 'medal', skill: news.medal.name, medal: news.medal.medal, ms: news.medal.ms });
      if (news.records.length) big.push({ kind: 'record', game: news.records[0].game, score: news.records[0].score });
      if (newStar) big.push(newStar);
      if (news.cleared) big.push({ kind: 'cleared', text: m.cleared[0].text });
      if (news.lit > 0) big.push({ kind: 'lit', lit: news.lit, total: m.lit.n });
      if (news.won.length) small.push({ kind: 'event', ev: 'won', s: news.won[0].text });
      if (news.firsts.length) small.push({ kind: 'record', first: 1, game: news.firsts[0].game, score: news.firsts[0].score });
      sort = function (c) { return c.kind + (c.ev || c.first || ''); };   // 「はじめての きろく」の あくる日の「じこベスト」は、ゆずらない
      card = sm.totals.days <= 1 && news.firsts.length ? small.pop() : big.filter(function (c) { return !yest || sort(c) !== sort(yest); })[0] || big[0] || small[0] || { kind: 'count' };
    }
    m.mite = card;
    return m;
  };

  // その日にしか無い事実（ホームの札）。言えることだけを、うれしい順に。文は launcher/text.js の fact*
  G.facts = function (m) {
    var n = m.news, out = [], short = function (list) { return list.filter(function (w) { return String(w.text).length <= 12; })[0]; }, x;
    if (!(m.today.n > 0)) return out;
    if (n.cleared > 0 && (x = short(m.cleared.filter(function (c) { return c.date === m.dayKey; })))) out.push({ k: 'cleared', q: x.text });
    if (n.star) out.push({ k: 'star', s: n.star.skill, n: n.star.stars });
    if ((x = short(n.won))) out.push({ k: 'won', q: x.text });
    if (n.lit > 0) out.push({ k: 'lit', n: n.lit });
    if (n.skills.length) out.push({ k: 'new', s: n.skills[0].name });
    return out;
  };

  // うでだめし：きょう、前より上のメダルに はじめて届いたか → { name, medal, ms } か null
  function newMedal(drills, key) {
    var RANK = { bronze: 1, silver: 2, gold: 3 }, out = null;
    function rank(d, ms) { var q = d.medalMs; return !q || !(ms > 0) ? 0 : ms <= q.gold ? 3 : ms <= q.silver ? 2 : ms <= q.bronze ? 1 : 0; }
    drills.forEach(function (d) {
      if (!d.medal || !d.best) return;
      var before = 0, today = false;
      d.history.forEach(function (x) { if (x.date === key) today = today || x.ms <= d.best; else if (x.date < key) before = Math.max(before, rank(d, x.ms)); });
      if (today && RANK[d.medal] > before && (!out || RANK[d.medal] > RANK[out.medal])) out = { name: d.name, medal: d.medal, ms: d.best };
    });
    return out;
  }

  // おうちの人ページ用：この7日間（今の実測をそのまま出す。下がる日もある）
  G.week = function (profile, now) {
    now = nowOf(now);
    var m = G.model(profile, now), sm = m.sm, todayN = keyNum(m.dayKey), n = 0, ok = 0, days = 0, calc = 0;
    var keyMs = sm.keyMs || 400;
    sm.days.forEach(function (d) {
      var age = todayN - keyNum(d.date);
      if (age < 0 || age > 6) return;
      n += d.n; ok += num(d.first); days++; calc += d.n * num(d.avgMs);      // 正答率は、一発で正解した割合（model の today と同じ）
    });
    // 遊んだ時間：ゲームが sessions に残した長さ（sec）。古い記録で長さが無い回は「計算していた時間」（avgMs×n）で見積もる。
    // 数える範囲は、上の「解いた数」と同じ7日（きょうと、その前の6日。日付の境目は午前3時）。
    // 「いまから168時間前まで」で数えると、7日前の夕方の回の時間だけが入り、「1分あたり」が少なく出る
    var logged = 0, rough = 0, cnt = 0, noLen = 0;
    (Array.isArray(profile.sessions) ? profile.sessions : []).forEach(function (s) {
      if (!isObj(s) || !(s.t > 0)) return;
      var age = todayN - keyNum(dayKey(s.t));
      if (!(age >= 0 && age <= 6)) return;
      cnt++;
      if (s.sec > 0) logged += s.sec * 1000;
      else { noLen++; if (s.avgMs > 0 && s.n > 0) rough += s.avgMs * s.n; }
    });
    // 回の途中で iPad を閉じると、解いた数だけが残り、長さは残らない（32問で「1分」と出ていた）：解いていた時間より短くは言わない
    var ms = Math.max(logged + rough, calc), exact = cnt > 0 && noLen === 0 && ms <= logged + rough;
    // 時間がかかっている計算（目安とくらべて）
    var slow = [];
    sm.skills.forEach(function (s) {
      if (s.ms == null || s.n < 5 || !(s.ms > s.targetMs) || isAhead(s.id, profile, m.grade)) return;
      var type = keyMs * (s.tk > 0 ? s.tk : 1.8);
      slow.push({ id: s.id, name: s.name, sec: s.ms + type, targetSec: s.targetMs + type, ratio: s.ms / s.targetMs });
    });
    slow.sort(function (a, b) { return b.ratio - a.ratio; });
    // 何をどれだけ といたか：7日前までの さいごの控えとの差 ＝ ちょうど この7日間のぶん。控えが無ければ（始めて7日以内なら）ぜんぶ。控えはあるが問題数が無い（古い形）なら「これまで」
    var counts = countsOf(sm), old = null, has = false, first = todayN, kinds = [], pace = { up: 0, down: 0, plus: 0, minus: 0, flat: false, since: false };
    sm.days.forEach(function (d) { if (d.n > 0) first = Math.min(first, keyNum(d.date)); });
    gameData(profile, false).snaps.forEach(function (q) { if (todayN - keyNum(q.d) >= 7) old = q; });
    has = old ? isObj(old.q) : todayN - first < 7;
    function kindList() {
      return (m.grade >= 5 ? ['g5_base', 'g5_int', 'g5_dec', 'frac', 'pi', 'pct', 'inv', 'ratio'] : ['g2_basic', 'g2_2d', 'g2_kuku', 'g2_blank', 'g2_ahead']).filter(function (id) { return counts[id] > 0; })
        .map(function (id) { return { id: id, n: Math.max(0, counts[id] - (has && old ? num(old.q[id]) : 0)) }; });
    }
    kinds = kindList();
    // 控えのあと、その日のうちに もう1回あそんで ホームに もどらなかった子では、差が「解いた数」より大きくなる（305問 と 275問）。数が合わない週は「これまで」で出す
    if (has && old && kinds.reduce(function (a, x) { return a + x.n; }, 0) > n) { has = false; kinds = kindList(); }
    // そのうち受験の計算（ノートの「受験の計算」と同じ数え方）。控えに この数が無い（前の版の控え）あいだは null
    var exam = m.grade < 5 ? null : !old || !has ? counts.x9 : typeof old.q.x9 === 'number' ? Math.max(0, counts.x9 - old.q.x9) : null;
    // のびた計算：5〜9日前の控え（いちばん7日前に近いもの）と いまをくらべる。控えに無い計算と、控えとくらべた のびが無い計算は「はじめ」（baseMs）とくらべる
    var snaps = gameData(profile, false).snaps, ref = null, best = 1e9, gains = [], sinceBase = [];
    snaps.forEach(function (s) {
      var age = todayN - keyNum(s.d);
      if (age >= 5 && age <= 9 && Math.abs(age - 7) < best && Object.keys(s.s).length >= REF_SKILLS) { best = Math.abs(age - 7); ref = s; }
    });
    sm.skills.forEach(function (s) {
      if (!(s.ms > 0)) return;
      var type = keyMs * (s.tk > 0 ? s.tk : 1.8), b = ref ? ref.s[s.id] : 0;
      function gain(from, list, base) {
        if (!(from > 0) || (from - s.ms) / from * 100 < NOBI.min || from - s.ms < NOBI.showGainMs) return false;
        return !!list.push({ name: s.name, before: from + type, now: s.ms + type, rate: (from - s.ms) / from, base: base });
      }
      if (!gain(b, gains, false)) gain(s.baseMs, sinceBase, true);
      // ぜんたいでは速くなったか（のびポイントと同じ数え方。7日前の控えが無いあいだは「はじめ」とくらべる）
      var from = ref ? b : s.baseMs, up = from > 0 ? (from / s.ms - 1) * 100 : 0, down = from > 0 ? (s.ms / from - 1) * 100 : 0;
      if (up >= NOBI.min) { pace.up++; pace.plus += up; } else if (down >= NOBI.min) { pace.down++; pace.minus += down; }
    });
    pace.since = !ref;
    pace.flat = pace.up + pace.down > 0 && pace.plus <= pace.minus * NOBI.flat;
    function byRate(a, b) { return b.rate - a.rate; }
    gains = gains.sort(byRate).concat(sinceBase.sort(byRate));
    var cleared = sm.cleared.filter(function (c) { var a = todayN - keyNum(c.date); return a >= 0 && a <= 6; });
    return { n: n, ok: ok, acc: pct(ok, n), days: days, minutes: ms / 60000, exact: exact, perMin: ms > 0 ? n / (ms / 60000) : null,
      sessions: cnt, slow: slow.slice(0, 5), cleared: cleared, weakCount: m.weakCount, weak: m.weakSkills, low: m.low, ahead: m.ahead, wrongs: m.wrongs, mastered: m.mastered,
      parts: m.parts.week, today: m.parts.today, exam: exam, got: m.got, tables: m.tables, untried: m.untried,
      gains: gains.slice(0, 5), gainDays: ref ? todayN - keyNum(ref.d) : 0,
      pace: pace, kinds: kinds, kindsAll: !has,
      totals: m.totals, placing: !!sm.placing };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = G;
})();
