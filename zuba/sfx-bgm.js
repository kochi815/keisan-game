/*
 * ズバッと！ほしがえし — BGM（曲と、いきおい・幕ごとの切りかえ）。効果音と太鼓の部品は sfx.js（先に読む）。
 * 和太鼓＋琴・笛。いきおい（0〜4）で楽器が増える5層：太鼓だけ → ＋低音ときざみ → ＋旋律 → ＋もう1つの旋律としめ太鼓 → ＋鈴・三味線・当たり鉦（曲ごとの割りふりは layer）。
 * 曲は3つ（どれも 16 小節＝約 30 秒で1まわり。4 小節ごとに太鼓のフィル）：
 *   A「まつり」  陽音階・まっすぐな 16 分・琴が主役          … 草原／海（イ調）／城下町（ト調・速い）／星の都（ホ調・いちばん速い）
 *   B「たけばやし」都節音階・すきまの多い打ち方と竹の音・笛が主役 … 竹林／火山（ハ調・速く重い）
 *   C「ゆきやま」 民謡音階・はねるリズム・鉄琴ふうの鐘が主役    … 雪山／雲の上（ホ調）
 * 幕ごとの形（どの曲でも同じ作り。調と音階は曲に合わせる）：
 *   先陣 intro（太鼓のロール1小節）→ main ／ 一騎打ち duel（太鼓の鼓動だけ：静かな緊張）／ 流星タイム rush（全部の楽器・速く・1音上げる）／
 *   大乱戦 melee（曲の後半を、こまかい太鼓で）／ 総大将 genIn（無音 → 大太鼓）→ gen（専用の曲。都節の暗い音階）／
 *   さいごの しょうぶ last（8小節の くり返し。心臓の太鼓・低い琴・低音から始まり、灯が ともるたびに しめ太鼓と笛 → 鈴と三味線が 加わる）／
 *   気絶 calm（笙ふうの和音と、遠い笛・鈴だけ）／ とどめ todome（太鼓のロールと琴のトレモロ）→ machi（静かな鼓動で待つ）
 * iPad のスピーカーは 150Hz より下が出ない：太鼓は 150〜400Hz の胴鳴り、低音は譜面の1オクターブ上で倍音の多い音色、旋律は中音域に置く。
 * 高さのある効果音が曲と濁らないよう、いまの調を Sfx.tone に入れる（sfx.js が読む）。
 * ステージは ZB.Game.X.stage から読む（game.js は Sfx.bgmStart() を、ステージを決めたあとに呼ぶ）。
 */
(function () {
  'use strict';
  var ZB = window.ZB, A = window.KG && window.KG.Audio, Sfx = ZB && ZB.Sfx;
  if (!A || !Sfx || !Sfx.kit) return;
  var kit = Sfx.kit, sn = kit.sn, rv = kit.rv, KY = Sfx.tone;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rep(s, n) { var a = []; while (n-- > 0) a.push(s); return a; }
  function J(a) { return a.join(' | '); }
  function sel(a, idx) { return idx.map(function (i) { return a[i - 1]; }); }

  // ------------------------------------------------------------ 楽器
  // BGM の太鼓は声を節約した形（1打 2〜3 声）。X（強く）は大きい太鼓になる
  function don(ev) {
    var v = ev.vel, big = v > 1.1;
    A.tone({ type: 'triangle', freq: big ? 208 : 226, slideTo: big ? 86 : 104, slideTime: 0.07, dur: 0.01, attack: 0.001, release: big ? 0.3 : 0.19, vol: 0.5 * v, drive: 0.35, tag: 'bd' });
    if (v > 0.7) A.noise({ dur: 0.003, attack: 0.0005, release: 0.04, vol: 0.17 * v, filter: { type: 'highpass', freq: 3000 }, tag: 'bc' });
    if (big) A.tone({ type: 'sine', freq: 184, slideTo: 154, slideTime: 0.2, dur: 0.012, attack: 0.003, release: 0.42, vol: 0.2 * v, drive: 0.25, tag: 'bb' });
  }
  function ten(ev) {             // しめ太鼓「テン」
    A.tone({ type: 'triangle', freq: 330, slideTo: 262, slideTime: 0.03, dur: 0.004, attack: 0.0005, release: 0.075, vol: 0.32 * ev.vel, drive: 0.45, tag: 'tn' });
  }
  function ka(ev) { kit.ka(1.2 * ev.vel); }   // ふちの「カッ」
  function take(ev) {            // 竹「カコン」（音名で高さを書く）
    A.tone({ type: 'sine', freq: ev.freq, slideTo: ev.freq * 0.94, slideTime: 0.03, dur: 0, attack: 0.0005, release: 0.09, vol: 0.3 * ev.vel, fm: { ratio: 2.4, index: 1.1, decay: 0.03 }, tag: 'tk' });
    A.noise({ dur: 0, attack: 0.0005, release: 0.012, vol: 0.1 * ev.vel, filter: { type: 'bandpass', freq: 2000, q: 1.5 }, tag: 'tk2' });
  }
  function hora(ev) { kit.hora(ev.midi, ev.dur, 0.2 * ev.vel); }
  function kane(ev) {            // 当たり鉦「チャン・チキ」（いちばん上の層。祭りばやしの金物）
    A.tone({ type: 'sine', freq: ev.vel > 1.1 ? 2640 : 3140, dur: 0, attack: 0.0005, release: ev.vel > 1.1 ? 0.16 : 0.06, vol: 0.15 * ev.vel, fm: { ratio: 1.41, index: 2.2, decay: 0.05 }, tag: 'kn' });
  }
  var KOTO = { preset: 'koto', vol: 0.3, release: 0.1 };
  var FUE = { preset: 'flute', vol: 0.17, bend: -1, bendTime: 0.07 };       // 下からしゃくり上げる（しの笛）
  var BASS = { preset: 'bass', vol: 0.26, drive: 0.3 };                    // 倍音を足して、小さなスピーカーでも聞こえる低音に（譜面より1オクターブ上で鳴らす）
  var SHAMI = { type: 'pulse25', attack: 0.001, decay: 0.16, sustain: 0.04, release: 0.07, vol: 0.26, bend: 0.3, bendTime: 0.03, filter: { freq: 1400, peak: 5000, decay: 0.08, q: 2 } };
  var KIRA = { preset: 'bell', vol: 0.17, release: 0.16 };
  var LEAD = { type: 'sine', attack: 0.001, decay: 0.36, sustain: 0.05, release: 0.14, vol: 0.3, fm: { ratio: 4, index: 1.2, decay: 0.12 } };    // 鉄琴ふうの鐘
  var SHO = { type: 'organ', attack: 0.3, release: 0.6, vol: 0.11, vibrato: { rate: 4, depth: 6 } };                                            // 笙ふうの和音

  // ------------------------------------------------------------ 曲（ニ調で書き、国ごとに移調する）
  // 1小節＝16 ステップ。koto / fue / lead / kira / shami は 8 分（stride 2）、bass と太鼓は 16 分
  var CH = {    // 三味線の合いの手（低音の根音ごと）
    D: 'D4+A4', G: 'G4+D5', A: 'A4+E5', B: 'B3+E4', E: 'E4+B4', Bb: 'Bb3+G4', Eb: 'Eb4+Bb4', As: 'A3+D4', F: 'F4+C5', C: 'C4+G4', Am: 'A3+C4', Dm: 'D4+A4'
  };
  function stabs(roots, shape) { return roots.map(function (r) { return shape.replace(/X/g, CH[r]); }); }

  var SONGS = {};
  // ---- A「まつり」（陽音階：レ ミ ソ ラ シ）
  SONGS.A = (function () {
    var G1 = 'X...x...x..x..x.', G2 = 'X...x...x..x.x..', G3 = 'X..x..x.x...x...';
    var K1 = '..o...o...o...o.', K2 = '..o...o...o..oo.', KF = '..o...o.........';
    var T1 = 'o.x.o.x.o.x.o.xx', T2 = 'o.x.o.xxo.x.o.x.';
    var roots = ['D', 'D', 'G', 'A', 'D', 'G', 'B', 'A', 'B', 'A', 'G', 'A', 'D', 'G', 'B', 'D'];
    return {
      scale: 'yo', lead: 'koto',
      layer: { don: 0, ka: 0, bass: 1, chap: 1, koto: 2, fue: 3, ten: 3, kira: 4, shami: 4, kane: 4 },
      kane: rep('X.xx.xX.x.xxX.x.', 16),
      don: [G1, G2, G1, 'X...x...x.x.x.xx', G1, G2, G3, 'X...x...X.xxxxxx', G3, G1, G3, 'X...x...x.x.x.xx', G1, G2, G3, 'X..x..x.x.xxX...'],
      ka: [K1, K2, K1, KF, K1, K2, K1, KF, K2, K1, K2, KF, K1, K2, K1, KF],
      ten: [T1, T2, T1, 'o.x.o.x.xxxxxxxx', T1, T2, T1, 'o.x.o.x.o.xxxxxx', T2, T1, T2, 'o.x.o.x.xxxxxxxx', T1, T2, T1, 'o.x.xxx.x.xxX...'],
      chap: rep('x.oox.oox.oox.oo', 16),
      koto: [
        'D5 . A4 B4 D5 . E5 D5', 'B4 . G4 A4 B4 - A4 .', 'D5 . E5 G5 A5 . G5 E5', 'D5 E5 D5 B4 A4 - - .',
        'D5 . A4 B4 D5 . E5 G5', 'A5 . G5 E5 G5 - E5 .', 'D5 E5 G5 A5 B5 . A5 G5', 'A5 - - . D6 . . .',
        'B4 . B4 D5 E5 . D5 B4', 'A4 . A4 B4 D5 - B4 .', 'G4 . G4 A4 B4 . D5 E5', 'D5 - B4 . A4 . E5 G5',
        'A5 . G5 A5 B5 . D6 B5', 'A5 . G5 E5 G5 - A5 .', 'D6 . B5 A5 G5 . E5 G5', 'A5 G5 E5 D5 D5 - - .'],
      fue: [
        'A5 - - - B5 - - -', 'G5 - - - E5 - - .', 'A5 - - - D6 - B5 -', 'A5 - - - - - . .',
        'D6 - - - B5 - - -', 'E6 - - D6 B5 - - .', 'A5 - B5 - D6 - E6 -', 'E6 - - - D6 - . .',
        '. . E6 D6 B5 - - .', '. . D6 B5 A5 - - .', '. . B5 A5 G5 - A5 B5', 'A5 - - - - . . .',
        'D6 - - - E6 - - -', 'D6 - - B5 A5 - - .', 'G6 - - E6 D6 - B5 -', 'D6 - - - - - . .'],
      bass: [
        'D2 . . D2 . . A1 . D2 . . D2 . B1 A1 .', 'D2 . . D2 . . A1 . B1 . . B1 . A1 B1 .', 'G1 . . G1 . . D2 . G1 . . G1 . A1 B1 .', 'A1 . . A1 . . E2 . D2 . . D2 . A1 . .',
        'D2 . . D2 . . A1 . D2 . . D2 . B1 A1 .', 'G1 . . G1 . . D2 . G1 . . G1 . A1 B1 .', 'B1 . . B1 . . D2 . A1 . . A1 . B1 A1 .', 'A1 . . A1 . . A1 . A1 . A1 . A1 A1 A1 A1',
        'B1 . . B1 . . D2 . B1 . . B1 . A1 B1 .', 'A1 . . A1 . . E2 . A1 . . A1 . G1 A1 .', 'G1 . . G1 . . D2 . G1 . . G1 . A1 B1 .', 'A1 . . A1 . . E2 . A1 . A1 . B1 . E2 .',
        'D2 . . D2 . . A1 . D2 . . D2 . B1 A1 .', 'G1 . . G1 . . D2 . G1 . . G1 . A1 B1 .', 'B1 . . B1 . . A1 . A1 . . A1 . E2 A1 .', 'D2 . . D2 . . A1 . D2 . D2 . D2 . . .'],
      kira: (function () {
        var a = '. D7 D6 . . A6 A6 .', b = '. B6 B6 . . G6 G6 .', c = '. D7 D7 . . A6 B6 .', d = '. B6 . A6 . D7 . D7';
        return [a, b, c, d, a, b, c, d, b, a, b, d, c, b, c, d];
      })(),
      shami: stabs(roots, '. X . . . X . X'),
    };
  })();
  // ---- B「たけばやし」（都節音階：レ ミb ソ ラ シb）
  SONGS.B = (function () {
    var G1 = 'X.....x...x.....', G2 = 'X.....x...x...x.', G3 = 'X..x......x.x...';
    var roots = ['D', 'D', 'G', 'D', 'Bb', 'Bb', 'As', 'As', 'D', 'D', 'G', 'Bb', 'Eb', 'Eb', 'As', 'D'];
    var KO = {
      D: 'D4 . A4 . D5 . G4 . D4 . A4 . G4 . A4 .', G: 'G4 . D5 . G5 . Bb4 . G4 . D5 . Bb4 . G4 .', Bb: 'Bb3 . G4 . Bb4 . G4 . Bb3 . G4 . D5 . Bb4 .',
      As: 'A3 . D4 . A4 . D4 . A3 . D4 . G4 . A4 .', Eb: 'Eb4 . Bb4 . Eb5 . Bb4 . Eb4 . G4 . Bb4 . G4 .'
    };
    var BA = {
      D: 'D2 . . . . . . . A1 . . . D2 . . .', G: 'G1 . . . . . G1 . D2 . . . G1 . . .', Bb: 'Bb1 . . . . . Bb1 . G1 . . . Bb1 . . .',
      As: 'A1 . . . . . A1 . D2 . . . A1 . A1 .', Eb: 'Eb2 . . . . . . . Bb1 . . . Eb2 . . .'
    };
    return {
      scale: 'miyako', lead: 'fue',
      layer: { don: 0, take: 0, koto: 1, bass: 1, fue: 2, shami: 3, chap: 3, ten: 3, kira: 4, kane: 4 }, vol: 1.1,
      kane: rep('X.....x.X...x.x.', 16),
      don: [G1, G2, G1, 'X..x..x...x.xxxx', G1, G2, G3, 'X.....x...x.x.xx', G3, G1, G3, 'X..x..x...x.xxxx', G1, G2, G3, 'X..x..x.x.x.X...'],
      take: (function () {
        var a = 'A5 . . . . D5 . . . . . A5 . . D5 .', b = '. . . A5 . . . D5 . . . . A5 . . .', c = 'A5 . . D5 . . A5 . . . D5 . . A5 D5 .';
        return [a, b, a, c, a, b, a, c, b, a, b, c, a, b, a, c];
      })(),
      ten: rep('o.xxo.x.o.xxo.xx', 16),
      chap: rep('x.o.x.o.x.o.x.oo', 16),
      koto: roots.map(function (r) { return KO[r]; }),
      bass: roots.map(function (r) { return BA[r]; }),
      fue: [
        'A5 - - Bb5 A5 - G5 -', 'A5 - - - - - . .', 'D6 - - Eb6 D6 - Bb5 -', 'A5 - - - - - . .',
        'Bb5 - - A5 G5 - Bb5 -', 'D6 - - Bb5 G5 - - .', 'A5 - - Bb5 A5 - G5 -', 'A5 - - - - . . .',
        'D6 - - Eb6 D6 - A5 -', 'A5 - - Bb5 G5 - - .', 'G5 - Bb5 - D6 - Bb5 -', 'D6 - - - Bb5 - . .',
        'Eb6 - - D6 Bb5 - G5 -', 'Bb5 - - G5 Eb5 - G5 -', 'A5 - - Bb5 A5 - G5 A5', 'D6 - - - - - . .'],
      kira: (function () {
        var a = '. G6 . G6 . . D7 .', b = '. . G6 . . G6 . D7', c = '. G6 . G6 . D7 . D7', e = '. G6 . G6 . . G6 .';
        return [a, b, a, c, a, b, a, c, b, a, b, c, e, e, a, c];
      })(),
      shami: stabs(roots, '. . X . . X . X'),
    };
  })();
  // ---- C「ゆきやま」（民謡音階：レ ファ ソ ラ ド。はねるリズム）
  SONGS.C = (function () {
    var G1 = 'X...x...X...x.x.', G2 = 'X...x...X.x.x...', G3 = 'X.x.x...X...x.x.';
    var roots = ['Dm', 'Dm', 'F', 'G', 'Dm', 'C', 'G', 'Am', 'F', 'F', 'C', 'G', 'Dm', 'C', 'G', 'Dm'];
    var KO = {
      Dm: 'D4 . A4 . D5 . F5 . D5 . A4 . F4 . A4 .', F: 'F4 . C5 . F5 . A5 . F5 . C5 . A4 . C5 .', G: 'G4 . D5 . G5 . A5 . G5 . D5 . G4 . D5 .',
      C: 'C4 . G4 . C5 . D5 . C5 . G4 . C4 . G4 .', Am: 'A3 . C4 . A4 . C5 . A4 . C4 . A3 . C4 .'
    };
    var BA = {
      Dm: 'D2 . . . D2 . A1 . D2 . . . D2 . F2 .', F: 'F2 . . . F2 . C2 . F2 . . . F2 . G2 .', G: 'G1 . . . G1 . D2 . G1 . . . G1 . A1 .',
      C: 'C2 . . . C2 . G1 . C2 . . . C2 . D2 .', Am: 'A1 . . . A1 . C2 . A1 . . . A1 . C2 .'
    };
    return {
      scale: 'minorPentatonic', lead: 'lead', swing: 0.3, vol: 0.93,
      layer: { don: 0, chap: 0, bass: 1, koto: 1, lead: 2, fue: 3, ten: 3, kira: 4, shami: 4, kane: 4 },
      kane: rep('X...x.x.X...x.x.', 16),
      don: [G1, G2, G1, 'X...x...X.x.xxxx', G1, G2, G3, 'X...x...X.xxx.xx', G3, G1, G3, 'X...x...X.x.xxxx', G1, G2, G3, 'X.x.x.x.x.xxX...'],
      chap: rep('o.o.x.o.o.o.x.o.', 16),          // そりの鈴のように
      ten: rep('....x.......x.xx', 16),
      koto: roots.map(function (r) { return KO[r]; }),
      bass: roots.map(function (r) { return BA[r]; }),
      lead: [
        'D5 . F5 G5 A5 - G5 F5', 'A5 - F5 D5 F5 - D5 .', 'C5 . F5 G5 A5 - C6 A5', 'G5 - A5 - D5 - . .',
        'A5 . C6 D6 C6 - A5 G5', 'G5 - A5 G5 C5 - - .', 'D5 . G5 A5 G5 - F5 D5', 'C5 - A4 - - - . .',
        'A4 . C5 F5 A5 - F5 C5', 'F5 - - - G5 A5 C6 .', 'C6 . A5 G5 C6 - G5 -', 'G5 - - - D5 - . .',
        'D6 . C6 A5 C6 - A5 G5', 'G5 - A5 C6 G5 - F5 D5', 'F5 . G5 A5 C6 - D6 C6', 'D6 - - - - - . .'],
      fue: [
        'A5 - - - - - F5 -', 'D5 - - - - - . .', 'C6 - - - A5 - - -', 'D6 - - - - - . .',
        'F6 - - - D6 - - -', 'C6 - - - G5 - . .', 'D6 - - - - - A5 -', 'A5 - - - - . . .',
        'C6 - - - A5 - - -', 'F5 - - - - - . .', 'G6 - - - - - C6 -', 'D6 - - - - - . .',
        'A5 - - - - - D6 -', 'C6 - - - - - . .', 'D6 - - - F6 - - -', 'A6 - - - - - . .'],
      kira: (function () {
        var a = '. D7 . D7 . A6 . .', b = '. C7 . C7 . G6 . .', c = '. A6 . A6 . F6 . D7';
        return [a, b, a, c, a, b, a, c, b, a, b, c, a, b, a, c];
      })(),
      shami: stabs(roots, '. . X . . . X .'),
    };
  })();

  // 総大将の曲の旋律（笛。雪山と雲の上では鐘も重ねる）
  var GEN_MEL = ['A5 - - - Bb5 - G5 -', 'A5 - - - D6 - - .', 'D6 - - - Eb6 - Bb5 -', 'A5 - - - - - . .', 'D6 - - A5 G6 - Eb6 -', 'D6 - - - Bb5 - G5 -', 'G6 - Eb6 - Bb5 - G5 -', 'A5 - - - A5 . A5 A5'];

  // 国 → 曲・移調（半音）・速さ
  var KUNI = {
    kusa: { song: 'A', tr: 0, bpm: 126 }, take: { song: 'B', tr: 2, bpm: 112 }, yuki: { song: 'C', tr: -3, bpm: 132 }, umi: { song: 'A', tr: -5, bpm: 120 },
    kazan: { song: 'B', tr: -2, bpm: 124 }, machi: { song: 'A', tr: 5, bpm: 132 }, kumo: { song: 'C', tr: 2, bpm: 122 }, hoshi: { song: 'A', tr: 2, bpm: 138 }
  };
  // 幕ごとの速さ（曲の速さ × これ）と、鳴らす層の下限（いきおいが低くても、その幕の譜面に書いた楽器は鳴らす）
  var RATE = { battle: 1, last: 0.8, duel: 0.84, rush: 1.2, melee: 1.1, gen: 1.12, calm: 0.75 };
  var FLOOR = { battle: 0, melee: 2, gen: 3, rush: 4, duel: 4, calm: 4 };
  var GAIN = { battle: 1, last: 1.05, duel: 1.2, rush: 0.88, melee: 0.92, gen: 0.82, calm: 1.5 };   // 幕ごとの音量（実効値が 0.06〜0.1 に収まるように。静かな幕は少し下）

  // 曲 → シーケンサの定義
  function build(id) {
    var S = SONGS[id], L = S.layer, mel = S.lead, T = {}, P = {};
    function tr(name, inst, o) { if (L[name] != null || (o && o.all)) { T[name] = { inst: inst, layer: L[name] == null ? 0 : L[name], vol: (o && o.vol) || 1, pan: (o && o.pan) || 0, stride: (o && o.stride) || 1, reverb: rv((o && o.reverb) || 0), gate: (o && o.gate) || 0.9 }; } }
    tr('don', don, { vol: 0.95, all: true }); tr('ka', ka, { vol: 0.8, pan: 0.25, all: true }); tr('take', take, { vol: 0.9, pan: -0.3 });
    tr('ten', ten, { vol: 0.8, pan: -0.2, all: true }); tr('chap', 'hat', { vol: mel === 'fue' ? 1.3 : 0.8, pan: -0.25 }); tr('kane', kane, { pan: 0.3 });
    tr('bass', BASS, { vol: 0.85, all: true }); T.bass.transpose = 12; tr('koto', KOTO, { vol: mel === 'koto' ? 1 : 0.7, stride: mel === 'koto' ? 2 : 1, pan: -0.15, reverb: 0.15, all: true });
    tr('lead', LEAD, { stride: 2, pan: 0.1, reverb: 0.2 }); tr('fue', FUE, { stride: 2, pan: 0.2, reverb: 0.2, all: true, vol: mel === 'fue' ? 1.25 : 1 });
    tr('kira', KIRA, { stride: 2, pan: 0.4, reverb: 0.3, all: true }); tr('shami', SHAMI, { stride: 2, pan: -0.35, vol: mel === 'fue' ? 1.4 : 1 });
    tr('sho', SHO, { stride: 4, reverb: 0.3, all: true }); tr('hora', hora, { stride: 2, all: true });
    // 幕の譜面：書いた楽器だけが鳴る（書かなかった楽器は休み）
    function pat(name, bars, next, parts) {
      var p = { len: bars * 16, next: next || name }, k;
      for (k in parts) if (T[k]) p[k] = parts[k];
      P[name] = p;
    }
    function all(idx, over) {                       // 曲の idx 小節目を、楽器ごとにつなぐ
      var o = {}, k;
      for (k in L) if (S[k]) o[k] = J(sel(S[k], idx));
      for (k in over) o[k] = over[k];
      return o;
    }
    var full = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
    // 先陣：太鼓のロール1小節 → 曲
    pat('intro', 1, 'main', { don: 'o.o.o.o.x.x.xxXX', ka: '......o...o.o.o.', ten: 'ooooooooxxxxxxxx' });
    pat('main', 16, 'main', all(full));
    // 二のとりで：前奏のあと、曲の後半から始まる（同じ国を続けて遊んでも、同じ出だしにならない）
    pat('intro2', 1, 'late', { don: 'X...x...X.x.xxXX', ka: '..o...o...o.o.o.', ten: 'o.x.o.x.ooooxxxx' });
    pat('late', 8, 'main', all([9, 10, 11, 12, 13, 14, 15, 16]));
    // 大乱戦：曲の後半を、こまかい太鼓で
    pat('melee', 8, 'melee', all([9, 10, 11, 12, 13, 14, 15, 16], {
      don: J(['X.x.x.xxX.x.x.x.', 'X.x.x.xxX.x.xxx.', 'X.x.x.xxX.x.x.x.', 'X.xxX.xxX.xxxxxx', 'X.x.x.xxX.x.x.x.', 'X.x.x.xxX.x.xxx.', 'X.x.x.xxX.x.x.x.', 'X.xxX.x.xxxxX...']),
      ka: J(rep('..o...o...o..oo.', 8)), ten: J(rep('o.xoo.xoo.xoo.xx', 8)) }));
    // 流星タイム：曲の山場（13〜16 小節）と 5〜8 小節を、全部の楽器で
    pat('rush', 8, 'rush', all([13, 14, 15, 16, 5, 6, 7, 8], {
      don: J(['X..x..x.X..x..x.', 'X..x..x.X.x.x.xx', 'X..x..x.X..x..x.', 'X.x.X.x.X.xxxxxx', 'X..x..x.X..x..x.', 'X..x..x.X.x.x.xx', 'X..x..x.X..x..x.', 'X.x.X.x.xxxxX...']),
      ka: J(rep('..o.o...o.o...o.', 8)), ten: J(rep('o.x.o.xxo.x.o.xx', 8)), chap: J(rep('x.oox.oox.oox.oo', 8)), kane: J(rep('X.xx.xX.x.xxX.x.', 8)) }));
    // 一騎打ち：太鼓の鼓動だけ（静かな緊張）。低い琴が、ときどき1音
    pat('duel', 4, 'duel', { don: 'X.........x.....|x.........x.....|X.........x.....|x.......x.x.....', ten: '......o.......o.|......o.....o.o.|......o.......o.|......o...o...oo',
      koto: T.koto.stride > 1 ? 'D3 - - - . . . . | . . . . . . . . | A3 - - - . . . . | . . . . D4 - . .' : 'D3 - - - - - - - . . . . . . . . | . . . . . . . . . . . . . . . . | A3 - - - - - - - . . . . . . . . | . . . . . . . . D4 - - - . . . .' });
    // 気絶 → じっくり：笙ふうの和音と、遠い笛・ぽつぽつ鳴る鈴だけ
    pat('calm', 4, 'calm', { sho: 'D5+A5 - - - | D5+A5 - - - | D5+G5 - - - | D5+A5 - - -', don: 'o.........o.....|................|o.........o.....|................',
      kira: '. . . . A6 . . . | . . D7 . . . . . | . . . . G6 . . . | . . D7 . . . A6 .', fue: '. . . . . . . . | A5 - - - - - . . | . . . . . . . . | D6 - - - - - . .' });
    // 総大将：無音 → 大太鼓 → 専用の曲（都節の暗い音階。低い琴のくり返しと、ほら貝）
    pat('genIn', 2, 'gen', { don: '........X.......|X.....X...X.XXXX', hora: '. . . . . . . . | D3+A3 - - - - - . .' });
    pat('gen', 8, 'gen', {
      don: J(['X..x..x.X..x..x.', 'X..x..x.X.x.x.xx', 'X..x..x.X..x..x.', 'X.x.X.x.X.xxX.xx', 'X..x..x.X..x..x.', 'X..x..x.X.x.x.xx', 'X..x..x.X..x..x.', 'X.xxX.xxX.xxxxxx']),
      ka: J(rep('..o...o...o...o.', 8)), ten: J(rep('o.xoo.xoo.xoo.xx', 8)), chap: J(rep('x.oox.oox.oox.oo', 8)), kane: J(rep('X..x..x.X..x..x.', 8)),
      bass: J(['D2 . D2 D3 . D2 . . Eb2 . Eb2 Eb3 . Eb2 . .', 'D2 . D2 D3 . D2 . . D2 . D2 D3 . A1 . A1', 'G1 . G1 G2 . G1 . . Eb2 . Eb2 Eb3 . Eb2 . .', 'A1 . A1 A2 . A1 . . A1 . A1 A2 . A1 A1 A1',
        'D2 . D2 D3 . D2 . . Eb2 . Eb2 Eb3 . Eb2 . .', 'Bb1 . Bb1 Bb2 . Bb1 . . Bb1 . Bb1 Bb2 . G1 . G1', 'Eb2 . Eb2 Eb3 . Eb2 . . Eb2 . Eb2 Eb3 . Eb2 . .', 'A1 . A1 A2 . A1 . . A1 A1 A1 A1 A1 A1 A1 A1']),
      koto: (function () {
        var b = ['D4 A3 D4 G4 Eb4 Bb3 Eb4 G4', 'D4 A3 D4 G4 A4 G4 D4 A3', 'G4 D4 G4 Bb4 Eb4 Bb3 Eb4 G4', 'A3 D4 A4 D4 A3 D4 A4 A4', 'D5 A4 D5 G5 Eb5 Bb4 Eb5 G5', 'Bb4 D5 G5 D5 Bb4 D5 G5 D5', 'Eb5 Bb4 Eb5 G5 Eb5 Bb4 G4 Eb4', 'A4 D4 A4 D4 A4 A4 A4 A4'];
        return T.koto.stride > 1 ? J(b) : J(b.map(function (x) { return x.split(' ').join(' . ') + ' .'; }));
      })(),
      lead: J(GEN_MEL), fue: J(GEN_MEL),
      hora: 'D3+A3! - . . Eb3+Bb3 - . . | . . . . . . . . | G3+D4! - . . Eb3+Bb3 - . . | . . . . . . . . | D3+A3! - . . Eb3+Bb3 - . . | . . . . . . . . | Eb3+Bb3! - - - . . . . | A3+D4! - - - . . . .',
      kira: J(rep('. . D7 . . . G6 .', 6).concat(['. . G6 . . . Bb6 .', '. . D7 . . . G6 .'])),
      shami: J([['D', 'Eb'], ['D', 'D'], ['G', 'Eb'], ['As', 'As'], ['D', 'Eb'], ['Bb', 'Bb'], ['Eb', 'Eb'], ['As', 'As']].map(function (c) { return '. ' + CH[c[0]] + ' . ' + CH[c[0]] + ' . ' + CH[c[1]] + ' . ' + CH[c[1]]; })) });
    // さいごの しょうぶ：心臓の太鼓「ドッ・クン」と、琴の低い くり返し。急がない（考える時間は いくらでもある）けれど、しずまない：8小節を くり返す。
    // 高さは レ・ソ・ラだけ（どの曲の音階にもあり、明るくも暗くもない）。灯が ともるたびに 楽器が増えて、笛が上へ のぼる（Sfx.lit）
    pat('last', 8, 'last', {
      don: J(['X..x....X..x....', 'X..x....X.....x.', 'X..x....X..x....', 'X..x..x.X.....xx', 'X..x....X..x..x.', 'X..x....X..x..x.', 'X..x..x.X..x..x.', 'X..x..x.X.x.x.xx']),
      ten: J(rep('....o.......o...', 4).concat(['....x..o....x...', '....x..o....x.o.', '....x..o....x...', '....x.o.x.o.xxxx'])),
      bass: J(['D2 . . . D2 . . . D2 . . . A1 . . .', 'D2 . . . D2 . . . G1 . . . A1 . . .', 'D2 . . . D2 . . . D2 . . . A1 . . .', 'G1 . . . G1 . . . A1 . . . A1 . . .', 'D2 . . D2 . . D2 . D2 . . D2 . . A1 .', 'G1 . . G1 . . G1 . A1 . . A1 . . A1 .', 'D2 . . D2 . . D2 . D2 . . D2 . . A1 .', 'G1 . . G1 . . A1 . A1 . . A1 . A1 A1 A1']),
      koto: (function () {
        var b = ['D3 . A3 . D4 . A3 .', 'D3 . A3 . G4 . A3 .', 'D3 . A3 . D4 . A3 .', 'G3 . D4 . A3 . A3 .', 'D3 A3 D4 A3 D4 A3 D4 G4', 'G3 D4 G4 D4 A3 D4 A4 D4', 'D3 A3 D4 A3 D4 A3 D4 G4', 'G3 D4 G4 D4 A3 D4 A4 A4'];
        return T.koto.stride > 1 ? J(b) : J(b.map(function (x) { return x.split(' ').join(' . ') + ' .'; }));
      })(),
      fue: J(['. . . . . . . .', 'D5 - - - A5 - . .', '. . . . . . . .', 'G5 - - - A5 - . .', 'A5 - - - D6 - - -', 'G5 - - - A5 - - -', 'D6 - - - - - A5 -', 'D6 - - - - - . .']),
      kira: J(rep('. . D7 . . . A6 .', 4).concat(rep('. . D7 . . A6 . A6', 4))),
      shami: J(rep('. D4+A4 . . . D4+A4 . .', 4).concat(rep('. D4+A4 . D4+A4 . D4+A4 . .', 4))) });
    // とどめ：太鼓のロールと、琴のトレモロ（主音の上の5度で待つ）。ロールは1回だけ：そのあとは静かな鼓動で待つ（考えている子を急かさない）
    pat('machi', 2, 'machi', { don: 'X.......x.......|X.......x...x...', ten: '....o.......o...|....o.......o.o.',
      koto: T.koto.stride > 1 ? 'A4 . A4 . . . . . | A4 . A4 . D5 . . .' : 'A4 . . . A4 . . . . . . . . . . . | A4 . . . A4 . . . D5 . . . . . . .', sho: 'A4+D5 - - - | A4+D5 - - -' });
    pat('todome', 2, 'machi', { don: 'x.x.x.x.x.x.x.xx|x.xxx.xxxxxxxxXX', ten: 'xxxxxxxxxxxxxxxx|xxxxxxxxxxxxxxxx', ka: '....o.......o...|....o...o...o.o.',
      koto: T.koto.stride > 1 ? 'A4 A4 A4 A4 A4 A4 A4 A4 | A4 A4 A4 A4 D5 D5 D5 D5' : 'A4 . A4 . A4 . A4 . A4 . A4 . A4 . A4 . | A4 . A4 . A4 . A4 . D5 . D5 . D5 . D5 .', bass: 'A1 . . . . . . . A1 . . . . . . . | A1 . . . A1 . . . A1 . A1 . A1 A1 A1 A1',
      fue: 'A5 - - - - - - - | D6 - - - - - - -', sho: 'A4+D5 - - - | A4+D5 - - -' });
    return { bpm: 120, div: 4, swing: S.swing || 0, vol: sn('bgm', 0.36), tracks: T, patterns: P, start: 'intro' };
  }

  // ------------------------------------------------------------ 鳴らす・切りかえる
  var seqs = {}, bgm = null, cfg = KUNI.kusa, mode = 'battle', ikioi = 0, lit = 0;
  function get(id) { return seqs[id] || (seqs[id] = A.seq(build(id))); }
  function stageNow() { var g = ZB.Game; return (g && g.X && g.X.stage) || null; }
  function cfgNow() { var st = stageNow(); return KUNI[st && (st.bgm || st.kuni)] || KUNI.kusa; }      // 2しゅうめ からは、国と曲の組み合わせが替わる（stages.js の bgm）
  function applyLevel(fade) {
    if (bgm) bgm.setLevel(mode === 'last' ? 2 + Math.min(2, lit) : Math.max(FLOOR[mode] || 0, clamp(ikioi, 0, 4)), fade == null ? 0.4 : fade);
  }
  // さいごの しょうぶ で ともった灯の数：いきおいではなく、こちらで楽器が増える（合っているほど、曲が 味方になる）
  Sfx.lit = function (n) { if (mode !== 'last' || n <= lit) return; lit = n; applyLevel(0.3); };
  function tone(scale, shift) { KY.root = 74 + cfg.tr; KY.scale = A.SCALES[scale] || A.SCALES.yo; KY.shift = shift || 0; }

  // タイトルのタップの直後に、譜面の読み取りを済ませておく（合戦の最初のフレームを長くしない）。1回作ったら使い回す
  Sfx.warm = function () { try { get(cfgNow().song); } catch (e) { /* 音楽なしで続行 */ } };
  function vol(m) { return sn('bgm', 0.36) * (GAIN[m] || 1) * (SONGS[cfg.song].vol || 1); }   // 曲ごと・幕ごとの音量
  Sfx._bgm = function () { return bgm; };                       // 検査用
  Sfx.bgmFlush = function () { seqs = {}; bgm = null; };       // 検査用（オフライン描画のたびに作り直す）

  Sfx.bgmStart = function () {
    try {
      if (bgm) bgm.stop(0.05);
      var st = stageNow();
      cfg = cfgNow();
      bgm = get(cfg.song);
      mode = 'battle'; ikioi = 0;
      tone(SONGS[cfg.song].scale, 0);
      KY.home = KY.scale;
      bgm.setVolume(vol('battle'), 0);
      bgm.setTranspose(cfg.tr);
      bgm.setBpm(cfg.bpm);
      applyLevel(0);
      bgm.start({ pattern: st && st.half ? 'intro2' : 'intro', fadeIn: 0.03 });
    } catch (e) { bgm = null; }
  };
  Sfx.bgmLevel = function (n) { ikioi = n | 0; applyLevel(0.4); };
  // m = 'battle' | 'duel' | 'rush' | 'melee' | 'gen' | 'calm' | 'last'。気絶（calm）のあとの 'gen' は、とどめ
  Sfx.bgmMode = function (m) {
    if (!bgm) return;
    var prev = mode, todome = m === 'gen' && prev === 'calm', dark = m === 'gen' || m === 'calm';
    mode = m; lit = 0;
    try {
      bgm.setPattern(todome ? 'todome' : m === 'gen' ? 'genIn' : m === 'battle' ? 'main' : m, 'now');
      bgm.setBpm(Math.min(160, cfg.bpm * (todome ? 1.2 : RATE[m] || 1)), 0.25);
      bgm.setTranspose(cfg.tr + (m === 'rush' ? 2 : 0));         // 流星タイムは1音上げる（ぱっと明るくなる）
      bgm.setVolume(vol(m) * (pulse ? 0.72 : 1), 0.25);
      tone(dark ? 'miyako' : SONGS[cfg.song].scale, m === 'rush' ? 2 : 0);
      if (todome) bgm.setLevel(4, 0.2); else applyLevel(0.25);
    } catch (e) { /* 続行 */ }
  };
  // のこり1本の間の 鼓動「ドックン」：曲の 2拍ごとの頭に のせる（曲は止めない。音量を少し下げて、心臓の音を前に）。
  // つづけて鳴るので、はじめの6つのあとは 小さくする。考えこんでいる間・考え方が出ている間は 鳴らさない（考えている子を 急かす音に しない。つぎの問題で また鳴る）
  var pulse = false, pulseN = 0, beats = 0;
  Sfx.pulse = function (on) {
    on = !!on;
    if (pulse === on) return;
    pulse = on; pulseN++; beats = 0;
    try { if (bgm) bgm.setVolume(vol(mode) * (on ? 0.72 : 1), 0.4); } catch (e) { /* 続行 */ }
    if (on) pulseLoop(pulseN);
  };
  function thinking(g) { var c = g.X && g.X.cur, h = g.X && g.X.help; return !!c && !c.done && ((h && h.level > 0) || performance.now() - c.shownAt > Math.max(4000, (c.par && c.par.fair) || 0)); }
  // 1拍ぶん。戻り値 ＝ つぎに見に来るまでの秒（拍の 0.12 秒前に来て、その拍に予約する）
  Sfx._pulse = function () {
    var g = ZB.Game, idle = !g || g.scene !== 'play' || (window.KG.Platform && window.KG.Platform.paused), d = 0, two = 1, k;
    if (bgm) try { two = 120 / bgm.position().bpm; d = Math.max(0, bgm.nextTime(bgm.div * 2) - A.now()); } catch (e) { d = 0; }
    if (d > 0.3) return d - 0.12;
    if (!idle && !kit.busy() && !thinking(g)) { k = beats++ < 6 ? 1 : 0.7; kit.taiko(0.62, 0.66 * k, d, 0.3, 'pu1'); kit.taiko(0.5, 0.5 * k, d + two / 4, 0.26, 'pu2'); }
    return d + two - 0.12;
  };
  function pulseLoop(id) {
    if (!pulse || id !== pulseN) return;
    setTimeout(function () { pulseLoop(id); }, 1000 * Sfx._pulse());
  }
  Sfx.bgmStop = function (fade) {
    pulse = false; pulseN++;
    if (KY.home) { KY.scale = KY.home; KY.shift = 0; }           // 結果のジングルは、曲のもとの調で
    if (!bgm) return;
    try { bgm.stop(fade == null ? 0.4 : fade); } catch (e) { /* 続行 */ }
    bgm = null;
  };
  // 次の区切り（mult ステップごと）まで何秒か。効果音を拍に乗せる（BGM が鳴っていなければ 0）
  Sfx.beat = function (mult) {
    if (!bgm) return 0;
    try { return clamp(bgm.nextTime(mult || 1) - A.now(), 0, 0.6); } catch (e) { return 0; }
  };
  // いまから sec 秒より あとの、いちばん近い 16 分音符まで何秒か（sec 秒のすぐ手前なら それでもよい）。BGM が鳴っていなければ sec のまま
  Sfx.grid = function (sec) {
    var d, s;
    if (!bgm) return sec;
    try { d = Sfx.beat(1); s = 15 / bgm.position().bpm; return d + Math.max(0, Math.ceil((sec - d) / s - 0.3)) * s; } catch (e) { return sec; }
  };
  Sfx.scene = function () { return bgm ? mode : ''; };        // いまの幕（鳴っていなければ ''）。sfx.js の足ぶみが、曲にうもれない大きさを選ぶ
  // 一撃のあと、次の拍で鳴る太鼓の合いの手（群れが押し寄せている幕だけ。群れが からっぽ・ほかの合図が重なる一撃では鳴らさない）
  Sfx.step = function () {
    if (!bgm || (mode !== 'battle' && mode !== 'melee') || kit.busy()) return;
    kit.taiko(0.5, 0.55, Sfx.beat(bgm.div), 0.2, 'sp');
  };
})();
