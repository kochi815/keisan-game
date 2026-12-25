/*
 * ズバッと！ほしがえし — 定数（数値はすべてここ。プレイテストで合わせる）
 * 時間は ms、戦場の x は 0〜1（左端〜右端）、z は 0〜1（奥〜手前）。u は「1024×768 のときの 1px」。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});

  ZB.Tune = {
    // ---- テンポ
    nextDelay: 75,          // 正解 → 次の問題を出すまで（出てから 0.1 秒で はっきり濃くなる。契約は 150 以内に読める）
    firstDelay: 520,         // 合戦のはじまり → 1問目
    idlePause: 20000,        // 入力がなければ自動でひとやすみ
    revealGrace: 8000,       // 答えが出てから自動の一時停止までの最短（出た 0.5 秒後に止まると、読むひまがない）

    // ---- 幕
    vanMs: 20000,            // 先陣（時間固定）
    vanSure: 1,              // 先陣のはじめに出す sure の数
    vanSureFirst: 5,         // 生まれて初めての合戦だけ
    duelN: { 2: 3, 5: 4 },   // 武将の一騎打ちの問題数（学年べつ）
    rushMs: 10000,
    rushWallMax: 20000,      // 時計が止まる問題をはさんでも、ここを過ぎたら次の正解で終わる           // 流星タイム
    rushMaxKeys: 2,
    rushHeavyMax: 1,         // 流星タイムに重い問題が出たら、残りは sure にする
    genCombo: { 2: 3, 5: 3 },// 総大将の連撃の問題数
    genTier: { 2: 'easy', 5: 'core' },
    holdBossDown: 950,       // 見せ場（問題を出さない時間）：武将をたおした
    finaleMs: 2100,          // とどめ → 結果の画面

    // ---- 一撃
    killBase: 12,
    weightSec: 2.5,          // 問題の重さ = par.T 秒 ÷ これ（0.8〜3.0）
    weightMin: 0.8,
    weightMax: 3.0,
    speedMul: { S: 2.0, A: 1.5, B: 1.0 },
    killMin: 12,
    killFirst: 26,           // 最初の1問は必ずこれ以上（仕様は 20 以上。つかみなので「中」の大きさにする）
    killRevealed: 3,         // 答えを見て打ったとき
    killRush: [30, 45],      // 流星タイムの1発
    bossBowl: 40,            // 武将が星になってなぎ倒す数
    genBonus: 60,            // 総大将がはき出す星
    kuzureBonus: 20,         // 総くずれボーナス
    // 一撃の見た目の大きさは「倒す数」で4段に分ける（小・中・大・特大）。倒す数＝重さ×速さ×いきおい なので、
    // しんそくが続いても、軽い問題と重い問題・いきおいの段で絵が変わる（毎回最大にしない）。
    // 重さ×いきおい＝2 のとき ナイス 24体＝小／はやい 36体＝中／しんそく 48体＝大。しんそくは最低でも「中」
    tierAt: [26, 44, 80],
    powFull: 120,            // これだけ倒すと、斬撃の大きさ・飛ぶ高さが最大
    hitstop: [30, 55, 90, 105],
    shake: [4, 8, 13, 17],
    flash: [0.05, 0.1, 0.16, 0.2],
    special: { boss: { hitstop: 150, shake: 16, flash: 0.18 }, rush: { hitstop: 30, shake: 7, flash: 0.08 }, fin: { hitstop: 160, shake: 18, flash: 0.2 } },

    // ---- いきおい
    ikioiAt: [3, 6, 10, 15],
    ikioiMul: [1.0, 1.2, 1.5, 1.8, 2.0],
    omamoriBack: 10,         // 連続正解でおまもり復活

    // ---- 前線
    front0: 0.5,
    frontSpeed: 0.06,        // 1秒あたり（timed の問題が出ている間だけ）。2〜3秒考えると群れが目に見えて寄ってくる速さ
    frontSpeedEarly: 0.05,   // 最初の3合戦
    earlyBattles: 3,
    // 正解で押し返す量 = これ × 迫る速さ × その子のペース（ms÷T の移動平均）× par.T 秒。
    // 「いつもの自分のペース」で答えると前線がほぼ動かず、それより速いと押し返し、遅いと寄られる
    push: { S: 1.2, A: 1.05, B: 0.95, none: 0.9 },
    pace0: 0.7,              // ペースの初期値（記録がまだ無いとき。確実に解ける問題は T の 0.5〜0.8 倍で答える子が多い）
    paceMin: 0.4,
    paceMax: 2.5,
    pushMax: 0.3,
    pushCalm: 0.01,          // 時間の圧をかけない問題（その間、群れは寄ってこない）の正解で押し返す量
    missStep: 0.03,          // ミスで群れが一歩前へ
    frontX0: 0.42,           // 前線 0 のときの群れの先頭
    frontX1: 0.7,            // 前線 1（主人公の目の前）
    arenaX: 0.27,            // 一騎打ちの間、群れがさがる位置
    oshiBack: 0.7,
    oshiSlow: 0.85,
    kuzureBack: 0.35,
    rallyMiss: 2,            // 直近5問でこの数ミスしたら立て直し
    rallyN: 2,               // 立て直しの間の sure の数
    rallySlow: 0.5,

    // ---- 戦場
    lanes: 10,
    mobMax: 210,
    mobSize: 58,             // u
    mobGap: 38,              // u（同じ列の前後の間隔）
    walk: 0.10,              // 1秒に進む x
    rushIn: 1.2,            // 穴を埋めに走るときの上限
    heroX: 0.86,
    heroZ: 0.56,
    heroH: 150,              // u
    bossX: 0.47,
    horizon: 0.43,           // 画面の高さに対する地平線の位置
    nightStars: 900,         // これだけ星が返ると空がほぼ夜になる
    particleMax: 420,
    textMax: 36,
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
