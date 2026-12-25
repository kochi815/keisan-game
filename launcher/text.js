/*
 * ランチャーの文言（子どもに見えるもの・おうちの人ページ）を1か所にまとめた辞書。
 *   KG.LauncherText.t(key, grade, vars)   … [小2まで, 小5から] の配列なら学年で選ぶ。{n} などを vars でうめる
 * 小2まで（grade < 5）はひらがな中心で、漢字は小2までに習う字だけ（日 人 年 生 九 など）。
 * おうちの人ページ（parent.*）は大人向けなので漢字。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});

  var T = {
    app: 'ほしぞら けいさん',
    // ---- だれが あそぶ？
    who: 'だれが あそぶ？',
    todayN: ['きょう {n}もん', 'きょう {n}もん'],            // 2人のカードが並ぶ画面なので、どちらもひらがな
    daysN: '{n}日 あそんだよ',
    hello: 'はじめまして',
    guest: 'おためし',
    guestNote: 'おとなや おともだちが ためす とき',
    grade2: '2年生',
    grade5: '5年生',
    a2hs: 'ホームがめんに ついかすると ぜんがめんで あそべるよ',
    noSave: 'このままだと きろくが のこりません。おうちの人に しらせてね',
    parentLink: 'おうちの人へ',
    // 開け方は大人にだけ読める書き方にする（ひらがなで書くと、子どもへの案内になってしまう）
    parentHold: '長押しで開く',
    parentHint: 'ここは おうちの人の ページだよ',
    // ---- ホーム
    switchPlayer: ['ひとを かえる', '人を かえる'],
    homeToday: ['きょう {n}もん', '今日 {n}問'],
    homeFirst: ['きょうも がんばろう', '今日も がんばろう'],
    gameA: 'ズバッと！ほしがえし',
    gameB: 'ほしのぼり',
    gameASub: ['けいさんで モクモクを ほしに かえそう', '計算で モクモクを 星に 返そう'],
    gameBSub: ['こたえを つないで そらへ のぼろう', '答えを つないで 空へ のぼろう'],
    best: ['じこベスト', '自己ベスト'],
    bestA: ['{n}こ', '{n}こ'],
    bestB: ['{n}m', '{n}m'],
    noBest: ['はじめての ちょうせん', 'はじめての チャレンジ'],
    dueA: ['きょう もどってくる {n}人', '今日 もどってくる {n}人'],
    dueB: ['きょう みがける ほし {n}こ', '今日 みがける星 {n}こ'],
    play: ['あそぶ', 'あそぶ'],
    notReady: ['この ゲームは じゅんびちゅう だよ', 'このゲームは 準備中'],
    growth: 'せいちょうノート',
    growthSub: ['どれだけ のびたか 見てみよう', 'どれだけ のびたか 見てみよう'],
    ready: ['じゅんび できたよ！', '準備 できた！'],
    // ---- ゆびならし
    warmTitle: 'ゆびならし',
    warmSub: ['おなじ すうじを おしてね', '同じ数字を おしてね'],
    warmMiss: ['もう1回 さいしょから', 'もう1回 最初から'],
    warmOrder: ['左の すうじから おしてね', '左の数字から おしてね'],
    warmGood: ['いいね！', 'いいね！'],
    warmDone: ['じゅんび オーケー！', '準備 OK！'],
    skip: 'とばす',
    // ---- そのほか
    ok: 'OK',
    yes: 'はい',
    no: 'やめる',
    back: 'もどる',

    // ---- おうちの人へ（大人向け）
    parent: {
      title: 'おうちの人へ',
      close: 'とじる',
      warnSave: 'このままだと記録が残りません',
      warnSaveBody: 'このブラウザは、いまサイトのデータを保存できない設定になっています（Cookie をすべてブロック、プライベートブラウズ、空き容量の不足など）。' +
        '遊ぶことはできますが、アプリを閉じると記録が消えます。直し方：「設定」アプリ →「Safari」→「詳細」→「すべての Cookie をブロック」をオフにする。' +
        'プライベートブラウズの場合は、ふつうのタブで開き直してください。',
      secWeek: 'この7日間',
      secSettings: '設定',
      secBackup: 'バックアップ',
      secHome: 'ホーム画面に追加',
      secHelp: 'こまったとき',
      weekNote: 'ふたりの数字は、学年も出題もちがうので比べられません。それぞれの「前の自分」と比べてください。',
      wSolved: '解いた数', wAcc: '正答率', wDays: '遊んだ日', wMin: '遊んだ時間', wMinEst: '計算していた時間（目安）', wPerMin: '1分あたり',
      wQ: '問', wPct: '%', wDay: '日', wMinUnit: '分', wSec: '秒',
      wSlow: '時間がかかっている計算（目安とくらべて）', wSlowNone: '目安より遅い計算はありません', wGoal: '目安',
      wCleared: '克服した問題', wClearedNone: 'この7日間はなし', wWeak: '復習待ち', wGains: '速くなった計算', wNone: 'まだ記録がありません',
      wPlacing: 'いまは最初の「腕だめし」の途中です（できるところを30〜40問でさぐっています）',
      who: 'だれの設定？',
      sfx: '効果音', bgm: '音楽', vol: ['切', '小', '中', '大'],
      layout: 'テンキーの並び', layoutPhone: '1 2 3 が上（電話）', layoutCalc: '7 8 9 が上（電卓）',
      side: 'テンキーの位置', sideRight: '右', sideLeft: '左',
      guestGrade: 'おためしの学年', g2: '小2', g5: '小5',
      settingsNote: '設定は、えらんだ人だけに効きます。',
      exportT: '書き出し', exportNote: '全員（あおい・ゆき・おためし）の記録をまるごと書き出します。機種変更の前や、ときどきの控えに。',
      copy: 'コピーする', saveFile: 'ファイルに保存', copied: 'コピーしました。メモなどに貼り付けて保管してください', copyFail: '下のらんの文字をすべて選んでコピーしてください',
      saved: '保存しました', shareFail: '保存できませんでした。「コピーする」を使ってください',
      importT: '読み込み', importNote: '書き出した文字を下に貼り付けるか、ファイルを選びます。読み込んだ人の記録は、その内容に置きかえられます。',
      importPh: 'ここに貼り付け', importBtn: '読み込む', chooseFile: 'ファイルを選ぶ',
      importAsk: '記録を読み込みますか？', importAskBody: 'いまの記録は、読み込んだ内容に置きかえられます。',
      importOk: '読み込みました（{who}）', importEmpty: '先に、書き出した文字を貼り付けてください', importDo: '読み込む',
      eraseT: '記録を消す', eraseNote: '消すと、その人は最初からになります。消した直後は、このページを閉じるまで「元にもどす」で取り消せます。',
      eraseUndo: '{name}の記録を元にもどす', eraseUndone: '{name}の記録を元にもどしました',
      eraseGuest: 'おためしの記録を消す', eraseOne: '{name}の記録を消す',
      eraseAsk: '{name}の記録を消しますか？', eraseAskBody: '解いた数・スキルの星・ゲームの進み具合がすべて最初にもどります。',
      eraseAskGuest: 'おためしの記録を消します。', eraseDo: '消す', erased: '{name}の記録を消しました。',
      cancel: 'やめる',
      homeBody: [
        'Safari の下（または上）にある共有ボタン（四角から上向きの矢印が出ている印）を押します。',
        '出てきた一覧から「ホーム画面に追加」を選び、右上の「追加」を押します。',
        'ホーム画面にできた「ほしぞら けいさん」のアイコンから開きます。'
      ],
      homeWhy: 'なぜ：① アドレスバーのない全画面で遊べます。② Safari は、7日間使わなかったサイトの記録を自動で消すことがあります。ホーム画面に追加したアプリの記録は、この対象になりません。' +
        '念のため、ときどき上の「書き出し」で控えを取っておくと安心です。',
      homeDone: 'いまは、ホーム画面から開いています。',
      homeNot: 'いまは、ブラウザ（Safari など）で開いています。',
      soundT: '音が へんなとき', soundNote: '音が出ない・ひずむ・とぎれるときに押してください。音のしくみを作り直します。本体の音量と、消音になっていないかも確かめてください。',
      soundBtn: '音を直す', soundDone: '音を作り直しました（いま音が鳴りました）',
      status: '保存の状態', stOk: '保存できます', stNg: '保存できません', stPersist: '長期保存の許可', stYes: 'あり', stNo: 'なし', stUnknown: '未確認',
      stSize: '記録の大きさ', stStandalone: '開き方',
      version: 'ほしぞら けいさん'
    }
  };

  KG.LauncherText = {
    T: T,
    // parent.* の配列（箇条書き・えらぶ項目）はそのまま返す。それ以外の配列は [小2まで, 小5から]
    t: function (key, grade, vars) {
      var v = T, parts = String(key).split('.'), i;
      for (i = 0; i < parts.length && v != null; i++) v = v[parts[i]];
      if (v == null) return key;
      if (Array.isArray(v) && parts[0] !== 'parent') v = v[grade >= 5 ? 1 : 0];
      if (vars && typeof v === 'string') v = v.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
      return v;
    }
  };
})();
