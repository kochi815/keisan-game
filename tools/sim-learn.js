#!/usr/bin/env node
/*
 * KG.Learn のシミュレーション。仮想の子ども2人で 1日3セッション×40問 を30日ぶん回し、出題の流れを表にして判定する。
 *
 *   node tools/sim-learn.js                       auto（エンジン任せ）の表を2人ぶん出し、つづけて
 *                                                 呼ばれ方3種（auto / ゲームA型 / ゲームB型）× 乱数8通りの比較表と判定を出す。× があれば終了コード 1
 *                                                 判定は「8通りのうち、いちばん悪い1つを除いた値」で見る（ALLOW）。3通りの いちばん悪い値 で決めていたときは、
 *                                                 出題の中身が同じでも乱数の並びが変わるだけで × が 0〜3 件ゆれた（12通りにすると、直す前の版でも 11 件）。
 *                                                 運では起きないはずのこと（予定より早い復習・ほかの学年の問題・保存の大きさ）は、1通りでもあれば ×
 *   node tools/sim-learn.js --mode game           ゲームAに近い呼び方だけ（sure / easy / core の一騎打ち / review / hard）
 *   node tools/sim-learn.js --mode chain          ゲームBに近い呼び方だけ（連鎖 5〜6割 ＋ 流星ダッシュ ＋ ふみきり星）
 *   node tools/sim-learn.js --kid aoi --days 30 --seed 1 --first 40 --seeds 5 --quiet
 *   node tools/sim-learn.js --scenarios [--detail] 条件を変えた子ども（とても速い／遅い／ミスが多い／1つだけ極端に苦手／3日休む／
 *                                                 1日1回だけ／学年を切り替える）だけを回す。ふだんの実行でも最後に回る
 *   node tools/sim-learn.js --steady               同じ速さで解き続ける子（流暢の目安の 0.7・1.0・1.5・2.2 倍 × 小2・小5）だけを回す。
 *                                                 1回 35 問 × 12 回。回ごとの S / A / B の割合の表（しんそくが回を追って減らないか）。ふだんの実行でも最後に回る
 *   node tools/sim-learn.js --steady --learn <別の版の learn.js>   直す前・後をくらべる（--learn はどの実行にも付けられる）
 *
 * 出す表: 最初の30問 / 日ごとの tier 配分・正答率・平均秒・S A B・スキルの種類と偏り・星の数・新しく開いたスキル /
 *   SRS の項目数と箱の分布 / 復習が間隔どおりに出たか / 重複率 / 状態の大きさ / 苦手スキルの出題回数と星の推移。
 *
 * 子どものモデル（ここで決めたこと）:
 * - あおい型（小2）: 小2の内容は正答率 85〜95%（やさしいスキルほど高い）、考える時間は目安の 1.0〜1.6 倍。
 *   九九の7・8の段だけ弱い（正答率 70%・目安の2倍）。小3の先取りは習っていない（60%・2.2倍）。
 * - ゆき型（小5）: 基礎は速く正確（97%・0.75倍）。分数の通分・逆算・3.14 が弱い（65〜68%・1.6〜1.8倍）。
 * - どちらも、同じスキルを解くたびにほんの少し（ミスと遅さが 0.4〜0.8% ずつ縮む。100問で 3〜5 割）、
 *   同じ問題を解くたびにもう少し（ミス 25%・遅さ 10% ずつ縮む）、速く正確になる。新しく開くスキルにも実力差がある。
 * - 考える時間は対数正規（σ=0.3）でばらつく。打鍵は あおい 430ms・ゆき 270ms／キー。
 * - まちがえた後: 12% は指すべり（すぐ直す）、残りは 70% が自力で直し、30% は2回目もミスして答えを見る。
 * - 手が止まって par.assistAt を過ぎたら「助けが出た」、par.revealAt を過ぎたら「答えを見た」になる。
 * - 型のむずかしさ（やさしい型・むずかしい型）の差と、時間の圧によるミスの増え方はモデルに入れていない。
 */
'use strict';
const path = require('path');

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) { const k = a.slice(2); const v = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : '1'; args[k] = v; }
}
// --learn <path>：別の版の learn.js で回す（直す前・後をくらべる用）
const L = require(args.learn ? path.resolve(args.learn) : path.join(__dirname, '..', 'shared', 'learn.js'));
const DAYS = Number(args.days || 30), SESS = Number(args.sessions || 3), PER = Number(args.per || 40);
const MODE = args.mode || '', SEED = Number(args.seed || 1), FIRST = Number(args.first || 30), SEEDS = Number(args.seeds || 8);
const ALLOW = SEEDS >= 6 ? Math.max(1, Math.floor(SEEDS / 8)) : 0;      // 判定で除いてよい「いちばん悪い」乱数の数（6通り以上で 1、16 通りで 2）
const KIDS = args.kid ? [args.kid] : ['aoi', 'yuki'];
const QUIET = !!args.quiet;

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
const pct = (x) => (x == null || isNaN(x) ? '  - ' : (x * 100).toFixed(0).padStart(3) + '%');
const sec = (ms) => (ms == null || isNaN(ms) ? '  - ' : (ms / 1000).toFixed(1).padStart(4));
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const median = (a) => { if (!a.length) return NaN; const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };

// ------------------------------------------------------------ 子どものモデル
function makeKid(name, rng, custom) {
  const grade = custom ? custom.grade : name === 'aoi' ? 2 : 5, track = L.skillsFor(grade), base = {};
  track.forEach((s, i) => {
    const x = i / (track.length - 1);
    if (custom) base[s.id] = Object.assign({ floor: 0.7, rate: 0.996 }, custom.base(s, x), (custom.weak || {})[s.id]);
    else if (grade === 2) {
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
  let total = 0;
  const keyMs = custom && custom.keyMs ? custom.keyMs : grade === 2 ? 430 : 270;
  // 九九の「まぜ」は、その段の実力で解く（7×8 は 7のだんの実力）
  function abilityId(p) {
    if (p.skill === 'mul_mix') { const a = Number(p.key.split('\u00d7')[0]); return base['mul_' + a] ? 'mul_' + a : p.skill; }
    if (p.skill === 'mul_blank') { const m = /(\d)\u00d7/.exec(p.key); if (m && (m[1] === '7' || m[1] === '8')) return 'mul_' + m[1]; }
    return p.skill;
  }
  return {
    name, grade, keyMs,
    weak: custom ? Object.keys(custom.weak || {}) : grade === 2 ? ['mul_7', 'mul_8'] : ['frac_add_diff', 'frac_sub_diff', 'inverse', 'pi_mul'],
    // 1問解く → report に渡す result
    solve(p, par, now, first) {
      const id = abilityId(p), b = base[id] || { p: 0.85, f: 1.3, floor: 0.8, rate: 0.99 };
      const s = ns[id] || 0, k = nk[p.key] || 0;
      const pOk = 1 - (1 - b.p) * Math.pow(b.rate, s) * Math.pow(0.75, k);
      const fac = b.floor + (b.f - b.floor) * Math.pow(b.rate, s) * Math.pow(0.9, k);
      const sk = L.skill(p.skill);
      // 連鎖の「つなぎ」「息つぎ」の1手（42−40, 141−5）は、帰属先のスキル（3けたのひき算など）よりずっと軽い
      const easyStep = !!(p.chain && (p.chain.bridge || p.chain.light));
      let think = Math.max(350, (easyStep ? (grade >= 5 ? 1300 : 1900) : sk.targetMs) * fac * lognormal(rng, 0.3));
      if (custom && custom.warmup && total < custom.warmup) think = think * 3 + 1500;      // はじめての画面：キーをさがす・ながめる
      total++;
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
    truth(id) { const b = base[id], s = ns[id] || 0; return { p: 1 - (1 - b.p) * Math.pow(b.rate, s), f: b.floor + (b.f - b.floor) * Math.pow(b.rate, s), n: s }; },
  };
}

// ------------------------------------------------------------ セッションの呼び方
// それぞれ「次の1問をどう頼むか」を返す。null を返されたら（review / 連鎖）別の頼み方にする
function planner(mode, st, rng) {
  if (mode === 'game') {            // ゲームA：①先陣 → ②一騎打ち → ③流星タイム → ④大乱戦 → ⑤総大将
    const duel = st.grade >= 5 ? 4 : 3;
    return function (i, now, ctx) {
      if (i === 0) return { tier: 'sure' };
      if (i <= 8) return { tier: 'easy' };
      if (i <= 8 + duel) return { tier: 'core' };
      if (i <= 15 + duel) return { tier: 'easy', maxKeys: st.grade >= 5 ? 5 : 3 };
      if (i <= 33) {
        if (ctx.reviewsLeft > 0 && L.peekDue(st, now) > 0 && rng() < 0.3) { ctx.reviewsLeft--; return { tier: 'review', fallback: 'core' }; }
        return { tier: rng() < 0.7 ? 'easy' : 'core' };
      }
      if (i <= 37) return { tier: st.grade >= 5 ? 'core' : 'easy' };
      if (i === 38) return L.peekDue(st, now) > 0 ? { tier: 'review', fallback: 'hard' } : { tier: 'hard' };
      return { tier: 'sure' };
    };
  }
  if (mode === 'chain') {           // ゲームB：ランチ連鎖 →（くも連鎖 4〜6問 / 流星ダッシュ 5問）の間に ふみきり星 1〜2問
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
  return function () { return { tier: 'auto' }; };
}

// ------------------------------------------------------------ 1人ぶんの実行
function run(kidName, mode, seed) {
  const rng = mulberry32((seed || SEED) * 1000 + (kidName === 'aoi' ? 1 : 2));
  const kid = makeKid(kidName, rng), st = L.create(kid.grade, { rng });
  const track = L.skillsFor(kid.grade);
  let now = new Date(2026, 3, 6, 16, 0, 0).getTime();          // 4月6日（月）16:00 から
  const days = [], firstLog = [], reviews = [], weakLog = {};
  const pending0 = {};                                           // key → まちがえた時の通し番号（箱0の間隔を測る）
  // エンジンが決まりどおり出し直しを待たせた問題の数（ひと息＝まちがいが2問つづいた直後の確実な問題／腕だめし中に復習のあとへはさむ1問）。
  // 「3〜6問あと」は、この待ちの分をのぞいて数える（出し直しの枠がちょうどひと息に重なると、きまりどおりでも 7問あとになるため）
  const pendingW = {};
  let cumWait = 0, lastWasReview = false;
  const sched = {};                                              // key → { box, due, sess, t }（復習が予定どおり出たかを測る）
  let seq = 0, placedAt = null, dupNear = 0, dupSess = 0, nonReview = 0;
  const recentKeys = [];
  kid.weak.forEach((id) => { weakLog[id] = []; });
  const unlockLog = [];

  for (let d = 0; d < DAYS; d++) {
    const D = { tiers: { sure: 0, easy: 0, core: 0, hard: 0, review: 0 }, ok: { sure: 0, easy: 0, core: 0, hard: 0, review: 0 }, n: 0, okAll: 0, ms: [], easyMs: [], rank: { S: 0, A: 0, B: 0 },
      skills: {}, slow: {}, unlocked: [], added: { session: 0, days: 0 }, cleared: 0, assisted: 0, chainN: 0, chainNull: 0, dueStart: 0, coreSkills: {}, quiet: 0 };
    const dayBase = now;
    for (let s = 0; s < SESS; s++) {
      now = dayBase + [0, 20 * 60000, 3.5 * 3600000][s % 3] + Math.floor(s / 3) * 4 * 3600000;
      L.startSession(st, now);
      if (s === 0) D.dueStart = L.peekDue(st, now);
      const plan = planner(mode, st, rng), ctx = { reviewsLeft: 3 }, sessKeys = new Set();
      for (let i = 0; i < PER; i++) {
        const ask = plan(i, now, ctx);
        const waiting = st.mr >= 2 || (!!st.pl && lastWasReview);
        let p = null;
        if (ask.chain) {
          D.chainN++;
          p = L.nextChain(st, { from: ask.getFrom(), tier: ask.tier, rng, now, maxKeys: ask.maxKeys });
          if (!p) { D.chainNull++; ask.cut(); p = L.next(st, { tier: 'easy', rng, now }); ask.setFrom(null); }
          else ask.setFrom(p.answer.text);
        } else {
          p = L.next(st, { tier: ask.tier, rng, now, maxKeys: ask.maxKeys });
          if (!p) p = L.next(st, { tier: ask.fallback || 'core', rng, now });
        }
        const par = L.par(st, p);
        const it0 = st.srs.find((s) => s.k === p.key);
        const quiet = !p.review && !!it0 && L._.isDue(st, it0, now);      // 印なしで出た期限の問題（静かな復習）
        const rbox = p.review ? p.review.box : quiet ? it0.b : -1;
        const res = kid.solve(p, par, now, i === 0);
        const starsBefore = st.skills[p.skill] ? st.skills[p.skill].stars : 0;
        const rep = L.report(st, p, res);
        seq++;
        const clean = res.misses === 0 && !res.revealed && !res.assisted;
        const tier = p.review ? 'review' : p.tier;
        D.n++; D.tiers[tier]++; if (clean) { D.ok[tier]++; D.okAll++; D.ms.push(res.ms); if (!p.review && (p.tier === 'easy' || p.tier === 'sure')) D.easyMs.push(res.ms); }
        if (rep.rank) D.rank[rep.rank]++;
        if (res.assisted) D.assisted++;
        D.skills[p.skill] = (D.skills[p.skill] || 0) + 1;
        if (tier !== 'easy' && tier !== 'sure') D.slow[p.skill] = (D.slow[p.skill] || 0) + 1;
        if (quiet) D.quiet++;
        if (tier === 'core') D.coreSkills[p.skill] = (D.coreSkills[p.skill] || 0) + 1;
        rep.unlocked.forEach((id) => { D.unlocked.push(id); unlockLog.push({ day: d + 1, id }); });
        if (rep.addedToReview) D.added[rep.addedToReview]++;
        if (rep.review && rep.review.cleared) D.cleared++;
        if (rep.placed && placedAt == null) placedAt = seq;
        // 重複
        if (!p.review && !quiet) {
          nonReview++;
          if (recentKeys.slice(-10).includes(p.key)) dupNear++;
          if (sessKeys.has(p.key)) dupSess++;
        }
        sessKeys.add(p.key); recentKeys.push(p.key); if (recentKeys.length > 60) recentKeys.shift();
        // 復習が予定どおりか
        if (rbox >= 0) {
          const sc = sched[p.key];
          if (rbox === 0 && pending0[p.key] != null) reviews.push({ box: 0, gap: seq - pending0[p.key], held: cumWait - (pendingW[p.key] || 0), quiet });
          else if (sc && sc.box === rbox) {
            if (sc.box === 1) reviews.push({ box: 1, sessGap: st.sess - sc.sess, min: (now - sc.t) / 60000 });
            else reviews.push({ box: sc.box, quiet, ok: sc.ok, late: Math.round((L._.dayStart(now) - L._.dayStart(sc.due)) / L._.DAY), wait: Math.round((L._.dayStart(now) - L._.dayStart(sc.t)) / L._.DAY) });
          }
        }
        delete pending0[p.key];
        if (waiting && !p.review) cumWait++;
        lastWasReview = !!p.review;
        const it = st.srs.find((x) => x.k === p.key);
        if (it) {
          if (it.b === 0) { pending0[p.key] = seq; pendingW[p.key] = cumWait; }
          const sc = sched[p.key];
          if (!sc || sc.box !== it.b || sc.due !== it.d || it.t === now) sched[p.key] = { box: it.b, ok: !!it.ok, due: it.d, sess: st.sess, t: now };
        } else delete sched[p.key];
        if (firstLog.length < FIRST) {
          const P = L.pools(st);
          firstLog.push(`${lpad(seq, 3)} ${pad(tier, 6)} ${pad(p.skill, 14)} ${pad(p.text, 16)} ${clean ? (rep.rank || '-') : res.quickFix ? 'すべり' : res.revealed ? '見た' : res.assisted ? '助け' : 'ミス'}`.padEnd(52) +
            ` ${sec(res.ms)}s 目安${sec(par.T)}s  ${P.placing ? '腕だめし中' : ''}${rep.placed ? ' →腕だめし終わり' : ''}${rep.unlocked.length ? ' ＋' + rep.unlocked.join(',') : ''}`);
        }
        now += res.ms + 800;
      }
      L.endSession(st, now);
    }
    // 1日の終わりの状態
    const P = L.pools(st), stars = [0, 0, 0, 0];
    track.forEach((s) => { const r = st.skills[s.id]; if (r && r.u) stars[r.stars]++; });
    const boxes = [0, 0, 0, 0, 0, 0]; let light = 0;
    st.srs.forEach((it) => { if (it.lt) light++; else boxes[it.b]++; });
    const top = Object.keys(D.skills).sort((a, b) => D.skills[b] - D.skills[a])[0];
    const coreTop = Object.keys(D.coreSkills).sort((a, b) => D.coreSkills[b] - D.coreSkills[a])[0];
    days.push(Object.assign(D, { stars, open: stars[0] + stars[1] + stars[2] + stars[3], boxes, light, srs: st.srs.length, pools: [P.learning.length, P.accurate.length, P.fluent.length, P.locked.length],
      top, topShare: D.skills[top] / D.n, nSkills: Object.keys(D.skills).length, coreTop, coreTopShare: coreTop ? D.coreSkills[coreTop] / D.tiers.core : 0, size: JSON.stringify(st).length, keyMs: st.keyMs, sc: st.sc }));
    kid.weak.forEach((id) => {
      const r = st.skills[id], t = kid.truth(id);
      weakLog[id].push({ n: D.skills[id] || 0, slow: D.slow[id] || 0, stars: r ? r.stars : 0, acc: r ? r.acc : null, ms: r && r.c ? r.ms : null, T: L.skill(id).targetMs, srs: st.srs.filter((x) => x.s === id && !x.lt).length, open: !!(r && r.u), truth: t });
    });
    now = dayBase + L._.DAY;
  }
  return { kid, st, days, firstLog, reviews, weakLog, placedAt, dup: { near: dupNear / nonReview, sess: dupSess / nonReview }, unlockLog, track, endT: now - L._.DAY + 5 * 3600000 };
}

// ------------------------------------------------------------ 表の出力
function report(kidName, mode, R, seed) {
  const out = [];
  const say = (s) => out.push(s);
  say('');
  say(`================ ${kidName === 'aoi' ? 'あおい型（小2）' : 'ゆき型（小5）'} / mode=${mode} / ${DAYS}日 × ${SESS}セッション × ${PER}問 / seed=${seed || SEED} ================`);
  say(`■ 最初の ${R.firstLog.length} 問（腕だめしが終わったのは ${R.placedAt == null ? 'まだ' : R.placedAt + ' 問目'}）`);
  R.firstLog.forEach((l) => say('  ' + l));
  say('');
  say('■ 日ごとの流れ');
  say('  日 | sure easy core hard 復習 | 正答 (easy core 復習) | 平均秒 easy秒 | S   A   B  | 種類 最多スキル(割合)      coreの最多(割合)     | 開 ★0 ★1 ★2 ★3 未 | 新しく開いたスキル');
  R.days.forEach((D, i) => {
    const t = D.tiers, acc = (k) => pct(t[k] ? D.ok[k] / t[k] : NaN), rs = D.rank.S + D.rank.A + D.rank.B || 1;
    say(`  ${lpad(i + 1, 2)} | ${lpad(t.sure, 4)} ${lpad(t.easy, 4)} ${lpad(t.core, 4)} ${lpad(t.hard, 4)} ${lpad(t.review, 4)} | ${pct(D.okAll / D.n)} (${pct((D.ok.easy + D.ok.sure) / ((t.easy + t.sure) || NaN))} ${acc('core')} ${acc('review')}) | ${sec(mean(D.ms))}  ${sec(mean(D.easyMs))}  | ${pct(D.rank.S / rs)} ${pct(D.rank.A / rs)} ${pct(D.rank.B / rs)} | ${lpad(D.nSkills, 3)}  ${pad(D.top, 14)}(${pct(D.topShare)}) ${pad(D.coreTop || '-', 14)}(${pct(D.coreTopShare)}) | ${lpad(D.open, 2)} ${lpad(D.stars[0], 2)} ${lpad(D.stars[1], 2)} ${lpad(D.stars[2], 2)} ${lpad(D.stars[3], 2)} ${lpad(D.pools[3], 2)} | ${D.unlocked.join(',')}`);
  });
  const all = R.days.reduce((a, D) => { a.n += D.n; a.ok += D.okAll; for (const k in D.tiers) { a.t[k] = (a.t[k] || 0) + D.tiers[k]; a.o[k] = (a.o[k] || 0) + D.ok[k]; } a.S += D.rank.S; a.A += D.rank.A; a.B += D.rank.B; a.as += D.assisted; return a; }, { n: 0, ok: 0, t: {}, o: {}, S: 0, A: 0, B: 0, as: 0 });
  const inBand = R.days.filter((D) => D.okAll / D.n >= 0.80 && D.okAll / D.n <= 0.92).length;
  say(`  計  | 配分 sure ${pct(all.t.sure / all.n)} easy ${pct(all.t.easy / all.n)} core ${pct(all.t.core / all.n)} hard ${pct(all.t.hard / all.n)} 復習 ${pct(all.t.review / all.n)}`
    + ` | 正答率 全体 ${pct(all.ok / all.n)}  sure ${pct(all.o.sure / all.t.sure)} easy ${pct(all.o.easy / all.t.easy)} core ${pct(all.o.core / all.t.core)} hard ${pct(all.o.hard / all.t.hard)} 復習 ${pct(all.o.review / all.t.review)}`);
  say(`       S ${pct(all.S / (all.S + all.A + all.B))} A ${pct(all.A / (all.S + all.A + all.B))} B ${pct(all.B / (all.S + all.A + all.B))}  助けが出た ${pct(all.as / all.n)}  正答率が 80〜92% の日: ${inBand}/${R.days.length} 日`
    + `  打鍵 ${R.days[R.days.length - 1].keyMs}ms（本当は ${R.kid.keyMs}ms） 係数 ${R.days[R.days.length - 1].sc.toFixed(2)}`);
  say('');
  say('■ SRS（1日の終わり）');
  say('  日 | 朝の期限 | 追加(同プレイ/日またぎ) 卒業 | 静かな復習 | 項目 軽 | 箱0 箱1 箱2 箱3 箱4 箱5 | 状態の大きさ');
  R.days.forEach((D, i) => {
    if (DAYS > 12 && !(i < 5 || (i + 1) % 5 === 0)) return;
    say(`  ${lpad(i + 1, 2)} | ${lpad(D.dueStart, 6)}   | ${lpad(D.added.session, 6)} /${lpad(D.added.days, 4)}          ${lpad(D.cleared, 3)}  | ${lpad(D.quiet, 6)}     | ${lpad(D.srs, 4)} ${lpad(D.light, 2)} | ${D.boxes.map((b) => lpad(b, 3)).join(' ')} | ${(D.size / 1024).toFixed(1)}KB`);
  });
  say('');
  say('■ 復習は間隔どおりに出たか');
  const b0 = R.reviews.filter((r) => r.box === 0), g = {};
  b0.forEach((r) => { g[r.gap] = (g[r.gap] || 0) + 1; });
  const in36 = b0.filter((r) => r.gap >= 3 && r.gap - (r.held || 0) <= 6).length;
  say(`  箱0（同じプレイ内）: ${b0.length} 回（うち静かに ${b0.filter((r) => r.quiet).length}）。何問あとに出たか ${JSON.stringify(g)}  → 3〜6問あと ${pct(in36 / b0.length)}`);
  const b1 = R.reviews.filter((r) => r.box === 1);
  say(`  箱1（次のセッション or 10分後）: ${b1.length} 回。次のセッション以降 ${pct(b1.filter((r) => r.sessGap >= 1).length / b1.length)}、同じセッションで10分以上あと ${pct(b1.filter((r) => r.sessGap < 1 && r.min >= 10).length / b1.length)}、早すぎ ${b1.filter((r) => r.sessGap < 1 && r.min < 10).length} 回`);
  for (const b of [2, 3, 4, 5]) {
    const rr = R.reviews.filter((r) => r.box === b && !r.ok), late = {};
    rr.forEach((r) => { late[r.late] = (late[r.late] || 0) + 1; });
    say(`  箱${b}（${[1, 3, 7, 16][b - 2]}日後）: ${lpad(rr.length, 3)} 回（うち静かに ${lpad(rr.filter((r) => r.quiet).length, 2)}）。予定日から何日おくれ ${JSON.stringify(late)}  早出し ${rr.filter((r) => r.late < 0).length} 回  待った日数の中央値 ${median(rr.map((r) => r.wait))}`);
  }
  say(`  同じ問題の重複（復習を除く）: 直近10問以内 ${pct(R.dup.near)}、同じセッション内 ${pct(R.dup.sess)}`);
  say('');
  say('■ 苦手スキルは繰り返し出て、できるようになったら減るか（5日ごと。回数は期間の合計。できるようになると core・復習から easy に移る）');
  for (const id of R.kid.weak) {
    const w = R.weakLog[id];
    say(`  ${id}（考える目安 ${sec(w[0].T)}s）`);
    for (let a = 0; a < DAYS; a += 5) {
      const seg = w.slice(a, a + 5), last = seg[seg.length - 1];
      say(`    ${lpad(a + 1, 2)}〜${lpad(a + seg.length, 2)}日: 出題 ${lpad(seg.reduce((x, y) => x + y.n, 0), 3)} 回（うち core・復習 ${lpad(seg.reduce((x, y) => x + y.slow, 0), 3)}）  ★${last.stars}  記録の正答率 ${pct(last.acc)}  中央値 ${sec(last.ms)}s  復習待ち ${last.srs}  ${last.open ? '' : '(未開放)'}  ［子どもの実力: 正答 ${pct(last.truth.p)} / 目安の ${last.truth.f.toFixed(2)} 倍］`);
    }
  }
  say('');
  say('■ スキルの星（30日後）');
  const groups = {};
  R.track.forEach((s) => { const r = R.st.skills[s.id]; (groups[s.group] = groups[s.group] || []).push(`${s.id}${s.hardOnly ? '[ボス用]' : r && r.u ? '★'.repeat(r.stars) || '・' : '×'}${r ? '(' + r.n + ')' : ''}`); });
  for (const gname in groups) say(`  ${pad(gname, 9)} ${groups[gname].join(' ')}`);
  const sm = L.summary(R.st, R.endT);
  say(`  summary: 通算 ${sm.totals.n} 問 / ${sm.totals.days} 日 / 連続 ${sm.totals.streak} 日、苦手リスト ${sm.weak.length}（${sm.weak.slice(0, 5).map((w) => w.text + '[箱' + w.box + ']').join('、')}）、卒業 ${sm.cleared.length}、のび「${sm.highlight.text}」`);
  const e0 = sm.days.slice(0, 3).map((d) => d.easyAvgMs), e1 = sm.days.slice(-3).map((d) => d.easyAvgMs);
  say(`  easyAvgMs: はじめの3日 ${e0.map(sec).join(' ')} → おわりの3日 ${e1.map(sec).join(' ')}`);
  say(`  pace（目安の何倍の時間か。小さいほど速い）: はじめの3日 ${sm.days.slice(0, 3).map((d) => d.pace).join(' ')} → まんなか ${sm.days.slice(13, 16).map((d) => d.pace).join(' ')} → おわりの3日 ${sm.days.slice(-3).map((d) => d.pace).join(' ')}`);
  return out.join('\n');
}

// ------------------------------------------------------------ まとめの数字と判定
function metrics(R) {
  const tot = R.days.reduce((a, D) => {
    a.n += D.n; a.ok += D.okAll; a.S += D.rank.S; a.rk += D.rank.S + D.rank.A + D.rank.B;
    for (const k in D.tiers) { a.t[k] = (a.t[k] || 0) + D.tiers[k]; a.o[k] = (a.o[k] || 0) + D.ok[k]; }
    return a;
  }, { n: 0, ok: 0, S: 0, rk: 0, t: {}, o: {} });
  const dayAcc = R.days.map((D) => D.okAll / D.n);
  const b0 = R.reviews.filter((r) => r.box === 0), bd = R.reviews.filter((r) => r.box >= 2 && !r.ok);      // 卒業ずみの見守り（印なし・急がない）は、間隔の判定に入れない
  const last = R.days[R.days.length - 1], half = Math.floor(R.days.length / 3);
  const weak = {};
  for (const id of R.kid.weak) {
    const w = R.weakLog[id], sum = (a) => a.reduce((s, y) => s + y.slow, 0), all = (a) => a.reduce((s, y) => s + y.n, 0);
    const openDay = w.findIndex((y) => y.open), d2 = w.findIndex((y) => y.stars >= 2);
    const bef = d2 < 0 ? w.slice(openDay) : w.slice(openDay, d2 + 1), aft = d2 < 0 ? [] : w.slice(d2 + 1);
    weak[id] = { first: sum(w.slice(0, half)), last: sum(w.slice(-half)), allFirst: all(w.slice(0, half)), allLast: all(w.slice(-half)),
      before: bef.length ? sum(bef) / bef.length : 0, after: aft.length ? sum(aft) / aft.length : 0,
      beforeAll: bef.length ? all(bef) / bef.length : 0, afterAll: aft.length ? all(aft) / aft.length : 0, stars: w[w.length - 1].stars, srsPeak: Math.max(...w.map((y) => y.srs)), srsEnd: w[w.length - 1].srs, star2day: w.findIndex((y) => y.stars >= 2) + 1 };
  }
  return {
    placedAt: R.placedAt, acc: tot.ok / tot.n, inBand: dayAcc.filter((a) => a >= 0.80 && a <= 0.92).length, below: dayAcc.filter((a) => a < 0.80).length,
    minDay: Math.min(...dayAcc), maxDay: Math.max(...dayAcc), first10: mean(dayAcc.slice(0, 10)), last10: mean(dayAcc.slice(-10)),
    easyAcc: (tot.o.easy + tot.o.sure) / (tot.t.easy + tot.t.sure), coreAcc: tot.o.core / tot.t.core, reviewAcc: tot.o.review / tot.t.review,
    share: { sure: tot.t.sure / tot.n, easy: tot.t.easy / tot.n, core: tot.t.core / tot.n, hard: tot.t.hard / tot.n, review: tot.t.review / tot.n },
    S: tot.S / tot.rk, box0in36: b0.length ? b0.filter((r) => r.gap >= 3 && r.gap - (r.held || 0) <= 6).length / b0.length : NaN, box0med: median(b0.map((r) => r.gap)),
    onTime: bd.length ? bd.filter((r) => r.late === 0).length / bd.length : NaN, lateMax: bd.length ? Math.max(...bd.map((r) => r.late)) : 0, early: bd.filter((r) => r.late < 0).length,
    dupNear: R.dup.near, dupSess: R.dup.sess, topMax: Math.max(...R.days.map((D) => D.topShare)), kindsMin: Math.min(...R.days.map((D) => D.nSkills)), kindsMean: mean(R.days.map((D) => D.nSkills)),
    open: last.open, locked: last.pools[3], stars: last.stars, srs: last.srs, dueMax: Math.max(...R.days.map((D) => D.dueStart)), sizeKB: last.size / 1024, weak,
    allOpenDay: R.days.findIndex((D) => D.pools[3] === 0) + 1,
  };
}

// ------------------------------------------------------------ 条件を変えた子ども（別視点の検証）
// 「泣くほど難しい」「退屈なほど易しい」「同じスキルの連続」「復習の山で先に進めない」が、ふつうでない子でも起きないかを見る。
// profile = { grade, keyMs, base(skill, x) → {p, f}, weak: { id: {p, f, rate} } }。p = はじめの正答率、f = 考える時間が目安の何倍か
const std = (grade) => (s, x) => (grade === 2
  ? (s.group === 'g2_ahead' ? { p: 0.6, f: 2.2, floor: 0.75, rate: 0.985 } : { p: 0.95 - 0.10 * x, f: 1.0 + 0.6 * x })
  : (s.group === 'g5_base' ? { p: 0.97, f: 0.75, floor: 0.6 } : { p: 0.93 - 0.06 * x, f: 1.0 + 0.3 * x }));
function scenarios() {
  const every = (n, per) => () => Array(n).fill(per);
  const list = [];
  for (const g of [2, 5]) {
    const who = g === 2 ? '小2' : '小5';
    list.push({ name: `${who} とても速い子`, kind: 'fast', grade: g, days: 14, plan: every(3, 40), keyMs: g === 2 ? 300 : 200, base: () => ({ p: 0.985, f: 0.55, floor: 0.45 }) });
    list.push({ name: `${who} とても遅い子（正確）`, kind: 'slow', grade: g, days: 14, plan: every(3, 40), keyMs: g === 2 ? 800 : 550, base: (s, x) => ({ p: 0.93 - 0.05 * x, f: 2.6 + 0.6 * x, floor: 1.6, rate: 0.997 }) });
    list.push({ name: `${who} ミスが多い子`, kind: 'weak', grade: g, days: 14, plan: every(3, 40), keyMs: g === 2 ? 600 : 400, base: (s, x) => ({ p: 0.86 - 0.36 * Math.min(1, x * 2.5), f: 1.6 + 1.2 * x, floor: 1.0, rate: 0.997 }) });
    list.push({ name: `${who} 1つだけ極端に苦手`, kind: 'one', grade: g, days: 14, plan: every(3, 40), base: std(g), weak: g === 2 ? { mul_7: { p: 0.3, f: 3.5, floor: 1.5, rate: 0.999 } } : { frac_add_diff: { p: 0.3, f: 3.0, floor: 1.5, rate: 0.999 } } });
    list.push({ name: `${who} 6日あそんで3日休む`, kind: 'rest', grade: g, days: 16, plan: (d) => (d >= 6 && d <= 8 ? [] : [40, 40, 40]), base: std(g) });
    list.push({ name: `${who} はじめの10問だけ画面になれず遅い`, kind: 'warmup', grade: g, days: 6, plan: every(3, 40), base: std(g), warmup: 10 });
    list.push({ name: `${who} 1日1回 20問だけ`, kind: 'once', grade: g, days: 30, plan: every(1, 20), base: std(g) });
  }
  // 復習の山が長い目で見て頭打ちになるか（40日）
  list.push({ name: '小2 ミスが多い子（40日）', kind: 'weak', long: 1, grade: 2, days: 40, plan: every(3, 40), keyMs: 600, base: (s, x) => ({ p: 0.86 - 0.36 * Math.min(1, x * 2.5), f: 1.6 + 1.2 * x, floor: 1.0, rate: 0.997 }) });
  list.push({ name: '小5 とても遅い子（40日）', kind: 'slow', long: 1, grade: 5, days: 40, plan: every(3, 40), keyMs: 550, base: (s, x) => ({ p: 0.93 - 0.05 * x, f: 2.6 + 0.6 * x, floor: 1.6, rate: 0.997 }) });
  list.push({ name: 'おためし 小2→小5→小2', kind: 'switch', grade: 2, days: 9, plan: every(2, 40), base: std(2), switchAt: { 3: 5, 6: 2 } });
  return list;
}
function runScenario(sc, mode, seed) {
  const rng = mulberry32(seed * 7919 + sc.name.length * 31 + sc.grade);
  let kid = makeKid('x', rng, sc), kids = { [sc.grade]: kid };
  const st = L.create(sc.grade, { rng });
  let now = new Date(2026, 3, 6, 16, 0, 0).getTime(), seq = 0;
  const days = [], all = { n: 0, ok: 0, S: 0, rk: 0, as: 0, rev: 0, miss2: 0 }, lastKeys = [];
  let runLog = [], runWorst = '', topWorst = '', topMax = 0, missWorst = '', runLater = 0, topWide = 0, softDays = 0;
  const flags = [], flagsM = [];                                     // 1問ごとの ○×（100問の窓で正答率を見る。1日20問の子は「日ごと」だと偶然でぶれる）
  let run = 0, runMax = 0, lastSkill = '', lastTier = '', missRun = 0, missRunMax = 0, dup = 0, placedAt = null, first20 = [0, 0], wrongGrade = 0;
  for (let d = 0; d < sc.days; d++) {
    if (sc.switchAt && sc.switchAt[d]) { L.setGrade(st, sc.switchAt[d]); kid = kids[sc.switchAt[d]] || (kids[sc.switchAt[d]] = makeKid('x', rng, Object.assign({}, sc, { grade: sc.switchAt[d], base: std(sc.switchAt[d]) }))); }
    const D = { n: 0, ok: 0, review: 0, core: 0, coreOk: 0, hard: 0, due: 0, sessTop: 0, unlocked: 0, add: { assist: 0, miss: 0, light: 0, slow: 0 }, as: 0, top: '', worst: '' };
    const sizes = sc.plan(d), dayBase = now;
    for (let si = 0; si < sizes.length; si++) {
      now = dayBase + [0, 20 * 60000, 3.5 * 3600000][si % 3];
      L.startSession(st, now);
      if (si === 0) D.due = L.peekDue(st, now);
      const plan = planner(mode, st, rng), ctx = { reviewsLeft: 3 }, cnt = {};
      for (let i = 0; i < sizes[si]; i++) {
        const ask = plan(i, now, ctx);
        let p = null;
        if (ask.chain) {
          p = L.nextChain(st, { from: ask.getFrom(), tier: ask.tier, rng, now, maxKeys: ask.maxKeys });
          if (!p) { ask.cut(); p = L.next(st, { tier: 'easy', rng, now }); ask.setFrom(null); } else ask.setFrom(p.answer.text);
        } else {
          p = L.next(st, { tier: ask.tier, rng, now, maxKeys: ask.maxKeys });
          if (!p) p = L.next(st, { tier: ask.fallback || 'core', rng, now });
        }
        if (L.skill(p.skill).track !== st.grade) wrongGrade++;
        const par = L.par(st, p), res = kid.solve(p, par, now, i === 0), rep = L.report(st, p, res);
        seq++;
        const clean = res.misses === 0 && !res.revealed && !res.assisted, tier = p.review ? 'review' : p.tier;
        D.n++; all.n++; if (clean) { D.ok++; all.ok++; }
        if (seq <= 20) { first20[0]++; if (clean) first20[1]++; }
        if (rep.rank) { all.rk++; if (rep.rank === 'S') all.S++; }
        if (res.assisted) all.as++;
        if (res.revealed) all.rev++;
        if (tier === 'review') D.review++;
        if (tier === 'core') { D.core++; if (clean) D.coreOk++; }
        if (tier === 'hard') D.hard++;
        D.unlocked += rep.unlocked.length;
        if (res.assisted) D.as++;
        if (rep.addedToReview) D.add[res.assisted && !res.misses ? 'assist' : res.misses >= 2 || res.revealed ? 'miss' : res.misses ? 'light' : 'slow']++;
        if (rep.placed && placedAt == null) placedAt = seq;
        cnt[p.skill] = (cnt[p.skill] || 0) + 1;
        // 同じスキルの連続（ゲームが頼んだ一騎打ち＝明示の core の連続は数えない）
        const duel = mode !== 'auto' && ask.tier === 'core' && lastTier === 'core';
        if (p.skill === lastSkill && !duel) { run++; runLog.push(tier); } else { run = 1; runLog = [tier]; }
        if (run > runMax) { runMax = run; runWorst = `${p.skill}（${runLog.join(',')}）`; }
        if (placedAt != null && run > runLater) runLater = run;        // 腕だめしが終わったあとの連続
        flags.push(clean ? 1 : 0); flagsM.push(res.misses ? 0 : 1);
        if (rep.addedToReview === 'days' && res.assisted && !res.misses && !res.revealed) softDays++;
        lastSkill = p.skill; lastTier = ask.tier;
        if (clean || res.quickFix) missRun = 0; else { missRun++; if (missRun > missRunMax) { missRunMax = missRun; D.worst = missWorst = `${missRun}連続ミス: ${(missRun > 1 ? lastKeys.slice(-missRun + 1) : []).concat([p.key]).join(' , ')}`; } }
        if (!p.review && lastKeys.slice(-10).includes(p.key)) dup++;
        lastKeys.push(p.key); if (lastKeys.length > 30) lastKeys.shift();
        now += res.ms + 800;
      }
      const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      if (cnt[top] / sizes[si] > D.sessTop) { D.sessTop = cnt[top] / sizes[si]; D.top = `${top}×${cnt[top]}`; }
      const nOpen = Object.keys(st.skills).filter((id) => st.skills[id].u && L.skill(id).track === st.grade).length;
      if (nOpen >= 10 && cnt[top] / sizes[si] > topWide) topWide = cnt[top] / sizes[si];
      if (cnt[top] / sizes[si] > topMax) { topMax = cnt[top] / sizes[si]; topWorst = `${d + 1}日目 ${top}×${cnt[top]}/${sizes[si]}（開いているスキル ${Object.keys(st.skills).filter((id) => st.skills[id].u && L.skill(id).track === st.grade).length}）`; }
      L.endSession(st, now);
    }
    const P = L.pools(st);
    D.open = P.fluent.length + P.accurate.length + P.learning.length; D.locked = P.locked.length; D.learning = P.learning.length; D.fluent = P.fluent.length;
    D.srs = st.srs.filter((x) => !x.lt).length;
    days.push(D);
    now = dayBase + L._.DAY;
  }
  const played = days.filter((D) => D.n > 0), accs = played.map((D) => D.ok / D.n);
  const winMin = (fl) => { let m = 1, a = 0; for (let i = 0; i < fl.length; i++) { a += fl[i]; if (i >= 100) a -= fl[i - 100]; if (i >= 99) m = Math.min(m, a / 100); } return m; };
  const minWin = winMin(flags), minWinMiss = winMin(flagsM);       // minWinMiss = 誤答がなかった割合（助けが出ただけ、は正解に数える）
  const lastDays = played.slice(-10);
  return {
    runWorst, topWorst, missWorst, runLater, topWide, minWin, minWinMiss, softDays: softDays / sc.days, openDay1: days[0].open,
    reviewLate: lastDays.reduce((a, D) => a + D.review, 0) / lastDays.reduce((a, D) => a + D.n, 0), dueLate: Math.max(...lastDays.map((D) => D.due)),
    openMid: days[Math.floor(sc.days / 3)].open, openEnd: days[days.length - 1].open, learningMax: Math.max(...days.slice(-5).map((D) => D.learning)),
    acc: all.ok / all.n, minDay: Math.min(...accs), first3: mean(accs.slice(0, 3)), first20: first20[1] / first20[0], last3: mean(accs.slice(-3)),
    coreAcc: played.reduce((a, D) => a + D.coreOk, 0) / (played.reduce((a, D) => a + D.core, 0) || NaN),
    S: all.S / (all.rk || NaN), assisted: all.as / all.n, revealed: all.rev / all.n, missRunMax, runMax, dup: dup / all.n,
    sessTop: Math.max(...played.map((D) => D.sessTop)), reviewMax: Math.max(...played.map((D) => D.review / D.n)), reviewAll: played.reduce((a, D) => a + D.review, 0) / all.n,
    dueMax: Math.max(...days.map((D) => D.due)), dueEnd: played[played.length - 1].due, dueByDay: days.map((D) => D.due),
    srsEnd: days[days.length - 1].srs, open: days.map((D) => D.open), locked: days[days.length - 1].locked, fluentEnd: days[days.length - 1].fluent, learningEnd: days[days.length - 1].learning,
    allOpenDay: days.findIndex((D) => D.locked === 0) + 1, placedAt, hardShare: played.reduce((a, D) => a + D.hard, 0) / all.n, wrongGrade, days,
    unlockAfterRest: sc.kind === 'rest' ? days.slice(9).reduce((a, D) => a + D.unlocked, 0) : null, restDue: sc.kind === 'rest' ? days[9].due : null, restReview: sc.kind === 'rest' ? days[9].review / days[9].n : null,
  };
}
function runScenarios() {
  console.log('');
  console.log('================ 条件を変えた子ども（auto＝エンジン任せ / chain＝ゲームB型の呼び方。乱数 ' + SEEDS + ' 通りのうち、いちばん悪い値' + (ALLOW ? '。ただし悪いほうから ' + ALLOW + ' つは除く' : '') + '）================');
  console.log('  p=正答率  はじめ20問／いちばん低い日／全体。 連続ミス＝正解をはさまずにまちがえ続けた最大。 同スキル連続＝同じスキルが続いた最大。 期限＝朝いちばんの復習待ち');
  let bad = 0;
  const check = (cond, text) => { if (!cond) bad++; console.log(`      ${cond ? '○' : '×'} ${text}`); };
  for (const sc of scenarios()) {
    for (const mode of sc.kind === 'switch' ? ['auto'] : ['auto', 'chain']) {
      const R = [];
      for (let sd = 1; sd <= SEEDS; sd++) R.push(runScenario(sc, mode, sd));
      // mn・mx ＝ いちばん悪い値（ただし乱数が 6 通り以上あれば、いちばん悪い ALLOW 個を除く）。few ＝ 条件に合わない乱数が ALLOW 個まで
      const srt = (f) => R.map(f).sort((a, b) => a - b), mn = (f) => srt(f)[ALLOW], mx = (f) => srt(f)[SEEDS - 1 - ALLOW], few = (f) => R.filter((r) => !f(r)).length <= ALLOW, av = (f) => mean(R.map(f));
      console.log(`  ■ ${sc.name} / ${mode}（${sc.days}日）`);
      console.log(`      正答率 はじめ20問 ${pct(mn((r) => r.first20))} いちばん低い日 ${pct(mn((r) => r.minDay))} 全体 ${pct(av((r) => r.acc))}（core ${pct(av((r) => r.coreAcc))}） | S ${pct(av((r) => r.S))} 助けが出た ${pct(mx((r) => r.assisted))} 答えを見た ${pct(mx((r) => r.revealed))} | 連続ミス ${mx((r) => r.missRunMax)} 同スキル連続 ${mx((r) => r.runMax)} 1回のプレイで最多のスキル ${pct(mx((r) => r.sessTop))} 重複 ${(mx((r) => r.dup) * 100).toFixed(1)}%`);
      console.log(`      復習の割合 全体 ${pct(av((r) => r.reviewAll))}・多い日 ${pct(mx((r) => r.reviewMax))} | 期限 最大 ${mx((r) => r.dueMax)}・最後の日 ${mx((r) => r.dueEnd)} | 復習待ち ${mx((r) => r.srsEnd)} | 開いたスキル ${R[0].open.filter((x, i) => i % Math.ceil(sc.days / 8) === 0 || i === sc.days - 1).join('→')}（未開放 ${mx((r) => r.locked)}、ぜんぶ開いた日 ${R.map((r) => r.allOpenDay || '-').join('/')}）| むずかしい層 ${pct(av((r) => r.hardShare))} 腕だめし ${mx((r) => r.placedAt == null ? 999 : r.placedAt)}問`);
      if (args.detail) R[0].days.forEach((D, i) => { if (D.n) console.log(`        ${String(i + 1).padStart(2)}日目 ${D.n}問 正答 ${pct(D.ok / D.n)} 復習 ${pct(D.review / D.n)} 朝の期限 ${String(D.due).padStart(2)} 復習待ち ${String(D.srs).padStart(3)} 入った理由 助け${D.add.assist}/ミス${D.add.miss}/軽いミス${D.add.light}/遅い${D.add.slow} 助け ${D.as} 開 ${D.open}（伸ばし中 ${D.learning}）最多 ${D.top} ${D.worst}`); });
      const worst = (f, g) => g(R.slice().sort((a, b) => f(b) - f(a))[0]);
      console.log(`      いちばん悪い例：同スキル連続 ${worst((r) => r.runMax, (r) => r.runWorst)} ／ 1回のプレイの最多 ${worst((r) => r.sessTop, (r) => r.topWorst)} ／ ${worst((r) => r.missRunMax, (r) => r.missWorst)}`);
      // ---- 判定
      const k = sc.kind, auto = mode === 'auto';
      // (1) 泣くほど難しくない：続けて100問のどこを取っても正答率が下がりすぎない／はじめの20問／まちがいの連続／答えを見せられる割合
      // ミスが多い子（いちばん得意なスキルでも 86%、まん中より先は 50%）は、腕だめしで自分の位置を見つけるまでの100問がいちばん低い
      const winMin = k === 'weak' ? 0.58 : 0.72;
      // とても遅い子は「誤答がなかった割合」で見る（17秒の助けに当たっただけの問題は、むずかしすぎた のではない。助けの多さは下で別に見る）
      if (k === 'slow') check(mn((r) => r.minWinMiss) >= 0.8, `泣くほど難しくない：どの100問を取っても、誤答なしが ${pct(mn((r) => r.minWinMiss))}（80% 以上。助けなしで数えると ${pct(mn((r) => r.minWin))}）`);
      else check(mn((r) => r.minWin) >= winMin, `泣くほど難しくない：どの100問を取っても正答率 ${pct(mn((r) => r.minWin))}（${pct(winMin)} 以上）`);
      // auto は腕だめしの問題だけが続く呼び方（ゲームは やさしい層をはさむ）なので、はじめの20問はゆるく見る
      const f20 = k === 'weak' ? (auto ? 0.45 : 0.5) : (auto ? 0.6 : 0.65);
      check(mn((r) => r.first20) >= f20, `はじめの20問の正答率 ${pct(mn((r) => r.first20))}（${pct(f20)} 以上）`);
      // 正答率が8割前後の子（ミスが多い・とても遅い・極端な苦手がある）は、ひと息をはさんでも偶然で5問つづくことがある
      check(mx((r) => r.missRunMax) <= (k === 'weak' || k === 'slow' || k === 'one' ? 5 : 4), `まちがいが続きすぎない（最大 ${mx((r) => r.missRunMax)} 連続）`);
      if (k === 'slow') {
        // 20秒で一時停止するゲームの都合で、助けは17秒までに出る。目安の3倍かかる子は、長い型でどうしても助けに当たる。
        // エンジンにできるのは「それをまちがい扱いにしない」「長い型を出しすぎない」こと
        check(mx((r) => r.softDays) <= 4, `遅いだけで復習に積まれない（助けが出ただけで日またぎの復習に入った数：1日 ${mx((r) => r.softDays).toFixed(1)} 問）`);
        check(mx((r) => r.assisted) <= 0.2 && mx((r) => r.revealed) <= 0.14, `助け・答え表示が多すぎない（助け ${pct(mx((r) => r.assisted))}、答えを見た ${pct(mx((r) => r.revealed))}）`);
        if (mx((r) => r.assisted) > 0.1 || mx((r) => r.revealed) > 0.07) console.log('      △ 既知の限界：目安の約3倍かかる子は、長い型（考えるだけで5秒以上の型）で 17秒の助け・19.5秒の答え表示に当たる。エンジンは出す量をしぼり、まちがい扱いにしないが、ゼロにはできない');
      }
      if (k === 'slow' || k === 'weak') check(av((r) => r.S) >= 0.22, `遅い子・ミスが多い子にも S が出る（本人基準 ${pct(av((r) => r.S))}）`);
      // (2) 退屈なほど易しくない
      if (k === 'fast') {
        check(mx((r) => r.allOpenDay || 99) <= (sc.grade === 2 ? 12 : 9), `速い子は足ぶみしない：系統のスキルがぜんぶ開くまで ${mx((r) => r.allOpenDay || 99)} 日`);
        if (auto) check(av((r) => r.hardShare) >= 0.1, `速い子には むずかしい層がふえる（${pct(av((r) => r.hardShare))}）`);
        console.log(`      （参考）S の割合 ${pct(av((r) => r.S))}：「しんそく」の線は流暢の目安より下げない設計なので、目安より速い子はほぼ全部 S になる`);
      }
      if (k === 'warmup') check(mn((r) => r.openDay1) >= 14, `はじめの10問が遅かっただけで、できる子を最初のスキルに閉じこめない（1日目に開いたスキル ${mn((r) => r.openDay1)}）`);
      // 連鎖は「いまの数」から続く手しか選べないので、小さい数どうしの手（7−2 など）は少し重なりやすい
      check(mx((r) => r.dup) <= (auto ? 0.05 : 0.07), `同じ問題がすぐまた出ない（直前10問との重複 ${(mx((r) => r.dup) * 100).toFixed(1)}%）`);
      // (3) 同じスキルの連続（腕だめしの最初の関門だけは5問まで同じスキルをつづける）
      check(mx((r) => r.runMax) <= 5 && mx((r) => r.runLater) <= 4, `同じスキルが続きすぎない（最大 ${mx((r) => r.runMax)} 問、腕だめしのあとは ${mx((r) => r.runLater)} 問）`);
      // 連鎖型は、連鎖にできるスキル（たし算・ひき算など）に寄るので少しゆるく見る
      // ミスが多い子の連鎖型は、正確にできるスキルが2〜3個しかない間、やさしい層がそこに寄る（正答率を保つほうを優先している）
      if (k === 'weak' && !auto && mx((r) => r.topWide) > 0.42) console.log('      △ 既知：ミスが多い子の連鎖は、正確にできる数少ないスキル（10までのたし算・ひき算）に寄る');
      check(mx((r) => r.topWide) <= (auto ? 0.36 : k === 'weak' ? 0.46 : 0.42) && mx((r) => r.sessTop) <= 0.5, `1回のプレイが1つのスキルで埋まらない（スキルが10以上開いてからは最多 ${pct(mx((r) => r.topWide))}、はじめのうちは ${pct(mx((r) => r.sessTop))}）`);
      // (4) 復習が雪だるまにならない
      check(mx((r) => r.reviewMax) <= 0.5 && mx((r) => r.dueLate) <= 40, `復習が雪だるまにならない（復習が多い日でも ${pct(mx((r) => r.reviewMax))}、おわり10日の朝の期限 最大 ${mx((r) => r.dueLate)}）`);
      if (sc.long) {
        // 頭打ち＝おわり10日の朝の期限の平均が、その前の10日とくらべて増えつづけていない
        const m10 = (r, a, b) => mean(r.dueByDay.slice(a, b));
        check(mx((r) => r.reviewLate) <= 0.4 && few((r) => m10(r, 30, 40) <= m10(r, 20, 30) * 1.25 + 3), `40日つづけても頭打ち（おわり10日の復習の割合 ${pct(mx((r) => r.reviewLate))}。朝の期限の平均 11〜20日目 ${R.map((r) => m10(r, 10, 20).toFixed(0)).join('/')} → 21〜30日目 ${R.map((r) => m10(r, 20, 30).toFixed(0)).join('/')} → 31〜40日目 ${R.map((r) => m10(r, 30, 40).toFixed(0)).join('/')}）`);
      }
      // (5) 先へ進む
      if (k === 'rest') check(mx((r) => r.restReview) <= 0.5 && (mn((r) => r.unlockAfterRest) >= 1 || mx((r) => r.locked) === 0), `休み明け：復習は多くても半分（${pct(mx((r) => r.restReview))}、朝の期限 ${mx((r) => r.restDue)}）で、そのあとも新しいスキルが開く`);
      // 小2・1日20問・連鎖だけの子：乱数 160 通りで数えると、直す前の版（2周目）でも 14%（22 人）、いまの版で 12.5%（20 人）が、10〜30 日目のあいだに2つ開かない
      // （正答率が 85% を少し切った★0 が3つ残って、つぎを待つ）。「8 通りのうち 1 つまで」だと、出題が同じでも3回に1回は × になる＝運を見ている。
      // この子だけは「6割以上の子で2つ以上開き、平均で 2.5 こ以上ふえる」で見る（160 通りの平均は +3.8 → +4.0 こ）
      const onceG2 = k === 'once' && sc.grade === 2 && !auto, goes = (r) => r.locked === 0 || r.openEnd >= r.openMid + 2 || (sc.grade === 2 && r.locked <= 7);
      if (k === 'once' || k === 'one' || sc.long) check(onceG2 ? R.filter(goes).length >= SEEDS * 0.6 && av((r) => r.openEnd - r.openMid) >= 2.5 : few(goes), `先へ進む（開いたスキル：3分の1の時点 ${R.map((r) => r.openMid).join('/')} → おわり ${R.map((r) => r.openEnd).join('/')}。未開放 ${mx((r) => r.locked)}${sc.grade === 2 ? '、うち小3の先取り 7 は1つずつ' : ''}）`);
      if (k === 'one') check(mx((r) => r.learningMax) <= 6, `1つの苦手があっても、のこりは身につく（おわり5日の「まだ正確でないスキル」最大 ${mx((r) => r.learningMax)}）`);
      if (k === 'switch') check(R.every((r) => r.wrongGrade === 0), `学年を切り替えても、ほかの学年の問題は出ない（${Math.max(...R.map((r) => r.wrongGrade))} 回）`);
    }
  }
  console.log(bad ? `\n条件を変えた子ども：× が ${bad} 件` : '\n条件を変えた子ども：すべて ○');
  if (bad) process.exitCode = 1;
}
if (args.scenarios) { runScenarios(); process.exit(process.exitCode || 0); }

// ------------------------------------------------------------ 同じ速さで解き続ける子（しんそくの出かた）
// 「上達しない子」が遊び続けたとき、S（しんそく）の割合が回を追って系統的に下がらないか。下がるなら、それは子どもではなく
// 目安の決め方のせい（記録の無いスキルをゆるい目安で判定していると、記録がたまるほど S が減る＝スコアが回を追って下がる）。
// 子ども：考える時間は いつも「流暢の目安 × f × ゆらぎ（対数正規 σ=0.3）」。解いても速くならない。正答率は 95%。
// 遊び方：ゲームA型とゲームB型を1回ずつ交互（1回 35 問）、1日2回 × 6日。乱数 16 通りの平均
function runSteady() {
  const PLAYS = Number(args.plays || 12), N = Number(args.per35 || 35), NSEED = Number(args.steadySeeds || 16);      // 6 通りだと、1回ぶんの S% が ±4 ポイントゆれて、判定（12 ポイント）を出たり入ったりした
  console.log('');
  console.log(`================ 同じ速さで解き続ける子（1回 ${N} 問 × ${PLAYS} 回。ゲームA型・B型を交互。乱数 ${NSEED} 通りの平均）================`);
  console.log('  f＝考える時間が流暢の目安の何倍か（0.7＝目安より速い子、1.5・2.2＝目安より遅い子）。S の割合が、2回目から先で下がっていかないこと');
  let bad = 0;
  const check = (cond, text) => { if (!cond) bad++; console.log(`      ${cond ? '○' : '×'} ${text}`); };
  const p0 = (x) => (x * 100).toFixed(0).padStart(3);
  for (const grade of [2, 5]) for (const f of [0.7, 1.0, 1.5, 2.2]) {
    const rows = [];
    for (let i = 0; i < PLAYS; i++) rows.push({ S: 0, A: 0, B: 0, n: 0, own: 0, ownS: 0, fresh: 0, freshS: 0 });
    for (let sd = 1; sd <= NSEED; sd++) {
      const rng = mulberry32(sd * 104729 + grade * 31 + Math.round(f * 10));
      const kid = makeKid('x', rng, { grade, keyMs: Math.round((grade === 2 ? 430 : 270) * (f >= 2 ? 1.4 : f >= 1.5 ? 1.2 : f < 1 ? 0.85 : 1)), base: () => ({ p: 0.95, f, floor: f, rate: 1 }) });
      const st = L.create(grade, { rng });
      let now = new Date(2026, 3, 6, 16, 0, 0).getTime();
      for (let pl = 0; pl < PLAYS; pl++) {
        const t0 = now + (pl % 2 ? 20 * 60000 : 0);
        let t = t0;
        L.startSession(st, t);
        const plan = planner(pl % 2 ? 'chain' : 'game', st, rng), ctx = { reviewsLeft: 3 }, R = rows[pl];
        for (let i = 0; i < N; i++) {
          const ask = plan(i, t, ctx);
          let p = null;
          if (ask.chain) {
            p = L.nextChain(st, { from: ask.getFrom(), tier: ask.tier, rng, now: t, maxKeys: ask.maxKeys });
            if (!p) { ask.cut(); p = L.next(st, { tier: 'easy', rng, now: t }); ask.setFrom(null); } else ask.setFrom(p.answer.text);
          } else {
            p = L.next(st, { tier: ask.tier, rng, now: t, maxKeys: ask.maxKeys });
            if (!p) p = L.next(st, { tier: ask.fallback || 'core', rng, now: t });
          }
          const e = st.skills[p.skill], had = e ? e.c : 0, light = !!(p.chain && (p.chain.bridge || p.chain.light));
          const par = L.par(st, p), res = kid.solve(p, par, t, i === 0), rep = L.report(st, p, res);
          if (rep.rank) {
            R[rep.rank]++; R.n++;
            if (!light) { if (had >= 5) { R.own++; if (rep.rank === 'S') R.ownS++; } else { R.fresh++; if (rep.rank === 'S') R.freshS++; } }
          }
          t += res.ms + 800;
        }
        L.endSession(st, t);
        if (pl % 2) now += L._.DAY;
      }
    }
    const S = rows.map((r) => r.S / (r.n || 1)), late = mean(S.slice(7)), mid = mean(S.slice(1)), slope = S[1] - late;
    console.log(`  ■ 小${grade}  f=${f.toFixed(1)}`);
    console.log('      回      ' + rows.map((r, i) => String(i + 1).padStart(4)).join(''));
    console.log('      S  %    ' + rows.map((r) => p0(r.S / (r.n || 1)).padStart(4)).join(''));
    console.log('      A  %    ' + rows.map((r) => p0(r.A / (r.n || 1)).padStart(4)).join(''));
    console.log('      B  %    ' + rows.map((r) => p0(r.B / (r.n || 1)).padStart(4)).join(''));
    console.log('      記録の少ないスキル（5問未満）の問題の割合 % ' + rows.map((r) => p0(r.fresh / ((r.fresh + r.own) || 1)).padStart(4)).join('') + `   そこでの S ${pct(rows.slice(1).reduce((a, r) => a + r.freshS, 0) / (rows.slice(1).reduce((a, r) => a + r.fresh, 0) || NaN))}／記録のあるスキルでの S ${pct(rows.slice(1).reduce((a, r) => a + r.ownS, 0) / (rows.slice(1).reduce((a, r) => a + r.own, 0) || NaN))}（2回目から）`);
    check(Math.abs(slope) <= 0.12, `回を追って S が系統的に下がらない：2回目 ${pct(S[1])} → 8〜12回目の平均 ${pct(late)}（差 ${(slope * 100).toFixed(0)} ポイント。12 以内）`);
    if (f > 1) check(mid >= 0.25 && mid <= 0.45, `目安より遅い子にも しんそくが 3〜4割：2〜12回目の S ${pct(mid)}（25〜45%）`);
    else console.log(`      ・ 2〜12回目の S ${pct(mid)}（目安より速い子は、しんそくラインの下限＝流暢の目安に当たるので S が続く。これは仕様）`);
  }
  console.log(bad ? `\n同じ速さで解き続ける子：× が ${bad} 件` : '\n同じ速さで解き続ける子：すべて ○');
  if (bad) process.exitCode = 1;
}
if (args.steady) { runSteady(); process.exit(process.exitCode || 0); }

const fullMode = MODE || 'auto', results = {};
for (const k of KIDS) {
  const R = run(k, fullMode, SEED);
  results[k] = R;
  if (!QUIET) console.log(report(k, fullMode, R, SEED));
}

if (!MODE) {
  // 呼ばれ方（auto / ゲームA型 / ゲームB型）と乱数の種を変えても同じ性質が出るか
  const rows = [];
  for (const mode of ['auto', 'game', 'chain']) for (const k of KIDS) for (let sd = 1; sd <= SEEDS; sd++) {
    const R = sd === SEED && mode === fullMode ? results[k] : run(k, mode, sd);
    rows.push({ mode, k, sd, m: metrics(R) });
  }
  console.log('');
  console.log(`================ 呼ばれ方と乱数の種を変えた比較（${DAYS}日 × ${SESS}×${PER}問）================`);
  console.log('  auto=エンジン任せ / game=ゲームA型（sure・easy 中心、core の一騎打ち、review は1プレイ4回まで）/ chain=ゲームB型（連鎖6割、ふみきり星で review→core）');
  console.log('  呼び方 子   種 | 腕だめし | 正答率 帯の日 最低日 最高日 | easy core 復習 | 配分 easy core 復習 | S   | 箱0が3〜6問 中央 | 箱2〜5 当日 最大おくれ | 重複 | 最多スキル 種類/日 | 開 未 ★0/1/2/3      | SRS 朝の期限max 大きさ');
  for (const r of rows) {
    const m = r.m;
    console.log(`  ${pad(r.mode, 5)}  ${pad(r.k, 4)} ${r.sd} | ${lpad(m.placedAt == null ? '-' : m.placedAt, 5)}問  | ${pct(m.acc)}  ${lpad(m.inBand, 2)}/${R0(DAYS)}  ${pct(m.minDay)}  ${pct(m.maxDay)}  | ${pct(m.easyAcc)} ${pct(m.coreAcc)} ${pct(m.reviewAcc)} |     ${pct(m.share.easy + m.share.sure)} ${pct(m.share.core + m.share.hard)} ${pct(m.share.review)} | ${pct(m.S)} |    ${pct(m.box0in36)}     ${lpad(m.box0med, 2)}  |      ${pct(m.onTime)}   ${lpad(m.lateMax, 2)}日      | ${(m.dupNear * 100).toFixed(1)}% |   ${pct(m.topMax)}     ${m.kindsMean.toFixed(0).padStart(2)}    | ${lpad(m.open, 2)} ${lpad(m.locked, 2)} ${m.stars.join('/').padEnd(10)} | ${lpad(m.srs, 3)}  ${lpad(m.dueMax, 3)}        ${m.sizeKB.toFixed(1)}KB`);
  }
  function R0(n) { return String(n); }

  // ---- 判定（auto の全部の種で）
  console.log('');
  console.log('================ 判定（auto。' + SEEDS + ' 通りの乱数）================');
  let bad = 0;
  const check = (cond, text) => { if (!cond) bad++; console.log(`  ${cond ? '○' : '×'} ${text}`); };
  const few = (list, f) => list.filter((m) => !f(m)).length <= ALLOW;      // 条件に合わないものが ALLOW 個まで
  for (const k of KIDS) {
    const A = rows.filter((r) => r.mode === 'auto' && r.k === k).map((r) => r.m);
    const rng = (f, d) => { const v = A.map(f); return `${Math.min(...v).toFixed(d)}〜${Math.max(...v).toFixed(d)}`; };
    const most = (f) => few(A, f);
    console.log(` ${k === 'aoi' ? 'あおい型（小2）' : 'ゆき型（小5）'}`);
    // 腕だめしは「遅いだけ」では不合格にしない・2問つづけてまちがえたら ひと息をはさむ、としたぶん、できる子ほど数問のびる（以前は30問以内）。
    // ふだんの問題にまぜて出るので、子どもからは区切りが見えない
    check(most((m) => m.placedAt != null && m.placedAt <= 38), `最初の30〜40問で適正位置に着く：腕だめしは ${rng((m) => m.placedAt, 0)} 問で終わる`);
    check(most((m) => m.acc >= 0.80 && m.acc <= 0.92), `正答率が 80〜92% の帯に収まる：30日の平均 ${rng((m) => m.acc * 100, 1)}%`);
    check(most((m) => m.first10 >= 0.80 && m.first10 <= 0.92), `　はじめの10日の平均 ${rng((m) => m.first10 * 100, 1)}%（新しい内容が次々に開く時期）`);
    check(most((m) => m.below <= 2 && m.minDay >= 0.75), `　80% を下回る日は ${rng((m) => m.below, 0)} 日まで（いちばん低い日 ${rng((m) => m.minDay * 100, 0)}%）`);
    console.log(`  ・ 帯に入った日は ${rng((m) => m.inBand, 0)}/${DAYS} 日。外れた日はほぼ 92% 超（いちばん高い日 ${rng((m) => m.maxDay * 100, 0)}%、おわりの10日の平均 ${rng((m) => m.last10 * 100, 1)}%）＝ 系統のスキルを全部開け終えたあと（${rng((m) => m.allOpenDay || DAYS + 1, 0)} 日目以降）`);
    check(most((m) => m.coreAcc >= 0.82 && m.coreAcc <= 0.92 && m.easyAcc >= 0.90), `層ごとの正答率：core ${rng((m) => m.coreAcc * 100, 0)}%（狙い 85〜90）、easy ${rng((m) => m.easyAcc * 100, 0)}%（狙い 95）、復習 ${rng((m) => m.reviewAcc * 100, 0)}%`);
    for (const id of results[k].kid.weak) {
      const W = A.map((m) => m.weak[id]);
      const f = (g, d) => { const v = W.map(g); return Math.min(...v) === Math.max(...v) ? String(v[0]) : `${Math.min(...v)}〜${Math.max(...v)}`; };
      const fr = (g) => { const v = W.map(g); return `${Math.min(...v).toFixed(1)}〜${Math.max(...v).toFixed(1)}`; };
      check(few(W, (w) => w.beforeAll >= 3 && w.afterAll <= w.beforeAll * 0.8 && w.stars >= 2), `苦手は繰り返し出て、できるようになったら減る：${pad(id, 13)} ★2 になるまで 1日 ${fr((w) => w.beforeAll)} 回（うち core・復習 ${fr((w) => w.before)}）→ なったあと 1日 ${fr((w) => w.afterAll)} 回（同 ${fr((w) => w.after)}）。★2 になった日 ${f((w) => w.star2day)}、30日後 ★${f((w) => w.stars)}`);
    }
    check(most((m) => m.topMax <= 0.35 && m.kindsMin >= 12), `同じスキルばかりにならない：1日でいちばん多いスキルの割合は最大 ${rng((m) => m.topMax * 100, 0)}%、1日のスキルの種類は最少 ${rng((m) => m.kindsMin, 0)}・平均 ${rng((m) => m.kindsMean, 0)}`);
    check(most((m) => m.box0in36 >= 0.98 && m.onTime >= 0.95) && A.every((m) => m.early === 0), `復習は間隔どおり：箱0が3〜6問あと（ひと息・腕だめしで待った分はのぞく）${rng((m) => m.box0in36 * 100, 0)}%、箱2〜5が予定の日 ${rng((m) => m.onTime * 100, 0)}%（早出し 0）`);
    check(most((m) => m.dupNear <= 0.02), `同じ問題の重複（直近10問以内）${rng((m) => m.dupNear * 100, 1)}%、同じセッション内 ${rng((m) => m.dupSess * 100, 1)}%`);
    check(A.every((m) => m.sizeKB <= 150), `状態の大きさ ${rng((m) => m.sizeKB, 1)}KB（上限 150KB）、SRS ${rng((m) => m.srs, 0)} 項目`);
    console.log(`  ・ S の割合 ${rng((m) => m.S * 100, 0)}%、復習の配分 ${rng((m) => m.share.review * 100, 0)}%、朝いちばんの期限 最大 ${rng((m) => m.dueMax, 0)} 問`);
  }
  // ゲーム型の呼び方で崩れていないか（参考。帯は easy 中心なので高めに出る）
  for (const mode of ['game', 'chain']) {
    const A = rows.filter((r) => r.mode === mode).map((r) => r.m);
    const rg = (f, d) => { const v = A.map(f); return `${Math.min(...v).toFixed(d)}〜${Math.max(...v).toFixed(d)}`; };
    console.log(` ${mode === 'game' ? 'ゲームA型の呼び方' : 'ゲームB型の呼び方'}（2人 × ${SEEDS} 通り）`);
    check(few(A, (m) => m.placedAt != null && m.placedAt <= (mode === 'game' ? 80 : 160)), `腕だめしが終わる：${rg((m) => m.placedAt, 0)} 問`);
    check(few(A, (m) => m.acc >= 0.86 && m.easyAcc >= 0.90), `正答率 ${rg((m) => m.acc * 100, 0)}%（easy ${rg((m) => m.easyAcc * 100, 0)}%、core ${rg((m) => m.coreAcc * 100, 0)}%）`);
    check(few(A, (m) => m.locked <= 6), `新しいスキルが開きつづける：30日後に未開放 ${rg((m) => m.locked, 0)}`);
    check(few(A, (m) => m.onTime >= (mode === 'game' ? 0.5 : 0.9)), `復習：箱2〜5が予定の日に出た割合 ${rg((m) => m.onTime * 100, 0)}%（最大 ${rg((m) => m.lateMax, 0)} 日おくれ）、箱0は中央値 ${rg((m) => m.box0med, 0)} 問あと`);
    const ws = [0, 0, 0, 0]; A.forEach((m) => Object.values(m.weak).forEach((w) => ws[w.stars]++));
    const d2 = A.map((m) => Object.values(m.weak).map((w) => w.star2day || 99)).reduce((a, b) => a.concat(b), []);
    console.log(`  ・ 苦手スキルの30日後：★0 ${ws[0]} / ★1 ${ws[1]} / ★2 ${ws[2]} / ★3 ${ws[3]}（のべ ${ws[0] + ws[1] + ws[2] + ws[3]}）。★2 になった日の中央値 ${median(d2) === 99 ? '30日より先' : median(d2) + ' 日目'}`);
  }
  console.log(bad ? `\n× が ${bad} 件あります` : '\nすべて ○');
  if (bad) process.exitCode = 1;
}

if (!MODE && !args.kid) { runScenarios(); runSteady(); }

// 機械で読める要約（最後の1行）
const brief = {};
for (const k of KIDS) {
  const m = metrics(results[k]);
  brief[k] = { mode: fullMode, placedAt: m.placedAt, acc: Math.round(m.acc * 1000) / 10, inBand: m.inBand, coreAcc: Math.round(m.coreAcc * 100), srsEnd: m.srs, sizeKB: Math.round(m.sizeKB * 10) / 10,
    box0in36: Math.round(m.box0in36 * 100), onTime: Math.round(m.onTime * 100), dupNear: Math.round(m.dupNear * 1000) / 10, stars: m.stars };
}
console.log('\n要約 ' + JSON.stringify(brief));
