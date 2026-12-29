#!/usr/bin/env node
/*
 * KG.Learn の「問題の質」の監査。作った人とは別の目（中学受験の算数の先生・低学年の計算の先生）で見るための道具。
 *
 *   node tools/audit-learn.js                 ぜんぶ検査して、× と △ だけ出す（× があれば終了コード 1）
 *   node tools/audit-learn.js --list          全スキルを 30問ずつ（やさしい型・ふつう・むずかしい型 × 10問）一覧にする（目で読む用）
 *   node tools/audit-learn.js --list --skill frac_add_diff,ratio --n 20
 *   node tools/audit-learn.js --only gen|chain|robust|final     一部だけ（final ＝ 仕上げの決まり。docs/spec-final.md 2〜5章）
 *   node tools/audit-learn.js --only chain --chains 60    連鎖の質の表に加えて、各条件の連鎖を 60本ずつ一覧にする（目で読む用）
 *
 * test-learn.js とのちがい（わざと別の方法にしてある）:
 * - 検算は parts ではなく、画面に出る文字列 text を自前で読み直し、浮動小数の式として計算する
 *   （test-learn.js は parts を BigInt の有理数で計算する）。単位は換算表、公約数・公倍数は総当たりで確かめる。
 * - ヒントの中の「式=数」も1つずつ計算して確かめる。
 * - 正しさだけでなく「子どもにとってどうか」を数える：同じ問題・同じ答えへのかたより（丸暗記できてしまう）、
 *   +1・−1・×1 のようなやさしすぎる問題、答えが長すぎる問題、小2に合わない数。
 * - 連鎖（nextChain）を各学年で 1000 ステップずつ回し、値の範囲・演算のかたより・行ったり来たり・正規形を調べる。
 * - 連鎖の質：小2・小5 ×（まっさら／120問あそんだ後／3週間あそんだ後）で、ゲーム「のぼりざん」と同じ頼み方
 *   （先まで作る・1手の重さの上限 6500ms）の「目標6手の連鎖」を 300本ずつ作り、長さ・切れた割合・通った数にもどった回数・
 *   つなぎ／息つぎの連続と割合・1手の重さ（std）の最大を表にする。
 * - 状態の頑健さ：大きさ、JSON 往復、こわれた状態の migrate、ms=null、時計の巻き戻し、学年の切り替え。
 */
'use strict';
const path = require('path');
const L = require(path.join(__dirname, '..', 'shared', 'learn.js'));

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) { const k = a.slice(2); const v = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : '1'; args[k] = v; }
}
const ONLY = args.only || '';
const LIST = !!args.list;
const SKILLS = args.skill ? args.skill.split(',') : null;
const N_LIST = Number(args.n || 10);
const N_STAT = Number(args.stat || 1500);
const N_CHAINS = Number(args.chains || 0);

const P = '+', M = '\u2212', X = '\u00d7', D = '\u00f7', BOX = '\u25a1';
let bad = 0, warn = 0;
const NG = (s) => { bad++; console.log('  × ' + s); };
const WARN = (s) => { warn++; console.log('  △ ' + s); };
const OK = (s) => console.log('  ○ ' + s);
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
const pct = (x) => (x * 100).toFixed(1) + '%';
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

// ============================================================ 別方式の検算（text を読み直す）
// 「3/8 + 1/4」「(□ − 4) × 6 = 42」のような表示用の文字列を JS の式に直して計算する
function calc(expr) {
  let s = expr.replace(/\s+/g, '');
  s = s.replace(/(\d+)と(\d+)\/(\d+)/g, (_, w, n, d) => `((${w}*${d}+${n})/${d})`);      // 帯分数 1と1/2
  s = s.replace(/(\d+)\/(\d+)/g, '($1/$2)').replace(new RegExp(X, 'g'), '*').replace(new RegExp(D, 'g'), '/').replace(new RegExp(M, 'g'), '-');
  if (!/^[0-9.+\-*/()]+$/.test(s)) throw new Error('式として読めない: ' + expr);
  // eslint-disable-next-line no-new-func
  const v = Function('"use strict";return (' + s + ')')();
  if (typeof v !== 'number' || !isFinite(v)) throw new Error('計算できない: ' + expr);
  return v;
}
function ansValue(a) {
  if (a.type === 'frac') { const m = /^(\d+)\/(\d+)$/.exec(a.text); return m ? +m[1] / +m[2] : NaN; }
  return a.type === 'rem' ? NaN : parseFloat(a.text);
}
const NUMRE = '(\\d+(?:\\.\\d+)?)';
// 単位は「いちばん小さい単位でいくつか」の表で確かめる
const UNIT = { km: ['長さ', 1e6], m: ['長さ', 1e3], cm: ['長さ', 10], mm: ['長さ', 1], t: ['重さ', 1e6], kg: ['重さ', 1e3], g: ['重さ', 1], L: ['かさ', 1000], dL: ['かさ', 100], mL: ['かさ', 1] };
function bruteGcd(a, b) { let g = 1; for (let k = 1; k <= Math.min(a, b); k++) if (a % k === 0 && b % k === 0) g = k; return g; }
function bruteLcm(a, b) { for (let k = Math.max(a, b); ; k++) if (k % a === 0 && k % b === 0) return k; }

// 問題が正しいか。まちがいの理由の配列を返す（空なら正しい）
function recheck(p) {
  const errs = [], a = p.answer;
  let body = p.text, note = '';
  const nm = /（([^）]+)）$/.exec(body);
  if (nm) { note = nm[1]; body = body.slice(0, nm.index); }
  if (note !== (p.note || '')) errs.push(`text の（${note}）と note「${p.note}」がちがう`);
  const s = body.replace(/\s+/g, '');
  const v = ansValue(a);
  let m;
  try {
    // ---- 答えの書き方
    if (a.type === 'frac') {
      m = /^(\d+)\/(\d+)$/.exec(a.text);
      if (!m) errs.push('分数の text が n/d でない');
      else {
        const n = +m[1], d = +m[2];
        if (bruteGcd(n, d) !== 1) errs.push('約分されていない');
        if ((n > d) !== (note === '仮分数で')) errs.push('答えが1をこえる分数には「仮分数で」、こえない分数には付けない');      // 第9版：答えは仮分数で書く。その札を見せる
        if (a.keys.join('') !== d + '/' + n) errs.push('キーの順が「分母 / 分子」でない');
      }
    } else if (a.type === 'dec') {
      if (!/^(0|[1-9]\d*)\.\d*[1-9]$/.test(a.text)) errs.push('小数の書き方（先頭の0あり・末尾の0なし）でない');
      if (a.keys.join('') !== a.text) errs.push('キー列と text がちがう');
    } else if (a.type === 'int') {
      if (!/^[1-9]\d*$/.test(a.text)) errs.push('整数の書き方でない（0 や 先頭の 0）');
      if (a.keys.join('') !== a.text) errs.push('キー列と text がちがう');
    } else if (a.type === 'rem') {
      m = /^(\d+)あまり(\d+)$/.exec(a.text);
      const mm = new RegExp(`^(\\d+)${D}(\\d+)$`).exec(s);
      if (!m || !mm) errs.push('あまりの式・答えの形でない');
      else {
        const x = +mm[1], y = +mm[2], q = +m[1], r = +m[2];
        if (x !== y * q + r || r < 1 || r >= y) errs.push('商とあまりが合わない');
        if (a.keys.join('') !== String(q) + String(r) || a.split !== String(q).length) errs.push('あまりのキー列・split がおかしい');
      }
      return errs;
    } else errs.push('知らない答えの型 ' + a.type);

    // ---- 値
    if (new RegExp(`^${NUMRE}の${NUMRE}%$`).test(s)) { m = new RegExp(`^${NUMRE}の${NUMRE}%$`).exec(s); if (!near(v, m[1] * m[2] / 100)) errs.push('割合の答えがちがう'); }
    else if ((m = new RegExp(`^${NUMRE}の${NUMRE}%引き$`).exec(s))) { if (!near(v, m[1] * (100 - m[2]) / 100)) errs.push('○%引きの答えがちがう'); }
    else if ((m = new RegExp(`^${NUMRE}の${NUMRE}%増し$`).exec(s))) { if (!near(v, m[1] * (100 + +m[2]) / 100)) errs.push('○%増しの答えがちがう'); }
    else if ((m = new RegExp(`^${NUMRE}=${BOX}%$`).exec(s))) { if (!near(v, m[1] * 100)) errs.push('百分率の答えがちがう'); }
    else if ((m = new RegExp(`^${NUMRE}%$`).exec(s))) { if (!near(v, m[1] / 100) || note !== '小数で') errs.push('% → 小数の答えがちがう'); }
    else if ((m = new RegExp(`^${NUMRE}の${BOX}%は${NUMRE}$`).exec(s))) { if (!near(m[1] * v / 100, +m[2])) errs.push('□% の答えがちがう'); }
    else if ((m = new RegExp(`^${BOX}の${NUMRE}%は${NUMRE}$`).exec(s))) { if (!near(v * m[1] / 100, +m[2])) errs.push('もとにする量の答えがちがう'); }
    // 第9版：割引・もとにする量（円。割は10%）
    else if ((m = new RegExp(`^${NUMRE}円の${NUMRE}(%|割)(引き|増し)=${BOX}円$`).exec(s))) { const q = m[2] * (m[3] === '割' ? 10 : 1); if (!near(v, m[1] * (m[4] === '引き' ? 100 - q : 100 + q) / 100)) errs.push('割引・割増しの答えがちがう'); if (a.unit && a.unit !== '円') errs.push('単位が円でない'); }
    else if ((m = new RegExp(`^${BOX}円の${NUMRE}(%|割)(引き|増し)?は${NUMRE}円$`).exec(s))) { const q = m[1] * (m[2] === '割' ? 10 : 1), k = m[3] === '引き' ? 100 - q : m[3] === '増し' ? 100 + q : q; if (!near(v * k / 100, +m[4])) errs.push('もとにする量の答えがちがう'); }
    else if ((m = new RegExp(`^${NUMRE}時間=${BOX}分$`).exec(s))) { if (!near(v, m[1] * 60)) errs.push('時間→分'); }
    else if ((m = new RegExp(`^${NUMRE}時間${NUMRE}分=${BOX}分$`).exec(s))) { if (!near(v, m[1] * 60 + +m[2])) errs.push('時間と分→分'); }
    else if ((m = new RegExp(`^${NUMRE}分=${BOX}時間$`).exec(s))) { if (!near(v * 60, +m[1])) errs.push('分→時間'); if (!note && v % 1) errs.push('分→時間は「小数で」「分数で」の指定がいる（1/5 とも 0.2 とも答えられる）'); }
    else if ((m = new RegExp(`^${NUMRE}秒=${BOX}分$`).exec(s))) { if (!near(v * 60, +m[1])) errs.push('秒→分'); if (!note && v % 1) errs.push('秒→分は「小数で」「分数で」の指定がいる'); }
    else if ((m = new RegExp(`^${NUMRE}分=${BOX}秒$`).exec(s))) { if (!near(v, m[1] * 60)) errs.push('分→秒'); }
    else if ((m = new RegExp(`^時速${NUMRE}km=秒速${BOX}m$`).exec(s))) { if (!near(v, m[1] * 1000 / 3600)) errs.push('時速→秒速'); }
    else if ((m = new RegExp(`^秒速${NUMRE}m=時速${BOX}km$`).exec(s))) { if (!near(v, m[1] * 3600 / 1000)) errs.push('秒速→時速'); }
    else if ((m = new RegExp(`^分速${NUMRE}m=時速${BOX}km$`).exec(s))) { if (!near(v, m[1] * 60 / 1000)) errs.push('分速→時速'); }
    else if ((m = new RegExp(`^時速${NUMRE}km=分速${BOX}m$`).exec(s))) { if (!near(v, m[1] * 1000 / 60)) errs.push('時速→分速'); }
    else if ((m = new RegExp(`^${NUMRE}([a-zA-Z]+)=${BOX}([a-zA-Z]+)$`).exec(s))) {
      const u1 = UNIT[m[2]], u2 = UNIT[m[3]];
      if (!u1 || !u2 || u1[0] !== u2[0] || m[2] === m[3]) errs.push('単位の組がおかしい');
      else if (!near(m[1] * u1[1], v * u2[1])) errs.push('単位の換算がちがう');
      if (a.unit !== m[3]) errs.push('answer.unit がちがう');
    } else if ((m = /^(\d+)と(\d+)の(最大公約数|最小公倍数)$/.exec(s))) {
      if (v !== (m[3] === '最大公約数' ? bruteGcd(+m[1], +m[2]) : bruteLcm(+m[1], +m[2]))) errs.push(m[3] + 'がちがう');
    } else if (/^[\d.\/□]+:[\d.\/□]+=[\d.\/□]+:[\d.\/□]+$/.test(s)) {      // 比（第9版：分数の比 1/2:2/3=□:4 も）
      const w = s.replace(BOX, a.text).split(/[:=]/).map(calc);
      if (!near(w[0] * w[3], w[1] * w[2])) errs.push('比が等しくない');
    } else if (s.indexOf(BOX) >= 0) {
      const sides = s.replace(BOX, '(' + a.text + ')').split('=');
      if (sides.length !== 2) errs.push('□ の式に = が1つでない');
      else if (!near(calc(sides[0]), calc(sides[1]))) errs.push(`□ に ${a.text} を入れても成り立たない`);
    } else {
      if (!near(calc(s), v)) errs.push(`式の値 ${calc(s)} と答え ${a.text} がちがう`);
    }
  } catch (e) { errs.push('検算できない: ' + e.message); }
  return errs;
}

// 行の中の □（□×7=62−6=56 など）には 答えを入れて確かめる
const subst = (p, h) => (p.answer.type === 'rem' ? h : h.split(BOX).join(p.answer.type === 'frac' ? '(' + p.answer.text + ')' : p.answer.text));
// ヒントの中の「式=数」「数=式」を計算して確かめる（'3×6=18、0.14×6=0.84' など）
function recheckHint(p) {
  const errs = [], h = subst(p, p.hint || '');
  const re = new RegExp(`[0-9.()と+${M}${X}${D}/]+(?:=[0-9.()と+${M}${X}${D}/]+)+`, 'g');
  let m;
  while ((m = re.exec(h))) {
    const sides = m[0].split('=');
    try {
      const vals = sides.map(calc);
      for (let i = 1; i < vals.length; i++) if (!near(vals[0], vals[i])) errs.push(`ヒントの計算がちがう「${m[0]}」`);
    } catch (e) { /* 式でない部分（「1/100」のような説明）は見ない */ }
  }
  if (/undefined|NaN|null|Infinity/.test(h)) errs.push('ヒントに undefined / NaN');
  if (h.length > 46) errs.push(`ヒントが長い（${h.length}字）「${h}」`);
  return errs;
}

// 途中の1手（step）：ある・1行・短い・式の計算が正しい・答えの数字を書いていない。why は答えといっしょに見せる考え方（hint と同じ）
// 例外の決まり（答えと同じ数が出てよいとき）：問題の式に見えている数だけ。それも「＝」のすぐ右には書かない
function recheckStep(p) {
  if (!p.step || !p.step.text) return ['途中の1手（step）が無い'];
  if (!Array.isArray(p.steps) || !p.steps.length || p.steps.length > 3 || p.steps[0] !== p.step) return ['steps（1〜3行。step ＝ steps[0]）が無い'];
  return [].concat(...p.steps.map((st) => recheckLine(p, st)));
}
function recheckLine(p, st) {
  const errs = [], h = st.text, nums = (p.text.match(/\d+(?:\.\d+)?/g) || []), seen = nums.concat(nums.map((x) => x.replace('.', '')));
  if (p.why !== p.hint || !p.why) errs.push('why が hint とちがう');
  if (/\n/.test(h) || h.length > 32) errs.push(`step が長い（${h.length}字）「${h}」`);
  if (/undefined|NaN|null|Infinity/.test(h)) errs.push('step に undefined / NaN');
  const re = new RegExp(`[0-9.()と+${M}${X}${D}/]+(?:=[0-9.()と+${M}${X}${D}/]+)+`, 'g'); let m;
  const h2 = subst(p, h); while ((m = re.exec(h2))) { try { const v = m[0].split('=').map(calc); for (let i = 1; i < v.length; i++) if (!near(v[0], v[i])) errs.push(`step の計算がちがう「${m[0]}」`); } catch (e) { /* 式でない */ } }
  const ans = p.answer.type === 'rem' ? /^(\d+)あまり(\d+)$/.exec(p.answer.text).slice(1) : [p.answer.text];
  for (const a of ans) {
    if (new RegExp('=' + a.replace('.', '\\.') + '(?![\\d./])').test(h)) errs.push(`step が答え（＝${a}）を書いている「${h}」`);
    const toks = h.match(/\d+\/\d+|\d+(?:\.\d+)?/g) || [];
    if (toks.includes(a) && !(p.text.replace(/\s+/g, '').includes(a) || seen.some((x) => x.includes(a)))) errs.push(`step に答え ${a} が出ている「${h}」`);
  }
  if (/\d\/\d/.test(h) && !(st.parts && st.parts.some((t) => t.t === 'f'))) errs.push('分数を含む step に parts が無い');
  return errs;
}

// ============================================================ 1. 問題の一覧・検算・かたより
function numsIn(p) { return (p.text.match(/\d+(?:\.\d+)?/g) || []).map(Number); }
function opsIn(p) { return p.parts.filter((t) => t.t === 'op' && t.v !== '=').map((t) => t.v); }

function auditGenerators() {
  console.log('\n================ 1. 問題の一覧・別方式の検算・かたより ================');
  let nAll = 0, nErr = 0;
  const rows = [];
  for (const g of [2, 5]) for (const sk of L.skillsFor(g)) {
    if (SKILLS && !SKILLS.includes(sk.id)) continue;
    const d = L._.DEF[sk.id], isFact = !!L._.FACTS[d.gen];
    const keyMs = g >= 5 ? 320 : 480;
    if (LIST) console.log(`\n## [小${g}の系統] ${sk.id}「${sk.name}」 考える目安 ${(sk.targetMs / 1000).toFixed(2)}秒 ＋ 打つ ${d.tk}キー ≒ 合計 ${((sk.targetMs + keyMs * (d.tk - 1)) / 1000).toFixed(1)}秒  ${sk.recall ? '［覚える型］' : '［手順型］'}${sk.chainable ? '［連鎖］' : ''}${sk.hardOnly ? '［ボス専用］' : ''}`);
    for (const lvl of [0, 1, 2]) {
      const rng = mulberry32(4242 + sk.order * 17 + g * 3 + lvl * 1009);
      const keys = {}, ans = {}, feat = { one: 0, round: 0, long: 0, same: 0 }, ones = {};
      let keySum = 0, shown = [], errShown = 0;
      for (let i = 0; i < N_STAT; i++) {
        const p = L.sample(sk.id, { rng, lvl });
        nAll++;
        const errs = recheck(p).concat(recheckHint(p), recheckStep(p));
        const nums = numsIn(p), ops = opsIn(p);
        // 小2の画面に出してはいけないもの
        if (g === 2) {
          if (/[./]/.test(p.text.replace(/（[^）]*）/, ''))) errs.push('小2に小数・分数');
          if (nums.some((x) => x > 1000) || parseFloat(p.answer.text) > 9999) errs.push('小2に大きすぎる数');
          if (sk.grade === 2 && (nums.some((x) => x > 1000) || parseFloat(p.answer.text) > 1000)) errs.push('小2の内容で 1000 をこえる');
        }
        if (p.answer.keys.length > 6) errs.push(`答えが ${p.answer.keys.length} キー（長すぎる）`);
        if (g === 5 && ops.length && ops.every((o) => o === X || o === D) && p.parts.some((t, i) => t.t === 'n' && t.v === '1' && i > 0 && p.parts[i - 1].v !== '=')) errs.push('小5に ×1・÷1');
        if (errs.length) { nErr++; if (errShown++ < 3) NG(`[${sk.id} 型${lvl}] ${p.text} → ${p.answer.text} ： ${errs.join(' / ')}`); }
        keys[p.key] = (keys[p.key] || 0) + 1; ans[p.answer.text] = (ans[p.answer.text] || 0) + 1; keySum += p.answer.keys.length;
        if (p.answer.keys.length >= 6) feat.long++;
        if (ops.length === 1 && nums.length === 2 && !p.parts.some((t) => t.t === 'b' || t.t === 'x' || t.t === 'f')) {
          const [x, y] = nums, o = ops[0];
          if ((o === P || o === M) && (y === 1 || (o === P && x === 1))) feat.one++;
          // 「小数点うつし」では ×0.1 がスキルの中身そのものなので、やさしすぎる問題には数えない
          if ((o === X) && (x === 1 || y === 1 || ((x === 0.1 || y === 0.1) && sk.id !== 'dec_shift'))) feat.one++;
          if (o === D && (y === 1 || x === y)) feat.one++;
          if ((o === P || o === M) && nums.every((z) => z % 1 === 0 && z % 10 !== 0) && parseFloat(p.answer.text) % 10 === 0) feat.round++;
          if (parseFloat(p.answer.text) === x || parseFloat(p.answer.text) === y) feat.same++;
          if ((o === P || o === M) && x % 1 === 0 && y % 1 === 0 && y % 10 !== 0) { const k = o + (y % 10); ones[k] = (ones[k] || 0) + 1; }
        }
        if (LIST && shown.length < N_LIST) shown.push(`${p.text} → ${p.answer.text}`);
      }
      if (LIST) {
        console.log(`  ${['やさしい型', 'ふつうの型', 'むずかしい型'][lvl]}: ${shown.join(' ｜ ')}`);
        if (lvl === 1) { const rngH = mulberry32(77 + sk.order); const h = []; for (let i = 0; i < 3; i++) { const p = L.sample(sk.id, { rng: rngH, lvl: 1 }); h.push(`${p.text} →「${p.step && p.step.text}」→「${p.why}」`); } console.log(`  ヒントの例: ${h.join(' ／ ')}`); }
      }
      const nk = Object.keys(keys).length;
      const tk = Object.entries(keys).sort((x, y) => y[1] - x[1])[0], ta = Object.entries(ans).sort((x, y) => y[1] - x[1])[0];
      const to = Object.entries(ones).sort((x, y) => y[1] - x[1])[0], nOnes = Object.values(ones).reduce((x, y) => x + y, 0);
      rows.push({ id: sk.id, g, lvl, nk, topKey: tk, topAns: ta, keyAvg: keySum / N_STAT, feat, isFact, nAns: Object.keys(ans).length, tk: d.tk, topOnes: to ? [to[0], to[1] / nOnes] : null, nFacts: isFact ? L._.FACTS[d.gen].length : 0 });
    }
  }
  if (!nErr) OK(`${nAll} 問を text から読み直して検算：まちがい・規約違反・考え方（why）と途中の1手（step）の計算ちがい・step に答えが出ているもの なし`);

  // ---- かたより（丸暗記できてしまう・やさしすぎる）
  console.log('\n  -- かたよりの検査（型ごとに ' + N_STAT + ' 問）--');
  let flagged = 0;
  for (const r of rows) {
    const f = [];
    const id = `[${r.id} 型${r.lvl}]`;
    if (!r.isFact) {
      if (r.nk < 30) f.push(`問題が ${r.nk} 種類しかない`);
      // 問題や答えの種類がもともと少ないスキル（何十の計算・あなあき）は、線をゆるめる
      if (r.topKey[1] / N_STAT > (r.nk >= 60 ? 0.035 : 0.06) && r.nk > 30) f.push(`同じ問題「${r.topKey[0]}」が ${pct(r.topKey[1] / N_STAT)}`);
      if (r.topAns[1] / N_STAT > Math.max(0.14, 1.8 / r.nAns)) f.push(`答え「${r.topAns[0]}」が ${pct(r.topAns[1] / N_STAT)}（答えは ${r.nAns} 種類）`);
      if (r.feat.one / N_STAT > 0.13) f.push(`+1・−1・×1 のような問題が ${pct(r.feat.one / N_STAT)}`);
      if (r.feat.round / N_STAT > 0.2) f.push(`答えがちょうど何十になる問題が ${pct(r.feat.round / N_STAT)}`);
      if (r.topOnes && r.topOnes[1] > 0.24 && r.nk > 60) f.push(`たす数・ひく数の一の位が「${r.topOnes[0]}」にかたよる（${pct(r.topOnes[1])}）`);
    }
    if (r.feat.long / N_STAT > 0.06) f.push(`6キーの答えが ${pct(r.feat.long / N_STAT)}`);
    if (f.length) { flagged++; WARN(`${id} ${f.join('、')}`); }
  }
  if (!flagged) OK('同じ問題・同じ答え・やさしすぎる形へのかたよりなし');
  if (LIST) {
    console.log('\n  -- 数字の表 --');
    console.log('  スキル           型  種類   いちばん多い問題           いちばん多い答え     平均キー  +1×1など  何十ぴったり');
    for (const r of rows) console.log(`  ${r.id.padEnd(15)} ${r.lvl}  ${String(r.nk).padStart(5)}  ${(r.topKey[0] + ' ' + pct(r.topKey[1] / N_STAT)).padEnd(26)} ${(r.topAns[0] + ' ' + pct(r.topAns[1] / N_STAT)).padEnd(18)} ${r.keyAvg.toFixed(2)}     ${pct(r.feat.one / N_STAT).padStart(6)}   ${pct(r.feat.round / N_STAT).padStart(6)}`);
  }

  // ---- 目安の時間（打つ時間こみで無理がないか）
  console.log('\n  -- 目安の時間（考える＋打つ。打鍵は 小2 480ms・小5 320ms／キーで見積もり）--');
  let tBad = 0;
  for (const g of [2, 5]) for (const sk of L.skillsFor(g)) {
    const d = L._.DEF[sk.id], keyMs = g >= 5 ? 320 : 480;
    const total = sk.targetMs + keyMs * (d.tk - 1);
    // 1打目までの時間には「式を読む・答えを思い出す・指を動かす」が入る。人が反応できる下限（小2で 1.2秒、小5で 1.0秒）を切っていないか
    if (sk.targetMs < (g >= 5 ? 1000 : 1200)) { tBad++; NG(`[${sk.id}] 考える目安 ${sk.targetMs}ms は短すぎる`); }
    // ★3（0.7倍）でも 1打目まで 0.9秒 は残す
    if (sk.targetMs * 0.7 < 900) { tBad++; WARN(`[${sk.id}] ★3 の線（${Math.round(sk.targetMs * 0.7)}ms）が人の反応の下限に近い`); }
    if (total > 20000) { tBad++; NG(`[${sk.id}] 合計の目安 ${total}ms が長すぎる`); }
  }
  if (!tBad) OK('どのスキルも「1打目まで」が反応の下限より上で、★3 の線も 0.9秒 以上');
}

// ============================================================ 2. 連鎖
function placedState(grade, seed, fast) {
  const rng = mulberry32(seed), st = L.create(grade, { rng });
  let now = new Date(2026, 3, 6, 16, 0, 0).getTime(), n = 0;
  L.startSession(st, now);
  while (L.pools(st).placing && n < 300) {
    const p = L.next(st, { tier: 'core', rng, now });
    const first = Math.round(p.targetMs * (fast ? 0.6 : 1.3));
    L.report(st, p, { ms: first + 300 * (p.answer.keys.length - 1), firstKeyMs: first, misses: 0, now });
    now += 4000; n++;
  }
  return { st, rng, now };
}
// しばらく遊んだ状態（全部のスキルが開いている）
function seasoned(grade, seed) {
  const o = placedState(grade, seed, true), st = o.st, rng = o.rng;
  let now = o.now;
  for (let day = 0; day < 25; day++) {
    L.startSession(st, now);
    for (let i = 0; i < 80; i++) {
      const p = L.next(st, { tier: 'auto', rng, now });
      const first = Math.round(p.targetMs * 0.7);
      L.report(st, p, { ms: first + 300 * (p.answer.keys.length - 1), firstKeyMs: first, misses: rng() < 0.05 ? 1 : 0, now });
      now += 4000;
    }
    L.endSession(st, now);
    now += 86400000 - 80 * 4000;
  }
  return { st, rng, now };
}

function auditChain() {
  console.log('\n================ 2. 連鎖（nextChain）を 1000 ステップずつ ================');
  for (const grade of [2, 5]) for (const kind of ['はじめたばかり', 'しばらく遊んだ']) for (const tier of ['easy', 'sure', 'core']) {
    const o = kind === 'はじめたばかり' ? placedState(grade, 31 + grade, false) : seasoned(grade, 57 + grade);
    const st = o.st, rng = mulberry32(900 + grade + tier.length);
    let now = o.now + 3600000;
    L.startSession(st, now);
    let from = null, steps = 0, nulls = 0, len = 0;
    const lens = [], ops = {}, skills = {}, vals = [], errs = [];
    let maxRun = 0, run = 0, lastOp = '', undo = 0, pingpong = 0, same = 0, dec = 0, big = 0, small = 0, dupNear = 0, canon = 0, maxV = 0, bridge = 0, one = 0, valRepeat = 0;
    const recent = [], chainVals = [];
    let prev = null, guard = 0;
    while (steps < 1000 && guard++ < 5000) {
      const p = L.nextChain(st, { from, tier, rng, now });
      if (!p) { nulls++; if (len) lens.push(len); len = 0; from = null; prev = null; chainVals.length = 0; if (from === null && nulls > 2000) break; continue; }
      steps++; len++;
      const c = p.chain;
      if (!c) { errs.push('chain がない'); break; }
      // 式と chain の対応・答え
      const expect = c.op === 'の' ? c.from + c.op + c.operand : `${c.from} ${c.op} ${c.operand}`;      // 「200の25%」（かんたんな割合）は、あいだを空けない
      if (p.key !== c.from + c.op + c.operand + (p.note ? '|' + p.note : '')) errs.push(`key「${p.key}」が正規形（from op operand）でない`);
      if (p.text.replace(/（[^）]*）$/, '') !== expect) errs.push(`text「${p.text}」と chain「${expect}」が合わない`);
      if (from != null && c.from !== from) errs.push(`from=${from} なのに ${c.from} から始まった`);
      const e = recheck(p);
      if (e.length) errs.push(`${p.text} → ${p.answer.text}: ${e.join('/')}`);
      const v = parseFloat(p.answer.text), f = parseFloat(c.from), b = parseFloat(c.operand);
      if (!/^\d+(\.\d+)?$/.test(p.answer.text)) errs.push(`連鎖の答えが数でない ${p.answer.text}`);
      if (v === f) same++;
      if (v % 1 !== 0) dec++;
      if ((p.answer.text.split('.')[1] || '').length > 2) errs.push(`小数第3位まで出た ${p.text} → ${p.answer.text}`);
      if (v > (grade >= 5 ? 1000 : 100)) big++;
      if (v <= 0) errs.push(`0 以下になった ${p.text}`);
      if (v === 1) one++;
      if (v < 1) small++;
      maxV = Math.max(maxV, v);
      if (c.bridge || c.light) bridge++;
      // 演算のかたより・つづき
      ops[c.op] = (ops[c.op] || 0) + 1;
      if (len > 1 && c.op === lastOp) run++; else run = 1;
      maxRun = Math.max(maxRun, run);
      // 直前の手を打ち消す（+3 のあと −3、×4 のあと ÷4）
      const INV = { [P]: M, [M]: P, [X]: D, [D]: X };
      if (prev && len > 1 && INV[prev.op] === c.op && prev.operand === c.operand) undo++;
      // 2手前の数にもどる（24 → 32 → 24）
      if (chainVals.length >= 2 && chainVals[chainVals.length - 2] === v) pingpong++;
      if (chainVals.slice(-6).includes(v)) valRepeat++;
      chainVals.push(v);
      if (recent.slice(-10).includes(p.key)) dupNear++;
      recent.push(p.key);
      // 正規形：同じ key から、そのスキルの問題として作り直せる（SRS・習熟度を通常の問題と共有できる）
      const again = L.problemFromKey(p.skill, p.key, p.parts.some((t) => t.t === 'x' || t.t === 'b') ? p.answer.text : undefined);
      if (!again || again.text !== p.text || again.answer.text !== p.answer.text) canon++;
      if (/^\d+$/.test(c.from) && /^\d+$/.test(c.operand) && !/^10+$/.test(c.operand) && c.op === D && v % 1 !== 0 && p.note !== '小数で') errs.push(`わり切れない整数どうしのわり算に「小数で」がない: ${p.text}`);
      skills[p.skill] = (skills[p.skill] || 0) + 1;
      if (grade === 2 && (/[.]/.test(p.text) || f > 100 || b > 100)) errs.push(`小2の連鎖に合わない数: ${p.text}`);
      prev = c; lastOp = c.op;
      // 答える（たまにまちがえる）
      const miss = rng() < 0.06;
      const first = Math.round(p.targetMs * 0.9);
      L.report(st, p, { ms: first + 350 * (p.answer.keys.length - 1) + (miss ? 2000 : 0), firstKeyMs: first, misses: miss ? 1 : 0, now });
      now += 3500;
      from = p.answer.text;
      vals.push(v);
      // ゲームと同じく 4〜7 問で区切る
      if (len >= 4 + Math.floor(rng() * 4)) { lens.push(len); len = 0; from = null; prev = null; chainVals.length = 0; }
    }
    const tag = `小${grade}・${kind}・${tier}`;
    const opStr = [P, M, X, D].map((o) => `${o}${pct((ops[o] || 0) / steps)}`).join(' ');
    const topSkill = Object.entries(skills).sort((x, y) => y[1] - x[1]).slice(0, 4).map((x) => `${x[0]} ${pct(x[1] / steps)}`).join(', ');
    console.log(`  [${tag}] ${steps}手  演算 ${opStr}  同じ演算の最長 ${maxRun}  null ${nulls}回  最大の値 ${maxV}  小数 ${pct(dec / steps)}  1未満 ${pct(small / steps)}  答えが1 ${pct(one / steps)}  つなぎ・息つぎ ${pct(bridge / steps)}  連鎖の長さ 平均 ${(lens.reduce((x, y) => x + y, 0) / (lens.length || 1)).toFixed(1)}（1〜2手で切れた ${pct(lens.filter((x) => x <= 2).length / (lens.length || 1))}）`);
    console.log(`      スキル ${Object.keys(skills).length}種（${topSkill}）  直近6手の数にもどる ${pct(valRepeat / steps)}  直近10手に同じ問題 ${pct(dupNear / steps)}`);
    if (steps < 1000) NG(`[${tag}] 1000 手つづけられない（${steps} 手で止まった）`);
    if (errs.length) NG(`[${tag}] ${errs.length} 件: ${errs.slice(0, 4).join(' ｜ ')}`);
    if (same) NG(`[${tag}] 答えが直前の数と同じ ${same} 回`);
    if (undo) NG(`[${tag}] 直前の手をそのまま打ち消す手 ${undo} 回`);
    if (pingpong / steps > 0.02) NG(`[${tag}] 2手前の数にもどる ${pct(pingpong / steps)}`);
    if (big) NG(`[${tag}] 値が範囲をこえた ${big} 回（最大 ${maxV}）`);
    if (maxRun > 3) NG(`[${tag}] 同じ演算が ${maxRun} 回つづいた`);
    if (canon) NG(`[${tag}] key からそのスキルの問題を作り直せない ${canon} 回`);
    const used = [P, M, X, D].filter((o) => ops[o]);
    for (const o of used) if (ops[o] / steps > 0.62) WARN(`[${tag}] 演算が「${o}」にかたよる（${pct(ops[o] / steps)}）`);
    if (one / steps > 0.03) WARN(`[${tag}] 答えが 1 になる手が多い（${pct(one / steps)}）`);
    if (nulls / (lens.length || 1) > 0.25) WARN(`[${tag}] つづけられず null になることが多い（${nulls} 回 / 連鎖 ${lens.length} 本）`);
    if (valRepeat / steps > 0.08) WARN(`[${tag}] 少し前の数にもどることが多い（${pct(valRepeat / steps)}）`);
    if (grade >= 5 && kind === 'しばらく遊んだ' && used.length < 4) WARN(`[${tag}] 使われた演算が ${used.join('')} だけ`);
    if (grade >= 5 && kind === 'しばらく遊んだ' && tier !== 'sure' && dec / steps < 0.03) WARN(`[${tag}] 小数の手がほとんど出ない（${pct(dec / steps)}）`);
    if (dec / steps > 0.45) WARN(`[${tag}] 小数の手が多すぎる（${pct(dec / steps)}）`);
  }
}

// ============================================================ 2b. 連鎖の質（ゲームと同じ頼み方で、目標6手の連鎖を作る）
const CHAIN_GOAL = 6, CHAIN_MAX_MS = 6500, CHAIN_KEYS = { 2: 2, 5: 4 }, CHAIN_N = 300;
const SEED_END = new Date(2026, 5, 20, 17, 0, 0).getTime();       // 3週間あそんだ状態を作るときの「最後の日」（いつ走らせても同じ結果になるように固定）
// 120問あそんだ子（ふつうの速さ・ときどきまちがえる）。ゲームと同じく、ふつうの問題と連鎖が混ざる
function played120(grade, seed) {
  const rng = mulberry32(seed), st = L.create(grade, { rng });
  let now = new Date(2026, 3, 6, 16, 0, 0).getTime(), n = 0, from = null, len = 0;
  for (let ses = 0; ses < 4; ses++) {
    L.startSession(st, now);
    for (let i = 0; i < 30; i++, n++) {
      const chain = i % 10 >= 4;
      let p = chain ? L.nextChain(st, { from, tier: i % 2 ? 'easy' : 'sure', maxKeys: CHAIN_KEYS[grade], maxMs: CHAIN_MAX_MS, rng, now }) : null;
      if (!p) { from = null; len = 0; p = L.next(st, { tier: ['core', 'easy', 'auto'][i % 3], rng, now }); }
      else { len++; from = len >= 6 ? null : p.answer.text; if (!from) len = 0; }
      const miss = rng() < 0.08, first = Math.round(p.targetMs * (0.9 + rng() * 0.5));
      L.report(st, p, { ms: first + 350 * (p.answer.keys.length - 1) + (miss ? 2500 : 0), firstKeyMs: first, misses: miss ? 1 : 0, now });
      now += 5000;
    }
    L.endSession(st, now);
    now += ses % 2 ? 86400000 : 3 * 3600000;
    from = null; len = 0;
  }
  return { st, now };
}
// 3週間あそんだ子（tools/seed-profile.js が作る あおい・ゆき）
function seeded3w(grade) {
  const warn0 = console.warn, log0 = console.log;
  let o;
  try { console.warn = () => {}; console.log = () => {}; o = require(path.join(__dirname, 'seed-profile.js')).build({ days: 21, end: SEED_END, seed: 20260401 }); }
  finally { console.warn = warn0; console.log = log0; }
  return { st: o.profiles[grade >= 5 ? 'yuki' : 'aoi'].learn, now: SEED_END + 86400000 };
}
function chainLine(c) {
  return c.start + ' ' + c.steps.map((x) => `${x.op}${x.operand}=${x.r}${x.light ? '~' : ''}`).join(' ') + (c.steps.length < CHAIN_GOAL ? '  [切れた]' : '');
}
function auditChainQuality() {
  console.log(`\n================ 2b. 連鎖の質（目標 ${CHAIN_GOAL} 手・1手の重さ ${CHAIN_MAX_MS}ms まで・${CHAIN_N} 本ずつ。~ はつなぎ／息つぎの手） ================`);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const rows = [];
  for (const grade of [2, 5]) for (const kind of ['まっさら', '120問後', '3週間後']) {
    let base;
    if (kind === 'まっさら') base = { st: L.create(grade, { rng: mulberry32(3 + grade) }), now: new Date(2026, 3, 6, 16, 0, 0).getTime() };
    else if (kind === '120問後') base = played120(grade, 40 + grade);
    else base = seeded3w(grade);
    L.startSession(base.st, base.now);
    const tag = `小${grade}・${kind}`, chains = [], errs = [];
    let steps = 0, cut = 0, revisit = 0, lightRun = 0, light = 0, maxStd = 0, maxStdAt = '', overKeys = 0, firstLight = 0, altern = 0, dec = 0, decade = 0;
    const ops = {}, skills = {};
    for (let n = 0; n < CHAIN_N; n++) {
      // ゲームは、連鎖をはじめに最後まで作る（先の手は、答えを聞く前に作る）。出した問題は使うので取り消さない
      const st = clone(base.st), rng = mulberry32(7000 + grade * 1000 + n);
      const c = { start: '', steps: [] }, seen = [];
      let from = null, prevLight = false;
      for (let k = 0; k < CHAIN_GOAL; k++) {
        const p = L.nextChain(st, { from, tier: k % 2 ? 'easy' : 'sure', maxKeys: CHAIN_KEYS[grade], maxMs: CHAIN_MAX_MS, rng, now: base.now });
        if (!p) break;
        const ch = p.chain, par = L.par(st, p), r = parseFloat(p.answer.text), lt = !!(ch.bridge || ch.light);
        if (!c.steps.length) { c.start = ch.from; seen.push(parseFloat(ch.from)); }
        if (from != null && ch.from !== from) errs.push(`from=${from} なのに ${ch.from} から始まった`);
        const e = recheck(p);
        if (e.length) errs.push(`${p.text} → ${p.answer.text}: ${e.join('/')}`);
        if (seen.includes(r)) revisit++;
        seen.push(r);
        if (lt && prevLight) lightRun++;
        if (lt && !c.steps.length) firstLight++;
        if (lt) light++;
        if (lt !== !!p.quick && lt) errs.push(`つなぎ／息つぎの手なのに quick でない: ${p.text}`);
        if (par.std > maxStd) { maxStd = par.std; maxStdAt = p.text; }
        if (p.answer.keys.length > CHAIN_KEYS[grade]) overKeys++;
        if (r % 1 !== 0) dec++;
        if (grade === 2 && parseFloat(ch.from) >= 11 && Math.floor(parseFloat(ch.from) / 10) === Math.floor(r / 10)) decade++;
        // 「×」と「−何十」の交互（× → −何十 → × → −何十）
        if (c.steps.length >= 3 && lt && c.steps[c.steps.length - 1].op === X && c.steps[c.steps.length - 2].light && c.steps[c.steps.length - 3].op === X) altern++;
        ops[ch.op] = (ops[ch.op] || 0) + 1; skills[p.skill] = (skills[p.skill] || 0) + 1;
        c.steps.push({ op: ch.op, operand: ch.operand, r: p.answer.text, light: lt, skill: p.skill, std: par.std });
        prevLight = lt; from = p.answer.text; steps++;
      }
      if (c.steps.length < CHAIN_GOAL) cut++;
      chains.push(c);
    }
    const avg = steps / CHAIN_N;
    rows.push({ tag, avg, cut: cut / CHAIN_N, revisit, lightRun, light: light / (steps || 1), maxStd, maxStdAt, dec: dec / (steps || 1) });
    const opStr = [P, M, X, D].map((o) => `${o}${pct((ops[o] || 0) / (steps || 1))}`).join(' ');
    const topSkill = Object.entries(skills).sort((x, y) => y[1] - x[1]).slice(0, 5).map((x) => `${x[0]} ${pct(x[1] / steps)}`).join(', ');
    console.log(`  [${tag}] 演算 ${opStr}  小数の手 ${pct(dec / (steps || 1))}  スキル ${Object.keys(skills).length}種（${topSkill}）`);
    if (errs.length) NG(`[${tag}] ${errs.length} 件: ${errs.slice(0, 4).join(' ｜ ')}`);
    if (cut / CHAIN_N >= 0.1) NG(`[${tag}] ${CHAIN_GOAL} 手に届かず切れた連鎖が ${pct(cut / CHAIN_N)}（10% 未満にする）`);
    if (revisit) NG(`[${tag}] 通った数にもどった ${revisit} 回`);
    if (lightRun) NG(`[${tag}] つなぎ／息つぎの手が続いた ${lightRun} 回`);
    if (firstLight) NG(`[${tag}] 連鎖の1手目がつなぎ／息つぎ ${firstLight} 回`);
    if (light / (steps || 1) > 0.25) NG(`[${tag}] つなぎ／息つぎの手が ${pct(light / steps)}（25% 以下にする）`);
    if (maxStd > CHAIN_MAX_MS) NG(`[${tag}] 1手の重さが上限をこえた（${maxStd}ms「${maxStdAt}」）`);
    if (overKeys) NG(`[${tag}] maxKeys をこえた答え ${overKeys} 回`);
    if (altern) NG(`[${tag}] 「×」と「−何十」の交互 ${altern} 回`);
    if (grade === 2 && decade / (steps || 1) > 0.2) WARN(`[${tag}] 同じ十の位の中の手が多い（${pct(decade / steps)}）`);
    if (N_CHAINS) { console.log(`  ---- ${tag} の連鎖 ${Math.min(N_CHAINS, chains.length)} 本`); chains.slice(0, N_CHAINS).forEach((c, i) => console.log(`   ${String(i + 1).padStart(3)}. ${chainLine(c)}`)); }
  }
  console.log('\n  条件            平均の長さ  6手に届かず切れた  通った数にもどった  つなぎ／息つぎの連続  つなぎ／息つぎの割合  1手の重さ(std)の最大');
  for (const r of rows) {
    console.log(`  ${(r.tag + '　　　　').slice(0, 9)}     ${r.avg.toFixed(2).padStart(6)}      ${pct(r.cut).padStart(8)}        ${String(r.revisit).padStart(6)} 回          ${String(r.lightRun).padStart(6)} 回            ${pct(r.light).padStart(8)}        ${String(r.maxStd).padStart(6)}ms（${r.maxStdAt}）`);
  }
}

// ============================================================ 3. 状態の頑健さ
function auditRobust() {
  console.log('\n================ 3. 状態の頑健さ ================');
  const T0 = new Date(2026, 3, 6, 16, 0, 0).getTime(), DAY = 86400000;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  function play(st, rng, now, n, opt) {
    opt = opt || {};
    for (let i = 0; i < n; i++) {
      const p = L.next(st, { tier: opt.tier || 'auto', rng, now });
      if (!p) continue;
      const first = Math.round(p.targetMs * (opt.f || 1.1));
      const miss = rng() < (opt.miss == null ? 0.12 : opt.miss);
      L.report(st, p, { ms: first + 400 * (p.answer.keys.length - 1) + (miss ? 3000 : 0), firstKeyMs: first, misses: miss ? (rng() < 0.4 ? 2 : 1) : 0, revealed: false, now });
      now += 5000;
    }
    return now;
  }
  const tryIt = (name, fn) => { try { const r = fn(); if (r !== true) NG(`${name}: ${r}`); else OK(name); } catch (e) { NG(`${name}: 例外 ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`); } };

  // ---- 大きさ：よくまちがえる子が 1日200問 × 120日
  tryIt('大きさ：よくまちがえる子が 1日200問 × 120日 あそんでも 150KB 以下', () => {
    let worst = 0;
    for (const grade of [2, 5]) {
      const rng = mulberry32(11 + grade), st = L.create(grade, { rng });
      let now = T0;
      for (let d = 0; d < 120; d++) {
        L.startSession(st, now);
        play(st, rng, now, 200, { miss: 0.3, f: 1.6 });
        L.endSession(st, now + 200 * 5000);
        if (d % 7 === 0) for (const dr of L.drillsFor(grade)) L.reportDrill(st, dr.id, { ms: 60000 + rng() * 20000, misses: 1, now });
        now += DAY;
      }
      const size = JSON.stringify(st).length;
      worst = Math.max(worst, size);
      if (st.srs.length > 300) return `SRS が ${st.srs.length} 項目`;
      if (Object.keys(st.days).length > 60) return `days が ${Object.keys(st.days).length} 日ぶん`;
    }
    console.log(`      いちばん大きい状態 ${(worst / 1024).toFixed(1)}KB`);
    return worst <= 150 * 1024 ? true : `${(worst / 1024).toFixed(1)}KB`;
  });

  // ---- JSON 往復：保存して読み直しても、つづきが同じ
  tryIt('JSON 往復：途中で保存→読み込みしても、つづきの出題と記録がまったく同じ', () => {
    for (const grade of [2, 5]) {
      const rng0 = mulberry32(5), st = L.create(grade, { rng: rng0 });
      let now = play(st, rng0, T0, 150);
      const a = clone(st), b = L.migrate(JSON.parse(JSON.stringify(st)), grade);
      const ra = mulberry32(99), rb = mulberry32(99);
      for (let i = 0; i < 200; i++) {
        const tier = ['auto', 'easy', 'core', 'review', 'hard', 'sure'][i % 6];
        const pa = L.next(a, { tier, rng: ra, now }), pb = L.next(b, { tier, rng: rb, now });
        if ((pa && pa.key) !== (pb && pb.key)) return `小${grade} ${i}問目で分かれた（${pa && pa.key} / ${pb && pb.key}）`;
        if (!pa) continue;
        const r = { ms: 3000 + (i % 7) * 500, firstKeyMs: 2500, misses: i % 9 === 0 ? 1 : 0, now };
        const xa = JSON.stringify(L.report(a, pa, r)), xb = JSON.stringify(L.report(b, pb, r));
        if (xa !== xb) return `小${grade} ${i}問目の report の結果がちがう`;
        now += 4000;
      }
      if (JSON.stringify(a) !== JSON.stringify(b)) return `小${grade} 最後の状態がちがう`;
    }
    return true;
  });

  // ---- migrate：こわれた・古い・足りない状態
  tryIt('migrate：こわれた状態・古い状態・足りない状態でも、遊べる状態になる', () => {
    const rng = mulberry32(8), full = L.create(2, { rng });
    play(full, rng, T0, 120);
    const cases = {
      'null': null, '文字列': 'こわれた', '数': 42, '配列': [], '空': {}, 'skills だけ': { skills: {} },
      'skills が配列': { skills: [] }, 'grade が変': Object.assign(clone(full), { grade: 9 }), 'grade が文字': Object.assign(clone(full), { grade: '2' }),
      'srs が文字列': Object.assign(clone(full), { srs: 'x' }), 'srs にゴミ': Object.assign(clone(full), { srs: [null, 1, 'a', {}, { k: 5, s: 'mul_7' }, { k: '7×8', s: 'なし' }, { k: '7' + X + '8', s: 'mul_7', b: 'x' }, { k: '7' + X + '9', s: 'mul_7', b: 99 }, { k: '7' + X + '7', s: 'mul_7' }] }),
      '知らないスキル': Object.assign(clone(full), { skills: Object.assign(clone(full.skills), { むかしのスキル: { n: 3 }, mul_7: null, mul_8: 'x', mul_9: { n: 'たくさん', acc: 'x', recent: 'y', stars: 7 } }) }),
      'keyMs が変': Object.assign(clone(full), { keyMs: -5 }), 'days が配列': Object.assign(clone(full), { days: [1, 2] }), 'facts がない': (() => { const c = clone(full); delete c.facts; delete c.recent; delete c.hist; delete c.tot; delete c.sk; delete c.td; return c; })(),
      'pl が変': Object.assign(clone(full), { pl: 'x' }), 'pl.res がない': Object.assign(clone(full), { pl: {} }), 'run が変': Object.assign(clone(full), { run: 5, ch: 'x', ls: 3, out: null, lr: 7 }),
      '数が NaN': Object.assign(clone(full), { seq: null, sess: 'a', sc: null, sr: 'b', rs: null, lastT: 'きのう' }),
      'days の中身が変': Object.assign(clone(full), { days: { '2026-04-06': 'x', '2026-04-07': [1], 'へん': null } }),
      'dr が変': Object.assign(clone(full), { dr: { kuku_7: 'x', kuku_8: { best: 'a' }, kuku_9: { best: 3000, h: 'x' } }, cl: [1, 'a', null], ml: [] }),
      '古い版（最小）': { v: 0, grade: 5, skills: { mul_mix_5: { n: 10, acc: 0.9 } } },
    };
    for (const name in cases) {
      for (const grade of [2, 5]) {
        let st;
        try {
          st = L.migrate(cases[name] && typeof cases[name] === 'object' ? clone(cases[name]) : cases[name], grade);
          const r = mulberry32(3);
          let now = T0 + 5 * DAY;
          L.startSession(st, now);
          for (let i = 0; i < 60; i++) {
            const tier = ['auto', 'easy', 'core', 'review', 'hard', 'sure'][i % 6];
            const p = i % 5 === 4 ? L.nextChain(st, { from: null, tier: 'easy', rng: r, now }) : L.next(st, { tier, rng: r, now });
            if (!p) continue;
            L.par(st, p);
            L.report(st, p, { ms: 3000, firstKeyMs: 2000, misses: i % 4 === 0 ? 1 : 0, now });
            now += 4000;
          }
          L.peekDue(st, now); const sm = L.summary(st, now); L.endSession(st, now);
          for (const dr of L.drillsFor(st.grade)) { L.drill(st, dr.id, r); L.reportDrill(st, dr.id, { ms: 50000, misses: 0, now }); }
          JSON.stringify(sm);
          const s2 = JSON.stringify(st);
          if (/NaN|undefined/.test(s2.replace(/"[^"]*"/g, '""'))) return `「${name}」小${grade}: 状態に NaN`;
          if (/:null/.test(JSON.stringify([st.seq, st.sess, st.keyMs, st.sc, st.sr, st.rs]))) return `「${name}」小${grade}: 数が null`;
          for (const v of [st.seq, st.sess, st.keyMs, st.sc, st.sr, st.rs]) if (typeof v !== 'number' || !isFinite(v)) return `「${name}」小${grade}: 数でない値 ${v}`;
          if (st.grade !== 2 && st.grade !== 5) return `「${name}」: grade が ${st.grade}`;
        } catch (e) { return `「${name}」小${grade}: 例外 ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`; }
      }
    }
    return true;
  });

  // ---- report に変な値
  tryIt('report：ms が null / NaN / 負 / 0、firstKeyMs が ms より大きい、result なし、知らない問題 でもこわれない', () => {
    const rng = mulberry32(2), st = L.create(2, { rng });
    let now = play(st, rng, T0, 60);
    const weird = [{ ms: null }, { ms: NaN }, { ms: -500 }, { ms: 0, firstKeyMs: 0 }, { ms: 20 }, { ms: 1000, firstKeyMs: 9000 }, undefined, null, {}, { ms: '3000' }, { ms: Infinity }, { ms: 3000, misses: -3 }, { ms: 3000, misses: 'たくさん' },
      { ms: 3000, firstKeyMs: NaN }, { ms: 3000, firstKeyMs: -1 }, { ms: 1e12 }, { ms: 3000, now: NaN }, { ms: 3000, now: 'いま' }, { ms: 3000, wrong: 'x' }, { ms: 2, firstKeyMs: 1, misses: 0 }];
    for (const w of weird) {
      const p = L.next(st, { tier: 'core', rng, now });
      const before = JSON.stringify(st.skills[p.skill]);
      const r = L.report(st, p, w && typeof w === 'object' ? Object.assign({ now }, w) : w);
      const s = st.skills[p.skill];
      if (!r || typeof r !== 'object') return `戻り値がない（${JSON.stringify(w)}）`;
      for (const k of ['ms', 'acc', 'best', 'mL', 'n', 'c']) if (typeof s[k] !== 'number' || !isFinite(s[k]) || s[k] < 0) return `${JSON.stringify(w)} のあと skills.${k} = ${s[k]}（前 ${before}）`;
      if (s.recent.some((x) => typeof x !== 'number' || !isFinite(x) || x < 0)) return `${JSON.stringify(w)} のあと recent に変な値`;
      if (w && (w.ms === null || (typeof w.ms === 'number' && (isNaN(w.ms) || w.ms < 0))) && r.rank !== null) return `時間がないのにランクが付いた ${JSON.stringify(w)}`;
      if (w && typeof w.ms === 'number' && w.ms >= 0 && w.ms < 150 && (r.rank !== null || r.pb)) return `人には出せない速さ（${w.ms}ms）にランクや自己ベストが付いた`;
      if (typeof st.keyMs !== 'number' || !isFinite(st.keyMs) || st.keyMs < 100 || st.keyMs > 1500) return `keyMs = ${st.keyMs}`;
      if (!isFinite(st.lastT)) return `lastT = ${st.lastT}（${JSON.stringify(w)}）`;
      now += 3000;
    }
    L.report(st, null, { ms: 1000 }); L.report(st, {}, { ms: 1000 }); L.report(st, { skill: 'ない', key: 'x' }, { ms: 1000 }); L.report(st, { skill: 'mul_7', key: '7' + X + '8' }, { ms: 1000, firstKeyMs: 500, now });
    L.par(st, null); L.par(st, {}); L.par(st, { skill: 'ない' });
    if (/NaN|undefined/.test(JSON.stringify(st).replace(/"[^"]*"/g, '""')) || JSON.stringify(st).includes('null,null')) return '状態に NaN / null がまざった';
    const sm = L.summary(st, now);
    if (sm.skills.some((x) => x.ms != null && !(x.ms >= 0))) return 'summary に変な ms';
    return true;
  });

  // ---- 時計の巻き戻し・進めすぎ
  tryIt('時計：10日遊ぶ → 時計を7日もどす → 元にもどす。こわれず、復習も新しい問題も出つづける', () => {
    for (const grade of [2, 5]) {
      const rng = mulberry32(21 + grade), st = L.create(grade, { rng });
      let now = T0;
      for (let d = 0; d < 10; d++) { L.startSession(st, now); play(st, rng, now, 60); L.endSession(st, now + 300000); now += DAY; }
      const n0 = st.tot.n, back = now - 7 * DAY;
      L.startSession(st, back);
      const t1 = play(st, rng, back, 60);
      L.endSession(st, t1);
      if (st.tot.n !== n0 + 60) return `小${grade}: もどした日に記録されない`;
      const sm = L.summary(st, t1);
      if (!(sm.totals.streak >= 0) || !isFinite(sm.due)) return `小${grade}: summary がこわれた`;
      L.startSession(st, now);
      const due = L.peekDue(st, now);
      const t2 = play(st, rng, now, 60);
      L.endSession(st, t2);
      if (st.tot.n !== n0 + 120) return `小${grade}: 元にもどしたあと記録されない`;
      if (!(due >= 0)) return `小${grade}: peekDue = ${due}`;
      if (/NaN/.test(JSON.stringify(st))) return `小${grade}: NaN`;
    }
    return true;
  });
  tryIt('時計：まちがって4年先の日付で1回遊んでも、もどしたあと復習が何年も止まったり、セッションが始まらなくなったりしない', () => {
    for (const grade of [2, 5]) {
      const rng = mulberry32(41 + grade), st = L.create(grade, { rng });
      let now = T0;
      for (let d = 0; d < 6; d++) { L.startSession(st, now); play(st, rng, now, 60, { miss: 0.25 }); L.endSession(st, now + 300000); now += DAY; }
      const far = now + 4 * 365 * DAY;
      L.startSession(st, far); play(st, rng, far, 60, { miss: 0.25 }); L.endSession(st, far + 300000);
      // 正しい時計にもどって3週間
      let reviewed = 0, lateMax = 0;
      for (let d = 0; d < 21; d++) {
        L.startSession(st, now);
        for (let i = 0; i < 60; i++) {
          const p = L.next(st, { tier: 'auto', rng, now });
          if (p.review) reviewed++;
          L.report(st, p, { ms: 3000, firstKeyMs: 2500, misses: 0, now });
          now += 4000;
        }
        L.endSession(st, now);
        now += DAY - 60 * 4000;
      }
      for (const it of st.srs) {
        if (it.d && it.d > now + 17 * DAY) lateMax = Math.max(lateMax, Math.round((it.d - now) / DAY));
        if (it.t && it.t > now + DAY) return `小${grade}: 未来の時刻のままの項目 ${it.k}`;
      }
      if (lateMax) return `小${grade}: 期限が ${lateMax} 日先のままの復習がある（もどした時計では出てこない）`;
      if (!reviewed) return `小${grade}: もどしたあと復習が1回も出ない`;
      if (st.lastT > now + DAY) return `小${grade}: lastT が未来のまま`;
      const sm = L.summary(st, now);
      if (sm.days.some((x) => x.date > L._.dayStr(now + DAY))) return `小${grade}: 成長ノートに未来の日付 ${sm.days[sm.days.length - 1].date} がのこる`;
    }
    return true;
  });

  // ---- 学年の切り替え（おためし）
  tryIt('学年の切り替え：小5で遊んだあと小2にしても、小5の問題（分数・小数）が復習や連鎖で出てこない', () => {
    const rng = mulberry32(77), st = L.create(5, { rng });
    let now = T0;
    for (let d = 0; d < 4; d++) { L.startSession(st, now); play(st, rng, now, 80, { miss: 0.3 }); L.endSession(st, now + 400000); now += DAY; }
    const n5 = st.srs.length;
    L.setGrade(st, 2);
    const ids2 = new Set(L.skillsFor(2).map((s) => s.id));
    let out = 0, total = 0, sym = 0;
    for (let d = 0; d < 6; d++) {
      L.startSession(st, now);
      for (let i = 0; i < 80; i++) {
        const tier = ['auto', 'review', 'core', 'easy', 'hard', 'sure'][i % 6];
        const p = i % 7 === 6 ? L.nextChain(st, { from: null, tier: 'easy', rng, now }) : L.next(st, { tier, rng, now });
        if (!p) continue;
        total++;
        if (!ids2.has(p.skill)) out++;
        if (p.symbols.length) sym++;
        L.report(st, p, { ms: 3000, firstKeyMs: 2500, misses: rng() < 0.2 ? 2 : 0, revealed: false, now });
        now += 4000;
      }
      L.endSession(st, now);
      now += DAY - 320000;
    }
    if (out || sym) return `小2に切り替えたのに、小5のスキルの問題が ${out} 回・記号キーのいる問題が ${sym} 回出た（${total} 問中。SRS に小5の項目 ${n5}）`;
    if (L.peekDue(st, now) > 0) {
      const p = L.next(st, { tier: 'review', rng, now });
      if (p && !ids2.has(p.skill)) return 'peekDue が小5の復習を数えている';
    }
    // もう一度 小5 にもどすと、小5の復習がのこっている
    L.setGrade(st, 5);
    L.startSession(st, now + DAY);
    if (!st.srs.some((it) => !ids2.has(it.s))) return '小5にもどしたら、小5の復習が消えていた';
    const sm = L.summary(st, now + DAY);
    if (sm.grade !== 5) return 'summary.grade';
    return true;
  });
}

// ============================================================ 4. 仕上げの決まり（docs/spec-final.md 2〜5章）。3週間あそんだ子・はじめての子で、1つずつ
function auditFinal() {
  console.log('\n================ 4. 仕上げの決まり（3週間あそんだ あおい・ゆき と、はじめての友だち） ================');
  const clone = (o) => JSON.parse(JSON.stringify(o)), DAY = 86400000, S = L._.SET;
  const it = (name, f) => { let r; try { r = f(); } catch (e) { r = '例外 ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | '); } if (r === true) OK(name); else NG(`${name}: ${r}`); };
  const kids = { 2: seeded3w(2), 5: seeded3w(5) };
  // 1回ぶん遊ぶ（A ＝ 役つき 30 問・B ＝ wide の連鎖 45 問）
  function play(st, rng, now, pat, f, missP) {
    const out = []; let from = null; L.startSession(st, now);
    for (let i = 0; i < (pat === 'A' ? 30 : 45); i++) {
      let p = null, link = false; const a = { rng, now };
      if (pat === 'A') p = L.next(st, Object.assign(a, i === 0 ? { role: 'first' } : i < 9 ? { tier: 'easy' } : i < 12 ? { role: 'duel' } : i < 18 ? { role: 'rush' } : i === 29 ? { role: 'finish' } : i % 5 === 4 ? { role: 'calm' } : { tier: 'easy' }));
      else { if (i) { p = L.nextChain(st, Object.assign(a, { from, wide: true, maxKeys: st.grade >= 5 ? 5 : 3 }, i % 7 === 6 ? { role: 'calm' } : { tier: 'easy' })); link = !!p; } if (!p) p = L.next(st, i ? { tier: 'easy', rng, now } : { role: 'first', rng, now }); }
      const miss = rng() < missP ? 1 : 0, first = Math.round(p.targetMs * f * (0.7 + 0.6 * rng())), rep = L.report(st, p, { ms: first + st.keyMs * (p.answer.keys.length - 1) + miss * 2500, firstKeyMs: first, misses: miss, help: miss, now });
      out.push({ p, rep, link, from }); from = p.answer.text; now += first + 3000;
    }
    L.endSession(st, now); return { out, now };
  }
  function days(grade, seed, f, missP, n, base) {
    const rng = mulberry32(seed), st = base || clone(kids[grade].st), plays = []; let now = kids[grade].now;
    for (let d = 0; d < n; d++) for (let k = 0; k < 3; k++) { const r = play(st, rng, now + d * DAY + k * 1500000, (d + k) % 2 ? 'B' : 'A', f, missP); plays.push({ d, k, pat: (d + k) % 2 ? 'B' : 'A', out: r.out }); }
    return { st, plays, now: now + n * DAY };
  }
  const R = { 2: days(2, 11, 0.9, 0.1, 8), 5: days(5, 12, 0.9, 0.1, 8) }, slow = { 2: days(2, 13, 1.8, 0.12, 6), 5: days(5, 14, 1.7, 0.12, 6) };
  const all = (o) => o.plays.reduce((a, x) => a.concat(x.out), []), share = (o, g, pat) => { const a = o.plays.filter((x) => !pat || x.pat === pat).reduce((b, x) => b.concat(x.out), []); return a.filter((x) => S[g][x.p.skill]).length / a.length; };
  it('遊びの中で出た問題（連鎖・役・復習・類題）も、ぜんぶ検算が合い、途中の1手があって 答えを書いていない', () => {
    let n = 0; for (const o of [R[2], R[5], slow[2], slow[5]]) for (const x of all(o)) { n++; const e = recheck(x.p).concat(recheckStep(x.p)); if (e.length) return `${x.p.text}：${e.join(' / ')}`; if (x.link && x.p.chain.from !== String(x.from)) return `くさりの先頭が前の答えでない（${x.from} → ${x.p.text}）`; }
    console.log(`      ${n} 問`); return true;
  });
  it('小5：基礎は 15% まで（ゆっくりな子 35%）・分数は1回3問以上・受験の型が半分以上', () => {
    const e = []; for (const [n, o, cap] of [['ゆき', R[5], 0.15], ['ゆっくり', slow[5], 0.35]]) for (const pat of ['A', 'B']) { const b = share(o, 'base', pat), x = share(o, 'frac', pat) + share(o, 'kufu', pat), low = o.plays.filter((q) => q.pat === pat && q.out.filter((y) => S.frac[y.p.skill]).length < 3).length; if (b > cap || x < 0.5 || low > 1) e.push(`${n}${pat} 基礎${pct(b)} 受験の型${pct(x)} 分数3問未満 ${low}回`); } return e.length ? e.join('、') : true;
  });
  it('小2：10 をまたぐ計算が3問に1問・無い2けたは2割まで・筆算級のひき算は1回1問（それが弱点の子は2問）まで・一騎打ち／とどめ／流星に出ない', () => {
    const e = []; for (const [n, o] of [['あおい', R[2]], ['ゆっくり', slow[2]]]) for (const pat of ['A', 'B']) { if (share(o, 'cross', pat) < 0.29 || share(o, 'nc', pat) > 0.21) e.push(`${n}${pat} またぐ${pct(share(o, 'cross', pat))} なし${pct(share(o, 'nc', pat))}`); }
    let two = 0; for (const q of slow[2].plays) { const h = q.out.filter((y) => S.hard2[y.p.skill]); if (h.length > 2) e.push(`筆算級が1回に${h.length}問`); else if (h.length > 1 && !h.some((y) => y.p.weak === y.p.skill)) two++; }
    if (two > 1) e.push(`筆算級が2問の回が${two}回`);      // ふだん6秒を切った子には、もう「筆算級」の枠を使わない（エンジンの決まり）ので、1回は見のがす
         // 第8版：弱点の上3つに入っている子は、弱点枠のぶん 2問まで（problem.weak の印が付く）
    for (const o of [R[2], slow[2]]) for (const x of all(o)) if (S.hard2[x.p.skill] && ['first', 'rush', 'duel', 'finish'].includes(x.p.role)) e.push('筆算級が ' + x.p.role + ' に出た'); return e.length ? e.join('、') : true;
  });
  it('同じ回での出し直しは、あいだに8問以上。同じ式は1日2回まで（まちがえた覚える型は3回）', () => {
    let near = 0, over = 0, n = 0; for (const o of [R[2], R[5], slow[2], slow[5]]) { let day = -1, c = {}, m = {}; for (const q of o.plays) { if (q.d !== day) { day = q.d; c = {}; m = {}; } const at = {}; q.out.forEach((x, i) => { const p = x.p, src = p.kin || p.key; if (at[src] !== undefined && (p.review || p.key === src)) { n++; if (i - at[src] - 1 < 8) near++; delete at[src]; } if (!(p.chain && (p.chain.light || p.chain.bridge))) { c[p.key] = (c[p.key] || 0) + 1; if (c[p.key] > (m[p.key] && p.recall ? 3 : 2)) over++; } if (!x.rep.firstTry) { at[src] = i; m[p.key] = 1; } }); } }
    console.log(`      出し直し ${n} 回・近すぎ ${near}・こえた式 ${over}`); return near === 0 && over <= 3 ? true : `近すぎ ${near}・こえた式 ${over}`;
  });
  it('手順の型の復習は類題（数字ちがい・同じ型）・打ちすべりと 遅かっただけの かんたんな式は 復習に入らない', () => {
    for (const o of [R[2], R[5]]) for (const x of all(o)) if (x.p.review && !x.p.recall && !x.p.kin) return `${x.p.text} が同じ式のまま`; else if (x.p.kin && (x.p.kin === x.p.key || (x.p.review && !x.p.review.of))) return `${x.p.text} の kin / of がおかしい`;
    for (const g of [2, 5]) { const st = clone(R[g].st), p = L.problemFromKey(g === 2 ? 'sub_10' : 'mul_mix_5', g === 2 ? `6${M}5` : `7${X}8`); st.srs = []; L.startSession(st, R[g].now); for (let i = 0; i < 5; i++) L.report(st, p, { ms: 14000, firstKeyMs: 13500, misses: 0, help: 0, now: R[g].now + i * 20000 }); L.report(st, p, { ms: 2500, firstKeyMs: 1200, misses: 1, quickFix: true, help: 0, now: R[g].now + 200000 }); if (st.srs.length) return `小${g} ${p.text} が復習に入った`; } return true;
  });
  it('ほめ言葉：10 の言葉だけ・秒を出すのは best と swift だけ・6×3 に 2.6秒／5+1 は神速にならない', () => {
    const c = {}; for (const o of [R[2], R[5], slow[2], slow[5]]) for (const x of all(o)) { c[x.rep.word] = (c[x.rep.word] || 0) + 1; if (x.rep.showSec !== (x.rep.word === 'best' || x.rep.word === 'swift')) return 'showSec がちがう'; if (x.rep.word === 'swift' && S.light[x.p.skill]) return `${x.p.text} が神速`; }
    if (Object.keys(c).some((w) => !['best', 'swift', 'fast', 'again', 'kin', 'fixed', 'hint', 'deep', 'ok', 'copy'].includes(w))) return JSON.stringify(c); const w = L.report(clone(R[5].st), L.problemFromKey('mul_mix_5', `6${X}3`), { ms: 2600, firstKeyMs: 2200, misses: 0, help: 0, now: R[5].now }).word; if (w === 'swift') return '6×3 に 2.6秒が神速'; console.log('      ' + JSON.stringify(c)); return true;
  });
  it('★は正確さだけ・弱点の一覧は ノートと同じ数・空なら全部が 90% 以上', () => {
    for (const o of [R[2], R[5], slow[2], slow[5]]) { const sm = L.summary(o.st, o.now); for (const s of sm.skills) { const rv = o.st.skills[s.id].rv || '', k = rv.split('1').length - 1, w = sm.weakSkills.find((x) => x.id === s.id); if (s.recent.n !== rv.length || s.recent.ok !== k) return `${s.id} の recent がちがう`; if (!!w !== (rv.length > 0 && k / rv.length < 0.9)) return `${s.id}（${k}/${rv.length}）と弱点の一覧が食いちがう`; if (w && (w.n !== rv.length || w.ok !== k || w.miss !== rv.length - k)) return `${s.id} の弱点の数がちがう`; if (rv.length >= 8 && k / rv.length >= 0.9 && !s.stars) return `${s.id} ${k}/${rv.length} なのに★なし`; if (s.bolt && !s.stars) return `${s.id} ★なしに ⚡`; if (s.polish !== (s.stars > 0 && rv.length >= 8 && k / rv.length < 0.9)) return `${s.id} みがき直し`; } } return true;
  });
  it('特訓：1問目から選んだ計算・7割以上。役は null を返さない。先取り「切」なら出ない', () => {
    const rng = mulberry32(5); for (const [g, ids] of [[5, ['pi_mul']], [5, ['frac_easy', 'frac_add_diff', 'frac_sub_diff', 'frac_mul']], [5, ['trick_25', 'trick_dist']], [2, ['mul_7', 'mul_8']]]) { const st = clone(kids[g].st); L.startSession(st, kids[g].now); let hit = 0; for (let i = 0; i < 15; i++) { const p = L.next(st, { focus: ids, rng, now: kids[g].now }); if (ids.includes(p.skill)) hit++; else if (!i) return `${ids[0]} の1問目が ${p.skill}`; L.report(st, p, { ms: p.targetMs, firstKeyMs: p.targetMs, misses: 0, help: 0, now: kids[g].now }); } if (hit < 11) return `${ids[0]} が ${hit}/15`; }
    for (const g of [2, 5]) for (const role of L.ROLES) for (let i = 0; i < 40; i++) { const p = L.next(clone(kids[g].st), { role, rng, now: kids[g].now }); if (!p || p.role !== role) return `小${g} ${role}`; }
    const st = clone(kids[2].st); L.setAhead(st, 'off'); for (const x of all(days(2, 15, 0.9, 0.05, 2, st))) if (L.skill(x.p.skill).group === 'g2_ahead') return `「切」なのに ${x.p.text}`; return true;
  });
  it('おためし（1・2年／3・4年／5・6年）：はじめの3問が速く正しければ すぐ上へ・3・4年に1年生の計算が続かない', () => {
    for (const b of L.BANDS) { const rng = mulberry32(21), st = L.trial(b.id, { rng }), now = kids[2].now; let up = false, light = 0; L.startSession(st, now); for (let i = 0; i < 30; i++) { const p = L.next(st, { tier: 'easy', rng, now }), r = L.report(st, p, { ms: p.targetMs * 0.6 + 400 * (p.answer.keys.length - 1), firstKeyMs: p.targetMs * 0.6, misses: 0, help: 0, now }); if (i < 3 && r.jumped) up = true; if (S.light[p.skill]) light++; } if (!up) return `${b.id} が上がらない`; if (b.id === '34' && light > 4) return `3・4年に 10までの計算が ${light}/30`; } return true;
  });
}

// ============================================================
if (!ONLY || ONLY === 'final') auditFinal();
if (!ONLY || ONLY === 'gen') auditGenerators();
if (!ONLY || ONLY === 'chain') { auditChain(); auditChainQuality(); }
if (!ONLY || ONLY === 'robust') auditRobust();
console.log(`\n${bad ? '× が ' + bad + ' 件' : '× なし'}、△ が ${warn} 件`);
if (bad) process.exitCode = 1;
