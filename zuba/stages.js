/*
 * ズバッと！ほしがえし — 国とステージの設定（合戦を「設定」で切りかえるための1か所）
 * 国とり地図：8つの国 × 3合戦（一のとりで・二のとりで・城）＝ 24 ステージ。地図の道順は KUNI の並び順。
 *   ステージ id ＝ 国の id ＋ 1〜3（kusa1 / kusa2 / kusa3 / take1 …）。3 が城。
 *   1つのステージ ＝ { id, kuni（国の id）, ki（国の番号 0〜7）, n（1〜3）, kind: 'toride'|'shiro', pal（配色）, bg（背景の鍵。城は門が城になる）,
 *                     mobs（敵の見た目）, mix（敵4種の割合）, melee（④大乱戦を入れるか）, gen（総大将のくせ）, look（総大将の見た目。art-chars.js の BOSS_LOOK）,
 *                     half（曲を後半から始めるか）}
 *   gen = { combo: 連撃の問題数（省くと tune.genCombo）, comboAdd: 学年の標準に足す数, tier: 連撃の層（省くと tune.genTier。'review' なら にげ武将を先に）,
 *           tiers: 層を順にくり返す（ふたご）, quick: 即答型だけにするか, kuse: くせの名前（text.js の genSub_<kuse>）}
 *   総大将のくせが付くのは城だけ（例外：草原の二のとりで＝早打ち）。とりでは標準の形。国1のとりで2つだけ ④ のない短い合戦（はじめの2合戦）。
 *   同じ国の3合戦が同じ絵に見えないように、合戦ごとに少しずつ変える（下の VARY と MIX）：敵の割合・総大将の見た目・曲の始まる所。
 *   はじめの日に続けて遊ぶ草原の3つは、時間帯（夕やけ → 月夜 → まっかな夕やけと かがり火）と敵の色も変える。
 * 2しゅうめ から（8国をぜんぶ取ったあと。何しゅうでも続く）：ステージ id ＝ もとの id ＋ '_2'・'_3' …（kusa1_2）。設定は下の SEASONS（季節）と LAP で作る。
 *   しゅうごとに季節が変わる（さくら → もみじ → 雪 → ほたる → さくら …）：配色・木・空からふるもの・敵とボスの色・曲・総大将のくせ が替わり、
 *   空の時間が 1しゅうめ と逆になる（1しゅうめ＝夕やけ → 夜 → 夜明け／2しゅうめ＝夜 → 流星で朝 → まひる）。合戦ごとに「おだい」が1つ付く。
 *   ふやすときは SEASONS に1つ足す（配色は もとの国の色と まぜて作るので、国ごとに書かなくてよい）。
 * 配色は「夕やけ・夜・夜明け」の3つの時間帯ぶん（art-bg.js がこのとおりに背景を作る）。国1〜3は かざり（草・竹・雪）まで作り込み、
 * 4〜8 は配色と くせの差し替え（かざりは山の形を少し変えるだけ）。
 * DOM に触らない（tools/sim-zuba.js が Node で読む）。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});

  // ---- 配色。sky[時間帯] = [[位置, 色]…]、land[時間帯] = { far, near, gate, g:[帯5本], tuft, edge }、cloud = [夕やけ[2色], 夜[2色]]
  var PAL = {
    kusa: {      // 夕やけの草原（朱・桃・金）
      sky: [
        [[0, '#33276f'], [0.32, '#7c3a86'], [0.6, '#dd5a56'], [0.84, '#ff9a4f'], [1, '#ffd27a']],
        [[0, '#060a2a'], [0.5, '#121a54'], [0.85, '#2a3384'], [1, '#474c9e']],
        [[0, '#3a6cc0'], [0.45, '#8db0e8'], [0.76, '#ffd6a0'], [1, '#fff0b8']],
      ],
      land: [
        { far: '#8a4283', near: '#5e2f70', gate: '#3a2356', g: ['#ee8a5c', '#dd6f54', '#c65a52', '#aa4a53', '#8f3d54'], tuft: '#7a3350', edge: 'rgba(255,225,170,0.5)' },
        { far: '#1e2768', near: '#171e56', gate: '#0f1440', g: ['#4048a2', '#383f94', '#303684', '#292e74', '#222766'], tuft: '#1a1e54', edge: 'rgba(150,165,255,0.35)' },
        { far: '#9cb3e6', near: '#7a94d2', gate: '#6a7dbe', g: ['#f9e79a', '#e8dc82', '#c9d274', '#a8c46a', '#8ab262'], tuft: '#6c9a50', edge: 'rgba(255,255,255,0.6)' },   // 夜明け：朝の光の草原（金 → わかば色）
      ],
      cloud: [['#ffc2a0', '#ff9f8c'], ['#2a3484', '#222a70']],
      sun: '#fff1b8', decor: '',
    },
    // 草原の二のとりで：月夜の草原（あい色の空と大きな月、青みどりの地面）。流星タイムで、空がむらさきに光る
    kusa2: {
      kind: 'kusa', moon: true,
      sky: [
        [[0, '#0a1440'], [0.38, '#16306e'], [0.68, '#2c6496'], [0.88, '#6fb4bc'], [1, '#c4ead0']],
        [[0, '#0c0830'], [0.45, '#2a1a68'], [0.8, '#5a349c'], [1, '#8a58bc']],
        [[0, '#3a6cc0'], [0.45, '#8db0e8'], [0.76, '#ffd6a0'], [1, '#fff0b8']],
      ],
      land: [
        { far: '#2a5a8c', near: '#1e4472', gate: '#122a50', g: ['#5aa4a0', '#468c92', '#377682', '#2c6272', '#235062'], tuft: '#1a3e52', edge: 'rgba(210,255,240,0.45)' },
        { far: '#3a2a80', near: '#2c2068', gate: '#1a1248', g: ['#5c58b0', '#504ca2', '#444292', '#3a3882', '#302f70'], tuft: '#262560', edge: 'rgba(200,180,255,0.4)' },
        { far: '#9cb3e6', near: '#7a94d2', gate: '#6a7dbe', g: ['#f9e79a', '#e8dc82', '#c9d274', '#a8c46a', '#8ab262'], tuft: '#6c9a50', edge: 'rgba(255,255,255,0.6)' },
      ],
      cloud: [['#6f9cc4', '#4f7cac'], ['#4a3a90', '#3a2c78']],
      sun: '#fdf6cf', decor: '',
    },
    // 草原の城：まっかな夕やけに、黒い雲と かがり火（最後の決戦）
    kusa3: {
      kind: 'kusa', torch: true,
      sky: [
        [[0, '#1e0f38'], [0.3, '#5a1c48'], [0.58, '#b8303c'], [0.82, '#f2602e'], [1, '#ffb43c']],
        [[0, '#0a0620'], [0.5, '#221040'], [0.85, '#4a1c58'], [1, '#7a2e60']],
        [[0, '#3a6cc0'], [0.45, '#8db0e8'], [0.76, '#ffd6a0'], [1, '#fff0b8']],
      ],
      land: [
        { far: '#6a2248', near: '#48183a', gate: '#260c26', g: ['#c8583a', '#a84436', '#8a3634', '#6e2b32', '#56222c'], tuft: '#3c1824', edge: 'rgba(255,200,120,0.5)' },
        { far: '#2c1248', near: '#200c38', gate: '#140624', g: ['#5c2c62', '#4e2456', '#421e4a', '#361840', '#2c1436'], tuft: '#22102c', edge: 'rgba(255,170,160,0.35)' },
        { far: '#9cb3e6', near: '#7a94d2', gate: '#6a7dbe', g: ['#f9e79a', '#e8dc82', '#c9d274', '#a8c46a', '#8ab262'], tuft: '#6c9a50', edge: 'rgba(255,255,255,0.6)' },
      ],
      cloud: [['#7a2a4c', '#5a1e40'], ['#3a1650', '#2c1040']],
      sun: '#ffe08a', decor: '',
    },
    take: {      // 竹林（深い緑と金）
      sky: [
        [[0, '#143a4a'], [0.35, '#2f6b5e'], [0.65, '#9dbb5a'], [0.86, '#f2d36a'], [1, '#fff1a8']],
        [[0, '#04121e'], [0.5, '#0c2a3a'], [0.85, '#1d4a55'], [1, '#33686a']],
        [[0, '#3f8fb0'], [0.45, '#9fd0c8'], [0.76, '#ffe3a0'], [1, '#fff4c0']],
      ],
      land: [
        { far: '#2f6a5a', near: '#1f5248', gate: '#173a36', g: ['#b7c95a', '#9db552', '#7f9f4a', '#638744', '#4c6f3e'], tuft: '#3a5a34', edge: 'rgba(255,245,170,0.5)' },
        { far: '#123644', near: '#0e2a38', gate: '#0a1e2a', g: ['#2f6a66', '#285c5c', '#214e52', '#1b4046', '#16343c'], tuft: '#123034', edge: 'rgba(150,235,220,0.35)' },
        { far: '#9fd0c0', near: '#7fbaa6', gate: '#63a08e', g: ['#e9e08a', '#d9cf74', '#c4bb62', '#aca654', '#948f48'], tuft: '#7a7a3c', edge: 'rgba(255,255,255,0.6)' },
      ],
      cloud: [['#e8f0a8', '#c6dc8a'], ['#1d4a55', '#163c46']],
      sun: '#fff6c0', decor: 'bamboo',
    },
    yuki: {      // 雪山（うす紫と白）
      sky: [
        [[0, '#2a2f6e'], [0.35, '#6a5aa0'], [0.65, '#e08aa8'], [0.86, '#ffc0a0'], [1, '#ffe6c8']],
        [[0, '#070b2c'], [0.5, '#141c58'], [0.85, '#2c3a8c'], [1, '#5560b0']],
        [[0, '#4a80d0'], [0.45, '#a8c8f0'], [0.76, '#ffe0c0'], [1, '#fff4e0']],
      ],
      land: [
        { far: '#b8a8d8', near: '#8f86c4', gate: '#5a5296', g: ['#f4eef8', '#e6def0', '#d4cbe6', '#bfb6da', '#a9a0cc'], tuft: '#8a80b8', edge: 'rgba(255,255,255,0.7)' },
        { far: '#3a4290', near: '#2c3378', gate: '#1c2258', g: ['#7c86cc', '#6c76bc', '#5c66aa', '#4e5898', '#424a86'], tuft: '#363e78', edge: 'rgba(200,210,255,0.4)' },
        { far: '#c8d8f4', near: '#a8c0ea', gate: '#88a4d8', g: ['#ffffff', '#f2f4fc', '#e2e8f8', '#d0daf2', '#bccaea'], tuft: '#9ab0dc', edge: 'rgba(255,255,255,0.8)' },
      ],
      cloud: [['#ffd8d0', '#f0b4c4'], ['#2c3a8c', '#222e74']],
      sun: '#fff4e0', decor: 'snow',
    },
    umi: {       // 夕なぎの海（空の色をうつす水面）
      sky: [
        [[0, '#1f3a6e'], [0.35, '#4a6a9c'], [0.62, '#e8866a'], [0.85, '#ffb866'], [1, '#ffe09a']],
        [[0, '#040c26'], [0.5, '#0c1f4c'], [0.85, '#1c3a78'], [1, '#2f5a98']],
        [[0, '#3a86c8'], [0.45, '#92cdea'], [0.76, '#ffe2b0'], [1, '#fff4cc']],
      ],
      land: [
        { far: '#4a5a94', near: '#34467c', gate: '#23305c', g: ['#f2b07a', '#d6917e', '#a8808f', '#76709c', '#525f96'], tuft: '#3f4c84', edge: 'rgba(255,235,190,0.6)' },
        { far: '#16245a', near: '#101c4a', gate: '#0a1236', g: ['#2c4a8c', '#26407e', '#203670', '#1b2d62', '#162554'], tuft: '#12204a', edge: 'rgba(150,190,255,0.4)' },
        { far: '#8fb8dc', near: '#74a2cc', gate: '#5a88b8', g: ['#bfe6f0', '#a4d8ea', '#8cc8e2', '#76b6d8', '#62a4cc'], tuft: '#4e90bc', edge: 'rgba(255,255,255,0.7)' },
      ],
      cloud: [['#ffd0a8', '#ffab90'], ['#1c3a78', '#162e64']],
      sun: '#fff0c0', decor: '',
    },
    kazan: {     // 火山（赤い空と黒い岩）
      sky: [
        [[0, '#2a1238'], [0.35, '#6a1f3c'], [0.62, '#c8382e'], [0.85, '#ff7a2e'], [1, '#ffc04a']],
        [[0, '#0c0616'], [0.5, '#24102c'], [0.85, '#4a1a34'], [1, '#7a2a34']],
        [[0, '#5a6cb8'], [0.45, '#b0a8d8'], [0.76, '#ffd0a0'], [1, '#fff0c0']],
      ],
      land: [
        { far: '#5a1e34', near: '#3e1528', gate: '#280e1c', g: ['#c8503a', '#a84034', '#88342f', '#6c2a2c', '#542228'], tuft: '#3c1820', edge: 'rgba(255,200,120,0.55)' },
        { far: '#2a1028', near: '#1e0c1e', gate: '#140814', g: ['#5a2440', '#4e1f38', '#421a30', '#36162a', '#2c1224'], tuft: '#220e1c', edge: 'rgba(255,140,110,0.4)' },
        { far: '#b89ab8', near: '#9c80a4', gate: '#80668c', g: ['#f0c890', '#e2b47e', '#d2a070', '#c08c64', '#ac7a5a'], tuft: '#946850', edge: 'rgba(255,255,255,0.6)' },
      ],
      cloud: [['#ff9a6a', '#e86a50'], ['#4a1a34', '#3a142a']],
      sun: '#ffd88a', decor: 'volcano',
    },
    machi: {     // 城下町（ちょうちんの あかり）
      sky: [
        [[0, '#2c2a66'], [0.35, '#70508c'], [0.62, '#e07a80'], [0.85, '#ffb070'], [1, '#ffe0a0']],
        [[0, '#080a28'], [0.5, '#161a50'], [0.85, '#30307c'], [1, '#504a98']],
        [[0, '#4a7cc8'], [0.45, '#a0c0ec'], [0.76, '#ffdcb0'], [1, '#fff2c8']],
      ],
      land: [
        { far: '#6a4a80', near: '#4a3468', gate: '#33244e', g: ['#e8b070', '#d89a62', '#c48658', '#ac7450', '#946448'], tuft: '#7a5240', edge: 'rgba(255,230,170,0.55)' },
        { far: '#221e5a', near: '#1a1648', gate: '#120f36', g: ['#4a4488', '#403a7a', '#36306c', '#2e285e', '#262252'], tuft: '#1e1a46', edge: 'rgba(190,180,255,0.38)' },
        { far: '#a8b4e0', near: '#8c9cd0', gate: '#7084be', g: ['#f4dca0', '#e8ca8c', '#dab87c', '#caa46e', '#b89262'], tuft: '#a08056', edge: 'rgba(255,255,255,0.6)' },
      ],
      cloud: [['#ffc8a8', '#f8a098'], ['#30307c', '#262668']],
      sun: '#fff0b8', decor: 'town',
    },
    kumo: {      // 雲の上（白と桃色の雲の原）
      sky: [
        [[0, '#3a4a9c'], [0.35, '#7a78c8'], [0.62, '#f0a0b8'], [0.85, '#ffc8a8'], [1, '#fff0d0']],
        [[0, '#060a2c'], [0.5, '#121c5c'], [0.85, '#283c94'], [1, '#4a60b8']],
        [[0, '#58a0e8'], [0.45, '#a8d4f8'], [0.76, '#ffe8c8'], [1, '#fff8e4']],
      ],
      land: [
        { far: '#c8a8d8', near: '#a890cc', gate: '#7a68a8', g: ['#fff4f0', '#f8e0e4', '#ecccd8', '#dcb8cc', '#caa4c0'], tuft: '#b890b4', edge: 'rgba(255,255,255,0.8)' },
        { far: '#4a50a0', near: '#3a408c', gate: '#282c6c', g: ['#98a4e0', '#8894d4', '#7884c6', '#6a76b8', '#5c68a8'], tuft: '#505c9c', edge: 'rgba(220,228,255,0.5)' },
        { far: '#d8e4f8', near: '#c0d4f2', gate: '#a0bce6', g: ['#ffffff', '#f6f8ff', '#eaf0fc', '#dce6f8', '#ccdaf2'], tuft: '#b8caea', edge: 'rgba(255,255,255,0.9)' },
      ],
      cloud: [['#ffe0d8', '#f8c0cc'], ['#283c94', '#1e3080']],
      sun: '#fff8e0', decor: '',
    },
    hoshi: {     // 星の都（藍とむらさきの水晶）
      sky: [
        [[0, '#1a1450'], [0.35, '#4a2a8c'], [0.62, '#a04aa8'], [0.85, '#f08a90'], [1, '#ffd890']],
        [[0, '#04041c'], [0.5, '#0e0c40'], [0.85, '#241c70'], [1, '#40309c']],
        [[0, '#4868d0'], [0.45, '#a0b0f0'], [0.76, '#ffd8d0'], [1, '#fff4d8']],
      ],
      land: [
        { far: '#5a3a98', near: '#40287c', gate: '#2a1a5c', g: ['#b888e0', '#9c70cc', '#8460b8', '#6c50a4', '#584290'], tuft: '#48347c', edge: 'rgba(255,230,160,0.6)' },
        { far: '#1e1660', near: '#16104c', gate: '#0e0a38', g: ['#4038a0', '#383090', '#302980', '#282270', '#221c62'], tuft: '#1c1656', edge: 'rgba(200,180,255,0.45)' },
        { far: '#b0b4f0', near: '#98a0e4', gate: '#7c88d4', g: ['#f8e8ff', '#ecd8f8', '#dcc6f0', '#ccb4e6', '#baa2da'], tuft: '#a690cc', edge: 'rgba(255,255,255,0.7)' },
      ],
      cloud: [['#f0b0d0', '#d088c0'], ['#241c70', '#1c165c']],
      sun: '#fff0c8', decor: 'crystal',
    },
  };

  // ---- 敵の見た目（色ちがい4種。kind: 0 ふつう / 1 たて持ち / 2 はた持ち）
  var RED = { helm: '#e8553d', helmLo: '#b93a2a' }, NAVY = { helm: '#3a4190', helmLo: '#272c6b' }, GOLD = { helm: '#f0a23a', helmLo: '#c47a1c' };
  function mob(body, hi, lo, helm, kind) { return { body: body, hi: hi, lo: lo, helm: helm.helm, helmLo: helm.helmLo, kind: kind }; }
  var MOBS = {
    kusa: [mob('#8e96d2', '#b5bcec', '#6b73b2', RED, 0), mob('#e59aa9', '#f8c5ce', '#c7768a', NAVY, 1), mob('#b6a2e2', '#d8caf6', '#9280c6', RED, 2), mob('#7fa6d8', '#a9c9ee', '#5f84ba', GOLD, 0)],
    kusa2: [mob('#6f8fd8', '#a0bbf4', '#4d6bb4', { helm: '#2f9a8c', helmLo: '#1f6e66' }, 0), mob('#8ad0d8', '#c0eef2', '#5ca6b2', NAVY, 1), mob('#a89ae6', '#d2c8fa', '#8070c4', { helm: '#2f9a8c', helmLo: '#1f6e66' }, 2), mob('#d8c8f0', '#f4ecff', '#ae9cd0', GOLD, 1)],
    kusa3: [mob('#7a6a9c', '#a898c8', '#58497a', { helm: '#2a2038', helmLo: '#181024' }, 0), mob('#d86a5a', '#f49a86', '#a84a42', { helm: '#2a2038', helmLo: '#181024' }, 1), mob('#e8a24c', '#ffcf86', '#bc7a30', RED, 2), mob('#9c4a6e', '#c87498', '#74324f', GOLD, 2)],
    take: [mob('#86c2a0', '#b4e2c4', '#5f9c7c', RED, 0), mob('#d8c878', '#f0e4a8', '#b0a052', { helm: '#2f6a5a', helmLo: '#1f4a40' }, 1), mob('#a2b6e2', '#cad8f6', '#7e92c6', RED, 2), mob('#6fb0b8', '#a0d4da', '#4e8e98', GOLD, 0)],
    yuki: [mob('#c4d0f0', '#eef2ff', '#96a6d6', RED, 0), mob('#f0b8cc', '#ffdce6', '#cc90a8', NAVY, 1), mob('#a8a0e0', '#d0caf6', '#8078c0', RED, 2), mob('#9cc8e8', '#c8e4f8', '#70a2c8', GOLD, 0)],
    umi: [mob('#6fb6d8', '#a6dcf0', '#4a8eb4', RED, 0), mob('#f0c090', '#ffe0bc', '#cc9868', NAVY, 1), mob('#8f9ce0', '#bcc6f6', '#6a76bc', GOLD, 2), mob('#7fd0c8', '#b0ece4', '#56a8a0', RED, 0)],
    kazan: [mob('#c88a8a', '#eab4b0', '#a06468', { helm: '#3a2a48', helmLo: '#241830' }, 0), mob('#e8a868', '#ffd09a', '#c08040', RED, 1), mob('#a890c8', '#cfbbea', '#8068a4', GOLD, 2), mob('#d87a6a', '#f6a898', '#b05446', { helm: '#3a2a48', helmLo: '#241830' }, 0)],
    machi: [mob('#a8a4d8', '#cfccf2', '#807cb8', RED, 0), mob('#f0c878', '#ffe6a8', '#c8a050', NAVY, 1), mob('#e8a0b8', '#fcc8d8', '#c47894', GOLD, 2), mob('#8cb8e0', '#b8d8f4', '#6490bc', RED, 0)],
    kumo: [mob('#e8ecff', '#ffffff', '#b8c0e8', RED, 0), mob('#ffd0dc', '#ffeef2', '#e0a0b4', NAVY, 1), mob('#c8d8ff', '#eaf0ff', '#98acdc', GOLD, 2), mob('#f8e8b8', '#fff8dc', '#d4c088', RED, 0)],
    hoshi: [mob('#9a80e0', '#c4b0f8', '#7258bc', GOLD, 0), mob('#e890c8', '#fcbce0', '#c468a4', NAVY, 1), mob('#7890e8', '#a8bcfa', '#5068c4', RED, 2), mob('#b8a0f0', '#dccafc', '#9078cc', GOLD, 0)],
  };

  // ---- 国（地図の道順）。gen は城の総大将のくせ
  var KUNI = [
    { id: 'kusa', gen: {} },                                                               // 基本の形
    { id: 'take', gen: { combo: 5, tier: 'sure', quick: true, kuse: 'hayauchi' } },         // かんたん5連発の早打ち
    { id: 'yuki', gen: { comboAdd: 1, kuse: 'katai' } },                                    // よろいが1枚多い
    { id: 'umi', gen: { comboAdd: 1, tiers: ['easy', 'core'], kuse: 'futago' } },           // ふたご：2種類が交互
    { id: 'kazan', gen: { combo: 5, tier: 'easy', kuse: 'moukou' } },                       // 5連撃
    { id: 'machi', gen: { tier: 'review', kuse: 'shinobi' } },                              // にがて（にげ武将）を連れてくる
    { id: 'kumo', gen: { combo: 6, tier: 'sure', quick: true, kuse: 'hayauchi2' } },        // 6連発の早打ち
    { id: 'hoshi', gen: { combo: 5, tiers: ['sure', 'core', 'easy', 'core', 'easy'], kuse: 'zenbu' } },   // ぜんぶのせ
  ];

  // 敵4種（MOBS の並び）の割合。二のとりで＝たて持ちが多い（一撃で たてが割れる）／城＝はた持ちが多い
  var MIX = [[0.62, 0.17, 0.13, 0.08], [0.32, 0.5, 0.08, 0.1], [0.42, 0.18, 0.32, 0.08]];
  // 合戦ごとの差しかえ
  var VARY = {
    kusa2: { pal: 'kusa2', bg: 'kusa2', mobs: 'kusa2', gen: { tier: 'easy', quick: true, kuse: 'hayauchi' } },
    kusa3: { pal: 'kusa3', bg: 'kusa3#c', mobs: 'kusa3' },
  };

  // ------------------------------------------------------------ 2しゅうめ から：季節
  // sky[0] はじめ（夜）・sky[1] 流星のあと（朝）・sky[2] とどめのあと（ひる）、ground[夜, ひる]、tree[夜, ひる]（中景の木）、tree2（まぜる色）、
  // fall = 空からふるもの（render.js の drawSeason）、boss = ボスのよろい・マントの色、helm = 敵のかぶと
  var SEASONS = [
    { id: 'haru', fall: 'petal',
      sky: [[[0, '#0b1040'], [0.45, '#2c2a78'], [0.78, '#7a4a9c'], [1, '#e88cb4']], [[0, '#3f6fd2'], [0.4, '#8fa6f0'], [0.72, '#ffb4d4'], [1, '#ffe9d6']], [[0, '#2f86e6'], [0.5, '#8fccff'], [0.8, '#ffd6e6'], [1, '#fff4ea']]],
      ground: ['#4a4a94', '#9fd074'], tree: ['#b58ad6', '#ffa9ca'], tree2: ['#9a74c4', '#ff8fb8'], cloud: [['#5a4a94', '#463a80'], ['#ffd8e8', '#f8b8d4']], sun: '#fdf2ff',
      boss: { armor: '#ff8fb8', armorLo: '#cc5c8c', cape: '#fff0f6', capeLo: '#f0b4cc' }, helm: '#ff7fae', helmLo: '#c8507e' },
    { id: 'aki', fall: 'leaf',
      sky: [[[0, '#140e30'], [0.45, '#3a2452'], [0.8, '#8a4a4c'], [1, '#e0904c']], [[0, '#3a7cc8'], [0.45, '#8fc0e4'], [0.75, '#ffd890'], [1, '#ffb75c']], [[0, '#2f74cc'], [0.5, '#8cc6ee'], [0.8, '#ffeaa8'], [1, '#ffd670']]],
      ground: ['#5c3c5e', '#ecb552'], tree: ['#a04a50', '#e8602c'], tree2: ['#8a5a3c', '#f0a02c'], cloud: [['#6a3a54', '#502c48'], ['#fff0d0', '#ffd49a']], sun: '#ffeccc',
      boss: { armor: '#d8742c', armorLo: '#9c4a1a', cape: '#7a2a24', capeLo: '#521a1c' }, helm: '#e88a2c', helmLo: '#a85a18' },
    { id: 'fuyu', fall: 'snow', snow: true,
      sky: [[[0, '#081838'], [0.4, '#123a5c'], [0.7, '#2c7a84'], [1, '#8ad0c4']], [[0, '#4f86d4'], [0.45, '#a0c2ee'], [0.75, '#ffd8cc'], [1, '#fff2e4']], [[0, '#3a86e0'], [0.5, '#9fd0ff'], [1, '#f6fbff']]],
      ground: ['#5a74b4', '#eef4ff'], tree: ['#4a6a94', '#5f8fa8'], tree2: ['#3c5a84', '#4f7f98'], cloud: [['#2a5a78', '#1f4664'], ['#ffffff', '#d4e2f6']], sun: '#f2fbff',
      boss: { armor: '#7fc4e8', armorLo: '#4a8cb8', cape: '#ffffff', capeLo: '#bcd0ea' }, helm: '#6fb4e0', helmLo: '#3f7eac' },
    { id: 'natsu', fall: 'firefly',
      sky: [[[0, '#061428'], [0.5, '#0e3048'], [0.82, '#1e5a5c'], [1, '#6aa870']], [[0, '#1f74d4'], [0.5, '#6cc0ee'], [0.8, '#c8f0c8'], [1, '#fff2a8']], [[0, '#1c6cd8'], [0.5, '#66bcfa'], [1, '#eefcd8']]],
      ground: ['#1f5458', '#74c856'], tree: ['#1f6a58', '#3a9c54'], tree2: ['#2a7a5c', '#58b858'], cloud: [['#1c4a54', '#143a46'], ['#ffffff', '#dcf4ec']], sun: '#fffbd0',
      boss: { armor: '#2f9a5c', armorLo: '#1c6a40', cape: '#ffd23c', capeLo: '#c89a1c' }, helm: '#3aa868', helmLo: '#207444' },
  ];
  var seasonById = {};
  SEASONS.forEach(function (x) { seasonById[x.id] = x; });

  function hex(c) { return parseInt(c.slice(1), 16); }
  // 2つの色をまぜる（t = b の割合）
  function mix(a, b, t) {
    var x = hex(a), y = hex(b), o = 0, i;
    for (i = 16; i >= 0; i -= 8) o = (o << 8) | Math.round(((x >> i) & 255) * (1 - t) + ((y >> i) & 255) * t);
    return '#' + ('000000' + o.toString(16)).slice(-6);
  }
  // 空の色の並び [[位置, 色]…] の、位置 p の色
  function colorAt(stops, p) {
    for (var i = 1; i < stops.length; i++) if (p <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], (p - stops[i - 1][0]) / Math.max(1e-6, stops[i][0] - stops[i - 1][0]));
    return stops[stops.length - 1][1];
  }
  // もとの国の配色 × 季節。地面・空に もとの国の色を残すので、どの国かは分かる
  function seasonPal(base, se) {
    function sky(k, from, t) { return se.sky[k].map(function (q) { return [q[0], mix(q[1], colorAt(base.sky[from], q[0]), t)]; }); }
    function land(from, day, t) {
      var L = base.land[from], g = se.ground[day], T = se.tree[day];
      return { far: mix(L.far, g, t * 0.5), near: mix(L.near, day ? mix(g, '#1b2050', 0.3) : g, t * 0.5), gate: L.gate,
        g: L.g.map(function (c, i) { return mix(c, mix(g, day ? '#5a5a80' : '#101440', i * 0.07), t); }),
        tuft: mix(L.tuft, day ? mix(g, '#2a4030', 0.35) : g, 0.4), edge: day ? 'rgba(255,255,255,0.6)' : 'rgba(200,210,255,0.4)', tree: T, tree2: se.tree2[day] };
    }
    return { kind: base.kind || base.id, season: se.id, moon: true, snow: !!se.snow, ti: [1, 0, 2],
      sky: [sky(0, 1, 0.3), sky(1, 2, 0.2), sky(2, 2, 0.25)], land: [land(1, 0, 0.4), land(2, 1, 0.5), land(2, 1, 0.34)], cloud: se.cloud, sun: se.sun, decor: base.decor };
  }
  // 敵：体の色に季節の色を少しまぜ、かぶとと頭のかざりを季節のものに（たて・はたは そのまま）
  function seasonMobs(list, se) {
    return list.map(function (m, i) { return { body: mix(m.body, se.boss.armor, 0.22), hi: mix(m.hi, '#ffffff', 0.2), lo: mix(m.lo, se.boss.armorLo, 0.25), helm: i % 2 ? m.helm : se.helm, helmLo: i % 2 ? m.helmLo : se.helmLo, kind: m.kind, hat: se.id }; });
  }
  Object.keys(PAL).forEach(function (k) { PAL[k].id = k; });
  // '<名前>@<季節>' を、もとの名前と季節に分ける
  function split(name) { var a = String(name || '').replace('#c', '').split('@'); return { base: a[0], season: seasonById[a[1]] || null }; }
  var madePal = {}, madeMobs = {};

  // 2しゅうめ からの、総大将のくせ：城は1しゅうめ と ちがうくせに、二のとりでも くせを持つ
  var LAP_GEN = [
    { combo: 5, tier: 'sure', quick: true, kuse: 'hayauchi' }, { comboAdd: 1, kuse: 'katai' }, { comboAdd: 1, tiers: ['easy', 'core'], kuse: 'futago' }, { combo: 5, tier: 'easy', kuse: 'moukou' },
    { tier: 'review', kuse: 'shinobi' }, { combo: 6, tier: 'sure', quick: true, kuse: 'hayauchi2' }, { combo: 5, tiers: ['sure', 'core', 'easy', 'core', 'easy'], kuse: 'zenbu' },
  ];
  var LAP_FORT = [{ tier: 'easy', quick: true, kuse: 'hayauchi' }, { tiers: ['easy', 'core'], kuse: 'futago' }, { comboAdd: 1, kuse: 'katai' }, { combo: 5, tier: 'easy', kuse: 'moukou' }];
  // 敵4種の割合：1しゅうめ と並びが変わる（一のとりで＝たて と はたが半々／二のとりで＝はたの むれ／城＝たての かべ）
  var LAP_MIX = [[0.28, 0.3, 0.3, 0.12], [0.16, 0.18, 0.54, 0.12], [0.18, 0.56, 0.18, 0.08]];
  // おだい：合戦ごとに1つ。達成の線は、その子の さいきんの記録から（meta.js の odaiLine）。いつも同じ合戦に同じ おだい が来ないように、しゅうごとにずらす
  //   rush 流星タイムの問数 / miss まちがいの数 / combo れんぞく正解 / quick 九九1もんの秒 / kuzure 総くずれの回数 / duel 武将をノーミスで / kaeshi 突撃・大技を はねかえした数
  var ODAI = ['rush', 'combo', 'duel', 'miss', 'kaeshi', 'kuzure', 'quick'];

  var LIST = [], byId = {}, kuniById = {}, N = 3 * KUNI.length;
  KUNI.forEach(function (k, ki) {
    k.i = ki; k.pal = k.id; k.mobs = k.id; k.stages = [];
    kuniById[k.id] = k;
    for (var n = 1; n <= 3; n++) {
      var st = {
        id: k.id + n, kuni: k.id, ki: ki, n: n, kind: n === 3 ? 'shiro' : 'toride', pal: k.id, bg: k.id + (n === 3 ? '#c' : ''), mobs: k.id,
        melee: !(ki === 0 && n < 3),                // 国1のとりで2つは ④ のない短い合戦（はじめの2合戦）
        gen: n === 3 ? k.gen : {}, i: LIST.length, mix: MIX[n - 1], half: n === 2, look: (n === 3 ? 'lord_' : n === 2 ? 'ban_' : 'tai_') + k.id,
        lap: 1, season: '', odai: '', bgm: k.id,
      }, v = VARY[st.id], key;
      for (key in v) st[key] = v[key];
      LIST.push(st); byId[st.id] = st; k.stages.push(st);
    }
  });

  // しゅう lap（1〜）の季節（1しゅうめ は null）
  function seasonOf(lap) { return lap >= 2 ? SEASONS[(lap - 2) % SEASONS.length] : null; }
  // しゅう lap の、もとのステージ st0 にあたるステージ（lap 1 は そのまま）。1回作ったら使い回す
  function lapStage(st0, lap) {
    if (!(lap >= 2)) return st0;
    var id = st0.id + '_' + lap, se = seasonOf(lap), st, key, turn = lap - 2;
    if (byId[id]) return byId[id];
    st = {}; for (key in st0) st[key] = st0[key];
    st.id = id; st.lap = lap; st.season = se.id; st.melee = true;
    st.pal = st0.kuni + '@' + se.id; st.bg = st.pal + (st0.n === 3 ? '#c' : ''); st.mobs = st.pal; st.mix = LAP_MIX[st0.n - 1]; st.half = st0.n !== 2;
    st.look = st0.look + '@' + se.id;
    st.gen = st0.n === 3 ? LAP_GEN[(st0.ki + 1 + 3 * turn) % LAP_GEN.length] : st0.n === 2 ? LAP_FORT[(st0.ki + turn) % LAP_FORT.length] : {};
    st.odai = ODAI[(st0.i + 3 * turn) % ODAI.length];
    st.bgm = KUNI[(st0.ki + 3 * (lap - 1)) % KUNI.length].id;
    return (byId[id] = st);
  }
  // id → ステージ（'kusa1_2' は、はじめて引かれたときに作る）
  function get(id) {
    var m;
    if (byId[id]) return byId[id];
    m = /^([a-z]+[1-3])_(\d{1,4})$/.exec(String(id || ''));
    return m && byId[m[1]] && +m[2] >= 2 ? lapStage(byId[m[1]], +m[2]) : null;
  }

  // ============================================================ にげモク（まちがえた問題を持って にげる いたずらもの。12人）
  // どの計算を持って にげるかは決まっている（同じ計算なら 必ず同じ子が来る → つかまえたくなる）。名前・せいかくは text.js、絵は art-foe.js。
  // 直しきると なかま。なかまの記録（save.nakama）の c に この id が入る。前の版の記録（c が無い）は、式から だれかを決める（Foes.guess）
  var FOE_LIST = ['moku', 'pyon', 'tsubo', 'teru', 'onigiri', 'donguri', 'kasa', 'neko', 'daruma', 'nemu', 'hanabi', 'koma'];
  var FOE_OF = {
    moku: 'add_10 comp_10 add_3 add_2d2d_5 sub_2d2d_5 add_3d sub_3d sub_1000 div_rem_5',
    pyon: 'add_carry add_2d1d_c mul_2d1d mul_round mul_teens mul_3d1d mul_2d2d',
    tsubo: 'sub_10 sub_tens sub_2d1d_nb pct_easy pct_dec percent ratio_easy ratio',
    teru: 'sub_borrow sub_2d1d_b dec_shift dec_add dec_sub unit_easy unit_metric unit_time',
    onigiri: 'mul_1 mul_2 mul_5 mul_mix_5 div_basic_5 inv_easy',
    donguri: 'mul_3 mul_4 t25_easy trick_25 dist_easy trick_dist sq',
    kasa: 'mul_6 mul_7 dec_easy dec_mul_int dec_mul dec_div',
    neko: 'mul_8 mul_9 mul_mix frac_easy frac_add_same frac_add_diff frac_sub_diff',
    daruma: 'add_tens add_2d1d_nc add_2d2d_nc add_hundreds add_2d2d_c add_2d2d_100 add_3d_3 div_2d1d div_round div_3d1d gcd_lcm',
    nemu: 'sub_2d2d_nb sub_2d2d_b sub_100 sub_3d_3 reduce_easy frac_reduce frac_dec',
    hanabi: 'div_basic mul_tens mul_2d1d_easy div_rem mul_2d1d_3 frac_mul_int frac_mul frac_div pi_mul',
    koma: 'add_blank sub_blank mul_blank inverse mixed_ops',
  }, foeOf = {};
  FOE_LIST.forEach(function (id) { FOE_OF[id].split(' ').forEach(function (k) { foeOf[k] = id; }); });
  ZB.Foes = {
    list: FOE_LIST,
    of: function (skill) { return foeOf[skill] || 'moku'; },
    // 前の版の なかま（式と名前だけ）→ だれか。同じ式なら いつも同じ子
    guess: function (key) {
      var t = String(key || ''), m = /([2-9])\s*×\s*([2-9])/.exec(t), i, h = 0;
      if (m) return foeOf['mul_' + m[1]];
      if (/[□？?]/.test(t)) return 'koma';
      for (i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0;
      return FOE_LIST[h % FOE_LIST.length];
    },
  };

  ZB.Stages = {
    PAL: PAL, MOBS: MOBS, KUNI: KUNI, list: LIST,
    SEASONS: SEASONS, ODAI: ODAI, N: N,
    get: get,
    at: function (i, lap) { return LIST[i] ? lapStage(LIST[i], lap || 1) : null; },        // しゅう lap の i 番目（0〜23）
    of: function (kuniId, n, lap) { var k = kuniById[kuniId]; return k ? lapStage(k.stages[n - 1], lap || 1) : null; },
    seasonOf: seasonOf,
    kuni: function (id) { return kuniById[id] || null; },
    // 総大将の見た目の名前（art-chars.js の BOSS_LOOK）
    lookOf: function (st) { return (st && st.look) || 'gen'; },
    // 大乱戦の まん中の ばんちょう：その国の番長。二のとりでは さいごの大将が番長なので、隊長の姿
    midOf: function (st) { return st ? (st.n === 2 ? 'tai_' : 'ban_') + st.kuni + (st.season ? '@' + st.season : '') : 'gen2'; },
    // 背景の鍵（'kusa' / 'kusa#c'）→ 配色。'#c' は城（門のかわりに城が立つ）、'@haru' などは季節
    palOf: function (bg) {
      var q = split(bg), key = q.base + '@' + (q.season ? q.season.id : ''), base = PAL[q.base] || PAL.kusa;
      return q.season ? madePal[key] || (madePal[key] = seasonPal(base, q.season)) : base;
    },
    // 敵の見た目4種（'kusa'・'kusa@haru'）
    mobsOf: function (name) {
      var q = split(name), base = MOBS[q.base] || MOBS.kusa;
      return q.season ? madeMobs[name] || (madeMobs[name] = seasonMobs(base, q.season)) : base;
    },
    split: split,
    // 次の合戦のステージ。want（地図や URL の ?stage= で選んだ id）が無ければ、地図の「つぎに行く所」
    pick: function (save, want) {
      if (want && get(want)) return get(want);
      return ZB.Meta ? ZB.Meta.next(save) : LIST[0];
    },
  };

  // ---- 一騎打ちの相手：国ごとに1人（8人。どの合戦に だれが出るかは 下の of）。id = 見た目の名前（絵は art-rival.js）、waza = 技（登場・動き・負け方は rival.js）。名前と せりふは text.js の rival・rivalSay
  var RIVALS = [
    { id: 'r_kusa', kuni: 'kusa', waza: 'tate' },
    { id: 'r_take', kuni: 'take', waza: 'bunshin' },
    { id: 'r_yuki', kuni: 'yuki', waza: 'koori' },
    { id: 'r_umi', kuni: 'umi', waza: 'nami' },
    { id: 'r_kazan', kuni: 'kazan', waza: 'honoo' },
    { id: 'r_machi', kuni: 'machi', waza: 'hayauchi' },
    { id: 'r_kumo', kuni: 'kumo', waza: 'sora' },
    { id: 'r_hoshi', kuni: 'hoshi', waza: 'zenbu' },
  ];
  // その合戦の相手：一のとりで と 城は その国の相手。二のとりでは、ひとつ前の国の相手が 追いかけてくる（1日に3合戦＝同じ国を3つ なので、国の相手だけだと 1日中 同じ顔になる）。
  // はじめの国には 前の国が無いので、花火の女の子が とびいりする（あとで その子の国に行くと「前より 強くなって もどってきた！」になる）
  ZB.Rivals = { list: RIVALS, of: function (st) {
    var i, k = 0;
    for (i = 0; i < RIVALS.length; i++) if (RIVALS[i].kuni === (st && st.kuni)) k = i;
    if (st && st.n === 2) k = k > 0 ? k - 1 : (st.lap | 0) > 1 ? RIVALS.length - 1 : 5;
    return RIVALS[k];
  } };
})();
