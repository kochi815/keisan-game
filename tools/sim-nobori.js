#!/usr/bin/env node
'use strict';
/*
 * ほしのぼりの早回し。本物の nobori/tune.js・ways.js・flow.js・meta.js・game.js・thrill.js・frame.js と shared/（learn・pad・help・naoshi）を、
 * DOM なし・時間を早回しで動かす（高さ・倍率・時計・分かれ道・くさり・延長の調整用。絵と音は空の受け皿に流す）。子どもの役は tools/playtest/lib/personas.js
 * （ボットと同じ定義）。最後はかならず本物のボット（tools/playtest/run.js）で確かめること。
 *
 *   node tools/sim-nobori.js                              4つの役 × 乱数3つ × 21 プレイ（7日）。同じ速さの子（--steady）と、毎回 3% ずつ速くなる子（--improve 0.03）で、合格基準を判定する
 *   node tools/sim-nobori.js --persona aoi_slow --plays 10 --seeds 5 --steady
 *   node tools/sim-nobori.js --persona yuki --dump /tmp/yuki.txt --plays 3    出題を1問1行で書き出す（くさりが つながっているか・星・時計を目で読む用）
 *   node tools/sim-nobori.js --persona aoi -v --plays 1                       1プレイのイベントを時刻順に表示
 *   node tools/sim-nobori.js --persona yuki --toku pi --plays 3               とっくん（時計なし 15 問）
 *   node tools/sim-nobori.js --persona yuki_slow --play jiku --plays 6        じっくり（時計なし 15 問）。--play auto ＝ ゲームに まかせる（ゆっくりな子は じっくりになる）。省略＝60びょう
 *   node tools/sim-nobori.js --persona aoi --chara rocket                     いっしょに とぶ子を決める（得意＝tune.js の TRAIT）
 *   node tools/sim-nobori.js --persona yuki --fork hard                       分かれ道で いつも むずかしいほう（easy | hard | mix。既定は半々）
 *   node tools/sim-nobori.js --persona aoi --copy --plays 3                   わざと まちがえて、出た答えを写すだけの子（高さが出ないことの確認）
 *   node tools/sim-nobori.js --persona aoi --seeded 21     tools/seed-profile.js の「3週間遊んだ子」の学習記録から始める
 *   node tools/sim-nobori.js --persona fast --player yuki      とても速い小5（省くと fast は あおい）。--level hard|exam ＝ むずかしさを選んだ子、--band 34 ＝ 友だち（おためしの 3・4年）
 *   node tools/sim-nobori.js --set OVER_SHRINK=0.92        tune.js の値を差しかえて回す（何個でも）
 *
 * オプション:
 *   --persona 名前[,名前]（既定は aoi,aoi_slow,yuki,yuki_slow）  --plays N（既定 21）  --seeds N / --seed K（既定 3・1）
 *   --steady 同じ速さの子   --improve R 毎回 (1−R) 倍になる子（--steady を含む）  --day-every N（既定 3。0 でずっと同じ日）  --look MS（既定 3500）  --json
 *
 * 合格基準（引数なしのとき判定して、終了コードで返す。乱数が少ないと平均が ±10% ほどゆれるので、決めるときは --seeds 14 以上で）:
 *   ■ 1歩：×4 のときの ふつうの1歩のまん中が、はじめの3問のまん中の2倍以上／まちがえずに続いている間、10問ごとの1歩のまん中が下がらない（10% まで。問題の重さで ゆれる分）
 *   ■ 1日目の2回目・3回目の高さのまん中が、1回目の 95% 以上（乱数 40 通り。ふつうに遊んで「やるたびに低くなる」にならない）
 *   ■ 一度入った空の境目より下へ、1m も落ちない／考えている間は、時計が THINK_AT 倍より先へ進まない
 *   同じ速さの子：1日目の平均と 5〜7 日目の平均の差が ±15% 以内（おそい小5だけ ±35%：本物では、はじめての回の とちゅうから時計なしになるので、時計ありを続けて遊ぶことが まれ）／速くなる子：+4% 以上の右上がり／
 *   はじめの3問で、だれでも雲の上（段1）。1問目で 12m 以上／前の答えとつながる問題が 65% 以上（★ 分かれ道が1回に3つ・きのうの まちがい・弱点3問・重い式のあとの軽い1問 を先に守るので、前の 78〜80% より低い）／
 *   重い問題の途中で時計が動きださない／★ 実時間の中央 82〜108 秒（ねらいは 90〜105。おそい小5は 125 秒、おまかせの ゆきは 121 秒まで）・90% が 150 秒以内／
 *   倍率が、まちがえていないのに下がった回数 0／延長：中央 3〜12 問（★ 5〜10問で勝負がつく）・持ち時間が 1.5 秒を切らない・とても速い子（fast）は ×8 に届く／★ とても速い子の実時間の中央も 80〜108 秒／
 *   同じくらいの速さ（1問の秒数の差 10% 以内）の2回をくらべて、まちがいのある回が 全問正解の回より上に来た割合 25% 以下／
 *   弱点は1回に平均2.5問以上・小5は 受験の5つの型（通分・約分・逆算・3.14・くふう）が 下から1割の回でも1問以上・まん中3問以上（★ 1回が 16問ほどに短くなった）／
 *   ★ 高さの ばらつき：同じ子の 上から1割 ÷ 下から1割 が 3.8 倍以内（おそい小5は 4.5。速くなる子は、のびた分もふくむので 4.2）（×8 まで伸びるようにしたら、延長の長い回だけが とびぬけた）／★ 分かれ道は 3回目からの平均 1.7 以上／
 *   ★ ゆき（おまかせ。波のある ならび）：1回 19〜23 問・つながる割合 72% 以上・受験の計算 33% 以上（2週間後は 40%）・一発正解 88〜95%・実時間の中央 121 秒まで・9秒以上の問題が3つ続く回 6% まで
 *     （第9版の途中で 39問 → 15問 に減ったのを、どの検査も止めなかった。2週間後は --plays 45 や --seeded 14 で見る）／
 *   写すだけの子の高さは 30m 以下／3連続で同じ道にならない・小2は 2回目から まち を通らない
 *
 * 見出しの意味: 高度 m／問・ミス／延長の問数／実時間／時計（動いた秒）／重い問題で止まっていた秒／考え中で止まっていた秒／分かれ道（むずかしいほうを選んだ数）と迷った秒／くさり（つながった割合）／
 *               はらはら（ズ=ずり落ち よ=よけた 大=大ジャンプ か=星のかけら）／炎＝本気度（↑＝この回で上がった）
 */
const path = require('path');
const fs = require('fs');
const cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const ZOO_N = (fs.readFileSync(path.join(ROOT, 'nobori/collect.js'), 'utf8').match(/\{ id: '\w+', way: '/g) || []).length;      // 図鑑の なかまの数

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
  KG.Help = require(path.join(ROOT, 'shared/help.js')) || KG.Help;
  KG.Naoshi = require(path.join(ROOT, 'shared/naoshi.js')) || KG.Naoshi;
  // 一時停止は、本物と同じく 受け口を呼ぶ（空にしておくと、長く考えた子が 自動の一時停止から もどれず「行きづまり」になる）
  const onP = [], onR = [];
  KG.Platform = { paused: false, onPause(f) { onP.push(f); return () => {}; }, onResume(f) { onR.push(f); return () => {}; }, pause(why) { if (this.paused) return; this.paused = true; onP.forEach((f) => f(why)); }, resume(why) { if (!this.paused) return; this.paused = false; onR.forEach((f) => f(why)); }, go() {}, tapGuard() {}, query() { return null; } };
  const NB = (globalThis.NB = globalThis.NB || {});
  const sink = (own) => new Proxy(own || {}, { get: (t, k) => (own && k in own ? own[k] : k === 'landNote' ? () => 79 : k === 'beatPhase' ? () => null : k === 'view' ? () => null : quiet) });
  NB.Sfx = sink(); NB.Render = sink();
  ['tune.js', 'text.js', 'fx.js', 'artdeco.js', 'ways.js', 'stardata.js', 'stars.js', 'flow.js', 'toku.js', 'collect.js', 'meta.js', 'news.js', 'flight.js', 'rival.js', 'game.js', 'thrill.js', 'frame.js'].forEach((f) => {
    const file = path.join(ROOT, 'nobori', f);
    if (fs.existsSync(file)) require(file);
  });
  const T = NB.Tune, G = NB.Game, S = G.S;
  (o.set || []).forEach((s) => { const m = /^([\w.]+)=(.+)$/.exec(s); if (!m) return; const ks = m[1].split('.'); let t = T; while (ks.length > 1) t = t[ks.shift()]; t[ks[0]] = JSON.parse(m[2]); });

  const def = personas.DEFS[o.persona];
  if (!def || def.kind !== 'solver') throw new Error('知らない役: ' + o.persona);
  const who = o.player || personas.playerOf(o.persona);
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
    require(path.join(ROOT, 'tools/seed-profile.js')).build({ kid: who, days: o.seeded, end: Date.now() - 20 * 3600000, seed: o.seed, pace: /_slow$/.test(o.persona) ? 'slow' : 'normal', quiet: true });
    Store._forgetCache();
  }
  const profile = Store.load(who);
  if (o.seeded > 0 && profile.games && profile.games.nobori && o.keepSave !== true) delete profile.games.nobori;   // ゲームの保存はまっさら（学習の記録だけ持ち越す）
  // 助けの段（考え方 → 1けた → 答え）は本物の KG.Help を、絵なしで回す
  NB.UI = sink({ forkAt: () => [{ id: 'left', kind: 'hard', x: 1, y: 1 }, { id: 'right', kind: 'easy', x: 2, y: 1 }], help: KG.Help.create({ grade: profile.grade, onChange: (lv, info) => G.onHelp(lv, info) }) });
  if (o.band) { profile.learn = L.trial(o.band); profile.grade = profile.learn.grade; }      // 友だち（おためし。--band 12|34|56）
  if (o.level) L.setLevel(profile.learn, o.level);       // むずかしさ（--level hard|exam。小5だけ）
  G.init({ profile, rng });
  if (o.chara) S.save.chara = o.chara;                   // いっしょに とぶ子（得意のちがいで、高さが 5% より ちがわないかを見る）
  if (o.toku) NB.Toku.pick(S.save, o.toku, Date.now());
  if (o.play === 'jiku') { S.save.play = 'jiku'; S.save.flights = S.save.flights || 1; } else if (o.play !== 'auto') S.save.play = 'fly';      // 60びょうの記録どうしを くらべる（--play jiku ＝ じっくり、--play auto ＝ ゲームに まかせる）
  G.start();

  // ---- 役（ボットと同じ考え方：問題を見て計画 → 1キーずつ押す）
  const isDigit = personas.isDigit;
  let cur = null, lookUntil = 0, speed = 1, pauses = 0, forkAt = 0;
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
    // 分かれ道：役の迷う時間だけ見てから、雲を押す（--fork hard|easy|mix。既定は半々）
    if (h.fork) {
      if (!forkAt) forkAt = simNow + (def.fork ? def.fork.ms[0] + rng() * (def.fork.ms[1] - def.fork.ms[0]) : 1500);
      if (simNow >= forkAt) { forkAt = 0; G.chooseFork(o.fork === 'hard' || o.fork === 'easy' ? o.fork : rng() < 0.5 ? 'hard' : 'easy'); }
      cur = null; return;
    }
    // 小2の結果は 盤が お休み：眺めてから「もう1回！」（待機の画面で 1問目が出る）
    if (!h.problem && h.scene === 'result' && G.resting() && !(S.ending > 0) && !S.gift) { if (simNow >= lookUntil) G.again(); cur = null; return; }
    if (!h.problem) { cur = null; return; }
    if (h.scene === 'result' && simNow < lookUntil) return;
    if (!cur || cur.key !== h.problem.key || cur.shownAt !== h.problem.shownAt) cur = plan(h);
    if (!h.accepting) return;
    const keys = h.problem.keys, typed = h.typed;
    // 答えが見えた：考えている途中でも、気づいて写す（本物のボットと同じ。考え終わるまで待たせると、重い問題で 40 秒固まった）
    if (o.copy && !cur.copy && !h.problem.revealed) { cur.attempt = { wrongAt: typed, wrongKey: ['1', '2', '3', '4', '5', '6', '7', '8', '9'].find((k) => k !== keys[typed] && k !== keys[0] && k !== keys[keys.length - 1]) }; cur.nextAt = Math.min(cur.nextAt, simNow + 420); }      // --copy：わざと まちがえて答えを出させ、写すだけの子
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
    const evBefore = S.events.length, softBefore = countSoft(), nBefore = S.stats.n, typedBefore = typed;
    G.onKey(key);
    const h2 = G.hook();
    const solved = S.stats.n !== nBefore || !h2.problem || h2.problem.key !== cur.key || h2.problem.shownAt !== cur.shownAt;
    if (solved) { bot.learn(cur.key); cur = null; return; }
    const missed = S.events.slice(evBefore).some((e) => e.type === 'miss'), soft = countSoft() > softBefore;
    if (missed || soft) {
      const am = bot.afterMiss({ kind: missed ? (kind === 'slip' ? 'slip' : 'wrong') : (kind === 'order' ? 'order' : 'form'), misses: S.judge ? S.judge.misses : 1, revealed: !!h2.problem.revealed, keys });
      cur.attempt = am.attempt; cur.copy = am.copy; cur.formI = 0;
      // まちがえた字が、たまたま約分前の答え（45分の15）の はじめだったとき：同じ所で3回 とまったら、わくを たたいて消して打ち直す（子どもと同じ。前は ここで「行きづまり」）
      cur.softs = missed ? 0 : (cur.softs || 0) + 1;
      if (cur.softs >= 3 && S.judge && S.judge.erase) { S.judge.erase(); G.onErase(); cur.softs = 0; }
      cur.nextAt = simNow + Math.max(420, am.waitMs);
      cur.stuckAt = simNow;
      return;
    }
    if (kind === 'form' && cur.formI >= at.seq.length) cur.attempt = { wrongAt: -1, wrongKey: null };   // 受理されてしまった：そのまま続きを打つ
    if (h2.typed !== typedBefore) cur.stuckAt = simNow;
    cur.nextAt = simNow + bot.keyGap(key, keys[Math.min(h2.typed, keys.length - 1)]) * speed;
  }

  // ---- 進める
  let preRow = null;
  const plays = [], dump = [];
  let ei = 0, frames = 0, ranks = {}, t0 = 0, playNo = 0, curDump = null, m = null, starOn = null, thinkOn = null, thinkClk = 0;
  const newM = () => ({ t1: null, a1: null, n1: null, first: null, gearLoss: 0, starBreak: 0, thinkBreak: 0, lastMissAt: -1e9, zones: {}, kinds: {}, met: 0, col: [], path: [], skies: [], back: 0, overMin: null, must: 0, weak: {} });
  const maxFrames = 60 * 60 * 9 * o.plays;
  while (plays.length < o.plays && frames < maxFrames) {
    simNow += 1000 / 60; frames++;
    speed = Math.pow(1 - (o.improve || 0), plays.length);
    botStep();
    if (!KG.Platform.paused) G.update(1 / 60, simNow);
    if (m && S.scene === 'play' && S.zones) { m.top = Math.max(m.top || 0, S.alt); const lim = S.zones.sky[NB.Meta.zoneOf(S.zones.sky, m.top)].from; if (S.mode === 'fly' && S.alt < lim - 0.6) m.back = Math.max(m.back, lim - S.alt); if (S.over && !S.over.carry && !S.final) m.overMin = Math.min(m.overMin == null ? 1e9 : m.overMin, S.over.total); }
    // 重い問題の間に、時計が動いていないか
    if (m && S.scene === 'play' && S.item && S.item.star && !S.final) { if (starOn === S.item) { if (S.clockMs > m.clk + 40) { m.starBreak++; m.clk = S.clockMs; } } else { starOn = S.item; m.clk = S.clockMs; } }
    // ふだんの時間 × THINK_AT をすぎて考えている間に、時計が進んでいないか（写しが続いている子は のぞく）
    if (m && S.scene === 'play' && S.item && !S.over && !S.final) {
      if (thinkOn !== S.item) { thinkOn = S.item; thinkClk = S.clockMs; }
      else if (S.copyRun < T.COPY_NOSTOP && S.clockMs - thinkClk > Math.max(T.THINK_MIN_MS, S.item.par.usual * T.THINK_AT) + 60) { m.thinkBreak++; thinkClk = 1e12; }
    }
    for (; ei < S.events.length; ei++) {
      const e = S.events[ei], at = (simNow - t0) / 1000;
      if (e.type === 'launch') { t0 = simNow; playNo++; m = newM(); curDump = { no: playNo, way: e.way, rows: [], notes: [] }; if (preRow) curDump.rows.push(preRow); }      // preRow ＝ 待機・結果に出ていた1問目（答えが1文字だと、launch を読むときには もう2問目が出ている）
      if (e.type === 'problem' && S.item && S.item.p.key === e.key && S.scene !== 'play') preRow = rowOf(S.item, 0);
      if (!m) continue;
      if (e.type === 'problem' && S.item && S.item.p.key === e.key && S.scene === 'play') { curDump.rows.push(rowOf(S.item, simNow - t0)); m.kinds[e.kind] = (m.kinds[e.kind] || 0) + 1; }
      if (e.type === 'miss') m.lastMissAt = simNow;
      if (e.type === 'gear' && !e.up && simNow - m.lastMissAt > 50) m.gearLoss++;
      if (e.type === 'sky' || (e.type === 'rush' && e.phase === 'over') || e.type === 'passover') m.skies.push(at);      // 延長は専用の空（5問ごとに色が変わる）
      if (e.type === 'correct') {
        ranks[e.rank || '-'] = (ranks[e.rank || '-'] || 0) + 1;
        if (m.a1 == null) m.a1 = Math.round(S.alt);
        m.s9 = e.ms >= 9000 ? (m.s9 || 0) + 1 : 0; m.slow9 = Math.max(m.slow9 || 0, m.s9);
        m.col.push([e.gain, e.mult, e.streak, e.big, e.kind, e.misses, e.help, e.w, e.rank]); m.path.push([Math.round(at * 10) / 10, Math.round(S.alt)]);
        { const sk = curDump.rows.filter((x) => !x.res)[0]; if (sk && L._.SET.must5[sk.skill]) m.must++; if (sk) { m.lt = (m.lt || 0) + (L._.SET.light5[sk.skill] ? 1 : 0); m.jk = (m.jk || 0) + (L._.SET.juken[sk.skill] ? 1 : 0); } }
        const r = curDump.rows.filter((x) => !x.res)[0]; if (r) r.res = e;
      }
      if (e.type === 'zone') { m.zones[e.zone] = at; if (m.t1 == null) { m.t1 = at; m.n1 = S.stats.n; } }
      if (/^(gear|bigjump|forkjump|forkopen|fork|treasure|clockstop|rush|zone|slip|dodge|hazard|hazardpass|hazardcalm|fever|feverend|pass|star|final|finisher|streak|perfect|found|help|trait|heatup)$/.test(e.type)) curDump.notes.push({ t: simNow - t0, e });
      if (e.type === 'result') {
        const ranked = (ranks.S || 0) + (ranks.A || 0) + (ranks.B || 0);
        plays.push(Object.assign({}, e, { m, S: ranked ? Math.round((ranks.S || 0) / ranked * 100) : 0, pauses, tabiGoal: S.save.tabiGoal, zooN: Object.keys(S.save.zoo).length }));
        curDump.result = e; dump.push(curDump); curDump = null; m = null;
        ranks = {}; pauses = 0;
        lookUntil = simNow + 1250 + o.look;
        if (o.dayEvery > 0 && plays.length % o.dayEvery === 0) dayShift += 86400000;
      }
      if (o.v && !o.vStuck && playNo === 1 && /correct|miss|gear|launch|land|result|rush|bigjump|fork|treasure|clockstop|help|fever|zone|pass|star|final|finisher|slip|dodge|hazard|streak|found|trait|heatup/.test(e.type)) {
        console.log(at.toFixed(1).padStart(6), e.type.padEnd(9), e.type === 'correct' ? `${e.key} ${e.kind}${e.star ? '★' : ''}${e.linked ? '' : ' 新'} ${e.word} ${e.ms}ms +${e.gain}m ${e.steps}段 いきおい${e.gear}` : e.type === 'gear' ? `→${e.gear} ${e.why}` : JSON.stringify(Object.assign({}, e, { t: undefined, type: undefined })).slice(0, 200));
      }
    }
    if (S.events.length > 1500) { S.events.splice(0, ei); ei = 0; }
    if (cur && simNow - cur.stuckAt > 90000) {
      if (o.v) { const h = G.hook(); console.log(`!! 行きづまり ${cur.key}  scene=${h.scene} accepting=${h.accepting} typed=${h.typed} keys=${JSON.stringify(h.problem && h.problem.keys)} help=${h.problem && h.problem.help} attempt=${JSON.stringify(cur.attempt)} copy=${cur.copy}`); S.events.slice(-25).forEach((e) => console.log('     ', e.type, JSON.stringify(Object.assign({}, e, { t: undefined, type: undefined })).slice(0, 160))); }
      plays.push({ stuck: cur.key });
      break;
    }
  }
  function rowOf(it, t) { return { t, text: it.p.text, ans: it.p.answer.text, skill: it.p.skill, tier: it.p.tier, kind: it.kind, star: it.star, linked: it.linked, timed: it.timed, heavy: !!it.par.heavy, review: (it.p.review ? (it.p.review.morning ? 'あさ' : '復習') : '') + (it.p.weak ? '弱' : ''), w: it.par.w, std: it.par.std, usual: Math.round(it.par.usual), last: it.last }; }
  console.warn = warn;
  return { persona: o.persona, seed: o.seed, plays, dump: o.dump ? dump : null };
}

// ====================================================================== 表・判定
const f1 = (x) => (x == null ? '-' : (x / 1000).toFixed(1));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
function q(a, f) { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(f * b.length))] : 0; }
const median = (a) => q(a, 0.5);
const pct = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(0) + '%';
const linkOf = (p) => { const f = p.flow, n = f.linked + f.fresh; return n ? f.linked / n : 1; };

function table(r) {
  const out = [' 回   高度   問 ミス  S% 雲まで 延長  実時間 時計 星停止 考え中 分かれ道 1問(s) くさり 終わり    道      段  はらはら     全問正解 本気度 相手'];
  r.plays.forEach((p, i) => {
    if (p.stuck) { out.push(`${String(i + 1).padStart(3)}  行きづまり ${p.stuck}`); return; }
    out.push(`${String(i + 1).padStart(3)} ${String(p.alt).padStart(6)} ${String(p.n).padStart(4)} ${String(p.miss).padStart(3)} ${String(p.S).padStart(4)} ${(p.m.t1 == null ? '-' : p.m.t1.toFixed(1)).padStart(6)} ${String(p.overN).padStart(4)}${p.overBest ? '*' : ' '} ${f1(p.wallMs).padStart(6)} ${f1(p.clockMs).padStart(5)} ${f1(p.stoppedMs).padStart(6)} ${f1(p.thinkMs).padStart(6)} ${p.forks}(${p.hards}) ${f1(p.forkMs).padStart(4)} ${f1(p.avgMs).padStart(6)} ${(linkOf(p) * 100).toFixed(0).padStart(5)}% ${(p.why + (p.overWhy ? '/' + p.overWhy : '')).padEnd(14)} ${String(p.way).padEnd(7)} ${p.tier}  ズ${p.slips} よ${p.dodges} 大${p.bigs} か${p.kakera}  ${p.perfect ? '◎+' + p.plus : ''}  ${'炎'.repeat(p.heat)}${p.heatUp ? '↑' : ''}  ${p.ghost ? p.ghost.kind + (p.ghost.win ? ' かち' : ' まけ') : ''}${p.newBest ? ' 新記録' : ''}`);
  });
  return out.join('\n');
}

function summarize(label, runs, o) {
  const ok = runs.filter((r) => r.plays.length >= o.plays && !r.plays.some((p) => p.stuck)), all = [].concat.apply([], ok.map((r) => r.plays)), byPlay = [];
  for (let i = 0; i < o.plays; i++) byPlay.push(mean(ok.map((r) => r.plays[i].alt)));
  const first = mean(byPlay.slice(0, 3)), late = mean(byPlay.length >= 15 ? byPlay.slice(12, 21) : byPlay.slice(byPlay.length >> 1)), early = mean(byPlay.slice(1, 4)), last3 = mean(byPlay.slice(-3));
  const words = {}, tiers = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  let pairs = 0, flip = 0;
  all.forEach((p) => { for (const k in p.words) words[k] = (words[k] || 0) + p.words[k]; tiers[p.tier]++; });
  // 同じくらいの速さの2回で、まちがいのある回が 全問正解の回より上に来た割合
  ok.forEach((r) => r.plays.forEach((a, i) => r.plays.forEach((b, j) => { if (a.perfect && !b.perfect && b.miss > 0 && i > 2 && j > 2 && Math.abs(a.avgMs - b.avgMs) < 0.1 * a.avgMs && Math.abs(a.overN - b.overN) <= 3) { pairs++; if (b.alt > a.alt) flip++; } })));
  const w = Object.keys(words).reduce((n, k) => n + words[k], 0), way = {}, bad = { same: 0, machi: 0 };
  ok.forEach((r) => r.plays.forEach((p, i) => { way[p.way] = (way[p.way] || 0) + 1; if (i && p.way === r.plays[i - 1].way) bad.same++; if (i && p.way === 'machi' && !/^yuki/.test(label)) bad.machi++; }));
  const noMorning = all.filter((p) => p.mode !== 'toku');
  // 1歩の大きさ：はじめの3問のまん中／倍率がいちばん大きいときの ふつうの1歩（大ジャンプ・むずかしい みちを のぞく）のまん中／1〜10・11〜20・21〜30・31〜40 問目のまん中（まちがえずに続いている間だけ）
  const f3 = [], g5 = [], dec = [[], [], [], []], gap = [];
  all.forEach((p) => { let run = true; const sk = p.m.skies; sk.concat([p.wallMs / 1000]).forEach((t, i, a) => gap.push(t - (i ? a[i - 1] : 0))); p.m.col.forEach((c, i) => { if (c[5] || c[6] >= 2) run = false; if (i < 3) { if (c[0] > 0) f3.push(c[0]); } else if (c[1] >= 4 && !c[3] && c[4] !== 'hard' && c[0] > 0) g5.push(c[0]); if (run && i < 40 && c[0] > 0) dec[Math.floor(i / 10)].push(c[0]); }); });
  // 同じ日の1〜3回目の高さ（全部の日を合わせて まん中）
  const dayN = [[], [], []]; ok.forEach((r) => r.plays.forEach((p, i) => { if (i < 3) dayN[i % 3].push(p.alt); }));
  const alts = all.map((p) => p.alt), late3 = [].concat.apply([], ok.map((r) => r.plays.slice(2)));
  return { spread: q(alts, 0.9) / Math.max(1, q(alts, 0.1)), top8: all.filter((p) => p.maxGear >= 9).length / Math.max(1, all.length), fork3: mean(late3.map((p) => p.forks)), label, n: ok.length, dropped: runs.length - ok.length, byPlay: byPlay.map(Math.round), first, late, drift: first ? (late - first) / first : 0, rise: early ? (last3 - early) / early : 0,
    a1: q(all.filter((p) => p.m.a1 != null).map((p) => p.m.a1), 0.05), n1: q(all.map((p) => p.m.n1 || 99), 0.95), t1: all.map((p) => p.m.t1).filter((x) => x != null),
    zones: ['sunset', 'stars', 'aurora', 'moon'].map((z) => { const a = all.map((p) => p.m.zones[z]).filter((x) => x != null); return { z, share: a.length / Math.max(1, all.length), at: median(a) }; }),
    f3: median(f3), g5: median(g5), dec: dec.map((a) => (a.length >= 8 ? median(a) : null)), dayN: dayN.map(median), gap: gap, back: Math.max(0, ...all.map((p) => p.m.back)), overMin: Math.min(...all.map((p) => p.m.overMin == null ? 1e9 : p.m.overMin)),
    think: all.map((p) => p.thinkMs / 1000), clock: all.map((p) => p.clockMs / 1000), forkN: mean(all.map((p) => p.forks)), forkS: mean(all.map((p) => p.forkMs / 1000)), kakera: mean(all.map((p) => p.kakera)), bigs: mean(all.map((p) => p.bigs)), weakN: mean(all.map((p) => p.flow.weak || 0)), jk: mean(all.map((p) => (p.m.jk || 0) / Math.max(1, p.n))), okR: mean(all.map((p) => p.ok / Math.max(1, p.n))), run9: all.filter((p) => p.m.slow9 >= 3).length / Math.max(1, all.length), mustN: all.map((p) => p.m.must), heat: mean(all.map((p) => p.heat)),
    link: mean(noMorning.map(linkOf)), linkAll: mean(all.map(linkOf)), linkLow: noMorning.filter((p) => linkOf(p) < 0.6).length / Math.max(1, noMorning.length),
    wall: all.map((p) => p.wallMs / 1000), stop: all.map((p) => p.stoppedMs / 1000), n1q: mean(all.map((p) => p.n)), over: all.map((p) => p.overN), clear: all.filter((p) => p.why === 'clear').length,
    starBreak: all.reduce((n, p) => n + p.m.starBreak, 0), thinkBreak: all.reduce((n, p) => n + p.m.thinkBreak, 0), gearLoss: all.reduce((n, p) => n + p.m.gearLoss, 0), slips: mean(all.map((p) => p.slips)), dodges: mean(all.map((p) => p.dodges)), perfect: all.filter((p) => p.perfect).length / Math.max(1, all.length),
    pairs, flip: flip / Math.max(1, pairs), words, w, tiers, way, bad, races: all.filter((p) => p.ghost).length, wins: all.filter((p) => p.ghost && p.ghost.win).length, fever: mean(all.map((p) => p.gear5Sec)), fever5: all.filter((p) => p.gear5Sec >= 5).length / Math.max(1, all.length), S: mean(all.map((p) => p.S)),
    best: all.filter((p, i) => p.newBest).length / Math.max(1, ok.length), zoo: ok.map((r) => r.plays[r.plays.length - 1].zooN), zoo3: ok.map((r) => r.plays[Math.min(2, r.plays.length - 1)].zooN), alt: all.map((p) => p.alt), max: Math.max.apply(null, all.map((p) => p.alt)),
    penguin: ok.map((r) => r.plays.findIndex((p) => (p.charas || []).indexOf('penguin') >= 0) + 1).filter((x) => x > 0), rank: all.filter((p) => p.rankUp).length };
}
function line(s) {
  const p2 = (x) => (x * 100).toFixed(0) + '%', i2 = ' '.repeat(24);
  return [`${s.label.padEnd(23)} 高度 ${s.byPlay.join(' ')}`,
    `1日目 ${Math.round(s.first)} → 5〜7日目 ${Math.round(s.late)}（${pct(s.drift)}）  2〜4回目 → さいごの3回 ${pct(s.rise)}  いちばん高い回 ${s.max}  新記録 ${s.best.toFixed(1)} 回/人  勝ち ${s.wins}/${s.races}  そらランク ${s.rank}`,
    `1歩 はじめの3問 +${s.f3} → ×4 のとき +${s.g5}（${(s.g5 / s.f3).toFixed(1)} 倍）  続けている間の 10問ごと ${s.dec.map((x) => (x == null ? '-' : '+' + x)).join(' → ')}  1日目の1〜3回目 ${s.dayN.join(' → ')}  1つの空 中央 ${median(s.gap).toFixed(0)}s・90% ${q(s.gap, 0.9).toFixed(0)}s`,
    `1問目のあと ${s.a1}m（下から5%）  雲の上まで ${s.n1} 問・中央 ${median(s.t1).toFixed(1)}s（90% ${q(s.t1, 0.9).toFixed(1)}s）  ` + s.zones.map((z) => `${z.z} ${p2(z.share)}@${z.at ? z.at.toFixed(0) : '-'}s`).join('  ') + `  さいごの段 ${s.tiers.join('/')}`,
    `${s.n1q.toFixed(1)} 問／回  実時間 ${q(s.wall, 0.1).toFixed(0)}〜${median(s.wall).toFixed(0)}〜${q(s.wall, 0.9).toFixed(0)}s（最長 ${Math.max.apply(null, s.wall).toFixed(0)}）  重い問題で停止 中央 ${median(s.stop).toFixed(0)}s・最長 ${Math.max.apply(null, s.stop).toFixed(0)}s  考え中で停止 中央 ${median(s.think).toFixed(0)}s・最長 ${Math.max.apply(null, s.think).toFixed(0)}s  延長 ${q(s.over, 0.1)}〜${median(s.over)}〜${q(s.over, 0.9)} 問・最長 ${Math.max.apply(null, s.over)}・30問 ${s.clear} 回`,
    `くさり ${p2(s.link)}（あさの復習のある回もふくめて ${p2(s.linkAll)}・6割を切った回 ${p2(s.linkLow)}）  ×4 平均 ${s.fever.toFixed(0)}s（5秒以上の回 ${p2(s.fever5)}）  S ${s.S.toFixed(0)}%  ずり落ち ${s.slips.toFixed(1)}  大ジャンプ ${s.bigs.toFixed(1)}  分かれ道 ${s.forkN.toFixed(1)}（1回 ${(s.forkS / Math.max(0.01, s.forkN)).toFixed(1)}s・かけら ${s.kakera.toFixed(1)}）  弱点 ${s.weakN.toFixed(1)} 問・受験の5つの型 ${q(s.mustN, 0.1)}〜${median(s.mustN)} 問・受験の計算 ${p2(s.jk)}  一発 ${p2(s.okR)}  9秒が3つ続く回 ${p2(s.run9)}  本気度 ${s.heat.toFixed(1)}  よけた ${s.dodges.toFixed(1)}  全問正解 ${p2(s.perfect)}・同じ速さで ミスのある回が上 ${p2(s.flip)}（${s.pairs} 組）`,
    'ことば ' + Object.keys(s.words).sort((a, b) => s.words[b] - s.words[a]).map((k) => k + ' ' + p2(s.words[k] / s.w)).join('  ') + `  図鑑 3回目 ${median(s.zoo3)}・さいご ${median(s.zoo)}/${ZOO_N}  ペンギン ${s.penguin.length ? median(s.penguin) + '回目' : '-'}  道 ` + Object.keys(s.way).map((k) => k + s.way[k]).join(' '),
  ].join('\n' + i2) + (s.dropped ? `\n${i2}!! 行きづまり ${s.dropped}` : '');
}
function dumpText(r) {
  return r.dump.map((d) => `\n#### ${d.no} 回目  ${d.way}  ${d.result.alt}m  ${d.result.n}問 ミス${d.result.miss} 延長${d.result.overN}\n` + d.rows.map((x) => {
    const n = d.notes.filter((y) => y.t >= x.t && y.t < x.t + (x.res ? x.res.ms : 0) + 40).map((y) => y.e.type + (y.e.zone ? ':' + y.e.zone : y.e.level ? y.e.level : '')).join(' ');
    return `${(x.t / 1000).toFixed(1).padStart(6)} ${x.linked ? '→' : '●'} ${x.star ? '★' : ' '}${x.timed ? 't' : ' '} ${x.kind.padEnd(6)} ${(x.text + ' = ' + x.ans).padEnd(26)} ${x.skill.padEnd(14)} ${x.review} ${x.res ? (x.res.ms / 1000).toFixed(1) + 's ' + x.res.word + ' +' + x.res.gain + 'm ' + x.res.steps + '段' + (x.res.misses ? ' ミス' + x.res.misses : '') : '（答えず）'}  ${n}`;
  }).join('\n')).join('\n');
}

// 基準高度・そらランク・古い保存（v2）の引きつぎ。作った高度の並びで確かめる
function checkRef() {
  const KG = (globalThis.KG = globalThis.KG || {}), bad = [];
  KG.Store = KG.Store || { game: (p, id, d) => (p.g = p.g || Object.assign({}, d)) };
  require(path.join(ROOT, 'nobori/tune.js'));
  require(path.join(ROOT, 'nobori/ways.js'));
  const Meta = require(path.join(ROOT, 'nobori/meta.js')) || globalThis.NB.Meta, T = globalThis.NB.Tune, day = new Date(2026, 3, 6, 16).getTime(), C = (a) => Meta.conv5(Meta.conv4(a), false), D = (a) => Meta.conv5(a, false);
  const play = (alts, save) => { const g = Meta.repair(save || { v: 5 }), out = []; alts.forEach((alt, i) => { const r = Meta.finish(g, 2, { alt: alt, series: [0, alt], t: day + i * 1000 }, null, day + i * 1000); out.push({ ref: g.ref || 0, up: !!r.rankUp, set: r.refSet }); }); return out; };
  const a = play([300, 480, 500, 470, 330, 340, 350, 320, 360, 340, 900, 350]);
  if (!(a[3].ref === 480 && a[3].set && a[2].ref === 0)) bad.push(`4 回目で決まる（${a[3].ref}）`);
  if (a[9].ref !== 350) bad.push(`10 回目までに、2〜10 回目のまん中（350）まで下がる（${a[9].ref}）`);
  if (a.filter((x) => x.set).length !== 1) bad.push('「決まった」の知らせは1度だけ');
  if (a[10].ref !== 350 || a[11].ref !== 350) bad.push(`10 回目のあとは動かない（${a[10].ref} ${a[11].ref}）`);
  const b = play([300, 300, 310, 320, 420, 430, 480, 470, 460, 480, 470, 480, 470, 480, 470, 480]);
  if (b.slice(3).some((x, i) => i && x.ref > b[i + 2].ref && !x.up)) bad.push('ランクアップのほかに基準高度が上がった');
  if (!b.some((x) => x.up && x.ref > 310 * T.RANK_UP)) bad.push('直近 10 回のまん中が 145% をこえたら、そらランクが上がって基準高度を置き直す');
  // 前の版の保存（v3）：同じ力の子の、新しい式での高さに直る。進み具合（たび・空の段・ベストまでの近さ）は変わらない。2回目に開いても変わらない
  const mk = () => { const run = (alt, t) => ({ alt, series: [0, 90, 200, alt], t }), r1 = run(600, day - 9e7), r2 = run(720, day - 8.6e7); return { v: 3, flights: 12, plays: 12, best: 720, bestRun: r2, lastRun: r1, recent: [r1, r2], dayBest: r2, dayMedian: r1, day: '2026-04-05', ref: 600, refSamples: [590, 600, 610], hist: [600, 720], total: 8000, tabiGoal: 26000, usualHi: 620, rank: 1, charas: { penguin: '2026-04-01' } }; };
  const g = mk(), prof = { sessions: [{ game: 'nobori', score: 600 }, { game: 'nobori', mode: 'drill' }, { game: 'zuba', score: 600 }] };
  Meta.repair(g, prof);
  if (!(g.v === 5 && g.best === C(720) && g.bestRun.alt === g.best && g.lastRun.alt === C(600) && g.recent[0].alt === C(600) && g.recent[1].alt === C(720) && g.ref === C(600) && g.usualHi === C(620) && g.rank === 1)) bad.push('v3 の保存を新しい高さに直す ' + JSON.stringify([g.v, g.best, g.bestRun.alt, g.lastRun.alt, g.recent.map((x) => x.alt), g.ref]));
  if (g.lastRun.series[g.lastRun.series.length - 1] !== g.lastRun.alt || g.lastRun.series.some((x, i, a) => i && x < a[i - 1])) bad.push('むかしの自分の控え（1秒ごとの高さ）が、右上がりで さいごが その回の高さ ' + JSON.stringify(g.lastRun.series));
  if (Math.abs(g.total / g.tabiGoal - 8000 / 26000) > 0.001) bad.push('たびの進んだ割合が変わらない');
  if (Math.abs(g.best / g.ref - 720 / 600) > 0.12) bad.push(`ベストと いつもの高さの比が変わりすぎない（${(g.best / g.ref).toFixed(2)}）`);
  if (prof.sessions[0].score !== C(600) || prof.sessions[2].score !== 600) bad.push('遊んだ記録の score も同じだけ直す');
  const again = JSON.stringify(g); Meta.repair(g, prof);
  if (JSON.stringify(g) !== again || prof.sessions[0].score !== C(600)) bad.push('2回目に開いたときは直さない');
  const g2 = Meta.repair({ v: 2, flights: 12, best: 520, ref: 400, total: 8000, tabiGoal: 26000 }, { sessions: [] });
  if (g2.v !== 5 || g2.best !== C(720) || g2.ref !== C(600)) bad.push('v2 の保存は、200m を足してから直す ' + JSON.stringify([g2.v, g2.best, g2.ref]));
  // v4 の保存（第8版）：小2・小5で ちがう点。1秒ごとの高さは、新しい時計の長さに ちぢむ。延長の さいこうは 15問まで
  [[2, false, 'PLAY_SEC'], [5, true, 'PLAY_SEC5W']].forEach(([grade, hi, sec]) => {
    const run = { alt: 1000, series: Array.from({ length: 71 }, (x, i) => Math.round(1000 * i / 70)), t: day }, s = { v: 4, flights: 9, plays: 9, best: 1000, bestRun: run, lastRun: run, recent: [run], ref: 900, jikuBest: 300, overBest: 30, total: 9000, tabiGoal: 60000 }, p = { grade, sessions: [{ game: 'nobori', score: 1000 }, { game: 'nobori', mode: 'jiku', alt: 300 }] };
    Meta.repair(s, p);
    const to = Meta.conv5(1000, hi), n = s.bestRun.series.length - 1;
    if (!(s.v === 5 && s.best === to && s.bestRun.alt === to && s.lastRun === s.bestRun && s.bestRun.series[n] === to && Math.abs(n - 70 * T[sec] / 60) < 2 && s.overBest <= T.OVER_MAX && Math.abs(s.total / s.tabiGoal - 0.15) < 0.002 && p.sessions[0].score === to && p.sessions[1].alt === s.jikuBest)) bad.push(`v4 の保存（${grade}年）を新しい高さに直す ` + JSON.stringify([s.v, s.best, to, n, s.overBest, s.jikuBest, p.sessions]));
    const b4 = JSON.stringify([s, p]); Meta.repair(s, p);
    if (JSON.stringify([s, p]) !== b4) bad.push('v4 の保存：2回目に開いたときは直さない');
  });
  [false, true].forEach((hi) => { for (let a = 1, w = 0; a < 9000; a += 7) { const x = Meta.conv5(a, hi); if (x < w) { bad.push('conv5 が 右上がりでない ' + a); break; } w = x; } });
  // 相手：2〜4回目は前の回。最高記録が ずっと上（いつもの 1.2倍より上）なら、前の回か いつもの高さ。追いつける差なら 自己ベスト
  const opp = (alts) => { const s = Meta.repair({ v: 5 }); s.hi = true; alts.forEach((alt, i) => Meta.finish(s, 5, { alt, series: [0, alt], t: day + i * 1000 }, null, day + i * 1000)); return Meta.opponent(s, day + 99000); };
  const o1 = opp([1400, 900]), o2 = opp([1000, 2000, 1000, 1050, 980, 1020]), o3 = opp([1000, 1100, 1000, 1050, 980, 1020]), o4 = opp([1000, 2000, 1000, 1050, 980, 500]);
  if (!(o1.kind === 'last' && o2.kind === 'last' && o3.kind === 'best' && o4.kind === 'usual' && o4.alt >= 900 && o4.alt <= 1100)) bad.push('相手のえらびかた ' + JSON.stringify([o1.kind, o2.kind, o3.kind, o4.kind, o4.alt]));
  return bad;
}

function child(o) {
  const res = runOne(o);
  process.stdout.write('\n@@' + JSON.stringify(res), () => process.exit(0));
}
function runAll(jobs) {
  return new Promise((done) => {
    const out = new Array(jobs.length); let next = 0, live = 0;
    const max = Math.max(1, Math.min(4, require('os').cpus().length));
    const go = () => {
      if (next >= jobs.length && !live) return done(out);
      while (live < max && next < jobs.length) {
        const i = next++; live++;
        const c = cp.spawn(process.execPath, [__filename, '--child', JSON.stringify(jobs[i])], { stdio: ['ignore', 'pipe', 'inherit'] }); let buf = ''; c.stdout.setEncoding('utf8');
        c.stdout.on('data', (d) => { buf += d; });
        c.on('close', () => { live--; const k = buf.lastIndexOf('\n@@'); if (jobs[i].v) process.stdout.write(buf.slice(0, k < 0 ? undefined : k)); try { out[i] = JSON.parse(buf.slice(k + 3)); } catch (e) { out[i] = { persona: jobs[i].persona, seed: jobs[i].seed, plays: [{ stuck: '（落ちた）' }] }; } go(); });
      }
    };
    go();
  });
}

const DAY1_SEEDS = 40;
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.child) return child(JSON.parse(args.child));
  if (args.help) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n'use strict';\n\/\*\n?/, '')); process.exit(0); }
  const names = String(args.persona || 'aoi,aoi_slow,yuki,yuki_slow').split(','), plays = Number(args.plays || 21), seeds = Number(args.seeds || 3), seed0 = Number(args.seed || 1);
  const base = { plays, look: Number(args.look || 3500), dayEvery: args.dayEvery != null ? Number(args.dayEvery) : 3, set: args.set, v: !!args.v || !!args.vStuck, vStuck: !!args.vStuck, dump: args.dump, toku: args.toku && args.toku !== '1' ? args.toku : null, copy: !!args.copy, chara: args.chara || '', play: args.play && args.play !== '1' ? args.play : 'fly', fork: args.fork && args.fork !== '1' ? args.fork : 'mix', player: args.player && args.player !== '1' ? args.player : null, level: args.level && args.level !== '1' ? args.level : null, band: args.band && args.band !== '1' ? args.band : null, seeded: Number(args.seeded || 0) };
  const judge = !args.steady && !args.improve && !args.v && !args.dump && !args.toku && !args.copy && !args.persona && !args.seeded && !args.play;
  const modes = args.improve ? [{ improve: Number(args.improve) }] : args.steady ? [{ steady: true }] : judge ? [{ steady: true }, { improve: 0.03 }] : [{}];
  const jobs = [], keys = [];
  modes.forEach((md) => names.forEach((persona) => { for (let i = 0; i < seeds; i++) { jobs.push(Object.assign({ persona, seed: seed0 + i }, base, md)); keys.push(persona + '|' + JSON.stringify(md)); } }));
  if (judge) { for (let i = 0; i < Math.max(3, seeds >> 1); i++) { jobs.push(Object.assign({}, base, { persona: 'fast', seed: seed0 + i, plays: 6, steady: true })); keys.push('fast|{}'); jobs.push(Object.assign({}, base, { persona: i % 2 ? 'yuki' : 'aoi', seed: seed0 + i, plays: 3, steady: true, copy: true })); keys.push('copy|{}'); } }
  // 1日目の1〜3回目だけは、乱数 40 通りで見る（14 通りでは、まん中が ±10% ゆれて 合否が運になる）
  if (judge) names.forEach((persona) => { for (let i = 0; i < DAY1_SEEDS; i++) { jobs.push(Object.assign({}, base, { persona, seed: seed0 + i, plays: 3, steady: true })); keys.push(persona + '|day1'); } });
  const res = await runAll(jobs), groups = {};
  res.forEach((r, i) => { (groups[keys[i]] = groups[keys[i]] || []).push(r); });
  if (args.json) { process.stdout.write(JSON.stringify(res) + '\n', () => process.exit(0)); return; }
  if (args.dump) { fs.writeFileSync(args.dump, res.map((r) => `======== ${r.persona} seed ${r.seed}\n` + table(r) + '\n' + dumpText(r)).join('\n\n')); console.log('書き出した: ' + args.dump); }
  if (!judge && seeds <= 3) res.forEach((r) => console.log(`\n${r.persona} seed ${r.seed}\n${table(r)}`));
  console.log('\n---- まとめ（乱数ちがいの平均）');
  const bad = [], sums = {};
  Object.keys(groups).forEach((k) => {
    if (/\|day1$/.test(k)) {
      const d = summarize(k, groups[k], { plays: 3 }).dayN, who1 = k.split('|')[0];
      console.log(`${who1.padEnd(23)} 1日目の1〜3回目のまん中（${DAY1_SEEDS} 通り） ${d.join(' → ')}`);
      if (Math.min(d[1], d[2]) < 0.95 * d[0]) bad.push(`${who1}：1日目の1〜3回目 ${d.join(' → ')}（1回目の 95% 以上）`);
      return;
    }
    const [who, md] = k.split('|'), imp = /improve/.test(md), s = summarize(who + (imp ? ' 速くなる' : who === 'copy' || who === 'fast' ? '' : args.steady || judge ? ' 同じ速さ' : ''), groups[k], who === 'fast' && judge ? { plays: 6 } : who === 'copy' ? { plays: 3 } : base);
    sums[k] = s; console.log(line(s));
    if (!judge) return;
    const no = (c, t) => { if (!c) bad.push(s.label + '：' + t); };
    no(s.dropped === 0, '行きづまり');
    if (who === 'copy') { no(s.max <= 30, `写すだけの子の高さ ${s.max}m（30m 以下）`); return; }
    no(s.a1 >= 12, `1問目のあとの高さ ${s.a1}m`); no(s.n1 <= 4, `雲の上まで ${s.n1} 問`);
    no(s.back <= 0.6, `一度入った空より ${s.back.toFixed(1)}m 下へ落ちた`); no(s.overMin >= 1500, `延長の持ち時間 ${Math.round(s.overMin)}ms（1500 以上）`);
    no(s.spread <= (who === 'yuki_slow' ? 4.5 : imp ? 4.2 : 3.8), `高さの ばらつき（上から1割 ÷ 下から1割）${s.spread.toFixed(1)} 倍`);
    no(s.g5 >= 2 * s.f3, `×4 の1歩 +${s.g5} が、はじめの3問 +${s.f3} の2倍に足りない`);
    s.dec.forEach((x, i) => { if (i && x != null && s.dec[i - 1] != null) no(x >= 0.9 * s.dec[i - 1], `${i * 10 + 1}〜${i * 10 + 10} 問目の1歩 +${x} が、前の10問 +${s.dec[i - 1]} より小さい`); });
    no(s.starBreak === 0, `重い問題の途中で時計が動いた ${s.starBreak} 回`); no(s.thinkBreak === 0, `考えている間に 時計が進んだ ${s.thinkBreak} 回`); no(s.gearLoss === 0, `まちがえていないのに 倍率が下がった ${s.gearLoss} 回`);
    no(s.bad.same === 0 && s.bad.machi === 0, `道：続けて同じ ${s.bad.same}・2回目からの まち ${s.bad.machi}`);
    no(median(s.wall) >= (who === 'yuki_slow' ? 70 : 80) && median(s.wall) <= (who === 'yuki_slow' ? 125 : who === 'yuki' ? 121 : 108), `実時間の中央 ${median(s.wall).toFixed(0)}s`); no(q(s.wall, 0.9) <= 150, `実時間の 90% ${q(s.wall, 0.9).toFixed(0)}s`);
    if (who === 'fast') { no(s.top8 >= 0.9, `とても速い子でも ×8 に届かない（届いた回 ${(s.top8 * 100).toFixed(0)}%）`); return; }
    no(s.link >= (who === 'yuki' ? 0.72 : 0.65), `くさり ${(s.link * 100).toFixed(1)}%（${who === 'yuki' ? 72 : 65}% 以上）`);
    // ゆき（おまかせ）：量とテンポ・受験の計算・波。前は、どの検査も 39問 → 15問 を止めなかった
    if (who === 'yuki') { no(s.n1q >= 18.5 && s.n1q <= (imp ? 26 : 23), `1回 ${s.n1q.toFixed(1)} 問（19〜23 問）`); no(s.jk >= 0.33, `受験の計算 ${(s.jk * 100).toFixed(0)}%（1日目からの7日で 33% 以上。まだ開いていない計算がある。2週間後は 40%）`); no(s.okR >= 0.88 && s.okR <= 0.95, `一発正解 ${(s.okR * 100).toFixed(0)}%（88〜95%）`); no(s.run9 <= 0.06, `9秒以上の問題が 3つ続く回 ${(s.run9 * 100).toFixed(0)}%（6% まで）`); }
    no(median(s.over) >= 3 && median(s.over) <= 12, `延長の中央 ${median(s.over)} 問`);
    no(s.fork3 >= (who === 'yuki_slow' ? 1.2 : 1.7), `分かれ道 3回目から ${s.fork3.toFixed(1)}`);
    if (s.pairs >= 20) no(s.flip <= (who === 'yuki_slow' ? 0.35 : 0.25), `同じ速さで、ミスのある回が上 ${(s.flip * 100).toFixed(0)}%`);
    no(s.weakN >= 2.5, `弱点 ${s.weakN.toFixed(1)} 問（2.5問以上）`); if (/^yuki/.test(who)) no(who === 'yuki_slow' ? median(s.mustN) >= 2 : q(s.mustN, 0.1) >= 1 && median(s.mustN) >= 3, `受験の5つの型 下から1割 ${q(s.mustN, 0.1)} 問・まん中 ${median(s.mustN)} 問`);
    if (imp) no(s.rise >= 0.04, `速くなる子の右上がり ${pct(s.rise)}`); else no(Math.abs(s.drift) <= (who === 'yuki_slow' ? 0.35 : 0.15), `1日目 → 5〜7日目 ${pct(s.drift)}`);
  });
  if (judge) {
    checkRef().forEach((t) => bad.push('基準高度：' + t));
    console.log(bad.length ? '\nNG\n' + bad.map((t) => '  ' + t).join('\n') : '\n合格基準：すべて OK');
    process.exit(bad.length ? 1 : 0);
  }
}
if (require.main === module) main();
module.exports = { runOne, summarize, table, checkRef };
