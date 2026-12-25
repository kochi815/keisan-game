#!/usr/bin/env node
'use strict';
/*
 * ボットの「数字」を信じてよいかを確かめる、時間のかかる検証。selftest.js（数分で終わる合否）とは別に、
 * 実測値を表にして出す。相手は dev/stub-game.html（ゲーム側でも独立に時間を測って events に積んでいる）。
 *
 *   node tools/playtest/verify.js persona  [--problems 300] [--personas aoi,yuki] [--seed 1]
 *       あおい役・ゆき役に N 問ずつ解かせ、ゲーム側で測った「考えた時間」・誤答率・ミス後の正解率を tier 別に
 *       仕様（lib/personas.js の DEFS）と比べる。300 問で約 30 分（実時間で遊ぶため）
 *   node tools/playtest/verify.js parallel [--levels 1,2,4] [--seconds 60] [--heavy 750] [--video]
 *       同時に走らせる本数を変えて、タップの時刻の誤差・考えた時間のずれ・fps がどれだけ狂うかを測る。
 *       本数ごとに別々のサーバ（別ポート）と別々の run.js プロセスを立てる
 *   node tools/playtest/verify.js capture  [--seconds 45]
 *       正解の瞬間の連写が、タップの何 ms 後に撮れているかを測る（画面に焼き込んだ時刻のます目を画像から読む）
 *
 *   共通: --out <dir>（省略時は一時フォルダ）
 *         サーバは自分で立てる。既定は OS が選ぶ空きポート。persona / capture は --port <番号> で指定でき、
 *         --base http://127.0.0.1:8080/ ですでに動いているサーバを使うこともできる。
 *         parallel は本数ぶんのポートが要るので、いつも空きポートを使う
 *
 * ここで決めたこと：
 * - 比べる相手は「ゲーム側の計測」（correct イベントの firstKeyMs・misses など）。ボットの自己申告は、ずれの確認にだけ使う
 * - 考えた時間は、問題ごとに「仕様どおりなら中央値になるはずの値」（目安×係数×学習×学年差）で割ってから集計する。
 *   スキルごとに目安時間が違っても、tier ごとに1つの分布として比べられる（中央値 1.00、四分位は exp(∓0.6745σ)）
 * - 誤答率は n が小さいと ±15% では判定できない（例：2% の誤答率を 75 問で測ると期待 1.5 回）。
 *   そこで「期待回数 ± 2SD に入っているか」も併記し、どちらかを満たせば合格とする
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const bot = require('./bot');
const serve = require('../serve');
const sheets = require('./lib/sheets');
const { DEFS } = require('./lib/personas');
const { quantile, mean } = require('./lib/report');

const argv = process.argv.slice(2);
const CMD = argv[0];
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] != null ? argv[i + 1] : d; };
const f = (x, d) => (x == null || isNaN(x) ? '-' : Number(x).toFixed(d == null ? 2 : d));
const pc = (x, d) => (x == null || isNaN(x) ? '-' : (x * 100).toFixed(d == null ? 1 : d) + '%');
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);
const TIERS = ['sure', 'easy', 'core', 'hard'];
const isDigit = (k) => k.length === 1 && k >= '0' && k <= '9';

let failures = 0;
function verdict(ok) { if (!ok) failures++; return ok ? 'ok' : 'NG'; }

async function withBase(fn) {
  const given = opt('base', null);
  if (given) return fn(given.endsWith('/') ? given : given + '/');
  // 既定は OS が選ぶ空きポート（127.0.0.1 のみ）。決まったポートで立てたいときは --port
  const srv = await serve.start({ port: Number(opt('port', 0)) });
  try { return await fn(srv.url); } finally { await srv.close(); }
}
function outRoot(name) {
  const o = opt('out', null);
  const dir = o ? path.resolve(o) : fs.mkdtempSync(path.join(os.tmpdir(), `kg-verify-${name}-`));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ---------------------------------------------------------------- persona
async function playN(base, id, n, seed, out) {
  const persona = bot.persona(id, { seed });
  const s = await bot.launch({ viewport: 'ipad', out, player: id });
  // dur を長くして1回の「プレイ」で最後まで。tier は同じ数ずつ。演出の待ちは短く
  await s.goto(`${base}dev/stub-game.html?seed=${seed + 100}&dur=100000&mix=25,25,25,25&gap=150`);
  await bot.tapAct(s.page, 'start', { wait: 5000 });
  const r = await bot.playProblems(s.page, persona, { until: { problems: n, ms: n * 20000 } });
  const skills = await s.skills();
  const run = await s.finish({ persona: bot.describe(persona), skills });
  run.analysis = bot.report(run, { out }).analysis;
  return { run, reason: r.reason, persona };
}

function analyzePersona(id, run) {
  const d = DEFS[id];
  const skills = run.skills || {};
  const ev = run.events;
  const L = [];
  // ゲーム側の記録：問題ごとに problem → key/miss/order → correct
  const probs = [];
  let cur = null;
  for (const e of ev) {
    if (e.type === 'problem') { cur = { key: e.key, tier: e.tier, skill: e.skill, review: e.review, keys: [], misses: [], order: null, correct: null }; probs.push(cur); }
    else if (!cur) continue;
    else if (e.type === 'key') cur.keys.push(e);
    else if (e.type === 'miss') cur.misses.push(e);
    else if (e.type === 'order') cur.order = e;
    else if (e.type === 'correct') { cur.correct = e; }
  }
  const done = probs.filter((p) => p.correct);
  // ボットの記録と順番で対応づける（式が同じで、ゲームの correct と同じ順）
  const recs = run.problems.filter((p) => p.outcome === 'solved');
  const paired = done.length === recs.length && done.every((p, i) => p.key === recs[i].key);

  const expect = (p) => {
    const sk = skills[p.skill] || {};
    const c = p.correct;
    const gap = Math.max(0, (sk.grade || d.grade) - d.grade);
    const speedF = 1 - Math.min(d.learn.maxSpeed, d.learn.speed * c.seen);
    const accF = 1 - Math.min(d.learn.maxAcc, d.learn.acc * c.seen);
    const nKeys = p.keys.filter((k) => k.ok).length;
    const med = sk.targetMs * d.coef[p.tier] * speedF * (1 + d.gradeGap.slow * gap);
    const pErr = Math.min(0.9, d.err[p.tier] * accF + d.gradeGap.err * gap);
    // ゲームから見える「初回ミス」には、打ち間違い（となりのキー）も入る
    const pMiss = 1 - (1 - pErr) * Math.pow(1 - d.slip, nKeys);
    return { med, pErr, pMiss, nKeys, gap };
  };

  L.push(`## ${id}（${d.label}）  ゲーム側の記録 ${done.length} 問（seed ${run.persona.seed}、${f(run.durationMs / 60000, 1)} 分）`);
  L.push(`ずるの検出（cheat イベント）: ${run.eventCounts.cheat || 0}   本物のタッチで届いたキー: ${ev.filter((e) => e.type === 'key' && e.tr === true && e.pt === 'touch').length}/${ev.filter((e) => e.type === 'key').length}`);
  L.push('');
  L.push('考えた時間（ゲーム側で測った「問題が出てから最初の1打まで」。問題ごとに 仕様の中央値 で割った比）');
  L.push('  tier    n   中央値(比) 判定   Q1(比)  Q3(比)  [仕様 Q1/Q3]   実測の中央値  ←仕様: 目安×係数');
  const q1s = Math.exp(-0.6745 * d.sigma), q3s = Math.exp(0.6745 * d.sigma);
  const all = [];
  for (const t of TIERS) {
    const ps = done.filter((p) => p.tier === t);
    const ratios = ps.map((p) => p.correct.firstKeyMs / expect(p).med);
    all.push(...ratios);
    const med = quantile(ratios, 0.5);
    const ok = ps.length >= 20 && Math.abs(med - 1) <= 0.15;
    L.push(`  ${pad(t, 6)} ${lpad(ps.length, 3)}   ${f(med, 3)}     ${pad(ps.length < 20 ? '(少)' : verdict(ok), 4)}   ${f(quantile(ratios, 0.25), 2)}    ${f(quantile(ratios, 0.75), 2)}    [${f(q1s, 2)}/${f(q3s, 2)}]    ${lpad(Math.round(quantile(ps.map((p) => p.correct.firstKeyMs), 0.5) || 0), 6)}ms   ×${d.coef[t]}`);
  }
  {
    const med = quantile(all, 0.5);
    const iqrOk = Math.abs(quantile(all, 0.25) / q1s - 1) <= 0.15 && Math.abs(quantile(all, 0.75) / q3s - 1) <= 0.15;
    L.push(`  全体   ${lpad(all.length, 3)}   ${f(med, 3)}     ${pad(verdict(Math.abs(med - 1) <= 0.15), 4)}   ${f(quantile(all, 0.25), 2)}    ${f(quantile(all, 0.75), 2)}    四分位の判定（仕様の ±15%）: ${verdict(iqrOk)}`);
  }
  // スキルごとの実測（比ではなく ms）。仕様の中央値と並べる
  L.push('  スキル×tier（8 問以上あるもの）: 実測の中央値 / 仕様（初めて見る問題のとき）');
  const groups = {};
  for (const p of done) (groups[p.skill + '/' + p.tier] = groups[p.skill + '/' + p.tier] || []).push(p);
  for (const k of Object.keys(groups).sort()) {
    const g = groups[k];
    if (g.length < 8) continue;
    const sk = skills[g[0].skill] || {};
    const spec = sk.targetMs * d.coef[g[0].tier] * (1 + d.gradeGap.slow * Math.max(0, (sk.grade || d.grade) - d.grade));
    L.push(`    ${pad(k, 16)} ${lpad(g.length, 3)} 問  ${lpad(Math.round(quantile(g.map((p) => p.correct.firstKeyMs), 0.5)), 6)}ms / ${lpad(Math.round(spec), 6)}ms   （前に解いた式 ${g.filter((p) => p.correct.seen > 0).length} 問）`);
  }

  // ポーリングで時間が量子化されていないか：ゲームが測った時間 − ボットの計画
  if (paired) {
    const dev = [];
    done.forEach((p, i) => {
      const r = recs[i];
      if (r.blockedMs > 0) return;
      dev.push(p.correct.firstKeyMs - (r.planThinkMs + r.distractMs));
    });
    const m = mean(dev);
    const sd = Math.sqrt(mean(dev.map((x) => (x - m) * (x - m))));
    const p95 = quantile(dev.map(Math.abs), 0.95);
    L.push('');
    L.push(`計画とのずれ（ゲームが測った考えた時間 − ボットの計画）: ${dev.length} 問  平均 ${f(m, 1)}ms  SD ${f(sd, 1)}ms  95% が ±${f(p95, 1)}ms 以内  最大 ${f(Math.max(...dev.map(Math.abs)), 0)}ms   判定（平均 ±15ms・95% ±50ms）: ${verdict(Math.abs(m) <= 15 && p95 <= 50)}`);
    L.push(`  ずれの分布: 最小 ${f(Math.min(...dev), 0)} / Q1 ${f(quantile(dev, 0.25), 0)} / 中央 ${f(quantile(dev, 0.5), 0)} / Q3 ${f(quantile(dev, 0.75), 0)} / 最大 ${f(Math.max(...dev), 0)}ms  ← 状態の読み取り（16〜100ms おき）の刻みに引きずられていれば、数十 ms の幅で正の側に広がる`);
    L.push('  （タッチはブラウザがフレームの頭で配るので、ゲームから見た時刻は 16.7ms きざみになる。実機でも同じ性質）');
    const lags = recs.map((r) => r.seenLagMs);
    L.push(`  ボットが問題に気づくまで: 中央 ${f(quantile(lags, 0.5), 0)}ms  p95 ${f(quantile(lags, 0.95), 0)}ms（考え始めは「問題が出た時刻」なので、気づくのが遅れても時間はずれない）`);
  } else {
    L.push('');
    L.push(`! ボットの記録（解いた ${recs.length} 問）とゲームの記録（${done.length} 問）が対応しない`);
    failures++;
  }

  // 誤答率
  L.push('');
  L.push('初回のミス（ゲーム側の記録。誤答＋打ち間違い。「一の位から」は数えない）');
  L.push('  tier    n   ミスあり  実測     期待(回)  ±15%  ±2SD  判定    仕様の誤答率（打ち間違いは別に 1キー ' + pc(d.slip) + '）');
  for (const t of TIERS.concat(['all'])) {
    const ps = done.filter((p) => t === 'all' || p.tier === t);
    if (!ps.length) continue;
    const obs = ps.filter((p) => p.correct.misses > 0).length;
    const E = ps.reduce((a, p) => a + expect(p).pMiss, 0);
    const SD = Math.sqrt(ps.reduce((a, p) => { const q = expect(p).pMiss; return a + q * (1 - q); }, 0));
    const rel = E > 0 ? Math.abs(obs - E) / E <= 0.15 : obs === 0;
    const z = SD > 0 ? Math.abs(obs - E) <= 2 * SD + 0.5 : obs === 0;
    L.push(`  ${pad(t === 'all' ? '全体' : t, 6)} ${lpad(ps.length, 3)}   ${lpad(obs, 4)}     ${lpad(pc(obs / ps.length), 6)}   ${lpad(f(E, 1), 6)}    ${pad(rel ? 'ok' : '外', 4)}  ${pad(z ? 'ok' : '外', 4)}  ${pad(verdict(rel || z), 4)}    ${t === 'all' ? '' : pc(d.err[t])}`);
  }

  // ミス後
  if (paired) {
    const first = [];   // 1回目のミスが「誤答」だった問題：2回目で当たったか
    const rethink = [];
    done.forEach((p, i) => {
      const r = recs[i];
      const kinds = (r.missKinds || []).filter((k) => k !== 'soft');
      if (!kinds.length || kinds[0] !== 'wrong') return;
      first.push({ ok: p.correct.misses === 1, n: expect(p).nKeys });
      // 考え直す時間：1回目のミスから、次に何か打つまで（ゲーム側の ms）
      const m1 = p.misses[0];
      const after = p.keys.map((k) => k.ms).concat(p.misses.slice(1).map((k) => k.ms), p.order ? [p.order.ms] : []).filter((v) => v > m1.ms).sort((a, b) => a - b)[0];
      if (after != null) rethink.push(after - m1.ms);
    });
    const obs = first.filter((x) => x.ok).length;
    const E = first.reduce((a, x) => a + d.retryOk * Math.pow(1 - d.slip, x.n), 0);
    const SD = Math.sqrt(first.reduce((a, x) => { const q = d.retryOk * Math.pow(1 - d.slip, x.n); return a + q * (1 - q); }, 0));
    const rel = E > 0 && Math.abs(obs - E) / E <= 0.15;
    const z = Math.abs(obs - E) <= 2 * SD + 0.5;
    L.push('');
    L.push(`ミス後（1回目が誤答だった ${first.length} 問）: 考え直して次で正解 ${obs} 問 = ${pc(first.length ? obs / first.length : null)}   仕様 ${pc(d.retryOk, 0)}（期待 ${f(E, 1)} 問 ± ${f(SD, 1)}）  ±15% ${rel ? 'ok' : '外'}  ±2SD ${z ? 'ok' : '外'}  判定: ${first.length ? verdict(rel || z) : '(該当なし)'}`);
    if (rethink.length) {
      const med = quantile(rethink, 0.5), want = (d.rethinkMs[0] + d.rethinkMs[1]) / 2;
      // 一様分布の標本中央値の誤差（SD ≒ 幅 ÷ 2√(n+2)）。n が 30 前後だと ±15% は 2.3SD ほどで、50 回に 1 回は偶然で外れる
      const sdMed = (d.rethinkMs[1] - d.rethinkMs[0]) / (2 * Math.sqrt(rethink.length + 2));
      L.push(`  考え直す時間: 中央 ${Math.round(med)}ms（${Math.round(Math.min(...rethink))}〜${Math.round(Math.max(...rethink))}ms、n=${rethink.length}）  仕様 ${d.rethinkMs[0]}〜${d.rethinkMs[1]}ms（中央 ${want}。この n での標本誤差 SD ≒ ${Math.round(sdMed)}ms）  判定（±15%）: ${rethink.length < 15 ? '(少)' : verdict(Math.abs(med / want - 1) <= 0.15)}`);
    }
    const dist = recs.filter((r) => r.distractMs > 0).length;
    const dE = recs.length * d.distract.p, dSD = Math.sqrt(dE * (1 - d.distract.p));
    L.push(`よそ見: ${dist} 問 = ${pc(dist / recs.length)}   仕様 ${pc(d.distract.p, 0)}（期待 ${f(dE, 1)} ± ${f(dSD, 1)}）  判定（±2SD）: ${verdict(Math.abs(dist - dE) <= 2 * dSD + 0.5)}`);
    const of = recs.filter((r) => r.onesFirst).length;
    const ofN = done.filter((p) => { const k = p.keys.filter((x) => x.ok).map((x) => x.key); return k.length >= 2 && k.every(isDigit) && k[0] !== k[k.length - 1]; }).length;
    const lucky = (run.eventCounts.order || 0) - recs.filter((r) => r.onesFirst === 'forgiven').length;
    L.push(`一の位から打ち始めた: ${of} 問（対象になりうる ${ofN} 問の ${pc(ofN ? of / ofN : null)}。仕様 ${pc(d.onesFirst, 0)}）  ゲームの order イベント ${run.eventCounts.order || 0}`);
    L.push(`  うち ${lucky} 回は、誤答のつもりで打った1文字目がたまたま答えの最後の数字で、ゲームが「一の位から打った」として見逃したもの（契約どおり。そのぶん、ゲームから見たミスは仕様より少し少なくなる）`);
  }

  // キーの間隔（ゲーム側。同じ問題の中で続けて受理されたキー）
  {
    const dig = [], sym = [];
    for (const p of done) {
      const ks = p.keys.filter((k) => k.ok);
      for (let i = 1; i < ks.length; i++) {
        if (ks[i].index !== ks[i - 1].index + 1) continue;
        if (p.misses.some((m) => m.ms > ks[i - 1].ms && m.ms < ks[i].ms)) continue;
        (isDigit(ks[i].key) && isDigit(ks[i - 1].key) ? dig : sym).push(ks[i].ms - ks[i - 1].ms);
      }
    }
    const want = (d.keyMs[0] + d.keyMs[1]) / 2;
    const med = quantile(dig, 0.5);
    L.push('');
    L.push(`キーの間隔（数字→数字、${dig.length} 回）: 中央 ${Math.round(med)}ms  ${Math.round(Math.min(...dig))}〜${Math.round(Math.max(...dig))}ms   仕様 ${d.keyMs[0]}〜${d.keyMs[1]}ms（中央 ${want}）  判定（中央 ±15%・範囲 ±50ms）: ${dig.length < 30 ? '(少)' : verdict(Math.abs(med / want - 1) <= 0.15 && Math.min(...dig) >= d.keyMs[0] - 50 && Math.max(...dig) <= d.keyMs[1] + 50)}`);
    if (sym.length) L.push(`キーの間隔（記号をはさむ、${sym.length} 回）: 中央 ${Math.round(quantile(sym, 0.5))}ms  ${Math.round(Math.min(...sym))}〜${Math.round(Math.max(...sym))}ms   仕様 ×1.15（中央 ${Math.round(want * 1.15)}）  判定（±15%）: ${sym.length < 30 ? '(少)' : verdict(Math.abs(quantile(sym, 0.5) / (want * 1.15) - 1) <= 0.15)}`);
  }
  // ボットの集計とゲームの集計が合っているか
  {
    const gFirst = done.filter((p) => p.correct.misses === 0).length;
    const bFirst = recs.filter((r) => r.misses === 0).length;
    const gMiss = run.eventCounts.miss || 0;
    const bMiss = run.problems.reduce((a, p) => a + p.misses, 0);
    L.push('');
    L.push(`ボットの集計とゲームの集計: 解いた ${recs.length}/${done.length}  初回正解 ${bFirst}/${gFirst}  ミス ${bMiss}/${gMiss}   判定: ${verdict(recs.length === done.length && bFirst === gFirst && bMiss === gMiss)}`);
    const an = {};
    for (const a of run.anomalies) an[a.type] = (an[a.type] || 0) + 1;
    L.push(`異常の記録: ${Object.keys(an).length ? Object.keys(an).map((k) => `${k}×${an[k]}`).join(' ') : '(なし)'}   タップの誤差 95%: ±${f(run.analysis && run.analysis.timing ? run.analysis.timing.p95abs : null, 1)}ms   タップが届くまで 中央 ${f(quantile(run.tapLat, 0.5), 1)}ms`);
  }
  return L.join('\n');
}

async function cmdPersona() {
  const n = Number(opt('problems', 300));
  const ids = String(opt('personas', 'aoi,yuki')).split(',');
  const seed = Number(opt('seed', 1));
  const out = outRoot('persona');
  await withBase(async (base) => {
    console.log(`# ペルソナの実走検証：各 ${n} 問（${ids.join(' と ')} を同時に）  出力 ${out}`);
    const rs = await Promise.all(ids.map((id, i) => playN(base, id, n, seed + i, path.join(out, id))));
    const text = rs.map((r, i) => analyzePersona(ids[i], r.run) + `\n（終了の理由: ${r.reason}）`).join('\n\n');
    fs.writeFileSync(path.join(out, 'persona.txt'), text + '\n');
    console.log('\n' + text);
  });
  console.log(`\n判定 NG の数: ${failures}   出力: ${path.join(out, 'persona.txt')}`);
}

/** すでにある run.json を集計し直す（検証スクリプトを直したときに、遊び直さずに済むように） */
function cmdReanalyze() {
  const dir = path.resolve(opt('out', '.'));
  for (const id of fs.readdirSync(dir)) {
    const file = path.join(dir, id, 'run.json');
    if (!DEFS[id] || !fs.existsSync(file)) continue;
    const run = JSON.parse(fs.readFileSync(file, 'utf8'));
    console.log(analyzePersona(id, run) + '\n');
  }
  console.log(`判定 NG の数: ${failures}`);
}

// ---------------------------------------------------------------- parallel
function runCli(args, env) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [path.join(__dirname, 'run.js')].concat(args), { stdio: ['ignore', 'ignore', 'pipe'], env: Object.assign({}, process.env, env || {}) });
    let err = '';
    child.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    child.on('close', (code) => resolve({ code, ms: Date.now() - t0, err }));
  });
}

async function cmdParallel() {
  const levels = String(opt('levels', '1,2,4')).split(',').map(Number);
  const seconds = Number(opt('seconds', 60));
  const video = argv.indexOf('--video') >= 0;
  const heavy = Number(opt('heavy', 0));   // stub に毎フレーム描かせるスプライトの数（本物のゲームの描画の重さのまね）
  const out = outRoot('parallel');
  const rows = [];
  console.log(`# 同時に走らせる本数と、結果の狂い（各 ${seconds} 秒${video ? '、録画つき' : ''}${heavy ? `、スプライト ${heavy} 個の描画つき` : ''}）  出力 ${out}`);
  for (const k of levels) {
    // 本数ぶんのサーバを別々のポートに立てる（ゲーム担当者がそれぞれ自分のサーバで走らせる状況と同じ）
    const srvs = [];
    for (let i = 0; i < k; i++) srvs.push(await serve.start({ port: 0 }));
    const jobs = srvs.map((srv, i) => {
      const id = i % 2 === 0 ? 'aoi' : 'yuki';
      const dir = path.join(out, `p${k}-${i + 1}-${id}`);
      const args = ['--url', `${srv.url}dev/stub-game.html?seed=${31 + i}&dur=100000&gap=150&mix=25,35,30,10${heavy ? '&heavy=' + heavy : ''}`, '--persona', id, '--seconds', String(seconds), '--seed', String(7 + i), '--out', dir, '--quiet'];
      if (video) args.push('--video');
      return runCli(args).then((r) => ({ r, dir, id }));
    });
    const done = await Promise.all(jobs);
    for (const srv of srvs) await srv.close();
    for (const { r, dir, id } of done) {
      let run = null;
      try { run = JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8')); } catch (e) { /* 失敗した回 */ }
      if (!run) { rows.push({ k, id, failed: true, err: r.err.slice(0, 200) }); continue; }
      const A = run.analysis;
      // ゲーム側の計測（correct イベントの firstKeyMs）とボットの計画の差
      const recs = run.problems.filter((p) => p.outcome === 'solved');
      const cor = run.events.filter((e) => e.type === 'correct');
      const dev = [];
      if (recs.length === cor.length) recs.forEach((p, i) => { if (p.blockedMs === 0 && p.seenLagMs <= 150 && cor[i].key === p.key) dev.push(cor[i].firstKeyMs - (p.planThinkMs + p.distractMs)); });
      const b0 = run.bursts.filter((b) => b.label === 'correct' && b.frames.length).map((b) => b.frames[0].ms);
      const bl = [];
      for (const b of run.bursts) for (const fr of b.frames.slice(1)) bl.push(fr.ms - fr.want);
      rows.push({
        k, id, solved: A.solved, perMin: A.perMin,
        tapP50: quantile(run.tapLat, 0.5), tapP95: quantile(run.tapLat, 0.95),
        errP95: A.timing ? A.timing.p95abs : null, errMax: A.timing ? A.timing.maxAbs : null, late: A.timing ? A.timing.late : null,
        devMean: mean(dev), devP95: quantile(dev.map(Math.abs), 0.95), devMax: dev.length ? Math.max(...dev.map(Math.abs)) : null,
        fps: A.fps.probe ? A.fps.probe.avg : null, fpsMin: A.fps.probe ? A.fps.probe.min : null, long: A.fps.probe ? A.fps.probe.long : null, worst: A.fps.probe ? A.fps.probe.worstMs : null,
        rtt: run.bot.pollRttMs, burst0: quantile(b0, 0.5), burst0Max: b0.length ? Math.max(...b0) : null, burstLate: bl.length ? Math.max(...bl) : null,
        drops: (A.anomalies.dropped || 0) + (A.anomalies['tap-lost'] || 0), errors: run.errors.length,
      });
    }
  }
  const L = [];
  L.push('本数 役    解いた  タップが届くまで   タップの誤差      考えた時間のずれ(ゲーム側−計画)   fps(平均/最小)  50ms超  読み取り  連写1枚目   連写の遅れ  取りこぼし');
  L.push('                     中央 / p95        95% / 最大 / 遅刻   平均 / 95% / 最大                                 最長     往復      中央/最大   最大');
  for (const r of rows) {
    if (r.failed) { L.push(`${lpad(r.k, 3)}  ${pad(r.id, 5)} 失敗 ${r.err}`); continue; }
    L.push(`${lpad(r.k, 3)}  ${pad(r.id, 5)} ${lpad(r.solved, 4)}   ${lpad(f(r.tapP50, 1), 5)} / ${lpad(f(r.tapP95, 1), 5)}ms   ±${lpad(f(r.errP95, 1), 5)} / ${lpad(f(r.errMax, 0), 3)} / ${lpad(r.late, 2)}    ${lpad(f(r.devMean, 1), 6)} / ±${lpad(f(r.devP95, 1), 5)} / ${lpad(f(r.devMax, 0), 4)}ms        ${lpad(f(r.fps, 1), 5)} / ${lpad(f(r.fpsMin, 1), 5)}   ${lpad(r.long, 3)} ${lpad(f(r.worst, 0), 4)}ms  ${lpad(f(r.rtt, 1), 5)}ms  +${lpad(f(r.burst0, 0), 3)}/+${lpad(f(r.burst0Max, 0), 3)}ms  +${lpad(f(r.burstLate, 0), 4)}ms   ${lpad(r.drops, 3)}`);
  }
  const text = L.join('\n');
  fs.writeFileSync(path.join(out, 'parallel.txt'), text + '\n');
  fs.writeFileSync(path.join(out, 'parallel.json'), JSON.stringify(rows, null, 1));
  console.log('\n' + text);
  console.log(`\n出力: ${path.join(out, 'parallel.txt')}`);
}

// ---------------------------------------------------------------- capture
// stub の clock=1 のます目（画面の左下。10ms きざみの時刻）を画像から読む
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
/** 画像に写っている時刻（ボットの T）。nearT はだいたいの見当 */
async function shownT(file, run, nearT) {
  const v = await readClock(file);
  if (v == null) return null;
  const want = Math.floor((nearT + run.bot.t0 - run.bot.clockOff) / 10);
  let d = v - (want & 0xffff);
  if (d > 32768) d -= 65536;
  if (d < -32768) d += 65536;
  return nearT + d * 10 + 5;
}

async function cmdCapture() {
  const seconds = Number(opt('seconds', 45));
  const out = outRoot('capture');
  await withBase(async (base) => {
    console.log(`# 連写は「その瞬間」を捉えているか（${seconds} 秒、fast 役で正解をたくさん作る）  出力 ${out}`);
    const persona = bot.persona('fast', { seed: 5 });
    const s = await bot.launch({ viewport: 'ipad', out, player: 'aoi', video: argv.indexOf('--video') >= 0, burstPlan: { correct: { first: 40, every: 1 }, miss: { first: 5, every: 1 } }, maxBursts: 60 });
    await s.goto(`${base}dev/stub-game.html?seed=77&dur=100000&gap=700&clock=1`);
    await bot.playDefault(s.page, persona, { ms: seconds * 1000 });
    const run = await s.finish({ persona: bot.describe(persona) });
    bot.report(run, { out });
    const cb = run.bursts.filter((b) => b.label === 'correct' && b.frames.length);
    const first = [], labelErr = [], perShot = [];
    for (const b of cb) {
      for (let i = 0; i < b.frames.length; i++) {
        const fr = b.frames[i];
        const t = await shownT(path.join(out, fr.file), run, fr.T);
        if (t == null) continue;
        labelErr.push(t - fr.T);
        if (i === 0) first.push(t - b.T0);   // 画面に写っている時刻 − ゲームが正解を処理した時刻（＝タップが届いた時刻）
      }
      for (let i = 1; i < b.frames.length; i++) perShot.push(b.frames[i].ms - b.frames[i].want);
    }
    const L = [];
    L.push(`正解の連写 ${cb.length} 回（1回 ${cb.length ? cb[0].frames.length : 0} 枚）`);
    L.push(`1枚目に写っているのは、タップが届いてから: 中央 +${f(quantile(first, 0.5), 0)}ms  最小 +${f(Math.min(...first), 0)}ms  p90 +${f(quantile(first, 0.9), 0)}ms  最大 +${f(Math.max(...first), 0)}ms   判定（中央 ≤50ms・p90 ≤80ms）: ${verdict(first.length > 0 && quantile(first, 0.5) <= 50 && quantile(first, 0.9) <= 80)}`);
    L.push(`  ラベル上の1枚目: 中央 +${f(quantile(cb.map((b) => b.frames[0].ms), 0.5), 0)}ms  最大 +${Math.max(...cb.map((b) => b.frames[0].ms))}ms`);
    L.push(`ラベル（+○ms）と、画面に写っている実際の時刻の差: ${labelErr.length} 枚  平均 ${f(mean(labelErr), 1)}ms  ${Math.min(...labelErr)}〜${Math.max(...labelErr)}ms   判定（平均 ±15ms・全部 ±40ms）: ${verdict(labelErr.length > 0 && Math.abs(mean(labelErr)) <= 15 && labelErr.every((x) => Math.abs(x) <= 40))}`);
    L.push(`2枚目以降の、ねらった時刻からの遅れ: 中央 ${f(quantile(perShot, 0.5), 0)}ms  最大 ${f(Math.max(...perShot), 0)}ms`);
    L.push(`タップを出してからページに届くまで: 中央 ${f(quantile(run.tapLat, 0.5), 1)}ms  p95 ${f(quantile(run.tapLat, 0.95), 1)}ms`);
    const text = L.join('\n');
    fs.writeFileSync(path.join(out, 'capture.txt'), text + '\n');
    console.log('\n' + text);
  });
  console.log(`\n判定 NG の数: ${failures}   出力: ${out}`);
}

const CMDS = { persona: cmdPersona, reanalyze: cmdReanalyze, parallel: cmdParallel, capture: cmdCapture };
if (require.main === module) {
  if (!CMDS[CMD]) {
    console.log('使い方: node tools/playtest/verify.js persona|parallel|capture [オプション]   （ファイルの先頭の説明を参照）');
    process.exit(2);
  }
  Promise.resolve(CMDS[CMD]()).then(() => process.exit(failures ? 1 : 0), (e) => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
}

module.exports = { analyzePersona, readClock, shownT };
