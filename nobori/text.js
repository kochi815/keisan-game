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

  var KANA = {
    title: 'ほしのぼり',
    sub: 'けいさんで そらを のぼれ',
    tapStart: 'タップして スタート',
    readyHint: 'こたえたら スタート！',
    againHint: 'こたえたら もう1回！',
    tapPad: 'すうじを おしてね',             // 吹き出し・キャラクター・式を押した子への案内
    next: 'つぎ',
    rank: { S: 'しんそく！', A: 'はやい！', B: 'ナイス！' },
    // しんそくが続いたら、ことばを変える（毎回同じ「しんそく！」にしない）
    rankStreak: function (n) { return 'しんそく ×' + n + '！'; },
    rankOwn: 'いつもより はやい！',          // 4 秒以上かかった問題の S（目安の重い計算）。「しんそく」とは言わない
    secs: function (ms) { return sec1(ms) + 'びょう'; },
    gear: function (g) { return 'ギア' + g + '！'; },
    gearLabel: 'ギア',
    gearMax: 'ながれぼしモード！',
    gearMaxTag: 'ながれぼしモード',
    feverEnd: function (m) { return 'ながれぼし +' + num(m) + 'm！'; },
    overCount: function (n) { return n > 0 ? 'えんちょう ' + n + 'かい！' : 'えんちょうフライト！'; },
    overMax: 'さいごまで とんだ！',
    spring: 'ばねぐも！',
    air: 'くうちゅうジャンプ！',
    step: 'ふみきりぼし！',
    clockStop: 'とけい ストップ',
    unreduced: 'やくぶん！',
    order: '大きい くらいから！',
    form: '下の数 →「分の」→ 上の数',
    formDec: '分数で：下の数 →「分の」→ 上の数',
    miss: 'おしい！',
    reveal: 'みて おぼえよう',
    charm: 'おまもりが まもった！',
    spurt: 'ラストスパート！',
    spurtBehind: function (m) { return 'スパート！ あと ' + num(m) + 'm'; },     // ラストスパートに入った瞬間の、相手との差
    spurtAhead: 'スパート！ にげきれ！',
    over: 'えんちょうフライト！',
    finalAsk: 'この1もんで ラストジャンプ！',
    lastJump: 'ラストジャンプ！',
    toTabi: function (m) { return '+' + num(m) + 'm  つきまでの たびへ'; },
    passed: 'ぬいた！',
    comeback: 'ぎゃくてん！',
    spurtTag: '×1.5',
    resAlt: 'とうたつ こうど',
    resPer: '1もん あたり',
    resWas: function (ms) { return 'はじめ ' + sec1(ms) + 'びょう'; },
    resToday: function (ms) { return 'きょうの いちばん ' + sec1(ms) + 'びょう'; },
    // 結果の知らせ1つ（news.js の line）
    line: function (o) {
      switch (o.kind) {
        case 'clear': return o.n > 1 ? o.text + ' など ' + o.n + 'こ せいざに なった！' : o.text + ' が せいざに なった！';
        case 'up': return o.name + '  ★' + o.stars + 'に なった！';
        case 'grew': return o.name + '  ' + sec1(o.before) + ' → ' + sec1(o.after) + 'びょう';
        case 'low': return o.name + '  いちばん はやい ' + sec1(o.ms) + 'びょう！';
        case 'polish': return 'みがいた ほし ' + o.n + 'こ！ いままでで いちばん';
        case 'nomiss': return 'ノーミス ひこう！';
        case 'miss': return 'まちがい ' + o.a + ' → ' + o.b;
        case 'ok': return 'せいかい ' + o.a + ' → ' + o.b + 'もん';
        case 'fast': return 'しんそく ' + o.a + ' → ' + o.b + 'かい';
      }
      return '';
    },
    // 次の回の楽しみ1つ（news.js の near）
    near: function (o, t) {
      switch (o.kind) {
        case 'chara': return 'つぎの 1回で ' + t.charas[o.id] + 'が なかまに なる！';
        case 'opp': return 'つぎの あいては ' + num(o.m) + 'm。いつもは ' + num(o.usual) + 'm とべるよ';
        case 'best': return 'あと' + num(o.m) + 'mで じこベスト';
        case 'zone': return 'あと' + num(o.m) + 'mで ' + t.zones[o.id];
        case 'zoo': return 'あした あえそう：' + t.zoo[o.id];
        case 'con': return 'ほし あと ' + o.n + 'こで ' + t.star(o.id);
        case 'next': return 'つぎに さがすのは ' + t.star(o.id);
      }
      return '';
    },
    focus69: '6〜9のだん',
    star: function (id) { var c = NB.Stars.get(id); return c ? c.kana : ''; },
    resN: function (n) { return n + 'もん'; },
    resBest: 'じこベスト こうしん！',
    resWin: function (name, m) { return name + 'に +' + num(m) + 'm かち！'; },
    resLose: function (name, m) { return name + 'まで あと ' + num(m) + 'm'; },
    resGrewTag: 'のびた！',
    resMedal: { bronze: 'どうメダル', silver: 'ぎんメダル', gold: 'きんメダル' },
    rankTag: function (n) { return 'そらランク ' + n; },
    // ゴースト：さっきの じぶん／きのうの じぶん（ふつうの回・ベスト）／じこベスト。何日かあいたら「このまえ」
    // old ＝ 前に遊んだ日の さいごの回（続けて負けて終わった子の、あくる日の1回目の相手）
    ghostName: function (kind, far, old) {
      return kind === 'gold' ? 'じこベスト' : kind === 'silver' ? (far ? 'このまえの ベスト' : 'きのうの ベスト')
        : kind === 'bronze' ? (far ? 'このまえの じぶん' : 'きのうの じぶん') : old ? 'まえの じぶん' : 'さっきの じぶん';
    },
    nextGhost: function (name) { return 'つぎの あいて：' + name; },
    best: 'ベスト',
    quit: 'おわる',
    pause: 'ひとやすみ',
    resume: 'つづける',
    halfNote: function (m) { return 'いま ' + num(m) + 'm（おわっても たびの たかさに たすよ）'; },
    chara: 'キャラ',
    zones: { town: 'まちの そら', cloud: 'くもの うえ', sunset: 'ゆうやけ', stars: 'ほしぞら', aurora: 'オーロラ', moon: 'つき' },
    zoneIn: function (z) { return z + 'に とうちゃく！'; },
    charas: { usagi: 'うさぎ', neko: 'ねこ', hikouki: 'かみひこうき', hoshi: 'ながれぼし', penguin: 'ペンギン', kitsune: 'きつね', rocket: 'ロケット' },
    meters: function (m) { return num(m); },

    // ---- 待機・タイトルの「きょうの やること」と、下の入口
    todo: 'きょうの やること',
    cont: { yesterday: 'きのうの つづき', far: 'このまえの つづき' },
    todoGhost: function (name, m) { return 'あいて：' + name + ' ' + num(m) + 'm'; },
    todoBest: function (m) { return 'じこベスト ' + num(m) + 'm'; },
    todoDue: function (n) { return 'みがける ほし ' + (n > 6 ? '6こ いじょう' : n + 'こ'); },      // 1回に出せる復習には上限があるので、大きい数はまるめる（ランチャーの札と同じ）
    // つきまでの たび：いちばん近い ごほうび（なかまになるキャラクター）までの高さ。「つき」は1プレイの空の名前にもあるので、ここでは言わない
    todoTabi: function (m, name) { return (name || 'たびの ゴール') + 'まで あと ' + num(m) + 'm'; },
    todoStar: function (name) { return 'つぎの 星ざ：' + name; },
    dock: { quit: 'おわる', chara: 'キャラ', drills: 'タイムアタック', zukan: 'ずかん', hoshi: 'ほしぞら' },
    back: 'もどる',

    // ---- くもり星（復習）
    cloudy: 'くもりぼし！',
    cloudySub: 'みがこう',
    polished: 'みがいた！',
    constel: 'せいざに なった！',
    resPolished: function (n) { return 'みがいた ほし ' + n + 'こ'; },
    resClouded: function (n) { return 'くもりぼし +' + n; },

    // ---- ゾーンのしかけ・図鑑・たび・キャラクター・そらランク
    ahead: function (name) { return name + 'に ちょうせん！'; },
    galaxy: 'あまのがわ！',                  // 星空の後半（空の絵だけが変わる。ゾーンの数はふえない）
    zooFound: function (name) { return name + ' みつけた！'; },
    zoneFx: { cloud: 'にじの あしば', sunset: 'おいかぜ', stars: 'せいざの みち', aurora: 'ひかりの おび', moon: 'ふわふわ ジャンプ' },
    zoo: { bird: 'ことり', balloon: 'ききゅう', rainbow: 'にじ', plane: 'ひこうきぐも', geese: 'わたりどり', firststar: 'いちばんぼし',
      meteor: 'ながれぼし', sat: 'じんこうえいせい', aurora: 'オーロラ', comet: 'ほうきぼし', moonrabbit: 'つきの うさぎ', earth: 'ちきゅう' },
    zooNew: function (name) { return '「' + name + '」が\nずかんに ふえた！'; },
    zooNewN: function (n) { return 'ずかんに\n' + n + 'こ ふえた！'; },
    medalStar: function (n) { return 'メダル ' + n + 'こ！\nマフラーに 金の 星！'; },
    // 星座さがし（stars.js）。金＝まちがえずに つないだ
    dashEnd: function (n) { return 'りゅうせい ' + n + 'れんぱつ！'; },
    dashTag: 'りゅうせいダッシュ',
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
    zkReach: function (z) { return z + 'に\nとどくと あえる'; },
    zkDays: function (z, n) { return z + 'に あと' + n + '日\nとどくと あえる'; },
    tabiTitle: 'つきまでの たび',
    tabiLine: function (a, b) { return num(a) + 'm ／ ' + num(b) + 'm'; },
    tabiLap: function (n) { return 'つきに ついた ' + n + '回'; },
    moonArrive: 'つきに とうちゃく！',
    chTitle: 'キャラクター',
    chLock: function (m) { return 'たびが あと ' + num(m) + 'm'; },
    chNew: function (name) { return name + 'が なかまに なった！'; },
    rankCele: function (n) { return 'そらランク ' + n + '！'; },
    rankCeleSub: function (a, b) { return 'いつもの たかさが ' + a + 'm → ' + b + 'm に！'; },

    // ---- わたしの星空
    hsTitle: 'わたしの ほしぞら',
    hsDue: function (n) { return 'きょう みがける ほし ' + (n > 6 ? '6こ いじょう' : n + 'こ'); },
    hsHow: 'にがてな もんだいは くもった ほし。こたえるたびに ひかって、さいごは せいざに なる',
    hsStage: { practice: 'れんしゅう中', near: 'おぼえて きた', done: 'せいざ' },
    hsEmpty: 'まだ ないよ',
    hsMore: function (n) { return 'ほか ' + n + 'こ'; },

    // ---- タイムアタック
    // 本編からの さそい（下の入口のボタンの2行目）
    drInvite: function (o, medals) { return o.kind === 'medal' ? medals[o.medal].slice(0, 2) + 'まで ' + sec1(o.gap) + 'びょう' : o.kind === 'self' ? 'きろく ' + sec1(o.best) + 'びょう' : o.n + 'もんに ちょうせん'; },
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
    drMedalAt: function (m, ms) { return m + ' ' + sec2(ms) + 'びょう'; },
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
    rank: { S: '神速！', A: '速い！', B: 'ナイス！' },
    rankStreak: function (n) { return '神速 ×' + n + '！'; },
    rankOwn: 'いつもより速い！',
    secs: function (ms) { return sec1(ms) + '秒'; },
    gear: function (g) { return 'ギア' + g + '！'; },
    gearLabel: 'ギア',
    gearMax: '流れ星モード！',
    gearMaxTag: '流れ星モード',
    feverEnd: function (m) { return '流れ星 +' + num(m) + 'm！'; },
    overCount: function (n) { return n > 0 ? 'えんちょう ' + n + '回！' : 'えんちょうフライト！'; },
    overMax: '最後まで飛んだ！',
    spring: 'ばね雲！',
    air: '空中ジャンプ！',
    step: 'ふみきり星！',
    clockStop: '時計ストップ',
    unreduced: '約分！',
    order: '大きい位から！',
    form: '下の数 →「分の」→ 上の数',
    formDec: '分数で：下の数 →「分の」→ 上の数',
    miss: 'おしい！',
    reveal: '見て覚えよう',
    charm: 'お守りが守った！',
    spurt: 'ラストスパート！',
    spurtBehind: function (m) { return 'スパート！ あと ' + num(m) + 'm'; },
    spurtAhead: 'スパート！ にげきれ！',
    over: 'えんちょうフライト！',
    finalAsk: 'この1問で ラストジャンプ！',
    lastJump: 'ラストジャンプ！',
    toTabi: function (m) { return '+' + num(m) + 'm  月までの旅へ'; },
    passed: 'ぬいた！',
    comeback: '逆転！',
    spurtTag: '×1.5',
    resAlt: '高度',
    resPer: '1問あたり',
    resWas: function (ms) { return 'はじめ ' + sec1(ms) + '秒'; },
    resToday: function (ms) { return '今日いちばん ' + sec1(ms) + '秒'; },
    line: function (o) {
      switch (o.kind) {
        case 'clear': return o.n > 1 ? o.text + ' など ' + o.n + 'こが星座になった！' : o.text + ' が星座になった！';
        case 'up': return o.name + '  ★' + o.stars + 'になった！';
        case 'grew': return o.name + '  ' + sec1(o.before) + ' → ' + sec1(o.after) + '秒';
        case 'low': return o.name + '  自己最速 ' + sec1(o.ms) + '秒！';
        case 'polish': return 'みがいた星 ' + o.n + 'こ！ 今までで最多';
        case 'nomiss': return 'ノーミス飛行！';
        case 'miss': return 'まちがい ' + o.a + ' → ' + o.b;
        case 'ok': return '正解 ' + o.a + ' → ' + o.b + '問';
        case 'fast': return '神速 ' + o.a + ' → ' + o.b + '回';
      }
      return '';
    },
    near: function (o, t) {
      switch (o.kind) {
        case 'chara': return '次の1回で ' + t.charas[o.id] + 'が仲間になる！';
        case 'opp': return '次の相手は ' + num(o.m) + 'm。いつもは ' + num(o.usual) + 'm 飛べる';
        case 'best': return 'あと' + num(o.m) + 'mで 新記録';
        case 'zone': return 'あと' + num(o.m) + 'mで ' + t.zones[o.id];
        case 'zoo': return 'あした会えそう：' + t.zoo[o.id];
        case 'con': return '星 あと ' + o.n + 'こで ' + t.star(o.id);
        case 'next': return '次にさがすのは ' + t.star(o.id);
      }
      return '';
    },
    focus69: '6〜9のだん',
    star: function (id) { var c = NB.Stars.get(id); return c ? c.kanji : ''; },
    resN: function (n) { return n + '問'; },
    resBest: '新記録！',
    resWin: function (name, m) { return name + 'に +' + num(m) + 'm 勝ち！'; },
    resLose: function (name, m) { return name + 'まで あと ' + num(m) + 'm'; },
    resGrewTag: '成長！',
    resMedal: { bronze: '銅メダル', silver: '銀メダル', gold: '金メダル' },
    rankTag: function (n) { return '空ランク ' + n; },
    ghostName: function (kind, far, old) {
      return kind === 'gold' ? 'ベスト記録' : kind === 'silver' ? (far ? 'この前のベスト' : 'きのうのベスト')
        : kind === 'bronze' ? (far ? 'この前の自分' : 'きのうの自分') : old ? '前の自分' : 'さっきの自分';
    },
    nextGhost: function (name) { return '次の相手：' + name; },
    best: 'ベスト',
    quit: '終わる',
    pause: '一時停止',
    resume: '続ける',
    halfNote: function (m) { return 'いま ' + num(m) + 'm（終わっても、旅の高さに足すよ）'; },
    chara: 'キャラ',
    zones: { town: '町の空', cloud: '雲の上', sunset: '夕焼け', stars: '星空', aurora: 'オーロラ', moon: '月' },
    zoneIn: function (z) { return z + 'に着いた！'; },
    charas: { usagi: 'うさぎ', neko: 'ねこ', hikouki: '紙ひこうき', hoshi: '流れ星', penguin: 'ペンギン', kitsune: 'きつね', rocket: 'ロケット' },
    meters: function (m) { return num(m); },

    todo: '今日やること',
    cont: { yesterday: 'きのうの続き', far: 'この前の続き' },
    todoGhost: function (name, m) { return '相手：' + name + ' ' + num(m) + 'm'; },
    todoBest: function (m) { return 'ベスト記録 ' + num(m) + 'm'; },
    todoDue: function (n) { return 'みがける星 ' + (n > 6 ? '6こ以上' : n + 'こ'); },
    todoTabi: function (m, name) { return (name || '旅のゴール') + 'まで あと ' + num(m) + 'm'; },
    todoStar: function (name) { return '次の星座：' + name; },
    dock: { quit: '終わる', chara: 'キャラ', drills: 'タイムアタック', zukan: 'ずかん', hoshi: '星空' },
    back: 'もどる',

    cloudy: 'くもり星！',
    cloudySub: 'みがこう',
    polished: 'みがいた！',
    constel: '星座になった！',
    resPolished: function (n) { return 'みがいた星 ' + n + 'こ'; },
    resClouded: function (n) { return 'くもり星 +' + n; },

    ahead: function (name) { return name + 'に挑戦！'; },
    galaxy: '天の川！',
    zooFound: function (name) { return name + '、見つけた！'; },
    zoneFx: { cloud: 'にじの足場', sunset: '追い風', stars: '星座の道', aurora: '光の帯', moon: 'ふわふわジャンプ' },
    zoo: { bird: '小鳥', balloon: '気球', rainbow: 'にじ', plane: '飛行機雲', geese: 'わたり鳥', firststar: '一番星',
      meteor: '流れ星', sat: '人工衛星', aurora: 'オーロラ', comet: 'ほうき星', moonrabbit: '月のうさぎ', earth: '地球' },
    zooNew: function (name) { return '「' + name + '」が\nずかんに増えた！'; },
    zooNewN: function (n) { return 'ずかんに\n' + n + 'こ 増えた！'; },
    medalStar: function (n) { return 'メダル ' + n + 'こ！\n尾に金の星がついた'; },
    dashEnd: function (n) { return '流星 ' + n + '連発！'; },
    dashTag: '流星ダッシュ',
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
    zkReach: function (z) { return z + 'に\nとどくと会える'; },
    zkDays: function (z, n) { return z + 'に あと' + n + '日\nとどくと会える'; },
    tabiTitle: '月までの旅',
    tabiLine: function (a, b) { return num(a) + 'm ／ ' + num(b) + 'm'; },
    tabiLap: function (n) { return '月に着いた ' + n + '回'; },
    moonArrive: '月に とうちゃく！',
    chTitle: 'キャラクター',
    chLock: function (m) { return '旅が あと ' + num(m) + 'm'; },
    chNew: function (name) { return name + 'が仲間になった！'; },
    rankCele: function (n) { return '空ランク ' + n + '！'; },
    rankCeleSub: function (a, b) { return 'いつもの高さが ' + a + 'm → ' + b + 'm に！'; },

    hsTitle: 'わたしの星空',
    hsDue: function (n) { return '今日みがける星 ' + (n > 6 ? '6こ以上' : n + 'こ'); },
    hsHow: '苦手な問題は くもった星。答えるたびに光って、最後は星座になる',
    hsStage: { practice: '練習中', near: '覚えてきた', done: '星座' },
    hsEmpty: 'まだ ありません',
    hsMore: function (n) { return 'ほか ' + n + 'こ'; },

    drInvite: function (o, medals) { return o.kind === 'medal' ? medals[o.medal].slice(0, 1) + 'まで ' + sec1(o.gap) + '秒' : o.kind === 'self' ? '記録 ' + sec1(o.best) + '秒' : o.n + '問にチャレンジ'; },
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
    drMedalAt: function (m, ms) { return m + ' ' + sec2(ms) + '秒'; },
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
