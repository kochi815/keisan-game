#!/usr/bin/env node
'use strict';
/*
 * shared/audio.js（KG.Audio）の検査。ヘッドレス Chromium で dev/audio-demo.html を開いて確かめる。
 *
 *   node tools/check-audio.js [--port 0] [--verbose] [--shots <dir>] [--wav <dir>] [--only 3,5]
 *     --port    … 待ち受けるポート。省略・0 なら空いているポートを使う（ほかの検査と同時に走らせてもぶつからない）
 *     --verbose … すべてのサンプルの音量の形（100ms ごとの実効値）を表示
 *     --shots   … デモ画面の各タブのスクリーンショットを <dir> に保存
 *     --wav     … デモの全サンプルをオフライン描画した音を <dir> に WAV で保存（ブラウザなしで聞いて確かめる用。[3] を実行したとき）
 *     --only    … 指定した番号の検査だけ実行
 *   終了コード：1 つでも NG があれば 1
 *   全部で 4 分半ほどかかる。tools/playtest/slot.sh で包むとき（1 回 4 分まで）は 2 回に分ける：--only 1,2,3,9（約 2 分半）と --only 4,5,6,7,8（約 2 分半）
 *   [10]（2本のゲームの効果音）は、--only に 3 があれば いっしょに走る。それだけ見るときは --only 10（約 1 分）
 *
 * 検査すること
 *   [1] タップ前：AudioContext が動いておらず、どの呼び出しも例外を投げず、声を 1 つも作らない
 *   [2] タップ後：running になる。タップ前に頼んだ音があとからまとめて鳴らない。自動解除・中断からの復帰。
 *       最初のタップの音がそのタップで鳴る（解除を見こした予約）。時刻が止まったときの扱い、作り直し
 *   [3] 各サンプル音をオフライン描画して、無音でない・割れていない・長さ・直流・立ち上がり／減り方を数字で確認。
 *       「手応え」の条件（立ち上がり 5ms 以内／頭の 60ms に 150〜400Hz と 1.5kHz 以上の両方／0.12〜0.4 秒で −20dB）
 *   [4] 100 音を同時に鳴らしても出力のピークが 1.0 未満（まとめ・発音数の上限・リミッタのそれぞれ）／
 *       予約ずみの声が少し先で鳴り始めて上限いっぱいになるときも、同時の声は 28 を超えない
 *   [5] シーケンサ：10 秒回して抜け・二重がない。テンポ変更、パターン切替、一時停止、処理落ち、画面非表示、止めてすぐ再開、トラックのフェード
 *   [6] 1000 回鳴らしたあとにノードが残らない（エンジンの集計と、ブラウザ側の実ノード数の両方）
 *   [7] そのほか：音名・音階、音量変更がなめらか、duck、途中で止める、変な引数で落ちない、鳴らすまでの遅れ
 *   [8] 実戦の負荷：BGM ＋ 毎秒 1〜3 問の正解（1 問 5〜10 音）を 60 秒。同時発音・ノード数・片づけ・描画にかかる時間
 *   [9] こもらせる口（muffle / unmuffle）：開いているときは口が無いのと同じ出力／こもっている間は 2kHz 以上が大きく下がる／
 *       hold のあと元にもどる／割れない／途中で呼び直しても段差が出ない／bus の指定／一時停止・画面復帰・reset のあとは開いている／
 *       こもっている間にパンつきの声が出入りしても（バスがモノラル ⇔ ステレオと切りかわっても）段差が出ない／時刻が止まっている間の muffle は捨てる。
 *       ドラムの高さ：{ drum:'tom', freq… } と、音名で書いたドラムのトラック・フレーズ
 *   [10] 2本のゲームの効果音（zuba/sfx.js・sfx-bgm.js、nobori/sfx.js。あとから足した音・変えた音）：
 *       割れない・無音でない・iPad の内蔵スピーカー（300Hz より下がほとんど出ない）でも聞こえる大きさ／鐘が高すぎない・曲の音階の中／
 *       合図が同じ瞬間に重なっても、順番に鳴って、声の上限で大事な音が切られない／2しゅうめ の曲（前奏2種 × 8つの設定）の大きさ
 *   [11] 仕上げで足した音（はた・来るぞ・大技・必殺技・群れ・つばぜり合い・国の決まり・つついた声・なおし・ヒント／ずり落ちる・よける・連続・残り5秒・ラストジャンプ・メダル）：
 *       割れない・聞こえる大きさ・長すぎない／3.1kHz より上の高さのある音が無い・曲の音階の中（8つの国 × 流星・総大将、7つの道 × 6つの空）／
 *       低くて大きい音が続かない・にごらない（小2がこわがらない）／正解の一撃が、仕上げの前の版（77df9a0）と同じ大きさ・同じ速さ／
 *       足した音が 正解の一撃をかくさない・つぎの幕の合図は一撃の余韻のあと／実走で見つかった重なり（からっぽ＋そうくずれ → 流星 など）で声の上限に当たらない／
 *       必殺技が ふだんの一撃より はっきり大きい・直前が しずか／「さいごの しょうぶ」の曲と のこり1本の鼓動が こわくない・しずまない・拍にのる／倍率の合図と大ジャンプが つづくほど高く上がる
 *       （[11] だけで 約 2 分）
 *
 * 耳では確かめていない（ヘッドレスなので）。「気持ちいいか」はここでは分からない。分かるのは形と大きさだけ。
 * iPad の Safari（WebKit）でも動かしていない。[2] の iOS 向けの動きは、Chromium の上で状態を差し替えたまねで確かめている。
 */

const path = require('path');
const fs = require('fs');
const http = require('http');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
function arg(name, def) { const i = argv.indexOf('--' + name); return i < 0 ? def : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); }
const PORT = Number(arg('port', process.env.PORT || 0)) || 0;
const VERBOSE = !!arg('verbose', false);
const SHOTS = arg('shots', null);
const WAV = arg('wav', null);
const ONLY = arg('only', null) ? String(arg('only')).split(',').map(Number) : null;
let BASE = '', DEMO = '';          // サーバを立ててから決まる（ポート 0 = 空きポート）
function setBase(port) { BASE = 'http://127.0.0.1:' + port; DEMO = BASE + '/dev/audio-demo.html'; }

// ---- 結果の記録 ------------------------------------------------------
let nOk = 0, nNg = 0;
const failed = [];
function check(name, cond, detail) {
  if (cond) nOk++; else { nNg++; failed.push(name + (detail ? '  … ' + detail : '')); }
  console.log((cond ? '  ok  ' : '  NG  ') + name + (detail ? '   (' + detail + ')' : ''));
}
function section(n, title) { console.log('\n[' + n + '] ' + title); }
const f3 = (v) => (typeof v === 'number' ? v.toFixed(3) : String(v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 静的サーバ（tools/serve.js があれば使う。無ければ最小限のものを自前で）-------------
async function startServer() {
  try {
    const s = require('./serve.js');
    if (s && typeof s.start === 'function') { const srv = await s.start({ port: PORT, root: ROOT }); setBase(srv.port); return { close: () => srv.close() }; }
  } catch (e) { /* 下の自前サーバへ */ }
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
  const srv = http.createServer((req, res) => {
    const p = path.normalize(decodeURIComponent(req.url.split('?')[0]));
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || p.includes('/.')) { res.writeHead(403); res.end(); return; }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(data);
    });
  });
  await new Promise((res, rej) => { srv.once('error', rej); srv.listen(PORT, '127.0.0.1', res); });
  setBase(srv.address().port);
  return { close: () => new Promise((r) => srv.close(r)) };
}

// ---- ページの中に置く道具（実機コンテキストの出力を録る・数える）-------------------------
function inpage() {
  var T = (window.__T = { warns: [], rec: null, mod: null });
  var cw = console.warn;
  console.warn = function () { try { T.warns.push([].slice.call(arguments).join(' ')); } catch (e) {} return cw.apply(console, arguments); };

  // 出力（ミュートの手前ではなく最終段）を AudioWorklet で録る。メインスレッドが止まっても取りこぼさない
  T.capStart = async function () {
    var e = KG.Audio._engine(), c = e.ctx;
    if (T.mod !== c) {
      var code = "class Cap extends AudioWorkletProcessor{process(inputs){var i=inputs[0],n=128,a=new Float32Array(n);" +
        "if(i&&i[0]){var l=i[0],r=i[1]||i[0];for(var k=0;k<l.length;k++)a[k]=Math.abs(l[k])>Math.abs(r[k])?l[k]:r[k];}" +
        "this.port.postMessage(a,[a.buffer]);return true;}}registerProcessor('kg-cap',Cap);";
      await c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' })));
      T.mod = c;
    }
    var n = new AudioWorkletNode(c, 'kg-cap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit' });
    var r = (T.rec = { n: n, chunks: [], sr: c.sampleRate });
    n.port.onmessage = function (ev) { r.chunks.push(ev.data); };
    e.master.connect(n);
    n.connect(c.destination);     // 出力は無音。つないでおかないと処理されない
    await new Promise(function (res) { setTimeout(res, 60); });
  };
  T.capStop = async function () {
    await new Promise(function (res) { setTimeout(res, 60); });
    var r = T.rec, e = KG.Audio._engine(), len = 0, i, o = 0;
    try { e.master.disconnect(r.n); r.n.disconnect(); } catch (err) {}
    for (i = 0; i < r.chunks.length; i++) len += r.chunks[i].length;
    var d = new Float32Array(len);
    for (i = 0; i < r.chunks.length; i++) { d.set(r.chunks[i], o); o += r.chunks[i].length; }
    T.last = { sr: r.sr, d: d };
    T.rec = null;
    return { sr: r.sr, sec: len / r.sr };
  };
  // 録った音の a〜b 秒の最大値と実効値
  T.level = function (a, b) {
    var d = T.last.d, sr = T.last.sr, i0 = Math.max(0, Math.floor(a * sr)), i1 = Math.min(d.length, Math.floor(b * sr)), pk = 0, sq = 0, i;
    for (i = i0; i < i1; i++) { var x = Math.abs(d[i]); if (x > pk) pk = x; sq += x * x; }
    return { peak: pk, rms: Math.sqrt(sq / Math.max(1, i1 - i0)) };
  };
  // となりあうサンプルの差の最大（段差＝プチノイズの検出）
  T.maxStep = function (a, b) {
    var d = T.last.d, sr = T.last.sr, i0 = Math.max(1, Math.floor(a * sr)), i1 = Math.min(d.length, Math.floor(b * sr)), mx = 0, i;
    for (i = i0; i < i1; i++) { var x = Math.abs(d[i] - d[i - 1]); if (x > mx) mx = x; }
    return mx;
  };
  // 音の出はじめ（しきい値を下から上へ越えた時刻）。直前 quiet 秒が静かなものだけ数える
  T.onsets = function (d, sr, th, quiet) {
    var out = [], q = Math.floor(sr * quiet), below = q, i, j;
    for (i = 0; i < d.length; i++) {
      var x = Math.abs(d[i]);
      if (x >= th) {
        if (below >= q) { var pk = 0; for (j = i; j < Math.min(d.length, i + Math.floor(sr * 0.03)); j++) pk = Math.max(pk, Math.abs(d[j])); out.push({ t: i / sr, peak: pk }); }
        below = 0;
      } else if (x < th * 0.5) below++;
    }
    return out;
  };
  T.bufOnsets = function (buf, th, quiet) { return T.onsets(buf.getChannelData(0), buf.sampleRate, th, quiet); };
  // いままでに録れた長さ（秒）。stop() のフェードにかかった音を数えないための目印にする
  T.capNow = function () { return T.rec.chunks.length * 128 / T.rec.sr; };
  // d の a〜b 秒のパワーを帯域ごとの割合にする。窓は「頭はそのまま、後ろ半分だけ閉じる」形（頭のトランジェントを薄めない）
  T.bands = function (d, sr, a, b, list) {
    var i0 = Math.max(0, Math.floor(a * sr)), i1 = Math.min(d.length, Math.floor(b * sr)), n = 1, i, j, k;
    while (n < i1 - i0) n <<= 1;
    var re = new Float64Array(n), im = new Float64Array(n);
    for (i = i0; i < i1; i++) { var x = (i - i0) / Math.max(1, i1 - i0 - 1); re[i - i0] = d[i] * (x < 0.5 ? 1 : 0.5 + 0.5 * Math.cos(2 * Math.PI * (x - 0.5))); }
    for (i = 1, j = 0; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; } }
    for (var len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (i = 0; i < n; i += len) {
        var cr = 1, ci = 0;
        for (k = 0; k < len / 2; k++) {
          var p = i + k, q = p + len / 2, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
          re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
          var c2 = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = c2;
        }
      }
    }
    var out = list.map(function () { return 0; }), tot = 0, best = 0, bestF = 0;
    for (k = 1; k < n / 2; k++) {
      var f = k * sr / n, pw = re[k] * re[k] + im[k] * im[k];
      tot += pw;
      if (pw > best && f >= 400 && f <= 4500) { best = pw; bestF = f; }
      for (j = 0; j < list.length; j++) if (f >= list[j][0] && f < list[j][1]) out[j] += pw;
    }
    // pow = 帯域ごとのパワー（割合にする前の値。同じ長さの区間どうしならそのまま比べられる）
    return { frac: out.map(function (v) { return v / (tot || 1); }), top: bestF, pow: out, total: tot };
  };
  // 2 つの音（Float32Array）の a〜b 秒の差：sig = もとの実効値、diff = 差の実効値、max = 差の最大
  T.diff = function (x, y, sr, a, b) {
    var i0 = Math.max(0, Math.floor(a * sr)), i1 = Math.min(x.length, y.length, Math.floor(b * sr)), sx = 0, sd = 0, mx = 0, i;
    for (i = i0; i < i1; i++) { var d = x[i] - y[i]; sx += x[i] * x[i]; sd += d * d; if (Math.abs(d) > mx) mx = Math.abs(d); }
    return { sig: Math.sqrt(sx / Math.max(1, i1 - i0)), diff: Math.sqrt(sd / Math.max(1, i1 - i0)), max: mx };
  };
  T.dB = function (ratio) { return ratio > 0 ? 10 * Math.log10(ratio) : -200; };      // パワーの比 → dB
  // 「手応え」の数字：rise = 出はじめから最大の 9 割まで(ms)、low / high = 頭 60ms の 150〜400Hz / 1.5kHz 以上の割合、
  //                   t20 = 5ms ごとの実効値が最大の 1/10（−20dB）を最後に上回る時刻(ms)
  T.feel = function (buf, from) {
    var d = buf.getChannelData(0), sr = buf.sampleRate, i, j, pk = 0, first = -1, s0 = Math.floor((from || 0) * sr);
    for (i = s0; i < d.length; i++) { var a = Math.abs(d[i]); if (a > pk) pk = a; if (first < 0 && a > 0.002) first = i; }
    var rise = -1;
    for (i = first; i < d.length; i++) if (Math.abs(d[i]) >= 0.9 * pk) { rise = (i - first) / sr * 1000; break; }
    var w = Math.round(sr * 0.005), env = [], mx = 0, mxI = 0;
    for (i = first; i + w <= d.length; i += w) { var q = 0; for (j = i; j < i + w; j++) q += d[j] * d[j]; q = Math.sqrt(q / w); if (q > mx) { mx = q; mxI = env.length; } env.push(q); }
    var t20 = -1;
    for (i = env.length - 1; i >= mxI; i--) if (env[i] > mx * 0.1) { t20 = (i + 1) * 5; break; }
    var b = T.bands(d, sr, first / sr, first / sr + 0.06, [[150, 400], [1500, 24000], [0, 150]]);
    return { peak: T.r(pk), onset: T.r(first / sr), rise: Math.round(rise * 10) / 10, t20: t20, low: T.r(b.frac[0]), high: T.r(b.frac[1]), sub: T.r(b.frac[2]) };
  };
  T.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  // 0〜1 の実数を 3 けたに
  T.r = function (v) { return Math.round(v * 1000) / 1000; };
}

// タップ前の検査。ページの load 後に、ユーザー操作なしで走る。結果は window.__pre に置く
function prePhase() {
  window.addEventListener('load', function () {
    setTimeout(async function () {
      const A = KG.Audio, out = { errors: [] };
      out.state0 = A.state; out.ready0 = A.ready; out.now0 = A.now();
      const tryIt = (name, fn) => { try { fn(); } catch (e) { out.errors.push(name + ': ' + e.message); } };
      tryIt('tone', () => A.tone({ freq: 440 }));
      tryIt('noise', () => A.noise({ release: 0.2 }));
      tryIt('note', () => A.note('C4', 'bell'));
      tryIt('chord', () => A.chord(['C4', 'E4', 'G4'], 'pad').stop());
      tryIt('arp', () => A.arp(['C4', 'E4'], 0.1));
      ['kick', 'snare', 'hat', 'clap', 'tom', 'crash'].forEach((d) => tryIt(d, () => A[d]()));
      tryIt('ui', () => A.ui('tap'));
      tryIt('after', () => A.after(0.1, () => A.tone({ freq: 300 })));
      tryIt('duck', () => A.duck(0.5, 0.3));
      tryIt('setVolume', () => A.setVolume({ sfx: 1, bgm: 1 }));
      tryIt('mute', () => { A.mute(true); A.mute(false); });
      tryIt('stopAll', () => A.stopAll());
      tryIt('pauseAll', () => { A.pauseAll(); A.resumeAll(); });
      tryIt('voice.stop', () => A.tone({ freq: 200, dur: 5 }).stop(0.1));
      window.SAMPLES.forEach((s) => { if (s.tab !== 'bgmr') tryIt('sample ' + s.id, s.play); });
      out.silent = A.tone({ freq: 440 }).silent === true;
      out.state1 = A.state; out.made1 = A.stats().made; out.ignored1 = A.stats().ignored;
      // 解除前に start した BGM は「待ち」になる（[2] で、解除と同時に鳴り始めることを確かめる）
      window.__bgm = A.seq({ bpm: 120, tracks: { k: { inst: 'kick', pat: 'x...' } } });
      tryIt('seq.start', () => window.__bgm.start());
      out.seqWaiting = window.__bgm.waiting === true && window.__bgm.playing === false;
      out.activeBefore = navigator.userActivation ? navigator.userActivation.hasBeenActive : null;
      // ユーザー操作なしの unlock()：解除はできないが、Promise は返ってくる
      const t0 = performance.now();
      out.unlockResult = await A.unlock();
      out.unlockMs = Math.round(performance.now() - t0);
      out.state2 = A.state; out.ready2 = A.ready;
      tryIt('tone (suspended)', () => A.tone({ freq: 440 }));
      window.SAMPLES.forEach((s) => { if (s.tab !== 'bgmr') tryIt('sample(suspended) ' + s.id, s.play); });
      out.made2 = A.stats().made; out.voices2 = A.stats().voices; out.ignored2 = A.stats().ignored;
      out.warns = window.__T.warns.slice();
      // 解除の瞬間を、ページの中で記録しておく
      document.addEventListener('touchend', () => { if (!window.__tapAt) window.__tapAt = performance.now(); }, true);
      A.onReady(() => { window.__readyAt = performance.now(); const s = A.stats(); window.__atReady = { made: s.made, voices: s.voices, state: A.state }; });
      window.__pre = out;
    }, 100);
  });
}

async function main() {
  const server = await startServer();
  const browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] });
  const pageErrors = [];
  async function newPage(url, extraInit) {
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: 1 });
    await ctx.addInitScript(inpage);
    if (extraInit) await ctx.addInitScript(extraInit);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)));
    page.on('console', (m) => { if (m.type() === 'error') pageErrors.push('console.error: ' + m.text()); });
    await page.goto(url || DEMO, { waitUntil: 'load' });
    if (!extraInit) await page.waitForFunction(() => window.KG && KG.Audio && window.SAMPLES);
    return page;
  }
  async function unlocked() {
    const page = await newPage();
    await page.touchscreen.tap(590, 410);
    await page.waitForFunction(() => KG.Audio.ready, null, { timeout: 5000 });
    await sleep(450);       // 最初の合図音と、コンプレッサへの切り替えが終わるのを待つ
    return page;
  }
  const run = (n) => !ONLY || ONLY.indexOf(n) >= 0;

  try {
    // ==================================================================
    if (run(1) || run(2)) {
      section(1, 'タップ前');
      // 注意：Playwright の page.evaluate は「ユーザー操作あり」として実行される。タップ前の検査をそこでやると
      // 解除できてしまうので、ページ自身のタイマーで走らせて、結果だけあとで読む
      const page = await newPage(DEMO, prePhase);
      await sleep(1500);
      const tTap = Date.now();
      await page.touchscreen.tap(590, 410);
      await sleep(700);
      const ms = Date.now() - tTap;
      const a = await page.evaluate(() => window.__pre);
      check('1.1 読み込んだだけでは AudioContext を作らない', a.state0 === 'none' && a.ready0 === false && a.now0 === 0, 'state=' + a.state0);
      check('1.2 解除前の呼び出しが例外を投げない（全プリミティブ＋全サンプル）', a.errors.length === 0, a.errors.slice(0, 3).join(' / ') || a.ignored1 + ' 回の呼び出しを黙って捨てた');
      check('1.3 解除前は声を 1 つも作らない', a.made1 === 0 && a.state1 === 'none' && a.silent, 'made=' + a.made1);
      check('1.4 操作なしの unlock() は false で返る（待たせない）', a.unlockResult === false && a.unlockMs < 800 && a.activeBefore === false, a.unlockMs + 'ms, state=' + a.state2);
      check('1.5 suspended のあいだも running ではなく、音は捨てる', a.state2 !== 'running' && !a.ready2 && a.made2 === 0 && a.voices2 === 0, 'state=' + a.state2 + ' made=' + a.made2 + ' 捨てた呼び出し=' + a.ignored2);
      check('1.6 解除前に start() した BGM は待ち状態', a.seqWaiting);
      check('1.7 警告なし', a.warns.filter((w) => w.indexOf('[KG.Audio]') >= 0).length === 0, a.warns.join(' | ').slice(0, 200));


      section(2, 'タップ後');
      const b = await page.evaluate(async () => {
        const A = KG.Audio, out = {};
        out.state = A.state; out.ready = A.ready;
        out.atReady = window.__atReady; out.tapToReady = window.__readyAt - window.__tapAt;
        const t1 = A.now();
        await window.__T.sleep(300);
        out.advance = A.now() - t1;
        out.stats = A.stats();
        out.bgmPlaying = window.__bgm.playing; out.bgmWaiting = window.__bgm.waiting;
        out.overlayGone = document.getElementById('start').classList.contains('gone');
        window.__bgm.stop(0.05);
        return out;
      });
      check('2.1 タップで running になる', b.state === 'running' && b.ready === true && b.atReady && b.atReady.state === 'running' && b.tapToReady >= 0 && b.tapToReady < 500, 'state=' + b.state + ', touchend から ' + (b.tapToReady || 0).toFixed(0) + 'ms');
      check('2.2 ctx の時刻が進む', b.advance > 0.2 && b.advance < 0.45, '300ms で ' + f3(b.advance) + 's');
      check('2.3 タップ前に頼んだ音（' + a.ignored2 + ' 回）が、あとからまとめて鳴らない', b.atReady && b.atReady.made <= 8, '解除の瞬間に作られていた声=' + (b.atReady && b.atReady.made) + '（このタップの合図音 4 声と、待っていた BGM の先読みぶんだけ）');
      check('2.4 待っていた BGM が解除と同時に始まる', b.bgmPlaying === true && b.bgmWaiting === false);
      check('2.5 デモの「タップしてスタート」が消える', b.overlayGone);

      // 中断（iOS の interrupted）のまね：状態を書き換えて、音を捨てること・次のタッチで resume を試みることを確かめる
      const c = await page.evaluate(async () => {
        const A = KG.Audio, ctx = A._engine().ctx, out = {};
        let fake = 'interrupted', resumes = 0;
        const realResume = ctx.resume.bind(ctx);
        Object.defineProperty(ctx, 'state', { configurable: true, get: () => fake });
        ctx.resume = () => { resumes++; fake = 'running'; return realResume(); };
        const made0 = A.stats().made;
        out.ready = A.ready;
        out.silent = A.tone({ freq: 440 }).silent === true;
        GAME.hit(0);
        out.made = A.stats().made - made0;
        document.dispatchEvent(new Event('touchend', { bubbles: true }));
        await window.__T.sleep(50);
        out.resumes = resumes; out.readyAfter = A.ready;
        delete ctx.state; delete ctx.resume;
        // resume() の Promise が返ってこない場合（iOS で操作の外から呼んだとき）でも unlock() は返る
        let fake2 = 'suspended';
        Object.defineProperty(ctx, 'state', { configurable: true, get: () => fake2 });
        ctx.resume = () => new Promise(() => {});
        const t0 = performance.now();
        out.hung = await A.unlock();
        out.hungMs = Math.round(performance.now() - t0);
        delete ctx.state; delete ctx.resume;
        return out;
      });
      check('2.6 interrupted のあいだは ready=false で、音を捨てる', c.ready === false && c.silent && c.made === 0, 'made=' + c.made);
      check('2.7 次のタッチで resume() を試みて復帰する', c.resumes >= 1 && c.readyAfter === true, 'resume 呼び出し=' + c.resumes);
      check('2.8 resume() が返ってこなくても unlock() は返る（操作の中では 1 秒まで待つ）', c.hung === false && c.hungMs < 1300, c.hungMs + 'ms');

      // 電話・Siri などで止まった（interrupted）のまね：タッチがなくても、少し間をおいて自分で resume を試す。1 回目が空振りでも 2 回目で戻る
      const heal = await page.evaluate(async () => {
        const A = KG.Audio, ctx = A._engine().ctx, out = {};
        let fake = 'interrupted', resumes = 0;
        Object.defineProperty(ctx, 'state', { configurable: true, get: () => fake });
        ctx.resume = () => { resumes++; if (resumes >= 2) fake = 'running'; return Promise.resolve(); };
        ctx.onstatechange(new Event('statechange'));
        out.r0 = resumes;
        await window.__T.sleep(500);
        out.r1 = resumes; out.ready1 = A.ready;
        await window.__T.sleep(800);
        out.r2 = resumes; out.ready2 = A.ready;
        delete ctx.state; delete ctx.resume;
        ctx.onstatechange(new Event('statechange'));
        return out;
      });
      check('2.11 止まったら、タッチがなくても 0.25 秒後・1 秒後に自分で resume を試す', heal.r0 === 0 && heal.r1 === 1 && heal.ready1 === false && heal.r2 === 2 && heal.ready2 === true, 'resume の回数 ' + [heal.r0, heal.r1, heal.r2].join(' → '));

      // 止まったまま（電話中など）何度もタップされた：予約は最後のタップの音だけ残す。戻った瞬間に前のタップの音までまとめて鳴らさない
      const tp = await page.evaluate(async () => {
        const A = KG.Audio, T = window.__T, e = A._engine(), ctx = e.ctx, out = {};
        const realResume = ctx.resume.bind(ctx);
        ctx.resume = () => Promise.resolve();            // 起こそうとしても起きない
        await ctx.suspend();
        const p0 = A.stats().primed, g0 = A.stats().purged, kept = [];
        for (let i = 0; i < 3; i++) {
          document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
          kept.push(A.tone({ freq: 500 + i * 100, dur: 0.05, dedupe: false }));
          await T.sleep(300);
        }
        out.state = A.state; out.primed = A.stats().primed - p0; out.purgedEarly = A.stats().purged - g0;
        out.alive = kept.map((v) => v.freed === false);
        delete ctx.resume;
        await realResume();
        await T.sleep(300);
        out.back = A.state; out.voices = A.stats().voices;
        return out;
      });
      check('2.11a 止まったまま 3 回タップ → 予約が残るのは最後のタップの音だけ', tp.state === 'suspended' && tp.primed === 3 && tp.purgedEarly === 2 && tp.alive.join() === 'false,false,true' && tp.back === 'running' && tp.voices === 0,
        '予約 ' + tp.primed + ' / 先に捨てた ' + tp.purgedEarly + ' / 残っている ' + tp.alive.join(','));

      // running と言いながら時刻が進まない（iOS の復帰直後にまれに起きる）。
      //   止まった時計に音をためない → 次のタッチで suspend → resume → それでも動かなければ作り直す（BGM は鳴りなおす）
      const fz = await page.evaluate(async () => {
        const A = KG.Audio, T = window.__T, ctx = A._engine().ctx, out = {};
        let sus = 0, res = 0;
        const touch = () => document.dispatchEvent(new Event('touchend', { bubbles: true }));
        const bgm = A.seq({ bpm: 120, tracks: { k: { inst: 'kick', pat: 'x...' } } }); bgm.log = [];
        bgm.start();
        await T.sleep(300);
        ctx.suspend = () => { sus++; return Promise.resolve(); };
        ctx.resume = () => { res++; return Promise.resolve(); };
        touch(); await T.sleep(400); touch(); await T.sleep(30);
        out.normal = [sus, res];                    // 時刻が進んでいるあいだは何もしない
        const frozenAt = ctx.currentTime;
        Object.defineProperty(ctx, 'currentTime', { configurable: true, get: () => frozenAt });
        const m0 = A.stats().made, n0 = bgm.log.length;
        A.tone({ freq: 500 });                      // 止まった直後。まだ止まったとは決めつけない
        await T.sleep(120);
        A.tone({ freq: 600 });
        out.madeEarly = A.stats().made - m0;
        await T.sleep(300);
        const late = [A.tone({ freq: 700 }), A.tone({ freq: 800 })];
        A.hit({ combo: 2 }); A.key(0);
        out.lateSilent = late.every((v) => v.silent === true);
        out.madeLate = A.stats().made - m0;
        out.stalls = A.stats().stalls;
        out.bgmQueued = bgm.log.length - n0;        // シーケンサも、先読みぶんより先へは進まない
        touch(); await T.sleep(60);
        out.kick1 = [sus, res, A.stats().kicks, A.stats().rebuilds];
        await T.sleep(1100);
        touch(); await T.sleep(400);                // まだ動かない → 作り直し
        const st = A.stats(), ctx2 = A._engine().ctx;
        out.rebuilt = { rebuilds: st.rebuilds, newCtx: ctx2 !== ctx, oldState: ctx.state, state: A.state, ready: A.ready };
        const t1 = A.now();
        await T.sleep(300);
        out.advance = A.now() - t1;
        out.sound = A.tone({ freq: 440 }).silent !== true;
        out.bgm = { playing: bgm.playing, onNew: bgm.eng === A._engine(), seqs: A.stats().seqs };
        const n1 = bgm.log.length;
        await T.sleep(600);
        out.bgm.more = bgm.log.length - n1;
        bgm.stop(0.05);
        return out;
      });
      check('2.11b 時刻が進んでいるあいだは何もしない', fz.normal.join() === '0,0', fz.normal.join('/'));
      check('2.11c 時刻が止まったら、0.25 秒を過ぎた音は予約しない（動いた瞬間にまとめて鳴らさない）', fz.madeEarly === 2 && fz.lateSilent && fz.madeLate === 2 && fz.stalls >= 1 && fz.bgmQueued <= 2,
        '止まって 0.12 秒までの声 ' + fz.madeEarly + ' / そのあと頼んだ 4 回の声 ' + (fz.madeLate - fz.madeEarly) + ' / BGM が止まった時計に予約したステップ ' + fz.bgmQueued);
      check('2.11d 次のタッチで suspend → resume をやり直す', fz.kick1.join() === '1,1,1,0', 'suspend/resume/やり直し/作り直し = ' + fz.kick1.join('/'));
      check('2.11e それでも動かなければ、次のタッチでコンテキストを作り直す', fz.rebuilt.rebuilds === 1 && fz.rebuilt.newCtx && fz.rebuilt.oldState === 'closed' && fz.rebuilt.ready && fz.advance > 0.2 && fz.sound,
        JSON.stringify(fz.rebuilt) + ' 時刻の進み ' + f3(fz.advance) + 's');
      check('2.11f 作り直したあと、鳴っていた BGM が新しいコンテキストで鳴りなおす', fz.bgm.playing && fz.bgm.onNew && fz.bgm.seqs === 1 && fz.bgm.more >= 3, JSON.stringify(fz.bgm));

      // reset()：手動の作り直し。効果音・BGM・音量の設定が引きつがれる
      const rs = await page.evaluate(async () => {
        const A = KG.Audio, T = window.__T, out = {};
        A.setVolume({ sfx: 0.5 });
        const old = A._engine().ctx;
        const bgm = A.seq({ bpm: 120, tracks: { k: { inst: 'kick', pat: 'x...' } } }); bgm.start();
        await T.sleep(200);
        A.reset();
        await T.sleep(400);
        out.newCtx = A._engine().ctx !== old; out.old = old.state; out.ready = A.ready; out.bgm = bgm.playing && bgm.eng === A._engine();
        bgm.stop(0.02);
        await T.sleep(500);
        await T.capStart();
        A.tone({ freq: 440, vol: 0.3, dur: 0.2, bus: 'sfx', dedupe: false });
        await T.sleep(400);
        await T.capStop();
        out.half = T.level(0.05, 0.2).peak;
        A.setVolume({ sfx: 1 });
        return out;
      });
      check('2.11g reset() で作り直しても、BGM は鳴りなおし、音量の設定は引きつがれる', rs.newCtx && rs.old === 'closed' && rs.ready && rs.bgm && Math.abs(rs.half - 0.109) < 0.02, 'sfx=0.5 のときの大きさ ' + f3(rs.half) + '（全開なら 0.435）');
      await page.context().close();

      // 古い iPadOS（audioSession なし）のまね：UA を iPad にすると、無音の <audio> を回す道を通る。
      // Chromium での動作確認であって、実機の消音スイッチに効くかどうかはここでは分からない
      const spyAudio = () => {
        window.__plays = [];
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () { window.__plays.push(this); return play.apply(this, arguments); };
      };
      const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 15_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1';
      const BARE = '<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh"><script src="/shared/audio.js"></script></body>';
      const old = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true, userAgent: IPAD_UA });
      await old.addInitScript(spyAudio);
      const po = await old.newPage();
      po.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)));
      await po.route('**/__bare.html', (r) => r.fulfill({ contentType: 'text/html', body: BARE }));
      await po.goto(BASE + '/__bare.html');
      await sleep(200);
      await po.touchscreen.tap(300, 300);
      await sleep(500);
      const lg = await po.evaluate(async () => {
        const el = window.__plays[0], out = { plays: window.__plays.length, ready: KG.Audio.ready };
        if (!el) return out;
        out.loop = el.loop; out.playing = !el.paused; out.dur = el.duration; out.blob = String(el.src).indexOf('blob:') === 0; out.err = el.error ? el.error.code : 0;
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        await new Promise((r) => setTimeout(r, 100));
        out.pausedWhenHidden = el.paused;
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
        await new Promise((r) => setTimeout(r, 200));
        out.playingAgain = !el.paused;
        return out;
      });
      check('2.12 audioSession が無い iPad では無音の <audio> をループ再生し、隠れたら止め、戻ったら再開する（Chromium でのまね）',
        lg.ready && lg.plays >= 1 && lg.loop && lg.playing && lg.blob && !lg.err && Math.abs(lg.dur - 0.25) < 0.02 && lg.pausedWhenHidden && lg.playingAgain, JSON.stringify(lg));
      await old.close();
      // audioSession がある場合：type を playback にして、<audio> は使わない
      const neo = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true, userAgent: IPAD_UA });
      await neo.addInitScript(spyAudio);
      await neo.addInitScript(() => { Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } }); });
      const pn = await neo.newPage();
      await pn.route('**/__bare.html', (r) => r.fulfill({ contentType: 'text/html', body: BARE }));
      await pn.goto(BASE + '/__bare.html');
      const t0 = await pn.evaluate(() => navigator.audioSession.type);
      await pn.touchscreen.tap(300, 300);
      await sleep(400);
      const ng = await pn.evaluate(() => ({ type: navigator.audioSession.type, plays: window.__plays.length, ready: KG.Audio.ready }));
      check("2.13 audioSession があれば type='playback' にする（読み込み時から）。<audio> は使わない", t0 === 'playback' && ng.type === 'playback' && ng.plays === 0 && ng.ready, JSON.stringify(ng));
      await neo.close();

      // unlock() を呼ばないページでも、最初のタッチで自動的に解除される
      const bare = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
      const p2 = await bare.newPage();
      await p2.route('**/__bare.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh"><script src="/shared/audio.js"></script></body>' }));
      await p2.goto(BASE + '/__bare.html');
      await p2.addInitScript(() => {});
      const before = await p2.evaluate(() => KG.Audio.state);
      await p2.touchscreen.tap(300, 300);
      await p2.waitForFunction(() => KG.Audio.ready, null, { timeout: 5000 }).catch(() => {});
      const after = await p2.evaluate(() => KG.Audio.state);
      check('2.9 unlock() を呼ばないページでも最初のタッチで解除される', before === 'none' && after === 'running', before + ' → ' + after);
      // キーボード・マウスでも
      const p3 = await bare.newPage();
      await p3.route('**/__bare.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh"><script src="/shared/audio.js"></script></body>' }));
      await p3.goto(BASE + '/__bare.html');
      await p3.mouse.click(200, 200);
      await p3.waitForFunction(() => KG.Audio.ready, null, { timeout: 5000 }).catch(() => {});
      check('2.10 マウスのクリックでも解除される', await p3.evaluate(() => KG.Audio.ready));
      // 解除してすぐ（素通しからコンプレッサへ切り替える 0.25 秒より前）に画面が隠れても、戻ったあと音が出る
      const p4 = await bare.newPage();
      await p4.route('**/__bare.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh"><script src="/shared/audio.js"></script></body>' }));
      await p4.goto(BASE + '/__bare.html');
      await p4.evaluate(() => {
        // タッチで解除されたその場で隠す（Playwright との往復を待つと 0.25 秒を過ぎてしまう）
        window.__early = new Promise((done) => {
          KG.Audio.onReady(async () => {
            const A = KG.Audio, wait = (ms) => new Promise((r) => setTimeout(r, ms));
            const tReady = A.now();
            await wait(60);                    // 同じタップの pointerup / click が済んでから隠す（それらは「さわっている＝見えている」として再開させるので）
            Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
            Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
            document.dispatchEvent(new Event('visibilitychange'));
            await wait(1500);
            const stHidden = A.state, ran = A.now() - tReady;
            delete document.hidden; delete document.visibilityState;
            document.dispatchEvent(new Event('visibilitychange'));
            const t1 = performance.now();
            while (!A.ready && performance.now() - t1 < 3000) await wait(2);
            const e = A._engine(), an = e.ctx.createAnalyser(), buf = new Float32Array(2048);
            an.fftSize = 2048; e.master.connect(an);
            const tPlay = A.now(); let early = 0, late = 0;
            A.tone({ freq: 440, dur: 0.7, vol: 0.3 });
            for (let i = 0; i < 70; i++) {
              await wait(10); an.getFloatTimeDomainData(buf);
              let m = 0; for (let k = 0; k < buf.length; k++) m = Math.max(m, Math.abs(buf[k]));
              const dt = A.now() - tPlay;
              if (dt < 0.15) early = Math.max(early, m); else if (dt > 0.45 && dt < 0.7) late = Math.max(late, m);
            }
            done({ stHidden, ran, stBack: A.state, early, late });
          });
        });
      });
      await p4.touchscreen.tap(300, 300);
      const early = await p4.evaluate(() => Promise.race([window.__early, new Promise((r) => setTimeout(() => r(null), 8000))]));
      check('2.14 解除の直後（コンプレッサへ切り替える前）に画面が隠れても、戻ったあと音が出る',
        !!early && early.stHidden === 'suspended' && early.ran < 0.2 && early.stBack === 'running' && early.early > 0.2 && early.late > 0.2,
        early ? '隠れるまでに進んだ時刻 ' + f3(early.ran) + 's / 戻った直後の音 ' + f3(early.early) + ' / 切り替え後の音 ' + f3(early.late) : '結果なし');
      await bare.close();

      // ---- 最初のタップの音が、そのタップで鳴るか（解除を見こした予約）----
      // iPad と同じ順番を作る：コンテキストは止まったまま → 指が触れる → 離す（ここで初めて resume が通る）。
      // ページは 5ms ごとに出力を見張り、音が出た時刻を記録する
      const PRIME = (mode) => '<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh"><script src="/shared/audio.js"></script><script>' + '(' + function (mode) {
        var log = (window.__log = []), an = null, buf = new Float32Array(1024), A = KG.Audio;
        function L(k, x) { x = x || {}; x.k = k; x.w = performance.now(); log.push(x); }
        setInterval(function () {
          var e = A._engine();
          if (e && (!an || an.context !== e.ctx)) { an = e.ctx.createAnalyser(); an.fftSize = 1024; e.master.connect(an); }
          if (!an) return;
          an.getFloatTimeDomainData(buf);
          var m = 0; for (var i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
          if (m > 0.02) L('snd', { pk: m });
        }, 5);
        var snd = function () { A.tone({ freq: 880, dur: 0.15, vol: 0.3 }); };
        document.addEventListener('touchend', function () { L('touchend', { st: A.state }); });
        if (mode === 'up') {
          // 読み込み時に（操作の外で）コンテキストだけ作っておく → タップの時点では suspended。iPad の最初のタップと同じ状況になる
          setTimeout(function () { A.unlock(); }, 50);
          document.addEventListener('pointerup', function () { var p = A.unlock(); snd(); L('play', { st: A.state, primed: A.stats().primed }); p.then(function (ok) { L('unlocked', { ok: ok }); }); });
        }
        if (mode === 'down') document.addEventListener('pointerdown', function () { snd(); L('play', { st: A.state, primed: A.stats().primed }); });
        if (mode === 'none') setTimeout(function () { A.unlock(); setInterval(snd, 100); }, 50);     // 入力と関係なく鳴らしつづけるページ
      }.toString() + ')(' + JSON.stringify(mode) + ')</script></body>';
      const primeRun = async (mode, holdMs) => {
        const cx = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
        const pg = await cx.newPage();
        pg.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)));
        await pg.route('**/__prime.html', (r) => r.fulfill({ contentType: 'text/html', body: PRIME(mode) }));
        await pg.goto(BASE + '/__prime.html');
        await sleep(mode === 'none' ? 1400 : 350);
        const cdp = await cx.newCDPSession(pg);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 300 }] });
        await sleep(holdMs);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(900);
        const out = await pg.evaluate(() => ({ log: window.__log, stats: KG.Audio.stats() }));
        await cx.close();
        const up = out.log.find((x) => x.k === 'touchend'), play = out.log.find((x) => x.k === 'play'), snd = out.log.filter((x) => x.k === 'snd'), un = out.log.find((x) => x.k === 'unlocked');
        return { stAtPlay: play && play.st, stAtUp: up && up.st, primedAtPlay: play && play.primed, heard: snd.length > 0, firstAfterUp: snd.length && up ? Math.round(snd[0].w - up.w) : null,
          peak: snd.length ? Math.max(...snd.map((x) => x.pk)) : 0, unlocked: un ? un.ok : null, stats: out.stats };
      };
      const pu = await primeRun('up', 80);
      check('2.15 指を離した処理の中で unlock() に続けて鳴らした音が、解除を待たずに予約され、解除された瞬間に鳴る', pu.stAtPlay === 'suspended' && pu.primedAtPlay === 1 && pu.heard && pu.firstAfterUp < 200 && pu.peak > 0.2 && pu.stats.purged === 0 && pu.unlocked === true,
        '鳴らした時点の状態 ' + pu.stAtPlay + ' / 指を離して ' + pu.firstAfterUp + 'ms 後に音 / 大きさ ' + f3(pu.peak) + ' / unlock() の結果 ' + pu.unlocked);
      const pd = await primeRun('down', 150);
      check('2.16 指が触れた瞬間（pointerdown。まだコンテキストも無い）に鳴らした音は、指を離したときに鳴る', pd.stAtPlay !== 'running' && pd.primedAtPlay === 1 && pd.heard && pd.firstAfterUp >= 0 && pd.firstAfterUp < 200 && pd.peak > 0.2 && pd.stats.purged === 0,
        '鳴らした時点の状態 ' + pd.stAtPlay + ' / 指を離して ' + pd.firstAfterUp + 'ms 後に音 / 大きさ ' + f3(pd.peak));
      const ph = await primeRun('down', 1400);
      check('2.17 予約して 0.9 秒たっても解除されなければ捨てる（長押しのあとで鳴らさない）', ph.primedAtPlay === 1 && !ph.heard && ph.stats.purged === 1 && ph.stats.voices === 0 && ph.stats.state === 'running',
        '予約 ' + ph.stats.primed + ' / 捨てた ' + ph.stats.purged + ' / 音 ' + (ph.heard ? 'あり' : 'なし'));
      const pq = await primeRun('none', 500);
      // 入力と関係なく鳴らしつづけるページ：指が触れてから（0.5 秒の長押し）の音だけが予約され、0.9 秒より古いものは捨てられる。
      // 解除の瞬間にまとめて鳴るのは多くても 1 声（同じ音はまとめるので）。それより前の 13 回ぶんは捨てている
      check('2.18 入力のない時に頼まれた音は予約しない（タップ前に鳴らしつづけるページでも、解除の瞬間にたまって鳴らない）', pq.stats.ignored >= 10 && pq.stats.primed <= 6 && pq.stats.made - pq.stats.primed >= 5,
        '捨てた呼び出し ' + pq.stats.ignored + ' / 予約 ' + pq.stats.primed + '（まとめた ' + pq.stats.merged + '）/ 解除後に作った声 ' + (pq.stats.made - pq.stats.primed));

      // 閉じられたコンテキスト（closed）からも、次のタッチで作り直して復帰する
      const pc = await unlocked();
      const cl = await pc.evaluate(async () => {
        const A = KG.Audio, old = A._engine().ctx, out = {};
        await old.close();
        out.closed = A.state; out.silent = A.tone({ freq: 440 }).silent === true;
        document.dispatchEvent(new Event('touchend', { bubbles: true }));
        await window.__T.sleep(300);
        out.state = A.state; out.newCtx = A._engine().ctx !== old; out.sound = A.tone({ freq: 440 }).silent !== true;
        return out;
      });
      check('2.19 コンテキストが閉じられていても、次のタッチで作り直す', cl.closed === 'closed' && cl.silent && cl.state === 'running' && cl.newCtx && cl.sound, JSON.stringify(cl));
      await pc.context().close();
    }

    // ==================================================================
    if (run(3)) {
      section(3, 'サンプル音のオフライン描画（同じ合成コードを OfflineAudioContext で）');
      const page = await newPage();
      const rows = await page.evaluate(async () => {
        const A = KG.Audio, out = [];
        for (const s of SAMPLES) {
          const st = {};
          const wet = A.measure(await A.render({ dur: s.dur, stats: st }, s.play));
          const dry = A.measure(await A.render({ dur: s.dur, dry: true }, s.play));
          const e100 = [];
          for (let i = 0; i < wet.env.length; i += 10) { let q = 0, c = 0; for (let j = i; j < Math.min(wet.env.length, i + 10); j++) { q += wet.env[j] * wet.env[j]; c++; } e100.push(Math.sqrt(q / c)); }
          const tailN = Math.min(wet.env.length, 3);
          out.push({ id: s.id, tab: s.tab, dur: s.dur, expect: s.expect, peak: wet.peak, dry: dry.peak, rms: wet.rms, dc: wet.dc, start: wet.start, end: wet.end, rise: wet.rise, fall: wet.fall,
            nan: wet.nan + dry.nan, e100: e100, e10: wet.env.slice(0, 30), tail: Math.max.apply(null, wet.env.slice(-tailN)), voices: st.made, nodes: st.nodes,
            feel: s.expect && s.expect.feel ? window.__T.feel(await A.render({ dur: s.dur }, s.play)) : null });
        }
        // 2 回描いて同じ結果になるか（オフラインは乱数の並びを固定している）
        const x = (await A.render({ dur: 1 }, GAME.explosion)).getChannelData(0), y = (await A.render({ dur: 1 }, GAME.explosion)).getChannelData(0);
        let diff = 0; for (let i = 0; i < x.length; i++) diff = Math.max(diff, Math.abs(x[i] - y[i]));
        return { rows: out, diff: diff, warns: window.__T.warns.slice() };
      });
      const bad = { silent: [], clip: [], dc: [], len: [], rise: [], fall: [], cut: [], nan: [], loud: [] };
      console.log('  ' + 'id'.padEnd(17) + 'peak   素の和  rms    直流     始   終(想定)            立上り  −20dB  声  ノード');
      for (const r of rows.rows) {
        const ex = r.expect || {};
        if (!(r.rms > 0.003) || !(r.peak > 0.02)) bad.silent.push(r.id);
        if (!(r.peak < 1.0)) bad.clip.push(r.id + '=' + f3(r.peak));
        if (!(Math.abs(r.dc) < 0.002)) bad.dc.push(r.id + '=' + r.dc.toFixed(4));
        if (ex.end && !(r.end >= ex.end[0] && r.end <= ex.end[1])) bad.len.push(r.id + '=' + f3(r.end));
        if (ex.rise != null && !(r.rise >= 0 && r.rise <= ex.rise)) bad.rise.push(r.id + '=' + r.rise.toFixed(1) + 'ms');
        if (ex.fall != null && !(r.fall >= 0 && r.fall <= ex.fall)) bad.fall.push(r.id + '=' + r.fall + 'ms');
        if (ex.maxPeak != null && !(r.peak <= ex.maxPeak)) bad.loud.push(r.id + '=' + f3(r.peak));
        if (ex.end && ex.end[1] < r.dur - 0.02 && !(r.tail < 0.002)) bad.cut.push(r.id);
        if (r.nan) bad.nan.push(r.id);
        console.log('  ' + r.id.padEnd(17) + f3(r.peak) + '  ' + f3(r.dry).padEnd(6) + '  ' + f3(r.rms) + '  ' + r.dc.toFixed(4).padStart(7) + '  ' + f3(r.start) + '  ' + f3(r.end) +
          ' ' + (ex.end ? '[' + ex.end.join('〜') + ']' : '').padEnd(13) + '  ' + (r.rise.toFixed(1) + 'ms').padStart(8) + '  ' + (r.fall + 'ms').padStart(6) + '  ' + String(r.voices).padStart(3) + '  ' + String(r.nodes).padStart(4));
        if (VERBOSE || r.tab === 'game') console.log('      100ms ごと: ' + r.e100.map((v) => v.toFixed(3)).join(' '));
        if (/^(hit|miss|key|explosion)$/.test(r.id)) console.log('      10ms ごと : ' + r.e10.map((v) => v.toFixed(2)).join(' '));
      }
      const n = rows.rows.length;
      check('3.1 無音でない（' + n + ' 音）', bad.silent.length === 0, bad.silent.join(', '));
      check('3.2 割れていない：出力のピーク < 1.0', bad.clip.length === 0, bad.clip.join(', ') || '最大 ' + f3(Math.max(...rows.rows.map((r) => r.peak))));
      check('3.3 直流ぶんがない（|平均| < 0.002）', bad.dc.length === 0, bad.dc.join(', ') || '最大 ' + Math.max(...rows.rows.map((r) => Math.abs(r.dc))).toFixed(5));
      check('3.4 長さが想定どおり', bad.len.length === 0, bad.len.join(', '));
      check('3.5 最後まで鳴りきっている（途中で切れていない）', bad.cut.length === 0, bad.cut.join(', '));
      check('3.6 立ち上がりが速い（rise 指定のある音）', bad.rise.length === 0, bad.rise.join(', '));
      check('3.7 尾を引きすぎない（fall 指定のある音）', bad.fall.length === 0, bad.fall.join(', '));
      check('3.8 ミス音が大きすぎない', bad.loud.length === 0, bad.loud.join(', '));
      check('3.9 NaN なし', bad.nan.length === 0, bad.nan.join(', '));
      // 乱数の並びは固定している。残る差は、ブラウザが入力を足し合わせる順番のちがい（float の丸め）だけ
      check('3.10 同じ音を 2 回描くと同じ結果（差 < 0.00001 = −100dB）', rows.diff < 1e-5, '最大差 ' + rows.diff.toExponential(1));
      check('3.11 描画中の警告なし', rows.warns.filter((w) => w.indexOf('[KG.Audio]') >= 0).length === 0, rows.warns.join(' | ').slice(0, 200));

      // 正解音の形を言葉にして確かめる
      const hit = rows.rows.find((r) => r.id === 'hit'), miss = rows.rows.find((r) => r.id === 'miss'), keyS = rows.rows.find((r) => r.id === 'key');
      const hitMax = Math.max(...hit.e10), hitMaxI = hit.e10.indexOf(hitMax);
      check('3.12 一撃：最初の 20ms 以内に最大になる', hitMaxI <= 1, '最大の 10ms 区間 = ' + hitMaxI * 10 + '〜' + (hitMaxI + 1) * 10 + 'ms');
      check('3.13 一撃：0.3 秒後には最大の 1/10 以下', hit.e10[29] < hitMax * 0.1 && hit.e100[3] < hitMax * 0.05, '290ms の実効値 ' + f3(hit.e10[29]) + ' / 最大 ' + f3(hitMax));
      check('3.14 ミス音は一撃より小さく、短い', miss.peak < hit.peak * 0.7 && miss.end < 0.3, 'ミス peak ' + f3(miss.peak) + ' / 一撃 ' + f3(hit.peak));
      check('3.14b キーの音は一撃よりずっと小さい（1 けたごとに鳴るので、うるさくしない）', keyS.peak >= 0.25 && keyS.peak <= 0.5 && keyS.peak < hit.peak * 0.65, 'キー peak ' + f3(keyS.peak) + ' / 一撃 ' + f3(hit.peak));

      // 「手応え」の条件。full = 打撃の音：(1) 立ち上がり 5ms 以内 (2) 頭の 60ms に 150〜400Hz が 25% 以上・1.5kHz 以上が 15% 以上
      //                         (3) 0.12〜0.4 秒で −20dB (4) 150Hz より下（iPad で聞こえない）に 15% より多く使っていない (5) ピーク 0.5〜0.9
      //             round = 丸い音（はずむ）：高い音の条件だけ 5% 以上にゆるめる
      console.log('  手応え: id            peak   立上り  150-400Hz  1.5kHz以上  150Hz未満  −20dB');
      const badFeel = [];
      for (const r of rows.rows.filter((x) => x.feel)) {
        const f = r.feel, kind = r.expect.feel, hiMin = kind === 'round' ? 0.05 : 0.15;
        const ok = f.rise >= 0 && f.rise <= 5 && f.low >= 0.25 && f.high >= hiMin && f.sub <= 0.15 && f.t20 >= 120 && f.t20 <= 400 && f.peak >= 0.5 && f.peak <= 0.9;
        if (!ok) badFeel.push(r.id);
        console.log('          ' + r.id.padEnd(13) + f3(f.peak) + '  ' + (f.rise.toFixed(1) + 'ms').padStart(6) + '  ' + ((f.low * 100).toFixed(0) + '%').padStart(8) + '  ' + ((f.high * 100).toFixed(0) + '%').padStart(9) + '  ' + ((f.sub * 100).toFixed(0) + '%').padStart(8) + '  ' + (f.t20 + 'ms').padStart(6) + (ok ? '' : '   ← NG'));
      }
      check('3.20 手応えの条件を満たす（' + rows.rows.filter((x) => x.feel).length + ' 種類の一撃）', badFeel.length === 0 && rows.rows.filter((x) => x.feel).length >= 6, badFeel.join(', ') || '立ち上がり 5ms 以内・ドッとパシッの両方・0.12〜0.4 秒で −20dB');

      // 強さ（power）・連続（combo）・流れ（キー → 一撃）・ファンファーレ
      const fe = await page.evaluate(async () => {
        const A = KG.Audio, T = window.__T, out = {};
        // power 0 → 0.5 → 1 で、大きく・長くなる
        out.power = [];
        for (const p of [0, 0.5, 1]) {
          const b = await A.render({ dur: 1.4 }, () => A.hit({ kind: 'punch', power: p })), m = A.measure(b), f = T.feel(b);
          let q = 0; for (let i = 0; i < 20; i++) q += Math.pow(m.env[Math.round(f.onset * 100) + i] || 0, 2);
          out.power.push({ p: p, peak: m.peak, rms200: Math.sqrt(q / 20), t20: f.t20, end: m.end });
        }
        // コンボ：12 回の一撃。鐘の高さが ladder どおりに上がる（各回の出はじめから 60〜180ms の、400〜4500Hz でいちばん強い高さ）
        {
          const b = await A.render({ dur: 3.4 }, () => { for (let i = 0; i < 12; i++) A.after(i * 0.24, () => A.hit({ kind: 'punch', combo: i, power: 0.5 })); });
          const d = b.getChannelData(0), sr = b.sampleRate;
          out.combo = [];
          for (let i = 0; i < 12; i++) {
            const t = i * 0.24 + 0.006, top = T.bands(d, sr, t + 0.06, t + 0.18, []).top, want = A.freq(A.ladder(i, { root: 'C5', scale: 'pentatonic' }));
            out.combo.push({ got: Math.round(top), want: Math.round(want) });
          }
        }
        // 正解の流れ（キー ×3 → 一撃）：キーはそれぞれ出ていて、最後の一撃がいちばん大きい
        {
          const b = await A.render({ dur: 1.4 }, () => GAME.correct(0)), d = b.getChannelData(0), sr = b.sampleRate;
          const pk = (a, z) => { let m = 0; for (let i = Math.floor(a * sr); i < Math.floor(z * sr); i++) m = Math.max(m, Math.abs(d[i])); return m; };
          out.flow = { keys: [pk(0, 0.1), pk(0.16, 0.26), pk(0.32, 0.42)], gaps: [pk(0.12, 0.155), pk(0.28, 0.315), pk(0.44, 0.475)], hit: pk(0.48, 0.6) };
          const on = T.bufOnsets(b, 0.08, 0.03);
          out.flow.onsets = on.map((o) => T.r(o.t));
        }
        // ファンファーレ：最初の音がすぐ立ち上がり、「ターン！」の頭がいちばん大きく、そこに低い音（太鼓）と高い音（シンバル・きらきら）がある
        {
          const b = await A.render({ dur: 2.6 }, () => GAME.fanfare()), d = b.getChannelData(0), sr = b.sampleRate, m = A.measure(b);
          const step = 60 / 168 / 4, tChord = step * 3 + 0.006;
          let first = 0; while (first < d.length && Math.abs(d[first]) < 0.002) first++;
          let pk1 = 0; for (let i = first; i < first + Math.floor(step * sr); i++) pk1 = Math.max(pk1, Math.abs(d[i]));
          let r1 = -1; for (let i = first; i < d.length; i++) if (Math.abs(d[i]) >= 0.8 * pk1) { r1 = (i - first) / sr * 1000; break; }
          const bd = T.bands(d, sr, tChord, tChord + 0.06, [[150, 400], [1500, 24000]]);
          let mxI = 0; m.env.forEach((v, i) => { if (v > m.env[mxI]) mxI = i; });
          out.fan = { firstRise: Math.round(r1 * 10) / 10, firstPeak: pk1, loudestAt: mxI * 0.01, chordAt: tChord, low: bd.frac[0], high: bd.frac[1], end: m.end, peak: m.peak };
        }
        // phrase：長さ（dur）が bpm と記法どおり。run：かけ上がる
        {
          let ret = null, t0 = 0; const got = [];
          const b = await A.render({ dur: 1.6 }, () => { ret = A.phrase('E5 G5 C6 | G5 C6 E6! - .', { bpm: 150, div: 4, inst: 'marimba' }); });
          await A.render({ dur: 1.6 }, () => { t0 = A.now(); A.phrase('E5 G5 C6 | G5 C6+E6! - .', { bpm: 150, div: 4, transpose: 12, vol: 0.5, inst: (ev) => got.push([T.r(ev.time - t0), ev.midi, T.r(ev.dur), T.r(ev.vel)]) }); });
          // 解除前（鳴らせないとき）でも dur は返る
          out.phrase = { dur: ret.dur, voices: ret.voices.length, rms: A.measure(b).rms, end: A.measure(b).end, ev: got, stoppable: typeof ret.stop === 'function' };
          const b2 = await A.render({ dur: 1.2 }, () => A.run('C5', 10, 0.045, { preset: 'bell', vol: 0.2, cresc: 0.6 }));
          const d2 = b2.getChannelData(0), tops = [];
          for (let i = 0; i < 10; i += 3) tops.push(Math.round(T.bands(d2, b2.sampleRate, 0.006 + i * 0.045 + 0.02, 0.006 + i * 0.045 + 0.045, []).top));
          out.run = tops;
        }
        return out;
      });
      const pw = fe.power;
      check('3.21 power が大きいほど、大きく・長い（0 → 0.5 → 1）', pw[0].rms200 < pw[1].rms200 * 0.85 && pw[1].rms200 < pw[2].rms200 * 0.95 && pw[0].t20 < pw[2].t20 && pw[0].peak < pw[1].peak && pw[2].peak <= 0.9,
        pw.map((x) => 'p' + x.p + ': peak ' + f3(x.peak) + ' 頭200msの実効値 ' + f3(x.rms200) + ' −20dB ' + x.t20 + 'ms').join(' / '));
      // 鐘は「その音 → 5 度上 → 1 オクターブ上」と少しずつずらして重ねてある。いちばん強く出るのはそのどれか
      const cb = fe.combo, near = (x) => [1, 1.4983, 2].some((k) => Math.abs(x.got / (x.want * k) - 1) < 0.04), cbOk = cb.filter(near).length;
      const roots = cb.map((x) => x.want), rising = roots.slice(0, 11).every((v, i) => i === 0 || v > roots[i - 1]);
      check('3.22 コンボ：ごほうびの鐘の高さが音階どおりに上がる（12 回。11 回目で 2 オクターブ上まで上がり、そのあとは上の 1 オクターブをくり返す）', cbOk === 12 && rising && Math.abs(roots[10] / roots[0] - 4) < 0.01 && roots[11] < roots[10],
        'いちばん強い高さ ' + cb.map((x) => x.got).join(' ') + ' Hz / 音階 ' + roots.join(' ') + ' Hz（合った数 ' + cbOk + '/12）');
      const fl = fe.flow;
      check('3.23 正解の流れ：キー 3 つがそれぞれ聞こえ、音の間は静か、最後の一撃がいちばん大きい',
        fl.keys.every((k) => k > 0.25 && k < fl.hit * 0.65) && fl.gaps.every((g) => g < 0.02) && fl.hit > 0.6 && fl.onsets.length === 4,
        'キー ' + fl.keys.map(f3).join(' ') + ' / 間 ' + fl.gaps.map(f3).join(' ') + ' / 一撃 ' + f3(fl.hit) + ' / 出はじめ ' + fl.onsets.join(' '));
      const fn = fe.fan;
      check('3.24 ファンファーレ：最初の音が 10ms 以内に立ち上がり、「ターン！」の頭がいちばん大きく、そこに低い音と高い音の両方がある',
        fn.firstRise >= 0 && fn.firstRise <= 10 && fn.firstPeak > 0.25 && Math.abs(fn.loudestAt - fn.chordAt) < 0.06 && fn.low > 0.15 && fn.high > 0.1 && fn.end > 1.0 && fn.end < 2.5 && fn.peak < 0.92,
        '最初の音の立ち上がり ' + fn.firstRise + 'ms / いちばん大きい所 ' + f3(fn.loudestAt) + 's（ターン！は ' + f3(fn.chordAt) + 's）/ そこの 150〜400Hz ' + (fn.low * 100).toFixed(0) + '% ・1.5kHz 以上 ' + (fn.high * 100).toFixed(0) + '% / 長さ ' + f3(fn.end) + 's');
      const ph2 = fe.phrase, stepP = 60 / 150 / 4;
      // 'E5 G5 C6 | G5 C6+E6! - .'（bpm150・16分＝0.1s、transpose +12、vol 0.5）→ [時刻, MIDI, 長さ, 強さ]
      const expP = [[0, 88, 0.09, 0.5], [0.1, 91, 0.09, 0.5], [0.2, 96, 0.09, 0.5], [0.3, 91, 0.09, 0.5], [0.4, 96, 0.18, 0.65], [0.4, 100, 0.18, 0.65]];
      check('3.25 phrase：音の時刻・高さ・長さ・強さが書いたとおり。dur がフレーズの長さを返す',
        Math.abs(ph2.dur - 8 * stepP) < 1e-6 && ph2.voices === 6 && ph2.rms > 0.05 && ph2.end > 0.6 && ph2.stoppable && ph2.ev.length === 6 && ph2.ev.every((e, i) => e.every((v, k) => Math.abs(v - expP[i][k]) < 0.002)),
        'dur ' + f3(ph2.dur) + 's / 声 ' + ph2.voices + ' / ' + JSON.stringify(ph2.ev));
      check('3.26 run：音階をかけ上がる', fe.run.every((v, i) => i === 0 || v > fe.run[i - 1]) && Math.abs(fe.run[0] / 523.25 - 1) < 0.06, fe.run.join(' → ') + ' Hz');

      // レイヤーを足すと、足したトラックが実際に鳴る（トラックを 1 つずつ鳴らして確かめる）
      const lay = await page.evaluate(async () => {
        const A = KG.Audio, def = GAME.bgmDef(), out = {};
        for (const name of Object.keys(def.tracks)) {
          const m = A.measure(await A.render({ dur: 7.62 }, () => { const s = A.seq(GAME.bgmDef()); s.setLevel(9, 0); Object.keys(def.tracks).forEach((n) => { if (n !== name) s.fade(n, 0, 0); }); s.start(); }));
          out[name] = { layer: def.tracks[name].layer, peak: m.peak, rms: m.rms };
        }
        const none = A.measure(await A.render({ dur: 2 }, () => { const s = A.seq(GAME.bgmDef()); s.setLevel(-1, 0); s.start(); }));
        out.__none = { peak: none.peak, rms: none.rms };
        return out;
      });
      const quiet = Object.keys(lay).filter((k) => k !== '__none' && !(lay[k].peak > 0.1));
      console.log('  BGM のトラックごと: ' + Object.keys(lay).filter((k) => k !== '__none').map((k) => k + '(L' + lay[k].layer + ') peak ' + f3(lay[k].peak) + ' rms ' + f3(lay[k].rms)).join(' / '));
      check('3.15 BGM の各トラックが単独で聞こえる大きさ', quiet.length === 0, quiet.join(', '));
      check('3.16 全レイヤーを切ると無音', lay.__none.peak < 0.001, 'peak ' + lay.__none.peak);

      if (WAV && WAV !== true) {
        fs.mkdirSync(WAV, { recursive: true });
        const ids = await page.evaluate(() => SAMPLES.map((s) => s.id));
        for (const id of ids) {
          // 16bit ステレオにして base64 で受け取る
          const r = await page.evaluate(async (id) => {
            const s = SAMPLES.find((x) => x.id === id), b = await KG.Audio.render({ dur: s.dur }, s.play), L = b.getChannelData(0), R = b.getChannelData(1);
            const pcm = new Int16Array(L.length * 2);
            for (let i = 0; i < L.length; i++) { pcm[i * 2] = Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))); pcm[i * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))); }
            const u = new Uint8Array(pcm.buffer); let str = '';
            for (let i = 0; i < u.length; i += 8192) str += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
            return { sr: b.sampleRate, tab: s.tab, b64: btoa(str) };
          }, id);
          const data = Buffer.from(r.b64, 'base64'), h = Buffer.alloc(44);
          h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
          h.writeUInt32LE(r.sr, 24); h.writeUInt32LE(r.sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
          fs.writeFileSync(path.join(WAV, r.tab + '-' + id + '.wav'), Buffer.concat([h, data]));
        }
        console.log('  WAV: ' + ids.length + ' 個を ' + WAV + ' に保存');
      }
      if (SHOTS) {
        fs.mkdirSync(SHOTS, { recursive: true });
        await page.touchscreen.tap(590, 410);
        await page.waitForFunction(() => KG.Audio.ready, null, { timeout: 5000 }).catch(() => {});
        for (const t of ['prim', 'noise', 'music', 'game', 'bgm']) {
          await page.evaluate((id) => window.DEMO.show(id), t);
          await sleep(t === 'bgm' ? 200 : 2500);
          await page.screenshot({ path: path.join(SHOTS, 'demo-' + t + '.png') });
        }
        console.log('  スクリーンショット: ' + SHOTS);
      }
      await page.context().close();
    }

    // ==================================================================
    if (run(4)) {
      section(4, '100 音を同時に鳴らす');
      const page = await unlocked();
      const r = await page.evaluate(async () => {
        const A = KG.Audio, out = {};
        const one = (i) => A.tone({ freq: 440, type: 'sine', dur: 0.3, vol: 0.3 });
        const m = async (opts, fn) => { const st = {}; const b = await A.render(Object.assign({ dur: 0.6, stats: st }, opts), fn); const x = A.measure(b); return { peak: x.peak, rms: x.rms, made: st.made, stolen: st.stolen, merged: st.merged, dropped: st.dropped }; };
        out.single = await m({}, () => one(0));
        // (a) 同じ音 ×100 → 1 つにまとめる
        out.same = await m({}, () => { for (let i = 0; i < 100; i++) one(i); });
        out.sameDry = await m({ dry: true }, () => { for (let i = 0; i < 100; i++) one(i); });
        // (b) 高さのちがう 100 音 → 上限で切る
        const diff = () => { for (let i = 0; i < 100; i++) A.tone({ freq: 200 + i * 37, type: i % 2 ? 'square' : 'sawtooth', dur: 0.3, vol: 0.3 }); };
        out.diff = await m({}, diff);
        out.diffDry = await m({ dry: true }, diff);
        // (c) まとめも上限も切って、位相のそろった 100 音をそのまま足す → リミッタだけで受ける
        const raw = () => { for (let i = 0; i < 100; i++) A.tone({ freq: 440, type: 'sine', dur: 0.3, vol: 0.3, dedupe: false, attack: 0.0005 }); };
        out.raw = await m({ maxVoices: 500 }, raw);
        out.rawDry = await m({ maxVoices: 500, dry: true }, raw);
        // (d) ゲームのヒット音 ×100（6 声 × 100）
        out.hits = await m({ dur: 1 }, () => { for (let i = 0; i < 100; i++) GAME.hit(3); });
        out.hit1 = await m({ dur: 1 }, () => GAME.hit(3));
        // (e) 実機コンテキストでも
        await window.__T.capStart();
        for (let i = 0; i < 100; i++) A.tone({ freq: 200 + i * 37, type: i % 2 ? 'square' : 'sawtooth', dur: 0.3, vol: 0.3 });
        const s1 = A.stats();
        await window.__T.sleep(250);
        for (let i = 0; i < 100; i++) A.tone({ freq: 440, dur: 0.3, vol: 0.3, dedupe: false, attack: 0.0005 });
        for (let i = 0; i < 100; i++) GAME.hit(i % 12);
        const s2 = A.stats();
        await window.__T.sleep(900);
        await window.__T.capStop();
        out.live = window.__T.level(0, 2);
        out.liveVoices = [s1.active, s2.active];
        out.liveStats = A.stats();
        // (f) 上限いっぱい（28）になる時点が「少し先」にあるとき。大事な声（priority 0.5）27 個 ＋ 0.08 秒先に鳴り始める大事な声 1 個。
        //     そこへふつうの声（priority 0）を足すと、鳴り始めには空きがある（27 → 28）が、0.08 秒先で 29 になってしまう。
        //     → 足した声はそこまで鳴らして、0.08 秒先で止める（前は鳴らし続けて、上限を超えていた）
        const full = async (prioOld) => {
          await window.__T.sleep(500);
          for (let i = 0; i < 27; i++) A.tone({ freq: 300 + i * 20, dur: 0.6, vol: 0.005, priority: prioOld, dedupe: false });
          const late = A.tone({ freq: 1200, dur: 0.6, vol: 0.005, priority: 0.5, dedupe: false, delay: 0.08 });
          const b = A.stats(), v = A.tone({ freq: 2000, dur: 0.6, vol: 0.005, dedupe: false }), a0 = A.stats();
          await window.__T.sleep(40);
          const a1 = A.stats().active;
          await window.__T.sleep(160);
          const a2 = A.stats();
          return { made: a0.made - b.made, dropped: a2.dropped - b.dropped, stolen: a2.stolen - b.stolen, early: a1, late: a2.active, cut: !!v.dead, cutAt: v.dead ? v.killAt - late.t0 : null };
        };
        out.fullHi = await full(0.5);       // 止めてよい声が無い → 足した声のほうを止める
        out.fullLo = await full(0);         // 止めてよい声がある → 古い声を 1 つ止めて、足した声は鳴り続ける
        await window.__T.sleep(700);
        out.fullEnd = A.stats();
        return out;
      });
      console.log('  1 音だけ: peak ' + f3(r.single.peak));
      check('4.1 同じ音 ×100 → 声は 1 つ、音量は 1.5 倍以内', r.same.made === 1 && r.same.merged === 99 && r.same.peak < r.single.peak * 1.5 && r.same.peak < 1, 'peak ' + f3(r.same.peak) + '（素の和 ' + f3(r.sameDry.peak) + '）声 ' + r.same.made);
      check('4.2 ちがう音 ×100 → 28 声に切って、ピーク < 1.0', r.diff.made - r.diff.stolen <= 28 && r.diff.peak < 1, 'peak ' + f3(r.diff.peak) + '（素の和 ' + f3(r.diffDry.peak) + '）作った ' + r.diff.made + ' 止めた ' + r.diff.stolen);
      check('4.3 まとめ・上限なしで 100 音を足しても、リミッタだけでピーク < 1.0', r.raw.made === 100 && r.raw.peak < 1 && r.rawDry.peak > 20, 'peak ' + f3(r.raw.peak) + '（素の和 ' + f3(r.rawDry.peak) + '）');
      check('4.4 ヒット音 ×100 同時でも 1 回ぶんとほぼ同じ', r.hits.peak < 1 && r.hits.peak < r.hit1.peak * 1.25 && r.hits.made <= 6, 'peak ' + f3(r.hits.peak) + ' / 1 回 ' + f3(r.hit1.peak) + ' 声 ' + r.hits.made);
      check('4.5 実機コンテキストで 300 回同時に頼んでもピーク < 1.0', r.live.peak < 1 && r.live.peak > 0.3, '録音したピーク ' + f3(r.live.peak) + ' 同時の声 ' + r.liveVoices.join(' → '));
      check('4.6 同時に鳴っている声は上限（効果音 28）まで', r.liveVoices[0] <= 28 && r.liveVoices[1] <= 28, r.liveVoices.join(', '));
      const fh = r.fullHi, fl = r.fullLo;
      check('4.7 少し先で上限いっぱいになるとき：足した声はそこまで鳴り、そこで止まる（29 にならない）',
        fh.made === 1 && fh.dropped === 0 && fh.early === 28 && fh.late === 28 && fh.cut && Math.abs(fh.cutAt) < 1e-6 && fh.stolen === 1,
        '足した声 作った ' + fh.made + ' あきらめた ' + fh.dropped + ' / 鳴っている声 0.04 秒後 ' + fh.early + ' → 0.2 秒後 ' + fh.late + ' / 足した声を止めた ' + fh.cut + '（先の声の鳴り始めとの差 ' + (fh.cutAt == null ? '-' : (fh.cutAt * 1000).toFixed(3) + 'ms') + '）止めた声 ' + fh.stolen);
      check('4.8 同じ場面で、止めてよい声があるとき：古い声を 1 つ止めて、足した声は鳴り続ける',
        fl.made === 1 && fl.dropped === 0 && fl.early === 28 && fl.late === 28 && !fl.cut && fl.stolen === 1 && r.fullEnd.voices === 0 && r.fullEnd.nodes === 0,
        '作った ' + fl.made + ' あきらめた ' + fl.dropped + ' / 鳴っている声 ' + fl.early + ' → ' + fl.late + ' / 足した声を止めた ' + fl.cut + ' 止めた声 ' + fl.stolen + ' / 終わったあと 声 ' + r.fullEnd.voices + ' ノード ' + r.fullEnd.nodes);
      await page.context().close();
    }

    // ==================================================================
    if (run(5)) {
      section(5, 'シーケンサ');
      const page = await unlocked();
      const r = await page.evaluate(async () => {
        const A = KG.Audio, T = window.__T, out = {};
        const LOOK = 0.2;       // シーケンサの先読み（audio.js の LOOKAHEAD）
        const click = () => A.tone({ freq: 1000, type: 'square', dur: 0.006, attack: 0.0005, release: 0.01, vol: 0.4, dedupe: false });
        const mk = (extra) => A.seq(Object.assign({ bpm: 120, div: 4, tracks: { c: { inst: click, pat: 'x...' } } }, extra || {}));
        const sum = (log) => {
          let gaps = 0, dups = 0, late = 0, early = 0, maxLead = 0, minLead = 9, badD = 0;
          for (let i = 0; i < log.length; i++) {
            const lead = log[i].t - log[i].at;
            if (lead < -0.001) late++;
            if (lead > LOOK + 0.025 + 0.06) early++;
            maxLead = Math.max(maxLead, lead); minLead = Math.min(minLead, lead);
            if (i) { const da = log[i].abs - log[i - 1].abs; if (da > 1) gaps++; if (da < 1) dups++; if (Math.abs(log[i].t - log[i - 1].t - log[i - 1].d) > 1e-6) badD++; }
          }
          return { n: log.length, gaps, dups, late, early, badD, minLead: T.r(minLead), maxLead: T.r(maxLead) };
        };
        const iv = (on) => on.slice(1).map((o, i) => o.t - on[i].t);

        // --- (a) 実機で 10 秒
        let s = mk(); s.log = [];
        await T.capStart();
        s.start();
        await T.sleep(10000);
        const posA = s.position(), endA = T.capNow() - 0.05;
        s.stop(0.05);
        await T.sleep(300);
        await T.capStop();
        out.a = sum(s.log);
        const onA = T.onsets(T.last.d, T.last.sr, 0.1, 0.05).filter((o) => o.t < endA), ivA = iv(onA);
        out.a.clicks = onA.length; out.a.sec = T.r(T.last.d.length / T.last.sr);
        out.a.ivMin = T.r(Math.min.apply(null, ivA)); out.a.ivMax = T.r(Math.max.apply(null, ivA));
        out.a.pkMin = T.r(Math.min.apply(null, onA.map((o) => o.peak))); out.a.pkMax = T.r(Math.max.apply(null, onA.map((o) => o.peak)));
        out.a.pos = posA; out.a.skipped = s.skipped;
        out.a.tail = T.level(T.last.d.length / T.last.sr - 0.15, 99).peak;

        // --- (b) オフラインで 10 秒（同じ定義）
        let logB = null;
        const bufB = await A.render({ dur: 10 }, () => { const q = mk(); q.log = logB = []; q.start(); });
        const onB = T.bufOnsets(bufB, 0.1, 0.05), ivB = iv(onB);
        out.b = sum(logB);
        out.b.clicks = onB.length; out.b.ivMin = Math.min.apply(null, ivB); out.b.ivMax = Math.max.apply(null, ivB);

        // --- (c) テンポを 120 → 180 へ 1 秒かけて
        s = mk(); s.log = []; s.start();
        await T.sleep(600);
        s.setBpm(180, 1);
        await T.sleep(2000);
        s.stop(0.05);
        const ds = s.log.map((x) => x.d);
        let mono = true; for (let i = 1; i < ds.length; i++) if (ds[i] > ds[i - 1] + 1e-9) mono = false;
        out.c = { first: ds[0], last: ds[ds.length - 1], mono, distinct: new Set(ds.map((d) => d.toFixed(4))).size, sum: sum(s.log) };

        // --- (d) パターン切替（小節の頭で）と next による自動切替
        s = A.seq({ bpm: 240, div: 4, tracks: { c: { inst: click } }, patterns: { intro: { len: 16, next: 'a', c: 'x...' }, a: { len: 32, c: 'x.x.' }, b: { len: 16, c: 'xxxx' } } });
        s.log = []; s.start();
        await T.sleep(1700);        // intro(16) → a へ入っている
        s.setPattern('b', 'bar');
        await T.sleep(1500);
        s.stop(0.05);
        const pats = []; s.log.forEach((x) => { if (!pats.length || pats[pats.length - 1].pat !== x.pat) pats.push({ pat: x.pat, abs: x.abs, step: x.step }); });
        out.d = { order: pats.map((p) => p.pat).join('>'), starts: pats.map((p) => p.abs), stepsAtSwitch: pats.map((p) => p.step), sum: sum(s.log) };

        // --- (e) 一時停止と再開
        s = mk({ bpm: 240 }); s.log = [];
        await T.capStart();
        s.start();
        await T.sleep(1000);
        s.pause(0.03);
        const nPause = s.log.length;
        await T.sleep(1000);
        const nHeld = s.log.length;
        s.resume(0.03);
        await T.sleep(1000);
        s.stop(0.05);
        await T.sleep(200);
        await T.capStop();
        let jump = 0; for (let i = 1; i < s.log.length; i++) jump = Math.max(jump, s.log[i].t - s.log[i - 1].t);
        out.e = { nPause, nHeld, total: s.log.length, sum: sum(s.log), jump: T.r(jump), mid: T.r(T.level(1.3, 1.9).peak), before: T.r(T.level(0.2, 0.9).peak), afterLv: T.r(T.level(2.2, 2.9).peak) };

        // --- (f) 処理落ち：メインスレッドを 0.7 秒止める → 遅れたぶんは鳴らさず、拍の位置は保つ
        s = mk(); s.log = [];
        await T.capStart();
        s.start();
        await T.sleep(1500);
        const t0 = performance.now(); while (performance.now() - t0 < 700) { /* 止める */ }
        await T.sleep(2500);
        const endF = T.capNow() - 0.05;
        s.stop(0.05);
        await T.sleep(200);
        await T.capStop();
        const onF = T.onsets(T.last.d, T.last.sr, 0.1, 0.05).filter((o) => o.t < endF), ivF = iv(onF);
        out.f = { sum: sum(s.log), skipped: s.skipped, clicks: onF.length, ivMin: T.r(Math.min.apply(null, ivF)), ivMax: T.r(Math.max.apply(null, ivF)),
          offGrid: ivF.filter((x) => Math.abs(x / 0.5 - Math.round(x / 0.5)) > 0.01).length, pkMax: T.r(Math.max.apply(null, onF.map((o) => o.peak))) };

        // --- (f2) 小さな処理落ち（0.15 秒 ×4）：先読み 0.2 秒の中におさまるので、拍は 1 つも抜けない
        s = mk({ bpm: 240 }); s.log = [];
        await T.capStart();
        s.start();
        await T.sleep(500);
        for (let k = 0; k < 4; k++) { const tb = performance.now(); while (performance.now() - tb < 150) { /* 止める */ } await T.sleep(430); }
        const endF2 = T.capNow() - 0.05;
        s.stop(0.05);
        await T.sleep(200);
        await T.capStop();
        const onF2 = T.onsets(T.last.d, T.last.sr, 0.1, 0.05).filter((o) => o.t < endF2), ivF2 = iv(onF2);
        out.f2 = { skipped: s.skipped, clicks: onF2.length, ivMin: T.r(Math.min.apply(null, ivF2)), ivMax: T.r(Math.max.apply(null, ivF2)), sum: sum(s.log) };

        // --- (g) 画面が隠れる → suspend。戻る → resume。あいだの音はまとめて鳴らない
        s = mk(); s.log = [];
        await T.capStart();
        s.start();
        await T.sleep(1200);
        const tHide = A.now();
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
        await T.sleep(300);
        const stHidden = A.state, nHidden = s.log.length;
        A.tone({ freq: 500 }); GAME.hit(0);                 // 隠れているあいだの音は捨てる
        const madeHidden = A.stats().made;
        await T.sleep(1500);
        const tStill = A.now(), nStill = s.log.length, madeStill = A.stats().made;
        delete document.hidden; delete document.visibilityState;
        document.dispatchEvent(new Event('visibilitychange'));
        await T.sleep(300);
        const stShown = A.state;
        await T.sleep(1500);
        const endG = T.capNow() - 0.05;
        s.stop(0.05);
        await T.sleep(200);
        await T.capStop();
        const onG = T.onsets(T.last.d, T.last.sr, 0.1, 0.05).filter((o) => o.t < endG), ivG = iv(onG);
        // 止まった瞬間の前後は、ブラウザが描きかけの数 ms を捨てることがある。そこをまたぐ 1 回だけは 15ms までのずれを認める
        const offG = ivG.filter((x) => Math.abs(x - 0.5) > 0.002);
        out.g = { stHidden, stShown, frozen: T.r(tStill - tHide), scheduledWhileHidden: nStill - nHidden, madeWhileHidden: madeStill - madeHidden, sum: sum(s.log), skipped: s.skipped,
          offCount: offG.length, offMax: T.r(Math.max.apply(null, offG.map((x) => Math.abs(x - 0.5)).concat([0]))),
          clicks: onG.length, ivMin: T.r(Math.min.apply(null, ivG)), ivMax: T.r(Math.max.apply(null, ivG)), pkMax: T.r(Math.max.apply(null, onG.map((o) => o.peak))), pkMin: T.r(Math.min.apply(null, onG.map((o) => o.peak))) };

        // --- (i) 止めてすぐ再開：前の音と二重に鳴らない。再開後は頭から、間隔どおり
        s = mk(); s.log = [];
        await T.capStart();
        s.start();
        await T.sleep(1200);
        s.stop(0.03);
        const cutI = s.log.length;
        s.start();
        const seqsI = A.stats().seqs;
        await T.sleep(1700);
        const endI = T.capNow() - 0.05;
        s.stop(0.05);
        await T.sleep(300);
        await T.capStop();
        const onI = T.onsets(T.last.d, T.last.sr, 0.1, 0.05).filter((o) => o.t < endI), ivI = iv(onI);
        const afterI = s.log.slice(cutI);
        out.i = { seqs: seqsI, clicks: onI.length, ivMin: T.r(Math.min.apply(null, ivI)), tail: ivI.slice(-2).map(T.r), firstAbs: afterI.length ? afterI[0].abs : -1, sum: sum(afterI), pkMax: T.r(Math.max.apply(null, onI.map((o) => o.peak))), pkMin: T.r(Math.min.apply(null, onI.map((o) => o.peak))) };

        // --- (j) トラックのフェード：消したトラックは音が消え、新しい音も作らない。戻すと鳴る。音量の段差なし
        let callsB = 0;
        s = A.seq({ bpm: 120, div: 4, tracks: { b: { inst: (ev) => { callsB++; A.tone({ freq: 300, type: 'triangle', dur: ev.dur, vol: 0.3, attack: 0.01, release: 0.02, dedupe: false }); }, pat: 'x.x.x.x.', gate: 1.9 } } });
        await T.capStart();
        s.start();
        await T.sleep(1000);
        const tOff = T.capNow();
        s.fade('b', 0, 0.1);
        await T.sleep(500);
        const c1 = callsB;
        await T.sleep(700);
        const c2 = callsB, tOn = T.capNow();
        s.fade('b', 1, 0.1);
        await T.sleep(1000);
        const c3 = callsB, tEnd = T.capNow();
        s.stop(0.05);
        await T.sleep(300);
        await T.capStop();
        out.j = { on1: T.r(T.level(tOff - 0.5, tOff - 0.05).peak), off: T.level(tOff + 0.2, tOn - 0.05).peak, on2: T.r(T.level(tOn + 0.5, tEnd - 0.05).peak), madeWhileOff: c2 - c1, madeAfterOn: c3 - c2,
          maxStep: T.maxStep(tOff - 0.3, tEnd - 0.05), sineStep: 2 * Math.PI * 300 / T.last.sr * T.level(tOff - 0.5, tOff - 0.05).peak * 1.3 };

        // --- (h) pauseAll / resumeAll、レイヤー、止めたあとの後始末
        const bgm = A.seq(GAME.bgmDef()); bgm.log = []; bgm.setLevel(0, 0);
        bgm.start();
        await T.sleep(700);
        const made0 = A.stats().made;
        await T.sleep(1000);
        const perSecL0 = A.stats().made - made0;
        bgm.setLevel(4, 0.1);
        await T.sleep(300);
        const made1 = A.stats().made;
        await T.sleep(1000);
        const perSecL4 = A.stats().made - made1;
        bgm.setLevel(0, 0.1);
        await T.sleep(500);
        const made2 = A.stats().made;
        await T.sleep(1000);
        const perSecBack = A.stats().made - made2;
        A.pauseAll();
        const n1 = bgm.log.length;
        await T.sleep(600);
        const n2 = bgm.log.length, pausedFlag = bgm.paused;
        A.resumeAll();
        await T.sleep(600);
        const n3 = bgm.log.length;
        const stPlaying = A.stats();
        bgm.stop(0.2);
        await T.sleep(1800);
        out.h = { perSecL0, perSecL4, perSecBack, heldWhilePaused: n2 - n1, pausedFlag, afterResume: n3 - n2, seqsPlaying: stPlaying.seqs, after: A.stats(), sum: sum(bgm.log) };
        out.warns = T.warns.slice();
        return out;
      });
      const A5 = r.a;
      check('5.1 実機 10 秒：ステップの抜け・二重・遅れなし', A5.gaps === 0 && A5.dups === 0 && A5.late === 0 && A5.early === 0 && A5.badD === 0 && A5.n >= 78 && A5.n <= 83 && A5.skipped === 0,
        A5.n + ' ステップ, 抜け ' + A5.gaps + ' 二重 ' + A5.dups + ' 遅れ ' + A5.late + ', 先読み ' + A5.minLead + '〜' + A5.maxLead + 's');
      check('5.2 実機 10 秒：録音したクリックが 0.5 秒おきにちょうど 1 回ずつ', A5.clicks >= 18 && A5.clicks <= 21 && A5.ivMin > 0.498 && A5.ivMax < 0.502 && A5.pkMax < A5.pkMin * 1.15,
        A5.clicks + ' 回, 間隔 ' + A5.ivMin + '〜' + A5.ivMax + 's, 大きさ ' + A5.pkMin + '〜' + A5.pkMax);
      check('5.3 position() が今の位置を返す', A5.pos && A5.pos.abs >= 76 && A5.pos.phase >= 0 && A5.pos.phase <= 1, JSON.stringify(A5.pos));
      check('5.4 stop() のあとは無音', A5.tail < 0.003, 'peak ' + A5.tail);
      check('5.5 オフライン 10 秒：80 ステップ・クリック 20 回・間隔ちょうど 0.5 秒', r.b.n === 80 && r.b.gaps === 0 && r.b.dups === 0 && r.b.clicks === 20 && Math.abs(r.b.ivMin - 0.5) < 0.0001 && Math.abs(r.b.ivMax - 0.5) < 0.0001,
        r.b.n + ' ステップ, ' + r.b.clicks + ' 回, 間隔 ' + r.b.ivMin.toFixed(5) + '〜' + r.b.ivMax.toFixed(5));
      check('5.6 テンポ変更がなめらか（段階的に速くなる）', Math.abs(r.c.first - 0.125) < 1e-6 && Math.abs(r.c.last - 60 / 180 / 4) < 1e-6 && r.c.mono && r.c.distinct >= 5 && r.c.sum.gaps === 0 && r.c.sum.dups === 0,
        'ステップ長 ' + r.c.first.toFixed(4) + ' → ' + r.c.last.toFixed(4) + 's, 途中 ' + r.c.distinct + ' 段階');
      check('5.7 パターン：intro → a（next）→ b（小節の頭で切替）', r.d.order === 'intro>a>b' && r.d.starts[1] === 16 && (r.d.starts[2] - 16) % 16 === 0 && r.d.stepsAtSwitch.every((x) => x === 0) && r.d.sum.gaps === 0,
        r.d.order + ' 切替位置 ' + r.d.starts.join(','));
      check('5.8 一時停止中はスケジュールしない・無音。再開で続きから', r.e.nHeld === r.e.nPause && r.e.total > r.e.nHeld && r.e.sum.gaps === 0 && r.e.sum.dups === 0 && r.e.sum.late === 0 && r.e.mid < 0.003 && r.e.before > 0.2 && r.e.afterLv > 0.2 && r.e.jump > 0.75,
        '停止中 +' + (r.e.nHeld - r.e.nPause) + ' ステップ, 停止中の音量 ' + r.e.mid + ', 再開後 ' + r.e.afterLv);
      check('5.9 処理落ち 0.7 秒：過去の音をまとめて鳴らさず、拍の位置を保つ', r.f.skipped >= 3 && r.f.sum.late === 0 && r.f.sum.dups === 0 && r.f.ivMin > 0.49 && r.f.offGrid === 0 && r.f.pkMax < 0.7,
        '飛ばした ' + r.f.skipped + ' ステップ, クリック ' + r.f.clicks + ' 回, 間隔 ' + r.f.ivMin + '〜' + r.f.ivMax + 's');
      check('5.9b 処理落ち 0.15 秒 ×4：先読み（0.2 秒）の中なので、拍が 1 つも抜けない・ずれない', r.f2.skipped === 0 && r.f2.clicks >= 8 && r.f2.ivMin > 0.248 && r.f2.ivMax < 0.252 && r.f2.sum.gaps === 0 && r.f2.sum.dups === 0,
        '飛ばした ' + r.f2.skipped + ' ステップ, クリック ' + r.f2.clicks + ' 回, 間隔 ' + r.f2.ivMin + '〜' + r.f2.ivMax + 's');
      check('5.10 画面が隠れたら suspend、戻ったら running', r.g.stHidden === 'suspended' && r.g.stShown === 'running', r.g.stHidden + ' → ' + r.g.stShown);
      check('5.11 隠れているあいだ：時刻が止まり、何もスケジュールせず、効果音も捨てる', r.g.frozen < 0.02 && r.g.scheduledWhileHidden === 0 && r.g.madeWhileHidden === 0, '時刻の進み ' + r.g.frozen + 's');
      check('5.12 復帰後：まとめて鳴らない（間隔がずっと 0.5 秒、大きさも同じ）', r.g.offCount <= 1 && r.g.offMax < 0.015 && r.g.clicks >= 5 && r.g.pkMax < r.g.pkMin * 1.15 && r.g.sum.late === 0 && r.g.sum.dups === 0 && r.g.skipped === 0,
        'クリック ' + r.g.clicks + ' 回, 間隔 ' + r.g.ivMin + '〜' + r.g.ivMax + 's, 大きさ ' + r.g.pkMin + '〜' + r.g.pkMax + ', 遅れ ' + r.g.sum.late + ' 二重 ' + r.g.sum.dups + ' 飛ばし ' + r.g.skipped);
      check('5.17 止めてすぐ再開しても、二重に鳴らない（頭から、0.5 秒おき）', r.i.seqs === 1 && r.i.firstAbs === 0 && r.i.sum.dups === 0 && r.i.sum.gaps === 0 && r.i.ivMin > 0.1 && r.i.tail.every((x) => Math.abs(x - 0.5) < 0.002) && r.i.pkMax < r.i.pkMin * 1.15,
        'クリック ' + r.i.clicks + ' 回, いちばん短い間隔 ' + r.i.ivMin + 's, 再開後の間隔 ' + r.i.tail.join(' ') + 's, 大きさ ' + r.i.pkMin + '〜' + r.i.pkMax);
      check('5.18 トラックのフェード：消すと無音になり新しい音も作らない。戻すと鳴る。段差なし', r.j.on1 > 0.2 && r.j.off < 0.003 && r.j.on2 > 0.2 && r.j.madeWhileOff === 0 && r.j.madeAfterOn >= 3 && r.j.maxStep < r.j.sineStep * 1.5,
        '鳴っている ' + r.j.on1 + ' → 消した ' + f3(r.j.off) + ' → 戻した ' + r.j.on2 + ' / 消えている間に作った音 ' + r.j.madeWhileOff + ' / 最大の段差 ' + r.j.maxStep.toFixed(4) + '（波そのものの上限 ' + r.j.sineStep.toFixed(4) + '）');
      check('5.13 レイヤーを上げると声が増え、下げると戻る', r.h.perSecL4 > r.h.perSecL0 * 1.8 && r.h.perSecBack <= r.h.perSecL0 + 2, '1 秒あたりの声 L0=' + r.h.perSecL0 + ' L4=' + r.h.perSecL4 + ' L0=' + r.h.perSecBack);
      check('5.14 pauseAll / resumeAll', r.h.heldWhilePaused === 0 && r.h.pausedFlag === true && r.h.afterResume > 0 && r.h.sum.dups === 0 && r.h.sum.late === 0, '停止中 +' + r.h.heldWhilePaused + ', 再開後 +' + r.h.afterResume);
      check('5.15 止めたあと：声もシーケンサも残らない', r.h.seqsPlaying === 1 && r.h.after.seqs === 0 && r.h.after.voices === 0 && r.h.after.nodes === 0, 'voices=' + r.h.after.voices + ' nodes=' + r.h.after.nodes + ' seqs=' + r.h.after.seqs);
      check('5.16 警告なし', r.warns.filter((w) => w.indexOf('[KG.Audio]') >= 0).length === 0, r.warns.join(' | ').slice(0, 200));
      await page.context().close();
    }

    // ==================================================================
    if (run(6)) {
      section(6, '1000 回鳴らしたあとの後始末');
      const page = await newPage();
      // ブラウザ側の実ノード数（DevTools の WebAudio ドメイン）。コンテキストを作る前から数える。
      // 数えるのは実機コンテキストのノードだけ（デモ画面の波形の絵に使ったオフライン用は、ブラウザが持ち続けるので除く）
      const cdp = await page.context().newCDPSession(page);
      const alive = new Map(), realtime = new Set();
      const liveNodes = () => { let n = 0; for (const c of alive.values()) if (realtime.has(c)) n++; return n; };
      let cdpOk = true;
      try {
        cdp.on('WebAudio.contextCreated', (e) => { if (e.context.contextType === 'realtime') realtime.add(e.context.contextId); });
        cdp.on('WebAudio.audioNodeCreated', (e) => alive.set(e.node.nodeId, e.node.contextId));
        cdp.on('WebAudio.audioNodeWillBeDestroyed', (e) => alive.delete(e.nodeId));
        await cdp.send('WebAudio.enable');
      } catch (e) { cdpOk = false; }
      await page.touchscreen.tap(590, 410);
      await page.waitForFunction(() => KG.Audio.ready, null, { timeout: 5000 });
      await sleep(600);
      const gc = async () => { try { await cdp.send('HeapProfiler.collectGarbage'); } catch (e) {} await sleep(250); };
      const heap = async () => { try { return (await cdp.send('Runtime.getHeapUsage')).usedSize; } catch (e) { return 0; } };
      const burst = () => page.evaluate(async () => {
        const A = KG.Audio, T = window.__T;
        const kinds = [
          (i) => A.tone({ freq: 200 + (i % 40) * 20, dur: 0.05 }),
          (i) => A.noise({ release: 0.08, filter: { type: 'bandpass', freq: 500 + (i % 30) * 100, slideTo: 4000 } }),
          (i) => A.note(60 + (i % 24), { preset: 'bell', reverb: 0.2, echo: 0.1 }),
          (i) => A.tone({ freq: 150 + (i % 50) * 9, type: 'sawtooth', unison: 3, width: 0.5, vibrato: 20, filter: { freq: 500, peak: 3000 }, pan: (i % 5 - 2) / 2, dur: 0.06 }),
          (i) => A.kick(), (i) => A.snare(), (i) => A.clap(),
          (i) => GAME.hit(i % 12),
          (i) => A.tone({ freq: 300 + i, dur: 3 }).stop(0.02),
          (i) => A.chord([60 + (i % 12), 64 + (i % 12), 67 + (i % 12)], { preset: 'pad', dur: 0.05 })
        ];
        let peakVoices = 0;
        for (let i = 0; i < 1000; i++) {             // 1 秒あたり約 330 回の呼び出しを 3 秒
          kinds[i % kinds.length](i);
          if (i % 10 === 9) { peakVoices = Math.max(peakVoices, A.stats().active); await T.sleep(30); }
        }
        const mid = A.stats();
        await T.sleep(3200);                         // 余韻が消えるまで
        return { mid: { voices: mid.voices, nodes: mid.nodes }, peakVoices, end: A.stats() };
      });
      await gc();
      const base = { nodes: liveNodes(), heap: await heap() };
      const r1 = await burst(); await gc();
      const a1 = { nodes: liveNodes(), heap: await heap() };
      const r2 = await burst(); await gc();
      const a2 = { nodes: liveNodes(), heap: await heap() };
      const r3 = await burst(); await gc();
      const a3 = { nodes: liveNodes(), heap: await heap() };
      console.log('  鳴らしている最中: 声 ' + r1.mid.voices + '（止めている最中を含む）/ ノード ' + r1.mid.nodes + ' / 同時に鳴っている声の最大 ' + r1.peakVoices);
      console.log('  エンジンの集計  : 作った声 ' + r3.end.made + ' 片づけた声 ' + r3.end.freed + ' 途中で止めた ' + r3.end.stolen + ' まとめた ' + r3.end.merged);
      console.log('  ブラウザの実ノード数（実機コンテキスト）: 開始時 ' + base.nodes + ' → 1000回後 ' + a1.nodes + ' → 2000回後 ' + a2.nodes + ' → 3000回後 ' + a3.nodes + (cdpOk ? '（バスやリバーブなど常設のノードだけが残る）' : '（取得できず）'));
      console.log('  JS ヒープ: ' + [base, a1, a2, a3].map((x) => (x.heap / 1048576).toFixed(2) + 'MB').join(' → '));
      check('6.1 鳴り終わると声が 0、声のノードも 0（1000 / 2000 / 3000 回後）', [r1, r2, r3].every((r) => r.end.voices === 0 && r.end.nodes === 0), [r1, r2, r3].map((r) => 'voices=' + r.end.voices + ' nodes=' + r.end.nodes).join(' / '));
      check('6.2 作った声と片づけた声の数が合う', r3.end.made === r3.end.freed && r3.end.made > 1500, 'made=' + r3.end.made + ' freed=' + r3.end.freed);
      // 常設のノード：バス・リミッタ・リバーブ・エコー（21）＋こもらせる口（3 ノード × 5 か所：全体・sfx・bgm・sfx のリバーブ／エコー行き）
      check('6.3 ブラウザの実ノード数が増え続けない（常設の 45 個未満のまま）', cdpOk && a1.nodes > 0 && a1.nodes < 45 && a3.nodes <= a1.nodes && a2.nodes <= a1.nodes, a1.nodes + ' → ' + a2.nodes + ' → ' + a3.nodes);
      check('6.4 JS ヒープが増え続けない（2000 回ぶんで +1MB 未満）', a3.heap - a1.heap < 1048576, '+' + ((a3.heap - a1.heap) / 1024).toFixed(0) + 'KB');
      check('6.5 鳴らしている最中も、同時の声は上限（28）まで', r1.peakVoices <= 28 && r2.peakVoices <= 28 && r3.peakVoices <= 28, '最大 ' + [r1, r2, r3].map((r) => r.peakVoices).join(', '));
      await page.context().close();
    }

    // ==================================================================
    if (run(7)) {
      section(7, 'そのほか');
      const page = await unlocked();
      const r = await page.evaluate(async () => {
        const A = KG.Audio, T = window.__T, out = { errors: [] };
        out.midi = [A.midi('C4'), A.midi('A4'), A.midi('F#3'), A.midi('Bb2'), A.midi('C-1'), A.midi(72), A.midi('c5')];
        out.freq = [A.freq('A4'), A.freq('A5'), A.freq(60)];
        out.degree = [0, 1, 4, 5, 7, -1].map((d) => A.degree('C4', 'pentatonic', d));
        out.ladder = []; for (let i = 0; i < 24; i++) out.ladder.push(A.ladder(i, { root: 'C5', scale: 'pentatonic', octaves: 2 }));
        out.chord = A.chordNotes('C4', 'maj7');
        // 変な引数でも落ちない
        const tryIt = (name, fn) => { try { fn(); } catch (e) { out.errors.push(name + ': ' + e.message); } };
        tryIt('NaN', () => A.tone({ freq: NaN }));
        tryIt('neg', () => A.tone({ freq: -5, vol: -1 }));
        tryIt('huge', () => A.tone({ freq: 1e9, slideTo: 1e9, filter: { freq: 1e9, peak: 1e9 } }));
        tryIt('str', () => A.tone({ freq: '440', vol: 'x', dur: null }));
        tryIt('empty', () => { A.tone(); A.noise(); A.note(); A.chord([]); A.arp([], 0.1); });
        tryIt('badname', () => A.note('zzz'));
        tryIt('badtype', () => A.tone({ freq: 300, type: 'nope' }));
        tryIt('badpreset', () => A.note('C4', 'nope'));
        tryIt('zero', () => A.tone({ freq: 300, dur: 0, attack: 0, release: 0, decay: 0, sustain: 0 }));
        tryIt('fm0', () => A.tone({ freq: 300, fm: { ratio: 0, index: 0, decay: 0.1 } }));
        tryIt('past', () => A.tone({ freq: 300, at: -5 }));
        tryIt('seq empty', () => { const s = A.seq(); s.start(); s.setLevel(2); s.setPattern('x'); s.mute('nope', true); s.stop(); });
        let badSeq = null;
        tryIt('seq bad', () => { badSeq = A.seq({ bpm: -3, tracks: { a: { inst: 'nope', notes: 'C4 ? - zz . x' }, b: { inst: () => { throw new Error('inst failed'); }, pat: 'x' } } }); badSeq.start(); });
        await T.sleep(250);
        out.seqWarned = T.warns.filter((w) => w.indexOf('inst failed') >= 0).length;
        out.liveSeqs = A.stats().seqs;
        tryIt('seq stop', () => badSeq.stop(0.02));
        tryIt('stopAll', () => A.stopAll(0.02));
        await T.sleep(600);
        out.quiet = A.stats();

        // 音量変更・ミュートがなめらか（段差がない）
        await T.capStart();
        A.tone({ freq: 440, vol: 0.3, dur: 1.5, attack: 0.02, release: 0.02, dedupe: false });
        await T.sleep(400); A.setVolume({ sfx: 0.5 });
        await T.sleep(400); A.mute(true);
        await T.sleep(300); A.mute(false); A.setVolume({ sfx: 1 });
        await T.sleep(500);
        await T.capStop();
        out.vol = { full: T.level(0.15, 0.35).peak, half: T.level(0.6, 0.75).peak, muted: T.level(0.95, 1.05).peak, back: T.level(1.25, 1.4).peak, maxStep: T.maxStep(0.1, 1.45) };
        // 440Hz・振幅 a のサインの「となりあうサンプルの差」の上限は 2π·440/sr·a
        out.vol.sineStep = 2 * Math.PI * 440 / T.last.sr * out.vol.full;

        // duck：BGM バスだけが一瞬下がって戻る（効果音バスは変わらない）
        out.duck = {};
        for (const bus of ['bgm', 'sfx']) {
          await T.capStart();
          A.tone({ freq: 330, vol: 0.2, dur: 1.4, bus: bus, dedupe: false });
          await T.sleep(400);
          const tDuck = T.capNow();
          A.duck(0.7, 0.4);
          await T.sleep(1200);
          await T.capStop();
          out.duck[bus] = { before: T.level(tDuck - 0.2, tDuck - 0.05).rms, low: T.level(tDuck + 0.05, tDuck + 0.11).rms, after: T.level(tDuck + 0.6, tDuck + 0.8).rms, maxStep: T.maxStep(tDuck - 0.2, tDuck + 0.8), sineStep: 2 * Math.PI * 330 / T.last.sr * T.level(tDuck - 0.2, tDuck - 0.05).peak };
        }

        // 伸ばした音を途中で止める
        await T.capStart();
        const v = A.tone({ freq: 500, vol: 0.3, dur: 5, dedupe: false });
        await T.sleep(300);
        const during = A.stats().voices;
        v.stop(0.05);
        await T.sleep(400);
        await T.capStop();
        out.stop = { during, after: A.stats().voices, lvBefore: T.level(0.1, 0.25).peak, lvAfter: T.level(0.5, 0.65).peak };

        // 実機とオフラインで同じ音になっているか（ヒット音の大きさの形をくらべる）
        await T.capStart();
        await T.sleep(100);
        GAME.hit(0);
        await T.sleep(900);
        await T.capStop();
        const on = T.onsets(T.last.d, T.last.sr, 0.02, 0.05)[0];
        const t0 = on ? on.t : 0;
        const live = [0, 1, 2, 3].map((i) => T.level(t0 + i * 0.05, t0 + (i + 1) * 0.05).rms);
        const off = A.measure(await A.render({ dur: 1 }, () => GAME.hit(0)));
        const o0 = Math.round(off.start * 100);
        const offE = [0, 1, 2, 3].map((i) => { let q = 0; for (let j = 0; j < 5; j++) q += Math.pow(off.env[o0 + i * 5 + j] || 0, 2); return Math.sqrt(q / 5); });
        out.cmp = { live: live.map(T.r), off: offE.map(T.r), livePeak: T.r(T.level(t0, t0 + 0.5).peak), offPeak: T.r(off.peak) };

        // まとめるのは出力先が同じ声どうしだけ（効果音のキックと BGM のキックは別）
        {
          const st = {};
          await A.render({ dur: 0.5, stats: st }, () => { A.kick(); A.kick(); A.kick({ bus: 'bgm' }); A.kick({ bus: 'bgm' }); });
          out.busMerge = { made: st.made, merged: st.merged };
        }
        // 高さ・長さが同じでも音色がちがえば別の音（まとめない）
        {
          const st = {};
          await A.render({ dur: 0.5, stats: st }, () => { A.note('C5', 'bell'); A.note('C5', 'marimba'); A.note('C5', 'chime'); A.note('C5', 'bell'); });
          out.presetMerge = { made: st.made, merged: st.merged };
        }
        // 実機用に作ったシーケンサを render の中で start すると、いまの設定の写しがオフラインで鳴る（実機側は鳴らない）
        {
          const live = A.seq(GAME.bgmDef()); live.setLevel(0, 0);
          const seqsBefore = A.stats().seqs;
          const l0 = A.measure(await A.render({ dur: 2 }, () => live.start()));
          live.setLevel(4, 0);
          const l4 = A.measure(await A.render({ dur: 2 }, () => live.start()));
          out.offSeq = { l0: l0.rms, l4: l4.rms, livePlaying: live.playing, waiting: live.waiting, seqs: A.stats().seqs - seqsBefore };
        }
        // jitter：鳴らすたびに高さがすこし変わる（ゼロ交差の数で確かめる）
        {
          const zc = async () => { const d = (await A.render({ dur: 0.3 }, () => { A.tone({ freq: 100, dur: 0.01, vol: 0.001 }); A.tone({ freq: 1000, dur: 0.2, vol: 0.3, jitter: 200, dedupe: false }); A.tone({ freq: 1000, dur: 0.2, vol: 0.3, jitter: 0, dedupe: false, pan: -1, tag: 'x' }); })); const R = d.getChannelData(1); let n = 0; for (let i = 4410; i < 8820; i++) if (R[i - 1] < 0 && R[i] >= 0) n++; return n; };
          out.jitter = await zc();       // 右チャンネルは jitter つきの音だけ。0.1 秒ぶんの波の数 ≒ 周波数/10
        }
        // drive：ひずませても音量はだいたい同じ、波形は変わる
        {
          const clean = A.measure(await A.render({ dur: 0.5 }, () => A.tone({ freq: 110, type: 'sine', dur: 0.3, vol: 0.3 })));
          const dirty = A.measure(await A.render({ dur: 0.5 }, () => A.tone({ freq: 110, type: 'sine', dur: 0.3, vol: 0.3, drive: 0.8 })));
          const nz0 = A.measure(await A.render({ dur: 0.5 }, () => A.noise({ dur: 0.3, vol: 0.3, filter: 800 })));
          const nz1 = A.measure(await A.render({ dur: 0.5 }, () => A.noise({ dur: 0.3, vol: 0.3, filter: 800, drive: 1 })));
          out.drive = { clean: clean.rms, dirty: dirty.rms, peak: dirty.peak, nz0: nz0.rms, nz1: nz1.rms, nzPeak: nz1.peak };
        }
        // render の fn が例外を投げたら reject（描画先は元に戻る）
        out.reject = await A.render({ dur: 0.1 }, () => { throw new Error('boom'); }).then(() => 'resolved', (e) => 'rejected:' + e.message);
        out.afterReject = A.ready && A.now() > 1;
        // 大事な音（priority）は、あふれても先には切られない。stopAll は効果音だけ止める
        {
          for (let i = 0; i < 27; i++) A.tone({ freq: 300 + i * 20, dur: 2, vol: 0.01 });
          const vip = A.tone({ freq: 1234, dur: 2, vol: 0.01, priority: 0.5 });
          for (let i = 0; i < 40; i++) A.tone({ freq: 2000 + i * 20, dur: 2, vol: 0.01 });
          const music = A.tone({ freq: 99, dur: 2, vol: 0.01, bus: 'bgm', priority: 1 });
          out.vipAlive = vip.dead === false;
          A.stopAll(0.02);
          out.afterStopAll = { vip: vip.dead, music: music.dead };
          music.stop(0.02);
          await T.sleep(200);
          out.cleaned = A.stats().voices;
        }
        // スウィング・音の長さ・移調・拍に合わせる
        {
          const mk = (extra) => A.seq(Object.assign({ bpm: 120, div: 4, tracks: { c: { inst: (ev) => { got.push({ t: ev.time, midi: ev.midi, dur: ev.dur, vel: ev.vel }); }, notes: 'C4 D4! E4? C4+G4 - . .' } } }, extra));
          let got = [];
          await A.render({ dur: 1 }, () => mk({ swing: 0.5, transpose: 2 }).start());
          const b0 = got[0].t;
          out.seqEv = got.slice(0, 5).map((g) => [T.r(g.t - b0), g.midi, T.r(g.dur), g.vel]);
          const s = mk({}); got = [];
          s.start();
          await T.sleep(300);
          const nb = s.nextTime(4), pos = s.position(), nowT = A.now();
          await T.sleep(700);
          const beats = s.marks.filter((m) => m && m.step % 4 === 0).map((m) => m.t);
          out.nextTime = { ahead: T.r(nb - nowT), onBeat: beats.some((t) => Math.abs(t - nb) < 1e-6), pos: !!pos };
          s.stop(0.02);
          await T.sleep(200);
        }

        // 鳴らすまでの遅れ：頼んだその場で予約され、置かれる時刻は「いま＋3ms」（タイマーや Promise をはさんでいない）
        {
          const leads = [];
          for (let i = 0; i < 20; i++) { const t = A.now(), v = A.tone({ freq: 2000 + i * 50, vol: 0.001, dur: 0.01 }); leads.push(v.t0 - t); await T.sleep(7); }
          const m0 = A.stats().made; A.hit({ combo: 1 }); A.key(0); A.miss();
          leads.sort((a, b) => a - b);
          out.lead = { min: leads[0], med: leads[10], max: leads[19], q: 128 / A.stats().sampleRate, syncMade: A.stats().made - m0 };
        }
        // アタックの頭が欠けない：同じ音を 100 回、描画の区切りとばらばらのタイミングで鳴らし、立ち上がりの長さをくらべる。
        // （「いま」ちょうどに置くと、5〜9% の回で頭が欠けて 3.6ms → 0.2ms になる。＝毎回ちがうプチッという音になる）
        {
          await T.sleep(1500);           // 上で鳴らした音の余韻が消えるのを待つ
          await T.capStart();
          for (let i = 0; i < 100; i++) {
            for (let k = 0; k < 6; k++) A.tone({ freq: 3000 + k * 100, vol: 0.0001, dur: 0.01, dedupe: false });      // 1 回の正解で 6〜10 声を作るのと同じくらいの手間
            A.tone({ freq: 1000, type: 'sine', attack: 0.004, dur: 0.02, release: 0.02, vol: 0.3, dedupe: false });
            await T.sleep(53 + (i % 7));
          }
          await T.sleep(100);
          await T.capStop();
          const d = T.last.d, sr = T.last.sr, on = [], W = Math.round(sr * 0.03);
          let quiet = 99999;
          for (let i = 0; i < d.length - W; i++) { if (Math.abs(d[i]) > 0.004) { if (quiet > sr * 0.015) on.push(i); quiet = 0; } else quiet++; }
          const rises = on.map((i0) => { let pk = 0; for (let j = i0; j < i0 + W; j++) pk = Math.max(pk, Math.abs(d[j])); for (let j = i0; j < i0 + W; j++) if (Math.abs(d[j]) >= 0.9 * pk) return (j - i0) / sr * 1000; return -1; }).sort((a, b) => a - b);
          const med = rises[rises.length >> 1];
          out.attack = { n: rises.length, min: rises[0], med: med, max: rises[rises.length - 1], chopped: rises.filter((x) => x < med - 0.5).length };
        }
        // フェードの途中で次のフェードを重ねても段差が出ない（音量 → ミュート → 解除 → 音量を 10ms おきに）
        {
          await T.capStart();
          A.tone({ freq: 440, vol: 0.3, dur: 1.0, attack: 0.02, release: 0.02, dedupe: false });
          await T.sleep(250);
          for (let i = 0; i < 6; i++) {
            A.setVolume({ sfx: 0.2 }); await T.sleep(10);
            A.mute(true); await T.sleep(10);
            A.mute(false); await T.sleep(10);
            A.setVolume({ sfx: 1 }); await T.sleep(10);
          }
          A.duck(0.8, 0.2); await T.sleep(20); A.duck(0.5, 0.2);        // duck の重ねがけ（効果音バスなので音には出ないが、例外を出さない）
          await T.sleep(500);
          await T.capStop();
          out.cut = { maxStep: T.maxStep(0.1, 0.9), sineStep: 2 * Math.PI * 440 / T.last.sr * T.level(0.1, 0.22).peak, back: T.level(0.7, 0.9).peak, full: T.level(0.1, 0.22).peak };
        }
        // 同じ音を 10ms あとに重ねて頼む → 1 声にまとめて少し持ち上げる。その持ち上げに段差がない
        {
          const m0 = A.stats().merged;
          await T.capStart();
          A.tone({ freq: 440, vol: 0.2, dur: 0.3, attack: 0.02 });
          await T.sleep(60);
          A.tone({ freq: 440, vol: 0.2, dur: 0.3, attack: 0.02 });       // 20ms より後なので別の声
          await T.sleep(500);
          const b = await A.render({ dur: 0.5 }, () => { A.tone({ freq: 440, vol: 0.2, dur: 0.3, attack: 0.001 }); A.after(0.012, () => A.tone({ freq: 440, vol: 0.2, dur: 0.3, attack: 0.001 })); });
          await T.capStop();
          const x = b.getChannelData(0); let st = 0; for (let i = Math.floor(0.01 * b.sampleRate); i < Math.floor(0.2 * b.sampleRate); i++) st = Math.max(st, Math.abs(x[i] - x[i - 1]));
          out.boost = { maxStep: st, sineStep: 2 * Math.PI * 440 / b.sampleRate * 0.2 * 1.45 * 1.1, peak: A.measure(b).peak, liveMerged: A.stats().merged - m0 };
        }

        // BGM と効果音の音量が別々に効く
        A.setVolume({ sfx: 1, bgm: 0 });
        await T.sleep(150);
        await T.capStart();
        A.tone({ freq: 330, vol: 0.3, dur: 0.3, bus: 'bgm', dedupe: false });
        await T.sleep(450);
        A.tone({ freq: 330, vol: 0.3, dur: 0.3, bus: 'sfx', dedupe: false });
        await T.sleep(450);
        await T.capStop();
        out.bus = { bgmOff: T.level(0.1, 0.4).peak, sfxOn: T.level(0.55, 0.85).peak };
        A.setVolume({ sfx: 1, bgm: 1 });
        out.warns = T.warns.slice();
        return out;
      });
      check('7.1 音名 → MIDI 番号', JSON.stringify(r.midi) === JSON.stringify([60, 69, 54, 46, 0, 72, 72]), r.midi.join(','));
      check('7.2 MIDI 番号 → 周波数', Math.abs(r.freq[0] - 440) < 1e-9 && Math.abs(r.freq[1] - 880) < 1e-9 && Math.abs(r.freq[2] - 261.6256) < 0.001, r.freq.map((x) => x.toFixed(2)).join(','));
      check('7.3 音階の度数', JSON.stringify(r.degree) === JSON.stringify([60, 62, 69, 72, 76, 57]), r.degree.join(','));
      const lad = r.ladder, up = lad.slice(0, 11).every((v, i) => i === 0 || v > lad[i - 1]);
      check('7.4 コンボのはしご：2 オクターブ上がりきったら最後の 1 オクターブをくり返す', up && lad[0] === 72 && lad[10] === 96 && Math.max(...lad) === 96 && Math.min(...lad.slice(11)) > 84, lad.join(' '));
      check('7.5 和音', JSON.stringify(r.chord) === JSON.stringify([60, 64, 67, 71]), r.chord.join(','));
      check('7.6 変な引数でも例外を投げない', r.errors.length === 0, r.errors.join(' / '));
      check('7.7 楽器の関数が失敗しても BGM は止まらず、警告を 1 回だけ出す', r.seqWarned === 1 && r.liveSeqs === 1 && r.quiet.seqs === 0 && r.quiet.voices === 0, '警告 ' + r.seqWarned + ' 回, 止めたあとの声 ' + r.quiet.voices);
      check('7.8 setVolume(0.5) で約 1/4（2 乗）、mute で無音、戻すと元どおり', Math.abs(r.vol.half / r.vol.full - 0.25) < 0.03 && r.vol.muted < 0.003 && Math.abs(r.vol.back / r.vol.full - 1) < 0.05,
        '全開 ' + f3(r.vol.full) + ' 半分 ' + f3(r.vol.half) + ' ミュート ' + f3(r.vol.muted) + ' 戻し ' + f3(r.vol.back));
      check('7.9 音量変更・ミュートに段差がない（プチノイズなし）', r.vol.maxStep < r.vol.sineStep * 1.3, '最大の段差 ' + r.vol.maxStep.toFixed(4) + ' / サイン波そのものの上限 ' + r.vol.sineStep.toFixed(4));
      const dk = r.duck.bgm, dks = r.duck.sfx;
      check('7.10 duck(0.7)：BGM が約 3 割まで下がって戻る。段差なし', Math.abs(dk.low / dk.before - 0.3) < 0.05 && Math.abs(dk.after / dk.before - 1) < 0.05 && dk.maxStep < dk.sineStep * 1.3, '前 ' + f3(dk.before) + ' 下げ ' + f3(dk.low) + ' 後 ' + f3(dk.after));
      check('7.10b duck は効果音バスを下げない', Math.abs(dks.low / dks.before - 1) < 0.03, '前 ' + f3(dks.before) + ' 中 ' + f3(dks.low));
      check('7.11 伸ばした音を stop() で止められる', r.stop.during >= 1 && r.stop.after === 0 && r.stop.lvBefore > 0.2 && r.stop.lvAfter < 0.003, '止める前 ' + f3(r.stop.lvBefore) + ' 後 ' + f3(r.stop.lvAfter));
      const cmpOk = r.cmp.live.every((v, i) => Math.abs(v - r.cmp.off[i]) < Math.max(0.02, r.cmp.off[i] * 0.3)) && Math.abs(r.cmp.livePeak - r.cmp.offPeak) < 0.15;
      check('7.12 実機の出力とオフライン描画が同じ形（ヒット音、50ms ごと）', cmpOk, '実機 ' + r.cmp.live.join(' ') + ' peak ' + r.cmp.livePeak + ' / オフライン ' + r.cmp.off.join(' ') + ' peak ' + r.cmp.offPeak);
      check('7.13 BGM と効果音の音量が別々に効く', r.bus.bgmOff < 0.003 && r.bus.sfxOn > 0.3, 'bgm=0 のとき BGM ' + f3(r.bus.bgmOff) + ' / 効果音 ' + f3(r.bus.sfxOn));
      check('7.15 まとめるのは出力先が同じ声だけ（効果音キック×2 と BGM キック×2 → 2 組）', r.busMerge.made === 4 && r.busMerge.merged === 4, 'made=' + r.busMerge.made + ' merged=' + r.busMerge.merged);
      check('7.15b 高さ・長さが同じでも、音色がちがえばまとめない', r.presetMerge.made === 3 && r.presetMerge.merged === 1, 'made=' + r.presetMerge.made + ' merged=' + r.presetMerge.merged);
      check('7.15c 実機用のシーケンサも render の中で鳴らせる（設定の写し。実機側は動かない）', r.offSeq.l0 > 0.02 && r.offSeq.l4 > r.offSeq.l0 * 1.1 && !r.offSeq.livePlaying && !r.offSeq.waiting && r.offSeq.seqs === 0, 'L0 rms ' + f3(r.offSeq.l0) + ' / L4 rms ' + f3(r.offSeq.l4));
      check('7.15d jitter：高さが指定の幅の中でずれる（1000Hz ±200 セント → 89〜112 波 / 0.1 秒、ちょうど 100 ではない）', r.jitter >= 88 && r.jitter <= 113 && r.jitter !== 100, r.jitter + ' 波');
      const dB = (a, b) => 20 * Math.log10(a / b);
      // 大きい音（サイン）はほぼ同じ大きさのまま。小さい音（しぼったノイズ）は持ち上がるが、vol=0.3 ぶんのピーク（0.3×1.45）は超えない
      check('7.16 drive：サインは ±3dB 以内、しぼったノイズは持ち上がるが vol を超えない', Math.abs(dB(r.drive.dirty, r.drive.clean)) < 3 && r.drive.dirty !== r.drive.clean && r.drive.nz1 > r.drive.nz0 && r.drive.peak < 0.45 && r.drive.nzPeak < 0.45,
        'サイン ' + dB(r.drive.dirty, r.drive.clean).toFixed(1) + 'dB, ノイズ +' + dB(r.drive.nz1, r.drive.nz0).toFixed(1) + 'dB（peak ' + f3(r.drive.nzPeak) + '）');
      check('7.17 render：fn が例外を投げたら reject し、実機の再生には影響しない', r.reject === 'rejected:boom' && r.afterReject, r.reject);
      check('7.18 priority の高い音はあふれても残る。stopAll は効果音だけ止める', r.vipAlive && r.afterStopAll.vip === true && r.afterStopAll.music === false && r.cleaned === 0, JSON.stringify(r.afterStopAll) + ' 残り ' + r.cleaned);
      // 'C4 D4! E4? C4+G4 - . .'（bpm120・16分＝0.125s、swing 0.5、transpose +2）
      const ev = r.seqEv, exp = [[0, 62, 0.113, 1], [0.188, 64, 0.113, 1.3], [0.25, 66, 0.113, 0.6], [0.438, 62, 0.225, 1], [0.438, 69, 0.225, 1]];
      const evOk = ev.length === 5 && ev.every((e, i) => Math.abs(e[0] - exp[i][0]) < 0.002 && e[1] === exp[i][1] && Math.abs(e[2] - exp[i][2]) < 0.002 && e[3] === exp[i][3]);
      check('7.19 パターンの読み方：強弱・和音・のばし・スウィング・移調', evOk, JSON.stringify(ev));
      check('7.20 nextTime(4) が次の拍の頭を返す', r.nextTime.ahead > 0 && r.nextTime.ahead <= 0.51 && r.nextTime.onBeat && r.nextTime.pos, r.nextTime.ahead + 's 先');
      // 検査が「いま」を読んでからエンジンが読むまでの間に描画が 1 区切り進むと、そのぶん（2.7〜2.9ms）大きく見える。中央値で見る
      check('7.21 鳴らすまでの遅れ：頼んだその場で、いま＋3ms に置く', r.lead.min >= 0.0029 && r.lead.med <= 0.0031 && r.lead.max <= 0.0031 + 2 * r.lead.q && r.lead.syncMade >= 9,
        '置いた時刻 − いま = ' + (r.lead.min * 1000).toFixed(2) + 'ms（中央 ' + (r.lead.med * 1000).toFixed(2) + 'ms、最大 ' + (r.lead.max * 1000).toFixed(2) + 'ms）/ hit・key・miss を呼んだその場で作られた声 ' + r.lead.syncMade);
      // 3ms 先に置くことで、描画が 1 区切り進んでも欠けない。2 区切りぶん遅れたとき（この機械が混んでいると 0〜2%）だけ欠ける。
      // 「いま」ちょうどに置くと 5〜9% が欠ける（置く先を 0 にして測った値）
      check('7.22 アタックの頭がほぼ欠けない（同じ音 100 回のうち、立ち上がりが短くなったのは 4 回以下）', r.attack.n >= 95 && r.attack.chopped <= 4 && r.attack.med > 3 && r.attack.max < r.attack.med + 0.3,
        r.attack.n + ' 回の立ち上がり 中央 ' + r.attack.med.toFixed(2) + 'ms / 欠けた ' + r.attack.chopped + ' 回（最小 ' + r.attack.min.toFixed(2) + 'ms、最大 ' + r.attack.max.toFixed(2) + 'ms）');
      check('7.23 フェードの途中に次のフェードを重ねても段差がない', r.cut.maxStep < r.cut.sineStep * 1.3 && Math.abs(r.cut.back / r.cut.full - 1) < 0.05, '最大の段差 ' + r.cut.maxStep.toFixed(4) + ' / サイン波そのものの上限 ' + r.cut.sineStep.toFixed(4) + ' / 戻ったあとの大きさ ' + f3(r.cut.back));
      check('7.24 同じ音をまとめるときの持ち上げに段差がない（20ms より離れていれば別の声）', r.boost.maxStep < r.boost.sineStep * 1.3 && r.boost.peak > 0.29 && r.boost.liveMerged === 0, '最大の段差 ' + r.boost.maxStep.toFixed(4) + ' / 上限 ' + r.boost.sineStep.toFixed(4) + ' / peak ' + f3(r.boost.peak));
      const unexpected = r.warns.filter((w) => w.indexOf('[KG.Audio]') >= 0 && w.indexOf('inst failed') < 0 && w.indexOf('音名が読めません') < 0);
      check('7.14 想定外の警告なし', unexpected.length === 0, unexpected.join(' | ').slice(0, 300));
      await page.context().close();
    }

    // ==================================================================
    if (run(8)) {
      section(8, '実戦の負荷（BGM 全レイヤー ＋ 毎秒 1〜3 問の正解、1 問 5〜10 音）');
      // (a) オフラインで 60 秒。step つきの描画なので、実機と同じ「その場で予約 → 鳴り終わったら片づけ」の動きになる
      const page = await newPage();
      const scen = (o) => page.evaluate(async (o) => {
        const A = KG.Audio, st = {}, evs = [];
        let t = 0.5, i = 0, seed = 12345;
        const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
        while (t < 59) {                                          // 答えは 1〜3 けた（キーの間 0.12 秒）、正解のあと gap 秒で次の問題
          const digits = 1 + Math.floor(rnd() * 3), combo = i % 14, n = i, pw = 0.3 + 0.7 * rnd();
          for (let d = 0; d < digits; d++) evs.push([t + d * 0.12, () => A.key(d)]);
          evs.push([t + digits * 0.12, () => A.hit({ kind: n % 3 ? 'punch' : 'slash', combo: combo, power: pw })]);
          if (n % 10 === 9) evs.push([t + digits * 0.12 + 0.1, () => GAME.explosion()]);
          if (n % 25 === 24) evs.push([t + digits * 0.12 + 0.2, () => GAME.fanfare()]);
          if (n % 7 === 6) evs.push([t + digits * 0.12 + 0.3, () => A.miss()]);
          t += digits * 0.12 + o.gap; i++;
        }
        evs.sort((a, b) => a[0] - b[0]);
        let k = 0, maxNodes = 0, maxVoices = 0, eng = null;
        const t0 = performance.now();
        const buf = await A.render({ dur: 60, step: 0.025, stats: st, onStep: (now) => {
          while (k < evs.length && evs[k][0] <= now) evs[k++][1]();
        } }, () => { const s = A.seq(GAME.bgmDef()); s.setLevel(4, 0); s.start(); });
        const ms = performance.now() - t0, m = A.measure(buf), d = buf.getChannelData(0);
        let hot = 0; for (let j = 0; j < d.length; j++) if (Math.abs(d[j]) > 0.93) hot++;
        return { answers: i, perSec: i / 58.5, sounds: evs.length, ms: ms, peak: m.peak, rms: m.rms, nan: m.nan, hot: hot / d.length, st: st };
      }, o);
      const L1 = await scen({ gap: 0.25 }), L2 = await scen({ gap: 0.09 });
      for (const [nm, L] of [['ふつう', L1], ['速い子', L2]]) {
        console.log('  ' + nm + '：60 秒で正解 ' + L.answers + ' 回（毎秒 ' + L.perSec.toFixed(1) + ' 問）。作った声 ' + L.st.made + '（BGM ぶん約 1480 声を除くと 1 問あたり ' + ((L.st.made - 1480) / L.answers).toFixed(1) + ' 声）/ 片づけた ' + L.st.freed +
          ' / 途中で止めた ' + L.st.stolen + ' / あきらめた ' + L.st.dropped + ' / 同時の最大 効果音 ' + L.st.maxSfx + '・BGM ' + L.st.maxBgm + ' / 終わりに残った声 ' + L.st.voices + '・ノード ' + L.st.nodes +
          '\n      出力 peak ' + f3(L.peak) + ' rms ' + f3(L.rms) + ' / 描画 ' + (L.ms / 1000).toFixed(1) + ' 秒（実時間の ' + (L.ms / 600).toFixed(1) + '%。うち予約の JS ' + Math.round(L.st.jsMs) + 'ms＝1 声あたり ' + (L.st.jsMs / L.st.made).toFixed(3) + 'ms）');
      }
      check('8.1 60 秒（毎秒 2 問）：同時発音が上限の中におさまり、途中で止めた声・あきらめた声がない', L1.st.maxSfx <= 28 && L1.st.maxBgm <= 20 && L1.st.stolen === 0 && L1.st.dropped === 0 && L1.answers >= 100, '同時の最大 効果音 ' + L1.st.maxSfx + '/28・BGM ' + L1.st.maxBgm + '/20');
      check('8.2 60 秒（毎秒 3 問）：上限の中。止めた声は 1% 未満', L2.st.maxSfx <= 28 && L2.st.maxBgm <= 20 && L2.st.stolen <= L2.st.made * 0.01 && L2.st.dropped === 0 && L2.perSec > 2.7, '同時の最大 効果音 ' + L2.st.maxSfx + '/28・BGM ' + L2.st.maxBgm + '/20、止めた ' + L2.st.stolen + ' / ' + L2.st.made);
      check('8.3 鳴り終わった声は片づく（ended での disconnect）：60 秒ぶん作って、残るのは尾を引いている数声だけ', [L1, L2].every((L) => L.st.made > 2000 && L.st.made - L.st.freed === L.st.voices && L.st.voices <= 30 && L.st.nodes <= 150),
        [L1, L2].map((L) => '作った ' + L.st.made + ' 片づけた ' + L.st.freed + ' 残り ' + L.st.voices + ' 声・' + L.st.nodes + ' ノード').join(' / '));
      check('8.4 出力が割れない（ピーク < 1.0、0.93 を超えるサンプルは 0.1% 未満）', [L1, L2].every((L) => L.peak < 1 && L.hot < 0.001 && L.nan === 0 && L.rms > 0.08), [L1, L2].map((L) => 'peak ' + f3(L.peak) + ' 0.93 超 ' + (L.hot * 100).toFixed(3) + '%').join(' / '));
      check('8.5 描画にかかる時間が実時間の 50% 未満（この機械で。iPad での余裕の目安）', L1.ms < 30000 && L2.ms < 30000, (L1.ms / 600).toFixed(1) + '% / ' + (L2.ms / 600).toFixed(1) + '%');
      await page.context().close();

      // (b) 実機コンテキストで 20 秒。ブラウザの実ノード数（DevTools）と出力を見る
      const pr = await newPage();
      const cdp = await pr.context().newCDPSession(pr);
      const alive = new Map(), realtime = new Set();
      const liveNodes = () => { let n = 0; for (const c of alive.values()) if (realtime.has(c)) n++; return n; };
      let cdpOk = true;
      try {
        cdp.on('WebAudio.contextCreated', (e) => { if (e.context.contextType === 'realtime') realtime.add(e.context.contextId); });
        cdp.on('WebAudio.audioNodeCreated', (e) => alive.set(e.node.nodeId, e.node.contextId));
        cdp.on('WebAudio.audioNodeWillBeDestroyed', (e) => alive.delete(e.nodeId));
        await cdp.send('WebAudio.enable');
      } catch (e) { cdpOk = false; }
      await pr.touchscreen.tap(590, 410);
      await pr.waitForFunction(() => KG.Audio.ready, null, { timeout: 5000 });
      await sleep(700);
      const gc = async () => { try { await cdp.send('HeapProfiler.collectGarbage'); } catch (e) {} await sleep(300); };
      await gc();
      const base = liveNodes();
      let midNodes = 0;
      const watcher = setInterval(() => { midNodes = Math.max(midNodes, liveNodes()); }, 200);
      const lv = await pr.evaluate(async () => {
        const A = KG.Audio, T = window.__T, out = { maxVoices: 0, maxNodes: 0, maxActive: 0 };
        await T.capStart();
        const bgm = A.seq(GAME.bgmDef()); bgm.setLevel(4, 0); bgm.start();
        const t0 = performance.now(); let n = 0, late = 0;
        while (performance.now() - t0 < 20000) {
          const digits = 1 + (n % 3);
          for (let d = 0; d < digits; d++) { A.key(d); await T.sleep(110); }
          A.hit({ kind: n % 3 ? 'punch' : 'slash', combo: n % 14, power: 0.3 + 0.7 * ((n * 7) % 10) / 10 });
          if (n % 10 === 9) GAME.explosion();
          const s = A.stats();
          out.maxVoices = Math.max(out.maxVoices, s.voices); out.maxNodes = Math.max(out.maxNodes, s.nodes); out.maxActive = Math.max(out.maxActive, s.active);
          await T.sleep(180);
          n++;
        }
        out.answers = n; out.skipped = bgm.skipped;
        const endT = T.capNow();
        bgm.stop(0.2);
        await T.sleep(2500);
        await T.capStop();
        const lvl = T.level(0.5, endT - 0.1);
        out.peak = lvl.peak; out.rms = lvl.rms; out.after = A.stats();
        return out;
      });
      clearInterval(watcher);
      await gc();
      const endNodes = liveNodes();
      // 最中の実ノード数には、外したあとブラウザの GC を待っているノードも入る（描画には使われない。GC のあとに消える）
      console.log('  実機 20 秒：正解 ' + lv.answers + ' 回 / 声の最大 ' + lv.maxVoices + '（鳴っている最大 ' + lv.maxActive + '）/ つながっている声のノードの最大 ' + lv.maxNodes + ' / ブラウザの実ノード数 開始 ' + base + ' → 最中の最大 ' + midNodes + '（GC 待ちを含む）→ 終了後 ' + endNodes +
        ' / 出力 peak ' + f3(lv.peak) + ' rms ' + f3(lv.rms));
      check('8.6 実機 20 秒：鳴らしている最中のノードは 400 未満、終わると声・ノードとも 0。ブラウザの実ノード数も元に戻る',
        lv.maxNodes < 400 && lv.after.voices === 0 && lv.after.nodes === 0 && lv.after.made === lv.after.freed && cdpOk && endNodes < 55,
        'つながっている声のノード 最大 ' + lv.maxNodes + ' → 終了後 ' + lv.after.nodes + ' / ブラウザの実ノード数 終了後 ' + endNodes + '（常設のバス・リバーブ・エコーと、こもらせる口 3 ノード × 7 か所だけ。開始時 ' + base + '）');
      check('8.7 実機 20 秒：BGM の拍が 1 つも抜けず、出力は割れない', lv.skipped === 0 && lv.peak < 1 && lv.rms > 0.08 && lv.after.stolen <= lv.after.made * 0.01, '飛ばしたステップ ' + lv.skipped + ' / peak ' + f3(lv.peak) + ' / 途中で止めた声 ' + lv.after.stolen + ' / ' + lv.after.made);
      await pr.context().close();
    }

    // ==================================================================
    if (run(9)) {
      section(9, 'こもらせる口（muffle / unmuffle）とドラムの高さ');
      // ---- (a) オフライン描画で、形を数字で確かめる
      const page = await newPage();
      const r = await page.evaluate(async () => {
        const A = KG.Audio, T = window.__T, out = {}, SR = 44100;
        const L = (b) => b.getChannelData(0), Rc = (b) => b.getChannelData(1);
        const bandDb = (x, y, a, b, list) => { const p = T.bands(x, SR, a, b, list).pow, q = T.bands(y, SR, a, b, list).pow; return p.map((v, i) => Math.round(T.dB(v / (q[i] || 1e-30)) * 10) / 10); };
        const BANDS = [[0, 500], [500, 2000], [2000, 22050], [8000, 22050]];

        // 9.1 開いているとき：口のあるエンジンと、口のないエンジン（render の muffle:false）で同じ音になる。
        //     最後の 30ms は見ない：口のないエンジン（muffle:false）は、最後のパンつきの音が消えた瞬間に出口がモノラルへ切りかわり、
        //     直流カットのフィルタが作り直されて、回ごとに最後だけ少し変わることがある（口のあるエンジンでは起きない。9.14）
        out.open = [];
        for (const id of ['hit', 'correct', 'explosion', 'fanfare', 'reverb', 'echo', 'pan', 'unison', 'bgm_L4']) {
          const s = SAMPLES.find((x) => x.id === id);
          const x = await A.render({ dur: s.dur }, s.play), y = await A.render({ dur: s.dur, muffle: false }, s.play);
          const d0 = T.diff(L(x), L(y), SR, 0, s.dur - 0.03), d1 = T.diff(Rc(x), Rc(y), SR, 0, s.dur - 0.03);
          out.open.push({ id: id, sig: d0.sig, diff: Math.max(d0.diff, d1.diff), max: Math.max(d0.max, d1.max) });
        }

        // 9.2〜9.4 ホワイトノイズ（BGM バスと効果音バスに 1 つずつ）を 0.5 秒でこもらせ、1 秒保って、0.3 秒で開く
        const noise = () => {
          A.noise({ color: 'white', dur: 2.9, vol: 0.1, attack: 0.01, release: 0.01, bus: 'bgm' });
          A.noise({ color: 'white', dur: 2.9, vol: 0.1, attack: 0.01, release: 0.01, bus: 'sfx', tag: 's' });
        };
        const cyc = (o) => () => A.after(0.5, () => A.muffle(o && o.amount != null ? o.amount : 1, Object.assign({ attack: 0.04, hold: 1, release: 0.3 }, o)));
        {
          const n0 = await A.render({ dur: 3 }, noise), n1 = await A.render({ dur: 3 }, () => { noise(); cyc()(); });
          const m1 = A.measure(n1);
          out.noise = { before: bandDb(L(n1), L(n0), 0.1, 0.45, BANDS), during: bandDb(L(n1), L(n0), 0.7, 1.4, BANDS), after: bandDb(L(n1), L(n0), 2.1, 2.8, BANDS),
            peak: m1.peak, peak0: A.measure(n0).peak, nan: m1.nan, tail: T.diff(L(n1), L(n0), SR, 2.4, 2.85) };
          // リミッタなし（dry）なら、開いたあとは元の音とサンプルまで同じ
          const d0 = await A.render({ dur: 3, dry: true }, noise), d1 = await A.render({ dur: 3, dry: true }, () => { noise(); cyc()(); });
          out.noise.dryTail = T.diff(L(d1), L(d0), SR, 1.9, 2.85); out.noise.dryHead = T.diff(L(d1), L(d0), SR, 0.05, 0.49);
          // 閉じぐあい（amount）とカットオフ：−3dB になる高さ。リミッタなしで、ローパスの形だけを見る
          const NARROW = [[600, 800], [1400, 1600], [3400, 4100], [8000, 9200], [200, 400]];
          out.shape = {};
          for (const am of [1, 0.5, 0.25]) {
            const dx = await A.render({ dur: 3, dry: true }, () => { noise(); cyc({ amount: am })(); });
            out.shape[am] = bandDb(L(dx), L(d0), 0.7, 1.4, NARROW);
          }
          // hold: Infinity は unmuffle まで閉じたまま。unmuffle(0.05) で開く
          const di = await A.render({ dur: 3, dry: true }, () => { noise(); A.after(0.3, () => A.muffle(1, { hold: Infinity })); A.after(2.0, () => A.unmuffle(0.05)); });
          out.inf = { held: bandDb(L(di), L(d0), 1.6, 1.95, BANDS), opened: bandDb(L(di), L(d0), 2.2, 2.8, BANDS), tail: T.diff(L(di), L(d0), SR, 2.2, 2.85) };
          // muffle(0) と unmuffle は、開いているときに呼んでも何も変えない
          const dz = await A.render({ dur: 3, dry: true }, () => { noise(); A.after(0.5, () => A.muffle(0)); A.after(1, () => A.unmuffle()); A.after(1.5, () => A.unmuffle(0.3, 'bgm')); });
          out.noop = T.diff(L(dz), L(d0), SR, 0.05, 2.85);
          // 閉じる予約をしたすぐあとに開けば、こもらない
          const dc = await A.render({ dur: 3, dry: true }, () => { noise(); A.after(0.5, () => { A.muffle(1, { hold: 1 }); A.unmuffle(0.05); }); });
          out.cancel = T.diff(L(dc), L(d0), SR, 0.05, 2.85);
          // step つきの描画（実機と同じ「その場で予約」）の途中から呼んでも同じように効く：0.5 秒でこもらせ、1.2 秒で開く
          let did = 0;
          const ds = await A.render({ dur: 3, dry: true, step: 0.025, onStep: (now) => { if (!did && now >= 0.5) { did = 1; A.muffle(1, { hold: Infinity, bus: 'sfx' }); A.muffle(1, { hold: Infinity, bus: 'bgm' }); } if (did === 1 && now >= 1.2) { did = 2; A.unmuffle(0.1); } } }, noise);
          out.stepped = { during: bandDb(L(ds), L(d0), 0.7, 1.15, BANDS), after: bandDb(L(ds), L(d0), 1.5, 2.8, BANDS), tail: T.diff(L(ds), L(d0), SR, 1.5, 2.85) };
        }

        // 9.2b / 9.3 本物の音（BGM 全レイヤー＋キー・一撃）で：こもっている間と、開いたあと
        const bgmOnly = () => { const s = A.seq(GAME.bgmDef()); s.setLevel(4, 0); s.start(); };
        const sfxOnly = () => { for (let i = 0; i < 12; i++) { const t = 0.24 + i * 0.48; A.after(t, () => A.key(0)); A.after(t + 0.12, () => A.key(1)); A.after(t + 0.24, () => A.hit({ kind: i % 2 ? 'slash' : 'punch', combo: i, power: 0.6 })); } };
        const music = () => { bgmOnly(); sfxOnly(); };
        {
          const cut = (bus) => () => A.after(1, () => A.muffle(1, { bus: bus, attack: 0.04, hold: 1.5, release: 0.3 }));
          const one = async (src, bus, g0) => {
            const g1 = await A.render({ dur: 6 }, () => { src(); cut(bus)(); }), m = A.measure(g1);
            return { before: bandDb(L(g1), L(g0), 0.1, 0.95, BANDS), during: bandDb(L(g1), L(g0), 1.2, 2.5, BANDS), after: bandDb(L(g1), L(g0), 3.2, 5.9, BANDS), tail: T.diff(L(g1), L(g0), SR, 4.9, 5.95), whole: T.diff(L(g1), L(g0), SR, 0, 5.95), peak: m.peak, peak0: A.measure(g0).peak, nan: m.nan };
          };
          const g0 = await A.render({ dur: 6 }, music), gb = await A.render({ dur: 6 }, bgmOnly), gs = await A.render({ dur: 6 }, sfxOnly);
          // all = 全部入りを全体でこもらせる／bgm・sfx = それぞれのバスだけの音を、そのバスの口でこもらせる／x* = 関係ないほうのバスの口（何も変わらないはず）
          out.music = { all: await one(music, 'all', g0), bgm: await one(bgmOnly, 'bgm', gb), sfx: await one(sfxOnly, 'sfx', gs), xbgm: await one(sfxOnly, 'bgm', gs), xsfx: await one(bgmOnly, 'sfx', gb) };
          // いちばん重なる場面で何度も呼び直しても割れない（爆発 ×4 ＋ ファンファーレ ＋ 一撃の連打）
          const loud = () => { for (let i = 0; i < 4; i++) A.after(0.3 + i * 0.07, GAME.explosion); A.after(0.5, GAME.fanfare); for (let i = 0; i < 20; i++) A.after(0.2 + i * 0.05, () => GAME.hit(i, 1)); };
          const l0 = A.measure(await A.render({ dur: 3 }, loud));
          const l1b = await A.render({ dur: 3 }, () => { loud(); for (let k = 0; k < 20; k++) A.after(0.25 + k * 0.06, () => A.muffle(k % 3 ? 1 : 0.4, { attack: 0.005 + 0.01 * (k % 3), hold: 0.03, release: 0.02 + 0.02 * (k % 2), bus: ['all', 'sfx', 'bgm'][k % 3] })); });
          const l1 = A.measure(l1b), dl = L(l1b);
          let hot = 0; for (let i = 0; i < dl.length; i++) if (Math.abs(dl[i]) > 0.97) hot++;
          const l1d = A.measure(await A.render({ dur: 3, dry: true }, () => { loud(); for (let k = 0; k < 20; k++) A.after(0.25 + k * 0.06, () => A.muffle(k % 3 ? 1 : 0.4, { attack: 0.005 + 0.01 * (k % 3), hold: 0.03, release: 0.02 + 0.02 * (k % 2), bus: ['all', 'sfx', 'bgm'][k % 3] })); }));
          const l0d = A.measure(await A.render({ dur: 3, dry: true }, loud));
          out.loud = { peak0: l0.peak, peak: l1.peak, nan: l1.nan, hot: hot, dry0: l0d.peak, dry: l1d.peak };
        }

        // 9.5 途中で何度も呼び直しても段差が出ない：150Hz のサイン（となりあうサンプルの差が小さいので、プチッと言えばすぐ分かる）
        {
          const tone = (bus) => () => A.tone({ freq: 150, type: 'sine', dur: 2.8, vol: 0.2, attack: 0.02, release: 0.02, bus: bus });
          const calls = () => { for (let k = 0; k < 16; k++) A.after(0.5 + k * 0.07, () => { if (k % 5 === 4) A.unmuffle(0.03); else A.muffle(k % 2 ? 0.35 : 1, { attack: 0.006 + 0.012 * (k % 3), hold: 0.02 * (k % 4), release: 0.03 + 0.02 * (k % 3), bus: ['all', 'sfx', 'all', 'bgm'][k % 4] }); }); };
          const step = (d, a, b) => { let m = 0; for (let i = Math.floor(a * SR); i < Math.floor(b * SR); i++) m = Math.max(m, Math.abs(d[i] - d[i - 1])); return m; };
          out.steps = {};
          for (const bus of ['sfx', 'bgm']) {
            const p = L(await A.render({ dur: 3 }, tone(bus))), q = L(await A.render({ dur: 3 }, () => { tone(bus)(); calls(); }));
            out.steps[bus] = { plain: step(p, 0.1, 2.7), re: step(q, 0.1, 2.7), lvPlain: T.diff(p, p, SR, 0.6, 1.6).sig, lv: T.diff(q, q, SR, 0.6, 1.6).sig };
          }
        }

        // 9.6 bus：3kHz を BGM バス、5kHz を効果音バスで鳴らす。リミッタなしで、帯ごとの下がり方を見る
        {
          const two = () => { A.tone({ freq: 3000, dur: 2.8, vol: 0.1, bus: 'bgm', attack: 0.02, release: 0.02 }); A.tone({ freq: 5000, dur: 2.8, vol: 0.1, bus: 'sfx', attack: 0.02, release: 0.02 }); };
          const TWO = [[2800, 3200], [4800, 5200]];
          const b0 = L(await A.render({ dur: 3, dry: true }, two));
          out.bus = {};
          for (const bus of ['all', 'bgm', 'sfx', 'nope']) out.bus[bus] = bandDb(L(await A.render({ dur: 3, dry: true }, () => { two(); cyc({ bus: bus })(); })), b0, 0.8, 1.4, TWO);
          // リバーブ・エコーへ送ったぶん（余韻）もこもる。もとの音が終わったあと（0.75〜1.3 秒）の余韻だけを見る
          const tails = (bus) => () => {
            A.tone({ freq: 3000, dur: 0.15, vol: 0.2, bus: 'bgm', reverb: 0.8, echo: 0.6, attack: 0.005, release: 0.02, delay: 0.5 });
            A.tone({ freq: 5000, dur: 0.15, vol: 0.2, bus: 'sfx', reverb: 0.8, echo: 0.6, attack: 0.005, release: 0.02, delay: 0.5 });
            if (bus) A.after(0.3, () => A.muffle(1, { bus: bus, hold: 2 }));
          };
          const t0 = L(await A.render({ dur: 3, dry: true }, tails(null)));
          out.tails = { level: T.diff(t0, t0, SR, 0.75, 1.3).sig };
          for (const bus of ['bgm', 'sfx']) out.tails[bus] = bandDb(L(await A.render({ dur: 3, dry: true }, tails(bus))), t0, 0.75, 1.3, TWO);
          // 先に muffle を予約してから、あとで初めてリバーブを使っても（送る道の口があとから作られても）同じ結果になる。
          // 2 つめは、閉じる → 開く の 2 回ぶんを先に予約した場合（口は、そこまでの動きを全部たどれないといけない）
          const late = L(await A.render({ dur: 3, dry: true }, () => { A.after(0.3, () => A.muffle(1, { bus: 'bgm', hold: 2 })); tails(null)(); }));
          const early = L(await A.render({ dur: 3, dry: true }, tails('bgm')));
          out.tails.order = T.diff(late, early, SR, 0.05, 2.9);
          const plan2 = () => { A.after(0.3, () => A.muffle(1, { bus: 'bgm', hold: 2 })); A.after(0.9, () => A.unmuffle(0.2, 'bgm')); A.after(1.4, () => A.muffle(0.5, { bus: 'bgm', hold: 0.3 })); };
          const late2 = L(await A.render({ dur: 3, dry: true }, () => { plan2(); tails(null)(); }));
          const early2 = L(await A.render({ dur: 3, dry: true }, () => { tails(null)(); plan2(); }));
          out.tails.order2 = T.diff(late2, early2, SR, 0.05, 2.9);
        }

        // 9.13 こもっている間に、パンつきの声が鳴り始め・鳴り終わる（＝バスがモノラル ⇔ ステレオと切りかわる。本物の BGM ではずっと起きている）。
        //      ブラウザは、入力のチャンネル数が変わるとフィルタを作り直す（中の状態が 0 にもどる）。口のローパスがチャンネル数まかせだと、
        //      そのたびに出力が 0 へ落ちて「プチッ」と言う（直す前の実測：となりあうサンプルの差 0.285。サイン波そのものは 0.006）。
        //      step つきの描画（実機と同じ「その場で予約 → 鳴り終わったら片づけ」）で、150Hz のサイン＋ほぼ無音のパンつきの音を 0.1 秒おきに
        {
          out.chan = {};
          for (const bus of ['bgm', 'sfx', 'all']) {
            let next = 0.6, n = 0, did = false;
            const toneBus = bus === 'all' ? 'bgm' : bus, blipBus = bus === 'all' ? 'sfx' : bus;
            const d = L(await A.render({ dur: 3, step: 0.025, onStep: (now) => {
              if (!did && now >= 0.4) { did = true; A.muffle(1, { bus: bus, hold: Infinity }); }
              if (now >= next && now < 2.4) { next += 0.1; A.tone({ freq: 900, dur: 0.03, vol: 1e-5, pan: n++ % 2 ? 0.5 : -0.5, attack: 0.004, release: 0.01, bus: blipBus, dedupe: false }); }
            } }, () => A.tone({ freq: 150, dur: 2.8, vol: 0.2, attack: 0.02, release: 0.02, bus: toneBus })));
            let pk = 0, mx = 0;
            for (let i = Math.floor(0.6 * SR); i < Math.floor(2.6 * SR); i++) { pk = Math.max(pk, Math.abs(d[i])); mx = Math.max(mx, Math.abs(d[i] - d[i - 1])); }
            out.chan[bus] = { step: mx, sine: 2 * Math.PI * 150 / SR * pk, level: pk, blips: n };
          }
          // 9.14 モノラルの太鼓＋パンつきの太鼓だけ（リバーブなし）の BGM を 3 回描いて、最後のサンプルまで同じ。
          //      口が無かったころは、最後のパンつきの音が消えた瞬間に出口がモノラルへ切りかわり、直流カットのフィルタが作り直されて、
          //      回ごとに最後の 0.1 秒ほどが 0.01 くらい変わった（今は口のローパスが出口をステレオのまま保つので、切りかわらない）
          const taiko = () => A.seq({ bpm: 126, div: 4, vol: 0.36, tracks: {
            don: { inst: 'kick', vol: 0.62, pat: 'x...x...x..x..x.' },
            ka: { inst: { drum: 'tom', freq: 250, dur: 0.09, vol: 0.2 }, pan: 0.25, pat: '..o...o...o...o.' } } }).start();
          const t3 = [];
          for (let k = 0; k < 3; k++) t3.push(L(await A.render({ dur: 4 }, taiko)));
          out.same = { max: Math.max(T.diff(t3[0], t3[1], SR, 0, 4).max, T.diff(t3[0], t3[2], SR, 0, 4).max), sig: T.diff(t3[0], t3[0], SR, 0, 4).sig };
        }

        // 9.20〜 ドラムの高さ
        {
          const seqR = async (tracks, dur) => L(await A.render({ dur: dur || 2 }, () => A.seq({ bpm: 120, div: 4, tracks: tracks }).start()));
          const same = (x, y, dur) => T.diff(x, y, SR, 0, (dur || 2) - 0.03).max;
          const D = out.drum = {};
          // { drum:'tom', … } は、関数で tom(o) を呼ぶのと同じ音（zuba/sfx.js の「ka」のトラックの書きかえ）
          const KA = '..o...o...X...o.';
          D.obj = same(await seqR({ ka: { inst: { drum: 'tom', freq: 250, dur: 0.09, vol: 0.2 }, pan: 0.25, pat: KA } }),
            await seqR({ ka: { inst: (ev) => A.tom({ freq: 250, vol: 0.2 * ev.vel, dur: 0.09, pan: 0.25 }), pat: KA } }));
          // 音名で書いたドラム：音名の高さが freq になる。x はふつうの高さ
          const NT = 'A3 . . . A2 . . . x . . . E3! . . .', flags = [];
          const byName = await seqR({ t: { inst: 'tom', notes: NT } });
          D.notes = same(byName, await seqR({ t: { inst: (ev) => { flags.push(ev.pitched); A.tom(ev.pitched ? { freq: ev.freq, vol: 0.6 * ev.vel } : { vol: 0.6 * ev.vel }); }, notes: NT } }));
          D.flags = flags.slice(0, 4);
          // いちばん強い高さ（40〜400Hz を 10Hz きざみで）。tom は freq から 0.55 倍へ下がるので、打った高さの少し下に出る
          const fine = []; for (let f = 40; f < 400; f += 10) fine.push([f, f + 10]);
          D.peaks = [0, 0.5, 1, 1.5].map((t) => { const p = T.bands(byName, SR, t + 0.002, t + 0.12, fine).pow; let k = 0; p.forEach((v, i) => { if (v > p[k]) k = i; }); return fine[k][0] + 5; });
          // pat のまま、トラックの note で高さを決める
          D.note = same(await seqR({ t: { inst: 'tom', pat: 'x...o...', note: 'A2' } }), await seqR({ t: { inst: { drum: 'tom', freq: 110 }, pat: 'x...o...' } }));
          D.noteDiffers = same(await seqR({ t: { inst: 'tom', pat: 'x...o...', note: 'A2' } }), await seqR({ t: { inst: 'tom', pat: 'x...o...' } }));
          // 今までの書き方（ドラム名＋pat）は、同じオプションで kick(o) などを呼ぶのと同じ音のまま
          const VOL = { kick: 0.8, snare: 0.5, hat: 0.25, ohat: 0.25, clap: 0.45, tom: 0.6, crash: 0.3 }, PT = 'x.o.X...';
          D.plain = {};
          for (const nm of Object.keys(VOL)) {
            const viaName = await seqR({ d: { inst: nm, pat: PT, pan: 0.2, reverb: 0.1 } });
            const viaFn = await seqR({ d: { inst: (ev) => { const o = { vol: VOL[nm] * ev.vel, pan: 0.2, reverb: 0.1 }; if (nm === 'ohat') { o.open = true; A.hat(o); } else A[nm](o); }, pat: PT } });
            D.plain[nm] = same(viaName, viaFn);
          }
          // phrase でも：太鼓のフィルを 1 行で
          let ret = null;
          const ph = L(await A.render({ dur: 1.2 }, () => { ret = A.phrase('E3 E3 C3 A2!', { bpm: 200, div: 2, inst: 'tom' }); }));
          D.phrase = same(ph, L(await A.render({ dur: 1.2 }, () => A.phrase('E3 E3 C3 A2!', { bpm: 200, div: 2, inst: (ev) => A.tom({ freq: ev.freq, vol: 0.6 * ev.vel }) }))), 1.2);
          // 4 打それぞれの頭の大きさと、いちばん強い高さ（前の音の尾が重なるので、頭の 0.1 秒で見る）
          D.phraseDur = ret.dur;
          D.phraseHits = [0, 0.15, 0.3, 0.45].map((t) => { let m = 0; for (let i = Math.floor(t * SR); i < Math.floor((t + 0.03) * SR); i++) m = Math.max(m, Math.abs(ph[i])); return T.r(m); });
          D.phrasePeaks = [0, 0.15, 0.3, 0.45].map((t) => { const p = T.bands(ph, SR, t + 0.002, t + 0.1, fine).pow; let k = 0; p.forEach((v, i) => { if (v > p[k]) k = i; }); return fine[k][0] + 5; });
          D.phraseX = same(L(await A.render({ dur: 1 }, () => A.phrase('x x', { bpm: 200, div: 2, inst: 'tom' }))), L(await A.render({ dur: 1 }, () => { A.tom({ vol: 0.6 }); A.tom({ vol: 0.6, delay: 0.15 }); })), 1);
          // 関数の楽器にも ev.pitched が届く（音名 → true、x → false、note つきの x → true）
          const fl = [];
          await A.render({ dur: 0.6 }, () => A.seq({ bpm: 240, div: 4, tracks: { a: { inst: (ev) => fl.push('a' + ev.pitched), notes: 'C4' }, b: { inst: (ev) => fl.push('b' + ev.pitched), pat: 'x' }, c: { inst: (ev) => fl.push('c' + ev.pitched), pat: 'x', note: 'C2' } }, patterns: { main: { len: 64 } } }).start());
          D.evFlags = fl.slice(0, 3).join(' ');
        }
        out.warns = T.warns.slice();
        return out;
      });
      const e1 = (v) => v.toExponential(1);
      const openMax = Math.max(...r.open.map((x) => x.max));
      check('9.1 開いているときの出力は、口が無いときと同じ（9 種類の音。差の最大 < 0.00001 = −100dB）', r.open.every((x) => x.max < 1e-5 && x.sig > 0.01),
        '差の最大 ' + e1(openMax) + ' / 差の実効値 ' + r.open.map((x) => x.id + ' ' + e1(x.diff)).join(', '));
      const nz = r.noise;
      check('9.2 こもっている間、2kHz 以上が 20dB 以上下がる（ホワイトノイズ。500Hz 未満は ±3dB のまま）', nz.during[2] <= -20 && nz.during[3] <= -35 && Math.abs(nz.during[0]) <= 3 && nz.before.every((v) => Math.abs(v) < 0.1),
        'こもる前 ' + nz.before.join(' / ') + ' dB → こもっている間 ' + nz.during.join(' / ') + ' dB（500Hz 未満 / 500〜2k / 2k 以上 / 8k 以上）');
      check('9.3 hold のあと自動で開いて、元の音にもどる', nz.after.every((v) => Math.abs(v) < 0.2) && nz.tail.diff < nz.tail.sig * 0.003 && nz.dryTail.max < 1e-5 && nz.dryHead.max < 1e-5,
        '開いたあと ' + nz.after.join(' / ') + ' dB / 元の音との差 ' + e1(nz.tail.diff) + '（実効値 ' + f3(nz.tail.sig) + '）/ リミッタなしでは差の最大 ' + e1(nz.dryTail.max));
      const sh = r.shape;
      check('9.4 閉じぐあい：amount 1 → 700Hz、0.5 → 約 3.7kHz、0.25 → 約 8.6kHz で −3dB（山のない 12dB/oct）',
        Math.abs(sh[1][0] + 3) < 1.5 && Math.abs(sh[1][1] + 13.4) < 2 && Math.abs(sh[1][4]) < 0.5 && Math.abs(sh[0.5][2] + 3) < 1.5 && Math.abs(sh[0.5][0]) < 0.5 && Math.abs(sh[0.25][3] + 3) < 1.5 && Math.abs(sh[0.25][2]) < 1,
        'amount 1: 200〜400Hz ' + sh[1][4] + ' / 600〜800Hz ' + sh[1][0] + ' / 1.4〜1.6kHz ' + sh[1][1] + ' dB ・ amount 0.5: 3.4〜4.1kHz ' + sh[0.5][2] + ' dB ・ amount 0.25: 8〜9.2kHz ' + sh[0.25][3] + ' dB');
      check('9.5 hold: Infinity は unmuffle() まで閉じたまま。unmuffle(0.05) で開いて、元の音と同じになる', r.inf.held[2] <= -20 && r.inf.opened.every((v) => Math.abs(v) < 0.1) && r.inf.tail.max < 1e-5,
        '1.3 秒後もこもっている ' + r.inf.held.join(' / ') + ' dB → 開いたあと ' + r.inf.opened.join(' / ') + ' dB（差の最大 ' + e1(r.inf.tail.max) + '）');
      check('9.6 開いているときの muffle(0)・unmuffle() は何も変えない。閉じる予約の直後に開けば、こもらない', r.noop.max < 1e-5 && r.cancel.max < 1e-5, '差の最大 ' + e1(r.noop.max) + ' / ' + e1(r.cancel.max));
      check('9.6b step つきの描画（その場で予約）の途中から呼んでも同じように効き、開いたあとは元の音と同じ', r.stepped.during[2] <= -20 && r.stepped.after.every((v) => Math.abs(v) < 0.1) && r.stepped.tail.max < 1e-5,
        'こもっている間 ' + r.stepped.during.join(' / ') + ' dB → 開いたあと ' + r.stepped.after.join(' / ') + ' dB（差の最大 ' + e1(r.stepped.tail.max) + '）');
      const mu = r.music;
      check('9.7 BGM 全レイヤー＋キー・一撃：全体をこもらせると 2kHz 以上が 15dB 以上下がり、開いたあとは元どおり', mu.all.during[2] <= -15 && mu.all.during[3] <= -30 && Math.abs(mu.all.during[0]) <= 3 && mu.all.after.every((v) => Math.abs(v) < 0.3) && mu.all.tail.diff < mu.all.tail.sig * 0.01,
        'こもっている間 ' + mu.all.during.join(' / ') + ' dB → 開いたあと ' + mu.all.after.join(' / ') + ' dB（開いて 2.5 秒後の差 ' + e1(mu.all.tail.diff) + ' / 実効値 ' + f3(mu.all.tail.sig) + '）');
      check("9.8 bus:'bgm' は BGM を、'sfx' は効果音を同じようにこもらせる（2kHz 以上が 15dB 以上）。もう片方のバスの音は 1 サンプルも変えない",
        ['bgm', 'sfx'].every((b) => mu[b].during[2] <= -15 && mu[b].after.every((v) => Math.abs(v) < 0.5) && mu[b].before.every((v) => Math.abs(v) < 0.1)) && mu.xbgm.whole.max < 1e-5 && mu.xsfx.whole.max < 1e-5,
        'BGM だけの音に bgm: ' + mu.bgm.during.join(' / ') + ' dB ・ 効果音だけの音に sfx: ' + mu.sfx.during.join(' / ') + ' dB ・ 関係ないバスの口を閉じたときの差 ' + e1(Math.max(mu.xbgm.whole.max, mu.xsfx.whole.max)));
      const allPeaks = [nz.peak, mu.all.peak, mu.bgm.peak, mu.sfx.peak, r.loud.peak];
      check('9.9 割れない：こもらせてもピーク < 1.0（いちばん重なる場面で 20 回呼び直しても）。NaN なし', allPeaks.every((p) => p < 1) && r.loud.hot === 0 && nz.nan + mu.all.nan + mu.bgm.nan + mu.sfx.nan + r.loud.nan === 0 && r.loud.dry0 > 1.2,
        'ピーク（かっこ内はこもらせないとき）：ノイズ ' + f3(nz.peak) + '（' + f3(nz.peak0) + '）/ BGM＋効果音 ' + f3(mu.all.peak) + '（' + f3(mu.all.peak0) + '）/ BGM だけ ' + f3(mu.bgm.peak) + '（' + f3(mu.bgm.peak0) + '）/ 効果音だけ ' + f3(mu.sfx.peak) + '（' + f3(mu.sfx.peak0) +
        '）/ 重なる場面 ' + f3(r.loud.peak) + '（' + f3(r.loud.peak0) + '）。素の和 ' + f3(r.loud.dry) + '（' + f3(r.loud.dry0) + '）');
      const stp = r.steps;
      check('9.10 途中で 16 回呼び直しても段差が出ない（150Hz のサイン。となりあうサンプルの差が、こもらせない音の 1.25 倍以内）', ['sfx', 'bgm'].every((b) => stp[b].re < stp[b].plain * 1.25 && stp[b].lv > stp[b].lvPlain * 0.8),
        ['sfx', 'bgm'].map((b) => b + ': 最大の段差 ' + stp[b].re.toFixed(5) + '（こもらせない ' + stp[b].plain.toFixed(5) + '）大きさ ' + f3(stp[b].lv) + '（' + f3(stp[b].lvPlain) + '）').join(' / '));
      const bs = r.bus;
      check("9.11 bus：'all' は両方、'bgm' は BGM バスだけ、'sfx' は効果音バスだけがこもる（知らない名前は 'all'）",
        bs.all[0] <= -22 && bs.all[1] <= -30 && bs.bgm[0] <= -22 && Math.abs(bs.bgm[1]) < 0.2 && Math.abs(bs.sfx[0]) < 0.2 && bs.sfx[1] <= -30 && bs.nope[0] <= -22 && bs.nope[1] <= -30,
        '[BGM バスの 3kHz, 効果音バスの 5kHz] all ' + bs.all.join(' / ') + ' ・ bgm ' + bs.bgm.join(' / ') + ' ・ sfx ' + bs.sfx.join(' / ') + ' dB');
      const tl = r.tails;
      check('9.12 リバーブ・エコーの余韻もいっしょにこもる（そのバスのぶんだけ）。口があとから作られても同じ', tl.level > 0.003 && tl.bgm[0] <= -20 && Math.abs(tl.bgm[1]) < 0.3 && Math.abs(tl.sfx[0]) < 0.3 && tl.sfx[1] <= -28 && tl.order.max < 1e-5 && tl.order2.max < 1e-5,
        '余韻の [3kHz（BGM）, 5kHz（効果音）] bgm ' + tl.bgm.join(' / ') + ' ・ sfx ' + tl.sfx.join(' / ') + ' dB / 予約の順番を変えたときの差 ' + e1(tl.order.max) + '・' + e1(tl.order2.max));
      const ch = r.chan;
      check('9.13 こもっている間に、パンつきの声が出入りしても（バスがモノラル ⇔ ステレオと切りかわっても）段差が出ない（となりあうサンプルの差が、サイン波そのものの 1.3 倍以内）',
        ['bgm', 'sfx', 'all'].every((b) => ch[b].step < ch[b].sine * 1.3 && ch[b].level > 0.15 && ch[b].blips >= 15),
        ['bgm', 'sfx', 'all'].map((b) => b + ': 最大の段差 ' + ch[b].step.toFixed(5) + '（サイン波の上限 ' + ch[b].sine.toFixed(5) + '）').join(' / ') + ' / パンつきの音 ' + ch.bgm.blips + ' 回');
      check('9.14 モノラルとパンつきの太鼓だけの BGM を 3 回描いて、最後のサンプルまで同じ（出口が途中でモノラルへ切りかわらない）', r.same.max < 1e-5 && r.same.sig > 0.03, '差の最大 ' + e1(r.same.max) + '（実効値 ' + f3(r.same.sig) + '）');
      const dm = r.drum;
      check("9.20 ドラム＋オプションの { drum:'tom', freq:250, dur:0.09, vol:0.2 } は、関数で tom(o) を呼ぶのと同じ音", dm.obj < 1e-5, '差の最大 ' + e1(dm.obj));
      const pk = dm.peaks;
      check("9.21 音名で書いたドラムは、その高さで鳴る（'A3 A2 x E3'。x はふつうの高さ）", dm.notes < 1e-5 && dm.flags.join() === 'true,true,false,true' && Math.abs(pk[0] / pk[1] - 2) < 0.25 && Math.abs(pk[3] / pk[1] - 1.5) < 0.2 && Math.abs(pk[2] / pk[1] - 180 / 110) < 0.2,
        'いちばん強い高さ ' + pk.join(' / ') + ' Hz（打った高さ 220 / 110 / 180 / 165 の少し下）/ 関数で書いたときとの差 ' + e1(dm.notes));
      check('9.22 pat のまま note でトラックの高さを決められる。note が無ければ今までの高さ', dm.note < 1e-5 && dm.noteDiffers > 0.01, "note:'A2' と freq:110 の差 " + e1(dm.note) + ' / note なしとの差 ' + f3(dm.noteDiffers));
      const plainBad = Object.keys(dm.plain).filter((k) => !(dm.plain[k] < 1e-5));
      check('9.23 今までの書き方（ドラム名＋pat）は同じ音のまま（7 種類）', plainBad.length === 0 && Object.keys(dm.plain).length === 7, plainBad.join(', ') || '差の最大 ' + e1(Math.max(...Object.values(dm.plain))));
      check("9.24 phrase でも：phrase('E3 E3 C3 A2!', { inst:'tom' }) が、高さの下がる 4 打のフィルになる。x だけなら今までの高さ",
        dm.phrase < 1e-5 && dm.phraseX < 1e-5 && Math.abs(dm.phraseDur - 0.6) < 1e-6 && dm.phraseHits.every((h) => h > 0.2) && dm.phrasePeaks[0] > dm.phrasePeaks[3] * 1.25 && dm.phrasePeaks[1] >= dm.phrasePeaks[2],
        '4 打の頭の大きさ ' + dm.phraseHits.join(' ') + ' / いちばん強い高さ ' + dm.phrasePeaks.join(' ') + ' Hz / dur ' + f3(dm.phraseDur));
      check('9.25 関数の楽器にも ev.pitched が届く（音名 true / x false / note つきの x true）', dm.evFlags === 'atrue bfalse ctrue', dm.evFlags);
      check('9.26 描画中の警告なし', r.warns.filter((w) => w.indexOf('[KG.Audio]') >= 0).length === 0, r.warns.join(' | ').slice(0, 200));
      await page.context().close();

      // ---- (b) 実機コンテキストで
      const pl = await unlocked();
      const v = await pl.evaluate(async () => {
        const A = KG.Audio, T = window.__T, out = { errors: [] };
        const amt = () => { const m = A.stats().muffle; return Math.max(m.all, m.bgm, m.sfx); };
        // 3kHz のサインを鳴らしたまま、0.04 秒で閉じ → 0.6 秒保ち → 0.2 秒で開く。閉じぐあい（stats().muffle）を 10ms ごとに読む
        await T.capStart();
        A.tone({ freq: 3000, vol: 0.2, dur: 2.4, attack: 0.02, release: 0.02, dedupe: false });
        await T.sleep(500);
        const t1 = T.capNow(), w1 = performance.now(), trace = [];
        A.muffle(1, { attack: 0.04, hold: 0.6, release: 0.2 });
        while (performance.now() - w1 < 1150) { trace.push([Math.round(performance.now() - w1), A.stats().muffle.all]); await T.sleep(10); }
        await T.sleep(400);
        await T.capStop();
        // 閉じきったあと（最初に 0.999 を超えたあと）は、保つか下がるだけ（時刻は ctx の時計なので、壁時計の何 ms とは決めつけない）
        let up = 0, topI = trace.findIndex((x) => x[1] > 0.999);
        for (let i = Math.max(1, topI + 1); i < trace.length; i++) if (trace[i][1] > trace[i - 1][1] + 1e-9) up++;
        out.cycle = { before: T.level(t1 - 0.3, t1 - 0.05).rms, during: T.level(t1 + 0.15, t1 + 0.6).rms, after: T.level(t1 + 1.0, t1 + 1.3).rms,
          top: Math.max.apply(null, trace.map((x) => x[1])), topAt: topI >= 0 ? trace[topI][0] : -1, at300: (trace.find((x) => x[0] >= 300) || [0, -1])[1], end: trace[trace.length - 1][1], risesAfterTop: up, n: trace.length };

        // 150Hz のサインで、60ms おきに 12 回呼び直す（段差が出ないこと）
        await T.sleep(700);            // 上の 3kHz が鳴り終わるのを待つ
        await T.capStart();
        A.tone({ freq: 150, vol: 0.2, dur: 2.2, attack: 0.02, release: 0.02, dedupe: false });
        await T.sleep(400);
        const tA = T.capNow();
        for (let k = 0; k < 12; k++) { if (k % 4 === 3) A.unmuffle(0.03); else A.muffle(k % 2 ? 0.4 : 1, { attack: 0.01 + 0.01 * (k % 3), hold: 0.05, release: 0.05, bus: k % 3 ? 'all' : 'sfx' }); await T.sleep(60); }
        await T.sleep(600);
        const tB = T.capNow();
        await T.sleep(500);
        await T.capStop();
        out.re = { maxStep: T.maxStep(tA - 0.3, tB), sineStep: 2 * Math.PI * 150 / T.last.sr * T.level(tA - 0.3, tA - 0.05).peak, back: T.level(tB - 0.3, tB - 0.05).rms, full: T.level(tA - 0.3, tA - 0.05).rms, amtEnd: amt() };

        // 一時停止・再開・画面が隠れてもどる・「戻る」での復元（pageshow）のあとは、開いている
        const closeAll = async () => { A.muffle(1, { hold: Infinity }); A.muffle(1, { hold: Infinity, bus: 'bgm' }); A.muffle(0.6, { hold: Infinity, bus: 'sfx' }); await T.sleep(150); return amt(); };
        out.back = {};
        out.back.closed = await closeAll();
        await T.sleep(700);
        out.back.stays = amt();                         // hold: Infinity は閉じたまま
        A.pauseAll(); await T.sleep(200); out.back.pause = amt();
        await closeAll(); A.resumeAll(); await T.sleep(200); out.back.resume = amt();
        out.back.closed2 = await closeAll();
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
        await T.sleep(300);
        out.back.hiddenState = A.state;
        delete document.hidden; delete document.visibilityState;
        document.dispatchEvent(new Event('visibilitychange'));
        await T.sleep(500);
        out.back.show = amt(); out.back.shownState = A.state;
        await closeAll();
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        await T.sleep(300);
        out.back.pageshow = amt();
        // 開いたあとの音が、ほんとうに元の大きさで出ている
        await T.capStart();
        A.tone({ freq: 3000, vol: 0.2, dur: 0.3, attack: 0.02, release: 0.02, dedupe: false });
        await T.sleep(500);
        await T.capStop();
        out.back.level = T.level(0.1, 0.3).rms;

        // 止まっているとき（解除前・中断中）の muffle は捨てる。unmuffle はいつ呼んでもよい
        {
          const ctx = A._engine().ctx; let fake = 'interrupted';
          Object.defineProperty(ctx, 'state', { configurable: true, get: () => fake });
          try { A.muffle(1, { hold: Infinity }); A.unmuffle(0.05); A.muffle(1, { hold: Infinity, bus: 'bgm' }); } catch (e) { out.errors.push('suspended: ' + e.message); }
          delete ctx.state;
          await T.sleep(200);
          out.dropped = amt();
        }
        // 変な引数でも落ちない。最後に開けば開く
        const tryIt = (name, fn) => { try { fn(); } catch (e) { out.errors.push(name + ': ' + e.message); } };
        tryIt('none', () => A.muffle());
        tryIt('nan', () => A.muffle(NaN, { attack: NaN, hold: NaN, release: NaN }));
        tryIt('neg', () => A.muffle(-3, { attack: -1, hold: -5, release: -2, bus: 'nope' }));
        tryIt('big', () => A.muffle(99, { attack: 0, hold: 0, release: 0, bus: 'toString' }));
        tryIt('str', () => A.muffle('x', 'y'));
        tryIt('obj', () => A.muffle({ amount: 0.5, bus: 'bgm', hold: 0.1 }));
        tryIt('null', () => A.muffle(null, null));
        tryIt('un', () => { A.unmuffle(); A.unmuffle(-1, 'zzz'); A.unmuffle(NaN, 'bgm'); A.unmuffle('x'); });
        tryIt('after', () => A.after(0.05, () => A.muffle(1, { hold: 0.05 })));
        await T.sleep(100);
        out.midBad = amt();
        A.unmuffle(0.02);
        await T.sleep(300);
        out.afterBad = amt();

        // こもっている間に、パンつきの声（ほぼ無音）を 110ms おきに出し入れする：バスがモノラル ⇔ ステレオと切りかわり続けても段差が出ない
        out.chan = {};
        for (const bus of ['bgm', 'sfx']) {
          await T.capStart();
          A.tone({ freq: 150, vol: 0.2, dur: 1.9, attack: 0.02, release: 0.02, bus: bus, dedupe: false });
          await T.sleep(300);
          const tA = T.capNow();
          A.muffle(1, { bus: bus, hold: Infinity });
          for (let k = 0; k < 10; k++) { A.tone({ freq: 900, dur: 0.03, vol: 1e-5, pan: k % 2 ? 0.5 : -0.5, attack: 0.004, release: 0.01, bus: bus, dedupe: false }); await T.sleep(110); }
          const tB = T.capNow();
          A.unmuffle(0.05);
          await T.sleep(900);
          await T.capStop();
          const lv = T.level(tA + 0.15, tB);
          out.chan[bus] = { maxStep: T.maxStep(tA + 0.15, tB), sineStep: 2 * Math.PI * 150 / T.last.sr * lv.peak, level: lv.rms, amtEnd: amt() };
        }

        // unmuffle('bgm')：口の名前だけを渡しても、その口だけが開く（全部は開かない）
        await closeAll();
        A.unmuffle('bgm');
        await T.sleep(300);
        { const m = A.stats().muffle; out.byName = { all: m.all, bgm: m.bgm, sfx: m.sfx }; }
        A.unmuffle();
        await T.sleep(300);
        out.byName.end = amt();

        // running と言いながら時刻が進まないとき（iOS の復帰直後にまれに起きる）の muffle は捨てる。
        // 止まった時計に予約すると、動きだした瞬間（ずっとあと）にこもって、hold: Infinity ならそのまま残る
        {
          const ctx = A._engine().ctx, frozenAt = ctx.currentTime;
          Object.defineProperty(ctx, 'currentTime', { configurable: true, get: () => frozenAt });
          A.tone({ freq: 440, vol: 1e-5 });               // 止まった直後。エンジンはここで「この時刻を見た」と覚える
          await T.sleep(320);
          try { A.muffle(1, { hold: Infinity }); A.muffle(1, { hold: Infinity, bus: 'bgm' }); } catch (e) { out.errors.push('stalled: ' + e.message); }
          out.stalls = A.stats().stalls;
          delete ctx.currentTime;
          await T.sleep(250);
          out.stalled = amt();
          A.muffle(1, { hold: 0.05, release: 0.02 });       // 動きだしたあとは、ふつうに効く
          await T.sleep(60);
          out.afterStall = amt();
          await T.sleep(300);
        }

        // reset()（コンテキストの作り直し）のあとも開いている
        await closeAll();
        A.reset();
        await T.sleep(500);
        out.reset = { amt: amt(), ready: A.ready };
        await T.capStart();
        A.tone({ freq: 3000, vol: 0.2, dur: 0.3, attack: 0.02, release: 0.02, dedupe: false });
        await T.sleep(500);
        await T.capStop();
        out.reset.level = T.level(0.1, 0.3).rms;
        out.warns = T.warns.slice();
        return out;
      });
      const cy = v.cycle;
      check('9.30 実機：こもっている間 3kHz のサインが 1/10 以下（−20dB）になり、hold のあと元の大きさにもどる', cy.during < cy.before * 0.1 && Math.abs(cy.after / cy.before - 1) < 0.05,
        '前 ' + f3(cy.before) + ' → こもっている間 ' + cy.during.toFixed(4) + ' → 後 ' + f3(cy.after));
      check('9.31 実機：stats().muffle が閉じぐあいを返す（1 まで閉じ、保ち、0 にもどる。開く途中で逆もどりしない）', cy.top > 0.999 && cy.topAt >= 0 && cy.topAt < 200 && cy.at300 > 0.98 && cy.end === 0 && cy.risesAfterTop === 0 && cy.n > 40,
        '最大 ' + f3(cy.top) + '（' + cy.topAt + 'ms で閉じきった）/ 0.3 秒後 ' + f3(cy.at300) + ' / 終わり ' + cy.end + ' / 逆もどり ' + cy.risesAfterTop + ' 回（' + cy.n + ' 回読んだ）');
      check('9.32 実機：60ms おきに 12 回呼び直しても段差が出ない（150Hz のサイン）', v.re.maxStep < v.re.sineStep * 1.3 && Math.abs(v.re.back / v.re.full - 1) < 0.05 && v.re.amtEnd === 0,
        '最大の段差 ' + v.re.maxStep.toFixed(5) + ' / サイン波そのものの上限 ' + v.re.sineStep.toFixed(5) + ' / 終わったあとの大きさ ' + f3(v.re.back) + '（前 ' + f3(v.re.full) + '）');
      const bk = v.back;
      check('9.33 hold: Infinity は閉じたまま。pauseAll / resumeAll のあとは開いている', bk.closed > 0.95 && bk.stays > 0.99 && bk.pause === 0 && bk.resume === 0, '閉じた ' + f3(bk.closed) + ' → 0.7 秒後 ' + f3(bk.stays) + ' → pauseAll ' + bk.pause + ' / resumeAll ' + bk.resume);
      check('9.34 画面が隠れてもどったあと・「戻る」で復元されたあと（pageshow）は開いていて、音が元の大きさで出る', bk.closed2 > 0.95 && bk.hiddenState === 'suspended' && bk.shownState === 'running' && bk.show === 0 && bk.pageshow === 0 && Math.abs(bk.level / cy.before - 1) < 0.05,
        '隠れる前 ' + f3(bk.closed2) + ' → もどったあと ' + bk.show + ' / pageshow のあと ' + bk.pageshow + ' / 3kHz の大きさ ' + f3(bk.level) + '（こもらせる前 ' + f3(cy.before) + '）');
      check('9.35 止まっているとき（中断中）の muffle は捨てる。変な引数でも例外を投げず、unmuffle で開く', v.errors.length === 0 && v.dropped === 0 && v.afterBad === 0, v.errors.join(' / ') || '中断中に頼んだあと ' + v.dropped + ' / 変な引数のあと ' + f3(v.midBad) + ' → unmuffle ' + v.afterBad);
      check('9.36 reset() のあとは開いていて、音が元の大きさで出る', v.reset.amt === 0 && v.reset.ready && Math.abs(v.reset.level / cy.before - 1) < 0.05, 'muffle ' + v.reset.amt + ' / 3kHz の大きさ ' + f3(v.reset.level));
      check('9.37 警告なし', v.warns.filter((w) => w.indexOf('[KG.Audio]') >= 0).length === 0, v.warns.join(' | ').slice(0, 200));
      const vc = v.chan;
      check('9.38 実機：こもっている間にパンつきの声が出入りしても段差が出ない（150Hz のサイン。バスごとの口）', ['bgm', 'sfx'].every((b) => vc[b].maxStep < vc[b].sineStep * 1.3 && vc[b].level > 0.15 && vc[b].amtEnd === 0),
        ['bgm', 'sfx'].map((b) => b + ': 最大の段差 ' + vc[b].maxStep.toFixed(5) + '（サイン波の上限 ' + vc[b].sineStep.toFixed(5) + '）').join(' / '));
      const bn = v.byName;
      check("9.39 unmuffle('bgm') は BGM の口だけを開く（口の名前だけを渡してよい）。unmuffle() で全部開く", bn.bgm === 0 && bn.all > 0.95 && bn.sfx > 0.5 && bn.end === 0, 'all ' + f3(bn.all) + ' / bgm ' + bn.bgm + ' / sfx ' + f3(bn.sfx) + ' → unmuffle() ' + bn.end);
      check('9.40 時刻が止まっているあいだ（running のまま）の muffle は捨てる。動きだしたあとは、ふつうに効く', v.stalled === 0 && v.stalls >= 1 && v.afterStall > 0.9, '止まっている間に頼んだあと ' + v.stalled + '（止まったと数えた回数 ' + v.stalls + '）→ 動きだしてから ' + f3(v.afterStall));
      await pl.context().close();
    }

    // ゲームの画面は開かず、音のファイルだけを空のページに読みこんで、オフラインで描く
    const gamePage = async (files) => {
      const page = await newPage();
      for (const f of files) await page.addScriptTag({ url: BASE + '/' + f });
      await page.evaluate(() => {
        const G = (window.__G = {}), A = KG.Audio, KS = ['tone', 'noise', 'note', 'chord', 'arp', 'phrase', 'hit', 'crash', 'tom'];
        // 300Hz より下を切ったあと（iPad の内蔵スピーカーのつもり。24dB/oct）の、0.4 秒窓の実効値の最大（dB）
        G.pad = (b) => {
          let d = b.getChannelData(0);
          const sr = b.sampleRate;
          for (const q of [0.541, 1.307]) {
            const w = 2 * Math.PI * 300 / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al, k = (1 + c) / 2 / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0, o = new Float32Array(d.length);
            let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
            for (let i = 0; i < d.length; i++) { const x = d[i], y = k * x - 2 * k * x1 + k * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; o[i] = y; }
            d = o;
          }
          const n = Math.floor(sr * 0.4), h = Math.floor(sr * 0.05), s = new Float64Array(d.length + 1); let mx = 0;
          for (let i = 0; i < d.length; i++) s[i + 1] = s[i] + d[i] * d[i];
          for (let i = 0; i === 0 || i + n <= d.length; i += h) mx = Math.max(mx, (s[Math.min(d.length, i + n)] - s[i]) / n);
          return 10 * Math.log10(mx + 1e-12);
        };
        // f の中で頼まれた、高さのある音を控える（音は鳴らさない）：[呼び出し名, MIDI, 何秒後, 音色]
        G.notes = (f) => {
          const out = [], old = {}, nul = { dur: 0, stop: () => {} };
          KS.forEach((k) => { old[k] = A[k]; });
          KS.forEach((k) => {
            A[k] = (x, a, b) => {
              const o = (k === 'arp' ? b : a) || {}, d = o.delay || 0, pre = o.preset || '';
              if (k === 'note') out.push([k, x, d, pre]);
              else if (k === 'arp') x.forEach((m, i) => out.push([k, m, d + i * a, pre]));
              else if (k === 'chord') x.forEach((m) => out.push([k, m, d, pre]));
              else if (k === 'phrase') out.push([k, null, d, x]);
              return nul;
            };
          });
          try { f(); } finally { KS.forEach((k) => { A[k] = old[k]; }); }
          return out;
        };
        // 時刻の表 [[秒, 関数]…] を、実機と同じように「その時刻になってから」呼んで描く
        G.play = async (dur, pre, list) => {
          const st = {}, q = list.slice().sort((a, b) => a[0] - b[0]);
          const b = await A.render({ dur, stats: st, step: 0.0125, onStep: (t) => { while (q.length && q[0][0] <= t + 0.004) q.shift()[1](); } }, pre);
          const m = A.measure(b);
          return { peak: m.peak, nan: m.nan, stolen: st.stolen, dropped: st.dropped, maxSfx: st.maxSfx, pad: G.pad(b) };
        };
      });
      return page;
    };
    const db = (v) => v.toFixed(1) + 'dB';

    // ==================================================================
    if (run(3) || run(10)) {
      section(10, '2本のゲームの効果音（足した音・変えた音）');

      // ---------------------------------------------------------------- ズバッと！ほしがえし
      const pz = await gamePage(['zuba/tune.js', 'zuba/stages.js', 'zuba/sfx.js', 'zuba/sfx-bgm.js']);
      const z = await pz.evaluate(async () => {
        const A = KG.Audio, S = ZB.Sfx, G = window.__G, out = { one: [], hi: [], scale: [] };
        const stage = (id) => { window.ZB.Game = { X: { stage: ZB.Stages.get(id) } }; };
        const one = async (name, f, dur) => { S._reset(); const b = await A.render({ dur: dur || 2 }, f), m = A.measure(b); out.one.push({ name, peak: m.peak, pad: G.pad(b), end: m.end, nan: m.nan }); };
        await one('key', () => S.key(0)); await one('strike', () => S.strike({ rank: 'A', tier: 2, combo: 3, n: 50, shape: 'sweep' }));
        await one('keyOff', () => S.keyOff());
        for (const p of [1, 2, 3, 4]) await one('unleash' + p, () => S.unleash(p));
        await one('meteor2', () => S.meteor(9, 45, 2)); await one('rushEnd', () => S.rushEnd(false)); await one('rushEndBest', () => S.rushEnd(true), 2.6); await one('rushLast', () => S.rushLast());
        await one('danger1', () => S.danger(true)); await one('danger', () => S.danger(false)); await one('pushBack', () => S.pushBack()); await one('crown', () => S.crown()); await one('odai', () => S.odai());
        await one('power1', () => S.tame('power', 1)); await one('power4', () => S.tame('power', 4));
        await one('lap0', () => S.lap(0), 4); await one('lap1', () => S.lap(1), 3.4); await one('lap2', () => S.lap(2), 3);
        // 8つの調ぜんぶで：足した音の鐘・琴・金管が、曲の音階の中にあり、高すぎない（MIDI 103 = 3.1kHz まで）
        const adds = { unleash4: () => S.unleash(4), rushEndBest: () => S.rushEnd(true), pushBack: () => S.pushBack(), crown: () => S.crown(), odai: () => S.odai(), power4: () => S.tame('power', 4), lap2: () => S.lap(2) };
        for (const k of ZB.Stages.KUNI) for (const rush of [0, 1]) {
          stage(k.id + '1'); S.bgmFlush(); S.bgmStart(); if (rush) S.bgmMode('rush');
          const T = S.tone, pcs = T.scale.map((x) => (T.root + T.shift + x) % 12);
          for (const n in adds) {
            S._reset();
            const got = G.notes(adds[n]).filter((e) => e[1] != null);
            const top = Math.max(...got.map((e) => e[1])), bad = got.filter((e) => pcs.indexOf(e[1] % 12) < 0).length;
            if (top > 103 + (n === 'odai' ? 5 : 0)) out.hi.push(k.id + (rush ? '(流星)' : '') + '/' + n + '=' + top);
            if (bad) out.scale.push(k.id + '/' + n + '×' + bad);
          }
          S.bgmStop(0);
        }
        // 同じ瞬間に頼まれた合図の順番：いきおい → おしかえした → おうかん → おだい（重ならずに、続けて鳴る）
        S._reset();
        out.order = [() => S.ikioi(4), () => S.pushBack(), () => S.crown(), () => S.odai()].map((f) => { const t = G.notes(f).filter((e) => e[0] === 'arp').map((e) => e[2]); return [Math.min(...t), Math.max(...t)]; });
        S._reset();
        out.alone = [() => S.pushBack(), () => S.crown(), () => S.odai()].map((f) => { S._reset(); return Math.min(...G.notes(f).filter((e) => e[0] === 'arp').map((e) => e[2])); });
        // とどめの一撃で おうかんの線を こえたときは鳴らさない／国をとった曲のすぐあとの しゅう の場面は、同じ曲をくり返さない
        S._reset(); G.notes(() => S.finisher()); out.finCrown = G.notes(() => S.crown()).length;
        S._reset(); const ph = (f) => G.notes(f).filter((e) => e[0] === 'phrase').map((e) => e[3]).join(' ');
        out.lapFirst = ph(() => S.lap(0)); out.lapAgain = ph(() => S.lap(0)); out.took = (S._reset(), ph(() => S.took(true)));
        // 本物の重なり（時刻は、ゲームの中の呼び出しどおり）
        const hit = (tier, x) => () => S.strike(Object.assign({ rank: 'S', tier, combo: 11, n: [14, 34, 60, 110][tier], shape: 'sweep' }, x));
        const stars = (t) => Array.from({ length: 24 }, (v, i) => [t + 0.45 + i * 0.03, () => S.starLand()]);
        const scene = async (st, lv, mode, dur, list) => { S._reset(); stage(st); return G.play(dur, () => { S.bgmFlush(); S.bgmStart(); if (mode) S.bgmMode(mode); S.bgmLevel(lv); }, list); };
        const T = 1.6;
        out.sc = {
          '流星の終わり＋新記録 → 大乱戦': await scene('take1', 4, 'rush', 4.6, [[T - 1.1, () => S.meteor(8, 40, 2)], [T, () => S.meteor(9, 45, 2)], [T, () => { S.bgmMode('melee'); S.meleeIn(); }], [T + 0.48, () => S.rushEnd(true)], ...stars(T)]),
          '特大＋いきおい＋おしかえした＋おうかん': await scene('kusa2', 3, '', 4, [[T, () => S.ikioi(4)], [T, () => S.pushBack()], [T, hit(3, { fancy: true })], [T, () => S.step()], [T + 0.017, () => S.crown()], ...stars(T)]),
          '武将をたおす＋星の玉＋おだい → 流星': await scene('kusa3', 4, 'duel', 4.6, [[T, () => S.unleash(2)], [T, hit(3, { heavy: true })], [T, () => S.armor()], [T, () => S.bossDown()], [T, () => S.odai()], [T + 0.95, () => { S.bgmMode('rush'); S.rushStart(); }], ...stars(T)]),
          'じっくりの一撃＋いちばん大きい玉': await scene('yuki3', 4, 'calm', 4.6, [[T, () => S.unleash(4)], [T, hit(3, { heavy: true })], [T, () => S.armor()], [T + 0.02, () => S.bgmMode('gen')], ...stars(T)]),
        };
        // 2しゅうめ の曲：8つの設定 × 前奏2種（後半から始まる曲もある）
        out.bgm = [];
        for (const k of ZB.Stages.KUNI) for (const half of [false, true]) {
          let st = null; for (let i = 0; i < 24 && !st; i++) { const x = ZB.Stages.at(i, 2); if (x.bgm === k.id && !!x.half === half) st = x; }
          if (!st) { out.bgm.push({ id: k.id + half, rms: 0, peak: 9 }); continue; }
          window.ZB.Game = { X: { stage: st } };
          const m = A.measure(await A.render({ dur: 7, step: 0.05, onStep: () => {} }, () => { S.bgmFlush(); S.bgmStart(); S.bgmLevel(2); }));
          out.bgm.push({ id: st.id + '=' + k.id, rms: m.rms, peak: m.peak });
        }
        return out;
      });
      const zo = (n) => z.one.find((r) => r.name === n);
      console.log('  ズバッと：' + z.one.map((r) => r.name + ' ' + f3(r.peak) + '/' + db(r.pad)).join('  '));
      check('10.1 ズバッと：割れない・無音でない・NaN なし（' + z.one.length + ' 音）', z.one.every((r) => r.peak < 0.95 && r.peak > 0.05 && !r.nan), '最大 ' + f3(Math.max(...z.one.map((r) => r.peak))));
      check('10.2 ズバッと：足した音が、iPad の内蔵スピーカー（300Hz より上だけ）でも聞こえる大きさ（合図は −28〜−9dB）', z.one.filter((r) => ['key', 'keyOff', 'danger'].indexOf(r.name) < 0).every((r) => r.pad > -28 && r.pad < -9), z.one.filter((r) => ['key', 'keyOff', 'danger'].indexOf(r.name) < 0 && !(r.pad > -28 && r.pad < -9)).map((r) => r.name + ' ' + db(r.pad)).join(', '));
      check('10.3 受け取らなかったキーの「コッ」は、聞こえて、ふつうのキーより小さい（−2〜−14dB）', zo('keyOff').pad < zo('key').pad - 2 && zo('keyOff').pad > zo('key').pad - 14, 'keyOff ' + db(zo('keyOff').pad) + ' / key ' + db(zo('key').pad));
      check('10.4 星の玉は、段が上がるほど大きい', [1, 2, 3].every((p) => zo('unleash' + (p + 1)).pad > zo('unleash' + p).pad), [1, 2, 3, 4].map((p) => db(zo('unleash' + p).pad)).join(' → '));
      check('10.5 8つの調ぜんぶで、きらきらのてっぺんが 3.1kHz 以下（4〜5kHz の鐘が続くと耳に痛い）', z.hi.length === 0, z.hi.join(', '));
      check('10.6 8つの調ぜんぶで、足した音が曲の音階の中', z.scale.length === 0, z.scale.join(', '));
      const od = z.order;
      check('10.7 合図が同じ瞬間に重なったら、順番に鳴る（いきおい → おしかえした → おうかん → おだい）。1つだけなら待たない', od.every((v, i) => i === 0 || v[0] > od[i - 1][1]) && od[3][0] < 1.3 && z.alone.every((v) => v <= 0.17), od.map((v) => f3(v[0]) + '〜' + f3(v[1])).join(' → ') + ' / 1つだけ ' + z.alone.map(f3).join(' '));
      check('10.8 とどめの一撃では おうかんの合図を鳴らさない／しゅう の場面は、国をとった曲のすぐあとなら別の曲', z.finCrown === 0 && z.lapFirst === z.took && z.lapAgain !== z.took && z.lapAgain.length > 0, '');
      for (const k in z.sc) console.log('  重なり：' + k + '  peak ' + f3(z.sc[k].peak) + '  声 ' + z.sc[k].maxSfx + '/28  止めた ' + z.sc[k].stolen + '  あきらめた ' + z.sc[k].dropped);
      const zs = Object.keys(z.sc).map((k) => z.sc[k]);
      check('10.9 本物の重なり（4 場面）で、割れない・声の上限で音が切られない', zs.every((r) => r.peak < 0.95 && !r.nan && r.stolen === 0 && r.dropped === 0), '');
      check('10.10 2しゅうめ の曲（前奏2種 × 8つの設定）の実効値が 0.05〜0.1・割れない', z.bgm.length === 16 && z.bgm.every((r) => r.rms >= 0.05 && r.rms <= 0.1 && r.peak < 0.95), z.bgm.map((r) => r.id + ' ' + f3(r.rms)).join(' '));
      await pz.context().close();

      // ---------------------------------------------------------------- ほしのぼり
      const pn = await gamePage(['nobori/tune.js', 'nobori/sfx.js']);
      const n = await pn.evaluate(async () => {
        const A = KG.Audio, S = NB.Sfx, G = window.__G, out = { one: [], scale: [], count: 0 };
        const PENTA = [[0, 2, 4, 7, 9], [0, 2, 5, 7, 9], [2, 4, 7, 9, 11]], vol = NB.Tune.SFX.BGM_VOL;
        const L = (c, x) => { S.landNote(c); S.launch(Object.assign({ combo: c, gear: 5, rank: 'S', air: true, w: 1, streak: 4 }, x)); };
        const begin = (g) => { S._reset(); S.startBgm(g); S.setGear(g); S._state().step = 6; S._state().combo = 7; };
        const one = async (name, f, dur) => {
          NB.Tune.SFX.BGM_VOL = 0;
          const b = await A.render({ dur: dur || 2, step: 0.025, onStep: () => {} }, () => { begin(3); f(); }), m = A.measure(b);
          NB.Tune.SFX.BGM_VOL = vol;
          out.one.push({ name, peak: m.peak, pad: G.pad(b), nan: m.nan });
        };
        await one('launch', () => L(7, { gear: 3 }));
        const adds = { star: () => S.star(false), starGold: () => S.star(true), dashEnd2: () => S.dashEnd(2, false), dashEnd6: () => S.dashEnd(6, true), finalAsk: () => S.finalAsk(), galaxy: () => S.galaxy(), twilight: () => S.twilight(), drillFloor1: () => S.drillFloor(1), drillFloor6: () => S.drillFloor(6),
          clockStop: () => S.clockStop(), fork: () => S.fork(), forkGoEasy: () => S.forkGo(false), forkGoHard: () => S.forkGo(true), treasure: () => S.treasure(false), treasureX3: () => S.treasure(true), naoAll: () => S.naoAll(), present: () => S.present('deco'), presentUp: () => S.present('chara') };      // 第8版：考え中・分かれ道・星のかけら・なおしを ぜんぶ
        for (const k in adds) await one(k, adds[k], 2.2);
        // BGM を回しながら、どの小節でも、足した音が その小節の和音の音階の中にあるか（調はゾーンごと）
        const song = S._song();
        for (const zone of [0, 1, 2, 3, 4]) {
          await A.render({ dur: 9, step: 0.05, onStep: (t) => {
            const B = S._bgm(), p = B && B.position(); if (!p || t < 0.5) return;
            const info = song.info[p.pattern]; if (!info) return;
            const pcs = PENTA[song.chords[info.ch[p.bar % info.ch.length]][2]], bad = [];
            for (const k of ['star', 'starGold', 'dashEnd6', 'galaxy', 'twilight', 'drillFloor1', 'drillFloor6', 'clockStop', 'fork', 'forkGoEasy', 'forkGoHard', 'treasure', 'treasureX3']) {
              const st = S._state(), keep = [st.skyAt, st.starAt]; st.skyAt = st.starAt = -9;
              const hushed = st.hush; st.hush = false;
              G.notes(adds[k]).forEach((e) => { if (e[1] == null) return; out.count++; if (pcs.indexOf((((e[1] - info.key - B.transpose) % 12) + 12) % 12) < 0) bad.push(k); });
              st.skyAt = keep[0]; st.starAt = keep[1]; st.hush = hushed;
            }
            if (bad.length) out.scale.push('z' + zone + ' ' + (p.bar + 1) + '小節 ' + bad.join(','));
          } }, () => { NB.Tune.SFX.BGM_VOL = vol; begin(4); if (zone) { S._bgm().setPattern('z' + zone, 'now'); const st = S._state(); st.pat = st.heard = 'z' + zone; st.key = NB.Tune.SFX.ZONE_KEY[zone]; } });
        }
        // 本物の重なり：さいごの1問 → 答え＋星座＋流星ダッシュのしめ＋ラストジャンプ → 結果
        const fin = (extra) => G.play(5.4, () => begin(5), [[0.3, () => S.overtime()], [1.0, () => S.finalAsk()], [2.4, () => S.key(0)], [2.6, () => L(9, { over: 2, w: 1.8 })], [2.6, extra], [2.6, () => { S.lastJump(); S.calm(); }], [3.85, () => { S.result(true, 'gold'); S.unlock2('zoo'); }]]);
        out.sc = {
          'さいごの1問：星座（金）＋ダッシュ＋ラストジャンプ': await fin(() => { S.star(true); S.dashEnd(6, true); }),
          'さいごの1問：みがいた星座＋星座＋ダッシュ＋ラストジャンプ': await fin(() => { S.polish(true); S.star(true); S.dashEnd(6, true); }),
          '分かれ道の むずかしいほうを ×4 で決めた（大ジャンプ＋かけら）→ つぎの分かれ道': await G.play(4.4, () => begin(5), [[1, () => { L(9, { w: 2.6 }); S.treasure(true); S.gauge(0.05); }], [2.6, () => { L(10); S.fork(); }], [3.4, () => S.forkGo(true)]]),
          'ばね雲＋ギア5＋ダッシュ': await G.play(3.4, () => begin(4), [[1, () => { S.gearUp(5); L(8); S.spring(); S.dashEnd(6, true); S.gauge(0.05); }], [1.45, () => S.land({ note: 9 })]]),
        };
        return out;
      });
      const no = (k) => n.one.find((r) => r.name === k);
      console.log('  ほしのぼり：' + n.one.map((r) => r.name + ' ' + f3(r.peak) + '/' + db(r.pad)).join('  '));
      check('10.11 ほしのぼり：割れない・無音でない・iPad のスピーカーでも聞こえる大きさ（−24〜−12dB。正解の音より大きくしない＋4dB まで）', n.one.every((r) => r.peak < 0.95 && !r.nan && r.pad > -24 && r.pad < -12 && r.pad < no('launch').pad + 4), n.one.filter((r) => !(r.pad > -24 && r.pad < -12 && r.pad < no('launch').pad + 4)).map((r) => r.name + ' ' + db(r.pad)).join(', '));
      check('10.12 ほしのぼり：足した音が、いま鳴っている小節の和音の音階の中（5 つの空・' + n.count + ' 音）', n.scale.length === 0 && n.count > 500, n.scale.slice(0, 4).join(' / '));
      for (const k in n.sc) console.log('  重なり：' + k + '  peak ' + f3(n.sc[k].peak) + '  声 ' + n.sc[k].maxSfx + '/28  止めた ' + n.sc[k].stolen + '  あきらめた ' + n.sc[k].dropped);
      check('10.13 本物の重なり（4 場面）で、割れない・声の上限で音が切られない', Object.keys(n.sc).every((k) => { const r = n.sc[k]; return r.peak < 0.95 && !r.nan && r.stolen === 0 && r.dropped === 0; }), '');
      await pn.context().close();
    }

    // ==================================================================
    if (run(11)) {
      section(11, '仕上げで足した音（正解の一撃をかくさない・耳ざわりでない・こわくない・曲と合う）');
      // ページの中で使う道具（gamePage の __G に足す）
      const more = (page) => page.evaluate(() => {
        const G = window.__G, A = KG.Audio, SR = 44100;
        const biquad = (d, w0, q, high) => {
          const w = 2 * Math.PI * w0 / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al, k = (high ? 1 + c : 1 - c) / 2 / a0, m = high ? -2 : 2, a1 = -2 * c / a0, a2 = (1 - al) / a0, o = new Float32Array(d.length);
          let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
          for (let i = 0; i < d.length; i++) { const x = d[i], y = k * x + m * k * x1 + k * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; o[i] = y; }
          return o;
        };
        G.lo = (d) => biquad(biquad(d, 400, 0.707), 150, 0.707, true);                     // 太鼓の胴（150〜400Hz）
        G.mono = (b) => { const L = b.getChannelData(0), R = b.getChannelData(1), d = new Float32Array(L.length); for (let i = 0; i < d.length; i++) d[i] = (L[i] + R[i]) / 2; return d; };
        G.hp = (d) => biquad(biquad(d, 300, 0.541, true), 300, 1.307, true);             // iPad の内蔵スピーカーのつもり
        G.rms = (d, a, b) => { let s = 0; const i0 = Math.max(0, Math.floor(a * SR)), i1 = Math.min(d.length, Math.floor(b * SR)); for (let i = i0; i < i1; i++) s += d[i] * d[i]; return 10 * Math.log10(s / Math.max(1, i1 - i0) + 1e-12); };
        // 低い所（300Hz まで）が −24dB より大きいまま続く、いちばん長い時間（秒）
        G.low = (d) => { const l = biquad(biquad(d, 300, 0.541), 300, 1.307); let run = 0, best = 0; for (let t = 0; t + 0.05 <= d.length / SR; t += 0.05) { run = G.rms(l, t, t + 0.05) > -24 ? run + 0.05 : 0; best = Math.max(best, run); } return best; };
        // にごり：1.2kHz より下の音の山どうしのぶつかり（Plomp-Levelt の曲線）を、大きさで割った値。0.12 をこえたまま、大きい音（−28dB〜）が続く いちばん長い時間（秒）
        G.rough = (d) => {
          const N = 8192, H = 2205; let run = 0, best = 0;
          for (let p = 0; p < d.length; p += H) {
            const re = new Float64Array(N), im = new Float64Array(N);
            for (let i = 0; i < N; i++) re[i] = (d[p + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
            for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
            for (let len = 2; len <= N; len <<= 1) { const an = -2 * Math.PI / len, hf = len / 2; for (let k = 0; k < hf; k++) { const cr = Math.cos(an * k), ci = Math.sin(an * k); for (let i = k; i < N; i += len) { const q = i + hf, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr; re[q] = re[i] - xr; im[q] = im[i] - xi; re[i] += xr; im[i] += xi; } } }
            const hz = SR / N, mag = (k) => Math.hypot(re[k], im[k]) / (N / 4), a = [], pk = []; let e = 0, top = 0, sum = 0, dis = 0;
            for (let k = 0; k * hz < 1210; k++) { a[k] = mag(k); if (k * hz > 50) { e += a[k] * a[k] / 3; top = Math.max(top, a[k]); } }
            for (let k = Math.ceil(50 / hz); k * hz < 1200; k++) if (a[k] > a[k - 1] && a[k] >= a[k + 1] && a[k] > top * 0.05) pk.push([k * hz, a[k]]);
            for (let i = 0; i < pk.length; i++) { sum += pk[i][1]; for (let j = 0; j < i; j++) { const y = 0.24 / (0.0207 * pk[j][0] + 18.96) * (pk[i][0] - pk[j][0]); dis += Math.min(pk[i][1], pk[j][1]) * (Math.exp(-3.51 * y) - Math.exp(-5.75 * y)); } }
            run = 10 * Math.log10(e + 1e-12) > -28 && dis / (sum || 1) > 0.12 ? run + 0.05 : 0; best = Math.max(best, run);
          }
          return best;
        };
        // 頼まれた音の高さ（MIDI）ぜんぶ：note・arp・chord・phrase と、とくに tones:true のとき tone（はじめと おわりの高さ）
        G.pitches = (f, tones) => {
          const out = [], keep = A.tone; let hold = null;
          const list = (g) => { const got = G.notes(g); got.forEach((e) => { if (e[0] !== 'phrase') out.push(typeof e[1] === 'number' ? e[1] : A.midi(e[1])); else String(e[3]).split(/[\s|]+/).forEach((t) => { t.replace(/[!?]$/, '').split('+').forEach((x) => { if (/^[A-G]/.test(x)) out.push(A.midi(x)); }); }); }); };
          if (!tones) { list(f); return out; }
          list(() => { hold = A.tone; A.tone = (o) => { [o.freq, o.slideTo || o.freq].forEach((h) => out.push(69 + 12 * Math.log2(h / 440))); return hold(o); }; f(); });
          A.tone = keep;
          return out;
        };
        // 1つの音の数字
        G.one = async (name, f, dur, o) => { const b = await A.render(Object.assign({ dur: dur || 2 }, o), f), m = A.measure(b), d = G.mono(b); return { name, peak: m.peak, nan: m.nan, rise: m.rise, fall: m.fall, len: m.end, pad: G.pad(b), low: G.low(d), rough: G.rough(d), start: m.start }; };
      });
      const bad = (list, f, v) => list.filter(f).map((r) => r.name + ' ' + v(r)).join(', ');
      // 仕上げの前の版（コミット 77df9a0）を、同じ道具で測った数字 [最大, 300Hz より上の大きさ dB, 立ち上がり ms, −20dB まで ms]
      const same = (r, v) => Math.abs(r.peak - v[0]) < 0.02 && Math.abs(r.pad - v[1]) < 0.3 && r.rise <= v[2] + 0.5 && Math.abs(r.fall - v[3]) <= 20;

      // ---------------------------------------------------------------- ズバッと！ほしがえし
      const pz = await gamePage(['zuba/tune.js', 'zuba/stages.js', 'zuba/sfx.js', 'zuba/sfx-bgm.js']);
      await more(pz);
      const z = await pz.evaluate(async () => {
        const A = KG.Audio, S = ZB.Sfx, G = window.__G, out = { hit: [], one: [], hi: [], scale: [], mask: [], sc: {} };
        const stage = (id) => { window.ZB.Game = { X: { stage: ZB.Stages.get(id) } }; };
        const hit = (tier, x) => S.strike(Object.assign({ rank: tier > 2 ? 'S' : tier ? 'A' : 'B', tier, combo: [1, 3, 3, 11][tier], n: [14, 30, 50, 110][tier], shape: 'sweep' }, x));
        for (const t of [0, 1, 2, 3]) out.hit.push(await G.one('一撃' + t, () => { S._reset(); hit(t); }, 2.2));
        // ほかの音と いっしょに鳴る一撃：頭 60ms と 0.06〜0.25 秒（300Hz より上）。声の上限に当てないように音を へらすとき、いちばん気持ちいい一撃が軽くなっていないか
        out.combo = [];
        for (const [name, f] of [['からっぽ（特大）＋そうくずれ', () => { hit(3, { rank: 'A', combo: 6, clear: true }); S.kuzure(); }], ['からっぽ（中）＋そうくずれ', () => { hit(1, { combo: 6, n: 40, clear: true }); S.kuzure(); }],
          ['つばぜり合いに勝つ', () => { S.armor(); hit(3, { rank: 'A', combo: 6 }); }], ['玉（3）を放つ', () => { S.unleash(3); hit(3, { rank: 'A', combo: 6 }); }], ['いきおい 4', () => { S.ikioi(4); hit(3, { rank: 'A', combo: 6 }); }],
          ['はねかえす', () => { S.pushBack(); hit(3, { combo: 6, shape: 'triple' }); }], ['つばぜり合いに勝って からっぽ', () => { S.armor(); S.unleash(2); hit(3, { rank: 'A', combo: 6, clear: true }); S.kuzure(); }]]) {
          const d = G.hp(G.mono(await A.render({ dur: 1 }, () => { S._reset(); f(); })));
          out.combo.push({ name, a: G.rms(d, 0, 0.06), b: G.rms(d, 0.06, 0.25) });
        }
        const adds = {
          waveIn0: () => S.waveIn(0), waveIn1: () => S.waveIn(1), waveIn2: () => S.waveIn(2), threatCharge: () => S.threat('charge'), threatBoss: () => S.threat('boss'), 'threatBeat0.1': () => S.threatBeat(0.1), threatBeat1: () => S.threatBeat(1),
          flagDown: () => S.flagDown(), flagUp: () => S.flagUp(), waza: () => S.waza(), wazaReady: () => S.wazaReady(), chip: () => S.chip(1), clash1: () => S.chip(1, true), clash4: () => S.chip(4, true), wake: () => S.wake(), hero: () => S.hero(),
          take: () => S.rule('take'), yuki: () => S.rule('yuki'), umi: () => S.rule('umi'), kazan: () => S.rule('kazan'), machi: () => S.rule('machi'), guard: () => S.friend(true), push: () => S.friend(false),
          stepIn: () => S.stepIn(), held: () => S.held(), threatWait: () => S.threatWait(), pinch: () => S.pinch(true), lamp0: () => S.lamp(0), lamp1: () => S.lamp(1), lamp5: () => S.lamp(5), reverse: () => S.reverse(), lastIn: () => S.lastIn(), lastWin: () => S.lastWin(), lost: () => S.lost(), strongIn: () => S.strongIn(), kiwa: () => S.kiwa(), dodge: () => S.dodge(), pickIn: () => S.pickIn(), pickOn: () => S.pickOn(false), pickBig: () => S.pickOn(true), lordLand: () => S.lordLand(), lordHalf: () => S.lordReact(false), lordLow: () => S.lordReact(true), taunt: () => S.taunt(), gateDown: () => S.gateDown(), gateCrack1: () => S.gateCrack(1), gateCrack5: () => S.gateCrack(5), gateBreak: () => S.gateBreak(), heatUp1: () => S.heatUp(1), heatUp3: () => S.heatUp(3),
          naoOk1: () => S.naoOk(1, 3), naoOk3: () => S.naoOk(3, 3), naoOk5: () => S.naoOk(5, 5), naoDone: () => S.naoDone(true), naoPart: () => S.naoDone(false), assist: () => S.assist(), reveal: () => S.reveal(), hint: () => S.hint(),
          'poke:hero': () => S.poke('hero'), 'poke:pet': () => S.poke('pet'), 'poke:mob': () => S.poke('mob'), 'poke:boss': () => S.poke('boss'), 'poke:foe': () => S.poke('foe'), 'poke:friend': () => S.poke('friend'),
        };
        for (const k in adds) out.one.push(await G.one(k, () => { S._reset(); adds[k](); }, 2.6));
        // 高さ：8つの国 × ふつう・流星・総大将の曲
        const pitched = ['held', 'threatWait', 'pinch', 'lamp1', 'lamp5', 'reverse', 'lastIn', 'lastWin', 'lost', 'strongIn', 'kiwa', 'dodge', 'pickIn', 'pickOn', 'pickBig', 'lordHalf', 'lordLow', 'taunt', 'heatUp1', 'heatUp3', 'flagDown', 'flagUp', 'waza', 'wazaReady', 'wake', 'hero', 'guard', 'push', 'naoOk1', 'naoOk3', 'naoOk5', 'naoDone', 'naoPart', 'assist', 'reveal', 'hint'], voices = ['clash1', 'clash4', 'poke:hero', 'poke:pet', 'poke:mob', 'poke:boss', 'poke:foe', 'poke:friend'];
        out.count = 0;
        for (const k of ZB.Stages.KUNI) for (const m of ['', 'rush', 'gen']) {
          stage(k.id + '1'); S.bgmFlush(); S.bgmStart(); if (m) S.bgmMode(m);
          const T = S.tone, pcs = T.scale.map((x) => (T.root + T.shift + x) % 12);
          for (const n of pitched.concat(voices)) {
            S._reset();
            const solo = voices.indexOf(n) >= 0, ps = G.pitches(() => { const tk = A.tone; adds[n](); A.tone = tk; }, solo).filter((p) => !solo || p > 65), top = Math.max(...ps);      // つばぜり合いの太鼓（〜260Hz）は数えない
            out.count += ps.length;
            if (top > 103.1) out.hi.push(k.id + m + '/' + n + '=' + top.toFixed(1));
            if (ps.some((p) => pcs.every((c) => Math.abs((((p - c) % 12) + 18) % 12 - 6) > 0.1))) out.scale.push(k.id + m + '/' + n);
          }
          S.bgmStop(0);
        }
        // 正解の一撃（中）を T に鳴らし、足した音だけ・一撃だけを別々に描いて くらべる（300Hz より上）。[頭 60ms, 0.06〜0.25 秒] の「一撃 − 足した音」dB
        const T = 0.8, sil = (keep, list) => { const KS = ['tone', 'noise', 'note', 'chord', 'arp', 'phrase', 'hit', 'crash'], old = {}, nul = () => ({ dur: 0, stop: () => {} }); return list.map(([t, f, isHit]) => [t, () => { if (isHit === keep) return f(); KS.forEach((k) => { old[k] = A[k]; A[k] = nul; }); try { f(); } finally { KS.forEach((k) => { A[k] = old[k]; }); } }]); };
        const part = async (list, keep) => { S._reset(); const q = sil(keep, list), b = await A.render({ dur: 1.6, step: 0.0125, onStep: (t) => { while (q.length && q[0][0] <= t + 0.004) { const x = q.shift(); if (x[1]) x[1](); } } }, () => {}); return G.hp(G.mono(b)); };
        const mask = async (name, dt, f) => {
          const list = [[T, () => hit(2), true], [T + dt, f, false]].sort((a, b) => a[0] - b[0]), h = await part(list, true), o = await part(list, false);
          out.mask.push({ name, a: G.rms(h, T, T + 0.06) - G.rms(o, T, T + 0.06), b: G.rms(h, T + 0.06, T + 0.25) - G.rms(o, T + 0.06, T + 0.25) });
        };
        // 一撃の 0.0875 秒あとに頼まれる「つぎの場面の合図」（実走で いつもこの間）
        for (const [n, f] of [['来るぞ（突撃）', () => S.threat('charge')], ['来るぞ（大技）', () => S.threat('boss')], ['武将の登場', () => S.bossIn()], ['流星タイム', () => S.rushStart()], ['にげ武将', () => S.nigeIn()], ['つばぜり合い', () => S.chip(2, true)]]) await mask(n, 0.0875, f);
        // 一撃と同じ瞬間・すぐ前に鳴る音
        for (const [n, dt, f] of [['来るまでの太鼓', -0.05, () => S.threatBeat(1)], ['はねかえした', 0, () => S.pushBack()], ['必殺技が たまった', 0, () => S.wazaReady()], ['はたが もどる', 0, () => S.flagUp()], ['敵が1歩', 0, () => S.stepIn()], ['ふみとどまる', 0, () => S.held()], ['ぎゃくてん', 0, () => S.reverse()], ['灯が ともる', 0, () => S.lamp(3)], ['字の一撃', -0.12, () => S.chip(1)], ['群れが来る（大）', -0.3, () => S.waveIn(2)],
          ['竹', 0, () => S.rule('take')], ['雪玉', 0, () => S.rule('yuki')], ['船', 0, () => S.rule('umi')], ['火柱', 0, () => S.rule('kazan')], ['大だて', 0, () => S.rule('machi')]]) await mask(n, dt, f);
        // 来るまでの太鼓が、曲の 16 分音符にのっている
        out.off = 0;
        for (const id of ['kusa1', 'take1', 'kazan1']) await A.render({ dur: 5, step: 0.0125, onStep: (t) => { if (t < 1.5 || Math.floor(t / 0.0125) % 13) return; const g = S.grid(0), g2 = S.grid(0.3), b = S.beat(1), s = 15 / ({ kusa1: 126, take1: 112, kazan1: 124 })[id]; out.off = Math.max(out.off, Math.abs(g - b), Math.abs((g2 - b) / s - Math.round((g2 - b) / s)) * s, g2 < 0.2 || g2 > 0.5 ? 1 : 0); } }, () => { S._reset(); stage(id); S.bgmFlush(); S.bgmStart(); S.bgmLevel(2); });
        // 実走で見つかった重なり（時刻は、ゲームの中の呼び出しどおり）
        const T2 = 1.6, stars = Array.from({ length: 24 }, (v, i) => [T2 + 0.45 + i * 0.03, () => S.starLand()]), big = (x) => [T2, () => S.strike(Object.assign({ rank: 'S', tier: 3, combo: 11, n: 110, shape: 'triple' }, x))];
        const scene = async (st, lv, mode, dur, list) => { S._reset(); stage(st); return G.play(dur, () => { S.bgmFlush(); S.bgmStart(); if (mode) S.bgmMode(mode); S.bgmLevel(lv); }, list.concat(stars)); };
        out.sc['つばぜり合いに勝って からっぽ ＋そうくずれ → 流星'] = await scene('kusa3', 3, 'melee', 4.6, [[T2, () => S.armor()], [T2, () => S.unleash(3)], big({ clear: true, shape: 'sweep' }), [T2, () => S.step()], [T2, () => S.kuzure()], [T2 + 0.0875, () => { S.bgmMode('rush'); S.rushStart(); }]]);
        out.sc['いきおい ＋からっぽ ＋そうくずれ → 武将'] = await scene('yuki2', 3, '', 4.6, [[T2, () => { S.bgmLevel(4); S.ikioi(4); }], [T2, () => S.rule('yuki')], big({ clear: true }), [T2, () => S.step()], [T2, () => S.kuzure()], [T2, () => S.bgmMode('duel')], [T2 + 0.0875, () => S.bossIn()]]);
        // （own = はたが もどる・のこり1本 の合図が、もっと大きいお祝いに ゆずって 自分で止まる声の数）
        out.sc['ぎゃくてん（はたが もどる ＋いきおい）'] = Object.assign(await scene('umi2', 3, '', 3.4, [[T2, () => { S.bgmLevel(3); S.ikioi(3); }], [T2, () => { S.flagUp(); S.pinch(false); S.reverse(); }], big({ fancy: true }), [T2, () => S.step()]]), { own: 4 });
        out.sc['さいごの しょうぶに 勝つ'] = Object.assign(await scene('umi2', 3, 'last', 3.6, [big({ heavy: true }), [T2, () => { S.armor(); S.lamp(4); S.flagUp(); S.pinch(true); S.lastWin(); S.bgmMode('battle'); }]]), { own: 9 });
        // 必殺技の見せ場の中で、つぎの式に答える（速い子は 0.4〜1.1 秒）：技も一撃も切られない
        for (const dt of [0.41, 0.82, 0.95, 1.1]) out.sc['必殺技の ' + dt + ' 秒後に正解'] = await scene('kusa1', 4, '', 3.8, [[T2, () => S.waza('girl')], [T2 + dt, () => { S.strike({ rank: 'S', tier: 3, combo: 11, n: 110, shape: 'triple' }); S.step(); }]]);
        out.sc['必殺技の 0.9 秒後に 総大将への一撃'] = await scene('kusa3', 4, 'gen', 3.8, [[T2, () => S.waza('boy')], [T2 + 0.9, () => { S.strike({ rank: 'S', tier: 3, combo: 11, n: 110, shape: 'sweep', heavy: true }); S.armor(); }]]);
        // 必殺技は、ふだんの いちばん大きい一撃よりも 大きく・低く・長く、直前が しずか
        const hitOf = async (f, at) => { S._reset(); const m = G.mono(await A.render({ dur: 3 }, f)), h = G.hp(m), l = G.lo(m), top = (d, w) => { let b = -99; for (let t = at; t < at + 0.6; t += 0.02) b = Math.max(b, G.rms(d, t, t + w)); return b; }; let len = 0; for (let t = at; t < 2.9; t += 0.02) if (G.rms(h, t, t + 0.02) > -32) len += 0.02; return { all: top(h, 0.4), low: top(l, 0.2), head: G.rms(h, at, at + 0.06), before: at ? G.rms(h, at - 0.06, at - 0.005) : -99, len }; };
        out.wz = { top: await hitOf(() => hit(3), 0), full: await hitOf(() => { S.unleash(4); hit(3, { clear: true }); S.kuzure(); }, 0) };
        for (const id of ['girl', 'boy', 'fox', 'kage']) out.wz[id] = await hitOf(() => S.waza(id), 0.9);
        // のこり1本・さいごの しょうぶ
        out.last = [];
        for (const k of ZB.Stages.KUNI) for (const l of [0, 4]) {
          S._reset(); stage(k.id + '1');
          const lenBar = 240 / 100, b = await A.render({ dur: 41, step: 0.05, onStep: () => {} }, () => { S.bgmFlush(); S.bgmStart(); S.bgmLevel(0); S.bgmMode('last'); S.lit(l); }), m = A.measure(b), d = G.mono(b);
          out.last.push({ name: k.id + (l ? '（灯4つ）' : ''), rms: m.rms, peak: m.peak, low: G.low(d), rough: l ? 0 : G.rough(d.subarray(0, 44100 * 12)), a: G.rms(d, 1, 9), b: G.rms(d, 24, 40), hz: lenBar });
        }
        const LASTN = {}; { const sq = A.seq; let def = null; A.seq = (x) => { def = x; return sq(x); }; for (const id of ['kusa1', 'take1', 'yuki1']) { stage(id); S.bgmFlush(); S.warm(); const P = def.patterns.last; LASTN[id] = ['bass', 'koto', 'fue', 'kira', 'shami'].map((t) => String(P[t] || '')).join(' ').split(/[\s|+]+/).filter((t) => /^[A-G]/.test(t)).map((t) => t.replace(/[-0-9!?]+$/, '')); } A.seq = sq; S.bgmFlush(); }
        out.lastNotes = Object.keys(LASTN).map((k) => LASTN[k].filter((t) => ['D', 'G', 'A'].indexOf(t) < 0).length + '/' + LASTN[k].length);
        // 鼓動：2拍ごとの頭にのる・7つ目から小さい・考えこんでいる間は鳴らない
        out.pulse = { off: 0, n: 0, vols: [], quiet: 0 };
        for (const id of ['kusa1', 'take1', 'hoshi1']) {
          S._reset(); stage(id); S.pulse(true); S.pulse(false); window.ZB.Game.scene = 'play'; let nx = 2, dl = [];
          await A.render({ dur: 14, step: 0.0125, onStep: (t) => {
            if (t < nx) return;
            const tk = A.tone, got = []; A.tone = (o) => { got.push(o); return { stop: () => {} }; }; const w = S._pulse(); A.tone = tk; nx = t + w;
            const hd = got.filter((o) => o.tag === 'tkpu1')[0]; if (hd) { const pos = S._bgm(), at = A.now() + hd.delay, nxt = pos.nextTime(8); out.pulse.off = Math.max(out.pulse.off, Math.abs(at - nxt)); out.pulse.n++; dl.push(hd.vol); }
          } }, () => { S.bgmFlush(); S.bgmStart(); S.bgmLevel(2); });
          out.pulse.vols.push(dl[dl.length - 1] / dl[0]);
          window.ZB.Game.X.cur = { done: false, shownAt: performance.now() - 20000, par: { fair: 4000 } };
          out.pulse.quiet += G.notes(() => S._pulse()).length; { const tk = A.tone; A.tone = () => { out.pulse.quiet++; return { stop: () => {} }; }; S._pulse(); A.tone = tk; }
          window.ZB.Game.X.cur = null; S.bgmStop(0);
        }
        // お祝いが、小さい合図の うしろに回されない（一撃から 0.2 秒以内に鳴りはじめる）
        out.win = [() => { S.flagUp(); S.pinch(false); S.reverse(); }, () => { S.lamp(4); S.flagUp(); S.pinch(true); S.lastWin(); }].map((f) => { S._reset(); const n = G.notes(f), big = n.filter((e) => e[0] === 'phrase')[0], up = n.filter((e) => e[0] === 'arp' && e[3] === 'koto').map((e) => e[2]); S._reset(); return Math.min(big[2], ...up.slice(4)); });
        out.sc['いきおい ＋はねかえす ＋必殺技が たまる → つばぜり合い'] = await scene('umi2', 3, '', 4, [[T2, () => { S.bgmLevel(4); S.ikioi(4); }], [T2, () => S.pushBack()], big({ fancy: true }), [T2, () => S.step()], [T2, () => S.wazaReady()], [T2 + 0.0875, () => S.chip(2, true)]]);
        out.sc['はねかえす ＋はたが もどる ＋火柱 → 突撃'] = await scene('kazan2', 4, '', 4, [[T2, () => S.pushBack()], [T2, () => S.flagUp()], [T2, () => S.rule('kazan')], big({}), [T2, () => S.step()], [T2 + 0.0875, () => S.threat('charge')], [T2 + 0.7, () => S.threatBeat(0.1)]]);
        out.sc['武将への一撃 ＋大きい玉 → 大技'] = await scene('hoshi3', 4, 'duel', 4, [[T2, () => S.unleash(4)], big({ heavy: true }), [T2, () => S.armor()], [T2 + 0.0875, () => S.threat('boss')], [T2 + 0.7, () => S.threatBeat(0.1)]]);
        out.sc['武将を たおす → 大乱戦'] = await scene('take3', 3, 'duel', 4.6, [[T2, () => S.strike({ rank: 'B', tier: 3, combo: 0, n: 24, shape: 'triple', heavy: true, weapon: 'uchiwa' })], [T2, () => S.armor()], [T2, () => S.bossDown()], [T2, () => { S.bgmMode('melee'); S.meleeIn(); }], [T2 + 0.7, () => S.waveIn(2)]]);
        out.sc['いきおい ＋つばぜり合いに勝つ ＋玉 → にげ武将'] = await scene('kusa2', 1, '', 4, [[T2 - 0.2, () => S.tame('power', 1)], [T2, () => { S.bgmLevel(2); S.ikioi(2); }], [T2, () => S.armor()], [T2, () => S.unleash(1)], big({ shape: 'sweep' }), [T2, () => S.step()], [T2 + 0.0875, () => S.nigeIn()]]);
        out.sc['からっぽ ＋そうくずれ ＋雪玉 → 総大将'] = await scene('yuki3', 4, 'melee', 5, [[T2, () => S.rule('yuki')], [T2, () => S.armor()], [T2, () => S.unleash(2)], big({ clear: true, shape: 'sweep' }), [T2, () => S.step()], [T2, () => S.kuzure()], [T2 + 0.0875, () => { S.genIn(); S.bgmMode('gen'); }]]);
        out.sc['なかまが はたを守る（太鼓の中）'] = await scene('kumo2', 3, '', 4, [[T2 - 0.26, () => S.threatBeat(1)], [T2, () => S.friend(true)], [T2 + 0.2, () => S.waveIn(1)]]);
        return out;
      });
      const REF = [[0.670, -27.4, 2.81, 200], [0.793, -24.6, 2.09, 220], [0.842, -22.3, 2.09, 250], [0.840, -20.8, 1.70, 330]];
      const show = (list) => list.map((r) => r.name + ' ' + f3(r.peak) + '/' + db(r.pad) + '/' + r.len.toFixed(2) + 's').join('  ');
      console.log('  一撃：' + z.hit.map((r) => r.name + ' 最大 ' + f3(r.peak) + ' ' + db(r.pad) + ' 立ち上がり ' + r.rise.toFixed(2) + 'ms −20dB ' + r.fall + 'ms').join(' / '));
      console.log('  足した音：' + show(z.one));
      check('11.1 ズバッと：正解の一撃（小・中・大・特大）が、仕上げの前の版（77df9a0）と同じ大きさ・同じ速さ・同じ長さ', z.hit.every((r, i) => same(r, REF[i])), '');
      const REFC = [[-17.6, -17.6], [-18.1, -18.7], [-14.7, -17.1], [-16.7, -15.7], [-16.9, -18.7], [-16.9, -14.8], [-15.3, -14.8]];      // 77df9a0 を同じ道具で測った数字
      check('11.1b ズバッと：ほかの音と いっしょに鳴る一撃（' + z.combo.length + ' とおり）も、前の版より軽くない（頭 60ms・0.06〜0.25 秒とも −1dB まで）', z.combo.every((r, i) => r.a > REFC[i][0] - 1 && r.b > REFC[i][1] - 1), z.combo.map((r, i) => r.name + ' ' + (r.a - REFC[i][0]).toFixed(1) + '/' + (r.b - REFC[i][1]).toFixed(1)).join('  ') + ' dB');
      check('11.2 ズバッと：足した音が 割れない・無音でない・NaN なし（' + z.one.length + ' 音）', z.one.every((r) => r.peak < 0.95 && r.peak > 0.05 && !r.nan), '最大 ' + f3(Math.max(...z.one.map((r) => r.peak))));
      const zq = { 'threatBeat0.1': -34 };      // 来るまでの太鼓の はじめの1打だけは小さい（すぐ前に大きい合図が鳴っていて、ここから だんだん大きくなる）
      const zb = (r) => !(r.pad > (zq[r.name] || -28.5) && r.pad < (r.name === 'waza' ? -13.5 : -14.5));      // 必殺技（1合戦に2回まで）だけは、いちばん大きくてよい
      check('11.3 ズバッと：足した音が、iPad の内蔵スピーカーでも聞こえて、大きすぎない（−28〜−15dB）', !z.one.some(zb), bad(z.one, zb, (r) => db(r.pad)));
      const LONG = { waza: 2.2, chip: 0.2, clash1: 0.3, clash4: 0.3, 'threatBeat0.1': 0.6, threatBeat1: 0.7, waveIn0: 0.8, waveIn1: 0.95, waveIn2: 1.1, take: 0.6, yuki: 0.6, umi: 0.6, kazan: 0.6, machi: 0.6 };
      const lg = (r) => r.len > (LONG[r.name] || (/^poke/.test(r.name) ? 0.3 : 2));
      check('11.4 ズバッと：くり返し鳴る音は短い（字の一撃 0.2 秒・つばぜり合い／つついた声 0.3 秒・来るまでの太鼓 0.7 秒・国の決まり 0.6 秒まで。必殺技 2.2 秒・ほかも 2 秒まで）', !z.one.some(lg), bad(z.one, lg, (r) => r.len.toFixed(2) + 's'));
      const sc = (r) => r.low > 1.2 || r.rough > 0.8;
      check('11.5 ズバッと：低くて大きい音が 1.2 秒より続かない・大きくにごった音が 0.8 秒より続かない（小2が こわがらない）', !z.one.some(sc), '低い音 最長 ' + Math.max(...z.one.map((r) => r.low)).toFixed(2) + 's / にごり 最長 ' + Math.max(...z.one.map((r) => r.rough)).toFixed(2) + 's ' + bad(z.one, sc, (r) => r.low.toFixed(2) + '/' + r.rough.toFixed(2)));
      check('11.6 ズバッと：8つの国 × ふつう・流星・総大将の曲で、足した音の高さが 3.1kHz まで', z.hi.length === 0, z.hi.slice(0, 6).join(', '));
      check('11.7 ズバッと：同じ 24 通りで、足した音が 曲の音階の中（' + z.count + ' 音）', z.scale.length === 0 && z.count > 1000, z.scale.slice(0, 6).join(', '));
      console.log('  一撃 − 足した音（頭60ms / 0.06〜0.25秒）：' + z.mask.map((r) => r.name + ' ' + Math.min(99, r.a).toFixed(0) + '/' + Math.min(99, r.b).toFixed(0)).join('  ') + ' dB');
      const mk = (r) => r.a < 6 || r.b < (/来るぞ|登場|流星|にげ武将|つばぜり/.test(r.name) ? 6 : /はねかえした/.test(r.name) ? -8 : -3);      // 「はねかえした」の ひらける和音は、一撃そのものの つづき
      check('11.8 ズバッと：足した音が 正解の一撃をかくさない（頭 60ms は一撃が 6dB 以上大きい。つぎの場面の合図は、一撃の余韻がすぎてから）', !z.mask.some(mk), bad(z.mask, mk, (r) => r.a.toFixed(1) + '/' + r.b.toFixed(1)));
      check('11.9 ズバッと：来るまでの太鼓が、曲の 16 分音符にのっている（3つの曲）', z.off < 0.012, 'ずれの最大 ' + (z.off * 1000).toFixed(1) + 'ms');
      for (const k in z.sc) console.log('  重なり：' + k + '  peak ' + f3(z.sc[k].peak) + '  声 ' + z.sc[k].maxSfx + '/28  止めた ' + z.sc[k].stolen + '  あきらめた ' + z.sc[k].dropped);
      check('11.10 ズバッと：実走で見つかった重なり（' + Object.keys(z.sc).length + ' 場面）で、割れない・声の上限で音が切られない', Object.keys(z.sc).every((k) => { const r = z.sc[k]; return r.peak < 0.95 && !r.nan && r.stolen === (r.own || 0) && r.dropped === 0; }), '');
      const W4 = ['girl', 'boy', 'fox', 'kage'].map((k) => z.wz[k]), wt = z.wz.top, wf = z.wz.full, w4 = (f) => W4.map((r) => f(r)).join(' ');
      console.log('  必殺技（0.4秒の大きさ / 太鼓の胴 / 頭60ms / 直前 / 長さ）：' + W4.map((r) => [r.all, r.low, r.head, Math.max(-99, r.before)].map((v) => v.toFixed(1)).join(' / ') + ' / ' + r.len.toFixed(2) + 's').join('  ') + '  ｜ 特大 ' + [wt.all, wt.low, wt.head].map((v) => v.toFixed(1)).join(' / ') + ' / ' + wt.len.toFixed(2) + 's  ｜ 特大＋大きい玉＋そうくずれ ' + [wf.all, wf.low, wf.head].map((v) => v.toFixed(1)).join(' / '));
      check('11.20 ズバッと：必殺技は、特大の一撃より 5dB 以上・ふだんの いちばん大きい重なりより 1dB 以上 大きく、胴の音は 3dB 以上 厚く、1.5 倍以上 長い（4人とも）', W4.every((r) => r.all > wt.all + 5 && r.all > wf.all + 1 && r.low > wt.low + 3 && r.head > wt.head + 1.5 && r.len > wt.len * 1.5), '特大との差 ' + w4((r) => '+' + (r.all - wt.all).toFixed(1)) + ' / いちばん大きい重なりとの差 ' + w4((r) => '+' + (r.all - wf.all).toFixed(1)));
      check('11.21 ズバッと：必殺技が当たる直前の 0.05 秒は、しずか（−40dB より下。「ため」）', W4.every((r) => r.before < -40), w4((r) => Math.max(-99, r.before).toFixed(0)) + ' dB');
      check('11.22 ズバッと：お祝い（ぎゃくてん・さいごの しょうぶに勝った）が、小さい合図の うしろに回されない（0.5 秒以内に主和音・かけ上がりは 0.2 秒以内）', z.win.every((v) => v <= 0.5), z.win.map(f3).join(' / ') + ' 秒');
      console.log('  さいごの しょうぶ の曲：' + z.last.map((r) => r.name + ' ' + f3(r.rms) + '（' + r.a.toFixed(0) + '→' + r.b.toFixed(0) + 'dB）').join(' '));
      check('11.23 ズバッと：「さいごの しょうぶ」の曲は、どの国でも 実効値 0.05〜0.1・割れない・くり返しても しずまない（24〜40 秒が 1〜9 秒より 2dB 以上 小さくならない）', z.last.every((r) => r.rms >= 0.05 && r.rms <= 0.1 && r.peak < 0.95 && r.b > r.a - 2), z.last.filter((r) => !(r.rms >= 0.05 && r.rms <= 0.1 && r.peak < 0.95 && r.b > r.a - 2)).map((r) => r.name + ' ' + f3(r.rms) + ' ' + r.a.toFixed(1) + '→' + r.b.toFixed(1)).join(', '));
      check('11.24 ズバッと：その曲は こわくない（低くて大きい音が 1.2 秒より続かない・にごりが 0.8 秒より続かない・高さは レ・ソ・ラだけ＝暗い音も ぶつかる音もない）', z.last.every((r) => r.low <= 1.2 && r.rough <= 0.8) && z.lastNotes.every((v) => /^0\//.test(v) && v !== '0/0'), '低い音 最長 ' + Math.max(...z.last.map((r) => r.low)).toFixed(2) + 's / にごり 最長 ' + Math.max(...z.last.map((r) => r.rough)).toFixed(2) + 's / 外れた音 ' + z.lastNotes.join(' '));
      check('11.25 ズバッと：のこり1本の鼓動が、曲の 2拍ごとの頭にのる・7つ目から小さくなる・考えこんでいる間は鳴らない', z.pulse.n > 20 && z.pulse.off < 0.012 && z.pulse.vols.every((v) => v < 0.8) && z.pulse.quiet === 0, z.pulse.n + ' 回 / ずれの最大 ' + (z.pulse.off * 1000).toFixed(1) + 'ms / あとの大きさ ' + z.pulse.vols.map((v) => v.toFixed(2)).join(' '));
      await pz.context().close();

      // ---------------------------------------------------------------- ほしのぼり
      const pn = await gamePage(['nobori/tune.js', 'nobori/ways.js', 'nobori/sfx.js']);
      await more(pn);
      const n = await pn.evaluate(async () => {
        const A = KG.Audio, S = NB.Sfx, G = window.__G, vol = NB.Tune.SFX.BGM_VOL, out = { hit: [], one: [], hi: [], scale: [], count: 0, ways: [], mask: [], sc: {} };
        const PENTA = [[0, 2, 4, 7, 9], [0, 2, 5, 7, 9], [2, 4, 7, 9, 11]];
        const begin = (g) => { S._reset(); S.startBgm(g); S.setGear(g); S._state().step = 6; S._state().combo = 7; }, home = () => { S._reset(); S.startBgm(1); S.calm(); };
        const L = (x) => { S.landNote(7); S.launch(Object.assign({ combo: 8, gear: 3, rank: 'A', w: 1, streak: 0 }, x)); };
        const one = async (list, name, f, dur, pre) => { NB.Tune.SFX.BGM_VOL = 0; list.push(await G.one(name, () => { (pre || (() => begin(3)))(); f(); }, dur || 2.2, { step: 1, onStep: () => {} })); NB.Tune.SFX.BGM_VOL = vol; };
        await one(out.hit, '正解（ふつう）', () => L({ rank: 'B', gear: 1 })); await one(out.hit, '正解（はやい）', () => L({})); await one(out.hit, '正解（しんそく・ギア5）', () => L({ rank: 'S', streak: 4, air: true, gear: 5 }));
        const fly = { slip: () => S.slip(1), hazard: () => S.hazard(), whoosh: () => S.whoosh(), streak1: () => S.streak(1), streak2: () => S.streak(2), streak3: () => S.streak(3), found: () => S.found(), tick: () => S.tick(5), assist: () => S.assist(), reveal: () => S.reveal(),
          clockStop: () => S.clockStop(), fork: () => S.fork(), forkGoEasy: () => S.forkGo(false), forkGoHard: () => S.forkGo(true), treasure: () => S.treasure(false), treasureX3: () => S.treasure(true), 'gearUp×2': () => S.gearUp(3), 'gearUp×3': () => S.gearUp(4), 'gearUp×4': () => S.gearUp(5), 'gearUp×5': () => S.gearUp(6), 'gearUp×8': () => S.gearUp(9), kiwami: () => S.kiwami(),
          'fly+30m': () => S.fly({ tier: 1, pw: 0.22, tame: 0 }), 'fly+60m': () => S.fly({ tier: 2, pw: 0.48, tame: 40 }), 'fly+95m': () => S.fly({ tier: 3, pw: 0.7, tame: 70 }), 'fly+150m': () => S.fly({ tier: 4, pw: 1, tame: 110 }), pierce: () => S.pierce(true, false), pierceRing: () => S.pierce(false, false), pierceFirst: () => S.pierce(true, true), record: () => S.record() }, rest = { naoAll: () => S.naoAll() };
        ['usagi', 'neko', 'penguin', 'kitsune', 'doragon', 'hoshi', 'hikouki', 'glider', 'rocket'].forEach((id) => [0, 1, 2].forEach((k) => { rest['poke:' + id + k] = () => S.poke(id, k); }));
        [1, 2, 3].forEach((k) => { rest['naoOk' + k] = () => S.naoOk(k, 3); }); rest.naoDone1 = () => S.naoDone(1); rest.naoDone3 = () => S.naoDone(3);
        const goal = { present: () => S.present('deco'), presentRide: () => S.present('deco', true), presentUp: () => S.present('chara'), 'lastJump:clear': () => S.lastJump(true), lastJump: () => S.lastJump(false) };
        ['bronze', 'silver', 'gold', 'rainbow', 'kiwami'].forEach((m) => { goal['drillGoal:' + m] = () => S.drillGoal(m, true); }); ['bronze', 'silver', 'gold'].forEach((m) => { goal['result:' + m] = () => S.result(true, m); });
        for (const k in fly) await one(out.one, k, fly[k], 2.6);
        for (const k in rest) await one(out.one, k, rest[k], 2.6, home);
        for (const k in goal) await one(out.one, k, goal[k], 3.4, /lastJump/.test(k) ? null : home);
        // 高さと音階：とぶ間の音は 6つの曲のどの小節でも、待機の音は 待機の曲のどの小節でも。メダル・結果の音は、待機の曲の1小節目（そこで鳴る）
        const song = S._song(), test = (names, src, pcs, where) => {
          for (const k of names) { S._state().naoAt = -9; const voiced = /poke|slip|tick/.test(k), ps = G.pitches(src[k], voiced), top = Math.max(...ps); out.count += ps.length;
            if (top > 103.1) out.hi.push(where + '/' + k + '=' + top.toFixed(1));
            if (ps.some((p) => pcs.every((c) => Math.abs((((p - c) % 12) + 18) % 12 - 6) > 0.1))) out.scale.push(where + '/' + k); }
        };
        for (const pat of ['z0', 'z1', 'z2', 'z3', 'z4', 'z5', 'home']) {
          await A.render({ dur: pat === 'home' ? 19 : 9, step: 0.05, onStep: (t) => {
            const B = S._bgm(), p = B && B.position(); if (!p || t < 0.5 || Math.round(t / 0.05) % 6) return;
            const info = song.info[p.pattern]; if (!info) return;
            const pcs = PENTA[song.chords[info.ch[p.bar % info.ch.length]][2]].map((x) => (x + info.key + B.transpose + 120) % 12);
            test(Object.keys(pat === 'home' ? rest : fly), pat === 'home' ? rest : fly, pcs, pat + ' ' + (p.bar + 1) + '小節');
          } }, () => { if (pat === 'home') return home(); begin(4); if (pat !== 'z0') { S._bgm().setPattern(pat, 'now'); const st = S._state(); st.pat = st.heard = pat; st.key = song.info[pat].key; } });
        }
        await A.render({ dur: 0.1 }, () => { home(); test(Object.keys(goal).filter((k) => !/lastJump/.test(k)), goal, [0, 2, 4, 7, 9], '待機1小節'); });
        // 道ごとに1曲目の調がちがう：いちばんはじめの正解から、その曲の調で鳴る
        const W = NB.Ways, ids = W.LIST.map((x) => x.id);
        for (const id of ids) {
          const w = W.get(id); if (!w) continue; let got = null;
          await A.render({ dur: 0.6, step: 0.05, onStep: (t) => { if (got || t < 0.2) return; S.startBgm(1); S.way(w.bgm); got = G.pitches(() => S.launch({ combo: 1, gear: 1, rank: 'A', w: 1 })); } }, () => { home(); });
          const key = song.info['z' + w.bgm[0]].key, ch = song.info['z' + w.bgm[0]].ch[0], pcs = PENTA[song.chords[ch][2]].map((x) => (x + key + 120) % 12);
          out.ways.push({ id, tune: w.bgm[0], bad: got.filter((p) => pcs.indexOf(Math.round(p) % 12) < 0).length, n: got.length });
        }
        // 正解の音（ふつうの重さ）と、同じ瞬間・すぐあとに頼まれる音
        const T = 0.8, KS = ['tone', 'noise', 'note', 'chord', 'arp', 'phrase', 'hit', 'crash', 'tom'], hush = (f) => { const old = {}; KS.forEach((k) => { old[k] = A[k]; A[k] = () => ({ dur: 0, stop: () => {} }); }); try { f(); } finally { KS.forEach((k) => { A[k] = old[k]; }); } };
        const part = async (f, dt, keep) => { NB.Tune.SFX.BGM_VOL = 0; let a = 0, c = 0; const b = await A.render({ dur: 1.8, step: 0.0125, onStep: (t) => { if (!a && t + 0.004 >= T) { a = 1; keep ? L({}) : hush(() => L({})); } if (!c && t + 0.004 >= T + dt) { c = 1; keep ? hush(f) : f(); } } }, () => begin(3)); NB.Tune.SFX.BGM_VOL = vol; return G.hp(G.mono(b)); };
        for (const [k, dt, f] of [['よけるものが来る', 0.0001, fly.hazard], ['なかまに会った', 0.0001, fly.found], ['10れんぞく', 0.0001, fly.streak1], ['50れんぞく', 0.0001, fly.streak3], ['残り5秒', 0, fly.tick], ['風', -0.05, fly.whoosh], ['分かれ道', 0.0001, fly.fork], ['星のかけら', 0.0001, fly.treasure], ['×2', 0, fly['gearUp×2']], ['×3', 0, fly['gearUp×3']], ['×4', 0, fly['gearUp×4']], ['×5', 0, fly['gearUp×5']], ['×8', 0, fly['gearUp×8']], ['極', 0.0001, fly.kiwami], ['ラストジャンプ', 0.0001, goal.lastJump], ['飛び方+30m', 0, fly['fly+30m']], ['飛び方+60m', 0, fly['fly+60m']], ['飛び方+150m', 0, fly['fly+150m']], ['記録をこえた', 0.0001, fly.record]]) {
          const h = await part(f, dt, true), o = await part(f, dt, false);
          out.mask.push({ name: k, a: G.rms(h, T, T + 0.06) - G.rms(o, T, T + 0.06), b: G.rms(h, T + 0.06, T + 0.2) - G.rms(o, T + 0.06, T + 0.2) });
        }
        // 倍率の合図：どの小節どうしでも ×2 → ×3 → ×4 の順に高い／大ジャンプは、つづくほど高い所から／流れ星は、駆け上がりのあとに
        out.gear = []; out.jump = {};
        for (const pat of ['z0', 'z1', 'z2', 'z3', 'z4', 'z5']) {
          const r = { pat, bars: {} };
          await A.render({ dur: 34, step: 0.05, onStep: (t) => {
            const B = S._bgm(), p = B && B.position(); if (!p || t < 0.5 || r.bars[p.bar]) return;
            const st = S._state(), keep = [st.level, st.bigAt, st.big, st.combo], n = {};
            for (const g of [3, 4, 5]) { st.bigAt = -9; n[g] = G.notes(() => S.gearUp(g)).filter((e) => e[0] === 'arp').map((e) => e[1]); }
            n.hot = [6, 7, 8, 9].map((g) => { st.bigAt = -9; const a = G.notes(() => S.gearUp(g)).filter((e) => e[0] === 'arp').map((e) => e[1]); return [Math.max(...a), a.length]; });      // ×5〜×8（第9版）
            n.s = [5, 10, 15, 20].map((c) => { st.bigAt = -9; st.combo = c; return Math.max(...G.notes(() => S.spring()).filter((e) => e[0] === 'arp').map((e) => e[1])); });
            [st.level, st.bigAt, st.big, st.combo] = keep; r.bars[p.bar] = n;
          } }, () => { begin(4); S._bgm().setLevel(0); if (pat !== 'z0') { S._bgm().setPattern(pat, 'now'); const st = S._state(); st.pat = st.heard = pat; st.key = song.info[pat].key; } });
          out.gear.push(r);
        }
        { begin(3); const st = S._state(); st.combo = 10; const n = G.notes(() => { S.spring(); S.dashEnd(3, false); S.streak(1); }).filter((e) => e[0] === 'arp'); out.jump = { up: Math.max(...n.slice(0, 7).map((e) => e[2])), dn: n.slice(7, 10).map((e) => e[2]), st: Math.min(...n.slice(10).map((e) => e[2])) }; }
        out.gearDb = []; for (const g of [3, 4, 5]) { NB.Tune.SFX.BGM_VOL = 0; out.gearDb.push(G.pad(await A.render({ dur: 2, step: 1, onStep: () => {} }, () => { begin(g - 1); S.gearUp(g); L({ gear: g }); }))); NB.Tune.SFX.BGM_VOL = vol; }
        // なおしが終わった → 0.55 秒後の花まる：待機の曲のどの小節でも、2つの和音が同じ
        out.nao = 0; await A.render({ dur: 19, step: 0.05, onStep: (t) => { if (t < 0.5 || Math.round(t / 0.05) % 12) return; S._state().naoAt = -9; const a = G.notes(() => S.naoDone(3)).filter((e) => e[0] === 'chord').map((e) => e[1] % 12).sort().join(), A0 = A.now; A.now = () => A0() + 0.55; const b = G.notes(() => S.naoAll()).filter((e) => e[0] === 'chord').map((e) => e[1] % 12); A.now = A0; if (Array.from(new Set(b)).sort().join() !== a) out.nao++; } }, () => home());
        const T3 = 1.6, S5 = { combo: 25, gear: 5, rank: 'S', air: true, w: 1.8, streak: 4 };
        out.sc['50れんぞく ＋ばね雲 ＋星座（金）＋ダッシュ'] = await G.play(4, () => begin(5), [[T3, () => { L(S5); S.spring(); S.streak(3); S.star(true); S.dashEnd(6, true); }], [T3 + 0.02, () => S.found()], [T3 + 0.28, () => S.land({ note: 9 })]]);
        out.sc['記録をこえた ＋15れんぞくの大ジャンプ（＋150m）＋雲のかべ'] = await G.play(4, () => begin(5), [[T3, () => { L(S5); S.fly({ tier: 4, pw: 1, tame: 110, big: true }); S.spring(); S.dashEnd(3, false); }], [T3 + 0.12, () => S.record()], [T3 + 0.26, () => S.pierce(true, false)], [T3 + 0.9, () => { L(S5); S.fly({ tier: 3, pw: 0.7, tame: 10 }); }]]);
        out.sc['25れんぞく ＋ギア5 ＋なかま ＋よけるもの'] = await G.play(4, () => begin(4), [[T3, () => { S.gearUp(5); L(S5); S.stepJump(); S.streak(2); S.hazard(); S.gauge(0.05); }], [T3 + 0.02, () => { S.zone(2); S.found(); }], [T3 + 0.4, () => S.land({ note: 9 })]]);
        out.sc['まちがい ＋ずり落ちる ＋風 ＋残り5秒'] = await G.play(4, () => begin(4), [[T3, () => { S.miss(); S.slip(1); }], [T3 + 0.05, () => { S.whoosh(); S.tick(3); }], [T3 + 0.9, () => L(S5)]]);
        out.sc['延長30問の終わり → 待機 → 結果 → なかま'] = await G.play(6.4, () => begin(5), [[0.3, () => S.overtime()], [T3, () => { L(Object.assign({}, S5, { over: 30 })); S.star(true); S.lastJump(true); S.calm(); }], [T3 + 2.6, () => { S.result(true, 'gold'); S.unlock2('chara'); }]]);
        out.sc['タイムアタックのゴール（極）'] = await G.play(5, () => begin(5), [[T3, () => { S.drillStep(20, 20, true); S.drillGoal('kiwami', true); S.calm(); }]]);
        return out;
      });
      const REFN = [[0.777, -20.2, 2.8, 120], [0.777, -20.0, 2.8, 120], [0.790, -18.7, 2.8, 210]];
      console.log('  正解：' + n.hit.map((r) => r.name + ' 最大 ' + f3(r.peak) + ' ' + db(r.pad) + ' 立ち上がり ' + r.rise.toFixed(2) + 'ms −20dB ' + r.fall + 'ms').join(' / '));
      console.log('  足した音：' + show(n.one.filter((r) => !/poke:.*[12]$/.test(r.name))));
      check('11.11 ほしのぼり：正解の音（3とおり）が、仕上げの前の版（77df9a0）と同じ大きさ・同じ速さ・同じ長さ', n.hit.every((r, i) => same(r, REFN[i])), '');
      const nq = (r) => !(r.peak < 0.95 && !r.nan && r.pad > -24 && r.pad < -12);
      check('11.12 ほしのぼり：足した音が 割れない・iPad の内蔵スピーカーでも聞こえて、大きすぎない（−24〜−12dB。' + n.one.length + ' 音）', !n.one.some(nq), bad(n.one, nq, (r) => f3(r.peak) + '/' + db(r.pad)));
      const LN = (k) => (/^poke/.test(k) ? 0.85 : k === 'tick' ? 0.15 : k === 'whoosh' ? 0.5 : /^(slip|hazard)$/.test(k) ? 0.6 : /^(found|naoOk[12])$/.test(k) ? 0.9 : k === 'drillGoal:kiwami' ? 3 : k === 'presentUp' ? 2.4 : 2.2), nl = (r) => r.len - (r.name === 'slip' ? 0.1 : 0) > LN(r.name);
      check('11.13 ほしのぼり：くり返し鳴る音は短い（残り5秒の「コッ」0.15 秒・ずり落ちる／よける 0.6 秒・つついた声 0.85 秒まで。ほかも 2.2 秒、なかまが増えたときは 2.4 秒、いちばん上のメダルは 3 秒まで）', !n.one.some(nl), bad(n.one, nl, (r) => r.len.toFixed(2) + 's'));
      check('11.14 ほしのぼり：低くて大きい音が 1.2 秒より続かない・大きくにごった音が 0.8 秒より続かない', !n.one.some(sc), '低い音 最長 ' + Math.max(...n.one.map((r) => r.low)).toFixed(2) + 's / にごり 最長 ' + Math.max(...n.one.map((r) => r.rough)).toFixed(2) + 's ' + bad(n.one, sc, (r) => r.low.toFixed(2) + '/' + r.rough.toFixed(2)));
      check('11.15 ほしのぼり：足した音の高さが 3.1kHz まで（6つの曲＋待機の曲。メダルの「キラン」も）', n.hi.length === 0, n.hi.slice(0, 6).join(', '));
      check('11.16 ほしのぼり：足した音が、そのとき鳴っている小節の音階の中（' + n.count + ' 音。声の はじまりと おわりの高さも）', n.scale.length === 0 && n.count > 3000, n.scale.slice(0, 6).join(', '));
      check('11.17 ほしのぼり：' + n.ways.length + ' つの道の どれでも、いちばんはじめの正解から その道の曲の調で鳴る', n.ways.length === 7 && n.ways.every((w) => w.bad === 0 && w.n > 0), n.ways.map((w) => w.id + ' 曲' + w.tune + (w.bad ? ' はずれ' + w.bad : '')).join(' / '));
      console.log('  正解 − 足した音（頭60ms / 0.06〜0.2秒）：' + n.mask.map((r) => r.name + ' ' + Math.min(99, r.a).toFixed(0) + '/' + Math.min(99, r.b).toFixed(0)).join('  ') + ' dB');
      const nm = (r) => r.a < (/残り|風/.test(r.name) ? 0 : 6) || r.b < (/よける|なかま/.test(r.name) ? 6 : /ラスト/.test(r.name) ? -12 : /^×/.test(r.name) ? -9 : /記録/.test(r.name) ? -12 : /飛び方\+(60|150)/.test(r.name) ? -6 : -3);      // 残り5秒の「コッ」と風は、正解とたまたま同じ瞬間になったときだけ。ラストジャンプは、最後の正解の つづき。倍率の合図は、正解の音のすぐあとに続く（0.09 秒から）
      check('11.18 ほしのぼり：足した音が 正解の音をかくさない（いっしょに頼まれる音は、頭 60ms で正解が 6dB 以上大きい）', !n.mask.some(nm), bad(n.mask, nm, (r) => r.a.toFixed(1) + '/' + r.b.toFixed(1)));
      for (const k in n.sc) console.log('  重なり：' + k + '  peak ' + f3(n.sc[k].peak) + '  声 ' + n.sc[k].maxSfx + '/28  止めた ' + n.sc[k].stolen + '  あきらめた ' + n.sc[k].dropped);
      check('11.19 ほしのぼり：いちばん重なる場面（' + Object.keys(n.sc).length + '）で、割れない・声の上限で音が切られない', Object.keys(n.sc).every((k) => { const r = n.sc[k]; return r.peak < 0.95 && !r.nan && r.stolen === 0 && r.dropped === 0; }), '');
      const gr = n.gear.map((r) => { const b = Object.values(r.bars), rg = (f) => [Math.min(...b.map(f)), Math.max(...b.map(f))]; return { pat: r.pat, n: b.length, t: [3, 4, 5].map((g) => rg((x) => Math.max(...x[g]))), s: b.every((x) => x.s.every((v, i) => !i || v > x.s[i - 1])) }; });
      check('11.26 ほしのぼり：倍率が上がる合図は、6つの曲のどの小節で上がっても ×2 より ×3・×3 より ×4 が高く（同じ高さまで）、大きさも だんだん大きい', gr.every((r) => r.n >= 8 && r.t[1][0] > r.t[0][1] && r.t[2][0] >= r.t[1][1]) && n.gearDb[1] > n.gearDb[0] && n.gearDb[2] > n.gearDb[1], gr.map((r) => r.pat + ' ' + r.t.map((v) => v.join('〜')).join('→')).join(' / ') + ' / ' + n.gearDb.map(db).join(' → '));
      check('11.30 ほしのぼり：×5・×6・×7・×8 の合図は、どの小節でも 1段ごとに高く・音の数が多い（第9版）', n.gear.every((r) => Object.values(r.bars).every((x) => x.hot.every((v, i) => !i || (v[0] > x.hot[i - 1][0] && v[1] > x.hot[i - 1][1])))), n.gear.map((r) => r.pat + ' ' + Object.values(r.bars)[0].hot.map((v) => v.join('×')).join('→')).join(' / '));
      check('11.27 ほしのぼり：5・10・15・20 れんぞくの大ジャンプは、つづくほど高く上がる。流れ星は駆け上がりが てっぺんに着いてから、れんぞくの合図は そのあと', gr.every((r) => r.s) && n.jump.dn.every((t) => t >= n.jump.up) && n.jump.st > Math.max(...n.jump.dn), 'てっぺん ' + f3(n.jump.up) + ' → 流れ星 ' + n.jump.dn.map(f3).join(' ') + ' → れんぞく ' + f3(n.jump.st));
      { const w = ['fly+30m', 'fly+60m', 'fly+95m', 'fly+150m'].map((k) => n.one.find((r) => r.name === k)); check('11.29 ほしのぼり：飛び方の風は、大きいジャンプほど 大きくて長い', w.every((r, i) => !i || (r.pad > w[i - 1].pad - 0.5 && r.len > w[i - 1].len)), w.map((r) => r.name + " " + db(r.pad) + ' ' + r.len.toFixed(2) + 's').join(' → ')); }
      check('11.28 ほしのぼり：なおしが終わった音と、すぐあとの花まるの音が、同じ和音（待機の曲のどの小節でも）', n.nao === 0, n.nao + ' か所でちがう');
      await pn.context().close();
    }

    section('*', 'ページのエラー');
    check('ページで例外・console.error が出ていない', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  } finally {
    await browser.close();
    await server.close();
  }

  console.log('\n結果: ' + nOk + ' ok / ' + nNg + ' NG');
  if (nNg) { console.log(failed.map((f) => '  NG  ' + f).join('\n')); process.exitCode = 1; }
}

main().catch((e) => { console.error(e); process.exit(1); });
