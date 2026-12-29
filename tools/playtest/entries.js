#!/usr/bin/env node
'use strict';
/*
 * ホームのボタン（ほしのぼりへ直接入る入口）の検査：名前と、始まった中身が合っているか。
 * 「本番10問」を押したのに小数の九九が始まった（その日にたくさん遊んだ保存だけ）ことがあったので、入口ぜんぶ × 保存4種類で見る。
 *
 *   tools/playtest/slot.sh shared node tools/playtest/entries.js --kid yuki        小5の入口（特訓の全部の組・本番・タイムアタック・ふつうの回）
 *   tools/playtest/slot.sh shared node tools/playtest/entries.js --kid aoi         小2の入口（とっくん・九九の2〜9のだん・ふつうの回）
 *     --root <フォルダ>          ほかの版を検査する（既定は このリポジトリ）
 *     --file <localStorage.json>  保存をもう1つ足す（ボットの --profile-dir にできる形。何個でも）
 *     --only honban,toku:pi       入口をしぼる
 *     --save fresh,busy,weeks,old 保存をしぼる
 *
 * 保存：fresh まっさら／busy その日に5回遊んだ（タイムアタックの さそいが出る）／weeks 2週間遊んだ／old 第8版の保存（前の版の形・とっくんを選んだまま）
 * 見る所：始まった画面（待機・よーい・種目の一覧）・選ばれている組・式の列に出る問題を さいごまで（特訓15問・本番10問）答えて、計算の種類（KG.Learn.TOKU）と形（逆算は□、
 *         「7のだん」は 7×）。特訓の名前（吹き出し）が、ホームの札の名前と同じ組か。
 * 答えは中から入れる（NB.Game.onKey）：手ざわりではなく、出るものだけを見る検査。NG があれば終了コード 1。
 */
const path = require('path');
const fs = require('fs');

function args(argv) {
  const a = { file: [] };
  for (let i = 0; i < argv.length; i++) { if (!argv[i].startsWith('--')) continue; const k = argv[i].slice(2), v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : '1'; if (k === 'file') a.file.push(v); else a[k] = v; }
  return a;
}

// ---- 保存を作る（{ key: value }。localStorage に そのまま入れる形）
function saves(root, kid, files) {
  const seed = (days, o) => require(path.join(root, 'tools/seed-profile.js')).build(Object.assign({ kid, days, end: Date.now() - 20 * 3600000, seed: 7, quiet: true }, o)).storage;
  const edit = (kv, fn) => { const k = 'kg1:p:' + kid, raw = JSON.parse(kv[k]), p = raw.data && raw.data.games ? raw.data : raw; p.games.nobori.chara = kid === 'aoi' ? 'usagi' : 'rocket'; fn(p); const out = Object.assign({}, kv); out[k] = JSON.stringify(raw); delete out[k + ':bak']; return out; };
  const out = { fresh: {}, weeks: edit(seed(14), () => {}) };
  const now = Date.now(), g5 = kid === 'yuki';
  out.busy = edit(seed(3), (p) => {
    const g = p.games.nobori, D = new Date(now - 3 * 3600000), day = D.getFullYear() + '-' + ('0' + (D.getMonth() + 1)).slice(-2) + '-' + ('0' + D.getDate()).slice(-2);
    const run = (i) => ({ alt: 900 + i * 40, series: [0, 300, 900 + i * 40], t: now - (6 - i) * 600000 });
    g.today = { date: day, runs: [0, 1, 2, 3, 4].map(run), medals: ['gold'] }; g.lastRun = g.today.runs[4]; g.flights = Math.max(8, g.flights || 0); g.plays = Math.max(8, g.plays || 0);
    g.play = 'fly';
  });
  out.old = edit(seed(10), (p) => { const g = p.games.nobori; g.v = 4; g.toku = { id: g5 ? 'inv' : 'kuku', d: '2020-01-01' }; g.play = 'jiku'; g.jikuN = 3; g.jikuBest = 420; delete g.lastWay; });
  files.forEach((f, i) => { const kv = JSON.parse(fs.readFileSync(f, 'utf8')); out['file' + (i + 1)] = kv.storage || kv; });
  return out;
}

async function main() {
  const o = args(process.argv.slice(2)), root = path.resolve(o.root || path.join(__dirname, '../..')), kid = o.kid === 'aoi' ? 'aoi' : 'yuki', g5 = kid === 'yuki';
  const L = require(path.join(root, 'shared/learn.js'));
  const list = saves(root, kid, o.file), only = o.only ? o.only.split(',') : null, want = o.save ? o.save.split(',') : null;
  const TOKU = g5 ? L.TOKU.g5 : L.TOKU.g2;
  const entries = [''].concat(Object.keys(TOKU).map((k) => 'toku:' + k), g5 ? ['honban', 'ta'] : ['ta'].concat([2, 3, 4, 5, 6, 7, 8, 9].map((d) => 'toku:kuku' + d))).filter((e) => !only || only.indexOf(e || 'fly') >= 0);
  const srv = await require(path.join(__dirname, '../serve.js')).start({ port: 0, root });
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const bad = [], t0 = Date.now(); let n = 0;
  for (const name of Object.keys(list)) {
    if (want && want.indexOf(name) < 0) continue;
    for (const e of entries) {
      if (!e && name === 'fresh') continue;                 // まっさらの ふつうの回は「だれと とぶ？」から
      const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
      const kv = Object.assign({}, list[name], { 'kg1:current': kid });
      await ctx.addInitScript((s) => { if (sessionStorage.kgEntries) return; sessionStorage.kgEntries = '1'; for (const k in s) localStorage.setItem(k, s[k]); }, kv);
      const page = await ctx.newPage(), errs = [];
      page.on('pageerror', (x) => errs.push(String(x))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      const label = `${name} / ${e || 'ふつう'}`, no = (t) => bad.push(label + '：' + t);
      n++;
      await page.goto(srv.url.replace(/\/$/, '') + '/nobori/index.html' + (e ? '?go=' + e : '?from=launcher'));
      await page.waitForFunction(() => window.__KG && /^(ready|drill|drills)$/.test(__KG.state().scene), null, { timeout: 15000 }).catch(() => no('始まらない'));
      const r = await page.evaluate(async (e) => {
        const S = NB.Game.S, wait = (ms) => new Promise((f) => setTimeout(f, ms)), st0 = __KG.state(), out = { scene: st0.scene, drill: st0.stats && st0.stats.drill ? st0.stats.drill.id : null, toku: S.nextToku ? S.nextToku.id : null, mode: S.nextMode, balloon: document.getElementById('balloon').textContent, probs: [] };
        if (st0.scene === 'drills') return out;
        const until = /^toku/.test(e) ? 15 : e === 'honban' ? 11 : 6, seen = {}; let idle = 0;
        while (out.probs.length < until && idle < 400) {
          const s = __KG.state(), p = s.problem;
          if (!p || !s.accepting) { if (s.fork) NB.Game.chooseFork('easy'); idle++; await wait(12); continue; }
          if (seen[p.shownAt + p.key]) { idle++; await wait(12); continue; }
          seen[p.shownAt + p.key] = 1; idle = 0;
          out.probs.push({ skill: p.skill, text: p.text, blind: !!p.blind });
          if (e === 'honban' && out.probs.length > 10) break;
          for (const k of p.keys) NB.Game.onKey(k);
          if (p.blind && __KG.state().problem && __KG.state().problem.shownAt === p.shownAt) { await wait(130); NB.Game.onKey('enter'); await wait(140); };
          await wait(4);
        }
        const s2 = __KG.state(); out.drill2 = s2.stats && s2.stats.drill ? s2.stats.drill.id : null; out.end = s2.scene;
        return out;
      }, e).catch((x) => ({ err: String(x), probs: [] }));
      if (r.err) no(r.err);
      errs.forEach((x) => no('エラー ' + x.slice(0, 160)));
      const m = /^toku:(.+)$/.exec(e);
      if (m) {
        const dan = /^kuku([2-9])$/.exec(m[1]), set = dan ? ['mul_' + dan[1]] : TOKU[m[1]];
        if (r.toku !== m[1]) no(`組が ${r.toku}（${m[1]} のはず）`);
        if (r.scene !== 'ready' || r.mode !== 'toku') no(`${r.scene}・${r.mode} で始まる`);
        const out = r.probs.filter((p) => set.indexOf(p.skill) < 0);
        if (out.length) no(`ほかの計算 ${out.length} 問：${out.map((p) => p.text).join('、')}`);
        if (r.probs.length < 15) no(`${r.probs.length} 問しか出ない`);
        if (m[1] === 'inv') { const x = r.probs.filter((p) => p.text.indexOf('□') < 0); if (x.length) no(`□の無い式 ${x.length} 問：${x.map((p) => p.text).join('、')}`); }
        if (dan) { const x = r.probs.filter((p) => !new RegExp('(^|×)' + dan[1] + '(×|$)').test(p.text.replace(/\s/g, ''))); if (x.length) no(`${dan[1]}のだんでない：${x.map((p) => p.text).join('、')}`); }
      } else if (e === 'honban') {
        if (r.drill !== 'honban') no(`始まったのは ${r.drill}`);
        const ps = r.probs.slice(1), low = ps.filter((p) => !p.blind);
        if (ps.length < 10) no(`${ps.length} 問しか出ない`); if (low.length) no('「決定」の無い問題がまざる'); if (r.drill2 !== 'honban') no('とちゅうで ' + r.drill2);
      } else if (e === 'ta') { if (r.scene !== 'drills') no(`種目の一覧でなく ${r.scene}（${r.drill}）`); }
      else if (r.toku || r.scene !== 'ready') no(`ふつうの回でなく ${r.scene}・${r.toku}`);
      if (o.v) console.log(label.padEnd(26), r.scene, r.drill || r.toku || r.mode, r.balloon, '|', r.probs.map((p) => p.text).join(' / '));
      await ctx.close();
    }
  }
  await browser.close(); await srv.close();
  console.log(`${kid}：入口 ${entries.length} × 保存 ${want ? want.length : Object.keys(list).length} ＝ ${n} とおり（${Math.round((Date.now() - t0) / 1000)} 秒）`);
  console.log(bad.length ? 'NG ' + bad.length + '\n  ' + bad.join('\n  ') : 'すべて OK');
  process.exit(bad.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
