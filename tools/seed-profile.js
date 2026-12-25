#!/usr/bin/env node
/*
 * 「何週間か遊んだ子」の保存データを作る（せいちょうノート・ランチャーの確認用）。
 * KG.Learn を本物のまま回し、仮想の子ども（あおい型・ゆき型）に 1日 2〜3 回 × 21 日ぶん解かせる。
 *
 *   node tools/seed-profile.js                         あおい・ゆきの2人ぶんを、バックアップの形（KG.Store.importAll で読める）で標準出力へ
 *   node tools/seed-profile.js --out /tmp/seed.json    ファイルへ。おうちの人ページの「読み込み」に貼ってもよい
 *   node tools/seed-profile.js --format storage        localStorage にそのまま入れる形 { "kg1:p:aoi": "…", "kg1:p:yuki": "…" }
 *   オプション: --kid aoi|yuki|both（既定 both） --days 21 --seed 1 --end 2026-12-25T17:00（最後の日。既定は今）
 *               --rest 0.14（休む日の割合。最初の日と最後の日は必ず遊ぶ） --quiet
 *               --bad-last 1（最後の日を「良くない日」にする：1回だけ・9問・半分ほどまちがい・いつもの2倍おそい。
 *                             無理にほめていないか・数字をごまかしていないかを見る用）
 *
 *   Playwright から：
 *     const seed = require('./tools/seed-profile.js').build({ days: 21, end: Date.now() });
 *     await context.addInitScript((kv) => { for (const k in kv) localStorage.setItem(k, kv[k]); }, seed.storage);
 *
 * ここで決めたこと:
 * - 子どものモデルは tools/sim-learn.js と同じ（やさしいスキルほど正確で速い。あおい型は 7・8 のだんが弱い。
 *   ゆき型は通分・逆算・3.14 が弱い。解くたびに少しずつ速く正確になる）。
 * - 1回＝ゲーム1プレイ（ゲームA型 28〜34問 と ゲームB型 16〜24問 を交互に）。プレイごとに startSession / endSession と
 *   sessions への記録を行う。形はゲーム本体（zuba/game.js・nobori/game.js）の保存に合わせてある：
 *     ゲームA … sessions { t, game:'zuba', n, ok, avgMs, score（＝集めた星）, rush, ikioi, sec }、games.zuba { battles, bestStars, … }
 *     ゲームB … sessions { t, game:'nobori', n, ok, avgMs, score（＝高度 m） }、games.nobori { v, plays, best, total, … }
 *   ただし星の数・高度そのものは、ゲームの式ではなく「それらしい大きさ」の仮の値（速いほど多い）。
 * - 3日に1回ほど「うでだめし」を1〜2種目（毎回同じ中身なので、タイムがだんだん縮む）。
 * - 1日の終わりに KG.Growth.snapshot（「まえ → いま」の控え）を取る。ゆびならしは済んだことにする。
 */
'use strict';
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
const L = require(path.join(root, 'shared', 'learn.js'));
const Store = require(path.join(root, 'shared', 'store.js'));
const Growth = require(path.join(root, 'shared', 'growth.js'));

const DAY = 86400000;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function normal(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
const lognormal = (r, s) => Math.exp(s * normal(r));

// ------------------------------------------------------------ 子どものモデル（tools/sim-learn.js と同じ）
function makeKid(name, rng) {
  const grade = name === 'aoi' ? 2 : 5, track = L.skillsFor(grade), base = {};
  track.forEach((s, i) => {
    const x = i / (track.length - 1);
    if (grade === 2) {
      if (s.group === 'g2_ahead') base[s.id] = { p: 0.6, f: 2.2, floor: 0.75, rate: 0.985 };
      else base[s.id] = { p: 0.95 - 0.10 * x, f: 1.0 + 0.6 * x, floor: 0.7, rate: 0.996 };
      if (s.id === 'mul_7' || s.id === 'mul_8') base[s.id] = { p: 0.70, f: 2.0, floor: 0.75, rate: 0.992 };
    } else {
      const g = s.group;
      base[s.id] = g === 'g5_base' ? { p: 0.97, f: 0.75, floor: 0.6, rate: 0.997 }
        : g === 'g5_int' ? { p: 0.93, f: 1.0, floor: 0.7, rate: 0.996 }
        : g === 'g5_dec' ? { p: 0.92, f: 1.05, floor: 0.7, rate: 0.996 }
        : g === 'g5_frac' ? { p: 0.90, f: 1.15, floor: 0.7, rate: 0.996 }
        : { p: 0.88, f: 1.2, floor: 0.7, rate: 0.996 };
      if (s.id === 'frac_add_diff' || s.id === 'frac_sub_diff') base[s.id] = { p: 0.65, f: 1.7, floor: 0.75, rate: 0.992 };
      if (s.id === 'inverse') base[s.id] = { p: 0.68, f: 1.6, floor: 0.75, rate: 0.992 };
      if (s.id === 'pi_mul') base[s.id] = { p: 0.65, f: 1.8, floor: 0.7, rate: 0.992 };
      if (s.id === 'trick_dist') base[s.id] = { p: 0.75, f: 1.5, floor: 0.75, rate: 0.994 };
      if (s.id === 'mul_2d2d') base[s.id] = { p: 0.6, f: 1.5, floor: 0.8, rate: 0.995 };
    }
  });
  const ns = {}, nk = {};
  const keyMs = grade === 2 ? 430 : 270;
  function abilityId(p) {
    if (p.skill === 'mul_mix') { const a = Number(p.key.split('\u00d7')[0]); return base['mul_' + a] ? 'mul_' + a : p.skill; }
    if (p.skill === 'mul_blank') { const m = /(\d)\u00d7/.exec(p.key); if (m && (m[1] === '7' || m[1] === '8')) return 'mul_' + m[1]; }
    return p.skill;
  }
  return {
    name, grade, keyMs,
    solve(p, par, now, first) {
      const id = abilityId(p), b = base[id] || { p: 0.85, f: 1.3, floor: 0.8, rate: 0.99 };
      const s = ns[id] || 0, k = nk[p.key] || 0;
      let pOk = 1 - (1 - b.p) * Math.pow(b.rate, s) * Math.pow(0.75, k);
      let fac = b.floor + (b.f - b.floor) * Math.pow(b.rate, s) * Math.pow(0.9, k);
      if (this.tired) { pOk *= 0.55; fac *= 2; }                    // 良くない日（--bad-last）
      const sk = L.skill(p.skill);
      const easyStep = !!(p.chain && (p.chain.bridge || p.chain.light));
      let think = Math.max(350, (easyStep ? (grade >= 5 ? 1300 : 1900) : sk.targetMs) * fac * lognormal(rng, 0.3));
      const n = p.answer.keys.length;
      let type = 0;
      for (let i = 1; i < n; i++) type += keyMs * lognormal(rng, 0.25);
      const res = { ms: 0, firstKeyMs: 0, misses: 0, revealed: false, assisted: false, quickFix: false, noTime: !!first, now };
      let extra = 0;
      if (rng() > (easyStep ? Math.max(pOk, 0.97) : pOk)) {
        res.misses = 1;
        if (rng() < 0.12) { res.quickFix = true; extra = 500; }
        else if (rng() < 0.7) extra = 1500 + rng() * 2000;
        else { res.misses = 2; res.revealed = true; extra = 5000 + rng() * 3000; }
      } else if (think > par.revealAt) { res.assisted = true; res.revealed = true; think = par.revealAt + 1200; }
      else if (think > par.assistAt) { res.assisted = true; think = Math.max(think, par.assistAt + 600); }
      res.firstKeyMs = Math.round(think);
      res.ms = Math.round(think + type + extra);
      ns[id] = s + 1; nk[p.key] = k + 1;
      return res;
    },
  };
}

// ------------------------------------------------------------ 1プレイの頼み方（tools/sim-learn.js の game / chain と同じ）
function planner(mode, st, rng, per) {
  if (mode === 'zuba') {
    const duel = st.grade >= 5 ? 4 : 3;
    return function (i, now, ctx) {
      if (i === 0) return { tier: 'sure' };
      if (i <= 7) return { tier: 'easy' };
      if (i <= 7 + duel) return { tier: 'core' };
      if (i <= 13 + duel) return { tier: 'easy', maxKeys: st.grade >= 5 ? 5 : 3 };
      if (i < per - 5) {
        if (ctx.reviewsLeft > 0 && L.peekDue(st, now) > 0 && rng() < 0.3) { ctx.reviewsLeft--; return { tier: 'review', fallback: 'core' }; }
        return { tier: rng() < 0.7 ? 'easy' : 'core' };
      }
      if (i < per - 2) return { tier: st.grade >= 5 ? 'core' : 'easy' };
      if (i === per - 2) return L.peekDue(st, now) > 0 ? { tier: 'review', fallback: 'hard' } : { tier: 'hard' };
      return { tier: 'sure' };
    };
  }
  let left = 0, kind = 'launch', from = null;
  return function (i, now) {
    if (i === 0) { kind = 'launch'; left = 4; from = null; return { tier: 'sure' }; }
    if (left <= 0) {
      if (kind !== 'step') { kind = 'step'; left = rng() < 0.4 ? 2 : 1; }
      else if (rng() < 0.6) { kind = 'chain'; left = 4 + Math.floor(rng() * 3); from = null; }
      else { kind = 'dash'; left = 5; }
    }
    left--;
    if (kind === 'step') return L.peekDue(st, now) > 0 ? { tier: 'review', fallback: 'core' } : { tier: rng() < 0.8 ? 'core' : 'hard' };
    if (kind === 'dash') return { tier: 'easy', maxKeys: st.grade >= 5 ? 5 : 3 };
    return { tier: kind === 'launch' ? 'sure' : 'easy', chain: true, getFrom: () => from, setFrom: (v) => { from = v; }, cut: () => { left = 0; } };
  };
}

const DRILL_PLAN = {
  aoi: ['kuku_5', 'tashi10', 'kuku_2', 'carry', 'kuku_5', 'kuku_3', 'kuku_2', 'borrow', 'kuku_5', 'carry', 'kuku_7', 'kuku_3', 'kuku_5', 'kuku_7', 'carry', 'kuku_2'],
  yuki: ['kuku_all_5', 'div_all', 'sq', 'kuku_all_5', 'pi', 'div_all', 'fracdec', 'kuku_all_5', 'pi', 'sq', 'div_all', 'kuku_all_5', 'pi', 'fracdec', 'sq', 'kuku_all_5'],
};

// ------------------------------------------------------------ 1人ぶん
function simulate(id, opts) {
  const rng = mulberry32(opts.seed * 1000 + (id === 'aoi' ? 1 : 2));
  const kid = makeKid(id, rng);
  const p = Store.load(id);
  const st = p.learn;
  const end = opts.end, days = opts.days;
  let plays = 0, drillI = 0;
  const best = { zuba: 0, nobori: 0 }, count = { zuba: 0, nobori: 0 }, total = { zuba: 0, nobori: 0 };
  let maxIkioi = 0;
  p.createdAt = end - (days - 1) * DAY - 5 * 3600000;

  function solveOne(prob, now, first) {
    const par = L.par(st, prob);
    const res = kid.solve(prob, par, now, first);
    const rep = L.report(st, prob, res);
    return { res, rep, par };
  }

  function play(game, t0, short) {
    const per = short ? 9 : game === 'zuba' ? 28 + Math.floor(rng() * 7) : 16 + Math.floor(rng() * 9);
    let now = t0, n = 0, ok = 0, sum = 0, timed = 0, score = 0, streak = 0, topStreak = 0;
    L.startSession(st, now);
    const plan = planner(game, st, rng, per), ctx = { reviewsLeft: 3 };
    for (let i = 0; i < per; i++) {
      const ask = plan(i, now, ctx);
      let prob = null;
      if (ask.chain) {
        prob = L.nextChain(st, { from: ask.getFrom(), tier: ask.tier, rng, now, maxKeys: ask.maxKeys });
        if (!prob) { ask.cut(); prob = L.next(st, { tier: 'easy', rng, now }); ask.setFrom(null); } else ask.setFrom(prob.answer.text);
      } else {
        prob = L.next(st, { tier: ask.tier, rng, now, maxKeys: ask.maxKeys });
        if (!prob) prob = L.next(st, { tier: ask.fallback || 'core', rng, now });
      }
      const r = solveOne(prob, now, i === 0);
      const clean = r.res.misses === 0 && !r.res.revealed && !r.res.assisted;
      n++;
      if (clean) { ok++; sum += r.res.ms; timed++; }
      streak = clean ? streak + 1 : 0;
      topStreak = Math.max(topStreak, streak);
      // 仮の戦果（ゲーム本体の式ではない）：A は速いほど星が多い、B は問題の重さ（par.T）× 速さ ぶん のぼる
      const w = r.par.T / 1000, rank = r.rep.rank === 'S' ? 1.5 : r.rep.rank === 'A' ? 1.15 : clean ? 0.9 : 0.4;
      score += game === 'zuba' ? (r.rep.rank === 'S' ? 3 : r.rep.rank === 'A' ? 2 : clean ? 1 : 0) : w * rank * 11;
      now += r.res.ms + (game === 'zuba' ? 900 : 500);
    }
    L.endSession(st, now);
    score = Math.round(score);
    best[game] = Math.max(best[game], score);
    total[game] += score;
    count[game]++;
    const avgMs = timed ? Math.round(sum / timed) : null;
    if (game === 'zuba') {
      maxIkioi = Math.max(maxIkioi, topStreak);
      p.sessions.push({ t: now, game, n, ok, avgMs: avgMs || 0, score, rush: 0, ikioi: topStreak, sec: Math.round((now - t0) / 1000) });
    } else p.sessions.push({ t: now, game, n, ok, avgMs, score });
    plays++;
    return now + 15000;
  }

  function drill(t0) {
    const plan = DRILL_PLAN[id], did = plan[drillI % plan.length];
    drillI++;
    const probs = L.drill(st, did, rng);
    if (!probs.length) return t0;
    let now = t0, total = 0, misses = 0;
    L.startSession(st, now);
    probs.forEach((prob, i) => {
      const r = solveOne(prob, now, false);
      total += r.res.ms; misses += r.res.misses;
      now += r.res.ms + 150;
    });
    L.reportDrill(st, did, { ms: total, misses, now });
    L.endSession(st, now);
    return now + 20000;
  }

  for (let d = 0; d < days; d++) {
    const rest = d > 0 && d < days - 1 && rng() < opts.rest;
    const base = end - (days - 1 - d) * DAY - 4 * 3600000;
    if (rest) continue;
    if (opts.badLast && d === days - 1 && days > 1) {
      kid.tired = true;
      Growth.snapshot(p, play('zuba', base, true));
      kid.tired = false;
      continue;
    }
    const sessions = rng() < 0.45 ? 3 : 2;
    let t = base;
    for (let s = 0; s < sessions; s++) {
      if (s === 1) t = Math.max(t, base + 20 * 60000);
      if (s === 2) t = Math.max(t, base + 3 * 3600000);
      const game = (plays + (id === 'yuki' ? 1 : 0)) % 2 === 0 ? 'zuba' : 'nobori';
      t = play(game, t);
      if (game === 'nobori' && d >= 1 && rng() < 0.85) t = drill(t);
    }
    Growth.snapshot(p, t);
  }

  p.sessions = p.sessions.slice(-Store.MAX_SESSIONS);
  p.games.zuba = Object.assign(p.games.zuba || {}, { battles: count.zuba, bestStars: best.zuba, bestRush: 0, maxIkioi, totalStars: total.zuba, fracOk: 0 });
  p.games.nobori = Object.assign(p.games.nobori || {}, { v: 1, plays: count.nobori, best: best.nobori, total: total.nobori, bestRun: null, lastRun: null, chara: '' });
  p.games.launcher = Object.assign(p.games.launcher || {}, { warm: 1 });
  Store.save(p);
  return p;
}

function build(o) {
  o = o || {};
  const opts = {
    kid: o.kid || 'both',
    days: Math.max(1, Number(o.days || 21)),
    seed: Number(o.seed || 1),
    end: typeof o.end === 'number' ? o.end : o.end ? new Date(o.end).getTime() : Date.now(),
    rest: o.rest == null ? 0.14 : Number(o.rest),
    badLast: !!(o.badLast || o['bad-last']),
  };
  if (!isFinite(opts.end)) throw new Error('--end の日付が読めない: ' + o.end);
  Store._useStorage(Store._memoryStorage());
  const ids = opts.kid === 'both' ? ['aoi', 'yuki'] : [opts.kid];
  const profiles = {};
  ids.forEach((id) => {
    if (id !== 'aoi' && id !== 'yuki') throw new Error('--kid は aoi / yuki / both');
    profiles[id] = simulate(id, opts);
  });
  const backup = Store.exportAll();
  const storage = {};
  ids.forEach((id) => { storage['kg1:p:' + id] = JSON.stringify(profiles[id]); });
  return { profiles, backup, storage, opts };
}

function describe(p, end) {
  const sm = L.summary(p.learn, end), stars = [0, 0, 0, 0];
  sm.skills.forEach((s) => { stars[s.stars]++; });
  return `${p.name}（小${p.grade}）: ${sm.totals.n} 問 / ${sm.totals.days} 日 / プレイ ${p.sessions.length} 回 / スキル ${sm.skills.length}（★0〜3: ${stars.join(' ')}）` +
    ` / 復習待ち ${sm.weak.length} / 克服 ${sm.cleared.length} / うでだめし ${sm.drills.filter((d) => d.best).length} 種目 / きょう ${sm.today.n} 問「${sm.highlight.text}」/ ${(JSON.stringify(p).length / 1024).toFixed(0)}KB`;
}

if (require.main === module) {
  const args = {};
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a.startsWith('--')) { const k = a.slice(2); const v = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : '1'; args[k] = v; }
  }
  if (args.help) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\n?/, '')); process.exit(0); }
  const warn = console.warn;
  console.warn = () => {};                       // KG.Store の「新しく作った」などの知らせは出さない
  const out = build(args);
  console.warn = warn;
  const text = args.format === 'storage' ? JSON.stringify(out.storage) : out.backup;
  if (args.out) fs.writeFileSync(args.out, text);
  else process.stdout.write(text + '\n');
  if (!args.quiet) Object.keys(out.profiles).forEach((id) => console.error(describe(out.profiles[id], out.opts.end)));
}

module.exports = { build, describe };
