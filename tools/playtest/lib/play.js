'use strict';
/*
 * 遊ぶ部分：ペルソナの計画どおりの時刻に、テンキーを本物のタッチで押す。
 *
 * 契約（ARCHITECTURE.md 7章）：problem が非 null かつ accepting が true なら、scene が何であっても答えてよい。
 * それ以外のときは、見えている data-kg-act を押して進む。scene の名前はゲームごとに自由なので、ここでは当てにしない。
 *
 * ここで決めたこと：
 * - 考え始めるのは「問題が見えた時刻」（state().problem.shownAt）。accepting が false の間も考えている。
 *   考え終わっても打てない（accepting=false）ときは、打てるようになるのを待ち、その待ち時間を blockedMs に記録する
 * - 打つ位置は常に state().typed に合わせる（ゲームが入力をリセットしたら、こちらも最初から打ち直す）
 * - タップのあと、ゲームの状態が変わったかを見て「受理／ミス／取りこぼし」を判定する。
 *   取りこぼし（押したのに何も起きない）は子どもと同じように押し直し、異常として記録する
 * - 違うキーを押したのにゲームがミスに数えなかった場合（一の位から打った＝order など）は「数えないミス」(soft) として別に記録する。
 *   分数の打ち方のまちがい（ゲームの form イベント。分子から打った・「分の」を押し忘れた）も同じ扱い：「取りこぼし」「ミス」には数えない。
 *   ゲームが order / unreduced / form のイベントを積んでいれば、押したキーが何であっても（わざとでなくても）soft と判定する
 * - ペルソナの「分数の打ち方のまちがい」（attempt.form）：numFirst は分子の数字と「分の」を、noSlash は分母のあと分子の1文字目を押す。
 *   ゲームが form を返したら（soft）、案内を読んでから正しい順で打ち直す。ミスにされたら 'form' のミスとして数える（rec.formErr）
 * - 分数の答えでは、ちがう数字が「約分前の分母の途中」として受理されることがある（契約どおり。異常にしない）。
 *   そのまま続きを打ち、あとで出るミス・form は、もとの間違い（誤答・打ち間違い）のものとして数える。
 *   入力を残したまま案内（form）が出たら、案内に一度だけ従う（「分の」→ 分子）。それでも進まない行き止まりは、
 *   ゲームの助けが入力を消すのを待つ（dead-end として記録）。答えが表示されたのに入力が残っていれば、答えを最初から写しはじめる
 * - --plays の回数に届いたら（S.playsReached）、playProblems / playDefault はもう打たない・押さない。終わりの時刻まで結果の画面を眺めて戻る
 *   （次の回を始めてしまうと、プレイごとの表に「途中」の行が付き、最後の画面も結果の画面でなくなる）
 * - ミスの直後は最低 420ms 待つ（契約：ミス直後 350ms の入力は無視される。無視を「取りこぼし」と取り違えないため）
 * - キーの真ん中ではなく、少しばらつかせた位置を押す（指はいつも真ん中には当たらない）。画面からはみ出たキーは、見えている部分を押す
 * - 押すキーの位置は、押す 0.13 秒前までに調べる（描画の重いページでは、タップが届くまでの遅れのぶん早くなる）。そのあとの変化（問題の入れ替わり・演出の開始・場面の切り替わり）には、
 *   子どもと同じで反応できずに押してしまう。その結果は「タップが届いた時に出ていた問題」のものとして数える：
 *     stale-key   … 入れ替わった直後の問題に、前の問題の答えを打った（ミスになったら、新しい問題のミスとして数える）
 *     tap-blocked … 演出などで accepting=false になった直後に打って、無視された（取りこぼしとは別に数える）
 *     stale-tap   … 場面が変わった直後に、キーがあった場所を押した（そこにボタンが出ていれば、それを押してしまう）
 *   どれもゲームの不具合ではなく、「打っている最中に画面を変えると子どもに起きること」として要約に出す
 * - 正解したかどうかは、ゲームの申告（stats.n / stats.ok の増加、correct イベント）で決める。申告の手段が無いゲームのときだけ、
 *   「最後のキーを押したら問題が替わった」を正解とみなす
 * - 助けの段（KG.Help。problem.help と、events の 'help'）：考え方を見る役（persona の hint）は、手が止まったとき ときどきヒントボタンを押し、
 *   考え方が出たら（自分で押した・まちがいのあと・時間で出た、のどれでも）読む時間のあと、残りを少し速く・正確に解く。
 *   分数で ちがう数字が受理されたまま進んだら、気づいたとき（か、わくに ✕ が出て行き止まりのとき）答えのわくを たたいて消す（erase）。
 *   どちらも、ボタン・✕ の無いゲームでは何もしない
 *   考え方が何行かに分かれているとき（problem.line / lines）は、次の行が出るたびに読む。
 * - 「本番」（problem.blind。最後に「決定」で判定。KG.Judge の blind）：打っている間は何も言われないので、計画した答え（まちがいも）を最後まで打つ →
 *   見直す（persona の review。気づいたら「けす」で、まちがえた所まで消して打ち直す）→「決定」（data-kg-key="enter"）。
 *   正解・まちがいは、ゲームの commit イベント（ok）か stats で決める。problem.keys は judge.keys（あまりの前に 'r'）。
 * - 分かれ道（state().fork = [{ id, kind:'hard'|'easy', x, y }]）：問題が出ていなくても、選ぶまで待って、その場所を押す。
 *   どちらにするかは --fork hard|easy|mix（既定 mix ＝ 半々。0〜1 の数で、むずかしいほうの割合）。
 * - まちがえたら「もっと」を押す子（persona の more。第9版）：まちがえるたびに、考え方の行が出おわるまでヒントボタンを押し、読んでから打ち直す。
 *   ヒントを押さずに待つ子（stall）は、手が止まる問題があるだけで、ほかは同じ。
 * - 押したか（problem.asked）・待機の間か（state().still）・直した式（state().echo）は、ゲームの state か、部品（KG.Help.current）から読む。
 *   解き終わった問題ごとに、数え方 how（one 一発 / self 自分で直した / seen 考え方を見て / copy 写した）を記録し、ゲームの correct イベントに how があれば くらべる。
 * - 答えを写すだけの子（persona の copycat）：でたらめな数字を 2〜3 回 → 見えているヒントボタンを、答えが出るまで → 出た答えを写す。
 * - 押すべきキーが見えない・覆われているときは、出てくるのを 5 秒まで待つ（key-late）。出てこなければその問題はあきらめ（key-missing）、
 *   同じ問題で 2 回あきらめたら playProblems は 'stuck' で戻る
 */
const { Session, sleep } = require('./session');
const { fractionKeys } = require('./personas');

const POLL_FAST = 16;        // 問題が出るのを待つ間の見張り間隔
const OBSERVE_MS = 220;      // タップの結果が出るのを待つ上限
const AFTER_MISS_MIN = 420;  // ミスの直後に次を押すまでの最短
const KEY_WAIT_MAX = 5000;   // 押すべきキーが出てくるのを待つ上限
const CONFIRM_MAX = 3000;    // 全部打ったのに、ゲームが正解にしないまま待つ上限
const DEADEND_MAX = 25000;   // ちがう数字が受理されたまま行き止まりになったとき、ゲームの助け（入力を消す・答えを見せる）を待つ上限
// 既定で押すボタンの優先順。resume（一時停止から戻る）と battle（ゲームAの「出陣」）は、実際のゲームの仕様に合わせて足した
const ACT_PRIORITY = ['start', 'play', 'next', 'retry', 'ok', 'continue', 'resume', 'battle'];
// 当てずっぽうでは押さないボタン（消す・設定・やめる・戻る・人の切り替え など）
const ACT_NEVER = /hint|reset|delete|erase|clear|export|import|backup|parent|setting|quit|exit|home|back|menu|pause|title|switch|close/i;
const ACT_BACK = /^(back|close)$/i;

function normUntil(u) {
  if (u == null) return {};
  if (typeof u === 'function') return { fn: u };
  if (typeof u === 'number') return { ms: u };
  if (typeof u === 'string') return { scene: u };
  return u;
}

// 押す位置：真ん中から少しずらす（要素の内側 15〜85% に収める）。
// 画面からはみ出ている要素は、見えている部分の中を押す（画面の外を押しても、タッチはどこにも届かない）
function aim(rect, rng, vp) {
  const jx = Math.max(-0.35, Math.min(0.35, rng.normal() * 0.14));
  const jy = Math.max(-0.35, Math.min(0.35, rng.normal() * 0.14));
  let x0 = rect.x, y0 = rect.y, x1 = rect.x + rect.w, y1 = rect.y + rect.h;
  if (vp) { x0 = Math.max(x0, 0); y0 = Math.max(y0, 0); x1 = Math.min(x1, vp.width - 1); y1 = Math.min(y1, vp.height - 1); }
  return { x: x0 + Math.max(0, x1 - x0) * (0.5 + jx), y: y0 + Math.max(0, y1 - y0) * (0.5 + jy) };
}

function statNum(st, k) {
  return st && st.stats && typeof st.stats[k] === 'number' ? st.stats[k] : null;
}

const answerable = (st) => !!(st && st.problem && st.accepting);
const forkOf = (st) => (st && Array.isArray(st.fork) && st.fork.length ? st.fork : null);

// 分かれ道：選ぶまでの間を置いて、選んだほうの場所を押す（座標は画面の CSS px）。→ 押したら true
async function takeFork(S, persona, fork) {
  if (!persona.planFork || persona.kind !== 'solver') return false;
  const mode = S.opts.fork == null ? 'mix' : S.opts.fork;
  const plan = persona.planFork(mode);
  const T0 = S.T();
  while (S.T() - T0 < plan.waitMs && S.T() < S.stopAt) { await sleep(60); const q = await S.poll(); if (!forkOf(q.st)) return false; fork = forkOf(q.st); }
  const to = fork.find((f) => f.kind === plan.kind) || fork[0];
  const id = to.id == null ? to.kind : to.id;
  if (typeof to.x !== 'number' || typeof to.y !== 'number') { S.anomaly('fork-no-place', { fork: id }); await sleep(300); return false; }
  const call = await S.touch.press(to.x + persona.rng.range(-12, 12), to.y + persona.rng.range(-10, 10), 0);
  const rec = { T: Math.round(call.callT), kind: to.kind, id, waitMs: Math.round(call.callT - T0), of: fork.map((f) => f.kind), took: false };
  S.rec.forks.push(rec);
  S.rec.acts.push({ T: rec.T, name: `fork-${to.kind}`, scene: S.obs.scene, text: String(id) });
  // 選べたか（分かれ道が消えたか）を見届ける。消えなければ、押せていない（もう一度 押す）
  for (const end = S.T() + 900; S.T() < end;) { const q = await S.poll(); if (!forkOf(q.st)) { rec.took = true; break; } await sleep(40); }
  if (!rec.took) S.anomaly('fork-dead', { fork: id, x: Math.round(to.x), y: Math.round(to.y) });
  return true;
}

// ゲームが「正解した」と知らせてきたか：correct イベント、または stats.n / stats.ok が増えた
// タイムアタックの「よーい」の1問に答えて、計りはじめた合図（drillstart）が来たか。解いた数には入れない（ゲームも正解に数えない）
function readyDone(S, from) {
  for (let i = S.rec.events.length - 1; i >= from; i--) if (S.rec.events[i].type === 'drillstart') return true;
  return false;
}
function confirmed(S, st, ctx) {
  for (let i = ctx.evFrom; i < S.rec.events.length; i++) if (S.rec.events[i].type === 'correct') return true;
  return (ctx.stats0.n != null && statNum(st, 'n') > ctx.stats0.n) || (ctx.stats0.ok != null && statNum(st, 'ok') > ctx.stats0.ok);
}

/**
 * 問題が出ているあいだ、解き続ける。
 * @param page
 * @param persona  bot.persona() の戻り値
 * @param {object} [opts]
 *   until: いつ戻るか。数（ms）／関数 (state, session) => bool ／場面名／ { ms, problems, scene, fn }
 *   hold: 押している時間つきのタップにする割合（0〜1。既定 0.15）。0 なら全部 page.touchscreen.tap
 *   rollover: 前のキーを離す前に次のキーを押す割合（0〜1。既定 0）
 *   waitPlayMs: 呼んだ時点で答えられる問題が無いとき、出てくるのを待つ上限（既定 4000）
 *   idleMs: 答えられる問題が無いまま、これだけたったら戻る（既定 15000）
 *   stallActs: 'stalled' の判定に使う act の名前（既定は start / play / next / retry / ok / continue / resume / battle）
 * @returns {Promise<{reason:string, scene:string|null, solved:number, state:object|null, acts?:string[]}>}
 *   reason:
 *     'time' / 'problems' / 'until'  … until の条件
 *     'scene'    … until.scene の場面になった。または、問題を解いていた場面から別の場面へ移って問題も消えた（その回が終わった）
 *     'stalled'  … 2.5 秒以上答えられず、start・ok・next などのボタンが見えている（acts にその名前）。押すかどうかは呼び出し側が決める
 *     'idle'     … idleMs のあいだ、答えられる問題が出なかった
 *     'stuck'    … 同じ問題で 2 回あきらめた（押すべきキーが出てこない・押しても反応がない・全部打っても正解にならない）。
 *                  その問題が出ているかぎり、呼び直してもすぐ 'stuck' で戻る
 *     'no-problem' / 'no-hook' … 呼んでから waitPlayMs 待っても、答えられる問題が出なかった／__KG.state() が読めなかった
 *     'closed'   … ページが閉じた
 */
async function playProblems(page, persona, opts) {
  const S = Session.of(page);
  const o = opts || {};
  const U = normUntil(o.until);
  const startT = S.T();
  const ctl = { solved: 0, holdRatio: o.hold == null ? 0.15 : o.hold, rollover: o.rollover || 0 };
  const idleMs = o.idleMs == null ? 15000 : o.idleMs;
  const W = { lastAnswerT: null, playScene: null, stallChecked: 0 };
  const stallActs = o.stallActs || ACT_PRIORITY;

  // 戻るべきかどうか。「答えられる問題が無い」状態がどれだけ続いているかを見張る
  async function check(p) {
    const st = p && p.st;
    if (S.closed || S.pageClosed || S.crashed) return { reason: 'closed' };
    if (S.playsReached) await lookOn(S);                    // --plays の回数に届いた：もう打たない。結果の画面を眺めて終わる
    const T = S.T();
    if (T >= S.stopAt) return { reason: 'time' };           // セッションの打ち切り（--plays の回数に届いた・制限時間）
    if (U.ms != null && T - startT >= U.ms) return { reason: 'time' };
    if (U.problems != null && ctl.solved >= U.problems) return { reason: 'problems' };
    if (U.fn && U.fn(st || null, S)) return { reason: 'until' };
    if (!st) return null;
    if (U.scene != null && st.scene === U.scene) return { reason: 'scene' };
    if (answerable(st)) { W.lastAnswerT = T; W.playScene = st.scene; return null; }
    if (W.lastAnswerT == null) W.lastAnswerT = T;
    const quiet = T - W.lastAnswerT;
    if (U.scene == null && !st.problem && W.playScene != null && st.scene !== W.playScene && quiet >= 600) return { reason: 'scene' };
    if (quiet >= 2500 && T - W.stallChecked >= 1000) {
      W.stallChecked = T;
      const r = await S.poll({ acts: true });
      const acts = (r.acts || []).filter((a) => a.visible && !a.covered && !a.disabled && stallActs.indexOf(a.name) >= 0);
      if (acts.length) return { reason: 'stalled', acts: acts.map((a) => a.name) };
    }
    if (quiet >= idleMs) return { reason: 'idle' };
    return null;
  }
  const done = (r, p) => Object.assign(r, { scene: p && p.st ? p.st.scene : null, solved: ctl.solved, state: p && p.st ? p.st : null });

  // 答えられる問題が出るのを少し待つ（「スタート」を押した直後に呼ばれることが多い）
  const waitPlay = o.waitPlayMs == null ? 4000 : o.waitPlayMs;
  for (;;) {
    if (S.playsReached) await lookOn(S);
    const p = await S.poll();
    if (S.T() >= S.stopAt) return done({ reason: 'time' }, p);
    if (answerable(p.st) || forkOf(p.st)) break;
    if (S.closed || S.pageClosed) return done({ reason: 'closed' }, p);
    if (U.scene != null && p.st && p.st.scene === U.scene) return done({ reason: 'scene' }, p);
    if (S.T() - startT > waitPlay || (U.ms != null && S.T() - startT >= U.ms)) return done({ reason: p.st ? 'no-problem' : 'no-hook' }, p);
    await sleep(50);
  }

  if (persona.kind === 'idle') return idleLoop(S, check, done);
  if (persona.kind === 'mash') return mashLoop(S, persona, check, done);
  return solveLoop(S, persona, ctl, check, done);
}

async function idleLoop(S, check, done) {
  for (;;) {
    const p = await S.poll();
    const s = await check(p);
    if (s) return done(s, p);
    await sleep(100);
  }
}

// でたらめ連打：問題を見ずに、見えているキーを次々押す。ときどき2本指・画面の別の所・すばやい2度押し・なぞり。
// 問題が出ていないとき（結果の画面など）は押さない：メニューのボタンをでたらめに押すと、何が起きるか分からないため
async function mashLoop(S, persona, check, done) {
  const d = persona.def;
  const rng = persona.rng;
  let keys = [];
  let keysT = -1e9;
  for (;;) {
    const need = S.T() - keysT > 1500;
    const p = await S.poll(need ? { keys: true } : null);
    const s = await check(p);
    if (s) return done(s, p);
    if (!p.st || !p.st.problem) { await sleep(50); continue; }
    if (p.keys) { keys = p.keys.filter((k) => k.visible); keysT = S.T(); }
    const vp = S.viewport;
    const r = rng.next();
    const hold = rng.chance(0.5) ? persona.hold() : 0;
    if (!keys.length || r < d.stray) {
      await S.touch.press(rng.range(10, vp.width - 10), rng.range(10, vp.height - 10), hold);
    } else if (r < d.stray + d.swipe) {
      const x = rng.range(100, vp.width - 100);
      const y = rng.range(150, vp.height - 150);
      await S.touch.swipe(x, y, x + rng.range(-60, 60), y + (rng.chance(0.5) ? -1 : 1) * rng.range(120, 260), 180);
    } else if (r < d.stray + d.swipe + d.dbl) {
      const pt = aim(rng.pick(keys), rng, vp);
      await S.touch.press(pt.x, pt.y, 0);
      await sleep(rng.range(40, 90));
      await S.touch.press(pt.x, pt.y, 0);
    } else if (r < d.stray + d.swipe + d.dbl + d.two && keys.length > 1) {
      const a = rng.pick(keys);
      let b = rng.pick(keys);
      if (b === a) b = keys[(keys.indexOf(a) + 1) % keys.length];
      await S.touch.pressTwo(aim(a, rng, vp), aim(b, rng, vp), persona.hold());
    } else {
      const pt = aim(rng.pick(keys), rng, vp);
      await S.touch.press(pt.x, pt.y, hold);
    }
    await sleep(rng.range(d.tapMs[0], d.tapMs[1]));
  }
}

async function solveLoop(S, persona, ctl, check, done) {
  const rng = persona.rng;
  const vp = S.viewport;
  let cur = null;        // 取り組み中の問題
  let doneId = null;     // 解き終えた（か、あきらめた）問題。次の問題が出るまで相手にしない
  let doneT = 0;
  let carry = null;      // 入れ替わった直後の問題に打ってしまったキーの結果（その問題を開くときに引き継ぐ）
  const stuck = S.stuck || (S.stuck = { id: null, n: 0 });   // 同じ問題であきらめた回数（playProblems を呼び直しても覚えている）

  function open(pr, p) {
    const skills = S.skillMap;
    const sk = skills && pr.skill ? skills[pr.skill] : null;
    const keys = Array.isArray(pr.keys) ? pr.keys.map(String) : [];
    const shown = S.shownT(pr, p);
    const info = {
      key: pr.key, keys, tier: pr.tier, revealed: !!pr.revealed,
      // 連鎖の つなぎ・息つぎ（42−40、141−5）は、帰属先のスキルよりずっと軽い手。軽い手の目安（par.std から打つ時間を引いたもの）で考える
      targetMs: pr.light && pr.std > 0 ? Math.max(600, pr.std - 350 * (keys.length - 1)) : sk && sk.targetMs > 0 ? sk.targetMs : 0,
      skillGrade: pr.light ? null : sk && typeof sk.grade === 'number' ? sk.grade : null,
    };
    const plan = persona.startProblem(info);
    const shownT = shown == null ? p.T : shown;
    const rec = {
      key: pr.key, text: pr.text, tier: pr.tier, skill: pr.skill, review: !!pr.review, nKeys: keys.length, timed: pr.timed === true,
      scene: p.st.scene, shownT: Math.round(shownT), seenLagMs: Math.round(p.T - shownT),
      targetMs: Math.round(plan.target), targetSrc: info.targetMs ? 'skills' : 'estimate',
      skillGrade: info.skillGrade, gradeGap: plan.gap, seenBefore: plan.seen,
      planThinkMs: Math.round(plan.thinkMs), distractMs: Math.round(plan.distractMs),
      thinkMs: null, totalMs: null, misses: 0, softMisses: 0, missKinds: [], revealed: !!pr.revealed, blockedMs: 0,
      kin: pr.kin || null, weak: pr.weak || null, blind: pr.blind === true, edits: 0,
      help: 0, helpBy: [], hintPress: 0, erases: 0, asked: false, how: null, still: p.st.still === true, askSeen: false,
      drops: 0, outcome: null, taps: 0, staleTaps: 0, blockedTaps: 0, ignoredTaps: 0, keyWaitMs: 0, missT: [],
    };
    S.rec.problems.push(rec);
    const c = {
      id: p.pid, keys, rec, shownT, evFrom: S.rec.events.length,
      attempt: plan.attempt, copying: plan.copy,
      nextAt: shownT + plan.thinkMs + plan.distractMs,
      planned: true,          // nextAt が「予定どおりの時刻」か（遅れ・待ちが入ったら false）
      firstTapT: null, lastTapT: null, lastKey: null, typedLocal: 0, blockedFrom: null,
      dropStreak: 0, missingFrom: null, fullFrom: null, gapNext: null,
      isFrac: !!fractionKeys(keys),
      pendingKind: null,      // ちがうキーが受理されたまま進んでいる間の、もとの間違いの種類（'wrong' | 'slip' | 'form'）
      guided: null,           // そのあいだに案内（form）が出たとき、案内に従って押すキーの並び { seq, step }
      restartTried: false,
      lastTyped: 0,
      hintAt: null,           // ヒントボタンに手を伸ばす時刻
      helpSeen: typeof pr.help === 'number' ? pr.help : 0,
      lineSeen: typeof pr.line === 'number' ? pr.line : 0,
      seq: null,              // 「本番」：打つ つもりの並び（まちがいも入っている）
      mash: persona.mashTries ? persona.mashTries() : 0,      // 写す子：でたらめに押す残りの回数
      eraseAt: null,          // 答えのわくを たたく時刻
      moreAt: null,           // まちがえたあと、「もっと」を押す子：つぎに押す時刻
    };
    const ha = persona.planHint(plan);
    if (ha != null) c.hintAt = shownT + ha;
    if (carry && carry.pid === p.pid) {
      // この問題が出た直後に、前の問題の答えを打ってしまっていた。ミスになっていれば、この問題のミスとして数える
      rec.staleInto = carry.miss ? 'miss' : 'none';
      if (carry.miss) {
        rec.misses = 1;
        rec.missKinds.push('stale');
        rec.missT.push(Math.round(carry.T));
        c.nextAt = Math.max(c.nextAt, carry.T + AFTER_MISS_MIN);
      }
    }
    carry = null;
    return c;
  }

  // 見えている data-kg-act を1つ、すぐ押す（位置は少しばらつかせる）。→ 押せたら true
  async function tapVisible(name) {
    const r = await S.poll({ acts: true });
    const a = (r.acts || []).find((x) => x.name === name && x.visible && !x.covered && !x.disabled);
    if (!a) return false;
    const pt = aim(a, rng, vp);
    const call = await S.touch.press(pt.x, pt.y, 0);
    S.rec.acts.push({ T: Math.round(call.callT), name, scene: r.st ? r.st.scene : null, text: a.text });
    await sleep(30);
    return true;
  }

  function close(c, outcome, T) {
    if (!c || c.rec.outcome) return;
    c.rec.outcome = outcome;
    // 見せた段と、そのきっかけ（KG.Help が積む 'help' イベント）
    for (let i = c.evFrom; i < S.rec.events.length; i++) {
      const e = S.rec.events[i];
      if (e.type === 'help' && e.key === c.rec.key && c.rec.helpBy.length < 6) { c.rec.help = Math.max(c.rec.help, e.level || 0); c.rec.helpBy.push(`${e.level}${e.level === 1 && e.lines > 1 ? '.' + e.line : ''}:${e.by}`); }
    }
    // 数え方（docs/spec-final3.md 2.4。KG.Help.howOf と同じ決まり）と、ゲームが言った言葉のもと（correct イベントの how）
    if (outcome === 'solved' && !c.rec.blind) {
      const R = c.rec, lv = Math.max(R.help, R.revealed ? 3 : 0);
      if (R.helpBy.some((b) => b.split(':')[1] === 'button')) R.asked = true;
      R.how = lv >= 3 ? 'copy' : R.asked || lv === 2 ? 'seen' : R.misses > 0 ? 'self' : 'one';
      for (let i = c.evFrom; i < S.rec.events.length; i++) { const e = S.rec.events[i]; if (e.type === 'correct' && e.key === R.key && typeof e.how === 'string') R.gameHow = e.how; }
      // 打ちすべり（すぐ直した1回のまちがい）は、ゲームは一発に数える。ボットからは見分けられないので、くいちがいにしない
      if (R.misses === 1 && R.how === 'self' && R.gameHow === 'one') { R.how = 'one'; R.slip = true; }      // 要約の数え方・「直した式を残すはずの問題」も、ゲームに合わせる
      if (R.gameHow && R.gameHow !== R.how) S.anomaly('how-mismatch', { problem: R.key, game: R.gameHow, bot: R.how, help: lv, asked: R.asked, misses: R.misses });
    }
    if (c.firstTapT != null) c.rec.thinkMs = Math.round(c.firstTapT - c.shownT);
    if (outcome === 'solved' && c.lastTapT != null) c.rec.totalMs = Math.round(c.lastTapT - c.shownT);
    c.rec.endT = Math.round(T);
  }

  function solvedNow(c, tapT) {
    close(c, 'solved', tapT);
    c.rec.totalMs = Math.round(tapT - c.shownT);
    ctl.solved++;
    persona.learn(c.rec.key);
    doneId = c.id; doneT = tapT;
  }

  // 見えているキーを、決めた時刻に1つ押す。→ 押せたら届いた時刻、押せなければ null
  async function pressKey(c, key) {
    const q = await S.poll({ key });
    if (!q.st || q.pid !== c.id || !q.st.accepting) return null;
    if (!q.key || !q.key.visible || q.key.covered) {
      if (c.missingFrom == null) c.missingFrom = q.T;
      if (q.T - c.missingFrom > KEY_WAIT_MAX) { S.anomaly('key-missing', { key, problem: c.rec.key }); c.missingFrom = null; giveUp(c, q.T, 'key-missing'); }
      await sleep(60);
      return null;
    }
    c.missingFrom = null;
    const pt = aim(q.key, rng, vp);
    await S.sleepUntil(c.nextAt - S.tapLat);
    const call = await S.touch.press(pt.x, pt.y, ctl.holdRatio > 0 && rng.chance(ctl.holdRatio) ? persona.hold() : 0);
    c.rec.taps++;
    let tap = null;
    for (const end = S.T() + OBSERVE_MS; S.T() < end;) { await S.poll(); tap = S.findTap(call); if (tap) break; await sleep(8); }
    const T = tap ? tap.T : call.callT + S.tapLat;
    if (tap) learnLat(S, tap.T - call.callT);
    if (c.firstTapT == null) c.firstTapT = T;
    c.lastTapT = T;
    return T;
  }

  // 「本番」を1手すすめる（1周に1打）。→ 決定して、つぎの問題へ行ったら true
  async function blindStep(c, p, st) {
    if (!c.seq) {
      const a = c.attempt;
      c.seq = c.keys.slice();
      if (a.form === 'numFirst') { const f = fractionKeys(c.keys); if (f) c.seq = f.num.concat('/', f.den); }        // 上下を逆に打つ（本番では、だれも教えてくれない）
      else if (a.wrongAt >= 0 && a.kind !== 'order' && c.keys[a.wrongAt] !== 'r') c.seq[a.wrongAt] = a.wrongKey;
    }
    if (c.nextAt - S.T() > 120) { await sleep(Math.min(c.nextAt - S.T() - 60, 100)); return false; }
    if (!st.accepting) { await sleep(POLL_FAST); return false; }
    const typed = st.typed || 0, wrong = c.seq.join() !== c.keys.join();
    if (c.back > 0) {                                                  // まちがえた所まで消す
      const T = await pressKey(c, 'back');
      if (T == null) return false;
      if (--c.back === 0) { c.seq = c.keys.slice(); c.rec.edits++; }
      c.nextAt = T + persona.keyGap(null, null);
      return false;
    }
    if (typed < c.seq.length) {
      const T = await pressKey(c, c.seq[typed]);
      if (T != null) c.nextAt = T + persona.keyGap(c.seq[typed], c.seq[typed + 1]);
      return false;
    }
    if (!c.reviewed) {
      c.reviewed = true;
      const r = persona.planReview(wrong);
      c.nextAt = (c.lastTapT || S.T()) + Math.max(110, r.waitMs);
      if (r.fix) { let i = 0; while (i < c.seq.length && c.seq[i] === c.keys[i]) i++; c.back = typed - i; }
      return false;
    }
    const from = S.rec.events.length, miss0 = statNum(st, 'miss'), T = await pressKey(c, 'enter');
    if (T == null) return false;
    for (const end = S.T() + 700; S.T() < end;) {
      const q = await S.poll();
      let ev = null;
      for (let i = from; i < S.rec.events.length; i++) if (S.rec.events[i].type === 'commit') ev = S.rec.events[i];
      if (ev || q.pid !== c.id) {
        const m = q.st ? statNum(q.st, 'miss') : null;
        const ok = ev && typeof ev.ok === 'boolean' ? ev.ok : m != null && miss0 != null ? m <= miss0 : !wrong;
        c.rec.commitOk = ok;
        c.rec.misses = ok ? 0 : 1;
        if (!ok) c.rec.missKinds.push(ev && ev.reason === 'unreduced' ? 'unreduced' : 'wrong');
        if (ok === wrong && !c.rec.edits) S.anomaly('blind-mismatch', { problem: c.rec.key, typed: c.seq.join(''), ok });
        solvedNow(c, T);
        return true;
      }
      await sleep(20);
    }
    S.anomaly('no-confirm', { problem: c.rec.key, keys: c.seq.join(''), typed });
    if (giveUp(c, S.T(), 'no-confirm')) return false;
    c.nextAt = S.T() + 600;
    return false;
  }

  // 答えを写すだけの子を1手すすめる：でたらめな数字 → （それでも答えが出なければ）ヒントボタン
  async function copyStep(c, p, st) {
    if (typeof st.problem.help === 'number') { c.helpSeen = st.problem.help; c.rec.help = Math.max(c.rec.help, st.problem.help); }
    if (c.nextAt - S.T() > 120) { await sleep(Math.min(c.nextAt - S.T() - 60, 100)); return; }
    if (!st.accepting) { await sleep(POLL_FAST); return; }
    if (c.mash <= 0 && await tapVisible('hint')) { c.rec.hintPress++; c.nextAt = S.T() + persona.copyGap() + 300; return; }
    const miss0 = statNum(st, 'miss'), ev0 = S.rec.events.length, typed0 = st.typed || 0, full = typed0 >= c.keys.length;
    const key = full && c.isFrac && c.keys.indexOf('/') >= 0 && rng.chance(0.5) ? '/' : persona.randomKey();
    const T = await pressKey(c, key);
    if (T == null) return;
    await sleep(60);
    const q = await S.poll();
    const evs = S.rec.events.slice(ev0), gone = q.pid !== c.id;
    const missed = evs.some((e) => e.type === 'miss') || (miss0 != null && q.st && statNum(q.st, 'miss') > miss0);
    if (missed) { c.mash--; c.rec.misses++; c.rec.missKinds.push('wrong'); c.rec.missT.push(Math.round(T)); }
    else if (evs.some((e) => e.type === 'form' || e.type === 'order' || e.type === 'unreduced')) { c.rec.softMisses++; c.rec.missKinds.push('soft'); }
    if (gone && confirmed(S, q.st || st, { evFrom: ev0, stats0: { n: statNum(st, 'n'), ok: statNum(st, 'ok'), miss: miss0 } })) solvedNow(c, T);      // まぐれ当たり
    c.nextAt = T + Math.max(missed ? AFTER_MISS_MIN : 200, persona.copyGap());
    c.typedLocal = q.st ? q.st.typed || 0 : 0;
  }

  // その問題をあきらめる。→ 同じ問題で 2 回目なら true（呼び出し側は 'stuck' で戻る）
  function giveUp(c, T, why) {
    close(c, 'stuck', T);
    c.rec.stuckWhy = why;
    doneId = c.id; doneT = T;
    if (stuck.id === c.id) stuck.n++; else { stuck.id = c.id; stuck.n = 1; }
    stuck.why = why;
    return stuck.n >= 2;
  }

  for (;;) {
    const p = await S.poll();
    const s = await check(p);
    if (s) { close(cur, 'left', p.T || S.T()); return done(s, p); }
    const st = p.st;
    if (!st) { await sleep(50); continue; }
    const pr = st.problem;
    const id = pr ? p.pid : null;
    if (forkOf(st) && !st.accepting) { if (!(await takeFork(S, persona, forkOf(st)))) await sleep(60); continue; }

    // 全部打って、ゲームの「正解」の合図を待っている問題：合図が来たら解けた
    if (cur && cur.pending && confirmed(S, st, cur.pending)) {
      solvedNow(cur, cur.pending.tapT);
      cur = null;
    }
    if (!pr) {
      if (cur) { close(cur, 'gone', p.T); cur = null; }
      await sleep(POLL_FAST);
      continue;
    }
    if (id === stuck.id && stuck.n >= 2) { close(cur, 'left', p.T); return done({ reason: 'stuck', key: pr.key }, p); }
    if (id === doneId) {
      // 解き終えた問題がまだ出ている（演出中）。ずっと変わらないなら、同じ式がもう一度出たとみなす
      if (st.accepting && (st.typed || 0) === 0 && p.T - doneT > 1500) { doneId = null; S.obs.seq++; }
      await sleep(POLL_FAST);
      continue;
    }
    if (!cur || cur.id !== id) {
      if (cur) close(cur, cur.firstTapT != null && readyDone(S, cur.evFrom) ? 'ready' : 'replaced', p.T);
      if (!S.skillMap) await S.skills();
      cur = open(pr, p);
    }
    const keys = cur.keys;
    if (!keys.length) {
      S.anomaly('no-keys', { key: pr.key });
      if (giveUp(cur, p.T, 'no-keys')) return done({ reason: 'stuck', key: pr.key }, p);
      cur = null;
      continue;
    }

    if (pr.blind) { if (await blindStep(cur, p, st)) { close(cur, 'solved', S.T()); cur = null; } continue; }
    if (persona.def.copycat && !cur.copying && !pr.revealed) { await copyStep(cur, p, st); continue; }

    // 途中で答えが表示された（ゲーム側の判断）→ 写すモードへ
    if (pr.revealed && !cur.copying) {
      cur.copying = true;
      cur.rec.revealed = true;   // pendingKind は残す：受理されたままの入力は、ゲームが消すか、次のキーでミスになるまで続く
      const a = persona.afterMiss({ kind: 'wrong', misses: cur.rec.misses, revealed: true, keys });
      cur.attempt = a.attempt;
      cur.nextAt = Math.max((cur.lastTapT || 0) + Math.max(a.waitMs, AFTER_MISS_MIN), p.T + a.waitMs);
      cur.planned = false;
    }

    if (pr.asked === true) cur.rec.asked = true;
    if (st.ask) cur.rec.askSeen = true;
    // まちがえたあと「もっと」を押す子：考え方の行が出おわるまで押して、読んでから打ち直す
    if (cur.moreAt != null) {
      if (cur.copying || pr.help >= 2 || (pr.help === 1 && !(pr.line < pr.lines))) { cur.moreAt = null; cur.nextAt = S.T() + persona.moreRead(); cur.planned = false; cur.helpSeen = pr.help; cur.lineSeen = pr.line || 0; }
      else if (S.T() < cur.moreAt || !st.accepting) { await sleep(40); continue; }
      else {
        if (await tapVisible('hint')) { cur.rec.hintPress++; cur.moreTry = 0; } else if ((cur.moreTry = (cur.moreTry || 0) + 1) > 8) { cur.moreAt = null; cur.nextAt = S.T() + 300; continue; }
        cur.moreAt = S.T() + persona.moreGap();
        continue;
      }
    }

    // 助けの段が上がったのを見た：考え方を読む役は、読んでから、残りを少し速く・正確に
    if (typeof pr.help === 'number' && (pr.help > cur.helpSeen || (pr.help === cur.helpSeen && pr.line > cur.lineSeen))) {
      cur.helpSeen = pr.help;
      cur.lineSeen = pr.line || 0;
      cur.rec.help = Math.max(cur.rec.help, pr.help);
      const T1 = S.T();
      const h = cur.copying ? null : persona.afterHint({ level: pr.help, remainMs: cur.nextAt - T1, attempt: cur.attempt });
      if (h) {
        cur.nextAt = T1 + h.waitMs;
        cur.attempt = h.attempt;
        cur.planned = false;
        cur.hintAt = h.moreMs == null ? null : T1 + h.moreMs;
      }
    }

    // 手が止まった：ヒントボタンに手を伸ばす（まだ出ていなければ、少し待ってまた見る）
    if (cur.hintAt != null && S.T() >= cur.hintAt) {
      if (cur.copying || cur.nextAt - S.T() < 500) cur.hintAt = null;
      else if (st.accepting) {
        // 出たばかりのボタンは、気づいてから押す（出て 0.2 秒以内に当たった指は、ゲームが受け取らない）
        const seen = ((await S.poll({ acts: true })).acts || []).some((x) => x.name === 'hint' && x.visible && !x.covered);
        if (!seen) { cur.hintAt = S.T() + 400; cur.hintSeen = false; }
        else if (!cur.hintSeen) { cur.hintSeen = true; cur.hintAt = S.T() + 250 + persona.react(); }
        else if (await tapVisible('hint')) { cur.rec.hintPress++; cur.hintAt = null; cur.hintSeen = false; } else cur.hintAt = S.T() + 400;
        continue;
      }
    }

    const typed = typeof st.typed === 'number' ? st.typed : cur.typedLocal;
    // 分数の打ちまちがいに気づいた：答えのわくを たたいて消す（✕ の無いゲームでは、あきらめて続きを打つ）
    if (cur.eraseAt != null && S.T() >= cur.eraseAt && st.accepting) {
      cur.eraseAt = null;
      if (cur.pendingKind && typed > 0 && await tapVisible('erase')) {
        cur.rec.erases++;
        cur.nextAt = S.T() + 900;       // 消えたのは、つぎの読み取りで分かる（下の「ゲームが入力を消した」と同じ道）
        cur.planned = false;
        cur.guided = null;
        cur.deadEnd = false;
        cur.fullFrom = null;
        continue;
      }
    }
    if (cur.pendingKind && typed === 0 && cur.lastTyped > 0) {
      // ちがう数字が受理されたまま進んでいたが、ゲームが入力を消した（固まったときの助け）。気づいてから、正しく打ち直す
      cur.pendingKind = null;
      cur.guided = null;
      cur.attempt = { wrongAt: -1, wrongKey: null };
      cur.nextAt = S.T() + persona.react();
      cur.planned = false;
    }
    cur.lastTyped = typed;
    // ちがう数字が受理されたまま、もう打つものが無い（全部打った／案内に従っても進まなかった）
    const guiding = !!cur.pendingKind && !!cur.guided && cur.guided.step < cur.guided.seq.length;   // 案内に従って押すキーが残っている
    const deadEnd = !!cur.pendingKind && !guiding && (typed >= keys.length || !!cur.guided);
    if ((typed >= keys.length && !guiding) || deadEnd) {
      // 全部打った。ゲームの確定待ち。いつまでも確定しないなら、あきらめる（ここで固まらない）
      if (cur.fullFrom == null) cur.fullFrom = p.T;
      if (cur.pendingKind) {
        // ちがう数字が受理されたままの行き止まり（約分前の途中に見える入力）：ゲームの助けが入力を消すのを待つ
        // 消し方の案内（わくの ✕）が出ていれば、たたいて消す
        if (cur.eraseAt == null && !cur.copying && (cur.rec.eraseTries || 0) < 3) { cur.rec.eraseTries = (cur.rec.eraseTries || 0) + 1; const w = persona.eraseWait(true); if (w != null) cur.eraseAt = S.T() + w; }
        if (!cur.deadEnd) { cur.deadEnd = true; if (cur.rec.deadEndFrom == null) S.anomaly('dead-end', { problem: pr.key, keys: keys.join(''), kind: cur.pendingKind }); cur.rec.deadEndFrom = Math.round(p.T); }
        if (cur.copying && !cur.restartTried && p.T - cur.fullFrom > 1200) {
          // 答えが表示されたのに、入力は残ったまま：見えている答えを、最初の1文字から写しはじめる（ゲームが消していれば、ここには来ない）
          cur.restartTried = true;
          cur.guided = { seq: [keys[0]], step: 0 };
          cur.fullFrom = null;
          cur.nextAt = S.T() + persona.react();
          cur.planned = false;
          continue;
        }
        if (p.T - cur.fullFrom > DEADEND_MAX) {
          if (giveUp(cur, p.T, 'dead-end')) return done({ reason: 'stuck', key: pr.key }, p);
          cur = null;
          continue;
        }
      } else if (p.T - cur.fullFrom > CONFIRM_MAX) {
        S.anomaly('no-confirm', { problem: pr.key, keys: keys.join(''), typed });
        if (giveUp(cur, p.T, 'no-confirm')) return done({ reason: 'stuck', key: pr.key }, p);
        cur = null;
        continue;
      }
      await sleep(POLL_FAST);
      continue;
    }
    if (cur.deadEnd) { cur.rec.deadEndMs = (cur.rec.deadEndMs || 0) + Math.round(p.T - cur.rec.deadEndFrom); cur.deadEnd = false; }
    cur.fullFrom = null;
    cur.pending = null;   // 入力が戻された（打ち直し）：前の「確定待ち」は捨てる

    // 押す少し前（ふつうは 0.13 秒前）から、押す準備に入る。描画の重いページではタップが届くまでの遅れと状態の読み取りが延びるので、
    // そのぶん早く準備に入る（でないと、押すのが間に合わず、どのキーも一律に遅れて届く）
    const lead = 130 + Math.max(0, S.tapLat - 10) + 2 * Math.max(0, (S.clock.rttEma || 0) - 4);
    const rem = cur.nextAt - S.T();
    if (rem > lead) { await sleep(Math.min(rem - (lead - 50), 100)); continue; }

    if (!st.accepting) {
      // 打てない。考え終わっているなら「打ちたいのに打てない」時間として数える
      if (rem <= 0 && cur.blockedFrom == null) cur.blockedFrom = Math.max(cur.nextAt, p.T - POLL_FAST);
      await sleep(POLL_FAST);
      continue;
    }
    if (cur.blockedFrom != null) {
      cur.rec.blockedMs += Math.round(p.T - cur.blockedFrom);
      cur.blockedFrom = null;
      cur.nextAt = S.T() + persona.react();
      cur.planned = false;
      continue;
    }

    // 次に押すキーを決める
    const idx = typed;
    let key = keys[idx];
    let intent = 'ok';
    const att = cur.attempt;
    if (att.form && !cur.copying && att.step == null) att.step = 0;
    if (cur.pendingKind && cur.guided) {
      // ちがう数字が受理されたままの入力に、案内が出た：案内に従う（「分の」→ 分子）。または、表示された答えを最初から写す
      key = cur.guided.seq[cur.guided.step];
      intent = 'guided';
    } else if (att.form && !cur.copying && att.step < att.seq.length && idx === att.from + att.step) {
      // 分数の打ち方をまちがえている最中（分子から打つ／「分の」を押し忘れる）
      key = att.seq[att.step];
      intent = 'form';
    } else if (att.form && att.step > 0) {
      // 途中でゲームが入力を戻した：打ち方のまちがいはここまで。正しい順で打つ
      cur.attempt = { wrongAt: -1, wrongKey: null };
    } else if (att.wrongAt === idx) {
      key = att.wrongKey;
      intent = att.kind === 'order' ? 'order' : 'wrong';
    } else if (persona.slips()) {
      intent = 'slip';
    }

    const q = await S.poll({ key, keys: intent === 'slip' });
    if (!q.st || q.pid !== cur.id || !q.st.accepting || (typeof q.st.typed === 'number' && q.st.typed !== idx)) continue;
    let target = q.key;
    if (intent === 'slip') {
      const adj = neighbour(q.keys || [], keys[idx], rng);
      if (adj) { key = adj.key; target = adj; } else { intent = 'ok'; }
    }
    if (!target || !target.visible || target.covered) {
      // 押すべきキーが画面に無い・見えない・ほかの要素に覆われている。出てくるのを待つ
      if (cur.missingFrom == null) { cur.missingFrom = q.T; cur.missingWhy = !target ? 'absent' : !target.visible ? 'hidden' : 'covered'; }
      if (q.T - cur.missingFrom > KEY_WAIT_MAX) {
        const type = cur.missingWhy === 'covered' ? 'key-covered' : 'key-missing';
        S.anomaly(type, { key, problem: pr.key, why: cur.missingWhy, by: target ? target.coveredBy : null, waitedMs: Math.round(q.T - cur.missingFrom) });
        if (giveUp(cur, q.T, type)) return done({ reason: 'stuck', key: pr.key }, q);
        cur = null;
        continue;
      }
      await sleep(50);
      cur.planned = false;
      continue;
    }
    if (cur.missingFrom != null) {
      // 待っていたキーが出てきた。待った時間を記録し、気づいてから押す
      const waited = Math.round(q.T - cur.missingFrom);
      cur.rec.keyWaitMs += waited;
      S.anomaly('key-late', { key, problem: pr.key, why: cur.missingWhy, waitedMs: waited });
      cur.missingFrom = null;
      cur.nextAt = S.T() + persona.react();
      continue;
    }

    const pt = aim(target, rng, vp);
    const isLast = intent === 'ok' && idx === keys.length - 1;
    const nextKey = intent === 'guided' ? (cur.guided.seq[cur.guided.step + 1] || key) : keys[idx + 1] != null ? keys[idx + 1] : key;
    const nextGap = isLast ? null : persona.keyGap(key, nextKey);
    let hold = 0;
    if (intent === 'ok' && !isLast && ctl.rollover > 0 && rng.chance(ctl.rollover)) {
      hold = nextGap + rng.range(40, 90);   // 次のキーを押すまで離さない
    } else if (ctl.holdRatio > 0 && rng.chance(ctl.holdRatio)) {
      hold = Math.min(persona.hold(), nextGap == null ? 1e9 : nextGap - 60);
      if (hold < 25) hold = 0;
    }

    const planned = cur.planned ? cur.nextAt : null;
    const late = S.T() - cur.nextAt;
    await S.sleepUntil(cur.nextAt - S.tapLat);
    const stats0 = { miss: statNum(q.st, 'miss'), ok: statNum(q.st, 'ok'), n: statNum(q.st, 'n') };
    const evFrom = S.rec.events.length;
    let call;
    try {
      call = await S.touch.press(pt.x, pt.y, hold);
    } catch (e) {
      // ページの移動中などでタッチを送れなかった：次の周で状況を見直す
      S.log(`タッチを送れなかった: ${e && e.message ? e.message.split('\n')[0] : e}`);
      await sleep(100);
      cur.nextAt = S.T();
      cur.planned = false;
      continue;
    }
    cur.rec.taps++;
    // 正解・ミスになるはずのタップは、結果を確かめる前に連写を始める（確かめてからでは最初の1枚が遅れる）。
    // 押す前から撮り始めることはしない：撮影がタッチの到達を 20ms ほど遅らせてしまうため
    // 打ち方のまちがい（form）・案内に従うキーは、ミスにならないはずなので撮らない（ゲームが form イベントを積めば、そちらで撮れる）
    const expect = intent === 'form' || intent === 'guided' ? null : intent !== 'ok' ? 'miss' : isLast ? 'correct' : null;
    const ref = {};
    if (expect) S.maybeBurst(expect, { T0: call.callT + S.tapLat, note: `${pr.text || pr.key}`, ref });

    const res = await observe(S, cur, idx, intent, call, { stats0, evFrom, hold, expectKey: key });
    const tapT = res.tap ? res.tap.T : call.callT + S.tapLat;
    const moved = res.out === 'stale' || res.out === 'changed';   // 押した時には、もう別の問題・別の場面だった
    if (ref.burst) {
      ref.burst.T0 = tapT;
      const got = res.out === 'done' ? 'correct' : res.out === 'soft' ? 'miss' : res.out;
      if (got !== expect) {
        ref.burst.note = `${ref.burst.note || ''}（予想は ${expect}、実際は ${got}）`;
        ref.burst.got = got;
      }
    }
    if (res.tap) {
      // タップが届くまでの遅れを実測して、次の予定に織り込む
      learnLat(S, res.tap.T - call.callT);
      if (planned != null && late <= 0) S.rec.timing.push(Math.round((res.tap.T - planned) * 10) / 10);
      else if (planned != null) S.rec.late.push(Math.round(late));
      if (res.tap.key !== key) {
        // 場面が変わった直後なら、キーがあった場所に別のもの（結果の画面のボタンなど）が出ていて、それを押している
        if (moved) S.anomaly('stale-tap', { wanted: key, hit: res.tap.key, act: res.tap.act, el: res.tap.el, problem: pr.key, tapT: Math.round(res.tap.T), at: res.tap.scene, now: res.st ? res.st.scene : null });
        else S.anomaly('mis-hit', { wanted: key, hit: res.tap.key, el: res.tap.el, problem: pr.key });
      }
    } else if (!moved) {
      S.anomaly('tap-lost', { key, problem: pr.key });
    }
    if (cur.firstTapT == null) cur.firstTapT = tapT;
    cur.lastTapT = tapT;
    cur.lastKey = key;

    if (res.out === 'accepted') {
      cur.dropStreak = 0;
      cur.typedLocal = idx + 1;
      cur.lastTyped = idx + 1;
      cur.nextAt = tapT + nextGap;
      cur.planned = true;
      if (intent === 'guided') {
        cur.guided.step++;
      } else if (intent === 'form') {
        // 分子から打っている途中の数字は受理される（契約どおり）。最後まで受理されたら、あとの結果を 'form' のものとして数える
        att.step++;
        if (att.step >= att.seq.length) { cur.pendingKind = 'form'; cur.formKind = att.form; cur.attempt = { wrongAt: -1, wrongKey: null }; }
      } else if (intent !== 'ok') {
        // 分数の答えでは、ちがう数字が「約分前の分母の途中」として受理されることがある。子どもは気づかずに続きを打つ
        if (cur.isFrac) {
          cur.pendingKind = intent;
          const w = persona.eraseWait(false);
          if (w != null) { cur.eraseAt = tapT + w; cur.nextAt = Math.max(cur.nextAt, cur.eraseAt + 200); }
        }
        else S.anomaly('wrong-key-accepted', { key, expected: keys[idx], problem: pr.key });
        cur.attempt = { wrongAt: -1, wrongKey: null };
      }
    } else if (res.out === 'done') {
      // ちがう数字が受理されたまま正解になった：判定がまちがった答えを通している
      if (cur.pendingKind && cur.pendingKind !== 'form') S.anomaly('wrong-key-accepted', { problem: pr.key, keys: keys.join(''), kind: cur.pendingKind, note: 'ちがう数字が受理されたまま正解になった' });
      solvedNow(cur, tapT);
      cur = null;
    } else if (res.out === 'pending') {
      // 最後のキーは受理されたが、正解の合図がまだ無い。ループの頭で合図を待つ（来なければ no-confirm）
      cur.typedLocal = keys.length;
      cur.pending = { stats0, evFrom, tapT };
    } else if (res.out === 'miss' || res.out === 'soft') {
      // 正しいキーを押したのにミス・form になったとき：その前に、ちがう数字が受理されたまま進んでいたなら、そのまちがいの続き
      const derailed = !!cur.pendingKind && (intent === 'ok' || intent === 'guided');
      const kind = intent === 'ok' || intent === 'guided' ? (cur.pendingKind || 'unexpected') : intent;
      // soft＝違うキーを押したが、ゲームはミスに数えなかった（一の位から打った、分数の打ち方、など）。子どもの側は同じように考え直す
      if (res.out === 'soft') cur.rec.softMisses++; else cur.rec.misses++;
      cur.rec.missKinds.push(res.out === 'soft' ? 'soft' : kind);
      cur.rec.missT.push(Math.round(tapT));
      if (intent === 'order') cur.rec.onesFirst = res.out === 'soft' ? 'forgiven' : 'counted';
      if (kind === 'form') cur.rec.formErr = { kind: intent === 'form' ? att.form : cur.formKind, result: res.out === 'soft' ? 'forgiven' : 'counted' };
      // form の「分の」ぬけ（slash）は、分母が残る。ゲームの typed に合わせる
      cur.typedLocal = res.st && typeof res.st.typed === 'number' && res.st.problem && S.problemId(res.st.problem) === cur.id ? res.st.typed : 0;
      cur.lastTyped = cur.typedLocal;
      cur.dropStreak = 0;
      if (derailed && res.out === 'soft' && cur.typedLocal > 0) {
        // ゲームは入力を残したまま、打ち方の案内を出した（約分前の分母に見えている）。案内に一度だけ従う：「分の」→ 分子。
        // それでも進まなければ、もう打つものが無い（ゲームの助けが入力を消すのを待つ）
        const fr = fractionKeys(keys);
        if (!cur.guided && fr) { cur.guided = { seq: ['/'].concat(fr.num), step: 0 }; cur.rec.guided = (cur.rec.guided || 0) + 1; }
        else if (cur.guided) cur.guided.step = cur.guided.seq.length;
        else cur.guided = { seq: [], step: 0 };
      } else {
        cur.pendingKind = null;
        cur.guided = null;
      }
      if (kind === 'unexpected') S.anomaly(res.out === 'soft' ? 'unexpected-soft' : 'unexpected-miss', { key, idx, problem: pr.key, keys: keys.join('') });
      const revealed = !!(res.st && res.st.problem && res.st.problem.revealed);
      if (revealed) { cur.copying = true; cur.rec.revealed = true; }
      const a = persona.afterMiss({ kind: cur.guided ? 'form' : kind, misses: cur.rec.misses + cur.rec.softMisses, revealed, keys });
      cur.attempt = cur.guided ? { wrongAt: -1, wrongKey: null } : a.attempt;
      cur.nextAt = tapT + Math.max(a.waitMs, AFTER_MISS_MIN);
      cur.planned = true;
      const mg = !revealed && res.out === 'miss' && persona.moreGap ? persona.moreGap() : null;
      if (mg != null) cur.moreAt = tapT + Math.max(AFTER_MISS_MIN, mg);
    } else if (res.out === 'stale') {
      // 押す直前に問題が入れ替わっていて、前の問題の答えを新しい問題に打った
      const x = res.extra;
      cur.rec.staleTaps++;
      S.anomaly('stale-key', { key, problem: pr.key, into: x.into, result: x.miss ? 'miss' : x.accepted ? 'accepted' : 'none', afterSwapMs: x.afterMs });
      carry = { pid: x.pid, miss: x.miss, T: tapT };
      close(cur, 'replaced', tapT);
      cur = null;
    } else if (res.out === 'blocked') {
      // 押す直前に accepting=false になっていて、無視された。打てるようになるのを待つ（上の「打てない」の分岐へ）
      cur.rec.blockedTaps++;
      S.anomaly('tap-blocked', { key, idx, problem: pr.key });
      cur.blockedFrom = tapT;
      cur.nextAt = S.T();
      cur.planned = false;
    } else if (res.out === 'ignored') {
      // ゲームが「無視した」と知らせてきた（ミス直後の 350ms など）。少し待って押し直す
      cur.rec.ignoredTaps++;
      cur.nextAt = tapT + AFTER_MISS_MIN;
      cur.planned = false;
    } else if (res.out === 'dropped') {
      cur.rec.drops++;
      S.anomaly('dropped', { key, idx, problem: pr.key, hit: res.tap ? res.tap.key : null, el: res.tap ? res.tap.el : null });
      if (++cur.dropStreak >= 4) {
        if (giveUp(cur, tapT, 'dropped')) return done({ reason: 'stuck', key: pr.key }, p);
        cur = null;
        continue;
      }
      cur.nextAt = S.T() + persona.react() + 150;   // 「あれ？」と気づいて押し直す
      cur.planned = false;
    } else {
      // 問題が消えた・場面が変わった：次の周で拾い直す
      cur.nextAt = S.T();
      cur.planned = false;
    }
  }
}

// タップを出してからページに届くまでの遅れの見積もりを、実測で更新する。
// 最初の数回は実測を強く信じ、その後はゆっくり追従する。
// 描画の重いページ（ヘッドレスのソフトウェア描画で 30fps を切るようなゲーム）では遅れが 100ms を超えるので、上限は広めに取る。
// 上限が小さいと、重いゲームほどタップが遅れて届き、考えた時間が一律に長く出る（実機の速さとは関係のない、測る側の都合のずれ）
function learnLat(S, lat) {
  if (S.rec.tapLat.length < 20000) S.rec.tapLat.push(Math.round(lat * 10) / 10);
  const k = Math.max(0.2, 1 / (++S.tapLatN + 1));
  S.tapLat = Math.max(0, Math.min(150, S.tapLat * (1 - k) + Math.min(lat, 250) * k));
}

// となりのキー（打ち間違いで押してしまう相手）
function neighbour(all, key, rng) {
  const vis = all.filter((k) => k.visible && !k.covered);
  const me = vis.find((k) => k.key === key);
  if (!me) return null;
  const cx = me.x + me.w / 2;
  const cy = me.y + me.h / 2;
  const near = vis.filter((k) => k !== me && Math.hypot(k.x + k.w / 2 - cx, k.y + k.h / 2 - cy) < Math.max(me.w, me.h) * 1.7);
  return near.length ? rng.pick(near) : null;
}

// --plays の回数に届いたあと：何も押さずに、終わりの時刻（S.stopAt）まで画面を眺める（記録は続ける）
async function lookOn(S) {
  while (S.T() < S.stopAt && !S.closed && !S.pageClosed && !S.crashed) {
    await sleep(Math.min(120, Math.max(0, S.stopAt - S.T())));
    await S.poll();
  }
}

/*
 * タップの結果を見る。→ { out, tap, st, extra }
 *   out: 'accepted' 受理／'done' 正解／'miss' ミス／'soft' 数えないミス（order・unreduced・form）／'dropped' 反応なし／
 *        'stale' 押した時には次の問題に入れ替わっていた／'blocked' 押した時には accepting=false だった／
 *        'ignored' ゲームが無視したと知らせてきた／'changed' 問題が消えた・場面が変わった／
 *        'pending' 最後のキーまで受理されたが、正解の合図がまだ無い
 * 判定に使うのは state()（typed・problem・accepting・stats）と、あれば events。どれか1つでも動けば分かるようにしてある。
 * タップがページに届いた（pointerdown を確認できた）あとの状態だけで判定する：届く前の状態で決めると、
 * 「入れ替わったので何もしなかった」と思い込んだあとでタップが届き、ゲームだけがミスを数える、ということが起きる。
 */
async function observe(S, cur, idx, intent, call, ctx) {
  const until = S.T() + OBSERVE_MS;
  const len = cur.keys.length;
  const isLast = idx === len - 1;
  // ゲームが「正解した」を自分から知らせてくるか（stats.n か stats.ok が数、または correct イベントを積んだことがある）
  const canSignal = ctx.stats0.n != null || ctx.stats0.ok != null || (S.rec.eventCounts.correct || 0) > 0;
  let tap = null;
  let probed = false;
  let last = null;
  let blocked = false;
  let ignored = false;
  let seenChange = false;
  let full = false;
  for (;;) {
    const p = await S.poll();
    if (!tap) tap = S.findTap(call);
    const st = p.st;
    if (st) last = st;
    let out = null;
    let extra = null;
    if (st && !tap) {
      const pr0 = st.problem;
      if (!(pr0 && p.pid === cur.id)) seenChange = true;
    }
    if (st && tap) {
      const pr = st.problem;
      const same = !!pr && p.pid === cur.id;
      let evMiss = false;
      let evCorrect = false;
      let evKey = false;
      let evSoft = false;   // ゲームが「ミスには数えないが、受け取らなかった」と知らせてきた
      let respT = null;     // ゲームが反応した時刻（イベントに時刻があればそれ。無ければ、変化に気づいた時刻）
      for (let i = ctx.evFrom; i < S.rec.events.length; i++) {
        const e = S.rec.events[i];
        if (e.type === 'miss' || (e.type === 'key' && e.ok === false)) evMiss = true;
        else if (e.type === 'order' || e.type === 'unreduced' || e.type === 'form') evSoft = true;
        else if (e.type === 'ignored') { ignored = true; continue; }
        else if (e.type === 'correct') evCorrect = true;
        else if (e.type === 'key') evKey = true;
        else continue;
        if (respT == null && e._t != null) respT = e._t;
      }
      const missSig = evMiss || (ctx.stats0.miss != null && statNum(st, 'miss') != null && statNum(st, 'miss') > ctx.stats0.miss);
      const typed = typeof st.typed === 'number' ? st.typed : null;
      // 最後のキーを押したら、その回の集計が 0 から数え直しになった：答えたことで次の回が始まった（待機・結果の画面に次の1問目を出すゲーム）
      const nNow = statNum(st, 'n');
      const restart = isLast && intent === 'ok' && !evMiss && tap.key === ctx.expectKey && ctx.stats0.n != null && nNow != null && nNow < ctx.stats0.n;
      const okSig = evCorrect || restart || (ctx.stats0.n != null && nNow > ctx.stats0.n) || (ctx.stats0.ok != null && statNum(st, 'ok') > ctx.stats0.ok);
      // 押した時に出ていたのは、もう次の問題だったか（次の問題の shownAt が、タップの届いた時刻より前）。
      // 正解して次の問題が出た場合は、shownAt がタップより後になる（同じ時計なら 0.1ms 単位で比べられる。Date.now() の時計は粗いので甘めに）
      const newShown = !same && pr ? S.shownT(pr, p) : null;
      const eps = pr && typeof pr.shownAt === 'number' && Math.abs(pr.shownAt - p.now) < 3.6e6 ? 0.5 : 3;
      const stale = !okSig && newShown != null && newShown < tap.T - eps;
      if (stale) {
        out = 'stale';
        extra = { pid: p.pid, into: pr.key, miss: missSig, accepted: !missSig && typed != null && typed > 0, afterMs: Math.round(tap.T - newShown) };
      } else if (intent !== 'ok') {
        // ゲームが「ミスには数えない」と知らせてきたら（order / unreduced / form）、入力が消されていても soft
        if (missSig || (same && pr.revealed && !cur.copying)) out = 'miss';
        else if ((evSoft || ignored) && same) out = 'soft';
        // 打ち方のまちがい（form）で入力を戻されたが、ゲームの申告するミスは増えていない：イベントを積まないゲームでも soft
        else if ((intent === 'form' || intent === 'guided') && same && typed != null && typed !== idx + 1 && typed !== idx && ctx.stats0.miss != null) out = 'soft';
        else if (same && typed === 0 && idx > 0) out = 'miss';
        else if (okSig) out = 'done';
        else if (same && typed === idx + 1) out = 'accepted';
        else if (!same) out = 'changed';
      } else if (isLast) {
        // 最後のキー：正解の合図を最優先（正解と同時に typed を 0 に戻すゲームを、ミスと取り違えないため）
        if (okSig) out = 'done';
        else if (missSig) out = 'miss';
        else if (evSoft && same) out = 'soft';
        // 全部受理された。正解を知らせてくるゲームなら、その合図を待つ（合図が無いまま「解けた」とは数えない）
        else if (same && typed === len) { if (canSignal) full = true; else out = 'done'; }
        // 問題が替わった・消えたのに、正解の合図が無い。合図を出せるゲームなら、解けていない（時間切れ・場面の終わりと重なった）
        else if (!same) out = canSignal ? 'changed' : 'done';
        else if (typed === 0 && idx > 0) out = st.accepting ? 'miss' : 'done';
      } else {
        if (missSig) out = 'miss';
        else if (evSoft && same) out = 'soft';
        else if (same && typed === 0 && idx > 0) out = 'miss';
        else if (same && (typed === idx + 1 || (typed == null && evKey))) out = 'accepted';
        else if (!same) out = okSig ? 'done' : 'changed';
      }
      // 何も起きていない：届いた時に accepting=false だったなら、取りこぼしではなく「打てない間に打った」
      if (!out && same && st.accepting === false && (typed == null || typed === idx)) blocked = true;
      // 押している間（まだ離していない）に反応したか＝ pointerdown で即反応しているか
      if (out && out !== 'changed' && out !== 'stale' && ctx.hold >= 30 && !probed) {
        probed = true;
        S.rec.pressProbe.n++;
        if ((respT != null ? respT : p.T) - tap.T < ctx.hold - 4) S.rec.pressProbe.before++; else S.rec.pressProbe.after++;
      }
    }
    if (out) return { out, tap, st, extra };
    // 押している時間が長いときは、離したあとの反応（click で動くゲーム）も見届ける
    if (S.T() >= Math.max(until, tap ? tap.T + ctx.hold + 120 : 0)) break;
    await sleep(8);
  }
  // タップが届いた記録が無い：ページが移動した・問題が消えた、なら取りこぼしではない
  if (!tap) return { out: seenChange || !last ? 'changed' : 'dropped', tap, st: last };
  if (full) return { out: 'pending', tap, st: last };
  if (blocked) return { out: 'blocked', tap, st: last };
  // 何も変わらなかった。わざと違うキーを押して、それがキーに届いていたなら、ゲームが「ミスに数えない」と判断した
  // （一の位から打った＝order、ミス直後の無視、など）とみなす
  // 打ち方のまちがい（form）の「分の」ぬけは、分母が残ったまま（typed が変わらない）なので、位置を問わない
  if (intent !== 'ok' && (idx === 0 || intent === 'form' || intent === 'guided') && tap.key === ctx.expectKey) return { out: 'soft', tap, st: last };
  if (ignored) return { out: 'ignored', tap, st: last };
  return { out: 'dropped', tap, st: last };
}

/** いま見えていて押せる act の一覧。→ [{ name, x, y, w, h, text }] */
async function visibleActs(page) {
  const S = Session.of(page);
  const r = await S.poll({ acts: true });
  return (r.acts || []).filter((a) => a.visible && !a.covered && !a.disabled);
}

/**
 * [data-kg-act="name"] が見えていればタップする。
 * @param {{wait?:number, hold?:number}} [opts] wait: 現れるのを待つ上限 ms
 * @returns {Promise<boolean>} 押せたら true
 */
async function tapAct(page, name, opts) {
  const S = Session.of(page);
  const o = opts || {};
  const until = S.T() + (o.wait || 0);
  for (;;) {
    const acts = await visibleActs(page);
    const a = acts.find((x) => x.name === name);
    if (a) {
      const scene = S.obs.scene;
      const call = await S.touch.press(a.x + a.w / 2, a.y + a.h / 2, o.hold || 0);
      S.rec.acts.push({ T: Math.round(call.callT), name, scene, text: a.text });
      S.log(`tap act "${name}" (${scene})`);
      // メニューのタップでも遅れを測っておく（その回の最初のキーから、予定の時刻に合わせられるように）
      await S.poll();
      const tap = S.findTap(call);
      if (tap) learnLat(S, tap.T - call.callT);
      return true;
    }
    if (S.T() >= until || S.closed || S.pageClosed) return false;
    await sleep(100);
  }
}

/** scene が指定のもの（文字列・配列・関数）になるまで待つ。→ state。時間切れなら例外 */
async function waitScene(page, scene, timeout) {
  const S = Session.of(page);
  const until = S.T() + (timeout == null ? 10000 : timeout);
  const ok = typeof scene === 'function' ? scene : (s) => (Array.isArray(scene) ? scene.indexOf(s) >= 0 : s === scene);
  let last = null;
  for (;;) {
    const p = await S.poll();
    if (p.st) { last = p.st.scene; if (ok(p.st.scene, p.st)) return p.st; }
    if (S.closed || S.pageClosed) throw new Error('waitScene: ページが閉じた');
    if (S.T() >= until) {
      const e = new Error(`waitScene: ${timeout == null ? 10000 : timeout}ms 待っても scene が ${typeof scene === 'function' ? '条件' : JSON.stringify(scene)} にならない（いまは ${JSON.stringify(last)}）`);
      // 決めた時間（--seconds）を使い切っていた：ゆっくりな役が、合戦の途中で時間になっただけ。ゲームの不具合でも進め方の失敗でもない（run.js が分けて書く）
      if (S.timeLeft() <= 0) { e.outOfTime = true; e.scene = last; }
      throw e;
    }
    await sleep(40);
  }
}

/**
 * 既定の進み方：答えられる問題が出ていれば解く（playProblems）。出ていなければ、見えている act を
 * start / play / next / retry / ok / continue / resume / battle の優先順で押す。ms が過ぎたら戻る。
 * @param {{ms:number, hold?:number, rollover?:number, prefer?:string[], priority?:string[], player?:string}} opts
 *   prefer: 優先順の先頭に足す act の名前（例 ['game-nobori', 'drills']）。priority: 優先順そのものを置き換える
 */
async function playDefault(page, persona, opts) {
  const S = Session.of(page);
  const o = opts || {};
  const endAt = S.T() + o.ms;
  // セッションの打ち切り（--plays の回数に届いた・制限時間）が先に来たら、そこで終わる
  const over = () => S.T() >= Math.min(endAt, S.stopAt);
  const left = () => Math.max(0, Math.min(endAt, S.stopAt) - S.T());
  const priority = (o.prefer || []).concat(o.priority || ACT_PRIORITY);
  const player = o.player || S.opts.player || null;
  const others = ['aoi', 'yuki', 'guest'].filter((x) => x !== player);
  const isPlayerAct = (name, id) => name === id || new RegExp(`[-:_]${id}$`).test(name);
  let lastAct = null;
  let sameCount = 0;
  let stuckNoted = null;
  let idleSince = S.T();
  let noHookWarned = false;
  while (!over() && !S.closed && !S.pageClosed && !S.crashed) {
    // --plays の回数に届いた：次の回を始めない（ボタンも押さない・問題も解かない）。結果の画面を眺めて終わる
    if (S.playsReached) { await lookOn(S); break; }
    const p = await S.poll();
    const st = p.st;
    if (answerable(st) || forkOf(st)) {
      const r = await playProblems(page, persona, { until: { ms: left() }, hold: o.hold, rollover: o.rollover, waitPlayMs: 0, stallActs: priority });
      idleSince = S.T();
      lastAct = null; sameCount = 0;
      if (r.reason === 'time' || r.reason === 'closed') break;
      if (r.reason === 'stuck') {
        // 同じ問題で進めなくなった。その問題が出ているあいだは待つしかない（子どもも同じ）。問題が替わったら続きを解く
        const sid = S.obs.id;
        if (stuckNoted !== sid) { stuckNoted = sid; S.anomaly('stuck', { problem: r.key, why: S.stuck ? S.stuck.why : null }); }
        while (!over() && !S.closed && !S.pageClosed && S.obs.id === sid) { await sleep(200); await S.poll(); }
        continue;
      }
      if (r.reason === 'stalled') {
        // 打てないまま止まっていて、押せるボタンがある（結果の画面、レベルアップの確認など）：優先順に1つ押す
        const name = priority.find((n) => r.acts.indexOf(n) >= 0) || r.acts[0];
        await sleep(Math.min(persona.menuDelay(), left()));
        if (!over()) await tapAct(page, name);
        await sleep(300);
      }
      continue;
    }
    if (!st && !noHookWarned && S.T() - idleSince > 5000) { noHookWarned = true; S.anomaly('no-hook', { note: 'window.__KG.state() が読めない' }); }
    const acts = await visibleActs(page);
    let pickAct = null;
    // プレイヤー選びのボタン（名前が id そのもの、または -aoi / :aoi / _aoi で終わる）
    if (player) pickAct = acts.find((a) => isPlayerAct(a.name, player)) || null;
    if (!pickAct) for (const name of priority) { pickAct = acts.find((a) => a.name === name); if (pickAct) break; }
    if (!pickAct && S.T() - idleSince > 4000) {
      // 知っている名前のボタンが無いまま進まない：危なくない名前のもの（ほかの子の名前も除く）を順に試す
      const safe = acts.filter((a) => !ACT_NEVER.test(a.name) && !others.some((x) => isPlayerAct(a.name, x)));
      if (safe.length) { pickAct = safe[sameCount % safe.length]; S.anomaly('nav-guess', { scene: st ? st.scene : null, tried: pickAct.name, visible: acts.map((a) => a.name) }); }
      else if (S.T() - idleSince > 8000 && acts.some((a) => ACT_BACK.test(a.name))) {
        // 行き止まり（「もどる」しか無い画面）：もどる
        pickAct = acts.find((a) => ACT_BACK.test(a.name));
        S.anomaly('nav-back', { scene: st ? st.scene : null, tried: pickAct.name, visible: acts.map((a) => a.name) });
      } else if (S.T() - idleSince > 8000) {
        // 押せるものが何も無い：子どもは画面のどこかを押してみる（「タップしてスタート」など）
        S.anomaly('nav-blind-tap', { scene: st ? st.scene : null, visible: acts.map((a) => a.name) });
        await S.touch.press(S.viewport.width / 2, S.viewport.height / 2, 0);
        idleSince = S.T() - 5000;
        await sleep(800);
        continue;
      }
    }
    if (!pickAct) { await sleep(120); continue; }
    if (lastAct === pickAct.name + '@' + (st ? st.scene : '')) sameCount++; else sameCount = 0;
    lastAct = pickAct.name + '@' + (st ? st.scene : '');
    if (sameCount === 6) S.anomaly('nav-stuck', { scene: st ? st.scene : null, act: pickAct.name, note: '同じボタンを押し続けても場面が変わらない' });
    // 子どもがボタンを見つけて押すまでの間。その間に問題が出たら、押すのをやめて解く
    const pressAt = S.T() + Math.min(persona.menuDelay(), left());
    let cancelled = false;
    while (S.T() < pressAt) {
      await sleep(Math.min(80, Math.max(0, pressAt - S.T())));
      const q = await S.poll();
      if (answerable(q.st)) { cancelled = true; break; }
    }
    if (cancelled || over()) continue;
    const sceneBefore = st ? st.scene : null;
    if (!(await tapAct(page, pickAct.name))) continue;
    // 押した結果（場面が変わる／ボタンが消える／問題が出る）を少し待つ
    const t1 = S.T() + 1500;
    while (S.T() < t1) {
      const q = await S.poll({ acts: true });
      const still = (q.acts || []).some((a) => a.name === pickAct.name && a.visible && !a.covered);
      if ((q.st ? q.st.scene : null) !== sceneBefore || !still || answerable(q.st)) { idleSince = S.T(); break; }
      await sleep(60);
    }
  }
}

module.exports = { playProblems, playDefault, tapAct, visibleActs, waitScene, ACT_PRIORITY };
