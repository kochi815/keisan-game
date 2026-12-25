#!/usr/bin/env node
'use strict';
/*
 * shared/audio.js（KG.Audio）の検査。ヘッドレス Chromium で dev/audio-demo.html を開いて確かめる。
 *
 *   node tools/check-audio.js [--port 8112] [--verbose] [--shots <dir>] [--wav <dir>] [--only 3,5]
 *     --verbose … すべてのサンプルの音量の形（100ms ごとの実効値）を表示
 *     --shots   … デモ画面の各タブのスクリーンショットを <dir> に保存
 *     --wav     … デモの全サンプルをオフライン描画した音を <dir> に WAV で保存（ブラウザなしで聞いて確かめる用。[3] を実行したとき）
 *     --only    … 指定した番号の検査だけ実行
 *   終了コード：1 つでも NG があれば 1
 *
 * 検査すること
 *   [1] タップ前：AudioContext が動いておらず、どの呼び出しも例外を投げず、声を 1 つも作らない
 *   [2] タップ後：running になる。タップ前に頼んだ音があとからまとめて鳴らない。自動解除・中断からの復帰。
 *       最初のタップの音がそのタップで鳴る（解除を見こした予約）。時刻が止まったときの扱い、作り直し
 *   [3] 各サンプル音をオフライン描画して、無音でない・割れていない・長さ・直流・立ち上がり／減り方を数字で確認。
 *       「手応え」の条件（立ち上がり 5ms 以内／頭の 60ms に 150〜400Hz と 1.5kHz 以上の両方／0.12〜0.4 秒で −20dB）
 *   [4] 100 音を同時に鳴らしても出力のピークが 1.0 未満（まとめ・発音数の上限・リミッタのそれぞれ）
 *   [5] シーケンサ：10 秒回して抜け・二重がない。テンポ変更、パターン切替、一時停止、処理落ち、画面非表示、止めてすぐ再開、トラックのフェード
 *   [6] 1000 回鳴らしたあとにノードが残らない（エンジンの集計と、ブラウザ側の実ノード数の両方）
 *   [7] そのほか：音名・音階、音量変更がなめらか、duck、途中で止める、変な引数で落ちない、鳴らすまでの遅れ
 *   [8] 実戦の負荷：BGM ＋ 毎秒 1〜3 問の正解（1 問 5〜10 音）を 60 秒。同時発音・ノード数・片づけ・描画にかかる時間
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
const PORT = Number(arg('port', process.env.PORT || 8112));
const VERBOSE = !!arg('verbose', false);
const SHOTS = arg('shots', null);
const WAV = arg('wav', null);
const ONLY = arg('only', null) ? String(arg('only')).split(',').map(Number) : null;
const BASE = 'http://127.0.0.1:' + PORT;
const DEMO = BASE + '/dev/audio-demo.html';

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
    if (s && typeof s.start === 'function') { const srv = await s.start({ port: PORT, root: ROOT }); return { close: () => srv.close() }; }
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
    return { frac: out.map(function (v) { return v / (tot || 1); }), top: bestF };
  };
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
        return out;
      });
      console.log('  1 音だけ: peak ' + f3(r.single.peak));
      check('4.1 同じ音 ×100 → 声は 1 つ、音量は 1.5 倍以内', r.same.made === 1 && r.same.merged === 99 && r.same.peak < r.single.peak * 1.5 && r.same.peak < 1, 'peak ' + f3(r.same.peak) + '（素の和 ' + f3(r.sameDry.peak) + '）声 ' + r.same.made);
      check('4.2 ちがう音 ×100 → 28 声に切って、ピーク < 1.0', r.diff.made - r.diff.stolen <= 28 && r.diff.peak < 1, 'peak ' + f3(r.diff.peak) + '（素の和 ' + f3(r.diffDry.peak) + '）作った ' + r.diff.made + ' 止めた ' + r.diff.stolen);
      check('4.3 まとめ・上限なしで 100 音を足しても、リミッタだけでピーク < 1.0', r.raw.made === 100 && r.raw.peak < 1 && r.rawDry.peak > 20, 'peak ' + f3(r.raw.peak) + '（素の和 ' + f3(r.rawDry.peak) + '）');
      check('4.4 ヒット音 ×100 同時でも 1 回ぶんとほぼ同じ', r.hits.peak < 1 && r.hits.peak < r.hit1.peak * 1.25 && r.hits.made <= 6, 'peak ' + f3(r.hits.peak) + ' / 1 回 ' + f3(r.hit1.peak) + ' 声 ' + r.hits.made);
      check('4.5 実機コンテキストで 300 回同時に頼んでもピーク < 1.0', r.live.peak < 1 && r.live.peak > 0.3, '録音したピーク ' + f3(r.live.peak) + ' 同時の声 ' + r.liveVoices.join(' → '));
      check('4.6 同時に鳴っている声は上限（効果音 28）まで', r.liveVoices[0] <= 28 && r.liveVoices[1] <= 28, r.liveVoices.join(', '));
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
      check('6.3 ブラウザの実ノード数が増え続けない（常設の 40 個未満のまま）', cdpOk && a1.nodes > 0 && a1.nodes < 40 && a3.nodes <= a1.nodes && a2.nodes <= a1.nodes, a1.nodes + ' → ' + a2.nodes + ' → ' + a3.nodes);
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
        lv.maxNodes < 400 && lv.after.voices === 0 && lv.after.nodes === 0 && lv.after.made === lv.after.freed && cdpOk && endNodes < 40,
        'つながっている声のノード 最大 ' + lv.maxNodes + ' → 終了後 ' + lv.after.nodes + ' / ブラウザの実ノード数 終了後 ' + endNodes + '（常設のバス・リバーブ・エコーだけ。開始時 ' + base + '）');
      check('8.7 実機 20 秒：BGM の拍が 1 つも抜けず、出力は割れない', lv.skipped === 0 && lv.peak < 1 && lv.rms > 0.08 && lv.after.stolen <= lv.after.made * 0.01, '飛ばしたステップ ' + lv.skipped + ' / peak ' + f3(lv.peak) + ' / 途中で止めた声 ' + lv.after.stolen + ' / ' + lv.after.made);
      await pr.context().close();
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
