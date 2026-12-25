/*
 * ズバッと！ほしがえし — 音（効果音と BGM はすべてここ。ゲーム本体は ZB.Sfx.xxx() で呼ぶ）
 * 部品は KG.Audio（shared/audio.js）。鳴らせないときの呼び出しはエンジンが黙って捨てるので、ここでは ready を見ない。
 * BGM は「いきおい」連動の4層（太鼓 → ＋低音 → ＋こと → ＋笛ときらきら）の簡易版。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var A = window.KG && window.KG.Audio;
  var Sfx = (ZB.Sfx = {});
  var noop = function () {};

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  if (!A) {                      // 音のエンジンが読めなくてもゲームは動かす
    ['init', 'start', 'key', 'strike', 'armor', 'miss', 'hint', 'reveal', 'omamori', 'omamoriBack', 'ikioi', 'bossIn', 'bossDown',
      'rushStart', 'meteor', 'rushEnd', 'genIn', 'stun', 'stomp', 'finisher', 'starLand', 'oshikura', 'kuzure', 'count', 'best', 'retry',
      'bgmStart', 'bgmLevel', 'bgmMode', 'bgmStop', 'step'].forEach(function (k) { Sfx[k] = noop; });
    return;
  }

  var ROOT = 'D5';
  var SCALE = 'yo';              // 陽音階（レ ミ ソ ラ シ）

  Sfx.init = function (profile) {
    try {
      A.setVolume(profile && profile.settings ? profile.settings : { sfx: 1, bgm: 1 });
      KG.Platform.onPause(A.pauseAll);
      KG.Platform.onResume(A.resumeAll);
    } catch (e) { /* 音なしで続行 */ }
  };

  // ------------------------------------------------------------ 太鼓の部品
  // iPad のスピーカーは 150Hz より下がほとんど出ない。サインの低音（150→45Hz）は実機では聞こえないので、
  // 三角波（倍音が 150〜400Hz に乗る）の胴鳴り＋皮を打つ「カッ」（3kHz より上）で作る。
  // 測った値：150Hz 未満 2%・150〜400Hz 71%・1.5kHz 以上 17%・立ち上がり 1.7ms・70ms で −20dB
  function don(p, delay, tag) {
    A.tone({ type: 'triangle', freq: 235 - 20 * p, slideTo: 92, slideTime: 0.07 + 0.02 * p, dur: 0.01, attack: 0.001, release: 0.1 + 0.08 * p,
      vol: 0.22 + 0.09 * p, drive: 0.3, priority: 0.6, delay: delay || 0, tag: 'don' + (tag || '') });
    A.noise({ dur: 0.003, attack: 0.0005, release: 0.04 + 0.02 * p, vol: 0.26 + 0.12 * p, delay: delay || 0,
      filter: { type: 'highpass', freq: 3200 }, tag: 'dk' + (tag || '') });
  }
  function whoosh(p, delay) {
    A.noise({ color: 'pink', dur: 0.05, attack: 0.02, release: 0.1 + 0.06 * p, vol: 0.24 + 0.12 * p, delay: delay || 0,
      filter: { type: 'bandpass', freq: 500, slideTo: 3200, slideTime: 0.12, q: 1.6 }, pan: 0.4, panTo: -0.5, tag: 'wh' });
  }

  // ------------------------------------------------------------ タイトルのタップ
  Sfx.start = function () {
    A.unlock();
    // 太鼓のロール → ドン
    for (var i = 0; i < 6; i++) A.tom({ freq: 150, vol: 0.22 + i * 0.05, delay: i * 0.07, dur: 0.12 });
    don(1, 0.46, 's');
    A.crash({ vol: 0.2, delay: 0.46 });
    A.phrase('D5 A5 D6!', { bpm: 200, div: 2, inst: { preset: 'koto', vol: 0.3 }, delay: 0.46, reverb: 0.2 });
  };

  // ------------------------------------------------------------ 打っている間（チャージ：ド→ミ→ソ）
  Sfx.key = function (i) {
    A.key(i, { root: ROOT });
    A.tone({ type: 'triangle', freq: 300 + i * 90, slideTo: 420 + i * 140, slideTime: 0.07, dur: 0.03, attack: 0.004, release: 0.06, vol: 0.05, tag: 'chg' });
  };

  // ------------------------------------------------------------ 一撃
  // o = { rank:'S'|'A'|'B'（速さ。S は鈴の高音がつく）, tier: 0〜3（技の大きさ。倒す数で決まる）, combo（連続正解。鐘が五音音階を上がる）,
  //       n（倒した数）, shape:'sweep'|'thrust'|'triple'|'quake', small, heavy }
  // 形は shared/audio.js の「手応えの条件」に合わせる：立ち上がり 5ms 以内／頭の 60ms にドッ（150〜400Hz）とパシッ（1.5kHz 以上）／
  // 0.15〜0.4 秒で −20dB。重ねた素の和が大きいとリミッタでつぶれるので、大きい段ほど1つずつの音量は下げる
  var POWER = [0.3, 0.55, 0.8, 1];
  var HITVOL = [0.9, 0.9, 0.84, 0.76];
  Sfx.strike = function (o) {
    if (o.small) {               // 答えを見て打ったときの小突き
      A.hit({ kind: 'pop', power: 0.1, tone: false, vol: 0.7 });
      return;
    }
    var tier = o.tier == null ? 1 : clamp(o.tier, 0, 3), p = POWER[tier], hv = HITVOL[tier] * (o.heavy ? 0.85 : 1);   // よろいの音と重なる分を引く
    var hitOpt = { power: p, combo: o.combo || 0, root: ROOT, scale: SCALE, octaves: 2, vol: hv };
    A.duck(tier >= 2 || o.heavy ? 0.75 : 0.5, 0.22);
    don(o.heavy ? 1 : p);
    switch (o.shape) {
      case 'thrust':
        whoosh(p);
        hitOpt.kind = 'slash';
        A.hit(hitOpt);
        break;
      case 'triple':
        hitOpt.kind = 'slash';
        A.hit(hitOpt);
        A.hit({ kind: 'slash', power: p * 0.8, tone: false, vol: 0.6, delay: 0.075 });
        A.hit({ kind: 'slash', power: p, tone: false, vol: 0.7, delay: 0.15 });
        break;
      case 'quake':
        hitOpt.kind = 'punch';
        hitOpt.vol = hv * 0.85;
        A.hit(hitOpt);
        A.noise({ color: 'pink', dur: 0.04, attack: 0.004, release: 0.16 + 0.1 * p, vol: 0.16 + 0.07 * p,
          filter: { type: 'bandpass', freq: 520, slideTo: 190, slideTime: 0.22, q: 0.8 }, tag: 'qk' });
        break;
      default:
        hitOpt.kind = 'slash';
        A.hit(hitOpt);
    }
    // 1体ごとの「ポ」が連なって音階を駆け上がる（多いほど長く高い）。一撃より小さく、0.4 秒までに終える
    var cnt = clamp(Math.round((o.n || 12) / 5) + 3, 4, 11);
    A.run(ROOT, cnt, 0.028, { preset: 'marimba', scale: SCALE, vol: 0.07 + 0.03 * p, cresc: 0.4, delay: 0.06, priority: 0.2 });
    if (o.rank === 'S') {        // しんそく：鈴の高音
      A.note('D7', { preset: 'chime', vol: 0.1, delay: 0.03, reverb: 0.25 });
      A.note('A7', { preset: 'chime', vol: 0.08, delay: 0.1, reverb: 0.25 });
    }
    if (tier >= 3) A.crash({ vol: 0.06, dur: 0.3 });
    if (o.heavy) A.crash({ vol: 0.08, dur: 0.6 });
  };

  // 武将のよろい：「ガキーン、パリーン」
  Sfx.armor = function () {
    A.tone({ type: 'sine', freq: 1245, dur: 0.01, attack: 0.001, release: 0.5, vol: 0.2, fm: { ratio: 1.41, index: 4.5, decay: 0.3 }, reverb: 0.25, tag: 'gk' });
    A.tone({ type: 'sine', freq: 830, dur: 0.01, attack: 0.001, release: 0.3, vol: 0.12, fm: { ratio: 2.76, index: 3, decay: 0.15 }, tag: 'gk2' });
    A.noise({ dur: 0.02, attack: 0.001, release: 0.28, vol: 0.26, delay: 0.13, filter: { type: 'highpass', freq: 4800 }, tag: 'pr' });
    A.arp(['B6', 'A6', 'E6', 'D6', 'A5'], 0.035, { preset: 'bell', vol: 0.1, delay: 0.14, reverb: 0.3 });
  };

  // ------------------------------------------------------------ ミス・助け
  Sfx.miss = function () {       // 「コツン」と武器がはじかれる。ブザーは鳴らさない
    A.miss({ vol: 0.7 });
    A.tone({ type: 'triangle', freq: 540, slideTo: 330, slideTime: 0.04, dur: 0.008, attack: 0.001, release: 0.05, vol: 0.16, tag: 'kt' });
    A.noise({ dur: 0, attack: 0.0005, release: 0.02, vol: 0.12, filter: { type: 'bandpass', freq: 1800, q: 2 }, tag: 'kt2' });
  };
  Sfx.hint = function () { A.ui('select'); };
  Sfx.reveal = function () { A.arp(['A5', 'E5'], 0.09, { preset: 'marimba', vol: 0.2 }); };
  Sfx.omamori = function () {    // パリン
    A.noise({ dur: 0.01, attack: 0.001, release: 0.22, vol: 0.32, filter: { type: 'highpass', freq: 5200 }, tag: 'om' });
    A.arp(['E7', 'B6', 'G6', 'E6'], 0.04, { preset: 'bell', vol: 0.14, reverb: 0.3 });
  };
  Sfx.omamoriBack = function () { A.arp(['E6', 'G6', 'B6', 'E7'], 0.05, { preset: 'chime', vol: 0.13, reverb: 0.3 }); };

  // ------------------------------------------------------------ いきおい・幕
  Sfx.ikioi = function (level) {
    A.run(ROOT, 3 + level, 0.05, { preset: 'koto', scale: SCALE, vol: 0.22, cresc: 0.5, delay: 0.12, skip: 2, reverb: 0.2 });
    A.tom({ freq: 200, vol: 0.4, delay: 0.12 });
  };
  Sfx.bossIn = function () {
    A.duck(0.8, 0.9);
    don(1, 0, 'b1'); don(1, 0.3, 'b2'); don(1, 0.6, 'b3');
    A.phrase('D3! - A2 - | D3! - - -', { bpm: 150, div: 2, inst: { preset: 'brass', vol: 0.26 }, delay: 0.05, reverb: 0.2 });
  };
  Sfx.bossDown = function () {
    A.duck(0.7, 0.9);
    A.noise({ color: 'pink', dur: 0.08, attack: 0.002, release: 0.6, vol: 0.36, drive: 0.4, filter: { type: 'lowpass', freq: 2800, slideTo: 260, slideTime: 0.5, q: 1 }, reverb: 0.2, tag: 'bd' });
    don(1, 0, 'bd');
    A.run('D5', 12, 0.045, { preset: 'bell', scale: SCALE, vol: 0.16, cresc: 0.6, delay: 0.15, reverb: 0.3 });
    A.phrase('A4 D5 F#5 | A5+D6! - - .', { bpm: 190, div: 2, inst: { preset: 'brass', vol: 0.26, attack: 0.008 }, delay: 0.25, reverb: 0.25 });
  };
  Sfx.rushStart = function () {
    A.run('D5', 11, 0.035, { preset: 'bell', scale: SCALE, vol: 0.18, cresc: 0.6, reverb: 0.3 });
    A.crash({ vol: 0.24, delay: 0.3 });
    don(1, 0.3, 'r');
  };
  Sfx.meteor = function (combo, n) {
    A.duck(0.4, 0.15);
    A.tone({ type: 'sine', freq: 2300, slideTo: 520, slideTime: 0.16, dur: 0.1, attack: 0.003, release: 0.08, vol: 0.12, pan: 0.5, panTo: -0.3, tag: 'mt' });
    A.hit({ kind: 'zap', power: 0.7, combo: combo || 0, root: ROOT, scale: SCALE, octaves: 2 });
    don(0.6, 0.1, 'm');
    A.run('A5', clamp(Math.round((n || 30) / 5), 5, 10), 0.035, { preset: 'marimba', scale: SCALE, vol: 0.13, cresc: 0.5, delay: 0.12, priority: 0.2 });
  };
  Sfx.rushEnd = function (best) {
    A.phrase(best ? 'D5 F#5 A5 | D6+F#6+A6! - - .' : 'A5 F#5 | D5+A5! - .', { bpm: 180, div: 2, inst: { preset: 'koto', vol: 0.3 }, reverb: 0.25 });
    A.crash({ vol: 0.16 });
  };
  Sfx.genIn = function () {
    A.duck(1, 1.1);
    don(1, 0.25, 'g1'); don(1, 0.6, 'g2'); don(1, 0.78, 'g3'); don(1, 0.96, 'g4');
    A.phrase('D3+A3! - - - | C3+G3! - D3+A3! -', { bpm: 132, div: 2, inst: { preset: 'brass', vol: 0.28 }, delay: 0.25, reverb: 0.25 });
    A.noise({ color: 'pink', dur: 0.5, attack: 0.3, release: 0.5, vol: 0.16, filter: { type: 'bandpass', freq: 320, q: 0.7 }, tag: 'gn' });
  };
  Sfx.stomp = function () { don(0.2, 0, 'st'); };   // 武将の足ぶみ（一騎打ちの間の、静かな緊張）
  Sfx.stun = function () { A.arp(['E6', 'G6', 'E6', 'G6', 'B6'], 0.07, { preset: 'bell', vol: 0.13, reverb: 0.2 }); };
  Sfx.finisher = function () {
    A.duck(0.9, 1.6);
    don(1, 0, 'f');
    A.hit({ kind: 'slash', power: 1, combo: 9, root: ROOT, scale: SCALE, vol: 0.85 });
    A.noise({ color: 'pink', dur: 0.1, attack: 0.002, release: 0.9, vol: 0.4, drive: 0.4, filter: { type: 'lowpass', freq: 3200, slideTo: 240, slideTime: 0.8, q: 1 }, reverb: 0.3, delay: 0.22, tag: 'fx' });
    A.noise({ color: 'pink', dur: 0.03, attack: 0.001, release: 0.3, vol: 0.5, filter: { type: 'bandpass', freq: 2200, slideTo: 350, slideTime: 0.28, q: 0.7 }, delay: 0.22, tag: 'fx2' });
    A.crash({ vol: 0.3, delay: 0.22, dur: 1.4 });
    A.run('D5', 16, 0.06, { preset: 'bell', scale: SCALE, vol: 0.17, cresc: 0.5, delay: 0.4, reverb: 0.35 });
    A.phrase('D5 . A4 D5 | F#5 . A5 . | D6+F#6+A6! - - - | - - . .', { bpm: 170, div: 2, inst: { preset: 'brass', vol: 0.3, attack: 0.008 }, delay: 0.95, reverb: 0.3 });
    don(1, 0.95 + 60 / 170 * 4, 'f2');
  };

  // ------------------------------------------------------------ 星
  var STAR_NOTES = ['D6', 'A6', 'B6', 'D7', 'E7', 'A6', 'G6', 'B6', 'D7', 'A6', 'E6', 'B6'];
  var starAt = 0, starI = 0;
  Sfx.starLand = function () {   // 星が空に着くたびの「キラン」。同じ音は 55ms に1回まで
    var t = performance.now();
    if (t - starAt < 55) return;
    starAt = t;
    A.note(STAR_NOTES[starI++ % STAR_NOTES.length], { preset: 'chime', vol: 0.06, decay: 0.3, release: 0.3, reverb: 0.2, priority: 0, tag: 'st' });
  };

  Sfx.oshikura = function () {
    for (var i = 0; i < 4; i++) A.hit({ kind: 'pop', power: 0.3, tone: false, vol: 0.6, delay: i * 0.09 });
  };
  Sfx.kuzure = function () {
    A.run('D5', 10, 0.04, { preset: 'koto', scale: SCALE, vol: 0.2, cresc: 0.5, reverb: 0.2 });
    don(0.8, 0, 'k');
  };

  // ------------------------------------------------------------ 結果
  Sfx.count = function (i, last) {   // カウントアップ：音程が上がっていく
    if (last) {
      A.chord(['D6', 'F#6', 'A6'], { preset: 'bell', vol: 0.3, reverb: 0.3 });
      A.tom({ freq: 180, vol: 0.4 });
      return;
    }
    A.note(A.ladder(i, { root: 'D5', scale: SCALE, octaves: 2 }), { preset: 'marimba', vol: 0.14, priority: 0 });
  };
  Sfx.best = function () {
    A.phrase('D5 F#5 A5 D6 | F#6+A6+D7! - - .', { bpm: 190, div: 2, inst: { preset: 'brass', vol: 0.28, attack: 0.008 }, reverb: 0.3 });
    A.arp(['A6', 'D7', 'F#7', 'A7'], 0.06, { preset: 'bell', vol: 0.11, delay: 0.7, reverb: 0.4 });
  };
  Sfx.retry = function () { A.ui('ok'); don(0.7, 0.05, 'rt'); };

  // ------------------------------------------------------------ BGM
  var bgm = null;
  var mode = 'battle';
  var ikioi = 0;
  var BPM = { battle: 126, duel: 112, rush: 152, gen: 138, calm: 100 };
  var LAYER = [0, 1, 2, 3, 3];   // いきおい → 鳴らす層

  function def() {
    return {
      bpm: BPM.battle, div: 4, vol: 0.36,
      tracks: {
        don: { inst: 'kick', layer: 0, vol: 0.62,
          pat: 'x...x...x..x..x.|x...x...x..x.x..|x...x...x..x..x.|x..x..x.x.x.x.xx' },
        ka: { inst: function (ev) { A.tom({ freq: 250, vol: 0.2 * ev.vel, dur: 0.09, pan: 0.25 }); }, layer: 0,
          pat: '..o...o...o...o.|..o...o...o..o..|..o...o...o...o.|..o...o......o..' },
        chappa: { inst: 'hat', layer: 1, vol: 0.9, pan: -0.25,
          pat: 'x.oox.oox.oox.oo|x.oox.oox.ooxoxo|x.oox.oox.oox.oo|x.oox.ooxoxoxoxo' },
        bass: { inst: 'bass', layer: 1, vol: 0.8,
          notes: 'D2 . . D2 . . A1 . D2 . . D2 . B1 A1 . | G1 . . G1 . . D2 . G1 . . G1 . A1 B1 . | ' +
                 'D2 . . D2 . . A1 . D2 . . D2 . B1 A1 . | A1 . . A1 . . E2 . A1 . A1 . B1 . A1 .' },
        koto: { inst: { preset: 'koto', vol: 0.34 }, layer: 2, stride: 2, pan: -0.15, reverb: 0.15,
          notes: 'D5 . A4 B4 D5 . E5 D5 | B4 . G4 A4 B4 - A4 . | D5 . E5 G5 A5 . G5 E5 | D5 E5 D5 B4 A4 - - .' },
        fue: { inst: { preset: 'flute', vol: 0.2 }, layer: 3, stride: 4, pan: 0.2, reverb: 0.2,
          notes: 'A5 - B5 - | G5 - E5 - | A5 - D6 B5 | A5 - - .' },
        kira: { inst: { preset: 'bell', vol: 0.09 }, layer: 3, stride: 2, pan: 0.4, reverb: 0.3,
          notes: '. . D6 . . . A6 . | . . B6 . . . G6 . | . . D7 . . . A6 . | . B6 . A6 . D7 . .' },
      },
    };
  }

  function applyLevel(fade) {
    if (!bgm) return;
    var lv = mode === 'duel' || mode === 'calm' ? 0 : mode === 'rush' ? 3 : LAYER[clamp(ikioi, 0, 4)];
    bgm.setLevel(lv, fade == null ? 0.4 : fade);
  }

  Sfx.bgmStart = function () {
    try {
      if (bgm) bgm.stop(0.05);
      bgm = A.seq(def());
      mode = 'battle';
      ikioi = 0;
      applyLevel(0);
      bgm.start({ fadeIn: 0.1 });
    } catch (e) { bgm = null; }
  };
  Sfx.bgmLevel = function (n) { ikioi = n | 0; applyLevel(0.4); };
  Sfx.bgmMode = function (m) {
    if (!bgm) return;
    mode = m;
    try {
      bgm.setBpm(BPM[m] || BPM.battle, 0.4);
      applyLevel(0.3);
    } catch (e) { /* 続行 */ }
  };
  Sfx.bgmStop = function (fade) {
    if (!bgm) return;
    try { bgm.stop(fade == null ? 0.4 : fade); } catch (e) { /* 続行 */ }
    bgm = null;
  };
  // 群れの足音（次の拍で鳴る太鼓の合いの手）。BGM が鳴っていれば拍に合わせる
  Sfx.step = function () {
    var at;
    try { at = bgm ? bgm.nextTime(bgm.div) : null; } catch (e) { at = null; }
    if (at != null) A.tom({ freq: 130, vol: 0.34, at: at, dur: 0.2 });
    else A.tom({ freq: 130, vol: 0.34, delay: 0.25, dur: 0.2 });
  };
})();
