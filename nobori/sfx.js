/*
 * ほしのぼり — 音はすべてここ（spec §4 の表）。ゲーム本体からは NB.Sfx.xxx() の形で呼ぶ。
 * 合成は KG.Audio。鳴らせないとき（解除前など）は KG.Audio が黙って捨てるので、ここでは ready を見ない。
 *
 * れんさ音：連続正解のたびに五音音階を1段上がる。いま鳴っている BGM の小節の和音に合わせた五音音階から選ぶので、
 * いつ打っても濁らない。着地のマリンバは、その2段上（3度上）。
 * BGM はギア連動の5パート：1=ベース＋パッド 2=＋ハット 3=＋キック・クラップ 4=＋アルペジオ 5=＋メロディ・きらめき。
 * テンポもギアで上がる（108 → 126。ラストスパート +8、延長フライト +16）。加速が耳でもわかるように
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  function A() { return KG.Audio; }

  // 小節ごとの和音（C → Am → F → G）と、それぞれに合わせた五音音階（半音の並び）
  var CHORDS = [
    { root: 0, tones: [0, 4, 7], penta: [0, 2, 4, 7, 9] },     // C
    { root: 9, tones: [9, 0, 4], penta: [9, 0, 2, 4, 7] },     // Am
    { root: 5, tones: [5, 9, 0], penta: [5, 7, 9, 0, 2] },     // F
    { root: 7, tones: [7, 11, 2], penta: [7, 9, 11, 2, 4] },   // G
  ];
  var LADDER = CHORDS.map(function (c) {
    var out = [], m;
    for (m = 72; m <= 98; m++) if (c.penta.indexOf(m % 12) >= 0) out.push(m);   // C5 から2オクターブ
    return out;
  });

  var bgm = null;
  var level = 0;                 // いまの BGM のレイヤー（ギア − 1）
  var BRIGHT = [['hat', 1], ['clap', 2], ['arp', 3], ['lead', 4], ['twinkle', 4]];   // こもらせるときにしぼる明るいパートと、そのレイヤー
  var BPM = [108, 112, 116, 120, 126];       // レイヤー（ギア − 1）ごとのテンポ
  var boost = 0;                             // ラストスパート・延長フライトで足すテンポ
  function tempo(ramp) { if (bgm) bgm.setBpm(BPM[level] + boost, ramp == null ? 0.8 : ramp); }
  var transpose = 0;
  var muffleTimer = 0;
  var lastNote = 79;

  function chordNow() {
    var p = bgm && bgm.position ? bgm.position() : null;
    return p ? ((p.bar % 4) + 4) % 4 : 0;
  }

  // 連続正解 n 回目のれんさ音（MIDI）。上がりきったら上の1オクターブをくり返す
  function chainNote(n, up) {
    var lad = LADDER[chordNow()], top = lad.length - 1, i = Math.max(0, n | 0) + (up | 0);
    if (i > top) i = top - 4 + ((i - top - 1) % 5);
    return lad[Math.max(0, Math.min(top, i))] + transpose;
  }

  function bgmDef() {
    return {
      bpm: 112, div: 4, bar: 16, vol: 0.3,
      tracks: {
        bass: { inst: { preset: 'bass', vol: 0.42 }, layer: 0,
          notes: 'C2 . . . . . C2 . G2 . . . C3 . . . | A1 . . . . . A1 . E2 . . . A2 . . . | F1 . . . . . F1 . C2 . . . F2 . . . | G1 . . . . . G1 . D2 . . . G2 . B1 .' },
        pad: { inst: { preset: 'pad', vol: 0.13 }, layer: 0, stride: 16, gate: 0.98, reverb: 0.2,
          notes: 'C4+E4+G4 A3+C4+E4 F3+A3+C4 G3+B3+D4' },
        hat: { inst: 'hat', layer: 1, vol: 1.7, pan: 0.2, pat: 'x.o.x.o.x.o.x.oo' },
        kick: { inst: 'kick', layer: 2, vol: 0.5, pat: 'x.......x.....x.' },
        clap: { inst: 'clap', layer: 2, vol: 0.28, pat: '....x.......x...' },
        arp: { inst: { preset: 'pluck', vol: 0.3 }, layer: 3, stride: 2, pan: -0.25, reverb: 0.15,
          notes: 'C4 E4 G4 C5 G4 E4 G4 C5 | A3 C4 E4 A4 E4 C4 E4 A4 | F3 A3 C4 F4 C4 A3 C4 F4 | G3 B3 D4 G4 D4 B3 D4 G4' },
        lead: { inst: { preset: 'flute', vol: 0.2 }, layer: 4, stride: 2, echo: 0.2, reverb: 0.2,
          notes: 'E5 - G5 - C6 - G5 E5 | E5 - A5 - C6 - A5 - | F5 - A5 - C6 - A5 F5 | D5 - G5 - B5 - D6 -' },
        // ながれ星モードだけの、高いきらめき（うら拍）
        twinkle: { inst: { preset: 'bell', vol: 0.1 }, layer: 4, stride: 2, pan: 0.3, reverb: 0.3,
          notes: '. G6 . E6 . C7 . G6 | . E6 . C7 . A6 . E6 | . C7 . A6 . F6 . C7 | . D7 . B6 . G6 . D7' },
      },
    };
  }

  var Sfx = {
    unlock: function () { try { A().unlock(); } catch (e) { /* 音が出なくても遊べる */ } },
    setVolume: function (settings) {
      if (settings) A().setVolume({ sfx: settings.sfx, bgm: settings.bgm });
    },
    tap: function () { A().ui('tap'); },
    start: function () { A().ui('ok'); },

    // 打っている間のチャージ音：三角波 40ms、1文字ごとに +2 半音
    key: function (i) {
      var base = 76 + transpose;       // E5
      A().tone({ type: 'triangle', freq: A().freq(base + 2 * Math.min(i | 0, 6)), dur: 0.04, attack: 0.002, release: 0.05, vol: 0.2, jitter: 8 });
      A().noise({ dur: 0, attack: 0.0005, release: 0.018, vol: 0.08, filter: { type: 'highpass', freq: 3800 }, tag: 'nk' });
    },

    // 正解の瞬間：やわらかいキック＋風切り＋れんさ音。o = { combo, gear, rank, light, air }
    launch: function (o) {
      o = o || {};
      var a = A(), g = o.gear || 1, m = chainNote(o.combo || 0, 0), v = o.light ? 0.6 : 1;
      lastNote = m;
      if (!o.light) {
        // iPad のスピーカーは 150Hz より下が出ないので、キックは少し高めに置いて drive で倍音を足す
        a.tone({ type: 'sine', freq: 230, slideTo: 92, slideTime: 0.085, dur: 0.012, attack: 0.001, release: 0.1, vol: 0.36, drive: 0.35, priority: 0.5 });
        a.noise({ color: 'pink', dur: 0.05, attack: 0.02, release: 0.16, vol: 0.2 + 0.035 * g, filter: { type: 'bandpass', freq: 400, slideTo: 3000, slideTime: 0.17, q: 1.6 }, pan: -0.3, panTo: 0.4, tag: 'wind' });
      }
      a.noise({ dur: 0, attack: 0.0005, release: 0.03, vol: 0.16 * v, filter: { type: 'highpass', freq: 3200 }, tag: 'tick' });
      // れんさ音：三角波のプラック
      a.note(m, { type: 'triangle', attack: 0.002, decay: 0.16, sustain: 0.18, release: 0.2, dur: 0.06, vol: 0.34 * v, reverb: 0.15, priority: 0.5 });
      a.note(m + 12, { preset: 'bell', vol: (o.rank === 'S' ? 0.13 : 0.07) * v, delay: 0.015, reverb: 0.2 });
      if (o.air) a.note(m + 19, { preset: 'chime', vol: 0.09, delay: 0.05, reverb: 0.3 });        // 空中の星をける「キン」
      // ギアが上がるほど、きらめきが重なる（ギア5 は「キラリン」と駆け上がる。和音の中の音だけ）
      if (g >= 4 && !o.light) a.note(chainNote((o.combo || 0) + 2, 0), { preset: 'bell', vol: 0.07, delay: 0.04 });
      if (g >= 5 && !o.light) a.note(chainNote((o.combo || 0) + 4, 0), { preset: 'chime', vol: 0.085, delay: 0.085, reverb: 0.3 });
      // 延長フライト：れんさ音の1オクターブ上を重ねる（和音の中の音なので濁らない。「まだ飛んでいる」が音でわかる）
      if (o.over > 0) a.note(Math.min(m + 12, 108), { preset: 'chime', vol: 0.12, delay: 0.07, reverb: 0.3 });
    },

    // 着地の「タン」：マリンバ（れんさ音の3度上）＋小さな着地音
    land: function (o) {
      var a = A(), m = (o && o.note) || chainNote((o && o.combo) || 0, 2);
      a.note(m, { preset: 'marimba', vol: 0.3, reverb: 0.12 });
      a.tone({ type: 'sine', freq: 190, slideTo: 120, slideTime: 0.05, dur: 0.008, attack: 0.001, release: 0.07, vol: 0.2, drive: 0.2 });
    },
    // れんさ音の3度上（着地が後から来ても、正解の瞬間の和音で鳴らせるように先に決めておく）
    landNote: function (combo) { return chainNote(combo || 0, 2); },

    // ギアゲージに粒が入る「チン」
    gauge: function (delay) { A().note(96 + transpose, { preset: 'bell', vol: 0.07, delay: delay || 0 }); },

    gearUp: function (g) {
      var a = A(), c = CHORDS[chordNow()], r = 72 + c.root + transpose, third = (c.tones[1] - c.root + 12) % 12;
      if (g >= 5) {
        // ながれ星モードに入った：駆け上がり＋和音＋長いシンバル（ギア4までとは別の合図）
        a.arp([r, r + third, r + 7, r + 12, r + 12 + third, r + 19, r + 24], 0.05, { preset: 'bell', vol: 0.2, cresc: 0.5, reverb: 0.3 });
        a.chord([r - 12, r - 12 + third, r - 5, r], { preset: 'epiano', dur: 0.5, vol: 0.22, strum: 0.02, delay: 0.34, reverb: 0.3 });
        a.noise({ dur: 0.05, attack: 0.01, release: 1.0, vol: 0.17, delay: 0.3, filter: { type: 'highpass', freq: 5500 }, tag: 'cym' });
        a.noise({ color: 'pink', dur: 0.2, attack: 0.18, release: 0.3, vol: 0.2, filter: { type: 'bandpass', freq: 500, slideTo: 5000, slideTime: 0.4, q: 1.1 }, tag: 'rise' });
      } else {
        a.arp([r + third, r + 7, r + 12], 0.065, { preset: 'bell', vol: 0.22, reverb: 0.25 });
        a.noise({ dur: 0.02, attack: 0.004, release: 0.5, vol: 0.14, filter: { type: 'highpass', freq: 6000 }, tag: 'cym' });
      }
      Sfx.setGear(g);
    },
    gearDown: function (g) {
      A().tone({ type: 'triangle', freq: 392, slideTo: 294, slideTime: 0.18, dur: 0.12, attack: 0.01, release: 0.12, vol: 0.14, filter: 1400 });
      Sfx.setGear(g);
    },

    // ばね雲：びよーん＋グリッサンド＋和音
    spring: function () {
      var a = A(), c = CHORDS[chordNow()], r = 60 + c.root + transpose;
      a.tone({ type: 'sine', freq: 170, slideTo: 620, slideTime: 0.2, dur: 0.16, attack: 0.003, release: 0.14, vol: 0.34, drive: 0.25, priority: 0.5 });
      a.run(72 + c.root + transpose, 10, 0.032, { preset: 'bell', vol: 0.15, cresc: 0.6, reverb: 0.3 });
      a.chord([r, r + (c.tones[1] - c.root + 12) % 12, r + 7, r + 12], { preset: 'epiano', dur: 0.45, vol: 0.26, strum: 0.018, delay: 0.1, reverb: 0.3 });
      a.noise({ color: 'pink', dur: 0.1, attack: 0.05, release: 0.5, vol: 0.3, filter: { type: 'bandpass', freq: 500, slideTo: 4200, slideTime: 0.4, q: 1.2 }, pan: -0.5, panTo: 0.5, tag: 'whoosh' });
      a.noise({ dur: 0.02, attack: 0.004, release: 0.7, vol: 0.13, delay: 0.1, filter: { type: 'highpass', freq: 6500 }, tag: 'cym' });
      a.duck(0.35, 0.5);
    },

    // ふみきり星を決めた大ジャンプ
    stepJump: function () {
      var a = A(), c = CHORDS[chordNow()], r = 72 + c.root + transpose;
      a.noise({ color: 'pink', dur: 0.08, attack: 0.03, release: 0.4, vol: 0.28, filter: { type: 'bandpass', freq: 450, slideTo: 3600, slideTime: 0.3, q: 1.3 }, tag: 'whoosh' });
      a.arp([r, r + 7, r + 12, r + 19], 0.05, { preset: 'bell', vol: 0.17, reverb: 0.3, delay: 0.04 });
    },

    // ミス：低い「ボッ」＋ BGM が 0.4 秒こもる
    miss: function () {
      A().miss({ vol: 1 });
      Sfx.muffle(0.4);
    },
    // BGM をこもらせる。KG.Audio にバスのローパスが無いので、明るいパートを一瞬しぼって近い効果にする
    muffle: function (sec) {
      if (!bgm) return;
      var on = BRIGHT.filter(function (t) { return t[1] <= level; });      // いま鳴っているパートだけ
      on.forEach(function (t) { bgm.fade(t[0], 0.08, 0.04); });
      A().duck(0.3, sec);
      clearTimeout(muffleTimer);
      muffleTimer = setTimeout(function () {
        if (bgm) BRIGHT.forEach(function (t) { if (t[1] <= level) bgm.fade(t[0], 1, 0.25); });
      }, sec * 1000);
    },
    // ミスではない知らせ（やくぶん・大きい位から・分数の打ち方）
    soft: function () {
      A().note(76 + transpose, { preset: 'marimba', vol: 0.2 });
      A().note(72 + transpose, { preset: 'marimba', vol: 0.18, delay: 0.09 });
    },
    reveal: function () { A().note(67 + transpose, { preset: 'epiano', vol: 0.18, dur: 0.25 }); },
    charm: function () { A().arp([84, 88, 91].map(function (x) { return x + transpose; }), 0.05, { preset: 'chime', vol: 0.14, reverb: 0.3 }); },
    passed: function () { A().arp([79, 84, 88, 91].map(function (x) { return x + transpose; }), 0.045, { preset: 'bell', vol: 0.16, reverb: 0.3 }); },

    spurt: function () {
      A().noise({ color: 'pink', dur: 0.5, attack: 0.45, release: 0.2, vol: 0.2, filter: { type: 'bandpass', freq: 600, slideTo: 5000, slideTime: 0.6, q: 1 }, tag: 'rise' });
      boost = 8;
      tempo(1.2);
    },
    overtime: function () {
      A().phrase('G5 C6 E6 G6!', { bpm: 200, div: 2, inst: { preset: 'bell', vol: 0.2 }, reverb: 0.3 });
      boost = 16;
      tempo(0.8);
    },
    lastJump: function () {
      var a = A();
      a.tone({ type: 'sine', freq: 200, slideTo: 760, slideTime: 0.5, dur: 0.4, attack: 0.01, release: 0.3, vol: 0.26, drive: 0.2 });
      a.run(72 + transpose, 14, 0.05, { preset: 'bell', vol: 0.15, cresc: 0.7, reverb: 0.35 });
      a.noise({ color: 'pink', dur: 0.4, attack: 0.3, release: 0.6, vol: 0.26, filter: { type: 'bandpass', freq: 400, slideTo: 3800, slideTime: 0.8, q: 1.1 }, tag: 'whoosh' });
      a.duck(0.5, 1.2);
    },
    result: function (win) {
      A().phrase(win ? 'C5 E5 G5 C6+E6+G6! - - .' : 'E5 G5 C6+E6! - .', { bpm: 150, div: 4, inst: { preset: 'marimba', vol: 0.34 }, reverb: 0.25 });
    },
    count: function (i) { A().note(84 + (i % 5) * 2 + transpose, { preset: 'marimba', vol: 0.1 }); },

    // ---- BGM
    startBgm: function (gear) {
      if (!bgm) bgm = A().seq(bgmDef());
      level = Math.max(0, (gear || 1) - 1);
      boost = 0;
      tempo(0);
      bgm.setLevel(level, 0);
      bgm.start({ fadeIn: 0.3 });           // もう鳴っていれば何もしない
    },
    stopBgm: function (fade) { if (bgm) bgm.stop(fade == null ? 0.8 : fade); },
    setGear: function (g) {
      level = Math.max(0, Math.min(4, (g | 0) - 1));
      if (bgm) bgm.setLevel(level, 0.35);
      tempo();
    },
    calm: function () { level = 0; boost = 0; if (bgm) { tempo(1); bgm.setLevel(0, 0.8); } },
    pause: function () { A().pauseAll(); },
    resume: function () { A().resumeAll(); },
    // 絵を拍に合わせる用（0〜1。鳴っていなければ null）
    beatPhase: function () { var p = bgm && bgm.position ? bgm.position() : null; return p ? ((p.step % 4) + p.phase) / 4 : null; },
    // 耳の代わりの数値確認用（KG.Audio.render の中で BGM を組み立てる・れんさ音の並びを読む）
    _bgmDef: bgmDef,
    _ladder: function (chord) { return LADDER[chord].slice(); },
    _chords: CHORDS,
  };

  NB.Sfx = Sfx;
})();
