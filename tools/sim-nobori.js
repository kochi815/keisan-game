#!/usr/bin/env node
'use strict';
/*
 * ほしのぼりの早回し。本物の nobori/tune.js・flow.js・meta.js・game.js・frame.js を、DOM なし・時間を早回しで動かす
 * （ギア・高度・ゴースト・ゾーンの調整用。絵と音は空の受け皿に流す）。子どもの役は tools/playtest/lib/personas.js
 * （ボットと同じ定義）なので、「あおい役・ゆき役・目安より遅い子」の速さと誤答率はブラウザのボットとそろう。
 * 最後はかならず本物のボット（tools/playtest/run.js）で確かめること。
 *
 *   node tools/sim-nobori.js                              4つの役 × 乱数3つ × 21 プレイ（7日）。同じ速さの子（--steady）と
 *                                                         毎回 3% ずつ速くなる子（--improve 0.03）の両方を回して、合格基準を判定する
 *   node tools/sim-nobori.js --persona aoi_slow --plays 10 --seeds 5 --steady
 *   node tools/sim-nobori.js --persona yuki --improve 0.03 --plays 20 --day-every 3
 *   node tools/sim-nobori.js --persona aoi --seeded 21     tools/seed-profile.js の「3週間遊んだ子」の学習記録から始める
 *   node tools/sim-nobori.js --persona yuki --dump /tmp/yuki.txt --plays 20   1プレイぶんの出題を1問1行で書き出す（読む用）
 *   node tools/sim-nobori.js --persona aoi -v --plays 1    1プレイのイベントを時刻順に表示
 *   node tools/sim-nobori.js --set GEAR_NEED=[0,2,3,6,9]   tune.js の値を差しかえて回す（何個でも）
 *   node tools/sim-nobori.js --persona yuki_slow --toku pi --plays 42 --natural --seeds 12   22 回目から「とっくん」を選びつづける。選んだ計算が1プレイに何問出たか・
 *                                                         おまかせの回（--toku なし）と高度がどれだけちがうかを見る（どの組でも ±15% に入れる）
 *
 * オプション:
 *   --persona 名前[,名前]   aoi / yuki / aoi_slow / yuki_slow / fast / slow（既定は前の4つ）
 *   --plays N               1人が続けて遊ぶ回数（既定 21）    --seeds N / --seed K   乱数の数（既定 3）／はじめの番号（既定 1）
 *   --steady                同じ式を何度見ても速く・正確にならない子（＝同じ速さの子。ボットの「覚える」を切る）
 *   --improve R             プレイごとに考える時間とキー間隔が (1−R) 倍になる子（--steady を含む）
 *   --day-every N           N プレイごとに次の日にする（既定 3。ゴーストのブロンズ・シルバー・ゴールドが回る）。0 でずっと同じ日
 *   --look MS               結果の画面を眺める時間（既定 3500）
 *   --toku ID [--toku-from N]  N 回目（既定 22）から、とっくんの組（tune.js の TOKU）を選びつづける
 *   --json                  プレイごとの数字を JSON で出す
 *
 * 合格基準（引数なしのとき判定して、終了コードで返す。乱数が少ないと平均が ±10% ほどゆれるので、決めるときは --seeds 20 以上で）:
 *   同じ速さの子：1日目の平均と 5〜7 日目の平均の差が ±15% 以内・1日目の最高を1週間こえない子が 25% 以下／速くなる子：+5% 以上の右上がり／
 *   良い知らせ（勝ち・図鑑・なかま・こくふく・★・のびた・いちばん はやい・見つけた星座）が1つも無い回が 3% 以下・2回続けて負けたあとの勝率 60% 以上／
 *   結果に秒数を出した計算が、その回に1問も出ていない回が 0（news.js）・出だしの連鎖が 4 問以上の回が 95% 以上（flow.js の begin）／
 *   遅い子（aoi_slow・yuki_slow）：ギア5 が合計 8 秒以上のプレイが 7 割以上／速い子（aoi・yuki）：ギア3 まで 15 秒以内・
 *   ギア5 に届くのが中央 20〜45 秒・合計 10 秒以上／実時間の中央 85〜115 秒／時計の停止 31 秒以内／
 *   並べ方（flow.js。プレイテスト1周目）：ばね雲のすぐ次に ふみきり星が来ない・「ぬいた！」の大きな合図は1プレイに 2 回まで・
 *   小5の1回目に 小数か受験の計算（分数・3.14・割合・逆算…）が必ず出る・考えている途中（ミスなし）で答えが出る ふみきり星が 5% 以下／
 *   基準高度（meta.js の ref）は 4 回目で決まり、10 回目までは下がることだけ・上がるのは そらランクだけ（checkRef。作った高度の並びで確かめる）
 *
 * 「出題」の行：受験の計算の数（1回目・2〜3回目・4〜10回目。小数は別）／流星ダッシュ1問の中央と 8 秒こえ（はじめの4回）／
 *   夕やけまでの秒（はじめの4回の中央・90%）／星空に入ってから終わりまで（中央。後半は空の絵が天の川に変わる）。
 *
 * 「あつめるもの」の行（collect.js）：図鑑の数（3回目まで・さいご）／たびのゴール m／キャラクターと月に届いたプレイ（中央値と、届いた乱数の数）。
 *   月まで見るには --plays 70 --day-every 3 くらいで回す（判定には使わない）
 *
 * 「ゾーンの長い目」の行（--plays 30 以上のとき）：11 回目から先で、オーロラか月まで着いた回の割合（子ごとの 10〜90% の幅）と、20 回に 1 回も着かない子の割合。
 *   見るときは --steady --plays 50 --seeds 14 で。1回の高度は同じ力でも ±20〜30% ゆれるので、1人・1系列の並びで「下がった」と決めない
 *
 * 見出しの意味: 高度 m／問・ミス／S%（速さランクつきの正解のうち S の割合）／ギア3・ギア5 に届いた秒（実時間）／
 *   ギア5計（秒）／実時間（1問目の1打目から結果まで）／停止（ふみきり星で時計が止まっていた秒）／延長の問数／相手と勝ち負け／ゾーン
 */
const path = require('path');
const fs = require('fs');
const cp = require('child_process');
const ROOT = path.join(__dirname, '..');
// 受験の計算（小5）と小数。数えるだけ
const EXAM = new Set(['frac_add_same', 'frac_add_diff', 'frac_sub_diff', 'frac_mul', 'frac_mul_int', 'frac_div', 'frac_reduce', 'frac_dec', 'pi_mul', 'inverse', 'mixed_ops', 'sq', 'gcd_lcm',
  'percent', 'ratio', 'unit_metric', 'unit_time', 'trick_25', 'trick_dist', 'mul_teens',
  'inv_easy', 't25_easy', 'pct_easy', 'pct_dec', 'frac_easy', 'ratio_easy', 'unit_easy', 'dist_easy']);      // さいごの8つは「入り口」（learn.js の LANES）
const DEC = new Set(['dec_add', 'dec_sub', 'dec_mul', 'dec_mul_int', 'dec_div', 'dec_easy']);
// 小2：2年生の しあげ と 3年生の先取り（flow.js の aheadStep が名指しで出す）、とても軽い計算
const CARRY = new Set(['sub_2d2d_b', 'add_2d2d_c', 'sub_100', 'mul_blank', 'sub_blank', 'div_basic', 'mul_tens', 'mul_2d1d_easy', 'div_rem']);
const LIGHT = new Set(['add_10', 'sub_10', 'comp_10', 'mul_1']);
const T_STOP_MAX = 31;   // ふみきり星で時計が止まる合計の上限（予算 24 秒。30 秒に届いたら、ゲームが途中でも時計を動かす）

function parseArgs(argv) {
  const a = { set: [] };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '-v') { a.v = true; continue; }
    if (!k.startsWith('--')) continue;
    const name = k.slice(2).replace(/-([a-z])/g, (m, c) => c.toUpperCase());
    const next = argv[i + 1];
    const val = next != null && !/^--?[a-z]/i.test(next) ? argv[++i] : '1';
    if (name === 'set') a.set.push(val); else a[name] = val;
  }
  return a;
}

// ====================================================================== 1人ぶん（子プロセスの中）
function runOne(o) {
  let simNow = 1000, dayShift = 0;
  const day0 = new Date(2026, 3, 6, 16, 0, 0).getTime();
  globalThis.performance = { now: () => simNow };
  Date.now = () => day0 + dayShift + simNow;
  const quiet = () => {};
  const warn = console.warn;
  console.warn = quiet;                                   // KG.Store の「新しく作った」などの知らせは出さない

  const L = require(path.join(ROOT, 'shared/learn.js'));
  const Store = require(path.join(ROOT, 'shared/store.js'));
  const pad = require(path.join(ROOT, 'shared/pad.js'));
  const personas = require(path.join(ROOT, 'tools/playtest/lib/personas.js'));
  const KG = (globalThis.KG = globalThis.KG || {});
  KG.Learn = L; KG.Store = Store; KG.Judge = pad.Judge || KG.Judge;
  KG.Platform = { paused: false, onPause() {}, onResume() {}, pause() {}, resume() {}, go() {}, tapGuard() {}, query() { return null; } };
  const NB = (globalThis.NB = globalThis.NB || {});
  const sink = () => new Proxy({}, { get: (t, k) => (k === 'landNote' ? () => 79 : k === 'beatPhase' ? () => null : k === 'view' ? () => null : quiet) });
  NB.Sfx = sink(); NB.UI = sink(); NB.Render = sink();
  ['tune.js', 'text.js', 'fx.js', 'stardata.js', 'stars.js', 'flow.js', 'toku.js', 'collect.js', 'meta.js', 'news.js', 'game.js', 'frame.js'].forEach((f) => {
    const file = path.join(ROOT, 'nobori', f);
    if (fs.existsSync(file)) require(file);
  });
  const T = NB.Tune, G = NB.Game, S = G.S;
  (o.set || []).forEach((s) => { const m = /^([\w.]+)=(.+)$/.exec(s); if (!m) return; const ks = m[1].split('.'); let t = T; while (ks.length > 1) t = t[ks.shift()]; t[ks[0]] = JSON.parse(m[2]); });

  const def = personas.DEFS[o.persona];
  if (!def || def.kind !== 'solver') throw new Error('知らない役: ' + o.persona);
  const who = personas.playerOf(o.persona);
  const steady = !!o.steady || o.improve > 0;
  const overrides = steady ? { learn: { speed: 0, acc: 0, maxSpeed: 0, maxAcc: 0 } } : {};
  const bot = personas.persona(o.persona, { seed: o.seed * 7919 + 13, overrides });
  let a = (o.seed * 2654435761) >>> 0;
  // エンジンの中で Math.random を使う所にも種をつける（同じ番号なら、いつ回しても同じ結果になる。運で合否が変わらない）
  let mr = (o.seed * 40503 + 977) >>> 0;
  Math.random = () => { mr = (mr + 0x9E3779B9) >>> 0; let t = mr; t = Math.imul(t ^ (t >>> 16), 0x21F0AAAD); t = Math.imul(t ^ (t >>> 15), 0x735A2D97); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; };
  const rng = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---- プロフィール（まっさら、または「何日か遊んだ子」）
  Store._useStorage(Store._memoryStorage());
  if (o.seeded > 0) {
    require(path.join(ROOT, 'tools/seed-profile.js')).build({ kid: who, days: o.seeded, end: Date.now() - 20 * 3600000, seed: o.seed, quiet: true });
    Store._forgetCache();
  }
  const profile = Store.load(who);
  if (o.seeded > 0 && profile.games && profile.games.nobori && o.keepSave !== true) delete profile.games.nobori;   // ゲームの保存はまっさら（学習の記録だけ持ち越す）
  G.init({ profile, rng });
  G.start();

  // ---- 役（ボットと同じ考え方：問題を見て計画 → 1キーずつ押す）
  const isDigit = personas.isDigit;
  let cur = null, lookUntil = 0, speed = 1, pauses = 0;
  function plan(h) {
    const p = h.problem, sk = L.skill(p.skill);
    const info = { key: p.key, keys: p.keys, tier: p.review ? 'core' : p.tier, targetMs: p.light ? Math.max(600, p.std - 350 * (p.keys.length - 1)) : sk && sk.targetMs > 0 ? sk.targetMs : 0, skillGrade: p.light ? null : sk ? sk.grade : null, revealed: p.revealed };
    const pl = bot.startProblem(info);
    return { key: p.key, shownAt: p.shownAt, attempt: pl.attempt, copy: pl.copy, nextAt: Math.max(p.shownAt, simNow) + (pl.thinkMs + pl.distractMs) * (pl.copy ? 1 : speed), formI: 0, missesSeen: 0, softSeen: countSoft(), stuckAt: simNow };
  }
  function countSoft() { let n = 0; for (let i = S.events.length - 1; i >= 0 && i > S.events.length - 40; i--) { const t = S.events[i].type; if (t === 'form' || t === 'order' || t === 'unreduced') n++; } return n; }
  function wrongNeighbor(k) { if (!isDigit(k)) return '5'; const d = Number(k); return String(d === 9 ? 8 : d + 1); }
  let pausedAt = 0;
  function botStep() {
    const h = G.hook();
    // 自動の一時停止（長くさわらなかった）：2.5 秒見てから「つづける」を押す（押さないと、その乱数の残りの回が進まない）
    if (h.scene === 'pause') {
      if (!pausedAt) pausedAt = simNow;
      if (simNow - pausedAt > 2500) { pausedAt = 0; pauses++; G.resume(); }
      return;
    }
    if (!h.problem) { cur = null; return; }
    if (h.scene === 'result' && simNow < lookUntil) return;
    if (!cur || cur.key !== h.problem.key || cur.shownAt !== h.problem.shownAt) cur = plan(h);
    if (!h.accepting) return;
    const keys = h.problem.keys, typed = h.typed;
    // 答えが見えた：考えている途中でも、気づいて写す（本物のボットと同じ。考え終わるまで待たせると、重い問題で 40 秒固まった）
    if (h.problem.revealed && !cur.copy) {
      const am = bot.afterMiss({ kind: 'wrong', misses: 2, revealed: true, keys });
      cur.copy = true; cur.attempt = am.attempt; cur.nextAt = simNow + am.waitMs; cur.stuckAt = simNow;
      return;
    }
    if (simNow < cur.nextAt) return;
    const at = cur.attempt;
    let key = keys[Math.min(typed, keys.length - 1)], kind = null;
    if (at.kind === 'form' && typed === at.from + cur.formI && cur.formI < at.seq.length) { key = at.seq[cur.formI++]; kind = 'form'; }
    else if (at.kind === 'order' && typed === 0) { key = at.wrongKey; kind = 'order'; }
    else if (at.wrongAt === typed && at.wrongKey != null) { key = at.wrongKey; kind = 'wrong'; }
    else if (bot.slips()) { key = wrongNeighbor(key); kind = 'slip'; }
    const missBefore = S.stats.miss, softBefore = countSoft(), nBefore = S.stats.n, typedBefore = typed;
    G.onKey(key);
    const h2 = G.hook();
    const solved = S.stats.n !== nBefore || !h2.problem || h2.problem.key !== cur.key || h2.problem.shownAt !== cur.shownAt;
    if (solved) { bot.learn(cur.key); cur = null; return; }
    const missed = S.stats.miss > missBefore, soft = countSoft() > softBefore;
    if (missed || soft) {
      const am = bot.afterMiss({ kind: missed ? (kind === 'slip' ? 'slip' : 'wrong') : (kind === 'order' ? 'order' : 'form'), misses: S.judge ? S.judge.misses : 1, revealed: !!h2.problem.revealed, keys });
      cur.attempt = am.attempt; cur.copy = am.copy; cur.formI = 0;
      cur.nextAt = simNow + Math.max(420, am.waitMs);
      cur.stuckAt = simNow;
      return;
    }
    if (kind === 'form' && cur.formI >= at.seq.length) cur.attempt = { wrongAt: -1, wrongKey: null };   // 受理されてしまった：そのまま続きを打つ
    if (h2.typed !== typedBefore) cur.stuckAt = simNow;
    cur.nextAt = simNow + bot.keyGap(key, keys[Math.min(h2.typed, keys.length - 1)]) * speed;
  }

  // ---- 進める
  const plays = [], dump = [];
  // 並べ方の数字（プレイごと）
  const newMix = () => ({ exam: 0, dec: 0, dash: [], afterSpring: 0, springs: 0, pass: 0, heavy: 0, early: 0, sunset: null, stars: null,
    carry: 0, light: 0, timedHeavy: 0, starAt: null, dashEnd: 0, words: 0, quiet: 0, lastShow: 0, passAt: null, launch: 0, asks: {} });
  let tokuAt = 0, mix = newMix(), sprung = false, curKind = '', curHeavy = false, first = '';
  let ei = 0, frames = 0, ranks = {}, t0 = 0, playNo = 0, curDump = null, discards = 0;
  const maxFrames = 60 * 60 * 6 * o.plays;
  if (o.dump) {
    const d0 = L.discard;
    L.discard = function (st, p) { const r = d0.call(L, st, p); if (r) discards++; return r; };
  }
  while (plays.length < o.plays && frames < maxFrames) {
    simNow += 1000 / 60; frames++;
    speed = Math.pow(1 - (o.improve || 0), plays.length);
    if (tokuAt && simNow > tokuAt) { tokuAt = 0; NB.Toku.pick(S.save, o.toku, Date.now()); G.setToku(); }      // 結果の画面で「とっくん」を選んだ（hub.js の pickToku と同じこと）
    botStep();
    G.update(1 / 60, simNow);
    for (; ei < S.events.length; ei++) {
      const e = S.events[ei];
      if (e.type === 'launch') { mix = newMix(); if (first) { mix.launch = 1; mix.asks[first] = 1; } }      // 1問目は、前の結果の画面でもう出ている
      if (e.type === 'spring') { sprung = true; mix.springs++; }
      if (e.type === 'problem') {
        if (sprung && e.kind === 'step') mix.afterSpring++;
        sprung = false; curKind = e.kind; curHeavy = e.kind === 'step' && !!S.item && S.item.par.std >= 6000;
        if (curHeavy) mix.heavy++;
        if (e.kind === 'launch') mix.launch++;
        mix.asks[e.skill] = (mix.asks[e.skill] || 0) + 1;
        first = e.skill;
      }
      if (e.type === 'reveal' && curHeavy && S.judge && S.judge.misses === 0) mix.early++;
      if (e.type === 'pass') { mix.pass++; if (mix.passAt == null) mix.passAt = (simNow - t0) / 1000; }
      if (e.type === 'star') mix.starAt = (simNow - t0) / 1000;
      if (e.type === 'dashend') mix.dashEnd++;
      // 見せ場（ギアアップ・ばね雲・空・ふみきり星・スパート・ぬいた・星座・流星ダッシュの しめ・図鑑）が、いちばん長くとぎれた時間
      if (/^(spring|zone|sky|stepjump|rush|pass|star|dashend|found|fever|final|finisher)$/.test(e.type) || (e.type === 'gear' && e.up)) { mix.quiet = Math.max(mix.quiet, (simNow - Math.max(t0, mix.lastShow)) / 1000); mix.lastShow = simNow; }
      if (e.type === 'zone' && e.zone === 'sunset') mix.sunset = (simNow - t0) / 1000;
      if (e.type === 'zone' && e.zone === 'stars') mix.stars = simNow;
      if (e.type === 'correct') {
        if (curKind === 'dash') mix.dash.push(e.ms);
      }
      if (e.type === 'launch') { t0 = simNow; playNo++; curDump = { no: playNo, rows: [], notes: [] }; }
      if (e.type === 'problem') {
        if (EXAM.has(e.skill)) mix.exam++; else if (DEC.has(e.skill)) mix.dec++; else if (CARRY.has(e.skill)) mix.carry++; else if (LIGHT.has(e.skill)) mix.light++;
        if (e.timed && e.T > 6000) mix.timedHeavy++;
      }
      if (e.type === 'problem' && curDump) curDump.rows.push({ t: simNow - t0, e, item: S.item && S.item.p.key === e.key ? { std: S.item.par.std, w: S.item.par.w, T: S.item.par.T, light: S.item.light, first: S.item.first, last: S.item.last, quick: !!S.item.p.quick, ans: S.item.p.answer.text, review: !!S.item.p.review, pos: S.item.pos } : null });
      if (e.type === 'correct') {
        ranks[e.rank || '-'] = (ranks[e.rank || '-'] || 0) + 1;
        if (curDump && curDump.rows.length) { const r = curDump.rows[curDump.rows.length - 1]; r.res = e; }
      }
      if (curDump && /^(gear|spring|rush|zone|pass|charm|reveal|assist|fever|feverend|rankup|medal|star|dashend|final|finisher)$/.test(e.type)) curDump.notes.push({ t: simNow - t0, e });
      if (e.type === 'result') {
        const ranked = (ranks.S || 0) + (ranks.A || 0) + (ranks.B || 0);
        mix.night = mix.stars != null ? (simNow - mix.stars) / 1000 : null;
        plays.push(Object.assign({}, e, { mix, S: ranked ? Math.round((ranks.S || 0) / ranked * 100) : 0, placing: !!L.summary(profile.learn, Date.now()).placing, probe: (L.pools(profile.learn) || {}).probe || null, ref: S.save && S.save.ref, rank: S.save && S.save.rank, best: S.save && S.save.best, discards, pauses,
          tabiGoal: S.save && S.save.tabiGoal, zooN: S.save && S.save.zoo ? Object.keys(S.save.zoo).length : 0 }));
        if (curDump) { curDump.result = e; dump.push(curDump); curDump = null; }
        ranks = {}; discards = 0; pauses = 0;
        lookUntil = simNow + 1250 + o.look;
        if (o.toku && plays.length >= o.tokuFrom - 1) tokuAt = simNow + 2600;
        if (o.dayEvery > 0 && plays.length % o.dayEvery === 0) dayShift += 86400000;
      }
      if (o.v && (o.vPlay ? o.vPlay === playNo : playNo === 1) && /correct|miss|gear|launch|land|result|charm|rush|spring|reveal|assist|fever|zone|pass|medal|rankup|star|dashend|final|finisher/.test(e.type)) {
        console.log(((simNow - t0) / 1000).toFixed(1).padStart(6), e.type.padEnd(8),
          e.type === 'correct' ? `${e.key} ${e.kind} rank=${e.rank} ms=${e.ms} +${e.gain}m gear=${e.gear} grains=${S.grains.toFixed(2)}` :
          e.type === 'gear' ? `→${e.gear} ${e.why}` : e.type === 'miss' ? `${e.problemKey} misses=${e.misses}` : JSON.stringify(Object.assign({}, e, { t: undefined, type: undefined })));
      }
    }
    if (S.events.length > 1500) { S.events.splice(0, ei); ei = 0; }
    if (S.scene === 'pause') { G.resume(); if (S.scene === 'pause') break; }
    if (cur && simNow - cur.stuckAt > 40000) {
      // 行きづまり：同じ問題で 40 秒進まない。-v のときは、直前のイベントと状態を出す（ゲームの不具合か、役の打ち方かを見分ける）
      if (o.v) {
        const h = G.hook();
        console.log(`!! 行きづまり ${cur.key}  scene=${h.scene} accepting=${h.accepting} typed=${h.typed} keys=${JSON.stringify(h.problem && h.problem.keys)} revealed=${h.problem && h.problem.revealed} attempt=${JSON.stringify(cur.attempt)} copy=${cur.copy}`);
        S.events.slice(-25).forEach((e) => console.log('     ', e.type, JSON.stringify(Object.assign({}, e, { t: undefined, type: undefined })).slice(0, 160)));
      }
      plays.push({ stuck: cur.key });
      break;
    }
  }
  console.warn = warn;
  return { persona: o.persona, seed: o.seed, plays, dump: o.dump ? dump : null, tune: { BASE_M: T.BASE_M, GEAR_NEED: T.GEAR_NEED } };
}

// ====================================================================== 表・判定
const f1 = (x) => (x == null ? '-' : (x / 1000).toFixed(1));
function table(r) {
  const out = [];
  out.push(` 回   高度   問 ミス  S%  ギア3  ギア5 ギア5計 空中 実時間 停止 延長 1問(s) 終わり方 相手          ゾーン   基準/ランク`);
  r.plays.forEach((p, i) => {
    if (p.stuck) { out.push(`${String(i + 1).padStart(3)}  行きづまり ${p.stuck}`); return; }
    const gh = p.ghost ? `${p.ghost.kind}${p.ghost.win ? ' かち' : ' まけ'}${p.medal ? '(' + p.medal + ')' : ''}` : '-';
    out.push(`${String(i + 1).padStart(3)} ${String(p.alt).padStart(6)} ${String(p.n).padStart(4)} ${String(p.miss).padStart(3)} ${String(p.S).padStart(4)} ${f1(p.gear3At).padStart(6)} ${f1(p.gear5At).padStart(6)} ${p.gear5Sec.toFixed(1).padStart(6)} ${String(p.air).padStart(4)} ${f1(p.wallMs).padStart(6)} ${f1(p.stoppedMs).padStart(5)} ${String(p.overN == null ? '-' : p.overN).padStart(3)} ${f1(p.avgMs).padStart(6)}  ${String(p.why).padEnd(8)} ${gh.padEnd(13)} ${String(p.zone || '-').padEnd(7)} ${p.ref || '-'}/${p.rank || 0}${p.rankUp ? ' ランクアップ' : ''}${p.placing ? ' 腕だめし中' + (p.probe ? '（' + p.probe + '）' : '') : ''}`);
  });
  return out.join('\n');
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
function median(a) { const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length ? (b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2) : 0; }

function summarize(label, runs, o) {
  // runs = 同じ役・同じ条件の、乱数ちがいの結果
  const ok = runs.filter((r) => r.plays.length >= o.plays && !r.plays.some((p) => p.stuck));
  const all = [].concat.apply([], ok.map((r) => r.plays));
  const byPlay = [];
  for (let i = 0; i < o.plays; i++) byPlay.push(mean(ok.map((r) => r.plays[i].alt)));
  // はじめ ＝ 1日目（3回）の平均、あと ＝ 5〜7日目（13〜21 回目。短く回したときは うしろの半分）。はじめの1回だけだと ±20〜30% ゆれる
  const first = mean(byPlay.slice(0, 3)), late = mean(byPlay.length >= 15 ? byPlay.slice(12, 21) : byPlay.slice(byPlay.length >> 1)), early = mean(byPlay.slice(1, 4)), last3 = mean(byPlay.slice(-3));
  const g5 = all.filter((p) => p.gear5At != null && p.gear5Sec >= 8).length;
  const s = {
    label, n: ok.length, dropped: runs.length - ok.length, byPlay: byPlay.map(Math.round), first: Math.round(first), late: Math.round(late), early: Math.round(early), last3: Math.round(last3),
    drift: first ? (late - first) / first : 0,                       // 1日目の平均 → 5〜7日目の平均
    drift2: early ? (late - early) / early : 0,                      // 2〜4回目 → 5〜7日目
    stuckDay1: ok.filter((r) => Math.max.apply(null, r.plays.slice(3).map((p) => p.alt).concat([0])) <= Math.max.apply(null, r.plays.slice(0, 3).map((p) => p.alt))).length,      // 1日目の最高を、そのあと1度もこえない子
    rise: early ? (last3 - early) / early : 0,                       // 2〜4回目 → 最後の3回
    gear3: median(all.filter((p) => p.gear3At != null).map((p) => p.gear3At)) / 1000,
    gear3Late: all.filter((p) => p.gear3At == null || p.gear3At > 15000).length,
    gear5At: all.filter((p) => p.gear5At != null).map((p) => p.gear5At / 1000),
    gear5Reach: all.filter((p) => p.gear5At != null).length, gear5Ok: g5, plays: all.length,
    gear5Sec: median(all.map((p) => p.gear5Sec)), gear5Share: mean(all.map((p) => p.gear5Sec * 1000 / p.wallMs)),
    wall: all.map((p) => p.wallMs / 1000), stopped: Math.max.apply(null, all.map((p) => p.stoppedMs / 1000)),
    S: Math.round(mean(all.map((p) => p.S))), S1: Math.round(mean(ok.map((r) => r.plays[0].S))),
    n1: mean(all.map((p) => p.n)), over: mean(all.map((p) => p.overN || 0)),
    wins: all.filter((p) => p.ghost && p.ghost.win).length, races: all.filter((p) => p.ghost).length,
    rankUps: all.filter((p) => p.rankUp).length, zones: {},
  };
  all.forEach((p) => { if (p.zone) s.zones[p.zone] = (s.zones[p.zone] || 0) + 1; });
  // あつめるもの（図鑑・つきまでの たび・キャラクター）の進み：何プレイ目で届いたか（届いた乱数だけの中央値と、届いた数）
  const at = { penguin: [], kitsune: [], rocket: [], moon: [] };
  ok.forEach((r) => {
    const got = {};
    r.plays.forEach((p, i) => {
      (p.charas || []).forEach((c) => { if (!got[c]) got[c] = i + 1; });
      if (p.moon && !got.moon) got.moon = i + 1;
    });
    Object.keys(at).forEach((k) => { if (got[k]) at[k].push(got[k]); });
  });
  s.collect = {
    zoo3: median(ok.map((r) => r.plays[Math.min(2, r.plays.length - 1)].zooN || 0)), zooEnd: median(ok.map((r) => r.plays[r.plays.length - 1].zooN || 0)),
    goal: median(ok.map((r) => r.plays[r.plays.length - 1].tabiGoal || 0)), at,
  };
  // 結果の知らせ（news.js・stars.js）と、続けて負けたあと
  const good = (p, i) => !!((p.ghost && p.ghost.win) || (p.zoo || []).length || (p.charas || []).length || p.cleared || (i && p.newBest) || p.rankUp);
  const goodLine = (p) => !!p.head && ['clear', 'up', 'grew', 'low', 'polish', 'nomiss', 'perfect', 'usualUp', 'faster', 'toku'].includes(p.head.kind);
  let after2 = 0, win2 = 0, streak3 = 0, none = 0, noneOld = 0, later = 0, focusSw = 0, focusN = 0;
  ok.forEach((r) => {
    let k = 0;
    r.plays.forEach((p, i) => {
      if (p.ghost) { if (k >= 2) { after2++; if (p.ghost.win) win2++; } k = p.ghost.win ? 0 : k + 1; if (k === 3) streak3++; }
      if (i) { later++; if (!good(p, i)) { noneOld++; if (!p.star && !goodLine(p)) none++; } }
      if (i && p.focus && r.plays[i - 1].focus) { focusN++; if (p.focus.id !== r.plays[i - 1].focus.id) focusSw++; }
    });
  });
  const lines = {}, nears = {};
  all.forEach((p) => { const a = p.head ? p.head.kind : '-', b = p.near ? p.near.kind : '-'; lines[a] = (lines[a] || 0) + 1; nears[b] = (nears[b] || 0) + 1; });
  s.news = { none: none / Math.max(1, later), noneOld: noneOld / Math.max(1, later), star: mean(all.map((p) => (p.star ? 1 : 0))), fresh: mean(all.filter((p) => p.star).map((p) => (p.star.first ? 1 : 0))), gold: mean(all.filter((p) => p.star).map((p) => (p.star.gold ? 1 : 0))),
    starAt: all.map((p) => p.mix.starAt).filter((x) => x != null), after2, win2: win2 / Math.max(1, after2), streak3: streak3 / Math.max(1, ok.length), focusSw: focusSw / Math.max(1, focusN), lines, nears,
    jump: mean(all.map((p) => (p.jump || 0) / Math.max(1, p.alt))), why: all.reduce((o2, p) => { o2[p.why] = (o2[p.why] || 0) + 1; return o2; }, {}) };
  // 出題の並べ方
  const m = all.map((p) => p.mix), first4 = [].concat.apply([], ok.map((r) => r.plays.slice(0, 4).map((p) => p.mix))), dash = [].concat.apply([], first4.map((x) => x.dash));
  const at2 = (a, b, k) => mean([].concat.apply([], ok.map((r) => r.plays.slice(a, b).map((p) => p.mix[k]))));
  s.mix = { afterSpring: m.reduce((n, x) => n + x.afterSpring, 0), pass: Math.max.apply(null, m.map((x) => x.pass)), exam: [at2(0, 1, 'exam'), at2(1, 3, 'exam'), at2(3, 10, 'exam')],
    dec: [at2(0, 1, 'dec'), at2(1, 3, 'dec'), at2(3, 10, 'dec')], none1: ok.filter((r) => r.plays[0].mix.exam + r.plays[0].mix.dec === 0).length,
    dashMed: median(dash) / 1000, dash8: dash.filter((x) => x > 8000).length / Math.max(1, dash.length),
    heavy: m.reduce((n, x) => n + x.heavy, 0), early: m.reduce((n, x) => n + x.early, 0),
    sunset: first4.map((x) => x.sunset).filter((x) => x != null), night: m.map((x) => x.night).filter((x) => x != null),
    launchShort: m.filter((x) => x.launch < 4).length, focusNone: all.filter((p) => p.focus && p.focus.id && !p.focus.toku && !(p.focus.id === 'kuku69' ? ['mul_6', 'mul_7', 'mul_8', 'mul_9'] : [p.focus.id]).some((k) => p.mix.asks[k])).length,
    focusShown: all.filter((p) => p.focus).length, usualUp: all.filter((p) => p.usualUp).length / Math.max(1, ok.length), grew: all.filter((p) => p.grew).length,
    carry: at2(3, 21, 'carry'), light: at2(3, 21, 'light'), timedHeavy: at2(0, 21, 'timedHeavy'), dashEnd: at2(0, 21, 'dashEnd'), passAt: m.map((x) => x.passAt).filter((x) => x != null),
    quiet: m.map((x) => x.quiet) };
  return s;
}
// 長く遊んだとき、上の空（オーロラ・月）に どのくらい着くか。基準高度が はじめの数回の運で高く決まると「何週間も着かない子」が出る
function zoneLong(runs, o) {
  if (o.plays < 30) return '';
  const r = runs.filter((x) => x.plays.length >= o.plays && !x.plays.some((p) => p.stuck)).map((x) => { const l = x.plays.slice(10); return l.filter((p) => p.zone === 'aurora' || p.zone === 'moon').length / l.length; }).sort((a, b) => a - b);
  return `\n${''.padEnd(22)} ゾーンの長い目 オーロラ以上 ${(mean(r) * 100).toFixed(0)}%（子ごと ${(q(r, 0.1) * 100).toFixed(0)}〜${(q(r, 0.9) * 100).toFixed(0)}%）  20 回に 1 回も着かない子 ${r.filter((x) => x < 0.05).length}/${r.length}`;
}
// とっくんを選んだ回に、選んだ計算が何問出たか
function tokuLine(runs, o) {
  if (!o.toku) return '';
  const T = globalThis.NB && globalThis.NB.Tune ? globalThis.NB.Tune : (require(path.join(ROOT, 'nobori/tune.js')), globalThis.NB.Tune), g = T.TOKU.g2.concat(T.TOKU.g5).filter((x) => x.id === o.toku)[0];
  const ps = [].concat.apply([], runs.map((r) => r.plays.slice(o.tokuFrom - 1).filter((p) => p.toku === o.toku))), n = ps.map((p) => g.skills.reduce((a, k) => a + (p.mix.asks[k] || 0), 0));
  return `\n${''.padEnd(22)} とっくん ${o.toku} の回 ${ps.length}  選んだ計算 平均 ${mean(n).toFixed(1)} 問・10%点 ${q(n, 0.1)}・5問以上の回 ${(n.filter((x) => x >= 5).length / Math.max(1, n.length) * 100).toFixed(0)}%  高度の平均 ${mean(ps.map((p) => p.alt)).toFixed(0)}m`;
}
// 基準高度の決まり（nobori/meta.js の finish）。戻り値 = だめだった所の一覧
function checkRef() {
  const KG = (globalThis.KG = globalThis.KG || {}), bad = [];
  KG.Store = KG.Store || { game: (p, id, d) => (p.g = p.g || Object.assign({}, d)) };
  require(path.join(ROOT, 'nobori/tune.js'));
  const Meta = require(path.join(ROOT, 'nobori/meta.js')) || globalThis.NB.Meta, T = globalThis.NB.Tune, day = new Date(2026, 3, 6, 16).getTime();
  const play = (alts, save) => { const g = Meta.repair(save || { v: 2 }), out = []; alts.forEach((alt, i) => { const r = Meta.finish(g, 2, { alt, series: [], t: day + i * 1000 }, null, day + i * 1000); out.push({ ref: g.ref, up: !!r.rankUp, set: r.refSet }); }); return out; };
  const a = play([300, 480, 500, 470, 330, 340, 350, 320, 360, 340, 900, 350]);          // 2〜4回目が たまたま高い子
  if (!(a[3].ref === 480 && a[3].set && a[2].ref === 0)) bad.push(`4 回目で決まる（${a[3].ref}）`);
  if (a[9].ref !== 350) bad.push(`10 回目までに、2〜10 回目のまん中（350）まで下がる（${a[9].ref}）`);
  if (a.filter((x) => x.set).length !== 1) bad.push('「決まった」の知らせは1度だけ');
  if (a[10].ref !== 350 || a[11].ref !== 350) bad.push(`10 回目のあとは動かない（${a[10].ref} ${a[11].ref}）`);
  const b = play([300, 300, 310, 320, 420, 430, 480, 470, 460, 480, 470, 480, 470, 480, 470, 480]);      // 2〜4回目が低かった子：上げない（空が遠くならない）。上がるのは そらランク
  if (b.slice(3).some((x, i) => i && x.ref > b[i + 2].ref && !x.up)) bad.push('ランクアップのほかに基準高度が上がった');
  if (!b.some((x) => x.up && x.ref > 310 * T.RANK_UP)) bad.push('直近 10 回のまん中が 145% をこえたら、そらランクが上がって基準高度を置き直す');
  const c = play([350, 340, 330, 350, 340, 330, 350, 340], { v: 2, flights: 4, plays: 4, ref: 480, refSamples: [480, 500, 470], hist: [], rank: 0, best: 500 });   // 前の決まり（3回で固定）の保存
  if (!(c[0].ref <= 480 && c[5].ref === 350 && c.every((x, i) => !i || x.ref <= c[i - 1].ref) && !c.some((x) => x.set))) bad.push(`前の保存も、つづきから下がる（${c.map((x) => x.ref).join(' ')}）`);
  const d = play([350, 340, 330], { v: 2, flights: 40, plays: 40, ref: 480, refSamples: [480, 500, 470], hist: [], rank: 1, best: 900 });
  if (d.some((x) => x.ref !== 480)) bad.push('そらランクが上がったあとは取り直さない');
  return bad;
}
function pct(x) { return (x >= 0 ? '+' : '') + (x * 100).toFixed(0) + '%'; }
function q(a, f) { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(f * b.length))] : 0; }
function line(s) {
  const c = s.collect, when = (k) => (c.at[k].length ? `${median(c.at[k])} 回目（${c.at[k].length}/${s.n}）` : '-');
  return `${s.label.padEnd(22)} 高度 ${s.byPlay.join(' ')}\n` +
    `${''.padEnd(22)} 1日目 ${s.first} → 5〜7日目 ${s.late}（${pct(s.drift)}）／2〜4回目 ${s.early} → 最後の3回 ${s.last3}（${pct(s.rise)}）  1日目の最高を こえない子 ${s.stuckDay1}/${s.n}\n` +
    `${''.padEnd(22)} S ${s.S}%（1回目 ${s.S1}%） ${s.n1.toFixed(1)} 問／回  ギア3まで 中央 ${s.gear3.toFixed(1)}s（15s こえ ${s.gear3Late}/${s.plays}）  ギア5 ${s.gear5Reach}/${s.plays} 回・届いた秒 ${q(s.gear5At, 0.1).toFixed(0)}〜${q(s.gear5At, 0.5).toFixed(0)}〜${q(s.gear5At, 0.9).toFixed(0)}・合計の中央 ${s.gear5Sec.toFixed(1)}s（1プレイの ${(s.gear5Share * 100).toFixed(0)}%）・8秒以上 ${s.gear5Ok}/${s.plays}\n` +
    `${''.padEnd(22)} 実時間 ${q(s.wall, 0.05).toFixed(0)}〜${q(s.wall, 0.5).toFixed(0)}〜${q(s.wall, 0.95).toFixed(0)}s（最長 ${Math.max.apply(null, s.wall).toFixed(0)}）  時計の停止 最長 ${s.stopped.toFixed(1)}s  延長 平均 ${s.over.toFixed(1)} 問  ゴースト ${s.wins}/${s.races} 勝  ランクアップ ${s.rankUps}  ゾーン ${JSON.stringify(s.zones)}` +
    `\n${''.padEnd(22)} 出題 受験の計算 ${s.mix.exam.map((x) => x.toFixed(1)).join(' / ')} 問（小数 ${s.mix.dec.map((x) => x.toFixed(1)).join(' / ')}）  ダッシュ 中央 ${s.mix.dashMed.toFixed(1)}s・8秒こえ ${(s.mix.dash8 * 100).toFixed(0)}%  重い星の途中で答え ${s.mix.early}/${s.mix.heavy}  夕やけまで ${q(s.mix.sunset, 0.5).toFixed(0)}/${q(s.mix.sunset, 0.9).toFixed(0)}s  星空から終わり ${q(s.mix.night, 0.5).toFixed(0)}s` +
    `\n${''.padEnd(22)} 名指し（小2）${s.mix.carry.toFixed(1)} 問  とても軽い計算 ${s.mix.light.toFixed(1)} 問  圧つきで目安6秒こえ ${s.mix.timedHeavy.toFixed(2)} 問  流星ダッシュの しめ ${s.mix.dashEnd.toFixed(1)} 回  「ぬいた！」 ${s.mix.passAt.length}/${s.plays} 回・中央 ${q(s.mix.passAt, 0.5).toFixed(0)}s  見せ場のとぎれ（いちばん長い所）中央 ${q(s.mix.quiet, 0.5).toFixed(0)}s・90% ${q(s.mix.quiet, 0.9).toFixed(0)}s` +
    `\n${''.padEnd(22)} 知らせ 1つも無い回 ${(s.news.none * 100).toFixed(0)}%（星座と★を数えなければ ${(s.news.noneOld * 100).toFixed(0)}%）  星座 ${(s.news.star * 100).toFixed(0)}% の回・見つかる秒 ${q(s.news.starAt, 0.1).toFixed(0)}〜${q(s.news.starAt, 0.5).toFixed(0)}〜${q(s.news.starAt, 0.9).toFixed(0)}・金 ${(s.news.gold * 100).toFixed(0)}%  2連敗のあとの勝率 ${(s.news.win2 * 100).toFixed(0)}%（${s.news.after2} 回）・3連敗 ${s.news.streak3.toFixed(2)}/人  のばす計算が替わった回 ${(s.news.focusSw * 100).toFixed(0)}%` +
    `\n${''.padEnd(22)} 出だしの連鎖が4問より短い回 ${s.mix.launchShort}/${s.plays}  秒数の行を出した回 ${(s.mix.focusShown / s.plays * 100).toFixed(0)}%（うち この回に1問も出ていない ${s.mix.focusNone}）・のびを記録に残した回 ${(s.mix.grew / s.plays * 100).toFixed(0)}%  いつもの高さの更新 ${s.mix.usualUp.toFixed(1)} 回/人` + (s.toku || '') +
    `\n${''.padEnd(22)} 主役 ${Object.entries(s.news.lines).sort((x, y) => y[1] - x[1]).map(([k, v]) => k + ' ' + Math.round(v / s.plays * 100) + '%').join(' ')} ／ 楽しみ ${Object.entries(s.news.nears).sort((x, y) => y[1] - x[1]).map(([k, v]) => k + ' ' + Math.round(v / s.plays * 100) + '%').join(' ')} ／ 終わり方 ${JSON.stringify(s.news.why)}・ラストジャンプ 高度の ${(s.news.jump * 100).toFixed(0)}%` +
    `\n${''.padEnd(22)} あつめるもの 図鑑 3回目までに ${c.zoo3}・さいご ${c.zooEnd}/12  たびのゴール ${c.goal}m  ペンギン ${when('penguin')}  きつね ${when('kitsune')}  ロケット ${when('rocket')}  月 ${when('moon')}` + (s.zoneLong || '');
}

// ====================================================================== 出題の一覧（読む用）
function dumpText(r) {
  const out = [];
  r.dump.forEach((d) => {
    const res = d.result || {};
    out.push(`\n===== ${r.persona} 乱数${r.seed} プレイ${d.no}  高度 ${res.alt}m ${res.n}問 ミス${res.miss} 実時間 ${f1(res.wallMs)}s 停止 ${f1(res.stoppedMs)}s 延長 ${res.overN} 問 終わり方 ${res.why}`);
    let ni = 0;
    d.rows.forEach((row) => {
      const e = row.e, it = row.item || {}, c = row.res;
      while (ni < d.notes.length && d.notes[ni].t <= row.t) { const n = d.notes[ni++]; out.push(`        ${f1(n.t).padStart(6)}   ・${n.e.type}${n.e.gear ? ' ' + n.e.gear : ''}${n.e.phase ? ' ' + n.e.phase : ''}${n.e.zone ? ' ' + n.e.zone : ''}`); }
      const mark = (it.first ? '┌' : it.last ? '└' : e.kind === 'chain' || e.kind === 'launch' || e.kind === 'over' ? '│' : ' ');
      out.push(`${f1(row.t).padStart(6)} ${String(e.kind).padEnd(6)} ${mark} ${String(e.tier).padEnd(5)} ${(e.text + ' = ' + it.ans).padEnd(26)} ${String(e.skill).padEnd(15)} std ${String(it.std).padStart(5)} w ${Number(it.w || 0).toFixed(2)} T ${String(Math.round(it.T || 0)).padStart(5)} ${it.light ? '息' : ' '}${it.quick ? 'q' : ' '}${e.timed ? 't' : ' '}${it.review ? 'R' : ' '}` +
        (c ? `  → ${String(c.rank || '-').padEnd(1)} ${f1(c.ms).padStart(5)}s ミス${c.misses} +${String(c.gain).padStart(3)}m ギア${c.gear}` : '  （答えずに終わり）'));
    });
    while (ni < d.notes.length) { const n = d.notes[ni++]; out.push(`        ${f1(n.t).padStart(6)}   ・${n.e.type}${n.e.gear ? ' ' + n.e.gear : ''}${n.e.phase ? ' ' + n.e.phase : ''}`); }
  });
  return out.join('\n');
}

// ====================================================================== 入口
function child(o) {
  const r = cp.spawnSync(process.execPath, [__filename, '--child', JSON.stringify(o)], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`早回しが落ちた（${o.persona} 乱数${o.seed}）:\n${r.stderr || r.stdout}`);
  const i = r.stdout.lastIndexOf('\n@@');
  if (o.v) process.stdout.write(r.stdout.slice(0, i + 1));
  return JSON.parse(r.stdout.slice(i + 3));
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  if (args.child) {
    const res = runOne(JSON.parse(args.child));
    // 書き終わってから終わる（--dump のように出力が大きいと、すぐ exit したときにパイプの途中で切れる）
    process.stdout.write('\n@@' + JSON.stringify(res), () => process.exit(0));
    return;
  }
  if (args.help) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n'use strict';\n\/\*\n?/, '')); process.exit(0); }
  const names = (args.persona && args.persona !== 'all' ? args.persona : 'aoi,aoi_slow,yuki,yuki_slow').split(',');
  const base = {
    plays: Number(args.plays || 21), seeds: Number(args.seeds || 3), seed0: Number(args.seed || 1), set: args.set,
    dayEvery: args.dayEvery != null ? Number(args.dayEvery) : 3, look: Number(args.look || 3500), seeded: Number(args.seeded || 0),
    v: !!args.v, vPlay: Number(args.vPlay || 0), dump: !!args.dump, toku: args.toku && args.toku !== '1' ? args.toku : '', tokuFrom: Number(args.tokuFrom || 22),
  };
  const explicit = args.steady != null || args.improve != null || args.natural != null || args.dump || args.v;
  const modes = explicit ? [{ steady: args.steady != null, improve: Number(args.improve || 0) }] : [{ steady: true, improve: 0 }, { steady: true, improve: 0.03 }];
  const sums = [], dumps = [], json = [];
  modes.forEach((mode) => {
    names.forEach((name) => {
      const runs = [];
      for (let s = 0; s < base.seeds; s++) {
        const r = child(Object.assign({}, base, mode, { persona: name, seed: base.seed0 + s }));
        runs.push(r);
        if (!args.quiet && !args.json) console.log(`== ${name} 乱数${r.seed}${mode.improve ? ` 毎回 ${mode.improve * 100}% 速くなる` : mode.steady ? ' 同じ速さ' : ''}${base.seeded ? ` ${base.seeded}日遊んだ子から` : ''}\n${table(r)}`);
        if (r.dump) dumps.push(dumpText(r));
        json.push(Object.assign({ mode }, r, { dump: undefined }));
      }
      const label = `${name}${mode.improve ? ' +' + mode.improve * 100 + '%/回' : mode.steady ? ' 同じ速さ' : ''}`;
      sums.push(Object.assign(summarize(label, runs, base), { name, mode, zoneLong: zoneLong(runs, base), toku: tokuLine(runs, base) }));
    });
  });
  if (args.json) { console.log(JSON.stringify(json)); process.exit(0); }
  if (args.dump) { fs.writeFileSync(args.dump, dumps.join('\n') + '\n'); console.log(`出題の一覧 → ${args.dump}`); }
  console.log('\n---- まとめ（乱数ちがいの平均）');
  sums.forEach((s) => console.log(line(s)));

  // 合格基準（docs/spec-nobori.md §5・§6）。15 プレイ以上で、役を指定しなかったときだけ判定する
  if (!explicit && base.plays >= 15) {
    const bad = checkRef().map((t) => '基準高度：' + t);
    sums.forEach((s) => {
      const slow = /_slow$/.test(s.name);
      if (!s.mode.improve) {
        if (Math.abs(s.drift) > 0.15) bad.push(`${s.label}: 1日目の平均と 5〜7 日目の平均の差が ${pct(s.drift)}（±15% 以内）`);
        if (s.stuckDay1 > Math.max(1, s.n * 0.25)) bad.push(`${s.label}: 1日目の最高を1週間こえない子が ${s.stuckDay1}/${s.n}（25% 以下。まったく同じ力で ゆれるだけでも、21 回のうち はじめの3回に最高が来る子は 14% いる）`);
        if (s.news.none > 0.03) bad.push(`${s.label}: 良い知らせが1つも無い回が ${(s.news.none * 100).toFixed(0)}%（3% 以下）`);
        if (s.news.after2 >= 20 && s.news.win2 < 0.6) bad.push(`${s.label}: 2回続けて負けたあとの勝率が ${(s.news.win2 * 100).toFixed(0)}%（60% 以上）`);
        if (s.mix.timedHeavy > 0.05) bad.push(`${s.label}: 時間の圧つきで、目安が 6 秒をこえる問題が 1 プレイに ${s.mix.timedHeavy.toFixed(2)} 問`);
        if (slow && s.gear5Ok < s.plays * 0.7) bad.push(`${s.label}: ギア5が合計 8 秒以上の回が ${s.gear5Ok}/${s.plays}（7 割以上）`);
        if (!slow) {
          if (s.gear3Late > s.plays * 0.1) bad.push(`${s.label}: ギア3 まで 15 秒をこえた回が ${s.gear3Late}/${s.plays}`);
          const m = q(s.gear5At, 0.5);
          if (m < 20 || m > 45) bad.push(`${s.label}: ギア5 に届く秒の中央が ${m.toFixed(0)}（20〜45）`);
          if (s.gear5Sec < 10) bad.push(`${s.label}: ギア5 の合計の中央が ${s.gear5Sec.toFixed(1)}s（10 秒以上）`);
        }
        const w = q(s.wall, 0.5);
        if (w < 85 || w > 115) bad.push(`${s.label}: 実時間の中央が ${w.toFixed(0)}s（85〜115）`);
        if (s.mix.afterSpring) bad.push(`${s.label}: ばね雲のすぐ次が ふみきり星だった回が ${s.mix.afterSpring}`);
        if (s.mix.launchShort > s.plays * 0.05) bad.push(`${s.label}: 出だしの連鎖が4問より短い回が ${s.mix.launchShort}/${s.plays}（5% 以下）`);
        if (s.mix.focusNone) bad.push(`${s.label}: 結果に秒数を出した計算が、その回に1問も出ていない回が ${s.mix.focusNone}`);
        if (s.mix.pass > 2) bad.push(`${s.label}: 「ぬいた！」の大きな合図が1プレイに ${s.mix.pass} 回`);
        if (/^yuki/.test(s.name) && s.mix.none1) bad.push(`${s.label}: 1回目に 小数・受験の計算が1問も無い子が ${s.mix.none1}/${s.n}`);
        if (s.mix.early > s.mix.heavy * 0.05) bad.push(`${s.label}: 重い ふみきり星を考えている途中で答えが出た ${s.mix.early}/${s.mix.heavy}`);
        if (s.stopped > T_STOP_MAX) bad.push(`${s.label}: 時計の停止が最長 ${s.stopped.toFixed(1)}s`);
        if (s.dropped) bad.push(`${s.label}: 行きづまり（同じ問題で 40 秒進まない）で数えなかった乱数が ${s.dropped} 個`);
      } else if (s.rise < 0.05) bad.push(`${s.label}: 右上がりになっていない（2〜4回目 → 最後の3回 ${pct(s.rise)}）`);
    });
    console.log('\n---- 判定');
    console.log(bad.length ? bad.map((b) => '× ' + b).join('\n') : '○ すべて合格（同じ速さの子は横ばい・速くなる子は右上がり・ギア・実時間・基準高度の決まり）');
    process.exit(bad.length ? 1 : 0);
  }
}
module.exports = { runOne, summarize, table, checkRef };
