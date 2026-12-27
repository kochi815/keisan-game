/*
 * ズバッと！ほしがえし — 文言の辞書（子どもに見える言葉はすべてここ）
 * kid = 小2まで（ひらがな中心。漢字は小2までに習う字だけ）／ big = 小5から（漢字まじり）。
 * ZB.Text.use(grade) で切り替え、ZB.T('key', 引数…) で引く。
 * お世辞は言わない（良くない結果を無理にほめない）。責めない。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});

  var KID = {
    start: 'タップして スタート',
    sub: 'モクモクから ほしを とりかえせ！', whose: function (name) { return name + 'の ほしがえし'; },
    // ---- スタンプ（速さ）。続いたら言葉を変える
    rankS: 'しんそく！', rankA: 'はやい！', rankA2: 'やった！', rankA3: 'ズバッと！', rankB: 'ナイス！', rankB2: 'よし！', rankB3: 'せいかい！',
    runS: function (n) { return 'しんそく ×' + n + '！'; },
    runS3: function (n) { return n + 'れんぞく しんそく！'; },
    runS5: function (n) { return 'とまらない！ ×' + n; },
    runS7: function (n) { return 'かみわざ！ ×' + n; },
    runS10: function (n) { return 'でんこうせっか！ ×' + n; },
    runS15: function (n) { return 'むてき！ ×' + n; },
    runS20: function (n) { return 'でんせつ！ ×' + n; },
    runA: function (n) { return 'はやい ×' + n + '！'; },
    sec: function (s) { return s + 'びょう'; },
    // ---- 幕
    battleGo: 'いざ！', goSub: 'ほしを とりかえせ',
    bossIn: function (name) { return name; }, bossInSub: 'いっきうち！',
    bossDown: 'うちとったり！',
    tame: 'ためぎり！',                             // 考えている間に 力がたまった一撃
    rushStart: 'りゅうせいタイム！', rushSub: 'どんどん うて！',
    rushEnd: function (n, s) { return s + 'びょうで ' + n + 'もん！'; },
    rushEndFew: 'りゅうせい おわり！',
    rushBest: 'さいこうきろく！', rushLast: 'ラスト1ぱつ！',
    meleeNext: 'だいらんせん！ おしかえせ！',
    pushBack: 'おしかえした！',                      // 前線の「あぶない」所から、一撃で押し返した
    genSub: 'そうだいしょう あらわる！', fortSub: 'とりでの たいしょうだ！',
    genSub_hayauchi: 'はやうちで くずせ！', genSub_katai: 'よろいが かたいぞ！', genSub_futago: 'わざが かわるがわる！', genSub_moukou: '5れんげきだ！',
    genSub_shinobi: 'にがてを つれてきた！', genSub_hayauchi2: '6れんぱつの はやうち！', genSub_zenbu: 'ぜんぶの わざで しょうぶ！',
    fortBoss: 'モクモクたいちょう', fortBoss2: 'モクモクばんちょう',
    lord_kusa: 'くさはら大王', lord_take: 'たけやぶ大王', lord_yuki: 'ゆきだるま大王', lord_umi: 'うずしお大王', lord_kazan: 'ふんか大王',
    lord_machi: 'ちょうちん大王', lord_kumo: 'かみなり大王', lord_hoshi: 'モクモク大王',
    stun: 'いまだ！', jikkuri: 'じっくり ねらえ',
    todome: 'とどめの いちげき！',
    dawn: 'よあけだ！',
    // ---- にげ武将
    nigeName: function (base) { return base + '丸'; },
    nigeFled: function (name) { return name + 'が にげた！'; },
    nigePeek: function (name) { return name + 'が みていた。また くる！'; },   // 正解したけれど ゆっくりだった式（にげたとは言わない）
    nigeAlly: function (name) { return 'にげた ' + name + 'を つれてきた！'; },      // じっくりの問題が、にげた相手だったとき
    prevMs: function (s) { return 'まえは ' + s; }, fixed: 'こんどは せいかい！', shrink: function (a, b) { return a + ' → ' + b + 'びょう！'; },
    nigeIn: 'にげぶしょう あらわる！', nigeBack: 'もどってきた！',
    nigeAgain: 'また にげた！',
    nigeFlag: ['', 'どうの はた！', 'ぎんの はた！', 'きんの はた！'],
    nigeNext: ['', 'つぎの かっせんで また くる', 'あした また くる', '3日ごに また くる', '7日ごに また くる', '16日ごに さいごの しょうぶ'],
    nigeLast: ['', 'つぎの かっせんで さいごの しょうぶ', 'あした さいごの しょうぶ', '3日ごに さいごの しょうぶ', '7日ごに さいごの しょうぶ', '16日ごに さいごの しょうぶ'],   // つぎに かてば なかま
    nakama: 'まいった！', nakamaSub: 'なかまに なった！',
    // ---- 打ち方の案内・助け
    unreduced: function (f) { return f + ' を やくぶん！'; },
    order: '左の すうじから！',                     // ゆびならし（launcher/text.js の warmOrder）と同じ言い方
    retype: 'わくを おすと けせるよ',
    form: '下の数 →「分の」→ 上の数',
    formDec: '分数で：下の数 →「分の」→ 上の数',
    reveal: 'みて おぼえよう',
    omamori: 'おまもりが まもった！', omamoriBack: 'おまもり ふっかつ！',
    ikioi: 'いきおい', ikioiUp: 'いきおい アップ！',
    oshikura: 'おしくらまんじゅう！',
    kuzure: 'そうくずれ！',
    rally: 'たてなおし！',
    front: 'ぜんせん',
    hudToBest: 'ベストまで あと', hudBest: 'じこベスト こうしん中！', hudToCrown: 'おうかんまで あと', hudCrown: 'おうかん ゲット！',
    // ---- おうかん（★3つの上。さいきん3回の自分を こえたら）・おだい（2しゅうめ から）
    crown: 'おうかん', crownFrom: function (n) { return n + 'こ こえたら おうかん'; },
    crownN: function (n, all) { return 'おうかん ' + n + ' / ' + all; }, kuniGold: function (kuni) { return kuni + 'が 金の 国に なった！'; },
    goldNext: function (kuni) { return kuni + 'を 金の 国に'; }, goldLeft: function (n) { return 'おうかん あと' + n + 'つ'; }, goldAll: 'ぜんぶ 金の 国！',
    odai: 'おだい', odaiNow: function (n) { return 'いま ' + n; },
    odai_rush: function (n) { return 'りゅうせいで ' + n + 'もん'; }, odai_combo: function (n) { return n + 'れんぞく せいかい'; }, odai_kami: function (n) { return 'しんそく ' + n + 'れんぞく'; },
    odai_kuzure: function (n) { return 'そうくずれ ' + n + '回'; }, odai_miss: function (n) { return 'まちがい ' + n + 'つ まで'; }, odai_duel: function () { return 'いっきうちを ノーミスで'; },
    odai_quick: function (s) { return '九九・たし算 1もん ' + s + 'びょう'; },
    resOdai: function (t) { return 'おだい たっせい！　' + t; },
    // ---- 2しゅうめ から
    lapN: function (n) { return n + 'しゅうめ'; }, season_haru: 'さくらの きせつ', season_aki: 'もみじの きせつ', season_fuyu: '雪の きせつ', season_natsu: 'ほたるの きせつ',
    seasonOf_haru: 'さくらの ', seasonOf_aki: 'もみじの ', seasonOf_fuyu: 'こなゆきの ', seasonOf_natsu: 'ほたるの ',
    fin_haru: 'まんかいだ！', fin_aki: 'こがねの 空だ！', fin_fuyu: '雪ばれだ！', fin_natsu: '夏の あさだ！',
    lapAll: 'ぜんぶの 国を とりかえした！', lapAllSub: function (stars, crowns) { return '★ ' + stars + '　　おうかん ' + crowns; },
    lapCome: '…と 思ったら！', lapSub: '大王たちが つよくなって もどってきた！', lapGo: 'うけて たつ！',
    lapSee: function (n) { return n + 'しゅうめを 見る'; },
    // ---- 結果。いちばん大きいこと1つ（head）は「小さい字」と「大きい字」の2段：hd_◯◯ ＝ [小, 大]
    resPer: '九九・たし算 1もん', resAcc: 'せいかい', resAccV: function (ok, n) { return ok + ' / ' + n + 'もん'; },   // 小2は % を習っていない
    resFrom: function (a, b) { return a + ' → ' + b + 'びょう'; }, resQ: function (n) { return n + 'もん'; },
    resPerfect: 'ぜんもん せいかい！',
    hd_all: ['ぜんぶの 国に', 'ほしが もどった！'], hd_took: function (kuni) { return [kuni + 'の 国を', 'とった！']; },
    hd_best: ['', 'じこベスト！'], hd_crown: ['', 'おうかん ゲット！'], hd_nakama: function (name) { return [name + 'が', 'なかまに なった！']; },
    hd_gold: function (kuni) { return [kuni + 'が', '金の 国に！']; }, hd_odai: function (t) { return [t, 'おだい たっせい！']; }, hd_flag: function (name, flag) { return [name + 'の', ['', 'どうの はた！', 'ぎんの はた！', 'きんの はた！'][flag]]; },
    hd_unlock: function (name) { return [name + 'が', 'ひらいた！']; }, hd_perfect: ['', 'ぜんもん せいかい！'],
    hd_quick: function (a, b) { return ['九九・たし算 1もん', a + ' → ' + b + 'びょう！']; }, hd_shrink: function (q, a, b) { return [q, a + ' → ' + b + 'びょう！']; }, hd_fixed: function (q) { return [q, 'こんどは せいかい！']; },
    hd_first: ['', 'はじめての きろく！'], hd_streak: function (n) { return [n + 'もん つづけて', 'せいかい！']; }, hd_ok: function (n) { return [n + 'もん', 'せいかい！']; },
    near_best: function (n) { return ['じこベストまで', 'あと ' + n + 'こ']; }, near_crown: function (n) { return ['おうかんまで', 'あと ' + n + 'こ']; },
    near_starS: function (n, to) { return ['ほし' + to + 'つまで', 'あと しんそく ' + n + '回']; }, near_starOk: function (n, to) { return ['ほし' + to + 'つまで', 'あと せいかい ' + n + 'もん']; },
    near_kuni: function () { return ['つぎの しろで', '国とり！']; },
    // 下の1行
    hudBestSub: 'じこベストも こうしん！',
    resQuick: function (a, b) { return '九九・たし算 1もん　' + a + ' → ' + b + 'びょう！'; }, resShrink: function (name, a, b) { return name + '　' + a + ' → ' + b + 'びょう！'; },     // まえに つまずいた同じ式
    resFixed: function (name) { return name + '　こんどは せいかい！'; }, resGrow: function (name, a, b) { return name + '　' + a + ' → ' + b + 'びょう'; },
    resFlag: function (name, flag) { return name + 'の はたが ' + ['', 'どう', 'ぎん', 'きん'][flag] + 'に なった！'; },
    resNigeWon: function (n) { return 'にげぶしょう ' + n + '人 たおした！'; }, resNakama: function (n) { return 'なかまが ' + n + '人 ふえた！'; },
    nearFriend: function (name) { return name + '　あと1回 かてば なかま'; },
    retry: 'もう1回！', chase: 'おいかける！', next: 'つぎへ！', again: 'おなじ かっせん', toMap: 'ちずへ', toMapBig: 'ちずを みる！',
    nextTo: function (name) { return 'つぎは ' + name; }, chaseTo: function (n, name) { return n + '人 にげた！ つぎは ' + name; }, sameTo: function (name) { return name; },
    pause: 'ひとやすみ', resume: 'つづける', quit: 'ちずへ もどる',
    brought: function (n) { return 'ほし ' + n + 'こ もってかえった！'; },       // 合戦を途中でやめたとき
    bossName: function (short, title) { return short + ' ' + title; },
    titles: { g2_basic: 'しょうぐん', g2_kuku: 'たいしょう', g2_2d: 'ぶぎょう', g2_blank: 'かめん', g2_ahead: 'ぐんし', other: 'しょうぐん' },
    groups: { g2_basic: 'たしひき', g2_kuku: '九九', g2_2d: '2けた', g2_blank: 'あなあき', g2_ahead: 'さきどり', any: '計算' },   // 計算の仲間の名前（一騎打ちの問題が2つのスキルにまたがるとき。any＝仲間もまたがる）
    // ---- 国とり地図（8つの国 × 一のとりで・二のとりで・しろ）
    kuni_kusa: 'くさはら', kuni_take: 'たけばやし', kuni_yuki: 'ゆきやま', kuni_umi: 'ゆうなぎの うみ', kuni_kazan: 'かざん',
    kuni_machi: 'じょうかまち', kuni_kumo: 'くもの うえ', kuni_hoshi: 'ほしの みやこ',
    stageKind: ['一の とりで', '二の とりで', 'しろ'],
    stageName: function (kuni, kind) { return kuni + '・' + kind; },
    mapTitle: 'ほしぞらの 国', kuniCount: function (n, all) { return 'とった 国 ' + n + ' / ' + all; },
    go: 'しゅつじん！', back: 'もどる',
    hereNext: 'つぎは ここ！', tookToday: 'きょう とった！', tookYest: 'きのう とった！',
    kuniLocked: 'まえの 国を とると ひらくよ', stageLocked: 'まえの かっせんに かつと ひらくよ',
    took: function (kuni) { return kuni + 'の 国を とった！'; }, tookAll: 'ぜんぶの 国に ほしが もどった！',
    // ---- きのうの続き・きょうやること
    contToday: 'さっきの つづき', contYest: 'きのうの つづき', contAgo: function (n) { return n + '日まえの つづき'; }, contLong: 'まえの つづき',
    contNext: function (name) { return 'つぎは ' + name; },
    dueToday: function (n) { return 'にげぶしょう ' + (n > 6 ? '6人 いじょう' : n + '人') + ' くる'; },
    daily: 'きょう', dailyDone: 'きょうのぶんは ばっちり！', dailyMore: 'ばっちり！',
    startCont: 'タップして つづきへ',
    // ---- レベルと解放（見た目と手ざわりだけ）
    lv: function (n) { return 'レベル ' + n; }, lvUp: function (n) { return 'レベル ' + n + 'に なった！'; },
    unlockNext: 'つぎは', unlockLeft: function (n) { return 'あと ' + n + 'かっせん'; }, unlockSoon: 'つぎで！',
    unlocked: function (name) { return '「' + name + '」が ひらいた！'; }, unlockedSub: 'てに いれた！',
    wearKind: { w: 'ぶき', s: 'マフラー', h: 'かぶとかざり', t: 'わざの ひかり' },
    wear_w_fude: '大ふで', wear_w_yari: 'ほしの やり', wear_w_uchiwa: '大うちわ',
    wearHint_w_fude: 'よこなぎ', wearHint_w_yari: 'つきぬけ', wearHint_w_uchiwa: 'たつまき',
    wear_s_base: 'いつもの 色', wear_s_akane: 'あかね色', wear_s_wakaba: 'わかば色', wear_s_sora: 'そら色', wear_s_momo: 'もも色', wear_s_fuji: 'ふじ色', wear_s_kohaku: 'こはく色',
    wear_h_sakura: 'さくら', wear_h_momiji: 'もみじ', wear_h_yuki: '雪のはな', wear_t_yuuyake: '夕やけ色', wear_t_wakakusa: 'わかくさ色',
    wear_h_none: 'なし', wear_h_mikazuki: 'みかづき', wear_h_hoshi: 'ほし', wear_h_tsuno: 'つの', wear_h_kanmuri: 'かんむり',
    wear_t_base: 'いつもの 色', wear_t_kin: 'こがね色', wear_t_sakura: 'さくら色', wear_t_honoo: 'みず色', wear_t_gin: 'ぎん色',
    wearLong: { w: function (n) { return n; }, s: function (n) { return n + 'の マフラー'; }, h: function (n) { return n + 'の かざり'; }, t: function (n) { return n + 'の ひかり'; } },
    dress: 'きがえ', dressTitle: 'きがえ', flags: 'はたちょう', isNew: 'あたらしい', lockLv: function (n) { return 'レベル' + n; }, wearing: 'つけている',
    // ---- 本陣・旗ちょう
    nakamaN: function (n) { return 'なかま ' + n + '人'; }, nigeN: function (n) { return 'にげぶしょう ' + n + '人'; }, nin: function (n) { return n + '人'; },
    secSkill: 'わざの はた', secNige: 'にげぶしょう', secNakama: 'なかま', secRec: 'きろく',
    flagName: ['まだ', 'どう', 'ぎん', 'きん'],
    flagLegend: 'せいかく → どう　　はやい → ぎん　　とても はやい → きん', flagKept: '…まえに とった はた', nigeWonN: function (n) { return 'たおした にげぶしょう ' + n + '人'; }, nigeNow: function (n) { return 'いま にげている ' + n + '人'; }, review: 'おさらい中',
    nigeLeft: function (n) { return 'あと' + n + '回 かてば なかま'; },
    nigeEmpty: 'いまは いない', nakamaEmpty: 'まだ いない。にげぶしょうに かちつづけよう',
    recRush: 'りゅうせいタイム さいこう', recIkioi: 'さいだい いきおい', recBattles: 'かっせん', recStars: 'かえした ほし ぜんぶで', recKuni: 'とった 国', recStar3: 'あつめた ★', recCrown: 'おうかん', recOdai: 'おだい たっせい',
    times: function (n) { return n + '回'; }, ko: function (n) { return n + 'こ'; }, dan: function (n) { return n + 'だん'; },
  };

  var BIG = {
    start: 'タップして スタート',
    sub: 'モクモクから星を取り返せ！', whose: function (name) { return name + 'の ほしがえし'; },
    rankS: '神速！', rankA: '速い！', rankA2: 'やった！', rankA3: 'お見事！', rankB: 'ナイス！', rankB2: 'よし！', rankB3: '正解！',
    runS: function (n) { return '神速 ×' + n + '！'; },
    runS3: function (n) { return n + '連続 神速！'; },
    runS5: function (n) { return '止まらない！ ×' + n; },
    runS7: function (n) { return '神業！ ×' + n; },
    runS10: function (n) { return '電光石火！ ×' + n; },
    runS15: function (n) { return '無敵！ ×' + n; },
    runS20: function (n) { return '伝説！ ×' + n; },
    runA: function (n) { return '速い ×' + n + '！'; },
    sec: function (s) { return s + '秒'; },
    battleGo: 'いざ、出陣！', goSub: '星を取り返せ',
    bossIn: function (name) { return name; }, bossInSub: '一騎打ち！',
    bossDown: '討ち取ったり！',
    tame: '全力の一撃！',
    rushStart: '流星タイム！', rushSub: '連打で なぎ払え',
    rushEnd: function (n, s) { return s + '秒で ' + n + '問！'; },
    rushEndFew: '流星 おわり！',
    rushBest: '最高記録！', rushLast: 'ラスト1発！',
    meleeNext: '大乱戦！ 押し返せ！',
    pushBack: '押し返した！',
    genSub: '総大将 見参！', fortSub: '砦の大将だ！',
    genSub_hayauchi: '早打ちで崩せ！', genSub_katai: 'よろいが固いぞ！', genSub_futago: '技が代わる代わる！', genSub_moukou: '5連撃だ！',
    genSub_shinobi: '苦手を連れてきた！', genSub_hayauchi2: '6連発の早打ち！', genSub_zenbu: '全部の技で勝負！',
    fortBoss: 'モクモク隊長', fortBoss2: 'モクモク番長',
    lord_kusa: '草原大王', lord_take: '竹やぶ大王', lord_yuki: '雪だるま大王', lord_umi: 'うずしお大王', lord_kazan: '噴火大王',
    lord_machi: 'ちょうちん大王', lord_kumo: 'かみなり大王', lord_hoshi: 'モクモク大王',
    stun: '今だ！', jikkuri: 'じっくり狙え',
    todome: 'とどめの一撃！',
    dawn: '夜明け！',
    nigeName: function (base) { return base + '丸'; },
    nigeFled: function (name) { return name + 'が逃げた！'; },
    nigePeek: function (name) { return name + 'が見ていた。また来る！'; },
    nigeAlly: function (name) { return '逃げた' + name + 'を連れてきた！'; },
    prevMs: function (s) { return '前は ' + s; }, fixed: '今度は正解！', shrink: function (a, b) { return a + ' → ' + b + '秒！'; },
    nigeIn: '逃げ武将 あらわる！', nigeBack: '戻ってきた！',
    nigeAgain: 'また逃げた！',
    nigeFlag: ['', '銅の旗！', '銀の旗！', '金の旗！'],
    nigeNext: ['', '次の合戦でまた来る', '明日また来る', '3日後にまた来る', '7日後にまた来る', '16日後に最後の勝負'],
    nigeLast: ['', '次の合戦で最後の勝負', '明日 最後の勝負', '3日後に最後の勝負', '7日後に最後の勝負', '16日後に最後の勝負'],   // 次に勝てば仲間
    nakama: 'まいった！', nakamaSub: '仲間になった！',
    unreduced: function (f) { return f + ' を 約分！'; },
    order: '左の位から！',
    retype: '枠を押すと消せるよ',
    form: '下の数 →「分の」→ 上の数',
    formDec: '分数で：下の数 →「分の」→ 上の数',
    reveal: '見て覚えよう',
    omamori: 'お守りが身代わり！', omamoriBack: 'お守り 復活！',
    ikioi: '勢い', ikioiUp: '勢い アップ！',
    oshikura: 'おしくらまんじゅう！',
    kuzure: '総くずれ！',
    rally: '立て直し！',
    front: '前線',
    hudToBest: 'ベストまで あと', hudBest: '自己ベスト 更新中！', hudToCrown: '王冠まで あと', hudCrown: '王冠 ゲット！',
    crown: '王冠', crownFrom: function (n) { return n + 'をこえたら王冠'; },
    crownN: function (n, all) { return '王冠 ' + n + ' / ' + all; }, kuniGold: function (kuni) { return kuni + 'が金の国になった！'; },
    goldNext: function (kuni) { return kuni + 'を金の国に'; }, goldLeft: function (n) { return '王冠 あと' + n + 'つ'; }, goldAll: 'すべて金の国！',
    odai: 'お題', odaiNow: function (n) { return '今 ' + n; },
    odai_rush: function (n) { return '流星タイムで ' + n + '問'; }, odai_combo: function (n) { return n + '連続 正解'; }, odai_kami: function (n) { return '神速 ' + n + '連続'; },
    odai_kuzure: function (n) { return '総くずれ ' + n + '回'; }, odai_miss: function (n) { return 'ミス ' + n + '回まで'; }, odai_duel: function () { return '一騎打ちをノーミスで'; },
    odai_quick: function (s) { return '九九・わり算 1問 ' + s + '秒'; },
    resOdai: function (t) { return 'お題 達成！　' + t; },
    lapN: function (n) { return n + '周目'; }, season_haru: '桜の季節', season_aki: 'もみじの季節', season_fuyu: '雪の季節', season_natsu: 'ほたるの季節',
    seasonOf_haru: '桜の', seasonOf_aki: 'もみじの', seasonOf_fuyu: 'こな雪の', seasonOf_natsu: 'ほたるの',
    fin_haru: '満開だ！', fin_aki: '黄金の空だ！', fin_fuyu: '雪晴れだ！', fin_natsu: '夏の朝だ！',
    lapAll: 'すべての国を取り返した！', lapAllSub: function (stars, crowns) { return '★ ' + stars + '　　王冠 ' + crowns; },
    lapCome: '…と思ったら！', lapSub: '大王たちが強くなって戻ってきた！', lapGo: '受けて立つ！',
    lapSee: function (n) { return n + '周目を見る'; },
    resPer: '九九・わり算 1問', resAcc: '正答率', resAccV: function (ok, n) { return (n ? Math.round(ok / n * 100) : 0) + '%'; },
    resFrom: function (a, b) { return a + ' → ' + b + '秒'; }, resQ: function (n) { return n + '問'; },
    resPerfect: '全問正解！',
    hd_all: ['すべての国に', '星が戻った！'], hd_took: function (kuni) { return [kuni + 'の国を', '取った！']; },
    hd_best: ['', '自己ベスト！'], hd_crown: ['', '王冠 獲得！'], hd_nakama: function (name) { return [name + 'が', '仲間になった！']; },
    hd_gold: function (kuni) { return [kuni + 'が', '金の国に！']; }, hd_odai: function (t) { return [t, 'お題 達成！']; }, hd_flag: function (name, flag) { return [name + 'の', ['', '銅の旗！', '銀の旗！', '金の旗！'][flag]]; },
    hd_unlock: function (name) { return [name + 'が', '開いた！']; }, hd_perfect: ['', '全問正解！'],
    hd_quick: function (a, b) { return ['九九・わり算 1問', a + ' → ' + b + '秒！']; }, hd_shrink: function (q, a, b) { return [q, a + ' → ' + b + '秒！']; }, hd_fixed: function (q) { return [q, '今度は正解！']; },
    hd_first: ['', '初記録！'], hd_streak: function (n) { return ['続けて', n + '問 正解！']; }, hd_ok: function (n) { return ['', n + '問 正解！']; },
    near_best: function (n) { return ['自己ベストまで', 'あと ' + n]; }, near_crown: function (n) { return ['王冠まで', 'あと ' + n]; },
    near_starS: function (n, to) { return ['星' + to + 'つまで', 'あと 神速 ' + n + '回']; }, near_starOk: function (n, to) { return ['星' + to + 'つまで', 'あと 正解 ' + n + '問']; },
    near_kuni: function () { return ['次の城で', '国取り！']; },
    hudBestSub: '自己ベストも更新！',
    resQuick: function (a, b) { return '九九・わり算 1問　' + a + ' → ' + b + '秒！'; }, resShrink: function (name, a, b) { return name + '　' + a + ' → ' + b + '秒！'; },
    resFixed: function (name) { return name + '　今度は正解！'; }, resGrow: function (name, a, b) { return name + '　' + a + ' → ' + b + '秒'; },
    resFlag: function (name, flag) { return name + 'の旗が ' + ['', '銅', '銀', '金'][flag] + 'になった！'; },
    resNigeWon: function (n) { return '逃げ武将 ' + n + '人 撃破！'; }, resNakama: function (n) { return '仲間が ' + n + '人 増えた！'; },
    nearFriend: function (name) { return name + '　あと1回 勝てば仲間'; },
    retry: 'もう1回！', chase: '追いかける！', next: '次へ！', again: '同じ合戦', toMap: '地図へ', toMapBig: '地図を見る！',
    nextTo: function (name) { return '次は ' + name; }, chaseTo: function (n, name) { return n + '人 逃げた！ 次は ' + name; }, sameTo: function (name) { return name; },
    pause: '一時停止', resume: '続ける', quit: '地図へ戻る',
    brought: function (n) { return '星 ' + n + '個を 持ち帰った！'; },
    bossName: function (short, title) { return short + title; },
    titles: { g5_base: '大将', g5_int: '将軍', g5_dec: '軍師', g5_frac: '奉行', g5_juken: '仮面', other: '将軍' },
    groups: { g5_base: '基本計算', g5_int: '整数', g5_dec: '小数', g5_frac: '分数', g5_juken: '工夫', any: '計算' },   // 計算の仲間の名前（一騎打ちの問題が2つのスキルにまたがるとき。any＝仲間もまたがる）
    kuni_kusa: '草原', kuni_take: '竹林', kuni_yuki: '雪山', kuni_umi: '夕なぎの海', kuni_kazan: '火山',
    kuni_machi: '城下町', kuni_kumo: '雲の上', kuni_hoshi: '星の都',
    stageKind: ['一の砦', '二の砦', '城'],
    stageName: function (kuni, kind) { return kuni + '・' + kind; },
    mapTitle: '星空の国', kuniCount: function (n, all) { return '取った国 ' + n + ' / ' + all; },
    go: '出陣！', back: '戻る',
    hereNext: '次はここ！', tookToday: '今日 取った！', tookYest: '昨日 取った！',
    kuniLocked: '前の国を取ると開く', stageLocked: '前の合戦に勝つと開く',
    took: function (kuni) { return kuni + 'の国を取った！'; }, tookAll: 'すべての国に星が戻った！',
    contToday: 'さっきの続き', contYest: '昨日の続き', contAgo: function (n) { return n + '日前の続き'; }, contLong: '前回の続き',
    contNext: function (name) { return '次は ' + name; },
    dueToday: function (n) { return '逃げ武将 ' + (n > 6 ? '6人以上' : n + '人') + ' 来る'; },
    daily: '今日', dailyDone: '今日の分は ばっちり！', dailyMore: 'ばっちり！',
    startCont: 'タップして 続きへ',
    lv: function (n) { return 'レベル ' + n; }, lvUp: function (n) { return 'レベル ' + n + ' になった！'; },
    unlockNext: '次は', unlockLeft: function (n) { return 'あと ' + n + '合戦'; }, unlockSoon: '次で！',
    unlocked: function (name) { return '「' + name + '」が開いた！'; }, unlockedSub: '手に入れた！',
    wearKind: { w: '武器', s: 'マフラー', h: 'かぶと飾り', t: '技の光' },
    wear_w_fude: '大筆', wear_w_yari: '星のやり', wear_w_uchiwa: '大うちわ',
    wearHint_w_fude: '横なぎ', wearHint_w_yari: '突きぬけ', wearHint_w_uchiwa: '竜巻',
    wear_s_base: 'いつもの色', wear_s_akane: 'あかね色', wear_s_wakaba: '若葉色', wear_s_sora: '空色', wear_s_momo: '桃色', wear_s_fuji: 'ふじ色', wear_s_kohaku: 'こはく色',
    wear_h_sakura: '桜', wear_h_momiji: 'もみじ', wear_h_yuki: '雪の花', wear_t_yuuyake: '夕焼け色', wear_t_wakakusa: '若草色',
    wear_h_none: 'なし', wear_h_mikazuki: '三日月', wear_h_hoshi: '星', wear_h_tsuno: '角', wear_h_kanmuri: '冠',
    wear_t_base: 'いつもの色', wear_t_kin: '黄金色', wear_t_sakura: '桜色', wear_t_honoo: '水色', wear_t_gin: '銀色',
    wearLong: { w: function (n) { return n; }, s: function (n) { return n + 'のマフラー'; }, h: function (n) { return n + 'の飾り'; }, t: function (n) { return n + 'の光'; } },
    dress: '着がえ', dressTitle: '着がえ', flags: '旗帳', isNew: '新しい', lockLv: function (n) { return 'レベル' + n; }, wearing: '装備中',
    nakamaN: function (n) { return '仲間 ' + n + '人'; }, nigeN: function (n) { return '逃げ武将 ' + n + '人'; }, nin: function (n) { return n + '人'; },
    secSkill: '技の旗', secNige: '逃げ武将', secNakama: '仲間', secRec: '記録',
    flagName: ['まだ', '銅', '銀', '金'],
    flagLegend: '正確 → 銅　　速い → 銀　　とても速い → 金', flagKept: '…前に取った旗', nigeWonN: function (n) { return '撃破した逃げ武将 ' + n + '人'; }, nigeNow: function (n) { return '今 逃げている ' + n + '人'; }, review: 'おさらい中',
    nigeLeft: function (n) { return 'あと' + n + '回 勝てば仲間'; },
    nigeEmpty: '今はいない', nakamaEmpty: 'まだいない。逃げ武将に勝ち続けよう',
    recRush: '流星タイム 最高', recIkioi: '最大の勢い', recBattles: '合戦', recStars: '返した星の合計', recKuni: '取った国', recStar3: '集めた ★', recCrown: '王冠', recOdai: '達成したお題',
    times: function (n) { return n + '回'; }, ko: function (n) { return String(n); }, dan: function (n) { return n + '段'; },
  };

  var dict = KID;

  ZB.Text = {
    kid: true,
    use: function (grade) {
      ZB.Text.kid = !(grade >= 4);
      dict = ZB.Text.kid ? KID : BIG;
    },
    // 武将の名前：スキルの短い名前＋称号。mix = 一騎打ちが2つのスキルにまたがるとき 'group'（同じ仲間。仲間の名前＋称号）／'any'（仲間もまたがる。「計算」＋称号）
    bossName: function (skill, mix) {
      var short = skill ? (mix && dict.groups[mix === 'any' ? 'any' : skill.group]) || skill.short || skill.name || '' : '';
      var title = dict.titles[skill && skill.group] || dict.titles.other;
      return dict.bossName(short, title);
    },
    // ステージの名前（「くさはら・一の とりで」）。st = ステージ（stages.js）か、その id
    stageName: function (st) {
      if (typeof st === 'string') st = ZB.Stages.get(st);
      return st ? dict.stageName(dict['kuni_' + st.kuni] || '', dict.stageKind[st.n - 1] || '') : '';
    },
    kuniName: function (id) { return dict['kuni_' + id] || ''; },
    // 総大将の名前：城は国ごとの大王、一のとりでは隊長、二のとりでは番長
    // 2しゅうめ からは、季節の名前が付く（「さくらの くさはら大王」）
    genName: function (st) { return ((st && st.season && dict['seasonOf_' + st.season]) || '') + ((st && st.kind === 'shiro' && dict['lord_' + st.kuni]) || (st && st.n === 2 ? dict.fortBoss2 : dict.fortBoss)); },
    // おだいの文（「りゅうせいで 6もん」）。o = { k, n }（meta.js の odaiLine）
    odai: function (o) { return o ? ZB.T('odai_' + o.k, o.k === 'quick' ? (o.n / 1000).toFixed(1) : o.n) : ''; },
    // 解放の名前（きがえの画面：「あかね色」）と、種類が分かる長い名前（知らせ：「あかね色の マフラー」）
    wearName: function (k, id) { return dict['wear_' + k + '_' + id] || ''; },
    wearLong: function (k, id) { var n = dict['wear_' + k + '_' + id] || ''; return dict.wearLong[k] ? dict.wearLong[k](n) : n; },
    // にげ武将の名前：覚える型は式そのもの（「7×8丸」）、手順型はスキルの名前（「くり下がり丸」）
    nigeName: function (p, skill) {
      var base = p && p.recall ? String(p.text || p.key || '').replace(/\s+/g, '') : (skill && (skill.short || skill.name)) || '';
      if (base.length > 9) base = (skill && (skill.short || skill.name)) || base.slice(0, 9);
      return dict.nigeName(base);
    },
  };

  ZB.T = function (key) {
    var v = dict[key];
    if (typeof v === 'function') return v.apply(null, Array.prototype.slice.call(arguments, 1));
    return v == null ? '' : v;
  };
  // 配列になっている文言の i 番目
  ZB.Ti = function (key, i) { var v = dict[key]; return (v && v[i]) || ''; };

  // 秒の表示（0.1秒まで）
  ZB.sec = function (ms) { return ZB.T('sec', (Math.max(0, ms) / 1000).toFixed(1)); };
})();
