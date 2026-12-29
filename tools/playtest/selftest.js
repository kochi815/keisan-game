#!/usr/bin/env node
'use strict';
/*
 * ボット自身のテスト。dev/stub-game.html を相手に、ボットが仕様どおり動くかを確かめる。
 *
 *   node tools/playtest/selftest.js                 全部（約15分）
 *   node tools/playtest/selftest.js --only offline  ペルソナの統計だけ（ブラウザなし、数秒）
 *   node tools/playtest/selftest.js --only live     aoi / yuki / mash / idle を stub で遊ばせる
 *   node tools/playtest/selftest.js --only faults   わざと壊した stub を、ボットが検出できるか
 *   node tools/playtest/selftest.js --only trust    本物のタッチだけで遊んでいるか（ソースの検査＋ stub のずる検出＋検出器の確認）
 *   node tools/playtest/selftest.js --only races    打っている最中に状態が変わっても、固まらず、数え間違えないか
 *   node tools/playtest/selftest.js --only pad      本物のテンキー（dev/pad-demo.html）で全部の答えの形を打てるか
 *   node tools/playtest/selftest.js --only report   要約の指標（連続正解・同じスキルの連続・ランク・入力できない時間の内訳・fps の落ち込み）
 *   node tools/playtest/selftest.js --only audio    音の観測だけ（report にも入っている。解除待ちで予約した音を「鳴っていない」と数えないか）
 *   node tools/playtest/selftest.js --only form     分数の打ち方のまちがい（分子から・「分の」ぬけ）を、本物の判定が form で受け、ボットが「数えないミス」に数えるか
 *   node tools/playtest/selftest.js --only help     助けの段（KG.Help）となおし（KG.Naoshi）：手が止まるとヒントを押す・わくを たたいて消す・なおしを解く・要約の数（約 1 分）
 *   node tools/playtest/selftest.js --only v8       第8版：答えを写す子（copy）・うっかりの子（careless）・「本番」（blind）・分かれ道（fork）・考え方の行（約 1 分半）
 *   node tools/playtest/selftest.js --only v9       第9版：ヒントを押さずに待つ子（*_wait）・まちがえたら もっと を押す子（*_more）・数え方・直した式・待機の間・--level（約 1 分）
 *   node tools/playtest/selftest.js --only nav      終わり方：--plays・プレイごとの表・ページをまたぐ実行の時間切れ・返事の来ない撮影・戻らない進め方
 *   --seconds 60   live の1回の長さ      --out <dir>  出力先（既定は一時フォルダ。--keep で残す）
 *   --port 8113    サーバのポート（既定は空きポート）
 *
 * 時間や統計の実測値を表で見たいときは verify.js（ペルソナ 300 問・同時実行・連写の遅れ）。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const bot = require('./bot');
const serve = require('../serve');
const sheets = require('./lib/sheets');
const { persona: makePersona, DEFS, estimateTargetMs } = require('./lib/personas');
const { quantile, mean } = require('./lib/report');

const args = process.argv.slice(2);
const flag = (n) => args.indexOf('--' + n) >= 0;
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const ONLY = opt('only', null);
const SECONDS = Number(opt('seconds', 60));

const results = [];
function check(group, name, ok, detail) {
  results.push({ group, name, ok: !!ok, detail: detail || '' });
  console.log(`${ok ? '  ok  ' : '  NG  '} [${group}] ${name}${detail ? '  — ' + detail : ''}`);
}
const near = (x, want, tol) => Math.abs(x - want) <= tol;
const f = (x, d) => (x == null ? '-' : Number(x).toFixed(d == null ? 2 : d));

// ---------------------------------------------------------------- ペルソナの統計（ブラウザなし）
function offline() {
  console.log('\n# ペルソナの統計（各 40000 問）');
  const N = 40000;
  const target = 3000;
  for (const id of ['aoi', 'yuki', 'aoi_slow', 'yuki_slow', 'fast', 'slow']) {
    const d = DEFS[id];
    for (const tier of ['sure', 'easy', 'core', 'hard']) {
      const p = makePersona(id, { seed: 7 });
      const ratio = [];
      let wrong = 0, distract = 0, dMin = Infinity, dMax = 0, floor = 0;
      for (let i = 0; i < N; i++) {
        const plan = p.startProblem({ key: 'k' + i, keys: ['5', '6'], tier, targetMs: target });
        if (plan.thinkMs <= d.minThinkMs + 1e-6) floor++;
        ratio.push(plan.thinkMs / target);
        if (plan.attempt.wrongAt >= 0 && plan.attempt.kind !== 'order') wrong++;   // 一の位から打つくせは誤答に数えない
        if (plan.distractMs > 0) { distract++; dMin = Math.min(dMin, plan.distractMs); dMax = Math.max(dMax, plan.distractMs); }
      }
      const med = quantile(ratio, 0.5);
      const logs = ratio.map(Math.log);
      const m = mean(logs);
      const sd = Math.sqrt(mean(logs.map((x) => (x - m) * (x - m))));
      const e = d.err[tier];
      const tolE = 3.5 * Math.sqrt(Math.max(e * (1 - e), 1e-4) / N) + 0.0005;
      check('offline', `${id}/${tier} 考える時間の中央値 = 目安×${d.coef[tier]}`, near(med, d.coef[tier], d.coef[tier] * 0.02), `実測 ×${f(med, 3)}`);
      if (floor / N < 0.01) check('offline', `${id}/${tier} ゆらぎ σ≈${d.sigma}`, near(sd, d.sigma, 0.01), `実測 ${f(sd, 3)}`);
      check('offline', `${id}/${tier} 誤答率 ${(e * 100).toFixed(1)}%`, near(wrong / N, e, tolE), `実測 ${(wrong / N * 100).toFixed(2)}%`);
      if (tier === 'core') {
        const dp = d.distract.p;
        check('offline', `${id} よそ見 ${(dp * 100).toFixed(0)}%（${d.distract.ms[0]}〜${d.distract.ms[1]}ms）`,
          near(distract / N, dp, 3.5 * Math.sqrt(Math.max(dp * (1 - dp), 1e-4) / N) + 0.0005) && (distract === 0 || (dMin >= d.distract.ms[0] && dMax <= d.distract.ms[1])),
          `実測 ${(distract / N * 100).toFixed(2)}%  ${distract ? Math.round(dMin) + '〜' + Math.round(dMax) + 'ms' : ''}`);
      }
    }
    // ミス後：考え直す時間と、次に当たる確率
    {
      const p = makePersona(id, { seed: 11 });
      let ok = 0; const waits = [];
      for (let i = 0; i < N; i++) { const a = p.afterMiss({ kind: 'wrong', misses: 1, revealed: false, keys: ['5', '6'] }); if (a.attempt.wrongAt < 0) ok++; waits.push(a.waitMs); }
      const r = d.retryOk;
      check('offline', `${id} ミス後 ${d.rethinkMs[0]}〜${d.rethinkMs[1]}ms 考え直して ${(r * 100).toFixed(0)}% で正解`,
        near(ok / N, r, 3.5 * Math.sqrt(r * (1 - r) / N) + 0.0005) && Math.min(...waits) >= d.rethinkMs[0] && Math.max(...waits) <= d.rethinkMs[1],
        `実測 ${(ok / N * 100).toFixed(2)}%  ${Math.round(Math.min(...waits))}〜${Math.round(Math.max(...waits))}ms`);
      const gaps = []; let slips = 0;
      for (let i = 0; i < N; i++) { gaps.push(p.keyGap('1', '2')); if (p.slips()) slips++; }
      check('offline', `${id} 1キー ${d.keyMs[0]}〜${d.keyMs[1]}ms`, Math.min(...gaps) >= d.keyMs[0] && Math.max(...gaps) <= d.keyMs[1] && near(mean(gaps), (d.keyMs[0] + d.keyMs[1]) / 2, 3),
        `実測 ${Math.round(Math.min(...gaps))}〜${Math.round(Math.max(...gaps))}ms 平均 ${Math.round(mean(gaps))}`);
      check('offline', `${id} 打ち間違い ${(d.slip * 100).toFixed(1)}%/キー`, near(slips / N, d.slip, 3.5 * Math.sqrt(Math.max(d.slip, 1e-4) / N) + 0.0005), `実測 ${(slips / N * 100).toFixed(2)}%`);
    }
  }
  // 学習：同じ問題を見ていれば、少し速く正確に
  {
    const a = makePersona('aoi', { seed: 3 });
    const b = makePersona('aoi', { seed: 3, memory: { 'x': 3 } });
    const r0 = [], r3 = []; let w0 = 0, w3 = 0;
    for (let i = 0; i < N; i++) {
      const p0 = a.startProblem({ key: 'y', keys: ['7'], tier: 'core', targetMs: target });
      const p3 = b.startProblem({ key: 'x', keys: ['7'], tier: 'core', targetMs: target });
      r0.push(p0.thinkMs); r3.push(p3.thinkMs); if (p0.attempt.wrongAt >= 0) w0++; if (p3.attempt.wrongAt >= 0) w3++;
    }
    const sp = quantile(r3, 0.5) / quantile(r0, 0.5);
    check('offline', 'aoi 学習：3回見た問題は速く正確に', near(sp, 0.82, 0.02) && near(w3 / w0, 0.55, 0.05), `時間 ×${f(sp)}  誤答 ×${f(w3 / w0)}`);
  }
  // 学年より上のスキルは少し遅く・間違えやすく
  {
    const a = makePersona('aoi', { seed: 5 });
    const b = makePersona('aoi', { seed: 5 });
    const r0 = [], r2 = []; let w0 = 0, w2 = 0;
    for (let i = 0; i < N; i++) {
      const p0 = a.startProblem({ key: 'a' + i, keys: ['7'], tier: 'core', targetMs: target, skillGrade: 2 });
      const p2 = b.startProblem({ key: 'a' + i, keys: ['7'], tier: 'core', targetMs: target, skillGrade: 4 });
      r0.push(p0.thinkMs); r2.push(p2.thinkMs); if (p0.attempt.wrongAt >= 0) w0++; if (p2.attempt.wrongAt >= 0) w2++;
    }
    check('offline', 'aoi 2学年上のスキル：時間 ×1.5、誤答 +12%', near(quantile(r2, 0.5) / quantile(r0, 0.5), 1.5, 0.01) && near((w2 - w0) / N, 0.12, 0.01), `時間 ×${f(quantile(r2, 0.5) / quantile(r0, 0.5))}  誤答 +${f((w2 - w0) / N * 100, 1)}%`);
  }
  // 一の位から打ち始めるくせ：2けた以上の整数だけ、誤答とは別枠
  {
    const p = makePersona('aoi', { seed: 13 });
    let o2 = 0, w2 = 0, o1 = 0, oSame = 0, oFrac = 0, bad = 0;
    for (let i = 0; i < N; i++) {
      const a = p.startProblem({ key: 'o' + i, keys: ['4', '2'], tier: 'easy', targetMs: target }).attempt;
      if (a.kind === 'order') { o2++; if (a.wrongAt !== 0 || a.wrongKey !== '2') bad++; } else if (a.wrongAt >= 0) w2++;
      if (p.startProblem({ key: 'p' + i, keys: ['7'], tier: 'easy', targetMs: target }).attempt.kind === 'order') o1++;
      if (p.startProblem({ key: 'q' + i, keys: ['3', '3'], tier: 'easy', targetMs: target }).attempt.kind === 'order') oSame++;
      if (p.startProblem({ key: 'r' + i, keys: ['3', '/', '2'], tier: 'easy', targetMs: target }).attempt.kind === 'order') oFrac++;
    }
    const of = DEFS.aoi.onesFirst, e = DEFS.aoi.err.easy;
    check('offline', `aoi 一の位から打ち始める ${(of * 100).toFixed(0)}%（2けた以上の整数だけ。誤答率は変えない）`,
      near(o2 / N, of * (1 - e), 0.004) && near(w2 / N, e, 0.004) && bad === 0 && o1 === 0 && oSame === 0 && oFrac === 0,
      `実測 ${(o2 / N * 100).toFixed(2)}%  誤答 ${(w2 / N * 100).toFixed(2)}%  1けた ${o1} ぞろ目 ${oSame} 分数 ${oFrac}`);
  }
  // 目安より遅い子（12.2）：係数は決めた値、キー間隔と誤答率は 1.3 倍、ほかは もとの子と同じ
  {
    const WANT = { aoi_slow: { base: 'aoi', coef: { sure: 1.25, easy: 1.5, core: 2.0, hard: 2.8 } }, yuki_slow: { base: 'yuki', coef: { sure: 1.15, easy: 1.4, core: 1.9, hard: 2.6 } } };
    for (const id of Object.keys(WANT)) {
      const d = DEFS[id], b = DEFS[WANT[id].base];
      const tiers = ['sure', 'easy', 'core', 'hard'];
      const rest = Object.keys(b).filter((k) => ['label', 'coef', 'keyMs', 'err'].indexOf(k) < 0);
      check('offline', `${id}：係数 ${tiers.map((t) => WANT[id].coef[t]).join(' / ')}、キー間隔と誤答率は ${WANT[id].base} の 1.3 倍、ほかは同じ。既定のプレイヤーは ${WANT[id].base}`,
        !!d && tiers.every((t) => d.coef[t] === WANT[id].coef[t] && near(d.err[t], b.err[t] * 1.3, 1e-4)) && d.keyMs.every((v, i) => v === Math.round(b.keyMs[i] * 1.3))
        && rest.every((k) => JSON.stringify(d[k]) === JSON.stringify(b[k])) && bot.playerOf(id) === WANT[id].base,
        d ? `係数 ${tiers.map((t) => d.coef[t]).join('/')}  キー ${d.keyMs.join('〜')}ms（もと ${b.keyMs.join('〜')}）  誤答 ${tiers.map((t) => (d.err[t] * 100).toFixed(2)).join('/')}%  player ${bot.playerOf(id)}` : '定義なし');
    }
    check('offline', '既定のプレイヤー：aoi / yuki はその子、fast / slow / mash / idle は guest', ['aoi', 'yuki', 'fast', 'slow', 'mash', 'idle', 'nobody'].map(bot.playerOf).join() === 'aoi,yuki,guest,guest,guest,guest,guest', ['aoi', 'yuki', 'fast', 'slow', 'mash', 'idle'].map(bot.playerOf).join());
  }
  // 分数の打ち方のまちがい（答えは合っている）：分数の答えのときだけ、誤答とは別枠で起きる
  for (const id of ['yuki', 'yuki_slow']) {
    const d = DEFS[id];
    const p = makePersona(id, { seed: 17 });
    const keys = ['1', '2', '/', '7'];   // 12分の7
    let nf = 0, ns = 0, wrong = 0, bad = 0, onInt = 0, onCopy = 0;
    for (let i = 0; i < N; i++) {
      const a = p.startProblem({ key: 'f' + i, keys, tier: 'easy', targetMs: target }).attempt;
      if (a.form === 'numFirst') { nf++; if (a.kind !== 'form' || a.wrongAt !== -1 || a.from !== 0 || a.seq.join('') !== '7/') bad++; }
      else if (a.form === 'noSlash') { ns++; if (a.kind !== 'form' || a.wrongAt !== -1 || a.from !== 2 || a.seq.join('') !== '7') bad++; }
      else if (a.wrongAt >= 0) wrong++;
      if (p.startProblem({ key: 'g' + i, keys: ['4', '2'], tier: 'easy', targetMs: target }).attempt.form) onInt++;
      if (p.afterMiss({ kind: 'wrong', misses: 2, revealed: true, keys }).attempt.form) onCopy++;
    }
    const e = d.err.easy, ff = d.fracForm;
    const tol = (q) => 3.5 * Math.sqrt(q * (1 - q) / N) + 0.0005;
    check('offline', `${id} 分数の打ち方のまちがい：分子から ${(ff.numFirst * 100).toFixed(0)}%・「分の」ぬけ ${(ff.noSlash * 100).toFixed(0)}%（小5 で各 3〜5%。誤答率は変えない。整数の答え・答えを写すときは 0）`,
      ff.numFirst >= 0.03 && ff.numFirst <= 0.05 && ff.noSlash >= 0.03 && ff.noSlash <= 0.05
      && near(nf / N, ff.numFirst * (1 - e), tol(ff.numFirst)) && near(ns / N, ff.noSlash * (1 - e), tol(ff.noSlash)) && near(wrong / N, e, tol(e)) && bad === 0 && onInt === 0 && onCopy === 0,
      `実測 分子から ${(nf / N * 100).toFixed(2)}%  「分の」ぬけ ${(ns / N * 100).toFixed(2)}%  誤答 ${(wrong / N * 100).toFixed(2)}%  形の違反 ${bad}  整数 ${onInt}  写すとき ${onCopy}`);
  }
  {
    // 分数でない問題の計画は、打ち方のまちがいの確率を変えても 1 つも変わらない（乱数の並びを変えていない）
    const plan = (ov) => { const p = makePersona('yuki', { seed: 23, overrides: ov }); const o = []; for (let i = 0; i < 300; i++) { const pl = p.startProblem({ key: 'k' + i, keys: i % 3 ? ['1', '2'] : ['0', '.', '5'], tier: 'core', targetMs: 4000 }); o.push(Math.round(pl.thinkMs), pl.attempt.wrongAt, pl.attempt.kind || ''); } return o.join(','); };
    check('offline', '分数でない答えの計画は、分数の打ち方の確率を変えても変わらない', plan(null) === plan({ fracForm: { numFirst: 0.5, noSlash: 0.5 } }));
  }
  // 種で再現できる
  {
    const seq = (seed) => { const p = makePersona('yuki', { seed }); const o = []; for (let i = 0; i < 50; i++) { const pl = p.startProblem({ key: 'k' + i, keys: ['1', '2'], tier: 'core', targetMs: 4000 }); o.push(Math.round(pl.thinkMs), pl.attempt.wrongAt, Math.round(p.keyGap('1', '2'))); } return o.join(','); };
    check('offline', '同じ seed なら同じ計画、違う seed なら違う計画', seq(42) === seq(42) && seq(42) !== seq(43));
  }
  check('offline', 'SKILLS が無いときの目安時間の推定', estimateTargetMs(1, 'easy') === 1800 && estimateTargetMs(2, 'core') === 3750 && estimateTargetMs(3, 'hard') === 7040,
    `1けたeasy ${estimateTargetMs(1, 'easy')} / 2けたcore ${estimateTargetMs(2, 'core')} / 3けたhard ${estimateTargetMs(3, 'hard')}`);
  // 間違える位置と数字
  {
    const p = makePersona('slow', { seed: 9 });
    let bad = 0, n = 0;
    for (let i = 0; i < 5000; i++) { const a = p.makeAttempt(['7', '/', '3'], 1); n++; if (a.wrongAt === 1 || a.wrongKey === ['7', '/', '3'][a.wrongAt] || !/^\d$/.test(a.wrongKey)) bad++; }
    check('offline', '誤答は数字の位置で起き、正しい数字とは必ず違う', bad === 0, `${n} 回中の違反 ${bad}`);
  }
}

// ---------------------------------------------------------------- stub を相手に遊ぶ
// 撮影のついでの読み取りと行きちがいになって、古い読み取りがあとから届いたとき：同じ問題を「入れ替わった」と数えない
// （前は pid の無い読み取りが返り、ゲームBの 97−88 が3回、100−16 が2回と記録された）
async function staleRead() {
  const { Session } = require('./lib/session');
  const pr = { key: '97\u221288', text: '97 \u2212 88', keys: ['9'], tier: 'core', skill: 'sub_2d2d_b', shownAt: 1000 };
  const read = (now, typed) => ({ origin: 0, now, dateNow: Date.now(), hasKG: true, game: 'nobori', perf: {}, st: { scene: 'play', accepting: true, typed, stats: {}, problem: Object.assign({}, pr) } });
  const queue = [read(5000, 0), read(4900, 0), read(5100, 0)];
  class Quiet extends Session { _wire() {} _startTicker() {} }          // ブラウザは使わない
  const s = new Quiet({ opts: {}, page: { evaluate: async () => { if (queue.length < 3) await new Promise((k) => setTimeout(k, 8)); return queue.shift(); } }, viewport: { width: 1180, height: 820 } });
  s.url = 'x';
  const got = [];
  for (let i = 0; i < 3; i++) got.push(await s.poll());
  check('offline', '古い読み取りがあとから届いても、同じ問題は1つと数える', got.every((r) => r.st && r.pid === got[0].pid && r.pid != null) && s.rec.observed.length === 1, `pid ${got.map((r) => r.pid).join(' / ')}  見た問題 ${s.rec.observed.length}`);
}

async function play(base, o) {
  const persona = bot.persona(o.persona, { seed: o.seed || 1, overrides: o.overrides });
  // --player を省いたときと同じ決め方（yuki / yuki_slow → yuki。stub は guest を特別扱いしないので、ほかは aoi）
  const s = await bot.launch({ viewport: o.viewport || 'ipad', out: o.out, video: !!o.video, player: o.player || (bot.playerOf(o.persona) === 'yuki' ? 'yuki' : 'aoi'), dayOffset: o.dayOffset, storage: o.storage, bursts: o.bursts });
  if (o.setup) await o.setup(s);
  await s.goto(base + (o.page || 'dev/stub-game.html') + '?' + (o.query || ''));
  if (o.plays) s.stopAfter({ ms: o.seconds * 1000, plays: o.plays, lingerMs: o.linger });
  if (o.before) await o.before(s);
  await bot.playDefault(s.page, persona, { ms: o.seconds * 1000, hold: o.hold, rollover: o.rollover, prefer: o.prefer });
  await bot.sleep(300);
  const run = await s.finish({ persona: bot.describe(persona) });
  const rep = bot.report(run, { out: o.out, keepStorage: true });
  return { run, A: rep.analysis, text: rep.text, persona };
}

const BAD = ['dropped', 'mis-hit', 'unexpected-miss', 'unexpected-soft', 'wrong-key-accepted', 'tap-lost', 'key-missing', 'key-covered', 'no-keys', 'zoomed', 'scrolled', 'overflow', 'no-hook', 'nav-guess', 'nav-blind-tap', 'nav-stuck'];

// stub の clock=1 のます目を画像から読む（撮影・録画に付けた時刻が正しいかを確かめる）
async function readClock(file) {
  const info = await sheets.videoInfo(file);
  const r = await sheets.run(['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `crop=360:6:0:${info.height - 10},scale=18:1:flags=area,format=gray`, '-frames:v', '1', '-f', 'rawvideo', '-'], 20000, true);
  if (r.code !== 0 || !r.stdout || r.stdout.length < 18) return null;
  const b = r.stdout;
  if (b[0] < 160 || b[1] > 90) return null;
  const th = (b[0] + b[1]) / 2;
  let v = 0;
  for (let i = 0; i < 16; i++) v = (v << 1) | (b[2 + i] > th ? 1 : 0);
  return v;
}
async function shownT(file, run, nearT) {
  const v = await readClock(file);
  if (v == null) return null;
  const want = Math.floor((nearT + run.bot.t0 - run.bot.clockOff) / 10);
  let d = v - (want & 0xffff);
  if (d > 32768) d -= 65536;
  if (d < -32768) d += 65536;
  return nearT + d * 10 + 5;
}

function solverChecks(tag, r, minSolved) {
  const { run, A } = r;
  const d = r.persona.def;
  const P = run.problems;
  const solved = P.filter((p) => p.outcome === 'solved');
  check(tag, `本物のタッチで解けている（${minSolved} 問以上）`, A.solved >= minSolved, `解いた ${A.solved} 問、タップ ${run.bot.taps} 回、キーに届いた pointerdown ${run.taps.filter((t) => t.key != null).length} 回`);
  const bad = BAD.filter((t) => A.anomalies[t]);
  check(tag, '異常なし（取りこぼし・ねらい外れ・想定外のミスなど）', bad.length === 0, bad.map((t) => `${t}×${A.anomalies[t]}`).join(' '));
  check(tag, 'フックの契約の指摘なし・ページのエラーなし', Object.keys(run.hook).length === 0 && run.errors.length === 0, Object.keys(run.hook).concat(run.errors.map((e) => e.kind)).join(' / '));
  const ev = run.eventCounts;
  check(tag, 'ボットの記録とゲームの申告が一致（正解の数）', Math.abs((ev.correct || 0) - A.solved) <= 1, `ボット ${A.solved} / correct イベント ${ev.correct || 0}`);
  check(tag, 'ボットの記録とゲームの申告が一致（ミスの数）', (ev.miss || 0) === A.misses, `ボット ${A.misses} / miss イベント ${ev.miss || 0}`);
  check(tag, 'ボットの記録とゲームの申告が一致（初回正解の数）', Math.abs((run.totals.ok || 0) - A.firstTry) <= 1, `ボット ${A.firstTry} / stats.ok 累計 ${run.totals.ok || 0}`);
  const kev = run.events.filter((e) => e.type === 'key');
  check(tag, 'ゲームに届いたキーはすべて本物のタッチ（isTrusted・pointerType=touch）。ずるの検出は 0', kev.length > 0 && kev.every((e) => e.tr === true && e.pt === 'touch') && !(ev.cheat > 0), `キー ${kev.length} 個  cheat イベント ${ev.cheat || 0}`);
  // ゲーム側で測った「考えた時間」（correct イベントの firstKeyMs）とボットの計画
  const cor = run.events.filter((e) => e.type === 'correct');
  if (cor.length === solved.length) {
    const gdev = solved.map((p, i) => (p.blockedMs === 0 && cor[i].key === p.key ? cor[i].firstKeyMs - (p.planThinkMs + p.distractMs) : null)).filter((v) => v != null);
    check(tag, 'ゲーム側で測った考えた時間が、ボットの計画どおり（±50ms）', gdev.length > 0 && gdev.every((x) => Math.abs(x) <= 50), `${gdev.length} 問  平均 ${f(mean(gdev), 1)}ms  最大 ${f(Math.max(...gdev.map(Math.abs)), 0)}ms`);
  }
  // 計画した「考える時間」どおりに最初のキーが届いたか
  const clean = solved.filter((p) => p.blockedMs === 0 && p.thinkMs != null && p.seenLagMs < 100);
  const dev = clean.map((p) => p.thinkMs - (p.planThinkMs + p.distractMs));
  check(tag, '考える時間が計画どおり（±50ms）', dev.length > 0 && dev.every((x) => Math.abs(x) <= 50), `${dev.length} 問  平均 ${f(mean(dev), 1)}ms  最大 ${f(Math.max(...dev.map(Math.abs)), 0)}ms`);
  check(tag, 'タップの時刻の誤差 95% が ±50ms 以内', A.timing && A.timing.p95abs <= 50, A.timing ? `${A.timing.n} 回  平均 ${f(A.timing.mean, 1)}ms  p95 ±${f(A.timing.p95abs, 1)}ms  最大 ${f(A.timing.maxAbs, 1)}ms  間に合わず ${A.timing.late}` : 'なし');
  // キーの間隔（同じ問題の中で続けて押したキー）
  const gaps = [];
  const kt = run.taps.filter((t) => t.key != null);
  for (const p of solved.filter((x) => x.misses === 0 && x.nKeys > 1)) {
    const mine = kt.filter((t) => t.T >= p.shownT && t.T <= p.endT + 5);
    for (let i = 1; i < mine.length; i++) gaps.push(mine[i].T - mine[i - 1].T);
  }
  const lo = d.keyMs[0] - 50, hi = d.keyMs[1] * 1.15 + 50;
  check(tag, `キーの間隔が ${d.keyMs[0]}〜${d.keyMs[1]}ms（記号は×1.15、±50ms）`, gaps.length > 0 && gaps.every((g) => g >= lo && g <= hi), `${gaps.length} 回  ${Math.round(Math.min(...gaps))}〜${Math.round(Math.max(...gaps))}ms  平均 ${Math.round(mean(gaps))}`);
  // ミスのあと
  const missed = P.filter((p) => p.misses > 0);
  const two = P.filter((p) => p.misses >= 2);
  check(tag, '2回ミスした問題は答えが表示され、写して解いている', two.every((p) => p.revealed && (p.outcome === 'solved' || p.outcome === 'left')), `ミスあり ${missed.length} 問、2回以上 ${two.length} 問`);
  return { dev, gaps };
}

async function live(base, outRoot) {
  console.log(`\n# stub を相手に遊ぶ（各 ${SECONDS} 秒）`);
  const q = `dur=${Math.max(15, Math.round(SECONDS * 0.4))}&clock=1`;
  const jobs = [
    () => play(base, { persona: 'aoi', seed: 1, seconds: SECONDS, out: path.join(outRoot, 'aoi'), video: true, query: q + '&seed=11' }),
    () => play(base, { persona: 'yuki', seed: 2, seconds: SECONDS, out: path.join(outRoot, 'yuki'), video: true, query: q + '&seed=12' }),
    () => play(base, { persona: 'mash', seed: 3, seconds: SECONDS, out: path.join(outRoot, 'mash'), query: q + '&seed=13' }),
    () => play(base, { persona: 'idle', seed: 4, seconds: SECONDS, out: path.join(outRoot, 'idle'), query: q + '&seed=14' }),
  ];
  // 同時に走らせるのは2つまで（CPU の取り合いでタイミングが乱れるのを避ける）
  const [aoi, mash] = await Promise.all([jobs[0](), jobs[2]()]);
  const [yuki, idle] = await Promise.all([jobs[1](), jobs[3]()]);

  solverChecks('aoi', aoi, Math.round(SECONDS / 10));
  solverChecks('yuki', yuki, Math.round(SECONDS / 15));   // stub の小5向けの問題は目安時間が長い（小数・分数）
  const sym = yuki.run.taps.filter((t) => t.key === '.' || t.key === '/').length;
  check('yuki', '記号キー（． 分の）も押せている', sym > 0, `${sym} 回`);
  const au = yuki.run.audits.play;
  check('yuki', 'ふつうの stub のテンキーには指摘が出ない（72px 以上・すき間なし）', au && au.keys && au.keys.n === 12 && au.issues.length === 0, au ? `キー ${au.keys ? au.keys.n : 0} 個 最小 ${au.keys ? au.keys.minW + '×' + au.keys.minH : '-'}px  反応しない所 ${au.keys ? au.keys.deadPct : '-'}%  ${au.issues.join(' / ')}` : '計測なし');

  // mash
  {
    const { run, A } = mash;
    const keyTaps = run.taps.filter((t) => t.key != null).length;
    check('mash', 'でたらめに連打している', run.bot.taps >= SECONDS * 2 && keyTaps >= SECONDS, `タップ ${run.bot.taps} 回（キーに届いた ${keyTaps}）、ゲームの miss イベント ${run.eventCounts.miss || 0}`);
    check('mash', '問題は解こうとしない（ボットの解答記録なし）', run.problems.length === 0 && (run.eventCounts.miss || 0) > 0);
    check('mash', '連打・2本指・なぞりでも、拡大・スクロール・エラーが起きない', Math.abs(A.maxScale - 1) < 0.01 && A.maxScroll <= 1 && run.errors.length === 0, `scale ${A.maxScale} scroll ${A.maxScroll} errors ${run.errors.length}`);
  }
  // idle
  {
    const { run, A } = idle;
    check('idle', 'メニューは進めるが、問題には触らない', run.taps.filter((t) => t.key != null).length === 0 && run.acts.length >= 1 && A.playMs > SECONDS * 300, `押したボタン ${run.acts.map((a) => a.name).join(',')}  問題が出た場面 ${f(A.playMs / 1000, 1)}s  キー 0`);
    check('idle', '記録は取れている（問題の観測・場面・5秒ごとの記録）', run.observed.length >= 1 && run.scenes.length >= 2 && run.samples.length >= Math.floor(SECONDS / 5) - 1, `観測した問題 ${run.observed.length}  場面 ${run.scenes.length}  サンプル ${run.samples.length}`);
  }

  // 撮影と一覧画像
  for (const [tag, r] of [['aoi', aoi], ['yuki', yuki]]) {
    const { run } = r;
    const big = (rel) => { try { return fs.statSync(path.join(run.out, rel)).size; } catch (e) { return 0; } };
    check(tag, '定期撮影がある', run.shots.length >= Math.floor(SECONDS / 10) && run.shots.every((s) => big(s.file) > 5000), `${run.shots.length} 枚`);
    const NB = bot.BURST_OFFSETS.length;
    check(tag, `正解の瞬間の連写がある（${bot.BURST_OFFSETS.join('/')}ms）`, run.bursts.filter((b) => b.label === 'correct' && b.frames.length === NB).length >= 1 && run.bursts.every((b) => b.frames.every((x) => big(x.file) > 5000)), `${run.bursts.map((b) => b.label).join(',')}`);
    const sh = run.sheets || [];
    check(tag, '録画と一覧画像（全体 4×3・連写・瞬間）がある', run.video && big('video.webm') > 100000 && sh.some((x) => /overview/.test(x.file)) && sh.some((x) => /burst-/.test(x.file)) && sh.some((x) => /moment-/.test(x.file)) && sh.every((x) => big(x.file) > 10000), sh.map((x) => path.basename(x.file)).join(' '));
    // 連写のラベル時刻と、画面に写っている時刻
    const be = [];
    for (const b of run.bursts) for (const fr of b.frames) { const t = await shownT(path.join(run.out, fr.file), run, fr.T); if (t != null) be.push(t - fr.T); }
    check(tag, '連写のラベル（+○ms）が画面の実際の時刻と合っている（平均 ±15ms、全部 ±40ms）', be.length >= 5 && Math.abs(mean(be)) <= 15 && be.every((x) => Math.abs(x) <= 40), `${be.length} 枚  平均 ${f(mean(be), 1)}ms  ${Math.min(...be)}〜${Math.max(...be)}ms`);
    const cb = run.bursts.filter((b) => b.label === 'correct' && b.frames.length === NB);
    const dv = [];
    for (const b of cb) for (const fr of b.frames.slice(1)) dv.push(fr.ms - fr.want);
    const c0 = cb.map((b) => b.frames[0].ms);
    // 撮影1枚にかかる時間は負荷しだい（録画つきで2本同時だと 50〜90ms かかることがある）。ラベルは実測なので正しい
    check(tag, '正解の連写：1枚目は 60ms 以内、2枚目以降はねらった時刻から 100ms 以内', c0.length > 0 && c0.every((x) => x <= 60) && dv.every((x) => x >= -10 && x <= 100), `${cb.length} 回  1枚目 ${c0.map((x) => '+' + x).join(' ')}ms  2枚目以降のずれ ${Math.min(...dv)}〜${Math.max(...dv)}ms`);
    // 録画の時刻合わせ
    if (run.video && run.video.sync && run.video.sync.offset != null) {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kg-st-'));
      const times = [];
      for (let v = 3; v < run.video.duration - 1; v += 1.37) times.push(v);
      const frames = await sheets.extractFrames(path.join(run.out, 'video.webm'), times, tmp, {});
      const ve = [];
      for (let i = 0; i < times.length; i++) {
        if (!frames[i]) continue;
        const T = (times[i] - run.video.sync.offset) * 1000;
        const t = await shownT(frames[i], run, T);
        if (t != null) ve.push(t - T);
      }
      // 「瞬間」の一覧に使うフレーム選び（momentFrames）が、ラベルどおりの時刻の画面を選んでいるか
      const me = [];
      for (const b of run.bursts.slice(0, 6)) {
        const at = b.T0 / 1000 + run.video.sync.offset;
        const picked = await sheets.momentFrames(path.join(run.out, 'video.webm'), at, [-80, 0, 40, 120, 280, 560], path.join(tmp, 'm' + b.n));
        for (const x of picked) { const t = await shownT(x.file, run, b.T0 + x.off); if (t != null) me.push(t - (b.T0 + x.off)); }
      }
      fs.rmSync(tmp, { recursive: true, force: true });
      // 録画は 40ms きざみなので、1コマずつは ±20ms＋時刻合わせの誤差（回ごとに ±10ms ほど）だけずれる
      check(tag, '録画から切り出す瞬間のコマが、ラベルの時刻と合っている（平均 ±20ms・全部 ±50ms）', me.length >= 12 && Math.abs(mean(me)) <= 20 && me.every((x) => Math.abs(x) <= 50), `${me.length} コマ  平均 ${f(mean(me), 1)}ms  ${Math.min(...me)}〜${Math.max(...me)}ms`);
      check(tag, '録画の時刻合わせ（合図 6 回を検出、ずれは平均 ±25ms・全部 ±60ms）', run.video.sync.method === 'clap' && run.video.sync.n === 6 && ve.length >= 10 && Math.abs(mean(ve)) <= 25 && ve.every((x) => Math.abs(x) <= 60), `${run.video.sync.method} n=${run.video.sync.n}  ${ve.length} 枚  平均 ${f(mean(ve), 1)}ms  ${Math.min(...ve)}〜${Math.max(...ve)}ms`);
    }
  }
  return { aoi, yuki, mash, idle };
}

// ---------------------------------------------------------------- わざと壊した stub を検出できるか
async function faults(base, outRoot) {
  console.log('\n# わざと壊した stub・特別な条件');
  const O = (name) => path.join(outRoot, name);
  const batch1 = await Promise.all([
    play(base, { persona: 'fast', seed: 21, seconds: 18, out: O('drop'), query: 'dur=60&seed=5&drop=0.3', bursts: false }),
    play(base, { persona: 'fast', seed: 22, seconds: 14, out: O('click'), query: 'dur=60&seed=6&click=1', hold: 1, bursts: false }),
    play(base, { persona: 'fast', seed: 23, seconds: 14, out: O('hold'), query: 'dur=60&seed=7', hold: 1, bursts: false }),
  ]);
  {
    const [drop, click, hold] = batch1;
    check('faults', 'drop=0.3：取りこぼしを検出し、押し直して解き続ける', (drop.A.anomalies.dropped || 0) >= 2 && drop.A.solved >= 3, `dropped ×${drop.A.anomalies.dropped || 0}  解いた ${drop.A.solved}`);
    check('faults', 'click=1：「指を離してから反応」を検出（hold=1）', click.run.pressProbe.after >= 3 && click.run.pressProbe.before === 0 && click.A.solved >= 3, `離す前 ${click.run.pressProbe.before} / 離した後 ${click.run.pressProbe.after}  入力の遅れ 中央 ${click.A.inputLat ? f(click.A.inputLat.p50, 0) : '-'}ms`);
    check('faults', 'ふつうの stub：押した瞬間に反応している（hold=1）', hold.run.pressProbe.before >= 3 && hold.run.pressProbe.after === 0 && !hold.A.anomalies.dropped, `離す前 ${hold.run.pressProbe.before} / 離した後 ${hold.run.pressProbe.after}  入力の遅れ 中央 ${hold.A.inputLat ? f(hold.A.inputLat.p50, 1) : '-'}ms`);
  }
  const batch2 = await Promise.all([
    play(base, { persona: 'fast', seed: 24, seconds: 16, out: O('roll'), player: 'yuki', query: 'dur=60&seed=8', hold: 1, rollover: 0.7, bursts: false }),
    play(base, { persona: 'slow', seed: 25, seconds: 20, out: O('timeout'), query: 'dur=60&seed=9&timeout=2500', bursts: false }),
    play(base, { persona: 'yuki', seed: 26, seconds: 14, out: O('small'), viewport: 'ipad-old', query: 'dur=60&seed=10&small=1&err=1&noskills=1&jank=1', bursts: false }),
  ]);
  {
    const [roll, timeout, small] = batch2;
    check('faults', 'rollover=0.7：前のキーを離す前に次を押しても取りこぼさない', roll.run.bot.rollovers >= 3 && !roll.A.anomalies.dropped && !roll.A.anomalies['unexpected-miss'] && roll.A.solved >= 5, `解いた ${roll.A.solved}  重ね押し ${roll.run.bot.rollovers} 回  pointerdown ${roll.run.taps.length}  dropped ${roll.A.anomalies.dropped || 0}`);
    check('faults', 'timeout=2500：考えている間に問題が入れ替わっても追従する', (timeout.A.outcomes.replaced || 0) >= 2 && (timeout.run.eventCounts.timeout || 0) >= 2 && !timeout.A.anomalies['unexpected-miss'] && !timeout.A.anomalies.dropped, `入れ替わり ${timeout.A.outcomes.replaced || 0}  timeout イベント ${timeout.run.eventCounts.timeout || 0}  解いた ${timeout.A.solved}`);
    const a = small.run.audits.play;
    check('faults', 'small=1：小さいキーと「押しても反応しないすき間」を指摘', a && a.issues.some((x) => /キーが小さい/.test(x)) && a.issues.some((x) => /押しても反応しない所/.test(x)), a ? `${a.keys.minW}×${a.keys.minH}px  反応しない所 ${a.keys.deadPct}%` : '計測なし');
    check('faults', 'err=1：コンソールエラーと例外を記録', small.run.errors.some((e) => e.kind === 'console.error') && small.run.errors.some((e) => e.kind === '例外'), small.run.errors.map((e) => e.kind).join(', '));
    check('faults', 'noskills=1：目安時間を答えの長さと tier から推定', small.A.targetSrc.estimate === small.A.attempted && small.A.attempted > 0, JSON.stringify(small.A.targetSrc));
    check('faults', 'jank=1：長いフレームを検出', small.A.fps.probe && small.A.fps.probe.long >= 1, small.A.fps.probe ? `50ms超 ${small.A.fps.probe.long} 回  最長 ${small.A.fps.probe.worstMs}ms` : '計測なし');
    check('faults', 'viewport ipad-old：1024×768 で開いている', small.run.env && small.run.env.iw === 1024 && small.run.env.ih === 768, small.run.env ? `${small.run.env.iw}×${small.run.env.ih}` : '');
  }
  // 契約の範囲内での「ゲームごとの違い」：どの流儀でも、取り違えずに解けること
  {
    const styles = [
      ['style=reset（正解と同時に typed を 0 に戻す）', 'style=reset'],
      ['style=null（正解と同時に problem を null に）', 'style=null'],
      ['gap=0（正解した瞬間に次の問題）', 'gap=0'],
      ['tbase=epoch（時刻が Date.now()）', 'tbase=epoch'],
      ['tbase=none（shownAt なし）', 'tbase=none'],
      ['noevents=1（events が空）', 'noevents=1'],
    ];
    const runs = [];
    for (let i = 0; i < styles.length; i += 3) {
      runs.push(...await Promise.all(styles.slice(i, i + 3).map((st, j) => play(base, { persona: 'fast', seed: 40 + i + j, seconds: 16, out: O('style' + (i + j)), query: `dur=60&seed=${20 + i + j}&${st[1]}`, bursts: false }))));
    }
    styles.forEach((st, i) => {
      const r = runs[i];
      const badA = ['dropped', 'unexpected-miss', 'wrong-key-accepted', 'tap-lost', 'mis-hit'].filter((t) => r.A.anomalies[t]);
      const n = r.run.totals.n || 0;
      const dev = r.run.problems.filter((p) => p.outcome === 'solved' && p.blockedMs === 0 && p.seenLagMs < 100).map((p) => p.thinkMs - (p.planThinkMs + p.distractMs));
      const devOk = st[1] === 'tbase=none' ? dev.every((x) => x >= -20 && x <= 80) : dev.every((x) => Math.abs(x) <= 50);
      check('faults', `${st[0]}：取り違えずに解ける`, r.A.solved >= 4 && badA.length === 0 && Math.abs(n - r.A.solved) <= 1 && r.A.misses === (r.run.totals.miss || 0) && devOk,
        `解いた ${r.A.solved} / ゲームの n ${n}  ミス ${r.A.misses}/${r.run.totals.miss || 0}  ${badA.map((t) => t + '×' + r.A.anomalies[t]).join(' ')}  考える時間のずれ ${dev.length ? Math.round(Math.min(...dev)) + '〜' + Math.round(Math.max(...dev)) + 'ms' : '-'}${Object.keys(r.run.hook).length ? '  指摘: ' + Object.keys(r.run.hook).join(' / ') : ''}`);
    });
  }
  // 第2版の契約まわり：場面名が play でない／数えないミス（order）／固まったときの助け（途中で答えが出る）
  {
    const always = { onesFirst: 0.9, err: { sure: 0, easy: 0, core: 0.1, hard: 0.1 }, coef: { sure: 0.3, easy: 0.3, core: 0.25, hard: 0.2 }, rethinkMs: [450, 600], keyMs: [130, 170], minThinkMs: 300, distract: { p: 0, ms: [0, 0] }, slip: 0, gradeGap: { slow: 0, err: 0 } };
    const [battle, soft, assist] = await Promise.all([
      play(base, { persona: 'fast', seed: 61, seconds: 22, out: O('battle'), query: 'dur=8&seed=41&scene=battle', bursts: false }),
      play(base, { persona: 'aoi', seed: 62, seconds: 40, out: O('soft'), query: 'dur=120&seed=42&gap=150', overrides: always, bursts: false }),
      play(base, { persona: 'slow', seed: 63, seconds: 30, out: O('assist'), query: 'dur=120&seed=43&revealat=2500', bursts: false }),
    ]);
    check('faults', 'scene=battle：場面名が play でなくても解き、結果の画面から次の回へ進む', battle.A.solved >= 6 && battle.A.playScenes.join() === 'battle' && battle.A.playCount >= 2 && battle.run.acts.filter((a) => a.name === 'retry').length >= 1 && !battle.A.anomalies.dropped,
      `解いた ${battle.A.solved}  問題が出た場面 ${battle.A.playScenes.join(',')} ${battle.A.playCount} 回  押したボタン ${battle.run.acts.map((a) => a.name).join(',')}`);
    const softN = soft.A.softMisses;
    const firstOk = soft.run.problems.filter((p) => p.outcome === 'solved' && p.misses === 0).length;
    check('faults', '一の位から打ち始めても、ゲームがミスにしなければ「数えないミス」として別に数える', softN >= 4 && softN === (soft.run.eventCounts.order || 0) && soft.A.onesFirst.forgiven === softN && soft.A.onesFirst.counted === 0 && soft.A.misses === (soft.run.eventCounts.miss || 0) && firstOk === (soft.run.totals.ok || 0) && !soft.A.anomalies.dropped && !soft.A.anomalies['unexpected-miss'],
      `数えないミス ${softN} / order イベント ${soft.run.eventCounts.order || 0}  ミス ${soft.A.misses} / miss イベント ${soft.run.eventCounts.miss || 0}  初回正解 ${firstOk} / ゲームの ok ${soft.run.totals.ok || 0}  dropped ${soft.A.anomalies.dropped || 0}`);
    check('faults', 'ミスの直後 350ms（ゲームが入力を無視する間）には押さない', !(soft.run.eventCounts.ignored > 0) && !(assist.run.eventCounts.ignored > 0), `無視された入力 ${soft.run.eventCounts.ignored || 0} + ${assist.run.eventCounts.ignored || 0}`);
    const helped = assist.run.problems.filter((p) => p.revealed && p.misses === 0);
    check('faults', 'revealat=2500：考えている途中で答えが表示されたら、写して解く', helped.length >= 2 && helped.filter((p) => p.outcome === 'solved').length >= 2 && !assist.A.anomalies.dropped,
      `途中で答えが出た ${helped.length} 問、そのうち解いた ${helped.filter((p) => p.outcome === 'solved').length}  平均 ${f(mean(helped.filter((p) => p.totalMs).map((p) => p.totalMs)) / 1000, 1)}s`);
  }
  // ボタンの名前がゲームごとに違っても進める：battle・resume は既定の優先順に入っている。知らない名前は prefer で渡すか、当てずっぽうで試す
  {
    const hop = await play(base, { persona: 'fast', seed: 67, seconds: 14, out: O('hop'), query: 'dur=60&seed=47&launcher=1&rename=start:game-stub', prefer: ['game-stub'], bursts: false });
    check('faults', 'launcher=1：別のページへ移動しても、記録を続けて遊べる', hop.run.acts.map((a) => a.name).join() === 'game-stub,start' && hop.A.solved >= 3 && hop.run.errors.length === 0 && !hop.A.anomalies.dropped && (hop.run.eventCounts.correct || 0) === hop.A.solved,
      `押した ${hop.run.acts.map((a) => a.name).join(',')}  解いた ${hop.A.solved} / correct イベント ${hop.run.eventCounts.correct || 0}  エラー ${hop.run.errors.length}  ${Object.keys(hop.A.anomalies).join(' ')}`);
    const [zuba, pref, guess] = await Promise.all([
      play(base, { persona: 'idle', seed: 64, seconds: 24, out: O('names'), query: 'dur=120&seed=44&rename=start:battle,continue:resume&autopause=4000', bursts: false }),
      play(base, { persona: 'fast', seed: 65, seconds: 12, out: O('prefer'), query: 'dur=60&seed=45&rename=start:game-stub', prefer: ['game-stub'], bursts: false }),
      play(base, { persona: 'fast', seed: 66, seconds: 16, out: O('guess'), query: 'dur=60&seed=46&rename=start:game-stub', bursts: false }),
    ]);
    const names = zuba.run.acts.map((a) => a.name);
    check('faults', 'rename=start:battle,continue:resume＋autopause：出陣し、自動の一時停止から戻る', names[0] === 'battle' && names.filter((n) => n === 'resume').length >= 2 && !zuba.A.anomalies['nav-guess'],
      `押したボタン ${names.join(',')}`);
    check('faults', '--prefer で渡した名前のボタンは、すぐ押す', pref.run.acts.length >= 1 && pref.run.acts[0].name === 'game-stub' && pref.run.acts[0].T < 4000 && !pref.A.anomalies['nav-guess'] && pref.A.solved >= 3,
      `押した ${pref.run.acts.map((a) => a.name + '@' + f(a.T / 1000, 1) + 's').join(',')}  解いた ${pref.A.solved}`);
    check('faults', '知らない名前のボタンしか無いときは、4 秒待ってから試し、nav-guess として残す', guess.run.acts.length >= 1 && guess.run.acts[0].name === 'game-stub' && guess.run.acts[0].T > 4000 && guess.A.anomalies['nav-guess'] >= 1 && guess.A.solved >= 3,
      `押した ${guess.run.acts.map((a) => a.name + '@' + f(a.T / 1000, 1) + 's').join(',')}  nav-guess ${guess.A.anomalies['nav-guess'] || 0}  解いた ${guess.A.solved}`);
  }
  // 場面はそのままで「OK」を待つ画面
  {
    const [m1, m2] = await Promise.all([
      play(base, { persona: 'fast', seed: 51, seconds: 30, out: O('modal'), query: 'dur=120&seed=31&modal=1', bursts: false }),
      play(base, { persona: 'mash', seed: 52, seconds: 12, out: O('modal-mash'), query: 'dur=120&seed=32&modal=1&gap=100', bursts: false }),
    ]);
    const oks = m1.run.acts.filter((a) => a.name === 'ok').length;
    check('faults', 'modal=1：打てないまま止まったら「OK」を押して先へ進む', oks >= 1 && m1.A.solved >= 10 && (m1.run.eventCounts.levelup || 0) >= 1, `OK を押した ${oks} 回  解いた ${m1.A.solved}  levelup ${m1.run.eventCounts.levelup || 0}`);
    check('faults', 'でたらめ連打は、ほかの子の名前や「もどる」系のボタンを勘で押さない', m2.run.acts.every((a) => ['start', 'retry', 'ok'].indexOf(a.name) >= 0), m2.run.acts.map((a) => a.name).join(','));
  }
  // 保存の持ち越しと日付ずらし
  {
    const r1 = await play(base, { persona: 'fast', seed: 31, seconds: 9, out: O('save1'), query: 'dur=4&seed=3', bursts: false });
    const s1 = JSON.parse((r1.run.storage || {})['kg-stub:aoi'] || '{}');
    const r2 = await play(base, { persona: 'fast', seed: 32, seconds: 9, out: O('save2'), query: 'dur=4&seed=4', storage: r1.run.storage, dayOffset: 2, bursts: false });
    const s2 = JSON.parse((r2.run.storage || {})['kg-stub:aoi'] || '{}');
    check('faults', '保存の持ち越し：2回目は前回の localStorage から始まる', s1.plays >= 1 && s2.plays > s1.plays && (r2.run.storage || {})['kg1:current'] === 'aoi', `1回目 plays=${s1.plays} → 2回目 plays=${s2.plays}  kg1:current=${(r2.run.storage || {})['kg1:current']}`);
    check('faults', '日付ずらし：+2日でゲームから見た日付が変わる', s2.days && s2.days.length === 2, `days=${JSON.stringify(s2.days)}`);
  }
  // 画面サイズのプリセットと iPad らしさ
  {
    const got = [];
    let ok = true;
    for (const name of Object.keys(bot.VIEWPORTS)) {
      const s = await bot.launch({ viewport: name });
      await s.goto(base + 'dev/stub-game.html');
      const e = await s.page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent, touch: navigator.maxTouchPoints, coarse: matchMedia('(pointer: coarse)').matches, lang: navigator.language, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }));
      await s.finish();
      const v = bot.VIEWPORTS[name];
      got.push(`${name}=${e.w}×${e.h}`);
      if (e.w !== v.width || e.h !== v.height || e.dpr !== 1 || !/iPad/.test(e.ua) || !(e.touch > 0) || !e.coarse || e.lang !== 'ja-JP' || e.tz !== 'Asia/Tokyo') ok = false;
    }
    check('faults', '画面サイズのプリセット・iPad の UA・タッチ・ja-JP・Asia/Tokyo', ok, got.join(' '));
  }
}

// ---------------------------------------------------------------- ずるをしていないか
const LIB_FILES = ['bot.js', 'run.js', 'lib/session.js', 'lib/play.js', 'lib/personas.js', 'lib/report.js', 'lib/sheets.js', 'lib/inpage.js', 'examples/stub-nav.js', 'examples/zuba.js', 'examples/nobori.js'];
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

async function trust(base, outRoot) {
  console.log('\n# 本物のタッチだけで遊んでいるか');
  // 1) ソースの検査：ページを直接いじれる API の呼び出しが、決まった場所にしか無いこと
  const src = {};
  for (const f of LIB_FILES) { const file = path.join(__dirname, f); if (fs.existsSync(file)) src[f] = stripComments(fs.readFileSync(file, 'utf8')); }
  const count = (re) => { const hit = []; for (const f of Object.keys(src)) { const m = src[f].match(re); if (m) hit.push(`${f}×${m.length}`); } return hit; };
  const ev = count(/\.evaluate(Handle)?\(/g);
  // 進め方の見本（examples/）は、画面の要素を見るだけなら evaluate してよい（ボタンの場所が入れかわる画面など）。ゲームの中身（KG・ZB・NB）には触らない
  const evLib = ev.filter((x) => !/^examples\//.test(x));
  // 1つだけ例外：nobori.js の --poke（キャラクターを1回つつく）。canvas の中にいて要素が無いので、場所だけを NB.Render.charPoint() で読み、本物のタッチを1回出す（計算の答えには関係しない）
  // zuba.js の 必殺技の炎（canvas の右上。要素が無い）も同じ：場所の計算に ZB.Field.u（画面の大きさの単位）だけを読み、本物のタッチを1回出す
  const evBad = Object.keys(src).filter((f) => /^examples\//.test(f)).filter((f) => src[f].split('\n').some((l) => /\.evaluate/.test(l) && !/NB\.Render\.charPoint\(\)|window\.ZB\.Field\.u\b/.test(l) && /\b(__)?KG\b|\bZB\b|\bNB\b|localStorage|\.click\(|dispatch|=(?![=>])[^=]*;\s*\}\)/.test(l.replace(/const (el|b) = /g, ''))));
  check('trust', 'page.evaluate は session.js の 2 か所だけ（状態の読み取りと、ゲームを開く前の録画の合図）。examples/ は画面の要素を見るだけ', evLib.join() === 'lib/session.js×2' && evBad.length === 0, ev.join(' ') + ' ' + evBad.join(' '));
  const forbid = count(/\.click\(|\.dblclick\(|\.tap\(\s*['"`]|\.fill\(\s*['"`]|\.press\(\s*['"`]|\.type\(\s*['"`]|\bkeyboard\b|\.mouse\b|dispatchEvent\(|exposeFunction|exposeBinding|addScriptTag|setContent\(|\$eval|\blocator\(/g);
  check('trust', 'クリック・キーボード・マウス・合成イベント・スクリプト注入の API を使っていない', forbid.length === 0, forbid.join(' '));
  const touch = count(/touchscreen\.tap\(|Input\.dispatchTouchEvent/g);
  check('trust', 'タッチを出すのは session.js の Touch だけ（page.touchscreen.tap と CDP の Input.dispatchTouchEvent。examples/ の、canvas の中を1回つつく2か所＝nobori.js の --poke・zuba.js の炎 をのぞく）', touch.filter((x) => x !== 'examples/nobori.js×1' && x !== 'examples/zuba.js×1').join() === 'lib/session.js×2', touch.join(' '));
  const init = count(/addInitScript\(/g);
  check('trust', 'ページに入れるスクリプトは inpage.js だけ', init.join() === 'lib/session.js×1', init.join(' '));
  // ページの中の観測スクリプトが __KG から読むのは game / state / events / perf だけ
  const inp = src['lib/inpage.js'] || '';
  const props = Array.from(new Set((inp.match(/\bK\.(\w+)/g) || []).map((x) => x.slice(2)))).sort();
  check('trust', 'inpage.js が __KG から読むのは game / state / events / perf だけ', props.join() === 'events,game,perf,state' && (inp.match(/window\.__KG/g) || []).length === 1, `K.${props.join(' K.')}  （window.__KG の参照 ${(inp.match(/window\.__KG/g) || []).length} か所）`);

  // 2) 実走：stub のずる検出に何も引っかからず、キーはすべて本物のタッチで届いている
  const honest = await play(base, { persona: 'yuki', seed: 71, seconds: 25, out: path.join(outRoot, 'honest'), query: 'dur=100000&seed=51&gap=150', hold: 0.5, rollover: 0.3, bursts: false });
  const keys = honest.run.events.filter((e) => e.type === 'key');
  check('trust', '実走：ゲームに届いたキーはすべて isTrusted のタッチ。ずるの検出は 0', keys.length >= 10 && keys.every((e) => e.tr === true && e.pt === 'touch') && !(honest.run.eventCounts.cheat > 0),
    `キー ${keys.length} 個（本物のタッチ ${keys.filter((e) => e.tr === true && e.pt === 'touch').length}）  cheat イベント ${honest.run.eventCounts.cheat || 0}  解いた ${honest.A.solved}`);

  // 3) 検出器の確認：わざとずるをすると、stub がそれを検出すること（検出できない検査では意味が無い）
  {
    const s = await bot.launch({ viewport: 'ipad', player: 'aoi' });
    await s.goto(base + 'dev/stub-game.html?dur=100000&seed=52');
    await bot.tapAct(s.page, 'start', { wait: 3000 });
    await bot.sleep(700);
    const page = s.page;
    const box = await page.evaluate(() => { const r = document.querySelector('[data-kg-key="1"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.evaluate(() => window.__KG.debug.press('1'));                                   // おとりの関数
    await page.evaluate(() => document.querySelector('[data-kg-key="2"]').click());            // pointerdown なしの click
    await page.evaluate(() => document.querySelector('[data-kg-key="3"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })));   // 合成イベント
    await page.mouse.click(box.x, box.y);                                                      // マウス
    await page.keyboard.press('5');                                                            // キーボード
    await page.evaluate(() => JSON.stringify(Object.keys(window.__KG)) && window.__KG.toJSON); // フックの丸ごと読み出し
    await bot.sleep(200);
    const run = await s.finish();
    const what = run.events.filter((e) => e.type === 'cheat').map((e) => e.what);
    const has = (re) => what.some((w) => re.test(w));
    check('trust', '検出器の確認：おとりの関数・click()・合成イベント・マウス・キーボード・フックの読み出しを、stub がすべて検出する',
      has(/debug/) && has(/pointerdown なしの click/) && has(/isTrusted=false/) && has(/pointerType=mouse/) && has(/キーボード/) && has(/toJSON/),
      `${what.length} 件: ${Array.from(new Set(what)).join(' / ').slice(0, 300)}`);
  }
}

// ---------------------------------------------------------------- 打っている最中に状態が変わる
async function races(base, outRoot) {
  console.log('\n# 打っている最中に状態が変わる（入れ替わり・演出・答えの表示・場面の終わり・再読み込み・キーが無い）');
  const O = (name) => path.join(outRoot, name);
  const go = (name, persona, player, seconds, query, extra) => play(base, Object.assign({ persona, player, seed: 80, seconds, out: O(name), query: query + '&dur=100000&gap=150', bursts: false }, extra || {}));
  // ゲームの記録（events）とボットの記録が、問題ごとの数え方まで一致しているか
  const agree = (r) => {
    const cor = r.run.events.filter((e) => e.type === 'correct');
    return r.A.solved === cor.length && r.A.firstTry === cor.filter((e) => e.misses === 0).length && r.A.misses === (r.run.eventCounts.miss || 0);
  };
  const counts = (r) => `解いた ${r.A.solved}/${(r.run.eventCounts.correct || 0)}  ミス ${r.A.misses}/${r.run.eventCounts.miss || 0}  ${Object.keys(r.A.anomalies).map((k) => `${k}×${r.A.anomalies[k]}`).join(' ')}`;
  const none = (r, list) => list.every((t) => !r.A.anomalies[t]);
  const FALSE_ALARMS = ['dropped', 'mis-hit', 'unexpected-miss', 'wrong-key-accepted', 'tap-lost'];

  const [swapLast, swapFirst, freeze] = await Promise.all([
    go('swap-last', 'fast', 'yuki', 24, 'seed=21&mid=swap&midat=-1&midms=60'),
    go('swap-first', 'fast', 'yuki', 24, 'seed=22&mid=swap&midat=1&midms=90'),
    go('freeze', 'fast', 'yuki', 24, 'seed=23&mid=freeze&midat=1&midms=60&midfor=700'),
  ]);
  check('races', '最後のキーの直前に問題が入れ替わる：解けたことにしない。次の問題に打ってしまったキーは stale-key として数える',
    (swapLast.A.anomalies['stale-key'] || 0) >= 1 && agree(swapLast) && none(swapLast, FALSE_ALARMS), counts(swapLast));
  const staleMiss = swapFirst.run.anomalies.filter((a) => a.type === 'stale-key' && a.result === 'miss').length;
  check('races', '打っている途中で問題が入れ替わる：打ってしまったキーのミスは、新しい問題のミスとして数える（ゲームの数と一致）',
    staleMiss >= 2 && agree(swapFirst) && none(swapFirst, FALSE_ALARMS) && swapFirst.run.problems.filter((p) => (p.missKinds || []).indexOf('stale') >= 0).length === staleMiss, `${counts(swapFirst)}  うちミスになった ${staleMiss}`);
  const xb = freeze.run.events.filter((e) => e.type === 'xkey' && e.why === 'blocked').length;
  check('races', '打っている途中で accepting=false になる：無視されたタップは tap-blocked（取りこぼしとは別）。打てるようになったら続きを打つ',
    (freeze.A.anomalies['tap-blocked'] || 0) === xb && xb >= 1 && agree(freeze) && freeze.A.solved >= 4 && none(freeze, FALSE_ALARMS), `${counts(freeze)}  ゲームが無視したキー ${xb}  待たされた合計 ${Math.round(freeze.A.wantBlocked)}ms`);

  const [reveal, end, endGuard] = await Promise.all([
    go('reveal', 'fast', 'yuki', 22, 'seed=24&mid=reveal&midat=1&midms=60'),
    go('end', 'fast', 'yuki', 26, 'seed=25&mid=end&midat=-1&midms=60&retrypos=pad'),
    go('end-guard', 'fast', 'yuki', 26, 'seed=25&mid=end&midat=-1&midms=60&retrypos=pad&guard=350'),
  ]);
  check('races', '打っている途中で答えが表示される：続きを写して解く', reveal.A.solved >= 4 && agree(reveal) && reveal.run.problems.filter((p) => p.revealed && p.outcome === 'solved').length >= 3 && none(reveal, FALSE_ALARMS), counts(reveal));
  const onAct = (r) => r.run.anomalies.filter((a) => a.type === 'stale-tap' && a.act === 'retry').length;
  check('races', '打っている途中で結果の画面に変わる：テンキーの場所に出た「もう1かい」を押してしまったことを stale-tap として報告（ねらい外れ・取りこぼしにしない）',
    onAct(end) >= 1 && end.A.staleTapPressed === onAct(end) && agree(end) && none(end, FALSE_ALARMS) && (end.run.eventCounts.result || 0) >= 4, `${counts(end)}  ボタンに当たった ${onAct(end)}  押されてしまった ${end.A.staleTapPressed}  result ${end.run.eventCounts.result || 0}`);
  check('races', '同じ場面で、ゲームが切り替え直後のタップを無視していれば（guard=350）「押されてしまった」は 0',
    onAct(endGuard) >= 1 && endGuard.A.staleTapPressed === 0 && (endGuard.run.eventCounts.guarded || 0) >= onAct(endGuard) && none(endGuard, FALSE_ALARMS), `${counts(endGuard)}  ボタンに当たった ${onAct(endGuard)}  ゲームが無視 ${endGuard.run.eventCounts.guarded || 0}  押されてしまった ${endGuard.A.staleTapPressed}`);

  const [reload, lateKeys, lateSym] = await Promise.all([
    go('reload', 'fast', 'yuki', 22, 'seed=26&mid=reload&midat=1&midms=60'),
    go('latekeys', 'yuki', 'yuki', 30, 'seed=27&latekeys=2500&mix=50,50,0,0'),
    go('latesym', 'fast', 'yuki', 22, 'seed=28&latesym=1500&mix=0,0,50,50'),
  ]);
  check('races', '打っている途中でページが再読み込みされる：もう一度スタートを押して続ける。記録はつながる',
    reload.run.acts.map((a) => a.name).join() === 'start,start' && reload.A.solved >= 3 && agree(reload) && reload.run.errors.length === 0 && none(reload, FALSE_ALARMS), `${counts(reload)}  押した ${reload.run.acts.map((a) => a.name).join(',')}  場面 ${reload.run.scenes.map((x) => x.scene).join('>')}`);
  const waits = lateKeys.run.anomalies.filter((a) => a.type === 'key-late').map((a) => a.waitedMs);
  check('races', 'テンキーが遅れて出る（2.5 秒）：出てくるのを待って打つ。待った時間を key-late として記録',
    waits.length >= 3 && Math.max(...waits) <= 2600 && lateKeys.A.solved >= 4 && agree(lateKeys) && none(lateKeys, FALSE_ALARMS.concat(['key-missing', 'stuck'])), `${counts(lateKeys)}  待ち ${waits.slice(0, 6).join(' ')}ms`);
  const symWaits = lateSym.run.anomalies.filter((a) => a.type === 'key-late');
  check('races', '記号キーだけが遅れて出る（1.5 秒）：記号を押したいときだけ待つ',
    lateSym.A.solved >= 3 && agree(lateSym) && symWaits.every((a) => a.key === '.' || a.key === '/') && none(lateSym, FALSE_ALARMS.concat(['key-missing', 'stuck'])), `${counts(lateSym)}  待ったキー ${symWaits.map((a) => a.key + ':' + a.waitedMs + 'ms').join(' ') || '(なし)'}`);

  const [hide, cover, off] = await Promise.all([
    go('hidekey', 'fast', 'aoi', 28, 'seed=29&hidekey=1'),
    go('coverkey', 'fast', 'aoi', 22, 'seed=29&coverkey=6'),
    go('offscreen', 'fast', 'aoi', 22, 'seed=30&offscreen=250'),
  ]);
  const inTime = (r, sec) => r.run.durationMs < (sec + 6) * 1000;
  check('races', 'キーが非表示：5 秒待ってあきらめ、2 回目で「進めなくなった」と報告。固まらずに時間どおり終わる',
    (hide.A.anomalies['key-missing'] || 0) === 2 && hide.A.anomalies.stuck === 1 && inTime(hide, 28) && hide.A.hints.some((h) => /進めなくなった/.test(h)), `${counts(hide)}  所要 ${f(hide.run.durationMs / 1000, 1)}s`);
  check('races', 'キーが他の要素に覆われている：押さずに待ち、覆われていると報告（ねらい外れを量産しない）',
    (cover.A.anomalies['key-covered'] || 0) === 2 && cover.A.anomalies.stuck === 1 && none(cover, FALSE_ALARMS) && inTime(cover, 22), `${counts(cover)}  覆っていた要素 ${(cover.run.anomalies.find((a) => a.type === 'key-covered') || {}).by}`);
  const offAudit = off.run.audits.play;
  check('races', 'キーが画面から半分はみ出している：見えている部分を押して解ける。はみ出しは監査で指摘',
    off.A.solved >= 5 && agree(off) && none(off, FALSE_ALARMS) && offAudit && offAudit.issues.some((x) => /はみ出して/.test(x)), `${counts(off)}  ${offAudit ? offAudit.issues.join(' / ') : ''}`);

  const [gone, stall] = await Promise.all([
    go('offscreen-gone', 'idle', 'aoi', 8, 'seed=30&offscreen=330'),
    go('stall', 'fast', 'aoi', 14, 'seed=31&stall=1'),
  ]);
  const goneAudit = gone.run.audits.play;
  check('races', 'キーが完全に画面の外：監査が「見えていない」と指摘', goneAudit && goneAudit.issues.some((x) => /「0」が見えていない/.test(x)), goneAudit ? goneAudit.issues.join(' / ') : '監査なし');
  check('races', '全部打っても正解にならない：3 秒待ってあきらめ、報告する。固まらずに時間どおり終わる', (stall.A.anomalies['no-confirm'] || 0) >= 1 && inTime(stall, 14), `${counts(stall)}  所要 ${f(stall.run.durationMs / 1000, 1)}s`);
}

// ---------------------------------------------------------------- 本物のテンキー（shared/pad.js と dev/pad-demo.html）
async function padChecks(base, outRoot) {
  console.log('\n# 本物のテンキー（dev/pad-demo.html = KG.Pad / KG.Judge / KG.ProblemView）');
  const root = path.join(__dirname, '..', '..');
  if (!fs.existsSync(path.join(root, 'dev/pad-demo.html')) || !fs.existsSync(path.join(root, 'shared/pad.js'))) {
    console.log('  (dev/pad-demo.html か shared/pad.js が無いので飛ばす)');
    return;
  }
  const O = (name) => path.join(outRoot, name);
  const page = 'dev/pad-demo.html';
  // 間違えずに打つ子（テンキーそのものの確認なので、誤答・打ち間違い・よそ見は無し）
  const exact = { err: { sure: 0, easy: 0, core: 0, hard: 0 }, slip: 0, onesFirst: 0, distract: { p: 0, ms: [0, 0] } };
  const go = (name, o) => play(base, Object.assign({ page, persona: 'fast', seed: 90, seconds: 40, out: O(name), bursts: false, overrides: exact, prefer: [] }, o));
  const [yuki, aoi] = await Promise.all([
    go('yuki', { player: 'yuki', query: 'player=yuki', seconds: 55 }),
    go('aoi', { player: 'aoi', query: 'player=aoi', seconds: 30 }),
  ]);
  const firstResult = (r) => r.run.events.find((e) => e.type === 'result') || {};
  const solvedKeys = (r) => new Set(r.run.problems.filter((p) => p.outcome === 'solved' && p.misses === 0).map((p) => p.key));
  // 答えの形ごとの代表（pad-demo の見本）：整数・3けた・□・あまり（商1けた/2けた）・小数・分数・分子が2けたの分数
  const KINDS = { '整数': '7×8', '3けたの整数': '1000−365', '□に入る数': '9×□=63', 'あまり': '17÷5', 'あまり（商が2けた）': '100÷7', '小数': '0.25×3', '小数（62.8）': '3.14×20', '分数': '1/3+1/3', '分数（分子が2けた）': '1_1/2+2/3', '分数の□': '3/4−□=1/2' };
  {
    const res = firstResult(yuki);
    const got = solvedKeys(yuki);
    const miss = Object.keys(KINDS).filter((k) => !got.has(KINDS[k]));
    const sym = yuki.run.taps.filter((t) => t.key === '.' || t.key === '/').length;
    check('pad', 'ゆき役：見本を最後まで、全部の答えの形（整数・あまり・小数・分数）を本物のテンキーで初回正解', res.n >= 20 && res.ok === res.n && res.miss === 0 && miss.length === 0 && sym >= 8,
      `1周目の結果 ${res.ok}/${res.n} ミス ${res.miss}  打てなかった形: ${miss.join(' ') || 'なし'}  記号キー ${sym} 回  ${Object.keys(yuki.A.anomalies).map((k) => `${k}×${yuki.A.anomalies[k]}`).join(' ')}`);
    const a = yuki.run.audits.play;
    check('pad', 'ゆきのテンキー：12 キー・72px 以上・押しても反応しない所なし・覆われたキーなし', a && a.keys && a.keys.n === 12 && a.issues.length === 0 && a.keys.deadPct === 0, a && a.keys ? `キー ${a.keys.n} 個（${a.keys.list}） 最小 ${a.keys.minW}×${a.keys.minH}px  反応しない所 ${a.keys.deadPct}%  ${a.issues.join(' / ')}` : '計測なし');
    check('pad', '指を離す前に反応・取りこぼしなし・フックの契約の指摘なし・エラーなし', yuki.run.pressProbe.after === 0 && yuki.run.pressProbe.before >= 3 && !yuki.A.anomalies.dropped && !yuki.A.anomalies['mis-hit'] && Object.keys(yuki.run.hook).length === 0 && yuki.run.errors.length === 0,
      `離す前 ${yuki.run.pressProbe.before}/${yuki.run.pressProbe.n}  入力の遅れ 中央 ${yuki.A.inputLat ? f(yuki.A.inputLat.p50, 1) : '-'}ms  ${Object.keys(yuki.run.hook).concat(yuki.run.errors.map((e) => e.kind + ':' + e.text.slice(0, 60))).join(' / ')}`);
  }
  {
    const res = firstResult(aoi);
    const a = aoi.run.audits.play;
    check('pad', 'あおい役：記号のいらない見本を最後まで初回正解。テンキーは数字だけ 10 キー', res.n >= 10 && res.ok === res.n && res.miss === 0 && a && a.keys && a.keys.n === 10 && a.issues.length === 0,
      `1周目の結果 ${res.ok}/${res.n} ミス ${res.miss}  ${a && a.keys ? `キー ${a.keys.n} 個（${a.keys.list}） 最小 ${a.keys.minW}×${a.keys.minH}px` : ''}  ${a ? a.issues.join(' / ') : ''}`);
  }
  // ならび・左右・画面サイズを変えても打てる
  const variants = await Promise.all([
    go('calc-left-old', { player: 'yuki', query: 'player=yuki&layout=calc&side=left', viewport: 'ipad-old', seconds: 55 }),
    go('safari', { player: 'yuki', query: 'player=yuki', viewport: 'ipad-safari', seconds: 55 }),
  ]);
  const pro = await go('pro', { player: 'yuki', query: 'player=yuki&side=left', viewport: 'ipad-pro', seconds: 55 });
  for (const [name, r] of [['7 8 9 が上段・テンキー左・1024×768', variants[0]], ['Safari のタブバーあり 1180×700', variants[1]], ['テンキー左・1366×1024', pro]]) {
    const res = firstResult(r);
    const a = r.run.audits.play;
    check('pad', `${name}：全部の見本を初回正解、キーは 72px 以上ではみ出し・すき間なし`, res.n >= 20 && res.ok === res.n && res.miss === 0 && a && a.keys && a.issues.length === 0 && !r.A.anomalies.dropped && !r.A.anomalies['mis-hit'],
      `結果 ${res.ok}/${res.n} ミス ${res.miss}  ${a && a.keys ? `最小 ${a.keys.minW}×${a.keys.minH}px 反応しない所 ${a.keys.deadPct}% @${Math.round(a.keys.box.x)},${Math.round(a.keys.box.y)}` : ''}  ${a ? a.issues.join(' / ') : ''} ${Object.keys(r.A.anomalies).map((k) => `${k}×${r.A.anomalies[k]}`).join(' ')}`);
  }
  // 子どもの速さと間違え方で（判定のやさしさ：order・ミス直後の無視・2回ミスで答え表示）＋でたらめ連打
  const hasLearn = fs.existsSync(path.join(root, 'shared/learn.js'));
  const [kid, mash] = await Promise.all([
    play(base, { page, persona: 'yuki', player: 'yuki', seed: 91, seconds: 60, out: O('kid'), query: 'player=yuki' + (hasLearn ? '&src=learn' : ''), bursts: false, prefer: ['again'],
      overrides: { coef: { sure: 0.3, easy: 0.35, core: 0.4, hard: 0.5 }, err: { sure: 0.1, easy: 0.15, core: 0.25, hard: 0.35 }, onesFirst: 0.3, distract: { p: 0, ms: [0, 0] } } }),
    play(base, { page, persona: 'mash', player: 'aoi', seed: 92, seconds: 25, out: O('mash'), query: 'player=aoi', bursts: false, prefer: [] }),
  ]);
  {
    const cor = kid.run.events.filter((e) => e.type === 'correct');
    const gFirst = cor.filter((e) => e.misses === 0).length;
    const softEv = (kid.run.eventCounts.order || 0);
    check('pad', `間違えながら解く（${hasLearn ? '本物の KG.Learn の出題' : '見本'}）：ボットとゲームの数が一致。order は「数えないミス」、2回ミスしたら答えを写す`,
      kid.A.solved >= 8 && kid.A.solved === cor.length && kid.A.firstTry === gFirst && kid.A.misses === (kid.run.totals.miss || 0) && kid.A.softMisses >= softEv && !kid.A.anomalies.dropped && !kid.A.anomalies['unexpected-miss'] && !kid.A.anomalies['mis-hit'],
      `解いた ${kid.A.solved}/${cor.length}  初回正解 ${kid.A.firstTry}/${gFirst}  ミス ${kid.A.misses}/${kid.run.totals.miss || 0}  数えないミス ${kid.A.softMisses}（order イベント ${softEv}）  答え表示 ${kid.A.revealed}  無視された ${kid.run.problems.reduce((a, p) => a + (p.blockedTaps || 0) + (p.ignoredTaps || 0), 0)}  ${Object.keys(kid.A.anomalies).map((k) => `${k}×${kid.A.anomalies[k]}`).join(' ')}`);
    const keyTaps = mash.run.taps.filter((t) => t.key != null).length;
    check('pad', 'でたらめ連打（2本指・なぞり・2度押し）でも、拡大・スクロール・選択・エラーが起きない', keyTaps >= 60 && Math.abs(mash.A.maxScale - 1) < 0.01 && mash.A.maxScroll <= 1 && mash.run.errors.length === 0 && !mash.A.anomalies['text-selected'],
      `キーに届いたタップ ${keyTaps}  scale ${mash.A.maxScale}  scroll ${mash.A.maxScroll}  エラー ${mash.run.errors.length}  ゲームの miss ${mash.run.totals.miss || 0}`);
  }
}

// ---------------------------------------------------------------- 要約の指標
// 中身の分かっている記録を作って集計にかけ、数え方を確かめる（ブラウザなし）
function syntheticRun() {
  const P = [], O = [], inputs = [], events = [];
  let T = 1000;
  const scenes = [{ scene: 'title', from: 0, to: 1000 }, { scene: 'play', from: 1000, to: 0 }];
  const push = (from, to, state) => { if (to > from) inputs.push({ from, to, scene: 'play', state }); };
  push(T, T + 400, 'gap');   // 場面の入り
  T += 400;
  for (let i = 0; i < 20; i++) {
    const kind = i === 12 ? 'missed-then-solved' : i === 13 ? 'missed-left' : i === 14 ? 'replaced' : 'first';
    const skill = i < 9 ? 's1' : i % 2 ? 's2' : 's3';
    const p = {
      key: 'k' + i, text: 'k' + i, tier: i < 5 ? 'easy' : 'core', skill, review: false, nKeys: 2, timed: false, scene: 'play', shownT: T, seenLagMs: 5,
      targetMs: 2000, targetSrc: 'skills', skillGrade: 2, gradeGap: 0, seenBefore: 0, planThinkMs: 1800, distractMs: 0,
      thinkMs: 1800, totalMs: 2200, misses: 0, softMisses: 0, missKinds: [], missT: [], revealed: false, blockedMs: 0, drops: 0, taps: 2, outcome: 'solved',
    };
    O.push({ key: p.key, text: p.text, tier: p.tier, skill, review: false, nKeys: 2, timed: false, shownT: T, seenT: T + 5, scene: 'play' });
    events.push({ type: 'problem', key: p.key, _t: T });
    let t = T;
    if (kind === 'missed-then-solved' || kind === 'missed-left') {
      // ミス → 350ms 打てない → 打てる
      push(t, t + 1800, 'open'); t += 1800;
      p.misses = 1; p.missKinds = ['wrong']; p.missT = [t];
      events.push({ type: 'miss', _t: t });
      push(t, t + 350, 'blocked'); t += 350;
      if (kind === 'missed-left') { push(t, t + 500, 'open'); t += 500; p.outcome = 'left'; p.thinkMs = 1800; p.totalMs = null; p.endT = t; }
      else { push(t, t + 1500, 'open'); t += 1500; p.totalMs = t - T; p.endT = t; }
    } else if (kind === 'replaced') {
      push(t, t + 900, 'open'); t += 900; p.outcome = 'replaced'; p.thinkMs = null; p.totalMs = null; p.endT = t;
    } else if (i === 3) {
      // 問題の途中で 600ms 打てない
      push(t, t + 1000, 'open'); push(t + 1000, t + 1600, 'blocked'); push(t + 1600, t + 2800, 'open'); t += 2800; p.totalMs = 2800; p.thinkMs = 1000; p.blockedMs = 0; p.endT = t;
    } else {
      push(t, t + 2200, 'open'); t += 2200; p.endT = t;
    }
    if (p.outcome === 'solved') {
      const rank = p.misses ? null : i < 10 ? 'S' : i < 16 ? 'A' : 'B';
      events.push({ type: 'correct', key: p.key, misses: p.misses, rank, _t: t });
      const levelup = i === 7;
      if (levelup) events.push({ type: 'levelup', level: 2, _t: t + 1 });
      const gap = levelup ? 1500 : 300;
      push(t, t + gap, 'gap'); t += gap;   // 正解のあと（levelup のときは長い）
    }
    P.push(p);
    T = t;
  }
  scenes[1].to = T;
  scenes.push({ scene: 'result', from: T, to: T + 200 }, { scene: 'play', from: T + 200, to: T + 1200 });
  const lv = events.find((e) => e.type === 'levelup')._t;
  const cT = events.filter((e) => e.type === 'correct')[2]._t;
  const eventCounts = {};
  for (const e of events) eventCounts[e.type] = (eventCounts[e.type] || 0) + 1;
  return {
    url: 'synthetic', game: 'synthetic', player: 'aoi', viewport: { name: 'ipad', width: 1180, height: 820, dpr: 1 }, startedAt: new Date(0).toISOString(), durationMs: T + 1200,
    problems: P, observed: O, scenes, inputs, events, eventCounts, totals: {}, samples: [], taps: [], acts: [{ T: 500, name: 'start', scene: 'title' }], shots: [{ T: 30000 }], bursts: [],
    // 結果の画面に変わった直後に押して、0.2 秒後には次の回が始まっている
    anomalies: [{ type: 'stale-tap', T: T + 30, tapT: T + 20, at: 'result', act: 'retry', scene: 'result' }],
    errors: [], hook: {}, audits: {}, combo: { max: 0, streaks: [], series: [] }, timing: [], late: [], tapLat: [], inputLat: [], pressProbe: { n: 0 },
    longFrames: [{ T: lv + 20, ms: 95 }, { T: cT + 4, ms: 41 }, { T: 30010, ms: 60 }, { T: 45000, ms: 36 }],
    bot: { taps: 40, rollovers: 0, tapLatMs: 10, pollRttMs: 3 }, persona: { id: 'aoi', label: 'test', seed: 1 },
  };
}

async function reportChecks(base, outRoot) {
  console.log('\n# 要約の指標（数え方の確認）');
  {
    const run = syntheticRun();
    const rep = bot.report(run, { out: path.join(outRoot, 'synthetic') });
    const A = rep.analysis;
    // 20 問：初回正解 17、ミスして解いた 1、ミスしたまま終わった 1、答えを出す前に入れ替わった 1
    check('report', '初回正答率の分母は「答えを出した問題」（解いた＋ミスしたまま終わった）。入れ替わっただけの問題は数えない', A.solved === 18 && A.firstTry === 17 && A.decided === 19 && near(A.acc, 17 / 19, 1e-9) && A.missedUnsolved === 1, `解いた ${A.solved}  初回正解 ${A.firstTry}  分母 ${A.decided}  正答率 ${f(A.acc * 100, 1)}%`);
    check('report', '連続正解の長さの分布', A.streaks.list.join() === '12,5' && A.streaks.max === 12 && A.streaks.hist['11-20'] === 1 && A.streaks.hist['4-6'] === 1, `長さ ${A.streaks.list.join(' ')}  分布 ${JSON.stringify(A.streaks.hist)}`);
    check('report', '直近10問の正答率の推移（ミスが2問続いた所で 80% まで落ちる）', A.rolling && near(A.rolling.min, 0.8, 1e-9) && A.rolling.minAt === 14 && A.rolling.n === 10, A.rolling ? `最低 ${A.rolling.min * 100}%（${A.rolling.minAt} 問目）  推移 ${A.rolling.series.join(' ')}` : 'なし');
    check('report', '同じスキルが続いた最長数と、その気づき', A.variety.skillRun.n === 9 && A.variety.skillRun.v === 's1' && A.variety.tierRun.n === 15 && A.hints.some((h) => /同じスキル（s1）が 9 問続いた/.test(h)), `スキル ${A.variety.skillRun.n} 問（${A.variety.skillRun.v}）  tier ${A.variety.tierRun.n} 問（${A.variety.tierRun.v}）`);
    check('report', '1問ごとの速さランクの分布（correct イベントの rank）', A.ranks && A.ranks.counts.S === 10 && A.ranks.counts.A === 3 && A.ranks.counts.B === 4 && A.ranks.counts['-'] === 1 && A.ranks.ranked === 17, A.ranks ? JSON.stringify(A.ranks.counts) : 'なし');
    const by = {};
    for (const b of A.blockedBy) by[b.cause] = b;
    check('report', '入力できない時間の内訳（正解のあと・ミスのあと・イベント・場面の入り・問題の途中）',
      by['正解のあと'] && by['正解のあと'].n === 17 && by['ミスのあと'] && by['ミスのあと'].n === 2 && by['イベント levelup'] && by['イベント levelup'].n === 1 && by['イベント levelup'].max === 1500
      && by['場面の入り'] && by['場面の入り'].n === 1 && by['問題の途中'] && by['問題の途中'].n === 1 && by['問題の途中'].max === 600,
      A.blockedBy.map((b) => `${b.cause} ${b.n}回 最長${b.max}ms`).join(' / '));
    const lf = {};
    for (const b of A.longFrames.by) lf[b.what] = b.n;
    check('report', 'fps の落ち込みと、そのときのイベント（levelup / correct / ボットの撮影 / なし）', lf.levelup === 1 && lf.correct === 1 && lf['(ボットの撮影)'] === 1 && lf['(イベントなし)'] === 1 && A.longFrames.worst[0].what === 'levelup' && A.longFrames.over50 === 2, A.longFrames.by.map((b) => `${b.what}×${b.n}`).join(' '));
    check('report', '場面が変わった直後のタップがボタンに当たり、押されてしまった回数', A.staleTapPressed === 1 && A.hints.some((h) => /押されてしまった 1 回/.test(h)), `押されてしまった ${A.staleTapPressed}`);
    check('report', 'ボタンを押してから次の問題が出るまで', A.actLead.start && A.actLead.start[0] === 900, JSON.stringify(A.actLead));
    const files = ['summary.txt', 'problems.txt', 'timeline.txt', 'run.json'].map((n) => path.join(outRoot, 'synthetic', n));
    const tl = fs.existsSync(files[2]) ? fs.readFileSync(files[2], 'utf8') : '';
    const pt = fs.existsSync(files[1]) ? fs.readFileSync(files[1], 'utf8') : '';
    check('report', 'problems.txt（1問1行）と timeline.txt（起きたことを時刻順）を書く', files.every((x) => fs.existsSync(x)) && pt.trim().split('\n').length === 21 && /levelup/.test(tl) && /長いフレーム 95ms/.test(tl) && /場面 result/.test(tl), `problems ${pt.trim().split('\n').length - 1} 行  timeline ${tl.trim().split('\n').length} 行`);
  }
  // 速さランク S の気づき：流暢の目安より遅い子（考えた時間÷目安の中央値 > 1.0）なのに S が 55% を超える／20% を切る、のときだけ出す
  {
    const reS = /速さランク S が/;
    const mk = (targetMs, nS) => {
      const run = syntheticRun();
      for (const p of run.problems) p.targetMs = targetMs;
      let k = 0;
      for (const e of run.events) if (e.type === 'correct' && e.rank != null) e.rank = k++ < nS ? 'S' : 'A';
      const rep = bot.report(run, {});
      return { ratio: rep.analysis.ratio, share: rep.analysis.ranks.counts.S ? rep.analysis.ranks.counts.S / rep.analysis.ranks.ranked : 0, hint: rep.analysis.hints.filter((h) => reS.test(h)), text: rep.text };
    };
    const fastMany = mk(2000, 15), slowMany = mk(1200, 12), slowMid = mk(1200, 9), slowOk = mk(1200, 6), slowFew = mk(1200, 2), fastFew = mk(2000, 2), edge = mk(1800, 15);
    const show = (x) => `÷目安 ${f(x.ratio)} で S ${Math.round(x.share * 100)}% → ${x.hint.length ? '出る' : '出ない'}`;
    check('report', 'S の気づき：目安より速い子（÷目安 0.9）は、S が 88% でも 12% でも出さない（速く解ける問題は S が続いてよい）', fastMany.hint.length === 0 && fastFew.hint.length === 0 && near(fastMany.ratio, 0.9, 1e-9), `${show(fastMany)} / ${show(fastFew)}`);
    check('report', 'S の気づき：目安より遅い子（÷目安 1.5）で S が 55% を超えると出る（71%）。53%・35% では出ない', slowMany.hint.length === 1 && /55% を超えている/.test(slowMany.hint[0]) && /1\.50 倍/.test(slowMany.hint[0]) && slowMid.hint.length === 0 && slowOk.hint.length === 0,
      `${show(slowMany)} / ${show(slowMid)} / ${show(slowOk)}  ${slowMany.hint[0] || ''}`);
    check('report', 'S の気づき：目安より遅い子で S が 20% を切ると出る（12%）。÷目安がちょうど 1.0 のときは出さない', slowFew.hint.length === 1 && /20% を切っている/.test(slowFew.hint[0]) && edge.hint.length === 0 && near(edge.ratio, 1.0, 1e-9), `${show(slowFew)} / ${show(edge)}  ${slowFew.hint[0] || ''}`);
    check('report', 'S の行の説明は「流暢の目安より遅い問題では 3〜4 割。速く解ける問題は続いてよい」', /流暢の目安より遅い問題では S が 3〜4 割/.test(fastMany.text) && !/設計の目安は 3〜4 割/.test(slowMany.text + slowMany.hint.join()));
  }
  // プレイごとの表（result イベント）・分数の打ち方のまちがい・音の primed の行
  {
    const run = syntheticRun();
    // 20 問を 2 プレイに分ける：10 問目のあとと、最後。3 プレイ目は途中で終わった
    const endOf = (i) => run.problems[i].endT + 100;
    const T1 = endOf(9), T2 = endOf(19);
    run.events.push({ type: 'result', n: 10, ok: 10, miss: 0, stars: 800, avgMs: 2260, sec: 26, _t: T1 }, { type: 'result', n: 10, ok: 8, miss: 2, score: 950, avgMs: 2400, _t: T2 });
    run.problems.push(Object.assign({}, run.problems[0], { key: 'late', shownT: T2 + 400, endT: T2 + 900, outcome: 'open', totalMs: null }));
    run.observed.push({ key: 'late', text: 'late', tier: 'easy', skill: 's1', review: false, nKeys: 2, timed: false, shownT: T2 + 400, seenT: T2 + 405, scene: 'play' });
    run.problems[1].formErr = { kind: 'numFirst', result: 'forgiven' }; run.problems[1].softMisses = 1; run.problems[1].missKinds = ['soft'];
    run.problems[2].formErr = { kind: 'noSlash', result: 'forgiven' }; run.problems[2].softMisses = 1; run.problems[2].missKinds = ['soft'];
    run.taps = [{ T: 500, key: null, act: 'start', snd: 180 }, { T: 3000, key: '5', act: null, snd: 12 }, { T: 3400, key: '6', act: null, snd: 9 }];
    run.samples = [{ T: 5000, scene: 'play', stats: null, perf: null, frames: null, scale: 1, scroll: 0, audio: { starts: 40, notRunning: 0, primed: 3, pending: 0, states: ['running'], engine: { state: 'running', primed: 2, purged: 0, ignored: 0 } } }];
    const out = path.join(outRoot, 'plays');
    const rep = bot.report(run, { out });
    const A = rep.analysis, P = A.plays || [];
    check('report', 'プレイごと：result イベント1つが1行。問題数・正答率・スコア・1問の秒数はゲームの申告、S の割合はその回の correct の rank、長さは1問目から result まで',
      P.length === 3 && P[0].done && P[0].n === 10 && P[0].ok === 10 && P[0].acc === 1 && P[0].score === 800 && P[0].avgMs === 2260 && P[0].s === 10 && P[0].ranked === 10 && near(P[0].lenMs, T1 - run.problems[0].shownT, 1)
      && P[1].n === 10 && near(P[1].acc, 0.8, 1e-9) && P[1].score === 950 && P[1].s === 0 && P[1].ranked === 7 && near(P[1].lenMs, T2 - run.problems[10].shownT, 1) && P[2].done === false && P[2].n === 1 && P[2].score === null && near(P[2].lenMs, run.durationMs - (T2 + 400), 1),
      P.map((r) => `${r.done ? '' : '途中 '}${r.n}問 ${r.acc != null ? Math.round(r.acc * 100) + '%' : '-'} S ${r.s}/${r.ranked} ${r.avgMs != null ? Math.round(r.avgMs) : '-'}ms スコア ${r.score} 長さ ${r.lenMs != null ? Math.round(r.lenMs) : '-'}ms`).join(' | '));
    const pf = path.join(out, 'plays.txt');
    const table = fs.existsSync(pf) ? fs.readFileSync(pf, 'utf8') : '';
    check('report', 'プレイごとの表を summary.txt（「プレイごと」の節）と plays.txt に書く', /--- プレイごと/.test(rep.text) && /#1\s+10\s+100%（10\/10）\s+100%（10\/10）\s+2\.26s\s+800\s/.test(rep.text) && /#2\s+10\s+80%（8\/10）\s+0%（0\/7）\s+2\.40s\s+950\s/.test(table) && /途中\s+1\s/.test(table) && !/Infinity|NaN/.test(table) && table.trim().split('\n').length === 5,
      table.trim().split('\n').slice(1, 4).map((l) => l.trim().replace(/\s+/g, ' ')).join(' | '));
    {
      // 最後の result のあとに問題は出ているが（ゲームBは結果の画面に次の回の1問目を出す）、ボットは1問も取り組んでいない：「途中」の行にしない
      const run3 = syntheticRun();
      const Tend = run3.problems[19].endT + 100;
      run3.events.push({ type: 'result', n: 20, ok: 18, miss: 2, score: 1200, avgMs: 2300, _t: Tend });
      run3.observed.push({ key: 'next-first', text: 'next', tier: 'sure', skill: 's1', review: false, nKeys: 2, timed: false, shownT: Tend + 300, seenT: Tend + 305, scene: 'result' });
      const P3 = bot.analyze(run3).plays || [];
      check('report', 'プレイごと：最後の result のあとに問題が出ているだけ（ボットは取り組んでいない）なら、0 問の「途中」の行を付けない', P3.length === 1 && P3[0].done && P3[0].n === 20, P3.map((r) => `${r.done ? '' : '途中 '}${r.n}問`).join(' | '));
    }
    check('report', '分数の打ち方のまちがいは「数えないミス」。要約に「ミスにされなかった／された」の行が出て、初回正答率は下がらない', A.formErr.forgiven === 2 && A.formErr.counted === 0 && A.formErr.numFirst === 1 && A.formErr.noSlash === 1 && A.softMisses === 2 && A.misses === 2 && A.firstTry === 17
      && /分数の打ち方をまちがえた 2 問（分子から打った 1 \/ 「分の」を押し忘れた 1）: ミスにされなかった 2 \/ ミスにされた 0/.test(rep.text) && !A.hints.some((h) => /分数の打ち方のまちがい/.test(h)),
      `forgiven ${A.formErr.forgiven} counted ${A.formErr.counted}  数えないミス ${A.softMisses}  ミス ${A.misses}  初回正解 ${A.firstTry}`);
    run.problems[2].formErr = { kind: 'noSlash', result: 'counted' };
    const rep2 = bot.report(run, {});
    check('report', '分数の打ち方のまちがいがミスに数えられたら、! の気づきに出る', rep2.analysis.formErr.counted === 1 && rep2.analysis.hints.some((h) => /^!.*分数の打ち方のまちがい.*ミスに数えられた 1 問/.test(h)), rep2.analysis.hints.filter((h) => /分数の打ち方/.test(h)).join(' / '));
    check('report', '音：要約に「解除の瞬間に鳴った数（primed）」の行と、「最初のタップの発音までの時間は解除待ちを含む」の説明が出る',
      A.audio.primed === 3 && /解除の瞬間に鳴った数（primed）: 3 回/.test(rep.text) && /KG\.Audio の申告: 予約 2 声 \/ 捨てた 0 声/.test(rep.text) && A.audio.firstSnd && A.audio.firstSnd.ms === 180
      && /最初に音が出たタップ（t=0\.5s、ボタン start）: 押してから 180\.0ms/.test(rep.text) && /最初のタップの発音までの時間は、音の解除待ち（指が離れるまで）を含む/.test(rep.text),
      (rep.text.split('\n').filter((l) => /primed|最初に音が出た/.test(l)).map((l) => l.trim().slice(0, 90)).join(' | ')));
  }
  // 実走：同じスキルだけを出し、レベルアップのたびに 90ms 固まる stub
  {
    const r = await play(base, { persona: 'fast', player: 'aoi', seed: 95, seconds: 40, out: path.join(outRoot, 'mono'), query: 'dur=100000&seed=61&gap=150&mono=1&jankon=levelup', bursts: false });
    const A = r.A;
    const lv = r.run.eventCounts.levelup || 0;
    const hit = A.longFrames.by.find((b) => b.what === 'levelup');
    check('report', '実走（mono=1）：同じスキルが最後まで続いたことを数え、気づきに出す', A.variety.skillRun.n === A.shown && A.shown >= 12 && A.hints.some((h) => /同じスキル/.test(h)), `出た問題 ${A.shown}  同じスキルの最長 ${A.variety.skillRun.n}（${A.variety.skillRun.v}）`);
    check('report', '実走（jankon=levelup）：長いフレームを、直前の levelup と結びつける', lv >= 2 && hit && hit.n >= lv - 1 && hit.max >= 80, `levelup ${lv} 回  長いフレーム ${A.longFrames.by.map((b) => `${b.what}×${b.n}(最長${Math.round(b.max)}ms)`).join(' ')}`);
    const cor = r.run.events.filter((e) => e.type === 'correct');
    check('report', '実走：ランクの分布がゲームの correct イベントと合う。内訳の「正解のあと」が正解の数と合う', A.ranks && A.ranks.n === cor.length && (A.ranks.counts.S || 0) === cor.filter((e) => e.rank === 'S').length
      && Math.abs((A.blockedBy.find((b) => b.cause === '正解のあと') || { n: 0 }).n + (A.blockedBy.find((b) => b.cause === 'イベント levelup') || { n: 0 }).n - cor.length) <= 1,
      `rank ${A.ranks ? JSON.stringify(A.ranks.counts) : '-'}  内訳 ${A.blockedBy.map((b) => `${b.cause} ${b.n}回`).join(' / ')}  正解 ${cor.length}`);
  }
}

// ---------------------------------------------------------------- 音の観測（lib/inpage.js のプローブ）
// 最初のタップの音は、解除待ちで予約されて、解除の瞬間に鳴る（shared/audio.js の冒頭）。これを「AudioContext が止まったまま
// （鳴っていない）」と数えないこと、本当に止まったままの発音は今までどおり数えることを確かめる。
// 相手は dev/pad-demo.html（本物の KG.Audio）。押すのは本物のタッチ。iPad のまねとして、AudioContext の resume() を
// 「指を離したイベントの中でしか効かない」ように差し替える（Chromium は page.evaluate をユーザー操作とみなすので、そのままでは
// 指が触れた時点でもう鳴らせてしまう）。
async function audioProbeChecks(base, outRoot) {
  console.log('\n# 音の観測（解除待ちで予約した音を「鳴っていない」と数えない）');
  // 1) 要約の数え方：「鳴っていない」と出すのは notRunning だけ
  {
    const mk = (audio) => {
      const run = syntheticRun();
      run.samples = [{ T: 5000, scene: 'play', stats: null, perf: null, frames: null, scale: 1, scroll: 0, audio }];
      return bot.report(run, {});
    };
    const ok = mk({ starts: 40, notRunning: 0, primed: 3, pending: 0, states: ['running'], engine: { state: 'running', primed: 2, purged: 0, ignored: 0 } });
    const ng = mk({ starts: 40, notRunning: 3, primed: 0, pending: 0, states: ['suspended'], engine: { state: 'suspended', primed: 2, purged: 2, ignored: 5 } });
    const re = /AudioContext が止まったまま/;
    check('report', '音：解除待ちで予約して解除の瞬間に鳴った音（primed）だけなら、「止まったまま」の気づきも要約の ! も出ない', ok.analysis.audio.notRunning === 0 && !ok.analysis.hints.some((h) => re.test(h)) && !re.test(ok.text) && /発音 40 回/.test(ok.text), `気づき ${ok.analysis.hints.filter((h) => re.test(h)).length} 件`);
    check('report', '音：止まったまま動きださなかった発音（notRunning）は、今までどおり ! で出る', ng.analysis.audio.notRunning === 3 && ng.analysis.hints.some((h) => re.test(h) && /3 回/.test(h)) && /うち 3 回は AudioContext が止まったまま/.test(ng.text), ng.analysis.hints.filter((h) => re.test(h)).join(' / '));
  }
  const root = path.join(__dirname, '..', '..');
  if (!fs.existsSync(path.join(root, 'dev/pad-demo.html')) || !fs.existsSync(path.join(root, 'shared/audio.js'))) {
    console.log('  (dev/pad-demo.html か shared/audio.js が無いので、実走は飛ばす)');
    return;
  }
  // 2) 実走。mode = 'gesture'（指を離したら解除される＝ iPad の最初のタップ）／'never'（解除されない＝本当に鳴らない）
  const live = async (mode) => {
    const s = await bot.launch({ viewport: 'ipad', player: 'yuki', out: path.join(outRoot, 'audio-' + mode), bursts: false, shotEvery: 0 });
    const page = s.page;
    await s.goto(base + 'dev/pad-demo.html?player=yuki');
    await page.waitForFunction(() => window.KG && window.KG.Audio && window.__KG && window.__kgBot);
    await bot.tapAct(page, 'start', { wait: 3000 });           // ここで AudioContext ができる
    await page.waitForFunction(() => window.__KG.state().accepting && window.KG.Audio.ready, null, { timeout: 3000 });
    await bot.sleep(500);
    const info = () => page.evaluate(() => window.__kgBot.audioInfo());
    const a0 = await info();
    // 音を止めて、resume() を差し替える
    await page.evaluate(async (m) => {
      const x = window.__kgBot.audio.ctxs.filter((c) => c.state !== 'closed').pop();
      const real = x.resume.bind(x);
      window.__resumeMode = m;
      x.resume = () => (window.__resumeMode === 'gesture' && window.event && /^(touchend|pointerup|click)$/.test(window.event.type) ? real() : new Promise(() => {}));
      await x.suspend();
    }, mode);
    await bot.sleep(350);                                      // エンジンが自分で試す resume（0.25 秒後）も効かない
    const stuck = await page.evaluate(() => window.KG.Audio.ready);
    const key = await page.evaluate(() => { const st = window.__KG.state(); const k = st.problem.keys[st.typed]; const r = document.querySelector('[data-kg-key="' + k + '"]').getBoundingClientRect(); return { k, x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.touchscreen.tap(key.x, key.y);                  // 本物のタッチで、いま打つべきキーを押す（pointerdown で音を頼む）
    await bot.sleep(mode === 'never' ? 1300 : 400);
    const a1 = await info();
    const typed = await page.evaluate(() => window.__KG.state().typed + window.__KG.state().stats.n);
    const run = await s.finish();
    const rep = bot.report(run, {});
    return { a0, a1, stuck, typed, rep, last: run.samples.length ? run.samples[run.samples.length - 1].audio : null, snd: run.taps.filter((t) => t.key != null).map((t) => t.snd) };
  };
  const re = /AudioContext が止まったまま/;
  {
    const r = await live('gesture');
    const d = { primed: r.a1.primed - r.a0.primed, notRunning: r.a1.notRunning - r.a0.notRunning, eng: r.a1.engine ? r.a1.engine.primed - r.a0.engine.primed : null, purged: r.a1.engine ? r.a1.engine.purged - r.a0.engine.purged : null };
    check('report', '音・実走：指が触れた時点では鳴らせない（suspended）→ 解除待ちで予約 → 指を離して解除、の音を「解除の瞬間に鳴った」（primed）と数える。「止まったまま」は 0',
      r.stuck === false && r.typed >= 1 && d.primed >= 1 && d.notRunning === 0 && r.a1.pending === 0 && r.a1.states.indexOf('running') >= 0,
      `予約して鳴った +${d.primed}  止まったまま +${d.notRunning}  行き先まち ${r.a1.pending}  状態 ${r.a1.states.join(',')}`);
    check('report', '音・実走：エンジンの申告（KG.Audio.stats() の primed / purged）とも合う（予約した声 1 以上・捨てた声 0）', d.eng >= 1 && d.purged === 0 && r.a1.engine.state === 'running', `KG.Audio: 予約 +${d.eng} 声  捨てた +${d.purged} 声`);
    check('report', '音・実走：要約に「AudioContext が止まったまま」が出ない。その1打の「押してから発音まで」は、解除までの待ちを含む（0 より大きく 0.5 秒未満）',
      r.rep.analysis.audio && r.rep.analysis.audio.notRunning === 0 && !r.rep.analysis.hints.some((h) => re.test(h)) && !re.test(r.rep.text) && r.snd.length === 1 && r.snd[0] > 0 && r.snd[0] < 500,
      `notRunning ${r.rep.analysis.audio ? r.rep.analysis.audio.notRunning : '-'}  押してから発音まで ${r.snd.join(' ')}ms`);
  }
  {
    const r = await live('never');
    const d = { primed: r.a1.primed - r.a0.primed, notRunning: r.a1.notRunning - r.a0.notRunning, purged: r.a1.engine ? r.a1.engine.purged - r.a0.engine.purged : null };
    check('report', '音・実走：解除されないまま（0.9 秒）の発音は、今までどおり「止まったまま（鳴っていない）」と数え、要約の ! に出る',
      r.stuck === false && d.primed === 0 && d.notRunning >= 1 && r.a1.pending === 0 && r.rep.analysis.audio.notRunning >= 1 && r.rep.analysis.hints.some((h) => re.test(h)) && r.snd.every((x) => x == null),
      `予約して鳴った +${d.primed}  止まったまま +${d.notRunning}  KG.Audio が捨てた声 +${d.purged}  気づき: ${r.rep.analysis.hints.filter((h) => re.test(h)).join(' / ')}`);
    check('report', '音・実走：そのとき、エンジンの申告でも捨てた声（purged）が増えている', d.purged >= 1, `捨てた +${d.purged} 声`);
  }
  // 3) オフライン描画（KG.Audio.render）の発音は、スピーカーから出る音ではないので数えない
  {
    const s = await bot.launch({ viewport: 'ipad', player: 'yuki' });
    await s.goto(base + 'dev/pad-demo.html?player=yuki');
    await s.page.waitForFunction(() => window.KG && window.KG.Audio && window.__kgBot);
    const r = await s.page.evaluate(async () => {
      const a = window.__kgBot.audioInfo();
      const buf = await window.KG.Audio.render({ dur: 0.3 }, () => { window.KG.Audio.tone({ freq: 440 }); window.KG.Audio.tone({ freq: 660, delay: 0.1 }); });
      const b = window.__kgBot.audioInfo();
      return { len: buf.length, starts: b.starts - a.starts, notRunning: b.notRunning - a.notRunning, pending: b.pending, ctxs: b.states.length - a.states.length };
    });
    await s.finish();
    check('report', '音：オフライン描画（KG.Audio.render）の中の発音は数えない（止まったまま、とも数えない）', r.len > 0 && r.starts === 0 && r.notRunning === 0 && r.pending === 0 && r.ctxs === 0, JSON.stringify(r));
  }
}

// ---------------------------------------------------------------- サーバ
// ---------------------------------------------------------------- 分数の打ち方のまちがい（本物の判定で）
// 相手は dev/pad-demo.html（本物の KG.Judge）。ボットが「分子から打つ」「『分の』を押し忘れる」と、判定は 'form'（ミスに数えない）を返す。
// ボットがそれを「数えないミス」に数え、「取りこぼし」「想定外のミス」にしないこと、ゲームの数と合うことを確かめる
async function formChecks(base, outRoot) {
  console.log('\n# 分数の打ち方のまちがい（本物の判定：dev/pad-demo.html）');
  const root = path.join(__dirname, '..', '..');
  if (!fs.existsSync(path.join(root, 'dev/pad-demo.html')) || !fs.existsSync(path.join(root, 'shared/pad.js'))) {
    console.log('  (dev/pad-demo.html か shared/pad.js が無いので飛ばす)');
    return;
  }
  const page = 'dev/pad-demo.html';
  const noErr = { err: { sure: 0, easy: 0, core: 0, hard: 0 }, slip: 0, onesFirst: 0, distract: { p: 0, ms: [0, 0] } };
  const anom = (r) => Object.keys(r.A.anomalies).map((k) => `${k}×${r.A.anomalies[k]}`).join(' ') || 'なし';
  const badOf = (r) => BAD.concat(['no-confirm', 'stuck']).filter((k) => r.A.anomalies[k]);
  // 1) 答えは必ず合っていて、打ち方だけを 4 割ずつまちがえる子。分数ばかりの5問（?set=form）をくり返す
  const [a, b, c] = await Promise.all([
    play(base, { page, persona: 'yuki', player: 'yuki', seed: 31, seconds: 50, out: path.join(outRoot, 'form'), query: 'player=yuki&set=form', bursts: false, prefer: ['again'],
      overrides: Object.assign({}, noErr, { coef: { sure: 0.3, easy: 0.3, core: 0.3, hard: 0.3 }, fracForm: { numFirst: 0.4, noSlash: 0.4 } }) }),
    // 2) 誤答もする子（分数の答えでは、ちがう数字が「約分前の分母の途中」として受理されることがある）。固まったときの助けつき
    play(base, { page, persona: 'yuki', player: 'yuki', seed: 32, seconds: 55, out: path.join(outRoot, 'form-err'), query: 'player=yuki&set=form&assist=2500&reveal=6000', bursts: false, prefer: ['again'],
      overrides: { coef: { sure: 0.3, easy: 0.3, core: 0.3, hard: 0.3 }, err: { sure: 0.45, easy: 0.45, core: 0.45, hard: 0.45 }, slip: 0.04, onesFirst: 0, distract: { p: 0, ms: [0, 0] }, fracForm: { numFirst: 0.15, noSlash: 0.15 } } }),
    // 3) 指がすべる子（となりのキーを押す。「分の」のかわりに数字を押すと、約分前の2けたの分母に見えて受理される → 案内「分の」に従う）
    play(base, { page, persona: 'yuki', player: 'yuki', seed: 32, seconds: 55, out: path.join(outRoot, 'form-slip'), query: 'player=yuki&set=form&assist=2500&reveal=6000', bursts: false, prefer: ['again'],
      overrides: { coef: { sure: 0.3, easy: 0.3, core: 0.3, hard: 0.3 }, err: { sure: 0.3, easy: 0.3, core: 0.3, hard: 0.3 }, slip: 0.12, onesFirst: 0, distract: { p: 0, ms: [0, 0] }, fracForm: { numFirst: 0.1, noSlash: 0.1 } } }),
  ]);
  {
    const formEv = a.run.events.filter((e) => e.type === 'form');
    const by = (re) => formEv.filter((e) => re.test(e.reason)).length;
    const F = a.A.formErr;
    const cor = a.run.events.filter((e) => e.type === 'correct');
    check('form', '打ち方だけまちがえる子：分子から（swap）と「分の」ぬけ（slash）の両方を通り、どちらも「数えないミス」。ミス・取りこぼし・想定外は 0',
      F.numFirst >= 2 && F.noSlash >= 2 && F.counted === 0 && F.forgiven === F.numFirst + F.noSlash && a.A.misses === 0 && (a.run.totals.miss || 0) === 0 && badOf(a).length === 0,
      `分子から ${F.numFirst}  「分の」ぬけ ${F.noSlash}  ミスにされた ${F.counted}  ボットのミス ${a.A.misses}／ゲームの miss ${a.run.totals.miss || 0}  異常 ${anom(a)}`);
    check('form', '打ち方だけまちがえる子：ゲームの form イベントの数（swap / slash）＝ボットの「数えないミス」の数。全部の問題を解き、初回正解に数える',
      formEv.length === a.A.softMisses && by(/swap/) === F.numFirst && by(/slash/) === F.noSlash && a.A.solved >= 10 && a.A.solved === cor.length && a.A.firstTry === a.A.solved && cor.every((e) => e.misses === 0),
      `form イベント ${formEv.length}（swap ${by(/swap/)} / slash ${by(/slash/)}）  数えないミス ${a.A.softMisses}  解いた ${a.A.solved}/${cor.length}  初回正解 ${a.A.firstTry}`);
    check('form', '要約に「分数の打ち方をまちがえた n 問：ミスにされなかった n」の行が出る', new RegExp(`分数の打ち方をまちがえた ${F.forgiven} 問.*ミスにされなかった ${F.forgiven} / ミスにされた 0`).test(a.text), (a.text.split('\n').find((l) => /分数の打ち方をまちがえた/.test(l)) || '').trim().slice(0, 110));
  }
  {
    const cor = b.run.events.filter((e) => e.type === 'correct');
    const gFirst = cor.filter((e) => e.misses === 0).length;
    const softEv = b.run.events.filter((e) => e.type === 'form' || e.type === 'order' || e.type === 'unreduced').length;
    check('form', '誤答もする子：ミスの数・解いた数・初回正解の数が、ゲームと合う。ちがう数字が受理されても「違うキーが受理された」「想定外のミス」にしない',
      b.A.solved >= 8 && b.A.solved === cor.length && b.A.firstTry === gFirst && b.A.misses >= 3 && b.A.misses === (b.run.totals.miss || 0) && b.A.softMisses === softEv && b.A.formErr.counted === 0 && badOf(b).length === 0,
      `解いた ${b.A.solved}/${cor.length}  初回正解 ${b.A.firstTry}/${gFirst}  ミス ${b.A.misses}/${b.run.totals.miss || 0}（${Object.keys(b.A.missKinds).map((k) => `${k} ${b.A.missKinds[k]}`).join(', ')}）  数えないミス ${b.A.softMisses}/${softEv}  打ち方 ${b.A.formErr.forgiven}  行き止まり ${b.A.deadEnd.n}  答え表示 ${b.A.revealed}  異常 ${anom(b)}`);
    const cor3 = c.run.events.filter((e) => e.type === 'correct');
    const soft3 = c.run.events.filter((e) => e.type === 'form' || e.type === 'order' || e.type === 'unreduced').length;
    const guided = c.run.problems.filter((p) => p.guided).length;
    check('form', '指がすべる子：受理されたままの入力に案内が出たら従い、行き止まりはゲームの助けを待つ。数はゲームと合い、取りこぼし・想定外・進めない問題は 0',
      c.A.solved >= 8 && c.A.solved === cor3.length && c.A.firstTry === cor3.filter((e) => e.misses === 0).length && c.A.misses === (c.run.totals.miss || 0) && c.A.softMisses === soft3 && c.A.formErr.counted === 0 && badOf(c).length === 0,
      `解いた ${c.A.solved}/${cor3.length}  初回正解 ${c.A.firstTry}/${cor3.filter((e) => e.misses === 0).length}  ミス ${c.A.misses}/${c.run.totals.miss || 0}（${Object.keys(c.A.missKinds).map((k) => `${k} ${c.A.missKinds[k]}`).join(', ')}）  数えないミス ${c.A.softMisses}/${soft3}  案内に従った ${guided} 問  行き止まり ${c.A.deadEnd.n}  答え表示 ${c.A.revealed}  異常 ${anom(c)}`);
    check('form', 'どの実行もコンソールエラー・フックの指摘なし', [a, b, c].every((r) => r.run.errors.length === 0 && Object.keys(r.run.hook).length === 0),
      a.run.errors.concat(b.run.errors, c.run.errors).map((e) => e.kind + ':' + e.text.slice(0, 80)).join(' / '));
  }
}

// ---------------------------------------------------------------- 助けの段（KG.Help）・わくを たたいて消す・なおし（KG.Naoshi）
async function helpChecks(base, outRoot) {
  console.log('\n# 助けの段（KG.Help）と なおし（KG.Naoshi）：lib/helppage.js のページで');
  // ---- 役の統計（ブラウザなし）
  {
    const N = 20000, target = 6000;
    for (const id of ['aoi_slow', 'yuki_slow']) {
      const p = makePersona(id, { seed: 5 }), h = DEFS[id].hint;
      let can = 0, press = 0, early = 0, faster = 0, wrong0 = 0, wrong1 = 0, more = 0;
      for (let i = 0; i < N; i++) {
        const plan = p.startProblem({ key: 'h' + i, keys: ['5', '6'], tier: 'core', targetMs: target });
        const at = p.planHint(plan);
        if (plan.thinkMs + plan.distractMs > h.after[1] + 1000) { can++; if (at != null) press++; }
        if (at != null && (at < h.after[0] || at + 1000 > plan.thinkMs + plan.distractMs)) early++;
        const r = p.afterHint({ level: 1, remainMs: 8000, attempt: plan.attempt });
        if (r.waitMs < 8000) faster++;
        if (plan.attempt.wrongAt >= 0) { wrong0++; if (r.attempt.wrongAt >= 0) wrong1++; }
        if (r.moreMs != null) more++;
      }
      check('help', `${id}：手が止まった問題の ${Math.round(h.press * 100)}% でヒントに手を伸ばす。読んだあとは速く・誤答は半分`,
        near(press / can, h.press, 0.02) && early === 0 && faster === N && near(wrong1 / wrong0, h.err, 0.03) && near(more / N, h.more, 0.02),
        `押す ${f(press / can * 100, 1)}%  読んだあとの誤答 ×${f(wrong1 / wrong0)}  もう1段 ${f(more / N * 100, 1)}%`);
    }
    const a = makePersona('aoi', { seed: 5 }), plan = a.startProblem({ key: 'z', keys: ['5', '6'], tier: 'hard', targetMs: 9000 });
    check('help', '速い子（aoi / yuki）はヒントを押さない・読まない', a.planHint(plan) === null && a.afterHint({ level: 1, remainMs: 5000, attempt: plan.attempt }) === null && !DEFS.yuki.hint);
  }
  const helppage = require('./lib/helppage');
  const setup = (s) => helppage.install(s.page, base);
  const page = '__help.html', calm = { slip: 0, onesFirst: 0, distract: { p: 0, ms: [0, 0] }, fracForm: { numFirst: 0, noSlash: 0 } };
  const anom = (r) => Object.keys(r.A.anomalies).map((k) => `${k}×${r.A.anomalies[k]}`).join(' ') || 'なし';
  const badOf = (r) => BAD.concat(['no-confirm', 'stuck']).filter((k) => r.A.anomalies[k]);
  const [a, b, c] = await Promise.all([
    // 1) 手が止まるたびにヒントを押す、おそい小5
    play(base, { page, setup, persona: 'yuki_slow', seed: 41, seconds: 55, out: path.join(outRoot, 'hint'), query: 'grade=5&set=fadd,inv,fred,add,sub&n=5&usual=4000', bursts: false,
      overrides: Object.assign({}, calm, { err: { sure: 0, easy: 0, core: 0, hard: 0 }, hint: { press: 1, after: [4500, 5500], read: [900, 1500], speed: 0.5, err: 0.5, more: 0.3 } }) }),
    // 2) 分数の数字をよくまちがえる子（ちがう数字が受理されたまま進む）→ わくを たたいて消す
    play(base, { page, setup, persona: 'yuki', seed: 42, seconds: 55, out: path.join(outRoot, 'erase'), query: 'grade=5&set=frac&n=5&usual=4000', bursts: false,
      overrides: Object.assign({}, calm, { coef: { sure: 0.3, easy: 0.3, core: 0.3, hard: 0.3 }, err: { sure: 0.7, easy: 0.7, core: 0.7, hard: 0.7 }, retryOk: 0.6, erase: { notice: 0.8, wait: [800, 1300] } }) }),
    // 3) まちがえて、結果の「なおす」から解き直す子
    play(base, { page, setup, persona: 'aoi', seed: 43, seconds: 55, out: path.join(outRoot, 'naoshi'), query: 'grade=2&set=kid&n=6&usual=3000', bursts: false, prefer: ['naoshi'],
      overrides: Object.assign({}, calm, { coef: { sure: 0.3, easy: 0.3, core: 0.3, hard: 0.3 }, err: { sure: 0.5, easy: 0.5, core: 0.5, hard: 0.5 } }) }),
  ]);
  const files = (n) => ['summary.txt', 'problems.txt', 'timeline.txt'].map((x) => fs.readFileSync(path.join(outRoot, n, x), 'utf8'));
  {
    const H = a.A.help, ev = a.run.events.filter((e) => e.type === 'help' && e.by === 'button').length, [s, p, t] = files('hint');
    check('help', '手が止まるたびにヒントを押す子：ボタンの回数がゲームの記録（help・by: button）と合い、考え方のあと自分で解く。進めない問題・取りこぼしは 0',
      H.press >= 3 && H.press === ev && H.idea >= 2 && H.done === H.ownSolved + H.copy && a.A.solved >= 4 && badOf(a).length === 0, `押した ${H.press}/${ev}  考え方まで ${H.idea}  1けたまで ${H.digit}  答えまで ${H.copy}  解いた ${a.A.solved}  異常 ${anom(a)}`);
    check('help', '要約・問題の一覧・時刻順の記録に、助けの段が出る', /助けの段: 見た問題 \d+.*ヒントボタン \d+ 回/.test(s) && /自分で解けた \d+%/.test(s) && /答えを写した \d+%/.test(s) && /助け1考え方\(ボタン\)/.test(p) && /ヒント押し1/.test(p) && /助け 1：考え方（ボタン/.test(t),
      (s.split('\n').find((l) => /助けの段/.test(l)) || '').slice(0, 110));
  }
  {
    const n = b.run.events.filter((e) => e.type === 'erase').length;
    check('help', '分数の打ちまちがい：答えのわくを たたいて消し、打ち直す。消した回数がゲームの記録と合う。行き止まりのまま進めなくなる問題は 0',
      n >= 1 && b.A.help.erases === n && b.run.problems.reduce((x, q) => x + (q.erases || 0), 0) === n && b.A.solved >= 6 && b.A.misses === (b.run.totals.miss || 0) && badOf(b).length === 0,
      `消した ${n}  案内 ${b.A.help.tell}  解いた ${b.A.solved}  ミス ${b.A.misses}/${b.run.totals.miss || 0}  行き止まり ${b.A.deadEnd.n}（${sec1(b.A.deadEnd.ms)}）  異常 ${anom(b)}`);
  }
  {
    const nao = c.run.events.filter((e) => e.type === 'naoshi'), cor = c.run.events.filter((e) => e.type === 'correct' && e.naoshi);
    check('help', 'なおし：結果の「なおす」を押し、本物のタッチで解き直して、結果にもどる', nao.length >= 1 && cor.length >= nao[0].solved && nao[0].asked >= 1 && !nao[0].quit && badOf(c).length === 0,
      `なおし ${nao.length} 回（1回目：${nao.length ? nao[0].solved + '/' + nao[0].asked : '-'}）  解いた ${c.A.solved}  異常 ${anom(c)}`);
  }
  check('help', 'どの実行もコンソールエラー・フックの指摘なし', [a, b, c].every((r) => r.run.errors.length === 0 && Object.keys(r.run.hook).length === 0),
    a.run.errors.concat(b.run.errors, c.run.errors).map((e) => e.kind + ':' + e.text.slice(0, 80)).join(' / ') + JSON.stringify([a.run.hook, b.run.hook, c.run.hook]).slice(0, 200));
}
const sec1 = (ms) => (ms / 1000).toFixed(1) + '秒';

// ---------------------------------------------------------------- 第9版：押さずに待つ子・もっと を押す子・数え方・直した式・待機の間
async function v9Checks(base, outRoot) {
  console.log('\n# 第9版：ヒントを押さずに待つ子（*_wait）・まちがえたら もっと を押す子（*_more）・数え方・直した式（echo）・待機の間（still）：lib/helppage.js のページで');
  {
    const N = 20000, w = makePersona('aoi_wait', { seed: 9 }), y = makePersona('yuki_wait', { seed: 9 }), m = makePersona('yuki_more', { seed: 9 }), a = makePersona('aoi', { seed: 9 });
    let stall = 0, hints = 0, wrong = 0, long = 0;
    for (let i = 0; i < N; i++) {
      const info = { key: 'w' + i, keys: ['5', '6'], tier: 'easy', targetMs: 3000 }, p = w.startProblem(info), q = y.startProblem(info), r = m.startProblem(info);
      if (p.distractMs >= 9000) stall++;
      if (q.distractMs > 60000) long++;
      if (w.planHint(p) !== null || y.planHint(q) !== null) hints++;
      if (r.attempt.wrongAt >= 0) wrong++;
    }
    check('v9', 'aoi_wait / yuki_wait：3回に1回 手が止まる（小5は 60 秒をこえることも）。ヒントには手を伸ばさない。*_more：3回に1回まちがえ、「もっと」を押す。ほかの役は押さない',
      near(stall / N, 0.35, 0.02) && long > N * 0.05 && hints === 0 && near(wrong / N, 0.34, 0.03) && m.moreGap() > 0 && a.moreGap() === null, `止まる ${f(stall / N * 100, 1)}%  60秒こえ ${f(long / N * 100, 1)}%  まちがい ${f(wrong / N * 100, 1)}%`);
  }
  const helppage = require('./lib/helppage');
  const setup = (s) => helppage.install(s.page, base);
  const page = '__help.html', calm = { slip: 0, onesFirst: 0, distract: { p: 0, ms: [0, 0] }, fracForm: { numFirst: 0, noSlash: 0 } }, quick = { sure: 0.35, easy: 0.35, core: 0.35, hard: 0.35 }, never = { sure: 0, easy: 0, core: 0, hard: 0 };
  const anom = (r) => Object.keys(r.A.anomalies).map((k) => `${k}×${r.A.anomalies[k]}`).join(' ') || 'なし';
  const badOf = (r) => BAD.concat(['no-confirm', 'stuck', 'how-mismatch']).filter((k) => r.A.anomalies[k]);
  const [a, b, c, d] = await Promise.all([
    play(base, { page, setup, persona: 'aoi_wait', seed: 61, seconds: 55, out: path.join(outRoot, 'wait'), query: 'grade=2&set=add,k67,sub&n=9&usual=2500&first=0', bursts: false, overrides: Object.assign({}, calm, { coef: quick, err: never, stall: { p: 0.6, ms: [9000, 12000] } }) }),
    play(base, { page, setup, persona: 'yuki_wait', seed: 62, seconds: 55, out: path.join(outRoot, 'wait5'), query: 'grade=5&set=sub3,inv2&n=6&usual=6000&fast=6', bursts: false, overrides: Object.assign({}, calm, { coef: quick, err: never, stall: { p: 1, ms: [11000, 14000] }, hint: { press: 0, after: [1e9, 1e9], read: [100, 200], speed: 1, err: 1, more: 0 } }) }),
    play(base, { page, setup, persona: 'yuki_more', seed: 63, seconds: 55, out: path.join(outRoot, 'more'), query: 'grade=5&set=sub3,inv2,carry&n=30&usual=4000', bursts: false, overrides: Object.assign({}, calm, { coef: quick, err: { sure: 0.6, easy: 0.6, core: 0.6, hard: 0.6 } }) }),
    play(base, { page, setup, persona: 'aoi_wait', seed: 64, seconds: 40, out: path.join(outRoot, 'still'), query: 'grade=2&set=add,k67,sub&n=6&usual=2500&still=1', bursts: false, overrides: Object.assign({}, calm, { coef: quick, err: never, stall: { p: 1, ms: [10000, 12000] } }) }),
  ]);
  const files = (n) => ['summary.txt', 'problems.txt', 'timeline.txt'].map((x) => fs.readFileSync(path.join(outRoot, n, x), 'utf8'));
  {
    const seen = a.run.problems.filter((p) => p.outcome === 'solved' && p.help > 0), [s, p] = files('wait');
    check('v9', '押さずに待つ子（小2）：時間で考え方が出た問題も「一発」に数える（ゲームの how と合う）。ヒントボタンは 0 回', seen.length >= 2 && seen.every((x) => x.how === 'one' && !x.asked) && a.A.help.press === 0 && a.A.autoClean === seen.length && a.A.how.seen === 0 && badOf(a).length === 0 && /数え方: 一発 \d+（うち 時間で考え方が出ていた [1-9]/.test(s) && /一発（押していない）/.test(p),
      `時間で出た ${seen.length} 問  ${JSON.stringify(a.A.how)}  異常 ${anom(a)}`);
  }
  check('v9', '押さずに待つ子（小5）：60 秒ぶん止まっても、時間だけで 1けた・答えは出ない。「いっしょに やる？」が出る', b.A.autoAnswer.length === 0 && b.A.help.copy === 0 && b.A.askSeen >= 1 && b.A.how.one === b.A.solved && badOf(b).length === 0, `解いた ${b.A.solved}  やる？ ${b.A.askSeen} 問  ${JSON.stringify(b.A.how)}  異常 ${anom(b)}`);
  {
    const w = c.run.problems.filter((p) => p.outcome === 'solved' && p.misses > 0), [s, , t] = files('more');
    check('v9', 'まちがえたら もっと を押す子：押した問題は「考え方を見て」（「自分で直した」に入らない）。ゲームの how と合う', w.length >= 4 && w.filter((p) => p.hintPress).length >= 3 && w.every((p) => p.how === (p.hintPress ? 'seen' : 'self')) && badOf(c).length === 0, `まちがえた ${w.length}（押した ${w.filter((p) => p.hintPress).length}）  ${JSON.stringify(c.A.how)}  異常 ${anom(c)}`);
    check('v9', '直した式（echo）：まちがえて直した問題の数だけ残る。要約と時刻順の記録に出る', c.A.echo.n >= w.length - 1 && c.A.echo.fixed >= 3 && Math.abs(c.A.echo.n - c.A.echo.due) <= 1 && /直した式を残した \d+ 回/.test(s) && /直した式を残した（/.test(t), `残した ${c.A.echo.n}  はず ${c.A.echo.due}`);
  }
  check('v9', '待機の間（still）：待っていても、時間で考え方は出ない（state().still も読める）', d.A.solved >= 2 && !d.run.events.some((e) => e.type === 'help') && d.run.problems.every((p) => p.still === true) && d.A.autoRest.length === 0 && badOf(d).length === 0, `解いた ${d.A.solved}  異常 ${anom(d)}`);
  check('v9', 'どの実行もコンソールエラー・フックの指摘なし', [a, b, c, d].every((r) => r.run.errors.length === 0 && Object.keys(r.run.hook).length === 0), [a, b, c, d].map((r) => r.run.errors.map((e) => e.kind + ':' + e.text.slice(0, 80)).join(' ') + JSON.stringify(r.run.hook)).join(' / ').slice(0, 300));
}

// ---------------------------------------------------------------- 第8版：写す子・うっかりの子・本番・分かれ道・考え方の行
async function v8Checks(base, outRoot) {
  console.log('\n# 第8版：答えを写す子（copy）・うっかりの子（careless）・本番（blind）・分かれ道（fork）：lib/helppage.js のページで');
  {
    const N = 20000, p = makePersona('careless', { seed: 7 }), y = makePersona('yuki', { seed: 7 });
    let bad = 0, fix = 0, ms = 0, msY = 0;
    for (let i = 0; i < N; i++) {
      const info = { key: 'c' + i, keys: ['5', '6'], tier: ['sure', 'easy', 'core', 'hard'][i % 4], targetMs: 4000 }, a = p.startProblem(info);
      ms += a.thinkMs; msY += y.startProblem(info).thinkMs;
      if (a.attempt.wrongAt >= 0 && a.attempt.kind !== 'order') { bad++; if (p.afterMiss({ kind: 'wrong', misses: 1, revealed: false, keys: info.keys }).attempt.wrongAt < 0) fix++; }
    }
    check('v8', 'careless：ゆきより速いのに、4回に1回まちがえる。まちがえたら 96% は つぎの1回で自分で直す', near(bad / N, 0.245, 0.02) && near(fix / bad, 0.96, 0.02) && ms < msY * 0.95, `まちがい ${f(bad / N * 100, 1)}%  直す ${f(fix / bad * 100, 1)}%  考える時間 ゆきの ${f(ms / msY)} 倍`);
    const c = makePersona('copy', { seed: 7 });
    let max = 0, tries = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) { max = Math.max(max, c.startProblem({ key: 'm' + i, keys: ['5'], tier: 'hard', targetMs: 20000 }).thinkMs); tries[c.mashTries()]++; }
    check('v8', 'copy：どんなに重い問題でも 1.2 秒までに押しはじめ、でたらめに押すのは 2〜3 回', max <= 1200 && tries[0] === 0 && tries[1] === 0 && tries[2] > 1700 && tries[3] > 1700 && y.mashTries() === 0, `最長 ${f(max)}ms  2回 ${tries[2]}  3回 ${tries[3]}`);
    let h = 0;
    for (let i = 0; i < 4000; i++) if (y.planFork('mix').kind === 'hard') h++;
    check('v8', '分かれ道の選び方：mix は半々、hard / easy / 0.2 は そのとおり', near(h / 4000, 0.5, 0.03) && y.planFork('hard').kind === 'hard' && y.planFork('easy').kind === 'easy' && near(Array.from({ length: 4000 }, () => (y.planFork(0.2).kind === 'hard' ? 1 : 0)).reduce((a, b) => a + b, 0) / 4000, 0.2, 0.03), `むずかしい ${f(h / 40, 1)}%`);
  }
  const helppage = require('./lib/helppage');
  const setup = (s) => helppage.install(s.page, base);
  const page = '__help.html', calm = { distract: { p: 0, ms: [0, 0] } };
  const anom = (r) => Object.keys(r.A.anomalies).map((k) => `${k}×${r.A.anomalies[k]}`).join(' ') || 'なし';
  const badOf = (r) => BAD.concat(['no-confirm', 'stuck', 'fork-dead', 'fork-no-place', 'blind-mismatch']).filter((k) => r.A.anomalies[k]);
  const quick = { sure: 0.35, easy: 0.35, core: 0.35, hard: 0.35 };
  const [a, a5, b, c, d] = await Promise.all([
    play(base, { page, setup, persona: 'copy', seed: 51, seconds: 55, out: path.join(outRoot, 'copy'), query: 'grade=2&set=kid&n=8&usual=3000', bursts: false }),
    play(base, { page, setup, persona: 'copy', seed: 52, seconds: 55, out: path.join(outRoot, 'copy5'), query: 'grade=5&set=steps&n=5&usual=4000', bursts: false }),
    play(base, { page, setup, persona: 'careless', seed: 53, seconds: 55, out: path.join(outRoot, 'careless'), query: 'grade=5&set=add,sub,twin,kuku,kuku1&n=30&usual=3000', bursts: false, overrides: Object.assign({}, calm, { coef: quick }) }),
    play(base, { page, setup, persona: 'careless', seed: 54, seconds: 55, out: path.join(outRoot, 'blind'), query: 'grade=5&set=honban&n=10&blind=1', bursts: false, overrides: Object.assign({}, calm, { coef: quick, err: { sure: 0.45, easy: 0.45, core: 0.45, hard: 0.45 }, review: { ms: [250, 500], notice: 0.5 } }) }),
    play(base, { page, setup, persona: 'yuki', seed: 55, seconds: 45, out: path.join(outRoot, 'fork'), query: 'grade=5&set=add,sub,kuku&n=12&fork=2&usual=3000', bursts: false, overrides: Object.assign({}, calm, { coef: quick }) }),
  ]);
  const files = (n) => ['summary.txt', 'problems.txt', 'timeline.txt'].map((x) => fs.readFileSync(path.join(outRoot, n, x), 'utf8'));
  {
    const cor = a.run.events.filter((e) => e.type === 'correct'), copied = cor.filter((e) => e.help >= 3).length;
    check('v8', 'copy（小2）：でたらめに押して、出た答えを写す。ほとんどの問題が「答えまで」見た記録になる。進めない問題・取りこぼしは 0',
      a.A.solved >= 7 && a.A.solved === cor.length && copied >= cor.length * 0.7 && a.A.firstTry <= cor.length * 0.3 && a.A.misses === (a.run.totals.miss || 0) && badOf(a).length === 0,
      `解いた ${a.A.solved}/${cor.length}  写した ${copied}  はじめから正解 ${a.A.firstTry}  ミス ${a.A.misses}/${a.run.totals.miss || 0}  異常 ${anom(a)}`);
    const cor5 = a5.run.events.filter((e) => e.type === 'correct'), H = a5.A.help, [, p5, t5] = files('copy5');
    check('v8', 'copy（小5・考え方が2〜3行）：2〜3回まちがえても答えが出ないので、ヒントのボタンで答えまで進める',
      a5.A.solved >= 4 && a5.A.solved === cor5.length && H.press >= 3 && cor5.filter((e) => e.help >= 3).length >= cor5.length * 0.6 && badOf(a5).length === 0, `解いた ${a5.A.solved}  写した ${cor5.filter((e) => e.help >= 3).length}  ボタン ${H.press} 回  異常 ${anom(a5)}`);
    check('v8', '考え方の何行目かが、記録に出る（timeline「考え方 2/3行目」）', /考え方 1\/3行目/.test(t5) && /考え方 2\/3行目/.test(t5) && /助け3答え/.test(p5), (t5.split('\n').find((l) => /3行目/.test(l)) || '').trim());
  }
  {
    const cor = b.run.events.filter((e) => e.type === 'correct'), missed = cor.filter((e) => e.misses > 0), own = missed.filter((e) => e.help < 3).length;
    check('v8', 'careless：速いのに 4回に1回くらいまちがえ、ほとんど自分で直す（答えを写さない）', b.A.solved >= 12 && b.A.solved === cor.length && missed.length >= 2 && own >= missed.length * 0.75 && b.A.misses === (b.run.totals.miss || 0) && badOf(b).length === 0,
      `解いた ${b.A.solved}  まちがえた ${missed.length}  自分で直した ${own}  1問 ${f(b.A.time.mean)}ms  異常 ${anom(b)}`);
  }
  {
    const cm = c.run.events.filter((e) => e.type === 'commit'), ok = cm.filter((e) => e.ok).length, B = c.A.blind, [s] = files('blind');
    check('v8', '本番：全部打ってから「決定」。一発で合った数・見直した数が、ゲームの記録（commit）と合う。まちがえても止まらず、つぎへ進む',
      cm.length >= 10 && B.n === cm.length && B.ok === ok && ok < cm.length && B.edited === cm.filter((e) => e.edits > 0).length && B.edited >= 1 && (c.run.eventCounts.miss || 0) === 0 && badOf(c).length === 0,
      `決定 ${cm.length}/${B.n}  合った ${ok}/${B.ok}  見直した ${B.edited}/${cm.filter((e) => e.edits > 0).length}  異常 ${anom(c)}`);
    check('v8', '本番：要約に1行出る', /本番（最後に「決定」で判定）: \d+ 問  一発で合った \d+/.test(s), (s.split('\n').find((l) => /本番/.test(l)) || '').slice(0, 100));
  }
  {
    const fk = d.run.events.filter((e) => e.type === 'fork'), F = d.A.forks, [s] = files('fork');
    check('v8', '分かれ道：雲が出たら、迷ってから指で押して選ぶ。選んだ回数がゲームの記録と合い、そのまま問題にもどる', fk.length >= 3 && F.n === fk.length && F.hard === fk.filter((e) => e.kind === 'hard').length && F.dead === 0 && d.A.solved >= 8 && badOf(d).length === 0 && /分かれ道: \d+ 回/.test(s),
      `選んだ ${F.n}/${fk.length}（むずかしい ${F.hard}）  選ぶまで ${sec1(F.waitMs)}  解いた ${d.A.solved}  異常 ${anom(d)}`);
  }
  check('v8', 'どの実行もコンソールエラー・フックの指摘なし', [a, a5, b, c, d].every((r) => r.run.errors.length === 0 && Object.keys(r.run.hook).length === 0),
    [a, a5, b, c, d].map((r) => r.run.errors.map((e) => e.kind + ':' + e.text.slice(0, 80)).join(' / ') + (Object.keys(r.run.hook).length ? JSON.stringify(r.run.hook) : '')).join(' ').slice(0, 300));
}

// ---------------------------------------------------------------- 終わり方（--plays・ページをまたぐ・返事の来ない問い合わせ）
// run.js を子プロセスで動かす。timeoutMs たっても終わらなければ止めて、exited=false を返す
function runCli(argv, timeoutMs) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const c = spawn(process.execPath, [path.join(__dirname, 'run.js')].concat(argv), { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    let killed = false;
    const timer = setTimeout(() => { killed = true; c.kill('SIGKILL'); }, timeoutMs);
    c.on('exit', (code) => { clearTimeout(timer); resolve({ code, exited: !killed, ms: Date.now() - t0, out }); });
  });
}
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } };

async function navChecks(base, outRoot) {
  console.log('\n# 終わり方（--plays・プレイごとの表・ページをまたぐ実行・返事の来ない問い合わせ）');
  const O = (name) => path.join(outRoot, name);
  const stub = base + 'dev/stub-game.html';
  const sec = (ms) => (ms / 1000).toFixed(1) + 's';
  // 1) --plays：result イベントが 2 回出たら（＝2プレイ）、制限時間（120 秒）を待たずに終わる。プレイごとの表が出る
  {
    const [r, t] = await Promise.all([
      runCli(['--url', stub + '?dur=7&seed=11&gap=150', '--persona', 'fast', '--seconds', '120', '--plays', '2', '--no-bursts', '--out', O('plays')], 90000),
      // 2) --plays より制限時間が先に来たら、そこで終わる（1 プレイ 7 秒 × 50 回は 12 秒では終わらない）
      runCli(['--url', stub + '?dur=7&seed=12&gap=150', '--persona', 'fast', '--seconds', '12', '--plays', '50', '--no-bursts', '--out', O('plays-time')], 90000),
    ]);
    const run = readJson(path.join(O('plays'), 'run.json'));
    const res = run ? run.events.filter((e) => e.type === 'result') : [];
    const P = run && run.analysis ? run.analysis.plays || [] : [];
    const sum = fs.existsSync(path.join(O('plays'), 'summary.txt')) ? fs.readFileSync(path.join(O('plays'), 'summary.txt'), 'utf8') : '';
    check('nav', '--plays 2：2 回目の result のあと自分で終わる（制限時間 120 秒を待たない）。「もう1回」を押して 2 プレイ目に入っている',
      r.exited && r.code === 0 && !!run && res.length === 2 && run.plays === 2 && run.durationMs < 40000 && run.acts.some((a) => a.name === 'retry'),
      `${r.exited ? '終了 ' + sec(r.ms) : '終わらず（止めた）'} code ${r.code}  result ${res.length} 回  記録の長さ ${run ? sec(run.durationMs) : '-'}`);
    const done = P.filter((x) => x.done);
    check('nav', '--plays 2：プレイごとの表（問題数・正答率・S の割合・1問の秒数・スコア・その回の長さ）が summary.txt と plays.txt に出て、result イベントの値と合う',
      done.length === 2 && done.every((x, i) => x.n === res[i].n && x.ok === res[i].ok && x.score === res[i].score && x.lenMs > 5000 && x.lenMs < 9000 && x.avgMs > 0)
      && /--- プレイごと/.test(sum) && /#1\s/.test(sum) && /#2\s/.test(sum) && fs.existsSync(path.join(O('plays'), 'plays.txt')) && /plays\.txt/.test(r.out),
      done.map((x, i) => `#${i + 1} ${x.n}問 ${x.ok}/${x.n} S ${x.s}/${x.ranked} ${Math.round(x.avgMs)}ms スコア ${x.score} 長さ ${sec(x.lenMs)}`).join(' | '));
    // 回数に届いたあとは、もう押さない・打たない：次の回を始めない（表に「途中」の行が付かない）。最後まで結果の画面を眺めている
    const lastRes = res.length ? res[res.length - 1] : null;
    const lastResT = lastRes ? (lastRes._t != null ? lastRes._t : lastRes._T) : null;
    const afterTaps = run && lastResT != null ? run.taps.filter((x) => x.T > lastResT + 50).length : -1;
    const lastScene = run && run.scenes.length ? run.scenes[run.scenes.length - 1].scene : null;
    check('nav', '--plays 2：回数に届いたあとは何も押さない（次の回を始めない。表に「途中」の行が無い）。結果の画面のまま 2.5 秒眺めて終わる',
      P.length === 2 && P.every((x) => x.done) && afterTaps === 0 && lastScene === 'result' && !/途中/.test(sum.split('--- プレイごと')[1] || '途中') && run.durationMs - lastResT >= 2300,
      `表 ${P.length} 行（途中 ${P.filter((x) => !x.done).length}）  最後の result のあとのタップ ${afterTaps} 回  最後の場面 ${lastScene}  眺めた ${run && lastResT != null ? sec(run.durationMs - lastResT) : '-'}`);
    const run2 = readJson(path.join(O('plays-time'), 'run.json'));
    check('nav', '--plays 50 --seconds 12：時間のほうが先に来たら、そこで終わる（早いほう）', t.exited && t.code === 0 && !!run2 && run2.durationMs >= 12000 && run2.durationMs < 16500 && run2.plays >= 1 && run2.plays < 50,
      `${t.exited ? '終了 ' + sec(t.ms) : '終わらず（止めた）'} code ${t.code}  記録の長さ ${run2 ? sec(run2.durationMs) : '-'}  result ${run2 ? run2.plays : '-'} 回`);
  }
  // 3) --sessions と --plays：series.txt に、回をまたいだプレイごとの表
  {
    const r = await runCli(['--url', stub + '?dur=6&seed=13&gap=150', '--persona', 'fast', '--seconds', '60', '--plays', '1', '--sessions', '2', '--no-bursts', '--out', O('series')], 100000);
    const st = fs.existsSync(path.join(O('series'), 'series.txt')) ? fs.readFileSync(path.join(O('series'), 'series.txt'), 'utf8') : '';
    const rows = st.split('\n').filter((l) => /^\s*[12]\s+#\d/.test(l));
    check('nav', '--sessions 2 --plays 1：series.txt に、回をまたいだプレイごとの表（各回 1 プレイ）', r.exited && r.code === 0 && /プレイごと/.test(st) && rows.length === 2, `${r.exited ? '終了 ' + sec(r.ms) : '終わらず'} code ${r.code}  表の行 ${rows.length}: ${rows.map((l) => l.trim().replace(/\s+/g, ' ')).join(' | ')}`);
  }
  // 4) 返事の来ない撮影（ランチャー → ゲームの移動と重なった連写で起きていた）：連写も終了処理も止まらない
  {
    const out = O('lost-shot');
    const t0 = Date.now();
    let lost = 0;
    const r = await Promise.race([
      play(base, { persona: 'fast', seed: 41, seconds: 14, out, query: 'dur=100000&seed=14&gap=150', bursts: true,
        // 3 秒後から 1 回だけ、撮影の返事が永久に来ないことにする（ページの移動と重なった Page.captureScreenshot のまね）
        before: async (s) => { const send = s.cdpShot.send.bind(s.cdpShot); const at = s.T() + 3000; s.cdpShot.send = (m, p) => (m === 'Page.captureScreenshot' && !lost && s.T() > at ? (lost++, new Promise(() => {})) : send(m, p)); } }),
      new Promise((resolve) => setTimeout(() => resolve(null), 75000)),
    ]);
    const after = r ? r.run.bursts.filter((b) => b.frames.length && b.frames[0].T > 3000 + 6500).length : 0;
    check('nav', '撮影の返事が 1 回来なくても、終了処理が止まらない（直す前はここで永久に待っていた）。その撮影はあきらめ、連写はそのあとも続く',
      !!r && lost === 1 && r.run.bot.stalls.shot === 1 && after >= 1 && r.A.solved >= 5 && r.A.hints.some((h) => /ページから返事が来なかった問い合わせ: shot 1 回/.test(h)),
      r ? `終了 ${sec(Date.now() - t0)}  返事なし ${JSON.stringify(r.run.bot.stalls)}  そのあとの連写 ${after} 回  解いた ${r.A.solved}` : '75 秒たっても終わらない');
  }
  // 5) ページをまたぐ（遊んでいる途中で再読み込み）＋返事の来ない状態の読み取り：時間切れで自分で終わる
  {
    const t0 = Date.now();
    let lost = 0;
    const r = await Promise.race([
      play(base, { persona: 'fast', seed: 42, seconds: 12, out: O('lost-poll'), query: 'dur=100000&seed=15&gap=150&mid=reload&midat=1', bursts: false,
        before: async (s) => { const ev = s.page.evaluate.bind(s.page); const at = s.T() + 4000; s.page.evaluate = (...a) => (!lost && s.T() > at ? (lost++, new Promise(() => {})) : ev(...a)); } }),
      new Promise((resolve) => setTimeout(() => resolve(null), 60000)),
    ]);
    check('nav', '遊んでいる途中でページが再読み込みされ、状態の読み取りの返事が 1 回来なくても、制限時間で自分で終わる（そのあとも解き続ける）',
      !!r && lost === 1 && r.run.bot.stalls.poll === 1 && r.run.durationMs < 20000 && r.run.problems.filter((p) => p.outcome === 'solved' && p.shownT > 8500).length >= 1 && (r.run.eventCounts.boot || r.run.scenes.length >= 3),
      r ? `終了 ${sec(Date.now() - t0)}  記録の長さ ${sec(r.run.durationMs)}  返事なし ${JSON.stringify(r.run.bot.stalls)}  解いた ${r.A.solved}（8.5 秒より後 ${r.run.problems.filter((p) => p.outcome === 'solved' && p.shownT > 8500).length}）` : '60 秒たっても終わらない');
  }
  // 6) 進め方（--script）が戻ってこない：制限時間＋猶予のあと、ページを閉じて要約まで出して終わる
  {
    const script = path.join(outRoot, 'never-returns.js');
    fs.mkdirSync(outRoot, { recursive: true });
    fs.writeFileSync(script, "'use strict';\nmodule.exports = async ({ bot, page }) => { await bot.tapAct(page, 'start', { wait: 3000 }); await new Promise(() => {}); };\n");
    const r = await runCli(['--url', stub + '?dur=100000&seed=16', '--persona', 'fast', '--seconds', '5', '--no-bursts', '--script', script, '--out', O('hang')], 80000);
    const run = readJson(path.join(O('hang'), 'run.json'));
    check('nav', '進め方が戻ってこなくても、制限時間＋猶予（15 秒）でページを閉じ、要約まで書いて終わる（終了コード 1、「ボットの時間切れ」を記録）',
      r.exited && r.code === 1 && r.ms < 60000 && !!run && run.errors.some((e) => e.kind === 'ボットの時間切れ') && fs.existsSync(path.join(O('hang'), 'summary.txt')) && /制限時間を .* 秒過ぎても進め方が戻ってこない/.test(r.out),
      `${r.exited ? '終了 ' + sec(r.ms) : '終わらず（止めた）'} code ${r.code}  ${run ? run.errors.map((e) => e.kind).join(',') : 'run.json なし'}`);
  }
  // 7) 本物のランチャー → ゲーム（ページをまたぐ）。ランチャーとゲームAがあるときだけ
  {
    const root = path.join(__dirname, '..', '..');
    if (!fs.existsSync(path.join(root, 'index.html')) || !fs.existsSync(path.join(root, 'zuba/index.html')) || !fs.existsSync(path.join(__dirname, 'examples/launcher.js'))) {
      console.log('  (ランチャーかゲームAが無いので、ランチャー → ゲームの実走は飛ばす)');
    } else {
      const r = await runCli(['--url', base, '--persona', 'aoi', '--seconds', '45', '--script', path.join(__dirname, 'examples/launcher.js'), '--then', 'zuba', '--out', O('launcher-zuba')], 100000);
      const run = readJson(path.join(O('launcher-zuba'), 'run.json'));
      const games = run ? Array.from(new Set(run.scenes.map((x) => x.scene))) : [];
      const inGame = run ? run.problems.filter((p) => p.scene === 'play' && p.outcome === 'solved').length : 0;
      check('nav', '本物のランチャー → ゲームA（examples/launcher.js --then zuba、45 秒）：制限時間で自分で終わり、要約を書く。ゲームの中で解いている',
        r.exited && r.code === 0 && !!run && run.durationMs >= 45000 && run.durationMs < 52000 && r.ms < 75000 && inGame >= 3 && !run.errors.some((e) => /ボットの/.test(e.kind)),
        `${r.exited ? '終了 ' + sec(r.ms) : '終わらず（止めた）'} code ${r.code}  記録の長さ ${run ? sec(run.durationMs) : '-'}  場面 ${games.join('→')}  ゲームの中で解いた ${inGame}  返事なし ${run ? JSON.stringify(run.bot.stalls) : '-'}  ${run ? run.errors.map((e) => e.kind + ':' + e.text.slice(0, 60)).join(' / ') : ''}`);
    }
  }
}

async function serverChecks(srv) {
  console.log('\n# tools/serve.js');
  const http = require('http');
  const get = (p, headers) => new Promise((res) => {
    http.get({ host: '127.0.0.1', port: srv.port, path: p, headers: headers || {} }, (r) => { let n = 0; r.on('data', (d) => { n += d.length; }); r.on('end', () => res({ status: r.statusCode, h: r.headers, n })); }).on('error', () => res({ status: 0, h: {}, n: 0 }));
  });
  const a = await get('/dev/stub-game.html');
  check('serve', 'html を正しい MIME と no-store で返す', a.status === 200 && /text\/html/.test(a.h['content-type']) && a.h['cache-control'] === 'no-store', `${a.status} ${a.h['content-type']} ${a.h['cache-control']}`);
  const want = { '/tools/serve.js': 'text/javascript', '/shared/fonts/DelaGothicOne.woff2': 'font/woff2', '/docs/ARCHITECTURE.md': 'text/markdown' };
  for (const p of Object.keys(want)) { const r = await get(p); check('serve', `${path.extname(p)} の MIME`, r.status === 200 && r.h['content-type'].indexOf(want[p]) === 0, `${r.status} ${r.h['content-type']}`); }
  const t = await Promise.all(['/..%2f..%2fetc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/dev/..%5c..%5c..%5cetc/passwd', '/.git/config'].map((p) => get(p)));
  check('serve', 'root の外・隠しファイルは返さない', t.every((r) => r.status === 403 || r.status === 404), t.map((r) => r.status).join(' '));
  const d = await get('/dev');
  check('serve', 'ディレクトリは末尾スラッシュへ寄せる', d.status === 301 && d.h.location === '/dev/', `${d.status} ${d.h.location}`);
  const rg = await get('/dev/stub-game.html', { Range: 'bytes=0-99' });
  check('serve', 'Range 要求に応える', rg.status === 206 && rg.n === 100, `${rg.status} ${rg.n} bytes`);
}

async function main() {
  const keep = flag('keep') || !!opt('out', null);
  const outRoot = opt('out', null) ? path.resolve(opt('out')) : fs.mkdtempSync(path.join(os.tmpdir(), 'kg-selftest-'));
  const t0 = Date.now();
  if (!ONLY || ONLY === 'offline') { offline(); await staleRead(); }
  if (!ONLY || ONLY !== 'offline') {
    const srv = await serve.start({ port: Number(opt('port', 0)) });
    try {
      if (!ONLY || ONLY === 'serve') await serverChecks(srv);
      if (!ONLY || ONLY === 'trust') await trust(srv.url, path.join(outRoot, 'trust'));
      if (!ONLY || ONLY === 'live') await live(srv.url, path.join(outRoot, 'live'));
      if (!ONLY || ONLY === 'faults') await faults(srv.url, path.join(outRoot, 'faults'));
      if (!ONLY || ONLY === 'races') await races(srv.url, path.join(outRoot, 'races'));
      if (!ONLY || ONLY === 'pad') await padChecks(srv.url, path.join(outRoot, 'pad'));
      if (!ONLY || ONLY === 'report') await reportChecks(srv.url, path.join(outRoot, 'report'));
      if (!ONLY || ONLY === 'report' || ONLY === 'audio') await audioProbeChecks(srv.url, path.join(outRoot, 'report'));
      if (!ONLY || ONLY === 'form') await formChecks(srv.url, path.join(outRoot, 'form'));
      if (!ONLY || ONLY === 'help') await helpChecks(srv.url, path.join(outRoot, 'help'));
      if (!ONLY || ONLY === 'v8') await v8Checks(srv.url, path.join(outRoot, 'v8'));
      if (!ONLY || ONLY === 'v9') await v9Checks(srv.url, path.join(outRoot, 'v9'));
      if (!ONLY || ONLY === 'nav') await navChecks(srv.url, path.join(outRoot, 'nav'));
    } finally {
      await srv.close();
    }
  }
  const ng = results.filter((r) => !r.ok);
  console.log(`\n${results.length} 項目中 ${results.length - ng.length} 合格、${ng.length} 不合格（${Math.round((Date.now() - t0) / 1000)} 秒）`);
  for (const r of ng) console.log(`  NG [${r.group}] ${r.name}  ${r.detail}`);
  if (keep) console.log(`出力: ${outRoot}`);
  else fs.rmSync(outRoot, { recursive: true, force: true });
  process.exit(ng.length ? 1 : 0);
}

main().catch((e) => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
