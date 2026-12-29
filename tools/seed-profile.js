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
 *               --growth up|steady（既定 up）  up＝遊ぶうちに少しずつ速くなる子／steady＝速さが変わらない子（正確さだけ上がる）。
 *                             成長ノートの「はやさ」が、前者は右上がり・後者は横ばいに見えるかを確かめる用
 *               --up 0.008（up の子が1日ごとに速くなる割合の目安。0〜0.05）
 *               --drills 1 / --no-drills（うでだめし＝タイムアタックの記録を付ける／付けない。付けないと、成長ノートに
 *                             「うでだめし」のタブが出ない。既定は、ゲームのコードに KG.Learn.reportDrill の呼び出しが
 *                             あれば付ける・無ければ付けない ＝ 実際に遊んだときの保存と同じ）
 *               --drill-rate 0.2（うでだめしを付けるとき、ほしのぼりのあとに1種目やる割合。前は 0.85 で決め打ち＝2日目のカードの 75〜90% がメダルになった）
 *               --pace normal|slow（既定 normal）  normal＝ボットの aoi / yuki くらい（目安より速い子）、slow＝aoi_slow / yuki_slow くらい（目安より遅い子）。
 *                             考える時間・打つ時間・まちがい・1回の問題数・星・高度・流星の数を、ボットの実走の中央値に合わせてある（下の PACE）。
 *                             ノートの進み・新記録の出かたは、かならず両方で見る
 *               --last-plays 1（最後の日のプレイの回数。省くと 2〜3 回。「1回遊んでホームにもどったところ」を作る用）
 *               --took 24（最後の日の朝までに取り終えた合戦の数。24＝8国ぜんぶ＝2しゅうめの はじまり、23＝1しゅうめの さいごの城の前、36＝2しゅうめの まん中）
 *               --lap 2（--took 24 と同じ。3 なら 48）。どちらも、ズバッとの地図だけを進める（解いた問題はふやさない。星は その子の ふつうの回の大きさ）
 *               --bad-last 1（最後の日を「良くない日」にする：1回だけ・9問・半分ほどまちがい・いつもの2倍おそい。
 *                             無理にほめていないか・数字をごまかしていないかを見る用）
 *   同じ --seed・--end なら、何度作っても同じ記録になる（エンジンの中の乱数の種も --seed から決める。
 *   ちがうのは、バックアップの形に入る書き出しの時刻 exportedAt だけ）。
 *
 *   Playwright から：
 *     const seed = require('./tools/seed-profile.js').build({ days: 21, end: Date.now(), growth: 'steady' });
 *     await context.addInitScript((kv) => { for (const k in kv) localStorage.setItem(k, kv[k]); }, seed.storage);
 *   build のオプション：kid / days / seed / end / rest / badLast / growth / up / drills（true で付ける・false で付けない）/ drillRate / pace / lastPlays / took / lap /
 *     onDay(profile, t, d)（1日ぶん作り終えるたびに呼ぶ。途中の日の画面を見たいとき用）
 *
 * ここで決めたこと:
 * - 子どものモデルは tools/sim-learn.js と同じ（やさしいスキルほど正確で速い。あおい型は 7・8 のだんが弱い。
 *   ゆき型は通分・逆算・3.14 が弱い）。up の子は解くたびに少しずつ速く正確になる。steady の子は速さを固定する。
 * - 助けの順番は仕上げの形（docs/spec-final.md 2章）：まちがえたら考え方の1行（help 1）→ 2回目で 1けた光る（2）か、覚える型は答え（3）。小2は手が止まると考え方が出る。
 *   頼み方も役つき（first / duel / rush / calm / finish。連鎖は wide）。★（正確さ）と ⚡（速さ）は、エンジンが 1問ずつの記録から決めたもの。
 *   ヒントを自分で押したか（asked）も渡す（第9版 2.4）。先取りは「切」のまま（第9版 2.3）。
 * - 1回＝ゲーム1プレイ（ゲームAとゲームBを交互に）。プレイごとに KG.Learn.begin / end（第8版）と sessions への記録を行う。弱点枠（role weak）も頼むので、
 *   弱点・本気度（learn.ht）・1日の記録（learn.days の 一発／直した／考え方を見た／写した）が、本物のゲームで遊んだ保存と同じ形で入る。
 *   形は、いまのゲーム本体の保存に合わせてある（zuba/game.js・result.js、nobori/meta.js・frame.js）：
 *     ゲームA … sessions { t, game:'zuba', n, ok, avgMs（中央値）, score（＝かえした星）, rush, ikioi（0〜4）, sec, stage }
 *               games.zuba は本物の zuba/meta.js（load → next → apply）に作らせる（v:3。国とり地図の進み・きょうのぶん・
 *               さいごに遊んだ合戦・解放と きがえ も本物の決まりで入る。ステージは地図の道順どおり kusa1 → kusa2 → kusa3 → take1 …）。
 *               meta.js が読めないときだけ、ひとつ前の形（v:2。ゲームが読んで v:3 に直す）を手で組む
 *     ゲームB … sessions { t, game:'nobori', n, ok, avgMs（中央値）, score（＝高度 m）, sec }
 *               タイムアタックの回は { t, game:'nobori', mode:'drill', drill, n, ok, avgMs, sec }（score なし。nobori/drill.js と同じ）
 *               games.nobori は本物の nobori/meta.js（open → opponent → finish）に作らせる（v:2。ゴースト・メダル・基準高度・
 *               そらランクも本物の決まりで入る）。meta.js が読めないときだけ、同じ形を手で組む
 *   星の数・高度そのものは、ゲームの式を簡単にした仮の値（基本 × 問題の重さ par().w（絶対基準）× 速さ × いきおい／ギア。
 *   SCORE の数字は zuba/tune.js・nobori/tune.js から写したもの）に、子ごとの係数（PACE）をかけて、ボットの実走の中央値に合わせる。
 *   ゲームの調整が大きく変わったら、ボットの記録と くらべて PACE を直す。
 *   同じ式の伸び（sessions[].grew ＝ { q, a, b }）・ズバッとで たおした人数（nigeWon）も、ゲームと同じ形で入れる（grew は、ほかの日に つまずいた式が はっきり速く解けた合戦だけ＝zuba/acts.js の compareMs と同じ決まり。
 *   割合は tools/sim-zuba.js の「成長ノートに残す まえ → いま」と くらべる：あおい 31%・遅い あおい 27%・ゆき 17%・遅い ゆき 11%。
 *   ほしのぼりは「計算の名前」の grew。本物の nobori/news.js に決めさせる）。
 * - うでだめし（付けるとき）：ゲームBのあとに 1 種目（毎回同じ中身なので、タイムがだんだん縮む）。ゲームBのタイムアタックが
 *   KG.Learn.reportDrill を呼ぶ（spec-nobori 8章）のと同じ記録に、sessions の1行を足す。
 * - 1日の終わりに KG.Growth.snapshot（のびポイントの積み上がり・「7日前 → いま」・星の最高・みてみてカードの控え）を取る。ゆびならしは済んだことにする。
 */
'use strict';
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
const L = require(path.join(root, 'shared', 'learn.js'));
const Store = require(path.join(root, 'shared', 'store.js'));
const Growth = require(path.join(root, 'shared', 'growth.js'));

const DAY = 86400000;

// 仮の戦果の大きさ（zuba/tune.js・nobori/tune.js から写した値。ゲームの調整が変わったら、ここも合わせる）
const SCORE = {
  // ゲームA：倒す数 = killBase × par.w × 速さ × いきおい（zuba/score.js の kill）。流星タイムは 1 発 30〜45
  zubaAt: [3, 6, 10, 15], zubaBase: 25, zubaMin: 12, zubaFirst: 26, zubaRevealed: 3, zubaLoose: 1.3,
  zubaSpeed: { S: 2.0, A: 1.5, B: 1.0 }, zubaIkioi: [1.0, 1.2, 1.5, 1.8, 2.0], zubaRush: 38, zubaIntro: 2, star3Acc: 0.85, star3S: 0.25,
  // ゲームB：1問の高さ = BASE_M × par.w × ギア倍率 × 速さ。ギアは粒でたまるが、ここでは連続正解の数で代える。
  // ばね雲・ふみきり星・ラストスパートのぶんは、まとめて noboriBonus 倍
  noboriAt: [2, 4, 7, 11], noboriBase: 3.4, noboriSpeed: { S: 1.5, A: 1.0, B: 0.7 }, noboriGear: [1, 1.5, 2, 3, 4], noboriBonus: 2.2, noboriLift: [40, 85, 135, 165, 185, 200],
  noboriSec: [86, 100], noboriSeries: 70,
};

// 子ごと・速さごとの合わせ方。ボット（aoi / yuki / aoi_slow / yuki_slow）が まっさらから遊んだ記録の中央値に合わせる（プレイテスト3周目に測り直した）。
//   think・key・err＝考える時間・打つ時間・まちがいにかける数、per＝ズバッとの1回の問題数にかける数、
//   zuba・nobori＝仮の戦果にかける数（仮の戦果はゲームの式を簡単にしたものなので、さいごに大きさだけ合わせる）、rush＝流星タイムの数の範囲
// 合わせた先（9回目から先の中央値。問題数・星か高度・S の割合。高度は、3周目で直した ほしのぼりを tools/sim-nobori.js の「同じ速さの子」12通り×20回で測り直した）：
//   あおい   ズバッと 30問・2,290・7割（流星4〜7）／ほしのぼり 30問・605m      遅い あおい ズバッと 22問・1,430・4割（流星3〜5）／ほしのぼり 20問・311m
//   ゆき     ズバッと 30問・3,267・7割（流星7〜10）／ほしのぼり 34問・895m     遅い ゆき  ズバッと 21問・1,748・4割（流星3〜5）／ほしのぼり 21問・372m
const PACE = {
  normal: { aoi: { think: 0.74, key: 0.9, err: 1, per: 1, zuba: 0.79, nobori: 0.65, rush: [4, 8] }, yuki: { think: 0.72, key: 0.95, err: 0.7, per: 1, zuba: 0.67, nobori: 0.68, rush: [7, 10] } },
  slow: { aoi: { think: 1.3, key: 1.2, err: 1.2, per: 0.73, zuba: 0.88, nobori: 0.65, rush: [3, 5] }, yuki: { think: 1.25, key: 1.2, err: 0.8, per: 0.72, zuba: 0.71, nobori: 0.6, rush: [3, 5] } },
};

// ゲームBの保存は、本物の決まり（nobori/meta.js。DOM なしで読める）に作らせる。読めないときは手で組む
let NBMeta = null;
try {
  require(path.join(root, 'nobori', 'tune.js'));
  NBMeta = require(path.join(root, 'nobori', 'meta.js'));
  if (!NBMeta || typeof NBMeta.open !== 'function' || typeof NBMeta.finish !== 'function') NBMeta = null;
} catch (e) { NBMeta = null; }

// ゲームAの保存も、本物の決まり（zuba/tune.js・stages.js・score.js・meta.js。window.ZB に入る・DOM なし）に作らせる。読めないときは手で組む
let ZB = null;
try {
  const vm = require('vm');
  const win = { KG: { Store, Learn: L }, ZB: {}, console, Date, Math, JSON };
  win.window = win; win.globalThis = win;
  const ctx = vm.createContext(win);
  ['tune.js', 'stages.js', 'score.js', 'meta.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, 'zuba', f), 'utf8'), ctx, { filename: 'zuba/' + f }));
  ZB = win.ZB;
  if (!ZB.Meta || typeof ZB.Meta.load !== 'function' || typeof ZB.Meta.apply !== 'function' || typeof ZB.Meta.next !== 'function' || !ZB.Stages) ZB = null;
} catch (e) { ZB = null; }
if (ZB && ZB.Tune) {
  // 仮の戦果の数字は、いまの tune.js の値に合わせる（無い値は上の写しのまま）
  const T = ZB.Tune;
  const pick = (k, v) => (v != null ? v : SCORE[k]);
  SCORE.zubaMin = pick('zubaMin', typeof T.killMin === 'number' ? T.killMin : null);
  SCORE.zubaFirst = pick('zubaFirst', typeof T.killFirst === 'number' ? T.killFirst : null);
  SCORE.zubaRevealed = pick('zubaRevealed', typeof T.killRevealed === 'number' ? T.killRevealed : null);
  SCORE.zubaRush = pick('zubaRush', Array.isArray(T.killRush) && T.killRush.length === 2 ? Math.round((T.killRush[0] + T.killRush[1]) / 2) : null);
  SCORE.zubaBase = pick('zubaBase', typeof T.killBase === 'number' ? T.killBase : null);
  SCORE.zubaSpeed = pick('zubaSpeed', T.speedMul && T.speedMul.S ? T.speedMul : null);
  SCORE.zubaLoose = pick('zubaLoose', typeof T.looseMul === 'number' ? T.looseMul : null);
  SCORE.zubaAt = pick('zubaAt', Array.isArray(T.ikioiAt) ? T.ikioiAt : null);
  SCORE.zubaIkioi = pick('zubaIkioi', Array.isArray(T.ikioiMul) && T.ikioiMul.length >= 5 ? T.ikioiMul : null);
  SCORE.star3Acc = pick('star3Acc', typeof T.star3Acc === 'number' ? T.star3Acc : null);
  SCORE.star3S = pick('star3S', typeof T.star3S === 'number' ? T.star3S : null);
}

// ズバッとの「まえ → いま」を残す決まり（zuba/acts.js の compareMs。数字は zuba/tune.js の値）
const TZ = (ZB && ZB.Tune) || {};
const GREW = { min: TZ.shrinkMin || 500, k: TZ.shrinkK || 0.8, usual: TZ.growK || 0.7, light: TZ.light || {}, base: TZ.baseSkills || {},
  one: (q) => /^mul_(mix|\d)/.test(q.skill) && /(^1 ?×)|(× ?1$)/.test(String(q.text)) };

// ゲームがタイムアタックの記録（KG.Learn.reportDrill）を付けるようになっているか（既定で うでだめし を付けるかどうか）
function gamesReportDrill() {
  try {
    return ['nobori', 'zuba'].some((g) => fs.readdirSync(path.join(root, g)).some((f) => /\.js$/.test(f) && /reportDrill\s*\(/.test(fs.readFileSync(path.join(root, g, f), 'utf8'))));
  } catch (e) { return false; }
}

function median(a) {
  if (!a.length) return null;
  const v = a.slice().sort((x, y) => x - y), m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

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
function makeKid(name, rng, growth, upRate, fit) {
  const steady = growth === 'steady';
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
      // 第9版の新しい計算（sim-learn.js と同じ値）
      if (s.id === 'frac_over_add' || s.id === 'frac_mixed') base[s.id] = { p: 0.7, f: 1.5, floor: 0.75, rate: 0.992 };
      if (s.id === 'inv_long') base[s.id] = { p: 0.72, f: 1.5, floor: 0.75, rate: 0.992 };
      if (/^(dec_frac|inv_dec|pct_off|frac_over_mul)$/.test(s.id)) base[s.id] = { p: 0.8, f: 1.35, floor: 0.75, rate: 0.993 };
      if (s.id === 'mul_2d2d') base[s.id] = { p: 0.6, f: 1.5, floor: 0.8, rate: 0.995 };
    }
  });
  const ns = {}, nk = {};
  const keyMs = (grade === 2 ? 430 : 270) * fit.key;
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
      // 速さ：「up」は解くたびに少しずつ速くなり、そのうえ日を追って全体が速くなる（1日 upRate。下限は はじめの 0.6 倍）。
      //       「steady」は、はじめと終わりの中ほどの速さのまま変わらない（正確さだけは上がる）
      let fac = steady ? b.floor + (b.f - b.floor) * 0.55
        : (b.floor + (b.f - b.floor) * Math.pow(b.rate, s) * Math.pow(0.9, k)) * Math.max(0.6, Math.pow(1 - upRate, this.day || 0));
      pOk = 1 - Math.min(0.6, (1 - pOk) * fit.err); fac *= fit.think;
      if (this.tired) { pOk *= 0.55; fac *= 2; }                    // 良くない日（--bad-last）
      const sk = L.skill(p.skill);
      const easyStep = !!(p.chain && (p.chain.bridge || p.chain.light));
      let think = Math.max(350, (easyStep ? (grade >= 5 ? 1300 : 1900) : sk.targetMs) * fac * lognormal(rng, 0.3));
      const n = p.answer.keys.length;
      let type = 0;
      for (let i = 1; i < n; i++) type += keyMs * lognormal(rng, 0.25);
      const res = { ms: 0, firstKeyMs: 0, misses: 0, help: 0, revealed: false, assisted: false, quickFix: false, asked: false, noTime: !!first, now };      // help ＝ 見せた段（0〜3）。revealed（答えを見た）・assisted（1けた光った）は、星・高度の計算用
      let extra = 0;
      if (rng() > (easyStep ? Math.max(pOk, 0.97) : pOk)) {
        res.misses = 1;
        if (rng() < 0.12) { res.quickFix = true; extra = 500; }
        else {
          res.help = p.step ? 1 : 0;                                   // 1回目のまちがいのあと：考え方の1行
          if (rng() < 0.7) extra = 1500 + rng() * 2000;
          else { res.misses = 2; res.help = p.recall ? 3 : 2; extra = 5000 + rng() * 3000; }
        }
      } else if (grade === 2 && think > Math.min(10000, Math.max(6000, 2 * par.usual))) res.help = 1;      // 小2：手が止まって、考え方が自動で出た
      else if (grade === 5 && think > 12000 && rng() < 0.25) { res.help = 1; res.asked = true; }           // 小5：自分でヒントを押した（asked。第9版 2.4）
      res.revealed = res.help === 3; res.assisted = res.help === 2;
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
      if (i === 0) return { role: 'first' };
      if (i <= 6) return { tier: 'easy' };
      if (i === 7) return { role: 'weak' };                                   // 弱点枠（第8版）：1回に2問、名指しで。のこりは エンジンが自分で足す
      if (i <= 7 + duel) return { role: 'duel' };
      if (i <= 13 + duel) return { role: 'rush', maxKeys: st.grade >= 5 ? 5 : 3 };
      if (i === per - 6) return { role: 'weak' };
      if (i < per - 5) {
        if (ctx.reviewsLeft > 0 && L.peekDue(st, now) > 0 && rng() < 0.3) { ctx.reviewsLeft--; return { tier: 'review', fallback: 'core' }; }
        return { tier: rng() < 0.7 ? 'easy' : 'core' };
      }
      if (i < per - 2) return { tier: st.grade >= 5 ? 'core' : 'easy' };
      if (i === per - 3 || i === per - 2) return { role: 'boss', last: i === per - 2 };                        // 強敵のひと言の問題（第9版 2.2）
      return { role: 'finish' };
    };
  }
  let left = 0, kind = 'launch', from = null;
  return function (i, now) {
    if (i === 0) { kind = 'launch'; left = 4; from = null; return { role: 'first' }; }
    if (i === 11 || i === 23 || i === 35) return { role: 'weak', chain: true, getFrom: () => from, setFrom: (v) => { from = v; }, cut: () => { left = 0; } };      // 分かれ道の「むずかしい みち」＝ 弱点枠
    if (left <= 0) {
      if (kind !== 'step') { kind = 'step'; left = rng() < 0.4 ? 2 : 1; }
      else if (rng() < 0.6) { kind = 'chain'; left = 4 + Math.floor(rng() * 3); from = null; }
      else { kind = 'dash'; left = 5; }
    }
    left--;
    if (kind === 'step') return L.peekDue(st, now) > 0 ? { tier: 'review', fallback: 'core' } : { role: 'calm' };
    if (kind === 'dash') return { role: 'rush', maxKeys: st.grade >= 5 ? 5 : 3 };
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
  const fit = PACE[opts.pace][id], kid = makeKid(id, rng, opts.growth, opts.up, fit), prev = {};      // prev ＝ ズバッとで つまずいた式の、前にかかった時間（zuba/acts.js の save.slowMs と同じ決まり）
  const p = Store.load(id);
  p.learn = L.create(p.grade, { rng });            // エンジンの中の乱数の種も --seed で決める（同じ --seed なら同じ記録になる）
  const st = p.learn;
  const end = opts.end, days = opts.days;
  let plays = 0, drillI = 0;
  const best = { zuba: 0, nobori: 0 }, count = { zuba: 0, nobori: 0 }, total = { zuba: 0, nobori: 0 };
  const zuba = { bestRush: 0, maxIkioi: 0, best: {}, star3: {} };
  p.createdAt = end - (days - 1) * DAY - 5 * 3600000;

  function solveOne(prob, now, first) {
    const par = L.par(st, prob), usual = L.factStat(st, prob.key).ms || 0;      // usual ＝ この式を ふだん考える時間（解く前の記録）
    const res = kid.solve(prob, par, now, first);
    const rep = L.report(st, prob, res);
    return { res, rep, par, usual };
  }

  function play(game, t0, short) {
    // ゲームAのステージ：地図の道順どおり（結果の画面の大きいボタンを押し続けた子）。④大乱戦の無いステージ（はじめの2合戦）は短い
    let zsave = null, stage = count.zuba < SCORE.zubaIntro ? 'kusa1' : 'kusa2', shortStage = stage === 'kusa1';
    if (game === 'zuba' && ZB) {
      try {
        zsave = ZB.Meta.load(p);
        const nx = ZB.Meta.next(zsave), def = ZB.Stages.get((nx && nx.id) || nx) || ZB.Stages.list[0];
        stage = def.id; shortStage = !def.melee;
      } catch (e) { zsave = null; }
    }
    const per = short ? 9 : game !== 'zuba' ? 99 : Math.round((shortStage ? 22 + Math.floor(rng() * 6) : 28 + Math.floor(rng() * 7)) * fit.per);
    const limit = (SCORE.noboriSec[0] + rng() * (SCORE.noboriSec[1] - SCORE.noboriSec[0])) * 1000;   // ゲームBは時間で終わる
    const at = game === 'zuba' ? SCORE.zubaAt : SCORE.noboriAt, loose = count.zuba === 0;
    let now = t0, n = 0, ok = 0, score = 0, streak = 0, lv = 0, topLv = 0, sCount = 0, run = 0, maxRun = 0, kami = 0, maxKami = 0;
    const times = [], marks = [], quick = [];
    let grew = null, back = 0;                      // 同じ式の伸び（まえ → いま）で いちばん重いもの・とり返した復習の数
    const news = { skills: {}, fast: {}, ups: [], asks: {}, cleared: 0, clearedText: '', polished: 0, miss: 0, grew: null };      // ほしのぼりの1回の数字（nobori/news.js に わたす）
    const ms0 = {};                                 // はじめる前の、計算ごとの考える時間
    if (game === 'zuba') L.summary(st, now).skills.forEach((k) => { ms0[k.id] = k.ms || 0; });
    L.begin(st, { game, mode: 'play', now });      // 1回のはじめ（第8版。startSession も中で呼ぶ）
    const plan = planner(game, st, rng, per), ctx = { reviewsLeft: 3 };
    for (let i = 0; i < per && (game === 'zuba' || short || now - t0 < limit); i++) {
      const ask = plan(i, now, ctx);
      let prob = null;
      if (ask.chain) {
        prob = L.nextChain(st, { from: ask.getFrom(), wide: true, tier: ask.tier, role: ask.role, rng, now, maxKeys: ask.maxKeys });
        if (!prob) { ask.cut(); prob = L.next(st, ask.role ? { role: ask.role, rng, now } : { tier: 'easy', rng, now }); ask.setFrom(ask.role ? prob.answer.text : null); } else ask.setFrom(prob.answer.text);
      } else {
        prob = L.next(st, { tier: ask.tier, role: ask.role, last: ask.last, rng, now, maxKeys: ask.maxKeys });
        if (!prob) prob = L.next(st, { tier: ask.fallback || 'core', rng, now });
      }
      const r = solveOne(prob, now, i === 0);
      const clean = r.res.misses === 0 && !r.res.revealed && !r.res.assisted;
      n++;
      if (clean) { ok++; times.push(r.res.ms); if (prob.quick && prob.answer.keys.length <= 2) quick.push(r.res.ms); }
      if (clean && prob.review) back++;
      if (clean) { if (game !== 'zuba' && !prob.light) news.skills[prob.skill] = (news.skills[prob.skill] || 0) + 1; news.fast[prob.skill] = Math.min(news.fast[prob.skill] || 1e9, r.res.ms); } else news.miss++;
      (r.rep.skillUp || []).forEach((u) => news.ups.push(u));
      if (r.rep.review && r.rep.review.cleared) { news.cleared++; news.clearedText = prob.text; }
      // 「まえ → いま」（結果の画面と成長ノートに残るもの）：ズバッとで、ほかの日に つまずいた式（復習に入った遅さ）が、ふだんより はっきり速く解けたときだけ。
      // まちがえた式は秒でくらべない。前は「同じ式の前の回より 0.5秒・2割 速い」で付けていて、合戦の 42〜89% に付いた（本物は 11〜31%）
      if (game === 'zuba' && !GREW.light[prob.skill] && !GREW.one(prob)) {
        const was = prev[prob.key], ms = r.res.ms, base = ms0[prob.skill], usual = base > 0 && r.usual > 0 ? Math.min(base, r.usual) : base || r.usual, worth = (r.par.w || 1) - (GREW.base[prob.skill] ? 100 : 0);
        if (clean && was && !was.miss && was.d !== kid.day && was.ms - ms >= GREW.min && ms <= was.ms * GREW.k && (!(usual > 0) || ms - r.par.typeMs <= usual * GREW.usual) && (!grew || worth > grew.w)) {
          const t = prob.text.replace(/\s+/g, ''), sk = L.skill(prob.skill) || {};
          grew = { q: t.length <= 12 ? t : sk.short || sk.name || t.slice(0, 12), a: was.ms, b: ms, w: worth };
        }
        if (!clean || was || r.rep.addedToReview) {
          delete prev[prob.key];
          if (!(r.rep.review && r.rep.review.cleared)) prev[prob.key] = { ms: clean ? ms : Math.max(was ? was.ms : 0, ms), d: kid.day, miss: r.res.misses > 0 || r.res.revealed };
        }
      }
      run = clean ? run + 1 : 0; maxRun = Math.max(maxRun, run);
      // 連続正解 → いきおい／ギアの段。ミスは1段さがる（0 にもどさない）
      if (clean) { streak++; lv = at.filter((a) => streak >= a).length; } else { lv = Math.max(0, lv - 1); streak = lv > 0 ? at[lv - 1] : 0; }
      topLv = Math.max(topLv, lv);
      // 仮の戦果（ゲーム本体と同じ考え方：基本 × 問題の重さ par().w（絶対基準）× 速さ × いきおい／ギア。細かい決まりは入れていない）
      const rank = clean ? r.rep.rank || 'B' : 'B', w = Math.max(0.6, Math.min(3, r.par.w || 1));
      if (clean && rank === 'S') sCount++;
      kami = clean && rank === 'S' ? kami + 1 : 0; maxKami = Math.max(maxKami, kami);
      if (game === 'zuba') {
        let k = r.res.revealed ? SCORE.zubaRevealed : Math.max(SCORE.zubaMin, Math.round(SCORE.zubaBase * w * (loose ? SCORE.zubaLoose : SCORE.zubaSpeed[rank]) * SCORE.zubaIkioi[lv]));
        if (i === 0) k = Math.max(k, SCORE.zubaFirst);
        score += k;
      } else score += SCORE.noboriBase * w * SCORE.noboriGear[lv] * (r.res.revealed ? 0.2 : SCORE.noboriSpeed[rank]) * SCORE.noboriBonus;
      now += r.res.ms + (game === 'zuba' ? 900 : 200);
      marks.push([now - t0, score]);
    }
    L.end(st, { now });                            // 1回の終わり（本気度 st.ht と、1日の記録 st.days が ここで決まる）
    // ゲームA：流星タイム（きれいな正解がたまると入る。1発 30〜45）
    const rush = game === 'zuba' && !short && ok >= 12 ? fit.rush[0] + Math.floor(rng() * (fit.rush[1] - fit.rush[0] + 1)) : 0;
    score = Math.round((score + rush * SCORE.zubaRush) * fit[game]);
    marks.forEach((q) => { q[1] *= fit[game]; });
    // ほしのぼり：打ち上げ（はじめの6問に、だれでも同じだけ足す高さ。nobori/tune.js の LIFT）
    if (game === 'nobori') { marks.forEach((q, i) => { q[1] += SCORE.noboriLift[Math.min(5, i)]; }); score += marks.length ? SCORE.noboriLift[Math.min(5, marks.length - 1)] : 0; }
    // 第8版：高さの式が変わった（つづけるほど1歩が大きい）。同じ力の子の高さに、ゲームの引きつぎと同じ点（nobori/meta.js の conv4）で直す
    if (game === 'nobori' && NBMeta && NBMeta.conv4 && score > 0) { const to = NBMeta.conv4(score), f = to / score; marks.forEach((q) => { q[1] *= f; }); score = to; }
    best[game] = Math.max(best[game], score);
    total[game] += score;
    count[game]++;
    const med = median(times), sec = Math.round((now - t0) / 1000);
    if (game === 'zuba') {
      zuba.bestRush = Math.max(zuba.bestRush, rush);
      zuba.maxIkioi = Math.max(zuba.maxIkioi, topLv);
      zuba.best[stage] = Math.max(zuba.best[stage] || 0, score);
      const st3 = 1 + (ok >= Math.ceil(SCORE.star3Acc * n) ? 1 : 0) + (sCount >= Math.ceil(SCORE.star3S * n) ? 1 : 0);
      zuba.star3[stage] = Math.max(zuba.star3[stage] || 0, st3);
      p.sessions.push(Object.assign({ game, n, ok, avgMs: med == null ? 0 : Math.round(med), score, rush, ikioi: topLv, sec, stage, t: now }, grew ? { grew: { q: grew.q, a: Math.round(grew.a), b: Math.round(grew.b) } } : null));
      // 本物の決まりで保存に足す（zuba/result.js と同じ呼び方）
      if (zsave) {
        try {
          ZB.Meta.apply(zsave, { stage, stars: score, star3: st3, rush, quick: quick.length >= 3 ? median(quick) : 0, maxIkioi: topLv, pace: kid.name === 'yuki' ? 0.75 : 0.85, nigeWon: back, nakama: [],
            miss: n - ok, streak: maxRun, kami: maxKami, kuzure: Math.floor(ok / 9), odai: rng() < 0.6 }, now);
          zuba.real = true;
        }
        catch (e) { zuba.real = false; }
      }
    } else {
      p.sessions.push({ t: now, game, n, ok, avgMs: med ? Math.round(med) : null, score, sec });
      if (NBMeta) {
        // 1秒ごとの高度（ゴースト用）。時計は ふみきり星の間 止まるので、長さは 70 ほど
        const series = [], last = marks.length ? marks[marks.length - 1][0] : 1;
        for (let k = 0, j = 0, a = 0; k < SCORE.noboriSeries; k++) {
          const tt = (k / (SCORE.noboriSeries - 1)) * last;
          while (j < marks.length && marks[j][0] <= tt) a = marks[j++][1];
          series.push(Math.round(a));
        }
        series[series.length - 1] = score;
        const save = NBMeta.open(p), opp = NBMeta.opponent(save, t0);
        const out = Object.assign(NBMeta.finish(save, p.grade, { alt: score, series, t: now }, opp, now), { alt: score });
        // 結果の知らせと「計算の名前の まえ → いま」（grew）も、本物の決まりで
        try {
          const say = globalThis.NB.News.close(save, st, Object.assign(news, { n, ok, S: sCount }), out, now);
          if (say.grew) p.sessions[p.sessions.length - 1].grew = say.grew;
        } catch (e) { /* 決まりが変わったら、付けない */ }
      }
    }
    plays++;
    return now + 15000;
  }

  function drill(t0) {
    const plan = DRILL_PLAN[id], did = plan[drillI % plan.length];
    drillI++;
    const probs = L.drill(st, did, rng);
    if (!probs.length) return t0;
    let now = t0, total = 0, misses = 0, clean = 0;
    L.begin(st, { game: 'nobori', mode: 'ta', now });
    probs.forEach((prob, i) => {
      const r = solveOne(prob, now, false);
      total += r.res.ms; misses += r.res.misses;
      if (!r.res.misses && !r.res.revealed) clean++;
      now += r.res.ms + 150;
    });
    L.reportDrill(st, did, { ms: total, misses, now });
    L.end(st, { now });
    p.sessions.push({ t: now, game: 'nobori', mode: 'drill', drill: did, n: probs.length, ok: clean, avgMs: Math.round(total / probs.length), sec: Math.round((now - t0) / 1000) });
    return now + 20000;
  }

  // ズバッとの地図だけを、取り終えた合戦が took こになるまで進める（t0 の前の日までに遊んだことにする）。本物の meta.js が読めないときは何もしない
  function advanceMap(took, t0) {
    if (!ZB || !zuba.real) return;
    const save = ZB.Meta.load(p), done = () => Object.keys(save.star3).filter((k) => save.star3[k] > 0).length, usual = median(p.sessions.filter((s) => s.game === 'zuba' && !s.mode).map((s) => s.score)) || 1500;
    for (let i = 0; i < 500 && done() < took; i++) {
      const st = ZB.Meta.next(save), stars = Math.round(usual * (0.82 + rng() * 0.36));
      ZB.Meta.apply(save, { stage: st.id, stars, star3: 1 + Math.floor(rng() * 3), rush: 6 + Math.floor(rng() * 5), quick: 0, maxIkioi: 3, pace: 0.8, nigeWon: 0, nakama: [], miss: 2, streak: 8, kami: 4, kuzure: 2, odai: rng() < 0.6 },
        t0 - DAY - (500 - i) * 60000);
    }
    p.games.zuba = JSON.parse(JSON.stringify(save));
  }

  for (let d = 0; d < days; d++) {
    const rest = d > 0 && d < days - 1 && rng() < opts.rest;
    // その日の1回目は、終わりの4時間前。早朝・午前中に作るときも、その日（午前3時から）の中に入れる
    const close = end - (days - 1 - d) * DAY, dt = new Date(close - 3 * 3600000);
    const base = Math.max(close - 4 * 3600000, Math.min(close - 12 * 60000, new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 3, 5).getTime()));
    kid.day = d;
    if (rest) continue;
    if (opts.took > 0 && d === days - 1) advanceMap(opts.took, base);
    if (opts.badLast && d === days - 1 && days > 1) {
      kid.tired = true;
      Growth.snapshot(p, play('zuba', base, true));
      kid.tired = false;
      if (opts.onDay) opts.onDay(p, base + 3600000, d);
      continue;
    }
    const sessions = opts.lastPlays > 0 && d === days - 1 ? opts.lastPlays : rng() < 0.45 ? 3 : 2;
    let t = base;
    for (let s = 0; s < sessions; s++) {
      if (s === 1) t = Math.max(t, base + 20 * 60000);
      if (s === 2) t = Math.max(t, Math.min(base + 3 * 3600000, close - 10 * 60000));
      const game = (plays + (id === 'yuki' ? 1 : 0)) % 2 === 0 ? 'zuba' : 'nobori';
      t = play(game, t);
      if (opts.drills && game === 'nobori' && d >= 1 && rng() < opts.drillRate) t = drill(t);     // タイムアタックはゲームB
    }
    Growth.snapshot(p, t);
    if (opts.onDay) opts.onDay(p, t, d);
  }

  p.sessions = p.sessions.slice(-Store.MAX_SESSIONS);
  // ゲームAは、ふだんは上の ZB.Meta.apply が作っている。meta.js が読めなかったときだけ、ひとつ前の形（v2）を手で組む
  if (count.zuba && !(zuba.real && p.games.zuba && p.games.zuba.v >= 3)) p.games.zuba = { v: 2, battles: count.zuba, bestStars: best.zuba, bestRush: zuba.bestRush, maxIkioi: zuba.maxIkioi, totalStars: total.zuba,
    fracOk: 0, best: zuba.best, star3: zuba.star3, nakama: [], nigeWon: 0, pace: kid.name === 'yuki' ? 0.75 : 0.85 };
  // ゲームBは、ふだんは上の NBMeta.finish が作っている。meta.js が読めなかったときだけ、同じ形（v2）を手で組む
  if (count.nobori && !NBMeta) p.games.nobori = { v: 2, plays: count.nobori, flights: count.nobori, best: best.nobori, total: total.nobori, ref: 0, rank: 0,
    refSamples: [], hist: [], bestRun: null, lastRun: null, dayBest: null, dayMedian: null, day: '', today: null, medals: { bronze: 0, silver: 0, gold: 0 }, chara: '' };
  p.games.launcher = Object.assign(p.games.launcher || {}, { warm: 1 });
  Store.save(p);
  return p;
}

function num(v, d) { const x = Number(v); return v == null || !isFinite(x) ? d : x; }
function build(o) {
  o = o || {};
  const opts = {
    kid: o.kid || 'both',
    days: Math.max(1, Number(o.days || 21)),
    seed: Number(o.seed || 1),
    end: typeof o.end === 'number' ? o.end : o.end ? new Date(o.end).getTime() : Date.now(),
    rest: o.rest == null ? 0.14 : Number(o.rest),
    badLast: !!(o.badLast || o['bad-last']),
    growth: o.growth === 'steady' || o.steady ? 'steady' : 'up',
    up: o.up == null ? 0.008 : Math.max(0, Math.min(0.05, Number(o.up))),
    drills: o.drills === true || o.drills === 1 || o.drills === '1' ? true : o.drills === false || o.drills === 0 || o.drills === '0' || o['no-drills'] ? false : gamesReportDrill(),
    drillRate: num(o.drillRate, num(o['drill-rate'], 0.2)),
    pace: o.pace === 'slow' ? 'slow' : 'normal',
    lastPlays: num(o.lastPlays, num(o['last-plays'], 0)),
    took: num(o.took, num(o.lap, 1) >= 2 ? (num(o.lap, 1) - 1) * 24 : 0),
    onDay: typeof o.onDay === 'function' ? o.onDay : null,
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
  const sm = L.summary(p.learn, end), stars = [0, 0, 0, 0], bolts = [0, 0, 0, 0];
  sm.skills.forEach((s) => { stars[s.stars]++; bolts[s.bolt]++; });
  return `${p.name}（小${p.grade}）: ${sm.totals.n} 問 / ${sm.totals.days} 日 / プレイ ${p.sessions.filter((s) => !s.mode).length} 回 / スキル ${sm.skills.length}（★正確さ 0〜3: ${stars.join(' ')}・⚡速さ 0〜3: ${bolts.join(' ')}・みがき直し ${sm.skills.filter((s) => s.polish).length}）` +
    ` / 復習待ち ${sm.weak.length} / 弱点 ${sm.weakSkills.length} 種類 / 克服 ${sm.cleared.length} / うでだめし ${sm.drills.filter((d) => d.best).length} 種目 / きょう ${sm.today.n} 問「${sm.highlight.text}」/ ${(JSON.stringify(p).length / 1024).toFixed(0)}KB`;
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
