/*
 * ズバッと！ほしがえし — 文言の辞書（子どもに見える言葉はすべてここ）
 * kid = 小2まで（ひらがな中心。漢字は小2までに習う字だけ）／ big = 小5から（漢字まじり）。
 * ZB.Text.use(grade) で切り替え、ZB.T('key', 引数…) で引く。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});

  var KID = {
    start: 'タップして スタート',
    sub: 'モクモクから ほしを とりかえせ！',
    rankS: 'しんそく！', rankA: 'はやい！', rankB: 'ナイス！',
    sec: function (s) { return s + 'びょう'; },
    go: 'いざ！', goSub: 'ほしを とりかえせ',
    bossIn: function (name) { return name; }, bossInSub: 'いっきうち！',
    bossDown: 'うちとったり！',
    rushStart: 'りゅうせいタイム！', rushSub: 'どんどん うて！',
    rushEnd: function (n) { return '10びょうで ' + n + 'もん！'; },
    rushEndN: function (n) { return 'りゅうせい ' + n + 'もん！'; },
    rushBest: 'さいこうきろく！',
    genIn: 'モクモク大王', genSub: 'そうだいしょう あらわる！',
    stun: 'いまだ！', jikkuri: 'じっくり ねらえ',
    todome: 'とどめの いちげき！',
    dawn: 'よあけだ！',
    unreduced: 'やくぶん！',
    order: '大きい くらいから！',
    form: '下の数 →「分の」→ 上の数',
    reveal: 'みて おぼえよう',
    omamori: 'おまもりが まもった！', omamoriBack: 'おまもり ふっかつ！',
    ikioi: 'いきおい', ikioiUp: 'いきおい アップ！',
    oshikura: 'おしくらまんじゅう！',
    kuzure: 'そうくずれ！',
    rally: 'たてなおし！',
    front: 'ぜんせん',
    resHead: 'かえした ほし',
    resPer: '1もん あたり', resAcc: 'せいかい', resRush: 'りゅうせいタイム',
    resQ: function (n) { return n + 'もん'; },
    resBest: 'じこベスト！', resFirst: 'はじめての きろく',
    resToBest: function (n) { return 'あと' + n + 'こで じこベスト'; },
    resGrow: function (name, a, b) { return name + '　' + a + ' → ' + b + 'びょう'; },
    retry: 'もう1回！',
    pause: 'ひとやすみ', resume: 'つづける', quit: 'やめる',
    bossName: function (short, title) { return short + ' ' + title; },
    titles: { g2_basic: 'しょうぐん', g2_kuku: 'たいしょう', g2_2d: 'ぶぎょう', g2_blank: 'かめん', g2_ahead: 'ぐんし', other: 'しょうぐん' },
  };

  var BIG = {
    start: 'タップして スタート',
    sub: 'モクモクから星を取り返せ！',
    rankS: '神速！', rankA: '速い！', rankB: 'ナイス！',
    sec: function (s) { return s + '秒'; },
    go: 'いざ、出陣！', goSub: '星を取り返せ',
    bossIn: function (name) { return name; }, bossInSub: '一騎打ち！',
    bossDown: '討ち取ったり！',
    rushStart: '流星タイム！', rushSub: '連打で なぎ払え',
    rushEnd: function (n) { return '10秒で ' + n + '問！'; },
    rushEndN: function (n) { return '流星 ' + n + '問！'; },
    rushBest: '最高記録！',
    genIn: 'モクモク大王', genSub: '総大将 見参！',
    stun: '今だ！', jikkuri: 'じっくり狙え',
    todome: 'とどめの一撃！',
    dawn: '夜明け！',
    unreduced: '約分！',
    order: '大きい位から！',
    form: '下の数 →「分の」→ 上の数',
    reveal: '見て覚えよう',
    omamori: 'お守りが身代わり！', omamoriBack: 'お守り 復活！',
    ikioi: '勢い', ikioiUp: '勢い アップ！',
    oshikura: 'おしくらまんじゅう！',
    kuzure: '総くずれ！',
    rally: '立て直し！',
    front: '前線',
    resHead: '返した星',
    resPer: '1問あたり', resAcc: '正答率', resRush: '流星タイム',
    resQ: function (n) { return n + '問'; },
    resBest: '自己ベスト！', resFirst: '初記録',
    resToBest: function (n) { return '自己ベストまで あと' + n; },
    resGrow: function (name, a, b) { return name + '　' + a + ' → ' + b + '秒'; },
    retry: 'もう1回！',
    pause: '一時停止', resume: '続ける', quit: 'やめる',
    bossName: function (short, title) { return short + title; },
    titles: { g5_base: '大将', g5_int: '将軍', g5_dec: '軍師', g5_frac: '奉行', g5_juken: '仮面', other: '将軍' },
  };

  var dict = KID;

  ZB.Text = {
    kid: true,
    use: function (grade) {
      ZB.Text.kid = !(grade >= 4);
      dict = ZB.Text.kid ? KID : BIG;
    },
    // 武将の名前：スキルの短い名前＋称号
    bossName: function (skill) {
      var short = skill ? skill.short || skill.name || '' : '';
      var title = dict.titles[skill && skill.group] || dict.titles.other;
      return dict.bossName(short, title);
    },
  };

  ZB.T = function (key) {
    var v = dict[key];
    if (typeof v === 'function') return v.apply(null, Array.prototype.slice.call(arguments, 1));
    return v == null ? '' : v;
  };

  // 秒の表示（0.1秒まで）
  ZB.sec = function (ms) { return ZB.T('sec', (Math.max(0, ms) / 1000).toFixed(1)); };
})();
