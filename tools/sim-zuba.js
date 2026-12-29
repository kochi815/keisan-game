#!/usr/bin/env node
/*
 * ゲームA「ズバッと！ほしがえし」の早回し。ブラウザなしで、本物の合戦のロジックを仮想の時計で回す。
 *
 *   node tools/sim-zuba.js                     あおい・ゆき・aoi_slow・yuki_slow × 「同じ速さ」「毎回 3% ずつ速くなる」× 乱数 16 通り × 10 合戦
 *                                              （乱数 4 通りだと、問題数の少ない「遅い子」の役で 横ばいの判定 ±15% が ぶれて × になることがある）
 *   node tools/sim-zuba.js --kid aoi_slow --seeds 8 --battles 10 --detail
 *   node tools/sim-zuba.js --stage map         地図の道順どおりに進む（結果の画面の大きいボタンを押し続けた子。最初の2合戦は④なしの短い合戦）。
 *                                              既定は kusa3（草原の城＝標準の5幕）を くり返す。--stage take3 のように1つのステージも選べる
 *   node tools/sim-zuba.js --stage map --battles 48 --per-day 3 --mode steady    国とり・レベル・解放・きょうのぶん・おうかん・2しゅうめ の進み方を見る
 *   node tools/sim-zuba.js --speedup 0.03      「速くなる子」が1合戦ごとに速くなる割合
 *   node tools/sim-zuba.js --per-day 2         1日に何合戦するか（日をまたぐ復習＝にげ武将が出るように、仮想の日付を進める）
 *   node tools/sim-zuba.js --stage map --json out.json          合戦ごとの記録（1問ずつ・幕ごと）を JSON にも書く（ほかの集計に使う）
 *   node tools/sim-zuba.js --days 0,0,1,1,2,4,4,8,8,15,15,32,32 --stage map    合戦ごとの日付を指定する（にげ武将が なかまになる所まで回す）
 *
 *   node tools/sim-zuba.js --kid mash,idle,fast --stage map --battles 6 --mode steady     でたらめに連打する子・何もしない子・とても速い子（はたの のこり方を見る）
 *   node tools/sim-zuba.js --weapon yari --stage take2                武器を決めて回す（合計の星が どれも ほぼ同じか）
 *
 * 回しているもの：zuba/tune.js・text.js・stages.js・score.js・meta.js・plan.js・war.js・game.js・acts.js・result.js と shared/store.js・learn.js・pad.js（判定）・help.js（助けの段）・naoshi.js を
 * そのまま読み込む。絵（art / field / rules / fx / render / strike）と音（sfx）と DOM（ui・home）だけが空の代役。
 * 「かえした星」は絵の状態に左右されない作りなので、ここで出る星の数は本物のゲームと同じ計算になる。
 *
 * 子どものモデル：tools/playtest/lib/personas.js（ボットと同じ考える時間・キーの間隔・まちがえ方）。
 *   同じ速さの子 … 同じ問題を見ても速くならない（personas の learn を 0 にする）。速さ＝ペルソナの係数そのまま。
 *   速くなる子   … 合戦ごとに、考える時間とキーの間隔を (1 − speedup) 倍にする。
 *
 *   node tools/sim-zuba.js --stage map --battles 18 --strong 8 --mode steady      8合戦 ふつうに遊んでから、のこりは強敵に いどむ（勝率・体力の のこり）
 *   node tools/sim-zuba.js --kid yuki,yuki_slow --level exam --stage map          むずかしさを自分で選んだ小5（hard|exam）
 *   node tools/sim-zuba.js --kid yuki --pace 1.6 --stage map      ほぼ目安どおりの速さの小5（ゆき役は 目安の6割ほどで解く速い子。はじめての合戦の軽い出し方が、ふつうの子では外れないかを見る）
 *   node tools/sim-zuba.js --pick 1                                「どっちを 切る？」で いつも大物をえらぶ子（0 なら いつも群れ。既定 0.5）
 *   node tools/sim-zuba.js --set step.back=3,strong.ease=0.9     tune.js の数を かえて ためす（ファイルは書きかえない）
 *   node tools/sim-zuba.js --kid fast --player yuki --stage map   とても速い小5（市販のゲームに慣れた子）。手ごたえ・重い式の割合・強敵の負けを見る
 *   node tools/sim-zuba.js --kid aoi --player guest --band 34 --stage map   友だちの おためし（3・4年）
 *   node tools/sim-zuba.js --kid careless,copy --stage map        うっかりの子（取れる）・写すだけの子（取れない）
 *
 * 確かめること（× があれば終了コード 1）：
 *   ・はじめての合戦の軽い出し方：自分で「むずかしい・受験」を えらんだ小5の2問目・3問目に「見た瞬間に書ける計算」が出ない（95% 以上）／目安どおりの子（--pace 1.6）・ゆっくりな子では ほとんど外れない（25% まで）
 *   ・第9版（docs/spec-final3.md 3章。「第9版」の行）：小2の総大将の1問は まん中4秒まで・一発で解けたものの 99% が8秒まで／小5は 通分・逆算・わり算などを 1合戦に2問以上（8割の合戦で）／大技は1合戦2回まで／
 *     ゆっくりな子（記録がある合戦）は、来るぞで はたを取られない／「どっちを 切る？」が 4合戦目から7割の合戦で出る／神速・自己最速は1〜3割・極は 2〜10%／あおい役の ふつうの回は ★2以上が7割
 *   ・勝ち負け（第8版。docs/spec-final2.md 3.1〜3.4）：取れなかった合戦が あおい役・ゆき役 8% まで・ゆっくりな子と うっかりの子 15% まで・とても速い子 2% まで・写すだけの子 95% 以上／強敵の負け 25〜60%
 *     （判定なしの目安）「勝ち負け」の行：はたを1本でも取られた・のこり1本・ぎゃくてん・さいごの しょうぶ の割合、敵の1歩・ふみとどまった の数。「中身」の行：一発・直した・写した・急かさない問題・弱点・大乱戦の問題数・本気度
 *   ・たたかいの張り（同じ速さの子）：「来るぞ」（突撃・大技）が 1合戦に 小2 1.6〜4.6 回・小5 0.6〜4.6 回／75% 以上 はねかえせる／はたが平均2本以上のこる（強敵は1.4本）／はじめての合戦の最初の 9 秒は はたを取られない／
 *     「来るぞ」が1度も無い合戦が 小2 5% まで／大乱戦は 12 問まで／同じ幕の順番が続かない
 *   ・同じ速さの子：2〜10 合戦目の星（乱数の平均）が、その平均の ±15% に入る（横ばい）。1合戦目だけ高くない（平均の +15% 以内）
 *   ・速くなる子：星が右上がり（回帰の傾きが正で、8〜10 合戦目の平均 ＞ 1〜3 合戦目の平均）
 *   ・合戦の長さ：あおい役は 105〜135 秒・ゆき役は 105〜140 秒、aoi_slow は 170 秒・yuki_slow は 200 秒以内（標準の5幕。乱数の平均と最長。
 *     小5は 第9版で 総大将に 通分・逆算・わり算を2問 入れたぶん 線を のばした。役は「むずかしい」段を目安より遅く解くので、長めに出る）
 *   ・遅い子（aoi_slow・yuki_slow）：12秒をこえる問題が2問つづくのは 1合戦に 0.6 回まで（重い問題の間あけ。間あけを入れる前の yuki_slow は 0.94 回）
 *   ・同じ速さの子：流星タイムの問数が下がっていかない（はじめの3合戦と さいごの3合戦の差が 15% 以内。むずかしい問題がまざると、上手になっても問数がへる）
 *   ・地図の道順（--stage map）：自己ベストが、はじめの6合戦のうちに6割以上の子で出る（くらべる相手がいつも無い、にならない）／最初の解放が2合戦目までに開く／どの子も道順どおりに進む（毎合戦1つ先へ）／3合戦ごとに国を取る／
 *     1日の3合戦目に「きょうのぶん」の知らせが出る／レベルが下がらない
 *   ・地図の道順・同じ速さの子：おうかん（★3つの上。さいきん3回の自分をこえる）が、7合戦目から先で 18〜38% の合戦で取れる（だれにとっても 3〜5 合戦に1回）／
 *     帯（大きい字）が 1合戦に 13 回まで・先陣と大乱戦の一撃に かぶるのが 35% まで／大乱戦の はじめの3問が どれも すぐ答えの出る問題／同じ式が3回以上出る合戦が 15% 以下／
 *     武将が やさしすぎる計算で始まる合戦が 6% 以下／ごほうびが1つも無い日が 3% 以下（--per-day 2 でも見る）／
 *     25 合戦目から2しゅうめ に入り、道順どおりに進む（--battles 48 で最後まで）。おだい の たっせい が 25〜65%／
 *     「つぎに ひらく　あと◯かっせん」の約束を守る（言った数より おそく開かない・のびない）／「じっくり」の きれいな正解は 連撃より大きい／おうかんが 12 合戦続けて取れない子が 1割まで／
 *     結果の見出しが「あと少し」の合戦は 4割まで（足りない話ばかりにしない）
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { persona: makePersona, DEFS } = require('./playtest/lib/personas.js');

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) { const k = a.slice(2); const v = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : '1'; args[k] = v; }
}
const ROOT = args.root ? path.resolve(args.root) : path.join(__dirname, '..');   // --root <別の版の置き場所>：前の版とくらべるとき
const KIDS = args.kid ? String(args.kid).split(',') : ['aoi', 'yuki', 'aoi_slow', 'yuki_slow'];
// 乱数は 16 通り：8 通りだと、合戦ごとの平均のぶれ（標準誤差 7% ほど）だけで「横ばい ±15%」を出たり入ったりする
// （ゆっくりな小5役の 3日目の最初の合戦は、復習がまとまって戻るぶん 本当に 13% ほど低い。そこに ぶれが乗る）
const SEEDS = Number(args.seeds || 16), BATTLES = Number(args.battles || 10), SPEEDUP = Number(args.speedup || 0.03);
const STAGE = args.stage || 'kusa3', PER_DAY = Number(args['per-day'] || 2), DETAIL = !!args.detail;
const DAYS = args.days ? String(args.days).split(',').map(Number) : null;      // 合戦ごとの日付（省くと PER_DAY から）
const MAP = STAGE === 'map' || STAGE === 'auto';
const MODES = args.mode ? String(args.mode).split(',') : ['steady', 'faster'];
const JSON_OUT = args.json || '';
const G5 = (kid) => (args.player ? /yuki/.test(args.player) : /yuki|careless/.test(kid));      // 小5の保存で回すか（--player yuki --kid fast ＝ とても速い小5）
const WEAPON = args.weapon || '';                // --weapon fude|yari|uchiwa：武器を決めて回す（合計の星が どれも ほぼ同じかを見る）
const WAZA = args.waza !== '0';                 // 必殺技を、たまったら 1.5 秒後に押す（--waza 0 で押さない：とどめに乗る）
const TRACE = Number(args.trace || 0);          // --trace N：乱数1の N 合戦目のイベントを全部出す
const STRONG = Number(args.strong || 0);         // --strong 6：6合戦 ふつうに遊んでから、のこりは ぜんぶ 強敵
const PICK = args.pick != null ? Number(args.pick) : 0.5;      // --pick 0〜1：「どっちを 切る？」で 大物をえらぶ割合
const PACE = Number(args.pace || 1);             // --pace 1.6：その役の 考える時間と打つ間を 1.6 倍に（ゆき役 × 1.6 ＝ ほぼ目安どおりの「ふつうの速さ」の小5）
const LEVEL = args.level || '';                  // --level hard|exam：むずかしさを自分で選んだ小5
const FRAME = 1000 / 60;

// ------------------------------------------------------------ 代役（絵・音・DOM）
// 何を読んでも・呼んでも自分を返し、数として使うと 0 になる「穴」
function hole() {
  const store = Object.create(null);
  const f = function () { return h; };
  const h = new Proxy(f, {
    get(t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'length') return 0; return k in store ? store[k] : h; },
    set(t, k, v) { store[k] = v; return true; },
    apply() { return h; },
  });
  return h;
}

// ------------------------------------------------------------ ゲームを1人ぶん立ち上げる（仮想の時計つき）
function boot(playerId, rngSeed) {
  const clock = { t: 1000, wall0: new Date(2026, 3, 6, 16, 0, 0).getTime(), day: 0 };
  const timers = [];
  let timerSeq = 0;
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(FakeDate.now()); }
    static now() { return clock.wall0 + clock.day * 86400000 + Math.round(clock.t); }
  }
  // Math.random も種つきにする（学習の状態の初期値などに使われる。同じ引数なら同じ結果になるように）
  let ms = (rngSeed * 40503 + 12345) >>> 0;
  const M = Object.create(Math);
  M.random = () => { ms = (ms + 0x6D2B79F5) >>> 0; let t = ms; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const sandbox = {
    console, Math: M, JSON, Date: FakeDate,
    performance: { now: () => clock.t },
    setTimeout: (fn, ms) => { timers.push({ at: clock.t + (ms || 0), fn, id: ++timerSeq }); return timerSeq; },
    clearTimeout: (id) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  const load = (rel) => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
  ['shared/store.js', 'shared/learn.js', 'shared/pad.js', 'shared/help.js', 'shared/naoshi.js', 'zuba/tune.js', 'zuba/text.js', 'zuba/stages.js', 'zuba/score.js', 'zuba/strong.js', 'zuba/meta.js'].forEach(load);
  const { KG, ZB } = sandbox;
  // --set step.back=3,strong.hp=1.05：tune.js の数を かえて ためす
  if (args.set) String(args.set).split(',').forEach((q) => { const [k, v] = q.split('='), p = k.split('.'); let o = ZB.Tune; while (p.length > 1) o = o[p.shift()]; o[p[0]] = v === 'true' ? true : v === 'false' ? false : Number(v); });
  KG.Platform = { paused: false, pause() {}, resume() {}, tapGuard() {}, perf: { scale: 1 } };
  ZB.Art = hole(); ZB.Fx = hole(); ZB.Field = hole(); ZB.Sfx = hole(); ZB.Strike = hole(); ZB.Waza = hole(); ZB.Render = { mirror: false };
  const banners = [];                              // 帯（大きい字の横断幕）が出た時刻
  ZB.Fx.setBanner = () => { banners.push(clock.t); };
  ['zuba/plan.js', 'zuba/war.js', 'zuba/last.js', 'zuba/game.js', 'zuba/acts.js'].concat(fs.existsSync(path.join(ROOT, 'zuba/choice.js')) ? ['zuba/choice.js'] : [], ['zuba/result.js']).forEach(load);
  const profile = KG.Store.load(playerId);
  if (args.band) { const b = KG.Learn.BANDS.find((x) => x.id === String(args.band)); profile.grade = b.grade; profile.learn = KG.Learn.trial(b.id); }      // 友だちの おためし（--player guest --band 34）
  ZB.Text.use(profile.grade);
  // 出題の乱数（mulberry32）
  let a = (rngSeed * 2654435761) >>> 0;
  const rng = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ui = new Proxy({}, { get: () => () => {} });   // 画面（式のパネル・結果・地図）は、何を呼ばれても何もしない
  const help = KG.Help.create({ grade: profile.grade, onChange: (lv, info) => ZB.Game.onHelp(lv, info) });      // 画面なし：段だけが進む
  ZB.Game.init({ profile, ui, rng, help });
  if (LEVEL && KG.Learn.setLevel) KG.Learn.setLevel(profile.learn, LEVEL);
  if (WEAPON) { const s = ZB.Game.X.save; s.own = { 'w:yari': 1, 'w:uchiwa': 1 }; s.wear.w = WEAPON; }
  function step() {                                // 1フレーム進める
    clock.t += FRAME;
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= clock.t) { const tm = timers.splice(i, 1)[0]; tm.fn(); }
    ZB.Game.update(FRAME / 1000, clock.t);
  }
  // ヒントを押した：画面なしの KG.Help にはボタンが無いので、同じ結果（考え方を見た・敵が待つ）を作る
  function pushHint(c) { c.hintAsked = true; help.level = Math.max(help.level, 1); try { help.asked = true; } catch (e) { /* 前の版 */ } }
  return { clock, KG, ZB, G: ZB.Game, profile, step, banners, help, pushHint };
}

// ------------------------------------------------------------ ボット（personas.js の計画どおりにキーを押す）
const NEAR = { 1: '2', 2: '3', 3: '2', 4: '5', 5: '6', 6: '5', 7: '8', 8: '9', 9: '8', 0: '9', '.': '0', '/': '0' };
function makeBot(env, per, kidName) {
  const { G, KG, ZB, clock } = env;
  let plan = null, wazaAt = 0, pickAt = 0, pickBig = false;
  // でたらめに連打する子（mash）と、何もしない子（idle）
  if (per.kind === 'idle') return function () {};
  if (per.kind === 'mash') {
    let at = 0;
    return function () {
      const st = G.state();
      if (st.scene !== 'play' || clock.t < at) return;
      at = clock.t + per.rng.range(per.def.tapMs[0], per.def.tapMs[1]);
      G.onKey(String(Math.floor(per.rng.range(0, 9.999))));
    };
  }
  const targetOf = (pr) => { const sk = KG.Learn.skill(pr.skill); return sk ? { ms: sk.targetMs, grade: sk.grade } : { ms: 0, grade: null }; };
  function afterMiss(kind, pr) {
    plan.misses++;
    const r = per.afterMiss({ kind, misses: plan.misses, revealed: !!pr.revealed, keys: pr.keys });
    plan.attempt = r.attempt; plan.copy = plan.copy || r.copy; plan.form = null;
    plan.nextAt = clock.t + Math.max(420, r.waitMs);
  }
  return function tick() {
    const st = G.state(), pr = st.problem, now = clock.t;
    if (WAZA && st.stats.waza) { if (!wazaAt) wazaAt = now + 1500; else if (now >= wazaAt) { G.waza(); wazaAt = 0; } } else wazaAt = 0;
    if (st.scene !== 'play' || !pr) { plan = null; return; }
    // 「どっちを 切る？」：1〜2 秒 見くらべてから、大物の札を押す（PICK の割合）か、そのまま 軽いほうの答えを打つ
    if (pr.pick === 'ask') {
      if (!pickAt) { pickAt = now + per.rng.range(1000, 2200); pickBig = per.rng.range(0, 1) < PICK; }
      if (now < pickAt) return;
      pickAt = 0; ZB.Pick2.choose(pickBig ? 'a' : 'b'); plan = null; return;
    }
    if (!plan || plan.key !== pr.key || plan.shownAt !== pr.shownAt) {
      const tg = targetOf(pr);
      const p = per.startProblem({ key: pr.key, keys: pr.keys, tier: pr.tier, targetMs: tg.ms, skillGrade: tg.grade, revealed: pr.revealed });
      plan = { key: pr.key, shownAt: pr.shownAt, attempt: p.attempt, copy: !!p.copy, misses: 0, prev: null,
        nextAt: pr.shownAt + per.react() * 0 + p.thinkMs + p.distractMs, form: null, help: 0, hintAt: per.planHint ? per.planHint(p) : null, eraseAt: 0 };
      if (plan.hintAt != null) plan.hintAt += pr.shownAt;
      if (p.attempt.kind === 'form') plan.form = { seq: p.attempt.seq.slice(), from: p.attempt.from, i: 0 };
    }
    if (pr.revealed && !plan.copy) {               // 答えが出た：写す
      const p = per.startProblem({ key: pr.key, keys: pr.keys, tier: pr.tier, revealed: true });
      plan.copy = true; plan.attempt = p.attempt; plan.form = null; plan.nextAt = now + p.thinkMs;
    }
    // 助けの段が上がった：読んでから、残りを少し速く・正確に（play.js と同じ）
    if (pr.help > plan.help) {
      plan.help = pr.help;
      const h = plan.copy ? null : per.afterHint({ level: pr.help, remainMs: plan.nextAt - now, attempt: plan.attempt });
      if (h) { plan.nextAt = now + h.waitMs; plan.attempt = h.attempt; plan.hintAt = h.moreMs == null ? null : now + h.moreMs; }
    }
    if (plan.hintAt != null && now >= plan.hintAt) {      // ヒントボタン（画面が無いので、KG.Help の段を直に上げるかわりに「押した」とみなす）
      plan.hintAt = null;
      const c = G.debug.cur();
      if (!plan.copy && plan.nextAt - now > 500 && c && c.p.step && pr.help < 1) { env.pushHint(c); return; }
    }
    // 分数の行き止まり：わくを たたいて消す
    if (plan.eraseAt && now >= plan.eraseAt) { plan.eraseAt = 0; env.help.erase(0, now); plan.nextAt = now + 500; return; }
    if (!st.accepting || now < plan.nextAt) return;
    // 答えを写すだけの子：答えが出るまでは、でたらめに押しつづける
    if (kidName === 'copy' && !pr.revealed && plan.misses > 0) {
      const want = pr.keys[st.typed], bad = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].filter((k) => k !== want), m0 = st.stats.miss;
      G.onKey(bad[Math.floor(per.rng.range(0, bad.length - 0.001))]); plan.nextAt = now + per.rng.range(500, 1000); if (G.state().stats.miss > m0) plan.misses++;
      return;
    }
    const typed = st.typed, at = plan.attempt, miss0 = st.stats.miss;
    let key, kind = 'ok';
    if (plan.form && typed >= plan.form.from) {     // 分数の打ち方をまちがえる（分子から・「分の」ぬけ）
      key = plan.form.seq[plan.form.i++];
      if (plan.form.i >= plan.form.seq.length) { plan.form = null; kind = 'form'; plan.attempt = { wrongAt: -1, wrongKey: null }; }
    } else if (at.kind === 'order') { key = at.wrongKey; kind = 'order'; plan.attempt = { wrongAt: -1, wrongKey: null }; }
    else if (typed === at.wrongAt) { key = at.wrongKey; kind = 'wrong'; }
    else if (plan.stall) { key = '/'; plan.stall = 0; }   // 打ち方の案内が出た（「分の」が光っている）：光ったキーを押す
    else if (pr.keys[typed] == null) { if (!plan.eraseAt) plan.eraseAt = now + 1600; return; }        // 行き止まり：「わくを おすと けせるよ」を見て消す
    else if (!plan.copy && per.slips()) { key = NEAR[pr.keys[typed]] || '1'; kind = 'slip'; }
    else key = pr.keys[typed];
    if (args['debug-bot'] && now - plan.shownAt > 40000 && (plan.dump = (plan.dump || 0) + 1) <= 6) {
      const c = G.debug.cur();
      console.log(`      [bot] ${pr.key} keys=${pr.keys.join('')} typed=${typed} judge.typed=${c ? c.judge.typed.join('') : '-'} expected=${c ? c.judge.expected : '-'} press=${key} kind=${kind} at=${JSON.stringify(at)} copy=${plan.copy} revealed=${pr.revealed}`);
    }
    G.onKey(key);
    const s2 = G.state();
    if (!s2.problem || s2.problem.shownAt !== pr.shownAt) { per.learn(pr.key); plan = null; return; }   // 正解して次へ
    if (s2.stats.miss > miss0) afterMiss(kind === 'ok' ? 'wrong' : kind === 'form' ? 'wrong' : kind, s2.problem);
    else if (kind === 'order' || kind === 'form') { const r = per.afterMiss({ kind, misses: plan.misses, revealed: false, keys: pr.keys }); plan.nextAt = now + r.waitMs; }
    else {
      if (kind === 'wrong') plan.attempt = { wrongAt: -1, wrongKey: null };
      // 受理も ミスもされなかった（約分前の分母のあとに数字を打って、打ち方の案内が出た）：案内を読んでから、光ったキーを押す
      if (kind === 'ok' && s2.typed === typed && pr.keys.indexOf('/') >= 0) { plan.stall = 1; plan.nextAt = now + 900; }
      else plan.nextAt = now + per.keyGap(key, pr.keys[s2.typed]);
    }
    plan.prev = key;
  };
}

// ------------------------------------------------------------ 1人 × 10 合戦
function scaled(base, f, steady) {
  const d = DEFS[base];
  if (!d.coef) return {};
  const o = { coef: {}, keyMs: d.keyMs.map((v) => v * f), minThinkMs: d.minThinkMs * f };
  Object.keys(d.coef).forEach((k) => { o.coef[k] = d.coef[k] * f; });
  if (steady) o.learn = { speed: 0, acc: 0, maxSpeed: 0, maxAcc: 0 };
  return o;
}
function runKid(kid, mode, seed) {
  const env = boot(args.player || DEFS[kid].player || 'guest', seed * 31 + kid.length), { G, clock } = env, rows = [];
  const ev0 = [];
  let nextStage;                                   // 地図の道順：結果の画面の大きいボタンの行き先（result イベントの next）
  for (let b = 0; b < BATTLES; b++) {
    const f = PACE * (mode === 'faster' ? Math.pow(1 - SPEEDUP, b) : 1);
    const per = makePersona(kid, { seed: seed * 1000 + b, overrides: scaled(kid, f, true) });
    const bot = makeBot(env, per, kid);
    clock.day = DAYS ? DAYS[Math.min(b, DAYS.length - 1)] : Math.floor(b / PER_DAY);
    G.events.length = 0; env.banners.length = 0;
    // 強敵（--strong N：N 合戦目から先は、取った国の強敵に じゅんばんに いどむ）
    const S = env.ZB.Stages, save = G.X.save, strong = STRONG > 0 && b >= STRONG;
    if (strong) { save.strongOn = save.strongOn || 1; const k = S.KUNI[(b - STRONG) % Math.max(1, S.KUNI.filter((x) => save.took[x.id]).length)].id; G.startBattle(k + '3', { strong: true }); }
    else G.startBattle(MAP ? nextStage : STAGE);
    const t0 = clock.t;
    let guard = 0;
    let paused = 0;
    while (G.scene !== 'result' && clock.t - t0 < 600000 && guard++ < 1e6) { env.step(); bot(); if (G.scene === 'pause') { if (per.kind === 'idle') { paused = clock.t - t0; break; } G.resume(); env.help.typed(clock.t); } }      // 再開＝だれかが さわった（KG.Help の手が止まった時間を 0 に。画面のある本物では onResume が する）
    if (paused) { const s = G.state().stats; ev0.push({ idle: Math.round(paused / 1000), flags: s.flags, n: s.n }); rows.idle = ev0; G.resume(); G.quitBattle(); continue; }
    const ev = G.events.slice(), res = ev.filter((e) => e.type === 'result').pop() || {}, cor = ev.filter((e) => e.type === 'correct');
    if ((TRACE && seed === 1 && b + 1 === TRACE) || (args['trace-stuck'] && G.scene !== 'result')) {
      console.log(`      --- ${kid} ${mode} 乱数 ${seed} の ${b + 1} 合戦目 ---`);
      ev.forEach((e) => {
        if (e.type === 'key' || e.type === 'scene') return;
        const o = Object.assign({}, e); delete o.t; delete o.type;
        console.log(`      [${((e.t - t0) / 1000).toFixed(1).padStart(6)}] ${e.type.padEnd(9)} ${JSON.stringify(o)}`);
      });
    }
    // 1問ずつ（--json）
    const probs = [];
    ev.forEach((e) => {
      if (e.type === 'problem') probs.push({ t: Math.round(e.t - t0), key: e.key, text: e.text, skill: e.skill, tier: e.tier, phase: e.phase, timed: e.timed, quick: e.quick, review: e.review, weak: e.weak, w: e.w, std: e.std });
      else if (e.type === 'correct' && probs.length) Object.assign(probs[probs.length - 1], { ms: e.ms, rank: e.rank, n: e.n, kind: e.kind, misses: e.misses, revealed: e.revealed, how: e.how, speed: e.speed, pick: e.pick, ikioi: e.ikioi, word: e.word, help: e.help, heavy: e.heavy, at: Math.round(e.t - t0) });
    });
    const duel = ev.filter((e) => e.type === 'boss' && e.kind === 'duel' && e.state !== 'down').map((e) => ({ state: e.state, name: e.name, skill: e.skill }));
    const ph = {}; let last = null, lastT = t0;
    ev.forEach((e) => { if (e.type === 'problem' || e.type === 'result') { if (last) ph[last] = (ph[last] || 0) + (e.t - lastT); last = e.type === 'result' ? null : e.phase; lastT = e.t; } });
    const ranked = cor.filter((e) => e.rank), tiers = [0, 0, 0, 0], vanT = [0, 0, 0, 0];
    cor.forEach((e) => { if (e.kind === 'normal') { tiers[e.tier]++; if (e.phase === 'van') vanT[e.tier]++; } });
    const big = cor.filter((e) => e.kind === 'normal' || e.kind === 'boss' || e.kind === 'gen' || e.kind === 'nige').map((e) => e.tier);
    let run3 = 0, cur = 0; big.forEach((t) => { cur = t === 3 ? cur + 1 : 0; run3 = Math.max(run3, cur); });
    // 絵と音の「何も起きない」最長：ここでは正解・ミス・幕のイベントの間隔（考えている間の「ため」は絵の側なので数えない）
    const long = cor.map((e) => e.ms > 12000);
    rows.push({
      o15: cor.filter((e) => e.ms > 15000).length, timeUp: cor.filter((e) => e.revealed && !e.misses).length, pair12: long.filter((v, i) => v && long[i - 1]).length,
      stars: res.stars || 0, sec: res.sec || Math.round((clock.t - t0) / 1000), n: res.n || 0, ok: res.ok || 0, done: G.scene === 'result',
      S: ranked.length ? ranked.filter((e) => e.rank === 'S').length / ranked.length : 0, tiers, vanT, run3, rush: res.rush || 0, ph, stage: res.stage,
      nige: ev.filter((e) => e.type === 'nige').reduce((m, e) => { m[e.state] = (m[e.state] || 0) + 1; return m; }, {}),
      threat: res.threat || 0, parry: res.parry || 0, lost: res.flagLost || 0, flags: res.flags == null ? 3 : res.flags, won: res.won !== false, words: res.words || {}, waza: res.waza || 0, strong: !!res.strong, hp: res.hp || 0, left: res.left || 0, heat: (ev.find((e) => e.type === 'battle') || {}).heat || 0, up: !!res.up, gate: res.gate || '', pinch: !!res.pinch, revs: res.revs || 0, last: res.last || '', steps: res.steps || 0, held: res.held || 0, pts: res.pts || 0, first: res.first || 0, hint: res.hint || 0, fixed: res.fixed || 0, copy: res.copy || 0, meleeP: ev.filter((e) => e.type === 'problem' && e.phase === 'melee').length, meleeG: (ev.find((e) => e.type === 'melee') || {}).waves || 0, mid: ev.some((e) => e.type === 'boss' && e.kind === 'mid' && e.state === 'in'), weakP: ev.filter((e) => e.type === 'problem' && e.weak).length, calmP: ev.filter((e) => e.type === 'problem' && (e.calm || e.heavy)).length, plan: res.plan || '', odd: res.odd || '',
      margin: ev.reduce((m, e) => { if (e.type === 'danger') m.ms = e.ms; else if (e.type === 'pushback') m.list.push(e.left / m.ms); return m; }, { ms: 1, list: [] }).list,      // はねかえしたとき、「来るぞ」の のこり時間の割合
      thKind: ev.filter((e) => e.type === 'danger').map((e) => e.kind), lostKind: ev.filter((e) => e.type === 'flag').map((e) => e.kind), waves: ev.filter((e) => e.type === 'wave').length, heavy: probs.filter((p) => p.heavy).length,
      kuzure: ev.filter((e) => e.type === 'kuzure').length, pick: (ev.filter((e) => e.type === 'pick' && /^[ab]$/.test(e.state))[0] || {}).state || '', lure: ev.filter((e) => e.type === 'lure').length, nBoss: ev.filter((e) => e.type === 'danger' && e.kind === 'boss').length, soft: ev.filter((e) => e.type === 'danger' && e.soft).length,
      pace: G.X.save && env.G.learnNow().pace, scenes: ev.filter((e) => e.type === 'idle' && /^scene/.test(e.kind)).length,
      reveal: ev.filter((e) => e.type === 'reveal').length, star3: res.star3 || 0, near: res.near || '', best: !!res.best,
      firstLost: (ev.find((e) => e.type === 'flag') || { t: Infinity }).t - t0,
      rushMs: (ev.find((e) => e.type === 'rush' && e.state === 'end') || {}).ms || 0,
      crown: !!res.crown, line: res.line || 0, odai: res.odai || '', danger: res.danger || 0, back: res.back || 0, clean: res.clean || 0,
      band: env.banners.length, hits: cor.filter((e) => e.phase === 'van' || e.phase === 'melee').length,
      bandOn: cor.filter((e) => (e.phase === 'van' || e.phase === 'melee') && env.banners.some((t) => t >= e.t - 1 && t <= e.t + 400)).length,
      melee3: ev.filter((e) => e.type === 'problem' && e.phase === 'melee').slice(0, 3).filter((e) => e.quick || e.weak).length, meleeN: ev.filter((e) => e.type === 'problem' && e.phase === 'melee').length,
      jik: (() => { const a = ev.filter((e) => e.type === 'problem' && e.phase === 'gen'); return a.length >= 2 ? a[a.length - 2] : null; })(),
      quick: res.quick || 0, perfect: !!res.perfect, head: res.head || '', sub: res.sub || '', grew: res.grew || null, wait: res.wait || 0, dry: res.dry || 0, hot: ev.filter((e) => e.type === 'hot').length, brisk: ev.some((e) => e.type === 'brisk'), probs, duel, seed, b, ikioi1: (ev.find((e) => e.type === 'ikioi' && e.level === 1) || { t: Infinity }).t - t0,
      lv: res.lv || 0, took: res.took || '', unlock: res.unlock || '', daily: res.daily || 0, next: res.next || '', total: res.total || 0, day: clock.day,
    });
    if (!strong) nextStage = res.next || undefined;
    for (let i = 0; i < 210; i++) env.step();      // 結果の画面を 3.5 秒ながめる
  }
  return rows;
}

// ------------------------------------------------------------ 集計と判定
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const lpad = (s, n) => String(s).padStart(n);
const pct = (x) => (x * 100).toFixed(0) + '%';
function slope(ys) { const n = ys.length, mx = (n - 1) / 2, my = mean(ys); let a = 0, b = 0; ys.forEach((y, i) => { a += (i - mx) * (y - my); b += (i - mx) * (i - mx); }); return a / b; }

let bad = 0;
const dump = [];
let only = false;                                 // 写すだけの子・でたらめに連打する子：取れないことだけを見る
const LV = args.level && args.level !== 'auto';   // むずかしさを自分で選んだ子：おまかせ用の線は 目安だけ（△。数えない）
const check = (cond, text, must) => { if (only && !must) return; if (!cond && !LV) bad++; console.log(`      ${cond ? '○' : LV ? '△' : '×'} ${text}`); };
const env0 = boot('guest', 1);                     // ステージの一覧を読むためだけ

console.log(`ゲームA 早回し：ステージ ${MAP ? '地図の道順' : STAGE}、${BATTLES} 合戦 × 乱数 ${SEEDS} 通り、${DAYS ? '日付 ' + DAYS.join(',') : '1日 ' + PER_DAY + ' 合戦'}。星＝かえした星（記録に残る数字）`);
for (const kid of KIDS) {
  only = kid === 'copy' || kid === 'mash';
  for (const mode of MODES) {
    const all = [];
    for (let s = 1; s <= SEEDS; s++) all.push(runKid(kid, mode, s));
    if (JSON_OUT) all.forEach((r) => r.forEach((x) => dump.push(Object.assign({ kid, mode }, x))));
    if (all[0].idle) { console.log(`■ ${kid}：自動の一時停止まで ${all.map((r) => r.idle.map((x) => x.idle + '秒・はた' + x.flags).join(' / ')).join('  ')}`); check(all.every((r) => r.idle.every((x) => x.idle <= 120 && x.flags >= 1)), '何もしない子：2分までに自動の一時停止。時間だけでは 負けない（はたは1本以上のこる）'); continue; }
    const col = (fn) => Array.from({ length: BATTLES }, (_, b) => mean(all.map((r) => fn(r[b]))));
    const stars = col((r) => r.stars), secs = col((r) => r.sec), ns = col((r) => r.n), Ss = col((r) => r.S), rush = col((r) => r.rush);
    const flat = all.reduce((a, r) => a.concat(r), []);
    console.log('');
    console.log(`■ ${kid}（${DEFS[kid].label}） ${mode === 'steady' ? '同じ速さ' : `毎回 ${(SPEEDUP * 100).toFixed(0)}% ずつ速くなる`}`);
    console.log('      合戦      ' + stars.map((_, i) => lpad(i + 1, 6)).join(''));
    console.log('      星        ' + stars.map((v) => lpad(Math.round(v), 6)).join(''));
    console.log('      長さ 秒   ' + secs.map((v) => lpad(Math.round(v), 6)).join(''));
    console.log('      問題数    ' + ns.map((v) => lpad(v.toFixed(1), 6)).join(''));
    console.log('      S %       ' + Ss.map((v) => lpad((v * 100).toFixed(0), 6)).join(''));
    console.log('      流星 問   ' + rush.map((v) => lpad(v.toFixed(1), 6)).join(''));
    if (DETAIL) all.forEach((r, i) => console.log(`      乱数${i + 1} 星   ` + r.map((x) => lpad(x.stars, 6)).join('') + '   秒 ' + r.map((x) => x.sec).join(' ')));
    const tiers = [0, 1, 2, 3].map((t) => flat.reduce((a, r) => a + r.tiers[t], 0)), tt = tiers.reduce((a, b) => a + b, 0) || 1;
    const vanT = [0, 1, 2, 3].map((t) => flat.reduce((a, r) => a + r.vanT[t], 0)), vt = vanT.reduce((a, b) => a + b, 0) || 1;
    const phs = ['van', 'duel', 'rush', 'melee', 'gen'].map((p) => `${p} ${(mean(flat.map((r) => (r.ph[p] || 0) / 1000))).toFixed(0)}`).join(' / ');
    const nige = flat.reduce((m, r) => { Object.keys(r.nige).forEach((k) => { m[k] = (m[k] || 0) + r.nige[k]; }); return m; }, {});
    console.log(`      ふつうの一撃の段（小/中/大/特大）：全体 ${tiers.map((v) => pct(v / tt)).join(' / ')}   先陣 ${vanT.map((v) => pct(v / vt)).join(' / ')}   特大 1合戦に ${(tiers[3] / flat.length).toFixed(1)} 発・最長の連続 ${Math.max(...flat.map((r) => r.run3))}`);
    console.log(`      幕の長さ（秒・平均）：${phs}   流星タイムの実時間 ${(mean(flat.map((r) => r.rushMs)) / 1000).toFixed(1)}〜${(Math.max(...flat.map((r) => r.rushMs)) / 1000).toFixed(1)} 秒`);
    console.log(`      1合戦あたり：にげた ${((nige.fled || 0) / flat.length).toFixed(1)}・あらわれた ${((nige.in || 0) / flat.length).toFixed(1)}・勝った ${((nige.won || 0) / flat.length).toFixed(1)}・また逃げた ${((nige.again || 0) / flat.length).toFixed(1)}・なかま ${((nige.nakama || 0) / flat.length).toFixed(2)}／` +
      `総くずれ ${(mean(flat.map((r) => r.kuzure))).toFixed(2)}・答えを見た ${(mean(flat.map((r) => r.reveal))).toFixed(1)}・★ ${(mean(flat.map((r) => r.star3))).toFixed(1)}・自己ベスト ${flat.filter((r) => r.best).length}/${flat.length}`);
    console.log(`      長くかかった問題（1合戦あたり）：15秒超 ${mean(flat.map((r) => r.o15)).toFixed(2)}・時間切れ（ミスなしで答えが出た）${mean(flat.map((r) => r.timeUp)).toFixed(2)}・12秒超が2問つづいた ${mean(flat.map((r) => r.pair12)).toFixed(2)}`);
    check(flat.every((r) => r.done), `どの合戦も結果まで行く（${flat.filter((r) => r.done).length}/${flat.length}）`);
    const slow = /_slow$/.test(kid), secAll = flat.map((r) => r.sec), secMean = mean(secAll), secMax = Math.max(...secAll), secMin = Math.min(...secAll);
    if (!MAP && mode === 'steady') {
      if (slow) check(secMax <= (kid === 'yuki_slow' ? 200 : 170), `合戦の長さ：${kid === 'yuki_slow' ? 200 : 170} 秒以内（平均 ${secMean.toFixed(0)}・最短 ${secMin}・最長 ${secMax}）`);
      else check(secMean >= 105 && secMean <= (G5(kid) ? 140 : 135), `合戦の長さ：平均が 105〜${G5(kid) ? 140 : 135} 秒（平均 ${secMean.toFixed(0)}・最短 ${secMin}・最長 ${secMax}。範囲内 ${pct(secAll.filter((v) => v >= 105 && v <= 135).length / secAll.length)}）`);
    } else console.log(`      ・ 合戦の長さ：平均 ${secMean.toFixed(0)}・最短 ${secMin}・最長 ${secMax}`);
    if (slow && mode === 'steady') check(mean(flat.map((r) => r.pair12)) <= (kid === 'yuki_slow' ? 0.9 : 0.6), `続けて固まらない：12秒をこえる問題が2問つづくのは 1合戦に ${mean(flat.map((r) => r.pair12)).toFixed(2)} 回（${kid === 'yuki_slow' ? '0.9 まで。第9版で 総大将に 通分・逆算・わり算を2問 入れたぶん' : '0.6 まで'}）`);
    // たたかいの張り：来るぞ（突撃・大技）の数・はねかえした割合・のこった はた
    const later = flat.filter((r) => r.b >= 2 || !MAP), kinds = {}, lostK = {};
    later.forEach((r) => { r.thKind.forEach((k) => { kinds[k] = (kinds[k] || 0) + 1; }); r.lostKind.forEach((k) => { lostK[k] = (lostK[k] || 0) + 1; }); });
    const thr = mean(later.map((r) => r.threat)), won = later.reduce((a, r) => a + r.parry, 0) / Math.max(1, later.reduce((a, r) => a + r.threat, 0)), fl = mean(later.map((r) => r.flags));
    console.log(`      来るぞ：1合戦に ${thr.toFixed(2)} 回（2〜4回 ${pct(later.filter((r) => r.threat >= 2 && r.threat <= 4).length / later.length)}・5回から ${pct(later.filter((r) => r.threat >= 5).length / later.length)}。${Object.keys(kinds).map((k) => `${k} ${(kinds[k] / later.length).toFixed(2)}`).join('・')}）はねかえした ${pct(won)}・取られた ${Object.keys(lostK).map((k) => `${k} ${(lostK[k] / later.length).toFixed(2)}`).join('・') || 'なし'}・のこった はた ${fl.toFixed(2)} 本（3本 ${pct(later.filter((r) => r.flags === 3).length / later.length)}・0本 ${pct(later.filter((r) => !r.flags).length / later.length)}）・群れ ${mean(later.map((r) => r.waves)).toFixed(1)}・重い問題 ${pct(later.reduce((a, r) => a + r.heavy, 0) / later.reduce((a, r) => a + r.n, 0))}`);
    const mg = [].concat(...later.map((r) => r.margin)).sort((x, y) => x - y), close = mg.filter((v) => v < 0.3).length / Math.max(1, later.length), hurt = later.filter((r) => r.lost > 0).length / later.length;
    console.log(`      ひりひり：はねかえしたときの のこり時間 中央 ${pct(mg[mg.length >> 1] || 0)}・ぎりぎり（のこり3割未満）1合戦に ${close.toFixed(2)} 回・はたを1本でも取られた合戦 ${pct(hurt)}`);
    const words = {}; later.forEach((r) => Object.keys(r.words).forEach((k) => { words[k] = (words[k] || 0) + r.words[k]; })); const wn = Object.values(words).reduce((a, b) => a + b, 0);
    console.log(`      ほめ言葉：${Object.keys(words).sort((a, b) => words[b] - words[a]).map((k) => `${k} ${pct(words[k] / wn)}`).join('・')}   必殺技 ${mean(later.map((r) => r.waza)).toFixed(2)} 回・とりでを取れた ${pct(flat.filter((r) => r.won).length / flat.length)}・★ ${[1, 2, 3].map((k) => pct(flat.filter((r) => r.star3 === k).length / flat.length)).join('/')}`);
    {                                               // 勝ち負けと張り（第8版）
      const p2 = (f, a) => pct((a || later).filter(f).length / Math.max(1, (a || later).length)), nn = later.reduce((a, r) => a + r.n, 0), W = later.filter((r) => !r.strong), K = later.filter((r) => r.strong);
      console.log(`      勝ち負け：取れなかった ${p2((r) => !r.won, W)}（はたを ぜんぶ取られた ${p2((r) => !r.won && !r.flags, W)}・点が足りない ${p2((r) => !r.won && r.flags > 0, W)}）・はたを1本でも取られた ${p2((r) => r.lost > 0, W)}・のこり1本に なった ${p2((r) => r.pinch, W)}（ぎゃくてん ${p2((r) => r.pinch && r.revs > 0, W.filter((r) => r.pinch))}）・さいごの しょうぶ ${p2((r) => r.last, W)}（勝ち ${p2((r) => r.last === 'win', W.filter((r) => r.last))}）・敵の1歩 ${mean(W.map((r) => r.steps)).toFixed(2)}・ふみとどまった ${mean(W.map((r) => r.held)).toFixed(2)}`);
      console.log(`      中身：一発 ${pct(later.reduce((a, r) => a + r.first, 0) / nn)}・ヒント ${pct(later.reduce((a, r) => a + r.hint, 0) / nn)}・直した ${pct(later.reduce((a, r) => a + r.fixed, 0) / nn)}・写した ${pct(later.reduce((a, r) => a + r.copy, 0) / nn)}・急かさない問題 ${pct(later.reduce((a, r) => a + r.calmP, 0) / nn)}・弱点 ${mean(later.map((r) => r.weakP)).toFixed(1)} 問・大乱戦 ${mean(later.filter((r) => r.meleeP).map((r) => r.meleeP)).toFixed(1)} 問（最大 ${Math.max(0, ...later.map((r) => r.meleeP))}。ばんちょう ${p2((r) => r.mid, later.filter((r) => r.meleeP))}）・本気度 ${[0, 1, 2, 3].map((h) => p2((r) => r.heat === h, W)).join('/')}`);
      if (K.length) console.log(`      強敵：負け ${p2((r) => !r.won, K)}（はた ${p2((r) => !r.won && !r.flags, K)}・体力が のこった ${p2((r) => !r.won && r.flags > 0 && r.left > 0, K)}・8割に とどかない ${p2((r) => !r.won && r.flags > 0 && !r.left, K)}）・体力 平均 ${Math.round(mean(K.map((r) => r.hp)))}・星 平均 ${Math.round(mean(K.map((r) => r.stars)))}（中央の比 ${(() => { const a = K.map((r) => r.stars / r.hp).sort((x, y) => x - y); return a[a.length >> 1].toFixed(2); })()}）・負けたときの のこり 中央 ${(() => { const a = K.filter((r) => !r.won && r.left > 0).map((r) => r.left).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; })()}・合戦ごとの負け ${Array.from({ length: BATTLES }, (_, i) => K.filter((r) => r.b === i)).filter((a) => a.length).map((a) => pct(a.filter((r) => !r.won).length / a.length)).join(' ')}・長さ ${mean(K.map((r) => r.sec)).toFixed(0)} 秒`);
    }
    if (DEFS[kid].coef) {                             // 第9版：総大将の中身・えらぶ場面・敵の態度・速さの言葉
      const JK = { frac_add_diff: 1, frac_sub_diff: 1, inverse: 1, inv_dec: 1, inv_long: 1, dec_div: 1, frac_div: 1, frac_mul: 1, frac_over_add: 1, frac_over_mul: 1, frac_mixed: 1, dec_frac: 1 };
      const pr = [].concat(...later.map((r) => r.probs)), gp = pr.filter((p) => p.phase === 'gen' && p.ms != null), q = (a, k) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(k * s.length))] / 1000 : 0; };
      const jn = later.map((r) => r.probs.filter((p) => JK[p.skill]).length), fromN = G5(kid) ? 1 : 3, pk = later.filter((r) => r.b >= Math.max(3, fromN) && !r.strong), g5b = G5(kid);
      const w9 = {}; pr.forEach((p) => { if (p.word) w9[p.word] = (w9[p.word] || 0) + 1; }); const wn9 = Object.values(w9).reduce((a, b) => a + b, 0) || 1;
      const oneShot = gp.filter((p) => p.how === 'one').map((p) => p.ms), knownRing = flat.filter((r) => r.b >= PER_DAY).reduce((a, r) => a + r.lostKind.filter((k) => k !== 'step').length, 0);
      console.log(`      第9版：総大将の1問 まん中 ${q(gp.map((p) => p.ms), 0.5).toFixed(1)} 秒・9割 ${q(gp.map((p) => p.ms), 0.9).toFixed(1)}・一発の 99% ${q(oneShot, 0.99).toFixed(1)}／通分・逆算・わり算など 1合戦に ${mean(jn).toFixed(1)} 問（うち総大将 ${mean(later.map((r) => r.probs.filter((p) => p.phase === 'gen' && JK[p.skill]).length)).toFixed(1)}）／大技 ${mean(later.map((r) => r.nBoss)).toFixed(2)} 回（最大 ${Math.max(...later.map((r) => r.nBoss))}）・青い輪から ${mean(later.map((r) => r.soft)).toFixed(2)}／どっち 大物 ${pct(pk.filter((r) => r.pick === 'a').length / Math.max(1, pk.length))}・群れ ${pct(pk.filter((r) => r.pick === 'b').length / Math.max(1, pk.length))}／やさしい2段 ${pct(pr.filter((p) => p.tier === 'sure' || p.tier === 'easy').length / pr.length)}`);
      if (mode === 'steady' && later.length >= 30) {
        if (!g5b) check(q(gp.map((p) => p.ms), 0.5) <= 4 && q(oneShot, 0.99) <= (slow ? 11 : 8), `小2の総大将：ズバズバッと（まん中 ${q(gp.map((p) => p.ms), 0.5).toFixed(1)} 秒・一発の 99% が ${q(oneShot, 0.99).toFixed(1)} 秒まで。4 秒・8 秒。ゆっくりな子は 11 秒）`);
        else check(jn.filter((n) => n >= 2).length / jn.length >= 0.8, `小5：通分・逆算・わり算などが2問以上ある合戦 ${pct(jn.filter((n) => n >= 2).length / jn.length)}（80% 以上）`);
        // 手ごたえを上げても、なぎ払う気持ちよさを なくさない（むずかしい式だけにすると、大乱戦が2〜3発・合戦の 3/4 が「止まって考える」時間になった）
        if (g5b && !slow && !args.level) { const f5 = later.filter((r) => r.meleeP && !r.strong), ms = pr.filter((p) => p.ms != null), t6 = ms.filter((p) => p.ms > 6000).reduce((a, p) => a + p.ms, 0) / ms.reduce((a, p) => a + p.ms, 0);
          if (f5.length >= 20) check(mean(f5.map((r) => r.n)) >= 18 && mean(f5.map((r) => r.meleeP)) >= 3.5 && t6 <= 0.72, `小5：考えてばかりにならない（5幕の合戦で ${mean(f5.map((r) => r.n)).toFixed(1)} 問・大乱戦 ${mean(f5.map((r) => r.meleeP)).toFixed(1)} 問・6秒をこえた問題の時間 ${pct(t6)}。18 問・3.5 問・72% まで）`); }
        check(Math.max(...later.map((r) => r.nBoss)) <= 2, `大技は1合戦に2回まで（最大 ${Math.max(...later.map((r) => r.nBoss))}）`);
        if (slow) check(knownRing <= flat.length * 0.02, `ゆっくりな子は、来るぞで はたを取られない（2日目から ${flat.length} 合戦で ${knownRing} 本。2% まで）`);
        if (pk.length >= 30) check(pk.filter((r) => r.pick).length / pk.length >= 0.7, `「どっちを 切る？」が出た合戦 ${pct(pk.filter((r) => r.pick).length / pk.length)}（4合戦目から。70% 以上）`);
        check(((w9.swift || 0) + (w9.best || 0)) / wn9 >= 0.08 && ((w9.swift || 0) + (w9.best || 0)) / wn9 <= 0.3 && (w9.kiwa || 0) / wn9 >= 0.02 && (w9.kiwa || 0) / wn9 <= 0.1, `速さの言葉は めったに出ない（神速・自己最速 ${pct(((w9.swift || 0) + (w9.best || 0)) / wn9)}・極 ${pct((w9.kiwa || 0) / wn9)}）`);
        if (kid === 'aoi' && !STRONG) { const pl = flat.filter((r) => !r.strong); check(pl.filter((r) => r.star3 >= 2).length / pl.length >= 0.7, `あおい役の ふつうの回：★2以上 ${pct(pl.filter((r) => r.star3 >= 2).length / pl.length)}（70% 以上）`); }
      }
    }
    if (DEFS[kid].coef && mode === 'steady') {
      const g5 = G5(kid);      // 小5は 急かさない計算（par.calm）が 5〜7割：輪は 1〜2 回。張りは「1歩」・のこり1本・門が 受け持つ
      if (!STRONG) check(thr >= (g5 ? 0.6 : 1.6) && thr <= 4.6, `「来るぞ」は 1合戦に ${g5 ? '0.6' : '1.6'}〜4.6 回（${thr.toFixed(2)}）`);
      check(won >= 0.75, `ほとんど はねかえせる（${pct(won)}。75% 以上）`);
      check(fl >= (STRONG ? 1.4 : 2), `はたは平均 ${STRONG ? 1.4 : 2} 本以上のこる（${fl.toFixed(2)}）`);
      // はじめての合戦の 軽い出し方（acts.js の B.mild）：自分で「むずかしい・受験」を えらんだ小5には 出さない（1問目だけ）。おまかせは 速くて正しい小5だけ 4問目から外れる
      if (G5(kid) && kid !== 'careless') {
        const dull = env0.ZB.Tune.keenDull, br = all.filter((r) => r[0].brisk).length / all.length, two = all.filter((r) => r[0].probs.slice(1, 3).every((p) => p.misses != null && !dull[p.skill])).length / all.length;
        if (LV) { if (two < 0.95) bad++; console.log(`      ${two >= 0.95 ? '○' : '×'} むずかしさを えらんだ子の はじめての合戦：2問目・3問目に「見た瞬間に書ける計算」が出ない（${pct(two)}。95% 以上）`); }
        else if (/_slow$/.test(kid) || PACE >= 1.5) check(br <= 0.25, `はじめての合戦：目安どおりの子・ゆっくりな子では、軽い出し方が ほとんど外れない（外れた ${pct(br)}。25% まで）`);
        else console.log(`      ・ はじめての合戦：速くて正しいので 軽い出し方を外した子 ${pct(br)}`);
      }
      check(Math.min(...all.map((r) => r[0].firstLost)) >= 9000, `はじめての合戦の最初の 9 秒は、はたを取られない（${(Math.min(...all.map((r) => r[0].firstLost)) / 1000).toFixed(0)} 秒）`);
      {
        const plain = flat.filter((r) => !r.strong), lose = plain.filter((r) => !r.won).length / plain.length, lim = kid === 'copy' || kid === 'mash' ? null : kid === 'fast' ? 0.02 : slow || kid === 'careless' ? 0.15 : 0.08;
        if (lim == null) check(lose >= 0.95, `写すだけの子・でたらめの子は、取れない（取れなかった ${pct(lose)}。95% 以上）`, true); else check(lose <= lim, `取れなかった合戦は ${pct(lose)}（${pct(lim)} まで）`);
        const K = flat.filter((r) => r.strong); if (K.length >= 20) { const kl = K.filter((r) => !r.won).length / K.length; check(kl >= 0.25 && kl <= 0.6, `強敵には、負けることもある（負け ${pct(kl)}。25〜60%）`); }
        check(Math.max(0, ...flat.map((r) => r.meleeP)) <= 13, `大乱戦は 12 問まで（最大 ${Math.max(0, ...flat.map((r) => r.meleeP))}。にげモクが まざると +1）`);
      }
    }
    if (MAP) {                                      // 地図の道順：国とり・レベル・解放・きょうのぶん
      const r1 = all[0];
      console.log('      ステージ  ' + r1.map((x) => lpad(x.stage, 7)).join(''));
      console.log('      日        ' + r1.map((x) => lpad(x.day, 7)).join(''));
      console.log('      レベル    ' + r1.map((x) => lpad(x.lv, 7)).join(''));
      console.log('      星の合計  ' + r1.map((x) => lpad(x.total, 7)).join(''));
      console.log('      解放      ' + r1.map((x) => lpad(x.unlock ? x.unlock.split(',').map((u) => u.split(':')[1]).join('+') : '-', 7)).join(''));
      console.log('      国とり    ' + r1.map((x) => lpad(x.took || '-', 7)).join(''));
      console.log('      きょう    ' + r1.map((x) => lpad(x.daily, 7)).join(''));
      const firstUnlock = all.map((r) => r.findIndex((x) => x.unlock) + 1);
      check(firstUnlock.every((v) => v >= 1 && v <= 2), `最初の解放は2合戦目までに開く（乱数ごとの合戦：${firstUnlock.join(' ')}）`);
      if (BATTLES >= 6 && !(STRONG && STRONG < 6)) { const b6 = all.filter((r) => r.slice(0, 6).some((x) => x.best)).length; check(b6 >= SEEDS * 0.6, `自己ベストが はじめの6合戦のうちに出る（${b6}/${SEEDS} 人。ぜんぶで1人 ${(flat.filter((r) => r.best).length / SEEDS).toFixed(1)} 回・全問正解 ${(flat.filter((r) => r.perfect).length / SEEDS).toFixed(1)} 回）`); }
      const S = env0.ZB.Stages, idAt = (i) => S.at(i % S.N, Math.floor(i / S.N) + 1).id;       // 24 合戦ごとに つぎの しゅう
      const seq = all.map((r) => r.filter((x) => !x.strong).map((x) => x.plan)), rep3 = seq.reduce((a, q) => a + q.filter((v, i) => i > 0 && v === q[i - 1]).length, 0), odd = flat.filter((x) => x.odd).length;
      check(rep3 === 0, `幕の順番：同じ型は続かない（${r1.map((x) => x.plan + (x.odd ? '*' : '')).join(' ')}。「今日はちがう」${pct(odd / flat.length)}）`);
      if (flat.every((r) => r.won)) check(all.every((r) => r.every((x, i) => x.stage === idAt(i))), `道順どおりに進む（${BATTLES} 合戦で ${r1[BATTLES - 1].stage} まで）`);
      if (flat.every((r) => r.won)) check(all.every((r) => r.every((x, i) => (i % 3 === 2) === !!x.took)), '3合戦ごと（城に勝ったとき）に国を取る');
      check(all.every((r) => r.every((x, i) => i === 0 || x.lv >= r[i - 1].lv)), `レベルは下がらない（${BATTLES} 合戦で レベル ${Math.min(...all.map((r) => r[r.length - 1].lv))}〜${Math.max(...all.map((r) => r[r.length - 1].lv))}・解放 ${Math.min(...all.map((r) => r.filter((x) => x.unlock).reduce((a, x) => a + x.unlock.split(',').length, 0)))}〜${Math.max(...all.map((r) => r.filter((x) => x.unlock).reduce((a, x) => a + x.unlock.split(',').length, 0)))} こ）`);
      if (!DAYS) check(all.every((r) => r.every((x, i) => x.daily === (i % PER_DAY) + 1)), `きょうの合戦の数が日ごとに数え直される（1日 ${PER_DAY} 合戦）`);
      if (!DAYS && BATTLES >= 9 && !STRONG) {
        // 何も起きない日：国・解放・自己ベスト・おうかん・なかま・全問正解の どれも無い日（1日 2 合戦で遊ぶ子の、城の無い日が あぶない。--per-day 2 で見る）
        const news = (x) => !!(x.took || x.unlock || x.best || x.crown || x.perfect || (x.nige && x.nige.nakama));
        let quiet = 0, days = 0; all.forEach((r) => { for (let i = 0; i + PER_DAY <= r.length; i += PER_DAY) { days++; if (!r.slice(i, i + PER_DAY).some(news)) quiet++; } });
        check(quiet / days <= 0.03, `ごほうびが1つも無い日は ${pct(quiet / days)}（1日 ${PER_DAY} 合戦。3% まで）`);
      }
      if (mode === 'steady') {
        const late = flat.filter((x) => x.b >= 6 && !x.strong), rate = (a, f) => (a.length ? a.filter(f).length / a.length : 0);
        // 結果の見出し（いちばん大きいこと1つ）と、つぎの解放の約束・おうかんの日照り・「じっくり」の一撃
        const heads = {}; late.forEach((x) => { heads[x.head] = (heads[x.head] || 0) + 1; });
        const subs = {}; late.forEach((x) => { subs[x.sub || '-'] = (subs[x.sub || '-'] || 0) + 1; });
        const list = (o) => Object.keys(o).sort((a, b) => o[b] - o[a]).map((k) => `${k} ${pct(o[k] / late.length)}`).join('・');
        console.log(`      ・ 結果の見出し（7合戦目から）：${list(heads)}`);
        console.log(`      ・ 結果の1行：${list(subs)}　／成長ノートに残す「まえ → いま」のある合戦 ${pct(rate(late, (x) => x.grew))}`);
        if (late.length >= 60) check(rate(late, (x) => /^near_/.test(x.head)) <= 0.4, `見出しが「あと少し」の合戦は ${pct(rate(late, (x) => /^near_/.test(x.head)))}（40% まで）`);
        let broke = 0, grew = 0; all.forEach((r) => r.forEach((x, i) => { if (!i || !r[i - 1].wait || !x.won) return; /* 取れなかった合戦は 数に入れない */ if (!x.unlock) { if (r[i - 1].wait <= 1) broke++; if (x.wait >= r[i - 1].wait) grew++; } }));
        check(broke === 0 && grew === 0, `つぎの解放の「あと◯かっせん」：言ったとおりに開かなかった ${broke} 回・数が へらなかった ${grew} 回`);
        const dry = all.map((r) => { let m = 0, g = 0; r.forEach((x) => { if (!x.line) return; g = x.crown ? 0 : g + 1; m = Math.max(m, g); }); return m; });
        if (BATTLES >= 48) check(dry.filter((v) => v >= 12).length <= SEEDS * 0.1, `おうかんを続けて取れない いちばん長い所：子ごとに ${dry.join(' ')}（12 以上の子は1割まで）`);
        const jk = flat.filter((x) => !x.strong && x.last !== 'lose').map((x) => { const g = x.probs.filter((p) => p.phase === 'gen' && p.n != null); return g.length >= 3 ? { j: g[g.length - 1], top: Math.max(...g.slice(0, -1).map((p) => p.n)) } : null; }).filter((q) => q && !q.j.misses && !q.j.revealed && q.j.rank);
        if (jk.length >= 20) check(jk.every((q) => q.j.n >= q.top), `とどめの一撃は、総大将の幕の どの一撃よりも大きい（${jk.length} 回）`);
        let gaps = []; all.forEach((r) => { let g = 0; r.forEach((x) => { if (x.b < 6) return; g++; if (x.crown) { gaps.push(g); g = 0; } }); });
        if (late.length >= 60 && !STRONG) check(rate(late, (x) => x.crown) >= 0.18 && rate(late, (x) => x.crown) <= 0.38, `おうかん：7合戦目から先の ${pct(rate(late, (x) => x.crown))} の合戦で取れる（18〜38%。あいだは平均 ${mean(gaps).toFixed(1)} 合戦）`);
        const full = flat.filter((x) => x.b >= 3 && x.meleeN && !x.strong);
        if (full.length >= 30) {
          const same = full.filter((x) => { const m = {}; return x.probs.some((p) => (m[p.key] = (m[p.key] || 0) + 1) >= 3); }).length / full.length;
          if (!G5(kid)) check(rate(full, (x) => !x.threat) <= 0.05, `「来るぞ」が1度も無い合戦は ${pct(rate(full, (x) => !x.threat))}（5% まで）`);
          if (!G5(kid)) check(mean(full.map((x) => x.melee3)) >= 2.2, `大乱戦の はじめの3問は、群れが迫る（すぐ答えの出る）問題（か 弱点）が ${mean(full.map((x) => x.melee3)).toFixed(2)} 問`);
          check(same <= 0.15, `同じ式が3回以上出る合戦は ${pct(same)}（15% まで）`);
          const bandOn = full.reduce((a, x) => a + x.bandOn, 0) / Math.max(1, full.reduce((a, x) => a + x.hits, 0));
          check(mean(full.map((x) => x.band)) <= 13 && bandOn <= 0.35, `帯は 1合戦に ${mean(full.map((x) => x.band)).toFixed(1)} 回（13 まで）・先陣と大乱戦の正解から 0.4 秒以内に帯が出るのは ${pct(bandOn)}（35% まで）`);
          // 武将の名前になる計算（一騎打ちの、にげ武将でない1問目）。2問つづけて つまずいた直後の「ひと息」だけは、やさしい計算のまま
          const dull = env0.ZB.Tune.duelDull, base = env0.ZB.Tune.duelBase, isDull = (p) => !!dull[p.skill] || (env0.KG.Learn.skill(p.skill) || {}).group === base;
          const duels = full.map((x) => x.probs.filter((p) => p.phase === 'duel' && p.kind !== 'nige')[0]).filter(Boolean);
          check(rate(duels, isDull) <= 0.06, `武将が やさしすぎる計算（10までの計算・1〜2のだん／小5は基礎）で始まる合戦は ${pct(rate(duels, isDull))}（6% まで）`);
          console.log(`      ・ じっくりが すぐ答えの出る問題だった合戦 ${pct(rate(full.filter((x) => x.jik), (x) => x.jik.quick))}`);
        }
        const od = flat.filter((x) => x.odai);
        if (od.length >= 30) {
          const by = {}; od.forEach((x) => { const k = x.odai.split(':')[0]; (by[k] = by[k] || []).push(!/miss$/.test(x.odai)); });
          const ok = rate(od, (x) => !/:miss$/.test(x.odai));
          check(ok >= 0.25 && ok <= 0.65, `おだいの たっせい ${pct(ok)}（${Object.keys(by).map((k) => `${k} ${pct(by[k].filter(Boolean).length / by[k].length)}`).join('・')}）`);
        }
      }
      const short = flat.filter((x) => /^kusa[12]$/.test(x.stage)).map((x) => x.sec), std = flat.filter((x) => !/^kusa[12]$/.test(x.stage));
      const fort = std.filter((x) => !/^[a-z]+3/.test(x.stage)).map((x) => x.sec), shiro = std.filter((x) => /^[a-z]+3/.test(x.stage)).map((x) => x.sec);
      const rng3 = (a) => (a.length ? `平均 ${mean(a).toFixed(0)}（${Math.min(...a)}〜${Math.max(...a)}）` : '-');
      console.log(`      ・ 長さ（秒）：短い合戦 ${rng3(short)}／とりで ${rng3(fort)}／城 ${rng3(shiro)}`);
      const byKuse = {};
      std.filter((x) => /^[a-z]+3/.test(x.stage)).forEach((x) => { (byKuse[x.stage] = byKuse[x.stage] || []).push(x.sec); });
      if (Object.keys(byKuse).length) console.log('      ・ 城ごとの長さ：' + Object.keys(byKuse).map((k) => `${k} ${rng3(byKuse[k])}`).join('　'));
      if (slow && !STRONG) check(Math.max(...flat.map((x) => x.sec)) <= (kid === 'yuki_slow' ? 200 : 170), `どの合戦も ${kid === 'yuki_slow' ? 200 : 170} 秒以内（最長 ${Math.max(...flat.map((x) => x.sec))}）`);
      else if (std.length && !STRONG && kid !== 'fast') check(mean(std.map((x) => x.sec)) >= 105 && mean(std.map((x) => x.sec)) <= (G5(kid) ? 140 : 135), `5幕の合戦の長さ：平均が 105〜${G5(kid) ? 140 : 135} 秒（${rng3(std.map((x) => x.sec))}）`);
      continue;
    }
    const rest = stars.slice(1), m = mean(rest), dev = Math.max(...rest.map((v) => Math.abs(v - m) / m));
    if (mode === 'steady') {
      check(dev <= 0.15, `横ばい：2〜${BATTLES} 合戦目の星が平均 ${Math.round(m)} の ±15% 以内（最大のずれ ${pct(dev)}。傾き 1合戦あたり ${(slope(rest) / m * 100).toFixed(1)}%）`);
      const ra = mean(rush.slice(0, 3)), rz = mean(rush.slice(-3));
      check(rz >= ra * 0.85, `流星タイムの問数が下がっていかない（1〜3 合戦目 ${ra.toFixed(1)} 問 → ${BATTLES - 2}〜${BATTLES} 合戦目 ${rz.toFixed(1)} 問）`);
      check(stars[0] <= m * 1.15, `1合戦目だけ高くない：1合戦目 ${Math.round(stars[0])}（2合戦目からの平均の ${pct(stars[0] / m)}。115% 以下）`);
    } else {
      const a = mean(stars.slice(0, 3)), z = mean(stars.slice(-3));
      check(slope(stars) > 0 && z > a * 1.05, `右上がり：1〜3 合戦目の平均 ${Math.round(a)} → ${BATTLES - 2}〜${BATTLES} 合戦目の平均 ${Math.round(z)}（${pct(z / a - 1)} 増。傾き 1合戦あたり ${(slope(stars) / mean(stars) * 100).toFixed(1)}%）`);
    }
  }
}
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(dump));
console.log(bad ? `\nゲームA 早回し：× が ${bad} 件` : '\nゲームA 早回し：すべて ○');
process.exit(bad ? 1 : 0);
