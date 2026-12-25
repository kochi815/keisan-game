#!/usr/bin/env node
'use strict';
/*
 * 開発用の静的サーバ（依存なし）。
 *
 *   node tools/serve.js [port] [root] [--lan]
 *     port … 省略時 8080（環境変数 PORT でも可）。0 で空きポート
 *     root … 省略時はリポジトリのルート（このファイルの1つ上）
 *     --lan … 0.0.0.0 で待ち受けて、同じ Wi-Fi の iPad から開けるようにする
 *
 *   モジュールとして：
 *     const { start } = require('./tools/serve.js');
 *     const srv = await start({ port: 0, root });   // → { url, port, root, close() }
 *
 * 契約に無い細部で決めたこと：
 * - start() は Promise を返す（port 0 のとき、実際のポートは listen 完了後にしか分からないため）
 * - 既定は 127.0.0.1 だけで待ち受ける。LAN に出すのは --lan / host 指定のときだけ
 * - 「.」で始まるパス（.git など）は 404。root の外を指すシンボリックリンクも 403
 * - 動画（プレイテストの録画）をブラウザで頭出しできるよう、Range 要求に対応
 */

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
};

function mimeOf(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function send(res, status, body, headers) {
  const buf = Buffer.from(String(body));
  res.writeHead(status, Object.assign({
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }, headers));
  res.end(res.req && res.req.method === 'HEAD' ? undefined : buf);
}

// URL のパス → root の中の実ファイル。root の外や隠しファイルは { status } を返す
function resolvePath(root, rootReal, rawUrl) {
  let pathname;
  try {
    // 先頭が // でもホスト名と解釈されないよう、パス部分だけを自前で切り出す
    const q = rawUrl.search(/[?#]/);
    pathname = decodeURIComponent(q < 0 ? rawUrl : rawUrl.slice(0, q));
  } catch (e) {
    return { status: 400 };
  }
  if (pathname.indexOf('\0') >= 0) return { status: 400 };
  pathname = pathname.replace(/\\/g, '/');
  const segs = pathname.split('/').filter(Boolean);
  if (segs.some((s) => s === '..')) return { status: 403 };
  if (segs.some((s) => s.startsWith('.') && s !== '.')) return { status: 404 };
  const file = path.resolve(root, '.' + path.posix.normalize('/' + segs.join('/')));
  if (file !== root && !file.startsWith(root + path.sep)) return { status: 403 };
  let real;
  try {
    real = fs.realpathSync(file);
  } catch (e) {
    return { status: 404 };
  }
  if (real !== rootReal && !real.startsWith(rootReal + path.sep)) return { status: 403 };
  return { file: real, pathname, dirSlash: pathname.endsWith('/') };
}

function handler(root, rootReal, log) {
  return function onRequest(req, res) {
    const done = (status) => { if (log) log(`${req.method} ${req.url} → ${status}`); };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
      return done(405);
    }
    const r = resolvePath(root, rootReal, req.url || '/');
    if (r.status) {
      send(res, r.status, r.status === 404 ? 'Not Found' : r.status === 403 ? 'Forbidden' : 'Bad Request');
      return done(r.status);
    }
    let file = r.file;
    let st;
    try {
      st = fs.statSync(file);
      if (st.isDirectory()) {
        if (!r.dirSlash) {
          // 相対パスがずれないよう、末尾スラッシュ付きへ寄せる
          const q = req.url.search(/[?#]/);
          const loc = (q < 0 ? req.url : req.url.slice(0, q)) + '/' + (q < 0 ? '' : req.url.slice(q));
          send(res, 301, 'Moved', { Location: loc });
          return done(301);
        }
        file = path.join(file, 'index.html');
        st = fs.statSync(file);
      }
      if (!st.isFile()) throw new Error('not a file');
    } catch (e) {
      send(res, 404, 'Not Found');
      return done(404);
    }

    const headers = {
      'Content-Type': mimeOf(file),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes',
    };
    let start = 0;
    let end = st.size - 1;
    let status = 200;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2]) && st.size > 0) {
      if (m[1]) {
        start = parseInt(m[1], 10);
        if (m[2]) end = Math.min(end, parseInt(m[2], 10));
      } else {
        start = Math.max(0, st.size - parseInt(m[2], 10));
      }
      if (start > end || start >= st.size) {
        send(res, 416, 'Range Not Satisfiable', { 'Content-Range': `bytes */${st.size}` });
        return done(416);
      }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
    }
    headers['Content-Length'] = st.size === 0 ? 0 : end - start + 1;
    res.writeHead(status, headers);
    done(status);
    if (req.method === 'HEAD' || st.size === 0) return res.end();
    const stream = fs.createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  };
}

function lanAddresses() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const a of ifs[name] || []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
  }
  return out;
}

/**
 * サーバを起動する。
 * @param {{port?:number, root?:string, host?:string, log?:(line:string)=>void}} [opts]
 * @returns {Promise<{url:string, port:number, root:string, host:string, server:http.Server, close:()=>Promise<void>}>}
 */
function start(opts) {
  const o = opts || {};
  const root = path.resolve(o.root || path.join(__dirname, '..'));
  const host = o.host || '127.0.0.1';
  const port = o.port == null ? 8080 : Number(o.port);
  return new Promise((resolve, reject) => {
    let rootReal;
    try {
      rootReal = fs.realpathSync(root);
      if (!fs.statSync(rootReal).isDirectory()) throw new Error('not a directory');
    } catch (e) {
      return reject(new Error(`root が開けません: ${root}`));
    }
    const server = http.createServer(handler(root, rootReal, o.log));
    server.on('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      const actual = server.address().port;
      const shown = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
      resolve({
        url: `http://${shown}:${actual}/`,
        port: actual,
        root,
        host,
        server,
        close() {
          return new Promise((res) => {
            server.close(() => res());
            // keep-alive の接続が残っていると close が終わらない
            if (server.closeAllConnections) server.closeAllConnections();
          });
        },
      });
    });
  });
}

module.exports = { start, MIME, mimeOf };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const flags = argv.filter((a) => a.startsWith('--'));
  const pos = argv.filter((a) => !a.startsWith('--'));
  if (flags.includes('--help')) {
    console.log('使い方: node tools/serve.js [port] [root] [--lan] [--log]');
    process.exit(0);
  }
  const lan = flags.includes('--lan');
  const port = pos[0] != null ? Number(pos[0]) : Number(process.env.PORT || 8080);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`ポート番号が正しくありません: ${pos[0]}`);
    process.exit(2);
  }
  start({
    port,
    root: pos[1],
    host: lan ? '0.0.0.0' : '127.0.0.1',
    log: flags.includes('--log') ? (l) => console.log(l) : null,
  }).then((srv) => {
    console.log('keisan-game 開発用サーバ');
    console.log(`  root: ${srv.root}`);
    console.log(`  ${srv.url}`);
    if (lan) {
      for (const a of lanAddresses()) console.log(`  http://${a}:${srv.port}/   ← 同じ Wi-Fi の iPad から`);
      console.log('  ※ http の LAN アドレスでは Service Worker などが動かない（localhost か https が必要）');
    }
    console.log('  Ctrl+C で終了');
    const stop = () => srv.close().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  }).catch((e) => {
    console.error(e.code === 'EADDRINUSE' ? `ポート ${port} は使用中です` : String(e.message || e));
    process.exit(1);
  });
}
