/*
 * ズバッと！ほしがえし — 定数（数値はすべてここ。プレイテストと tools/sim-zuba.js で合わせる）
 * 時間は ms、戦場の x は 0〜1（左端〜右端）、z は 0〜1（奥〜手前）。u は「1024×768 のときの 1px」。
 * DOM に触らない（tools/sim-zuba.js が Node で読む）。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});

  ZB.Tune = {
    // ---- テンポ
    nextDelay: 75,           // 正解 → 次の問題を出すまで（契約は 150 以内に読める）
    firstDelay: 520,         // 合戦のはじまり → 1問目
    idlePause: 20000,        // 入力がなければ自動でひとやすみ
    revealGrace: 8000,       // 答えが出てから自動の一時停止までの最短（読むひまを作る）

    // ---- 幕（時間で区切る幕は「その時間を過ぎた次の正解」で終わる。打っている最中に問題を入れ替えない）
    vanMs: 24000,            // ① 先陣
    vanSure: 1,              // 先陣のはじめに出す sure の数
    vanSureFirst: 5,         // 生まれて初めての合戦だけ
    vanReviewAfter: 7000,    // 先陣で、にげ武将（期限の来た復習）が割り込んでよくなるまで
    duelN: { 2: 3, 5: 3 },   // ② 一騎打ちの問題数（よろいの数）
    duelSoftMs: 22000,       // これを過ぎたら、次の正解でよろいが全部割れる（ゆっくりな子でも合戦が長引かない）
    rushMs: 12000,           // ③ 流星タイム（壁時計で固定。止めるのは一時停止と、答えを見せている間だけ）
    // ④ 大乱戦の長さ＝「⑤に入る予定の時刻（planGenAt）まで」。ふつうは 25〜35 秒（先に進んでいる子でも 40 秒まで）。予定より遅れている合戦では、遅れのぶん短くなる
    meleeMs: 40000,          // いちばん長くて
    meleeMinMs: 14000,       // いちばん短くて
    meleePattern: 'eeceeeceec',   // easy 7：core 3
    reviewMax: 3,            // 大乱戦に割り込む にげ武将（日をまたぐ復習）の上限
    reviewGap: 2,            // 割り込みと割り込みの間にはさむ問題の数
    genCombo: { 2: 4, 5: 3 },// ⑤ 総大将の連撃の問題数
    genTier: { 2: 'easy', 5: 'core' },
    genSoftMs: 11000,        // 連撃がこれを過ぎたら、（2発目からは）次の正解で気絶させる
    holdBossDown: 950,       // 見せ場（問題を出さない時間）：武将をたおした
    finaleMs: 2100,          // とどめ → 結果の画面
    // 合戦の予定（合戦が始まってからの ms）。予定より遅れているほど、④を短く・⑤の連撃を少なくして 170 秒以内に終える
    planGenAt: 91000,        // ⑤ 総大将に入る予定
    lateGen: 8000,           // ⑤に入るのがこれだけ遅れていたら、連撃を1問へらし、1発目からでも切り上げる

    // ---- 一撃（倒す数＝かえした星。記録に残る数字なので、その子の記録で動く par.T ではなく par.w で重みを付ける）
    killBase: 25,            // 倒す数 = これ × par.w × 速さ × いきおい
    speedMul: { S: 2.0, A: 1.5, B: 1.0 },
    // 生まれて初めての合戦は、その子の目安がまだ決まっていない（ゆるい目安で S が出やすい）。速さの倍率を一定にして、
    // 1合戦目だけ星が高く出ないようにする（スタンプと絵は、いつもどおり速さで変わる）
    looseMul: 1.3,
    killMin: 12,             // いちばん弱い正解でも 12 体
    killFirst: 26,           // 最初の1問は必ずこれ以上（つかみなので「中」の大きさにする）
    killRevealed: 3,         // 答えを見て打ったとき
    killRush: [30, 45],      // 流星タイムの1発
    rushMul: 1.6,
    comboStep: 0.25,         // 総大将の連撃は1発ごとにこれだけ大きく
    bossBowl: 40,            // 武将が星になってなぎ倒す数
    genBonus: 60,            // 総大将がはき出す星
    finAll: 70,              // とどめの総くずれで返る星（戦場に残っている数によらず一定。記録の数字を絵に左右させない）
    kuzureBonus: 20,         // 総くずれボーナス
    // 一撃の見た目の大きさは「倒す数」で4段（小・中・大・特大）。倒す数＝重さ×速さ×いきおい なので、
    // しんそくが続いても、軽い問題と重い問題・いきおいの段で絵が変わる（毎回最大にしない）。しんそくは最低でも「中」
    // 境目は学年べつ（小5の問題は重い＝ w が大きいので、同じ境目だと ほとんどが特大になる）
    tierAt: { 2: [26, 44, 100], 5: [28, 60, 130] },
    tierRun: 2,              // 特大がこれだけ続いたら、次は「大」の絵にする（数は変えない。同じ絵を続けない）
    powFull: 120,            // これだけ倒すと、斬撃の大きさ・飛ぶ高さが最大
    hitstop: [30, 55, 90, 105],
    shake: [4, 8, 13, 17],
    flash: [0.05, 0.1, 0.16, 0.2],
    special: { boss: { hitstop: 150, shake: 16, flash: 0.18 }, rush: { hitstop: 30, shake: 7, flash: 0.08 }, fin: { hitstop: 160, shake: 18, flash: 0.2 },
      nige: { hitstop: 110, shake: 12, flash: 0.14 } },

    // ---- いきおい
    ikioiAt: [3, 6, 10, 15],
    ikioiMul: [1.0, 1.2, 1.5, 1.8, 2.0],
    omamoriBack: 10,         // 連続正解でおまもり復活

    // ---- 前線
    front0: 0.5,
    frontSpeed: 0.06,        // 1秒あたり（timed の問題が出ている間だけ）
    frontSpeedEarly: 0.05,   // 最初の3合戦
    earlyBattles: 3,
    quietMs: 30000,          // はじめての合戦の最初のこの間は、押し切られ（おしくらまんじゅう）を起こさない
    quietCap: 0.9,
    // 正解で押し返す量 = これ × 迫る速さ × その子のペース（ms÷T の移動平均）× par.T 秒。
    // 「いつもの自分のペース」で答えると前線がほぼ動かず、それより速いと押し返し、遅いと寄られる
    push: { S: 1.2, A: 1.05, B: 0.95, none: 0.9 },
    pace0: 0.7,              // ペースの初期値（記録がまだ無いとき）
    paceMin: 0.4,
    paceMax: 2.5,
    pushMax: 0.3,
    pushCalm: 0.01,          // 時間の圧をかけない問題の正解で押し返す量
    missStep: 0.03,          // ミスで群れが一歩前へ
    frontX0: 0.42,           // 前線 0 のときの群れの先頭
    frontX1: 0.7,            // 前線 1（主人公の目の前）
    arenaX: 0.27,            // 一騎打ちの間、群れがさがる位置
    nigeX: 0.34,             // にげ武将との一騎打ちの間（一歩引くだけ）
    oshiBack: 0.7,
    oshiSlow: 0.85,
    kuzureBack: 0.35,
    meleeFront0: 0.58,       // 大乱戦のはじまりの前線
    rallyMiss: 2,            // 直近5問でこの数ミスしたら立て直し
    rallyN: 2,               // 立て直しの間の sure の数
    rallySlow: 0.5,

    // ---- 考えている間の「ため」（時間の圧をかけない問題の間。絵と音の両方が 5 秒以上止まらないように）
    idleFirst: 1700,         // 問題が出てから最初の「ため」まで
    idleEvery: [2300, 3100], // そのあとの間隔

    // ---- 戦場
    lanes: 10,
    mobMax: 210,
    mobMaxMelee: 240,        // 大乱戦は密度最大
    mobSize: 58,             // u
    mobGap: 38,              // u（同じ列の前後の間隔）
    mobGapMelee: 33,
    walk: 0.10,              // 1秒に進む x
    rushIn: 1.2,             // 穴を埋めに走るときの上限
    heroX: 0.86,
    heroZ: 0.56,
    heroH: 150,              // u
    bossX: 0.47,
    nigeBossX: 0.56,
    horizon: 0.43,           // 画面の高さに対する地平線の位置
    nightStars: 1400,        // これだけ星が返ると空がほぼ夜になる

    // ---- 描く量の上限（実機の fps を見て落とせるように、ここにまとめる。ARCHITECTURE 8章：敵 250・粒 500・文字 40）
    particleMax: 420,
    textMax: 36,
    starFlyMax: 260,         // 同時に飛ぶ星
    skyStarMax: 1400,        // 空に残す星
    starTrail: true,         // 星の尾
    // 解像度の自動調整（KG.Platform.perf.scale）がここまで下がったら「かるい絵」にする：粒と飛ぶ星を lowK 倍に、尾は細い1本に
    lowScale: 0.75,
    lowK: 0.6,

    // ---- 結果
    star3Acc: 0.9,           // 合戦の★：正答率
    star3S: 0.4,             // 合戦の★：しんそく率
    levelBase: 500,          // レベル n → n+1 に要る星 = levelBase + levelStep × (n−1)
    levelStep: 150,
    nakamaMax: 300,

    // ---- 続ける理由（地図・解放・きょうのぶん）。威力には影響しない
    dailyGoal: 3,            // 1日にこの数の合戦で「きょうのぶんは ばっちり！」（続けてもよい。罰はなし）
    // 解放：レベルで開く見た目と手ざわり。k = 'w' 武器 / 's' マフラーの色 / 'h' かぶと飾り / 't' 斬撃の尾の色（中身は下の ZB.Wear）。
    // レベルに要る星の合計：Lv3 1150・Lv5 2900・Lv7 5250・Lv9 8200・Lv11 11750・Lv13 15900・Lv15 20650・Lv17 26000・Lv19 31950・
    // Lv21 38500・Lv23 45650・Lv25 53400・Lv27 61750・Lv30 75400。1合戦 1200〜3000 なので、1日目に3つ（3合戦目で「やり」）、あとは1〜2日に1つ
    unlocks: [
      { lv: 3, k: 's', id: 'akane' }, { lv: 5, k: 't', id: 'kin' }, { lv: 7, k: 'w', id: 'yari' }, { lv: 9, k: 'h', id: 'mikazuki' },
      { lv: 11, k: 's', id: 'wakaba' }, { lv: 13, k: 't', id: 'sakura' }, { lv: 15, k: 'w', id: 'uchiwa' }, { lv: 17, k: 'h', id: 'hoshi' },
      { lv: 19, k: 's', id: 'sora' }, { lv: 21, k: 't', id: 'honoo' }, { lv: 23, k: 'h', id: 'tsuno' }, { lv: 25, k: 's', id: 'momo' },
      { lv: 27, k: 't', id: 'gin' }, { lv: 30, k: 'h', id: 'kanmuri' },
    ],
    unlockByBattle: 2,       // 最初の1つは、レベルに届いていなくても、この合戦数までに必ず開く（初日の2合戦目までに1つ）
    campSlots: 6,            // 本陣にならぶ席の数（なかま → もうすぐなかまの にげ武将 の順にうまる）
  };

  // 見た目と手ざわりの中身（ZB.Tune.unlocks の id）。base / fude / none は最初から持っている
  ZB.Wear = {
    w: ['fude', 'yari', 'uchiwa'],                                        // 武器：大筆＝横なぎ／やり＝つきぬけ／大うちわ＝たつまき
    s: { base: null, akane: '#ff5a4a', wakaba: '#7ddc6a', sora: '#6fd0ff', momo: '#ff9ac8' },   // マフラー（base＝その子の色）
    h: ['none', 'mikazuki', 'hoshi', 'tsuno', 'kanmuri'],                 // かぶと飾り
    t: {                                                                  // 斬撃の尾（base＝その子の色）
      base: null,
      kin: { main: '#ffb52e', hi: '#ffe28a', lo: '#c47a1c', glow: '255,214,110' },
      sakura: { main: '#ff7fb0', hi: '#ffc4dc', lo: '#c4507e', glow: '255,170,205' },
      honoo: { main: '#27c9d6', hi: '#a5f3f0', lo: '#168a9c', glow: '140,240,240' },
      gin: { main: '#b9c4e6', hi: '#ffffff', lo: '#8088b8', glow: '230,236,255' },
    },
    first: { w: 'fude', s: 'base', h: 'none', t: 'base' },
  };

  // プレイヤーの色（主人公の服・斬撃のふち）
  ZB.Colors = {
    aoi: { main: '#2f8fe6', hi: '#7cc6ff', lo: '#1c5fb0', scarf: '#ffd84a', glow: '120,198,255' },
    yuki: { main: '#8f6fe6', hi: '#d5c6ff', lo: '#5b3fb0', scarf: '#ffffff', glow: '205,190,255' },
    guest: { main: '#2fb58a', hi: '#8fe8c4', lo: '#1c7f60', scarf: '#ffd84a', glow: '150,235,200' },
  };

  // 切り絵の基本色
  ZB.Ink = '#1b2050';
})();
