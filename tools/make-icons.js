#!/usr/bin/env node
/*
 * アイコンを作る：Canvas で描いた絵を Playwright（Chromium）で撮って icons/ に PNG で書き出す。
 *
 *   node tools/make-icons.js [--out icons] [--preview /tmp/icons.png]
 *     ほかのブラウザ実行と同じく tools/playtest/slot.sh shared で包んで走らせること。
 *     --preview を付けると、全部を並べた確認用の1枚も作る（ホーム画面の丸い角・Android の丸い切り抜きの見え方つき）。
 *
 * できるもの:
 *   icon-192.png / icon-512.png                    角の丸い四角（まわりは透明）。manifest の purpose:any
 *   icon-maskable-192.png / icon-maskable-512.png  ふちまで塗った四角。絵は中央の 80% に収めてある（Android が丸や四角に切る）
 *   apple-touch-icon.png（180×180）                ふちまで塗った四角（iOS が角を丸める。透明は黒くなるので使わない）
 *
 * 絵：夜明け前の星空に、金色の星と ＋ × − ÷。launcher/art.js のロゴの星と同じ形・色。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) { const k = a.slice(2); const v = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : '1'; args[k] = v; }
}
const OUT = path.resolve(args.out || path.join(__dirname, '..', 'icons'));

const ICONS = [
  { file: 'icon-192.png', size: 192, kind: 'rounded' },
  { file: 'icon-512.png', size: 512, kind: 'rounded' },
  { file: 'icon-maskable-192.png', size: 192, kind: 'maskable' },
  { file: 'icon-maskable-512.png', size: 512, kind: 'maskable' },
  { file: 'apple-touch-icon.png', size: 180, kind: 'full' },
];

// ページの中で実行する：canvas に size×size の絵を描く
function drawIcon(canvas, size, kind) {
  const TAU = Math.PI * 2;
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  const s = size;
  function rr(x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }
  function star(x, y, R, fill, rot) {
    c.fillStyle = fill; c.strokeStyle = fill; c.lineJoin = 'round'; c.lineWidth = R * 0.3;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (rot || 0) - Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? R * 0.43 : R * 0.86;
      if (i) c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); else c.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    c.closePath(); c.fill(); c.stroke();
  }
  function glow(x, y, r, rgb, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function sparkle(x, y, R) {
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(x, y - R); c.quadraticCurveTo(x + R * 0.12, y - R * 0.12, x + R, y);
    c.quadraticCurveTo(x + R * 0.12, y + R * 0.12, x, y + R);
    c.quadraticCurveTo(x - R * 0.12, y + R * 0.12, x - R, y);
    c.quadraticCurveTo(x - R * 0.12, y - R * 0.12, x, y - R);
    c.fill();
  }
  // 計算の記号（文字ではなく、太い丸い線で描く。小さくしても形がつぶれない）
  function sym(kind2, x, y, r, col) {
    c.strokeStyle = col; c.fillStyle = col; c.lineCap = 'round'; c.lineWidth = r * 0.52;
    c.beginPath();
    if (kind2 === '+') { c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); }
    else if (kind2 === 'x') { const d = r * 0.74; c.moveTo(x - d, y - d); c.lineTo(x + d, y + d); c.moveTo(x + d, y - d); c.lineTo(x - d, y + d); }
    else { c.moveTo(x - r, y); c.lineTo(x + r, y); }
    c.stroke();
    if (kind2 === '/') { c.beginPath(); c.arc(x, y - r * 0.82, r * 0.3, 0, TAU); c.arc(x, y + r * 0.82, r * 0.3, 0, TAU); c.fill(); }
  }

  c.clearRect(0, 0, s, s);
  c.save();
  if (kind === 'rounded') { rr(0, 0, s, s, s * 0.225); c.clip(); }
  // 夜明け前の空
  let g = c.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, '#0a0e36'); g.addColorStop(0.45, '#1f1d62'); g.addColorStop(0.72, '#4b2e86'); g.addColorStop(0.9, '#b9507e'); g.addColorStop(1, '#ff9d6e');
  c.fillStyle = g; c.fillRect(0, 0, s, s);
  glow(s * 0.5, s * 1.12, s * 0.75, '255,190,120', 0.65);
  // 小さな星
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < 46; i++) {
    c.fillStyle = 'rgba(255,255,255,' + (0.35 + rnd() * 0.55).toFixed(2) + ')';
    c.beginPath(); c.arc(rnd() * s, rnd() * rnd() * s * 0.8, s * (0.003 + rnd() * 0.005), 0, TAU); c.fill();
  }
  // 丘
  c.fillStyle = '#1d1446';
  c.beginPath(); c.moveTo(0, s);
  for (let x = 0; x <= s; x += s / 32) c.lineTo(x, s * 0.93 + Math.sin(x / s * 5 + 1) * s * 0.018);
  c.lineTo(s, s); c.closePath(); c.fill();

  // 絵の中身（maskable は中央の 80% に収める）
  const k = kind === 'maskable' ? 0.8 : 1;
  c.translate(s / 2, s / 2); c.scale(k, k); c.translate(-s / 2, -s / 2);
  glow(s * 0.5, s * 0.5, s * 0.5, '255,220,120', 0.55);
  c.save(); c.translate(s * 0.5, s * 0.515); c.rotate(0.16);
  star(0, s * 0.03, s * 0.335, 'rgba(120,60,0,.55)');
  g = c.createLinearGradient(0, -s * 0.33, 0, s * 0.33);
  g.addColorStop(0, '#fff8cc'); g.addColorStop(0.45, '#ffd640'); g.addColorStop(1, '#ff9d17');
  star(0, 0, s * 0.335, g);
  // 星の左上のつや
  c.globalAlpha = 0.5;
  c.fillStyle = '#fff';
  c.beginPath(); c.ellipse(-s * 0.07, -s * 0.12, s * 0.05, s * 0.024, -0.6, 0, TAU); c.fill();
  c.globalAlpha = 1;
  c.restore();
  // まわりの記号
  const white = 'rgba(255,255,255,.96)';
  sym('+', s * 0.2, s * 0.24, s * 0.062, white);
  sym('x', s * 0.8, s * 0.25, s * 0.062, white);
  sym('-', s * 0.19, s * 0.77, s * 0.062, white);
  sym('/', s * 0.81, s * 0.76, s * 0.062, white);
  sparkle(s * 0.74, s * 0.5, s * 0.04);
  sparkle(s * 0.3, s * 0.56, s * 0.028);
  c.restore();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 700 }, deviceScaleFactor: 1 });
  await page.setContent('<!doctype html><html><body style="margin:0;background:transparent"></body></html>');
  await page.evaluate(`window.drawIcon = ${drawIcon.toString()};`);
  for (const ic of ICONS) {
    await page.evaluate(({ size, kind }) => {
      document.body.innerHTML = '';
      const cv = document.createElement('canvas');
      cv.id = 'cv';
      cv.style.cssText = 'display:block;width:' + size + 'px;height:' + size + 'px';
      document.body.appendChild(cv);
      window.drawIcon(cv, size, kind);
    }, ic);
    await page.locator('#cv').screenshot({ path: path.join(OUT, ic.file), omitBackground: true });
    console.log('wrote', path.join(OUT, ic.file));
  }
  if (args.preview) {
    // 確認用：実際の大きさ・小さくした見え方・iOS の角丸・Android の丸い切り抜き
    await page.evaluate(() => {
      document.body.innerHTML = '';
      document.body.style.cssText = 'margin:0;padding:24px;background:#888;display:flex;gap:24px;align-items:flex-end;flex-wrap:wrap';
      const add = (size, kind, css, show) => {
        const cv = document.createElement('canvas');
        window.drawIcon(cv, size, kind);
        cv.style.cssText = 'width:' + show + 'px;height:' + show + 'px;' + css;
        document.body.appendChild(cv);
      };
      add(512, 'rounded', '', 400);
      add(180, 'full', 'border-radius:22.5%', 180);
      add(512, 'maskable', 'border-radius:50%', 180);
      add(180, 'full', 'border-radius:22.5%', 76);
      add(192, 'rounded', '', 48);
      add(180, 'full', 'border-radius:22.5%', 40);
    });
    await page.screenshot({ path: path.resolve(args.preview) });
    console.log('wrote', path.resolve(args.preview));
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
