/*
 * ほしのぼり — 音はすべてここ（spec §4 の表）。ゲーム本体からは NB.Sfx.xxx() の形で呼ぶ。数値は tune.js の SFX。
 * 合成は KG.Audio。鳴らせないとき（解除前など）は KG.Audio が黙って捨てるので、ここでは ready を見ない。
 *
 * ■ れんさ音（核）：きれいな正解のたびに、いま鳴っている BGM の小節の和音に合う五音音階を1段上がる（2オクターブ上がったら、
 *   上の1オクターブをめぐる）。着地のマリンバはその2段上（3度上）で、1問が2音のモチーフになる。キーの音は、次のれんさ音へ
 *   下から歩いて入る2音（けたの多い答えが「タ・タ・ターン」になる）。どれも同じ音階の中の音なので、いつ打っても濁らない。
 *   ミスでは音階を下げない（tune.js の MISS_DROP）。かわりに BGM がこもり、次の正解でぱっと開く。
 * ■ BGM：明るく軽いエレクトロ・ポップ。ギア 1〜5 で5パートが増える
 *   （1=ベース＋コード 2=＋ハット 3=＋キック・スナップ・メロディ 4=＋分散和音 5=＋高い鈴・オープンハット）。テンポもギアで上がる。
 *   16 小節（A 8 小節＋B 8 小節）。ゾーンで調と音色が変わる：町の空・雲の上・夕やけは全音ずつ上がり、メロディの音色が変わる。
 *   星空・オーロラ・月は、パッドとフルートとこだまする鈴の、広がりのある編成（ドラムは半分の速さ）。
 *   待機・結果は、静かな 8 小節。延長フライトは 2 小節のくり返しで、1問ごとに半音上がる。
 *   iPad のスピーカーは 150Hz より下が出ないので、ベースはひずみで倍音を足し、コードは 260〜520Hz に置く。
 * ■ ふみきり星：時計が止まっている間、BGM はドラムとメロディがぬけて こもる（静けさ）。決めた瞬間にぜんぶ戻る（解放）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var TU = NB.Tune.SFX;
  function A() { return KG.Audio; }
  function rv(x) { return x * TU.REVERB; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function fold(m, lo) { while (m < lo) m += 12; while (m >= lo + 12) m -= 12; return m; }     // lo から1オクターブの中へ

  // ================================================================== 和音と音階
  // 和音 = [根音, 第3音までの半音, 五音音階の組]。組は3つだけ（C・Am ／ F・Dm ／ G・Em）
  var CH = { C: [0, 4, 0], G: [7, 4, 2], Am: [9, 3, 0], F: [5, 4, 1], Em: [4, 3, 2], Dm: [2, 3, 1] };
  var PENTA = [[0, 2, 4, 7, 9], [0, 2, 5, 7, 9], [2, 4, 7, 9, 11]];
  var LAD = PENTA.map(function (pc) { var out = [], m; for (m = 57; m <= 103; m++) if (pc.indexOf(m % 12) >= 0) out.push(m); return out; });
  // 「1段目」は C5（G・Em の組は B4）。こうそろえると、和音が変わっても、段が上がれば音はかならず高くなる
  var LAD0 = LAD.map(function (l) { var i = 0; while (l[i] < 71) i++; return i; });
  var TOP = 10;                  // 2オクターブ上がりきった段
  function rung(step) { return step <= TOP ? Math.max(0, step) : TOP - 4 + (step - TOP - 1) % 5; }
  function tone(set, i) { var l = LAD[set]; return l[clamp(LAD0[set] + i, 0, l.length - 1)]; }
  // m（調を足す前の MIDI）から、その音階を n 段上がった音
  // Hz → いちばん近い、その音階の音（調を足す前の Hz）。キャラの声の「はじまり」と「おわり」を、鳴っている曲に合わせる
  function voiceHz(set, hz) {
    var m = Math.round(69 + 12 * Math.log(hz / 440) / Math.LN2), i, pc = PENTA[set];
    for (i = 0; i < 3; i++) { if (pc.indexOf((m + i) % 12) >= 0) { m += i; break; } if (pc.indexOf((m - i) % 12) >= 0) { m -= i; break; } }
    return 440 * Math.pow(2, (m - 69) / 12);
  }
  // メダルの「キラン」（待機の曲はハ長調なので、ド・ミ・ソだけ）。色が上がるほど高く、虹・極は音の数がふえる。てっぺんは 3.1kHz まで（それより上の鐘が続くと耳に痛い）
  var MEDAL = { bronze: [84, 88, 91], silver: [88, 91, 96], gold: [91, 96, 100], rainbow: [84, 88, 91, 96, 100], kiwami: [79, 84, 88, 91, 96, 100, 103] };
  function above(set, m, n) { var l = LAD[set], i = 0; while (i < l.length - 1 && l[i] < m) i++; return l[Math.min(l.length - 1, i + n)]; }

  // ================================================================== 曲
  // 和音ごとの声部：[ベース, コードの3声（となりの和音となめらかにつながる転回形）]
  var VO = { C: [48, 64, 67, 72], G: [43, 62, 67, 71], Am: [45, 64, 69, 72], F: [41, 65, 69, 72], Em: [40, 64, 67, 71], Dm: [50, 65, 69, 74] };
  var SEC = { A: 'C G Am F C G F G', B: 'F G Em Am Dm G C G', M: 'F G Em Am F G C C', N: 'Am F C G Am F G G', H: 'C Am F G C Am F G', O: 'C C' };
  // メロディ（8分音符。どの小節も、その和音の五音音階の中の音だけ＝れんさ音と半音でぶつからない）
  var LEAD = {
    A: 'E5 . G5 . A5 G5 . E5 | D5 . . B4 D5 . G5 . | E5 . G5 . A5 G5 . E5 | F5 - - . D5 . C5 . | E5 . G5 . C6 A5 . G5 | A5 . G5 . D5 . B4 . | C5 . F5 . A5 - G5 F5 | G5 - - - . D5 E5 G5',
    B: 'A5 - . A5 C6 - A5 . | B5 - . B5 D6 - B5 . | G5 - . G5 B5 - G5 E5 | A5 - - - . E5 A5 C6 | D6 - C6 A5 F5 - A5 . | G5 - B5 - D6 - . . | E6 - - D6 C6 - G5 . | A5 . G5 . D5 . G5 .',
    M: 'C6 - - - A5 - - - | B5 - - - D6 - - - | E6 - - - - - B5 - | C6 - - - A5 - - - | A5 - - - C6 - F6 - | D6 - - - B5 - G5 - | E6 - - - - - - - | . . G5 - C6 - E6 -',
    N: 'E6 - - - C6 - A5 - | A5 - - - - - C6 - | G5 - - - E6 - - - | D6 - - - - - B5 - | C6 - - - E6 - - - | C6 - - - A5 - F5 - | G5 - - - B5 - D6 - | D6 - - - - - . .',
    H: 'E5 - G5 - C6 - - - | . . A5 - E5 - - - | F5 - A5 - C6 - - - | . . B5 - D6 - G5 - | E6 - - - C6 - G5 - | A5 - - - . . E5 - | F5 - A5 - G5 - F5 - | G5 - - - - - . .',
  };
  // 1小節ぶんの型（16分音符 16 こ）。R=根音 O=その1オクターブ上 F=5度 X=コード W=パッド 0〜3=分散和音 4〜7=その1オクターブ上 a〜c=高い鈴
  var DAY = { bass: ['R..R..R...O.R.F.', 'R..R..R...O.O.R.'], stab: '..X...X...X...X.', arp: '0.23.21.0.23.23.', twk: '..b...a...c...b.' };
  var DAY2 = { bass: DAY.bass, stab: ['..X...X...X...X.', 'X..X..X...X...X.'], arp: '3.21.01.3.21.02.', twk: DAY.twk };
  var NIGHT = { bassN: 'R-------..R-F-O-', pad: 'W---------------', arpN: '4.5.6.5.7.6.5.6.', twk: '....b.......c...' };
  var NIGHT2 = { bassN: NIGHT.bassN, pad: NIGHT.pad, arpN: '7.6.5.6.4.5.6.5.', twk: '....c.......a...' };
  var HOME = { bass: 'R---......R-....', stab: '....X.......X...' };
  var OVER = { bass: 'R.R.R.R.R.R.O.R.', stab: DAY.stab, arp: '0.23.21.0.23.23.', twk: DAY.twk };
  var DRUM = {
    day: { hat: 'x.o.x.o.x.o.x.oo', rim: '....x..o....x...', kick: 'x...x...x...x...', clap: '....x.......x...', ohat: '..x...x...x...x.' },
    night: { hat: 'o.o.x.o.o.o.x.o.', rim: '........x..o....', kick: 'x.........x.....', clap: '........x.......', ohat: '..............x.' },
    moon: { hat: 'x...o...x...o...', kick: 'x...............', clap: '........x.......' },
    over: { hat: 'xoxoxoxoxoxoxoxo', rim: '....x..o....x.o.', kick: 'x...x...x...x...', clap: '....x.......x..x', ohat: '..x...x...x...x.' },
  };
  var SONG = {};                 // パターン名 → { key（半音）, ch（小節ごとの和音）}

  function fill(tpl, map) { return tpl.split('').map(function (c) { return map[c] === undefined ? c : map[c]; }); }
  function pattern(key, secs, tpl, extra) {
    var list = [].concat.apply([], secs.map(function (s) { return SEC[s].split(' '); })), p = { transpose: key }, k;
    for (k in tpl) p[k] = [];
    list.forEach(function (name, i) {
      var v = VO[name], hi = [v[1], v[2], v[3]].map(function (m) { return m + 24 > 96 ? m + 12 : m + 24; }).sort(function (a, b) { return a - b; });
      var map = { R: v[0], O: v[0] + 12, F: v[0] + 7, X: [v[1], v[2], v[3]], W: [v[3] - 12, v[1], v[2]],
        0: v[3] - 12, 1: v[1], 2: v[2], 3: v[3], 4: v[3], 5: v[1] + 12, 6: v[2] + 12, 7: v[3] + 12, a: hi[0], b: hi[1], c: hi[2] };
      for (k in tpl) p[k] = p[k].concat(fill(Array.isArray(tpl[k]) ? tpl[k][i % tpl[k].length] : tpl[k], map));
    });
    for (k in extra) p[k] = extra[k];
    return { p: p, info: { key: key, ch: list } };
  }
  function drums(d, lead, notes) { var o = { hat: d.hat, rim: d.rim || '.', kick: d.kick, clap: d.clap, ohat: d.ohat || '.' }; o[lead] = { notes: notes, stride: 2 }; return o; }
  // スナップ（軽いクラップ。声 2 つ）
  function snap(ev) {
    A().noise({ dur: 0.004, attack: 0.001, release: 0.11, vol: 0.2 * ev.vel, filter: { type: 'bandpass', freq: 1700, q: 0.8 }, tag: 'sn' });
    A().tone({ type: 'triangle', freq: 330, slideTo: 200, slideTime: 0.05, dur: 0, attack: 0.001, release: 0.06, vol: 0.1 * ev.vel });
  }
  // リム（ギア2 から入る、軽い「カッ」。声 1 つ）
  function rim(ev) { A().tone({ type: 'triangle', freq: 1750, slideTo: 1300, slideTime: 0.02, dur: 0, attack: 0.0005, release: 0.035, vol: 0.16 * ev.vel, fm: { ratio: 1.6, index: 2, decay: 0.02 } }); }
  function songDef() {
    var K = TU.ZONE_KEY, AB = LEAD.A + ' | ' + LEAD.B, BA = LEAD.B + ' | ' + LEAD.A, MN = LEAD.M + ' | ' + LEAD.N, NM = LEAD.N + ' | ' + LEAD.M;
    var list = {
      home: pattern(0, ['H'], HOME, { bell: { notes: LEAD.H, stride: 2 } }),
      z0: pattern(K[0], ['A', 'B'], DAY, drums(DRUM.day, 'leadA', AB)),            // 町の空
      z1: pattern(K[1], ['A', 'B'], DAY2, drums(DRUM.day, 'leadB', AB)),           // 雲の上
      z2: pattern(K[2], ['B', 'A'], DAY, drums(DRUM.day, 'leadC', BA)),            // 夕やけ（B から始まる）
      z3: pattern(K[3], ['M', 'N'], NIGHT, drums(DRUM.night, 'leadN', MN)),        // 星空
      z4: pattern(K[4], ['N', 'M'], NIGHT2, drums(DRUM.night, 'leadN', NM)),       // オーロラ
      z5: pattern(K[5], ['M', 'N'], NIGHT, drums(DRUM.moon, 'leadN', MN)),         // 月（低重力：ドラムがまばら）
    }, pats = {}, k, i;
    for (i = 0; i < 6; i++) list['o' + i] = pattern(K[i], ['O'], OVER, drums(DRUM.over, 'none', '.'));    // 延長フライト（そのゾーンの調で）
    for (k in list) { pats[k] = list[k].p; SONG[k] = list[k].info; }
    return {
      bpm: TU.BPM_HOME, div: 4, bar: 16, vol: TU.BGM_VOL, start: 'home', patterns: pats, onBar: onBar,
      tracks: {
        // ベース：150Hz より下は iPad で聞こえないので、帯域を 300Hz あたりに寄せて、ひずみで倍音を足す
        bass: { inst: { type: 'sawtooth', attack: 0.003, decay: 0.15, sustain: 0.6, release: 0.06, vol: 0.5, drive: 0.3, filter: { type: 'bandpass', freq: 280, peak: 900, decay: 0.1, q: 0.8 } }, layer: 0 },
        bassN: { inst: { type: 'sawtooth', attack: 0.02, decay: 0.3, sustain: 0.55, release: 0.15, vol: 0.4, filter: { type: 'bandpass', freq: 240, q: 0.7 } }, layer: 0 },      // 夜の3ゾーン：やわらかく長いベース
        stab: { inst: { preset: 'pluck', vol: 0.34 }, layer: 0, gate: 0.8, pan: -0.15, reverb: rv(0.1) },
        pad: { inst: { preset: 'pad', vol: 0.14 }, layer: 0, gate: 0.98, reverb: rv(0.3) },
        bell: { inst: { preset: 'epiano', vol: 0.2 }, layer: 0, stride: 2, reverb: rv(0.3), echo: rv(0.15) },
        hat: { inst: 'hat', layer: 1, vol: 1.5, pan: 0.2 },
        rim: { inst: rim, layer: 1, pan: -0.1 },
        kick: { inst: 'kick', layer: 2, vol: 0.45 },
        clap: { inst: snap, layer: 2, pan: 0.1 },
        leadA: { inst: { preset: 'lead', vol: 0.2 }, layer: 2, echo: rv(0.12), reverb: rv(0.12) },
        leadB: { inst: { type: 'glass', attack: 0.004, decay: 0.3, sustain: 0.3, release: 0.25, vol: 0.26 }, layer: 2, echo: rv(0.25), reverb: rv(0.15) },
        leadC: { inst: { preset: 'brass', vol: 0.17 }, layer: 2, echo: rv(0.2), reverb: rv(0.15) },
        leadN: { inst: { preset: 'flute', vol: 0.15 }, layer: 2, gate: 0.95, echo: rv(0.35), reverb: rv(0.3) },
        arp: { inst: { type: 'pulse25', attack: 0.002, decay: 0.09, sustain: 0.15, release: 0.08, vol: 0.19, filter: { freq: 2600, q: 1 } }, layer: 3, pan: -0.25, reverb: rv(0.12) },
        arpN: { inst: { preset: 'bell', vol: 0.11 }, layer: 3, pan: -0.25, echo: rv(0.3), reverb: rv(0.2) },
        twk: { inst: { preset: 'bell', vol: 0.12 }, layer: 4, pan: 0.3, reverb: rv(0.3) },
        ohat: { inst: { drum: 'hat', open: true, dur: 0.14, vol: 0.18 }, layer: 4, pan: -0.2 },
      },
    };
  }

  // ================================================================== 状態
  var bgm = null;
  var st = {
    level: 0, boost: 0,          // BGM のレイヤー（ギア − 1）と、足すテンポ
    home: true,                  // 待機・結果の静かな曲か
    zone: 0, over: 0, ot: false, // いまのゾーン／延長フライトで上げた半音／延長フライトの曲に入っているか
    key: 0, pend: null,          // 効果音の調（半音）と、小節の頭で切りかわる予約 { t, key }
    pat: 'home', heard: 'home',  // さいごに頼んだパターンと、鳴りはじめたのを確かめたパターン
    arrive: null, jump: false,   // ゾーンに入った和音を鳴らす予約／さいごの切りかえが「いますぐ」だったか
    armed: null,                 // startBgm で覚えた「次の音でプレイの曲へ」（そのときのレイヤー）
    hush: false, muffled: false, // ふみきり星の静けさ／ミスのこもり
    step: -1, combo: 0,          // れんさ音の段と、さいごに聞いた連続正解
    missed: 0,                   // いまの問題でミスしたか（1 = した／2 = おまもりが身代わりした）。キーの音が向かう段を決める
    last: 72, graceAt: 0, missAt: -9, launchAt: -9, flyAt: -9,
    way: null,                   // 道ごとの曲の順（ways.js の bgm。段 → どの曲か）。null ＝ 段の番号のまま
    skyAt: -9, starAt: -9,       // さいごに「くもり星が星座になった」「星座が つながった」を鳴らした時刻
    jumpAt: -9, jumpSec: 1.8,    // ラストジャンプを鳴らした時刻と、曲をしずめておく長さ（秒）
    dashAt: -9, dashEnd: 0,      // さいごに流れ星が流れた時刻と、流れおわるまでの秒（同じ瞬間の れんぞくの合図は、そのあとに）
    naoAt: -9, naoCh: null,      // さいごに「なおしが終わった」を鳴らした時刻と、その和音（すぐあとの花まるの音を、同じ和音で）
    bigAt: -9, big: 0,           // さいごに鳴らした大きい合図の時刻と、その大きさ（1 = ギアアップ／2 = ながれ星モード・ばね雲・ふみきり星）
  };

  function pos() { return bgm && bgm.position ? bgm.position() : null; }
  function chordNow() {
    var p = pos(), s = SONG[st.pat];
    if (st.jump && s && (!p || p.pattern !== st.pat)) return CH[s.ch[0]];      // 「いますぐ」切りかえた直後（前の曲がまだ 0.2 秒鳴っている）：新しい曲の頭の和音で
    s = p && SONG[p.pattern];
    return CH[s ? s.ch[p.bar % s.ch.length] : 'C'];
  }
  // 効果音の調。高くなりすぎないように −5〜+6 にたたむ
  function keyNow() {
    if (st.pend && A().now() >= st.pend.t) { st.key = st.pend.key; st.pend = null; }
    return ((st.key + st.over + 5) % 12 + 12) % 12 - 5;
  }
  function tempo(ramp) { if (bgm) bgm.setBpm(st.home ? TU.BPM_HOME : TU.BPM[st.level] + st.boost + TU.BPM_HOT * (st.hot || 0), ramp == null ? 0.8 : ramp); }
  function setPat(name, when) {
    if (st.pat === name) return;
    st.pat = name;
    st.jump = when === 'now';
    if (bgm) bgm.setPattern(name, when || 'bar');
  }
  function tune(i) { return st.way && st.way[i] != null ? st.way[i] : i; }
  // プレイの曲へ。startBgm は「次に音が鳴るとき切りかえる」と覚えるだけで（armed）、待機・入口の先の画面では、すぐあとの calm が取り消す
  // （静かな曲が頭から鳴りなおさない）。プレイの最初の音（キー・正解）が鳴るその場で、町の空の曲の頭に切りかわる
  function play() {
    if (st.armed == null) return;
    st.level = st.armed;
    st.armed = null;
    st.home = false;
    if (!bgm) return;
    bgm.setTranspose(0);
    setPat('z' + tune(0), 'now');
    if (SONG[st.pat]) { st.key = SONG[st.pat].key; st.pend = null; }      // 道によって1曲目の調がちがう：いま鳴らす音から、新しい曲の調で（小節の頭の知らせを待つと、1つめの正解だけ前の調になる）
    layers(0);
    tempo(0);
  }
  // BGM のパートと音量を、いまのギアに合わせる（ふみきり星の間はベースとコードだけ）。ギアが上がるほど、全体も少し大きい
  function layers(fade) {
    if (!bgm) return;
    bgm.setLevel(st.hush ? 0 : st.level, fade);
    bgm.setVolume(TU.BGM_VOL * (st.home ? TU.BGM_HOME : TU.BGM_GEAR[st.level]), fade);
  }
  // こもり・静けさを開く
  function openUp(sec) {
    st.muffled = false; st.hush = false;
    A().unmuffle(sec, 'bgm');
    layers(0.06);
  }
  // パターンが切りかわった小節の頭：効果音の調をそろえ、新しいゾーンの和音を1つ鳴らす（time は、その小節が鳴る時刻）
  function onBar(bar, time, s) {
    var name = s.pat.name, info = SONG[name], a = A(), r, c;
    if (name === st.heard) return;
    st.heard = name;
    st.pend = { t: time, key: info.key };
    if (st.arrive !== name) return;
    st.arrive = null;
    c = CH[info.ch[0]]; r = 60 + c[0] + info.key;
    a.chord([r, r + c[1], r + 7, r + 12], { preset: 'epiano', dur: 0.5, vol: 0.2, strum: 0.03, reverb: rv(0.35), at: time });
    a.note(r + 24, { preset: 'chime', vol: 0.1, reverb: rv(0.4), at: time + 0.12 });
  }

  // 同じ瞬間（同じフレーム）に合図が重なるときの交通整理：大きい合図が鳴っていたら、あとから来た音は飾りをへらす。
  // ギア5＋正解＋ばね雲＋「ぬいた」が1フレームに重なると 49 声を頼んでいた（上限 28）。にごりと、声のあふれを防ぐ
  function big(n) { st.bigAt = A().now(); st.big = n; }
  function crowd() { return A().now() - st.bigAt < 0.06 ? st.big : 0; }
  function same(at) { var g = A().now() - at; return g >= 0 && g < 0.06; }      // 同じ瞬間に鳴らした合図か
  function room(sec) { var g = A().now() - st.launchAt; return g >= 0 && g < sec ? sec - g : 0; }      // 正解の音から sec 秒たつまで、あと何秒か（正解の音を まるごと聞かせてから鳴らす合図に使う）
  // 大きい合図の余韻がまだ鳴っている間（1.2 秒）：とても速い子が、ながれ星モードの合図のすぐあとに ばね雲 をふむと、声の上限に届く
  function echo() { return A().now() - st.bigAt < 1.2 ? st.big : 0; }

  // 次の正解のれんさ音の段（連続正解が増えたら1段上がる／ミスで切れたら MISS_DROP 段下がる（既定は下がらない）／同じなら、そのまま）
  function nextStep(combo) {
    combo |= 0;
    if (combo > st.combo) return st.step + 1;
    if (combo < st.combo) return Math.max(0, rung(st.step) - TU.MISS_DROP);
    return Math.max(0, st.step);
  }

  // ================================================================== 効果音
  var Sfx = {
    unlock: function () { try { A().unlock(); } catch (e) { /* 音が出なくても遊べる */ } },
    setVolume: function (settings) { if (settings) A().setVolume({ sfx: settings.sfx, bgm: settings.bgm }); },
    tap: function () { A().ui('tap'); },
    start: function () { A().ui('ok'); },

    // 打っている間：次のれんさ音へ、下から歩いて入る（1打目は2段下、2打目からは1段下）
    key: function (i) {
      play();
      var a = A(), c = chordNow();
      var to = !st.missed ? st.step + 1 : st.missed === 2 ? Math.max(0, st.step) : Math.max(0, rung(st.step) - TU.MISS_DROP), r = rung(to) - (i > 0 ? 1 : 2);
      a.note(tone(c[2], r) + keyNow(), { type: 'triangle', dur: 0.04, attack: 0.002, release: 0.06, vol: 0.2, jitter: 6 });
      a.noise({ dur: 0, attack: 0.0005, release: 0.018, vol: 0.08, filter: { type: 'highpass', freq: 3800 }, tag: 'nk' });
    },

    // 正解の瞬間：ふみきりの「トッ」＋風切り＋れんさ音（同じフレームで鳴る）。
    // o = { combo, gear, rank, light（息つぎ・つなぎの手）, air, over, w（問題の重さ）, streak（しんそくの連続）, launchN（ランチ連鎖の何手目か）, step（段を直に指定）}
    // 手応えの段は、速さ（rank）だけで決めない：ギア・重さ・連続・空中を重ねる（しんそく＝毎回同じ最大の音、にしない）
    launch: function (o) {
      o = o || {};
      play();
      var a = A(), g = o.gear || 1, light = !!o.light, v = light ? 0.6 : 1, S = o.rank === 'S', streak = o.streak | 0, sp = [], i, busy = crowd();
      if (o.over > 0 && o.over * TU.OVER_RISE !== st.over) {        // 延長フライト：1問ごとに半音上がる
        st.over = o.over * TU.OVER_RISE;
        if (bgm) bgm.setTranspose(st.over);
      }
      st.step = o.step != null ? o.step : nextStep(o.combo);
      st.combo = o.combo | 0;
      st.missed = 0;
      var c = chordNow(), set = c[2], k = keyNow(), r = rung(st.step), m = tone(set, r) + k;
      st.last = m;
      if (st.muffled || st.hush) {                                  // ミスのこもり・ふみきり星の静けさが、正解でぱっと開く
        if (st.muffled && (st.hush || a.now() - st.missAt < TU.MISS_HOLD + TU.MISS_OPEN)) a.noise({ dur: 0.02, attack: 0.012, release: 0.28, vol: 0.07, filter: { type: 'highpass', freq: 5200 }, tag: 'open' });     // 高い音がもどる「シャッ」（まだこもっている間だけ）
        openUp(0.05);
      }
      if (!light) {
        // ふみきりの「トッ」。iPad のスピーカーは 150Hz より下が出ないので、330→135Hz に置いて drive で倍音を足す（雲をける、はずむ音）
        a.tone({ type: 'sine', freq: 330, slideTo: 135, slideTime: 0.08, dur: 0.012, attack: 0.001, release: 0.13, vol: 0.42, drive: 0.35, priority: 0.5 });
        a.noise({ color: 'pink', dur: 0.05, attack: 0.02, release: 0.15 + 0.015 * g, vol: 0.2 + 0.035 * g, filter: { type: 'bandpass', freq: 400, slideTo: 2400 + 250 * g, slideTime: 0.17, q: 1.6 }, pan: -0.3, panTo: 0.4, tag: 'wind' });
      }
      a.noise({ dur: 0, attack: 0.0005, release: 0.035, vol: 0.21 * v, filter: { type: 'highpass', freq: 3200 }, tag: 'tick' });
      // れんさ音：三角波のプラック。下からしゃくり上げて入る（跳ぶ感じ）。1オクターブ上の鈴は、速いほどはっきり
      a.note(m, { type: 'triangle', bend: TU.SCOOP ? -TU.SCOOP * (S ? 1.5 : 1) : 0, bendTime: 0.04, attack: 0.002, decay: 0.16, sustain: 0.18, release: 0.2, dur: 0.06, vol: 0.34 * v, reverb: rv(0.15), priority: 0.5 });
      if (busy < 2) a.note(m + 12, { preset: 'bell', vol: (S ? 0.13 : o.rank === 'B' ? 0.04 : 0.08) * v, delay: 0.015, reverb: rv(0.2) });
      if (!light && !busy) {
        // きらめき [何段上, 音色, 音量, 遅れ]。大事な順にならべて、上限（SPARKLE_MAX）まで
        if (o.over > 0) sp.push([5, 'chime', 0.12, 0.07]);                                   // 延長フライト：まだ飛んでいる
        if (g >= 5) sp.push([4, 'chime', 0.085, 0.085]);                                     // ながれ星モード：「キラリン」と駆け上がる
        if (streak >= 3) sp.push([5 + Math.min(streak - 2, 6), 'chime', 0.085, 0.11]);       // しんそくが続いた数だけ高い所で「キラ」
        if (o.air) sp.push([8, 'chime', 0.09, 0.05]);                                        // 空中の星をける「キン」
        if (g >= 4) sp.push([2, 'bell', 0.07, 0.04]);
        if (S) sp.push([3, 'bell', 0.07, 0.03]);
        // 前の正解から 0.7 秒たっていない（とても速い子）・大きい合図の余韻の中なら1つだけ。余韻は短く切る（チャイムの長い尾が重なると、声の上限 28 に届く）
        var max = a.now() - st.launchAt < 0.7 || echo() >= 2 ? 1 : TU.SPARKLE_MAX;
        for (i = 0; i < sp.length && i < max; i++) a.note(tone(set, r + sp[i][0]) + k, { preset: sp[i][1], decay: 0.35, release: 0.3, vol: sp[i][2], delay: sp[i][3], reverb: rv(0.3) });
      }
      if (!light && busy < 2) {
        // 重い問題を決めた：低い「ドン」と1オクターブ下を重ねる（軽い問題の しんそく と、重い問題の正解が同じ音にならない）
        var heavy = clamp(((o.w || 1) - 1) / 1.5, 0, 1);
        if (heavy > 0.2) {
          a.tone({ type: 'sine', freq: 250, slideTo: 110, slideTime: 0.12, dur: 0.02, attack: 0.001, release: 0.16, vol: 0.12 + 0.12 * heavy, drive: 0.4, priority: 0.5, tag: 'hv' });
          a.note(tone(set, r - 5) + k, { preset: 'marimba', vol: 0.09 + 0.09 * heavy, reverb: rv(0.2) });
        }
        // ランチ連鎖：1手ごとに、エンジンの風が高くなる（はじめの数手を、音で「発射」にする）
        if (o.launchN > 0) a.noise({ color: 'pink', dur: 0.12, attack: 0.08, release: 0.24, vol: 0.13 + 0.03 * Math.min(o.launchN, 5), filter: { type: 'bandpass', freq: 300 + 180 * o.launchN, slideTo: 1200 + 700 * o.launchN, slideTime: 0.26, q: 1.4 }, tag: 'rise' });
      }
      st.launchAt = a.now();
    },

    // ◆ 飛び方の大きさ（flight.js の S.fl）：小さいジャンプは launch の風だけ。大きいほど、ためのあとに 長く・高く・太い風が のびる。
    //   つぎの正解が来たら 前の風は とめて、つないで鳴らす（1秒に1問の子で、風が重なって うるさくしない）
    fly: function (f) {
      if (!f || f.tier < 1) return;
      var a = A(), p = clamp(f.pw, 0, 1.2), d = f.tame / 1000, quick = a.now() - st.flyAt < 0.75 ? 0.75 : 1;
      st.flyAt = a.now();
      a.noise({ color: 'pink', dur: 0.04 + 0.16 * p, attack: 0.03 + 0.05 * p, release: 0.16 + 0.42 * p, vol: (0.74 - 0.1 * p) * quick, filter: { type: 'bandpass', freq: 620, slideTo: 1800 + 2800 * p, slideTime: 0.16 + 0.3 * p, q: 1 }, pan: -0.4, panTo: 0.4, delay: d, tag: 'flywind' });
      if (f.tier >= 2) a.tone({ type: 'sine', freq: 230 + 60 * p, slideTo: 95, slideTime: 0.13 + 0.05 * p, dur: 0.02, attack: 0.002, release: 0.14 + 0.1 * p, vol: 0.1 + 0.14 * p, drive: 0.35, delay: d, tag: 'flyboom' });
      if (f.tier >= 3 && !f.big && !crowd()) a.arp([2, 4, 7].map(function (x) { return tone(CH_now().set, x) + keyNow(); }), 0.05, { preset: 'bell', vol: 0.07 + 0.05 * p, cresc: 0.4, delay: d + 0.08, reverb: rv(0.3) });
    },
    // 雲のかべを つきぬけた「ぼふっ」（雲の無い空では、光の輪の「シャラン」）。first ＝ いちばん最初の1ジャンプ
    pierce: function (cloud, first) {
      var a = A(), c = CH_now(), k = keyNow();
      if (cloud) a.noise({ color: 'pink', dur: 0.03, attack: 0.006, release: first ? 0.42 : 0.3, vol: first ? 0.9 : 0.72, filter: { type: 'bandpass', freq: 1700, slideTo: 420, slideTime: 0.26, q: 0.7 }, tag: 'pierce' });
      else a.noise({ dur: 0.02, attack: 0.004, release: 0.5, vol: 0.1, filter: { type: 'highpass', freq: 5600 }, tag: 'pierce' });
      if (first || !cloud) a.arp([4, 5, 7].map(function (x) { return tone(c.set, x) + k; }), 0.06, { preset: 'chime', vol: 0.12, delay: 0.05, reverb: rv(0.4) });
    },
    // ◆ 自分の記録を こえた：ロープが切れる「パン」＋ 五音音階を2オクターブ かけ上がって、大きな和音がひらく（1秒。1回に1度だけ）。大きい合図と重なったら、そのあとに
    record: function () {
      var a = A(), c = CH_now(), k = keyNow(), run = [], i, d = crowd() ? 0.26 : Math.max(0.04, room(0.16));
      for (i = 0; i < 9; i++) run.push(tone(c.set, i) + k);
      a.duck(0.55, 1.1);
      a.noise({ dur: 0.01, attack: 0.001, release: 0.12, vol: 0.24, filter: { type: 'bandpass', freq: 2100, q: 0.8 }, delay: d, tag: 'snap' });
      a.arp(run, 0.042, { preset: 'marimba', vol: 0.2, cresc: 0.5, delay: d + 0.03, reverb: rv(0.3) });
      a.chord([c.r - 12, c.r - 12 + c.t, c.r - 5, c.r, c.r + 12], { preset: 'epiano', dur: 0.7, vol: 0.27, strum: 0.02, delay: d + 0.42, reverb: rv(0.35) });
      a.arp([tone(c.set, 7) + k, tone(c.set, 9) + k, tone(c.set, 10) + k], 0.09, { preset: 'chime', vol: 0.13, delay: d + 0.5, reverb: rv(0.4) });
      a.noise({ dur: 0.04, attack: 0.006, release: 0.9, vol: 0.15, delay: d + 0.42, filter: { type: 'highpass', freq: 5800 }, tag: 'cym' });
    },

    // 着地の「タン」：マリンバ（れんさ音の2段上＝3度上）＋小さな着地音。段だけ先に決めておき、高さは着地の瞬間の和音で決める
    land: function (o) {
      var a = A(), c = chordNow(), r = o && o.note != null ? o.note : rung(st.step) + 2;
      a.note(tone(c[2], r) + keyNow(), { preset: 'marimba', vol: 0.3, reverb: rv(0.12) });
      a.tone({ type: 'sine', freq: 190, slideTo: 120, slideTime: 0.05, dur: 0.008, attack: 0.001, release: 0.07, vol: 0.2, drive: 0.2 });
    },
    landNote: function (combo) { return rung(nextStep(combo)) + 2; },

    // ギアゲージに粒が入る「チン」
    gauge: function (delay) { A().note(tone(chordNow()[2], TOP) + keyNow(), { preset: 'bell', vol: 0.07, delay: delay || 0 }); },

    // 倍率が上がった（×2 → ×3 → 流れ星 ×4）：和音の上昇＋シンバル。れんさ音のすぐあとに続く。
    // どの小節で上がっても、前の倍率のときより かならず高く・音の数も増える（和音の根音から始めると、×3 の合図が ×2 より低くなる小節があった）
    gearUp: function (g) {
      var a = A(), c = CH_now(), r = fold(c.r, g >= 5 ? 67 : 65), t = c.t, lo = [64, 69, 74][clamp(g - 2, 0, 2)], inv = [], m;
      for (m = lo; inv.length < (g >= 4 ? 4 : 3); m++) if ([0, t, 7].indexOf(((m - c.r) % 12 + 12) % 12) >= 0) inv.push(m);
      if (g > 5) { gearOver(g); Sfx.setGear(g); return; }
      big(g >= 5 ? 2 : 1);
      a.tone({ type: 'triangle', freq: 1500, slideTo: 900, slideTime: 0.02, dur: 0, attack: 0.0005, release: 0.03, vol: 0.12, tag: 'gk' });      // ギアがかみ合う「カチッ」（その瞬間に鳴る。上がる3音は、れんさ音のあとに続く）
      if (g >= 5) {
        // ながれ星モードに入った：駆け上がり＋和音＋長いシンバル（ギア4までとは別の合図）
        a.arp([r, r + t, r + 7, r + 12, r + 12 + t, r + 19, r + 24], 0.05, { preset: 'bell', vol: 0.24, cresc: 0.5, reverb: rv(0.3), delay: 0.06 });
        a.chord([r - 12, r - 12 + t, r - 5, r], { preset: 'epiano', dur: 0.5, vol: 0.38, strum: 0.02, delay: 0.38, reverb: rv(0.3) });
        a.noise({ dur: 0.05, attack: 0.01, release: 1.0, vol: 0.17, delay: 0.36, filter: { type: 'highpass', freq: 5500 }, tag: 'cym' });
        a.noise({ color: 'pink', dur: 0.2, attack: 0.18, release: 0.3, vol: 0.2, filter: { type: 'bandpass', freq: 500, slideTo: 5000, slideTime: 0.4, q: 1.1 }, tag: 'rise' });
      } else {
        a.arp(inv, 0.065, { preset: 'bell', vol: 0.22, reverb: rv(0.25), delay: 0.09 });
        if (g >= 4) a.chord([r, r + t, r + 7], { preset: 'epiano', dur: 0.35, vol: 0.11, strum: 0.02, delay: 0.285, reverb: rv(0.3) });      // ×3：上がりきった所で、和音が ひらく
        a.noise({ dur: 0.02, attack: 0.004, release: g >= 4 ? 0.7 : 0.5, vol: 0.14, delay: 0.09, filter: { type: 'highpass', freq: 6000 }, tag: 'cym' });
      }
      Sfx.setGear(g);
    },
    // ★ 極：正解の音のあとに、ガラスの鈴が 5つ かけ上がって ひびく（ほかの正解には出ない音色）
    kiwami: function () {
      var a = A(), c = CH_now(), r = fold(c.r, 72);
      a.arp([r, r + 7, r + 12, r + 12 + c.t, r + 19], 0.04, { type: 'glass', attack: 0.004, decay: 0.25, sustain: 0.12, release: 0.5, vol: 0.2, cresc: 0.35, reverb: rv(0.45), delay: 0.11 });
      a.noise({ dur: 0.02, attack: 0.004, release: 0.5, vol: 0.08, delay: 0.3, filter: { type: 'highpass', freq: 7000 }, tag: 'cym' });
    },
    // 減速：下がるメロディにしない（責めない）。空気がぬける「フッ」だけ
    gearDown: function (g) {
      A().noise({ color: 'pink', dur: 0.04, attack: 0.02, release: 0.22, vol: 0.26, filter: { type: 'bandpass', freq: 1800, slideTo: 420, slideTime: 0.22, q: 1.2 }, tag: 'fuu' });
      Sfx.setGear(g);
    },
    // ---- 時計と分かれ道（第8版）
    // 考え中で時計が止まった：息をつくような、やわらかい2音（下がらない。急がなくていい、の合図なので、小さく）
    clockStop: function () {
      var a = A(), c = CH_now();
      a.note(c.r + 7, { type: 'glass', attack: 0.02, decay: 0.3, sustain: 0.1, release: 0.4, dur: 0.1, vol: 0.2, reverb: rv(0.35) });
      a.note(c.r + 12, { type: 'glass', attack: 0.02, decay: 0.3, sustain: 0.1, release: 0.5, dur: 0.1, vol: 0.17, delay: 0.14, reverb: rv(0.4), tag: 'cs2' });
    },
    // 分かれ道：曲が しずまって、左右から1つずつ（どっち？ と聞いている、おさまらない2音）。正解の音のあとに
    fork: function () {
      var a = A(), c = CH_now(), d = Math.max(0.1, room(0.24)), i, m = [c.r + 7, above(c.set, c.r + 12 - c.k, 1) + c.k];
      Sfx.hush(true, false);
      for (i = 0; i < 2; i++) {
        a.note(m[i], { preset: 'marimba', vol: 0.26, delay: d + 0.15 * i, pan: i ? 0.6 : -0.6, reverb: rv(0.3), tag: 'fk' + i });
        a.note(m[i] + 12, { preset: 'chime', vol: 0.09, delay: d + 0.02 + 0.15 * i, pan: i ? 0.6 : -0.6, reverb: rv(0.4), tag: 'fc' + i });
      }
    },
    // 雲へ とびうつった：風と、上がる2音。むずかしい みちは、1つ低い所から3音＋たいこ（「よし、いくぞ」）
    forkGo: function (hard) {
      var a = A(), c = CH_now(), k = keyNow();
      a.noise({ color: 'pink', dur: 0.06, attack: 0.03, release: 0.24, vol: 0.34, filter: { type: 'bandpass', freq: 600, slideTo: 2600, slideTime: 0.22, q: 1.1 }, tag: 'whoosh' });
      a.arp((hard ? [0, 2, 4] : [2, 4]).map(function (d) { return tone(c.set, d) + k; }), 0.055, { preset: 'bell', vol: 0.2, cresc: 0.3, reverb: rv(0.25) });
      if (hard) a.tom({ freq: 175, vol: 0.26, dur: 0.14 });
    },
    // むずかしい みちを 自分で解いた：星のかけら。x3 ＝ まちがえずに（大ジャンプ）：びよーん＋長い駆け上がり＋鈴の和音
    treasure: function (x3) {
      var a = A(), c = CH_now(), k = keyNow(), run = [], i;
      if (x3) Sfx.spring(true);
      for (i = 0; i < (x3 ? 4 : 3); i++) run.push(tone(c.set, 4 + i * 2) + k);
      a.arp(run, 0.07, { preset: 'chime', vol: x3 ? 0.11 : 0.14, cresc: 0.4, delay: x3 ? 0.42 : 0.1, reverb: rv(0.4) });
      a.chord([c.r + 12, c.r + 12 + c.t, c.r + 19], { preset: 'epiano', dur: 0.4, vol: x3 ? 0.13 : 0.16, strum: 0.03, delay: x3 ? 0.72 : 0.34, reverb: rv(0.35) });
    },
    // なおしを ぜんぶ終えた：花まる・金の星が出る瞬間
    naoAll: function () {
      var a = A(), g = a.now() - st.naoAt, c = g >= 0 && g < 1.2 && st.naoCh ? st.naoCh : CH_now(), r = fold(c.r, 65) + 12;      // naoDone の 0.5〜0.6 秒あとに鳴る：その余韻と同じ和音で（ドの和音に決めておくと、ファの和音の余韻と 半音でぶつかった）
      a.arp([r - 5, r, r + c.t, r + 7], 0.088, { preset: 'marimba', vol: 0.26, cresc: 0.2, reverb: rv(0.3) });
      a.chord([r - 12, r - 12 + c.t, r - 5, r], { preset: 'chime', vol: 0.16, strum: 0.03, delay: 0.3, reverb: rv(0.4) });
    },

    // 画面いっぱいの「もらった！」（present.js）：空から落ちてくる風の音 → 0.5秒で着いた「ポン」と、明るい ファンファーレ
    //   ride ＝ 乗り物の かざり：落ちてくる風のかわりに、下から上がってくる ふんしゃの音
    present: function (kind, ride) {
      var a = A(), up = kind === 'chara' || kind === 'moon';
      a.duck(0.8, up ? 2.4 : 2);                             // 待機の曲が どの和音の小節でも、ファンファーレ（ドの和音）と ぶつからないように しずめる
      if (ride) a.noise({ color: 'pink', dur: 0.4, attack: 0.2, release: 0.7, vol: 0.3, filter: { type: 'bandpass', freq: 340, slideTo: 1500, slideTime: 0.5, q: 0.8 }, tag: 'prw' });
      else a.noise({ color: 'pink', dur: 0.3, attack: 0.28, release: 0.16, vol: 0.20, filter: { type: 'bandpass', freq: 3600, slideTo: 700, slideTime: 0.45, q: 0.9 }, tag: 'prw' });
      a.note(48, { preset: 'marimba', vol: 0.23, delay: 0.5 });
      a.phrase(up ? 'C5 E5 G5 C6 - G5 C6 E6! - - .' : 'G5 C6 E6 G6! - - .', { bpm: 176, div: 4, inst: { preset: 'marimba', vol: 0.20 }, delay: 0.5, reverb: rv(0.3) });
      a.chord([60, 64, 67, 72], { preset: 'epiano', dur: 0.8, vol: 0.16, strum: 0.03, delay: up ? 0.95 : 0.78, reverb: rv(0.35) });
      a.arp([84, 88, 91, 96], 0.06, { preset: 'chime', vol: 0.10, delay: up ? 1.05 : 0.86, reverb: rv(0.4) });
    },

    // この道の曲の順（startPlay で1回）。つぎに音が鳴るとき、その道の1曲目から始まる
    way: function (list) { st.way = Array.isArray(list) ? list : null; },

    // ---- はらはら（thrill.js）
    // ずり落ちて、下の雲がふわっと受けとめた：雲の「ふわ」＋ はずんで上がる「ぽよん」。下がるメロディ・ブザーは使わない（まちがいの「ボッ」のすぐあとに鳴る）
    slip: function () {
      var a = A(), f = Math.pow(2, keyNow() / 12);
      a.noise({ color: 'pink', dur: 0.06, attack: 0.07, release: 0.26, vol: 0.2, filter: { type: 'bandpass', freq: 620, slideTo: 1500, slideTime: 0.3, q: 0.9 }, delay: 0.1, tag: 'fuwa' });
      a.tone({ type: 'sine', freq: 294 * f, slideTo: 440 * f, slideTime: 0.12, dur: 0.05, attack: 0.012, release: 0.16, vol: 0.2, drive: 0.15, vibrato: { rate: 18, depth: 26 }, delay: 0.24, tag: 'poyo' });
    },
    // よけるものが横から来る：小さな「トン トン」（同じ高さ。おどかさない）。つぎの式といっしょに、正解の音と同じ瞬間に頼まれるので、そのあとに鳴らす
    hazard: function () { var m = tone(chordNow()[2], 1) + keyNow(), a = A(), d = room(0.3); a.note(m, { preset: 'marimba', vol: 0.18, delay: d }); a.note(m, { preset: 'marimba', vol: 0.22, delay: d + 0.16, tag: 'hz2' }); },
    // 横を通りすぎた・道を替えた：風
    whoosh: function () { A().noise({ color: 'pink', dur: 0.1, attack: 0.06, release: 0.28, vol: 0.9, filter: { type: 'bandpass', freq: 700, slideTo: 2600, slideTime: 0.28, q: 0.8 }, pan: -0.6, panTo: 0.6, tag: 'pass' }); },
    // 連続の段（10・25・50）：段が上がるほど音の数がふえて、高くひらく（大きい合図と同じ瞬間なら、和音は そちらに まかせる）
    streak: function (stage) {
      var a = A(), c = CH_now(), k = keyNow(), run = [], i, n = 3 + 2 * clamp(stage | 0, 1, 3);
      for (i = 0; i < n; i++) run.push(tone(c.set, 2 + i) + k);
      a.arp(run, 0.05, { preset: 'chime', vol: 0.13, cresc: 0.4, reverb: rv(0.35), delay: same(st.dashAt) ? st.dashEnd : crowd() ? 0.34 : 0.12 });
      if (stage >= 2 && !crowd()) a.chord([c.r, c.r + c.t, c.r + 7, c.r + 12], { preset: 'epiano', dur: 0.6, vol: 0.19, strum: 0.025, delay: 0.16 + 0.05 * n, reverb: rv(0.35) });
    },
    // 道で はじめて会った なかま：上がる3音
    found: function () { var c = CH_now(), k = keyNow(); A().arp([3, 5, 7].map(function (d) { return tone(c.set, d) + k; }), 0.09, { preset: 'marimba', vol: 0.19, reverb: rv(0.3), delay: crowd() ? 0.75 : Math.max(0.08, room(0.28)) }); },
    // つつかれた：その子の声（k ＝ 何番目の しぐさか。moves.js）。どれも みじかく小さく。計算の音のじゃまをしない
    poke: function (id, k) {
      var a = A(), f = Math.pow(2, keyNow() / 12), v = [1, 1.12, 0.89][(k | 0) % 3], c = CH_now();
      function gl(type, f0, f1, t, d, vol, o) { a.tone(Object.assign({ type: type, freq: voiceHz(c.set, f0 * v) * f, slideTo: voiceHz(c.set, f1 * v) * f, slideTime: t, dur: t, attack: 0.008, release: 0.09, vol: vol, delay: d }, o || {})); }
      if (id === 'usagi') { gl('sine', 784, 1175, 0.07, 0, 0.2); gl('sine', 988, 1480, 0.07, 0.13, 0.18); }                                    // ぴょん ぴょん
      else if (id === 'neko') { gl('triangle', 560, 930, 0.11, 0, 0.2, { filter: { type: 'bandpass', freq: 1300, q: 1 } }); gl('triangle', 930, 520, 0.2, 0.12, 0.2, { filter: { type: 'bandpass', freq: 1300, slideTo: 700, slideTime: 0.2, q: 1 }, vibrato: { rate: 7, depth: 18 } }); }      // にゃー
      else if (id === 'penguin') { gl('pulse25', 392, 523, 0.05, 0, 0.2); gl('pulse25', 392, 523, 0.05, 0.12, 0.2); if (k === 1) a.noise({ color: 'pink', dur: 0.1, attack: 0.05, release: 0.25, vol: 0.2, delay: 0.2, filter: { type: 'bandpass', freq: 2600, slideTo: 900, slideTime: 0.3, q: 1 }, tag: 'pk' }); }
      else if (id === 'kitsune') { a.note(c.r + 12, { preset: 'marimba', vol: 0.22 }); a.note(c.r + 12, { preset: 'marimba', vol: 0.2, delay: 0.14, tag: 'pk2' }); if (k === 0) a.noise({ color: 'pink', dur: 0.03, attack: 0.02, release: 0.24, vol: 0.24, delay: 0.42, filter: { type: 'bandpass', freq: 1100, q: 0.7 }, tag: 'pk' }); }      // コン コン（どろん）
      else if (id === 'doragon') { gl('sawtooth', 247, 175, 0.22, 0, 0.16, { drive: 0.4, vibrato: { rate: 24, depth: 40 }, filter: { type: 'bandpass', freq: 700, q: 0.8 } }); a.noise({ color: 'pink', dur: 0.12, attack: 0.05, release: 0.22, vol: 0.2, delay: 0.08, filter: { type: 'bandpass', freq: 900, slideTo: 2200, slideTime: 0.25, q: 0.8 }, tag: 'pk' }); }
      else if (id === 'hoshi') a.arp([24, 31, 36].map(function (x) { return fold(c.r, 55) + x; }), 0.05, { preset: 'chime', vol: 0.15, decay: 0.4, release: 0.35, reverb: rv(0.3) });
      else if (id === 'hikouki') { a.noise({ dur: 0.12, attack: 0.08, release: 0.24, vol: 0.5, filter: { type: 'bandpass', freq: 1500, slideTo: 4200, slideTime: 0.26, q: 0.9 }, pan: -0.4, panTo: 0.4, tag: 'pk' }); gl('sine', 1047, 1397, 0.2, 0.03, 0.12, { attack: 0.05 }); }      // ヒュー
      else if (id === 'glider') { gl('sine', 1175, 1760, 0.14, 0, 0.13, { fm: { ratio: 2, index: 0.8, decay: 0.2 } }); a.note(c.r + 24, { preset: 'chime', vol: 0.12, delay: 0.18, tag: 'pk2' }); }
      else { a.noise({ color: 'pink', dur: 0.2, attack: 0.03, release: 0.3, vol: 0.4, filter: { type: 'bandpass', freq: 380, slideTo: 1300, slideTime: 0.3, q: 0.7 }, tag: 'pk' }); gl('triangle', 196, 330, 0.24, 0, 0.14, { drive: 0.3 }); }      // シュゴー
    },
    // なおし：1問 直せた（k ＝ 何問目・n ＝ 全部で）。問ごとに1段ずつ上がり、さいごの1問で和音がひらく
    naoOk: function (k, n) {
      var a = A(), c = CH_now(), key = keyNow(), run = [0, 2, 4].map(function (d) { return tone(c.set, 2 * (k - 1) + d) + key; });
      a.arp(run, 0.055, { preset: 'bell', vol: 0.18, cresc: 0.3, reverb: rv(0.3) });
      a.note(c.r + 12, { preset: 'marimba', vol: 0.2 });
      if (k >= n) a.chord([c.r, c.r + c.t, c.r + 7, c.r + 12], { preset: 'epiano', dur: 0.5, vol: 0.18, strum: 0.02, delay: 0.2, reverb: rv(0.35) });
    },
    // なおしが終わった：高さが のびる合図（かけ上がり）
    naoDone: function (n) {
      var a = A(), c = CH_now(), k = keyNow(), run = [], i;
      for (i = 0; i < 4 + 2 * clamp(n | 0, 1, 3); i++) run.push(tone(c.set, i) + k);
      st.naoAt = a.now(); st.naoCh = c;
      a.arp(run, 0.045, { preset: 'marimba', vol: 0.2, cresc: 0.4, reverb: rv(0.25) });
      a.chord([c.r + 12, c.r + 12 + c.t, c.r + 19], { preset: 'chime', vol: 0.15, strum: 0.03, delay: 0.05 * run.length, reverb: rv(0.35) });
    },
    // さいごの5秒：小さな「コッ」（1秒に1つ。だんだん大きく・高くはしない）
    tick: function () { A().tone({ type: 'sine', freq: 1180 * Math.pow(2, keyNow() / 12), dur: 0.03, attack: 0.001, release: 0.09, vol: 0.21, fm: { ratio: 2.5, index: 1.2, decay: 0.02 }, tag: 'tk' }); },

    // 新しいゾーンに入った：風がぬける音（調のない音）→ 次の小節の頭で BGM がそのゾーンの調・音色に変わり、和音が1つ鳴る（onBar）
    zone: function (i) {
      play();
      st.zone = i > 5 ? [4, 3, 5, 2][(i - 6) % 4] : clamp(i | 0, 0, 5);      // 月の先は、これまでの曲を べつの順で
      if (st.home) return;
      var name = (st.ot ? 'o' : 'z') + tune(st.zone), a = A();
      st.arrive = name;
      setPat(name, 'bar');
      a.noise({ color: 'pink', dur: 0.25, attack: 0.22, release: 0.5, vol: 0.17, filter: { type: 'bandpass', freq: 700, slideTo: 5200, slideTime: 0.6, q: 0.9 }, pan: -0.5, panTo: 0.5, tag: 'zone' });
      a.noise({ dur: 0.03, attack: 0.02, release: 0.9, vol: 0.07, delay: 0.3, filter: { type: 'highpass', freq: 6500 }, tag: 'zcym' });
    },

    // 5・10・15…れんぞくの大ジャンプ：びよーん＋音階の駆け上がり＋和音。つづくほど、駆け上がりが1段ずつ高い所から始まる（20 れんぞくまで）
    spring: function (soft) {                                // soft：ほかの音（星のかけら）を重ねるとき、少し下げる
      var v = soft ? 0.8 : 1, a = A(), c = CH_now(), k = keyNow(), run = [], i, lite = echo() >= 2, up = clamp(Math.floor(st.combo / 5) - 1, 0, 3);      // ながれ星モードの合図などと重なったら（余韻の中も）、びよーんと風と和音だけ
      for (i = 0; i < 7; i++) run.push(tone(c.set, up + i) + k);
      big(2);
      a.tone({ type: 'sine', freq: 170, slideTo: 620, slideTime: 0.2, dur: 0.16, attack: 0.003, release: 0.14, vol: 0.32 * v, drive: 0.25, vibrato: { rate: 26, depth: 60 }, priority: 0.5 });
      if (!lite) a.arp(run, 0.04, { preset: 'bell', vol: 0.15 * v, cresc: 0.6, reverb: rv(0.3) });
      a.chord([c.r - 12, c.r - 12 + c.t, c.r - 5, c.r], { preset: 'epiano', dur: 0.45, vol: (lite ? 0.2 : 0.26) * v, strum: 0.018, delay: 0.1, reverb: rv(0.3) });
      a.noise({ color: 'pink', dur: 0.1, attack: 0.05, release: 0.5, vol: 0.28 * v, filter: { type: 'bandpass', freq: 500, slideTo: 4200, slideTime: 0.4, q: 1.2 }, pan: -0.5, panTo: 0.5, tag: 'whoosh' });
      if (!lite) a.noise({ dur: 0.02, attack: 0.004, release: 0.7, vol: 0.13 * v, delay: 0.1, filter: { type: 'highpass', freq: 6500 }, tag: 'cym' });
      a.duck(0.35, 0.5);
    },

    // ふみきり星に乗った（時計が止まる）：BGM のドラムとメロディがぬけて こもる。星の音が1つ、長い余韻で鳴る。
    // くもり星（復習）は、くもった低い音。時計が動きだしたら（on = false）開く。正解のときは launch が先に開けている
    hush: function (on, cloudy) {
      on = !!on && (!st.home || st.armed != null);
      if (on === st.hush) return;
      play();
      if (!on) { openUp(0.1); return; }
      var a = A(), c = CH_now();
      st.hush = true;
      if (TU.HUSH > 0) a.muffle(TU.HUSH, { bus: 'bgm', attack: 0.35, hold: Infinity });
      layers(0.5);
      if (cloudy) {
        a.note(c.r + 7, { preset: 'marimba', vol: 0.16, delay: 0.22, reverb: rv(0.3) });
        a.noise({ color: 'pink', dur: 0.08, attack: 0.06, release: 0.3, vol: 0.12, delay: 0.16, filter: { type: 'lowpass', freq: 900 }, tag: 'moko' });
      } else {
        // 和音の5度と、その1段上（長い和音なら6度、短い和音なら7度）：おさまらずに ただよう2音
        a.note(c.r + 19, { preset: 'chime', vol: 0.11, delay: 0.22, reverb: rv(0.45) });
        a.note(above(c.set, c.r + 19 - c.k, 1) + c.k, { preset: 'chime', vol: 0.08, delay: 0.36, reverb: rv(0.45) });
      }
      a.noise({ dur: 0.1, attack: 0.3, release: 0.08, vol: 0.05, filter: { type: 'highpass', freq: 5000 }, tag: 'inhale' });     // 息をすう（時が止まる）
    },
    // ふみきり星を決めた大ジャンプ（解放）：風＋駆け上がり＋ひらいた和音＋シンバル。BGM は launch が戻している
    stepJump: function () {
      var a = A(), c = CH_now(), k = keyNow(), r = rung(st.step), run = [0, 2, 4, 5, 7].map(function (d) { return tone(c.set, r + d) + k; }), lite = echo() >= 2;
      big(2);
      a.noise({ color: 'pink', dur: 0.08, attack: 0.03, release: 0.42, vol: 0.28, filter: { type: 'bandpass', freq: 450, slideTo: 3800, slideTime: 0.3, q: 1.3 }, pan: -0.4, panTo: 0.4, tag: 'whoosh' });
      if (!lite) a.arp(run, 0.045, { preset: 'bell', vol: 0.17, cresc: 0.4, reverb: rv(0.3), delay: 0.04 });
      a.chord([c.r - 12, c.r - 5, tone(c.set, 1) + k, tone(c.set, 2) + k, tone(c.set, 4) + k], { preset: 'epiano', dur: 0.5, vol: 0.2, strum: 0.02, delay: 0.06, reverb: rv(0.35) });      // 五音音階をひらいて重ねた和音
      if (!lite) a.noise({ dur: 0.03, attack: 0.004, release: 0.8, vol: 0.13, delay: 0.05, filter: { type: 'highpass', freq: 6000 }, tag: 'cym' });
    },

    // ミス：やわらかい「ボッ」（下がるメロディ・ブザーは使わない）＋ BGM がこもる。次の正解（launch）でぱっと開く。来なくても開く
    miss: function () {
      var a = A(), f = Math.pow(2, keyNow() / 12);
      a.tone({ type: 'sine', freq: 208 * f, slideTo: 165 * f, slideTime: 0.08, dur: 0.05, attack: 0.004, release: 0.1, vol: 0.25, drive: 0.25 });
      a.noise({ color: 'pink', dur: 0.01, attack: 0.003, release: 0.08, vol: 0.14, filter: { type: 'lowpass', freq: 700 }, tag: 'puff' });
      st.muffled = true;
      st.missed = 1;
      st.missAt = a.now();
      if (st.hush) {
        // ふみきり星の間：深くこもって、静けさの深さまで戻る
        a.muffle(TU.MISS_MUFFLE, { bus: 'bgm', hold: Infinity });
        a.after(1.2, function () { a.muffle(TU.HUSH, { bus: 'bgm', attack: 0.6, hold: Infinity }); });      // 音の時計への予約（タイマーではない）。その前に正解して開けば、この予約は消える
      } else a.muffle(TU.MISS_MUFFLE, { bus: 'bgm', hold: TU.MISS_HOLD, release: TU.MISS_OPEN });
    },
    // ミスではない知らせ（やくぶん・大きい位から・分数の打ち方）：同じ高さで「コン コン」（下がらない）
    soft: function () {
      var m = tone(chordNow()[2], 3) + keyNow();
      A().note(m, { preset: 'marimba', vol: 0.2 });
      A().note(m, { preset: 'marimba', vol: 0.16, delay: 0.1, tag: 's2' });
    },
    // ヒントを おした・考え方が出た・次のキーが光った：やわらかく「ポーン」（ボタンを押した手応えになるので、曲にうもれない大きさに）
    assist: function () { A().note(CH_now().r + 12, { type: 'glass', attack: 0.004, decay: 0.4, sustain: 0.15, release: 0.35, dur: 0.12, vol: 0.24, reverb: rv(0.2) }); },
    // 答えを見せた：やわらかく「ポロン」（上がる2音）
    reveal: function () {
      var c = CH_now();
      A().note(c.r + 7, { preset: 'epiano', vol: 0.18, dur: 0.2 });
      A().note(c.r + 12, { preset: 'epiano', vol: 0.16, dur: 0.3, delay: 0.12 });
    },
    // 半分まで来た（タイムアタック）：「キラン」
    charm: function () { var c = CH_now(), r = fold(c.r, 65) + 12; A().arp([r, r + c.t, r + 7], 0.05, { preset: 'chime', vol: 0.14, reverb: rv(0.3) }); },
    // ゴーストをぬいた：風がすれちがって、4音かけ上がる
    passed: function () {
      var c = CH_now(), k = keyNow(), wait = crowd() ? 0.3 : 0;      // 大きい合図と重なったら、そのあとに続ける
      if (!wait) A().noise({ color: 'pink', dur: 0.05, attack: 0.04, release: 0.2, vol: 0.14, filter: { type: 'bandpass', freq: 2600, slideTo: 800, slideTime: 0.22, q: 1.5 }, pan: 0.6, panTo: -0.6, tag: 'pass' });
      A().arp([4, 5, 7, 9].map(function (d) { return tone(c.set, d) + k; }), 0.045, { preset: 'bell', vol: 0.16, reverb: rv(0.3), delay: wait });
    },

    // ラストスパート：タムの駆け上がり＋風。テンポが上がる
    spurt: function () {
      play();
      var a = A(), i;
      for (i = 0; i < 4; i++) a.tom({ freq: 180 + 45 * i, vol: 0.2 + 0.04 * i, dur: 0.12, delay: i * 0.085 });
      a.noise({ color: 'pink', dur: 0.4, attack: 0.36, release: 0.2, vol: 0.18, filter: { type: 'bandpass', freq: 600, slideTo: 5000, slideTime: 0.55, q: 1 }, tag: 'rise' });
      a.crash({ vol: 0.12, delay: 0.36 });
      st.boost = TU.BPM_SPURT;
      tempo(1.2);
    },
    // 延長フライトに入った：鈴の合図。BGM は2小節のくり返しになり、ここから1問ごとに半音ずつ上がる（launch）
    overtime: function () {
      play();
      A().phrase('G5 C6 E6 G6!', { bpm: 200, div: 2, inst: { preset: 'bell', vol: 0.2 }, reverb: rv(0.3), transpose: keyNow() });
      st.boost = TU.BPM_OVER;
      st.ot = true;
      if (!st.home) setPat('o' + tune(st.zone), 'now');
      tempo(0.8);
    },
    // 延長フライトの猶予（毎フレーム呼ばれる。0〜1）：残りが少なくなったら、小さな「コッ コッ」が速くなる
    grace: function (frac) {
      if (!(TU.GRACE_TICK > 0) || !(frac < TU.GRACE_TICK) || !(frac > 0)) return;
      var a = A(), now = a.now(), u = frac / TU.GRACE_TICK;
      if (now - st.graceAt < 0.14 + 0.2 * u) return;
      st.graceAt = now;
      a.tone({ type: 'sine', freq: 1320 * Math.pow(2, keyNow() / 12), dur: 0.01, attack: 0.001, release: 0.04, vol: 0.09 + 0.05 * (1 - u), fm: { ratio: 2.5, index: 1.2, decay: 0.02 }, tag: 'tk' });
    },
    // ラストジャンプ（スローモーション）：長いせり上がり＋2オクターブの駆け上がり＋てっぺんの星
    // clear ＝ 延長 15 問：てっぺんで、もう1回ファンファーレ
    lastJump: function (clear) {
      var a = A(), c = CH_now(), k = keyNow(), run = [], i;
      for (i = 0; i < 12; i++) run.push(tone(c.set, i) + k);
      a.tone({ type: 'sine', freq: 200, slideTo: 760, slideTime: 0.5, dur: 0.4, attack: 0.01, release: 0.3, vol: 0.2, drive: 0.2 });
      a.arp(run, 0.05, { preset: 'bell', vol: 0.14, cresc: 0.7, reverb: rv(0.35) });
      a.noise({ color: 'pink', dur: 0.4, attack: 0.3, release: 0.6, vol: 0.26, filter: { type: 'bandpass', freq: 400, slideTo: 3800, slideTime: 0.8, q: 1.1 }, tag: 'whoosh' });
      a.chord([c.r + 12, c.r + 19, c.r + 24], { preset: 'chime', vol: 0.2, strum: 0.03, delay: 0.62, reverb: rv(0.4) });
      if (clear) a.arp([84, 88, 91, 96], 0.09, { preset: 'chime', vol: 0.13, delay: 1.05, reverb: rv(0.4) });      // このころには曲が 待機（ハ長調）に替わっている
      st.jumpAt = a.now(); st.jumpSec = clear ? 2.6 : 1.8;
      a.duck(0.95, st.jumpSec);
    },
    // 結果：ゴーストに勝った（相手がいない回も）＝上がって主和音でおさまる。あと少し＝属和音でとまる（つづきがある感じ。しずまない）
    result: function (win, medal) {
      var a = A();
      if (win) {
        a.phrase('C5 E5 G5 C6+E6+G6! - - .', { bpm: 150, div: 4, inst: { preset: 'marimba', vol: 0.31 }, reverb: rv(0.25) });
        a.chord([60, 64, 67], { preset: 'epiano', dur: 0.5, vol: 0.16, delay: 0.3, reverb: rv(0.3) });
        a.noise({ dur: 0.02, attack: 0.004, release: 0.6, vol: 0.1, delay: 0.3, filter: { type: 'highpass', freq: 6000 }, tag: 'cym' });
      } else {
        a.phrase('E5 D5 G5+B5+D6 - - .', { bpm: 150, div: 4, inst: { preset: 'marimba', vol: 0.3 }, reverb: rv(0.25) });
        a.chord([55, 59, 62], { preset: 'epiano', dur: 0.4, vol: 0.14, delay: 0.2, reverb: rv(0.3) });
      }
      // メダルを取った：メダルの色ごとに高くなる「キラン」
      if (medal) a.arp(MEDAL[medal] || MEDAL.bronze, 0.06, { preset: 'chime', vol: 0.16, delay: 0.75, reverb: rv(0.35) });
    },
    count: function (i) { A().note(tone(0, (i | 0) % 10), { preset: 'marimba', vol: 0.1 }); },

    // ---- くもり星・お祝い・知らせ
    // くもり星をみがいた：「キュッ」と上がって「キラン」。星座になったとき（卒業）は、星が4つ順にともって和音になる
    polish: function (toSky) {
      var a = A(), c = CH_now(), r = fold(c.r, 79), b = fold(c.r, 65), i;
      a.tone({ type: 'sine', freq: 900, slideTo: 2400, slideTime: 0.11, dur: 0.07, attack: 0.004, release: 0.08, vol: 0.13, delay: 0.05 });
      a.arp([r, r + 7, r + 12], 0.055, { preset: 'chime', vol: 0.15, delay: 0.13, reverb: rv(0.35) });
      if (!toSky) return;
      st.skyAt = a.now();
      for (i = 0; i < 4; i++) a.note(b + [12, 19, 12 + c.t, 24][i], { preset: 'chime', vol: 0.13, delay: 0.34 + i * 0.11, pan: [-0.6, 0.5, -0.2, 0.7][i], reverb: rv(0.4), tag: 'sky' + i });
      a.chord([b - 12, b - 12 + c.t, b - 5, b], { preset: 'epiano', dur: 0.7, vol: 0.2, strum: 0.03, delay: 0.8, reverb: rv(0.35) });
    },
    // そらランクが上がった：ファンファーレ（ギア5の合図よりも長く、1回かぎりの音）
    rankUp: function () {
      var a = A();
      a.phrase('C5 E5 G5 C6 - E6 G6 C7! - - .', { bpm: 190, div: 4, inst: { preset: 'bell', vol: 0.24 }, reverb: rv(0.35) });
      a.chord([60, 64, 67, 72], { preset: 'epiano', dur: 0.9, vol: 0.24, strum: 0.03, delay: 0.55, reverb: rv(0.35) });
      a.noise({ dur: 0.05, attack: 0.01, release: 1.2, vol: 0.16, delay: 0.5, filter: { type: 'highpass', freq: 5500 }, tag: 'cym' });
    },
    // 結果の知らせ（結果のフレーズのあとに鳴る）。図鑑に増えた＝ページをめくって2音／なかまになった＝はずむ4音／月に着いた＝大きな和音
    unlock2: function (kind) {
      var a = A();
      if (kind === 'moon') {
        a.arp([72, 76, 79, 84, 88, 91, 96], 0.07, { preset: 'chime', vol: 0.16, cresc: 0.4, delay: 1.0, reverb: rv(0.4) });
        a.chord([48, 55, 64, 72], { preset: 'epiano', dur: 1.0, vol: 0.24, strum: 0.04, delay: 1.45, reverb: rv(0.4) });
      } else if (kind === 'chara') {
        a.phrase('G5 C6 . E6 G6!', { bpm: 170, div: 4, inst: { preset: 'marimba', vol: 0.26 }, delay: 1.0, reverb: rv(0.3) });
      } else {
        a.noise({ dur: 0.03, attack: 0.02, release: 0.07, vol: 0.1, delay: 1.0, filter: { type: 'bandpass', freq: 2400, slideTo: 5200, slideTime: 0.08, q: 1 }, tag: 'page' });
        a.arp([84, 91], 0.08, { preset: 'chime', vol: 0.15, delay: 1.06, reverb: rv(0.35) });
      }
    },

    // 星座が つながった：星が下から順にともって（4音）、和音でひらく。金の星座は、上にもう2音。大きい合図と重なったら、そのあとに続ける
    star: function (gold) {
      var a = A(), c = CH_now(), k = keyNow(), wait = crowd() ? 0.32 : 0.06, i, dup = same(st.skyAt), run = [2, 4, 5, 7].map(function (d) { return tone(c.set, d) + k; });
      st.starAt = a.now();
      // くもり星が星座になった合図（polish）と同じ瞬間：4つの星がともる形も和音も そちらが鳴らしているので、金の2音だけを、その和音のあとに
      if (dup) { if (gold) a.arp([tone(c.set, 9) + k, tone(c.set, 10) + k], 0.08, { preset: 'chime', vol: 0.15, delay: 0.95, reverb: rv(0.4) }); return; }
      for (i = 0; i < 4; i++) a.note(run[i], { preset: 'chime', vol: 0.13, delay: wait + i * 0.075, pan: [-0.5, 0.4, -0.2, 0.5][i], reverb: rv(0.4), tag: 'st' + i });
      a.chord([c.r, c.r + c.t, c.r + 7, c.r + 12], { preset: 'epiano', dur: 0.5, vol: 0.17, strum: 0.025, delay: wait + 0.34, reverb: rv(0.35) });
      if (gold) a.arp([tone(c.set, 9) + k, tone(c.set, 10) + k], 0.08, { preset: 'chime', vol: 0.13, delay: wait + 0.44, reverb: rv(0.4) });
    },
    // 10れんぞくからの 大ジャンプ：流れ星が、いっせいに流れる。上から下へ さらさらと落ちる音（流れた数だけ）＋風。ノーミスなら、着いた所で鈴がひらく（星座が つながった合図と同じ瞬間なら、ひらく和音は そちらに まかせる）
    dashEnd: function (n, clean) {
      var a = A(), c = CH_now(), k = keyNow(), run = [], i, m = clamp(n, 2, 6), d = crowd() ? 0.3 : 0.05;      // 大ジャンプの駆け上がり（0.28 秒）が てっぺんに着いてから：上がる音と下がる音を 同時に鳴らさない
      st.dashAt = a.now(); st.dashEnd = d + m * 0.045 + 0.08;
      for (i = 0; i < m; i++) run.push(tone(c.set, 5 + m - i) + k);
      a.arp(run, 0.045, { preset: 'bell', vol: m < 4 ? 0.18 : 0.15, reverb: rv(0.35), delay: d, priority: 0.2 });      // 必ず正解の音（れんさ音）と重なるので、少ない数でも うもれない大きさに
      a.noise({ color: 'pink', dur: 0.12, attack: 0.05, release: 0.45, vol: 0.26, filter: { type: 'bandpass', freq: 3600, slideTo: 700, slideTime: 0.42, q: 1.2 }, pan: 0.5, panTo: -0.5, delay: d - 0.05, tag: 'fall' });
      if (clean && !same(st.starAt)) a.chord([c.r + 12, c.r + 12 + c.t, c.r + 19], { preset: 'chime', vol: 0.14, strum: 0.03, delay: d + 0.05 + m * 0.045, reverb: rv(0.4) });
    },
    // さいごの1問：曲が静まって、とまった和音がひとつ（まだ決まらない感じ → 答えると ラストジャンプでひらく）
    finalAsk: function () {
      Sfx.hush(true, false);
      A().chord([67, 72, 77].map(function (m) { return m + keyNow(); }), { preset: 'epiano', dur: 0.6, vol: 0.18, strum: 0.05, reverb: rv(0.35) });
    },

    // 星空の後半で、天の川があらわれた：高い所から さらさらと おりてくる鈴（ゾーンの合図より小さく）
    galaxy: function () {
      var c = CH_now(), k = keyNow();
      A().arp([9, 7, 5, 4, 2].map(function (d) { return tone(c.set, d) + k; }), 0.06, { preset: 'chime', vol: 0.11, reverb: rv(0.4), delay: crowd() ? 0.35 : 0.1 });
    },

    // 夕やけの中ほどで、一番星の夕ぐれに変わった：低い所から ゆっくり のぼる3音（天の川より もっと小さく）
    twilight: function () {
      var c = CH_now(), k = keyNow();
      A().arp([0, 2, 4].map(function (d) { return tone(c.set, d) + k; }), 0.09, { preset: 'epiano', vol: 0.1, reverb: rv(0.4), delay: crowd() ? 0.35 : 0.1 });
    },

    // ---- タイムアタック
    // 5 段ごとの踊り場：小さな2音（いまの小節の和音の音階で）。上の段ほど高い
    drillFloor: function (k) {
      var set = chordNow()[2], key = keyNow();
      A().arp([tone(set, clamp(k + 1, 0, 10)) + key, tone(set, clamp(k + 3, 0, 10)) + key], 0.07, { preset: 'chime', vol: 0.12, reverb: rv(0.25), delay: 0.08 });
    },
    // よーい：とまった和音（sus4）。まだ決まらない感じ → ドン（drillGo）でひらく
    drillReady: function () { A().chord([67, 72, 77], { preset: 'epiano', dur: 0.5, vol: 0.16, strum: 0.05, reverb: rv(0.3) }); },
    drillGo: function () {
      var a = A();
      st.zone = 0; st.over = 0; st.ot = false; st.boost = 0; st.key = 0; st.pend = null; st.step = -1; st.combo = 0; st.way = null;
      st.armed = 1;
      play();
      a.tone({ type: 'sine', freq: 200, slideTo: 80, slideTime: 0.12, dur: 0.03, attack: 0.001, release: 0.2, vol: 0.4, drive: 0.4, priority: 0.5 });
      a.chord([72, 76, 79, 84], { preset: 'bell', vol: 0.2, strum: 0.008, reverb: rv(0.25) });
      a.noise({ dur: 0.02, attack: 0.004, release: 0.5, vol: 0.14, filter: { type: 'highpass', freq: 6000 }, tag: 'cym' });
      Sfx.setGear(2);
    },
    // 1段のぼった：本編の正解と同じ3音。進むほど BGM のパートが増え、さいごの 10 問は2オクターブをまっすぐ上がってゴールに着く
    drillStep: function (i, n, clean) {
      var g = clamp(2 + Math.floor(3 * i / Math.max(1, n)), 2, 5), left = n - i;
      if (g - 1 !== st.level) Sfx.setGear(g);
      Sfx.launch({ step: left <= TOP ? TOP - left : (i - 1) % 5, gear: g, rank: clean ? 'S' : 'A', air: clean, w: 1 });
    },
    drillGoal: function (medal, best) {
      var a = A(), run = [], i;
      for (i = 0; i < 11; i++) run.push(tone(0, i));
      a.arp(run, 0.04, { preset: 'bell', vol: 0.16, cresc: 0.7, reverb: rv(0.35) });
      a.phrase(best ? 'C5 E5 G5 C6+E6+G6! - - .' : 'E5 G5 C6+E6! - .', { bpm: 150, div: 4, inst: { preset: 'marimba', vol: 0.34 }, reverb: rv(0.25), delay: 0.3 });
      if (medal) a.arp(MEDAL[medal] || MEDAL.bronze, 0.06, { preset: 'chime', vol: 0.16, delay: 1.0, reverb: rv(0.35) });
      if (medal === 'kiwami') a.chord([60, 67, 72, 76], { preset: 'epiano', dur: 0.8, vol: 0.2, strum: 0.03, delay: 1.44, reverb: rv(0.35) });      // いちばん上のメダルだけ、下から和音がささえる
      a.duck(0.4, 0.8);
    },

    // ---- BGM
    // 1プレイの始まり（待機・入口の先の画面でも呼ばれ、すぐあとの calm が取り消す）：れんさ音は1段目から。曲は、次の音が鳴るときに切りかわる（play）
    startBgm: function (gear) {
      if (!bgm) { bgm = A().seq(songDef()); st.home = true; layers(0); tempo(0); }
      st.zone = 0; st.over = 0; st.ot = false; st.key = 0; st.pend = null; st.arrive = null; st.boost = 0;
      st.step = -1; st.combo = 0; st.missed = 0;
      st.armed = clamp((gear || 1) - 1, 0, 4); st.hot = 0;
      if (st.muffled || st.hush) openUp(0.05);
      bgm.start({ fadeIn: 0.3 });           // もう鳴っていれば何もしない
    },
    stopBgm: function (fade) { if (bgm) bgm.stop(fade == null ? 0.8 : fade); },
    setGear: function (g) {
      play();
      st.level = clamp((g | 0) - 1, 0, 4);
      st.hot = clamp((g | 0) - 5, 0, 4);                    // ★ ×5 から先：曲が 1段ごとに 少し速くなる
      layers(0.35);
      tempo();
    },
    // 待機・結果・入口の先の画面：静かな曲へ。調と編成がかわる継ぎ目は、ひと呼吸しずめてつなぐ
    calm: function () {
      var was = st.pat;
      st.armed = null;
      st.home = true; st.level = 0; st.hot = 0; st.boost = 0; st.over = 0; st.ot = false; st.key = 0; st.pend = null; st.arrive = null;
      st.step = -1; st.combo = 0; st.missed = 0;       // れんさ音は1段目から（結果の画面で打つ、次の回の1問目のキーの音も）
      if (!bgm) return;
      openUp(0.3);
      // ラストジャンプ（とんでいた空の調）と待機の曲（ハ長調）が まざらないように、跳びおわるまで曲を しずめておく
      if (was !== 'home') { if (A().now() - st.jumpAt >= 0 && A().now() - st.jumpAt < 0.3) A().duck(0.95, st.jumpSec); else A().duck(0.85, 1.0); }
      bgm.setTranspose(0);
      setPat('home', 'now');
      layers(0.6);
      tempo(1);
    },
    pause: function () { A().pauseAll(); },
    resume: function () {
      A().resumeAll();
      if (st.hush && TU.HUSH > 0) A().muffle(TU.HUSH, { bus: 'bgm', attack: 0.3, hold: Infinity });     // 一時停止で開いた口を、静けさにもどす
    },
    // 絵を拍に合わせる用（0〜1。鳴っていなければ null）
    beatPhase: function () { var p = pos(); return p ? ((p.step % 4) + p.phase) / 4 : null; },

    // ---- 耳の代わりの数値確認用（KG.Audio.render の中で BGM を作りなおす・れんさ音や曲の中身を読む）
    _reset: function () { bgm = null; st.pat = 'home'; st.heard = 'home'; st.home = true; st.armed = null; st.ot = false; st.jump = false; st.hush = false; st.muffled = false; st.graceAt = 0; st.bigAt = -9; st.launchAt = -9; st.flyAt = -9; st.missAt = -9; st.skyAt = -9; st.starAt = -9; st.jumpAt = -9; st.dashAt = -9; st.naoAt = -9; st.way = null; },
    _last: function () { return st.last; },
    _bgm: function () { return bgm; },
    _state: function () { return st; },
    _song: function () { return { def: songDef(), info: SONG, ladders: LAD, base: LAD0, chords: CH }; },
  };

  // ★ ×5・×6・×7・×8（gear 6〜9）：はやい駆け上がり。段が上がるほど 高い所から・音の数が多く・さいごの和音が厚い（×4 に入った合図より短い。何回も鳴るので）
  function gearOver(g) {
    var a = A(), c = CH_now(), k = g - 6, inv = [], m;
    for (m = 88 + 5 * k; inv.length < 4 + k; m--) if ([0, c.t, 7].indexOf(((m - c.r) % 12 + 12) % 12) >= 0) inv.unshift(m);      // てっぺんから下へ 和音の音を拾う（3和音の すきまは 5半音まで。だから 5半音ずつ上げれば、かならず 前の段より高い。3.1kHz をこえない）
    big(1);
    a.tone({ type: 'triangle', freq: 1500 + 200 * k, slideTo: 900, slideTime: 0.02, dur: 0, attack: 0.0005, release: 0.03, vol: 0.12, tag: 'gk' });
    a.arp(inv, 0.045, { preset: 'bell', vol: 0.22 + 0.012 * k, cresc: 0.4, reverb: rv(0.3), delay: 0.07 });
    a.noise({ dur: 0.03, attack: 0.006, release: 0.6 + 0.12 * k, vol: 0.15, delay: 0.07 + 0.045 * inv.length, filter: { type: 'highpass', freq: 5600 }, tag: 'cym' });
    a.chord([c.r, c.r + c.t, c.r + 7].concat(k >= 2 ? [c.r + 12] : []), { preset: 'epiano', dur: 0.35, vol: 0.16 + 0.03 * k, strum: 0.015, delay: 0.07 + 0.045 * inv.length, reverb: rv(0.3) });
    a.noise({ color: 'pink', dur: 0.12, attack: 0.1, release: 0.25, vol: 0.14 + 0.02 * k, filter: { type: 'bandpass', freq: 700, slideTo: 5200 + 500 * k, slideTime: 0.28, q: 1.1 }, tag: 'rise' });      // 炎が ぼっと 大きくなる
  }

  // いまの和音を、効果音の調で：{ r: 根音（C4 のオクターブの MIDI）, t: 第3音までの半音, set: 五音音階の組, k: 調 }
  function CH_now() { var c = chordNow(), k = keyNow(); return { r: 60 + c[0] + k, t: c[1], set: c[2], k: k }; }

  NB.Sfx = Sfx;
})();
