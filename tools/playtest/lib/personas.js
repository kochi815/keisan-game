'use strict';
/*
 * ペルソナ＝子どもの「考える時間・打つ速さ・間違え方」のモデル。
 * ブラウザにも DOM にも依存しない純粋なロジック（selftest.js で何万問ぶんも回して統計を確かめられる）。
 *
 * 時間の定義（ここで決めたこと）：
 * - thinkMs は「問題が出てから最初のキーを押すまで」。1問の総時間は thinkMs ＋ (キー数−1)×キー間隔。
 *   targetMs × 係数 は thinkMs の中央値になる（対数正規ゆらぎは中央値を動かさない）。
 *   契約（ARCHITECTURE.md 4.5）でも targetMs は「考える時間だけ」の目安なので、定義がそろっている
 * - tier は sure / easy / core / hard。sure（いちばん確実な問題）の係数と誤答率は easy より少し良い値をここで決めた。
 *   それ以外（review など）は core として扱う
 * - 誤答率は「その問題の最初の答えが間違っている確率」。打ち間違い（となりのキー）は別枠で上乗せされる
 * - onesFirst：2けた以上の整数の答えを、一の位から打ち始めてしまう確率（筆算のくせ。小2に多い）。値はここで決めた。
 *   誤答率とは別枠（答えは合っている）。契約ではゲームがこれをミスに数えない（order）ので、その経路を通すために入れてある
 * - スキルの学年がその子の学年より上のとき、1学年ごとに少し遅く・間違えやすくする（gradeGap）。
 *   tier の付け方に頼らず「上の学年の問題が出すぎていないか」をボットの成績に反映させるため
 * - fracForm：分数の答えの「打ち方」をまちがえる確率（答えは合っている。誤答率とは別枠）。値はここで決めた（小5 で各 4%）。
 *     numFirst … 分子から打つ（分子 →「分の」。3分の2 を 2 → 分の）
 *     noSlash  … 「分の」を押し忘れる（分母 → 分子。3分の2 を 3 → 2）
 *   契約ではゲームがこれをミスに数えない（form）。その経路を通すために入れてある。答えが見えているとき（写すとき）はしない
 * - aoi_slow / yuki_slow（ARCHITECTURE.md 12.2）：あおい役・ゆき役と同じ学年・同じプレイヤーで、流暢の目安より遅い子。
 *   考える時間の係数だけ別に決め、キー間隔と誤答率は 1.3 倍。ほかは同じ。調整はいつも「目安より速い子」と「遅い子」の両方で確かめる
 * - hint（最終版。aoi_slow / yuki_slow）：手が止まったとき、ときどき「ヒント」ボタンを押す。考え方（help 1）を見たあとは、残りの考える時間と
 *   誤答率が少し下がる。値はここで決めた（run.js の --hint で押す割合を変えられる）。ほかの役は押さない（自動で出た考え方も読まない）。
 *     press  … 手が止まった問題（考える時間が、手を伸ばす時刻より 1 秒以上長い）で、ボタンを押す確率
 *     after  … 問題が出てから、ボタンに手を伸ばすまで（ボタンがまだ出ていなければ、出るまで待つ）
 *     read / speed / err … 考え方を読む時間 / 読んだあとの残りの考える時間の倍率 / 誤答率の倍率
 *     more   … 読んでも分からず、もう1段 押す確率
 * - stall（第9版。aoi_wait / yuki_wait）：「ヒントを押さずに待つ子」。p の割合の問題で、ms のあいだ手が止まる。ボタンは押さない。時間で考え方が出たら読む（hint.press 0）。
 *     押していないのに「ヒントで とけた」と言われないか・待機や結果の画面で勝手に教えられないか・小5で時間だけで答えが出ないかを見る用
 * - more（第9版。aoi_more / yuki_more）：「まちがえたら もっと を押す子」。3回に1回まちがえ、まちがえるたびにヒントボタンを、考え方の行が出おわるまで押して（gap ごと）、読んで（read）から直す。
 *     「考え方を見て」に数えられているか（「自分で直した」に入っていないか）を見る用
 * - erase（最終版。どの解く役も）：分数の打ちまちがい（受理されたまま進む ちがう数字）に気づいたら、答えのわくを たたいて消す。
 *     notice … 打った直後に自分で気づく確率 / wait … 気づいてから たたくまで。行き止まりで案内（✕）が出たときは、必ず たたく
 *   どちらも乱数は別の流れから引く（ほかの判断の乱数の並びを変えない）
 * - copycat（第8版。copy）：「答えを写すだけの子」。問題を見ずに でたらめな数字を押し、答えが出たら写す。1問で でたらめに押すのは tries 回まで
 *     （それまでに答えが出なければ）、そのあとは見えているヒントボタンを押して、答えが出るまで進める。ボタンが無ければ、また でたらめに押す。
 *     game … 正答率・★・記録が「自分で解けた」ように見えないか、写しても得をしないかを見る用
 * - careless（第8版）：「うっかりの子」。ゆきと同じくらい速いが、どの段でも 4回に1回まちがえる。まちがえたら、すぐ自分で気づいて直す（retryOk 0.96）
 * - review（第8版。「本番」＝最後に「決定」で判定する問題だけ）：決定の前に見直す時間 ms と、打ちまちがいに気づいて直す確率 notice
 * - fork（第8版。分かれ道）：選ぶまでの時間 ms。どちらを選ぶかは run.js の --fork
 * - player：そのペルソナが既定で使うプレイヤー（--player を省いたとき。aoi_slow は aoi、yuki_slow は yuki）
 */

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

function makeRng(seed) {
  const next = mulberry32(seed == null ? 1 : seed);
  const rng = {
    next,
    range(a, b) { return a + (b - a) * next(); },
    int(a, b) { return a + Math.floor(next() * (b - a + 1)); },
    chance(p) { return next() < p; },
    pick(arr) { return arr[Math.floor(next() * arr.length)]; },
    normal() {   // Box–Muller
      let u = 0;
      while (u === 0) u = next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
    },
    lognormal(sigma) { return Math.exp(sigma * rng.normal()); },
  };
  return rng;
}

const DEFS = {
  aoi: {
    label: 'あおい（小2）', kind: 'solver', grade: 2, player: 'aoi',
    keyMs: [300, 520], holdMs: [70, 130],
    coef: { sure: 0.7, easy: 0.9, core: 1.4, hard: 2.2 },
    err: { sure: 0.02, easy: 0.04, core: 0.14, hard: 0.30 },
    sigma: 0.35, minThinkMs: 450,
    rethinkMs: [1500, 3000], retryOk: 0.70,
    distract: { p: 0.03, ms: [3000, 6000] },
    slip: 0.012,                 // 1キーあたり、となりのキーを押してしまう確率
    onesFirst: 0.03,             // 2けた以上の整数を、一の位から打ち始める確率
    copyMs: [900, 1600],         // 答えが薄く見えてから写し始めるまで
    reactMs: [150, 350],         // 打てるようになったのに気づくまで
    menuMs: [900, 1800],         // メニューのボタンを押すまで
    learn: { speed: 0.06, acc: 0.15, maxSpeed: 0.25, maxAcc: 0.5 },   // 同じ問題を見るたびに
    gradeGap: { slow: 0.25, err: 0.06 },
    fracForm: { numFirst: 0.05, noSlash: 0.05 },                     // 分数の打ち方のまちがい（小2 の出題には分数の答えは無い。学年を変えて試すとき用）
  },
  yuki: {
    label: 'ゆき（小5）', kind: 'solver', grade: 5, player: 'yuki',
    keyMs: [200, 340], holdMs: [50, 100],
    coef: { sure: 0.55, easy: 0.7, core: 1.2, hard: 1.8 },
    err: { sure: 0.015, easy: 0.03, core: 0.09, hard: 0.22 },
    sigma: 0.35, minThinkMs: 350,
    rethinkMs: [1200, 2500], retryOk: 0.78,
    distract: { p: 0.02, ms: [2000, 5000] },
    slip: 0.008, onesFirst: 0.01,
    copyMs: [700, 1200], reactMs: [120, 280], menuMs: [600, 1200],
    learn: { speed: 0.06, acc: 0.15, maxSpeed: 0.25, maxAcc: 0.5 },
    gradeGap: { slow: 0.25, err: 0.06 },
    fracForm: { numFirst: 0.04, noSlash: 0.04 },
  },
  fast: {
    label: 'とても速く正確（上限の確認）', kind: 'solver', grade: 6,
    keyMs: [110, 160], holdMs: [35, 60],
    coef: { sure: 0.3, easy: 0.35, core: 0.45, hard: 0.6 },
    err: { sure: 0, easy: 0, core: 0.005, hard: 0.01 },
    sigma: 0.15, minThinkMs: 250,
    rethinkMs: [400, 700], retryOk: 0.98,
    distract: { p: 0, ms: [0, 0] },
    slip: 0, onesFirst: 0,
    copyMs: [450, 650], reactMs: [80, 150], menuMs: [250, 400],
    learn: { speed: 0, acc: 0, maxSpeed: 0, maxAcc: 0 },
    gradeGap: { slow: 0, err: 0 },
    fracForm: { numFirst: 0, noSlash: 0 },
  },
  slow: {
    label: '遅くて間違いが多い（下限の確認）', kind: 'solver', grade: 1,
    keyMs: [500, 900], holdMs: [100, 200],
    coef: { sure: 1.4, easy: 1.8, core: 2.8, hard: 4.0 },
    err: { sure: 0.08, easy: 0.12, core: 0.30, hard: 0.50 },
    sigma: 0.45, minThinkMs: 800,
    rethinkMs: [2500, 5000], retryOk: 0.5,
    distract: { p: 0.08, ms: [4000, 8000] },
    slip: 0.03, onesFirst: 0.05,
    copyMs: [1500, 2800], reactMs: [300, 700], menuMs: [1500, 3000],
    learn: { speed: 0.03, acc: 0.08, maxSpeed: 0.15, maxAcc: 0.3 },
    gradeGap: { slow: 0.25, err: 0.06 },
    fracForm: { numFirst: 0.06, noSlash: 0.06 },
  },
  mash: {
    label: 'でたらめに連打する子', kind: 'mash', grade: 2,
    tapMs: [90, 220], holdMs: [30, 80],
    two: 0.10,      // 2本指で同時に押す
    stray: 0.05,    // キー以外の場所を押す
    dbl: 0.05,      // 同じ所をすばやく2回（ダブルタップ拡大の確認）
    swipe: 0.03,    // 画面をなぞる（スクロール・跳ね返りの確認）
    menuMs: [200, 500],
  },
  copy: {
    label: '答えを写すだけの子（でたらめに押して、出た答えを写す）', kind: 'solver', grade: 2, player: 'aoi',
    keyMs: [260, 480], holdMs: [50, 110],
    coef: { sure: 0.2, easy: 0.2, core: 0.2, hard: 0.2 },      // 考えていないので、問題の重さに関係なく すぐ押す（thinkMs で頭打ち）
    err: { sure: 1, easy: 1, core: 1, hard: 1 },
    sigma: 0.3, minThinkMs: 500, maxThinkMs: 1200,
    rethinkMs: [500, 1000], retryOk: 0,
    distract: { p: 0, ms: [0, 0] },
    slip: 0, onesFirst: 0,
    copyMs: [700, 1300], reactMs: [150, 350], menuMs: [900, 1800],
    learn: { speed: 0, acc: 0, maxSpeed: 0, maxAcc: 0 },
    gradeGap: { slow: 0, err: 0 },
    fracForm: { numFirst: 0, noSlash: 0 },
    copycat: { tries: [2, 3], press: [500, 1100] },
  },
  careless: {
    label: 'うっかりの子（速いが、4回に1回まちがえる。自分ですぐ直す）', kind: 'solver', grade: 5, player: 'yuki',
    keyMs: [180, 320], holdMs: [50, 100],
    coef: { sure: 0.5, easy: 0.6, core: 0.9, hard: 1.3 },
    err: { sure: 0.24, easy: 0.24, core: 0.24, hard: 0.26 },
    sigma: 0.3, minThinkMs: 350,
    rethinkMs: [500, 1100], retryOk: 0.96,
    distract: { p: 0.01, ms: [2000, 4000] },
    slip: 0.005, onesFirst: 0.01,
    copyMs: [600, 1000], reactMs: [120, 280], menuMs: [600, 1200],
    learn: { speed: 0.04, acc: 0, maxSpeed: 0.15, maxAcc: 0 },
    gradeGap: { slow: 0.2, err: 0 },
    fracForm: { numFirst: 0.04, noSlash: 0.04 },
    review: { ms: [250, 700], notice: 0.3 },
  },
  idle: {
    label: '何もしない子（メニューは進めるが、問題は解かない）', kind: 'idle', grade: 2,
    menuMs: [900, 1800],
  },
};

// 流暢の目安より遅い子（12.2）：もとの子の定義から、係数・キー間隔（1.3 倍）・誤答率（1.3 倍）だけを変える
function slower(base, label, coef) {
  const mul = (o) => { const r = {}; for (const k of Object.keys(o)) r[k] = Math.round(o[k] * 1.3 * 1e4) / 1e4; return r; };
  return Object.assign({}, base, { label, coef, keyMs: base.keyMs.map((v) => Math.round(v * 1.3)), err: mul(base.err) });
}
const ERASE = { notice: 0.4, wait: [700, 1600] };
for (const k of ['aoi', 'yuki', 'fast', 'slow', 'careless']) DEFS[k].erase = ERASE;
for (const k of ['aoi', 'yuki', 'slow']) DEFS[k].review = { ms: [400, 1400], notice: 0.5 };
DEFS.fast.review = { ms: [120, 260], notice: 0.9 };
DEFS.copy.review = { ms: [150, 400], notice: 0 };
for (const k of Object.keys(DEFS)) if (DEFS[k].kind === 'solver') DEFS[k].fork = { ms: DEFS[k].grade > 3 ? [900, 2200] : [1200, 3200] };
DEFS.aoi_slow = slower(DEFS.aoi, 'あおい（小2）・目安より遅い子', { sure: 1.25, easy: 1.5, core: 2.0, hard: 2.8 });
DEFS.yuki_slow = slower(DEFS.yuki, 'ゆき（小5）・目安より遅い子', { sure: 1.15, easy: 1.4, core: 1.9, hard: 2.6 });
DEFS.aoi_slow.hint = { press: 0.35, after: [4000, 8000], read: [1500, 3000], speed: 0.6, err: 0.5, more: 0.2 };
// 第9版：ヒントを押さずに待つ子／まちがえたら もっと を押す子（同じ子・同じプレイヤー）
const waits = (base, label, ms) => Object.assign({}, base, { label, stall: { p: 0.35, ms }, distract: { p: 0, ms: [0, 0] }, hint: { press: 0, after: [1e9, 1e9], read: [2000, 5000], speed: 0.8, err: 0.6, more: 0 } });
DEFS.aoi_wait = waits(DEFS.aoi, 'あおい（小2）・ヒントを押さずに待つ子', [9000, 26000]);
DEFS.yuki_wait = waits(DEFS.yuki, 'ゆき（小5）・ヒントを押さずに待つ子', [15000, 80000]);
const mores = (base, label) => Object.assign({}, base, { label, err: { sure: 0.3, easy: 0.33, core: 0.36, hard: 0.4 }, retryOk: 1, more: { gap: [700, 1300], read: [900, 2200] } });
DEFS.aoi_more = mores(DEFS.aoi, 'あおい（小2）・まちがえたら「もっと」を押す子');
DEFS.yuki_more = mores(DEFS.yuki, 'ゆき（小5）・まちがえたら「もっと」を押す子');
DEFS.yuki_slow.hint = { press: 0.4, after: [4000, 9000], read: [1200, 2600], speed: 0.55, err: 0.5, more: 0.2 };

/** --player を省いたときのプレイヤー（aoi / aoi_slow → aoi、yuki / yuki_slow → yuki、ほかは guest） */
function playerOf(name) {
  const d = typeof name === 'string' ? DEFS[name] : name;
  return (d && d.player) || 'guest';
}

const TIERS = ['sure', 'easy', 'core', 'hard'];
const isDigit = (k) => k.length === 1 && k >= '0' && k <= '9';

// 分数の答え（分母 / 分子）なら { den:[…], num:[…], slash }、そうでなければ null
function fractionKeys(keys) {
  const i = keys.indexOf('/');
  if (i <= 0 || i >= keys.length - 1 || keys.lastIndexOf('/') !== i) return null;
  const den = keys.slice(0, i);
  const num = keys.slice(i + 1);
  return den.every(isDigit) && num.every(isDigit) ? { den, num, slash: i } : null;
}

// SKILLS が読めないときの targetMs の見積もり（答えの長さと tier から）
function estimateTargetMs(nKeys, tier) {
  const base = 1800 + 700 * Math.max(0, nKeys - 1);
  const mul = tier === 'hard' ? 2.2 : tier === 'easy' || tier === 'sure' ? 1 : 1.5;
  return Math.round(base * mul);
}

/**
 * ペルソナを作る。
 * @param {string|object} name 'aoi' | 'yuki' | 'aoi_slow' | 'yuki_slow' | 'aoi_wait' | 'yuki_wait' | 'aoi_more' | 'yuki_more' | 'fast' | 'slow' | 'copy' | 'careless' | 'mash' | 'idle'、または DEFS と同じ形の定義
 * @param {{seed?:number, memory?:object, overrides?:object}} [opts]
 */
function persona(name, opts) {
  const o = opts || {};
  const base = typeof name === 'string' ? DEFS[name] : name;
  if (!base) throw new Error(`知らないペルソナ: ${name}（${Object.keys(DEFS).join(' / ')}）`);
  const def = Object.assign({}, base, o.overrides || {});
  const id = typeof name === 'string' ? name : (def.id || 'custom');
  const seed = o.seed == null ? 1 : Number(o.seed);
  const rng = makeRng(seed);
  const hrng = makeRng((seed ^ 0x5bd1e995) >>> 0);     // ヒント・消す動きだけの乱数（ほかの判断の乱数の並びを変えない）
  const memory = Object.assign({}, o.memory || {});   // key → 見た回数

  const P = {
    id, seed, def, rng, memory,
    kind: def.kind, label: def.label, grade: def.grade,

    tierOf(tier) { return TIERS.indexOf(tier) >= 0 ? tier : 'core'; },

    /**
     * 新しい問題を見たときの計画。
     * info = { key, keys:[…], tier, targetMs, skillGrade?, revealed? }
     * → { thinkMs, distractMs, pErr, attempt:{ wrongAt, wrongKey, kind?, form?, from?, seq? }, seen, gap }
     */
    startProblem(info) {
      const tier = P.tierOf(info.tier);
      const keys = info.keys || [];
      const target = info.targetMs > 0 ? info.targetMs : estimateTargetMs(keys.length, tier);
      const seen = memory[info.key] || 0;
      const L = def.learn;
      const speedF = 1 - Math.min(L.maxSpeed, L.speed * seen);
      const accF = 1 - Math.min(L.maxAcc, L.acc * seen);
      const gap = info.skillGrade != null ? Math.max(0, info.skillGrade - def.grade) : 0;
      if (info.revealed) {
        // 答えが見えている：写すだけ
        return { thinkMs: rng.range(def.copyMs[0], def.copyMs[1]), distractMs: 0, pErr: 0.02, attempt: P.makeAttempt(keys, 0.02), seen, gap, target, copy: true };
      }
      const noise = rng.lognormal(def.sigma);
      const thinkMs = Math.min(def.maxThinkMs || Infinity, Math.max(def.minThinkMs, target * def.coef[tier] * noise * speedF * (1 + def.gradeGap.slow * gap)));
      const distractMs = (rng.chance(def.distract.p) ? rng.range(def.distract.ms[0], def.distract.ms[1]) : 0) + (def.stall && hrng.chance(def.stall.p) ? hrng.range(def.stall.ms[0], def.stall.ms[1]) : 0);
      const pErr = Math.min(0.9, def.err[tier] * accF + def.gradeGap.err * gap);
      let attempt = P.makeAttempt(keys, pErr);
      // 答えは合っているのに、一の位から打ち始める（最初と最後の数字が同じなら、外からは区別できないので対象外）
      if (attempt.wrongAt < 0 && def.onesFirst > 0 && keys.length >= 2 && keys.every(isDigit) && keys[keys.length - 1] !== keys[0] && rng.chance(def.onesFirst)) {
        attempt = { wrongAt: 0, wrongKey: keys[keys.length - 1], kind: 'order' };
      }
      // 答えは合っているのに、分数の打ち方をまちがえる（分数の答えのときだけ乱数を引く。ほかの問題の乱数の並びは変えない）
      const ff = def.fracForm;
      const fr = attempt.wrongAt < 0 && ff && ff.numFirst + ff.noSlash > 0 ? fractionKeys(keys) : null;
      if (fr) {
        const u = rng.next();
        // form の seq ＝ 打ち方をまちがえている間に押すキーの並び。from ＝ その並びを押し始める位置（typed の値）
        if (u < ff.numFirst) attempt = { wrongAt: -1, wrongKey: null, kind: 'form', form: 'numFirst', from: 0, seq: fr.num.concat('/') };
        else if (u < ff.numFirst + ff.noSlash) attempt = { wrongAt: -1, wrongKey: null, kind: 'form', form: 'noSlash', from: fr.slash, seq: [fr.num[0]] };
      }
      return { thinkMs, distractMs, pErr, attempt, seen, gap, target, copy: false };
    },

    // 1回ぶんの解答の中身：どこで間違えるか（wrongAt=-1 なら正しく打つ）
    makeAttempt(keys, pErr) {
      if (!rng.chance(pErr)) return { wrongAt: -1, wrongKey: null };
      const digitPos = [];
      for (let i = 0; i < keys.length; i++) if (isDigit(keys[i])) digitPos.push(i);
      if (!digitPos.length) return { wrongAt: -1, wrongKey: null };
      const at = rng.pick(digitPos);
      const d = Number(keys[at]);
      // 半分は「1ちがい」（くり上がり・九九のずれ）、残りはでたらめな数字
      let w = rng.chance(0.5) ? (d + (rng.chance(0.5) ? 1 : 9)) % 10 : rng.int(0, 9);
      if (w === d) w = (d + 1) % 10;
      return { wrongAt: at, wrongKey: String(w) };
    },

    /**
     * ミスの直後。ctx = { kind:'wrong'|'slip'|'order'|'form'|'unexpected', misses, revealed, keys }
     * → { waitMs, attempt, copy }
     */
    afterMiss(ctx) {
      if (ctx.revealed) {
        return { waitMs: rng.range(def.copyMs[0], def.copyMs[1]), attempt: P.makeAttempt(ctx.keys, 0.02), copy: true };
      }
      if (ctx.kind === 'slip' || ctx.kind === 'order') {
        // 答えは分かっている。押し直すだけ
        return { waitMs: rng.range(500, 1000), attempt: { wrongAt: -1, wrongKey: null }, copy: false };
      }
      if (def.copycat) return { waitMs: P.copyGap(), attempt: { wrongAt: -1, wrongKey: null }, copy: false };
      if (ctx.kind === 'form') {
        // 答えは分かっている。打つ順の案内を読んでから、正しい順で打つ
        return { waitMs: rng.range(800, 1500), attempt: { wrongAt: -1, wrongKey: null }, copy: false };
      }
      // 2回目以降のやり直しは、だんだん当たりやすくする（終わらない問題を作らない）
      const pOk = 1 - (1 - def.retryOk) * Math.pow(0.5, Math.max(0, ctx.misses - 1));
      return { waitMs: rng.range(def.rethinkMs[0], def.rethinkMs[1]), attempt: P.makeAttempt(ctx.keys, 1 - pOk), copy: false };
    },

    /** 答えを写すだけの子：1問で でたらめに押す回数（写す役でなければ 0）。押す数字は randomKey() */
    mashTries() { const c = def.copycat; return c ? hrng.int(c.tries[0], c.tries[1]) : 0; },
    randomKey() { return String(hrng.int(0, 9)); },
    /** 写す子が、つぎに でたらめな数字か ヒントボタンを押すまで */
    copyGap() { const c = def.copycat; return hrng.range(c.press[0], c.press[1]); },
    /** 「本番」：全部打ってから「決定」まで。wrong ＝ 打ちまちがいが残っている → { waitMs, fix（気づいて直すか）} */
    planReview(wrong) { const r = def.review || { ms: [400, 1200], notice: 0.4 }; return { waitMs: hrng.range(r.ms[0], r.ms[1]), fix: !!wrong && hrng.chance(r.notice) }; },
    /** 分かれ道：どちらにするか（mode ＝ 'hard' | 'easy' | 'mix' | むずかしいほうの割合 0〜1）と、選ぶまでの時間 */
    planFork(mode) {
      const p = mode === 'hard' ? 1 : mode === 'easy' ? 0 : typeof mode === 'number' && mode >= 0 && mode <= 1 ? mode : 0.5;
      const ms = (def.fork || { ms: [900, 2200] }).ms;
      return { kind: hrng.next() < p ? 'hard' : 'easy', waitMs: hrng.range(ms[0], ms[1]) };
    },

    /** この問題で、手が止まったらヒントボタンに手を伸ばすか。→ 問題が出てからの時刻 ms、押さないなら null */
    planHint(plan) {
      const h = def.hint;
      if (!h || plan.copy || !hrng.chance(h.press)) return null;
      const at = hrng.range(h.after[0], h.after[1]);
      return plan.thinkMs + plan.distractMs > at + 1000 ? at : null;
    },
    /** 考え方・光ったキーを見たあと。ctx = { level, remainMs, attempt }。→ { waitMs, attempt, moreMs（もう1段 押すまで。null なら押さない） }（hint の無い役は null） */
    afterHint(ctx) {
      const h = def.hint;
      if (!h || ctx.level >= 3) return null;       // 答えが見えたら、写すほうの動き（afterMiss の revealed）
      const read = ctx.level === 2 ? hrng.range(400, 900) : hrng.range(h.read[0], h.read[1]);
      const left = ctx.level === 2 ? hrng.range(300, 900) : Math.max(300, ctx.remainMs - read) * h.speed;
      const wrong = ctx.attempt && ctx.attempt.wrongAt >= 0 && ctx.level < 2 && hrng.chance(h.err);
      const more = ctx.level < 2 && left > 2500 && hrng.chance(h.more);
      return { waitMs: read + left, attempt: wrong ? ctx.attempt : { wrongAt: -1, wrongKey: null }, moreMs: more ? read + 1500 + hrng.range(0, 1500) : null };
    },
    /** まちがえたあと、「もっと」を押す子：つぎに押すまで／出おわった考え方を読んで、打ち直すまで（ほかの役は null） */
    moreGap() { const m = def.more; return m ? hrng.range(m.gap[0], m.gap[1]) : null; },
    moreRead() { const m = def.more; return m ? hrng.range(m.read[0], m.read[1]) : 0; },
    /** 分数で、ちがう数字が受理された。自分で気づいて わくを たたくまでの時間（気づかなければ null）。force ＝ 消し方の案内が出ている */
    eraseWait(force) {
      const e = def.erase;
      return e && (force || hrng.chance(e.notice)) ? hrng.range(e.wait[0], e.wait[1]) : null;
    },

    keyGap(prevKey, key) {
      const sym = (prevKey != null && !isDigit(prevKey)) || (key != null && !isDigit(key));
      return rng.range(def.keyMs[0], def.keyMs[1]) * (sym ? 1.15 : 1);
    },
    slips() { return def.slip > 0 && rng.chance(def.slip); },
    hold() { return rng.range(def.holdMs[0], def.holdMs[1]); },
    react() { const r = def.reactMs || [150, 350]; return rng.range(r[0], r[1]); },
    menuDelay() { return rng.range(def.menuMs[0], def.menuMs[1]); },
    learn(key) { memory[key] = (memory[key] || 0) + 1; },
  };
  return P;
}

module.exports = { persona, DEFS, makeRng, estimateTargetMs, isDigit, playerOf, fractionKeys };
