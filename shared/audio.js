/*
 * shared/audio.js — KG.Audio：WebAudio 合成エンジン（外部ファイルなし。音はすべてその場で合成する）
 *
 * ■ 最低限の使い方
 *   KG.Audio.unlock()                      最初のタップ（touchend / pointerup / click）の処理の中で呼ぶ → Promise<boolean>
 *   KG.Audio.key(i)                        答えを 1 けた打つたびの「コッ」
 *   KG.Audio.hit({ combo: n, power: 0.7 }) 正解の一撃（ドッ＋パシッ＋ごほうびの鐘）
 *   KG.Audio.miss()                        まちがい
 *   KG.Audio.tone({ freq: 880 })           ピッ（ここから下は自分で音を作るための部品）
 *   KG.Audio.note('C5', 'bell')            音名＋プリセット
 *   KG.Audio.noise({ release: 0.2, filter: { type: 'bandpass', freq: 800, slideTo: 6000 } })   シュッ
 *   鳴らせないとき（解除前・中断中）の呼び出しは黙って捨てる。例外は投げない。あとでまとめて鳴ることもない。
 *   だから呼ぶ側で ready を確かめる必要はない（確かめて鳴らすのをやめると、下の「最初のタップの音」が鳴らなくなる）
 *   効果音の書き方の見本は dev/audio-demo.html の GAME.*（キー→一撃、自作の一撃、爆発、ファンファーレ、BGM）
 *
 * ■ 最初のタップと iPad（Safari）での決まり
 *   - unlock() の結果（Promise）を待ってから鳴らす必要はない。指が触れてから 0.45 秒以内に頼まれた音は、まだ解除されて
 *     いなくても「止まった時計の少し先」に予約しておき、解除された瞬間に鳴らす。最初のタップの音が、そのタップで鳴る：
 *         el.addEventListener('pointerup', function () { KG.Audio.unlock(); KG.Audio.ui('ok'); startGame(); });
 *     pointerdown で鳴らした音も同じ（iOS は pointerdown を「ユーザー操作」と認めないので、指を離した瞬間に鳴る）。
 *     0.9 秒たっても解除されなければ、予約した音は捨てる。止まったまま何度もタップされたら、残すのは最後のタップの音だけ
 *   - unlock() を呼び忘れても、すべてのタッチの終わり（touchend / pointerup / click / keydown）で自動的に解除・復帰を試みる
 *   - 画面が隠れたら suspend、戻ったら resume。電話・Siri・出力先の切り替えで止まったとき（iOS の 'interrupted'）は、
 *     0.25 / 1 / 3 秒後に自分で resume を試し、だめなら次のタッチで起こす
 *   - running と言いながら時刻が進まないとき（iOS の復帰直後にまれに起きる）は、止まった時計に音をためない（捨てる）。
 *     次のタッチで suspend → resume をやり直し、それでも動かなければコンテキストを作り直す（BGM は頭から鳴りなおす）
 *   - reset() … 音がおかしい（ひずむ・出ない）ときの最後の手段。コンテキストを作り直す。タップの処理の中から呼ぶ
 *   - 消音モード：navigator.audioSession.type = 'playback'。無い iPadOS（16.3 以前）では無音の <audio> を回す
 *
 * ■ 手応えの部品（そのまま使える効果音）
 *   hit(o)   o = { kind:'punch'（重い一撃）|'slash'（斬る）|'pop'（はずむ）|'zap'（光線）|'chime'（鐘だけ）,
 *                  power:0〜1（強さ。既定 0.5。大きいほど重く・長く・きらきらが増える。速く解いたときほど大きくする）,
 *                  combo:0…（ごほうびの鐘が音階を上がる）, root:'C5', scale:'pentatonic', octaves:2, inst:'bell',
 *                  tone:false（鐘なし。敵にまとめて当たる音など）, vol:1, pan, delay, at }
 *   key(i, o)   i = 何けた目か（0,1,2…）で ド・ミ・ソ と上がる。o = { root:'C5', vol:1, pan }
 *   miss(o)     低くやわらかく下がるだけ。o = { vol:1 }
 *   ui('tap'|'select'|'ok'|'ng'|'back')    ランチャーなどで使う汎用の小さな音
 *   phrase('G4 C5 E5 | C5+E5+G5+C6! - - .', { bpm:150, div:4, inst:'brass' }) → { dur（秒）, stop() }
 *       短いフレーズ（ジングル）を 1 回だけ鳴らす。書き方は下の BGM の notes / pat と同じ。
 *       o = { bpm:120, div:2（1拍を何ステップに割るか）, inst（ドラム名／{ drum:… }／プリセット名／tone のオプション／関数）, vol:1, gate:0.9,
 *             stride, swing, transpose, delay, at, pan, reverb, echo, bus, priority:0.5 }
 *       太鼓のフィルも 1 行：phrase('E3 E3 C3 A2!', { bpm:200, inst:'tom' })（音名がそのまま tom の高さになる。下の「ドラムの高さ」）
 *   run('C5', 8, 0.05, { preset:'bell', scale:'pentatonic', cresc:0.5 })   音階をかけ上がる（個数が負ならかけ下りる）
 *   手応えの条件（tools/check-audio.js の [3] が数字で確かめる）：立ち上がり 5ms 以内／頭の 60ms に「ドッ」（150〜400Hz）と
 *   「パシッ」（1.5kHz より上）の両方／0.12〜0.4 秒で −20dB。自作するときもこの形にすると、小さなスピーカーでも手応えが出る
 *
 * ■ 1音を鳴らす（戻り値は { stop(fadeSec), t0, end }。伸ばした音を途中で止められる）
 *   tone(o)   o = {
 *     freq, type:'sine'|'square'|'sawtooth'|'triangle'|'soft'|'organ'|'bright'|'hollow'|'glass'|'pulse25'|'pulse12',
 *     vol:0.3, dur:0.1（伸ばす長さ）, attack:0.004, decay:0, sustain:1, release:0.08（尾。dur のあとに続く。−60dB まで）,
 *     slideTo, slideTime, slideDelay, slideCurve:'exp'|'lin'    ピッチを freq → slideTo へ動かす
 *     bend, bendTime:0.05         bend 半音ずれた高さから始めて freq へ着地（チャージ・琴のはじき）。slideTo とは併用しない
 *     detune（セント）, unison:1〜7, spread:12（セント）, width:0〜1    少しずらして重ねて太くする
 *     vibrato: 20 | { rate:6, depth:20（セント）, delay:0 }
 *     fm: { ratio:2, index:2, decay, sustain:0 }    FM（鐘・金属・エレピ）。ratio=変調波の高さ(freq の何倍)、index=深さ、decay 秒で浅くなる
 *     filter: 1200 | { type:'lowpass', freq, q, slideTo, slideTime, peak, attack, decay }
 *             peak があると freq → peak → (slideTo または freq) と動く。q は lowpass/highpass では山の高さ(dB)
 *     drive:0〜1                  ひずみ（ザラッとした迫力。爆発・重い打撃・うなるベース）。小さい音ほど持ち上がって vol の大きさに張りつく
 *     jitter（セント）            鳴らすたびに高さをランダムにずらす幅。同じ音の連打が機械的に聞こえないように（30〜100 くらい）
 *     pan:-1〜1, panTo, delay（何秒後か）, at（ctx 時刻で指定）, reverb:0〜1, echo:0〜1,
 *     bus:'sfx'|'bgm', priority:0（大事な音は 0.5 などにすると、あふれたとき後回しで切られる）, dedupe:true, tag, preset:'bell' }
 *   noise(o)  o = { color:'white'|'pink'|'brown', vol, dur:0.05, attack:0.002, decay, sustain, release:0.1,
 *                   filter, drive, jitter, rate:1, rateTo, rateTime, pan, panTo, delay, at, reverb, echo, bus, priority, dedupe, tag }
 *   note(名前|MIDI番号, o|'プリセット名')      'C4' 'F#3' 'Bb2'。C4 = 60
 *   chord([音…], o)   同時に鳴らす（o.strum で少しずつずらす）。音量は音数で自動調整
 *   arp([音…], stepSec, o)   順に鳴らす（o.cresc:0〜1 でだんだん大きく）
 *       note / chord / arp / run は o.transpose（半音）で移調できる（自分で音の番号に足さなくてよい）
 *   kick(o) snare(o) hat(o) clap(o) tom(o) crash(o)    ドラム。o = { vol, freq, dur, open（hat）, to（kick の行き先）, delay, pan, … }
 *       freq の意味と既定：kick = 打ち始めの高さ 200（→ 55 へ下がる）／tom = 180（→ 0.55 倍へ）／snare = 胴の音 230／
 *       hat = ノイズを通す下限 7200。clap と crash は高さを持たない
 *   after(sec, fn)    fn の中で鳴らす音をまとめて sec 秒後へずらす（fn はその場ですぐ呼ばれる。タイマーではない）
 *   プリセット：pluck koto bell chime marimba epiano chip lead bass sub pad organ brass strings flute
 *
 * ■ 音階
 *   midi('C4') → 60／freq('A4') → 440／degree('C4','pentatonic', 3) → 根音から数えて3つ上（0 始まり。負も可）
 *   ladder(combo, { root:'C5', scale:'pentatonic', octaves:2, step:1 })
 *       コンボ数 → MIDI番号。octaves ぶん上がりきったら最後の1オクターブをくり返す（高くなりすぎない）
 *   chordNotes('C4','maj') → [60,64,67]（maj min dim aug sus2 sus4 6 7 maj7 m7 add9 power）
 *   SCALES：major minor pentatonic minorPentatonic blues dorian mixolydian lydian harmonicMinor wholeTone chromatic yo miyako ryukyu
 *
 * ■ BGM（ステップシーケンサ）
 *   var bgm = KG.Audio.seq({
 *     bpm: 126, div: 4（1拍を何ステップに割るか）, bar: 16（1小節のステップ数）, swing: 0, vol: 0.4,
 *     tracks: {
 *       kick:  { inst: 'kick',  pat: 'x...x...x...x...', layer: 0 },         x=打つ X=強く o=弱く .=休み（空白と | は無視）
 *       bass:  { inst: 'bass',  notes: 'C2 . C2 . | G1 - - .', layer: 1 },   音名／.=休み／-=前の音をのばす／C4+E4+G4=和音／C4!=強く C4?=弱く
 *       chord: { inst: { preset:'pad', vol:0.2 }, notes: 'C4+E4+G4 A3+C4+E4', stride: 16, layer: 2 },  stride=1つが何ステップぶんか
 *       lead:  { inst: function (ev) { KG.Audio.tone({ freq: ev.freq, dur: ev.dur, vol: 0.2 * ev.vel }); }, notes: '…' },
 *     },                 inst = ドラム名（kick snare hat ohat clap tom crash）／{ drum:'tom', freq:250, dur:0.09, vol:0.2 }（ドラム＋その
 *                               オプション。上の kick(o) … に渡すものと同じ）／プリセット名／tone のオプション／関数
 *                        トラックの共通項目：vol, pan, layer, mute, gate:0.9（音の長さの割合）, reverb, echo, transpose, note（pat 用の高さ）
 *     ドラムの高さ：ドラムのトラックを音名で書くと、その高さがドラムの freq になる（'A2' の tom = tom({ freq: 110 })）。
 *         toms: { inst: 'tom', notes: 'E3 . C3 . A2 - . .' }     x と音名は混ぜてよい（'x . E3 .'。x はそのドラムのふつうの高さ）
 *         ka:   { inst: 'tom', pat: '..o...o.', note: 'B3' }     pat のまま、トラック全体の高さを note で決める
 *       目安：tom は C3〜C4、kick は G3 前後、snare は A3 前後。x / o だけで書いて note も無いトラックは、今までどおりの高さ。
 *       hat は freq が「ノイズを通す下限」なので、低い音名を書くとザーッという音になる（ふつうは x で書く）。
 *       音名で書いた高さは、ほかの楽器と同じく transpose / setTranspose で動く（note で決めた高さは動かない）
 *     patterns: { main: { len: 64, next: 'main', bass: '…' }, boss: { kick: 'x.x.x.x.' } },   省略可。書かなかったトラックは tracks の定義を使う
 *     onBeat: function (beat, time) {}, onBar, onStep, onLoop           スケジュール時（最大 0.2 秒早い）に呼ばれる。time は ctx 時刻
 *   });
 *   bgm.start({ pattern, fadeIn }) / stop(fadeSec=0.4) / pause(fadeSec) / resume(fadeSec)
 *   bgm.setLevel(n, fadeSec)   layer <= n のトラックだけ鳴らす（コンボが上がると楽器が増える）
 *   bgm.mute(track, bool, fadeSec) / fade(track, 0〜1, fadeSec) / setVolume(v, fadeSec) / setTranspose(半音)
 *   bgm.setBpm(bpm, rampSec) / setPattern(name, 'bar'|'loop'|'now')    'bar' = 次の小節の頭で切り替え
 *       音量・レイヤーのフェードはすぐ効く。テンポ・パターン・新しく足したレイヤーの最初の音は、先読みぶん（最大 0.2 秒）遅れて効く
 *   bgm.position() → { step, bar, beat, phase(0〜1), pattern, bpm }      絵を拍に合わせる
 *   bgm.nextTime(bgm.div) → 次の拍の頭の ctx 時刻。KG.Audio.note('C5', { at: … }) で音を拍に乗せられる
 *   inst が関数のとき、その中の tone/noise は自動でそのトラックへつながり、時刻も ev.time が基準になる
 *   ev = { time, midi, freq, dur, vel, step, bar, n（和音の音数）, i（何番目か）, track, pitched（高さが書かれているか＝音名か note） }
 *   解除前に start() しておくと、解除された瞬間に鳴り始める
 *
 * ■ 全体
 *   setVolume({ sfx, bgm })（0〜1。profile.settings をそのまま渡せる）／mute(bool)／duck(amount=0.6, timeSec=0.4)／stopAll(fadeSec)
 *   muffle(amount=1, { attack:0.04, hold:0.4, release:0.25, bus:'all' })   音をこもらせる（ローパスが閉じる。ミスのとき「流れが一瞬しぼむ」）
 *       amount 0〜1：1 で 700Hz、0.5 で約 3.7kHz、0.25 で約 8.6kHz まで閉じる。attack 秒で閉じ、hold 秒そのまま、release 秒で自動で開く。
 *       hold: Infinity なら unmuffle() まで閉じたまま。途中で呼び直すと、いまの閉じぐあいから続けて動く（音は飛ばない）。
 *       bus：'all' = 全部（既定）／'bgm' = BGM だけ（効果音ははっきり聞こえる）／'sfx' = 効果音だけ。リバーブ・エコーの余韻もいっしょにこもる
 *   unmuffle(sec=0.12, bus)   sec 秒で開く（bus を省くと 3 つとも。unmuffle('bgm') と口の名前だけでもよい）。
 *       「ミスでこもり、次の正解でぱっと開く」の書き方：
 *       ミス … KG.Audio.muffle(0.85, { bus: 'bgm', hold: 3, release: 0.6 });       正解 … KG.Audio.unmuffle(0.05);
 *       この演出は bus:'bgm' で（キーと一撃ははっきり聞こえたまま、BGM だけがしぼむ）。'all' だと正解の一撃の頭までこもる：
 *       一撃と同時に unmuffle(0.05) → 頭 60ms の 1.5kHz 以上が −6dB（実測。「パシッ」が欠ける）。'all' で使うなら unmuffle(0.005)
 *       pauseAll / resumeAll / reset()・画面にもどってきたときは、開いた状態にもどる（こもったまま残らない）。
 *       鳴らせないとき（解除前・中断中・時刻が止まっている）に頼んだ muffle は、ほかの音と同じく捨てる（unmuffle はいつでも効く）。
 *       開いているあいだの出力は、この口が無いときと同じ（音量・音色とも変わらない）
 *   pauseAll() / resumeAll()   すべての BGM を止める・戻す（効果音は鳴らせる）。つなぎ方：
 *       KG.Platform.onPause(KG.Audio.pauseAll);  KG.Platform.onResume(KG.Audio.resumeAll);   ← カウントダウンのあとで戻すなら自分で呼ぶ
 *   onReady(cb)／ready（running のときだけ true）／state／now()／setFx({ reverb:{time,level}, echo:{time,feedback,tone} })／setMaxVoices(sfx, bgm)
 *   stats() → { state, voices, active（いま鳴っている声）, maxSfx / maxBgm（同時に鳴った声の最大）, nodes, made, freed,
 *               stolen（途中で止めた数）, merged（まとめた数）, dropped, ignored（鳴らせずに捨てた呼び出し）, seqs, latency,
 *               muffle: { all, bgm, sfx }（いまの閉じぐあい 0〜1）,
 *               primed（解除待ちで予約した声）, purged（そのうち捨てた数）, stalls, kicks, rebuilds }
 *   preset(name, opts)／wave(name, [倍音の強さ…])   自作のプリセット・波形を登録
 *
 * ■ 耳で確かめられないとき（開発・テスト用）
 *   render({ dur, sampleRate, dry, stats, step, onStep, muffle }, fn) → Promise<AudioBuffer>
 *       fn の中の KG.Audio.* 呼び出しを、同じ合成コードのままオフラインで描画する（muffle / unmuffle / duck も同じように効く。
 *       時刻の順に呼ぶこと：after(1, …muffle…) のあとに after(0.5, …) で別の muffle を呼ぶと、先の予約は消える）。
 *       dry:true = リミッタなしの素の和／muffle:false = こもらせる口なし（どちらも検査用）
 *       fn の中の now() は 0 から始まらない（先頭に助走があり、結果からは切り落とす）。時刻は delay か now() からの相対で書く。
 *       step（秒）を付けると、step 秒ごとに描画を止めて onStep(はじめからの秒) を呼ぶ。その中で鳴らした音は「その時点のいま」に
 *       鳴り、鳴り終わった声は実機と同じように片づく。長い描画（1 プレイぶんの負荷の確認など）はこちらで。
 *       step なしで何千もの音を先に予約すると、ノードが全部最後まで残るので描画がとても遅い
 *   measure(buffer) → { peak, rms, dc, start, end, rise(ms), fall(ms), env:[10ms ごとの実効値] }
 *       目安：効果音の主役は peak 0.5〜0.85、キー1打ごとの音は 0.3〜0.45、ミス音は 0.5 以下、BGM 全体は rms 0.06〜0.1。
 *       「素の和」（dry:true の peak）が 1.2 を超える音はリミッタが強く効く（＝つぶれる）ので、重ねる音量を下げる。
 *       iPad のスピーカーは 150Hz より下がほとんど出ない。低音だけの音（サインのベース、sub）は聞こえないので、
 *       倍音のある波形にするか drive を足す（組み込みの kick / tom / hit はそうしてある）
 *   node tools/check-audio.js … このファイルの検査。dev/audio-demo.html … 鳴らして聞くページ
 *
 * ■ 契約（ARCHITECTURE.md 6章）に無い細部で決めたこと
 * - AudioContext は unlock()（または最初のタッチ、または指が触れた直後に頼まれた最初の音）で初めて作る。それまでは何も作らない
 * - 経路：声 → バス(sfx / bgm) →［口 sfx / bgm］→ 直流カット →［口 all］→ コンプレッサ → ソフトクリップ（絶対に ±1 を超えない）→ ミュート → 出力
 *   リバーブとエコーはバスごとの send で、1つずつを共有する（バスの音量・フェードは send にも効く）
 * - こもらせる口（muffle）は「素通しの道」と「ローパス（12dB/oct・山なし）を通る道」の 2 本を並べて、音量で乗りかえる。
 *   開いているあいだは素通しの道だけなので、口が無いときと出力が変わらない（ローパスを置きっぱなしにはしていない）。
 *   リミッタより前に置いてある（後ろだと、ローパスの波打ちで頭打ちを超えうる）。高い音が減るぶんコンプレッサがゆるむので、
 *   こもっている間の低い音は少し大きくなる。bus:'bgm' / 'sfx' の口は、リバーブ・エコーへ送る道にも同じものを置いてある。
 *   口のローパスは、いつも 2 チャンネルで動かす（channelCountMode:'explicit'）。入力まかせだと、パンつきの声の出入りでバスが
 *   モノラル ⇔ ステレオと切りかわるたびにブラウザがフィルタを作り直し、こもっている間プチプチ言う。
 *   そのぶん出口（直流カットから先）も、モノラルの音だけのときまでステレオで計算される（左右に同じ音。聞こえ方は変わらない）
 * - 鳴らすまでの遅れ：頼まれたその場（同じティック）で予約する。タイマーも Promise もはさまない。エンジンの中で足されるのは
 *   「3ms 先に置く」ぶん（LEAD。アタックの頭を欠けさせないため）と、コンプレッサの先読み 6ms の合わせて 9ms
 * - コンプレッサは小さい音を約 1.45 倍に持ち上げ、素の和が 0.4 を超えるあたりから頭を押さえる（出力はおよそ 0.8〜0.9 で頭打ち）。
 *   一撃が鳴った瞬間に BGM が 5〜7dB 下がり、0.1 秒ほどで戻る（実測）
 * - 同時発音は 効果音 28 ＋ BGM 20 を別枠で数える（効果音の連打で BGM が欠けないように）。
 *   あふれたら priority が低く古い声から 12ms でフェードして止める。delay つきで予約した声は、鳴り始める時点の数で数える。
 *   鳴り始めの時点で止めてよい声（priority が自分以下）が無いときは、新しい声をあきらめる（stats().dropped）。
 *   鳴っている途中で、予約ずみの大事な声が鳴り始めて上限いっぱいになるときは、新しい声のほうをそこで止める
 * - 同じ音を同じ瞬間（20ms 以内）に重ねて頼まれたら、声を増やさず 1 つにまとめて少しだけ大きくする
 *   （30 体を同時に倒しても 30 倍の音にならない）。わざと重ねたいときは dedupe:false か tag を変える
 * - 画面が隠れたら ctx.suspend()、戻ったら resume()。予約済みの音は時刻ごと止まるので、復帰時にまとめて鳴らない。
 *   それでもタイマーが遅れたとき（処理落ち）は、シーケンサは遅れたステップを鳴らさずに位置だけ進める
 * - シーケンサは 25ms ごとに 0.2 秒先まで予約する（画面側が 0.17 秒くらい固まっても拍が抜けない）
 * - setVolume の値は 2 乗してゲインにする（0.5 が「半分くらい」に聞こえるように）
 * - 音量の変更・ミュート・フェードはすべて短いランプ（プチノイズ防止）。いまの値は param.value を読まずに自分で計算する
 * - リバーブ（コンボルバ）は、鳴っている間この処理全体の半分近くの計算を使う（実測）。重いと感じたら reverb を付ける音を減らす
 * - iPad の実機（Safari / WebKit）では動かしていない。上の iOS 向けの決まりは、仕様と既知の不具合にもとづく実装を
 *   Chromium の上で状態を差し替えて確かめたもの
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var W = globalThis;
  var DOC = typeof document !== 'undefined' ? document : null;
  var NAV = typeof navigator !== 'undefined' ? navigator : null;

  var MAX_SFX = 28, MAX_BGM = 20;   // 同時発音の上限（別枠）
  var STEAL_FADE = 0.012;           // あふれた声を止めるフェード
  var MERGE_SEC = 0.02;             // この時間内の同じ音は 1 つにまとめる
  // シーケンサの先読み。0.2 秒ぶん先まで予約しておくので、画面側が 0.17 秒くらい固まっても拍が抜けない
  // （0.1 秒だと、iPad の GC や保存の書きこみ 1 回で抜けることがある）
  var LOOKAHEAD = 0.2, TICK_MS = 25, LATE = 0.03;
  // 「いますぐ」の音を置く時刻は currentTime ちょうどではなく 3ms 先。ちょうどに置くと、予約している最中に描画が
  // 1 区切り（128 サンプル ≒ 2.7ms）進んだとき、アタックの頭が欠けて立ち上がりが毎回ちがう音になる
  var LEAD = 0.003;
  var LEAD_PRIMED = 0.03;           // 解除を待って予約する音はもう少し先へ（出力が開いた直後の数 ms は欠けやすい）
  var PRIME_MS = 450;               // 指が触れた・離れた時刻からこの時間内に頼まれた音は、解除を見こして予約する
  var PRIME_KEEP = 900;             // 予約したのにこの時間内に解除されなければ捨てる（あとでまとめて鳴らさない）
  var STALL_MS = 250;               // running なのに時刻がこれだけ進まなければ「止まっている」とみなして、音を予約しない
  var NOISE_SEC = 2;
  var PREROLL = 0.3;                // オフライン描画の助走（コンプレッサが落ち着くまで）。結果からは切り落とす
  var MAKEUP = 1.45;                // 下のコンプレッサ設定が自動でかける持ち上げ量（実測）
  var FLOOR = 0.001;                // エンベロープの底（−60dB）。ここまで下げてから 0 にする
  var EPS = 0.0005;                 // これより近い時刻は「同時」とみなす
  var EMPTY = {};

  function num(v, d) { return typeof v === 'number' && v === v ? v : d; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function noop() {}
  function clock() { return W.performance && W.performance.now ? W.performance.now() : Date.now(); }
  function copy(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; if (b) for (k in b) o[k] = b[k]; return o; }
  // 決まった並びの乱数（オフライン描画の結果を毎回同じにする）
  function prng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var warned = {};
  function warn(where, err) {
    var k = where + ':' + (err && err.message);
    if (warned[k]) return;
    warned[k] = true;
    if (W.console) console.warn('[KG.Audio] ' + where + ': ' + (err && err.message || err));
  }

  // ====================================================================
  // 音名・音階
  // ====================================================================
  var SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  var midiCache = {};
  function midi(n) {
    if (typeof n === 'number') return n;
    var c = midiCache[n];
    if (c !== undefined) return c;
    var m = /^\s*([a-gA-G])([#b♯♭]*)(-?\d+)?\s*$/.exec(String(n));
    if (!m) { warn('midi', new Error('音名が読めません: ' + n)); return 60; }
    var v = SEMI[m[1].toLowerCase()] + 12 * ((m[3] === undefined ? 4 : parseInt(m[3], 10)) + 1);
    for (var i = 0; i < m[2].length; i++) v += (m[2][i] === '#' || m[2][i] === '♯') ? 1 : -1;
    return (midiCache[n] = v);
  }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function freq(n) { return mtof(midi(n)); }

  var SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10],
    pentatonic: [0, 2, 4, 7, 9], minorPentatonic: [0, 3, 5, 7, 10], blues: [0, 3, 5, 6, 7, 10],
    dorian: [0, 2, 3, 5, 7, 9, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
    harmonicMinor: [0, 2, 3, 5, 7, 8, 11], wholeTone: [0, 2, 4, 6, 8, 10],
    chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    yo: [0, 2, 5, 7, 9], miyako: [0, 1, 5, 7, 8], ryukyu: [0, 4, 5, 7, 11]
  };
  var CHORDS = {
    maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7],
    '6': [0, 4, 7, 9], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], add9: [0, 4, 7, 14], power: [0, 7, 12]
  };
  function scaleOf(s) { return Array.isArray(s) ? s : (SCALES[s] || SCALES.major); }
  function degree(root, scale, d) {
    var sc = scaleOf(scale), L = sc.length;
    d = Math.round(d || 0);
    var oc = Math.floor(d / L);
    return midi(root) + 12 * oc + sc[d - oc * L];
  }
  function ladder(n, o) {
    o = o || EMPTY;
    var scale = o.scale || 'pentatonic', L = scaleOf(scale).length;
    var top = Math.max(1, Math.round(num(o.octaves, 2))) * L;
    var d = Math.max(0, Math.floor(num(n, 0))) * Math.max(1, Math.round(num(o.step, 1)));
    if (d > top) d = top - L + 1 + ((d - top - 1) % L);
    return degree(o.root != null ? o.root : 'C5', scale, d);
  }
  function chordNotes(root, kind) {
    var iv = Array.isArray(kind) ? kind : (CHORDS[kind] || CHORDS.maj), r = midi(root), out = [];
    for (var i = 0; i < iv.length; i++) out.push(r + iv[i]);
    return out;
  }

  // ====================================================================
  // 波形（PeriodicWave 用の倍音表）とプリセット
  // ====================================================================
  var WAVES = {};
  function wave(name, amps) {
    var real, imag, i;
    if (amps && amps.real) { real = new Float32Array(amps.real); imag = new Float32Array(amps.imag || amps.real.length); }
    else {
      real = new Float32Array(amps.length + 1); imag = new Float32Array(amps.length + 1);
      for (i = 0; i < amps.length; i++) imag[i + 1] = amps[i];
    }
    WAVES[name] = { real: real, imag: imag };
    if (rt) delete rt.waves[name];
  }
  function pulse(duty, n) {
    var real = new Float32Array(n + 1), imag = new Float32Array(n + 1);
    for (var k = 1; k <= n; k++) {
      real[k] = Math.sin(2 * Math.PI * k * duty) / (Math.PI * k);
      imag[k] = (1 - Math.cos(2 * Math.PI * k * duty)) / (Math.PI * k);
    }
    return { real: real, imag: imag };
  }
  function series(n, fn) { var a = []; for (var k = 1; k <= n; k++) a.push(fn(k)); return a; }

  var PRESETS = {
    // はじく・たたく（短く減る）
    pluck:   { type: 'sawtooth', attack: 0.002, decay: 0.22, sustain: 0.12, release: 0.14, vol: 0.3, filter: { freq: 900, peak: 5200, decay: 0.14, q: 3 } },
    koto:    { type: 'sawtooth', bend: 0.4, bendTime: 0.06, attack: 0.001, decay: 0.4, sustain: 0.04, release: 0.3, vol: 0.26, filter: { freq: 1100, peak: 6500, decay: 0.09, q: 3 } },
    bell:    { type: 'sine', attack: 0.001, decay: 0.32, sustain: 0.03, release: 0.3, vol: 0.3, fm: { ratio: 3.5, index: 2.4, decay: 0.2 } },
    chime:   { type: 'sine', attack: 0.001, decay: 0.8, sustain: 0.02, release: 0.7, vol: 0.22, fm: { ratio: 5.04, index: 1.1, decay: 0.5 } },
    marimba: { type: 'sine', attack: 0.001, decay: 0.2, sustain: 0.02, release: 0.2, vol: 0.36, fm: { ratio: 4, index: 1.6, decay: 0.05 } },
    epiano:  { type: 'sine', attack: 0.002, decay: 0.5, sustain: 0.3, release: 0.25, vol: 0.22, fm: { ratio: 1, index: 1.4, decay: 0.3, sustain: 0.2 } },
    chip:    { type: 'square', attack: 0.001, release: 0.04, vol: 0.16 },
    // のばす
    lead:    { type: 'pulse25', attack: 0.005, release: 0.08, vol: 0.2, vibrato: { rate: 5.5, depth: 14, delay: 0.18 }, filter: { freq: 3800, q: 1 } },
    bass:    { type: 'sawtooth', attack: 0.003, decay: 0.15, sustain: 0.6, release: 0.06, vol: 0.3, filter: { freq: 420, peak: 1500, decay: 0.12, q: 4 } },
    sub:     { type: 'sine', attack: 0.004, release: 0.08, vol: 0.3 },
    pad:     { type: 'sawtooth', unison: 3, spread: 12, width: 0.6, attack: 0.12, release: 0.45, vol: 0.28, filter: { freq: 1500, q: 0.5 } },
    organ:   { type: 'organ', attack: 0.006, release: 0.06, vol: 0.2 },
    brass:   { type: 'sawtooth', unison: 2, spread: 8, attack: 0.02, decay: 0.15, sustain: 0.75, release: 0.12, vol: 0.28, filter: { freq: 700, peak: 3600, attack: 0.03, decay: 0.25, slideTo: 2200, q: 1.5 } },
    strings: { type: 'sawtooth', unison: 3, spread: 10, width: 0.5, attack: 0.06, release: 0.25, vol: 0.26, vibrato: { rate: 5.2, depth: 10, delay: 0.25 }, filter: { freq: 2600, q: 0.5 } },
    flute:   { type: 'soft', attack: 0.035, release: 0.1, vol: 0.2, vibrato: { rate: 5, depth: 9, delay: 0.2 } }
  };
  function preset(name, o) { if (o) PRESETS[name] = o; return PRESETS[name]; }
  // 'bell' / { preset:'bell', vol:0.5 } をふつうのオプションにひらく
  function resolve(o) {
    if (o == null) return EMPTY;
    if (typeof o === 'string') return PRESETS[o] || EMPTY;
    if (o.preset && PRESETS[o.preset]) return copy(PRESETS[o.preset], o);
    return o;
  }

  // ====================================================================
  // エンジン（実機用とオフライン描画用で同じコードを使う）
  // ====================================================================
  var rt = null;      // 実機の AudioContext に乗ったエンジン
  var cur = null;     // いまの描画先。ふだんは null（= rt）。render() の中だけオフライン用
  var vol = { sfx: 1, bgm: 1 }, muted = false;
  var FX = { reverb: { time: 1.5, level: 0.9 }, echo: { time: 0.26, feedback: 0.34, tone: 3200 } };
  var limits = { sfx: MAX_SFX, bgm: MAX_BGM };
  var droppedBeforeReady = 0;

  var NULLV = Object.freeze({ t0: 0, end: 0, silent: true, stop: noop });
  var NULLG = Object.freeze({ voices: Object.freeze([]), silent: true, stop: noop });

  function Voice(eng, t0, prio, sig) {
    this.eng = eng; this.t0 = t0; this.end = t0; this.prio = prio; this.sig = sig;
    this.nodes = []; this.srcs = []; this.out = null; this.route = null;
    this.n = 1; this.boost = 1; this.dead = false; this.killAt = 0; this.freed = false;
    this.cutAt = 0;                 // > 0：この時刻に止める（上限いっぱいの時点にかかる声。makeRoom が決め、作り終えたら cutShort で止める）
  }
  Voice.prototype.stop = function (fadeSec) {
    if (!this.freed) this.eng.kill(this, this.eng.now(), Math.max(0.005, num(fadeSec, 0.03)));
  };

  // 音量を段差なしで動かす係。予約した折れ線を自分で覚えておき、「いまの値」は param.value を読まずに計算する
  // （動いている最中の値を value で読めるかはブラウザの版による。読みちがえた値から動かすとプチッと言う）
  // exp = true なら、点と点のあいだを「比」でつなぐ（周波数用。値は正の数だけ）。param はあとから add() で足してもよい
  function Line(param, v, exp) { this.p = param ? [param] : []; this.pts = [0, v]; this.exp = !!exp; this.clock = null; if (param) hold(param, v); }      // pts = [時刻, 値, 時刻, 値, …]
  function hold(param, v) {
    param.value = v;
    try { param.cancelScheduledValues(0); param.setValueAtTime(v, 0); } catch (e) {}      // いつも「前の予約」がある状態にしておく（下の go がそこから線を引く）
  }
  function rampTo(param, v, t, exp) { if (exp) param.exponentialRampToValueAtTime(v, t); else param.linearRampToValueAtTime(v, t); }
  Line.prototype.valueAt = function (t) {
    var a = this.pts, i;
    if (t <= a[0]) return a[1];
    for (i = 2; i < a.length; i += 2) if (t < a[i]) {
      return this.exp ? a[i - 1] * Math.pow(a[i + 1] / a[i - 1], (t - a[i - 2]) / (a[i] - a[i - 2]))
        : a[i - 1] + (a[i + 1] - a[i - 1]) * (t - a[i - 2]) / (a[i] - a[i - 2]);
    }
    return a[a.length - 1];
  };
  // t の時点で、予約がすべて終わっているか（＝これから先は最後の値のまま）
  Line.prototype.settled = function (t) { return t >= this.pts[this.pts.length - 2]; };
  // t の時点の値から始めて、(かける秒, 行き先の値) の組を順にたどる。例：go(t, 0.03, 0)／go(t, 0.015, 0.4, 0.2, 0.4, 0.5, 1)
  // t は「いま」より少し先を渡す（Engine#soon）。動いている最中の線は t まで今のまま延ばし、そこから曲げる。
  // （「いま」ちょうどで曲げると、予約が描画に 1 区切り遅れて届いたとき、前の線との間に段差ができる）
  Line.prototype.go = function (t) {
    var a = [t, this.valueAt(t)], tt = t, x = this.exp, i, k, p;
    for (i = 1; i + 1 < arguments.length; i += 2) { tt += Math.max(0.001, arguments[i]); a.push(tt, arguments[i + 1]); }
    this.pts = this.clock ? this.past(t, a) : a;
    for (k = 0; k < this.p.length; k++) {
      p = this.p[k];
      try {
        // 動いている最中の線を t で切る。cancelAndHoldAtTime は「t まで今の線のまま」を 1 回の呼び出しでやってくれる。
        // 無いブラウザでは、消してから同じ線を引きなおす（2 回の呼び出しの間に描画が入ると 1 区切りだけ値が戻るが、まず起きない）
        if (p.cancelAndHoldAtTime) { p.cancelAndHoldAtTime(t); p.setValueAtTime(a[1], t); }
        else { p.cancelScheduledValues(t); rampTo(p, a[1], t, x); }
        for (i = 2; i < a.length; i += 2) rampTo(p, a[i + 1], a[i], x);
      } catch (e) { hold(p, a[a.length - 1]); }
    }
  };
  // clock（「いま」を返す関数）を持つ線は、t より前の動きも覚えておく（「いま」より前は直前の 1 点だけ）。
  // 先の時刻に予約したあとで add() された param が、そこまでの動きを同じようにたどれるようにするため（after() の中・オフライン描画）
  Line.prototype.past = function (t, a) {
    var old = this.pts, now = this.clock(), h = [], i;
    for (i = 0; i < old.length && old[i] < t; i += 2) h.push(old[i], old[i + 1]);
    while (h.length >= 4 && h[2] <= now) h.splice(0, 2);
    return h.length ? h.concat(a) : a;
  };
  Line.prototype.jump = function (v) {
    this.pts = [0, v];
    for (var k = 0; k < this.p.length; k++) hold(this.p[k], v);
  };
  // あとから増えた param を、いま動いている折れ線の続きに乗せる
  Line.prototype.add = function (param, t) {
    var a = this.pts, i;
    this.p.push(param);
    hold(param, this.valueAt(t));
    try {
      param.setValueAtTime(this.valueAt(t), t);
      if (a[0] > t) param.setValueAtTime(a[1], a[0]);      // 線がまだ始まっていない（先の時刻に予約してある）→ 始まりまでは今の値のまま
      for (i = 2; i < a.length; i += 2) if (a[i] > t) rampTo(param, a[i + 1], a[i], this.exp);
    } catch (e) { hold(param, a[a.length - 1]); }
  };

  // 音量つきの合流点。リバーブ／エコーへの send も同じ音量で追従させる
  function Route(eng, parent, level) {
    this.eng = eng; this.parent = parent; this.level = level; this.sends = null;
    this.mf = null;     // バスの出口の「こもらせる口」（sfx / bgm のいちばん上の Route だけが持つ）
    this.dry = eng.ctx.createGain();
    this.line = new Line(this.dry.gain, level);
    if (parent) this.dry.connect(parent.dry);
  }
  Route.prototype.send = function (kind) {
    var s = this.sends || (this.sends = {});
    if (!s[kind]) {
      var g = s[kind] = this.eng.ctx.createGain();
      this.line.add(g.gain, this.eng.now());
      if (this.parent) g.connect(this.parent.send(kind));
      else if (this.mf) this.mf.insert(g, this.eng.fxIn(kind));
      else g.connect(this.eng.fxIn(kind));
    }
    return s[kind];
  };
  Route.prototype.set = function (v, sec) {
    this.level = v;
    this.line.go(this.eng.soon(), Math.max(0.005, num(sec, 0.03)), v);
  };
  Route.prototype.jump = function (v) { this.level = v; this.line.jump(v); };
  Route.prototype.dispose = function () {
    try { this.dry.disconnect(); } catch (e) {}
    if (this.sends) for (var k in this.sends) { try { this.sends[k].disconnect(); } catch (e) {} }
    this.sends = null;
  };

  // こもらせる口（muffle）。道を 2 本ならべて音量で切りかえる： src → dry → dst（素通し）／ src → wet → ローパス → dst（こもった音）
  // 開いているあいだは dry = 1・wet = 0 ちょうどなので、出力は口が無いときと 1 サンプルも変わらない（ローパスを置きっぱなしにすると、
  // 20kHz に開いていても高い音の位相が回る）。wet をローパスの手前に置いてあるので、開いているあいだローパスには無音しか来ない
  // （ブラウザは無音のノードの計算をほぼ省く）。閉じるときは、まだ開いているローパスの側へ 12ms で乗りかえてから絞る。
  // 開くときは、ローパスが開ききってから素通しへ戻る。どの線も「いまの値」から続けて引くので、途中で呼び直しても段差が出ない
  var MF_LOW = 700;                 // amount = 1 のときのカットオフ(Hz)
  var MF_Q = -3.01;                 // 山のないローパス（この型の Q は dB）。山を付けると、そこだけ大きくなってリミッタが余計に働く
  var MF_XF = 0.012;                // 素通し ⇔ ローパス側 の乗りかえ時間
  function Muffler(eng) {
    this.eng = eng;
    this.f = new Line(null, eng.mfOpen, true);
    this.wet = new Line(null, 0);
    this.dry = new Line(null, 1);
    this.f.clock = this.wet.clock = this.dry.clock = function () { return eng.now(); };
  }
  // src と dst のあいだに口を 1 つ置く（同じ Muffler の口は、いくつあってもいっしょに動く）
  Muffler.prototype.insert = function (src, dst, dst2) {
    var e = this.eng, c = e.ctx, t = e.now(), lp = c.createBiquadFilter(), w = c.createGain(), d = c.createGain();
    lp.type = 'lowpass'; lp.Q.value = MF_Q;
    // ローパスはいつも 2 チャンネルで動かす。入力のチャンネル数まかせ（既定）だと、パンつきの声が鳴り始める・鳴り終わるたびに
    // バスがモノラル ⇔ ステレオと切りかわり、そのたびにブラウザがフィルタを作り直す（中の状態が 0 にもどる）ので、
    // こもっている間「プチッ」と言う（実測：150Hz のサインで、となりあうサンプルの差が 0.006 → 0.29）
    try { lp.channelCount = 2; lp.channelCountMode = 'explicit'; } catch (err) {}
    this.f.add(lp.frequency, t); this.wet.add(w.gain, t); this.dry.add(d.gain, t);
    src.connect(d); src.connect(w); w.connect(lp);
    d.connect(dst); lp.connect(dst);
    if (dst2) { d.connect(dst2); lp.connect(dst2); }
  };
  // t から attack 秒で fc まで閉じ、hold 秒そのまま、release 秒で開く（hold が Infinity なら閉じたまま）
  Muffler.prototype.close = function (t, fc, attack, hold, release) {
    var open = this.eng.mfOpen, xf = Math.min(MF_XF, attack);
    if (hold === Infinity) {
      this.f.go(t, attack, fc);
      this.wet.go(t, xf, 1);
      this.dry.go(t, xf, 0);
      return;
    }
    var rest = attack + hold + release - xf;
    this.f.go(t, attack, fc, hold, fc, release, open);
    this.wet.go(t, xf, 1, rest, 1, MF_XF, 0);
    this.dry.go(t, xf, 0, rest, 0, MF_XF, 1);
  };
  // t から sec 秒で開く。もう開いていれば何もしない
  Muffler.prototype.open = function (t, sec) {
    if (this.isOpen(t)) return;
    this.f.go(t, sec, this.eng.mfOpen);
    this.wet.go(t, sec, this.wet.valueAt(t), MF_XF, 0);
    this.dry.go(t, sec, this.dry.valueAt(t), MF_XF, 1);
  };
  Muffler.prototype.isOpen = function (t) { return this.wet.settled(t) && this.wet.valueAt(t) === 0; };
  // いまの閉じぐあい（0 = 開いている 〜 1 = 700Hz）
  Muffler.prototype.amount = function (t) {
    if (this.isOpen(t)) return 0;
    var open = this.eng.mfOpen;
    return clamp(Math.log(open / this.f.valueAt(t)) / Math.log(open / MF_LOW), 0, 1);
  };

  // dry = リミッタなし／noMuffle = こもらせる口なし（どちらもテスト用。オフライン描画でだけ使う）
  function Engine(ctx, offline, duration, dry, noMuffle) {
    var e = this;
    e.ctx = ctx; e.offline = !!offline; e.duration = duration || 0;
    e.pre = offline ? PREROLL : 0;
    e.rnd = offline ? prng(20261225) : Math.random;
    e.voices = []; e.pool = []; e.cut = []; e.cutAt = 0; e.max = offline ? { sfx: MAX_SFX, bgm: MAX_BGM } : limits;
    e.waves = {}; e.noises = {}; e.fx = {};
    e.base = null;      // 相対時刻の基準（null なら「いま」）。シーケンサと after() が差し替える
    e.route = null;     // 既定の出力先。シーケンサがトラックへ差し替える
    e.prio = 0;
    e.seqs = [];        // オフライン用：描画の直前にまとめてスケジュールする
    e.step = 0;         // オフライン用：> 0 なら step 秒ごとに描画を止めて、その場で予約する（render の step）
    e.stat = { made: 0, freed: 0, stolen: 0, merged: 0, dropped: 0, nodes: 0, peak: 0, maxSfx: 0, maxBgm: 0 };

    e.master = ctx.createGain();
    e.masterLine = new Line(e.master.gain, 1);
    e.master.connect(ctx.destination);
    // 聞こえない超低音（ノイズや FM が出す直流ぶん）を先に落とす。リミッタが無駄に働かないように。
    // 1 次の直流カット y[n] = x[n] − x[n−1] + R·y[n−1]（約 25Hz）。Biquad はこの低さだと計算誤差が乗るので IIR を使う
    var R = 1 - 2 * Math.PI * 25 / ctx.sampleRate;
    if (ctx.createIIRFilter) e.sum = ctx.createIIRFilter([1, -1], [1, -R]);
    else { e.sum = ctx.createBiquadFilter(); e.sum.type = 'highpass'; e.sum.frequency.value = 25; e.sum.Q.value = 0.707; }
    var heads = [];       // 直流カットの出口をつなぐ先
    if (dry) heads.push(e.master);            // dry：リミッタを通さない素の合成結果（テスト用）
    else {
      // リミッタ寄りのコンプレッサ。このノードは設定に応じた持ち上げ（約 +3dB）を自動でかける
      var comp = e.comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -9; comp.knee.value = 9; comp.ratio.value = 16;
      comp.attack.value = 0.002; comp.release.value = 0.15;
      // 最後の安全弁。±0.75 までは素通し、そこから上はなめらかに丸めて ±0.97 で頭打ち
      var pre = ctx.createGain(), shaper = ctx.createWaveShaper();
      pre.gain.value = 0.5;
      shaper.curve = clipCurve();
      e.compOut = ctx.createGain();
      heads.push(comp); comp.connect(e.compOut); e.compOut.connect(pre); pre.connect(shaper); shaper.connect(e.master);
      if (!offline) {
        // このコンプレッサは動き始めの約 0.15 秒だけ音を絞ってしまう（中の検出器が 0 から始まるため）。
        // 実機では最初だけ同じ持ち上げ量の素通しを使い、warm() でコンプレッサ側へ切り替える（最初の 1 音を弱くしない）
        e.bypass = ctx.createGain();
        e.bypass.gain.value = MAKEUP; e.compOut.gain.value = 0;
        heads.push(e.bypass); e.bypass.connect(pre);
      }
    }
    e.sfx = new Route(e, null, 1);
    e.bgm = new Route(e, null, 1);
    e.duckG = ctx.createGain();
    e.duckLine = new Line(e.duckG.gain, 1);
    e.bgm.dry.connect(e.duckG);
    // こもらせる口は 3 つ：all = 直流カットのあと・リミッタの手前（BGM も効果音も余韻も通る）、sfx / bgm = それぞれのバスの出口。
    // リミッタより前に置く：後ろに置くと、ローパスの波打ちで頭打ち（±0.97）を超えることがある
    e.mfOpen = Math.min(20000, ctx.sampleRate * 0.45);
    e.mf = noMuffle ? null : { all: new Muffler(e), sfx: new Muffler(e), bgm: new Muffler(e) };
    if (e.mf) {
      e.sfx.mf = e.mf.sfx; e.bgm.mf = e.mf.bgm;        // リバーブ／エコーへ送る道にも、同じ口を置く（Route#send）
      e.mf.sfx.insert(e.sfx.dry, e.sum);
      e.mf.bgm.insert(e.duckG, e.sum);
      e.mf.all.insert(e.sum, heads[0], heads[1]);
    } else {
      e.sfx.dry.connect(e.sum);
      e.duckG.connect(e.sum);
      for (var i = 0; i < heads.length; i++) e.sum.connect(heads[i]);
    }
  }

  var clipTable = null;
  function clipCurve() {
    if (clipTable) return clipTable;
    var N = 4097, c = new Float32Array(N), T = 0.75, C = 0.97;
    for (var i = 0; i < N; i++) {
      var x = (i / (N - 1) * 2 - 1) * 2, a = Math.abs(x);     // 手前で 0.5 倍しているので、表の端は入力 ±2 にあたる
      var y = a <= T ? a : T + (C - T) * Math.tanh((a - T) / (C - T));
      c[i] = x < 0 ? -y : y;
    }
    return (clipTable = c);
  }

  var EP = Engine.prototype;

  // オフラインでは描画前の currentTime は 0 のまま。助走（PREROLL）のあとを「いま」とする
  EP.now = function () { var t = this.ctx.currentTime; return this.offline && t < this.pre ? this.pre : t; };
  // 素通しからコンプレッサへ、ctx の時刻で 0.25 秒後に切り替える（最初に running になったときに 1 回だけ）。
  // 素通しのノードは音量 0 のまま残す（時計で外すと、切り替え前に suspend された場合に無音のままになる）
  EP.warm = function () {
    var e = this, b = e.bypass;
    if (!b) return;
    e.bypass = null;
    var t = e.ctx.currentTime + 0.25;
    e.compOut.gain.setValueAtTime(0, t); e.compOut.gain.linearRampToValueAtTime(1, t + 0.03);
    b.gain.setValueAtTime(MAKEUP, t); b.gain.linearRampToValueAtTime(0, t + 0.03);
  };

  EP.node = function (v, n) { v.nodes.push(n); this.stat.nodes++; return n; };

  // 音量を動かしはじめる時刻（いまより 2 区切りぶん先。Line#go の説明を参照）
  EP.soon = function () { return this.offline ? this.now() : this.ctx.currentTime + 0.006; };
  // 音を置く時刻。いちばん早くても now + LEAD（解除待ちで予約するときは LEAD_PRIMED）
  EP.when = function (o, now) {
    var t = (o.at != null ? o.at : (this.base != null ? this.base : now)) + (o.delay > 0 ? o.delay : 0);
    var min = now + (this.offline ? 0 : this.ctx.state === 'running' ? LEAD : LEAD_PRIMED);
    return t < min ? min : t;
  };

  EP.wave = function (name) {
    var w = this.waves[name], d;
    if (!w && (d = WAVES[name])) w = this.waves[name] = this.ctx.createPeriodicWave(d.real, d.imag);
    return w;
  };
  EP.setWave = function (osc, type) {
    if (type === 'sine' || type === 'square' || type === 'sawtooth' || type === 'triangle') { osc.type = type; return; }
    var w = this.wave(type);
    if (w) osc.setPeriodicWave(w); else osc.type = 'sine';
  };

  // ノイズは色ごとに 2 秒ぶんを 1 回だけ作り、毎回ちがう位置からループ再生する
  EP.noiseBuf = function (color) {
    var b = this.noises[color];
    if (b) return b;
    var c = this.ctx, sr = c.sampleRate, n = Math.floor(sr * NOISE_SEC), F = 2048;
    var rnd = prng(color === 'pink' ? 7 : color === 'brown' ? 11 : 3);
    var y = new Float32Array(n + F), i, w;
    if (color === 'pink') {           // Paul Kellet の近似フィルタ
      var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (i = 0; i < n + F; i++) {
        w = rnd() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        y[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
        b6 = w * 0.115926;
      }
    } else if (color === 'brown') {
      var acc = 0;
      for (i = 0; i < n + F; i++) { acc = (acc + 0.02 * (rnd() * 2 - 1)) / 1.02; y[i] = acc; }
    } else {
      for (i = 0; i < n + F; i++) y[i] = rnd() * 2 - 1;
    }
    b = c.createBuffer(1, n, sr);
    var d = b.getChannelData(0), mean = 0, sq = 0;
    // 終わりから頭へなめらかにつなぐ（ループの継ぎ目でプチッと言わせない）
    for (i = 0; i < n; i++) { d[i] = i < F ? y[i] * (i / F) + y[n + i] * (1 - i / F) : y[i]; mean += d[i]; }
    mean /= n;
    for (i = 0; i < n; i++) { d[i] -= mean; sq += d[i] * d[i]; }
    // 色がちがっても同じ vol で同じくらいの大きさに聞こえるよう、実効値でそろえる
    var k = 0.5 / Math.sqrt(sq / n);
    for (i = 0; i < n; i++) d[i] *= k;
    return (this.noises[color] = b);
  };

  // リバーブ（合成したインパルス応答のコンボルバ）とエコー（フィードバックディレイ）。最初に使うときに作る
  EP.fxIn = function (kind) {
    var f = this.fx[kind];
    if (f) return f.inp;
    var c = this.ctx, inp = c.createGain(), ret = c.createGain();
    f = this.fx[kind] = { inp: inp, ret: ret };
    if (kind === 'rev') {
      f.conv = c.createConvolver();
      f.conv.buffer = impulse(c, FX.reverb.time);
      ret.gain.value = FX.reverb.level;
      inp.connect(f.conv); f.conv.connect(ret);
    } else {
      f.delay = c.createDelay(1.5); f.fb = c.createGain(); f.lp = c.createBiquadFilter();
      f.delay.delayTime.value = FX.echo.time; f.fb.gain.value = FX.echo.feedback;
      f.lp.type = 'lowpass'; f.lp.frequency.value = FX.echo.tone;
      inp.connect(f.delay); f.delay.connect(f.lp); f.lp.connect(ret); f.lp.connect(f.fb); f.fb.connect(f.delay);
    }
    ret.connect(this.sum);
    return inp;
  };
  function impulse(c, sec) {
    var sr = c.sampleRate, n = Math.max(64, Math.floor(sr * sec)), pre = Math.floor(sr * 0.008);
    var buf = c.createBuffer(2, n, sr), rnd = prng(99);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch), lp = 0, i, mean = 0;
      for (i = pre; i < n; i++) {
        var t = (i - pre) / (n - pre);
        lp += (0.65 - 0.5 * t) * ((rnd() * 2 - 1) - lp);            // うしろほど高い音が減る
        d[i] = lp * Math.exp(-6 * t) * (1 - t);
        mean += d[i];
      }
      mean /= (n - pre);
      for (i = pre; i < n; i++) d[i] -= mean * (1 - (i - pre) / (n - pre));   // 直流ぶんを抜く
    }
    return buf;
  }

  // ---- 声の出し入れ ---------------------------------------------------
  // 同じ音が同じ瞬間にもう鳴っていれば、それを返す（新しい声は作らず、少しだけ大きくする）
  EP.dup = function (sig, t0, now, o) {
    var vs = this.voices, route = this.route || (o.bus === 'bgm' ? this.bgm : this.sfx), v, i;
    for (i = vs.length - 1; i >= 0; i--) {
      v = vs[i];
      if (v.sig === sig && v.route === route && !v.dead && Math.abs(v.t0 - t0) < MERGE_SEC) {     // 出力先がちがう声（効果音と BGM）はまとめない
        v.n++; this.stat.merged++;
        var b = Math.min(1.4, 1 + 0.1 * (v.n - 1));
        if (b !== v.boost) {
          // もう鳴りはじめている声は 4ms かけて持ち上げる（いきなり変えるとプチッと言う）
          var tb = Math.max(now, v.t0);
          try { v.out.gain.setValueAtTime(v.boost, tb); v.out.gain.linearRampToValueAtTime(b, tb + 0.004); } catch (e) {}
          v.boost = b;
        }
        return v;
      }
    }
    return null;
  };

  // 同時発音の上限。声はそれぞれ [t0, end) のあいだ鳴っている（止める予約をした声は end がもう短くなっている）。
  // 新しい声 [t0, tEnd) を足しても、(1) その鳴り始め と (2) そのあいだに鳴り始める予約ずみの声の鳴り始め で
  // 上限を超えないように、超えるぶんだけ priority が低く古い声をその時点で止める。
  // （鳴り始めの時点だけ見れば足りる：同時に鳴る数が増えるのは、どれかの声が鳴り始める瞬間だけ）
  EP.makeRoom = function (t0, tEnd, now, prio) {
    var e = this, vs = e.voices, bgm = prio >= 1, max = bgm ? e.max.bgm : e.max.sfx, pool = e.pool, fut = null, n0 = 1, v, i;
    pool.length = 0;
    for (i = vs.length - 1; i >= 0; i--) {
      v = vs[i];
      if ((!e.offline || e.step) && v.end + 0.5 < now) { e.free(v); continue; }      // ended が届かなかった声の掃除
      if ((v.prio >= 1) !== bgm || v.end <= t0 + EPS || v.t0 >= tEnd || (v.dead && v.killAt <= t0 + EPS)) continue;
      pool.push(v);                                                      // 新しい声と重なる声
      if (v.t0 > t0 + EPS) (fut || (fut = [])).push(v.t0); else n0++;
    }
    if (n0 > max) n0 = max;
    if (bgm) { if (n0 > e.stat.maxBgm) e.stat.maxBgm = n0; } else if (n0 > e.stat.maxSfx) e.stat.maxSfx = n0;      // 鳴り始めの時点で同時に鳴っている数（新しい声を含む）
    var ok = true;
    e.cutAt = 0;
    if (pool.length >= max) {                                            // ふつうは重なる声が少なく、ここに入らない
      // 先に「どの声をいつ止めるか」だけを決め（cut）、あとでまとめて止める。
      // ・新しい声の鳴り始めで空けられない（鳴っているのが自分より大事な声ばかり）→ 何も止めずに、新しい声をあきらめる
      // ・そのあと、予約ずみの声が鳴り始める時点で空けられない → 新しい声のほうを、その時点で止める（cutAt。そこまでは鳴る）
      //   （前はそのまま鳴らし続けていたので、次の声が頼まれるまで上限を 1 つ超えることがあった）
      var cut = e.cut, n;
      cut.length = 0;
      ok = e.trim(pool, t0, max - 1, prio, cut);
      if (ok && fut) {
        if (fut.length > 1) fut.sort(asc);
        for (i = 0; i < fut.length; i++) {
          if (i && fut[i] <= fut[i - 1] + EPS) continue;
          n = cut.length;
          if (!e.trim(pool, fut[i], max - 1, prio, cut)) { cut.length = n; e.cutAt = fut[i]; break; }
        }
      }
      if (ok) for (i = 0; i < cut.length; i += 2) e.kill(cut[i], cut[i + 1], STEAL_FADE);
      cut.length = 0;
    }
    pool.length = 0;
    return ok;
  };
  // u の時点で鳴っている声が limit を超えるぶんを、priority が低いもの → 古いものの順に選び、cut に（声, 止める時刻）を足す。
  // 止めてよい声（priority が prio 以下）が足りなければ false。ここでは止めない（止めるのは makeRoom）
  EP.trim = function (pool, u, limit, prio, cut) {
    for (;;) {
      var n = 0, k = -1, vic = null, v, i;
      for (i = 0; i < pool.length; i++) {
        v = pool[i];
        if (!sounding(v, u)) continue;
        n++;
        if (!vic || v.prio < vic.prio || (v.prio === vic.prio && v.t0 <= vic.t0)) { vic = v; k = i; }   // pool は新しい順なので、同じ時刻なら先に頼まれたほう
      }
      if (n <= limit) return true;
      if (!vic || vic.prio > prio) return false;
      cut.push(vic, u);
      pool[k] = pool[pool.length - 1]; pool.length--;                    // 止めると決めた声はもう数えない（必ず 1 つずつ減るので、ループは終わる）
    }
  };
  function asc(a, b) { return a - b; }
  // u の時点で鳴っている声か。止めている最中（12ms のフェード）は数えない
  function sounding(v, u) { return v.t0 <= u + EPS && v.end > u + EPS && !(v.dead && v.killAt <= u + EPS); }

  EP.open = function (t0, tEnd, now, o, sig) {
    var e = this, prio = num(o.priority, e.prio);
    if (!e.makeRoom(t0, tEnd, now, prio)) { e.stat.dropped++; return null; }
    var v = new Voice(e, t0, prio, sig);
    v.end = tEnd;
    v.cutAt = e.cutAt;
    var route = v.route = e.route || (o.bus === 'bgm' ? e.bgm : e.sfx);
    v.out = e.node(v, e.ctx.createGain());
    v.out.connect(route.dry);
    if (o.reverb > 0) e.sendTo(v, route, 'rev', o.reverb);
    if (o.echo > 0) e.sendTo(v, route, 'echo', o.echo);
    e.voices.push(v);
    e.stat.made++;
    if (e.voices.length > e.stat.peak) e.stat.peak = e.voices.length;
    if (!e.offline && e.ctx.state !== 'running') notePrimed(v);
    if (e.collect) e.collect.push(v);
    return v;
  };
  EP.sendTo = function (v, route, kind, amount) {
    var g = this.node(v, this.ctx.createGain());
    g.gain.value = amount;
    v.out.connect(g);
    g.connect(route.send(kind));
  };

  // t から fade 秒で止める。もう止める予約があっても、それより早ければ前倒しする
  EP.kill = function (v, t, fade) {
    var now = this.now(), i;
    if (t < now) t = now;
    if (v.freed || (v.dead && v.killAt <= t)) return;
    if (!v.dead) this.stat.stolen++;
    v.dead = true;
    v.killAt = t;
    try {
      v.out.gain.cancelScheduledValues(t);
      v.out.gain.setValueAtTime(v.boost, t);
      v.out.gain.linearRampToValueAtTime(0, t + fade);
    } catch (err) {}
    for (i = 0; i < v.srcs.length; i++) { try { v.srcs[i].stop(t + fade + 0.005); } catch (err) {} }
    if (t + fade < v.end) v.end = t + fade;
  };

  // 作り終えた声を、makeRoom が決めた時刻（cutAt）で止める。音源を全部つないでから呼ぶ（kill は音源も止めるので）
  EP.cutShort = function (v) { var t = v.cutAt; v.cutAt = 0; this.kill(v, t, STEAL_FADE); };

  // 鳴り終わった声のノードを外す（外さないと長時間あそぶうちにたまっていく）
  EP.free = function (v) {
    if (v.freed) return;
    v.freed = true;
    var i = this.voices.indexOf(v);
    if (i >= 0) this.voices.splice(i, 1);
    for (i = 0; i < v.srcs.length; i++) v.srcs[i].onended = null;
    for (i = 0; i < v.nodes.length; i++) { try { v.nodes[i].disconnect(); } catch (err) {} }
    this.stat.freed++;
    this.stat.nodes -= v.nodes.length;
    v.nodes.length = 0; v.srcs.length = 0; v.out = null; v.route = null;
  };

  // ---- 部品 -----------------------------------------------------------
  // ADSR。戻り値は音が完全に消える時刻
  function envelope(g, t0, peak, a, d, s, dur, r) {
    var tA = t0 + a, tR = t0 + (dur > a ? dur : a), lv = peak, fl = peak * FLOOR;
    g.setValueAtTime(0, t0);
    g.linearRampToValueAtTime(peak, tA);
    if (d > 0 && s < 1) {
      var sv = peak * s > fl ? peak * s : fl;
      if (tA + d < tR) { g.exponentialRampToValueAtTime(sv, tA + d); g.setValueAtTime(sv, tR); lv = sv; }
      else if (tR > tA) { lv = peak * Math.pow(sv / peak, (tR - tA) / d); g.exponentialRampToValueAtTime(lv, tR); }   // 減衰の途中で離した
    } else if (tR > tA) g.setValueAtTime(peak, tR);
    var tE = tR + r;
    if (lv > fl * 1.01) g.exponentialRampToValueAtTime(fl, tE);
    g.setValueAtTime(0, tE);
    return tE;
  }
  function pitch(p, f1, f2, t0, tS, tE, lin, top) {
    if (f1 > top) f1 = top;
    p.setValueAtTime(f1, t0);
    if (!(f2 > 0)) return;
    if (f2 > top) f2 = top;
    if (tS > t0) p.setValueAtTime(f1, tS);
    if (lin) p.linearRampToValueAtTime(f2, tE); else p.exponentialRampToValueAtTime(f2, tE);
  }
  EP.filter = function (v, fo, t0, len) {
    var c = this.ctx, b = this.node(v, c.createBiquadFilter());
    if (typeof fo === 'number') fo = { freq: fo };
    var top = c.sampleRate * 0.45, f0 = clamp(num(fo.freq, 1200), 20, top), p = b.frequency;
    var to = fo.slideTo != null ? fo.slideTo : fo.to;
    b.type = fo.type || 'lowpass';
    if (fo.q != null) b.Q.value = fo.q;
    if (fo.gain != null) b.gain.value = fo.gain;
    p.setValueAtTime(f0, t0);
    if (fo.peak != null) {
      var ta = t0 + Math.max(0.001, num(fo.attack, 0.004));
      p.exponentialRampToValueAtTime(clamp(fo.peak, 20, top), ta);
      p.exponentialRampToValueAtTime(clamp(num(to, f0), 20, top), ta + Math.max(0.005, num(fo.decay, 0.15)));
    } else if (to != null) {
      p.exponentialRampToValueAtTime(clamp(to, 20, top), t0 + Math.max(0.005, num(fo.slideTime != null ? fo.slideTime : fo.time, len)));
    }
    return b;
  };
  // ひずみ（tanh で頭をつぶす）。強くしても大きさがあまり変わらないよう、表の側で音量を合わせておく
  var driveCurves = {};
  function driveCurve(amount) {
    var q = Math.round(clamp(amount, 0, 1) * 20), c = driveCurves[q];
    if (c) return c;
    var N = 1025, k = 1 + q * 1.5, norm = Math.tanh(k) * (1 + 0.04 * q);
    c = new Float32Array(N);
    for (var i = 0; i < N; i++) c[i] = Math.tanh(k * (i / (N - 1) * 2 - 1)) / norm;
    return (driveCurves[q] = c);
  }
  // 音源 → (フィルタ) → (ひずみ) → エンベロープ → (パン) → 声の出口。戻り値は音源をつなぐ先
  EP.chain = function (v, o, env, t0, tE) {
    var c = this.ctx, head = env, tail = env;
    if (o.drive > 0) { head = this.node(v, c.createWaveShaper()); head.curve = driveCurve(o.drive); head.connect(env); }
    if (o.filter != null) { var flt = this.filter(v, o.filter, t0, tE - t0); flt.connect(head); head = flt; }
    if ((o.pan || o.panTo != null) && c.createStereoPanner) {
      tail = this.node(v, c.createStereoPanner());
      tail.pan.setValueAtTime(clamp(num(o.pan, 0), -1, 1), t0);
      if (o.panTo != null) tail.pan.linearRampToValueAtTime(clamp(o.panTo, -1, 1), tE);
      env.connect(tail);
    }
    tail.connect(v.out);
    return head;
  };

  // ---- tone / noise ---------------------------------------------------
  EP.tone = function (o) {
    var e = this, c = e.ctx, now = e.now();
    var vl = num(o.vol, 0.3), f = num(o.freq, 440);
    if (!(vl > 0) || !(f > 0)) return NULLV;
    var t0 = e.when(o, now), dur = Math.max(0, num(o.dur, 0.1)), type = o.type || 'sine';
    var a = Math.max(0.0005, num(o.attack, 0.004)), r = Math.max(0.004, num(o.release, 0.08));
    var uni = clamp(Math.round(num(o.unison, 1)), 1, 7);
    // 「同じ音」の見分け。高さ・長さ・音色を決める主な項目が全部同じものだけをまとめる
    var sig = o.dedupe === false ? null :
      't' + type + ((f * 8) | 0) + '_' + ((dur * 1000) | 0) + '_' + ((r * 1000) | 0) + '_' + (o.slideTo | 0) + (o.fm ? 'm' + o.fm.ratio : '') +
      (o.filter != null ? 'f' + (num(o.filter.freq, o.filter) | 0) : '') + (uni > 1 ? 'u' + uni : '') + (o.drive ? 'd' : '') + (o.bend ? 'b' : '') + (o.tag || '');
    var v = sig && e.dup(sig, t0, now, o);
    if (v) return v;
    v = e.open(t0, t0 + (dur > a ? dur : a) + r, now, o, sig);
    if (!v) return NULLV;
    try {
      var env = e.node(v, c.createGain());
      env.gain.value = 0;
      var tE = v.end = envelope(env.gain, t0, vl / Math.sqrt(uni), a, Math.max(0, num(o.decay, 0)), clamp(num(o.sustain, 1), 0, 1), dur, r);
      var head = e.chain(v, o, env, t0, tE), stopAt = tE + 0.02, aux = [], top = c.sampleRate * 0.49, i;

      // ピッチの動き：bend（ずれた高さ → freq）か slide（freq → slideTo）
      var f1 = f, f2 = 0, tS = t0, tT = t0, lin = o.slideCurve === 'lin';
      if (o.bend) { f1 = f * Math.pow(2, o.bend / 12); f2 = f; tT = t0 + Math.max(0.005, num(o.bendTime, 0.05)); }
      else if (o.slideTo > 0) { f2 = o.slideTo; tS = t0 + Math.max(0, num(o.slideDelay, 0)); tT = tS + Math.max(0.005, num(o.slideTime, dur > 0.02 ? dur : r)); }

      var lfoG = null, modG = null, left = null, right = null;
      if (o.vibrato) {
        var vb = typeof o.vibrato === 'number' ? { depth: o.vibrato } : o.vibrato;
        var lfo = e.node(v, c.createOscillator()), dep = num(vb.depth, 20), vd = num(vb.delay, 0);
        lfoG = e.node(v, c.createGain());
        lfo.frequency.value = num(vb.rate, 6);
        if (vd > 0) { lfoG.gain.value = 0; lfoG.gain.setValueAtTime(0, t0 + vd); lfoG.gain.linearRampToValueAtTime(dep, t0 + vd + 0.12); }
        else lfoG.gain.value = dep;
        lfo.connect(lfoG); lfo.start(t0); lfo.stop(stopAt);
        aux.push(lfo);
      }
      if (o.fm) {
        var fm = o.fm, ratio = num(fm.ratio, 2), d0 = num(fm.index, 2) * f;
        var mod = e.node(v, c.createOscillator());
        modG = e.node(v, c.createGain());
        pitch(mod.frequency, f1 * ratio, f2 * ratio, t0, tS, tT, lin, top);
        modG.gain.setValueAtTime(d0, t0);
        if (fm.decay > 0 && d0 > 0) modG.gain.exponentialRampToValueAtTime(Math.max(d0 * num(fm.sustain, 0), d0 * 0.001), t0 + fm.decay);
        mod.connect(modG); mod.start(t0); mod.stop(stopAt);
        aux.push(mod);
      }
      if (uni > 1 && o.width > 0 && c.createStereoPanner) {      // 重ねた波を左右へ広げる
        left = e.node(v, c.createStereoPanner()); right = e.node(v, c.createStereoPanner());
        left.pan.value = -clamp(o.width, 0, 1); right.pan.value = clamp(o.width, 0, 1);
        left.connect(head); right.connect(head);
      }
      var det = num(o.detune, 0) + (o.jitter > 0 ? (e.rnd() * 2 - 1) * o.jitter : 0), spread = num(o.spread, 12);
      for (i = 0; i < uni; i++) {
        var osc = e.node(v, c.createOscillator());
        e.setWave(osc, type);
        pitch(osc.frequency, f1, f2, t0, tS, tT, lin, top);
        var dt = det + (uni > 1 ? spread * (2 * i / (uni - 1) - 1) : 0);
        if (dt) osc.detune.value = dt;
        if (lfoG) lfoG.connect(osc.detune);
        if (modG) modG.connect(osc.frequency);
        osc.connect(left && i * 2 !== uni - 1 ? (i * 2 < uni - 1 ? left : right) : head);
        osc.start(i ? t0 + e.rnd() * 0.003 : t0);     // 2本目からは頭を少しずらす（山が重なって割れないように）
        osc.stop(stopAt);
        v.srcs.push(osc);
      }
      for (i = 0; i < aux.length; i++) v.srcs.push(aux[i]);
      v.srcs[0].onended = function () { e.free(v); };
      if (v.cutAt) e.cutShort(v);
    } catch (err) { e.free(v); throw err; }
    return v;
  };

  EP.noise = function (o) {
    var e = this, c = e.ctx, now = e.now(), vl = num(o.vol, 0.3);
    if (!(vl > 0)) return NULLV;
    var t0 = e.when(o, now), dur = Math.max(0, num(o.dur, 0.05)), color = o.color || 'white', fo = o.filter;
    var a = Math.max(0.0005, num(o.attack, 0.002)), r = Math.max(0.004, num(o.release, 0.1));
    var sig = o.dedupe === false ? null :
      'n' + color + ((dur * 1000) | 0) + '_' + ((r * 1000) | 0) + '_' + (fo ? (fo.type || '') + (num(fo.freq, fo) | 0) : '') + (o.drive ? 'd' : '') + (o.tag || '');
    var v = sig && e.dup(sig, t0, now, o);
    if (v) return v;
    v = e.open(t0, t0 + (dur > a ? dur : a) + r, now, o, sig);
    if (!v) return NULLV;
    try {
      var buf = e.noiseBuf(color), env = e.node(v, c.createGain());
      env.gain.value = 0;
      var tE = v.end = envelope(env.gain, t0, vl, a, Math.max(0, num(o.decay, 0)), clamp(num(o.sustain, 1), 0, 1), dur, r);
      var head = e.chain(v, o, env, t0, tE);
      var src = e.node(v, c.createBufferSource());
      src.buffer = buf; src.loop = true;
      var rate = num(o.rate, 1);
      if (o.jitter > 0) rate *= Math.pow(2, (e.rnd() * 2 - 1) * o.jitter / 1200);
      if (rate !== 1 || o.rateTo > 0) {
        src.playbackRate.setValueAtTime(rate, t0);
        if (o.rateTo > 0) src.playbackRate.exponentialRampToValueAtTime(o.rateTo, t0 + Math.max(0.005, num(o.rateTime, tE - t0)));
      }
      src.connect(head);
      src.start(t0, e.rnd() * (buf.duration - 0.1));
      src.stop(tE + 0.02);
      v.srcs.push(src);
      src.onended = function () { e.free(v); };
      if (v.cutAt) e.cutShort(v);
    } catch (err) { e.free(v); throw err; }
    return v;
  };

  // ---- ドラム ---------------------------------------------------------
  var PASS = ['at', 'pan', 'bus', 'reverb', 'echo', 'priority', 'dedupe'];
  // 時刻・出力先などは呼び出し元のものを引き継ぐ
  function ext(o, p, plus, over) {
    var i, k;
    for (i = 0; i < PASS.length; i++) if (o[PASS[i]] != null) p[PASS[i]] = o[PASS[i]];
    p.delay = num(o.delay, 0) + (plus || 0);
    if (o.tag) p.tag = (p.tag || '') + o.tag;
    if (over) for (k in over) p[k] = over[k];
    return p;
  }
  // iPad のスピーカーは 150Hz より下がほとんど出ない。低い音にはひずみ（倍音）と「コッ」を足して、小さなスピーカーでも聞こえるようにしている
  var DRUMS = {
    kick: function (e, o) {
      var v = num(o.vol, 0.8), f = num(o.freq, 200);
      e.tone(ext(o, { type: 'sine', freq: f, slideTo: num(o.to, 55), slideTime: 0.14, dur: 0.01, attack: 0.001, release: num(o.dur, 0.24), vol: v, drive: 0.4 }));
      e.tone(ext(o, { type: 'triangle', freq: f * 2, slideTo: f * 0.8, slideTime: 0.05, dur: 0, attack: 0.0005, release: 0.06, vol: v * 0.38 }));   // 頭の「コッ」
    },
    snare: function (e, o) {
      var v = num(o.vol, 0.5);
      e.noise(ext(o, { color: 'pink', dur: 0.01, attack: 0.001, release: num(o.dur, 0.16), vol: v * 1.1, filter: { type: 'highpass', freq: 900, q: 0.5 } }));
      e.tone(ext(o, { type: 'triangle', freq: num(o.freq, 230), slideTo: 170, slideTime: 0.06, dur: 0, attack: 0.001, release: 0.1, vol: v * 0.8 }));
    },
    hat: function (e, o) {
      var open = !!o.open;
      e.noise(ext(o, { dur: open ? 0.04 : 0, attack: 0.001, release: num(o.dur, open ? 0.28 : 0.045), vol: num(o.vol, 0.25), filter: { type: 'highpass', freq: num(o.freq, 7200), q: 0.7 }, tag: open ? 'oh' : 'ch' }));
    },
    ohat: function (e, o) { DRUMS.hat(e, copy(o, { open: true })); },
    clap: function (e, o) {
      var v = num(o.vol, 0.45);
      for (var i = 0; i < 3; i++) e.noise(ext(o, { dur: 0, attack: 0.001, release: 0.014, vol: v * 0.8, filter: { type: 'bandpass', freq: 1250, q: 1.4 }, tag: 'c' + i }, i * 0.011));
      e.noise(ext(o, { dur: 0.005, attack: 0.001, release: num(o.dur, 0.16), vol: v, filter: { type: 'bandpass', freq: 1150, q: 1.1 }, tag: 'c3' }, 0.031));
    },
    tom: function (e, o) {
      var v = num(o.vol, 0.6), f = num(o.freq, 180);
      e.tone(ext(o, { type: 'sine', freq: f, slideTo: f * 0.55, slideTime: 0.18, dur: 0.02, attack: 0.001, release: num(o.dur, 0.28), vol: v, drive: 0.3 }));
      e.noise(ext(o, { dur: 0, release: 0.03, vol: v * 0.2, filter: { type: 'bandpass', freq: f * 6, q: 1 }, tag: 'tm' }));
    },
    crash: function (e, o) {
      var v = num(o.vol, 0.3);
      e.noise(ext(o, { color: 'pink', dur: 0.02, attack: 0.002, release: num(o.dur, 1.1), vol: v * 1.6, filter: { type: 'highpass', freq: 3000, q: 0.5 }, tag: 'cr' }));
      e.noise(ext(o, { dur: 0.01, attack: 0.002, release: 0.35, vol: v * 0.6, filter: { type: 'bandpass', freq: 6500, q: 2.5 }, tag: 'cr2' }));
    }
  };

  // ====================================================================
  // 公開する「鳴らす」関数。解除前は黙って捨てる。合成の失敗でゲームを止めない
  // ====================================================================
  // 鳴らせるエンジンを返す。鳴らせないときは null（呼び出しは黙って捨てる）
  //   running        … ふつうに鳴らす（ただし時刻が止まっていたら捨てる。止まった時刻に予約がたまり、動いた瞬間にまとめて鳴るので）
  //   まだ／また止まっている … 指が触れた直後なら、解除を見こして止まった時計の少し先に予約しておく。
  //                    同じタップの touchend で resume されたとたんに鳴る（＝最初のタップの音が、そのタップで鳴る）
  function live() {
    var e = cur || rt, st;
    if (e) {
      if (e.offline) return e;
      st = e.ctx.state;
      if (st === 'running') { if (!stalled(e)) return e; }
      else if (st !== 'closed' && canPrime()) { nudge(e); return e; }
    } else if (canPrime() && (e = ensure())) { nudge(e); return e; }
    droppedBeforeReady++;
    return null;
  }
  function tone(o) {
    var e = live();
    if (!e) return NULLV;
    try { return e.tone(resolve(o)); } catch (err) { warn('tone', err); return NULLV; }
  }
  function noise(o) {
    var e = live();
    if (!e) return NULLV;
    try { return e.noise(o || EMPTY); } catch (err) { warn('noise', err); return NULLV; }
  }
  function note(n, o) {
    var e = live();
    if (!e) return NULLV;
    try {
      var p = copy(resolve(o));
      p.freq = mtof(midi(n) + num(p.transpose, 0));
      return e.tone(p);
    } catch (err) { warn('note', err); return NULLV; }
  }
  function group(vs) {
    return { voices: vs, stop: function (fadeSec) { for (var i = 0; i < vs.length; i++) vs[i].stop(fadeSec); } };
  }
  function chord(notes, o) {
    var e = live();
    if (!e) return NULLG;
    try {
      o = resolve(o);
      var n = notes.length, vs = [], vl = num(o.vol, 0.3) / Math.sqrt(n || 1), d0 = num(o.delay, 0), strum = num(o.strum, 0);
      for (var i = 0; i < n; i++) {
        var p = copy(o);
        p.freq = mtof(midi(notes[i]) + num(o.transpose, 0)); p.vol = vl; p.delay = d0 + i * strum;
        vs.push(e.tone(p));
      }
      return group(vs);
    } catch (err) { warn('chord', err); return NULLG; }
  }
  function arp(notes, stepSec, o) {
    var e = live();
    if (!e) return NULLG;
    try {
      o = resolve(o);
      var vs = [], d0 = num(o.delay, 0), step = num(stepSec, 0.08), n = notes.length, cr = clamp(num(o.cresc, 0), 0, 1), vl = num(o.vol, 0.3);
      for (var i = 0; i < n; i++) {
        if (notes[i] == null) continue;
        var p = copy(o);
        p.freq = mtof(midi(notes[i]) + num(o.transpose, 0)); p.delay = d0 + i * step;
        if (o.dur == null) p.dur = step * 0.9;
        if (cr && n > 1) p.vol = vl * (1 - cr + cr * i / (n - 1));      // だんだん大きく
        vs.push(e.tone(p));
      }
      return group(vs);
    } catch (err) { warn('arp', err); return NULLG; }
  }
  function drum(name) {
    return function (o) {
      var e = live();
      if (!e) return;
      try { DRUMS[name](e, o || EMPTY); } catch (err) { warn(name, err); }
    };
  }
  function after(sec, fn) {
    var e = live();
    if (!e) { try { fn(); } catch (err) { warn('after', err); } return; }     // 鳴らせないときも fn は呼ぶ（中の音は捨てられる）
    var pb = e.base;
    e.base = (pb != null ? pb : e.now()) + Math.max(0, num(sec, 0));
    try { fn(); } catch (err) { warn('after', err); } finally { e.base = pb; }
  }
  var UI = {
    tap:    function () { tone({ type: 'triangle', freq: 660, slideTo: 880, slideTime: 0.03, dur: 0.02, attack: 0.001, release: 0.05, vol: 0.22 }); },
    select: function () { note('E5', { preset: 'marimba', vol: 0.3 }); note('B5', { preset: 'marimba', vol: 0.26, delay: 0.07 }); },
    ok:     function () { arp(['C5', 'E5', 'G5', 'C6'], 0.06, { preset: 'bell', vol: 0.24 }); },
    ng:     function () { tone({ type: 'triangle', freq: 233, slideTo: 175, slideTime: 0.14, dur: 0.1, release: 0.1, vol: 0.26, filter: 900 }); },
    back:   function () { tone({ type: 'triangle', freq: 620, slideTo: 380, slideTime: 0.07, dur: 0.04, attack: 0.001, release: 0.06, vol: 0.2 }); }
  };
  function ui(kind) { (UI[kind] || UI.tap)(); }

  // 音階をかけ上がる（n が負ならかけ下りる）。run('C5', 8, 0.05, { preset: 'bell', scale: 'pentatonic', cresc: 0.5 })
  function run(root, n, stepSec, o) {
    o = resolve(o);
    var cnt = Math.abs(Math.round(num(n, 6))), dir = n < 0 ? -1 : 1, skip = Math.max(1, Math.round(num(o.skip, 1))), notes = [];
    for (var i = 0; i < cnt; i++) notes.push(degree(root != null ? root : 'C5', o.scale || 'pentatonic', dir * i * skip));
    return arp(notes, stepSec == null ? 0.05 : stepSec, o);
  }

  // ====================================================================
  // 手応えの部品：そのまま使える効果音。形は 3 つそろえてある（tools/check-audio.js が数字で確かめる）
  //   (1) 立ち上がり 5ms 以内  (2) 頭の 60ms に「ドッ」（150〜400Hz）と「パシッ」（1.5kHz より上）の両方  (3) 0.12〜0.4 秒で −20dB
  // ====================================================================
  var KEY_STEPS = [0, 4, 7, 12, 16, 19, 24, 28];          // ド ミ ソ ド ミ ソ …
  var HIT_PRIO = { priority: 0.5 };
  // p = 強さ 0〜1、G = 音量（強いほど大きい）。低い音は 100Hz より下へ行かせない（iPad のスピーカーで聞こえないので）
  var KIT = {
    // 重い一撃「ドシッ」
    punch: function (e, o, p, G) {
      e.tone(ext(o, { type: 'sine', freq: 300 - 60 * p, slideTo: 95, slideTime: 0.08 + 0.05 * p, dur: 0.012, attack: 0.001, release: 0.16 + 0.14 * p, vol: G * 0.38, drive: 0.35 + 0.25 * p, jitter: 70 }));
      e.noise(ext(o, { dur: 0.004, attack: 0.0005, release: 0.1 + 0.04 * p, vol: G * 0.5, filter: { type: 'highpass', freq: 2200 }, tag: 'h1' }));
      e.noise(ext(o, { color: 'pink', dur: 0.015, attack: 0.001, release: 0.08 + 0.07 * p, vol: G * 0.36, jitter: 120, filter: { type: 'bandpass', freq: 3000, slideTo: 650, slideTime: 0.07, q: 0.7 }, tag: 'h2' }));
    },
    // 斬る「シャキン」
    slash: function (e, o, p, G) {
      var dir = e.rnd() < 0.5 ? -1 : 1, pan = num(o.pan, 0);
      e.noise(ext(o, { dur: 0.03, attack: 0.002, release: 0.09 + 0.06 * p, vol: G * 0.5, jitter: 150, filter: { type: 'bandpass', freq: 1100, slideTo: 7500, slideTime: 0.07, q: 1.1 }, tag: 's1' }, 0, { pan: clamp(pan - 0.35 * dir, -1, 1), panTo: clamp(pan + 0.35 * dir, -1, 1) }));
      e.noise(ext(o, { dur: 0.003, attack: 0.0005, release: 0.04, vol: G * 0.3, filter: { type: 'highpass', freq: 4500 }, tag: 's2' }));
      e.tone(ext(o, { type: 'sine', freq: 2637, dur: 0, attack: 0.001, release: 0.18 + 0.1 * p, vol: G * (0.11 + 0.05 * p), fm: { ratio: 2.76, index: 1.3, decay: 0.08 }, jitter: 60, reverb: 0.15 }));     // 刃の「キン」
      e.tone(ext(o, { type: 'sine', freq: 280, slideTo: 100, slideTime: 0.07, dur: 0.008, attack: 0.001, release: 0.12 + 0.08 * p, vol: G * 0.36, drive: 0.4, jitter: 70 }));
    },
    // はずむ「ポンッ」（高さが上がる）
    pop: function (e, o, p, G) {
      var f = 250 + 40 * p;
      e.tone(ext(o, { type: 'sine', freq: f, slideTo: f * 2.3, slideTime: 0.07, dur: 0.03, attack: 0.001, release: 0.11 + 0.05 * p, vol: G * 0.33, drive: 0.15, jitter: 60 }));
      e.tone(ext(o, { type: 'triangle', freq: 210, slideTo: 120, slideTime: 0.05, dur: 0.005, attack: 0.001, release: 0.09, vol: G * 0.3, tag: 'p1' }));
      e.noise(ext(o, { dur: 0.002, attack: 0.0005, release: 0.07, vol: G * 0.45, filter: { type: 'highpass', freq: 2200 }, tag: 'p2' }));
    },
    // 光線・まほう「ピシュン」
    zap: function (e, o, p, G) {
      e.tone(ext(o, { type: 'pulse25', freq: 1900, slideTo: 260, slideTime: 0.11 + 0.05 * p, dur: 0.05, attack: 0.001, release: 0.08 + 0.05 * p, vol: G * 0.19, filter: { freq: 5200, q: 2 }, jitter: 80 }));
      e.noise(ext(o, { dur: 0.003, attack: 0.0005, release: 0.05, vol: G * 0.26, filter: { type: 'highpass', freq: 4000 }, tag: 'z1' }));
      e.tone(ext(o, { type: 'sine', freq: 260, slideTo: 100, slideTime: 0.07, dur: 0.006, attack: 0.001, release: 0.11, vol: G * 0.42, drive: 0.3, tag: 'z2' }));
    },
    // 打撃なし（ごほうびの音だけ）
    chime: noop
  };
  // 一撃。o = { kind:'punch'|'slash'|'pop'|'zap'|'chime', power:0〜1（強さ。既定 0.5）, combo:0…（ごほうびの音が音階を上がる）,
  //             root:'C5', scale:'pentatonic', octaves:2, inst:'bell'（ごほうびの音色）, tone:false でごほうびなし, vol:1, pan, delay, at }
  function hit(o) {
    var e = live();
    if (!e) return;
    try {
      o = o || EMPTY;
      if (o.priority == null) o = copy(o, HIT_PRIO);          // 一撃は主役。発音数があふれても、ほかの効果音より後まで残す
      var p = clamp(num(o.power, 0.5), 0, 1), V = Math.max(0, num(o.vol, 1));
      (KIT[o.kind] || KIT.punch)(e, o, p, V * (0.5 + 0.62 * p));
      if (o.tone === false) return;
      var m = ladder(num(o.combo, 0), o), inst = resolve(o.inst || 'bell'), bv = V * num(inst.vol, 0.3) * (o.kind === 'chime' ? 0.9 : 0.42 + 0.33 * p);
      var ring = function (semi, k, delay, fx) {
        var q = ext(o, copy(inst, fx), delay), mm = m + semi;
        while (mm > 108) mm -= 12;          // C8 より上は耳に痛いので、オクターブ下げる
        q.freq = mtof(mm); q.vol = bv * k;
        e.tone(q);
      };
      ring(0, 1, 0, { reverb: 0.2 });
      ring(7, 0.6, 0.045, { reverb: 0.2 });
      if (p >= 0.4) ring(12, 0.45, 0.09, { reverb: 0.25 });
      if (p >= 0.8) { ring(19, 0.35, 0.135, { reverb: 0.3, echo: 0.15 }); ring(24, 0.3, 0.18, { reverb: 0.3, echo: 0.15 }); }     // 強い一撃はきらきらが長い
    } catch (err) { warn('hit', err); }
  }
  // 答えを 1 けた打つたびの「コッ」。i = 何けた目か（0,1,2…）で ド・ミ・ソ と上がる。o = { root:'C5', vol:1, pan }
  function key(i, o) {
    var e = live();
    if (!e) return;
    try {
      o = o || EMPTY;
      var V = Math.max(0, num(o.vol, 1)), m = midi(o.root != null ? o.root : 'C5') + KEY_STEPS[clamp(Math.round(num(i, 0)), 0, KEY_STEPS.length - 1)];
      e.tone(ext(o, { type: 'sine', freq: mtof(m), dur: 0, attack: 0.001, release: 0.08, vol: V * 0.24, fm: { ratio: 4, index: 1.4, decay: 0.03 } }));
      e.noise(ext(o, { dur: 0, attack: 0.0005, release: 0.02, vol: V * 0.12, filter: { type: 'highpass', freq: 3500 }, tag: 'k1' }));
    } catch (err) { warn('key', err); }
  }
  // まちがい。低くやわらかく下がるだけ（耳に刺さる波形・不協和は使わない。正解音よりずっと小さく短い）
  function miss(o) {
    var e = live();
    if (!e) return;
    try {
      o = o || EMPTY;
      var V = Math.max(0, num(o.vol, 1));
      e.tone(ext(o, { type: 'triangle', freq: 311, slideTo: 233, slideTime: 0.15, dur: 0.11, attack: 0.005, release: 0.11, vol: V * 0.22, filter: 1000 }));
      e.tone(ext(o, { type: 'sine', freq: 155.5, slideTo: 116.5, slideTime: 0.15, dur: 0.11, attack: 0.005, release: 0.11, vol: V * 0.13, tag: 'm1' }));
      e.noise(ext(o, { dur: 0, attack: 0.002, release: 0.05, vol: V * 0.07, filter: { type: 'lowpass', freq: 600 }, tag: 'm2' }));
    } catch (err) { warn('miss', err); }
  }

  // ====================================================================
  // シーケンサ
  // ====================================================================
  var liveSeqs = [], waitSeqs = [], timer = 0, allPaused = false;
  function tickAll() { for (var i = liveSeqs.length - 1; i >= 0; i--) liveSeqs[i]._tick(); }
  function addLive(s) {
    if (liveSeqs.indexOf(s) < 0) liveSeqs.push(s);
    if (!timer) timer = setInterval(tickAll, TICK_MS);
  }
  function dropFrom(list, s) { var i = list.indexOf(s); if (i >= 0) list.splice(i, 1); }
  function removeLive(s) {
    dropFrom(liveSeqs, s);
    if (!liveSeqs.length && timer) { clearInterval(timer); timer = 0; }
  }

  var HITS = /^[xXo.\-_|\s]*$/;
  // パターンの文字列 → ステップごとのイベント { m:[MIDI…]|null, len:ステップ数, vel }
  function compile(src, stride) {
    if (src == null) return null;
    var toks, ev = [], last = null, i, j, t;
    stride = Math.max(1, Math.round(stride || 1));
    if (typeof src === 'string') toks = HITS.test(src) ? src.replace(/[\s|]/g, '').split('') : src.replace(/\|/g, ' ').trim().split(/\s+/);
    else toks = src;
    for (i = 0; i < toks.length; i++) {
      t = toks[i];
      var e = null;
      if (t === '-' || t === '_') { if (last) last.len += stride; }
      else if (t == null || t === '.' || t === '') last = null;
      else if (t === 'x' || t === 'X' || t === 'o') e = { m: null, len: stride, vel: t === 'X' ? 1.3 : t === 'o' ? 0.55 : 1 };
      else if (typeof t === 'number') e = { m: [t], len: stride, vel: 1 };
      else if (Array.isArray(t)) { e = { m: [], len: stride, vel: 1 }; for (j = 0; j < t.length; j++) e.m.push(midi(t[j])); }
      else {
        var vel = 1, s = String(t);
        if (s.charAt(s.length - 1) === '!') { vel = 1.3; s = s.slice(0, -1); }
        else if (s.charAt(s.length - 1) === '?') { vel = 0.6; s = s.slice(0, -1); }
        var parts = s.split('+');
        e = { m: [], len: stride, vel: vel };
        for (j = 0; j < parts.length; j++) e.m.push(midi(parts[j]));
      }
      if (e) last = e;
      ev.push(e);
      for (j = 1; j < stride; j++) ev.push(null);
    }
    return ev.length ? { ev: ev, len: ev.length } : null;
  }

  var DRUM_VOL = { kick: 0.8, snare: 0.5, hat: 0.25, ohat: 0.25, clap: 0.45, tom: 0.6, crash: 0.3 };
  // 楽器の指定（ドラム名／{ drum:'tom', … }／プリセット名／tone のオプション／関数）を「1音鳴らす関数 (ev, エンジン)」にそろえる。
  // tr = { pan, reverb, echo, bus, priority }（トラックやフレーズ全体にかける値）
  function makeInst(inst, tr) {
    if (typeof inst === 'function') return inst;
    // ドラム：'tom' か、ドラムのオプションつきの { drum:'tom', freq:250, dur:0.09, vol:0.2 }（kick(o) / tom(o) … に渡すものと同じ）
    var dn = typeof inst === 'string' ? inst : inst && typeof inst === 'object' && typeof inst.drum === 'string' ? inst.drum : '';
    if (dn && DRUMS.hasOwnProperty(dn)) {
      var d = DRUMS[dn], db = typeof inst === 'object' ? inst : null, dv = num(db && db.vol, DRUM_VOL[dn]);
      return function (ev, e) {
        var o = db ? copy(db) : {};
        o.vol = dv * ev.vel;
        if (ev.pitched) o.freq = ev.freq;         // 音名で書かれたドラムは、その高さがドラムの freq になる（'A2' の tom = tom({ freq: 110 })）
        if (tr.pan && o.pan == null) o.pan = tr.pan;
        if (tr.reverb && o.reverb == null) o.reverb = tr.reverb;
        if (tr.echo && o.echo == null) o.echo = tr.echo;
        if (tr.bus && o.bus == null) o.bus = tr.bus;
        if (tr.priority != null && o.priority == null) o.priority = tr.priority;
        d(e, o);
      };
    }
    var base = resolve(inst == null ? 'pluck' : inst), bv = num(base.vol, 0.3);
    return function (ev, e) {
      var o = copy(base);
      o.freq = ev.freq; o.dur = ev.dur;
      o.vol = bv * ev.vel / (ev.n > 1 ? Math.sqrt(ev.n) : 1);
      if (tr.pan && o.pan == null) o.pan = tr.pan;
      if (tr.reverb && o.reverb == null) o.reverb = tr.reverb;
      if (tr.echo && o.echo == null) o.echo = tr.echo;
      if (tr.bus && o.bus == null) o.bus = tr.bus;
      if (tr.priority != null && o.priority == null) o.priority = tr.priority;
      e.tone(o);
    };
  }

  // 短いフレーズ（ジングル）を 1 回だけ鳴らす。書き方はシーケンサの notes / pat と同じ（'G4 C5 E5 | C5+E5+G5+C6! - - .'）。
  //   o = { bpm:120, div:2（1拍を何ステップに割るか）, inst:'pluck'（ドラム名／プリセット名／tone のオプション／関数）, vol:1, gate:0.9,
  //         stride:1, swing:0, transpose:0, delay, at, pan, reverb, echo, bus, priority:0.5 }
  //   戻り値 { dur（フレーズ全体の長さ・秒。絵や次の音を合わせるのに使う）, voices, stop(fadeSec) }
  //   タイマーは使わず、全部の音をその場で予約する（だから数秒までの短いもの向け。ループする音楽は seq で）
  function phrase(notes, o) {
    o = o || EMPTY;
    var c = compile(notes, o.stride), d = 60 / clamp(num(o.bpm, 120), 20, 600) / Math.max(1, Math.round(num(o.div, 2)));
    var out = { dur: c ? c.len * d : 0, voices: [], stop: noop }, e = live();
    if (!e || !c) { out.silent = true; return out; }
    var tr = { pan: num(o.pan, 0), reverb: num(o.reverb, 0), echo: num(o.echo, 0), bus: o.bus, priority: num(o.priority, 0.5) };
    var fn = makeInst(o.inst, tr), gate = num(o.gate, 0.9), sw = clamp(num(o.swing, 0), 0, 0.6), tp = num(o.transpose, 0), V = Math.max(0, num(o.vol, 1));
    var t0 = e.when(o, e.now()), pb = e.base, pc = cur, pk = e.collect, ev = { seq: null, track: '', bar: 0 }, i, j, x;
    e.collect = out.voices; cur = e;
    try {
      for (i = 0; i < c.len; i++) {
        if (!(x = c.ev[i])) continue;
        e.base = ev.time = t0 + i * d + (sw && (i & 1) ? sw * d : 0);
        ev.step = i; ev.dur = Math.max(0.01, x.len * d * gate); ev.vel = x.vel * V; ev.n = x.m ? x.m.length : 1;
        ev.pitched = !!x.m;
        for (j = 0; j < ev.n; j++) {
          ev.i = j;
          ev.midi = (x.m ? x.m[j] : 60) + tp;
          ev.freq = mtof(ev.midi);
          fn(ev, e);
        }
      }
    } catch (err) { warn('phrase', err); } finally { e.base = pb; cur = pc; e.collect = pk; }
    out.stop = group(out.voices).stop;
    return out;
  }

  function Seq(def) {
    var s = this, name, i;
    def = def || {};
    s.def = def;
    s.eng = cur && cur.offline ? cur : null;      // render() の中で作られたらオフライン用
    s.busName = def.bus === 'sfx' ? 'sfx' : 'bgm';
    s.div = Math.max(1, Math.round(num(def.div, 4)));
    s.bar = Math.max(1, Math.round(num(def.bar, s.div * 4)));
    s.swing = clamp(num(def.swing, 0), 0, 0.6);
    s.lookahead = num(def.lookahead, LOOKAHEAD);
    s.vol = num(def.vol, 1);
    s.transpose = num(def.transpose, 0);
    s.tempo = { v: num(def.bpm, 120), from: 0, t0: 0, t1: 0, on: false };
    s.onStep = def.onStep; s.onBeat = def.onBeat; s.onBar = def.onBar; s.onLoop = def.onLoop;
    s.tracks = []; s.byName = {};
    var td = def.tracks || {};
    for (name in td) s._addTrack(name, td[name] || {});
    s.patterns = {}; s.first = null;
    var pd = def.patterns || { main: {} };
    for (name in pd) {
      var p = pd[name] || {}, pat = { name: name, len: 0, next: p.next || null, transpose: num(p.transpose, 0), tr: {} };
      for (i = 0; i < s.tracks.length; i++) {
        var tr = s.tracks[i], src = p[tr.name], c;
        if (src === undefined) c = tr.base;
        else if (src && typeof src === 'object' && !Array.isArray(src)) c = compile(src.notes != null ? src.notes : src.pat, src.stride || tr.stride);
        else c = compile(src, tr.stride);
        if (c) { pat.tr[tr.name] = c; if (c.len > pat.len) pat.len = c.len; }
      }
      if (p.len > 0) pat.len = Math.round(p.len);
      if (!pat.len) pat.len = s.bar;
      s.patterns[name] = pat;
      if (!s.first) s.first = name;
    }
    if (def.start && s.patterns[def.start]) s.first = def.start;
    s.pat = s.patterns[s.first]; s.pend = null;
    s.playing = false; s.waiting = false; s.pauseBits = 0;
    s.step = 0; s.abs = 0; s.loops = 0; s.next = 0; s.skipped = 0;
    s.run = null; s.log = null;
    s.marks = []; s.mi = 0;
    s.ev = { time: 0, midi: 60, freq: 261.63, dur: 0.1, vel: 1, step: 0, bar: 0, n: 1, i: 0, track: '', pitched: false, seq: s };
    if (def.level != null) s.setLevel(def.level, 0);
    if (s.eng) s.eng.seqs.push(s);
  }
  var SP = Seq.prototype;

  SP._addTrack = function (name, d) {
    var s = this;
    var tr = {
      name: name, vol: num(d.vol, 1), pan: num(d.pan, 0), layer: num(d.layer, 0), gate: num(d.gate, 0.9),
      stride: Math.max(1, Math.round(num(d.stride, 1))), transpose: num(d.transpose, 0),
      note: d.note != null ? midi(d.note) : 60, tuned: d.note != null, reverb: num(d.reverb, 0), echo: num(d.echo, 0),
      mix: d.mute ? 0 : 1, off: d.mute ? 0 : null, route: null, fn: null, failed: false
    };
    tr.base = compile(d.notes != null ? d.notes : d.pat, tr.stride);
    tr.fn = s._inst(d.inst, tr);
    s.tracks.push(tr);
    s.byName[name] = tr;
  };
  SP._inst = function (inst, tr) {
    var s = this, f = makeInst(inst, tr);
    return function (ev) { f(ev, s.eng); };
  };

  SP._bpmAt = function (t) {
    var b = this.tempo;
    if (!b.on) return b.v;
    if (t >= b.t1) { b.on = false; return b.v; }
    if (t <= b.t0) return b.from;
    return b.from + (b.v - b.from) * (t - b.t0) / (b.t1 - b.t0);
  };
  SP._dur = function (t) { return 60 / this._bpmAt(t) / this.div; };
  SP._use = function (name) { this.pat = this.patterns[name]; this.step = 0; };

  SP._advance = function (d) {
    var s = this, sw = s.pend;
    s.next += d; s.step++; s.abs++;
    if (sw && (sw.when === 'now' || (sw.when === 'bar' && s.step % s.bar === 0) || s.step >= s.pat.len)) { s.pend = null; s._use(sw.name); }
    else if (s.step >= s.pat.len) {
      s.loops++;
      s._use(s.pat.next && s.patterns[s.pat.next] ? s.pat.next : s.pat.name);
      if (s.onLoop) { try { s.onLoop(s.loops, s.next, s); } catch (err) { warn('onLoop', err); } }
    }
  };

  SP._step = function (t, d) {
    var s = this, p = s.pat, st = s.step, e = s.eng, i, j, tr, c, x;
    var tt = s.swing && (st & 1) ? t + s.swing * d : t;
    var m = s.marks[s.mi] || (s.marks[s.mi] = {});
    m.t = t; m.d = d; m.step = st; m.abs = s.abs; m.pat = p.name;
    s.mi = (s.mi + 1) % 16;
    if (s.log) s.log.push({ abs: s.abs, step: st, pat: p.name, t: t, at: e.now(), d: d });

    var pb = e.base, pr = e.route, pp = e.prio, pc = cur, ev = s.ev;
    e.base = tt; e.prio = 1; cur = e;       // 楽器の中の tone/noise を、このステップの時刻・このトラックへ向ける
    try {
      for (i = 0; i < s.tracks.length; i++) {
        tr = s.tracks[i];
        if ((tr.off !== null && t >= tr.off) || !(c = p.tr[tr.name]) || !(x = c.ev[st % c.len])) continue;
        e.route = tr.route;
        ev.time = tt; ev.step = st; ev.bar = (st / s.bar) | 0; ev.track = tr.name;
        ev.dur = Math.max(0.01, x.len * d * tr.gate); ev.vel = x.vel; ev.n = x.m ? x.m.length : 1;
        ev.pitched = !!x.m || tr.tuned;           // 高さが書かれているか（音名で書いた・トラックに note を付けた）。ドラムはこれが true のときだけ高さを変える
        for (j = 0; j < ev.n; j++) {
          ev.i = j;
          ev.midi = x.m ? x.m[j] + s.transpose + p.transpose + tr.transpose : tr.note;
          ev.freq = mtof(ev.midi);
          try { tr.fn(ev); } catch (err) { if (!tr.failed) { tr.failed = true; warn('seq.' + tr.name, err); } }
        }
      }
    } finally { e.base = pb; e.route = pr; e.prio = pp; cur = pc; }
    try {
      if (s.onStep) s.onStep(st, t, s);
      if (s.onBeat && st % s.div === 0) s.onBeat((st / s.div) | 0, t, s);
      if (s.onBar && st % s.bar === 0) s.onBar((st / s.bar) | 0, t, s);
    } catch (err) { warn('seq.callback', err); }
  };

  SP._tick = function () {
    var s = this, e = s.eng;
    if (!s.playing || s.pauseBits) return;
    var now = e.now(), horizon, guard = 0, d;
    if (e.offline) horizon = e.step ? Math.min(e.pre + e.duration, now + Math.max(s.lookahead, e.step * 2)) : e.pre + e.duration;
    else {
      if (e.ctx.state !== 'running') return;
      horizon = now + s.lookahead;
      // タイマーが止まっていた（処理落ち・タブ非表示）。過去のステップは鳴らさず、位置だけ進める
      if (s.next < now - LATE) { while (s.next < now + 0.005 && guard++ < 100000) { s._advance(s._dur(s.next)); s.skipped++; } }
    }
    guard = 0;
    while (s.playing && s.next < horizon && guard++ < 8192) {
      d = s._dur(s.next);
      s._step(s.next, d);
      s._advance(d);
    }
  };

  SP._build = function () {
    var s = this, e = s.eng, root = new Route(e, e[s.busName], s.pauseBits ? 0 : s.vol), i, tr;
    s.run = { root: root, routes: [root] };
    for (i = 0; i < s.tracks.length; i++) {
      tr = s.tracks[i];
      tr.route = new Route(e, root, tr.vol * tr.mix);
      if (tr.off !== null) tr.off = 0;
      s.run.routes.push(tr.route);
    }
  };
  SP._begin = function () {
    var s = this, e = s.eng, o = s.startOpts || EMPTY, t = e.now();
    s.waiting = false;
    s._build();
    s._use(o.pattern && s.patterns[o.pattern] ? o.pattern : s.first);
    s.pend = null; s.abs = 0; s.loops = 0; s.skipped = 0;
    s.next = o.at != null ? Math.max(o.at, t) : t + (e.offline ? 0 : 0.05);
    s.playing = true;
    if (o.fadeIn > 0 && !s.pauseBits) { s.run.root.jump(0); s.run.root.set(s.vol, o.fadeIn); }
    if (e.offline) return;
    addLive(s);
    s._tick();
  };

  // 解除前に呼ばれたら、解除された瞬間に始める
  SP.start = function (o) {
    var s = this;
    if (cur && cur.offline && s.eng !== cur) {      // render() の中で実機用のシーケンサを start した → いまの設定の写しをオフラインで鳴らす
      var c = new Seq(s.def), i;
      c.vol = s.vol; c.transpose = s.transpose; c.tempo.v = s.tempo.v; c.first = s.playing ? s.pat.name : s.first;
      for (i = 0; i < s.tracks.length; i++) { c.tracks[i].mix = s.tracks[i].mix; c.tracks[i].off = s.tracks[i].mix > 0 ? null : 0; }
      c.start(o);
      return s;
    }
    if (s.playing) return s;
    s.startOpts = o || null;
    if (allPaused) s.pauseBits |= 2;
    if (!s.eng || !s.eng.offline) {
      s.eng = rt;
      if (!rt || rt.ctx.state !== 'running') {
        s.waiting = true;
        if (waitSeqs.indexOf(s) < 0) waitSeqs.push(s);
        return s;
      }
    }
    s._begin();
    return s;
  };
  SP.stop = function (fadeSec) {
    var s = this, run = s.run;
    s.waiting = false;
    dropFrom(waitSeqs, s);
    if (!s.playing) return s;
    s.playing = false; s.run = null; s.pauseBits &= 2;
    for (var i = 0; i < s.tracks.length; i++) s.tracks[i].route = null;
    removeLive(s);
    if (s.eng.offline) return s;
    var sec = Math.max(0.01, num(fadeSec, 0.4));
    run.root.set(0, sec);
    setTimeout(function () { for (var k = 0; k < run.routes.length; k++) run.routes[k].dispose(); }, (sec + s.lookahead + 0.3) * 1000);
    return s;
  };
  SP.pause = function (fadeSec, bit) {
    var s = this, was = s.pauseBits;
    s.pauseBits |= (bit || 1);
    if (!was && s.playing && s.run) s.run.root.set(0, num(fadeSec, 0.06));
    return s;
  };
  SP.resume = function (fadeSec, bit) {
    var s = this;
    if (!s.pauseBits) return s;
    s.pauseBits &= ~(bit || 1);
    if (s.pauseBits || !s.playing || !s.run) return s;
    var t = s.eng.now();
    if (s.next < t + 0.05) s.next = t + 0.05;       // 止めたところの次のステップから続ける
    s.run.root.set(s.vol, num(fadeSec, 0.06));
    s._tick();
    return s;
  };
  SP.setBpm = function (bpm, rampSec) {
    var s = this, b = s.tempo, t = s.eng ? s.eng.now() : 0;
    bpm = clamp(num(bpm, b.v), 20, 400);
    if (rampSec > 0 && s.playing) { b.from = s._bpmAt(t); b.t0 = t; b.t1 = t + rampSec; b.v = bpm; b.on = true; }
    else { b.v = bpm; b.on = false; }
    return s;
  };
  SP.setPattern = function (name, when) {
    var s = this;
    if (!s.patterns[name]) return s;
    if (!s.playing) { s.first = name; s.pat = s.patterns[name]; return s; }
    s.pend = { name: name, when: when || 'bar' };
    return s;
  };
  SP.fade = function (name, mix, fadeSec) {
    var s = this, tr = s.byName[name];
    if (!tr) return s;
    var sec = Math.max(0.005, num(fadeSec, 0.3)), t = s.eng && s.playing ? s.eng.now() : 0;
    tr.mix = clamp(num(mix, 1), 0, 1);
    tr.off = tr.mix > 0 ? null : (s.playing ? t + sec : 0);     // 消えきったら、そのトラックは鳴らすのをやめる
    if (tr.route) tr.route.set(tr.vol * tr.mix, sec);
    return s;
  };
  SP.mute = function (name, on, fadeSec) { return this.fade(name, on === false ? 1 : 0, fadeSec); };
  SP.setLevel = function (n, fadeSec) {
    var s = this, i, tr, want;
    s.level = n;
    for (i = 0; i < s.tracks.length; i++) {
      tr = s.tracks[i]; want = tr.layer <= n;
      if ((tr.mix > 0) !== want) s.fade(tr.name, want ? 1 : 0, fadeSec);
    }
    return s;
  };
  SP.setVolume = function (v, fadeSec) {
    var s = this;
    s.vol = Math.max(0, num(v, 1));
    if (s.run && !s.pauseBits) s.run.root.set(s.vol, num(fadeSec, 0.1));
    return s;
  };
  SP.setTranspose = function (semi) { this.transpose = num(semi, 0); return this; };
  // いま鳴っている位置（絵を拍に合わせるとき用）
  SP.position = function () {
    var s = this;
    if (!s.playing || !s.eng) return null;
    var now = s.eng.now(), i, m;
    for (i = 1; i <= 16; i++) {
      m = s.marks[(s.mi - i + 32) % 16];
      if (m && m.t <= now) {
        return { step: m.step, abs: m.abs, bar: (m.step / s.bar) | 0, beat: (m.step / s.div) | 0, phase: clamp((now - m.t) / m.d, 0, 1), pattern: m.pat, bpm: s._bpmAt(now) };
      }
    }
    return null;
  };
  // 次の区切り（mult ステップごと。小節の頭なら bar、拍の頭なら div）の ctx 時刻。at に渡すと音を拍に合わせられる
  SP.nextTime = function (mult) {
    var s = this;
    if (!s.playing || !s.eng) return KG.Audio.now();
    var now = s.eng.now(), m, i, best = -1;
    mult = Math.max(1, Math.round(mult || 1));
    for (i = 1; i <= 16; i++) {        // もうスケジュールしたステップの中にあれば、それを使う
      m = s.marks[(s.mi - i + 32) % 16];
      if (m && m.t >= now && m.step % mult === 0 && (best < 0 || m.t < best)) best = m.t;
    }
    if (best >= 0) return best;
    return Math.max(now, s.next) + ((mult - s.step % mult) % mult) * s._dur(s.next);
  };
  Object.defineProperty(SP, 'paused', { get: function () { return this.pauseBits !== 0; } });
  Object.defineProperty(SP, 'bpm', { get: function () { return this.tempo.v; } });

  function seq(def) { return new Seq(def); }
  function pauseAll(fadeSec) {
    allPaused = true;
    var f = typeof fadeSec === 'number' ? fadeSec : 0.06, i;
    for (i = 0; i < liveSeqs.length; i++) liveSeqs[i].pause(f, 2);
    for (i = 0; i < waitSeqs.length; i++) waitSeqs[i].pauseBits |= 2;
    openMuffle(rt, f);        // 止めている間・再開したあとに、こもったままにしない
  }
  function resumeAll(fadeSec) {
    allPaused = false;
    var f = typeof fadeSec === 'number' ? fadeSec : 0.06, i;
    for (i = 0; i < liveSeqs.length; i++) liveSeqs[i].resume(f, 2);
    for (i = 0; i < waitSeqs.length; i++) waitSeqs[i].pauseBits &= ~2;
    openMuffle(rt, f);
  }

  // ====================================================================
  // 実機の AudioContext：生成・解除・中断からの復帰
  // ====================================================================
  var readyCbs = [], htmlAudio = null, lastSilent = 0;
  var everRan = false, hiding = false;
  var inputAt = -1e9;           // 直近の入力（指が触れた・離れた・キー）の時刻
  var gestureAt = -1e9;         // そのうち「ユーザー操作」と認められる種類（touchend / pointerup / click / keydown）の時刻
  var nudgeAt = -1e9;
  var primed = [], purgeTimer = 0;
  var seenT = -1, seenAt = 0, stalledNow = false;     // 時刻が進んでいるかの見張り
  var kickAt = -1e9, kicks = 0, healTimers = [];
  var counts = { stalls: 0, kicks: 0, rebuilds: 0, primed: 0, purged: 0 };
  var isIOS = !!NAV && (/iP(hone|ad|od)/.test(NAV.userAgent || '') || (NAV.platform === 'MacIntel' && NAV.maxTouchPoints > 1));

  function ensure() {
    if (rt) return rt;
    var AC = W.AudioContext || W.webkitAudioContext, ctx;
    if (!AC) return null;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (e2) { return null; } }
    rt = new Engine(ctx, false);
    rt.sfx.jump(vol.sfx * vol.sfx);
    rt.bgm.jump(vol.bgm * vol.bgm);
    rt.masterLine.jump(muted ? 0 : 1);
    rt.silence = ctx.createBuffer(1, 64, ctx.sampleRate);
    // ノイズとリバーブの準備（合わせて数十 ms）は、最初の 1 音で引っかからないよう先にすませる。
    // ただしタップの処理を止めないよう、1 つずつ別のタイミングに分ける（先に必要になればその場で作られる）
    var eng = rt;
    var jobs = [function () { eng.noiseBuf('white'); }, function () { eng.noiseBuf('pink'); }, function () { eng.noiseBuf('brown'); }, function () { eng.fxIn('rev'); }];
    Object.keys(WAVES).forEach(function (name) { jobs.push(function () { eng.wave(name); }); });
    (function next() {
      var j = jobs.shift();
      if (!j || rt !== eng) return;
      try { j(); } catch (e) { warn('prewarm', e); }
      setTimeout(next, 0);
    })();
    ctx.onstatechange = onStateChange;
    seenT = -1; stalledNow = false;
    return rt;
  }
  function isReady() { return !!rt && rt.ctx.state === 'running'; }
  function onState() {
    if (!isReady()) return;
    var i, list;
    everRan = true;
    primed.length = 0;        // 予約しておいた音は、いま鳴りはじめた
    clearHeal();
    rt.warm();
    if (waitSeqs.length) {
      list = waitSeqs.slice(); waitSeqs.length = 0;
      for (i = 0; i < list.length; i++) { list[i].eng = rt; if (list[i].waiting) list[i]._begin(); }
    }
    if (readyCbs.length) {
      list = readyCbs.slice(); readyCbs.length = 0;
      for (i = 0; i < list.length; i++) { try { list[i](); } catch (e) { warn('onReady', e); } }
    }
  }
  function onStateChange() {
    seenT = -1; stalledNow = false;
    if (isReady()) onState();
    else if (everRan && !hiding && !(DOC && DOC.hidden)) heal();      // 見えているのに止まった（電話・Siri・出力先の切り替えなど）
  }

  // ---- 解除を見こした予約 ------------------------------------------------
  function canPrime() { return !(DOC && DOC.hidden) && clock() - inputAt < PRIME_MS; }
  // 止まっているコンテキストを起こしてみる（iOS では、最初の解除より前は「ユーザー操作」の中でしか効かない。害はない）
  function nudge(e) {
    var w = clock();
    if (w - nudgeAt < 100) return;
    nudgeAt = w;
    try { var p = e.ctx.resume(); if (p && p.catch) p.catch(noop); } catch (err) {}
  }
  function notePrimed(v) {
    v.bornAt = clock();
    primed.push(v);
    counts.primed++;
    if (!purgeTimer) purgeTimer = setTimeout(purge, PRIME_KEEP + 20);
  }
  // 予約してから maxAge ms たった声を捨てる
  function dropPrimed(maxAge) {
    if (!primed.length) return;
    if (isReady()) { primed.length = 0; return; }
    var w = clock(), keep = [], i, v;
    for (i = 0; i < primed.length; i++) {
      v = primed[i];
      if (v.freed) continue;
      if (w - v.bornAt >= maxAge) { v.eng.free(v); counts.purged++; } else keep.push(v);
    }
    primed = keep;
  }
  function purge() {
    purgeTimer = 0;
    dropPrimed(PRIME_KEEP);
    if (primed.length) purgeTimer = setTimeout(purge, PRIME_KEEP / 2);
  }

  // ---- 時刻が進んでいるかの見張り ------------------------------------------
  // running と言っているのに時刻が進まない（iOS で復帰直後にまれに起きる）。前に見たときから STALL_MS 以上たっても同じ時刻なら true
  function stalled(e) {
    var t = e.ctx.currentTime, w = clock();
    if (t !== seenT) {
      if (seenT >= 0) kicks = 0;            // 進んでいる
      seenT = t; seenAt = w; stalledNow = false;
      return false;
    }
    if (w - seenAt < STALL_MS) return false;
    if (!stalledNow) { stalledNow = true; counts.stalls++; }
    return true;
  }
  // 止まった時計を動かす：まず suspend → resume。それでも動かなければコンテキストを作り直す（タッチの処理の中から呼ぶ）
  function recover() {
    var c = rt.ctx, w = clock();
    if (w - kickAt < 1000) return;
    if (kicks >= 1 && w - kickAt < 15000) { rebuild(); return; }
    kickAt = w; kicks++; counts.kicks++;
    try { c.suspend().then(function () { return c.resume(); }).catch(noop); } catch (e) {}
  }
  // コンテキストを捨てて作り直す。鳴っていた BGM は、解除されたら頭から鳴りなおす
  function rebuild() {
    var old = rt, playing = liveSeqs.slice(), i;
    if (!old) { unlock(); return; }
    counts.rebuilds++;
    for (i = 0; i < playing.length; i++) { playing[i]._again = { pattern: playing[i].pat.name }; playing[i].stop(0); }
    try { old.ctx.onstatechange = null; var p = old.ctx.close(); if (p && p.catch) p.catch(noop); } catch (e) {}
    rt = null; primed.length = 0; kicks = 0; kickAt = -1e9; lastSilent = 0;
    unlock();
    for (i = 0; i < playing.length; i++) playing[i].start(playing[i]._again);
  }
  // 見えているのに止まっているとき、少し間をおいて何度か resume を試す（iOS は復帰直後の resume が空振りすることがある）。
  // それでもだめなら、次のタッチが起こす
  function clearHeal() { while (healTimers.length) clearTimeout(healTimers.pop()); }
  function heal() {
    clearHeal();
    [250, 1000, 3000].forEach(function (ms) { healTimers.push(setTimeout(tryResume, ms)); });
  }
  function tryResume() {
    if (!rt || !everRan || hiding || (DOC && DOC.hidden)) return;
    var c = rt.ctx;
    if (c.state === 'running' || c.state === 'closed') return;
    try { var p = c.resume(); if (p && p.then) p.then(onState, noop); } catch (e) {}
  }

  // 消音モードでも鳴るようにする。新しい iPadOS は audioSession、古いものは無音の <audio> を回す
  function playbackSession() {
    try {
      if (NAV && NAV.audioSession) { if (NAV.audioSession.type !== 'playback') NAV.audioSession.type = 'playback'; return; }
      if (!isIOS || !DOC) return;
      if (!htmlAudio) {
        htmlAudio = DOC.createElement('audio');
        htmlAudio.setAttribute('x-webkit-airplay', 'deny');
        htmlAudio.preload = 'auto'; htmlAudio.loop = true;
        htmlAudio.src = silentWav(rt ? rt.ctx.sampleRate : 48000);
      }
      if (htmlAudio.paused && !DOC.hidden) { var p = htmlAudio.play(); if (p && p.catch) p.catch(noop); }
    } catch (e) {}
  }
  // 無音の WAV。ctx と同じサンプルレート・16bit ステレオにする
  // （質の低いファイルを <audio> で回すと、いっしょに鳴る WebAudio の音まで荒くなるという報告があるため）
  function silentWav(sr) {
    var frames = Math.floor(sr * 0.25), n = frames * 4, b = new Uint8Array(44 + n), dv = new DataView(b.buffer);
    function str(o, t) { for (var k = 0; k < t.length; k++) b[o + k] = t.charCodeAt(k); }
    str(0, 'RIFF'); dv.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, 2, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * 4, true);
    dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); str(36, 'data'); dv.setUint32(40, n, true);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }

  // resume() は必ずこの関数の中で同期的に呼ぶ（await や then のあとに回すと、iOS は「ユーザー操作の中」と認めない）
  function unlock() {
    var e = ensure();
    if (e && e.ctx.state === 'closed') { rt = null; e = ensure(); }
    if (!e) return Promise.resolve(false);
    var ctx = e.ctx, p = null;
    var inGesture = clock() - gestureAt < 100 || !!(NAV && NAV.userActivation && NAV.userActivation.isActive);
    playbackSession();
    try {
      if (ctx.state !== 'running') {
        p = ctx.resume();
        // 無音を 1 回鳴らす（古い WebKit はこれで出力が開く。新しいものでも最初の音の遅れが減る）。
        // 1 回のタップで touchend / pointerup / click と続けて来るので、0.5 秒に 1 回まで
        var w = Date.now();
        if (w - lastSilent > 500) {
          lastSilent = w;
          var src = ctx.createBufferSource();
          src.buffer = e.silence;
          src.connect(ctx.destination);
          src.onended = function () { try { src.disconnect(); } catch (err) {} };
          src.start(0);
        }
      }
    } catch (err) {}
    if (isReady()) { onState(); return Promise.resolve(true); }
    // 出力が開くまで待つ。ユーザー操作の中なら 1 秒まで（Bluetooth は開くのに時間がかかる）、
    // 外なら 0.3 秒であきらめる（iOS では操作の外の resume() はいつまでも返ってこない）
    return new Promise(function (res) {
      var done = false;
      function fin() { if (done) return; done = true; onState(); res(isReady()); }
      if (p && p.then) p.then(fin, fin);
      setTimeout(fin, inGesture ? 1000 : 300);
    });
  }
  function onDown() {
    inputAt = clock();
    // 止まったまま何度もタップされたとき、前のタップの音は捨てる（戻った瞬間に鳴るのは、最後のタップの音だけ）
    dropPrimed(250);
    // いちど解除したあとなら、指が触れた時点で起こせる（離すのを待たない）
    if (rt && everRan && rt.ctx.state !== 'running' && rt.ctx.state !== 'closed') nudge(rt);
  }
  function onGesture() {
    inputAt = gestureAt = clock();
    if (!rt || rt.ctx.state !== 'running') { unlock(); return; }
    if (stalled(rt)) recover();
    if (htmlAudio && htmlAudio.paused) playbackSession();
  }
  function onHide() {
    hiding = true;
    clearHeal();
    if (htmlAudio) { try { htmlAudio.pause(); } catch (e) {} }
    if (!rt) return;
    try { if (rt.ctx.state === 'running') { var p = rt.ctx.suspend(); if (p && p.catch) p.catch(noop); } } catch (e) {}
  }
  function onShow() {
    hiding = false;
    if (!rt) return;
    seenT = -1; stalledNow = false;
    openMuffle(rt, 0.05);     // もどってきたときは開いた状態から（止まった時計の少し先に予約される。動きだしたらすぐ開く）
    try { if (rt.ctx.state !== 'running' && rt.ctx.state !== 'closed') { var p = rt.ctx.resume(); if (p && p.then) p.then(onState, noop); } } catch (e) {}
    if (everRan) heal();
    playbackSession();
  }
  function onVis() { if (DOC.hidden) onHide(); else onShow(); }
  if (DOC && DOC.addEventListener) {
    ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (t) { DOC.addEventListener(t, onGesture, { capture: true, passive: true }); });
    ['touchstart', 'pointerdown', 'mousedown'].forEach(function (t) { DOC.addEventListener(t, onDown, { capture: true, passive: true }); });
    DOC.addEventListener('visibilitychange', onVis);
    W.addEventListener('pageshow', function () { if (!DOC.hidden) onShow(); });
    W.addEventListener('pagehide', onHide);
    try {
      var AS = NAV && NAV.audioSession;
      if (AS) {
        AS.type = 'playback';
        // 割り込み（電話・Siri）が終わって音の出口が戻ったら、こちらからも起こす
        if (AS.addEventListener) AS.addEventListener('statechange', function () { if (AS.state === 'active') tryResume(); });
      }
    } catch (e) {}
  }

  // ====================================================================
  // 全体の操作
  // ====================================================================
  function setVolume(v) {
    if (!v) return;
    if (typeof v.sfx === 'number') vol.sfx = clamp(v.sfx, 0, 1);
    if (typeof v.bgm === 'number') vol.bgm = clamp(v.bgm, 0, 1);
    if (!rt) return;
    rt.sfx.set(vol.sfx * vol.sfx, 0.05);
    rt.bgm.set(vol.bgm * vol.bgm, 0.05);
  }
  function mute(on) {
    muted = on !== false;
    if (rt) rt.masterLine.go(rt.soon(), 0.03, muted ? 0 : 1);
  }
  function duck(amount, timeSec) {
    var e = cur || rt;
    if (!e) return;
    var a = clamp(num(amount, 0.6), 0, 1), sec = Math.max(0.05, num(timeSec, 0.4));
    var t = Math.max(e.soon(), e.base != null ? e.base : 0);
    e.duckLine.go(t, 0.015, 1 - a, sec * 0.3, 1 - a, sec * 0.7, 1);      // すばやく下げて、少し保って、ゆっくり戻す
  }
  // 音をこもらせる。amount 0〜1（1 で 700Hz、0.5 で約 3.7kHz まで閉じる。0 は「開く」）。
  //   o = { attack:0.04（閉じるまで）, hold:0.4（閉じている時間。Infinity なら unmuffle まで）, release:0.25（開くまで）, bus:'all'|'bgm'|'sfx' }
  // 時刻は ctx の時計で予約する（タイマーなし）。画面が隠れて時計が止まれば、こもりも止まる
  function muffle(amount, o) {
    var e = cur || rt;
    if (!e || !e.mf) return;
    if (amount && typeof amount === 'object') { o = amount; amount = o.amount; }
    o = o || EMPTY;
    var a = clamp(num(amount, 1), 0, 1), m = o.bus === 'bgm' ? e.mf.bgm : o.bus === 'sfx' ? e.mf.sfx : e.mf.all;
    var t = Math.max(e.soon(), e.base != null ? e.base : 0), at = Math.max(0.005, num(o.attack, 0.04));
    try {
      if (!(a > 0)) { m.open(t, at); return; }
      // 鳴らせないとき（解除前・中断中・running なのに時刻が止まっている）は、ほかの音と同じく捨てる。
      // 止まった時計に予約すると、動きだした瞬間（ずっとあと）にこもる
      if (!e.offline && (e.ctx.state !== 'running' || stalled(e))) return;
      var hd = o.hold === Infinity ? Infinity : Math.max(0.001, num(o.hold, 0.4));
      m.close(t, e.mfOpen * Math.pow(MF_LOW / e.mfOpen, a), at, hd, Math.max(0.005, num(o.release, 0.25)));
    } catch (err) { warn('muffle', err); }
  }
  // sec 秒で開く。bus を省くと 3 つの口（all / bgm / sfx）を全部開く。unmuffle('bgm') のように口の名前だけでもよい
  function unmuffle(sec, bus) {
    var e = cur || rt;
    if (!e || !e.mf) return;
    if (typeof sec === 'string') { bus = sec; sec = undefined; }
    var t = Math.max(e.soon(), e.base != null ? e.base : 0), s = Math.max(0.005, num(sec, 0.12)), k;
    try {
      if (bus === 'all' || bus === 'bgm' || bus === 'sfx') e.mf[bus].open(t, s);
      else for (k in e.mf) e.mf[k].open(t, s);
    } catch (err) { warn('unmuffle', err); }
  }
  // 中断（一時停止・画面が隠れた）のあとは、開いた状態にもどす
  function openMuffle(e, sec) {
    if (!e || !e.mf) return;
    var t = e.soon(), s = Math.max(0.005, num(sec, 0.05)), k;
    try { for (k in e.mf) e.mf[k].open(t, s); } catch (err) { warn('muffle', err); }
  }
  function stopAll(fadeSec) {
    var e = cur || rt;
    if (!e) return;
    var vs = e.voices.slice(), t = e.now(), f = Math.max(0.005, num(fadeSec, 0.05));
    for (var i = 0; i < vs.length; i++) if (vs[i].prio < 1) e.kill(vs[i], t, f);
  }
  function setFx(o) {
    if (!o) return;
    if (o.reverb) FX.reverb = copy(FX.reverb, o.reverb);
    if (o.echo) FX.echo = copy(FX.echo, o.echo);
    var e = cur || rt, f;
    if (!e) return;
    try {
      if (o.reverb && (f = e.fx.rev)) { if (o.reverb.time) f.conv.buffer = impulse(e.ctx, FX.reverb.time); f.ret.gain.value = FX.reverb.level; }
      if (o.echo && (f = e.fx.echo)) { f.delay.delayTime.value = FX.echo.time; f.fb.gain.value = clamp(FX.echo.feedback, 0, 0.9); f.lp.frequency.value = FX.echo.tone; }
    } catch (err) { warn('setFx', err); }
  }
  function setMaxVoices(sfx, bgm) {
    if (sfx > 0) limits.sfx = Math.round(sfx);
    if (bgm > 0) limits.bgm = Math.round(bgm);
  }
  function onReady(cb) { if (isReady()) cb(); else readyCbs.push(cb); }
  function stats() {
    var e = rt, s = e ? e.stat : EMPTY, active = 0, now = e ? e.now() : 0, i, v;
    if (e) for (i = 0; i < e.voices.length; i++) { v = e.voices[i]; if (sounding(v, now)) active++; }
    return {
      state: e ? e.ctx.state : 'none', sampleRate: e ? e.ctx.sampleRate : 0,
      // latency = ブラウザが申告する出力の遅れ。これに LEAD（3ms）とコンプレッサの先読み（6ms）が足される
      latency: e ? num(e.ctx.baseLatency, 0) + num(e.ctx.outputLatency, 0) : 0,
      // active = いま鳴っている声。voices は予約ずみ・止めている最中（12ms）・片づけ待ちも含む
      voices: e ? e.voices.length : 0, active: active, peak: s.peak || 0, nodes: s.nodes || 0,
      maxSfx: s.maxSfx || 0, maxBgm: s.maxBgm || 0,          // 同時に鳴った声の最大（効果音／BGM）
      made: s.made || 0, freed: s.freed || 0, stolen: s.stolen || 0, merged: s.merged || 0,
      dropped: (s.dropped || 0), ignored: droppedBeforeReady, seqs: liveSeqs.length,
      // muffle = いまの閉じぐあい（0 = 開いている 〜 1 = 700Hz）
      muffle: { all: e && e.mf ? e.mf.all.amount(now) : 0, bgm: e && e.mf ? e.mf.bgm.amount(now) : 0, sfx: e && e.mf ? e.mf.sfx.amount(now) : 0 },
      // primed = 解除待ちで予約した声の数、purged = そのうち解除されずに捨てた数、stalls = 時刻が止まっていた回数、
      // kicks = suspend → resume でやり直した回数、rebuilds = コンテキストを作り直した回数
      primed: counts.primed, purged: counts.purged, stalls: counts.stalls, kicks: counts.kicks, rebuilds: counts.rebuilds
    };
  }

  // fn の中の KG.Audio.* を、同じ合成コードのままオフラインで描画する
  function render(opts, fn) {
    if (typeof opts === 'number') opts = { dur: opts };
    opts = opts || EMPTY;
    var OAC = W.OfflineAudioContext || W.webkitOfflineAudioContext;
    if (!OAC) return Promise.reject(new Error('OfflineAudioContext がありません'));
    var sr = opts.sampleRate || 44100, dur = Math.max(0.01, num(opts.dur, 1));
    var skip = Math.round(PREROLL * sr), len = Math.ceil(dur * sr), nch = opts.channels || 2;
    var ctx = new OAC(nch, skip + len, sr);
    var eng = new Engine(ctx, true, dur, !!opts.dry, opts.muffle === false), prev = cur, failed = null;
    var step = opts.step > 0 && ctx.suspend ? Math.max(256 / sr, opts.step) : 0, jsMs = 0;
    if (opts.maxVoices) eng.max = { sfx: opts.maxVoices, bgm: opts.maxVoices };
    eng.step = step;
    // fn（最初）と onStep（step 秒ごと）を、描画先をこのエンジンに向けて呼ぶ
    function run(f, a) {
      var t0 = clock(), pc = cur;
      cur = eng;
      try {
        if (f) f(a);
        for (var i = 0; i < eng.seqs.length; i++) eng.seqs[i]._tick();
      } finally { cur = pc; jsMs += clock() - t0; }
    }
    try { run(fn, api); } catch (err) { return Promise.reject(err); }
    function report() { if (opts.stats) { for (var k in eng.stat) opts.stats[k] = eng.stat[k]; opts.stats.voices = eng.voices.length; opts.stats.jsMs = jsMs; } }
    report();
    return new Promise(function (res, rej) {
      ctx.oncomplete = function (ev) {
        if (failed) { rej(failed); return; }
        // 助走ぶんを切り落として返す
        var out = ctx.createBuffer(nch, len, sr);
        for (var ch = 0; ch < nch; ch++) out.getChannelData(ch).set(ev.renderedBuffer.getChannelData(ch).subarray(skip, skip + len));
        // 鳴り終わった声の片づけ（ended）が届くのを少し待ってから数える
        if (step) setTimeout(function () { report(); res(out); }, 30); else { report(); res(out); }
      };
      // step つき：step 秒ごとに描画を止めて、シーケンサと onStep を進める。
      // 実機と同じように「その場で予約 → 鳴り終わったら片づけ」になるので、長い描画でもノードがたまらない
      var k = 0;
      (function arm() {
        var t = PREROLL + (++k) * step;
        if (!step || t >= PREROLL + dur - 64 / sr) return;
        ctx.suspend(t).then(function () {
          try { run(opts.onStep, ctx.currentTime - PREROLL); } catch (err) { failed = failed || err; }
          arm();
          ctx.resume();
        }, arm);       // その時刻では止められなかった → 次の区切りで
      })();
      try { var p = ctx.startRendering(); if (p && p.catch) p.catch(rej); } catch (err) { rej(err); }
    });
  }

  // 描画結果を数字にする（音づくりの確認・テスト用）。時刻は秒、rise / fall は ms、env は 10ms ごとの実効値
  //   start / end … 音が出はじめる／消える時刻（|x| > 0.002）
  //   rise … 出はじめから最大の 9 割に届くまで   fall … いちばん大きい 10ms から −20dB を下回るまで
  function measure(buf) {
    var sr = buf.sampleRate, n = buf.length, L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
    var pk = 0, sq = 0, dc = 0, first = -1, last = -1, bad = 0, i, j, a, s;
    for (i = 0; i < n; i++) {
      a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (a !== a) { bad++; continue; }
      if (a > pk) pk = a;
      sq += (L[i] * L[i] + R[i] * R[i]) / 2; dc += (L[i] + R[i]) / 2;
      if (a > 0.002) { last = i; if (first < 0) first = i; }
    }
    var win = Math.max(1, Math.floor(sr * 0.01)), env = [], mx = 0, mxI = 0, rise = -1, fall = -1;
    for (i = 0; i + win <= n; i += win) {
      s = 0;
      for (j = i; j < i + win; j++) s += (L[j] * L[j] + R[j] * R[j]) / 2;
      s = Math.sqrt(s / win);
      if (s > mx) { mx = s; mxI = env.length; }
      env.push(s);
    }
    if (first >= 0) for (i = first; i < n; i++) if (Math.max(Math.abs(L[i]), Math.abs(R[i])) >= 0.9 * pk) { rise = (i - first) / sr * 1000; break; }
    for (i = env.length - 1; i >= mxI; i--) if (env[i] > mx * 0.1) { fall = (i + 1 - mxI) * 10; break; }
    return { peak: pk, rms: Math.sqrt(sq / (n || 1)), dc: dc / (n || 1), start: first < 0 ? -1 : first / sr, end: (last + 1) / sr, rise: rise, fall: fall, env: env, nan: bad, dur: n / sr };
  }

  // ---- 組み込みの波形 ---------------------------------------------------
  wave('soft', [1, 0.42, 0.18, 0.08, 0.04, 0.02]);                                 // サインより少しだけ明るい
  wave('organ', [1, 0.85, 0.55, 0.5, 0, 0.3, 0, 0.22]);
  wave('bright', series(24, function (k) { return 1 / Math.pow(k, 0.7); }));        // ノコギリより高い倍音が強い
  wave('hollow', series(15, function (k) { return k % 2 ? 1 / Math.pow(k, 1.5) : 0; }));   // 三角と矩形のあいだ（クラリネット風）
  wave('glass', [1, 0, 0, 0.5, 0, 0, 0.28, 0, 0, 0, 0.16]);
  wave('pulse25', pulse(0.25, 40));
  wave('pulse12', pulse(0.125, 40));

  var api = {
    unlock: unlock, onReady: onReady, now: function () { var e = cur || rt; return e ? e.now() : 0; },
    tone: tone, noise: noise, note: note, chord: chord, arp: arp, run: run, phrase: phrase, after: after, ui: ui,
    hit: hit, key: key, miss: miss, reset: rebuild,
    kick: drum('kick'), snare: drum('snare'), hat: drum('hat'), clap: drum('clap'), tom: drum('tom'), crash: drum('crash'),
    seq: seq, pauseAll: pauseAll, resumeAll: resumeAll,
    setVolume: setVolume, mute: mute, duck: duck, muffle: muffle, unmuffle: unmuffle, stopAll: stopAll, setFx: setFx, setMaxVoices: setMaxVoices,
    midi: midi, freq: freq, degree: degree, ladder: ladder, chordNotes: chordNotes,
    SCALES: SCALES, PRESETS: PRESETS, preset: preset, wave: wave,
    render: render, measure: measure, stats: stats,
    _engine: function () { return rt; }     // テスト用（ゲームからは使わない）
  };
  Object.defineProperty(api, 'ready', { enumerable: true, get: isReady });
  Object.defineProperty(api, 'state', { enumerable: true, get: function () { return rt ? rt.ctx.state : 'none'; } });
  Object.defineProperty(api, 'muted', { enumerable: true, get: function () { return muted; } });
  KG.Audio = api;
})();
