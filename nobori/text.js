/*
 * ほしのぼり — 文言の辞書（ここ1か所）。NB.Text.get(grade) で、その学年の辞書を返す。
 * 小2（grade <= 2）はひらがな中心・漢字は小2までに習う字だけ。小5は漢字まじり。
 * お世辞は言わない（良くない結果を無理にほめない）。責めない。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});

  function sec1(ms) { return (ms / 1000).toFixed(1); }
  function sec2(ms) { return (Math.round(ms / 10) / 100).toFixed(2); }
  function num(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  // 式の文を、画面の言葉にする：「12/18（やくぶんして）」→「12/18の約分」、「0.6（分数で）」→「0.6を分数に」、「1/2 + 2/3（仮分数で）」→「1/2 + 2/3」（かっこの中の 生の書き方を出さない）
  function plain(t) {
    var m = /^(.*?)（(.*)）$/.exec(String(t || ''));
    if (!m) return t || '';
    if (/[+−×÷□]/.test(m[1])) return m[1];
    return m[2] === 'やくぶんして' ? m[1] + 'の約分' : m[2] === '小数で' ? m[1] + 'を小数に' : m[2] === '分数で' ? m[1] + 'を分数に' : m[1];
  }
  // 丸ごと覚える式は、答えまで言う：「3.14 × 7 = 21.98」「0.6 = 3/5」
  function whole(p) { return p.answer && p.text.indexOf('□') < 0 ? p.text.replace(/（.*）$/, '') + ' = ' + p.answer.text : plain(p.text); }

  // つつかれたときの ひとこと（学年に関係なく同じ。声のような短い言葉）
  var SAY = {
    usagi: ['ぴょん！', 'くすぐったい', 'えへへ'], neko: ['にゃ？', 'のび〜', 'ころん'], hoshi: ['くるん！', 'キラーン！', 'わわっ'], hikouki: ['ひらり', 'ゆら ゆら', 'くるん'],
    penguin: ['ぱた ぱた！', 'つるーん', 'とべるもん！'], kitsune: ['ドロン！', 'どっちだ？', 'あ、はっぱ'], doragon: ['ガオー！', 'ぼわっ！', 'がう？'], glider: ['シュッ', 'くるん', 'ピピッ'], rocket: ['シュゴー！', 'ゴゴゴ…', 'ぐるん'],
  };

  var KANA = {
    title: 'ほしのぼり',
    sub: 'けいさんで そらを のぼれ',
    tapStart: 'タップして スタート',
    readyHint: 'こたえたら スタート！',
    againHint: 'こたえたら もう1回！',
    tapPad: 'すうじを おしてね',             // 吹き出し・キャラクター・式を押した子への案内
    next: 'つぎ',
    // ほめ言葉：KG.Learn.report の word で決める（docs/spec-final.md 3章）。ok は何通りか。copy は ほめない
    words: { kiwami: '光の はやさ！！', best: 'じぶん さいこう！', swift: 'しんそく！', fast: 'いつもより はやい！', again: 'こんどは せいかい！', kin: 'にた もんだいが できた！', fixed: 'じぶんで なおした！', hint: 'ヒントで とけた！', deep: 'よく かんがえた！', copy: 'つぎは じぶんで' },
    oks: ['ナイス！', 'せいかい！', 'いいね！', 'その ちょうし！'],
    streak: function (n) { return n + ' れんぞく！'; },
    streakUp: { 1: '10 れんぞく！', 2: '25 れんぞく！', 3: '50 れんぞく！！' },
    goUp: 'しゅっぱつ！',                     // その子の いちばん最初の1ジャンプ
    dodge: 'よけた！',
    slip: 'おっとっと！',
    slipBack: 'もどった！',
    fresh: '',                               // 「あたらしい くさり」は、小2には出さない（なんのことか わからない）
    clockIs: 'これが とけい！',
    perfectUp: function (m) { return 'ぜんもん せいかい！ +' + num(m) + 'm'; },
    bestLine: 'じぶんの さいこう',
    // ◆ 自分の記録を こえた瞬間・そのあとの高さの数字の下・つぎの相手（rival.js）
    recNow: 'しんきろく！', recWas: function (m) { return 'まえの さいこう ' + num(m) + 'm'; }, recUp: function (m) { return 'きろく +' + num(m) + 'm'; }, future: 'みらいの じぶん',
    // 考えている間に となりへ来る子（guest.js）。急がせない言葉だけ
    guestHi: ['あそびに きたよ', 'いっしょに 考える', 'どれ どれ？', 'ゆっくりで いいよ'], guestBye: ['またね！', 'やったね！', 'たのしかった！'],
    tokuCount: function (i, n) { return i + ' / ' + n + 'もん'; },
    way: 'つぎの みち',
    ways: { machi: 'まち', okashi: 'おかしの くに', umi: 'うみ', yuki: '雪の 山', mori: 'ほたるの 森', yoru: '夜の まち', uchuu: 'うちゅう' },
    placeIn: function (z) { return z + '！'; },
    // 着いた空の名前（道 w・段 z。段6〜9 ＝ ゴールの星の先）
    place: function (w, z) { return KANA.places[w][z] || KANA.far[NB.Ways.get(w).far[z - 6]] || ''; },
    far: { fr_ring: '土星の わ', fr_comet: 'ほうき星の 空', fr_nest: '赤ちゃん星の 空', fr_hole: 'ブラックホール', fr_end: '光の 空' },
    zkRow: { saki: '月の さき', encho: 'まだ とべる！' },
    places: {
      machi: ['まち', 'くもの 上', '夕やけの 空', '星空', 'オーロラ', '月'],
      okashi: ['おかしの くに', 'わたあめの くも', 'キャラメルの 空', 'こんぺいとうの 空', 'チョコの 星', 'ホットケーキの 月'],
      umi: ['うみ', '夏の くもの 上', '夕やけの うみ', '青い 天の川', 'ながれ星の 空', '青い 星'],
      yuki: ['雪の 山', 'こおりの つぶの 空', '朝やけの みね', 'オーロラの 夜', 'こおりの 星', '土星'],
      mori: ['ほたるの 森', '大きな 木の 上', 'もみじの 空', 'ふくろうの 夜', '星の あかりの 空', 'まんげつ'],
      yoru: ['夜の まち', '月夜の くも', 'ランタンの 空', 'くじらの 星空', 'オーロラ', '月'],
      uchuu: ['うちゅうの みなと', 'うちゅうきち', '小さな 星の かわ', 'もくせい', '星の くも', 'となりの ぎんが'],
    },
    secs: function (ms) { return sec1(ms) + 'びょう'; },
    // 倍率（1歩の大きさ）：画面に いつも出ている札は「×2」だけ。流れ星モードに入ったときだけ、なにが すごいのかを言う
    mult: function (k) { return '×' + k; },
    gearMax: function (k) { return 'ながれぼし！ ' + k + 'ばい！'; },
    gearOver: function (k, top) { return '×' + k + (top ? '！ いちばん 上！' : '！！'); },
    bigJump: function (n, m) { return n + ' れんぞく 大ジャンプ！'; },
    heatUp: '空が 高く なった！', heatRes: 'つぎは 空が 高く なる！ もんだいも 手ごわいよ',
    // 延長：入るときに決まりを1度だけ、終わるときに わけを言う
    overStart: 'まちがえるまで とべる！',
    overEnd: function (n, why) { return n + 'もん よけいに とんだ！'; },
    overCount: function (n) { return n > 0 ? 'まだ とべる！ ' + n + 'もん' : 'まだ とべる！'; },
    overMax: '空の はしまで とんだ！',
    overHi: function (n) { return n + 'もん！ さいこう きろく！'; },
    clockStop: '考え中',                       // 時計が止まっている（どの問題でも、考えている間）
    helpStop: 'とけい ストップ',               // ヒントのボタンに、はじめの3回だけ添える
    // 遊び方（待機・結果の、道のボタンのとなり）
    play: { fly: 'とけい あり', jiku: 'とけい なし' }, playSub: { fly: 'どこまで いける？', jiku: 'じっくり 15もん' },
    slowOff: 'とけいは なしに したよ。じっくり 15もん！',      // はじめての回の とちゅうで、時計なしに きりかえた
    morning: 'きのうの もんだい',
    more: 'あそびかた', moreBack: 'もどる',                     // 小2の待機：とっくん・タイムアタック・とけいの ありなし は、この中
    // 分かれ道
    fork: { ask: 'どっちの みちに する？', first: '雲を おして えらんでね', hard: 'むずかしい みち', easy: 'やさしい みち', x3: '×3', gem: '星の かけら' },
    treasure: function (x3) { return x3 ? '星の かけら ゲット！' : '星の かけら！'; },
    form: '下の 数 →「分の」→ 上の 数',
    spurt: 'あと 10びょう！',
    finalAsk: 'この1もんで ラストジャンプ！',
    lastJump: 'ラストジャンプ！',
    lastJumpM: function (m) { return 'ラストジャンプ +' + num(m) + 'm'; },
    think: 'うーん？',                       // 待機の1問目を まちがえたとき、キャラが 首をかしげて言う
    passed: 'ぬいた！',
    comeback: 'ぎゃくてん！',
    // 結果の主役の1つ（news.js の head）。b＝大きい字（起きたこと）、s＝その上の小さい字（なにの。無くてもよい）、eq＝式そのもの（s のかわりに、式と答えを出す）
    head: function (o, t) {
      switch (o.kind) {
        case 'perfect': return { s: o.n + 'もん', b: 'ぜんぶ せいかい！' };
        case 'best': return { s: '', b: 'しんきろく！' };
        case 'over': return { s: 'まちがえるまで とぶ さいこう！', b: o.n + 'もん！' };
        case 'usualUp': return { s: 'いつもの 高さが のびた！', b: num(o.from) + ' → ' + num(o.to) + 'm' };
        case 'win': return { s: t.ghostName('silver', o.far) + 'を', b: 'こえた！' };
        case 'clear': return { s: plain(o.text), eq: o.p, b: 'できるように なった！' };
        case 'first': return { s: '', eq: o.p, b: 'はじめて とけた！' };
        case 'again': return { s: '', eq: o.p, b: 'こんどは せいかい！' };
        case 'kin': return { s: o.of ? plain(o.of) + ' に にた' : '', eq: o.of ? null : o.p, b: plain(o.p.text) + ' できた！' };
        case 'jiku': return { s: 'じっくり', b: 'さいこう きろく！' };
        case 'arrive': return { s: '', b: o.z > 0 ? t.place(o.way, o.z) + 'まで いった！' : 'とびたった！' };
        case 'moon': return { s: 'たびの ゴール', b: t.dests[o.id] + 'に とうちゃく！' };
        case 'up': return { s: o.name + 'の せいかくさ', b: '★' + o.stars + '！' };
        case 'grew': return { s: o.name + 'が', b: 'はやく なった！' };
        case 'met': return { s: 'みつけた！', b: t.zoo[o.id] };
        case 'toku': return { s: t.dock.toku, b: t.toku[o.id] };
        case 'solved': return { s: '', b: o.n + 'もん せいかい！' };
      }
      return null;
    },
    // 高さの下の小さい1行（news.js の cmp）
    cmp: function (o, t) {
      return o.kind === 'was' ? '+' + num(o.d) + 'm！（まえ ' + num(o.m) + 'm）' : o.kind === 'near' ? 'さいこうまで あと ' + num(o.m) + 'm！' : o.kind === 'nearDay' ? t.ghostName('silver', o.far) + 'まで あと ' + num(o.m) + 'm！' : 'さいこう ' + num(o.m) + 'm';
    },
    // 一発 9・じぶんで なおした 2（できた数で言う。o ＝ 結果の first1・fixed・hint・n）
    count: function (o) { var a = []; if (o.first1 > 0) a.push('1かいで せいかい ' + o.first1); if (o.fixed > 0) a.push('なおした ' + o.fixed); if (o.hint > 0) a.push('ヒントで ' + o.hint); return a.length ? a.join('・') : o.n + 'もん といた'; },
    countUnit: function (n) { return '/ ' + n + 'もん'; },
    // 正かくさの輪（結果）：まん中の下の字と、色の説明
    ringOf: function (n) { return n + 'もん中'; }, legend: { first: '1かいで せいかい', fixed: 'じぶんで なおした', hint: 'ヒントで とけた' },
    learned: function (list) { return list.join(' と ') + 'を おぼえた！'; },
    again: 'もう1回！', againSub: 'すぐ こたえても はじまるよ', fix: function (n) { return 'なおす\n' + n + 'もん'; }, fixed: 'ぜんぶ\nなおした！',
    tokuHead: function (name) { return name + 'の とっくん！'; },
    ring: function (m) { return '金の わ +' + num(m) + 'm'; },
    naoPlus: function (m) { return 'なおして +' + num(m) + 'm！'; },
    // つぎの回の めあて（collect.js の aimOf）
    goal: function (o, t) {
      switch (o.kind) {
        case 'chara': return 'つぎの 1回で ' + t.charas[o.id] + 'が なかまに なる！';
        case 'deco': return o.left <= 1 ? 'つぎの 1回で ' + o.name + 'が もらえる！' : o.name + 'まで あと ' + o.left + '回';
        case 'zone': return 'つぎの ' + t.place(o.way, o.z) + 'まで あと ' + num(o.m) + 'm';
        case 'charaFar': return t.charas[o.id] + 'まで あと ' + o.left + '回くらい';
        case 'tabi': return 'たびの ' + t.dests[o.id] + 'まで あと ' + o.left + '回くらい';
        case 'over': return 'まちがえるまで とぶ ' + (o.n + 1) + 'もんに ちょうせん！';
        case 'ring': return 'ぜんぶ せいかいで 金の わ！';
        case 'zoo': var p = KANA.places[o.z.way][o.z.tier];
          return o.z.kind === 'clean' ? 'まちがえずに ' + p + 'まで' : o.z.kind === 'combo' ? p + 'で ' + o.z.need + ' れんぞく' : o.z.kind === 'over' ? 'まちがえるまで とぶ ' + o.z.need + 'もん' : p + 'まで いこう';
      }
      return '';
    },
    // 結果の画面の めあて（2行：なにが・あと どれだけ）
    goal2: function (o, t) {
      switch (o.kind) {
        case 'chara': return { s: t.charas[o.id] + 'が なかまに なる！', b: 'つぎの 1回で！' };
        case 'deco': return { s: o.name, b: o.fix ? o.fix + 'もん なおすと もらえる！' : o.own ? 'じぶんで ' + o.own + 'もん とくと もらえる！' : o.left <= 1 ? 'つぎの 1回で もらえる！' : 'あと ' + o.left + '回で もらえる！' };
        case 'zone': return { s: 'つぎの ' + t.place(o.way, o.z) + 'まで', b: 'あと ' + num(o.m) + 'm！' };
        case 'charaFar': return { s: t.charas[o.id] + 'が なかまに なるまで', b: 'あと ' + o.left + '回くらい' };
        case 'tabi': return { s: 'たびの つぎの 星 ' + t.dests[o.id] + 'まで', b: 'あと ' + o.left + '回くらい' };
      }
      return { s: o.kind === 'zoo' ? 'まだ 会って いない 空の なかま' : '', b: t.goal(o, t) };
    },
    focus69: '6〜9のだん',
    star: function (id) { var c = NB.Stars.get(id); return c ? c.kana : ''; },
    resMedal: { bronze: 'どうメダル', silver: 'ぎんメダル', gold: 'きんメダル', rainbow: 'にじメダル', kiwami: 'スターメダル' },
    medalShort: { bronze: 'どう', silver: 'ぎん', gold: 'きん', rainbow: 'にじ', kiwami: 'スター' },
    rankTag: function (n) { return 'そらランク ' + n; },
    // 相手（meta.js の opponent）：小2は ひとつ前の回。別の日の回なら「まえの じぶん」。きのうのベスト・さいこう は、そのとおりの回だけに言う
    ghostName: function (kind, far, old) { return kind === 'usual' ? 'いつもの じぶん' : kind === 'best' ? 'じぶんの さいこう' : kind === 'silver' ? (far ? 'このまえの さいこう' : 'きのうの さいこう') : old ? 'まえの じぶん' : 'さっきの じぶん'; },
    quit: 'おわる',
    backTable: 'ひょうに もどる', backTableDock: '九九の\nひょう',
    pause: 'ひとやすみ',
    resume: 'つづける',
    halfNote: function (m) { return 'いま ' + num(m) + 'm（おわっても たびの たかさに たすよ）'; },
    chara: 'キャラ',
    zones: { town: 'しゅっぱつ', cloud: 'くもの 上', sunset: '高い 空', stars: '星空', aurora: 'うちゅう', moon: 'ゴールの 星' },      // 段の名前（どの道でも使える言い方。道ごとの名前は places）
    charas: { usagi: 'うさぎ', neko: 'ねこ', hikouki: 'かみひこうき', hoshi: 'ながれぼし', penguin: 'ペンギン', kitsune: 'きつね', doragon: 'ドラゴン', glider: 'グライダー', rocket: 'ロケット' },
    pickTitle: 'だれと とぶ？',
    // えらぶ画面の小さい1行と、つつかれたときの ひとこと（3とおりを順に。moves.js の poke と同じ順）
// 得意（1人に1つ。tune.js の TRAIT。高さの差は 5% 以内）
    traits: { usagi: 'スタートが とくい', neko: '1回だけ おちない', hikouki: 'じっくりが とくい', hoshi: '1回だけ ×が へらない', penguin: 'さいごに つよい', kitsune: 'よけると 高く とぶ', doragon: 'むずかしい みちに つよい', glider: 'まだ とべる！が 長い', rocket: '大ジャンプが 高い' },
    pokeSay: SAY,
    meters: function (m) { return num(m); },

    // ---- 待機・タイトルの「きょうの やること」と、下の入口
    todo: 'つぎは',
    cont: { yesterday: 'きのうの つづき', far: 'このまえの つづき' },
    todoGhost: function (name, m) { return name + ' ' + num(m) + 'm'; },               // 左のオバケの絵が「いっしょに とぶ相手」
    dests: { moon: 'つき', mars: 'かせい', jupiter: 'もくせい', saturn: 'どせい', uranus: 'てんのうせい', neptune: 'かいおうせい', galaxy: 'となりの ぎんが' },
    dock: { quit: 'おわる', toku: 'とっくん', drills: 'タイムアタック', zukan: 'ずかん・かざり' },
    tabs: { zukan: 'ずかん', chara: 'キャラ', deco: 'かざり' },
    // ---- かざり（着せかえ。artdeco.js）と「もらった！」（present.js）
    slots: { head: 'あたま', neck: 'くび', tail: 'とんだ あと' }, slotsRide: { head: '先・つばさ・マーク', neck: '体の 色', tail: 'うしろの 火' }, decoNone: 'なし', decoNext: 'つぎで！', decoLeft: function (n) { return 'あと ' + n + '回'; },
    restSay: 'もう1回！を おすと つぎの 空へ',
    mores: { fly: ['とけい あり', 'どこまで いける？'], jiku: ['とけい なし', 'じっくり 15もん'], toku: ['とっくん', 'けいさんを えらんで 15もん'], drills: ['タイムアタック', 'じぶんの きろくと しょうぶ'] },
    decoGem: '星の かけらを ひろうと 早く もらえるよ', decoAll: 'ぜんぶ あつめた！',
    got: { deco: 'もらった！', chara: 'なかまに なった！', zoo: 'みつけた！', moon: 'とうちゃく！' }, gotNext: 'つぎは', gotGo: 'つぎへ', flyWith: 'この子で とぶ！', wearIt: 'つける！', gotLater: 'あとで',
    // ---- とっくん（自分で選ぶ。toku.js）
    toku: { auto: 'おまかせ', kuku2: '2のだん', kuku3: '3のだん', kuku4: '4のだん', kuku5: '5のだん', kuku6: '6のだん', kuku7: '7のだん', kuku8: '8のだん', kuku9: '9のだん', kuku: '6〜9のだん', borrow: 'くり下がり', carry: 'くり上がり', div: 'わり算' },
    tokuEx: { auto: 'いろいろ まぜて', kuku: '7×8', borrow: '43 − 8', carry: '38 + 7', div: '56 ÷ 7' },
    tkTitle: 'とっくん',
    tokuHint: function (name) { return 'こたえたら ' + name + 'の とっくん！'; },
    tkSub: 'えらんだ けいさんを 15もん。とけいは なし',
    tkOld: 'ひさしぶり',
    tkNow: 'いま これ',
    back: 'もどる',

    // ---- くもり星（復習）
    constel: 'できるように なった！',         // こくふく（「星ざ」は、空の星座さがしだけに使う）

    // ---- ゾーンのしかけ・図鑑・たび・キャラクター・そらランク
    ahead: function (name) { return name + 'に ちょうせん！'; },
    zooFound: function (name) { return name + ' みつけた！'; },
    zoo: { bird: 'ことり', balloon: 'ききゅう', rainbow: 'にじ', plane: 'ひこうきぐも', geese: 'わたりどり', firststar: 'もみじの 星',
      meteor: 'ねがいぼし', sat: 'じんこうえいせい', aurora: 'オーロラ', comet: 'ほうきぼし', moonrabbit: 'つきの うさぎ', earth: 'ちきゅう',
      ice: 'アイスの ききゅう', gumi: 'グミの くま', konpei: 'こんぺい 王', purin: 'プリン 王', iruka: 'いるか', kujira: '空とぶ くじら', kurage: '光る くらげ', kame: 'ほしの かめ', yukiusagi: '雪うさぎ', kessho: '雪の けっしょう', shirokuma: 'しろくま', yukidaruma: '雪だるま',
      hotaru: 'ほたる', fukuro: 'ふくろう', ryu: 'はっぱの りゅう', kuroneko: 'くろねこ', ufo: 'ユーフォー', fune: '空とぶ ふね', hikoushi: 'うちゅうひこうし', alien: 'うちゅうじん', robo: 'ロボット',
      wakka: 'わっか星', hoshitori: '星の 鳥', akahoshi: '赤ちゃん星', kuroana: 'ブラックホールくん', hikari: '光の 王さま', ressha: '星の れっ車', shiro: '空とぶ おしろ', kanran: '星の かんらん車', kinryu: '金の りゅう', daiya: 'ダイヤの 星' },
    // 図鑑：まだ会っていない なかまの、会い方
    zkHow: function (z) { if (z.way === 'saki') return KANA.far[z.sky] + 'まで\nいくと あえる'; var p = z.way === 'encho' ? '' : KANA.places[z.way][z.tier]; return z.kind === 'clean' ? 'まちがえずに\n' + p + 'まで' : z.kind === 'combo' ? z.need + ' れんぞくで\n' + p : z.kind === 'over' ? 'まちがえるまで\nとぶ ' + z.need + 'もん' : z.kind === 'visits' && z.reached ? p + 'に\nあと ' + z.left + '回' : p + 'まで\nいくと あえる'; },
    zkYet: 'これから',
    zooNew: function (name) { return '「' + name + '」が\nずかんに ふえた！'; },
    zooNewN: function (n) { return 'ずかんに\n' + n + 'こ ふえた！'; },
    moreGot: function (n) { return 'ほかに ' + n + 'こ もらった！'; },
    medalStar: function (n) { return 'メダル ' + n + 'こ！\nマフラーに 金の 星！'; },
    // 星座さがし（stars.js）。金＝まちがえずに つないだ
    starFound: function (name) { return name + ' みつけた！'; },
    starRes: function (r, name, n, all) { return name + (r.up ? '\nきんいろに なった！' : r.first ? (r.gold ? '\nきんいろ！ ' : '\nみつけた！ ') + n + '/' + all : '\nまた みつけた！'); },
    zkStars: '空で見つけた 星ざ',
    zkStarsHow: 'きれいに こたえるたびに 星が ともる。まちがえずに つなぐと 金いろ',
    zkStarsMore: function (n) { return 'まだ 見つけて いない 星ざ ' + n + 'こ'; },
    zkSeason: ['春の空', '夏の空', '秋の空', '冬の空', '1年中', '南の 国の空'],
    zkMedals: 'これまでの メダル',
    zkNakama: '空の なかま',
    zkTitle: 'ずかん',
    zkLock: '？？？',
    tabiTitle: function (dest) { return KANA.dests[dest] + 'までの たび'; },
    tabiLine: function (a, b) { return num(a) + 'm ／ ' + num(b) + 'm'; },
    tabiLap: function (dest) { return KANA.dests[dest] + 'に ついた！'; },
    chTitle: 'キャラクター',
    chLock: function (m) { return m > 0 ? 'たびが あと ' + num(m) + 'm' : 'つぎの 1回で なかま！'; },
    chNew: 'なかまに なったよ！',
    rankCele: function (n) { return 'そらランク ' + n + '！'; },
    rankCeleSub: function (a, b) { return 'いつもの たかさが ' + a + 'm → ' + b + 'm に！'; },

    // ---- タイムアタック
    // 本編からの さそい（下の入口のボタンの2行目）
    drInvite: function (o) { return o.kind === 'medal' ? KANA.medalShort[o.medal] + 'まで ' + sec1(o.gap) + 'びょう' : o.kind === 'self' ? 'きろく ' + sec1(o.best) + 'びょう' : ''; },
    drShort: { borrow10: 'くり下がり10', tashi10: 'たし算', hiki10: 'ひき算' },      // 入口のボタンに入れる みじかい名前（無い種目は そのまま）
    drTitle: 'タイムアタック',
    drSub: 'いつも おなじ もんだい。じぶんの きろくと しょうぶ！',
    drRec: 'おすすめ',
    drN: function (n) { return n + 'もん'; },
    drBest: 'ベスト',
    drNone: 'まだ',
    drTime: function (ms) { return sec2(ms) + 'びょう'; },
    drSec: function (ms) { return sec2(ms); },
    drUnit: 'びょう',
    drPer: function (ms) { return '1もん ' + sec2(ms) + 'びょう'; },
    drWhen: function (d) { return d === 0 ? 'きょう' : d === 1 ? 'きのう' : d + '日まえ'; },
    drReady: 'よーい…',
    drGo: 'ドン！',
    drGoal: 'ゴール！',
    drNewBest: 'ベスト こうしん！',
    drFirst: 'はじめての きろく！',
    drVsBest: function (d) { return d < 0 ? 'ベストより ' + sec2(-d) + 'びょう はやい' : 'ベストまで あと ' + sec2(d) + 'びょう'; },
    drVsLast: function (d) { return d < 0 ? 'まえより ' + sec2(-d) + 'びょう はやい' : 'まえより ' + sec2(d) + 'びょう おそい'; },
    drMedalNext: function (d, m) { return 'あと ' + sec2(d) + 'びょうで ' + m; },
    drSelfNext: function (ms) { return 'つぎは ' + sec2(ms) + 'びょうを きろう！'; },
    drLock: function (n) { return 'あと ' + n + 'もん とくと ひらく'; },
    drFloor: function (n) { return n + 'だん！'; },
    drAgain: 'こたえたら もう1回！',
    drStart: 'こたえたら スタート！',
    drPenalty: 'こたえを みた +3びょう',
    drAbort: 'とちゅうで とまったので やりなおし',
    drHist: 'これまでの きろく',
    drMiss: function (n) { return 'ミス ' + n; },
    drGhost: 'ベストの じぶん',
    drHalf: 'はんぶん！',
    drLeft: function (k) { return 'あと ' + k + 'もん'; },
    drPass: 'ベストを ぬいた！',
  };

  var KANJI = {
    title: 'ほしのぼり',
    sub: '計算で空をのぼれ',
    tapStart: 'タップして スタート',
    readyHint: '答えたら スタート！',
    againHint: '答えたら もう1回！',
    tapPad: '数字を押してね',
    next: '次',
    words: { kiwami: '極！！', best: '自己最速！', swift: '神速！', fast: 'いつもより速い！', again: '今度は正解！', kin: '同じ型が できた！', fixed: '自分で直した！', hint: 'ヒントで解けた！', deep: 'よく考えた！', copy: '' },
    oks: ['ナイス！', 'よし！', '正解！', 'その調子！'],
    streak: function (n) { return n + ' 連続！'; },
    streakUp: { 1: '10 連続！', 2: '25 連続！', 3: '50 連続！！' },
    goUp: '発進！',
    dodge: 'かわした！',
    slip: 'おっと！',
    slipBack: '取りもどした！',
    fresh: '新しい くさり',
    clockIs: 'これが 残り時間',
    perfectUp: function (m) { return '全問正解！ +' + num(m) + 'm'; },
    bestLine: '自己ベスト',
    recNow: '新記録！', recWas: function (m) { return '前の記録 ' + num(m) + 'm'; }, recUp: function (m) { return '記録 +' + num(m) + 'm'; }, future: '未来の自分',
    guestHi: ['どれどれ？', '遊びに来たよ', 'いっしょに考えるよ', 'ゆっくりでいいよ'], guestBye: ['またね！', 'やったね！', '楽しかった！'],
    tokuCount: function (i, n) { return i + ' / ' + n + '問'; },
    way: '次のコース',
    ways: { machi: '町', okashi: 'おかしの国', umi: '海', yuki: '雪山', mori: 'ほたるの森', yoru: '夜の街', uchuu: '宇宙港' },
    placeIn: function (z) { return z; },
    place: function (w, z) { return KANJI.places[w][z] || KANJI.far[NB.Ways.get(w).far[z - 6]] || ''; },
    far: { fr_ring: '土星の輪', fr_comet: 'すい星の海', fr_nest: '星のゆりかご', fr_hole: 'ブラックホール', fr_end: '宇宙の果て' },
    zkRow: { saki: '月の先', encho: '延長' },
    places: {
      machi: ['町', '雲の上', '夕焼け', '星空', 'オーロラ', '月'],
      okashi: ['おかしの国', 'わたあめの雲', 'キャラメルの空', 'こんぺいとうの空', 'チョコの惑星', 'ホットケーキの月'],
      umi: ['海', '入道雲の上', '夕なぎの海', '青い天の川', '流星群', '海王星'],
      yuki: ['雪山', 'ダイヤモンドダスト', '朝焼けの峰', 'オーロラの夜', '氷の惑星', '土星'],
      mori: ['ほたるの森', '大樹の上', 'もみじの空', 'ふくろうの夜', '灯りの空', '満月'],
      yoru: ['夜の街', '月夜の雲', 'ランタンの空', 'くじら座の空', 'オーロラ', '月'],
      uchuu: ['宇宙港', '宇宙ステーション', '小惑星帯', '木星', '星雲', 'アンドロメダ銀河'],
    },
    secs: function (ms) { return sec1(ms) + '秒'; },
    mult: function (k) { return '×' + k; },
    gearMax: function (k) { return '流れ星モード ' + k + '倍！'; },
    gearOver: function (k, top) { return '×' + k + (top ? '！ 限界突破！' : '！！'); },
    bigJump: function (n, m) { return n + '連続 大ジャンプ！'; },
    heatUp: '空が 高くなった！', heatRes: '次は 空が高くなる！ 問題も手ごわいぞ',
    overStart: 'まちがえるまで 飛べる！',
    overEnd: function (n, why) { return '延長で ' + n + '問 飛んだ！'; },
    overCount: function (n) { return n > 0 ? '延長 ' + n + '問！' : '延長！ まだ飛べる！'; },
    overMax: '空の果てまで飛んだ！',
    overHi: function (n) { return '延長 ' + n + '問！ 最高記録！'; },
    clockStop: '考え中',
    helpStop: '時計 ストップ',
    play: { fly: '時計あり', jiku: '時計なし' }, playSub: { fly: 'どこまで行ける？', jiku: 'じっくり15問' },
    slowOff: '時計は 外したよ。じっくり15問で行こう！',
    morning: 'きのうの問題',
    more: '遊び方', moreBack: 'もどる',
    // むずかしさ（自分で選ぶ。KG.Learn.setLevel。小5だけ）
    lvTitle: 'むずかしさ', lv: { auto: 'おまかせ', hard: 'むずかしい', exam: '受験' }, lvSay: { auto: '正解が続くと 手ごわくなる', hard: '通分・逆算・3.14が ふえる', exam: '塾の計算テストと 同じ計算が 半分以上' },
    fork: { ask: 'どっちの道へ？', first: '雲を押して選ぼう', hard: 'むずかしい道', easy: 'やさしい道', x3: '×3', gem: '星のかけら' },
    treasure: function (x3) { return x3 ? '星のかけら ゲット！' : '星のかけら！'; },
    form: '下の数 →「分の」→ 上の数',
    spurt: 'あと10秒！',
    finalAsk: 'この1問で ラストジャンプ！',
    lastJump: 'ラストジャンプ！',
    lastJumpM: function (m) { return 'ラストジャンプ +' + num(m) + 'm'; },
    think: 'うーん？',
    passed: 'ぬいた！',
    comeback: '逆転！',
    head: function (o, t) {
      switch (o.kind) {
        case 'perfect': return { s: o.n + '問', b: '全問正解！' };
        case 'best': return { s: '', b: '新記録！' };
        case 'over': return { s: '延長の 最高記録！', b: o.n + '問！' };
        case 'usualUp': return { s: 'いつもの高さが のびた！', b: num(o.from) + ' → ' + num(o.to) + 'm' };
        case 'win': return { s: t.ghostName('silver', o.far) + 'に', b: '勝ち！ +' + num(o.m) + 'm' };
        case 'clear': return { s: plain(o.text), eq: o.p, b: 'こくふく！' };
        case 'first': return { s: '', eq: o.p, b: '初めて解けた！' };
        case 'again': return { s: '', eq: o.p, b: '今度は正解！' };
        case 'kin': return { s: o.of ? plain(o.of) + ' と同じ型' : '', eq: o.of ? null : o.p, b: plain(o.p.text) + ' できた！' };
        case 'jiku': return { s: 'じっくり', b: '最高記録！' };
        case 'arrive': return { s: '', b: o.z > 0 ? t.place(o.way, o.z) + 'まで行った！' : '出発！' };
        case 'moon': return { s: '旅のゴール', b: t.dests[o.id] + 'に とうちゃく！' };
        case 'up': return { s: o.name + 'の正確さ', b: '★' + o.stars + 'になった！' };
        case 'grew': return { s: o.name + 'が', b: '速くなった！' };
        case 'met': return { s: '見つけた！', b: t.zoo[o.id] };
        case 'toku': return { s: t.dock.toku, b: t.toku[o.id] };
        case 'solved': return { s: '', b: o.n + '問 正解！' };
      }
      return null;
    },
    cmp: function (o, t) {
      return o.kind === 'was' ? '+' + num(o.d) + 'm！（前 ' + num(o.m) + 'm）' : o.kind === 'near' ? '自己ベストまで あと ' + num(o.m) + 'm！' : o.kind === 'nearDay' ? t.ghostName('silver', o.far) + 'まで あと ' + num(o.m) + 'm！' : '自己ベスト ' + num(o.m) + 'm';
    },
    count: function (o) { var a = []; if (o.first1 > 0) a.push('一発 ' + o.first1); if (o.fixed > 0) a.push('自分で直した ' + o.fixed); if (o.hint > 0) a.push('ヒントで ' + o.hint); return a.length ? a.join('・') : o.n + '問 解いた'; },
    countUnit: function (n) { return '/ ' + n + '問'; },
    ringOf: function (n) { return n + '問中'; }, legend: { first: '一発', fixed: '自分で直した', hint: 'ヒントで' },
    learned: function (list) { return list.join(' と ') + ' を覚えた！'; },
    again: 'もう1回！', againSub: 'すぐ答えても始まるよ', fix: function (n) { return n + '問 直す'; }, fixed: '全部 直した！',
    tokuHead: function (name) { return name + 'の特訓'; },
    ring: function (m) { return '金の輪 +' + num(m) + 'm'; },
    naoPlus: function (m) { return '直して +' + num(m) + 'm！'; },
    goal: function (o, t) {
      switch (o.kind) {
        case 'chara': return '次の1回で ' + t.charas[o.id] + 'が仲間になる！';
        case 'deco': return o.left <= 1 ? '次の1回で ' + o.name + 'がもらえる！' : o.name + 'まで あと' + o.left + '回';
        case 'zone': return '次の ' + t.place(o.way, o.z) + 'まで あと ' + num(o.m) + 'm';
        case 'charaFar': return t.charas[o.id] + 'まで あと' + o.left + '回くらい';
        case 'tabi': return '旅の ' + t.dests[o.id] + 'まで あと' + o.left + '回くらい';
        case 'over': return '次は 延長 ' + (o.n + 1) + '問に挑戦！';
        case 'ring': return '全問正解で 金の輪！';
        case 'zoo': var p = KANJI.places[o.z.way][o.z.tier];
          return o.z.kind === 'clean' ? 'ノーミスで ' + p + 'まで' : o.z.kind === 'combo' ? p + 'で ' + o.z.need + '連続' : o.z.kind === 'over' ? '延長 ' + o.z.need + '問' : p + 'まで行こう';
      }
      return '';
    },
    goal2: function (o, t) {
      switch (o.kind) {
        case 'chara': return { s: t.charas[o.id] + 'が仲間になる！', b: '次の1回で！' };
        case 'deco': return { s: o.name, b: o.fix ? o.fix + '問 直すと もらえる！' : o.own ? '自分で' + o.own + '問 解くと もらえる！' : o.left <= 1 ? '次の1回で もらえる！' : 'あと' + o.left + '回で もらえる！' };
        case 'zone': return { s: '次の ' + t.place(o.way, o.z) + 'まで', b: 'あと ' + num(o.m) + 'm！' };
        case 'charaFar': return { s: t.charas[o.id] + 'が仲間になるまで', b: 'あと' + o.left + '回くらい' };
        case 'tabi': return { s: '旅の次の星 ' + t.dests[o.id] + 'まで', b: 'あと' + o.left + '回くらい' };
      }
      return { s: o.kind === 'zoo' ? 'まだ会っていない 空の仲間' : '', b: t.goal(o, t) };
    },
    focus69: '6〜9のだん',
    star: function (id) { var c = NB.Stars.get(id); return c ? c.kanji : ''; },
    resMedal: { bronze: '銅メダル', silver: '銀メダル', gold: '金メダル', rainbow: '虹メダル', kiwami: '極メダル' },
    medalShort: { bronze: '銅', silver: '銀', gold: '金', rainbow: '虹', kiwami: '極' },
    rankTag: function (n) { return '空ランク ' + n; },
    ghostName: function (kind, far, old) { return kind === 'usual' ? 'いつもの自分' : kind === 'best' ? '自己ベスト' : kind === 'silver' ? (far ? 'この前のベスト' : 'きのうのベスト') : old ? '前の自分' : 'さっきの自分'; },
    quit: '終わる',
    backTable: '表にもどる', backTableDock: '表に\nもどる',
    pause: '一時停止',
    resume: '続ける',
    halfNote: function (m) { return 'いま ' + num(m) + 'm（終わっても、旅の高さに足すよ）'; },
    chara: 'キャラ',
    zones: { town: '出発', cloud: '雲の上', sunset: '高い空', stars: '星空', aurora: '宇宙', moon: 'ゴールの星' },
    charas: { usagi: 'うさぎ', neko: 'ねこ', hikouki: '紙ひこうき', hoshi: '流れ星', penguin: 'ペンギン', kitsune: 'きつね', doragon: 'ドラゴン', glider: 'スターグライダー', rocket: 'ロケット' },
    pickTitle: 'だれと飛ぶ？',
    traits: { usagi: 'スタートが得意', neko: '1回だけ落ちない', hikouki: 'じっくりの問題が得意', hoshi: '1回だけ ×が減らない', penguin: '最後の10秒に強い', kitsune: 'かわすと高く飛ぶ', doragon: 'むずかしい道に強い', glider: '延長の時間が長い', rocket: '大ジャンプが高い' },
    pokeSay: SAY,
    meters: function (m) { return num(m); },

    todo: '次は',
    cont: { yesterday: 'きのうの続き', far: 'この前の続き' },
    todoGhost: function (name, m) { return name + ' ' + num(m) + 'm'; },
    dests: { moon: '月', mars: '火星', jupiter: '木星', saturn: '土星', uranus: '天王星', neptune: '海王星', galaxy: 'アンドロメダ銀河' },
    dock: { quit: '終わる', toku: '特訓', drills: 'タイムアタック', zukan: 'ずかん・かざり' },
    tabs: { zukan: 'ずかん', chara: 'キャラ', deco: 'かざり' },
    slots: { head: '頭', neck: '首', tail: '飛んだあと' }, slotsRide: { head: '機首・翼・ステッカー', neck: '機体の色', tail: '噴射の炎' }, decoNone: 'なし', decoNext: '次で！', decoLeft: function (n) { return 'あと' + n + '回'; },
    decoGem: '星のかけらを拾うと、早くもらえる', decoAll: '全部 集めた！',
    got: { deco: 'もらった！', chara: '仲間になった！', zoo: '見つけた！', moon: '到着！' }, gotNext: '次は', gotGo: '次へ', flyWith: 'この子で飛ぶ！', wearIt: '付ける！', gotLater: 'あとで',
    toku: { auto: 'おまかせ', dec: '小数・整数', pi: '3.14', frac: '分数', ratio: '割合と比', inv: '逆算', trick: 'くふう計算' },
    tokuEx: { auto: 'いろいろ混ぜて', dec: '2.4 × 0.5', pi: '3.14 × 8', frac: '1/2 + 1/3', ratio: '□の20%は30', inv: '(□ − 2) × 5 = 40', trick: '25 × 28' },
    tkTitle: '特訓',
    tokuHint: function (name) { return '答えたら ' + name + 'の特訓！'; },
    tkSub: '選んだ計算を15問。時計なし',
    tokuAvg: function (a, b) { return '1問平均 ' + sec1(a) + ' → ' + sec1(b) + '秒'; },
    kiwami: '極',
    tkOld: 'ひさしぶり',
    tkNow: '今これ',
    back: 'もどる',

    constel: 'こくふく！',

    ahead: function (name) { return name + 'に挑戦！'; },
    zooFound: function (name) { return name + '、見つけた！'; },
    zoo: { bird: '小鳥', balloon: '気球', rainbow: 'にじ', plane: '飛行機雲', geese: 'わたり鳥', firststar: 'もみじ星',
      meteor: '願い星', sat: '人工衛星', aurora: 'オーロラ', comet: 'ほうき星', moonrabbit: '月のうさぎ', earth: '地球',
      ice: 'アイスの気球', gumi: 'グミのくま', konpei: 'こんぺい王', purin: 'プリン王', iruka: 'イルカ', kujira: '空飛ぶクジラ', kurage: '光るクラゲ', kame: '星のカメ', yukiusagi: '雪うさぎ', kessho: '雪の結晶', shirokuma: '白くま', yukidaruma: '雪だるま',
      hotaru: 'ほたる', fukuro: 'ふくろう', ryu: '木の葉の竜', kuroneko: '黒ねこ', ufo: 'UFO', fune: '空飛ぶ船', hikoushi: '宇宙飛行士', alien: '宇宙人', robo: 'ロボット',
      wakka: '輪っか星', hoshitori: '星の鳥', akahoshi: '赤ちゃん星', kuroana: 'ブラックホールくん', hikari: '光の王様', ressha: '星の列車', shiro: '空飛ぶ城', kanran: '星の観覧車', kinryu: '金の竜', daiya: 'ダイヤの星' },
    zkHow: function (z) { if (z.way === 'saki') return KANJI.far[z.sky] + 'まで\n行くと会える'; var p = z.way === 'encho' ? '' : KANJI.places[z.way][z.tier]; return z.kind === 'clean' ? 'ノーミスで\n' + p + 'まで' : z.kind === 'combo' ? z.need + ' 連続で\n' + p : z.kind === 'over' ? '延長で\n' + z.need + '問 飛ぶ' : z.kind === 'visits' && z.reached ? p + 'に\nあと' + z.left + '回' : p + 'まで\n行くと会える'; },
    zkYet: 'これから',
    zooNew: function (name) { return '「' + name + '」が\nずかんに増えた！'; },
    zooNewN: function (n) { return 'ずかんに\n' + n + 'こ 増えた！'; },
    moreGot: function (n) { return 'ほかに ' + n + 'こ もらった！'; },
    medalStar: function (n) { return 'メダル ' + n + 'こ！\n尾に金の星がついた'; },
    starFound: function (name) { return name + '、発見！'; },
    starRes: function (r, name, n, all) { return name + (r.up ? '\n金色になった！' : r.first ? (r.gold ? '\n金色！ ' : '\n発見！ ') + n + '/' + all : '\nまた見つけた！'); },
    zkStars: '空で見つけた星座',
    zkStarsHow: '正解するたびに星がともる。ノーミスでつなぐと金色',
    zkStarsMore: function (n) { return 'まだ見つけていない星座 ' + n + 'こ'; },
    zkSeason: ['春', '夏', '秋', '冬', '一年中', '南の国の空'],
    zkMedals: 'これまでのメダル',
    zkNakama: '空の仲間',
    zkTitle: 'ずかん',
    zkLock: '？？？',
    tabiTitle: function (dest) { return KANJI.dests[dest] + 'までの旅'; },
    tabiLine: function (a, b) { return num(a) + 'm ／ ' + num(b) + 'm'; },
    tabiLap: function (dest) { return KANJI.dests[dest] + 'に着いた！'; },
    chTitle: 'キャラクター',
    chLock: function (m) { return m > 0 ? '旅が あと ' + num(m) + 'm' : '次の1回で仲間に！'; },
    chNew: '仲間になったよ！',
    rankCele: function (n) { return '空ランク ' + n + '！'; },
    rankCeleSub: function (a, b) { return 'いつもの高さが ' + a + 'm → ' + b + 'm に！'; },

    // 本番 10問（最後まで打って「決定」）
    honban: '本番 10問',
    hbSub: 'テストと同じ。最後まで打って「決定」。○×は終わってから',
    hbNone: 'まだ',
    hbBest: function (ok, ms) { return '一発 ' + ok + '/10・' + sec1(ms) + '秒'; },
    hbTip: '答えを打って「決定」で スタート！',
    hbOf: function (n) { return '/ ' + n + '問'; },
    hbAll: '全問 一発正解！',
    hbNewBest: '最高記録！',
    hbBestIs: function (ok, ms) { return '最高 ' + ok + '問（' + sec1(ms) + '秒）'; },
    // きのう（前の日）の本番とくらべる。ふえた・速くなった時だけ差を言い、それ以外は前の数字だけ
    hbDay: function (o) {
      var d = o.ago <= 1 ? 'きのう' : o.ago + '日前';
      if (o.ok > o.was) return d + 'の本番 ' + o.was + '問 → 今日 ' + o.ok + '問！';
      if (o.ok === o.was && o.wasMs - o.ms >= 1000) return d + 'と同じ ' + o.ok + '問、' + sec1(o.wasMs - o.ms) + '秒 速い！';
      return d + 'の本番 ' + o.was + '問（' + sec1(o.wasMs) + '秒）';
    },
    hbSaved: function (n) { return '見直しで ' + n + '問 すくった！'; },
    hbTime: function (ms) { return '時間 ' + sec1(ms) + '秒'; },
    hbReduce: '約分！ →',
    hbFix: function (n) { return n + '問 直す'; },
    hbFixed: function (n) { return n + '問 直した！'; },
    hbAgain: 'もう1回',

    drInvite: function (o) { return o.kind === 'medal' ? KANJI.medalShort[o.medal] + 'まで ' + sec1(o.gap) + '秒' : o.kind === 'self' ? '記録 ' + sec1(o.best) + '秒' : ''; },
    drShort: { kuku_all_5: '九九', div_all: 'わり算', t25: '25・125' },
    drTitle: 'タイムアタック',
    drSub: '毎回同じ問題。自分の記録と勝負！',
    drRec: 'おすすめ',
    drN: function (n) { return n + '問'; },
    drBest: 'ベスト',
    drNone: 'まだ',
    drTime: function (ms) { return sec2(ms) + '秒'; },
    drSec: function (ms) { return sec2(ms); },
    drUnit: '秒',
    drPer: function (ms) { return '1問 ' + sec2(ms) + '秒'; },
    drWhen: function (d) { return d === 0 ? '今日' : d === 1 ? 'きのう' : d + '日前'; },
    drReady: 'よーい…',
    drGo: 'ドン！',
    drGoal: 'ゴール！',
    drNewBest: 'ベスト更新！',
    drFirst: '初めての記録！',
    drVsBest: function (d) { return d < 0 ? 'ベストより ' + sec2(-d) + '秒 速い' : 'ベストまで あと ' + sec2(d) + '秒'; },
    drVsLast: function (d) { return d < 0 ? '前の回より ' + sec2(-d) + '秒 速い' : '前の回より ' + sec2(d) + '秒 おそい'; },
    drMedalNext: function (d, m) { return 'あと ' + sec2(d) + '秒で ' + m; },
    drSelfNext: function (ms) { return '次は ' + sec2(ms) + '秒を切ろう！'; },
    drLock: function (n) { return 'あと ' + n + '問 解くと開く'; },
    drFloor: function (n) { return n + '段！'; },
    drAgain: '答えたら もう1回！',
    drStart: '答えたら スタート！',
    drPenalty: '答えを見た +3秒',
    drAbort: 'とちゅうで止まったので やり直し',
    drHist: 'これまでの記録',
    drMiss: function (n) { return 'ミス ' + n; },
    drGhost: 'ベストの自分',
    drHalf: '半分！',
    drLeft: function (k) { return 'あと ' + k + '問'; },
    drPass: 'ベストをぬいた！',
  };

  NB.Text = {
    get: function (grade) { return grade >= 4 ? KANJI : KANA; },
    num: num, sec2: sec2, plain: plain, whole: whole,
  };
})();
