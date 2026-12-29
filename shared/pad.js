/*
 * KG.Pad / KG.Judge / KG.ProblemView — テンキー・判定・問題表示。
 * 仕様は docs/ARCHITECTURE.md の 5・4.1・4.2 と 11.2（第3版）・12.5（第4版）。見た目は shared/core.css の .kg-pad / .kg-problem。
 *
 * ★ 最終版：助けの段（考え方 → 1けた → 答え）・案内の文・約分の続き・わくを たたいて消す は、KG.Help（shared/help.js）がまとめて受け持つ。
 *   KG.Help を使うゲームは、下の「やること」を自分では書かない（help.press(r, key, now) と help.tick(now) を呼ぶ）。
 *
 * KG.Help を使わないゲームがやること（第4版の決まり。下に細部）:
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
 *     reason:'mixed'   （第9版）答えが1をこえる分数（仮分数）なのに、帯分数のつもりで整数の部分から打った（5/4 に 1、または 1 → 4 →「分の」）。
 *                      入力を消す。1問に1回だけ（2回目からは、ふつうの まちがい）。light は null。KG.Help が「仮分数で！」と言う。
 *                      整数の部分のあとに小数点を打ったとき（5/4 に 1 → ．）は 'decimal'。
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
 * - 最終版で足したもの（spec-final 2.3。create の第2引数を渡さなければ、keep・tail は働かない）:
 *     create(problem, { keep: true, tail: 700 })
 *       keep  まちがえた1字だけを捨て、それまで正しく打てていた字を残す（56 に 5・7 と打ったら 5 が残る。戻り値の count・typed は残った字）。
 *             続きのキーなら続きから、1文字目のキーなら はじめから打ち直しとして受け取る（44 のように つぎも同じ字なら続き）。
 *             分数は、分母が正しいか、式から自然に出てくる約分前の分母のときだけ残す（88 のような打ちまちがいは残さない）。
 *       tail  ミスのあと、この時間（ms）のうちに続けて来た字を、まちがえた答えの続きとして受け流す（6×9 に 6・3 の 3）。
 *             { status:'ignored', reason:'tail' }。答えの残りのけた数まで。答えの1文字目と、つぎに正しいキーは受け流さない。
 *     erase(to, nowMs) → { cleared, count }   打ちかけを消す（to = 残す字の数。省略で全部）。ミスなど何も変えない。同じ problem の view も合わせ直す。
 *     stuck() → true / false   分数の打ちかけが行き止まりか（「わくを おすと けせるよ」を出す合図）。
 *     partial = { num, den } / null   約分わすれで残した分数。'unreduced' の戻り値の r.partial と同じもの。このあとは続きの約分だけを打つ。
 *     nudge() は、打ちまちがえた分母（7/8 に 88、3/10 に 20、2/5 に 50 など、その式から出てこない数）では '/' を返さない（前は「分の」を光らせていた）。
 * - 'order'・'unreduced'・'form' のあとは無視時間なし（すぐ打ち直せる）。'miss' のあとだけ 350ms 無視する。
 * - 正解が確定したあとの press は 'ignored'（ミス直後 350ms の間と、「分の」の2度押しも）。
 * - quickFix は正解確定時に決まる（ミスが1回だけで、そのミスから 700ms 以内に打ち直しを始めた）。
 * - 追加: typed（受理済みのキー。約分前の分数を打っている間は正解の並びと違う）/ done / keys /
 *         unreduced・order・form（起きた回数）/
 *         ignoreUntil（ミス直後の無視が明ける時刻。__KG.state().accepting を
 *         「now >= judge.ignoreUntil」にしておくと、ボットがこの間に打って空振りしない）。
 *   reset() は入力だけを戻す（misses などは残す）。
 *
 * - 第8版「本番」（最後まで打ってから判定。spec-final2 2.8）: create(problem, { blind: true })
 *     press(key, now) → { status:'typed' }        字が入った（合っているかは言わない）。'back'・'enter' のキーも、そのまま渡してよい（back()・commit() と同じ）
 *                     → { status:'ignored', reason } 'full' 字が多い／'shape' その並びはありえない（小数点が2つ、いきなり「分の」など）／'bounce' 指のはね返り（下）／'done' 判定ずみ
 *     back(now)   さいごの1字を消す。→ 'typed'（消すものが無ければ 'ignored' の 'empty'）
 *     commit(now) → { status:'commit', committed:true, ok, reason:'unreduced'|null, typed:[打ったキー], text:'3/4', equal, edits, saved, was }
 *                   判定した。ok＝正解。reason 'unreduced'＝値は合っているのに約分していない（ok は false）。equal＝値は合っている（形がちがうだけ）
 *                   edits＝決定の前に、消して打ち直した回数。saved＝見直して直して正解になった（消す前は、正解にならない字だった）。was＝消す前に打ってあった答え
 *                 → { status:'ignored', committed:false, reason }  判定しない。もう一度 押せる
 *                   'empty' まだ何も打っていない／'half' とちゅう（「3分の」・「5.」・あまりの欄が空）／'bounce'／'done' 判定ずみ（2度押し）
 *     早打ち・同時押し：同じ数字が BOUNCE_MS（60ms）以内にもう一度・字の COMMIT_GUARD（80ms）以内の「決定」・判定のあと AFTER_COMMIT（120ms）以内に
 *       つぎの問題へ来た字は、受け取らない（指のはね返り・となりの指）。
 *     keys＝押すキーの並び（あまりのある わり算は、商と あまりの間に 'r' が入る。ボットとテスト用）。misses は、判定して まちがいなら 1。
 *     正しいとみなす形：整数・小数は同じ値なら（0.50 と 0.5）。分数は約分ずみのもの（帯分数でも仮分数でも）。分数と小数は、note（分数で・小数で・約分して）が
 *       無ければ、どちらでもよい。あまりは、商と あまりの両方。
 *     assist・nudge・stuck は何も返さない。KG.Help に渡しても、助けは出ない。
 *
 * - 第8版の Pad：mount(el, { blind: true })／setBlind(true, { symbols })。4列になり、右の列に「けす」（'back'）と「決定」（'enter'）が出る。
 *     symbols に 'r'（「あまり」）・'w'（帯分数の「と」）も入れられる。1回分の問題から決めるなら KG.Pad.symbolsOf(problems, もとの symbols)。
 *     とちゅうの問題で出し入れしない（キーの場所が変わると、打ちまちがえる）。labels: { back, enter } で字を変えられる。
 *
 * ProblemView
 * - 第8版「本番」：show(problem, { blind: true })。打った字だけを出す（けた数の線・○×・薄い答えは無い。わくの大きさは、答えの長さと関係ない）。
 *   「分の」を打つと、わくの中が上下の分数になる。setTyped(judge.typed) は同じ。sent() … 決定した合図（わくが白く光る。合っているかは言わない）。
 *   half() … まだとちゅうの合図（つぎに打つ所がはずむ）。
 *   終わってからの見くらべ：KG.ProblemView.typed(typed)（打った答えの要素）・equation(problem, { typed: r.typed })（本人の答えを入れた式）。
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
 * - 帯分数（第9版）：トークン { t:'f', w:'1', n:'1', d:'2' } ＝ 1と1/2。式・inline・equation・考え方の行のどれでも同じ。文字だけの考え方は「1と1/2」と書けばよい（textParts）。
 *   答えが1をこえる分数は仮分数で打つ（keys は今までどおり 分母 →「分の」→ 分子。札は note:'仮分数で'）。「本番」では帯分数でも仮分数でも正解で、札は「分数で」と出す。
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
 * - 最終版で足したもの：
 *     miss(key)            まちがえた1字だけを、入るはずだったマスに赤く見せて すぐ消す（枠ぜんぶは赤くしない）。先に setTyped(judge.count)。
 *                          key を渡さなければ、今までどおり枠が赤くなる
 *     setPartial(r.partial) 約分わすれの分数を式に残す（1/3 + 2/15 ＝ 14/30 ＝ □/□）。→ 残せたら true（答えの □ が式の途中のときは false）
 *     onErase(fn)          答えのわく（まわりも少し。72px 以上）を たたいたら fn(残す字の数, event)。showX(0/1/2) … ✕ を消す/出す/わくも点滅
 *     setHelped(on, inside) KG.Help が使う（式の下の hint を作らない。inside なら下の端に助けの行の高さをあける）
 *   KG.ProblemView.inline(parts) / textParts(text) / equation(problem, { answer: false }) / answer(problem)
 *     1行の中に置く小さな式の要素（.kg-eq。分数は上下）。結果の「なおし」や説明の文に使う。長い文は「、。：」の切れ目で折れる
 *   大きい iPad では、長い式を2行に折る境目（32px）も --kg-u 倍にする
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

    // opts（最終版で追加。どちらも書かなければ、今までと同じ動き）
    //   keep: true   まちがえた1字だけを捨て、それまで正しく打てていた字は残す
    //   tail: ms     まちがえた答えの続き（「6×9 は 63」と思って 6・3 と打つ子の 3）を、この時間だけ受け流す（'ignored'、reason:'tail'）
    create: function (problem, opts) {
      if (opts && opts.blind) return createBlind(problem);
      var keepMode = !!(opts && opts.keep);
      var tailMs = opts && opts.tail > 0 ? opts.tail : 0;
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
      var mixedUsed = false;   // 帯分数のつもりで打った（'mixed'）を、もう1回 見のがしたか
      var redo = false;        // keep：ミスのあと、残した字の続きから打つのか はじめから打ち直すのかが、まだ決まっていない
      var tailN = 0;           // tail：受け流す残りの数と、最後に受け流した時刻
      var tailAt = 0;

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
        var hasF = parts.some(function (t) { return t && t.t === 'f'; });
        function add(v, isDenom) {
          v = /^\d+$/.test(String(v)) ? parseInt(v, 10) : 0;
          if (!(v >= 1 && v <= 9999)) return;
          nums.push(v);
          if (isDenom) dens.push(v);
        }
        parts.forEach(function (t) {
          if (!t) return;
          var m;
          if (t.t === 'f') {
            add(t.n); add(t.d, true);
            if (t.w != null && t.w !== '') { add(t.w); add(String(+t.w * +t.d + +t.n)); }        // 帯分数：仮分数に直した分子も（1と1/3 ÷ … の 4）
          } else if (t.t === 'n') {
            m = hasF ? /^(\d+)\.(\d{1,3})$/.exec(String(t.v)) : null;
            if (m) { add(String(parseInt(m[1] + m[2], 10))); add(String(Math.pow(10, m[2].length)), true); }      // 小数と分数のまじり：0.75 ＝ 75/100
            else add(t.v);
          }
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

      // その分母が、この式をふつうに計算したときに出てくる数か（true / false。式が分からなければ true）。
      // naturalDen より きびしい：小数の式は、その けた数の 10・100・1000 だけを手がかりにする（0.3 なら 10。20 は通さない）。
      // 「分の」を光らせて「先へ」と言ってよいか、わくを たたいて消せることを教えるかを、これで決める（打ちまちがえた 88 や 50 で先へ進めない）
      var niceBase;
      function niceDen(s) {
        if (s === denStr) return true;
        var v = parseInt(s, 10), part = j.partial;
        if (part && part.den % v === 0) return true;            // 約分のとちゅう（14/30 のあとの 15）
        if (niceBase === undefined) {
          niceBase = naturalBase();
          var digits = 0;
          (niceBase ? problem.parts : []).forEach(function (t) {
            var m = t && t.t === 'n' ? /\.(\d+)$/.exec(String(t.v)) : null;
            if (m) digits = Math.max(digits, m[1].length);
          });
          if (digits) niceBase = niceBase.filter(function (b) { return b !== 10000 && b !== 60; }).concat(Math.pow(10, digits));
        }
        return !niceBase || niceBase.some(function (b) { return b % v === 0; });
      }

      // いま打ってある分母（「分の」の前まで）
      function typedDen() {
        var i = typed.indexOf('/');
        return (i < 0 ? typed : typed.slice(0, i)).join('');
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

      // 1をこえる分数の答え（仮分数）を、帯分数のつもりで打っているか。seq ＝ いま打ったキーまでの並び
      //   1と1/4（＝5/4）を 1 →（4 →「分の」→ 1）と打つ子、小数のつもりで 1 → ． と打つ子
      function mixedState(seq) {
        if (!(frac.num > frac.den)) return false;
        var s = seq.join(''), w = String(Math.floor(frac.num / frac.den)), full = w + denStr;
        // 整数の部分から（13/12 に 1と1/12 のつもりで 1 → 1）。分母の途中にも見えるときは、受け取っておく
        if ((full + '/' + frac.num % frac.den).indexOf(s) === 0 && looseState(seq) === 0) return true;
        return s === full + '/' && !isNaturalDen(parseInt(full, 10));                      // 「と」のつもりで 1 → 4 →「分の」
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

      // つぎに打つキーとして正しいか（約分前の分数を打っている途中も）
      function isNext(key) {
        if (!loose) return key === keys[typed.length];
        var i = typed.indexOf('/');
        if (i < 0) return slashNext && key === '/';
        return key === numFor(typedDen()).charAt(typed.length - i - 1);
      }

      // keep：ミスのとき、打ってある字を残してよいか。正しい並びのとおり打てている字と、この式で自然に出てくる約分前の分数の途中だけ
      // （分母がおかしいまま残すと、わくを たたくまで出られない）
      function keepable() {
        if (!typed.length || j.strict) return !loose && typed.length > 0;
        if (!loose) return true;
        return typed.indexOf('/') > 0 && isDen(typedDen()) && niceDen(typedDen());
      }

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
        if (j.misses > 0 && restartAt == null) restartAt = t;      // ミスのあと、はじめて受理した1字（keep なら、残した字の続き）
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
        partial: null,         // 約分わすれで残した分数 { den, num }（'unreduced' のたびに入れかわる）

        press: function (key, nowMs) {
          key = String(key);
          var t = typeof nowMs === 'number' ? nowMs : now();
          if (j.done || t - missAt < IGNORE_MS) return result('ignored');
          if (tailN > 0) {
            // まちがえた答えの続きとして打たれた字：考え直す前に2回目のミスにしない。正しく打ち直しを始めたキーは、受け流さない
            if (t - tailAt <= tailMs && key !== keys[0] && !isNext(key)) { tailN--; tailAt = t; return result('ignored', { reason: 'tail' }); }
            tailN = 0;
          }
          if (j.strict && loose) clearInput();      // 答えを見せたあとに、打ちかけの約分前の入力を持ち越さない
          if (redo) {
            // keep：合っていた字が残っている。続きのキーなら続きから、1文字目のキーなら はじめから打ち直し
            redo = false;
            if (typed.length && !isNext(key) && (key === keys[0] || key === typed[0])) clearInput();
          }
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
              // 帯分数のつもり（11/4 に 2 → 4 →「分の」）：24 は約分前の分母（4 の6倍）にも見えるが、この式から出てこない数なら、帯分数と見る
              if (key === '/' && !mixedUsed && mixedState(seq)) { mixedUsed = true; return formResult('mixed', key, at, [], keys[0], false, null); }
              if (st === 1) {
                accept(key, t, true);
                return result('ok', { index: at, loose: true });
              }
              if (st === 2) {
                // 値は合っている。ミスにせず、約分の続きを打ってもらう（打った分数は j.partial に残す。画面には ProblemView.setPartial が出す）
                j.unreduced++;
                var entered = typed.concat(key);
                var cut = entered.indexOf('/');
                j.partial = { den: parseInt(entered.slice(0, cut).join(''), 10), num: parseInt(entered.slice(cut + 1).join(''), 10) };
                clearInput();
                return result('unreduced', { entered: entered, partial: j.partial });
              }
              // 小数のつもり（5/4 に 1 → ．）：整数の部分のあとの小数点
              if (key === '.' && frac.num > frac.den && typed.join('') === String(Math.floor(frac.num / frac.den))) {
                decDot = decLead = true; decZero = false; decPos = 0; decAt = t;
                return formResult('decimal', key, at, [], keys[0], false, null);
              }
              var how = formState(seq);
              if (!mixedUsed && how !== 'num' && mixedState(seq)) { mixedUsed = true; return formResult('mixed', key, at, [], keys[0], false, null); }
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
          if (keepMode && keepable()) { setInput(typed, loose); redo = true; }
          else clearInput();
          if (tailMs) { tailN = Math.max(1, keys.length - 1 - at); tailAt = t; }
          return result('miss', { expected: expected, got: key, index: at });
        },

        // 答えのわくを たたいた：打ちかけを消す。まちがいに数えない（misses・wrong・quickFix・無視時間のどれも変えない）。
        // to = 残す字の数（省略すると 0 ＝ ぜんぶ消す。分子だけを消すなら「分の」までの数）。→ { cleared: 消した字の数, count: 残った数 }
        erase: function (to, nowMs) {
          var n = Math.max(0, Math.min(typed.length, to | 0));
          if (j.done || n === typed.length) return { cleared: 0, count: typed.length };
          var gone = typed.length - n;
          var left = typed.slice(0, n);
          setInput(left, !isPrefix(left, keys));
          decDot = decZero = decLead = redo = false;
          tailN = 0;
          lastOkAt = typeof nowMs === 'number' ? nowMs : now();
          var v = boundView();
          if (v) {
            try { v.setTyped(typed.length); } catch (e) { /* 表示だけの問題 */ }
          }
          return { cleared: gone, count: typed.length };
        },

        // 打ちかけが行き止まりか：分数の答えで、このまま続けても正解にも「約分だけ」にもならない（か、なりそうにない）数を打って止まっている。
        // 「わくを おすと けせるよ」を出す合図。正しく打てている途中と、この式で自然に出てくる約分前の分母では false
        stuck: function () {
          if (j.done || !frac || !typed.length || (!loose && isPrefix(typed, keys))) return false;
          var d = typedDen();
          // 帯分数のつもりで打ちきった（3/2 に 1 → 2 →「分の」→ 1）：12分の18 の途中にも見えるが、止まっていたら わくを消せることを教える
          if (frac.num > frac.den && typed.join('') === String(Math.floor(frac.num / frac.den)) + denStr + '/' + (frac.num % frac.den)) return true;
          return !(isDen(d) && niceDen(d) && (slashNext || typed.indexOf('/') >= 0));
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
          if (slashNext && loose && !niceDen(typedDen())) return null;       // 打ちまちがえた分母（7/8 に 88）で「先へ」と言わない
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

  // ------------------------------------------------------------------ 「本番」の判定（blind）

  var BOUNCE_MS = 60;          // 同じ数字が この間にもう一度来たら、指のはね返り
  var COMMIT_GUARD = 80;       // 字を打った この間の「決定」は、となりの指が当たったもの
  var AFTER_COMMIT = 120;      // 判定のあと この間に来た字は、前の問題の指
  var BLIND_MAX = 6;           // 1つの欄（分母・分子・整数の部分・商・あまり）に打てる字の数
  Judge.BOUNCE_MS = BOUNCE_MS;
  Judge.COMMIT_GUARD = COMMIT_GUARD;
  Judge.AFTER_COMMIT = AFTER_COMMIT;
  Judge.BLIND_MAX = BLIND_MAX;
  var committedAt = -Infinity;

  function gcdOf(a, b) { while (b) { var r = a % b; a = b; b = r; } return a; }

  // 打った並びを読む。→ { kind:'num'|'frac'|'rem', half（とちゅう）, w, d, n, dec（小数か）, q, r, seg（いま打っている欄の字）}
  function readTyped(list) {
    var str = list.join(''), out = { kind: 'num', half: !str, seg: str }, i = str.indexOf('r'), x;
    if (i >= 0) {
      out.kind = 'rem'; out.q = str.slice(0, i); out.r = str.slice(i + 1); out.seg = out.r;
      out.half = !out.q || !out.r;
      return out;
    }
    i = str.indexOf('w');
    if (i >= 0) { out.kind = 'frac'; out.w = str.slice(0, i); str = str.slice(i + 1); out.seg = str; out.d = str; out.n = ''; out.half = true; }
    x = str.indexOf('/');
    if (x >= 0) { out.kind = 'frac'; out.d = str.slice(0, x); out.n = str.slice(x + 1); out.seg = out.n; out.bar = true; out.half = !out.d || !out.n; }
    if (out.kind === 'num') { out.v = str; out.dec = str.indexOf('.') >= 0; out.half = !str || /\.$/.test(str); }
    return out;
  }

  // 値を分数 [分子, 分母] で。読めなければ null
  function valueOf(t) {
    if (t.half || t.kind === 'rem') return null;
    if (t.kind === 'num') {
      var m = /^(\d+)(?:\.(\d+))?$/.exec(t.v);
      return m ? [parseInt(m[1] + (m[2] || ''), 10), Math.pow(10, (m[2] || '').length)] : null;
    }
    var d = parseInt(t.d, 10), n = parseInt(t.n, 10);
    return d > 0 ? [(t.w ? parseInt(t.w, 10) * d : 0) + n, d] : null;
  }

  function createBlind(problem) {
    var ans = (problem && problem.answer) || {};
    var keys = (ans.keys || []).map(String);
    var split = typeof ans.split === 'number' && ans.split > 0 && ans.split < keys.length ? ans.split : 0;
    var frac = fractionOf(keys);
    var note = String((problem && problem.note) || '');
    var right = readTyped(split ? keys.slice(0, split).concat('r', keys.slice(split)) : keys);
    var typed = [], lastKey = null, lastAt = -Infinity;
    var redo = null;           // 消しはじめる前に打ってあった字（つぎの字を打ったら「1回 直した」）
    var fixes = [];            // 直した回ごとの、消す前の字

    function res(status, extra) {
      var r = extra || {};
      r.status = status;
      r.ok = !!r.ok;
      r.done = j.done;
      r.count = typed.length;
      r.typed = typed.slice();
      return r;
    }
    function put(list) { typed = list; j.typed = typed; j.count = typed.length; }
    function near(t, at, ms) { return t - at >= 0 && t - at < ms; }

    // その字を足せるか。足せるなら足す字の並び、足せなければ null
    function next(key) {
      var t = readTyped(typed), empty = !typed.length;
      if (isDigit(key)) return t.seg.replace('.', '').length < BLIND_MAX ? [key] : null;
      if (key === '.') return t.kind !== 'num' || t.dec ? null : empty ? ['0', '.'] : [key];       // いきなり小数点は「0.」（電卓と同じ）
      if (key === '/') return t.bar || t.kind === 'rem' || t.dec || !/[1-9]/.test(t.seg) ? null : [key];
      if (key === 'w' || key === 'r') return t.kind !== 'num' || t.dec || empty ? null : [key];
      return null;
    }

    // とちゅうか：「3分の」・「5.」・あまりの欄が空（あまりの問題で、商だけ打ったときも）
    function unfinished() { var t = readTyped(typed); return t.half || (right.kind === 'rem' && t.kind === 'num'); }

    function check() {
      var t = readTyped(typed), a, b, out = { ok: false, reason: null, equal: false };
      if (right.kind === 'rem' || t.kind === 'rem') {
        out.ok = out.equal = right.kind === t.kind && +t.q === +right.q && +t.r === +right.r;
        return out;
      }
      a = valueOf(t); b = valueOf(right);
      if (!a || !b || a[0] * b[1] !== b[0] * a[1]) return out;
      out.equal = true;
      if (t.kind === 'num') { out.ok = right.kind === 'num' || !note; return out; }       // 小数で答えた：「分数で」「約分して」と言われていなければ、よい
      var n = parseInt(t.n, 10), d = parseInt(t.d, 10);
      if (gcdOf(n, d) !== 1 || (d === 1 && !frac)) { out.reason = 'unreduced'; return out; }
      if (t.w && (n >= d || n === 0)) return out;              // 1と2分の3：帯分数の形になっていない
      out.ok = right.kind === 'frac' || !note;                  // 分数で答えた：「小数で」と言われていなければ、よい
      return out;
    }

    var j = {
      blind: true,
      keys: split ? keys.slice(0, split).concat('r', keys.slice(split)) : keys,
      count: 0, typed: typed, misses: 0, wrong: [], quickFix: false, unreduced: 0, order: 0, form: 0,
      done: false, strict: false, ignoreUntil: 0, partial: null, expected: null,
      ok: null, reason: null, edits: 0,

      press: function (key, nowMs) {
        key = String(key);
        var t = typeof nowMs === 'number' ? nowMs : now();
        if (key === 'back') return j.back(t);
        if (key === 'enter') return j.commit(t);
        if (j.done) return res('ignored', { reason: 'done' });
        if (near(t, committedAt, AFTER_COMMIT) || (key === lastKey && near(t, lastAt, BOUNCE_MS))) return res('ignored', { reason: 'bounce' });
        var add = next(key);
        if (!add) return res('ignored', { reason: isDigit(key) ? 'full' : 'shape' });
        if (redo) { fixes.push(redo); redo = null; j.edits = fixes.length; }
        put(typed.concat(add));
        lastKey = key; lastAt = t;
        return res('typed', { key: key });
      },

      back: function (nowMs) {
        if (j.done) return res('ignored', { reason: 'done' });
        if (!typed.length) return res('ignored', { reason: 'empty' });
        if (!redo) redo = typed.slice();
        put(typed.slice(0, -1));
        lastKey = null; lastAt = typeof nowMs === 'number' ? nowMs : now();
        return res('typed', { key: 'back', back: true });
      },

      commit: function (nowMs) {
        var t = typeof nowMs === 'number' ? nowMs : now();
        var why = j.done ? 'done' : near(t, committedAt, AFTER_COMMIT) || (typed.length && near(t, lastAt, COMMIT_GUARD)) ? 'bounce' : !typed.length ? 'empty' : unfinished() ? 'half' : null;
        if (why) return res('ignored', { committed: false, reason: why });
        var c = check(), str = typed.join(''), was = null, i;
        for (i = 0; i < fixes.length; i++) if (str.indexOf(fixes[i].join('')) !== 0) was = fixes[i];       // 消す前の字が、いまの答えの頭と同じなら、直したことにならない
        j.done = true;
        j.ok = c.ok; j.reason = c.reason;
        j.misses = c.ok ? 0 : 1;
        if (c.reason === 'unreduced') j.unreduced = 1;
        committedAt = t;
        return res('commit', { committed: true, ok: c.ok, reason: c.reason, equal: c.equal, text: typedText(typed), edits: fixes.length, saved: c.ok && !!was, was: was });
      },

      // 助けの部品・ゲームが まちがえて呼んでも、何も教えない・何も起きない
      erase: function (to) {
        var n = Math.max(0, Math.min(typed.length, to | 0)), gone = typed.length - n;
        if (j.done || !gone) return { cleared: 0, count: typed.length };
        if (!redo) redo = typed.slice();
        put(typed.slice(0, n));
        return { cleared: gone, count: typed.length };
      },
      stuck: function () { return false; },
      nudge: function () { return null; },
      assist: function () { return { key: null, cleared: false }; },
      reset: function () { put([]); redo = null; fixes = []; j.edits = 0; j.done = false; j.ok = j.reason = null; j.misses = 0; lastKey = null; lastAt = -Infinity; },
    };
    if (judgeOf && problem && typeof problem === 'object') judgeOf.set(problem, j);
    return j;
  }

  // 打った並び → 文字（記録・一覧用）。3/4、2と1/3、7あまり3
  function typedText(list) {
    var t = readTyped((list || []).map(String));
    if (t.kind === 'rem') return t.q + 'あまり' + t.r;
    if (t.kind === 'frac') return (t.w != null ? t.w + 'と' : '') + t.n + '/' + t.d;
    return t.v;
  }

  // ================================================================== Pad

  var DIGITS = {
    phone: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    calc: ['7', '8', '9', '4', '5', '6', '1', '2', '3'],
  };
  var SYMBOLS = ['.', '/'];    // '.' は左下、'/' は右下
  var EXTRA = ['r', 'w'];      // 「本番」だけの記号。右の列の、「けす」と「決定」の間
  var EDIT = ['back', 'enter'];
  var SYM_LABEL = { '.': '．', '/': '分の', r: 'あまり', w: 'と', back: 'けす', enter: '決定' };
  var SYM_ARIA = { '.': '小数点', '/': '分の', r: 'あまり', w: '帯分数の と', back: '1字 けす', enter: '決定' };
  var KEYBOARD = { Backspace: 'back', Enter: 'enter' };
  var MIN_KEY = 72;
  var MIN_PRESS = 80;          // 一瞬のタップでも押した見た目が見える最短時間（ms）
  var EDGE_REACH = 14;         // テンキーの外側、ここまでの空振りは近いキーとして拾う（px）

  function cleanSymbols(list) {
    return SYMBOLS.filter(function (k) { return !!list && list.indexOf(k) >= 0; });
  }

  // 1回分の問題に要る記号（「本番」のテンキーを、始める前に1度だけ決める）。base ＝ いつも出しておく記号
  function symbolsOf(problems, base) {
    var set = cleanSymbols(base);
    function add(k) { if (set.indexOf(k) < 0) set.push(k); }
    (problems || []).forEach(function (p) {
      var a = (p && p.answer) || {}, ks = (a.keys || []).map(String), f = fractionOf(ks);
      SYMBOLS.forEach(function (k) { if (ks.indexOf(k) >= 0) add(k); });
      if (f && f.num > f.den) add('w');
      if (typeof a.split === 'number' && a.split > 0 && a.split < ks.length) add('r');
    });
    return set;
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
    var blind = false;                  // 「本番」：右の列に「けす」「決定」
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
    function makeSym(k, cls) {
      var s = makeKey(cls + ' kg-key-off');
      if (k === '.') s._label.appendChild(el('span', 'kg-key-dot'));
      else s._label.textContent = (opts.labels && opts.labels[k]) || SYM_LABEL[k];
      s.setAttribute('aria-label', SYM_ARIA[k]);
      symEls[k] = s;
    }
    SYMBOLS.forEach(function (k) { makeSym(k, 'kg-key-sym'); });

    function arrange() {
      DIGITS[layout].forEach(function (k, i) {
        root.appendChild(keyEls[k]);
        keyEls[k].style.gridArea = blind ? (Math.floor(i / 3) + 1) + ' / ' + (i % 3 + 1) : '';
      });
      root.appendChild(symEls['.']);
      root.appendChild(keyEls['0']);
      root.appendChild(symEls['/']);
      if (blind) {
        // 右の列：けす → （あまり・と）→ 決定。間に入るものが少ないほど、「けす」「決定」が大きくなる
        var mid = EXTRA.filter(function (k) { return !!keyEls[k]; }), n = mid.length, row = 1;
        ['back'].concat(mid, 'enter').forEach(function (k) {
          var span = n === 0 ? 2 : n === 1 && k === 'enter' ? 2 : 1;
          root.appendChild(symEls[k]);
          symEls[k].style.gridArea = row + ' / 4 / span ' + span;
          row += span;
        });
      }
      root.setAttribute('data-kg-layout', layout);
    }

    function show1(k, on) {
      var s = symEls[k];
      if (!s || on === !!keyEls[k]) return;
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
    }

    // 「本番」の形にする・もどす。o.symbols を渡せば、記号キーも入れかえる
    function setBlind(on, o) {
      on = !!on;
      if (on && !symEls.back) {
        EXTRA.forEach(function (k) { makeSym(k, 'kg-key-mid'); });
        makeSym('back', 'kg-key-back');
        makeSym('enter', 'kg-key-enter');
      }
      blind = on;
      root.classList.toggle('kg-blind', on);
      EDIT.forEach(function (k) { show1(k, on); });
      if (!on) EXTRA.forEach(function (k) { show1(k, false); });
      if (o && o.symbols) setSymbols(o.symbols); else arrange();
      fit();
    }

    function setLayout(name) {
      if (!DIGITS[name] || name === layout) return;
      layout = name;
      arrange();
    }

    function setSymbols(list) {
      var want = cleanSymbols(list);
      SYMBOLS.forEach(function (k) { show1(k, want.indexOf(k) >= 0); });
      if (blind) {
        EXTRA.forEach(function (k) { show1(k, !!list && list.indexOf(k) >= 0); });
        arrange();
      }
      // 「0」は記号キーの無い側へ広がる（CSS が data-kg-sym を見て列を決める）
      root.setAttribute('data-kg-sym', keyEls['.'] ? (keyEls['/'] ? 'both' : 'left') : (keyEls['/'] ? 'right' : 'none'));
    }

    // コンテナの大きさからキーの大きさを決める。数字の大きさなどは CSS が --kg-key-s から計算する
    function fit() {
      var w = root.clientWidth;
      var h = root.clientHeight;
      if (!(w > 0 && h > 0)) return;      // 非表示の間は触らない
      var max = parseFloat(getComputedStyle(root).getPropertyValue('--kg-key-max')) || 140;
      var kw = Math.max(MIN_KEY, Math.min(max, Math.floor(w / (blind ? 4 : 3))));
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
      var k = KEYBOARD[e.key] || e.key;
      var btn = keyEls[k];
      if (!btn || !root.getClientRects().length) return;      // 出ていないキー・表示されていないテンキー
      e.preventDefault();
      btn._n++;
      btn._at = now();
      btn.classList.add('kg-pressed');
      setTimeout(function () { unpress(btn); }, MIN_PRESS);
      emit(k, e);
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
    if (opts.blind) setBlind(true, { symbols: opts.symbols || [] });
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
      /** 「本番」の形（右の列に「けす」「決定」）にする・もどす。setBlind(true, { symbols: KG.Pad.symbolsOf(問題の並び, ['.', '/']) }) */
      setBlind: setBlind,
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
  var WRONG_MS = 420;          // まちがえた1字を赤く見せておく時間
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

  // 1行の中に置く小さな式（考え方の1行・結果の「なおし」・説明）。分数は上下に積む。
  // parts は problem.parts と同じトークン。{ t:'b' } は小さな空の枠（fill があれば、その要素を入れる）
  function inlineParts(parts, fill) {
    var wrap = el('span', 'kg-eq');
    var run = null;           // 数と演算子は、とちゅうで行を折らない
    var chunk = null;         // 「、。：」までのひとまとまり。長い文を折るのは、まず この切れ目（「あと4｜をひく」と折らない）
    function into(node) {
      if (!chunk) { chunk = el('span', 'kg-eq-c'); wrap.appendChild(chunk); }
      chunk.appendChild(node);
    }
    function put(node) {
      if (!run) { run = el('span', 'kg-eq-run'); into(run); }
      run.appendChild(node);
    }
    (parts || []).forEach(function (t) {
      if (!t) return;
      if (t.t === 'n') put(el('span', 'kg-p-n', String(t.v)));
      else if (t.t === 'op') put(opNode(String(t.v)));
      else if (t.t === 'p') put(el('span', 'kg-p-p', String(t.v)));
      else if (t.t === 'f') put(fracNode(t.n, t.d, t.w));
      else if (t.t === 'b') { if (fill) { put(fill); fill = null; } else put(el('span', 'kg-eq-box')); }
      else {
        run = null;
        var cut = String(t.v == null ? '' : t.v).split(/([、。：]+\s*)/);        // [文, 切れ目, 文, 切れ目, …]
        for (var i = 0; i < cut.length; i += 2) {
          var s = cut[i] + (cut[i + 1] || '');
          if (s) into(el('span', 'kg-eq-t', s));
          if (cut[i + 1]) chunk = null;
        }
      }
    });
    return wrap;
  }

  // 文章 → トークン。「5/10+1/10」のような横書きの分数を、上下の分数にする（parts の無い考え方の1行のため）。「1と1/2」は帯分数
  function textParts(text) {
    var out = [];
    var re = /(?:(\d+)と)?(\d+)\/(\d+)|\d+(?:\.\d+)?|[+\-−×÷=＋＝]|[()（）]/g;
    var s = String(text == null ? '' : text);
    var at = 0;
    var m;
    while ((m = re.exec(s))) {
      if (m.index > at) out.push({ t: 'x', v: s.slice(at, m.index) });
      if (m[3] != null) out.push(m[1] != null ? { t: 'f', w: m[1], n: m[2], d: m[3] } : { t: 'f', n: m[2], d: m[3] });
      else if (/^\d/.test(m[0])) out.push({ t: 'n', v: m[0] });
      else if (/^[()（）]$/.test(m[0])) out.push({ t: 'p', v: m[0] });
      else out.push({ t: 'op', v: m[0] });
      at = m.index + m[0].length;
    }
    if (at < s.length) out.push({ t: 'x', v: s.slice(at) });
    return out;
  }

  // 答えだけの小さな要素（分数は上下、あまりは「7 あまり 3」、単位つき）
  function answerInline(problem) {
    var a = (problem && problem.answer) || {};
    var ks = (a.keys || []).map(String);
    var f = fractionOf(ks);
    var out = el('span', 'kg-eq-ans');
    if (f) out.appendChild(fracNode(f.num, f.den));
    else if (typeof a.split === 'number' && a.split > 0 && a.split < ks.length) {
      out.appendChild(el('span', 'kg-p-n', ks.slice(0, a.split).join('')));
      out.appendChild(el('span', 'kg-eq-t', 'あまり'));
      out.appendChild(el('span', 'kg-p-n', ks.slice(a.split).join('')));
    } else out.appendChild(el('span', 'kg-p-n', ks.length ? ks.join('') : String(a.text == null ? '' : a.text)));
    return out;
  }

  // 「本番」で打った答えの小さな要素（分数は上下）。何も打っていなければ、空の枠
  function typedInline(list) {
    var t = readTyped((list || []).map(String));
    var out = el('span', 'kg-eq-ans kg-eq-typed');
    if (!list || !list.length) return el('span', 'kg-eq-box');
    if (t.kind === 'rem') {
      out.appendChild(el('span', 'kg-p-n', t.q));
      out.appendChild(el('span', 'kg-eq-t', 'あまり'));
      out.appendChild(el('span', 'kg-p-n', t.r));
    } else if (t.kind === 'frac') out.appendChild(fracNode(t.n, t.d, t.w));
    else out.appendChild(el('span', 'kg-p-n', t.v));
    return out;
  }

  // 式と答えの1行（結果の「なおし」など）。o.answer === false なら、答えの所を空の枠にする。o.typed なら、本人が打った答えを入れる
  function equationInline(problem, o) {
    var parts = (problem && problem.parts) || [];
    var blank = !!(o && o.answer === false);
    var fill = blank ? el('span', 'kg-eq-box') : o && o.typed ? typedInline(o.typed) : answerInline(problem);
    var hasBox = parts.some(function (t) { return t && t.t === 'b'; });
    var wrap = inlineParts(parts, hasBox ? fill : null);
    if (!hasBox) {
      var last = parts[parts.length - 1];
      var tail = el('span', 'kg-eq-run');
      if (!(last && last.t === 'op' && (last.v === '=' || last.v === '＝'))) tail.appendChild(opNode('='));
      tail.appendChild(fill);
      if (problem && problem.answer && problem.answer.unit) tail.appendChild(el('span', 'kg-eq-t', String(problem.answer.unit)));
      wrap.appendChild(tail);
    }
    return wrap;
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
    var helped = false;          // KG.Help が考え方の1行を受け持つ（式の下の hint を作らない）
    var eraseFn = null;          // 答えのわくを たたいたときに呼ぶ
    var xEl = null;              // わくの かどの小さな ✕
    var partEl = null;           // 約分わすれで残した分数「14/30 ＝」
    var wrongEl = null;          // まちがえた1字（赤く見せて すぐ消す）
    var wrongTimer = 0;
    var wantX = 0;
    var erasedAt = -Infinity;
    var blindOn = false;         // 「本番」：打った字だけを出す
    var blindSig = '';

    // 式を置ける大きさ（KG.Help の行を root の中に置いているときは、その高さを除く）
    function innerH() {
      var h = root.clientHeight;
      if (!root.classList.contains('kg-helped')) return h;
      var cs = getComputedStyle(root);
      return h - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
    }

    function box(from, to) {
      var b = el('span', 'kg-ans-box');
      b._from = from;
      for (var i = from; i < to; i++) {
        var c = el('span', 'kg-ans-ch' + (keys[i] === '.' ? ' kg-ans-dot' : ''), keys[i]);
        c._box = b;
        cells[i] = c;
        b.appendChild(c);
      }
      boxes.push(b);
      return b;
    }

    // 「本番」の答えのわく：大きさは答えの長さと関係ない。あまりのある わり算だけ「□ あまり □」（問題に そう書いてあるのと同じ）
    function blindNode() {
      var split = problem.answer ? problem.answer.split : null;
      var a = el('span', 'kg-ans kg-ans-blind');
      boxes = [el('span', 'kg-ans-box kg-blind-box')];
      a.appendChild(boxes[0]);
      if (typeof split === 'number' && split > 0 && split < keys.length) {
        boxes.push(el('span', 'kg-ans-box kg-blind-box'));
        a.classList.add('kg-ans-rem');
        a.appendChild(el('span', 'kg-ans-word', 'あまり'));
        a.appendChild(boxes[1]);
      }
      return a;
    }

    function drawBlind(list) {
      var t = readTyped(list), full = [], at = 0, i, shape = t.kind + (t.bar ? '/' : '') + (t.w != null ? 'w' : '');
      function digits(str, on) {
        var c = el('span', 'kg-blind-n');
        if (str) c.appendChild(el('span', 'kg-p-n', str));
        if (on) c.appendChild(el('i', 'kg-blind-caret'));
        return c;
      }
      for (i = 0; i < boxes.length; i++) boxes[i].textContent = '';
      if (t.kind === 'rem' && boxes.length > 1) { full = [digits(t.q), digits(t.r, true)]; at = 1; }
      else if (t.kind === 'rem') full = [el('span', 'kg-blind-n')], full[0].appendChild(el('span', 'kg-p-n', t.q)), full[0].appendChild(el('span', 'kg-ans-word', 'あまり')), full[0].appendChild(digits(t.r, true));
      else if (t.kind === 'frac') {
        var wrap = el('span', 'kg-p-f'), f = el('span', 'kg-frac');
        if (t.w != null) { var w = el('span', 'kg-p-fw'); w.appendChild(el('span', 'kg-p-n', t.w)); wrap.appendChild(w); }
        // 「2と」のあとは、分母を打っている間も分数の形にする（「2と2」が 22 に見えないように）
        var bar = el('span', 'kg-frac-bar' + (t.bar ? '' : ' kg-blind-wait'));
        f.appendChild(digits(t.n, !!t.bar));
        f.appendChild(bar);
        f.appendChild(digits(t.d, !t.bar));
        wrap.appendChild(f);
        full = [wrap];
      } else full = [digits(t.v, true)];
      for (i = 0; i < full.length && i < boxes.length; i++) boxes[i].appendChild(full[i]);
      for (i = 0; i < boxes.length; i++) boxes[i].classList.toggle('kg-active', i === at);
      if (shape !== blindSig || row.offsetWidth > root.clientWidth || (heightFixed && row.offsetHeight > innerH() + 1)) { blindSig = shape; fit(); }
    }

    function answerNode() {
      var a;
      var split = problem.answer ? problem.answer.split : null;
      if (blindOn) return blindNode();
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
      if (blindOn) { drawBlind(list || []); return null; }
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

    // 画面の大きさの単位（--kg-u。1024×768 で 1）。大きい iPad では、折る・折らないの境目も大きくする
    // （1366×1024 で 3.14×19+3.14×11 が1行・33px のまま、小さい画面の2行・47px より小さく出ていた）
    function unit() { return Math.max(1, parseFloat(getComputedStyle(root).getPropertyValue('--kg-u')) || 1); }

    // 式がコンテナに収まるよう、行の font-size を下げて全体を縮める。
    function fit() {
      if (!problem) return;
      if (heightFixed === null) {
        if (!(root.clientWidth > 0)) return;                   // まだ非表示
        row.style.display = 'none';
        heightFixed = innerH() > 0;
        row.style.display = '';
      }
      if (hintEl) {
        hintEl.style.fontSize = '';
        row.style.marginBottom = '';
      }
      setLines(null);
      fitScale();
      if (heightFixed && scale < 1 && parseFloat(getComputedStyle(row).fontSize) < TWO_LINE_BELOW * unit()) {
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
        var ch = innerH();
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
      var free = innerH() - row.offsetHeight;                 // 式の上下の余白の合計
      var size = Math.max(hp, Math.min(rowPx / scale * 0.2, rowPx * 0.7));
      // ヒントの行は、すき間こみで文字の約 1.75 倍の高さを使う
      if (heightFixed) size = Math.max(hp, Math.min(size, free / 1.75));
      size = Math.min(size, hp * room / hw);
      if (Math.abs(size - hp) >= 0.25) {
        hintEl.style.fontSize = (Math.floor(size * 100) / 100) + 'px';
        // 字の幅は大きさにきれいに比例しない（小さい字ほど丸めが効く）。長い文では1〜2px はみ出すので、測り直して詰める
        for (var i = 0; i < 3 && hintEl.offsetWidth > room; i++) {
          size *= room / hintEl.offsetWidth * 0.995;
          hintEl.style.fontSize = (Math.floor(size * 100) / 100) + 'px';
        }
      } else size = hp;
      var block = Math.ceil(size * 1.75);
      if (heightFixed) row.style.marginBottom = Math.max(0, Math.min(block, 2 * block - free)) + 'px';
      else if (size > hp) row.style.marginBottom = block + 'px';
    }

    function show(p, o) {
      clearTimeout(missTimer);
      clearTimeout(okTimer);
      clearTimeout(formTimer);
      root.classList.remove('kg-revealed', 'kg-miss', 'kg-ok', 'kg-form', 'kg-sent');
      blindOn = !!(p && o && o.blind);
      blindSig = 'num';
      root.classList.toggle('kg-blind', blindOn);
      view.blind = blindOn;
      row.textContent = '';
      row.style.fontSize = '';
      row.classList.remove('kg-has-hint', 'kg-two');
      lineEls = null;
      // 空にした状態で高さがあれば「高さの決まったコンテナ」。高さが中身しだいのコンテナでは高さに合わせて縮めない
      // （縮めた結果の高さに合わせてしまい、元の大きさに戻れなくなるため）。
      // コンテナが非表示の間は決められないので null にしておき、表示されたときの fit() で決める
      heightFixed = root.clientWidth > 0 ? innerH() > 0 : null;
      wrongOff();
      partEl = xEl = null;
      wantX = 0;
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
      frac = blindOn ? null : fractionOf(keys);        // 本番では、正解の形を手がかりにした道は どれも通らない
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
            if (!ansEl) { ansEl = answerNode(); ansEl._mid = parts.slice(parts.indexOf(t) + 1).some(function (x) { return x && (x.t === 'op' || x.t === 'n' || x.t === 'f'); }); frag.appendChild(ansEl); }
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
      // 約分は小5の問題だけなので、画面では漢字で（problem.note・key・text は、保存や一覧との互換のため ひらがなのまま）
      // 「仮分数で」は、ふだんの判定（1字ずつ）だけの約束。「本番」では帯分数でもよいので「分数で」と出す
      if (p.note) frag.appendChild(el('span', 'kg-p-note', p.note === 'やくぶんして' ? '約分して' : blindOn && p.note === '仮分数で' ? '分数で' : String(p.note)));
      // 考え方の1行。reveal() するまでは見えない
      if (p.hint && !helped && !blindOn) {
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
      wrongOff();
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
      var max = blindOn ? (list || []).length : list && frac && !isPrefix(list, keys) ? list.length : cells.length;
      n = Math.max(0, Math.min(max, n));
      var grew = n > typed;
      typed = n;
      view.typed = n;
      var last = mark(list);
      if (blindOn) return;
      if (!typed) showX(false);
      if (grew && last) anim(last, [{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 150, easing: 'ease-out' });
    }

    // 「決定」した：わくが白く光って、ぽんと はずむ（合っているかは、まだ言わない）
    function sent() {
      if (!problem || !ansEl) return;
      root.classList.add('kg-sent');
      anim(ansEl, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
    }

    // まだ打ちかけなのに「決定」を押した：つぎに打つ所が はずむ
    function half() {
      if (!problem || !blindOn) return;
      var c = ansEl.querySelector('.kg-ans-box.kg-active'), k = ansEl.querySelector('.kg-blind-caret');
      anim(c, [{ transform: 'scale(1)' }, { transform: 'scale(1.1)' }, { transform: 'scale(1)' }], { duration: 240, easing: 'ease-out' });
      anim(k, [{ transform: 'scale(1)' }, { transform: 'scale(2.2, 1.3)' }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' });
    }

    // key を渡すと、打ったその字を、入るはずだったマスに赤く見せて すぐ消す。枠ぜんぶは赤くしない
    // （合っている前の字まで「ちがう」に見えないように）。渡さなければ、今までどおり枠が赤くなる
    function miss(key) {
      if (blindOn) return;
      clearTimeout(missTimer);
      var cell = key != null && /^[0-9.]$/.test(String(key)) && ansEl ? ansEl.querySelector('.kg-ans-ch.kg-next') : null;
      wrongOff();
      if (cell) {
        wrongEl = el('i', 'kg-ans-wrong', String(key) === '.' ? '．' : String(key));
        cell.appendChild(wrongEl);
        wrongTimer = setTimeout(wrongOff, WRONG_MS);
      }
      root.classList.toggle('kg-miss', !cell);
      missTimer = setTimeout(function () { root.classList.remove('kg-miss'); }, 320);
      anim(row, [
        { transform: 'translateX(0)' }, { transform: 'translateX(-0.16em)' }, { transform: 'translateX(0.13em)' },
        { transform: 'translateX(-0.08em)' }, { transform: 'translateX(0.04em)' }, { transform: 'translateX(0)' },
      ], { duration: 300, easing: 'ease-out' });
    }

    function wrongOff() {
      clearTimeout(wrongTimer);
      if (wrongEl && wrongEl.parentNode) wrongEl.parentNode.removeChild(wrongEl);
      wrongEl = null;
    }

    // 答えのわくの かどの小さな ✕（「ここを たたくと消せる」）。on = 1 出す、2 出して わくも ゆっくり点滅させる、0 / false 消す
    function showX(on) {
      on = on && !blindOn ? (on === 2 ? 2 : 1) : 0;
      if (!ansEl || on === wantX) return;
      wantX = on;
      if (on && !xEl) {
        xEl = el('span', 'kg-ans-x');
        ansEl.appendChild(xEl);
      }
      ansEl.classList.toggle('kg-can-erase', on > 0);
      ansEl.classList.toggle('kg-ask-erase', on === 2);
      if (on) ansEl.setAttribute('data-kg-act', 'erase'); else ansEl.removeAttribute('data-kg-act');      // ボット用の名前
    }

    // 約分わすれ：打った分数を式の行に残す（1/3 + 2/15 ＝ 14/30 ＝ □/□）。続きの約分だけを打つ。
    // f = { num, den }（judge.press が返す r.partial）。null で消す。→ 残せたら true。
    // 答えの □ が式の途中にあるとき（□ + 1/3 = 1/2）は、式の意味が変わってしまうので残さない（false。KG.Help が下の行に出す）
    function setPartial(f) {
      if (partEl && partEl.parentNode) partEl.parentNode.removeChild(partEl);
      partEl = null;
      if (!problem || !ansEl || !f || !frac) { if (problem) fit(); return false; }
      var prev = ansEl.previousElementSibling;
      if (!prev || !prev.classList.contains('kg-p-op') || prev.textContent !== '=' || ansEl._mid) { fit(); return false; }
      partEl = el('span', 'kg-p-part');
      partEl.appendChild(fracNode(f.num, f.den));
      partEl.appendChild(opNode('='));
      ansEl.parentNode.insertBefore(partEl, ansEl);
      fit();
      anim(partEl, [{ transform: 'translateX(0.6em) scale(1.12)' }, { transform: 'translateX(0) scale(1)' }], { duration: 220, easing: 'ease-out' });
      return true;
    }

    // 答えのわくを たたいた所（まわりも少し拾う。72px 以上）。その欄に打った字があればそこから、無ければはじめから消す
    function onErase(e) {
      if (blindOn || !eraseFn || !problem || !ansEl || !typed || (e.pointerType === 'mouse' && e.button !== 0)) return;
      var btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (btn && root.contains(btn)) return;
      var r = ansEl.getBoundingClientRect();
      var padX = Math.max(10, (72 - r.width) / 2);
      var padY = Math.max(10, (72 - r.height) / 2);
      if (e.clientX < r.left - padX || e.clientX > r.right + padX || e.clientY < r.top - padY || e.clientY > r.bottom + padY) return;
      e.__kgTap = root;          // 外側の KG.Platform.onTap は反応させない（KG.Pad と同じ約束）。あとから来る click も同じ
      erasedAt = now();
      var j = judgeOf ? judgeOf.get(problem) : null;
      var list = j && !j.done ? j.typed : null;
      var from = 0;
      if (frac) {
        var bar = barEl.getBoundingClientRect();
        var at = list ? list.indexOf('/') : (typed > frac.slash ? frac.slash : -1);
        if (at >= 0 && e.clientY < bar.top + bar.height / 2 && typed > at + 1) from = at + 1;      // 上の数だけ
      } else if (boxes.length > 1 && boxes[1]._from && typed > boxes[1]._from) {
        if (e.clientX > boxes[1].getBoundingClientRect().left - 6) from = boxes[1]._from;           // あまりだけ
      }
      eraseFn(from, e);
    }

    // 打ち方のまちがい（judge の 'form'）。計算のまちがいとは限らないので赤くしない：
    // 答えの枠を軽くゆらし、次に打つ所（分母の枠、または「分の」にあたる横棒）をはずませる
    function form() {
      if (!problem || !ansEl || blindOn) return;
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
      if (blindOn) return;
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
    root.addEventListener('pointerdown', onErase);
    root.addEventListener('click', function (e) { if (now() - erasedAt < 700) e.__kgTap = root; });

    var view = {
      el: root,
      problem: null,
      typed: 0,
      blind: false,
      show: show,
      sent: sent,
      half: half,
      setTyped: setTyped,
      miss: miss,
      form: form,
      ok: ok,
      setPartial: setPartial,
      /** 答えのわくを たたいたときに fn(残す字の数, event) を呼ぶ（null で やめる）。KG.Help が使う */
      onErase: function (fn) { eraseFn = fn || null; },
      showX: showX,
      /** KG.Help が考え方の1行を受け持つ：式の下の hint を作らない。inside = その行を この要素の中（下の端）に置く */
      setHelped: function (on, inside) {
        helped = !!on;
        root.classList.toggle('kg-helped', !!(on && inside));
        fit();
      },
      reveal: function () {
        if (!problem || blindOn) return;
        wrongOff();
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
        clearTimeout(wrongTimer);
        if (ro) ro.disconnect();
        window.removeEventListener('resize', fit);
        if (root.parentNode) root.parentNode.removeChild(root);
      },
    };
    return view;
  }

  KG.Judge = Judge;
  KG.Pad = { mount: mountPad, symbolsFor: symbolsFor, symbolsOf: symbolsOf, SYMBOLS: SYMBOLS };
  KG.ProblemView = { mount: mountView, inline: inlineParts, textParts: textParts, equation: equationInline, answer: answerInline, typed: typedInline };

  if (typeof module !== 'undefined') module.exports = { Pad: KG.Pad, Judge: KG.Judge, ProblemView: KG.ProblemView };
})();
