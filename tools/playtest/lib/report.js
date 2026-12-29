'use strict';
/*
 * 実行結果（run）の集計と、人が読む要約。
 * 数字の出どころは2系統ある：ボット自身の記録（problems）と、ゲームの申告（state().stats の累計・events）。
 * 両方を出して、食い違いがあれば「問題・エラー」に載せる。
 *
 * ここで決めたこと：
 * - 初回正答率の分母は「答えを出した問題」（解けた問題＋ミスしたまま終わった問題）。解けた問題だけを分母にすると、
 *   ミスのあと時間切れになった問題が抜けて、正答率が高く出てしまう
 * - 目安比は「考えた時間 ÷ targetMs」（targetMs は考える時間だけの目安。打つ時間は入れない）
 * - 「まず見る所」は、しきい値（HINTS）で機械的に出す気づき。合否ではない。ゲームを見て判断するための入口
 * - 連続正解・同じスキルの連続・直近10問の正答率は、ボットの記録から数える（ゲームの combo の定義に左右されない）
 */
const fs = require('fs');
const path = require('path');

const sum = (a) => a.reduce((x, y) => x + y, 0);
const mean = (a) => (a.length ? sum(a) / a.length : null);
function quantile(a, q) {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
const maxOf = (a) => (a.length ? Math.max.apply(null, a) : null);
const sec = (ms, d) => (ms == null ? '-' : (ms / 1000).toFixed(d == null ? 1 : d) + 's');
const pct = (x, d) => (x == null || isNaN(x) ? '-' : (x * 100).toFixed(d || 0) + '%');
const num = (x, d) => (x == null || isNaN(x) ? '-' : Number(x).toFixed(d == null ? 1 : d));
// 流れを追うときに「演出」とは数えないイベント（キー・問題・正解・ミス・場面と、入力が無視されたという知らせ）
const SILENT_EVENTS = { key: 1, problem: 1, correct: 1, miss: 1, scene: 1, xkey: 1, ignored: 1, guarded: 1, cheat: 1, help: 1, erase: 1, tell: 1, echo: 1 };
// 助けの段（KG.Help が events に積む。level 1 考え方・2 1けた・3 答え、by ＝ きっかけ）
const HELP_LV = ['なし', '考え方', '1けた', '答え'];
const HELP_BY = { button: 'ボタン', miss: 'まちがい', auto: '時間', safety: '保険' };
const TIERS = ['sure', 'easy', 'core', 'hard'];

// 「まず見る所」のしきい値
const HINTS = {
  afterCorrectP50: 200,     // 正解してから次の問題が出るまで（中央値 ms）。契約の目安は 150
  blockedShare: 0.2,        // 遊んでいる場面のうち、入力できない時間の割合
  wantBlockedMax: 1000,     // 答えが分かっているのに打てなかった時間（1回の最長 ms）
  sameSkillRun: 8,          // 同じスキルが続いた数
  quietMs: 45000,           // 正解・ミス以外のイベントが何も無い時間
  rollingMin: 0.6,          // 直近10問の正答率の下限
  accLow: 0.75, accHigh: 0.97, accMinN: 20,
  hardShare: 0.3, easyShareLow: 0.2, easyShareHigh: 0.8,
  timedLost: 0.2, revealedShare: 0.1, aboveGradeShare: 0.15,
  longProblemMs: 15000, longProblemN: 3,
  // 速さランク S：考えた時間÷目安（中央値）が rankRatio より大きい（＝流暢の目安より遅い子）のに、S が多すぎる／少なすぎる。
  // 目安より速く解ける子は S が続いてよい（仕様）ので、気づきに出さない。本人基準の問題での設計の目安は 3〜4 割
  rankSLow: 0.2, rankSHigh: 0.55, rankRatio: 1.0, rankMinN: 15,
  retryToProblemMs: 3000,   // 「もう1回」などを押してから次の1問目まで
  longFrameShare: 0.01,     // 50ms を超えたフレームの割合
};

const decided = (p) => p.outcome === 'solved' || p.misses > 0;   // 答えを出した（当たり外れが決まった）問題
const firstTry = (p) => p.outcome === 'solved' && p.misses === 0;
const evT = (e) => (e._t != null ? e._t : e._T);

function analyze(run) {
  const A = {};
  const P = run.problems || [];
  const O = run.observed || [];
  const ev = run.events || [];

  // 場面ごとの時間。scene の名前はゲームごとに自由なので、「問題が出たことのある場面」を遊んでいる場面とみなす
  A.sceneMs = {};
  for (const s of run.scenes || []) A.sceneMs[s.scene] = (A.sceneMs[s.scene] || 0) + (s.to - s.from);
  const playSet = {};
  for (const o of O) if (o.scene) playSet[o.scene] = 1;
  A.playScenes = Object.keys(playSet);
  const plays = (run.scenes || []).filter((s) => playSet[s.scene]);
  A.playMs = sum(plays.map((s) => s.to - s.from));
  A.totalMs = run.durationMs;
  A.playCount = plays.length;
  const sceneAt = (T) => { for (const s of run.scenes || []) if (T >= s.from && T < s.to) return s.scene; return null; };

  // 計算
  const solved = P.filter((p) => p.outcome === 'solved');
  // 問題が出た場面ごとの内訳（待機や結果の画面にも問題を出すゲームでは、場面で分けて見ないと 1分あたりの問題数が薄まる）
  A.byScene = A.playScenes.map((sc) => ({ scene: sc, ms: A.sceneMs[sc] || 0, shown: O.filter((o) => o.scene === sc).length, solved: solved.filter((p) => p.scene === sc).length }));
  const first = solved.filter((p) => p.misses === 0);
  const dec = P.filter(decided);
  A.shown = O.length;
  A.attempted = P.length;
  A.solved = solved.length;
  A.firstTry = first.length;
  A.decided = dec.length;
  A.missedUnsolved = dec.length - solved.length;   // ミスしたまま、解く前に終わった（時間切れ・場面の終わり）
  A.acc = dec.length ? first.length / dec.length : null;
  A.perMin = A.playMs > 0 ? solved.length / (A.playMs / 60000) : null;
  A.outcomes = {};
  for (const p of P) A.outcomes[p.outcome || 'open'] = (A.outcomes[p.outcome || 'open'] || 0) + 1;
  const tot = solved.map((p) => p.totalMs).filter((v) => v != null);
  A.time = { mean: mean(tot), p50: quantile(tot, 0.5), p90: quantile(tot, 0.9), max: maxOf(tot) };
  const think1 = first.map((p) => p.thinkMs).filter((v) => v != null);
  const type1 = first.filter((p) => p.thinkMs != null && p.totalMs != null).map((p) => p.totalMs - p.thinkMs);
  A.thinkMean = mean(think1);
  A.typeMean = mean(type1);
  const ratioOf = (p) => (p.targetMs > 0 && p.thinkMs != null ? p.thinkMs / p.targetMs : null);
  A.ratio = quantile(first.map(ratioOf).filter((v) => v != null), 0.5);
  A.targetSrc = {};
  for (const p of P) A.targetSrc[p.targetSrc] = (A.targetSrc[p.targetSrc] || 0) + 1;

  A.tiers = {};
  for (const p of P) {
    const t = (A.tiers[p.tier] = A.tiers[p.tier] || { n: 0, solved: 0, decided: 0, first: 0, ms: [], ratio: [] });
    t.n++;
    if (decided(p)) t.decided++;
    if (p.outcome === 'solved') {
      t.solved++;
      if (p.misses === 0) { t.first++; if (p.totalMs != null) t.ms.push(p.totalMs); const r = ratioOf(p); if (r != null) t.ratio.push(r); }
    }
  }
  A.skills = {};
  for (const p of P) {
    const k = p.skill || '(なし)';
    const s = (A.skills[k] = A.skills[k] || { n: 0, solved: 0, decided: 0, first: 0, ms: [], grade: p.skillGrade, tiers: {} });
    s.n++; s.tiers[p.tier] = (s.tiers[p.tier] || 0) + 1;
    if (decided(p)) s.decided++;
    if (p.outcome === 'solved') { s.solved++; if (p.misses === 0) { s.first++; if (p.totalMs != null) s.ms.push(p.totalMs); } }
  }
  A.timed = { n: P.filter((p) => p.timed).length, solved: solved.filter((p) => p.timed).length, first: first.filter((p) => p.timed).length, lost: P.filter((p) => p.timed && (p.outcome === 'replaced' || p.outcome === 'gone')).length };
  A.softMisses = sum(P.map((p) => p.softMisses || 0));
  A.onesFirst = { forgiven: P.filter((p) => p.onesFirst === 'forgiven').length, counted: P.filter((p) => p.onesFirst === 'counted').length };
  // 分数の打ち方をまちがえた問題（分子から打った numFirst・「分の」を押し忘れた noSlash）。ゲームが form として扱えば forgiven
  {
    const F = P.filter((p) => p.formErr);
    A.formErr = { forgiven: F.filter((p) => p.formErr.result === 'forgiven').length, counted: F.filter((p) => p.formErr.result === 'counted').length,
      numFirst: F.filter((p) => p.formErr.kind === 'numFirst').length, noSlash: F.filter((p) => p.formErr.kind === 'noSlash').length };
  }
  // 「本番」（最後に決定）・分かれ道・弱点枠・類題
  {
    const B = P.filter((p) => p.blind && p.commitOk != null);
    A.blind = { n: B.length, ok: B.filter((p) => p.commitOk).length, edited: B.filter((p) => p.edits).length, saved: B.filter((p) => p.edits && p.commitOk).length, unreduced: B.filter((p) => (p.missKinds || []).indexOf('unreduced') >= 0).length };
    const F = run.forks || [];
    A.forks = { n: F.filter((x) => x.took).length, hard: F.filter((x) => x.took && x.kind === 'hard').length, dead: F.filter((x) => !x.took).length, waitMs: mean(F.map((x) => x.waitMs)) };
    A.weak = P.filter((p) => p.weak).length;
    A.kin = P.filter((p) => p.kin).length;
  }
  A.deadEnd = { n: P.filter((p) => p.deadEndFrom != null).length, ms: sum(P.map((p) => p.deadEndMs || 0)) };
  A.review = P.filter((p) => p.review).length;
  A.revealed = P.filter((p) => p.revealed).length;
  // 助けの段：どこまで見て、そのあと自分で解けたか（答えまで見た＝写した）。KG.Help の無いゲームでは used は 0
  {
    const lv = (p) => Math.max(p.help || 0, p.revealed && p.help ? 3 : 0);
    const H = P.filter((p) => lv(p) > 0 || p.hintPress || p.erases);
    const by = { button: 0, miss: 0, auto: 0, safety: 0 };
    for (const p of H) for (const b of p.helpBy || []) { const k = b.split(':')[1]; if (by[k] != null) by[k]++; }
    const top = (n) => H.filter((p) => lv(p) === n);
    const U = H.filter((p) => lv(p) > 0);
    A.help = {
      seen: run.eventCounts && run.eventCounts.help ? run.eventCounts.help : 0, used: U.length, press: sum(P.map((p) => p.hintPress || 0)), pressN: P.filter((p) => p.hintPress).length, by,
      idea: top(1).length, digit: top(2).length, copy: top(3).length,
      ideaSolved: top(1).filter((p) => p.outcome === 'solved').length, ownSolved: U.filter((p) => lv(p) < 3 && p.outcome === 'solved').length, done: U.filter((p) => p.outcome === 'solved').length,
      erases: (run.eventCounts || {}).erase || 0, eraseN: P.filter((p) => p.erases).length, tell: (run.eventCounts || {}).tell || 0,
    };
    // 第9版：数え方（一発・自分で直した・考え方を見て・写した）、押していないのに考え方が出た一発、待機の間・小5に 時間で出たもの、直した式
    const how = { one: 0, self: 0, seen: 0, copy: 0 };
    for (const p of P) if (p.how) how[p.how]++;
    const evs = run.events || [], sceneAt = (T) => { let s = null; for (const x of run.scenes || []) { if (x.from > T) break; s = x.scene; } return s; };
    const auto = evs.filter((e) => e.type === 'help' && (e.by === 'auto' || e.by === 'safety')), tOf = (e) => (e._t != null ? e._t : e._T);
    const REST = { ready: 1, result: 1, home: 1, map: 1, fork: 1 };
    A.how = how;
    A.autoClean = P.filter((p) => p.how === 'one' && lv(p) > 0).length;
    A.autoRest = auto.filter((e) => REST[sceneAt(tOf(e))]).map((e) => ({ T: Math.round(tOf(e)), scene: sceneAt(tOf(e)), key: e.key, level: e.level }));
    A.autoAnswer = auto.filter((e) => e.level >= 2).map((e) => ({ T: Math.round(tOf(e)), key: e.key, level: e.level }));
    A.askSeen = P.filter((p) => p.askSeen).length;
    const ec = evs.filter((e) => e.type === 'echo');
    A.echo = { n: ec.length, fixed: ec.filter((e) => e.kind === 'fixed').length, copied: ec.filter((e) => e.kind === 'copied').length, due: P.filter((p) => p.how && ((p.misses > 0 && p.how !== 'one') || p.how === 'copy')).length };
  }
  A.aboveGrade = P.filter((p) => p.gradeGap > 0).length;
  A.distracted = P.filter((p) => p.distractMs > 0).length;
  A.long = solved.filter((p) => p.totalMs > HINTS.longProblemMs).length;
  A.missKinds = {};
  A.misses = 0;
  for (const p of P) { A.misses += p.misses; for (const k of p.missKinds || []) if (k !== 'soft') A.missKinds[k] = (A.missKinds[k] || 0) + 1; }
  A.keyWait = P.map((p) => p.keyWaitMs || 0).filter((v) => v > 0);

  // 間違えた問題が、何問あとにもう一度出たか
  A.reask = [];
  for (let i = 0; i < O.length; i++) {
    const p = P.find((x) => x.key === O[i].key && Math.abs(x.shownT - O[i].shownT) < 50);
    if (!p || p.misses === 0) continue;
    let gap = null;
    for (let j = i + 1; j < O.length; j++) if (O[j].key === O[i].key) { gap = j - i; break; }
    A.reask.push({ key: p.key, gap, left: O.length - 1 - i });
  }

  // コンボ（ゲームの申告）
  const C = run.combo || { max: 0, streaks: [], series: [] };
  A.combo = { max: C.max, streaks: C.streaks.slice(), fromGame: (C.series || []).length > 0 };

  // 連続正解（ボットの記録。初回で正解した問題の連続。答えを出していない問題は数えない）
  {
    const st = [];
    let c = 0;
    for (const p of dec) { if (firstTry(p)) c++; else { if (c > 0) st.push(c); c = 0; } }
    if (c > 0) st.push(c);
    const hist = { '1': 0, '2-3': 0, '4-6': 0, '7-10': 0, '11-20': 0, '21+': 0 };
    for (const v of st) hist[v === 1 ? '1' : v <= 3 ? '2-3' : v <= 6 ? '4-6' : v <= 10 ? '7-10' : v <= 20 ? '11-20' : '21+']++;
    A.streaks = { list: st, max: maxOf(st) || 0, p50: quantile(st, 0.5), hist };
    if (!A.combo.fromGame) { A.combo.max = A.streaks.max; A.combo.streaks = st.slice(); }
  }

  // 単調さ：同じスキル・同じ tier・同じ式がどれだけ続いたか（出た問題の順）
  {
    const run1 = (key) => {
      let best = { n: 0, v: null, T: null }, n = 0, v;
      for (const o of O) {
        const k = key(o);
        if (k === v) n++; else { v = k; n = 1; }
        if (n > best.n) best = { n, v, T: o.shownT };
      }
      return best;
    };
    let back = 0, near = 0;
    for (let i = 1; i < O.length; i++) {
      // 同じ式が続いて見えても、あいだに正解が無ければ「同じ1問の出し直し」（一時停止からの復帰・結果の画面に出ていた1問目）。2回とは数えない
      if (O[i].key === O[i - 1].key) { if (solved.some((p) => p.endT != null && p.endT >= O[i - 1].shownT && p.endT <= O[i].shownT + 1)) back++; }
      else if (O.slice(Math.max(0, i - 4), i).some((o) => o.key === O[i].key)) near++;
    }
    A.variety = {
      skillRun: run1((o) => o.skill), tierRun: run1((o) => o.tier), lenRun: run1((o) => o.nKeys),
      distinctKeys: new Set(O.map((o) => o.key)).size, distinctSkills: new Set(O.map((o) => o.skill)).size, n: O.length,
      backToBack: back, withinFour: near,
    };
  }

  // 速さランク（ゲームが correct イベントに rank を積んでいれば）と、目安比の分布（ボットの記録）
  {
    const cor = ev.filter((e) => e.type === 'correct');
    const ranks = {};
    let has = false;
    for (const e of cor) { if (e.rank !== undefined) has = true; const k = e.rank == null ? '-' : String(e.rank); ranks[k] = (ranks[k] || 0) + 1; }
    A.ranks = has ? { counts: ranks, n: cor.length, ranked: cor.filter((e) => e.rank != null).length } : null;
    const b = { '≤0.7': 0, '≤1.0': 0, '≤1.6': 0, '≤2.2': 0, '>2.2': 0 };
    for (const p of first) { const r = ratioOf(p); if (r == null) continue; b[r <= 0.7 ? '≤0.7' : r <= 1 ? '≤1.0' : r <= 1.6 ? '≤1.6' : r <= 2.2 ? '≤2.2' : '>2.2']++; }
    A.ratioDist = b;
  }

  // 直近10問の正答率の推移（答えを出した問題の順）
  {
    const seq = dec.map((p) => (firstTry(p) ? 1 : 0));
    const roll = [];
    for (let i = 9; i < seq.length; i++) roll.push(sum(seq.slice(i - 9, i + 1)) / 10);
    let minI = -1;
    for (let i = 0; i < roll.length; i++) if (minI < 0 || roll[i] < roll[minI]) minI = i;
    A.rolling = roll.length ? {
      n: roll.length, min: roll[minI], minAt: minI + 10, minT: dec[minI + 9].endT, last: roll[roll.length - 1],
      below: roll.filter((v) => v < HINTS.rollingMin).length,
      series: roll.filter((_, i) => i % 5 === 0 || i === roll.length - 1).map((v) => Math.round(v * 100)),
    } : null;
  }

  // テンポ：問題が出てから次の問題が出るまで（同じ回の中だけ）
  const playOf = (T) => plays.findIndex((s) => T >= s.from - 50 && T <= s.to + 50);
  A.intervals = [];
  for (let i = 1; i < O.length; i++) {
    if (playOf(O[i].shownT) >= 0 && playOf(O[i].shownT) === playOf(O[i - 1].shownT)) A.intervals.push(O[i].shownT - O[i - 1].shownT);
  }
  // 正解してから次の問題が出るまで
  A.afterCorrect = [];
  for (const p of solved) {
    if (p.endT == null) continue;
    const nx = O.find((o) => o.shownT > p.endT - 1 && o.shownT !== p.shownT);
    if (nx && playOf(nx.shownT) === playOf(p.endT) && nx.shownT - p.endT < 30000) A.afterCorrect.push(nx.shownT - p.endT);
  }

  // 遊び始めるまでの時間
  A.firstProblemMs = O.length ? O[0].shownT - ((run.scenes && run.scenes[0]) ? run.scenes[0].from : 0) : null;
  A.playLead = [];
  // 場面の切り替わりはポーリングで気づくので、ゲームの申告する shownT より少し遅れて見えることがある。見えた時刻（seenT）で場面に割り当てる
  for (const s of plays) { const f1 = O.find((o) => (o.seenT != null ? o.seenT : o.shownT) >= s.from - 5 && o.shownT <= s.to); if (f1) A.playLead.push(Math.max(0, f1.shownT - s.from)); }
  // ボタンを押してから、次の問題が出るまで（「もう1回」→ 1問目 など）
  A.actLead = {};
  const acts = run.acts || [];
  for (let i = 0; i < acts.length; i++) {
    const nextAct = i + 1 < acts.length ? acts[i + 1].T : Infinity;
    const nx = O.find((o) => o.shownT > acts[i].T);
    if (acts[i].name === 'hint' || acts[i].name === 'erase') continue;      // 問題の途中で押すもの（次の問題までの時間は、解く時間）
    if (nx && nx.shownT < nextAct && nx.shownT - acts[i].T < 15000) (A.actLead[acts[i].name] = A.actLead[acts[i].name] || []).push(nx.shownT - acts[i].T);
  }
  // 問題が出ない場面に、1回あたりどれだけいたか（結果の画面など）
  A.dwell = {};
  for (const s of run.scenes || []) if (!playSet[s.scene] && s.scene[0] !== '(') (A.dwell[s.scene] = A.dwell[s.scene] || []).push(s.to - s.from);

  // 入力できない時間：遊んでいる場面の中で、問題が出ていない（gap）か、出ているが打てない（blocked）時間。
  // 続いている gap と blocked は1回にまとめ、きっかけごとに分ける
  const segs = [];
  let curB = null;
  for (const seg of run.inputs || []) {
    const bad = playSet[seg.scene] && seg.state !== 'open';
    if (bad && curB && curB.scene === seg.scene && Math.abs(curB.to - seg.from) <= 2) { curB.to = seg.to; if (seg.state !== 'blocked') curB.allBlocked = false; continue; }
    if (curB) segs.push(curB);
    curB = bad ? { from: seg.from, to: seg.to, scene: seg.scene, allBlocked: seg.state === 'blocked' } : null;
  }
  if (curB) segs.push(curB);
  const B = segs.map((s) => s.to - s.from);
  A.blocked = { total: sum(B), max: B.length ? Math.max.apply(null, B) : 0, n: B.length, over1s: B.filter((v) => v >= 1000).length, p50: quantile(B, 0.5) };
  {
    const special = ev.filter((e) => !SILENT_EVENTS[e.type]);
    const corT = solved.map((p) => p.endT).concat(ev.filter((e) => e.type === 'correct').map(evT));
    const missT = [].concat.apply([], P.map((p) => p.missT || [])).concat(ev.filter((e) => e.type === 'miss').map(evT));
    const near = (list, s) => list.some((t) => t >= s.from - 150 && t <= s.from + 80);
    const by = {};
    for (const s of segs) {
      const e = special.find((x) => { const t = evT(x); return t >= s.from - 150 && t <= s.to; });
      const cause = e ? `イベント ${e.type}` : plays.some((pl) => Math.abs(pl.from - s.from) <= 80) ? '場面の入り'
        : near(corT, s) ? '正解のあと' : near(missT, s) ? 'ミスのあと' : s.allBlocked ? '問題の途中' : 'その他';
      (by[cause] = by[cause] || []).push(s.to - s.from);
    }
    A.blockedBy = Object.keys(by).map((k) => ({ cause: k, n: by[k].length, total: sum(by[k]), p50: quantile(by[k], 0.5), max: maxOf(by[k]) })).sort((a, b) => b.total - a.total);
  }
  A.wantBlocked = sum(P.map((p) => p.blockedMs || 0));
  A.wantBlockedMax = P.length ? Math.max.apply(null, P.map((p) => p.blockedMs || 0)) : 0;

  // 性能
  const S = run.samples || [];
  const inPlay = S.filter((s) => playSet[s.scene]);
  const gfps = inPlay.map((s) => s.perf && s.perf.fps).filter((v) => typeof v === 'number' && v > 0);
  const pf = inPlay.map((s) => s.frames).filter(Boolean);
  A.fps = {
    game: gfps.length ? { avg: mean(gfps), min: Math.min.apply(null, gfps), n: gfps.length } : null,
    probe: pf.length ? { avg: sum(pf.map((f) => f.fps * f.n)) / sum(pf.map((f) => f.n)), min: Math.min.apply(null, pf.map((f) => f.fps)), worstMs: Math.max.apply(null, pf.map((f) => f.worstMs)), long: sum(pf.map((f) => f.long)), over: sum(pf.map((f) => f.over)), frames: sum(pf.map((f) => f.n)) } : null,
    all: S.map((s) => s.frames).filter(Boolean).length,
  };
  // fps の落ち込み：34ms を超えたフレームと、その直前（150ms 以内）にあったこと
  {
    const shotT = (run.shots || []).map((s) => s.T).concat([].concat.apply([], (run.bursts || []).map((b) => b.frames.map((f) => f.T))));
    const LF = (run.longFrames || []).map((f) => {
      const near = ev.filter((e) => { const t = evT(e); return t >= f.T - 150 && t <= f.T + f.ms; });
      const sp = near.filter((e) => !SILENT_EVENTS[e.type]);
      const pick = sp.length ? sp[0].type : near.some((e) => e.type === 'correct') ? 'correct' : near.some((e) => e.type === 'miss') ? 'miss'
        : near.some((e) => e.type === 'scene') ? 'scene' : near.some((e) => e.type === 'problem') ? 'problem' : near.some((e) => e.type === 'key') ? 'key' : null;
      const shot = shotT.some((t) => t >= f.T - 80 && t <= f.T + f.ms + 20);
      return { T: f.T, ms: f.ms, scene: sceneAt(f.T), what: pick || (shot ? '(ボットの撮影)' : '(イベントなし)'), shot };
    });
    const by = {};
    for (const f of LF) { const b = (by[f.what] = by[f.what] || { n: 0, max: 0, over50: 0 }); b.n++; b.max = Math.max(b.max, f.ms); if (f.ms > 50) b.over50++; }
    A.longFrames = {
      n: LF.length, over50: LF.filter((f) => f.ms > 50).length,
      by: Object.keys(by).map((k) => Object.assign({ what: k }, by[k])).sort((a, b) => b.n - a.n),
      worst: LF.slice().sort((a, b) => b.ms - a.ms).slice(0, 5),
    };
    // fps が低かった5秒区間
    A.slowWindows = S.filter((s) => s.frames && s.frames.fps < 50).sort((a, b) => a.frames.fps - b.frames.fps).slice(0, 3).map((s) => {
      const c = {};
      for (const e of ev) { const t = evT(e); if (t >= s.T - 5000 && t < s.T && e.type !== 'key') c[e.type] = (c[e.type] || 0) + 1; }
      return { from: s.T - 5000, to: s.T, fps: s.frames.fps, scene: s.scene, events: c };
    });
  }

  // 画面の拡大・スクロール
  A.maxScale = S.length ? Math.max.apply(null, S.map((s) => (s.scale == null ? 1 : s.scale))) : null;
  A.maxScroll = S.length ? Math.max.apply(null, S.map((s) => s.scroll || 0)) : null;

  // 音
  const au = S.map((s) => s.audio).filter(Boolean);
  const lastAu = au.length ? au[au.length - 1] : null;
  const keyTaps = (run.taps || []).filter((t) => t.key != null);
  const withSnd = keyTaps.filter((t) => t.snd != null);
  // 最初に音が出たタップ（ボタン・キーを問わない）。音の解除（指を離す）を待ってから鳴るので、ここだけ長い
  const firstSnd = (run.taps || []).find((t) => t.snd != null);
  A.audio = lastAu ? {
    starts: lastAu.starts, notRunning: lastAu.notRunning, states: lastAu.states,
    // primed＝止まっている AudioContext に予約され、解除の瞬間に鳴った発音の数（正常）。engine は KG.Audio.stats() の申告（単位は声）
    primed: lastAu.primed || 0, engine: lastAu.engine || null,
    keyTaps: keyTaps.length, keyTapsWithSound: withSnd.length,
    sndP50: quantile(withSnd.map((t) => t.snd), 0.5), sndMax: withSnd.length ? Math.max.apply(null, withSnd.map((t) => t.snd)) : null,
    firstSnd: firstSnd ? { ms: firstSnd.snd, T: firstSnd.T, what: firstSnd.key != null ? `キー ${firstSnd.key}` : firstSnd.act != null ? `ボタン ${firstSnd.act}` : 'タップ' } : null,
  } : null;

  // 入力の遅れ（指が触れてから、ゲームが key イベントを積むまで）
  const L = run.inputLat || [];
  A.inputLat = L.length ? { n: L.length, p50: quantile(L, 0.5), p95: quantile(L, 0.95), max: Math.max.apply(null, L) } : null;

  // プレイごと（ゲームの result イベント1つが1プレイ）。同じ子が何回も遊んだとき、スコアや速さが回を追ってどう動くかを見る
  {
    const res = ev.filter((e) => e.type === 'result').map((e) => ({ e, T: evT(e) })).filter((x) => x.T != null).sort((a, b) => a.T - b.T);
    const cor = ev.filter((e) => e.type === 'correct');
    const numOr = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    const row = (from, to, e) => {
      const obs = O.filter((o) => o.shownT > from && o.shownT <= to);
      const mine = P.filter((p) => p.shownT > from && p.shownT <= to);
      const sol = mine.filter((p) => p.outcome === 'solved');
      const dec = mine.filter(decided);
      const c = cor.filter((x) => { const t = evT(x); return t > from && t <= to; });
      const ranked = c.filter((x) => x.rank != null);
      const first = obs.length ? obs[0].shownT : mine.length ? mine[0].shownT : null;
      const n = e && numOr(e.n) != null ? e.n : mine.length;
      const ok = e && numOr(e.ok) != null ? e.ok : null;
      return {
        T: Math.round(to), done: !!e,
        n, ok, acc: ok != null && n > 0 ? ok / n : null,                     // 正答率（ゲームの申告：ok ÷ n）
        botAcc: dec.length ? mine.filter(firstTry).length / dec.length : null,  // ボットの記録での初回正答率
        s: ranked.filter((x) => x.rank === 'S').length, ranked: ranked.length,
        sShare: ranked.length ? ranked.filter((x) => x.rank === 'S').length / ranked.length : null,
        avgMs: e && numOr(e.avgMs) != null ? e.avgMs : sol.length ? mean(sol.map((p) => p.totalMs).filter((v) => v != null)) : null,
        score: e ? numOr(e.score != null ? e.score : e.stars != null ? e.stars : e.alt) : null,
        lenMs: first != null ? Math.max(0, to - first) : null,                 // その回の1問目が出てから result まで（ボットの時計）
        sec: e ? numOr(e.sec) : null,
      };
    };
    A.plays = [];
    let from = -Infinity;
    for (const x of res) { A.plays.push(row(from, x.T, x.e)); from = x.T; }
    // 最後の result のあとに始まって、終わらなかった回（時間切れ）。ボットが1問も取り組んでいなければ行にしない
    // （ゲームBは結果の画面に次の回の1問目を出している。--plays で終わった回に、0 問の「途中」の行を付けない）
    if (res.length && P.some((p) => p.shownT > from)) A.plays.push(row(from, Math.max(run.durationMs, from + 1), null));
  }

  // 異常
  A.anomalies = {};
  for (const a of run.anomalies || []) A.anomalies[a.type] = (A.anomalies[a.type] || 0) + 1;
  // 場面が変わった直後のタップがボタンに当たり、そのまま押されてしまった回数：
  // 押した瞬間の場面（ページの中で記録）と 0.5 秒後の場面が違い、そのあいだにボットはボタンを押していない
  A.staleTapPressed = (run.anomalies || []).filter((a) => {
    if (a.type !== 'stale-tap' || a.act == null) return false;
    const T = a.tapT != null ? a.tapT : a.T;
    const before = a.at != null ? a.at : sceneAt(T + 30);
    const after = sceneAt(T + 500);
    return before != null && after != null && before !== after && !acts.some((x) => x.T > T && x.T < T + 500);
  }).length;

  // 連写：正解の1枚目が、タップの何 ms 後に撮れたか
  {
    const b0 = (run.bursts || []).filter((b) => b.label === 'correct' && b.frames.length).map((b) => b.frames[0].ms);
    A.burstFirst = b0.length ? { n: b0.length, p50: quantile(b0, 0.5), max: maxOf(b0) } : null;
  }

  // ボット自身のタイミング
  const Tm = run.timing || [];
  A.timing = Tm.length ? { n: Tm.length, mean: mean(Tm), p95abs: quantile(Tm.map(Math.abs), 0.95), maxAbs: Math.max.apply(null, Tm.map(Math.abs)), late: (run.late || []).length } : null;

  // 30秒ごとの流れ
  A.windows = [];
  const W = 30000;
  for (let from = 0; from < run.durationMs; from += W) {
    const to = from + W;
    const ps = solved.filter((p) => p.endT >= from && p.endT < to);
    const ds = dec.filter((p) => p.endT >= from && p.endT < to);
    const tiers = {};
    for (const p of ps) tiers[p.tier] = (tiers[p.tier] || 0) + 1;
    const others = {};
    for (const e of ev) { const t = evT(e); if (t >= from && t < to && !SILENT_EVENTS[e.type]) others[e.type] = (others[e.type] || 0) + 1; }
    const combos = (C.series || []).filter((c) => c[0] >= from && c[0] < to).map((c) => c[1]);
    let playMs = 0;
    for (const s of plays) playMs += Math.max(0, Math.min(to, s.to) - Math.max(from, s.from));
    A.windows.push({
      from, playMs, solved: ps.length, acc: ds.length ? ds.filter(firstTry).length / ds.length : null,
      avgMs: mean(ps.map((p) => p.totalMs).filter((v) => v != null)), tiers,
      skills: new Set(ps.map((p) => p.skill)).size, combo: combos.length ? Math.max.apply(null, combos) : null, others,
    });
  }
  // ゲーム独自の stats（レベル・ゲージ・高さ など。名前はゲームごとに自由）の推移：30秒ごとの、区間の終わりの値
  A.statSeries = {};
  const KNOWN = { n: 1, ok: 1, miss: 1, combo: 1, maxCombo: 1 };
  for (let from = 0, i = 0; from < run.durationMs; from += W, i++) {
    const inW = S.filter((x) => x.T >= from && x.T < from + W && x.stats);
    const lastS = inW.length ? inW[inW.length - 1].stats : null;
    if (!lastS) continue;
    for (const k of Object.keys(lastS)) {
      const v = lastS[k];
      if (KNOWN[k] || (typeof v !== 'number' && typeof v !== 'boolean' && typeof v !== 'string')) continue;
      (A.statSeries[k] = A.statSeries[k] || [])[i] = typeof v === 'number' ? Math.round(v * 100) / 100 : v;
    }
  }
  // 演出イベント（正解・ミス以外）が何も起きない最長の時間（遊んでいる場面の中）
  const special = ev.filter((e) => !SILENT_EVENTS[e.type]).map(evT).sort((a, b) => a - b);
  A.specialTypes = Object.keys(run.eventCounts || {}).filter((t) => !SILENT_EVENTS[t]);
  A.quiet = 0;
  for (const s of plays) {
    let last = s.from;
    for (const t of special) { if (t > s.from && t < s.to) { A.quiet = Math.max(A.quiet, t - last); last = t; } }
    A.quiet = Math.max(A.quiet, s.to - last);
  }

  // ゲームの申告との突き合わせ
  A.game = { totals: run.totals || {}, events: run.eventCounts || {} };
  A.hints = hints(run, A);
  return A;
}

// 「まず見る所」：しきい値で機械的に拾った気づき。! は不具合の疑い、・は調整の手がかり
function hints(run, A) {
  const out = [];
  const bad = (s) => out.push('! ' + s);
  const note = (s) => out.push('・' + s);
  const an = A.anomalies;
  const errs = (run.errors || []).length;
  if (run.crashed) bad('ページがクラッシュした');
  if (errs) bad(`コンソールのエラー・例外・読み込み失敗が ${errs} 件（「問題・エラー」を参照）`);
  if (Object.keys(run.hook || {}).length) bad(`フックの契約（ARCHITECTURE.md 7章）に合わない所が ${Object.keys(run.hook).length} 種類`);
  if ((A.game.events.cheat || 0) > 0) bad(`本物のタッチ以外の入力・フック以外へのアクセスをゲームが検出した（cheat イベント ${A.game.events.cheat} 回）`);
  if (an.stuck) bad(`進めなくなった問題がある（${an.stuck} 問。押すべきキーが出ない・押しても反応しない・全部打っても正解にならない）`);
  if (an.dropped) bad(`取りこぼし：打てる状態でキーを押したのに反応がなかった ${an.dropped} 回`);
  if (an['mis-hit']) bad(`ねらったキーと違う要素に当たった ${an['mis-hit']} 回（キーの上に何かが重なっている・当たり判定がずれている）`);
  if (an['unexpected-miss']) bad(`正しいキーを押したのにミスになった ${an['unexpected-miss']} 回（problem.keys と判定が食い違っている）`);
  if (an['wrong-key-accepted']) bad(`違うキーが受理された ${an['wrong-key-accepted']} 回`);
  if (an['no-confirm']) bad(`答えを全部打ったのに正解にならなかった ${an['no-confirm']} 回（problem.keys が判定より短い、など）`);
  if (an['unexpected-soft']) bad(`正しいキーを押したのに、打ち方の案内（order / unreduced / form）が出た ${an['unexpected-soft']} 回`);
  if (A.formErr.counted) bad(`分数の打ち方のまちがい（分子から・「分の」ぬけ）がミスに数えられた ${A.formErr.counted} 問（契約では form はミスにしない）`);
  if (A.deadEnd.n) note(`ちがう数字が受理されたまま行き止まりになった ${A.deadEnd.n} 問（約分前の途中に見える入力。ゲームの助けが入力を消すまで 合計 ${sec(A.deadEnd.ms)} 待った）`);
  if (run.bot && run.bot.stalls && Object.keys(run.bot.stalls).length) note(`ページから返事が来なかった問い合わせ: ${Object.keys(run.bot.stalls).map((k) => `${k} ${run.bot.stalls[k]} 回`).join(', ')}（ページの移動と重なった撮影など。記録は続けている）`);
  if (an['key-missing'] || an['key-covered']) bad(`押すべきキーが 5 秒待っても押せなかった ${(an['key-missing'] || 0) + (an['key-covered'] || 0)} 回（見えない・画面の外・他の要素に覆われている）`);
  if (an['tap-lost']) bad(`タップがページに届かなかった ${an['tap-lost']} 回`);
  if (an.zoomed) bad('画面が拡大された');
  if (an.scrolled || an.overflow) bad('画面がスクロールした（または、文書が画面より大きい）');
  if (an['text-selected']) bad('文字が選択された');
  if (an['nav-stuck']) bad('同じボタンを押し続けても場面が変わらない所がある');
  if (an['no-hook']) bad('window.__KG.state() が読めない');
  for (const scene of Object.keys(run.audits || {})) for (const i of run.audits[scene].issues) bad(`[${scene}] ${i}`);
  const pp = run.pressProbe || {};
  if (pp.after) bad(`指を離してから反応したタップが ${pp.after}/${pp.n} 回（pointerdown ではなく click で動かしている疑い）`);
  if (A.audio && A.audio.notRunning) bad(`AudioContext が止まったまま発音しようとした ${A.audio.notRunning} 回（音が鳴っていない）`);
  if (A.attempted && A.game.events.correct != null && Math.abs(A.game.events.correct - A.solved) > 1) bad(`正解の数が食い違う: ボット ${A.solved} / ゲームの correct イベント ${A.game.events.correct}`);

  if (run.outOfTime) note(`決めた時間になって、進め方が最後まで行かずに終わった（場面 ${run.outOfTime.scene}）。ゆっくりな役では ふつうに起きる。続きまで見るときは --seconds をのばすか、進め方を分けて --profile-dir で つなぐ`);
  if (an['stale-key']) {
    const m = (run.anomalies || []).filter((a) => a.type === 'stale-key' && a.result === 'miss').length;
    note(`問題が入れ替わった直後に、前の問題の答えを打ってしまった ${an['stale-key']} 回（うち ${m} 回はミスになった）。打っている最中に問題を入れ替えると、子どもには理不尽なミスになる`);
  }
  if (an['tap-blocked']) note(`入力が止まった直後に打って、無視された ${an['tap-blocked']} 回（打っている最中に accepting=false になった）`);
  if (an['stale-tap']) {
    const onAct = (run.anomalies || []).filter((a) => a.type === 'stale-tap' && a.act != null).length;
    note(`場面が変わった直後に、キーがあった場所を押した ${an['stale-tap']} 回（そこにボタンがあった ${onAct} 回、そのまま押されてしまった ${A.staleTapPressed} 回${A.staleTapPressed ? ' ← 切り替え直後の押しまちがい防止（tapGuard）が効いていない' : ''}）`);
  }
  if (an['key-late']) note(`押したいキーがまだ出ていなくて待った ${an['key-late']} 回（最長 ${sec(maxOf(A.keyWait) || 0, 2)}）`);
  if (an['nav-guess']) note(`知らない名前のボタンを当てずっぽうで押した ${an['nav-guess']} 回（--prefer か --script で道順を教えると確実）`);
  if (A.afterCorrect.length >= 5 && quantile(A.afterCorrect, 0.5) > HINTS.afterCorrectP50) note(`正解してから次の問題が出るまで 中央 ${sec(quantile(A.afterCorrect, 0.5), 2)}（契約の目安は 0.15 秒以内）`);
  if (A.playMs > 20000 && A.blocked.total / A.playMs > HINTS.blockedShare) note(`遊んでいる場面の ${pct(A.blocked.total / A.playMs)} で入力できない（内訳は「テンポ・待たされ感」）`);
  if (A.wantBlockedMax > HINTS.wantBlockedMax) note(`答えが分かっているのに打てなかった時間が、最長 ${sec(A.wantBlockedMax, 2)}`);
  for (const k of Object.keys(A.actLead)) {
    const m = quantile(A.actLead[k], 0.5);
    if (m > HINTS.retryToProblemMs && /retry|again|next|start|battle|play/.test(k)) note(`「${k}」を押してから次の問題が出るまで 中央 ${sec(m)}`);
  }
  if (A.autoRest && A.autoRest.length) bad(`待機・結果の画面で、時間で考え方が出た ${A.autoRest.length} 回（${A.autoRest.slice(0, 3).map((e) => `${e.scene} ${e.key} t=${sec(e.T)}`).join('、')}）。help.opts({ still: true }) を書いているか`);
  if (A.autoAnswer && A.autoAnswer.length && (run.persona || {}).grade > 3) bad(`小5に、時間だけで 1けた・答えが出た ${A.autoAnswer.length} 回（${A.autoAnswer.slice(0, 3).map((e) => `${e.key} 段${e.level}`).join('、')}）`);
  const V = A.variety;
  if (V.skillRun.n >= HINTS.sameSkillRun) note(`同じスキル（${V.skillRun.v}）が ${V.skillRun.n} 問続いた（t=${sec(V.skillRun.T)} まで）`);
  if (V.backToBack) note(`同じ式が2回続けて出た ${V.backToBack} 回`);
  if (A.playMs > HINTS.quietMs && A.quiet > HINTS.quietMs) note(`正解・ミス以外のイベントが ${sec(A.quiet)} のあいだ何も無い（単調かもしれない。演出を events に積んでいないだけかもしれない）`);
  if (A.rolling && A.rolling.min < HINTS.rollingMin) note(`直近10問の正答率が ${pct(A.rolling.min)} まで落ちた（${A.rolling.minAt} 問目、t=${sec(A.rolling.minT)}）。難しい問題が固まっていないか`);
  if (A.decided >= HINTS.accMinN && A.acc < HINTS.accLow) note(`初回正答率 ${pct(A.acc)}：この子には難しすぎるかもしれない（tier の配分を見る）`);
  if (A.decided >= HINTS.accMinN && A.acc > HINTS.accHigh) note(`初回正答率 ${pct(A.acc)}：この子には易しすぎるかもしれない（tier の配分を見る）`);
  if (A.attempted >= HINTS.accMinN) {
    const share = (t) => (A.tiers[t] ? A.tiers[t].n : 0) / A.attempted;
    const easy = share('sure') + share('easy');
    if (share('hard') > HINTS.hardShare) note(`hard の問題が ${pct(share('hard'))}（多い）`);
    if (easy < HINTS.easyShareLow) note(`sure＋easy の問題が ${pct(easy)}（少ない。連打で気持ちよくなる場面が足りないかもしれない）`);
    if (easy > HINTS.easyShareHigh) note(`sure＋easy の問題が ${pct(easy)}（多い。伸ばす問題が足りないかもしれない）`);
    if (A.revealed / A.attempted > HINTS.revealedShare) note(`答えが表示された問題が ${pct(A.revealed / A.attempted)}`);
    if (A.aboveGrade / A.attempted > HINTS.aboveGradeShare) note(`学年より上のスキルが ${pct(A.aboveGrade / A.attempted)}`);
  }
  if (A.timed.n >= 5 && A.timed.lost / A.timed.n > HINTS.timedLost) note(`時間の圧つきの問題の ${pct(A.timed.lost / A.timed.n)} が、解く前に消えた・入れ替わった`);
  if (A.long >= HINTS.longProblemN) note(`1問に ${HINTS.longProblemMs / 1000} 秒以上かかった問題が ${A.long} 問`);
  if (A.ranks && A.ranks.ranked >= HINTS.rankMinN) {
    const s = (A.ranks.counts.S || 0) / A.ranks.ranked;
    // 流暢の目安より遅い子（考えた時間÷目安の中央値 > 1.0）のときだけ見る。目安より速く解ける子は S が続いてよい
    if (A.ratio != null && A.ratio > HINTS.rankRatio) {
      if (s > HINTS.rankSHigh) note(`速さランク S が ${pct(s)}：考えた時間は目安の ${num(A.ratio, 2)} 倍（中央値）で流暢の目安より遅いのに、S が ${Math.round(HINTS.rankSHigh * 100)}% を超えている（本人基準の問題では 3〜4 割が設計の目安。しんそくが出やすすぎないか）`);
      else if (s < HINTS.rankSLow) note(`速さランク S が ${pct(s)}：考えた時間は目安の ${num(A.ratio, 2)} 倍（中央値）。本人基準でも S が ${Math.round(HINTS.rankSLow * 100)}% を切っている（3〜4 割が設計の目安。しんそくが出にくすぎないか）`);
    }
  }
  if (A.fps.probe && A.fps.probe.frames > 600 && A.fps.probe.long / A.fps.probe.frames > HINTS.longFrameShare) {
    const top = A.longFrames.by.filter((b) => b.over50).slice(0, 3).map((b) => `${b.what}×${b.over50}`).join(' ');
    note(`50ms を超えるフレームが ${A.fps.probe.long} 回（直前にあったこと: ${top || '-'}）`);
  }
  return out;
}

function summarize(run, A) {
  const L = [];
  const P = run.persona || {};
  L.push('=== プレイテスト結果 ===');
  L.push(`URL: ${run.url}`);
  L.push(`ゲーム: ${run.game || '(不明)'}   プレイヤー: ${run.player || '-'}   ペルソナ: ${P.id || '-'}${P.label ? '（' + P.label + '）' : ''} seed=${P.seed == null ? '-' : P.seed}`);
  L.push(`画面: ${run.viewport.name} ${run.viewport.width}×${run.viewport.height} dpr${run.viewport.dpr}   開始: ${run.startedAt}${run.dayOffset ? `   日付ずらし: +${run.dayOffset}日` : ''}`);
  const sc = Object.keys(A.sceneMs).sort((a, b) => A.sceneMs[b] - A.sceneMs[a]).map((k) => `${k} ${sec(A.sceneMs[k])}`).join(' / ');
  L.push(`時間: 合計 ${sec(A.totalMs)}（${sc || '記録なし'}）   問題が出た場面: ${A.playScenes.join(', ') || '(なし)'}（${sec(A.playMs)}、${A.playCount} 回）`);
  if (run.script) L.push(`進め方: ${run.script}`);

  L.push('');
  L.push('--- まず見る所（しきい値で機械的に拾った気づき。! は不具合の疑い、・は調整の手がかり）---');
  if (!A.hints.length) L.push('(なし)');
  for (const h of A.hints) L.push(h);

  L.push('');
  L.push('--- 計算 ---');
  if (A.attempted) {
    const oc = Object.keys(A.outcomes).filter((k) => k !== 'solved').map((k) => `${OUTCOME[k] || k} ${A.outcomes[k]}`).join(', ');
    L.push(`出た問題 ${A.shown} / 取り組んだ ${A.attempted} / 解いた ${A.solved}${oc ? `（${oc}）` : ''}   1分あたり ${num(A.perMin)} 問（問題が出た場面の時間あたり）`);
    if (A.byScene.length > 1) L.push(`  場面ごと: ${A.byScene.map((b) => `${b.scene} ${sec(b.ms)} で ${b.solved} 問（1分あたり ${num(b.ms > 0 ? b.solved / (b.ms / 60000) : null)}）`).join('  ')}   ※問題は「出た時の場面」で数える`);
    const mk = Object.keys(A.missKinds).map((k) => `${MISS[k] || k} ${A.missKinds[k]}`).join(', ');
    L.push(`初回正答率 ${pct(A.acc)}（${A.firstTry}/${A.decided}。分母は答えを出した問題${A.missedUnsolved ? `＝解いた ${A.solved}＋ミスしたまま終わった ${A.missedUnsolved}` : ''}）  ミス ${A.misses} 回${mk ? `（${mk}）` : ''}  答えが表示された問題 ${A.revealed}  よそ見 ${A.distracted}`);
    if (A.help.used || A.help.press || A.help.erases) {
      const H = A.help;
      L.push(`助けの段: 見た問題 ${H.used}（${pct(H.used / A.attempted)}。考え方まで ${H.idea} / 1けたまで ${H.digit} / 答えまで ${H.copy}）  ヒントボタン ${H.press} 回（${H.pressN} 問）  きっかけ: ${Object.keys(H.by).map((k) => `${HELP_BY[k]} ${H.by[k]}`).join('・')}`);
      L.push(`  そのうち、自分で解けた ${pct(H.done ? H.ownSolved / H.done : null)}（${H.ownSolved}/${H.done}）  答えを写した ${pct(A.solved ? H.copy / A.solved : null)}（解いた問題ぜんぶの中で。${H.copy}/${A.solved}）  わくを たたいて消した ${H.erases} 回（消し方の案内 ${H.tell} 回）`);
    }
    L.push(`数え方: 一発 ${A.how.one}（うち 時間で考え方が出ていた ${A.autoClean}） / 自分で直した ${A.how.self} / 考え方を見て ${A.how.seen} / 写した ${A.how.copy}${A.echo.n ? `  直した式を残した ${A.echo.n} 回（直した ${A.echo.fixed}・写した ${A.echo.copied}。残すはずの問題 ${A.echo.due}）` : ''}${A.askSeen ? `  「いっしょに やる？」が出た ${A.askSeen} 問` : ''}`);
    if (A.blind.n) L.push(`本番（最後に「決定」で判定）: ${A.blind.n} 問  一発で合った ${A.blind.ok}（${pct(A.blind.ok / A.blind.n)}）  見直して直した ${A.blind.edited}（うち正解になった ${A.blind.saved}）  約分わすれ ${A.blind.unreduced}`);
    if (A.forks.n || A.forks.dead) L.push(`分かれ道: ${A.forks.n} 回（むずかしい ${A.forks.hard} / やさしい ${A.forks.n - A.forks.hard}）  選ぶまで 平均 ${sec(A.forks.waitMs)}${A.forks.dead ? `  押しても選べなかった ${A.forks.dead} 回` : ''}`);
    if (A.weak || A.kin) L.push(`弱点枠 ${A.weak} 問   前にまちがえた式の類題 ${A.kin} 問`);
    if (A.softMisses) L.push(`  ほかに、違うキーを押したがゲームがミスに数えなかったもの ${A.softMisses} 回（一の位から打った・約分前・分数の打ち方）`);
    if (A.formErr.forgiven + A.formErr.counted) L.push(`  分数の打ち方をまちがえた ${A.formErr.forgiven + A.formErr.counted} 問（分子から打った ${A.formErr.numFirst} / 「分の」を押し忘れた ${A.formErr.noSlash}）: ミスにされなかった ${A.formErr.forgiven} / ミスにされた ${A.formErr.counted}（契約では、打ち方のまちがい＝form はミスにしない）`);
    if (A.onesFirst.forgiven + A.onesFirst.counted) L.push(`  一の位から打ち始めた ${A.onesFirst.forgiven + A.onesFirst.counted} 問: ミスにされなかった ${A.onesFirst.forgiven} / ミスにされた ${A.onesFirst.counted}（契約では、2けた以上の整数で1問に1回まではミスにしない）`);
    L.push(`1問の時間: 平均 ${sec(A.time.mean)}  中央 ${sec(A.time.p50)}  p90 ${sec(A.time.p90)}  最長 ${sec(A.time.max)}   （初回正解のみ: 考える ${sec(A.thinkMean)} + 打つ ${sec(A.typeMean)}。考えた時間は目安の ${num(A.ratio, 2)} 倍（中央値））`);
    L.push('  tier     問題数        初回正答   1問の平均  考えた時間÷目安（中央値。ペルソナの係数に近いはず）');
    const order = TIERS.concat(Object.keys(A.tiers).filter((t) => TIERS.indexOf(t) < 0));
    for (const t of order) {
      const x = A.tiers[t];
      if (!x) continue;
      L.push(`  ${String(t).padEnd(6)} ${String(x.n).padStart(3)} 問 (${pct(x.n / A.attempted).padStart(4)})  ${pct(x.decided ? x.first / x.decided : null).padStart(4)} (${x.first}/${x.decided})  ${sec(mean(x.ms)).padStart(6)}   ${num(quantile(x.ratio, 0.5), 2)}`);
    }
    if (A.timed.n) L.push(`時間の圧つき(timed) ${A.timed.n} 問: 解いた ${A.timed.solved}（初回正答 ${A.timed.first}）  解く前に消えた・入れ替わった ${A.timed.lost}`);
    L.push(`復習(review) ${A.review} 問   学年より上のスキル ${A.aboveGrade} 問   目安時間の出どころ: ${Object.keys(A.targetSrc).map((k) => `${k === 'skills' ? 'KG.Learn.SKILLS' : '推定'} ${A.targetSrc[k]}`).join(', ')}`);
    const sk = Object.keys(A.skills).sort((a, b) => A.skills[b].n - A.skills[a].n).slice(0, 12);
    if (sk.length) {
      L.push('スキル別（多い順）:');
      for (const k of sk) {
        const s = A.skills[k];
        L.push(`  ${k.padEnd(14)} ${String(s.n).padStart(3)} 問${s.grade != null ? ` 小${s.grade}` : ''}  初回正答 ${pct(s.decided ? s.first / s.decided : null).padStart(4)}  平均 ${sec(mean(s.ms))}  [${Object.keys(s.tiers).map((t) => `${t}:${s.tiers[t]}`).join(' ')}]`);
      }
    }
    if (A.reask.length) {
      const txt = A.reask.slice(0, 12).map((r) => `${r.key}→${r.gap != null ? r.gap + '問後' : `出ず(残り${r.left}問)`}`).join('  ');
      L.push(`ミスした問題の再出題: ${txt}${A.reask.length > 12 ? ' …' : ''}`);
    }
  } else {
    L.push(`ボットは問題を解いていない（出た問題 ${A.shown}）`);
  }
  const gt = A.game.totals;
  L.push(`ゲームの申告: stats 累計 ${Object.keys(gt).length ? Object.keys(gt).map((k) => `${k}=${gt[k]}`).join(' ') : '(なし)'}   events: ${Object.keys(A.game.events).map((k) => `${k} ${A.game.events[k]}`).join(', ') || '(なし)'}`);

  const results = (run.events || []).filter((e) => e.type === 'result').slice(0, 6);
  for (const e of results) {
    const c = Object.assign({}, e); delete c._T; delete c._t; delete c.t; delete c.type;
    L.push(`  result イベント [t=${sec(evT(e))}]: ${JSON.stringify(c).slice(0, 300)}`);
  }

  L.push('');
  L.push('--- 手ごたえ・単調さ ---');
  {
    const S = A.streaks;
    const h = S.hist;
    L.push(`連続正解（初回で正解が続いた長さ。ボットの記録）: 最長 ${S.max}  中央 ${num(S.p50, 0)}  ${S.list.length} 回   分布 1問:${h['1']}  2-3:${h['2-3']}  4-6:${h['4-6']}  7-10:${h['7-10']}  11-20:${h['11-20']}  21以上:${h['21+']}`);
    if (A.combo.fromGame) {
      const st = A.combo.streaks;
      L.push(`ゲームの combo: 最大 ${A.combo.max}   途切れるまでの長さ: ${st.length ? `${st.length} 回（中央 ${num(quantile(st, 0.5), 0)}、${st.slice(0, 20).join(' ')}${st.length > 20 ? ' …' : ''}）` : '-'}`);
    } else {
      L.push('ゲームの combo: stats.combo が無い（ゲームの連続の数え方を見たいなら stats.combo を入れる）');
    }
    if (A.rolling) L.push(`直近10問の正答率の推移（5問おき、%）: ${A.rolling.series.join(' ')}   最低 ${pct(A.rolling.min)}（${A.rolling.minAt} 問目、t=${sec(A.rolling.minT)}）  ${Math.round(HINTS.rollingMin * 100)}% を切った区間 ${A.rolling.below}`);
    else L.push('直近10問の正答率の推移: 答えを出した問題が 10 問に満たない');
    const V = A.variety;
    if (V.n) {
      L.push(`同じものが続いた最長: スキル ${V.skillRun.n} 問（${V.skillRun.v}、t=${sec(V.skillRun.T)} まで）  tier ${V.tierRun.n} 問（${V.tierRun.v}）  答えのけた数 ${V.lenRun.n} 問（${V.lenRun.v} けた）`);
      L.push(`式の種類: ${V.distinctKeys} 種類 / ${V.n} 問（スキル ${V.distinctSkills} 種類）  同じ式が続けて出た ${V.backToBack} 回  直前4問の中に同じ式があった ${V.withinFour} 回`);
    }
    if (A.ranks) {
      const c = A.ranks.counts;
      const r = A.ranks.ranked;
      L.push(`速さランク（ゲームの correct イベントの rank）: ${['S', 'A', 'B'].map((k) => `${k} ${c[k] || 0}（${pct(r ? (c[k] || 0) / r : null)}）`).join('  ')}  ランクなし ${c['-'] || 0}${Object.keys(c).filter((k) => ['S', 'A', 'B', '-'].indexOf(k) < 0).map((k) => `  ${k} ${c[k]}`).join('')}   （設計の目安：流暢の目安より遅い問題では S が 3〜4 割。目安より速く解ける問題は S が続いてよい）`);
    } else if (A.game.events.correct) {
      L.push('速さランク: ゲームが correct イベントに rank を積んでいない（積めば S/A/B の割合がここに出る）');
    }
    const b = A.ratioDist;
    if (A.firstTry) L.push(`考えた時間÷目安 の分布（初回正解のみ）: ≤0.7:${b['≤0.7']}  ≤1.0:${b['≤1.0']}  ≤1.6:${b['≤1.6']}  ≤2.2:${b['≤2.2']}  2.2超:${b['>2.2']}   （1.0 以下＝流暢の目安より速い。2.2 超＝覚えて即答したい型なら復習に入る遅さ）`);
    if (A.specialTypes.length) L.push(`正解・ミス以外のイベント（${A.specialTypes.join(', ')}）が何も起きない最長の時間: ${sec(A.quiet)}`);
    else L.push('正解・ミス以外のイベントをゲームが積んでいない（レベルアップなどの演出があるなら events に積むと流れを追える）');
  }

  L.push('');
  L.push('--- テンポ・待たされ感 ---');
  if (A.firstProblemMs != null) L.push(`ページを開いてから最初の問題が出るまで: ${sec(A.firstProblemMs)}   問題が出る場面に入ってから最初の問題まで: ${A.playLead.map((v) => sec(v, 2)).slice(0, 8).join(' ')}`);
  const al = Object.keys(A.actLead);
  if (al.length) L.push(`ボタンを押してから次の問題が出るまで: ${al.map((k) => `${k} 中央 ${sec(quantile(A.actLead[k], 0.5), 2)}（${A.actLead[k].length} 回、最長 ${sec(maxOf(A.actLead[k]), 2)}）`).join('  ')}`);
  const dw = Object.keys(A.dwell);
  if (dw.length) L.push(`問題が出ない場面にいた時間（1回あたり）: ${dw.map((k) => `${k} 中央 ${sec(quantile(A.dwell[k], 0.5))}（${A.dwell[k].length} 回、最長 ${sec(maxOf(A.dwell[k]))}）`).join('  ')}   ※既定の進め方では結果を読まずに次へ進むので、実際の子より短い`);
  if (A.intervals.length) L.push(`問題が出てから次が出るまで: p10 ${sec(quantile(A.intervals, 0.1))}  p50 ${sec(quantile(A.intervals, 0.5))}  p90 ${sec(quantile(A.intervals, 0.9))}  最長 ${sec(Math.max.apply(null, A.intervals))}`);
  if (A.afterCorrect.length) L.push(`正解してから次の問題が出るまで（契約の目安は 0.15 秒以内）: p50 ${sec(quantile(A.afterCorrect, 0.5), 2)}  p90 ${sec(quantile(A.afterCorrect, 0.9), 2)}  最長 ${sec(Math.max.apply(null, A.afterCorrect), 2)}`);
  L.push(`入力できない時間（遊んでいる場面の中で、問題が無い・打てない時間）: 合計 ${sec(A.blocked.total)}（${pct(A.playMs ? A.blocked.total / A.playMs : null)}）  ${A.blocked.n} 回  中央 ${sec(A.blocked.p50, 2)}  最長 ${sec(A.blocked.max, 2)}  1秒以上 ${A.blocked.over1s} 回`);
  for (const b of A.blockedBy) L.push(`    ${b.cause.padEnd(14)} ${String(b.n).padStart(3)} 回  合計 ${sec(b.total).padStart(6)}  中央 ${sec(b.p50, 2)}  最長 ${sec(b.max, 2)}`);
  if (A.attempted) L.push(`  うち「答えが分かっているのに打てなかった」: 合計 ${sec(A.wantBlocked)}  最長 ${sec(A.wantBlockedMax, 2)}`);
  if (A.keyWait.length) L.push(`  押したいキーが出てくるのを待った: ${A.keyWait.length} 問  中央 ${sec(quantile(A.keyWait, 0.5), 2)}  最長 ${sec(maxOf(A.keyWait), 2)}`);
  L.push('30秒ごと:   解いた  正答  平均    tier(s/e/c/h)  スキル数  コンボ  その他のイベント');
  for (const w of A.windows) {
    const t = w.tiers;
    const oth = Object.keys(w.others).map((k) => `${k}×${w.others[k]}`).join(' ');
    L.push(`  ${String(w.from / 1000).padStart(4)}s〜  ${String(w.solved).padStart(4)}  ${pct(w.acc).padStart(4)}  ${sec(w.avgMs).padStart(5)}   ${String(t.sure || 0).padStart(2)}/${String(t.easy || 0).padStart(2)}/${String(t.core || 0).padStart(2)}/${String(t.hard || 0).padStart(2)}     ${String(w.skills).padStart(3)}     ${String(w.combo == null ? '-' : w.combo).padStart(3)}   ${oth}${w.playMs < 1000 ? '(問題の出る場面なし)' : ''}`);
  }
  const sk = Object.keys(A.statSeries).slice(0, 10);
  if (sk.length) {
    L.push('ゲームの stats の推移（30秒ごと、区間の終わりの値）:');
    for (const k of sk) L.push(`  ${k.padEnd(12)} ${Array.from(A.statSeries[k], (v) => (v == null ? '-' : String(v))).join(' → ')}`);
  }

  L.push('');
  L.push('--- 操作 ---');
  const an = A.anomalies;
  L.push(`タップ ${run.bot.taps} 回${run.bot.rollovers ? `（うち重ね押し ${run.bot.rollovers}）` : ''}   取りこぼし（打てる状態で押したのに反応なし） ${an.dropped || 0}   ねらいと違う要素に当たった ${an['mis-hit'] || 0}   覆われたキー ${an['key-covered'] || 0}   キーが無い ${an['key-missing'] || 0}`);
  L.push(`直前の変化に間に合わなかったタップ: 入れ替わった問題に打った ${an['stale-key'] || 0}   入力が止まった直後に打った ${an['tap-blocked'] || 0}   場面が変わった直後に押した ${an['stale-tap'] || 0}   （ボットは押す 0.13 秒前までの画面を見て押す。子どもも同じで、直前の変化には反応できない）`);
  const pp = run.pressProbe || { n: 0 };
  if (pp.n) L.push(`押した瞬間の反応（指を離す前に反応したか）: ${pp.before}/${pp.n}${pp.after ? `  ← ${pp.after} 回は離してから反応（click で動かしている疑い）` : ''}`);
  if (A.inputLat) L.push(`指が触れてからゲームが処理するまで: 中央 ${num(A.inputLat.p50)}ms  p95 ${num(A.inputLat.p95)}ms  最大 ${num(A.inputLat.max)}ms（${A.inputLat.n} 回）`);
  for (const scene of Object.keys(run.audits || {})) {
    const a = run.audits[scene];
    const k = a.keys ? `キー ${a.keys.n} 個 最小 ${a.keys.minW}×${a.keys.minH}px  押しても反応しない所 ${a.keys.deadPct == null ? '-' : a.keys.deadPct + '%'}（テンキー全体 ${Math.round(a.keys.box.w)}×${Math.round(a.keys.box.h)} @${Math.round(a.keys.box.x)},${Math.round(a.keys.box.y)}）` : 'キーなし';
    const b = a.acts.length ? `ボタン: ${a.acts.map((x) => `${x.name} ${x.w}×${x.h}`).join(', ')}` : 'ボタンなし';
    L.push(`  [${scene}] ${k}  ${b}`);
    for (const i of a.issues) L.push(`    ! ${i}`);
  }
  L.push(`拡大: ${A.maxScale == null ? '-' : (Math.abs(A.maxScale - 1) < 0.01 ? '起きていない' : `起きた（scale ${A.maxScale}）`)}   スクロール: ${A.maxScroll == null ? '-' : (A.maxScroll <= 1 ? '起きていない' : `起きた（${A.maxScroll}px）`)}${run.env && run.env.viewport ? `   viewport: ${run.env.viewport}` : ''}`);
  if (run.acts && run.acts.length) L.push(`押したボタン: ${run.acts.map((a) => `${a.name}@${a.scene}`).join(' → ')}`);

  L.push('');
  L.push('--- 性能（ヘッドレス Chromium のソフトウェア描画での値。実機の代わりにはならない。相対比較用）---');
  if (A.fps.game) L.push(`fps（ゲームの申告 __KG.perf）: 平均 ${num(A.fps.game.avg)}  最小 ${num(A.fps.game.min)}`);
  if (A.fps.probe) L.push(`fps（ボットが rAF で計測、問題が出た場面）: 平均 ${num(A.fps.probe.avg)}  5秒区間の最小 ${num(A.fps.probe.min)}  最長フレーム ${num(A.fps.probe.worstMs)}ms  34ms超 ${A.fps.probe.over} 回  50ms超 ${A.fps.probe.long} 回（${A.fps.probe.frames} フレーム中）`);
  if (!A.fps.game && !A.fps.probe) L.push('記録なし');
  if (A.longFrames.n) {
    L.push(`34ms を超えたフレーム ${A.longFrames.n} 回（全場面。うち 50ms 超 ${A.longFrames.over50}）の直前 0.15 秒にあったこと: ${A.longFrames.by.slice(0, 8).map((b) => `${b.what}×${b.n}（最長 ${num(b.max, 0)}ms）`).join('  ')}`);
    L.push(`  長い順: ${A.longFrames.worst.map((f) => `t=${sec(f.T, 2)} ${num(f.ms, 0)}ms ${f.scene || ''}/${f.what}${f.shot && f.what[0] !== '(' ? '(撮影と重なる)' : ''}`).join('  ')}`);
  }
  for (const w of A.slowWindows) L.push(`  fps が低かった区間: t=${sec(w.from, 0)}〜${sec(w.to, 0)} ${num(w.fps)}fps（${w.scene}）  その間のイベント: ${Object.keys(w.events).map((k) => `${k}×${w.events[k]}`).join(' ') || '-'}`);

  if (A.plays && A.plays.length) {
    L.push('');
    L.push('--- プレイごと（ゲームの result イベントから） ---');
    for (const line of playsTable(A.plays).split('\n')) if (line) L.push(line);
  }

  L.push('');
  L.push('--- 音 ---');
  if (A.audio) {
    const s = A.audio;
    L.push(`AudioContext: ${s.states.length ? s.states.join(', ') : '作られていない'}   発音 ${s.starts} 回${s.notRunning ? `  ! うち ${s.notRunning} 回は AudioContext が止まったまま（鳴っていない）` : ''}`);
    L.push(`  解除の瞬間に鳴った数（primed）: ${s.primed} 回（止まっている AudioContext に予約しておき、指を離して音が解除された瞬間に鳴った発音。正常で、「止まったまま」には数えない）${s.engine ? `   KG.Audio の申告: 予約 ${s.engine.primed} 声 / 捨てた ${s.engine.purged} 声` : ''}`);
    if (s.keyTaps) L.push(`キーを押して 0.5 秒以内に音を出した割合: ${pct(s.keyTapsWithSound / s.keyTaps)}（${s.keyTapsWithSound}/${s.keyTaps}）  押してから発音まで: 中央 ${num(s.sndP50)}ms  最大 ${num(s.sndMax)}ms`);
    if (s.firstSnd) L.push(`  最初に音が出たタップ（t=${sec(s.firstSnd.T)}、${s.firstSnd.what}）: 押してから ${num(s.firstSnd.ms)}ms   ※最初のタップの発音までの時間は、音の解除待ち（指が離れるまで）を含むので長く出る。2回目からが、ふだんの遅れ`);
  } else {
    L.push('記録なし');
  }

  L.push('');
  L.push('--- 撮影 ---');
  L.push(`定期撮影 ${run.shots ? run.shots.length : 0} 枚（shots/）   連写 ${run.bursts ? run.bursts.length : 0} 回（bursts/）   録画: ${run.video ? `${run.video.file}（${num(run.video.duration)}秒）` : 'なし'}`);
  if (A.burstFirst) L.push(`正解の連写の1枚目が撮れたのは、タップが届いてから: 中央 +${num(A.burstFirst.p50, 0)}ms  最大 +${num(A.burstFirst.max, 0)}ms（${A.burstFirst.n} 回。画像のラベルは実測値）`);
  for (const s of run.sheets || []) L.push(`  ${s.file}   … ${s.what}`);

  L.push('');
  L.push('--- 問題・エラー ---');
  const issues = [];
  for (const k of Object.keys(run.hook || {})) issues.push(`フックの契約: ${k}（${run.hook[k]} 回）`);
  if (run.evLost) issues.push(`events の読み落としの可能性（${run.evLost} 回）`);
  if (run.crashed) issues.push('ページがクラッシュした');
  const g = A.game.events;
  if (A.attempted && g.correct != null && Math.abs(g.correct - A.solved) > 1) issues.push(`正解の数が食い違う: ボット ${A.solved} / ゲームの correct イベント ${g.correct}`);
  for (const t of Object.keys(an)) {
    const ex = (run.anomalies || []).filter((a) => a.type === t).slice(0, 3).map((a) => { const c = Object.assign({}, a); delete c.type; return JSON.stringify(c); });
    issues.push(`${ANOMALY[t] || t} ×${an[t]}  例: ${ex.join(' ')}`);
  }
  const errs = run.errors || [];
  const seen = {};
  for (const e of errs) { const k = e.kind + ': ' + e.text; seen[k] = seen[k] || { n: 0, e }; seen[k].n++; }
  for (const k of Object.keys(seen).slice(0, 30)) issues.push(`${k.slice(0, 300)}${seen[k].n > 1 ? `（×${seen[k].n}）` : ''}${seen[k].e.at ? ` @${seen[k].e.at}` : ''}  [t=${sec(seen[k].e.T)} ${seen[k].e.scene || ''}]`);
  if (!issues.length) L.push('(なし)');
  for (const i of issues) L.push(`! ${i}`);

  L.push('');
  L.push('--- ボット自身 ---');
  if (A.timing) L.push(`タップの時刻の誤差（予定との差）: 平均 ${num(A.timing.mean)}ms  95% が ±${num(A.timing.p95abs)}ms 以内  最大 ${num(A.timing.maxAbs)}ms（${A.timing.n} 回。ほかに予定に間に合わなかった ${A.timing.late} 回）`);
  const tl = run.tapLat || [];
  L.push(`タップを出してからページに届くまで: ${tl.length ? `中央 ${num(quantile(tl, 0.5))}ms  p95 ${num(quantile(tl, 0.95))}ms` : `${num(run.bot.tapLatMs)}ms`}   状態の読み取り往復 平均 ${num(run.bot.pollRttMs, 2)}ms`);
  if (A.timing && (A.timing.p95abs > 50 || (tl.length && quantile(tl, 0.95) > 60))) L.push('  ! ボットのタイミングが乱れている（同時に走らせすぎ／録画が重い／ゲームの描画がヘッドレスでは重すぎる）。この回の時間・fps の数字は割り引いて見ること');
  return L.join('\n') + '\n';
}

const OUTCOME = { ready: 'よーい（計りはじめた）', replaced: '途中で入れ替わった', gone: '消えた', left: '場面が変わった', stuck: '進めなくなった', open: '未完' };
const MISS = { wrong: '誤答', unreduced: '約分わすれ', slip: '打ち間違い', order: '一の位から打った', form: '分数の打ち方', unexpected: '想定外', soft: '数えないミス', stale: '入れ替わった直後に前の答えを打った' };

/**
 * プレイごとの表（analysis.plays）。1行が1プレイ＝ゲームの result イベント1つ。最後の「途中」は、終わらなかった回。
 * opts.session：何回も遊ぶ実行（--sessions）で、回（session）の列を付ける
 */
function playsTable(rows, opts) {
  const o = opts || {};
  const L = [];
  L.push(`${o.session ? ' 回 ' : ''}プレイ  問題数  正答率          S の割合        1問の秒数   スコア   その回の長さ`);
  let k = 0, sess = null;
  rows.forEach((r) => {
    if (r.session !== sess) { sess = r.session; k = 0; }   // プレイの番号は、回（session）ごとに 1 から
    if (r.done) k++;
    const acc = r.acc != null ? `${pct(r.acc)}（${r.ok}/${r.n}）` : r.botAcc != null ? `${pct(r.botAcc)}（ボット）` : '-';
    const sr = r.ranked ? `${pct(r.sShare)}（${r.s}/${r.ranked}）` : '-';
    L.push(`${o.session ? String(r.session).padStart(3) + ' ' : ''}${(r.done ? '#' + k : '途中').padStart(5)}  ${String(r.n).padStart(5)}  ${acc.padEnd(14)}  ${sr.padEnd(14)}  ${(r.avgMs != null ? sec(r.avgMs, 2) : '-').padStart(8)}  ${String(r.score != null ? r.score : '-').padStart(7)}   ${(r.lenMs != null ? sec(r.lenMs) : '-').padStart(7)}`);
  });
  L.push('  （正答率・1問の秒数・スコアはゲームの申告＝result の ok÷n・avgMs・score（無ければ stars / alt）。S の割合は、その回の correct イベントの rank。長さは、その回の1問目が出てから result まで）');
  return L.join('\n') + '\n';
}
const ANOMALY = {
  dropped: '取りこぼし（押したのに反応なし）', 'mis-hit': 'ねらいと違う要素に当たった', 'tap-lost': 'タップが届かなかった',
  'key-missing': '押すべきキーが画面に無い', 'key-covered': 'キーが他の要素に覆われている', 'key-late': '押したいキーが出てくるのを待った',
  'unexpected-miss': '正しいキーを押したのにミスになった', 'no-confirm': '全部打ったのに正解にならない', stuck: '進めなくなった',
  'unexpected-soft': '正しいキーを押したのに打ち方の案内が出た', 'dead-end': 'ちがう数字が受理されたまま行き止まり（約分前の途中に見える入力）',
  'wrong-key-accepted': '違うキーが受理された', 'no-keys': 'problem.keys が空', zoomed: '画面が拡大された', scrolled: '画面がスクロールした',
  overflow: '文書が画面より大きい（スクロールできてしまう）', 'text-selected': '文字が選択された', 'no-hook': 'フックが読めない',
  'stale-key': '入れ替わった直後の問題に、前の答えを打った', 'tap-blocked': '入力が止まった直後に打って無視された', 'stale-tap': '場面が変わった直後に、キーがあった場所を押した',
  'fork-dead': '分かれ道を押しても選べなかった', 'fork-no-place': '分かれ道の場所（x, y）が無い', 'blind-mismatch': '本番の判定が、打った答えと合わない',
  'how-mismatch': 'ゲームの数え方（一発・自分で直した・考え方を見て・写した）が、押した記録と合わない',
  'nav-guess': '知らない名前のボタンを試した', 'nav-back': '行き止まりで「もどる」を押した', 'nav-blind-tap': '押せるものが無いので画面の真ん中を押した', 'nav-stuck': '同じボタンを押しても進まない',
};

const HOW = { one: '一発', self: '自分で直した', seen: '考え方を見て', copy: '写した' };

/** 問題ごとの一覧（1問1行）。単調さ・難しさの並びを目で追う用 */
function problemsTable(run) {
  const L = ['  #    t(s)  場面      tier   スキル           式                     計画   考えた   全部   ミス  結果      メモ'];
  const cor = (run.events || []).filter((e) => e.type === 'correct');
  let ci = 0;
  (run.problems || []).forEach((p, i) => {
    let rank = '';
    if (p.outcome === 'solved') { while (ci < cor.length && cor[ci].key !== undefined && cor[ci].key !== p.key) ci++; if (ci < cor.length && cor[ci].rank != null) rank = `rank ${cor[ci].rank}`; ci++; }
    const memo = [rank, p.review ? '復習' : '', p.weak ? '弱点枠' : '', p.kin ? '類題' : '', p.blind ? `本番${p.edits ? `・見直し${p.edits}` : ''}` : '', p.help ? `助け${p.help}${HELP_LV[p.help]}(${(p.helpBy || []).map((b) => HELP_BY[b.split(':')[1]] || b).join('→')})` : '', p.hintPress ? `ヒント押し${p.hintPress}` : '', p.how && p.how !== 'one' ? HOW[p.how] : p.how === 'one' && p.help ? '一発（押していない）' : '', p.askSeen ? 'やる？' : '', p.erases ? `わく消し${p.erases}` : '', p.revealed ? '答え表示' : '', p.distractMs ? 'よそ見' : '', p.blockedMs > 50 ? `待ち${p.blockedMs}ms` : '', p.keyWaitMs ? `キー待ち${p.keyWaitMs}ms` : '',
      p.softMisses ? `数えないミス${p.softMisses}` : '', p.staleTaps ? '入れ替わりに打鍵' : '', p.blockedTaps ? `無視${p.blockedTaps}` : '', p.drops ? `取りこぼし${p.drops}` : '', p.gradeGap ? `学年+${p.gradeGap}` : '', p.timed ? 'timed' : ''].filter(Boolean).join(' ');
    L.push(`${String(i + 1).padStart(3)} ${(p.shownT / 1000).toFixed(1).padStart(7)}  ${String(p.scene || '').padEnd(8)}  ${String(p.tier || '').padEnd(5)}  ${String(p.skill || '').padEnd(15)}  ${String(p.text || p.key || '').padEnd(20)}  ${String(p.planThinkMs).padStart(6)}  ${String(p.thinkMs == null ? '-' : p.thinkMs).padStart(6)}  ${String(p.totalMs == null ? '-' : p.totalMs).padStart(6)}  ${String(p.misses).padStart(3)}${(p.missKinds || []).length ? ':' + p.missKinds.map((k) => k[0]).join('') : ''}   ${String(OUTCOME[p.outcome] || (p.outcome === 'solved' ? '正解' : p.outcome || '')).padEnd(8)}  ${memo}`);
  });
  return L.join('\n') + '\n';
}

/** 起きたことを時刻順に（場面・ボタン・問題・正解/ミス・その他のイベント・異常・エラー・長いフレーム）。キー1つずつは載せない */
function timeline(run) {
  const E = [];
  const add = (T, text) => { if (T != null && !isNaN(T)) E.push([T, text]); };
  for (const s of run.scenes || []) add(s.from, `== 場面 ${s.scene}`);
  for (const a of run.acts || []) add(a.T, `   ボタン「${a.name}」を押した（${a.text || ''}）`);
  for (const o of run.observed || []) add(o.shownT, `   問題 ${o.text || o.key}  [${o.tier}/${o.skill}${o.review ? ' 復習' : ''}${o.timed ? ' timed' : ''}]`);
  for (const p of run.problems || []) {
    for (const t of p.missT || []) add(t, `     ミス（${p.key}）`);
    if (p.outcome === 'solved') add(p.endT, `     正解 ${p.key}  ${p.totalMs}ms${p.misses ? `（ミス ${p.misses}）` : ''}`);
    else if (p.outcome && p.endT != null) add(p.endT, `     ${OUTCOME[p.outcome] || p.outcome}（${p.key}）`);
  }
  for (const e of run.events || []) {
    if (e.type === 'help') { add(evT(e), `     助け ${e.level}：${HELP_LV[e.level] || ''}${e.level === 1 && e.lines > 1 ? ` ${e.line}/${e.lines}行目` : ''}（${HELP_BY[e.by] || e.by}。${e.key}）`); continue; }
    if (e.type === 'erase') { add(evT(e), `     わくを たたいて消した（${e.key}）`); continue; }
    if (e.type === 'tell') { add(evT(e), `     「わくを押すと消せる」の案内（${e.key}）`); continue; }
    if (e.type === 'echo') { add(evT(e), `     直した式を残した（${e.key}。${e.kind === 'copied' ? '写した' : '直した'}）`); continue; }
    if (SILENT_EVENTS[e.type] && e.type !== 'cheat') continue;
    const c = Object.assign({}, e); delete c._T; delete c._t; delete c.t; delete c.type;
    add(evT(e), `   * ${e.type} ${JSON.stringify(c).slice(0, 160)}`);
  }
  for (const a of run.anomalies || []) { const c = Object.assign({}, a); delete c.T; delete c.type; delete c.scene; add(a.T, `   ! ${ANOMALY[a.type] || a.type} ${JSON.stringify(c).slice(0, 200)}`); }
  for (const e of run.errors || []) add(e.T, `   ✗ ${e.kind}: ${e.text.slice(0, 200)}`);
  for (const f of run.longFrames || []) if (f.ms > 50) add(f.T, `   ~ 長いフレーム ${Math.round(f.ms)}ms`);
  for (const b of run.bursts || []) add(b.T0, `   (連写 #${b.n} ${b.label}${b.sheet ? ' → ' + b.sheet : ''})`);
  E.sort((a, b) => a[0] - b[0]);
  return E.map((e) => `${(e[0] / 1000).toFixed(2).padStart(8)}  ${e[1]}`).join('\n') + '\n';
}

/**
 * 結果を集計し、out があれば run.json・summary.txt・problems.txt・timeline.txt を書く。
 * @returns {{ analysis:object, text:string, files:{json:string, text:string}|null }}
 */
function report(run, opts) {
  const o = opts || {};
  const analysis = analyze(run);
  const text = summarize(run, analysis);
  let files = null;
  const out = o.out || run.out;
  if (out) {
    fs.mkdirSync(out, { recursive: true });
    files = { json: path.join(out, 'run.json'), text: path.join(out, 'summary.txt'), problems: path.join(out, 'problems.txt'), timeline: path.join(out, 'timeline.txt') };
    const slim = Object.assign({}, run, { analysis });
    if (!o.keepStorage) delete slim.storage;   // 保存データは profile-dir 側に置く。run.json には入れない
    fs.writeFileSync(files.json, JSON.stringify(slim, (k, v) => (v instanceof Set ? Array.from(v) : v), 1));
    fs.writeFileSync(files.text, text);
    fs.writeFileSync(files.problems, problemsTable(run));
    fs.writeFileSync(files.timeline, timeline(run));
    if (analysis.plays && analysis.plays.length) { files.plays = path.join(out, 'plays.txt'); fs.writeFileSync(files.plays, playsTable(analysis.plays)); }
  }
  return { analysis, text, files };
}

module.exports = { report, analyze, summarize, problemsTable, timeline, playsTable, quantile, mean, HINTS };
