/*
 * ズバッと！ほしがえし — 効果音（一撃・キー・助け・場面・にげ武将・結果・地図）。ゲーム本体は ZB.Sfx.xxx() で呼ぶ。
 * BGM（曲と、いきおい・幕ごとの切りかえ）は sfx-bgm.js。部品は KG.Audio（shared/audio.js）。
 * 鳴らせないときの呼び出しはエンジンが黙って捨てるので、ここでは ready を見ない。音量のつまみは tune.js の snd。
 *
 * 音づくりの決まり（耳では聞けないので、KG.Audio.render で描いて数字とスペクトログラムで確かめている）：
 *   - 太鼓は「皮（高さが落ちる三角波）＋胴（150〜250Hz にとどまる音）＋ばちのカッ」。iPad のスピーカーは 150Hz より下が
 *     ほとんど出ないので、重さは低さではなく「150〜400Hz がどれだけ長く・厚く鳴るか」で出す。
 *   - 一撃は4段（小・中・大・特大）で、太鼓の大きさ・斬撃の長さ・鐘の数・あとを引く長さ・BGM の下げ方が変わる。
 *     速さランクは「きらきら」（S＝鈴、A＝高い鐘1つ）にだけ効く：しんそくでも、軽い問題は軽い音のまま（毎回最大にしない）。
 *   - 高さのある音（キー・鐘・星・ジングル）は、いま鳴っている曲の調（Sfx.tone。sfx-bgm.js が国ごとに決める）に合わせる。
 *   - 一撃の形は「手応えの条件」（立ち上がり 5ms 以内／頭の 60ms に 150〜400Hz と 1.5kHz 以上／0.15〜0.4 秒で −20dB）を守る。
 *   - 合図（いきおい・おしかえした・おうかん・おだい・新記録）が同じ一撃に重なったら、順番に鳴らす（cue）。きらきらのてっぺんは 3.1kHz まで（hi）。
 *   - ミス・助け・にげ武将は責めない音：低くやわらかい木の音、下がるだけの短い音。ブザーは使わない。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var A = window.KG && window.KG.Audio;
  var Sfx = (ZB.Sfx = {});
  var noop = function () {};

  // 音のエンジンや sfx-bgm.js が読めなくてもゲームは動かす（呼ばれる名前は全部、空で置いておく）
  ['init', 'start', 'key', 'keyOff', 'unleash', 'strike', 'armor', 'miss', 'hint', 'assist', 'reveal', 'ikioi', 'bossIn', 'bossDown',
    'rushStart', 'meteor', 'rushEnd', 'genIn', 'stun', 'stomp', 'finisher', 'starLand', 'kuzure', 'count', 'best', 'retry',
    'bgmStart', 'bgmLevel', 'bgmMode', 'bgmStop', 'step', 'nigeIn', 'flee', 'nigeWin', 'meleeIn', 'tame', 'warm',
    'rushLast', 'danger', 'pushBack', 'crown', 'odai', 'lap',
    'waveIn', 'stepIn', 'held', 'pinch', 'lamp', 'reverse', 'lastIn', 'lastWin', 'lost', 'lit', 'strongIn', 'heatUp', 'threatWait', 'threat', 'threatBeat', 'flagDown', 'flagUp', 'waza', 'wazaReady', 'chip', 'rule', 'wake',
    'kiwa', 'dodge', 'pickIn', 'pickOn', 'lordLand', 'lordReact', 'taunt', 'gateDown', 'gateCrack', 'gateBreak', 'go', 'enter', 'pick', 'page', 'locked', 'took', 'unlock', 'daily', 'wear', 'hero', 'poke', 'friend', 'naoOk', 'naoDone'].forEach(function (k) { Sfx[k] = noop; });
  if (!A) return;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  // tune.js の snd（音量のつまみ）。無ければ既定
  function sn(k, d) { var s = ZB.Tune && ZB.Tune.snd; return s && s[k] != null ? s[k] : d; }
  function rv(x) { return x * sn('reverb', 1); }             // リバーブの量（snd.reverb を 0 にすると使わない＝実機で重いとき）

  // ------------------------------------------------------------ 調（いまの曲の主音と音階。sfx-bgm.js が国ごとに書きかえる）
  var KY = (Sfx.tone = { root: 74, scale: A.SCALES.yo, shift: 0 });   // root = 主音（オクターブ5の MIDI 番号。74 = D5）
  // 音階の d 番目の音（0 = 主音、5 = 1オクターブ上。負も可）。oct = オクターブずらし
  function nt(d, oct) { return A.degree(KY.root + KY.shift + 12 * (oct || 0), KY.scale, d); }
  var NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function nn(m) { return NN[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }
  // 度数で書いたフレーズ（'0 2 3 | 5+8! - .'）を、いまの調の音名にして鳴らす。o.oct = オクターブずらし。ほかは A.phrase と同じ
  function ph(src, o) {
    var toks = src.replace(/\|/g, ' ').trim().split(/\s+/), i, t, acc, oct = (o && o.oct) || 0;
    for (i = 0; i < toks.length; i++) {
      t = toks[i];
      if (t === '.' || t === '-') continue;
      acc = /[!?]$/.test(t) ? t.slice(-1) : '';
      toks[i] = (acc ? t.slice(0, -1) : t).split('+').map(function (x) { return nn(nt(parseInt(x, 10), oct)); }).join('+') + acc;
    }
    return A.phrase(toks.join(' '), o);
  }
  function degs(list, oct) { return list.map(function (d) { return nt(d, oct); }); }
  // コンボ → 音階の何番目か（2オクターブ上がりきったら、上の1オクターブをくり返す）
  function ladder(n) { var L = KY.scale.length, top = 2 * L, d = Math.max(0, n | 0); return d > top ? top - L + 1 + ((d - top - 1) % L) : d; }
  function bell(m, v, d, pre, rev, tail) {                 // tail = 余韻の秒数（省くと音色のまま）
    while (m > 100) m -= 12;                               // 高すぎる鐘は耳に痛いので、オクターブ下げる
    var o = { preset: pre || 'bell', vol: v, delay: d || 0, reverb: rv(rev == null ? 0.2 : rev), priority: 0.3 };
    if (tail) { o.decay = tail; o.release = tail; }
    A.note(m, o);
  }

  // 重ねる きらきらのフレーズ。てっぺんが 3.1kHz（MIDI 103）をこえる調では、全体を1オクターブ下げる（上がっていく形は そのまま。4〜5kHz の鐘が続くと耳に痛い）
  function hi(list) { var a = degs(list), m = Math.max.apply(null, a), d = 0; while (m - d > 103) d += 12; return a.map(function (x) { return x - d; }); }

  // ------------------------------------------------------------ 合図の交通整理（いきおい・おしかえした・おうかん・おだい・新記録）
  // 同じ一撃で2つ3つ重なることがある。どれも同じ高さの短いフレーズなので、同時に鳴らすと どれか分からず、声の上限（28）にも当たる：前の合図が終わってから鳴らす
  var cueEnd = -9, relAt = -9, ikAt = -9, finAt = -9, tookAt = -9, hitAt = -9, emptyAt = -9, armorAt = -9, wazaAt = -9, upAt = -9;       // 前の合図が終わる時刻／星の玉・いきおい・とどめ・国とり・一撃・群れを からっぽにした一撃・よろい・必殺技・はたが もどった を さいごに鳴らした時刻
  function cue(min, len) {                                 // min = いつもの遅れ、len = フレーズの長さ。戻り値 = 何秒後に鳴らすか
    var t = A.now(), d = Math.max(min, cueEnd - t);
    if (!(d < 1.3)) d = min;                               // 時計が巻きもどったとき（音の作り直し）は待たない
    cueEnd = t + d + len;
    return d;
  }
  function same(at) { var g = A.now() - at; return g >= 0 && g < 0.06; }      // 同じ瞬間に鳴らした音か
  // 正解の一撃の「ザシュッ、ドン」を、まるごと聞かせる：つぎの幕・来るぞ・武将の登場は、いつも一撃の 0.09 秒あとに頼まれる（実走 21 回中 21 回）。
  // そのまま鳴らすと、合図の太鼓が 一撃の余韻をふんでしまい、声の上限（28）にも当たる。一撃から sec 秒たつまで待たせる（絵は待たない）
  function room(sec) { var g = A.now() - hitAt; return g >= 0 && g < sec ? sec - g : 0; }
  // 幕の切りかわり（武将・大乱戦・流星タイム）は、さらに「そうくずれ」「うちとったり」などの合図が おわるのも待つ（0.5 秒まで）。2つの曲が重なると、どちらも聞きとれない
  function turn(sec) { var c = cueEnd - A.now(); return Math.max(room(sec), c > 0 && c < 1.3 ? Math.min(0.5, c) : 0); }
  Sfx._reset = function () { if (Sfx.pulse) Sfx.pulse(false); cueEnd = relAt = ikAt = finAt = tookAt = hitAt = emptyAt = armorAt = wazaAt = upAt = -9; };         // 検査用（オフライン描画のたびに時計が はじめに もどる）

  Sfx.init = function (profile) {
    try {
      A.setVolume(profile && profile.settings ? profile.settings : { sfx: 1, bgm: 1 });
      A.setMaxVoices(sn('maxSfx', 28), sn('maxBgm', 20));
      KG.Platform.onPause(A.pauseAll);
      KG.Platform.onResume(A.resumeAll);
    } catch (e) { /* 音なしで続行 */ }
  };

  // ------------------------------------------------------------ 太鼓の部品（sfx-bgm.js も使う：Sfx.kit）
  // 和太鼓。size 0（しめ太鼓の「テン」）〜 1（大太鼓の「ドォン」）、v = 強さ、d = 何秒後か、pr = priority（BGM からは渡さない）
  function taiko(size, v, d, pr, tag) {
    var s = clamp(size, 0, 1), f = 262 - 62 * s, fb = 212 - 40 * s, t = tag || '';
    d = d || 0;
    // 皮：打った瞬間から高さが落ちる「ド」
    A.tone({ type: 'triangle', freq: f, slideTo: f * (0.72 - 0.3 * s), slideTime: 0.05 + 0.05 * s, dur: 0.008, attack: 0.001, release: 0.1 + 0.3 * s,
      vol: v * (0.25 + 0.07 * s), drive: 0.3, jitter: 20, priority: pr, delay: d, tag: 'tk' + t });
    // 胴：150〜250Hz にとどまる「ォン」（大きい太鼓ほど長く、強い）。小さなスピーカーで聞こえる重さは、ここで決まる
    if (s >= 0.3) A.tone({ type: 'sine', freq: fb, slideTo: fb * 0.85, slideTime: 0.22, dur: 0.012, attack: 0.003, release: 0.1 + 0.78 * s * s,
      vol: v * 0.21 * s, drive: 0.25, priority: pr, delay: d, tag: 'tb' + t });
    // ばちの「カッ」
    A.noise({ dur: 0.003, attack: 0.0005, release: 0.03 + 0.03 * s, vol: v * (0.22 + 0.12 * s), filter: { type: 'highpass', freq: 2600 }, priority: pr, delay: d, tag: 'tc' + t });
  }
  // ふちを打つ「カッ」（木の音）
  function ka(v, d, pr, tag) {
    A.tone({ type: 'triangle', freq: 1180, slideTo: 960, slideTime: 0.02, dur: 0, attack: 0.0005, release: 0.05, vol: v * 0.17, priority: pr, delay: d || 0, tag: 'ka' + (tag || '') });
    A.noise({ dur: 0, attack: 0.0005, release: 0.02, vol: v * 0.24, filter: { type: 'highpass', freq: 2400 }, priority: pr, delay: d || 0, tag: 'kb' + (tag || '') });
  }
  // 斬撃「ザシュッ」。p = 大きさ 0〜1、dir = 左右の向き（1 = 右から左へ）
  function slash(p, v, d, dir, tag) {
    A.noise({ dur: 0.02 + 0.02 * p, attack: 0.002, release: 0.07 + 0.1 * p, vol: v * (0.27 + 0.17 * p), jitter: 150, delay: d || 0, priority: 0.5,
      filter: { type: 'bandpass', freq: 1000, slideTo: 6000 + 2000 * p, slideTime: 0.055 + 0.035 * p, q: 1.1 }, pan: 0.35 * dir, panTo: -0.35 * dir, tag: 'sl' + (tag || '') });
    A.noise({ dur: 0.002, attack: 0.0005, release: 0.035, vol: v * (0.22 + 0.1 * p), delay: d || 0, priority: 0.5, filter: { type: 'highpass', freq: 4500 }, tag: 'se' + (tag || '') });
  }
  // 刃の「キン」（調の5度の高い音）
  function kin(p, v, d) {
    A.tone({ type: 'sine', freq: A.freq(nt(3, 2)), dur: 0, attack: 0.001, release: 0.16 + 0.14 * p, vol: v * (0.05 + 0.05 * p), fm: { ratio: 2.76, index: 1.3, decay: 0.08 },
      jitter: 40, delay: d || 0, reverb: rv(0.15), tag: 'kin' });
  }
  // 鈴「シャリン」（しんそく・特別な一撃）
  function suzu(v, d) {
    d = d || 0;
    A.noise({ dur: 0.004, attack: 0.0005, release: 0.1, vol: v * 0.11, delay: d, filter: { type: 'bandpass', freq: 7800, q: 3 }, pan: 0.2, tag: 'sz1' });
    bell(nt(5, 1), v * 0.085, d + 0.02, 'chime', 0.25, 0.3);
    bell(nt(8, 1), v * 0.07, d + 0.09, 'chime', 0.25, 0.3);
  }
  // ほら貝「ブォォ〜」。m = 高さ（MIDI）、len = 長さ
  function hora(m, len, v, d, pr) {
    return A.tone({ type: 'sawtooth', freq: A.freq(m), bend: -2.5, bendTime: 0.22, unison: 2, spread: 9, dur: len, attack: 0.06, release: 0.18, vol: v, delay: d || 0,
      vibrato: { rate: 5, depth: 12, delay: 0.3 }, filter: { freq: 520, peak: 1700, attack: 0.12, decay: 0.5, slideTo: 1100, q: 2 }, reverb: rv(0.2), priority: pr, tag: 'hr' });
  }
  // この一撃に ほかの合図（いきおい・はねかえした・はた・からっぽ）が重なっているか：群れの足音（Sfx.step）は、そのとき鳴らさない
  function busy() { return same(emptyAt) || cueEnd - A.now() > 0.05; }
  Sfx.kit = { taiko: taiko, ka: ka, nt: nt, ph: ph, hora: hora, sn: sn, rv: rv, busy: busy };

  // ------------------------------------------------------------ タイトル・出陣のタップ（音の解錠。太鼓のロールは BGM の前奏が受けもつ）
  Sfx.start = function () {
    A.unlock();
    taiko(0.9, 1, 0, 0.6, 's');
    A.arp(degs([0, 3, 5]), 0.07, { preset: 'koto', vol: 0.26, delay: 0.02, reverb: rv(0.2) });
  };
  Sfx.go = function () {         // しゅつじん！：太鼓とほら貝
    A.unlock();
    taiko(0.9, 1, 0, 0.6, 'g1'); taiko(1, 0.9, 0.17, 0.6, 'g2');
    hora(nt(0, -2), 0.34, 0.2, 0.02, 0.4);
  };
  Sfx.retry = function () {      // もう1回！・つぎへ！
    A.unlock();
    taiko(0.75, 0.95, 0, 0.6, 'r');
    A.arp(degs([3, 5]), 0.07, { preset: 'koto', vol: 0.24, delay: 0.02 });
  };

  // ------------------------------------------------------------ 打っている間（けたごとに 主音 → 4度 → 5度 → オクターブ と上がる）
  var KEY_STEP = [0, 5, 7, 12, 17, 19, 24];
  Sfx.key = function (i) {
    var V = sn('key', 1), f = A.freq(KY.root + KY.shift + KEY_STEP[clamp(i | 0, 0, KEY_STEP.length - 1)]);
    A.tone({ type: 'sine', freq: f, dur: 0, attack: 0.001, release: 0.09, vol: 0.24 * V, fm: { ratio: 4, index: 1.4, decay: 0.03 }, tag: 'ky' });
    A.noise({ dur: 0, attack: 0.0005, release: 0.02, vol: 0.12 * V, filter: { type: 'highpass', freq: 3500 }, tag: 'kn' });
    A.tone({ type: 'triangle', freq: f * 0.5, slideTo: f * 0.75, slideTime: 0.07, dur: 0.03, attack: 0.004, release: 0.06, vol: 0.05 * V, tag: 'kc' });   // 力がたまっていく
  };

  // ミスの直後 0.35 秒に押したキー（判定は受け取らない）：押したことが分かるだけの、小さな木の「コッ」。ふつうのキー（588Hz〜）より低く、iPad のスピーカーで出る 300Hz より上に置く
  Sfx.keyOff = function () { A.tone({ type: 'triangle', freq: 470, slideTo: 370, slideTime: 0.03, dur: 0.012, attack: 0.001, release: 0.055, vol: 0.1 * sn('key', 1), tag: 'ko' }); };

  // ------------------------------------------------------------ 一撃
  // o = { rank:'S'|'A'|'B'（速さ。きらきらだけ変わる）, tier: 0〜3（段。倒す数で決まる＝重さ）, combo（連続正解。鐘が音階を上がる）,
  //       n（倒した数。「ポ」の数）, shape:'sweep'|'thrust'|'triple'|'quake', small（答えを見て打った小突き）,
  //       heavy（武将・にげ武将・総大将のじっくり：よろいの音と重なる）, clear（群れが からっぽになった一撃）, fancy（れんぞくの節目）, weapon:'fude'|'yari'|'uchiwa' }
  var SIZE = [0.12, 0.45, 0.76, 1], POW = [0.15, 0.45, 0.75, 1];
  var rr = 0;
  Sfx.strike = function (o) {
    if (o.small) {               // 答えを見て打ったときの小突き
      A.hit({ kind: 'pop', power: 0.1, tone: false, vol: 0.7 });
      return;
    }
    var tier = clamp(o.tier == null ? 1 : o.tier | 0, 0, 3), heavy = !!o.heavy, p = POW[tier], size = SIZE[tier], shape = o.shape || 'sweep';
    var V = sn('strike', [0.7, 0.8, 0.9, 0.92])[tier] * (heavy ? sn('heavy', 0.62) : 1), dir = (rr++ & 1) ? -1 : 1, i, lit = same(relAt);      // lit = 星の玉を放った一撃：上の鐘は そちらが鳴らす
    hitAt = A.now(); if (o.clear) emptyAt = hitAt;
    var wz = hitAt - wazaAt, over = wz >= 0 && wz < 1.6;      // 必殺技の見せ場の中の正解（つぎの式は もう出ているので、速い子は 0.4〜1.1 秒で答える）：太鼓・斬撃・鐘は そのまま、うしろに続く かざりだけ休む（声の上限で、技の「ドォォン」や一撃が切られないように）
    if (!over || wz > 1.2) A.duck(sn('duck', [0.3, 0.5, 0.7, 0.85])[tier], 0.14 + 0.07 * tier);      // 「ため」の間は、曲を 先に もどさない（技の前の静けさが なくなる）
    // --- 太鼓と斬撃（形ごと）
    if (shape === 'triple') {            // 三連斬り「ドン・カ・ドン」
      taiko(size, V * 0.92, 0, 0.6);
      slash(p * 0.7, V * 0.95, 0, dir, 'a');
      ka(V, 0.075, 0.5, 'm'); slash(p * 0.8, V * 0.7, 0.075, -dir, 'b');
      taiko(Math.max(0, size - 0.15), V * 0.66, 0.15, 0.55, 'c'); slash(p, V * 0.8, 0.15, dir, 'c');
    } else if (shape === 'quake') {      // 地割れ：一段大きい太鼓と、ひびが走る「バキバキ」
      taiko(Math.min(1, size + 0.16), V * 0.9, 0, 0.6);
      A.noise({ dur: 0.003, attack: 0.0005, release: 0.045, vol: V * (0.3 + 0.12 * p), priority: 0.5, filter: { type: 'highpass', freq: 3600 }, tag: 'qc' });
      A.noise({ color: 'pink', dur: 0.03, attack: 0.003, release: 0.14 + 0.16 * p, vol: V * (0.13 + 0.07 * p), priority: 0.5,
        filter: { type: 'bandpass', freq: 560, slideTo: 210, slideTime: 0.24, q: 0.9 }, tag: 'qk' });
      for (i = 0; i < 2 + (tier >> 1); i++) A.noise({ dur: 0.002, attack: 0.0005, release: 0.03, vol: V * (0.26 + 0.06 * p - 0.03 * i), delay: 0.004 + i * (0.045 + 0.01 * tier), jitter: 300,
        filter: { type: 'bandpass', freq: 2600 + 500 * i, q: 1.4 }, pan: 0.3 - 0.3 * i, tag: 'cr' + i });
    } else if (shape === 'thrust') {     // つきぬけ「シュバッ」
      taiko(size, V * 0.94, 0, 0.6);
      A.noise({ color: 'pink', dur: 0.03, attack: 0.004, release: 0.08 + 0.07 * p, vol: V * (0.25 + 0.05 * p), priority: 0.5,
        filter: { type: 'bandpass', freq: 600, slideTo: 3600, slideTime: 0.09, q: 1.6 }, pan: 0.45, panTo: -0.6, tag: 'th' });
      A.noise({ dur: 0.002, attack: 0.0005, release: 0.04, vol: V * (0.26 + 0.1 * p), priority: 0.5, filter: { type: 'highpass', freq: 4200 }, tag: 'se' });
    } else {                             // 横なぎ「ザシュッ」
      taiko(size, V, 0, 0.6);
      slash(p, V, 0, dir);
    }
    if (tier >= 2) ka(V * 1.1, 0.003, 0.5);                                    // 大きい一撃は、ふちの「カッ」で頭がはっきりする
    if (tier >= 3 && shape !== 'triple') taiko(0.86, V * 0.72, 0.09, 0.55, 'f');  // 特大は「ド・ドォン」
    if (tier >= 1 && !lit && !over) kin(p, V);
    // --- 武器の音（一撃の形はくずさない：小さく・高い所に1つ足すだけ）
    if (o.weapon === 'yari') {
      A.tone({ type: 'triangle', freq: 2100, slideTo: 3300, slideTime: 0.05, dur: 0.02, attack: 0.001, release: 0.09, vol: 0.07, pan: 0.2, tag: 'wy' });
      A.noise({ dur: 0.004, attack: 0.0005, release: 0.05, vol: 0.1, filter: { type: 'highpass', freq: 6000 }, tag: 'wy2' });
    } else if (o.weapon === 'uchiwa') {
      A.noise({ color: 'pink', dur: 0.08, attack: 0.03, release: 0.22, vol: 0.12 + 0.05 * p, delay: 0.02,
        filter: { type: 'bandpass', freq: 380, slideTo: 1900, slideTime: 0.26, q: 1.1 }, pan: 0.3, panTo: -0.5, tag: 'wu' });
    }
    // --- ごほうびの鐘（コンボで音階を上がる。段が上がると和音になる）
    var li = ladder(o.combo), bv = V * (0.11 + 0.03 * tier) * (heavy ? 0.8 : 1);
    bell(nt(li), bv, 0);
    if (over) return;
    if (tier >= 1) bell(nt(li + 3), bv * 0.6, 0.045, 'bell', 0.2, 0.2);
    if (tier >= 2 && !lit) bell(nt(li + 5), bv * 0.5, 0.09, 'bell', 0.2, 0.2);
    if (tier >= 3 && !lit) bell(nt(li + 8), bv * 0.4, 0.135, 'bell', 0.3);
    if (o.rank === 'S') suzu(1, 0.03);                    // 速さのきらきら
    else if (o.rank === 'A') bell(nt(5, 1), 0.07, 0.04, 'chime', 0.25, 0.3);
    if (heavy) return;                   // 武将が相手（よろいの音が続く）：群れの「ポ」とシンバルは無し
    // --- 1体ごとの「ポ」が連なって音階を駆け上がる（多いほど長く高い）。一撃より小さく、0.4 秒までに終える
    var metal = same(armorAt);           // つばぜり合いに勝った一撃：よろいの「ガキーン、パリーン」が主役。群れの「ポ」とシンバルは無し（武将への一撃と同じ）
    if (o.clear) { if (!lit && !metal) A.crash({ vol: 0.07, dur: 0.3 }); return; }      // 群れが からっぽになった一撃：このあとの「そうくずれ」の合図が主役（声の数の上限に当てない）
    var cnt = cueEnd - hitAt > 0.05 ? 3 : clamp(Math.round((o.n || 12) / 7) + 3, 4, Math.min(5 + tier, sn('runMax', 8))), st = (rr % 3);      // いきおいが上がった・はねかえした・はたが もどった一撃は、その合図が主役
    if (!metal) for (i = 0; i < cnt; i++) A.note(nt(st + i), { preset: 'marimba', decay: 0.07, release: 0.05, vol: (0.055 + 0.02 * p) * (0.6 + 0.4 * i / cnt), delay: 0.06 + i * 0.03, priority: 0.1, tag: 'po' });
    if (o.fancy) A.arp(degs([5, 7, 8, 10], 1), 0.05, { preset: 'chime', decay: 0.3, release: 0.3, vol: 0.09, delay: 0.16, reverb: rv(0.3), cresc: 0.4, priority: 0.2 });   // れんぞくの節目
    if (lit || metal) return;            // 星の玉の 長いシンバルが鳴る
    if (tier >= 3) A.crash({ vol: 0.075, dur: 0.42 });
    else if (tier === 2) A.crash({ vol: 0.065, dur: 0.22 });
  };

  // 考えている間に たまった星の玉を放つ（p = 段 1〜4）：吸いこむ風 → 着いた所で鐘の和音と、長く尾をひくシンバル。一撃の太鼓と重なるので、低い音は足さない
  // 段が上がるほど、鐘が増えて、シンバルが長くなる（鐘の高さは 2.3kHz まで。それより上は、続くと耳に痛い）
  Sfx.unleash = function (p) {
    var lv = clamp(p | 0, 1, 4), t = A.now(), run = hi([[5, 8], [5, 8, 10], [3, 5, 8, 10], [3, 5, 7, 8, 10]][lv - 1]);
    if (cueEnd > t && cueEnd - t < 1.3) run = run.slice(-2);      // いきおいの かけ上がりと同じ瞬間：鐘は上の2つだけ
    relAt = t;
    A.noise({ color: 'pink', dur: 0.03, attack: 0.05, release: 0.1, vol: 0.12 + 0.03 * lv, filter: { type: 'bandpass', freq: 900, slideTo: 5200, slideTime: 0.13, q: 1.2 }, priority: 0.4, tag: 'ul' });
    A.arp(run, 0.035, { preset: 'bell', vol: 0.12 + 0.015 * lv, delay: 0.12, reverb: rv(0.35), priority: 0.4 });
    A.crash({ vol: 0.07 + 0.025 * lv, delay: 0.12, dur: 0.4 + 0.25 * lv, priority: 0.45 });       // 声の上限に当たっても、この長い尾は切らせない
  };

  // 武将のよろい：「ガキーン、パリーン」。合戦でいちばん重い一撃。金属の「キン」を、太鼓にうもれない高さ（1.2kHz と 2.5kHz）ではっきり
  Sfx.armor = function () {
    armorAt = A.now();
    var over = armorAt - wazaAt >= 0 && armorAt - wazaAt < 1.6;      // 必殺技の見せ場の中：「ガキーン」だけ（strike と同じ理由）
    A.tone({ type: 'sine', freq: 1245, dur: 0.012, attack: 0.001, release: 0.6, vol: 0.22, fm: { ratio: 1.41, index: 4.5, decay: 0.3 }, reverb: rv(0.25), priority: 0.8, tag: 'gk' });
    A.tone({ type: 'sine', freq: 2490, dur: 0.008, attack: 0.001, release: 0.24, vol: 0.12, fm: { ratio: 1.41, index: 2.5, decay: 0.12 }, priority: 0.7, tag: 'gk3' });
    if (over) return;
    if (!same(ikAt)) A.tone({ type: 'sine', freq: 830, dur: 0.01, attack: 0.001, release: 0.3, vol: 0.1, fm: { ratio: 2.76, index: 3, decay: 0.15 }, tag: 'gk2' });
    A.noise({ dur: 0.004, attack: 0.0005, release: 0.05, vol: 0.16, filter: { type: 'highpass', freq: 5200 }, tag: 'gkn' });
    A.noise({ dur: 0.02, attack: 0.001, release: 0.3, vol: 0.2, delay: 0.13, filter: { type: 'highpass', freq: 4800 }, tag: 'pr' });       // パリーン
    A.arp(degs(same(relAt) || same(ikAt) ? [9, 6, 3] : [9, 8, 6, 5, 3], 1), 0.035, { preset: 'bell', vol: 0.11, delay: 0.14, reverb: rv(0.3) });
  };

  // ------------------------------------------------------------ ミス・助け（責めない）
  Sfx.miss = function () {       // 武器が「コツン」とはじかれる。低くやわらかい木の音。ブザーは鳴らさない
    var V = sn('miss', 1), f = A.freq(nt(-2, -1));
    A.tone({ type: 'triangle', freq: f, slideTo: f * 0.84, slideTime: 0.14, dur: 0.09, attack: 0.005, release: 0.12, vol: 0.2 * V, filter: 1000, tag: 'ms' });
    A.tone({ type: 'triangle', freq: 520, slideTo: 330, slideTime: 0.04, dur: 0.008, attack: 0.001, release: 0.05, vol: 0.15 * V, tag: 'kt' });
    A.noise({ dur: 0, attack: 0.0005, release: 0.02, vol: 0.1 * V, filter: { type: 'bandpass', freq: 1800, q: 2 }, tag: 'kt2' });
  };
  // 打ち方の案内（やくぶん！・大きい くらいから！・分数の打ち方）：たずねるような上がる2音。ミスの音とは別もの
  Sfx.hint = function () {
    A.note(nt(1), { preset: 'marimba', vol: 0.24 });
    A.note(nt(3), { preset: 'marimba', vol: 0.22, delay: 0.08 });
  };
  // 固まったときの助け（次に打つキーが光る）：そっと「ポーン」
  Sfx.assist = function () {
    A.note(nt(3), { preset: 'chime', vol: 0.15, decay: 0.4, release: 0.3, reverb: rv(0.2) });
    A.note(nt(5), { preset: 'chime', vol: 0.12, decay: 0.4, release: 0.3, delay: 0.14, reverb: rv(0.2) });
  };
  // 答えと考え方が出る：おりてきて主音に落ち着く3音
  Sfx.reveal = function () { A.arp(degs([3, 1, 0]), 0.1, { preset: 'marimba', vol: 0.22, dur: 0.12 }); };
  // ------------------------------------------------------------ いきおい・幕
  Sfx.ikioi = function (level) {     // いきおいが上がった：琴のかけ上がりと、しめ太鼓「テテン」。BGM の楽器が1つ増える
    var n = 3 + level, list = [], i, d = cue(0.12, 0.045 * n + 0.08);
    ikAt = A.now();
    for (i = 0; i < n; i++) list.push(nt(i * 2 - (level > 2 ? 0 : 1)));
    A.arp(list, 0.045, { preset: 'koto', vol: 0.2, cresc: 0.5, delay: d, reverb: rv(0.2) });
    taiko(0, 0.7, d, 0.3, 'i1'); taiko(0.1, 0.9, d + 0.045 * (n - 1), 0.3, 'i2');
    if (level >= 4) { A.crash({ vol: 0.07, dur: 0.5, delay: d + 0.045 * n }); bell(nt(10), 0.1, d + 0.045 * n, 'chime', 0.3); }
  };
  // 武将の登場：大太鼓ひとつ → ほら貝の名乗り → 静かな緊張（BGM は太鼓だけになる）
  Sfx.bossIn = function () {
    A.after(turn(0.3), function () {
      A.duck(0.8, 1.2);
      taiko(1, 1, 0, 0.6, 'b1');
      hora(nt(0, -2), 0.5, 0.2, 0.06, 0.4);
      hora(nt(3, -2), 0.55, 0.22, 0.6, 0.4);
      taiko(0.8, 0.7, 1.24, 0.5, 'b2'); taiko(1, 1, 1.4, 0.6, 'b3');
    });
  };
  // 武将をたおした：大きな星になって、後ろの群れをボウリングのようになぎ倒す（1秒で終える。すぐ流星タイムが始まる）
  Sfx.bossDown = function () {
    var i, lit = same(relAt) || same(ikAt);
    A.duck(0.7, 0.9);
    cueEnd = Math.max(cueEnd, A.now() + 0.6);              // おだい たっせい は、勝ちどきの和音のあとに
    // 太鼓は一撃（Sfx.strike）が鳴らしている：ここは、くずれる音と勝ちどきだけ（同じ瞬間に声を使いすぎない）
    A.noise({ color: 'pink', dur: 0.06, attack: 0.002, release: 0.5, vol: 0.22, drive: 0.4, filter: { type: 'lowpass', freq: 2800, slideTo: 300, slideTime: 0.45, q: 1 }, reverb: rv(0.2), tag: 'bd' });
    for (i = lit ? 2 : 0; i < 6; i++) A.hit({ kind: 'pop', power: 0.2 + 0.07 * i, tone: false, vol: 0.34, delay: 0.14 + i * 0.075, pan: 0.5 - i * 0.18, priority: 0.2 });   // ごろごろ…
    if (!lit) A.arp(degs([0, 3, 5, 8, 10]), 0.06, { preset: 'bell', vol: 0.12, cresc: 0.6, delay: 0.2, reverb: rv(0.3) });       // 星の玉を放った一撃・いきおいが上がった一撃では、かけ上がる音は そちらが鳴らしている
    ph('3 5 | 5+8+10! - .', { bpm: 230, div: 2, inst: { preset: 'brass', vol: 0.24, attack: 0.008 }, delay: 0.3, reverb: rv(0.25), oct: -1 });
  };
  // 流星タイム（最大の解放）：空が夜になり、星がいっせいに光る。BGM は速く・高く・全部の楽器で（sfx-bgm.js）
  Sfx.rushStart = function () {
    var many = cueEnd > A.now();                           // 「そうくずれ」や いきおいの合図の すぐあと：かけ上がりの音を半分に（同じ長さで上がる）
    A.after(turn(0.24), function () {
      A.duck(0.6, 0.5);
      A.noise({ color: 'pink', dur: 0.2, attack: 0.24, release: 0.12, vol: 0.14, filter: { type: 'bandpass', freq: 900, slideTo: 7000, slideTime: 0.32, q: 0.9 }, pan: -0.5, panTo: 0.5, tag: 'rs' });   // 吸いこまれる風
      A.arp(degs(many ? [0, 2, 4, 6, 8, 10] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), many ? 0.05 : 0.028, { preset: 'bell', decay: 0.16, release: 0.12, vol: 0.15, cresc: 0.6, reverb: rv(0.3) });   // かけ上がり（1音ずつは短く）
      bell(nt(10), 0.12, 0.31, 'bell', 0.3);
      taiko(1, 1, 0.31, 0.6, 'r'); ka(1, 0.31, 0.5, 'r');
      A.crash({ vol: 0.2, delay: 0.31, dur: 0.9 });
      if (!many) suzu(1.3, 0.34);
    });
  };
  // 流星タイムの1発：流れ星が落ちてくる「ヒュッ」→ 光線 →「ドン」→ きらきら。軽く・明るく・つづけて鳴っても重ならない長さ
  // lv = 流星タイムの中で つづいた段（0〜2）：上がるほど太鼓が重くなり、最後はシンバルが付く
  Sfx.meteor = function (combo, n, lv) {
    lv = lv | 0;
    hitAt = A.now();
    var li = ladder(combo), i, dir = (rr++ & 1) ? -1 : 1, wz = hitAt - wazaAt, over = wz >= 0 && wz < 1.6, cnt = over ? 0 : same(ikAt) ? 4 : clamp(Math.round((n || 30) / 6), 5, 8);      // over ＝ 必殺技の見せ場の中（strike と同じ）
    if (!over || wz > 1.2) A.duck(0.4, 0.15);
    A.tone({ type: 'sine', freq: 2600, slideTo: 620, slideTime: 0.13, dur: 0.07, attack: 0.002, release: 0.07, vol: 0.11, pan: 0.5 * dir, panTo: -0.3 * dir, tag: 'mt' });
    A.hit({ kind: 'zap', power: 0.6, tone: false, vol: 0.62 });
    taiko(0.55 + 0.17 * lv, 0.8 + 0.07 * lv, 0.1, 0.55, 'm');
    if (lv === 2) A.crash({ vol: 0.07, delay: 0.1, dur: 0.3 });
    bell(nt(li), 0.15, 0); bell(nt(li + 3), 0.09, 0.045); bell(nt(li + 5), 0.07, 0.09);
    for (i = 0; i < cnt; i++) A.note(nt(3 + i), { preset: 'marimba', decay: 0.1, release: 0.1, vol: 0.075 * (0.6 + 0.4 * i / cnt), delay: 0.12 + i * 0.03, priority: 0.1, tag: 'po' });
  };
  Sfx.rushEnd = function (best) {    // 「12びょうで 7もん！」：自己最高のときだけ はなやかに
    var d = cue(room(0.24), best ? 0.75 : 0.45);           // さいごの1発の「ドン」（0.1 秒）を聞かせてから
    if (best) {
      ph('0 3 5 | 5+8+10! - - .', { bpm: 200, div: 2, inst: { preset: 'koto', vol: 0.26 }, delay: d, reverb: rv(0.25) });
      A.arp(hi([10, 11, 13, 15]), 0.05, { preset: 'chime', vol: 0.12, delay: d + 0.55, reverb: rv(0.35), priority: 0.3 });
      taiko(1, 0.75, d + 0.45, 0.6, 're'); A.crash({ vol: 0.11, delay: d + 0.45 });
    } else {
      ph('5 3 | 0+3! - .', { bpm: 200, div: 2, inst: { preset: 'koto', vol: 0.3 }, delay: d, reverb: rv(0.2) });
      taiko(0.8, 0.75, d + 0.3, 0.6, 're'); A.crash({ vol: 0.07, delay: d + 0.3, dur: 0.5 });
    }
  };
  // ラスト1発（12 秒たって、いま出ている1問が最後）：時計が止まる「キーン…」。せかさない音
  Sfx.rushLast = function () {
    bell(nt(8), 0.13, 0, 'chime', 0.35, 0.6); bell(nt(10), 0.1, 0.09, 'chime', 0.35, 0.6);
    A.noise({ color: 'pink', dur: 0.1, attack: 0.12, release: 0.3, vol: 0.09, filter: { type: 'bandpass', freq: 3000, slideTo: 900, slideTime: 0.4, q: 1 }, tag: 'rl' });
  };
  // 「来るぞ」の太鼓。first = 来た瞬間（ドドン）／あとは だんだん速くなる鼓動（war.js が間を決める）。高い警告音は使わない
  Sfx.danger = function (first) {
    var d = Sfx.beat && !first ? Sfx.beat(2) : 0;
    if (first) { taiko(0.75, 0.8, 0, 0.5, 'dg'); taiko(0.85, 0.95, 0.13, 0.5, 'dg2'); A.tone({ type: 'triangle', freq: 170, slideTo: 230, slideTime: 0.4, dur: 0.3, attack: 0.08, release: 0.2, vol: 0.1, drive: 0.2, tag: 'dgt' }); }
    else { taiko(0.55, 0.6, d, 0.3, 'dg'); taiko(0.4, 0.42, d + 0.16, 0.3, 'dg2'); }
  };
  // 突撃・大技が はじまった。大技（boss）は、力をためる うなりが 上がっていく
  Sfx.threat = function (kind) {
    var n = cueEnd - A.now() > 0.2 ? 4 : 6;                // はたが もどった・いきおいが上がった合図の尾と重なるときは、足音を少なく
    A.after(room(0.3), function () {
      Sfx.danger(true);
      if (kind === 'boss') {
        hora(nt(0, -2), 0.5, 0.2, 0.02, 0.4);
        A.tone({ type: 'sawtooth', freq: 210, slideTo: 520, slideTime: 1.1, dur: 0.9, attack: 0.2, release: 0.3, vol: 0.07, filter: { freq: 700, slideTo: 1900, slideTime: 1, q: 1.5 }, delay: 0.1, tag: 'thr' });
      } else for (var i = 6 - n; i < 6; i++) taiko(0.2, 0.42 + 0.05 * i, 0.26 + i * 0.075, 0.25, 'thc' + i);      // どどどど
    });
  };
  // 鼓動は曲の 16 分音符に合わせる（war.js の間は その子の速さで決まるので、そのまま鳴らすと 曲の太鼓と ばらばらの「ドコドコ」になる）
  Sfx.threatBeat = function (k) {
    var d = Sfx.grid ? Sfx.grid(0) : 0, e = Sfx.grid ? Sfx.grid(0.3) : 0.3;
    taiko(0.42 + 0.3 * k, 0.5 + 0.35 * k, d, 0.3, 'tbt'); ka(0.6 + 0.3 * k, e, 0.3, 'tbt');
  };
  // はたが1本たおれた：ばきっ → どさっ。くやしいけれど、負けの音にはしない（さいごに 主音へ もどる2音）
  Sfx.flagDown = function () {
    A.duck(0.7, 0.6);
    taiko(1, 1, 0, 0.7, 'fd'); ka(1, 0.01, 0.6, 'fd');
    A.noise({ color: 'pink', dur: 0.03, attack: 0.001, release: 0.16, vol: 0.34, filter: { type: 'bandpass', freq: 1500, slideTo: 420, slideTime: 0.16, q: 1 }, priority: 0.6, tag: 'fdn' });
    taiko(0.7, 0.7, 0.34, 0.5, 'fd2');
    A.note(nt(1, -1), { preset: 'koto', vol: 0.2, delay: 0.42 }); A.note(nt(0, -1), { preset: 'koto', vol: 0.22, delay: 0.58 });
  };
  // はたが もどる・のこり1本 の合図は、同じ瞬間に もっと大きいお祝い（ぎゃくてん・さいごの しょうぶに勝った）が続いたら、そちらに ゆずる：
  // 順番に鳴らすと、いちばん大きいお祝いが 0.8 秒も おくれて、不安な ほら貝が ファンファーレに重なっていた
  var small = [], cueWas = -9;
  function yieldTo() { if (!same(upAt)) return; small.forEach(function (v) { try { v.stop(0.01); } catch (e) { /* 続行 */ } }); small.length = 0; cueEnd = cueWas; upAt = -9; }
  Sfx.flagUp = function () {
    small.length = 0; cueWas = cueEnd; upAt = A.now();
    var d = cue(0.18, 0.3); small.push(A.arp(degs([0, 3, 5, 7]), 0.06, { preset: 'koto', vol: 0.2, delay: d, reverb: rv(0.2) })); taiko(0.4, 0.8, d + 0.2, 0.4, 'fu');
  };
  // 敵が1歩 来た：地ひびき2つ「ドドッ」。ミスの「コツン」のすぐあとなので、低く短く
  Sfx.stepIn = function () { taiko(0.55, 0.62, 0.1, 0.3, 'si'); taiko(0.75, 0.75, 0.24, 0.4, 'si2'); };
  // 自分で直して ふみとどまった：木の「コン」→ 上の2音
  Sfx.held = function () { var d = cue(0.14, 0.2); taiko(0.5, 0.7, d, 0.35, 'he'); A.arp(degs([0, 3, 5]), 0.055, { preset: 'koto', vol: 0.2, delay: d + 0.04, reverb: rv(0.2) }); };
  // 来るぞの輪が止まった（まってるよ）：下がって落ち着く2音
  Sfx.threatWait = function () { A.arp(degs([5, 3]), 0.12, { preset: 'marimba', vol: 0.2, dur: 0.14 }); };
  // のこり1本：低い和音が ふくらんで、鼓動が はじまる（鼓動は sfx-bgm.js の Sfx.pulse）。おわったら鼓動だけ止める
  Sfx.pinch = function (on) {
    if (Sfx.pulse) Sfx.pulse(on);
    if (!on) return;
    if (!same(upAt)) small.length = 0;
    A.after(room(0.3), function () { small.push(hora(nt(0, -1), 0.7, 0.13, 0.1, 0.4), hora(nt(2, -1), 0.7, 0.1, 0.34, 0.4), A.arp(hi([5, 7, 10]), 0.16, { preset: 'chime', vol: 0.1, delay: 0.5, reverb: rv(0.35), priority: 0.35 })); });
  };
  // 灯が1つ ともる（n = 何つめ。0 ＝ ともらない：小さな木の音）
  // さいごの しょうぶ の間は、灯が ともるたびに 曲の楽器も増える（sfx-bgm.js の Sfx.lit）
  Sfx.lamp = function (n) { var d; if (n && Sfx.lit) Sfx.lit(n - 1); if (!n) { A.hit({ kind: 'pop', power: 0.3, tone: false, vol: 0.62, delay: 0.16 }); return; } d = cue(0.16, 0.12); bell(nt(ladder(n * 2)), 0.15, d, 'bell', 0.3, 0.4); };
  // ぎゃくてん！：琴の かけ上がり → 大太鼓 → 主和音。いちばん はっきり祝う
  Sfx.reverse = function () {
    yieldTo();
    var up = same(ikAt), d = cue(0.14, up ? 0.4 : 0.7), h = up ? d : d + 0.32;      // いきおいが上がった一撃では、そちらの かけ上がりの てっぺんで 主和音を鳴らす（同じ琴の かけ上がりを 2回つづけない）
    A.duck(0.7, 0.9);
    if (!up) A.arp(hi([0, 2, 3, 5, 7, 8, 10]), 0.045, { preset: 'koto', vol: 0.22, cresc: 0.6, delay: d, reverb: rv(0.25) });
    taiko(0.95, 1, h, 0.6, 'rv'); A.crash({ vol: 0.12, dur: 0.8, delay: h });
    ph('5+8+10! - - .', { bpm: 220, div: 2, inst: { preset: 'brass', vol: 0.26, attack: 0.008 }, delay: h, reverb: rv(0.25), oct: -1 });
  };
  // さいごの しょうぶ：大太鼓が ゆっくり3つ（曲は sfx-bgm.js の 'last'）
  Sfx.lastIn = function () { A.after(room(0.3), function () { A.duck(0.8, 1); taiko(0.9, 1, 0, 0.7, 'la1'); taiko(0.8, 0.9, 0.42, 0.6, 'la2'); taiko(1, 1, 0.84, 0.8, 'la3'); hora(nt(0, -1), 0.6, 0.18, 0.84, 0.4); }); };
  Sfx.lastWin = function () {
    yieldTo();
    var d = cue(0.12, 0.9);
    A.duck(0.7, 1);
    ph('0 3 5 7 | 8+10! - 5+8! -', { bpm: 210, div: 2, inst: { preset: 'koto', vol: 0.28 }, delay: d, reverb: rv(0.25), oct: -1 });
    taiko(0.95, 1, d + 0.57, 0.6, 'lw'); A.crash({ vol: 0.13, dur: 0.9, delay: d + 0.57 });
    A.arp(hi([5, 8, 10, 12]), 0.07, { preset: 'chime', vol: 0.11, delay: d + 0.6, reverb: rv(0.35), priority: 0.35 });
  };
  // にげこまれた：とことこ走る足音 → 門が「ゴトン」。さいごは 問いかけるように 上の音で止める（しょんぼりさせない。「つぎこそ」）
  Sfx.lost = function () {
    var i;
    for (i = 0; i < 7; i++) A.hit({ kind: 'pop', power: 0.3 - 0.02 * i, tone: false, vol: 0.42 - 0.03 * i, delay: 0.1 + i * 0.065, pan: 0.1 - i * 0.13 });
    taiko(0.8, 0.85, 0.58, 0.5, 'lo'); ka(0.6, 0.58, 0.4, 'lo');
    ph('5 3 2 3 | 5! .', { bpm: 230, div: 2, inst: { preset: 'koto', vol: 0.24 }, delay: 0.76, reverb: rv(0.22) });
  };
  // 強敵の登場：大太鼓2つ → ほら貝が2回、上へ
  Sfx.strongIn = function () {
    A.duck(0.6, 1.2);
    taiko(1, 1, 0.05, 0.8, 'sr1'); taiko(1, 1, 0.3, 0.8, 'sr2');
    hora(nt(0, -1), 0.3, 0.2, 0.36, 0.35); hora(nt(3, -1), 0.3, 0.21, 0.68, 0.35); hora(nt(5, -1), 0.42, 0.2, 1.0, 0.35);
    A.crash({ vol: 0.12, dur: 0.6, delay: 1.0 });
  };
  // 極！（めったに出ない）：いなずまの「シャキン」と、上へ ぬける鐘
  Sfx.kiwa = function () {
    A.duck(0.7, 0.6);
    slash(1, 1.2, 0.02, 1, 'kw'); slash(0.8, 1.5, 0.1, 1, 'kw2');
    A.arp(hi([3, 5, 8, 10, 12]), 0.045, { preset: 'bell', vol: 0.17, delay: 0.08, cresc: 0.4, reverb: rv(0.4), priority: 0.6 });
    taiko(0.9, 1, 0.12, 0.7, 'kw3');
  };
  // 考えている間：敵の ひと振りを ひらりと とびこえて、突き返す（ふわっ → コン）
  Sfx.dodge = function () {
    A.noise({ dur: 0.02, attack: 0.04, release: 0.2, vol: 0.1, filter: { type: 'bandpass', freq: 700, slideTo: 1700, slideTime: 0.2, q: 1.2 }, delay: 0.12, tag: 'dg' });
    A.arp(degs([3, 7]), 0.09, { preset: 'marimba', vol: 0.15, dur: 0.1, delay: 0.16 });
    taiko(0.5, 0.7, 0.66, 0.35, 'dg1');
  };
  // 「どっちを 切る？」：札が2まい ならぶ／えらんだ（big = 大物）
  Sfx.pickIn = function () { var d = cue(0.18, 0.3); ka(0.9, d, 0.4, 'pi'); A.arp(degs([3, 5, 3, 7]), 0.08, { preset: 'koto', vol: 0.2, delay: d + 0.04, reverb: rv(0.2) }); };
  Sfx.pickOn = function (big) { ka(0.9, 0, 0.45, 'po'); if (big) { taiko(0.9, 0.85, 0.02, 0.6, 'po1'); hora(nt(3, -1), 0.3, 0.18, 0.06, 0.3); } else A.arp(degs([5, 8]), 0.06, { preset: 'koto', vol: 0.2 }); };
  // ---- 大将の見せ場（show.js）
  // 大王が 空からドスン：いちばん大きい太鼓2つと、地ひびき
  Sfx.lordLand = function () {
    A.duck(0.8, 0.7);
    taiko(1, 1, 0, 0.85, 'll1'); taiko(1, 0.8, 0.07, 0.7, 'll2'); ka(1, 0.004, 0.6, 'll');
    A.noise({ color: 'pink', dur: 0.06, attack: 0.002, release: 0.42, vol: 0.26, filter: { type: 'lowpass', freq: 1500, slideTo: 260, slideTime: 0.36, q: 0.8 }, priority: 0.6, tag: 'lln' });
  };
  // 体力が 半分（「やるな…！」ほら貝ひと声と太鼓）／のこり1割（「ま、まずい…！」木の音が あわてて下がる）
  Sfx.lordReact = function (low) {
    A.after(room(0.3), function () {
      if (low) { A.arp(degs([7, 5, 6, 3, 5, 2]), 0.07, { preset: 'marimba', vol: 0.24, dur: 0.08 }); ka(0.8, 0.46, 0.4, 'lr'); suzu(0.7, 0.5); return; }
      taiko(0.8, 0.9, 0, 0.5, 'lr1'); taiko(0.9, 0.95, 0.2, 0.55, 'lr2'); hora(nt(3, -1), 0.4, 0.2, 0.24, 0.4);
    });
  };
  // 「まだまだだな！」：わっはっは、と はずむ低い管（おどさない。短く ゆかいに）
  Sfx.taunt = function () {
    ph('5 . 3 . 5 . 3 . | 2! . 3 .', { bpm: 250, div: 2, inst: { preset: 'brass', vol: 0.2, attack: 0.012, release: 0.05 }, oct: -1, delay: 0.1, reverb: rv(0.15) });
    taiko(0.5, 0.6, 0.1, 0.35, 'ta1'); taiko(0.5, 0.6, 0.58, 0.35, 'ta2');
  };
  // 門：落ちてきて閉まる ／ ひびが入る（n 問目）／ 割れる
  Sfx.gateDown = function () { taiko(1, 0.95, 0, 0.7, 'gd1'); ka(1, 0.002, 0.6, 'gd'); ka(0.7, 0.09, 0.4, 'gd2'); A.noise({ color: 'pink', dur: 0.02, attack: 0.001, release: 0.2, vol: 0.24, filter: { type: 'bandpass', freq: 420, q: 0.8 }, tag: 'gdn' }); };
  Sfx.gateCrack = function (n) {
    var k = clamp(n | 0, 1, 5) - 1;
    slash(0.6, 0.6, 0, 1, 'gc'); taiko(0.7, 0.7 + 0.05 * k, 0.06, 0.6, 'gc1'); ka(1, 0.06, 0.5, 'gc2'); ka(0.8, 0.12, 0.4, 'gc3');
    A.noise({ dur: 0.01, attack: 0.001, release: 0.14 + 0.02 * k, vol: 0.2, filter: { type: 'bandpass', freq: 1900, slideTo: 900, slideTime: 0.1, q: 1.4 }, delay: 0.06, tag: 'gcn' });
  };
  Sfx.gateBreak = function () {
    A.duck(0.8, 0.9);
    slash(1, 0.8, 0, 1, 'gb'); taiko(1, 1, 0.02, 0.85, 'gb1'); taiko(0.9, 0.8, 0.12, 0.7, 'gb2'); ka(1, 0.024, 0.6, 'gb3');
    A.noise({ color: 'pink', dur: 0.06, attack: 0.002, release: 0.55, vol: 0.28, drive: 0.3, filter: { type: 'lowpass', freq: 3400, slideTo: 340, slideTime: 0.5, q: 0.9 }, reverb: rv(0.2), delay: 0.02, priority: 0.6, tag: 'gbn' });
    A.crash({ vol: 0.16, dur: 1, delay: 0.03 });
  };
  // 敵が 本気を出した：炎の「ボッ」が lv 回
  Sfx.heatUp = function (lv) {
    var i, n = Math.max(1, Math.min(3, lv | 0));
    for (i = 0; i < n; i++) A.noise({ color: 'pink', dur: 0.05, attack: 0.01, release: 0.26, vol: 0.24, filter: { type: 'bandpass', freq: 480, slideTo: 900, slideTime: 0.2, q: 0.8 }, delay: 0.12 + i * 0.22, tag: 'hu' + i });
    taiko(0.9, 1, 0.12 + n * 0.22, 0.6, 'hu'); hora(nt(3, -1), 0.5, 0.2, 0.16 + n * 0.22, 0.4);
  };
  // 新しい群れが 走りこむ「どどどどっ」。lv = 0 小さい群れ・1 先陣・2 大乱戦
  // 必殺技の「ため」の間に来た群れ（流星タイムは 0.5〜0.7 秒あと）の足音は、技が当たってから：当たる前の しずけさを うめない
  Sfx.waveIn = function (lv) {
    var i, n = 5 + 2 * (lv | 0), g = A.now() - wazaAt, w = g >= 0 && g < 1.3 ? 1.3 - g : 0;
    for (i = 0; i < n; i++) taiko(0.25 + 0.45 * i / n, 0.32 + 0.3 * i / n, w + i * 0.085 + (i % 2) * 0.012, 0.2, 'wi' + i);
    A.noise({ delay: w, color: 'pink', dur: 0.4, attack: 0.3, release: 0.35, vol: 0.12 + 0.03 * lv, filter: { type: 'bandpass', freq: 380, slideTo: 620, slideTime: 0.6, q: 0.8 }, pan: -0.6, panTo: -0.1, tag: 'wi' });
  };
  // 正しい1字ごとの小さな一撃。clash = つばぜり合い（刃の「キン」＋押す音）
  Sfx.chip = function (n, clash) {
    if (!clash) { A.hit({ kind: 'pop', power: 0.16, tone: false, vol: 0.62, delay: 0.015 }); return; }
    var near = room(0.3) > 0;                              // つぎの問題が つばぜり合いで始まる「ガキン」は、一撃の 0.09 秒あとに来る：刃の音だけにして、一撃の余韻に太鼓を重ねない
    A.tone({ type: 'sine', freq: A.freq(nt(2 + Math.min(4, n | 0), nt(6, 1) > 103 ? 0 : 1)), dur: 0.004, attack: 0.001, release: 0.2, vol: near ? 0.09 : 0.15, fm: { ratio: 2.76, index: 1.6, decay: 0.08 }, delay: 0.01, tag: 'chk' });
    if (!near) taiko(0.32, 0.62, 0.012, 0.3, 'ch');
  };
  // 必殺技が たまった／撃った
  Sfx.wazaReady = function () { var d = cue(0.2, 0.4); A.arp(hi([0, 3, 5, 8, 10]), 0.05, { preset: 'chime', vol: 0.12, delay: d, reverb: rv(0.35), priority: 0.35 }); taiko(0.6, 0.8, d + 0.22, 0.4, 'wr'); };
  // 必殺技：割りこむ「シャキーン」→ 技ごとの ひと声 → ひと息の しずけさ → 0.9 秒で「ドォォン」（waza.js の Z.HIT と同じ時刻。1回で ぜんぶ予約する）。id = 主人公
  // ふだんの いちばん大きい一撃（特大＋大きい玉＋そうくずれ）と、はっきり ちがって聞こえるように：
  //   ため  … 曲を 0.9 秒 ほとんど消し、当たる 0.08 秒前には ひと声も風も止める（音は大きさの差で大きく聞こえる。まとめの音量は これ以上あげられない）
  //   一撃  … 太鼓2つ「ドドォン」＋ 150〜500Hz の地ひびき ＋ 金管の主和音（ふだんの一撃には無い音）。長さは一撃の2倍
  Sfx.waza = function (id) {
    var D = 0.9, i;
    wazaAt = A.now();
    A.duck(0.97, 3);
    ka(1, 0.03, 0.7, 'wi'); taiko(0.62, 0.9, 0.03, 0.8, 'wi'); slash(0.9, 0.8, 0.04, 1, 'wi'); kin(1, 1, 0.1);
    A.noise({ color: 'pink', dur: 0.24, attack: 0.36, release: 0.06, vol: 0.16, delay: 0.14, filter: { type: 'bandpass', freq: 420, slideTo: 3200, slideTime: 0.62, q: 1.1 }, pan: 0.5, panTo: -0.4, tag: 'wir' });
    if (id === 'boy') A.noise({ dur: 0.12, attack: 0.1, release: 0.14, vol: 0.2, delay: 0.44, filter: { type: 'bandpass', freq: 900, slideTo: 2400, slideTime: 0.36, q: 0.7 }, pan: 0.4, panTo: -0.6, tag: 'wsb' });
    else if (id === 'fox') for (i = 0; i < 5; i++) A.tone({ type: 'triangle', freq: A.freq(nt(3 + i, 0)), slideTo: A.freq(nt(4 + i, 0)), slideTime: 0.05, dur: 0.01, attack: 0.002, release: 0.07, vol: 0.1, delay: 0.42 + i * 0.07, tag: 'wsf' + i });
    else if (id === 'kage') for (i = 0; i < 4; i++) slash(0.4, 0.42, 0.44 + i * 0.075, i % 2 ? 1 : -1, 'wsk' + i);
    else A.arp(hi([3, 5, 7, 8, 10]), 0.065, { preset: 'chime', vol: 0.09, decay: 0.12, release: 0.08, delay: 0.42, priority: 0.3 });
    taiko(1, 1, D, 0.95, 'wz'); taiko(0.95, 1, D + 0.12, 0.85, 'wz2'); ka(1.1, D + 0.004, 0.7, 'wz'); slash(1, 1, D, 1, 'wz');
    A.tone({ type: 'triangle', freq: 330, slideTo: 165, slideTime: 0.6, dur: 0.3, attack: 0.004, release: 0.6, vol: 0.24, drive: 0.45, delay: D + 0.02, priority: 0.8, tag: 'wzs' });
    A.noise({ color: 'pink', dur: 0.08, attack: 0.002, release: 0.92, vol: 0.37, drive: 0.4, delay: D, filter: { type: 'lowpass', freq: 3600, slideTo: 420, slideTime: 0.8, q: 1 }, reverb: rv(0.25), priority: 0.7, tag: 'wzb' });
    A.chord([nt(0, -1), nt(3, -1), nt(5, -1)], { preset: 'brass', dur: 0.34, attack: 0.008, release: 0.36, vol: 0.2, delay: D + 0.09, reverb: rv(0.25), priority: 0.7, tag: 'wzc' });
    A.crash({ vol: 0.15, delay: D + 0.04, dur: 0.86, priority: 0.6 });
    A.arp(hi([5, 8, 12]), 0.07, { preset: 'bell', vol: 0.14, decay: 0.35, release: 0.3, cresc: 0.4, delay: D + 0.14, reverb: rv(0.25), priority: 0.4 });
  };
  Sfx.wake = function () { A.after(room(0.28), function () { A.hit({ kind: 'pop', power: 0.4, tone: false, vol: 0.5 }); A.arp(degs([5, 7, 8]), 0.05, { preset: 'marimba', vol: 0.2, delay: 0.05 }); }); };      // ねていた敵が とびおきる：起こした一撃のあとに
  // 国ごとの決まりの音（竹が切れる・雪玉が ころがる・船が しずむ・火柱・大だてが割れる）。一撃と同じ瞬間に鳴るので、短く・一撃の頭（0.06 秒）をさけて
  Sfx.rule = function (id) {
    var i;
    if (id === 'take') { for (i = 0; i < 3; i++) A.tone({ type: 'triangle', freq: 880 - 90 * i, slideTo: 520 - 60 * i, slideTime: 0.05, dur: 0.004, attack: 0.001, release: 0.09, vol: 0.2, delay: 0.03 + i * 0.05, tag: 'rt' + i }); A.noise({ dur: 0.02, attack: 0.01, release: 0.2, vol: 0.15, delay: 0.24, filter: { type: 'highpass', freq: 3200 }, tag: 'rtl' }); }
    else if (id === 'yuki') A.noise({ color: 'pink', dur: 0.34, attack: 0.05, release: 0.22, vol: 0.34, filter: { type: 'bandpass', freq: 560, slideTo: 260, slideTime: 0.5, q: 0.8 }, pan: 0.5, panTo: -0.7, tag: 'ry' });
    else if (id === 'umi') A.noise({ dur: 0.07, attack: 0.02, release: 0.45, vol: 0.42, delay: 0.05, filter: { type: 'bandpass', freq: 2400, slideTo: 700, slideTime: 0.4, q: 0.7 }, pan: -0.3, tag: 'ru' });
    else if (id === 'kazan') { taiko(0.8, 0.62, 0.08, 0.4, 'rk'); A.noise({ color: 'pink', dur: 0.05, attack: 0.004, release: 0.34, vol: 0.2, drive: 0.3, delay: 0.08, filter: { type: 'lowpass', freq: 2600, slideTo: 500, slideTime: 0.3, q: 1 }, pan: -0.3, tag: 'rk' }); }
    else if (id === 'machi') { A.tone({ type: 'sine', freq: 990, dur: 0.008, attack: 0.001, release: 0.34, vol: 0.14, fm: { ratio: 1.41, index: 3.6, decay: 0.2 }, priority: 0.5, delay: 0.06, tag: 'rm' }); A.noise({ dur: 0.01, attack: 0.001, release: 0.2, vol: 0.14, delay: 0.11, filter: { type: 'highpass', freq: 4200 }, tag: 'rmn' }); }
  };
  // 「はねかえした！」：一撃に重ねる、ひらける和音。一撃の太鼓（150〜260Hz）と鐘（2kHz〜）の間の、すいている高さ（590〜1800Hz）で鳴らす
  Sfx.pushBack = function () {
    var d = cue(0.1, 0.34);
    A.arp(degs([0, 3, 5, 8]), 0.045, { preset: 'brass', vol: 0.17, dur: 0.11, attack: 0.008, delay: d, reverb: rv(0.3), priority: 0.45 });
    A.crash({ vol: 0.08, delay: d, dur: 0.5, priority: 0.2 });
  };
  // おうかんの線を こえた（合戦の中・結果）・おだい たっせい：短く明るい合図。とどめの一撃で こえたときは鳴らさない（スローモーションで こもって にごる。結果の画面で鳴る）
  Sfx.crown = function () {
    if (A.now() - finAt >= 0 && A.now() - finAt < 1.5) return;
    noJingle();
    var d = cue(0.16, 0.42);
    A.arp(hi([3, 5, 8, 10]), 0.055, { preset: 'bell', vol: 0.17, delay: d, reverb: rv(0.35), cresc: 0.4, priority: 0.4 }); suzu(1.1, d + 0.26);
  };
  Sfx.odai = function () {
    noJingle();
    var d = cue(0.14, 0.45);
    A.arp(degs([3, 5, 7]), 0.07, { preset: 'koto', vol: 0.2, delay: d, reverb: rv(0.2), priority: 0.4 }); bell(nt(10), 0.12, d + 0.22, 'bell', 0.3);
  };
  // 大乱戦：ほら貝と、たたみかける太鼓
  Sfx.meleeIn = function () {
    var from = same(ikAt) ? 2 : 0;                         // いきおいの合図と同じ瞬間なら、はじめの小さい2つは はぶく（声の上限に当てない）
    A.after(turn(0.2), function () {
      A.duck(0.8, 0.9);
      for (var i = from; i < 6; i++) taiko(0.4 + i * 0.1, 0.5 + i * 0.1, i * (0.12 - i * 0.008), 0.5, 'ml' + i);
      hora(nt(0, -1), 0.3, 0.2, 0.04, 0.4); hora(nt(3, -1), 0.42, 0.22, 0.4, 0.4);
      A.crash({ vol: 0.14, delay: 0.56, dur: 0.7 });
    });
  };
  // 総大将：BGM が消えて、風だけになる（大太鼓の登場と専用の曲は sfx-bgm.js の前奏）
  Sfx.genIn = function () {
    A.after(turn(0) * 0.6, function () {                   // 風は 0.5 秒かけて ふくらむので、前の合図の おわりに重ねてよい
      A.noise({ color: 'pink', dur: 0.9, attack: 0.5, release: 0.8, vol: 0.13, priority: 0.2, filter: { type: 'bandpass', freq: 420, slideTo: 260, slideTime: 1.6, q: 0.8 }, pan: -0.4, panTo: 0.4, tag: 'gn' });
      A.noise({ dur: 0.7, attack: 0.5, release: 0.6, vol: 0.035, delay: 0.2, filter: { type: 'bandpass', freq: 2400, slideTo: 1500, slideTime: 1.2, q: 3 }, pan: 0.5, panTo: -0.3, tag: 'gn2' });
      hora(nt(0, -2), 0.9, 0.17, 0.75, 0.4);
    });
  };
  // 足ぶみ。武将（一騎打ちの間）は、静かな緊張の太鼓ひとつ。総大将・大王の「ずしん」は、曲の太鼓にうもれないように、地面の音（300〜700Hz。iPad でも出る高さ）を足して拍にのせる
  Sfx.stomp = function () {
    if (!(Sfx.scene && Sfx.scene() === 'gen')) { taiko(0.6, 0.55, 0, 0.3, 'st'); return; }
    var d = Sfx.beat(1);
    taiko(0.7, 0.3, d, 0.3, 'st');
    A.tone({ type: 'triangle', freq: 470, slideTo: 250, slideTime: 0.12, dur: 0.02, attack: 0.002, release: 0.24, vol: 0.13, drive: 0.4, delay: d, tag: 'sg' });
    A.noise({ color: 'pink', dur: 0.04, attack: 0.003, release: 0.26, vol: 0.42, filter: { type: 'bandpass', freq: 900, slideTo: 380, slideTime: 0.22, q: 0.8 }, delay: d, tag: 'sh' });
  };
  // 総大将が気絶：目を回す「ピヨピヨ」
  Sfx.stun = function () {
    A.tone({ type: 'sine', freq: 1300, slideTo: 420, slideTime: 0.3, dur: 0.24, attack: 0.01, release: 0.1, vol: 0.09, vibrato: { rate: 14, depth: 60 }, tag: 'sn' });
    A.arp(degs([6, 8, 6, 8, 6, 8]), 0.075, { preset: 'bell', vol: 0.13, delay: 0.3, reverb: rv(0.2) });
    taiko(0.5, 0.5, 0.26, 0.3, 'sn');
  };
  // とどめ：一撃 → スローモーション（音がこもって、低く長くのびる）→ 総くずれの大爆発 → 夜明け。2.1 秒後に結果の画面
  Sfx.finisher = function () {
    var i;
    finAt = A.now();
    if (KY.home) { KY.scale = KY.home; KY.shift = 0; }       // 夜明けは、曲のもとの明るい調で（総大将の間は暗い音階になっている）
    A.duck(1, 1.4);
    taiko(1, 0.92, 0, 0.9, 'f'); ka(1, 0.004, 0.8, 'f'); slash(1, 0.92, 0, 1, 'f'); kin(1, 1.4);
    // スローモーション：太鼓の余韻が低くのびていく「ドゥゥゥン」と、ふくらんでいく風。効果音だけこもらせる（一撃の頭は開いたまま）
    A.tone({ type: 'triangle', freq: 300, slideTo: 150, slideTime: 0.9, dur: 0.6, attack: 0.03, release: 0.35, vol: 0.2, drive: 0.4, delay: 0.05, priority: 0.8, tag: 'fs' });
    A.noise({ color: 'pink', dur: 0.1, attack: 0.78, release: 0.1, vol: 0.2, delay: 0.14, filter: { type: 'bandpass', freq: 500, slideTo: 4200, slideTime: 0.86, q: 1.2 }, priority: 0.8, tag: 'fw' });
    A.after(0.1, function () { A.muffle(0.8, { bus: 'sfx', attack: 0.1, hold: 0.74, release: 0.05 }); });
    // 総くずれ：ぱっと開いて大爆発。残りの敵が全部、星になって空へ
    A.after(1.0, function () {
      A.unmuffle(0.01, 'sfx');
      taiko(1, 0.92, 0, 0.9, 'f2'); taiko(0.9, 0.72, 0.1, 0.8, 'f3'); ka(1, 0.004, 0.8, 'f2');
      A.noise({ color: 'pink', dur: 0.08, attack: 0.002, release: 0.8, vol: 0.3, drive: 0.4, filter: { type: 'lowpass', freq: 3600, slideTo: 300, slideTime: 0.7, q: 1 }, reverb: rv(0.3), priority: 0.7, tag: 'fx' });
      A.crash({ vol: 0.22, dur: 1.3 });
      for (i = 0; i < 14; i++) A.note(nt(i), { preset: 'bell', vol: 0.07 + 0.007 * i, delay: 0.1 + i * 0.045, reverb: rv(0.35), priority: 0.4, tag: 'fr' });
      suzu(1.4, 0.2);
      // 夜明け：笛と琴が、主音から上へ のぼっていく
      A.note(nt(0), { preset: 'flute', vol: 0.15, dur: 0.5, delay: 0.5, reverb: rv(0.35), bend: -1, bendTime: 0.1, tag: 'fd' });
      A.note(nt(3), { preset: 'flute', vol: 0.16, dur: 1.0, delay: 0.98, reverb: rv(0.35), bend: -1, bendTime: 0.1, tag: 'fd2' });
      A.arp(degs([-5, -2, 0, 1, 3, 5, 6, 8]), 0.11, { preset: 'koto', vol: 0.2, delay: 0.5, cresc: 0.3, reverb: rv(0.3) });
    });
  };

  // ------------------------------------------------------------ 考えている間の「ため」（小さく短い音。急かさない）
  // kind: 'boss'（武将が力をためる：低いうなり＋太鼓）/ 'sleep'（気絶中の鼻ちょうちん）/ 'hero'（大筆に光がたまる：上がる2音）/
  //       'power'（主人公の頭の上の星の玉が1段大きくなる：上へ のびる和音。level = 段）/
  //       'crowd'（群れのざわざわ：木の小さな音の波）/ 'flag'（旗が はためく：風）。level = 何回目か（少しずつ高くなる）
  // BGM が鳴っていれば、次の 16 分音符に合わせる（合いの手になる。sfx-bgm.js の Sfx.beat）
  Sfx.tame = function (kind, level) {
    var lv = clamp(level | 0, 0, 5), V = sn('tame', 1), d = Sfx.beat ? Sfx.beat(1) : 0, i;
    if (kind === 'power') {
      A.arp(hi([0, 3, 5, 8, 10].slice(0, 2 + (lv >> 1) + (lv > 3 ? 1 : 0)).map(function (x) { return x + (lv === 3 ? 2 : 0); })), 0.07, { preset: 'chime', vol: (0.085 + 0.008 * lv) * V, decay: 0.5, release: 0.4, reverb: rv(0.3), delay: d, priority: 0.2 });
      A.tone({ type: 'sine', freq: A.freq(nt(0, -1)), slideTo: A.freq(nt(lv > 2 ? 3 : 1, -1)), slideTime: 0.5, dur: 0.4, attack: 0.15, release: 0.35, vol: (0.05 + 0.007 * lv) * V, delay: d, tag: 'tp' });
    } else if (kind === 'boss') {
      A.tone({ type: 'triangle', freq: 150 + lv * 12, slideTo: 200 + lv * 18, slideTime: 0.4, dur: 0.3, attack: 0.12, release: 0.22, vol: 0.12 * V, drive: 0.2, delay: d, tag: 'tm' });
      taiko(0.55, 0.42 * V, d + 0.38, 0.2, 'tm');
    } else if (kind === 'sleep') {
      A.tone({ type: 'sine', freq: 420, slideTo: 640, slideTime: 0.3, dur: 0.22, attack: 0.08, release: 0.12, vol: 0.09 * V, delay: d, tag: 'tm' });
      A.hit({ kind: 'pop', power: 0.15, tone: false, vol: 0.4 * V, delay: d + 0.42 });
    } else if (kind === 'hero') {
      A.note(nt(lv), { preset: 'chime', vol: 0.11 * V, decay: 0.4, release: 0.3, reverb: rv(0.25), delay: d, priority: 0.1, tag: 'tm' });
      A.note(nt(lv + 2), { preset: 'chime', vol: 0.1 * V, decay: 0.4, release: 0.3, reverb: rv(0.25), delay: d + 0.12, priority: 0.1, tag: 'tm2' });
    } else if (kind === 'flag') {
      A.noise({ color: 'pink', dur: 0.25, attack: 0.15, release: 0.3, vol: 0.1 * V, delay: d, filter: { type: 'bandpass', freq: 700, slideTo: 1500, slideTime: 0.4, q: 1.2 }, pan: -0.4, panTo: 0.3, tag: 'tm' });
      taiko(0.05, 0.4 * V, d + 0.3, 0.2, 'tm');
    } else {
      for (i = 0; i < 5; i++) A.note(nt(i + lv, -1), { preset: 'marimba', vol: 0.09 * V, delay: d + i * 0.06, pan: -0.6 + i * 0.25, priority: 0, tag: 'tm' + i });
    }
  };

  // ------------------------------------------------------------ にげ武将
  Sfx.nigeIn = function () {     // でたな！／もどってきた！：しのび足の短い合図（一騎打ちの武将より軽い）
    A.after(room(0.3), function () {
      A.duck(0.6, 0.5);
      ka(1, 0, 0.4, 'n0'); ka(0.8, 0.09, 0.4, 'n1');
      ph('3 5! - 3 5!', { bpm: 230, div: 2, inst: { preset: 'koto', vol: 0.22 }, delay: 0.17, reverb: rv(0.2), oct: -1 });
      taiko(0.6, 0.7, 0.17 + 60 / 230 / 2, 0.5, 'n2');
    });
  };
  Sfx.flee = function () {       // にげた！：とことこ下がっていく（責めない。「あした帰ってくる」）
    A.arp(degs([3, 2, 1, 0, -1, -2], 0), 0.055, { preset: 'marimba', vol: 0.17 });
    A.tone({ type: 'sine', freq: 900, slideTo: 380, slideTime: 0.3, dur: 0.2, attack: 0.01, release: 0.12, vol: 0.06, pan: 0, panTo: -0.7, tag: 'fl' });
  };
  // 勝った：旗が上がる（銅・銀・金で音が増える）。卒業＝「まいった！」で なかまになる（いちばん華やか）
  Sfx.nigeWin = function (flag, nakama) {
    var lv = clamp(flag | 0, 0, 3);
    A.duck(0.6, 0.6);
    cueEnd = Math.max(cueEnd, A.now() + (nakama ? 0.95 : 0.3 + 0.07 * lv));      // おうかん・おだい は、このあとに
    if (nakama) {
      ph('0 2 3 5 | 5+8+10! - - .', { bpm: 210, div: 2, inst: { preset: 'brass', vol: 0.24, attack: 0.008 }, delay: 0.12, reverb: rv(0.3), oct: -1 });
      A.arp(degs([5, 6, 7, 8, 10, 11, 13, 15]), 0.05, { preset: 'bell', vol: 0.13, cresc: 0.5, delay: 0.62, reverb: rv(0.35) });
      taiko(0.9, 1, 0.12 + 60 / 210 * 2, 0.6, 'nk'); taiko(0.3, 0.7, 0.12, 0.4, 'nk0');
      A.hit({ kind: 'pop', power: 0.5, tone: false, vol: 0.5, delay: 1.05 });       // ぽんっ（なかまになった）
      return;
    }
    A.arp(degs([0, 3, 5, 7, 8].slice(0, 2 + lv)), 0.07, { preset: 'koto', vol: 0.25, delay: 0.14, reverb: rv(0.2) });
    if (lv >= 2) bell(nt(10), 0.13, 0.14 + 0.07 * (2 + lv), 'bell', 0.3);
    taiko(0.5, 0.85, 0.14, 0.5, 'nw');
  };

  // ------------------------------------------------------------ 星
  var STAR = [5, 8, 7, 10, 9, 8, 6, 9, 10, 7, 5, 8];
  var starAt = -1, starI = 0;
  Sfx.starLand = function () {   // 星が空に着くたびの「キラン」。連なると、いまの調のアルペジオになる
    var t = A.now();
    if (t - starAt < sn('starGap', 0.08) && t >= starAt) return;
    starAt = t;
    A.note(nt(STAR[starI++ % STAR.length]), { preset: 'chime', vol: 0.06 * sn('star', 1), decay: 0.16, release: 0.14, reverb: rv(0.2), priority: 0, tag: 'st' });
  };

  Sfx.kuzure = function () {     // 総くずれボーナス
    cueEnd = Math.max(cueEnd, A.now() + 0.42);             // おうかん・おだい は、このあとに
    // 琴のかけ上がりは、一撃の頭（0.05 秒）が すぎたらすぐ：ここを空けると、群れを からっぽにした いちばん気持ちいい一撃が、ふつうの一撃より軽くなる。
    // 音は5つ。玉・よろいの音が いっしょに鳴っているときは3つ（声の上限に当てない）。いきおいが上がった一撃では、そちらの琴が鳴っている
    var few = same(relAt) || same(armorAt);
    if (!same(ikAt)) A.arp(degs(few ? [0, 5, 10] : [0, 3, 5, 8, 10]), few ? 0.08 : 0.055, { preset: 'koto', vol: 0.25, cresc: 0.4, delay: 0.05, reverb: rv(0.2) });
    taiko(0.8, 0.9, 0, 0.6, 'k'); taiko(0.9, 1, 0.35, 0.6, 'k2');
    if (!same(relAt)) A.crash({ vol: 0.1, delay: 0.35, dur: 0.6 });      // 星の玉を放った一撃では、玉の長いシンバルが鳴っている
  };

  // ------------------------------------------------------------ 結果
  var jingle = null;                 // ふつうの回のしめ。ほかのお祝い（自己ベスト・おうかん・おだい・きょうのぶん）が鳴るときは、これを止めて1つにする
  function noJingle() { if (jingle) { try { jingle.stop(0.01); } catch (e) { /* 続行 */ } jingle = null; } }
  Sfx.count = function (i, last) {   // カウントアップ：音程が上がっていく → 止まった所で「ドン」と しめの和音
    if (last) {
      taiko(0.8, 1, 0, 0.6, 'ct');
      A.chord(degs([5, 8, 10]), { preset: 'bell', vol: 0.26, reverb: rv(0.3) });
      // ふつうの回のしめ：短く落ち着く（ほめすぎない）
      jingle = ph('3 5 | 5+8 - .', { bpm: 150, div: 2, inst: { preset: 'koto', vol: 0.24 }, delay: 0.3, reverb: rv(0.25), oct: -1 });
      return;
    }
    A.note(nt(ladder(i)), { preset: 'marimba', vol: 0.14, priority: 0 });
  };
  Sfx.best = function () {       // 自己ベスト：ここだけは はっきり祝う
    var b = 60 / 190 / 2;
    noJingle();
    ph('0 2 3 5 | 5+8+10! - 8 10 | 10+13+15! - - .', { bpm: 190, div: 2, inst: { preset: 'brass', vol: 0.26, attack: 0.008 }, delay: 0.1, reverb: rv(0.3), oct: -1 });
    taiko(0.3, 0.7, 0.1, 0.5, 'b0'); taiko(0.4, 0.8, 0.1 + b * 2, 0.5, 'b1'); taiko(1, 1, 0.1 + b * 4, 0.6, 'b2'); taiko(1, 1, 0.1 + b * 8, 0.6, 'b3');
    A.crash({ vol: 0.16, delay: 0.1 + b * 8, dur: 1.2 });
    A.arp(degs([10, 11, 13, 15, 16, 18]), 0.06, { preset: 'chime', vol: 0.1, delay: 0.1 + b * 8.5, reverb: rv(0.4) });
  };
  // 新しい武器・色が開いた：ふたが「パカッ」と開いて、光が出る
  Sfx.unlock = function () {
    var d = cue(0.09, 0.4);                                // 結果の画面で おうかん・おだい の合図に続くときは、光の音だけ そのあとに
    ka(1, 0.05, 0.4, 'u');
    A.arp(hi([3, 5, 7, 8, 10]), 0.06, { preset: 'bell', vol: 0.15, delay: d, reverb: rv(0.3), cresc: 0.3 });
    taiko(0.5, 0.8, 0.09, 0.5, 'u');
    suzu(1, d + 0.31);
  };
  Sfx.daily = function () { noJingle(); ph('3 4 5! - 8! -', { bpm: 210, div: 2, inst: { preset: 'koto', vol: 0.26 }, reverb: rv(0.25) }); };   // きょうのぶんは ばっちり

  // ------------------------------------------------------------ 地図・本陣・きがえ
  Sfx.enter = function () {      // タイトル → 地図（最初のタップ。音の解錠）
    A.unlock();
    taiko(0.7, 0.9, 0, 0.6, 'en');
    A.arp(degs([0, 3, 5, 8]), 0.06, { preset: 'koto', vol: 0.25, delay: 0.03, reverb: rv(0.2) });
  };
  Sfx.pick = function () {       // 国・合戦をえらぶ：琴をひとはじき
    A.note(nt(3), { preset: 'koto', vol: 0.24 });
    A.note(nt(5), { preset: 'koto', vol: 0.2, delay: 0.06 });
  };
  Sfx.page = function () {       // 図鑑・きがえを ひらく／とじる・ちずへ：紙をめくる
    A.noise({ dur: 0.03, attack: 0.02, release: 0.09, vol: 0.14, filter: { type: 'bandpass', freq: 2200, slideTo: 5200, slideTime: 0.1, q: 1.2 }, tag: 'pg' });
    A.note(nt(5), { preset: 'marimba', vol: 0.2, delay: 0.05 });
  };
  Sfx.locked = function () {     // まだ行けない：木の戸を「コト、コト」（ブザーではない）
    A.tone({ type: 'triangle', freq: 330, slideTo: 262, slideTime: 0.06, dur: 0.02, attack: 0.002, release: 0.07, vol: 0.2, tag: 'lk' });
    A.tone({ type: 'triangle', freq: 300, slideTo: 240, slideTime: 0.06, dur: 0.02, attack: 0.002, release: 0.07, vol: 0.16, delay: 0.11, tag: 'lk2' });
  };
  Sfx.wear = function () {       // きがえ：布の「シュッ」と、琴
    A.noise({ color: 'pink', dur: 0.02, attack: 0.02, release: 0.08, vol: 0.12, filter: { type: 'bandpass', freq: 1400, slideTo: 3200, slideTime: 0.09, q: 1 }, tag: 'wr' });
    A.arp(degs([3, 5]), 0.06, { preset: 'koto', vol: 0.22, delay: 0.04 });
  };
  Sfx.hero = function () {       // 主人公を えらんだ：太鼓ひとつと、明るい かけ上がり
    A.unlock();
    taiko(0.7, 0.9, 0, 0.6, 'hr1');
    A.arp(degs([0, 3, 5, 8]), 0.055, { preset: 'koto', vol: 0.26, delay: 0.03, cresc: 0.3, reverb: rv(0.2) });
    suzu(0.7, 0.26);
  };
  // つついた：相手ごとに ちがう小さな声（計算の音より小さく）
  // （何番目の音 → 何番目の音。どの国の調でも 3.1kHz まで：なんども つついて遊ぶ音なので、高すぎる「ピッ」にしない）
  var POKE = { hero: [5, 8], pet: [8, 10], mob: [3, 1], boss: [2, 0], foe: [7, 5], friend: [5, 7] };
  Sfx.poke = function (kind) {
    var q = POKE[kind] || POKE.mob, k = nt(Math.max(q[0], q[1])) > 103 ? -1 : 0;
    A.tone({ type: 'sine', freq: A.freq(nt(q[0], k)), slideTo: A.freq(nt(q[1], k)), slideTime: 0.07, dur: 0.02, attack: 0.004, release: 0.1, vol: 0.17, fm: { ratio: 2, index: 0.7, decay: 0.06 }, tag: 'pk' });
    A.tone({ type: 'sine', freq: A.freq(nt(q[1], k)), dur: 0, attack: 0.002, release: 0.09, vol: 0.12, delay: 0.09, tag: 'pk2' });
  };
  // なかまが 助けに来た（guard = はたを まもった：盾で受けた「カーン」が先）
  Sfx.friend = function (guard) {
    if (guard) { taiko(0.9, 0.95, 0, 0.7, 'fr'); A.note(nt(5, 0), { preset: 'bell', vol: 0.2 }); }
    ph(guard ? '. 5 8 10! - -' : '3 5 8! - -', { bpm: 210, div: 2, inst: { preset: 'brass', vol: 0.2, attack: 0.006 }, delay: guard ? 0.05 : 0.02, reverb: rv(0.2), oct: -1 });
    suzu(0.6, 0.34);
  };
  // なおし：1問 直せた（n 問目。だんだん高く）／ぜんぶ終わった
  Sfx.naoOk = function (n, all) {
    var k = clamp(n | 0, 1, 5) - 1;
    taiko(0.55 + 0.1 * k, 0.8, 0, 0.6, 'no');
    A.arp(hi([k, k + 2, k + 3, k + 5]), 0.05, { preset: 'bell', vol: 0.17, delay: 0.02, cresc: 0.3, reverb: rv(0.3) });
    if (n >= all) suzu(0.9, 0.24);
  };
  Sfx.naoDone = function (all) {
    if (!all) { A.arp(degs([3, 5, 8]), 0.07, { preset: 'koto', vol: 0.24, reverb: rv(0.2) }); return; }
    ph('0 3 5 8! | 5 8 10! - -', { bpm: 200, div: 2, inst: { preset: 'brass', vol: 0.2, attack: 0.008 }, reverb: rv(0.3), oct: -1 });
    taiko(1, 0.95, 0, 0.6, 'nd1'); taiko(1, 1, 0.6, 0.6, 'nd2'); suzu(1.1, 0.62);
  };
  // つぎの しゅう が始まる：みんなの かちどき → 地ひびきと ほら貝 → 季節の明るい かけ上がり
  Sfx.lap = function (step) {
    var i;
    if (step === 0) {
      if (!(A.now() - tookAt >= 0 && A.now() - tookAt < 6)) { Sfx.took(true); return; }
      // 地図で国を取った曲（took）が 3 秒前に鳴ったばかり：同じ曲を2回続けず、もう1段高い かちどきで しめる
      A.duck(0.7, 1.0);
      ph('5 5 8 5 | 8+10+13! - 10 8 | 10+13+15! - - .', { bpm: 184, div: 2, inst: { preset: 'brass', vol: 0.25, attack: 0.008 }, delay: 0.05, reverb: rv(0.3), oct: -1 });
      for (i = 0; i < 4; i++) taiko(i % 2 ? 0.3 : 0.7, 0.7 + 0.08 * i, 0.05 + i * 0.163, 0.6, 'lc' + i);
      taiko(1, 0.95, 0.702, 0.6, 'lcd'); taiko(0.4, 0.8, 1.028, 0.5, 'lce'); taiko(0.5, 0.85, 1.191, 0.5, 'lcf'); taiko(1, 1, 1.354, 0.6, 'lcg');
      A.crash({ vol: 0.14, delay: 1.354, dur: 1.0 });
      A.arp(hi([5, 7, 8, 10]), 0.06, { preset: 'bell', vol: 0.12, delay: 1.42, reverb: rv(0.35) });
      return;
    }
    if (step === 1) {
      A.noise({ color: 'pink', dur: 0.8, attack: 0.5, release: 0.6, vol: 0.14, filter: { type: 'bandpass', freq: 300, slideTo: 180, slideTime: 1.2, q: 0.8 }, tag: 'lp' });
      for (i = 0; i < 3; i++) taiko(1, 0.7 + 0.15 * i, 0.35 + i * 0.42, 0.6, 'lp' + i);
      hora(nt(0, -2), 0.9, 0.22, 0.4, 0.4); hora(nt(3, -2), 0.9, 0.2, 1.3, 0.4);
      return;
    }
    A.arp(hi([0, 2, 3, 5, 7, 8, 10, 12, 13, 15]), 0.06, { preset: 'koto', vol: 0.24, cresc: 0.5, reverb: rv(0.3) });
    A.arp(hi([5, 8, 10]), 0.09, { preset: 'chime', vol: 0.14, delay: 0.62, reverb: rv(0.4) });
    taiko(1, 1, 0.6, 0.6, 'lpe'); A.crash({ vol: 0.16, delay: 0.6, dur: 1.2 });
  };
  // 国を取った：地図が その子の色に塗られる（all = 8つの国ぜんぶ）
  Sfx.took = function (all) {
    var b = 60 / 184 / 2;
    if (all) tookAt = A.now();
    A.duck(0.7, 1.0);
    taiko(1, 1, 0, 0.6, 'tk1'); taiko(1, 1, 0.32, 0.6, 'tk2');
    A.noise({ color: 'pink', dur: 0.3, attack: 0.3, release: 0.4, vol: 0.1, filter: { type: 'bandpass', freq: 500, slideTo: 3000, slideTime: 0.7, q: 0.8 }, tag: 'tkw' });   // 色がひろがる
    A.arp(degs(all ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 10]), 0.05, { preset: 'bell', vol: 0.14, cresc: 0.5, delay: 0.1, reverb: rv(0.3) });
    ph(all ? '0 2 3 5 | 5+8+10! - - - | 8+10+13! - 10+13+15! - | - - . .' : '-2 0 2 3 | 5+8+10! - - .',
      { bpm: 184, div: 2, inst: { preset: 'brass', vol: 0.25, attack: 0.008 }, delay: 0.32, reverb: rv(0.3), oct: -1 });
    taiko(1, 1, 0.32 + b * 4, 0.6, 'tk3');
    A.crash({ vol: 0.14, delay: 0.32 + b * 4, dur: 1.0 });
    if (all) { taiko(1, 1, 0.32 + b * 8, 0.6, 'tk4'); taiko(1, 1, 0.32 + b * 10, 0.6, 'tk5'); suzu(1.3, 0.32 + b * 10); }
  };
})();
