'use strict';
/*
 * 録画（webm）や連写した画像から、一覧画像（コンタクトシート）を作る。ffmpeg を外部コマンドとして使う。
 * レビュー担当が「正解の瞬間の演出」「画面の流れ」を1枚で見るためのもの。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const FFMPEG = process.env.FFMPEG || (fs.existsSync('/usr/local/bin/ffmpeg') ? '/usr/local/bin/ffmpeg' : 'ffmpeg');
const firstFont = (list) => list.find((f) => fs.existsSync(f)) || null;
// 日本語（場面名・式の「の」「分」・イベント名）を含むラベル用。無ければ英数字用のフォントで代用する（日本語は □ になる）
const FONT_JP = firstFont(['/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf', '/usr/share/fonts/truetype/fonts-japanese-gothic.ttf',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', '/System/Library/Fonts/ヒラギノ角ゴシック W6.ttc', '/System/Library/Fonts/Hiragino Sans GB.ttc']);
const FONT = firstFont(['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/System/Library/Fonts/Helvetica.ttc']) || FONT_JP;
const fontFor = (text) => (FONT_JP && /[^\x00-\x7f×÷−]/.test(text) ? FONT_JP : FONT);
// ラベルがタイルの幅からはみ出さないように切る（全角は2文字ぶん）
function clip(text, max) {
  let w = 0, out = '';
  for (const ch of String(text)) {
    w += ch.charCodeAt(0) > 0x7f ? 2 : 1;
    if (w > max) return out + '…';
    out += ch;
  }
  return out;
}

let lastError = '';

function run(args, timeoutMs, wantStdout) {
  return new Promise((resolve) => {
    let err = '';
    const outChunks = [];
    let child;
    try {
      child = spawn(FFMPEG, args, { stdio: ['ignore', wantStdout ? 'pipe' : 'ignore', 'pipe'] });
    } catch (e) {
      return resolve({ code: -1, stderr: String(e), stdout: null });
    }
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (e) { /* もう終わっている */ } }, timeoutMs || 120000);
    child.stderr.on('data', (d) => { if (err.length < 200000) err += d; });
    if (wantStdout) child.stdout.on('data', (d) => outChunks.push(d));
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, stderr: String(e), stdout: null }); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) lastError = err.slice(-800);
      resolve({ code, stderr: err, stdout: wantStdout ? Buffer.concat(outChunks) : null });
    });
  });
}

/**
 * 動画の最初の sec 秒について、各フレーム（25fps）の明るさ（0〜255）を返す。
 * 録画の時刻合わせ（最初に入れる白黒の合図を探す）に使う。
 */
async function lumaSeries(video, sec) {
  const r = await run(['-hide_banner', '-loglevel', 'error', '-t', String(sec || 4), '-i', video,
    '-vf', 'fps=25,scale=8:8,format=gray', '-f', 'rawvideo', '-'], 60000, true);
  if (r.code !== 0 || !r.stdout) return [];
  const out = [];
  for (let i = 0; i + 64 <= r.stdout.length; i += 64) {
    let s = 0;
    for (let j = 0; j < 64; j++) s += r.stdout[i + j];
    out.push(s / 64);
  }
  return out;
}

/** 動画の長さ・大きさ・録画開始時刻（Playwright が creation_time に入れる）を読む */
async function videoInfo(file) {
  const r = await run(['-hide_banner', '-i', file], 30000);
  const s = r.stderr;
  const info = { duration: null, width: null, height: null, creationMs: null };
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s);
  if (d) info.duration = Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]);
  const wh = /Video:.*?(\d{2,5})x(\d{2,5})/.exec(s);
  if (wh) { info.width = Number(wh[1]); info.height = Number(wh[2]); }
  const c = /creation_time\s*:\s*(\S+)/.exec(s);
  if (c) { const ms = Date.parse(c[1]); if (!isNaN(ms)) info.creationMs = ms; }
  return info;
}

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix || 'kg-sheet-'));
}
function rmrf(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* 残っても害はない */ }
}

function fmtTime(sec) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`;
}

/** 動画の指定時刻（秒）のフレームを1枚ずつ取り出す。→ 取り出せたファイルの配列（順番は times と同じ。失敗は null） */
async function extractFrames(video, times, outDir, opts) {
  const o = opts || {};
  fs.mkdirSync(outDir, { recursive: true });
  const out = new Array(times.length).fill(null);
  let next = 0;
  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= times.length) return;
      const file = path.join(outDir, `${o.prefix || 'f'}${String(i).padStart(3, '0')}.jpg`);
      const vf = o.width ? ['-vf', `scale=${o.width}:-2`] : [];
      const r = await run(['-hide_banner', '-loglevel', 'error', '-ss', Math.max(0, times[i]).toFixed(3), '-i', video,
        '-frames:v', '1', ...vf, '-q:v', '3', '-y', file], 30000);
      if (r.code === 0 && fs.existsSync(file)) out[i] = file;
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}

/**
 * 動画の [from, from+dur) のフレームを全部取り出す。→ [{ file, t }]（t はそのフレームの動画内の時刻・秒）
 * 録画は 25fps 固定なので、開始をフレームのきざみ（40ms）に合わせて、t がずれないようにしている。
 */
async function extractRange(video, from, dur, outDir, opts) {
  const o = opts || {};
  fs.mkdirSync(outDir, { recursive: true });
  const k0 = Math.max(0, Math.floor(from * 25));
  const vf = ['fps=25'].concat(o.width ? [`scale=${o.width}:-2`] : []).join(',');
  const pat = path.join(outDir, `${o.prefix || 'r'}%03d.jpg`);
  // 少し手前を指定すると、ちょうど k0 番目のフレームから始まる
  const r = await run(['-hide_banner', '-loglevel', 'error', '-ss', Math.max(0, k0 / 25 - 0.002).toFixed(3), '-t', (dur + 0.04).toFixed(3), '-i', video,
    '-vf', vf, '-q:v', '3', '-y', pat], 60000);
  if (r.code !== 0) return [];
  const out = [];
  for (let i = 1; ; i++) {
    const file = path.join(outDir, `${o.prefix || 'r'}${String(i).padStart(3, '0')}.jpg`);
    if (!fs.existsSync(file)) break;
    out.push({ file, t: (k0 + i - 1) / 25 });
  }
  return out;
}

/**
 * ある瞬間（at 秒）からのずれ（ms）ごとに、その時刻の画面が写っているフレームを選ぶ。→ [{ file, off }]
 * at は Session.videoSec() の値。実測では、動画の時刻 p のフレームに写っているのは p−offset より 7〜14ms 前の画面
 * （録画 4 本・各 300 コマ。イベントの近くでも離れた所でも同じ）。なので 0.01 秒ぶん後ろのフレームを選ぶ
 * （0.02 にすると、選んだコマが平均 +10ms・最大 +55ms 先の画面になる）。
 */
const MOMENT_LAG = 0.01;
async function momentFrames(video, at, offsets, outDir) {
  const lo = Math.min.apply(null, offsets);
  const hi = Math.max.apply(null, offsets);
  const frames = await extractRange(video, at + lo / 1000 - 0.06, (hi - lo) / 1000 + 0.16, outDir, {});
  if (!frames.length) return [];
  return offsets.map((off) => {
    const want = at + off / 1000 + MOMENT_LAG;
    let best = frames[0];
    for (const f of frames) if (Math.abs(f.t - want) < Math.abs(best.t - want)) best = f;
    return { file: best.file, off };
  });
}

/**
 * 画像を格子に並べて1枚にする。
 * @param {string[]} files
 * @param {string} out  .png か .jpg
 * @param {{cols?:number, labels?:string[], tileW?:number, title?:string}} [opts]
 * @returns {Promise<string|null>} できたファイル。失敗したら null
 */
async function sheetFromImages(files, out, opts) {
  const o = opts || {};
  const list = files.filter((f) => f && fs.existsSync(f));
  if (!list.length) return null;
  const cols = Math.max(1, Math.min(o.cols || 4, list.length));
  const tileW = o.tileW || 480;
  const tmp = tmpDir();
  try {
    // 1枚目の縦横比でタイルの高さを決める（全部同じ大きさにそろえる）
    const info = await videoInfo(list[0]);
    const tileH = info.width && info.height ? Math.round(tileW * info.height / info.width / 2) * 2 : Math.round(tileW * 0.7 / 2) * 2;
    const args = ['-hide_banner', '-loglevel', 'error'];
    for (const f of list) args.push('-i', f);
    const parts = [];
    const fs0 = Math.max(14, Math.round(tileW / 22));
    // ラベルは画面の上に重ねず、タイルの上に帯を足してそこに書く（HUD を隠さないため）
    const bar = o.labels && FONT ? fs0 + 10 : 0;
    list.forEach((f, i) => {
      let chain = `[${i}:v]scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease,pad=${tileW}:${tileH + bar}:(ow-iw)/2:${bar}+(oh-${bar}-ih)/2:0x101010,setsar=1`;
      const label = o.labels && o.labels[i] ? clip(String(o.labels[i]).replace(/[\r\n]+/g, ' '), Math.floor((tileW - 12) / (fs0 * 0.62))) : null;
      if (label && FONT) {
        // ラベルはファイル経由で渡す（: や % のエスケープ問題を避ける）
        const tf = path.join(tmp, `l${i}.txt`);
        fs.writeFileSync(tf, label);
        chain += `,drawtext=fontfile=${fontFor(label)}:textfile=${tf}:x=6:y=5:fontsize=${fs0}:fontcolor=white`;
      }
      parts.push(chain + `[t${i}]`);
    });
    let last;
    if (list.length === 1) {
      last = '[t0]';
    } else {
      const layout = list.map((_, i) => `${(i % cols) * (tileW + 4)}_${Math.floor(i / cols) * (tileH + bar + 4)}`).join('|');
      parts.push(list.map((_, i) => `[t${i}]`).join('') + `xstack=inputs=${list.length}:layout=${layout}:fill=0x222222[g]`);
      last = '[g]';
    }
    if (o.title && FONT) {
      const tf = path.join(tmp, 'title.txt');
      const title = String(o.title).replace(/[\r\n]+/g, ' ');
      fs.writeFileSync(tf, title);
      const th = fs0 + 16;
      parts.push(`${last}pad=iw:ih+${th}:0:${th}:0x222222,drawtext=fontfile=${fontFor(title)}:textfile=${tf}:x=8:y=7:fontsize=${fs0}:fontcolor=0xffd166[o]`);
      last = '[o]';
    }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    args.push('-filter_complex', parts.join(';'), '-map', last, '-frames:v', '1', '-update', '1');
    if (/\.jpe?g$/i.test(out)) args.push('-q:v', '3');
    args.push('-y', out);
    const r = await run(args, 120000);
    return r.code === 0 && fs.existsSync(out) ? out : null;
  } finally {
    rmrf(tmp);
  }
}

/**
 * 動画から等間隔にフレームを取り出して一覧にする（既定 4×3）。
 * @param {string} video
 * @param {string} out
 * @param {{cols?:number, rows?:number, from?:number, to?:number, tileW?:number, title?:string, labelOf?:(sec:number, prevSec:number)=>string}} [opts]
 *   labelOf には、そのコマの時刻と、1つ前のコマの時刻（最初のコマでは from）を渡す（「前のコマからここまでに起きたこと」を書けるように）
 */
async function contactSheet(video, out, opts) {
  const o = opts || {};
  const cols = o.cols || 4;
  const rows = o.rows || 3;
  const info = await videoInfo(video);
  if (!info.duration) return null;
  const from = Math.max(0, o.from || 0);
  const to = Math.min(info.duration, o.to == null ? info.duration : o.to);
  const n = cols * rows;
  const times = [];
  for (let i = 0; i < n; i++) times.push(from + (to - from) * (i + 0.5) / n);
  const tmp = tmpDir();
  try {
    const frames = await extractFrames(video, times, tmp, { width: (o.tileW || 480) * 2 > info.width ? null : (o.tileW || 480) * 2 });
    const labels = times.map((t, i) => (o.labelOf ? o.labelOf(t, i ? times[i - 1] : from) : fmtTime(t)));
    const keep = frames.map((f, i) => (f ? i : -1)).filter((i) => i >= 0);
    return await sheetFromImages(keep.map((i) => frames[i]), out, { cols, tileW: o.tileW, labels: keep.map((i) => labels[i]), title: o.title });
  } finally {
    rmrf(tmp);
  }
}

/**
 * 動画のある瞬間（at 秒）の前後を、指定したずれ（ms）のフレームで並べる。演出の評価用。
 * @param {{at:number, offsets?:number[], cols?:number, tileW?:number, title?:string, labelOf?:(offMs:number)=>string}} opts
 */
async function momentSheet(video, out, opts) {
  const o = opts || {};
  const offsets = o.offsets || [-80, 0, 40, 80, 120, 200, 280, 400, 560, 720, 960, 1280];
  const tmp = tmpDir();
  try {
    const picked = await momentFrames(video, o.at, offsets, tmp);
    if (!picked.length) return null;
    return await sheetFromImages(picked.map((x) => x.file), out, {
      cols: o.cols || 4, tileW: o.tileW, title: o.title,
      labels: picked.map((x) => (o.labelOf ? o.labelOf(x.off) : `${x.off >= 0 ? '+' : ''}${x.off}ms`)),
    });
  } finally {
    rmrf(tmp);
  }
}

module.exports = { FFMPEG, FONT, FONT_JP, run, videoInfo, lumaSeries, extractFrames, extractRange, momentFrames, sheetFromImages, contactSheet, momentSheet, fmtTime, lastError: () => lastError };
