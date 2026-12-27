/*
 * KG.Learn — 出題エンジン（出題・難易度調整・SRS・記録）。仕様は docs/ARCHITECTURE.md の 4 と 12（第4版）。
 * DOM に依存しない。Node からも require できる（tools/test-learn.js, tools/sim-learn.js, tools/audit-learn.js）。
 *
 * 第4版で足した API（くわしくは下の各項）。★ は完成版のあとで足したもの:
 *   par(st, p) → { …, std, w }        std = その問題の重さ（ms。どの子でも同じ）、w = clamp(std÷3000, 0.6, 3.0)
 *   problem.quick                      即答型か（どの問題にも付く）
 *   next(st, { tier, quick: true })    もう楽に解けている即答型だけを出す（復習は出さない。null を返さない）
 *   ★ next(st, { tier: 'easy', quick: true, quiet: true })   同じく。ただし期限の来た即答型の復習を、印なしでまぜてよい（ゲームBの流星ダッシュ用）
 *   ★ problem.mix                      'group' / 'any'：重い型から始まる一騎打ち（core の連続）で、2問目から別のスキルに替わる印（下の「重い問題の間あけ」）
 *   ★ problem.review.left・report().review.left・summary().weakAll[].left   「こくふく」まで あと何回正解すればよいか（1 ＝ つぎで卒業）
 *   nextChain(st, { …, maxMs })        1手の重さ（std）の上限。連鎖の質（通った数にもどらない など）はエンジンが守る
 *   discard(st, problem)               出したが使わなかった問題の取り消し
 *   summary().skills[].tk / baseMs / pt、summary().nobi / tables / weakAll / weakCount、factStat(st, key)、nobiPt(baseMs, ms)
 *   ★ next(st, { tier, skill, lvl })   計算の名指し（下の「計算の名指し」。前は契約外の拡張だった）
 *   ★ peekBack(st, now)・summary().back  つぎに遊んだら もどってくる数（ホームに出す数。peekDue は「いま1問として出せる数」）
 *   ★ report().idle                    よそ見とみなした（安定している式が、まちがえずに1回だけ極端に遅かった）。復習にも記録にも入れていない
 *
 * 契約に書かれていない細部（ここで決めたこと）:
 *
 * ■ スキル
 * - スキル id は一意。小5の「基礎の高速化」は小2と目安時間がちがうので別 id にした
 *   （mul_mix_5 / div_basic_5 / add_2d2d_5 / sub_2d2d_5 / div_rem_5）。key は共通なので SRS と九九の表は共有される。
 *   SKILLS[].grade は系統の学年（2 か 5。小3の先取りだけ 3）。その学年の一覧は KG.Learn.skillsFor(grade)。
 * - 契約の一覧に足したもの: 小5の add_3d / sub_3d（3けたの加減。暗算の土台で、連鎖の帰属先）、
 *   小2の先取りの mul_2d1d_3 / add_3d_3 / sub_3d_3（小2の内容を終えた子が1か月で出つくさないように）。
 * - 小3の先取りは、小2の内容がほぼ正確（★1以上が 85%）で、その3割が ★2 になってから1つずつ開く。ただし わり算と何十×1けたは、下の「横道」で早く開く。
 * - 横道（LANES）：腕だめしや「教わる順」を待たずに、土台ができた子に1つずつ開くスキル。下の「1日に3つまで」「★0 が3つ前後」には数えない。
 *   小5＝受験の計算の「入り口」10こ（□の九九・25のかけ算・小数の九九・200の25%・分数と小数・1/2+1/4・6:9=2:□・25%と0.25・1.5時間＝90分・7×6+7×4）。
 *     どれも暗算で 3〜5 秒、答え方が1つに決まるものだけ。学校で習い終えている内容なので、九九の関門を通ったら「できる」（★1あつかい）と見立てて開き、
 *     easy・quick・連鎖に出す。まちがえたら見立ては取り消し（★0 になり、core のやさしい型で練習する）。10 種ぜんぶに会うのは、ゲームAで 5〜6 回目、
 *     ゲームBで 7 回目ごろ。ゲームBだけで遊ぶ ゆっくりな子は、連鎖の手にできるもの（25のかけ算・小数の九九・%）が中心で、比・単位は 8〜12 回目、
 *     まとめ算は 21 回でも半分の子が会わない（連鎖のほかの問題が1回に5〜6問しか無いため。ゲームが名指しすれば早まる）。
 *     （それまでは、目安より遅い小5だと 8 回目でも問題の 6〜7 割が 九九・わり算・2けた±・10倍1/10 で、割合や比には何週間も届かなかった）
 *   小2＝わり算（九九の6〜9のだんが、あわせて 10 問以上・正答率 85% 以上になったら）→ 何十×1けた（わり算が ★1 になったら）。
 *     まだ習っていないので ★0 から始め、core・hard（時間の圧がない）でだけ会わせる。はじめの6問は小さい数から（12÷3・20×4。gentle）。10 問までは、腕だめしの途中でも 15 問に1回ほど core の番がまわる（laneTurn）
 * - 小5の並び（order）は、基礎4つ → 入り口 → 小数・分数・割合 → 3けたの計算・筆算 の順（学校で習い終えた子が、早く受験の計算へ進めるように）。
 * - 新しいスキルは「まだ正確でない（★0）スキルが3つ前後」になるように開く。1日に3つまで。
 *   その日まだ何も開いていなければ枠を1つ広げる（★0 が6つになるまで。core をあまり頼まないゲームや1日20問の子でも進むように）。
 *   長くつまずいているスキル（8問以上で正答率 55% 未満）は枠をほとんどふさがない。
 *   その子の速さ（下の pc）だと 16.5秒をこえそうな型は、まだ開かない（助けの上限に当たるため）。15秒をこえそうな型は1つずつ。
 * - targetMs（考える時間＝最初の1打まで）は「合計の流暢の目安 − 350ms×(典型的なキー数−1)」で決めている。
 *
 * ■ 問題
 * - key は式を詰めた文字列（'7×8', '8+□=15', '2/3+1/4'）。答え方の指定があるときは '|' の後ろに付く
 *   （'3/8|小数で', '12/18|やくぶんして', '17÷5|あまり'）。同じ key なら必ず同じ問題・同じ答え。
 * - parts の分数 {t:'f',n,d} の n・d は文字列。answer.type は 'int'|'dec'|'frac'|'rem'。answer.text の分数は '2/3'（分子/分母）。
 * - むずかしさの型は3段（やさしい・ふつう・むずかしい）。easy 層はやさしい型、hard 層はむずかしい型、
 *   core 層はふつうの型（はじめたばかり・正答率 75% 未満のスキルは、やさしい型）。
 *   むずかしい型には、そのスキルの中でやさしすぎる問題（2×98・3.14×10・100−50・×1 など）を出さない（easyForHard / hardW）。
 * - problem.quick（即答型）＝「覚える型のスキル（recall）か、考える目安（targetMs）が 3.3 秒以下のスキル」で、答えが 5 キー以下の問題。
 *   小2：10までのたし算ひき算・くり上がり・くり下がり・九九・わり算・何十の計算・2けた±1けた（くり上がりなし）・何百・何十×1けた。
 *   小5：九九・わり算（九九の逆）・3.14・平方数・分数と小数・小数点うつし・受験の計算の入り口（まとめ算をのぞく）。連鎖のつなぎ・息つぎの手も quick=true。
 *   時間で区切る見せ場（流星など）に出してよい問題の印。ゲームが自分で「T が 6 秒以下」などと判定しなくてよい。
 *
 * ■ 時間
 * - 考えた時間 = max(firstKeyMs, ms − 2×keyMs×(キー数−1))。1打目だけ先に押して途中で考えても速く見えないようにするため。
 *   firstKeyMs が無ければ ms − keyMs×(キー数−1)。
 * - par.T = しんそくライン（考える時間）＋ keyMs×(キー数−1)。firstKeyMs に1打目の指の動きが入っているので、
 *   足すのは残りのキーのぶんだけ。par.typeMs（打つ時間の見込み）は契約どおり keyMs×キー数。
 * - par.std = その問題の重さ（ms）＝ スキルの流暢の目安（targetMs）＋ 350ms×(答えのキー数−1)。その子の速さ・記録・打鍵に関係なく、
 *   同じ問題ならいつも同じ値。連鎖のつなぎ・息つぎは短い固定値（小2 2200・小5 1500 ＋ 350ms×(キー数−1)）。
 *   par.w = clamp(std÷3000, 0.6, 3.0)。ゲームの進み（高度・ダメージ）は T ではなく w で決める
 *   （T で重みを付けると、速くなって T が縮むほど同じ正解の値打ちが下がる）。
 * - ゆるい目安（流暢の目安の 1.6 倍）を T に使うのは、生まれてはじめての数問（その子の速さ pc がまだ測れていない st.pn < 8 の間）だけ。
 *   そのあとは、記録の無い・少ないスキルでも「その子の速さ pc × 係数 sc × スキルの流暢の目安」（下限は流暢の目安）から T を出す。
 *   記録が 5 回たまるまでは、その推定と実測をまぜる。新しいスキルが開くたびに S が出やすくなり、回を追って S が減っていくのを防ぐ。
 *   助けを出す時刻（assistAt / revealAt）は今までどおりゆっくり（ゆるい目安から計算する）。
 *   連鎖のつなぎ・息つぎの T も、はじめての数問のあとは「固定値 × max(1, pc × sc)」（ゆっくりな子が つなぎの手で S を取れなくならないように）。
 *   std・w と助けの時刻は固定値のまま。
 * - 係数（0.9）は、本人基準で判定した問題の S が 3〜4割から外れたら 0.8〜1.0 の間でゆっくり動かす。
 * - assistAt は覚える型で 2.2×（本人のふだんの時間）（4.5〜10秒。ゆっくりな子は15秒まで）、手順型で 2.5×（8〜17秒）。
 *   revealAt はその 2.5〜5秒あと（最長 19.5秒）。生まれてはじめての8問は、キーをさがす時間として 12秒以上待つ。
 * - state.pc = その子ぜんたいの速さ（考える時間が流暢の目安の何倍か。はじめての8問は数えない）。
 *   まだ記録のないスキルの「遅い」の判定・しんそくの目安・助けの時間・新しいスキルを開くかどうかに使う。
 *   ゆっくりな子の最初の数十問が「遅い」というだけで復習に入ったり、ずっと B だったりしないように。
 * - 助けが出ただけ（まちがえていない）の問題で、ふだんの時間×1.6 が助けの時間をこえている（＝上限の17秒に当たっている）ときは、
 *   固まったのではなく時間のかかる型なので、まちがい扱いにしない（覚える型なら「遅かった」と同じ扱い、手順型は復習に入れない）。
 * - report の rank は時間が使えないとき null。ms が長すぎる（60秒超かつ目安の10倍超）ときは noTime 扱い。
 * - parBefore/parAfter は「そのスキルの本人ベスト（中央値）が3%以上更新された」ときだけ数値が入る。ほかは null。
 * - 時間切れ（手順型を、まちがえずに考えているうちに答えが出た。17〜19.5秒）は、計算ちがいと分ける：正答率には半分（0.5）、
 *   復習は同じ日には出さず 1日後 → まだ時間切れなら 3日後 → 7日後（箱は2のまま。卒業は遠くならない）、
 *   腕だめしでは不合格（0）でなく見送り（−1。あとで教わる順に開く）。同じ合戦に同じ重い問題がもどって、また 20 秒固まるのを防ぐ。
 * - 助け（assisted）だけで正解した問題の正答率への響きは 1−1/キー数（1けたの答えは 0、4キーの分数は 0.75）。
 *
 * ■ 層（tier）
 * - sure=★2以上で特に速く確実なもの / easy=★1（正確だがまだ遅い）75%＋★2以上25% /
 *   core=★0（新しい・まだ不正確）。★0 だけだと正答率が 6〜7割に落ちるので、★0 の正答率に応じて
 *   「正確だがまだ遅い」スキルを最大で半分までまぜ、8割台に保つ / hard=core の後ろのほう＋次に開くスキル＋ボス用。
 * - 復習として出した問題の tier は 'core'（時間の圧をかけない側）。problem.review = { box, light? }。
 * - 明示の 'core' がつづく間は同じスキルを最大4問つづける（武将の一騎打ち用）。1問目はやさしい型
 *   （もう安定しているスキルは半々）。途中に割り込めるのは同じスキルの復習だけ。
 *   復習から始まった一騎打ちは、そのスキルでつづける。腕だめし中も、2問で関門を通ったあと3問目まで同じ計算をつづける
 *   （1問目には、まだ見ていない関門を選ぶ。重い型のときは続けない）。
 * - 小5は、同じ計算ばかりにしない（spread）：18 問より多く解いた計算は、easy・quick・連鎖で、解いた数に反比例して選ばれにくくする（0.28 倍まで）。
 *   core にまぜる「正確だがまだ遅い」スキルも、まだ数の少ないものから選ぶ。sure の quick（流星タイム）は九九・わり算が主役のまま（入り口は 4〜5 問に1問まで。SURE_LANE）。
 * - 重い問題の間あけ（ぜんたいの速さ pc が目安の 1.3 倍以上の子だけ）：その子が 12 秒をこえそうな型を「重い」とみなす（pc が 1.6 をこえたら、その分だけ上げる。16.8 秒まで）。
 *   じっさいに 12 秒をこえた問題のすぐ次は 8 秒まで、そのあと2問は 12 秒までの型から選ぶ（core / easy / hard・腕だめしの関門・箱1以上の復習。箱0は「3〜6問あと」を守るので対象外）。
 *   一騎打ちの重い型は1問だけで、2問目からは同じ仲間（group）の 10 秒以内の型（無ければ別の計算）。1問目に problem.mix を付けて知らせる。
 *   小5だけ、重い問題が6問出ていなければ core の半分は、いま伸ばしている重い型にする（受験の勉強で伸びる問題を へらしすぎない）。
 *   目安どおり・速い子の出題は変わらない。
 * - 受験の型の番（小5だけ。プレイテスト3周目。EXAM・examTurn）：腕だめしのあと、core / hard の何割かを、中学受験の本番で差がつく型
 *   （通分のたし引き・分数の×÷・逆算・四則まじり・小数×小数・割合・比・くふう2つ・時間と速さ）にまわす。割合は、その型のうち「3問以上・7割は合う」ものの数で
 *   1割 → 4割半（目安の 1.3 倍以上かかる子は、core の番が少ないので 5割 → 8割半）。しばらく出ていない3つから1つ。1つの型は1回のプレイに3問まで。
 *   もう速い（★2）型は、★1 までの型が1つも無くなったときだけ。調子の悪いとき・腕だめし中・2問つづけてつまずいた直後は、しない。
 *   この回に 12 秒をこえた問題（state.hl）が1つ出たら 11.5 秒まで、2つ出たら 9.5 秒までの型だけから選ぶ（重い問題だらけの回にしない）。
 *   これが無いと、3週目の core が整数の筆算（3けた÷1けた・十いくつ×十いくつ など）で埋まり、ゲームAで 1プレイ 4 問 → 2.6 問に へっていた（いまは 5 問前後。遅い子は 1.8 → 2.6 問）。
 *   ゲームBは core を頼むのが1回に1〜2問なので、ほとんど変わらない（1.3〜1.6 問）
 * - 同じ分母の分数（frac_add_same）は、はじめの2問が続けてできたら、通分（かんたんな型も）が開いている子には しばらく出さない（200 問に1度。passed）。
 *   腕だめしで通分が通った子には、その2問も easy でだけ会わせる。問題は、答えの約分がいる組・ちょうど1になる組が主役で、直前の3問と同じ分母は出さない。名指しと復習は、いままでどおり
 * - 1回のプレイで同じスキルが6問をこえたら、core / hard ではだんだん選ばれにくくする（単調にしない）。
 *   どの層・連鎖でも、1つのスキルが1回のプレイの4分の1をこえたら、ほかに候補があるかぎり選ばない。
 *   同じスキルが2問つづいたら3問目はほぼ選ばない。エンジンが自分ではさむ復習（auto・core）も、同じスキルが3問つづいた直後は1問待つ。
 * - core でいちどに伸ばすのは、教わる順の早い4つまで。つまずいているスキルは1回のプレイに3問ほど・復習は4問まで。
 * - ひと息：2問つづけてまちがえた（答えを見た・助けが出たも含む）直後は、どの層を頼まれても確実に解ける問題を出す
 *   （review は null、peekDue は 0）。正解するまで続ける（腕だめし中は2問まで）。連鎖でもはたらく。problem.tier は頼まれた層のまま（auto は 'sure'）。
 * - 計算の名指し：next(st, { tier, skill, lvl, maxKeys, maxMs, quick, avoid, now, rng })
 *   ・skill のスキルの問題を返す。problem.tier は頼んだ層（省略・'auto' は 'core'）。復習の印は付かない。ひと息・復習の割り込み・腕だめしの関門・
 *     一騎打ちの続きよりも優先する（まちがいが2問つづいた直後に名指しするかは、ゲームが決める）
 *   ・lvl ＝ むずかしさの型（0 やさしい・1 ふつう・2 むずかしい）。省略すると hard は 2、core は 1、ほかは 0
 *   ・まだ開いていないスキル・ボス用のスキルも出せる。出しただけでは開かない。記録（正答率・速さ・復習）は付き、名指しで3問つづけて正解すれば開く
 *     （report().unlocked に入る）。腕だめしの関門のスキルなら、合否にも数える
 *   ・知らない id・いまの学年の系統でない id は、skill を渡さなかったのと同じ
 *   ・maxKeys（答えのキー数）・maxMs（重さ std の上限。名指しのときだけ見る）・quick（即答型だけ。tier は sure / easy になる）に合う問題が、そのスキルで
 *     作れないときは null にせず、skill を渡さなかったのと同じ問題を返す（このとき maxMs は見ない）。ゲームは p.skill で見分けられる
 *   ・tier: 'review' との組み合わせは、そのスキルの期限の来た復習だけ。無ければ null
 *   ・tier: 'core' の名指しは一騎打ちに数える：つづけて（名指しなしで）core を頼むと、同じ計算がつづく。直前と同じ式は出さない。discard で取り消せる
 * - easy 層：ゲームが core をあまり頼まず、★0 のスキルの出題が全体の 15% を切ったら、★0 のうち解いた数の少ない2つを
 *   やさしい型で3割ほどまぜる（連鎖が中心のゲームB・1日20問の子で、★0 が何週間も育たないのを防ぐ）。
 *   その子には 12秒をこえそうなスキルは easy では少なめに、15秒をこえそうなスキルは core でも少なめ・やさしい型にする。
 * - next(st, { tier, quick: true })：その子がもう楽に解けている即答型だけを返す（流星タイム・流星ダッシュ用）。
 *   えらぶのは、流暢（★2以上）な即答型のスキル。easy では、正確（★1・正答率8割以上）で 6 秒以内に解けそうなものも
 *   （正答率が低いほど少なめ。sure では、流暢なものが2つに足りないときだけ 9割以上のものを足す）。
 *   それでも3つに足りない子（ゆっくりな子・正答率がゆれている子）には、正答率8割以上の即答型を速く解ける順に3つになるまで足す
 *   （1つしか無ければ7割以上をもう1つ）。同じスキル・同じ式ばかりになるのを防ぐため。直前の5問と同じ式は出さない。
 *   腕だめし中は、いま調べているスキルより前の「たぶんできる」即答型。何も無ければ、その学年でいちばんやさしい即答型。
 *   復習は返さない（期限の来た復習・静かな復習・腕だめしの関門も出さない）。ひと息の最中でも即答型（とくに確実なもの）。
 *   null を返さない。problem.tier は 'sure' か 'easy'（ほかの層を頼まれたら 'easy'）。maxKeys・avoid は next と同じ。
 *   同じスキルの連続・1回のプレイのスキルの数・のびる問題の割合などの見張りは、ふつうの next と同じに数える。
 * - discard(st, problem)：出したが使わなかった問題（連鎖の選び直し・使わなかった先読み）を取り消す。出しっぱなしの一覧から外し、
 *   見張りの数え方（同じスキルの連続・1回のプレイのスキルの数・のびる問題の割合・復習の数え方・一騎打ち・ひと息・連鎖の通った数）を
 *   「出さなかった」形にもどす。うしろから順に取り消せば、そのあとの出題は「出さなかった」ときと同じになる。途中の1つだけ取り消してもよい。
 *   もう答えた問題・出していない問題は false。もどらないのは、腕だめしで開いたスキルの印（u）と最後に遊んだ時刻（lastT）だけ（出題は変わらない）。
 *   取り消し用の控えは state.un（出しっぱなしの問題ぶんだけ。最大12。13問より前に出した問題は取り消せず false）。答えるか、セッションが変われば消える。
 *
 * ■ 腕だめし（最初の数十問）
 * - 関門（PROBES）：小2は 12、小5は 9。小5は基礎を2つ（九九・2けたのひき算）だけ確かめて、すぐ小数・3.14・分数へ進む。
 *   ゆっくりな小5（目安の 1.3 倍以上）には、12 秒をこえそうな関門（分数・逆算）を出さず見送る。
 *   いちばんはじめの回（26 問まで）は、目安より遅い・まだ速さの分からない小5には、軽い関門から見せる（順番どおりだと、はじめての一騎打ちが 小数×小数 の3連続になる）。
 *   3.14 に はじめて会う4問は、3.14×2〜9 から。
 *   長くても 小2 160 問・小5 110 問で打ち切る（見終わっていない関門は見送って、教わる順に開く）。1問だけ見た関門が残っていれば、あと 20 問まで待つ
 *   （ゲームBでは、この「途中の関門」がほぼ必ず残るので、目安どおりの小5でも 130 問＝4〜5 回目に終わる）。
 * - 'core' / 'hard' / 'auto' では必ず、'easy' ではすぐ解ける型（合計の目安 6.5秒以下）にかぎり、腕だめし中のスキルを出す（重い関門はとばして、軽い関門を先に）。
 *   'sure' と 'review' では出さない。連鎖では、連鎖の1手にできるスキルだけ進む。
 *   2問つづけて初回正解で通過（2問とも目安以内なら「速い」）。合否は正確さだけで決め、遅いだけでは落とさない
 *   （はじめての画面でもたついた数問のせいで、できる子が最初のスキルに何日も閉じこめられるため）。
 *   2回まちがえたら不合格（最初の関門だけ3回。同じスキルは5問まで）。不合格のスキルと、いっしょに見るはずだったやさしいスキルは
 *   開かない（あとで教わる順に3つずつ開く。ぜんぶ ★0 で開くと、つまずいた子ほど10個以上かかえる）。
 *   3つ不合格になったら、または4問つづけてまちがえたら、残りは調べない。その子の速さだと助けの上限に当たる長い型の関門も出さない。
 *   easy でも、関門が8問以上出ていなければ重い型を出す（core を頼まれないゲームで腕だめしが何日も終わらないのを防ぐ）。
 *   終わったら report の戻り値に placed:true が付く。summary().placing で途中かどうかがわかる。
 *
 * ■ SRS
 * - 箱0（同じプレイ内の再出題）は 'auto' / 'core' / 'review' の呼び出しで、期限（3〜6問あと）が来ていれば最優先で出る。
 *   'sure' / 'hard' には割り込まない。'easy' には軽いものだけ（下の「静かな復習」）。
 *   答えを見た問題・2回ミスした問題は、時間の圧がある場面には出さない。
 *   ゲームが 'review' を名指しで頼んだときは、予定（3〜6問のどこか）を待たず、3問あとから出す（復習の枠が少ないゲームBで、同じ回のうちに戻せるように）。
 *   1回ミスだけの「軽い」項目は review:{box:0, light:true}。正解で消える（review.cleared にはしない）。同じ回にもどせなければ、次の回・あした…と持ちこす
 *   （14日・新しい12こまで。前は 24 時間で捨てていたので、毎日同じ時刻に遊ぶ子ほど まちがいが戻らなかった）。
 *   箱0のまま回が変わり、次の回に出て正解したら、箱1（次の回）の分も済んだことにして箱2へ。
 *   review.cleared は「卒業（こくふく）」のときだけ true。review.up は箱が上がったか。
 * - 卒業の時期と、復習の間隔は別：間隔（次の回・1・3・7・16日）は どの式も同じ。「こくふく」にする箱（it.g）は式ごとにちがう。
 *   できているスキル（★1以上・正答率85%以上）で復習中に1度もまちがえていない式は箱3（約5日目）、ほかは箱4（約12日目）、復習でまちがえるたびに1つ遠く（箱5まで）。
 *   その子の最初の1つだけは箱2（あくる日の正解。なにが起きるのかを最初の1週間のうちに見せる）。
 *   卒業したあとも、残りの間隔（箱5の次まで）は印なしで見守る（it.ok。静かな復習・ふつうの出題に出る。復習の数・山・にがての一覧には数えない）。
 *   それでも期限を3日すぎて出ていない見守りの式は、流暢なスキルなら easy（3割）、ほかは core（半分。一騎打ちなら そのスキルでつづける）で、印なしで先に出す。
 *   見守りでまちがえたら復習の列にもどす。卒業のかかった式は、1回のプレイに1つだけ先に出す（箱の小さい順だけだと後回しになりつづける）。
 * - よそ見と「にがて」を分ける：覚える型のスキルが安定していて（8問以上・正答率 85% 以上・直近の4分の3が本人の中央値の 1.6 倍以内）、その式も前に
 *   速く正しく答えているのに、まちがえずに1回だけ極端に遅かった・助けや答えが出た → 復習に入れず、正答率・速さ・ひと息・腕だめしにも数えない（report().idle）。
 *   10までの計算（5問以上解いて正確なら）と ×1 は、はじめて出た式でも同じ。連鎖のつなぎ・息つぎの手（18−10 など）も同じ。同じ式で 30 日以内に2回目が起きたら、よそ見とは言わず記録に入れる。
 *   2回目は、助け・答えが出たなら復習へ。遅かっただけなら、2.4 倍をこえたときか、その式の記録が ふだんの 1.5 倍より遅くなったときに復習へ（下の「遅かった」の決まり）。
 *   いつもは速い式の 1.8〜2.4 倍を2回で入れると、よく会う九九ほど たまたまで入り、目安より遅い小2で 1プレイ 0.05 → 0.09 件に もどった（本当に遅い式が入る割合は 83% で同じ）
 *   まちがえたとき・まだ安定していないスキル・はじめて出た九九の式・よくまちがえる式・復習として出た式は、いままでどおり。控えは state.yo。
 * - 「遅かった」だけの式（覚える型。まちがえていない・助けも出ていない）は、その子のふだん（そのスキルの中央値。5問たまるまでは、ぜんたいの速さ）とくらべて見る。
 *   ふだんの 2.4 倍をこえた（極端に遅い）→ その1回で復習へ。1.8〜2.4 倍 → 印だけ付けて（控えは同じ state.yo。速さの記録には入れる）、30 日以内の2回目で復習へ
 *   （上の「よそ見」と言える安定した式は、2回目からも印だけ。その式の記録が遅くなってから）。
 *   その式の記録が もともと ふだんの 1.5 倍より遅ければ、待たずに1回目で。report().slow は、いままでどおり 1.8 倍から true（復習に入ったかは addedToReview で見る）。
 *   前は 1.8 倍なら1回で復習に入れていた：速さの変わらない子でも 20 問に1問は たまたま 1.8 倍をこえるので、正しく答えているのに「もどってくる相手」がふえた
 *   （目安より遅い小2で 1プレイ 0.28 件 → 0.09 件。本当に遅い式が復習に入る割合は変わらない）。復習として出た式が遅かったときは、いままでどおり（同じ箱でもう一度）
 * - ゲームが review をあまり呼ばなくても滞らないように、期限の来た復習が4つをこえてたまったら、
 *   明示の 'core'（一騎打ちの途中を除く）でも復習を出す（たまっているほど多く、最大6割）。
 * - ゲームが review ばかり呼んでも新しいスキルの練習が止まらないように、復習が2問つづき、その間 ★0 のスキルが
 *   出ていなければ、次の 'review' は null を返して1回ゆずる（peekDue もその間は箱0の数だけを返す）。
 *   'core' か 'hard' の問題が1問出れば元にもどる。腕だめし中は復習1問ごとにゆずる。
 * - 静かな復習：easy 層（と easy / sure の連鎖）では、期限の来た復習のうち「軽い箱0（1回ミスして自分で直した問題）」と
 *   「箱2〜（卒業の回の手前まで）」と見守り中の項目を、ふつうの easy の問題としてそっと出す。軽い箱0は、できるスキル（★1以上）のものならどの easy の場面でも先に、
 *   箱2からは easy で選ばれたスキルに期限の問題があるとき7割で。問題に review の印は付けず、report も review を返さない
 *   （ミスしたときだけ addedToReview:'days'）。箱は進む／戻る。
 *   easy が大半を占めるゲームでも復習が予定の日に回り、review の枠を新しいスキルの練習に回せるようにするため。
 *   答えを見た直後の直し（重い箱0・箱1）と卒業の回は、かならず印つき（review / core / auto）で出す。
 * - 「1日後」などは午前3時を日付の境目にした暦日で数える（きのうの夕方 → きょうの昼でも出る）。
 * - 手順型のスキルは SRS に1スキル6項目まで（ボス用のスキルは2項目まで）。苦手リストが1つのスキルで埋まらないように。
 * - 復習の山に上限：近いうちに出し直す項目（箱2以下＋期限の来たもの）が「1日に解く量の 6分の1（8〜20問）」をこえている間は、
 *   新しいまちがいを日をまたぐ復習に積まず、軽い項目にする（addedToReview は 'session'）。軽い項目は、出し直しでもまた まちがえたら次の回へ回す（あわせて4回まで。前はそこで捨てていた）。
 *   「遅かっただけ・助けが出ただけ」は 12分の1（4〜10問）で止める（こえているときも、軽い項目として1度は出し直す）。雪だるま式に増えて、復習ばかり・新しいスキルが開かない、を防ぐ。
 * - 同じ式を2問続けて出さない（どの呼び方でも）。
 * - 正解だが遅い → 同じ箱でもう一度、は1つの箱で1回だけ（2回目は遅くても次の箱へ）。
 *   同じプレイ内の出し直しは、覚える型で3回・手順型で2回（つまずいている手順型は1回）まで。それでもだめなら箱1（次のセッション）へ送る。
 * - 学年を切り替えたあとは、いまの学年の系統のスキルの項目だけを出す・数える（小5の分数が小2に出ない）。もどせばまた出る。
 *
 * ■ そのほか
 * - セッションは startSession で始まる。呼ばれなくても、30分あくか endSession のあとなら次の出題で自動的に始まる。
 * - 連鎖（nextChain）: 小2は1本の連鎖を「たし算ひき算」か「九九」にまとめる。九九の連鎖でも、九九だけで続かない所
 *   （わり算がまだ・その段がまだ）は、たし算ひき算に切りかえる。たし算ひき算の連鎖にも、九九ができる数では × ÷ を少し混ぜる。
 *   九九が固まった子（kukuSolid。6〜9のだんが あわせて 10 問以上・正答率 85% 以上）では、その × ÷ をふやし、九九から始まる連鎖も 45% → 60% にする
 *   （2〜3週目の × ÷ の手が 14% → 17〜20%）。流暢な（この子たちでは、★1＝正確なら）「10までの計算」の手は さらに少なく。
 *   ★1 で見ないと、目安より遅い子（★2 にならない）では、わり算で1けたに下りたあと 4+3 → 7−2 → 5+5 が続き、軽い手が 8.5% → 11%（多い子は 35%）に ふえていた。いまは 7%
 *   『何十をひいて1けたにもどす』はつなぎの1手（chain.bridge=true）。小2の「2けた±何十」、小5の「141−5」「35×10」「350÷7」のように
 *   帰属先のスキルよりずっと軽い手は息つぎ（chain.light=true）。どちらもスキルの記録に数えず、par は短い固定値、problem.quick=true。
 *   小5は + − × ÷ と ×10・÷10・×0.5・×1.5・×2/3 などと、かんたんな割合（「200 の 25%」。chain.op は 'の'、operand は '25%'）を混ぜる。同じ演算は3回まで。続けられないときは null。
 *   エンジンが守ること（ゲームが選び直さなくてよい）:
 *   ・その連鎖で通った数にもどらない。直前の手の打ち消し（+3 のあと −3）・直前の式から答えが見える手（6×7=42 のあと 42÷6）を出さない
 *   ・つなぎ・息つぎは3手に1回まで（続けない）。連鎖の1手目にも使わない
 *   ・行き止まりになる手を選ばない（次の手・その次の手まで先読みする。次の手は sure で頼まれても続けられること）
 *   ・小2：同じ十の位の中で行ったり来たりしない（36 → 43 → 37 → 45）。九九の連鎖が「×」と「−何十」の交互にならない
 *   ・小5：きたない数を通らない（小数は 10 以下の小数第1位まで・□.5（100 まで）・0.25 のなかまだけ。18.5×0.5・26.5−0.1 は出ない）、
 *     筆算になる手を出さない（94×9・32.3×3・364×7）、小数は2手つづいたら整数にもどる、3けたの半端な数にいつづけない
 *   ・1本の連鎖で同じスキル・同じ「演算＋数」（×0.5、+9）をくり返さない。直前の手と同じ「演算＋数」（−0.5 のあと −0.5）は出さない
 *   ・小2：何十±何十の手を3手つづけない。小5：答えを読むだけのたし算（200+20・900+64・35+30）を続けない
 *     （2けた＋何十で和が100未満は息つぎ。何百＋2けたは少なめ）
 *   ・opts.maxMs：1手の重さ（par.std）の上限。opts.maxKeys と同じく、こえる手は出さない
 *   ・同じ from でもう一度頼まれたら（直前に出した手をゲームが使わなかった）、その手を取り消して別の手を出す（選び直し）
 *   腕だめし中の小5は、九九・わり算・2けたのたし算ひき算を「たぶんできる」として使う（まっさらでも6手つづく）。
 *   わり切れない整数どうしのわり算は、ふつうの問題と同じ key（'34÷4|小数で'）と note を付ける。
 * - うでだめし（DRILLS）：前からの種目の id・中身・数・メダルの線は変えない（記録がくらべられなくなる。test-learn が見張る）。10 問の短い種目（プレイテスト3周目）は
 *   inv10（□の九九）・dec10（小数の九九）・ratio10（比）・pctdec10（%と小数）・borrow10（小2の くり下がり）。目安より遅い子でも1分以内。メダルの線の決め方は、ほかと同じ。
 * - baseMs（のびポイントのもと）：スキルごとに、きれいな正解が5回たまり、通算16問をこえた時点の「考えた時間の中央値」を state.skills[id].b0 に
 *   しまう。そのあとは動かない。古い保存データ（b0 が無い・120秒をこえるこわれた値）は、migrate のとき いまの速さ（ms）を入れる（のびポイントは 0 から始まる）。
 *   pt は 0 で切るので、速さが変わらない子でも ms のゆれのぶん（1スキルあたり 8〜10）は足される。日によって合計が下がることもある。
 *   summary().skills[] に tk（典型的なキー数）・baseMs（まだなら null）・pt ＝ max(0, round((baseMs÷ms − 1)×100)) を足した。
 *   summary().nobi = { total（pt の合計）, top: [{ id, short, baseMs, ms, pt }]（大きい順に5つまで）}。
 * - summary().highlight の 'speed'（きょう はやく なった計算）は、きのうまでの「1日の終わりの速さ」でいちばん速かったもの（state.skills[id].hb）を
 *   10% 以上こえ、その日の正解が4問以上のときだけ。速さの変わらない子で出る日は 15%、のびる子で 37%（前は 60% と 70%）。
 * - 成長ノート用の集計（summary）：tables ＝ 小5の表（3.14・平方数・分数と小数。マスごとに key・text・parts・answer・n・ms・acc）、
 *   weakAll ＝ 復習待ちの全項目（stage: 箱3未満 'practice'／3以上 'near'。parts・answer つき）、weakCount ＝ { total, practice, near }。
 *   weak は今までどおり先頭12件。1つの事実の記録は factStat(st, key) → { n, ms, acc }。
 * - 2つの数の組は「条件に合う組をどれも同じ確からしさで」引く（b を a に合わせた範囲から引くと、+1・−9・答えが何十 が3割になる）。
 * - 時計のくるい：now が数でなければ今の時刻を使う。startSession で、未来に残った時刻・何年も先の期限を直す（日別の記録は消さない。
 *   summary は未来の日付を出さない）。時計が6時間以上もどったら新しいセッションとして始める。
 * - migrate は、どんな値（null・配列・文字列・数が文字になった状態）を渡されても遊べる状態を返す。直せない SRS の項目は捨てる。
 * - report：ms が 120ms 未満（人には出せない速さ＝計時の不具合）は noTime 扱い。misses が負なら 0。
 * - summary の days[] と today に pace（流暢の目安の何倍の時間で解いたか。1.0＝目安ぴったり、小さいほど速い）を足した。
 *   easyAvgMs は easy 層の中身が先へ進むと上がることがあるので、成長の表示には pace・スキル別の ms・うでだめしが向く。
 * - 乱数: next 系は opts.rng、report の中（箱0の間隔）は state.rs を種にした内部の乱数（同じ状態なら同じ結果）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});

  var P = '+', M = '\u2212', X = '\u00d7', D = '\u00f7', BOX = '\u25a1';
  var DAY = 86400000, DAY_SHIFT = 3 * 3600000;

  // ============================================================ 数の道具
  // 小数の誤差を出さないため、計算はすべて整数か有理数（分数）で行う。

  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a; }
  function lcm(a, b) { return a / gcd(a, b) * b; }
  function Q(n, d) {
    if (d === undefined) d = 1;
    if (d < 0) { n = -n; d = -d; }
    var g = gcd(n, d) || 1;
    return { n: n / g, d: d / g };
  }
  function qadd(a, b) { return Q(a.n * b.d + b.n * a.d, a.d * b.d); }
  function qsub(a, b) { return Q(a.n * b.d - b.n * a.d, a.d * b.d); }
  function qmul(a, b) { return Q(a.n * b.n, a.d * b.d); }
  function qdiv(a, b) { return Q(a.n * b.d, a.d * b.n); }
  function qnum(s) {            // '3.14' → 157/50
    s = String(s);
    var i = s.indexOf('.');
    if (i < 0) return Q(parseInt(s, 10), 1);
    return Q(parseInt(s.slice(0, i) + s.slice(i + 1), 10), Math.pow(10, s.length - i - 1));
  }
  // 有理数 → 小数の文字列（先頭の 0 あり・末尾の 0 なし）。割り切れなければ null
  function decStr(q) {
    var n = q.n, d = q.d, k = 0, g;
    if (n < 0) return null;
    while (d !== 1) {
      if (k >= 8) return null;
      n *= 10; g = gcd(n, d); n /= g; d /= g; k++;
    }
    var s = String(n);
    if (k === 0) return s;
    while (s.length <= k) s = '0' + s;
    return s.slice(0, s.length - k) + '.' + s.slice(s.length - k);
  }
  function ds(n, scale) { return decStr(Q(n, scale)); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function isDigit(c) { return c >= '0' && c <= '9'; }
  function median(arr) {
    if (!arr || !arr.length) return 0;
    var a = arr.slice().sort(function (x, y) { return x - y; }), m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  function ri(r, a, b) { return a + Math.floor(r() * (b - a + 1)); }
  function pk(r, arr) { return arr[Math.floor(r() * arr.length)]; }
  function chance(r, p) { return r() < p; }
  function wpk(r, arr, w) {
    var tot = 0, i;
    for (i = 0; i < w.length; i++) tot += w[i];
    var x = r() * tot;
    for (i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return arr[i]; }
    return arr[arr.length - 1];
  }
  function wpkIndex(r, w) {
    var tot = 0, i;
    for (i = 0; i < w.length; i++) tot += w[i];
    if (!(tot > 0)) return -1;
    var x = r() * tot;
    for (i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }
    return w.length - 1;
  }

  // ============================================================ 式の文字列 → 問題
  // 生成器は「式を詰めた文字列」だけを返す。表示用の parts・答え・ヒントはここで作る。
  // SRS は key（＝この文字列）だけを覚えておけば、同じ問題を作り直せる。

  function tokenize(str) {
    var parts = [], i = 0, x = '';
    function flush() { if (x) { parts.push({ t: 'x', v: x }); x = ''; } }
    while (i < str.length) {
      var c = str[i], j, k;
      if (isDigit(c)) {
        j = i; while (j < str.length && isDigit(str[j])) j++;
        if (str[j] === '/' && isDigit(str[j + 1] || '')) {          // 分数 n/d
          k = j + 1; while (k < str.length && isDigit(str[k])) k++;
          flush(); parts.push({ t: 'f', n: str.slice(i, j), d: str.slice(j + 1, k) }); i = k; continue;
        }
        if (str[j] === '.' && isDigit(str[j + 1] || '')) { j++; while (j < str.length && isDigit(str[j])) j++; }
        flush(); parts.push({ t: 'n', v: str.slice(i, j) }); i = j; continue;
      }
      if (c === P || c === M || c === X || c === D || c === '=') { flush(); parts.push({ t: 'op', v: c }); i++; continue; }
      if (c === BOX) { flush(); parts.push({ t: 'b' }); i++; continue; }
      if (c === '(' || c === ')') { flush(); parts.push({ t: 'p', v: c }); i++; continue; }
      x += c; i++;
    }
    flush();
    return parts;
  }

  // n / f / op / かっこ だけの式を有理数で計算する
  function evalParts(parts) {
    var out = [], ops = [], prec = {}, i, p;
    prec[P] = 1; prec[M] = 1; prec[X] = 2; prec[D] = 2;
    function apply() {
      var o = ops.pop(), b = out.pop(), a = out.pop();
      out.push(o === P ? qadd(a, b) : o === M ? qsub(a, b) : o === X ? qmul(a, b) : qdiv(a, b));
    }
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      if (p.t === 'n') out.push(qnum(p.v));
      else if (p.t === 'f') out.push(Q(+p.n, +p.d));
      else if (p.t === 'op' && prec[p.v]) {
        while (ops.length && ops[ops.length - 1] !== '(' && prec[ops[ops.length - 1]] >= prec[p.v]) apply();
        ops.push(p.v);
      } else if (p.t === 'p') {
        if (p.v === '(') ops.push('(');
        else { while (ops.length && ops[ops.length - 1] !== '(') apply(); ops.pop(); }
      } else throw new Error('KG.Learn: 計算できない式 ' + JSON.stringify(parts));
    }
    while (ops.length) apply();
    return out[0];
  }

  function textOf(parts, note) {
    var s = '', i, p;
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      if (p.t === 'op') s += ' ' + p.v + ' ';
      else if (p.t === 'f') s += p.n + '/' + p.d;
      else if (p.t === 'b') s += BOX;
      else s += p.v;
    }
    s = s.replace(/\s+/g, ' ').replace(/^ | $/g, '');
    return note ? s + '（' + note + '）' : s;
  }

  var UNIT_RE = /^(%|km|cm|mm|kg|mL|dL|時間|m|g|L|t|分|秒)/;
  var REM_TAG = 'あまり';

  function answerOf(a) {       // '56' | '0.75' | '2/3'（分子/分母）| '3r2'
    var i = a.indexOf('r'), keys;
    if (i >= 0) {
      var q = a.slice(0, i), r = a.slice(i + 1);
      return { type: 'rem', keys: (q + r).split(''), text: q + 'あまり' + r, unit: '', split: q.length };
    }
    i = a.indexOf('/');
    if (i >= 0) {
      keys = a.slice(i + 1).split('');           // 分母が先（「3分の2」の順）
      keys.push('/');
      keys = keys.concat(a.slice(0, i).split(''));
      return { type: 'frac', keys: keys, text: a, unit: '' };
    }
    return { type: a.indexOf('.') >= 0 ? 'dec' : 'int', keys: a.split(''), text: a, unit: '' };
  }

  // g = '7×8' | '3/8|小数で' | ['300の20%', '60']（計算で出せない答えは生成器が渡す）
  function build(def, g) {
    var str = typeof g === 'string' ? g : g[0], ans = typeof g === 'string' ? null : g[1];
    var bar = str.indexOf('|'), expr = bar < 0 ? str : str.slice(0, bar), tag = bar < 0 ? '' : str.slice(bar + 1);
    var parts = tokenize(expr), i, hasF = false, unit = '';
    for (i = 0; i < parts.length; i++) if (parts[i].t === 'f') hasF = true;
    if (ans == null) {
      if (tag === REM_TAG) {
        var x = +parts[0].v, y = +parts[2].v;
        ans = Math.floor(x / y) + 'r' + (x % y);
      } else {
        var q = evalParts(parts);
        var asFrac = tag === '分数で' || tag === 'やくぶんして' || (hasF && tag !== '小数で');
        ans = asFrac ? (q.d === 1 ? String(q.n) : q.n + '/' + q.d) : decStr(q);
      }
    }
    ans = String(ans);
    var a = answerOf(ans);
    for (i = 0; i < parts.length - 1; i++) {
      if (parts[i].t === 'b' && parts[i + 1].t === 'x') { var m = UNIT_RE.exec(parts[i + 1].v); if (m) unit = m[1]; }
    }
    a.unit = unit;
    var sym = [];
    if (a.keys.indexOf('.') >= 0) sym.push('.');
    if (a.keys.indexOf('/') >= 0) sym.push('/');
    var note = tag === REM_TAG ? '' : tag;
    var p = {
      key: str, skill: def.id, parts: parts, text: textOf(parts, note), answer: a, symbols: sym,
      note: note, hint: '', targetMs: def.T, recall: !!def.recall, quick: quickOf(def, a.keys.length), tier: 'core', review: null, chain: null
    };
    try { p.hint = hintOf(def, parts, ans, tag) || ''; } catch (e) { p.hint = ''; }
    return p;
  }

  // ============================================================ ヒント（考え方の1行）
  // 2回ミス・長考のあとに答えと一緒に見せる。小2のスキルはひらがなと小2までの漢字だけで書く。

  var KU = [
    ['いんいちが', 'いんにが', 'いんさんが', 'いんしが', 'いんごが', 'いんろくが', 'いんしちが', 'いんはちが', 'いんくが'],
    ['にいちが', 'ににんが', 'にさんが', 'にしが', 'にご', 'にろく', 'にしち', 'にはち', 'にく'],
    ['さんいちが', 'さんにが', 'さざんが', 'さんし', 'さんご', 'さぶろく', 'さんしち', 'さんぱ', 'さんく'],
    ['しいちが', 'しにが', 'しさん', 'しし', 'しご', 'しろく', 'ししち', 'しは', 'しく'],
    ['ごいちが', 'ごに', 'ごさん', 'ごし', 'ごご', 'ごろく', 'ごしち', 'ごは', 'ごっく'],
    ['ろくいちが', 'ろくに', 'ろくさん', 'ろくし', 'ろくご', 'ろくろく', 'ろくしち', 'ろくは', 'ろっく'],
    ['しちいちが', 'しちに', 'しちさん', 'しちし', 'しちご', 'しちろく', 'しちしち', 'しちは', 'しちく'],
    ['はちいちが', 'はちに', 'はちさん', 'はちし', 'はちご', 'はちろく', 'はちしち', 'はっぱ', 'はっく'],
    ['くいちが', 'くに', 'くさん', 'くし', 'くご', 'くろく', 'くしち', 'くは', 'くく']
  ];
  function chant(a, b) { return (a >= 1 && a <= 9 && b >= 1 && b <= 9) ? KU[a - 1][b - 1] + ' ' + (a * b) : ''; }

  function numsOf(parts) {
    var a = [], i;
    for (i = 0; i < parts.length; i++) {
      if (parts[i].t === 'n') a.push(parts[i].v);
      else if (parts[i].t === 'f') a.push(parts[i].n + '/' + parts[i].d);
    }
    return a;
  }
  function shapeOf(parts) {
    var s = '', i, p;
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      s += p.t === 'n' ? 'n' : p.t === 'f' ? 'f' : p.t === 'b' ? BOX : p.v;
    }
    return s;
  }
  function opOf(parts) { for (var i = 0; i < parts.length; i++) if (parts[i].t === 'op' && parts[i].v !== '=') return parts[i].v; return ''; }
  function pow10(k) { return Math.pow(10, k); }
  function zerosOf(n) { var z = 0; while (n > 0 && n % 10 === 0) { n /= 10; z++; } return z; }
  function dp(s) { var i = String(s).indexOf('.'); return i < 0 ? 0 : String(s).length - i - 1; }
  function padDp(s, k) {          // '1.2' → '1.20'
    s = String(s);
    var d = dp(s);
    if (k === 0) return s;
    if (d === 0) s += '.';
    while (d < k) { s += '0'; d++; }
    return s;
  }
  function hInt(q) { return q.d === 1 ? String(q.n) : decStr(q) || (q.n + '/' + q.d); }

  // 逆算の形ごとの考え方（n は左から a, b, c）
  var INV_HINT = {};
  (function () {
    function reg(shape, fn) { INV_HINT[shape.replace(/-/g, M).replace(/\*/g, X).replace(/:/g, D).replace(/_/g, BOX)] = fn; }
    reg('_+n=n', function (a, b) { return b + M + a; });
    reg('n+_=n', function (a, b) { return b + M + a; });
    reg('_-n=n', function (a, b) { return b + P + a; });
    reg('n-_=n', function (a, b) { return a + M + b; });
    reg('_*n=n', function (a, b) { return b + D + a; });
    reg('n*_=n', function (a, b) { return b + D + a; });
    reg('_:n=n', function (a, b) { return b + X + a; });
    reg('n:_=n', function (a, b) { return a + D + b; });
    reg('_*n+n=n', function (a, b, c) { return c + M + b + '=' + (c - b) + '、' + (c - b) + D + a; });
    reg('_*n-n=n', function (a, b, c) { return c + P + b + '=' + (c + b) + '、' + (c + b) + D + a; });
    reg('n*_+n=n', function (a, b, c) { return c + M + b + '=' + (c - b) + '、' + (c - b) + D + a; });
    reg('(_+n)*n=n', function (a, b, c) { return c + D + b + '=' + (c / b) + '、' + (c / b) + M + a; });
    reg('(_-n)*n=n', function (a, b, c) { return c + D + b + '=' + (c / b) + '、' + (c / b) + P + a; });
    reg('_:n+n=n', function (a, b, c) { return c + M + b + '=' + (c - b) + '、' + (c - b) + X + a; });
    reg('_:n-n=n', function (a, b, c) { return c + P + b + '=' + (c + b) + '、' + (c + b) + X + a; });
    reg('(_+n):n=n', function (a, b, c) { return c + X + b + '=' + (c * b) + '、' + (c * b) + M + a; });
    reg('(_-n):n=n', function (a, b, c) { return c + X + b + '=' + (c * b) + '、' + (c * b) + P + a; });
    reg('n-_*n=n', function (a, b, c) { return a + M + c + '=' + (a - c) + '、' + (a - c) + D + b; });
    reg('n*(_-n)=n', function (a, b, c) { return c + D + a + '=' + (c / a) + '、' + (c / a) + P + b; });
    reg('n:(_+n)=n', function (a, b, c) { return a + D + c + '=' + (a / c) + '、' + (a / c) + M + b; });
  })();

  var UNIT_BASE = { km: ['m', 3], m: ['cm', 2], cm: ['mm', 1], kg: ['g', 3], t: ['kg', 3], L: ['dL', 1], dL: ['mL', 2] };

  function hintOf(def, parts, ans, tag) {
    var id = def.base || def.id, n = numsOf(parts), op = opOf(parts), sh = shapeOf(parts);
    var a = +n[0], b = +n[1], c = +n[2], t, u, g, k, q, L;
    switch (def.hk) {
      case 'kuku': return chant(a, b);
      case 'div': return chant(b, a / b);
      case 'add1': {                      // 1けた+1けた
        if (a + b <= 10) return '';
        t = a >= b ? a : b; u = a >= b ? b : a;
        return t + ' と ' + (10 - t) + ' で 10、10 と ' + (u - (10 - t)) + ' で ' + (a + b);
      }
      case 'sub1': return a > 10 ? '10' + M + b + '=' + (10 - b) + '、' + (10 - b) + P + (a - 10) + '=' + (a - b) : '';
      case 'comp10': return a + ' と ' + (10 - a) + ' で 10';
      case 'add3': {
        if (a + b === 10) return a + P + b + '=10、10' + P + c + '=' + (10 + c);
        if (b + c === 10) return b + P + c + '=10、' + a + P + '10=' + (a + 10);
        return a + P + b + '=' + (a + b) + '、' + (a + b) + P + c + '=' + (a + b + c);
      }
      case 'add': return hintAdd(a, b);
      case 'sub': return hintSub(a, b);
      case 'blank': {
        var bi = -1, i, vals = [];
        for (i = 0; i < parts.length; i++) { if (parts[i].t === 'b') bi = vals.length; if (parts[i].t === 'n') vals.push(+parts[i].v); }
        if (op === P) return vals[1] + M + vals[0];
        if (op === M) return bi === 0 ? vals[1] + P + vals[0] : vals[0] + M + vals[1];
        if (op === X) return bi === 0 ? chant(+ans, vals[0]) : chant(vals[0], +ans);
        return '';
      }
      case 'multens': {
        t = a >= 10 ? a : b; u = a >= 10 ? b : a; k = zerosOf(t);
        return (t / pow10(k)) + X + u + '=' + (t / pow10(k) * u) + '、0を ' + k + 'つ つける';
      }
      case 'mul21': {                     // 37×6 / 124×3
        if (a < b) { t = a; a = b; b = t; }
        if (a >= 100) return (a - a % 100) + X + b + '=' + ((a - a % 100) * b) + '、' + (a % 100) + X + b + '=' + (a % 100 * b);
        return (a - a % 10) + X + b + '=' + ((a - a % 10) * b) + '、' + (a % 10) + X + b + '=' + (a % 10 * b);
      }
      case 'rem': q = Math.floor(a / b); return b + X + q + '=' + (b * q) + '、' + a + M + (b * q) + '=' + (a - b * q);
      case 'sub1000': return '999' + M + b + '=' + (999 - b) + '、それに 1を たす';
      case 'divlong': {                   // 84÷6 → 60÷6=10、24÷6=4
        q = a / b; t = Math.floor(q / 10) * 10;
        if (!t || t === q) return '';
        return (b * t) + D + b + '=' + t + '、' + (a - b * t) + D + b + '=' + (q - t);
      }
      case 'mulround': {
        k = zerosOf(a) + zerosOf(b);
        return (a / pow10(zerosOf(a))) + X + (b / pow10(zerosOf(b))) + '=' + (a / pow10(zerosOf(a)) * (b / pow10(zerosOf(b)))) + ' に 0を ' + k + 'つ';
      }
      case 'divround': k = Math.min(zerosOf(a), zerosOf(b)); return '0を ' + k + 'つずつ とって ' + (a / pow10(k)) + D + (b / pow10(k));
      case 'mul22': {                     // 13×13, 12×13, 23×34
        t = b - b % 10; u = b % 10;
        if (!u) return (a / 10) + X + (b / 10) + '=' + (a * b / 100) + ' に 0を 2つ';
        return a + X + t + '=' + (a * t) + '、' + a + X + u + '=' + (a * u);
      }
      case 'decaddsub': {
        k = Math.max(dp(n[0]), dp(n[1]));
        if (dp(n[0]) !== dp(n[1])) return 'けたを そろえる：' + padDp(n[0], k) + op + padDp(n[1], k);
        t = Math.round(a * pow10(k)); u = Math.round(b * pow10(k));
        return t + op + u + '=' + (op === P ? t + u : t - u) + '、小数点を もどす';
      }
      case 'decmul': {
        k = dp(n[0]) + dp(n[1]);
        t = n[0].replace('.', '').replace(/^0+/, ''); u = n[1].replace('.', '').replace(/^0+/, '');
        return t + X + u + '=' + (t * u) + '、小数点を 左へ ' + k + 'けた';
      }
      case 'decdiv': {
        if (tag) return a + D + b + ' は ' + a + '/' + b;
        k = dp(n[1]);
        if (k === 0) { t = n[0].replace('.', '').replace(/^0+/, ''); return t + D + n[1] + '=' + (t / b) + '、小数点を もどす'; }
        return '両方を ' + pow10(k) + '倍：' + hInt(qmul(qnum(n[0]), Q(pow10(k)))) + D + hInt(qmul(qnum(n[1]), Q(pow10(k))));
      }
      case 'dec1': return op === D ? '小数点を とって ' + n[0].replace('.', '').replace(/^0+/, '') + D + (dp(n[1]) ? n[1].replace('.', '').replace(/^0+/, '') : n[1]) + '=' + (Math.round(a * 10) / Math.round(dp(n[1]) ? b * 10 : b)) + (dp(n[1]) ? '' : '、小数点を もどす')
        : (n[0] === '0.5' || n[1] === '0.5') && (n[0] === '0.5' ? b : a) % 2 === 0 ? '0.5倍は 半分：' + (n[0] === '0.5' ? b : a) + D + '2' : hintOf({ hk: 'decmul', id: id }, parts, ans, tag);
      case 'decshift': {
        t = n[1]; k = t.indexOf('.') >= 0 ? dp(t) : zerosOf(+t);
        var right = (op === X) === (t.indexOf('.') < 0);
        return '小数点を ' + (right ? '右' : '左') + 'へ ' + k + 'けた';
      }
      case 'fracreduce': g = gcd(+parts[0].n, +parts[0].d); return '分母と分子を ' + g + 'で わる';
      case 'fracsame':
        t = +parts[0].d; u = op === P ? +parts[0].n + +parts[2].n : parts[0].n - parts[2].n; g = gcd(u, t);
        return '分子だけ ' + (op === P ? 'たす' : 'ひく') + '：' + parts[0].n + op + parts[2].n + '=' + u + (u === t ? '。分子と 分母が 同じだから 1' : g > 1 ? '。' + t + 'と' + u + 'を ' + g + 'で わる' : '');
      case 'fracdiff': {
        L = lcm(+parts[0].d, +parts[2].d);
        return '分母を ' + L + 'に そろえる：' + (parts[0].n * L / parts[0].d) + '/' + L + op + (parts[2].n * L / parts[2].d) + '/' + L;
      }
      case 'fracmul': return '(' + parts[0].n + X + parts[2].n + ')/(' + parts[0].d + X + parts[2].d + ')' +
        (gcd(+parts[0].n, +parts[2].d) > 1 || gcd(+parts[2].n, +parts[0].d) > 1 ? '。かける前に 約分' : '');
      case 'fracmulint': {
        var f = parts[0].t === 'f' ? parts[0] : parts[2], w = parts[0].t === 'f' ? +parts[2].v : +parts[0].v;
        return w % f.d === 0 ? w + D + f.d + '=' + (w / f.d) + '、' + f.n + X + (w / f.d) : '分子に かける：' + f.n + X + w + ' を ' + f.d + ' で 約分';
      }
      case 'fracdiv': {
        if (parts[2].t === 'f') return 'ひっくり返して かける：' + n[0] + X + parts[2].d + '/' + parts[2].n;
        return '分母に かける：' + parts[0].n + '/(' + parts[0].d + X + parts[2].v + ')';
      }
      case 'fracdec':
        if (parts[0].t === 'f') return parts[0].n + D + parts[0].d;
        t = padDp(n[0], dp(n[0])).replace('0.', '').replace(/^0+/, '');
        // 0.7 → 7/10 は約分できない（「7/10 を 約分」と言わない）
        return gcd(+t, pow10(dp(n[0]))) > 1 ? t + '/' + pow10(dp(n[0])) + ' を 約分' : ds(1, pow10(dp(n[0]))) + ' が ' + t + 'こ';
      case 'pi': t = a === 3.14 ? b : a; return '3' + X + t + '=' + (3 * t) + '、0.14' + X + t + '=' + ds(14 * t, 100);
      case 't25': {
        if (n.length === 3) return '先に ' + a + X + c + '=' + (a * c) + '、' + (a * c) + X + b;      // 25×7×4
        t = a; u = b;
        if ([25, 125, 75, 15, 35, 45, 5, 375, 625].indexOf(t) < 0) { t = b; u = a; }
        if ((t === 25 || t === 75) && u === 4 || (t === 125 || t === 375 || t === 625) && u === 8) return t + X + u + '=' + (t * u) + ' は おぼえて しまおう';
        if (t === 25 && u % 4 === 0) return '25' + X + '4=100、' + u + '=4' + X + (u / 4);
        if (t === 125 && u % 8 === 0) return '125' + X + '8=1000、' + u + '=8' + X + (u / 8);
        if (t === 75 && u % 4 === 0) return '75' + X + '4=300、' + u + '=4' + X + (u / 4);
        if (t === 375 && u % 8 === 0) return '375' + X + '8=3000、' + u + '=8' + X + (u / 8);
        if (t === 625 && u % 8 === 0) return '625' + X + '8=5000、' + u + '=8' + X + (u / 8);
        if (t === 5) return '10' + X + (u / 2) + '（5' + X + '2=10）';
        return u % 2 || u === 2 ? '' : t + X + '2=' + (t * 2) + '、' + (t * 2) + X + (u / 2);
      }
      case 'dist': {
        if (sh.length === 3) {            // 99×7 型：きりのよい数に近いほうを動かす
          var cand = [[a, b], [b, a]].map(function (x) {
            var near = x[0] > 900 ? 1000 : x[0] > 90 ? Math.round(x[0] / 100) * 100 : Math.round(x[0] / 10) * 10;
            return { t: x[0], u: x[1], near: near, gap: Math.abs(near - x[0]) / x[0] };
          });
          var w = cand[1].near && cand[1].gap < cand[0].gap ? cand[1] : cand[0], df = Math.abs(w.near - w.t);
          if (!w.near || !df) return '';
          return w.near + X + w.u + (w.t < w.near ? M : P) + (df === 1 ? '' : df + X) + w.u;
        }
        var first = n[0] === n[2], cm = first ? n[0] : n[1], rest = first ? [n[1], n[3]] : [n[0], n[2]], op2 = '';
        for (k = 0; k < parts.length; k++) if (parts[k].t === 'op' && (parts[k].v === P || parts[k].v === M)) op2 = parts[k].v;
        return cm + X + '(' + rest[0] + op2 + rest[1] + ')';
      }
      case 'mixed': {
        var i0, i1;
        for (i0 = 0; i0 < parts.length; i0++) if (parts[i0].t === 'p' && parts[i0].v === '(') break;
        if (i0 < parts.length) {
          for (i1 = i0; i1 < parts.length; i1++) if (parts[i1].t === 'p' && parts[i1].v === ')') break;
          var inner = parts.slice(i0 + 1, i1);
          return '(  )の中が 先：' + textOf(inner).replace(/ /g, '') + '=' + hInt(evalParts(inner));
        }
        for (i0 = 1; i0 < parts.length - 1; i0++) {
          if (parts[i0].t === 'op' && (parts[i0].v === X || parts[i0].v === D)) {
            var sub = parts.slice(i0 - 1, i0 + 2);
            return X + ' と ' + D + ' が 先：' + textOf(sub).replace(/ /g, '') + '=' + hInt(evalParts(sub));
          }
        }
        return '';
      }
      case 'inverse': { var fn = INV_HINT[sh]; return fn ? fn(a, b, c) : 'うしろから 順に もどす'; }
      case 'percent': {
        if (sh === 'nのn%') return n[0] + X + ds(+n[1], 100);
        if (sh === 'nのn%引き') return n[0] + X + ds(100 - n[1], 100) + '（1' + M + ds(+n[1], 100) + '）';
        if (sh === 'nのn%増し') return n[0] + X + ds(100 + +n[1], 100) + '（1' + P + ds(+n[1], 100) + '）';
        if (sh === 'n=' + BOX + '%') return '100倍する';
        if (sh === 'n%') return '100で わる';
        if (sh === 'nの' + BOX + '%はn') return n[1] + D + n[0] + ' を 100倍';
        if (sh === BOX + 'のn%はn') return n[1] + D + ds(+n[0], 100);
        return '';
      }
      case 'pctq': {                      // 200の25% → 4で わる
        t = { 50: '2で わる（半分）', 25: '4で わる', 20: '5で わる', 10: '10で わる', 5: '10で わって 半分' }[b];
        if (t) return b + '% は ' + t;
        return '25% は ' + (a / 4) + '、その 3つぶん';                 // 75%
      }
      case 'unitq': return hintOf({ hk: /[mgL]/.test(sh) ? 'metric' : 'time', id: id }, parts, ans, tag);
      case 'distq': {
        if (sh.length === 5 && sh.indexOf(P) < 0 && sh.indexOf(M) < 0) {       // 5×7×2・25×7×4 → 先に 5×2=10
          t = a * c === 10 || a * c === 100 ? [a, c, b] : a * b === 10 || a * b === 100 ? [a, b, c] : [b, c, a];
          return '先に ' + t[0] + X + t[1] + '=' + (t[0] * t[1]) + '、' + (t[0] * t[1]) + X + t[2];
        }
        return hintOf({ hk: 'dist', id: id }, parts, ans, tag);
      }
      case 'time': {
        if (sh.indexOf('時速') === 0 && sh.indexOf('秒速') > 0) return '3.6で わる（' + n[0] + 'km は ' + hInt(qmul(qnum(n[0]), Q(1000))) + 'm、1時間は 3600秒）';
        if (sh.indexOf('秒速') === 0) return '3.6を かける（1時間は 3600秒、1km は 1000m）';
        if (sh.indexOf('分速') === 0) return '60倍して 1000で わる';
        if (sh.indexOf('時速') === 0) return '1000倍して 60で わる';
        if (sh === 'n時間n分=' + BOX + '分') return n[0] + X + '60' + P + n[1];
        if (sh === 'n時間=' + BOX + '分') return '1時間は 60分：' + n[0] + X + '60';
        if (tag === '分数で') return n[0] + '/60 を 約分';
        if (sh === 'n分=' + BOX + '時間') return '60で わる：' + n[0] + D + '60';
        if (sh === 'n秒=' + BOX + '分') return '60で わる：' + n[0] + D + '60';
        if (sh === 'n分=' + BOX + '秒') return '1分は 60秒：' + n[0] + X + '60';
        return '';
      }
      case 'metric': {
        var m1 = /^n([a-zA-Z]+)=/.exec(sh), m2 = new RegExp(BOX + '([a-zA-Z]+)$').exec(sh);
        if (!m1 || !m2) return '';
        var big = m1[1], small = m2[1], e = unitExp(big, small);
        if (e < 0) { t = big; big = small; small = t; e = -e; }
        return '1' + big + ' は ' + pow10(e) + small;
      }
      case 'gcdlcm': {
        g = gcd(a, b);
        if (sh.indexOf('最大公約数') >= 0) return a + '=' + g + X + (a / g) + '、' + b + '=' + g + X + (b / g);
        return g === 1 ? a + X + b : '最大公約数は ' + g + '：' + g + X + (a / g) + X + (b / g);
      }
      case 'ratio': {
        // parts は「a : b = c : d」のどれか1つが □。そろっている側から、何倍か（何でわるか）を出す
        var rv = [], rb = -1;
        for (k = 0; k < parts.length; k++) { if (parts[k].t === 'n') rv.push(parts[k].v); else if (parts[k].t === 'b') { rb = rv.length; rv.push(null); } }
        if (rv.length !== 4 || rb < 0) return '';
        var full = rb < 2 ? [rv[2], rv[3]] : [rv[0], rv[1]], oi = rb < 2 ? 1 - rb : 5 - rb, same = full[rb % 2 === 0 ? 1 : 0], from = full[rb % 2];
        // same = □ と反対の項に対応する、そろっている側の数。from = □ に対応する数
        q = qdiv(qnum(rv[oi]), qnum(same));
        if (dp(full[0]) || dp(full[1])) { g = pow10(Math.max(dp(full[0]), dp(full[1]))); return g + '倍して ' + hInt(qmul(qnum(full[0]), Q(g))) + ':' + hInt(qmul(qnum(full[1]), Q(g))) + '、同じ数で わる'; }
        if (q.d === 1 && q.n > 1) return same + X + q.n + '=' + rv[oi] + ' だから ' + from + X + q.n;
        if (q.n === 1 && q.d > 1) return same + D + q.d + '=' + rv[oi] + ' だから ' + from + D + q.d;
        g = gcd(+full[0], +full[1]);
        return full[0] + ':' + full[1] + ' を ' + g + 'で わると ' + (full[0] / g) + ':' + (full[1] / g);
      }
    }
    return '';
  }
  function hintAdd(a, b) {
    var t, k;
    if (a < b) { t = a; a = b; b = t; }
    if (a % 10 === 0 && b % 10 === 0) {                 // 30+40 / 300+500 / 250+30
      if (b >= 100 && (a % 100 === 0) !== (b % 100 === 0)) {   // 250+300 → 200+300=500、500+50=550
        t = a % 100 + b % 100;
        return (a - a % 100) + P + (b - b % 100) + '=' + (a + b - t) + '、' + (a + b - t) + P + t + '=' + (a + b);
      }
      k = Math.min(zerosOf(a), zerosOf(b));
      return (a / pow10(k)) + P + (b / pow10(k)) + '=' + ((a + b) / pow10(k)) + ' だから ' + (a + b);
    }
    if (b < 10) {
      if (a % 10 === 0) return '';
      if (a % 10 + b < 10) return (a % 10) + P + b + '=' + (a % 10 + b) + ' だから ' + (a + b);
      t = 10 - a % 10;
      return t === b ? a + P + b + ' で ちょうど ' + (a + b) : a + P + t + '=' + (a + t) + '、' + (a + t) + P + (b - t) + '=' + (a + b);
    }
    if (a < 100) {
      var T1 = a - a % 10 + b - b % 10, O1 = a % 10 + b % 10;
      if (a % 10 === 0 || b % 10 === 0) return (a - a % 10) + P + (b - b % 10) + '=' + T1 + '、' + T1 + P + O1 + '=' + (T1 + O1);   // 62+60 →「2+0=2」は言わない
      return (a - a % 10) + P + (b - b % 10) + '=' + T1 + '、' + (a % 10) + P + (b % 10) + '=' + O1 + (O1 >= 10 || T1 >= 100 ? '、' + T1 + P + O1 + '=' + (T1 + O1) : '');
    }
    var hi = b >= 100 ? b - b % 100 : b - b % 10;       // 256+38 → 256+30=286、286+8
    if (hi === b || hi === 0) return '';
    return a + P + hi + '=' + (a + hi) + '、' + (a + hi) + P + (b - hi) + '=' + (a + b);
  }
  function hintSub(a, b) {
    var t;
    if (a % 10 === 0 && b % 10 === 0) return (a / 10) + M + (b / 10) + '=' + ((a - b) / 10) + ' だから ' + (a - b);
    if (b < 10) {
      if (a % 10 >= b) return (a % 10) + M + b + '=' + (a % 10 - b) + ' だから ' + (a - b);
      t = a % 10;
      return t === 0 ? '10' + M + b + '=' + (10 - b) + ' だから ' + (a - b) : a + M + t + '=' + (a - t) + '、' + (a - t) + M + (b - t) + '=' + (a - b);
    }
    var hi = b >= 100 ? b - b % 100 : b - b % 10;       // 63−28 → 63−20=43、43−8
    if (hi === b) return a < 100 ? (a - a % 10) + M + b + '=' + (a - a % 10 - b) + '、それに ' + (a % 10) + 'を たす' : '';
    return a + M + hi + '=' + (a - hi) + '、' + (a - hi) + M + (b - hi) + '=' + (a - b);
  }
  function unitExp(from, to) {      // from を to に直すときの 10 の指数（km→m は 3、m→km は −3）
    var chain = [['km', 'm', 3], ['m', 'cm', 2], ['cm', 'mm', 1], ['kg', 'g', 3], ['t', 'kg', 3], ['L', 'dL', 1], ['dL', 'mL', 2], ['L', 'mL', 3], ['m', 'mm', 3]], i;
    for (i = 0; i < chain.length; i++) {
      if (chain[i][0] === from && chain[i][1] === to) return chain[i][2];
      if (chain[i][1] === from && chain[i][0] === to) return -chain[i][2];
    }
    return 0;
  }

  // ============================================================ スキルの表
  // [id, 名前, 短い名前, 合計の流暢の目安(秒), 典型的なキー数, 最小のキー数, ヒントの型, フラグ, 生成器を借りる id]
  // フラグ: r=覚えて即答したい型  c=連鎖計算に使う  H=hard 専用（core には入れない）
  // 並び順がそのまま order（教わる順・やさしい順）。グループは見出し用。

  var GROUPS = [
    { id: 'g2_basic', name: 'たし算・ひき算', grade: 2 },
    { id: 'g2_2d', name: '2けたの 計算', grade: 2 },
    { id: 'g2_kuku', name: '九九', grade: 2 },
    { id: 'g2_blank', name: 'あなあき', grade: 2 },
    { id: 'g2_ahead', name: '3年生の さきどり', grade: 2 },
    { id: 'g5_base', name: 'きほんの スピード', grade: 5 },
    { id: 'g5_int', name: '整数', grade: 5 },
    { id: 'g5_dec', name: '小数', grade: 5 },
    { id: 'g5_frac', name: '分数', grade: 5 },
    { id: 'g5_juken', name: 'くふう・受験', grade: 5 }
  ];

  var TRACK_ROWS = {
    2: [
      ['add_10', 'たし算（10まで）', 'たし算', 2.0, 1.2, 1, 'add1', 'rc', '', 'g2_basic'],
      ['sub_10', 'ひき算（10まで）', 'ひき算', 2.0, 1, 1, 'sub1', 'rc', '', 'g2_basic'],
      ['comp_10', '10の なかま', '10のなかま', 2.0, 1, 1, 'comp10', 'r', '', 'g2_basic'],
      ['add_carry', 'くり上がりの たし算', 'くり上がり', 2.5, 2, 2, 'add1', 'rc', '', 'g2_basic'],
      ['sub_borrow', 'くり下がりの ひき算', 'くり下がり', 3.0, 1, 1, 'sub1', 'rc', '', 'g2_basic'],
      ['mul_5', '5のだん', '5のだん', 2.5, 1.9, 2, 'kuku', 'rc', '', 'g2_kuku'],
      ['mul_2', '2のだん', '2のだん', 2.5, 1.5, 1, 'kuku', 'rc', '', 'g2_kuku'],
      ['add_tens', '何十の たし算', '何十のたし算', 3.0, 2.5, 2, 'add', 'c', '', 'g2_2d'],
      ['sub_tens', '何十の ひき算', '何十のひき算', 3.0, 2, 2, 'sub', 'c', '', 'g2_2d'],
      ['add_2d1d_nc', '2けた+1けた', '2けた+1けた', 3.0, 2, 2, 'add', 'c', '', 'g2_2d'],
      ['sub_2d1d_nb', '2けた\u22121けた', '2けた\u22121けた', 3.5, 2, 2, 'sub', 'c', '', 'g2_2d'],
      ['mul_3', '3のだん', '3のだん', 2.5, 1.7, 1, 'kuku', 'rc', '', 'g2_kuku'],
      ['mul_4', '4のだん', '4のだん', 2.5, 1.8, 2, 'kuku', 'rc', '', 'g2_kuku'],
      ['add_3', '3つの 数の たし算', '3つの数', 4.0, 2, 2, 'add3', '', '', 'g2_basic'],
      ['add_2d1d_c', '2けた+1けた（くり上がり）', 'くり上がり2けた', 4.0, 2, 2, 'add', 'c', '', 'g2_2d'],
      ['sub_2d1d_b', '2けた\u22121けた（くり下がり）', 'くり下がり2けた', 4.5, 2, 2, 'sub', 'c', '', 'g2_2d'],
      ['mul_6', '6のだん', '6のだん', 2.5, 1.9, 2, 'kuku', 'rc', '', 'g2_kuku'],
      ['mul_7', '7のだん', '7のだん', 2.5, 1.9, 2, 'kuku', 'rc', '', 'g2_kuku'],
      ['add_2d2d_nc', '2けた+2けた', '2けたのたし算', 5.0, 2, 2, 'add', 'c', '', 'g2_2d'],
      ['sub_2d2d_nb', '2けた\u22122けた', '2けたのひき算', 5.5, 2, 2, 'sub', 'c', '', 'g2_2d'],
      ['mul_8', '8のだん', '8のだん', 2.5, 1.9, 2, 'kuku', 'rc', '', 'g2_kuku'],
      ['mul_9', '9のだん', '9のだん', 2.5, 1.9, 2, 'kuku', 'rc', '', 'g2_kuku'],
      ['mul_1', '1のだん', '1のだん', 2.5, 1, 1, 'kuku', 'rc', '', 'g2_kuku'],
      ['add_blank', 'あなあき たし算', 'あなあきたし算', 4.0, 1, 1, 'blank', '', '', 'g2_blank'],
      ['mul_mix', '九九 ぜんぶ', '九九', 2.5, 1.8, 2, 'kuku', 'r', '', 'g2_kuku'],
      ['add_2d2d_c', '2けた+2けた（くり上がり）', 'くり上がりのひっ算', 6.5, 2, 2, 'add', 'c', '', 'g2_2d'],
      ['sub_2d2d_b', '2けた\u22122けた（くり下がり）', 'くり下がりのひっ算', 7.5, 1.85, 2, 'sub', 'c', '', 'g2_2d'],
      ['sub_blank', 'あなあき ひき算', 'あなあきひき算', 4.5, 1.2, 1, 'blank', '', '', 'g2_blank'],
      ['sub_100', '100から ひく', '100からひく', 6.0, 1.9, 2, 'sub', 'c', '', 'g2_2d'],
      ['mul_blank', 'あなあき 九九', 'あなあき九九', 4.0, 1, 1, 'blank', '', '', 'g2_blank'],
      ['add_2d2d_100', '100を こえる たし算', '100ごえ', 8.0, 3, 3, 'add', '', '', 'g2_2d'],
      ['add_hundreds', '何百の たし算', '何百のたし算', 4.0, 3.1, 3, 'add', '', '', 'g2_2d'],
      ['div_basic', 'わり算', 'わり算', 3.0, 1, 1, 'div', 'rc', '', 'g2_ahead'],
      ['mul_tens', '何十の かけ算', '何十のかけ算', 4.0, 3, 3, 'multens', 'c', '', 'g2_ahead'],
      ['mul_2d1d_easy', '2けた\u00d71けた', '2けたのかけ算', 6.0, 2.4, 2, 'mul21', 'c', '', 'g2_ahead'],
      ['div_rem', 'あまりの ある わり算', 'あまりのわり算', 6.0, 2, 2, 'rem', '', '', 'g2_ahead'],
      ['mul_2d1d_3', '2けた\u00d71けた（くり上がり）', 'くり上がりのかけ算', 9.0, 2.7, 2, 'mul21', '', 'mul_2d1d', 'g2_ahead'],
      ['add_3d_3', '3けたの たし算', '3けたのたし算', 9.0, 3, 3, 'add', '', 'add_3d', 'g2_ahead'],
      ['sub_3d_3', '3けたの ひき算', '3けたのひき算', 10.0, 2.8, 3, 'sub', '', 'sub_3d', 'g2_ahead']
    ],
    // 小5の並び：ゆき（小5修了・受験勉強中）は、たし算〜小数・分数・割合を学校でひととおり習っている。基礎を4つ確かめたら、
    // 受験の計算の「入り口」（*_easy・pct_dec・frac_dec。暗算で 3〜5 秒）を先にならべ、長い計算（3けた・筆算）はうしろに置く
    5: [
      ['mul_mix_5', '九九', '九九', 1.8, 1.8, 2, 'kuku', 'rc', 'mul_mix', 'g5_base'],
      ['div_basic_5', 'わり算（九九の逆）', 'わり算', 2.0, 1, 1, 'div', 'rc', 'div_basic', 'g5_base'],
      ['add_2d2d_5', '2けたの たし算', '2けたのたし算', 4.0, 2, 2, 'add', 'c', 'add_2d2d_c', 'g5_base'],
      ['sub_2d2d_5', '2けたの ひき算', '2けたのひき算', 4.5, 1.85, 2, 'sub', 'c', 'sub_2d2d_b', 'g5_base'],
      ['inv_easy', '□の ある 九九', '□の九九', 2.8, 1.25, 1, 'inverse', 'r', '', 'g5_juken'],
      ['t25_easy', '25・15の かけ算', '25のかけ算', 3.2, 2.5, 2, 't25', 'c', '', 'g5_juken'],
      ['dec_easy', '小数の 九九', '小数の九九', 3.4, 2.3, 1, 'dec1', 'c', '', 'g5_dec'],
      ['pct_easy', '割合（かんたん）', '%の計算', 3.4, 2, 2, 'pctq', 'c', '', 'g5_juken'],
      ['frac_dec', '分数と 小数', '分数と小数', 5.0, 3.6, 3, 'fracdec', 'r', '', 'g5_frac'],
      ['frac_easy', '分数の たし引き（かんたん）', '分数たし引き', 4.0, 3.1, 3, 'fracdiff', '', '', 'g5_frac'],
      ['ratio_easy', '比を かんたんに', '比の約分', 3.3, 1.2, 1, 'ratio', '', '', 'g5_juken'],
      ['pct_dec', '%と 小数', '%と小数', 3.4, 2.7, 2, 'percent', '', '', 'g5_juken'],
      ['unit_easy', '単位（よく使うもの）', '単位なおし', 3.8, 2.8, 2, 'unitq', '', '', 'g5_juken'],
      ['dist_easy', 'まとめる くふう', 'まとめ算', 4.4, 2.5, 2, 'distq', '', '', 'g5_juken'],
      ['dec_shift', '10倍・100倍・1/10', '小数点うつし', 4.0, 4.1, 4, 'decshift', 'c', '', 'g5_dec'],
      ['dec_add', '小数の たし算', '小数のたし算', 5.0, 3.1, 3, 'decaddsub', 'c', '', 'g5_dec'],
      ['dec_sub', '小数の ひき算', '小数のひき算', 6.0, 3.1, 3, 'decaddsub', 'c', '', 'g5_dec'],
      ['frac_reduce', '約分', '約分', 6.0, 3.4, 3, 'fracreduce', '', '', 'g5_frac'],
      ['frac_add_same', '分数の たし算・ひき算（同じ分母）', '同じ分母', 5.0, 3, 3, 'fracsame', '', '', 'g5_frac'],
      ['mixed_ops', '計算の 順序', '計算の順序', 7.0, 1.7, 1, 'mixed', '', '', 'g5_juken'],
      ['dec_mul_int', '小数\u00d7整数', '小数\u00d7整数', 5.0, 2.9, 2, 'decmul', 'c', '', 'g5_dec'],
      ['pi_mul', '3.14の かけ算', '3.14', 5.0, 4.6, 4, 'pi', 'r', '', 'g5_juken'],
      ['frac_mul_int', '分数\u00d7整数', '分数\u00d7整数', 6.0, 1.5, 1, 'fracmulint', 'c', '', 'g5_frac'],
      ['sq', '平方数（同じ数の かけ算）', '平方数', 4.0, 3, 3, 'mul22', 'rc', '', 'g5_int'],
      ['dec_mul', '小数\u00d7小数', '小数\u00d7小数', 6.5, 3.9, 3, 'decmul', 'c', '', 'g5_dec'],
      ['percent', '割合・パーセント', '割合', 6.0, 2.6, 2, 'percent', '', '', 'g5_juken'],
      ['trick_25', '25・125の くふう', '25のくふう', 5.0, 3.2, 3, 't25', '', '', 'g5_juken'],
      ['mul_2d1d', '2けた\u00d71けた', '2けた\u00d71けた', 6.0, 2.7, 2, 'mul21', 'c', '', 'g5_int'],
      ['frac_mul', '分数\u00d7分数', '分数のかけ算', 9.0, 3.7, 3, 'fracmul', '', '', 'g5_frac'],
      ['frac_add_diff', '分数の たし算（通分）', '通分', 10.0, 4, 3, 'fracdiff', '', '', 'g5_frac'],
      ['inverse', '□を 求める（逆算）', '逆算', 9.0, 1.6, 1, 'inverse', '', '', 'g5_juken'],
      ['ratio', '比', '比', 5.0, 1.5, 1, 'ratio', '', '', 'g5_juken'],
      ['gcd_lcm', '最大公約数・最小公倍数', '公約数・公倍数', 6.0, 1.6, 1, 'gcdlcm', '', '', 'g5_juken'],
      ['div_rem_5', 'あまりの ある わり算', 'あまりのわり算', 4.0, 2, 2, 'rem', '', 'div_rem', 'g5_base'],
      ['add_3d', '3けたの たし算', '3けたのたし算', 6.0, 3, 3, 'add', 'c', '', 'g5_base'],
      ['sub_3d', '3けたの ひき算', '3けたのひき算', 7.0, 2.8, 3, 'sub', 'c', '', 'g5_base'],
      ['unit_metric', '長さ・重さ・かさの 単位', '単位', 5.0, 3.4, 2, 'metric', '', '', 'g5_juken'],
      ['dec_div', '小数の わり算', '小数のわり算', 7.0, 2.5, 2, 'decdiv', 'c', '', 'g5_dec'],
      ['frac_sub_diff', '分数の ひき算（通分）', '通分のひき算', 10.0, 3.9, 3, 'fracdiff', '', '', 'g5_frac'],
      ['trick_dist', 'くふうして 計算', 'くふう', 8.0, 3.5, 3, 'dist', '', '', 'g5_juken'],
      ['frac_div', '分数の わり算', '分数のわり算', 9.0, 3, 2, 'fracdiv', '', '', 'g5_frac'],
      ['unit_time', '時間と 速さの 単位', '時間・速さ', 7.0, 2.7, 2, 'time', '', '', 'g5_juken'],
      ['sub_1000', '1000から ひく', '1000からひく', 6.0, 2.9, 3, 'sub1000', 'c', '', 'g5_base'],
      ['div_2d1d', '2けた\u00f71けた', '2けた\u00f71けた', 6.0, 2, 2, 'divlong', 'c', '', 'g5_int'],
      ['mul_round', '0の ついた かけ算', '0のかけ算', 5.0, 4.6, 4, 'mulround', 'c', '', 'g5_int'],
      ['div_round', '0の ついた わり算', '0のわり算', 5.0, 1.8, 1, 'divround', 'c', '', 'g5_int'],
      ['mul_teens', '十いくつ\u00d7十いくつ', '11〜19のかけ算', 10.0, 3, 3, 'mul22', 'c', '', 'g5_int'],
      ['mul_3d1d', '3けた\u00d71けた', '3けた\u00d71けた', 8.0, 3.8, 3, 'mul21', 'c', '', 'g5_int'],
      ['div_3d1d', '3けた\u00f71けた', '3けた\u00f71けた', 9.0, 2, 2, 'divlong', 'c', '', 'g5_int'],
      ['mul_2d2d', '2けた\u00d72けた', '2けた\u00d72けた', 15.0, 3.3, 3, 'mul22', 'H', '', 'g5_int']
    ]
  };

  var KEY_STD = 350;                 // 目安を「考える時間」に直すときの1キーぶん
  // 標準時間（ms）：その子の記録で動かない、問題そのものの重さ。スコア（星の数・高度）の重みに使う。
  // スキルの流暢の目安（考える時間）＋ 350ms ×（答えのキー数 − 1）。連鎖のつなぎ・息つぎの手は短い固定値（学年別）
  var STEP_STD = { 2: 2200, 5: 1500 };
  function stdOf(d, nKeys, easyStep) { return Math.round((easyStep ? STEP_STD[d.track] : d.T) + KEY_STD * (Math.max(1, nKeys) - 1)); }
  function weightOf(std) { return clamp(std / 3000, 0.6, 3); }
  // 即答型：覚えて答える型（九九・1けたの計算・わり算・平方数・3.14・分数と小数）か、考える時間の目安が 3.3秒以下の軽い暗算
  // （何十の計算・2けた±1けたのくり上がりなし・何百のたし算・何十のかけ算・小数点うつし）。答えは5キーまで。
  // 時間で区切る見せ場（流星タイム・流星ダッシュ）に出してよいのは、これだけ
  var QUICK_THINK = 3300, QUICK_KEYS = 5;
  function quickOf(d, nKeys) { return (d.recall || d.T <= QUICK_THINK) && nKeys <= QUICK_KEYS; }
  var DEF = {}, TRACK = { 2: [], 5: [] }, SKILLS = [];
  (function () {
    [2, 5].forEach(function (g) {
      TRACK_ROWS[g].forEach(function (r, i) {
        var d = {
          id: r[0], name: r[1], short: r[2], total: r[3], tk: r[4], kmin: r[5], hk: r[6],
          recall: r[7].indexOf('r') >= 0, chainable: r[7].indexOf('c') >= 0, hardOnly: r[7].indexOf('H') >= 0,
          base: r[8] || '', group: r[9], track: g, order: i + 1,
          grade: r[9] === 'g2_ahead' ? 3 : g
        };
        d.gen = d.base || d.id;
        d.T = Math.round((d.total * 1000 - KEY_STD * (d.tk - 1)) / 50) * 50;      // 考える時間の目安
        d.light = d.total <= 6.5;      // 腕だめしを easy の中でも出してよい軽さ
        DEF[d.id] = d;
        TRACK[g].push(d);
      });
    });
  })();

  // 腕だめしの順番。cov = 通過したら一緒に「できる」とみなすやさしいスキル。req = これが通過していないと出さない
  var PROBES = {
    2: [
      { id: 'add_carry', cov: ['add_10', 'comp_10'] },
      { id: 'sub_borrow', cov: ['sub_10'], req: ['add_carry'] },
      { id: 'mul_3', cov: ['mul_5', 'mul_2'], req: ['add_carry'] },
      { id: 'add_2d1d_c', cov: ['add_tens', 'add_2d1d_nc', 'add_3'], req: ['add_carry'] },
      { id: 'mul_6', cov: ['mul_4'], req: ['mul_3'] },                       // 九九の 6〜9 のだんと 2けたの計算を、かわるがわる（九九だけの回・ひっ算だけの回にならないように）
      { id: 'sub_2d1d_b', cov: ['sub_tens', 'sub_2d1d_nb'], req: ['sub_borrow'] },
      { id: 'mul_7', req: ['mul_3'] },
      { id: 'add_blank', req: ['add_carry', 'sub_borrow'] },
      { id: 'mul_8', req: ['mul_3'] },
      { id: 'add_2d2d_c', cov: ['add_2d2d_nc'], req: ['add_2d1d_c'] },
      { id: 'mul_9', cov: ['mul_1'], req: ['mul_3'] },
      { id: 'sub_2d2d_b', cov: ['sub_2d2d_nb'], req: ['sub_2d1d_b'] }
    ],
    // 小5：基礎は2つだけ確かめて（九九・2けたのひき算）、すぐ小数・分数・3.14 へ進む。3けたの計算・あまりのわり算・1000からひく は
    // 関門にしない（ここで3つ使っていたので、ゆっくりな子は受験の計算に届くまで 10 回以上かかった）。腕だめしのあと、教わる順に開く
    5: [
      { id: 'mul_mix_5', cov: ['div_basic_5'] },
      { id: 'sub_2d2d_5', cov: ['add_2d2d_5'] },
      { id: 'dec_sub', cov: ['dec_add'], req: ['sub_2d2d_5'] },
      { id: 'dec_mul', cov: ['dec_shift', 'dec_mul_int'], req: ['mul_mix_5'] },
      { id: 'pi_mul', cov: ['mul_2d1d'], req: ['mul_mix_5'] },
      { id: 'mixed_ops', req: ['mul_mix_5'] },
      { id: 'frac_mul', cov: ['frac_reduce', 'frac_mul_int'], req: ['mul_mix_5'] },
      { id: 'frac_add_diff', cov: ['frac_add_same'], req: ['frac_mul'] },
      { id: 'inverse', req: ['mixed_ops'] }
    ]
  };

  // 横道（さきどりの列）：腕だめしや「教わる順」を待たずに、土台ができた子に1つずつ開くスキル。
  //   req … ここに書いたスキルの土台ができたら（solid）開いてよい。after … このスキルが「正確」（★1）になってから
  // 小5：受験の計算の「入り口」。習い終えているはずの、暗算で 3〜5 秒の計算なので、はじめから「できる」と見立てて（pp=1）easy・quick・連鎖に出す。
  //      まちがえれば見立ては取り消され（★0）、core でやさしい型から練習する
  // 小2：九九の6〜9のだんが安定した子の、3年生のさきどり（わり算＝九九の逆、何十×1けた）。まだ習っていないので ★0 から（時間の圧がない core で会う）
  var LANES = {
    2: [
      { id: 'div_basic', req: ['mul_6', 'mul_7', 'mul_8', 'mul_9'] },
      { id: 'mul_tens', req: ['mul_6', 'mul_7', 'mul_8', 'mul_9'], after: 'div_basic' }
    ],
    5: ['inv_easy', 't25_easy', 'dec_easy', 'pct_easy', 'frac_dec', 'frac_easy', 'ratio_easy', 'pct_dec', 'unit_easy', 'dist_easy'].map(function (id) { return { id: id, req: ['mul_mix_5'] }; })
  };
  // 横道のスキルか（層の重みで、うもれないようにする）
  var LANE = {};
  [2, 5].forEach(function (g) { LANES[g].forEach(function (x) { LANE[x.id] = 1; }); });

  // ============================================================ 問題の生成器
  // G[id](rng, lvl) → 式の文字列（lvl: 0=やさしい型, 1=ふつう, 2=むずかしめ）。
  // 事実（fact）が数えられるスキルは FACTS に全部ならべ、状態を見て「まんべんなく＋苦手を多めに」選ぶ。

  var G = {}, FACTS = {}, FACT_W = {};

  function carries(a, b) { var c = 0, k = 0; while (a > 0 || b > 0) { var s = a % 10 + b % 10 + k; k = s >= 10 ? 1 : 0; c += k; a = Math.floor(a / 10); b = Math.floor(b / 10); } return c; }
  function borrows(a, b) { var c = 0, k = 0; while (b > 0 || k) { var x = a % 10 - k - b % 10; k = x < 0 ? 1 : 0; c += k; a = Math.floor(a / 10); b = Math.floor(b / 10); if (a === 0 && b === 0) break; } return c; }
  function mulCarries(a, b) { var c = 0, k = 0; while (a >= 10) { var v = a % 10 * b + k; k = Math.floor(v / 10); if (k) c++; a = Math.floor(a / 10); } return c; }
  function nonRound(r, lo, hi) { var x; do { x = ri(r, lo, hi); } while (x % 10 === 0); return x; }
  // 条件に合う (a, b) の組を、どの組も同じ確からしさで引く。
  // 「b は a に合わせた範囲から引く」と端の組ばかり出る（+1・−9・和が99・答えが何十 が3割になる）ので、こちらを使う。
  // keep(a, b) は「その組を残す割合」（やさしすぎる組を間引くのに使う）
  function pair(r, a0, a1, b0, b1, ok, keep) {
    for (;;) { var a = ri(r, a0, a1), b = ri(r, b0, b1); if (ok(a, b) && (!keep || r() < keep(a, b))) return [a, b]; }
  }

  var T25E = {};                     // 25・15 の仲間のかけ算（連鎖の手がこのスキルになるか）
  // かんたんな割合：何% × どの数（答えが整数で、わり算1回で出るもの）
  var PCTQ = [[50, [20, 30, 40, 60, 80, 90, 100, 120, 160, 200, 300, 500, 600, 1000]], [25, [20, 40, 60, 80, 100, 120, 200, 400, 800, 1000]], [20, [20, 30, 40, 50, 60, 100, 150, 200, 300, 400, 500, 1000]],
    [10, [20, 30, 50, 70, 80, 120, 150, 200, 250, 300, 400, 600]], [75, [20, 40, 80, 100, 200, 400]]];
  (function () {
    var a, b, f, r2 = function (x) { return x >= 0.8; };
    // --- 1けたの事実
    f = []; for (a = 1; a <= 9; a++) for (b = 1; a + b <= 10; b++) f.push(a + P + b); FACTS.add_10 = f;
    f = []; for (a = 2; a <= 10; a++) for (b = 1; b < a; b++) f.push(a + M + b); FACTS.sub_10 = f;
    f = []; for (a = 1; a <= 9; a++) { f.push([a + P + BOX + '=10', String(10 - a)]); f.push([BOX + P + a + '=10', String(10 - a)]); } FACTS.comp_10 = f;
    f = []; for (a = 2; a <= 9; a++) for (b = 2; b <= 9; b++) if (a + b >= 11) f.push(a + P + b); FACTS.add_carry = f;
    f = []; for (a = 11; a <= 18; a++) for (b = 2; b <= 9; b++) if (a - b >= 2 && a - b <= 9) f.push(a + M + b); FACTS.sub_borrow = f;
    // --- 九九
    for (a = 1; a <= 9; a++) { f = []; for (b = 1; b <= 9; b++) f.push(a + X + b); FACTS['mul_' + a] = f; }
    f = []; var w = [];
    for (a = 1; a <= 9; a++) for (b = 1; b <= 9; b++) { f.push(a + X + b); w.push(a === 1 || b === 1 ? 0.3 : 1); }
    FACTS.mul_mix = f; FACT_W.mul_mix = w;
    f = []; w = [];
    for (b = 1; b <= 9; b++) for (a = 1; a <= 9; a++) { f.push((a * b) + D + b); w.push(a === 1 || b === 1 ? 0.3 : 1); }
    FACTS.div_basic = f; FACT_W.div_basic = w;
    // --- 小5の「覚える」型
    f = []; w = [];
    [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25].forEach(function (n) { f.push(n + X + n); w.push(n === 20 ? 0.3 : n === 11 ? 0.5 : n === 12 ? 0.8 : 1); });
    FACTS.sq = f; FACT_W.sq = w;
    f = []; w = [];
    [2, 3, 4, 5, 6, 7, 8, 9].forEach(function (n) { f.push('3.14' + X + n); w.push(2); });
    [10, 12, 15, 16, 18, 20, 24, 25, 36].forEach(function (n) { f.push('3.14' + X + n); w.push(1); });
    FACTS.pi_mul = f; FACT_W.pi_mul = w;
    f = []; w = [];
    [[1, 2, 1], [1, 4, 1], [3, 4, 1], [1, 5, 1], [2, 5, 1], [3, 5, 1], [4, 5, 1], [1, 8, 1], [3, 8, 1], [5, 8, 1], [7, 8, 1],
     [1, 10, 0.4], [3, 10, 0.4], [7, 10, 0.4], [9, 10, 0.4], [1, 20, 1], [3, 20, 0.7], [1, 25, 1], [1, 50, 0.7], [1, 40, 0.5], [1, 125, 0.4]
    ].forEach(function (x) {
      f.push(x[0] + '/' + x[1] + '|小数で'); w.push(x[2]);
      f.push(decStr(Q(x[0], x[1])) + '|分数で'); w.push(x[2]);
    });
    FACTS.frac_dec = f; FACT_W.frac_dec = w;
    // --- 小5の受験の計算の「入り口」（暗算で 3〜5 秒。答え方が1つに決まるものだけ）
    // 25・15 の仲間のかけ算（25×4=100, 15×6=90, 35×2=70, 5×16=80）。2倍・4倍・8倍か、100・1000 のまとまりで出せるものだけ
    f = []; w = [];
    [[25, [2, 4, 6, 8, 12, 16]], [15, [2, 4, 6, 8]], [35, [2, 4]], [45, [2, 4]], [75, [2, 4]], [125, [4, 8]], [5, [12, 14, 16, 18]]].forEach(function (x) {
      x[1].forEach(function (n) { f.push(x[0] + X + n); w.push(x[0] === 25 ? 1.2 : 1); f.push(n + X + x[0]); w.push(0.6); });
    });
    FACTS.t25_easy = f; FACT_W.t25_easy = w;
    f.forEach(function (k) { T25E[k] = 1; });
    // % と小数（25% → 0.25、0.4 → 40%）
    f = []; w = [];
    [[5, 1], [8, 0.6], [10, 0.7], [12, 0.6], [15, 1], [20, 1], [25, 1], [30, 1], [40, 1], [45, 0.6], [50, 1], [60, 1], [70, 0.7], [75, 1], [80, 1], [90, 0.7], [120, 0.7], [150, 0.7]].forEach(function (x) {
      f.push([x[0] + '%|小数で', ds(x[0], 100)]); w.push(x[1]);
      f.push([ds(x[0], 100) + '=' + BOX + '%', String(x[0])]); w.push(x[1]);
    });
    FACTS.pct_dec = f; FACT_W.pct_dec = w;
    // かんたんな割合（200の25%＝50）。割る数が 2・4・5・10 で、答えが整数になるものだけ
    f = []; w = [];
    PCTQ.forEach(function (x) { x[1].forEach(function (a) { f.push([a + 'の' + x[0] + '%', String(a * x[0] / 100)]); w.push(a === 100 ? 0.3 : 1); }); });
    FACTS.pct_easy = f; FACT_W.pct_easy = w;
    // かんたんな通分（1/2+1/4、1/3+1/6、1/2−1/3）。片方の分母にそろえるか、分母が 12 まで
    f = []; w = [];
    [['1/2', '1/4', 1], ['1/2', '1/3', 1], ['1/2', '1/6', 1], ['1/2', '1/5', 0.7], ['1/2', '1/8', 0.8], ['1/2', '1/10', 0.7], ['1/3', '1/6', 1], ['1/3', '1/4', 0.8], ['1/3', '1/12', 0.6],
     ['1/4', '1/6', 0.6], ['1/4', '1/8', 0.8], ['1/4', '1/12', 0.6], ['1/5', '1/10', 0.8], ['1/6', '1/12', 0.6], ['2/3', '1/6', 1], ['2/5', '1/10', 0.7], ['3/8', '1/4', 0.8], ['3/8', '1/2', 0.8]
    ].forEach(function (x) { f.push(x[0] + P + x[1]); w.push(x[2]); if (r2(x[2])) { f.push(x[1] + P + x[0]); w.push(x[2] * 0.5); } });
    [['1/2', '1/4', 1], ['1/2', '1/3', 1], ['1/2', '1/6', 1], ['1/2', '1/8', 0.8], ['1/2', '1/5', 0.7], ['1/2', '1/10', 0.7], ['1/3', '1/6', 1], ['1/3', '1/4', 0.8], ['1/3', '1/12', 0.6], ['1/4', '1/8', 0.8], ['1/4', '1/12', 0.6],
     ['1/5', '1/10', 0.8], ['3/4', '1/2', 1], ['3/4', '1/8', 0.8], ['3/4', '3/8', 0.8], ['3/4', '1/3', 0.6], ['2/3', '1/2', 1], ['2/3', '1/6', 1], ['2/3', '1/4', 0.6], ['5/6', '1/2', 1], ['5/6', '1/3', 1], ['5/6', '2/3', 0.8],
     ['7/8', '1/2', 0.8], ['5/8', '1/2', 0.8], ['3/10', '1/5', 0.7], ['1/2', '3/8', 0.8]
    ].forEach(function (x) { f.push(x[0] + M + x[1]); w.push(x[2]); });
    FACTS.frac_easy = f; FACT_W.frac_easy = w;
    // よく使う単位（1.5時間＝90分、1.2km＝1200m）
    f = []; w = [];
    [['0.5時間', '分', 30, 1], ['1.5時間', '分', 90, 1], ['2.5時間', '分', 150, 1], ['0.25時間', '分', 15, 0.7], ['0.75時間', '分', 45, 0.7], ['2時間', '分', 120, 0.7], ['3時間', '分', 180, 0.7],
     ['1時間15分', '分', 75, 1], ['1時間20分', '分', 80, 1], ['1時間30分', '分', 90, 1], ['1時間40分', '分', 100, 1], ['1時間45分', '分', 105, 0.7], ['2時間10分', '分', 130, 0.7], ['2時間30分', '分', 150, 0.7],
     ['1.5分', '秒', 90, 1], ['2分', '秒', 120, 0.7], ['3分', '秒', 180, 0.7], ['5分', '秒', 300, 0.7], ['0.5分', '秒', 30, 0.7], ['120分', '時間', 2, 0.7], ['180秒', '分', 3, 0.7], ['300秒', '分', 5, 0.7],
     ['1.2km', 'm', 1200, 1], ['0.5km', 'm', 500, 1], ['2.5km', 'm', 2500, 1], ['800m', 'km', 0.8, 1], ['1500m', 'km', 1.5, 1], ['1.5m', 'cm', 150, 1], ['2.4m', 'cm', 240, 0.8], ['60cm', 'm', 0.6, 0.8], ['250cm', 'm', 2.5, 0.8], ['3.5cm', 'mm', 35, 0.8],
     ['0.8kg', 'g', 800, 1], ['1.5kg', 'g', 1500, 1], ['600g', 'kg', 0.6, 1], ['2500g', 'kg', 2.5, 1], ['1.5L', 'mL', 1500, 1], ['0.5L', 'mL', 500, 1], ['700mL', 'L', 0.7, 0.8], ['1.8L', 'dL', 18, 0.7], ['6dL', 'mL', 600, 0.6]
    ].forEach(function (x) { f.push([x[0] + '=' + BOX + x[1], String(x[2])]); w.push(x[3]); });
    FACTS.unit_easy = f; FACT_W.unit_easy = w;
  })();

  // --- 小2
  G.add_3 = function (r) {
    for (;;) {
      var a = ri(r, 1, 9), b = ri(r, 1, 9), c = ri(r, 1, 9), t = ri(r, 0, 3);
      if (t === 0) b = 10 - a; else if (t === 1) c = 10 - b;       // 半分は 10 のまとまりができる組
      var s = a + b + c, ones = (a === 1 ? 1 : 0) + (b === 1 ? 1 : 0) + (c === 1 ? 1 : 0);
      if (s < 6 || s > 20 || ones >= 2) continue;
      return a + P + b + P + c;
    }
  };
  G.add_2d1d_nc = function (r) {
    var t = ri(r, 1, 9), x, a;
    if (chance(r, 0.1)) x = [0, ri(r, 2, 9)];                                     // 30+7
    else x = pair(r, 1, 8, 1, 8, function (o, b) { return o + b <= 9; }, function (o, b) { return b === 1 ? 0.3 : 1; });   // +1 ばかりにしない
    a = t * 10 + x[0];
    return chance(r, 0.12) ? x[1] + P + a : a + P + x[1];
  };
  G.add_2d1d_c = function (r) {
    var t = ri(r, 1, 8), x = pair(r, 1, 9, 1, 9, function (o, b) { return o + b >= 10; }, function (o, b) { return o + b === 10 ? 0.6 : 1; }), a = t * 10 + x[0];
    return chance(r, 0.12) ? x[1] + P + a : a + P + x[1];
  };
  G.sub_2d1d_nb = function (r) {
    var t = ri(r, 1, 9), x = pair(r, 1, 9, 1, 9, function (o, b) { return b <= o; }, function (o, b) { return (b === 1 ? 0.3 : 1) * (b === o ? 0.4 : 1); });   // −1 と「ちょうど何十」は少なめ
    return (t * 10 + x[0]) + M + x[1];
  };
  G.sub_2d1d_b = function (r) {
    var t = ri(r, 2, 9), x = pair(r, 0, 8, 1, 9, function (o, b) { return b > o; });
    return (t * 10 + x[0]) + M + x[1];
  };
  // 何十の計算は問題の種類が少ない（40〜80）。組をそのまま引くと答えが 90・100 や 10・20 に寄り、
  // 答えから先に決めると「10+20」ばかりになるので、その中間（答えの重みを √(組の数) に）にする
  var SQW = [0, 1, 1.41, 1.73, 2, 2.24, 2.45, 2.65, 2.83, 3];
  G.add_tens = function (r, lvl) {
    var x, s;
    if (lvl !== 0 && chance(r, 0.5)) x = pair(r, 2, 9, 2, 9, function (a, b) { return a + b >= 11; });      // 80+50 のように100をこえる
    else { s = wpk(r, [3, 4, 5, 6, 7, 8, 9, 10], SQW.slice(2)); x = [ri(r, 1, s - 1)]; x[1] = s - x[0]; }
    return (x[0] * 10) + P + (x[1] * 10);
  };
  G.sub_tens = function (r, lvl) {
    var x, d;
    if (lvl !== 0 && chance(r, 0.45)) x = pair(r, 11, 18, 2, 9, function (a, b) { return a - b >= 2 && a - b <= 9; });   // 120−50
    else { d = wpk(r, [1, 2, 3, 4, 5, 6, 7, 8, 9], [1.8, 2.83, 2.65, 2.45, 2.24, 2, 1.73, 1.2, 0.6]); x = [0, ri(r, 1, 10 - d)]; x[0] = x[1] + d; }
    return (x[0] * 10) + M + (x[1] * 10);
  };
  G.add_2d2d_nc = function (r) {
    var t = pair(r, 1, 8, 1, 8, function (a, b) { return a + b <= 9; }), o;
    if (chance(r, 0.82)) o = pair(r, 1, 8, 1, 8, function (a, b) { return a + b <= 9; });
    else o = chance(r, 0.5) ? [0, ri(r, 1, 9)] : [ri(r, 1, 9), 0];
    return (t[0] * 10 + o[0]) + P + (t[1] * 10 + o[1]);
  };
  G.add_2d2d_c = function (r, lvl) {
    var o = pair(r, 1, 9, 1, 9, function (a, b) { return a + b >= 10; }, function (a, b) { return a + b === 10 ? 0.6 : 1; });
    var t = pair(r, 1, 7, 1, 7, function (a, b) { return a + b <= (lvl === 0 ? 5 : 8); });
    return (t[0] * 10 + o[0]) + P + (t[1] * 10 + o[1]);
  };
  G.add_2d2d_100 = function (r, lvl) {
    for (;;) {
      var a = ri(r, 35, 99), b = ri(r, Math.max(11, 100 - a), Math.min(99, 165 - a));
      if (a % 10 === 0 && b % 10 === 0) continue;
      if (lvl === 0 && a % 10 + b % 10 >= 10) continue;
      return a + P + b;
    }
  };
  G.sub_2d2d_nb = function (r) {
    var t = pair(r, 2, 9, 1, 8, function (a, b) { return b < a; }), o;
    if (chance(r, 0.12)) o = [ri(r, 1, 9), 0];                                    // 67−20
    else o = pair(r, 1, 9, 1, 9, function (a, b) { return b <= a; }, function (a, b) { return a === b ? 0.3 : 1; });   // 答えが「ちょうど何十」は少なめ
    return (t[0] * 10 + o[0]) + M + (t[1] * 10 + o[1]);
  };
  G.sub_2d2d_b = function (r, lvl) {
    var gap = lvl === 0 ? 2 : 1;                                                  // やさしい型は答えが2けたになるものだけ
    var t = pair(r, 2, 9, 1, 8, function (a, b) { return a - b >= gap; }), o = pair(r, 0, 8, 1, 9, function (a, b) { return b > a; });
    return (t[0] * 10 + o[0]) + M + (t[1] * 10 + o[1]);
  };
  G.sub_100 = function (r) {
    var t = r(), b;
    if (t < 0.85) b = nonRound(r, 11, 99); else if (t < 0.95) b = ri(r, 1, 9) * 10; else b = ri(r, 2, 9);
    return '100' + M + b;
  };
  G.add_hundreds = function (r) {
    var t = r(), a, b, h, x;
    if (t < 0.4) {                                                                                                      // 300+500
      x = pair(r, 1, 9, 1, 9, function (a, b) { return a + b <= 10 && a + b >= 3; }, function (a, b) { return a + b === 10 ? 0.5 : 1; });
      return (x[0] * 100) + P + (x[1] * 100);
    }
    if (t < 0.7) { h = ri(r, 1, 9); x = pair(r, 1, 8, 1, 8, function (a, b) { return a + b <= 9; }); return (h * 100 + x[0] * 10) + P + (x[1] * 10); }   // 250+30
    if (t < 0.9) { h = ri(r, 1, 9); b = chance(r, 0.6) ? ri(r, 1, 9) * 10 : chance(r, 0.3) ? ri(r, 2, 9) : nonRound(r, 11, 99); return (h * 100) + P + b; }
    x = pair(r, 1, 8, 1, 8, function (a, b) { return a + b <= 9; });
    return (x[0] * 100 + ri(r, 1, 9) * 10) + P + (x[1] * 100);                                                          // 250+300
  };
  G.add_blank = function (r) {
    var a, x, c;
    if (chance(r, 0.75)) {
      do { a = ri(r, 1, 9); x = ri(r, 1, 9); c = a + x; } while (c === 10 || c < 5);
      return chance(r, 0.6) ? [a + P + BOX + '=' + c, String(x)] : [BOX + P + a + '=' + c, String(x)];
    }
    var o = pair(r, 0, 7, 2, 9, function (o, x) { return o + x <= 9; });           // 54+□=58
    a = ri(r, 1, 9) * 10 + o[0]; x = o[1];
    return [a + P + BOX + '=' + (a + x), String(x)];
  };
  G.sub_blank = function (r) {
    var a, x, c, b;
    if (chance(r, 0.6)) {
      do { a = ri(r, 5, 18); x = ri(r, 1, 9); c = a - x; } while (c < 1 || (a > 10 && c > 9));
      return [a + M + BOX + '=' + c, String(x)];
    }
    do { b = ri(r, 1, 9); c = ri(r, 1, 9); } while (b + c < 5);
    return [BOX + M + b + '=' + c, String(b + c)];
  };
  G.mul_blank = function (r) {
    var a = ri(r, 2, 9), b = ri(r, 2, 9);
    return chance(r, 0.5) ? [BOX + X + b + '=' + (a * b), String(a)] : [a + X + BOX + '=' + (a * b), String(b)];
  };
  G.mul_tens = function (r, lvl) {
    var t = r(), a = ri(r, 2, 9), b = ri(r, 2, 9);
    if (t < 0.7 || lvl === 0) return (a * 10) + X + b;
    if (t < 0.85) return b + X + (a * 10);
    return (a * 100) + X + b;
  };
  G.mul_2d1d_easy = function (r, lvl) {
    // 一の位がくり上がらない 2けた×1けた（12×4, 23×3, 41×6=246）。答えが2けたにおさまる組は 34 しかないので、
    // 十の位の積が2けたになる組（52×3=156）もまぜる。11×□ ばかりにならないよう間引く
    for (;;) {
      var b = wpk(r, [2, 3, 4, 5, 6, 7, 8, 9], [5, 5, 4, 1, 1, 1, 1, 1]), o = ri(r, 1, Math.floor(9 / b)), t = ri(r, 1, 9), a = t * 10 + o;
      if (t * b >= 10 && !chance(r, lvl === 0 ? 0.12 : 0.35)) continue;
      if (a === 11 && !chance(r, 0.3)) continue;
      return a + X + b;
    }
  };
  G.div_rem = function (r) {
    var b = wpk(r, [2, 3, 4, 5, 6, 7, 8, 9], [0.5, 1, 1, 1, 1, 1, 1, 1]), q = ri(r, 1, 9), x = ri(r, 1, b - 1);     // ÷2 は あまりが 1 だけなので少なめ
    return (b * q + x) + D + b + '|' + REM_TAG;
  };

  // --- 小5：整数
  G.sub_1000 = function (r) {
    var t = r(), b;
    if (t < 0.7) b = nonRound(r, 101, 999);
    else if (t < 0.9) { do { b = ri(r, 11, 99) * 10; } while (b % 100 === 0); }
    else b = nonRound(r, 11, 99);
    return '1000' + M + b;
  };
  G.add_3d = function (r, lvl) {
    for (;;) {
      var t = r(), a, b;
      if (t < 0.45) { a = ri(r, 101, 899); b = ri(r, 11, 99); }
      else if (t < 0.8) { a = ri(r, 101, 799); b = ri(r, 101, 899); }
      else { a = ri(r, 11, 89) * 10; b = ri(r, 11, 89) * 10; }                 // 340+280
      if (a + b > 999 || a % 100 === 0 || b % 100 === 0) continue;
      if (t < 0.8 && (a % 10 === 0 || b % 10 === 0)) continue;
      if (carries(a, b) > (lvl === 0 ? 1 : 2)) continue;
      return a + P + b;
    }
  };
  G.sub_3d = function (r, lvl) {
    for (;;) {
      var t = r(), a, b;
      if (t < 0.45) { a = ri(r, 101, 999); b = ri(r, 11, 99); }
      else if (t < 0.8) { a = ri(r, 201, 999); b = ri(r, 101, a - 1); }
      else { a = ri(r, 2, 9) * 100; b = ri(r, 11, a - 1); }                    // 500−135
      if (b % 100 === 0 || a - b < 1) continue;
      if (t < 0.8 && (a % 10 === 0 || b % 10 === 0)) continue;
      if (lvl === 0 && borrows(a, b) > 1) continue;
      return a + M + b;
    }
  };
  G.mul_2d1d = function (r, lvl) {
    var a = nonRound(r, 12, lvl === 0 ? 49 : 99), b = ri(r, 2, lvl === 0 ? 5 : 9);
    return a + X + b;
  };
  G.mul_3d1d = function (r, lvl) {
    for (var i = 0; i < 400; i++) {
      var a = ri(r, 101, 999), b = ri(r, 2, 9);
      if (a % 100 === 0 || a * b > 5000) continue;
      var c = mulCarries(a, b), zero = String(a).indexOf('0') >= 0;
      if (c <= (lvl === 0 ? 0 : 1) || (zero && c <= 2 && lvl !== 0) || (lvl === 2 && c <= 2)) return a + X + b;
    }
    return '124' + X + '3';
  };
  // 2けた÷1けた（商が2けた）は 98 通りしかない。わる数から先に決めると ÷7・÷8・÷9 の同じ問題（77÷7, 96÷8）ばかりになるので、
  // 組の表から引く。÷2 は半分にするだけなので軽め、商が 11・何十 は見ただけでわかるので軽め
  var DIV21 = [], DIV21W = [];
  (function () {
    for (var b = 2; b <= 9; b++) for (var q = 11; b * q <= 99; q++) {
      DIV21.push([b * q, b]);
      DIV21W.push((b === 2 ? 0.5 : b === 3 ? 0.9 : 1) * (q === 11 ? 0.25 : q % 10 === 0 ? 0.3 : 1));
    }
  })();
  G.div_2d1d = function (r) { var x = wpk(r, DIV21, DIV21W); return x[0] + D + x[1]; };
  G.div_3d1d = function (r, lvl) {
    for (;;) {
      var b = ri(r, 2, 9), q;
      if (lvl !== 0 && b <= 4 && chance(r, 0.2)) q = ri(r, 101, Math.floor(999 / b));
      else q = ri(r, Math.max(12, Math.ceil(100 / b)), 99);
      if (q % 10 === 0 && chance(r, 0.7)) continue;
      if (b * q < 100 || b * q > 999) continue;
      return (b * q) + D + b;
    }
  };
  G.mul_round = function (r) {
    for (;;) {
      var a = chance(r, 0.12) ? pk(r, [12, 15, 25]) : ri(r, 2, 9), b = ri(r, 2, 9);
      var z = wpk(r, [[1, 1], [2, 1], [1, 2]], [4, 3, 3]);
      if (a * b * pow10(z[0] + z[1]) >= 100000) continue;          // 答えは5けたまで（6けたは打つのが長いだけ）
      return (a * pow10(z[0])) + X + (b * pow10(z[1]));
    }
  };
  G.div_round = function (r) {
    for (;;) {
      var q = chance(r, 0.15) ? pk(r, [12, 15, 25]) : ri(r, 2, 9), b = ri(r, 2, 9), j = ri(r, 1, 2), i = wpk(r, [0, 1, 2], [3, 3, 1]);
      if (i + j > 3) i = 3 - j;
      if (q * b * pow10(i + j) >= 100000) continue;                // わられる数は5けたまで（6けたは読みにくい）
      return (q * b * pow10(i + j)) + D + (b * pow10(j));
    }
  };
  G.mul_teens = function (r, lvl) {
    for (;;) {
      var a = ri(r, 11, 19), b = ri(r, 11, 19);
      if (a === b || (lvl === 0 && Math.min(a, b) > 13)) continue;
      return a + X + b;
    }
  };
  var M22 = [11, 12, 13, 14, 15, 21, 22, 23, 24, 25, 31, 32, 33, 34, 35, 41, 42, 45];
  G.mul_2d2d = function (r) {
    for (;;) {
      var a = nonRound(r, 12, 49), b = pk(r, M22);
      if (a === b || (a <= 19 && b <= 19) || a * b > 2500) continue;
      return a + X + b;
    }
  };

  // --- 小5：小数（1/100 単位などの整数で作ってから文字列にする）
  G.dec_add = function (r, lvl) {
    for (;;) {
      var t = r(), a, b, s;
      if (t < 0.45 || lvl === 0) { a = ri(r, 1, 59) * 10; b = ri(r, 1, 59) * 10; if (a % 100 === 0 || b % 100 === 0) continue; }
      else if (t < 0.75) { a = ri(r, 1, 299); b = ri(r, 1, 29) * 10; if (a % 10 === 0) continue; }      // 1.25+0.8
      else if (t < 0.82) { a = ri(r, 1, 9) * 100; b = ri(r, 1, 59) * 10; if (b % 100 === 0) continue; }  // 3+0.7（やさしいので少しだけ）
      else { a = ri(r, 1, 39) * 5; b = ri(r, 1, 39) * 5; if (a % 10 === 0 || b % 10 === 0) continue; }  // 0.25+0.75
      if (chance(r, 0.5)) { s = a; a = b; b = s; }
      return ds(a, 100) + P + ds(b, 100);
    }
  };
  G.dec_sub = function (r, lvl) {
    for (;;) {
      var t = r(), a, b;
      if (t < 0.4 || lvl === 0) { a = ri(r, 2, 99) * 10; b = ri(r, 1, a / 10 - 1) * 10; if (a % 100 === 0 || b % 100 === 0) continue; }
      else if (t < 0.65) { a = ri(r, 1, 10) * 100; b = ri(r, 1, a / 10 - 1) * 10; if (b % 100 === 0) continue; }      // 3−1.7
      else if (t < 0.9) { a = ri(r, 5, 50) * 10; b = ri(r, 1, a - 1); if (b % 10 === 0) continue; }                  // 1.2−0.45
      else { a = 100; b = ri(r, 1, 99); if (b % 10 === 0) continue; }                                                // 1−0.37
      return ds(a, 100) + M + ds(b, 100);
    }
  };
  var DMI = [['0.25', [2, 3, 4, 6, 8, 12]], ['0.125', [2, 4, 8]], ['0.05', [2, 4, 6, 8, 20]], ['0.75', [2, 4, 8]],
    ['1.5', [2, 4, 6, 8]], ['2.5', [2, 4, 6, 8]], ['0.5', [3, 5, 7, 9, 11, 13, 15, 24, 36]], ['1.25', [2, 4, 8]]];
  G.dec_mul_int = function (r, lvl) {
    var t = r(), a, n, sp;
    if (t < 0.4 || lvl === 0) { a = ds(ri(r, 2, 9), 10); n = ri(r, 2, 9); }                 // 0.6×7（0.1× は出さない）
    else if (t < 0.6) { a = ds(nonRound(r, 11, 49), 10); n = ri(r, 2, 6); }                 // 1.2×4
    else if (t < 0.8) { sp = pk(r, DMI); a = sp[0]; n = pk(r, sp[1]); }                     // 0.25×8
    else if (chance(r, 0.5)) { a = ds(ri(r, 2, 9), 100); n = ri(r, 2, 9); }                 // 0.03×7
    else { a = ds(nonRound(r, 11, 39), 100); n = ri(r, 2, 5); }                             // 0.12×3
    return chance(r, 0.25) ? n + X + a : a + X + n;
  };
  var DMM = [['1.5', '1.5'], ['2.5', '0.4'], ['0.25', '0.4'], ['1.2', '1.5'], ['2.5', '2.5'], ['0.5', '0.5'], ['1.1', '1.1'], ['0.4', '2.5'],
    ['1.5', '0.2'], ['1.2', '1.2'], ['0.25', '0.8'], ['1.25', '0.8'], ['3.5', '0.2'], ['1.5', '2.5'], ['0.6', '1.5'], ['2.4', '0.5'], ['1.6', '0.5']];
  G.dec_mul = function (r, lvl) {
    var t = r(), a, b, s;
    if (t < 0.4 || lvl === 0) { a = ds(ri(r, 2, 9), 10); b = ds(ri(r, 2, 9), 10); }                                  // 0.3×0.4（0.1× は出さない）
    else if (t < 0.75) { a = ds(nonRound(r, 11, 49), 10); b = ds(ri(r, 2, 9), 10); if (chance(r, 0.3)) { s = a; a = b; b = s; } }   // 1.2×0.5
    else if (t < 0.9) { s = pk(r, DMM); a = s[0]; b = s[1]; }
    else if (lvl === 2) { a = ds(ri(r, 2, 9), 100); b = ds(ri(r, 2, 9), 10); }                                      // 0.03×0.2（むずかしめだけ）
    else { s = pk(r, DMM); a = s[0]; b = s[1]; }
    return a + X + b;
  };
  var DDI = [[1, '0.25'], [2, '0.25'], [3, '0.25'], [1, '0.5'], [3, '0.5'], [4, '0.5'], [7, '0.5'], [2, '0.4'], [4, '0.8'], [6, '1.5'], [3, '1.5'], [9, '1.5'],
    [10, '2.5'], [5, '2.5'], [1, '0.125'], [3, '0.6'], [6, '1.2'], [1, '0.2'], [3, '0.2'], [1, '0.05'], [2, '0.05'], [6, '0.3'], [9, '0.3'], [8, '0.4'], [4, '0.2']];
  var DDF = [[1, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5], [1, 8], [3, 8], [5, 8], [7, 8], [1, 20], [3, 20], [7, 20], [9, 20], [1, 25], [3, 25], [1, 50]];
  G.dec_div = function (r, lvl) {
    for (;;) {
      var t = r(), d, q, qs, a, s;
      if (t < 0.3 || lvl === 0) {                         // 4.8÷6
        d = ri(r, 2, 9); s = r();
        if (s < 0.6) { q = ri(r, 1, 9); qs = 10; } else if (s < 0.85) { q = nonRound(r, 11, 25); qs = 10; } else { q = ri(r, 1, 9); qs = 100; }
        a = Q(q * d, qs);
        if (a.d === 1) { if (a.n >= d) continue; return a.n + D + d + '|小数で'; }
        return decStr(a) + D + d;
      }
      if (t < 0.6) {                                      // 3.6÷0.4
        s = chance(r, 0.2) ? 100 : 10; d = ri(r, 2, 9); q = ri(r, 2, 9);
        return ds(d * q, s) + D + ds(d, s);
      }
      if (t < 0.8) { s = pk(r, DDI); return s[0] + D + s[1]; }               // 1÷0.25
      if (t < 0.9) {                                      // 0.72÷0.8
        d = nonRound(r, 2, 15); q = nonRound(r, 2, 30);
        return ds(d * q, 100) + D + ds(d, 10);
      }
      s = pk(r, DDF);                                      // 3÷4（小数で）
      return s[0] + D + s[1] + '|小数で';
    }
  };
  G.dec_shift = function (r) {
    for (;;) {
      var t = r(), a, op;
      if (t < 0.35) a = Q(nonRound(r, 2, 999), 1); else if (t < 0.75) a = Q(nonRound(r, 1, 999), 10); else a = Q(nonRound(r, 1, 999), 100);
      op = wpk(r, [[X, '10'], [X, '100'], [X, '1000'], [D, '10'], [D, '100'], [D, '1000'], [X, '0.1'], [X, '0.01'], [D, '0.1'], [D, '0.01']],
        [3, 3, 1.5, 3, 3, 1.5, 2, 1, 1, 0.5]);
      var res = op[0] === X ? qmul(a, qnum(op[1])) : qdiv(a, qnum(op[1])), as = decStr(a), rs = decStr(res);
      if (!rs || dp(rs) > 3 || rs.length > 5 || as.length > 5) continue;      // 答えは5キーまで
      if (op[0] === X && +op[1] > 1 && as.indexOf('.') < 0) continue;         // 437×100＝43700 は、考える所が無く 5打するだけ。整数は ÷10・×0.1 のほうで
      return as + op[0] + op[1];
    }
  };

  // --- 小5：分数（答えは約分済みの真分数か整数になるものだけ）
  function proper(r, dens) { for (;;) { var d = typeof dens === 'number' ? ri(r, 2, dens) : pk(r, dens), n = ri(r, 1, d - 1); if (gcd(n, d) === 1) return [n, d]; } }
  var FDEN = [2, 3, 4, 5, 6, 8, 9, 10, 12, 15];
  G.frac_reduce = function (r, lvl) {
    for (;;) {
      var f = proper(r, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 16, 20, 25]), k = lvl === 2 && chance(r, 0.4) ? pk(r, [11, 12, 13, 15]) : ri(r, 2, 9);
      if (f[1] * k > (lvl === 2 ? 160 : 100)) continue;
      return (f[0] * k) + '/' + (f[1] * k) + '|やくぶんして';
    }
  };
  // 同じ分母のたし引き。5/13+3/13 のように分子をたすだけの組は、分数のキーを打つ手間しか残らない（小5修了の子には考える所が無い）ので、
  // 答えの約分がいる組（5/12+1/12=1/2）と、ちょうど1になる組（3/8+5/8=1）を主役にする：やさしい型で6割、ふつうから上は 85%。仮分数・帯分数になる組は出さない
  var FSAME = [4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 16, 18, 20], FSAME_W = [0.3, 0.6, 0.5, 0.7, 1, 1, 1, 1, 0.8, 1, 0.6, 0.6, 0.6];
  G.frac_add_same = function (r, lvl) {
    var red = chance(r, lvl === 0 ? 0.6 : 0.85);
    for (;;) {
      var d = wpk(r, FSAME, FSAME_W), a = ri(r, 1, d - 1), b = ri(r, 1, d - 1), sub = chance(r, 0.35), n = sub ? a - b : a + b;
      if (n < 1 || n > d || gcd(a, d) !== 1 || gcd(b, d) !== 1 || (gcd(n, d) > 1) !== red) continue;
      if (n === d && chance(r, 0.85)) continue;
      return a + '/' + d + (sub ? M : P) + b + '/' + d;
    }
  };
  function denOf(key) { var m = /^\d+\/(\d+)[+\u2212]\d+\/(\d+)$/.exec(key); return m && m[1] === m[2] ? m[1] : ''; }     // 同じ分母のたし引きの、分母
  // 通分のたし算・ひき算。
  // やさしい型: 通分した分母が 15 まで（1/2+1/4, 2/3−1/6）。
  // ふつうの型: 通分した分母が 30 まで（3/4−1/6, 2/5+1/3）。
  // むずかしい型: 分母に 7・14・16・18・20・24 も入り、通分した分母が 72 まで（5/12+3/8, 5/6−3/14）。
  // 「1/□ どうし」は部分分数（1/2−1/3=1/6）として大事だが、そればかりにならないよう2〜3割におさえる
  var FDEN0 = [2, 3, 4, 5, 6, 8, 10, 12, 15], FDEN2 = [3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 16, 18, 20, 24];
  function fracPair(r, lvl, sub) {
    for (var i = 0; i < 2000; i++) {
      var dens = lvl === 0 ? FDEN0 : lvl === 2 ? FDEN2 : FDEN, b = pk(r, dens), d = pk(r, dens), L = lcm(b, d);
      if (b === d || L > (lvl === 0 ? 15 : lvl === 2 ? 72 : 30)) continue;
      if (lvl === 2 && L < 12) continue;
      if (b * d <= 8 && chance(r, 0.5)) continue;           // 1/2 と 1/3・1/4 の組は作れる問題が少ないので、同じ問題ばかりにならないよう間引く
      var u = r(), a, c;
      if (u < (lvl === 0 ? 0.3 : lvl === 1 ? 0.2 : 0.1)) { a = 1; c = 1; }
      else { a = ri(r, 1, b - 1); c = ri(r, 1, d - 1); }
      if (gcd(a, b) !== 1 || gcd(c, d) !== 1) continue;
      if (sub) { if (a * d <= c * b) continue; return a + '/' + b + M + c + '/' + d; }
      if (a * d + c * b >= b * d) continue;                 // 和は1未満
      return a + '/' + b + P + c + '/' + d;
    }
    return sub ? '1/2' + M + '1/3' : '1/2' + P + '1/3';
  }
  G.frac_add_diff = function (r, lvl) { return fracPair(r, lvl, false); };
  G.frac_sub_diff = function (r, lvl) { return fracPair(r, lvl, true); };
  G.frac_mul = function (r) {
    for (;;) {
      var f = proper(r, 12), g = proper(r, 12);
      var cancel = gcd(f[0], g[1]) > 1 || gcd(g[0], f[1]) > 1;
      if (!cancel && chance(r, 0.75)) continue;
      if (f[0] === 1 && g[0] === 1 && chance(r, 0.85)) continue;      // 1/4×1/3 のような「分母をかけるだけ」は少なめ
      var q = Q(f[0] * g[0], f[1] * g[1]);
      if (q.d > 48 || q.n > 20) continue;
      return f[0] + '/' + f[1] + X + g[0] + '/' + g[1];
    }
  };
  G.frac_mul_int = function (r) {
    for (;;) {
      var f, n, s;
      if (chance(r, 0.55)) {                                                                         // 3/4×8=6
        f = proper(r, 9); n = f[1] * (chance(r, 0.08) ? 1 : ri(r, 2, 6));
        if (n > 40 || (f[1] === 2 && chance(r, 0.7))) continue;                                      // 1/2×□ は少なめ
      }
      else { f = proper(r, [4, 6, 8, 9, 10, 12, 14, 15, 16]); n = ri(r, 2, 9); if (f[0] * n >= f[1] || gcd(n, f[1]) === 1) continue; }   // 3/8×2=3/4
      s = f[0] + '/' + f[1];
      return chance(r, 0.3) ? n + X + s : s + X + n;
    }
  };
  G.frac_div = function (r) {
    for (;;) {
      var t = r(), f = proper(r, 10), g, n, q;
      if (t < 0.7) {
        g = proper(r, 10); q = Q(f[0] * g[1], f[1] * g[0]);
        if (q.n === q.d || q.n > q.d && q.d !== 1 || q.d > 40 || q.n > 9 && q.d === 1) continue;
        return f[0] + '/' + f[1] + D + g[0] + '/' + g[1];
      }
      if (t < 0.85) { n = ri(r, 2, 9); if (f[1] * n > 60) continue; return f[0] + '/' + f[1] + D + n; }     // 3/4÷6=1/8
      n = f[0] * ri(r, 1, 4);                                                                               // 6÷3/4=8
      if (n * f[1] / f[0] > 40) continue;
      return n + D + f[0] + '/' + f[1];
    }
  };

  // --- 小5：計算のくふう・受験
  var T25 = [], T25W = [];
  (function () {
    function add(a, list, w) { list.forEach(function (n) { T25.push([a, n]); T25W.push(w); }); }
    add(25, [4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48], 1);
    add(125, [8, 16, 24, 32, 40], 0.8); add(125, [4, 6], 0.4);
    add(75, [4, 8, 12], 0.6); add(15, [4, 6, 8, 12, 14, 16, 18], 0.5);
    add(35, [4, 6, 8], 0.3); add(45, [4, 6, 8], 0.3);
    add(5, [12, 14, 16, 18, 24, 26, 28, 32, 36, 44, 48], 0.35);
    add(375, [8, 16], 0.3); add(625, [8, 16], 0.25); add(25, [14, 18, 22, 26], 0.3);
  })();
  // 25×7×4 のように、かける順番を入れかえると 100・1000 ができる型
  var T25C = [[25, 4], [4, 25], [125, 8], [8, 125], [5, 2], [2, 5], [25, 8], [50, 2], [5, 4], [4, 5], [25, 2]];
  G.trick_25 = function (r, lvl) {
    if (lvl !== 0 && chance(r, 0.18)) {
      var c = wpk(r, T25C, [3, 3, 2, 2, 0.7, 0.7, 1, 0.7, 1, 1, 0.7]), big = c[0] * c[1] >= 1000;
      var m = pk(r, big ? [3, 5, 6, 7, 9, 11] : [3, 6, 7, 9, 11, 12, 13, 15, 17, 19, 21, 23, 31]);
      return c[0] + X + m + X + c[1];
    }
    var x = wpk(r, T25, T25W);
    return chance(r, 0.35) ? x[1] + X + x[0] : x[0] + X + x[1];
  };
  G.trick_dist = function (r) {
    var t = r(), a, b, c, n, s, d;
    if (t < 0.25) {                                         // 99×7
      s = wpk(r, [99, 98, 999], [5, 1.5, 2]);
      n = s === 99 ? pk(r, [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 15, 20, 25]) : s === 98 ? ri(r, 2, 5) : ri(r, 2, 9);
      return chance(r, 0.2) ? n + X + s : s + X + n;
    }
    if (t < 0.4) {                                          // 101×23
      if (chance(r, 0.7)) return '101' + X + nonRound(r, 12, 99);
      return pk(r, [102, 103, 201]) + X + ri(r, 2, 9);
    }
    if (t < 0.5) return pk(r, [19, 29, 39, 49, 59]) + X + ri(r, 2, 9);           // 19×6 = 20×6−6
    var pi = t >= 0.8;
    a = pi ? '3.14' : String(nonRound(r, 12, 99));
    if (chance(r, 0.7)) {                                   // a×b + a×c
      s = pi ? wpk(r, [10, 20, 15, 30, 100, 5, 40, 50], [2, 1.5, 1, 1, 1, 1, 0.7, 0.7]) : wpk(r, [10, 20, 100, 30, 50], [3, 1.5, 1.5, 0.7, 0.7]);
      b = s === 100 ? ri(r, 11, 89) : ri(r, 2, s - 2);
      if (b * 2 === s) b--;                                 // 「82×10 + 82×10」のように同じ項を2つ並べない
      c = s - b; d = P;
    } else {                                                // a×b − a×c
      s = pi ? wpk(r, [10, 5, 2, 20, 3, 4], [2, 1, 1, 1, 0.7, 0.7]) : wpk(r, [10, 20, 100], [3, 1, 1]);
      c = ri(r, 2, 9); b = c + s; d = M;
    }
    return chance(r, 0.6) ? a + X + b + d + a + X + c : b + X + a + d + c + X + a;
  };
  G.mixed_ops = function (r, lvl) {
    for (;;) {
      var k = lvl === 0 ? ri(r, 1, 8) : lvl === 2 ? ri(r, 9, 24) : (chance(r, 0.75) ? ri(r, 1, 17) : ri(r, 18, 24));
      var a = ri(r, 2, 9), b = ri(r, 2, 9), c = ri(r, 2, 9), d = ri(r, 2, 9), e = ri(r, 2, 30), s;
      switch (k) {
        case 1: s = e + P + a + X + b; break;
        case 2: s = (a * b + ri(r, 1, 30)) + M + a + X + b; break;
        case 3: s = a + X + b + P + e; break;
        case 4: s = a + X + b + M + ri(r, 1, Math.min(a * b - 1, 30)); break;
        case 5: s = e + P + (a * b) + D + a; break;
        case 6: s = (b + ri(r, 1, 30)) + M + (a * b) + D + a; break;
        case 7: s = (a * b) + D + a + P + e; break;
        case 8: s = (a * b) + D + a + M + ri(r, 1, b - 1); break;
        case 9: s = '(' + ri(r, 2, 12) + P + ri(r, 2, 9) + ')' + X + a; break;
        case 10: s = '(' + (e + c) + M + e + ')' + X + a; break;
        case 11: e = ri(r, 1, a * b - 1); s = '(' + e + P + (a * b - e) + ')' + D + a; break;
        case 12: s = '(' + (a * b + e) + M + e + ')' + D + a; break;
        case 13: s = a + X + '(' + ri(r, 1, 9) + P + ri(r, 1, 6) + ')'; break;
        case 14: s = a + X + '(' + (c + ri(r, 1, 12)) + M + ri(r, 1, c) + ')'; break;
        case 15: if (a < 4) continue; e = ri(r, 1, a - 1); s = (a * b) + D + '(' + e + P + (a - e) + ')'; break;
        case 16: s = (a + b + e) + M + '(' + a + P + b + ')'; break;
        case 17: s = (a + e) + M + '(' + (b + c) + M + c + ')'; if (a + e <= b) continue; break;
        case 18: s = '(' + ri(r, 2, 9) + P + ri(r, 2, 9) + ')' + X + a + M + ri(r, 1, 9); break;
        case 19: s = '(' + ri(r, 2, 9) + P + ri(r, 2, 9) + ')' + X + a + P + e; break;
        case 20: s = a + X + b + P + c + X + d; break;
        case 21: if (a * b <= c * d) continue; s = a + X + b + M + c + X + d; break;
        case 22: s = (a * b) + D + a + P + c + X + d; break;
        case 23: if (a * b <= d) continue; s = a + X + b + M + (c * d) + D + c; break;
        default: s = (b * c + e) + M + '(' + (b + d) + M + d + ')' + X + c;
      }
      var q = evalParts(tokenize(s));
      if (q.d !== 1 || q.n < 0 || q.n > 300) continue;
      return s;
    }
  };
  G.inverse = function (r, lvl) {
    for (;;) {
      var k = lvl === 0 ? ri(r, 1, 8) : lvl === 2 ? ri(r, 9, 20) : (chance(r, 0.45) ? ri(r, 1, 8) : ri(r, 9, 20));
      var a = ri(r, 2, 9), b = ri(r, 2, 9), x = ri(r, 2, 9), e = ri(r, 1, 20), big = ri(r, 5, 60), bx = ri(r, 3, 80), s;
      switch (k) {
        case 1: s = [BOX + P + big + '=' + (bx + big), bx]; break;
        case 2: s = [big + P + BOX + '=' + (bx + big), bx]; break;
        case 3: s = [BOX + M + big + '=' + bx, bx + big]; break;
        case 4: if (bx > big + 17) continue; s = [(big + 20) + M + BOX + '=' + (big + 20 - bx), bx]; break;
        case 5: x = ri(r, 2, 12); s = [BOX + X + a + '=' + (a * x), x]; break;
        case 6: x = ri(r, 2, 12); s = [a + X + BOX + '=' + (a * x), x]; break;
        case 7: b = ri(r, 2, 12); s = [BOX + D + a + '=' + b, a * b]; break;
        case 8: b = ri(r, 2, 12); s = [(x * b) + D + BOX + '=' + b, x]; break;
        case 9: s = [BOX + X + a + P + e + '=' + (x * a + e), x]; break;
        case 10: if (e >= x * a) continue; s = [BOX + X + a + M + e + '=' + (x * a - e), x]; break;
        case 11: s = [a + X + BOX + P + e + '=' + (x * a + e), x]; break;
        case 12: x = ri(r, 1, 12); s = ['(' + BOX + P + a + ')' + X + b + '=' + ((x + a) * b), x]; break;
        case 13: s = ['(' + BOX + M + a + ')' + X + b + '=' + (x * b), x + a]; break;
        case 14: s = [BOX + D + a + P + e + '=' + (x + e), x * a]; break;
        case 15: if (e >= x) continue; s = [BOX + D + a + M + e + '=' + (x - e), x * a]; break;
        case 16: if (b * x - a < 1) continue; s = ['(' + BOX + P + a + ')' + D + b + '=' + x, b * x - a]; break;
        case 17: s = ['(' + BOX + M + a + ')' + D + b + '=' + x, b * x + a]; break;
        case 18: s = [(x * b + e) + M + BOX + X + b + '=' + e, x]; break;
        case 19: s = [a + X + '(' + BOX + M + b + ')' + '=' + (a * x), x + b]; break;
        default: s = [(a * (x + b)) + D + '(' + BOX + P + b + ')' + '=' + a, x];
      }
      return [s[0], String(s[1])];
    }
  };
  // --- 受験の計算の「入り口」
  // □の九九（□×7=56 → 8、54÷□=6 → 9、□÷6=7 → 42）。逆算のいちばん速い形。2〜9 どうしだけ
  G.inv_easy = function (r) {
    var a = ri(r, 2, 9), x = ri(r, 2, 9), t = r();
    if (t < 0.35) return [BOX + X + a + '=' + (a * x), String(x)];
    if (t < 0.6) return [a + X + BOX + '=' + (a * x), String(x)];
    if (t < 0.8) return [(a * x) + D + BOX + '=' + a, String(x)];
    return [BOX + D + a + '=' + x, String(a * x)];
  };
  // 小数の九九（0.6×7=4.2、4.2÷6=0.7、4.2÷0.7=6）と、0.5倍＝半分・1.5倍・2.5倍のきまった形
  var DE1 = [['2.5', 2], ['2.5', 4], ['2.5', 6], ['2.5', 8], ['1.5', 2], ['1.5', 4], ['1.5', 6], ['1.5', 8], ['0.25', 4], ['0.25', 8]];
  G.dec_easy = function (r) {
    for (;;) {
      var t = r(), a = ri(r, 2, 9), b = ri(r, 2, 9), x;
      if (t < 0.5) { x = ds(a, 10); return chance(r, 0.3) ? b + X + x : x + X + b; }
      if (t < 0.62) { b = ri(r, 6, 25) * 2; return chance(r, 0.5) ? b + X + '0.5' : '0.5' + X + b; }                     // 24×0.5＝半分
      if (t < 0.76) { x = pk(r, DE1); return chance(r, 0.3) ? x[1] + X + x[0] : x[0] + X + x[1]; }
      if (a * b % 10 === 0) continue;                                                                               // 3÷6 は「小数で」の指定がいるので出さない
      return t < 0.9 ? ds(a * b, 10) + D + b : ds(a * b, 10) + D + ds(b, 10);
    }
  };
  // 連鎖の手が「小数の九九」か（h は 1/100 単位）
  function decEasy(h1, op, h2) {
    var lo = Math.min(h1, h2), hi = Math.max(h1, h2), one = function (h) { return h >= 20 && h <= 90 && h % 10 === 0; }, int9 = function (h) { return h >= 200 && h <= 900 && h % 100 === 0; };
    if (op === X) {
      if (one(lo) && int9(hi)) return true;
      if (lo === 50) return hi % 200 === 0 && hi <= 5000;
      return (lo === 150 || lo === 250) && hi % 200 === 0 && hi <= 800 || hi === 250 && (lo === 200) || hi === 150 && lo === 200 || lo === 25 && (hi === 400 || hi === 800);
    }
    return op === D && h1 % 100 !== 0 && h1 % 10 === 0 && (int9(h2) && one(h1 * 100 / h2) || one(h2) && int9(h1 * 100 / h2));
  }
  // 比をかんたんに（6:9=2:□、12:8=□:2）・同じ数をかける（2:3=8:□）。数は 45 まで
  G.ratio_easy = function (r) {
    for (;;) {
      var p = ri(r, 1, 7), q = ri(r, 1, 7), m = ri(r, 2, 9), first = chance(r, 0.5);
      if (p === q || gcd(p, q) !== 1 || Math.max(p, q) * m > 45) continue;
      if (chance(r, 0.7)) return [(p * m) + ':' + (q * m) + '=' + (first ? BOX + ':' + q : p + ':' + BOX), String(first ? p : q)];
      return [p + ':' + q + '=' + (first ? BOX + ':' + (q * m) : (p * m) + ':' + BOX), String((first ? p : q) * m)];
    }
  };
  // まとめるくふうの入り口：7×6+7×4（＝7×10）・8×13−8×3・5×7×2・25×7×4・3.14×6+3.14×4
  G.dist_easy = function (r) {
    var t = r(), a, b, c, s, x;
    if (t < 0.5) {
      a = chance(r, 0.6) ? ri(r, 3, 9) : pk(r, [12, 13, 14, 15, 16, 17, 18, 23, 24, 25, 34, 36, 45]); b = ri(r, 2, 8);
      if (b === 5) b = 6;
      c = 10 - b; x = chance(r, 0.65);
      return x ? a + X + b + P + a + X + c : b + X + a + P + c + X + a;
    }
    if (t < 0.62) { a = ri(r, 3, 9); c = ri(r, 2, 9); return a + X + (10 + c) + M + a + X + c; }
    if (t < 0.7) { b = ri(r, 2, 8); if (b === 5) b = 7; return '3.14' + X + b + P + '3.14' + X + (10 - b); }
    s = pk(r, [[5, 2], [2, 5], [25, 4], [4, 25], [5, 2], [2, 5], [50, 2], [5, 20]]); a = pk(r, [3, 6, 7, 8, 9, 13, 17, 18, 19, 23]);
    if (s[0] * s[1] === 100 && a > 9) a = a % 10;                                     // 答えは 3けたまで
    return s[0] + X + a + X + s[1];
  };
  var PCT_A = [20, 40, 50, 60, 80, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1200, 1500, 2000];
  var PCT_P = [10, 20, 25, 30, 40, 50, 60, 75, 5, 15, 80, 120, 150];
  G.percent = function (r, lvl) {
    for (;;) {
      var t = r(), a = pk(r, PCT_A), p = pk(r, PCT_P), v = a * p / 100, d;
      if (t < 0.35 || lvl === 0) { if (v % 1 || (lvl === 0 && p > 100)) continue; return [a + 'の' + p + '%', String(v)]; }
      if (t < 0.55) {
        d = chance(r, 0.7) ? ri(r, 1, 99) : pk(r, [105, 120, 125, 150, 108, 250]);
        return [ds(d, 100) + '=' + BOX + '%', String(d)];
      }
      if (t < 0.67) { d = chance(r, 0.8) ? ri(r, 1, 99) : pk(r, [120, 105, 150, 108]); return [d + '%|小数で', ds(d, 100)]; }
      if (t < 0.79) {                                         // 800の25%引き＝800×0.75、500の20%増し＝500×1.2
        p = pk(r, [10, 20, 25, 30, 40, 50, 5, 15]); d = chance(r, 0.6);
        v = a * (d ? 100 - p : 100 + p) / 100;
        if (v % 1) continue;
        return [a + 'の' + p + '%' + (d ? '引き' : '増し'), String(v)];
      }
      if (v % 1) continue;
      if (t < 0.92) return [a + 'の' + BOX + '%は' + v, String(p)];
      return [BOX + 'の' + p + '%は' + v, String(a)];
    }
  };
  var UT = {
    A: ['0.5', '1.5', '2.5', '0.25', '0.75', '1.25', '0.1', '0.2', '1.2', '2', '3', '1.75', '0.4', '1.1'],
    B: [30, 90, 150, 15, 45, 75, 12, 6, 24, 36, 48, 72, 120, 180, 105, 54],
    D: [90, 150, 45, 30, 12, 36, 120, 180, 15, 75, 105, 6, 24, 48],
    E: ['1.5', '2.5', '0.5', '3', '0.25', '4', '0.75', '1.2', '0.1', '5'],
    F: ['36', '72', '108', '18', '54', '90', '144', '180', '9', '27', '45'],
    G: ['5', '10', '15', '20', '25', '30', '2', '4', '12', '2.5', '7.5'],
    H: [50, 100, 150, 200, 250, 300, 60, 80, 500, 75, 400, 600, 120],
    I: ['3', '6', '12', '18', '30', '36', '4.8', '60', '4.2', '9', '15', '24', '45', '48', '54', '72'],
    J: [20, 40, 10, 50, 15, 45, 30, 5, 25, 35, 55, 12, 24, 36, 48, 6, 18, 42, 54, 4, 8, 16]      // 20分＝1/3時間（速さの問題でよく使う）
  };
  G.unit_time = function (r, lvl) {
    var k = lvl === 0 ? wpk(r, ['A', 'C', 'E', 'J'], [1.2, 1.2, 1, 0.6]) : wpk(r, ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'], [2, 1.2, 1.2, 0.8, 1, 1.5, 1.5, 1, 1, 2]), v, h, q;
    switch (k) {
      case 'A': v = pk(r, UT.A); return [v + '時間=' + BOX + '分', hInt(qmul(qnum(v), Q(60)))];
      // 「12分＝□時間」は 0.2 とも 1/5 とも答えられるので、かならず答え方を指定する
      case 'B': v = pk(r, UT.B); return [v + '分=' + BOX + '時間' + (v % 60 ? '|小数で' : ''), ds(v, 60)];
      case 'C': h = ri(r, 1, 3); v = ri(r, 1, 11) * 5; return [h + '時間' + v + '分=' + BOX + '分', String(h * 60 + v)];
      case 'D': v = pk(r, UT.D); return [v + '秒=' + BOX + '分' + (v % 60 ? '|小数で' : ''), ds(v, 60)];
      // やさしい型は、速さの問題でいちばんよく使う 20分・40分・10分・50分・15分・45分・30分 だけ
      case 'J': v = pk(r, lvl === 0 ? UT.J.slice(0, 7) : UT.J); q = Q(v, 60); return [v + (lvl === 0 || chance(r, 0.8) ? '分=' + BOX + '時間' : '秒=' + BOX + '分') + '|分数で', q.n + '/' + q.d];
      case 'E': v = pk(r, UT.E); return [v + '分=' + BOX + '秒', hInt(qmul(qnum(v), Q(60)))];
      case 'F': v = pk(r, UT.F); return ['時速' + v + 'km=秒速' + BOX + 'm', hInt(qdiv(qnum(v), Q(36, 10)))];
      case 'G': v = pk(r, UT.G); return ['秒速' + v + 'm=時速' + BOX + 'km', hInt(qmul(qnum(v), Q(36, 10)))];
      case 'H': v = pk(r, UT.H); return ['分速' + v + 'm=時速' + BOX + 'km', ds(v * 6, 100)];
      default: v = pk(r, UT.I); return ['時速' + v + 'km=分速' + BOX + 'm', hInt(qdiv(qmul(qnum(v), Q(1000)), Q(60)))];
    }
  };
  var UM = [['km', 'm', 3], ['m', 'km', -3], ['m', 'cm', 2], ['cm', 'm', -2], ['cm', 'mm', 1], ['mm', 'cm', -1],
    ['kg', 'g', 3], ['g', 'kg', -3], ['t', 'kg', 3], ['kg', 't', -3],
    ['L', 'dL', 1], ['dL', 'L', -1], ['L', 'mL', 3], ['mL', 'L', -3], ['dL', 'mL', 2], ['mL', 'dL', -2]];
  var UMANT = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 15, 18, 24, 25, 35, 45, 75, 105, 125, 205, 250];
  G.unit_metric = function (r) {
    for (;;) {
      var u = pk(r, UM), m = pk(r, UMANT), e = ri(r, -3, 3);
      var v = e >= 0 ? Q(m * pow10(e), 1) : Q(m, pow10(-e)), res = u[2] >= 0 ? qmul(v, Q(pow10(u[2]))) : qdiv(v, Q(pow10(-u[2])));
      var vs = decStr(v), rs = decStr(res), vf = v.n / v.d, rf = res.n / res.d;
      if (!vs || !rs || dp(vs) > 2 || dp(rs) > 3 || vs.length > 5 || rs.length > 6) continue;
      if (vf < 0.01 || vf > 9000 || rf < 0.001 || rf > 90000) continue;
      if (u[2] > 0 ? vf > 60 : rf > 60) continue;           // 大きい単位の側は小さめの数に
      return [vs + u[0] + '=' + BOX + u[1], rs];
    }
  };
  G.gcd_lcm = function (r, lvl) {
    for (;;) {
      var g = ri(r, 2, 12), p = ri(r, 1, 6), q = ri(r, p + 1, 7), a, b;
      if (gcd(p, q) !== 1) continue;
      if (p === 1 && !chance(r, 0.25)) continue;              // 6と18 のように片方が倍数の組は少なめ
      a = g * p; b = g * q;
      if (b > 72) continue;
      if (chance(r, 0.5)) return [a + 'と' + b + 'の最大公約数', String(g)];
      if (lvl !== 0 && chance(r, 0.15)) { a = ri(r, 2, 8); b = ri(r, a + 1, 9); if (gcd(a, b) !== 1) continue; return [a + 'と' + b + 'の最小公倍数', String(a * b)]; }
      if (g * p * q > 150) continue;
      return [a + 'と' + b + 'の最小公倍数', String(g * p * q)];
    }
  };
  G.ratio = function (r, lvl) {
    for (;;) {
      var p = ri(r, 1, 9), q = ri(r, 1, 9), t = r(), m, n, k, v, i, s;
      if (p === q || gcd(p, q) !== 1) continue;
      if (lvl === 2 && t < 0.15) {                            // 0.6:1.5=2:□（小数の比をかんたんに）
        k = pk(r, [2, 3, 4, 5, 6, 8, 12, 15]);
        if (p * k % 10 === 0 && q * k % 10 === 0) continue;
        if (p * k >= 100 || q * k >= 100) continue;
        i = ri(r, 2, 3);
        s = [ds(p * k, 10), ds(q * k, 10), i === 2 ? BOX : String(p), i === 3 ? BOX : String(q)];
        return [s[0] + ':' + s[1] + '=' + s[2] + ':' + s[3], String(i === 2 ? p : q)];
      }
      if (lvl === 0 || t < 0.55) { m = 1; n = ri(r, 2, lvl === 0 ? 9 : 12); }                  // 12:18=2:□ / 2:3=□:18（1手）
      else if (lvl === 1 || t < 0.8) { m = ri(r, 2, 5); n = m * ri(r, 2, 4); }                 // 6:9=□:27（何倍かを見つける）
      else { m = pk(r, [2, 3, 4, 6]); n = pk(r, [3, 5, 6, 9, 10, 15]); if (n % m === 0 || m % n === 0) continue; }   // 6:8=9:□（かんたんにしてから）
      if (chance(r, 0.5)) { k = m; m = n; n = k; }
      v = [p * m, q * m, p * n, q * n]; i = ri(r, 0, 3);
      if (Math.max(v[0], v[1], v[2], v[3]) > 120) continue;
      s = v.map(function (x, j) { return j === i ? BOX : String(x); });
      return [s[0] + ':' + s[1] + '=' + s[2] + ':' + s[3], String(v[i])];
    }
  };

  // ============================================================ 状態

  function normGrade(g) { return g >= 4 ? 5 : 2; }
  function newRec() { return { u: 0, n: 0, acc: 0, ms: 0, c: 0, recent: [], stars: 0, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0, b0: 0 }; }
  function rec(st, id) { return st.skills[id] || (st.skills[id] = newRec()); }
  function unlock(st, id) { var s = rec(st, id); if (!s.u) { s.u = 1; return true; } return false; }
  function srand(st) { st.rs = (Math.imul(st.rs | 0, 1103515245) + 12345) & 0x7fffffff; return st.rs / 0x80000000; }

  function create(grade, opts) {
    grade = normGrade(grade);
    var r = opts && opts.rng ? opts.rng() : Math.random();
    var st = {
      v: 1, grade: grade, seq: 0, sess: 0, sq0: -1, lastT: 0, ended: 1,
      rs: Math.floor(r * 0x7fffffff) | 1, keyMs: grade >= 5 ? 320 : 480, sc: 0.9, sr: 0.35, pc: 1,
      skills: {}, facts: {}, srs: [], ml: {}, cl: [], dr: {},
      recent: [], out: [], un: [], hist: [], ls: [], lr: '', run: null, ch: null,
      days: {}, tot: { n: 0, ok: 0, days: 0 }, td: null, pl: null, placed: {}, ahead: 0
    };
    startPlacement(st);
    return st;
  }

  // 古い状態・欠けた状態・こわれた状態を、遊べる状態に直す。学年がちがっていたら切り替える。
  // 保存データは人が手でさわれる（バックアップの読み込み）ので、型のちがう値がまざっていても止まらないようにする
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function isStr(x) { return typeof x === 'string'; }
  function numOr(x, def, lo, hi) { return isNum(x) ? (lo === undefined ? x : clamp(x, lo, hi)) : def; }
  function migrate(st, grade) {
    if (!isObj(st) || !isObj(st.skills)) return create(grade);
    if (st.grade !== 2 && st.grade !== 5) st.grade = normGrade(+st.grade === 2 || +st.grade === 5 ? +st.grade : grade);
    var fresh = create(st.grade), k, id, r, n = newRec(), i, seen = {}, f;
    for (k in fresh) if (st[k] === undefined || st[k] === null && fresh[k] !== null) { if (k !== 'pl') st[k] = fresh[k]; }
    if (st.pl === undefined) st.pl = isObj(st.placed) && st.placed[st.grade] ? null : fresh.pl;
    // ---- 数・文字
    st.v = 1;
    st.seq = Math.max(0, Math.floor(numOr(st.seq, 0))); st.sess = Math.max(0, Math.floor(numOr(st.sess, 0)));
    st.sq0 = numOr(st.sq0, -1); st.lastT = numOr(st.lastT, 0); st.ended = st.ended ? 1 : 0; st.ahead = st.ahead ? 1 : 0;
    st.rs = Math.floor(numOr(st.rs, 12345)) & 0x7fffffff;
    st.keyMs = isNum(st.keyMs) && st.keyMs >= 100 && st.keyMs <= 1500 ? st.keyMs : (st.grade >= 5 ? 320 : 480);
    st.sc = numOr(st.sc, 0.9, 0.8, 1); st.sr = numOr(st.sr, 0.35, 0, 1); st.pc = numOr(st.pc, 1, 0.3, 5);
    if (st.rvc !== undefined) st.rvc = numOr(st.rvc, 0);
    if (st.rvq !== undefined) st.rvq = numOr(st.rvq, 0);
    if (!isStr(st.lr)) st.lr = '';
    // ---- 配列・オブジェクト
    ['srs', 'cl', 'recent', 'out', 'un', 'hist', 'ls'].forEach(function (a) { if (!Array.isArray(st[a])) st[a] = []; });
    st.un = st.un.filter(function (u) { return isObj(u) && isStr(u.k) && isStr(u.s) && isNum(u.ar) && isNum(u.aq); }).slice(-OUT_MAX);
    ['facts', 'ml', 'dr', 'days', 'placed'].forEach(function (o) { if (!isObj(st[o])) st[o] = {}; });
    st.recent = st.recent.filter(isStr); st.out = st.out.filter(isStr).slice(-OUT_MAX); st.ls = st.ls.filter(isStr).slice(-LS_MAX);
    st.hist = st.hist.filter(function (h) { return Array.isArray(h) && isNum(h[0]) && isNum(h[1]); });
    st.cl = st.cl.filter(function (c) { return Array.isArray(c) && isStr(c[0]); }).map(function (c) { return [c[0], isStr(c[1]) ? c[1] : c[0], isStr(c[2]) ? c[2] : '']; });
    if (!isObj(st.run) || !isStr(st.run.id) || !isNum(st.run.n)) st.run = null;
    if (!isObj(st.ch) || !isStr(st.ch.v) || !isStr(st.ch.ops) || !isStr(st.ch.f) || !isStr(st.ch.lo)) st.ch = null;
    if (!isObj(st.td) || !isNum(st.td.d) || !Array.isArray(st.td.up)) st.td = null;
    if (st.yo !== undefined && !isObj(st.yo)) delete st.yo;
    for (k in st.yo) if (!isNum(st.yo[k])) delete st.yo[k];
    if (st.ln !== undefined) st.ln = numOr(st.ln, 0, 0, 1e9);
    if (st.ud !== undefined && !(Array.isArray(st.ud) && isNum(st.ud[0]) && isNum(st.ud[1]))) delete st.ud;
    if (st.sk !== undefined && !isObj(st.sk)) st.sk = {};
    st.mr = numOr(st.mr, 0, 0, 9); if (st.hv !== undefined) st.hv = numOr(st.hv, 0, 0, 1e9); if (st.hl !== undefined) st.hl = numOr(st.hl, 0, 0, 99); if (st.gs !== undefined) st.gs = numOr(st.gs, 0, 0, 1e9); st.bq = numOr(st.bq, 0, 0, 9); st.uq = numOr(st.uq, 0, 0, 1e9); st.a0q = numOr(st.a0q, 0, 0, 1e9); st.a0r = numOr(st.a0r, 0.2, 0, 1); st.pn = numOr(st.pn, 0, 0, 999);
    if (st.plSaved !== undefined && !isObj(st.plSaved)) delete st.plSaved;
    if (!isObj(st.tot)) st.tot = { n: 0, ok: 0, days: 0 };
    st.tot.n = Math.max(0, numOr(st.tot.n, 0)); st.tot.ok = Math.max(0, numOr(st.tot.ok, 0)); st.tot.days = Math.max(0, numOr(st.tot.days, 0));
    for (k in st.days) {
      r = st.days[k];
      if (!/^\d{4}-\d\d-\d\d$/.test(k) || !Array.isArray(r)) { delete st.days[k]; continue; }
      for (i = 0; i < Math.max(6, Math.min(8, r.length)); i++) r[i] = Math.max(0, numOr(r[i], 0));
    }
    for (k in st.facts) {
      f = st.facts[k];
      if (!Array.isArray(f)) { delete st.facts[k]; continue; }
      for (i = 0; i < 4; i++) f[i] = Math.max(0, numOr(f[i], 0));
    }
    for (k in st.ml) if (!isNum(st.ml[k])) delete st.ml[k];
    for (k in st.dr) {
      r = st.dr[k];
      if (!isObj(r)) { delete st.dr[k]; continue; }
      r.best = Math.max(0, numOr(r.best, 0));
      r.h = (Array.isArray(r.h) ? r.h : []).filter(function (h) { return Array.isArray(h) && isStr(h[0]) && isNum(h[1]); }).map(function (h) { return [h[0], h[1], numOr(h[2], 0)]; });
    }
    // ---- スキルの記録
    for (id in st.skills) {
      r = st.skills[id];
      if (!DEF[id] || !isObj(r)) { delete st.skills[id]; continue; }
      for (k in n) { if (Array.isArray(n[k])) r[k] = (Array.isArray(r[k]) ? r[k] : []).filter(isNum).slice(-12); else r[k] = Math.max(0, numOr(r[k], n[k])); }
      r.acc = clamp(r.acc, 0, 1); r.u = r.u ? 1 : 0; r.pp = clamp(Math.floor(r.pp), 0, 2);
      ['dd', 'dm', 'dc', 'hb', 'nm'].forEach(function (x) { if (r[x] !== undefined && !isNum(r[x])) delete r[x]; });
      r.stars = clamp(Math.floor(r.stars), 0, 3);
      r.stars = calcStars(r, DEF[id].T);
      // 古い保存データ：baseMs（のびポイントのもと）が無いスキルは、いまの値から始める（ポイントは 0 から）
      if (r.b0 > BASE_MAX) r.b0 = 0;                        // こわれた値（とても大きい数）は無いものとして、下で入れ直す
      r.b0 = Math.round(r.b0);
      if (!r.b0 && r.c >= 5 && r.ms > 0 && st.tot.n >= BASE_AFTER) r.b0 = Math.min(BASE_MAX, Math.max(1, Math.round(r.ms)));
    }
    // ---- 復習の項目：形のおかしいもの・問題を作り直せないもの・同じ key の重なりは捨てる
    st.srs = st.srs.filter(function (it) {
      if (!isObj(it) || !isStr(it.k) || !DEF[it.s] || seen[it.k]) return false;
      it.b = clamp(Math.floor(numOr(it.b, 0)), 0, 5); it.m = Math.max(1, numOr(it.m, 1));
      ['t', 'q', 'ss', 'd', 'rb', 'sl', 'fc', 'fs', 'g', 'ok', 'e', 'tl'].forEach(function (x) { if (it[x] !== undefined && !isNum(it[x])) delete it[x]; });
      if (it.ok && it.b < 2) delete it.ok;                    // 見守り中（卒業ずみ）なのに箱が低い＝こわれた値。ふつうの復習にもどす
      if (it.a != null && !isStr(it.a)) it.a = String(it.a);
      if (it.lt) it.lt = 1; else delete it.lt;
      try { if (!fromItem(it).answer.keys.length) return false; } catch (e) { return false; }
      seen[it.k] = 1;
      return true;
    });
    // ---- 腕だめしの途中経過
    if (st.pl && (!isObj(st.pl) || !isObj(st.pl.res))) st.pl = null;
    if (st.pl && !isObj(st.pl.p)) st.pl.p = {};
    // 前の版の腕だめしの途中：もう通った関門が、いまの版で いっしょに開くことになったスキルを開いておく（わり算は、九九の関門で開く）
    if (st.pl) PROBES[st.grade].forEach(function (pr) {
      if (st.pl.res[pr.id] >= 1) (pr.cov || []).forEach(function (id) { var c = rec(st, id); if (!c.u) { c.u = 1; if (c.n < 3) c.pp = st.pl.res[pr.id]; } });
    });
    if (grade != null && normGrade(grade) !== st.grade) setGrade(st, grade);
    else if (st.pl) settlePlacement(st, Date.now()); else if (!st.placed[st.grade] && !anyUnlocked(st)) startPlacement(st);
    trim(st);
    return st;
  }
  function anyUnlocked(st) { var tr = TRACK[st.grade], i; for (i = 0; i < tr.length; i++) if (st.skills[tr[i].id] && st.skills[tr[i].id].u) return true; return false; }

  // おためし用：学年（系統）を切り替える。記録は残し、新しい系統でまだ腕だめしをしていなければやり直す
  function setGrade(st, grade) {
    grade = normGrade(grade);
    if (st.grade === grade) return st;
    if (!st.placed) st.placed = {};
    if (st.pl) st.plSaved = st.plSaved || {};
    if (st.pl) st.plSaved[st.grade] = st.pl;
    st.grade = grade; st.run = null; st.ch = null; st.hist = []; st.ls = [];
    if (st.placed[grade]) st.pl = null;
    else if (st.plSaved && st.plSaved[grade]) { st.pl = st.plSaved[grade]; delete st.plSaved[grade]; }
    else startPlacement(st);
    return st;
  }

  // ---- 日付・セッション
  function nowOf(x) { return typeof x === 'number' && isFinite(x) ? x : Date.now(); }      // now が無い・数でないときは今の時刻
  function dayIndex(now) { var d = new Date(now - DAY_SHIFT); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY); }
  function dayStart(now) { var d = new Date(now - DAY_SHIFT); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() + DAY_SHIFT; }
  function dayStr(now) {
    var d = new Date(now - DAY_SHIFT), m = d.getMonth() + 1, x = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (x < 10 ? '0' : '') + x;
  }
  // 時計がずれたとき（iPad の日付を進めて遊んだあと元にもどした、など）に、未来の時刻のまま止まっている記録を今に合わせる。
  // これをしないと、その間に予定された復習が「何年も先」のまま出てこなくなる
  // 直すのは「いまから予定し直した日より30日以上先」の期限だけ。日付を1日進めてもどす程度のずれや、
  // 逆に時計が一時的に過去になっているだけのときに、復習を前倒しで山にしないため。日別の記録は消さない（summary が先の日付をかくす）
  function fixClock(st, now) {
    var i, it, lim;
    if (!(st.lastT <= now + 6 * 3600000)) st.lastT = now;
    for (i = 0; i < st.srs.length; i++) {
      it = st.srs[i];
      if (it.t > now + DAY) it.t = now;
      if (it.b >= 2) { lim = dayStart(now) + GAP[it.b] * DAY; if (!(it.d <= lim + 30 * DAY)) it.d = lim; }
    }
  }
  function startSession(st, now) {
    now = nowOf(now);
    fixClock(st, now);
    if (st.sq0 !== st.seq || st.sess === 0 || st.ended) { st.sess++; st.sq0 = st.seq; }
    st.ended = 0; st.lastT = now; st.out = []; st.un = []; st.run = null; st.lr = ''; st.rvc = 0; st.sk = {}; st.mr = 0; st.bq = 0;
    if (st.hv) st.hv = 0;                                  // ひと休みしたあとは、重い問題の間あけも はじめから
    if (st.hl) st.hl = 0;
    // 「軽い」項目（1回ミスしただけ）は、1度もどってくるまで持ちこす。長く遊ばなかったとき・多すぎるときだけ流す
    st.srs = st.srs.filter(function (it) { return !(it.lt && it.t && now - it.t > LIGHT_DAYS * DAY); });
    var lts = st.srs.filter(function (it) { return it.lt; });
    if (lts.length > LIGHT_MAX) {                          // 新しい順に LIGHT_MAX こまで
      lts.sort(function (a, b) { return (b.t || 0) - (a.t || 0); }); lts = lts.slice(LIGHT_MAX);
      st.srs = st.srs.filter(function (it) { return lts.indexOf(it) < 0; });
    }
    return st;
  }
  function endSession(st, now) { st.ended = 1; st.lastT = nowOf(now); st.out = []; st.un = []; st.run = null; st.rvc = 0; return st; }
  function touch(st, now) {
    // 30分あいた／時計が大きく巻き戻った（6時間以上）ら、新しいセッションとして始める
    if (st.ended || !st.lastT || now - st.lastT > 30 * 60000 || st.lastT - now > 6 * 3600000) startSession(st, now);
    st.lastT = now;
  }

  // ============================================================ 習熟度と層

  function calcStars(s, T) {
    var had = s.stars || 0, st = 0;
    if (s.n >= 5 && s.acc >= (had >= 1 ? 0.75 : 0.85)) {
      st = 1;
      if (s.c >= 5 && s.ms <= T * (had >= 2 ? 1.1 : 1)) {
        st = 2;
        if (s.c >= 8 && s.ms <= T * (had >= 3 ? 0.77 : 0.7)) st = 3;
      }
    }
    return st;
  }
  // 層わけに使う「いまの実力」。記録が少ないうちは腕だめしの結果で代用する
  function eff(s, T) {
    if (!s) return 0;
    if (s.n >= 5) return s.stars;
    if (s.pp) return s.pp;
    // 新しいスキルでも、3問つづけて正解し、しかも遅くなければ「できる」とみなして先へ進める
    if (s.n >= 3 && s.acc >= 0.999 && s.c >= 3) return s.ms <= T ? 2 : s.ms <= 1.5 * T ? 1 : 0;
    return 0;
  }
  function pools(st) {
    var tr = TRACK[st.grade], P = { E: [], A1: [], A0: [], locked: [], hardOnly: [] }, i, d, s, e;
    for (i = 0; i < tr.length; i++) {
      d = tr[i]; s = st.skills[d.id];
      if (d.hardOnly) { P.hardOnly.push(d); continue; }
      if (!s || !s.u) { P.locked.push(d); continue; }
      e = eff(s, d.T);
      (e >= 2 ? P.E : e === 1 ? P.A1 : P.A0).push(d);
    }
    return P;
  }
  // 小3の先取りは、小2の内容がほぼ正確（★1以上が 85%）で、その3割が速く（★2）なってから。
  // 腕だめしの見立てではなく実際の記録（5問以上）で数える
  function gateOk(st, d) {
    if (d.group !== 'g2_ahead') return true;
    if (st.ahead) return true;
    var tr = TRACK[2], n = 0, ok1 = 0, ok2 = 0, i, r;
    for (i = 0; i < tr.length; i++) {
      if (tr[i].group === 'g2_ahead') continue;
      n++; r = st.skills[tr[i].id];
      if (r && r.n >= 5 && r.stars >= 1) ok1++;
      if (r && r.n >= 5 && r.stars >= 2) ok2++;
    }
    if (ok1 >= n * 0.85 && ok2 >= n * 0.3) { st.ahead = 1; return true; }
    return false;
  }
  var HARD_REQ = { mul_2d2d: 'mul_teens' };

  // 直近の調子（easy 層を除く直近12問）。−1=つまずき気味 / 0 / +1=余裕
  function mood(st) {
    var h = st.hist, n = h.length, i, ok = 0, r = 0, rc = 0;
    if (n >= 2 && !h[n - 1][0] && !h[n - 2][0]) return -1;           // 2問つづけてミス → すぐやさしく
    if (n < 8) return 0;
    for (i = 0; i < n; i++) { ok += h[i][0]; if (h[i][0] && h[i][1]) { r += h[i][1]; rc++; } }
    if (ok / n < 0.75) return -1;
    if (ok / n > 0.95 && rc && r / rc <= 100) return 1;
    return 0;
  }

  // 新しいスキルを開く。「まだ正確でない（★0）」スキルが3つ前後になるように保つ。
  // 1日に開くのは3つまで（新しいものが毎日少しずつ出てくるように）。習っていない先取りは1つずつ
  function fillWindow(st, now, max, free) {
    var out = [], P, load, W, i, nx, m = mood(st), di = dayIndex(now || 0), ahead;
    if (st.pl) return out;
    if (dueCount(st, now, true) > 12) return out;                     // 復習がたまっている日は、新しいものを開かない
    if (!st.ud || st.ud[0] !== di) st.ud = [di, 0];
    for (;;) {
      if (!free && st.ud[1] >= 3) break;
      P = pools(st); load = 0; ahead = 0;
      for (i = 0; i < P.A0.length; i++) {
        // 長くつまずいているスキルは、枠をほとんどふさがない（1つの苦手で、ほかの新しい内容まで止めない）
        if (LANE[P.A0[i].id]) { if (P.A0[i].group === 'g2_ahead') ahead++; continue; }      // 横道は、別の枠（openLane）で数を見ている
        load += struggling(st, P.A0[i]) && st.skills[P.A0[i].id].n >= 20 ? 0.25 : st.skills[P.A0[i].id].n >= 40 ? 0.5 : 1;
        if (P.A0[i].group === 'g2_ahead') ahead++;
      }
      W = 3 + (m > 0 ? 1 : 0) - (m < 0 ? 1 : 0);
      // きょうまだ何も開いていなければ、枠を1つ広げる。core をあまり呼ばないゲームや、1日20問だけの遊び方でも、
      // 調子が悪くないかぎり「毎日1つは新しいもの」が出てくるように（伸ばし中が6つになったら止める）
      if (!free && st.ud[1] === 0 && m >= 0 && P.A0.length < 6 && st.seq - (st.uq || 0) >= 15) W += 1;
      if (load >= W) break;
      // この子の速さだと 16.5秒をこえそうなスキルは、まだ開かない（助けの上限 17秒に当たって、自力で解く前に答えの1けた目が光ってしまう）。
      // 先に、もっと短く解けるスキルを開く。いま開いているスキルが速くなれば（pc が下がれば）開く
      nx = null;
      for (i = 0; i < P.locked.length; i++) if (!laneOpen(st, P.locked[i].id) && gateOk(st, P.locked[i]) && newMs(st, P.locked[i]) <= 16500) { nx = P.locked[i]; break; }
      if (!nx || (nx.group === 'g2_ahead' && ahead)) break;
      // 15秒をこえそうなスキルは、いちどに1つだけ、1日1つまで
      if (newMs(st, nx) > 15000 && (P.A0.length >= 1 || (!free && st.ud[1] >= 1))) break;
      unlock(st, nx.id); out.push(nx.id); st.uq = st.seq;
      if (!free) st.ud[1]++;
      if (out.length >= (max || 1)) break;
    }
    return out;
  }

  // ---- 横道（LANES）：土台ができた子に、腕だめしや「教わる順」を待たずに1つずつ開く
  // 土台ができているか：どれも開いていて2問以上解き、あわせて total 問以上・正答率 acc 以上（小2の先取りは 85%、小5の入り口は 75%）で、6割を切るものが無い。
  // 1つずつ「★1以上」で見ると、だんごとに 4〜5 問しか解いていないうちは、1回のミスで 80% になり、九九のできる子でも なかなか開かない
  function solid(st, ids, total, acc) {
    var n = 0, ok = 0, i, s;
    for (i = 0; i < ids.length; i++) {
      s = st.skills[ids[i]];
      if (!s || !s.u || s.n < 2 || s.acc < 0.6) return false;
      n += Math.min(s.n, 12); ok += Math.min(s.n, 12) * s.acc;
    }
    return n >= total && ok >= n * acc;
  }
  // 小2：九九が固まったか（6〜9のだんが あわせて 10 問以上・正答率 85% 以上。3年生のわり算が開く線と同じ）
  function kukuSolid(st) { return st.grade < 5 && solid(st, LANES[2][0].req, 10, 0.85); }
  // 横道のほうで開く番を待っているスキルか（ふつうの「教わる順」では開かない。土台ができていない間は、教わる順で開く）
  function laneOpen(st, id) { return st.grade >= 5 && !!LANE[id] && solid(st, LANES[5][0].req, 2, 0.75); }
  // 小5：開いたのにまだ会っていない横道のスキルは2つまで・7割もできないものが3つになったら休む・6問に1つまで（1回のプレイで 2〜4 種類ずつ、はじめの1週間に出そろう）
  // 小2：習っていない先取りなので、★0 は1つだけ。15問に1つまで
  function openLane(st, now) {
    var g5 = st.grade >= 5, list = LANES[st.grade], i, x, s, fresh = 0, weak = 0, nx = null;
    if (st.seq - (st.ln || 0) < (g5 ? 6 : 15) && st.ln) return [];
    if ((st.mr | 0) > 0 || mood(st) < 0) return [];                    // まちがえた直後・調子の悪いときには、新しいものを出さない
    for (i = 0; i < list.length; i++) {
      x = list[i]; s = st.skills[x.id];
      if (s && s.u) { if (s.n < 1) fresh++; if (g5 ? s.n >= 2 && s.acc < 0.7 : eff(s, DEF[x.id].T) < 1) weak++; continue; }
      if (!nx && solid(st, x.req, g5 ? 2 : 10, g5 ? 0.75 : 0.85) && (!x.after || eff(st.skills[x.after], DEF[x.after].T) >= 1)) nx = x;
    }
    if (!nx || fresh >= (g5 ? 2 : 1) || weak >= (g5 ? 3 : 1)) return [];
    if (dueCount(st, now, true) > 12) return [];
    s = rec(st, nx.id); s.u = 1; st.ln = st.seq;
    if (g5 && s.n < 3) s.pp = Math.max(s.pp, 1);
    return [nx.id];
  }

  // 小2の先取りは ★0 で開くので、腕だめし中は関門に、そのあとは「教わる順の早い ★0」に、うもれて出てこない。
  // しばらく会っていない先取りがあれば、core の1問（一騎打ちなら、その3問）にする。小5は、開いたのにまだ1度も会っていない入り口だけ（はじめは時間の圧のない所で）。会う間は、はじめの3問は近く、だんだん遠く（毎回の一騎打ちが わり算にならないように）
  var LANE_N = 10;
  // まだ習っていない先取り（★0）か：時間の圧がある層（easy）には、★0 をまぜる場面でも出さない
  // 先取りに はじめて会う数問（6問まで）は、小さい数から：12÷3・20×4 のように、答えと かける数・わる数が 5 まで（÷1 と 4÷4 は あとから）。
  // はじめての わり算が 56÷8 や 7÷1、はじめての何十×1けたが 90×7 だと、しくみが分かる前に つまずく
  var LANE_FIRST = 6;
  function firstAhead(st, d) { var s = st && st.skills[d.id]; return !!s && st.grade < 5 && !!LANE[d.id] && s.n < LANE_FIRST; }
  function gentle(key) {
    var m = /^(\d+)(\D)(\d+)$/.exec(key), a, b;
    if (!m) return false;
    a = +m[1]; b = +m[3];
    return m[2] === D ? b > 1 && b <= 5 && a !== b && a / b <= 5 : Math.max(a, b) <= 50 && Math.min(a, b) <= 5;
  }
  function newAhead(st, d) { return st.grade < 5 && !!LANE[d.id] && eff(st.skills[d.id], d.T) < 1; }
  function laneTurn(st, rng, maxKeys) {
    if ((st.mr | 0) > 0) return null;
    for (var i = 0, g5 = st.grade >= 5, list = LANES[st.grade], d, s, gap; i < list.length; i++) {
      d = DEF[list[i].id]; s = st.skills[d.id];
      if (!s || !s.u || d.kmin > maxKeys) continue;
      if (g5 ? s.n >= 1 : s.n >= LANE_N || (s.n >= 5 && eff(s, d.T) >= 1)) continue;      // 小2：10問まで。できるようになったら easy・連鎖に、まだなら ふつうの ★0 に まかせる
      gap = st.seq - Math.max(s.lq || 0, (st.ln || 0) - 5);
      if (gap >= (g5 ? 14 : s.n < 3 ? 6 : 15) && rng() < 0.6) return d;
    }
    return null;
  }

  // ---- 腕だめし
  var PL_MAX = { 2: 160, 5: 110 };
  function startPlacement(st) { st.pl = { res: {}, p: {} }; settlePlacement(st, 0); }
  // fresh … まだ1問も見ていない関門だけ（一騎打ちの1問目用。途中の関門から始めると、1問で通ってしまい、残りの2問が余分になる）
  function probeFor(st, lightOnly, lim, fresh) {
    var pl = st.pl, list, i, j, pr, ok, pend, x, light = null, lightMs = 0;
    if (!pl) return null;
    list = PROBES[st.grade];
    for (i = 0; i < list.length; i++) {
      pr = list[i];
      if (pl.res[pr.id] !== undefined) continue;
      ok = true; pend = false;
      for (j = 0; pr.req && j < pr.req.length; j++) {
        x = pl.res[pr.req[j]];
        if (x === undefined) pend = true; else if (x < 1) ok = false;
      }
      if (!ok) { pl.res[pr.id] = -1; continue; }                      // 前提でつまずいた → 出さない
      if (pend) continue;
      // ゆっくりな子：この子の速さだと助けの上限（17秒）に当たる長い型は、腕だめしでも出さない（あとで速くなってから開く）
      // 小5で、その子が 12 秒をこえそうな関門（分数・逆算）も、腕だめしでは見送る：受験の計算は横道の「入り口」で会えるので、重い関門のために腕だめしを長引かせない
      if ((st.pn | 0) >= 4 && newMs(st, DEF[pr.id]) > ((st.pn | 0) >= 8 && st.grade >= 5 && slowPace(st) ? longMs(st) : 16500)) { pl.res[pr.id] = -1; continue; }
      if (lim && newMs(st, DEF[pr.id]) > lim) continue;               // 重い問題の直後：重い関門はとばして、軽い関門を先に
      if (fresh && pl.p[pr.id]) continue;
      if (lightOnly && !DEF[pr.id].light) continue;         // 時間の圧がある層（easy）では、すぐ解ける型の腕だめしだけ（重い関門はとばして、つぎの軽い関門を先に）
      // 目安より遅い（または、まだ速さが分からない）小5の、いちばん はじめの回（26 問まで）：関門は軽いものから（3.14 → 小数のひき算）。8.5 秒をこえそうな関門は2回目からに回す。
      // 順番どおりだと、はじめての合戦の一騎打ちが「小数×小数」か「計算の順序」の 13 秒の計算 3 連続になり、12 秒こえが1合戦に 2.4 回あった
      if (st.grade >= 5 && st.seq < 26 && ((st.pn | 0) < 6 || paceOf(st) >= 1.15) && !pl.p[pr.id]) {
        x = newMs(st, DEF[pr.id]);
        if (x <= 8500 && (!light || x < lightMs)) { light = pr; lightMs = x; }
        continue;
      }
      return light || pr;
    }
    return light;
  }
  function settlePlacement(st, now) {
    if (!st.pl) return [];
    probeFor(st, false);
    var list = PROBES[st.grade], i;
    for (i = 0; i < list.length; i++) if (st.pl.res[list[i].id] === undefined) return [];
    for (i = 0; i < list.length; i++) {                               // 途中まで見て見送った関門（−1）は、開けたままにしない（あとで教わる順に開く）
      var r0 = st.skills[list[i].id];
      if (st.pl.res[list[i].id] === -1 && r0 && r0.u && r0.n < 5 && eff(r0, DEF[list[i].id].T) < 1) r0.u = 0;
    }
    st.pl = null; st.placed[st.grade] = 1;
    return fillWindow(st, now, 3, true);
  }
  function probeReport(st, d, clean, think, now, timeUp) {
    var pl = st.pl, list = PROBES[st.grade], pr = null, i, j, g, s, c;
    for (i = 0; i < list.length; i++) if (list[i].id === d.id) pr = list[i];
    if (!pr || pl.res[pr.id] !== undefined) return null;
    for (j = 0; pr.req && j < pr.req.length; j++) if (!(pl.res[pr.req[j]] >= 1)) return null;
    g = pl.p[d.id] || (pl.p[d.id] = [0, 0, 0]);
    // 合否は正確さだけで決める。遅くても合っていれば「正確だがまだ遅い（★1）」として開く。
    // 遅さで不合格にすると、はじめての画面でキーをさがしていた数問のせいで最初の関門を落とし、
    // できる子が何日も「10までのたし算」から出られなくなる（先のスキルは前提つきなので、まとめて閉じてしまう）
    g[3] = (g[3] || 0) + 1;
    if (timeUp) {                    // まちがえていないのに時間切れ：不合格（0）にせず「この子にはまだ長い」（−1）として見送る。目安どおりの子は2回目から
      g[4] = (g[4] || 0) + 1;
      if (newMs(st, d) <= longMs(st) && g[4] < 2) return null;
      pl.res[d.id] = -1; delete pl.p[d.id];
      return settlePlacement(st, now);
    }
    if (!clean) { g[1]++; g[0] = 0; g[2] = 0; }
    else { g[0]++; if (think != null && think <= d.T) g[2]++; }
    // 最初の関門だけは3回まちがえるまで待つ（ここを落とすと、前提つきの先のスキルがぜんぶ閉じる。最初の2〜3問のうっかりで決めない）
    // 2問つづけて合えば合格、2問（最初の関門は3問）まちがえたら不合格。同じスキルを出すのは5問まで（○×○×○ は「正確」として先へ）
    if (g[0] < 2 && g[1] < (pr === list[0] ? 3 : 2) && g[3] < 5) return null;
    var pass = g[0] >= 2 ? (g[2] >= 2 ? 2 : 1) : g[1] < (pr === list[0] ? 3 : 2) ? 1 : 0;
    pl.res[d.id] = pass; delete pl.p[d.id];
    s = rec(st, d.id); s.pp = pass;
    if (pass) {
      s.u = 1;
      for (j = 0; pr.cov && j < pr.cov.length; j++) {
        c = rec(st, pr.cov[j]); c.u = 1;
        if (c.n < 3) c.pp = pass;
      }
    } else {
      // 不合格：そのスキルも、いっしょに見るはずだったやさしいスキルも、ここでは開かない（あとで教わる順に、3つずつ開く）。
      // ぜんぶ ★0 で開くと、腕だめしでつまずいた子ほど「まだできないスキル」を10個以上いちどにかかえることになる
      s.u = 0;
      // 3つ不合格になったら、残りは調べない（できない問題を出しつづけて、最初のプレイで泣かせない）
      var fails = 0;
      for (i = 0; i < list.length; i++) if (pl.res[list[i].id] === 0) fails++;
      if (fails >= 3) for (i = 0; i < list.length; i++) if (pl.res[list[i].id] === undefined) pl.res[list[i].id] = -1;
    }
    return settlePlacement(st, now);
  }

  // ---- 層ごとの候補（スキルと重み）
  function estMs(st, d) { var s = st.skills[d.id]; return (s && s.c ? s.ms : d.T * 1.2) + st.keyMs * d.tk; }
  function accOf(st, d) { var s = st.skills[d.id]; return s && s.n >= 3 ? s.acc : (s && s.pp ? 0.95 : s && s.n ? s.acc : 0.8); }
  function ratioOf(st, d) { var s = st.skills[d.id]; return s && s.c ? s.ms / d.T : 1.3; }

  // 小5：同じ計算ばかりにしない。もう 18 問より多く解いた計算は、解いた数に反比例して選ばれにくくする（0.28 倍まで）。
  // 目安より遅い子は、九九・わり算・2けたの計算がいつまでも「正確だがまだ遅い」のままなので、これが無いと 8 回目でも問題の 6〜7 割がその4つになる。
  // 横道（受験の入り口）で、まだ 5 問も解いていないものは、少し多めに
  var SPREAD_N = 18, SPREAD_MIN = 0.28;
  function spread(st, d) {
    if (st.grade < 5) return 1;
    var s = st.skills[d.id], n = s ? s.n : 0;
    return n < 5 && LANE[d.id] ? 2 : n <= SPREAD_N ? 1 : Math.max(SPREAD_MIN, SPREAD_N / n);
  }

  // 小5：中学受験の本番で差がつく型（通分・分数の×÷・逆算・四則まじり・小数×小数・割合・比・くふう・速さと時間の単位）。
  // 腕だめしのあと、力がついてきた子ほど core・hard をこの型にまわす（examTurn）。ほうっておくと、2〜3週目の core は、あとから開いた整数の筆算
  // （3けた÷1けた・3けた×1けた・十いくつ×十いくつ）で埋まり、受験の型は 1 プレイ 4 問 → 2.6 問に へっていた。
  var EXAM = {}, EXAM_MIN = 0.1, EXAM_SLOW = 0.4, EXAM_UP = 0.35, EXAM_FULL = 8;
  ['frac_add_diff', 'frac_sub_diff', 'frac_mul', 'frac_div', 'inverse', 'mixed_ops', 'dec_mul', 'percent', 'ratio', 'trick_25', 'trick_dist', 'unit_time'].forEach(function (id) { EXAM[id] = 1; });
  // 力のものさし（0〜1）：この型のうち、もう 3 問以上解いて 7 割は合うものの数 ÷ 8
  function examPower(st) {
    var k = 0, id;
    if (st.grade < 5) return 0;
    for (id in EXAM) if (st.skills[id] && st.skills[id].u && st.skills[id].n >= 3 && st.skills[id].acc >= 0.7) k++;
    return Math.min(1, k / EXAM_FULL);
  }
  // この1問を受験の型にするなら、そのスキル（しばらく出ていない3つから1つ。もう速い ★2 からの型は、★1 までの型が1つも無くなったときだけ）。しないなら null。
  // 1回のプレイで 12 秒をこえた問題（st.hl）が出るたびに、選んでよい重さを下げる（重い問題だらけの回にしない）
  function examTurn(st, rng, maxKeys, lim) {
    if (st.grade < 5 || st.pl || mood(st) < 0 || (st.mr | 0) > 1 || rng() >= EXAM_MIN + (slowPace(st) ? EXAM_SLOW : 0) + EXAM_UP * examPower(st)) return null;
    var hl = st.hl | 0, top = hl > 1 ? 9500 : hl ? 11500 : slowPace(st) ? longMs(st) : 15000, a = [], id, d, all = true;
    for (id in EXAM) if (st.skills[id] && st.skills[id].u && eff(st.skills[id], DEF[id].T) < 2) all = false;
    for (id in EXAM) {
      d = DEF[id];
      if ((all || eff(st.skills[id], d.T) < 2) && st.skills[id] && st.skills[id].u && d.kmin <= maxKeys && expectMs(st, d) <= Math.min(top, lim) && !struggling(st, d) && !((st.sk && st.sk[id]) >= 3)) a.push(d);
    }
    a.sort(function (x, y) { return (st.skills[x.id].lq || 0) - (st.skills[y.id].lq || 0) || x.order - y.order; });
    return a.length ? a[Math.floor(rng() * Math.min(3, a.length))] : null;
  }
  // もう席をゆずってよい計算：同じ分母の分数は、はじめの2問が続けてできたら（1度まちがえた子は 4 問・85% で）、通分（かんたんな型も）が開いている子には
  // しばらく出さない（200 問に1度だけ、たしかめに もどる）。腕だめしで通分が通った子（見立て pp）には、はじめの2問も easy でだけ会わせる（一騎打ちの3問続きにしない）
  function passed(st, d, tier) {
    var s = st.skills[d.id];
    if (d.id !== 'frac_add_same' || !s || !['frac_easy', 'frac_add_diff'].some(function (id) { return st.skills[id] && st.skills[id].u; })) return false;
    if (s.n < 2 && s.pp >= 1) return tier !== 'easy';
    return (s.n >= 2 && s.acc > 0.99 || s.n >= 4 && s.acc >= 0.85) && st.seq - (s.lq || 0) < 200;
  }

  function candidates(st, P, tier, m) {
    var c = [], list, i, d, s, w;
    function add(d, w, lvl) { c.push({ d: d, w: w, lvl: lvl }); }
    function byEst(a, b) { return estMs(st, a) - estMs(st, b); }
    function sure() {
      list = P.E.filter(function (d) { return accOf(st, d) >= 0.9; }).sort(byEst).slice(0, 4);
      if (!list.length) list = P.E.slice().sort(byEst).slice(0, 3);
      if (!list.length) list = P.A1.filter(function (d) { return accOf(st, d) >= 0.9; }).sort(byEst).slice(0, 3);
      if (!list.length) list = P.A1.slice().sort(byEst).slice(0, 2);
      if (!list.length) list = [TRACK[st.grade][0]];
      list.forEach(function (d) { add(d, 1, -1); });
    }
    if (tier === 'sure') { sure(); return c; }
    if (tier === 'easy') {
      // 正確だがまだ遅い（★1）を 75%、もう流暢（★2以上）を 25%
      var a1 = P.A1, e = P.E, wa = [], tot = 0;
      for (i = 0; i < a1.length; i++) {
        w = (st.grade >= 5 ? spread(st, a1[i]) : i < 6 ? 1 : 0.35) * (0.5 + 0.5 * clamp((accOf(st, a1[i]) - 0.8) * 5, 0, 1));    // 小2は順番の早い6つに寄せる。小5は、まだ数の少ないもの
        w *= 1 + clamp(ratioOf(st, a1[i]) - 1.2, 0, 1) * 1.5;                              // 目安よりずっと遅いスキルは多めに（最大2.5倍）
        if (expectMs(st, a1[i]) > 12000) w *= 0.35;                                        // ただし 12秒をこえそうな型は「やさしい層」に向かない（core でみがく）
        wa.push(w); tot += w;
      }
      for (i = 0; i < a1.length; i++) add(a1[i], wa[i] / tot * (e.length ? 0.75 : 1), 0);
      wa = []; w = 0;
      for (i = 0; i < e.length; i++) { wa.push(spread(st, e[i])); w += wa[i]; }
      for (i = 0; i < e.length; i++) add(e[i], wa[i] / w * (a1.length ? 0.25 : 1), 0);
      if (!c.length) sure();
      // できるスキルが3つ以下のうちは、同じスキルばかりになる（1回のプレイの8割が「10までのたし算」）。
      // 伸ばし中のスキルのうち、早い順にやさしい型で足して4つにする
      var need = 4 - c.length;
      for (i = 0; i < P.A0.length && need > 0; i++) {
        d = P.A0[i];
        if (struggling(st, d) || newAhead(st, d) || c.some(function (x) { return x.d === d; })) continue;
        add(d, 0.25, 0); need--;
      }
      // いま伸ばしているスキル（★0）の出題が全体の 15% を切っている＝ゲームが core をほとんど頼まない（連鎖が中心のゲームB、1日20問だけ、など）。
      // そのままだと ★0 が何週間も育たず、新しいスキルも開かない。やさしい層にも、やさしい型で3割ほどまぜる（調子が悪いときはまぜない）
      if (!st.pl && m >= 0 && P.A0.length && starving(st)) {
        var tw = 0, k0 = 0;
        for (i = 0; i < c.length; i++) tw += c[i].w;
        // まだあまり解いていないものから2つ（開いたのに何日も1問も出ないスキルを作らない）
        list = P.A0.slice().sort(function (a, b) { return (st.skills[a.id].n - st.skills[b.id].n) || (a.order - b.order); });
        for (i = 0; i < list.length && k0 < 2; i++) {
          d = list[i];
          if (struggling(st, d) || newAhead(st, d) || expectMs(st, d) > 13000 || c.some(function (x) { return x.d === d; })) continue;
          add(d, tw * 0.27, 0); k0++;
        }
      }
      return c;
    }
    if (tier === 'core') {
      for (i = 0; i < P.A0.length; i++) {
        d = P.A0[i]; s = st.skills[d.id];
        w = s.n < 5 ? 1.2 : s.n >= 40 ? 0.6 : 1;
        if (m < 0) w *= 0.3 + accOf(st, d);
        // いちどに伸ばすのは、教わる順の早い4つまで（腕だめしの見立てが外れて ★0 が10個になった子に、ぜんぶを一度に出さない）
        if (LANE[d.id] && st.grade < 5 && !st.ahead) w *= 0.3;      // 小2の先取りは laneTurn が番をまわす。小2の内容（九九の7・8のだん など）の練習を へらさない
        else if (i >= 4 && !LANE[d.id]) w *= 0.15;
        if (struggling(st, d)) w *= 0.35;
        if (expectMs(st, d) > 15000) w *= 0.4;              // この子の速さだと助けの上限（17秒）に当たる型は、少しずつ
        // はじめたばかり・まだ不正確・この子には時間がかかりすぎる（13秒をこえそうな）スキルは、やさしい型で成功を重ねる
        add(d, w, s.n < 3 || s.acc < 0.75 || expectMs(st, d) > 13000 ? 0 : 1);
      }
      // ★0 のスキルだけだと正答率が下がりすぎる（6〜7割）ので、「正確だがまだ遅い」スキルをまぜて 8割台に保つ。
      // まぜる割合は ★0 の正答率しだい（65% なら半分、80% なら1割強）。★0 が少ないときは4つになるまで補う
      var n0 = c.length, w0 = 0, a0 = 0, fill = [], share;
      for (i = 0; i < n0; i++) { w0 += c[i].w; a0 += c[i].w * accOf(st, c[i].d); }
      share = n0 ? clamp((0.82 - a0 / w0) / (0.95 - a0 / w0), 0, 0.5) : 1;
      if (n0 && n0 < 4) share = Math.max(share, (4 - n0) * 0.7 / ((4 - n0) * 0.7 + w0));
      // 小5は、まだ数を解いていないもの（12問まで）を先に：正確さの順だけだと、九九や 2けたの計算の たまたまの1ミスが いつも先に来る
      list = P.A1.slice().sort(function (a, b) {
        return (st.grade >= 5 ? Math.min(12, st.skills[a.id].n) - Math.min(12, st.skills[b.id].n) : 0) || (accOf(st, a) - accOf(st, b)) || (ratioOf(st, b) - ratioOf(st, a));
      });
      for (i = 0; i < list.length && fill.length < 4; i++) fill.push({ d: list[i], lvl: 1 });
      list = P.E.slice().sort(function (a, b) { return ratioOf(st, b) - ratioOf(st, a); });       // ★2 のうち、まだ ★3 でない遅めのもの
      var lim = n0 || fill.length >= 4 ? 4 : 6;             // ★0 も ★1 も少ない仕上げの時期は、磨くスキルを6つに広げる
      for (i = 0; i < list.length && fill.length < lim; i++) fill.push({ d: list[i], lvl: 2, e: 1 });
      if (share > 0 && fill.length) {
        w = n0 ? w0 * share / (1 - share) / fill.length : 1;
        for (i = 0; i < fill.length; i++) add(fill[i].d, fill[i].e && !n0 ? w * 0.7 : w, fill[i].lvl);
      }
      if (!c.length) add(TRACK[st.grade][0], 1, 1);
      return c;
    }
    // hard: core の後ろ（むずかしい）ほう＋次に開くスキル
    list = P.A0.concat(P.A1).sort(function (a, b) { return b.order - a.order; }).slice(0, 3);
    for (i = 0; i < list.length; i++) add(list[i], [1.5, 1, 0.6][i], 2);
    if (m >= 0) {
      var k = 0;
      for (i = 0; i < P.locked.length && k < 2; i++) if (gateOk(st, P.locked[i])) { add(P.locked[i], k ? 0.4 : 0.8, 1); k++; }
      for (i = 0; i < P.hardOnly.length; i++) {
        d = P.hardOnly[i];
        if (eff(st.skills[HARD_REQ[d.id]], DEF[HARD_REQ[d.id]].T) >= 1) add(d, 0.8, 1);
      }
    }
    if (c.length < 3) {                                       // 足りなければ、流暢なスキルの後ろのほうをむずかしめの型で
      list = P.E.slice().sort(function (a, b) { return b.order - a.order; }).slice(0, 3);
      for (i = 0; i < list.length && c.length < 4; i++) add(list[i], 0.7, 2);
    }
    if (!c.length) add(TRACK[st.grade][0], 1, 2);
    return c;
  }

  function chooseSkill(st, tier, reqTier, rng, maxKeys) {
    var pr, P, c, i, w, last = st.ls, d;
    if (tier === 'core' && !inRun(st, reqTier) && limitNow(st) === Infinity && (d = laneTurn(st, rng, maxKeys))) {      // 横道の番
      if (reqTier === 'core') st.run = { id: d.id, n: 1 };
      return { d: d, lvl: 0 };
    }
    if (st.pl && tier !== 'sure') {                         // 腕だめし
      // easy では、すぐ解ける型の関門だけ。ただし関門が8問以上出ていない（core を頼まれない）ときは、重い型も出して腕だめしを進める
      // 一騎打ち（core の連続）は、2問で関門を通っても、3問目まで同じ計算を続ける（武将の名乗りと問題をそろえる。重い型のときは続けない）
      d = inRun(st, reqTier) && st.run.n < 3 ? DEF[st.run.id] : null;
      if (d && d.kmin <= maxKeys && st.pl.res[d.id] !== 0 && !(slowPace(st) && newMs(st, d) > longMs(st))) { st.run.n++; return { d: d, lvl: 1 }; }
      pr = (reqTier === 'core' && probeFor(st, false, limitNow(st), true)) || probeFor(st, tier === 'easy' && !starving(st), limitNow(st));
      if (pr && DEF[pr.id].kmin <= maxKeys) {
        unlock(st, pr.id); d = DEF[pr.id];
        if (reqTier === 'core') st.run = { id: d.id, n: 1 };
        return { d: d, lvl: 1, mix: reqTier === 'core' && slowPace(st) && newMs(st, d) > longMs(st) ? 'any' : '' };
      }
    }
    P = pools(st);
    if (st.grade >= 5) ['A0', 'A1', 'E'].forEach(function (k) { P[k] = P[k].filter(function (d) { return !passed(st, d, tier); }); });
    c = candidates(st, P, tier, mood(st)).filter(function (x) { return x.d.kmin <= maxKeys; });
    if (!c.length) {                                        // maxKeys に合うものがない → 開いているスキルから実力順に
      var all = P.E.concat(P.A1, P.A0).filter(function (d) { return d.kmin <= maxKeys; });
      c = all.slice(0, 3).map(function (d) { return { d: d, w: 1, lvl: 0 }; });
      if (!c.length) c = [{ d: TRACK[st.grade][0], w: 1, lvl: 0 }];
    }
    var lim = limitNow(st), run = inRun(st, reqTier), lt;
    // 小5の受験の型の番（core・hard）
    if ((tier === 'core' || tier === 'hard') && !run && (d = examTurn(st, rng, maxKeys, lim))) {
      if (reqTier === 'core') st.run = { id: d.id, n: 1 };
      return { d: d, lvl: st.skills[d.id].n < 4 || accOf(st, d) < 0.8 ? 0 : tier === 'hard' ? 2 : 1, mix: mixRun(st, P, d, reqTier, maxKeys) };
    }
    if (lim < Infinity && tier !== 'sure') c = lighten(st, P, c, tier, lim, maxKeys);
    // 伸びる問題をなくさない（小5だけ）：重い問題が6問出ていなければ、core の半分は、いま伸ばしている重い型（しばらく出ていないものから。はじめはやさしい型で）。
    // 間をあけるだけだと、ゆっくりな小5が重い型を自力で解く数が 3 割へる。小2は足さない（足すと、固まる時間が元にもどるだけで進みは変わらない）
    else if (tier === 'core' && !run && !st.pl && st.grade >= 5 && slowPace(st) && st.seq - (st.hv || 0) >= LONG_WANT && mood(st) >= 0) {
      lt = P.A0.concat(P.A1).filter(function (d) { return d.kmin <= maxKeys && longFor(st, d) && expectMs(st, d) <= 20000 && !struggling(st, d) && !crowded(st, d.id); });
      if (lt.length && rng() < 0.35) {
        d = lt.sort(function (a, b) { return (st.skills[a.id].lq || 0) - (st.skills[b.id].lq || 0) || a.order - b.order; })[0];
        if (reqTier === 'core') st.run = { id: d.id, n: 1 };
        return { d: d, lvl: st.skills[d.id].n < 8 || accOf(st, d) < 0.85 ? 0 : 1, mix: mixRun(st, P, d, reqTier, maxKeys) };
      }
    }
    // 明示の core がつづく間は同じスキルを最大4問（一騎打ち）
    if (run) {
      d = DEF[st.run.id];
      if (d && slowPace(st) && longFor(st, d)) { d = companion(st, P, d, maxKeys, limitNow(st)); if (d) st.run.id = d.id; }      // 重い型は1問だけ。残りは同じ仲間の軽い型で
      if (d && st.skills[d.id] && (st.skills[d.id].u || st.skills[d.id].nm) && d.kmin <= maxKeys) { st.run.n++; return { d: d, lvl: 1 }; }      // nm：ゲームが名指しで始めた、まだ開いていない計算
    }
    w = c.map(function (x) {
      var f = 1, k = (st.sk && st.sk[x.d.id]) || 0;
      if (c.length > 1) f = x.d.id === last[last.length - 1] ? (sameRun(st, x.d.id) >= 3 ? 0.002 : x.d.id === last[last.length - 2] ? 0.04 : 0.25) : x.d.id === last[last.length - 2] ? 0.6 : 1;
      if (c.length > 1 && k > 5 && (tier === 'core' || tier === 'hard')) f /= 1 + (k - 5) * 0.3;   // 1回のプレイで同じスキルが6問をこえたら、だんだん選ばれにくくする
      if (c.length > 1 && k >= 3 && struggling(st, x.d)) f *= 0.15;                               // つまずいているスキルは、1回のプレイに3問ほどまで
      if (c.length > 1 && (st.mr | 0) >= 2 && struggling(st, x.d)) f *= 0.1;                      // まちがいが続いている最中に、つまずいているスキルを重ねない
      if (c.length > 1 && crowded(st, x.d.id)) f *= 0.12;                                         // どの層でも、1つのスキルが1回のプレイの4分の1をこえないように
      return x.w * f;
    });
    i = wpkIndex(rng, w);
    if (i < 0) i = 0;
    d = c[i].d;
    if (reqTier === 'core') {                               // 1問目はやさしい型（もう安定しているスキルは半分だけ）
      var s0 = st.skills[d.id];
      st.run = { id: d.id, n: 1 };
      return { d: d, lvl: !s0 || s0.n < 8 || s0.acc < 0.85 || (st.mr | 0) >= 2 || rng() < 0.5 ? 0 : c[i].lvl, mix: mixRun(st, P, d, reqTier, maxKeys) };
    }
    return { d: d, lvl: (st.mr | 0) >= 2 ? Math.min(c[i].lvl, 0) : c[i].lvl };
  }
  // 重い問題の直後：時間の上限 lim に収まる型だけから選ぶ。4つに足りなければ、開いている軽いスキルで補う（1つのスキルばかりにしない）
  function lighten(st, P, c, tier, lim, maxKeys) {
    function fits(d) { return d.kmin <= maxKeys && expectMs(st, d) <= lim; }
    function n(d) { return (st.sk && st.sk[d.id]) || 0; }
    var lt = c.filter(function (x) { return fits(x.d); }), have = {}, w = 0;
    lt.forEach(function (x) { have[x.d.id] = 1; w += x.w; });
    w = lt.length ? w / lt.length : 1;
    if (lt.length < 4) (tier === 'easy' ? P.A1.concat(P.E) : P.A0.concat(P.A1)).filter(function (d) { return !have[d.id] && fits(d) && accOf(st, d) >= 0.7; })
      .sort(function (a, b) { return n(a) - n(b) || b.order - a.order; }).slice(0, 4 - lt.length).forEach(function (d) { lt.push({ d: d, w: w, lvl: 1 }); });
    if (!lt.length) lt = P.E.filter(fits).slice(-4).map(function (d) { return { d: d, w: 1, lvl: 1 }; });
    return lt.length ? lt : c;
  }
  // 同じ仲間（group）の中で、この子が 10 秒以内に解けそうな、いちばん近いスキル
  function companion(st, P, d0, maxKeys, lim) {
    var best = null;
    lim = Math.min(10000, lim);
    P.A0.concat(P.A1, P.E).forEach(function (d) {
      if (d.group !== d0.group || d === d0 || d.kmin > maxKeys || expectMs(st, d) > lim || struggling(st, d) || accOf(st, d) < 0.6) return;
      if (!best || Math.abs(d.order - d0.order) < Math.abs(best.order - d0.order)) best = d;
    });
    return best;
  }
  // この問題から始まる core の連続（一騎打ち）は、重い型なので2問目から別のスキルに替わるか：'group'＝同じ仲間の軽い型／'any'＝仲間に軽い型が無いので別の計算／''＝替わらない
  // （problem.mix に入れて返す。ゲームが武将の名前を1つのスキルで付けないための印）
  function mixRun(st, P, d, reqTier, maxKeys) { return reqTier !== 'core' || !slowPace(st) || !longFor(st, d) ? '' : companion(st, P, d, maxKeys, longMs(st) * 2 / 3) ? 'group' : 'any'; }
  function inRun(st, reqTier) { return reqTier === 'core' && st.lr === 'core' && !!st.run && st.run.n < 4; }

  // ---- 問題を1つ作る
  function keyOfG(g) { return typeof g === 'string' ? g : g[0]; }
  function inLast(arr, key, n) { for (var i = arr.length - 1, k = 0; i >= 0 && k < n; i--, k++) if (arr[i] === key) return true; return false; }
  function srsFind(st, key) { for (var i = 0; i < st.srs.length; i++) if (st.srs[i].k === key) return st.srs[i]; return null; }

  function factWeak(f, T) {          // 0（得意）〜1（苦手）
    if (!f) return 0.35;
    return clamp((1 - f[2] / 100) * 1.6 + (f[1] ? clamp(f[1] / T - 1, 0, 1) * 0.6 : 0), 0, 1);
  }
  // ---- 「むずかしい型」（hard 層・うでだめしの hard）に出すには、やさしすぎる問題か
  // （「2×98」「3.14×10」「100−50」「22+2」のように、そのスキルの中でいちばん軽い問題）。generate / pickFact が引き直しに使う
  var BIN_RE = /^(\d+(?:\.\d+)?)([+\u2212\u00d7\u00f7])(\d+(?:\.\d+)?)(?:\|.*)?$/;
  var FR2_RE = /^(\d+)(?:\/(\d+))?([+\u2212\u00d7\u00f7])(\d+)(?:\/(\d+))?$/;
  function addCarries(a, b) { var c = 0, k = 0; while (a > 0 || b > 0) { k = a % 10 + b % 10 + k >= 10 ? 1 : 0; c += k; a = Math.floor(a / 10); b = Math.floor(b / 10); } return c; }
  function subBorrows(a, b) { var c = 0, k = 0; while (b > 0 || k) { k = a % 10 - k < b % 10 ? 1 : 0; c += k; a = Math.floor(a / 10); b = Math.floor(b / 10); if (a === 0 && b === 0) break; } return c; }
  function easyForHard(d, p) {
    var key = p.key, m = BIN_RE.exec(key), a = m ? +m[1] : 0, b = m ? +m[3] : 0, op = m ? m[2] : '', ah = Math.round(a * 100), bh = Math.round(b * 100);
    var sm = Math.min(a, b), bg = Math.max(a, b), f = FR2_RE.exec(key), ans = p.answer.text, t, x, y, n;
    switch (d.gen) {
      case 'add_tens': return a + b < 100;
      case 'sub_tens': return a <= 100;
      case 'add_2d1d_nc': return sm <= 2 || bg % 10 === 0 || bg % 10 + sm <= 5;
      case 'sub_2d1d_nb': return b <= 1;
      case 'add_2d1d_c': return sm <= 2;
      case 'sub_2d1d_b': return b <= 2;
      case 'add_3': t = key.split(P).map(Number); return t.indexOf(1) >= 0 || t[0] + t[1] + t[2] <= 11;
      case 'add_2d2d_nc': return a % 10 === 0 || b % 10 === 0 || sm <= 14 || a + b < 60;
      case 'sub_2d2d_nb': return b % 10 === 0 || a % 10 === b % 10 || b <= 12;
      case 'add_2d2d_c': return d.track === 5 ? a + b < 60 : (a % 10 + b % 10) === 10;
      case 'sub_100': return b % 10 === 0 || b >= 90 || b <= 10;
      case 'add_hundreds': return (a % 100 === 0 && b % 100 === 0) || (bg % 100 === 0 && sm < 100);
      case 'add_blank': t = /=(\d+)$/.exec(key); return !!t && +t[1] <= 10;
      case 'sub_blank': t = key.match(/\d+/g) || []; return Math.max.apply(null, t.map(Number).concat([+ans])) <= 10;
      case 'mul_blank': t = /(\d+)\u00d7\u25a1|\u25a1\u00d7(\d+)/.exec(key); x = t ? +(t[1] || t[2]) : 0; y = +ans; return x === 1 || x === 2 || x === 5 || y === 1 || y === 2 || y === 5;
      case 'mul_tens': x = a / pow10(zerosOf(a)); y = b / pow10(zerosOf(b)); return Math.min(x, y) <= 2 || x * y <= 12;
      case 'mul_2d1d_easy': return a * b <= 30;
      case 'div_rem': return b === 2 || a < 10 || Math.floor(a / b) <= 1;
      case 'mul_2d1d': return sm === 2 || mulCarries(bg, sm) === 0;
      case 'add_3d': return addCarries(a, b) === 0 || (a % 10 === 0 && b % 10 === 0);
      case 'sub_3d': return subBorrows(a, b) === 0;
      case 'sub_1000': return b < 100;
      case 'div_2d1d': return Math.floor(a / 10) % b === 0;
      case 'mul_round': x = a / pow10(zerosOf(a)); y = b / pow10(zerosOf(b)); return zerosOf(a) + zerosOf(b) <= 2 && x * y <= 24;
      case 'div_round': return zerosOf(a) === zerosOf(b) && zerosOf(a) <= 1;
      case 'mul_teens': return sm === 11 || bg <= 12;
      case 'dec_add': return ah % 100 === 0 || bh % 100 === 0 || (ah % 10 === 0 && bh % 10 === 0 && ah % 100 + bh % 100 < 100);
      case 'dec_sub': return ah % 10 === 0 && bh % 10 === 0 && ah % 100 !== 0 && ah % 100 >= bh % 100;
      case 'dec_mul_int': case 'dec_mul': return sig(ah) <= 1 && sig(bh) <= 1;
      case 'dec_div': return /^\d$/.test(ans) && sig(bh) <= 1;
      case 'dec_shift': return op === X && a % 1 === 0 && b >= 10;
      case 'frac_reduce': t = /^(\d+)\/(\d+)/.exec(key); return !!t && +t[2] % +t[1] === 0;
      case 'frac_add_same': return !!f && ans.split('/')[1] === f[2] && (f[1] === '1' || f[4] === '1');   // 約分がいらず、分子が 1 の足し引き
      case 'mixed_ops': n = 0; for (t = 0; t < p.parts.length; t++) if (p.parts[t].t === 'op' && p.parts[t].v !== '=') n++; return n < 3;
      case 'frac_mul': return !!f && ans === (+f[1] * +f[4]) + '/' + (+f[2] * +f[5]);  // 約分のいらないかけ算
      case 'frac_add_diff': case 'frac_sub_diff': return !!f && f[1] === '1' && f[4] === '1' && +f[2] * +f[5] <= 30;
      case 'frac_mul_int': return !!f && (f[2] ? f[1] === '1' : f[4] === '1');
      case 'frac_div': return !!f && ((f[1] === '1' || !f[2]) && (f[4] === '1' || !f[5]) || (!!f[2] && f[2] === f[5]));
      case 'gcd_lcm': t = key.match(/\d+/g) || []; return t.length >= 2 && Math.max(+t[0], +t[1]) % Math.min(+t[0], +t[1]) === 0;
      case 'percent': return /\|小数で$|=\u25a1%$/.test(key);
      case 'trick_25': return !!m && (a * b <= 300 || (a * b <= 500 && sm <= 4));
      case 'trick_dist': return !!m && sm <= 4;
      case 'unit_time': return ans === '1/2' || /^0\.5(分|時間)/.test(key);
      case 'unit_metric': t = /^(\d+(?:\.\d+)?)/.exec(key); return !!t && (/^[1-9]$/.test(t[1]) || /^10+$/.test(t[1]));
      case 'ratio':                                    // 整数どうしで、かける数・わる数が整数になる比（10:5=20:□）
        t = /^([\d.\u25a1]+):([\d.\u25a1]+)=([\d.\u25a1]+):([\d.\u25a1]+)$/.exec(key);
        if (!t || /\./.test(key)) return false;
        n = t[1] === BOX || t[3] === BOX ? [+t[2], +t[4]] : [+t[1], +t[3]];
        return Math.max(n[0], n[1]) % Math.min(n[0], n[1]) === 0;
    }
    return false;
  }
  // 覚える型（九九・平方数・3.14・分数と小数）の「むずかしい型」での出やすさ。0 = 出さない
  function hardW(d, key) {
    var m = BIN_RE.exec(key), a = m ? +m[1] : 0, b = m ? +m[3] : 0, t;
    switch (d.gen) {
      case 'add_10': return a === 1 || b === 1 ? 0 : a + b <= 5 ? 0.3 : 1;
      case 'sub_10': return b === 1 ? 0 : a - b === 1 || a <= 4 ? 0.3 : 1;
      case 'mul_1': return 1;
      case 'mul_2': case 'mul_3': case 'mul_4': case 'mul_5': case 'mul_6': case 'mul_7': case 'mul_8': case 'mul_9':
        return b === 1 ? 0 : b === 2 || b === 5 ? 0.4 : 1;
      case 'mul_mix': return a === 1 || b === 1 ? 0 : Math.min(a, b) === 2 || a === 5 || b === 5 ? 0.3 : a === b || Math.min(a, b) <= 3 ? 0.6 : 1;
      case 'div_basic': return b === 1 || a === b ? 0 : a / b <= 2 || b === 2 || a <= 10 ? 0.3 : b === 5 ? 0.5 : 1;
      case 'sq': return a === 11 || a === 20 ? 0 : a === 12 ? 0.4 : 1;
      case 'pi_mul': return b === 10 || b === 20 || b <= 2 ? 0 : b <= 5 ? 0.4 : b === 36 ? 0.6 : 1;
      case 'frac_dec':
        t = /^(?:\d+\/(\d+)|0\.(\d+))\|/.exec(key);
        if (!t) return 1;
        if (t[1]) return t[1] === '2' || t[1] === '10' ? 0 : t[1] === '4' || t[1] === '5' ? 0.3 : 1;
        return t[2] === '5' || t[2].length === 1 && +t[2] % 2 ? 0 : t[2].length === 1 || t[2] === '25' || t[2] === '75' ? 0.3 : 1;
    }
    return 1;
  }
  function pickFact(st, d, lvl, rng, hard, maxKeys) {
    var list = FACTS[d.gen], bw = FACT_W[d.gen], n = list.length, w = [], ages = [], maxAge = 1, i, key, f, age, weak, x;
    var softN = Math.min(12, Math.max(0, n - 3)), w2 = [], tot = 0, inSrs, first = firstAhead(st, d);
    var pi1 = !!st && d.gen === 'pi_mul' && !((st.skills[d.id] || {}).n >= 4);
    for (i = 0; i < n; i++) {
      f = st && st.facts[keyOfG(list[i])];
      ages[i] = f ? st.seq - f[3] : -1;
      if (ages[i] > maxAge) maxAge = ages[i];
    }
    for (i = 0; i < n; i++) {
      key = keyOfG(list[i]);
      if (hard[key]) { w.push(0); w2.push(0); continue; }
      f = st && st.facts[key];
      age = ages[i] < 0 ? 1.3 : ages[i] / maxAge;               // まだ出していない事実は優先ぎみ
      weak = factWeak(f, d.T);
      if (lvl >= 1) age = Math.min(1.3, age * (1 + (lvl === 2 ? 5 : 3) * weak));   // 苦手な事実は早く順番が回ってくる（2〜3倍多く出る）
      x = (0.1 + age * age) * (bw ? bw[i] : 1);
      if (d.track === 5 && bw && bw[i] < 1 && (d.gen === 'mul_mix' || d.gen === 'div_basic')) x = 0;   // 小5には「×1」「÷1」「□÷□=1」を出さない
      if (first && !gentle(key)) x *= 0.004;
      if (pi1 && /\d\d$/.test(key)) x *= 0.02;                   // 3.14 に はじめて会う4問は、3.14×2〜9（×36＝113.04 のような 6 打の答えは あとから）
      if (lvl <= 0 && d.gen === 'frac_dec' && /^(1\/40|1\/125|0\.025|0\.008)\|/.test(key)) x *= 0.1;      // やさしい型には、よく使う分数・小数だけ（1/40・1/125 は あとから）
      if (lvl < 0) x *= f ? Math.pow(1 - weak, 3) : 0.1;         // sure: 得意な事実だけ
      else if (lvl === 0) x *= f ? Math.pow(1 - weak, 2) + 0.02 : 0.2;
      else if (lvl === 2 && !first) x *= (0.3 + 2 * weak) * hardW(d, key);
      if (st && inLast(st.recent, key, softN)) x *= 0.02;
      // 復習待ちの問題は間隔を守る。やさしい層（時間の圧がある）には出さない：卒業の回や答えを見た直後の直しが、印なしで出てしまうため
      inSrs = st && srsFind(st, key);
      if (inSrs && inSrs.ok) inSrs = null;                      // 卒業ずみ（見守り中）の式は、ふつうの問題としても出てよい
      w2.push(inSrs ? x * 0.01 : x);
      if (inSrs) x *= lvl <= 0 ? 0 : 0.05;
      w.push(x); tot += x;
    }
    if (!(tot > 0)) w = w2;                                       // ぜんぶ復習待ち（苦手な段など）のときだけ、しかたなく出す
    var p = null, tries = 0;
    for (tries = 0; tries < n; tries++) {
      i = wpkIndex(rng, w);
      if (i < 0) { if (tries) break; i = Math.floor(rng() * n); }     // 重みが全部 0（ぜんぶ避ける指定）なら、どれか1つ
      p = build(d, list[i]);
      if (p.answer.keys.length <= maxKeys) return p;
      w[i] = 0;
    }
    return maxKeys >= 99 ? p : null;
  }
  function generate(st, d, lvl, rng, hard, maxKeys) {
    if (FACTS[d.gen]) return pickFact(st, d, lvl, rng, hard, maxKeys);
    var gen = G[d.gen], g, key, i, win, it0, p = null, glvl = lvl < 0 ? 0 : lvl, first = firstAhead(st, d), dens = {};
    if (st && d.gen === 'frac_add_same') st.recent.map(denOf).filter(Boolean).slice(-3).forEach(function (x) { dens[x] = 1; });
    for (i = 0; i < 60; i++) {
      g = gen(rng, glvl); key = keyOfG(g);
      if (hard[key]) continue;
      win = i < 14 ? 40 : i < 28 ? 12 : i < 42 ? 4 : 0;         // 重複よけは少しずつゆるめる
      if (st && win && inLast(st.recent, key, win)) continue;
      if (i < 28 && dens[denOf(key)]) continue;                  // 同じ分母ばかりにしない（13 分の □ が続いていた）
      if (st && i < 28 && (it0 = srsFind(st, key)) && !it0.ok) continue;            // 復習待ちの問題は、間隔を守るためふだんは出さない
      p = build(d, g);
      if (first && i < 28 && !gentle(key)) continue;
      if (glvl === 2 && i < 36 && !first && easyForHard(d, p)) continue;   // むずかしい型に、やさしすぎる問題は出さない（引き直す）
      if (p.answer.keys.length <= maxKeys) return p;
    }
    return maxKeys >= 99 ? (p || build(d, gen(rng, glvl))) : null;      // maxKeys を満たせないときは null（呼び出し側で別のスキルにする）
  }
  function hardSet(st, avoid) {
    var h = {}, i;
    for (i = 0; avoid && i < avoid.length; i++) h[avoid[i]] = 1;
    for (i = 0; i < st.out.length; i++) h[st.out[i]] = 1;
    return h;
  }
  var OUT_MAX = 12, LS_MAX = 8;
  // 出す前の「見張り」の値の控え。discard（出したが使わなかった問題の取り消し）で元にもどすのに使う
  function snap(st) {
    return { lr: st.lr, aq: st.a0q || 0, ar: st.a0r >= 0 ? st.a0r : 0.2, rvc: st.rvc || 0, rvq: st.rvq || 0, run: st.run ? { id: st.run.id, n: st.run.n } : null, b: 0 };
  }
  function issued(st, p, reqTier, u) {
    var r0, l0;
    st.recent.push(p.key); if (st.recent.length > 40) r0 = st.recent.shift();
    st.out.push(p.key); if (st.out.length > OUT_MAX) st.out.shift();
    st.ls.push(p.skill); if (st.ls.length > LS_MAX) l0 = st.ls.shift();
    if (!st.sk) st.sk = {};
    st.sk[p.skill] = (st.sk[p.skill] || 0) + 1;
    st.lr = reqTier;
    // 「のびる問題」（いま伸ばしている ★0 のスキル・腕だめしの関門）がどのくらい出ているか。
    // a0q = 最後に出した時点、a0r = 直近の割合（ならした値）。core をあまり頼まないゲームで、これが細りすぎないように見張る
    var e = st.skills[p.skill], grow = st.pl ? !!(st.pl.p && st.pl.p[p.skill]) || (probeFor(st, false) || {}).id === p.skill || (probeFor(st, false, limitNow(st)) || {}).id === p.skill : !!(e && e.u && DEF[p.skill] && eff(e, DEF[p.skill].T) < 1);
    if (grow) st.a0q = st.seq;
    st.a0r = Math.round(((st.a0r >= 0 ? st.a0r : 0.2) * 0.95 + (grow ? 0.05 : 0)) * 1000) / 1000;
    if (!Array.isArray(st.un)) st.un = [];
    st.un = st.un.filter(function (x) { return isObj(x) && st.out.indexOf(x.k) >= 0; });
    if (u) {
      u.k = p.key; u.s = p.skill; u.a = p.answer.text; u.g = grow ? 1 : 0; u.q = st.seq;
      if (r0 !== undefined) u.r0 = r0;                     // 直近の問題・スキルの並びから押し出された要素（取り消すときにもどす）
      if (l0 !== undefined) u.l0 = l0;
      st.un.push(u); if (st.un.length > OUT_MAX) st.un.shift();
    }
  }
  function dropUndo(st, key) {
    if (!Array.isArray(st.un)) { st.un = []; return; }
    for (var j = 0; j < st.un.length; j++) if (st.un[j] && st.un[j].k === key) { st.un.splice(j, 1); return; }
  }
  // 出したが使わなかった問題を取り消す（連鎖の選び直し・使わなかった先読みなど）。
  // 出しっぱなしの一覧（st.out）から外し、見張りの数え方（同じスキルの連続・1回のプレイのスキルの数・のびる問題の割合・
  // 復習の数え方・一騎打ち・ひと息・連鎖の通った数）を「出さなかった」形にもどす。もう答えた問題・出していない問題なら何もしない（false）
  // 取り消す控え u と、それより後の控え later が buf（直近の問題／スキルの並び）から押し出した要素を、u が無かった形にもどす
  function giveBack(buf, later, u, f) {
    var d = [], k, e = 0, skip;
    if (u[f] !== undefined) d.push(u[f]);
    for (k = 0; k < later.length; k++) if (later[k][f] !== undefined) d.push(later[k][f]);
    if (!d.length) return;
    buf.unshift(d[d.length - 1]);
    skip = u[f] === undefined;                           // u が押し出していなければ、後ろの最初の1つが押し出さなかったことになる
    for (k = 0; k < later.length; k++) {
      if (later[k][f] === undefined) continue;
      if (skip) { delete later[k][f]; skip = false; } else later[k][f] = d[e++];
    }
  }
  function discard(st, problem) {
    if (!isObj(st) || !isObj(problem) || !isStr(problem.key) || !Array.isArray(st.out)) return false;
    var key = problem.key, skill = problem.skill, i = st.out.lastIndexOf(key), j, k, u, e, a, aq, chDone = false;
    if (i < 0) return false;
    st.out.splice(i, 1);
    if (!Array.isArray(st.un)) st.un = [];
    for (j = st.un.length - 1; j >= 0; j--) if (st.un[j] && st.un[j].k === key) break;
    k = st.recent.lastIndexOf(key); if (k >= 0) st.recent.splice(k, 1);
    k = j < 0 ? -1 : st.ls.lastIndexOf(skill, st.ls.length - (st.un.length - j));      // この問題より後に出した問題のぶんは飛ばして探す
    if (k < 0) k = st.ls.lastIndexOf(skill);
    if (k >= 0) st.ls.splice(k, 1);
    if (st.sk && st.sk[skill] > 0 && !--st.sk[skill]) delete st.sk[skill];
    if (j < 0) return true;
    u = st.un[j]; st.un.splice(j, 1);
    giveBack(st.recent, st.un.slice(j), u, 'r0');
    giveBack(st.ls, st.un.slice(j), u, 'l0');
    // この問題より後に出した問題が残っていれば、その控えを「この問題が無かった」形に直し、のびる問題の割合を数え直す。
    // いちばん最後に出した問題なら、出す前の値にそのままもどす
    a = u.ar; aq = u.aq;
    for (k = j; k < st.un.length; k++) {
      e = st.un[k];
      if (k === j) { e.lr = u.lr; e.rvc = u.rvc; e.rvq = u.rvq; e.run = u.run; }
      if (!chDone && u.ch !== undefined && e.ch !== undefined) { e.ch = u.ch; chDone = true; }
      e.ar = a; e.aq = aq;
      a = Math.round((a * 0.95 + (e.g ? 0.05 : 0)) * 1000) / 1000;
      if (e.g) aq = e.q;
    }
    st.a0r = a; st.a0q = aq;
    if (u.b) st.bq = Math.max(0, (st.bq | 0) - 1);
    if (j === st.un.length) {
      st.lr = u.lr; st.rvc = u.rvc; st.rvq = u.rvq; st.run = u.run;
      if (u.ch !== undefined) st.ch = u.ch;
    }
    return true;
  }
  // 直前まで同じスキルが何問つづいているか
  function sameRun(st, id) { var n = 0, i; for (i = st.ls.length - 1; i >= 0 && st.ls[i] === id; i--) n++; return n; }
  function starving(st) { return st.pl ? st.seq - (st.a0q || 0) >= 8 : (st.a0r >= 0 ? st.a0r : 0.2) < 0.15; }
  // 1回のプレイで、1つのスキルが全体の4分の1をこえている（こえそう）か
  function crowded(st, id) {
    var k = (st.sk && st.sk[id]) || 0, n = 0, j;
    if (k < 5) return false;
    for (j in st.sk) n += st.sk[j];
    return k > 0.25 * (n + 4);
  }

  // ---- SRS の期限
  // 復習に出してよいのは、いまの学年の系統のスキルの項目だけ。
  // おためしで学年を切り替えたとき、小5で残した分数の復習が小2（テンキーに「分の」が無い）に出ないように
  function inTrack(st, it) { var d = DEF[it.s]; return !!d && d.track === st.grade; }
  // asked = ゲームが復習を名指しで頼んだとき。箱0は、予定の時刻（3〜6問あとのどこか）を待たず、3問あとから出してよい（枠の少ないゲームで、同じ回のうちに戻せるように）
  function isDue(st, it, now, asked) {
    if (!inTrack(st, it)) return false;
    if (it.b === 0) return st.seq >= (it.q || 0) || (!!asked && st.seq >= it.e);
    if (it.b === 1) return st.sess > (it.ss || 0) || now >= (it.t || 0) + 600000;
    return now >= (it.d || 0);
  }
  // 復習の山：近いうちに出し直す必要のある項目の数（箱2以下＝あすまでに期限が来るもの＋期限の来ているもの）
  function pileOf(st, now) {
    var n = 0, i, it;
    for (i = 0; i < st.srs.length; i++) { it = st.srs[i]; if (!it.lt && !it.ok && inTrack(st, it) && (it.b <= 2 || now >= (it.d || 0))) n++; }
    return n;
  }
  // 山の上限。1日に解く量の 6分の1（まちがい）／12分の1（遅かっただけ・助けが出ただけ）。1日120問なら 20 と 10、1日20問なら 8 と 4。
  // 1項目は卒業までに5回ほど出るので、これより積むと、プレイの3〜4割が復習になる日がつづく
  function pileCap(st, soft) {
    var vol = st.tot.days ? st.tot.n / st.tot.days : 60;
    return soft ? clamp(Math.round(vol / 12), 4, 10) : clamp(Math.round(vol / 6), 8, 20);
  }
  function dueCount(st, now, fullOnly, asked) {
    var n = 0, i, it;
    for (i = 0; i < st.srs.length; i++) { it = st.srs[i]; if (it.ok || (fullOnly && (it.lt || it.b === 0))) continue; if (isDue(st, it, now, asked)) n++; }
    return n;
  }
  function peekDue(st, now) {
    now = nowOf(now);
    var n = dueCount(st, now, false, true), i;
    if (n && needBreath(st)) return 0;
    if (n && yielding(st)) { n = 0; for (i = 0; !st.pl && i < st.srs.length; i++) if (st.srs[i].b === 0 && isDue(st, st.srs[i], now, true)) n++; }
    return n;
  }
  // つぎに遊んだら もどってくる数（ホームの「きょう もどってくる 3人」用）。いま（now）から新しい回を始めたとして、その回のうちに出し直しになる項目を数える。
  // peekDue は「いま この1問として出せる数」なので、同じ回のうちに戻る相手（箱0）を数問あとまで数えず、復習をゆずっている間・ひと息の間は 0 になる
  function peekBack(st, now) {
    now = nowOf(now);
    var n = 0, lt = 0, i, it;
    for (i = 0; i < st.srs.length; i++) {
      it = st.srs[i];
      if (it.ok || !inTrack(st, it) || !(it.b <= 1 || now >= (it.d || 0))) continue;
      if (!it.lt) n++; else if (!(it.t && now - it.t > LIGHT_DAYS * DAY)) lt++;      // 軽い項目は、回のはじめに 14 日・12 こまで（startSession と同じ）
    }
    return n + Math.min(lt, LIGHT_MAX);
  }
  // 復習が2問つづき、その間「いま伸ばしているスキル（★0）」が出ていない → 次の1問は core にゆずる。
  // review を最優先で呼ぶゲームでも、新しいスキルの練習が止まらないようにするため
  // ひと息：2問つづけてまちがえた（答えを見た・助けが出たも含む）直後は、どの層を頼まれても、確実に解ける問題を1問はさむ。
  // 復習の出し直しや一騎打ちの最中だと、まちがいが4問・5問と続いて気持ちが折れるため。
  // 正解するまで続ける。腕だめし中だけは2問まで（それもまちがえるなら関門にもどす。腕だめしが止まらないように）
  function needBreath(st) { return (st.mr | 0) >= 2 && (!st.pl || (st.bq | 0) < 2); }
  function yielding(st) {
    if (st.ended || !st.rvc) return false;
    if (st.seq - (st.rvq || 0) > 12) return false;         // core を呼ばないゲームでも復習が止まらないように
    if (st.pl) return true;                                // 腕だめし中は、復習1問ごとに腕だめしを1問はさむ
    return st.rvc >= 2 && pools(st).A0.length > 0;
  }
  function countReview(st, p) {
    var s = st.skills[p.skill];
    if (st.pl) { st.rvc = 1; st.rvq = st.seq; return; }
    if (p.review.box === 0) return;
    if (s && s.u && !DEF[p.skill].hardOnly && eff(s, DEF[p.skill].T) === 0) { st.rvc = 0; return; }   // 伸ばし中のスキルの復習は、その練習でもある
    st.rvc = (st.rvc || 0) + 1; st.rvq = st.seq;
  }
  function fromItem(it) {
    var d = DEF[it.s], p = build(d, it.a != null ? [it.k, it.a] : it.k);
    p.review = { box: it.b };
    if (it.lt) p.review.light = true; else p.review.left = leftOf(it);
    p.tier = 'core';
    return p;
  }
  // polite = エンジンが自分の判断で復習をはさむとき（auto・core）。同じスキルが続きすぎないよう、ゆずることがある。
  // ゲームが review を名指しで頼んだときは、期限の来ているものをそのまま出す
  function takeReview(st, now, hard, maxKeys, box0Only, skillOnly, polite) {
    var best = null, bs = Infinity, i, it, sc, p, lastS = st.ls.length ? st.ls[st.ls.length - 1] : '', lim = limitNow(st);
    for (i = 0; i < st.srs.length; i++) {
      it = st.srs[i];
      if (it.ok || hard[it.k] || (box0Only && it.b !== 0) || (skillOnly && it.s !== skillOnly) || !isDue(st, it, now, !polite)) continue;
      if (it.b > 0 && expectMs(st, DEF[it.s]) > lim) continue;      // 重い問題の直後に、重い復習を重ねない（期限はそのまま。数問あとで出る）
      // つまずいているスキルの復習は、1回のプレイに4問まで（半分しか合わない問題ばかりが何度も出るのを防ぐ）
      if (it.b >= 1 && !skillOnly && st.sk && st.sk[it.s] >= 4 && DEF[it.s] && struggling(st, DEF[it.s])) continue;
      // 手順型（3けた×1けた など）は、同じスキルの復習で1回のプレイが埋まらないように。覚える型（九九）は1問ごとに別の事実なので止めない
      if (polite && it.b >= 1 && DEF[it.s] && !DEF[it.s].recall && crowded(st, it.s)) continue;
      // 同じスキルが3問つづいた直後は、そのスキルの出し直しを1問待つ（腕だめし・一騎打ちの直後に同じスキルが5問つづくのを防ぐ）
      if (polite && sameRun(st, it.s) >= 3) continue;
      sc = it.b === 0 ? (it.q || 0) - 1e9 : it.b * 1e15 + (it.b === 1 ? (it.t || 0) : (it.d || 0));    // 箱0 → 箱の小さい順 → 期限の古い順
      // 直前と同じスキルの項目は、同じ箱の中で後回し。直前の2問とも同じスキルなら、箱が2つ上の項目より後ろへ（同じスキルが4問・5問と続かないように）
      if (it.b >= 1 && !skillOnly && it.s === lastS) sc += st.ls.length >= 2 && st.ls[st.ls.length - 2] === lastS ? 2.5e15 : 5e14;
      // 卒業のかかった項目は、1回のプレイに1つだけ先に出す（箱の小さい順だと、期限が来ても いつまでも後回しになる）
      if (lastStep(it) && st.gs !== st.sess) sc -= (it.b - 0.5) * 1e15;
      if (sc >= bs) continue;
      if (maxKeys < 99) { p = fromItem(it); if (p.answer.keys.length > maxKeys) continue; }
      best = it; bs = sc;
    }
    return best ? fromItem(best) : null;
  }

  // 静かな復習：easy 層の問題として、期限の来た復習をそっと出す。問題に review の印は付けない
  // （ゲームからはふつうの easy の問題に見える）。結果は report が箱に反映する。
  // easy が大半を占めるゲームでも復習が間隔どおりに回り、review の枠を新しいスキルの練習に回せるようにするため。
  // 出すのは「軽い項目（1回ミスして自分で直した問題）」と「箱2〜」だけ。答えを見た直後の直し（箱0・1）と卒業の回（lastStep）は出さない
  function quietOk(st, it, now) {
    return (it.lt ? it.b <= 1 : it.b >= 2 && !lastStep(it)) && isDue(st, it, now);
  }
  function quietBuild(it, maxKeys) {
    var p = build(DEF[it.s], it.a != null ? [it.k, it.a] : it.k);
    return p.answer.keys.length <= maxKeys ? p : null;
  }
  // 軽い項目：できるスキル（★1以上）のものなら、easy のどの場面でも先に出す
  function quietLight(st, now, hard, maxKeys) {
    var i, it, s, d, best = null;
    for (i = 0; i < st.srs.length; i++) {
      it = st.srs[i];
      if (!it.lt || hard[it.k] || !isDue(st, it, now) || sameRun(st, it.s) >= 3) continue;      // 同じスキルが3問つづいた直後は、1問待つ
      d = DEF[it.s]; s = st.skills[it.s];
      if (!s || !s.u || d.track !== st.grade || d.hardOnly || eff(s, d.T) < 1 || d.kmin > maxKeys) continue;
      if (!best || (it.q || 0) < (best.q || 0)) best = it;
    }
    return best ? quietBuild(best, maxKeys) : null;
  }
  // 箱2〜：easy で選ばれたスキルに期限の問題があれば、新しい問題のかわりに出す（7割）
  function quietReview(st, d, now, rng, hard, maxKeys) {
    var best = null, i, it;
    for (i = 0; i < st.srs.length; i++) {
      it = st.srs[i];
      if (it.s !== d.id || it.lt || hard[it.k] || !quietOk(st, it, now)) continue;
      if (!best || (it.d || 0) < (best.d || 0)) best = it;
    }
    return best && rng() < 0.7 ? quietBuild(best, maxKeys) : null;
  }

  // 見守りの取りこぼし：卒業ずみの式の期限が LATE_DAYS 日より前に過ぎたまま、まだ出ていない（★0 のスキルや、easy であまり選ばれない手順型）。
  // 静かな復習だけだと ずっと出ないことがあるので（ゲームBのゆっくりな小2で 4つに1つ）、ふつうの問題のかわりに、印なしで1つ出す。
  // 流暢（★2以上）なスキルのものは easy で、そうでないものは core（一騎打ちなら、そのスキルでつづける）で
  var LATE_DAYS = 3;
  function lateWatch(st, now, hard, maxKeys, easy) {
    var best = null, i, it, s, d, lim = easy ? Math.min(10000, limitNow(st)) : limitNow(st);
    for (i = 0; i < st.srs.length; i++) {
      it = st.srs[i];
      if (!it.ok || hard[it.k] || !inTrack(st, it) || sameRun(st, it.s) >= 3 || !(now >= (it.d || 0) + LATE_DAYS * DAY)) continue;
      d = DEF[it.s]; s = st.skills[it.s];
      if (!s || !s.u || d.hardOnly || d.kmin > maxKeys || (eff(s, d.T) >= 2) !== easy || expectMs(st, d) > lim || struggling(st, d) || crowded(st, d.id)) continue;
      if (!best || (it.d || 0) < (best.d || 0)) best = it;
    }
    return best ? quietBuild(best, maxKeys) : null;
  }

  function autoTier(st, now, rng) {
    if (st.pl) return 'core';
    var due = dueCount(st, now, true), m = mood(st);
    var wR = due > 0 ? clamp(0.2 + (due - 6) * 0.03, 0.2, 0.5) : 0, wC = 0.5, wE = 0.3, wH = 0;
    if (m < 0) { wC = 0.3; wE = 0.55; wR = Math.min(wR, 0.15); }
    else if (m > 0) { wC = 0.5; wE = 0.15; wH = 0.15; }
    var x = rng();
    if (x < wR) return 'review';
    x = (x - wR) / (1 - wR) * (wC + wE + wH);
    return x < wC ? 'core' : x < wC + wE ? 'easy' : 'hard';
  }

  var TIERS = { auto: 1, sure: 1, easy: 1, core: 1, hard: 1, review: 1 };
  function next(st, opts) {
    opts = opts || {};
    var rng = opts.rng || Math.random, now = nowOf(opts.now);
    var tier = TIERS[opts.tier] ? opts.tier : 'auto', maxKeys = opts.maxKeys > 0 ? opts.maxKeys : 99;
    touch(st, now);
    var hard = hardSet(st, opts.avoid), p = null, t = tier, sel, run = inRun(st, tier), due, e, u = snap(st), want = DEF[opts.skill];
    if (want && want.track === st.grade) {                  // 計算の名指し（知らない id・ほかの学年の id は、名指しが無かったものとして扱う）
      if (tier === 'review') {
        p = needBreath(st) ? null : takeReview(st, now, hard, maxKeys, false, want.id);
        if (p) { countReview(st, p); issued(st, p, tier, u); }
        return p;
      }
      p = nextNamed(st, want, tier, opts, maxKeys, rng, hard, u);
      if (p) return p;                                      // 上限（maxKeys / maxMs / quick）に合う問題が作れない → 名指しが無かったものとして、下へ
    }
    if (opts.quick) return nextQuick(st, tier, maxKeys, rng, hard, u, !!opts.quiet, now);
    var hold = yielding(st), holdAll = hold && !!st.pl;     // 復習を1回ゆずる（腕だめし中は箱0も）
    var breath = needBreath(st);
    if (breath) {
      if (tier === 'review') return null;
      if (t === 'auto') t = 'sure';
      st.bq = (st.bq | 0) + 1; u.b = 1;
    } else if (tier === 'review') {
      if (!holdAll) p = takeReview(st, now, hard, maxKeys, true);
      if (!p && !hold) p = takeReview(st, now, hard, maxKeys, false);
      if (!p) return null;
    } else if (tier === 'auto' || tier === 'core') {
      if (run) {                                            // 一騎打ちの途中は、同じスキルの復習だけ割り込める
        p = takeReview(st, now, hard, maxKeys, false, st.run.id);
        if (p) st.run.n++;
      } else if (tier === 'core' && st.lr === 'core' && !st.run) {
        // 復習から始まった core の連続の2問目：ここから同じスキルをつづける（復習はもう割り込ませない）
      } else {
        if (!holdAll) p = takeReview(st, now, hard, maxKeys, true, null, true);       // 箱0は最優先で割り込む
        if (!p && tier === 'core' && !st.pl && !(st.rvc >= 2)) {
          // 明示の core でも、期限の来た復習がたまっていたら肩代わりする（review をあまり呼ばないゲームでも滞らないように）
          due = dueCount(st, now, true);
          if (due > 4 && rng() < clamp((due - 4) * 0.06, 0, 0.6)) p = takeReview(st, now, hard, maxKeys, false, null, true);
        }
        if (p && tier === 'core') {                         // 復習から始まった一騎打ちは、そのスキルでつづける（流暢なスキルならつづけない）
          e = st.skills[p.skill];
          st.run = e && e.u && !DEF[p.skill].hardOnly && eff(e, DEF[p.skill].T) < 2 ? { id: p.skill, n: 1 } : null;
        }
      }
    }
    if (!p) {
      if (st.recent.length) hard[st.recent[st.recent.length - 1]] = 1;
      if (t === 'auto') {
        t = autoTier(st, now, rng);
        if (t === 'review') { p = takeReview(st, now, hard, maxKeys, false, null, true); if (!p) t = 'core'; }
      }
      if (!p) {
        if (t === 'easy' && !st.pl && !breath) p = quietLight(st, now, hard, maxKeys);
        if (!p && (t === 'easy' || (t === 'core' && !run)) && !st.pl && !breath) {
          p = lateWatch(st, now, hard, maxKeys, t === 'easy');
          if (p && rng() >= (t === 'easy' ? 0.3 : 0.5)) p = null;
          if (p && tier === 'core') { st.run = { id: p.skill, n: 1 }; e = mixRun(st, pools(st), DEF[p.skill], tier, maxKeys); if (e) p.mix = e; }     // 一騎打ちなら、そのスキルでつづける
        }
        if (!p) {
          sel = breath ? chooseSkill(st, 'sure', 'sure', rng, maxKeys) : chooseSkill(st, t, tier, rng, maxKeys);
          if (t === 'easy' && !st.pl && !breath) p = quietReview(st, sel.d, now, rng, hard, maxKeys);
        }
        if (!p) { p = generate(st, sel.d, sel.lvl, rng, hard, maxKeys); if (p && sel.mix) p.mix = sel.mix; }
        if (!p) p = generate(st, DEF[st.grade >= 5 ? 'div_basic_5' : 'add_10'], 0, rng, hard, maxKeys)      // 答えが1けたになる事実が必ずある
          || build(DEF[st.grade >= 5 ? 'div_basic_5' : 'add_10'], st.grade >= 5 ? '6' + D + '2' : '2' + P + '3');
        p.tier = t;
        if (!breath && (t === 'core' || t === 'hard')) st.rvc = 0;
      }
    }
    if (p.review) countReview(st, p);
    issued(st, p, tier, u);
    return p;
  }

  // ---- 計算の名指し（next の opts.skill）。決まりはファイル冒頭の「計算の名指し」
  // そのスキルの問題を1つ作る。上限に合うものが作れなければ null（next が、名指しの無い呼び方に落とす）
  function nextNamed(st, d, tier, opts, maxKeys, rng, hard, u) {
    var q = !!opts.quick, t = q ? (tier === 'sure' ? 'sure' : 'easy') : tier === 'auto' ? 'core' : tier, cap = maxKeys, lvl, p, s;
    if (q) { if (!quickSkill(d)) return null; cap = Math.min(cap, QUICK_KEYS); }
    if (opts.maxMs > 0) cap = Math.min(cap, 1 + Math.floor((opts.maxMs - d.T) / KEY_STD));      // 重さ（std）の上限は、そのスキルでは「答えのキー数の上限」になる
    if (cap < 1) return null;
    if (st.recent.length) hard[st.recent[st.recent.length - 1]] = 1;
    lvl = isNum(opts.lvl) ? clamp(Math.floor(opts.lvl), 0, 2) : t === 'hard' ? 2 : t === 'core' ? 1 : 0;
    p = generate(st, d, lvl, rng, hard, cap);
    if (!p || p.answer.keys.length > cap || (q && !p.quick)) return null;
    p.tier = t;
    s = st.skills[d.id]; if (!s || !s.u) rec(st, d.id).nm = 1;                       // 開いていない計算を名指しで出した印（report が、できたら開く）
    if (tier === 'core') st.run = inRun(st, tier) && st.run.id === d.id ? { id: d.id, n: st.run.n + 1 } : { id: d.id, n: 1 };      // このあと core をつづけて頼めば、同じ計算がつづく
    if (t === 'core' || t === 'hard') st.rvc = 0;
    issued(st, p, tier, u);
    return p;
  }

  // ---- 即答型だけを出す（next の opts.quick。時間で区切る見せ場＝流星タイム・流星ダッシュ用）
  // その子がもう楽に解けている即答型のスキルから選ぶ。復習は出さない（期限の来た問題そのものも出さない。quiet を頼まれたときだけ、印なしでまぜる）。かならず問題を返す。
  // problem.tier は 'sure' か 'easy'（ほかの層を頼まれたら 'easy'）。ひと息の最中は、とくに確実なものにする
  // 腕だめし中に「たぶんできる」として出してよいか：横道のスキルは、開いてから（1つずつ会わせる）
  function maybeNew(st, d) { return !LANE[d.id] || !!(st.skills[d.id] && st.skills[d.id].u); }
  // 流星タイム（sure）での、受験の入り口の重みの上限（ほかの計算の何倍まで）。0.3 で 4〜5 問に1問まで。
  // 前は「つづきよけ」をかける前の重みで 0.4 倍までにしていた：九九・わり算は つづくと 0.3 倍・0.05 倍になるので、じっさいには 3 問に1問まで増え、
  // 同じ速さの子の撃てる数が 3 週間で 15% へった（9.2 → 8.0 問）
  var SURE_LANE = 0.3;
  function quickSkill(d) { return (d.recall || d.T <= QUICK_THINK) && !d.hardOnly; }
  function quickList(st, sure) {
    var P = pools(st), c = [], seen = {}, i, d, a, tr = TRACK[st.grade], pr, po, lvl = sure ? -1 : 0, rest;
    function add(d, w, l) { if (!seen[d.id] && quickSkill(d)) { seen[d.id] = 1; c.push({ d: d, w: w * share(d) * clamp(3000 / expectMs(st, d), 0.4, 1.2), lvl: l }); } }
    // 小5：sure（流星タイム・連打）は、いちばん速い九九・わり算が主役で、受験の入り口は 1 問ほどまぜるだけ（まぜすぎると、12 秒に撃てる数が 3 割へって爽快でなくなる）。
    // easy は、まだ数の少ない計算を多めに（spread）
    function share(d) { return st.grade < 5 ? 1 : sure ? (LANE[d.id] ? 0.15 : d.recall ? 1 : 0.4) : spread(st, d); }
    for (i = 0; i < P.E.length; i++) add(P.E[i], 1, lvl);                      // もう流暢（★2以上）
    // 正確（★1）で、この子が6秒以内に解けそうなもの。sure では正答率9割以上を、流暢なものが少ないときだけ。
    // easy では8割以上（正答率の記録は数問でゆれる。9割の子でも 0.84 になり、九九が外れて 3.14 ばかりになっていた）。低いほど少なめに
    // 小5は、受験の入り口（横道）も sure でまぜる（九九とわり算だけの流星タイムにしない）
    var few = c.length < 2;
    for (i = 0; i < P.A1.length; i++) {
      d = P.A1[i]; a = accOf(st, d);
      // 小5の九九・わり算は 8割台でも残す（1回のミスで外れると、流星タイムが入り口の計算ばかりになって遅くなる）
      if (sure && (st.grade >= 5 && LANE[d.id] ? st.skills[d.id].n < 5 : !few)) continue;      // まだ数えるほどしか会っていない入り口は、流星タイムでは出さない
      if (a >= (sure && !(st.grade >= 5 && d.recall && !LANE[d.id]) ? 0.9 : 0.8) && expectMs(st, d) <= 6000) add(d, sure ? 0.5 : 0.8 * clamp((a - 0.7) / 0.2, 0.3, 1), lvl);
    }
    if (st.pl) {                       // 腕だめし中：いま調べているスキルより前の「たぶんできる」スキル
      pr = probeFor(st, false); po = pr ? DEF[pr.id].order : 0;
      for (i = 0; i < tr.length; i++) { d = tr[i]; if (d.order < po && st.pl.res[d.id] !== 0 && gateOk(st, d) && maybeNew(st, d)) add(d, 0.4, -1); }
    }
    // ここまでで 3 つに足りない子（ぜんたいにゆっくりな子・正答率が 9 割に少し届かない子）は、1つのスキルだけが何十問も続いてしまう。
    // 「その子にとって いちばん楽な即答型」を、速く解ける順に足す（正答率 8 割以上を 3 つまで。それでも 1 つなら 7 割以上をもう 1 つ）
    if (c.length < 3) {
      rest = P.A1.concat(P.A0.filter(function (d) { return st.skills[d.id].n >= 8; }))
        .filter(function (d) { return !seen[d.id] && quickSkill(d) && accOf(st, d) >= 0.7; })
        .sort(function (x, y) { return (expectMs(st, x) - expectMs(st, y)) || (x.order - y.order); });
      for (i = 0; i < rest.length && c.length < 3; i++) if (accOf(st, rest[i]) >= 0.8 || c.length < 2) add(rest[i], 0.5, -1);
    }
    if (!c.length) for (i = 0; i < tr.length && !c.length; i++) add(tr[i], 1, -1);      // その学年でいちばんやさしい即答型
    return c;
  }
  // 静かな復習（即答型だけ）：軽い箱0 を先に、つぎに箱2〜。直前と同じスキルが2問つづいていたら出さない
  function quietQuick(st, now, rng, hard, mk) {
    var i, it, s, d, best = null, bs = Infinity, sc, p;
    for (i = 0; i < st.srs.length; i++) {
      it = st.srs[i]; d = DEF[it.s]; s = st.skills[it.s];
      if (!d || !quickSkill(d) || hard[it.k] || !quietOk(st, it, now) || !s || !s.u || d.kmin > mk || eff(s, d.T) < 1 || sameRun(st, it.s) >= 2) continue;
      sc = it.b === 0 ? (it.q || 0) - 1e9 : (it.ok ? 1e15 : 0) + (it.d || 0);
      if (sc < bs) { best = it; bs = sc; }
    }
    if (!best || (best.b > 0 && rng() >= 0.5)) return null;
    p = quietBuild(best, mk);
    return p && p.quick ? p : null;
  }
  function nextQuick(st, tier, maxKeys, rng, hard, u, quiet, now) {
    var breath = needBreath(st), t = tier === 'sure' || breath && tier === 'auto' ? 'sure' : 'easy', mk = Math.min(maxKeys, QUICK_KEYS);
    var c = quickList(st, t === 'sure' || breath).filter(function (x) { return x.d.kmin <= mk; }), p = null, i, w, x, d0;
    if (breath) { st.bq = (st.bq | 0) + 1; u.b = 1; }
    // 時間で区切る見せ場は問題が次々に流れるので、同じ式がすぐもどると目立つ。直前の 5 問と同じ式は出さない
    // （得意な事実が少ない子は、sure の重みが数個の式に集まって「2+3」が 12 問に 3 回出ていた）
    if (st.recent.length) hard[st.recent[st.recent.length - 1]] = 1;
    if (quiet && !breath && !st.pl && t === 'easy') p = quietQuick(st, now, rng, hard, mk);
    for (i = Math.max(0, st.recent.length - 5); i < st.recent.length; i++) hard[st.recent[i]] = 1;
    while (c.length && !p) {
      w = c.map(function (x) {
        var f = c.length > 1 ? [1, 0.3, 0.05, 0.02][Math.min(3, sameRun(st, x.d.id))] : 1;      // 同じスキルばかり続けない
        if (c.length > 1 && crowded(st, x.d.id)) f *= 0.3;
        return x.w * f;
      });
      if (t === 'sure' && st.grade >= 5) {         // 入り口の計算が何種類に増えても、あわせて ほかの SURE_LANE 倍まで（種類がふえるほど撃てる数がへる、にしない）
        var wl = 0, wo = 0, k;
        for (k = 0; k < c.length; k++) if (LANE[c[k].d.id]) wl += w[k]; else wo += w[k];
        // 同じ計算が3問つづいたあとは、上限をかけない（九九しか できない子は、上限のせいで 九九だけが 15 問つづくことがあった）
        if (wo > 0 && wl > SURE_LANE * wo && sameRun(st, st.ls[st.ls.length - 1]) < 3) for (k = 0; k < c.length; k++) if (LANE[c[k].d.id]) w[k] *= SURE_LANE * wo / wl;
      }
      i = wpkIndex(rng, w); if (i < 0) i = 0;
      x = c[i];
      p = generate(st, x.d, x.lvl, rng, hard, mk);
      if (p && !p.quick) p = null;
      if (!p) c.splice(i, 1);
    }
    if (!p) {                          // どれも作れない（maxKeys が小さいなど）→ 答えが1けたになる事実が必ずある
      d0 = DEF[st.grade >= 5 ? 'div_basic_5' : 'add_10'];
      p = generate(st, d0, -1, rng, hard, mk) || build(d0, st.grade >= 5 ? '6' + D + '2' : '2' + P + '3');
    }
    p.tier = t;
    issued(st, p, tier, u);
    return p;
  }

  // ============================================================ 連鎖計算
  // 値は 1/100 単位の整数（h）で持つ。24 → 2400、2.5 → 250。

  function parseVal(x) {
    if (x == null || x === '') return null;
    var s = String(x);
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return null;
    var q = qnum(s);
    return Math.round(q.n * 100 / q.d);
  }
  function hs(h) { return ds(h, 100); }
  var SQ_SET = { 11: 1, 12: 1, 13: 1, 14: 1, 15: 1, 16: 1, 17: 1, 18: 1, 19: 1, 20: 1, 25: 1 };
  var SHIFT_SET = { 1000: 1, 10000: 1, 100000: 1, 10: 1, 1: 1 };       // h 単位で 10, 100, 1000, 0.1, 0.01

  // 「from op b」がどのスキルの問題か
  function classify(grade, h1, op, h2) {
    var I1 = h1 % 100 === 0, I2 = h2 % 100 === 0, a = h1 / 100, b = h2 / 100, t;
    if (grade < 5) {
      if (!I1 || !I2) return null;
      if (op === P) {
        if (a < 1 || b < 1) return null;
        if (a <= 9 && b <= 9) return a + b <= 10 ? 'add_10' : 'add_carry';
        if (a % 10 === 0 && b % 10 === 0 && a <= 90 && b <= 90) return 'add_tens';
        if (a > 99 || b > 99) return null;
        if (b <= 9) return a % 10 + b <= 9 ? 'add_2d1d_nc' : 'add_2d1d_c';
        if (a <= 9) return b % 10 + a <= 9 ? 'add_2d1d_nc' : 'add_2d1d_c';
        return a + b >= 100 ? 'add_2d2d_100' : a % 10 + b % 10 >= 10 ? 'add_2d2d_c' : 'add_2d2d_nc';
      }
      if (op === M) {
        if (b < 1 || b >= a) return null;
        if (a <= 10) return 'sub_10';
        if (a % 10 === 0 && b % 10 === 0 && a <= 180 && b <= 90) return 'sub_tens';
        if (a === 100) return 'sub_100';
        if (a > 99) return null;
        if (b <= 9) return a <= 18 && a - b <= 9 ? 'sub_borrow' : a % 10 >= b ? 'sub_2d1d_nb' : 'sub_2d1d_b';
        return a % 10 >= b % 10 ? 'sub_2d2d_nb' : 'sub_2d2d_b';
      }
      if (op === X) {
        if (a >= 1 && a <= 9 && b >= 1 && b <= 9) return 'mul_' + a;
        if (b < 2 || b > 9) return null;
        t = zerosOf(a);
        if (t >= 1 && t <= 2 && a / pow10(t) <= 9) return 'mul_tens';
        if (a >= 11 && a <= 99 && (a % 10) * b <= 9) return 'mul_2d1d_easy';
        return null;
      }
      return b >= 1 && b <= 9 && a % b === 0 && a / b >= 1 && a / b <= 9 ? 'div_basic' : null;
    }
    if (I1 && I2) {
      if (op === P) return a <= 99 && b <= 99 ? 'add_2d2d_5' : a <= 999 && b <= 999 ? 'add_3d' : null;
      if (op === M) return b >= a ? null : a <= 99 ? 'sub_2d2d_5' : a === 1000 ? 'sub_1000' : a <= 999 ? 'sub_3d' : null;
      if (op === X) {
        if (a <= 9 && b <= 9) return 'mul_mix_5';
        if (T25E[a + X + b]) return 't25_easy';
        if (b === 10 || b === 100 || b === 1000) return 'dec_shift';
        if (a % 10 === 0 && b % 10 === 0) return 'mul_round';
        if (a === b && SQ_SET[a]) return 'sq';
        if (a >= 11 && a <= 19 && b >= 11 && b <= 19) return 'mul_teens';
        if ((a <= 99 && b <= 9) || (b <= 99 && a <= 9)) return 'mul_2d1d';
        if ((a <= 999 && b <= 9) || (b <= 999 && a <= 9)) return 'mul_3d1d';
        return a <= 99 && b <= 99 ? 'mul_2d2d' : null;
      }
      if (b === 10 || b === 100 || b === 1000) return 'dec_shift';
      if (a % b !== 0) return 'dec_div';
      if (b <= 9) return a / b <= 9 ? 'div_basic_5' : a <= 99 ? 'div_2d1d' : a <= 999 ? 'div_3d1d' : null;
      return a % 10 === 0 && b % 10 === 0 ? 'div_round' : null;
    }
    if (op === P) return 'dec_add';
    if (op === M) return h2 >= h1 ? null : 'dec_sub';
    if (SHIFT_SET[h2]) return 'dec_shift';
    if (decEasy(h1, op, h2)) return 'dec_easy';
    if (op === X) return I1 || I2 ? 'dec_mul_int' : 'dec_mul';
    return 'dec_div';
  }

  // 小2：たし算ひき算の連鎖（'as'）か、九九の連鎖（'md'）
  var KUKU = {};                    // 九九の答え（2〜9 の段どうし）
  (function () { for (var a = 2; a <= 9; a++) for (var b = 2; b <= 9; b++) KUKU[a * b] = 1; })();
  // lite = 先読み用（1けた・何十をたす／ひく手だけ。2けたどうしは作らない）
  function asCands2(v, hardOk, lite, add) {
    var b, w1;
    for (b = 2; b <= 9; b++) {
      w1 = b === 2 ? 0.6 : 1;
      if (v + b <= 100) add(P, b, v + b, w1);
      if (v - b >= 1) add(M, b, v - b, w1);
    }
    w1 = v <= 10 ? 0.15 : 0.05;                                      // ±1 は数えるだけなので、ほとんど出さない
    if (v + 1 <= 100) add(P, 1, v + 1, w1);
    if (v - 1 >= 1) add(M, 1, v - 1, w1);
    w1 = v <= 9 ? 0.25 : 0.8;                                        // 1けた+何十（7+60）は式を読むだけなので少なめに
    for (b = 10; b <= 90; b += 10) { if (v + b <= 100) add(P, b, v + b, w1); if (v - b >= 1) add(M, b, v - b, 0.8); }
    if (lite) return;
    for (b = 11; b <= 59; b++) {
      if (b % 10 === 0) continue;
      // くり上がり・くり下がりのある2けたどうしは、時間の圧がない層（core / hard）だけ
      if (v >= 10 && v + b <= 100) add(P, b, v + b, v % 10 + b % 10 <= 9 ? 0.12 : hardOk ? 0.08 : 0);
      if (v - b >= 1) add(M, b, v - b, v % 10 >= b % 10 ? 0.12 : hardOk ? 0.08 : 0);
    }
  }
  // md = 九九が固まった子か（6〜9のだんが安定＝わり算が開く線）。たし算ひき算の連鎖にも、× ÷ の手をふやす
  function chainCands2(v, fam, hardOk, fit, lite, md) {
    var c = [], b, canDiv = !!fit.div_basic, br = 0, nd = 0, own;
    function add(op, b, r, w) { if (w > 0) c.push({ op: op, b: b * 100, r: r * 100, w: w }); }
    if (fam !== 'md') {
      asCands2(v, hardOk, lite, add);
      // たし算ひき算の連鎖でも、九九ができる数では × ÷ を少しだけ混ぜる（たし算・ひき算で続けられないときの逃げ道にもなる）
      if (v >= 2 && v <= 9) for (b = 2; b <= 9; b++) add(X, b, v * b, md ? 0.5 : 0.06);
      else if (canDiv) for (b = 2; b <= 9; b++) if (v % b === 0 && v / b >= 2 && v / b <= 9) add(D, b, v / b, md ? (fit['mul_' + v / b] ? 1 : 0.2) : 0.1);      // わった先の だんが まだの数（2・3・4…）へは、あまり下りない（4+3 → 7−2 のような手が続く）
      return c;
    }
    if (v >= 1 && v <= 9) for (b = 2; b <= 9; b++) add(X, b, v * b, 1);
    else {
      if (canDiv) for (b = 2; b <= 9; b++) if (v % b === 0 && v / b >= 2 && v / b <= 9) { add(D, b, v / b, 2.5); nd++; }
      if (v >= 12 && v <= 99 && v % 10 >= 2) { br = v - v % 10; add(M, br, v % 10, 4); c[c.length - 1].bridge = 1; }   // 何十をひいて1けたにもどす（つなぎ）
    }
    // 九九だけでは続かない所（2×2=4 のあと 4のだんがまだ、積からもどる手がない、など）は、たし算・ひき算でつなぐ。
    // 次に × ができる数（そのだんが使える1けた）へ行く手、わり算ができる子には九九の答えへ渡る手を多めにする
    own = nd > 0 || (v <= 9 && !!fit['mul_' + v]);                    // かけ算・わり算ができる数では、そちらを先に
    asCands2(v, hardOk, lite, function (op, b, r, w) {
      if (op === M && b === br) return;                              // つなぎと同じ手
      add(op, b, r, w * (own ? 0.2 : 0.45) * (v >= 10 && r >= 2 && r <= 9 && fit['mul_' + r] ? 2.5 : canDiv && r >= 12 && KUKU[r] ? 1.5 : 0.6));
    });
    return c;
  }
  // かんたんな割合の「数|何%」の組（連鎖の手に使う）
  var PCT_SET = {}, PCT_KEYS = [];
  PCTQ.forEach(function (x) { x[1].forEach(function (a) { var k = a + '|' + x[0]; PCT_SET[k] = a; PCT_KEYS.push(k); }); });
  // 小5：+ − × ÷ と、×10・÷10・×0.5・×1.5・÷0.5、小数の加減。きたない数になる手は cleanStep5 が落とす。
  // lite = 先読み用（乱数を使わず、決まった数で作る）
  var LITE_B = [13, 27, 34, 46, 58, 19];
  var KUKU2 = [12, 14, 15, 16, 18, 21, 24, 25, 27, 28, 32, 35, 36, 42, 45, 48, 49, 54, 56, 63, 64, 72, 81];     // 2けたの九九の答え
  function chainCands5(h, rng, lite) {
    var c = [], I = h % 100 === 0, v = h / 100, b, i, t;
    function add(op, bh, w) {
      var r;
      if (op === P) r = h + bh;
      else if (op === M) r = h - bh;
      else if (op === X) { if ((h * bh) % 100) return; r = h * bh / 100; }
      else { if ((h * 100) % bh) return; r = h * 100 / bh; }
      if (r <= 0 || r === h) return;
      c.push({ op: op, b: bh, r: r, w: w });
    }
    // 式の形がちがう手：「200 の 25%」（かんたんな割合）と「24 × 2/3」（分数をかける）。sh ＝ 演算のあとに見せる文字、key・ans ＝ 問題
    function ask(id, op, sh, r, w, code) { if (r > 0 && r * 100 !== h) c.push({ op: op, b: -code, r: r * 100, w: w, id: id, sh: sh, key: hs(h) + op + sh, ans: String(r) }); }
    if (I) {
      if (v >= 20 && v <= 1000) for (i = 0; i < PCT_KEYS.length; i++) if (PCT_SET[PCT_KEYS[i]] === v) { t = +PCT_KEYS[i].split('|')[1]; ask('pct_easy', 'の', t + '%', v * t / 100, 1.5, t); }
      if (v >= 6 && v <= 60) [[1, 2, 0.2], [1, 3, 0.7], [2, 3, 1], [1, 4, 0.7], [3, 4, 1], [2, 5, 0.7], [3, 5, 0.7], [5, 6, 0.6], [3, 8, 0.5]].forEach(function (f) { if (v % f[1] === 0 && v / f[1] >= 2) ask('frac_mul_int', X, f[0] + '/' + f[1], v / f[1] * f[0], f[2], f[0] * 100 + f[1]); });
      if (v <= 16 && v % 2 === 0) [15, 25, 35, 45, 75].forEach(function (n) { if (T25E[v + X + n]) add(X, n * 100, 0.7); });      // 8×25・6×15
      if (v === 1) b = 0;                                                  // 1×□ は式を読むだけ
      else if (v <= 9) for (b = 2; b <= 9; b++) add(X, b * 100, 1);
      else if (v <= 99) { for (b = 2; b <= 9; b++) add(X, b * 100, 1); if (SQ_SET[v]) add(X, v * 100, 0.6); if (v >= 11 && v <= 19) for (b = 11; b <= 19; b++) if (b !== v) add(X, b * 100, 0.12); }
      else for (b = 2; b <= 9; b++) if (v * b <= 1000) add(X, b * 100, 1);
      for (b = 2; b <= 9; b++) if (v % b === 0 && v / b >= 2) add(D, b * 100, 1.2);
      t = v >= 100 && v % 100 === 0 ? 0.2 : 0.7;                           // 900+64 のような「読むだけ」の手は少なめに
      for (i = 0; i < 6; i++) { b = lite ? LITE_B[i] : nonRound(rng, 11, 99); add(P, b * 100, t); if (b < v) add(M, b * 100, 0.7); }
      // 九九の答えへ行くたし算・ひき算（36+27=63 → ÷7 のように、次にわり算が続けられる）
      if (!lite && v <= 180) for (i = 0; i < 4; i++) { t = pk(rng, KUKU2); b = Math.abs(t - v); if (b >= 11 && b <= 99 && b % 10) add(t > v ? P : M, b * 100, 0.9); }
      for (b = 2; b <= 9; b++) { add(P, b * 100, 0.35); add(M, b * 100, 0.35); }       // 1けたをたす・ひくは息つぎ。少なめに
      t = v > 100 && v % 10 === 0 ? 0.08 : 0.25;                           // 470+10 のような「読むだけ」の手は少なめに
      [10, 20, 30, 50, 100].forEach(function (b) { add(P, b * 100, t); if (b < v) add(M, b * 100, t); });
      if (v <= 50) [50, 150, 250].forEach(function (bh) { add(P, bh, 0.5); if (bh < h) add(M, bh, 0.5); });
      if (v >= 2 && v <= 9) for (b = 20; b <= 90; b += 10) add(X, b, 0.25);     // 7×0.6=4.2（小数の九九。次は ÷6・÷0.7・＋0.8 で整数にもどれる）
      if (v <= 100) add(X, 1000, 0.25);                                     // 10倍・100倍・1/10 は、数がすぐ大きく（小さく）なるだけなので少なめに
      if (v <= 10) add(X, 10000, 0.15);
      if (v >= 3 && (v <= 19 || (v % 2 === 0 && v <= 100) || v % 20 === 0)) add(X, 50, 1);   // ×0.5（大きい奇数は 18.5 のような数になるので出さない。3けたは何十・何百だけ）
      if (v % 2 === 0 && (v <= 40 || v % 20 === 0) && v <= 200) add(X, 150, 0.8);   // ×1.5
      if (v <= 200) add(X, 10, 0.2);                                       // ×0.1
      if (v <= 3 || (v % 2 === 0 && v <= 20) || (v % 4 === 0 && v <= 100) || v % 100 === 0) add(X, 25, 0.5);   // ×0.25（7×0.25=1.75 のような手は出さない）
      if (v % 2 === 0 && v <= 80) add(X, 250, 0.5);                        // ×2.5
      add(D, 1000, 0.2);
      if (v <= 500) add(D, 10000, 0.1);
      if (v <= 500) add(D, 50, 0.8);                                       // ÷0.5
      if (v <= 250) add(D, 25, 0.5);                                       // ÷0.25
      if (v <= 100) add(D, 10, 0.12);                                       // ÷0.1
      if (v % 3 === 0) add(D, 150, 0.5);                                   // ÷1.5
      if (v % 5 === 0) add(D, 250, 0.5);                                   // ÷2.5
      if (v % 2 && v <= 29) add(D, 200, 0.4);                              // 7÷2=3.5
      if (v % 4 && v <= 50) add(D, 400, 0.3);
      if (v % 5 && v <= 50) add(D, 500, 0.3);
    } else {
      var fr = h % 100, comp = 100 - fr, quarter = h % 10 !== 0;           // quarter = 小数第2位まである数（0.25 のなかま）
      add(P, comp, 1.5);                                                   // ちょうど整数になる相手（2.5+0.5）
      if (h > fr) add(M, fr, 1.2);                                         // 小数の部分をひく（2.5−0.5）
      add(X, 200, 1.2); add(X, 400, 0.8);                                  // ×2・×4（2.5×4=10, 0.25×4=1）
      add(X, 1000, 1.2); add(X, 10000, 0.5);                               // ×10・×100
      add(D, 50, 0.6); add(D, 10, 0.5); add(D, 25, 0.4);                   // ÷0.5・÷0.1・÷0.25
      if (quarter) {
        [25, 75].forEach(function (bh) { add(P, bh, 0.7); if (bh < h) add(M, bh, 0.7); });
      } else {
        if (fr === 50) { add(P, 150, 0.6); add(P, 250, 0.4); }             // 2.5+1.5・2.5+2.5
        if (fr === 50 && h > 150) add(M, 150, 0.6);                        // 3.5−1.5
        for (i = 0; i < 4; i++) { b = (lite ? [2, 3, 5, 8][i] : ri(rng, 1, 9)) * 10; add(P, b, 0.5); if (b < h) add(M, b, 0.5); }   // 0.1〜0.9 をたす・ひく
        for (b = 1; b <= 9; b++) { add(P, b * 100, 0.3); if (b * 100 < h) add(M, b * 100, 0.3); }
        for (b = 3; b <= 9; b++) if (b !== 4) add(X, b * 100, 0.7);        // 0.6×7・1.2×3
        add(X, 50, 0.4);                                                   // ×0.5（2.4×0.5）
        for (b = 2; b <= 9; b++) { add(D, b * 100, 0.8); add(D, b * 10, 0.5); }      // 4.8÷6・4.8÷0.6
        add(D, 1000, 0.25);
      }
    }
    return c;
  }
  function sig(h) { while (h > 0 && h % 10 === 0) h /= 10; return String(h).length; }   // 有効数字のけた数
  // 連鎖で通ってよい数（小5）：整数は 1000 まで。小数は「きりのよい小数」だけ＝小数第1位までで 10 以下（0.6, 2.4, 7.5）、
  // それより上は □.5 だけ（12.5, 37.5。100 まで）、小数第2位は 0.25 のなかま（0.25, 0.75, 1.25, 1.75）だけ
  function clean5(rh) {
    if (rh <= 0) return false;
    if (rh % 100 === 0) return rh <= 100000;
    if (rh % 10 === 0) return rh <= 1000 || (rh % 50 === 0 && rh <= 10000);
    return rh % 25 === 0 && rh <= 200;
  }
  // 連鎖に出してよい手か（小5）。連鎖はテンポで解くので、筆算になる手・数がきたなくなる手は出さない
  // （18.5×0.5=9.25、94×9、26.5−0.1、32.3×3、364×7 など）
  function cleanStep5(id, h, op, bh, rh) {
    var a = h / 100, b = bh / 100, x = Math.max(a, b), y = Math.min(a, b);
    if (!clean5(rh)) return false;
    if (bh < 0) return true;                                                 // 「の25%」「×2/3」：形のほうで、きれいな数だけにしてある
    switch (id) {
      // 2けた×1けた：くり上がりなし（23×3）／十いくつ（16×5。積が 120 まで）／5のなかま（25×4, 35×6）／2倍（47×2）
      case 'mul_2d1d': return x * y <= 500 && (mulCarries(x, y) === 0 || (x <= 19 && x * y <= 120) || (x % 5 === 0 && (y % 2 === 0 || x <= 25)) || y === 2);
      // 3けた×1けた：何百×・50 のなかま×（150×4）・125×偶数・くり上がりなしの何十（120×4）
      case 'mul_3d1d': return x % 50 === 0 || ((x === 125 || x === 375) && y % 2 === 0) || (x % 10 === 0 && mulCarries(x, y) === 0);
      case 'dec_add': case 'dec_sub':
        if (h % 10 || bh % 10) return h % 25 === 0 && bh % 25 === 0 && rh % 50 === 0;     // 0.25 のなかまは、0.5 きざみの数になる相手とだけ（0.25+0.75, 1.25−0.25）
        // 10 より大きい小数（12.5 など）は、たし算・ひき算では作らない（31−1.5=29.5 はくり下がりが重い。18+0.5 は式を読むだけ）
        if (rh > 1000 && rh % 100) return false;
        // 10 より大きい小数からは、整数にもどる手だけ（12.5+0.5, 37.5−7.5）
        if (h > 1000 && h % 100) return rh % 100 === 0;
        return bh <= 1000 || rh % 100 === 0;
      case 'dec_mul_int': case 'dec_mul': case 'dec_div':
        // 10 より大きい小数になるかけ算は、×0.5・×1.5・×2.5 だけ（25×0.5=12.5。8.5×7=59.5 は出さない）
        if (op === X && rh > 1000 && rh % 100 && [50, 150, 250].indexOf(Math.min(h, bh)) < 0) return false;
        if (sig(h) <= 2 && sig(bh) <= 2) return true;                                      // 有効数字2けたまでどうし（0.6×7, 2.4÷6, 48×0.5）
        // 有効数字3けたは、暗算の決まり手だけ：□.5 を2倍（12.5×2, 37.5×2）、0.25 のなかま×4・×8（1.25×8）、
        // 整数になるわり算（12.5÷2.5, 37.5÷0.5）、3けたの何十×0.5・×0.1 など（360×0.5, 140×1.5）
        if (op === X) {
          if (h % 100 === 0 || bh % 100 === 0) { if (Math.max(h, bh) % 1000 === 0 && sig(Math.max(h, bh)) <= 2) return true; }
          if (bh === 200 || h === 200) return Math.max(h, bh) % 50 === 0;
          return (bh === 400 || bh === 800 || h === 400 || h === 800) && Math.max(h, bh) % 25 === 0 && Math.max(h, bh) <= 1250 && rh % 100 === 0;
        }
        return h % 25 === 0 && bh % 25 === 0 && rh % 100 === 0;
    }
    return true;
  }
  // 連鎖の「息つぎ」の1手：帰属先のスキルの問題としてはやさしすぎる手（141−5 は「3けたのひき算」の練習にならない。
  // 小2なら 34+20・54−30 は「2けた+2けた」の練習にならない）。
  // 出してよいが、そのスキルの速さ・正確さの記録には数えない（数えると ★ や目安が甘くなる）。a, b は式の2つの数
  function chainLight(id, a, b, r) {
    var sm = Math.min(a, b), bg = Math.max(a, b);
    switch (id) {
      case 'dec_shift': return a % 1 === 0 && r % 1 === 0 && b >= 10;   // 整数のまま 0 を付ける・取るだけ（35×10, 720÷10）
      case 'add_2d2d_nc': return a % 10 === 0 || b % 10 === 0;
      case 'sub_2d2d_nb': return b % 10 === 0;
      case 'add_2d2d_5': return sm <= 9 || (a % 10 === 0 && b % 10 === 0) || ((a % 10 === 0 || b % 10 === 0) && a + b < 100);   // 35+30 は 35−10 と同じく息つぎ
      case 'add_3d': return sm <= 9 || sm % 100 === 0 || (sm % 10 === 0 && bg % 10 !== 0);
      case 'sub_2d2d_5': return b <= 9 || b % 10 === 0;
      case 'sub_3d': return b <= 9 || b % 100 === 0 || (b % 10 === 0 && a % 10 !== 0);
      case 'sub_1000': return b <= 9 || (b % 10 === 0 && b <= 100);
      case 'mul_2d1d': return bg % 10 === 0 || bg <= 11;
      case 'mul_3d1d': return bg % 100 === 0;
      case 'div_2d1d': case 'div_3d1d': return (a / b) % 10 === 0 && a / b / pow10(zerosOf(a / b)) <= 9;   // 九九の逆に 0 が付いただけ（350÷7。650÷5=130 はちがう）
    }
    return false;
  }
  function nice2(v, r, fam) { return r <= 0 || r > 100 || r === v ? 0 : r === 1 ? 0.08 : r <= 9 ? (fam === 'md' ? 1.1 : 0.7) : r > 90 ? 0.6 : 1; }
  // 小2：その連鎖でもう通った十の位か（36 → 43 → 37 → 45 のように2つの十の位を行ったり来たりしないように）。10 までの数は数えない
  function decadeSeen(hv, r, skip) {
    if (r < 1100) return false;
    for (var i = 0, t = Math.floor(r / 1000); i < hv.length; i++) if (hv[i] !== skip && hv[i] >= 1100 && Math.floor(hv[i] / 1000) === t) return true;
    return false;
  }
  function odd3(h) { return h > 10000 && h % 1000 !== 0 && h % 100 === 0; }      // 3けたの半端な数（447 など。h は 1/100 単位）
  // 小5：息つぎ扱いではないが「式を読むだけ」のたし算（200+20, 900+64, 110+30）。3けたのたし算の記録には数えるが、
  // 続けて出したり、息つぎの手のすぐあとに出したりはしない（400×0.5=200 → +20=220 → +50=270 のような手ならびになる）
  function readOnly5(h, op, bh) {
    if (op !== P || h % 100 || bh % 100) return false;
    var a = h / 100, b = bh / 100, sm = Math.min(a, b), bg = Math.max(a, b);
    if (bg < 100 || sm >= 100) return false;
    return bg % 100 === 0 || (sm % 10 === 0 && Math.floor(bg / 10) % 10 + sm / 10 < 10);
  }
  // 割合・25 のかけ算が続けられる数（連鎖の行き先に少し多めに選ぶ）
  var RICH5 = {};
  PCT_KEYS.forEach(function (k) { RICH5[PCT_SET[k]] = 1; });
  Object.keys(T25E).forEach(function (k) { RICH5[+k.split(X)[0]] = 1; });
  function nice5(h, rh) {
    var I = h % 100 === 0, v = rh / 100;
    if (rh <= 0 || rh === h || !clean5(rh)) return 0;
    // 3けたの半端な数（447 など）は、そこから先が「たすだけ」になりやすいので少なめに
    if (rh % 100 === 0) return (v > 1000 || v === 1 ? 0 : v > 500 ? 0.5 : 1) * (odd3(rh) ? 0.3 : 1) * (I ? 1 : 1.6) * (RICH5[v] ? 1.7 : 1);
    return (rh % 10 === 0 ? 0.6 : 0.4) * (I ? 1 : 0.6) * (rh < 100 ? 0.5 : 1);        // 1 より小さい数（0.1 など）は少なめに
  }

  // 層ごとに「連鎖の1手に使ってよいスキル」とその向き具合
  var BASE5 = ['mul_mix_5', 'div_basic_5', 'add_2d2d_5', 'sub_2d2d_5'];
  // 腕だめし中：そのスキル（か、それをいっしょに見る関門）が、つまずいた・調べないと決まった、のでなければ true
  function maybeOk(st, id) {
    var res = st.pl.res, list = PROBES[st.grade], i;
    if (res[id] === 0 || res[id] === -1) return false;
    for (i = 0; i < list.length; i++) if (list[i].cov && list[i].cov.indexOf(id) >= 0 && (res[list[i].id] === 0 || res[list[i].id] === -1)) return false;
    return true;
  }
  function chainFit(st, P, t) {
    var fit = {}, c = candidates(st, P, t, mood(st)), mx = 0, i;
    function low(list, w) { for (var j = 0; j < list.length; j++) if (fit[list[j].id] === undefined) fit[list[j].id] = w; }
    function nChain() { var n = 0, k; for (k in fit) if (DEF[k].chainable) n++; return n; }
    for (i = 0; i < c.length; i++) { fit[c[i].d.id] = c[i].w; if (c[i].w > mx) mx = c[i].w; }
    for (i in fit) fit[i] = 0.4 + 0.6 * fit[i] / (mx || 1);
    if (t === 'sure') {
      low(P.E, 0.4);
      if (st.grade >= 5) low(P.A1.filter(function (d) { return LANE[d.id] && accOf(st, d) >= 0.9; }), 0.9);      // 小5：受験の入り口の手（×0.5・の25%・25×4）
      // 流暢なスキルだけで連鎖を組むと、手がつながらず「同じ演算だけ」「同じ数の行ったり来たり」「すぐ行き止まり」になる
      // （2けた+1けたのくり上がりは流暢でも、くり上がりなしがまだ、など）。正確にできるスキル（★1）も軽めに使う
      low(P.A1.filter(function (d) { return accOf(st, d) >= 0.9; }), 0.25);
      if (nChain() < 6) low(P.A1, 0.2);
      if (nChain() < 3) low(P.A0.slice(0, 3), 0.2);
    }
    else if (t === 'easy') { low(P.E, 0.5); low(P.A1, 0.5); }
    else if (t === 'core') { low(P.A1, 0.35); low(P.E, 0.15); }
    else { low(P.A0, 0.6); low(P.A1, 0.4); low(P.E, 0.15); }
    if (st.grade >= 5) for (i in fit) fit[i] *= Math.pow(spread(st, DEF[i]), 1.7);      // 小5：たくさん解いた計算（九九・2けたの計算）の手は、だんだん少なめに
    if (st.pl) {                       // 腕だめし中：いま調べているスキルより前のものは「たぶんできる」として使う
      var pr = probeFor(st, false), po = pr ? DEF[pr.id].order : 0, tr = TRACK[st.grade], d;
      for (i = 0; i < tr.length; i++) {
        d = tr[i];
        if (fit[d.id] === undefined && d.order < po && maybeNew(st, d) && !(st.skills[d.id] && st.skills[d.id].u) && gateOk(st, d) && st.pl.res[d.id] !== 0) fit[d.id] = 0.3;
      }
      // 小5：きほんの計算（九九・わり算・2けたのたし算ひき算）は、つまずいていないかぎり「たぶんできる」として使う。
      // これが無いと、まっさらな小5の連鎖は九九の1手で行き止まりになり、息つぎの手（1000−2 → −3 → +4）ばかりになる
      if (st.grade >= 5) for (i = 0; i < BASE5.length; i++) if (fit[BASE5[i]] === undefined && maybeOk(st, BASE5[i])) fit[BASE5[i]] = 0.3;
      if (pr && t !== 'sure' && (t !== 'easy' || DEF[pr.id].light || starving(st))) fit[pr.id] = 1;
    }
    return fit;
  }

  var CHAIN_RE = /^(\d+(?:\.\d+)?)([+\u2212\u00d7\u00f7])(\d+(?:\.\d+)?)(?:\|小数で)?$/;
  var INV_OP = {};
  INV_OP[P] = M; INV_OP[M] = P; INV_OP[X] = D; INV_OP[D] = X;
  // 連鎖のようす。v = いまの数、f = 小2の連鎖の種類、ops = 直近3手の演算、lo/lb/lf = 直前の手の演算・数・もとの数、ls = 直前の手のスキル、
  // hv = この連鎖で通った数（ぜんぶ）、n = 手数、ll = つなぎ・息つぎの手から何手たったか、sd = 同じ十の位の中の手が何手つづいたか（小2）、
  // dc = 答えが小数の手が何手つづいたか（小5）
  // ub = この連鎖で使った「演算＋数」、ro = 直前の手が「式を読むだけ」のたし算だったか（小5）
  function newChain(h) { return { v: '', f: '', ops: '', lo: '', lb: 0, lf: 0, hv: h == null ? [] : [h], ls: '', n: 0, ll: 1, sd: 0, dc: 0, ub: [] }; }
  // 小2：同じ十の位の中の手か（55 → 52 → 59 → 54 の行ったり来たり）。10 までの数どうしは数えない
  function sameDecade(h, r) { return h >= 1100 && Math.floor(h / 1000) === Math.floor(r / 1000); }

  function nextChain(st, opts) {
    opts = opts || {};
    var rng = opts.rng || Math.random, now = nowOf(opts.now);
    var tier = TIERS[opts.tier] ? opts.tier : 'auto', maxKeys = opts.maxKeys > 0 ? opts.maxKeys : 99, maxMs = opts.maxMs > 0 ? opts.maxMs : Infinity;
    touch(st, now);
    var g5 = st.grade >= 5, h = parseVal(opts.from), fresh = h == null, i, it, m, p, lu, avoid = opts.avoid, c0, s0;
    if (opts.from != null && opts.from !== '' && fresh) return null;            // 続けられない数
    // 同じ数からの頼み直し（直前に出した手を使わなかった）：その手を取り消してから選び直す。同じ手は出さない
    if (!fresh && Array.isArray(st.un) && st.un.length) {
      lu = st.un[st.un.length - 1];
      if (isObj(lu) && lu.ch !== undefined && lu.f === String(opts.from) && isObj(st.ch) && st.ch.v === lu.a && st.out.indexOf(lu.k) >= 0) {
        avoid = (avoid || []).concat([lu.k]);
        discard(st, { key: lu.k, skill: lu.s });
      }
    }
    var hard = hardSet(st, avoid), u = snap(st);
    u.ch = st.ch ? JSON.parse(JSON.stringify(st.ch)) : null;
    var ch = st.ch;
    if (fresh || !isObj(ch) || ch.v !== String(opts.from)) ch = st.ch = newChain(fresh ? null : h);
    if (!Array.isArray(ch.hv)) ch.hv = [];
    if (!Array.isArray(ch.ub)) ch.ub = [];
    ch.n = ch.n | 0; ch.sd = ch.sd | 0; ch.dc = ch.dc | 0;
    if (!isNum(ch.ll)) ch.ll = 1;
    // cx = 連鎖のようす（通った数・直前の手）。先読みのときは「1手すすめた cx」を作って、同じ判定に使う
    var cx0 = { hv: ch.hv, xs: [], lo: ch.lo, lb: ch.lb, lf: ch.lf, ll: ch.ll, ls: ch.ls, ops: ch.ops };
    // cx から「hh で c の手を出したあと」の cx を作る
    function after(cx, hh, c, s) {
      return { hv: cx.hv, xs: cx.xs.concat([hh, c.r]), lo: c.op, lb: c.b, lf: hh, ll: s.light ? 0 : Math.min(9, cx.ll + 1), ls: s.id, ops: (cx.ops + c.op).slice(-3) };
    }
    // その手を出してよいか：直前の手の打ち消し（+8 のあと −8）・直前の式から答えが見える手（8×7=56 のあと 56÷8）でない／
    // この連鎖で通った数にもどらない／つなぎ・息つぎは3手に1回まで（出だしにも使わない）／きたない手でない／キー数と重さの上限。
    // よければ { id（帰属するスキル）, light }
    function legal(hh, c, cx) {
      var id, light, nk;
      if (c.op === INV_OP[cx.lo] && (c.b === cx.lb || c.b === cx.lf)) return null;
      if (c.op === cx.lo && c.b === cx.lb) return null;                 // 直前と同じ「演算＋数」（−0.5 → −0.5、+30 → +30、×0.5 → ×0.5）
      if (c.r === hh || cx.xs.indexOf(c.r) >= 0 || cx.hv.indexOf(c.r) >= 0) return null;
      id = c.bridge ? 'sub_tens' : c.id || classify(st.grade, hh, c.op, c.b);
      if (!id || !DEF[id] || !DEF[id].chainable) return null;        // 連鎖向けでないスキル（和がちょうど100 など）の手は使わない
      light = !!c.bridge || !c.id && chainLight(id, hh / 100, c.b / 100, c.r / 100);
      if (light && cx.ll < 2) return null;
      if (g5 && !cleanStep5(id, hh, c.op, c.b, c.r)) return null;
      if (id === 'dec_shift' && cx.ls === 'dec_shift') return null;   // 小数点を動かすだけの手を続けない
      nk = c.r % 100 === 0 ? String(c.r / 100).length : hs(c.r).length;
      if (nk > maxKeys || stdOf(DEF[id], nk, light) > maxMs) return null;
      return { id: id, light: light };
    }
    function finish(p, op, from, operand, t, bridge, light, code) {
      var fh = parseVal(from), rh = parseVal(p.answer.text);
      p.chain = { from: from, op: op, operand: operand };
      if (bridge) p.chain.bridge = true;
      if (light) p.chain.light = true;
      if (bridge || light) p.quick = true;
      if (t) p.tier = t;
      ch.lo = op; ch.lb = code < 0 ? code : parseVal(operand); ch.lf = fh; ch.ls = p.skill;
      if (st.pl) { var pr0 = probeFor(st, false); if (pr0 && pr0.id === p.skill) unlock(st, p.skill); }
      ch.v = p.answer.text; ch.ops = (ch.ops + op).slice(-3);
      if (ch.hv.indexOf(fh) < 0) ch.hv.push(fh);
      ch.hv.push(rh);
      if (ch.hv.length > 60) ch.hv = ch.hv.slice(-60);
      ch.ub.push(op + operand); if (ch.ub.length > 12) ch.ub.shift();
      ch.n++;
      ch.ll = bridge || light ? 0 : Math.min(9, ch.ll + 1);
      ch.sd = !g5 && sameDecade(fh, rh) ? ch.sd + 1 : 0;
      ch.dc = rh % 100 ? ch.dc + 1 : 0;
      ch.ro = g5 && !bridge && !light && ch.lb > 0 && readOnly5(fh, op, ch.lb) ? 1 : 0;
      u.f = from;
      issued(st, p, tier, u);
      return p;
    }
    var breath = needBreath(st);
    if (breath && tier === 'review') return null;
    if (breath) { st.bq = (st.bq | 0) + 1; u.b = 1; }
    // 期限の来た復習で、ちょうど from から続けられるものがあれば使う
    if (!breath && (tier === 'review' || tier === 'auto' || tier === 'core')) {
      for (i = 0; i < st.srs.length; i++) {
        it = st.srs[i];
        if (it.ok || hard[it.k] || !isDue(st, it, now) || !DEF[it.s].chainable || DEF[it.s].track !== st.grade) continue;
        if (tier !== 'review' && it.b !== 0) continue;
        m = CHAIN_RE.exec(it.k);
        if (!m || (!fresh && parseVal(m[1]) !== h)) continue;
        p = fromItem(it);
        if (p.answer.keys.length > maxKeys || parseVal(p.answer.text) == null) continue;
        c0 = { op: m[2], b: parseVal(m[3]), r: parseVal(p.answer.text) };
        s0 = legal(parseVal(m[1]), c0, cx0);
        if (!s0 || s0.light || ch.ops === m[2] + m[2] + m[2]) continue;
        return finish(p, m[2], m[1], m[3], null);
      }
      if (tier === 'review') return null;
    }
    if (fresh && st.recent.length) hard[st.recent[st.recent.length - 1]] = 1;
    var t = tier === 'auto' ? (breath ? 'sure' : autoTier(st, now, rng)) : tier;
    if (t === 'review') t = 'core';
    var P2 = pools(st), fit = chainFit(st, P2, breath ? 'sure' : t), easyish = breath || t === 'sure' || t === 'easy';
    var last = ch.ops.slice(-1), last2 = ch.ops.slice(-2, -1), fluent = {};
    for (i = 0; i < P2.E.length; i++) fluent[P2.E[i].id] = 1;

    // 次の手は、ちがう層（sure / easy を交互に、など）で頼まれるかもしれない。
    // 先読みでは「いちばん確実な層（sure）でも続けられる手」だけを数える
    var fitS = breath || t === 'sure' ? fit : chainFit(st, P2, 'sure');
    function fitOf(s, c, F) {
      var f = F[s.id] || 0;
      if (c.bridge) return Math.max(f, 0.4);
      if (!s.light) return f;
      // 息つぎの手は少なめに。考えさせたい層（core / hard）ではもっと少なく。小2は、何十の計算ができる子にだけ
      return g5 ? (easyish ? 0.09 : 0.06) : (f || (F[c.op === P ? 'add_tens' : 'sub_tens'] ? 0.4 : 0)) * 0.6;
    }
    var md = !g5 && !st.pl && kukuSolid(st);
    function cands(hh, fam, lite) { return g5 ? chainCands5(hh, rng, lite) : chainCands2(hh / 100, fam, !easyish, fit, lite, md); }
    function niceOf(hh, r, fam) { return g5 ? nice5(hh, r) : nice2(hh / 100, r / 100, fam); }
    // 先読み：その数から続けられる手を、演算の種類で数える（cap まで）。行き止まりになる手・1本道になる手を選ばないため。
    // 同じ演算が3回つづいたあとの4回目は数えない。小数からは、整数にもどる手だけを数える（小数に入ったら、もどれること）。
    // depth = 2 なら「続けた先でも、もう1手つづけられる手」だけを数える
    function contCount(hh, cx, fam, cap, depth) {
      var o = cx.ops, ban = o.length >= 3 && o[0] === o[1] && o[1] === o[2] ? o[2] : '', needInt = g5 && hh % 100 !== 0;
      var n = 0, seen = {}, pass, cs, j, c, s, k;
      for (pass = 0; pass < (g5 ? 1 : 2) && n < cap; pass++) {
        cs = cands(hh, fam, pass === 0);
        for (j = 0; j < cs.length && n < cap; j++) {
          c = cs[j]; k = c.op;
          if (seen[k] || c.op === ban || (needInt && c.r % 100)) continue;
          s = legal(hh, c, cx);
          if (!s || !(fitOf(s, c, fit) > 0) || !(fitOf(s, c, fitS) > 0) || niceOf(hh, c.r, fam) < 0.1) continue;
          if (depth > 1 && !contCount(c.r, after(cx, hh, c, s), fam, 1, depth - 1)) continue;
          seen[k] = 1; n++;
        }
      }
      return n;
    }
    // この連鎖で、そのスキルの手をもう何回使ったか（出題の記録の末尾から数える）
    var used = {}, tail = st.ls.slice(-Math.min(ch.n, LS_MAX));
    for (i = 0; i < tail.length; i++) used[tail[i]] = (used[tail[i]] || 0) + 1;
    var tensRun = 0;                 // 直前まで「何十の計算」の手が何手つづいているか
    for (i = tail.length - 1; i >= 0 && (tail[i] === 'add_tens' || tail[i] === 'sub_tens'); i--) tensRun++;
    function weigh(hh, fam, cx) {
      var cs = cands(hh, fam, false), out = [], j, c, s, id, f, n, key, w, it2, cx1, cn;
      for (j = 0; j < cs.length; j++) {
        c = cs[j];
        s = legal(hh, c, cx);
        if (!s) continue;
        id = s.id; f = fitOf(s, c, fit);
        if (!f) continue;
        if (sameRun(st, id) >= 2) f *= sameRun(st, id) >= 3 ? 0.03 : 0.15;   // 同じスキルの手を3つ続けない（連鎖の前の問題も数える）
        else if (used[id] && !c.bridge) f *= g5 ? (used[id] >= 2 ? 0.15 : 0.4) : (used[id] >= 2 ? 0.3 : 0.6);   // 1本の連鎖が同じスキルの手ばかりにならないように
        if (ch.ub.indexOf(c.op + (c.sh || hs(c.b))) >= 0) f *= 0.25;                                 // 同じ「×0.5」「+9」を1本の連鎖でくり返さない
        if (crowded(st, id)) f *= 0.06;               // 1回のプレイの4分の1をこえたスキルの手は、ほかに手があれば選ばない
        n = niceOf(hh, c.r, fam);
        if (n < 0.1) continue;                         // きたない数・答えが 1 になる手は捨てる
        if (!g5 && decadeSeen(cx.hv, c.r, hh)) n *= 0.25;
        key = c.key || hs(hh) + c.op + hs(c.b);
        // わり切れない整数どうしのわり算は、ふつうの問題と同じく「小数で」と指定する（「あまり」で答えようとして迷わないように）
        if (g5 && id === 'dec_div' && hh % 100 === 0 && c.b % 100 === 0) key += '|小数で';
        if (hard[key]) continue;
        w = c.w * f * n;
        if (!g5 && (id === 'add_10' || id === 'sub_10') && (fluent[id] || md && eff(st.skills[id], DEF[id].T) >= 1 || st.sk && st.sk[id] >= 7)) w *= md ? 0.15 : 0.4;          // 「10までの計算」は、もう流暢なら・この回にもう7問出ていたら、少なめに（九九が固まった子には もっと少なく。目安より遅い子は「流暢」にならないので、正確なら（★1）へらす）
        if (g5 && !s.light && (ch.ro || cx.ll < 1) && readOnly5(hh, c.op, c.b)) w *= 0.1;   // 「読むだけ」の手を続けない
        // 小2：「かけ算 → ひいて1けたへ → かけ算 → ひいて1けたへ」の交互にしない（48−44=4 のような、もどるためだけのひき算が続く）
        if (!g5 && c.op === M && hh > 1000 && c.r <= 900 && ch.ops === X + M + X) w *= 0.08;
        // 小2：何十の計算（30+50 → 80−60 → 20+30）ばかり続けない
        if (!g5 && !c.bridge && tensRun && (id === 'add_tens' || id === 'sub_tens')) w *= tensRun >= 2 ? 0.05 : 0.35;
        if (inLast(st.recent, key, 30)) w *= 0.15;
        it2 = srsFind(st, key);
        if (it2) w *= easyish ? (quietOk(st, it2, now) ? 5 : 0) : isDue(st, it2, now) ? 5 : 0.3;
        if (!(w > 0)) continue;
        cx1 = after(cx, hh, c, s);
        cn = contCount(c.r, cx1, fam, 3, 1);
        if (cn < 2) w *= g5 ? 0.3 : 0.5;              // 次に使える演算が1種類しかない数（たすだけ・ひくだけ）へは、あまり行かない
        else if (cn < 3 && g5) w *= 0.7;
        out.push({ op: c.op, b: c.b, r: c.r, id: id, key: key, sh: c.sh, ans: c.ans, w: w, bridge: !!c.bridge, light: s.light && !c.bridge,
          cont: cn > 0, cx: cx1, same: !g5 && sameDecade(hh, c.r), dec: g5 && c.r % 100 !== 0, odd: g5 && odd3(c.r) });
      }
      return out;
    }
    // 候補をしぼる。上から順に「ほかに手があるかぎり」落とす
    function prune(list) {
      var a;
      if (ch.ops.length >= 3 && ch.ops === last + last + last) list = list.filter(function (c) { return c.op !== last; });   // 同じ演算は3回まで（これは必ず）
      if (sameRun(st, st.ls[st.ls.length - 1]) >= 3) { a = list.filter(function (c) { return c.id !== st.ls[st.ls.length - 1]; }); if (a.length) list = a; else if (sameRun(st, st.ls[st.ls.length - 1]) >= 4) list = []; }      // 同じスキルが3問つづいたら、ほかの手。4問つづいて ほかに手が無ければ、連鎖を切る
      a = list.filter(function (c) { return c.cont; }); if (a.length) list = a;                     // 次の手がなくなる手（行き止まり）
      if (ch.sd >= 1) { a = list.filter(function (c) { return !c.same; }); if (a.length) list = a; }   // 小2：同じ十の位の中を行ったり来たり
      if (g5 && odd3(h)) { a = list.filter(function (c) { return !c.odd; }); if (a.length) list = a; }       // 小5：3けたの半端な数（447）に いつづけない
      if (g5 && ch.dc >= 2) { a = list.filter(function (c) { return !c.dec; }); if (a.length) list = a; }   // 小5：小数が2手つづいたら整数にもどる
      else if (g5 && ch.dc >= 1) list.forEach(function (c) { if (c.dec) c.w *= 0.4; });
      return list;
    }
    function choose(list) {
      var by = {}, ops = [], ow = [], j, x, o;
      for (j = 0; j < list.length; j++) { x = list[j]; if (!by[x.op]) { by[x.op] = { s: 0, l: [] }; ops.push(x.op); } by[x.op].s += x.w; by[x.op].l.push(x); }
      for (j = 0; j < ops.length; j++) {
        o = ops[j];
        ow.push(Math.sqrt(by[o].s) * (g5 && (o === P || o === M) ? 0.5 : 1) * (o === last ? (o === last2 ? 0.04 : 0.3) : 1));       // 同じ演算ばかり続けない
      }
      o = by[ops[wpkIndex(rng, ow)]];
      return o.l[wpkIndex(rng, o.l.map(function (x) { return x.w; }))];
    }

    var list = null, k, fam = ch.f, start;
    if (fresh && easyish && !st.pl) {                    // 連鎖の出だしを、期限の来た問題にする（静かな復習）
      var qs = [];
      for (i = 0; i < st.srs.length; i++) {
        it = st.srs[i];
        if (hard[it.k] || !fit[it.s] || !DEF[it.s].chainable || !quietOk(st, it, now)) continue;
        m = CHAIN_RE.exec(it.k);
        if (m && parseVal(m[1]) != null) qs.push([it, m]);
      }
      if (qs.length && rng() < 0.6) {
        k = Math.floor(rng() * qs.length); it = qs[k][0]; m = qs[k][1];
        p = quietBuild(it, maxKeys);
        c0 = p && parseVal(p.answer.text) != null ? { op: m[2], b: parseVal(m[3]), r: parseVal(p.answer.text) } : null;
        s0 = c0 ? legal(parseVal(m[1]), c0, cx0) : null;
        if (s0 && s0.id === it.s && !s0.light) {
          ch.f = g5 ? '' : (m[2] === X || m[2] === D ? 'md' : 'as');
          return finish(p, m[2], m[1], m[3], t);
        }
      }
    }
    if (fresh) {
      for (k = 0; k < 30 && !(list && list.length); k++) {
        start = chainStart(st, rng, fit, t, k);
        h = start.h; fam = start.f;
        list = prune(weigh(h, fam, cx0));
        if (k < 20 && list.length && !list[0].cont) list = null;      // 1手で行き止まりになる出だしは選び直す
      }
      ch.f = fam;
    } else {
      if (!g5 && !fam) {
        var v0 = h / 100;
        fam = v0 <= 9 && hasMul(fit) && rng() < 0.4 ? 'md' : 'as';
        ch.f = fam;
      }
      list = prune(weigh(h, fam, cx0));
    }
    if (!list || !list.length) return null;
    // 選んだ手の2手先まで見て、行き止まりに入る手なら選び直す（ほかに手があるかぎり）
    var x = choose(list), d, tries = 0;
    while (list.length > 1 && x.cont && tries++ < 6 && !contCount(x.r, x.cx, fam, 1, 2)) { list.splice(list.indexOf(x), 1); x = choose(list); }
    d = DEF[x.id];
    p = build(d, x.ans != null ? [x.key, x.ans] : x.key);
    return finish(p, x.op, hs(h), x.sh || hs(x.b), t, x.bridge, x.light, x.b);
  }
  function hasMul(fit) { for (var a = 2; a <= 9; a++) if (fit['mul_' + a]) return true; return false; }
  function chainStart(st, rng, fit, t, k) {
    var a, b, opts = [], w = [], x = rng(), easyish = t === 'sure' || t === 'easy';
    if (st.grade < 5) {
      if (hasMul(fit) && x < (!st.pl && kukuSolid(st) ? 0.6 : 0.45)) {
        for (a = 2; a <= 9; a++) if (fit['mul_' + a]) { opts.push(a); w.push(fit['mul_' + a]); }
        a = wpk(rng, opts, w);
        if (fit.div_basic && rng() < 0.5) { b = ri(rng, 2, 9); return { h: a * b * 100, f: 'md' }; }       // わり算から始まる連鎖（56÷7 → ×3 → …）
        return { h: a * 100, f: 'md' };
      }
      x = rng();
      // 1けたから始めるのは少しだけ（小さい数の ±1 けたばかりになるので）。うまく続かなければ 1けたも試し、範囲も広げる
      if ((easyish && k < 3 && x < 0.25) || (k >= 3 && k % 2 === 1)) a = ri(rng, 2, 9);
      else if (x < 0.85) a = nonRound(rng, 11, k < 3 ? 60 : 99);
      else a = ri(rng, 1, 9) * 10;
      return { h: a * 100, f: 'as' };
    }
    if (x < (k < 3 ? 0.35 : 0.2)) return { h: ri(rng, 2, 9) * 100, f: '' };
    if (x < 0.55) return { h: pk(rng, [12, 15, 16, 18, 20, 24, 25, 30, 32, 35, 36, 40, 45, 48, 50, 60, 72, 75, 80]) * 100, f: '' };      // 割合・分数・25 の手が続けられる数
    if (x < 0.75) return { h: ri(rng, 11, k < 3 ? 60 : 99) * 100, f: '' };
    if (x < 0.87) return { h: pk(rng, [100, 120, 150, 200, 240, 250, 300, 360, 400, 480, 500, 600, 720, 800, 900, 1000]) * 100, f: '' };
    return { h: pk(rng, [50, 150, 250, 80, 120, 360, 480, 25, 720, 240]), f: '' };
  }

  // ============================================================ 目安（par）と結果の記録

  // 考えた時間。1打目だけ先に押して途中で考えても速く見えないよう、打つ時間は 1キー間隔あたり keyMs×2 までしか認めない
  function thinkOf(st, nKeys, ms, first) {
    var typing = st.keyMs * (nKeys - 1);
    if (typeof first === 'number' && first >= 0 && first <= ms) return Math.max(first, ms - 2 * typing);
    return Math.max(ms - typing, ms * 0.4);
  }
  // その子ぜんたいの速さ：考える時間が流暢の目安の何倍か（1.0＝目安どおり。ゆっくりな子は 2〜3）
  function paceOf(st) { return st.pc >= 0.3 && st.pc <= 5 ? st.pc : 1; }
  // そのスキルで、この子が1問にかけそうな時間（考える＋打つ）
  function expectMs(st, d) { var s = st.skills[d.id]; return (s && s.c >= 3 ? s.ms : Math.max(1, paceOf(st)) * d.T) + st.keyMs * d.tk; }
  // ---- 重い問題の間あけ（ゆっくりな子が 20 秒ずつ何問も続けて固まらないように）
  // 「重い」の境目は 12 秒。目安の 1.6 倍をこえてゆっくりな子は、その子の速さに合わせて 16.8 秒まで上げる（何でも「重い」にならないように）。
  // はたらくのは、ぜんたいの速さ pc が目安の 1.3 倍以上の子だけ。1.1 倍からにすると、「基本は速いが分数だけ苦手」な小5にもはたらき、
  // 苦手な分数の練習が 2 割へって ★2 が 2〜3 日おくれた（遅い役への効きめは 1.1 倍でも 1.3 倍でも同じ）
  var LONG_MS = 12000, LONG_GAP = 3, LONG_WANT = 6, SLOW_PACE = 1.3;
  function longMs(st) { return LONG_MS * clamp(paceOf(st) / 1.6, 1, 1.4); }
  function longFor(st, d) { return expectMs(st, d) > longMs(st); }
  function slowPace(st) { return paceOf(st) >= SLOW_PACE; }
  // いま出してよい問題の時間の上限：重い問題（st.hv ＝ それに答えた時点の通し番号）のすぐ次は 8 秒まで、そのあと2問は 12 秒まで
  function limitNow(st) { var k = st.hv > 0 ? st.seq - st.hv : 99; return k >= LONG_GAP || !slowPace(st) ? Infinity : k === 0 ? longMs(st) * 2 / 3 : longMs(st); }
  // まだ開いていないスキルを、この子が解くのにかかりそうな時間
  function newMs(st, d) { return Math.max(1, paceOf(st)) * d.T + st.keyMs * d.tk; }
  // つまずいているスキル：何度やっても半分ほどしか合わない。くり返すより、量をしぼって少しずつ
  function struggling(st, d) { var s = st.skills[d.id]; return !!s && s.n >= 8 && s.acc < 0.55; }
  // 考える時間の「しんそく」ライン。記録が5問未満なら null（ゆるい固定値を使う）
  function lineOf(st, s, d) { return !s || s.c < 5 ? null : Math.max(d.T, s.ms * st.sc); }
  function nKeysOf(problem, d) { return problem && problem.answer && problem.answer.keys ? problem.answer.keys.length : Math.round(d.tk); }

  // まだ記録の少ないスキル（きれいな正解が5問未満）で、この子がかけそうな「考える時間」。
  // その子ぜんたいの速さ（pc）から出し、そのスキルの記録が1〜4問あれば、その分だけ本人の値に寄せる（5問で本人の中央値につながる）
  function guessMs(st, s, d) {
    var g = paceOf(st) * d.T, c = s ? Math.min(5, s.c | 0) : 0;
    return c > 0 && s.ms > 0 ? (c * s.ms + (5 - c) * g) / 5 : g;
  }

  function par(st, problem) {
    var d = (problem && DEF[problem.skill]) || TRACK[st.grade][0], s = st.skills[d.id];
    var n = nKeysOf(problem, d), rest = st.keyMs * (n - 1), line = lineOf(st, s, d);
    // 「最初の1打まで」には1打目の指の動きが入っているので、合計は ＋(キー数−1) 打ぶん。二重に数えると S が出すぎる
    // ゆるい目安（流暢の目安の1.6倍）。ぜんたいにゆっくりな子は、その子の速さ（pc）に合わせる。
    // 第4版：しんそくの判定（T）に使うのは、生まれてはじめての数問（pc がまだ測れていない st.pn < 8 の間）だけ。
    // 助けの時刻（assistAt / revealAt）は、いまもこの値から出す（新しいスキルで、考えている最中に光らせないため）
    var loose = (st.pn | 0) >= 8 ? Math.max(1.6, 0.9 * paceOf(st)) : 1.6;
    var slack = Math.round(line == null ? (loose > 1.6 ? d.T * loose + rest : (d.T + rest) * 1.6) : line + rest);
    // しんそくライン：本人の記録があればその中央値×係数、まだ無ければ「その子ぜんたいの速さ」×係数（どちらも下限は流暢の目安）。
    // 記録の無いスキルをいつまでも 1.6 倍で判定すると、はじめの数プレイは何をしても S になり、記録がたまるほど S が減って見える
    var T = line == null && (st.pn | 0) >= 8 ? Math.round(Math.max(d.T, guessMs(st, s, d) * st.sc) + rest) : slack;
    // 連鎖のつなぎ・息つぎの手（42−40, 141−5）は、帰属先のスキルの目安（3けたのひき算なら 6秒）だと何をしても「しんそく」になる。
    // 短い固定の目安にする
    var easyStep = !!(problem && problem.chain && (problem.chain.bridge || problem.chain.light));
    // 短い固定の目安にする。ただし、ぜんたいにゆっくりな子には、その子の速さ（pc）ぶんだけのばす（下限は固定値）。
    // 固定のままだと、目安の 1.8 倍かかる子は つなぎ・息つぎの手で S が 5% しか出ない（手応えは本人基準、の決まりに合わない）。
    // 助けの時刻は今までどおり固定値から出す
    if (easyStep) {
      slack = Math.round(STEP_STD[d.track] + rest);
      T = (st.pn | 0) >= 8 ? Math.round(STEP_STD[d.track] * Math.max(1, paceOf(st) * st.sc) + rest) : slack;
    }
    // 覚える型は早めに助ける。手順型は考えている最中に光らせない（上限は、ゲームの「20秒で一時停止」より手前）
    // ゆっくりな子は、その子の速さに合わせて待つ（まだ考えている最中に光らせると「できない子」あつかいになる）
    var own = Math.max(slack, (line == null ? paceOf(st) * d.T : s.ms) + rest), slowKid = own > 1.5 * (d.T + rest);
    var assistAt = Math.round(easyStep ? clamp(3 * slack * clamp(paceOf(st), 1, 2), 6000, 12000) : d.recall ? clamp(2.2 * own, 4500, slowKid ? 15000 : 10000) : clamp(2.5 * own, 8000, 17000));
    if (st.tot.n < 8 && !easyStep) assistAt = Math.max(assistAt, 12000);       // 生まれてはじめての8問は、キーをさがす時間がいる。助けを急がない
    var revealAt = Math.round(Math.min(assistAt + clamp(0.8 * slack, 2500, 5000), 19500));
    // std / w は、その子の状態によらない（同じ問題なら、だれに対しても同じ値）。スコアの重みはこちらを使う
    var std = stdOf(d, n, easyStep);
    return { T: T, typeMs: Math.round(st.keyMs * n), assistAt: assistAt, revealAt: revealAt, std: std, w: weightOf(std) };
  }

  var LIGHT_DAYS = 14, LIGHT_MAX = 12;       // 軽い項目を持ちこす日数と数
  var CL_MAX = 300;                          // こくふくの一覧（summary().cleared）に残す数。30 だと5週間ほどで頭打ちになり、ほしぞらの星座がそれより増えなかった
  var GAP = [0, 0, 1, 3, 7, 16];
  // 卒業の箱（ゴール）：この箱で正解したら「こくふく」。得意なスキルの たまたまのミスは箱3、ほかは箱4。復習でまちがえるたびに1つ遠くなる（最大5）
  function goalOf(it) { return it.g >= 2 && it.g <= 5 ? it.g : it.m > 1 ? 5 : 4; }
  // つぎに正解したら「こくふく」か／「こくふく」まで あと何回正解すればよいか
  function lastStep(it) { return !it.ok && !it.lt && it.b >= 1 && it.b >= goalOf(it); }
  function leftOf(it) { return it.b === 0 ? Math.max(1, goalOf(it) - (it.rb || 1) + 1) + 1 : Math.max(1, goalOf(it) - it.b + 1); }
  var BASE_AFTER = 16;               // baseMs（のびポイントのもと）を決めはじめるのは、通算でこの問題数から
  var HL_MIN = 4, HL_GAIN = 0.9;     // 「はやく なった」と言う条件：その日の正解が4問以上・きのうまでの いちばん速かった日の 0.9 倍より速い
  var BASE_MAX = 120000;             // baseMs の上限（保存データがこわれて とても大きい数になっていたら入れ直す）
  function box0Slot(st) {            // 同じセッション内で 3〜6 問あと。ほかの項目と重ならない所を選ぶ
    var used = {}, c = [], i, q;
    for (i = 0; i < st.srs.length; i++) if (st.srs[i].b === 0 && st.srs[i].q !== undefined) used[st.srs[i].q] = 1;
    for (i = 3; i <= 6; i++) if (!used[st.seq + i - 1]) c.push(st.seq + i - 1);
    if (c.length) return c[Math.floor(srand(st) * c.length)];
    q = st.seq + 6;
    while (used[q]) q++;
    return q;
  }
  function schedule(st, it, box, now) {
    it.b = box; it.t = now;
    delete it.q; delete it.ss; delete it.d;
    delete it.e;
    if (box === 0) { it.q = box0Slot(st); it.ss = st.sess; it.e = Math.min(it.q, st.seq + 2); }
    else if (box === 1) it.ss = st.sess;
    else it.d = dayStart(now) + GAP[box] * DAY;
  }
  // まちがえてはいないが時間切れで答えが出た問題：同じ日には出さず、1日後 → まだ時間切れなら 3日後 → 7日後。箱は 2 のまま（できるようになった印は付けない）
  function later(st, it, now) {
    it.tl = Math.min(3, (it.tl | 0) + 1);
    schedule(st, it, 2, now);
    it.d = dayStart(now) + [1, 3, 7][it.tl - 1] * DAY;
  }
  function needsAns(problem) {       // 計算で出せない答え（□・文字入りの式）は覚えておく
    var parts = problem.parts || tokenize(String(problem.key).split('|')[0]), i;
    for (i = 0; i < parts.length; i++) if (parts[i].t === 'b' || parts[i].t === 'x' || (parts[i].t === 'op' && parts[i].v === '=')) return true;
    return false;
  }
  function dropItem(st, it) { var i = st.srs.indexOf(it); if (i >= 0) st.srs.splice(i, 1); }
  function worstOf(list) {           // いちばん箱が高い（＝いちばん定着している）項目
    var b = null, i;
    function h(x) { return x.b + (x.ok ? 10 : 0); }          // 卒業ずみ（見守り中）の項目を先に
    for (i = 0; i < list.length; i++) if (!b || h(list[i]) > h(b) || (h(list[i]) === h(b) && (list[i].t || 0) < (b.t || 0))) b = list[i];
    return b;
  }
  function addItem(st, problem, d, box, light, now, good) {
    var it = { k: problem.key, s: d.id, b: box, m: 1, g: good ? 3 : 4 }, same;
    if (needsAns(problem)) it.a = problem.answer.text;
    if (light) it.lt = 1;
    if (!d.recall) {                 // 手順型は1スキル6項目まで（ボス専用のスキルは2項目まで）
      same = st.srs.filter(function (x) { return x.s === d.id; });
      if (same.length >= (d.hardOnly ? 2 : 6)) dropItem(st, worstOf(same));
    }
    if (st.srs.length >= 300) dropItem(st, worstOf(st.srs));
    st.srs.push(it);
    schedule(st, it, box, now);
    return it;
  }

  var FACT_KEYS = {};
  (function () { for (var id in FACTS) FACTS[id].forEach(function (g) { FACT_KEYS[keyOfG(g)] = 1; }); })();

  // 「よそ見」と言ってよい式か：そのスキルが安定していて（8問以上・正答率 85% 以上・直近の4分の3が 本人の中央値の 1.6 倍以内）、
  // その式も前に 速く正しく答えている。10までの計算は5問解いて正確なら、×1 は、はじめての式でも同じに見る（式ごとに覚えるものではないので）
  var SLOW_BIG = 2.4;                // 「極端に遅い」：その子のふだんの速さの何倍から、1回で復習に入れるか
  var YO_DAYS = 30, YO_EASY = { add_10: 1, sub_10: 1, comp_10: 1, mul_1: 1 };
  function steadyFact(st, s, d, key) {
    var f = st.facts[key], lim = 1.6 * s.ms, easy = !!YO_EASY[d.id];
    if (!d.recall || s.n < (easy ? 5 : 8) || s.c < (easy ? 4 : 6) || s.acc < 0.85) return false;
    if (!easy && s.recent.filter(function (x) { return x <= lim; }).length < s.recent.length * 0.75) return false;
    if (!f) return easy || /^(1\u00d7\d|\d\u00d71)$/.test(key);
    return f[2] >= 80 && !(f[1] > 1.5 * Math.max(d.T, s.ms));      // もともと遅い式は「よそ見」と言わない
  }

  function report(st, problem, result) {
    result = result || {};
    var now = nowOf(result.now);
    var res = { rank: null, slow: false, firstTry: false, skillUp: [], unlocked: [], review: null, addedToReview: null, pb: false, parBefore: null, parAfter: null };
    var d = problem && DEF[problem.skill];
    if (!d) return res;
    touch(st, now);
    var nKeys = nKeysOf(problem, d), misses = Math.max(0, result.misses | 0), revealed = !!result.revealed, assisted = !!result.assisted;
    var quick = !!result.quickFix && misses <= 1 && !revealed && !assisted;
    var clean = misses === 0 && !revealed && !assisted;
    var ms = typeof result.ms === 'number' && isFinite(result.ms) && result.ms >= 0 ? result.ms : null;
    var noTime = !!result.noTime || ms == null;
    if (!noTime && ms > 60000 && ms > 10 * (d.T + st.keyMs * nKeys)) noTime = true;        // 席をはなれた等
    if (!noTime && ms < 120) noTime = true;                                                // 人には出せない速さ（計時の不具合）を記録にしない
    var think = noTime ? null : thinkOf(st, nKeys, ms, result.firstKeyMs);
    var s = rec(st, d.id), P0 = par(st, problem), line0 = lineOf(st, s, d), di = dayIndex(now), i;
    var bridge = !!(problem.chain && (problem.chain.bridge || problem.chain.light));      // 連鎖の「つなぎ」「息つぎ」の1手は、スキルの記録に数えない

    st.seq++;
    // よそ見：もう安定して速くできる「覚える型」の式（と、連鎖のつなぎ・息つぎ）で、まちがえずに1回だけ極端に遅かった・助けや答えが出た。
    // その1回は「にがて」にも、正答率・速さの記録にも入れない（それまでの「安定」を、この1問をのぞいた記録で見る）。同じ式で2回目は記録に入れる：
    // 助けや答えが出たなら いままでどおり復習へ。遅かっただけなら、下の slowIn の決まり（ふだんの 2.4 倍をこえたか、その式の記録そのものが遅くなってきたら復習へ）
    var usualMs = s.c >= 5 ? s.ms : paceOf(st) * d.T;           // この子が、このスキルに ふだん かける（考える）時間
    var slowNow = !!d.recall && !bridge && think != null && (s.c >= 5 || (st.pn | 0) >= 8 && !LANE[d.id]) && think > Math.max(2.2 * d.T, usualMs * 1.8);
    var idle = misses === 0 && (slowNow || assisted || revealed) && !problem.review && !srsFind(st, problem.key) && (bridge ? accOf(st, d) >= 0.8 : steadyFact(st, s, d, problem.key));
    if (idle) {
      if (!isObj(st.yo)) st.yo = {};
      if (st.yo[problem.key] !== undefined && di - st.yo[problem.key] <= YO_DAYS) { idle = false; delete st.yo[problem.key]; } else st.yo[problem.key] = di;
    }
    if (idle) res.idle = true;
    // 遅かっただけの式（まだ安定していないスキルなど）：ふだんの 2.4 倍をこえたら、その1回で復習へ。1.8〜2.4 倍は「印」だけ付け（st.yo）、30 日以内の2回目で復習へ
    // （その式の記録が もともと ふだんの 1.5 倍より遅ければ、待たずに1回目で）
    var slowIn = slowNow && !idle && misses === 0 && !revealed && !assisted, was = st.facts[problem.key];
    if (slowIn && !problem.review && !srsFind(st, problem.key) && !(think > Math.max(2.2 * d.T, SLOW_BIG * usualMs)) && !(was && was[1] > 1.5 * usualMs)) {
      if (!isObj(st.yo)) st.yo = {};
      if (st.yo[problem.key] !== undefined && di - st.yo[problem.key] <= YO_DAYS) delete st.yo[problem.key]; else { st.yo[problem.key] = di; slowIn = false; }
    }
    if (!noTime && ms > longMs(st)) st.hv = st.seq;
    if (!noTime && ms > LONG_MS) st.hl = Math.min(99, (st.hl | 0) + 1);      // この回で 12 秒をこえた問題の数（examTurn が見る）
    // 時間切れ：手順型を、まちがえずに考えているうちに答えが出た（17〜19.5秒）。計算ちがいではないので、正答率には半分だけ響かせ、不合格・出し直しの扱いも分ける
    var timeUp = revealed && misses === 0 && !bridge && !noTime && !d.recall && P0.revealAt >= LONG_MS;
    i = st.out.indexOf(problem.key); if (i >= 0) { st.out.splice(i, 1); dropUndo(st, problem.key); }
    res.firstTry = clean;
    st.mr = clean || quick || idle ? 0 : Math.min(9, (st.mr | 0) + 1);
    if (!st.mr) st.bq = 0;
    if (!st.td || st.td.d !== di) st.td = { d: di, up: [] };
    if (!bridge && s.dd !== di) {                                // きょうの出発点（のびの表示用）。hb＝きのうまでの「1日の終わりの速さ」で、いちばん速かったもの
      s.dd = di; s.dm = s.c >= 5 ? s.ms : 0; s.dc = s.c;
      if (s.dm > 0) s.hb = s.hb > 0 ? Math.min(s.hb, s.dm) : s.dm;
    }

    // ---- 速さ（本人基準）
    if (clean && !noTime) {
      res.rank = ms <= P0.T ? 'S' : ms <= 1.6 * P0.T ? 'A' : 'B';
      // 「遅かった」は本人のふだんの速さとくらべる。そのスキルの記録がまだ無いうちは、その子ぜんたいの速さ（pc）を使う
      // （ぜんたいにゆっくりな子の最初の数問が、かたっぱしから復習に入るのを防ぐ）
      // くらべる相手がまだ無いうち（そのスキルが5問未満で、全体でも8問未満）は「遅い」と決めない。横道のスキル（まだ習っていない わり算など）も、5問たまるまでは言わない
      res.slow = slowNow && !idle;
      if (!bridge && !idle && st.tot.n >= 8) {   // はじめの25問は平均、そのあとはゆっくり追う。生まれてはじめての8問は、画面になれる時間なので数えない
        st.pn = Math.min(999, (st.pn | 0) + 1);
        st.pc = Math.round((paceOf(st) + Math.max(0.04, 1 / st.pn) * (clamp(think / d.T, 0.3, 5) - paceOf(st))) * 1000) / 1000;
      }
      if (idle) { /* よそ見：しんそくの係数も動かさない */ }
      else if (line0 != null && line0 > d.T && !bridge) {                 // 本人基準の問題で S が3〜4割になるよう、係数（0.9）を少しずつ直す
        st.sr += 0.05 * ((res.rank === 'S' ? 1 : 0) - st.sr);
        if (st.sr > 0.42) st.sc = Math.max(0.8, st.sc - 0.002); else if (st.sr < 0.32) st.sc = Math.min(1, st.sc + 0.002);
      } else if (line0 != null) {                                    // 本人基準の問題が出ない間は、ゆっくり元にもどす
        st.sr += 0.01 * (0.35 - st.sr); st.sc += 0.003 * (0.9 - st.sc);
      }
      st.sr = Math.round(st.sr * 1000) / 1000; st.sc = Math.round(st.sc * 10000) / 10000;
      if (nKeys >= 2 && typeof result.firstKeyMs === 'number' && result.firstKeyMs >= 0 && result.firstKeyMs <= ms && problem.answer && problem.answer.type !== 'frac') {
        var iv = (ms - result.firstKeyMs) / (nKeys - 1);
        if (iv >= 60 && iv <= Math.max(1200, 2.5 * st.keyMs)) st.keyMs = Math.round(clamp(st.keyMs + 0.06 * (iv - st.keyMs), 150, 900));
      }
      if (!bridge) {
        if (s.best && think < s.best) res.pb = true;
        if (!s.best || think < s.best) s.best = Math.round(think);
      }
    }

    // ---- スキルの記録
    // 生まれてはじめての8問で助けが出ただけのものは、キーをさがしていた時間なので、正答率にも響かせない（ここで正答率が下がると、できる子の先の計算まで閉じる）
    var newHand = st.tot.n < 8 && assisted && misses === 0 && !revealed;
    var sample = clean || newHand ? 1 : quick ? 0.5 : (assisted && misses === 0 && !revealed) ? 1 - 1 / nKeys : timeUp ? 0.5 : 0;
    var old = s.stars;
    // もともと できていたスキルか（このミスを数える前の記録で見る。同じ式の前の成績が悪ければ「たまたま」とは言わない）
    var fk = st.facts[problem.key], good = eff(s, d.T) >= 1 && (s.n < 5 || s.acc >= 0.85) && !(fk && fk[0] >= 2 && fk[2] < 60);
    if (!bridge && !idle) {
      s.n++;
      s.acc += (s.n <= 10 ? 1 / s.n : 0.1) * (sample - s.acc);
      if (clean && think != null) {
        s.c++;
        s.recent.push(Math.round(think)); if (s.recent.length > 12) s.recent.shift();
        s.ms = Math.round(median(s.recent));
        s.mL = Math.round(s.mL ? s.mL + 0.05 * (think - s.mL) : think);
        // のびポイントのもと：はじめて安定して解けたときの速さ（きれいな正解が5回たまった時点の、直近5回の中央値）。一度決まったら動かさない。
        // 生まれてはじめての十数問は画面になれる時間なので、そこでは決めない（最初のスキルの「はじめ」が遅く出て、のびが水増しになる）
        if (!s.b0 && s.c >= 5 && st.tot.n >= BASE_AFTER) s.b0 = Math.max(1, Math.round(median(s.recent.slice(-5))));
      }
      s.last = now; s.lq = st.seq;
      s.stars = calcStars(s, d.T);
      if (s.stars > old) { res.skillUp.push({ id: d.id, stars: s.stars }); st.td.up.push([d.id, s.stars]); if (st.td.up.length > 20) st.td.up.shift(); }
      if (s.n <= 5 && sample < 1 && !quick) s.pp = 0;                       // 腕だめしの見立てがちがっていた
      else if (s.pp === 2 && s.c >= 3 && s.ms > d.T * 1.15) s.pp = 1;
      if (s.c >= 5) {                                                       // 本人ベストの更新 → 目安が縮んだことを知らせる
        if (!s.bm) s.bm = s.ms;
        else if (s.ms < s.bm * 0.97) {
          var before = Math.max(d.T, s.bm * st.sc), after = Math.max(d.T, s.ms * st.sc);
          if (after < before - 1) { res.parBefore = Math.round(before + st.keyMs * (nKeys - 1)); res.parAfter = Math.round(after + st.keyMs * (nKeys - 1)); }
          s.bm = s.ms;
        }
      }
    }

    // ---- 事実ごとの記録（九九の表など）
    if (FACT_KEYS[problem.key] && !idle) {
      var f = st.facts[problem.key] || (st.facts[problem.key] = [0, 0, 0, 0]);
      f[0]++;
      f[2] = Math.round(f[0] === 1 ? sample * 100 : f[2] + Math.max(0.3, 1 / f[0]) * (sample * 100 - f[2]));
      if (clean && think != null) f[1] = Math.round(f[1] ? f[1] + 0.35 * (think - f[1]) : think);
      f[3] = st.seq;
    }

    // ---- 直近の調子・日別の集計
    var easyTier = problem.tier === 'easy' || problem.tier === 'sure';
    if (!easyTier && !idle) {
      st.hist.push([clean || quick ? 1 : 0, clean && think != null ? Math.min(999, Math.round(think / d.T * 100)) : 0]);
      if (st.hist.length > 12) st.hist.shift();
    }
    var dk = dayStr(now), day = st.days[dk];
    if (!day) { day = st.days[dk] = [0, 0, 0, 0, 0, 0]; st.tot.days++; }
    day[0]++; st.tot.n++;
    if (clean) { day[1]++; st.tot.ok++; }
    if (clean && !noTime && !idle) {
      day[2] += Math.round(ms); day[3]++;
      if (easyTier && !problem.review) { day[4]++; day[5] += Math.round(ms); }
      // 目安（流暢ライン）の何倍かかったか。問題のむずかしさが変わっても比べられる
      if (!bridge) { day[6] = (day[6] || 0) + Math.min(400, Math.round(ms / (d.T + st.keyMs * (nKeys - 1)) * 100)); day[7] = (day[7] || 0) + 1; }
    }

    // ---- SRS
    var key = problem.key, it = srsFind(st, key);
    if (it && !inTrack(st, it) && d.track === st.grade) it.s = d.id;      // 学年を切り替える前の同じ問題（7×8 など）は、いまのスキルの項目として引きつぐ
    // 助けの出る時間には上限（17秒など。ゲームが20秒で一時停止するため）がある。時間のかかる型（2けた×2けた＝考えるだけで14秒）や
    // ゆっくりな子は、ふだんの速さで解いていても助けが先に出てしまう。それは「固まった」のではないので、まちがい扱いにせず「遅かった」と同じに扱う
    // 生まれてはじめての8問で助けが出たのも、画面になれていないだけなので同じ扱い
    var usual = (s.c >= 5 ? Math.max(d.T, s.ms) : Math.max(1, paceOf(st)) * d.T) + st.keyMs * (nKeys - 1);
    var soft = assisted && misses === 0 && !revealed && !bridge && (usual * 1.6 > P0.assistAt || st.tot.n <= 8);
    var light1 = misses === 1 && !revealed && !assisted && !quick, heavy = misses >= 2 || revealed || (assisted && !soft);
    if (idle) { /* よそ見1回：復習には入れない */ }
    else if (it) {
      var due = !!problem.review || isDue(st, it, now);
      if (problem.review && lastStep(it)) st.gs = st.sess;
      if (clean || soft) {
        if (!due) { /* 期限前にたまたま出て正解 → 何もしない */ }
        // 正解だが遅い → 同じ箱でもう一度。ただし1つの箱で1回だけ（2回目も遅ければ、正解は正解として先へ進める）。
        // ぜんたいにゆっくりな子の項目が同じ箱を回りつづけて、復習の山が育つのを防ぐ
        else if ((res.slow || soft) && !it.sl) { it.sl = 1; schedule(st, it, it.b, now); res.review = { cleared: false, box: it.b, up: false }; }
        else if (it.lt) { dropItem(st, it); res.review = { cleared: false, box: 0, up: false, light: true, done: true }; }
        else {
          var nb = it.b === 0 ? (it.rb || 1) : it.b + 1;
          if (it.b === 0 && nb === 1 && it.ss && it.ss !== st.sess) nb = 2;     // 同じ回に出せず、次の回に出て正解した：箱1（次の回）の分も済んだ
          delete it.rb; delete it.sl;
          if (!it.ok && nb > goalOf(it)) {                 // 卒業（こくふく）。間隔はそのまま、箱5の次まで見守る（印は付けない）
            if (nb > 5) dropItem(st, it); else { it.ok = 1; schedule(st, it, nb, now); }
            st.cl = st.cl.filter(function (x) { return x[0] !== key; });
            st.cl.push([key, problem.text || key, dk]); if (st.cl.length > CL_MAX) st.cl.shift();
            res.review = { cleared: true, box: 6, up: true };
          } else if (nb > 5) { dropItem(st, it); res.review = { cleared: false, box: 6, up: true }; }      // 見守りも終わり
          else {
            if (it.m === 1 && !it.ok && it.g !== 2) {
              // はじめての1つだけは、あくる日の正解（箱2）で「こくふく」にする：なにが起きるのかを、最初の1週間のうちに見せる
              if (nb === 2 && !st.cl.length && !st.srs.some(function (x) { return x.g === 2; })) it.g = 2;
              else if (good) it.g = 3;                     // このスキルが（いまは）できていて、復習では1度もまちがえていない
            }
            schedule(st, it, nb, now); res.review = { cleared: false, box: nb, up: true, left: leftOf(it) };
          }
        }
      } else if (quick) {
        if (due) { schedule(st, it, it.b, now); res.review = { cleared: false, box: it.b, up: false }; }
      } else if (timeUp) {                                 // まちがえてはいない（時間切れ）：何日かあけて、もう一度だけ出す。遠くなる印（m・g）は付けない
        if (it.lt && pileOf(st, now) <= pileCap(st, true)) { delete it.lt; res.addedToReview = 'days'; }
        delete it.rb; delete it.fc; delete it.fs;
        later(st, it, now); res.review = { cleared: false, box: it.b, up: false };
        if (it.lt) res.addedToReview = 'session';
      } else if (it.lt && it.m < 4 && pileOf(st, now) > pileCap(st, misses === 0 && !revealed)) {
        // 出し直しでもだめだった。ふつうは日をまたぐ復習に上げるが、山が大きいときは積み増さず、軽いまま次の回へ回す（あわせて4回まで）
        it.m++; schedule(st, it, 1, now);
        res.review = { cleared: false, box: 1, up: false, light: true }; res.addedToReview = 'session';
      } else if (it.lt && pileOf(st, now) > pileCap(st, misses === 0 && !revealed)) {
        dropItem(st, it); res.review = { cleared: false, box: 0, up: false, light: true, done: true };
      } else {                                            // 復習でミス → 同じプレイ内にもう一度。そのあとは2段もどす
        if (it.b >= 1) { it.rb = Math.max(1, it.b - 2); it.g = Math.min(5, goalOf(it) + 1); } else if (!it.rb) it.rb = 1;
        delete it.ok;                                     // 見守り中にまちがえた：もういちど復習の列へ
        if (it.lt) { delete it.lt; res.addedToReview = 'days'; }
        it.m = (it.m || 0) + 1;
        // 同じプレイの中で出し直すのは、覚える型（九九など。答えを見てすぐもう一度、が効く）で3回、手順型で2回、
        // つまずいている手順型は1回まで。それでもだめなら、きょうはここまで（次のセッションへ）。
        // できない問題が数問おきに何度ももどってきて、まちがいが続くのを防ぐ
        it.fc = (it.fs === st.sess ? (it.fc || 0) : 0) + 1; it.fs = st.sess;
        if (it.fc >= (d.recall ? 3 : struggling(st, d) ? 1 : 2)) { delete it.rb; delete it.fc; delete it.fs; schedule(st, it, 1, now); res.review = { cleared: false, box: 1, up: false }; }
        else { schedule(st, it, 0, now); res.review = { cleared: false, box: 0, up: false }; }
      }
      if (!problem.review && res.review) {                // 静かな復習（印なしで出した期限の問題）：ゲームには復習として見せない
        if (!res.review.cleared) { if (res.review.box === 0 && !res.review.done) res.addedToReview = 'days'; res.review = null; }
      }
    } else if (heavy) {
      // 復習の山が大きいときは積み増さない（山が育ちつづけると、復習ばかりになり、新しいスキルも開かなくなる）。
      // 山が上限（pileCap）をこえている間は、同じプレイ内の出し直しだけにする
      var full = pileOf(st, now) <= pileCap(st, misses === 0 && !revealed);
      // 時間切れ（まちがえてはいない）は、同じ日には出さず、あした（山が大きいときは軽い項目として1度だけ）
      if (timeUp) later(st, addItem(st, problem, d, 2, !full, now, good), now);
      else addItem(st, problem, d, 0, !full, now, good);
      res.addedToReview = full ? 'days' : 'session';
    } else if (light1) {
      var again = st.ml[key] !== undefined && st.ml[key] !== di && pileOf(st, now) <= pileCap(st, false);        // 別の日にも同じ問題でミス
      addItem(st, problem, d, 0, !again, now, good); res.addedToReview = again ? 'days' : 'session';
      st.ml[key] = di;
    } else if ((slowIn || (soft && d.recall)) && pileOf(st, now) <= pileCap(st, true)) {
      addItem(st, problem, d, 1, false, now, good); res.addedToReview = 'days';
    } else if (slowIn || (soft && d.recall)) {
      // 山が上限のときも、遅かった式は1度だけは出し直す（軽い項目。きれいに解けたら消える）
      addItem(st, problem, d, 0, true, now, good); res.addedToReview = 'session';
    }

    // ---- 腕だめし・新しいスキル
    if (st.pl) {
      // 長くても PL_MAX 問まで：見終わっていない関門は見送って、腕だめしを終える（残りは、教わる順に開く。ゆっくりな子の腕だめしが何日も続かないように）
      st.pl.c = (st.pl.c | 0) + 1;
      if (st.pl.c >= PL_MAX[st.grade]) PROBES[st.grade].forEach(function (pr) { if (st.pl.res[pr.id] === undefined && !st.pl.p[pr.id]) st.pl.res[pr.id] = -1; });
      if (st.pl.c >= PL_MAX[st.grade] + 20) PROBES[st.grade].forEach(function (pr) { if (st.pl.res[pr.id] === undefined) { st.pl.res[pr.id] = -1; delete st.pl.p[pr.id]; } });
      // 4問つづけてまちがえた（ひと息の問題もだめだった）→ 腕だめしはここで打ち切る。残りの関門は調べない
      if ((st.mr | 0) >= 4) PROBES[st.grade].forEach(function (pr) { if (st.pl.res[pr.id] === undefined) { st.pl.res[pr.id] = -1; delete st.pl.p[pr.id]; } });
      // 生まれてはじめての8問で「助けが出ただけ」は、画面になれていないだけかもしれないので、腕だめしの合否に数えない
      var u = bridge || idle || (st.tot.n <= 8 && assisted && misses === 0 && !revealed) ? null : probeReport(st, d, clean || quick, think, now, timeUp);
      if (!u && st.pl) u = settlePlacement(st, now);       // 残りの関門がすべて決着していれば（速さで見送った等）、ここで終える
      if (u) { res.unlocked = res.unlocked.concat(u); if (!st.pl) res.placed = true; }
    } else res.unlocked = res.unlocked.concat(fillWindow(st, now, 1));
    // まだ開いていない計算を、ゲームが名指しで出した：3問つづけてできたら（または5問で★1なら）、もう「できる」ので開く
    if (!s.u && s.nm && !d.hardOnly && d.track === st.grade && s.n >= 3 && eff(s, d.T) >= 1) { s.u = 1; res.unlocked.push(d.id); }
    if (!bridge) res.unlocked = res.unlocked.concat(openLane(st, now));
    if (st.seq % 50 === 0) trim(st);
    return res;
  }

  // 大きくなりすぎないよう上限をかける（JSON で 150KB 以下）
  function trim(st) {
    var k, keys, i;
    while (st.srs.length > 300) dropItem(st, worstOf(st.srs));
    keys = Object.keys(st.days).sort();
    for (i = 0; i < keys.length - 60; i++) delete st.days[keys[i]];
    keys = Object.keys(st.ml);
    if (keys.length > 150) {
      keys.sort(function (a, b) { return st.ml[a] - st.ml[b]; });
      for (i = 0; i < keys.length - 120; i++) delete st.ml[keys[i]];
    }
    keys = Object.keys(st.yo || {});
    if (keys.length > 60) {
      keys.sort(function (a, b) { return st.yo[a] - st.yo[b]; });
      for (i = 0; i < keys.length - 40; i++) delete st.yo[keys[i]];
    }
    for (k in st.facts) if (!FACT_KEYS[k]) delete st.facts[k];
    if (st.recent.length > 40) st.recent = st.recent.slice(-40);
    if (st.cl.length > CL_MAX) st.cl = st.cl.slice(-CL_MAX);
    for (k in st.dr) if (st.dr[k] && st.dr[k].h && st.dr[k].h.length > 30) st.dr[k].h = st.dr[k].h.slice(-30);
  }

  // ============================================================ うでだめし（毎回同じ中身の計測種目）

  var DRILLS = [], DRILL = {};
  (function () {
    function add(id, name, grade, skill, items) {
      var d = DEF[skill], ks = grade >= 5 ? 300 : 450, b = 0, s = 0, g = 0;
      items.forEach(function (x) {
        var n = build(d, x).answer.keys.length;
        b += 1.6 * d.T + ks * n; s += 1.1 * d.T + ks * n; g += 0.75 * d.T + 0.9 * ks * n;
      });
      function r(x) { return Math.round(x / 100) * 100; }
      var e = { id: id, name: name, grade: grade, n: items.length, medal: { gold: r(g), silver: r(s), bronze: r(b) }, skill: skill };
      DRILLS.push(e); DRILL[id] = { e: e, items: items };
    }
    var a, b, f, all = [], div = [];
    for (a = 2; a <= 9; a++) for (b = a; b <= 9; b++) {
      all.push((a + b) % 2 ? a + X + b : b + X + a);
      div.push((a + b) % 2 ? (a * b) + D + a : (a * b) + D + b);
    }
    [5, 2, 3, 4, 6, 7, 8, 9].forEach(function (n) { add('kuku_' + n, n + 'のだん', 2, 'mul_' + n, FACTS['mul_' + n]); });
    add('kuku_all', '九九 ぜんぶ', 2, 'mul_mix', all);
    f = []; for (a = 2; a <= 9; a++) for (b = a; b <= 9; b++) if (a + b >= 11) f.push((a + b) % 2 ? a + P + b : b + P + a);
    add('carry', 'くり上がり', 2, 'add_carry', f);
    add('borrow', 'くり下がり', 2, 'sub_borrow', FACTS.sub_borrow.filter(function (x) { var m = x.split(M); return (+m[0] + +m[1]) % 2 === 1; }));
    add('tashi10', 'たし算（10まで）', 2, 'add_10', FACTS.add_10.filter(function (x) { var m = x.split(P); return +m[0] + +m[1] >= 5; }).filter(function (x, i) { return i % 2 === 0; }));
    add('hiki10', 'ひき算（10まで）', 2, 'sub_10', FACTS.sub_10.filter(function (x) { return +x.split(M)[0] >= 5; }).filter(function (x, i) { return i % 2 === 0; }));
    add('kuku_all_5', '九九 ぜんぶ', 5, 'mul_mix_5', all);
    add('div_all', 'わり算 36', 5, 'div_basic_5', div);
    add('pi', '3.14の だん', 5, 'pi_mul', [2, 3, 4, 5, 6, 7, 8, 9, 12, 15, 16, 20].map(function (n) { return '3.14' + X + n; }));
    add('sq', '平方数', 5, 'sq', FACTS.sq);
    add('fracdec', '分数と 小数', 5, 'frac_dec', ['1/4', '3/4', '1/5', '3/5', '1/8', '3/8', '5/8', '7/8'].map(function (x) { return x + '|小数で'; })
      .concat(['0.5', '0.25', '0.75', '0.4', '0.8', '0.125', '0.05', '0.04'].map(function (x) { return x + '|分数で'; })));
    add('t25', '25・125の くふう', 5, 'trick_25', [[25, 4], [25, 8], [25, 12], [25, 16], [25, 24], [25, 36], [12, 25], [32, 25], [125, 8], [125, 16], [125, 24], [75, 4]]
      .map(function (x) { return x[0] + X + x[1]; }));
    // 10 問の短い種目（プレイテスト3周目）：目安より遅い子が はじめて選べる種目は、どれも 1分半〜2分かかっていた。こちらは 40〜60 秒。
    // 小5は受験の計算の「入り口」から4つ、小2は いちばん時間のかかる くり下がりだけ（九九の各だんは もともと9問）
    function inv(q) { var m = q.replace(/x/g, X).replace(/:/g, D).split(' '); return [m[0].replace('_', BOX), m[1]]; }
    add('inv10', '□の 九九', 5, 'inv_easy', ['_x7=56 8', '6x_=54 9', '_x8=32 4', '9x_=27 3', '_x6=42 7', '48:_=8 6', '63:_=7 9', '36:_=9 4', '_:7=4 28', '_:9=8 72'].map(inv));
    add('dec10', '小数の 九九', 5, 'dec_easy', ['0.6x7', '0.8x4', '9x0.3', '0.7x8', '1.5x6', '24x0.5', '4.2:6', '2.7:9', '5.6:0.8', '3.6:0.4'].map(function (q) { return q.replace('x', X).replace(':', D); }));
    add('ratio10', '比を かんたんに', 5, 'ratio_easy', [['6:9=2:_', 3], ['12:8=_:2', 3], ['10:15=2:_', 3], ['21:28=3:_', 4], ['18:24=_:4', 3], ['35:14=5:_', 2], ['40:24=_:3', 5], ['12:42=2:_', 7], ['2:3=8:_', 12], ['3:5=_:20', 12]]
      .map(function (x) { return [x[0].replace('_', BOX), String(x[1])]; }));
    add('pctdec10', '%と 小数', 5, 'pct_dec', [[25, 0], [40, 0], [5, 0], [75, 0], [120, 0], [60, 1], [15, 1], [80, 1], [8, 1], [150, 1]].map(function (x) { return x[1] ? [ds(x[0], 100) + '=' + BOX + '%', String(x[0])] : [x[0] + '%|小数で', ds(x[0], 100)]; }));
    add('borrow10', 'みじかい くり下がり', 2, 'sub_borrow', ['11-2', '12-5', '13-7', '14-6', '15-8', '16-9', '11-4', '12-9', '13-5', '17-8'].map(function (q) { return q.replace('-', M); }));
  })();
  function drillsFor(grade) { grade = normGrade(grade); return DRILLS.filter(function (x) { return x.grade === grade; }); }
  function drill(st, id, rng) {
    var dd = DRILL[id], d, list, i, j, t;
    if (!dd) return [];
    rng = rng || Math.random; d = DEF[dd.e.skill];
    list = dd.items.map(function (x) { var p = build(d, x); p.tier = 'easy'; return p; });
    for (i = list.length - 1; i > 0; i--) { j = Math.floor(rng() * (i + 1)); t = list[i]; list[i] = list[j]; list[j] = t; }
    return list;
  }
  function medalOf(e, ms) { return ms == null ? null : ms <= e.medal.gold ? 'gold' : ms <= e.medal.silver ? 'silver' : ms <= e.medal.bronze ? 'bronze' : null; }
  function reportDrill(st, id, result) {
    var dd = DRILL[id];
    result = result || {};
    if (!dd || !(result.ms > 0)) return { best: false, prevBest: null, medal: null };
    var now = nowOf(result.now), r = st.dr[id] || (st.dr[id] = { best: 0, h: [] });
    var prev = r.best || null, best = !prev || result.ms < prev;
    if (best) r.best = Math.round(result.ms);
    r.h.push([dayStr(now), Math.round(result.ms), result.misses | 0]);
    if (r.h.length > 30) r.h.shift();
    return { best: best, prevBest: prev, medal: medalOf(dd.e, result.ms) };
  }

  // ============================================================ 集計（せいちょうノート用）

  function sec1(ms) { return (Math.round(ms / 100) / 10).toFixed(1); }
  function highlight(st, now, todayN) {
    var di = dayIndex(now), tr = TRACK[st.grade], best = null, bg = 0, i, d, s, g, unit = st.grade >= 5 ? '秒' : 'びょう';
    for (i = 0; i < tr.length; i++) {
      d = tr[i]; s = st.skills[d.id];
      // きのうまでの いちばん速かった日を 10% 以上こえた日だけ「はやく なった」と言う。きのうとだけ くらべると、速さの変わらない子でも、
      // はかりのゆれで2日に1回は「はやく なった」になってしまう（ほめ言葉が うそになる）
      if (!s || s.dd !== di || !s.dm || s.c - s.dc < HL_MIN || s.ms >= Math.min(s.dm, s.hb > 0 ? s.hb : s.dm) * HL_GAIN) continue;
      g = (s.dm - s.ms) / s.dm;
      if (g > bg) { bg = g; best = d; }
    }
    if (best) {
      s = st.skills[best.id]; g = st.keyMs * best.tk;
      return { kind: 'speed', text: best.short + ' ' + sec1(s.dm + g) + unit + ' → ' + sec1(s.ms + g) + unit, skill: best.id };
    }
    if (st.td && st.td.d === di && st.td.up.length) {
      var u = st.td.up[0];
      for (i = 1; i < st.td.up.length; i++) if (st.td.up[i][1] >= u[1]) u = st.td.up[i];
      if (DEF[u[0]]) return { kind: 'star', text: DEF[u[0]].short + ' ★' + u[1], skill: u[0] };
    }
    var today = dayStr(now);
    for (i = st.cl.length - 1; i >= 0; i--) if (st.cl[i][2] === today) return { kind: 'cleared', text: st.cl[i][1] + ' を こくふく' };
    if (todayN > 0) return { kind: 'count', text: 'きょうは ' + todayN + 'もん' };
    return { kind: 'none', text: '' };
  }
  // のびポイント：同じスキルどうしで「はじめて安定して解けたとき（baseMs）」と「いま（ms）」をくらべる。速くなったぶんだけ足す（下がっても引かない）
  function baseOf(s) { return s && s.b0 > 0 ? s.b0 : 0; }
  function nobiPt(base, ms) { return base > 0 && ms > 0 ? Math.max(0, Math.round((base / ms - 1) * 100)) : 0; }
  // 1つの事実（'7×8' '3.14×6' '1/8|小数で' など）の記録。n=解いた回数、ms=考えた時間（ならした値）、acc=初回正解率
  function factStat(st, key) {
    var f = st && isObj(st.facts) ? st.facts[key] : null;
    return Array.isArray(f) && f[0] > 0 ? { n: f[0], ms: f[1] > 0 ? f[1] : null, acc: isNum(f[2]) ? f[2] / 100 : null } : { n: 0, ms: null, acc: null };
  }
  // 九九以外の「おぼえる表」（その学年の系統にあるものだけ）。小5：3.14・平方数・分数と小数。
  // cells は事実ごと。分数と小数は「1/8→0.125」と「0.125→1/8」が別の cell で、pair（'1/8'）が同じ
  var TABLE_DEFS = [['pi', 'pi_mul'], ['sq', 'sq'], ['fd', 'frac_dec']];
  function factTables(st) {
    var out = [];
    TABLE_DEFS.forEach(function (t) {
      var d = DEF[t[1]];
      if (!d || d.track !== st.grade) return;
      out.push({ id: t[0], skill: d.id, name: d.short, targetMs: d.T, cells: FACTS[d.gen].map(function (g) {
        var pr = build(d, g), f = factStat(st, pr.key), c = { key: pr.key, text: pr.text, parts: pr.parts, note: pr.note, answer: pr.answer.text, keys: pr.answer.keys.length, n: f.n, ms: f.ms, acc: f.acc };
        if (t[0] === 'fd') c.pair = pr.note === '小数で' ? pr.key.split('|')[0] : pr.answer.text;
        return c;
      }) });
    });
    return out;
  }
  function summary(st, now) {
    now = nowOf(now);
    var today = dayStr(now), lim = dayStr(now + DAY), tr = TRACK[st.grade], i, a, b, x, s, d, f;
    // 時計がずれていた間の「先の日付」の記録は見せない（時計が追いつけば、また出る）
    var keys = Object.keys(st.days).filter(function (k) { return k <= lim; }).sort().slice(-60);
    var days = keys.map(function (k) {
      var x = st.days[k];
      return { date: k, n: x[0], ok: x[1], avgMs: x[3] ? Math.round(x[2] / x[3]) : null, easyAvgMs: x[4] ? Math.round(x[5] / x[4]) : null,
        pace: x[7] ? Math.round(x[6] / x[7]) / 100 : null };
    });
    var streak = 0, t = now;
    if (!st.days[today]) t -= DAY;                        // きょうまだ遊んでいなければ、きのうまでの連続
    while (st.days[dayStr(t)]) { streak++; t -= DAY; }
    var skills = [], nobiTotal = 0, nobiTop = [];
    for (i = 0; i < tr.length; i++) {
      d = tr[i]; s = st.skills[d.id];
      if (!s || !s.n) continue;
      b = baseOf(s);
      x = { id: d.id, name: d.name, short: d.short, group: d.group, stars: s.stars, n: s.n, acc: Math.round(s.acc * 1000) / 1000,
        ms: s.c ? s.ms : null, targetMs: d.T, trend: s.c >= 8 && s.mL ? Math.round((s.mL - s.ms) / s.mL * 100) / 100 : 0,
        best: s.best || null, unlocked: !!s.u,
        tk: d.tk, baseMs: b || null, pt: nobiPt(b, s.ms) };
      skills.push(x);
      if (x.pt > 0) { nobiTotal += x.pt; nobiTop.push({ id: d.id, short: d.short, baseMs: b, ms: s.ms, pt: x.pt }); }
    }
    nobiTop.sort(function (p, q) { return (q.pt - p.pt) || (DEF[p.id].order - DEF[q.id].order); });
    x = st.days[today];
    var cells = [];
    for (a = 1; a <= 9; a++) {
      cells.push([]);
      for (b = 1; b <= 9; b++) { f = st.facts[a + X + b]; cells[a - 1].push(f ? { n: f[0], ms: f[1] || null, acc: f[2] / 100 } : { n: 0, ms: null, acc: null }); }
    }
    // にがて（復習待ち）の全部。stage: 'practice'＝れんしゅう中（箱0〜2）/ 'near'＝おぼえてきた（箱3〜5）。weak はその先頭12こ（今までどおり）
    var wc = { total: 0, practice: 0, near: 0 };
    var weakAll = st.srs.filter(function (it) { return !it.lt && !it.ok && inTrack(st, it); }).sort(function (p, q) { return (p.b - q.b) || ((q.m || 0) - (p.m || 0)); })
      .map(function (it) {
        var pr = fromItem(it), stage = it.b >= 3 ? 'near' : 'practice';
        wc.total++; wc[stage]++;
        return { key: it.k, text: pr.text, box: it.b, left: leftOf(it), misses: it.m || 0, skill: it.s, stage: stage, parts: pr.parts, note: pr.note, answer: pr.answer.text };
      });
    var weak = weakAll.slice(0, 12).map(function (w) { return { key: w.key, text: w.text, box: w.box, misses: w.misses, skill: w.skill }; });
    var drills = drillsFor(st.grade).map(function (e) {
      var r = st.dr[e.id];
      return { id: e.id, name: e.name, best: r && r.best ? r.best : null, medal: r && r.best ? medalOf(e, r.best) : null,
        history: r ? r.h.map(function (h) { return { date: h[0], ms: h[1], misses: h[2] }; }) : [] };
    });
    return {
      totals: { n: st.tot.n, ok: st.tot.ok, days: st.tot.days, streak: streak },
      today: { n: x ? x[0] : 0, ok: x ? x[1] : 0, avgMs: x && x[3] ? Math.round(x[2] / x[3]) : null, pace: x && x[7] ? Math.round(x[6] / x[7]) / 100 : null },
      days: days, skills: skills, table: { kind: 'mul9', cells: cells }, tables: factTables(st), weak: weak, weakAll: weakAll, weakCount: wc,
      nobi: { total: nobiTotal, top: nobiTop.slice(0, 5) },
      cleared: st.cl.map(function (c) { return { key: c[0], text: c[1], date: c[2] }; }),
      drills: drills, highlight: highlight(st, now, x ? x[0] : 0), keyMs: st.keyMs,
      due: peekDue(st, now), back: peekBack(st, now), placing: !!st.pl, grade: st.grade
    };
  }

  // ============================================================ 公開

  var SYM = { '.': ['dec_easy', 'pct_dec', 'unit_easy', 'dist_easy', 'dec_add', 'dec_sub', 'dec_mul_int', 'dec_mul', 'dec_div', 'dec_shift', 'pi_mul', 'frac_dec', 'trick_dist', 'percent', 'unit_time', 'unit_metric'],
    '/': ['frac_easy', 'frac_reduce', 'frac_add_same', 'frac_add_diff', 'frac_sub_diff', 'frac_mul', 'frac_mul_int', 'frac_div', 'frac_dec', 'unit_time'] };
  [2, 5].forEach(function (g) {
    TRACK[g].forEach(function (d) {
      d.symbols = [];
      if (SYM['.'].indexOf(d.id) >= 0) d.symbols.push('.');
      if (SYM['/'].indexOf(d.id) >= 0) d.symbols.push('/');
      SKILLS.push({ id: d.id, name: d.name, short: d.short, grade: d.grade, order: d.order, group: d.group, targetMs: d.T,
        recall: d.recall, symbols: d.symbols.slice(), chainable: d.chainable, track: d.track, hardOnly: d.hardOnly, tk: d.tk });
    });
  });
  function skillsFor(grade) { grade = normGrade(grade); return SKILLS.filter(function (s) { return s.track === grade; }); }

  var Learn = {
    VERSION: 2,
    SKILLS: SKILLS, GROUPS: GROUPS, DRILLS: DRILLS,
    create: create, migrate: migrate, setGrade: setGrade,
    next: next, nextChain: nextChain, discard: discard, par: par, report: report, peekDue: peekDue, peekBack: peekBack,
    drill: drill, reportDrill: reportDrill, summary: summary,
    startSession: startSession, endSession: endSession,
    // ---- 契約外の補助
    skillsFor: skillsFor,                                   // その学年の系統のスキル一覧（order 順）
    drillsFor: drillsFor,
    skill: function (id) { for (var i = 0; i < SKILLS.length; i++) if (SKILLS[i].id === id) return SKILLS[i]; return null; },
    // 状態を使わずに、そのスキルの問題を1つ作る（テスト・デモ用）。opts = { rng, lvl, state, maxKeys }
    sample: function (id, opts) {
      opts = opts || {};
      return DEF[id] ? generate(opts.state || null, DEF[id], opts.lvl != null ? opts.lvl : 1, opts.rng || Math.random, {}, opts.maxKeys > 0 ? opts.maxKeys : 99) : null;
    },
    // 問題のキーから、式の表示用データ（parts・text・answer・note・hint）を作る。ans は summary().weakAll[].answer など（計算で出せない答えのとき）
    problemFromKey: function (id, key, ans) { return DEF[id] ? build(DEF[id], ans != null ? [key, ans] : key) : null; },
    factStat: factStat,                                     // 1つの事実の記録 { n, ms, acc }
    nobiPt: nobiPt,                                         // のびポイント1スキルぶん：max(0, round((baseMs ÷ ms − 1) × 100))
    // いまの層わけ（デバッグ・テスト用）
    pools: function (st) {
      var P = pools(st), pr = probeFor(st, false);
      function ids(a) { return a.map(function (d) { return d.id; }); }
      return { sure: ids(candidates(st, P, 'sure', 0).map(function (c) { return c.d; })), fluent: ids(P.E), accurate: ids(P.A1), learning: ids(P.A0),
        locked: ids(P.locked), probe: pr ? pr.id : null, placing: !!st.pl };
    },
    _: { DEF: DEF, TRACK: TRACK, PROBES: PROBES, FACTS: FACTS, classify: classify, dayStart: dayStart, dayStr: dayStr, isDue: isDue, eff: eff, mood: mood, DAY: DAY }
  };
  KG.Learn = Learn;
  if (typeof module !== 'undefined' && module.exports) module.exports = Learn;
})();
