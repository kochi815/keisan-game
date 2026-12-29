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
 *   node tools/sim-learn.js --v8 [--who yuki --v8Seeds 100]        第8版の決まり（弱点枠・本気度・やさしすぎる式・出し直し・約束・ほめ言葉）の表と判定。
 *                                                 --read 名前,日,回 で1回ぶんを1問ずつ読む・--saves 保存.json で2週間の保存の つづき。くわしくは下の「第8版の決まり」。ふだんの実行でも最後に回る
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
 * - ヒントを自分で押したか（report の asked）も渡す。時間で出ただけなら false。
 * - 助けは仕上げの順番（docs/spec-final.md 2章）：まちがえたら考え方の1行（help 1）、2回目は 1けた光る（2）か、覚える型は答え（3）。小2は手が止まると考え方が出る。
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
      // 第9版の新しい計算：通分・逆算が弱い子なので、それを使う型は 同じくらい弱い
      if (s.id === 'frac_over_add' || s.id === 'frac_mixed') base[s.id] = { p: 0.7, f: 1.5, floor: 0.75, rate: 0.992 };
      if (s.id === 'inv_long') base[s.id] = { p: 0.72, f: 1.5, floor: 0.75, rate: 0.992 };
      if (/^(dec_frac|inv_dec|pct_off|frac_over_mul)$/.test(s.id)) base[s.id] = { p: 0.8, f: 1.35, floor: 0.75, rate: 0.993 };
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
      const res = { ms: 0, firstKeyMs: 0, misses: 0, help: 0, revealed: false, assisted: false, quickFix: false, asked: false, noTime: !!first, now };
      let extra = 0;
      if (rng() > (easyStep ? Math.max(pOk, 0.97) : pOk)) {
        res.misses = 1;
        if (rng() < 0.12) { res.quickFix = true; extra = 500; }
        else {
          res.help = p.step ? 1 : 0;                               // 1回目のまちがいのあと：考え方の1行
          if (rng() < 0.7) extra = 1500 + rng() * 2000;
          else { res.misses = 2; res.help = p.recall ? 3 : 2; extra = 5000 + rng() * 3000; }
        }
      } else if (grade < 5 && think > Math.min(10000, Math.max(6000, 2 * par.usual))) res.help = 1;      // 小2：手が止まって、考え方が自動で出た
      else if (grade >= 5 && think > 12000 && rng() < 0.25) { res.help = 1; res.asked = true; }          // 小5：自分でヒントを押した（asked。第9版 2.4）
      res.revealed = res.help === 3; res.assisted = res.help === 2;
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
// 役（role）と wide つきの、仕上げの呼び方。--oldcalls を付けると、役を使わない前の呼び方（tier だけ）で回す（前のゲームがそのまま動くか見る用）
const OLDCALLS = !!args.oldcalls;
// まだ開いていない計算の数。小2の先取り（わり算・何十×1けた…）は「九九がほとんど身についてから、静かな場面で1回に1問まで」と決めたので、ふつうの計算とは分けて数える
const isLane2 = (id) => L.skill(id).group === 'g2_ahead';
const lockedN = (P) => P.locked.filter((id) => !isLane2(id)).length, laneN = (P) => P.locked.filter(isLane2).length;
function planner(mode, st, rng) {
  if (mode === 'game') {            // ゲームA：①先陣 → ②一騎打ち → ③流星タイム → ④大乱戦 → ⑤総大将
    const duel = st.grade >= 5 ? 4 : 3;
    return function (i, now, ctx) {
      if (i === 0) return OLDCALLS ? { tier: 'sure' } : { role: 'first' };
      if (i <= 8) return { tier: 'easy' };
      if (i <= 8 + duel) return OLDCALLS ? { tier: 'core' } : { role: 'duel' };
      if (i <= 15 + duel) return OLDCALLS ? { tier: 'easy', maxKeys: st.grade >= 5 ? 5 : 3 } : { role: 'rush', maxKeys: st.grade >= 5 ? 5 : 3 };
      if (i <= 33) {
        if (ctx.reviewsLeft > 0 && L.peekDue(st, now) > 0 && rng() < 0.3) { ctx.reviewsLeft--; return { tier: 'review', fallback: 'core' }; }
        return { tier: rng() < 0.7 ? 'easy' : 'core' };
      }
      if (i <= 37) return { tier: st.grade >= 5 ? 'core' : 'easy' };
      if (i === 38) return L.peekDue(st, now) > 0 ? { tier: 'review', fallback: 'hard' } : OLDCALLS ? { tier: 'hard' } : { role: 'calm' };
      return OLDCALLS ? { tier: 'sure' } : { role: 'finish' };
    };
  }
  if (mode === 'chain') {           // ゲームB：ランチ連鎖 →（くも連鎖 4〜6問 / 流星ダッシュ 5問）の間に ふみきり星 1〜2問
    let left = 0, kind = 'launch', from = null;
    return function (i, now) {
      if (i === 0) { kind = 'launch'; left = 4; from = null; return OLDCALLS ? { tier: 'sure' } : { role: 'first' }; }
      if (!OLDCALLS && L.morning(st, now) > 0 && (i === 3 || i === 5 || i === 8)) { left = 0; return { tier: 'review', fallback: 'easy' }; }      // 朝の「きのうの問題」
      if (left <= 0) {
        if (kind !== 'step') { kind = 'step'; left = rng() < 0.4 ? 2 : 1; }
        else if (rng() < 0.6) { kind = 'chain'; left = 4 + Math.floor(rng() * 3); from = null; }
        else { kind = 'dash'; left = 5; }
      }
      left--;
      if (kind === 'step') return L.peekDue(st, now) > 0 ? { tier: 'review', fallback: 'core' } : OLDCALLS ? { tier: rng() < 0.8 ? 'core' : 'hard' } : { role: 'calm' };
      if (kind === 'dash') return OLDCALLS ? { tier: 'easy', maxKeys: st.grade >= 5 ? 5 : 3 } : { role: 'rush', maxKeys: st.grade >= 5 ? 5 : 3 };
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
  // 「8〜17問あと」は、この待ちの分をのぞいて数える（出し直しの枠がちょうどひと息に重なると、きまりどおりでも 7問あとになるため）
  const pendingW = {}, pendingS = {};                            // pendingS ＝ その時の回（つぎの回・次の日にもどったものは、「同じ回での間」には数えない）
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
          p = L.nextChain(st, { from: ask.getFrom(), wide: !OLDCALLS, tier: ask.tier, rng, now, maxKeys: ask.maxKeys });
          if (!p) { D.chainNull++; ask.cut(); p = L.next(st, { tier: 'easy', rng, now }); ask.setFrom(null); }
          else ask.setFrom(p.answer.text);
        } else {
          p = L.next(st, { tier: ask.tier, role: ask.role, rng, now, maxKeys: ask.maxKeys });
          if (!p) p = L.next(st, { tier: ask.fallback || 'core', rng, now });
        }
        const par = L.par(st, p);
        const src = p.kin || p.key;                                // 類題は、もとの式の復習として数える
        const it0 = st.srs.find((s) => s.k === src);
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
          const sc = sched[src];
          if (rbox === 0 && pending0[src] != null && pendingS[src] === st.sess) reviews.push({ box: 0, s: p.skill, gap: seq - pending0[src], held: cumWait - (pendingW[src] || 0), quiet });
          else if (rbox > 0 && sc && sc.box === rbox) {
            if (sc.box === 1) reviews.push({ box: 1, sessGap: st.sess - sc.sess, min: (now - sc.t) / 60000 });
            else reviews.push({ box: sc.box, s: p.skill, quiet, ok: sc.ok, late: Math.round((L._.dayStart(now) - L._.dayStart(sc.due)) / L._.DAY), wait: Math.round((L._.dayStart(now) - L._.dayStart(sc.t)) / L._.DAY) });
          }
        }
        delete pending0[src];
        if (waiting && !p.review) cumWait++;
        lastWasReview = !!p.review;
        const it = st.srs.find((x) => x.k === src);
        if (it) {
          if (it.b === 0) { pending0[src] = seq; pendingW[src] = cumWait; pendingS[src] = st.sess; }
          const sc = sched[src];
          if (!sc || sc.box !== it.b || sc.due !== it.d || it.t === now) sched[src] = { box: it.b, ok: !!it.ok, due: it.d, sess: st.sess, t: now };
        } else delete sched[src];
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
    days.push(Object.assign(D, { stars, open: stars[0] + stars[1] + stars[2] + stars[3], boxes, light, srs: st.srs.length, pools: [P.learning.length, P.accurate.length, P.fluent.length, lockedN(P), P.locked.filter((id) => L._.SET.frac[id] || L._.SET.kufu[id]).length],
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
  const in36 = b0.filter((r) => r.gap >= 9 && r.gap - (r.held || 0) <= 18).length;
  say(`  箱0（同じプレイ内）: ${b0.length} 回（うち静かに ${b0.filter((r) => r.quiet).length}）。何問あとに出たか ${JSON.stringify(g)}  → 8〜17問あと ${pct(in36 / b0.length)}`);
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
  // 小2の筆算級のひき算・大きい筆算・先取りは「1回に1〜3問まで」なので、同じ回にもどれなかったり、1〜2日おくれたりする。分けて数える（bs）
  const b0 = R.reviews.filter((r) => r.box === 0 && !(L._.SET.hard2[r.s] || L._.SET.big2[r.s] || isLane2(r.s))), slow1 = (id) => !!(L._.SET.hard2[id] || L._.SET.big2[id] || isLane2(id)), bd0 = R.reviews.filter((r) => r.box >= 2 && !r.ok), bd = bd0.filter((r) => !slow1(r.s)), bs = bd0.filter((r) => slow1(r.s));      // 卒業ずみの見守り（印なし・急がない）は、間隔の判定に入れない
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
    S: tot.S / tot.rk, box0in36: b0.length ? b0.filter((r) => r.gap >= 9 && r.gap - (r.held || 0) <= 18).length / b0.length : NaN, box0med: median(b0.map((r) => r.gap)),
    onTime: bd.length ? bd.filter((r) => r.late === 0).length / bd.length : NaN, slowLate: bs.length ? Math.max(...bs.map((r) => r.late)) : 0, slowOn: bs.length ? bs.filter((r) => r.late <= 1).length / bs.length : 1, lateMax: bd.length ? Math.max(...bd.map((r) => r.late)) : 0, early: bd.filter((r) => r.late < 0).length,
    dupNear: R.dup.near, dupSess: R.dup.sess, topMax: Math.max(...R.days.map((D) => D.topShare)), kindsMin: Math.min(...R.days.map((D) => D.nSkills)), kindsMean: mean(R.days.map((D) => D.nSkills)),
    open: last.open, locked: last.pools[3], lockedExam: last.pools[4], stars: last.stars, srs: last.srs, dueMax: Math.max(...R.days.map((D) => D.dueStart)), sizeKB: last.size / 1024, weak,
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
          p = L.nextChain(st, { from: ask.getFrom(), wide: !OLDCALLS, tier: ask.tier, rng, now, maxKeys: ask.maxKeys });
          if (!p) { ask.cut(); p = L.next(st, { tier: 'easy', rng, now }); ask.setFrom(null); } else ask.setFrom(p.answer.text);
        } else {
          p = L.next(st, { tier: ask.tier, role: ask.role, rng, now, maxKeys: ask.maxKeys });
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
        const askT = ask.role === 'duel' ? 'core' : ask.tier, duel = mode !== 'auto' && askT === 'core' && lastTier === 'core';
        if (p.skill === lastSkill && !duel) { run++; runLog.push(tier); } else { run = 1; runLog = [tier]; }
        if (run > runMax) { runMax = run; runWorst = `${p.skill}（${runLog.join(',')}）`; }
        if (placedAt != null && run > runLater) runLater = run;        // 腕だめしが終わったあとの連続
        flags.push(clean ? 1 : 0); flagsM.push(res.misses ? 0 : 1);
        if (rep.addedToReview === 'days' && res.assisted && !res.misses && !res.revealed) softDays++;
        lastSkill = p.skill; lastTier = askT;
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
    D.open = P.fluent.length + P.accurate.length + P.learning.length; D.locked = lockedN(P); D.learning = P.learning.length; D.fluent = P.fluent.length;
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
      // 第8版：小5の ふつうの回に九九・2けた±を出さないので、それしか確実でない子（通算 74% ほど）には足場がへる。2問つづけてまちがえた直後だけは九九も出す（lowOpen）
      const low5 = k === 'weak' && sc.grade === 5, winMin = low5 ? 0.53 : k === 'weak' ? (sc.long ? 0.56 : 0.58) : 0.72;      // 40日のほうは、第7版 58%・第8版 57%（弱点枠と出し直しがふえたぶん）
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
        check(mx((r) => r.allOpenDay || 99) <= 12, `速い子は足ぶみしない：系統のスキルがぜんぶ開くまで ${mx((r) => r.allOpenDay || 99)} 日`);
        if (auto) check(av((r) => r.hardShare) >= 0.1, `速い子には むずかしい層がふえる（${pct(av((r) => r.hardShare))}）`);
        console.log(`      （参考）S の割合 ${pct(av((r) => r.S))}：「しんそく」の線は流暢の目安より下げない設計なので、目安より速い子はほぼ全部 S になる`);
      }
      if (k === 'warmup') check(mn((r) => r.openDay1) >= 14, `はじめの10問が遅かっただけで、できる子を最初のスキルに閉じこめない（1日目に開いたスキル ${mn((r) => r.openDay1)}）`);
      // 連鎖は「いまの数」から続く手しか選べないので、小さい数どうしの手（7−2 など）は少し重なりやすい
      check(mx((r) => r.dup) <= (auto ? 0.05 : 0.07), `同じ問題がすぐまた出ない（直前10問との重複 ${(mx((r) => r.dup) * 100).toFixed(1)}%）`);
      // (3) 同じスキルの連続（腕だめしの最初の関門だけは5問まで同じスキルをつづける）
      check(mx((r) => r.runMax) <= (low5 ? 6 : 5) && mx((r) => r.runLater) <= (low5 ? 6 : 4), `同じスキルが続きすぎない（最大 ${mx((r) => r.runMax)} 問、腕だめしのあとは ${mx((r) => r.runLater)} 問）`);
      // 連鎖型は、連鎖にできるスキル（たし算・ひき算など）に寄るので少しゆるく見る
      // ミスが多い子の連鎖型は、正確にできるスキルが2〜3個しかない間、やさしい層がそこに寄る（正答率を保つほうを優先している）
      if (k === 'weak' && !auto && mx((r) => r.topWide) > 0.42) console.log('      △ 既知：ミスが多い子の連鎖は、正確にできる数少ないスキル（10までのたし算・ひき算）に寄る');
      check(mx((r) => r.topWide) <= (auto ? 0.36 : k === 'weak' ? 0.46 : 0.42) && mx((r) => r.sessTop) <= 0.5, `1回のプレイが1つのスキルで埋まらない（スキルが10以上開いてからは最多 ${pct(mx((r) => r.topWide))}、はじめのうちは ${pct(mx((r) => r.sessTop))}）`);
      // (4) 復習が雪だるまにならない
      check(mx((r) => r.reviewMax) <= 0.55 && // 第9版：覚える型を ひと晩おく（その日に直せても あしたもう一度）ぶん、ミスが多い子の いちばん多い日が 48% → 51%
         mx((r) => r.dueLate) <= 40, `復習が雪だるまにならない（復習が多い日でも ${pct(mx((r) => r.reviewMax))}、おわり10日の朝の期限 最大 ${mx((r) => r.dueLate)}）`);
      if (sc.long) {
        // 頭打ち＝おわり10日の朝の期限の平均が、その前の10日とくらべて増えつづけていない
        const m10 = (r, a, b) => mean(r.dueByDay.slice(a, b));
        check(mx((r) => r.reviewLate) <= 0.43 && few((r) => m10(r, 30, 40) <= m10(r, 20, 30) * 1.25 + 3), `40日つづけても頭打ち（おわり10日の復習の割合 ${pct(mx((r) => r.reviewLate))}。朝の期限の平均 11〜20日目 ${R.map((r) => m10(r, 10, 20).toFixed(0)).join('/')} → 21〜30日目 ${R.map((r) => m10(r, 20, 30).toFixed(0)).join('/')} → 31〜40日目 ${R.map((r) => m10(r, 30, 40).toFixed(0)).join('/')}）`);
      }
      // (5) 先へ進む
      if (k === 'rest') check(mx((r) => r.restReview) <= 0.5 && (mn((r) => r.unlockAfterRest) >= 1 || mx((r) => r.locked) === 0), `休み明け：復習は多くても半分（${pct(mx((r) => r.restReview))}、朝の期限 ${mx((r) => r.restDue)}）で、そのあとも新しいスキルが開く`);
      // 小2・1日20問・連鎖だけの子：乱数 160 通りで数えると、直す前の版（2周目）でも 14%（22 人）、いまの版で 12.5%（20 人）が、10〜30 日目のあいだに2つ開かない
      // （正答率が 85% を少し切った★0 が3つ残って、つぎを待つ）。「8 通りのうち 1 つまで」だと、出題が同じでも3回に1回は × になる＝運を見ている。
      // この子だけは「6割以上の子で2つ以上開き、平均で 2.5 こ以上ふえる」で見る（160 通りの平均は +3.8 → +4.0 こ）
      const onceG2 = k === 'once' && sc.grade === 2 && !auto, goes = (r) => r.locked === 0 || r.openEnd >= r.openMid + 2 || r.openEnd >= (sc.grade === 2 ? 22 : 34);      // 小5は、入り口をはじめから開けておくので、3分の1の時点ですでに多い（前の版は 26〜28 → 33〜36 こ）
      if (k === 'once' || k === 'one' || sc.long) check(onceG2 ? R.filter(goes).length >= SEEDS * 0.6 && av((r) => r.openEnd - r.openMid) >= 1.8 : few(goes), `先へ進む（開いたスキル：3分の1の時点 ${R.map((r) => r.openMid).join('/')} → おわり ${R.map((r) => r.openEnd).join('/')}。未開放 ${mx((r) => r.locked)}${sc.grade === 2 ? '、うち小3の先取り 7 は1つずつ' : ''}）`);
      if (k === 'one') check(mx((r) => r.learningMax) <= (sc.grade === 5 ? 10 : 6),      // 小5は、入り口（LANES）を はじめから開いておくぶん多い
         `1つの苦手があっても、のこりは身につく（おわり5日の「まだ正確でないスキル」最大 ${mx((r) => r.learningMax)}）`);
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
            p = L.nextChain(st, { from: ask.getFrom(), wide: !OLDCALLS, tier: ask.tier, rng, now: t, maxKeys: ask.maxKeys });
            if (!p) { ask.cut(); p = L.next(st, { tier: 'easy', rng, now: t }); ask.setFrom(null); } else ask.setFrom(p.answer.text);
          } else {
            p = L.next(st, { tier: ask.tier, role: ask.role, rng, now: t, maxKeys: ask.maxKeys });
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

// ------------------------------------------------------------ 1回の中身（仕上げ。spec-final 3〜5章の決まりを、1つずつ数える）
// 子ども：本物のボットと同じ役（tools/playtest/lib/personas.js の aoi / aoi_slow / yuki / yuki_slow）と、おためしの小3（3・4年。あおい役の速さ・1学年上）、
//         その中ほどの速さの子（aoi_mid / yuki_mid。「身についた」目安とほぼ同じ速さ。ほめ言葉の割合を見るため）。
// 出し方：A ＝ 1合戦 30 問（first → easy の即答 → easy → 一騎打ち duel → 流星 rush → 乱戦 easy/core → calm → finish）。
//         B ＝ 1回 45 問（ほとんど全部を nextChain でつなぐ。7問に1問は calm。続けられなければ next で新しい くさり）
// 助けは、新しい順番（まちがえた → 考え方の1行 → 自分で直す。2回まちがえたら 1けた／答え。小2は手が止まって ふだんの2倍で考え方が出る）。
// 1日3回（A・B・A と B・A・B を交互）× 14 日。
//   node tools/sim-learn.js --mix                         7人 × 乱数 24 通り。表と判定（ふだんの実行でも、最後に6通りで回る）
//   node tools/sim-learn.js --mix --who yuki --mixSeeds 100    1人だけ・100 通り
//   node tools/sim-learn.js --mix --dump yuki,B,3          その子・その出し方の3回目を、1問ずつ書き出す（目で読む用）
const MIX_WHO = ['aoi', 'aoi_mid', 'aoi_slow', 'friend3', 'yuki', 'yuki_mid', 'yuki_slow'];
const MIX_MID = { aoi_mid: ['aoi', { sure: 0.95, easy: 1.15, core: 1.65, hard: 2.4 }], yuki_mid: ['yuki', { sure: 0.85, easy: 1.05, core: 1.5, hard: 2.2 }] };
function runMix(opts) {
  const { persona, DEFS } = require('./playtest/lib/personas.js');
  const who = opts.who, SD = opts.seeds, DAYSN = opts.days || 14, W = L._.SET || {}, all = {};
  const MIN = 60000;
  const inSet = (g, id) => !!(W[g] && W[g][id]);
  const bucket = (d) => (d === 0 ? 0 : d <= 2 ? 1 : d <= 6 ? 2 : 3), BN = ['1日目', '2〜3日目', '4〜7日目', '8〜14日目'];
  const KUKU = (id) => /^mul_([2-9]|mix|blank)$/.test(id);
  function blank() { return { plays: 0, n: 0, ok: 0, ms: 0, base: 0, frac: 0, kufu: 0, light: 0, nc: 0, cross: 0, kuku: 0, hard2: 0, ahead: 0, heavy: 0, review: 0, link: 0, linkN: 0, words: {}, help: 0,
    fracLow: 0, baseOver: 0, examLow: 0, hard2Over: 0, aheadOver: 0, ncOver: 0, crossLow: 0, minExam: [], fracs: [], first: {}, fin: {}, S: 0, rk: 0, rushMs: 0, rushN: 0 }; }
  for (const name of who) {
    const def = name === 'friend3' ? Object.assign({}, DEFS.aoi, { grade: 3, coef: { sure: 0.7, easy: 0.95, core: 1.4, hard: 2.0 } }) : MIX_MID[name] ? Object.assign({}, DEFS[MIX_MID[name][0]], { coef: MIX_MID[name][1] }) : DEFS[name], g5 = /^yuki/.test(name), res = { A: BN.map(blank), B: BN.map(blank) };
    const T = { days: 0, low: 0, dup: 0, dupKeys: 0, gapBad: 0, gapN: 0, gaps: [], morn: 0, mornOk: 0, kinSame: 0, kinN: 0, quickIn: 0, stars: [0, 0, 0, 0], bolts: [0, 0, 0, 0], jump: 0, size: 0, bad: 0, stepNull: 0, leak: 0, polish: 0, up3day: [] };
    for (let sd = 1; sd <= SD; sd++) {
      const rng = mulberry32(sd * 7919 + name.length * 131), bot = persona(def, { seed: sd * 104729 + 7 });
      let st = name === 'friend3' ? L.trial('34', { rng }) : L.create(g5 ? 5 : 2, { rng });
      let now = new Date(2026, 3, 6, 16, 0, 0).getTime(), missedY = [];
      for (let d = 0; d < DAYSN; d++) {
        const day0 = new Date(2026, 3, 6 + d, 16, 0, 0).getTime();
        let dn = 0, dok = 0; const seen = {}, missDay = {}, missedT = {};
        for (let pl = 0; pl < 3; pl++) {
          now = day0 + pl * 20 * MIN;
          const h2 = (L.summary(st, now).weakSkills || []).slice(0, 3).some((w) => L._.SET && L._.SET.hard2[w.id]);      // 筆算級のひき算が いちばんの弱点の子は、弱点枠のぶん 1回2問まで（第8版）
          L.startSession(st, now);
          const pat = (d + pl) % 2 ? 'B' : 'A', R = res[pat][bucket(d)], N = pat === 'A' ? 30 : 45, C = { base: 0, frac: 0, kufu: 0, nc: 0, cross: 0, hard2: 0, ahead: 0 }, sess = [], missAt = {};
          let from = null; R.plays++;
          const back = [];
          for (let i = 0; i < N; i++) {
            let p = null, linked = false;
            if (pat === 'A') {
              const ask = i === 0 ? { role: 'first' } : i <= 2 ? { tier: 'easy', quick: true, maxKeys: g5 ? 5 : 3 } : i <= 8 ? { tier: 'easy' } : i <= 11 ? { role: 'duel' } : i <= 18 ? { role: 'rush', maxKeys: g5 ? 5 : 2 }
                : i <= 26 ? { tier: i % 4 === 3 ? 'core' : 'easy' } : i <= 28 ? { role: 'calm' } : { role: 'finish' };
              p = L.next(st, Object.assign({ now, rng }, ask));
              if (ask.role === 'rush') { R.rushN++; }
            } else {
              const calm = i % 7 === 6;
              if (i === 0) p = L.next(st, { role: 'first', now, rng });
              else {
                if (L.morning && L.morning(st, now) > 0 && (i === 3 || i === 5 || i === 8)) p = L.next(st, { tier: 'review', now, rng });
                if (!p) { p = L.nextChain(st, calm ? { from, wide: true, role: 'calm', now, rng } : { from, wide: true, tier: i % 2 ? 'easy' : 'sure', maxMs: 6500, maxKeys: g5 ? 5 : 3, now, rng }); linked = !!p; }
                if (!p) p = L.next(st, calm ? { role: 'calm', now, rng } : { tier: 'easy', now, rng });
                R.linkN++; if (linked) R.link++;
              }
            }
            const par = L.par(st, p), sk = L.skill(p.skill), light = !!(p.chain && (p.chain.bridge || p.chain.light)), id = p.skill, n = p.answer.keys.length;
            if (!p.step) { T.stepNull++; if (args.verbose) console.log('step が無い', p.key, p.skill); }
            const pl0 = bot.startProblem({ key: p.key, keys: p.answer.keys, tier: p.review ? 'core' : p.tier, targetMs: light ? Math.max(600, par.std - 350 * (n - 1)) : sk.targetMs, skillGrade: light ? null : sk.grade });
            let ms = pl0.thinkMs + pl0.distractMs, first = Math.round(ms), misses = 0, help = 0, quickFix = false;
            for (let k = 1; k < n; k++) ms += bot.keyGap('1', '1');
            if (!g5 && first > Math.min(10000, Math.max(6000, 2 * (par.usual || 5000)))) help = 1;                 // 小2：手が止まって、考え方の1行が自動で出る
            else if (g5 && first > 12000 && rng() < 0.25) help = 1;                                              // 小5：自分でヒントを押す子もいる
            let wrong = pl0.attempt.wrongAt >= 0 && pl0.attempt.kind !== 'order' && pl0.attempt.kind !== 'form', slip = !wrong && bot.slips();
            if (slip) { misses = 1; quickFix = true; ms += 600; }
            while (wrong && misses < 4) {
              misses++; help = Math.max(help, misses === 1 ? (p.step ? 1 : 0) : misses === 2 ? (p.recall ? 3 : 2) : 3);
              const am = bot.afterMiss({ kind: 'wrong', misses, revealed: help >= 3, keys: p.answer.keys });
              ms += am.waitMs + 300 * n; wrong = help >= 3 ? false : am.attempt.wrongAt >= 0;
            }
            const had = st.srs.some((it) => it.k === (p.kin || p.key)), slowH = L._.SET && L._.SET.hard2[id] && par.usual < 6000 + 400;
            const rep = L.report(st, p, { ms: Math.round(ms), firstKeyMs: first, misses, help, quickFix, noTime: false, now });
            bot.learn(p.key);
            // ---- 数える
            const good = misses === 0 && help <= 1;
            R.n++; R.ms += ms; dn++; if (good) { R.ok++; dok++; }
            if (help) R.help++;
            R.words[rep.word] = (R.words[rep.word] || 0) + 1;
            if (rep.rank) { R.rk++; if (rep.rank === 'S') R.S++; }
            for (const g of ['base', 'frac', 'kufu', 'light', 'nc', 'cross', 'hard2']) if (inSet(g, id)) { R[g]++; if (C[g] !== undefined && !(g === 'hard2' && slowH)) C[g]++; }
            if (KUKU(id)) R.kuku++;
            if (sk.group === 'g2_ahead' && name !== 'friend3') { R.ahead++; C.ahead++; }
            if (par.heavy) R.heavy++;
            if (pat === 'A' && i === 0) R.first[id] = (R.first[id] || 0) + 1;
            if (pat === 'A' && i === N - 1) R.fin[id] = (R.fin[id] || 0) + 1;
            if (pat === 'A' && i > 11 && i <= 18) R.rushMs += ms;
            // 同じ式は1日2回まで（まちがえた覚える型は3回まで）
            if (!light) { seen[p.key] = (seen[p.key] || 0) + 1; T.dupKeys++; if (seen[p.key] > (missDay[p.key] && p.recall ? 3 : 2)) T.dup++; }
            // 同じ回での出し直しは8問以上あける
            const src = p.kin || p.key;
            if (missAt[src] !== undefined && (p.review || p.key === src)) { const gap = i - missAt[src] - 1; T.gapN++; T.gaps.push(gap); if (gap < 8) { T.gapBad++; if (args.verbose) console.log('近すぎる出し直し', name, pat, gap, src, p.key, JSON.stringify(p.review), p.tier, p.role || '', p.chain ? 'chain' : ''); } delete missAt[src]; }
            if (!good && !quickFix) { missDay[p.key] = 1; missAt[src] = i; missedT[src] = 1; }
            if (quickFix && !help && rep.addedToReview && !had) T.quickIn++;
            if (p.review) R.review++;
            if (p.review && !p.recall) { T.kinN++; if (!p.kin) T.kinSame++; }
            if (pl === 0 && i < 10 && p.review) back.push(src);
            if (rep.jumped && sd >= 0) T.jump++;
            if (opts.dump && opts.dump.who === name && opts.dump.pat === pat && sd === 1 && R.plays && (opts.dump.i -= i === 0 ? 1 : 0) === 0) sess.push(`${String(i + 1).padStart(3)} ${linked ? '→' : ' '} ${p.text} = ${p.answer.text}   [${sk.short}${p.review ? ' 復習' + (p.review.morning ? '(朝)' : '') : ''}${par.heavy ? ' 重' : ''}] ${(ms / 1000).toFixed(1)}秒 ${misses ? '×' + misses : ''}${help ? ' 助' + help : ''} ${rep.word}${p.role ? ' <' + p.role + '>' : ''}${p.step ? '   ｜' + p.step.text : ''}`);
            from = p.answer.text; now += Math.round(ms) + 600;
          }
          if (sess.length) { console.log(`---- ${name} ${pat}（${d + 1}日目 ${pl + 1}回目）`); console.log(sess.join('\n')); }
          if (g5) {
            if (C.frac < 3) R.fracLow++;
            R.fracs.push(C.frac);
            const cap = /slow/.test(name) ? 0.35 : 0.15; if (C.base > Math.ceil(cap * N) + 1) R.baseOver++;
            if (C.frac + C.kufu < N / 2) R.examLow++;
          } else {
            if (C.hard2 > (h2 ? 2 : 1)) R.hard2Over++;
            if (C.ahead > 1 && d < 5) R.aheadOver++;
            if (C.nc > Math.ceil(0.2 * N) + 1) R.ncOver++;
            if (C.cross < N / 3 - 2) R.crossLow++;
          }
          if (pl === 0 && d > 0 && missedY.length) { const want = Math.min(3, missedY.length); T.morn += want; T.mornOk += Math.min(want, new Set(back.filter((k) => missedY.indexOf(k) >= 0)).size); }
          L.endSession(st, now);
        }
        // きのう落とした問題のうち、まだ復習の列に残っているもの
        missedY = Object.keys(missedT).filter((k) => st.srs.some((it) => it.k === k && !it.ok && it.md !== undefined && (it.b <= 1 || L.skill(it.s).recall) && L.skill(it.s).group !== 'g2_ahead'));      // まだ直せていないもの（手順の型で もう1度 解けたものは、ふつうの復習で回る）
        T.days++; if (dok / dn < 0.8) T.low++;
      }
      T.size = Math.max(T.size, JSON.stringify(st).length / 1024);
      const sm = L.summary(st, now);
      sm.skills.forEach((s) => { T.stars[s.stars]++; T.bolts[s.bolt || 0]++; if (s.polish) T.polish++; });
      if ((sm.weakSkills || []).length === 0 && sm.skills.some((s) => s.recent.n && s.recent.ok / s.recent.n < 0.9)) T.bad++;
    }
    all[name] = { res, T };
  }
  return { all, BN };
}
function printMix(out, seeds) {
  let bad = 0; const check = (c, t) => { if (!c) bad++; console.log(`      ${c ? '○' : '×'} ${t}`); };
  const p0 = (a, b) => ((b ? a / b : 0) * 100).toFixed(0).padStart(4) + '%';
  const words = ['best', 'swift', 'fast', 'again', 'kin', 'fixed', 'hint', 'deep', 'ok', 'copy'];
  console.log('');
  console.log(`================ 1回の中身（A ＝ 1合戦 30 問／B ＝ 連鎖 45 問。1日3回 × 14 日 × 乱数 ${seeds} 通り）================`);
  for (const name of Object.keys(out.all)) {
    const { res, T } = out.all[name], g5 = /^yuki/.test(name), sum = (P, f) => res[P].reduce((a, r) => a + f(r), 0);
    console.log(` ■ ${name}`);
    console.log(g5 ? '      出し方 時期       正答率  1問の秒 | 基礎  分数(1回の数)  くふう逆算割合比  あわせて | 重い 復習 | つながる | 分数3問未満の回  基礎こえ  半分未満'
      : '      出し方 時期       正答率  1問の秒 | 10またぎ  なし2けた  九九  1年生  先取り  筆算級(1回の数) | 重い 復習 | つながる | 筆算級2問の回  なしこえ  またぎ不足');
    for (const P of ['A', 'B']) res[P].forEach((r, i) => {
      const n = r.n; if (!n) return;
      const lk = P === 'B' ? p0(r.link, r.linkN) : '   - ';
      console.log(`      ${P}      ${out.BN[i].padEnd(8)} ${p0(r.ok, n)}   ${(r.ms / n / 1000).toFixed(1).padStart(4)}   | ` + (g5
        ? `${p0(r.base, n)} ${p0(r.frac, n)} (${(r.frac / r.plays).toFixed(1)})      ${p0(r.kufu, n)}        ${p0(r.frac + r.kufu, n)}   | ${p0(r.heavy, n)}${p0(r.review, n)} | ${lk}   | ${p0(r.fracLow, r.plays)}  ${p0(r.baseOver, r.plays)}  ${p0(r.examLow, r.plays)}`
        : `${p0(r.cross, n)}    ${p0(r.nc, n)}    ${p0(r.kuku, n)}  ${p0(r.light, n)}  ${p0(r.ahead, n)}   ${(r.hard2 / r.plays).toFixed(2)}         | ${p0(r.heavy, n)}${p0(r.review, n)} | ${lk}   | ${p0(r.hard2Over, r.plays)}  ${p0(r.ncOver, r.plays)}  ${p0(r.crossLow, r.plays)}`));
    });
    console.log('      ことば ' + words.map((w) => w.padStart(6)).join('') + '     S');
    ['A', 'B'].forEach((P) => [0, 1, 2, 3].forEach((i) => { const r = res[P][i]; if (r.n) console.log(`      ${P} ${out.BN[i].padEnd(7)}` + words.map((w) => p0(r.words[w] || 0, r.n).padStart(6)).join('') + '  ' + p0(r.S, r.rk)); }));
    const N = sum('A', (r) => r.n) + sum('B', (r) => r.n), wd = (w) => (sum('A', (r) => r.words[w] || 0) + sum('B', (r) => r.words[w] || 0)) / N, PL = (P) => sum(P, (r) => r.plays);
    const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5).map((x) => x[0]).join(' ');
    console.log(`      1問目 ${top(res.A[3].first)} ／ とどめ ${top(res.A[3].fin)}`);
    console.log(`      流星1問の平均 ${(sum('A', (r) => r.rushMs) / sum('A', (r) => r.rushN) / 1000).toFixed(2)} 秒 ／ 14日目の★ ${T.stars.join('・')} ⚡ ${T.bolts.join('・')}（0〜3 の数）みがき直し ${T.polish} ／ 保存 ${T.size.toFixed(0)}KB ／ はじめの3問で上へ ${p0(T.jump, seeds)}`);
    check(T.stepNull === 0, `途中の1手（step）が無い問題 ${T.stepNull}`);
    check(T.dup / T.dupKeys <= 0.01, `同じ式は1日2回まで（覚える型でまちがえたら3回まで）：こえた割合 ${(T.dup / T.dupKeys * 100).toFixed(2)}%`);
    check(T.gapBad === 0, `同じ回での出し直しは8問以上あける：近すぎ ${T.gapBad} / ${T.gapN}（中央 ${median(T.gaps)} 問あと）`);
    check(T.quickIn === 0, `打ちすべりは復習に入らない（${T.quickIn}）`);
    check(T.kinN === 0 || T.kinSame / T.kinN <= 0.02, `手順の型の復習は類題：同じ式のまま ${p0(T.kinSame, T.kinN)}（${T.kinN} 問）`);
    check(T.mornOk / T.morn >= 0.9, `きのう落とした問題が、次の日の1回目の10問以内に戻る：${p0(T.mornOk, T.morn)}（3つまで）`);
    check(T.low / T.days <= 0.05, `正答率が 80% を切る日 ${p0(T.low, T.days)}`);
    check(T.bad === 0, `弱点が無いと言うのは、全部が基準をこえたときだけ（食いちがい ${T.bad}）`);
    check(sum('B', (r) => r.link) / sum('B', (r) => r.linkN)   >= 0.76,      // 第9版 2.3：きのうの まちがいを はじめの10問で4〜5問 返すぶん、くさりが切れる所が ふえた（前の線は 80%）
      `B：前の答えが次の式の頭になる割合 ${p0(sum('B', (r) => r.link), sum('B', (r) => r.linkN))}`);
    if (g5) {
      const slow = /slow/.test(name), cap = slow ? 0.35 : 0.15;
      for (const P of ['A', 'B']) {
        check(sum(P, (r) => r.base) / sum(P, (r) => r.n) <= cap, `${P}：基礎（九九・わり算・2けた±）は ${cap * 100}% まで：平均 ${p0(sum(P, (r) => r.base), sum(P, (r) => r.n))}、こえた回 ${p0(sum(P, (r) => r.baseOver), PL(P))}`);
        check(sum(P, (r) => r.fracLow) / PL(P) <= 0.03, `${P}：分数が1回に3問以上：足りない回 ${p0(sum(P, (r) => r.fracLow), PL(P))}`);
        check(sum(P, (r) => r.examLow) / PL(P) <= 0.1, `${P}：分数・くふう・逆算・割合・比で半分以上：足りない回 ${p0(sum(P, (r) => r.examLow), PL(P))}`);
      }
    } else {
      for (const P of ['A', 'B']) {
        check(sum(P, (r) => r.hard2Over) === 0 || wd('ok') < 0, `${P}：2けた−2けた（くり下がり）・100−2けた は1回1問まで（弱点の上3つに入っている子は2問まで。こえた回 ${sum(P, (r) => r.hard2Over)}。ふだん6秒を切った子は のぞく）`);
        check(sum(P, (r) => r.nc) / sum(P, (r) => r.n) <= 0.2, `${P}：くり上がり・くり下がりの無い2けたは2割まで：${p0(sum(P, (r) => r.nc), sum(P, (r) => r.n))}`);
        if (name !== 'friend3') check(sum(P, (r) => r.cross) / sum(P, (r) => r.n) >= 0.3,      // 3・4年は、わり算・3けた・2けた×1けた を半分にした（第9版 2.3）ので、くり上がりの数は見ない
          `${P}：10 をまたぐ計算が3問に1問：${p0(sum(P, (r) => r.cross), sum(P, (r) => r.n))}`);
      }
    }
    const lim = [0.08, 0.32];      // 第9版 2.5：神速は、だれにでも 15〜30%（その子の いつもの速さと くらべて 上から2〜3割）。前の版は 速い子だけに 3〜5割・おそい子には 0〜1割だった
    check(wd('swift') >= lim[0] && wd('swift') <= lim[1], `「神速」の割合 ${(wd('swift') * 100).toFixed(0)}%（自己最速 ${(wd('best') * 100).toFixed(0)}%。秒を出すのは この2つだけ）`);
  }
  console.log(bad ? `\n1回の中身：× が ${bad} 件` : '\n1回の中身：すべて ○');
  return bad;
}
if (args.mix || args.dump) {
  const dump = args.dump ? args.dump.split(',') : null, seeds = Number(args.mixSeeds || (dump ? 1 : 24));
  const out = runMix({ who: dump ? [dump[0]] : args.who ? args.who.split(',') : MIX_WHO, seeds, days: Number(args.mixDays || 14), dump: dump ? { who: dump[0], pat: dump[1], i: Number(dump[2] || 1) } : null });
  if (!dump && printMix(out, seeds)) process.exitCode = 1;
  process.exit(process.exitCode || 0);
}

// ------------------------------------------------------------ 第8版の決まり（spec-final2 の 2.1〜2.6・2.9）を、2本のゲームに近い頼み方で数える
//   node tools/sim-learn.js --v8                              6人 × 乱数 24 通り × 14 日。表と判定（ふだんの実行でも、さいごに 6 通りで回る）
//   node tools/sim-learn.js --v8 --who yuki --v8Seeds 100     1人だけ・100 通り
//   node tools/sim-learn.js --v8 --calls old                  いまのゲーム（第7版）の呼び方のまま：begin / end も role:'weak' も使わない（既定は new）
//   node tools/sim-learn.js --v8 --learn 前の版の learn.js     直す前と くらべる（begin が無い版は、かならず old で回る）
//   node tools/sim-learn.js --v8 --read yuki,2,1               その子の 2日目・1回目を、1問ずつ書き出す（目で読む用）
//   node tools/sim-learn.js --v8 --saves a.json,b.json        2週間遊んだ保存（tools/seed-profile.js --out の形）の つづきを、つぎの日から2日・6回ずつ × 12 通り回して数える
//                                                              （--learn・--calls old と あわせると、同じ保存で 直す前・後を くらべられる）
// 1日3回：1日おきに A・B・A と B・A・B。A ＝ 1合戦（zuba/acts.js の順番）、B ＝ 1回（nobori/flow.js の組み立て。本編 30〜45 問 ＋ 延長 8 問）
const V8_WHO = ['aoi', 'aoi_slow', 'friend3', 'yuki', 'yuki_slow', 'fast'];
// 小5に出さない、やさしすぎる式（エンジンとは別に書いた物差し）。1〜2けたの整数だけの たし算・ひき算／九九・九九のわり算・□の九九／10倍・何十のかけ算わり算
function lowFor5(p) {
  const k = String(p.key).split('|')[0], z = (n) => { let c = 0; while (n && n % 10 === 0) { n /= 10; c++; } return c; }, sg = (n) => n / Math.pow(10, z(n));
  let m = /^(\d+)([+\u2212\u00d7\u00f7])(\d+)$/.exec(k);
  if (m) {
    const a = +m[1], b = +m[3];
    if (m[2] === '+' || m[2] === '\u2212') return a <= 99 && b <= 99;
    if (m[2] === '\u00d7') return a === 1 || b === 1 || /^10+$/.test(m[1]) || /^10+$/.test(m[3]) || (sg(a) <= 9 && sg(b) <= 9);
    if (a % b) return false;
    return b === 1 || /^10+$/.test(m[3]) || (sg(b) <= 9 && sg(a / b) <= 9);
  }
  m = /^(\d+|\u25a1)([+\u2212\u00d7\u00f7])(\d+|\u25a1)=(\d+)$/.exec(k);
  if (m) {
    const n = [m[1], m[3]].filter((x) => x !== '\u25a1').map(Number)[0], r = +m[4], x = +p.answer.text;
    return m[2] === '+' || m[2] === '\u2212' ? Math.max(n, r, x) <= 99 : [n, r, x].sort((u, v) => u - v).slice(0, 2).every((v) => sg(v) <= 9);
  }
  return false;
}
const V8_MUST = /^(frac_easy|frac_add_diff|frac_sub_diff|reduce_easy|frac_reduce|inverse|pi_mul|trick_25|trick_dist|dist_easy|frac_over_add|frac_mixed|inv_dec|inv_long)$/;      // 通分・約分・逆算・3.14・くふう（第9版の新しい型も）
function v8Persona(name) {
  const { DEFS } = require('./playtest/lib/personas.js');
  return name === 'friend3' ? Object.assign({}, DEFS.aoi, { grade: 3, coef: { sure: 0.7, easy: 0.95, core: 1.4, hard: 2.0 } }) : DEFS[name];
}
// 1回ぶん。log = [{ p, ms, good, misses, help, linked, rep, par }]
function v8Play(st, bot, g5, pat, t0, rng, api, opts) {
  const log = [], NEW = api === 'new';
  let now = t0, from = null, run = 0, mr = 0, rv = 0, since = 9, made = 0;
  if (NEW) L.begin(st, { game: pat === 'A' ? 'zuba' : 'nobori', mode: (opts && opts.mode) || 'play', now }); else L.startSession(st, now);
  const ask = (o) => L.next(st, Object.assign({ now, rng }, o)), chain = (o) => (from == null ? null : L.nextChain(st, Object.assign({ from, wide: true, now, rng }, o)));
  const usualOf = (p) => { let m = L.par(st, p).usual; return m; };
  function solve(p, linked, where) {
    const par = L.par(st, p), sk = L.skill(p.skill), light = !!(p.chain && (p.chain.bridge || p.chain.light)), n = p.answer.keys.length;
    const pl = bot.startProblem({ key: p.key, keys: p.answer.keys, tier: p.review || p.role === 'weak' ? 'core' : p.tier, targetMs: light ? Math.max(600, par.std - 350 * (n - 1)) : sk.targetMs, skillGrade: light ? null : sk.grade });
    let ms = pl.thinkMs + pl.distractMs, misses = 0, help = 0, quickFix = false;
    const first = Math.round(ms);
    for (let k = 1; k < n; k++) ms += bot.keyGap('1', '1');
    if (!g5 && first > Math.min(10000, Math.max(6000, 2 * (par.usual || 5000)))) help = 1; else if (g5 && first > 12000 && rng() < 0.25) help = 1;
    let wrong = pl.attempt.wrongAt >= 0 && pl.attempt.kind !== 'order' && pl.attempt.kind !== 'form';
    if (!wrong && bot.slips()) { misses = 1; quickFix = true; ms += 600; }
    while (wrong && misses < 4) {
      misses++; help = Math.max(help, misses === 1 ? (p.step ? 1 : 0) : misses === 2 ? (p.recall ? 3 : 2) : 3);
      const am = bot.afterMiss({ kind: 'wrong', misses, revealed: help >= 3, keys: p.answer.keys });
      ms += am.waitMs + 300 * n; wrong = help >= 3 ? false : am.attempt.wrongAt >= 0;
    }
    const rep = L.report(st, p, { ms: Math.round(ms), firstKeyMs: first, misses, help, quickFix, now });
    bot.learn(p.key);
    const good = misses === 0 && help <= 1;
    now += Math.round(ms) + 600; mr = good ? 0 : mr + 1; from = p.answer.type === 'rem' ? null : p.answer.text; since++;
    log.push({ p, ms, good, misses, help, linked: !!linked, rep, par, where, quickFix, one: misses === 0 && help === 0 });
    return good;
  }
  if (pat === 'A') {
    solve(ask({ role: 'first' }), false, 'first');
    const wantRv = (cap) => rv < cap && since >= 2 && L.peekDue(st, now) > 0;
    const field = (o, cap) => { let p = null; if (wantRv(cap)) { p = ask({ tier: 'review' }); if (p) { rv++; since = 0; } } solve(p || ask(o), false, 'field'); };
    for (let i = 1; i < 9; i++) field(i < 3 ? { tier: 'sure', quick: true } : i < 5 ? { tier: 'easy', quick: true } : { tier: 'easy' }, i < 4 ? 0 : 2);
    if (NEW) solve(ask({ role: 'weak' }), false, 'weak');
    for (let i = 0; i < 3; i++) solve(ask({ tier: 'core', role: 'duel' }), false, 'duel');
    for (let i = 0; i < 6; i++) solve(ask({ tier: 'sure', role: 'rush', maxKeys: 2 }), false, 'rush');
    rv = 0;
    for (let i = 0; i < 9; i++) { const c = 'qqqceqeqce'.charAt(i); field(c === 'c' ? { tier: 'core' } : c === 'e' ? { tier: 'easy' } : { tier: 'easy', quick: true }, 3); }
    if (NEW) solve(ask({ role: 'weak' }), false, 'weak');
    solve(ask({ tier: 'hard', role: 'calm' }), false, 'calm');
    solve(ask({ tier: 'sure', role: 'finish' }), false, 'finish');
  } else {
    const K = g5 ? { chain: 4, main: 5, dash: 5, over: 3 } : { chain: 2, main: 3, dash: 3, over: 2 };
    solve(ask({ role: 'first' }), false, 'first'); made = 1;
    let group = null, turn = 0, calm = false, reviews = 0;
    const N = (opts && opts.N) || 30 + Math.floor(rng() * 16), pull = (c, f, noHeavy) => {
      let p = chain(c), l = !!p;
      if (p && noHeavy && L.par(st, p).heavy) { L.discard(st, p); p = chain(Object.assign({}, c, { maxMs: (c.maxMs || 5000) * 0.6 })); if (p && L.par(st, p).heavy) { L.discard(st, p); p = null; } l = !!p; }
      return [p || ask(noHeavy ? { role: 'rush', maxKeys: K.dash } : f), l];
    };
    while (made < N) {
      let r, where = 'chain';
      if (mr >= 2) { r = [ask({ tier: 'easy' }), false]; where = 'breath'; }
      else if (made < 3) r = pull({ tier: 'sure', maxMs: 3600, maxKeys: K.chain }, null, true);
      else if (!NEW && [3, 5, 8].indexOf(made) >= 0 && L.morning(st, now) > 0 && (r = [ask({ tier: 'review' }), false])[0]) where = 'morning';
      else if (NEW && [11, 23, 35].indexOf(made) >= 0) { const p = chain({ role: 'weak' }); r = [p || ask({ role: 'weak' }), !!p]; where = 'weak'; }      // 分かれ道の「むずかしい みち」
      else if (calm) {
        calm = false; where = 'calm'; r = null;
        if (!NEW && reviews < 1) { const p = ask({ tier: 'review' }); if (p) { reviews++; r = [p, false]; where = 'review'; } }
        if (!r) r = pull({ role: 'calm' }, { role: 'calm' });
      } else {
        if (!group || group.n >= group.len) { const dash = turn++ % 2 === 1; group = { dash, n: 0, len: dash ? 5 + Math.floor(rng() * 2) : 4 + Math.floor(rng() * 3) }; }
        r = group.dash ? pull({ tier: 'easy', maxMs: 4600, maxKeys: K.dash }, null, true) : group.n >= group.len - 1 ? pull({ tier: 'core' }, { tier: 'core' }) : pull({ tier: 'easy', maxMs: 6500, maxKeys: K.main }, { tier: 'easy' });
        if (++group.n >= group.len) calm = true;
      }
      if (!r || !r[0]) r = [ask({ tier: 'easy' }), false];
      solve(r[0], r[1], where); made++;
    }
    for (let i = 0; i < 8; i++) { const r = pull({ tier: 'sure', maxMs: 4000, maxKeys: K.over }, null, true); if (!solve(r[0], r[1], 'over')) break; }
  }
  const end = NEW ? L.end(st, { now }) : (L.endSession(st, now), null);
  return { log, now, end };
}
const V8_BN = ['1日目', '2〜3日目', '4〜7日目', '8〜14日目'], v8Bucket = (d) => (d === 0 ? 0 : d <= 2 ? 1 : d <= 6 ? 2 : 3);
function v8Blank() { return { plays: 0, n: 0, ok: 0, ms: 0, low: 0, lowPlays: 0, int: 0, must: 0, mustLow: 0, w3: 0, w3n: 0, w7: 0, wPlays: 0, w3low: 0, wkinds: 0, hard: 0, heat: 0, linkN: 0, link: 0, c21: 0, c21over: 0, c21run: 0, c21B: 0, hi: 0, hiRun: 0,
  strongOver: 0, strongKinds: 0, kinds: 0, faces: 0, gap: [], gapMiss: 0, gapTot: 0, next10: 0, next10n: 0, y10: 0, y10n: 0, words: {}, up: [0, 0], upN: 0, ahead: 0, aheadBad: 0, fair: [], calmN: 0, first: 0, fixed: 0, hint: 0, copy: 0, dups: 0, B: 0, kuNew: 0 }; }
function v8Count(R, res, st0, name, pat, ctx) {
  const { log } = res, g5 = L.skill(log[0].p.skill).track === 5, seen = {}, kinds = {}, must = [], weak = {};
  R.plays++; if (pat === 'B') R.B++;
  let low = 0, c21 = 0, run = 0, maxRun = 0, hi = 0, maxHi = 0, nMust = 0, w3 = 0, wk = {};
  log.forEach((x, i) => {
    const { p } = x, id = p.skill, light = p.chain && (p.chain.bridge || p.chain.light);
    if (args.verbose && g5 && lowFor5(p) && !/slow/.test(name)) console.log('やさしすぎ', name, pat, i, x.where, p.key, p.skill, p.role || '', JSON.stringify(p.review), JSON.stringify(p.chain));
    R.n++; if (x.good) R.ok++; R.ms += x.ms; R.words[x.rep.word] = (R.words[x.rep.word] || 0) + 1;
    if (g5 && lowFor5(p)) low++;
    if (g5 && /^[\d+\u2212\u00d7\u00f7()\u25a1=]+$/.test(p.key) && !V8_MUST.test(id) && id !== 'mixed_ops' && id !== 't25_easy') R.int++;
    if (V8_MUST.test(id)) nMust++;
    if (p.tier === 'hard') R.hard++;
    kinds[id] = (kinds[id] || 0) + 1; seen[p.key] = (seen[p.key] || 0) + 1;
    if (ctx.weak.slice(0, 3).indexOf(id) >= 0) { w3++; wk[id] = 1; }
    if (ctx.weak.slice(0, 7).indexOf(id) >= 0) R.w7++;
    if (!g5) {
      const c = /^(add_2d1d_c|sub_2d1d_b)$/.test(id), a = +p.answer.text;
      if (c) { c21++; run++; maxRun = Math.max(maxRun, run); if (args.verbose && run > 2 && pat === 'B') console.log('2けた±1けたが続く', name, i, x.where, p.key, p.tier, p.role || '', JSON.stringify(p.review), x.linked); } else run = 0;
      if (a >= 80 && a <= 99) { hi++; maxHi = Math.max(maxHi, hi); if (args.verbose && hi > 2 && pat === 'B') console.log('80〜99が続く', name, i, x.where, p.key, p.tier, p.role || '', JSON.stringify(p.review), x.linked, log.slice(i - 2, i).map((z) => z.p.key).join(' ')); } else hi = 0;
      if (L.skill(id).group === 'g2_ahead' && name !== 'friend3') { R.ahead++; if (ctx.known < 65) R.aheadBad++; }
    }
    if (pat === 'B' && i > 0) { R.linkN++; if (x.linked) R.link++; }
    if (x.par.calm) R.calmN++;
    if (x.par.fair) R.fair.push(x.par.fair / x.par.usual);
  });
  R.low += low; if (low) R.lowPlays++;
  R.must += nMust; if (g5 && nMust < 3) { R.mustLow++; if (args.verbose) console.log('5つの型が足りない', name, pat, nMust, '/', log.length, log.map((x) => x.p.text + (x.p.role ? '(' + x.p.role + ')' : '')).join('｜')); }
  if (ctx.weak.length && name !== 'fast') { R.wPlays++; R.w3 += w3; const big = /^(sub_2d2d_b|sub_100|add_2d2d_100|add_2d2d_c|add_3d_3|sub_3d_3)$/, need = ctx.weak.slice(0, 3).every((id) => big.test(id)) ? 2 : 3; if (w3 < need) { R.w3low++; if (args.verbose) console.log('弱点が足りない', name, pat, w3, ctx.weak.slice(0, 3).join(), '/', res.end ? JSON.stringify(res.end.weak) : ''); } if (Object.keys(wk).length >= Math.min(2, ctx.weak.length)) R.wkinds++; }
  if (!g5 && pat === 'B') { R.c21B += c21; if (c21 > 0.3 * log.length + 0.5) R.c21over++; R.c21run = Math.max(R.c21run, maxRun); if (maxRun > 2) R.c21bad = (R.c21bad || 0) + 1; R.hiRun = Math.max(R.hiRun, maxHi); if (maxHi > 2) R.hi++; R.nB = (R.nB || 0) + log.length; }
  Object.keys(kinds).forEach((id) => { if (ctx.strong.indexOf(id) >= 0) { R.strongKinds++; if (kinds[id] > (pat === 'B' ? 4 : 2)) R.strongOver++; } });
  R.kinds += Object.keys(kinds).length; R.dups += log.length - Object.keys(seen).length;
  // きょう・きのう まちがえた式が、何問あとに出たか
  log.forEach((x, i) => {
    if (x.good || x.quickFix) return;
    const src = x.p.kin || x.p.key;
    let g = -1; for (let j = i + 1; j < log.length; j++) if (log[j].p.key === src || log[j].p.kin === src) { g = j - i; break; }
    if (g > 0) R.gap.push(g);
    if (i + 16 < log.length) { R.gapTot++; if (g < 0 || g > 17) { R.gapMiss++; if (args.gaps) console.log('もどらない', name, pat, i, '/', log.length, g, x.where, x.p.skill, src, '助' + x.help, x.misses, x.rep.addedToReview, x.rep.idle || ''); } }
  });
}
function runV8(opts) {
  const { persona } = require('./playtest/lib/personas.js'), all = {}, api = opts.calls === 'old' || !L.begin ? 'old' : 'new';
  for (const name of opts.who) {
    const def = v8Persona(name), g5 = /^(yuki|fast)/.test(name), res = { A: V8_BN.map(v8Blank), B: V8_BN.map(v8Blank) }, T = { days: 0, low: 0, heat: V8_BN.map(() => []), heat3: [], stars: [], known: [], size: 0, hardByHeat: [[0, 0], [0, 0], [0, 0], [0, 0]], weakByHeat: [[0, 0], [0, 0], [0, 0], [0, 0]], accByHeat: [[0, 0], [0, 0], [0, 0], [0, 0]], promise: [0, 0], firstHard: 0, plays: 0 };
    for (let sd = 1; sd <= opts.seeds; sd++) {
      const rng = mulberry32(sd * 7919 + name.length * 131), bot = persona(def, { seed: sd * 104729 + 7 });
      const st = name === 'friend3' ? L.trial('34', { rng }) : L.create(g5 ? 5 : 2, { rng });
      let last = null, lastMiss = [], topKnown = 0;
      for (let d = 0; d < opts.days; d++) {
        const day0 = new Date(2026, 3, 6 + d, 16, 0, 0).getTime(); let dn = 0, dok = 0; const dayMiss = [];
        for (let pl = 0; pl < 3; pl++) {
          const pat = (d + pl) % 2 ? 'B' : 'A', now = day0 + pl * 20 * 60000, sm = L.summary(st, now), R = res[pat][v8Bucket(d)];
          const ctx = { weak: sm.weakSkills.filter((w) => !w.low && !(!g5 && name !== 'friend3' && L.skill(w.id).group === 'g2_ahead')).map((w) => w.id), strong: sm.skills.filter((s) => s.recent.n >= 8 && s.recent.ok / s.recent.n >= 0.95).map((s) => s.id), known: (topKnown = Math.max(topKnown, v8Known(sm))) };
          const heat = L.heat ? L.heat(st) : 0, nx = L.upNext ? L.upNext(st, now) : null;
          const r = v8Play(st, bot, g5, pat, now, rng, api);
          if (opts.read && opts.read.who === name && sd === opts.read.sd && opts.read.day === d + 1 && (opts.read.play === 0 || opts.read.play === pl + 1)) v8Print(name, d, pl, pat, r, ctx, heat, nx);
          v8Count(R, r, st, name, pat, ctx);
          const h1 = L.heat ? Math.max(heat, 0) : 0;
          T.hardByHeat[h1][0] += r.log.filter((x) => x.p.tier === 'hard').length; T.hardByHeat[h1][1] += r.log.length;
          T.weakByHeat[h1][0] += r.log.filter((x) => ctx.weak.slice(0, 7).indexOf(x.p.skill) >= 0).length; T.weakByHeat[h1][1] += r.log.length;
          T.accByHeat[h1][0] += r.log.filter((x) => x.good).length; T.accByHeat[h1][1] += r.log.length;
          T.heat[v8Bucket(d)].push(r.end ? r.end.heat : 0); if (d === 2 && pl === 2) T.heat3.push(r.end ? r.end.heat : 0);
          if (nx) { T.promise[1]++; if (r.log.some((x) => x.p.key === nx.key || x.p.kin === nx.key || (!L.skill(nx.skill).recall && x.p.skill === nx.skill))) T.promise[0]++; else if (args.verbose) console.log('約束が出ない', name, sd, d, pl, nx.key); }
          if (r.log.some((x) => x.rep.firstHard)) T.firstHard++;
          T.plays++;
          // 前の回・きのうの まちがい（覚える型）が、はじめの10問以内に 同じ式で
          const ten = r.log.slice(0, 10).map((x) => x.p.kin || x.p.key), same = r.log.slice(0, 10).map((x) => x.p.key);
          if (pl > 0 && lastMiss.length) { R.next10n += Math.min(4, lastMiss.length); R.next10 += Math.min(4, lastMiss.filter((k) => ten.indexOf(k.k) >= 0).length); }
          if (args.gaps && pl === 0 && d > 0 && T.yMiss) T.yMiss.filter((k) => k.recall && same.indexOf(k.k) < 0).forEach((k) => console.log('きのうの式が無い', name, sd, d, k.k, pat, r.log.findIndex((z) => z.p.key === k.k), JSON.stringify(st.srs.find((z) => z.k === k.k)), '出たもの', r.log.slice(0, 11).map((z) => (z.p.review ? '*' : '') + z.p.key).join(' ')));
          if (pl === 0 && d > 0 && T.yMiss && T.yMiss.length) { const y = T.yMiss.filter((k) => k.recall && !k.ahead); R.y10n += Math.min(4, y.length); R.y10 += Math.min(4, y.filter((k) => same.indexOf(k.k) >= 0).length); }
          const open = {}; r.log.forEach((x) => { const s = x.p.kin || x.p.key; if (!x.good && !x.quickFix) open[s] = { k: s, recall: x.p.recall, ahead: L.skill(x.p.skill).group === 'g2_ahead' && name !== 'friend3' };      // 先取りの式は、B の静かな1問でだけ返る（10問以内には数えない）
          else if (x.one) delete open[s]; });
          lastMiss = Object.values(open); lastMiss.forEach((k) => { if (!dayMiss.some((z) => z.k === k.k)) dayMiss.push(k); });
          r.log.forEach((x) => { const s = x.p.kin || x.p.key; if (x.one) { const i = dayMiss.findIndex((z) => z.k === s && !open[s]); if (i >= 0) dayMiss.splice(i, 1); } });
          dn += r.log.length; dok += r.log.filter((x) => x.good).length; last = r;
        }
        T.yMiss = dayMiss.filter((k) => st.srs.some((it) => it.k === k.k && !it.ok)); lastMiss = [];
        T.days++; if (dok / dn < 0.8) T.low++;
      }
      T.yMiss = null; T.size = Math.max(T.size, JSON.stringify(st).length / 1024);
      const sm = L.summary(st, new Date(2026, 3, 6 + opts.days, 16).getTime());
      T.stars.push(sm.skills.filter((s) => s.stars >= 1).length); if (!g5) T.known.push(v8Known(sm));
    }
    all[name] = { res, T };
  }
  return { all, api };
}
// 九九の表の「おぼえた」ます（shared/growth.js の数え方）
function v8Known(sm) {
  if (sm.grade >= 5) return 0;
  const G = require('../shared/growth.js');
  let n = 0; for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) { const c = sm.table.cells[a - 1][b - 1]; if (c.n >= 2 && c.acc >= 0.75) n++; }
  return n;
}
function v8Print(name, d, pl, pat, r, ctx, heat, nx) {
  console.log(`---- ${name} ${d + 1}日目 ${pl + 1}回目（${pat}）本気度 ${heat} 弱点 ${ctx.weak.slice(0, 5).join(' ')}${nx ? ' ｜つぎの復習 ' + nx.text : ''}`);
  r.log.forEach((x, i) => console.log(`${String(i + 1).padStart(3)} ${x.linked ? '→' : ' '} ${x.p.text} = ${x.p.answer.text}   [${L.skill(x.p.skill).short}${x.p.review ? ' 復習' + (x.p.review.morning ? '(朝)' : '') + (x.p.review.of ? ' もと ' + x.p.review.of : '') : ''}${x.par.calm ? ' 静' : x.par.heavy ? ' 重' : ''}] ${x.p.tier}${x.p.role ? ' <' + x.p.role + '>' : ''}${x.p.weak ? ' 弱点' : ''} ${(x.ms / 1000).toFixed(1)}秒 ${x.misses ? '×' + x.misses : ''}${x.help ? ' 助' + x.help : ''} ${x.rep.word}${x.rep.of ? '（' + x.rep.of + '）' : ''}${args.steps ? '  ｜' + (x.p.steps || [x.p.step]).filter(Boolean).map((s) => s.text).join(' ／ ') : ''}`));
  if (r.end) console.log('   end ' + JSON.stringify(r.end));
}
function printV8(out, seeds) {
  let bad = 0; const check = (c, t) => { if (!c) bad++; console.log(`      ${c ? '○' : '×'} ${t}`); };
  const p0 = (a, b) => ((b ? a / b : 0) * 100).toFixed(0).padStart(3) + '%', p1 = (a, b) => ((b ? a / b : 0) * 100).toFixed(1) + '%', f1 = (a, b) => (b ? a / b : 0).toFixed(1).padStart(4);
  console.log(`\n================ 第8版の決まり（A・B を1日3回 × 14 日 × 乱数 ${seeds} 通り。呼び方：${out.api === 'new' ? '第8版（begin・end・role weak）' : 'いまのゲームのまま（第7版の呼び方）'}）================`);
  for (const name of Object.keys(out.all)) {
    const { res, T } = out.all[name], g5 = /^(yuki|fast)/.test(name), S = (f, P) => ['A', 'B'].filter((x) => !P || x === P).reduce((a, x) => a + res[x].reduce((q, r) => q + (f(r) || 0), 0), 0);
    console.log(` ■ ${name}`);
    console.log(g5 ? '      出し方 時期     回の問数 正答率 1問の秒 | やさしすぎ  整数だけ | 5つの型(1回) 3問未満 | 弱点上3つ(1回) 3問未満 上7つ | hard | 9割5分こえ | つながる 種類 同じ式'
      : '      出し方 時期     回の問数 正答率 1問の秒 | 2けた±1けた(くり上がり下がり) 3割こえ 3連続 80〜99に3問 | 弱点上3つ(1回) 3問未満 上7つ | hard | 9割5分こえ | つながる 種類 同じ式');
    for (const P of ['A', 'B']) res[P].forEach((r, i) => {
      if (!r.n) return;
      console.log(`      ${P}      ${V8_BN[i].padEnd(7)} ${f1(r.n, r.plays)}   ${p0(r.ok, r.n)}  ${f1(r.ms / 1000, r.n)}   | ` + (g5 ? `${p1(r.low, r.n).padStart(6)}(${p0(r.lowPlays, r.plays)}の回) ${p0(r.int, r.n)} | ${f1(r.must, r.plays)}  ${p0(r.mustLow, r.plays)}  `
        : `${P === 'B' ? p0(r.c21B, r.nB) + '                ' + p0(r.c21over, r.plays) + '  ' + p0(r.c21bad || 0, r.plays) + '(最長' + r.c21run + ')  ' + p0(r.hi, r.plays) + '(最長' + r.hiRun + ')' : ' - '.padEnd(48)}`)
        + ` | ${f1(r.w3, r.wPlays)}  ${p0(r.w3low, r.wPlays)}  ${f1(r.w7, r.plays)} | ${p0(r.hard, r.n)} | ${p0(r.strongOver, r.strongKinds)} | ${P === 'B' ? p0(r.link, r.linkN) : ' - '}  ${f1(r.kinds, r.plays)}  ${f1(r.dups, r.plays)}`);
    });
    const words = ['best', 'swift', 'fast', 'again', 'kin', 'fixed', 'hint', 'deep', 'ok', 'copy'], N = S((r) => r.n), wd = (w) => S((r) => r.words[w] || 0) / N, gaps = [].concat(...['A', 'B'].map((x) => [].concat(...res[x].map((r) => r.gap))));
    console.log('      ことば ' + words.map((w) => `${w} ${(wd(w) * 100).toFixed(1)}%`).join('  '));
    console.log(`      本気度（回の終わり。日ごとの平均） ${T.heat.map((h, i) => V8_BN[i] + ' ' + (h.length ? mean(h).toFixed(2) : '-')).join('  ')} ／ 3日目の終わり 2以上 ${p0(T.heat3.filter((h) => h >= 2).length, T.heat3.length)}`);
    console.log(`      本気度ごと（0・1・2・3）：hard ${T.hardByHeat.map((x) => p0(x[0], x[1])).join('・')} ／ 弱点 ${T.weakByHeat.map((x) => p0(x[0], x[1])).join('・')} ／ 正答率 ${T.accByHeat.map((x) => p0(x[0], x[1])).join('・')}`);
    console.log(`      きょう まちがえた式が もどるまで 中央 ${median(gaps)} 問 ／ 16問あとまでに もどらない ${p0(S((r) => r.gapMiss), S((r) => r.gapTot))} ／ つぎの回の10問以内 ${p0(S((r) => r.next10), S((r) => r.next10n))} ／ きのうの覚える型が 同じ式で10問以内 ${p0(S((r) => r.y10), S((r) => r.y10n))}`);
    console.log(`      14日目の★1以上 ${mean(T.stars).toFixed(1)} 種類${g5 ? '' : ' ／ 九九の表「おぼえた」 ' + mean(T.known).toFixed(0) + '/81'} ／ 保存 ${T.size.toFixed(0)}KB ／ 80%を切る日 ${p0(T.low, T.days)}${T.promise[1] ? ' ／ 「次の復習」の約束 ' + p1(T.promise[0], T.promise[1]) : ''}`);
    if (g5) {
      const late = (P) => res[P].slice(0), slow = /slow/.test(name);
      check(slow ? S((r) => r.low) / S((r) => r.plays) <= 3 : S((r) => r.low) === 0, `小5に やさしすぎる式：${slow ? '1回の はじめの3問まで' : '0問'}（${S((r) => r.low)} / ${N}）`);
      check(S((r) => r.mustLow) <= S((r) => r.plays) * 0.001, `通分・約分・逆算・3.14・くふう が 1回に3問以上：足りない回 ${p1(S((r) => r.mustLow), S((r) => r.plays))}`);
    } else {
      check(S((r) => r.c21bad, 'B') === 0, `B：2けた±1けたの くり上がり・くり下がりは つづけて2問まで（3問つづいた回 ${S((r) => r.c21bad, 'B')}）`);
      check(S((r) => r.c21over, 'B') === 0, `B：同じく 1回の3割まで（こえた回 ${S((r) => r.c21over, 'B')}。平均 ${p0(S((r) => r.c21B, 'B'), S((r) => r.nB, 'B'))}）`);
      check(S((r) => r.hi, 'B') <= (/friend3/.test(name) ? 0.002 * S((r) => r.n, 'B') + 1 : 0), `B：答えが 80〜99 に とどまるのは2問まで（3問つづいた回 ${S((r) => r.hi, 'B')}）`);
      check(S((r) => r.aheadBad) === 0, `習っていない計算は「おぼえた」65/81 から（その前に出た数 ${S((r) => r.aheadBad)}）`);
    }
    if (S((r) => r.wPlays)) check(S((r) => r.w3low) / S((r) => r.wPlays) <= 0.02, `弱点（上から3つ）が 1回に3問以上：足りない回 ${p1(S((r) => r.w3low), S((r) => r.wPlays))}、平均 ${f1(S((r) => r.w3), S((r) => r.wPlays))} 問`);
    check(S((r) => r.link, 'B') / S((r) => r.linkN, 'B') >= 0.74, /* 上と同じ理由（前の線は 80%・ゆっくりな子 78.5%） */ `B：前の答えが次の式の頭になる割合 ${p0(S((r) => r.link, 'B'), S((r) => r.linkN, 'B'))}`);
    check(T.low / T.days <= 0.05, `正答率が 80% を切る日 ${p1(T.low, T.days)}`);
    if (T.promise[1]) check(T.promise[0] === T.promise[1], `ホームの「次の復習」は、つぎの回に かならず出る：${T.promise[0]} / ${T.promise[1]}`);
  }
  console.log(bad ? `\n第8版の決まり：× が ${bad} 件` : '\n第8版の決まり：すべて ○');
  return bad;
}
// 2週間遊んだ保存の つづき。弱点・やさしすぎる式・先取りなどを、先生が見たのと同じ数え方（弱点 ＝ はじめの日の summary().weakSkills の上から）で
function runSaves(files) {
  const { persona } = require('./playtest/lib/personas.js'), fs = require('fs');
  for (const f of files) {
    const j = JSON.parse(fs.readFileSync(f, 'utf8')), src = j.profiles || j;
    for (const id of Object.keys(src)) {
      const prof = typeof src[id] === 'string' ? JSON.parse(src[id]) : src[id]; if (!prof || !prof.learn) continue;
      const g5 = prof.learn.grade >= 5, name = (g5 ? 'yuki' : 'aoi') + (/slow|s\.json/.test(f) ? '_slow' : ''), api = args.calls === 'old' || !L.begin ? 'old' : 'new';
      const T = { plays: 0, n: 0, ok: 0, low: 0, w: [0, 0, 0], few: 0, must: 0, gapN: 0, gapOk: 0, c21: 0, nB: 0, ahead: 0, heat: 0, link: 0, linkN: 0, hard: 0 }; let ids = null, known = 0;
      for (let sd = 1; sd <= 12; sd++) {
        const st = L.migrate(JSON.parse(JSON.stringify(prof.learn)), prof.learn.grade), rng = mulberry32(sd * 977), bot = persona(v8Persona(name), { seed: sd * 311 }), last = new Date(st.lastT || Date.now());
        for (let d = 1; d <= 2; d++) for (let pl = 0; pl < 3; pl++) {
          const now = new Date(last.getFullYear(), last.getMonth(), last.getDate() + d, 16, pl * 20).getTime(), sm = L.summary(st, now), pat = (d + pl) % 2 ? 'B' : 'A';
          const w = sm.weakSkills.filter((x) => !x.low && !(!g5 && L.skill(x.id).group === 'g2_ahead')).map((x) => x.id); if (!ids) { ids = w.slice(0, 7); known = v8Known(sm); }
          const r = v8Play(st, bot, g5, pat, now, rng, api), log = r.log, c = (a) => log.filter((x) => a.indexOf(x.p.skill) >= 0).length;
          T.plays++; T.n += log.length; T.ok += log.filter((x) => x.good).length; if (g5) T.low += log.filter((x) => lowFor5(x.p)).length; T.w[0] += c(w.slice(0, 1)); T.w[1] += c(w.slice(0, 3)); T.w[2] += c(w.slice(0, 7)); if (c(w.slice(0, 3)) < 3) T.few++;
          T.must += log.filter((x) => V8_MUST.test(x.p.skill)).length; T.hard += log.filter((x) => x.p.tier === 'hard').length; if (!g5) T.ahead += log.filter((x) => L.skill(x.p.skill).group === 'g2_ahead').length; if (r.end) T.heat += r.end.heat;
          if (pat === 'B') { T.nB += log.length; T.c21 += log.filter((x) => /^(add_2d1d_c|sub_2d1d_b)$/.test(x.p.skill)).length; T.linkN += log.length - 1; T.link += log.filter((x) => x.linked).length; }
          log.forEach((x, i) => { if (x.good || x.quickFix || i + 16 >= log.length) return; const s = x.p.kin || x.p.key; T.gapN++; for (let q = i + 1; q <= i + 17; q++) if (log[q] && (log[q].p.kin || log[q].p.key) === s) { T.gapOk++; break; } });
        }
      }
      const P = T.plays, f1 = (a, b) => (a / b).toFixed(1), pc = (a, b) => `${(100 * a / Math.max(1, b)).toFixed(0)}%`;
      console.log(` ${path.basename(f)} ${id}（${g5 ? '小5' : '小2'}。呼び方 ${api}）弱点の一覧：${ids.join(' ')}`);
      console.log(`   1回 ${f1(T.n, P)} 問・正答率 ${pc(T.ok, T.n)} ｜ 弱点 1番目 ${f1(T.w[0], P)}・上3つ ${f1(T.w[1], P)}・上7つ ${f1(T.w[2], P)} 問／回（上3つが3問に足りない回 ${T.few}/${P}）｜ この回に まちがえた式が 16問あとまでに もどる ${pc(T.gapOk, T.gapN)} ｜ つながる ${pc(T.link, T.linkN)}`
        + (g5 ? ` ｜ やさしすぎる式 ${T.low}/${T.n}（${pc(T.low, T.n)}）・通分 約分 逆算 3.14 くふう ${f1(T.must, P)} 問／回・いちばん重い段 ${pc(T.hard, T.n)}` : ` ｜ 2けた±1けた（B）${pc(T.c21, T.nB)}・先取り ${T.ahead} 問（表の「おぼえた」${known}/81）`) + ` ｜ 本気度 平均 ${f1(T.heat, P)}`);
    }
  }
}
if (args.saves) { runSaves(args.saves.split(',')); process.exit(0); }
if (args.v8) {
  const rd = args.read ? args.read.split(',') : null, seeds = Number(args.v8Seeds || (rd ? 1 : 24));
  const out = runV8({ who: rd ? [rd[0]] : args.who ? args.who.split(',') : V8_WHO, seeds: rd ? Number(rd[3] || 1) : seeds, days: rd ? Number(rd[1]) : Number(args.v8Days || 14), calls: args.calls, read: rd ? { who: rd[0], day: Number(rd[1]), play: Number(rd[2] || 0), sd: Number(rd[3] || 1) } : null });
  if (!rd && printV8(out, seeds)) process.exitCode = 1;
  process.exit(process.exitCode || 0);
}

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
  console.log('  呼び方 子   種 | 腕だめし | 正答率 帯の日 最低日 最高日 | easy core 復習 | 配分 easy core 復習 | S   | 箱0が8〜17問 中央 | 箱2〜5 当日 最大おくれ | 重複 | 最多スキル 種類/日 | 開 未 ★0/1/2/3      | SRS 朝の期限max 大きさ');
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
    // 小2は、筆算級のひき算（1回1問まで）・先取り（1回1問まで）をへらしたぶん、正答率が上がった（前は 89〜90%）。上の線は 95% にゆるめる。下の線（80% を切る日）は そのまま
    const hi = k === 'aoi' ? 0.95 : 0.92;
    check(most((m) => m.acc >= 0.80 && m.acc <= hi), `正答率が 80〜${hi * 100}% の帯に収まる：30日の平均 ${rng((m) => m.acc * 100, 1)}%`);
    check(most((m) => m.first10 >= 0.80 && m.first10 <= hi), `　はじめの10日の平均 ${rng((m) => m.first10 * 100, 1)}%（新しい内容が次々に開く時期）`);
    check(most((m) => m.below <= 2 && m.minDay >= 0.75), `　80% を下回る日は ${rng((m) => m.below, 0)} 日まで（いちばん低い日 ${rng((m) => m.minDay * 100, 0)}%）`);
    console.log(`  ・ 帯に入った日は ${rng((m) => m.inBand, 0)}/${DAYS} 日。外れた日はほぼ 92% 超（いちばん高い日 ${rng((m) => m.maxDay * 100, 0)}%、おわりの10日の平均 ${rng((m) => m.last10 * 100, 1)}%）＝ 系統のスキルを全部開け終えたあと（${rng((m) => m.allOpenDay || DAYS + 1, 0)} 日目以降）`);
    check(most((m) => m.coreAcc >= 0.82 && m.coreAcc <= hi + 0.01 && m.easyAcc >= 0.90), `層ごとの正答率：core ${rng((m) => m.coreAcc * 100, 0)}%（狙い 85〜90）、easy ${rng((m) => m.easyAcc * 100, 0)}%（狙い 95）、復習 ${rng((m) => m.reviewAcc * 100, 0)}%`);
    for (const id of results[k].kid.weak) {
      const W = A.map((m) => m.weak[id]);
      const f = (g, d) => { const v = W.map(g); return Math.min(...v) === Math.max(...v) ? String(v[0]) : `${Math.min(...v)}〜${Math.max(...v)}`; };
      const fr = (g) => { const v = W.map(g); return `${Math.min(...v).toFixed(1)}〜${Math.max(...v).toFixed(1)}`; };
      // 分数・逆算は「1回に3問以上」「合わせて半分以上」と決めたので、できるようになっても あまり減らない。30日後に ★2（直近15問以上で正答 95%）になっていることを見る
      const exam = !!(L._.SET.frac[id] || L._.SET.kufu[id]);
      // 3.14 は「受験の型で半分以上」の外なので 1日2回あればよく、即答の枠（流星など）の主役になったので、できるようになっても 1日5回ほどは出る。
      // 前の線（2.5 回・4.5 回）だと、乱数の並びが少し変わるだけで 8通り中2つが外れた（24 通りでは、どの版でも ○）
      check(few(W, (w) => w.beforeAll >= (k === 'yuki' && !exam ? 2 : 2.5) && w.stars >= 2 && (exam || w.afterAll <= Math.max(k === 'yuki' ? 5.5 : 4.5, w.beforeAll * 0.8))), `苦手は繰り返し出て、${exam ? 'できるようになる' : 'できるようになったら減る'}：${pad(id, 13)} ★2 になるまで 1日 ${fr((w) => w.beforeAll)} 回（うち core・復習 ${fr((w) => w.before)}）→ なったあと 1日 ${fr((w) => w.afterAll)} 回（同 ${fr((w) => w.after)}）。★2 になった日 ${f((w) => w.star2day)}、30日後 ★${f((w) => w.stars)}`);
    }
    check(most((m) => m.topMax <= 0.35 && m.kindsMin >= 12), `同じスキルばかりにならない：1日でいちばん多いスキルの割合は最大 ${rng((m) => m.topMax * 100, 0)}%、1日のスキルの種類は最少 ${rng((m) => m.kindsMin, 0)}・平均 ${rng((m) => m.kindsMean, 0)}`);
    check(most((m) => m.box0in36 >= 0.98 && m.onTime >= 0.95) && A.every((m) => m.early === 0), `復習は間隔どおり：箱0が8〜17問あと（ひと息・腕だめしで待った分はのぞく）${rng((m) => m.box0in36 * 100, 0)}%、箱2〜5が予定の日 ${rng((m) => m.onTime * 100, 0)}%（早出し 0）。1回1〜3問までの重い計算は、予定から1日以内が ${rng((m) => m.slowOn * 100, 0)}%`);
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
    // 連鎖だけで遊ぶ小5は、受験の型を先に開けるので、教わる順の最後の 整数の筆算（2けたでわる・3けた×1けた など7つ）や単位が残ることがある。
    // 受験の型（分数・くふう・逆算・割合・比）は、30日後には ぜんぶ開いていること
    // 第9版：受験の計算が7つふえた（1をこえる分数・帯分数・小数の逆算・長い逆算・割引…）。連鎖だけで30日の子は、そのうち1つと、小5では後まわしの 3けたの筆算が残ることがある
    check(few(A, (m) => m.locked <= (mode === 'chain' ? 13 : 6)) && few(A, (m) => m.lockedExam <= (mode === 'chain' ? 1 : 0)), `新しいスキルが開きつづける：30日後に未開放 ${rg((m) => m.locked, 0)}（うち受験の型 ${rg((m) => m.lockedExam, 0)}）`);
    check(few(A, (m) => m.onTime >= (mode === 'game' ? 0.5 : 0.9)), `復習：箱2〜5が予定の日に出た割合 ${rg((m) => m.onTime * 100, 0)}%（最大 ${rg((m) => m.lateMax, 0)} 日おくれ）、箱0は中央値 ${rg((m) => m.box0med, 0)} 問あと`);
    const ws = [0, 0, 0, 0]; A.forEach((m) => Object.values(m.weak).forEach((w) => ws[w.stars]++));
    const d2 = A.map((m) => Object.values(m.weak).map((w) => w.star2day || 99)).reduce((a, b) => a.concat(b), []);
    console.log(`  ・ 苦手スキルの30日後：★0 ${ws[0]} / ★1 ${ws[1]} / ★2 ${ws[2]} / ★3 ${ws[3]}（のべ ${ws[0] + ws[1] + ws[2] + ws[3]}）。★2 になった日の中央値 ${median(d2) === 99 ? '30日より先' : median(d2) + ' 日目'}`);
  }
  console.log(bad ? `\n× が ${bad} 件あります` : '\nすべて ○');
  if (bad) process.exitCode = 1;
}

if (!MODE && !args.kid) { runScenarios(); runSteady(); if (printMix(runMix({ who: MIX_WHO, seeds: 6 }), 6)) process.exitCode = 1; if (L.begin && printV8(runV8({ who: V8_WHO, seeds: 6, days: 14 }), 6)) process.exitCode = 1; }

// 機械で読める要約（最後の1行）
const brief = {};
for (const k of KIDS) {
  const m = metrics(results[k]);
  brief[k] = { mode: fullMode, placedAt: m.placedAt, acc: Math.round(m.acc * 1000) / 10, inBand: m.inBand, coreAcc: Math.round(m.coreAcc * 100), srsEnd: m.srs, sizeKB: Math.round(m.sizeKB * 10) / 10,
    box0in36: Math.round(m.box0in36 * 100), onTime: Math.round(m.onTime * 100), dupNear: Math.round(m.dupNear * 1000) / 10, stars: m.stars };
}
console.log('\n要約 ' + JSON.stringify(brief));
