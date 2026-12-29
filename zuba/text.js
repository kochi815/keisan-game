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
    // ---- スタンプ：出題エンジンの word（docs/spec-final.md 3章）だけで決める。w_ok0〜3 は ふつうの正解の言いかえ
    w_best: 'じぶんさいこう！', w_swift: 'しんそく！', w_fast: 'いつもより はやい！', w_again: 'こんどは せいかい！', w_kin: 'にた もんだいが できた！', w_fixed: 'じぶんで なおした！', w_hint: 'ヒントで とけた！', w_deep: 'よく かんがえた！',
    w_kiwa: 'かみわざ！', w_copy: 'つぎは じぶんで！', mornWhen: ['さっきの', 'きのうの', 'まえの'], mornKin: ' にた もんだい！',
    w_ok0: 'ナイス！', w_ok1: 'せいかい！', w_ok2: 'よし！', w_ok3: 'そのちょうし！',
    run: function (n) { return n + 'れんぞく！'; },
    sec: function (s) { return s + 'びょう'; },
    // ---- 幕
    battleGo: 'いくぞー！', goSub: 'ほしを とりかえせ',
    vanIn: '大ぐんが きた！', meleeIn: 'どっさり きたー！', ambush: 'まちぶせだ！', wake: 'みんな おきた！',
    // 国の決まり（その国の はじめの2回だけ、合戦のはじめに1行）
    rule_kusa: '切った ところに 花が さく！', rule_take: '竹を 切って すすめ！', rule_yuki: '雪玉を ころがせ！', rule_umi: 'ふねを しずめろ！',
    rule_kazan: '切ったら 火の山が ドカン！', rule_machi: '大きな たてを われ！', rule_kumo: '雲を 切って おとせ！', rule_hoshi: 'ぜんぶの 国の 力だ！',
    // 今日はちがう
    odd_ran: 'とびいりだ！', oddSub_ran: 'どこかの 大王が とびこんでくる！', odd_kin: '金の モクモク！', oddSub_kin: 'からっぽに すると ほしが 2ばい！', odd_yoru: '夜の 見まわり', oddSub_yoru: 'しーっ！ ねている うちに',
    // はた・大技・必殺技
    charge: 'くるぞ！', oowaza: '大わざが くるぞ！', oowaza2: '2れんぱつだ！', parryGo: 'はねかえせ！', foeStop: 'てき ストップ', waiting: 'まってるよ',
    oowazaSoft: '大わざだ！ まってるよ', chargeSoft: 'くるぞ！ まってるよ', parrySoft: 'とけたら はねかえせる！',
    pick: 'どっちを 切る？', pickSub2: 'おすか、こたえを うってね', pickBig: '大もの！', pickMob: 'むれ', pickGain: 'ほし 2ばい', pickWon: '大ものを たおした！', pickHow: 'どっちか えらんでね',
    lure: 'じり、じり…', cheerSay: ['ファイト！', 'ゆっくりで いいよ', 'いっしょに おすよ！'], held: 'ふみとどまった！', firstHard: 'はじめて とけた！', kinOf: function () { return ''; },
    // のこり1本・さいごの しょうぶ
    pinch: 'あと 1本！', pinchSub: function (n) { return n + 'もん つづけて せいかいで ぎゃくてん！'; }, reverse: 'ぎゃくてん！', flagNone: 'はたが ぜんぶ たおれた！',
    last: 'さいごの しょうぶ！', lastSub: function (n, need) { return n + 'もんで ' + need + 'つ ともせば ふっかつ！'; }, lastWin: 'ふっかつだ！', lastWinSub: 'はたが 1本 もどった！', lastLeft: function (n) { return 'あと ' + n + 'つ！'; },
    closeCall: 'あぶなかった！', lostRun: 'おしろの 門が しまっちゃった！', lostNext: 'つぎこそ！', gateNeed: function (n) { return 'あと ' + n + 'もん せいかいで 門が ひらく！'; }, gateS: function (n) { return 'あと ' + n + 'もん'; }, gateShut: 'しまってる',
    // 本気ど・強い てき
    hotUp: '', heatUp: 'てきが 本気を 出した！', heatSub: function (n) { return ['', 'まちがいが つづくと はたが たおれる！', 'はたを ねらって くるぞ！', 'はたは 2本だけだ！'][n] || ''; }, heatRes: 'つぎは てきが 本気を 出すぞ！',
    strongIn: '強い てきが 来た！', strongSub: function (hp) { return '体力 ' + hp + '！ けずりきれ！'; }, strongWon: '強い てきに かった！', strongLeft: function (n) { return 'あと ' + n + '！ にげられた！'; }, strongTip: 'れんぞく せいかいと ひっさつで 大きく けずれる！',
    strongZero: '体力 0！', strongZeroSub: 'さいごは 大王に とどめだ！', strongZeroS: 'とどめだ！', strongGo: 'ちょうせん！', strongBtn: '強い てきへ', strongCome: 'もっと 強いのが 来た！', strongAgain: 'もう1回 いどむ！',
    strongName: '強い てき', strongGoBig: 'ちょうせん！', strongAgainS: 'もう1回！', strongSay: 'かかってこい！', strongSayAgain: 'また きたな！', strongSayLv: 'もっと 強くなったぞ！', strongHalf: 'やるなあ…！', strongLow: 'ま、まずい…！', strongLv: function (n) { return 'レベル' + n; }, strongHp: function (n) { return '体力 ' + n; }, strongLeftS: function (n) { return 'あと ' + n + '！'; },
    strongNext: function (name, lv) { return name + '　つぎは レベル' + lv; },
    taunt: 'まだまだだな！', tauntStrong: 'また いつでも こい！',
    rivalAgain: '前より 強くなって もどってきた！',
    flagDown: 'はたが たおれた！', ouch: 'おっとっと！', flagLeft: function (n) { return n > 0 ? 'のこり ' + n + '本' : 'まだ たたかえる！'; }, flagUp: 'はたが もどった！',
    flagAll: function (n, e) { return 'はた ' + n + '本 まもった！　+' + e; }, flagKeep: function (n, e) { return 'はた ' + n + '本 まもった！　+' + e; },
    waza: 'ひっさつ', wazaName: { girl: '花ふぶき！', boy: '大なみ！', fox: 'きつね火！', kage: 'かげ分しん！' }, wazaFull: 'パワー まんたん！', wazaPush: '「ひっさつ」を おしてみて', wazaNot: 'せいかいで たまるよ',
    clash: 'おしあいだ！', clashSub: 'じっくりで いいよ',
    gate: 'おしろの 門が あと すこし！', hd_gate: ['おしろの 門が', 'あと すこし！'], hd_lost: ['おしろの 門が', 'しまっちゃった！'], hd_soft: ['ゆっくり いこう', '5もん だけ なおそう'], hd_strong: ['強い てきに', 'かった！'],
    near_strong: function (n) { return ['体力 のこり', 'あと ' + n + '！']; }, hd_strongRate: function (n) { return ['8わり せいかいで かち', 'あと ' + n + 'もん！']; }, hd_strongLost: ['強い てきに', 'にげられた！'], hd_taken: ['なおして', 'おしろを とった！'],
    bossIn: function (name) { return name; }, bossInSub: '1たい1の しょうぶ！',
    bossDown: 'たおしたー！',
    tame: 'ためて ドカーン！',                             // 考えている間に 力がたまった一撃
    rushStart: 'りゅうせいタイム！', rushSub: 'つづけて せいかい！', rushSubN: function (n) { return n + 'もん ぜんぶ おとそう！'; }, rushEndAll: function (n) { return 'りゅうせい ' + n + 'ぱつ めいちゅう！'; },
    rushEnd: function (n, s) { return s + 'びょうで ' + n + 'もん！'; },
    rushEndFew: 'りゅうせい おわり！',
    rushBest: 'さいこうきろく！', rushLast: 'ラスト1ぱつ！',
    meleeNext: 'どっさり くるぞ！', meleeLeft: function (n) { return 'あと ' + n + 'つの むれ！'; }, midBoss: 'むれの ばんちょう', midSub: 'こいつが たいちょうだ！',
    pushBack: 'はねかえした！',                      // 来ていた突撃・大技を、一撃で はねかえした
    genSub: 'ボスが あらわれた！', fortSub: 'おしろを まもる ボスだ！',
    genSub_hayauchi: 'どんどん こたえて くずせ！', genSub_katai: 'よろいが かたいぞ！', genSub_futago: 'わざが かわるぞ！', genSub_moukou: '5れんぱつだ！',
    genSub_shinobi: 'にげモクを つれてきた！', genSub_hayauchi2: '6れんぱつだ！', genSub_zenbu: 'ぜんぶの わざで しょうぶ！',
    fort: { kusa: ['よつば たいちょう', 'くさはら ばんちょう'], take: ['ささのは たいちょう', '竹ばやし ばんちょう'], yuki: ['つらら たいちょう', 'こゆき ばんちょう'], umi: ['はさみ たいちょう', 'うしお ばんちょう'],
      kazan: ['めらめら たいちょう', 'マグマ ばんちょう'], machi: ['おうぎ たいちょう', 'まつり ばんちょう'], kumo: ['つばさ たいちょう', 'あらし ばんちょう'], hoshi: ['ほしくず たいちょう', '夜空 ばんちょう'] },
    lord_kusa: 'くさはら大王', lord_take: 'たけやぶ大王', lord_yuki: 'ゆきだるま大王', lord_umi: 'うずしお大王', lord_kazan: 'ふんか大王',
    lord_machi: 'ちょうちん大王', lord_kumo: 'かみなり大王', lord_hoshi: 'モクモク大王',
    todome: 'とどめの いちげき！',
    dawn: 'よあけだ！',
    // ---- 一騎打ちの8人（国ごとに1人。せりふ＝会った・2回目から・負けた）・にげモク（12人。まちがえた問題を持って にげる いたずらもの）。計算の名前は 小2の画面に出さない
    rival: { r_kusa: 'かぶとの たてまる', r_take: 'ぽんぽこ ぽん太', r_yuki: 'こおりの おひな', r_umi: 'ちょきちょき丸', r_kazan: 'めらめら丸', r_machi: 'はやうち はな', r_kumo: 'ばさばさ てんぐ', r_hoshi: 'みかづき ひめ' },
    rivalSay: {
      first: { r_kusa: 'この たて、われるかな？', r_take: 'どれが 本ものかな？', r_yuki: 'こおらせちゃうわよ', r_umi: 'なみに のって ちょきちょき！', r_kazan: 'もえて きたー！', r_machi: 'はやうち しょうぶよ！', r_kumo: '空から いくぞー！', r_hoshi: 'お月さまは わたしのよ' },
      again: { r_kusa: 'たてを みがいて きたぞ！', r_take: 'こんどは 見やぶれるかな？', r_yuki: 'もっと つめたいわよ', r_umi: 'はさみを といで きたぞ！', r_kazan: 'まえより あついぞ！', r_machi: 'とっくん してきたの！', r_kumo: 'もっと 高く とべるぞ！', r_hoshi: 'こんどは まけないもん' },
      lose: { r_kusa: 'おきられないよー', r_take: 'ばれちゃった！', r_yuki: 'とけちゃう…', r_umi: 'あわわわ…', r_kazan: '火が きえちゃった', r_machi: 'たーまやー！', r_kumo: '目が 回るー', r_hoshi: 'お月さま かえすね' },
    },
    foe: { moku: 'もくすけ', pyon: 'ぴょんきち', tsubo: 'つぼりん', teru: 'てるぼう', onigiri: 'おにぎりまる', donguri: 'どんぐりん', kasa: 'かさのすけ', neko: 'ねこかぶり', daruma: 'だるまっち', nemu: 'ねむりん', hanabi: 'はなびまる', koma: 'くるくるごま' },
    foeLine: { moku: 'ほしを ふろしきに つめこむよ', pyon: 'にげ足なら だれにも まけない', tsubo: 'こまると つぼに かくれる', teru: '雨の日が だいすき', onigiri: 'いつも おなかが すいている', donguri: 'あたまが カチカチ', kasa: '1本足で ぴょん ぴょん', neko: 'いい子の ふりが とくい', daruma: 'ころんでも すぐ おきる', nemu: 'にげながら ねているよ', hanabi: 'おこると パチパチ なる', koma: 'いつも 目が 回っている' },
    bye: 'また くるね！',      // 答えを写した問題の にげモク：からかわない
    nigeAlly: function (name) { return name + 'を つれてきた！'; },      // じっくりの問題が、にげた相手だったとき
    nigeIn: 'にげモクだ！ つかまえろ！', nigeBack: 'もどってきた！',
    nigePal: 'なかまの ちょうせん！', nigeGoal: 'かてば なかま！',                                       // 名札の下の小さな札：この問題に かてば なかまに なる とき
    nigeAgain: 'また くるね！',
    nigeFlag: ['', 'どうの はた！', 'ぎんの はた！', 'きんの はた！'],
    nigeNext: ['', 'つぎの バトルで また くる', 'あした また くる', '3日ごに また くる', '7日ごに また くる', '16日ごに さいごの しょうぶ'],
    nigeLast: ['', 'つぎの バトルで さいごの しょうぶ', 'あした さいごの しょうぶ', '3日ごに さいごの しょうぶ', '7日ごに さいごの しょうぶ', '16日ごに さいごの しょうぶ'],   // つぎに かてば なかま
    nakama: 'まいった！', nakamaSub: 'なかまに なった！', nakamaMore: 'もっと なかよし！',
    helpIn: function (name) { return name + 'が たすけに きた！'; }, helpFlag: function (name) { return name + 'が まもって くれた！'; },
    ikioi: 'パワー', ikioiX: '',
    kuzure: 'ぜんぶ ふっとんだ！',
    hudToBest: 'さいこうまで あと', hudBest: 'さいこう きろく！', hudToCrown: 'かんむりまで あと', hudCrown: 'かんむり ゲット！',
    // ---- おうかん（★3つの上。さいきん3回の自分を こえたら）・おだい（2しゅうめ から）
    crown: 'かんむり', crownFrom: function (n) { return n + 'こ こえたら かんむり'; },
    crownN: function (n, all) { return 'かんむり ' + n + ' / ' + all; }, kuniGold: function (kuni) { return kuni + 'が 金の 国に なった！'; },
    goldNext: function (kuni) { return kuni + 'を 金の 国に'; }, goldLeft: function (n) { return 'かんむり あと' + n + 'つ'; }, goldAll: 'ぜんぶ 金の 国！',
    odai: 'チャレンジ', odaiNow: function (n) { return 'いま ' + n; },
    odai_rush: function (n) { return 'りゅうせいで ' + n + 'もん'; }, odai_combo: function (n) { return n + 'れんぞく せいかい'; }, odai_kaeshi: function (n) { return 'はねかえし ' + n + '回'; },
    odai_kuzure: function (n) { return 'ぜんぶ ふっとばす ' + n + '回'; }, odai_miss: function (n) { return 'まちがい ' + n + 'つ まで'; }, odai_duel: function () { return '1たい1を ノーミスで'; },
    odai_quick: function (s) { return '九九・たし算 1もん ' + s + 'びょう'; },
    resOdai: function (t) { return 'チャレンジ せいこう！　' + t; },
    // ---- 2しゅうめ から
    lapN: function (n) { return n + 'しゅうめ'; }, season_haru: 'さくらの きせつ', season_aki: 'もみじの きせつ', season_fuyu: '雪の きせつ', season_natsu: 'ほたるの きせつ',
    seasonOf_haru: 'さくらの ', seasonOf_aki: 'もみじの ', seasonOf_fuyu: 'こなゆきの ', seasonOf_natsu: 'ほたるの ',
    fin_haru: 'まんかいだ！', fin_aki: 'こがねの 空だ！', fin_fuyu: '雪ばれだ！', fin_natsu: '夏の あさだ！',
    lapAll: 'ぜんぶの 国を とりかえした！', lapAllSub: function (stars, crowns) { return '★ ' + stars + '　　かんむり ' + crowns; },
    lapCome: '…と 思ったら！', lapSub: '大王たちが つよくなって もどってきた！', lapGo: 'まけないぞ！',
    lapSee: function (n) { return n + 'しゅうめを 見る'; },
    // ---- 結果。いちばん大きいこと1つ（head）は「小さい字」と「大きい字」の2段：hd_◯◯ ＝ [小, 大]
    // 正解の中身：1ぱつ 6・なおした 4（0 の ものは 言わない）。d = { first, hint, fixed, copy, n }。小2には「こたえを 見た」は書かない（おうちの人ページにある）
    resAcc: function (d) { return d.first === d.n ? 'ぜんぶ 1ぱつ！' : [].concat(d.first ? ['1ぱつ ' + d.first] : [], d.hint ? ['ヒントで ' + d.hint] : [], d.fixed ? ['じぶんで なおした ' + d.fixed] : []).join('・'); }, resKiwa: function (n) { return 'かみわざ ' + n; },
    // つぎに取れる星。k = つぎの★・m = ★3で ゆるされる まちがいの数・need = ★2まで あと何問 1ぱつが 要ったか
    starMay: function (k, m, need) { return k === 2 ? 'あと ' + need + 'もん 1ぱつで ★2' : m > 0 ? 'まちがい ' + m + 'つまでで ★3' : 'まちがい なしで ★3'; }, recNote: 'なおすと きろくに なる！',
    bestTag: 'しんきろく！', bestPrev: 'まえ', fmt: function (n) { return String(n); }, holdGift: function (n, due) { return n + 'もん なおすと ' + (due ? 'もらえる！' : 'すすむよ'); },
    resQ: function (n) { return n + 'もん'; },
    resPerfect: 'ぜんもん せいかい！',
    hd_all: ['ぜんぶの 国に', 'ほしが もどった！'], hd_took: function (kuni) { return [kuni + 'の 国を', 'とりかえした！']; },
    hd_best: function (n) { return ['まえの さいこうより', '＋' + n + '！']; }, hd_crown: ['', 'かんむり ゲット！'], hd_nakama: function (name, more) { return more ? [name + 'と', 'もっと なかよし！'] : [name + 'が', 'なかまに なった！']; },
    hd_gold: function (kuni) { return [kuni + 'が', '金の 国に！']; }, hd_odai: function (t) { return [t, 'チャレンジ せいこう！']; },
    hd_unlock: function (name) { return [name, 'もらった！']; }, hd_perfect: ['', 'ぜんもん せいかい！'],
    hd_quick: function (a, b) { return ['九九・たし算 1もん', a + ' → ' + b + 'びょう！']; }, hd_shrink: function (q, a, b) { return [q, a + ' → ' + b + 'びょう！']; }, hd_fixed: function (q) { return [q, 'こんどは せいかい！']; }, hd_solved: function (n) { return [n + 'もん', 'なおせた！']; }, hd_castle: function (name) { return [name + 'を', 'とった！']; },
    hd_first: ['', 'はじめての きろく！'], hd_streak: function (n) { return [n + 'もん つづけて', 'せいかい！']; }, hd_ok: function (n) { return [n + 'もん', 'せいかい！']; },
    near_best: function (n) { return ['さいこう きろくまで', 'あと ' + n + '！']; }, near_crown: function (n) { return ['かんむりまで', 'あと ' + n + '！']; },
    near_starOk: function (n, to) { return ['ほし' + to + 'つまで', 'あと せいかい ' + n + 'もん']; },
    near_kuni: function () { return ['つぎの おしろで', '国を とりかえす！']; },
    // 下の1行
    
    resFixed: function (name) { return name + '　こんどは せいかい！'; },
    resNakama: function (n) { return 'なかまが ' + n + '人 ふえた！'; },
    nearFriend: function (name, today) { return name + (today ? '　あした つかまえると なかま' : '　あと1回で なかま'); },      // today ＝ きょうの ぶんは もう つかまえた
    retry: 'もう1回！', aim: 'もう1回 ねらう！', aimCrown: 'かんむりを ねらう！', aimSub: 'もう1回 ここで！', take: 'なおして とる！', takeS: 'なおして たおす！', takeSubS: function (n) { return n + 'もん なおせば かてる！'; }, takeSub: function (n) { return n + 'もん なおせば とれる！'; }, next: 'つぎの おしろへ！', nextS: 'つぎへ', again: 'もう1回', toMap: 'ちずへ', toMapBig: 'ちずを 見る！',
    nextTo: function (name) { return 'つぎは ' + name; },
    pause: 'ひとやすみ', resume: 'つづける', quit: 'ちずへ もどる',
    brought: function (n) { return 'ほし ' + n + 'こ もってかえった！'; },       // 合戦を途中でやめたとき
    // ---- 国とり地図（8つの国 × おしろ3つ）
    kuni_kusa: 'くさはら', kuni_take: '竹ばやし', kuni_yuki: '雪山', kuni_umi: '夕やけの 海', kuni_kazan: '火の山',
    kuni_machi: 'おしろの 町', kuni_kumo: '雲の 上', kuni_hoshi: 'ほしの 町',
    stageKind: ['1の おしろ', '2の おしろ', '大王の おしろ'],
    stageName: function (kuni, kind) { return kuni + '・' + kind; },
    mapTitle: 'ほしぞらの 国', kuniCount: function (n, all) { return '国 ' + n + ' / ' + all; },
    go: 'しゅっぱつ！', back: 'もどる',
    hereNext: 'つぎは ここ！', tookToday: 'きょう とった！', tookYest: 'きのう とった！',
    kuniLocked: 'まえの 国を とると ひらくよ', stageLocked: 'まえの おしろを とると ひらくよ',
    took: function (kuni) { return kuni + 'の 国を とりかえした！'; }, tookAll: 'ぜんぶの 国に ほしが もどった！',
    // ---- きのうの続き・きょうやること
    contToday: 'さっきの つづき', contYest: 'きのうの つづき', contAgo: function (n) { return n + '日まえの つづき'; }, contLong: 'まえの つづき',
    contNext: function (name) { return 'つぎは ' + name; },
    dueToday: function (n) { return 'にげモク ' + (n > 6 ? '6人 いじょう' : n + '人') + ' くる'; },
    daily: 'きょう', dailyDone: 'きょうのぶんは ばっちり！', dailyMore: 'ばっちり！',
    startCont: 'タップして つづきへ',
    // ---- ごほうび（きがえ。見た目と手ざわりだけ）
    comingTitle: 'これから もらえる！', moreBelow: '下にも あるよ', strongFrom: '強い てきに かつと',
    unlockNext: 'つぎは', unlockLeft: function (n) { return 'あと ' + n + '回'; }, unlockSoon: 'つぎで もらえる！',
    unlockedSub: 'もらった！', gotNext: 'つぎへ', gotBack: 'もとに もどす', gotStrong: '強い てきの たからもの！',
    wearKind: { hero: 'だれ', w: 'ぶき', h: 'あたま', c: 'ふく', p: 'ともだち', s: 'マフラー', t: 'わざの 光', o: 'おび', k: 'くつ', r: 'かみの 色' },
    wear_w_fude: '大ふで', wear_w_yari: 'ほしの やり', wear_w_uchiwa: '大うちわ',
    wearHint_w_fude: 'パワーが はやく たまる', wearHint_w_yari: 'ボスに つよい', wearHint_w_uchiwa: '大ぐんに つよい',
    wear_o_none: 'いつもの', wear_o_aka: '赤い おび', wear_o_ao: '空色の おび', wear_o_niji: 'にじの おび', wear_o_kin: '金の おび',
    wear_k_none: 'いつもの', wear_k_aka: '赤い くつ', wear_k_hane: 'はねの くつ', wear_k_hoshi: '星の くつ', wear_k_boots: '黒い ブーツ',
    wear_r_none: 'いつもの', wear_r_kin: '金色', wear_r_momo: 'もも色', wear_r_ao: '青', wear_r_gin: 'ぎん色', wear_r_niji: 'にじ色',
    wear_h_ribbon_ao: '空色の リボン', wear_h_neko_shiro: '白い ねこみみ', wear_h_boushi_aka: '赤い とんがりぼうし',
    wear_c_sakura_ao: '青ざくらの はおり', wear_c_dress_momo: 'もも色 ドレス', wear_c_mant_ao: '青い マント', wear_c_hane_yoru: '夜の はね', wear_c_yoroi_gin: 'ぎんの よろい', wear_c_yoru_asa: '朝やけの はおり',
    wear_s_base: 'いつもの 色', wear_s_akane: 'あかね色', wear_s_wakaba: 'わかば色', wear_s_sora: 'そら色', wear_s_momo: 'もも色', wear_s_fuji: 'ふじ色', wear_s_kohaku: 'こはく色',
    wear_h_none: 'なし', wear_h_ribbon: '大きな リボン', wear_h_neko: 'ねこみみ', wear_h_omen: 'きつねの おめん', wear_h_boushi: '星の ぼうし', wear_h_kabuto: 'きんの かぶと',
    wear_h_mikazuki: 'みかづき', wear_h_hoshi: 'ほし', wear_h_tsuno: 'つの', wear_h_kanmuri: '王さまの かんむり', wear_h_sakura: 'さくら', wear_h_momiji: 'もみじ', wear_h_yuki: '雪の はな', wear_h_oni: 'おにの おめん', wear_h_shinju: 'しんじゅの かざり', wear_h_chouchin: 'ちょうちん ぼうし', wear_h_daiou: '大王の かんむり',
    wear_c_none: 'なし', wear_c_sakura: 'さくらの はおり', wear_c_yoru: 'ほしぞらの はおり', wear_c_dress: 'ほしぞら ドレス', wear_c_mant: '赤い マント', wear_c_hane: '天の はね', wear_c_yoroi: '金の よろい', wear_c_yukihime: '雪ひめの ふく', wear_c_ryu: 'りゅうの よろい',
    wear_p_none: 'なし', wear_p_moku: 'ちびモク', wear_p_neko: 'こねこ', wear_p_tori: 'ことり', wear_p_ryu: 'ちびりゅう', wear_p_hinoko: 'ひのこ', wear_p_panda: 'ちびパンダ', wear_p_raijin: 'かみなりの子',
    wear_t_base: 'いつもの 色', wear_t_kin: 'こがね色', wear_t_sakura: 'さくら色', wear_t_honoo: 'みず色', wear_t_gin: 'ぎん色', wear_t_yuuyake: '夕やけ色', wear_t_wakakusa: 'わかくさ色',
    wearLong: { s: function (n) { return n + 'の マフラー'; }, t: function (n) { return n + 'の わざ'; }, r: function (n) { return n + 'の かみ'; } }, furLong: function (n) { return n + 'の 毛なみ'; }, hoodLong: function (n) { return n + 'の ずきん'; }, kindFur: '毛の 色', kindHood: 'ずきん',
    dress: 'きがえ', dressTitle: 'きがえ', flags: 'モクモク ずかん', isNew: 'あたらしい',
    // ---- つつくと しゃべる
    poke: { hero: ['まかせて！', 'えへへ', 'がんばろう！'], pet: ['♪', '♥', 'わーい'], mob: ['ぷにっ', 'わっ！', 'なにするの'], boss: ['むっ！', 'くすぐったい', 'まだまだ！'], foe: ['わっ、みつかった', 'つかまらないよ', 'きゃー！'], friend: ['やあ！', 'てつだうよ', 'なかまだよ'] },
    // ---- 主人公えらび
    pickWaza: 'ひっさつ', pickTitle: 'だれで たたかう？', pickSub: 'あとで いつでも かえられるよ', heroKind: 'だれで たたかう？', hero: { girl: 'すず', boy: 'ごう', fox: 'コン', kage: 'かげ' },
    // ---- 本陣・図鑑
    nakamaN: function (n) { return 'なかま ' + n + '人'; },
    secFoe: 'にげモク', secRival: '1たい1の あいて', secLord: '大王',
    zukanN: function (n, all) { return n + ' / ' + all; }, unknown: '？？？', zuNot: 'まだ あっていない', zuRun: 'いま にげている', zuWon: function (n) { return n + '回 つかまえた'; }, zuFriend: 'なかま', zuNext: function (n) { return '計算の ★が ' + n + 'つで へんしん！'; }, zuTop: 'さいごの すがただ！', mateUp: function (n) { return n + 'が そだった！'; }, zuMeet: function (n) { return n > 1 ? 'ちがう日に ' + n + '回 つかまえると なかま' : 'あと1回 ちがう日に つかまえると なかま'; },
    recKiwa: 'かみわざ（1かいの さいこう）', recRush: 'りゅうせいタイム さいこう', recBattles: 'バトル', recStars: 'かえした ほし', recCrown: 'かんむり', recOdai: 'チャレンジ せいこう',
    times: function (n) { return n + '回'; }, ko: function (n) { return n + 'こ'; },
  };

  var BIG = {
    start: 'タップして スタート',
    sub: 'モクモクから星を取り返せ！', whose: function (name) { return name + 'の ほしがえし'; },
    w_best: '自己最速！', w_swift: '神速！', w_fast: 'いつもより速い！', w_again: '今度は正解！', w_kin: '同じ型が できた！', w_fixed: '自分で直した！', w_hint: 'ヒントで解けた！', w_deep: 'よく考えた！',
    w_kiwa: '極！', w_copy: '次は 自分で！', mornWhen: ['さっきの', '昨日の', '前の'], mornKin: ' 同じ型！',
    w_ok0: 'ナイス！', w_ok1: '正解！', w_ok2: 'よし！', w_ok3: 'その調子！',
    run: function (n) { return n + '連続！'; },
    sec: function (s) { return s + '秒'; },
    battleGo: 'いざ、出陣！', goSub: '星を取り返せ',
    vanIn: '大群が来た！', meleeIn: '大乱戦！', ambush: '待ちぶせだ！', wake: '目を覚ました！',
    rule_kusa: '切った所に 花が咲く', rule_take: '竹を切って 道を開け！', rule_yuki: '雪玉を転がせ！', rule_umi: '船を沈めろ！',
    rule_kazan: '切ったあとから 大噴火！', rule_machi: '大盾を割れ！', rule_kumo: '雲を切って 落とせ！', rule_hoshi: 'すべての国の力だ！',
    odd_ran: '乱入！', oddSub_ran: 'どこかの大王が 飛びこんでくる！', odd_kin: '金の大群！', oddSub_kin: '空っぽにすると 星が2倍！', odd_yoru: '夜の見回り', oddSub_yoru: 'ねているうちに 切りこめ',
    charge: '来るぞ！', oowaza: '大技が来る！', oowaza2: '二連撃だ！', parryGo: 'はね返せ！', foeStop: '敵 ストップ', waiting: '待ってるよ',
    oowazaSoft: '大技だ！ 待ってるよ', chargeSoft: '来るぞ！ 待ってるよ', parrySoft: '解けたら はね返せる！',
    pick: 'どっちを 切る？', pickSub2: '押すか、答えを打って選べ', pickBig: '大物！', pickMob: '群れ', pickGain: '点 2倍・勢い 2つ', pickWon: '大物を 倒した！', pickHow: 'どちらかを 選ぼう',
    lure: 'じりじり 寄ってきた…', cheerSay: ['ファイト！', 'じっくりで いいよ', 'いっしょに 押すぞ！'], held: '踏みとどまった！', firstHard: '初めて解けた！', kinOf: function (of) { return of + ' と同じ型'; },
    pinch: 'あと1本！', pinchSub: function (n) { return n + '問 続けて正解で 逆転！'; }, reverse: '逆転！', flagNone: '旗が すべて倒れた！',
    last: '最後の勝負！', lastSub: function (n, need) { return n + '問で ' + need + 'つ ともせば 旗が立つ！'; }, lastWin: '復活！', lastWinSub: '旗が1本 戻った！', lastLeft: function (n) { return 'あと ' + n + 'つ！'; },
    closeCall: '危なかった！', lostRun: 'とりでに 逃げこまれた！', lostNext: '次こそ！', gateNeed: function (n) { return 'あと ' + n + '問 正解で 門が開く！'; }, gateS: function (n) { return 'あと ' + n + '問'; }, gateShut: '閉まっている',
    hotUp: '敵も 本気になってきた！', heatUp: '敵が 本気を出した！', heatSub: function (n) { return ['', '一騎打ちは ミス1回で 旗が倒れる！', 'ミス1回で 旗が1本 倒れるぞ！', '旗は2本だけ！ ミス1回で1本だ！'][n] || ''; }, heatRes: '次は 敵が本気を出すぞ！',
    strongIn: '強敵 あらわる！', strongSub: function (hp) { return '体力 ' + hp + '。けずりきれ！'; }, strongWon: '強敵を 倒した！', strongLeft: function (n) { return 'あと ' + n + '！ 逃げられた！'; }, strongTip: '連続正解と 必殺で 大きく削れる！',
    strongZero: '体力 0！', strongZeroSub: 'あとは 大王に とどめだ！', strongZeroS: 'とどめだ！', strongGo: '挑む！', strongBtn: '強敵に挑む', strongCome: 'もっと強いのが 来た！', strongAgain: 'もう1回 挑む！',
    strongName: '強敵', strongGoBig: '強敵に挑む！', strongAgainS: 'もう1回 挑む！', strongSay: 'かかってこい！', strongSayAgain: 'また 来たか！', strongSayLv: '前より 強いぞ！', strongHalf: 'やるな…！', strongLow: 'ま、まずい…！', strongLv: function (n) { return 'レベル' + n; }, strongHp: function (n) { return '体力 ' + n; }, strongLeftS: function (n) { return 'あと ' + n + '！'; },
    strongNext: function (name, lv) { return name + '　次は レベル' + lv; },
    taunt: 'まだまだだな！', tauntStrong: '出直してこい！',
    rivalAgain: '前より強くなって 戻ってきた！',
    flagDown: '旗が倒れた！', ouch: 'くっ、まだだ！', flagLeft: function (n) { return n > 0 ? '残り ' + n + '本' : 'まだ戦える！'; }, flagUp: '旗が戻った！',
    flagAll: function (n, e) { return '旗 ' + n + '本 守りぬいた！　+' + e; }, flagKeep: function (n, e) { return '旗 ' + n + '本 守った！　+' + e; },
    waza: '必殺', wazaName: { girl: '花吹雪！', boy: '大波！', fox: 'きつね火！', kage: '影分身！' }, wazaFull: '勢い 満タン！', wazaPush: '「必殺」を 押してみて', wazaNot: '正解でたまる',
    clash: 'つばぜり合い！', clashSub: 'じっくり押し返せ',
    gate: 'とりでの門が あと少し！', hd_gate: ['とりでの門が', 'あと少し！'], hd_lost: ['とりでに', '逃げこまれた！'], hd_soft: ['ゆっくり いこう', '5問だけ 直そう'], hd_strong: ['強敵を', '倒した！'],
    near_strong: function (n) { return ['強敵の体力 残り', 'あと ' + BIG.fmt(n) + '！']; }, hd_strongRate: function (n) { return ['正解8割で 勝ち', 'あと ' + n + '問！']; }, hd_strongLost: ['強敵に', '逃げられた！'], hd_taken: ['直して', '取った！'],
    bossIn: function (name) { return name; }, bossInSub: '一騎打ち！',
    bossDown: '討ち取ったり！',
    tame: '全力の一撃！',
    rushStart: '流星タイム！', rushSub: '続けて正解して なぎ払え', rushSubN: function (n) { return n + '問 全部 落とせ！ 時計なし'; }, rushEndAll: function (n) { return '流星 ' + n + '発 命中！'; },
    rushEnd: function (n, s) { return s + '秒で ' + n + '問！'; },
    rushEndFew: '流星 おわり！',
    rushBest: '最高記録！', rushLast: 'ラスト1発！',
    meleeNext: '大乱戦！ 押し返せ！', meleeLeft: function (n) { return 'あと ' + n + 'つの群れ！'; }, midBoss: '群れの番長', midSub: 'こいつが 群れの頭だ！',
    pushBack: 'はね返した！',
    genSub: '総大将 見参！', fortSub: 'とりでの大将だ！',
    genSub_hayauchi: '早打ちで崩せ！', genSub_katai: 'よろいが固いぞ！', genSub_futago: '技が代わる代わる！', genSub_moukou: '5連撃だ！',
    genSub_shinobi: '苦手を連れてきた！', genSub_hayauchi2: '6連発の早打ち！', genSub_zenbu: '全部の技で勝負！',
    fort: { kusa: ['よつば隊長', '草原番長'], take: ['笹の葉隊長', '竹林番長'], yuki: ['つらら隊長', '粉雪番長'], umi: ['大ばさみ隊長', '荒波番長'], kazan: ['三つ火隊長', 'マグマ番長'], machi: ['大扇隊長', '祭り番長'], kumo: ['つばさ隊長', '嵐番長'], hoshi: ['星くず隊長', '夜空番長'] },
    lord_kusa: '草原大王', lord_take: '竹やぶ大王', lord_yuki: '雪だるま大王', lord_umi: 'うずしお大王', lord_kazan: '噴火大王',
    lord_machi: 'ちょうちん大王', lord_kumo: 'かみなり大王', lord_hoshi: 'モクモク大王',
    todome: 'とどめの一撃！',
    dawn: '夜明け！',
    rivalSay: {
      first: { r_kusa: 'この盾、割れるか？', r_take: '本物は どれだ？', r_yuki: '氷づけに してあげる', r_umi: '波に のまれるなよ', r_kazan: '燃えてきた！', r_machi: '早撃ち、勝負よ！', r_kumo: '空から 行くぞ！', r_hoshi: '月は わたさない' },
      again: { r_kusa: '盾を みがいてきた！', r_take: '今度は 見やぶれるか？', r_yuki: '前より 冷たいわよ', r_umi: 'はさみを といできた！', r_kazan: '前より 熱いぞ！', r_machi: '特訓してきたんだから', r_kumo: 'もっと高く 飛べるぞ！', r_hoshi: '今度は 負けない' },
      lose: { r_kusa: 'お、起きられん…', r_take: '見やぶられた！', r_yuki: 'とけちゃう…', r_umi: 'あわわわ…', r_kazan: '火が 消えた…', r_machi: 'たーまやー！', r_kumo: '目が 回る…', r_hoshi: '月は 返すわ' },
    },
    rival: { r_kusa: '大盾のガンテツ', r_take: '分身のソウガ', r_yuki: '氷扇のシズク', r_umi: '大波のダイゴ', r_kazan: '炎刀のゴウエン', r_machi: '早撃ちのライカ', r_kumo: '天空のハヤテ', r_hoshi: '星影のツクヨ' },
    foe: { moku: 'もくすけ', pyon: 'ぴょん吉', tsubo: 'つぼりん', teru: 'てる坊', onigiri: 'おにぎり丸', donguri: 'どんぐりん', kasa: 'かさのすけ', neko: 'ねこかぶり', daruma: 'だるまっち', nemu: 'ねむりん', hanabi: '花火丸', koma: 'くるくるごま' },
    foeLine: { moku: '盗んだ星を ふろしきに詰めこむ', pyon: '逃げ足だけは 天下一品', tsubo: '困ると つぼに隠れる', teru: '雨の日が大好き', onigiri: 'いつも腹ペコ', donguri: '頭が固くて 負けずぎらい', kasa: '一本足で どこまでも', neko: 'いい子のふりが得意', daruma: '転んでも すぐ起きる', nemu: '寝ながら逃げる', hanabi: '怒ると 火花が散る', koma: 'いつも目が回っている' },
    bye: 'また来るよ！',
    nigeAlly: function (name) { return '逃げた' + name + 'を連れてきた！'; },
    nigeIn: '逃げ武将 あらわる！', nigeBack: '戻ってきた！',
    nigePal: '仲間の挑戦！', nigeGoal: '勝てば仲間！',
    nigeAgain: 'また来るよ！',
    nigeFlag: ['', '銅の旗！', '銀の旗！', '金の旗！'],
    nigeNext: ['', '次の合戦でまた来る', '明日また来る', '3日後にまた来る', '7日後にまた来る', '16日後に最後の勝負'],
    nigeLast: ['', '次の合戦で最後の勝負', '明日 最後の勝負', '3日後に最後の勝負', '7日後に最後の勝負', '16日後に最後の勝負'],   // 次に勝てば仲間
    nakama: 'まいった！', nakamaSub: '仲間になった！', nakamaMore: 'もっと仲良くなった！',
    helpIn: function (name) { return name + '、助太刀！'; }, helpFlag: function (name) { return name + 'が 守ってくれた！'; },
    ikioi: '勢い', ikioiX: function (m) { return '星 ×' + m.toFixed(1); },
    kuzure: '総くずれ！',
    hudToBest: 'ベストまで あと', hudBest: '自己ベスト 更新中！', hudToCrown: '王冠まで あと', hudCrown: '王冠 ゲット！',
    crown: '王冠', crownFrom: function (n) { return n + 'をこえたら王冠'; },
    crownN: function (n, all) { return '王冠 ' + n + ' / ' + all; }, kuniGold: function (kuni) { return kuni + 'が金の国になった！'; },
    goldNext: function (kuni) { return kuni + 'を金の国に'; }, goldLeft: function (n) { return '王冠 あと' + n + 'つ'; }, goldAll: 'すべて金の国！',
    odai: 'お題', odaiNow: function (n) { return '今 ' + n; },
    odai_rush: function (n) { return '流星タイムで ' + n + '問'; }, odai_combo: function (n) { return n + '連続 正解'; }, odai_kaeshi: function (n) { return 'はね返し ' + n + '回'; },
    odai_kuzure: function (n) { return '総くずれ ' + n + '回'; }, odai_miss: function (n) { return 'ミス ' + n + '回まで'; }, odai_duel: function () { return '一騎打ちをノーミスで'; },
    odai_quick: function (s) { return '九九・わり算 1問 ' + s + '秒'; },
    resOdai: function (t) { return 'お題 達成！　' + t; },
    lapN: function (n) { return n + '周目'; }, season_haru: '桜の季節', season_aki: 'もみじの季節', season_fuyu: '雪の季節', season_natsu: 'ほたるの季節',
    seasonOf_haru: '桜の', seasonOf_aki: 'もみじの', seasonOf_fuyu: 'こな雪の', seasonOf_natsu: 'ほたるの',
    fin_haru: '満開だ！', fin_aki: '黄金の空だ！', fin_fuyu: '雪晴れだ！', fin_natsu: '夏の朝だ！',
    lapAll: 'すべての国を取り返した！', lapAllSub: function (stars, crowns) { return '★ ' + stars + '　　王冠 ' + crowns; },
    lapCome: '…と思ったら！', lapSub: '大王たちが強くなって戻ってきた！', lapGo: '受けて立つ！',
    lapSee: function (n) { return n + '周目を見る'; },
    resAcc: function (d) { return d.first === d.n ? d.n + '問 全部 一発！' : ['一発 ' + d.first].concat(d.hint ? ['ヒントで ' + d.hint] : [], d.fixed ? ['自分で直した ' + d.fixed] : [], d.copy ? ['答えを見た ' + d.copy] : []).join('・'); }, resKiwa: function (n) { return '極 ' + n; },
    starMay: function (k, m, need) { return k === 2 ? 'あと ' + need + '問 一発で ★2' : m > 0 ? 'まちがい' + m + 'つまでで ★3' : 'まちがいなしで ★3'; }, recNote: '直すと 記録になる！',
    bestTag: '自己ベスト！', bestPrev: '前', fmt: function (n) { return String(n).replace(/(\d)(?=(\d{3})+$)/g, '$1,'); }, holdGift: function (n, due) { return n + '問 直すと ' + (due ? 'もらえる！' : '1つ進む'); },
    resQ: function (n) { return n + '問'; },
    resPerfect: '全問正解！',
    hd_all: ['すべての国に', '星が戻った！'], hd_took: function (kuni) { return [kuni + 'の国を', '取った！']; },
    hd_best: function (n) { return ['前の自己ベストより', '＋' + BIG.fmt(n) + '！']; }, hd_crown: ['', '王冠 獲得！'], hd_nakama: function (name, more) { return more ? [name + 'と', 'もっと仲良し！'] : [name + 'が', '仲間になった！']; },
    hd_gold: function (kuni) { return [kuni + 'が', '金の国に！']; }, hd_odai: function (t) { return [t, 'お題 達成！']; },
    hd_unlock: function (name) { return [name, '手に入れた！']; }, hd_perfect: ['', '全問正解！'],
    hd_quick: function (a, b) { return ['九九・わり算 1問', a + ' → ' + b + '秒！']; }, hd_shrink: function (q, a, b) { return [q, a + ' → ' + b + '秒！']; }, hd_fixed: function (q) { return [q, '今度は正解！']; }, hd_solved: function (n) { return [n + '問', '直した！']; }, hd_castle: function (name) { return [name + 'を', '取った！']; },
    hd_first: ['', '初記録！'], hd_streak: function (n) { return ['続けて', n + '問 正解！']; }, hd_ok: function (n) { return ['', n + '問 正解！']; },
    near_best: function (n) { return ['自己ベストまで', 'あと ' + n + '！']; }, near_crown: function (n) { return ['王冠まで', 'あと ' + n + '！']; },
    near_starOk: function (n, to) { return ['星' + to + 'つまで', 'あと 正解 ' + n + '問']; },
    near_kuni: function () { return ['次の城で', '国取り！']; },
    
    resFixed: function (name) { return name + '　今度は正解！'; },
    resNakama: function (n) { return '仲間が ' + n + '人 増えた！'; },
    nearFriend: function (name, today) { return name + (today ? '　明日 勝てば仲間' : '　あと1回で仲間'); },
    retry: 'もう1回！', aim: 'もう1回 ねらう！', aimCrown: '王冠を ねらう！', aimSub: 'もう1回 ここで！', take: '直して取る！', takeS: '直して倒す！', takeSubS: function (n) { return n + '問 直せば 勝てる！'; }, takeSub: function (n) { return n + '問 直せば 取れる！'; }, next: '次へ！', nextS: '次へ', again: 'もう1回', toMap: '地図へ', toMapBig: '地図を見る！',
    nextTo: function (name) { return '次は ' + name; },
    pause: '一時停止', resume: '続ける', quit: '地図へ戻る',
    brought: function (n) { return '星 ' + n + '個を 持ち帰った！'; },
    groups: { g5_base: '基本計算', g5_int: '整数', g5_dec: '小数', g5_frac: '分数', g5_juken: '工夫', any: '計算' },   // 名札の下の小さな札（一騎打ちの問題が2つの計算にまたがるときは、仲間の名前。any＝仲間もまたがる）
    kuni_kusa: '草原', kuni_take: '竹林', kuni_yuki: '雪山', kuni_umi: '夕なぎの海', kuni_kazan: '火山',
    kuni_machi: '城下町', kuni_kumo: '雲の上', kuni_hoshi: '星の都',
    stageKind: ['一のとりで', '二のとりで', '城'],
    stageName: function (kuni, kind) { return kuni + '・' + kind; },
    mapTitle: '星空の国', kuniCount: function (n, all) { return '取った国 ' + n + ' / ' + all; },
    go: '出陣！', back: '戻る', lv: '問題', lv_auto: 'おまかせ', lv_hard: 'むずかしい', lv_exam: '受験', lvSay_auto: '実力に合わせて 変わる', lvSay_hard: '軽い計算を へらす', lvSay_exam: '受験の計算が 半分以上',
    hereNext: '次はここ！', tookToday: '今日 取った！', tookYest: '昨日 取った！',
    kuniLocked: '前の国を取ると開く', stageLocked: '前の合戦に勝つと開く',
    took: function (kuni) { return kuni + 'の国を取った！'; }, tookAll: 'すべての国に星が戻った！',
    contToday: 'さっきの続き', contYest: '昨日の続き', contAgo: function (n) { return n + '日前の続き'; }, contLong: '前回の続き',
    contNext: function (name) { return '次は ' + name; },
    dueToday: function (n) { return '逃げ武将 ' + (n > 6 ? '6人以上' : n + '人') + ' 来る'; },
    daily: '今日', dailyDone: '今日の分は ばっちり！', dailyMore: 'ばっちり！',
    startCont: 'タップして 続きへ',
    comingTitle: 'これから 手に入る', moreBelow: '下に 続きがある', strongFrom: '強敵に 勝つと',
    unlockNext: '次は', unlockLeft: function (n) { return 'あと ' + n + '合戦'; }, unlockSoon: '次で！',
    unlockedSub: '手に入れた！', gotNext: '次へ', gotBack: '元に戻す', gotStrong: '強敵の宝物！',
    wearKind: { hero: '主人公', w: '武器', h: 'かぶりもの', c: '衣装', p: '相棒', s: 'マフラー', t: '技の光', o: '帯', k: 'くつ', r: '髪の色' },
    wear_w_fude: '大筆', wear_w_yari: '星のやり', wear_w_uchiwa: '大うちわ',
    wearHint_w_fude: '勢いが早くたまる', wearHint_w_yari: '大将に強い', wearHint_w_uchiwa: '大群に強い',
    wear_o_none: 'いつもの', wear_o_aka: '赤い帯', wear_o_ao: '空色の帯', wear_o_niji: '虹の帯', wear_o_kin: '金の帯',
    wear_k_none: 'いつもの', wear_k_aka: '赤いくつ', wear_k_hane: '羽のくつ', wear_k_hoshi: '星のくつ', wear_k_boots: '黒いブーツ',
    wear_r_none: 'いつもの', wear_r_kin: '金色', wear_r_momo: '桃色', wear_r_ao: '青', wear_r_gin: '銀色', wear_r_niji: '虹色',
    wear_h_ribbon_ao: '空色のリボン', wear_h_neko_shiro: '白い猫耳', wear_h_boushi_aka: '赤いとんがり帽子',
    wear_c_sakura_ao: '青桜の羽織', wear_c_dress_momo: '桃色ドレス', wear_c_mant_ao: '青いマント', wear_c_hane_yoru: '夜の羽', wear_c_yoroi_gin: '銀のよろい', wear_c_yoru_asa: '朝焼けの羽織',
    wear_s_base: 'いつもの色', wear_s_akane: 'あかね色', wear_s_wakaba: '若葉色', wear_s_sora: '空色', wear_s_momo: '桃色', wear_s_fuji: 'ふじ色', wear_s_kohaku: 'こはく色',
    wear_h_none: 'なし', wear_h_ribbon: '大きなリボン', wear_h_neko: '猫耳', wear_h_omen: 'きつねの面', wear_h_boushi: '星読みの帽子', wear_h_kabuto: '金のかぶと',
    wear_h_mikazuki: '三日月', wear_h_hoshi: '星', wear_h_tsuno: '角', wear_h_kanmuri: '王の冠', wear_h_sakura: '桜', wear_h_momiji: 'もみじ', wear_h_yuki: '雪の花', wear_h_oni: '鬼のお面', wear_h_shinju: '真珠のかざり', wear_h_chouchin: 'ちょうちん帽子', wear_h_daiou: '大王のかんむり',
    wear_c_none: 'なし', wear_c_sakura: '桜の羽織', wear_c_yoru: '夜空の羽織', wear_c_dress: '星空ドレス', wear_c_mant: '赤いマント', wear_c_hane: '天の羽', wear_c_yoroi: '黄金のよろい', wear_c_yukihime: '雪姫の衣', wear_c_ryu: '竜のよろい',
    wear_p_none: 'なし', wear_p_moku: 'ちびモク', wear_p_neko: '子猫', wear_p_tori: '小鳥', wear_p_ryu: 'ちび竜', wear_p_hinoko: '青い火の子', wear_p_panda: '子パンダ', wear_p_raijin: '雷の子',
    wear_t_base: 'いつもの色', wear_t_kin: '黄金色', wear_t_sakura: '桜色', wear_t_honoo: '水色', wear_t_gin: '銀色', wear_t_yuuyake: '夕焼け色', wear_t_wakakusa: '若草色',
    wearLong: { s: function (n) { return n + 'のマフラー'; }, t: function (n) { return n + 'の技の光'; }, r: function (n) { return n + 'の髪'; } }, furLong: function (n) { return n + 'の毛並み'; }, hoodLong: function (n) { return n + 'のずきん'; }, kindFur: '毛の色', kindHood: 'ずきん',
    dress: '着がえ', dressTitle: '着がえ', flags: '武将図鑑', isNew: '新しい',
    poke: { hero: ['任せろ！', 'へへっ', '集中、集中'], pet: ['♪', '♥', '！'], mob: ['ぷにっ', 'わっ！', 'なんだよ'], boss: ['むっ！', 'くすぐったい！', 'まだまだ！'], foe: ['見つかった！', '捕まらないよ！', 'きゃー！'], friend: ['やあ！', '助太刀するよ', '一緒に行こう'] },
    pickWaza: '必殺', pickTitle: 'だれで戦う？', pickSub: 'あとで いつでも変えられる', heroKind: 'だれで戦う？', hero: { girl: 'すず', boy: 'ごう', fox: 'コン', kage: 'かげ' },
    nakamaN: function (n) { return '仲間 ' + n + '人'; },
    secFoe: '逃げ武将', secRival: '一騎打ちの相手', secLord: '大王',
    zukanN: function (n, all) { return n + ' / ' + all; }, unknown: '？？？', zuNot: 'まだ会っていない', zuRun: '今 逃げている', zuWon: function (n) { return n + '回 撃破'; }, zuFriend: '仲間', zuNext: function (n) { return '計算の★が ' + n + 'つで 次の姿に'; }, zuTop: '最後の姿！', mateUp: function (n) { return n + 'が 育った！'; }, zuMeet: function (n) { return n > 1 ? 'ちがう日に ' + n + '回 勝つと仲間' : 'あと1回 ちがう日に勝つと仲間'; },
    recKiwa: '極（1合戦の最高）', recRush: '流星タイム 最高', recBattles: '合戦', recStars: '返した星', recCrown: '王冠', recOdai: '達成したお題',
    times: function (n) { return n + '回'; }, ko: function (n) { return String(n); },
  };

  var dict = KID;

  ZB.Text = {
    kid: true,
    use: function (grade) {
      ZB.Text.kid = !(grade >= 4);
      dict = ZB.Text.kid ? KID : BIG;
    },
    // 一騎打ちの相手の名前（国ごとに1人。stages.js の Rivals）
    rivalName: function (id) { return dict.rival[id] || dict.rival.r_kusa; },
    rivalSay: function (when, id) { return (dict.rivalSay[when] && dict.rivalSay[when][id]) || ''; },      // when = first 会った・again 2回目から・lose 負けた
    // 名札の下の小さな札：計算の種類（小5だけ。小2には出さない）。mix = 一騎打ちが2つの計算にまたがるとき 'group'（同じ仲間）／'any'
    tag: function (skill, mix) { return ZB.Text.kid || !skill ? '' : (mix && dict.groups[mix === 'any' ? 'any' : skill.group]) || skill.short || skill.name || ''; },
    // にげモク：名前・せいかくの1行
    foe: function (id) { return dict.foe[id] || dict.foe.moku; },
    foeLine: function (id) { return dict.foeLine[id] || ''; },
    // 主人公の名前と ひとこと
    heroName: function (id) { return dict.hero[id] || ''; },
    // ステージの名前（「くさはら・1の おしろ」）。st = ステージ（stages.js）か、その id
    stageName: function (st) {
      if (typeof st === 'string') st = ZB.Stages.get(st);
      return st ? dict.stageName(dict['kuni_' + st.kuni] || '', dict.stageKind[st.n - 1] || '') : '';
    },
    strongStage: function (id) { var st = ZB.Stages.get(id); return st ? dict.stageName(dict['kuni_' + st.kuni] || '', dict.strongName) : ''; },
    // 国の決まりの1行（その国の はじめの2合戦だけ。n = これまでの合戦の数）。無ければ ''
    rule: function (st) { return st.lap === 1 && st.n <= 2 ? dict['rule_' + st.kuni] || '' : ''; },
    lordName: function (id) { return dict['lord_' + id] || ''; },
    kuniName: function (id) { return dict['kuni_' + id] || ''; },
    // 総大将の名前：3つめ（城）は国ごとの大王、1つめは隊長、2つめは番長（隊長と番長も 国ごとに べつの人）
    // 2しゅうめ からは、季節の名前が付く（「さくらの くさはら大王」）
    genName: function (st) { return ((st && st.season && dict['seasonOf_' + st.season]) || '') + ((st && st.kind === 'shiro' && dict['lord_' + st.kuni]) || ((dict.fort[st && st.kuni] || dict.fort.kusa)[st && st.n === 2 ? 1 : 0])); },
    // おだいの文（「りゅうせいで 6もん」）。o = { k, n }（meta.js の odaiLine）
    odai: function (o) { return o ? ZB.T('odai_' + o.k, o.k === 'quick' ? (o.n / 1000).toFixed(1) : o.n) : ''; },
    // 着がえの名前（きがえの画面：「あかね色」）と、種類が分かる長い名前（知らせ：「あかね色の マフラー」）
    wearName: function (k, id) { return dict['wear_' + k + '_' + id] || ''; },
    wearLong: function (k, id) { var n = dict['wear_' + k + '_' + id] || '', h = ZB.Art && ZB.Art.heroId; return k === 'r' && h === 'fox' ? dict.furLong(n) : k === 'r' && h === 'kage' ? dict.hoodLong(n) : dict.wearLong[k] ? dict.wearLong[k](n) : n; },
    // きがえの たなの名前（髪の色は、きつねなら 毛・しのびなら ずきん）
    wearKind: function (k) { var h = ZB.Art && ZB.Art.heroId; return k === 'r' && h === 'fox' ? dict.kindFur : k === 'r' && h === 'kage' ? dict.kindHood : dict.wearKind[k]; },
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
