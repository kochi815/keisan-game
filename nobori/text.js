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
    words: { best: 'じぶん さいこう！', swift: 'しんそく！', fast: 'いつもより はやい！', again: 'こんどは せいかい！', fixed: 'じぶんで なおした！', hint: 'ヒントで とけた！', deep: 'よく かんがえた！', copy: 'つぎは じぶんで' },
    oks: ['ナイス！', 'せいかい！', 'いいね！', 'その ちょうし！'],
    streak: function (n) { return n + ' れんぞく！'; },
    streakUp: { 1: '10 れんぞく！', 2: '25 れんぞく！', 3: '50 れんぞく！！' },
    close: 'ギリギリ セーフ！',
    dodge: 'よけた！',
    slip: 'おっとっと！',
    back: 'もどった！',
    fresh: 'あたらしい くさり',
    clockIs: 'これが とけい！',
    perfectUp: function (m) { return 'ぜんもん せいかい！ +' + num(m) + 'm'; },
    bestLine: 'じぶんの さいこう',
    tokuCount: function (i, n) { return i + ' / ' + n + 'もん'; },
    way: 'つぎの みち',
    ways: { machi: 'まち', okashi: 'おかしの くに', umi: 'うみ', yuki: '雪の 山', mori: 'ほたるの 森', yoru: '夜の まち', uchuu: 'うちゅう' },
    placeIn: function (z) { return z + '！'; },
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
    gearMax: 'ながれぼしモード！',
    gearMaxTag: 'ながれぼしモード',
    feverEnd: function (m) { return 'ながれぼし +' + num(m) + 'm！'; },
    overCount: function (n) { return n > 0 ? 'えんちょう ' + n + 'かい！' : 'えんちょう！ まだ とべる！'; },
    overMax: '空の はしまで とんだ！',
    overHi: function (n) { return 'えんちょう ' + n + 'かい！ さいこう！'; },
    spring: 'ばねぐも！',
    clockStop: 'とけい ストップ',
    form: '下の 数 →「分の」→ 上の 数',
    spurt: 'あと 10びょう！',
    finalAsk: 'この1もんで ラストジャンプ！',
    lastJump: 'ラストジャンプ！',
    toTabi: function (m, dest) { return '+' + num(m) + 'm  ' + KANA.dests[dest || 'moon'] + 'までの たびへ'; },
    passed: 'ぬいた！',
    comeback: 'ぎゃくてん！',
    // 結果の主役の1つ（news.js の head）。b＝大きい字（起きたこと）、s＝その上の小さい字（なにの。無くてもよい）、eq＝式そのもの（s のかわりに、式と答えを出す）
    head: function (o, t) {
      switch (o.kind) {
        case 'perfect': return { s: o.n + 'もん', b: 'ぜんぶ せいかい！' };
        case 'best': return { s: '', b: 'しんきろく！' };
        case 'over': return { s: 'えんちょう さいこう！', b: o.n + 'かい！' };
        case 'usualUp': return { s: 'いつもの 高さが のびた！', b: num(o.from) + ' → ' + num(o.to) + 'm' };
        case 'win': return { s: t.ghostName('silver', o.far) + 'を', b: 'こえた！' };
        case 'clear': return { s: o.text, eq: o.p, b: 'できるように なった！' };
        case 'first': return { s: '', eq: o.p, b: 'はじめて とけた！' };
        case 'again': return { s: '', eq: o.p, b: 'こんどは せいかい！' };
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
      return o.kind === 'was' ? 'まえの さいこうは ' + num(o.m) + 'm' : o.kind === 'near' ? 'さいこうまで あと ' + num(o.m) + 'm' : o.kind === 'nearDay' ? t.ghostName('silver', o.far) + 'まで あと ' + num(o.m) + 'm' : 'さいこうは ' + num(o.m) + 'm';
    },
    count: function (ok, n) { return ok > 0 ? n + 'もんの うち ' + ok + 'もん せいかい' : n + 'もん といた'; },
    countUnit: function (n) { return '/ ' + n + 'もん'; },
    ring: function (m) { return '金の わ +' + num(m) + 'm'; },
    naoPlus: function (m) { return 'なおして +' + num(m) + 'm！'; },
    // つぎの回の めあて（collect.js の aimOf）
    goal: function (o, t) {
      switch (o.kind) {
        case 'chara': return 'つぎの 1回で ' + t.charas[o.id] + 'が なかまに なる！';
        case 'over': return 'えんちょう ' + (o.n + 1) + 'かいに ちょうせん！';
        case 'ring': return 'ぜんぶ せいかいで 金の わ！';
        case 'zoo': var p = KANA.places[o.z.way][o.z.tier];
          return o.z.kind === 'clean' ? 'まちがえずに ' + p + 'まで' : o.z.kind === 'combo' ? p + 'で ' + o.z.need + ' れんぞく' : o.z.kind === 'over' ? 'えんちょう ' + o.z.need + 'かい' : p + 'まで いこう';
      }
      return '';
    },
    friend: function (name) { return name + 'が\nなかまに なった！'; },
    focus69: '6〜9のだん',
    star: function (id) { var c = NB.Stars.get(id); return c ? c.kana : ''; },
    resMedal: { bronze: 'どうメダル', silver: 'ぎんメダル', gold: 'きんメダル', rainbow: 'にじメダル', kiwami: 'スターメダル' },
    medalShort: { bronze: 'どう', silver: 'ぎん', gold: 'きん', rainbow: 'にじ', kiwami: 'スター' },
    rankTag: function (n) { return 'そらランク ' + n; },
    // 相手（meta.js の opponent）：小2は ひとつ前の回。別の日の回なら「まえの じぶん」。きのうのベスト・さいこう は、そのとおりの回だけに言う
    ghostName: function (kind, far, old) { return kind === 'best' ? 'じぶんの さいこう' : kind === 'silver' ? (far ? 'このまえの さいこう' : 'きのうの さいこう') : old ? 'まえの じぶん' : 'さっきの じぶん'; },
    quit: 'おわる',
    pause: 'ひとやすみ',
    resume: 'つづける',
    halfNote: function (m) { return 'いま ' + num(m) + 'm（おわっても たびの たかさに たすよ）'; },
    chara: 'キャラ',
    zones: { town: 'しゅっぱつ', cloud: 'くもの 上', sunset: '高い 空', stars: '星空', aurora: 'うちゅう', moon: 'ゴールの 星' },      // 段の名前（どの道でも使える言い方。道ごとの名前は places）
    charas: { usagi: 'うさぎ', neko: 'ねこ', hikouki: 'かみひこうき', hoshi: 'ながれぼし', penguin: 'ペンギン', kitsune: 'きつね', doragon: 'ドラゴン', glider: 'グライダー', rocket: 'ロケット' },
    pickTitle: 'だれと とぶ？',
    // とびかた（えらぶ画面の小さい1行）と、つつかれたときの ひとこと（3とおりを順に。moves.js の poke と同じ順）
    traits: { usagi: '2だん ジャンプ', neko: 'くるりん ジャンプ', hikouki: 'ちゅうがえり', hoshi: 'くるくる', penguin: 'つっこむ！', kitsune: '火に ばける', doragon: 'はばたく', glider: 'きりもみ', rocket: 'まっすぐ' },
    pokeSay: SAY,
    meters: function (m) { return num(m); },

    // ---- 待機・タイトルの「きょうの やること」と、下の入口
    todo: 'つぎは',
    cont: { yesterday: 'きのうの つづき', far: 'このまえの つづき' },
    todoGhost: function (name, m) { return name + ' ' + num(m) + 'm'; },               // 左のオバケの絵が「いっしょに とぶ相手」
    dests: { moon: 'つき', mars: 'かせい', jupiter: 'もくせい', saturn: 'どせい', uranus: 'てんのうせい', neptune: 'かいおうせい', galaxy: 'となりの ぎんが' },
    dock: { quit: 'おわる', toku: 'とっくん', drills: 'タイムアタック', zukan: 'ずかん・キャラ' },
    tabs: { zukan: 'ずかん', chara: 'キャラ' },
    // ---- とっくん（自分で選ぶ。toku.js）
    toku: { auto: 'おまかせ', kuku: '6〜9のだん', borrow: 'くり下がり', carry: 'くり上がり', div: 'わり算' },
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
      hotaru: 'ほたる', fukuro: 'ふくろう', ryu: 'はっぱの りゅう', kuroneko: 'くろねこ', ufo: 'ユーフォー', fune: '空とぶ ふね', hikoushi: 'うちゅうひこうし', alien: 'うちゅうじん', robo: 'ロボット' },
    // 図鑑：まだ会っていない なかまの、会い方
    zkHow: function (z) { var p = KANA.places[z.way][z.tier]; return z.kind === 'clean' ? 'まちがえずに\n' + p + 'まで' : z.kind === 'combo' ? z.need + ' れんぞくで\n' + p : z.kind === 'over' ? 'えんちょう\n' + z.need + 'かい とぶ' : z.kind === 'visits' && z.reached ? p + 'に\nあと ' + z.left + '回' : p + 'まで\nいくと あえる'; },
    zkYet: 'これから',
    zooNew: function (name) { return '「' + name + '」が\nずかんに ふえた！'; },
    zooNewN: function (n) { return 'ずかんに\n' + n + 'こ ふえた！'; },
    medalStar: function (n) { return 'メダル ' + n + 'こ！\nマフラーに 金の 星！'; },
    // 星座さがし（stars.js）。金＝まちがえずに つないだ
    dashEnd: function (n) { return 'りゅうせい ' + n + 'れんぱつ！'; },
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
    words: { best: '自己最速！', swift: '神速！', fast: 'いつもより速い！', again: '今度は正解！', fixed: '自分で直した！', hint: 'ヒントで解けた！', deep: 'よく考えた！', copy: '' },
    oks: ['ナイス！', 'よし！', '正解！', 'その調子！'],
    streak: function (n) { return n + ' 連続！'; },
    streakUp: { 1: '10 連続！', 2: '25 連続！', 3: '50 連続！！' },
    close: 'ギリギリセーフ！',
    dodge: 'かわした！',
    slip: 'おっと！',
    back: '取りもどした！',
    fresh: '新しい くさり',
    clockIs: 'これが 残り時間',
    perfectUp: function (m) { return '全問正解！ +' + num(m) + 'm'; },
    bestLine: '自己ベスト',
    tokuCount: function (i, n) { return i + ' / ' + n + '問'; },
    way: '次のコース',
    ways: { machi: '町', okashi: 'おかしの国', umi: '海', yuki: '雪山', mori: 'ほたるの森', yoru: '夜の街', uchuu: '宇宙港' },
    placeIn: function (z) { return z; },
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
    gearMax: '流れ星モード！',
    gearMaxTag: '流れ星モード',
    feverEnd: function (m) { return '流れ星 +' + num(m) + 'm！'; },
    overCount: function (n) { return n > 0 ? 'えんちょう ' + n + '回！' : 'えんちょう！ まだ飛べる！'; },
    overMax: '空の果てまで飛んだ！',
    overHi: function (n) { return 'えんちょう ' + n + '回！ 最高！'; },
    spring: 'ばね雲！',
    clockStop: '時計ストップ',
    form: '下の数 →「分の」→ 上の数',
    spurt: 'あと10秒！',
    finalAsk: 'この1問で ラストジャンプ！',
    lastJump: 'ラストジャンプ！',
    toTabi: function (m, dest) { return '+' + num(m) + 'm  ' + KANJI.dests[dest || 'moon'] + 'までの旅へ'; },
    passed: 'ぬいた！',
    comeback: '逆転！',
    head: function (o, t) {
      switch (o.kind) {
        case 'perfect': return { s: o.n + '問', b: '全問正解！' };
        case 'best': return { s: '', b: '新記録！' };
        case 'over': return { s: 'えんちょう 最高記録！', b: o.n + '回！' };
        case 'usualUp': return { s: 'いつもの高さが のびた！', b: num(o.from) + ' → ' + num(o.to) + 'm' };
        case 'win': return { s: t.ghostName('silver', o.far) + 'に', b: '勝ち！ +' + num(o.m) + 'm' };
        case 'clear': return { s: o.text, eq: o.p, b: 'こくふく！' };
        case 'first': return { s: '', eq: o.p, b: '初めて解けた！' };
        case 'again': return { s: '', eq: o.p, b: '今度は正解！' };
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
      return o.kind === 'was' ? 'これまでの自己ベスト ' + num(o.m) + 'm' : o.kind === 'near' ? '自己ベストまで あと ' + num(o.m) + 'm' : o.kind === 'nearDay' ? t.ghostName('silver', o.far) + 'まで あと ' + num(o.m) + 'm' : '自己ベスト ' + num(o.m) + 'm（−' + num(-o.d) + 'm）';
    },
    count: function (ok, n) { return ok > 0 ? n + '問中 ' + ok + '問 正解' : n + '問 解いた'; },
    countUnit: function (n) { return '/ ' + n + '問'; },
    ring: function (m) { return '金の輪 +' + num(m) + 'm'; },
    naoPlus: function (m) { return '直して +' + num(m) + 'm！'; },
    goal: function (o, t) {
      switch (o.kind) {
        case 'chara': return '次の1回で ' + t.charas[o.id] + 'が仲間になる！';
        case 'over': return '次は えんちょう ' + (o.n + 1) + '回に挑戦！';
        case 'ring': return '全問正解で 金の輪！';
        case 'zoo': var p = KANJI.places[o.z.way][o.z.tier];
          return o.z.kind === 'clean' ? 'ノーミスで ' + p + 'まで' : o.z.kind === 'combo' ? p + 'で ' + o.z.need + '連続' : o.z.kind === 'over' ? 'えんちょう' + o.z.need + '回' : p + 'まで行こう';
      }
      return '';
    },
    friend: function (name) { return name + 'が\n仲間になった！'; },
    focus69: '6〜9のだん',
    star: function (id) { var c = NB.Stars.get(id); return c ? c.kanji : ''; },
    resMedal: { bronze: '銅メダル', silver: '銀メダル', gold: '金メダル', rainbow: '虹メダル', kiwami: '極メダル' },
    medalShort: { bronze: '銅', silver: '銀', gold: '金', rainbow: '虹', kiwami: '極' },
    rankTag: function (n) { return '空ランク ' + n; },
    ghostName: function (kind, far, old) { return kind === 'best' ? '自己ベスト' : kind === 'silver' ? (far ? 'この前のベスト' : 'きのうのベスト') : old ? '前の自分' : 'さっきの自分'; },
    quit: '終わる',
    pause: '一時停止',
    resume: '続ける',
    halfNote: function (m) { return 'いま ' + num(m) + 'm（終わっても、旅の高さに足すよ）'; },
    chara: 'キャラ',
    zones: { town: '出発', cloud: '雲の上', sunset: '高い空', stars: '星空', aurora: '宇宙', moon: 'ゴールの星' },
    charas: { usagi: 'うさぎ', neko: 'ねこ', hikouki: '紙ひこうき', hoshi: '流れ星', penguin: 'ペンギン', kitsune: 'きつね', doragon: 'ドラゴン', glider: 'スターグライダー', rocket: 'ロケット' },
    pickTitle: 'だれと飛ぶ？',
    traits: { usagi: '2段ジャンプ', neko: '空中回転', hikouki: '宙返り', hoshi: '回転', penguin: '頭からダッシュ', kitsune: 'きつね火', doragon: 'はばたき', glider: 'きりもみ', rocket: '一直線' },
    pokeSay: SAY,
    meters: function (m) { return num(m); },

    todo: '次は',
    cont: { yesterday: 'きのうの続き', far: 'この前の続き' },
    todoGhost: function (name, m) { return name + ' ' + num(m) + 'm'; },
    dests: { moon: '月', mars: '火星', jupiter: '木星', saturn: '土星', uranus: '天王星', neptune: '海王星', galaxy: 'アンドロメダ銀河' },
    dock: { quit: '終わる', toku: '特訓', drills: 'タイムアタック', zukan: 'ずかん・キャラ' },
    tabs: { zukan: 'ずかん', chara: 'キャラ' },
    toku: { auto: 'おまかせ', pi: '3.14', frac: '分数', ratio: '割合と比', inv: '逆算と順序', trick: 'くふう計算' },
    tokuEx: { auto: 'いろいろ混ぜて', pi: '3.14 × 8', frac: '1/2 + 1/3', ratio: '800の25%', inv: '(□ − 2) × 5 = 40', trick: '25 × 28' },
    tkTitle: '特訓',
    tokuHint: function (name) { return '答えたら ' + name + 'の特訓！'; },
    tkSub: '選んだ計算を15問。時計なし',
    tkOld: 'ひさしぶり',
    tkNow: '今これ',
    back: 'もどる',

    constel: 'こくふく！',

    ahead: function (name) { return name + 'に挑戦！'; },
    zooFound: function (name) { return name + '、見つけた！'; },
    zoo: { bird: '小鳥', balloon: '気球', rainbow: 'にじ', plane: '飛行機雲', geese: 'わたり鳥', firststar: 'もみじ星',
      meteor: '願い星', sat: '人工衛星', aurora: 'オーロラ', comet: 'ほうき星', moonrabbit: '月のうさぎ', earth: '地球',
      ice: 'アイスの気球', gumi: 'グミのくま', konpei: 'こんぺい王', purin: 'プリン王', iruka: 'イルカ', kujira: '空飛ぶクジラ', kurage: '光るクラゲ', kame: '星のカメ', yukiusagi: '雪うさぎ', kessho: '雪の結晶', shirokuma: '白くま', yukidaruma: '雪だるま',
      hotaru: 'ほたる', fukuro: 'ふくろう', ryu: '木の葉の竜', kuroneko: '黒ねこ', ufo: 'UFO', fune: '空飛ぶ船', hikoushi: '宇宙飛行士', alien: '宇宙人', robo: 'ロボット' },
    zkHow: function (z) { var p = KANJI.places[z.way][z.tier]; return z.kind === 'clean' ? 'ノーミスで\n' + p + 'まで' : z.kind === 'combo' ? z.need + ' 連続で\n' + p : z.kind === 'over' ? 'えんちょう\n' + z.need + '回 飛ぶ' : z.kind === 'visits' && z.reached ? p + 'に\nあと' + z.left + '回' : p + 'まで\n行くと会える'; },
    zkYet: 'これから',
    zooNew: function (name) { return '「' + name + '」が\nずかんに増えた！'; },
    zooNewN: function (n) { return 'ずかんに\n' + n + 'こ 増えた！'; },
    medalStar: function (n) { return 'メダル ' + n + 'こ！\n尾に金の星がついた'; },
    dashEnd: function (n) { return '流星 ' + n + '連発！'; },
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
    num: num, sec2: sec2,
  };
})();
