# 開発メモ（共通の土台の仕様）

2本のゲームとランチャーが共有する土台の仕様。実装者はここに書かれた契約（API・データ形式・iPad対策）を守る。
ゲームの中身（世界観・ルール・演出）は `docs/design.md` を見る。

> **第4版（14章まで）**。土台（`shared/`）は実装・検証ずみ。**ゲームを作る人は、まず末尾の「13. 確定した API」「12. 第4版の決定」「11. 第3版：確定事項」を読むこと。**
> 細部は各 `shared/*.js` 冒頭のコメントが正。第2版での変更点は「10」にある。

## 1. 全体構成

```
index.html              ランチャー（だれが遊ぶ？ → ゲームえらび → せいちょうノート）
shared/
  core.css              共通CSS（iPad対策・フォント・ボタン・テンキー）
  platform.js           KG.Platform   iPad対策、画面、ループ、タップ
  store.js              KG.Store      人ごとの保存
  learn.js              KG.Learn      出題・難易度調整・SRS・記録（DOM非依存。Nodeでもテストできる）
  pad.js                KG.Pad / KG.Judge / KG.ProblemView   テンキー・判定・問題表示
  audio.js              KG.Audio      WebAudio 合成エンジン
  growth.js             KG.Growth     成長の見える化（グラフ・九九表・スキルの星）
  fonts/                同梱フォント（OFL）
<game-a>/ index.html … ゲームA
<game-b>/ index.html … ゲームB
manifest.webmanifest, sw.js, icons/    ホーム画面に追加（PWA）
tools/                  開発用（静的サーバ、プレイテスト用ボット、テスト）
dev/                    開発用の確認ページ
docs/
```

- **ビルドなし・外部依存なし。** CDN もパッケージも使わない。GitHub Pages などの静的ホスティングにそのまま置けて、オフラインでも動く。
- **クラシックスクリプト＋グローバル名前空間 `KG`。** ES Modules は使わない（`<script src>` を順番に並べる）。各ファイルは
  `(function(){ 'use strict'; var KG = (globalThis.KG = globalThis.KG || {}); … })();` の形。`learn.js` と `store.js` は
  末尾で `if (typeof module !== 'undefined') module.exports = …` も行い、Node から `require` できるようにする。
- **対象ブラウザ：iPadOS 15 以降の Safari / Chrome（どちらも WebKit）。** 使ってよいのは ES2020 まで。
  使わないもの：`structuredClone`、`Array.prototype.at`、`Object.hasOwn`、top-level await、正規表現の後読み、
  CSS `:has()`、`dvh` 単位だけに頼ること（JSで `--kg-vh` を入れる）、Canvas の `ctx.roundRect` / `ctx.filter` /
  `OffscreenCanvas`、`navigator.vibrate`。Canvas の `shadowBlur` は iPad で重いので使わない（光は事前に描いたスプライトで）。
- 画面は **横向き専用**。想定する表示領域は 1024×768（古い9.7型・ホーム画面アプリ）から 1366×1024（12.9型）まで、
  加えて Safari のタブバーで縦が削られた 1180×700 前後。縦横比 1.33〜1.75 のすべてでレイアウトが崩れないこと。
- 文言は子ども向け。ひらがな中心。あおい（小2）に見える画面の漢字は小2までに習う字だけ。説明文は短く、読まなくても遊べること。

## 2. iPad 対策（`KG.Platform` と `core.css`）

すべてのページは最初に `KG.Platform.init()` を呼ぶ。これで次が全部効く。

| 起きがちな問題 | 対策 |
|---|---|
| ダブルタップ・ピンチで拡大 | viewport `width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover`、全体に `touch-action:none`（スクロールが要る要素だけ `.kg-scroll` で `touch-action:pan-y`）、`gesturestart/gesturechange/gestureend` と `dblclick` を `preventDefault` |
| 画面がスクロール・跳ね返る | `html,body{position:fixed;inset:0;overflow:hidden;overscroll-behavior:none}`、`touchmove` を `passive:false` で `preventDefault`（`.kg-scroll` の中だけ除外）、リサイズ・回転のたびに `scrollTo(0,0)` |
| 入力の反応が遅い | ボタンはすべて `pointerdown` で即反応（`click` を待たない）。押した見た目は JS でクラスを付ける（`:active` に頼らない）。複数の指は独立に処理する |
| 最初のタップまで音が鳴らない | どのページも最初は「タップしてスタート」の画面にして、その1回目のタップ（`touchend`/`pointerup`/`click`）で `KG.Audio.unlock()`。以後もバックグラウンド復帰や電話割り込みで止まったら次のタッチと `visibilitychange` で自動再開。消音モードでも鳴るよう `navigator.audioSession.type='playback'`（あれば） |
| 長押しで選択・メニューが出る | `user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; -webkit-tap-highlight-color:transparent`、`contextmenu`/`selectstart` を `preventDefault` |
| 画面の高さがずれる（アドレスバー、回転） | `visualViewport`/`innerHeight` から CSS 変数 `--kg-vw` `--kg-vh`（px）を更新。レイアウトは `var(--kg-vh)` 基準。セーフエリアは `env(safe-area-inset-*)` |
| 縦向きにされた | 「よこむきにしてね」のオーバーレイを出してゲームを一時停止 |
| 別のアプリに切り替えた・画面が消えた | `visibilitychange`/`pagehide` で一時停止し、保存を即時フラッシュ。復帰時はカウントダウンなどで再開 |
| 考えている間に画面が暗くなる | 可能なら Screen Wake Lock を取得（最初のタップ後と復帰時） |
| Retina でぼやける／重い | Canvas は DPR（最大2）で確保。フレーム時間が長いときは内部解像度を自動で下げる |
| 120Hz/60Hz で速さが変わる | すべて経過時間（dt）で動かす。dt は 50ms で頭打ち |
| 数日遊ばないと保存が消えることがある（Safari の仕様） | `navigator.storage.persist()` を要求。ランチャーで「ホーム画面に追加」を案内。おうちの人メニューにバックアップ（書き出し・読み込み） |

### API

```js
KG.Platform.init({ orientation: 'landscape' })   // 上の対策をすべて有効化。何度呼んでも安全
KG.Platform.onTap(el, handler, opts?)            // pointerdown で即発火。押下クラス 'kg-pressed' を付け外し。opts.sound===false で既定のタップ音なし
KG.Platform.fitCanvas(canvas, { maxDpr: 2, onResize(w, h, dpr) })  // 親要素いっぱいに合わせる。{w,h,dpr} を返す
KG.Platform.loop(fn)                             // fn(dtSec, nowMs)。一時停止中は呼ばれない。{stop()} を返す
KG.Platform.onPause(cb) / KG.Platform.onResume(cb) // 非表示・縦向き時 / 復帰時
KG.Platform.paused                               // boolean
KG.Platform.size()                               // { w, h } CSS px
KG.Platform.isStandalone()                       // ホーム画面から起動したか
KG.Platform.requirePlayer()                      // 現在のプレイヤーが未選択ならランチャーへ移動。profile を返す
KG.Platform.go(url)                              // 保存をフラッシュしてからページ移動
KG.Platform.loadFonts([...families], timeoutMs)  // Promise。フォント読み込みを待つ（失敗しても先へ進む）
```

## 3. 保存（`KG.Store`）

プレイヤーは固定の3人：

```js
KG.Store.PLAYERS = [
  { id: 'aoi',   name: 'あおい',   grade: 2 },
  { id: 'yuki',  name: 'ゆき',     grade: 5 },
  { id: 'guest', name: 'おためし', grade: 2 },   // 大人や友だちが試す用。学年は切り替え可、いつでもリセット可
]
```

localStorage のキー：`kg1:current`（今のプレイヤーid）、`kg1:p:<id>`（プロフィールJSON）、`kg1:p:<id>:bak`（1世代前）。

```js
profile = {
  v: 1, id, name, grade, createdAt,
  learn: { … KG.Learn の状態 … },
  games: { <gameId>: { … ゲームごとの進行（レベル、解放、自己ベスト）… } },
  settings: { sfx: 1, bgm: 1, padLayout: 'phone' },   // 0〜1
  sessions: [ { t, game, n, ok, avgMs, score, … } ],  // 直近200件（成長グラフ用）
}

KG.Store.getCurrentId() / setCurrentId(id)
KG.Store.load(id)            // なければ作る。壊れていたら :bak から復旧。古い v は移行
KG.Store.save(profile)       // すぐ書く（try/catch。容量超過時は古い sessions を削って再試行）
KG.Store.saveSoon(profile)   // 1秒後にまとめて書く。pagehide / 非表示で即フラッシュ
KG.Store.game(profile, gameId, defaults)   // profile.games[gameId] を返す（なければ defaults で作る。足りないキーは補う）
KG.Store.logSession(profile, entry)
KG.Store.exportAll() / importAll(json) / reset(id)
```

1人分の JSON は 300KB 以下に保つ（SRS項目・履歴は上限を設ける）。

## 4. 出題エンジン（`KG.Learn`）

DOM に依存しない純粋なロジック。乱数は注入可能（テスト用）。

### 4.1 問題の形

```js
problem = {
  key: '7×8',                 // 同じ問題を識別する正規化文字列（SRSのキー）
  skill: 'mul_7',             // スキルid
  parts: [ {t:'n',v:'7'}, {t:'op',v:'×'}, {t:'n',v:'8'} ],   // 表示用トークン（下記）
  text: '7 × 8',              // プレーンテキスト版（ログ・デバッグ用）
  answer: { type: 'int', keys: ['5','6'], text: '56', unit: '' },
  symbols: [],                // この問題の答えに必要な記号キー（'.' と '/' のうち必要なもの）
  note: '',                   // 答え方の指定（式の横に必ず表示する）：'' | '小数で' | '分数で' | 'やくぶんして' など
  hint: '',                   // 考え方の1行（2回ミス・長考のあとに答えと一緒に見せる）。例 '100×7 − 7'、九九なら唱え方 'しちは 56'
  targetMs: 3000,             // このスキルの「流暢」の目安のうち**考える時間だけ**（打つ時間は含めない。4.5 参照）
  recall: true,               // 覚えて即答したい型か（九九・1けたの計算・3.14の段・平方数・分数↔小数など）。false は手順型
  tier: 'sure'|'easy'|'core'|'hard', // 実際に選ばれた層
  review: null | { box: 2 },  // SRS の復習として出した場合
  chain: null | { from: '24', op: '+', operand: '8' },   // 連鎖計算として出した場合
}
```

`parts` のトークン：`{t:'n',v}` 数（文字列。小数点を含んでよい）／`{t:'op',v}` `+ − × ÷ =`（マイナスは U+2212）／
`{t:'f',n,d,w?}` 分数（w は帯分数の整数部）／`{t:'b'}` □（答えが入る場所）／`{t:'p',v}` かっこ／`{t:'x',v}` 文字（「の」「%」「分」など）。
□ があれば答えは □ の中、なければ末尾の「=」の後ろに入る。

`answer.keys` は**打つ順番どおりのキー列**：
- 整数 `['5','6']`、小数 `['0','.','7','5']`（先頭の0も打つ。末尾の0は付けない）
- 分数は**分母が先**（日本語の読み「3分の2」の順）：`['3','/','2']`。`'/'` は「分の」キー。必ず約分済み。答えが整数になる分数計算は整数として打つ
- あまりのあるわり算は**キーを増やさない**：`['7','3']` と `answer.split = 1`（先頭から split 個が商、残りがあまり）。
  表示は「□ あまり □」の2つの箱で、商を打ち終えると自動であまりの箱へ移る

### 4.2 入力の判定方式（全ゲーム共通）

**1文字ごと判定・自動発動**：正しいキーは受理、最後のキーを打った瞬間に正解確定（Enter なし）。違うキーを打った瞬間にミス
（入力はリセット）。同じ問題で2回ミスしたら答えを薄く見せて打たせる（「みて おぼえる」）。その問題は数問後に必ず再出題される。

理不尽なミスを作らないための決まり（`KG.Judge` が面倒を見る）：

- **約分わすれはミスにしない**：約分前の同じ値の分数（6分の4 など）は途中まで受理し、打ち終えた所で `unreduced` を返す
  （「やくぶん！」と出して打ち直し。ミス数に数えない）。
- **一の位から打ったらミスにしない**：答えが2けた以上の整数で、最初に打ったキーが答えの**最後の数字**（かつ最初の数字とは違う）
  だったら、その問題で1回だけ `order` を返す（「大きい くらいから うってね」。ミス数に数えない）。
- **ミス直後の 350ms は入力を無視**（速く打つ子が、1文字目を外した直後の2文字目で即「2回ミス」になるのを防ぐ）。
- **指すべりと計算ミスを分ける**：1回だけミスして、考え直す間もなく（ミスから 700ms 以内に打ち始めて）正解したものは
  `quickFix`（指すべり扱い）。SRS に入れず、正答率にも半分だけ響かせる。
- ゲーム側は1プレイに1回、コンボ切れを身代わりする「おまもり」を持つ（10連続正解で復活）。
- **固まったときの助け**：入力がないまま `par.assistAt` を過ぎたら次に打つキーをテンキー上で光らせ（`pad.hint`）、
  `par.revealAt` を過ぎたら答えを薄く見せる。助けが出た問題は `assisted` として報告する。

### 4.3 API

```js
KG.Learn.SKILLS                     // [{ id, name, short, grade, order, group, targetMs, recall, symbols, chainable }]
KG.Learn.create(grade)              // 新しい学習状態（JSON化できるプレーンオブジェクト）
KG.Learn.migrate(state, grade)      // 古い状態の補完（スキル追加など）
KG.Learn.next(state, opts)          // → problem
   // opts = { tier: 'auto'|'sure'|'easy'|'core'|'hard'|'review', now, avoid: [key…], rng, maxKeys, quick, quiet, skill, lvl }（quick 以降は 13.1）
   // 'review' は期限の来た復習がなければ null を返す。それ以外は必ず problem を返す
   // maxKeys を渡すと、答えの打鍵数がそれ以下の問題だけを返す
KG.Learn.nextChain(state, opts)     // → problem（chain 付き）または null。opts = { from: '24'|null, tier, now, avoid, rng, maxKeys }
   // from に続けられる「演算＋数」を今の習熟度から選ぶ。from=null なら連鎖の最初の数から始まる問題。
   // きれいな数で続けられないときは null（ゲーム側は連鎖を切って next で仕切り直す）
KG.Learn.par(state, problem)        // → { T, typeMs, assistAt, revealAt }（ms）
   // T = この子がこの問題で「しんそく」になる合計時間（考える＋打つ）。typeMs = 打つ時間の見込み。
   // assistAt / revealAt = 固まったときの助けを出す時間。ゲームはこれで武器の光・足場のタイマーを描く
KG.Learn.report(state, problem, result)
   // result = { ms, firstKeyMs, misses, revealed, assisted, quickFix, noTime, wrong: [{at, key}], now }
   //   ms = 問題が読める状態になってから最後の1打まで。firstKeyMs = 最初の1打まで（考えた時間）。
   //   noTime = 時間を記録に使わない（1問目、一時停止をまたいだ、大きな演出の直後など）
   // → { rank: 'S'|'A'|'B'|null, slow, firstTry, skillUp: [{id, stars}], unlocked: [id…],
   //     review: null | { cleared: bool, box }, addedToReview: 'session'|'days'|null, pb: bool, parBefore, parAfter }
KG.Learn.peekDue(state, now)        // 期限の来ている復習の数
KG.Learn.DRILLS                     // 「うでだめし」＝毎回同じ中身の計測種目 [{ id, name, grade, n, medal: {gold, silver, bronze}(ms) }]
KG.Learn.drill(state, drillId, rng) // → problem[]（中身は固定、順番だけシャッフル）
KG.Learn.reportDrill(state, drillId, { ms, misses, now })   // → { best: bool, prevBest, medal }。日付つきで履歴に残す
KG.Learn.setGrade(state, grade)     // おためし用の学年切り替え
KG.Learn.summary(state, now)        // 成長ノート用の集計（下記）
KG.Learn.startSession(state, now) / endSession(state, now)   // セッション境界（SRS の「次のセッション」判定に使う）
```

### 4.4 層（tier）の意味

- `sure`：いちばん速く確実に解けるスキルだけ。最初の1問（つかみ）と最後の一撃（とどめ）用。正答率 98% 以上を狙う
- `easy`：**正確だが、まだ速さが目安に届いていないスキルを優先**（7〜8割）。完全に流暢なスキルは2〜3割まで。
  連打・フィーバー用。正答率 95% 以上を狙う。時間の圧（迫る敵・時計）をかけてよいのはこの層と `sure` だけ
- `core`：いま伸ばしているスキル（学習ゾーン。正答率 85〜90% を狙う）。時間の圧はかけない
- `hard`：一段上のスキルや、core の難しめの型。ボス・強敵用。時間の圧はかけない
- `review`：SRS で期限が来た問題そのもの。時間の圧はかけない
- `auto`：エンジンに任せる（復習があれば約2割、core 約5割、easy 約3割を基本に、直近の正答率が下がればやさしく、上がれば難しく寄せる。
  期限の来た復習がたまっている日は、復習の割合を最大5割まで上げる）

### 4.5 習熟度と自動調整

**時間は「考える時間」と「打つ時間」に分けて扱う。** `targetMs` は考える時間（最初の1打まで）の流暢の目安。
打つ時間は人ごとの打鍵の速さ `state.keyMs`（キーとキーの間隔の移動平均。初期値は小2で 480ms、小5で 320ms。実際の打鍵から更新）
× 答えのキー数 で見積もる。小2の子に大人と同じ打鍵の速さを要求しない。

スキルごとに `{ n, acc, ms, recent:[直近12問の考えた時間], stars, last }` を持つ（acc は初回正解率の指数移動平均）。
星：★1＝正確（acc≥0.85）、★2＝速い（考えた時間の中央値≤targetMs）、★3＝とても速い（≤0.7×targetMs）。それぞれ最低試行数あり。
学年ごとの系統（order 順）に沿って進む。最初の数十問は**腕だめし**として、できるスキルは2〜3問で通過させて素早く適正位置へ運ぶ。
星が落ちることもある（しばらく遅い・間違いが続けば core に戻る）。

**速さランク（1問ごと）は本人基準。** `T = max(流暢ライン, その子のそのスキルの直近の中央値 × 0.9)`（どちらも考える時間＋打つ時間の合計）。
- `S`（しんそく）：T 以内　　`A`（はやい）：1.6T 以内　　`B`（ナイス）：それ以外
- 「いつもの自分より少し速い」が最強の一撃になる。小2でも小5でも S が3〜4割出る。流暢ラインに届いたスキルは T が固定され、S が安定して出る
  （身についた計算ほど一撃が重い）。S の出る割合が 3〜4割から外れ続けたら係数（0.9）を自動で微調整する。
- 記録のない最初のうち（そのスキル5問未満）は、T をゆるい固定値（流暢ライン×1.6）にする。
- ミスがあった問題、`noTime` の問題のランクは null。
- T が縮んだら report の戻り値 `parBefore → parAfter` で知らせる。**これは「しんそくの めやす」で、その子が かかった秒数ではない**（画面に秒数として出さない。13.1）。

### 4.6 SRS（間隔をあけた再出題）

問題そのもの（key）を記録し、箱を上がるごとに間隔が延びる。

| 箱 | 次に出すタイミング |
|---|---|
| 0（同じプレイ内） | 同じセッション内で 3〜6 問あと |
| 1 | 次のセッション（または10分後） |
| 2 | 1日後 |
| 3 | 3日後 |
| 4 | 7日後 |
| 5 | 16日後 |

**卒業（こくふく）の時期は、箱の間隔とは別に決める。** できているスキルで、復習中に1度もまちがえていない式は箱3の正解（約5日目）、
ほかは箱4（約12日目）。復習でまちがえるたびに1つ遠くなる（箱5まで）。その子の最初の1つだけは箱2（あくる日の正解）。
卒業したあとも、残りの間隔で**印なしの見守り**を続け、まちがえたら復習にもどす。見守りは `peekDue`・`weakAll` に数えない。
見守りの式は、期限を3日すぎても出ていなければ、流暢なスキルなら easy（3割）、ほかは core（半分）で、先に出す。

**入口（記録を汚さないために絞る）**
- 指すべり（`quickFix`）：入れない。
- 1回ミスして自力で正解：箱0だけ（同じプレイ内でもう一度出して、正解したら消える）。同じ回にもどせなければ、次の回・あした…と持ちこす（14日・新しい12個まで）。
- 復習の山が上限の日も、まちがえた式・遅かった式は、軽い項目として必ず1度は出し直す。また まちがえたら次の回へ回す（あわせて4回まで）。
- **時間切れ**（手順型で、ミスなしのまま答えが出た）は計算ちがいと分ける。正答率には半分だけ響かせ、同じ日には出さず 1日後 → 3日後 → 7日後に出す。
  腕だめしでは不合格にせず見送る。
- **よそ見**：安定している覚える型が、まちがえずに1回だけ極端に遅かったときは入れない（2回目が起きたら入れる。13.1）。
- 2回ミス（答えを見た）、助けが出た（`assisted`）、箱0の再出題でまたミス、別の日にも同じ問題でミス：日をまたぐ復習へ（箱0 → 正解で箱1 → …）。
- 遅かった：**覚えて即答したい型（`recall`）だけ**。`考えた時間 > max(2.2×targetMs, 本人の中央値×1.8)` で箱1から。`noTime` の問題は対象外。
  手順型（2けたのくり上がりなど）は遅さでは登録しない（スキルの習熟度が上がるまで core で出続けるので十分）。

**進み方**
- 復習で初回正解かつ遅くない → 次の箱へ。正解だが遅い（recall 型のみ判定）→ 同じ箱でもう一度。
- 復習でミス → 箱0で同じプレイ内にもう一度出し、その後は**2段戻す**（最低でも箱1。最初まで戻さない）。
- 九九や1けたの計算は交換した形（8×7 と 7×8）を別々の key として扱う（唱え方が別なので）。
- 上限は300項目（あふれたら箱の高いものから卒業）。期限の来た復習が 12 を超えたら、新しいスキルの解放を止めて復習を優先する。

### 4.7 集計（`summary`）

```js
{
  totals: { n, ok, days, streak },
  today: { n, ok, avgMs },
  days: [ { date:'2026-12-25', n, ok, avgMs, easyAvgMs } … 直近60日 ],
  skills: [ { id, name, group, stars, n, acc, ms, targetMs, trend } … 出題されたことのあるもの ],
  table: { kind:'mul9', cells:[[{n, ms, acc}…]…] },   // 九九の表（速さの色分け用）
  weak: [ { key, text, box, misses } … 復習待ちの上位 ],
  cleared: [ { key, text, date } … 卒業した（克服した）問題。直近300 ],
  drills: [ { id, name, best, medal, history:[{date, ms, misses}] } ],
  highlight: { kind, text },      // きょう一番のびたこと（「7のだん 3.1びょう → 2.4びょう」など）。みてみてカード用
  keyMs: 420,
  due: 7,
}
```

「1問あたりの秒数」は難しさの違う問題を混ぜると比べられないので、**やさしい問題（easy 層）だけの平均 `easyAvgMs`** と
**スキル別の平均**を主な指標にする。

## 5. テンキー・判定・問題表示（`shared/pad.js`）

```js
pad = KG.Pad.mount(container, { layout: 'phone', symbols: ['.', '/'] })
   // layout: 'phone'= 1 2 3 が上段（既定）、'calc'= 7 8 9 が上段
   // symbols: この人のテンキーに**常に**出しておく記号キー。小2は []（数字だけ）、小5は ['.', '/']。
   //          問題ごとに出し入れしない（答えの形がばれる・指の位置の記憶が崩れるため）。
   //          既定値は KG.Pad.symbolsFor(profile) で得る
pad.onKey(fn)            // fn(key)  key は '0'〜'9' '.' '/'。pointerdown と同じティックで同期的に呼ぶ
pad.setEnabled(bool)
pad.flash(key, 'ok'|'ng')
pad.hint(key|null)       // 次に打つキーをやさしく光らせる（固まったときの助け）。null で消す
pad.rectOf(key)          // キーの画面上の矩形（テスト用）

judge = KG.Judge.create(problem)
judge.press(key, nowMs)
   // → { status:'ok', done:false, index }      受理（まだ続く）
   //   { status:'ok', done:true }               正解確定
   //   { status:'miss', expected }              ミス（入力リセット。この後 350ms は 'ignored'）
   //   { status:'unreduced' }                   約分わすれ（ミスではない。入力リセット）
   //   { status:'order' }                       一の位から打った（ミスではない。入力リセット。1問に1回だけ）
   //   { status:'ignored' }                     ミス直後の無視時間
judge.reset(); judge.count   // 受理済みのキー数
judge.misses; judge.quickFix; judge.wrong   // report にそのまま渡せる

view = KG.ProblemView.mount(container)
view.show(problem); view.setTyped(n); view.miss(); view.reveal(); view.clear()
```

- キーは `<button data-kg-key="7">` の形。記号キーは `data-kg-key="."` `"/"`、表示は「．」「分の」。
- 下段は、小2（記号なし）は「0」を横いっぱいの大きなキーに、小5は「． / 0 / 分の」。
- キーは最低 72×72 CSS px。**キーとキーの間に「押しても反応しないすき間」を作らない**（見た目の溝はキーの内側に描き、
  当たり判定はすき間なく敷き詰める。指がずれても必ずどちらかのキーになる）。
  テンキーを左右どちらに置くか（きき手）は profile.settings.padSide で切り替えられるようにする。
- 押した瞬間に見た目が変わること（16ms 以内）。2本指で素早く続けて打っても取りこぼさないこと。
- `ProblemView` は分数を上下に積んで表示し、□ の中や「=」の後ろに打った答えを表示する。分数の答えは分母の箱から埋まる。
  あまりの答えは「□ あまり □」。`problem.note`（「小数で」「分数で」など）は式の横に必ず表示する。
  受理した数字の後ろには点滅カーソルを出し、まだ続くことがわかるようにする。
  `view.reveal()` は答えを薄く見せ、`problem.hint`（考え方の1行）があれば一緒に出す。
  ゲームが独自に描く場合も `problem.parts` をもとに描く。
- 式のパネルは**不透明の地で位置固定**。エフェクトを重ねない。次の問題は正解から 0.15 秒以内に読める状態にする。

## 6. 音（`KG.Audio`）

外部ファイルなし。すべて WebAudio で合成する。

```js
KG.Audio.unlock()                       // ユーザー操作のハンドラ内で呼ぶ。Promise。何度呼んでもよい
KG.Audio.ready                          // 鳴らせる状態か
KG.Audio.now()                          // ctx.currentTime
KG.Audio.tone({ freq, type, dur, vol, attack, release, slideTo, slideTime, detune, delay, pan, vibrato, filter })
KG.Audio.noise({ dur, vol, attack, release, filter:{type,freq,q,slideTo}, delay, pan })
KG.Audio.note(name|midi, opts)          // 音名（'C4' など）で tone
KG.Audio.seq(def)                       // 先読みスケジューラ式のステップシーケンサ（BGM用）。レイヤーのオン/オフ、テンポ変更、停止ができる
KG.Audio.setVolume({ sfx, bgm })        // 0〜1。profile.settings と連動
KG.Audio.duck(amount, timeSec)          // 一瞬 BGM を下げる（大技のとき）
```

- マスターにコンプレッサ／リミッタを入れて、連打で音が割れないようにする。同時発音数に上限（古い音から切る）。
- `latencyHint:'interactive'`。キーを押したティックでスケジュールして遅延を最小にする。
- `ctx.state` が `suspended`/`interrupted` になったら、次のタッチと `visibilitychange` で `resume()`。
- 効果音の設計（どんな音を鳴らすか）は各ゲームが `KG.Audio` のプリミティブを使って自分の `sfx.js` に書く。

## 7. テスト用のフック（必須）

プレイテスト用のボットが「子どもの速さ・正答率」で実際に画面をタッチして遊ぶ。そのために各ゲームは次を守る。

- メニューやボタンは **DOM 要素**（Canvas に描かない）。押せるものには `data-kg-act="start"` のように役割名を付ける。
- テンキーは `KG.Pad`（`data-kg-key`）。
- ボットは **`problem` が非 null かつ `accepting` が true なら（scene が何であっても）答えてよい**。それ以外のときは見えている `data-kg-act` を押して進む。
- `window.__KG` を公開する：

```js
window.__KG = {
  game: '<gameId>',
  state() {            // いつ呼んでも安全・高速
    return {
      scene: 'title'|'home'|'ready'|'play'|'pause'|'result'|…,   // ゲームごとに自由。問題は problem が非 null のときに出ている（'play' 以外の scene でもありうる）
      player: 'aoi',
      problem: null | { key, text, keys:[…], tier, review:bool, skill, revealed:bool, shownAt, timed:bool,
                         light, std },   // 任意。light ＝連鎖のつなぎ・息つぎの手、std ＝ par().std。ボットは light の手を std の時間で解く
      typed: 0,          // 受理済みのキー数
      accepting: true,   // いま入力を受け付けているか
      stats: { n, ok, miss, combo, score, … },   // ゲームごとに自由
    }
  },
  events: [],          // { t, type, … } を積む（最大2000件）。type: 'scene','problem','key','correct','miss','reveal','levelup','result' など
  perf: { fps, frameMs },
}
```

- URL に `?seed=123` があれば乱数を固定できると望ましい。`?debug=1` で FPS などを表示。

**第3版で確定した細部（ボットの数字を信用できるものにするため、必ず守る）**

- 時刻はすべて `performance.now()`（`problem.shownAt`、イベントの `t`）。
- `correct` イベントには `rank`（'S'|'A'|'B'|null）と `ms` を入れる。`miss` イベントの `key` は**押したキー**、問題の key は `problemKey`。
- 演出のイベント（`levelup` `rush` `boss` `gear` `finisher` など、入力を止めたり画面が大きく動いたりする瞬間）も `events` に積む。
  「待たされた時間」と「fps の落ち込み」の原因が名前で出る。
- `stats.combo`（そのゲームの数え方での連続正解）を置く。
- `accepting` は「いま打ったキーが本当に受理されるか」。ミス直後の無視時間は `now >= judge.ignoreUntil` で反映する。
- **打っている最中に問題を入れ替えない。** 時間切れなどで入れ替えるなら、最後に受理したキーから 600ms 以上たってからにし、
  入れ替え直後の 350ms は入力を無視する（前の答えの続きを打ってミスになる事故を防ぐ）。
- 結果画面などで、テンキーがあった場所に「もう1回」などのボタンを出すときは、出した瞬間に `KG.Platform.tapGuard(400)` を呼ぶ。

## 8. 性能の目安

iPad（第9世代相当）で 60fps。1フレームに描く敵は 250 体まで、パーティクルは 500 個まで、同時に出す文字（ダメージ数字など）は 40 個まで。
スプライトは起動時に小さな Canvas へ事前描画して `drawImage` で使い回す。毎フレームのグラデーション生成・`getImageData`・レイアウトを起こす DOM 操作は避ける。

## 9. フォント

`shared/core.css` で定義（`font-display: swap`）：

- `KG Round`（M PLUS Rounded 1c ExtraBold）… 問題の数字・UI 全般
- `KG Impact`（Dela Gothic One）… 力強い見出し・コンボ数字
- `KG Pop`（Mochiy Pop One）… かわいい見出し

かな・英数字・記号・JIS第1水準漢字を収録。足りない字はシステムフォント（ヒラギノ丸ゴ）にフォールバックする。

- 3書体とも「−」（U+2212）「×」「÷」を持つ。`KG Pop` には □ ★ ☆ △ ○ ● ◎ ▲ が**無い**。
  `font-family` と Canvas の `ctx.font` は必ず `'KG Pop', 'KG Round', sans-serif` のように **`KG Round` を後ろに付ける**。
- 星・ハート・矢印などの飾りは、文字ではなく Canvas / CSS で描く（書体ごとに形が変わらないように。絵文字は使わない）。
- Canvas に文字を描く前に `KG.Platform.loadFonts(['KG Round','KG Impact'])` を待つ（待たないと最初の数フレームが別の書体になる）。

## 10. 第2版での変更点（設計の辛口採点を反映）

初版から変わった所。初版どおりに書かれた実装はここを直す。

1. **あまりのキーをやめた**：`'r'` キーは無し。あまりの答えは `keys:['7','3']` と `answer.split`。箱が2つで自動で移る（4.1）。
2. **記号キーは人ごとに固定**：`pad.setSymbols` は廃止。`KG.Pad.mount` の `symbols`（小2は []、小5は ['.','/']）で常に出す（5）。
3. **判定のやさしさ**：`unreduced`（約分わすれ）、`order`（一の位から打った）、ミス直後 350ms の無視、`quickFix`（指すべり）。
   `judge.press` の戻り値は `status` 形式に変更（4.2・5）。
4. **時間は考える時間と打つ時間に分ける**：`targetMs` は考える時間だけ。打鍵の速さは人ごとに測る（`state.keyMs`）。
   `report` に `firstKeyMs` / `noTime` / `assisted` / `quickFix` / `wrong` を追加。`KG.Learn.par()` を追加（4.3・4.5）。
5. **速さランクは S/A/B の3段階・本人基準**（T = max(流暢ライン, 本人の中央値×0.9)）。C は廃止（4.5）。
6. **層の定義**：`sure` を追加。`easy` は「正確だがまだ遅い」スキル優先。時間の圧は `sure`/`easy` だけ（4.4）。
7. **SRS の入口を絞り、戻し方をゆるめた**：指すべりは入れない／1回ミスは同じプレイ内だけ／遅さの登録は recall 型だけ／
   復習でのミスは2段戻し（4.6）。
8. **問題に `note`（答え方の指定）・`hint`（考え方の1行）・`recall` を追加**（4.1）。
9. **うでだめし（固定の計測種目）**：`KG.Learn.DRILLS` / `drill` / `reportDrill`（4.3）。
10. **固まったときの助け**：`pad.hint`、`par.assistAt` / `par.revealAt`（4.2・5）。
11. **テンキーはすき間なし**・きき手の左右切り替え（5）。

## 11. 第3版：実装して確かめた結果の確定事項

土台（`shared/`）の実装と、別視点での検証が終わった。**細部は各ファイル冒頭のコメントが正**（この文書と食い違ったら実装に従う）。
ここには、ゲームを作る人が必ず知っておくことだけを書く。

### 11.1 出題エンジン（`shared/learn.js` 冒頭のコメントを必ず読む）

1. **復習の呼び方**：`next({tier:'review'})` は、`peekDue()` が正でも null を返すことがある（復習が2問つづいたら1回ゆずる／2連続ミスの直後）。
   必ず `KG.Learn.next(st, {tier:'review'}) || KG.Learn.next(st, {tier:'core'})` の形で呼ぶ。
2. **演出は「頼んだ層」ではなく、返ってきた問題で決める**：`core` を頼んでも `problem.review` つきの問題（箱0の出し直し、たまった復習）が返ることがある。
   2問つづけてまちがえた直後は、どの層を頼んでも確実に解ける問題が返る（「ひと息」）。
3. **時間の圧をかけてよい問題**：`problem.tier` が `sure` / `easy` で、`problem.review` が無く、`KG.Learn.par(st, problem).T <= 6000`（ms）のときだけ。
   それ以外（伸ばしたい問題・復習・腕だめしで出る重い問題）の間は、前線・ギアの減衰・残り時間のあせらせ演出を止める。`__KG.state().problem.timed` はこの判定そのもの。
   （はじめて遊ぶ子には、`easy` でも「1000 − 533」のような腕だめしの問題が出る。層の名前だけで圧をかけない。）
4. **はじめの数問**：まっさらな子の最初の1プレイは、最初の5〜6問を `sure` にする（小2は「7 + 3」、小5は九九。ここで操作を覚えて勢いに乗る）。そのあとは通常どおり。
   腕だめし（`summary().placing` が true の間。30〜40問）は `core` / `auto` / `easy` の呼び出しで進む。特別な画面は作らない。
5. **目安の時間は問題ごとに大きくちがう**：`par.T` は小2で 2〜9 秒、小5で 2〜13 秒。1分あたりの問題数は、層の配分で 8〜25 問まで変わる。
   ごほうび（倒す数・高さ・ギアのたまり方）は必ず問題の重さで重みづけし（**第4版で変更。12.1 を見る**）、「軽い問題を速く回す子」と「重い問題をじっくり解く子」が同じくらい報われるようにする。
6. **連鎖**：`KG.Learn.nextChain(st, { tier, from, maxKeys, now, rng })`。`from` は前の答え（`answer.text`）。続けられないときは null（連鎖を切って新しい式を出す）。
   `chain.bridge` / `chain.light` は「つなぎ・息つぎ」の軽い1手（記録に数えない。目安 1.5〜2.5 秒）。演出も軽くする。
7. **成長の見せ方**：`summary()` の `easyAvgMs` は、出題が先へ進むと上がるので成長の表示に使わない。使うのは次の4つ。
   - スキルごとの中央値（`summary().skills[]` の `baseMs` → `ms`。「7のだん 3.1びょう → 2.6びょう」。秒数の物差しは 13.1）
   - うでだめし（`DRILLS`。いつも同じ種目なので、合計タイムと「1問あたり◯秒」が正直に比べられる）
   - `pace`（目安の何倍の時間で解いたか。小さいほど速い。日ごとの推移）
   - `highlight`（きょういちばん伸びた所）
   「1もんあたり ◯びょう」はプレイごとに表示してよいが、前回との矢印は付けない（問題がちがうので比べられない）。矢印は上の「同じもの同士の比較」にだけ付ける。
8. `report()` の戻り値：`rank` は時間が使えないとき null。`placed:true` は腕だめしが終わった合図（ランチャーが「じゅんびできたよ」を出してよい）。
   `review: { cleared }` は卒業のときだけ true ＝「にがて こくふく」を祝う瞬間。箱の番号では決まらない（4.6）ので、「あと何回か」は
   `problem.review.left`・`report().review.left`・`summary().weakAll[].left` を見る（1 ＝ つぎの正解で卒業）。

### 11.2 テンキー・判定（`shared/pad.js`）

- `judge.press(key, now)` の `status` は `ok` / `miss` / `unreduced` / `order` / `form` / `ignored`。**ミスに数えるのは `miss` だけ**。
  - `form`（第3版で追加）＝分数の**打ち方**のまちがい。`reason:'swap'`（分子から打った）／`reason:'slash'`（「分の」を押し忘れた）。
    コンボ・いきおい・ギアは減らさない。`r.expected` のキーを `pad.hint()` で光らせ、「下の数 →『分の』→ 上の数」の案内を1秒出す。
  - `unreduced` は「やくぶん！」、`order` は「大きい位から」。どちらも無視時間なしで、すぐ打ち直せる。
- `judge.expected` は次に打つべきキー（分母を打ち終えたあとは `'/'`）。固まったときの助けは `pad.hint(judge.expected)`。
- `judge.nudge(now)`（第3版で追加）：分数の答えで、分母を打ち終えてから 1.2 秒なにも押されなければ `'/'` を返す（それ以外は null）。
  ゲームは毎フレーム呼び、返ってきたら1回だけ `pad.hint('/')`。「答えは分かっているのに打ち方で止まる」を防ぐ。
- はじめて分数の答えが出る子（`profile.settings.fracIntro` が無い）には、最初の3問のあいだ、式パネルの下に小さく
  「下の数 →『分の』→ 上の数」と出す。3問正解したら `fracIntro = 1` を保存して消す。
- 式パネルは幅 360px・高さ 160px 以上を確保する（これより小さいと長い式の数字が 30px を切る）。長い式は自動で2行に折れる。
- 入れ子の `KG.Platform.onTap` は、いちばん内側だけが反応する。

### 11.3 保存（`shared/store.js`）

- `save()` / `saveSoon()` は**false を返すことがある**（ほかのタブが同じ人のデータを書きかえた＝`lastError.message === 'stale'`、保存先が使えない）。
  ゲームは、結果を保存する所で戻り値を見て、false なら1回だけ `load(id, {fresh:true})` し直して結果を足して保存する（ふつうは起きない）。
- ページの移動は必ず `KG.Platform.go(url)`（`location.href` を直接書きかえない。保存できない環境でプレイヤーが引き継がれなくなる）。
- ほかのタブが同じ人のデータを書きかえたとき・「戻る」で復元されたとき、`KG.Platform` はページを自動で読み込み直す。
- `KG.Store.canSave()` が false のとき、ランチャーは「このままだと きろくが のこりません」をおうちの人向けに出す。

### 11.4 音（`shared/audio.js` 冒頭のコメントが API の一覧）

- **`KG.Audio.ready` を見て鳴らすのをやめない。`unlock()` の結果も待たない。** 最初のタップの中で鳴らした音は、解除の瞬間に鳴る。
- そのまま使える部品：`hit({kind:'punch'|'slash'|'pop'|'zap'|'chime', power:0〜1, combo})`、`key(i)`、`miss()`、`ui(name)`、
  `phrase('G4 C5 E5 | …', {bpm, inst})`、`run()`、`seq()`（BGM。`setLevel(n)` で楽器が増える）、`duck()`、`render()` / `measure()`（耳の代わりの数値確認）。
- 敵にまとめて当たる音は `tone:false` にし、同じ音は 50ms に1回まで（毎フレーム鳴らすと連射音になる）。
- シーケンサは 0.2 秒先読みする。`onBeat` などは最大 0.2 秒早く呼ばれる（絵を合わせるときは `time` 引数か `position()`）。
- 音がおかしいときの最後の手段 `KG.Audio.reset()` を、おうちの人ページに「音が へんなとき」ボタンとして置く。
- ページを移るたびに新しい AudioContext になる。**各ページの最初のタップ**（「タップしてスタート」）が必要。

### 11.5 プレイテスト（`tools/playtest/README.md`）

- 同時に走らせるのは、録画なしで3本まで、録画つきは1本ずつ。**fps と演出（連写・録画）を見る回は必ず1本**で走らせる。
- 既定のボットは問題が出ていれば解く。結果画面を眺める・撮るときは `--script tools/playtest/examples/<game>.js`。
- ボットの「tier 別の正答率・時間」は役の設定の鏡。難しすぎ・易しすぎは「tier の配分・全体の正答率・直近10問の推移・1分あたりの問題数」で見る。

### 11.6 実機でしか確かめられないこと（開発環境は Chromium。WebKit は無い）

最初のタップで音が鳴るか／ダブルタップ拡大／画面端スワイプ／消音モード／画面ロックや電話からの復帰／Bluetooth／ホーム画面に追加した状態／
保存の永続化／実機の fps。これらは対策を入れてあるが、**iPad 実機で人が確かめるまでは未確認**として扱い、納品時にそう伝える。

## 12. 第4版：核の試作で分かったことと決定

2本の核の試作とランチャーを作り、あおい役・ゆき役のボットで遊ばせて分かったこと。**この章は 11 章より新しい。食い違ったらこの章に従う。**

### 12.1 ごほうびは二本立て（11.1-5 を置きかえる）

試作では、ごほうび（高度・倒す数）を `par.T`（その子の目安）で重みづけしていた。`par.T` は記録がたまると短くなるので、
**同じ速さで解いても回を追うほどスコアが下がった**（ゲームBの高度：あおい役 1500m → 950m）。これでは自己ベストを抜けない。

- **手応え（演出の強さ・スタンプ・ギア・いきおい）＝本人基準。** `report()` の `rank` と `par().T` を使う。その子なりに速ければ派手になる。
- **スコア（星の数・高度・記録に残る数字）＝絶対基準。** `par().std`（標準時間。その子の記録で動かない）と、そこから出した重み `par().w` を使う。
  - `std`（ms）＝そのスキルの流暢の目安（考える時間）＋ 350ms ×（答えのキー数 − 1）。連鎖のつなぎ・息つぎの手は短い固定値。
  - `w` ＝ clamp(std ÷ 3000, 0.6, 3.0)。重い問題ほど大きい。**1問のスコア ＝ 基本点 × w × （本人基準の倍率）**。
- こうすると、同じ速さの子が遊び続けてもスコアは下がらず、速くなれば（同じ時間で多く解けるので）伸びる。
  ゲームは「同じ速さの子を 10 プレイ」「毎回 3% ずつ速くなる子を 10 プレイ」早回しして、前者が横ばい・後者が右上がりになることを確かめる。

### 12.2 「しんそく」の出かた

- 試作のボットでは S が 8〜9 割出た。原因は2つ：(a) 記録の無いスキルの目安が 1.6 倍にゆるい（はじめの数プレイは何をしても S）、
  (b) あおい役・ゆき役は、かんたんな問題を流暢の目安より速く解く設定なので、しんそくラインの下限（流暢の目安）に当たって S が続く。
- (a) はエンジンを直す：**ゆるい目安は、その子の速さが測れるまで**（時間の使えた記録が 8 つたまるまで。実際は通算 16〜20 問ほど）。
  そのあとは、記録の無いスキルでも「その子ぜんたいの速さ」から目安を出す。助け（`assistAt` / `revealAt`）の時刻は今までどおり、ゆっくり待つ。
- (b) は仕様：流暢の目安より速く解ける問題は S が続いてよい（これ以上急がせない）。本人基準の問題（まだ目安より遅いスキル）では S が 3〜4 割。
- だからゲームは **「S ＝ 毎回同じ最大の演出」にしない**。演出の段は、問題の重さ（`w`）・連続・ギア／いきおいを合わせて決める。
  S が続いたらスタンプの言葉と絵を変える（「しんそく！」→「れんぞく しんそく ×3！」など）。
- 本物の子どもの速さは分からない。**調整はいつも「目安より速い子」（`aoi` / `yuki`）と「目安より遅い子」（`aoi_slow` / `yuki_slow`）の両方で確かめる。**

### 12.3 時間で区切る見せ場は `quick` の問題だけで組む

- 試作では、流星タイム（A）・流星ダッシュ（B）に「3/5 + 1/3」「623 + 245」のような重い問題が混ざり、時計を止めたり流したりして形が崩れた。
- `KG.Learn.next(st, { tier, quick: true })` は**即答型**（覚えて答える型・軽い暗算）だけを返す。該当する問題には `problem.quick === true` が付く。
- 時間で区切る見せ場（Aの流星タイム、Bの流星ダッシュ・延長フライト）は、`quick: true` で出す。時計は壁時計で固定（一時停止と、答えを見せている間だけ止める）。
- `timed`（時間の圧をかけてよい）の判定は「`tier` が sure / easy、`review` が無い、かつ `problem.quick` または `par().T <= 6000`」。

### 12.4 連鎖（ゲームB）

- `KG.Learn.nextChain(st, { tier, from, maxKeys, maxMs, now, rng })`。`maxMs` は1手の `std` の上限（重い手を出さない）。
- エンジンが守ること：同じ連鎖の中で通った数にもどらない／つなぎ・息つぎの手を続けない／九九の連鎖が1手で行き止まりにならない／
  きたない数（途中で小数第2位、3けた×1けたの筆算になる手など）を出さない。
- 出したが使わなかった問題は `KG.Learn.discard(st, problem)` で取り消す（出しっぱなしにすると、エンジンの見張りがくるう）。

### 12.5 テンキー・判定の追加

- `form` の戻り値に `r.light`（光らせてよいキー。無ければ null）を足す。**打ち方の案内が、まだ計算していない子に答えの一部を教えない**
  （「分の」や小数点から打ち始めた子に、分母の1文字目を光らせない。案内の文だけ出す）。ゲームは `pad.hint(r.light)`。
- `judge.assist(now)`：固まった子を助けるとき（`assistAt` / `revealAt`）に呼ぶ。打ちかけの入力が行き止まりなら消して、次に打つキーを必ず返す。
  ゲームは `pad.hint(judge.assist(now))`。`judge.expected` を直接読まない。
- 「分の」の2度押しは `ignored`（ミスにしない）。
- `form` / `nudge` / 助けで光らせたキーは、**次のキーが受理されたら必ず消す**（消し忘れると2度押しを誘う）。答えを見せている間だけ、次のキーを光らせ続ける。
- `r.reason` は `'swap'` / `'slash'` / `'decimal'`。`view.reveal()` のあとは `judge.strict`（見えている答えのとおりにだけ受け取る）。

### 12.6 成長の数字「のびポイント」（11.1-7 に追加）

- 試作の「スピード指数（100 ÷ pace）」は、新しい計算が増えると横ばい・低下に見えた（あおい役3週間で 82 → 84）。成長の主役にしない。
- エンジンは、スキルごとに「はじめて安定して解けたときの速さ」（`baseMs`。一度決まったら動かない）を覚える。`summary().skills[].baseMs` と `ms`。
- **のびポイント ＝ Σ（スキルごとに、baseMs ÷ ms − 1 を 100 倍して 0 以上に切ったもの）**。同じ計算どうしの比較だけを足すので、
  新しい計算が増えても下がらない。「7のだん：はじめ 6.2びょう → いま 3.1びょう」の積み重ねがそのまま数字になる。
- 成長の主役は今までどおり「スキルごとの まえ → いま」と、うでだめし（タイムアタック）。のびポイントは、その合計として見せる。
- **見せ方の決まり（実装して分かったこと。ランチャーの `KG.Growth.NOBI` の1か所で決めている）**：0 で切って足すだけだと、速さが変わらない子でも
  測りのゆれが足されて右上がりに見える（`baseMs` は 1 スキル ±17 ほどゆれる。足すだけ＋最高だと、変わらない子が 21 日で 195〜465 点）。
  そこで子どもに見せる数は次のとおりにする。
  1. 数えるのは **10 ポイント以上のびたスキルだけ**。そこから **おそくなったスキルのぶん（ms ÷ baseMs − 1 が 10% 以上）を引く**。
     「はやく なった けいさん ◯こ」も同じく差し引きの数。
  2. その実測を、**解いた日だけ**ランチャー側の控え（`profile.games.growth.nobi`。行は `[日付, 実測, こ数, そのときの通算の問題数]`）に足す。
     開いただけの日は足さない（足すと中央値をすり抜けて数がふえる）。
  3. 画面の大きい数字は、**直近3回の控えの中央値の、これまでの最高**（下がって見えない）。そのため遊び始めの2日は 0 で、
     のびが数字に入るのが1回おくれることがある。カードには「+◯」を書かない（大きい数字と足し算が合わず、子どもが気づく）。「0.7びょう ちぢんだ」と書く。
  4. 根拠として必ず「はじめ ○びょう → いま ○びょう」を横に出す。「きょう +◯」は、きょう 10 問以上といて実測が下がっていない日だけ。
  5. おうちの人ページには、今の実測（はやく ◯こ +◯／おそく ◯こ −◯／差し引き）をそのまま出す。
  この決まりで、21 日ぶんの仮の記録では のびる子 638〜825 点・13〜24こ、変わらない子 4〜267 点（中央 6% の高さ）・0〜9こ（中央 0〜1）。
  `baseMs` を決める回数を 5 回から 8・10・12 回に増やす案は、試して見送った（変わらない子の最大は 267 → 252・231・234 点とほとんど減らず、
  のびる子の中央だけが 735 → 625・578・543 点に減る。乱数 8 通り・21 日）。
- **「はやく なった！」**（`summary().highlight` の `'speed'`）は、そのスキルの「きのうまでで いちばん速かった日」（`state.skills[id].hb`）を
  10% 以上こえ、その日の正解が 4 問以上のときだけ出す。きのうとだけ くらべていたときは、速さの変わらない子でも 53% の日に出ていた
  （いまは 15%。のびる子は 37%）。ほめ言葉が うそにならないための決まり。
- 成長ノートの画面は `launcher/note.js`・`note-pages.js`・`note-speed.js`・`note.css` にある（`KG.Growth.render`）。`shared/growth.js` は
  DOM を持たない集計だけで、`KG.Learn.summary()` などの公開の入口しか読まない。

### 12.7 きょうだいを比べない

- 「だれが あそぶ？」の画面に、2人の問題数・日数を並べて出さない（きょう遊んだ印だけ）。数字は、選んだあとのホームと成長ノートにだけ出す。

## 13. 第4版の実装で確定したこと（12 章の決定を入れたあとの API）

12 章の決定を土台に入れ、別の担当が検証した。**ゲームを作る人は、この章の書き方をそのまま使う。**

### 13.1 出題エンジン（`shared/learn.js`）

**`par(st, p)` → `{ T, typeMs, assistAt, revealAt, std, w }`**

- `std`（ms）＝スキルの流暢の目安 ＋ 350 ×（答えのキー数 − 1）。連鎖のつなぎ・息つぎは 小2 2200・小5 1500 ＋ 350 ×（キー数 − 1）。子・記録・打鍵によらず同じ。
- `w` ＝ clamp(std ÷ 3000, 0.6, 3.0)。**進み（高度・ダメージ・星）は `w` で決める。`T` で重みを付けない。**
  hard 層は `w` が 3.0 に張りつきやすい（小2 78%・小5 55%）。「むずかしい問題＝3倍」という単純な決まりとして、そのままにする。
- `T`（しんそくライン）：ゆるい目安（1.6 倍）は、その子の速さが測れるまで。そのあとは「その子の速さ × 係数 × 目安」（下限は目安）と実測をまぜる。
  つなぎ・息つぎの手の `T` も、はじめの数問のあとは本人の速さに合わせる（`std`・`w`・助けの時刻は固定値のまま）。
- `assistAt` / `revealAt` は第3版と同じ。

```js
var par = KG.Learn.par(st, p);
score += BASE * par.w * speedMul[rank] * comboMul;   // rank は report() の戻り値（本人基準）
```

**`problem.quick` と `next(st, { tier, quick: true })`**

- `problem.quick` ＝即答型（覚える型、または考える目安が 3.3 秒以下のスキルで、答えが 5 キー以下）。連鎖のつなぎ・息つぎも true。
- `next({ quick: true })` は null を返さない。復習・うでだめしの関門を出さない。`tier` は `'sure'` か `'easy'`。直前 5 問と同じ式は出さない。
- 時間の圧をかけてよいかの判定は `p.quick` だけでよい（`par.T <= 6000` の判定は要らない）。

- `next(st, { tier: 'easy', quick: true, quiet: true })`：期限の来た即答型の復習を、印なしでまぜてよい。ゲームBの流星ダッシュだけで使う（流星タイムには付けない）。

**重い問題の間あけ・復習の名指し（完成版で追加）**

- ゆっくりな子（ぜんたいの速さが目安の 1.3 倍以上）には、12 秒をこえた問題のすぐ次は 8 秒まで、そのあと2問は 12 秒までの型を出す。
  一騎打ち（`core` の連続）の重い型は1問だけで、残りは同じ仲間の軽い型になる。目安どおり・速い子の出題は変わらない。
- `problem.mix`：`'group'`（2問目から同じ仲間の別のスキル）／`'any'`（別の計算）。重い型から始まる一騎打ちの1問目にだけ付く。
  武将の名前を1つのスキルで付けないために使う。
- ゲームが `tier: 'review'` を名指しで頼んだときは、箱0を3問あとから返す。どの呼び方でも、直前と同じ式は出さない。
- 分数の重い型をもっと出したいときは `chooseSkill` の `rng() < 0.5` を上げる（1.0 で重い型が約2割、15 秒こえが約1割増える）。
  「こくふく」が多すぎると感じたら `goalOf` の 3・4 を上げる。

**受験の計算の「入り口」と先取り（プレイテスト2周目で追加。`LANES`）**

- 小5：暗算で 3〜6 秒ほどで答えられるやさしい型を 10 種、腕だめしを待たずに1つずつ開く（□の九九・25 や 15 のなかまのかけ算・小数の九九・200 の 25%・
  % と小数・分数と小数・かんたんな通分・比の約分・単位なおし・まとめ算）。`easy`・`quick`・連鎖にも出る。まちがえたら `core` のやさしい型で練習する。
  それまでは、目安より遅い小5だと8回目でも問題の6〜7割が 九九・わり算・2けた±・10倍 1/10 だった（いまは約4割。3.14 以外の受験の計算は1回に 5〜16 問）。
- 小5の腕だめしは関門9つ（順番も変えた）。ゆっくりな子には重い関門を見送る。中央 7 回目で終わる（前は 13〜16 回目）。
  いちばん最初の回は、目安より遅い・まだ速さの分からない子に、軽い関門から見せる。
- 同じ計算を 18 問より多く解いたら、解いた数に反比例して出にくくする（小5）。流星タイム（`sure` の `quick`）だけは九九・わり算が主役のまま
  （入り口の計算は 4〜5 問に1問まで。`SURE_LANE`。増やすと、日がたつほど流星の問数がへって、記録としてくらべられなくなる）。
- 小2：九九の6〜9のだんが固まった子（あわせて 10 問以上・正答率 85% 以上）に、わり算 → 何十×1けた を開く。はじめの6問は小さい数から。
- 中学受験の本番で差がつく重い型（通分・逆算・四則まじり）は1回に 1〜3 問。このゲームは「速さの土台」と割り切る。

**計算の名指し `next(st, { tier, skill, lvl })`**

- そのスキルの問題を返す。`lvl` は 0 やさしい・1 ふつう・2 むずかしい。まだ開いていないスキルも出せる（出しただけでは開かない。3問つづけて正解すると開く）。
- 知らない id・ほかの学年の id、`maxKeys`・`quick`・`maxMs` に合う問題が作れないときは、名指しが無かったのと同じ問題を返す（`p.skill` で見分ける）。
- `tier: 'review'` と組むと、そのスキルの期限の来た復習だけ。無ければ null。

**よそ見（`report().idle`）**

- もう安定している覚える型が、まちがえずに1回だけ極端に遅かった（助け・答えが出たも含む）ときは、復習にも記録にも入れない。同じ式で2回目が起きたら入れる。

**`peekBack(st, now)`・`summary().back`**

- 「次に遊んだら もどってくる数」（同じ回のうちに戻る箱0も数える）。ホームに出す数はこれ。`peekDue` は「いま1問として出せる数」で、ゲームの中で使う。
  実際に戻る数より多めに出る（1回に出せる復習には上限があるため）。大きい数は、画面の側でまるめる。

**`nextChain(st, { from, tier, maxKeys, maxMs, avoid, now, rng })`**

- `maxMs` ＝1手の重さ（`std`）の上限。こえる手は出さない。続けられないときは null（そこで連鎖を切る）。
- エンジンが守るので、**ゲームは選び直さない・`par.T` でことわらない**：通った数にもどらない／打ち消し・答えが見える手を出さない／
  つなぎ・息つぎは 3 手に 1 回まで・1 手目に使わない／行き止まりを先読みで避ける／同じ「演算＋数」をくり返さない／
  小2 は同じ十の位で行き来しない／小5 はきたない数・筆算になる手・読むだけのたし算の連続を出さない。
- 同じ `from` でもう一度頼むと、直前の手を取り消して別の手を出す。
- 連鎖だけを続けると、★0 に落ちたスキルが連鎖にもどれない。**かならず単発の問題（ふみきり星など、core 層）をはさむ。**

**`discard(st, problem)` → true / false**

- 出したが使わなかった問題（先読みの残り・切った連鎖の残り）の取り消し。うしろから順に取り消せば、出さなかったのと同じになる。
- 答えたあと・出していない問題・13 問より前に出した問題は false。

```js
for (var i = queue.length - 1; i >= 0; i--) KG.Learn.discard(st, queue[i].p);
```

**`baseMs` と のびポイント**

- `baseMs` ＝そのスキルのきれいな正解が 5 回たまり、通算 16 問をこえた時点の、考えた時間の中央値。一度決まったら動かない。
  古い保存データと、こわれた値（120 秒超）は、今の速さを入れる（のびポイントは 0 から）。
- **画面に出す秒数の物差し（ゲームの結果・ホーム・成長ノートで共通）**：`ms`・`baseMs` は「考える時間」なので、その子の打つ時間を足して
  `ms + summary().keyMs × tk`（`tk` が無ければ 1.8）とし、0.1 秒に丸める。`report()` の `parBefore` / `parAfter` は使わない
  （ゲームで「わり算 0.9秒」、ノートで「1.2秒」と食いちがった。数字を1つ疑われると、成長の見える化が全部効かなくなる）。
- `pt` ＝ max(0, round((baseMs ÷ ms − 1) × 100))。`KG.Learn.nobiPt(baseMs, ms)` でも出せる。見せ方は 12.6 の決まり。

**成長ノート用の公開の集計**（`_.DEF`・`state.facts`・`state.srs` を直接読まない）

```js
var s = KG.Learn.summary(st, now);
s.skills[i]   // 今までの項目 ＋ tk（典型的なキー数）, baseMs（まだなら null）, pt
s.nobi        // { total, top: [{ id, short, baseMs, ms, pt }] 大きい順に 5 つまで }
s.tables      // 小5だけ。[{ id: 'pi'|'sq'|'fd', skill, name, targetMs, cells: [{ key, text, parts, note, answer, keys, n, ms, acc, pair }] }]
s.weakAll     // 復習待ちの全項目 [{ key, text, box, misses, skill, stage: 'practice'|'near', parts, note, answer }]
s.weakCount   // { total, practice, near }
KG.Learn.factStat(st, '7×8')   // { n, ms, acc }
KG.Learn.skill(id).tk          // 典型的なキー数
```

**検査**：`node tools/test-learn.js`（34 万件）、`node tools/audit-learn.js`（`--only chain --chains N` で連鎖の一覧）、
`node tools/sim-learn.js --quiet`（`--steady` で「同じ速さで解き続ける子」だけ）。
sim の「箱0 が 3〜6 問あと 98% 以上」は、ひと息・うでだめしで待たされた分をのぞいて数える。
`sim-learn.js` の判定は、乱数 8 通りのうち いちばん悪い1つを除いて見る（約2分）。ただし、予定より早い復習・ほかの学年の問題・保存の大きさは、1通りでもあれば ×。

### 13.2 テンキー・判定（`shared/pad.js`）

- `form` の戻り値：`{ status: 'form', reason: 'swap'|'slash'|'decimal', light, expected, got, entered }`。**光らせるのは `r.light` だけ**（`r.expected` は互換用）。
  - 「分の」ぬけ → `'/'`。正しい分子を打ち終えてからの入れ替え → 正解の分母の1文字目。
  - 約分前の分数を分子から打ちきった → その子が打った約分前の分母の1文字目（案内の文の「下の数」と同じ数。約分した答えは教えない）。
  - 「分の」・0・小数点から打ち始めた → null（案内の文だけ）。
- 「分の」の2度押し → `{ status: 'ignored', reason: 'repeat' }`。
- `judge.assist(now)` → `{ key, cleared }`。押せば必ず受理されるキーを返す。行き止まりの打ちかけは消す（`cleared`）。`pad.hint()` にそのまま渡せる。
- `judge.nudge(now)`：分母を打ち終えて 1.2 秒止まっていたら `'/'`。

**ゲーム側の決まり**

- 光らせたキー（form・nudge・assist）は、**次に受理されたキーで消す**。光らせ続けるのは、答えを見せている間だけ。
- `form` / `unreduced` / `ignored` は、コンボ・ミス・無視時間に影響させない。**助けまでの時計（止まっている時間）も戻さない**（戻すのは受理されたキーとミスだけ）。

```js
var r = judge.press(key, now);
switch (r.status) {
  case 'ok':
    view.setTyped(judge.count); idleFrom = now; nudged = false;
    pad.hint(revealed && !r.done ? judge.assist(now) : null);
    if (r.done) correct();
    break;
  case 'form':
    view.setTyped(judge.count);
    pad.hint(r.light);                      // null なら消える
    nudged = true;
    msg(r.reason === 'decimal' ? '分数で：下の数 →「分の」→ 上の数' : '下の数 →「分の」→ 上の数');
    break;
  case 'unreduced': /* 「やくぶん！」。ミスにしない */ break;
  case 'miss':
    idleFrom = now; /* ミスの処理 */
    if (revealed) pad.hint(judge.assist(now));
    break;
  default: break;                           // 'ignored'
}
// 毎フレーム
if (!nudged && !revealed) { var k = judge.nudge(now); if (k) { nudged = true; pad.hint(k); } }
if (!assisted && !revealed && idle >= par.assistAt) { assisted = true; nudged = true; pad.hint(judge.assist(now)); }
if (!revealed && idle >= par.revealAt) { revealed = true; view.reveal(); pad.hint(judge.assist(now)); }
```

**分かっている限界**：分子が 1 の答え（分数の出題の約 2 割）は「1 →「分の」」で分母の1文字目が光る／
小数を 0.8 秒より遅く打つと、続きの数字が分母の枠に入る／式の幅いっぱいの問題（45分 = □時間）は台との余白が 0.8px しかない。

**検査**：`PORT=0 node tools/check-platform.js`（`ONLY=judge|layout|input|misc|form|assist|review|matrix|skills`）。

### 13.3 音（`shared/audio.js`）

- `KG.Audio.muffle(amount = 1, { attack: 0.04, hold: 0.4, release: 0.25, bus: 'all'|'bgm'|'sfx' })`：高い音を閉じてこもらせる。
  `hold: Infinity` なら `unmuffle` まで。`KG.Audio.unmuffle(sec = 0.12, bus)`（`unmuffle('bgm')` でもよい）。
- ゲームBの使い方：ミスで `muffle(0.85, { bus: 'bgm', hold: 3, release: 0.6 })`、次の正解で `unmuffle(0.05)`。
  `bus: 'all'` は、同時に鳴らす正解の一撃の頭までこもるので使わない。
- シーケンサのドラムに高さを書ける：`inst: { drum: 'tom', freq: 250, dur: 0.09, vol: 0.2 }`、`notes: 'E3 . C3 . A2'`。`hat` に低い音名は書かない。
- 同時発音の上限（効果音 28 ＋ BGM 20）を 1 つ超えることがあった不具合を直した。
- 検査：`node tools/check-audio.js`（159 項目。4 分に収めるなら `--only 1,2,3,9` と `--only 4,5,6,7,8` の 2 回に分ける）。

### 13.4 ボット（`tools/playtest`）

- ペルソナ `aoi_slow` / `yuki_slow`：流暢の目安より遅い子（考える時間の係数 1.25 / 1.5 / 2.0 / 2.8 と 1.15 / 1.4 / 1.9 / 2.6、キー間隔・誤答率は 1.3 倍）。
  **調整は、速い子（`aoi` / `yuki`）と遅い子の両方で見る。**
- `yuki` / `yuki_slow` は分数の打ち方のまちがい（分子から 4%・「分の」ぬけ 4%）をする。率は `bot.persona(name, { overrides: { fracForm: {...} } })` で上げられる。
- `--plays N`：result イベントが N 回に届いたら眺めて終わる（次の回を始めない）。`summary.txt` と `plays.txt` にプレイごとの表が出る。
- 終了処理に約 8 秒かかる。4 分の枠に入れるなら `--seconds` は 215 まで。ゲームBの1プレイは約 105 秒、ゲームAの1戦は 85 秒以上。
- 自己テスト：`node tools/playtest/selftest.js --only offline|serve|trust|live|faults|races|pad|report|audio|form|nav`（`pad` は約 230 秒）。

## 14. 完成版で確定したこと（ゲーム側。土台の API は 13 章のまま）

ここは、2本のゲームとランチャーを最後まで作って通しで確かめたときに、仕様から変えた所・あとから足した所の一覧。細部は各仕様書の「第3版で変えた所」。

- **入力の時計**：助け（`assist`）までの時計を戻すのは、受理されたキーとミスだけ。形の案内（`form`）・約分の途中（`unreduced`）・順番ちがい（`order`）では戻さない。
- **正解から次の問題まで**：ゲームA は中央 0.09 秒（ヒットストップのあと）、ゲームB は 0.00 秒（同じフレーム）。どちらも**ここを遅くする変更は入れない**。
  音は、正解と同じフレームの処理の中で鳴らす（予約で遅らせない。キーを押してから中央 4ms）。
- **音の声の数**：効果音 28・BGM 20 が上限。ふつうに遊んで上限に当たると、鳴っている音が途中で切れる。大きい合図が重なる瞬間は飾りの音をへらす。
  実ブラウザの同時発音数は、オフライン描画で数えたものより多く出るので、両方で見る。
- **`KG.Audio.after(sec, fn)`** はタイマーではなく、`fn` をその場で呼んで、中の音を `sec` 先に予約する。`muffle` も同じ時計に予約され、あとの `unmuffle` で消える。
- **シーケンサの切りかえの継ぎ目**：`setPattern(…, 'now')` は、もう予約ずみの1ステップ（最大 0.4 秒ほど）のあとで切りかわる。
- **背景の絵**は「大きさ × 配色」ごとに先に焼いて使い回す。夜の空や地面のような画面大の絵を毎フレーム組み立てない。
- **早回しの判定**は、乱数が少ないとぶれだけで ±15% を出入りする。`sim-zuba.js` は既定 16 通り、`sim-nobori.js` は `--seeds 30` で決める。
- **ゲームBの高度は、同じ力の子でも1回ごとに ±20〜30% ゆれる。** 「下がった」かどうかは1系列の並びで決めず、早回し 30 通り以上の平均で見る。
  ボットの息つぎの手の時間を直したので、それより前の記録とは高度をくらべない（同じ子で 1〜3 割高く出る）。
- **ほかのタブが同じ子の保存を書きかえる**と、開いているページは読み込み直される（保存の決まり。データは消えないが、遊んでいた回は数えない）。
- **遊んだ記録（`KG.Store.logSession`）の `mode`**：無い行＝最後まで遊んだふつうの回。`'drill'`＝タイムアタック（種目 id つき）、`'half'`＝途中でやめた回。
  `mode` の付いた行には `score` を入れない。回数・時間には数え、自己ベスト・高度や星の一覧には混ぜない。
- **復習の人数**は、どの画面でも `KG.Learn.peekBack`（`summary().back`）。`peekDue` を画面に出さない（ホームとゲームで人数が3回に1回ちがっていた）。
- **`launcher/away.js`** は2本のゲームの `index.html` からも読む。外すと、名前の札と「だれが あそぶ？」が消える（spec-launcher 6）。
- **相手・目標の物差しは「さいきんの自分」**（ズバッとの おうかん＝直近3回、ほしのぼりの相手＝さっき・きのう・自己ベスト）。学年や目安を物差しにした目標は、遅い子にずっと届かない。
- **自動テストでは分からない指のくせ**は、時間のしきい値を `tune.js` に置いてある（2度押し・とどめのあとの連打・スタートの2度たたき）。実機で「押したのに反応しない」と感じたら、まずここを短くする。
