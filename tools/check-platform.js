#!/usr/bin/env node
/*
 * iPad 対策・テンキー・問題表示の自動検査（Playwright + Chromium）。
 *
 *   node tools/check-platform.js
 *     KG_SHOTS=<フォルダ>  スクリーンショットの保存先（既定: OS の一時フォルダの kg-check-platform）
 *     PORT=8101            静的サーバのポート（すでに何かが待ち受けていればそれを使う。PORT=0 なら空きポートを自分で選ぶ）
 *
 * dev/pad-demo.html を iPad の画面サイズ（タッチあり・DPR 2）で開き、次を確かめる:
 *   - 判定（KG.Judge。Node で直接）: 1文字ごとの判定、ミス直後の無視、約分わすれ、一の位から打った、指すべり、
 *     分数の打ち方のまちがい（'form' の swap / slash。ミスに数えない）、expected、nudge
 *   - テンキー: 全キーが 72px 以上・重ならない・画面内・当たり判定にすき間が無い（記号キーの有無、2つの並び、左右の入れ替えも）
 *   - 問題表示: 分数・長い式・□・あまり・note・hint を含む全見本がコンテナに収まる。答えの枠が打った順に埋まる
 *   - 入力: タップと同じティックで onKey が呼ばれ判定が進む。2本指の高速連打（10ms 間隔）でも取りこぼさない
 *   - 拡大・スクロールしない、長押しメニューが出ない
 *   - 縦向きでオーバーレイが出て一時停止する。ループの dt が復帰で飛ばない
 *   - onTap・requirePlayer・fitCanvas の解像度調整・保存のフラッシュ
 *   - shared/learn.js があれば、本物の問題がその人のテンキーだけで打てるか、ゲームの式パネル相当の小さな枠に収まるか、
 *     出題エンジンの問題で1プレイを打ち切れるか
 *   - 別視点のレビューで見つけた問題の回帰テスト（checkReview / checkJudgeReview）:
 *     入れ子の onTap、最初のタップでの音の解錠、2つのページによる上書き事故と bfcache からの復元、
 *     保存先が使えない環境、hint のマイナスの位置、長い式を2行に折る、約分前を打ちかけたときの reveal など
 *   - 全トークン × 全答えタイプの 28 通り、KG.Learn の全スキル × 5 問を、実際にタッチで打って正解になるか
 *     （デモの台と、ゲームの式パネルと同じ大きさの枠の両方で）
 *
 *   - 第3版で足したもの（checkJudgeForm / checkForm）: 'form' のときの画面（枠・テンキーの光・れんぞくが切れない）、
 *     分母で止まると「分の」が光る（nudge）、最初のタップで音が鳴る（KG.Audio.ready を見てやめない）
 *     その検証で足したもの: 打ち方のまちがいの組み合わせ（約分前＋「分の」ぬけ、分子 → 分母、「分の」から、小数で＝'decimal'）、
 *     その式で自然に出てくる約分前の分数のじゃまをしないこと、答えを見せたあとの strict（打ちかけで薄い答えを隠さない）
 *
 *   - 第4版で足したもの（checkJudgeV4 / checkAssist）: form の light（光らせてよいキー。「分の」・0・小数点から打ち始めたら null）、
 *     固まったときの助け judge.assist()（行き止まりの打ちかけを消して、次のキーを必ず返す）、「分の」の2度押しは ignored、
 *     約分前を分子から打ちきると swap、小数の数字が分母の1文字目と重なっても受け流す。実タッチは pad-demo の ?assist= / ?reveal= で
 *     その検証で足したもの（checkJudgeVerify）: 小数の途中で「分の」を押したあとの分母は受け流さない、
 *     KG.Learn の分数の答え全部で light と「約分わすれ」を値で確かめる（判定の中身を見ない）、本物の出題の打ちかけからの assist
 *
 *   - 最終版で足したもの: KG.Help（助けの段。ボタン・考え方・わくを たたいて消す・約分の続き・一時停止・4つの画面サイズで重ならない）と
 *     KG.Naoshi（なおし）。ページは tools/playtest/lib/helppage.js（ゲーム側の組み込みの見本）を /__help.html として開く
 *     ONLY=logic                            第9版：助けの段の進み方・数え方・本番の判定・なおしに集めるもの（logic と judge だけなら、ブラウザは開かない。数秒）
 *     ONLY=help / helpfit / naoshi          その検査だけ（judge のうち keep・tail・erase・stuck・partial は help に入っている）
 *   - 第8版で足したもの：考え方が1〜3行（steps）・とっくん（toku）・「時計 ストップ」・分母が先（help・helpfit の中）、なおしの答えかくし・1回に1組・花まる（naoshi の中）、
 *     ONLY=blind  「本番」（KG.Judge・KG.Pad の blind。Node で判定の決まり、ブラウザで早打ち・同時押し・4つの画面サイズ）
 *     ONLY=snap   1日の控え（KG.Store.snapDay / undoDay）を、本物のブラウザの2つのページと、いっぱいの localStorage で（決まりそのものは tools/test-store.js）
 *     ONLY=judge,form,assist,review,matrix,skills  あとから足した検査だけを走らせる（開発用）
 *     ONLY=layout / input / misc            もとからある検査を3つに分けて走らせる（全部を1回で走らせると 4 分を超えるとき用。
 *                                           layout＝4つの画面サイズ、input＝入力・拡大とスクロール、misc＝縦向き・onTap など・マウス・KG.Learn の表示）
 *                                           ONLY を全部ならべれば、ONLY なしと同じ検査になる（Node だけの checkLearnKeys は judge に入る）
 *     SKILLS=demo / panel                   全スキルの検査（skills）を、デモの台の回と式パネル大の枠の回に分ける
 *
 * 注意: 検査に使うのは Chromium。iPad Safari（WebKit）だけの挙動（ダブルタップ拡大、端スワイプで戻る、
 *       音の解錠、ホーム画面アプリ）はここでは確かめられない。確かめているのはレイアウトとイベント処理の論理。
 * 失敗が1つでもあれば終了コード 1。
 */
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// PORT=0 なら OS が選んだ空きポートで待ち受ける（ほかの担当の検査とぶつからない）
let PORT = process.env.PORT != null && process.env.PORT !== '' && !isNaN(Number(process.env.PORT)) ? Number(process.env.PORT) : 8101;
let BASE = 'http://127.0.0.1:' + PORT;
let DEMO = BASE + '/dev/pad-demo.html';
const SHOTS = process.env.KG_SHOTS || path.join(os.tmpdir(), 'kg-check-platform');

const VIEWPORTS = [
  { width: 1024, height: 768 },
  { width: 1180, height: 820 },
  { width: 1180, height: 700 },
  { width: 1366, height: 1024 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ 結果の記録

const results = [];
let section = '';
function begin(name) {
  section = name;
  console.log('\n■ ' + name);
}
function check(name, ok, detail) {
  results.push({ section, name, ok: !!ok, detail });
  console.log('  ' + (ok ? 'ok' : 'NG') + ' ' + name + (detail !== undefined && (!ok || process.env.VERBOSE) ? '  → ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''));
  return !!ok;
}
function note(text) {
  console.log('  ・ ' + text);
}

// ------------------------------------------------------------------ 静的サーバ

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
};

function startServer() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      let p;
      try { p = decodeURIComponent(req.url.split('?')[0]); } catch (e) { p = '/'; }
      if (p.endsWith('/')) p += 'index.html';
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
        res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(data);
      });
    });
    srv.on('error', (e) => {
      if (e.code === 'EADDRINUSE') { console.log('（ポート ' + PORT + ' はすでに使われているので、そのサーバを使う）'); resolve(null); }
      else reject(e);
    });
    srv.listen(PORT, '127.0.0.1', () => {
      PORT = srv.address().port;
      BASE = 'http://127.0.0.1:' + PORT;
      DEMO = BASE + '/dev/pad-demo.html';
      resolve(srv);
    });
  });
}

// ------------------------------------------------------------------ ページ操作の小道具

const errors = [];

async function openDemo(browser, viewport, query, ctxOpts) {
  const ctx = await browser.newContext(Object.assign({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, ctxOpts || {}));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
  page.on('console', (m) => {
    // 並行して作られている audio.js / learn.js / ランチャーがまだ無いときの 404 は数えない
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('[console] ' + m.text());
  });
  await page.goto(DEMO + (query || ''));
  await page.waitForFunction(() => window.__KG && document.fonts && document.fonts.status === 'loaded');
  await page.evaluate(() => KG.Platform.loadFonts(['KG Round', 'KG Pop', 'KG Impact'], 3000));
  await frames(page);
  return { ctx, page };
}

function frames(page, n) {
  return page.evaluate((count) => new Promise((resolve) => {
    let left = count;
    const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  }), n || 2);
}

const state = (page) => page.evaluate(() => window.__KG.state());
const eventsOf = (page, type, from) => page.evaluate(([t, f]) => window.__KG.events.slice(f || 0).filter((e) => !t || e.type === t), [type, from || 0]);
const eventCount = (page) => page.evaluate(() => window.__KG.events.length);

function centerOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }, selector);
}

const keySel = (k) => '[data-kg-key="' + k + '"]';
const actSel = (a) => '[data-kg-act="' + a + '"]';

async function tap(page, selector) {
  const c = await centerOf(page, selector);
  if (!c) throw new Error('要素が無い: ' + selector);
  await page.touchscreen.tap(c.x, c.y);
}

async function startPlay(page) {
  await tap(page, actSel('start'));
  await page.waitForFunction(() => window.__KG.state().scene === 'play');
  await sleep(400);              // 画面切り替え直後のタップよけ（tapGuard）が明けるまで
}

function keyRects(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('.kg-pad [data-kg-key]')).map((b) => {
    const r = b.getBoundingClientRect();
    return { key: b.getAttribute('data-kg-key'), left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }));
}

// キーの大きさ・重なり・画面内を調べる。問題があればその説明の配列を返す
function keyProblems(rects, vp) {
  const bad = [];
  for (const r of rects) {
    if (r.width < 72 - 0.01 || r.height < 72 - 0.01) bad.push(r.key + ' が小さい ' + r.width.toFixed(1) + '×' + r.height.toFixed(1));
    if (r.left < 0 || r.top < 0 || r.right > vp.width + 0.01 || r.bottom > vp.height + 0.01) bad.push(r.key + ' が画面の外');
  }
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      const dx = Math.max(a.left - b.right, b.left - a.right);
      const dy = Math.max(a.top - b.bottom, b.top - a.bottom);
      if (Math.max(dx, dy) < -0.01) bad.push(a.key + ' と ' + b.key + ' が重なっている');
    }
  }
  return bad;
}

// 当たり判定にすき間が無いか：テンキー全体（キーの外接四角形）を 5px 刻みで調べ、どのキーでもない点を数える。
// あわせて、見た目の面と面のあいだに溝があるか（面どうしの最小のすき間）と、面の最小の大きさも返す
function padTiling(page) {
  return page.evaluate(() => {
    const keys = Array.from(document.querySelectorAll('.kg-pad [data-kg-key]'));
    const rs = keys.map((k) => k.getBoundingClientRect());
    const box = { left: Math.min(...rs.map((r) => r.left)), top: Math.min(...rs.map((r) => r.top)), right: Math.max(...rs.map((r) => r.right)), bottom: Math.max(...rs.map((r) => r.bottom)) };
    let dead = 0;
    let points = 0;
    for (let y = box.top + 1; y < box.bottom - 1; y += 5) {
      for (let x = box.left + 1; x < box.right - 1; x += 5) {
        points++;
        const el = document.elementFromPoint(x, y);
        if (!el || !el.closest('.kg-pad [data-kg-key]')) dead++;
      }
    }
    const faces = keys.map((k) => k.querySelector('.kg-key-face').getBoundingClientRect());
    let groove = Infinity;
    for (let i = 0; i < faces.length; i++) {
      for (let j = i + 1; j < faces.length; j++) {
        const dx = Math.max(faces[i].left - faces[j].right, faces[j].left - faces[i].right);
        const dy = Math.max(faces[i].top - faces[j].bottom, faces[j].top - faces[i].bottom);
        groove = Math.min(groove, Math.max(dx, dy));
      }
    }
    return { dead, points, groove, minFace: Math.min(...faces.map((f) => Math.min(f.width, f.height))), box };
  });
}

// 式がコンテナからはみ出していないか。はみ出した量（px）などを返す
function problemFit(page) {
  return page.evaluate(() => {
    // 登場アニメーション（拡大縮小）の途中で測ると大きさが違ってしまうので、先に終わらせる
    document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { /* くり返しのアニメーションは終わらせられない */ } });
    const cont = document.querySelector('#problem').getBoundingClientRect();
    const row = document.querySelector('#problem .kg-problem-row');
    const r = row.getBoundingClientRect();
    let over = Math.max(cont.left - r.left, r.right - cont.right, cont.top - r.top, r.bottom - cont.bottom);
    row.querySelectorAll('*').forEach((el) => {
      const e = el.getBoundingClientRect();
      if (!e.width && !e.height) return;
      over = Math.max(over, cont.left - e.left, e.right - cont.right, cont.top - e.top, e.bottom - cont.bottom);
    });
    return {
      over,
      inViewport: cont.left >= 0 && cont.top >= 0 && cont.right <= innerWidth && cont.bottom <= innerHeight,
      scale: parseFloat(row.style.fontSize) || 1,
      fontPx: parseFloat(getComputedStyle(row).fontSize),
      width: r.width, contWidth: cont.width,
    };
  });
}

const pageScroll = (page) => page.evaluate(() => ({
  scale: window.visualViewport ? window.visualViewport.scale : 1,
  x: window.scrollX, y: window.scrollY,
  top: document.documentElement.scrollTop + document.body.scrollTop,
  vvTop: window.visualViewport ? window.visualViewport.offsetTop : 0,
  overflowY: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - window.innerHeight,
  overflowX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
}));
const calm = (s) => Math.abs(s.scale - 1) < 0.001 && s.x === 0 && s.y === 0 && s.top === 0 && Math.abs(s.vvTop) < 0.5;

const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });

// ------------------------------------------------------------------ A. レイアウト

async function checkLayout(browser, vp) {
  const tag = vp.width + '×' + vp.height;
  begin('レイアウト ' + tag + '（ゆき：記号キーあり）');
  const { ctx, page } = await openDemo(browser, vp, '?player=yuki');

  const vars = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return { vw: cs.getPropertyValue('--kg-vw').trim(), vh: cs.getPropertyValue('--kg-vh').trim(), u: parseFloat(cs.getPropertyValue('--kg-u')), size: KG.Platform.size() };
  });
  check('--kg-vw / --kg-vh / size() が画面の大きさ', vars.vw === vp.width + 'px' && vars.vh === vp.height + 'px' && vars.size.w === vp.width && vars.size.h === vp.height, vars);
  check('--kg-u = min(幅/1024, 高さ/768)', Math.abs(vars.u - Math.min(vp.width / 1024, vp.height / 768)) < 0.001, vars.u);

  const startBtn = await centerOf(page, actSel('start'));
  check('スタートボタンが 72px 以上で画面内', startBtn.width >= 72 && startBtn.height >= 72 && startBtn.left >= 0 && startBtn.right <= vp.width && startBtn.bottom <= vp.height, startBtn);
  await shot(page, tag + '-title');
  await startPlay(page);

  // テンキー：大きさ・重なり・すき間
  const rects = await keyRects(page);
  check('キーは 12 個（0〜9 と ． と 分の）。全部 72px 以上・重ならない・画面内', rects.length === 12 && keyProblems(rects, vp).length === 0, keyProblems(rects, vp));
  const tile = await padTiling(page);
  check('当たり判定にすき間が無い（テンキー全体のどこを押してもどれかのキー）', tile.dead === 0 && tile.points > 1000, tile);
  check('見た目の面と面のあいだには溝がある（6px 以上）。面は 56px 以上', tile.groove >= 6 && tile.minFace >= 56, tile);
  const pos = (k) => rects.find((r) => r.key === k);
  check('下段は「． / 0 / 分の」（．は左下、分の は右下）', Math.abs(pos('.').top - pos('0').top) < 1 && Math.abs(pos('/').top - pos('0').top) < 1 &&
    pos('.').right <= pos('0').left + 0.5 && pos('0').right <= pos('/').left + 0.5 && pos('0').top >= pos('8').bottom - 0.5);
  const labels = await page.evaluate(() => ({
    slash: document.querySelector('[data-kg-key="/"] .kg-key-label').textContent,
    dot: !!document.querySelector('[data-kg-key="."] .kg-key-dot'),
    r: !!document.querySelector('[data-kg-key="r"]'),
  }));
  check('記号キーの表示は「分の」と小数点の丸。「あまり」キーは無い', labels.slash === '分の' && labels.dot && !labels.r, labels);
  const k5 = await centerOf(page, keySel('5'));
  const digitPx = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-kg-key="5"] .kg-key-face')).fontSize));
  note('キー（当たり判定）' + k5.width.toFixed(0) + '×' + k5.height.toFixed(0) + 'px、面の最小辺 ' + tile.minFace.toFixed(0) + 'px、溝 ' + tile.groove.toFixed(0) + 'px、数字 ' + digitPx.toFixed(0) + 'px');
  check('数字の大きさがキーに追随している（キーの短い辺の 40〜60%）', digitPx >= Math.min(k5.width, k5.height) * 0.4 && digitPx <= Math.min(k5.width, k5.height) * 0.6, digitPx);
  const rectOf = await page.evaluate(() => ({ five: window.__KG.debug.pad.rectOf('5'), r: window.__KG.debug.pad.rectOf('r') }));
  check('pad.rectOf(key) が実際の位置と一致（無いキーは null）', Math.abs(rectOf.five.left - k5.left) < 0.01 && Math.abs(rectOf.five.top - k5.top) < 0.01 && Math.abs(rectOf.five.width - k5.width) < 0.01 && rectOf.r === null);

  // 全見本：式が収まるか。記号キーは問題によって出入りしない
  const samples = await page.evaluate(() => window.__KG.debug.samples.map((p) => ({ text: p.text, symbols: p.symbols, keys: p.answer.keys, note: p.note, hint: p.hint })));
  const overflow = [];
  let padChanged = 0;
  let minScale = 1;
  let minFont = 1e9;
  const firstKeys = JSON.stringify(rects);
  for (let i = 0; i < samples.length; i++) {
    await page.evaluate((n) => { window.__KG.debug.show(n); }, i);
    await frames(page);
    const f = await problemFit(page);
    minScale = Math.min(minScale, f.scale);
    minFont = Math.min(minFont, f.fontPx);
    if (f.over > 0.5 || !f.inViewport) overflow.push(samples[i].text + ' が ' + f.over.toFixed(1) + 'px はみ出し');
    if (JSON.stringify(await keyRects(page)) !== firstKeys) padChanged++;
    // 薄い答えと考え方の1行を出した状態でも収まるか
    await page.evaluate(() => window.__KG.debug.view.reveal());
    await frames(page);
    const g = await problemFit(page);
    if (g.over > 0.5) overflow.push(samples[i].text + '（reveal 中）が ' + g.over.toFixed(1) + 'px はみ出し');
  }
  check('全 ' + samples.length + ' 見本の式がコンテナに収まる（分数・長い式・□・あまり・note・hint を含む）', samples.length === 23 && overflow.length === 0, overflow);
  check('テンキーは問題が変わっても1ミリも動かない（記号キーを出し入れしない）', padChanged === 0, padChanged);
  note('いちばん縮んだ式の倍率 ' + minScale.toFixed(2) + '（数字の大きさ ' + minFont.toFixed(0) + 'px）');
  check('いちばん長い見本でも数字が 28px 以上で読める', minFont >= 28, minFont);

  // 極端に長い式でも収まる
  await page.evaluate(() => {
    const n = (v) => ({ t: 'n', v: String(v) });
    const op = (v) => ({ t: 'op', v });
    window.__KG.debug.custom({
      key: 'long', skill: 'x', text: 'long', symbols: ['.', '/'], note: '小数で', hint: 'とても ながい しきの かんがえかた 123456 × 789 − 0.125',
      parts: [n(123456), op('×'), n(789), op('+'), { t: 'f', n: '11', d: '12', w: '3' }, op('−'), n('0.125'), op('÷'), { t: 'p', v: '(' }, n(48), op('+'), n(52), { t: 'p', v: ')' }],
      answer: { type: 'int', keys: ['9', '7', '1', '0', '4', '7', '8', '4'], text: '97104784', unit: '' }, targetMs: 9000, tier: 'hard',
    });
    window.__KG.debug.view.reveal();
  });
  await frames(page);
  const longFit = await problemFit(page);
  check('極端に長い式（帯分数・かっこ・8けたの答え・note・長い hint）も収まる', longFit.over <= 0.5, longFit);
  await shot(page, tag + '-long');

  // 並び（phone / calc）
  const order = async () => {
    const rs = await keyRects(page);
    const byPos = rs.filter((r) => /^\d$/.test(r.key)).sort((a, b) => (Math.abs(a.top - b.top) < 1 ? a.left - b.left : a.top - b.top));
    return byPos.map((r) => r.key).join('');
  };
  const phone = await order();
  await tap(page, actSel('layout'));
  await frames(page);
  const calc = await order();
  check("'phone' は 1 2 3 が上段、'calc' は 7 8 9 が上段。0 は下段の中央", phone === '1234567890' && calc === '7894561230', { phone, calc });
  check('並びを変えても配置が正しく、すき間も無い', keyProblems(await keyRects(page), vp).length === 0 && (await padTiling(page)).dead === 0);
  await tap(page, actSel('layout'));

  // テンキーを左に置く（きき手）
  await tap(page, actSel('side'));
  await frames(page);
  const leftRects = await keyRects(page);
  const stage = await centerOf(page, '#problem');
  check('テンキーを左に置いても配置が正しく、問題と重ならない', keyProblems(leftRects, vp).length === 0 && leftRects.every((r) => r.right <= stage.left + 0.5), { stageLeft: stage.left });
  await page.evaluate(() => { window.__KG.debug.show(21); });
  await frames(page);
  check('左置きでも式が収まる', (await problemFit(page)).over <= 0.5);
  await shot(page, tag + '-left');
  await tap(page, actSel('side'));
  await frames(page);

  // setSymbols（設定画面で学年を変えたとき用）：0 が記号キーの無い側へ広がる
  const symBad = [];
  for (const [syms, span] of [[[], 3], [['.'], 2], [['/'], 2], [['.', '/'], 1], [['/', 'x', '.', 'r'], 1]]) {
    await page.evaluate((list) => window.__KG.debug.pad.setSymbols(list), syms);
    await frames(page);
    const rs = await keyRects(page);
    const zero = rs.find((r) => r.key === '0');
    const one = rs.find((r) => r.key === '1');
    const shown = rs.filter((r) => !/^\d$/.test(r.key)).map((r) => r.key).sort().join('');
    const want = syms.filter((k) => k === '.' || k === '/').sort().join('');
    if (shown !== want) symBad.push(JSON.stringify(syms) + ' → 出ているのは ' + shown);
    if (Math.abs(zero.width - one.width * span) > 1) symBad.push(JSON.stringify(syms) + ': 0 の幅が ' + (zero.width / one.width).toFixed(2) + ' 列ぶん（期待 ' + span + '）');
    keyProblems(rs, vp).forEach((x) => symBad.push(JSON.stringify(syms) + ': ' + x));
    const t = await padTiling(page);
    if (t.dead) symBad.push(JSON.stringify(syms) + ': 押しても反応しない場所が ' + t.dead + ' 点');
    if (syms.length === 1) await shot(page, tag + '-sym-' + (syms[0] === '.' ? 'dot' : 'frac'));
  }
  check('setSymbols: 記号なしは 0 が横いっぱい、片方だけなら 0 が2列ぶん。どの形でもすき間なし', symBad.length === 0, symBad);

  // 画面全体がはみ出していない
  const sc = await pageScroll(page);
  check('ページ全体にはみ出し（スクロールできる余り）が無い', sc.overflowX <= 0 && sc.overflowY <= 0, sc);

  // 見た目の確認用スクリーンショット
  const type = async (n, keys) => {
    await page.evaluate((i) => { window.__KG.debug.show(i); }, n);
    await sleep(350);            // 登場アニメーションが終わるまで
    for (const k of keys) await tap(page, keySel(k));
    await sleep(200);
  };
  await type(0, ['5']);
  await shot(page, tag + '-int-typed');
  await type(18, ['6', '/', '1']);
  await shot(page, tag + '-frac-typed');
  await type(9, ['1', '4']);
  await shot(page, tag + '-rem-typed');
  await type(15, ['6', '2', '.']);
  await shot(page, tag + '-dec-typed');
  await type(22, ['6', '/']);    // 約分前の分数を打っている途中
  await shot(page, tag + '-unreduced-typing');
  await type(6, ['6', '9']);     // ミス1回目
  await sleep(400);
  await tap(page, keySel('7'));  // ミス2回目 → 答えと考え方を薄く見せる
  await sleep(450);
  await tap(page, keySel('6'));
  await sleep(250);
  await shot(page, tag + '-reveal');
  await page.evaluate(() => { window.__KG.debug.show(12); });
  await sleep(350);
  await shot(page, tag + '-text');
  await ctx.close();

  // ---- あおい（小2）：記号キーなし
  begin('レイアウト ' + tag + '（あおい：数字だけ）');
  const a = await openDemo(browser, vp, '?player=aoi');
  await startPlay(a.page);
  const ar = await keyRects(a.page);
  const zero = ar.find((r) => r.key === '0');
  const one = ar.find((r) => r.key === '1');
  const three = ar.find((r) => r.key === '3');
  check('小2のテンキーは数字だけ（10 個）。72px 以上・重ならない・画面内', ar.length === 10 && keyProblems(ar, vp).length === 0, keyProblems(ar, vp));
  check('「0」は横いっぱいの大きなキー', Math.abs(zero.left - one.left) < 0.5 && Math.abs(zero.right - three.right) < 0.5 && zero.top >= ar.find((r) => r.key === '8').bottom - 0.5, zero);
  const at = await padTiling(a.page);
  check('当たり判定にすき間が無い', at.dead === 0, at);
  const as = await a.page.evaluate(() => window.__KG.debug.samples.map((p) => p.text));
  const aOver = [];
  for (let i = 0; i < as.length; i++) {
    await a.page.evaluate((n) => { window.__KG.debug.show(n); }, i);
    await frames(a.page);
    const f = await problemFit(a.page);
    if (f.over > 0.5) aOver.push(as[i]);
  }
  check('小2に出る見本は記号キーの要らない ' + as.length + ' 問だけ。全部収まる', as.length === 13 && aOver.length === 0, { n: as.length, aOver });
  await a.page.evaluate(() => { window.__KG.debug.show(8); });
  await sleep(350);
  await tap(a.page, keySel('6'));
  await sleep(200);
  await shot(a.page, tag + '-aoi-rem');
  await a.ctx.close();
}

// ------------------------------------------------------------------ 判定（KG.Judge を Node で直接）

function checkJudge() {
  begin('判定 KG.Judge（Node で直接）');
  const { Judge, Pad } = require('../shared/pad.js');
  const mk = (keys, extra) => ({ answer: Object.assign({ keys }, extra || {}) });
  const run = (j, seq) => seq.map(([k, t]) => j.press(k, t).status).join(' ');

  let j = Judge.create(mk(['5', '6']));
  const r1 = j.press('5', 0);
  const r2 = j.press('6', 100);
  check('正しいキーは ok、最後のキーで done（Enter なし）', r1.status === 'ok' && r1.done === false && r1.index === 0 && r2.status === 'ok' && r2.done === true && j.count === 2 && j.misses === 0 && j.quickFix === false, { r1, r2 });
  check('正解が確定したあとの入力は ignored', j.press('5', 200).status === 'ignored' && j.count === 2);

  j = Judge.create(mk(['5', '6']));
  j.press('5', 0);
  const m = j.press('7', 100);
  check('違うキーは即 miss。入力は 0 に戻り、expected に正しいキーが入る', m.status === 'miss' && m.expected === '6' && j.count === 0 && j.misses === 1 && JSON.stringify(j.wrong) === '[{"at":1,"key":"7"}]', { m, wrong: j.wrong });
  const ig = [j.press('5', 101).status, j.press('5', 449).status, j.press('5', 450).status];
  check('ミス直後の 350ms は ignored（連打のうちこぼれで巻き添えにしない）。明ける時刻は judge.ignoreUntil', ig.join(' ') === 'ignored ignored ok' && j.count === 1 && j.ignoreUntil === 450, ig);
  check('ミス1回・700ms 以内に打ち直して正解 → quickFix', j.press('6', 600).done === true && j.misses === 1 && j.quickFix === true);

  j = Judge.create(mk(['5', '6']));
  j.press('7', 0);
  run(j, [['5', 701], ['6', 800]]);
  const slow = j.quickFix;
  j = Judge.create(mk(['5', '6']));
  j.press('7', 0);
  j.press('8', 400);
  run(j, [['5', 800], ['6', 900]]);
  check('打ち直しが 700ms より遅い・ミスが2回 のときは quickFix にならない', slow === false && j.quickFix === false && j.misses === 2 && j.done, { slow, twice: j.quickFix });

  // 一の位から打った
  j = Judge.create(mk(['5', '6']));
  const o1 = j.press('6', 0);
  const o2 = j.press('5', 10);
  const o3 = j.press('6', 20);
  check("2けた以上の整数で一の位から打つと 'order'（ミスにしない・無視時間もなし）", o1.status === 'order' && o2.status === 'ok' && o3.done === true && j.misses === 0 && j.order === 1 && j.quickFix === false, { o1, o2, o3 });
  j = Judge.create(mk(['5', '6']));
  check("'order' は1問に1回だけ（2回目はミス）", run(j, [['6', 0], ['6', 10]]) === 'order miss' && j.misses === 1);
  const noOrder = [
    Judge.create(mk(['8'])).press('9', 0).status,                         // 1けた
    Judge.create(mk(['6', '6'])).press('6', 0).status,                    // 先頭と同じ数字
    Judge.create(mk(['1', '4', '2'], { split: 2 })).press('2', 0).status, // あまりつき
    Judge.create(mk(['0', '.', '5'])).press('5', 0).status,               // 小数
    Judge.create(mk(['5', '6'])).press('9', 0).status,                    // 一の位でもない
  ];
  check("'order' にならない場合：1けた・同じ数字・あまり・小数・関係ない数字", noOrder.join(' ') === 'miss ok miss miss miss', noOrder);

  // 約分わすれ
  j = Judge.create(mk(['2', '/', '1']));               // 1/2
  const u = [j.press('4', 0), j.press('/', 10), j.press('2', 20)];
  check("同じ値の約分前の分数（2/4）は途中まで受理し、打ち終えたら 'unreduced'（ミスにしない）", u[0].status === 'ok' && u[1].status === 'ok' && u[2].status === 'unreduced' && u[2].entered.join('') === '4/2' && j.misses === 0 && j.unreduced === 1 && j.count === 0, u.map((x) => x.status));
  check("'unreduced' のあとはすぐ打ち直せて、約分した形で正解になる", run(j, [['2', 21], ['/', 30], ['1', 40]]) === 'ok ok ok' && j.done && j.misses === 0);
  const un = (keys, typed) => { const x = Judge.create(mk(keys)); return typed.split('').map((k, i) => x.press(k, i * 10).status).pop() + ':' + x.misses; };
  const cases = [un(['2', '/', '1'], '6/3'), un(['2', '/', '1'], '10/5'), un(['2', '/', '1'], '20/10'), un(['3', '/', '2'], '6/4'), un(['3', '/', '2'], '12/8'), un(['6', '/', '1', '3'], '12/26')];
  check('3/6・5/10・10/20・4/6・8/12・26/12 も約分わすれとして扱う', cases.every((c) => c === 'unreduced:0'), cases);
  const wrongs = [un(['2', '/', '1'], '4/3'), un(['2', '/', '1'], '3/'), un(['2', '/', '1'], '2/2'), un(['3', '/', '2'], '6/3'), un(['2', '/', '1'], '5')];
  check('値のちがう分数はミス（4分の3・分母3・2分の2・6分の3）。分母の1文字目だけでは決めない', JSON.stringify(wrongs) === JSON.stringify(['miss:1', 'miss:1', 'miss:1', 'miss:1', 'ok:0']), wrongs);
  j = Judge.create(mk(['2', '/', '1']));
  j.press('1', 0);                                     // 10・12… の途中かもしれない（まだ分母として成り立たない）
  const exLoose = j.expected;
  j.reset();
  check('expected は次に打つキー（約分前の分母を打っている途中は null）。reset() は入力だけ戻す', exLoose === null && j.expected === '2' && j.count === 0 && Judge.create(mk(['5', '6'])).expected === '5');
  j = Judge.create(mk(['5', '6']));
  j.press('5', 0);
  check('typed は受理したキーの配列。数字で渡しても文字として判定する', JSON.stringify(j.typed) === '["5"]' && j.press(6, 10).done === true && JSON.stringify(j.typed) === '["5","6"]');

  check('KG.Pad.symbolsFor(): 小2は記号なし、小5は ． と 分の（KG.Learn が無いときの既定）', JSON.stringify([Pad.symbolsFor({ grade: 2 }), Pad.symbolsFor({ grade: 1 }), Pad.symbolsFor({ grade: 5 }), Pad.symbolsFor({ grade: 4 }), Pad.symbolsFor(null)]) === '[[],[],[".","/"],[".","/"],[]]');
}

// ------------------------------------------------------------------ H. 本物の KG.Learn の問題と組み合わせる（shared/learn.js があるとき）

const HAS_LEARN = fs.existsSync(path.join(ROOT, 'shared', 'learn.js'));

function checkLearnKeys() {
  begin('KG.Learn の問題 × テンキー・判定（Node で直接）');
  if (!HAS_LEARN) { note('shared/learn.js がまだ無いので省略'); return; }
  const { Judge, Pad } = require('../shared/pad.js');
  const Learn = require('../shared/learn.js');
  let seed = 12345;
  const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (const grade of [2, 5]) {
    const allowed = '0123456789'.split('').concat(Pad.symbolsFor({ grade }));
    const bad = [];
    let n = 0;
    let maxKeys = 0;
    const types = {};
    for (const sk of Learn.skillsFor(grade)) {
      for (let lvl = 0; lvl <= 2; lvl++) {
        for (let i = 0; i < 25; i++) {
          const p = Learn.sample(sk.id, { lvl, rng });
          if (!p) continue;
          n++;
          const keys = p.answer.keys;
          maxKeys = Math.max(maxKeys, keys.length);
          types[p.answer.type] = (types[p.answer.type] || 0) + 1;
          const tag = sk.id + ' ' + p.key;
          if (!keys.length || !keys.every((k) => allowed.indexOf(k) >= 0)) { bad.push(tag + ': このテンキーに無いキー ' + keys.join('')); continue; }
          if (p.answer.type === 'rem' && !(p.answer.split > 0 && p.answer.split < keys.length)) bad.push(tag + ': あまりの答えなのに answer.split が無い');
          const j = Judge.create(p);
          const st = keys.map((k, t) => j.press(k, t * 10).status);
          if (!j.done || j.misses || st.some((x) => x !== 'ok')) bad.push(tag + ': 正解のキー列が通らない ' + st.join(','));
        }
      }
    }
    check('小' + grade + '：全スキルの問題（' + n + ' 問）が、その人のテンキーだけで打てて、判定が正解まで進む', n > 500 && bad.length === 0, bad.slice(0, 8));
    note('小' + grade + ' のテンキー [' + Pad.symbolsFor({ grade }).join(' ') + ']、答えの種類 ' + JSON.stringify(types) + '、いちばん長い答え ' + maxKeys + ' キー');
  }
}

async function checkLearnView(browser) {
  begin('KG.Learn の問題 × 問題表示（1024×768）');
  if (!HAS_LEARN) { note('shared/learn.js がまだ無いので省略'); return; }
  const warnings = [];
  for (const who of ['aoi', 'yuki']) {
    const { ctx, page } = await openDemo(browser, VIEWPORTS[0], '?src=learn&player=' + who);
    page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') warnings.push(who + ': ' + m.text()); });
    await page.waitForFunction(() => window.KG && window.KG.Learn && window.KG.Learn.skillsFor);
    const syms = await page.evaluate(() => ({
      pad: Array.from(document.querySelectorAll('.kg-pad [data-kg-key]')).map((b) => b.getAttribute('data-kg-key')).filter((k) => !/\d/.test(k)).join(''),
      want: KG.Pad.symbolsFor(KG.Store.player(window.__KG.state().player)).join(''),
    }));
    check(who + '：テンキーの記号キーは KG.Learn のその学年のスキルが使う記号と同じ', syms.want === (who === 'aoi' ? '' : './'), syms);

    // 全スキルの問題を、デモの大きな台と、ゲームの式パネル相当の小さな枠（画面の 38%×24%）に出して、収まり具合を見る
    const fit = await page.evaluate(() => {
      const L = KG.Learn;
      const grade = KG.Store.player(window.__KG.state().player).grade;
      const small = document.createElement('div');
      small.style.cssText = 'position:fixed;left:0;top:0;width:' + Math.round(innerWidth * 0.38 - 24) + 'px;height:' + Math.round(innerHeight * 0.24 - 16) + 'px;visibility:hidden;';
      document.body.appendChild(small);
      const sv = KG.ProblemView.mount(small);
      const big = window.__KG.debug.view;
      const bigBox = document.getElementById('problem');
      window.__KG.debug.custom(L.sample(L.skillsFor(grade)[0].id, {}));
      const measure = (view, box) => {
        const c = box.getBoundingClientRect();
        const row = view.el.querySelector('.kg-problem-row');
        let over = 0;
        [row].concat(Array.from(row.querySelectorAll('*'))).forEach((el) => {
          const e = el.getBoundingClientRect();
          if (!e.width && !e.height) return;
          over = Math.max(over, c.left - e.left, e.right - c.right, c.top - e.top, e.bottom - c.bottom);
        });
        const h = row.querySelector('.kg-problem-hint');
        return { over, px: parseFloat(getComputedStyle(row).fontSize), hintPx: h ? parseFloat(getComputedStyle(h).fontSize) : null };
      };
      const out = { n: 0, bigOver: [], smallOver: [], bigMin: { px: 1e9 }, smallMin: { px: 1e9 }, smallPx: [], notePx: [], hintMin: { px: 1e9 }, notes: 0, hints: 0 };
      L.skillsFor(grade).forEach((sk) => {
        for (let i = 0; i < 12; i++) {
          const p = L.sample(sk.id, { lvl: i % 3 });
          if (!p) continue;
          out.n++;
          if (p.note) out.notes++;
          if (p.hint) out.hints++;
          big.show(p, { animate: false });
          big.reveal();
          const a = measure(big, bigBox);
          if (a.over > 0.5) out.bigOver.push(p.text + ' ' + a.over.toFixed(1));
          if (a.px < out.bigMin.px) out.bigMin = { px: a.px, text: p.text };
          sv.show(p, { animate: false });
          sv.reveal();
          const b = measure(sv, small);      // 1px までは字の大きさの丸め（「2500円の25%引き＝□円」が 0.5px）
          if (b.over > 1) out.smallOver.push(p.text + ' ' + b.over.toFixed(1));
          if (b.px < out.smallMin.px) out.smallMin = { px: b.px, text: p.text };
          out.smallPx.push(b.px);
          if (p.note) out.notePx.push(b.px);
          if (b.hintPx != null && b.hintPx < out.hintMin.px) out.hintMin = { px: b.hintPx, text: p.hint };
        }
      });
      out.smallPx.sort((x, y) => x - y);
      out.smallMedian = out.smallPx[out.smallPx.length >> 1];
      out.smallP10 = out.smallPx[Math.floor(out.smallPx.length * 0.1)];
      out.smallBox = [small.clientWidth, small.clientHeight];
      out.notePx.sort((x, y) => x - y);
      out.noteMedian = out.notePx.length ? out.notePx[out.notePx.length >> 1] : null;
      delete out.smallPx;
      delete out.notePx;
      sv.destroy();
      small.remove();
      return out;
    });
    check(who + '：全スキルの問題（' + fit.n + ' 問、reveal 中）がデモの台に収まる', fit.n > 300 && fit.bigOver.length === 0, fit.bigOver.slice(0, 5));
    check(who + '：ゲームの式パネル相当の小さな枠（' + fit.smallBox.join('×') + 'px）にも収まる', fit.smallOver.length === 0, fit.smallOver.slice(0, 5));
    note(who + '：数字の大きさ … デモの台で最小 ' + fit.bigMin.px.toFixed(0) + 'px（' + fit.bigMin.text + '）／小さな枠で 中央値 ' + fit.smallMedian.toFixed(0) + 'px・下位10% ' + fit.smallP10.toFixed(0) + 'px・最小 ' + fit.smallMin.px.toFixed(0) + 'px（' + fit.smallMin.text + '）');
    note(who + '：note つき ' + fit.notes + ' 問' + (fit.noteMedian ? '（小さな枠での数字の中央値 ' + fit.noteMedian.toFixed(0) + 'px）' : '') + '、hint つき ' + fit.hints + ' 問（小さな枠での hint の最小 ' + (fit.hintMin.text ? fit.hintMin.px.toFixed(0) + 'px「' + fit.hintMin.text + '」' : '-') + '）');

    // 出題エンジンの問題で1プレイ（30問）をボットのように打ち切る
    await ctx.close();
    const b = await openDemo(browser, VIEWPORTS[0], '?src=learn&player=' + who);
    b.page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') warnings.push(who + ': ' + m.text()); });
    await b.page.waitForFunction(() => window.KG && window.KG.Learn && window.KG.Learn.next);
    await startPlay(b.page);
    let guard = 0;
    for (;;) {
      const s = await state(b.page);
      if (s.scene !== 'play' || guard++ > 600) break;
      if (!s.accepting || !s.problem) { await sleep(20); continue; }
      await tap(b.page, keySel(s.problem.keys[s.typed]));
    }
    const res = await eventsOf(b.page, 'result');
    check(who + '：KG.Learn の問題で 30 問を打ち切って結果画面になる（全問ノーミス）', res.length === 1 && res[0].n === 30 && res[0].ok === 30 && res[0].miss === 0, res);
    await shot(b.page, 'learn-' + who + '-result');
    await b.ctx.close();
  }
  // デモが出す警告は「KG.Learn …」で始まる。ほかの部品（音など）の警告は、ここでは知らせるだけにする
  const learnWarn = warnings.filter((w) => /KG\.Learn/.test(w));
  check('KG.Learn の next / report / startSession / endSession が警告なしで動く', learnWarn.length === 0, learnWarn.slice(0, 5));
  const others = warnings.filter((w) => !/KG\.Learn/.test(w));
  if (others.length) note('ほかの部品の警告が ' + others.length + ' 件出た（例: ' + others[0] + '）');
}

// ------------------------------------------------------------------ B. 入力

async function checkInput(browser, vp) {
  begin('入力 ' + vp.width + '×' + vp.height);
  const { ctx, page } = await openDemo(browser, vp, '?player=yuki');
  const cdp = await ctx.newCDPSession(page);
  await startPlay(page);

  // pointerdown の「前」と「後」に窓口を置き、その間（同じイベントの処理中）に onKey と見た目の変化が済んでいるかを見る
  await page.evaluate(() => {
    const probe = (window.__probe = { cur: null, rows: [] });
    window.addEventListener('pointerdown', () => { probe.cur = { n: window.__KG.events.length, t: performance.now() }; }, true);
    window.addEventListener('pointerdown', (e) => {
      const key = e.target.closest && e.target.closest('[data-kg-key]');
      if (!key || !probe.cur) return;
      probe.rows.push({
        key: key.getAttribute('data-kg-key'),
        fired: window.__KG.events.slice(probe.cur.n).some((ev) => ev.type === 'key'),
        pressed: key.classList.contains('kg-pressed'),
        typed: window.__KG.state().typed,
        ms: performance.now() - probe.cur.t,
      });
    }, false);
  });
  const show = async (i) => {
    await page.evaluate((n) => { window.__KG.debug.show(n); }, i);
    await sleep(300);
  };

  // 7 × 8 = 56
  await show(0);
  await tap(page, keySel('5'));
  const s1 = await state(page);
  check('1文字目を打つと typed が 1 になる', s1.typed === 1 && s1.accepting, s1);
  const dom1 = await page.evaluate(() => Array.from(document.querySelectorAll('#problem .kg-ans-ch')).map((c) => c.textContent + (c.classList.contains('kg-on') ? '*' : '') + (c.classList.contains('kg-next') ? '_' : '')));
  check('答えの枠に打った数字が出て、その後ろにカーソルが付く', JSON.stringify(dom1) === JSON.stringify(['5*', '6_']), dom1);
  const caret = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector('#problem .kg-ans-ch.kg-next'), '::after');
    return { name: cs.animationName, w: parseFloat(cs.width), h: parseFloat(cs.height) };
  });
  check('カーソルは点滅している（どこまで受け付けたかが見える）', caret.name !== 'none' && caret.w > 0 && caret.h > 0, caret);
  const n0 = await eventCount(page);
  await tap(page, keySel('6'));
  const ev = await eventsOf(page, null, n0);
  check('最後のキーを打った瞬間に正解確定（Enter なし）', ev.some((e) => e.type === 'correct' && e.key === '7×8' && e.misses === 0), ev);
  const rows = await page.evaluate(() => window.__probe.rows);
  check('onKey は pointerdown と同じティックで同期的に呼ばれる', rows.length === 2 && rows.every((r) => r.fired), rows);
  check('押した瞬間（同じティック）に押下の見た目が付く', rows.every((r) => r.pressed), rows);
  check('判定も同じティックで進む（1打目で typed=1）', rows[0] && rows[0].typed === 1, rows);
  note('pointerdown から onKey・判定・表示更新までの処理時間 ' + rows.map((r) => r.ms.toFixed(2) + 'ms').join(', '));
  const tNext = Date.now();
  await page.waitForFunction(() => window.__KG.state().problem && window.__KG.state().problem.key === '6+9');
  const gap = await page.evaluate(() => {
    const evs = window.__KG.events;
    const c = evs.filter((e) => e.type === 'correct').pop();
    const p = evs.filter((e) => e.type === 'problem' && e.key === '6+9').pop();
    return p.t - c.t;
  });
  check('正解のあと自動で次の問題に進む（0.15 秒以内に次の式が出る）', gap <= 150 && Date.now() - tNext < 2000, gap);
  note('正解から次の問題の表示まで ' + gap.toFixed(0) + 'ms');

  // 分数：分母 → 分の → 分子 の順に埋まる
  await show(18);                // 1 1/2 + 2/3 = 13/6 → keys 6 / 1 3
  const fracState = () => page.evaluate(() => {
    const f = document.querySelector('#problem .kg-ans-frac .kg-frac');
    const kids = Array.from(f.children);
    const txt = (box) => Array.from(box.querySelectorAll('.kg-ans-ch')).filter((c) => getComputedStyle(c).display !== 'none')
      .map((c) => (c.classList.contains('kg-on') ? c.textContent : '_')).join('');
    const top = kids[0].getBoundingClientRect();
    const bar = kids[1].getBoundingClientRect();
    const bottom = kids[2].getBoundingClientRect();
    return {
      stacked: top.bottom <= bar.top + 0.5 && bar.bottom <= bottom.top + 0.5 && Math.abs((top.left + top.right) / 2 - (bottom.left + bottom.right) / 2) < 1,
      num: txt(kids[0]), den: txt(kids[2]),
      bar: kids[1].classList.contains('kg-on') ? 'on' : kids[1].classList.contains('kg-next') ? 'next' : 'off',
      active: kids[0].classList.contains('kg-active') ? 'num' : kids[2].classList.contains('kg-active') ? 'den' : 'none',
    };
  });
  const f0 = await fracState();
  await tap(page, keySel('6'));
  const f1 = await fracState();
  await tap(page, keySel('/'));
  const f2 = await fracState();
  await tap(page, keySel('1'));
  const f3 = await fracState();
  check('分数の答えは上下に積んだ形（分子の枠・横棒・分母の枠）', f0.stacked, f0);
  check('最初のカーソルは分母（下の枠）', f0.active === 'den' && f0.den === '_' && f0.num === '__', f0);
  check('分母を打つと下の枠に入り、次は「分の」（横棒が点滅）', f1.den === '6' && f1.bar === 'next' && f1.active === 'none', f1);
  check('「分の」で横棒が確定し、カーソルが分子（上の枠）へ', f2.bar === 'on' && f2.active === 'num' && f2.num === '__', f2);
  check('分子が打った順に入る', f3.num === '1_' && f3.den === '6', f3);
  const noteEl = await page.evaluate(() => {
    const n = document.querySelector('#problem .kg-p-note');
    const a = document.querySelector('#problem .kg-ans').getBoundingClientRect();
    const st = document.querySelector('#problem').getBoundingClientRect();
    if (!n) return null;
    const r = n.getBoundingClientRect();
    return { text: n.textContent, px: parseFloat(getComputedStyle(n).fontSize), rightOfAnswer: r.left >= a.right - 0.5, inside: r.right <= st.right + 0.5 && r.left >= st.left, visible: getComputedStyle(n).opacity === '1' && r.width > 0 };
  });
  check('problem.note（「分数で」）が式の横にいつも出ている', noteEl && noteEl.text === '分数で' && noteEl.rightOfAnswer && noteEl.inside && noteEl.visible && noteEl.px >= 14, noteEl);
  const nf = await eventCount(page);
  await tap(page, keySel('3'));
  check('分数の最後のキーで正解確定', (await eventsOf(page, 'correct', nf)).length === 1);

  // あまり：キーを増やさず、商を打ち終えたら自動であまりの枠へ
  await show(9);                 // 100 ÷ 7 = 14 あまり 2（keys 1 4 2、split 2）
  const remState = () => page.evaluate(() => {
    const a = document.querySelector('#problem .kg-ans-rem');
    const boxes = Array.from(a.querySelectorAll('.kg-ans-box'));
    const txt = (box) => Array.from(box.querySelectorAll('.kg-ans-ch')).map((c) => (c.classList.contains('kg-on') ? c.textContent : '_')).join('');
    return { boxes: boxes.map(txt), active: boxes.findIndex((b) => b.classList.contains('kg-active')), word: a.querySelector('.kg-ans-word').textContent, order: Array.from(a.children).map((c) => c.className.split(' ')[0]) };
  });
  const q0 = await remState();
  await tap(page, keySel('1'));
  const q1 = await remState();
  await tap(page, keySel('4'));
  const q2 = await remState();
  check('あまりの答えは「□ あまり □」の形（枠・あまり・枠）で、「あまり」キーは無い', q0.boxes.length === 2 && q0.word === 'あまり' && q0.order.join(' ') === 'kg-ans-box kg-ans-word kg-ans-box' && !(await centerOf(page, keySel('r'))), q0);
  check('商を打っている間は1つ目の枠、打ち終えるとカーソルが自動であまりの枠へ移る', q0.active === 0 && q1.active === 0 && q1.boxes[0] === '1_' && q2.active === 1 && q2.boxes[0] === '14' && q2.boxes[1] === '_', { q1, q2 });
  const nr = await eventCount(page);
  await tap(page, keySel('2'));
  check('あまりの最後の数字で正解確定', (await eventsOf(page, 'correct', nr)).length === 1);

  // □ の中に答えが入る
  await show(5);                 // 9 × □ = 63
  const blank = await page.evaluate(() => {
    const row = document.querySelector('#problem .kg-problem-row');
    const kids = Array.from(row.children).map((c) => (c.classList.contains('kg-ans') ? '[]' : c.textContent));
    return kids.join(' ');
  });
  check('□ は式の中の枠として出る（9 × [] = 63）', blank === '9 × [] = 63', blank);
  await tap(page, keySel('7'));
  await sleep(300);

  // 小数
  await show(13);                // 0.25 × 3 = 0.75
  for (const k of ['0', '.', '7']) await tap(page, keySel(k));
  const dec = await page.evaluate(() => ({
    on: Array.from(document.querySelectorAll('#problem .kg-ans-ch.kg-on')).map((c) => c.textContent).join(''),
    note: (document.querySelector('#problem .kg-p-note') || {}).textContent,
  }));
  check('小数の答えは「．」キーで打てる。note「小数で」も出ている', dec.on === '0.7' && dec.note === '小数で' && (await state(page)).typed === 3, dec);
  await tap(page, keySel('5'));
  await sleep(300);

  // ミス → 350ms は無視 → 2回目で答えと考え方を薄く見せる
  await show(6);                 // 1000 − 365 = 635（hint つき）
  const hintBefore = await page.evaluate(() => getComputedStyle(document.querySelector('#problem .kg-problem-hint')).opacity);
  await tap(page, keySel('6'));
  const nm = await eventCount(page);
  await tap(page, keySel('9'));
  const afterMiss = await state(page);
  const missEv = await eventsOf(page, 'miss', nm);
  const missCls = await page.evaluate(() => document.querySelector('#problem .kg-problem').classList.contains('kg-miss'));
  check('違うキーを打った瞬間にミス。入力は 0 に戻る', missEv.length === 1 && missEv[0].expected === '3' && afterMiss.typed === 0 && missCls, { missEv, afterMiss });
  await tap(page, keySel('6'));  // ミスの直後（350ms 以内）
  const during = await state(page);
  check('ミス直後の 350ms は入力を無視する（state().accepting も false）', afterMiss.accepting === false && during.typed === 0 && (await eventsOf(page, 'miss', nm)).length === 1, { afterMiss: afterMiss.accepting, during: during.typed });
  await sleep(400);
  check('350ms たつと accepting が true に戻る', (await state(page)).accepting === true);
  await tap(page, keySel('7'));
  await sleep(300);              // ヒントが出てくるまで
  const st2 = await state(page);
  const revealDom = await page.evaluate(() => {
    const h = document.querySelector('#problem .kg-problem-hint');
    const hr = h.getBoundingClientRect();
    const st = document.querySelector('#problem').getBoundingClientRect();
    const row = document.querySelector('#problem .kg-problem-row').getBoundingClientRect();
    return {
      revealed: document.querySelector('#problem .kg-problem').classList.contains('kg-revealed'),
      faint: getComputedStyle(document.querySelector('#problem .kg-ans-ch')).color,
      padHint: (document.querySelector('.kg-key.kg-hint') || { getAttribute: () => null }).getAttribute('data-kg-key'),
      hintOpacity: getComputedStyle(h).opacity,
      hintText: h.textContent,
      hintPx: parseFloat(getComputedStyle(h).fontSize),
      hintInside: hr.left >= st.left - 0.5 && hr.right <= st.right + 0.5 && hr.bottom <= st.bottom + 0.5,
      hintBelow: hr.top >= row.bottom - 0.5,
      minusBars: h.querySelectorAll('.kg-p-minus').length,
    };
  });
  check('同じ問題で2回ミスしたら答えを薄く見せる（次のキーも枠で教える）', st2.problem.revealed && revealDom.revealed && revealDom.padHint === '6' && revealDom.faint !== 'rgba(0, 0, 0, 0)', { st2: st2.problem, revealDom });
  check('reveal() で problem.hint（考え方の1行）が式の下に出る。それまでは見えない', hintBefore === '0' && revealDom.hintOpacity === '1' && revealDom.hintInside && revealDom.hintBelow && revealDom.hintPx >= 16 && revealDom.hintText === '1000 − 300 − 65' && revealDom.minusBars === 0, { hintBefore, revealDom });
  await sleep(150);
  const nc = await eventCount(page);
  for (const k of ['6', '3', '5']) await tap(page, keySel(k));
  const cEv = await eventsOf(page, 'correct', nc);
  check('薄い答えをなぞって打つと先へ進める（misses=2, revealed）', cEv.length === 1 && cEv[0].misses === 2 && cEv[0].revealed && cEv[0].quickFix === false, cEv);
  await sleep(300);

  // 一の位から打った：ミスにしない
  await show(0);                 // 7 × 8 = 56
  const missBefore = (await state(page)).stats.miss;
  let from = await eventCount(page);
  await tap(page, keySel('6'));
  const ord = { ev: (await eventsOf(page, 'order', from)).length, st: await state(page), msg: await page.evaluate(() => document.getElementById('msg').textContent) };
  check('一の位から打つと、ミスにせず「大きい位から」と教える', ord.ev === 1 && ord.st.typed === 0 && ord.st.accepting === true && ord.st.stats.miss === missBefore && /大きい/.test(ord.msg), ord);
  await tap(page, keySel('5'));
  await tap(page, keySel('6'));
  const ordC = await eventsOf(page, 'correct', from);
  check('そのまま正しく打てばノーミスの正解', ordC.length === 1 && ordC[0].misses === 0, ordC);
  await sleep(300);

  // 指すべり：ミス1回・すぐ打ち直して正解
  await show(0);
  from = await eventCount(page);
  await tap(page, keySel('5'));
  await tap(page, keySel('7'));
  await sleep(400);
  await tap(page, keySel('5'));
  await tap(page, keySel('6'));
  const qf = await eventsOf(page, 'correct', from);
  check('ミス1回・700ms 以内に打ち直して正解 → quickFix が付く', qf.length === 1 && qf[0].misses === 1 && qf[0].quickFix === true, qf);
  await sleep(300);

  // 約分わすれ：打ったとおりに見せて、ミスにしない
  await show(22);                // 1/6 + 1/3 = 1/2（keys 2 / 1）
  const missBefore2 = (await state(page)).stats.miss;
  from = await eventCount(page);
  await tap(page, keySel('6'));
  const u1 = await fracState();
  await tap(page, keySel('/'));
  const u2 = await fracState();
  await tap(page, keySel('3'));
  const u3 = await fracState();
  const uSt = await state(page);
  const uEv = await eventsOf(page, 'unreduced', from);
  check('約分前の分数（6分の3）を打っている間、打ったとおりに枠へ出る', u1.den === '6_' && u1.active === 'den' && u2.den === '6' && u2.bar === 'on' && u2.active === 'num' && u2.num === '_', { u1, u2 });
  check("打ち終えると 'unreduced'：ミスにせず、打った分数を見せて「やくぶん！」", uEv.length === 1 && uEv[0].entered === '6/3' && u3.num === '3' && u3.den === '6' && u3.active === 'none' && uSt.typed === 0 && uSt.accepting === true && uSt.stats.miss === missBefore2 &&
    /やくぶん/.test(await page.evaluate(() => document.getElementById('msg').textContent)), { uEv, u3, uSt });
  await sleep(750);
  const u4 = await fracState();
  check('少しして枠が空に戻る（正解の文字数の枠にカーソル）', u4.den === '_' && u4.num === '_' && u4.active === 'den' && u4.bar === 'off', u4);
  for (const k of ['2', '/', '1']) await tap(page, keySel(k));
  const uC = await eventsOf(page, 'correct', from);
  check('約分した形（2分の1）で正解。ミスは 0 のまま', uC.length === 1 && uC[0].misses === 0, uC);
  await sleep(300);

  // pad.hint(key)（見本の最後を解いたので結果画面になっている。プレイ画面に戻してから）
  await show(0);
  const hinted = await page.evaluate(() => {
    const pad = window.__KG.debug.pad;
    const cur = () => Array.from(document.querySelectorAll('.kg-key.kg-hint')).map((b) => b.getAttribute('data-kg-key')).join('');
    pad.hint('4');
    const a = cur();
    const ring = getComputedStyle(document.querySelector('[data-kg-key="4"]'), '::after');
    const ringOk = ring.borderTopStyle === 'solid' && ring.animationName !== 'none' && ring.pointerEvents === 'none';
    pad.hint('/');
    const b = cur();
    pad.hint('x');
    const c = cur();
    pad.hint('9');
    pad.hint(null);
    return { a, b, c, d: cur(), ringOk };
  });
  check('pad.hint(key) は1つのキーだけを光らせ、hint(null) で消える', hinted.a === '4' && hinted.b === '/' && hinted.c === '' && hinted.d === '' && hinted.ringOk, hinted);

  // ---- 高速連打：すべて取りこぼさない
  const longKeys = '314159265358979323846264338327950288419716939937510582097494'.split('');
  const longProblem = (keys) => page.evaluate((k) => {
    window.__KG.debug.custom({
      key: 'rapid', skill: 'x', text: 'rapid', symbols: [], parts: [{ t: 'n', v: '1' }, { t: 'op', v: '×' }, { t: 'n', v: '1' }],
      answer: { type: 'int', keys: k, text: k.join(''), unit: '' }, targetMs: 99999, tier: 'easy',
    });
  }, keys);
  const centers = await page.evaluate(() => {
    const o = {};
    document.querySelectorAll('.kg-pad [data-kg-key]').forEach((b) => {
      const r = b.getBoundingClientRect();
      o[b.getAttribute('data-kg-key')] = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    });
    return o;
  });

  // (1) 1本指で間をあけずに 40 連打
  await longProblem(longKeys.slice(0, 40));
  await sleep(300);
  from = await eventCount(page);
  for (const k of longKeys.slice(0, 40)) await page.touchscreen.tap(centers[k].x, centers[k].y);
  let got = (await eventsOf(page, 'key', from)).map((e) => e.key).join('');
  check('1本指の連続タップ 40 回をすべて順番どおりに受け取る', got === longKeys.slice(0, 40).join(''), got);
  check('40 けたを打ち切って正解になる', (await eventsOf(page, 'correct', from)).length === 1);
  await sleep(300);

  // (2) 2本指で交互に、前の指が離れる前に次の指が触れる（10ms 間隔）
  const N = 60;
  await longProblem(longKeys.slice(0, N));
  await sleep(300);
  from = await eventCount(page);
  const probeFrom = await page.evaluate(() => window.__probe.rows.length);
  const sends = [];
  const t0 = Date.now() + 30;
  const at = (ms, fn) => new Promise((resolve) => setTimeout(() => { sends.push(fn()); resolve(); }, Math.max(0, t0 + ms - Date.now())));
  const timers = [];
  for (let i = 0; i < N; i++) {
    const me = { x: centers[longKeys[i]].x, y: centers[longKeys[i]].y, id: i % 2 };
    const prev = i > 0 ? { x: centers[longKeys[i - 1]].x, y: centers[longKeys[i - 1]].y, id: (i - 1) % 2 } : null;
    // i 本目が触れる（前の指はまだ押したまま）→ 5ms 後に前の指を離す。
    // CDP の touchEnd は「離す指」を touchPoints に渡す（残る指ではない）
    timers.push(at(i * 10, () => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: prev ? [prev, me] : [me] })));
    if (prev) timers.push(at(i * 10 + 5, () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [prev] })));
    if (i === N - 1) timers.push(at(i * 10 + 15, () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [me] })));
  }
  await Promise.all(timers);
  await Promise.all(sends);
  await sleep(150);
  const keyEv = await eventsOf(page, 'key', from);
  got = keyEv.map((e) => e.key).join('');
  check('2本指の交互連打（10ms 間隔・指が重なる）' + N + ' 回を取りこぼさない', got === longKeys.slice(0, N).join(''), { got, want: longKeys.slice(0, N).join('') });
  check('2本指の連打でも全部が判定され、正解まで進む', keyEv.every((e) => e.accepted) && (await eventsOf(page, 'correct', from)).length === 1);
  const span = keyEv.length > 1 ? keyEv[keyEv.length - 1].t - keyEv[0].t : 0;
  note(N + ' 打がページに届いた時間の幅 ' + span.toFixed(0) + 'ms（1打あたり ' + (span / (N - 1)).toFixed(1) + 'ms）');
  const rapidRows = (await page.evaluate(() => window.__probe.rows)).slice(probeFrom);
  check('連打中もすべて同じティックで処理される', rapidRows.length === N && rapidRows.every((r) => r.fired && r.pressed), rapidRows.filter((r) => !r.fired || !r.pressed).slice(0, 3));
  await sleep(250);
  check('指を全部離したら、押した見た目は残らない', (await page.evaluate(() => document.querySelectorAll('.kg-pressed').length)) === 0);

  // ---- 押した見た目：押している間は付き、キャンセルでも残らない
  await page.evaluate(() => { window.__KG.debug.show(0); });
  await sleep(300);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: centers['1'].x, y: centers['1'].y, id: 7 }] });
  await sleep(200);
  const held = await page.evaluate(() => Array.from(document.querySelectorAll('.kg-key.kg-pressed')).map((b) => b.getAttribute('data-kg-key')));
  check('押している間は押下の見た目が続く', JSON.stringify(held) === '["1"]', held);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await sleep(200);
  check('pointercancel でも押下の見た目が残らない', (await page.evaluate(() => document.querySelectorAll('.kg-pressed').length)) === 0);

  // ---- キーの境目（見た目の溝）を押しても、必ずどちらかのキーになる
  await longProblem(['9', '9', '9', '9', '9', '9', '9', '9']);   // 何を打ってもミスになる問題（key イベントだけを見る）
  await sleep(300);
  const r1 = await centerOf(page, keySel('1'));
  const r2 = await centerOf(page, keySel('2'));
  const r4 = await centerOf(page, keySel('4'));
  const r5 = await centerOf(page, keySel('5'));
  from = await eventCount(page);
  // 境目から 2px（溝の中）。ちょうど 1px 以内は、端数の座標をブラウザがどちらに丸めるかで変わるので使わない
  await page.touchscreen.tap(r1.right - 2, r1.y);          // 1 と 2 の境目の 1 寄り（面と面のあいだの溝）
  await page.touchscreen.tap(r2.left + 2, r2.y);           // 同じ境目の 2 寄り
  await page.touchscreen.tap(r1.x, r1.bottom - 2);         // 1 と 4 の境目の 1 寄り
  await page.touchscreen.tap(r4.x, r4.top + 2);            // 同じ境目の 4 寄り
  await page.touchscreen.tap(r5.left + 2, r5.top + 2);     // 4つのキーの角が集まる所の 5 寄り
  got = (await eventsOf(page, 'key', from)).map((e) => e.key).join('');
  check('キーの境目（溝）を押しても必ず近いほうのキーになる（1 2 1 4 5）', got === '12145', got);
  // テンキーのすぐ外側（14px まで）も近いキーとして拾う。それより遠くは無反応
  const padBox = await centerOf(page, '.kg-pad');
  const r3 = await centerOf(page, keySel('3'));
  const spare = { left: r1.left - padBox.left, right: padBox.right - r3.right, top: r1.top - padBox.top };
  from = await eventCount(page);
  let expectEdge = '';
  if (spare.left >= 12) { await page.touchscreen.tap(r1.left - 8, r1.y); expectEdge += '1'; }
  if (spare.right >= 12) { await page.touchscreen.tap(r3.right + 8, r3.y); expectEdge += '3'; }
  if (spare.top >= 12) { await page.touchscreen.tap(r2.x, r2.top - 8); expectEdge += '2'; }
  if (spare.left >= 40) await page.touchscreen.tap(r1.left - 32, r1.y);
  if (spare.right >= 40) await page.touchscreen.tap(r3.right + 32, r3.y);
  got = (await eventsOf(page, 'key', from)).map((e) => e.key).join('');
  check('テンキーのすぐ外側（8px）の空振りは近いキーとして拾い、遠く（32px）は無反応', got === expectEdge, { got, expectEdge, spare });
  if (!expectEdge) note('この画面ではテンキーの外側に余白が無く、外側の空振りは試せなかった');
  await sleep(400);

  // ---- setEnabled(false)
  await page.evaluate(() => { window.__KG.debug.show(0); window.__KG.debug.pad.setEnabled(false); });
  await sleep(300);
  from = await eventCount(page);
  await tap(page, keySel('5'));
  const disabledPressed = await page.evaluate(() => document.querySelectorAll('.kg-pressed').length);
  check('setEnabled(false) の間は onKey が呼ばれず、見た目も沈まない', (await eventsOf(page, 'key', from)).length === 0 && disabledPressed === 0);
  await page.evaluate(() => window.__KG.debug.pad.setEnabled(true));
  await tap(page, keySel('5'));
  check('setEnabled(true) で戻る', (await state(page)).typed === 1);

  // ---- flash
  const flashed = await page.evaluate(() => {
    const pad = window.__KG.debug.pad;
    pad.flash('7', 'ok');
    const fx = document.querySelector('[data-kg-key="7"] .kg-key-fx');
    const a = { bg: fx.style.background, anim: fx.getAnimations ? fx.getAnimations().length : -1 };
    pad.flash('7', 'ng');
    return { ok: a, ng: fx.style.background };
  });
  check("flash(key,'ok'|'ng') でキーの色が一瞬変わる", /--kg-ok/.test(flashed.ok.bg) && /--kg-ng/.test(flashed.ng) && flashed.ok.anim !== 0, flashed);

  // ---- onTap
  await sleep(450);
  from = await eventCount(page);
  await tap(page, actSel('layout'));
  await sleep(600);              // あとから来る click を待つ
  check('onTap: 1回のタップでハンドラは1回だけ（あとから来る click は無視）', (await eventsOf(page, 'layout', from)).length === 1, await eventsOf(page, 'layout', from));
  const lay = await centerOf(page, actSel('layout'));
  from = await eventCount(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: lay.x, y: lay.y, id: 3 }] });
  await sleep(60);
  const downFired = (await eventsOf(page, 'layout', from)).length;
  const downPressed = await page.evaluate(() => document.querySelector('[data-kg-act="layout"]').classList.contains('kg-pressed'));
  await sleep(900);              // 長押し
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(600);
  check('onTap: 指が触れた瞬間（離す前）に発火し、kg-pressed が付く', downFired === 1 && downPressed);
  check('onTap: 長押しして離しても2回目は起きない。kg-pressed も外れる', (await eventsOf(page, 'layout', from)).length === 1 &&
    !(await page.evaluate(() => document.querySelector('[data-kg-act="layout"]').classList.contains('kg-pressed'))));
  await sleep(300);              // 直前のタッチから 0.7 秒以内の click はタップの続きとして捨てられる
  from = await eventCount(page);
  await page.evaluate(() => document.querySelector('[data-kg-act="layout"]').click());
  check('onTap: pointer を伴わない click（キーボード・VoiceOver・el.click()）でも動く', (await eventsOf(page, 'layout', from)).length === 1);
  from = await eventCount(page);
  await page.evaluate(() => KG.Platform.tapGuard(300));
  await tap(page, actSel('layout'));
  const guarded = (await eventsOf(page, 'layout', from)).length;
  await sleep(350);
  await tap(page, actSel('layout'));
  check('tapGuard(ms) の間は onTap が反応しない', guarded === 0 && (await eventsOf(page, 'layout', from)).length === 1);

  // ---- ゴーストクリック：pointerdown で消えたボタンの下にあるリンクが押されない
  await sleep(700);
  const ghost = await page.evaluate(() => {
    const btn = document.querySelector('[data-kg-act="skip"]');
    const r = btn.getBoundingClientRect();
    const a = document.createElement('a');
    a.href = '#ghost';
    a.id = 'ghost';
    a.style.cssText = 'position:fixed;z-index:1;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;';
    btn.style.zIndex = '5';                       // ボタンが上、リンクはその真下
    btn.parentNode.appendChild(a);
    window.__ghost = { seen: 0, reached: 0 };
    window.addEventListener('click', (e) => { if (e.target === a) window.__ghost.seen++; }, true);   // KG.Platform より先に見る
    a.addEventListener('click', () => { window.__ghost.reached++; });
    KG.Platform.onTap(btn, () => { btn.style.visibility = 'hidden'; }, { sound: false });
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === btn };
  });
  check('（準備）リンクはボタンの真下に隠れている', ghost.top);
  await page.touchscreen.tap(ghost.x, ghost.y);
  await sleep(500);
  const g = await page.evaluate(() => ({ seen: window.__ghost.seen, reached: window.__ghost.reached, hash: location.hash }));
  const hiddenBtn = await page.evaluate(() => document.querySelector('[data-kg-act="skip"]').style.visibility === 'hidden');
  check('pointerdown で画面を切り替えた直後のゴーストクリックを捨てる', hiddenBtn && g.reached === 0 && g.hash === '', g);
  note(g.seen ? 'この環境ではゴーストクリックが実際に発生し、捨てられた' : 'この環境（Chromium）ではゴーストクリック自体が発生しなかった（iOS での効果は未確認）');
  await ctx.close();
}

// ------------------------------------------------------------------ C. on:'up'（指を離したときに発火）

async function checkTapUp(browser) {
  begin("onTap { on: 'up' }（スタートボタン）");
  const { ctx, page } = await openDemo(browser, VIEWPORTS[0], '?player=aoi');
  const cdp = await ctx.newCDPSession(page);
  const b = await centerOf(page, actSel('start'));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x, y: b.y, id: 1 }] });
  await sleep(120);
  const mid = await page.evaluate(() => ({ scene: window.__KG.state().scene, pressed: document.querySelector('[data-kg-act="start"]').classList.contains('kg-pressed') }));
  check('触れただけでは発火しない（押した見た目は付く）', mid.scene === 'title' && mid.pressed, mid);
  // 指をボタンの外へずらして離す → キャンセル
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x, y: b.y - 220, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(150);
  check('指をボタンの外へずらして離すと発火しない', (await state(page)).scene === 'title');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x, y: b.y, id: 2 }] });
  await sleep(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(150);
  const st = await state(page);
  check('指を離した瞬間に発火してゲームが始まる', st.scene === 'play' && st.problem && st.player === 'aoi', st);
  check('window.__KG.state() の形（ARCHITECTURE 7）', st.problem && Array.isArray(st.problem.keys) && typeof st.problem.shownAt === 'number' &&
    typeof st.problem.text === 'string' && typeof st.problem.review === 'boolean' && typeof st.problem.timed === 'boolean' && typeof st.problem.tier === 'string' &&
    st.typed === 0 && st.accepting === true && typeof st.stats.n === 'number', st);
  const kg = await page.evaluate(() => ({ game: window.__KG.game, ev: Array.isArray(window.__KG.events), perf: window.__KG.perf, types: Array.from(new Set(window.__KG.events.map((e) => e.type))) }));
  check('window.__KG の game / events / perf', kg.game === 'pad-demo' && kg.ev && kg.perf.fps > 0 && kg.perf.frameMs > 0 && kg.types.indexOf('scene') >= 0 && kg.types.indexOf('problem') >= 0, kg);

  // 最後まで遊んで結果画面 → もう1回
  await sleep(400);
  let guard = 0;
  for (;;) {
    const s = await state(page);
    if (s.scene !== 'play' || guard++ > 400) break;
    if (!s.accepting || !s.problem) { await sleep(30); continue; }
    await tap(page, keySel(s.problem.keys[s.typed]));
  }
  await sleep(200);
  const end = await state(page);
  const resultEv = await eventsOf(page, 'result');
  check('小2の全 13 見本をボットのように打ち切ると結果画面になる', end.scene === 'result' && resultEv.length === 1 && resultEv[0].n === 13 && resultEv[0].ok === 13 && resultEv[0].miss === 0, { end, resultEv });
  await shot(page, '1024×768-result');
  await sleep(400);
  await tap(page, actSel('again'));
  await sleep(200);
  check('「もう1回」で最初から', (await state(page)).scene === 'play' && (await state(page)).stats.n === 0);

  // 小2のテンキー：下段はどこを押しても「0」
  const z = await centerOf(page, keySel('0'));
  const one = await centerOf(page, keySel('1'));
  const three = await centerOf(page, keySel('3'));
  const from = await eventCount(page);
  await page.touchscreen.tap(one.x, z.y);
  await page.touchscreen.tap(three.x, z.y);
  await page.touchscreen.tap(z.x, z.y);
  const zeros = (await eventsOf(page, 'key', from)).map((e) => e.key).join('');
  check('小2のテンキーは下段の左・右・中央のどこを押しても「0」', zeros === '000', zeros);
  await ctx.close();
}

// ------------------------------------------------------------------ D. 拡大・スクロール・長押し

async function checkZoomScroll(browser) {
  begin('拡大・スクロール・長押し（1024×768）');
  const vp = VIEWPORTS[0];
  const { ctx, page } = await openDemo(browser, vp, '?player=aoi');
  const cdp = await ctx.newCDPSession(page);
  await startPlay(page);

  const meta = await page.evaluate(() => document.querySelector('meta[name="viewport"]').getAttribute('content'));
  check('viewport が契約どおり', meta === 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover', meta);
  const css = await page.evaluate(() => {
    const pick = (el) => { const c = getComputedStyle(el); return { ta: c.touchAction, us: c.userSelect || c.webkitUserSelect, pos: c.position, of: c.overflow, ob: c.overscrollBehaviorY, callout: c.webkitTouchCallout, hl: c.webkitTapHighlightColor }; };
    return { html: pick(document.documentElement), body: pick(document.body), key: pick(document.querySelector('[data-kg-key="5"]')), stage: pick(document.querySelector('#problem')), scroll: pick(document.querySelector('.kg-scroll')) };
  });
  check('html と body は position:fixed・overflow:hidden・overscroll-behavior:none', ['html', 'body'].every((k) => css[k].pos === 'fixed' && css[k].of === 'hidden' && css[k].ob === 'none'), css);
  check('全体が touch-action:none・user-select:none（.kg-scroll だけ pan-y）', css.body.ta === 'none' && css.key.ta === 'none' && css.stage.ta === 'none' && css.body.us === 'none' && css.key.us === 'none' && css.scroll.ta === 'pan-y', css);

  const places = [await centerOf(page, '#problem'), await centerOf(page, keySel('5')), await centerOf(page, '.demo-hud'), { x: 20, y: vp.height - 12 }];
  for (const p of places) {
    await page.touchscreen.tap(p.x, p.y);
    await page.touchscreen.tap(p.x, p.y);
  }
  await sleep(400);
  let sc = await pageScroll(page);
  check('ダブルタップしても拡大しない（visualViewport.scale = 1）', Math.abs(sc.scale - 1) < 0.001, sc);
  check('ダブルタップしてもスクロールしない（scrollY = 0）', calm(sc), sc);

  await pinch(cdp, 420, 380);
  await pinch(cdp, places[1].x, places[1].y);
  sc = await pageScroll(page);
  check('ピンチ（2本指を広げる）しても拡大しない', Math.abs(sc.scale - 1) < 0.001, sc);

  // 指でなぞる：問題の上・テンキーの上・画面の端から、上下左右に
  const drags = [[500, 600, 500, 200], [500, 200, 500, 650], [places[1].x, places[1].y + 150, places[1].x, places[1].y - 250], [300, 400, 800, 400], [6, 400, 400, 400], [500, 760, 500, 300]];
  let worst = await pageScroll(page);
  for (const [x0, y0, x1, y1] of drags) {
    const mid = await drag(cdp, x0, y0, x1, y1, () => pageScroll(page));
    if (!calm(mid)) worst = mid;
  }
  await sleep(300);
  sc = await pageScroll(page);
  check('指でなぞっても画面がスクロール・跳ね返りしない（なぞっている最中も）', calm(sc) && calm(worst), { sc, worst });
  check('body にはみ出しが無い', sc.overflowX <= 0 && sc.overflowY <= 0, sc);

  const prevented = await page.evaluate(() => {
    const fire = (type, target) => { const e = new Event(type, { bubbles: true, cancelable: true }); target.dispatchEvent(e); return e.defaultPrevented; };
    const key = document.querySelector('[data-kg-key="5"]');
    const stage = document.querySelector('#problem');
    const input = document.createElement('input');
    document.body.appendChild(input);
    const out = {
      contextmenuKey: fire('contextmenu', key), contextmenuStage: fire('contextmenu', stage), selectstart: fire('selectstart', stage),
      dblclick: fire('dblclick', stage), gesturestart: fire('gesturestart', stage), dragstart: fire('dragstart', stage),
      inputContext: fire('contextmenu', input), inputSelect: fire('selectstart', input),
    };
    input.remove();
    return out;
  });
  check('長押しのメニュー・選択・ドラッグ・ダブルクリック・ピンチ（gesturestart）を止める', prevented.contextmenuKey && prevented.contextmenuStage && prevented.selectstart && prevented.dblclick && prevented.gesturestart && prevented.dragstart, prevented);
  check('文字入力欄ではメニューと選択を止めない', !prevented.inputContext && !prevented.inputSelect, prevented);
  check('拡大・スクロールを試したあとも入力はふつうに動く', await (async () => {
    await page.evaluate(() => { window.__KG.debug.show(0); });
    await sleep(300);
    await tap(page, keySel('5'));
    return (await state(page)).typed === 1;
  })());
  await ctx.close();

  // .kg-scroll の中だけはスクロールできる
  const g = await openDemo(browser, vp, '?gallery=1');
  await g.page.waitForFunction(() => window.__KG.state().scene === 'gallery');
  await frames(g.page, 3);
  await shot(g.page, 'gallery-1');
  const gcdp = await g.ctx.newCDPSession(g.page);
  const top = () => g.page.evaluate(() => { const el = document.querySelector('#gallery'); return { top: el.scrollTop, max: el.scrollHeight - el.clientHeight }; });
  const before = await top();
  // いちばん上でさらに下へ引っ張る（跳ね返りが起きる操作）
  const pull = await drag(gcdp, 500, 300, 500, 650, () => pageScroll(g.page));
  const afterPull = await top();
  await drag(gcdp, 500, 620, 500, 200);
  await sleep(300);
  const after = await top();
  const gs = await pageScroll(g.page);
  check('.kg-scroll の中は縦にスクロールできる（ページ全体は動かない）', before.max > 0 && after.top > before.top + 50 && calm(gs), { before, after, gs });
  check('.kg-scroll をいちばん上からさらに引っ張ってもページは動かない', afterPull.top === 0 && calm(pull), { afterPull, pull });
  await shot(g.page, 'gallery-2');
  // 全見本の式がカードに収まっているか
  const gfit = await g.page.evaluate(() => Array.from(document.querySelectorAll('.demo-card')).map((card, i) => {
    const c = card.firstElementChild.getBoundingClientRect();
    const r = card.querySelector('.kg-problem-row').getBoundingClientRect();
    return { i, over: Math.max(c.left - r.left, r.right - c.right, c.top - r.top, r.bottom - c.bottom) };
  }).filter((x) => x.over > 0.5));
  check('小さいコンテナ（幅も高さも決まったカード）でも全見本が収まる', gfit.length === 0, gfit);
  await g.ctx.close();

  // 対照：対策をしていないページでは、同じ操作でスクロール・拡大が起きる（＝この検査で検出できている）
  const c = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const cp = await c.newPage();
  const plain = (meta) => '<meta name="viewport" content="' + meta + '"><body style="margin:0"><div style="height:3000px;background:linear-gradient(#f00,#00f);font-size:20px">x</div></body>';
  await cp.setContent(plain('width=device-width,initial-scale=1'));
  const ccdp = await c.newCDPSession(cp);
  await drag(ccdp, 500, 600, 500, 200);
  await sleep(200);
  const cScroll = await cp.evaluate(() => window.scrollY);
  await pinch(ccdp, 420, 380);
  const cScale = await cp.evaluate(() => window.visualViewport.scale);
  check('対照ページ（対策なし）では同じなぞり方でスクロールが起きる（検査が効いている）', cScroll > 50, cScroll);
  check('対照ページ（対策なし）では同じピンチで拡大が起きる（検査が効いている）', cScale > 1.5, cScale);
  await cp.setContent(plain('width=980'));
  await sleep(100);
  const s0 = await cp.evaluate(() => window.visualViewport.scale);
  await cp.touchscreen.tap(400, 300);
  await cp.touchscreen.tap(400, 300);
  await sleep(600);
  const s1 = await cp.evaluate(() => window.visualViewport.scale);
  note(Math.abs(s1 - s0) > 0.01
    ? '対照ページではダブルタップで拡大が起きた（scale ' + s0.toFixed(2) + ' → ' + s1.toFixed(2) + '）'
    : 'ダブルタップ拡大はこの Chromium では対照ページでも起きない。ダブルタップについては「起きないこと」しか見られていない（iPad 実機での確認が必要）');
  await c.close();
}

// 指1本でなぞる。なぞっている最中に probe() を1回呼び、その結果を返す
async function drag(cdp, x0, y0, x1, y1, probe) {
  const steps = 16;
  let mid;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / steps, y: y0 + (y1 - y0) * i / steps, id: 1 }] });
    await sleep(8);
    if (probe && i === steps - 2) mid = await probe();
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return mid;
}

// 指2本を左右に広げる
async function pinch(cdp, x, y) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 30, y, id: 1 }, { x: x + 30, y, id: 2 }] });
  for (let d = 0; d <= 200; d += 10) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 30 - d, y, id: 1 }, { x: x + 30 + d, y, id: 2 }] });
    await sleep(8);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(300);
}

// ------------------------------------------------------------------ E. 縦向き・一時停止・ループ

async function checkPortrait(browser) {
  begin('縦向き・一時停止・ループ');
  const { ctx, page } = await openDemo(browser, VIEWPORTS[0], '?player=aoi');
  await startPlay(page);
  await page.evaluate(() => { window.__KG.debug.show(0); });
  await sleep(300);
  const shownAt0 = (await state(page)).problem.shownAt;
  let from = await eventCount(page);

  await page.setViewportSize({ width: 768, height: 1024 });
  await sleep(500);
  const ov = await page.evaluate(() => {
    const el = document.querySelector('.kg-rotate');
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(384, 800);
    return {
      display: getComputedStyle(el).display, covers: r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight,
      text: el.textContent.trim(), onTop: el.contains(top), cls: document.documentElement.classList.contains('kg-portrait'),
      paused: KG.Platform.paused, vh: getComputedStyle(document.documentElement).getPropertyValue('--kg-vh').trim(),
    };
  });
  check('縦向きにすると「よこむきに してね」のオーバーレイが画面全体をおおう', ov.display === 'flex' && ov.covers && ov.onTop && ov.cls && /よこむき/.test(ov.text), ov);
  const pauseEv = await eventsOf(page, 'pause', from);
  check('onPause が呼ばれる（reason = portrait）。KG.Platform.paused = true', ov.paused && pauseEv.length === 1 && pauseEv[0].reason === 'portrait', pauseEv);
  check('縦向きでも --kg-vh は実際の高さに更新される', ov.vh === '1024px', ov.vh);
  check('一時停止中は入力を受け付けない状態になる（accepting = false）', (await state(page)).accepting === false);
  const fr1 = await page.evaluate(() => window.__KG.debug.frames);
  await shot(page, 'portrait-overlay');
  await sleep(600);
  const fr2 = await page.evaluate(() => window.__KG.debug.frames);
  check('一時停止中は loop のコールバックが呼ばれない', fr2 === fr1, { fr1, fr2 });
  await page.touchscreen.tap(384, 900);
  check('オーバーレイの下のテンキーは押せない', (await eventsOf(page, 'key', from)).length === 0);

  await page.evaluate(() => { window.__KG.debug.dts.length = 0; });
  await page.setViewportSize({ width: 1024, height: 768 });
  await sleep(500);
  const back = await page.evaluate(() => ({
    display: getComputedStyle(document.querySelector('.kg-rotate')).display, paused: KG.Platform.paused,
    frames: window.__KG.debug.frames, dts: window.__KG.debug.dts.slice(0, 5), maxDt: Math.max.apply(null, window.__KG.debug.dts),
  }));
  const resumeEv = await eventsOf(page, 'resume', from);
  check('横向きに戻すとオーバーレイが消えて onResume が呼ばれる', back.display === 'none' && !back.paused && resumeEv.length === 1 && resumeEv[0].reason === 'portrait', { back, resumeEv });
  check('再開後に loop が動き出す', back.frames > fr2, back.frames - fr2);
  check('一時停止からの復帰で dt が飛ばない（最初の dt ≒ 1/60、全部 0.05 秒以下）', back.dts.length > 0 && Math.abs(back.dts[0] - 1 / 60) < 0.001 && back.maxDt <= 0.05, back);
  const shownAt1 = (await state(page)).problem.shownAt;
  check('止まっていた時間は考えた時間に入らない（デモ側で shownAt を進めている）', shownAt1 - shownAt0 > 900, shownAt1 - shownAt0);
  check('戻したあともテンキーの配置は正しく、入力できる', keyProblems(await keyRects(page), VIEWPORTS[0]).length === 0 && await (async () => {
    await tap(page, keySel('5'));
    return (await state(page)).typed === 1;
  })());

  // dt の上限：メインスレッドを 300ms 止めても dt は 0.05 まで
  await page.evaluate(() => new Promise((resolve) => {
    window.__KG.debug.dts.length = 0;
    requestAnimationFrame(() => {
      const end = performance.now() + 300;
      while (performance.now() < end) { /* わざと固まる */ }
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
  }));
  const capped = await page.evaluate(() => Math.max.apply(null, window.__KG.debug.dts));
  check('処理が 300ms 固まっても dt は 0.05 秒で頭打ち', capped === 0.05, capped);

  // pause(reason)/resume(reason)：理由が全部なくなるまで再開しない
  from = await eventCount(page);
  const manual = await page.evaluate(async () => {
    const P = KG.Platform;
    const log = [];
    const off1 = P.onPause((r) => log.push('pause:' + r));
    const off2 = P.onResume((r) => log.push('resume:' + r));
    P.pause('menu');
    P.pause('other');
    const a = P.paused;
    P.resume('menu');
    const b = P.paused;
    P.resume('other');
    const c = P.paused;
    off1();
    off2();
    P.pause('x');
    P.resume('x');
    return { log, a, b, c };
  });
  check('pause/resume は理由ごと。全部なくなったときだけ再開。解除関数で購読をやめられる', JSON.stringify(manual.log) === '["pause:menu","resume:other"]' && manual.a && manual.b && !manual.c, manual);

  // 非表示（別のアプリへ・画面オフ）：一時停止して保存をフラッシュ
  const hidden = await page.evaluate(async () => {
    const out = { flushes: 0 };
    const orig = KG.Store.flush;
    KG.Store.flush = function () { out.flushes++; return orig.apply(this, arguments); };
    const set = (v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
    const n0 = window.__KG.events.length;
    set('hidden');
    out.pausedHidden = KG.Platform.paused;
    out.flushOnHidden = out.flushes;
    set('visible');
    out.pausedVisible = KG.Platform.paused;
    out.ev = window.__KG.events.slice(n0).map((e) => e.type + ':' + e.reason);
    // 保存待ちのデータが pagehide で書かれる
    const p = KG.Store.load('guest');
    KG.Store.game(p, 'check', { mark: 0 }).mark = 4242;
    KG.Store.saveSoon(p);
    out.before = (localStorage.getItem('kg1:p:guest') || '').indexOf('4242') >= 0;
    window.dispatchEvent(new Event('pagehide'));
    out.after = (localStorage.getItem('kg1:p:guest') || '').indexOf('4242') >= 0;
    out.pausedAfterHide = KG.Platform.paused;
    window.dispatchEvent(new Event('pageshow'));
    out.pausedAfterShow = KG.Platform.paused;
    KG.Store.flush = orig;
    localStorage.removeItem('kg1:p:guest');
    localStorage.removeItem('kg1:p:guest:bak');
    return out;
  });
  check('画面が非表示になると一時停止（reason = hidden）し、戻ると再開する', hidden.pausedHidden && !hidden.pausedVisible && JSON.stringify(hidden.ev) === '["pause:hidden","resume:hidden"]', hidden);
  check('非表示になった瞬間に保存をフラッシュする', hidden.flushOnHidden >= 1, hidden);
  check('saveSoon 待ちのデータが pagehide で即書かれる。pageshow で再開', !hidden.before && hidden.after && hidden.pausedAfterHide && !hidden.pausedAfterShow, hidden);
  await ctx.close();

  // 最初から縦向きで開いた場合
  const p2 = await openDemo(browser, { width: 768, height: 1024 }, '?player=aoi');
  const first = await p2.page.evaluate(() => ({ display: getComputedStyle(document.querySelector('.kg-rotate')).display, paused: KG.Platform.paused }));
  check('最初から縦向きで開いてもオーバーレイが出て止まっている', first.display === 'flex' && first.paused, first);
  await p2.page.setViewportSize({ width: 1180, height: 820 });
  await sleep(400);
  const then = await p2.page.evaluate(() => ({ display: getComputedStyle(document.querySelector('.kg-rotate')).display, paused: KG.Platform.paused }));
  check('そこから横向きにすると遊べる状態になる', then.display === 'none' && !then.paused && keyProblems(await (async () => { await startPlay(p2.page); return keyRects(p2.page); })(), { width: 1180, height: 820 }).length === 0, then);
  await p2.ctx.close();
}

// ------------------------------------------------------------------ F. Canvas・フォント・プレイヤー・ページ移動

async function checkPlatformMisc(browser) {
  begin('Canvas・フォント・プレイヤー・ページ移動');
  const vp = VIEWPORTS[0];
  const { ctx, page } = await openDemo(browser, vp, '?player=aoi');

  const fonts = await page.evaluate(async () => {
    const ok = await KG.Platform.loadFonts(['KG Round', 'KG Impact', 'KG Pop'], 3000);
    const loaded = Array.from(document.fonts).filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')).sort();
    const none = await KG.Platform.loadFonts(['そんなフォントはない'], 200);
    return { ok, loaded, none, round: document.fonts.check('32px "KG Round"', 'あ1'), impact: document.fonts.check('32px "KG Impact"', 'あ1'), pop: document.fonts.check('32px "KG Pop"', 'あ1') };
  });
  check("フォント3つ（'KG Round' 'KG Impact' 'KG Pop'）が core.css からの相対パスで読み込める", fonts.ok && fonts.round && fonts.impact && fonts.pop && fonts.loaded.length === 3, fonts);
  check('loadFonts は存在しないフォントでも止まらず先へ進む', fonts.none === true || fonts.none === false, fonts.none);
  const used = await page.evaluate(() => {
    // 実際にその字形で描かれているか：フォールバックのフォントと幅が変わるはず
    const span = document.createElement('span');
    span.style.cssText = 'position:fixed;left:0;top:0;font-size:100px;white-space:nowrap;visibility:hidden';
    span.textContent = '0123456789';
    document.body.appendChild(span);
    const w = {};
    for (const f of ['KG Round', 'KG Impact', 'KG Pop', 'monospace']) { span.style.fontFamily = '"' + f + '", monospace'; w[f] = span.getBoundingClientRect().width; }
    span.remove();
    return w;
  });
  check('数字がフォールバックではなく同梱フォントで描かれている（KG Round の数字は等幅 0.65em）', Math.abs(used['KG Round'] - 650) < 2 && used['KG Impact'] !== used.monospace && used['KG Pop'] !== used.monospace, used);

  const canvas = await page.evaluate(() => {
    const c = document.querySelector('#bg');
    const r = c.getBoundingClientRect();
    return { w: c.width, h: c.height, cssW: r.width, cssH: r.height, dpr: devicePixelRatio };
  });
  check('fitCanvas: 親いっぱいに広がり、内部解像度は DPR 2 ぶん', canvas.cssW === vp.width && canvas.cssH === vp.height && canvas.w === vp.width * 2 && canvas.h === vp.height * 2, canvas);

  // 解像度の自動調整：本物のループを止めたうえで、フレーム時間を直接与えて確かめる
  const quality = await page.evaluate(() => {
    const P = KG.Platform;
    P.pause('quality-test');                      // 実際のフレームの報告を止める
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:300px;visibility:hidden';
    const c = document.createElement('canvas');
    box.appendChild(c);
    document.body.appendChild(box);
    const calls = [];
    const info = P.fitCanvas(c, { maxDpr: 2, onResize: (w, h, dpr) => calls.push([w, h, dpr]) });
    const fixed = document.createElement('canvas');
    box.appendChild(fixed);
    const infoFixed = P.fitCanvas(fixed, { maxDpr: 2, auto: false });
    const feed = (ms, seconds) => { for (let t = 0; t < seconds * 1000; t += ms) P.reportFrame(ms); };
    const out = { start: [info.w, info.h, info.dpr, c.width, c.height], first: calls[0] };
    feed(16.7, 3);
    out.smooth = info.dpr;                        // 速いうちは変えない
    feed(33.4, 2.2);
    out.afterSlow = info.dpr;                     // 遅いのが続いたら一気に下げる
    out.pixels = [c.width, c.height];
    out.fixedDpr = infoFixed.dpr;                 // auto:false は下げない
    feed(16.7, 3);
    out.heldAfterGain = info.dpr;                 // 効果があったので下げたまま
    const climb = () => { const d = info.dpr; for (let i = 0; i < 40 && info.dpr === d; i++) feed(16.7, 1); return info.dpr; };
    out.climb1 = climb();                         // 速いのが続けば1段ずつ戻す
    out.climb2 = climb();
    feed(33.4, 3);
    out.backOff = info.dpr;                       // 戻してすぐ遅くなった → 1段下げて、そこより上には戻さない
    feed(16.7, 40);
    out.noMoreClimb = info.dpr;
    out.scale = P.perf.scale;
    out.lastCall = calls[calls.length - 1];
    info.destroy();
    infoFixed.destroy();
    box.remove();
    P.resume('quality-test');
    return out;
  });
  check('fitCanvas: {w,h,dpr} を返し、onResize(w,h,dpr) を呼ぶ', JSON.stringify(quality.start) === '[400,300,2,800,600]' && JSON.stringify(quality.first) === '[400,300,2]', quality);
  check('解像度の自動調整: 速いうちは変えず、遅いのが続くと DPR を下げる（下限 1）', quality.smooth === 2 && quality.afterSlow === 1 && quality.pixels[0] === 400, quality);
  check('解像度の自動調整: 下げて速くなったら保ち、速いのが続けば1段ずつ戻す', quality.heldAfterGain === 1 && quality.climb1 > 1 && quality.climb2 > quality.climb1, quality);
  check('解像度の自動調整: 戻してすぐ遅くなったら1段下げ、そこより上には戻さない', quality.backOff === quality.climb1 && quality.noMoreClimb === quality.backOff, quality);
  check('auto:false のキャンバスは解像度を変えない', quality.fixedDpr === 2, quality.fixedDpr);
  await ctx.close();

  // 下げても速くならない場合（低電力モードの 30fps 制限など）は元に戻して調整をやめる
  const t = await openDemo(browser, vp, '?player=aoi');
  const throttled = await t.page.evaluate(() => {
    const P = KG.Platform;
    P.pause('quality-test');
    const c = document.querySelector('#bg');
    const feed = (ms, seconds) => { for (let x = 0; x < seconds * 1000; x += ms) P.reportFrame(ms); };
    const out = { start: c.width };
    feed(33.4, 2.2);
    out.probe = c.width;
    feed(33.4, 3);
    out.reverted = c.width;
    feed(33.4, 20);
    out.locked = c.width;
    P.resume('quality-test');
    return out;
  });
  check('解像度を下げても速くならないとき（低電力モード等）は元に戻して調整をやめる', throttled.start === 2048 && throttled.probe === 1024 && throttled.reverted === 2048 && throttled.locked === 2048, throttled);

  // go(): 保存をフラッシュしてから移動（履歴は積まない）
  const nav = await t.page.evaluate(() => {
    const out = { flushed: 0, len: history.length };
    const orig = KG.Store.flush;
    KG.Store.flush = function () { out.flushed++; return orig.apply(this, arguments); };
    KG.Platform.go('pad-demo.html?player=yuki&i=3');
    KG.Platform.go('pad-demo.html?player=aoi');   // 二重に呼んでも最初の1回だけ
    return out;
  });
  await t.page.waitForURL(/player=yuki&i=3/);
  await t.page.waitForFunction(() => window.__KG);
  const len2 = await t.page.evaluate(() => history.length);
  check('go(url): 保存をフラッシュしてから移動する。履歴は増えない（replace）', nav.flushed >= 1 && len2 === nav.len, { nav, len2 });
  await t.ctx.close();

  // requirePlayer
  const r = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const rp = await r.newPage();
  await rp.goto(DEMO + '?require=1').catch(() => {});
  await rp.waitForURL((u) => !/pad-demo/.test(u.pathname), { timeout: 5000 }).catch(() => {});
  check('requirePlayer(): プレイヤー未選択ならランチャー（../index.html）へ移動する', new URL(rp.url()).pathname === '/index.html', rp.url());
  await rp.goto(DEMO + '?require=1&player=yuki');
  await rp.waitForFunction(() => window.__KG);
  const who = await rp.evaluate(() => ({ player: window.__KG.state().player, current: localStorage.getItem('kg1:current'), profile: JSON.parse(localStorage.getItem('kg1:p:yuki') || 'null') }));
  check('requirePlayer(): ?player=yuki があればそれを現在のプレイヤーにして profile を返す', who.player === 'yuki' && who.current === 'yuki' && who.profile && who.profile.grade === 5 && who.profile.name === 'ゆき', who);
  await rp.goto(DEMO + '?require=1');
  await rp.waitForFunction(() => window.__KG);
  check('requirePlayer(): 選択済みなら次からは指定なしでも入れる', (await rp.evaluate(() => window.__KG.state().player)) === 'yuki');
  await rp.goto(DEMO + '?require=1&player=nobody');
  await rp.waitForFunction(() => window.__KG);
  check('requirePlayer(): 知らない ?player は無視する', (await rp.evaluate(() => window.__KG.state().player)) === 'yuki');
  await r.close();

  // ?debug=1
  const d = await openDemo(browser, vp, '?player=aoi&debug=1');
  await sleep(700);
  const dbg = await d.page.evaluate(() => (document.querySelector('.kg-debug') || {}).textContent || '');
  check('?debug=1 で FPS などが表示される', /fps/.test(dbg) && /1024×768/.test(dbg), dbg);
  check('init() は何度呼んでも安全', await d.page.evaluate(() => {
    KG.Platform.init();
    KG.Platform.init({ orientation: 'landscape' });
    return document.querySelectorAll('.kg-rotate').length === 1 && document.querySelectorAll('meta[name="viewport"]').length === 1;
  }));
  await d.ctx.close();
}

// ------------------------------------------------------------------ G. マウス・キーボード（パソコンでの確認用）

async function checkMouse(browser) {
  begin('マウス・キーボード（タッチなしの画面）');
  const { ctx, page } = await openDemo(browser, { width: 1280, height: 800 }, '?player=aoi', { hasTouch: false, isMobile: false, deviceScaleFactor: 1 });
  const b = await centerOf(page, actSel('start'));
  await page.mouse.move(b.x, b.y);
  await page.mouse.down();
  const pressed = await page.evaluate(() => document.querySelector('[data-kg-act="start"]').classList.contains('kg-pressed'));
  await page.mouse.up();
  await sleep(450);
  check('マウスでもスタートできる', pressed && (await state(page)).scene === 'play');
  const k = await centerOf(page, keySel('5'));
  await page.mouse.move(k.x, k.y);
  await page.mouse.down();
  const mid = await page.evaluate(() => ({ typed: window.__KG.state().typed, pressed: document.querySelector('[data-kg-key="5"]').classList.contains('kg-pressed') }));
  await page.mouse.up();
  await sleep(150);
  const upPressed = await page.evaluate(() => document.querySelector('[data-kg-key="5"]').classList.contains('kg-pressed'));
  check('マウスのボタンを押した瞬間にキーが入り、離すと見た目が戻る', mid.typed === 1 && mid.pressed && !upPressed, { mid, upPressed });
  await page.mouse.click(k.x + 5, k.y, { button: 'right' }).catch(() => {});
  check('右クリックでは入力されない', (await state(page)).typed === 1);
  await page.keyboard.press('6');
  await sleep(350);
  check('キーボードの数字でも打てる（確認用）', (await state(page)).problem.key === '6+9');
  await page.keyboard.press('1');
  await page.keyboard.press('5');
  await sleep(350);
  check('キーボードで続けて正解できる', (await state(page)).problem.key === '13−5');
  const from = await eventCount(page);
  await page.keyboard.press('.');
  check('出ていない記号キーはキーボードでも入らない', (await eventsOf(page, 'key', from)).length === 0);
  check('1280×800・DPR 1 でも配置が正しい', keyProblems(await keyRects(page), { width: 1280, height: 800 }).length === 0);
  await shot(page, 'desktop-1280×800');
  await ctx.close();
}

// ------------------------------------------------------------------ I. 別視点のレビューで見つけた問題の回帰テスト

function checkJudgeReview() {
  begin('判定：分数の入力まわり（レビューで直した点）');
  const { Judge } = require('../shared/pad.js');
  const mk = (keys) => ({ answer: { keys } });
  const run = (keys, typed) => {
    const j = Judge.create(mk(keys));
    const rs = typed.split('').map((k, i) => j.press(k, i * 10));
    return { last: rs[rs.length - 1], all: rs.map((r) => r.status).join(' '), misses: j.misses, wrong: j.wrong };
  };
  // 「分の」を押し忘れて分子を続けて打った → その場で止める。次に打つべきは「分の」（第3版：ミスではなく 'form'）
  const forgot = [run(['3', '/', '2'], '32'), run(['2', '/', '1'], '21'), run(['6', '/', '1', '3'], '61'), run(['1', '0', '/', '3'], '103'), run(['8', '/', '3'], '83')];
  check('「分の」を押し忘れて分子を打つと、その場で止まり expected が "/"（分母の枠に 32 と出たまま止まらない。ミスには数えない）',
    forgot.every((r) => r.last.status === 'form' && r.last.reason === 'slash' && r.last.expected === '/' && r.misses === 0), forgot.map((r) => r.all + ' → ' + r.last.expected));
  // 小数を分数に直したときの自然な形（375/1000）は約分わすれ。以前は 4 けたの分母を打てずミスになっていた
  const dec = [run(['8', '/', '3'], '1000/375'), run(['4', '/', '1'], '100/25'), run(['1', '2', '5', '/', '1'], '1000/8'), run(['5', '/', '1'], '10/2'), run(['2', '0', '/', '1'], '100/5'), run(['8', '/', '1'], '1000/125')];
  check('0.375 → 1000分の375 のような「10・100・1000 が分母」の形は unreduced（ミスにしない）', dec.every((r) => r.last.status === 'unreduced' && r.misses === 0), dec.map((r) => r.all));
  // 分母どうしを掛けただけの形（倍率が大きい）も約分わすれ
  const big = [run(['2', '/', '1'], '162/81'), run(['2', '/', '1'], '132/66'), run(['6', '/', '1'], '168/28'), run(['8', '/', '3'], '120/45'), run(['1', '0', '/', '3'], '100/30')];
  check('通分・かけ算で分母が大きくなった形（81/162・66/132・28/168・45/120）も unreduced', big.every((r) => r.last.status === 'unreduced' && r.misses === 0), big.map((r) => r.all));
  // ありえない倍率（100 倍以上）は受理し続けない
  const far = [run(['3', '/', '2'], '32'), run(['2', '/', '1'], '200'), run(['9', '/', '1'], '90')];
  check('正解の分母の 100 倍以上になる数は、約分前の分母として受理しない（3分の2 で 32… と打ち続けられない）', far[0].all === 'ok form' && far[1].all === 'ok ok miss' && far[2].all === 'ok ok', far.map((r) => r.all));
  const exact = [run(['3', '/', '2'], '3/2'), run(['1', '2', '/', '5'], '12/5'), run(['1', '0', '0', '/', '7'], '100/7')];
  check('正しい分数はこれまでどおり通る', exact.every((r) => r.last.done === true && r.misses === 0), exact.map((r) => r.all));
}

async function checkReview(browser) {
  const vp = VIEWPORTS[0];

  // ---- 入れ子の onTap
  begin('レビュー：入れ子の onTap（内側だけが反応する）');
  {
    const { ctx, page } = await openDemo(browser, vp, '?player=yuki');
    await startPlay(page);
    await page.evaluate(() => {
      const outer = document.createElement('div');
      outer.id = 'nest';
      outer.style.cssText = 'position:fixed;left:40px;top:150px;width:520px;height:300px;background:#444;z-index:99';
      const mkb = (id, x, cls) => { const b = document.createElement('button'); b.id = id; b.className = cls || ''; b.style.cssText = 'position:absolute;left:' + x + 'px;top:20px;width:100px;height:80px'; outer.appendChild(b); return b; };
      const inner = mkb('nIn', 10);
      const innerUp = mkb('nUp', 130);
      const dis = mkb('nDis', 250, 'kg-disabled');
      const twice = mkb('nTwice', 370);
      document.body.appendChild(outer);
      const n = (window.__nest = { outer: 0, inner: 0, innerUp: 0, dis: 0, a: 0, b: 0, c: 0, d: 0, padOuter: 0 });
      const T = (el, key, o) => KG.Platform.onTap(el, () => { n[key]++; }, Object.assign({ sound: false }, o));
      T(outer, 'outer', { on: 'up' });
      T(inner, 'inner');
      T(innerUp, 'innerUp', { on: 'up' });
      T(dis, 'dis');
      T(twice, 'a'); T(twice, 'b'); T(twice, 'c', { on: 'up' }); T(twice, 'd', { on: 'up' });
      // テンキーを onTap の付いた要素の中に置いた場合
      T(document.querySelector('.demo-play'), 'padOuter', { on: 'up' });
    });
    const snap = () => page.evaluate(() => Object.assign({}, window.__nest));
    const tapAt = async (x, y) => { await page.touchscreen.tap(x, y); await sleep(750); return snap(); };
    const a = await tapAt(100, 210);
    check('内側（押した瞬間に発火）を押すと内側だけ。外側の「どこでもタップ」は発火しない', a.inner === 1 && a.outer === 0, a);
    const b = await tapAt(220, 210);
    check("内側が { on: 'up' } でも内側だけが発火する（以前は内側が発火せず、外側だけが発火していた）", b.innerUp === 1 && b.outer === 0, b);
    const c = await tapAt(340, 210);
    check('内側が無効（kg-disabled）のときは何も起きない（外側へ抜けない）', c.dis === 0 && c.outer === 0, c);
    const d = await tapAt(460, 210);
    check('同じ要素に付けた複数の onTap は全部呼ばれる（押した瞬間 ×2、離した瞬間 ×2）', d.a === 1 && d.b === 1 && d.c === 1 && d.d === 1 && d.outer === 0, d);
    check('そのあと押下の見た目が残らない', (await page.evaluate(() => document.querySelectorAll('.kg-pressed').length)) === 0);
    const e = await tapAt(300, 400);
    check('外側だけの場所を押せば外側が発火する', e.outer === 1 && e.inner === 1 && e.innerUp === 1, e);
    await page.evaluate(() => { document.getElementById('nest').remove(); window.__KG.debug.show(0); });
    await sleep(450);
    const from = await eventCount(page);
    await tap(page, keySel('5'));
    await sleep(200);
    const f = await snap();
    check('テンキーのキーを押しても、テンキーを囲む要素の onTap は発火しない', f.padOuter === 0 && (await eventsOf(page, 'key', from)).length === 1, f);
    await ctx.close();
  }

  // ---- 音の解錠の導線
  begin('レビュー：最初のタップで音を解錠する導線');
  {
    const { ctx, page } = await openDemo(browser, vp, '?player=yuki');
    await page.waitForFunction(() => window.KG && (window.KG.Audio || window.__kgAudioGone), null, { timeout: 3000 }).catch(() => {});
    // 本物の代わりに、呼ばれ方を記録するだけの KG.Audio に差し替える
    await page.evaluate(() => {
      const calls = (window.__unlock = []);
      const tones = (window.__tones = []);
      KG.Audio = {
        ready: false,
        tone() { tones.push(window.event ? window.event.type : null); },
        unlock() {
          const ev = window.event;
          calls.push({ type: ev ? ev.type : null, active: navigator.userActivation ? navigator.userActivation.isActive : null });
          return Promise.resolve(false);
        },
      };
    });
    const reset = () => page.evaluate(() => { window.__unlock.length = 0; });
    const calls = () => page.evaluate(() => window.__unlock.slice());
    const okCalls = (cs) => cs.length >= 1 && cs.every((c) => ['touchend', 'pointerup', 'click', 'keydown'].indexOf(c.type) >= 0) && cs.some((c) => c.type === 'pointerup' || c.type === 'touchend');
    await page.touchscreen.tap(30, 30);
    await sleep(120);
    const bg = await calls();
    check('何もない所をタップしても KG.Audio.unlock() が呼ばれる（指を離したイベントの中で）', okCalls(bg), bg);
    check('呼ばれるのは touchend / pointerup / click の中だけ（iOS は pointerdown・touchstart をユーザー操作と認めない）', bg.every((c) => c.type !== 'pointerdown' && c.type !== 'touchstart'), bg);
    if (bg.length && bg[0].active !== null) check('その時点でブラウザが「ユーザー操作中」と認めている', bg.some((c) => c.active === true), bg);
    await reset();
    await tap(page, actSel('start'));
    await sleep(150);
    const st = await calls();
    check('スタートボタン（on:"up"）のタップでも呼ばれる', okCalls(st) && (await state(page)).scene === 'play', st);
    // 第3版：ready を見て鳴らすのをやめない（鳴らせないときはエンジンが捨てる。最初のタップの音は、解除の瞬間に鳴る）
    const tone1 = await page.evaluate(() => window.__tones.splice(0));
    check('KG.Audio.ready が false でも、onTap の既定のタップ音は KG.Audio.tone() を頼む（指を離したイベントの中で。unlock() の結果は待たない）', tone1.length === 1 && tone1[0] === 'pointerup', tone1);
    await sleep(450);
    await reset();
    await tap(page, keySel('5'));
    await sleep(150);
    const key = await calls();
    check('テンキー（touchstart の既定動作を止めている）のタップでも呼ばれる', okCalls(key), key);
    const tone2 = await page.evaluate(() => window.__tones.splice(0));
    check('デモの効果音も ready を見ない（テンキーの1打目で、pointerdown の中から tone() を頼む）', tone2.length === 1 && tone2[0] === 'pointerdown', tone2);
    await tap(page, actSel('layout'));
    await sleep(100);
    const tone3 = await page.evaluate(() => window.__tones.splice(0));
    check('ふつうの onTap（pointerdown で発火）の既定のタップ音も同じ', tone3.length === 1 && tone3[0] === 'pointerdown', tone3);
    await page.evaluate(() => { KG.Audio.ready = true; window.__unlock.length = 0; });
    await tap(page, keySel('6'));
    await sleep(150);
    check('解錠できたあと（ready === true）は呼ばない', (await calls()).length === 0, await calls());
    // 止まったら（電話・別アプリ）次のタッチと、画面に戻ったときにもう一度
    await page.evaluate(() => { KG.Audio.ready = false; window.__unlock.length = 0; });
    await page.touchscreen.tap(30, 30);
    await sleep(120);
    const again = (await calls()).length;
    await page.evaluate(() => {
      window.__unlock.length = 0;
      const set = (v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
      set('hidden');
      set('visible');
    });
    check('音が止まったら（ready が false に戻ったら）次のタッチと、画面に戻ったときに自動でもう一度試みる', again >= 1 && (await calls()).length >= 1, { again, vis: await calls() });
    await ctx.close();
  }
  if (fs.existsSync(path.join(ROOT, 'shared', 'audio.js'))) {
    // 本物の KG.Audio で：ユーザー操作なしでは鳴らせないブラウザ設定にして、最初の1タップで鳴らせる状態になるか
    const strict = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] });
    try {
      const firstTap = async (label, prepare, point, sound) => {
        const { ctx, page } = await openDemo(strict, vp, '?player=yuki');
        await page.waitForFunction(() => window.KG && window.KG.Audio, null, { timeout: 5000 });
        if (prepare) await prepare(page);
        const before = await page.evaluate(() => KG.Audio.ready);
        const p = await point(page);
        await page.touchscreen.tap(p.x, p.y);
        const ok = await page.waitForFunction(() => KG.Audio.ready === true, null, { timeout: 2000 }).then(() => true, () => false);
        check('本物の KG.Audio：最初のタップが' + label + 'でも、その1回で鳴らせる状態になる', before === false && ok, { before, ok });
        // そのタップの音が鳴ったか：声が作られ（made）、捨てられず（ignored / purged が 0）、時計が進んでいる
        const t0 = await page.evaluate(() => KG.Audio.now());
        await sleep(200);
        const a = await page.evaluate(() => { const st = KG.Audio.stats(); return { state: st.state, made: st.made, primed: st.primed, purged: st.purged, ignored: st.ignored, now: KG.Audio.now() }; });
        a.advanced = a.now - t0;
        if (sound) {
          check('本物の KG.Audio：最初のタップ（' + label + '）の音が、そのタップで鳴る（声が作られ、捨てられず、時計が進む）',
            a.state === 'running' && a.made >= 1 && a.ignored === 0 && a.purged === 0 && a.advanced > 0.1, a);
        } else {
          check('本物の KG.Audio：音を頼んでいないタップ（' + label + '）では、声を作らない', a.state === 'running' && a.made === 0 && a.ignored === 0, a);
        }
        await ctx.close();
      };
      await firstTap('スタートボタン', null, (page) => centerOf(page, actSel('start')), true);
      await firstTap('テンキー', async (page) => { await page.evaluate(() => { window.__KG.debug.show(0); }); await sleep(450); }, (page) => centerOf(page, keySel('5')), true);
      await firstTap('何もない所', null, async () => ({ x: 30, y: 30 }), false);

      // iPad のまね：音が止まっていて、resume() が「指を離した」イベントの中でしか効かない状態で、テンキーを押す。
      // （Chromium は検査の page.evaluate を「ユーザー操作」とみなすので、上の3つでは pointerdown の時点でもう鳴らせてしまう）
      {
        const c2 = await strict.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
        await c2.addInitScript(() => {
          // 作られた AudioContext を控えておく
          const R = window.AudioContext;
          window.__ctxs = [];
          const W = function (o) { const x = new R(o); window.__ctxs.push(x); return x; };
          W.prototype = R.prototype;
          window.AudioContext = W;
        });
        const page = await c2.newPage();
        page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
        await page.goto(DEMO + '?player=yuki');
        await page.waitForFunction(() => window.__KG && window.KG.Audio && document.fonts.status === 'loaded');
        await page.evaluate(() => { window.__KG.debug.show(0); });
        await sleep(450);
        await page.touchscreen.tap(30, 30);                       // 1回目のタップ（音は頼まない）で AudioContext ができる
        await page.waitForFunction(() => KG.Audio.ready === true, null, { timeout: 2000 }).catch(() => {});
        const s0 = await page.evaluate(async () => {
          const x = window.__ctxs[window.__ctxs.length - 1];
          const real = x.resume.bind(x);
          x.resume = () => (window.event && /^(touchend|pointerup|click)$/.test(window.event.type) ? real() : new Promise(() => {}));
          await x.suspend();
          window.__down = null;
          window.addEventListener('pointerdown', () => { window.__down = { ready: KG.Audio.ready, state: KG.Audio.stats().state }; }, true);
          const st = KG.Audio.stats();
          return { ready: KG.Audio.ready, made: st.made, primed: st.primed, purged: st.purged, ignored: st.ignored };
        });
        await sleep(400);                                         // エンジンが自分で試す resume（0.25 秒後）も効かないこと
        const stuck = await page.evaluate(() => KG.Audio.ready);
        await tap(page, keySel('5'));
        const back = await page.waitForFunction(() => KG.Audio.ready === true, null, { timeout: 2000 }).then(() => true, () => false);
        await sleep(200);
        const s1 = await page.evaluate(() => { const st = KG.Audio.stats(); return { down: window.__down, state: st.state, made: st.made, primed: st.primed, purged: st.purged, ignored: st.ignored }; });
        check('iPad のまね（指が触れた時点ではまだ鳴らせない）：テンキーの音は ready を見てやめずに頼まれ、解除待ちで予約されて、指を離した瞬間に鳴る（捨てた声 0）',
          s0.ready === false && stuck === false && s1.down && s1.down.ready === false && back && s1.state === 'running'
          && s1.primed - s0.primed >= 1 && s1.made - s0.made >= 1 && s1.purged === s0.purged && s1.ignored === s0.ignored, { s0, stuck, back, s1 });
        // 同じ状態で、ふつうのボタン（KG.Platform.onTap。pointerdown で既定のタップ音）を押す
        await page.evaluate(async () => { await window.__ctxs[window.__ctxs.length - 1].suspend(); window.__down = null; });
        await sleep(100);
        await tap(page, actSel('layout'));
        const back2 = await page.waitForFunction(() => KG.Audio.ready === true, null, { timeout: 2000 }).then(() => true, () => false);
        await sleep(200);
        const s2 = await page.evaluate(() => { const st = KG.Audio.stats(); return { down: window.__down, state: st.state, made: st.made, primed: st.primed, purged: st.purged, ignored: st.ignored }; });
        check('iPad のまね：onTap の既定のタップ音も同じ（鳴らせない間に押したボタンの音が、指を離した瞬間に鳴る）',
          s2.down && s2.down.ready === false && back2 && s2.state === 'running' && s2.primed - s1.primed >= 1 && s2.made - s1.made >= 1 && s2.purged === s1.purged && s2.ignored === s1.ignored, { s1, back2, s2 });
        await c2.close();
      }
    } finally {
      await strict.close();
    }
  } else note('shared/audio.js がまだ無いので、本物の KG.Audio での確認は省略');

  // ---- 2つのページが同じ人のデータを持ったとき
  begin('レビュー：2つのページの上書き事故・「戻る」での復元');
  {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const open = async () => {
      const pg = await ctx.newPage();
      pg.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
      await pg.goto(DEMO + '?player=aoi&require=1');
      await pg.waitForFunction(() => window.__KG);
      return pg;
    };
    const reloaded = (pg) => pg.waitForFunction(() => window.__KG && window.__mark === undefined, null, { timeout: 4000 }).then(() => true, () => false);
    const mark = (pg) => pg.evaluate(() => { window.__mark = 1; });
    const a = await open();                // ランチャー役
    const b = await open();                // ゲーム役
    await a.evaluate(() => { const p = KG.Store.load('aoi'); KG.Store.game(p, 'g', { lv: 1, coins: 0 }); KG.Store.save(p); });
    await b.waitForFunction(() => window.__KG && KG.Store.load('aoi').games.g, null, { timeout: 4000 }).catch(() => {});
    await sleep(200);
    await b.waitForFunction(() => window.__KG);
    await mark(a);
    // ゲーム役が進めて保存する
    await b.evaluate(() => { const p = KG.Store.load('aoi', { fresh: true }); KG.Store.game(p, 'g', { lv: 1, coins: 0 }).lv = 9; KG.Store.save(p); });
    const aReloaded = await reloaded(a);
    check('ほかのページが同じ人のデータを保存したら、見えているページは自動で読み込み直す', aReloaded);
    const aSees = await a.evaluate(() => (KG.Store.load('aoi').games.g || {}).lv);
    check('読み込み直したページは新しい内容を持っている', aSees === 9, aSees);

    // 読み込み直しが間に合わなくても（10 秒に 1 回まで）、古い内容では上書きしない
    await mark(a);
    await b.waitForFunction(() => window.__KG);
    await b.evaluate(() => { const p = KG.Store.load('aoi', { fresh: true }); KG.Store.game(p, 'g', { lv: 1, coins: 0 }).lv = 12; KG.Store.save(p); });
    await sleep(400);
    const second = await a.evaluate(() => {
      const p = KG.Store.load('aoi');
      KG.Store.game(p, 'g', { lv: 1, coins: 0 }).coins = 777;   // 古い lv のまま別の所を変えて保存しようとする
      const out = { reloaded: window.__mark === undefined, stale: KG.Store.isStale('aoi'), save: KG.Store.save(p), err: KG.Store.lastError && KG.Store.lastError.message, soon: KG.Store.saveSoon(p) };
      window.dispatchEvent(new Event('pagehide'));
      out.stored = JSON.parse(localStorage.getItem('kg1:p:aoi')).games.g;
      return out;
    });
    check('直後にもう一度書きかえられても、読み込み直しはくり返さない（2つの窓で同時に遊んだときのループよけ）', second.reloaded === false, second);
    check('そのあいだ古いページは保存できない（save / saveSoon が false、pagehide でも書かない）。新しい記録が残る', second.stale === true && second.save === false && second.err === 'stale' && second.soon === false && second.stored.lv === 12 && second.stored.coins === 0, second);

    // 見えていないページは、見えるようになってから読み込み直す
    const c = await open();
    await c.evaluate(() => {
      sessionStorage.removeItem('kg1:reloadAt');
      window.__mark = 1;
      KG.Store.load('aoi');
      window.__vis = (v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
      window.__vis('hidden');
    });
    await b.evaluate(() => { const p = KG.Store.load('aoi', { fresh: true }); KG.Store.game(p, 'g', { lv: 1, coins: 0 }).lv = 20; KG.Store.save(p); });
    await sleep(500);
    const whileHidden = await c.evaluate(() => ({ reloaded: window.__mark === undefined, stale: KG.Store.isStale('aoi') })).catch(() => ({ reloaded: true }));
    check('見えていないページは、その場では読み込み直さない', whileHidden.reloaded === false && whileHidden.stale === true, whileHidden);
    await c.evaluate(() => window.__vis('visible')).catch(() => {});
    check('見えるようになった時点で読み込み直す', await reloaded(c));
    check('そのページも新しい内容になっている', (await c.evaluate(() => (KG.Store.load('aoi').games.g || {}).lv)) === 20);

    // 「戻る」「進む」でページが丸ごと復元された（bfcache）
    await mark(c);
    await c.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
    check('bfcache から復元されたページ（pageshow の persisted）は読み込み直す', await reloaded(c));
    await mark(c);
    await c.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false })); });
    await sleep(300);
    check('ふつうの pageshow では読み込み直さない', (await c.evaluate(() => window.__mark)) === 1);
    await ctx.close();
  }

  // ---- 保存先が使えない環境
  begin('レビュー：保存先が使えない環境（Cookie をすべてブロック・書き込み不可）でも遊べる');
  for (const kind of ['setItem が例外', 'localStorage に触ると例外']) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.addInitScript((k) => {
      if (k === 'setItem が例外') Storage.prototype.setItem = function () { throw new DOMException('quota', 'QuotaExceededError'); };
      else Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });
    }, kind);
    await page.goto(DEMO + '?require=1&player=yuki');
    await sleep(500);
    const r = await page.evaluate(() => ({ path: location.pathname, kg: !!window.__KG, cur: window.KG && KG.Store.getCurrentId(), vol: window.KG && KG.Store.volatileCurrent(), can: window.KG && KG.Store.canSave(), who: window.__KG && window.__KG.state().player }));
    check(kind + '：requirePlayer() がランチャーへ追い返さず、?player= の人で遊べる', r.kg && /pad-demo/.test(r.path) && r.who === 'yuki' && r.cur === 'yuki', r);
    check(kind + '：canSave() が false、volatileCurrent() が今のプレイヤー', r.can === false && r.vol === 'yuki', r);
    // ランチャーで人を選んでゲームへ移動するのを模す
    await page.evaluate(() => { KG.Store.setCurrentId('aoi'); KG.Platform.go('pad-demo.html?require=1#top'); }).catch(() => {});
    const carried = await page.waitForURL(/pad-demo\.html\?require=1&player=aoi#top$/, { timeout: 3000 }).then(() => true, () => false);
    await page.waitForFunction(() => window.__KG, null, { timeout: 3000 }).catch(() => {});
    const who = await page.evaluate(() => window.__KG && window.__KG.state().player).catch(() => null);
    check(kind + '：go() が今のプレイヤーを ?player= で次のページへ引き継ぐ（保存できなくても行き来できる）', carried && who === 'aoi', { url: page.url(), who });
    check(kind + '：JavaScript のエラーが出ない', errs.length === 0, errs);
    await ctx.close();
  }
  {
    const { ctx, page } = await openDemo(browser, vp, '?require=1&player=yuki');
    const r = await page.evaluate(() => ({ vol: KG.Store.volatileCurrent(), can: KG.Store.canSave() }));
    await page.evaluate(() => KG.Platform.go('pad-demo.html?require=1'));
    await page.waitForFunction(() => window.__KG && !/player=/.test(location.search), null, { timeout: 3000 }).catch(() => {});
    check('ふつうに保存できる環境では URL に ?player= を足さない', r.vol === null && r.can === true && !/player=/.test(page.url()), { r, url: page.url() });
    await ctx.close();
  }

  // ---- こまかい iPad 対策
  begin('レビュー：こまかい iPad 対策');
  {
    const { ctx, page } = await openDemo(browser, vp, '?player=aoi');
    // 文字入力中はスクロール位置を 0 に戻さない
    const scr = await page.evaluate(() => {
      const out = {};
      let calls = 0;
      const orig = window.scrollTo;
      window.scrollTo = function () { calls++; };
      Object.defineProperty(window, 'scrollY', { configurable: true, get: () => 80 });
      window.dispatchEvent(new Event('scroll'));
      out.normal = calls;
      const input = document.createElement('input');
      input.style.cssText = 'position:fixed;left:10px;top:10px;';
      document.body.appendChild(input);
      input.focus();
      out.focused = document.activeElement === input;
      calls = 0;
      window.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('resize'));
      out.editing = calls;
      input.blur();
      calls = 0;
      window.dispatchEvent(new Event('scroll'));
      out.after = calls;
      input.remove();
      delete window.scrollY;
      window.scrollTo = orig;
      return out;
    });
    check('ずれたスクロール位置は 0 に戻す。ただし文字入力中（キーボードが出ている間）は戻さない', scr.normal >= 1 && scr.focused && scr.editing === 0 && scr.after >= 1, scr);

    // 画面を暗くしない設定：断られてもタッチのたびに頼み直さない
    const wake = await page.evaluate(async () => {
      let n = 0;
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request() { n++; return Promise.reject(new DOMException('no', 'NotAllowedError')); } } });
      for (let i = 0; i < 6; i++) {
        window.dispatchEvent(new Event('touchend'));
        window.dispatchEvent(new Event('pointerup'));
        window.dispatchEvent(new Event('click'));
        await new Promise((r) => setTimeout(r, 20));
      }
      return n;
    });
    check('Wake Lock が断られたら、タッチのたびに頼み直さない（6 タップで 1 回だけ）', wake === 1, wake);

    // 回転の直後、iOS はしばらく古い大きさを返す。イベントが1回しか来なくても、あとから測り直して追いつくか
    const stale = await page.evaluate(() => new Promise((resolve) => {
      const until = performance.now() + 350;
      const fresh = () => performance.now() >= until;
      const fake = { scale: 1, get width() { return fresh() ? 1180 : 1024; }, get height() { return fresh() ? 700 : 768; }, addEventListener() {} };
      const real = Object.getOwnPropertyDescriptor(window, 'visualViewport') || Object.getOwnPropertyDescriptor(Window.prototype, 'visualViewport');
      Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
      window.dispatchEvent(new Event('orientationchange'));
      const vh = () => getComputedStyle(document.documentElement).getPropertyValue('--kg-vh').trim();
      const out = { right: vh() };
      setTimeout(() => {
        out.later = vh();
        out.size = KG.Platform.size();
        if (real) Object.defineProperty(window, 'visualViewport', real); else delete window.visualViewport;
        window.dispatchEvent(new Event('resize'));
        setTimeout(() => { out.restored = vh(); resolve(out); }, 100);
      }, 1150);
    }));
    check('回転の直後に古い大きさが返ってきても（350ms 間）、あとから測り直して正しい大きさに追いつく', stale.right === '768px' && stale.later === '700px' && stale.size.w === 1180 && stale.restored === '768px', stale);

    // 本体は横向きなのに表示が縦長（Split View）
    await page.evaluate(() => { Object.defineProperty(screen, 'orientation', { configurable: true, value: { type: 'landscape-primary', angle: 90 } }); });
    await page.setViewportSize({ width: 507, height: 768 });
    await sleep(400);
    const narrow = await page.evaluate(() => { const o = document.querySelector('.kg-rotate'); return { text: o.textContent.trim(), cls: o.classList.contains('kg-rotate-narrow'), display: getComputedStyle(o).display, paused: KG.Platform.paused }; });
    check('Split View などで表示だけが縦長のときは「よこむきに してね」ではなく「がめんを ひろげてね」', narrow.display === 'flex' && narrow.paused && narrow.cls && /ひろげて/.test(narrow.text), narrow);
    await shot(page, 'review-split-view');
    await page.evaluate(() => { Object.defineProperty(screen, 'orientation', { configurable: true, value: { type: 'portrait-primary', angle: 0 } }); });
    await page.setViewportSize({ width: 768, height: 1024 });
    await sleep(400);
    const rot = await page.evaluate(() => { const o = document.querySelector('.kg-rotate'); return { text: o.textContent.trim(), cls: o.classList.contains('kg-rotate-narrow') }; });
    check('本体を縦に持ったときは「よこむきに してね」', !rot.cls && /よこむき/.test(rot.text), rot);
    await ctx.close();

    // 解像度の自動調整：上げたあと「少しだけ遅い」状態に居座らない
    const q = await openDemo(browser, vp, '?player=aoi');
    const dead = await q.page.evaluate(() => {
      const P = KG.Platform;
      P.pause('quality-test');
      const c = document.querySelector('#bg');
      const feed = (ms, seconds) => { for (let t = 0; t < seconds * 1000; t += ms) P.reportFrame(ms); };
      const out = { start: c.width };
      feed(33.4, 2.2);                     // 遅い → いちばん下へ
      feed(16.7, 4);
      out.low = c.width;
      for (let i = 0; i < 40 && c.width === out.low; i++) feed(16.7, 1);
      out.climbed = c.width;               // 1段上げた
      const hist = [];
      for (let i = 0; i < 12; i++) { feed(19.5, 1); hist.push(c.width); }   // ときどきコマ落ち（遅いとまでは言えない）
      out.afterJank = c.width;
      out.changes = hist.filter((w, i) => i > 0 && w !== hist[i - 1]).length + (hist[0] !== out.climbed ? 1 : 0);
      feed(16.7, 40);
      out.final = c.width;
      P.resume('quality-test');
      return out;
    });
    check('解像度を1段上げたらコマ落ちが出はじめた（平均 19.5ms）とき、元の段に戻して、もう上げない（行ったり来たりしない）',
      dead.low === 1024 && dead.climbed > dead.low && dead.afterJank === dead.low && dead.changes === 1 && dead.final === dead.low, dead);
    await q.ctx.close();
  }

  // ---- Canvas：画面の大きさが変わったときの再確保、DPR の上限、非表示から表示
  begin('レビュー：Canvas の再確保');
  {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
    await page.goto(DEMO + '?player=aoi');
    await page.waitForFunction(() => window.__KG);
    await frames(page, 3);
    const size = () => page.evaluate(() => { const c = document.querySelector('#bg'); return [c.width, c.height, devicePixelRatio]; });
    const s0 = await size();
    check('DPR 3 の画面でも、内部解像度は DPR 2 ぶんまで（maxDpr）', s0[0] === 2048 && s0[1] === 1536 && s0[2] === 3, s0);
    await page.evaluate(() => {
      window.__cv = { calls: [] };
      const box = document.createElement('div');
      box.id = 'cvbox';
      box.style.cssText = 'position:fixed;left:0;top:0;width:50%;height:50%;display:none';
      const c = document.createElement('canvas');
      box.appendChild(c);
      document.body.appendChild(box);
      window.__cv.info = KG.Platform.fitCanvas(c, { maxDpr: 2, onResize: (w, h, dpr) => window.__cv.calls.push([w, h, dpr]) });
    });
    const hidden = await page.evaluate(() => ({ calls: window.__cv.calls.length, w: window.__cv.info.w }));
    await page.evaluate(() => { document.getElementById('cvbox').style.display = 'block'; });
    await frames(page, 3);
    const shown = await page.evaluate(() => ({ calls: window.__cv.calls.slice(), px: [document.querySelector('#cvbox canvas').width, document.querySelector('#cvbox canvas').height] }));
    check('非表示の親に付けたキャンバスは、表示された時点で確保される（onResize が1回）', hidden.calls === 0 && hidden.w === 0 && JSON.stringify(shown.calls) === '[[512,384,2]]' && shown.px.join() === '1024,768', { hidden, shown });
    await page.setViewportSize({ width: 1180, height: 820 });
    await sleep(300);
    const s1 = await size();
    const r1 = await page.evaluate(() => ({ calls: window.__cv.calls.slice(), info: [window.__cv.info.w, window.__cv.info.h, window.__cv.info.dpr] }));
    check('画面の大きさが変わると、キャンバスを新しい大きさで確保し直して onResize を呼ぶ', s1[0] === 2360 && s1[1] === 1640 && JSON.stringify(r1.calls[r1.calls.length - 1]) === '[590,410,2]' && r1.info.join() === '590,410,2', { s1, r1 });
    const n1 = r1.calls.length;
    await page.evaluate(() => { window.dispatchEvent(new Event('resize')); window.__cv.info.refresh(); });
    await frames(page, 2);
    check('大きさが変わっていなければ確保し直さない（onResize も呼ばない）', (await page.evaluate(() => window.__cv.calls.length)) === n1);
    await page.setViewportSize({ width: 820, height: 1180 });   // 縦に回した
    await sleep(300);
    await page.setViewportSize({ width: 1180, height: 820 });   // 横に戻した
    await sleep(500);
    const s2 = await size();
    check('縦に回して横に戻しても、キャンバスは今の画面の大きさ', s2[0] === 2360 && s2[1] === 1640, s2);
    await ctx.close();
  }

  // ---- テンキーの置き場が「幅 38% の列」のとき（ゲームの配置）
  begin('レビュー：幅 38% の列に置いたテンキー');
  for (const size of [{ width: 1024, height: 768 }, { width: 1180, height: 700 }, { width: 1000, height: 560 }, { width: 683, height: 512 }]) {
    const { ctx, page } = await openDemo(browser, size, '?player=yuki');
    const r = await page.evaluate(() => {
      const box = document.createElement('div');
      // 右の列：幅 38%、式パネル（上 24%）の下ぜんぶ。下は 24px あける
      box.style.cssText = 'position:fixed;right:0;top:24%;width:38%;bottom:24px;';
      document.body.appendChild(box);
      const pad = KG.Pad.mount(box, { symbols: ['.', '/'], keyboard: false });
      const b = box.getBoundingClientRect();
      const keys = Array.from(box.querySelectorAll('[data-kg-key]')).map((k) => k.getBoundingClientRect());
      const faces = Array.from(box.querySelectorAll('.kg-key-face')).map((k) => k.getBoundingClientRect());
      const out = {
        box: [Math.round(b.width), Math.round(b.height)], n: keys.length,
        min: Math.min.apply(null, keys.map((k) => Math.min(k.width, k.height))),
        face: Math.min.apply(null, faces.map((k) => Math.min(k.width, k.height))),
        outside: keys.filter((k) => k.left < b.left - 0.5 || k.right > b.right + 0.5 || k.top < b.top - 0.5 || k.bottom > b.bottom + 0.5).length,
        digit: parseFloat(getComputedStyle(box.querySelector('.kg-key-face')).fontSize),
      };
      pad.destroy();
      box.remove();
      return out;
    });
    check(size.width + '×' + size.height + '：幅 38% の列（' + r.box.join('×') + 'px）でもキーは 72px 以上で、列からはみ出さない（キー ' + r.min.toFixed(0) + 'px・面 ' + r.face.toFixed(0) + 'px・数字 ' + r.digit.toFixed(0) + 'px）',
      r.n === 12 && r.min >= 72 && r.face >= 56 && r.outside === 0 && r.digit >= 34, r);
    await ctx.close();
  }

  // ---- 問題表示
  begin('レビュー：問題表示（マイナスの字形・2行に折る・reveal）');
  {
    const { ctx, page } = await openDemo(browser, vp, '?player=yuki');
    await startPlay(page);
    await page.evaluate(() => { window.__KG.debug.show(6); window.__KG.debug.view.reveal(); });   // hint「1000 − 300 − 65」
    await sleep(350);
    const minus = await page.evaluate(() => {
      // 字形のインクの上下（ベースラインから。em）をフォントから測る。band = いちばん幅の広い行の集まり（＋ なら横棒）
      const S = 200;
      const ink = (font, ch) => {
        const c = document.createElement('canvas');
        c.width = c.height = 400;
        const x = c.getContext('2d');
        x.font = S + 'px ' + font;
        x.textBaseline = 'alphabetic';
        x.fillText(ch, 50, 300);
        const d = x.getImageData(0, 0, 400, 400).data;
        const rows = [];
        for (let yy = 0; yy < 400; yy++) { let n = 0; for (let xx = 0; xx < 400; xx++) if (d[(yy * 400 + xx) * 4 + 3] > 128) n++; rows.push(n); }
        const max = Math.max.apply(null, rows);
        const band = rows.map((n, i) => (n > max * 0.9 ? i : -1)).filter((i) => i >= 0);
        return { mid: (300 - (band[0] + band[band.length - 1]) / 2) / S, thick: (band[band.length - 1] - band[0] + 1) / S, len: max / S, adv: x.measureText(ch).width / S };
      };
      // 同梱フォントが「−」を持っているか：持っていなければ後ろの書体で描かれるので、後ろを変えると幅が変わる
      const own = ['KG Round', 'KG Impact', 'KG Pop'].map((f) => {
        const c = document.createElement('canvas').getContext('2d');
        c.font = '100px "' + f + '", monospace';
        const a = c.measureText('−').width;
        c.font = '100px "' + f + '", serif';
        const b = c.measureText('−').width;
        c.font = '100px monospace';
        return { f, own: a === b && a > 0, w: a };
      });
      const fonts = {};
      ['KG Round', 'KG Impact', 'KG Pop'].forEach((f) => { const m = ink('"' + f + '"', '−'); const p = ink('"' + f + '"', '+'); fonts[f] = { diff: m.mid - p.mid, thick: m.thick / p.thick, len: m.len / p.len, adv: m.adv / p.adv }; });
      // 式の中の「−」と hint の中の「−」
      const row = document.querySelector('#problem .kg-problem-row');
      const hint = row.querySelector('.kg-problem-hint');
      const ops = Array.from(row.querySelectorAll('.kg-p-op'));
      const px = parseFloat(getComputedStyle(row).fontSize);
      // 描いた棒（.kg-p-minus）は ProblemView では使わないが、ゲームの部品が使っているので CSS には残してある
      const legacy = document.createElement('span');
      legacy.className = 'kg-p-minus';
      legacy.style.fontSize = '100px';
      document.body.appendChild(legacy);
      const lb = getComputedStyle(legacy, '::before');
      const old = { w: legacy.getBoundingClientRect().width, barH: parseFloat(lb.height), barTop: parseFloat(lb.top) };
      legacy.remove();
      return {
        own, fonts, old,
        bars: document.querySelectorAll('#problem .kg-p-minus').length,
        opText: ops.map((o) => o.textContent).join(' '),
        opFont: getComputedStyle(ops[0]).fontFamily.split(',')[0].replace(/["']/g, ''),
        opW: ops[0].getBoundingClientRect().width / px,
        hintText: hint.textContent,
        hintKids: hint.children.length,
      };
    });
    check('マイナス（U+2212）は同梱フォントの字形で描く（3書体とも持っている。CSS の棒は使わない）',
      minus.own.every((o) => o.own) && minus.bars === 0 && minus.opText === '− =' && minus.opFont === 'KG Round' && minus.hintText === '1000 − 300 − 65' && minus.hintKids === 0, minus);
    check('「−」の横棒は、3書体とも ＋ の横棒と同じ高さ・太さ・長さ・送り幅（式の中でも hint の中でも、上付きの「⁻」に見えない）',
      Object.keys(minus.fonts).every((f) => { const m = minus.fonts[f]; return Math.abs(m.diff) < 0.04 && m.thick > 0.8 && m.thick < 1.25 && m.len > 0.9 && m.len < 1.1 && Math.abs(m.adv - 1) < 0.03; }) && Math.abs(minus.opW - 0.736) < 0.02, minus);
    const oldMid = (minus.old.barTop + minus.old.barH / 2) / 100;
    check('互換：描いた棒の CSS（.kg-p-minus。ゲームの部品が使っている）は残っている（幅 0.736em、棒は箱の上から 0.59em、太さ 0.13em）',
      Math.abs(minus.old.w - 73.6) < 1 && minus.old.barH > 10 && minus.old.barH < 16 && oldMid > 0.56 && oldMid < 0.62, minus.old);
    await shot(page, 'review-hint-minus');

    // 2行に折る：ゲームの式パネルより少しせまい枠（幅 280px）と、ふつうの枠で
    const fold = await page.evaluate(() => {
      const n = (v) => ({ t: 'n', v: String(v) });
      const op = (v) => ({ t: 'op', v });
      const pa = (v) => ({ t: 'p', v });
      const B = { t: 'b' };
      const mk = (text, parts, keys, hint) => ({ key: text, skill: 'x', text, parts, answer: { type: 'int', keys, text: keys.join(''), unit: '' }, symbols: [], note: '', hint: hint || '' });
      const cases = {
        dist: mk('3.14×19+3.14×11', [n('3.14'), op('×'), n(19), op('+'), n('3.14'), op('×'), n(11)], ['9', '4', '.', '2'], '3.14×(19+11)'),
        paren: mk('125×(24+8)−25×4×32', [n(125), op('×'), pa('('), n(24), op('+'), n(8), pa(')'), op('−'), n(25), op('×'), n(4), op('×'), n(32)], ['8', '0', '0']),
        blank: mk('(□−4)×6×100=4200', [pa('('), B, op('−'), n(4), pa(')'), op('×'), n(6), op('×'), n(100), op('='), n(4200)], ['1', '1']),
        short: mk('7×8', [n(7), op('×'), n(8)], ['5', '6'], 'しちは 56'),
      };
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;left:0;top:0;width:280px;height:150px;visibility:hidden';
      document.body.appendChild(box);
      const v = KG.ProblemView.mount(box);
      const look = () => {
        const row = v.el.querySelector('.kg-problem-row');
        const c = box.getBoundingClientRect();
        let over = 0;
        [row].concat(Array.from(row.querySelectorAll('*'))).forEach((el) => { const e = el.getBoundingClientRect(); if (!e.width && !e.height) return; over = Math.max(over, c.left - e.left, e.right - c.right, c.top - e.top, e.bottom - c.bottom); });
        const lines = Array.from(row.querySelectorAll(':scope > .kg-p-line'));
        const hint = row.querySelector('.kg-problem-hint');
        return {
          two: row.classList.contains('kg-two'), px: parseFloat(getComputedStyle(row).fontSize), over,
          lines: lines.map((l) => Array.from(l.children).map((k) => (k.classList.contains('kg-ans') ? '□' : k.textContent)).join('')),
          stacked: lines.length === 2 ? lines[0].getBoundingClientRect().bottom <= lines[1].getBoundingClientRect().top + 0.5 : null,
          direct: Array.from(row.children).filter((k) => k !== hint).map((k) => k.className.split(' ')[0]),
          hintBelow: hint ? hint.getBoundingClientRect().top >= row.getBoundingClientRect().bottom - 0.5 : null,
        };
      };
      const out = {};
      Object.keys(cases).forEach((k) => { v.show(cases[k], { animate: false }); v.reveal(); out[k] = look(); });
      // 1行のときの大きさ（折らなかった場合）を知るために、高さの決まっていない枠でも測る
      const free = document.createElement('div');
      free.style.cssText = 'position:fixed;left:0;top:200px;width:280px;visibility:hidden';
      document.body.appendChild(free);
      const fv = KG.ProblemView.mount(free);
      fv.show(cases.dist, { animate: false });
      out.onePx = parseFloat(getComputedStyle(fv.el.querySelector('.kg-problem-row')).fontSize);
      out.oneTwo = fv.el.querySelector('.kg-problem-row').classList.contains('kg-two');
      // 打っても折り方は変わらない
      v.show(cases.dist, { animate: false });
      v.setTyped(2);
      out.typed = look();
      out.typedOn = Array.from(v.el.querySelectorAll('.kg-ans-ch.kg-on')).map((c) => c.textContent).join('');
      // 枠が広がれば1行に戻る（向きを変えた・窓を広げた）
      box.style.width = '900px';
      box.style.height = '300px';
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
        out.wide = look();
        v.destroy(); fv.destroy(); box.remove(); free.remove();
        resolve(out);
      })));
    });
    check('幅 280px の枠では、3.14×19+3.14×11 を ＋ の前で2行に折る（1行だと ' + fold.onePx.toFixed(0) + 'px → 折ると ' + fold.dist.px.toFixed(0) + 'px）',
      fold.dist.two && fold.dist.lines.length === 2 && fold.dist.lines[0] === '3.14×19' && /^\+3\.14×11=□$/.test(fold.dist.lines[1]) && fold.dist.stacked && fold.dist.px >= fold.onePx * 1.3 && fold.onePx < 32, fold.dist);
    check('折っても枠に収まり、hint は式全体の下に出る', fold.dist.over <= 0.5 && fold.dist.hintBelow && fold.paren.over <= 0.5 && fold.blank.over <= 0.5, { dist: fold.dist.over, paren: fold.paren.over, blank: fold.blank.over });
    check('かっこの中や × ÷ の前では折らない（125×(24+8) / −25×4×32=□、(□−4)×6×100 / =4200）',
      fold.paren.two && fold.paren.lines[0] === '125×(24+8)' && /^−25×4×32=□$/.test(fold.paren.lines[1]) && fold.blank.two && fold.blank.lines[0] === '(□−4)×6×100' && fold.blank.lines[1] === '=4200', { paren: fold.paren.lines, blank: fold.blank.lines });
    check('短い式は折らない。1行のときの DOM（トークンが行の直下）はこれまでどおり', !fold.short.two && fold.short.lines.length === 0 && fold.short.direct.join(' ') === 'kg-p-n kg-p-op kg-p-n kg-p-op kg-ans', fold.short);
    check('高さの決まっていない枠では折らない（高さの見当がつかないため）', fold.oneTwo === false, fold.oneTwo);
    check('打っている途中も折り方は変わらず、答えは打った順に入る', fold.typed.two && fold.typedOn === '94' && fold.typed.lines.join('|') === fold.dist.lines.join('|'), fold.typed);
    check('枠が広がれば1行に戻る', fold.wide.two === false && fold.wide.lines.length === 0 && fold.wide.over <= 0.5, fold.wide);

    // 非表示のコンテナに show() してから表示した場合も、高さに合わせて収める
    const hiddenShow = await page.evaluate(() => {
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:90px;display:none';
      document.body.appendChild(box);
      const v = KG.ProblemView.mount(box);
      v.show({ key: 'h', skill: 'x', text: 'h', parts: [{ t: 'f', n: '5', d: '12' }, { t: 'op', v: '+' }, { t: 'f', n: '1', d: '12' }], answer: { type: 'frac', keys: ['2', '/', '1'], text: '1/2', unit: '' }, note: 'やくぶんして', hint: '6/12 を やくぶん' }, { animate: false });
      box.style.display = 'block';
      box.style.visibility = 'hidden';
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
        const c = box.getBoundingClientRect();
        const row = v.el.querySelector('.kg-problem-row');
        let over = 0;
        [row].concat(Array.from(row.querySelectorAll('*'))).forEach((el) => { const e = el.getBoundingClientRect(); if (!e.width && !e.height) return; over = Math.max(over, c.left - e.left, e.right - c.right, c.top - e.top, e.bottom - c.bottom); });
        const out = { over, px: parseFloat(getComputedStyle(row).fontSize), rowH: row.getBoundingClientRect().height };
        v.destroy();
        box.remove();
        resolve(out);
      })));
    });
    check('非表示のコンテナに show() して、あとから表示しても、高さ（90px）に収まるよう縮む', hiddenShow.over <= 0.5 && hiddenShow.rowH <= 90 && hiddenShow.px > 10, hiddenShow);

    // パソコンのキーボード：文字入力欄で打った数字をテンキーが横取りしない
    await page.evaluate(() => { window.__KG.debug.show(0); });
    await sleep(350);
    const kb = await page.evaluate(() => {
      const input = document.createElement('input');
      input.style.cssText = 'position:fixed;left:10px;top:10px;';
      document.body.appendChild(input);
      input.focus();
      const ev = new KeyboardEvent('keydown', { key: '5', bubbles: true, cancelable: true });
      input.dispatchEvent(ev);
      const out = { prevented: ev.defaultPrevented, typed: window.__KG.state().typed };
      input.remove();
      const ev2 = new KeyboardEvent('keydown', { key: '5', bubbles: true, cancelable: true });
      document.body.dispatchEvent(ev2);
      out.typedAfter = window.__KG.state().typed;
      return out;
    });
    check('キーボードの数字は、文字入力欄にフォーカスがあるときはテンキーに入らない（入力欄の外なら入る）', kb.prevented === false && kb.typed === 0 && kb.typedAfter === 1, kb);

    // reveal()：約分前の分数を打ちかけのままでも、薄い答えが見える
    await page.evaluate(() => { window.__KG.debug.show(22); });   // 1/6 + 1/3 = 1/2（keys 2 / 1）
    await sleep(350);
    await tap(page, keySel('6'));                                  // 約分前（6分の3）を打ちはじめる
    const loose = await page.evaluate(() => ({ free: document.querySelector('#problem .kg-ans').classList.contains('kg-free'), count: window.__KG.debug.judge().count, expected: window.__KG.debug.judge().expected }));
    const rev = await page.evaluate(() => {
      window.__KG.debug.view.reveal();
      const ans = document.querySelector('#problem .kg-ans');
      const cells = Array.from(ans.querySelectorAll('.kg-ans-ch')).filter((c) => getComputedStyle(c).display !== 'none');
      return {
        free: ans.classList.contains('kg-free'), count: window.__KG.debug.judge().count, expected: window.__KG.debug.judge().expected,
        faint: cells.map((c) => c.textContent).join(''), colors: cells.map((c) => getComputedStyle(c).color), typed: window.__KG.debug.view.typed,
      };
    });
    check('（準備）約分前の分数を打ちかけると、打ったとおりの表示になる（6 は約分前の分母として成り立つので、次のキーは「分の」）', loose.free && loose.count === 1 && loose.expected === '/', loose);
    check('その状態で reveal() すると、打ちかけを消して正しい答え（1 と 2）を薄く見せる。判定の入力も 0 に戻る',
      !rev.free && rev.count === 0 && rev.typed === 0 && rev.expected === '2' && rev.faint.split('').sort().join('') === '12' && rev.colors.every((c) => c !== 'rgba(0, 0, 0, 0)'), rev);
    const fromR = await eventCount(page);
    for (const k of ['2', '/', '1']) await tap(page, keySel(k));
    check('そのまま薄い答えをなぞって正解できる', (await eventsOf(page, 'correct', fromR)).length === 1);
    await ctx.close();
  }
}

// ------------------------------------------------------------------ J. 全トークン × 全答えタイプ、KG.Learn の全スキルを実際に打つ

// いま出ている問題の DOM が problem.parts のとおりに描かれているか（ページの中で動く）
function domReport() {
  const p = window.__KG.debug.problem();
  const row = document.querySelector('#problem .kg-problem-row');
  const cont = document.querySelector('#problem').getBoundingClientRect();
  document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { /* くり返しのアニメーション */ } });
  const bad = [];
  // 期待する並び
  const want = [];
  let hasBlank = false;
  p.parts.forEach((t) => {
    if (t.t === 'n') want.push('n:' + t.v);
    else if (t.t === 'op') want.push('op:' + t.v);
    else if (t.t === 'f') want.push('f:' + (t.w != null ? t.w : '') + '_' + t.n + '/' + t.d);
    else if (t.t === 'p') want.push('p:' + t.v);
    else if (t.t === 'x') want.push('x:' + t.v);
    else if (t.t === 'b') { want.push(hasBlank ? 'box' : 'ans'); hasBlank = true; }
  });
  if (!hasBlank) {
    const last = p.parts[p.parts.length - 1];
    if (!(last && last.t === 'op' && last.v === '=')) want.push('op:=');
    want.push('ans');
    if (p.answer.unit) want.push('x:' + p.answer.unit);
  }
  if (p.note) want.push('note:' + (p.note === 'やくぶんして' ? '約分して' : p.note));      // 画面では漢字（problem.note は互換のため ひらがなのまま）
  // 実際の並び（2行に折っていれば、行の中身を順に）
  const got = [];
  const visit = (k) => {
    const c = k.classList;
    if (c.contains('kg-problem-hint')) return;
    if (c.contains('kg-p-line')) { Array.from(k.children).forEach(visit); return; }
    if (c.contains('kg-ans')) got.push('ans');
    else if (c.contains('kg-ans-box')) got.push('box');
    else if (c.contains('kg-p-op')) got.push('op:' + k.textContent);
    else if (c.contains('kg-p-n')) got.push('n:' + k.textContent);
    else if (c.contains('kg-p-p')) got.push('p:' + k.textContent);
    else if (c.contains('kg-p-f')) {
      const w = k.querySelector('.kg-p-fw');
      got.push('f:' + (w ? w.textContent : '') + '_' + k.querySelector('.kg-frac-n').textContent + '/' + k.querySelector('.kg-frac-d').textContent);
      const f = k.querySelector('.kg-frac');
      const kids = Array.from(f.children).map((x) => x.getBoundingClientRect());
      if (!(kids[0].bottom <= kids[1].top + 0.5 && kids[1].bottom <= kids[2].top + 0.5)) bad.push('分数が上下に積まれていない');
      if (w && !(w.getBoundingClientRect().right <= f.getBoundingClientRect().left + 0.5)) bad.push('帯分数の整数部が分数の左に無い');
    } else if (c.contains('kg-p-note')) got.push('note:' + k.textContent);
    else if (c.contains('kg-p-xs') || c.contains('kg-p-xt')) got.push('x:' + k.textContent);
    else got.push('?' + k.className);
  };
  Array.from(row.children).forEach(visit);
  if (got.join(' | ') !== want.join(' | ')) bad.push('並びが違う: ' + got.join(' ') + ' ≠ ' + want.join(' '));
  // 左から右へ重ならずに並んでいる（行ごと）
  const lines = row.classList.contains('kg-two') ? Array.from(row.querySelectorAll(':scope > .kg-p-line')) : [row];
  lines.forEach((ln) => {
    const rs = Array.from(ln.children).filter((k) => !k.classList.contains('kg-problem-hint') && !k.classList.contains('kg-p-line')).map((k) => k.getBoundingClientRect());
    for (let i = 1; i < rs.length; i++) if (rs[i].left < rs[i - 1].right - 1.5) bad.push('トークンが重なっている（' + i + ' 番目）');
  });
  // 答えの枠の形
  const ans = row.querySelector('.kg-ans');
  const keys = p.answer.keys;
  const slash = keys.indexOf('/');
  const kind = ans.classList.contains('kg-ans-frac') ? 'frac' : ans.classList.contains('kg-ans-rem') ? 'rem' : 'line';
  const wantKind = slash >= 0 ? 'frac' : p.answer.split ? 'rem' : 'line';
  if (kind !== wantKind) bad.push('答えの枠の形が ' + kind + '（期待 ' + wantKind + '）');
  const boxes = Array.from(ans.querySelectorAll('.kg-ans-box'));
  const cells = (b) => Array.from(b.querySelectorAll('.kg-ans-ch:not(.kg-free-ch)')).map((c) => c.textContent).join('');
  if (wantKind === 'frac') {
    const num = boxes[0].getBoundingClientRect();
    const den = boxes[1].getBoundingClientRect();
    if (!(num.bottom <= den.top + 0.5)) bad.push('分数の答え：分子の枠が分母の枠の上に無い');
    if (cells(boxes[0]) !== keys.slice(slash + 1).join('') || cells(boxes[1]) !== keys.slice(0, slash).join('')) bad.push('分数の答え：上が分子・下が分母になっていない');
    if (!boxes[1].classList.contains('kg-active')) bad.push('分数の答え：最初のカーソルが分母（下の枠）に無い');
  } else if (wantKind === 'rem') {
    if (boxes.length !== 2 || cells(boxes[0]) !== keys.slice(0, p.answer.split).join('') || cells(boxes[1]) !== keys.slice(p.answer.split).join('')) bad.push('あまりの答え：枠の分け方が違う');
    if (!/あまり/.test(ans.textContent)) bad.push('あまりの答え：「あまり」の字が無い');
  } else if (boxes.length !== 1 || cells(boxes[0]) !== keys.join('')) bad.push('答えの枠の中身が違う');
  // 収まり・大きさ
  let over = 0;
  [row].concat(Array.from(row.querySelectorAll('*'))).forEach((el) => {
    const e = el.getBoundingClientRect();
    if (!e.width && !e.height) return;
    over = Math.max(over, cont.left - e.left, e.right - cont.right, cont.top - e.top, e.bottom - cont.bottom);
  });
  if (over > 0.5) bad.push('枠から ' + over.toFixed(1) + 'px はみ出し');
  const px = parseFloat(getComputedStyle(row).fontSize);
  const small = Array.from(row.querySelectorAll('.kg-p-xt, .kg-ans-word, .kg-p-note')).map((el) => parseFloat(getComputedStyle(el).fontSize));
  return { bad, px, minText: small.length ? Math.min.apply(null, small) : null, two: row.classList.contains('kg-two'), text: p.text, keys: keys.slice(), skill: p.skill };
}

// いま出ている問題を実際にタッチで打ち切る。途中の表示も確かめる
async function typeThrough(page) {
  const info = await page.evaluate(domReport);
  const bad = info.bad.slice();
  const from = await eventCount(page);
  await page.waitForFunction(() => window.__KG.state().accepting);
  for (let i = 0; i < info.keys.length; i++) {
    await tap(page, keySel(info.keys[i]));
    if (i < info.keys.length - 1) {
      const st = await page.evaluate(() => {
        const ans = document.querySelector('#problem .kg-ans');
        return {
          typed: window.__KG.state().typed,
          on: Array.from(ans.querySelectorAll('.kg-ans-ch.kg-on')).map((c) => c.textContent).sort().join(''),
          free: ans.classList.contains('kg-free'),
          next: ans.querySelectorAll('.kg-next').length,
        };
      });
      const wantOn = info.keys.slice(0, i + 1).filter((k) => k !== '/').sort().join('');
      if (st.typed !== i + 1) bad.push((i + 1) + ' 打目が受理されない（typed=' + st.typed + '）');
      else if (st.on !== wantOn || st.free) bad.push((i + 1) + ' 打目の表示が違う（' + st.on + ' ≠ ' + wantOn + '）');
      else if (st.next !== 1) bad.push((i + 1) + ' 打目のあとカーソルが ' + st.next + ' 個');
    }
  }
  const ev = await eventsOf(page, 'correct', from);
  if (!(ev.length === 1 && ev[0].misses === 0)) bad.push('正解にならない ' + JSON.stringify(ev) + ' / miss ' + JSON.stringify(await eventsOf(page, 'miss', from)));
  return { info, bad };
}

async function checkTokenMatrix(browser) {
  begin('全トークン（n op f 帯分数 b p x）× 全答えタイプ（int dec frac rem）');
  const answers = {
    int: { type: 'int', keys: ['4', '2'], text: '42', unit: '' },
    dec: { type: 'dec', keys: ['0', '.', '7', '5'], text: '0.75', unit: '' },
    frac: { type: 'frac', keys: ['1', '2', '/', '5'], text: '5/12', unit: '' },
    rem: { type: 'rem', keys: ['1', '4', '2'], text: '14 あまり 2', unit: '', split: 2 },
  };
  const n = (v) => ({ t: 'n', v: String(v) });
  const op = (v) => ({ t: 'op', v });
  const f = (a, b, w) => (w == null ? { t: 'f', n: String(a), d: String(b) } : { t: 'f', n: String(a), d: String(b), w: String(w) });
  const pa = (v) => ({ t: 'p', v });
  const x = (v) => ({ t: 'x', v });
  const B = { t: 'b' };
  const layouts = {
    '□なし（末尾に = と答え）': { parts: [pa('('), f(2, 3, 1), op('+'), f(1, 4), pa(')'), op('×'), n('1.5'), op('−'), n(7), x('%')], unit: 'cm' },
    '□が先頭': { parts: [B, op('÷'), f(3, 8), op('='), n(24), x('分')] },
    '□が途中（かっこの中）': { parts: [n('3.14'), op('×'), pa('('), B, op('−'), f(1, 2, 2), pa(')'), op('='), n(100), x('の'), n(5), x('%')] },
    '□が末尾（文字のあいだ）': { parts: [x('時速'), n(72), x('km'), op('='), x('秒速'), B, x('m')] },
    '依頼の例：(□−4)×6=42': { parts: [pa('('), B, op('−'), n(4), pa(')'), op('×'), n(6), op('='), n(42)] },
    '依頼の例：3.14×7+3.14×3': { parts: [n('3.14'), op('×'), n(7), op('+'), n('3.14'), op('×'), n(3)] },
    '依頼の例：12と18の最小公倍数=□': { parts: [n(12), x('と'), n(18), x('の最小公倍数'), op('='), B] },
  };
  for (const panel of ['', 'game']) {
    const { ctx, page } = await openDemo(browser, VIEWPORTS[0], '?player=yuki' + (panel ? '&panel=game' : ''));
    await startPlay(page);
    const size = await centerOf(page, '#problem');
    const failures = [];
    let count = 0;
    let minPx = 1e9;
    let minText = 1e9;
    let twoLines = 0;
    let shotN = 0;
    for (const [lname, lay] of Object.entries(layouts)) {
      for (const [aname, ans] of Object.entries(answers)) {
        const withNote = aname === 'dec' || aname === 'frac';
        const problem = {
          key: lname + '/' + aname, skill: 'matrix', text: lname + ' → ' + aname, parts: lay.parts,
          answer: Object.assign({}, ans, { unit: lay.unit || '' }), symbols: ['.', '/'],
          note: withNote ? (aname === 'dec' ? '小数で' : '分数で') : '', hint: aname === 'rem' ? '' : 'かんがえかた：100 − 7 × 8',
          targetMs: 5000, tier: 'core',
        };
        await page.evaluate((p) => { window.__KG.debug.custom(p); }, problem);
        await page.waitForFunction((k) => window.__KG.state().problem && window.__KG.state().problem.key === k, problem.key);
        if (panel && (shotN++ % 4 === 1 || /依頼の例/.test(lname))) await shot(page, 'matrix-' + (panel || 'stage') + '-' + String(shotN).padStart(2, '0'));
        const r = await typeThrough(page);
        count++;
        minPx = Math.min(minPx, r.info.px);
        if (r.info.minText != null) minText = Math.min(minText, r.info.minText);
        if (r.info.two) twoLines++;
        r.bad.forEach((b) => failures.push(lname + ' × ' + aname + ': ' + b));
      }
    }
    const where = panel ? 'ゲームの式パネルと同じ大きさの枠（' + Math.round(size.width) + '×' + Math.round(size.height) + 'px）' : 'デモの台（' + Math.round(size.width) + '×' + Math.round(size.height) + 'px）';
    check(where + '：' + count + ' 通りすべてが parts のとおりに描かれ、収まり、実際にタッチで打って正解になる', count === 28 && failures.length === 0, failures.slice(0, 8));
    note(where + '：数字の最小 ' + minPx.toFixed(0) + 'px、小さい文字（単位の漢字・あまり・note）の最小 ' + (minText < 1e9 ? minText.toFixed(0) + 'px' : '-') + '、2行に折った式 ' + twoLines + ' 個');
    check(where + '：いちばん小さい数字でも ' + (panel ? 28 : 32) + 'px 以上、小さい文字（単位の漢字・あまり・note）も 15px 以上', minPx >= (panel ? 28 : 32) && minText >= 15, { minPx, minText });
    await ctx.close();
  }
}

async function checkAllSkills(browser) {
  begin('KG.Learn の全スキルを実際にタッチで打つ（各スキル 5 問）');
  if (!HAS_LEARN) { note('shared/learn.js がまだ無いので省略（見本だけで確かめている）'); return; }
  // SKILLS=demo / panel で、台（デモの台／式パネル大の枠）ごとに分けて走らせられる（1回の実行を短くしたいとき）
  const part = process.env.SKILLS || '';
  for (const [who, panel] of [['aoi', ''], ['yuki', ''], ['yuki', 'game'], ['aoi', 'game']]) {
    if (part && part !== (panel ? 'panel' : 'demo')) continue;
    const { ctx, page } = await openDemo(browser, VIEWPORTS[0], '?src=skills&per=5&seed=' + (panel ? 31 : 7) + '&player=' + who + (panel ? '&panel=game' : ''));
    await page.waitForFunction(() => window.KG && window.KG.Learn && window.KG.Learn.sample, null, { timeout: 8000 });
    await startPlay(page);
    const plan = await page.evaluate(() => {
      const list = window.__KG.debug.list();
      const per = {};
      list.forEach((p) => { per[p.skill] = (per[p.skill] || 0) + 1; });
      const grade = KG.Store.player(window.__KG.state().player).grade;
      return { total: list.length, skills: KG.Learn.skillsFor(grade).map((s) => s.id), per, types: Array.from(new Set(list.map((p) => p.answer.type))).sort() };
    });
    const failures = [];
    const done = {};
    let minPx = { px: 1e9 };
    let minText = { px: 1e9 };
    let twoLines = 0;
    let keysTotal = 0;
    for (let i = 0; i < plan.total; i++) {
      await page.waitForFunction((n) => window.__KG.state().problem && window.__KG.debug.problem() === window.__KG.debug.list()[n] && window.__KG.state().accepting, i, { timeout: 5000 });
      const r = await typeThrough(page);
      keysTotal += r.info.keys.length;
      if (r.info.px < minPx.px) minPx = { px: r.info.px, text: r.info.text };
      if (r.info.minText != null && r.info.minText < minText.px) minText = { px: r.info.minText, text: r.info.text };
      if (r.info.two) twoLines++;
      if (r.bad.length) r.bad.forEach((b) => failures.push(r.info.skill + '「' + r.info.text + '」: ' + b));
      else done[r.info.skill] = (done[r.info.skill] || 0) + 1;
    }
    await page.waitForFunction(() => window.__KG.state().scene === 'result', null, { timeout: 5000 }).catch(() => {});
    const res = await eventsOf(page, 'result');
    const short = plan.skills.filter((id) => (done[id] || 0) < 5);
    const where = who + (panel ? '・式パネル大の枠' : '・デモの台');
    check(where + '：' + plan.skills.length + ' スキル × 5 問（' + plan.total + ' 問・' + keysTotal + ' 打）がすべて正しく描かれ、タッチで打って正解になる',
      plan.total === plan.skills.length * 5 && failures.length === 0 && short.length === 0, { failures: failures.slice(0, 6), short: short.slice(0, 6) });
    check(where + '：最後まで打ち切って結果画面（全問ノーミス）', res.length === 1 && res[0].n === plan.total && res[0].ok === plan.total && res[0].miss === 0, res);
    note(where + '：答えの種類 ' + plan.types.join(' / ') + '、数字の最小 ' + minPx.px.toFixed(0) + 'px（' + minPx.text + '）、小さい文字の最小 ' + (minText.text ? minText.px.toFixed(0) + 'px（' + minText.text + '）' : '-') + '、2行に折った式 ' + twoLines + ' 問');
    if (panel) check(where + '：いちばん小さい数字でも 30px 以上、小さい文字（単位の漢字・あまり・note）も 15px 以上', minPx.px >= 30 && minText.px >= 15, { minPx, minText });
    await ctx.close();
  }
}

// ------------------------------------------------------------------ K. 第3版：分数の打ち方のまちがい（form）・expected・nudge・最初のタップの音

function checkJudgeForm() {
  begin('判定：分数の打ち方のまちがい（form）・expected・nudge（第3版。Node で直接）');
  const { Judge } = require('../shared/pad.js');
  const mk = (keys) => ({ answer: { keys } });
  const K = (text) => text.split('');                       // '35/12' → 分母 35、分子 12 のキー列
  const run = (keys, typed, dt) => {
    const j = Judge.create(mk(K(keys)));
    const rs = typed.split('').map((k, i) => j.press(k, i * (dt || 10)));
    return { j, rs, last: rs[rs.length - 1], all: rs.map((r) => r.status + (r.reason ? ':' + r.reason : '')).join(' ') };
  };
  const untouched = (r) => r.j.misses === 0 && r.j.wrong.length === 0 && r.j.ignoreUntil === 0 && r.j.quickFix === false;
  const show = (list) => list.map((r) => r.all + ' → ' + r.last.expected);

  // ---- swap：分子から打った
  const swaps = [run('3/2', '2/'), run('2/1', '1/'), run('5/3', '3/'), run('6/13', '13/'), run('35/12', '12/'), run('10/7', '7/'), run('12/1', '1/'), run('12/11', '11/')];
  check("分子から打って「分の」を押すと 'form'（reason:'swap'）。入力は消え、expected は正解の分母の1文字目",
    swaps.every((r) => r.last.status === 'form' && r.last.reason === 'swap' && r.last.expected === r.j.keys[0] && r.last.count === 0 && r.j.count === 0 && r.j.typed.length === 0 && r.j.expected === r.j.keys[0] && r.last.ok === false && r.last.done === false), show(swaps));
  check("swap はミスに数えない：misses・wrong・ignoreUntil・quickFix は変わらず、回数は judge.form に入る。打ったキーは entered に残る",
    swaps.every((r) => untouched(r) && r.j.form === 1 && r.j.unreduced === 0 && r.j.order === 0 && r.last.entered.length === r.rs.length && r.last.got === '/'), swaps.map((r) => ({ misses: r.j.misses, form: r.j.form, entered: r.last.entered.join('') })));
  const swapEntered = [run('3/2', '2/').last.entered.join(''), run('35/12', '12/').last.entered.join('')];
  check('entered は打ったとおりの並び（2/・12/）', swapEntered.join(' ') === '2/ 12/', swapEntered);
  const swapThen = [run('3/2', '2/3/2'), run('35/12', '12/35/12'), run('2/1', '1/2/1')];
  check('swap のあと無視時間なしで打ち直せて、正しい順で正解になる（分子・「分の」・分母と続けて打っても、分母から受け取る）',
    swapThen.every((r) => r.j.done && untouched(r) && r.j.form === 1 && r.rs.slice(-r.j.keys.length).every((x) => x.status === 'ok')), show(swapThen));

  // ---- slash：「分の」を押し忘れた
  const slashes = [run('3/2', '32'), run('2/1', '21'), run('5/3', '53'), run('10/7', '107'), run('6/13', '61'), run('35/12', '351'), run('12/5', '125')];
  check("分母のあと「分の」を押さずに分子を打つと 'form'（reason:'slash'）。分母は残り、余分な1文字だけ捨てる。expected は '/'",
    slashes.every((r) => { const den = r.j.keys.slice(0, r.j.keys.indexOf('/')).join(''); return r.last.status === 'form' && r.last.reason === 'slash' && r.last.expected === '/' && r.j.expected === '/' && r.j.typed.join('') === den && r.j.count === den.length && r.last.count === den.length; }), show(slashes));
  check('slash もミスに数えない（misses・wrong・ignoreUntil・quickFix は変わらない。judge.form は 1）', slashes.every((r) => untouched(r) && r.j.form === 1), slashes.map((r) => ({ misses: r.j.misses, form: r.j.form })));
  const slashThen = [run('3/2', '32/2'), run('10/7', '107/7'), run('35/12', '3512/12'), run('6/13', '613/13'), run('3/13', '313/13')];
  check('slash のあと「分の」→ 分子で正解。2けたの分子を続けて打っても（35 → 1 → 2）2打目をミスにしない。回数は1回のまま',
    slashThen.every((r) => r.j.done && untouched(r) && r.j.form === 1) && slashThen[2].all === 'ok ok form:slash form:slash ok ok ok' && slashThen[4].all === 'ok form:slash form:slash ok ok ok', show(slashThen));
  const again = run('3/2', '322');
  check('「分の」が光っても同じ分子をもう一度打ったら、もう一度 form（ミスにしない。回数は増える）', again.all === 'ok form:slash form:slash' && untouched(again) && again.j.form === 2 && again.j.typed.join('') === '3', again.all);
  const looseSlash = run('2/21', '221');                 // 22 は約分前の分母の候補でもあるが、分子の1文字目なので「分の」ぬけを先に見る
  check('分子の1文字目が約分前の分母の続きにも見える場合（2分の21 を 2 → 2 → 1）は、その場で slash（2打目は同じ1回の続き）。分母だけ残る',
    looseSlash.all === 'ok form:slash form:slash' && looseSlash.j.typed.join('') === '2' && looseSlash.j.expected === '/' && looseSlash.j.form === 1 && untouched(looseSlash), looseSlash.all);

  // ---- 無視時間なし
  let j = Judge.create(mk(K('3/2')));
  const quick = [j.press('2', 0), j.press('/', 100), j.press('3', 101), j.press('2', 102), j.press('/', 103), j.press('2', 104)].map((r) => r.status + (r.reason ? ':' + r.reason : ''));
  check('form のあとは無視時間なし（1ms 後のキーも受け取る）', quick.join(' ') === 'ok form:swap ok form:slash ok ok' && j.done && j.misses === 0 && j.form === 2, quick);

  // ---- 本当の計算まちがいはミス
  const wrongs = { '分母がちがう（4分の…）': run('3/2', '4/'), '分母がちがう（5分の…）': run('3/2', '5/'), '分子がちがう（3分の5）': run('3/2', '3/5'), '分母のあとに分子でない数字（3 → 5）': run('3/2', '35'),
    '分母の2文字目がちがう（36）': run('35/12', '36'), '分子の2文字目がちがう': run('35/12', '35/13'), '分子から打ったが2文字目がちがう（1 → 3）': run('35/12', '13'), '分母のあとに小数点': run('3/2', '3.') };
  check('分母がちがう・分子がちがうは、今までどおり miss（misses が増え、350ms 無視する）',
    Object.keys(wrongs).every((k) => wrongs[k].last.status === 'miss' && wrongs[k].j.misses === 1 && wrongs[k].j.form === 0 && wrongs[k].j.ignoreUntil > 0), Object.keys(wrongs).map((k) => k + ': ' + wrongs[k].all));
  check("分母のあとに分子と違う数字を打ったときの miss は expected が '/'", wrongs['分母のあとに分子でない数字（3 → 5）'].last.expected === '/');
  const soft = [run('2/1', '1/'), run('3/1', '1/'), run('4/3', '3/')];
  check('swap と見分けのつかない計算まちがい（正解 2分の1 に「1 →『分の』」）は form（やさしい側に倒す）', soft.every((r) => r.last.status === 'form' && r.last.reason === 'swap' && r.j.misses === 0), show(soft));
  const still = [run('2/1', '4/2'), run('3/2', '6/4'), run('8/3', '1000/375')];
  check("約分わすれは今までどおり 'unreduced'（form にならない）", still.every((r) => r.last.status === 'unreduced' && r.j.form === 0 && r.j.misses === 0), show(still));
  const nonFrac = [Judge.create(mk(['5', '6'])), Judge.create(mk(['0', '.', '7', '5'])), Judge.create({ answer: { keys: ['1', '4', '2'], split: 2 } })];
  const nonFracSt = nonFrac.map((x) => ['/', '9', x.keys[0]].map((k, i) => x.press(k, i * 400).status).join(' ') + ' form=' + x.form + ' nudge=' + x.nudge(99999));
  check('分数でない答え（整数・小数・あまり）では form も nudge も起きない', nonFracSt.every((x) => !/form(?!=0)/.test(x) && / form=0 nudge=null$/.test(x)), nonFracSt);

  // ---- quickFix に影響しない
  const qf = (seq) => { const x = Judge.create(mk(K('3/2'))); seq.forEach(([k, t]) => x.press(k, t)); return x; };
  // 3分の2 では、1打目でミスになるキーが無い（1〜9 は約分前の分母の1文字目になりうる。0・小数点・「分の」は form）。分子をまちがえてミスにする
  const M = [['3', -20], ['/', -10], ['5', 0]];                                                // 3分の5：時刻 0 でミス
  const q1 = qf(M.concat([['2', 400], ['/', 500], ['3', 600], ['/', 700], ['2', 800]]));       // ミス → 0.4 秒後に打ち直し（途中で swap）
  const q2 = qf(M.concat([['3', 400], ['2', 500], ['/', 600], ['2', 700]]));                   // ミス → 打ち直し（途中で slash）
  const q3 = qf([['2', 0], ['/', 100], ['3', 200], ['/', 300], ['2', 400]]);                   // ミスなし・swap だけ
  const q4 = qf(M.concat([['2', 800], ['/', 900], ['3', 1000], ['/', 1100], ['2', 1200]]));    // ミス → 打ち直しが 0.7 秒より遅い
  const q5 = qf(M.concat([['0', 400], ['.', 450], ['3', 1400], ['/', 1500], ['2', 1600]]));    // ミス → すぐ 0 ． と打った（form）→ 1 秒後に打ち直し：form は「打ち直し」に数えない
  check('quickFix の判定は form に影響されない（ミス1回＋すぐ打ち直しなら、途中に form があっても quickFix。form だけでは quickFix にならない）',
    q1.done && q1.quickFix === true && q1.misses === 1 && q1.form === 1 && q2.done && q2.quickFix === true && q2.form === 1 && q3.done && q3.quickFix === false && q3.misses === 0 && q4.done && q4.quickFix === false && q5.done && q5.quickFix === false && q5.misses === 1 && q5.form === 1,
    { q1: [q1.quickFix, q1.misses, q1.form], q2: [q2.quickFix, q2.misses, q2.form], q3: [q3.quickFix, q3.misses, q3.form], q4: [q4.quickFix, q4.misses, q4.form], q5: [q5.quickFix, q5.misses, q5.form] });

  // ---- expected
  const ex = (keys, typed) => { const x = Judge.create(mk(K(keys))); typed.split('').forEach((k, i) => x.press(k, i * 10)); return x.expected; };
  const exs = { '2/1 で 2（正解の分母）': ex('2/1', '2'), '2/1 で 4（約分前の分母）': ex('2/1', '4'), '2/1 で 10': ex('2/1', '10'), '10/7 で 10': ex('10/7', '10'), '10/7 で 20': ex('10/7', '20'), '8/3 で 1000': ex('8/3', '1000') };
  check("expected：分母として成り立つ数（正解の分母・約分前の分母）を打ち終えていれば '/'（pad.hint にそのまま渡せる）", Object.keys(exs).every((k) => exs[k] === '/'), exs);
  const exn = { '何も打っていない': ex('10/7', ''), '10/7 で 1': ex('10/7', '1'), '10/7 で 2（20 の途中）': ex('10/7', '2'), '2/1 で 1（10 の途中）': ex('2/1', '1'), '35/12 で 12（分子から打っている）': ex('35/12', '12'), '2/1 で 4/（約分前の分子）': ex('2/1', '4/'), '2/1 で 2/': ex('2/1', '2/'), '正解ずみ': ex('2/1', '2/1') };
  check('expected：そのほかは次の正しいキー。約分前の分母・分子の途中と、正解のあとは null',
    JSON.stringify(exn) === JSON.stringify({ '何も打っていない': '1', '10/7 で 1': '0', '10/7 で 2（20 の途中）': null, '2/1 で 1（10 の途中）': null, '35/12 で 12（分子から打っている）': null, '2/1 で 4/（約分前の分子）': null, '2/1 で 2/': '1', '正解ずみ': null }), exn);
  // expected が教えたキーは、必ず受理される（乱数で 4000 通り）
  let seed = 20261225;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const pool = ['2/1', '3/2', '4/3', '5/3', '6/13', '10/7', '12/5', '35/12', '8/3', '3/13', '2/21', '100/7', '7/1'];
  const bad = [];
  let forms = 0;
  let hinted = 0;
  for (let n = 0; n < 4000 && bad.length < 5; n++) {
    const keys = pool[rnd(pool.length)];
    const x = Judge.create(mk(K(keys)));
    const den = keys.split('/')[0];
    let t = 0;
    const log = [];
    for (let step = 0; step < 12 && !x.done; step++) {
      const before = { misses: x.misses, wrong: x.wrong.length, until: x.ignoreUntil, typed: x.typed.join('') };
      // 3回に1回は、助け（assist。第4版。行き止まりなら入力を消して、次のキーを必ず返す）に従う。あとはでたらめ
      const follow = rnd(3) === 0;
      const e = follow ? x.assist(t).key : null;
      if (follow && e == null) bad.push(keys + ' assist が null [' + log.join(' ') + ']');
      const key = e || '0123456789/'[rnd(11)];
      if (follow) { before.typed = x.typed.join(''); }
      t += 400;
      const r = x.press(key, t);
      log.push(key + ':' + r.status);
      if (e && key === e) { hinted++; if (r.status !== 'ok') bad.push(keys + ' assist の ' + e + ' が ' + r.status + ' [' + log.join(' ') + ']'); }
      if (r.status === 'form') {
        forms++;
        if (x.misses !== before.misses || x.wrong.length !== before.wrong || x.ignoreUntil !== before.until) bad.push(keys + ' form でミスの記録が変わった [' + log.join(' ') + ']');
        // swap・decimal は入力が空になって分母の1文字目から。slash は分母（正解の分母でも約分前の分母でも）がそのまま残って「分の」から
        const denOk = before.typed === den || (/^[1-9]\d*$/.test(before.typed) && Number(before.typed) % Number(den) === 0);
        if (r.reason === 'slash' ? !(denOk && x.typed.join('') === before.typed && r.expected === '/') : !((r.reason === 'swap' || r.reason === 'decimal') && x.count === 0 && r.expected === keys[0])) bad.push(keys + ' form のあとの入力・expected が違う [' + log.join(' ') + ']');
        if (x.expected !== r.expected) bad.push(keys + ' form の expected と judge.expected が違う');
      } else if (r.status !== 'miss' && (x.misses !== before.misses)) bad.push(keys + ' miss 以外で misses が増えた [' + log.join(' ') + ']');
      if (x.count !== x.typed.length) bad.push(keys + ' count と typed が合わない');
    }
    // どんな状態からでも、消してから正しい順に打てば正解になる
    if (!x.done) { x.reset(); K(keys).forEach((k, i) => x.press(k, t + 400 + i)); if (!x.done) bad.push(keys + ' 打ち直しても正解にならない [' + log.join(' ') + ']'); }
  }
  check('でたらめに打っても：assist が教えたキーは必ず受理され、form は misses / wrong / ignoreUntil を変えず、打ち直せば必ず正解になる（4000 通り）', bad.length === 0 && forms > 100 && hinted > 500, bad.length ? bad : { forms, hinted });

  // ---- nudge
  j = Judge.create(mk(K('3/2')));
  const n0 = j.nudge(5000);
  j.press('3', 1000);
  const snap = JSON.stringify([j.count, j.typed, j.misses, j.form, j.expected]);
  const n1 = [j.nudge(1000), j.nudge(2199), j.nudge(2200), j.nudge(2200), j.nudge(60000)];
  const pure = snap === JSON.stringify([j.count, j.typed, j.misses, j.form, j.expected]);
  j.press('/', 2300);
  const n2 = [j.nudge(2300), j.nudge(60000)];
  j.press('2', 2400);
  const n3 = j.nudge(60000);
  check("nudge：分母を打ち終えてから 1.2 秒（Judge.NUDGE_MS）何も受理されていなければ '/'。それより前・打つ前・「分の」のあと・正解のあとは null",
    Judge.NUDGE_MS === 1200 && n0 === null && JSON.stringify(n1) === JSON.stringify([null, null, '/', '/', '/']) && JSON.stringify(n2) === '[null,null]' && n3 === null, { n0, n1, n2, n3 });
  check('nudge は副作用なし（毎フレーム呼んでも、入力・ミス・expected が変わらない）', pure);
  j = Judge.create(mk(K('10/7')));
  j.press('1', 0);
  const m1 = j.nudge(5000);                     // 「1」だけでは分母として成り立たない
  j.press('0', 300);
  const m2 = [j.nudge(1499), j.nudge(1500)];
  j.press('7', 1600);                           // 「分の」ぬけ（form）。分母は残る
  const m3 = [j.expected, j.nudge(1600)];
  j.press('/', 1700);
  const m4 = j.nudge(9999);
  check('nudge：2けたの分母は、打ち終えた時刻から数える。form（slash）で分母が残っている間も返す', m1 === null && JSON.stringify(m2) === '[null,"/"]' && JSON.stringify(m3) === '["/","/"]' && m4 === null, { m1, m2, m3, m4 });
  j = Judge.create(mk(K('2/1')));
  j.press('4', 0);                              // 約分前の分母（4分の2 のつもり）
  const l1 = [j.nudge(1199), j.nudge(1200)];
  j.press('/', 1300);
  const l2 = j.nudge(9999);
  j.reset();
  j.press('1', 10000);                          // 10・12… の途中
  const l3 = j.nudge(20000);
  j.reset();
  j.press('2', 20000);                          // 分母 → 「分の」→ ちがう分子 → ミス
  j.press('/', 20010);
  j.press('5', 20020);
  const l4 = [j.misses, j.nudge(30000)];
  j.press('2', 30000);                          // 正解の分母を打ってから消す
  j.reset();
  const l5 = j.nudge(40000);
  check('nudge：約分前の分母（4）でも返す。分母の途中（1）・ミスのあと・reset() のあとは null', JSON.stringify(l1) === '[null,"/"]' && l2 === null && l3 === null && JSON.stringify(l4) === '[1,null]' && l5 === null, { l1, l2, l3, l4, l5 });
  j = Judge.create(mk(K('3/2')));
  j.press('3');
  const real = [j.nudge(), j.nudge(performance.now() + 1300)];
  check('nudge：時刻を省略すると performance.now()（press と同じ時計）', real[0] === null && real[1] === '/', real);

  // ---- 検証で足したもの：打ち方のまちがいの組み合わせ（約分前＋「分の」ぬけ、分子 → 分母、「分の」から、小数で）と strict
  const F = (n, d) => ({ t: 'f', n: String(n), d: String(d) });
  const OP = (v) => ({ t: 'op', v });
  // 式つきの問題（式から「自然に出てくる約分前の分母」が分かる）。keys は '分母/分子'
  const withParts = (keys, parts) => ({ answer: { keys: K(keys) }, parts });
  const runP = (problem, typed, dt) => {
    const x = Judge.create(problem);
    const rs = typed.split('').map((k, i) => x.press(k, 1000 + i * (dt || 300)));
    return { j: x, rs, last: rs[rs.length - 1], all: rs.map((r) => r.status + (r.reason ? ':' + r.reason : '')).join(' ') };
  };
  const lsTyped = ['64', '63', '301', '104', '82', '10003'];              // 6分の4・6分の3・30分の14・10分の4・8分の2・1000分の375
  const ls = [run('3/2', '64'), run('2/1', '63'), run('15/7', '301'), run('5/2', '104'), run('4/1', '82'), run('8/3', '10003')];
  check("約分前の分母のあと「分の」を押さずにその分子を打っても 'form'（slash）：約分前の分母がそのまま残り、expected は '/'（6分の4 を 6 → 4）",
    ls.every((r, i) => r.last.status === 'form' && r.last.reason === 'slash' && r.last.expected === '/' && r.j.expected === '/' && r.j.typed.join('') === lsTyped[i].slice(0, -1) && r.rs.slice(0, -1).every((x) => x.status === 'ok') && untouched(r) && r.j.form === 1), show(ls));
  const lsThen = [run('3/2', '64/43/2'), run('15/7', '3014/1415/7'), run('2/1', '105/52/1')];
  check('そのあと「分の」→ 分子で「やくぶん！」（unreduced）、約分して打てば正解。ミス 0・form 1 回・2けたの分子の2打目も数えない',
    lsThen.every((r) => r.j.done && r.j.misses === 0 && r.j.form === 1 && r.j.unreduced === 1) && lsThen[1].all === 'ok ok form:slash form:slash ok ok unreduced ok ok ok ok', show(lsThen));
  const amb = [run('2/1', '42'), run('2/1', '84'), run('3/2', '96'), run('3/1', '93')];
  check('続けた数字が約分前の分母の続きにも見えるとき（正解 2分の1 に 4 → 2。42 も約分前の分母）は、「分の」ぬけ（slash）を優先する',
    amb.every((r) => r.all === 'ok form:slash' && r.j.count === 1 && untouched(r)), show(amb));
  const natDiv = withParts('2/1', [F(3, 7), OP('÷'), F(6, 7)]);          // 3/7 ÷ 6/7 = 21/42
  const natAdd = withParts('2/1', [F(1, 4), OP('+'), F(1, 4)]);          // 1/4 + 1/4 = 2/4
  const nat = [runP(natDiv, '42/21'), runP(natAdd, '42'), runP(natAdd, '4/2'), runP(withParts('2/1', [F(6, 7), OP('×'), F(7, 12)]), '84/42')];
  check('ただし、その式で自然に出てくる約分前の分母（3/7 ÷ 6/7 の 42分の21、6/7 × 7/12 の 84分の42）は、分母の続きとして受け取る（正しい順で打つ子のじゃまをしない）',
    nat[0].all === 'ok ok ok ok unreduced' && nat[1].all === 'ok form:slash' && nat[2].all === 'ok ok unreduced' && nat[3].all === 'ok ok ok ok unreduced' && nat.every((r) => r.j.misses === 0), show(nat));

  const nd = [run('15/7', '715'), run('11/3', '311'), run('25/12', '1225'), run('35/12', '1235'), run('12/1', '112')];
  check("分子 → 分母 と「分の」なしで打ちきると 'form'（swap）：入力が消え、expected は正解の分母の1文字目（15分の7 を 7 → 1 → 5）。ミスにしない",
    nd.every((r) => r.last.status === 'form' && r.last.reason === 'swap' && r.last.expected === r.j.keys[0] && r.j.count === 0 && untouched(r) && r.j.form === 1 && r.rs.slice(0, -1).every((x) => x.status === 'ok')), show(nd));
  // 分子 → 分母 の並びが、約分前の分母（の途中）にも見えるとき
  const ndPlain = run('3/2', '23');                                        // 式が分からない：231・234… の途中として受け取っておく
  const ndNudge = [ndPlain.j.nudge(10 + 1199), ndPlain.j.nudge(10 + 1200)];      // run() は 10ms おきに打つ（2打目は時刻 10）
  const ndExpected = ndPlain.j.expected;
  const ndSlash = ndPlain.j.press('/', 9000);
  check("分子 → 分母 の並びが約分前の分母の途中にも見えて、式が分からないとき（3分の2 に 2 → 3）は受け取っておく。止まると nudge が '/' を返し、「分の」を押すと swap",
    ndPlain.all === 'ok ok' && ndExpected === null && JSON.stringify(ndNudge) === '[null,"/"]' && ndSlash.status === 'form' && ndSlash.reason === 'swap' && ndPlain.j.count === 0 && ndPlain.j.misses === 0, { all: ndPlain.all, ndNudge, slash: ndSlash.status + ':' + ndSlash.reason });
  const ndCtx = [runP(withParts('3/2', [F(1, 3), OP('+'), F(1, 3)]), '23'), runP(withParts('5/3', [F(1, 5), OP('+'), F(2, 5)]), '35'), runP(withParts('6/1', [F(1, 12), OP('+'), F(1, 12)]), '16')];
  check('式から、その並びが自然な約分前の分母でないと分かるとき（1/3 + 1/3 に 2 → 3、1/5 + 2/5 に 3 → 5）は、その場で swap',
    ndCtx.every((r) => r.last.status === 'form' && r.last.reason === 'swap' && r.j.count === 0 && r.j.misses === 0), show(ndCtx));
  const ndNat = [runP(withParts('2/1', [F(3, 4), OP('×'), F(2, 3)]), '12'), runP(withParts('6/1', [F(1, 9), OP('+'), F(1, 18)]), '162/27'), runP(withParts('3/1', [F(4, 11), OP('×'), F(11, 12)]), '132/44')];
  check('自然な約分前の分母（3/4 × 2/3 の 12、1/9 + 1/18 の 162、4/11 × 11/12 の 132）は swap にせず受け取る',
    ndNat[0].all === 'ok ok' && ndNat[0].j.expected === '/' && ndNat[1].last.status === 'unreduced' && ndNat[2].last.status === 'unreduced' && ndNat.every((r) => r.j.misses === 0 && r.j.form === 0), show(ndNat));

  const first = [run('3/2', '/'), run('35/12', '/'), run('10/7', '/')];
  check("何も打たずに「分の」から押すと 'form'（swap）：expected は正解の分母の1文字目。ミスにしない", first.every((r) => r.last.status === 'form' && r.last.reason === 'swap' && r.last.expected === r.j.keys[0] && r.j.count === 0 && untouched(r)), show(first));
  const dec1 = [run('2/1', '0'), run('2/1', '.'), run('4/3', '0.75', 300), run('8/1', '0.125', 250), run('20/1', '0.05', 300)];
  check("小数で答えようとすると 'form'（decimal）：0・小数点と、小数点に続けて打った数字は受け流す（入力は空のまま。expected は正解の分母の1文字目）。回数は1回",
    dec1.every((r) => r.rs.every((x) => x.status === 'form' && x.reason === 'decimal' && x.expected === r.j.keys[0] && x.count === 0) && r.j.count === 0 && untouched(r) && r.j.form === 1 && r.j.expected === r.j.keys[0]), show(dec1));
  const decThen = (seq) => { const x = Judge.create(mk(K('4/3'))); const out = seq.map(([k, t]) => { const r = x.press(k, t); return r.status + (r.reason ? ':' + r.reason : ''); }); return { j: x, all: out.join(' ') }; };
  const d1 = decThen([['0', 0], ['.', 300], ['7', 600], ['5', 900], ['4', 1900], ['/', 2100], ['3', 2300]]);    // 0.75 → ひと息おいて 4分の3
  const d2 = decThen([['0', 0], ['.', 300], ['4', 500], ['/', 700], ['3', 900]]);                               // 小数点のすぐあとでも、光っている分母の1文字目は受け取る
  const d3 = decThen([['0', 0], ['7', 300]]);                                                                    // 小数点なしの数字は、ふつうに受け取る（0 だけ form）
  const d4 = decThen([['.', 0], ['7', 900]]);                                                                    // 0.8 秒より間があけば、ふつうに受け取る
  check('小数のあと：ひと息おいて分数を打てば正解（ミス 0）。光っている分母の1文字目は、小数点のすぐあとでも受け取る。小数点なし・0.8 秒（Judge.DEC_MS）より後の数字は受け流さない',
    Judge.DEC_MS === 800 && d1.all === 'form:decimal form:decimal form:decimal form:decimal ok ok ok' && d1.j.done && d1.j.misses === 0 && d1.j.form === 1 && d2.all === 'form:decimal form:decimal ok ok ok' && d2.j.done && d3.all === 'form:decimal ok' && d3.j.count === 1 && d4.all === 'form:decimal ok' && d4.j.count === 1,
    { d1: d1.all, d2: d2.all, d3: d3.all, d4: d4.all });
  const nonFracDec = [Judge.create(mk(['5', '6'])), Judge.create(mk(['0', '.', '7', '5'])), Judge.create(mk(['1', '0', '5']))];
  const nfd = [nonFracDec[0].press('0', 0).status, nonFracDec[0].press('.', 400).status, nonFracDec[1].press('0', 0).status + nonFracDec[1].press('.', 10).status, nonFracDec[2].press('.', 0).status];
  check('分数でない答えでは、0・小数点は今までどおり（整数の答えに 0 や小数点はミス、小数の答えの 0 ． は受理）', JSON.stringify(nfd) === '["miss","miss","okok","miss"]' && nonFracDec.every((x) => x.form === 0), nfd);

  // strict：答えを見せたあとは、正解の並びのとおりにだけ受け取る
  const strict = (keys, typed, from) => { const x = Judge.create(mk(K(keys))); const rs = typed.split('').map((k, i) => { if (i === (from || 0)) x.strict = true; return x.press(k, 1000 + i * 400); }); return { j: x, rs, last: rs[rs.length - 1], all: rs.map((r) => r.status + (r.reason ? ':' + r.reason : '')).join(' ') }; };
  const st = { loose: strict('3/2', '6'), numFirst: strict('3/2', '2'), numThen: strict('3/2', '23/2'), slash: strict('3/2', '32/2'), dec: strict('2/1', '0.5'), exact: strict('35/12', '35/12'), wrongNum: strict('3/2', '3/5'), carry: strict('3/2', '6/3/2', 2), off: Judge.create(mk(K('3/2'))).strict };
  check('strict（はじめは false）：約分前の分母（6）は受理せずミス。分子の1文字目から打つと、その場で form（swap）。打ちかけを画面に出さない',
    st.off === false && st.loose.all === 'miss' && st.loose.j.misses === 1 && st.numFirst.all === 'form:swap' && st.numFirst.j.count === 0 && st.numFirst.last.expected === '3' && st.numThen.all === 'form:swap ok ok ok' && st.numThen.j.done && st.numThen.j.misses === 0, { loose: st.loose.all, numFirst: st.numFirst.all, numThen: st.numThen.all });
  check('strict でも：正しい並びは通る、「分の」ぬけ・小数は form のまま、分子ちがいはミス。途中で strict にすると、打ちかけの約分前の入力は次の1打で消える',
    st.exact.j.done && st.exact.j.misses === 0 && st.slash.all === 'ok form:slash ok ok' && st.slash.j.done && st.dec.all === 'form:decimal form:decimal form:decimal' && st.wrongNum.all === 'ok ok miss' && st.carry.all === 'ok ok ok ok ok' && st.carry.j.done && st.carry.j.misses === 0,
    { exact: st.exact.all, slash: st.slash.all, dec: st.dec.all, wrongNum: st.wrongNum.all, carry: st.carry.all });

  // ---- 本物の出題（KG.Learn）の分数の答えで
  if (!HAS_LEARN) { note('shared/learn.js がまだ無いので、本物の出題での確認は省略'); return; }
  const Learn = require('../shared/learn.js');
  let s2 = 777;
  const rng = () => { s2 = (s2 * 1103515245 + 12345) & 0x7fffffff; return s2 / 0x7fffffff; };
  const seen = {};
  const fails = [];
  let fracs = 0;
  for (const sk of Learn.skillsFor(5)) {
    for (let lvl = 0; lvl <= 2; lvl++) {
      for (let i = 0; i < 40; i++) {
        const p = Learn.sample(sk.id, { lvl, rng });
        if (!p || p.answer.keys.indexOf('/') < 0) continue;
        const key = p.answer.keys.join('');
        if (seen[key]) continue;
        seen[key] = true;
        fracs++;
        const [den, num] = key.split('/');
        const a = run(key, num + '/' + key);             // 分子 →「分の」→（form）→ 正しい順
        if (!(a.rs[num.length].status === 'form' && a.rs[num.length].reason === 'swap' && a.j.done && a.j.misses === 0 && a.j.form === 1)) fails.push(sk.id + ' ' + key + ' swap: ' + a.all);
        const b = run(key, den + num + '/' + num);       // 分母 → 分子（form）→「分の」→ 分子
        if (!(b.j.done && b.j.misses === 0 && b.j.form === 1 && b.rs.filter((r) => r.status === 'form').every((r) => r.reason === 'slash'))) fails.push(sk.id + ' ' + key + ' slash: ' + b.all);
        const c = run(key, key);
        if (!(c.j.done && c.j.form === 0 && c.j.misses === 0)) fails.push(sk.id + ' ' + key + ' 正しい順: ' + c.all);
      }
    }
  }
  // 式つきの本物の問題で：その式で自然に出てくる約分前の形（分母どうしの積・通分・与えられた分数）を、
  //   正しい順で打てば unreduced（form にじゃまされない）／「分の」を忘れても form（slash）だけで、そのあと unreduced まで進む
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const naturalForms = (p) => {
    const fr = p.parts.filter((t) => t.t === 'f').map((t) => ({ n: +t.n, d: +t.d }));
    const op = (p.parts.find((t) => t.t === 'op' && t.v !== '=') || {}).v;
    const ints = p.parts.filter((t) => t.t === 'n' && /^\d+$/.test(t.v)).map((t) => +t.v);
    const out = [];
    if (fr.length === 2 && (op === '+' || op === '\u2212')) {
      const sg = op === '+' ? 1 : -1;
      const l = fr[0].d / gcd(fr[0].d, fr[1].d) * fr[1].d;
      out.push([fr[0].n * (l / fr[0].d) + sg * fr[1].n * (l / fr[1].d), l]);
      if (fr[0].d !== fr[1].d) out.push([fr[0].n * fr[1].d + sg * fr[1].n * fr[0].d, fr[0].d * fr[1].d]);      // 同じ分母どうし（11/16 − 3/16）を 16×16＝256 で通分する子はいない
    } else if (fr.length === 2 && op === '\u00d7') out.push([fr[0].n * fr[1].n, fr[0].d * fr[1].d]);
    else if (fr.length === 2 && op === '\u00f7') out.push([fr[0].n * fr[1].d, fr[0].d * fr[1].n]);
    else if (fr.length === 1 && ints.length === 1 && op === '\u00d7') out.push([fr[0].n * ints[0], fr[0].d]);
    else if (fr.length === 1 && ints.length === 1 && op === '\u00f7') out.push([fr[0].n, fr[0].d * ints[0]]);
    else if (fr.length === 1 && !op) out.push([fr[0].n, fr[0].d]);
    return out.filter(([n, d]) => n > 0 && d > 0 && d <= 9999);
  };
  const seenP = {};
  const natFails = [];
  let natN = 0;
  let natSlash = 0;
  s2 = 4321;
  for (const sk of Learn.skillsFor(5)) {
    for (let lvl = 0; lvl <= 2; lvl++) {
      for (let i = 0; i < 120; i++) {
        const p = Learn.sample(sk.id, { lvl, rng });
        if (!p || p.answer.keys.indexOf('/') < 0 || seenP[p.key]) continue;
        seenP[p.key] = true;
        const [den, num] = p.answer.keys.join('').split('/');
        for (const [n, d] of naturalForms(p)) {
          if (n * Number(den) !== Number(num) * d || String(d) === den) continue;        // 値が同じで、まだ約分していない形だけ
          natN++;
          const a = runP(p, d + '/' + n);
          if (!(a.last.status === 'unreduced' && a.j.misses === 0 && a.j.form === 0 && a.rs.slice(0, -1).every((r) => r.status === 'ok'))) natFails.push(p.text + ' ← ' + d + '分の' + n + ': ' + a.all);
          const b = runP(p, '' + d + n + '/' + n);
          if (b.rs.some((r) => r.status === 'form')) natSlash++;
          if (!(b.last.status === 'unreduced' && b.j.misses === 0 && b.rs.every((r) => r.status === 'ok' || r.status === 'unreduced' || (r.status === 'form' && r.reason === 'slash')))) natFails.push(p.text + ' ← ' + d + ' → ' + n + '（「分の」ぬけ）: ' + b.all);
        }
      }
    }
  }
  check('KG.Learn の式つきの問題で、自然な約分前の形 ' + natN + ' 通り：正しい順なら unreduced まで form なしで進む。「分の」を忘れても form（slash）だけで unreduced まで進む（ミス 0）',
    natN >= 300 && natSlash >= natN * 0.9 && natFails.length === 0, natFails.length ? natFails.slice(0, 8) : { natN, natSlash });
  check('KG.Learn の小5の分数の答え ' + fracs + ' 通り：分子から打っても・「分の」を忘れても form（ミス 0）で、そのあと正解まで進む。正しい順なら form は出ない', fracs >= 30 && fails.length === 0, fails.slice(0, 8));
}

async function checkForm(browser) {
  const SETTLE = 160;
  begin('分数の打ち方のまちがい（form）と「分の」の合図（nudge）：実際にタッチで');
  const look = (page) => page.evaluate(() => {
    const s = window.__KG.state();
    const root = document.querySelector('#problem .kg-problem');
    const boxes = Array.from(root.querySelectorAll('.kg-ans-frac .kg-ans-box'));
    const on = (b) => Array.from(b.querySelectorAll('.kg-ans-ch.kg-on')).map((c) => c.textContent).join('');
    const bar = root.querySelector('.kg-ans-sep');
    const hint = document.querySelector('.kg-key.kg-hint');
    const cont = document.querySelector('#problem').getBoundingClientRect();
    const row = root.querySelector('.kg-problem-row').getBoundingClientRect();
    return {
      typed: s.typed, accepting: s.accepting, miss: s.stats.miss, combo: s.stats.combo, key: s.problem && s.problem.key,
      num: on(boxes[0]), den: on(boxes[1]), denActive: boxes[1].classList.contains('kg-active'), barNext: bar.classList.contains('kg-next'), barOn: bar.classList.contains('kg-on'),
      form: root.classList.contains('kg-form'), red: root.classList.contains('kg-miss'), free: root.querySelector('.kg-ans').classList.contains('kg-free'),
      revealed: root.classList.contains('kg-revealed'),
      // 薄く見せている答え（分母の枠の、まだ打っていない正解の字）が見えているか
      faint: Array.from(boxes[1].querySelectorAll('.kg-ans-ch:not(.kg-free-ch)')).filter((c) => !c.classList.contains('kg-on') && getComputedStyle(c).display !== 'none' && getComputedStyle(c).color !== 'rgba(0, 0, 0, 0)').map((c) => c.textContent).join(''),
      hint: hint ? hint.getAttribute('data-kg-key') : null, msg: document.getElementById('msg').textContent,
      inside: row.left >= cont.left - 0.5 && row.right <= cont.right + 0.5 && row.top >= cont.top - 0.5 && row.bottom <= cont.bottom + 0.5,
      judge: (() => { const j = window.__KG.debug.judge(); return j ? { misses: j.misses, form: j.form, count: j.count, expected: j.expected } : null; })(),
    };
  });
  for (const panel of ['', 'game']) {
    const where = panel ? '式パネル大の枠' : 'デモの台';
    const { ctx, page } = await openDemo(browser, VIEWPORTS[0], '?player=yuki&set=form' + (panel ? '&panel=game' : ''));
    await startPlay(page);
    const guide = '下の数 →「分の」→ 上の数';

    // ---- 5分の3：分子から打つ
    let from = await eventCount(page);
    await tap(page, keySel('3'));
    const s1 = await look(page);
    await tap(page, keySel('/'));
    const s2 = await look(page);
    const ev2 = (await eventsOf(page, null, from)).filter((e) => e.type !== 'key').map((e) => e.type + (e.reason ? ':' + e.reason + '>' + e.expected : ''));
    check(where + '：分子（3）→「分の」で form（swap）。ミスも れんぞく も変わらず、入力が消えて分母の枠にカーソルが戻る',
      s1.typed === 1 && s1.den === '3' && s2.typed === 0 && s2.den === '' && s2.num === '' && s2.denActive && !s2.free && s2.miss === 0 && s2.judge.misses === 0 && s2.judge.form === 1 && s2.accepting === true && ev2.join() === 'form:swap>5', { s1, s2, ev2 });
    check(where + '：form のとき、枠は赤くならず（kg-miss なし）kg-form が付き、正解の分母の1文字目（5）がテンキーで光り、打つ順の案内が出る',
      s2.form && !s2.red && s2.hint === '5' && s2.msg === guide && s2.inside, s2);
    if (!panel) await shot(page, 'form-swap');
    await sleep(700);
    const s3 = await look(page);
    check(where + '：kg-form は 0.6 秒で外れる（光っているキーと案内は残る）', !s3.form && s3.hint === '5' && s3.msg === guide, s3);

    // ---- 分母を打って止まる → 1.2 秒で「分の」が光る
    from = await eventCount(page);
    await tap(page, keySel('5'));
    const tDen = Date.now();
    const s4 = await look(page);
    await sleep(Math.max(0, 900 - (Date.now() - tDen)));
    const s5 = await look(page);
    await page.waitForFunction(() => { const h = document.querySelector('.kg-key.kg-hint'); return h && h.getAttribute('data-kg-key') === '/'; }, null, { timeout: 2000 }).catch(() => {});
    const s6 = await look(page);
    const evN = await eventsOf(page, null, from);
    const keyEv = evN.find((e) => e.type === 'key');
    const nudgeEv = evN.filter((e) => e.type === 'nudge');
    const wait = nudgeEv.length ? nudgeEv[0].t - keyEv.t : null;
    check(where + '：分母（5）を受理したら光は消え、0.9 秒後はまだ光らず、1.2 秒で「分の」が光る（nudge は1回だけ。実測 ' + (wait == null ? '-' : Math.round(wait)) + 'ms）',
      s4.typed === 1 && s4.den === '5' && s4.hint === null && s4.barNext && s5.hint === null && s6.hint === '/' && nudgeEv.length === 1 && wait >= 1190 && wait <= 1300 && s6.miss === 0, { s4: s4.hint, s5: s5.hint, s6: s6.hint, wait, nudges: nudgeEv.length });
    if (!panel) await shot(page, 'form-nudge');
    await sleep(400);
    const nudgeAgain = (await eventsOf(page, 'nudge', from)).length;
    await tap(page, keySel('/'));
    const s7 = await look(page);
    from = await eventCount(page);
    await tap(page, keySel('3'));
    const c1 = await eventsOf(page, 'correct', from);
    check(where + '：「分の」を押すと光が消え、分子を打って正解（misses 0・れんぞく 1）。待っている間に nudge をくり返さない',
      s7.hint === null && s7.typed === 2 && s7.barOn && nudgeAgain === 1 && c1.length === 1 && c1[0].misses === 0 && c1[0].key === '1/5+2/5', { s7, nudgeAgain, c1 });

    // ---- 10分の7：分母のあと「分の」を押さずに分子
    await page.waitForFunction(() => window.__KG.state().problem && window.__KG.state().problem.key === '3/10+4/10' && window.__KG.state().accepting);
    from = await eventCount(page);
    await tap(page, keySel('1'));
    await tap(page, keySel('0'));
    await tap(page, keySel('7'));
    await sleep(SETTLE);      // 式が出た直後のはずみ（0.1 秒。行きすぎる動きで、幅いっぱいの式は 3px ほど台からはみ出す）が終わってから、収まりを見る
    const t1 = await look(page);
    const evS = (await eventsOf(page, null, from)).filter((e) => e.type !== 'key').map((e) => e.type + (e.reason ? ':' + e.reason + '>' + e.expected : ''));
    check(where + '：分母（10）→ 分子（7）で form（slash）。分母は残り（枠は 10 のまま）、「分の」の横棒とテンキーの「分の」が光る。ミス 0・れんぞく 1 のまま',
      t1.typed === 2 && t1.den === '10' && t1.num === '' && t1.barNext && !t1.free && t1.form && !t1.red && t1.hint === '/' && t1.msg === guide && t1.miss === 0 && t1.combo === 1 && t1.judge.misses === 0 && t1.judge.expected === '/' && evS.join() === 'form:slash>/' && t1.inside, { t1, evS });
    if (!panel) await shot(page, 'form-slash');
    await sleep(1500);
    const nudgeAfterForm = (await eventsOf(page, 'nudge', from)).length;
    await tap(page, keySel('/'));
    from = await eventCount(page);
    await tap(page, keySel('7'));
    const c2 = await eventsOf(page, 'correct', from);
    check(where + '：そのあと「分の」→ 7 で正解（misses 0・れんぞく 2）。form で光らせたあとは nudge を重ねて出さない', c2.length === 1 && c2[0].misses === 0 && nudgeAfterForm === 0 && (await state(page)).stats.combo === 2, { c2, nudgeAfterForm });

    // ---- 35分の12：分子（2けた）から → swap、分母のあと「分の」なしで 1 → 2
    await page.waitForFunction(() => window.__KG.state().problem && window.__KG.state().problem.key === '2/5×6/7' && window.__KG.state().accepting);
    from = await eventCount(page);
    await tap(page, keySel('1'));
    await tap(page, keySel('2'));
    const u1 = await look(page);
    await tap(page, keySel('/'));
    const u2 = await look(page);
    for (const k of ['3', '5', '1', '2']) await tap(page, keySel(k));
    const u3 = await look(page);
    const evU = (await eventsOf(page, null, from)).filter((e) => e.type !== 'key').map((e) => e.type + (e.reason ? ':' + e.reason : ''));
    check(where + '：分母の候補でない数（12）でも、分子を打っている途中は受け取って見せ（分母の枠に 12）、「分の」で swap。続けて 35 → 1 → 2 と打つと slash（2打目もミスにしない）',
      u1.typed === 2 && u1.den === '12' && u2.typed === 0 && u2.den === '' && u2.hint === '3' && u3.typed === 2 && u3.den === '35' && u3.num === '' && u3.hint === '/' && u3.miss === 0 && u3.judge.form === 2 && evU.join() === 'form:swap,form:slash,form:slash', { u1, u2, u3, evU });
    // 本当の計算まちがいは赤くなってミス
    await tap(page, keySel('/'));
    await tap(page, keySel('9'));
    const u4 = await look(page);
    check(where + '：分子がちがう（35分の9…）は、今までどおりミス（赤くなり、ミス 1、れんぞく 0）', u4.miss === 1 && u4.combo === 0 && u4.red && u4.typed === 0 && u4.judge.misses === 1 && u4.judge.form === 2, u4);

    // ---- 4分の2（1/4 + 1/4）：約分しないうえに「分の」も忘れる（4 → 2）
    await sleep(420);
    for (const k of ['3', '5', '/', '1', '2']) await tap(page, keySel(k));
    await page.waitForFunction(() => window.__KG.state().problem && window.__KG.state().problem.key === '1/4+1/4' && window.__KG.state().accepting);
    from = await eventCount(page);
    await tap(page, keySel('4'));
    const v1 = await look(page);
    await tap(page, keySel('2'));
    await sleep(SETTLE);      // 式が出た直後のはずみ（0.1 秒。行きすぎる動きで、幅いっぱいの式は 3px ほど台からはみ出す）が終わってから、収まりを見る
    const v2 = await look(page);
    const evV = (await eventsOf(page, null, from)).filter((e) => e.type !== 'key').map((e) => e.type + (e.reason ? ':' + e.reason + '>' + e.expected : ''));
    check(where + '：約分前の分母（4）を打つと、横棒も「次はここ」と光る。続けて分子（2）を打つと form（slash）：分母の 4 は残り、「分の」が光る。ミスは増えない（42 を分母として受け取らない）',
      v1.typed === 1 && v1.den === '4' && v1.barNext && v2.typed === 1 && v2.den === '4' && v2.num === '' && v2.barNext && v2.form && !v2.red && v2.hint === '/' && v2.msg === guide && v2.miss === 1 && v2.judge.misses === 0 && v2.judge.form === 1 && v2.judge.expected === '/' && evV.join() === 'form:slash>/' && v2.inside, { v1, v2, evV });
    if (!panel) await shot(page, 'form-slash-unreduced');
    from = await eventCount(page);
    await tap(page, keySel('/'));
    await tap(page, keySel('2'));
    const v3 = await look(page);
    const evU2 = (await eventsOf(page, null, from)).filter((e) => e.type !== 'key').map((e) => e.type + (e.entered ? ':' + e.entered : ''));
    check(where + '：そのあと「分の」→ 2 で「やくぶん！」（打った 4分の2 を少し見せる。ミスにしない）', evU2.join() === 'unreduced:4/2' && v3.msg === 'やくぶん！' && v3.den === '4' && v3.num === '2' && v3.miss === 1 && !v3.red, { v3, evU2 });
    if (!panel) await shot(page, 'form-unreduced');
    await sleep(700);
    from = await eventCount(page);
    for (const k of ['2', '/', '1']) await tap(page, keySel(k));
    const c4 = await eventsOf(page, 'correct', from);
    check(where + '：約分して 2分の1 と打てば正解（この問題の misses は 0）', c4.length === 1 && c4[0].misses === 0 && c4[0].key === '1/4+1/4', c4);

    // ---- 45分 = □時間（分数で）：小数で答えようとする（0 → ． → 7 → 5）
    await page.waitForFunction(() => window.__KG.state().problem && window.__KG.state().problem.key === '45分=□時間' && window.__KG.state().accepting);
    from = await eventCount(page);
    await tap(page, keySel('0'));
    const w1 = await look(page);
    for (const k of ['.', '7', '5']) await tap(page, keySel(k));
    await sleep(SETTLE);      // 式が出た直後のはずみ（0.1 秒。行きすぎる動きで、幅いっぱいの式は 3px ほど台からはみ出す）が終わってから、収まりを見る
    const w2 = await look(page);
    const evW = (await eventsOf(page, null, from)).filter((e) => e.type !== 'key').map((e) => e.type + (e.reason ? ':' + e.reason + '>' + e.expected : ''));
    check(where + '：0 を打つと form（decimal）：赤くならず、「分数で」と打つ順の案内が出る。キーは光らせない（第4版：まだ計算していない子に分母の1文字目を教えない）。続けた ． 7 5 も受け流す（枠は空のまま・ミスは増えない）',
      w1.typed === 0 && w1.form && !w1.red && w1.hint === null && w1.msg === '分数で：' + guide && w2.typed === 0 && w2.den === '' && w2.num === '' && w2.hint === null && w2.miss === 1 && w2.judge.misses === 0 && w2.judge.form === 1 && evW.join() === 'form:decimal>4,form:decimal>4,form:decimal>4,form:decimal>4' && w2.inside, { w1, w2, evW });
    if (!panel) await shot(page, 'form-decimal');
    await sleep(900);
    from = await eventCount(page);
    for (const k of ['4', '/', '3']) await tap(page, keySel(k));
    const c5 = await eventsOf(page, 'correct', from);
    check(where + '：ひと息おいて 4分の3 と打てば正解（misses 0）', c5.length === 1 && c5[0].misses === 0, c5);
    await ctx.close();
  }

  // ---- 答えを見せたあと（2回ミス）：打ちかけで薄い答えを隠さない（judge.strict）
  {
    const { ctx, page } = await openDemo(browser, VIEWPORTS[0], '?player=yuki&set=form');
    await startPlay(page);
    for (let n = 0; n < 2; n++) {
      for (const k of ['5', '/', '9']) await tap(page, keySel(k));      // 5分の9：分子がちがう → ミス
      await sleep(420);
    }
    const r0 = await look(page);
    await tap(page, keySel('3'));                                       // 見せたあと、分子（上の数）から打つ
    const r1 = await look(page);
    await sleep(700);
    await tap(page, keySel('1'));                                       // 約分前の分母（10・15…）の1文字目
    const r2 = await look(page);
    const strictOn = await page.evaluate(() => window.__KG.debug.judge().strict);
    check('2回ミスして答えを見せると、judge が strict になる。薄い答え（分母の 5）とテンキーの光（5）が出ている', r0.revealed && strictOn === true && r0.faint === '5' && r0.hint === '5' && r0.miss === 2, { r0, strictOn });
    check('見せたあと分子（3）から打っても、分母の枠に 3 と出て薄い答えを隠さない：その場で form（ミスにしない）。薄い答えと光は残る',
      r1.typed === 0 && !r1.free && r1.den === '' && r1.faint === '5' && r1.hint === '5' && r1.miss === 2 && r1.judge.form === 1 && r1.revealed, r1);
    check('見せたあとは、約分前の分母になりうる数字（1）も受け取らない（ミス。枠には出ない。薄い答えは残る）', r2.typed === 0 && !r2.free && r2.den === '' && r2.faint === '5' && r2.miss === 3 && r2.revealed, r2);
    await sleep(420);
    const from2 = await eventCount(page);
    for (const k of ['5', '/', '3']) await tap(page, keySel(k));
    const cr = await eventsOf(page, 'correct', from2);
    check('見えている答えのとおりに打てば正解になる', cr.length === 1 && cr[0].revealed === true, cr);
    await ctx.close();
  }

  // ---- ProblemView.form() を自分で呼ぶ・judge と problem が別のとき
  {
    const { ctx, page } = await openDemo(browser, VIEWPORTS[0], '?player=yuki&set=form');
    await startPlay(page);
    const r = await page.evaluate(async () => {
      const v = window.__KG.debug.view;
      const root = v.el;
      const p = window.__KG.debug.problem();
      const out = { has: typeof v.form === 'function' };
      // 同じ problem から別に作った judge（いちばん新しい judge）が form を返すと、表示している view が自分でゆれる
      const j = KG.Judge.create(p);
      j.press('3', 0);
      const r1 = j.press('/', 10);
      out.auto = r1.status === 'form' && root.classList.contains('kg-form');
      await new Promise((res) => setTimeout(res, 700));
      out.cleared = !root.classList.contains('kg-form');
      // problem の写しから作った judge では自動では動かない。ゲームが view.form() を呼べば同じ見た目になる
      const copy = JSON.parse(JSON.stringify(p));
      const j2 = KG.Judge.create(copy);
      j2.press('5', 0);
      const r2 = j2.press('3', 10);
      out.copyNoAuto = r2.status === 'form' && r2.reason === 'slash' && !root.classList.contains('kg-form');
      v.form();
      v.form();
      out.manual = root.classList.contains('kg-form');
      // 分数でない問題・問題なしでも例外にならない
      v.show({ key: '7×8', skill: 'x', text: '7 × 8', parts: [{ t: 'n', v: '7' }, { t: 'op', v: '×' }, { t: 'n', v: '8' }], answer: { type: 'int', keys: ['5', '6'], text: '56', unit: '' }, symbols: [], note: '', hint: '' });
      v.form();
      v.clear();
      v.form();
      out.safe = true;
      return out;
    });
    check('view.form()：同じ problem の judge が form を返すと自動でゆれる（ゲームは呼ばなくてよい）。自分で呼んでもよく、問題が無くても例外にならない',
      r.has && r.auto && r.cleared && r.copyNoAuto && r.manual && r.safe, r);
    await ctx.close();
  }
}

// ------------------------------------------------------------------ L. 第4版：光らせてよいキー（light）・助け（assist）・「分の」の2度押し・約分前を分子から・小数の続き

function checkJudgeV4() {
  begin('判定：light・assist・「分の」の2度押し・約分前を分子から・小数の続き（第4版。Node で直接）');
  const { Judge } = require('../shared/pad.js');
  const K = (text) => text.split('');
  const F = (n, d) => ({ t: 'f', n: String(n), d: String(d) });
  const OP = (v) => ({ t: 'op', v });
  const mk = (keys, parts) => (parts ? { answer: { keys: K(keys) }, parts } : { answer: { keys: K(keys) } });
  const tag = (r) => r.status + (r.reason ? ':' + r.reason : '') + (r.status === 'form' ? '>' + r.light : '');
  const run = (keys, typed, o) => {
    o = o || {};
    const j = Judge.create(mk(keys, o.parts));
    const rs = typed.split('').map((k, i) => { if (i === o.strictAt) j.strict = true; return j.press(k, 1000 + i * (o.dt || 300)); });
    return { j, rs, last: rs[rs.length - 1], all: rs.map(tag).join(' ') };
  };
  const clean = (r) => r.j.misses === 0 && r.j.wrong.length === 0 && r.j.ignoreUntil === 0;

  // ---- light：光らせてよいキー
  const L = {
    '分子 →「分の」（3分の2 に 2 /）': run('3/2', '2/').all,
    '2けたの分子 →「分の」（35分の12 に 1 2 /）': run('35/12', '12/').all,
    '分子 → 分母（15分の7 に 7 1 5）': run('15/7', '715').all,
    '「分の」ぬけ（3 2）': run('3/2', '32').all,
    '「分の」から': run('3/2', '/').all,
    '0 から': run('3/2', '0').all,
    '小数点から': run('3/2', '.').all,
    '小数で打ちきる（0.75）': run('4/3', '0.75').all,
  };
  check("form の light：分子を打ち終えてからの swap は正解の分母の1文字目、slash は '/'。「分の」・0・小数点から打ち始めたときは null（案内の文だけ。答えの一部を教えない）",
    JSON.stringify(L) === JSON.stringify({
      '分子 →「分の」（3分の2 に 2 /）': 'ok form:swap>3', '2けたの分子 →「分の」（35分の12 に 1 2 /）': 'ok ok form:swap>3', '分子 → 分母（15分の7 に 7 1 5）': 'ok ok form:swap>1',
      '「分の」ぬけ（3 2）': 'ok form:slash>/', '「分の」から': 'form:swap>null', '0 から': 'form:decimal>null', '小数点から': 'form:decimal>null',
      '小数で打ちきる（0.75）': 'form:decimal>null form:decimal>null form:decimal>null form:decimal>null',
    }), L);
  const compat = [run('3/2', '/'), run('3/2', '0'), run('4/3', '0.75'), run('3/2', '2/'), run('3/2', '32')];
  check('expected は今までどおり残る（互換）：swap・decimal は正解の分母の1文字目、slash は \'/\'。light は form のときだけ付く',
    compat.slice(0, 4).every((r) => r.last.expected === r.j.keys[0]) && compat[4].last.expected === '/' && run('3/2', '3').last.light === undefined && run('3/2', '5/').last.light === undefined, compat.map((r) => r.last.expected));
  const LS = { '「分の」から': run('3/2', '/', { strictAt: 0 }).all, '0 から': run('3/2', '0', { strictAt: 0 }).all, '分子から': run('3/2', '2', { strictAt: 0 }).all, '分母のあと分子': run('3/2', '32', { strictAt: 0 }).all, '分母 →「分の」のあと 0': run('10/7', '10/7', { strictAt: 0 }).all };
  check('答えを見せたあと（strict）の form は、どの打ち方でも light が次のキー（隠すものが無い。光を消さない）',
    LS['「分の」から'] === 'form:swap>3' && LS['0 から'] === 'form:decimal>3' && LS['分子から'] === 'form:swap>3' && LS['分母のあと分子'] === 'ok form:slash>/' && LS['分母 →「分の」のあと 0'] === 'ok ok ok ok', LS);

  // ---- 「分の」の2度押し
  const rep = [run('3/2', '3//'), run('10/7', '10//'), run('2/1', '4//', { parts: [F(1, 4), OP('+'), F(1, 4)] }), run('3/2', '4//', { parts: [F(1, 2), OP('+'), F(1, 6)] })];
  const repSnap = (keys, typed, o) => { const a = run(keys, typed, o); const before = JSON.stringify(a.j) + a.j.nudge(1e9); const r = a.j.press('/', 99999); return r.status === 'ignored' && r.reason === 'repeat' && JSON.stringify(a.j) + a.j.nudge(1e9) === before; };
  check("「分の」の2度押しは 'ignored'（reason:'repeat'）：ミスにしない・入力も回数も変えない（正解の分母・約分前の分母・分子から打った途中、どれでも）",
    rep.every((r) => r.last.status === 'ignored' && r.last.reason === 'repeat' && clean(r) && r.j.form === 0 && r.j.count === r.rs.length - 1 && r.j.typed[r.j.count - 1] === '/')
    && repSnap('3/2', '3/') && repSnap('35/12', '35/') && repSnap('2/1', '10/'), rep.map((r) => r.all));
  const repThen = [run('3/2', '3//2'), run('10/7', '10///7'), run('2/1', '4//22/1', { parts: [F(1, 4), OP('+'), F(1, 4)] })];
  check('2度押しのあと、そのまま分子を打てば正解（3 / / 2）。約分前なら「やくぶん！」まで進む。ミス 0',
    repThen[0].j.done && repThen[1].j.done && repThen[2].j.done && repThen[2].j.unreduced === 1 && repThen.every((r) => r.j.misses === 0 && r.j.form === 0), repThen.map((r) => r.all));
  const repNot = [run('3/2', '3/2/'), run('10/7', '10/7/'), run('3/2', '/'), run('35/12', '35/1/')];
  check('2度押しでない「分の」は今までどおり（正解のあとは ignored、何も打たずに押せば swap、分子の途中で押せばミス）',
    repNot[0].last.status === 'ignored' && repNot[0].last.reason === undefined && repNot[0].j.done && repNot[2].last.status === 'form' && repNot[3].last.status === 'miss' && repNot[3].j.misses === 1, repNot.map((r) => r.all));
  const nf = [Judge.create({ answer: { keys: ['5', '6'] } }), Judge.create({ answer: { keys: ['0', '.', '7', '5'] } }), Judge.create({ answer: { keys: ['3', '2'], split: 1 } })];
  const nfS = nf.map((x) => [x.press('/', 0).status, x.press('/', 400).status].join(' ') + ' ' + x.misses);
  check('分数でない答え（整数・小数・あまり）の「分の」は、2度押しても今までどおりミス', nfS.every((x) => x === 'miss miss 2'), nfS);

  // ---- assist：固まった子を助ける
  const as = (keys, typed, o) => {
    o = o || {};
    const a = run(keys, typed, o);
    if (o.strict) a.j.strict = true;
    const counts = JSON.stringify([a.j.misses, a.j.form, a.j.unreduced, a.j.order, a.j.wrong.length]);
    const e = a.j.expected;
    const r = a.j.assist(50000);
    const again = a.j.assist(50001);
    const first = a.j.press(r.key, 50002).status;
    return { key: r.key, cleared: r.cleared, e, first, again: again.key === r.key && again.cleared === false,
      same: counts === JSON.stringify([a.j.misses, a.j.form, a.j.unreduced, a.j.order, a.j.wrong.length]) };
  };
  const A = {
    '何も打っていない（10分の7）': as('10/7', ''),
    '分母の途中（1）': as('10/7', '1'),
    '分母を打ち終えた（10）': as('10/7', '10'),
    '「分の」まで（10 /）': as('10/7', '10/'),
    '100分の7 と打ちかけて止まった（1 0 0 / 7）': as('10/7', '100/7'),
    '約分前の分母を打ち終えた（100）': as('10/7', '100'),
    '約分前の分母の途中（2分の1 に 1）': as('2/1', '1'),
    '約分前の分子の途中（2分の1 に 4 /）': as('2/1', '4/'),
    '分子 → 分母 と打って止まった（3分の2 に 2 3）': as('3/2', '23'),
    '分子から打ちかけた（35分の12 に 1 2）': as('35/12', '12'),
    '約分前を分子から打ちかけた（1/2 + 1/6 に 4 /）': as('3/2', '4/', { parts: [F(1, 2), OP('+'), F(1, 6)] }),
    '答えを見せたあと・何も打っていない': as('10/7', '', { strict: true }),
    '答えを見せたあと・正しい途中（1）': as('10/7', '1', { strict: true }),
    '答えを見せたあと・約分前の打ちかけが残っている（4）': as('2/1', '4', { strict: true }),
    '整数の途中（105 に 1 0）': as('105', '10'),
    '小数の途中（0.75 に 0 .）': as('0.75', '0.'),
  };
  const want = {
    '何も打っていない（10分の7）': ['1', false], '分母の途中（1）': ['0', false], '分母を打ち終えた（10）': ['/', false], '「分の」まで（10 /）': ['7', false],
    '100分の7 と打ちかけて止まった（1 0 0 / 7）': ['1', true], '約分前の分母を打ち終えた（100）': ['/', false], '約分前の分母の途中（2分の1 に 1）': ['2', true],
    '約分前の分子の途中（2分の1 に 4 /）': ['2', true], '分子 → 分母 と打って止まった（3分の2 に 2 3）': ['3', true], '分子から打ちかけた（35分の12 に 1 2）': ['3', true],
    '約分前を分子から打ちかけた（1/2 + 1/6 に 4 /）': ['3', true],
    '答えを見せたあと・何も打っていない': ['1', false], '答えを見せたあと・正しい途中（1）': ['0', false], '答えを見せたあと・約分前の打ちかけが残っている（4）': ['2', true],
    '整数の途中（105 に 1 0）': ['5', false], '小数の途中（0.75 に 0 .）': ['7', false],
  };
  check('assist：行き止まりの打ちかけ（expected が null・答えを見せたあとに残った約分前）だけ消して正解の1文字目を返す。正しい途中・分母を打ち終えた所は消さずに次のキー',
    Object.keys(want).every((k) => A[k].key === want[k][0] && A[k].cleared === want[k][1]), Object.keys(A).map((k) => k + ': ' + A[k].e + ' → ' + A[k].key + (A[k].cleared ? '（消した）' : '')));
  check('assist：返ったキーはすぐ押しても受理される。2度目は同じキーで cleared は false。ミス・form などの回数は変えない', Object.keys(A).every((k) => A[k].first === 'ok' && A[k].again && A[k].same), Object.keys(A).filter((k) => !(A[k].first === 'ok' && A[k].again && A[k].same)));
  const doneJ = run('3/2', '3/2').j;
  const noKeys = Judge.create({ answer: { keys: [] } }).assist(0);
  check('assist：正解のあとは { key:null, cleared:false }（答えの無い問題でも例外にならない）', JSON.stringify(doneJ.assist(9)) === '{"key":null,"cleared":false}' && noKeys.key === null && noKeys.cleared === false, { done: doneJ.assist(9), noKeys });
  // 小数の続きを受け流している最中でも、assist が返したキーは受け取る
  const dj = Judge.create(mk('8/7'));
  dj.press('0', 0); dj.press('.', 300);
  const dAssist = dj.assist(400);
  const dPress = dj.press(dAssist.key, 450);
  check('assist：小数の続きを受け流している最中（0 ．のすぐあと）でも、返したキー（8）は受理される', dAssist.key === '8' && dAssist.cleared === false && dPress.status === 'ok', { dAssist, st: dPress.status });
  // どんな打ちかけからでも：assist のキーを順に押せば、ミスを増やさずに正解になる（乱数 3000 通り）
  let seed = 4649;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const pool = [['2/1', [F(1, 4), OP('+'), F(1, 4)]], ['2/1', null], ['3/2', [F(1, 2), OP('+'), F(1, 6)]], ['10/7', null], ['35/12', [F(2, 5), OP('×'), F(6, 7)]], ['8/7', null], ['12/5', null], ['100/7', null], ['4/3', null], ['25/3', null], ['56', null], ['0.75', null], ['105', null]];
  const badA = [];
  let chains = 0;
  let clearedN = 0;
  for (let n = 0; n < 3000 && badA.length < 5; n++) {
    const [keys, parts] = pool[rnd(pool.length)];
    const x = Judge.create(mk(keys, parts));
    let t = 0;
    const log = [];
    const len = rnd(7);
    for (let i = 0; i < len && !x.done; i++) { t += [120, 400, 900][rnd(3)]; const k = '0123456789./'[rnd(12)]; log.push(k); x.press(k, t); }
    if (rnd(4) === 0) x.strict = true;
    if (x.done) continue;
    chains++;
    const m0 = x.misses;
    t += 6000;
    for (let step = 0; step < keys.length + 3 && !x.done; step++) {
      const a = x.assist(t);
      if (a.cleared) clearedN++;
      if (a.key == null) { badA.push(keys + ' ← ' + log.join('') + ': null'); break; }
      t += 1;
      const r = x.press(a.key, t);
      if (r.status !== 'ok') { badA.push(keys + ' ← ' + log.join('') + ': ' + a.key + ' が ' + r.status); break; }
    }
    if (!x.done || x.misses !== m0) badA.push(keys + ' ← ' + log.join('') + ': 正解にならない／ミスが増えた');
  }
  check('assist：でたらめな打ちかけ ' + chains + ' 通りのどこからでも、返るキーを順に押せば必ず受理されて正解になる（null なし・ミスは増えない）', badA.length === 0 && chains > 2000 && clearedN > 200, badA.length ? badA : { chains, clearedN });

  // ---- 約分前を分子から（第4版）
  const q14 = [F(1, 4), OP('+'), F(1, 4)];           // = 2/4 → 1/2
  const q26 = [F(1, 2), OP('+'), F(1, 6)];           // = 4/6 → 2/3
  const q68 = [F(3, 8), OP('+'), F(3, 8)];           // = 6/8 → 3/4
  const q39 = [F(1, 9), OP('+'), F(2, 9)];           // = 3/9 → 1/3
  const q69 = [F(4, 9), OP('+'), F(2, 9)];           // = 6/9 → 2/3
  const sw = [run('2/1', '2/4', { parts: q14 }), run('3/2', '4/6', { parts: q26 }), run('4/3', '6/8', { parts: q68 }), run('3/1', '3/9', { parts: q39 }), run('3/2', '6/9', { parts: q69 }), run('2/1', '4/8', { parts: [F(1, 8), OP('+'), F(3, 8)] })];
  check("約分していない分数を分子から打ちきると 'form'（swap）：1/4 + 1/4 に 2 →「分の」→ 4、1/2 + 1/6 に 4 →「分の」→ 6。ミスにしない・入力は消える・light は、その子が打った約分前の分母の1文字目（案内の文の「下の数」。約分した答えの分母は教えない）",
    sw.every((r) => r.last.status === 'form' && r.last.reason === 'swap' && r.last.light === r.last.got && r.last.expected === r.j.keys[0] && r.j.count === 0 && clean(r) && r.j.form === 1 && r.rs.slice(0, -1).every((x) => x.status === 'ok') && r.last.entered.length === r.rs.length), sw.map((r) => r.all));
  const swThen = [run('2/1', '2/44/22/1', { parts: q14 }), run('3/2', '4/66/43/2', { parts: q26 })];
  check('そのあと正しい順（分母 →「分の」→ 分子）で打てば「やくぶん！」（unreduced）、約分して正解。これで正解になることはない（消して打ち直し）',
    swThen.every((r) => r.j.done && r.j.misses === 0 && r.j.form === 1 && r.j.unreduced === 1) && swThen[0].all === 'ok ok form:swap>4 ok ok unreduced ok ok ok' && swThen[1].all === 'ok ok form:swap>6 ok ok unreduced ok ok ok', swThen.map((r) => r.all));
  const swMiss = {
    '分母がちがう（1/2 + 1/6 に 4 / 5）': run('3/2', '4/5', { parts: q26 }),
    '式から出てこない分母（1/2 + 1/6 に 8 / 12 の 8 /）': run('3/2', '8/', { parts: [F(1, 3), OP('+'), F(1, 3)] }),
    '式が分からない（parts なし）に 4 /': run('3/2', '4/'),
    '式が分からない（parts なし）に 2 / 4': run('2/1', '2/4'),
    '分母が2けた（3/10 + 1/5 の 10分の5 を 5 /）': run('2/1', '5/', { parts: [F(3, 10), OP('+'), F(1, 5)] }),
    '分子がちがう（1/4 + 1/4 に 2 / 3）': run('2/1', '2/3', { parts: q14 }),
  };
  check('それ以外は今までどおりミス：分母がちがう・式から出てこない分母・式の分からない問題・分母が2けた（途中まで受理すると、5分の1 と答えた子が何も起きないまま待つため）',
    Object.keys(swMiss).every((k) => swMiss[k].last.status === 'miss' && swMiss[k].j.misses === 1 && swMiss[k].j.form === 0), Object.keys(swMiss).map((k) => k + ': ' + swMiss[k].all));
  const bar = run('3/2', '4/', { parts: q26 });
  const barState = { all: bar.all, typed: bar.j.typed.join(''), expected: bar.j.expected, nudge: bar.j.nudge(99999), loose: bar.last.loose };
  check('分子のあとの「分の」を受理するのは、分母が1けたのときだけ（1/2 + 1/6 に 4 /）：次の1打で swap（6）かミス（ほかの数字）かが必ず決まる。expected・nudge は null',
    barState.all === 'ok ok' && barState.typed === '4/' && barState.expected === null && barState.nudge === null && barState.loose === true
    && '012345789.'.split('').every((k) => run('3/2', '4/' + k, { parts: q26 }).last.status === 'miss') && run('3/2', '4/6', { parts: q26 }).last.status === 'form', barState);
  const swStrict = run('2/1', '2/4', { parts: q14, strictAt: 0 });
  check('答えを見せたあと（strict）は、約分前を分子から打っても受け取らない（2 / は正しい並びなので受理、4 はミス）', swStrict.all === 'ok ok miss' && swStrict.j.misses === 1, swStrict.all);
  const natKeep = [run('2/1', '4/2', { parts: q14 }), run('3/2', '6/4', { parts: q26 }), run('2/1', '42', { parts: q14 })];
  check('正しい順の約分前（4 →「分の」→ 2）・「分の」ぬけ（4 → 2）は今までどおり（unreduced・slash）', natKeep[0].last.status === 'unreduced' && natKeep[1].last.status === 'unreduced' && natKeep[2].all === 'ok form:slash>/', natKeep.map((r) => r.all));

  // ---- 小数の続き（第4版）
  const dec = {
    '0.875（8分の7。8 は分母の1文字目）': run('8/7', '0.875'),
    '0.1（10分の1。1 は分母の1文字目）': run('10/1', '0.1'),
    '0.12（25分の3。2 は分母の1文字目）': run('25/3', '0.12'),
    '0.01（100分の1）': run('100/1', '0.01'),
    '0.33（3分の1）': run('3/1', '0.33'),
    '0.67（3分の2。四捨五入した数字）': run('3/2', '0.67'),
  };
  check('「0 → ．」のあと 0.8 秒以内に続けた数字は、正解の分母の1文字目と同じでも、正解を小数にしたときのその位の数字なら受け流す（0.875 の 8、0.1 の 1）。入力は空・ミス 0・form 1 回・光らせない',
    Object.keys(dec).every((k) => dec[k].rs.every((r) => r.status === 'form' && r.reason === 'decimal' && r.light === null && r.count === 0) && dec[k].j.count === 0 && clean(dec[k]) && dec[k].j.form === 1), Object.keys(dec).map((k) => k + ': ' + dec[k].all));
  const decKeep = {
    '小数点だけ（指すべり）のあとの分母（. 8 / 7）': run('8/7', '.8/7'),
    '0 だけのあとの分母（0 8 / 7）': run('8/7', '08/7'),
    '0 ．のあと、その位の数字でない分母の1文字目（2分の1 に 0 . 2 / 1）': run('2/1', '0.2/1'),
    '0.1 のあと続けて 10分の1（2つ目の 1 は小数第2位の数字ではない）': run('10/1', '0.110/1'),
    '0 ．のあと 0.8 秒より後の分母（0 . ‥ 8 / 7）': (() => { const j = Judge.create(mk('8/7')); const rs = [j.press('0', 0), j.press('.', 300), j.press('8', 1200), j.press('/', 1500), j.press('7', 1800)]; return { j, rs, all: rs.map(tag).join(' ') }; })(),
  };
  check('小数をやめて分数を打ち始めた子のじゃまはしない：小数点だけ・0 だけのあと、その位の数字でない数字、0.8 秒より後は、分母の1文字目を今までどおり受け取って正解まで進む',
    Object.keys(decKeep).every((k) => decKeep[k].j.done && decKeep[k].j.misses === 0), Object.keys(decKeep).map((k) => k + ': ' + decKeep[k].all));
  const decLong = run('3/1', '0.33333', { dt: 200 });
  check('受け流すのは小数第4位まで（3分の1 に 0.3333… と打ち続けても、5けた目の 3 は分母として受け取る。いつまでも受け流さない）', decLong.all.split(' ').slice(0, 6).every((x) => x === 'form:decimal>null') && decLong.rs[6].status === 'ok' && decLong.j.typed[0] === '3', decLong.all);

  // ---- まちがった答えが正解にならない（12 キーの総当たり。長さ 4 まで）
  const wrongDone = [];
  let walked = 0;
  for (const [keys, parts] of [['2/1', q14], ['3/2', q26], ['4/3', q68], ['8/7', null], ['10/1', null]]) {
    const walk = (seq) => {
      const x = Judge.create(mk(keys, parts));
      let raw = [];
      for (let i = 0; i < seq.length; i++) {
        const empty = x.count === 0;
        const r = x.press(seq[i], 1000 + i * 400);
        if (empty && r.status === 'ok') raw = [];
        if (r.status === 'ok') raw.push(seq[i]);
        else if (!(r.status === 'form' && r.reason === 'slash') && r.status !== 'ignored') raw = ['?'];
      }
      walked++;
      if (x.done) { if (x.typed.join('') !== keys || raw.join('') !== keys) wrongDone.push(keys + ' ← ' + seq.join(' ')); return; }
      if (seq.length >= (keys.length > 3 ? 5 : 4)) return;
      for (const k of '0123456789./') walk(seq.concat(k));
    };
    walk([]);
  }
  check('総当たり ' + walked + ' 通り：正解になるのは、空の入力から「分母 →（「分の」ぬけで捨てた数字）→ 分の → 分子」と受理されたときだけ（swap・2度押し・小数の受け流しから正解にならない）', wrongDone.length === 0 && walked > 80000, wrongDone.slice(0, 5));

  // ---- 本物の出題（KG.Learn）で
  if (!HAS_LEARN) { note('shared/learn.js がまだ無いので、本物の出題での確認は省略'); return; }
  const Learn = require('../shared/learn.js');
  let s2 = 2468;
  const rng = () => { s2 = (s2 * 1103515245 + 12345) & 0x7fffffff; return s2 / 0x7fffffff; };
  const seen = {};
  const fails = [];
  let fracs = 0;
  let coincide = 0;
  for (const sk of Learn.skillsFor(5)) {
    for (let lvl = 0; lvl <= 2; lvl++) {
      for (let i = 0; i < 120; i++) {
        const p = Learn.sample(sk.id, { lvl, rng });
        if (!p || p.answer.keys.indexOf('/') < 0 || seen[p.key]) continue;
        seen[p.key] = true;
        fracs++;
        const keys = p.answer.keys.join('');
        const [den, num] = keys.split('/');
        const d = String(Math.round(Number(num) / Number(den) * 1000) / 1000).slice(0, 5);       // 0.875 など（小数第3位まで）
        if (d.slice(2).indexOf(keys[0]) >= 0) coincide++;
        // 小数で打ちきる（0.3 秒おき）→ 何も受理されない・ミス 0・光らせない → 固まったら assist → そのまま正解まで
        const x = Judge.create(p);
        const rs = d.split('').map((k, n) => x.press(k, 1000 + n * 300));
        // 1をこえる分数（9/4）を 2.25 と打つときは、小数点までの 2 が分母の途中（20・24…）に見えるので受け取る。小数点から先は同じ（受け流して、入力は空・ミス 0）
        const over = Number(num) > Number(den), tail = over ? rs.slice(d.indexOf('.')) : rs;
        if (!(tail.every((r) => r.status === 'form' && (r.reason === 'decimal' || (over && r.reason === 'mixed')) && r.light === null) && x.count === 0 && x.misses === 0 && (over ? x.form <= 2 : x.form === 1))) fails.push(p.text + ' ← ' + d + ': ' + rs.map(tag).join(' '));
        let t = 9000;
        for (let n = 0; n < keys.length && !x.done; n++) { const a = x.assist(t); t += 300; if (x.press(a.key, t).status !== 'ok') break; }
        if (!x.done || x.misses !== 0) fails.push(p.text + ' ← ' + d + ' のあと assist: 正解にならない');
        // 「分の」から → light は null。分子 →「分の」→ light は分母の1文字目。「分の」2度押し → ignored
        const a1 = Judge.create(p).press('/', 0);
        const j2 = Judge.create(p);
        num.split('').forEach((k, n) => j2.press(k, n * 300));
        const a2 = j2.press('/', 5000);
        const j3 = Judge.create(p);
        (den + '/').split('').forEach((k, n) => j3.press(k, n * 300));
        const a3 = j3.press('/', 5000);
        if (!(a1.status === 'form' && a1.light === null && a2.status === 'form' && a2.light === keys[0] && a3.status === 'ignored' && j3.misses === 0)) fails.push(p.text + ': ' + [tag(a1), tag(a2), tag(a3)].join(' '));
      }
    }
  }
  check('KG.Learn の小5の分数の答え ' + fracs + ' 通り：小数で打ちきっても（うち ' + coincide + ' 通りは、小数の数字が分母の1文字目と重なる）何も残らずミス 0。固まったら assist のキーで正解まで進む。light と 2度押しも決まりどおり',
    fracs >= 300 && coincide >= 30 && fails.length === 0, fails.slice(0, 8));
}

// ------------------------------------------------------------------ L2. 第4版の検証で足したもの（Node で直接）
// 「光ってよいか」「約分わすれと言ってよいか」は、判定の中身を見ずに、この検査の側の算数（値の比較）で決める

function checkJudgeVerify() {
  begin('判定：別視点の検証で足したもの（小数の続きと「分の」・値で確かめる light / unreduced・本物の出題での assist。Node で直接）');
  const { Judge } = require('../shared/pad.js');
  const tag = (r) => r.status + (r.reason ? ':' + r.reason : '') + (r.status === 'form' ? '>' + r.light : '');
  const seqRun = (keys, presses) => {          // presses = [[キー, 前のキーからの ms], …]
    const j = Judge.create({ answer: { keys: keys.split('') } });
    let t = 1000;
    const rs = presses.map((x) => { t += x[1]; return j.press(x[0], t); });
    return { j, rs, all: rs.map(tag).join(' ') };
  };

  // ---- 小数で答えようとしている最中に「分の」を押したら、そのあとの分母の1文字目は小数の続きとして受け流さない
  const d1 = seqRun('8/7', [['0', 100], ['.', 100], ['/', 100], ['8', 100], ['/', 300], ['7', 300]]);
  const d2 = seqRun('8/7', [['0', 100], ['/', 100], ['.', 100], ['8', 100], ['/', 300], ['7', 300]]);
  const d3 = seqRun('30/1', [['0', 30], ['.', 500], ['1', 500], ['1', 349], ['/', 351], ['3', 30]]);
  check('0 → ． →「分の」→ 8（8分の7）：「分の」を押したあとの 8 は分母として受け取る（0.875 の 8 として受け流さない）。0 →「分の」→ ． → 8 も同じ。ミス 0 で正解まで進む',
    d1.all === 'form:decimal>null form:decimal>null form:swap>null ok ok ok' && d1.j.done && d1.j.misses === 0
    && d2.all === 'form:decimal>null form:swap>null form:decimal>null ok ok ok' && d2.j.done && d2.j.misses === 0
    && d3.rs[5].status === 'ok' && d3.j.typed.join('') === '3', [d1.all, d2.all, d3.all]);
  const d4 = seqRun('8/7', [['0', 100], ['.', 100], ['8', 100], ['7', 100], ['5', 100]]);
  check('「分の」を押していなければ今までどおり：0 → ． → 8 → 7 → 5（0.875）は全部受け流す', d4.rs.every((r) => r.status === 'form' && r.reason === 'decimal' && r.light === null) && d4.j.count === 0 && d4.j.form === 1 && d4.j.misses === 0, d4.all);

  if (!HAS_LEARN) { note('shared/learn.js がまだ無いので、本物の出題での確認は省略'); return; }
  const Learn = require('../shared/learn.js');
  let sd = 13579;
  const rng = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
  const pickOf = (a) => a[Math.floor(rng() * a.length)];
  const K12 = '0123456789./'.split('');
  const isPre = (a, b) => a.length <= b.length && a.every((x, i) => x === b[i]);
  const fracs = [];
  const others = [];
  const seen = {};
  for (const sk of Learn.SKILLS) {
    for (let lvl = 0; lvl <= 2; lvl++) {
      for (let i = 0; i < 60; i++) {
        const p = Learn.sample(sk.id, { lvl, rng });
        if (!p || !p.answer || !p.answer.keys.length || seen[sk.id + p.key]) continue;
        seen[sk.id + p.key] = true;
        if (p.answer.keys.indexOf('/') > 0) fracs.push(p); else if (others.length < 1500) others.push(p);
      }
    }
  }

  // ---- form の light と unreduced を、値で確かめる
  //   light が分母の1文字目 ⇔ 打った並びが「正しい分子（＋正しい分母）（＋分の）」か、値の同じ約分前の分数（分子 / 分母）
  //   light が「分の」      ⇒ 残った入力は値の合う分母（正解の分母の整数倍）で、押した数字はその分子の数字
  //   「約分わすれ」        ⇒ 打った並びを「分母 / 分子」と読むと、値が正解と同じ
  const bad = [];
  const cnt = { seqs: 0, form: 0, lit: 0, unlit: 0, unred: 0, strict: 0, unredSwap: 0 };
  const walk = (p, seq, gaps, strictAt) => {
    const keys = p.answer.keys.map(String);
    const si = keys.indexOf('/');
    const denS = keys.slice(0, si).join(''), numS = keys.slice(si + 1).join('');
    const den = Number(denS), num = Number(numS);
    const j = Judge.create(p);
    let t = 1000;
    cnt.seqs++;
    for (let i = 0; i < seq.length && !j.done; i++) {
      if (i === strictAt) { if (!isPre(j.typed, keys)) j.reset(); j.strict = true; }
      t += typeof gaps === 'number' ? gaps : gaps[i];
      const r = j.press(seq[i], t);
      const where = () => p.text + '（' + p.answer.text + '）← ' + seq.slice(0, i + 1).join(' ') + ': ' + tag(r);
      if (r.status === 'unreduced') {
        cnt.unred++;
        const m = /^(\d+)\/(\d+)$/.exec(r.entered.join(''));
        if (!m || Number(m[2]) * den !== Number(m[1]) * num) bad.push('値がちがうのに約分わすれ ' + where());
      }
      if (r.status !== 'form') continue;
      cnt.form++;
      const E = r.entered.join('');
      if (j.strict) { cnt.strict++; if (isPre(r.typed, keys) && r.light !== keys[r.typed.length]) bad.push('答えを見せたあとなのに次のキーでない ' + where()); continue; }
      if (r.reason === 'decimal') { if (r.light !== null) bad.push('decimal で光った ' + where()); continue; }
      if (r.reason === 'slash') {
        const dv = Number(r.typed.join(''));
        if (r.light !== '/' || !(dv > 0) || dv % den !== 0 || String(num * (dv / den)).indexOf(r.got) < 0) bad.push('slash の light・残った分母がおかしい ' + where());
        continue;
      }
      const m2 = /^([1-9]\d*)\/(\d+)$/.exec(E);
      const unred = !!m2 && Number(m2[1]) * den === Number(m2[2]) * num;                      // 約分前の分数を分子から打ちきった（値は同じ）
      if (E === numS + '/' || E === numS + denS || E === numS + denS + '/') { cnt.lit++; if (r.light !== keys[0]) bad.push('計算は済んでいるのに分母の1文字目が返らない ' + where()); }
      else if (unred) {
        // 光るのは、その子が打った約分前の分母の1文字目（約分した答えの分母ではない）。押せば受理される
        cnt.lit++; cnt.unredSwap++;
        if (r.light !== m2[2][0]) bad.push('約分前を分子から打ちきったのに、打った分母の1文字目が返らない ' + where());
        else { const j2 = Judge.create(p); if (j2.press(r.light, 5000).status !== 'ok') bad.push('光ったキーが受理されない ' + where()); }
      } else { cnt.unlit++; if (r.light !== null) bad.push('計算の証拠が無いのに光った ' + where()); }
    }
  };
  for (const p of fracs) {
    const keys = p.answer.keys.map(String);
    const si = keys.indexOf('/');
    const den = Number(keys.slice(0, si).join('')), num = Number(keys.slice(si + 1).join(''));
    for (const a of K12) { walk(p, [a], 400, -1); for (const b of K12) walk(p, [a, b], 400, -1); }
    // 証拠の無い始め方（分の・0・小数点・でたらめな数字）から、でたらめに続ける。途中で答えを見せる場合も混ぜる
    for (let n = 0; n < 16; n++) {
      const seq = [n % 4 === 0 ? '/' : n % 4 === 1 ? '0' : n % 4 === 2 ? '.' : pickOf(K12.slice(0, 10))];
      const gaps = [400];
      const len = 2 + Math.floor(rng() * 8);
      for (let i = 0; i < len; i++) { seq.push(rng() < 0.55 ? pickOf(keys) : pickOf(K12)); gaps.push(pickOf([60, 200, 360, 500, 790, 810, 1300])); }
      walk(p, seq, gaps, rng() < 0.15 ? Math.floor(rng() * seq.length) : -1);
    }
    // まちがった答え（分子・分母の 1 ちがい、逆数、かたほうだけ 2 倍・3 倍）を、分母から／分子から／「分の」なし／「分の」2度で
    const wrongs = [[num + 1, den], [num - 1, den], [num, den + 1], [num, den - 1], [den, num], [num * 2, den * 3], [num * 3, den * 2], [num * 2 + 1, den * 2], [num * 2, den * 2 + 1]]
      .filter((w) => w[0] > 0 && w[1] > 0 && w[0] * den !== w[1] * num);
    // 値の合っている約分前（2 倍・3 倍）も、同じ打ち順で（unreduced・swap の側の確認）
    for (const w of wrongs.concat([[num * 2, den * 2], [num * 3, den * 3]])) {
      const N = String(w[0]).split(''), D = String(w[1]).split('');
      for (const seq of [D.concat('/', N), N.concat('/', D), D.concat(N), N.concat(D), D.concat('/', '/', N), N.concat('/', '/', D)]) { walk(p, seq, 400, -1); walk(p, seq, 120, -1); }
    }
  }
  check('KG.Learn の分数の答え ' + fracs.length + ' 通り × キー列 ' + cnt.seqs + ' 本（1〜2 打の総当たり・でたらめ打ち・まちがった答えの6通りの打ち順）：form ' + cnt.form + ' 回の light は値で確かめた決まりどおり（証拠あり ' + cnt.lit + ' 回は分母の1文字目。うち約分前を分子から打ちきった ' + cnt.unredSwap + ' 回は、打った約分前の分母の1文字目。証拠なし ' + cnt.unlit + ' 回は null）。「約分わすれ」' + cnt.unred + ' 回は、どれも値が正解と同じ',
    fracs.length >= 800 && bad.length === 0 && cnt.lit > 1000 && cnt.unlit > 10000 && cnt.unred > 0 && cnt.unredSwap > 20, bad.length ? bad.slice(0, 6) : cnt);

  // ---- assist：本物の出題（分数・整数・小数・あまり）の、でたらめな打ちかけから
  const badA = [];
  const ac = { states: 0, cleared: 0, strict: 0 };
  for (let n = 0; n < 9000 && badA.length < 6; n++) {
    const p = rng() < 0.7 ? pickOf(fracs) : pickOf(others);
    const keys = p.answer.keys.map(String);
    const j = Judge.create(p);
    let t = 1000;
    const log = [];
    const len = Math.floor(rng() * 9);
    for (let i = 0; i < len && !j.done; i++) {
      if (!j.strict && rng() < 0.07) { if (!isPre(j.typed, keys)) j.reset(); j.strict = true; }
      if (!j.strict && rng() < 0.04) j.strict = true;          // 自分で描くゲーム（reset せずに strict だけ入れる）
      const u = rng();
      const k = u < 0.45 ? keys[Math.min(j.count, keys.length - 1)] : u < 0.75 ? pickOf(keys) : pickOf(K12);
      t += pickOf([60, 200, 360, 500, 790, 810, 1300]);
      j.press(k, t);
      log.push(k);
    }
    if (j.done) continue;
    ac.states++;
    if (j.strict) ac.strict++;
    const c0 = JSON.stringify([j.misses, j.form, j.unreduced, j.order, j.wrong.length, j.ignoreUntil]);
    const typed0 = j.typed.join('');
    const a = j.assist(t + pickOf([0, 10, 500, 3000]));
    const who = p.text + '（' + keys.join('') + '）← ' + log.join(' ') + (j.strict ? '［strict］' : '');
    if (a.key == null) { badA.push('null ' + who); continue; }
    if (a.cleared) { ac.cleared++; if (j.count !== 0) badA.push('消したのに残っている ' + who); } else if (j.typed.join('') !== typed0) badA.push('消していないのに入力が変わった ' + who);
    if (c0 !== JSON.stringify([j.misses, j.form, j.unreduced, j.order, j.wrong.length, j.ignoreUntil])) badA.push('回数が変わった ' + who);
    let tt = Math.max(t, j.ignoreUntil) + pickOf([0, 1, 100, 400, 900]);
    let key = a.key;
    for (let step = 0; step < keys.length + 4 && !j.done; step++) {
      const r = j.press(key, tt);
      if (r.status !== 'ok') { badA.push(key + ' が ' + tag(r) + ' ' + who); break; }
      if (j.done) break;
      tt += pickOf([30, 120, 400, 1500]);
      key = j.assist(tt).key;
      if (key == null) { badA.push('途中で null ' + who); break; }
    }
    if (!j.done && !badA.length) badA.push('正解にならない ' + who);
    else if (JSON.stringify([j.misses, j.form, j.unreduced, j.order]) !== JSON.stringify(JSON.parse(c0).slice(0, 4))) badA.push('助けどおりに打ってミス・form が増えた ' + who);
  }
  // 小数で答えようとした直後（0 → ．）に助けが出た：分母の1文字目が小数第1位の数字と同じ答えでも、返ったキーはすぐ受理される
  let decN = 0;
  for (const p of fracs) {
    const keys = p.answer.keys.map(String);
    const si = keys.indexOf('/');
    const v = Number(keys.slice(si + 1).join('')) * 10 / Number(keys.slice(0, si).join(''));
    if (keys[0] !== String(Math.floor(v + 1e-9) % 10) && keys[0] !== String(Math.round(v) % 10)) continue;
    decN++;
    const j = Judge.create(p);
    j.press('0', 1000); j.press('.', 1200);
    const a = j.assist(1300);
    const r = j.press(a.key, 1400);
    if (a.key !== keys[0] || r.status !== 'ok') badA.push('0 ．のあとの助けのキーが受理されない ' + p.text + '（' + keys.join('') + '）: ' + a.key + ' → ' + tag(r));
  }
  check('assist：本物の出題の打ちかけ ' + ac.states + ' 通り（うち答えを見せたあと ' + ac.strict + '、入力を消した ' + ac.cleared + '）のどこからでも、null なし・返るキーは必ず受理・順に押せば正解・回数は変わらない。0 → ．の直後（分母の1文字目が小数第1位と重なる ' + decN + ' 通り）でも、返ったキーは受理される',
    ac.states >= 5000 && ac.cleared > 300 && ac.strict > 500 && decN >= 20 && badA.length === 0, badA.length ? badA.slice(0, 6) : { decN });
}

// ------------------------------------------------------------------ M. 第4版：光らせるキー（r.light）・助け（judge.assist）・「分の」の2度押し（実際にタッチで）

async function checkAssist(browser) {
  begin('光らせるキー（r.light）・固まったときの助け（judge.assist）・「分の」の2度押し：実際にタッチで');
  const look = (page) => page.evaluate(() => {
    const s = window.__KG.state();
    const root = document.querySelector('#problem .kg-problem');
    const boxes = Array.from(root.querySelectorAll('.kg-ans-frac .kg-ans-box'));
    const isFree = !!root.querySelector('.kg-ans.kg-free');
    // 約分前を打っている間は、打ったとおりの字（kg-free-ch）だけが見えている。ふだんは正解の字のうち打った所
    const on = (b) => (b ? Array.from(b.querySelectorAll(isFree ? '.kg-free-ch.kg-on' : '.kg-ans-ch.kg-on:not(.kg-free-ch)')).map((c) => c.textContent).join('') : '');
    const hints = Array.from(document.querySelectorAll('.kg-key.kg-hint')).map((h) => h.getAttribute('data-kg-key'));
    const j = window.__KG.debug.judge();
    return {
      typed: s.typed, miss: s.stats.miss, combo: s.stats.combo, key: s.problem && s.problem.key, revealed: root.classList.contains('kg-revealed'),
      num: on(boxes[0]), den: on(boxes[1]), free: !!root.querySelector('.kg-ans.kg-free'), red: root.classList.contains('kg-miss'), form: root.classList.contains('kg-form'),
      hint: hints.length ? hints.join('') : null, msg: document.getElementById('msg').textContent,
      judge: j ? { misses: j.misses, form: j.form, count: j.count, strict: j.strict, typed: j.typed.join('') } : null,
    };
  });
  const evs = async (page, from) => (await eventsOf(page, null, from)).filter((e) => e.type !== 'key' && e.type !== 'problem').map((e) => e.type + (e.reason ? ':' + e.reason : '') + (e.type === 'form' ? '>' + e.light : '') + (e.type === 'assist' ? '>' + e.key + (e.cleared ? '!' : '') : ''));
  const waitEv = (page, type, from, timeout) => page.waitForFunction(([t, f]) => window.__KG.events.slice(f).some((e) => e.type === t), [type, from], { timeout: timeout || 6000 }).then(() => true, () => false);
  const waitProblem = (page, key) => page.waitForFunction((k) => { const s = window.__KG.state(); return s.problem && s.problem.key === k && s.accepting; }, key);
  const guide = '下の数 →「分の」→ 上の数';
  const ASSIST = 1500;
  const REVEAL = 4000;
  const { ctx, page } = await openDemo(browser, VIEWPORTS[0], '?player=yuki&set=form&assist=' + ASSIST + '&reveal=' + REVEAL);
  await startPlay(page);

  // ---- 1問目（5分の3）：「分の」から押す → 何も光らせない。何も打たずに止まる → 助け
  let from = await eventCount(page);
  await tap(page, keySel('/'));
  const a1 = await look(page);
  const e1 = await evs(page, from);
  check('「分の」から押すと form（swap）：案内の文は出るが、キーは光らせない（まだ計算していない子に分母の1文字目を教えない）。ミス 0',
    e1.join() === 'form:swap>null' && a1.hint === null && a1.msg === guide && a1.typed === 0 && a1.miss === 0 && !a1.red, { a1, e1 });
  from = await eventCount(page);                // 撮る前に数えておく（混んだ機械では、1枚撮る間に 1.5 秒の助けが先に出て、見のがしていた）
  await shot(page, 'v4-slash-first-no-light');
  const got1 = await waitEv(page, 'assist', from);
  const a2 = await look(page);
  const e2 = await evs(page, from);
  // 助けまでの時間は、問題が出てから（最後にキーを受理してから）数える。form になった「分の」では数え直さない
  const waited1 = await page.evaluate(() => { const ev = window.__KG.events; const p = ev.filter((e) => e.type === 'problem')[0]; const a = ev.filter((e) => e.type === 'assist')[0]; return a && p ? a.t - p.t : null; });
  check('何も打たずに止まると（問題が出てから ' + ASSIST + 'ms。実測 ' + Math.round(waited1) + 'ms）、助け：judge.assist() のキー（分母の 5）が光る。入力は消していない',
    got1 && e2.join() === 'assist>5' && a2.hint === '5' && a2.typed === 0 && a2.miss === 0 && waited1 >= ASSIST && waited1 <= ASSIST + 300, { a2, e2, waited1 });
  await tap(page, keySel('5'));
  const a3 = await look(page);
  check('光ったキー（5）を押すと受理されて、光は消える（光らせたキーは、次のキーが受理されたら消す）', a3.typed === 1 && a3.den === '5' && a3.hint === null && a3.miss === 0, a3);
  from = await eventCount(page);
  for (const k of ['/', '3']) await tap(page, keySel(k));
  const c1 = await eventsOf(page, 'correct', from);
  check('そのまま「分の」→ 3 で正解（misses 0）', c1.length === 1 && c1[0].misses === 0, c1);

  // ---- 2問目（10分の7）：100分の7 と打って止まる（行き止まり）→ 助けが入力を消して 1 を光らせる → 答えが出る → 光るキーを順に押す
  await waitProblem(page, '3/10+4/10');
  from = await eventCount(page);
  for (const k of ['1', '0', '0', '/', '7']) await tap(page, keySel(k));
  const b1 = await look(page);
  check('100 →「分の」→ 7 と打つと、ミスにも案内にもならず受理されたまま（約分前の 100分の70 の途中に見える。行き止まり）', b1.typed === 5 && b1.den === '100' && b1.num === '7' && b1.free && b1.miss === 0 && b1.hint === null && (await evs(page, from)).length === 0, b1);
  await shot(page, 'v4-dead-end');
  const got2 = await waitEv(page, 'assist', from);
  const b2 = await look(page);
  const e3 = await evs(page, from);
  check('止まっていると助け：打ちかけ（100分の7）が画面からも消えて、正解の1文字目（1）が光る。ミスは増えない（赤くしない）',
    got2 && e3.join() === 'assist>1!' && b2.typed === 0 && b2.den === '' && b2.num === '' && !b2.free && b2.hint === '1' && b2.miss === 0 && !b2.red && b2.judge.count === 0 && b2.judge.misses === 0, { b2, e3 });
  await shot(page, 'v4-assist-cleared');
  await tap(page, keySel('1'));
  const b3 = await look(page);
  check('光った 1 を押すと受理されて、光は消える', b3.typed === 1 && b3.den === '1' && b3.hint === null, b3);
  from = await eventCount(page);
  const got3 = await waitEv(page, 'reveal', from, REVEAL + 2500);
  const b4 = await look(page);
  check('さらに止まっていると（' + REVEAL + 'ms）答えが薄く出て、次のキー（0）が光る。judge は strict。打った 1 は残る', got3 && b4.revealed && b4.hint === '0' && b4.typed === 1 && b4.den === '1' && b4.judge.strict === true && b4.miss === 0, b4);
  const chain = [];
  for (const k of ['0', '/', '7']) { await tap(page, keySel(k)); chain.push((await look(page)).hint); }
  const c2 = await eventsOf(page, 'correct', from);
  check('答えを見せている間は、キーを受理するたびに次のキーが光り続ける（0 → 分の → 7）。最後の1打で光は消えて正解', JSON.stringify(chain) === '["/","7",null]' && c2.length === 1 && c2[0].revealed === true && c2[0].misses === 0, { chain, c2 });

  // ---- 3問目（35分の12）：分母の途中で止まる → 消さずに次のキー（5）
  await waitProblem(page, '2/5×6/7');
  from = await eventCount(page);
  await tap(page, keySel('3'));
  const got4 = await waitEv(page, 'assist', from);
  const d1 = await look(page);
  const e4 = await evs(page, from);
  check('分母の途中（3）で止まると、助けは打った 3 を消さずに、次のキー（5）を光らせる', got4 && e4.join() === 'assist>5' && d1.typed === 1 && d1.den === '3' && d1.hint === '5' && d1.miss === 0, { d1, e4 });
  from = await eventCount(page);
  for (const k of ['5', '/', '/', '1', '2']) await tap(page, keySel(k));
  const e5 = await evs(page, from);
  const c3 = await eventsOf(page, 'correct', from);
  check('「分の」の2度押しは何も起きない（ミスにならない。events に ignored:repeat）。そのまま分子を打って正解（misses 0）', e5.filter((x) => x !== 'correct').join() === 'ignored:repeat' && c3.length === 1 && c3[0].misses === 0, { e5, c3 });

  // ---- 4問目（1/4 + 1/4 = 2分の1）：約分前を分子から（2 →「分の」→ 4）→ swap。そのあと「分の」から押すと、光が消える
  await waitProblem(page, '1/4+1/4');
  from = await eventCount(page);
  for (const k of ['2', '/', '4']) await tap(page, keySel(k));
  const f1 = await look(page);
  const e6 = await evs(page, from);
  check('約分前を分子から打ちきる（2 →「分の」→ 4）と form（swap）：ミスにしない・入力が消える・その子の「下の数」（4）が光る（約分した答えの分母 2 は教えない。案内の文と光るキーが同じ数を指す）',
    e6.join() === 'form:swap>4' && f1.typed === 0 && f1.den === '' && f1.hint === '4' && f1.miss === 0 && f1.msg === guide && !f1.red, { f1, e6 });
  await shot(page, 'v4-swap-unreduced');
  from = await eventCount(page);
  await tap(page, keySel('/'));
  const f2 = await look(page);
  check('続けて「分の」から押すと（light は null）、光っていたキーも消える（pad.hint(r.light) がそのまま消す）', (await evs(page, from)).join() === 'form:swap>null' && f2.hint === null && f2.miss === 0, f2);
  from = await eventCount(page);
  for (const k of ['4', '/', '2']) await tap(page, keySel(k));
  await sleep(700);
  for (const k of ['2', '/', '1']) await tap(page, keySel(k));
  const c4 = await eventsOf(page, 'correct', from);
  check('正しい順で 4 →「分の」→ 2 は「やくぶん！」、約分して 2分の1 で正解（misses 0）', (await evs(page, from)).join() === 'unreduced,correct' && c4.length === 1 && c4[0].misses === 0, c4);

  // ---- 5問目（45分 = □時間。4分の3）：小数で打つ → 光らせない → 止まると助け
  await waitProblem(page, '45分=□時間');
  from = await eventCount(page);
  for (const k of ['0', '.', '7', '5']) await tap(page, keySel(k));
  const g1 = await look(page);
  const e7 = await evs(page, from);
  check('小数で答えようとする（0 ． 7 5）と form（decimal）：「分数で」の案内だけで、キーは光らせない。入力は空・ミス 0',
    e7.join() === 'form:decimal>null,form:decimal>null,form:decimal>null,form:decimal>null' && g1.hint === null && g1.typed === 0 && g1.miss === 0 && g1.msg === '分数で：' + guide, { g1, e7 });
  const got5 = await waitEv(page, 'assist', from);
  const g2 = await look(page);
  check('そのまま止まると、助けで分母の1文字目（4）が光る（助けの時刻までは教えない）', got5 && (await evs(page, from)).slice(-1)[0] === 'assist>4' && g2.hint === '4' && g2.typed === 0, g2);
  from = await eventCount(page);
  for (const k of ['4', '/', '3']) await tap(page, keySel(k));
  const c5 = await eventsOf(page, 'correct', from);
  check('4 →「分の」→ 3 で正解（misses 0）', c5.length === 1 && c5[0].misses === 0, c5);
  await ctx.close();

  // ---- pad.hint は judge.assist() の戻り値をそのまま受け取る。problem の写しから作った judge では、表示は自分で合わせる
  {
    const o = await openDemo(browser, VIEWPORTS[0], '?player=yuki&set=form');
    await startPlay(o.page);
    const r = await o.page.evaluate(() => {
      const pad = window.__KG.debug.pad;
      const v = window.__KG.debug.view;
      const p = window.__KG.debug.problem();              // 5分の3
      const lit = () => { const h = document.querySelector('.kg-key.kg-hint'); return h ? h.getAttribute('data-kg-key') : null; };
      const out = {};
      pad.hint({ key: '7', cleared: false }); out.obj = lit();
      pad.hint({ key: null, cleared: false }); out.objNull = lit();
      pad.hint('/'); out.str = lit();
      pad.hint(null); out.nul = lit();
      // 同じ problem の judge：行き止まり（15 →「分の」→ 1 ＝約分前の 15分の9 の途中）で assist → 表示も自動で消える
      const j = window.__KG.debug.judge();
      ['1', '5', '/'].forEach((k, i) => j.press(k, performance.now() + i));
      v.setTyped(j.count);
      out.before = v.typed;
      const a = j.assist(performance.now());
      out.auto = a.cleared === true && a.key === '5' && v.typed === 0 && v.el.querySelectorAll('.kg-free-ch').length === 0;
      // 写しから作った judge：表示は変わらない（ゲームが cleared を見て view.setTyped(judge.count) する）
      const j2 = KG.Judge.create(JSON.parse(JSON.stringify(p)));
      ['1', '5', '/'].forEach((k, i) => j2.press(k, performance.now() + i));
      v.setTyped(j2.typed);
      const a2 = j2.assist(performance.now());
      out.copyKept = a2.cleared === true && v.typed === 3;
      v.setTyped(j2.count);
      out.copyManual = v.typed === 0;
      return out;
    });
    check('pad.hint は judge.assist() の戻り値（{ key, cleared }）をそのまま受け取る（key が null なら消える）。文字・null は今までどおり', r.obj === '7' && r.objNull === null && r.str === '/' && r.nul === null, r);
    check('assist が入力を消すと、同じ problem を表示している ProblemView は自動で合わせ直す。写しから作った judge では変わらない（cleared を見て view.setTyped(judge.count)）', r.before === 3 && r.auto && r.copyKept && r.copyManual, r);
    await o.ctx.close();
  }
}

// ------------------------------------------------------------------ M. 最終版：助けの段（KG.Help）・打ちまちがいの消しかた・なおし（KG.Naoshi）
// ページは tools/playtest/lib/helppage.js（ゲーム側の組み込みの見本そのもの）を、/__help.html として開く

const helppage = require('./playtest/lib/helppage.js');

function problemOf(parts, keys, more) {
  return Object.assign({ key: 'x', skill: 'x', parts, text: 'x', answer: { type: 'x', keys, text: keys.join('') }, recall: false, step: { text: '途中の1手' }, why: '考え方' }, more);
}
const fr = (a, b) => ({ t: 'f', n: String(a), d: String(b) });
const num = (v) => ({ t: 'n', v: String(v) });
const plus = { t: 'op', v: '+' };

function checkJudgeFinal() {
  begin('判定：合っている字を残す（keep）・続きを受け流す（tail）・わくを たたいて消す（erase）・行き止まり（stuck）・約分の続き（partial）');
  const { Judge } = require('../shared/pad.js');
  const int56 = problemOf([num(7), { t: 'op', v: '×' }, num(8)], ['5', '6']);
  const go = (p, keys, o, gap) => { const j = Judge.create(p, o); let t = 0; const st = keys.map((k) => { t += gap || 400; return j.press(k, t); }); return { j, st: st.map((r) => r.status), last: st[st.length - 1], t }; };

  let a = go(int56, ['5', '7']);
  check('keep なし（今までどおり）：2けた目をまちがえると、入力は空にもどる', a.last.status === 'miss' && a.j.count === 0 && a.j.typed.length === 0, a.j.typed);
  a = go(int56, ['5', '7'], { keep: true });
  check('keep：2けた目をまちがえても、合っていた 5 は残る。ミスは1回', a.last.status === 'miss' && a.j.count === 1 && a.j.typed.join('') === '5' && a.j.misses === 1 && a.j.expected === '6', a.j.typed);
  let r = a.j.press('6', a.t + 500);
  check('keep：続きの 6 だけで正解になる（すぐ打ち直したので quickFix）', r.done && a.j.misses === 1 && a.j.quickFix === true, r);
  a = go(int56, ['5', '7', '5', '6'], { keep: true });
  check('keep：はじめから 5・6 と打ち直しても正解（5 を2回目のまちがいにしない）', a.last.done && a.j.misses === 1, a.st);
  a = go(problemOf([num(20), plus, num(24)], ['4', '4']), ['4', '7', '4'], { keep: true });
  check('keep：44 のように つぎも同じ字なら、続きとして受け取る', a.last.done && a.j.misses === 1, a.st);
  a = go(int56, ['7', '9'], { keep: true });
  check('keep：1けた目をまちがえたときは、残す字が無い（ミス2回）', a.j.count === 0 && a.j.misses === 2, a.st);
  const f = problemOf([fr(1, 3), plus, fr(2, 15)], ['1', '5', '/', '7']);
  a = go(f, ['1', '5', '/', '8'], { keep: true });
  check('keep（分数）：分子をまちがえても、分母と「分の」は残る', a.last.status === 'miss' && a.j.typed.join('') === '15/' && a.j.expected === '7', a.j.typed);
  a = go(f, ['3', '0', '/', '1', '9'], { keep: true });
  check('keep（分数）：約分前の分母（30）が式から自然に出てくる数なら、それも残る', a.last.status === 'miss' && a.j.typed.join('') === '30/1', a.j.typed);
  a = go(problemOf([num('0.875')], ['8', '/', '7']), ['8', '8', '/', '9'], { keep: true });
  check('keep（分数）：打ちまちがえた分母（88）は残さない（残すと出られない）', a.last.status === 'miss' && a.j.count === 0, a.j.typed);

  // tail：6×9 を 63 と思って 6・3 と打つ
  const int54 = problemOf([num(6), { t: 'op', v: '×' }, num(9)], ['5', '4']);
  let j = Judge.create(int54, { tail: 700 });
  const s1 = [j.press('6', 1000), j.press('3', 1500)].map((x) => x.status + (x.reason ? ':' + x.reason : ''));
  check('tail：まちがえた答えの続きの字は受け流す（2回目のミスにしない）', s1.join() === 'miss,ignored:tail' && j.misses === 1, s1);
  r = [j.press('5', 1900), j.press('4', 2200)];
  check('tail：正しく打ち直せば そのまま受け取る', r[1].done === true && j.misses === 1);
  j = Judge.create(int54, { tail: 700 });
  j.press('6', 1000);
  check('tail：時間がたってからの まちがいは、ふつうに数える', j.press('3', 1800).status === 'miss' && j.misses === 2);
  j = Judge.create(int54);
  j.press('6', 1000);
  check('tail を渡さなければ、今までどおり', j.press('3', 1500).status === 'miss');

  // erase
  a = go(f, ['1', '5', '/']);
  const er = a.j.erase(0, 9000);
  check('erase()：打ちかけが空になる。まちがいに数えない（misses・wrong・form は 0 のまま）', er.cleared === 3 && er.count === 0 && a.j.count === 0 && a.j.misses === 0 && a.j.wrong.length === 0 && a.j.form === 0, er);
  check('erase() のあと、はじめから打って正解（quickFix は付かない）', ['1', '5', '/', '7'].map((k, i) => a.j.press(k, 9100 + i * 300)).pop().done && a.j.quickFix === false);
  a = go(problemOf([fr(5, 12), plus, fr(1, 6)], ['1', '2', '/', '7']), ['2', '4', '/', '1']);
  const e2 = a.j.erase(3, 9000);
  check('erase(3)：上の数（分子）だけを消す。約分前の分母と「分の」は残り、続きを打てる', e2.count === 3 && a.j.typed.join('') === '24/' && ['1', '4'].map((k, i) => a.j.press(k, 9100 + i * 300).status).join() === 'ok,unreduced', a.j.typed);
  check('erase()：何も打っていない・正解したあとは、何もしない', Judge.create(f).erase(0).cleared === 0 && (() => { const x = go(int56, ['5', '6']); return x.j.erase(0).cleared === 0 && x.j.count === 2; })());

  // stuck・nudge
  const st = (parts, keys, typed) => { const x = go(problemOf(parts, keys), typed); return [x.j.stuck(), x.j.nudge(99999)]; };
  const S = {
    d88: st([num('0.875')], ['8', '/', '7'], ['8', '8']), d20: st([num('0.3')], ['1', '0', '/', '3'], ['2', '0']),
    d50: st([fr(1, 2), { t: 'op', v: '−' }, fr(1, 10)], ['5', '/', '2'], ['5', '0']), d30: st([fr(1, 3), plus, fr(2, 15)], ['1', '5', '/', '7'], ['3', '0']),
    d15: st([fr(1, 3), plus, fr(2, 15)], ['1', '5', '/', '7'], ['1', '5']), d100: st([num('0.75')], ['4', '/', '3'], ['1', '0', '0']), half: st([fr(1, 3), plus, fr(2, 15)], ['1', '5', '/', '7'], ['1']),
    min: st([num(45), { t: 'x', v: '分' }], ['4', '/', '3'], ['6', '0']),
  };
  check('打ちまちがえた分母（7/8 に 88、3/10 に 20、2/5 に 50）は「行き止まり」。「分の」を光らせない', [S.d88, S.d20, S.d50].every((x) => x[0] === true && x[1] === null), S);
  check('式から自然に出てくる約分前の分母（30・100・60）と、正しい分母・その途中は、行き止まりにしない。打ち終えていれば「分の」を光らせる',
    [S.d30, S.d15, S.d100, S.min].every((x) => x[0] === false && x[1] === '/') && S.half[0] === false && S.half[1] === null, S);

  // partial
  a = go(f, ['3', '0', '/', '1', '4']);
  check("'unreduced' は、打った分数を partial で返す（{ num:14, den:30 }）。入力は空になり、ミスに数えない", a.last.status === 'unreduced' && a.last.partial.num === 14 && a.last.partial.den === 30 && a.j.count === 0 && a.j.misses === 0, a.last);
  r = ['1', '5', '/', '7'].map((k, i) => a.j.press(k, 9100 + i * 300)).pop();
  check('続きの約分だけを打って正解（ミス 0）', r.done && a.j.misses === 0);
  a = go(problemOf([fr(1, 4), plus, fr(1, 4)], ['2', '/', '1']), ['8', '/', '4', '4', '/', '2']);
  check('約分のとちゅうで止まっても（8分の4 → 4分の2）、もう一度「あと約分だけ」。残す分数は新しいほうになる', a.st.filter((x) => x === 'unreduced').length === 2 && a.j.partial.den === 4 && a.j.nudge(1) === null, a.st);
}

// 第9版：1をこえる分数の答え（仮分数）・帯分数・小数と分数のまじり
function checkJudgeMixed() {
  begin('判定：仮分数の答え・帯分数の式・小数と分数のまじり（第9版）');
  const { Judge, ProblemView } = require('../shared/pad.js');
  const mf = (w, a, b) => ({ t: 'f', w: String(w), n: String(a), d: String(b) }), minus = { t: 'op', v: '−' }, div = { t: 'op', v: '÷' }, mul = { t: 'op', v: '×' };
  const go = (parts, keys, seq, gap) => { const j = Judge.create(problemOf(parts, keys, { note: '仮分数で' }), { keep: true, tail: 700 }); let t = 0; const st = seq.map((k) => { t += gap || 500; const r = j.press(k, t); return r.status + (r.reason ? ':' + r.reason : ''); }); return { j, st: st.join(' '), last: st[st.length - 1] }; };
  const A = [mf(1, 1, 2), minus, fr(1, 4)], k54 = ['4', '/', '5'];
  let a = go(A, k54, ['4', '/', '5']);
  check('仮分数（5/4）を 分母 →「分の」→ 分子 で打って正解。約分前（10/8）は「あと約分だけ」', a.j.done && a.j.misses === 0 && go(A, k54, ['8', '/', '1', '0']).last === 'unreduced', a.st);
  const B = [mf(1, 2, 3), plus, fr(1, 3)], b = go([mf(3, 1, 2), minus, fr(3, 4)], ['4', '/', '1', '1'], ['2', '4', '/', '4', '/', '1', '1']), c = go([mf(1, 5, 12), plus, fr(1, 24)], ['2', '4', '/', '3', '5'], ['1', '1', '2']);
  check('帯分数のつもりで「2 → 4 →分の」（11/4 に 2と…/4）：まちがいに数えず、入力を消す（mixed）。打ち直して正解', b.st === 'ok ok form:mixed ok ok ok ok' && b.j.done && b.j.misses === 0, b.st);
  void c; void B;
  const d = go([fr(4, 3), plus, fr(1, 3)], ['3', '/', '5'], ['1', '3', '/', '3', '/', '5']);
  check('「1 → 3 →分の」（1と…/3 のつもり）も mixed。打ち直して正解', d.st === 'ok ok form:mixed ok ok ok' && d.j.misses === 0, d.st);
  const d2 = go([num('0.75'), plus, fr(1, 3)], ['1', '2', '/', '1', '3'], ['1', '1', '1', '2', '/', '1', '3']);
  check('分母の1文字目と整数の部分が同じ数のとき（13/12 に 1と1/12 のつもりで 1 → 1）も、1回だけ見のがす', d2.st === 'ok form:mixed ok ok ok ok ok' && d2.j.misses === 0 && d2.j.done, d2.st);
  const e = go([fr(3, 4), plus, fr(3, 4)], ['2', '/', '3'], ['1', '2', '/', '1']);
  check('12分の18 の途中にも見えるとき（3/2 に 1 → 2 →分の → 1）は受け取り、止まったら「わくを おすと けせる」を出せる（stuck）', e.st === 'ok ok ok ok' && e.j.stuck() === true, [e.st, e.j.stuck()]);
  const g = go(A, k54, ['1', '.', '2', '5', '4', '/', '5'], 300);
  check('小数のつもり（5/4 に 1.25）：1回の「分数で」として受け流す（ミス 0）', g.j.done && g.j.misses === 0 && g.st.indexOf('decimal') > 0, g.st);
  const h = go([num('1.2'), div, fr(3, 4)], ['5', '/', '8'], ['1', '0', '/', '1', '6', '5', '/', '8']), i = go([mf(1, 1, 3), div, fr(5, 6)], ['5', '/', '8'], ['1', '5', '/', '2', '4', '5', '/', '8']);
  check('小数と分数のまじり・帯分数でも、自然な約分前（1.2÷3/4 の 16/10、1と1/3÷5/6 の 24/15）は「あと約分だけ」', h.j.done && h.j.misses === 0 && h.st.indexOf('unreduced') > 0 && i.j.done && i.j.misses === 0, [h.st, i.st]);
  const k = go([num('0.75'), mul, fr(2, 3)], ['2', '/', '1'], ['1', '0', '0', '/', '5']);
  check('0.75×2/3（＝1/2）：100 も、式から自然に出てくる分母（まちがえた1字だけ捨てて、分母は残す）', go([num('0.75'), mul, fr(2, 3)], ['2', '/', '1'], ['1', '0', '0', '/', '7']).j.typed.join('') === '100/', k.st);
  const t = ProblemView.textParts('1と1/2は3/2。8と2、どちらも 12と1').map((x) => x.t + (x.w || '') + (x.n || '') + (x.t === 'f' ? '/' + x.d : ''));
  check('文字だけの考え方：「1と1/2」は帯分数になる。「8と2、どちらも」は変わらない', t.join(' ') === 'f11/2 x f3/2 x n x n x n x n', t);
}

// KG.Help の段の進み方（DOM なし。時計を 50ms きざみで進める）
function checkHelpLogic() {
  begin('助けの段の進み方（KG.Help。Node で直接）');
  const { Judge } = require('../shared/pad.js');
  const Help = require('../shared/help.js');
  // 何も打たずに ms たつまで。→ [{ at（秒）, level, by }]
  // 1問目の扱い（15 秒まで何も出さない）は別に確かめるので、ここでは切る
  function idle(grade, more, usual, ms, opts, before, first) {
    const p = problemOf([num(38), plus, num(24)], ['6', '2'], more);
    const j = Judge.create(p, { keep: true });
    const out = [];
    let t = 1000;
    const h = Help.create({ grade, onChange: (level, info) => out.push({ at: Math.round((t - 1000) / 100) / 10, level, by: info.by }) });
    if (opts) h.opts(opts);
    h.start(p, j, { usual, T: usual }, t, first === undefined ? { first: false } : null);
    let btn = null, warm = null, sleep = null, ask = null;
    const end = t + ms;
    while (t < end) {
      t += 50;
      if (before) before(h, j, t - 1000);
      h.tick(t);
      const s = h.state();
      if (btn == null && s.button) btn = (t - 1000) / 1000;
      if (warm == null && s.warm) warm = (t - 1000) / 1000;
      if (ask == null && s.label === 'ask') ask = (t - 1000) / 1000;
      if (sleep == null && h.asleep) sleep = (t - 1000) / 1000;
    }
    return { out, btn, warm, sleep, ask, h, j, s: out.map((x) => x.level + x.by[0] + '@' + x.at).join(' ') };
  }
  const near = (x, y, tol) => x != null && Math.abs(x - y) <= (tol || 0.15);

  let k = idle(2, {}, 4000, 90000);
  check('小2・さわらない：約2倍の時間（4秒 → 8秒）で考え方、20 秒後に1けた、もう 20 秒で答え、読む時間のあとに一時停止してよい',
    k.out.length === 3 && k.out[0].by === 'auto' && near(k.out[0].at, 8) && near(k.out[1].at, 28) && near(k.out[2].at, 48) && near(k.sleep, 68), k.s + ' 停止=' + k.sleep);
  k = idle(2, {}, 1500, 12000);
  const k2 = idle(2, {}, 9000, 12000);
  check('小2：自動の考え方は、速い子でも 6 秒より前には出ない・ゆっくりな子でも 10 秒で出る', near(k.out[0].at, 6) && near(k2.out[0].at, 10), k.s + ' / ' + k2.s);
  k = idle(5, {}, 6000, 120000);
  check('小5・さわらない：30 秒まで何も見せない（ボタンが出て、明るくなるだけ）。30 秒で考え方。答えは時間では出さず、60 秒でボタンが「いっしょに やる？」に。100 秒で一時停止してよい',
    k.out.length === 1 && k.out[0].level === 1 && near(k.out[0].at, 30) && near(k.ask, 60) && near(k.sleep, 100) && near(k.btn, 7.2) && near(k.warm, 12, 0.3) && k.h.state().button && !k.j.strict, k.s + ' ボタン ' + k.btn + ' 明るく ' + k.warm + ' やる？ ' + k.ask + ' 停止=' + k.sleep);
  k = idle(5, {}, 30000, 200000);
  check('小5・重い問題（ふだん 30 秒）：66 秒まで待ってから考え方。読む時間をおいて「いっしょに やる？」（78 秒）。答えは出さない', k.out.length === 1 && near(k.out[0].at, 66) && near(k.ask, 78) && near(k.sleep, 118), k.s + ' ' + k.ask + ' ' + k.sleep);
  k = idle(2, { step: null }, 4000, 90000);
  check('小2・step の無い問題：段1 をとばし、もっと長く待つ（28 秒で1けた）', k.out[0].level === 2 && near(k.out[0].at, 28) && k.out[1].level === 3, k.s);
  k = idle(5, { step: null }, 6000, 120000);
  check('小5・step の無い問題：時間では何も見せない。60 秒で「いっしょに やる？」', k.out.length === 0 && near(k.ask, 60) && near(k.sleep, 100), k.s);
  k = idle(2, {}, 4000, 40000, null, null, true);
  check('1問目（部品を作ったあとの はじめの問題）：小2でも 15 秒までは何も出さない。ボタンは ふだんどおり', near(k.out[0].at, 15) && near(k.btn, 5), k.s + ' ' + k.btn);
  k = idle(2, {}, 4000, 90000, { auto: false });
  check('opts({ auto: false })（タイムアタック・なおし）：時間では何も出ない。ボタンは出る。60 秒さわらなければ一時停止してよい', k.out.length === 0 && k.btn != null && near(k.sleep, 60), k.s + k.sleep);
  k = idle(2, {}, 4000, 30000, { button: false });
  check('opts({ button: false })：ボタンが出ない', k.btn === null);

  // ボタンの出る時刻
  const b1 = idle(5, { recall: true }, 1500, 12000), b2 = idle(5, { recall: true }, 5000, 12000), b3 = idle(5, {}, 3000, 12000), b4 = idle(5, {}, 20000, 12000);
  check('ボタンが出るのは、本人のふだんをすぎてから（速い子でも 4.5〜5 秒より前には出さない。重い問題でも 9 秒で出る）', near(b1.btn, 4.5) && near(b2.btn, 8) && near(b3.btn, 5) && near(b4.btn, 9), [b1.btn, b2.btn, b3.btn, b4.btn]);

  // まちがい
  function misses(grade, more, keys) {
    const p = problemOf([num(7), plus, num(8)], keys || ['5', '6'], more);
    const j = Judge.create(p, { keep: true });
    const lv = [];
    let t = 1000;
    const h = Help.create({ grade });
    h.opts({ auto: false });
    h.start(p, j, { usual: 3000 }, t);
    for (let i = 0; i < 3; i++) {
      t += 500; h.press(j.press('9', t), '9', t);
      const now = h.level;
      for (let u = 0; u < 40; u++) { t += 50; h.tick(t); }
      lv.push(now + '→' + h.level);
    }
    return { s: lv.join(' '), strict: j.strict };
  }
  let m = misses(5, { recall: true });
  check('覚える型：1回目 → 考え方（0.7 秒おいて）、2回目 → 答え', m.s === '0→1 3→3 3→3', m.s);
  m = misses(5, {});
  check('手順の型：1回目 → 考え方、2回目 → 1けた、3回目 → 答え（判定は strict になる）', m.s === '0→1 2→2 3→3' && m.strict === true, m.s);
  m = misses(5, {}, ['6']);
  check('答えが1キーの手順の型：2回目は考え方のまま（1けた目＝答えなので光らせない）、3回目 → 答え', m.s === '0→1 1→1 3→3', m.s);
  m = misses(5, { step: null });
  check('step の無い手順の型：1回目は何も見せない（ボタンが明るくなるだけ）', m.s === '0→0 2→2 3→3', m.s);

  // 指すべり：すぐ打ち直したら、考え方は出ない
  {
    const p = problemOf([num(7), plus, num(8)], ['5', '6']);
    const j = Judge.create(p, { keep: true });
    let t = 0;
    const h = Help.create({ grade: 2 });
    h.start(p, j, { usual: 3000 }, t);
    const run = (ms) => { for (const e = t + ms; t < e;) { t += 50; h.tick(t); } };
    run(1000); h.press(j.press('9', t), '9', t); run(500); h.press(j.press('5', t), '5', t); run(2000);
    check('まちがえて 0.5 秒で打ち直した子（指すべり）には、考え方を出さない（help.level 0 のまま）', h.level === 0 && j.misses === 1, h.state());
    h.press(j.press('6', t), '6', t);
    check('正解のあとも help.level は読める（report に渡す）。次の start で 0 にもどる', h.level === 0 && h.state().button === false);
  }
  // form・ignored では時計がもどらない。受理されたキーではもどる
  {
    const p = problemOf([fr(1, 3), plus, fr(2, 15)], ['1', '5', '/', '7']);
    const j = Judge.create(p);
    let t = 0;
    const h = Help.create({ grade: 2 });
    h.start(p, j, { usual: 4000 }, t, { first: false });
    const run = (ms) => { for (const e = t + ms; t < e;) { t += 50; h.tick(t); } };
    run(3000); h.press(j.press('/', t), '/', t); run(4500);
    const before = h.level;
    run(1000);
    check('打ち方のまちがい（form）では、助けまでの時計はもどらない', before === 0 && h.level === 1, [before, h.level]);
    const q = Object.assign({}, p);
    const j2 = Judge.create(q);
    h.stop(); h.start(q, j2, { usual: 4000 }, t);
    run(6000); h.press(j2.press('1', t), '1', t); run(6000);
    check('受理されたキーで、時計は 0 にもどる（打っている途中の子に出さない）', h.level === 0, h.state());
  }
  // ゲームのひとこと（say）と考え方
  {
    const p = problemOf([num(7), plus, num(8)], ['5', '6']);
    const j = Judge.create(p, { keep: true });
    let t = 0;
    const h = Help.create({ grade: 2 });
    const run = (ms) => { for (const e = t + ms; t < e;) { t += 50; h.tick(t); } };
    h.start(p, j, { usual: 3000 }, t, { note: '置いておく案内' });
    const a = h.state().text;
    run(500); h.say('ひとこと', { ms: 1500 });
    const b = h.state().text;
    run(1600);
    const c = h.state().text;
    h.press(j.press('9', t), '9', t); h.say('おまもりが 守った！', { ms: 1500 }); run(600);
    const d = h.state().text;
    run(200);
    check('文の順番：ゲームのひとこと（say）→ 考え方 → 置いてある案内（note）。まちがいのあと考え方が出るときは、ひとことより先', a === '置いておく案内' && b === 'ひとこと' && c === '置いておく案内' && d === 'おまもりが 守った！' && h.state().text === '途中の1手' && h.level === 1, [a, b, c, d, h.state().text]);
  }
  // 途中で判定だけ作り直しても、段は変わらない
  {
    const p = problemOf([num(7), plus, num(8)], ['5', '6']);
    let t = 0;
    const h = Help.create({ grade: 2 });
    h.start(p, Judge.create(p), { usual: 3000 }, t, { first: false });
    while (t < 8000) { t += 50; h.tick(t); }
    const j2 = Judge.create(p);
    h.start(p, j2, {}, t);
    check('同じ問題で start を呼び直す（判定だけ作り直す）と、段はそのまま', h.level === 1);
  }
  // ---- 第8版：考え方が1〜3行（steps）。段は 1 のまま、行だけが進む
  const STEPS = [{ text: '1行目' }, { text: '2行目' }, { text: '3行目' }];
  const lineSeq = (o) => o.map((x) => x.level + '.' + x.line + x.by[0]).join(' ');
  function lineIdle(grade, more, usual, ms, opts) {
    const p = problemOf([num(38), plus, num(24)], ['6', '2'], Object.assign({ steps: STEPS }, more)), out = [];
    let t = 1000;
    const h = Help.create({ grade, onChange: (level, info) => out.push({ at: Math.round((t - 1000) / 100) / 10, level, line: info.line, by: info.by, text: info.text, from: info.from }) });
    if (opts) h.opts(opts);
    h.start(p, Judge.create(p, { keep: true }), { usual, T: usual }, t, { first: false });
    let sleep = null, ask = null;
    for (const end = t + ms; t < end;) { t += 50; h.tick(t); if (sleep == null && h.asleep) sleep = (t - 1000) / 1000; if (ask == null && h.state().label === 'ask') ask = (t - 1000) / 1000; }
    return { out, h, sleep, ask, s: lineSeq(out), at: out.map((x) => x.at) };
  }
  let g = lineIdle(2, {}, 4000, 110000);
  check('steps・小2・さわらない：8 秒で1行目 → 10 秒ごとに次の行 → 20 秒で1けた → 答え。段は 1 のまま line だけ進む', g.s === '1.1a 1.2s 1.3s 2.3s 3.3s' && near(g.at[0], 8) && near(g.at[1], 18) && near(g.at[2], 28) && near(g.at[3], 48) && near(g.at[4], 68), g);
  g = lineIdle(5, { steps: STEPS.slice(0, 2) }, 6000, 150000);
  check('steps・小5・さわらない：30 秒で1行目、15 秒で2行目。答えは出さず、60 秒で「いっしょに やる？」', g.s === '1.1s 1.2s' && near(g.at[0], 30) && near(g.at[1], 45) && near(g.ask, 60) && near(g.sleep, 100), { s: g.s, at: g.at, ask: g.ask, sleep: g.sleep });
  g = lineIdle(5, {}, 6000, 200000, { toku: true });
  check('とっくん・小5：時間だけでは何も出ない（200 秒）。60 秒でボタンが「いっしょに やる？」に。一時停止してよいのは 150 秒から', g.out.length === 0 && near(g.ask, 60) && near(g.sleep, 150) && g.h.level === 0 && g.h.state().button && Help.TEXT.big.ask === 'いっしょに やる？', { s: g.s, ask: g.ask, sleep: g.sleep });
  g = lineIdle(2, {}, 4000, 200000, { toku: true });
  check('とっくん・小2：時間で出るのは考え方の3行まで。1けた・答えは出ない', g.s === '1.1a 1.2s 1.3s' && g.h.level === 1 && g.h.line === 3, g.s);
  g = lineIdle(2, { steps: null, step: null }, 4000, 200000, { toku: true });
  check('とっくん・小2・考え方の無い問題：時間では何も出ない', g.out.length === 0, g.s);
  {
    // ボタン：1回に1行 → 1けた → 答え。「いっしょに やる？」を押しても、ふつうに1つ進む
    const btn = (grade, keys, steps, opts, wait) => {
      const p = problemOf([num(7), plus, num(8)], keys, { steps, step: null }), out = [], labels = [];
      let t = 0;
      const h = Help.create({ grade, onChange: (level, info) => out.push({ level, line: info.line, by: info.by }) });
      if (opts) h.opts(opts);
      h.start(p, Judge.create(p), { usual: 2000 }, t);
      for (let i = 0; i < 7 && h.level < 3; i++) { for (const e = t + (wait || 6000); t < e;) { t += 50; h.tick(t); } labels.push(h.state().label); h.push(1e9 + i * 1e4); }
      return { s: lineSeq(out), labels: labels.join() };
    };
    let b = btn(5, ['1', '5'], STEPS, { auto: false });
    check('ボタン：1行ずつ → 1けた → 答え。字は ヒント → もっと … → 答え', b.s === '1.1b 1.2b 1.3b 2.3b 3.3b' && b.labels === 'hint,more,more,more,answer', b);
    b = btn(5, ['5'], STEPS.slice(0, 2), { auto: false });
    check('ボタン・答えが1キー：さいごの行の次は「答え」', b.s === '1.1b 1.2b 3.2b' && b.labels === 'hint,more,answer', b);
    b = btn(5, ['1', '5'], [], { auto: false, toku: true }, 61000);
    check('「いっしょに やる？」を押すと、ふつうに1つずつ進む（考え方の無い問題なら 1けた → 答え）', b.s === '2.0b 3.0b' && b.labels === 'ask,ask', b);
  }
  {
    // まちがい：1回に1行ずつ → さいごの行のあとは 1けた → 答え。覚える型の2回目は答え
    const miss = (more, keys, gap, before) => {
      const p = problemOf([num(7), plus, num(8)], keys || ['5', '6'], more), j = Judge.create(p, { keep: true }), out = [];
      let t = 1000;
      const h = Help.create({ grade: 5 });
      h.opts({ auto: false });
      h.start(p, j, { usual: 3000 }, t);
      if (before) before(h);
      for (let i = 0; i < 6 && h.level < 3; i++) { t += 500; h.press(j.press('9', t), '9', t); for (const e = t + (gap || 2000); t < e;) { t += 50; h.tick(t); } out.push(h.level + '.' + h.line); }
      return out.join(' ');
    };
    check('まちがい（手順の型・3行）：1行目 → 2行目 → 3行目 → 1けた → 答え', miss({ steps: STEPS }) === '1.1 1.2 1.3 2.3 3.3', miss({ steps: STEPS }));
    check('まちがい（2行・答えが1キー）：1行目 → 2行目 → 答え', miss({ steps: STEPS.slice(0, 2) }, ['6']) === '1.1 1.2 3.2', miss({ steps: STEPS.slice(0, 2) }, ['6']));
    check('まちがい（覚える型）：1回目で、計算の行まで2行いっしょに → 2回目で答え', miss({ steps: STEPS.slice(0, 2), recall: true }) === '1.2 3.2' && miss({ steps: STEPS, recall: true }) === '1.2 3.3', miss({ steps: STEPS, recall: true }));
    check('覚える型：すぐ続けて2回まちがえたら、答えより先に考え方（2行）。読む間もなく答えにしない。3回目で答え', miss({ steps: STEPS.slice(0, 2), recall: true }, null, 100) === '0.0 1.2 3.2' && miss({ steps: STEPS.slice(0, 2), recall: true }, null, 500) === '1.2 1.2 3.2', [miss({ steps: STEPS.slice(0, 2), recall: true }, null, 100), miss({ steps: STEPS.slice(0, 2), recall: true }, null, 500)]);
    check('続けて すぐ2回まちがえたら、2行目まで いっしょに出る（1行目をとばさない）', miss({ steps: STEPS }, null, 100).indexOf('1.2') > 0, miss({ steps: STEPS }, null, 100));
    check('steps と step が両方あるときは steps、steps が空なら step を1行として使う', (() => { const h = Help.create({ grade: 5 }); const p = problemOf([num(1)], ['1'], { steps: STEPS }), q = problemOf([num(1)], ['1'], { steps: [] }); h.start(p, Judge.create(p), {}, 0); const a = h.lines; h.stop(); h.start(q, Judge.create(q), {}, 0); return a === 3 && h.lines === 1; })());
  }
  // ---- 第9版：押したか（asked）・数え方（howOf）・待機の間（still）・直した式（echo）
  {
    const mk = (grade, more, keys) => {
      const X = { t: 0, ch: [] };
      X.h = Help.create({ grade, onChange: (l, i) => X.ch.push(l + '.' + i.line + i.by[0]) });
      X.p = problemOf([num(7), { t: 'op', v: '×' }, num(8)], keys || ['5', '6'], Object.assign({ steps: STEPS.slice(0, 2), recall: true }, more));
      X.start = (opt) => { X.h.stop(); X.p = Object.assign({}, X.p); X.j = Judge.create(X.p, { keep: true }); X.h.start(X.p, X.j, { usual: 3000 }, X.t, opt); };
      X.run = (ms) => { for (const e = X.t + ms; X.t < e;) { X.t += 50; X.h.tick(X.t); } };
      X.key = (k) => X.h.press(X.j.press(k, X.t), k, X.t);
      return X;
    };
    let X = mk(2);
    X.start({ first: false }); X.run(7000);
    const byTime = [X.h.level, X.h.line, X.h.asked, Help.howOf({ misses: 0, help: X.h.level, asked: X.h.asked })];
    X.key('5'); X.key('6');
    const after = [X.h.level, X.h.asked];
    X.start({ first: false });
    const reset = X.h.asked;
    X.run(5500); X.h.push(1e9); const pushed = X.h.asked; X.key('5'); X.key('6');
    const kept = X.h.asked;
    X.start({ first: false }); X.key('9'); X.run(900);
    const byMiss = [X.h.level, X.h.asked]; X.run(1000); X.h.push(2e9);
    check('help.asked：時間・まちがいで考え方が出ても false。ボタンを押したら true。正解のあとも読めて、つぎの start で false にもどる',
      byTime.join() === '1,2,false,one' && after.join() === '1,false' && reset === false && pushed === true && kept === true && byMiss.join() === '1,false' && X.h.asked === true && X.ch.join(' ') === '1.2a 1.2b 1.2m 2.2b', { byTime, after, reset, pushed, kept, byMiss, ch: X.ch });
    X = mk(5); X.start({ first: false }); X.run(6500); X.h.push(3e9); const one1 = X.h.line; X.run(1500); X.key('9'); X.run(900);
    check('小5・覚える型：ボタンでは1行ずつ。そのあと まちがえたら、計算の行まで出る', one1 === 1 && X.h.level === 1 && X.h.line === 2, [one1, X.h.line]);
    const how = [[0, 0], [0, 1], [0, 1, 1], [0, 2], [0, 3], [1, 0], [1, 1], [1, 1, 1], [2, 3], [2, 3, 1], [1, 0, 0, 1]].map((a) => Help.howOf({ misses: a[0], help: a[1], asked: !!a[2], slip: !!a[3] }));
    check('数え方（howOf）：時間で出た考え方だけ＝一発／押した＝考え方を見て（まちがえたあとでも）／1けた光った＝考え方を見て／押さずに直した＝自分で直した／答えが出た＝写した／打ちすべり＝一発',
      how.join() === 'one,one,seen,seen,copy,self,self,seen,copy,copy,one', how);

    X = mk(2); X.h.opts({ still: true }); X.start();
    X.run(14000); const s1 = X.h.state(); X.run(46000); const s2 = X.h.state();
    X.key('9'); X.run(3000); const s3 = X.h.state(); X.key('9'); X.run(1500); const s4 = X.h.state();
    check('待機・結果・道えらびの間（still）：時間では何も出ない（60 秒）。ボタンだけ出て、15 秒で明るくなる。1回さわっただけ（まちがい1回目）でも教えない。もう1回まちがえたら、いつもどおり教える',
      s1.level === 0 && s1.button && !s1.warm && s2.level === 0 && s2.warm && s3.level === 0 && s3.button && s4.level === 1 && s4.line === 2, { s1, s2, s3, s4 });
    X = mk(2); X.h.opts({ still: true }); X.start(); X.run(30000); X.h.opts({ still: false }); X.run(14000); const s5 = X.h.level; X.run(1500); const s6 = X.h.level;
    X.start(); X.run(6500); const s7 = X.h.level;
    check('still を外すと、時計は 0 から（待っていた 30 秒を数えない）。その問題は1問目（15 秒）、つぎの問題からは ふだんどおり（6 秒）', s5 === 0 && s6 === 1 && s7 === 1, [s5, s6, s7]);
    X.h.stop(); X.h.opts({ still: true }); X.h.opts({ still: false }); X.start(); X.run(14000); const s8 = X.h.level;
    check('つぎの回のはじめも、1問目（still を通ったあと）', s8 === 0, s8);
    X.h.opts({ still: true }); X.start(); X.run(3000); X.key('5'); X.key('6'); X.h.opts({ still: false }); X.start(); X.run(6500);
    check('待機の画面で1問目を解いてから遊びはじめたら（ほしのぼり）、つぎの問題は ふだんどおり 6 秒から', X.h.level === 1, X.h.state());

    {
      // 合戦 → 結果 → 地図 → 合戦：ゲームが何も言わなくても、間があいたら1問目
      const real = performance.now, T0 = real.call(performance); let add = 0;
      performance.now = () => T0 + add;
      X = mk(2); X.start(); X.h.stop(); add += 2500; X.start(); X.run(6500); const g1 = X.h.level; X.h.stop(); add += 7000; X.start(); X.run(14000); const g2 = X.h.level; X.run(1500); const g3 = X.h.level;
      performance.now = real;
      check('問題の無い時間が 6 秒より長かったら、つぎは新しい回の1問目（15 秒）。武将の登場くらいの間（2.5 秒）では変わらない', g1 === 1 && g2 === 0 && g3 === 1, [g1, g2, g3]);
    }

    // 直した式
    X = mk(2); X.start({ first: false }); X.key('9'); X.run(500); X.key('5'); X.key('6');
    X.h.echo(X.p, { kind: 'fixed' });
    X.p = Object.assign({}, X.p, { key: 'next' });
    const e1 = X.h.state().echo; X.start({ first: false, note: '置いておく案内' });
    const e2 = [X.h.state().echo, X.h.state().echoShown]; X.run(700); X.key('5'); const e3 = X.h.state().echoShown; X.h.say('ひとこと', { ms: 300 }); const e4 = X.h.state().echoShown; X.run(350); const e5 = X.h.state().echoShown; X.run(600); const e6 = [X.h.state().echo, X.h.state().text];
    check('直した式（echo）：つぎの start をまたいで 1.5 秒残る。打ちはじめても消えない。ひとこと（say）には場所をゆずる。消えたら、置いてある案内', e1.indexOf('56') > 0 && e2[1] === true && e3 === true && e4 === false && e5 === true && e6[0] === '' && e6[1] === '置いておく案内', [e1, e2, e3, e4, e5, e6]);
    X.h.echo(X.p); const e8 = X.h.state().echo; X.h.stop(); X.h.echo(X.p); const e9 = X.h.state().echo; X.start({ first: false }); const e10 = X.h.state().echo;
    check('同じ式が つぎに出たときは、残さない（答えを式の下に見せてしまう）。echo が start の前でも あとでも', e8 === '' && e9 !== '' && e10 === '', [e8, e9, e10]);
    const other = Object.assign({}, X.p, { key: 'other' });
    X.h.echo(other); X.run(100); X.key('9'); const e7 = X.h.state().echo; X.h.echo(other); X.h.echo(null);
    check('echo：つぎの問題を まちがえたら すぐ消える（考え方の行に場所をあける）。null でも消える', e7 === '' && X.h.state().echo === '', e7);
  }
  {
    // 分数を上の数から打った：順番だけを言い、答えの数字のキーは光らせない
    const lit = [], pad = { hint(k) { lit.push(k); } };
    const p = problemOf([fr(1, 3), plus, fr(2, 15)], ['1', '5', '/', '7']), j = Judge.create(p, { keep: true }), h = Help.create({ grade: 5, pad });
    h.start(p, j, { usual: 9000 }, 0);
    ['7', '/'].forEach((k, i) => h.press(j.press(k, 1000 + i * 400), k, 1000 + i * 400));
    const a = [h.state().text, lit.filter(Boolean).slice(), j.misses];
    ['7', '/', '7', '/'].forEach((k, i) => h.press(j.press(k, 5000 + i * 400), k, 5000 + i * 400));
    check('分子から打つ：「分母が先！」とだけ。15 の 1 のキーは光らない・ミス 0。3回目からは、打ち方も書く', a[0] === '分母が先！' && a[1].length === 0 && a[2] === 0 && h.state().text === Help.TEXT.big.form && lit.filter(Boolean).length === 0, { a, now: h.state().text, lit });
    const q = Object.assign({}, p), j2 = Judge.create(q, { keep: true });
    h.stop(); lit.length = 0; h.start(q, j2, { usual: 9000 }, 0);
    ['1', '5', '7'].forEach((k, i) => h.press(j2.press(k, 1000 + i * 400), k, 1000 + i * 400));
    check('「分の」ぬけでは、「分の」のキーだけが光る（数字ではない）', lit.filter(Boolean).join() === '/' && h.state().text === Help.TEXT.big.form, lit);
  }
  {
    // 「時計 ストップ」：はじめの3回だけ。数えて控えるのは部品
    const profile = { settings: {} }, saved = [];
    const had = globalThis.KG.Store;
    globalThis.KG.Store = { saveSoon(p) { saved.push(p === profile); } };
    const h = Help.create({ grade: 5, stop: { text: '時計 ストップ', profile, key: 'nobori' } }), seen = [];
    const one = (ms, opts) => {
      const p = problemOf([num(7), plus, num(8)], ['1', '5']); let t = 0;
      h.opts(Object.assign({ auto: false, stop: true, toku: false }, opts)); h.stop(); h.start(p, Judge.create(p), { usual: 2000 }, 0);
      let on = false;
      while (t < ms) { t += 50; h.tick(t); on = on || h.state().stop; }
      seen.push((on ? 'o' : '-') + ((profile.settings.helpStop || {}).nobori | 0));
    };
    one(5500); one(9000); one(9000, { stop: false }); one(9000, { toku: true }); one(9000); one(9000); one(9000);
    check('「時計 ストップ」：2 秒 見えていた問題だけ数え、3回で出なくなる。時計の止まらない所（stop: false）・とっくんでは出さない', seen.join(' ') === 'o0 o1 -1 -1 o2 o3 -3' && saved.length === 3 && saved.every(Boolean), { seen, saved, set: profile.settings });
    globalThis.KG.Store = had;
    const j = Judge.create(problemOf([num(7)], ['7']), { blind: true }), hb = Help.create({ grade: 5 }), p = problemOf([num(7)], ['7']);
    hb.start(p, j, { usual: 1000 }, 0);
    for (let t = 0; t < 90000; t += 500) hb.tick(t);
    check('「本番」の判定（blind）を渡されたら、助けは何も出さない', hb.level === 0 && hb.state().text === '' && !hb.state().button && hb.press({ status: 'miss' }, '1', 1).status === 'miss');
  }

  // 文字：小2の漢字・フォント
  const G12 = new Set('一右雨円王音下火花貝学気九休玉金空月犬見五口校左三山子四糸字耳七車手十出女小上森人水正生青夕石赤千川先早草足村大男竹中虫町天田土二日入年白八百文木本名目立力林六引羽雲園遠何科夏家歌画回会海絵外角楽活間丸岩顔汽記帰弓牛魚京強教近兄形計元言原戸古午後語工公広交光考行高黄合谷国黒今才細作算止市矢姉思紙寺自時室社弱首秋週春書少場色食心新親図数西声星晴切雪船線前組走多太体台地池知茶昼長鳥朝直通弟店点電刀冬当東答頭同道読内南肉馬売買麦半番父風分聞米歩母方北毎妹万明鳴毛門夜野友用曜来里理話'.split(''));
  const subset = fs.readFileSync(path.join(ROOT, 'tools/font-subset-chars.txt'), 'utf8');
  const pad = require('../shared/naoshi.js');
  const flat = (T) => { const out = []; for (const k in T) { const v = T[k]; (Array.isArray(v) ? v : [typeof v === 'function' ? v(14, 30, 2) : v]).forEach((s) => out.push(s)); } return out; };
  const kidWords = flat(Help.TEXT.kid).concat(flat(pad.TEXT.kid)), all = kidWords.concat(flat(Help.TEXT.big), flat(pad.TEXT.big));
  const badKid = kidWords.filter((s) => (s.match(/[\u4e00-\u9fff]/g) || []).some((c) => !G12.has(c)));
  const badFont = all.filter((s) => (s.match(/[^\x00-\x7f]/g) || []).some((c) => subset.indexOf(c) < 0 && c !== '　'));
  check('小2の文は、小2までの漢字だけ。どの字も同梱フォントにある', badKid.length === 0 && badFont.length === 0, { badKid, badFont });
}

// なおしに集めるもの（KG.Naoshi.collect。DOM なし）
function checkNaoshiLogic() {
  begin('なおしに集めるもの（KG.Naoshi.collect。Node で直接）');
  const N = require('../shared/naoshi.js');
  const P = (k, n) => problemOf([num(k)], String(n).split(''), { key: k, targetMs: 1000 * k });
  const play = (o) => {
    const c = N.collect(o);
    c.done(P(1, 11), { misses: 1, help: 1 });       // 自分で直した
    c.done(P(2, 12), { misses: 2, help: 3 });       // 写した
    c.done(P(3, 13), { misses: 0, help: 0 });       // 一発
    c.done(P(4, 14), { misses: 1, help: 2 });       // 1けた光って直した
    c.done(P(5, 15), { misses: 0, help: 3 });       // 答えが出て写した
    c.done(P(6, 16), { misses: 1, help: 0, slip: true });
    c.done(P(7, 17), { misses: 1, help: 0 });
    return c;
  };
  const ids = (a) => a.map((x) => x.key).join();
  let c = play();
  check('ふつう（小5）：まちがえた式・写した式の全部。打ちすべりは入らない', c.count() === 5 && ids(c.left()) === '7,5,4,2,1' && c.rest() === 0, ids(c.left()));
  c = play({ skipFixed: true });
  check('skipFixed（小2）：自分で直した式は のせない。写した式だけ（count・left）', c.count() === 2 && ids(c.left()) === '5,2' && c.rest() === 0, [c.count(), ids(c.left())]);
  check('left(5)：足りないときだけ、自分で直した式を足す（「あと5もん なおせば とれる」用）。left(2) では足さない', ids(c.left(5)) === '7,5,4,2,1' && ids(c.left(3)) === '7,5,2' && ids(c.left(2)) === '5,2' && ids(c.left()) === '5,2', [ids(c.left(5)), ids(c.left(3))]);
  c.done(P(5, 15), { misses: 0, help: 0 });
  check('あとで同じ式が 一発で解けたら、小2の一覧からは消える', c.count() === 1 && ids(c.left()) === '2', ids(c.left()));
  c.done(P(7, 17), { misses: 2, help: 3 });
  check('直した式を、あとで写したら のせる', ids(c.left()) === '7,2', ids(c.left()));
  check('ぜんぶ自分で直した回は、なおしが空（ボタンも一覧も出ない）', (() => { const d = N.collect({ skipFixed: true }); d.done(P(1, 11), { misses: 3, help: 1 }); return d.count() === 0 && d.left().length === 0 && d.left(5).length === 1; })());
}

// 「本番」の判定（KG.Judge { blind: true }。DOM なし）
function checkBlindJudge() {
  begin('本番の判定（blind）：打っている間は何も言わず、「決定」で判定する');
  const { Judge, Pad } = require('../shared/pad.js');
  let base = 1e6;
  const P = (keys, more, parts) => problemOf(parts || [num(7), plus, num(8)], keys, Object.assign({}, more, more && more.split ? { answer: { type: 'rem', keys, split: more.split } } : null));
  const run = (p, seq, gap) => { const j = Judge.create(p, { blind: true }); let t = (base += 60000); const st = []; let r; for (const k of seq.split(' ')) { t += gap || 200; r = j.press(k, t); st.push(r.status + (r.reason ? ':' + r.reason : '')); } return { j, r, st: st.join(' '), t }; };
  let a = run(P(['5', '6']), '5 7');
  check("press は 'typed' を返すだけ（まちがった字でも同じ。ok・expected・ミスの数に、合っているかが出ない）", a.st === 'typed typed' && a.r.ok === false && a.j.expected === null && a.j.misses === 0 && a.r.typed.join('') === '57' && a.j.assist().key === null && a.j.nudge() === null, a.r);
  a = run(P(['5', '6']), '5 6 enter');
  check('整数：正解。committed: true・ok: true・reason: null・edits: 0', a.r.status === 'commit' && a.r.committed && a.r.ok && a.r.reason === null && a.r.edits === 0 && !a.r.saved && a.j.done && a.j.misses === 0, a.r);
  a = run(P(['5', '6']), '6 3 enter');
  check('整数：まちがい。本人の答え（63）が残る・misses 1', a.r.committed && !a.r.ok && a.r.text === '63' && a.r.typed.join('') === '63' && a.j.misses === 1, a.r);
  a = run(P(['5', '6']), '5 7 back 6 enter');
  check('けす → 直して正解：edits 1・saved（見直しで すくった）・was に消す前の答え', a.r.ok && a.r.edits === 1 && a.r.saved === true && a.r.was.join('') === '57', a.r);
  a = run(P(['5', '6']), '5 6 back 6 enter');
  check('合っていた答えを消して打ち直しただけなら、saved にしない（edits は 1）', a.r.ok && a.r.edits === 1 && !a.r.saved, a.r);
  a = run(P(['5', '6']), '5 9 back back 4 back 5 6 enter');
  check('何回直しても、直した回数（消して打ち直した回数）で数える', a.r.ok && a.r.edits === 2 && a.r.saved, a.r);
  a = run(P(['5', '6']), '5 6 back 7 enter');
  check('正しい答えを直して まちがえたら、saved ではない', !a.r.ok && !a.r.saved && a.r.edits === 1, a.r);
  const dec = [['0 . 5 enter', true], ['0 . 5 0 enter', true], ['. 5 enter', true], ['0 . 0 5 enter', false], ['5 enter', false]].map(([k, ok]) => run(P(['0', '.', '5']), k).r.ok === ok);
  check('小数：0.5・0.50・「．5」（0.5 になる）は正解。0.05・5 はまちがい', dec.every(Boolean), dec);
  const F = (keys, seq, more) => { const r = run(P(keys, more), seq).r; return (r.ok ? 'ok' : 'ng') + (r.reason ? ':' + r.reason : '') + (r.equal ? '=' : ''); };
  let q = [F(['4', '/', '3'], '4 / 3 enter'), F(['4', '/', '3'], '8 / 6 enter'), F(['4', '/', '3'], '3 / 4 enter'), F(['4', '/', '3'], '0 . 7 5 enter'), F(['4', '/', '3'], '0 . 7 5 enter', { note: '分数で' }), F(['1'], '3 / 3 enter'), F(['0', '.', '5'], '2 / 1 enter'), F(['0', '.', '5'], '2 / 1 enter', { note: '小数で' })];
  check('分数：3/4 は正解、6/8 は「約分わすれ」（unreduced）、4/3 はまちがい。0.75 は「分数で」と言われていなければ正解。3/3（＝1）は約分わすれ', q.join(' ') === 'ok= ng:unreduced= ng ok= ng= ng:unreduced= ok= ng=', q);
  q = [F(['2', '/', '5'], '2 w 2 / 1 enter'), F(['2', '/', '5'], '2 / 5 enter'), F(['2', '/', '5'], '2 w 4 / 2 enter'), F(['2', '/', '5'], '1 w 2 / 3 enter'), F(['2', '/', '5'], '2 w 3 / 1 enter')];
  check('帯分数：2と1/2 も 5/2 も正解。2と2/4 は約分わすれ。1と3/2（帯分数の形でない）・2と1/3 はまちがい', q.join(' ') === 'ok= ok= ng:unreduced= ng= ng', q);
  const R = (seq) => run(P(['3', '2'], { split: 1 }), seq);
  q = [R('3 r 2 enter').r, R('3 r 1 enter').r, R('3 2 enter').r, R('3 enter').r, R('3 r enter').r].map((r) => r.status + (r.committed ? (r.ok ? '+' : '-') : ':' + r.reason));
  check("あまり：商と あまりの両方。あまりの欄が空なら判定しない（'half'）。keys には 'r' が入る", q.join(' ') === 'commit+ commit- ignored:half ignored:half ignored:half' && R('3 r 2 enter').j.keys.join('') === '3r2' && R('3 r 2 enter').r.text === '3あまり2', q);
  q = ['enter', 'back', '3 / enter', '5 . enter', '3 w enter', '/ 3', '3 . . 5', '3 / /', 'w', '0 . 5 /', '0 /'].map((k) => run(P(['4', '/', '3']), k).st);
  check('ありえない打ち方は受け取らない・とちゅうの決定では判定しない', q.join(' | ') === 'ignored:empty | ignored:empty | typed typed ignored:half | typed typed ignored:half | typed typed ignored:half | ignored:shape typed | typed typed ignored:shape typed | typed typed ignored:shape | ignored:shape | typed typed typed ignored:shape | typed ignored:shape', q);
  a = run(P(['5', '6']), '1 2 3 4 5 6 7 8');
  check('打てるのは1つの欄に 6 字まで（わくから あふれない）', a.r.count === 6 && a.st.endsWith('ignored:full ignored:full'), a.st);
  // 早打ち・同時押し・2度押し
  a = run(P(['4', '4']), '4 4 enter', 100);
  check('ふつうの早打ち（100ms 間隔で 4・4・決定）は、ぜんぶ受け取る', a.r.ok, a.st);
  let j = Judge.create(P(['5', '6']), { blind: true }), t = (base += 60000);
  q = [j.press('5', t), j.press('5', t + 20), j.press('6', t + 150), j.press('enter', t + 170), j.press('enter', t + 400), j.press('enter', t + 420), j.press('7', t + 430)].map((r) => r.status + (r.reason ? ':' + r.reason : ''));
  check('同じ字のはね返り（20ms）・字とほとんど同時の決定（20ms）は受け取らない。2度目の決定・判定のあとの字も', q.join(' ') === 'typed ignored:bounce typed ignored:bounce commit ignored:done ignored:done' && j.ok === true, q);
  const n = Judge.create(P(['7']), { blind: true });
  q = [n.press('enter', t + 420), n.press('7', t + 440), n.press('enter', t + 600), n.press('7', t + 640), n.press('enter', t + 900)].map((r) => r.status + (r.reason ? ':' + r.reason : ''));
  check('決定の2度押し・勢いで打った字は、つぎの問題に入らない（空のまま判定もしない）', q.join(' ') === 'ignored:bounce ignored:bounce ignored:empty typed commit', q);
  j = Judge.create(P(['5', '6']), { blind: true }); t = (base += 60000);
  j.press('5', t); j.press('6', t + 5);
  check('ちがう数字の同時押し（2本指）は、来た順に入る', j.typed.join('') === '56');
  // もとの判定は、そのまま
  j = Judge.create(P(['5', '6']), {});
  check('blind を付けなければ、今までの判定のまま', j.press('5', 1).status === 'ok' && j.blind === undefined && j.press('9', 400).status === 'miss');
  q = [Pad.symbolsOf([P(['5']), P(['2', '/', '5']), P(['0', '.', '5']), P(['3', '2'], { split: 1 })], []), Pad.symbolsOf([P(['4', '/', '3'])], ['.', '/']), Pad.symbolsOf([], null)].map((x) => x.join(''));
  check('KG.Pad.symbolsOf：1回分の問題に要る記号（分の・小数点・あまり・帯分数の と）', q[0].split('').sort().join('') === './rw' && q[1] === './' && q[2] === '', q);
  // 本物の出題：どの答えも、keys のとおりに打てば正解になる
  const Learn = require('../shared/learn.js');
  const bad = [], types = {};
  for (const g of [2, 3, 5]) {
    const st = Learn.create(g);
    for (let i = 0; i < 1500; i++) {
      const p = Learn.next(st, { tier: ['easy', 'core', 'hard'][i % 3] });
      try { Learn.report(st, p, { ms: 3000, firstKeyMs: 2000, misses: 0, now: 1e12 + i * 5000 }); } catch (e) { /* 数えるのは判定だけ */ }
      const x = Judge.create(p, { blind: true }); let u = (base += 20000), r;
      for (const k of x.keys) r = x.press(k, u += 150);
      r = x.commit(u += 150);
      types[p.answer.type] = (types[p.answer.type] || 0) + 1;
      if (!r.committed || !r.ok) bad.push(p.text + ' → ' + r.text + ' ' + r.reason);
      if (p.answer.type === 'frac') {      // 2倍した分数は、かならず「約分わすれ」
        const s = p.answer.keys.indexOf('/'), d = 2 * p.answer.keys.slice(0, s).join(''), m = 2 * p.answer.keys.slice(s + 1).join(''), y = Judge.create(p, { blind: true });
        for (const k of (d + '/' + m).split('')) y.press(k, u += 150);
        r = y.commit(u += 150);
        if (r.ok || r.reason !== 'unreduced') bad.push(p.text + ' に ' + m + '/' + d + ' が ' + r.reason);
      }
    }
  }
  check('本物の出題 4500 問：正しい答えは ぜんぶ正解。分数の2倍は「約分わすれ」', bad.length === 0, { bad: bad.slice(0, 6), types });
}

// 「本番」を、本物のタッチで（テンキーの形・式・早打ち・終わってからの見くらべ）
async function checkBlind(browser) {
  checkBlindJudge();
  begin('本番：打つ → けす → 決定（1180×820・小5・本物のタッチ）');
  let { ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=5&set=honban&n=10&blind=1');
  const bs = () => page.evaluate(() => { const v = HP.view.el, b = v.querySelector('.kg-ans-box'); return { typed: HP.cur() ? HP.cur().judge.typed.join('') : null, key: HP.cur() ? HP.cur().p.key : null, box: v.querySelector('.kg-ans') ? v.querySelector('.kg-ans').textContent : '', w: b ? Math.round(b.getBoundingClientRect().width / parseFloat(getComputedStyle(v.querySelector('.kg-problem-row')).fontSize) * 100) / 100 : 0, marks: v.querySelectorAll('.kg-next, .kg-ans-wrong, .kg-can-erase, .kg-ans-ch').length, cls: v.className, help: document.querySelector('.kg-help').classList.contains('kg-on'), n: __KG.state().stats.n, scene: __KG.state().scene, st: __KG.state().problem }; });
  await sleep(300);
  let s = await bs();
  const w0 = s.w;
  const labels = await page.evaluate(() => Array.from(document.querySelectorAll('.kg-pad [data-kg-key]')).map((e) => e.getAttribute('data-kg-key') + '=' + e.textContent).slice(-7));
  check('テンキーに「けす」「決定」が出る（あまり・帯分数のある回なので「あまり」「と」も）。けた数の線は無い', labels.indexOf('back=けす') >= 0 && labels.indexOf('enter=決定') >= 0 && labels.indexOf('r=あまり') >= 0 && labels.indexOf('w=と') >= 0 && s.marks === 0 && s.box === '' && s.st.blind === true, { labels, s });
  await typeKeys(page, ['6', '3']);
  s = await bs();
  check('まちがった字を打っても、何も言わない（赤くならない・助けも出ない）', s.typed === '63' && s.box === '63' && !/kg-miss|kg-ok/.test(s.cls) && !s.help && (await eventsOf(page, 'miss')).length === 0, s);
  await sleep(9000);
  s = await bs();
  check('9 秒 考えていても、助け・ボタン・✕ は出ない', !s.help && s.marks === 0 && (await eventsOf(page, 'help')).length === 0, s);
  await typeKeys(page, ['back', '2', 'enter'], 130);
  await sleep(100);
  s = await bs();
  check('けす → 2 → 決定で、すぐ次の問題（3.14×8）。わくの幅は、答えのけた数がちがっても同じ', s.key === '3.14×8' && s.typed === '' && s.n === 1 && Math.abs(s.w - w0) < 0.02, [w0, s]);
  // 決定の2度押し・空の決定
  await tap(page, keySel('enter')); await tap(page, keySel('enter'));
  s = await bs();
  check('何も打たずに「決定」を押しても、進まない・まちがいにならない', s.key === '3.14×8' && s.n === 1, s);
  // 2本指の同時押し
  const cdp = await ctx.newCDPSession(page);
  const at = async (k) => { const c = await centerOf(page, keySel(k)); return { x: c.x, y: c.y }; };
  const p2 = await at('2'), pe = await at('enter');
  await typeKeys(page, ['2', '5', '.', '1'], 110);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [Object.assign({ id: 1 }, p2), Object.assign({ id: 2 }, pe)] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frames(page, 2);
  s = await bs();
  check('「2」と「決定」を同時に押しても、判定しない（字だけ入る。見直してから押せる）', s.typed === '25.12' && s.key === '3.14×8', s);
  await sleep(150);
  await tap(page, keySel('enter')); await tap(page, keySel('enter'));
  await sleep(120);
  s = await bs();
  check('「決定」の2度押し（トトン）で、つぎの問題まで判定しない', s.key === '7/8−1/2' && s.n === 2 && s.typed === '', s);
  await typeKeys(page, ['8', '/'], 110);
  await tap(page, keySel('enter'));
  await sleep(60);
  s = await bs();
  check('「8分の」で決定しても判定しない。わくの中は分数の形（下に 8、上で点滅）', s.typed === '8/' && s.key === '7/8−1/2' && (await page.evaluate(() => { const f = document.querySelector('.kg-ans-blind .kg-frac'); return !!f && f.lastChild.textContent === '8' && !!f.firstChild.querySelector('.kg-blind-caret'); })), s);
  await shot(page, 'blind-frac');
  await typeKeys(page, ['4', 'enter'], 130);                     // 4/8（まちがい）
  await sleep(100);
  await typeKeys(page, ['3', 'r', '2', 'enter'], 130);           // 17÷5
  await sleep(100);
  await typeKeys(page, ['2', 'w', '4', '/', '2', 'enter'], 130); // 3/4+7/4 に 2と2/4（約分わすれ）
  await sleep(100);
  await page.keyboard.press('4'); await sleep(100); await page.keyboard.press('Backspace'); await sleep(100); await page.keyboard.press('4'); await sleep(120); await page.keyboard.press('Enter');
  await sleep(180);       // 判定のあと 0.12 秒は、前の問題の指として受け取らない（AFTER_COMMIT）。混んだ機械でも確実に その後ろで
  s = await bs();
  check('パソコンのキーボード（Backspace・Enter）でも、けす・決定ができる', s.key === '1/4+1/4' && s.n === 6, s);
  for (const ks of [['2', '/', '1'], ['8', '/', '7'], ['9', '4', '.', '2'], ['1']]) { await typeKeys(page, ks.concat('enter'), 130); await sleep(180); }
  const r = await page.evaluate(() => ({ scene: __KG.state().scene, a: HP.answers().map((x) => [x.p.key, x.text, x.ok, x.reason, x.edits, x.saved]), text: document.querySelector('.hp-blind').textContent, frac: document.querySelectorAll('.hp-blind .kg-eq-typed .kg-frac').length }));
  check('終わってから、本人の答えと正しい答えを並べられる（4/8 → 3/8、2と2/4 → 約分！）。見直して直した問題は「すくった」', r.scene === 'result' && r.a.filter((x) => x[2]).length === 8 && r.a[0][5] === true && r.a[2][1] === '4/8' && r.a[4][1] === '2と2/4' && r.a[4][3] === 'unreduced' && r.a[5][4] === 1 && r.a[5][5] === false && /8\/10/.test(r.text) && /すくった/.test(r.text) && r.frac === 2, r);
  await shot(page, 'blind-result');
  // もどす
  const back = await page.evaluate(() => { HP.pad.setBlind(false); const k = Array.from(document.querySelectorAll('.hp-side .kg-pad [data-kg-key]')).map((e) => e.getAttribute('data-kg-key')).join(''); const p = Object.assign({}, HP.problems.add); HP.view.show(p, { animate: false }); return { k, cols: getComputedStyle(document.querySelector('.hp-side .kg-pad')).gridTemplateColumns.split(' ').length, ch: document.querySelectorAll('.hp-side .kg-ans-ch').length, blind: HP.view.blind }; });
  check('setBlind(false) で、もとの3列にもどる。つぎの show は、ふつうの式', back.k === '123456789.0/' && back.cols === 3 && back.ch === 2 && back.blind === false, back);
  await ctx.close();

  for (const vp of VIEWPORTS) {
    for (const o of [['zuba', 'right', ''], ['zuba', 'left', 'r'], ['nobori', 'left', 'rw']]) {
      ({ ctx, page } = await openHelp(browser, vp, 'grade=5&set=add&n=1&blind=1&panel=' + o[0] + '&side=' + o[1]));
      const x = await page.evaluate(async (extra) => {
        HP.pad.setBlind(true, { symbols: ['.', '/'].concat(extra.split('').filter(Boolean)) });
        const near = 0.6, V = HP.view, bad = [], rect = (e) => e.getBoundingClientRect(), panel = rect(document.getElementById('panel'));
        const keys = Array.from(document.querySelectorAll('.hp-side .kg-pad [data-kg-key]')).map((e) => { const r = rect(e); return { key: e.getAttribute('data-kg-key'), left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; });
        const names = Object.keys(HP.problems), T = [['1', '2', '3', '4', '5', '6'], ['1', '2', '3', '4', '.', '5', '6'], ['1', '2', '3', '4', '/', '5', '6', '7'], ['1', '2', 'w', '1', '2', '3', '/', '4', '5']];
        let n = 0, min = 999;
        for (const k of names) for (const t of T.concat([[]], HP.problems[k].answer.split ? [['1', '2', 'r', '3', '4']] : [])) {
          const p = Object.assign({}, HP.problems[k]);
          V.show(p, { animate: false, blind: true }); V.setTyped(t); n++;
          document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { /* 点滅 */ } });
          const row = V.el.querySelector('.kg-problem-row'), r = rect(row), b = rect(V.el.querySelector('.kg-ans')), px = parseFloat(getComputedStyle(row).fontSize);
          min = Math.min(min, px);
          if (r.left < panel.left - near || r.right > panel.right + near || r.top < panel.top - near || r.bottom > panel.bottom + near) bad.push(k + ' ' + t.join('') + ' がはみ出す ' + [r.top - panel.top, panel.bottom - r.bottom, r.left - panel.left, panel.right - r.right].map((v) => v.toFixed(1)));
          Array.from(V.el.querySelectorAll('.kg-ans .kg-p-n, .kg-ans .kg-frac')).forEach((e) => { const q = rect(e); if (q.left < b.left - near || q.right > b.right + near || q.top < b.top - near || q.bottom > b.bottom + near) bad.push(k + ' ' + t.join('') + ' の字が わくの外'); });
        }
        return { bad, n, min: Math.round(min * 10) / 10, keys };
      }, o[2]);
      const kb = keyProblems(x.keys, vp), tile = await padTiling(page), en = x.keys.find((k) => k.key === 'enter'), k0 = x.keys.find((k) => k.key === '1');
      check(vp.width + '×' + vp.height + '・' + o[0] + '・' + (o[1] === 'left' ? '左きき' : '右きき') + (o[2] ? '・記号 ' + o[2] : '') + '：キーは 72px 以上・重ならない・すき間なし、式と打った字が わくに収まる（' + x.n + ' 場面。いちばん小さい式 ' + x.min + 'px）',
        kb.length === 0 && tile.dead === 0 && x.bad.length === 0 && en.width >= 72 && en.height >= (o[2] === 'rw' ? k0.height - 1 : k0.height * 2 - 1), { kb, dead: tile.dead, bad: x.bad.slice(0, 6), en, k0 });
      await ctx.close();
    }
  }
  begin('本番：帯分数の式・1をこえる分数の答え（第9版）');
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=5&set=mix2,imp2&n=2&blind=1'));
  await sleep(200);
  const nb = await page.evaluate(() => ({ note: (document.querySelector('.kg-p-note') || {}).textContent, w: !!document.querySelector('[data-kg-key="w"]') }));
  await typeKeys(page, ['1', 'w', '2', '/', '1'], 130);
  await shot(page, 'blind-mixed');
  await typeKeys(page, ['enter'], 200);
  await typeKeys(page, ['1', '2', '/', '1', '7'], 130); await typeKeys(page, ['enter'], 200);
  const ab = await page.evaluate(() => HP.answers().map((a) => [a.text, a.ok]));
  check('札は「分数で」（帯分数でもよい）。テンキーに「と」。帯分数 1と1/2 でも、仮分数 17/12 でも正解', nb.note === '分数で' && nb.w && JSON.stringify(ab) === '[["1と1/2",true],["17/12",true]]', { nb, ab });
  await ctx.close();
}

// 1日の控え：本物の localStorage・2つのページ・容量いっぱい
async function checkSnap(browser) {
  begin('1日の控え（KG.Store.snapDay / undoDay）：本物のブラウザの2つのページで');
  const ctx = await browser.newContext({ viewport: VIEWPORTS[1], hasTouch: true });
  // KG.Platform は入れない（入れると、書きかえに気づいたページが自分で読み込み直す。ここでは、読み込み直す前の古いページで書いてしまわないことを見る）
  const html = '<!doctype html><meta charset="utf-8"><script src="shared/store.js"></script><script>window.CHANGED = []; KG.Store.onExternalChange(function (ids) { CHANGED.push(ids.join()); });</script>';
  const open = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push('[pageerror] ' + e.message)); await p.route((u) => u.pathname === '/__store.html', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html })); await p.goto(BASE + '/__store.html'); return p; };
  const A = await open(), B = await open();
  await A.evaluate(() => { const p = KG.Store.load('aoi'); KG.Store.game(p, 'zuba', { stars: 0 }).stars = 100; KG.Store.save(p); });
  // ゲーム（B）が始める → 遊ぶ → ランチャー（A）が「なかったことに する」
  let r = await B.evaluate(() => { const p = KG.Store.load('aoi', { fresh: true }); window.P1 = p; const ok = KG.Store.snapDay(p); p.games.zuba.stars = 250; KG.Store.save(p); return { ok, again: KG.Store.snapDay(p), can: !!KG.Store.canUndo('aoi') }; });
  await A.waitForTimeout(150);
  const heard = await A.evaluate(() => [CHANGED.slice(), KG.Store.isStale('aoi')]);
  check('ゲームが控えて遊ぶ → ランチャーのページは「書きかわった」と気づく', r.ok && r.again && r.can && heard[0].join() === 'aoi' && heard[1], { r, heard });
  await B.evaluate(() => { P1.games.zuba.stars = 999; KG.Store.saveSoon(P1); });      // まだ書いていない書き残し
  r = await A.evaluate(() => { KG.Store.load('aoi', { fresh: true }); const p = KG.Store.undoDay('aoi'); return { stars: p && p.games.zuba.stars, disk: JSON.parse(localStorage.getItem('kg1:p:aoi')).games.zuba.stars, day: localStorage.getItem('kg1:p:aoi:day') }; });
  await B.waitForTimeout(1300);
  await B.evaluate(() => KG.Store.flush());
  const after = await B.evaluate(() => ({ disk: JSON.parse(localStorage.getItem('kg1:p:aoi')).games.zuba.stars, stale: KG.Store.isStale('aoi'), changed: CHANGED.slice(), save: KG.Store.save(P1) }));
  check('戻すと朝の 100 にもどる。ゲームの書き残し（999）で もどらない。ゲームのページは「書きかわった」と気づく', r.stars === 100 && r.disk === 100 && r.day === null && after.disk === 100 && after.stale && after.changed.indexOf('aoi') >= 0 && after.save === false, { r, after });
  // 容量いっぱい（本物の上限まで うめる）
  r = await A.evaluate(() => {
    const p = KG.Store.load('aoi', { fresh: true });
    p.games.pad = { x: 'x'.repeat(60000) };
    KG.Store.save(p);
    let n = 0, size = 1 << 20;
    while (size > 64) { try { localStorage.setItem('fill' + n, 'f'.repeat(size)); n++; } catch (e) { size = size >> 1; } }
    const before = localStorage.getItem('kg1:p:aoi'), snap = KG.Store.snapDay(p), same = localStorage.getItem('kg1:p:aoi') === before, half = localStorage.getItem('kg1:p:aoi:day');
    // 少し空けて控えを入れ、また いっぱいにして、本体を大きくする
    for (let i = 0; i < n; i++) localStorage.removeItem('fill' + i);
    const snap2 = KG.Store.snapDay(p);
    size = 1 << 20; n = 0;
    while (size > 64) { try { localStorage.setItem('fill' + n, 'f'.repeat(size)); n++; } catch (e) { size = size >> 1; } }
    p.games.pad.x = 'x'.repeat(90000);
    const w = console.warn; console.warn = () => {};
    const saved = KG.Store.save(p);
    console.warn = w;
    const out = { snap, same, half, snap2, saved, len: JSON.parse(localStorage.getItem('kg1:p:aoi')).games.pad.x.length, day: localStorage.getItem('kg1:p:aoi:day'), play: KG.Store.canSave() };
    for (let i = 0; i < n; i++) localStorage.removeItem('fill' + i);
    return out;
  });
  check('保存先が いっぱいでも、本体は壊れない（控えは入らないだけ）。あとで いっぱいになったら、控えを消して本体を保存する', r.snap === false && r.same && r.half === null && r.snap2 === true && r.saved === true && r.len === 90000 && r.day === null, r);
  await ctx.close();
}

async function openHelp(browser, vp, query, ctxOpts) {
  const ctx = await browser.newContext(Object.assign({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, ctxOpts || {}));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('[console] ' + m.text()); });
  await page.goto((await helppage.install(page, BASE)) + '?' + query);
  await page.waitForFunction(() => window.HP && HP.ready && document.fonts.status === 'loaded');
  await frames(page);
  return { ctx, page };
}
const HINT = '[data-kg-act="hint"]';
const hs = (page) => page.evaluate(() => { const s = HP.help.state(); const b = document.querySelector('.kg-help-btn'); const v = HP.view.el; return Object.assign(s, { shown: getComputedStyle(b).visibility === 'visible' && Number(getComputedStyle(b).opacity) > 0.5, label: b.textContent, typed: HP.cur() ? HP.cur().judge.typed.join('') : null, misses: HP.cur() ? HP.cur().judge.misses : null, lit: (document.querySelector('.kg-key.kg-hint') || { getAttribute() { return null; } }).getAttribute('data-kg-key'), revealed: v.classList.contains('kg-revealed'), x: !!v.querySelector('.kg-can-erase'), part: (v.querySelector('.kg-p-part') || {}).textContent || '', key: HP.cur() ? HP.cur().p.key : null, line: (document.querySelector('.kg-help-line') || {}).textContent || '' }); });
const typeKeys = async (page, keys, gap, scope) => { for (const k of keys) { await tap(page, (scope || '.hp-side ') + keySel(k)); await sleep(gap || 90); } };

async function checkHelp(browser) {
  begin('助けの段：本物のタッチで（ボタン・考え方・1けた・答え。1180×820・小2）');
  let { ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=2&set=add,kuku1,sub&n=3&usual=2000&auto=0');
  await sleep(1500);
  let s = await hs(page);
  const quiet = !s.button && !s.shown && s.line === '';
  await page.waitForFunction(() => HP.help.state().button, null, { timeout: 6000 });
  await sleep(700);
  s = await hs(page);
  check('はじめの数秒は何も出ていない。そのあと「ヒント」ボタンが静かに出る（考え方は まだ）', quiet && s.shown && s.label === 'ヒント' && s.level === 0 && s.line === '', s);
  // 押した瞬間（指を離す前）に反応する
  const cdp = await ctx.newCDPSession(page);
  const c = await centerOf(page, HINT);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y }] });
  await frames(page, 2);
  const held = await hs(page);
  const pressedLook = await page.evaluate((q) => document.querySelector(q).classList.contains('kg-pressed'), HINT);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check('ボタンは、押した瞬間（離す前）に反応する：考え方が出て、ボタンは「もっと」になる', held.level === 1 && held.by === 'button' && /30\+20=50/.test(held.line) && held.label === 'もっと' && pressedLook, held);
  check('考え方の行に、答え（62）は入っていない。テンキーは光らず、入力も判定も そのまま', !/62/.test(held.line) && held.lit === null && !held.revealed && held.typed === '' && held.misses === 0, held);
  await tap(page, HINT);
  s = await hs(page);
  check('続けて2度押し（トトン）しても、もう1段は進まない', s.level === 1, s);
  await sleep(650);
  await tap(page, HINT);
  s = await hs(page);
  check('もう一度押すと、次に打つキー（6）が光る。ボタンは「こたえ」になる', s.level === 2 && s.lit === '6' && s.label === 'こたえ' && !s.revealed, s);
  await typeKeys(page, ['6']);
  s = await hs(page);
  check('光ったキーを打つと、光は消える（次のキーは光らせない）', s.typed === '6' && s.lit === null && s.level === 2, s);
  await sleep(700);
  await tap(page, HINT);
  s = await hs(page);
  check('さらに押すと、うすい答えと考え方。ボタンは消え、つぎのキーが光る', s.level === 3 && s.revealed && /50\+12=62/.test(s.line) && s.lit === '2' && !s.shown && s.typed === '6', s);
  await typeKeys(page, ['2']);
  let last = await page.evaluate(() => HP.last);
  s = await hs(page);
  check('打ち終えると次の問題へ。help.level（3）を report に渡せる。前の文・光・ボタンは残らない', last.help === 3 && last.misses === 0 && s.key === '3×2' && s.level === 0 && s.line === '' && s.lit === null && !s.shown, { last, s });
  const evs = (await eventsOf(page, 'help')).map((e) => e.level + e.by);
  check("テスト用のフック（__KG.events）に 'help' が積まれる（段・きっかけ）", evs.join() === '1button,2button,3button', evs);

  // 答えが1キー：1 → 3（「こたえ」と正直に書く）
  await page.waitForFunction(() => HP.help.state().button, null, { timeout: 6000 });
  await sleep(300);
  await tap(page, HINT); await sleep(650);
  s = await hs(page);
  const one = s.label;
  await tap(page, HINT);
  s = await hs(page);
  check('答えが1キーの問題：考え方の次は「こたえ」（1けた目を光らせて「ヒント」とは言わない）', one === 'こたえ' && s.level === 3 && s.revealed, [one, s.level]);
  await typeKeys(page, ['6']);

  // まちがい：合っていた字は残る・赤い字・考え方
  await sleep(200);
  await typeKeys(page, ['3', '6'], 60);
  const red = await page.evaluate(() => { const w = document.querySelector('.kg-ans-wrong'); return w ? [w.textContent, w.parentNode.previousElementSibling && w.parentNode.previousElementSibling.textContent, document.querySelector('.kg-problem').classList.contains('kg-miss')] : null; });
  s = await hs(page);
  check('42−7 に 3・6：まちがえた 6 だけが、入るはずだったマスに赤く出る。合っていた 3 は残る。考え方は まだ出ない', !!red && red[0] === '6' && red[1] === '3' && red[2] === false && s.typed === '3' && s.level === 0, { red, s });
  await sleep(900);
  s = await hs(page);
  check('0.7 秒たっても打ち直さなければ、考え方が出る（1回目のまちがい）。赤い字は消えている', s.level === 1 && s.by === 'miss' && s.line !== '' && (await page.evaluate(() => !document.querySelector('.kg-ans-wrong'))), s);
  await shot(page, 'help-kid-miss');
  await typeKeys(page, ['5']);
  last = await page.evaluate(() => HP.last);
  check('続きの 5 だけで正解（help 1・ミス 1）', last.key === '42−7' && last.help === 1 && last.misses === 1, last);
  await ctx.close();

  begin('考え方が3行に分かれている問題（steps）：本物のタッチで（1180×820・小5）');
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=5&set=sub3,sub3,inv2&n=3&usual=2000&auto=0&stop=1'));
  const rows = () => page.evaluate(() => Array.from(document.querySelectorAll('.kg-help-text > *')).filter((e) => e.style.display !== 'none').map((e) => e.textContent + (e.classList.contains('kg-help-line') ? '*' : '')));
  await page.waitForFunction(() => HP.help.state().button, null, { timeout: 7000 });
  await sleep(700);
  const mark = await page.evaluate(() => { const b = document.querySelector('.kg-help-btn'), e = b.querySelector('small'), p = document.querySelector('.kg-help-pill').getBoundingClientRect(), r = e.getBoundingClientRect(); return { t: e.textContent, px: parseFloat(getComputedStyle(e).fontSize), inside: r.left >= p.left && r.right <= p.right && r.bottom <= p.bottom, label: b.querySelector('span span').textContent }; });
  check('はじめの3回：「ヒント」の下に「時計 ストップ」（13px 以上・ボタンの中）', mark.t === '時計 ストップ' && mark.px >= 13 && mark.inside && mark.label === 'ヒント', mark);
  await shot(page, 'help-stop');
  const seenRows = [];
  for (let i = 0; i < 3; i++) { await tap(page, HINT); await sleep(80); const q = await hs(page); seenRows.push([q.level, q.line, q.label, q.lit, (await rows()).length, q.revealed]); if (i < 2) await sleep(560); }
  check('ヒントを押すたびに、次の行。前の行は上に小さく残る。段は 1 のまま・キーは光らない・答えは出ない', seenRows.every((x) => x[0] === 1 && x[3] === null && !x[5]) && seenRows[0][4] === 1 && seenRows[1][4] === 2 && seenRows[2][4] >= 2, seenRows);
  await shot(page, 'help-steps');
  s = await page.evaluate(() => ({ st: HP.help.state(), lines: HP.lines.map((x) => x.join('.')).join(' '), pub: [HP.help.line, HP.help.lines], stop: document.querySelector('.kg-help-btn small').textContent, saved: HP.profile.settings.helpStop }));
  check('onChange と state に、何行目かが出る（line・lines）。押したら「時計 ストップ」は消え、1回と数えて控える', s.lines === '1.1.button 1.2.button 1.3.button' && s.pub.join() === '3,3' && s.st.line === 3 && s.st.lines === 3 && s.stop === '' && s.saved.help === 1, s);
  await sleep(600);
  await tap(page, HINT);
  s = await hs(page);
  check('さいごの行の次は、これまでどおり1けた（8 が光る）', s.level === 2 && s.lit === '8', s);
  await typeKeys(page, ['8', '/', '3']);
  await sleep(150);
  // まちがい：1行ずつ。分子から打ったときは、分母を教えない
  await typeKeys(page, ['3', '/'], 90);
  await sleep(120);
  s = await hs(page);
  check('上の数（3）から打つ：「分母が先！」とだけ。8 のキーは光らない・ミス 0', s.line === '分母が先！' && s.lit === null && s.misses === 0 && s.typed === '' && s.level === 0, s);
  await shot(page, 'help-swap');
  await sleep(2700);
  const byMiss = [];
  for (let i = 0; i < 4; i++) { await typeKeys(page, ['7', '/'], 60); await sleep(1250); const q = await page.evaluate(() => [HP.help.level, HP.help.line]); byMiss.push(q.join('.')); }
  check('まちがい1回に1行ずつ → さいごの行のあとは 1けた', byMiss.join(' ') === '1.1 1.2 1.3 2.3', byMiss);
  await ctx.close();
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=5&set=sub3&n=1&usual=2000&toku=1&fast=12'));
  await page.waitForFunction(() => HP.help.state().label === 'ask', null, { timeout: 12000 });
  await sleep(500);
  s = await page.evaluate(() => { const e = document.querySelector('.kg-help-btn span span').getBoundingClientRect(), p = document.querySelector('.kg-help-pill').getBoundingClientRect(); return { t: document.querySelector('.kg-help-btn').textContent, level: HP.help.level, at: HP.help.state().t, rows: Math.round(e.height), inside: e.left >= p.left && e.right <= p.right && e.top >= p.top && e.bottom <= p.bottom, changes: HP.changes.length }; });
  check('とっくん・小5：60 秒たっても答えは出ず、ボタンが「いっしょに やる？」に変わるだけ', s.t === 'いっしょに やる？' && s.level === 0 && s.at >= 60000 && s.inside && s.changes === 0, s);
  await shot(page, 'help-toku');
  await tap(page, HINT);
  s = await hs(page);
  check('押せば、考え方の1行目から', s.level === 1 && s.line === '8と2、どちらの倍数でもある数は？' && s.label === 'もっと', s);
  await ctx.close();

  begin('助けの段：速い子の画面でちらつかない・押しまちがえない・一時停止をはさむ');
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=2&set=kuku,add,sub,twin&n=40&usual=1800'));
  await page.evaluate(() => { window.SEEN = 0; window.TICKS = 0; const b = document.querySelector('.kg-help-btn'), x = () => { TICKS++; if (Number(getComputedStyle(b).opacity) > 0.02 || document.querySelector('.kg-help-line')) SEEN++; requestAnimationFrame(x); }; x(); });
  for (let i = 0; i < 6; i++) { await sleep(1500 + (i % 3) * 500); const ks = (await state(page)).problem.keys; await typeKeys(page, ks, 260); }
  let seen = await page.evaluate(() => [SEEN, TICKS, HP.changes.length, __KG.state().stats.n]);
  check('1問 1.8〜2.8 秒で6問：ボタンも考え方も1コマも出ない', seen[0] === 0 && seen[1] > 300 && seen[2] === 0 && seen[3] === 6, seen);
  // 打った直後にボタンに当たった指
  await page.waitForFunction(() => HP.help.state().button, null, { timeout: 8000 });
  await sleep(300);
  let k0 = (await state(page)).problem.keys;
  const kc = await centerOf(page, '.hp-side ' + keySel(k0[0])), hc = await centerOf(page, HINT);
  await page.touchscreen.tap(kc.x, kc.y);
  await page.touchscreen.tap(hc.x, hc.y);
  s = await hs(page);
  check('キーを打った直後（0.26 秒以内）にボタンに当たっても、段は上がらない（上の段のキーの打ちそこない）', s.level === 0 && s.typed === k0[0], s);
  await typeKeys(page, k0.slice(1));
  // 一時停止
  await sleep(300);
  await page.evaluate(() => { HP.changes.length = 0; });
  const t0 = await page.evaluate(() => HP.help.state().t);
  await page.evaluate(() => KG.Platform.pause('test'));
  await sleep(4000);
  const paused = await hs(page);
  const hintDuringPause = await (async () => { const cc = await centerOf(page, HINT); await page.touchscreen.tap(cc.x, cc.y); return (await hs(page)).level; })();
  await page.evaluate(() => KG.Platform.resume('test'));
  await sleep(300);
  s = await hs(page);
  check('一時停止の 4 秒は数えない（助けの時計が進まない）。止まっている間は、ボタンも わくも効かない', paused.t - t0 < 120 && s.t - t0 < 600 && s.level === 0 && hintDuringPause === 0, { t0, paused: paused.t, after: s.t });
  await sleep(6500);
  s = await hs(page);
  check('再開したあと、残りの時間で考え方が自動で出る（小2。ふだんの約2倍・6秒から）', s.level === 1 && s.by === 'auto', s);
  await ctx.close();

  begin('助けの段：だれも さわらないとき（時計を 8 倍に進めて）');
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=2&set=add&n=2&usual=3000&fast=8&first=0'));
  await page.waitForFunction(() => HP.help.asleep, null, { timeout: 15000 });
  s = await page.evaluate(() => ({ ch: HP.changes.slice(), at: HP.asleepAt, rev: HP.view.el.classList.contains('kg-revealed') }));
  check('考え方 → 1けた → 答え と進み、答えを読む時間のあとに asleep（自動の一時停止をしてよい）', JSON.stringify(s.ch) === '[[1,"auto"],[2,"safety"],[3,"safety"]]' && s.rev && s.at >= 65000 && s.at < 69000, s);
  await page.evaluate(() => { KG.Platform.pause('z'); });
  await sleep(200);
  s = await page.evaluate(() => { KG.Platform.resume('z'); return HP.help.asleep; });
  await sleep(500);
  check('再開した瞬間に、また眠らない（つづけて一時停止しない）。答えは見えたまま', s === false && (await page.evaluate(() => !HP.help.asleep && HP.help.level === 3 && HP.view.el.classList.contains('kg-revealed'))));
  await ctx.close();

  begin('打ちまちがいの消しかた：答えのわくを たたく・約分の続き（1024×768・小5・本物のタッチ）');
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[0], 'grade=5&set=fdec,fadd,fmid,add&n=4&usual=6000'));
  await sleep(200);
  await typeKeys(page, ['8', '8']);
  await sleep(900);
  s = await hs(page);
  const x1 = s.x;
  await sleep(1000);
  s = await hs(page);
  check('7/8 に 88 と打って止まる：わくに ✕ が出て、1.5 秒で「わくを押すと消せる」。「分の」は光らない', x1 && /わくを押すと消せる/.test(s.line) && s.lit === null && s.misses === 0 && s.typed === '88', s);
  await shot(page, 'help-erase');
  await page.evaluate(() => { window.OUTER = 0; KG.Platform.onTap(document.getElementById('panel'), () => { OUTER++; }, { sound: false }); });
  await tap(page, '.kg-ans');
  s = await hs(page);
  check('わくを たたくと空になる。まちがいに数えない。文と ✕ は消える。パネルに付けた onTap は動かない', s.typed === '' && s.misses === 0 && s.line === '' && !s.x && (await page.evaluate(() => OUTER)) === 0 && (await eventsOf(page, 'erase')).length === 1, s);
  await typeKeys(page, ['8', '/', '7']);
  last = await page.evaluate(() => HP.last);
  check('そのまま正しく打って正解（ミス 0・助け 0）', last.key === '0.875|分数で' && last.misses === 0 && last.help === 0, last);
  // 約分わすれ
  await typeKeys(page, ['3', '0', '/', '1', '4']);
  await sleep(250);
  s = await hs(page);
  check('1/3+2/15 に 14/30：分数が式に残り（＝ 14/30 ＝ □/□）、「合ってる！ あと約分だけ」。ミス 0', s.part === '1430=' && /合ってる！ あと約分だけ/.test(s.line) && s.typed === '' && s.misses === 0, s);
  await sleep(2600);
  s = await hs(page);
  check('文は、打ち始めるまで消えない（3 秒後もある）', /あと約分だけ/.test(s.line), s.line);
  await shot(page, 'help-unreduced');
  await tap(page, HINT);
  s = await hs(page);
  check('ここでヒントを押すと、約分の考え方（何でわるか）になる。答えの数字は無い', s.level === 1 && s.line === '14も30も2でわれる', s.line);
  await typeKeys(page, ['1', '5', '/']);
  await sleep(100);
  // 上の数だけ消す
  const num1 = await page.evaluate(() => { const b = document.querySelector('.kg-ans .kg-ans-box').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await page.touchscreen.tap(num1.x, num1.y);
  s = await hs(page);
  check('分子がまだ無いときに上のわくを たたくと、ぜんぶ消える', s.typed === '', s.typed);
  await typeKeys(page, ['1', '5', '/', '7']);
  last = await page.evaluate(() => HP.last);
  check('続きの約分 7/15 だけを打って正解（ミス 0）', last.key === '1/3+2/15' && last.misses === 0, last);
  // □ が式の途中
  await typeKeys(page, ['1', '2', '/', '2']);
  await sleep(200);
  s = await hs(page);
  check('□ が式の途中のとき（□+1/3=1/2 に 2/12）は、式には残さず、下の行に「2/12 を約分！」', s.part === '' && /を約分！/.test(s.line) && (await page.evaluate(() => !!document.querySelector('.kg-help-line .kg-frac'))), s);
  await typeKeys(page, ['6', '/', '1']);
  // 整数：✕ は出さないが、たたけば消える
  await typeKeys(page, ['6']);
  await sleep(1000);
  s = await hs(page);
  const xInt = s.x;
  await tap(page, '.kg-ans');
  s = await hs(page);
  check('整数の答え：残っている字は必ず合っているので ✕ は出さない。たたけば消える（ミス 0）', !xInt && s.typed === '' && s.misses === 0, s);
  await typeKeys(page, ['6', '2']);
  check('4問とも正解で終わる', (await state(page)).scene === 'result' && (await state(page)).stats.miss === 0, (await state(page)).stats);
  await ctx.close();

  begin('第9版：九九の考え方は2行いっしょに・直した式を残す・押していない一発・待機の間（1180×820・小2・本物のタッチ）');
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=2&set=k67,add,sub,k67,add&n=5&usual=2000&auto=0'));
  await sleep(200);
  await typeKeys(page, ['9']);
  await sleep(950);
  s = await page.evaluate(() => ({ rows: Array.from(document.querySelectorAll('.kg-help-text > *')).filter((e) => e.style.display !== 'none').map((e) => e.textContent), lv: HP.help.level, line: HP.help.line, asked: HP.help.asked, px: parseFloat(getComputedStyle(document.querySelector('.kg-help-line')).fontSize) }));
  check('6×7 を1回まちがえる：「7を 5と 2に わける」と「6×5=30 と 6×2=12」が2行いっしょに出る（計算の行が下・大きい字）。押していない', s.rows.join('|') === '7を 5と 2に わける|6×5=30 と 6×2=12' && s.lv === 1 && s.line === 2 && s.asked === false && s.px >= 22, s);
  await shot(page, 'help-kuku2');
  const up = await page.evaluate(() => { const e = document.querySelector('.kg-help-prev'), l = document.querySelector('.kg-help-line'), c = getComputedStyle(e); return { op: Number(c.opacity), px: parseFloat(c.fontSize), of: parseFloat(getComputedStyle(l).fontSize) }; });
  check('いっしょに出た上の行は、まだ読んでいない：うすくしない（不透明度 0.9 以上）・下の行の9割ほどの大きさ', up.op >= 0.9 && up.px >= up.of * 0.85, up);
  const echoIs = () => page.evaluate(() => { const e = document.querySelector('.kg-help-echo'), r = e && e.getBoundingClientRect(), q = document.querySelector('.kg-problem-row').getBoundingClientRect(); return { t: e ? e.textContent : '', fixed: !!e && e.classList.contains('kg-echo-fixed'), dim: !!e && e.classList.contains('kg-dim'), op: e ? Number(getComputedStyle(e).opacity) : 0, under: !!e && r.top >= q.bottom - 1, px: e ? parseFloat(getComputedStyle(e).fontSize) : 0, key: HP.cur() && HP.cur().p.key, last: HP.last && HP.last.how, now: performance.now() }; });
  await typeKeys(page, ['4', '2'], 60);
  const ec0 = await echoIs();
  await sleep(250);
  await shot(page, 'help-echo');
  await typeKeys(page, ['6'], 250);
  const ec1 = await echoIs();
  await page.waitForFunction(() => !document.querySelector('.kg-help-echo'), null, { timeout: 4000, polling: 30 });
  const ec2 = await echoIs();
  check('直すと、次の式（38+24）の下に「6×7=42」が ✓ つきで残る。数え方は「自分で直した」。次の式より小さい字', ec0.t === '6×7=42' && ec0.fixed && ec0.under && ec0.key === '38+24' && ec0.last === 'self' && ec0.px >= 18, ec0);
  check('次の式を打ちはじめても消えない（うすくなるだけ）。1.5 秒くらいで消える', ec1.t === '6×7=42' && ec1.dim && ec1.op < 0.8 && ec2.now - ec0.now > 1250 && ec2.now - ec0.now < 1900, { ec1, ms: ec2.now - ec0.now });
  await typeKeys(page, ['2'], 100);
  check('一発で正解した式は残さない', (await echoIs()).t === '' && (await page.evaluate(() => HP.last.how)) === 'one');
  for (let i = 0; i < 4 && (await page.evaluate(() => HP.help.level)) < 3; i++) await typeKeys(page, ['9'], 900);
  const lv3 = await page.evaluate(() => HP.help.level);
  await typeKeys(page, ['3', '5'], 80);
  const ec3 = await echoIs();
  check('答えを写した式も残る（✓ は付かない）。数え方は「写した」', lv3 === 3 && ec3.t === '42−7=35' && !ec3.fixed && ec3.last === 'copy', { lv3, ec3 });
  // ボタンを押してから解いた
  await page.waitForFunction(() => HP.help.state().button, null, { timeout: 8000 });
  await sleep(300);
  await tap(page, HINT);
  await typeKeys(page, ['4', '2'], 80);
  s = await page.evaluate(() => [HP.last.how, HP.last.asked, HP.last.misses, HP.help.asked]);
  check('ヒントを押して解いた：「考え方を見て」。つぎの問題では、押していないにもどる', s.join() === 'seen,true,0,false', s);
  await ctx.close();
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=2&set=k67,add&n=2&usual=2000&still=1&fast=6'));
  await sleep(2100);                                          // 12 秒ぶん
  const st1 = await hs(page);
  await sleep(6000);
  const st2 = await hs(page);
  check('待機の間（still）：12 秒でボタンだけ（光っていない）。50 秒たっても、考え方は出ない', st1.level === 0 && st1.shown && !st1.warm && st2.level === 0 && st2.line === '' && st2.warm, { st1: [st1.level, st1.shown, st1.warm, st1.t], st2: [st2.level, st2.line, st2.warm, st2.t] });
  await page.evaluate(() => { HP.help.opts({ still: false }); });
  await page.waitForFunction(() => HP.help.level === 1, null, { timeout: 6000 });
  await typeKeys(page, ['4', '2'], 60);
  s = await page.evaluate(() => [HP.last.how, HP.last.help, HP.last.asked]);
  check('時間で考え方が出たあと、押さずに解いた：数え方は「一発」（help は 1・asked は false）', s.join() === 'one,1,false', s);
  await ctx.close();
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=5&set=mix2,mix1,imp2,dfrac&n=4&usual=9000'));
  await sleep(250);
  s = await page.evaluate(() => { const fw = Array.from(document.querySelectorAll('.kg-problem-row .kg-p-fw')).map((e) => e.textContent), n = document.querySelector('.kg-p-note'); return { fw, note: n && n.textContent }; });
  check('帯分数の式（2と1/4÷1と1/2）が、整数と上下の分数で出る。札は「仮分数で」', s.fw.join() === '2,1' && s.note === '仮分数で', s);
  await shot(page, 'mixed');
  await typeKeys(page, ['1', '2', '/', '1'], 90);
  await sleep(1700);
  s = await hs(page);
  check('1と1/2 のつもりで 1 → 2 →分の → 1 と打って止まる：まちがいに数えず、✕ と「わくを押すと消せる」', s.misses === 0 && s.x && /わくを押すと消せる/.test(s.line), s);
  await tap(page, '.kg-ans');
  await sleep(200);
  s = await hs(page);
  if (s.typed) await tap(page, '.kg-ans');
  await typeKeys(page, ['2', '/', '3'], 90);
  for (const ks of [['4', '/', '3'], ['1', '2', '/', '1', '7'], ['2', '/', '1']]) await typeKeys(page, ks, 90);
  check('仮分数の答え・小数と分数のまじりを、ミス 0 で打ち切れる', (await state(page)).scene === 'result' && (await state(page)).stats.miss === 0, (await state(page)).stats);
  await ctx.close();

  begin('KG.Help を使わないゲーム（いまのやり方）は、今までどおり');
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=2&set=sub&n=2&old=1&keep=0'));
  s = await page.evaluate(() => ({ row: !!document.querySelector('.kg-help'), foot: getComputedStyle(HP.view.el).paddingBottom }));
  await typeKeys(page, ['3', '6'], 60);
  const old = await page.evaluate(() => ({ typed: HP.cur().judge.count, red: !!document.querySelector('.kg-ans-wrong'), miss: HP.view.el.classList.contains('kg-miss') }));
  await tap(page, '.kg-ans');
  check('助けの行は無い・ミスで入力は空・枠ぜんぶが赤・わくを たたいても何も起きない', !s.row && s.foot === '0px' && old.typed === 0 && !old.red && old.miss && (await eventsOf(page, 'erase')).length === 0, { s, old });
  await sleep(6300);
  check('assist → reveal も、今までどおり', (await eventsOf(page, 'assist')).length === 1);
  await ctx.close();
}

// 4つの画面サイズ × 2本のゲームのパネル × 全部の見本の問題 × 段：式・考え方・ボタン・テンキーが重ならない
async function checkHelpFit(browser) {
  for (const vp of VIEWPORTS) {
    for (const panel of ['zuba', 'nobori']) {
      begin('助けの行が重ならない（' + vp.width + '×' + vp.height + '・' + (panel === 'zuba' ? 'ゲームAのパネル' : 'ゲームBのパネル') + '）');
      const { ctx, page } = await openHelp(browser, vp, 'grade=5&set=add&n=1&panel=' + panel + (panel === 'nobori' ? '&side=left' : ''));
      const r = await page.evaluate(async (fromLearn) => {
        const bad = [], small = [], H = HP.help, V = HP.view, near = 0.6;
        const rect = (e) => e.getBoundingClientRect();
        const hit = (a, b) => a.left < b.right - near && b.left < a.right - near && a.top < b.bottom - near && b.top < a.bottom - near;
        const panelR = rect(document.getElementById('panel')), padTop = Math.min(...Array.from(document.querySelectorAll('.kg-pad [data-kg-key]')).map((k) => rect(k).top));
        let n = 0, minFont = 99, minBtn = 999, minRow = 999, maxLines = 0, maxRows = 0;
        const list = Object.keys(HP.problems).map((k) => ['見本 ' + k, HP.problems[k]]);
        for (const g of fromLearn) {
          const st = KG.Learn.create(g), seen = {};
          for (let i = 0; i < 1100; i++) { const p = KG.Learn.next(st, { tier: ['easy', 'core', 'hard'][i % 3] }); try { KG.Learn.report(st, p, { ms: 3000, firstKeyMs: 2000, misses: 0, now: Date.now() + i * 5000 }); } catch (e) { window.REPERR = String(e); } const c = seen[p.skill] || 0; if (c < 3) { seen[p.skill] = c + 1; list.push([p.text, p]); } }
          // 受験の計算（帯分数・仮分数の答え・小数と分数のまじり・3手の逆算）は、名指しで（むずかしさ「受験」でしか あまり出ないため）
          if (g > 3 && KG.Learn.setLevel) { const s5 = KG.Learn.create(5); KG.Learn.setLevel(s5, 'exam'); KG.Learn.skillsFor(5).filter((s) => s.grade >= 5).forEach((s) => { for (const tier of ['core', 'hard', 'hard']) { try { const p = KG.Learn.next(s5, { skill: s.id, tier }); if (p && p.skill === s.id) list.push(['受験 ' + p.text, p]); } catch (e) { window.REPERR = String(e); } } }); }
        }
        function look(name, where) {
          n++;
          const row = rect(V.el.querySelector('.kg-problem-row')), help = rect(document.querySelector('.kg-help')), line = document.querySelector('.kg-help-line'), btn = document.querySelector('.kg-help-btn'), text = rect(document.querySelector('.kg-help-text'));
          const on = document.querySelector('.kg-help').classList.contains('kg-on'), b = rect(btn), q = [];
          if (row.bottom > help.top + near) q.push('式が下の行に重なる ' + (row.bottom - help.top).toFixed(1));
          if (row.top < panelR.top - near || row.left < panelR.left || row.right > panelR.right) q.push('式がパネルからはみ出す ' + [row.top - panelR.top, row.left - panelR.left, panelR.right - row.right].map((x) => x.toFixed(1)));
          if (help.bottom > panelR.bottom + near || help.bottom > padTop) q.push('行がパネル・テンキーに重なる');
          if (on) { minBtn = Math.min(minBtn, b.width, b.height); if (hit(b, row)) q.push('ボタンと式'); if (b.bottom > padTop + near) q.push('ボタンとテンキー'); if (b.right > panelR.right || b.left < panelR.left) q.push('ボタンがパネルの外'); }
          if (line) {
            const l = rect(line), fs = parseFloat(getComputedStyle(line).fontSize);
            const prev = Array.from(document.querySelectorAll('.kg-help-prev')).filter((e) => e.style.display !== 'none').map(rect);
            maxRows = Math.max(maxRows, prev.length + 1);
            prev.forEach((e) => { if (e.left < text.left - near || e.right > text.right + near || e.top < help.top - near || e.bottom > l.top + near) q.push('前の行が はみ出す・重なる'); if (on && hit(e, b)) q.push('前の行とボタン'); });
            if (prev.length && fs < 17) q.push('前の行を残したために、今の行が小さい ' + fs);
            Array.from(line.querySelectorAll('.kg-eq-t,.kg-eq-run')).forEach((e) => { const z = rect(e); if (z.left < text.left - near || z.right > text.right + near) q.push('字が行の外'); });
            if (l.left < text.left - near || l.right > text.right + near || l.top < help.top - near || l.bottom > help.bottom + near) q.push('文が行からはみ出す');
            if (on && hit(l, b)) q.push('文とボタン');
            minFont = Math.min(minFont, fs); maxLines = Math.max(maxLines, Math.round(l.height / (fs * 1.3)));
            if (fs < 16) small.push(name + '（' + where + ' ' + fs + 'px）' + line.textContent);
          }
          minRow = Math.min(minRow, parseFloat(getComputedStyle(V.el.querySelector('.kg-problem-row')).fontSize));
          if (q.length) bad.push(name + '［' + where + '］' + q.join('／'));
        }
        const noAnim = document.createElement('style'); noAnim.textContent = '.kg-help-line,.kg-problem-row{animation:none!important}'; document.head.appendChild(noAnim);
        for (const [name, p0] of list) {
          const p = Object.assign({}, p0), j = KG.Judge.create(p, { keep: true });
          V.show(p, { animate: false });
          H.stop(); H.start(p, j, { usual: 3000 }, 0);
          look(name, '0');
          let t = 0;
          const adv = (ms) => { for (let u = 0; u < ms; u += 500) { t += 500; H.tick(t); } };
          adv(4000);
          const fin = () => document.querySelectorAll('.kg-help-line,.kg-problem-row,.kg-p-part').forEach((e) => e.getAnimations && e.getAnimations().forEach((a) => a.finish()));
          const lv = [];
          for (let i = 0; i < 8 && H.level < 3; i++) { j.misses = 0; H.miss(t); adv(1000); fin(); const at = H.level + '.' + H.line; if (lv.indexOf(at) < 0) { lv.push(at); look(name, '段' + at); } }
          // 約分わすれ
          const k = p.answer.keys, s = k.indexOf('/');
          if (s > 0) {
            const d = Number(k.slice(0, s).join('')) * 2, m = Number(k.slice(s + 1).join('')) * 2, j2 = KG.Judge.create(p, { keep: true });
            H.stop(); V.show(p, { animate: false }); H.start(p, j2, { usual: 3000 }, t); adv(4000);
            let r = null, at = 1e6; for (const c of String(d).split('').concat('/', String(m).split(''))) { r = j2.press(c, at += 500); H.press(r, c, at); }
            fin();
            if (r.status === 'unreduced') { look(name, '約分の続き'); H.miss(at); adv(1000); fin(); look(name, '約分の考え方'); }
          }
        }
        // 直した式（echo）：前の式の札が、次の式の下に収まり、式・わく・ボタン・テンキーに重ならない（ヒントのボタンが出ている所で）
        const pool = list.slice(), eb = [], ef = { min: 99, name: '' };
        for (const g of [2, 5]) {
          const st = KG.Learn.create(g), seen = {};
          for (let i = 0; i < 700; i++) { const p = KG.Learn.next(st, { tier: ['easy', 'core', 'hard'][i % 3] }); try { KG.Learn.report(st, p, { ms: 2500, firstKeyMs: 1800, misses: 0, now: Date.now() + i * 5000 }); } catch (e) { window.REPERR = String(e); } const c = seen[p.skill] || 0; if (c < 2) { seen[p.skill] = c + 1; pool.push([p.text, p]); } }
          if (g > 3 && KG.Learn.setLevel) { KG.Learn.setLevel(st, 'exam'); KG.Learn.skillsFor(5).filter((s) => s.grade >= 5).forEach((s) => { const p = KG.Learn.next(st, { skill: s.id, tier: 'hard' }); if (p && p.skill === s.id) pool.push(['受験 ' + p.text, p]); }); }
        }
        H.opts({ soon: true });
        for (let i = 0; i + 1 < pool.length; i++) {
          if (pool[i][1].key === pool[i + 1][1].key) continue;            // 同じ式が続くときは、出さない決まり
          const nx = Object.assign({}, pool[i + 1][1]), name = pool[i][0] + ' → ' + pool[i + 1][0];
          V.show(nx, { animate: false }); H.stop(); H.echo(pool[i][1], { kind: i % 2 ? 'copied' : 'fixed' }); H.start(nx, KG.Judge.create(nx), { usual: 2000 }, 0);
          H.tick(500); H.tick(1000);
          const e = document.querySelector('.kg-help-echo');
          if (!e) { eb.push(name + '：出ていない'); continue; }
          e.getAnimations().forEach((a) => a.finish());
          const r = rect(e), q = rect(V.el.querySelector('.kg-problem-row')), t = rect(document.querySelector('.kg-help-text')), h = rect(document.querySelector('.kg-help')), b = rect(document.querySelector('.kg-help-btn')), a = rect(V.el.querySelector('.kg-ans')), fs = parseFloat(getComputedStyle(e).fontSize), eq = rect(e.querySelector('.kg-eq'));
          if (fs < ef.min) { ef.min = fs; ef.name = name; }
          if (!document.querySelector('.kg-help').classList.contains('kg-on')) eb.push(name + '：ボタンが出ていない（検査の前提）');
          if (hit(r, q) || hit(r, a)) eb.push(name + '：式・わくに重なる');
          if (hit(r, b)) eb.push(name + '：ボタンに重なる');
          if (r.left < t.left - near || r.right > t.right + near || r.top < h.top - near || r.bottom > h.bottom + near || r.bottom > padTop) eb.push(name + '：行からはみ出す ' + [r.left - t.left, t.right - r.right, r.top - h.top, h.bottom - r.bottom].map((x) => x.toFixed(1)));
          if (eq.left < r.left - near || eq.right > r.right + near || eq.top < r.top - 3 || eq.bottom > r.bottom + 3) eb.push(name + '：式が札からはみ出す');
        }
        H.opts({ soon: false });
        H.echo(null);
        H.stop();
        return { eb, ef, en: pool.length - 1, n, bad, small, minFont, minBtn: Math.round(minBtn * 10) / 10, minRow: Math.round(minRow * 10) / 10, maxLines, maxRows, list: list.length };
      }, vp.width === 1024 || vp.height === 700 ? [2, 5] : []);
      const big = await page.evaluate(() => {
        const H = HP.help, V = HP.view, bad = [], rect = (e) => e.getBoundingClientRect(), padTop = Math.min(...Array.from(document.querySelectorAll('.kg-pad [data-kg-key]')).map((k) => rect(k).top));
        const S = KG.Help.create({ view: HP.view, pad: HP.pad, grade: 2, stop: { text: 'とけい ストップ', times: 99 }, side: document.getElementById('app').getAttribute('data-side') });
        for (const [mode, opts, ms] of [['stop', { auto: false }, 9000], ['ask', { auto: false, toku: true }, 61000]]) {
          for (const k of ['ftall', 'long', 'add', 'sub3']) {
            const p = Object.assign({}, HP.problems[k]);
            V.show(p, { animate: false }); S.stop(); S.opts(opts); S.start(p, KG.Judge.create(p), { usual: 2000 }, 0);
            for (let t = 0; t <= ms; t += 500) S.tick(t);
            const row = rect(V.el.querySelector('.kg-problem-row')), b = V.el.querySelectorAll('.kg-help'), h = b[b.length - 1], pill = rect(h.querySelector('.kg-help-pill')), t = mode === 'ask' ? h.querySelector('span span') : h.querySelector('small'), r = rect(t);
            if (S.state().label !== (mode === 'ask' ? 'ask' : 'hint') || (mode === 'stop' && !S.state().stop)) bad.push(k + ' ' + mode + ' が出ていない');
            if (r.left < pill.left || r.right > pill.right || r.top < pill.top || r.bottom > pill.bottom) bad.push(k + ' ' + mode + ' の字が ボタンの外');
            if (pill.top < row.bottom - 0.6 && pill.left < row.right && pill.right > row.left) bad.push(k + ' ' + mode + ' のボタンが式に重なる ' + (row.bottom - pill.top).toFixed(1));
            if (pill.bottom > padTop) bad.push(k + ' ' + mode + ' のボタンがテンキーに重なる');
          }
        }
        S.destroy();
        return bad;
      });
      check('「時計 ストップ」「いっしょに やる？」の2段のボタンも、字が収まり、式・テンキーに重ならない', big.length === 0, big);
      check(r.list + ' 問 × 段（のべ ' + r.n + ' 場面）で、式・考え方・ボタン・テンキーが重ならず、はみ出さない', r.bad.length === 0, r.bad.slice(0, 8));
      check('直した式の札：' + r.en + ' 組（見本と、小2・小5の本物の出題）で、式・わく・ボタン・テンキーに重ならず、行からはみ出さない（いちばん小さい字 ' + r.ef.min + 'px）', r.eb.length === 0 && r.ef.min >= 14, { n: r.eb.length, eb: r.eb.slice(0, 6), ef: r.ef });
      check('ヒントボタンの当たり判定は 72px 以上（' + r.minBtn + 'px）。考え方の字は 15px 以上（いちばん小さくて ' + r.minFont + 'px）', r.minBtn >= 72 && r.minFont >= 15, r.small.slice(0, 6));
      note('いちばん小さい式の字 ' + r.minRow + 'px・残せた考え方の行 ' + r.maxRows + ' 行まで' + (r.small.length ? '、16px 未満の考え方 ' + r.small.length + ' 件：' + r.small.slice(0, 3).join(' ／ ') : ''));
      await ctx.close();
    }
  }
}

async function checkNaoshi(browser) {
  begin('なおし：結果の一覧 → 1問ずつ解き直す → 結果へ（1180×700・小5・本物のタッチ）');
  let { ctx, page } = await openHelp(browser, VIEWPORTS[2], 'grade=5&set=kuku,inv,add&n=3&usual=5000&panel=nobori');
  const N = '.kg-nao ';
  // 1問目：指すべり（すぐ直す）→ 入らない。2・3問目：まちがえる
  await sleep(100);
  await typeKeys(page, ['9'], 400); await typeKeys(page, ['5', '6'], 80);
  await typeKeys(page, ['8'], 1200); await typeKeys(page, ['5'], 80);
  await typeKeys(page, ['6', '8'], 60); await sleep(1100); await typeKeys(page, ['2'], 80);
  let r = await page.evaluate(() => ({ scene: __KG.state().scene, items: HP.nao().items.map((x) => [x.key, x.fixed, x.misses]), rows: Array.from(document.querySelectorAll('.kg-naoshi-row')).map((e) => e.textContent), head: document.querySelector('.kg-naoshi-head b').textContent, btn: document.querySelector('[data-kg-act="naoshi"]').textContent }));
  check('まちがえた問題だけが集まる（すぐ打ち直した指すべりは入らない）。重いものから、式が並ぶ。答えは かくれている（5・62 が無い）', r.scene === 'result' && r.items.length === 2 && r.rows[0] === '(−3)×5=10見る' && r.rows[1] === '38+24=見る' && r.head === '今日の直し' && r.btn === '直す', r);
  const look = () => page.evaluate(() => Array.from(document.querySelectorAll('.kg-naoshi-eq')).map((e) => e.textContent).join(' | '));
  await tap(page, '.kg-naoshi-row:nth-child(1)');
  const pk = [await look()];
  await sleep(120);
  await tap(page, '.kg-naoshi-row:nth-child(2)');
  pk.push(await look());
  await sleep(120);
  await tap(page, '.kg-naoshi-row:nth-child(2)');
  pk.push(await look());
  check('行を押すと、その1つだけ答えが見える。ほかの行を押すと入れかわり、もう一度押すと かくれる', pk.join(' / ') === '(5−3)×5=10 | 38+24= / (−3)×5=10 | 38+24=62 / (−3)×5=10 | 38+24=', pk);
  await page.evaluate(() => HP.nao().items.forEach((x) => { x.peek = 0; x.at = 0; }));      // この先は、時間がたってから直すつもりで（答えを見た順の並べかえは、下で別に確かめる）
  await tap(page, actSel('naoshi'));
  await page.waitForFunction(() => __KG.state().scene === 'naoshi' && __KG.state().problem, null, { timeout: 3000 });
  await sleep(300);
  r = await page.evaluate(() => { const c = document.querySelector('.kg-nao'), k = Array.from(c.querySelectorAll('[data-kg-key]')).map((e) => e.getBoundingClientRect()); return { cards: Array.from(c.querySelectorAll('.kg-nao-card')).map((e) => e.textContent), now: c.querySelectorAll('.kg-now').length, minKey: Math.min(...k.map((x) => Math.min(x.width, x.height))), out: k.some((x) => x.bottom > innerHeight + 0.5 || x.right > innerWidth + 0.5), key: __KG.state().problem.key }; });
  check('答えはかくれている（札にも式にも 5・62 が無い）。テンキーは 72px 以上で画面の中', r.cards.join('|') === '(−3)×5=10|38+24=' && r.now === 1 && r.minKey >= 72 && !r.out && r.key === '(□−3)×5=10', r);
  await sleep(8000);
  let h = await page.evaluate(() => __KG.state().problem.help);
  check('時間がたっても、助けは自動で出ない（ヒントボタンはある）', h === 0 && (await page.evaluate(() => !!document.querySelector('.kg-nao .kg-help.kg-on'))));
  const day0 = await page.evaluate(() => JSON.stringify(HP.learn.days));
  await typeKeys(page, ['5'], 60, N);
  await page.waitForFunction(() => document.querySelectorAll('.kg-nao-card.kg-done').length === 1, null, { timeout: 1500 });
  r = await page.evaluate(() => ({ sfx: HP.sfx.slice(), word: document.querySelector('.kg-nao-word').textContent, card: document.querySelector('.kg-nao-card').textContent }));
  check('解けると、金の印と「直った！」、札に答えが入る。音は ok(1) が呼ばれる', r.sfx.join() === 'ok1' && r.word === '直った！' && r.card === '(5−3)×5=10', r);
  await shot(page, 'naoshi-gold');
  await page.waitForFunction(() => (__KG.state().problem || {}).key === '38+24', null, { timeout: 3000 });
  // 2問目：3回まちがえて答えを写す → もう1回
  await sleep(200);
  for (let i = 0; i < 3; i++) { await typeKeys(page, ['9'], 1200, N); }
  h = await page.evaluate(() => __KG.state().problem);
  await typeKeys(page, ['6', '2'], 80, N);
  await sleep(200);
  const w1 = await page.evaluate(() => [document.querySelectorAll('.kg-nao-card.kg-done').length, document.querySelector('.kg-nao-word').textContent]);
  check('答えを見て写したときは、金の印は付かない（「あとでもう1回」）', h.help === 3 && h.revealed && w1[0] === 1 && w1[1] === 'あとでもう1回', { h: h.help, w1 });
  await page.waitForFunction(() => { const p = __KG.state().problem; return p && p.key === '38+24' && p.help === 0; }, null, { timeout: 3000 });
  const again = await page.evaluate(() => document.querySelector('.kg-nao-word').textContent);
  await sleep(150);
  await typeKeys(page, ['6', '2'], 80, N);
  await sleep(1400);
  const endWord = await page.evaluate(() => document.querySelector('.kg-nao-word') && document.querySelector('.kg-nao-word').textContent);
  await page.waitForFunction(() => !!document.querySelector('.kg-nao-emblem'), null, { timeout: 1500 }).catch(() => {});
  await sleep(500);
  const grand = await page.evaluate(() => { const e = document.querySelector('.kg-nao-emblem'), s = document.querySelector('.kg-nao-stage').getBoundingClientRect(), w = document.querySelector('.kg-nao-word').firstChild, r = e && e.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(w); const t = g.getBoundingClientRect(); return e && { big: !!e.querySelector('.kg-nao-big'), in: r.left >= s.left && r.right <= s.right && r.top >= 0, word: r.bottom <= t.top + 6, size: Math.round(r.width) }; });
  check('全部直したら、大きな金の星の絵（小5）。画面の中に収まり、ことばに重ならない', !!grand && grand.big && grand.in && grand.word && grand.size > 200, grand);
  await shot(page, 'naoshi-all');
  await page.waitForFunction(() => HP.done, null, { timeout: 4000 });
  r = await page.evaluate(() => ({ done: HP.done, st: __KG.state(), gone: !document.querySelector('.kg-nao'), fixed: HP.nao().items.map((x) => x.fixed), rows: document.querySelectorAll('.kg-naoshi-row.kg-fixed').length, btn: !!document.querySelector('[data-kg-act="naoshi"]'), sfx: HP.sfx.slice(-2) }));
  check('さいごに もう1回だけ、答えを見ずに解き直せる（「今度は答えを見ないで」）。全部直して「全部直した！」、結果にもどる',
    again === '今度は答えを見ないで' && endWord === '全部 直した！' && r.done.asked === 2 && r.done.solved === 2 && r.done.all && !r.done.quit && r.gone && r.st.scene === 'result' && r.sfx.join() === 'done,stamp', { again, endWord, r });
  check('一覧の印が「直した」に変わり、「直す」ボタンは消える', r.rows === 2 && !r.btn && r.fixed.every(Boolean), r);
  r = await page.evaluate(() => ({ head: document.querySelector('.kg-naoshi-head b').textContent, rows: Array.from(document.querySelectorAll('.kg-naoshi-row')).map((e) => e.textContent), rest: !!document.querySelector('.kg-naoshi-rest') }));
  check('直したあとの一覧は、見出しが「全部 直した！」、答えと印が並ぶ', r.head === '全部 直した！' && r.rows.join(' ') === '(5−3)×5=10直した 38+24=62直した' && !r.rest, r);
  const c = (await eventsOf(page, 'correct')).filter((e) => e.naoshi);
  check('記録：correct イベント（naoshi: true）が3つ。写した1回は solved: false', c.length === 3 && c.map((e) => e.solved).join() === 'true,false,true', c);
  void day0;
  await ctx.close();

  begin('なおし：本物の出題・途中でやめる・一時停止・小2・左きき・4つの画面サイズ');
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[0], 'grade=2&set=learn&n=3&side=left&panel=nobori'));
  const before = await page.evaluate(() => KG.Learn.summary(HP.learn, Date.now()).totals.n);
  for (let i = 0; i < 3; i++) {
    const ks = (await state(page)).problem.keys, w = '123456789'.split('').find((x) => ks.indexOf(x) < 0);
    await sleep(150); await typeKeys(page, [w], 1100); await typeKeys(page, ks, 90); await sleep(150);
  }
  r = await page.evaluate(() => ({ n: KG.Learn.summary(HP.learn, Date.now()).totals.n, items: HP.nao().items.length }));
  check('本物の出題（KG.Learn）でも集まる', r.n === before + 3 && r.items >= 2, r);
  await tap(page, actSel('naoshi'));
  await page.waitForFunction(() => __KG.state().scene === 'naoshi' && __KG.state().problem, null, { timeout: 3000 });
  await sleep(200);
  let ks = (await state(page)).problem.keys;
  await page.evaluate(() => KG.Platform.pause('x'));
  await typeKeys(page, [ks[0]], 60, N);
  const pz = await state(page);
  await page.evaluate(() => KG.Platform.resume('x'));
  await sleep(100);
  check('一時停止の間は打てない（accepting: false）。再開すれば そのまま続けられる', pz.typed === 0 && pz.accepting === false && (await state(page)).accepting === true, pz.accepting);
  await typeKeys(page, ks, 90, N);
  await sleep(1300);
  r = await page.evaluate(() => ({ n: KG.Learn.summary(HP.learn, Date.now()).totals.n, nd: HP.learn.srs.filter((x) => x.nd === 1).length }));
  check('なおしは、問題数・正答率には数えない（答えを見たばかりなので）。「直せた」の印だけが復習に付く', r.n === before + 3 && r.nd === 1, [r, before]);
  ks = (await state(page)).problem.keys;
  if (ks.length > 1) await typeKeys(page, ks.slice(0, 1), 90, N);
  await sleep(350);
  await tap(page, actSel('naoshi-quit'));
  await sleep(200);
  r = await page.evaluate(() => ({ done: HP.done, st: __KG.state().scene, gone: !document.querySelector('.kg-nao'), n: KG.Learn.summary(HP.learn, Date.now()).totals.n, active: KG.Naoshi.state() }));
  check('途中で「おわる」：打ちかけは記録せず、解けたぶんだけ残して結果にもどる（quit: true・solved: 1）', r.gone && r.done.quit && r.done.solved === 1 && !r.done.all && r.st === 'result' && r.n === before + 3 && r.active === null, r);
  await sleep(500);
  await tap(page, actSel('naoshi'));
  await page.waitForFunction(() => __KG.state().scene === 'naoshi' && __KG.state().problem, null, { timeout: 3000 });
  r = await page.evaluate(() => { const k = document.querySelector('.kg-nao [data-kg-key="5"]').getBoundingClientRect(); return { n: document.querySelectorAll('.kg-nao-card').length, left: k.right < innerWidth / 2, font: parseFloat(getComputedStyle(document.querySelector('.kg-nao .kg-problem-row')).fontSize) }; });
  check('もう一度開くと、まだのものだけ。左ききは、テンキーが左', r.left && r.n >= 1, r);
  // 出しきれなかった分があるとき（max をこえる）は「ぜんぶ なおした！」と言わない。ヒントのボタンは はじめから出ている
  await page.evaluate(() => { const P = HP.problems; window._rest = null; KG.Naoshi.open({ host: document.getElementById('app'), learn: HP.learn, items: [P.kuku, P.add, P.sub], grade: 2, max: 1, onDone: (x) => { window._rest = { rest: x.rest, all: x.all, solved: x.solved }; } }); });
  await page.waitForFunction(() => __KG.state().scene === 'naoshi' && __KG.state().problem, null, { timeout: 3000 });
  await page.waitForFunction(() => { const b = document.querySelector('.kg-nao .kg-help-btn'); return getComputedStyle(b).visibility === 'visible' && Number(getComputedStyle(b).opacity) > 0.5; }, null, { timeout: 1800 }).then(() => check('なおしでは、ヒントのボタンが 1.8 秒以内に出る', true), () => check('なおしでは、ヒントのボタンが 1.8 秒以内に出る', false));
  await typeKeys(page, (await state(page)).problem.keys, 90, N);
  await sleep(1150);
  const said = await page.evaluate(() => document.querySelector('.kg-nao-word').textContent);
  await page.waitForFunction(() => window._rest, null, { timeout: 4000 });
  r = await page.evaluate(() => window._rest);
  check('のこりがあるときは、「ぜんぶ なおした！」の下に、行き先を書く（rest つき）', r.rest === 2 && r.all && r.solved === 1 && said === 'ぜんぶ なおした！のこり2もんは、つぎの 回に 出てくるよ', { r, said });
  await ctx.close();

  begin('なおし：1回に1組だけ・残りの行き先・答えを見たばかりの式は後ろ（小2・7問まちがえた回）');
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=2&set=kuku,add,sub,twin,carry,kuku1,div&n=7&max=3'));
  for (let i = 0; i < 7; i++) {
    const k7 = (await state(page)).problem.keys, w7 = '987654321'.split('').find((x) => k7.indexOf(x) < 0);
    await sleep(60); await typeKeys(page, [w7], 900); await typeKeys(page, k7, 80); await sleep(80);
  }
  const panel = () => page.evaluate(() => ({ head: document.querySelector('.kg-naoshi-head b').textContent, rows: Array.from(document.querySelectorAll('.kg-naoshi-eq')).map((e) => e.textContent), rest: (document.querySelector('.kg-naoshi-rest') || {}).textContent || '', btn: !!document.querySelector('[data-kg-act="naoshi"]'), left: HP.nao().left().length, more: HP.nao().rest(), look: document.querySelectorAll('.kg-naoshi-look').length }));
  r = await panel();
  check('3問だけ並び、「のこり4もんは、つぎの 回に 出てくるよ」。どの行にも「見る」', r.rows.length === 3 && r.rest === 'のこり4もんは、つぎの 回に 出てくるよ' && r.btn && r.left === 7 && r.look === 3, r);
  await shot(page, 'naoshi-list');
  const first3 = r.rows.join();
  await tap(page, '.kg-naoshi-row:nth-child(1)');             // いちばん重い式の答えを見てから「なおす」
  const peeked = (await panel()).rows[0];
  await sleep(150);
  await tap(page, actSel('naoshi'));
  await page.waitForFunction(() => __KG.state().scene === 'naoshi' && __KG.state().problem, null, { timeout: 3000 });
  const orderSeen = [(await state(page)).problem.key];
  await sleep(200);
  await typeKeys(page, (await state(page)).problem.keys, 90, N);
  await sleep(1300);
  await tap(page, actSel('naoshi-quit'));
  await sleep(500);
  r = await panel();
  check('とちゅうで「おわる」：今回の1組の のこり2問だけが、また直せる（ほかの4問は出てこない）', r.rows.length === 3 && r.btn && r.left === 2 && r.more === 4 && r.rest === 'のこり4もんは、つぎの 回に 出てくるよ' && r.rows.map((x) => x.replace(/=\d+$/, '=')).sort().join() === first3.split(',').sort().join(), r);
  await tap(page, actSel('naoshi'));
  for (let i = 0; i < 2; i++) { await page.waitForFunction((n) => { const p = __KG.state(); return p.scene === 'naoshi' && p.problem && p.accepting && document.querySelectorAll('.kg-nao-card.kg-done').length === n; }, i, { timeout: 4000 }); orderSeen.push((await state(page)).problem.key); await sleep(150); await typeKeys(page, (await state(page)).problem.keys, 90, N); }
  check('答えを見たばかりの式は、いちばん後ろに回る（見た数字を写すだけにしない）', orderSeen[2] === peeked.split('=')[0] || orderSeen[0] !== peeked.split('=')[0], { orderSeen, peeked });
  await page.waitForFunction(() => !!document.querySelector('.kg-nao-hana'), null, { timeout: 3000 });
  await sleep(1000);
  await shot(page, 'naoshi-hanamaru');
  const hana = await page.evaluate(() => ({ word: document.querySelector('.kg-nao-word').textContent, drawn: Array.from(document.querySelectorAll('.kg-nao-draw')).every((p) => Math.abs(parseFloat(getComputedStyle(p).strokeDashoffset)) < 1) }));
  await page.evaluate(() => { HP.done = null; });
  const cs = await centerOf(page, '.kg-nao-stage');
  await page.touchscreen.tap(cs.x, cs.y);
  await sleep(100);
  r = await panel();
  const done = await page.evaluate(() => HP.done);
  check('小2は花まる（描き終わる）と「ぜんぶ なおした！」。押せば とばせる', hana.drawn && hana.word === 'ぜんぶ なおした！のこり4もんは、つぎの 回に 出てくるよ' && !!done && done.all && done.rest === 4, { hana, done });
  check('終わったら、もう次の3つは出てこない：「ぜんぶ なおした！」・ボタン無し・left() は空・のこりの行き先だけ', r.head === 'ぜんぶ なおした！' && !r.btn && r.left === 0 && r.more === 4 && r.rows.length === 3 && r.rest === 'のこり4もんは、つぎの 回に 出てくるよ', r);
  const legacy = await page.evaluate(() => { const P = HP.problems, mk = (o) => KG.Naoshi.list([P.kuku, P.add, P.sub, P.twin, P.carry, P.div], o); return { old: mk({ hide: false, max: 2, rest: false }).textContent, kid: mk({ grade: 2 }).querySelectorAll('.kg-naoshi-row').length, big: mk({ grade: 5 }).querySelectorAll('.kg-naoshi-row').length }; });
  check('hide: false・rest: false なら、今までの見た目（答えつき）。max を省くと 小2は3・小5は5', !/見る|のこり/.test(legacy.old) && /=\d/.test(legacy.old) && legacy.kid === 3 && legacy.big === 5, legacy);
  await ctx.close();
  begin('なおし（第9版）：小2は自分で直した式をのせない・赤い字をならべない・ゲームの場面の上で直す（1180×820・本物のタッチ）');
  ({ ctx, page } = await openHelp(browser, VIEWPORTS[1], 'grade=2&set=kuku,add,sub,twin,carry&n=5&skip=1&scene=1&usual=2000'));
  await sleep(150);
  await typeKeys(page, ['9'], 1200); await typeKeys(page, ['5', '6'], 80);                       // 自分で直した
  await sleep(100);
  for (let i = 0; i < 4; i++) await typeKeys(page, ['9'], 1300);                                 // 写した（38+24）
  await typeKeys(page, ['6', '2'], 80);
  await sleep(100);
  await typeKeys(page, ['9'], 1200); await typeKeys(page, ['3', '5'], 80);                       // 自分で直した
  await sleep(100);
  await typeKeys(page, ['4', '4'], 80); await sleep(80); await typeKeys(page, ['1', '5'], 80);   // 一発・一発
  await sleep(200);
  r = await page.evaluate(() => { const N = HP.nao(), L = (o) => { const e = KG.Naoshi.list(N.items, Object.assign({ grade: 2 }, o)); return e ? Array.from(e.querySelectorAll('.kg-naoshi-eq')).map((x) => x.textContent) : []; }; return { scene: __KG.state().scene, rows: Array.from(document.querySelectorAll('.kg-naoshi-eq')).map((x) => x.textContent), count: N.count(), left: N.left().length, five: N.left(5).map((x) => x.key), l5: L({ max: 5 }).length, l0: L().length }; });
  check('小2の一覧は、写した式だけ（自分で直した 7×8・42−7 は のらない）。5問に足りないときだけ、直した式を足す', r.scene === 'result' && r.rows.join() === '38+24=' && r.count === 1 && r.left === 1 && r.five.length === 3 && r.l5 === 3 && r.l0 === 1, r);
  await page.evaluate(() => { const g = document.createElement('div'); g.id = 'gate'; g.style.cssText = 'position:absolute;left:0;top:0;width:60%;height:100%;background:#a33'; document.getElementById('app').appendChild(g); KG.Naoshi.open({ host: document.getElementById('app'), scene: true, learn: HP.learn, items: HP.nao().left(), max: 5, grade: 2, endMs: 700, onAsk: (x) => HP.asks.push([x.i, x.n, x.again]), onSolve: (x) => { HP.solves.push([x.i, x.n, x.last, performance.now()]); }, onDone: (x) => { HP.done = x; HP.doneAt = performance.now(); } }); });
  await page.waitForFunction(() => __KG.state().scene === 'naoshi' && __KG.state().problem, null, { timeout: 3000 });
  await sleep(250);
  r = await page.evaluate(() => { const c = document.querySelector('.kg-nao'), s = c.querySelector('.kg-nao-side').getBoundingClientRect(), at = (x, y) => { const e = document.elementFromPoint(x, y); return e && (e.id || e.className); }; return { hit: at(200, 300), quit: !!c.querySelector('[data-kg-act="naoshi-quit"]'), bg: getComputedStyle(c).backgroundImage + getComputedStyle(c).backgroundColor, side: getComputedStyle(c.querySelector('.kg-nao-side')).backgroundImage, cards: c.querySelectorAll('.kg-nao-card,.kg-nao-title,.kg-nao-word').length, left: Math.round(s.left), n: HP.asks.slice(-1)[0] }; });
  check('場面の上で（scene）：左は まるごとゲームのもの（塗らない・札もことばも無い・指が すり抜ける）。右は不透明な地の色の式とテンキー。「おわる」はある。足りない分は直した式で3問', r.hit === 'gate' && r.quit && /none/.test(r.bg) && /gradient/.test(r.side) && r.cards === 0 && r.left > 600 && r.n[1] === 3, r);
  await shot(page, 'naoshi-scene');
  for (let i = 0; i < 3; i++) {
    await page.waitForFunction((n) => { const p = __KG.state(); return p.scene === 'naoshi' && p.problem && p.accepting && HP.asks.length === n + 1; }, i, { timeout: 4000 });
    await sleep(60);
    if (i === 1) { await typeKeys(page, ['0'], 500, N); }
    await typeKeys(page, (await state(page)).problem.keys, 80, N);
    if (i === 1) { await sleep(520); r = await page.evaluate(() => (document.querySelector('.kg-nao .kg-help-echo') || {}).textContent || ''); }
  }
  const sceneEcho = r;
  await page.waitForFunction(() => HP.done, null, { timeout: 4000 });
  r = await page.evaluate(() => ({ solves: HP.solves.map((x) => x.slice(0, 3)), wait: Math.round(HP.doneAt - HP.solves[2][3]), all: HP.done.all, solved: HP.done.solved, big: !!document.querySelector('.kg-nao-emblem') }));
  check('1問ごとの合図（onSolve の i / n / last）が、さいごの1字と同時に来る。全部直した絵は出さず、endMs のあとに onDone。まちがえて直した式は、次の式の下に残る', JSON.stringify(r.solves) === '[[1,3,false],[2,3,false],[3,3,true]]' && r.all && r.solved === 3 && !r.big && r.wait > 1000 && r.wait < 1700 && /=/.test(sceneEcho), { r, sceneEcho });
  const red = await page.evaluate(() => { const box = document.createElement('div'); box.style.cssText = '--kg-eq-ans-ink:#e8362a;color:#1b2050'; document.body.appendChild(box); const get = (g) => { const e = KG.Naoshi.list([{ problem: HP.problems.kuku, key: 'k', fixed: true, set: true, misses: 1, help: 0, weight: 1 }], { grade: g }); box.appendChild(e); return getComputedStyle(e.querySelector('.kg-eq-ans')).color === getComputedStyle(e).color; }; const o = [get(2), get(5)]; box.remove(); return o; });
  check('直した式の答えの色：小2は式と同じ色（ゲームが赤を指定していても、赤い数字をならべない）。小5は今のまま', red[0] === true && red[1] === false, red);
  await page.evaluate(() => { HP.done = null; KG.Naoshi.open({ host: document.getElementById('app'), learn: HP.learn, items: [HP.problems.kuku], grade: 2, grand: false, onDone: (x) => { HP.done = x; } }); });
  await page.waitForFunction(() => __KG.state().scene === 'naoshi' && __KG.state().problem, null, { timeout: 3000 });
  await typeKeys(page, ['5', '6'], 80, N);
  await sleep(1500);
  const noBig = await page.evaluate(() => [!!document.querySelector('.kg-nao-emblem'), (document.querySelector('.kg-nao-word') || {}).textContent]);
  await page.waitForFunction(() => HP.done, null, { timeout: 3000 });
  check('grand: false：大きな絵（花まる）を出さず、ことばだけ', noBig[0] === false && noBig[1] === 'ぜんぶ なおした！', noBig);
  await ctx.close();
  for (const vp of VIEWPORTS) {
    ({ ctx, page } = await openHelp(browser, vp, 'grade=5&set=add&n=1'));
    r = await page.evaluate(async () => {
      const P = HP.problems, out = [];
      for (const set of [['long', 'fadd', 'ftall'], ['long', 'fadd', 'inv', 'fdec', 'lwhy'], ['kuku']]) {
        const c = KG.Naoshi.open({ host: document.getElementById('app'), learn: HP.learn, items: set.map((k) => P[k]), grade: 5, max: 5 });
        await new Promise((ok) => setTimeout(ok, 420));
        const box = (e) => e.getBoundingClientRect(), st = box(c.stage), cards = Array.from(c.el.querySelectorAll('.kg-nao-card')), q = box(c.el.querySelector('.kg-nao-quit')), row = box(c.el.querySelector('.kg-problem-row')), pn = box(c.el.querySelector('.kg-nao-panel'));
        const list = KG.Naoshi.list(set.map((k) => P[k]), { max: 3, grade: 5 });
        if (cards.some((e) => box(e).right > st.right || box(e).left < st.left || box(e).bottom > q.top - 4)) out.push(set.length + '枚：札がはみ出す・ボタンに重なる');
        if (cards.some((e) => { const a = box(e.querySelector('.kg-eq')), b = box(e.querySelector('.kg-nao-star')); return a.right > b.left + 1 || a.top < box(e).top || a.bottom > box(e).bottom; })) out.push(set.length + '枚：式が札からはみ出す');
        if (row.left < pn.left || row.right > pn.right || row.top < pn.top) out.push('式がパネルからはみ出す');
        if (Array.from(c.el.querySelectorAll('[data-kg-key]')).some((e) => { const b = box(e); return b.width < 71.9 || b.height < 71.9 || b.bottom > innerHeight + 0.5 || b.top < pn.bottom - 0.5; })) out.push('テンキー');
        if (list.querySelectorAll('.kg-naoshi-row').length !== Math.min(3, set.length)) out.push('一覧の数');
        c.close();
      }
      return out;
    });
    check('なおしの画面が崩れない（' + vp.width + '×' + vp.height + '。1・3・5 問、長い式・背の高い分数）', r.length === 0, r);
    await ctx.close();
  }
}

// ------------------------------------------------------------------ 実行

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await startServer();
  const nodeOnly = !!process.env.ONLY && process.env.ONLY.split(',').every((k) => k === 'logic' || k === 'judge');           // ブラウザのいらない検査だけ（数秒で終わる）
  const browser = nodeOnly ? { close: async () => {} } : await chromium.launch();
  let crashed = null;
  try {
    if (process.env.ONLY) {
      // 開発用：ONLY=review,matrix,skills のように、あとから足した検査だけを走らせる
      const only = process.env.ONLY.split(',');
      if (only.indexOf('judge') >= 0) { checkJudge(); checkJudgeReview(); checkJudgeForm(); checkJudgeV4(); checkJudgeVerify(); checkLearnKeys(); }
      if (only.indexOf('logic') >= 0) { checkJudgeFinal(); checkJudgeMixed(); checkHelpLogic(); checkBlindJudge(); checkNaoshiLogic(); }
      if (only.indexOf('help') >= 0) { checkJudgeFinal(); checkJudgeMixed(); checkHelpLogic(); await checkHelp(browser); }
      if (only.indexOf('helpfit') >= 0) await checkHelpFit(browser);
      if (only.indexOf('naoshi') >= 0) await checkNaoshi(browser);
      if (only.indexOf('blind') >= 0) await checkBlind(browser);
      if (only.indexOf('snap') >= 0) await checkSnap(browser);
      if (only.indexOf('layout') >= 0) for (const vp of VIEWPORTS) await checkLayout(browser, vp);
      if (only.indexOf('input') >= 0) { await checkInput(browser, VIEWPORTS[0]); await checkInput(browser, VIEWPORTS[3]); await checkTapUp(browser); await checkZoomScroll(browser); }
      if (only.indexOf('misc') >= 0) { await checkPortrait(browser); await checkPlatformMisc(browser); await checkMouse(browser); await checkLearnView(browser); }
      if (only.indexOf('form') >= 0) await checkForm(browser);
      if (only.indexOf('assist') >= 0) await checkAssist(browser);
      if (only.indexOf('review') >= 0) await checkReview(browser);
      if (only.indexOf('matrix') >= 0) await checkTokenMatrix(browser);
      if (only.indexOf('skills') >= 0) await checkAllSkills(browser);
      begin('ページのエラー');
      check('検査中に JavaScript のエラーが出ていない', errors.length === 0, errors.slice(0, 10));
      throw { only: true };
    }
    checkJudge();
    checkJudgeReview();
    checkJudgeForm();
    checkJudgeV4();
    checkJudgeVerify();
    checkLearnKeys();
    checkJudgeFinal();
    checkJudgeMixed();
    checkHelpLogic();
    checkNaoshiLogic();
    for (const vp of VIEWPORTS) await checkLayout(browser, vp);
    await checkInput(browser, VIEWPORTS[0]);
    await checkInput(browser, VIEWPORTS[3]);
    await checkTapUp(browser);
    await checkZoomScroll(browser);
    await checkPortrait(browser);
    await checkPlatformMisc(browser);
    await checkMouse(browser);
    await checkLearnView(browser);
    await checkReview(browser);
    await checkForm(browser);
    await checkAssist(browser);
    await checkHelp(browser);
    await checkHelpFit(browser);
    await checkNaoshi(browser);
    await checkBlind(browser);
    await checkSnap(browser);
    await checkTokenMatrix(browser);
    await checkAllSkills(browser);
    begin('ページのエラー');
    check('検査中に JavaScript のエラーが出ていない', errors.length === 0, errors.slice(0, 10));
  } catch (e) {
    if (!(e && e.only)) crashed = e;
  } finally {
    await browser.close();
    if (server) server.close();
  }
  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed（全 ' + results.length + ' 件）');
  console.log('スクリーンショット: ' + SHOTS);
  if (failed.length) {
    console.log('\n失敗した検査:');
    failed.forEach((f) => console.log('  [' + f.section + '] ' + f.name + (f.detail !== undefined ? '  → ' + JSON.stringify(f.detail) : '')));
  }
  if (crashed) console.log('\n検査の途中で止まった: ' + (crashed.stack || crashed));
  process.exit(failed.length || crashed ? 1 : 0);
})();
