/*
 * KG.Pad / KG.Judge / KG.ProblemView — テンキー・判定・問題表示。
 * 仕様は docs/ARCHITECTURE.md の 5・4.1・4.2 と 11.2（第3版）・12.5（第4版）。見た目は shared/core.css の .kg-pad / .kg-problem。
 *
 * ゲームがやること（第4版の決まり。下に細部）:
 *   var r = judge.press(key, now);
 *   'form' のとき           pad.hint(r.light)（r.expected は光らせない。答えの一部を教えてしまうことがある）＋ 打つ順の案内の文
 *   毎フレーム              var k = judge.nudge(now); 返ってきたら1回だけ pad.hint(k)
 *   固まったとき            pad.hint(judge.assist(now))（assistAt と revealAt。judge.expected は直接読まない。行き止まりで null になる）
 *   'ok' のとき             form・nudge・助けで光らせたキーを消す（pad.hint(null)）。答えを見せている間だけ pad.hint(judge.assist(now))
 *
 * 契約に書かれていない細部（ここで決めたこと）:
 *
 * Pad
 * - mount(container, { layout, symbols, keyboard })。container は大きさの決まった要素にする（その中いっぱいに広がる）。
 *   キー（当たり判定）の大きさはコンテナから JS が計算する：72px 以上、--kg-key-max 以下、縦横比は 横1.4:縦1 〜 横1:縦1.25。
 *   3×72 より狭いコンテナでははみ出す（キーを 72px より小さくはしない）。
 * - 当たり判定はすき間なく敷き詰める。見た目の溝（--kg-pad-gap）はキーの内側に描く。
 *   テンキーのまわり 14px までの空振りも、いちばん近いキーとして拾う。
 * - 下段：記号なしは「0」が横いっぱい。'.' は左下、'/' は右下。片方だけのときは「0」が残り2列ぶんに広がる。
 * - KG.Pad.symbolsFor(profile)：KG.Learn があれば、その学年に出るスキル（KG.Learn.skillsFor）が使う記号。
 *   無ければ 3年生までは []、4年生からは ['.', '/']。
 * - onKey(fn) は fn(key, event) を pointerdown の中で同期的に呼ぶ。解除関数を返す。複数登録できる。
 * - setEnabled(false) の間は押しても何も起きない（沈みもしない）。0.4 秒以上続くと全体が薄くなる。
 * - hint(key)：そのキーを光らせる（null で消す）。judge.assist() の戻り値（{ key, cleared }）をそのまま渡してもよい。
 * - 追加: setLayout(layout) / setSymbols(list)（設定画面で学年や並びを変えたとき用。問題ごとには呼ばないこと）/ el / destroy()
 * - パソコンでの確認用にキーボードの 0〜9 . / でも打てる（opts.keyboard === false で無効）。
 *   文字入力欄にフォーカスがある間は拾わない。
 * - 音は鳴らさない（各ゲームが onKey の中で鳴らす）。
 *
 * Judge
 * - press(key, nowMs) の nowMs は省略すると performance.now()。戻り値には status のほか
 *   ok（status==='ok'）、count（受理済みの数）、typed（受理済みのキーの配列）も入る。
 * - 約分わすれ：分母が「約分前の分母」になりうる間は受理を続け、同じ値の分数を打ち終えたら 'unreduced'。
 *   約分前の分母として認めるのは、正解の分母の 2〜99 倍（999 まで）と、10・100・1000・10000（小数を分数に直したとき）。
 *   このため分数の答えでは、分母の打ちまちがいは「分の」を押した所でミスになることがある（1文字目では決まらない）。
 *   倍率に上限があるので、どんな数字も受理し続けて分母の枠に 32 と出たまま止まることはない。
 * - 'form'（第3版）：分数の「打ち方」のまちがい。計算は合っているかもしれないので、ミスに数えない
 *   （misses・wrong・quickFix・無視時間のどれにも影響しない。起きた回数は judge.form）。
 *     reason:'swap'    順番がちがう。入力を消す。expected は正解の分母の1文字目。
 *                      ・分子の数を打って「分の」を押した（その数が分母の候補＝正解の分母・約分前の分母でないとき）
 *                      ・分子 → 分母 と「分の」なしで打ちきった（3分の2 を 2 → 3）
 *                      ・約分していない分数を分子から打ちきった（第4版。1/4 + 1/4 の 4分の2 を 2 →「分の」→ 4）。下の「約分前を分子から」
 *                      ・何も打たずに「分の」から押した（light は null）
 *     reason:'slash'   「分の」を押し忘れた：分母を打ち終えたあと、続けてその分子の数字を打った（3分の2 を 3 → 2）。
 *                      余分な数字だけ捨てる（分母は残る）。expected は '/'。
 *                      約分前の分母でも同じ（6分の4 を 6 → 4。分母の 6 が残り、「分の」→ 4 で 'unreduced'）。
 *                      2けたの分子を続けて打ったとき（35分の12 を 3 → 5 → 1 → 2）は、2打目も 'form'（回数は1回のまま）。
 *     reason:'decimal' 小数で答えようとした：何も打っていない所で 0 か小数点を打った（分数の答えは 0 や小数点から始まらない）。
 *                      入力は空のまま。expected は正解の分母の1文字目（light は null）。小数点のあと 0.8 秒（Judge.DEC_MS）以内に
 *                      続けた数字も、同じ1回の続きとして受け流す（0.75 と打ちきっても、分母の枠に 7 や 5 が残らない）。
 *                      正解の分母の1文字目と同じ数字は、ふつうはいつ押しても分母として受け取る（小数をやめて分数を打ち始めた子の
 *                      じゃまをしない）。ただし「0 → ．」と打ったあとの続きで、それが正解を小数にしたときのその位の数字のときは
 *                      受け流す（第4版。0.875 の 8 を 8分の7 の分母として、0.1 の 1 を 10分の1 の分母として受け取らない。
 *                      小数第4位まで）。小数点だけを押した（指すべりかもしれない）あとと、とちゅうで「分の」を押したあと
 *                      （0 → ． →「分の」→ 8。分数を打ち直しはじめた）は、今までどおり受け取る。
 *   戻り値は { status:'form', reason, light, expected, got, entered（打ったキーの並び）}。
 *   light（第4版）＝光らせてよいキー。打ち方の案内が、まだ計算していない子に答えの一部を教えないためのもの：
 *     'slash' は '/'。正しい分子を打ち終えてからの 'swap'（＝計算は済んでいる）は正解の分母の1文字目。
 *     約分していない分数を分子から打ちきった 'swap' は、その子が打った約分前の分母の1文字目（1/4 + 1/4 に 2 →「分の」→ 4 なら 4。
 *     案内の文の「下の数」と同じ数を光らせる。約分した答えの分母（2）は、まだ教えない。押せば受理されて、4 →「分の」→ 2 で「やくぶん！」）。
 *     「分の」・0・小数点から打ち始めた（計算した証拠が無い）ときは null。答えを見せたあと（strict）は、いつも次のキー。
 *   ゲームは pad.hint(r.light) で光らせ（null なら消える）、「下の数 →『分の』→ 上の数」の案内を出す。コンボなどは減らさない
 *   （reason で文言を変えなくてよい。'decimal' のときに「分数で」と言い足すなら r.reason を見る）。
 *   expected は互換のために残してある（第3版と同じ値）。光らせるのには使わない。
 *   'swap' と分かるように、分子（と、それに続く分母）を先に打っている途中の数字は、分母の候補でなくても受理する
 *   （35分の12 を 1 → 2 →「分の」、15分の7 を 7 → 1 → 5）。
 *   見分けのつかない計算まちがい（正解 2分の1 に「1 →『分の』」）も 'form'（やさしい側に倒す）。
 *   分母がちがう・分子がちがうは、今までどおり 'miss'（分母のあとに分子と違う数字を打ったときの expected は '/'）。
 *   どちらにも読める並びは、次のように決めている：
 *     ・分母のあとの数字が「その分子の1文字目」なら、約分前の分母の続き（正解 2分の1 に 4 → 2。42 も約分前の分母）より
 *       'slash' を優先する（4分の2 を「分の」なしで打つ子のほうがずっと多い。42分の21 のつもりの子も、ミスにはならない）。
 *     ・分子 → 分母 の並びが、そのまま約分前の分母として成り立つとき（正解 2分の1 に 1 → 2。12分の6 かもしれない）は、
 *       約分前の分母として受け取る（'swap' にしない。分母の枠に 12 と出て、止まれば nudge が '/' を返す）。
 *     ・約分前を分子から（第4版）：打った並びを「分子 →『分の』→ 分母」と読むと正解と同じ値で（正解の 2 倍以上）、その分母が
 *       この式で自然に出てくる約分前の分母（式の分母・その積・通分した分母の約数）のときは、打ち終えた所で 'swap'
 *       （1/4 + 1/4 に 2 →「分の」→ 4、1/2 + 1/6 に 4 →「分の」→ 6）。入力を消して、打った約分前の分母の1文字目（4・6）を light に返す。
 *       これで正解になることはない（消して打ち直し。順に打てば 'unreduced' →約分して正解）。式（problem.parts）の分からない問題と、
 *       それ以外の並び（分母がちがう・分子がちがう・式から出てこない分母）は今までどおり 'miss'。
 *       分子のあとの「分の」は、分母が1けたのときだけ受理して次の1打を待つ（次の1打で 'swap' かミスかが必ず決まる）。
 *       分母が2けた以上のとき（10分の5 を 5 →「分の」→ 1 → 0）は「分の」の所で今までどおりミス
 *       （途中まで受理すると、5分の1 と答えた子が何も起きないまま待つことになるため）。
 *   「分の」の2度押しは 'ignored'（第4版。ミスにしない・入力も変えない。戻り値に reason:'repeat' が付く）。
 * - strict（true / false。はじめは false）：true の間は、正解の並びのとおりにだけ受け取る。約分前の分数や、分子から打っている途中の
 *   数字を受理しない（分子の1文字目から打ったら、その場で 'form' の swap。「分の」ぬけ・小数の 'form' は同じ）。
 *   答えを薄く見せたあとのためのもの：打ちかけを受理して表示すると、薄い答えがその字に隠れる。
 *   ProblemView.reveal() が、同じ problem から作った judge に自動で入れる（自分で描くゲームは、見せるときに judge.strict = true）。
 * - expected：次に打つべきキー。分母として成り立つ数（正解の分母、または約分前の分母）を打ち終えた状態では '/'。
 *   約分前の分母や分子を打っている途中は null（行き止まりかもしれない）。ゲームは直接読まずに assist() を使う。
 * - assist(nowMs)（第4版）：固まった子を助けるとき（par.assistAt / revealAt）に呼ぶ。戻り値は { key, cleared }。
 *     key      次に打つキー。正解したあと以外は null にならない。押せば必ず受理され、返るキーを順に押していけば必ず正解になる。
 *     cleared  打ちかけの入力を消したか。行き止まり（expected が null：10分の7 に 100 →「分の」→ 7 と打って止まった、
 *              分子から打ちかけて止まった、答えを見せたあとに約分前の打ちかけが残っている）のときだけ消して、正解の1文字目を返す。
 *              正しく打てている途中（10分の7 の 1 まで）や、分母を打ち終えた所（約分前の分母でも）は消さずに、次のキー（0 や '/'）を返す。
 *   消したときは、同じ problem を表示している ProblemView の表示も合わせ直す（Judge を view の表示中の problem から作っていれば自動。
 *   写しから作ったゲームは、cleared を見て view.setTyped(judge.count)）。ミス・form などの回数は変えない。
 *   pad.hint(judge.assist(now)) と書ける。何度呼んでもよい（2度目は消すものが無いので cleared は false）。
 *   nowMs は press に渡しているのと同じ時計（省略すると performance.now()）。
 * - nudge(nowMs)：分数の答えで、分母として成り立つ数を打ち終えてから 1.2 秒（Judge.NUDGE_MS）何も受理されていなければ '/'、
 *   それ以外は null。副作用なし（毎フレーム呼んでよい。返ってきたら pad.hint('/')）。
 *   nowMs は press に渡しているのと同じ時計（省略すると performance.now()）。
 * - 'order'・'unreduced'・'form' のあとは無視時間なし（すぐ打ち直せる）。'miss' のあとだけ 350ms 無視する。
 * - 正解が確定したあとの press は 'ignored'（ミス直後 350ms の間と、「分の」の2度押しも）。
 * - quickFix は正解確定時に決まる（ミスが1回だけで、そのミスから 700ms 以内に打ち直しを始めた）。
 * - 追加: typed（受理済みのキー。約分前の分数を打っている間は正解の並びと違う）/ done / keys /
 *         unreduced・order・form（起きた回数）/
 *         ignoreUntil（ミス直後の無視が明ける時刻。__KG.state().accepting を
 *         「now >= judge.ignoreUntil」にしておくと、ボットがこの間に打って空振りしない）。
 *   reset() は入力だけを戻す（misses などは残す）。
 *
 * ProblemView
 * - 答えの形は answer.keys と answer.split から決める（'/' があれば分数、split があれば「□ あまり □」）。
 * - □ が無く、parts の最後が「=」でなければ「=」を補ってから答えの枠を置く。
 *   answer.unit は □ が無いときだけ答えの枠の後ろに出す（□ があるときは parts に書かれたとおりに描く）。
 * - 答えの枠は、答えの文字数ぶんの幅を最初から取る（最低2文字ぶん）。打っても式が動かない。
 * - setTyped(n)：同じ problem から作った judge があれば、実際に打ったキー（約分前の分数など）を表示する。
 *   自分で渡すなら setTyped(judge.typed)（配列）。
 * - reveal() は、約分前の分数を打っている途中なら、その入力を消してから正しい答えを薄く見せる
 *   （同じ problem から作った judge の入力も reset() する。打ちかけが残ると薄い答えが隠れたままになるため）。
 *   見せたあとは、その judge を strict にする（約分前の分数などを受理しない。受理すると、打った字で薄い答えがまた隠れる）。
 * - 小さい文字（単位などの漢字・「あまり」・note の札）は、式を縮めても 15px より小さくしない（core.css）。
 * - note は式の右に札として、hint は reveal() のときに式の下に出す。reveal() しても式は動かない
 *   （下の余白に hint が入りきらない低いコンテナでは、最初から式を少し上に寄せておく）。
 *   長い hint は、式ではなく hint だけを縮めて幅に収める。
 *   hint の大きさは式の 0.36 倍。ただし長い式を縮めたときも、元の式の大きさの 0.2 倍（式の 0.7 倍まで）より小さくしない。
 * - 長い式は、コンテナの幅（高さが決まっていれば高さも）に収まるまで全体を縮める。コンテナが変われば合わせ直す。
 *   1行では数字が 32px より小さくなる式（幅のせまい式パネルに出した 3.14×19+3.14×11 など）は、かっこの外の ＋ − ＝ の前で
 *   2行に折る（.kg-problem-row.kg-two の中に .kg-p-line が2つ）。折っても 1.3 倍以上大きくならないなら折らない。
 *   折るのは高さの決まったコンテナだけ。1行のときの DOM（トークンが行の直下に並ぶ）は変えない。
 * - 演算子の '-' や '*' が来ても「−」「×」として描く。マイナス（U+2212）は同梱フォントの字形（3書体とも持っている）。
 * - form()：打ち方のまちがい（judge の 'form'）の見せ方。赤くせず、答えの枠を軽くゆらして、次に打つ所（分母の枠・横棒）を
 *   はずませ、表示を judge の入力に合わせ直す。同じ problem から作った judge が 'form' を返したときは自動で呼ばれるので、
 *   ゲームが呼ぶ必要はない（自分で judge の結果を見て呼んでもよい。続けて2回呼ばれても1回ぶんしか動かない）。
 * - 追加: show(problem, { animate:false }) / ok()（枠が光る）/ answerRect()（答えの枠の画面上の位置）/
 *         el / problem / typed / destroy()
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});

  function now() { return (typeof performance !== 'undefined' ? performance : Date).now(); }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // 飾りのアニメーション。Web Animations が使えなければ何もしない（動作には影響しない）
  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }

  function plainRect(r) {
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, x: r.left, y: r.top };
  }

  function prevent(e) { if (e.cancelable) e.preventDefault(); }
  function isDigit(k) { return k.length === 1 && k >= '0' && k <= '9'; }

  // 分数の答えなら { slash, den, num }、そうでなければ null
  function fractionOf(keys) {
    var slash = keys.indexOf('/');
    if (slash <= 0 || slash >= keys.length - 1 || keys.lastIndexOf('/') !== slash) return null;
    var d = keys.slice(0, slash);
    var n = keys.slice(slash + 1);
    if (!d.every(isDigit) || !n.every(isDigit)) return null;
    return { slash: slash, den: parseInt(d.join(''), 10), num: parseInt(n.join(''), 10) };
  }

  function isPrefix(a, b) {
    if (a.length > b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  // ================================================================== Judge

  var IGNORE_MS = 350;         // ミス直後、この間の入力は無視する
  var QUICK_MS = 700;          // ミスからこの時間内に打ち直しを始めて正解したら「指すべり」
  var MAX_DEN = 999;           // 約分前の分母として認める上限（下の 10 の累乗は別）
  var MAX_MULT = 99;           // 同じく倍率の上限
  var POW10 = [10, 100, 1000, 10000];
  var NUDGE_MS = 1200;         // 分母を打ち終えてからこの時間止まっていたら、「分の」を光らせる合図を返す
  var DEC_MS = 800;            // 小数で答えようとして「．」まで打ったあと、この時間内に続けた数字は、その続きとして受け流す
  var judgeOf = typeof WeakMap === 'function' ? new WeakMap() : null;   // problem → いちばん新しい judge
  var viewOf = typeof WeakMap === 'function' ? new WeakMap() : null;    // problem → それを表示している ProblemView

  var Judge = {
    IGNORE_MS: IGNORE_MS,
    QUICK_MS: QUICK_MS,
    NUDGE_MS: NUDGE_MS,
    DEC_MS: DEC_MS,

    create: function (problem) {
      var ans = (problem && problem.answer) || {};
      var keys = (ans.keys || []).map(String);
      var frac = fractionOf(keys);
      var denStr = frac ? keys.slice(0, frac.slash).join('') : '';      // 正解の分母・分子（数字の並び）
      var numStr = frac ? keys.slice(frac.slash + 1).join('') : '';
      // 「一の位から打った」を見るのは、2けた以上の整数の答えだけ
      var plainInt = keys.length >= 2 && keys.every(isDigit) && ans.split == null;
      var typed = [];
      var loose = false;       // 約分前の分数を打っている途中か
      var orderUsed = false;
      var missAt = -Infinity;
      var restartAt = null;    // ミスのあと、打ち直しを始めた時刻
      var lastOkAt = 0;        // 最後にキーを受理した時刻（nudge 用）
      var slashNext = false;   // 分母として成り立つ数を打ち終えていて、次は「分の」か
      var spill = '';          // 「分の」を押さずに打って捨てた分子の数字（2けたの分子を続けて打っても、2打目をミスにしない）
      var decAt = -Infinity;   // 小数で答えようとした（'decimal'）最後の1打の時刻
      var decDot = false;      // そのとき小数点まで打ったか（打っていれば、続く数字も小数の続きとみなす）
      var decZero = false;     // 直前の1打が、小数で答えようとした「0」か
      var decLead = false;     // 「0 → ．」と打ったか（小数で答えようとしているのが確か）
      var decPos = 0;          // 小数点のあと、何けた受け流したか

      // 約分前の分母として認める数（ヘッダ参照）。分数の答えのときだけ、最初に使うときに作る
      var looseDens = null;
      function looseDenoms() {
        if (looseDens) return looseDens;
        looseDens = [];
        for (var k = 2; k <= MAX_MULT && k * frac.den <= MAX_DEN; k++) looseDens.push(k * frac.den);
        POW10.forEach(function (v) {
          if (v > frac.den && v % frac.den === 0 && looseDens.indexOf(v) < 0) looseDens.push(v);
        });
        return looseDens;
      }

      // 打った並びが「約分前の同じ値の分数」になりうるか。0 = ならない、1 = 途中、2 = 打ち終えた
      function looseState(seq) {
        var s = seq.join('');
        var i = s.indexOf('/');
        var dens = looseDenoms();
        if (i < 0) {
          if (!/^[1-9]\d*$/.test(s)) return 0;
          for (var k = 0; k < dens.length; k++) {
            if (String(dens[k]).indexOf(s) === 0) return 1;
          }
          return 0;
        }
        var d = s.slice(0, i);
        var n = s.slice(i + 1);
        if (!/^[1-9]\d*$/.test(d) || !/^\d*$/.test(n)) return 0;
        var dv = parseInt(d, 10);
        if (dens.indexOf(dv) < 0) return 0;
        var want = String(frac.num * (dv / frac.den));
        if (want.indexOf(n) !== 0) return 0;
        return n === want ? 2 : 1;
      }

      // この式をふつうに計算すると出てくる「約分前の分母」の手がかり：式に出てくる整数、その2つずつの積、分母ぜんぶの最小公倍数。
      // （かけ算した分母・通分した分母・約分のとちゅうの分母は、どれもこのどれかの約数になる。）
      // 分数の出てこない式（小数 → 分数、時間の換算）は 10000 と 60 も手がかりにする。式の分からない問題（parts なし）では null
      var natBase;
      function naturalBase() {
        if (natBase !== undefined) return natBase;
        natBase = null;
        var parts = problem && Array.isArray(problem.parts) ? problem.parts : [];
        if (!parts.length) return natBase;
        var nums = [];
        var dens = [];
        function add(v, isDenom) {
          v = /^\d+$/.test(String(v)) ? parseInt(v, 10) : 0;
          if (!(v >= 1 && v <= 9999)) return;
          nums.push(v);
          if (isDenom) dens.push(v);
        }
        parts.forEach(function (t) {
          if (!t) return;
          if (t.t === 'f') { add(t.n); add(t.d, true); if (t.w != null) add(t.w); }
          else if (t.t === 'n') add(t.v);
        });
        var base = nums.slice();
        for (var a = 0; a < nums.length; a++) for (var b = a + 1; b < nums.length; b++) base.push(nums[a] * nums[b]);
        if (dens.length) {
          var all = dens.reduce(function (x, y) { var g = x, h = y; while (h) { var r = g % h; g = h; h = r; } return x / g * y; }, 1);
          if (all <= 99999) base.push(all);
        } else base.push(10000, 60);
        natBase = base;
        return natBase;
      }

      // s で始まる数字の並びに、この式で自然に出てくる約分前の分母があるか（true / false。式が分からなければ null）
      function naturalDen(s) {
        var base = naturalBase();
        if (!base) return null;
        return looseDenoms().some(function (d) {
          return String(d).indexOf(s) === 0 && base.some(function (v) { return v % d === 0; });
        });
      }

      // 分母として成り立つ数（正解の分母、または約分前の分母）か
      function isDen(s) {
        return s === denStr || (/^[1-9]\d*$/.test(s) && looseDenoms().indexOf(parseInt(s, 10)) >= 0);
      }

      // 分母 s に合う分子の数字（正解の分母なら正解の分子、約分前の分母ならそれに合わせた分子）
      function numFor(s) {
        return s === denStr ? numStr : String(frac.num * (parseInt(s, 10) / frac.den));
      }

      // 分子から打っているか。seq = いま打ったキーまでの並び（そのままでは受理できなかったもの）
      //   'num'   分子（と、それに続く分母）を先に打っている途中。打ち終えた所で 'swap' にするために受理しておく
      //   'swap'  分子を打って「分の」を押した／分子 → 分母 と「分の」なしで打ちきった（そのあと「分の」を押した、も）
      function formState(seq) {
        var s = seq.join('');
        var i = s.indexOf('/');
        if (i < 0) return s === numStr + denStr ? 'swap' : (numStr + denStr).indexOf(s) === 0 ? 'num' : null;
        var head = s.slice(0, i);
        if (i !== s.length - 1 || (head !== numStr && head !== numStr + denStr)) return null;
        return isDen(head) ? null : 'swap';
      }

      // その数が、この式で自然に出てくる約分前の分母か（式が分からなければ false）
      function isNaturalDen(dv) {
        var base = naturalBase();
        return !!base && looseDenoms().indexOf(dv) >= 0 && base.some(function (v) { return v % dv === 0; });
      }

      // 約分していない分数を分子から打ったか。seq（「分の」を含む並び）を「分子 / 分母」と読むと、正解の k 倍（k は 2 以上）で、
      // その分母がこの式で自然に出てくる約分前の分母になっているとき：
      //   'full'  分母まで打ち終えた（→ 'swap'）
      //   'bar'   分子を打って「分の」を押した所。分母が1けたのときだけ（次の1打で 'swap' かミスかが決まるので、行き止まりを作らない）
      function swappedLoose(seq) {
        var s = seq.join('');
        var i = s.indexOf('/');
        if (i <= 0 || !(frac.num > 0)) return null;
        var x = s.slice(0, i);
        var y = s.slice(i + 1);
        if (!/^[1-9]\d*$/.test(x) || !/^\d*$/.test(y)) return null;
        var k = parseInt(x, 10) / frac.num;
        if (k < 2 || k !== Math.floor(k) || !isNaturalDen(k * frac.den)) return null;
        var d = String(k * frac.den);
        return y === d ? 'full' : y === '' && d.length === 1 ? 'bar' : null;
      }

      // key が、正解を小数にしたときの小数第 (pos + 1) 位の数字か（切り捨てても四捨五入しても。小数第4位まで）
      function decimalDigit(key, pos) {
        if (pos > 3) return false;
        var v = frac.num * Math.pow(10, pos + 1) / frac.den;
        return key === String(Math.floor(v + 1e-9) % 10) || key === String(Math.round(v) % 10);
      }

      // 同じ problem を表示している ProblemView（この judge がいちばん新しいときだけ）
      function boundView() {
        var v = viewOf && problem && typeof problem === 'object' ? viewOf.get(problem) : null;
        return v && v.problem === problem && judgeOf.get(problem) === j ? v : null;
      }

      // 入力を入れかえたあとの後始末（外から見える typed / count と、次が「分の」かどうか）
      function setInput(list, isLoose) {
        typed = list;
        loose = isLoose;
        j.typed = typed;
        j.count = typed.length;
        spill = '';
        slashNext = !!frac && typed.length > 0 && typed.indexOf('/') < 0 && isDen(typed.join(''));
      }

      function clearInput() { setInput([], false); }

      function result(status, extra) {
        var r = extra || {};
        r.status = status;
        r.ok = status === 'ok';
        if (r.done === undefined) r.done = false;
        r.count = typed.length;
        r.typed = typed;
        return r;
      }

      function accept(key, t, isLoose) {
        if (typed.length === 0 && j.misses > 0 && restartAt == null) restartAt = t;
        typed.push(key);
        lastOkAt = t;
        decDot = decZero = decLead = false;
        setInput(typed, !!isLoose);
      }

      // 打ち方のまちがい。ミスにしない（misses・missAt・restartAt に触らない）。keep = 残す入力。
      // again = 同じ1回のまちがいの続き（回数を数え直さない）。
      // light = 光らせてよいキー（計算が済んでいる証拠があるときだけ。無ければ null）。答えを見せたあと（strict）は隠すものが無いので、いつも次のキー
      function formResult(reason, key, at, keep, expected, again, light) {
        var entered = typed.concat(key);
        if (!again) j.form++;
        setInput(keep, !isPrefix(keep, keys));     // 残した分母が約分前のものなら、約分前を打っている途中のまま
        if (j.strict && !loose) light = keys[typed.length];
        var r = result('form', { reason: reason, expected: expected, light: light == null ? null : light, got: key, index: at, entered: entered });
        // 同じ problem を表示している ProblemView があれば、表示を合わせ直して軽くゆらす（見た目の失敗で判定を止めない）
        var v = boundView();
        if (v) {
          try { v.form(r); } catch (e) { /* 表示だけの問題 */ }
        }
        return r;
      }

      var j = {
        keys: keys,
        count: 0,
        typed: typed,
        misses: 0,
        wrong: [],             // [{ at, key }] ミスになったキーと、その位置
        quickFix: false,
        unreduced: 0,
        order: 0,
        form: 0,
        done: false,
        strict: false,
        ignoreUntil: 0,

        press: function (key, nowMs) {
          key = String(key);
          var t = typeof nowMs === 'number' ? nowMs : now();
          if (j.done || t - missAt < IGNORE_MS) return result('ignored');
          if (j.strict && loose) clearInput();      // 答えを見せたあとに、打ちかけの約分前の入力を持ち越さない
          var at = typed.length;

          if (frac) {
            // 「分の」の2度押し：何もしない（ミスにしない。入力もそのまま）
            if (key === '/' && at > 0 && typed[at - 1] === '/') return result('ignored', { reason: 'repeat' });
            // 小数で答えようとしている最中（0 → ． と打ったあと、DEC_MS 以内に続けた数字）：正解の分母の1文字目と同じ数字でも、
            // それが正解を小数にしたときのその位の数字なら、小数の続きとして受け流す（0.875 の 8 を、8分の7 の分母として受け取らない）
            if (at === 0 && key === keys[0] && decLead && decDot && t - decAt <= DEC_MS && decimalDigit(key, decPos)) {
              decPos++;
              decAt = t;
              return formResult('decimal', key, at, [], keys[0], true, null);
            }
          }

          if (!loose && key === keys[at]) {
            accept(key, t, false);
            if (typed.length < keys.length) return result('ok', { index: at });
            j.done = true;
            j.quickFix = j.misses === 1 && restartAt != null && restartAt - missAt <= QUICK_MS;
            return result('ok', { done: true, index: at });
          }

          if (frac) {
            var digit = isDigit(key);
            if (slashNext && digit) {
              // 「分の」ぬけ：分母を打ち終えて、続けてその分子の数字を打った（3分の2 を 3 → 2、約分前の 6分の4 を 6 → 4）。
              // 分母は残して、余分な数字だけ捨てる。約分前の分母の続き（4 → 42）として受け取るより先に見る
              var want = numFor(typed.join(''));
              var cont = !!spill && want.indexOf(spill + key) === 0;      // 2けたの分子の2打目（1打目と同じ1回のまちがい）
              // ただし、この式で自然に出てくる約分前の分母の続きでもあるとき（3/7 ÷ 6/7 の 42分の21 を 4 → 2）は、分母の続きとして受け取る
              if (cont || (want.indexOf(key) === 0 && naturalDen(typed.join('') + key) !== true)) {
                var more = cont ? spill + key : key;
                var fr = formResult('slash', key, at, typed, '/', cont, '/');
                spill = more;
                return fr;
              }
            }
            if (at === 0) {
              // 分数の始まりにならない1打：「分の」から押した／小数で答えようとした（0・小数点と、それに続けた数字）。
              // どちらも計算した証拠が無いので、キーは光らせない（light は null。案内の文だけ）
              // 「分の」を押したら、小数で答えようとしている最中とはみなさない（0 →「分の」→ ． や 0 → ． →「分の」のあとの
              // 分母の1文字目を、小数の続きとして受け流さない）
              if (key === '/') { decZero = decLead = false; return formResult('swap', key, at, [], keys[0], false, null); }
              if (key === '0' || key === '.' || (digit && decDot && t - decAt <= DEC_MS)) {
                var same = t - decAt <= DEC_MS;
                if (!same) decDot = false;
                if (key === '.') { decDot = true; decLead = decZero; decPos = 0; }
                else if (decDot) decPos++;
                decZero = key === '0' && !decDot;
                decAt = t;
                return formResult('decimal', key, at, [], keys[0], same, null);
              }
              // 答えを見せたあとは、分子の1文字目を打った所で順番を教える（打ちかけを画面に出して、薄い答えを隠さない）
              if (j.strict && key === numStr[0]) return formResult('swap', key, at, [], keys[0], false, keys[0]);
            }
            if (!j.strict) {
              var seq = typed.concat(key);
              var str = seq.join('');
              var st = looseState(seq);
              // 分子 → 分母 と「分の」なしで打ちきった（3分の2 を 2 → 3）。その並びが約分前の分母（の途中）にも見えるときは、
              // この式で自然に出てくる分母でなければ 'swap'。式が分からないときは、約分前の分母として受け取っておく
              if (st === 1 && digit && str === numStr + denStr && naturalDen(str) === false) return formResult('swap', key, at, [], keys[0], false, keys[0]);
              if (st === 1) {
                accept(key, t, true);
                return result('ok', { index: at, loose: true });
              }
              if (st === 2) {
                // 値は合っている。ミスにせず、約分して打ち直してもらう
                j.unreduced++;
                var entered = typed.concat(key);
                clearInput();
                return result('unreduced', { entered: entered });
              }
              var how = formState(seq);
              if (how === 'num') {
                accept(key, t, true);
                return result('ok', { index: at, loose: true });
              }
              if (how === 'swap') return formResult('swap', key, at, [], keys[0], false, keys[0]);
              // 約分していない分数を分子から打った（1/4 + 1/4 の 4分の2 を 2 →「分の」→ 4）
              var sw = swappedLoose(seq);
              // 光らせるのは、その子が打った約分前の分母の1文字目（案内の文の「下の数」と同じ数。約分した答えの分母は、まだ教えない）
              if (sw === 'full') return formResult('swap', key, at, [], keys[0], false, str.charAt(str.indexOf('/') + 1));
              if (sw === 'bar') {
                accept(key, t, true);
                return result('ok', { index: at, loose: true });
              }
            }
          }

          if (plainInt && at === 0 && !orderUsed && key === keys[keys.length - 1] && key !== keys[0]) {
            // 筆算のくせで一の位から打った。1問に1回だけ見のがす
            orderUsed = true;
            j.order++;
            return result('order');
          }

          var expected = loose ? null : keys[at];
          j.misses++;
          j.wrong.push({ at: at, key: key });
          missAt = t;
          j.ignoreUntil = t + IGNORE_MS;
          restartAt = null;
          decDot = decZero = decLead = false;
          clearInput();
          return result('miss', { expected: expected, got: key, index: at });
        },

        reset: function () {
          clearInput();
          j.done = false;
        },

        // 固まった子を助ける：打ちかけの入力が行き止まりなら消して、次に打つキーを返す（ヘッダ参照）
        assist: function (nowMs) {
          if (j.done) return { key: null, cleared: false };
          var cleared = false;
          if (typed.length && ((j.strict && loose) || j.expected == null)) {
            clearInput();
            cleared = true;
          }
          decDot = decZero = decLead = false;       // 小数の続きとして受け流している最中でも、返したキーは必ず受け取る
          if (cleared) {
            lastOkAt = typeof nowMs === 'number' ? nowMs : now();
            var v = boundView();
            if (v) {
              try { v.form(); } catch (e) { /* 表示だけの問題 */ }
            }
          }
          var k = j.expected;
          return { key: k == null ? null : k, cleared: cleared };
        },

        nudge: function (nowMs) {
          // 分子 → 分母 と「分の」なしで打ちきって止まっているときも '/'（押すと 'form' の swap になって、打つ順を教えられる）
          if (j.done || !(slashNext || (frac && loose && typed.join('') === numStr + denStr))) return null;
          var t = typeof nowMs === 'number' ? nowMs : now();
          return t - lastOkAt >= NUDGE_MS ? '/' : null;
        },
      };

      Object.defineProperty(j, 'expected', {
        enumerable: true,
        get: function () {
          if (j.done) return null;
          if (!loose && isPrefix(typed, keys)) return keys[typed.length];
          return slashNext ? '/' : null;
        },
      });

      if (judgeOf && problem && typeof problem === 'object') judgeOf.set(problem, j);
      return j;
    },
  };

  // ================================================================== Pad

  var DIGITS = {
    phone: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    calc: ['7', '8', '9', '4', '5', '6', '1', '2', '3'],
  };
  var SYMBOLS = ['.', '/'];    // '.' は左下、'/' は右下
  var SYM_LABEL = { '.': '．', '/': '分の' };
  var SYM_ARIA = { '.': '小数点', '/': '分の' };
  var MIN_KEY = 72;
  var MIN_PRESS = 80;          // 一瞬のタップでも押した見た目が見える最短時間（ms）
  var EDGE_REACH = 14;         // テンキーの外側、ここまでの空振りは近いキーとして拾う（px）

  function cleanSymbols(list) {
    return SYMBOLS.filter(function (k) { return !!list && list.indexOf(k) >= 0; });
  }

  function symbolsFor(profile) {
    var grade = profile && typeof profile.grade === 'number' ? profile.grade : 2;
    var L = KG.Learn;
    if (L && typeof L.skillsFor === 'function') {
      try {
        var set = [];
        L.skillsFor(grade).forEach(function (s) {
          (s && Array.isArray(s.symbols) ? s.symbols : []).forEach(function (k) { if (set.indexOf(k) < 0) set.push(k); });
        });
        return cleanSymbols(set);
      } catch (e) { /* 下の既定値を使う */ }
    }
    return grade >= 4 ? ['.', '/'] : [];
  }

  function mountPad(container, opts) {
    opts = opts || {};
    var layout = DIGITS[opts.layout] ? opts.layout : 'phone';
    var enabled = true;
    var listeners = [];
    var keyEls = Object.create(null);   // key -> button（いま出ているキーだけ）
    var symEls = {};                    // '.' と '/' のボタン（出ていないときも持っておく）
    var pressed = new Map();            // pointerId -> button
    var hinted = null;
    var fxToken = 0;
    var ro = null;

    var root = el('div', 'kg-pad');

    function makeKey(cls) {
      var b = el('button', 'kg-key' + (cls ? ' ' + cls : ''));
      b.type = 'button';
      b.tabIndex = -1;
      var face = el('span', 'kg-key-face');
      var label = el('span', 'kg-key-label');
      var fx = el('span', 'kg-key-fx');
      face.appendChild(label);
      face.appendChild(fx);
      b.appendChild(face);
      b._label = label;
      b._fx = fx;
      b._n = 0;                          // 押している指の数
      b._at = 0;
      return b;
    }

    for (var d = 0; d <= 9; d++) {
      var digit = String(d);
      var b = makeKey(d === 0 ? 'kg-key-zero' : '');
      b.setAttribute('data-kg-key', digit);
      b._label.textContent = digit;
      keyEls[digit] = b;
    }
    SYMBOLS.forEach(function (k) {
      var s = makeKey('kg-key-sym kg-key-off');
      if (k === '.') s._label.appendChild(el('span', 'kg-key-dot'));
      else s._label.textContent = SYM_LABEL[k];
      s.setAttribute('aria-label', SYM_ARIA[k]);
      symEls[k] = s;
    });

    function arrange() {
      DIGITS[layout].forEach(function (k) { root.appendChild(keyEls[k]); });
      root.appendChild(symEls['.']);
      root.appendChild(keyEls['0']);
      root.appendChild(symEls['/']);
      root.setAttribute('data-kg-layout', layout);
    }

    function setLayout(name) {
      if (!DIGITS[name] || name === layout) return;
      layout = name;
      arrange();
    }

    function setSymbols(list) {
      var want = cleanSymbols(list);
      SYMBOLS.forEach(function (k) {
        var s = symEls[k];
        var on = want.indexOf(k) >= 0;
        if (on === !!keyEls[k]) return;
        if (on) {
          s.setAttribute('data-kg-key', k);
          s.classList.remove('kg-key-off');
          keyEls[k] = s;
        } else {
          if (s === hinted) hint(null);
          s.removeAttribute('data-kg-key');
          s.classList.add('kg-key-off');
          delete keyEls[k];
        }
      });
      // 「0」は記号キーの無い側へ広がる（CSS が data-kg-sym を見て列を決める）
      root.setAttribute('data-kg-sym', keyEls['.'] ? (keyEls['/'] ? 'both' : 'left') : (keyEls['/'] ? 'right' : 'none'));
    }

    // コンテナの大きさからキーの大きさを決める。数字の大きさなどは CSS が --kg-key-s から計算する
    function fit() {
      var w = root.clientWidth;
      var h = root.clientHeight;
      if (!(w > 0 && h > 0)) return;      // 非表示の間は触らない
      var max = parseFloat(getComputedStyle(root).getPropertyValue('--kg-key-max')) || 140;
      var kw = Math.max(MIN_KEY, Math.min(max, Math.floor(w / 3)));
      var kh = Math.max(MIN_KEY, Math.min(max, Math.floor(h / 4)));
      kw = Math.min(kw, Math.round(kh * 1.4));
      kh = Math.min(kh, Math.round(kw * 1.25));
      root.style.setProperty('--kg-key-w', kw + 'px');
      root.style.setProperty('--kg-key-h', kh + 'px');
      root.style.setProperty('--kg-key-s', Math.min(kw, kh) + 'px');
    }

    // ---- 押した見た目

    function press(btn, id) {
      if (pressed.has(id)) release(id);   // 離した知らせが来なかった指の後始末
      pressed.set(id, btn);
      btn._n++;
      btn._at = now();
      btn.classList.add('kg-pressed');
    }

    function unpress(btn) {
      if (btn._n > 0 && --btn._n > 0) return;   // 別の指がまだ押している
      var left = MIN_PRESS - (now() - btn._at);
      if (left > 0) setTimeout(function () { if (btn._n <= 0) btn.classList.remove('kg-pressed'); }, left);
      else btn.classList.remove('kg-pressed');
    }

    function release(id) {
      var btn = pressed.get(id);
      if (!btn) return;
      pressed.delete(id);
      unpress(btn);
    }

    function releaseAll() {
      Array.from(pressed.keys()).forEach(release);
    }

    function emit(k, e) {
      var ls = listeners.length === 1 ? listeners : listeners.slice();
      for (var i = 0; i < ls.length; i++) ls[i](k, e);
    }

    // テンキーのすぐ外側を押したとき用：いちばん近いキー（遠ければ null）
    function nearestKey(x, y) {
      var best = null;
      var bestD = Infinity;
      for (var k in keyEls) {
        var r = keyEls[k].getBoundingClientRect();
        var dx = Math.max(r.left - x, 0, x - r.right);
        var dy = Math.max(r.top - y, 0, y - r.bottom);
        var dist = Math.max(dx, dy);
        if (dist < bestD) { bestD = dist; best = keyEls[k]; }
      }
      return bestD <= EDGE_REACH ? best : null;
    }

    // ---- 入力。イベント委譲で受け、指ごとに独立に処理する（setPointerCapture は使わない）

    function onDown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var t = e.target;
      var btn = t && t.closest ? t.closest('.kg-key') : null;
      if (!btn && t === root) btn = nearestKey(e.clientX, e.clientY);
      if (!btn || !btn.hasAttribute('data-kg-key')) return;
      if (e.pointerType === 'mouse') e.preventDefault();      // フォーカスの枠や文字選択を出さない
      e.__kgTap = root;            // テンキーを KG.Platform.onTap の付いた要素の中に置いても、外側は反応させない
      if (!enabled) return;
      press(btn, e.pointerId);
      emit(btn.getAttribute('data-kg-key'), e);
    }

    function onUp(e) { release(e.pointerId); }

    function onKeyDown(e) {
      if (!enabled || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      // 文字入力欄で打った数字を横取りしない（おうちの人メニューなど）
      if (e.target && e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
      var btn = keyEls[e.key];
      if (!btn || !root.getClientRects().length) return;      // 出ていないキー・表示されていないテンキー
      e.preventDefault();
      btn._n++;
      btn._at = now();
      btn.classList.add('kg-pressed');
      setTimeout(function () { unpress(btn); }, MIN_PRESS);
      emit(e.key, e);
    }

    root.addEventListener('pointerdown', onDown);
    // タッチの既定動作（click の合成・ダブルタップ判定・長押しメニュー）をテンキーの上では全部止める。
    // pointer イベントは touchstart を止めても届く
    root.addEventListener('touchstart', prevent, { passive: false });
    root.addEventListener('contextmenu', prevent);
    // 指を離す・キャンセルされるのはテンキーの外かもしれないので window で受ける
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    window.addEventListener('blur', releaseAll);
    if (opts.keyboard !== false) window.addEventListener('keydown', onKeyDown);

    // ---- 公開する操作

    function flash(k, kind) {
      var btn = keyEls[String(k)];
      if (!btn) return;
      var token = ++fxToken;
      btn._fx.style.background = kind === 'ng' ? 'var(--kg-ng)' : 'var(--kg-ok)';
      var a = anim(btn._fx, [{ opacity: 0.9 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' });
      if (a) a.onfinish = function () { if (token === fxToken) btn._fx.style.background = ''; };
      if (kind === 'ng') {
        // 面の transform は押下の沈み込みに使っているので、震えるのは文字だけ
        anim(btn._label, [
          { transform: 'translateX(0)' }, { transform: 'translateX(-12%)' }, { transform: 'translateX(10%)' },
          { transform: 'translateX(-6%)' }, { transform: 'translateX(0)' },
        ], { duration: 240, easing: 'ease-out' });
      }
    }

    function hint(k) {
      if (k && typeof k === 'object') k = k.key;     // judge.assist() の戻り値（{ key, cleared }）をそのまま渡せる
      if (hinted) hinted.classList.remove('kg-hint');
      hinted = k == null ? null : keyEls[String(k)] || null;
      if (hinted) hinted.classList.add('kg-hint');
    }

    function rectOf(k) {
      var btn = keyEls[String(k)];
      return btn ? plainRect(btn.getBoundingClientRect()) : null;
    }

    arrange();
    setSymbols(opts.symbols || []);
    container.appendChild(root);
    fit();
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(fit);
      ro.observe(root);
    }
    window.addEventListener('resize', fit);

    return {
      el: root,
      onKey: function (fn) {
        listeners.push(fn);
        return function () {
          var i = listeners.indexOf(fn);
          if (i >= 0) listeners.splice(i, 1);
        };
      },
      setEnabled: function (v) {
        enabled = !!v;
        root.classList.toggle('kg-disabled', !enabled);
      },
      setLayout: setLayout,
      setSymbols: setSymbols,
      flash: flash,
      hint: hint,
      rectOf: rectOf,
      destroy: function () {
        root.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true);
        window.removeEventListener('blur', releaseAll);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('resize', fit);
        if (ro) ro.disconnect();
        if (root.parentNode) root.parentNode.removeChild(root);
        listeners.length = 0;
      },
    };
  }

  // ================================================================== ProblemView

  var TWO_LINE_BELOW = 32;     // 1行だと数字がこの大きさ（px）より小さくなる式は、2行に折ることを考える
  var TWO_LINE_GAIN = 1.3;     // 折ると、これ以上大きくなるときだけ折る
  var OP_MAP = { '-': '−', '－': '−', '‐': '−', '*': '×', 'x': '×', '＋': '+', '＝': '=' };

  function opNode(v) {
    return el('span', 'kg-p-op', OP_MAP[v] || v);
  }

  function fracNode(n, d, w) {
    var wrap = el('span', 'kg-p-f');
    if (w != null && w !== '') wrap.appendChild(el('span', 'kg-p-fw', String(w)));
    var f = el('span', 'kg-frac');
    f.appendChild(el('span', 'kg-frac-n', String(n)));
    f.appendChild(el('span', 'kg-frac-bar'));
    f.appendChild(el('span', 'kg-frac-d', String(d)));
    wrap.appendChild(f);
    return wrap;
  }

  // 「の」「分」などの文字は小さく、% などの半角記号は少しだけ小さく
  function textNode(v, extra) {
    return el('span', (/^[\x20-\x7e]+$/.test(v) ? 'kg-p-xs' : 'kg-p-xt') + (extra ? ' ' + extra : ''), v);
  }

  function mountView(container) {
    var root = el('div', 'kg-problem');
    var row = el('div', 'kg-problem-row');
    root.appendChild(row);
    container.appendChild(root);

    var problem = null;
    var keys = [];
    var frac = null;             // 分数の答えのときだけ { slash, den, num }
    var cells = [];              // 正解のキー1つにつき1要素（数字の文字、分数の横棒）
    var boxes = [];
    var freeCells = [];          // 約分前の分数を打っている間だけ出す文字
    var ansEl = null;
    var numBox = null;
    var denBox = null;
    var barEl = null;
    var hintEl = null;
    var typed = 0;
    var scale = 1;
    var lineEls = null;          // 2行に折っているときだけ [1行目, 2行目]
    var heightFixed = false;     // コンテナの高さが中身と無関係に決まっているか
    var missTimer = 0;
    var okTimer = 0;
    var formTimer = 0;
    var formAt = -Infinity;
    var ro = null;

    function box(from, to) {
      var b = el('span', 'kg-ans-box');
      for (var i = from; i < to; i++) {
        var c = el('span', 'kg-ans-ch' + (keys[i] === '.' ? ' kg-ans-dot' : ''), keys[i]);
        c._box = b;
        cells[i] = c;
        b.appendChild(c);
      }
      boxes.push(b);
      return b;
    }

    function answerNode() {
      var a;
      var split = problem.answer ? problem.answer.split : null;
      if (frac) {
        // 分数：keys は「分母 / 分子」の順。見た目は上が分子、下が分母
        a = el('span', 'kg-ans kg-ans-frac');
        var f = el('span', 'kg-frac');
        barEl = el('span', 'kg-frac-bar kg-ans-sep');
        cells[frac.slash] = barEl;
        numBox = box(frac.slash + 1, keys.length);
        denBox = box(0, frac.slash);
        f.appendChild(numBox);
        f.appendChild(barEl);
        f.appendChild(denBox);
        a.appendChild(f);
      } else if (typeof split === 'number' && split > 0 && split < keys.length) {
        // □ あまり □：先頭から split 個が商。打ち終えるとカーソルが自動であまりの枠へ移る
        a = el('span', 'kg-ans kg-ans-rem');
        a.appendChild(box(0, split));
        a.appendChild(el('span', 'kg-ans-word', 'あまり'));
        a.appendChild(box(split, keys.length));
      } else {
        a = el('span', 'kg-ans kg-ans-line');
        a.appendChild(box(0, keys.length));
      }
      return a;
    }

    function clearFree() {
      for (var i = 0; i < freeCells.length; i++) {
        if (freeCells[i].parentNode) freeCells[i].parentNode.removeChild(freeCells[i]);
      }
      freeCells = [];
    }

    function freeCell(parent, text, cls) {
      var c = el('span', 'kg-ans-ch kg-free-ch' + (cls ? ' ' + cls : ''), text);
      parent.appendChild(c);
      freeCells.push(c);
      return c;
    }

    // list = 実際に打ったキーの並び（正解の並びの先頭と同じなら null でよい）。最後に打った文字の要素を返す
    function mark(list) {
      var free = !!(frac && list && !isPrefix(list, keys));
      clearFree();
      if (ansEl) ansEl.classList.toggle('kg-free', free);
      var active = null;
      var last = null;
      var i;
      if (free) {
        // 約分前の分数を打っている途中：正解の文字は隠し、打ったとおりに見せる
        var s = list.indexOf('/');
        var den = s < 0 ? list : list.slice(0, s);
        for (i = 0; i < den.length; i++) last = freeCell(denBox, den[i], 'kg-on');
        barEl.classList.toggle('kg-on', s >= 0);
        // 約分前の分母として成り立つ数を打ち終えた所では、次は「分の」でもよい（judge が知っている）。横棒も次の場所として見せる
        var jf = s < 0 && judgeOf ? judgeOf.get(problem) : null;
        barEl.classList.toggle('kg-next', !!jf && !jf.done && jf.expected === '/' && jf.typed.join('') === list.join(''));
        // カーソルのマスには見えない「0」を入れて、数字と同じ大きさにする
        if (s < 0) {
          freeCell(denBox, '0', 'kg-next');
          active = denBox;
        } else {
          last = barEl;
          var num = list.slice(s + 1);
          for (i = 0; i < num.length; i++) last = freeCell(numBox, num[i], 'kg-on');
          // 同じ値の分数を打ち終えた所（'unreduced' で見せる形）ではカーソルを出さない
          var whole = num.length > 0 && parseInt(num.join(''), 10) * frac.den === frac.num * parseInt(den.join(''), 10);
          if (!whole) {
            freeCell(numBox, '0', 'kg-next');
            active = numBox;
          }
        }
      } else {
        for (i = 0; i < cells.length; i++) {
          cells[i].classList.toggle('kg-on', i < typed);
          cells[i].classList.toggle('kg-next', i === typed);
        }
        active = cells[typed] ? cells[typed]._box || null : null;
        last = typed > 0 ? cells[typed - 1] : null;
      }
      for (i = 0; i < boxes.length; i++) boxes[i].classList.toggle('kg-active', boxes[i] === active);
      if (ansEl) ansEl.classList.toggle('kg-full', !free && cells.length > 0 && typed >= cells.length);
      return last;
    }

    // 2行に折る（before = 2行目の先頭にする要素）／1行に戻す（before = null）
    function setLines(before) {
      if (lineEls) {
        lineEls.forEach(function (ln) {
          while (ln.firstChild) row.insertBefore(ln.firstChild, ln);
          row.removeChild(ln);
        });
        lineEls = null;
        row.classList.remove('kg-two');
      }
      if (!before) return;
      var a = el('span', 'kg-p-line');
      var b = el('span', 'kg-p-line');
      var kids = Array.prototype.slice.call(row.children).filter(function (k) { return k !== hintEl; });
      var at = kids.indexOf(before);
      kids.forEach(function (k, n) { (n < at ? a : b).appendChild(k); });
      row.insertBefore(b, row.firstChild);     // hint は行の直下に残す（式全体の下に出る）
      row.insertBefore(a, b);
      lineEls = [a, b];
      row.classList.add('kg-two');
    }

    // 折る場所：かっこの外の ＋ − ＝ のうち、長いほうの行がいちばん短くなる所。1行のときに測る
    function bestBreak() {
      var kids = row.children;
      var total = row.offsetWidth;
      var depth = 0;
      var best = null;
      var bestW = Infinity;
      for (var i = 0; i < kids.length; i++) {
        var k = kids[i];
        if (k === hintEl) continue;
        if (k.classList.contains('kg-p-p')) {
          if (/[(（]/.test(k.textContent)) depth++;
          else if (/[)）]/.test(k.textContent)) depth--;
          continue;
        }
        // × や ÷ の前では折らない（ひとまとまりの項を2行に割ると読みにくい）
        if (i === 0 || depth > 0 || !k.classList.contains('kg-p-op') || /[×÷]/.test(k.textContent)) continue;
        var w = Math.max(k.offsetLeft, total - k.offsetLeft);
        if (w < bestW) { bestW = w; best = k; }
      }
      return best;
    }

    // 式がコンテナに収まるよう、行の font-size を下げて全体を縮める。
    function fit() {
      if (!problem) return;
      if (heightFixed === null) {
        if (!(root.clientWidth > 0)) return;                   // まだ非表示
        row.style.display = 'none';
        heightFixed = root.clientHeight > 0;
        row.style.display = '';
      }
      if (hintEl) {
        hintEl.style.fontSize = '';
        row.style.marginBottom = '';
      }
      setLines(null);
      fitScale();
      if (heightFixed && scale < 1 && parseFloat(getComputedStyle(row).fontSize) < TWO_LINE_BELOW) {
        var one = scale;
        var br = bestBreak();
        if (br) {
          setLines(br);
          fitScale();
          if (scale < one * TWO_LINE_GAIN) {       // 折っても大して大きくならない。1行のほうが読みやすい
            setLines(null);
            fitScale();
          }
        }
      }
      if (hintEl) fitHint();
    }

    // offsetWidth は transform の影響を受けないので、登場アニメーション中でも正しく測れる。
    // 小さい文字には下限（px）があって式ときれいに比例しないので、収まるまで何度か詰める
    function fitScale() {
      for (var i = 0; i < 6; i++) {
        var cw = root.clientWidth;
        var ch = root.clientHeight;
        var w = row.offsetWidth;
        // ヒントの場所は式の下に margin で取ってある（CSS の .kg-has-hint）。高さにはそれも入れる
        var h = row.offsetHeight + (hintEl ? parseFloat(getComputedStyle(row).marginBottom) || 0 : 0);
        if (!(cw > 0 && w > 0)) return;
        var s = Math.min(1, (cw - 2) / (w / scale));
        if (heightFixed && ch > 0) s = Math.min(s, ch / (h / scale));
        if (Math.abs(s - scale) < 0.004 && w <= cw) break;
        if (s >= scale && w > cw) s = scale * 0.98;            // 丸め誤差でまだはみ出しているとき
        scale = s;
        row.style.fontSize = s >= 1 ? '' : (Math.floor(s * 1000) / 1000) + 'em';
      }
    }

    // ヒントの大きさと置き場所。
    // 大きさはふだん式の 0.36 倍（CSS）。長い式を縮めたときにヒントまで読めない大きさにならないよう下限を持たせ、
    // 長いヒントは（式ではなく）ヒントだけを縮めて幅に収める。
    // 置き場所は式の下。式は中央のまま、下の余白にヒントが入りきらないときだけ、足りない分だけ式を上へ寄せておく
    function fitHint() {
      var hp = parseFloat(getComputedStyle(hintEl).fontSize);
      var hw = hintEl.offsetWidth;
      var room = root.clientWidth - 2;
      if (!(hp > 0 && hw > 0 && room > 0)) return;
      var rowPx = parseFloat(getComputedStyle(row).fontSize);
      var free = root.clientHeight - row.offsetHeight;        // 式の上下の余白の合計
      var size = Math.max(hp, Math.min(rowPx / scale * 0.2, rowPx * 0.7));
      // ヒントの行は、すき間こみで文字の約 1.75 倍の高さを使う
      if (heightFixed) size = Math.max(hp, Math.min(size, free / 1.75));
      size = Math.min(size, hp * room / hw);
      if (Math.abs(size - hp) >= 0.25) hintEl.style.fontSize = (Math.floor(size * 100) / 100) + 'px';
      else size = hp;
      var block = Math.ceil(size * 1.75);
      if (heightFixed) row.style.marginBottom = Math.max(0, Math.min(block, 2 * block - free)) + 'px';
      else if (size > hp) row.style.marginBottom = block + 'px';
    }

    function show(p, o) {
      clearTimeout(missTimer);
      clearTimeout(okTimer);
      clearTimeout(formTimer);
      root.classList.remove('kg-revealed', 'kg-miss', 'kg-ok', 'kg-form');
      row.textContent = '';
      row.style.fontSize = '';
      row.classList.remove('kg-has-hint', 'kg-two');
      lineEls = null;
      // 空にした状態で高さがあれば「高さの決まったコンテナ」。高さが中身しだいのコンテナでは高さに合わせて縮めない
      // （縮めた結果の高さに合わせてしまい、元の大きさに戻れなくなるため）。
      // コンテナが非表示の間は決められないので null にしておき、表示されたときの fit() で決める
      heightFixed = root.clientWidth > 0 ? root.clientHeight > 0 : null;
      cells = [];
      boxes = [];
      freeCells = [];
      ansEl = numBox = denBox = barEl = hintEl = null;
      typed = 0;
      scale = 1;
      problem = p || null;
      view.problem = problem;
      view.typed = 0;
      if (!p) return;
      if (viewOf && typeof p === 'object') viewOf.set(p, view);

      keys = ((p.answer && p.answer.keys) || []).map(String);
      frac = fractionOf(keys);
      var unit = p.answer && p.answer.unit ? String(p.answer.unit) : '';
      var parts = p.parts || [];
      var frag = document.createDocumentFragment();

      parts.forEach(function (t) {
        if (!t) return;
        switch (t.t) {
          case 'n': frag.appendChild(el('span', 'kg-p-n', String(t.v))); break;
          case 'op': frag.appendChild(opNode(String(t.v))); break;
          case 'f': frag.appendChild(fracNode(t.n, t.d, t.w)); break;
          case 'p': frag.appendChild(el('span', 'kg-p-p', String(t.v))); break;
          case 'x': frag.appendChild(textNode(String(t.v))); break;
          case 'b':
            if (!ansEl) { ansEl = answerNode(); frag.appendChild(ansEl); }
            else frag.appendChild(el('span', 'kg-ans-box'));   // 2つ目以降の □ はただの枠
            break;
          default:
            if (t.v != null) frag.appendChild(el('span', 'kg-p-n', String(t.v)));
        }
      });
      if (!ansEl) {
        var last = parts[parts.length - 1];
        if (!(last && last.t === 'op' && (last.v === '=' || last.v === '＝'))) frag.appendChild(opNode('='));
        ansEl = answerNode();
        frag.appendChild(ansEl);
        if (unit) frag.appendChild(textNode(unit, 'kg-p-unit'));
      }
      // 答え方の指定（「小数で」「分数で」など）は、いつも式の右に出しておく
      if (p.note) frag.appendChild(el('span', 'kg-p-note', String(p.note)));
      // 考え方の1行。reveal() するまでは見えない
      if (p.hint) {
        hintEl = el('span', 'kg-problem-hint', String(p.hint));
        frag.appendChild(hintEl);
      }
      row.classList.toggle('kg-has-hint', !!hintEl);
      row.appendChild(frag);
      mark(null);
      fit();
      if (!(o && o.animate === false)) {
        // 似た問題が続いても「次が出た」とわかるよう、短く弾ませる（最初から読める濃さで、0.1 秒で終わる）
        anim(row, [{ opacity: 0.4, transform: 'scale(0.92)' }, { opacity: 1, transform: 'scale(1)' }],
          { duration: 100, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.4)' });
      }
    }

    function setTyped(arg) {
      if (!problem) return;
      var list = null;
      var n;
      if (Array.isArray(arg)) {
        list = arg.map(String);
        n = list.length;
      } else {
        n = arg | 0;
        // 同じ problem の judge が同じ数だけ受理しているなら、その中身（実際に打ったキー）を見せる
        var j = judgeOf ? judgeOf.get(problem) : null;
        if (j && n > 0 && j.count === n) list = j.typed.slice();
      }
      var max = list && frac && !isPrefix(list, keys) ? list.length : cells.length;
      n = Math.max(0, Math.min(max, n));
      var grew = n > typed;
      typed = n;
      view.typed = n;
      var last = mark(list);
      if (grew && last) anim(last, [{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 150, easing: 'ease-out' });
    }

    function miss() {
      clearTimeout(missTimer);
      root.classList.add('kg-miss');
      missTimer = setTimeout(function () { root.classList.remove('kg-miss'); }, 320);
      anim(row, [
        { transform: 'translateX(0)' }, { transform: 'translateX(-0.16em)' }, { transform: 'translateX(0.13em)' },
        { transform: 'translateX(-0.08em)' }, { transform: 'translateX(0.04em)' }, { transform: 'translateX(0)' },
      ], { duration: 300, easing: 'ease-out' });
    }

    // 打ち方のまちがい（judge の 'form'）。計算のまちがいとは限らないので赤くしない：
    // 答えの枠を軽くゆらし、次に打つ所（分母の枠、または「分の」にあたる横棒）をはずませる
    function form() {
      if (!problem || !ansEl) return;
      var j = judgeOf ? judgeOf.get(problem) : null;
      if (j && !j.done) setTyped(j.count);      // 消された入力・捨てられた数字を画面からも消す
      var t = now();
      if (t - formAt < 120) return;             // judge からの自動呼び出しと、ゲームからの呼び出しが重なったとき（ゆらすのは1回）
      formAt = t;
      clearTimeout(formTimer);
      root.classList.add('kg-form');
      formTimer = setTimeout(function () { root.classList.remove('kg-form'); }, 600);
      anim(ansEl, [
        { transform: 'translateX(0)' }, { transform: 'translateX(-0.07em)' }, { transform: 'translateX(0.06em)' },
        { transform: 'translateX(-0.03em)' }, { transform: 'translateX(0)' },
      ], { duration: 220, easing: 'ease-out' });
      var next = cells[typed];
      // 次が「分の」か。約分前の分母を打ち終えた所（6分の4 を 6 → 4 と打った）では、正解の並びからは分からないので judge に聞く
      var bar = !!barEl && (j && !j.done ? j.expected === '/' : next === barEl);
      if (bar) {
        anim(barEl, [{ transform: 'scale(1, 1)' }, { transform: 'scale(1.1, 2.2)' }, { transform: 'scale(1, 1)' }], { duration: 320, easing: 'ease-out' });
      } else if (next && next._box) {
        anim(next._box, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
      }
    }

    function ok() {
      clearTimeout(okTimer);
      root.classList.add('kg-ok');
      okTimer = setTimeout(function () { root.classList.remove('kg-ok'); }, 420);
      anim(ansEl, [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }],
        { duration: 220, easing: 'ease-out' });
    }

    if (typeof ResizeObserver === 'function') {
      // コンテナの大きさが変わったとき・フォントが読み込まれて式の幅が変わったときに合わせ直す
      ro = new ResizeObserver(fit);
      ro.observe(root);
      ro.observe(row);
    }
    window.addEventListener('resize', fit);

    var view = {
      el: root,
      problem: null,
      typed: 0,
      show: show,
      setTyped: setTyped,
      miss: miss,
      form: form,
      ok: ok,
      reveal: function () {
        if (!problem) return;
        var j = judgeOf ? judgeOf.get(problem) : null;
        if (ansEl && ansEl.classList.contains('kg-free')) {
          // 約分前の分数を打ちかけたままだと、薄い答えが打った字に隠れて見えない。入力を消してから見せる
          if (j && !j.done) j.reset();
          typed = 0;
          view.typed = 0;
          mark(null);
        }
        // 見せたあとは、見えている答えのとおりにだけ受け取る（約分前の分数などを受け取ると、打った字で薄い答えが隠れる）
        if (j) j.strict = true;
        root.classList.add('kg-revealed');
      },
      clear: function () { show(null); },
      answerRect: function () { return ansEl ? plainRect(ansEl.getBoundingClientRect()) : null; },
      destroy: function () {
        clearTimeout(missTimer);
        clearTimeout(okTimer);
        clearTimeout(formTimer);
        if (ro) ro.disconnect();
        window.removeEventListener('resize', fit);
        if (root.parentNode) root.parentNode.removeChild(root);
      },
    };
    return view;
  }

  KG.Judge = Judge;
  KG.Pad = { mount: mountPad, symbolsFor: symbolsFor, SYMBOLS: SYMBOLS };
  KG.ProblemView = { mount: mountView };

  if (typeof module !== 'undefined') module.exports = { Pad: KG.Pad, Judge: KG.Judge, ProblemView: KG.ProblemView };
})();
