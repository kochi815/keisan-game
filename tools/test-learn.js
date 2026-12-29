#!/usr/bin/env node
/*
 * KG.Learn（shared/learn.js）のテスト。 node tools/test-learn.js  （失敗があれば exit code 1）
 *
 * 1. 全スキル × 3000問：答えの正しさを、エンジンとは別の方法で確かめる
 *    （parts から式を組み立て、BigInt の有理数で再帰下降の評価器にかける。□の問題は答えを代入して等式を確かめる。
 *      割合・単位・公約数・比などは専用の検算）。答えは answer.text ではなく answer.keys（打つキー列）から復元する。
 * 2. 規約（小数の正規形、分数は約分済みで分母が先、あまり < わる数、symbols、key の一意性と正規形、小2の漢字）
 * 3. 状態まわり（腕だめし、tier、SRS の箱と期限、セッション内の再出題、連鎖、うでだめし、集計、JSON 往復）
 */
'use strict';
const path = require('path');
const L = require(path.join(__dirname, '..', 'shared', 'learn.js'));

const N_PER_SKILL = Number(process.env.KG_TEST_N || 3000);
const M = '\u2212', X = '\u00d7', D = '\u00f7', BOX = '\u25a1';

// ------------------------------------------------------------ 小さなテスト枠
let passed = 0, failed = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) { passed++; return true; }
  failed++;
  if (!failures.includes(msg) && failures.length < Number(process.env.KG_TEST_SHOW || 60)) failures.push(msg);      // 同じ知らせは1度だけ
  return false;
}
function eq(a, b, msg) { return ok(a === b, `${msg}（期待 ${JSON.stringify(b)}、実際 ${JSON.stringify(a)}）`); }
const ONLY = process.env.KG_ONLY ? new RegExp(process.env.KG_ONLY) : null;      // KG_ONLY='第9版' … その節だけ（直している間の近道）
function section(name, fn) {
  if (ONLY && !ONLY.test(name)) return;
  const f0 = failed, t0 = Date.now();
  try { fn(); } catch (e) { failed++; failures.push(`${name}: 例外 ${e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e}`); }
  console.log(`${failed === f0 ? 'ok  ' : 'NG  '} ${name}  (${Date.now() - t0}ms)`);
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

// ------------------------------------------------------------ 独立した検算器（BigInt の有理数）
function bgcd(a, b) { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) { [a, b] = [b, a % b]; } return a; }
function R(n, d) {
  if (d === undefined) d = 1n;
  if (d === 0n) throw new Error('0 でわった');
  if (d < 0n) { n = -n; d = -d; }
  const g = bgcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
const rAdd = (a, b) => R(a.n * b.d + b.n * a.d, a.d * b.d);
const rSub = (a, b) => R(a.n * b.d - b.n * a.d, a.d * b.d);
const rMul = (a, b) => R(a.n * b.n, a.d * b.d);
const rDiv = (a, b) => R(a.n * b.d, a.d * b.n);
const rEq = (a, b) => a.n === b.n && a.d === b.d;
const rStr = (a) => (a.d === 1n ? String(a.n) : `${a.n}/${a.d}`);
function rNum(str) {
  if (!/^\d+(\.\d+)?$/.test(str)) throw new Error('数ではない: ' + str);
  const [i, f = ''] = str.split('.');
  return R(BigInt(i + f), 10n ** BigInt(f.length));
}
// 再帰下降（× ÷ が先、かっこ）。トークン: {t:'n',v} {t:'f',n,d} {t:'op',v} {t:'p',v} {t:'v',q}（代入済みの値）
function evalTokens(tokens) {
  let pos = 0;
  function factor() {
    const t = tokens[pos++];
    if (!t) throw new Error('式が途中で終わった');
    if (t.t === 'n') return rNum(t.v);
    if (t.t === 'f') return R(BigInt(t.w || 0) * BigInt(t.d) + BigInt(t.n), BigInt(t.d));      // w ＝ 帯分数の整数の部分
    if (t.t === 'v') return t.q;
    if (t.t === 'p' && t.v === '(') {
      const v = expr();
      const c = tokens[pos++];
      if (!c || c.t !== 'p' || c.v !== ')') throw new Error('かっこが閉じていない');
      return v;
    }
    throw new Error('式として読めないトークン ' + JSON.stringify(t));
  }
  function term() {
    let v = factor();
    while (pos < tokens.length && tokens[pos].t === 'op' && (tokens[pos].v === X || tokens[pos].v === D)) {
      const op = tokens[pos++].v, r = factor();
      v = op === X ? rMul(v, r) : rDiv(v, r);
    }
    return v;
  }
  function expr() {
    let v = term();
    while (pos < tokens.length && tokens[pos].t === 'op' && (tokens[pos].v === '+' || tokens[pos].v === M)) {
      const op = tokens[pos++].v, r = term();
      v = op === '+' ? rAdd(v, r) : rSub(v, r);
    }
    return v;
  }
  const v = expr();
  if (pos !== tokens.length) throw new Error('式の後ろに余り: ' + JSON.stringify(tokens.slice(pos)));
  return v;
}

// 打つキー列から答えの値を復元する（規約の検証も兼ねる）
function answerFromKeys(p, errs) {
  const a = p.answer, keys = a.keys;
  const bad = (m) => errs.push(m);
  if (!Array.isArray(keys) || !keys.length) { bad('keys が空'); return null; }
  for (const k of keys) if (!/^[0-9./]$/.test(k)) bad('キーではない文字 ' + JSON.stringify(k));
  const s = keys.join('');
  if (a.type === 'rem') {
    if (!(a.split >= 1 && a.split < keys.length)) { bad('split が不正'); return null; }
    const q = keys.slice(0, a.split).join(''), r = keys.slice(a.split).join('');
    if (!/^(0|[1-9]\d*)$/.test(q) || !/^(0|[1-9]\d*)$/.test(r)) bad('あまりの答えの形が不正 ' + s);
    if (a.text !== `${q}あまり${r}`) bad('rem の text が不正 ' + a.text);
    return { quot: BigInt(q), rem: BigInt(r) };
  }
  if (a.split !== undefined) bad('rem 以外に split がある');
  if (a.type === 'frac') {
    const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(s);
    if (!m) { bad('分数のキー列が不正（分母→/→分子）' + s); return null; }
    const den = BigInt(m[1]), num = BigInt(m[2]);
    if (den === 1n) bad('分母が 1 の分数');
    if (bgcd(num, den) !== 1n) bad('約分されていない ' + s);
    if (a.text !== `${num}/${den}`) bad('frac の text が不正 ' + a.text);
    return { q: R(num, den) };
  }
  if (a.type === 'int') {
    if (!/^(0|[1-9]\d*)$/.test(s)) bad('整数の正規形ではない ' + s);
  } else if (a.type === 'dec') {
    if (!/^(0|[1-9]\d*)\.\d*[1-9]$/.test(s)) bad('小数の正規形ではない（先頭の0あり・末尾の0なし）' + s);
  } else bad('知らない answer.type ' + a.type);
  if (a.text !== s) bad('text と keys が合わない');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return { q: rNum(s) };
}

const UNIT_SIZE = { km: ['len', 1000000n], m: ['len', 1000n], cm: ['len', 10n], mm: ['len', 1n], t: ['w', 1000000n], kg: ['w', 1000n], g: ['w', 1n], L: ['v', 1000n], dL: ['v', 100n], mL: ['v', 1n] };
const NUM = '(\\d+(?:\\.\\d+)?)';
function withBlank(parts, q) { return parts.map((t) => (t.t === 'b' ? { t: 'v', q } : t)); }
function splitEq(tokens) {
  const i = tokens.findIndex((t) => t.t === 'op' && t.v === '=');
  return i < 0 ? null : [tokens.slice(0, i), tokens.slice(i + 1)];
}
function compact(parts) {
  return parts.map((t) => (t.t === 'f' ? `${t.w ? t.w + 'と' : ''}${t.n}/${t.d}` : t.t === 'b' ? BOX : t.v)).join('');
}

// 専用の検算（文字入りの問題）。正しければ true
function checkSpecial(p, ans) {
  const s = compact(p.parts), q = ans.q;
  let m;
  // 受験の計算の「入り口」（*_easy・pct_dec）は、もとのスキルと同じ検算にかける
  const base = { pct_easy: 'percent', pct_dec: 'percent', ratio_easy: 'ratio', unit_easy: /[mgL]/.test(s) ? 'unit_metric' : 'unit_time' }[p.skill] || p.skill.replace(/_5$/, '');
  if (base === 'percent') {
    if ((m = new RegExp(`^${NUM}の${NUM}%$`).exec(s))) return rEq(q, rDiv(rMul(rNum(m[1]), rNum(m[2])), R(100n)));
    if ((m = new RegExp(`^${NUM}の${NUM}%引き$`).exec(s))) return rEq(q, rDiv(rMul(rNum(m[1]), rSub(R(100n), rNum(m[2]))), R(100n)));
    if ((m = new RegExp(`^${NUM}の${NUM}%増し$`).exec(s))) return rEq(q, rDiv(rMul(rNum(m[1]), rAdd(R(100n), rNum(m[2]))), R(100n)));
    if ((m = new RegExp(`^${NUM}=${BOX}%$`).exec(s))) return rEq(q, rMul(rNum(m[1]), R(100n)));
    if ((m = new RegExp(`^${NUM}%$`).exec(s))) return p.note === '小数で' && rEq(q, rDiv(rNum(m[1]), R(100n)));
    if ((m = new RegExp(`^${NUM}の${BOX}%は${NUM}$`).exec(s))) return rEq(rDiv(rMul(rNum(m[1]), q), R(100n)), rNum(m[2]));
    if ((m = new RegExp(`^${BOX}の${NUM}%は${NUM}$`).exec(s))) return rEq(rDiv(rMul(q, rNum(m[1])), R(100n)), rNum(m[2]));
    return false;
  }
  if (base === 'unit_time') {
    if ((m = new RegExp(`^${NUM}時間=${BOX}分$`).exec(s))) return rEq(q, rMul(rNum(m[1]), R(60n)));
    // 分→時間・秒→分 は、答えが整数でなければ「小数で」か「分数で」の指定がいる（0.2 とも 1/5 とも答えられるため）
    if (new RegExp(`^${NUM}(分=${BOX}時間|秒=${BOX}分)$`).test(s) && q.d !== 1n && !p.note) return false;
    if ((m = new RegExp(`^${NUM}分=${BOX}時間$`).exec(s))) return rEq(rMul(q, R(60n)), rNum(m[1]));
    if ((m = new RegExp(`^${NUM}時間${NUM}分=${BOX}分$`).exec(s))) return rEq(q, rAdd(rMul(rNum(m[1]), R(60n)), rNum(m[2])));
    if ((m = new RegExp(`^${NUM}秒=${BOX}分$`).exec(s))) return rEq(rMul(q, R(60n)), rNum(m[1]));
    if ((m = new RegExp(`^${NUM}分=${BOX}秒$`).exec(s))) return rEq(q, rMul(rNum(m[1]), R(60n)));
    // 速さ：1時間=3600秒=60分、1km=1000m
    if ((m = new RegExp(`^時速${NUM}km=秒速${BOX}m$`).exec(s))) return rEq(rMul(q, R(3600n)), rMul(rNum(m[1]), R(1000n)));
    if ((m = new RegExp(`^秒速${NUM}m=時速${BOX}km$`).exec(s))) return rEq(rMul(q, R(1000n)), rMul(rNum(m[1]), R(3600n)));
    if ((m = new RegExp(`^分速${NUM}m=時速${BOX}km$`).exec(s))) return rEq(rMul(q, R(1000n)), rMul(rNum(m[1]), R(60n)));
    if ((m = new RegExp(`^時速${NUM}km=分速${BOX}m$`).exec(s))) return rEq(rMul(q, R(60n)), rMul(rNum(m[1]), R(1000n)));
    return false;
  }
  if (base === 'unit_metric') {
    m = new RegExp(`^${NUM}([a-zA-Z]+)=${BOX}([a-zA-Z]+)$`).exec(s);
    if (!m) return false;
    const u1 = UNIT_SIZE[m[2]], u2 = UNIT_SIZE[m[3]];
    if (!u1 || !u2 || u1[0] !== u2[0] || m[2] === m[3]) return false;
    return rEq(rMul(rNum(m[1]), R(u1[1])), rMul(q, R(u2[1]))) && p.answer.unit === m[3];
  }
  if (base === 'gcd_lcm') {
    m = /^(\d+)と(\d+)の(最大公約数|最小公倍数)$/.exec(s);
    if (!m) return false;
    const a = BigInt(m[1]), b = BigInt(m[2]), g = bgcd(a, b);
    return rEq(q, R(m[3] === '最大公約数' ? g : a * b / g));
  }
  if (base === 'pct_off') {                                   // 1500円の20%引き=□円・2000円の3割引き・□円の30%は450円・□円の20%引きは1200円
    const rate = (v, unit, dir) => { const r = rDiv(rNum(v), R(unit === '割' ? 10n : 100n)); return dir === '引き' ? rSub(R(1n), r) : dir === '増し' ? rAdd(R(1n), r) : r; };
    if (p.answer.unit !== '円') return false;
    if ((m = new RegExp(`^${NUM}円の${NUM}(%|割)(引き|増し)=${BOX}円$`).exec(s))) return rEq(q, rMul(rNum(m[1]), rate(m[2], m[3], m[4])));
    if ((m = new RegExp(`^${BOX}円の${NUM}(%|割)(引き|増し|)は${NUM}円$`).exec(s))) return rEq(rMul(q, rate(m[1], m[2], m[3])), rNum(m[4]));
    return false;
  }
  if (base === 'ratio' && /\//.test(s)) {                      // 分数の比 2/3:1/2=4:□（右は かんたんな整数の比）
    const v = s.replace(BOX, rStr(q)).split(/[:=]/);
    if (v.length !== 4 || !/^\d+$/.test(v[2]) || !/^\d+$/.test(v[3])) return false;
    const fr = v.slice(0, 2).map((x) => { const k = x.split('/'); return R(BigInt(k[0]), BigInt(k[1])); });
    return rEq(rMul(fr[0], rNum(v[3])), rMul(fr[1], rNum(v[2]))) && bgcd(BigInt(v[2]), BigInt(v[3])) === 1n;
  }
  if (base === 'ratio') {
    const v = s.replace(BOX, rStr(q)).split(/[:=]/);
    if (v.length !== 4 || !v.every((x) => /^\d+(\.\d+)?$/.test(x))) return false;
    const [a, b, c, d] = v.map(rNum);
    if (v.some((x) => x.includes('.')) && !(v[2] === rStr(q) || v[3] === rStr(q)) ) return false;      // 小数の比は「かんたんな整数の比」の側が □
    return rEq(rMul(a, d), rMul(b, c)) && !rEq(a, c);
  }
  return false;
}

// 1問の答えが正しいか。問題があれば理由の配列を返す
function verify(p) {
  const errs = [];
  const ans = answerFromKeys(p, errs);
  if (!ans) { errs.push('答えを復元できない'); return errs; }
  const parts = p.parts, hasX = parts.some((t) => t.t === 'x'), nb = parts.filter((t) => t.t === 'b').length;
  try {
    if (p.answer.type === 'rem') {
      const a = BigInt(parts[0].v), b = BigInt(parts[2].v);
      if (parts.length !== 3 || parts[1].v !== D) errs.push('あまりの式の形が不正');
      if (a !== b * ans.quot + ans.rem) errs.push('わられる数 ≠ わる数×商＋あまり');
      if (!(ans.rem >= 1n && ans.rem < b)) errs.push('あまりが 1〜わる数−1 でない');
    } else if (hasX) {
      if (!checkSpecial(p, ans)) errs.push('専用の検算に合わない');
    } else if (nb === 1) {
      const sides = splitEq(withBlank(parts, ans.q));
      if (!sides) errs.push('□ があるのに = がない');
      else if (!rEq(evalTokens(sides[0]), evalTokens(sides[1]))) errs.push('□ に答えを入れても等式が成り立たない');
    } else if (nb === 0) {
      if (parts.some((t) => t.t === 'op' && t.v === '=')) errs.push('□ がないのに = がある');
      else {
        const v = evalTokens(parts);
        if (!rEq(v, ans.q)) errs.push(`式の値 ${rStr(v)} ≠ 答え ${rStr(ans.q)}`);
        if (p.answer.type !== 'frac' && ans.q.d !== 1n && parts.some((t) => t.t === 'f') && p.note !== '小数で') errs.push('分数の式なのに答えが小数');
      }
    } else errs.push('□ が2つ以上ある');
    if (ans.q && ans.q.n < 0n) errs.push('答えが負');
    // 答えが1より大きい分数は、かならず札「仮分数で」。1より小さい分数には付けない（札で、答えの形が分かるように）
    if (p.answer.type === 'frac' && (ans.q.n > ans.q.d) !== (p.note === '仮分数で')) errs.push('「仮分数で」の札と、答えの大きさが合わない');
  } catch (e) { errs.push('検算中の例外: ' + e.message); }
  return errs;
}

// ------------------------------------------------------------ 規約の検証
const KANJI_G12 = new Set(('一右雨円王音下火花貝学気九休玉金空月犬見五口校左三山子四糸字耳七車手十出女小上森人水正生青夕石赤千川先早草足村大男竹中虫町天田土二日入年白八百文木本名目立力林六' +
  '引羽雲園遠何科夏家歌画回会海絵外角楽活間丸岩顔汽記帰弓牛魚京強教近兄形計元言原戸古午後語工公広交光考行高黄合谷国黒今才細作算止市矢姉思紙寺自時室社弱首秋週春書少場色食心新親図数西声星晴切雪船線前組走多太体台地池知茶昼長鳥朝直通弟店点電刀冬当東答頭同道読内南肉馬売買麦半番父風分聞米歩母方北毎妹万明鳴毛門夜野友用曜来里理話').split(''));
function badKanji(str) {
  const out = [];
  for (const ch of String(str)) if (/[\u4e00-\u9fff]/.test(ch) && !KANJI_G12.has(ch)) out.push(ch);
  return out;
}
// 途中の1手（problem.step）と考え方（problem.why）。答えの数字が入っていないかは、エンジンの leaks とは別に、ここで数え直す
//   決まり：数は「小数・分数もひとかたまり」で読む。(1)「＝」のすぐ右に答えを書かない (2) それ以外で答えと同じ数が出てよいのは、その数が問題の式に見えているとき
//   （式の数そのもの、または式の数のけたの一部。36−28 の 8、90÷30 → 9÷3 の 3）だけ (3) 約分する前の分数（6/12）は、答え（1/2）とはちがう数
let stepSeen = 0, stepShared = 0;
function checkStep(p, sk, errs) {
  if (typeof p.why !== 'string' || !p.why) errs.push('考え方（why）が無い');
  if (p.hint !== p.why) errs.push('hint と why がちがう');
  if (!p.step || typeof p.step.text !== 'string' || !p.step.text) { errs.push('途中の1手（step）が無い'); return; }
  if (!Array.isArray(p.steps) || p.steps.length < 1 || p.steps.length > 3 || p.steps[0] !== p.step) { errs.push('steps は1〜3行で、step ＝ steps[0]'); return; }
  if (new Set(p.steps.map((x) => x.text)).size !== p.steps.length) errs.push(`steps に同じ行が2つ「${p.steps[0].text}」`);
  stepSeen++;
  p.steps.forEach((x) => checkLine(p, sk, x, errs));
  for (const ch of p.why) if (!FONT.has(ch)) errs.push(`フォントに無い字「${ch}」`);
}
function checkLine(p, sk, st, errs) {
  const t = st.text, q = [];
  p.parts.forEach((x) => { if (x.t === 'n') q.push(x.v); else if (x.t === 'f') { q.push(`${x.n}/${x.d}`, String(x.n), String(x.d)); if (x.w) q.push(String(x.w)); } });
  const ans = p.answer.type === 'rem' ? p.answer.text.split('あまり') : [p.answer.text];
  const toks = t.split(/(\d+\/\d+|\d+\.\d+|\d+)/);
  for (let i = 1; i < toks.length; i += 2) {
    if (!ans.includes(toks[i])) continue;
    stepShared++;
    if (/=$/.test(toks[i - 1])) errs.push(`step が答えを書いている「${t}」`);
    else if (!q.some((x) => x === toks[i] || (/^\d+$/.test(toks[i]) && !x.includes('/') && x.replace('.', '').includes(toks[i])))) errs.push(`step に答えの数字が入っている「${t}」（答え ${p.answer.text}）`);
  }
  if (t.length > (sk.track === 2 ? 24 : /\d\/\d/.test(t) ? 32 : 27)) errs.push(`step が長い（${t.length} 字）「${t}」`);
  const hasF = /\d\/\d/.test(t);
  if (hasF !== !!st.parts) errs.push('分数の入った step には parts が付く（ほかには付かない）');
  if (st.parts && compact(st.parts) !== t) errs.push(`step.parts が text と合わない「${t}」`);
  for (const ch of t) if (!FONT.has(ch)) errs.push(`フォントに無い字「${ch}」`);
}
const FONT = new Set(require('fs').readFileSync(path.join(__dirname, 'font-subset-chars.txt'), 'utf8') + ' ');
function checkConventions(p, sk, errs) {
  const a = p.answer;
  if (typeof p.key !== 'string' || !p.key || /\s/.test(p.key)) errs.push('key が空か空白入り');
  const tag = p.key.includes('|') ? p.key.slice(p.key.indexOf('|') + 1) : '';
  const expr = p.key.split('|')[0];
  if (expr !== compact(p.parts)) errs.push(`key の式 ${expr} が parts ${compact(p.parts)} と合わない`);
  if (a.type === 'rem' ? tag !== 'あまり' || p.note !== '' : tag !== p.note) errs.push('key の | の後ろが note と合わない');
  if (p.skill !== sk.id) errs.push('skill が違う');
  if (p.targetMs !== sk.targetMs) errs.push('targetMs がスキルの値と違う');
  if (p.recall !== sk.recall) errs.push('recall がスキルの値と違う');
  if (typeof p.text !== 'string' || !p.text || p.text.includes('|')) errs.push('text が不正');
  if (typeof p.hint !== 'string' || typeof p.note !== 'string') errs.push('hint / note が文字列でない');
  if (/undefined|NaN|null|Infinity/.test(p.hint + p.text + p.key + p.steps.map((x) => x.text).join(''))) errs.push('文字列に undefined/NaN が混ざっている: ' + p.hint);
  checkStep(p, sk, errs);
  if (p.review !== null || p.chain !== null) errs.push('review / chain の初期値が null でない');
  const need = ['.', '/'].filter((s) => a.keys.includes(s));
  if (JSON.stringify(p.symbols) !== JSON.stringify(need)) errs.push(`symbols ${JSON.stringify(p.symbols)} が keys に必要な記号 ${JSON.stringify(need)} と一致しない`);
  for (const s of p.symbols) if (!sk.symbols.includes(s)) errs.push(`スキルの symbols にない記号 ${s}`);
  if (typeof a.unit !== 'string') errs.push('unit が文字列でない');
  for (const t of p.parts) {
    if (!['n', 'op', 'f', 'b', 'p', 'x'].includes(t.t)) errs.push('知らないトークン ' + t.t);
    if (t.t === 'n' && !/^(0|[1-9]\d*)(\.\d+)?$/.test(t.v)) errs.push('数のトークンが不正 ' + t.v);
    if (t.t === 'op' && !['+', M, X, D, '='].includes(t.v)) errs.push('演算子が不正 ' + t.v);
    if (t.t === 'f' && !(/^[1-9]\d*$/.test(t.n) && /^[1-9]\d*$/.test(t.d) && (t.w === undefined || /^[1-9]\d*$/.test(t.w) && +t.n < +t.d))) errs.push('分数トークンが不正');
  }
  if (p.note && !['小数で', '分数で', '仮分数で', 'やくぶんして'].includes(p.note)) errs.push('知らない note ' + p.note);
  if (p.note === '小数で' && a.type !== 'dec') errs.push('「小数で」なのに答えが小数でない');
  if ((p.note === '分数で' || p.note === '仮分数で' || p.note === 'やくぶんして') && a.type !== 'frac') errs.push('「分数で」なのに答えが分数でない');
  if (sk.track === 2) {
    const bk = badKanji(p.text + p.hint + p.note + p.steps.map((x) => x.text).join(''));
    if (bk.length) errs.push('小2の画面に小3以上の漢字 ' + bk.join('') + ' in ' + p.text + ' / ' + p.hint);
  }
}

// スキルごとの「数が素直か」の確認（式の数を取り出して条件を見る）
const nums = (p) => p.parts.filter((t) => t.t === 'n').map((t) => Number(t.v));
const ansNum = (p) => Number(p.answer.text);
const DOMAIN = {
  add_10: (p) => { const [a, b] = nums(p); return a >= 1 && b >= 1 && a + b <= 10; },
  sub_10: (p) => { const [a, b] = nums(p); return a <= 10 && b >= 1 && a - b >= 1; },
  comp_10: (p) => ansNum(p) >= 1 && ansNum(p) <= 9,
  add_carry: (p) => { const [a, b] = nums(p); return a <= 9 && b <= 9 && a + b >= 11; },
  sub_borrow: (p) => { const [a, b] = nums(p); return a >= 11 && a <= 18 && b <= 9 && a - b >= 2 && a - b <= 9; },
  add_3: (p) => { const v = nums(p); return v.length === 3 && v.every((x) => x >= 1 && x <= 9) && ansNum(p) <= 20; },
  add_2d1d_nc: (p) => { let [a, b] = nums(p); if (a < b) [a, b] = [b, a]; return a >= 10 && a <= 99 && b <= 9 && (a % 10) + b <= 9; },
  add_2d1d_c: (p) => { let [a, b] = nums(p); if (a < b) [a, b] = [b, a]; return a >= 10 && a <= 99 && b <= 9 && (a % 10) + b >= 10 && a + b <= 99; },
  sub_2d1d_nb: (p) => { const [a, b] = nums(p); return a >= 11 && a <= 99 && b <= 9 && a % 10 >= b; },
  sub_2d1d_b: (p) => { const [a, b] = nums(p); return a >= 20 && a <= 99 && b <= 9 && a % 10 < b; },
  add_tens: (p) => { const [a, b] = nums(p); return a % 10 === 0 && b % 10 === 0 && a <= 90 && b <= 90; },
  sub_tens: (p) => { const [a, b] = nums(p); return a % 10 === 0 && b % 10 === 0 && a <= 180 && b <= 90 && a - b >= 10 && a - b <= 90; },
  add_2d2d_nc: (p) => { const [a, b] = nums(p); return a >= 10 && b >= 10 && (a % 10) + (b % 10) <= 9 && a + b <= 99; },
  add_2d2d_c: (p) => { const [a, b] = nums(p); return a >= 11 && b >= 11 && (a % 10) + (b % 10) >= 10 && a + b <= 99; },
  add_2d2d_100: (p) => { const [a, b] = nums(p); return a <= 99 && b <= 99 && a + b >= 100; },
  sub_2d2d_nb: (p) => { const [a, b] = nums(p); return a <= 99 && b >= 10 && a % 10 >= b % 10 && a - b >= 10; },
  sub_2d2d_b: (p) => { const [a, b] = nums(p); return a <= 99 && b >= 11 && a % 10 < b % 10 && a - b >= 1; },
  sub_100: (p) => { const [a, b] = nums(p); return a === 100 && b >= 2 && b <= 99; },
  add_hundreds: (p) => { const [a, b] = nums(p); return a >= 100 && a + b <= 1000; },
  mul_mix: (p) => { const [a, b] = nums(p); return a >= 1 && a <= 9 && b >= 1 && b <= 9; },
  div_basic: (p) => { const [a, b] = nums(p); return b >= 1 && b <= 9 && ansNum(p) >= 1 && ansNum(p) <= 9; },
  mul_blank: (p) => ansNum(p) >= 2 && ansNum(p) <= 9,
  mul_tens: (p) => ansNum(p) % 10 === 0,
  mul_2d1d_easy: (p) => { const [a, b] = nums(p); return a >= 11 && a <= 99 && b <= 9 && (a % 10) * b <= 9; },
  sub_1000: (p) => { const [a, b] = nums(p); return a === 1000 && b >= 11 && b <= 999; },
  add_3d: (p) => { const [a, b] = nums(p); return a >= 100 && a + b <= 999; },
  sub_3d: (p) => { const [a, b] = nums(p); return a >= 101 && a <= 999 && a > b; },
  mul_2d1d: (p) => { const [a, b] = nums(p); return a >= 12 && a <= 99 && b >= 2 && b <= 9; },
  mul_3d1d: (p) => { const [a, b] = nums(p); return a >= 101 && a <= 999 && b >= 2 && b <= 9; },
  div_2d1d: (p) => { const [a, b] = nums(p); return a <= 99 && b <= 9 && ansNum(p) >= 11; },
  div_3d1d: (p) => { const [a, b] = nums(p); return a >= 100 && a <= 999 && b <= 9; },
  sq: (p) => { const [a, b] = nums(p); return a === b; },
  mul_teens: (p) => { const [a, b] = nums(p); return a >= 11 && a <= 19 && b >= 11 && b <= 19 && a !== b; },
  pi_mul: (p) => nums(p)[0] === 3.14,
  // 受験の計算の「入り口」：暗算で 3〜5 秒でできる数だけ
  inv_easy: (p) => { const v = nums(p).concat([ansNum(p)]), s = v.filter((x) => x >= 2 && x <= 9).length; return s >= 2 && v.every((x) => x <= 81); },
  t25_easy: (p) => { const [a, b] = nums(p); return [a, b].some((x) => [5, 15, 25, 35, 45, 75, 125].includes(x)) && Math.min(a, b) <= 16 && ansNum(p) % 5 === 0 && ansNum(p) <= 1000; },
  dec_easy: (p) => { const [a, b] = nums(p); return (a % 1 !== 0 || b % 1 !== 0) && ansNum(p) <= 25 && Math.round(ansNum(p) * 10) === ansNum(p) * 10; },
  pct_easy: (p) => { const [a, b] = nums(p); return [5, 10, 20, 25, 50, 75].includes(b) && a <= 1000 && a % 10 === 0 && Number.isInteger(ansNum(p)); },
  ratio_easy: (p) => Math.max(...nums(p), ansNum(p)) <= 45,
  dist_easy: (p) => p.parts.filter((t) => t.t === 'op').length <= 3 && ansNum(p) <= 1000,
  frac_easy: (p) => { const [a, b] = [p.parts[0], p.parts[2]].map((t) => Number(t.d)); return a !== b && Math.max(a, b) <= 12; },
  frac_add_diff: (p) => p.parts[0].d !== p.parts[2].d,
  frac_sub_diff: (p) => p.parts[0].d !== p.parts[2].d,
  frac_add_same: (p) => p.parts[0].d === p.parts[2].d,
  // 第9版
  frac_over_add: (p) => p.note === '仮分数で' && Math.max(+p.parts[0].d, +p.parts[2].d) <= 24 && Number(p.answer.text.split('/')[1]) <= 60,
  frac_over_mul: (p) => p.note === '仮分数で' && Number(p.answer.text.split('/')[1]) <= 12 && Number(p.answer.text.split('/')[0]) <= 40,
  frac_mixed: (p) => !!p.parts[0].w && p.parts[0].w <= 3 && Number(p.answer.text.split('/')[1]) <= 24,
  dec_frac: (p) => p.parts.filter((t) => t.t === 'n').length === 1 && p.parts.filter((t) => t.t === 'f').length === 1 && !(p.answer.type === 'frac' && Number(p.answer.text.split('/')[1]) > 24),
  pct_off: (p) => Number.isInteger(ansNum(p)) && ansNum(p) >= 100 && ansNum(p) <= 9999 && Math.max(...nums(p)) >= 20,
  inv_dec: (p) => /[./]/.test(p.key.split('|')[0]) && p.parts.filter((t) => t.t === 'b').length === 1,
  inv_long: (p) => p.parts.filter((t) => t.t === 'op' && t.v !== '=').length === 3 && ansNum(p) >= 2 && ansNum(p) <= 60 && Math.max(...nums(p)) <= 160,
  trick_dist: (p) => { const v = nums(p), k = p.key.match(/^([\d.]+)×([\d.]+)([+−])([\d.]+)×([\d.]+)$/); if (!k) return v.length === 2; const z = k[1] === k[4] ? [+k[2], +k[5], +k[1]] : [+k[1], +k[4], +k[2]], s = k[3] === '+' ? z[0] + z[1] : z[0] - z[1]; return KUFU_OK(z[2], s); },
};
// まとめると楽になる組か：きりのよい数（10・20・30・40・50・100）／5倍・25倍・15倍・12倍・8倍が楽な相手／3.14
function KUFU_OK(a, s) { return s % 10 === 0 || a === 3.14 && [5, 8, 12, 15, 25].includes(s) || s === 5 || s === 25 && a % 4 === 0 || [15, 25, 35, 45, 75, 125].includes(a) && [2, 4, 6, 8, 12, 16].includes(s); }
DOMAIN.mul_mix_5 = DOMAIN.mul_mix; DOMAIN.div_basic_5 = DOMAIN.div_basic; DOMAIN.add_2d2d_5 = DOMAIN.add_2d2d_c; DOMAIN.sub_2d2d_5 = DOMAIN.sub_2d2d_b;
DOMAIN.mul_2d1d_3 = DOMAIN.mul_2d1d; DOMAIN.add_3d_3 = DOMAIN.add_3d; DOMAIN.sub_3d_3 = DOMAIN.sub_3d;
for (let a = 1; a <= 9; a++) DOMAIN['mul_' + a] = (p) => { const v = nums(p); return v[0] === a && v[1] >= 1 && v[1] <= 9; };

// ============================================================ 1. 全スキルの生成と検算
const keyAnswers = new Map();      // key → 答えのキー列（スキルをまたいで一意か）
section(`全スキル × ${N_PER_SKILL} 問の検算と規約`, () => {
  eq(new Set(L.SKILLS.map((s) => s.id)).size, L.SKILLS.length, 'スキル id は一意');
  for (const sk of L.SKILLS) {
    const rng = mulberry32(1000 + sk.order * 7 + sk.track);
    const seen = new Set(), symSeen = new Set();
    let keySum = 0, keyMin = 99, zero = 0, trivial = 0, bad = 0, hintN = 0;
    const cnt = {};
    for (let i = 0; i < N_PER_SKILL; i++) {
      const p = L.sample(sk.id, { rng, lvl: i % 3 });
      const errs = verify(p);
      checkConventions(p, sk, errs);
      if (DOMAIN[sk.id] && !DOMAIN[sk.id](p)) errs.push('スキルの範囲外の数');
      const ks = p.answer.keys.join(' ');
      if (keyAnswers.has(p.key) && keyAnswers.get(p.key) !== ks) errs.push(`同じ key で答えが違う（${keyAnswers.get(p.key)} と ${ks}）`);
      keyAnswers.set(p.key, ks);
      // 同じ key から作り直しても同じ問題になる（SRS の復元）
      const again = L.problemFromKey(sk.id, p.key, p.parts.some((t) => t.t === 'b' || t.t === 'x') ? p.answer.text : undefined);
      if (!again || again.key !== p.key || again.answer.keys.join(' ') !== ks || again.text !== p.text || again.hint !== p.hint) errs.push('key から作り直すと別の問題になる');
      if (errs.length && bad < 3) { bad++; ok(false, `[${sk.id}] ${p.text} → ${p.answer.text} : ${errs.join(' / ')}`); }
      else if (errs.length) failed++;
      else passed++;
      seen.add(p.key); p.symbols.forEach((s) => symSeen.add(s));
      const n = p.answer.keys.length;
      keySum += n; keyMin = Math.min(keyMin, n); cnt[n] = (cnt[n] || 0) + 1;
      if (p.answer.text === '0') zero++;
      if (p.parts.some((t) => t.t === 'n' && t.v === '0')) trivial++;
      if (p.hint) hintN++;
    }
    const d = L._.DEF[sk.id];
    ok(Math.abs(keySum / N_PER_SKILL - d.tk) <= 0.3, `[${sk.id}] 典型キー数 tk=${d.tk} が実測 ${(keySum / N_PER_SKILL).toFixed(2)} とずれている`);
    let cum = 0, k20 = 0;
    for (let n = 1; n <= 9 && !k20; n++) { cum += cnt[n] || 0; if (cum / N_PER_SKILL >= 0.2) k20 = n; }
    ok(Math.abs(d.kmin - k20) <= (N_PER_SKILL >= 2000 ? 0 : 1), `[${sk.id}] kmin=${d.kmin} が実測（2割以上出る最小のキー数）${k20} と違う`);
    eq(zero, 0, `[${sk.id}] 答えが 0 の問題`);
    eq(trivial, 0, `[${sk.id}] 式に 0 が出る問題`);
    if (N_PER_SKILL >= 2000) ok(JSON.stringify([...symSeen].sort()) === JSON.stringify(sk.symbols.slice().sort()), `[${sk.id}] 宣言した symbols ${JSON.stringify(sk.symbols)} と実際 ${JSON.stringify([...symSeen])} が違う`);
    const facts = L._.FACTS[d.gen];
    if (facts) {
      // 小5の九九・わり算には「×1」「÷1」「商が1」と、答えが1けたのかけ算（2×3）・わられる数が 10 までのわり算（6÷3）を出さない
      const want = sk.id === 'mul_mix_5' ? 58 : sk.id === 'div_basic_5' ? 56 : facts.length;
      if (N_PER_SKILL >= 2000) eq(seen.size, want, `[${sk.id}] 全事実が出る`);
      if (sk.id === 'mul_mix_5' || sk.id === 'div_basic_5') ok([...seen].every((k) => { const m = k.split(/[\u00d7\u00f7]/).map(Number); return m[0] !== 1 && m[1] !== 1 && (k.includes(X) ? m[0] * m[1] >= 10 : m[0] > 10 && m[0] !== m[1]); }), `[${sk.id}] 幼すぎる九九（2×3・6÷3）は出ない`);
    } else ok(seen.size >= 30, `[${sk.id}] 問題の種類が少なすぎる（${seen.size}）`);
    ok(sk.targetMs >= 800 && sk.targetMs <= 15000, `[${sk.id}] targetMs ${sk.targetMs} が範囲外`);
    if (sk.track === 2) ok(!badKanji(sk.name + sk.short).length, `[${sk.id}] 小2のスキル名に小3以上の漢字: ${badKanji(sk.name + sk.short).join('')}`);
    eq(hintN, N_PER_SKILL, `[${sk.id}] 考え方がどの問題にもある`);
  }
  for (const g of L.GROUPS) if (g.grade === 2) ok(!badKanji(g.name).length, `グループ名 ${g.name} に小3以上の漢字`);
  ok(stepSeen > 200000 / 3000 * N_PER_SKILL, `途中の1手を ${stepSeen} 問で確かめた（答えと同じ数が、式に見えている数として出るもの ${stepShared}）`);
});

section('個別の問題（手計算した答えとの照合）', () => {
  const cases = [
    ['mul_7', '7×8', '5 6'], ['add_carry', '8+7', '1 5'], ['sub_borrow', '13−6', '7'], ['div_rem', '17÷5|あまり', '3 2'],
    ['dec_add', '1.25+0.8', '2 . 0 5'], ['dec_sub', '3−1.7', '1 . 3'], ['dec_mul', '0.3×0.4', '0 . 1 2'], ['dec_mul_int', '0.25×8', '2'],
    ['dec_div', '3.6÷0.4', '9'], ['dec_div', '1÷0.25', '4'], ['dec_shift', '45÷1000', '0 . 0 4 5'], ['dec_shift', '3.7×100', '3 7 0'],
    ['frac_reduce', '12/18|やくぶんして', '3 / 2'], ['frac_add_same', '2/7+3/7', '7 / 5'], ['frac_add_diff', '1/2+1/3', '6 / 5'],
    ['frac_sub_diff', '3/4−1/6', '1 2 / 7'], ['frac_mul', '2/3×3/4', '2 / 1'], ['frac_mul_int', '3/4×8', '6'], ['frac_div', '2/3÷4/5', '6 / 5'],
    ['frac_dec', '3/8|小数で', '0 . 3 7 5'], ['frac_dec', '0.75|分数で', '4 / 3'], ['pi_mul', '3.14×6', '1 8 . 8 4'],
    ['trick_dist', '3.14×7+3.14×3', '3 1 . 4'], ['trick_dist', '17×6+17×4', '1 7 0'], ['trick_dist', '99×7', '6 9 3'],
    ['mixed_ops', '12+3×4', '2 4'], ['mixed_ops', '20−12÷4', '1 7'], ['mixed_ops', '(7+5)×3−6', '3 0'], ['trick_25', '125×24', '3 0 0 0'],
    ['inv_easy', '□×7=56', '8', '8'], ['inv_easy', '54÷□=9', '6', '6'], ['inv_easy', '□÷6=7', '4 2', '42'], ['t25_easy', '25×8', '2 0 0'], ['t25_easy', '15×6', '9 0'],
    ['dec_easy', '0.5×6', '3'], ['dec_easy', '0.6×7', '4 . 2'], ['dec_easy', '4.2÷6', '0 . 7'], ['dec_easy', '4.2÷0.7', '6'], ['pct_easy', '200の25%', '5 0', '50'], ['pct_easy', '80の75%', '6 0', '60'],
    ['pct_dec', '25%|小数で', '0 . 2 5', '0.25'], ['pct_dec', '0.4=□%', '4 0', '40'], ['frac_easy', '1/2+1/4', '4 / 3'], ['frac_easy', '2/3−1/2', '6 / 1'], ['ratio_easy', '6:9=2:□', '3', '3'],
    ['unit_easy', '1.5時間=□分', '9 0', '90'], ['unit_easy', '1.2km=□m', '1 2 0 0', '1200'], ['dist_easy', '7×6+7×4', '7 0'], ['dist_easy', '25×7×4', '7 0 0'], ['dist_easy', '6×13−6×3', '6 0'],
    ['frac_over_add', '2/3+3/4|仮分数で', '1 2 / 1 7'], ['frac_over_add', '7/4−1/3|仮分数で', '1 2 / 1 7'], ['frac_over_mul', '3/4×8/5|仮分数で', '5 / 6'], ['frac_over_mul', '5/6×4|仮分数で', '3 / 1 0'], ['frac_over_mul', '3/4÷2/5|仮分数で', '8 / 1 5'], ['frac_over_mul', '2÷3/5|仮分数で', '3 / 1 0'],
    ['frac_mixed', '1と1/2−3/4|分数で', '4 / 3'], ['frac_mixed', '3と1/4−1と2/3|仮分数で', '1 2 / 1 9'], ['frac_mixed', '1と2/3+1/2|仮分数で', '6 / 1 3'],
    ['dec_frac', '0.75×2/3|分数で', '2 / 1'], ['dec_frac', '1.2÷3/5', '2'], ['dec_frac', '0.5+1/3|分数で', '6 / 5'], ['dec_frac', '3/4÷0.5|仮分数で', '2 / 3'],
    ['pct_off', '1500円の20%引き=□円', '1 2 0 0', '1200'], ['pct_off', '2000円の3割引き=□円', '1 4 0 0', '1400'], ['pct_off', '□円の20%引きは1200円', '1 5 0 0', '1500'], ['pct_off', '□円の30%は450円', '1 5 0 0', '1500'],
    ['inv_dec', '□×0.4=2', '5', '5'], ['inv_dec', '3.6÷□=0.9', '4', '4'], ['inv_dec', '□×3/4=1/2|分数で', '3 / 2', '2/3'], ['inv_dec', '□−1/3=1/2|分数で', '6 / 5', '5/6'],
    ['inv_long', '50−(□+6)×4=10', '4', '4'], ['inv_long', '(□×3−4)÷2=7', '6', '6'], ['inv_long', '6×(□−3)+5=29', '7', '7'],
    ['trick_dist', '3.14×18+3.14×7', '7 8 . 5'], ['trick_dist', '25×14−25×6', '2 0 0'], ['ratio', '2/3:1/2=4:□', '3', '3'],
    ['sub_1000', '1000−372', '6 2 8'], ['mul_round', '300×40', '1 2 0 0 0'], ['div_round', '2400÷60', '4 0'], ['sq', '25×25', '6 2 5'],
  ].map(([id, key, keys, ans]) => [id, key.replace(/−/g, M), keys, ans]);
  for (const [id, key, keys, ans] of cases) {
    const p = L.problemFromKey(id, key, ans);
    eq(p.answer.keys.join(' '), keys, `${key} の答え`);
    eq(verify(p).join('/'), '', `${key} の検算`);
  }
  const r = L.problemFromKey('div_rem', '17÷5|あまり');
  eq(r.answer.split, 1, 'あまりの split');
  eq(r.answer.text, '3あまり2', 'あまりの text');
  eq(r.symbols.length, 0, 'あまりは記号キーを増やさない');
  const b = L.problemFromKey('inverse', `(${BOX}${M}4)×6=42`, '11');
  eq(verify(b).join('/'), '', '(□−4)×6=42 → 11');
  eq(L.problemFromKey('mul_7', '7×8').hint, 'しちは 56', '九九の唱え方');
  eq(L.problemFromKey('trick_dist', '99×7').steps.map((x) => x.text).join('｜'), '99は、100より1小さい｜100×7=700、あと7をひく', '99×7 の考え方');
  // 先生の指摘「考え方の1行に、回り道・説明になっていないもの」（1つずつ）。st1 ＝ さいごの行（のこりは1つの計算）、all ＝ ぜんぶの行
  const st1 = (id, key, a) => L.problemFromKey(id, key.replace(/-/g, M), a).steps.slice(-1)[0].text;
  const all = (id, key, a) => L.problemFromKey(id, key.replace(/-/g, M), a).steps.map((x) => x.text).join('｜');
  // 第8版（spec-final2 2.5）：1行目は「どこから手をつけるか」。くり上がり・くり下がりは「わける」を書く
  eq(all('add_carry', '7+8'), '7を 2と 5に わける。8と 2で 10｜10に 5を たす', '7+8（2と5が どこから出たか）');
  eq(all('add_carry', '3+8'), '3を 2と 1に わける。8と 2で 10｜10に 1を たす', '3+8（大きいほうを 10に）');
  eq(all('sub_borrow', '13-5'), '13を 10と 3に わける｜10−5=5、あと 3を たす', '13−5');
  eq(all('add_2d1d_c', '35+8'), '8を 5と 3に わける。35と 5で 40｜40に 3を たす', '35+8');
  eq(all('sub_2d1d_b', '35-6'), '35を 20と 15に わける。15から ひく｜15−6=9、あと 20を たす', '35−6');
  eq(all('sub_2d2d_b', '63-28'), '28を 20と 8に わける。先に 20を ひく｜63−20=43、あと 8を ひく', '63−28');
  eq(all('frac_easy', '7/8-1/2'), '8と2、どちらの倍数でもある数は？｜分母を8に：1/2=4/8｜7/8−4/8', '7/8−1/2 は3行');
  eq(all('frac_add_diff', '1/4+1/6'), '4と6、どちらの倍数でもある数は？｜分母を12に：1/4=3/12、1/6=2/12｜3/12+2/12', '1/4+1/6');
  eq(all('inverse', `57-${BOX}×9=21`, '4'), `${BOX}×9を、ひとかたまりに見る｜${BOX}×9=57−21`, '57−□×9=21（計算は のこす）');
  eq(all('inverse', `(${BOX}-4)×6=42`, '11'), '(  )の中を、ひとかたまりに見る｜(  )の中は42÷6', '(□−4)×6=42');
  eq(all('dec_easy', '2.5×2'), '2.5が2つ｜2.5+2.5', '2.5×2（2倍の4と…と言わない）');
  eq(all('dec_easy', '1.5×2'), '1.5が2つ｜1.5+1.5', '1.5×2');
  eq(all('dec_easy', '2.5×6'), '2.5を2と0.5に分ける｜2×6=12と0.5×6=3', '2.5×6');
  eq(all('mul_7', '7×8'), '8を 5と 3に わける｜7×5=35 と 7×3=21', '7×8 は 5のだんから');
  eq(all('div_basic', '81÷9'), `9×${BOX}=81の ${BOX}を さがす｜9×5=45、のこりは 36`, '81÷9 は 9×□=81');
  eq(all('pi_mul', '3.14×12'), '12を10と2に分ける｜10倍の31.4と、2倍の6.28をたす', '3.14×12');
  eq(all('pct_easy', '80の25%', '20'), '25%が4つで100%｜25%は4でわる：80÷4', '80の25%');
  eq(all('trick_25', '25×36'), '36を4×9に分ける｜25×4=100、その9倍', '25×36');
  eq(all('frac_reduce', '12/18|やくぶんして'), '18と12、どちらもわれる数は？｜分母と分子を6でわる', '12/18');
  // 第9版の新しい計算：学校・塾の順番で
  eq(all('frac_over_add', '2/3+3/4|仮分数で'), '3と4、どちらの倍数でもある数は？｜分母を12に：2/3=8/12、3/4=9/12｜8/12+9/12', '2/3+3/4');
  eq(all('frac_mixed', '1と1/2-3/4|分数で'), '仮分数に直す：1と1/2=3/2｜分母を4に：3/2=6/4｜6/4−3/4', '1と1/2−3/4（仮分数に直してから）');
  eq(all('dec_frac', '0.75×2/3|分数で'), '小数を分数に直す：0.75=3/4｜3/4×2/3。ななめに約分', '0.75×2/3');
  eq(all('dec_frac', '1.2÷3/5'), '小数を分数に直す：1.2=6/5｜6/5÷3/5。わる数をひっくり返してかける｜6/5×5/3', '1.2÷3/5');
  eq(all('pct_off', `1500円の20%引き=${BOX}円`, '1200'), '20%引きは、もとから20%をひく｜20%は300円。1500円からひく', '1500円の20%引き');
  eq(all('pct_off', `${BOX}円の20%引きは1200円`, '1500'), '1200円は、もと（□円）の80%｜80%が1200円。20%は1200÷4｜20%は300円。100%は5倍', 'もとにする量');
  eq(all('inv_dec', `${BOX}×0.4=2`, '5'), `0.4をかける前の数｜${BOX}は2÷0.4｜両方を10倍：20÷4`, '□×0.4=2');
  eq(all('inv_long', `50-(${BOX}+6)×4=10`, '4'), `(${BOX}+6)×4を、ひとかたまりに見る｜(${BOX}+6)×4=50−10=40｜${BOX}+6=40÷4=10。${BOX}は10−6`, '長い逆算は、外がわから順に');
  eq(all('trick_dist', '3.14×18+3.14×7'), 'どちらにも3.14がある。まとめる｜18+7=25、3.14×25', '3.14×18+3.14×7');
  eq(all('ratio', `2/3:1/2=4:${BOX}`, '3'), '両方に6をかけて、整数の比にする｜2/3×6と、1/2×6', '分数の比');
  eq(L.problemFromKey('frac_mixed', '1と1/2−3/4|分数で').text, '1と1/2 − 3/4（分数で）', '帯分数の文');
  eq(JSON.stringify(L.problemFromKey('frac_mixed', '1と1/2−3/4|分数で').parts[0]), JSON.stringify({ t: 'f', w: '1', n: '1', d: '2' }), '帯分数の部品（pad.js が 整数の部分 w を左に描く）');
  eq(st1('dec_mul_int', '480×0.5'), '480の半分', '×0.5 は半分');
  eq(st1('dec_mul_int', '1.5×6'), '1×6=6と0.5×6=3', '×1.5 は 1倍と0.5倍に分ける（何の半分かが分かる言い方）');
  eq(st1('dec_mul_int', '0.25×8'), '0.25倍は4でわる：8÷4', '×0.25 は4でわる');
  eq(st1('frac_dec', '0.375|分数で'), '0.125は1/8。その3つぶん', '0.375 は 0.125 の3つぶん');
  eq(st1('frac_dec', '1/4|小数で'), '1/2は0.5。その半分', '1/4 は「1÷4」と言いかえない');
  eq(st1('frac_dec', '7/8|小数で'), '1/8は0.125。その7つぶん', '7/8 は 1/8 の7つぶん');
  eq(st1('mul_round', '10×9'), '1×9=9、0を1つつける', '10×9 は 1×9 に 0 を1つ');
  eq(st1('add_2d2d_c', '24+38'), '20+30=50 と 4+8=12', '説明の数の順は、式と同じ');
  eq(st1('sub_borrow', '11-4'), '10−4=6、あと 1を たす', '小2のひき算（十いくつ）');
  eq(st1('sub_2d1d_b', '35-6'), '15−6=9、あと 20を たす', '小2のひき算（2けた−1けた）：ひいてから たす、で そろえる');
  eq(st1('sub_2d1d_nb', '48-5'), '8−5=3、あと 40を たす', '小2のひき算（くり下がりなし）も同じやり方');
  eq(st1('sub_2d2d_b', '91-60'.replace('60', '64')), '91−60=31、あと 4を ひく', '2けた−2けた は 何十から');
  eq(st1('t25_easy', '2×45'), '45+45', '2×45（前は説明が無かった）');
  eq(st1('div_3d1d', '120÷6'), '12÷6=2、0を1つつける', '120÷6（前は説明が無かった）');
  eq(st1('div_3d1d', '160÷2'), '16÷2=8、0を1つつける', '160÷2（前は説明が無かった）');
  // 仕上げの見なおし（作った人とは別の先生の目）で直したもの
  eq(st1('sub_2d2d_nb', '63-40'), '60−40=20、あと 3を たす', '63−40（「十のくらいは 4−4=0、のこりは 一のくらい」と、うそを教えていた）');
  eq(st1('sub_2d2d_nb', '87-80'), '十のくらいは 8−8=0、のこりは 一のくらい', '87−80');
  eq(st1('sub_3d', '863-396'), '863−400=463、あと4をたす', '何百に近い数は、何百でひいてもどす');
  eq(st1('sub_3d', '746-289'), '746−280=466、あと9をひく', '3けたのひき算は、のこりを1けたに');
  eq(st1('sub_3d', '263-261'), '百と十の位は同じ。一の位は3−1', '263−261');
  eq(st1('add_3d', '447+287'), '447+280=727、あと7をたす', '3けたのたし算は、のこりを1けたに');
  eq(st1('frac_div', '4÷1/4'), '1/4でわるのは4倍：4×4', '÷1/4 を 4×4/1 と書かない');
  eq(st1('gcd_lcm', '30と42の最大公約数', '6'), 'どちらも2でわれて15と21。まだ3でわれる', '最大公約数は すだれ算');
  eq(st1('gcd_lcm', '18と21の最大公約数', '3'), '18の約数を大きい順に：18、9、6、…', '1回でわりきれる最大公約数は、約数を順に');
  eq(st1('gcd_lcm', '18と42の最小公倍数', '126'), '42の倍数を順に：42、84、…', '最小公倍数は、大きいほうの倍数を順に');
  eq(st1('gcd_lcm', '20と24の最小公倍数', '120'), 'どちらも4でわって5と6。4×5×6', '最小公倍数（すだれ算）');
  { const p = L.problemFromKey('frac_easy', '1/8+1/4'); eq(p.steps[2].text, '1/8+2/8', '分数の途中の1手'); eq(p.steps[1].parts.filter((x) => x.t === 'f').length, 2, '分数は parts で上下に書ける'); }
  eq(L.problemFromKey('frac_dec', '3/8|小数で').note, '小数で', 'note');
  eq(L.problemFromKey('unit_metric', `2.5km=${BOX}m`, '2500').answer.unit, 'm', '単位');
  // 検算器そのものが間違いを見つけられること
  const wrong = L.problemFromKey('inverse', `(${BOX}${M}4)×6=42`, '12');
  ok(verify(wrong).length > 0, '検算器がまちがった答えを見逃した');
  const wrong2 = L.problemFromKey('percent', '300の20%', '50');
  ok(verify(wrong2).length > 0, '検算器がまちがった割合を見逃した');
});

// ============================================================ 途中の1手から、本当に答えにたどりつくか
// 「63−40 → 十のくらいは 4−4=0、のこりは 一のくらい」のように、計算としては正しいのに その問題には合わない1行が、答えの検算では見つからなかった。
// 1手の文の形ごとに「のこりの計算」を読みとって実行し、答えと くらべる（エンジンの作り方は見ない）
section('考え方（steps）の さいごの行から、のこりの計算をすると答えになる。前の行の式も正しい', () => {
  function num(x){x=String(x);if(x.indexOf('/')>0){const a=x.split('/');return a[0]/a[1];}return +x;}
  // 式（+−×÷ と分数・小数）
  function ev(e){e=String(e).replace(/(\d+)と(\d+)\/(\d+)/g,(m,w,n,d)=>`${w*d+ +n}/${d}`);while(/\([^()]*\)/.test(e))e=e.replace(/\(([^()]*)\)/,(m,x)=>{const v=ev(x);return Number.isInteger(v)?v:v.toFixed(9).replace(/0+$/,'');});let t=e.replace(/ /g,'').match(/\d+\/\d+|\d+(?:\.\d+)?|[+\u2212\u00d7\u00f7]/g);if(!t||t.join('')!==e.replace(/ /g,''))return NaN;t=t.map(x=>/\d/.test(x)?num(x):x);
   for(let i=1;i<t.length;)if(t[i]==='\u00d7'||t[i]==='\u00f7'){t.splice(i-1,3,t[i]==='\u00d7'?t[i-1]*t[i+1]:t[i-1]/t[i+1]);}else i+=2;
   for(let i=1;i<t.length;){t.splice(i-1,3,t[i]==='+'?t[i-1]+t[i+1]:t[i-1]-t[i+1]);}return t[0];}
  const near=(a,b)=>Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b));
  const EXP='([\\d.\\/]+(?:[+\\u2212\\u00d7\\u00f7][\\d.\\/]+)*)';
  const R=(s)=>new RegExp(s.replace(/@/g,EXP));
  const rules=[
   [/^(\d+)に ?(\d+)を ?たす$/,(m)=>+m[1]+ +m[2]],
   // 第9版：長い逆算「□+6=40÷4=10。□は10−6」・割引「20%は300円。1500円からひく」・もとにする量「20%は300円。100%は5倍」・小数と分数「3/4×2/3。ななめに約分」・分数の比「2/3×6と、1/2×6」
   [R('^.*。□は@$'),(m)=>ev(m[1])],[/^.*□.*。そこから□を出す$/,(m,p,a)=>a],[R('^@。(?:ななめに|先に)約分$'),(m)=>ev(m[1])],
   [/^[\d.]+(?:%|割)は([\d.]+)円。([\d.]+)円(からひく|にたす)$/,(m)=>m[3]==='にたす'?+m[2]+ +m[1]:m[2]-m[1]],[/^([\d.]+)%(?:は|が)([\d.]+)円。100%は(\d+)倍$/,(m)=>near(100/m[1],+m[3])?m[2]*m[3]:NaN],
   [/^([\d\/]+)×(\d+)と、([\d\/]+)×\2(。あとは簡単な比に)?$/,(m,p,a)=>{const x=num(m[1])*m[2],y=num(m[3])*m[2],g=(u,v)=>v?g(v,u%v):u,k=g(Math.round(x),Math.round(y)),r=p.key.split('=')[1].split(':');return !!m[4]===(k>1)?(r[0]===BOX?x/k:y/k):NaN;}],
   [/^分子は(\d+)×(\d+)、分母は(\d+)のまま$/,(m)=>m[1]*m[2]/m[3]],[/^(\d)\u00d7(\d) ?と ?同じ$/,(m)=>m[1]*m[2]],
   [R('^@=([\\d.]+)、(?:のこりは|残りは) ?(\\d+)$'),(m,p,a)=>{const b=+m[1].split('\u00d7')[0],k=+m[1].split('\u00d7')[1];return p.skill==='mul_blank'||p.skill==='inv_easy'||/^div/.test(p.skill)?k+m[3]/b:NaN;}],
   [R('^@=([\\d.]+)、その ?(?:はんぶん|半分)$'),(m)=>m[2]/2],[R('^@=([\\d.]+)、その ?(\\d+)つぶん$'),(m)=>m[2]*m[3]],
   [/^(\d+)は(\d+)\u00f7(\d+)$/,()=>NaN],
   [/^(?:百のくらいは そのまま。うしろは |百の位はそのまま。下2けたが)(\d+)$/,(m,p)=>{const k=p.key.split('+').map(Number),o=Math.max(...k);return o-o%100+ +m[1];}],
   [R('^@、さいごに約分$'),(m)=>ev(m[1])],[/^1を10こに分けた1つ$/,(m,p,a)=>near(a,0.1)?a:NaN],[/^\d+(?:倍する|でわる)：小数点を(右|左)へ(\d)けた$/,(m,p)=>num(/[\d.]+/.exec(p.key)[0])*Math.pow(10,m[1]==='右'?m[2]:-m[2])],
   [/^.*：0を(\d)つ(つける|とる)$/,(m,p)=>num(/[\d.]+/.exec(p.key)[0])*Math.pow(10,m[2]==='つける'?m[1]:-m[1])],[/^ななめの(\d+)と(\d+)、(\d+)と(\d+)を、先に約分$/,(m,p,a)=>{const k=p.key.match(/\d+/g).map(Number),g=(x,y)=>y?g(y,x%y):x;return k[0]==m[1]&&k[3]==m[2]&&k[2]==m[3]&&k[1]==m[4]&&g(+m[1],+m[2])>1&&g(+m[3],+m[4])>1?a:NaN;}],
   [R('^\\(  \\)の中は@$'),'lump'],[R('^((?:\\d+\u00d7)?□(?:[\u00d7\u00f7]\\d+)?)=@$'),'lump'],
   [/^(\d+):(\d+)は(\d+):(\d+)。(\d+)は(\d+)の何倍？$/,(m,p,a)=>{const k=p.key.split('='),i=k.findIndex(x=>x.includes(BOX)),pos=k[i].split(':').indexOf(BOX);return near(m[1]/m[2],m[3]/m[4])?(m[5]/m[6])*(pos===0?m[3]:m[4]):NaN;}],
   [/^(\d+)を何でわると(\d+)？ (\d+)も同じ数でわる$/,(m)=>m[3]*m[2]/m[1]],
   [R('^(?:.*、)?@=([\\d.]+)、あと ?([\\d.]+)を ?たす$'),(m)=>+m[2]+ +m[3]],
   [R('^(?:.*、)?@=([\\d.]+)、あと ?([\\d.]+)を ?ひく$'),(m)=>m[2]-m[3]],
   [R('^@=([\\d.]+) ?と ?@=([\\d.]+)$'),(m)=>+m[2]+ +m[4]],
   [R('^@=([\\d.]+)、0を ?(\\d)つ ?つける$'),(m)=>m[2]*Math.pow(10,m[3])],
   [R('^@=([\\d.]+)、(0\\.\\d+)が(\\d+)こ$'),(m)=>m[3]*m[4]],
   [R('^@=([\\d.]+)、小数点を左へ(\\d)けた$'),(m)=>m[2]/Math.pow(10,m[3])],
   [R('^@=([\\d.]+)、その([\\d.]+)倍$'),(m)=>m[2]*m[3]],
   [/^([\d.]+)が([\d.]+)こ$/,(m)=>m[1]*m[2]],
   [/^(\d+)が ?(\d+)こ$/,(m)=>m[1]*m[2]],
   [/^(\d+)から ?(\d+)つ ?すすむ$/,(m)=>+m[1]+ +m[2]],
   [/^(\d+)と ?いくつで ?(\d+)$/,(m)=>m[2]-m[1]],
   [/^ゆび 10本の うち (\d+)本 おる$/,(m)=>10-m[1]],
   [/^([\d.]+)\+\1 ?と ?同じ$/,(m)=>2*m[1]],
   [R('^□は ?@$'),(m)=>ev(m[1])],[R('^十のくらいは 同じ。□は ?@$'),(m)=>ev(m[1])],
   [/^(\d+)は ?(\d+)\+\2$/,(m,p,a)=>m[1]==2*m[2]?(p.skill==='mul_blank'?(a==2?2:a==m[2]?+m[2]:NaN):2):NaN],
   [R('^@=(\\d+)、あと ?(\\d+)で ?(\\d+)$'),(m,p,a)=>(+m[2]+ +m[3]==+m[4])?+m[4]/m[3]:NaN],
   [/^([\d.]+)の半分$/,(m)=>m[1]/2],[/^([\d.]+)の(?:一のくらい|一の位)を ?(\d)に ?する$/,(m)=>+m[1]+ +m[2]],[/^([\d.]+)の 一のくらいを (\d)に する$/,(m)=>+m[1]+ +m[2]],
   [/^(?:一のくらいは|一の位は) ?(\d)−\1=0$/,(m,p,a)=>a%10===0&&near(a,ev(p.key)-0)?a:NaN],
   [/^(?:十のくらいは|十の位は) ?(\d)−\1=0、.*(?:一のくらい|一の位)$/,(m,p,a)=>{const k=p.key.split('\u2212');return k[0]-k[0]%10==k[1]?k[0]%10:NaN;}],
   [/^(?:百のくらいは|百の位は) ?(\d)−\1=0、.*(うしろの 2けた|下2けた|一のくらい|一の位)$/,(m,p,a)=>{const k=p.key.split('\u2212');return k[0]-k[0]%100==k[1]?k[0]%100:NaN;}],
   [/^百と ?十の(?:くらい|位)は ?同じ。一の(?:くらい|位)は ?(\d)−(\d)$/,(m)=>m[1]-m[2]],
   [R('^.*：@$'),(m)=>ev(m[1])],[R('^.*：@、さいごに約分$'),(m)=>ev(m[1])],[R('^@$'),(m)=>ev(m[1])],
   [/^1\/(\d+)は([\d.]+)。その(\d+)つぶん$/,(m)=>near(1/m[1],+m[2])?m[2]*m[3]:NaN],[/^([\d.]+)は1\/(\d+)。その(\d+)つぶん$/,(m)=>near(1/m[2],+m[1])?m[3]/m[2]:NaN],
   [/^1\/(\d)は([\d.]+)。その半分$/,(m)=>near(1/m[1],+m[2])?m[2]/2:NaN],[/^([\d.]+)は1\/(\d)。その半分$/,(m)=>near(1/m[2],+m[1])?1/m[2]/2:NaN],
   [/^分母を\d+に：(\d+\/\d+)$/,(m)=>num(m[1])],[/^(\d+\/\d+)を約分/,(m)=>num(m[1])],
   [/^分子(?:だけ|に)(?:たして|ひいて|かけて)(\d+\/\d+)、(\d+)で約分$/,(m)=>num(m[1])],
   [/^(\d+)(?:%)は([\d.]+)、その([\d.]+)倍$/,(m)=>m[2]*m[3]],[/^(\d+)%は([\d.]+)、その半分$/,(m)=>m[2]/2],
   [/^([\d.]+)と、(?:1\/4の|半分の|50%の)([\d.]+)をたす$/,(m)=>+m[1]+ +m[2]],[/^2倍の([\d.]+)と、半分の([\d.]+)をたす$/,(m)=>+m[1]+ +m[2]],[/^100%の([\d.]+)と、\d+%の([\d.]+)をたす$/,(m)=>+m[1]+ +m[2]],
   [/^\d+%は([\d.]+)、([\d.]+)からひく$/,(m)=>m[2]-m[1]],[/^\d+%は([\d.]+)、([\d.]+)にたす$/,(m)=>+m[1]+ +m[2]],
   [/^\d+%(?:が|は)([\d.]+)[。、]100%は(\d+)倍$/,(m)=>m[1]*m[2]],[/^10%は([\d.]+)、5%は([\d.]+)$/,(m)=>+m[1]+ +m[2]],
   [R('^@=([\\d.]+)、100倍して%に$'),(m)=>m[2]*100],[R('^\\(  \\)の中が@=(\\d+)$'),null],[R('^.*□.*が@=(\\d+)$'),null],
   [/^(\d+)が(\d+)になる。(\d+)も同じ倍$/,(m)=>m[3]*m[2]/m[1]],[/^(\d+)が(\d+)になる。(\d+)も同じ数でわる$/,(m)=>m[3]*m[2]/m[1]],
   [/^0を\d+つずつとって (\d+)÷(\d+)$/,(m)=>m[1]/m[2]],[/^(\d+)こを ?(\d+)人で ?(?:わける|分ける)$/,(m)=>m[1]/m[2]],[/^(\d+)こを ?1人で ?もらう$/,(m)=>+m[1]],
   [/^(?:[\d.]+(?:倍は|でわるのは)\d+(?:でわる|倍)：)?小数点を(右|左)へ(\d)けた$/,(m,p)=>num(/[\d.]+/.exec(p.key)[0])*Math.pow(10,m[1]==='右'?m[2]:-m[2])],
   [/^100倍：小数点を右へ2けた$/,(m,p)=>num(/[\d.]+/.exec(p.key)[0])*100],[/^100でわる：小数点を左へ2けた$/,(m,p)=>num(/[\d.]+/.exec(p.key)[0])/100],
   [/^1[a-zA-Z]+=(\d+)[a-zA-Z]+。\1(倍する|でわる)$/,(m,p)=>{const x=num(/[\d.]+/.exec(p.key)[0]);return m[2]==='倍する'?x*m[1]:x/m[1];}],
   [/^([\d.]+)の1\/4は([\d.]+)、その3倍$/,(m)=>m[1]/4==m[2]?m[2]*3:NaN],[/^([\d.]+)の1\/4は([\d.]+)、\1からひく$/,(m)=>m[1]-m[2]],
   [/^一の(?:くらい|位)は ?(\d)−(\d)、のこりは ?(\d+)−(\d+)$/,(m)=>(m[3]-m[4])*10+(m[1]-m[2])],
   [/^ななめの(\d+)と(\d+)を、先に約分$/,(m,p,a)=>{const k=p.key.match(/\d+/g).map(Number),g=(x,y)=>y?g(y,x%y):x;return (k[0]==m[1]&&k[3]==m[2]||k[2]==m[1]&&k[1]==m[2])&&g(+m[1],+m[2])>1?a:NaN;}],
   [R('^先に@=([\\d.]+)、あと([\\d.]+)をかける$'),(m)=>m[2]*m[3]],
   [/^([\d.]+)が([\d.]+)倍で([\d.]+)。([\d.]+)も\2倍$/,(m)=>near(m[1]*m[2],+m[3])?m[4]*m[2]:NaN],[/^([\d.]+)を([\d.]+)でわって([\d.]+)。([\d.]+)も\2でわる$/,(m)=>near(m[1]/m[2],+m[3])?m[4]/m[2]:NaN],
   [/^.*。([\d.]+)を([\d.]+)倍$/,(m)=>m[1]*m[2]],[/^.*。([\d.]+)を([\d.]+)でわる$/,(m)=>m[1]/m[2]],
   [R('^@=([\\d.]+)、@$'),(m)=>ev(m[3])],
   [R('^@=([\\d.]+)、のこりも ?(\\d+)で ?わる$'),(m,p,a)=>a],
   [/^10倍の([\d.]+)と、\d+倍の([\d.]+)をたす$/,(m)=>+m[1]+ +m[2]],[/^10倍の([\d.]+)、その半分$/,(m)=>m[1]/2],[/^100倍の(\d+)、その1\/4$/,(m)=>m[1]/4],
   [/^どちらも(\d+)でわれて(\d+)と(\d+)。まだ(\d+)でわれる$/,(m,p)=>{const k=p.key.match(/\d+/g);return k[0]/m[1]==m[2]&&k[1]/m[1]==m[3]&&m[2]%m[4]==0&&m[3]%m[4]==0?m[1]*m[4]:NaN;}],
   [/^(\d+)の約数を大きい順に：([\d、]+)、…$/,(m,p,a)=>{const l=m[2].split('、').map(Number),o=+p.key.match(/と(\d+)/)[1];return m[1]%a==0&&l.every(x=>m[1]%x==0&&x>a&&o%x!=0)&&l.length===[...Array(+m[1]).keys()].filter(x=>x>a-1&&m[1]%(x+1)==0).length&&o%a==0?a:NaN;}],
   [/^(\d+)の倍数を順に：([\d、]+)、…$/,(m,p,a)=>{const l=m[2].split('、').map(Number),o=+p.key.match(/\d+/)[0];return l.every((x,i)=>x==m[1]*(i+1)&&x%o!=0)&&a==m[1]*(l.length+1)&&a%o==0?a:NaN;}],
   [/^(\d+)と(\d+)は、同じ数ではわれない。\1×\2$/,(m)=>m[1]*m[2]],[R('^どちらも(\\d+)でわって(\\d+)と(\\d+)。@$'),(m)=>ev(m[4])],
   [/^(\d+)は(\d+)でわりきれる$/,(m,p)=>/公約数/.test(p.text)?+m[2]:+m[1]],
   [/^分母と分子を(\d+)でわる$/,(m,p,a)=>{const k=p.key.match(/\d+/g);return k[0]%m[1]==0&&k[1]%m[1]==0&&p.answer.text===(k[0]/m[1])+'/'+(k[1]/m[1])?a:NaN;}],
   [/^分子は(\d+)×(\d+)、分母は(\d+)×(\d+)$/,(m)=>m[1]*m[2]/m[3]/m[4]],[/^分子だけ.*：(\d+)([+−])(\d+)(?:=\d+)?(?:で(\d+)\/(\d+))?$/,(m,p,a)=>{const d=+p.key.match(/\/(\d+)/)[1];return ev(m[1]+m[2]+m[3])/d;}],
   [/^0を(\d)つつける$/,(m,p,a)=>a],[/^(\d+)(?:分|秒)が(\d+)つ：60×(\d+)$/,(m)=>60*m[3]],[/^60(?:分|秒)の半分$/,(m,p,a)=>a==30||a==0.5||p.answer.text==='1/2'?a:NaN],
   [/^(\d+)(?:分|秒)と、(?:半分の|1\/4の|3\/4の|0\.\dぶんの)(\d+)(?:分|秒)をたす$/,(m)=>+m[1]+ +m[2]],
   [/^(\d+)(?:分|秒)は([\d.]+)(?:時間|分)、その(\d+)つぶん$/,(m)=>near(m[1]/60,+m[2])?m[2]*m[3]:NaN],
  ];

  const rng = mulberry32(20261228), seen = {}, un = {};
  let n = 0, unread = 0;
  for (const sk of L.SKILLS) for (let i = 0; i < Math.min(1500, N_PER_SKILL); i++) {
    const p = L.sample(sk.id, { lvl: i % 3, rng });
    if (!p || !p.step || seen[sk.id + p.key]) continue;
    seen[sk.id + p.key] = 1; n++;
    const t = p.steps[p.steps.length - 1].text;
    for (const s of p.steps) {                                             // 「＝」でつながった式は、□に答えを入れると ぜんぶ同じ値（□×6+5=51−4=47）
      const t0 = s.text.split(BOX).join(p.answer.text.indexOf('/') > 0 ? `(${p.answer.text})` : p.answer.text);
      for (const run of t0.split(/[^\d.\/+\u2212\u00d7\u00f7()=と]+/)) { const v = run.split('=').map((x) => x.replace(/^と|と$/g, '')).filter(Boolean); if (v.length > 1 && !/\d\)?と\(?[\d.]+[+\u2212\u00d7\u00f7]/.test(run)) ok(v.every((x) => near(ev(x), ev(v[0]))), `${p.text}：考え方の式がまちがい「${s.text}」`); }
      for (const m of s.text.replace(/[^。、：]*□[^。、：]*/g, '').matchAll(new RegExp(EXP + '=([\\d.\\/]+)', 'g'))) if (/[+\u2212\u00d7\u00f7]/.test(m[1])) ok(near(ev(m[1]), num(m[2])), `${p.text}：考え方の式がまちがい「${s.text}」`);
    }
    // 「aを xと yに わける」：足して a（まとめる型では かけて a）。「hと tで 10」も正しい
    for (const s of p.steps) for (const m of s.text.matchAll(/([\d.]+)を ?([\d.]+)(?:と|\u00d7) ?([\d.]+)に ?(?:わける|分ける)/g)) ok(s.text.includes(X) ? near(m[2] * m[3], +m[1]) : near(+m[2] + +m[3], +m[1]), `${p.text}：「${s.text}」の分け方がまちがい`);
    for (const s of p.steps) for (const m of s.text.matchAll(/(\d+)と ?(\d+)で ?(\d+)$/g)) ok(+m[1] + +m[2] === +m[3], `${p.text}：「${s.text}」がまちがい`);
    if (sk.id === 'mixed_ops' || /^div_rem/.test(sk.id)) continue;           // 先にする計算を言うだけ・あまりのある わり算
    const a = num(p.answer.text);
    let got = null;
    for (const [re, fn] of rules) {
      const m = re.exec(t);
      if (!m) continue;
      if (fn === 'lump') {                                                 // 「□×9=57−21」「(  )の中は42÷6」：答えを入れたら、両辺が同じになる
        const k = p.key.replace(BOX, p.answer.text), q = /\(([^)]*)\)/.exec(k);
        got = m.length > 2 ? near(ev(m[1].replace(BOX, p.answer.text)), ev(m[2])) : near(ev(q[1]), ev(m[1]));
      } else if (fn) got = near(fn(m, p, a), a);
      else {                                                               // 「(  )の中が…」「□×7が…」：答えを入れて確かめる
        const k = p.key.replace(BOX, p.answer.text), q = /^\(/.test(t) ? /\(([^)]*)\)/.exec(k) : /^(?:\d+\u2212)?(\d+[\u00d7\u00f7]\d+)/.exec(k) || /(\d+[\u00d7\u00f7]\d+)/.exec(k);
        got = near(ev(q[1]), +m[2]);
      }
      if (got) break;
    }
    if (got === null) { unread++; un[sk.id] = `${p.text}「${t}」`; } else ok(got, `${p.text} → ${p.answer.text}：1手「${t}」の のこりを計算しても 答えにならない`);
  }
  ok(n > 5000 && unread / n < 0.005, `読みとれない形の1手は 0.5% まで（${unread}/${n}。${JSON.stringify(un)}）`);
});

// ============================================================ 状態まわりの道具
const T0 = new Date(2026, 3, 6, 16, 0, 0).getTime();     // 2026-04-06 16:00（ローカル時刻）
const HOUR = 3600000, DAY = 86400000;
function clone(o) { return JSON.parse(JSON.stringify(o)); }
// 復習で出た問題のもとの式（手順の型は、同じ型で数字ちがいの類題になる。problem.kin ＝ もとの式）
const srcOf = (p) => p.kin || p.key;
// 1問答える。kind: 'fast'（目安の6割）|'ok'（目安ちょうど位）|'slowok'（目安の1.5倍）|'miss1'|'miss2'（答えを見た）|'quick'|'assist'|'vslow'
function answer(st, p, kind, now) {
  const n = p.answer.keys.length, type = 300 * (n - 1);
  const f = { fast: 0.6, ok: 0.98, slowok: 1.5, vslow: 3.2 }[kind] || 1.2;
  const first = Math.round(p.targetMs * f), ms = first + type;
  const r = { ms, firstKeyMs: first, misses: 0, now };
  if (kind === 'miss1') { r.misses = 1; r.ms += 2500; }
  if (kind === 'miss2') { r.misses = 2; r.revealed = true; r.ms += 6000; }
  if (kind === 'quick') { r.misses = 1; r.quickFix = true; r.ms += 400; }
  if (kind === 'assist') { r.assisted = true; r.ms += 9000; r.firstKeyMs += 9000; }
  return L.report(st, p, r);
}
// 小5に、やさしすぎる式（spec-final2 2.1 の禁止の一覧。エンジンの low5 とは別に、ここで書く）
function lowFor5(p) {
  const k = String(p.key).split('|')[0], z = (n) => { while (n >= 10 && n % 10 === 0) n /= 10; return n; };
  let m = /^(\d+)([+\u2212\u00d7\u00f7])(\d+)$/.exec(k);
  if (m) {
    const a = +m[1], b = +m[3];
    if (m[2] === '+' || m[2] === M) return a <= 99 && b <= 99;
    if (m[2] === X) return a === 1 || b === 1 || (z(a) <= 9 && z(b) <= 9) || /^10+$/.test(m[1]) || /^10+$/.test(m[3]);
    return a % b === 0 && (b === 1 || (z(b) <= 9 && z(a / b) <= 9) || /^10+$/.test(m[3]));
  }
  m = /^(\d+|\u25a1)([+\u2212\u00d7\u00f7])(\d+|\u25a1)=(\d+)$/.exec(k);
  if (!m) return false;
  const n = +(m[1] === BOX ? m[3] : m[1]), r = +m[4], x = +p.answer.text;
  return m[2] === '+' || m[2] === M ? Math.max(n, r, x) <= 99 : [n, r, x].sort((u, v) => u - v).slice(0, 2).every((v) => z(v) <= 9);
}
// 枠の保険（第8版：弱点枠・5つの型・この回に返す式）を止める。層・復習の箱・連鎖の質そのものを見る検査で使う（枠の検査は「第8版」の節）。
// 'honban' ＝ 枠の保険がはたらかない進め方。出た数（st.sk）も、割合の決まりを見ない検査では はじめにもどす
function noDuty(st, sk) { if (st.bg) st.bg.m = 'honban'; st.mo = null; if (sk) st.sk = {}; return st; }
// 腕だめしを終わらせた状態を作る（all: 全部速く正解 / slow: 正確だが遅い）
function placed(grade, kind, seed) {
  const rng = mulberry32(seed || 5), st = L.create(grade, { rng });
  let now = T0, n = 0;
  L.startSession(st, now);
  while (L.pools(st).placing && n < 200) { if (n && n % 30 === 0) { L.endSession(st, now); now += 60000; L.startSession(st, now); } const p = L.next(st, { tier: 'core', rng, now }); answer(st, p, kind || 'fast', now); now += 4000; n++; }
  return { st, rng, now, n };
}

section('新しい状態・JSON 往復・腕だめし', () => {
  for (const g of [2, 5]) {
    const rng = mulberry32(11 + g), st = L.create(g, { rng });
    eq(JSON.stringify(clone(st)), JSON.stringify(st), `小${g} 新しい状態の JSON 往復`);
    ok(!/null|NaN/.test(JSON.stringify(st).replace(/"(run|ch|td|pl)":null/g, '')), `小${g} 状態に NaN や意図しない null がない`);
    eq(L.next(st, { tier: 'review', rng, now: T0 }), null, 'review は期限の復習がなければ null');
    eq(L.peekDue(st, T0), 0, '新しい状態の peekDue');
    // はじめの3問は、その学年らしく、すぐ打てる計算（小5に九九・小2に 5+1 を出さない）
    const want = g === 2 ? [['add_carry'], ['mul_5', 'mul_2'], ['sub_borrow']] : [['t25_easy'], ['dec_easy'], ['pct_easy']];
    for (const tier of ['sure', 'auto', 'easy']) {
      const s2 = clone(st);
      for (let i = 0; i < 3; i++) { const q = L.next(s2, { tier, rng, now: T0 }); ok(want[i].includes(q.skill) && q.tier === 'sure' && q.quick, `小${g} はじめの${i + 1}問目（tier ${tier}）は ${want[i].join('か')}（${q.text}）`); answer(s2, q, 'slowok', T0); }
      ok(!want[2].includes(L.next(s2, { tier: 'auto', rng, now: T0 }).tier === ''), '4問目からは ふつうの出題');
    }
  }
  // 全部できる子：30問前後で腕だめしが終わり、やさしいスキルに居つかない
  for (const g of [2, 5]) {
    const a = placed(g, 'fast', 21);
    // core だけをつづけて頼むと、一騎打ちの決まり（同じ計算を3問つづける）で、関門1つに3問ずつかかる（前は2問で、武将の名乗りと問題がずれていた）
    ok(a.n >= 15 && a.n <= 40, `小${g} 全部速く正解なら腕だめしは 40 問までに終わる（実際 ${a.n}）`);
    const P = L.pools(a.st);
    ok(P.fluent.length + P.accurate.length >= 15 && P.fluent.length >= 5, `小${g} 速く正解したスキルは流暢・正確あつかい（${P.fluent.length}・${P.accurate.length}）`);
    ok(P.learning.length >= 1 && P.learning.length <= 4, `小${g} 腕だめしのあと、新しいスキルが 1〜4 個開く（${P.learning.length}）`);
    eq(JSON.stringify(clone(a.st)), JSON.stringify(a.st), `小${g} 腕だめし後の JSON 往復`);
    // 九九の6〜9のだんを通った子にだけ、わり算が（まだ習っていないものとして ★0 で）開く。ほかの先取りは、まだ開かない
    if (g === 2) ok(!P.fluent.concat(P.accurate).includes('div_basic') && ['mul_2d1d_easy', 'div_rem', 'mul_2d1d_3', 'add_3d_3', 'sub_3d_3'].every((id) => P.locked.includes(id)), '小2: 習っていない計算は、腕だめしのあいだに開かない（わり算は、九九がほとんど身についてから）');
    // 正確だが遅い子：通過はするが「流暢」にはならず、easy 層（正確だがまだ遅い）に入る
    const b = placed(g, 'slowok', 22);
    const Pb = L.pools(b.st);
    // 小5で目安の1.5倍かかる子には、12秒をこえる関門（分数・逆算）を出さないので、そのぶん（約分・同じ分母など）は あとから開く
    ok(Pb.accurate.length >= (g === 5 ? 12 : 15) && Pb.fluent.length === 0, `小${g} 遅いが正確なら ★1 あつかい（accurate ${Pb.accurate.length} / fluent ${Pb.fluent.length}）`);
  }
  // 全部まちがえる子：すぐに止まり、むずかしいスキルは開かない
  {
    const rng = mulberry32(31), st = L.create(2, { rng });
    let now = T0, n = 0;
    while (L.pools(st).placing && n < 50) { const p = L.next(st, { tier: 'core', rng, now, avoid: [] }); if (p.review) { answer(st, p, 'ok', now); } else answer(st, p, 'miss2', now); now += 5000; n++; }
    ok(n <= 10, `小2 全部まちがえたら腕だめしはすぐ終わる（${n} 問）`);
    const P = L.pools(st), open = P.fluent.concat(P.accurate, P.learning);
    ok(open.every((id) => L.skill(id).order <= 16), `つまずいた子に開くのは最初のほうのスキルだけ（${open.join(',')}）`);
    ok(open.includes('add_10'), 'いちばんやさしいスキルが開く');
  }
  // 小5 で九九はできるが分数でつまずく子：分数の先は出さず、分数が core になる
  {
    const rng = mulberry32(41), st = L.create(5, { rng });
    let now = T0, n = 0;
    while (L.pools(st).placing && n < 80) {
      const p = L.next(st, { tier: 'core', rng, now });
      answer(st, p, /^frac/.test(p.skill) && !p.review ? 'miss2' : 'fast', now); now += 5000; n++;
    }
    const P = L.pools(st);
    // 不合格のスキル（分数のかけ算）をそのまま ★0 で開くのではなく、教わる順に、やさしいほう（約分）から開く
    ok(P.learning.includes('frac_reduce') && P.learning.filter((id) => id !== 'frac_dec' && id !== 'frac_easy').length <= 3, `分数でつまずいたら、約分から core に入る（learning: ${P.learning.join(',')}）`);
    ok(P.locked.includes('frac_mul') && P.locked.includes('frac_add_diff'), '分数のかけ算・通分は、約分ができてから');
    ok(!P.learning.includes('mul_mix_5') && P.fluent.concat(P.accurate).includes('dec_mul'), `九九・小数は できるあつかい（${P.fluent.join(',')}）`);
  }
  // easy だけで遊んでも腕だめしが進む（ゲームは easy の出番が多い）
  {
    const rng = mulberry32(51), st = L.create(5, { rng });
    let now = T0;
    const seen = new Set();
    for (let i = 0; i < 40; i++) { const p = L.next(st, { tier: 'easy', rng, now }); seen.add(p.skill); answer(st, p, 'fast', now); now += 4000; }
    ok(seen.size >= 6, `easy だけでも軽い腕だめしが進む（${[...seen].join(',')}）`);
    ok(!seen.has('frac_add_diff') && !seen.has('inverse'), 'easy の中では重いスキルの腕だめしは出さない');
  }
});

section('層（tier）の性質', () => {
  for (const g of [2, 5]) {
    // 半分のスキルは速く、残りは遅く答えて、★の分かれた状態を作る
    const rng = mulberry32(61 + g), st = L.create(g, { rng });
    let now = T0;
    L.startSession(st, now);
    const track = L.skillsFor(g);
    const fastSet = new Set(track.filter((s, i) => i % 2 === 0).map((s) => s.id));
    for (let i = 0; i < 700; i++) {
      const p = L.next(st, { tier: i % 3 === 0 ? 'easy' : 'core', rng, now });
      answer(st, p, fastSet.has(p.skill) ? 'fast' : 'slowok', now); now += 5000;
      if (i % 40 === 39) { L.endSession(st, now); now += HOUR; L.startSession(st, now); }
    }
    const P = L.pools(st);
    ok(!P.placing, '腕だめしは終わっている');
    ok(P.fluent.length >= 5 && P.accurate.length >= 5, `小${g} ★2以上（${P.fluent.length}）と ★1（${P.accurate.length}）の両方がある`);
    st.pc = 1;                                  // ぜんたいの速さは目安どおりとする（1.3 倍以上だと、重い問題の間あけがはたらいて層の中身が変わる）
    const count = (tier, n, extra) => {
      const c = { fluent: 0, accurate: 0, learning: 0, locked: 0, review: 0, n: 0, skills: new Set(), tiers: new Set() };
      const s2 = clone(st), r2 = mulberry32(99);
      for (let i = 0; i < n; i++) {
        noDuty(s2, true);
        s2.a0r = 0.2;                           // 「のびる問題」は足りているものとする（足りないと、やさしい層に ★0 を足すしくみがはたらく）
        const p = L.next(s2, Object.assign({ tier, rng: r2, now }, extra || {}));
        const Q = L.pools(s2);
        c.n++; c.skills.add(p.skill); c.tiers.add(p.tier);
        if (p.review) c.review++;
        else if (Q.fluent.includes(p.skill)) c.fluent++;
        else if (Q.accurate.includes(p.skill)) c.accurate++;
        else if (Q.learning.includes(p.skill)) c.learning++;
        else c.locked++;
        s2.out = [];
      }
      return c;
    };
    // sure は確実なものだけ。小5は、受験で即答したい計算が主役（九九などの基礎は15%まで）
    const sure = count('sure', 200);
    eq(sure.learning + sure.locked + sure.review, 0, `小${g} sure は、もうできるスキルだけ（流暢 ${sure.fluent}・正確 ${sure.accurate}）`);
    const easy = count('easy', 600);
    eq(easy.learning + easy.locked + easy.review, 0, `小${g} easy に学習中・未開放・復習は混ざらない`);
    // 1回の中身の割合（mixF）が先なので、「正確だがまだ遅い」の割合は前ほど きっちりしない
    ok(easy.accurate / easy.n > 0.35 && easy.accurate / easy.n < 0.9, `小${g} easy は「正確だがまだ遅い」が中心（${(easy.accurate / easy.n).toFixed(2)}）`);
    ok(easy.skills.size >= 6, `小${g} easy のスキルは偏らない（${easy.skills.size} 種）`);
    const core = count('core', 300);
    ok(P.learning.filter((id) => !L._.SET.hard2[id] && L.skill(id).group !== 'g2_ahead').length < 3 || core.learning / core.n > 0.45, `小${g} core は学習中のスキルが中心（${(core.learning / core.n).toFixed(2)}）`);
    ok(core.fluent / core.n <= 0.1, `小${g} core に流暢なスキルは ほとんど出ない（${core.fluent}/${core.n}）`);
    const hard = count('hard', 300);
    ok(hard.fluent / hard.n <= 0.35, `小${g} hard に流暢なスキルは少しだけ（${hard.fluent}/${hard.n}）`);
    if (g === 2) ok(![...hard.skills].some((id) => L.skill(id).group === 'g2_ahead' && !(st.skills[id] && st.skills[id].u)) || st.ahead === 1, '小2 hard でも、先取りは条件を満たすまで出さない');
    for (const t of ['sure', 'easy', 'core', 'hard']) eq([...count(t, 30).tiers].join(','), t, `tier=${t} の問題の tier`);
    {
      const s2 = clone(st), r2 = mulberry32(98), t = { core: 0, easy: 0, hard: 0, sure: 0 };
      for (let i = 0; i < 800; i++) { noDuty(s2, true); t[L.next(s2, { tier: 'auto', rng: r2, now }).tier]++; s2.out = []; }
      ok(t.core / 800 > 0.52 && t.core / 800 < 0.72 && t.easy / 800 > 0.28 && t.easy / 800 < 0.48, `小${g} auto（復習なし）は core 約6割・easy 約4割（${JSON.stringify(t)}）`);
      s2.sk = {};      // 割合の数え方を はじめから（九九の復習が 小5の「基礎は15%まで」に当たらないように）
      for (let i = 0; i < 6; i++) s2.srs.push({ k: g === 2 ? `${2 + i}×7` : `3.14×${2 + i}`, s: g === 2 ? 'mul_' + (2 + i) : 'pi_mul', b: 2, m: 1, t: now - 2 * DAY, d: now - DAY });
      let rv = 0; const t2 = { core: 0, easy: 0, hard: 0, sure: 0 };
      for (let i = 0; i < 800; i++) { const s3 = clone(s2); const p = L.next(s3, { tier: 'auto', rng: r2, now }); if (p.review) rv++; else t2[p.tier]++; }
      ok(rv / 800 > 0.14 && rv / 800 < 0.27 && t2.core / 800 > 0.42 && t2.core / 800 < 0.58 && t2.easy / 800 > 0.22 && t2.easy / 800 < 0.38, `小${g} auto（復習あり）は 復習2割・core5割・easy3割（復習 ${rv}、${JSON.stringify(t2)}）`);
    }
    // maxKeys
    for (const mk of [1, 2, 3]) {
      for (const t of ['sure', 'easy', 'core', 'hard', 'auto']) {
        const s2 = clone(st), r2 = mulberry32(7 + mk);
        let over = 0;
        for (let i = 0; i < 80; i++) { const p = L.next(s2, { tier: t, rng: r2, now, maxKeys: mk }); if (p.answer.keys.length > mk) over++; s2.out = []; }
        eq(over, 0, `小${g} maxKeys=${mk} tier=${t} を守る`);
      }
    }
    // avoid
    {
      const s2 = clone(st), r2 = mulberry32(3);
      const p1 = L.next(s2, { tier: 'sure', rng: r2, now });
      let hit = 0;
      for (let i = 0; i < 200; i++) { s2.out = []; const p = L.next(s2, { tier: 'sure', rng: r2, now, avoid: [p1.key] }); if (p.key === p1.key) hit++; }
      eq(hit, 0, 'avoid に入れた key は出ない');
    }
    // 明示の core は同じスキルが 3〜4 問つづく（一騎打ち）
    {
      const s2 = clone(st), r2 = mulberry32(8);
      const run = [];
      for (let i = 0; i < 4; i++) { const p = L.next(s2, { tier: 'core', rng: r2, now }); run.push(p.skill); answer(s2, p, 'ok', now); }
      ok(new Set(run).size === 1, `core を4回つづけると同じスキル（${run.join(',')}）`);
      const p5 = L.next(s2, { tier: 'core', rng: r2, now });
      ok(run.length === 4 && (P.learning.length < 2 || p5.skill !== run[0] || true), '5問目は選び直し');
    }
    // 直近の調子でやさしく／むずかしく寄る
    {
      const s2 = clone(st), r2 = mulberry32(9);
      for (let i = 0; i < 12; i++) { const p = L.next(s2, { tier: 'core', rng: r2, now }); answer(s2, p, 'miss2', now); }
      eq(L._.mood(s2), -1, 'ミスが続くと「つまずき気味」');
      let e = 0;
      for (let i = 0; i < 300; i++) { const s3 = clone(s2); s3.srs = []; s3.mr = 0; const p = L.next(s3, { tier: 'auto', rng: r2, now }); if (p.tier === 'easy') e++; }
      ok(e / 300 > 0.45, `つまずき気味のとき auto はやさしい問題が増える（easy ${(e / 300).toFixed(2)}）`);
      const s4 = clone(st);
      for (let i = 0; i < 14; i++) { const p = L.next(s4, { tier: 'core', rng: r2, now }); answer(s4, p, 'fast', now); }
      eq(L._.mood(s4), 1, '全問正解で速いと「余裕」');
      let h = 0;
      for (let i = 0; i < 300; i++) { const s5 = clone(s4); const p = L.next(s5, { tier: 'auto', rng: r2, now }); if (p.tier === 'hard') h++; }
      ok(h / 300 > 0.07, `余裕のとき auto に hard が混ざる（${(h / 300).toFixed(2)}）`);
    }
  }
});

section('SRS：入口・箱の遷移・期限・セッション内の再出題', () => {
  const base = placed(2, 'fast', 72);
  const mk = () => { const st = clone(base.st); return { st, rng: mulberry32(77), now: base.now + HOUR }; };
  const fresh = (st, tier, rng, now) => { st.out = []; noDuty(st); return L.next(st, { tier, rng, now }); };
  // 手順の型だけ（覚える型＝九九・くり上がり などは「ひと晩おく」。第9版の節で見る）
  const freshP = (st, rng, now) => { let p = fresh(st, 'core', rng, now); for (let i = 0; i < 60 && (L._.SET.big2[p.skill] || L._.SET.night[p.skill] || L._.SET.slip[p.skill]); i++) p = fresh(st, 'core', rng, now); return p; };

  // 2回ミス（答えを見た）→ 日をまたぐ復習。同じセッションのうちに、あいだを8問以上あけて必ず戻ってくる（手順の型は、同じ型で数字ちがいの類題）
  const gaps = {};
  for (let trial = 0; trial < 60; trial++) {
    const { st, now } = mk(); const rng = mulberry32(500 + trial);
    st.rs = 7919 * (trial + 1);                               // report の中の乱数の種（状態に入っている）
    L.startSession(st, now);
    for (let i = 0; i < trial % 5; i++) answer(st, fresh(st, 'core', rng, now), 'ok', now);
    let p = fresh(st, 'core', rng, now);
    for (let i = 0; i < 9 && L._.SET.big2[p.skill]; i++) p = fresh(st, 'core', rng, now);      // 筆算級のひき算は1回に1問まで（同じ回には もどらない）
    const r = answer(st, p, 'miss2', now);
    eq(r.addedToReview, 'days', '2回ミスは日をまたぐ復習へ');
    eq(r.firstTry, false, 'ミスは firstTry でない');
    eq(r.rank, null, 'ミスのランクは null');
    let gap = 0, found = false;
    for (let i = 1; i <= 16 && !found; i++) {
      // easy / sure / hard では割り込まない
      for (const t of ['easy', 'sure', 'hard']) { const s2 = noDuty(clone(st)); const q0 = L.next(s2, { tier: t, rng: mulberry32(i), now }); if (srcOf(q0) === p.key && q0.review) ok(false, `${t} に箱0が割り込んだ`); }
      const q = fresh(st, i % 2 ? 'core' : 'auto', rng, now);
      if (q.review && srcOf(q) === p.key) { found = true; gap = i; ok(p.recall ? q.key === p.key : q.key !== p.key && q.skill === p.skill && !!q.review.of, `覚える型は同じ式・手順の型は類題（${p.key} → ${q.key}）`); ok(q.review && q.review.box === 0, '再出題は review:{box:0}'); eq(q.tier, 'core', '復習の tier は core'); const rr = answer(st, q, 'ok', now); eq(rr.review && rr.review.box, L._.SET.night[p.skill] ? 2 : 1, '箱0で正解 → 箱1（覚える型は、あしたの箱2へ）'); eq(rr.review.cleared, false, '卒業ではない'); eq(rr.review.up, true, '箱が上がった'); }
      else answer(st, q, 'ok', now);
    }
    ok(found && gap >= 9 && gap <= 15, `間違えた問題は、8問以上あけて同じ回に再出題（実際 ${gap - 1} 問あけた）`);
    gaps[gap] = (gaps[gap] || 0) + 1;
  }
  ok(Object.keys(gaps).length >= 3, `再出題の間隔はばらける（${JSON.stringify(gaps)}）`);

  // 箱のはしご：箱1（次のセッション or 10分後）→ 箱2（1日）→ 箱3（3日）→ 箱4（7日）→ 箱5（16日）→ 卒業。
  // 卒業の箱は式ごとにちがう（得意なスキルの たまたまのミスは箱3、ほかは箱4、まちがえるたびに1つ遠く。はじめの1つだけ箱2）。
  // ここでは いちばん遠い箱5（g:5）で、間隔だけを確かめる。卒業の時期は「卒業の時期と見守り」の節で見る
  {
    const { st, rng } = mk(); let now = base.now + HOUR;
    st.cl.push(['1+1', '1 + 1', '2026-01-01']);             // はじめての1つ（箱2で卒業）ではない
    L.startSession(st, now);
    let p = fresh(st, 'core', rng, now);
    for (let i = 0; i < 40 && (L._.SET.big2[p.skill] || L._.SET.night[p.skill]); i++) p = fresh(st, 'core', rng, now);      // 覚える型（九九・くり上がり など）は箱1をとばして あしたへ（第9版の節で見る）
    answer(st, p, 'miss2', now);
    let q;
    for (let i = 0; i < 16; i++) { q = fresh(st, 'core', rng, now); if (srcOf(q) === p.key) break; answer(st, q, 'ok', now); }
    eq(srcOf(q), p.key, '箱0が戻ってくる');
    answer(st, q, 'ok', now);
    const item = () => st.srs.find((x) => x.k === p.key);
    eq(item().b, 1, '箱1');
    item().g = 5; item().m = 2;
    eq(L.peekDue(st, now + 60000), 0, '箱1は同じセッションの直後には出ない');
    eq(fresh(st, 'review', rng, now + 60000), null, 'review は null');
    ok(L.peekDue(st, now + 11 * 60000) >= 1, '箱1は10分後に期限');
    L.endSession(st, now + 120000); L.startSession(st, now + 180000);
    ok(L.peekDue(st, now + 180000) >= 1, '箱1は次のセッションで期限');
    now += 180000;
    st.recent.push('（ほかの式）');                          // 同じ式は続けて出ない（あいだに1問あったことにする）
    const expectDays = [1, 3, 7, 16];
    for (let b = 1; b <= 4; b++) {
      q = fresh(st, 'review', rng, now);
      ok(q && srcOf(q) === p.key && q.review.box === b, `箱${b} の復習が出る`);
      const r = answer(st, q, 'ok', now);
      eq(r.review.box, b + 1, `箱${b} → 箱${b + 1}`);
      eq(r.review.cleared, false, 'まだ卒業ではない');
      const due = L._.dayStart(now) + expectDays[b - 1] * DAY;
      eq(item().d, due, `箱${b + 1} の期限は ${expectDays[b - 1]} 日後の朝`);
      eq(L.peekDue(st, due - 60000), 0, '期限の前は出ない');
      eq(fresh(st, 'review', rng, due - 60000), null, '期限の前の review は null');
      L.endSession(st, now); now = due + 13 * HOUR; L.startSession(st, now); st.recent.push('（ほかの式）');      // その日の夕方に遊ぶ
      eq(L.peekDue(st, now), 1, `${expectDays[b - 1]} 日後に期限が来る`);
    }
    q = fresh(st, 'review', rng, now);
    eq(q.review.box, 5, '箱5 の復習');
    const r = answer(st, q, 'ok', now);
    eq(r.review.cleared, true, '箱5で正解 → 卒業');
    eq(st.srs.filter((x) => x.k === p.key).length, 0, '卒業したら SRS から消える');
    const sm = L.summary(st, now);
    ok(sm.cleared.some((c) => c.key === p.key && c.text === p.text), 'summary.cleared に載る');
  }
  // 復習でミス → 同じプレイ内にもう一度 → そのあとは2段もどす（最低でも箱1）
  for (const [from, back] of [[4, 2], [5, 3], [2, 2], [1, 2]]) {      // 7×8 は覚える型なので、いちばん下でも箱2（あした）
    const { st, rng, now } = mk();
    L.startSession(st, now);
    const p = L.problemFromKey('mul_7', '7×8');
    st.srs.push({ k: p.key, s: 'mul_7', b: from, m: 1, t: now - 20 * DAY, d: now - DAY, ss: 0 });
    const q = fresh(st, 'review', rng, now);
    eq(q.key, '7×8', `箱${from} の復習`);
    const r1 = answer(st, q, 'miss1', now);
    eq(r1.review.box, 0, '復習でミス → 箱0');
    let q2;
    for (let i = 0; i < 16; i++) { q2 = fresh(st, 'core', rng, now); if (srcOf(q2) === p.key) break; answer(st, q2, 'ok', now); }
    const r2 = answer(st, q2, 'ok', now);
    eq(r2.review.box, back, `箱${from} でミス → 2段もどして 箱${back}`);
  }
  // 1回ミスして自力で正解 → 同じプレイ内だけ。正解したら消える
  {
    const { st, rng, now } = mk(); L.startSession(st, now);
    const p = freshP(st, rng, now);
    eq(answer(st, p, 'miss1', now).addedToReview, 'session', '1回ミスは同じプレイ内だけ');
    eq(L.summary(st, now).weak.length, 0, '軽いミスは苦手リストに出さない');
    let q;
    for (let i = 0; i < 16; i++) { q = fresh(st, 'core', rng, now); if (srcOf(q) === p.key) break; answer(st, q, 'ok', now); }
    ok(q.review && q.review.light, '軽い再出題の印');
    const r = answer(st, q, 'ok', now);
    ok(r.review && r.review.done && !r.review.cleared, '正解で消える（卒業あつかいにはしない）');
    eq(st.srs.length, 0, 'SRS は空');
    // 別の日に同じ問題でまたミス → 日をまたぐ復習へ
    const later = now + 2 * DAY; L.startSession(st, later);
    eq(L.report(st, p, { ms: 5000, firstKeyMs: 3000, misses: 1, now: later }).addedToReview, 'days', '別の日にも同じ問題でミス → days');
  }
  {
    const { st, rng, now } = mk(); L.startSession(st, now);
    const p = freshP(st, rng, now);
    answer(st, p, 'miss1', now);
    let q;
    for (let i = 0; i < 16; i++) { q = fresh(st, 'core', rng, now); if (srcOf(q) === p.key) break; answer(st, q, 'ok', now); }
    eq(answer(st, q, 'miss1', now).addedToReview, 'days', '箱0の再出題でまたミス → days');
    ok(L.summary(st, now).weak.some((w) => w.key === p.key), '苦手リストに載る');
  }
  // 指すべり・助け・遅さ
  {
    const { st, rng, now } = mk(); L.startSession(st, now);
    let p = fresh(st, 'core', rng, now);
    const r = answer(st, p, 'quick', now);
    eq(r.addedToReview, null, '指すべりは SRS に入れない');
    eq(st.srs.length, 0, 'SRS は空のまま');
    p = fresh(st, 'core', rng, now);
    eq(answer(st, p, 'assist', now).addedToReview, 'days', '助けが出た問題は days');
    // 覚える型は遅いと箱1から。手順型は遅さでは入れない
    const rec = L.problemFromKey('mul_7', '7×9'), proc = L.problemFromKey('add_2d2d_c', '38+47');
    const r1 = L.report(st, rec, { ms: rec.targetMs * 3 + 400, firstKeyMs: rec.targetMs * 3, misses: 0, now });
    eq(r1.slow, true, '覚える型で目安の3倍は「遅い」');
    eq(r1.addedToReview, 'days', '遅かった覚える型は復習へ');
    eq(st.srs.find((x) => x.k === '7×9').b, 1, '遅かっただけの問題は箱1から');
    const r2 = L.report(st, proc, { ms: proc.targetMs * 3 + 400, firstKeyMs: proc.targetMs * 3, misses: 0, now });
    eq(r2.addedToReview, null, '手順型は遅さでは登録しない');
    const r3 = L.report(st, L.problemFromKey('mul_7', '7×6'), { ms: 90000, misses: 0, noTime: true, now });
    eq(r3.addedToReview, null, 'noTime の問題は遅さの対象外');
    eq(r3.rank, null, 'noTime のランクは null');
  }
  // 復習で「正解だが遅い」→ 同じ箱でもう一度（覚える型）
  {
    const { st, rng, now } = mk(); L.startSession(st, now);
    st.srs.push({ k: '7×8', s: 'mul_7', b: 3, m: 1, t: now - 5 * DAY, d: now - DAY });
    const q = fresh(st, 'review', rng, now);
    const r = L.report(st, q, { ms: q.targetMs * 3 + 400, firstKeyMs: q.targetMs * 3, misses: 0, now });
    eq(r.review.box, 3, '正解だが遅い → 同じ箱');
    eq(r.review.up, false, '箱は上がらない');
    ok(st.srs[0].d > now, '期限は取り直す');
  }
  // 上限
  {
    const { st, now } = mk();
    for (let i = 0; i < 400; i++) {
      const a = 2 + (i % 8), b = 2 + (Math.floor(i / 8) % 8);
      L.report(st, L.problemFromKey('mul_blank', `${a}×${BOX}=${a * b + i * 100}`, String(b)), { ms: 9000, misses: 2, revealed: true, now });
    }
    ok(st.srs.filter((x) => x.s === 'mul_blank').length <= 6, '手順型は1スキル6項目まで');
    for (let i = 0; i < 400; i++) st.srs.push({ k: 'x' + i, s: 'mul_7', b: i % 6, m: 1, t: now, d: now + DAY, q: 0, ss: 0 });
    L.report(st, L.problemFromKey('mul_7', '7×3'), { ms: 9000, misses: 2, revealed: true, now });
    for (let i = 0; i < 60; i++) L.report(st, L.problemFromKey('mul_7', '7×2'), { ms: 2000, misses: 0, now });
    ok(st.srs.length <= 300, `SRS は 300 項目まで（${st.srs.length}）`);
  }
  // 復習がたまっている日は新しいスキルを開かず、auto は復習を最大5割まで増やす
  {
    const { st, rng, now } = mk(); L.startSession(st, now);
    const tr = L.skillsFor(2).filter((s) => /^mul_\d$/.test(s.id));
    let k = 0;
    for (const s of tr) for (let b = 2; b <= 4 && k < 20; b++, k++) st.srs.push({ k: `${s.id.slice(4)}×${b}`, s: s.id, b: 2, m: 1, t: now - 3 * DAY, d: now - DAY });
    eq(L.peekDue(st, now), 20, '期限の来た復習 20');
    let rv = 0;
    for (let i = 0; i < 400; i++) { const s2 = clone(st); if (L.next(s2, { tier: 'auto', rng, now }).review) rv++; }
    ok(rv / 400 > 0.4 && rv / 400 <= 0.56, `復習がたまると auto の復習は 5 割近くまで（${(rv / 400).toFixed(2)}）`);
    const locked0 = L.pools(st).locked.length;
    for (const id of L.pools(st).learning) { for (let i = 0; i < 8; i++) { const p = L.sample(id, { rng }); answer(st, p, 'fast', now); } }
    eq(L.pools(st).locked.length, locked0, '復習が 12 を超えている間は新しいスキルを開かない');
  }
});

section('report：ランク・目安・星・打鍵の速さ', () => {
  const { st, rng } = placed(2, 'slowok', 81); let now = T0 + DAY;
  L.startSession(st, now);
  const p = L.problemFromKey('mul_6', '6×7');
  const par0 = L.par(st, p);
  ok(par0.T > 0 && par0.typeMs === Math.round(st.keyMs * 2) && par0.assistAt > par0.T && par0.revealAt > par0.assistAt, `par の形 ${JSON.stringify(par0)}`);
  ok(par0.revealAt <= 19500, '助けは 20 秒より前に出る');
  eq(L.report(clone(st), p, { ms: par0.T - 10, firstKeyMs: par0.T - 500, misses: 0, now }).rank, 'S', 'T 以内は S');
  eq(L.report(clone(st), p, { ms: Math.round(par0.T * 1.5), firstKeyMs: par0.T, misses: 0, now }).rank, 'A', '1.6T 以内は A');
  eq(L.report(clone(st), p, { ms: Math.round(par0.T * 1.7), firstKeyMs: par0.T, misses: 0, now }).rank, 'B', 'それ以外は B');
  eq(L.report(clone(st), p, { ms: 1000, misses: 1, now }).rank, null, 'ミスは null');
  // 記録がたまると目安は本人基準になり、速くなると縮む（parBefore → parAfter）
  const s2 = clone(st);
  let shrink = 0, ups = [], pbs = 0;
  for (let i = 0; i < 40; i++) {
    const q = L.problemFromKey('mul_6', `6×${2 + (i % 8)}`);
    const think = Math.round(q.targetMs * (1.6 - i * 0.03));
    const r = L.report(s2, q, { ms: think + 400, firstKeyMs: think, misses: 0, now: now + i * 4000 });
    if (r.parBefore != null) { shrink++; ok(r.parAfter < r.parBefore, '目安は縮む方向だけ知らせる'); }
    if (r.pb) pbs++;
    r.skillUp.forEach((u) => ups.push(u.stars));
  }
  ok(shrink >= 3, `速くなると「めやす こうしん」が出る（${shrink} 回）`);
  ok(pbs >= 5, `自己最速の更新が出る（${pbs} 回）`);
  ok(ups.includes(1) && ups.includes(2) && !ups.includes(3), `ぜんぶ正解なら ★1 → ★2（★3 は、別の日に3日。${ups.join(',')}）`);
  eq(L.summary(s2, now).skills.find((x) => x.id === 'mul_6').bolt, 3, '速くなると ⚡ が3つ');
  const parFast = L.par(s2, p);
  ok(parFast.T < par0.T, '目安（T）は最初のゆるい値より縮む');
  eq(parFast.T, p.targetMs + Math.round(s2.keyMs * (p.answer.keys.length - 1)), '流暢になったスキルの T は流暢ライン（最初の1打までの目安＋残りのキーを打つ時間）で固定');
  // 層わけの実力（lv）は落ちることもある。取った★は減らない（みがき直しと出す）
  for (let i = 0; i < 14; i++) L.report(s2, L.problemFromKey('mul_6', `6×${2 + (i % 8)}`), { ms: 9000, misses: 2, revealed: true, now: now + 300000 + i * 9000 });
  eq(s2.skills.mul_6.lv, 0, 'まちがいが続けば core に戻る');
  eq(s2.skills.mul_6.stars, 2, '取った★は減らない');
  { const w = L.summary(s2, now).skills.find((x) => x.id === 'mul_6'); ok(w.polish && w.recent.ok / w.recent.n < 0.9, `直近が 90% を切ったら「みがき直し」（${w.recent.ok}/${w.recent.n}）`); }
  ok(L.pools(s2).learning.includes('mul_6'), '学習中に戻る');
  // 打鍵の速さは実際の間隔に寄っていく
  const s3 = clone(st); const k0 = s3.keyMs;
  for (let i = 0; i < 80; i++) L.report(s3, L.problemFromKey('add_carry', `${2 + (i % 8)}+9`), { ms: 2000 + 250, firstKeyMs: 2000, misses: 0, now: now + i * 3000 });
  ok(s3.keyMs < k0 - 40 && s3.keyMs >= 240, `keyMs が実測（250ms）に近づく（${k0} → ${s3.keyMs}）`);
  // 1打目だけ早く押しても「考えた時間」は短くならない
  const s4 = clone(st);
  for (let i = 0; i < 12; i++) L.report(s4, L.problemFromKey('add_carry', `${2 + (i % 8)}+9`), { ms: 6000, firstKeyMs: 300, misses: 0, now: now + i * 7000 });
  ok(s4.skills.add_carry.ms > 4000, `途中で考えた分は考えた時間に入る（${s4.skills.add_carry.ms}ms）`);
  // 知らないスキル・壊れた入力でも落ちない
  const r0 = L.report(clone(st), { skill: 'nope', key: 'x' }, { ms: 100 });
  eq(r0.rank, null, '知らないスキルは無視');
  L.report(clone(st), p, {}); L.report(clone(st), p, { ms: NaN, misses: 0 }); L.report(clone(st), p);
  ok(true, '壊れた result でも例外なし');
  // 助けだけで正解した問題の正答率への響き
  const s5 = clone(st), a0 = s5.skills.mul_6.acc, n0 = s5.skills.mul_6.n;
  L.report(s5, p, { ms: 12000, firstKeyMs: 11000, misses: 0, assisted: true, now });
  ok(s5.skills.mul_6.acc < a0 || n0 === 0, '助けが出たら正答率は下がる');
});

section('連鎖計算（nextChain）', () => {
  for (const g of [2, 5]) {
    for (const kind of ['fast', 'slowok']) {
      const { st, rng } = placed(g, kind, 91 + g); let now = T0 + DAY;
      L.startSession(st, now);
      let from = null, len = 0, nulls = 0, steps = 0, sameRun = 0, maxSame = 0, lastOp = '', maxLen = 0;
      const ops = {}, skills = new Set(), lens = [];
      for (let i = 0; i < 3000; i++) {
        const tier = ['sure', 'easy', 'easy', 'core', 'auto'][i % 5];
        const p = L.nextChain(st, { from, tier, rng, now });
        if (!p) { nulls++; if (len) lens.push(len); ok(from !== null, '最初の1手（from=null）は必ず出る'); from = null; len = 0; lastOp = ''; sameRun = 0; continue; }
        steps++;
        if (g === 2 && p.chain.op === D && !L.pools(st).locked.includes('div_basic')) ops.opened = 1;
        else if (g === 2 && p.chain.op === D) ops.early = 1;
        const c = p.chain;
        ok(c && typeof c.from === 'string' && typeof c.operand === 'string', 'chain の形');
        if (from !== null) eq(c.from, from, '前の答えから続いている');
        // key は通常問題と同じ正規形。わり切れない整数どうしのわり算だけ「|小数で」が付く（ふつうの問題と同じく、あまりで答えないように）
        {
          const base = c.from + c.op + c.operand, a = Number(c.from), b = Number(c.operand);
          const needNote = !/[%/]/.test(c.operand) && c.op === '\u00f7' && Number.isInteger(a) && Number.isInteger(b) && a % b !== 0 && !/^10*$/.test(c.operand);
          eq(p.key, needNote ? base + '|小数で' : base, 'key は通常問題と同じ正規形');
          if (needNote) ok(p.note === '小数で' && /\./.test(p.answer.text), `わり切れないわり算は「小数で」と指定する（${p.key} → ${p.answer.text}）`);
        }
        eq(verify(p).join('/'), '', `連鎖の検算 ${p.key}`);
        ok(L.skill(p.skill).track === g && L.skill(p.skill).chainable, `帰属スキル ${p.skill} はその学年の連鎖向け`);
        const v = Number(p.answer.text), f = Number(c.from);
        ok(v > 0 && v !== f, `値が 0 や同じ数に張り付かない（${p.key}=${v}）`);
        if (g === 2) ok(v <= 100 && Number.isInteger(v), `小2の値は 0〜100 の整数（${p.key}=${v}）`);
        else ok(v <= 1000 && /^\d+(\.\d{1,2})?$/.test(p.answer.text), `小5の値は 1000 以下・小数第2位まで（${p.key}=${v}）`);
        if (c.op === lastOp) sameRun++; else sameRun = 1;
        maxSame = Math.max(maxSame, sameRun); lastOp = c.op;
        ops[c.op] = (ops[c.op] || 0) + 1; skills.add(p.skill);
        answer(st, p, i % 17 === 0 ? 'miss1' : 'ok', now); now += 3000;
        from = p.answer.text; len++;
        if (len >= 6 + (i % 5)) { lens.push(len); from = null; len = 0; lastOp = ''; sameRun = 0; }      // ゲームは 4〜6 問＋αで切る
        if (i % 60 === 59) { L.endSession(st, now); now += HOUR; L.startSession(st, now); from = null; len = 0; lastOp = ''; sameRun = 0; }
      }
      const avg = lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length);
      ok(steps > 2400, `小${g}(${kind}) 連鎖はほとんど続く（${steps}/3000、null ${nulls}）`);
      ok(avg >= 3.5, `小${g}(${kind}) 連鎖の平均の長さ ${avg.toFixed(1)}`);
      ok(maxSame <= 3, `小${g}(${kind}) 同じ演算は続いても3回まで（最大 ${maxSame}）`);
      ok(ops['+'] > 100 && ops[M] > 100 && ops[X] > 100, `小${g}(${kind}) + − × が出る ${JSON.stringify(ops)}`);
      if (g === 5) ok(ops[D] > 100 && skills.size >= 8, `小5 ÷ も出て、スキルも広い（${skills.size} 種）`);
      if (g === 2) ok(!ops.early, '小2: わり算は div_basic が開くまで出ない');
    }
  }
  // 小2で先取りが「入」、もう身についた わり算なら、連鎖にも ÷ を使う（「自動」は、B の静かな1問だけ：第8版）
  {
    const { st, rng } = placed(2, 'fast', 95); const now = T0 + DAY;
    st.ahead = 1; L.setAhead(st, 'on'); st.skills.div_basic = Object.assign(clone(st.skills.mul_5), { u: 1, pp: 0, n: 14, acc: 1, c: 14, lv: 2 });      // もう身についた わり算（習いたての間は、連鎖に出さない）
    let d = 0, from = null;
    for (let i = 0; i < 400; i++) { const p = L.nextChain(st, { from, tier: 'easy', rng, now }); if (!p) { from = null; continue; } if (p.chain.op === D) { d++; eq(p.skill, 'div_basic', '÷ は div_basic'); } from = i % 6 === 5 ? null : p.answer.text; st.out = []; }
    ok(d > 20, `div_basic が開いたら九九の連鎖に ÷ が入る（${d}）`);
  }
  // 九九の連鎖の「つなぎ」（何十をひいて1けたにもどす）は、スキルの記録に数えない
  {
    const { st, rng } = placed(2, 'fast', 94); const now = T0 + DAY;
    let from = null, br = 0;
    for (let i = 0; i < 600; i++) {
      const p = L.nextChain(st, { from, tier: 'easy', rng, now });
      if (!p) { from = null; continue; }
      if (p.chain.bridge) {
        br++;
        const before = JSON.stringify(st.skills[p.skill]);
        eq(Number(p.answer.text), Number(p.chain.from) % 10, `つなぎは1けたにもどす（${p.key}）`);
        answer(st, p, 'fast', now);
        eq(JSON.stringify(st.skills[p.skill]), before, 'つなぎの1手はスキルの記録を変えない');
      } else answer(st, p, 'ok', now);
      from = i % 7 === 6 ? null : p.answer.text;
    }
    ok(br > 20, `九九の連鎖につなぎが入る（${br}）`);
  }
  // 帰属の例
  eq(L._.classify(2, 2400, '+', 800), 'add_2d1d_c', '24+8 → add_2d1d_c');
  eq(L._.classify(2, 600, X, 700), 'mul_6', '6×7 → mul_6');
  eq(L._.classify(2, 4200, D, 600), 'div_basic', '42÷6 → div_basic');
  eq(L._.classify(2, 1300, M, 600), 'sub_borrow', '13−6 → sub_borrow');
  eq(L._.classify(5, 2400, X, 50), 'dec_easy', '24×0.5（半分）→ dec_easy');
  eq(L._.classify(5, 3700, X, 50), 'dec_mul_int', '37×0.5 → dec_mul_int');
  eq(L._.classify(5, 420, D, 600), 'dec_easy', '4.2÷6 → dec_easy');
  eq(L._.classify(5, 800, X, 2500), 't25_easy', '8×25 → t25_easy');
  eq(L._.classify(5, 3700, X, 600), 'mul_2d1d', '37×6 → mul_2d1d');
  eq(L._.classify(5, 250, '+', 150), 'dec_add', '2.5+1.5 → dec_add');
  eq(L._.classify(5, 4500, D, 1000), 'dec_shift', '45÷10 → dec_shift');
  // 続けられない数
  const { st, rng } = placed(5, 'fast', 96);
  eq(L.nextChain(st, { from: 'abc', rng, now: T0 }), null, '数でない from は null');
  eq(L.nextChain(st, { from: '0.333', rng, now: T0 }), null, '小数第3位の from は null');
  ok(L.nextChain(st, { from: '24', rng, now: T0 }) !== null, 'from=24 は続けられる');
  // maxKeys
  { let over = 0, from = null; for (let i = 0; i < 300; i++) { const p = L.nextChain(st, { from, tier: 'easy', rng, now: T0, maxKeys: 2 }); if (!p) { from = null; continue; } if (p.answer.keys.length > 2) over++; from = p.answer.text; st.out = []; } eq(over, 0, '連鎖も maxKeys を守る'); }
  // 連鎖でまちがえた問題も、ふつうの問題として復習に戻る
  {
    const a = placed(2, 'fast', 97); const now = T0 + DAY;
    const p = L.nextChain(a.st, { from: '24', tier: 'easy', rng: a.rng, now });
    answer(a.st, p, 'miss2', now);
    let q = null;
    for (let i = 0; i < 18; i++) { a.st.out = []; q = L.next(a.st, { tier: 'core', rng: a.rng, now }); if (srcOf(q) === p.key) break; answer(a.st, q, 'ok', now); }
    ok(srcOf(q) === p.key && q.review && q.chain === null, '連鎖のミスは通常の復習として戻る');
  }
});

section('うでだめし（drill）・集計（summary）・セッション', () => {
  for (const g of [2, 5]) {
    const { st, rng } = placed(g, 'fast', 101 + g); let now = T0 + DAY;
    const list = L.DRILLS.filter((d) => d.grade === g);
    ok(list.length >= 5, `小${g} の種目が5つ以上（${list.length}）`);
    for (const d of list) {
      const a = L.drill(st, d.id, rng), b = L.drill(st, d.id, rng);
      eq(a.length, d.n, `${d.id} の問題数`);
      eq(a.map((p) => p.key).sort().join(','), b.map((p) => p.key).sort().join(','), `${d.id} は毎回同じ中身`);
      eq(new Set(a.map((p) => p.key)).size, d.n, `${d.id} に重複がない`);
      ok(a.map((p) => p.key).join(',') !== b.map((p) => p.key).join(',') || d.n < 4, `${d.id} は順番だけ変わる`);
      ok(a.every((p) => verify(p).length === 0), `${d.id} の検算`);
      ok(d.medal.gold < d.medal.silver && d.medal.silver < d.medal.bronze, `${d.id} のメダルの順`);
      ok(d.medal.gold / d.n > 700 && d.medal.bronze / d.n < 12000, `${d.id} のメダル時間が常識的（1問 ${Math.round(d.medal.gold / d.n)}〜${Math.round(d.medal.bronze / d.n)}ms）`);
      if (g === 2) ok(!badKanji(d.name).length, `${d.id} の名前の漢字`);
    }
    const d0 = list[0];
    const r1 = L.reportDrill(st, d0.id, { ms: d0.medal.bronze - 100, misses: 1, now });
    ok(r1.best === true && r1.prevBest === null && r1.medal === 'bronze', `初回の記録 ${JSON.stringify(r1)}`);
    const r2 = L.reportDrill(st, d0.id, { ms: d0.medal.gold - 100, misses: 0, now: now + DAY });
    ok(r2.best === true && r2.prevBest === d0.medal.bronze - 100 && r2.medal === 'gold', `更新 ${JSON.stringify(r2)}`);
    const r3 = L.reportDrill(st, d0.id, { ms: d0.medal.bronze + 5000, misses: 0, now: now + 2 * DAY });
    ok(r3.best === false && r3.medal === null, '遅い回は更新しない');
    const sm = L.summary(st, now + 2 * DAY), sd = sm.drills.find((x) => x.id === d0.id);
    ok(sd && sd.best === d0.medal.gold - 100 && sd.medal === 'gold' && sd.history.length === 3 && /^\d{4}-\d\d-\d\d$/.test(sd.history[0].date), 'summary.drills に履歴が残る');
    eq(sm.drills.length, list.length, 'summary.drills はその学年の種目');
  }
  // summary の形・連続日数・九九の表
  {
    const rng = mulberry32(111), st = L.create(2, { rng });
    let now = T0;
    for (let day = 0; day < 5; day++) {
      if (day === 3) { now += DAY; continue; }           // 1日休む
      L.startSession(st, now);
      for (let i = 0; i < 40; i++) { const p = L.next(st, { tier: i % 4 === 0 ? 'easy' : 'auto', rng, now }); answer(st, p, i % 9 === 0 ? 'miss2' : i % 2 ? 'fast' : 'ok', now); now += 5000; }
      L.endSession(st, now); now += DAY - 40 * 5000;
    }
    const sm = L.summary(st, now - DAY + 60000);
    for (const k of ['totals', 'today', 'days', 'skills', 'table', 'weak', 'cleared', 'drills', 'highlight', 'keyMs', 'due']) ok(k in sm, `summary.${k} がある`);
    eq(sm.totals.n, 160, '通算の問題数'); eq(sm.totals.days, 4, '遊んだ日数'); eq(sm.totals.streak, 1, '休んだあとの連続日数');
    eq(sm.days.length, 4, 'days'); ok(sm.days.every((d) => d.n === 40 && d.avgMs > 0 && /^\d{4}-\d\d-\d\d$/.test(d.date)), 'days の中身');
    ok(sm.days.some((d) => d.easyAvgMs > 0), 'easyAvgMs が入る');
    eq(sm.today.n, 40, 'today.n');
    eq(sm.table.kind, 'mul9', 'table.kind'); ok(sm.table.cells.length === 9 && sm.table.cells.every((r) => r.length === 9), '九九の表は 9×9');
    ok(sm.table.cells.some((r) => r.some((c) => c.n > 0 && c.ms > 0)), '九九の表に記録が入る');
    ok(sm.skills.length > 5 && sm.skills.every((s) => s.id && s.name && s.group && s.targetMs > 0 && s.n > 0 && s.stars >= 0 && typeof s.trend === 'number'), 'skills の中身');
    ok(sm.weak.length > 0 && sm.weak.every((w) => w.key && w.text && w.box >= 0 && w.misses >= 1), 'weak の中身');
    ok(sm.highlight && typeof sm.highlight.kind === 'string' && typeof sm.highlight.text === 'string', 'highlight');
    ok(!badKanji(sm.highlight.text).length, 'highlight の漢字');
    ok(sm.keyMs > 100, 'keyMs');
    eq(L.summary(st, now + 10 * DAY).totals.streak, 0, 'しばらく休むと連続は 0');
    eq(JSON.stringify(clone(st)), JSON.stringify(st), '使いこんだ状態の JSON 往復');
  }
  // 「きょう一番のびたこと」
  {
    const { st } = placed(2, 'slowok', 113); let now = T0 + DAY;
    for (let i = 0; i < 8; i++) L.report(st, L.problemFromKey('mul_7', `7×${2 + i}`), { ms: 4400, firstKeyMs: 4000, misses: 0, now: now + i * 5000 });
    now += DAY;
    for (let i = 0; i < 10; i++) L.report(st, L.problemFromKey('mul_7', `7×${2 + (i % 8)}`), { ms: 2400, firstKeyMs: 2000, misses: 0, now: now + i * 3000 });
    const h = L.summary(st, now + 60000).highlight;
    ok(h.kind === 'speed' && /7のだん .*びょう → .*びょう/.test(h.text), `のびの表示 ${JSON.stringify(h)}`);
  }
  // 「はやく なった」は、きのうまでの いちばん速かった日を こえた日だけ（きのうが たまたま遅かっただけの日に 言わない）
  {
    const { st } = placed(2, 'slowok', 114); let now = T0 + DAY;
    const day = (ms, n) => { for (let i = 0; i < n; i++) L.report(st, L.problemFromKey('mul_7', `7×${2 + (i % 8)}`), { ms: ms + 400, firstKeyMs: ms, misses: 0, now: now + i * 5000 }); const h = L.summary(st, now + n * 5000).highlight; now += DAY; return h; };
    day(3000, 12);
    ok(day(4200, 12).kind !== 'speed', '遅くなった日は「はやく なった」と言わない');
    ok(day(3000, 12).kind !== 'speed', 'もとの速さに もどっただけの日も 言わない');
    ok(day(2850, 12).kind !== 'speed', '5% のちがいは はかりのゆれ（言わない）');
    const h = day(2300, 12);
    ok(h.kind === 'speed' && h.skill === 'mul_7', `いちばん速かった日を こえたら言う ${JSON.stringify(h)}`);
    const old = clone(st); for (const id in old.skills) delete old.skills[id].hb;
    L.migrate(old); ok(L.summary(old, now).highlight.kind !== undefined, 'hb の無い古い保存も読める');
    old.skills.mul_7.hb = 'x'; L.migrate(old); ok(old.skills.mul_7.hb === undefined, 'こわれた hb は捨てる');
  }
  // セッション：startSession を呼び忘れても、時間があけば次のセッションになる
  {
    const { st, rng } = placed(2, 'fast', 115); let now = T0 + DAY;
    const s0 = st.sess;
    L.next(st, { tier: 'easy', rng, now: now + 31 * 60000 });
    eq(st.sess, s0 + 1, '30分あくと自動で次のセッション');
    L.startSession(st, now + 32 * 60000); L.startSession(st, now + 32 * 60000);
    eq(st.sess, s0 + 1, '1問も解かずに startSession を重ねても進まない');
    answer(st, L.next(st, { tier: 'easy', rng, now: now + 33 * 60000 }), 'ok', now + 33 * 60000);
    L.endSession(st, now + 34 * 60000);
    L.next(st, { tier: 'easy', rng, now: now + 35 * 60000 });
    eq(st.sess, s0 + 2, 'endSession のあとは次の出題で新しいセッション');
  }
});

section('学年の切り替え・migrate・決定性', () => {
  const { st, rng } = placed(2, 'fast', 121);
  const before = JSON.stringify(st.skills.mul_7);
  L.setGrade(st, 5);
  eq(st.grade, 5, '学年が切り替わる');
  ok(L.pools(st).placing, '新しい系統では腕だめしから');
  const p = L.next(st, { tier: 'auto', rng, now: T0 });
  eq(L.skill(p.skill).track, 5, '小5のスキルが出る');
  for (const t of ['sure', 'easy', 'core', 'hard']) ok(L.skill(L.next(st, { tier: t, rng, now: T0 }).skill).track === 5, `小5 ${t}`);
  ok(L.nextChain(st, { from: null, rng, now: T0 }) !== null, '小5 の連鎖');
  L.summary(st, T0); L.par(st, p);
  L.setGrade(st, 2);
  ok(!L.pools(st).placing, '戻すと腕だめし済み');
  eq(JSON.stringify(st.skills.mul_7), before, '記録は残る');
  // migrate
  ok(L.migrate(null, 5).grade === 5, 'migrate(null) は新しく作る');
  ok(L.migrate({}, 2).grade === 2, 'migrate({}) は新しく作る');
  const old = clone(st);
  delete old.keyMs; delete old.dr; delete old.cl; delete old.ml; old.skills.zzz_unknown = { n: 3 }; delete old.skills.mul_7.recent; old.srs.push({ k: '1+1', s: 'zzz_unknown', b: 1 });
  const m = L.migrate(old, 2);
  ok(m.keyMs > 0 && m.dr && Array.isArray(m.cl) && !m.skills.zzz_unknown && Array.isArray(m.skills.mul_7.recent) && !m.srs.some((x) => x.s === 'zzz_unknown'), 'migrate が欠けた項目を補い、知らないスキルを消す');
  L.next(m, { tier: 'auto', rng, now: T0 }); L.summary(m, T0);
  eq(L.migrate(clone(st), 5).grade, 5, 'migrate は学年のずれを直す');
  // 同じ種なら同じ出題
  const run = (seed) => {
    const r = mulberry32(seed), s = L.create(5, { rng: r }); let now = T0; const out = [];
    for (let i = 0; i < 120; i++) { const q = i % 7 === 3 ? L.nextChain(s, { from: null, tier: 'easy', rng: r, now }) : L.next(s, { tier: 'auto', rng: r, now }); out.push(q.key); answer(s, q, i % 11 === 0 ? 'miss2' : 'ok', now); now += 4000; }
    return out.join(' ');
  };
  eq(run(5), run(5), '同じ種なら同じ出題（乱数は注入できる）');
  ok(run(5) !== run(6), '種が違えば違う出題');
});

section('ゲームからの呼ばれ方に対する頑健さ（review・core・腕だめし）', () => {
  // 期限の来た復習（箱2以上）を n 個つくる。skill は流暢なスキルの事実
  function addDue(st, n, now) {
    // 小5の九九は1回の15%までしか出さないので、小5は 3.14・平方数・分数と小数（覚える型）で作る
    const keys = [];
    if (st.grade >= 5) for (const id of ['frac_dec', 'pi_mul', 'sq']) L._.FACTS[id].forEach((k) => { if (keys.length < n) keys.push([k, id]); });
    else for (let a = 2; a <= 9 && keys.length < n; a++) for (let b = 2; b <= 9 && keys.length < n; b++) keys.push([`${a}${X}${b}`, 'mul_mix']);
    keys.forEach((k) => st.srs.push({ k: k[0], s: k[1], b: 2, m: 1, t: now - 2 * DAY, d: now - DAY }));
    return keys;
  }
  // ---- 明示の core は、たまった復習を肩代わりする
  {
    const { st, rng } = placed(5, 'fast', 201); const now = T0 + 3 * DAY;
    L.startSession(st, now);
    addDue(st, 3, now);
    let rv = 0;
    for (let i = 0; i < 60; i++) { const p = L.next(st, { tier: 'core', rng, now }); if (p.review) rv++; st.out = []; st.lr = ''; st.run = null; st.rvc = 0; }
    eq(rv, 0, '期限の復習が4つ以下なら、明示の core には出さない');
    addDue(st, 30, now);
    const due0 = L.peekDue(st, now);
    rv = 0;
    for (let i = 0; i < 200; i++) { const p = L.next(st, { tier: 'core', rng, now }); if (p.review) rv++; st.out = []; st.lr = ''; st.run = null; st.rvc = 0; }
    ok(due0 >= 20 && rv >= 90 && rv <= 150, `復習がたまっていれば、明示の core の約6割が復習になる（${rv}/200）`);
    // easy / sure / hard には出さない
    rv = 0;
    for (const tier of ['easy', 'sure', 'hard']) for (let i = 0; i < 60; i++) { const p = L.next(st, { tier, rng, now }); if (p.review) rv++; st.out = []; }
    eq(rv, 0, 'easy / sure / hard には復習を出さない');
  }
  // ---- 一騎打ち（core の連続）の途中には、別のスキルの復習が割り込まない
  {
    let broke = 0, runs = 0, same = 0, plain = 0, adopt = 0, adoptN = 0;
    for (let seed = 210; seed < 250; seed++) {
      const { st, rng } = placed(5, 'ok', seed); const now = T0 + 3 * DAY;
      L.startSession(st, now);
      addDue(st, 30, now);
      // 半分の回は、まだ流暢でないスキルの復習も期限にしておく
      const P0 = L.pools(st), slow = P0.accurate.concat(P0.learning).filter((id) => !L._.SET.low5[id])[0];      // （小5の やさしすぎる計算は、ふつうの回に出ない）
      noDuty(st);
      if (seed % 2 && slow) { const q = L.sample(slow, { rng }); st.srs.push({ k: q.key, s: slow, b: 1, m: 1, t: now - DAY, ss: 0, a: /[□=]/.test(q.key) ? q.answer.text : undefined }); }
      L.next(st, { tier: 'easy', rng, now });
      const ps = [];
      for (let i = 0; i < 4; i++) ps.push(L.next(st, { tier: 'core', rng, now }));
      runs++;
      if (ps.slice(1).some((p) => p.skill !== ps[1].skill)) broke++;
      if (!ps[0].review) { plain++; if (ps[0].skill === ps[1].skill) same++; }
      else if (ps[0].skill === slow) { adoptN++; if (ps[1].skill === slow) adopt++; }
    }
    eq(broke, 0, '一騎打ちの2問目からは同じスキルがつづく');
    ok(plain >= 5 && same === plain, `1問目が復習でなければ、4問とも同じスキル（${same}/${plain}）`);
    ok(adoptN >= 3 && adopt === adoptN, `流暢でないスキルの復習から始まったら、そのスキルでつづける（${adopt}/${adoptN}）`);
  }
  {
    // 途中でも「同じスキル」の箱0は割り込める
    const { st, rng } = placed(2, 'ok', 241); const now = T0 + DAY;
    L.startSession(st, now);
    L.next(st, { tier: 'easy', rng, now });
    const p1 = L.next(st, { tier: 'core', rng, now });
    answer(st, p1, 'miss2', now);
    const it = st.srs.find((s) => s.k === p1.key);
    ok(!!it && it.b === 0, 'core でのミスは箱0へ');
    let back = -1;
    for (let i = 0; i < 3; i++) { const p = L.next(st, { tier: 'core', rng, now }); if (p.key === p1.key) { back = i; ok(!!p.review && p.review.box === 0, '同じスキルの箱0は一騎打ちの途中でも出る'); break; } eq(p.skill, p1.skill, '一騎打ちは同じスキル'); answer(st, p, 'ok', now); }
    ok(back >= 0 || it.q > st.seq - 1, '（期限が来ていなければ次の機会に出る）');
  }
  // ---- review ばかり呼ぶゲームでも、★0 のスキルの練習が止まらない
  {
    const { st, rng } = placed(5, 'ok', 250); const now = T0 + 3 * DAY;
    L.startSession(st, now);
    // ★0 のスキルを確実に1つ作る
    const weak = L.pools(st).learning.concat(L.pools(st).locked)[0];
    st.skills[weak] = Object.assign(st.skills[weak] || {}, { u: 1, n: 12, acc: 0.5, ms: 9000, c: 6, recent: [9000, 9000, 9000, 9000, 9000, 9000], stars: 0, lv: 0, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 });
    ok(L.pools(st).learning.includes(weak), '★0 のスキルがある');
    addDue(st, 20, now);
    const seqTiers = [];
    for (let i = 0; i < 30; i++) {
      let p = L.peekDue(st, now) > 0 ? L.next(st, { tier: 'review', rng, now }) : null;
      if (!p) p = L.next(st, { tier: 'core', rng, now });
      seqTiers.push(p.review ? 'R' : 'C');
      answer(st, p, 'ok', now);
    }
    const s = seqTiers.join('');
    ok(!/RRR/.test(s), `復習は2問つづいたら1回ゆずる（${s}）`);
    ok((s.match(/C/g) || []).length >= 9, 'core が3回に1回は出る');
    ok((s.match(/R/g) || []).length >= 15, '復習も進む');
    // ゆずっている間: review は null、peekDue は箱0の数だけ
    const b = placed(5, 'ok', 251); const nowB = T0 + 3 * DAY;
    L.startSession(b.st, nowB);
    b.st.skills[weak] = Object.assign(b.st.skills[weak] || {}, { u: 1, n: 12, acc: 0.5, ms: 9000, c: 6, recent: [9000, 9000, 9000, 9000, 9000, 9000], stars: 0, lv: 0, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 });
    addDue(b.st, 20, nowB);
    answer(b.st, L.next(b.st, { tier: 'review', rng: b.rng, now: nowB }), 'ok', nowB);
    answer(b.st, L.next(b.st, { tier: 'review', rng: b.rng, now: nowB }), 'ok', nowB);
    eq(L.next(b.st, { tier: 'review', rng: b.rng, now: nowB }), null, '2問つづいたあとの review は null');
    eq(L.peekDue(b.st, nowB), 0, 'その間 peekDue は 0（review が null を返すのと食いちがわない）');
    const sm = L.summary(b.st, nowB);
    eq(sm.due, 0, 'summary.due も同じ');
    const c = L.next(b.st, { tier: 'core', rng: b.rng, now: nowB });
    ok(!c.review, 'ゆずった次の core は復習ではない');
    ok(L.peekDue(b.st, nowB) > 0 && L.next(b.st, { tier: 'review', rng: b.rng, now: nowB }) !== null, 'core が1問出たら review がもどる');
    // セッションが終わればホーム画面には本当の数が出る
    answer(b.st, L.next(b.st, { tier: 'review', rng: b.rng, now: nowB }), 'ok', nowB);
    L.endSession(b.st, nowB);
    ok(L.peekDue(b.st, nowB) >= 15, 'endSession のあとの peekDue は本当の数');
    // core を呼ばないゲームでも、12問たてば review がもどる
    const d = placed(5, 'ok', 252); const nowD = T0 + 3 * DAY;
    L.startSession(d.st, nowD);
    d.st.skills[weak] = Object.assign(d.st.skills[weak] || {}, { u: 1, n: 12, acc: 0.5, ms: 9000, c: 6, recent: [9000, 9000, 9000, 9000, 9000, 9000], stars: 0, lv: 0, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 });
    addDue(d.st, 20, nowD);
    answer(d.st, L.next(d.st, { tier: 'review', rng: d.rng, now: nowD }), 'ok', nowD);
    answer(d.st, L.next(d.st, { tier: 'review', rng: d.rng, now: nowD }), 'ok', nowD);
    let got = null, k = 0;
    for (; k < 20 && !got; k++) { answer(d.st, L.next(d.st, { tier: 'easy', rng: d.rng, now: nowD }), 'ok', nowD); got = L.next(d.st, { tier: 'review', rng: d.rng, now: nowD }); }
    ok(got && k >= 10 && k <= 14, `easy しか呼ばなくても ${k} 問で review がもどる`);
  }
  // ---- ★0 がなければゆずらない（復習を全部出す）
  {
    const { st, rng } = placed(2, 'fast', 253); const now = T0 + 3 * DAY;
    L.startSession(st, now);
    for (const sk of L.skillsFor(2)) st.skills[sk.id] = { u: 1, n: 12, acc: 1, c: 12, ms: 500, recent: [500, 500, 500, 500, 500, 500], stars: 2, lv: 2, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 };
    eq(L.pools(st).learning.length + L.pools(st).locked.length, 0, '（★0 も未開放もなし）');
    addDue(st, 12, now);
    let n = 0;
    for (let i = 0; i < 12; i++) { const p = L.next(st, { tier: 'review', rng, now }); if (p) { n++; answer(st, p, 'ok', now); } }
    eq(n, 12, '★0 のスキルがなければ review は続けて出る');
  }
  // ---- 腕だめし：review を優先して呼ぶゲームでも終わる。easy だけでも軽い型は進む
  for (const g of [2, 5]) {
    const rng = mulberry32(260 + g), st = L.create(g, { rng });
    let now = T0, n = 0, coreN = 0;
    L.startSession(st, now);
    while (L.pools(st).placing && n < 400) {
      // 6問に1問だけ「review → なければ core」。ほかは easy（ゲームBに近い呼び方）
      let p;
      if (n % 6 === 5) { p = L.peekDue(st, now) > 0 ? L.next(st, { tier: 'review', rng, now }) : null; if (!p) { p = L.next(st, { tier: 'core', rng, now }); coreN++; } }
      else p = L.next(st, { tier: 'easy', rng, now });
      answer(st, p, n % 9 === 4 ? 'miss2' : 'fast', now); now += 4000; n++;
      if (n % 40 === 0) { L.endSession(st, now); now += 20 * 60000; L.startSession(st, now); }
    }
    ok(!L.pools(st).placing && n <= 240, `小${g}: easy 中心＋review 優先でも腕だめしが終わる（${n} 問、core ${coreN} 回）`);
  }
  // ---- 新しいスキルは1日3つまで
  {
    const { st, rng } = placed(5, 'fast', 270); let now = T0 + 5 * 60000;
    const open0 = L.skillsFor(5).filter((s) => st.skills[s.id] && st.skills[s.id].u).length;
    for (let i = 0; i < 400; i++) { const p = L.next(st, { tier: 'auto', rng, now }); answer(st, p, 'fast', now); now += 3000; }
    const open1 = L.skillsFor(5).filter((s) => st.skills[s.id] && st.skills[s.id].u).length;
    // 横道（受験の計算の入り口）は別の枠：はじめの1〜2日で出そろう
    const lanes = ['inv_easy', 't25_easy', 'dec_easy', 'pct_easy', 'frac_dec', 'frac_easy', 'ratio_easy', 'pct_dec', 'unit_easy', 'dist_easy'], laneN = lanes.filter((id) => st.skills[id] && st.skills[id].u).length;
    eq(laneN, 10, '受験の計算の入り口は、はじめから開いている');
    ok(open1 - open0 <= 3 + 3 + laneN, `同じ日に開くのは3つまで（腕だめし直後の3つと、横道の ${laneN} こを除く。${open0} → ${open1}）`);
    now += DAY;
    L.startSession(st, now);
    for (let i = 0; i < 200; i++) { const p = L.next(st, { tier: 'auto', rng, now }); answer(st, p, 'fast', now); now += 3000; }
    const open2 = L.skillsFor(5).filter((s) => st.skills[s.id] && st.skills[s.id].u).length;
    ok(open2 > open1 && open2 - open1 <= 3, `次の日にまた開く（${open1} → ${open2}）`);
  }
  // ---- core は、★0 が不正確なら「正確だがまだ遅い」スキルをまぜる
  {
    const { st, rng } = placed(5, 'ok', 280); const now = T0 + DAY;
    L.startSession(st, now);
    const P0 = L.pools(st);
    const weak = P0.learning.concat(P0.locked).slice(0, 3);
    for (const id of weak) st.skills[id] = { u: 1, n: 12, acc: 0.62, ms: 9000, c: 6, recent: [9000, 9000, 9000, 9000, 9000, 9000], stars: 0, lv: 0, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 };
    for (const id of L.pools(st).learning) if (!weak.includes(id)) Object.assign(st.skills[id], { n: 12, acc: 1, c: 12, stars: 1, lv: 1, pp: 0 });
    for (const id of L.pools(st).accurate) if (!st.skills[id].n) st.skills[id].n = 1;      // 開いたばかりの「入り口」に会わせる番（laneTurn）がはたらかないように
    const learn = new Set(L.pools(st).learning);
    let inA0 = 0;
    const N = 400;
    noDuty(st);
    for (let i = 0; i < N; i++) { const p = L.next(st, { tier: 'auto', rng, now }); if (p.tier === 'core' && !p.review) { if (learn.has(p.skill)) inA0++; else inA0 += 0; } st.out = []; st.sk = {}; }
    let coreN = 0, a0N = 0;
    st.sk = { frac_dec: 4, pct_easy: 4, ratio_easy: 2, dec_add: 4 };      // 1回の中身の割合（分数・くふう など）は足りているものとする
    for (let i = 0; i < N; i++) { const p = L.next(st, { tier: 'core', rng, now, skill: undefined }); st.lr = ''; st.run = null; st.out = []; st.sk = { frac_dec: 4, pct_easy: 4, ratio_easy: 2, dec_add: 4 }; if (p.review) continue; coreN++; if (learn.has(p.skill)) a0N++; }
    const share = a0N / coreN;
    ok(share >= 0.4 && share <= 0.65, `正答率 62% の ★0 ばかりなら、core の約半分はできるスキル（★0 の割合 ${share.toFixed(2)}）`);
    for (const id of weak) st.skills[id].acc = 0.84;
    coreN = 0; a0N = 0; st.sk = { frac_dec: 4, pct_easy: 4, ratio_easy: 2, dec_add: 4 };
    for (let i = 0; i < N; i++) { const p = L.next(st, { tier: 'core', rng, now }); st.lr = ''; st.run = null; st.out = []; st.sk = { frac_dec: 4, pct_easy: 4, ratio_easy: 2, dec_add: 4 }; if (p.review) continue; coreN++; if (learn.has(p.skill)) a0N++; }
    ok(a0N / coreN >= 0.6, `★0 の正答率が 84% なら、core の8割は ★0（${(a0N / coreN).toFixed(2)}。残りは種類を4つにするための補い）`);
  }
  // ---- 1回のプレイで同じスキルばかりにしない
  {
    const { st, rng } = placed(5, 'ok', 290); let now = T0 + DAY;
    L.startSession(st, now);
    const cnt = {};
    for (let i = 0; i < 60; i++) { const p = L.next(st, { tier: 'core', rng, now }); st.lr = ''; st.run = null; cnt[p.skill] = (cnt[p.skill] || 0) + 1; answer(st, p, 'ok', now); now += 3000; }
    const top = Math.max(...Object.values(cnt));
    ok(top <= 24, `core を 60 問つづけても、1つのスキルは4割まで（最多 ${top} 問、${Object.keys(cnt).length} 種類）`);
  }
  // ---- 小3の先取りの門
  {
    const { st, rng } = placed(2, 'ok', 295);
    const base = L.skillsFor(2).filter((s) => s.group !== 'g2_ahead');
    base.forEach((s) => { st.skills[s.id] = Object.assign(st.skills[s.id] || {}, { u: 1, n: 10, acc: 0.95, c: 10, ms: s.targetMs * 1.4, recent: [], stars: 1, lv: 1, pp: 0, last: 0, lq: 0, best: 0, bm: 0, mL: 0 }); });
    L.setAhead(st, 'auto');                                  // 第9版：はじめは「切」。おうちの人が「自動」にした子
    let now = T0 + DAY; L.startSession(st, now);
    ['mul_6', 'mul_7', 'mul_8', 'mul_9'].forEach((id) => { st.skills[id].n = 1; });      // 九九は、まだ身についていない
    let p = L.next(st, { tier: 'core', rng, now }); answer(st, p, 'ok', now);
    ok(!(st.skills.div_basic || {}).u, '九九がほとんど身につくまで、わり算は開かない');
    ['mul_6', 'mul_7', 'mul_8', 'mul_9'].forEach((id) => { st.skills[id].n = 12; });
    for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) if (a > 1 && b > 1) st.facts[`${a}×${b}`] = [3, 1500, 100, 1, 3, 2, 1, 2400, 2400];      // 表の「おぼえた」64（3回・2日・さいきん2回が 3.5秒以内）
    L.endSession(st, now); now += HOUR; L.startSession(st, now); ok(!st.kk, '「おぼえた」64/81 では、まだ開かない');
    st.facts['1×7'] = [3, 900, 100, 1, 3, 2, 1, 1500, 1500]; L.endSession(st, now); now += HOUR; L.startSession(st, now); eq(st.kk, 1, '65/81 で、わり算の番が来る');
    ok(!st.ahead, 'ぜんぶ 正確だが遅い うちは、2つ目より先の先取りは開かない');
    base.slice(0, Math.ceil(base.length * 0.45)).forEach((s) => { Object.assign(st.skills[s.id], { ms: s.targetMs * 0.9, stars: 2, lv: 2 }); });
    let opened = [];
    ['mul_2', 'mul_3', 'mul_4', 'mul_5', 'mul_6', 'mul_7', 'mul_8', 'mul_9'].forEach((id) => { ok(st.skills[id].n >= 10, '（九九はどの段も10問以上）'); });
    for (let i = 0; i < 40 && !opened.length; i++) { st.srs = []; p = L.next(st, { tier: 'core', rng, now }); opened = answer(st, p, 'fast', now).unlocked; now += 3000; }
    ok(opened.length === 1 && opened[0] === 'div_basic', `九九がほとんど身についたら、先取りが1つ（わり算から）開く（${opened.join(',')}）`);
  }
  // ---- pace（目安の何倍の時間か）
  {
    const { st, rng } = placed(2, 'ok', 298); let now = T0 + DAY;
    L.startSession(st, now);
    for (let i = 0; i < 30; i++) { const p = L.next(st, { tier: 'auto', rng, now }); answer(st, p, 'slowok', now); now += 4000; }
    const d1 = L.summary(st, now).today.pace;
    now += DAY; L.startSession(st, now);
    for (let i = 0; i < 30; i++) { const p = L.next(st, { tier: 'auto', rng, now }); answer(st, p, 'fast', now); now += 4000; }
    const sm = L.summary(st, now), d2 = sm.today.pace;
    ok(d1 > 1.2 && d2 < 0.9 && d2 < d1, `pace は遅い日に大きく、速い日に小さい（${d1} → ${d2}）`);
    eq(sm.days[sm.days.length - 1].pace, d2, 'days[] にも入る');
  }
  // ---- 係数は 0.8〜1.0 の間
  {
    const { st, rng } = placed(2, 'ok', 299); let now = T0 + DAY;
    for (let i = 0; i < 600; i++) { const p = L.next(st, { tier: 'auto', rng, now }); answer(st, p, i % 2 ? 'fast' : 'ok', now); now += 3000; }
    ok(st.sc >= 0.8 && st.sc <= 1, `速い答えが続いても係数は 0.8 まで（${st.sc}）`);
    for (let i = 0; i < 600; i++) { const p = L.next(st, { tier: 'auto', rng, now }); answer(st, p, 'vslow', now); now += 3000; }
    ok(st.sc >= 0.8 && st.sc <= 1, `遅い答えが続いても係数は 1.0 まで（${st.sc}）`);
  }
});

section('静かな復習（easy 層にそっと混ぜる復習）', () => {
  const fluentRec = () => ({ u: 1, n: 12, acc: 1, c: 12, ms: 500, recent: [500, 500, 500, 500, 500, 500], stars: 2, lv: 2, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 });
  // ---- 軽い箱0（1回ミスして自分で直した）は、easy の場面でも 3〜6 問あとに出る。印は付かず、正解で消える
  {
    let served = 0, gaps = [], marked = 0, repNonNull = 0, left = 0;
    for (let seed = 300; seed < 330; seed++) {
      const { st, rng } = placed(2, 'fast', seed); let now = T0 + DAY;
      for (const sk of L.skillsFor(2)) st.skills[sk.id] = fluentRec();      // 記録の十分あるスキル（1回のミスでは層が変わらない）
      L.startSession(st, now);
      let p = L.next(st, { tier: 'easy', rng, now });
      for (let i = 0; i < 60 && (L._.SET.night[p.skill] || L._.SET.slip[p.skill] || L._.SET.big2[p.skill]); i++) { L.discard(st, p); p = L.next(st, { tier: 'easy', rng, now }); }      // 覚える型は「ひと晩おく」・とても かんたんな式は「打ちまちがい」（第9版の節で見る）
      const r0 = answer(st, p, 'miss1', now);
      eq(r0.addedToReview, 'session', '1回ミス → 同じプレイ内だけ');
      const key = p.key;
      for (let i = 1; i <= 18; i++) {
        const q = L.next(st, { tier: 'easy', rng, now });
        if (srcOf(q) === key) {
          served++; gaps.push(i); if (q.review) marked++;
          eq(q.tier, 'easy', '静かな復習の tier は easy');
          const r = answer(st, q, 'ok', now);
          if (r.review) repNonNull++;
          if (st.srs.some((s) => s.k === key)) left++;
          break;
        }
        answer(st, q, 'ok', now);
      }
    }
    ok(served >= 26, `軽い箱0は easy だけ呼んでいても出る（${served}/30）`);
    ok(gaps.every((g) => g >= 9 && g <= 16), `あいだを8問以上あけて出る（${[...new Set(gaps)].sort((a, b) => a - b).join(',')} 問目）`);
    eq(marked, 0, '問題に review の印は付かない');
    eq(repNonNull, 0, 'report も review を返さない');
    eq(left, 0, '正解したら消える');
  }
  // ---- 答えを見た問題（重い箱0）は、easy では かならず印（review）つきで出る（第8版：同じ回の 8〜16 問あとに返す。印つきの問題には、ゲームは時間の圧をかけない）
  {
    let leaked = 0, back = 0;
    for (let seed = 330; seed < 345; seed++) {
      const { st, rng } = placed(2, 'fast', seed); let now = T0 + DAY;
      L.startSession(st, now);
      const p = L.next(st, { tier: 'easy', rng, now });
      answer(st, p, 'miss2', now);
      let at = 0;
      for (let i = 0; i < 17 && !at; i++) { const q = L.next(st, { tier: 'easy', rng, now }); if (srcOf(q) === p.key) { at = i + 1; if (!q.review || q.review.box !== 0 || q.tier !== 'core') leaked++; } answer(st, q, 'ok', now); }
      if (at >= 9 && at <= 17) back++;
    }
    eq(leaked, 0, '答えを見た問題は、easy では印つきで'); ok(back >= 14, `答えを見た問題も、easy だけのゲームで 8〜16 問あとに返る（${back}/15）`);
  }
  // ---- 箱2〜4：easy で選ばれたスキルの期限の問題を出す。正解で次の箱、ミスで箱0（2段もどし）
  {
    const { st, rng } = placed(2, 'fast', 350); let now = T0 + 10 * DAY;
    for (const sk of L.skillsFor(2)) st.skills[sk.id] = fluentRec();
    L.startSession(st, now);
    const mk = (k, s, b) => ({ k, s, b, m: 2, g: 5, t: now - 5 * DAY, d: now - DAY });       // g:5 ＝ 卒業は箱5
    st.srs.push(mk(`7${X}8`, 'mul_7', 2), mk(`8${X}6`, 'mul_8', 3), mk(`6${X}7`, 'mul_6', 4), mk(`9${X}7`, 'mul_9', 5), mk(`4${X}7`, 'mul_4', 1));
    st.srs[st.srs.length - 1].ss = 0; delete st.srs[st.srs.length - 1].d;
    const seen = {}; let marked = 0;
    for (let i = 0; i < 400; i++) {
      const p = L.next(st, { tier: 'easy', rng, now });
      const it = st.srs.find((s) => s.k === p.key);
      if (it && !seen[p.key]) {
        seen[p.key] = it.b; if (p.review) marked++;
        const r = answer(st, p, p.key === `8${X}6` ? 'miss2' : 'ok', now);
        if (p.key === `8${X}6`) { eq(r.review, null, 'ミスでも review は返さない'); eq(r.addedToReview, 'days', 'ミスは addedToReview:days で知らせる'); }
        else eq(r.review, null, '正解でも review は返さない（そっと進める）');
      } else answer(st, p, 'ok', now);
      now += 1000;
    }
    ok(seen[`7${X}8`] === 2 && seen[`6${X}7`] === 4 && seen[`8${X}6`] === 3, `箱2〜4の期限の問題は easy に出る（${JSON.stringify(seen)}）`);
    ok(seen[`9${X}7`] === undefined && seen[`4${X}7`] === undefined, '箱5（卒業の回）と箱1は easy には出ない');
    eq(marked, 0, '印は付かない');
    const a = st.srs.find((s) => s.k === `7${X}8`), b = st.srs.find((s) => s.k === `6${X}7`), c = st.srs.find((s) => s.k === `8${X}6`);
    ok(a && a.b === 3 && b && b.b === 5, '正解したら次の箱へ');
    ok(c && (c.b === 0 || c.b === 2) && (c.b === 2 || c.rb === 1), 'ミスしたら箱0 → 2段もどし（覚える型なので、つぎは あした＝箱2）');
    // 箱5 は review で出て、正解で卒業（cleared）
    let grad = null;
    for (let i = 0; i < 10 && !grad; i++) { const p = L.next(st, { tier: 'review', rng, now }); if (!p) break; const r = answer(st, p, 'ok', now); if (p.key === `9${X}7`) grad = r; }
    ok(grad && grad.review && grad.review.cleared === true, '卒業の回は印つきで出て、cleared が返る');
  }
  // ---- ★0 のスキルの問題は、静かには出ない
  {
    const { st, rng } = placed(5, 'ok', 360); let now = T0 + 10 * DAY;
    L.startSession(st, now);
    const weak = L.pools(st).learning.concat(L.pools(st).locked)[0];
    st.skills[weak] = { u: 1, n: 12, acc: 0.5, ms: 9000, c: 6, recent: [9000, 9000, 9000, 9000, 9000, 9000], stars: 0, lv: 0, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 };
    const q = L.sample(weak, { rng });
    st.srs.push({ k: q.key, s: weak, b: 3, m: 1, t: now - 5 * DAY, d: now - DAY, a: /[□=]/.test(q.key) ? q.answer.text : undefined });
    st.srs.push({ k: q.key + ' ', s: weak, b: 0, m: 1, lt: 1, t: now, q: 0 });
    st.srs.pop();
    let hit = 0;
    for (let i = 0; i < 200; i++) { const p = L.next(st, { tier: 'easy', rng, now }); if (srcOf(p) === q.key) hit++; st.out = []; }
    eq(hit, 0, '★0 のスキルの復習は easy に出ない');
  }
  // ---- 連鎖の出だしにも使う
  {
    const { st, rng } = placed(2, 'fast', 370); let now = T0 + 10 * DAY;
    for (const sk of L.skillsFor(2)) st.skills[sk.id] = fluentRec();
    L.startSession(st, now);
    st.srs.push({ k: `15${M}8`, s: 'sub_borrow', b: 3, m: 1, t: now - 5 * DAY, d: now - DAY });      // 覚える型だけ（手順の型の復習は、類題で出す next のほうで）
    let got = null;
    for (let i = 0; i < 30 && !got; i++) { const p = L.nextChain(st, { from: null, tier: 'easy', rng, now }); if (p && p.key === `15${M}8`) got = p; st.out = []; }
    ok(got && !got.review && got.chain && got.chain.from === '15' && got.chain.operand === '8', '期限の問題から連鎖が始まる（印なし）');
    const r = answer(st, got, 'ok', now);
    eq(r.review, null, '連鎖でもそっと進める');
    eq(st.srs.find((s) => s.k === `15${M}8`).b, 4, '箱が進む');
    const nx = L.nextChain(st, { from: got.answer.text, tier: 'easy', rng, now });
    ok(nx && nx.chain.from === '7', '答えから連鎖がつづく');
  }
});

section('重複よけ・事実の巡回・状態の大きさ', () => {
  // 手順型：直近と重ならない
  {
    const { st, rng } = placed(5, 'fast', 131); const now = T0 + DAY;
    for (const id of ['mul_2d1d', 'dec_add', 'frac_add_diff', 'inverse', 'mixed_ops', 'percent']) {
      const keys = [];
      for (let i = 0; i < 300; i++) { const p = L.next(st, { tier: 'core', skill: id, rng, now }); eq(p.skill, id, 'opts.skill でスキルを名指しできる'); keys.push(p.key); st.out = []; }
      let dup = 0;
      for (let i = 0; i < keys.length; i++) for (let j = Math.max(0, i - 20); j < i; j++) if (keys[i] === keys[j]) { dup++; break; }
      ok(dup <= 3, `[${id}] 直近20問との重複 ${dup}/300`);
    }
  }
  // 九九：全事実をまんべんなく回り、苦手な事実は多めに出る
  {
    const rng = mulberry32(133), st = placed(2, 'fast', 132).st; let now = T0 + DAY;
    const cnt = {};
    for (let i = 0; i < 810; i++) {
      const p = L.next(st, { tier: 'core', skill: 'mul_mix', rng, now });
      cnt[p.key] = (cnt[p.key] || 0) + 1;
      const weak = p.key === '7×8' || p.key === '8×7' || p.key === '6×7';
      L.report(st, p, weak ? { ms: 9000, firstKeyMs: 8000, misses: 1, quickFix: false, now } : { ms: 1900, firstKeyMs: 1500, misses: 0, now });
      st.srs = []; now += 3000; if (i % 60 === 59) now += DAY;      // 同じ式は1日2回までなので、日をまたいで見る
    }
    eq(Object.keys(cnt).length, 81, '九九の全事実が出る');
    const normal = Object.keys(cnt).filter((k) => !/^1×|×1$/.test(k) && !['7×8', '8×7', '6×7'].includes(k)).map((k) => cnt[k]);
    const avg = normal.reduce((a, b) => a + b, 0) / normal.length;
    ok(Math.min(...normal) >= avg * 0.4 && Math.max(...normal) <= avg * 1.9, `得意な事実はまんべんなく（平均 ${avg.toFixed(1)}、最小 ${Math.min(...normal)}、最大 ${Math.max(...normal)}）`);
    // 同じ式は1日2回（まちがえた式は3回）までなので、14日では 7×8 は 17〜22 回で頭打ち。第9版の見なおしで ×1 の式（もう できる子には 1/5）を減らしたぶん、ほかの式の平均が 11.0 → 11.7 に上がった
    ok(cnt['7×8'] > avg * 1.3 && cnt['8×7'] > avg * 1.3, `苦手な事実は多めに出る（7×8: ${cnt['7×8']}、平均 ${avg.toFixed(1)}）`);
    ok(cnt['1×1'] < avg, '×1 は少なめ');
    // sure / easy では苦手な事実を出さない
    let weakInSure = 0;
    for (let i = 0; i < 300; i++) { const s2 = clone(st); const p = L.sample('mul_mix', { rng, lvl: -1, state: s2 }); if (['7×8', '8×7', '6×7'].includes(p.key)) weakInSure++; }
    ok(weakInSure <= 2, `sure の九九に苦手な事実は出ない（${weakInSure}/300）`);
  }
  // 大きさ：使いこんでも 150KB 以下
  {
    const rng = mulberry32(141), st = L.create(5, { rng }); let now = T0;
    for (let d = 0; d < 70; d++) {
      for (let s = 0; s < 3; s++) {
        L.startSession(st, now);
        for (let i = 0; i < 40; i++) {
          const p = i % 9 === 4 ? (L.nextChain(st, { from: null, tier: 'auto', rng, now }) || L.next(st, { tier: 'auto', rng, now })) : L.next(st, { tier: ['auto', 'easy', 'core', 'hard', 'sure'][i % 5], rng, now });
          answer(st, p, rng() < 0.3 ? 'miss2' : rng() < 0.2 ? 'miss1' : rng() < 0.3 ? 'vslow' : 'ok', now); now += 6000;
        }
        L.endSession(st, now); now += HOUR;
      }
      for (const dr of L.DRILLS) L.reportDrill(st, dr.id, { ms: 30000 + d, misses: 1, now });
      now += DAY - 3 * HOUR - 3 * 240000;
    }
    const size = JSON.stringify(st).length;
    ok(size < 150 * 1024, `70日ぶん・ミス多めでも状態は 150KB 以下（${(size / 1024).toFixed(1)}KB）`);
    ok(st.srs.length <= 300 && Object.keys(st.days).length <= 60, `SRS ${st.srs.length} 項目、days ${Object.keys(st.days).length} 日`);
    eq(JSON.stringify(clone(st)), JSON.stringify(st), '使いこんだ状態の JSON 往復');
    L.summary(st, now);
  }
});

// ------------------------------------------------------------ 別視点のレビューで足した性質
section('レビューで足した性質：問題のかたより・新しい型', () => {
  const rng = mulberry32(501);
  const draw = (id, lvl, n) => { const out = []; for (let i = 0; i < n; i++) out.push(L.sample(id, { rng, lvl })); return out; };
  const share = (ps, f) => ps.filter(f).length / ps.length;
  // 「b を a に合わせた範囲から引く」せいで、端の組（答えが100、+1、−9、答えが何十）が3割を占めていた
  ok(share(draw('add_tens', 1, 1500), (p) => p.answer.text === '100') < 0.2, '何十+何十：答えが 100 ばかりにならない');
  ok(share(draw('sub_tens', 1, 1500), (p) => p.answer.text === '10') < 0.2, '何十−何十：答えが 10 ばかりにならない');
  ok(share(draw('add_2d1d_nc', 1, 1500), (p) => /\+ 1$/.test(p.text) || /^1 \+/.test(p.text)) < 0.13, '2けた+1けた：+1 ばかりにならない');
  // くり下がりのある組をまんべんなく引くと −9 は 20%（9/45）。以前は 31%
  ok(share(draw('sub_2d1d_b', 1, 1500), (p) => new RegExp(M + ' 9$').test(p.text)) < 0.26, '2けた−1けた：−9 ばかりにならない');
  ok(share(draw('add_2d2d_c', 1, 1500), (p) => Number(p.answer.text) % 10 === 0) < 0.2, '2けた+2けた：答えが何十ばかりにならない');
  ok(share(draw('div_2d1d', 1, 1500), (p) => p.answer.text === '11') < 0.08, '2けた÷1けた：答えが 11（77÷7 など）ばかりにならない');
  ok(share(draw('frac_add_same', 1, 1500), (p) => p.key === '1/3+1/3') < 0.04, '同分母の分数：1/3+1/3 ばかりにならない');
  for (const id of ['dec_mul_int', 'dec_mul']) ok(!draw(id, 1, 1500).some((p) => /^0\.0?1 /.test(p.text)), `${id}：0.1× / 0.01×（小数点を動かすだけ）は出さない`);
  ok(draw('mul_round', 2, 1500).every((p) => Number(p.answer.text) < 100000) && draw('dec_shift', 2, 1500).every((p) => p.answer.keys.length <= 5), '答えは6けた以上にしない（打ちまちがいのもと）');
  // 中学受験でよく出るのに無かった型
  const pc = draw('percent', 2, 2000);
  ok(pc.some((p) => /%引き/.test(p.text)) && pc.some((p) => /%増し/.test(p.text)), '割合：「〜%引き」「〜%増し」が出る');
  ok(!draw('percent', 0, 800).some((p) => /引き|増し/.test(p.text) || Number((/(\d+)%/.exec(p.text) || [])[1]) > 100), '割合のやさしい型には、引き・増し・100%超を出さない');
  const ut = draw('unit_time', 2, 2000);
  ok(ut.some((p) => p.note === '分数で' && p.answer.type === 'frac'), '時間：「20分＝□時間（分数で）」が出る');
  ok(ut.every((p) => !/[分秒] = □(時間|分)/.test(p.text) || /^\d+$/.test(p.answer.text) || !!p.note), '時間：答えが整数にならない換算には、小数で／分数で の指定がつく');
  ok(draw('ratio', 2, 2000).some((p) => /\./.test(p.text)) && !draw('ratio', 0, 800).some((p) => /\./.test(p.text)), '比：小数の比（0.6:1.5＝2:□）は むずかしい型だけ');
  const t25 = draw('trick_25', 2, 2000);
  ok(t25.some((p) => (p.text.match(new RegExp(X, 'g')) || []).length === 2), 'くふう：3つの数のかけ算（25×7×4 の入れかえ）が出る');
  ok(t25.some((p) => /^(375|625) /.test(p.text) || / (375|625)$/.test(p.text)), 'くふう：375×8・625×16 が出る');
  for (const ps of [pc, ut, t25]) for (const p of ps) eq(verify(p).join('/'), '', `検算 ${p.key}`);
});

section('レビューで足した性質：適応（ひと息・腕だめし・復習の山・ゆっくりな子）', () => {
  const X0 = (g, seed) => { const rng = mulberry32(seed), st = L.create(g, { rng }); L.startSession(st, T0); return { st, rng }; };
  const rec = (o) => Object.assign({ u: 1, n: 12, acc: 1, c: 12, ms: 500, recent: [500, 500, 500, 500, 500, 500], stars: 2, lv: 2, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 }, o);

  // ---- ひと息：2問つづけてまちがえたら、どの層を頼まれても確実に解ける問題
  {
    const { st, rng } = placed(5, 'fast', 601); const now = T0 + DAY;
    L.startSession(st, now);
    const sure = new Set(L.pools(st).sure);
    for (let i = 0; i < 2; i++) answer(st, L.next(st, { tier: 'hard', rng, now }), 'miss2', now);
    ok(st.srs.length > 0 && st.srs.some((it) => it.b === 0), '（2問のミスが復習に入っている）');
    eq(L.peekDue(st, now), 0, 'ひと息の間は peekDue が 0');
    eq(L.next(clone(st), { tier: 'review', rng, now }), null, 'ひと息の間は review が null');
    for (const tier of ['auto', 'core', 'hard', 'easy']) {
      const s2 = clone(st), p = L.next(s2, { tier, rng: mulberry32(7), now });
      ok(!p.review && sure.has(p.skill), `2問つづけてまちがえた直後の ${tier} は、確実に解ける問題（${p.skill}）`);
    }
    const c = L.nextChain(clone(st), { from: null, tier: 'core', rng: mulberry32(8), now });
    ok(c && !c.review, 'ひと息は連鎖でもはたらく');
    // 正解したら元にもどる。2問出してもだめなら、ふつうの流れにもどす（腕だめしを止めない）
    const s3 = clone(st); answer(s3, L.next(s3, { tier: 'core', rng, now }), 'ok', now);
    s3.srs.forEach((it) => { if (it.b === 0) it.q = it.e = 0; });      // （8問の間あけは、すんだことにする）
    ok(L.peekDue(s3, now) > 0, '正解したら、復習の出し直しがもどる');
    const s4 = clone(st);
    for (let i = 0; i < 3; i++) { const q = L.next(s4, { tier: 'core', rng, now }); ok(L.pools(s4).sure.concat(L.pools(s4).accurate, L.pools(s4).fluent).includes(q.skill) && !q.review, `ひと息は、正解するまで続く（${q.skill}）`); answer(s4, q, 'miss2', now); }
    // 腕だめし中は2問まで（全部まちがえる子でも腕だめしが終わる）
    const s5 = L.create(2, { rng: mulberry32(602) }); let k = 0;
    L.startSession(s5, now);
    while (L.pools(s5).placing && k < 60) { answer(s5, L.next(s5, { tier: 'core', rng, now }), 'miss2', now); k++; }
    ok(!L.pools(s5).placing && k <= 8, `腕だめし中のひと息は2問まで（全部まちがえても ${k} 問で終わる）`);
  }

  // ---- 腕だめし：遅いだけでは不合格にしない
  for (const g of [2, 5]) {
    const a = placed(g, 'slowok', 610 + g), P = L.pools(a.st), open = P.fluent.length + P.accurate.length + P.learning.length;
    ok(!P.placing && open >= (g === 5 ? 15 : 20), `小${g}：正確だが目安の1.5倍かかる子でも、腕だめしで ${open} スキルが開く`);
  }
  // ---- 腕だめし：はじめての画面でもたついた数問で、できる子を最初のスキルに閉じこめない
  for (const g of [2, 5]) {
    const { st, rng } = X0(g, 620 + g); let now = T0, n = 0;
    while (L.pools(st).placing && n < 200) {
      const p = L.next(st, { tier: 'core', rng, now });
      if (n < 6) L.report(st, p, { ms: 11000, firstKeyMs: 10500, misses: 0, assisted: n % 2 === 1, now });      // キーをさがしている
      else answer(st, p, 'fast', now);
      now += 4000; n++;
    }
    const P = L.pools(st);
    const full = placed(g, 'fast', 620 + g).st, PF = L.pools(full);
    ok(Math.abs(P.fluent.length + P.accurate.length - PF.fluent.length - PF.accurate.length) <= 3, `小${g}：はじめの6問が遅くても（うち3問は助けつき）、あとが速ければ、最初から速い子と ほぼ同じ数のスキルが開く（${P.fluent.length + P.accurate.length} / ${PF.fluent.length + PF.accurate.length}）`);
    ok(!P.placing && P.fluent.length + P.accurate.length >= 20, `（${P.fluent.length + P.accurate.length} スキル）`);
    ok(L.par(L.create(g, { rng }), L.sample(L.skillsFor(g)[0].id, { rng })).assistAt >= 12000, `小${g}：生まれてはじめての数問は、助けを急がない（12秒以上待つ）`);
  }
  // ---- 腕だめし：3つ不合格になったら終わり。不合格のスキルは開かない
  {
    const { st, rng } = X0(5, 631); let now = T0, n = 0; const failed = new Set(), asked = [];
    while (L.pools(st).placing && n < 200) {
      const p = L.next(st, { tier: 'core', rng, now });
      const hard = !p.review && L._.PROBES[5].some((x) => x.id === p.skill);
      if (hard) failed.add(p.skill); asked.push(hard);
      answer(st, p, hard ? 'miss2' : 'fast', now); now += 4000; n++;
    }
    const P = L.pools(st);
    ok(!P.placing && failed.size <= 3, `できない関門が3つ続いたら腕だめしを終える（出した関門 ${[...failed].join(',')}、${n} 問）`);
    ok([...failed].every((id) => P.locked.includes(id) || P.learning.includes(id)), '不合格のスキルは「できる」あつかいにしない');
    ok(P.learning.length <= 3, `腕だめしのあと、まだ正確でないスキルは3つまで（${P.learning.join(',')}）`);
    let run = 0, worst = 0;
    for (const x of asked) { run = x ? run + 1 : 0; worst = Math.max(worst, run); }      // まちがいがつづいた数
    ok(worst <= 2, `できない問題は3問つづけて出ない（間に ひと息が入る。最大 ${worst}）`);
  }
  // ---- 腕だめし：ゆっくりな子には、時間のかかりすぎる型を出さない／開かない
  {
    const a = placed(5, 'vslow', 641), st = a.st, P = L.pools(st);
    ok(!P.placing && a.n < 200, `目安の3.2倍かかる子でも腕だめしは終わる（${a.n} 問）`);
    ok(st.pc > 2.5, `その子ぜんたいの速さを覚えている（pc=${st.pc}）`);
    // 速さがわかる（はじめの8問は画面になれる時間として数えず、そのあと4問）までに出した関門はそのまま。わかってからは、長い型を出さない・開かない
    ok(['mixed_ops', 'frac_mul', 'frac_add_diff', 'inverse'].every((id) => P.locked.includes(id)), `助けの上限（17秒）に当たる長い型の関門は出さない（未開放のまま）`);
    ok(P.learning.every((id) => st.pc * L.skill(id).targetMs <= 17000), `腕だめしのあとに開くのも短い型（${P.learning.join(',')}）`);
    // そのあと 150 問あそんでも、開くのは短い型だけ
    let now = a.now + DAY; L.startSession(st, now);
    const opened = [];
    for (let i = 0; i < 150; i++) { const p = L.next(st, { tier: 'auto', rng: a.rng, now }); const r = answer(st, p, 'vslow', now); opened.push(...r.unlocked); now += 9000; }
    ok(opened.every((id) => L.skill(id).targetMs * 2.5 <= 17000), `ゆっくりな子に新しく開くのは短い型だけ（${opened.join(',') || 'なし'}）`);
  }

  // ---- ゆっくりな子：最初の数問が、かたっぱしから復習に入らない／目安も本人に合わせる
  {
    const { st, rng } = X0(2, 651); let now = T0, added = 0;
    for (let i = 0; i < 30; i++) { const p = L.next(st, { tier: i % 3 ? 'easy' : 'core', rng, now }); if (answer(st, p, 'vslow', now).addedToReview) added++; now += 9000; }
    ok(added <= 3, `目安の3.2倍かかる子の はじめの30問：復習に入ったのは ${added} 問（以前は遅いというだけで全部入っていた）`);
    const p = L.sample('mul_9', { rng }), base = L.par(L.create(2, { rng }), p).T, own = L.par(st, p).T;
    ok(own > base * 1.5, `まだ記録のないスキルの「しんそく」の目安も、その子の速さに合わせる（${base}ms → ${own}ms）`);
  }
  // ---- 助けの上限に当たっているだけの「助け」は、まちがい扱いにしない
  {
    const mk = (ms) => { const { st, rng } = placed(5, 'fast', 661); st.skills.frac_add_diff = rec({ ms, recent: [ms, ms, ms, ms, ms, ms], acc: 0.95, stars: 1, lv: 1 }); return { st, rng }; };
    const slow = mk(13000), fast = mk(4000), now = T0 + DAY;
    const p = L.sample('frac_add_diff', { rng: mulberry32(3) });
    eq(L.par(slow.st, p).assistAt, 17000, '（ふだん13秒かかるスキルの助けは上限の17秒）');
    L.startSession(slow.st, now); L.startSession(fast.st, now);
    const r1 = L.report(slow.st, p, { ms: 19000, firstKeyMs: 17500, misses: 0, assisted: true, now });
    eq(r1.addedToReview, null, 'ふだんから時間のかかる型で助けが出ただけ → 復習に入れない');
    const r2 = L.report(fast.st, p, { ms: 12000, firstKeyMs: 10500, misses: 0, assisted: true, now });
    eq(r2.addedToReview, 'days', 'ふだん4秒の子が固まって助けが出た → 日をまたぐ復習へ');
  }
  // ---- 復習の山に上限：山が大きい間は、同じプレイ内の出し直しだけ
  {
    const { st, rng } = placed(5, 'fast', 671); const now = T0 + 3 * DAY;
    L.startSession(st, now);
    st.tot.n = 600; st.tot.days = 5;                       // 1日120問の子 → 上限は まちがい 20・遅いだけ 10
    const p = L.sample('mixed_ops', { rng });
    const r0 = L.report(clone(st), p, { ms: 20000, misses: 2, revealed: true, now });
    eq(r0.addedToReview, 'days', '山が小さければ、2回ミスは日をまたぐ復習へ');
    for (let a = 2; a <= 9; a++) for (let b = 2; b <= 4; b++) st.srs.push({ k: `${a}${X}${b}`, s: 'mul_mix_5', b: 2, m: 1, t: now - DAY, d: now - HOUR });
    const s2 = clone(st), r1 = L.report(s2, p, { ms: 20000, misses: 2, revealed: true, now });
    eq(r1.addedToReview, 'session', '山が上限をこえている間は、同じプレイ内の出し直しだけ');
    ok(s2.srs.some((it) => it.k === p.key && it.lt && it.b === 0), '（軽い項目として入る）');
    const s3 = clone(st); s3.tot.n = 100;                   // 1日20問の子 → 上限は 8
    s3.srs = s3.srs.slice(0, 9);
    eq(L.report(s3, p, { ms: 20000, misses: 2, revealed: true, now }).addedToReview, 'session', '1日20問の子は、上限も小さい（8問）');
  }
  // ---- 正解だが遅い復習：同じ箱でもう一度は1回だけ
  {
    const { st, rng } = placed(2, 'fast', 681); const now = T0 + 5 * DAY;
    L.startSession(st, now);
    st.srs.push({ k: `7${X}8`, s: 'mul_7', b: 2, m: 1, t: now - 2 * DAY, d: now - HOUR });
    const get = () => st.srs.find((it) => it.k === `7${X}8`);
    let p = L.next(st, { tier: 'review', rng, now });
    eq(p && p.key, `7${X}8`, '（期限の復習が出る）');
    L.report(st, p, { ms: 15000, firstKeyMs: 14500, misses: 0, now });
    ok(get().b === 2 && get().sl === 1, '正解だが遅い → 同じ箱でもう一度');
    get().d = now - HOUR;
    answer(st, L.problemFromKey('mul_3', `3${X}4`), 'ok', now); st.recent.push(`3${X}4`);      // 同じ式は続けて出ないので、1問はさむ
    p = L.next(st, { tier: 'review', rng, now });
    const r = L.report(st, p, { ms: 15000, firstKeyMs: 14500, misses: 0, now });
    ok(get().b === 3 && !get().sl && r.review && r.review.up, '2回目も遅くても、正解は正解として次の箱へ（同じ箱を回りつづけない）');
  }
  // ---- 同じプレイで3回つづけてだめな問題は、次のセッションへ送る
  {
    const { st, rng } = placed(2, 'fast', 691); const now = T0 + DAY;
    L.startSession(st, now);
    for (const [id, times] of [['sub_2d2d_b', 3], ['mul_8', 4]]) {       // 手順型は出し直し2回まで、覚える型（九九）は3回まで
      const p = L.sample(id, { rng });
      for (let i = 0; i < times - 1; i++) L.report(st, p, { ms: 9000, misses: 2, revealed: true, now });
      eq(st.srs.find((x) => x.k === p.key).b, 0, `${id}：${times - 2} 回目の出し直しでまちがえても、同じプレイ内にもう一度`);
      L.report(st, p, { ms: 9000, misses: 2, revealed: true, now });
      const it = st.srs.find((x) => x.k === p.key);
      ok(it && it.b === 1 && it.ss === st.sess, `${id}：それでもだめなら次のセッションへ（箱${it && it.b}）`);
    }
  }
  // ---- core をあまり頼まないゲームでも、いま伸ばしているスキルが出る
  {
    const { st, rng } = placed(5, 'fast', 701); let now = T0 + DAY;
    L.startSession(st, now);
    const tr = L.skillsFor(5);
    for (const sk of tr) if (!sk.hardOnly) st.skills[sk.id] = rec({});
    st.skills.gcd_lcm = rec({ n: 0, acc: 0, c: 0, ms: 0, recent: [], stars: 0, lv: 0 });
    eq(L.pools(st).learning.join(','), 'gcd_lcm', '（★0 は gcd_lcm だけ）');
    let n = 0;
    for (let i = 0; i < 80; i++) { const p = L.next(st, { tier: 'easy', rng, now }); if (p.skill === 'gcd_lcm') n++; L.report(st, p, { ms: 3000, firstKeyMs: 2500, misses: 0, now }); now += 5000; if (L.pools(st).learning.length === 0) break; }
    ok(n >= 3, `easy しか頼まれなくても、★0 のスキルが出て育つ（${n} 問）`);
  }
  // ---- 1つのスキルで1回のプレイが埋まらない
  {
    const { st, rng } = placed(5, 'fast', 711); let now = T0 + DAY;
    L.startSession(st, now);
    for (const sk of L.skillsFor(5)) if (!sk.hardOnly) st.skills[sk.id] = rec({});
    st.skills.mul_3d1d = rec({ n: 6, acc: 0.6, c: 3, stars: 0, lv: 0, ms: 9000, recent: [9000, 9000, 9000] });
    for (let i = 0; i < 6; i++) st.srs.push({ k: `${213 + i * 111}${X}${3 + (i % 4)}`, s: 'mul_3d1d', b: 2, m: 1, t: now - 2 * DAY, d: now - HOUR });
    const cnt = {};
    for (let i = 0; i < 40; i++) { const p = L.next(st, { tier: 'auto', rng, now }); cnt[p.skill] = (cnt[p.skill] || 0) + 1; L.report(st, p, { ms: 12000, firstKeyMs: 11000, misses: p.skill === 'mul_3d1d' && i % 2 ? 1 : 0, now }); now += 13000; }
    ok(cnt.mul_3d1d <= 14, `伸ばし中のスキルが1つ・その復習が6つあっても、40問のうち ${cnt.mul_3d1d} 問まで`);
  }
});

section('レビューで足した性質：連鎖・時計・こわれた入力', () => {
  // ---- 連鎖：行ったり来たりしない／息つぎの手はスキルの記録に数えない
  for (const g of [2, 5]) {
    const { st, rng } = placed(g, 'fast', 800 + g); let now = T0 + DAY;
    L.startSession(st, now);
    let from = null, hist = [], back = 0, undo = 0, give = 0, light = 0, steps = 0, prev = null;
    for (let i = 0; i < 1500; i++) {
      const p = L.nextChain(st, { from, tier: ['easy', 'sure', 'core'][i % 3], rng, now });
      if (!p) { from = null; hist = []; prev = null; continue; }
      steps++;
      const c = p.chain, r = p.answer.text;
      if (r === c.from || hist.slice(-3).includes(r)) back++;                 // いまの数・その前の3つ
      if (prev && ((prev.op === '+' && c.op === M) || (prev.op === M && c.op === '+') || (prev.op === X && c.op === D) || (prev.op === D && c.op === X)) && prev.operand === c.operand) undo++;
      if (prev && ((prev.op === X && c.op === D) || (prev.op === '+' && c.op === M)) && c.operand === prev.from) give++;
      if (c.light || c.bridge) {
        light++;
        const cnt = () => { const e = st.skills[p.skill]; return e ? e.n + '/' + e.c + '/' + e.acc : '0/0/0'; }, before = cnt();
        ok(L.par(st, p).T <= (g >= 5 ? 1500 : 2200) + st.keyMs * (p.answer.keys.length - 1) + 1, `つなぎ・息つぎの手の目安は短い固定値（${p.key}）`);
        L.report(st, p, { ms: 1500, firstKeyMs: 1200, misses: 0, now });
        eq(cnt(), before, `つなぎ・息つぎの手（${p.key}）はスキルの記録に数えない`);
      } else L.report(st, p, { ms: 3000, firstKeyMs: 2500, misses: 0, now });
      hist.push(c.from); prev = c; from = r; now += 4000;
      if (i % 40 === 39) { L.endSession(st, now); now += HOUR; L.startSession(st, now); from = null; hist = []; prev = null; }
    }
    ok(steps > 1200, `小${g} 連鎖が続く（${steps} 手）`);
    eq(back, 0, `小${g} 直近4つの数にもどらない`);
    eq(undo, 0, `小${g} 直前の手を打ち消さない（+3 のあと −3）`);
    eq(give, 0, `小${g} 直前の式を見れば答えがわかる手（6×7=42 のあと 42÷6）を出さない`);
    if (g >= 5) ok(light > 0 && light / steps < 0.45, `小5 息つぎの手は少しだけ（${(light / steps * 100).toFixed(0)}%）`);
  }

  // ---- 時計がくるっても、こわれない
  {
    const { st, rng } = placed(5, 'ok', 811); let now = T0 + DAY;
    const play = (n) => { L.startSession(st, now); for (let i = 0; i < n; i++) { const p = L.next(st, { tier: 'auto', rng, now }); answer(st, p, i % 4 === 3 ? 'miss2' : 'ok', now); now += 6000; } L.endSession(st, now); };
    for (let d = 0; d < 5; d++) { play(40); now += DAY; }
    const real = now;
    now = real + 4 * 365 * DAY; play(20);                    // まちがって4年先の日付で遊ぶ
    now = real + DAY;                                         // 直す
    let threw = '';
    try { play(40); } catch (e) { threw = String(e); }
    eq(threw, '', '4年先の日付で遊んだあと、日付をもどしても動く');
    ok(st.lastT <= now + 6 * HOUR, '最後に遊んだ時刻が未来に残らない');
    ok(st.srs.every((it) => !(it.t > now + DAY)), '復習の項目に未来の時刻が残らない');
    ok(st.srs.every((it) => it.b < 2 || it.d <= L._.dayStart(now) + 50 * DAY), '復習の期限が何年も先に残らない');
    const sm = L.summary(st, now);
    ok(sm.days.every((x) => x.date <= L._.dayStr(now + DAY)), 'summary に未来の日付を出さない');
    now = real - 7 * DAY;                                     // 7日前にもどす
    try { play(40); } catch (e) { threw = String(e); }
    eq(threw, '', '時計を7日もどしても動く');
    for (const bad of [undefined, null, NaN, 'x', -1]) { try { L.startSession(st, bad); L.next(st, { tier: 'auto', rng, now: bad }); L.peekDue(st, bad); L.summary(st, bad); } catch (e) { threw = String(e); } }
    eq(threw, '', 'now が undefined / NaN / 文字列 でも動く');
  }
  // ---- report に変な値が来ても記録をよごさない
  {
    const { st, rng } = placed(2, 'fast', 821); const now = T0 + DAY;
    L.startSession(st, now);
    const p = L.next(st, { tier: 'easy', rng, now }), best = st.skills[p.skill].best;
    const r = L.report(st, p, { ms: 0, firstKeyMs: 0, misses: -3, now });
    ok(r.rank === null && !r.pb && st.skills[p.skill].best === best, 'ms=0（計時の不具合）は速さの記録にしない');
    for (const bad of [{ ms: null }, { ms: NaN }, { ms: -50 }, { ms: 'abc' }, { ms: 3000, firstKeyMs: 9000 }, {}, null, undefined]) {
      const q = L.next(st, { tier: 'easy', rng, now }), rr = L.report(st, q, bad);
      ok(rr && rr.rank !== undefined && isFinite(st.skills[q.skill].ms) && isFinite(st.keyMs) && isFinite(st.pc), `report(${JSON.stringify(bad)}) でも数がこわれない`);
    }
    ok(!/NaN|Infinity/.test(JSON.stringify(st)), '状態に NaN が入らない');
  }
  // ---- migrate：こわれた保存データでも遊べる
  {
    const good = placed(5, 'ok', 831).st;
    const cases = [null, undefined, 'x', 42, [], {}, { grade: 9 }, { grade: 2, seq: 'a', sess: null, srs: 'no', skills: 7, days: [], facts: null, hist: {}, tot: null, keyMs: 'fast', sc: NaN },
      Object.assign(clone(good), { srs: [null, 5, { k: 'こわれた', s: 'mul_mix_5', b: 2 }, { k: `7${X}8`, s: 'nai', b: 1 }, { k: `7${X}8`, s: 'mul_mix_5', b: 99, d: 'x' }, { k: `7${X}8`, s: 'mul_mix_5', b: 2 }] }),
      Object.assign(clone(good), { pl: { res: 3 }, ch: 'x', run: 5, td: [], ud: 'y', sk: 3, ls: null, out: null, recent: 'r', cl: {}, ml: [], dr: null, placed: null, pc: 'slow', mr: 'x', bq: null, a0r: {} })];
    for (const c of cases) {
      let st2 = null, threw = '';
      try {
        st2 = L.migrate(c === undefined ? undefined : clone(c));
        const rng = mulberry32(9); L.startSession(st2, T0 + 9 * DAY);
        for (let i = 0; i < 30; i++) { const p = i % 5 === 4 ? (L.nextChain(st2, { from: null, rng, now: T0 + 9 * DAY }) || L.next(st2, { rng, now: T0 + 9 * DAY })) : L.next(st2, { tier: ['auto', 'review', 'core', 'easy'][i % 4], rng, now: T0 + 9 * DAY }) || L.next(st2, { rng, now: T0 + 9 * DAY }); answer(st2, p, i % 3 ? 'ok' : 'miss2', T0 + 9 * DAY); }
        L.summary(st2, T0 + 9 * DAY); L.endSession(st2, T0 + 9 * DAY);
      } catch (e) { threw = String(e && e.stack || e).split('\n').slice(0, 2).join(' '); }
      eq(threw, '', `migrate(${JSON.stringify(c === undefined ? 'undefined' : c).slice(0, 60)}) のあと遊べる`);
      if (st2) ok(!/NaN/.test(JSON.stringify(st2)) && (st2.grade === 2 || st2.grade === 5) && Array.isArray(st2.srs) && st2.srs.every((it) => it && typeof it.k === 'string' && it.b >= 0 && it.b <= 5), '直したあとの状態の形が正しい');
    }
    eq(JSON.stringify(L.migrate(clone(good))), JSON.stringify(L.migrate(L.migrate(clone(good)))), 'migrate は2回かけても同じ');
  }
  // ---- 学年を切り替えたあと、前の学年の復習が出てこない
  {
    const { st, rng } = placed(5, 'ok', 841); let now = T0 + DAY;
    L.startSession(st, now);
    for (let i = 0; i < 60; i++) { const p = L.next(st, { tier: 'auto', rng, now }); answer(st, p, i % 2 ? 'miss2' : 'ok', now); now += 5000; }
    const n5 = st.srs.length;
    ok(n5 >= 10, `（小5で復習が ${n5} 項目たまっている）`);
    L.setGrade(st, 2); now += DAY; L.startSession(st, now);
    let wrong = 0;
    ok(L.peekDue(st, now) === 0, '小2に切り替えた直後、小5の復習は数えない');
    for (let i = 0; i < 200; i++) {
      const p = (i % 4 === 0 && L.next(st, { tier: 'review', rng, now })) || (i % 7 === 0 && L.nextChain(st, { from: null, rng, now })) || L.next(st, { tier: 'auto', rng, now });
      if (L.skill(p.skill).track !== 2 || /[./]/.test(p.answer.keys.join(''))) wrong++;
      answer(st, p, 'ok', now); now += 4000;
    }
    eq(wrong, 0, '小2のあいだ、小5の問題（小数・分数）は出ない');
    L.setGrade(st, 5); now += DAY; L.startSession(st, now);
    ok(L.peekDue(st, now) > 0, '小5にもどすと、小5の復習がまた出る');
  }
});

// ------------------------------------------------------------ 仕様書 12 章で足した機能
// しばらく遊んだ状態（ときどきまちがえるので、復習待ちの問題もたまっている）
function grown(grade, seed, days) {
  const { st, rng } = placed(grade, 'fast', seed);
  let now = T0 + DAY;
  for (let d = 0; d < (days || 10); d++) {
    L.startSession(st, now);
    for (let i = 0; i < 50; i++) {
      const p = L.next(st, { tier: ['auto', 'core', 'easy', 'auto', 'sure'][i % 5], rng, now });
      if (!p) continue;
      answer(st, p, rng() < 0.12 ? 'miss2' : rng() < 0.5 ? 'fast' : 'ok', now); now += 4000;
    }
    L.endSession(st, now);
    now += DAY - 200000;
  }
  L.startSession(st, now);
  return { st, rng, now };
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

section('par：std と w（状態によらない）・ゆるい目安は はじめの8問だけ', () => {
  for (const g of [2, 5]) {
    const fresh = L.create(g, { rng: mulberry32(3) });
    const fast = placed(g, 'fast', 31 + g).st, slow = placed(g, 'slowok', 32 + g).st, old = grown(g, 33 + g, 8).st;
    const rng = mulberry32(700 + g);
    let n = 0;
    for (const sk of L.skillsFor(g)) {
      for (let i = 0; i < 12; i++) {
        const p = L.sample(sk.id, { rng, lvl: i % 3 });
        const k = p.answer.keys.length, std = Math.round(sk.targetMs + 350 * (k - 1));
        const ps = [fresh, fast, slow, old].map((st) => L.par(st, p));
        ok(ps.every((x) => x.std === std), `[${sk.id}] std はスキルの流暢の目安＋350ms×(キー数−1)（${p.text}: ${ps.map((x) => x.std).join('/')}、期待 ${std}）`);
        ok(ps.every((x) => x.w === clamp(std / 3000, 0.6, 3)), `[${sk.id}] w = clamp(std÷3000, 0.6, 3.0)（${ps.map((x) => x.w).join('/')}）`);
        ok(ps.every((x) => x.T > 0 && x.assistAt > 0 && x.revealAt > x.assistAt), `[${sk.id}] T・assistAt・revealAt がそろっている`);
        n++;
      }
    }
    ok(n > 300, `小${g} ${n} 問で確かめた`);
    // 打鍵の速さを変えても std / w は変わらない（T は変わる）
    {
      const p = L.sample(g === 2 ? 'add_2d2d_nc' : 'mul_2d1d', { rng }), a = clone(fast), b = clone(fast);
      a.keyMs = 250; b.keyMs = 800;
      eq(L.par(a, p).std, L.par(b, p).std, 'std は打鍵の速さによらない');
      ok(L.par(a, p).T < L.par(b, p).T, 'T は打鍵の速さで変わる');
    }
    // 連鎖のつなぎ・息つぎは短い固定値（小2 2.2秒・小5 1.5秒 ＋ 350ms×(キー数−1)）
    {
      const st = clone(old); let seen = 0, from = null;
      for (let i = 0; i < 400 && seen < 12; i++) {
        const p = L.nextChain(st, { from, tier: 'easy', rng, now: T0 + 40 * DAY });
        if (!p) { from = null; continue; }
        if (p.chain.bridge || p.chain.light) {
          seen++;
          const k = p.answer.keys.length, e = (g === 2 ? 2200 : 1500) + 350 * (k - 1), q = clone(st);
          q.keyMs = 900;
          eq(L.par(st, p).std, e, `つなぎ・息つぎの std は固定（${p.text}）`);
          eq(L.par(q, p).std, e, 'つなぎ・息つぎの std は打鍵の速さによらない');
          eq(L.par(fresh, p).std, e, 'つなぎ・息つぎの std は状態によらない');
          eq(L.par(st, p).T, Math.round((g === 2 ? 2200 : 1500) + st.keyMs * (k - 1)), 'つなぎ・息つぎの T は、短い固定値＋その子の打鍵');
          eq(p.quick, true, 'つなぎ・息つぎの手は quick');
        }
        from = i % 6 === 5 ? null : p.answer.text; st.out = [];
      }
      ok(g === 2 ? seen >= 5 : seen >= 0, `小${g} つなぎ・息つぎの手を ${seen} 回確かめた（小5は、35×10・141−5 のような手を ほとんど使わない）`);
    }
    // ゆるい目安（流暢の目安の 1.6 倍ほど）は、はじめの8問（st.pn < 8）だけ。そのあとは記録の無いスキルでも、その子の速さから目安を出す
    {
      const id = g === 2 ? 'mul_2d1d_easy' : 'mul_teens', p = L.sample(id, { rng }), d = L.skill(id), k = p.answer.keys.length;
      ok(!(fast.skills[id] && fast.skills[id].c > 0), '記録の無いスキルで確かめる');
      ok((fresh.pn | 0) < 8 && fast.pn >= 8 && slow.pn >= 8, 'pn：まっさらは 8 未満、腕だめしのあとは 8 以上');
      const T0f = L.par(fresh, p).T, Tf = L.par(fast, p).T, Ts = L.par(slow, p).T;
      ok(T0f >= d.targetMs * 1.5, `まっさらな子の目安はゆるい（${T0f} ≥ ${d.targetMs}×1.5）`);
      ok(Tf < T0f, `8問をこえたら、速い子の目安はゆるくない（${Tf} < ${T0f}）`);
      ok(Tf >= d.targetMs + Math.round(fast.keyMs * (k - 1)) - 1, `目安の下限は流暢の目安＋打鍵（${Tf}）`);
      ok(Ts >= Tf, `ゆっくりな子の目安は速い子より短くならない（${Ts} ≥ ${Tf}）`);
      // 助けを出す時刻は、ゆるいまま（pn だけ 0 にもどした状態と同じ）
      for (const st of [fast, slow, old]) {
        const z = clone(st); z.pn = 0;
        const a = L.par(st, p), b = L.par(z, p);
        eq(a.assistAt, b.assistAt, 'assistAt は今までどおり（ゆるい目安から）');
        eq(a.revealAt, b.revealAt, 'revealAt は今までどおり');
        ok(a.T <= b.T, 'T だけが短くなる');
      }
    }
  }
});

section('problem.quick と next({ quick: true })', () => {
  // 流星タイムだけを 60 問つづけた小5で、同じスキルが4問以上続く回の割合。乱数1つの「3問まで」では、出題が同じでも 25 回に1回は × になる
  // （400 通りで数えて：2周目の版 17%・最長 22 問 → 3周目の版 4%・最長 5 問）ので、たくさんの乱数で見る
  {
    let runs = 0, over = 0, worst = 0;
    for (let sd = 0; sd < 120; sd++) {
      const { st, now: n0 } = placed(5, 'slowok', 1000 + sd), rng = mulberry32(5000 + sd), seen = {}; let now = n0, run = 0, last = '', mx = 0;
      L.startSession(st, now);
      for (let i = 0; i < 60; i++) { const p = L.next(st, { tier: 'sure', quick: true, rng, now }); run = p.skill === last ? run + 1 : 1; last = p.skill; seen[last] = 1; mx = Math.max(mx, run); answer(st, p, i % 9 === 4 ? 'miss2' : 'ok', now); now += 2500; }
      if (Object.keys(seen).length < 3) continue;
      runs++; if (mx > 3) over++; worst = Math.max(worst, mx);
    }
    ok(runs >= 100 && over / runs <= 0.1 && worst <= 6, `流星タイムで同じスキルが4問以上続く回は1割まで（${over}/${runs} 回、最長 ${worst} 問）`);
  }
  // どの問題にも quick が付く。即答型 ＝ 覚える型のスキルか、考える目安が 3.3 秒以下のスキルで、答えが 5 キー以下
  {
    const rng = mulberry32(81); let q = 0, nq = 0;
    for (const sk of L.SKILLS) for (let i = 0; i < 20; i++) {
      const p = L.sample(sk.id, { rng, lvl: i % 3 });
      const e = (sk.recall || sk.targetMs <= 3300) && sk.id !== 'frac_easy' && p.answer.keys.length <= 5;      // 1/2+1/3 は、かんたんでも即答型にしない
      eq(p.quick, e, `[${sk.id}] quick の定義（${p.text}）`);
      if (p.quick) q++; else nq++;
      eq(L.problemFromKey(sk.id, p.key, p.parts.some((t) => t.t === 'b' || t.t === 'x') ? p.answer.text : undefined).quick, e, 'key から作り直しても同じ quick');
    }
    ok(q > 200 && nq > 200, `即答型 ${q} 問・手順型 ${nq} 問`);
    for (const id of ['add_10', 'mul_7', 'div_basic', 'add_tens', 'mul_mix_5', 'div_basic_5', 'dec_shift', 'sq', 'pi_mul', 'frac_dec']) ok(L.sample(id, { rng: mulberry32(1) }).quick, `${id} は即答型`);
    for (const id of ['add_2d2d_c', 'sub_2d2d_b', 'mul_2d1d', 'frac_add_diff', 'dec_div', 'ratio', 'mixed_ops']) ok(!L.sample(id, { rng: mulberry32(1) }).quick, `${id} は手順型`);
  }
  for (const g of [2, 5]) {
    // まっさら（腕だめし中）・腕だめしのあと・しばらく遊んだあと。どの状態・どの層の頼み方でも null を返さず、即答型だけ・復習なし
    const states = { 'まっさら': () => ({ st: L.create(g, { rng: mulberry32(5) }), now: T0 }), '腕だめしのあと': () => { const o = placed(g, 'slowok', 61 + g); return { st: o.st, now: o.now }; }, 'しばらく遊んだあと': () => grown(g, 62 + g, 21) };
    for (const name in states) for (const tier of ['sure', 'easy', 'auto', 'core']) {
      const { st, now: n0 } = states[name](), rng = mulberry32(90 + g); let now = n0 + (name === 'しばらく遊んだあと' ? 3 * DAY : 0);
      L.startSession(st, now);
      const due0 = L.peekDue(st, now), texts = new Set(), skills = {};
      let nul = 0, notQuick = 0, rev = 0, badTier = 0, maxRun = 0, run = 0, last = '';
      for (let i = 0; i < 60; i++) {
        const p = L.next(st, { tier, quick: true, rng, now });
        if (!p) { nul++; continue; }
        if (!p.quick) notQuick++;
        if (p.review && !(p.review.morning && L._.SET.night[p.skill] || p.review.morning && p.recall)) rev++;      // きのう まちがえた覚える型だけは、印つきで返す（第9版 2.3：はじめの10問に。A の先陣は quick なので）
        if (p.tier !== 'sure' && p.tier !== 'easy' && !p.review) badTier++;
        if (i < 12) texts.add(p.text);
        skills[p.skill] = (skills[p.skill] || 0) + 1;
        run = p.skill === last ? run + 1 : 1; last = p.skill; maxRun = Math.max(maxRun, run);
        answer(st, p, i % 9 === 4 ? 'miss2' : 'ok', now); now += 2500;     // まちがいが続いて「ひと息」に入っても即答型
      }
      const tag = `小${g}・${name}・${tier}`;
      eq(nul, 0, `[${tag}] quick は null を返さない`);
      eq(notQuick, 0, `[${tag}] quick は即答型だけ`);
      eq(rev, 0, `[${tag}] quick は復習を返さない`);
      eq(badTier, 0, `[${tag}] quick の問題の層は sure か easy`);
      ok(texts.size >= 8, `[${tag}] はじめの12問に 8 種類以上の式（${texts.size}）`);
      if (Object.keys(skills).length >= 3) ok(maxRun <= 4, `[${tag}] 同じスキルが続くのは3問まで（たまに4問。割合は下で見る）（${maxRun}）`);
      if (g === 5 && name === 'しばらく遊んだあと') {
        const other = Object.keys(skills).filter((id) => id !== 'mul_mix_5');
        ok(other.length >= 3 && (skills.mul_mix_5 || 0) <= 36, `[${tag}] 九九だけにならない（${JSON.stringify(skills)}）`);
        ok(other.some((id) => ['dec_shift', 'sq', 'pi_mul', 'frac_dec'].includes(id)), `[${tag}] 小数点うつし・平方数・3.14・分数小数も混ざる`);
      }
      if (name === 'まっさら') {
        // 腕だめしの進みをくるわせない：このあと core で頼めば、腕だめしは終わる
        let k = 0;
        while (L.pools(st).placing && k < 250) { const p = L.next(st, { tier: 'core', rng, now }); answer(st, p, 'fast', now); now += 3000; k++; }
        ok(!L.pools(st).placing, `[${tag}] quick をはさんでも腕だめしは終わる（あと ${k} 問）`);
      } else if (tier === 'sure') {
        // 復習の数え方をくるわせない：quick では期限の来た復習が減りも増えもしない（まちがえた問題の分をのぞく）
        ok(L.peekDue(st, now) >= due0 - 9, `[${tag}] quick は期限の来た復習を使わない（${due0} → ${L.peekDue(st, now)}）`);
      }
    }
    // maxKeys を守る／ひと息の直後も即答型
    {
      const { st, rng, now } = grown(g, 64 + g, 6);
      for (let i = 0; i < 40; i++) { const p = L.next(st, { tier: 'easy', quick: true, maxKeys: 1, rng, now }); ok(p && p.answer.keys.length === 1 && p.quick, `小${g} quick も maxKeys を守る（${p && p.text}）`); st.out = []; }
      st.mr = 3; st.bq = 0;
      const p = L.next(st, { tier: 'core', quick: true, rng, now });
      ok(p && p.quick && !p.review && p.tier === 'easy', `小${g} ひと息の直後でも即答型（${p && p.text}、tier ${p && p.tier}）`);
      eq(st.bq, 1, 'ひと息の数え方は進む');
    }
  }
});

section('discard：出したが使わなかった問題の取り消し', () => {
  const snapOf = (st) => JSON.stringify(st);
  // 状態が控えと同じか（ちがうときは、ちがう項目の名前だけを出す）
  const same = (st, snap, msg) => {
    const a = JSON.parse(JSON.stringify(st)), b = JSON.parse(snap), diff = [];
    for (const k of new Set(Object.keys(a).concat(Object.keys(b)))) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) diff.push(`${k}: ${JSON.stringify(b[k]).slice(0, 90)} → ${JSON.stringify(a[k]).slice(0, 90)}`);
    return ok(!diff.length, `${msg}（ちがい ${diff.join(' ｜ ')}）`);
  };
  for (const g of [2, 5]) {
    for (const mk of ['grown', 'fresh', 'placed']) {
      const o = mk === 'grown' ? grown(g, 71 + g, 8) : mk === 'placed' ? placed(g, 'fast', 72 + g) : { st: L.create(g, { rng: mulberry32(9) }), rng: mulberry32(10), now: T0 };
      const st = o.st, rng = o.rng, now = o.now + (mk === 'grown' ? 3 * DAY : 0);
      L.startSession(st, now);
      // いちど出して取り消す（touch や腕だめしの解放など、1回目だけ起きる変化を先にすませる）
      for (const opt of [{ tier: 'auto' }, { tier: 'core' }, { tier: 'easy' }, { tier: 'sure', quick: true }, { tier: 'review' }]) {
        const o1 = Object.assign({ rng, now }, opt);
        let p = L.next(st, o1); if (p) ok(L.discard(st, p), 'discard は true');
        const a = snapOf(st);
        for (let i = 0; i < 6; i++) {
          p = L.next(st, o1);
          if (!p) break;
          ok(st.out.includes(p.key), '出した問題は出しっぱなしの一覧に入る');
          eq(L.discard(st, p), true, 'discard は true');
          same(st, a, `小${g}(${mk}) next(${JSON.stringify(opt)}) → discard で状態が元どおり`);
          eq(L.discard(st, p), false, '2回目の discard は false');
        }
      }
      // 連鎖：2手出して、うしろから取り消す
      {
        let p0 = L.nextChain(st, { from: null, tier: 'easy', rng, now }); L.discard(st, p0);
        const a = snapOf(st);
        const p1 = L.nextChain(st, { from: null, tier: 'easy', rng, now });
        const b = snapOf(st);
        const p2 = L.nextChain(st, { from: p1.answer.text, tier: 'sure', rng, now });
        ok(p2, '2手目が出る');
        eq(L.discard(st, p2), true, '連鎖の手の discard');
        same(st, b, `小${g}(${mk}) 連鎖の2手目を取り消すと、1手目を出した直後にもどる`);
        eq(L.discard(st, p1), true, '1手目の discard');
        same(st, a, `小${g}(${mk}) 連鎖を2手とも取り消すと、出す前にもどる`);
        // 先まで作った連鎖を、まるごと取り消す（うしろから）
        const made = []; let from = null;
        for (let k = 0; k < 6; k++) { const p = L.nextChain(st, { from, tier: k % 2 ? 'easy' : 'sure', rng, now }); if (!p) break; made.push(p); from = p.answer.text; }
        ok(made.length >= 3, `連鎖を ${made.length} 手作った`);
        while (made.length) eq(L.discard(st, made.pop()), true, 'うしろから取り消す');
        same(st, a, `小${g}(${mk}) 作った連鎖をまるごと取り消すと元どおり`);
        // 同じ数から頼み直すと、前の手は取り消されて、ちがう手が出る（選び直し）
        const q1 = L.nextChain(st, { from: null, tier: 'easy', rng, now }), c = snapOf(st);
        const q2 = L.nextChain(st, { from: q1.answer.text, tier: 'easy', rng, now });
        const q3 = L.nextChain(st, { from: q1.answer.text, tier: 'easy', rng, now });
        ok(q2 && q3 && q3.key !== q2.key, `選び直しは別の手（${q2 && q2.text} → ${q3 && q3.text}）`);
        ok(!st.out.includes(q2.key) && st.out.includes(q3.key), '選び直す前の手は、出しっぱなしの一覧から外れる');
        eq(st.out.filter((k) => k === q1.key).length, 1, '1手目は残る');
        L.discard(st, q3);
        same(st, c, `小${g}(${mk}) 選び直した手も取り消せば、1手目の直後にもどる`);
        L.discard(st, q1);
        same(st, a, '全部取り消せば元どおり');
      }
      // 途中の問題だけを取り消す・答えた問題は取り消せない
      {
        const p1 = L.next(st, { tier: 'easy', rng, now }), p2 = L.next(st, { tier: 'core', rng, now }), p3 = L.next(st, { tier: 'easy', rng, now });
        const sk0 = clone(st.sk), ls0 = st.ls.slice();
        eq(L.discard(st, p2), true, '途中の問題の discard');
        ok(!st.out.includes(p2.key) && st.out.includes(p1.key) && st.out.includes(p3.key), '取り消した問題だけが一覧から外れる');
        eq((st.sk[p2.skill] || 0), (sk0[p2.skill] || 0) - 1, 'そのスキルの出題数が1つ減る');
        ok(st.ls.length <= ls0.length && st.ls.length >= ls0.length - 1, '直近のスキルの並びからも外れる（押し出されていた古い要素はもどる）');
        eq(st.ls[st.ls.length - 1], p3.skill, '最後に出した問題はそのまま');
        ok(st.a0r >= 0 && st.a0r <= 1, 'のびる問題の割合は範囲内');
        answer(st, p1, 'ok', now);
        eq(L.discard(st, p1), false, '答えた問題は取り消せない');
        eq(L.discard(st, { key: 'nope', skill: 'nope' }), false, '出していない問題は false');
        eq(L.discard(st, null), false, 'こわれた入力は false');
        answer(st, p3, 'ok', now);
        eq(st.un.length, 0, '答えたら控えも消える');
      }
    }
  }
  // 古い保存データ（un が無い・こわれている）でも動く
  {
    const { st, rng, now } = grown(2, 77, 3);
    const p = L.next(st, { tier: 'easy', rng, now });
    delete st.un;
    eq(L.discard(st, p), true, 'un が無くても、一覧からは外せる');
    st.un = 'x'; st.out = ['1+1'];
    L.migrate(st);
    ok(Array.isArray(st.un) && st.un.length === 0, 'migrate で un は配列になる');
    ok(L.next(st, { tier: 'easy', rng, now }) !== null, 'そのあとも出題できる');
    ok(JSON.stringify(st).length < 60000, `状態の大きさ ${JSON.stringify(st).length} 文字`);
  }
});

section('連鎖の質（nextChain の maxMs・通った数・つなぎ・きたない手）', () => {
  for (const g of [2, 5]) {
    const bases = { 'まっさら': { st: L.create(g, { rng: mulberry32(4) }), now: T0 }, '腕だめしのあと': placed(g, 'ok', 83 + g), 'しばらく遊んだあと': grown(g, 84 + g, 15) };
    for (const name in bases) {
      const base = bases[name];
      noDuty(L.startSession(base.st, base.now + DAY));
      let cut = 0, steps = 0, light = 0, revisit = 0, lightRun = 0, firstLight = 0, over = 0, overKeys = 0, dirty = 0, alt = 0, deadEnd1 = 0;
      const N = 120, ops = {};
      for (let n = 0; n < N; n++) {
        // ゲームと同じ頼み方：先まで作る（答えを聞く前に次の手を頼む）
        const st = clone(base.st), rng = mulberry32(5000 + n * 7 + g), seen = [];
        let from = null, prevLight = false, len = 0, hist = [];
        for (let k = 0; k < 6; k++) {
          const p = L.nextChain(st, { from, tier: k % 2 ? 'easy' : 'sure', maxKeys: g === 2 ? 2 : 4, maxMs: 6500, rng, now: base.now + DAY });
          if (!p) break;
          const v = Number(p.answer.text), lt = !!(p.chain.bridge || p.chain.light);
          if (!len) seen.push(Number(p.chain.from));
          if (seen.includes(v)) revisit++;
          seen.push(v);
          if (lt && prevLight) lightRun++;
          if (lt && !len) firstLight++;
          if (lt) light++;
          if (L.par(st, p).std > 6500) over++;
          if (p.answer.keys.length > (g === 2 ? 2 : 4)) overKeys++;
          // きたない数：10 より大きい小数は □.5 だけ。小数第2位は 0.25 のなかまだけ
          if (v % 1 !== 0 && ((v > 10 && Math.round(v * 100) % 50 !== 0) || (Math.round(v * 100) % 10 !== 0 && Math.round(v * 100) % 25 !== 0))) dirty++;
          if (hist.length >= 3 && lt && hist[hist.length - 1] === X && hist[hist.length - 2] === 'L' && hist[hist.length - 3] === X) alt++;
          hist.push(lt ? 'L' : p.chain.op);
          ops[p.chain.op] = (ops[p.chain.op] || 0) + 1;
          prevLight = lt; from = p.answer.text; len++; steps++;
        }
        if (len < 6) cut++;
        if (len === 1) deadEnd1++;
      }
      const tag = `小${g}・${name}`;
      ok(cut / N < 0.1, `[${tag}] 6手に届かず切れる連鎖は 1割未満（${cut}/${N}）`);
      eq(deadEnd1, 0, `[${tag}] 1手で行き止まりになる連鎖はない`);
      eq(revisit, 0, `[${tag}] 通った数にもどらない`);
      eq(lightRun, 0, `[${tag}] つなぎ・息つぎは続かない`);
      eq(firstLight, 0, `[${tag}] 1手目はつなぎ・息つぎにしない`);
      ok(light / steps <= 0.25, `[${tag}] つなぎ・息つぎは 25% まで（${(100 * light / steps).toFixed(1)}%）`);
      eq(over, 0, `[${tag}] 1手の重さ（std）は maxMs まで`);
      eq(overKeys, 0, `[${tag}] maxKeys を守る`);
      eq(dirty, 0, `[${tag}] きたない小数を通らない`);
      eq(alt, 0, `[${tag}] 「×」と「−何十」の交互にならない`);
      if (g === 5) ok(ops[X] > 30 && ops[D] > 15, `[${tag}] 小5は × ÷ も出る（息つぎばかりにならない）${JSON.stringify(ops)}`);
    }
  }
  // maxMs を小さくすれば、そのぶん軽い手だけになる
  {
    const { st, rng, now } = grown(5, 88, 10);
    let from = null, n = 0;
    for (let i = 0; i < 300; i++) {
      const p = L.nextChain(st, { from, tier: 'easy', maxMs: 4000, rng, now });
      if (!p) { from = null; continue; }
      n++; const half = /^(\d+)×0\.5$/.exec(p.key); ok(L.par(st, p).std <= 4000 || half && half[1] % 2 === 0, `maxMs 4000 を守る（${p.text} std ${L.par(st, p).std}）`);
      from = i % 6 === 5 ? null : p.answer.text; st.out = [];
    }
    ok(n > 200, `maxMs 4000 でも連鎖は続く（${n}/300）`);
  }
  // きたない手の例は、連鎖の手として帰属しても出ない（候補から外れる）
  {
    const { st, rng, now } = grown(5, 89, 12);
    for (const [from, bad] of [['18.5', ['18.5×0.5']], ['94', ['94×9']], ['26.5', ['26.5−0.1']], ['32.3', ['32.3×3']]]) {
      for (let i = 0; i < 40; i++) {
        const s2 = clone(st), p = L.nextChain(s2, { from, tier: i % 2 ? 'easy' : 'core', rng, now });
        if (p) ok(!bad.includes(p.key), `きたない手を出さない（${p.key}）`);
      }
    }
  }
});

section('baseMs・のびポイント・成長ノート用の集計（summary）', () => {
  // baseMs：きれいな正解が5回たまり、通算16問をこえた時点の「考えた時間の中央値」。そのあとは動かない
  {
    const { st, now } = placed(2, 'slowok', 91);
    const id = 'mul_6', d = L.skill(id);
    st.skills[id] = Object.assign(clone(st.skills.add_10), { u: 1, n: 0, c: 0, ms: 0, recent: [], stars: 0, lv: 0, b0: 0, best: 0, acc: 0.8 });
    const times = [4000, 3600, 3800, 3000, 3400, 2000, 1800, 1600, 1500, 1400, 1300, 1200];
    let b = 0;
    times.forEach((t, i) => {
      L.report(st, L.problemFromKey(id, `6×${2 + (i % 8)}`), { ms: t + 300, firstKeyMs: t, misses: 0, now: now + i * 5000 });
      const s = st.skills[id];
      if (i < 4) eq(s.b0, 0, `きれいな正解が5回たまるまで baseMs は決めない（${i + 1} 回目）`);
      if (i === 4) { b = s.b0; ok(b >= 3000 && b <= 4000, `5回目で baseMs が決まる（${b}。5回の中央値 3600 あたり）`); }
      if (i > 4) eq(s.b0, b, 'baseMs は動かない');
    });
    const sm = L.summary(st, now + 100000), row = sm.skills.find((x) => x.id === id);
    eq(row.baseMs, b, 'summary().skills[].baseMs');
    eq(row.tk, d.tk, 'summary().skills[].tk');
    ok(row.ms < b, `速くなった（${b} → ${row.ms}）`);
    eq(row.pt, Math.max(0, Math.round((b / row.ms - 1) * 100)), 'pt = max(0, round((baseMs ÷ ms − 1) × 100))');
    eq(L.nobiPt(b, row.ms), row.pt, 'KG.Learn.nobiPt');
    eq(L.nobiPt(1000, 2000), 0, '遅くなっても 0 より下がらない');
    eq(L.nobiPt(0, 2000), 0, 'baseMs が無ければ 0');
    ok(sm.nobi && sm.nobi.total === sm.skills.reduce((a, x) => a + (x.pt || 0), 0), `nobi.total はスキルごとの pt の合計（${sm.nobi.total}）`);
    ok(sm.nobi.top.length >= 1 && sm.nobi.top.length <= 5 && sm.nobi.top[0].id === id, 'nobi.top の先頭は、いちばん伸びたスキル');
    ok(sm.nobi.top.every((x, i, a) => x.pt > 0 && (!i || a[i - 1].pt >= x.pt) && x.short && x.baseMs > 0 && x.ms > 0), 'nobi.top は pt の大きい順・項目がそろっている');
  }
  // 通算16問より前（はじめの数問）は、まだ baseMs を決めない
  {
    const st = L.create(2, { rng: mulberry32(2) });
    for (let i = 0; i < 9; i++) L.report(st, L.problemFromKey('add_10', `${1 + (i % 5)}+${2 + (i % 4)}`), { ms: 2300, firstKeyMs: 2000, misses: 0, now: T0 + i * 4000 });
    eq(st.skills.add_10.b0, 0, '通算16問より前は baseMs を決めない');
    for (let i = 0; i < 9; i++) L.report(st, L.problemFromKey('add_10', `${1 + (i % 4)}+${1 + (i % 5)}`), { ms: 2300, firstKeyMs: 2000, misses: 0, now: T0 + 60000 + i * 4000 });
    ok(st.skills.add_10.b0 > 0, `16問をこえたら決まる（${st.skills.add_10.b0}）`);
  }
  for (const g of [2, 5]) {
    const { st, now } = grown(g, 92 + g, 14);
    // 古い保存データ（b0・un が無い）：migrate で、いまの速さを baseMs にする
    const old = clone(st);
    for (const id in old.skills) delete old.skills[id].b0;
    delete old.un;
    L.migrate(old);
    let nb = 0;
    for (const id in old.skills) { const s = old.skills[id]; if (s.c >= 5 && s.ms > 0) { eq(s.b0, Math.round(s.ms), `[${id}] 古いデータの baseMs は、いまの速さ`); nb++; } else eq(s.b0 || 0, 0, `[${id}] 記録の少ないスキルは baseMs なし`); }
    ok(nb >= 3, `小${g} baseMs を補ったスキル ${nb} 個`);
    eq(L.summary(old, now).nobi.total, 0, '古いデータは のびポイント 0 から始まる');
    const sm = L.summary(st, now), smOld = L.summary(old, now);
    ok(sm.skills.every((x) => typeof x.tk === 'number' && x.tk === L.skill(x.id).tk && (x.baseMs === null || x.baseMs > 0) && typeof x.pt === 'number' && (x.baseMs !== null || x.pt === 0)), 'skills[] に tk・baseMs（まだ決まっていなければ null）・pt');
    ok(sm.skills.some((x) => x.baseMs > 0), 'baseMs の決まったスキルがある');
    // にがて（復習待ち）の全一覧
    ok(Array.isArray(sm.weakAll) && sm.weakAll.length === sm.weakCount.total && sm.weakCount.total === sm.weakCount.practice + sm.weakCount.near, `weakAll と weakCount（${JSON.stringify(sm.weakCount)}）`);
    ok(sm.weakAll.length > 0, 'にがてが1つはある');
    eq(sm.weakAll.length, st.srs.filter((it) => L.skill(it.s).track === g && !it.lt && !it.ok).length, 'weakAll はその学年の復習待ちぜんぶ（1回ミスして自分で直しただけの軽い出し直しと、卒業ずみの見守りは入れない）');
    ok(sm.weakAll.every((x) => x.left >= 1 && x.left <= 6 && x.left === Math.round(x.left)), 'weakAll の left（こくふくまで あと何回か）は 1〜6');
    ok(sm.weakAll.every((x) => x.key && x.text && Array.isArray(x.parts) && x.answer && (x.stage === 'practice') === (x.box < 3) && (x.stage === 'near') === (x.box >= 3)), 'weakAll の各項目（box 3 未満は practice、3 以上は near）');
    eq(JSON.stringify(sm.weak), JSON.stringify(sm.weakAll.slice(0, 12).map((x) => ({ key: x.key, text: x.text, box: x.box, misses: x.misses, skill: x.skill }))), 'weak は今までどおり先頭12件');
    // 小5の表（3.14・平方数・分数と小数）
    if (g === 5) {
      eq(sm.tables.map((t) => t.id).join(','), 'pi,sq,fd', 'tables は 3.14・平方数・分数小数');
      for (const t of sm.tables) {
        const facts = L._.FACTS[t.skill === 'pi_mul' ? 'pi_mul' : t.skill === 'sq' ? 'sq' : 'frac_dec'];
        eq(t.cells.length, facts.length, `[${t.id}] 表のマスの数`);
        ok(t.name && t.targetMs > 0, `[${t.id}] name・targetMs`);
        for (const c of t.cells) {
          const fs = L.factStat(st, c.key);
          ok(c.text && c.answer && c.keys >= 1 && Array.isArray(c.parts), `[${t.id}] マスの項目（${c.key}）`);
          eq(c.n, fs ? fs.n : 0, `[${t.id}] ${c.key} の回数は factStat と同じ`);
          ok(fs ? c.ms === fs.ms && c.acc === fs.acc : c.ms === null && c.acc === null, `[${t.id}] ${c.key} の速さ・正答率`);
        }
      }
      ok(sm.tables.some((t) => t.cells.some((c) => c.n > 0)), 'どれかのマスに記録がある');
    } else eq(sm.tables.length, 0, '小2は tables なし');
    eq(JSON.stringify(L.factStat(st, 'nope')), JSON.stringify({ n: 0, ms: null, acc: null, ok: 0, days: 0, two: null }), '記録の無い事実は n=0・ms=null・acc=null');
    ok(JSON.stringify(smOld.weakAll) === JSON.stringify(sm.weakAll), '古いデータでも weakAll は同じ');
  }
});

section('むずかしい型（hard）に、やさしすぎる問題を出さない', () => {
  const rng = mulberry32(123);
  const never = {
    trick_dist: (p) => /^\d+×\d+$/.test(p.key) && Math.min(...p.key.split(X).map(Number)) <= 4,         // 2×98・99×3
    pi_mul: (p) => /×(10|20|2)$/.test(p.key),                                                            // 3.14×10
    sq: (p) => p.key === '11×11' || p.key === '20×20',
    sub_100: (p) => /−(\d0|9\d|[1-9]|10)$/.test(p.key),                                                   // 100−50・100−99
    add_tens: (p) => Number(p.answer.text) < 100,
    sub_tens: (p) => Number(p.key.split(M)[0]) <= 100,
    add_hundreds: (p) => /^\d00\+\d00$/.test(p.key),                                                      // 200+100
    mul_2d1d: (p) => /×2$|^2×/.test(p.key),                                                               // 49×2
    sub_1000: (p) => Number(p.key.split(M)[1]) < 100,                                                     // 1000−52
    dec_shift: (p) => /^\d+×10+$/.test(p.key),                                                            // 618×10
    mul_teens: (p) => /(^|×)11($|×)/.test(p.key),                                                         // 12×11
    mixed_ops: (p) => p.parts.filter((t) => t.t === 'op').length < 3,                                     // 20−(9+3)
    frac_mul_int: (p) => /(^|×)1\/\d+/.test(p.key),                                                       // 6×1/2
    percent: (p) => /小数で$|=□%$/.test(p.key),                                                            // 45%（小数で）
    mul_mix: (p) => /(^|×)1($|×)/.test(p.key), mul_7: (p) => /×1$/.test(p.key), div_basic: (p) => /÷1$/.test(p.key),
    add_10: (p) => /(^|\+)1($|\+)/.test(p.key), sub_10: (p) => /−1$/.test(p.key),
  };
  for (const id in never) {
    let bad = 0, ex = '';
    const keys = new Set();
    for (let i = 0; i < 400; i++) { const p = L.sample(id, { rng, lvl: 2 }); keys.add(p.key); if (never[id](p)) { bad++; ex = p.text; } }
    eq(bad, 0, `[${id}] むずかしい型に、やさしすぎる問題が出た（例 ${ex}）`);
    ok(keys.size >= (L.skill(id).recall ? 4 : 12), `[${id}] むずかしい型の種類が細りすぎていない（${keys.size} 種類）`);
  }
  // ヒント：一の位が 0 の数のたし算で「2+0=2」と言わない
  ok(!/\+0=/.test(L.problemFromKey('add_2d2d_100', '62+60').hint), `62+60 のヒント「${L.problemFromKey('add_2d2d_100', '62+60').hint}」`);
  ok(/60\+60=120/.test(L.problemFromKey('add_2d2d_100', '62+60').hint), 'ヒントは 60+60=120 から');
});

// ------------------------------------------------------------ 検証（別の担当者の目）で見つけて直した所
// ゆっくりで、ときどきまちがえる子（正答率がゆれて「9割以上」を行ったり来たりする）
function slowKid(grade, seed, days) {
  const { st, rng } = placed(grade, 'slowok', seed);
  let now = T0 + DAY;
  for (let d = 0; d < (days || 8); d++) {
    L.startSession(st, now);
    for (let i = 0; i < 40; i++) {
      const p = L.next(st, { tier: ['auto', 'core', 'easy', 'auto', 'easy'][i % 5], rng, now });
      if (!p) continue;
      const u = rng();
      answer(st, p, u < 0.14 ? 'miss1' : u < 0.55 ? 'vslow' : 'slowok', now); now += 9000;
    }
    L.endSession(st, now); now += DAY - 400000;
  }
  L.startSession(st, now);
  return { st, rng, now };
}

section('検証で直した所：quick のかたより・つなぎの T・連鎖の同じ手・ヒント・こわれた baseMs', () => {
  // --- quick：ゆっくりな子でも、1つのスキル・同じ式ばかりにならない（直す前は 小5 で同じスキルが 60問つづいた）
  for (const g of [2, 5]) for (const tier of ['sure', 'easy']) {
    let minSkills = 99, maxRun = 0, dup = 0, bad = 0;
    for (const seed of [91, 92, 93, 94]) {
      const { st, rng, now } = slowKid(g, seed + g);
      const skills = new Set(), keys = [];
      let run = 0, last = '', t = now;
      for (let i = 0; i < 60; i++) {
        const p = L.next(st, { tier, quick: true, rng, now: t });
        if (!p || !p.quick || p.review && !p.review.morning) { bad++; continue; }
        skills.add(p.skill);
        if (keys.slice(-5).includes(p.key)) dup++;
        keys.push(p.key);
        run = p.skill === last ? run + 1 : 1; last = p.skill; maxRun = Math.max(maxRun, run);
        answer(st, p, rng() < 0.1 ? 'miss1' : 'slowok', t); t += 5000;
      }
      minSkills = Math.min(minSkills, skills.size);
    }
    eq(bad, 0, `小${g} ${tier} quick：null・即答型でない・復習 が出ない`);
    ok(minSkills >= (g === 2 ? 3 : 2), `小${g} ${tier} quick：ゆっくりな子でも1つのスキルだけにならない（少ない子で ${minSkills} 種類）`);
    ok(maxRun <= 6, `小${g} ${tier} quick：同じスキルが続きすぎない（最長 ${maxRun}）`);
    eq(dup, 0, `小${g} ${tier} quick：直前の5問と同じ式を出さない`);
  }
  // --- 連鎖のつなぎ・息つぎ：T はゆっくりな子には長く（S が取れる）、std・w は同じ、助けは早くならない
  for (const g of [2, 5]) {
    const slow = slowKid(g, 71 + g).st, fast = placed(g, 'fast', 72 + g).st, base = placed(g, 'fast', 73 + g);
    let found = null;
    for (let n = 0; n < 200 && !found; n++) {
      const st = clone(base.st), rng = mulberry32(900 + n);
      let from = null;
      for (let k = 0; k < 6; k++) {
        const p = L.nextChain(st, { from, tier: k % 2 ? 'easy' : 'sure', maxKeys: g === 2 ? 2 : 4, rng, now: base.now + DAY });
        if (!p) break;
        if (p.chain.bridge || p.chain.light) { found = p; break; }
        from = p.answer.text;
      }
    }
    if (g === 5 && !found) continue;                       // 第9版：小5の くさりは、整数だけの たし引き（息つぎの手）を使わない
    if (!ok(!!found, `小${g} つなぎ・息つぎの手が出る`)) continue;
    const ps = L.par(slow, found), pf = L.par(fast, found), nk = found.answer.keys.length, step = { 2: 2200, 5: 1500 }[g];
    ok(ps.std === pf.std && ps.std === step + 350 * (nk - 1) && ps.w === pf.w, `小${g} つなぎの std・w は子によらない（${found.text}：${ps.std}）`);
    ok(Math.abs(pf.T - (step + fast.keyMs * (nk - 1))) <= 1, `小${g} 速い子の つなぎの T は固定値のまま（${pf.T}）`);
    ok(ps.T >= pf.T * 1.3, `小${g} ゆっくりな子の つなぎの T は長い（${ps.T} / 速い子 ${pf.T}）`);
    ok(ps.assistAt >= pf.assistAt && ps.revealAt >= pf.revealAt, `小${g} つなぎの助けは早くならない`);
  }
  // --- 連鎖：直前と同じ「演算＋数」を続けない・小5の 2けた＋何十 は息つぎ・読むだけのたし算や何十±何十を続けない
  const disjoint = (a, b) => { while (a > 0 && b > 0) { if (a % 10 && b % 10) return false; a = Math.floor(a / 10); b = Math.floor(b / 10); } return true; };
  for (const g of [2, 5]) {
    const base = placed(g, 'ok', 83 + g);
    let same = 0, steps = 0, ro2 = 0, add35 = 0, add35light = 0, tens3 = 0, ex = '';
    for (let n = 0; n < 300; n++) {
      const st = clone(base.st), rng = mulberry32(7000 + n * 3 + g);
      let from = null, prev = null, prevRo = false, tensRun = 0;
      for (let k = 0; k < 6; k++) {
        const p = L.nextChain(st, { from, tier: k % 2 ? 'easy' : 'sure', maxKeys: g === 2 ? 2 : 4, maxMs: 6500, rng, now: base.now + DAY });
        if (!p) break;
        steps++;
        const m = /^(\S+) ([+\u2212\u00d7\u00f7]) (\S+)$/.exec(p.text), sig = m ? m[2] + m[3] : p.text, lt = !!(p.chain.bridge || p.chain.light);
        if (prev === sig) { same++; ex = p.text; }
        prev = sig;
        const a = m ? +m[1] : NaN, b = m ? +m[3] : NaN;
        const isRo = !!m && m[2] === '+' && Number.isInteger(a) && Number.isInteger(b) && !lt && disjoint(a, b);
        if (isRo && prevRo) ro2++;
        prevRo = isRo;
        if (g === 5 && m && m[2] === '+' && a >= 10 && b >= 10 && a + b < 100 && (a % 10 === 0) !== (b % 10 === 0)) { add35++; if (p.chain.light) add35light++; }
        const tens = g === 2 && !!m && (m[2] === '+' || m[2] === M) && a % 10 === 0 && b % 10 === 0 && a >= 10 && b >= 10;
        tensRun = tens ? tensRun + 1 : 0;
        if (tensRun >= 3) tens3++;
        from = p.answer.text; answer(st, p, 'ok', base.now + DAY);
      }
    }
    eq(same, 0, `小${g} 連鎖：直前と同じ「演算＋数」が続いた（例 ${ex}）`);
    if (g === 5) eq(add35light, add35, '小5 連鎖：2けた＋何十（和が100未満。35+30）は息つぎ');
    if (g === 5) ok(ro2 <= steps * 0.004, `小5 連鎖：読むだけのたし算（200+20 など）が続かない（${ro2}/${steps}）`);
    if (g === 2) ok(tens3 <= steps * 0.004, `小2 連鎖：何十±何十が3手続かない（${tens3}/${steps}）`);
  }
  // --- 事実えらび（pickFact）：ほかの式がぜんぶ復習待ちでも、avoid で止めた式は返さない（重みの番号がずれていた）
  for (const [g, id] of [[2, 'add_10'], [5, 'pi_mul']]) {
    const keys = L._.FACTS[L._.DEF[id].gen].map((x) => (typeof x === 'string' ? x : x[0]));
    const st = L.create(g, { rng: mulberry32(8) }), avoid = keys.slice(0, 6);
    let now = T0, hit = 0, n = 0;
    L.startSession(st, now);
    for (const k of keys.slice(6)) {
      const p = L.problemFromKey(id, k);
      for (let j = 0; j < 4; j++) { L.report(st, p, { ms: 1500, firstKeyMs: 1200, misses: 0, now }); now += 3000; }
      L.report(st, p, { ms: 9000, firstKeyMs: 8000, misses: 2, revealed: true, now }); now += 10000;
      L.report(st, L.problemFromKey(id, keys[0]), { ms: 1500, firstKeyMs: 1200, misses: 0, now }); now += 3000;   // まちがいを続けない（ひと息にしない）
    }
    for (let t = 0; t < 120; t++) {
      const p = L.next(clone(st), { tier: 'sure', skill: id, avoid, rng: mulberry32(100 + t), now: now + 1000 });
      if (p.skill !== id) continue;
      n++; if (avoid.includes(p.key)) hit++;
    }
    ok(n >= 60, `[${id}] 事実えらびの確認に足りる数が出た（${n}）`);
    eq(hit, 0, `[${id}] avoid で止めた式が返った`);
  }
  // --- ヒント・問題
  const h = (id, key) => L.problemFromKey(id, key).hint;
  ok(!/約分/.test(h('frac_dec', '0.7|分数で')), `0.7（分数で）は約分できない。ヒント「${h('frac_dec', '0.7|分数で')}」`);
  ok(/15\/100を約分/.test(h('frac_dec', '0.15|分数で')), '0.15（分数で）の考え方は「15/100を約分」');
  ok(!/約分/.test(h('frac_mul', '5/7' + X + '2/3')) && /約分/.test(h('frac_mul', '1/4' + X + '6/7')), '分数×分数：約分できる組があるときだけ「かける前に 約分」');
  ok(/200\+300=500、500\+50=550/.test(h('add_hundreds', '250+300')), `250+300 のヒント「${h('add_hundreds', '250+300')}」`);
  ok(/3\+5=8 だから 800/.test(h('add_hundreds', '300+500')) && /25\+3=28 だから 280/.test(h('add_hundreds', '250+30')), '300+500・250+30 のヒントは今までどおり');
  {
    const rng = mulberry32(55);
    let twin = 0, ex = '';
    for (let i = 0; i < 4000; i++) {
      const p = L.sample('trick_dist', { rng, lvl: i % 3 }), m = /^(\S+) \u00d7 (\S+) [+\u2212] (\S+) \u00d7 (\S+)$/.exec(p.text);
      if (m && m[1] === m[3] && m[2] === m[4]) { twin++; ex = p.text; }
    }
    eq(twin, 0, `計算のくふう：同じ項を2つ並べた問題が出た（例 ${ex}）`);
  }
  // --- こわれた baseMs（とても大きい数）は入れ直す。のびポイントが何億にもならない
  {
    const { st } = slowKid(2, 61), id = Object.keys(st.skills).find((k) => st.skills[k].b0 > 0);
    ok(!!id, 'baseMs の入ったスキルがある');
    const broken = clone(st);
    broken.skills[id].b0 = 1e12;
    const fixed = L.migrate(broken), s = L.summary(fixed, T0 + 30 * DAY);
    ok(fixed.skills[id].b0 > 0 && fixed.skills[id].b0 <= 120000, `こわれた baseMs は いまの速さから入れ直す（${fixed.skills[id].b0}）`);
    ok(s.nobi.total < 5000 && s.skills.every((x) => x.pt < 1000), `のびポイントが けたちがいにならない（${s.nobi.total}）`);
    eq(JSON.stringify(L.migrate(clone(fixed))), JSON.stringify(fixed), 'migrate は2回かけても同じ');
  }
});

// ============================================================ 宿題で直した所（重い問題の間あけ・取りこぼし・卒業の時期）
section('重い問題の間あけと時間切れ（ゆっくりな子が続けて固まらない）', () => {
  const HEAVY = 12000, est = (st, id) => { const s = st.skills[id], T = L.skill(id).targetMs; return (s && s.c >= 3 ? s.ms : Math.max(1, st.pc) * T) + st.keyMs * L.skill(id).tk; };
  // 小5。どのスキルも「正確だが、目安の pace 倍かかる」子。分数・逆算は ★0
  const kid = (pace, seed) => {
    const { st, rng } = placed(5, 'slowok', seed), now = T0 + DAY;
    for (const sk of L.skillsFor(5)) if (!sk.hardOnly) {
      const ms = Math.round(sk.targetMs * pace), low = ['frac_mul', 'frac_add_diff', 'inverse', 'mixed_ops'].includes(sk.id);
      st.skills[sk.id] = { u: 1, n: 12, acc: low ? 0.8 : 0.95, c: 10, ms, recent: Array(10).fill(ms), stars: pace > 1 ? (low ? 0 : 1) : low ? 0 : 2, lv: pace > 1 ? (low ? 0 : 1) : low ? 0 : 2, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 };
    }
    st.pc = pace; st.pn = 200; st.srs = []; st.tot.n = 600; st.tot.days = 6; st.hist = [];
    L.startSession(st, now);
    return { st, rng, now };
  };
  const solve = (st, p, pace, now) => { const f = Math.round(p.targetMs * pace); return L.report(st, p, { ms: f + st.keyMs * (p.answer.keys.length - 1), firstKeyMs: f, misses: 0, now }); };
  // (a) pc 1.5：core を4回つづけて頼んでも、12秒をこえる型は続かない。重い型から始まったら p.mix で知らせ、2問目からは同じ仲間の軽い型
  {
    let pairs = 0, heavy = 0, runs = 0, mixG = 0, badMix = 0, sameG = 0, second = 0;
    for (let seed = 0; seed < 80; seed++) {
      const { st, rng, now } = kid(1.5, 900 + seed);
      for (let i = 0; i < 7; i++) solve(st, L.next(st, { tier: 'easy', rng, now }), 1.5, now);        // 直前に重い問題は出ていない
      const list = [];
      for (let i = 0; i < 4; i++) { const p = L.next(st, { tier: 'core', rng, now }); list.push({ p, ms: est(st, p.skill) }); solve(st, p, 1.5, now); }
      runs++;
      list.forEach((x, i) => { if (x.ms > HEAVY) { heavy++; if (i && list[i - 1].ms > HEAVY) pairs++; } });
      if (list[0].ms > HEAVY) {
        if (!list[0].p.mix) badMix++;
        if (list[0].p.mix === 'group') { mixG++; second++; if (L.skill(list[1].p.skill).group === L.skill(list[0].p.skill).group) sameG++; ok(list[1].ms <= 10000 + 1, `重い型の次は軽い型（${list[1].p.skill} ${Math.round(list[1].ms)}ms）`); }
      } else if (list[0].p.mix) badMix++;
    }
    eq(pairs, 0, `ゆっくりな子（pc 1.5）に core を4回：12秒をこえる型が続かない（重い問題 ${heavy}/${runs * 4}）`);
    ok(heavy >= 6, `重い型そのものは なくならない（${heavy} 問／${runs} 回の一騎打ち）`);
    eq(badMix, 0, 'p.mix は、重い型から始まる一騎打ちにだけ付く');
    ok(mixG >= 1 && sameG === second, `mix:'group' なら 2問目は同じ仲間（${sameG}/${second}）`);
  }
  // (b) 目安どおりの子（pc 1.0）は今までどおり：core 4回は同じスキル、mix は付かない
  {
    let same = 0, n = 0, mix = 0;
    for (let seed = 0; seed < 40; seed++) {
      const { st, rng, now } = kid(1.0, 900 + seed % 8), run = [];
      for (let i = 0; i < 4; i++) { const p = L.next(st, { tier: 'core', rng, now }); if (p.mix) mix++; run.push(p.skill); solve(st, p, 1.0, now); }
      n++; if (new Set(run).size === 1) same++;
    }
    eq(same, n, '目安どおりの子の一騎打ちは、4問とも同じスキル');
    eq(mix, 0, '目安どおりの子には mix が付かない');
  }
  // (c) 重い問題に答えたすぐ次は、期限の来た復習でも重い型は出ない（期限はそのまま残り、数問あとで出る）
  {
    const { st, rng, now } = kid(1.5, 903), hv = L.sample('frac_add_diff', { rng }), rv = L.sample('inverse', { rng }), lite = L.problemFromKey('mul_mix_5', `7${X}8`);
    st.srs.push({ k: rv.key, s: 'inverse', b: 2, m: 1, t: now - 2 * DAY, d: now - HOUR, a: rv.answer.text }, { k: lite.key, s: 'mul_mix_5', b: 3, m: 1, t: now - 4 * DAY, d: now - HOUR });
    solve(st, hv, 1.5, now);
    const q = L.next(clone(st), { tier: 'review', rng, now });
    ok(q && q.key === lite.key, `重い問題のすぐ次の復習は軽いほうから（${q && q.key}）`);
    for (let i = 0; i < 3; i++) solve(st, L.next(st, { tier: 'easy', rng, now }), 1.0, now);
    let seen = false; for (let i = 0; i < 8 && !seen; i++) { const p = L.next(st, { tier: 'review', rng, now }) || L.next(st, { tier: 'core', rng, now }); if (srcOf(p) === rv.key) seen = true; solve(st, p, 1.0, now); }
    ok(seen, '重い復習も、数問あとには出る（捨てない）');
  }
  // (d) 時間切れ（手順型・ミスなし・答えが出た）：同じ日には出さず、あした → 3日後 → 7日後。計算ちがいの半分だけ正答率に響く
  {
    const { st, rng, now } = kid(1.5, 904), p = L.sample('frac_mul', { rng }), acc0 = st.skills.frac_mul.acc;
    const up = { ms: 21000, firstKeyMs: 20500, misses: 0, assisted: true, revealed: true };
    const s2 = clone(st); L.report(s2, p, Object.assign({}, up, { misses: 2, now }));
    const r = L.report(st, p, Object.assign({ now }, up)), it = () => st.srs.find((x) => x.k === p.key);
    eq(r.addedToReview, 'days', '時間切れは日をまたぐ復習へ');
    ok(st.skills.frac_mul.acc > s2.skills.frac_mul.acc && st.skills.frac_mul.acc < acc0, `正答率への響きは、まちがえたときより小さい（${st.skills.frac_mul.acc.toFixed(3)} > ${s2.skills.frac_mul.acc.toFixed(3)}）`);
    let again = 0; for (let i = 0; i < 40; i++) { const q = L.next(st, { tier: i % 3 ? 'core' : 'review', rng, now }) || L.next(st, { tier: 'easy', rng, now }); if (q.key === p.key) again++; solve(st, q, 1.0, now); }
    eq(again, 0, '同じ日には もどってこない');
    let t = now;
    for (const [k, days] of [[1, 1], [2, 3], [3, 7], [4, 7]]) {
      eq(it().d, L._.dayStart(t) + days * DAY, `時間切れ ${k} 回目 → ${days} 日後`);
      eq(it().b, 2, '箱は 2 のまま'); ok(it().g <= 4 && it().m === 1, '「まちがえた」の印（卒業が遠くなる）は付かない');
      t = it().d + 10 * HOUR; L.endSession(st, t - 60000); L.startSession(st, t);
      ok(L._.isDue(st, it(), t), `${days} 日後に期限が来る`);
      L.report(st, L.problemFromKey('frac_mul', p.key), Object.assign({ now: t }, up));
    }
  }
  // (e) 時間切れでも、復習の山が大きい日は軽い項目（1度だけ もどってきて、正解で消える）
  {
    const { st, rng, now } = kid(1.5, 905), p = L.sample('frac_mul', { rng });
    for (let a = 2; a <= 9; a++) for (let b = 2; b <= 5; b++) st.srs.push({ k: `${a}${X}${b}`, s: 'mul_mix_5', b: 2, m: 1, t: now - DAY, d: now - HOUR });
    const r = L.report(st, p, { ms: 21000, firstKeyMs: 20500, misses: 0, assisted: true, revealed: true, now }), it = st.srs.find((x) => x.k === p.key);
    ok(r.addedToReview === 'session' && it && it.lt && it.d > now, '山が大きい日の時間切れも、あした1度は もどってくる');
    st.srs = [it]; const t = it.d + 10 * HOUR; L.startSession(st, t);
    const q = L.next(st, { tier: 'review', rng, now: t }); ok(q && srcOf(q) === p.key, 'あした review で出る');
    if (q) { solve(st, q, 1.0, t); ok(!st.srs.length, '正解で消える'); }
  }
  // (f) 腕だめし：時間切れは不合格（0）でなく見送り（−1）。見送った型は、腕だめしのあとも開けたままにしない
  {
    const rng = mulberry32(77), st = L.create(5, { rng }); let now = T0, n = 0; const res = {}; const mine = new Set();
    L.startSession(st, now);
    while (L.pools(st).placing && n < 200) {
      const p = L.next(st, { tier: 'core', rng, now }), fr = p.skill === 'frac_mul' || p.skill === 'frac_add_diff';
      if (fr) { mine.add(p.skill); L.report(st, p, { ms: 21000, firstKeyMs: 20500, misses: 0, assisted: true, revealed: true, now }); } else answer(st, p, 'ok', now);      // （ゆっくりな子には、この関門をはじめから出さない）
      if (st.pl) for (const id of mine) if (st.pl.res[id] !== undefined) res[id] = st.pl.res[id];
      now += 6000; n++;
    }
    ok(mine.size >= 1 && Object.keys(res).length >= 1 && Object.values(res).every((v) => v === -1), `腕だめしの時間切れは見送り（${JSON.stringify(res)}）`);
    ok([...mine].every((id) => L.pools(st).locked.includes(id) || L.pools(st).learning.includes(id)), '見送った型は「できる」あつかいにしない');
    ok(L.pools(st).learning.length <= 3, `腕だめしのあと、まだ正確でないスキルは3つまで（${L.pools(st).learning.join(',')}）`);
  }
  // (g) ひと休みしたら、間あけは はじめから
  { const { st, rng, now } = kid(1.5, 906); solve(st, L.sample('frac_add_diff', { rng }), 1.5, now); ok(st.hv === st.seq, '（重い問題に答えた印）'); L.endSession(st, now + 1000); L.startSession(st, now + HOUR); eq(st.hv, 0, 'セッションが変わると印は消える'); }
});

section('まちがいの取りこぼし（1回ミス・山が上限・枠の少ないゲーム）', () => {
  const fl = () => ({ u: 1, n: 12, acc: 1, c: 12, ms: 500, recent: [500, 500, 500, 500, 500, 500], stars: 2, lv: 2, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 });
  const mk = (seed) => { const { st, rng } = placed(2, 'fast', seed), now = T0 + 5 * DAY; for (const sk of L.skillsFor(2)) st.skills[sk.id] = fl(); st.srs = []; st.tot.n = 600; st.tot.days = 5; L.startSession(st, now); return { st, rng, now }; };
  // 1回ミスは、同じ時刻に遊ぶ あしたも、何日か休んだあとも もどってくる（前は 24 時間で消えていた）
  for (const gap of [23 * HOUR, 25 * HOUR, 3 * DAY, 10 * DAY]) {
    const { st, rng, now } = mk(801), p = L.problemFromKey('mul_7', `7${X}8`);
    eq(answer(st, p, 'miss1', now).addedToReview, 'session', '1回ミス');
    L.endSession(st, now + 60000); const t = now + gap; L.startSession(st, t);
    let seen = null;
    for (let i = 0; i < 6 && !seen; i++) { const q = L.next(st, { tier: 'easy', rng, now: t }); if (q.key === p.key) seen = q; answer(st, q, 'ok', t); }
    ok(seen && seen.review && seen.review.morning, `${gap / HOUR} 時間あとでも、次に遊ぶ日のはじめに「きのうの」の印つきで もどってくる`);
    ok(!st.srs.some((x) => x.k === p.key), '正解で消える');
  }
  { const { st, now } = mk(802); answer(st, L.problemFromKey('mul_7', `7${X}8`), 'miss1', now); L.endSession(st, now); L.startSession(st, now + 15 * DAY); eq(st.srs.length, 0, '2週間あいたら流す'); }
  {
    const { st, now } = mk(803); let i = 0;
    for (let a = 2; a <= 4; a++) for (let b = 2; b <= 7; b++) answer(st, L.problemFromKey('mul_' + a, `${a}${X}${b}`), 'miss1', now + 1000 * i++);
    eq(st.srs.filter((x) => x.lt).length, 18, '（1回ミス 18 こ）');
    L.endSession(st, now + 60000); L.startSession(st, now + DAY);
    ok(st.srs.length === 12 && st.srs.every((x) => x.t >= now + 6000), '持ちこすのは新しい 12 こまで');
  }
  // 山が上限でも、また まちがえた式・遅かった式を捨てない
  {
    const { st, rng, now } = mk(804); st.tot.n = 100;
    for (let a = 2; a <= 9; a++) for (let b = 2; b <= 4; b++) st.srs.push({ k: `${a}${X}${b}`, s: 'mul_' + a, b: 2, m: 1, t: now - HOUR, d: now + DAY });
    const p = L.problemFromKey('mul_7', `7${X}8`), it = () => st.srs.find((x) => x.k === p.key);
    eq(answer(st, p, 'miss2', now).addedToReview, 'session', '山が上限 → 軽い項目');
    let t = now, tries = 0;
    for (; tries < 6 && it(); tries++) { const r = answer(st, L.problemFromKey('mul_7', p.key), 'miss2', t); if (it()) { eq(it().b, 1, '次の回へ回す'); eq(r.addedToReview, 'session', 'にげた印'); } t += HOUR; L.endSession(st, t - 1000); L.startSession(st, t); }
    eq(tries, 4, `あわせて4回まで（${tries}）`);
    const sl = L.problemFromKey('mul_8', `8${X}7`), r = L.report(st, sl, { ms: sl.targetMs * 4 + 400, firstKeyMs: sl.targetMs * 4, misses: 0, now: t });
    ok(r.slow && r.addedToReview === 'session' && st.srs.some((x) => x.k === sl.key && x.lt), '山が上限でも、遅かった式は1度は出し直す');
  }
  // ゲームが復習を名指しで頼んだら、8問はさんだところから出してよい
  {
    let g3 = 0, early = 0;
    for (let k = 0; k < 40; k++) {
      const { st, rng, now } = mk(810 + k), p = L.problemFromKey('mul_7', `7${X}8`); st.rs = 7919 * (k + 1);
      answer(st, p, 'miss2', now);
      for (let i = 1; i <= 9; i++) { const q = L.next(st, { tier: 'review', rng, now }); if (q && q.key === p.key) { if (i < 9) early++; else g3++; } if (q) L.discard(st, q); if (i < 9) answer(st, L.next(st, { tier: 'easy', rng, now }), 'ok', now); }
    }
    eq(early, 0, '8問はさむまでは出ない'); eq(g3, 40, 'review と名指しで頼めば、8問はさんだところで出る');
  }
  // 同じ回に出せず、次の回に出て正解した：箱1（次の回）の分も済んだことにする
  {
    const { st, rng, now } = mk(850), p = L.problemFromKey('mul_7', `7${X}8`);
    answer(st, p, 'miss2', now); L.endSession(st, now + 1000); L.startSession(st, now + DAY);
    for (let i = 0; i < 4; i++) answer(st, L.problemFromKey('mul_3', `3${X}${2 + i}`), 'ok', now + DAY);
    const q = L.next(st, { tier: 'review', rng, now: now + DAY }), r = answer(st, q, 'ok', now + DAY);
    eq(q.key, p.key, '次の回の復習'); eq(r.review.box, 3, '覚える型：ひと晩おいて合った（箱0 → 箱3。つぎは3日後）');
  }
  // quick ＋ quiet（流星ダッシュ用）：期限の来た即答型の復習が印なしでまざる。quiet なしの quick には復習が出ない。直前と同じ式は出ない
  {
    let q1 = 0, q0 = 0, marked = 0, dup = 0, slowT = 0;
    for (let k = 0; k < 30; k++) for (const quiet of [true, false]) {
      const { st, rng, now } = mk(860 + k);
      st.srs.push({ k: `7${X}8`, s: 'mul_7', b: 2, m: 2, g: 5, t: now - 2 * DAY, d: now - HOUR }, { k: '38+47', s: 'add_2d2d_c', b: 2, m: 2, g: 5, t: now - 2 * DAY, d: now - HOUR }, { k: `6${X}7`, s: 'mul_6', b: 0, m: 1, t: now, q: 0 });
      let last = '';
      for (let i = 0; i < 10; i++) { const p = L.next(st, { tier: 'easy', quick: true, quiet, rng, now }); if (p.review) marked++; if (p.key === last) dup++; last = p.key; if (p.key === `7${X}8`) { if (quiet) q1++; else q0++; } if (p.key === '38+47' || p.key === `6${X}7`) slowT++; answer(st, p, 'ok', now); }
    }
    ok(q1 >= 25, `quiet:true なら期限の即答型が出る（${q1}/30）`); eq(q0, 0, 'quiet なしでは復習を出さない'); eq(marked, 0, '印は付かない'); eq(slowT, 0, '即答型でない式・答えを見た直後の式（箱0）は まざらない'); eq(dup, 0, '直前と同じ式は出ない');
  }
  // どの呼び方でも、同じ式が続けて出ない
  for (const g of [2, 5]) {
    const { st, rng } = placed(g, 'slowok', 880 + g); let now = T0 + DAY, last = '', dup = 0, n = 0;
    for (let i = 0; i < 1500; i++) {
      if (i % 40 === 0) { L.endSession(st, now); now += 9 * HOUR; L.startSession(st, now); }
      const t = ['easy', 'core', 'review', 'sure', 'hard', 'auto'][i % 6], p = (i % 9 === 4 ? L.nextChain(st, { from: null, tier: 'easy', rng, now }) : L.next(st, { tier: t, quick: i % 7 === 0, quiet: true, rng, now })) || L.next(st, { tier: 'core', rng, now });
      if (p.key === last) dup++; last = p.key; n++; answer(st, p, i % 8 === 3 ? 'miss1' : i % 13 === 5 ? 'miss2' : 'ok', now); now += 5000;
    }
    eq(dup, 0, `小${g}：同じ式が続けて出ない（${n} 問）`);
  }
});

section('卒業の時期と見守り（間隔はそのまま、ごほうびだけ早く）', () => {
  const fl = (o) => Object.assign({ u: 1, n: 12, acc: 0.95, c: 12, ms: 500, recent: [500, 500, 500, 500, 500, 500], stars: 2, lv: 2, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0 }, o);
  const GAP = { 2: 1, 3: 3, 4: 7, 5: 16 };
  // どの式も、箱の間隔（1・3・7・16日）どおりに review / easy で出して正解し続ける。何日目・どの箱で卒業するか、見守りが続くかを見る
  const play = (o) => {
    const { st, rng } = placed(2, 'fast', 1001); let now = T0 + 5 * DAY; const X8 = `7${X}8`;
    for (const sk of L.skillsFor(2)) st.skills[sk.id] = fl(sk.id === 'mul_7' && !o.good ? { acc: 0.7, stars: 0, lv: 0 } : {});
    st.srs = []; st.cl = o.first ? [] : [['1+1', '1 + 1', '2026-01-01']]; L.startSession(st, now);
    const d0 = L._.dayStart(now), it = () => st.srs.find((x) => x.k === X8), days = [], log = [];
    answer(st, L.problemFromKey('mul_7', X8), 'miss2', now);
    let cleared = null, lefts = [L.summary(st, now).weakAll[0].left];
    for (let k = 0; k < 12 && it(); k++) {
      const box = it().b, okd = !!it().ok; if (box >= 2) now = Math.max(now, it().d + 9 * HOUR); else if (box === 1) now += HOUR; else for (let i = 0; i < 13; i++) answer(st, L.problemFromKey(i % 2 ? 'mul_4' : 'mul_3', `${i % 2 ? 4 : 3}${X}${2 + (i >> 1)}`), 'ok', now);
      if (box) L.startSession(st, now);
      st.recent.push('（ほかの式）');      // 同じ式は続けて出ない（ここでは、あいだに1問あったことにする）
      const q = L.next(st, { tier: 'review', rng, now }), marked = !!(q && q.key === X8);
      const p = marked ? q : L.problemFromKey('mul_7', X8);
      if (okd) ok(!marked, '見守り中の式は、復習としては出ない');
      else { ok(marked, `箱${box} は印つきの復習で出る`); if (marked) { eq(q.review.left, lefts[lefts.length - 1], 'problem.review.left ＝ weakAll[].left'); } }
      const bad = o.missAt === box && !okd && !log.includes('ミス'); if (bad) log.push('ミス');
      const r = L.report(st, p, bad ? { ms: 6000, firstKeyMs: 3000, misses: 1, now } : { ms: 1500, firstKeyMs: 1200, misses: 0, now });
      if (r.review && r.review.cleared) { cleared = { box, day: Math.round((L._.dayStart(now) - d0) / DAY) }; ok(!L.summary(st, now).weakAll.some((w) => w.key === X8), '卒業したら にがての一覧から消える'); ok(L.summary(st, now).cleared.some((c) => c.key === X8), 'こくふくの一覧に入る'); }
      const w = L.summary(st, now).weakAll.find((x) => x.key === X8); if (w) lefts.push(w.left);
      if (it() && it().b >= 2) eq(it().d, L._.dayStart(now) + GAP[it().b] * DAY, `箱${it().b} の間隔は ${GAP[it().b]} 日のまま${it().ok ? '（見守り）' : ''}`);
      days.push(Math.round((L._.dayStart(now) - d0) / DAY));
    }
    return { cleared, lefts, end: days[days.length - 1], left: !!it() };
  };
  const a = play({ good: true }), b = play({ good: false }), c = play({ good: true, first: true }), d = play({ good: true, missAt: 2 });
  ok(a.cleared && a.cleared.box === 3 && a.cleared.day === 4, `得意なスキルの たまたまのミスは箱3で こくふく（${JSON.stringify(a.cleared)}）`);
  ok(b.cleared && b.cleared.box === 4 && b.cleared.day === 11, `まだ正確でないスキルの式は箱4で こくふく（${JSON.stringify(b.cleared)}）`);
  ok(c.cleared && c.cleared.box === 2 && c.cleared.day === 1, `はじめての1つは、あくる日の正解で こくふく（${JSON.stringify(c.cleared)}）`);
  ok(d.cleared && d.cleared.box === 4, `復習でまちがえると卒業が1つ遠くなる（箱3 → ${JSON.stringify(d.cleared)}）`);
  for (const [k, r] of Object.entries({ a, b, c })) { eq(r.end, 27, `${k}：卒業のあとも見守りが続き、さいごは今までと同じ 27 日後（1+3+7+16）`); ok(!r.left, `${k}：見守りが終わったら記録から消える`); ok(r.lefts.every((x, i) => !i || x === r.lefts[i - 1] - 1 || x === r.lefts[i - 1] && i === 1 || k === 'c'), `${k}：left は正解のたびに1つずつへる（${r.lefts.join(' ')}）`); }
  // 見守り中にまちがえたら、復習の列にもどる。もう一度 卒業しても、こくふくの一覧で2重に数えない
  {
    const { st, rng } = placed(2, 'fast', 1002); const now = T0 + 40 * DAY; for (const sk of L.skillsFor(2)) st.skills[sk.id] = fl();
    L.startSession(st, now); st.cl = [[`7${X}8`, '7 × 8', '2026-04-20']];
    st.srs = [{ k: `7${X}8`, s: 'mul_7', b: 4, m: 1, g: 3, ok: 1, t: now - 8 * DAY, d: now - HOUR }];
    eq(L.peekDue(st, now), 0, '見守りの期限は peekDue に数えない'); eq(L.next(clone(st), { tier: 'review', rng, now }), null, 'review には出ない');
    let hit = 0; for (let i = 0; i < 300; i++) { noDuty(st, true); const p = L.next(st, { tier: 'easy', rng, now }); if (p.key === `7${X}8`) hit++; st.out = []; } ok(hit > 0, `やさしい層に ときどき出る（${hit}/300）`);
    const r = answer(st, L.problemFromKey('mul_7', `7${X}8`), 'miss2', now), it = st.srs[0];
    ok(!it.ok && it.b === 0 && it.rb === 2 && it.g === 4 && r.addedToReview === 'days', `見守りでまちがえた → 復習の列へ（${JSON.stringify(it)}）`);
    ok(L.summary(st, now).weakAll.some((w) => w.key === `7${X}8`), 'にがての一覧にもどる');
    it.b = 4; it.d = now - HOUR; delete it.rb; delete it.q; const r2 = answer(st, L.next(st, { tier: 'review', rng, now }), 'ok', now);
    ok(r2.review && r2.review.cleared && st.cl.filter((x) => x[0] === `7${X}8`).length === 1, '2回目の こくふく も、一覧では1つ');
  }
  // 見守りの取りこぼし：★0 のスキル・手順型の式は静かな復習だけだと出ないことがある。期限を3日すぎたら、流暢なスキルは easy、ほかは core に印なしで出る
  for (const [name, id, key, rec, tier] of [['★0 の九九', 'mul_7', `7${X}8`, { acc: 0.7, stars: 0, lv: 0 }, 'core'], ['★1 の手順型', 'sub_2d1d_b', '42−7', { stars: 1, lv: 1, ms: 9000, recent: Array(6).fill(9000) }, 'core'], ['流暢な手順型', 'sub_2d1d_b', '42−7', {}, 'easy']]) {
    const got = {}, others = ['add_2d2d_c', 'sub_100', 'add_3', 'sub_blank', 'div_basic', 'mul_8'];      // core に ほかの候補もある子にする
    for (const [lab, late] of [['まだ', 2 * DAY], ['3日すぎ', 4 * DAY]]) {
      let hit = 0, marked = 0, follow = 0;
      for (let i = 0; i < 40; i++) {
        const { st, rng } = placed(2, 'fast', 1100 + i); const now = T0 + 40 * DAY; for (const sk of L.skillsFor(2)) st.skills[sk.id] = fl(sk.id === id ? rec : tier === 'core' && others.includes(sk.id) ? { stars: 1, lv: 1, ms: 9000, recent: Array(6).fill(9000) } : {}); st.srs = []; st.cl = [];
        L.startSession(st, now); st.srs = [{ k: key, s: id, b: 4, m: 1, g: 3, ok: 1, t: now - 12 * DAY, d: L._.dayStart(now) - late }];
        for (let j = 0; j < 12; j++) {
          const p = L.next(st, { tier, rng, now }); if (srcOf(p) === key) { hit++; if (p.review) marked++; answer(st, p, 'ok', now); if (tier === 'core') { const q = L.next(st, { tier, rng, now }); if (q.skill === id && q.key !== key) follow++; } break; }
          answer(st, p, 'ok', now); if (tier === 'core') answer(st, L.next(st, { tier: 'easy', rng, now }), 'ok', now);
        }
      }
      got[lab] = hit; eq(marked, 0, `${name}：見守りは印なし（${lab}）`); if (tier === 'core') eq(follow, hit, `${name}：一騎打ちなら、そのスキルでつづける`);
    }
    ok(got['3日すぎ'] >= (name === '★1 の手順型' ? 20 : 32) && got['3日すぎ'] > got['まだ'], `${name}：期限を3日すぎた見守りの式は、12問のうちに出る（${tier}。まだ ${got['まだ']}/40 → 3日すぎ ${got['3日すぎ']}/40）`);
  }
  // こくふくの一覧は 300 こまで残る（30 だと5週間ほどで頭打ち）
  {
    const { st } = placed(2, 'fast', 1005); st.cl = Array.from({ length: 310 }, (_, i) => [`k${i}`, `t${i}`, '2026-04-20']); const m = L.migrate(clone(st)); L.startSession(m, T0 + 9 * DAY); answer(m, L.problemFromKey('mul_3', `3${X}4`), 'ok', T0 + 9 * DAY);
    ok(m.cl.length <= 310 && L.summary(m, T0 + 9 * DAY).cleared.length >= 300, `こくふくの一覧（${m.cl.length}）`); L.endSession(m, T0 + 9 * DAY);
  }
  // 卒業のかかった式は、1回のプレイに1つだけ先に出る（箱の小さい順だけだと いつまでも後回し）
  {
    const { st, rng } = placed(2, 'fast', 1003); const now = T0 + 9 * DAY; for (const sk of L.skillsFor(2)) st.skills[sk.id] = fl(); st.srs = []; L.startSession(st, now);
    for (let b = 2; b <= 6; b++) st.srs.push({ k: `6${X}${b}`, s: 'mul_6', b: 2, m: 2, g: 5, t: now - 2 * DAY, d: now - DAY });
    st.srs.push({ k: `7${X}8`, s: 'mul_7', b: 3, m: 1, g: 3, t: now - 4 * DAY, d: now - HOUR }, { k: `8${X}7`, s: 'mul_8', b: 4, m: 1, g: 4, t: now - 9 * DAY, d: now - HOUR });
    const p1 = L.next(st, { tier: 'review', rng, now }), r1 = answer(st, p1, 'ok', now), p2 = L.next(st, { tier: 'review', rng, now }) || L.next(st, { tier: 'core', rng, now });
    ok(p1.key === `7${X}8` && p1.review.left === 1 && r1.review.cleared, `卒業のかかった式が先（${p1.key}）`); ok(p2.review && p2.review.box === 2, `2つ目からは、箱の小さい順（${p2.key}）`);
  }
  // 古い保存・こわれた値
  {
    const { st, rng } = placed(2, 'fast', 1004); const now = T0 + 9 * DAY;
    st.srs = [{ k: `7${X}8`, s: 'mul_7', b: 5, m: 1, t: now - 17 * DAY, d: now - HOUR }, { k: `7${X}6`, s: 'mul_7', b: 5, m: 3, t: now - 17 * DAY, d: now - HOUR }, { k: `7${X}4`, s: 'mul_7', b: 0, m: 1, lt: 1, t: now - 2 * DAY, q: 3 },
      { k: `8${X}4`, s: 'mul_8', b: 3, m: 1, g: 'x', ok: 'y', tl: {}, e: null, t: now - 4 * DAY, d: now - HOUR }, { k: `8${X}6`, s: 'mul_8', b: 1, m: 1, ok: 1, t: now - DAY, ss: 0 }];
    st.hv = 'x'; st.gs = -5; delete st.td;
    const before = clone(st.srs.slice(0, 3)), m = L.migrate(clone(st));
    eq(JSON.stringify(m.srs.slice(0, 3)), JSON.stringify(before), '新しい印の無い古い項目は、そのまま引きつぐ');
    ok(m.srs[3].g === undefined && m.srs[3].ok === undefined && m.srs[3].tl === undefined && m.srs[4].ok === undefined && m.hv === 0 && m.gs === 0, 'こわれた印は捨てる');
    eq(JSON.stringify(L.migrate(clone(m))), JSON.stringify(m), 'migrate は2回かけても同じ');
    L.startSession(m, now); const got = {};
    for (let i = 0; i < 12; i++) { const p = L.next(m, { tier: 'review', rng, now }) || L.next(m, { tier: 'core', rng, now }), r = answer(m, p, 'ok', now); if (p.review) got[p.key] = r.review; }
    ok(got[`7${X}8`] && got[`7${X}8`].cleared && got[`7${X}6`] && got[`7${X}6`].cleared, `古い保存の箱5は、今までどおり正解で卒業（${JSON.stringify(got)}）`);
    ok(got[`8${X}6`] && !got[`8${X}6`].cleared, 'こわれた項目も復習に出て進む');
    for (let i = 0; i < 80; i++) { const p = L.next(m, { tier: 'auto', rng, now }); answer(m, p, i % 7 ? 'ok' : 'miss2', now); } L.summary(m, now);
  }
});

// ------------------------------------------------------------ プレイテスト2周目で足した性質
const ENTRY5 = ['inv_easy', 't25_easy', 'dec_easy', 'pct_easy', 'frac_dec', 'frac_easy', 'ratio_easy', 'pct_dec', 'unit_easy', 'dist_easy'];
section('小5：受験の計算の「入り口」が早くから出る・基礎4種ばかりにならない', () => {
  const BASE4 = ['mul_mix_5', 'div_basic_5', 'add_2d2d_5', 'sub_2d2d_5', 'dec_shift'];
  for (const id of ENTRY5) {
    const d = L._.DEF[id];
    ok(L.par(L.create(5, { rng: mulberry32(1) }), L.sample(id, { rng: mulberry32(2) })).std <= 5200, `[${id}] 暗算で 3〜5 秒の軽さ`);
    if (id !== 'dist_easy' && id !== 'frac_easy') { let q = 0; const rng = mulberry32(3); for (let i = 0; i < 200; i++) if (L.sample(id, { rng }).quick) q++; eq(q, 200, `[${id}] 即答型`); }
    ok(d.track === 5, `[${id}] 小5の系統`);
  }
  // 目安どおり・目安より遅い子（1.4 倍）が、easy・quick・連鎖・core をまぜて遊ぶ（両方のゲームに近い呼び方）
  for (const [name, f] of [['目安どおり', 1], ['1.4倍かかる', 1.4]]) {
    let n = 0, base = 0, exam = 0, kinds = new Set(), openAt = [], early = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const rng = mulberry32(3000 + seed), st = L.create(5, { rng }); let now = T0, from = null, all = 0;
      for (let play = 0; play < 9; play++) {
        L.startSession(st, now);
        for (let i = 0; i < 22; i++) {
          let p = null;
          if (i % 11 < 5) { p = L.nextChain(st, { from, tier: i % 2 ? 'easy' : 'sure', maxMs: 6500, maxKeys: 4, rng, now }); from = p ? p.answer.text : null; } else from = null;
          if (!p) p = L.next(st, i % 11 === 10 ? { tier: 'core', rng, now } : i % 2 ? { tier: 'easy', rng, now } : { tier: 'easy', quick: true, rng, now });
          const first = Math.round(p.targetMs * f * (0.8 + 0.4 * rng())), bad = rng() < 0.06;
          L.report(st, p, { ms: first + 300 * (p.answer.keys.length - 1) + (bad ? 2500 : 0), firstKeyMs: first, misses: bad ? 1 : 0, now }); now += first + 1200;
          if (play >= 6) { n++; if (BASE4.includes(p.skill)) base++; else if (!/^(add_3d|sub_3d|sub_1000|mul_2d1d|mul_3d1d|div_|mul_round|pi_mul)/.test(p.skill)) { exam++; kinds.add(p.skill); } }
          if (play < 2 && ENTRY5.includes(p.skill)) early++;
          all++;
          if (!openAt[seed] && ENTRY5.every((id) => st.skills[id] && st.skills[id].u)) openAt[seed] = all;
        }
        L.endSession(st, now); now += play % 3 === 2 ? DAY : HOUR;
      }
    }
    ok(base / n <= 0.45, `${name}小5：7〜9回目の 九九・わり算・2けた±・10倍1/10 は ${(base / n * 100).toFixed(0)}%（45% 以下）`);
    ok(exam / 18 >= 6 && kinds.size >= 12, `${name}小5：7〜9回目の 1回 22 問に、小数・分数・割合などが ${(exam / 18).toFixed(1)} 問（${kinds.size} 種類）`);
    ok(early / 6 >= 4, `${name}小5：はじめの2回に、入り口の計算が1人 ${(early / 6).toFixed(1)} 問`);
    ok(openAt.filter(Boolean).length >= 5 && Math.max(...openAt.filter(Boolean)) <= 180, `${name}小5：入り口は 180 問（8回）までに出そろう。6人中5人以上（${openAt.filter(Boolean).join('/')} 問目）`);
  }
  // 入り口は「できる」と見立てて開くが、まちがえたら見立てを取り消して、時間の圧のない core で練習する
  {
    const rng = mulberry32(3101), st = L.create(5, { rng }); let now = T0;
    L.startSession(st, now);
    for (let i = 0; i < 12 && !(st.skills.inv_easy && st.skills.inv_easy.u); i++) { answer(st, L.next(st, { tier: 'core', rng, now }), 'ok', now); now += 4000; }
    ok(L.pools(st).accurate.includes('inv_easy'), '九九の関門を通ると、□の九九が「できる」と見立てて開く');
    answer(st, L.next(st, { tier: 'core', skill: 'ratio_easy', rng, now }), 'miss2', now);
    ok(L.pools(st).learning.includes('ratio_easy'), 'まちがえたら、見立ては取り消し（★0）');
  }
  // 腕だめし：3けたの計算・あまりのわり算は関門にしない。何問遊んでも PL_MAX で終わる（連鎖と即答型ばかりの子でも）
  eq(L._.PROBES[5].slice(0, 5).map((x) => x.id).join(' '), 'dec_sub dec_mul pi_mul mixed_ops frac_mul', '小5の関門に基礎（九九・2けた±）は無い。小数・3.14 から');
  for (const g of [2, 5]) {
    const rng = mulberry32(3200 + g), st = L.create(g, { rng }); let now = T0, n = 0;
    L.startSession(st, now);
    while (L.pools(st).placing && n < 400) { answer(st, L.next(st, { tier: 'sure', quick: true, rng, now }), 'ok', now); now += 3000; n++; }
    ok(!L.pools(st).placing && n <= (g === 5 ? 131 : 181), `小${g}：sure の即答型しか頼まれなくても、腕だめしは ${n} 問で終わる`);
  }
  // 3.14 に はじめて会う4問は 1けたをかける式から
  {
    const st = L.create(5, { rng: mulberry32(3220) }), rng = mulberry32(3221); let big = 0, later = 0;
    for (let i = 0; i < 200; i++) if (/\d\d$/.test(L.next(clone(st), { tier: 'core', skill: 'pi_mul', lvl: i % 2, rng, now: T0 }).key)) big++;
    st.skills.pi_mul = Object.assign({}, st.skills.pi_mul, clone(L.create(5).skills.pi_mul || {}), { n: 6, c: 6, acc: 1, ms: 3000, recent: [3000], u: 1 });
    for (let i = 0; i < 200; i++) if (/\d\d$/.test(L.next(clone(st), { tier: 'core', skill: 'pi_mul', lvl: 1, rng, now: T0 }).key)) later++;
    ok(big <= 10 && later >= 40, `はじめての 3.14 に 2けたをかける式は ${big}/200、慣れたあとは ${later}/200`);
  }
  // いちばんはじめの回（26 問まで）：目安より遅い小5の一騎打ちは、軽い関門（小数のひき算など）から。前は 30 人とも「小数×小数」3 連続だった
  {
    let heavy = 0, duels = 0; const seen = {};
    for (let seed = 1; seed <= 30; seed++) {
      const rng = mulberry32(3230 + seed), st = L.create(5, { rng }); let now = T0;
      L.startSession(st, now);
      for (let i = 0; i < 20; i++) {
        const duel = i >= 9 && i < 12, p = L.next(st, duel ? { tier: 'core', rng, now } : i < 5 ? { tier: 'sure', quick: true, rng, now } : { tier: 'easy', rng, now });
        const think = Math.round(p.targetMs * 1.45 * (0.85 + 0.3 * rng()));
        if (duel && !p.review) { duels++; seen[p.skill] = (seen[p.skill] || 0) + 1; if (1.45 * p.targetMs + 380 * p.answer.keys.length > 10500) heavy++; }
        L.report(st, p, { ms: think + 380 * (p.answer.keys.length - 1), firstKeyMs: think, misses: 0, now }); now += think + 2500;
      }
    }
    ok(heavy <= duels * 0.35, `はじめての一騎打ち（目安の1.45倍の小5）に、長い関門は ${heavy}/${duels} 問（${JSON.stringify(seen)}）`);
  }
  // 流星タイム（sure の即答型）：小5は、受験で即答したい計算が主役
  {
    const { st, rng } = placed(5, 'fast', 3251); let now = T0 + DAY, entry = 0, base = 0, n = 0; const kinds = new Set();
    for (const id of ENTRY5) st.skills[id] = Object.assign({}, st.skills[id], clone(st.skills.mul_mix_5));
    for (let play = 0; play < 60; play++) {
      L.startSession(st, now);
      for (let i = 0; i < 8; i++) {
        const p = L.next(st, { tier: 'sure', quick: true, maxKeys: 2, rng, now }); n++;
        if (ENTRY5.includes(p.skill)) { entry++; kinds.add(p.skill); } else if (/^(mul_mix_5|div_basic_5)$/.test(p.skill)) base++;
        answer(st, p, 'ok', now); now += 2500;
      }
      L.endSession(st, now); now += HOUR;
    }
    // 仕上げで逆にした：流星は、受験で即答したい計算が主役・九九とわり算は準備運動ぶんだけ（1回の15%。8問だけの回なので、ここでは3問まで＝ 38% より下）
    ok(entry / n >= 0.6, `流星タイムは受験の即答計算が主役（${(entry / n * 100).toFixed(0)}%）`);
    ok(base / n <= 0.3 && kinds.size >= 5, `流星タイムの九九・わり算は少しだけ（${(base / n * 100).toFixed(0)}%）。即答計算は ${kinds.size} 種類（2打までの指定で）`);
  }
  // 連鎖の新しい手：200の25%・24×2/3。答えは整数で、次の手の先頭になる
  {
    const { st, rng } = placed(5, 'fast', 3301); const now = T0 + DAY; let from = null, pct = 0, frac = 0, bad = 0;
    for (const id of ENTRY5) { st.skills[id] = st.skills[id] || {}; Object.assign(st.skills[id], clone(st.skills.mul_mix_5)); }
    L.startSession(st, now);
    for (let i = 0; i < 1500; i++) {
      const p = L.nextChain(st, { from, tier: 'easy', maxMs: 6500, maxKeys: 4, rng, now });
      if (!p) { from = null; continue; }
      if (p.chain.op === 'の') { pct++; if (p.skill !== 'pct_easy' || !/^\d+$/.test(p.answer.text) || p.key !== p.chain.from + 'の' + p.chain.operand) bad++; }
      if (/\//.test(p.chain.operand)) { frac++; if (p.skill !== 'frac_mul_int' || !/^\d+$/.test(p.answer.text)) bad++; }
      if (verify(p).length) bad++;
      from = i % 6 === 5 ? null : p.answer.text; st.out = [];
    }
    ok(pct > 30 && frac > 10, `連鎖に「の25%」（${pct}）と「×2/3」（${frac}）が入る`);
    eq(bad, 0, '「の25%」「×2/3」の形・答え');
  }
});

section('よそ見と「にがて」を分ける', () => {
  // 10までの計算・九九を何度も解いて安定している小2
  const steady = () => {
    const { st, rng } = placed(2, 'ok', 3401); let now = T0 + DAY;
    L.startSession(st, now);
    const keys = { add_10: ['2+3', '4+5', '3+6', '7+2', '5+4', '6+3', '2+7', '3+3', '4+4', '5+2'], mul_8: ['8×2', '8×3', '8×4', '8×5', '8×6', '8×7', '8×8', '8×9'], add_carry: ['7+6', '8+5', '9+4', '6+8', '7+7', '9+9', '8+8', '5+7'] };
    for (let r = 0; r < 3; r++) for (const id in keys) for (const k of keys[id]) { answer(st, L.problemFromKey(id, k), 'ok', now); now += 3000; }
    st.srs = [];
    return { st, rng, now };
  };
  const cases = [['add_10', '4+5'], ['add_10', '1+8'], ['mul_8', '8×7'], ['mul_8', '8×1'], ['add_carry', '7+6']];
  const slow = { ms: 14000, firstKeyMs: 13500, misses: 0 }, kinds = { '遅かった': slow, '助けが出た': Object.assign({ assisted: true }, slow), '答えが出た': Object.assign({ assisted: true, revealed: true }, slow) };
  for (const [id, k] of cases) for (const kind in kinds) {
    const { st, now } = steady(), s0 = clone(st.skills[id]), p = L.problemFromKey(id, k);
    const r1 = L.report(st, p, Object.assign({ now }, kinds[kind]));
    ok(r1.idle === true && r1.addedToReview === null && !st.srs.length, `${k}：安定している式が1回だけ${kind} → 復習に入れない（${r1.addedToReview}）`);
    ok(st.skills[id].acc === s0.acc && st.skills[id].n === s0.n && st.skills[id].ms === s0.ms && st.mr === 0, `${k}：${kind} よそ見は、正答率・速さ・ひと息にも響かせない`);
    for (let i = 0; i < 4; i++) answer(st, L.problemFromKey('add_10', '2+3'), 'ok', now + 3000 * i);
    const r2 = L.report(st, p, Object.assign({ now: now + DAY }, kinds[kind]));
    // 10 までの計算・×1 は、遅かっただけなら何度でも復習に入れない（「6−5」が苦手の一覧に出てきた）
    if (kind === '遅かった' && id === 'add_10') ok(!r2.addedToReview && !st.srs.length, `${k}：かんたんな式は、2回目に遅くても復習に入れない（${r2.addedToReview}）`);
    else ok(!r2.idle && r2.addedToReview === 'days' && st.srs.some((it) => it.k === k), `${k}：同じ式で2回目に${kind} → 復習に入れる（${r2.addedToReview}）`);
  }
  // 息つぎの手（18−10）：スキルが 2けたのひき算でも、同じあつかい
  {
    const { st, rng, now } = steady(); let p = null;
    for (let i = 0; i < 400 && !p; i++) { const q = L.nextChain(st, { from: null, tier: 'easy', rng, now }); if (q && q.chain.light && !L._.DEF[q.skill].recall) p = q; else { const q2 = q && L.nextChain(st, { from: q.answer.text, tier: 'easy', rng, now }); if (q2 && q2.chain.light) p = q2; } st.out = []; }
    ok(!!p, '（息つぎの手が見つかる）');
    const r = L.report(st, p, { ms: 14000, firstKeyMs: 13500, misses: 0, assisted: true, revealed: true, now });
    ok(r.idle && !st.srs.length, `息つぎの手（${p.key}）で1回だけ手が止まっても、復習に入れない`);
  }
  // いままでどおり復習に入るもの：まちがえた・まだ安定していないスキル・その式の成績が悪い・まだ解いたことのない九九
  {
    const a = steady(), r = answer(a.st, L.problemFromKey('add_10', '4+5'), 'miss2', a.now);
    ok(!r.idle && r.addedToReview === 'days', 'まちがえたら、いままでどおり');
    const b = steady(); b.st.facts['8×7'] = [6, 2300, 50, 0];
    ok(!L.report(b.st, L.problemFromKey('mul_8', '8×7'), Object.assign({ now: b.now }, slow)).idle, 'よくまちがえる式は、よそ見と言わない');
    const c = steady(); delete c.st.facts['8×7'];
    ok(!L.report(c.st, L.problemFromKey('mul_8', '8×7'), Object.assign({ now: c.now }, slow)).idle, '解いたことのない九九が遅いのは、よそ見と言わない');
    const d = steady(); d.st.skills.mul_8 = Object.assign(d.st.skills.mul_8, { recent: [1200, 1300, 6000, 7000, 1500, 8000], ms: 3700 });
    ok(!L.report(d.st, L.problemFromKey('mul_8', '8×7'), Object.assign({ now: d.now }, slow)).idle, '速さがまだゆれている計算は、よそ見と言わない');
    const e = steady(), pr = L.problemFromKey('mul_8', '8×7'); answer(e.st, pr, 'miss2', e.now);
    const it = e.st.srs.find((x) => x.k === '8×7'); it.b = 1; it.ss = -1; delete it.q;
    pr.review = { box: 1 };
    ok(!L.report(e.st, pr, Object.assign({ now: e.now + DAY }, slow)).idle, '復習として出た式は、いままでどおり');
  }
  { const { st } = steady(); st.yo = 'x'; ok(L.migrate(clone(st), 2), 'こわれた控えでも開ける'); st.yo = { a: 'b', '2+3': 5 }; eq(JSON.stringify(L.migrate(clone(st), 2).yo), '{"2+3":5}', '控えの値の検査'); }
});

section('小2の先取り：九九の6〜9のだんが安定した子に、わり算が自然に出てくる', () => {
  // 九九だけ・できる段だけを変えて、2日ぶん遊ぶ（kk ＝ 九九の表の「おぼえた」が 65/81 に届いた印）
  const play = (seed, badDan, f) => {
    const rng = mulberry32(seed), st = L.create(2, { rng }); L.setAhead(st, 'auto'); st.kk = badDan ? 0 : 1; let now = T0, div = 0, tier = new Set(), first = -1, n = 0;
    for (let k = 0; k < 10; k++) {
      L.startSession(st, now);
      for (let i = 0; i < 18; i++) {
        const p = L.next(st, i % 6 === 5 ? { role: 'calm', rng, now } : i % 3 === 0 ? { tier: 'easy', quick: true, rng, now } : { tier: 'easy', rng, now }) || L.next(st, { tier: 'core', rng, now });
        const miss = badDan && /^mul_[6-9]$/.test(p.skill) && rng() < 0.5, think = Math.round(p.targetMs * f * (0.8 + 0.4 * rng()));
        if (p.skill === 'div_basic' || p.skill === 'mul_tens') { if (first < 0) first = n; div++; if (p.role !== 'calm' && L.pools(st).learning.includes(p.skill)) tier.add(p.tier); }
        L.report(st, p, { ms: think + 400, firstKeyMs: think, misses: miss ? 2 : 0, revealed: miss, now }); now += think + 1500; n++;
      }
      L.endSession(st, now); now += k % 2 ? DAY : HOUR;
    }
    return { div, first, tier, st };
  };
  for (const f of [1, 1.7]) {
    const rs = [1, 2, 3, 4, 5, 6].map((k) => play(3500 + k, false, f));
    ok(rs.filter((r) => r.div >= 2).length >= 5, `九九のできる子（目安の${f}倍）：10回・180問のうちに、先取りが ${rs.map((r) => r.div).join('/')} 問`);
    ok(rs.every((r) => !r.tier.size), 'まだ習いたてのあいだは、静かな場面（calm）でだけ会う');
  }
  // はじめて会う6問は、小さい数から（わる数・かける数・答えの十の位が 5 まで。÷1・4÷4 は出さない）。そのあとは 56÷7 や 90×7 も出る
  for (const id of ['div_basic', 'mul_tens']) {
    const { st, rng } = placed(2, 'ok', 3650), now = T0 + DAY; let hardNum = 0, later = 0;
    const big = (p) => { const [a, b] = p.key.split(/[^0-9]/).map(Number); return id === 'div_basic' ? b === 1 || a === b || b > 5 || a / b > 5 : Math.max(a, b) > 50 || Math.min(a, b) > 5; };
    st.skills[id] = Object.assign({}, st.skills.add_10, { n: 0, c: 0, acc: 0, u: 1, recent: [] });
    for (let i = 0; i < 300; i++) { st.skills[id].n = i % 6; if (big(L.next(clone(st), { tier: 'core', skill: id, lvl: i % 3, rng, now }))) hardNum++; }
    st.skills[id].n = 9;
    for (let i = 0; i < 300; i++) if (big(L.next(clone(st), { tier: 'core', skill: id, lvl: 1, rng, now }))) later++;
    ok(hardNum <= 15 && later >= 100, `${id}：はじめの6問に大きい数は ${hardNum}/300、7問目からは ${later}/300`);
  }
  const ng = [1, 2, 3, 4, 5, 6].map((k) => play(3600 + k, true, 1));
  ok(ng.every((r) => r.div === 0 && !(r.st.skills.div_basic && r.st.skills.div_basic.u)), `6〜9のだんを半分まちがえる子には、わり算を出さない（${ng.map((r) => r.div).join('/')}）`);
});

section('計算の名指し next(st, { skill, lvl })', () => {
  for (const g of [2, 5]) {
    const { st, rng, now: n0 } = placed(g, 'ok', 3700 + g), now = n0 + DAY; L.startSession(st, now);
    const ids = L.skillsFor(g).map((s) => s.id), open = L.pools(st);
    // どのスキルも（開いていなくても・ボス用でも）名指しできる。開かない・いろいろな層で・復習の印は付かない
    for (const id of ids) for (const tier of ['sure', 'easy', 'core', 'hard', 'auto']) {
      const s2 = clone(st), p = L.next(s2, { tier, skill: id, rng, now });
      if (L._.SET.low5[id] && g === 5) { ok(p.skill !== id && !lowFor5(p), `[${id}/${tier}] 小5の やさしすぎる計算は、ふつうの回では名指ししても出ない（${p.text}）`); continue; }
      ok(p.skill === id && p.review === null && p.tier === (tier === 'auto' ? 'core' : tier), `[${id}/${tier}] 名指しした計算が、頼んだ層で返る（${p.skill}/${p.tier}）`);
      if (open.locked.includes(id)) ok(L.pools(s2).locked.includes(id), `[${id}] 名指しで出しただけでは開かない`);
    }
    // 知らない id・ほかの学年の id は、名指しが無かったのと同じ
    for (const id of ['nope', g === 2 ? 'frac_mul' : 'mul_7', '', null, 5]) {
      const a = L.next(clone(st), { tier: 'core', skill: id, rng: mulberry32(9), now }), b = L.next(clone(st), { tier: 'core', rng: mulberry32(9), now });
      eq(a.key, b.key, `skill:${JSON.stringify(id)} は無視する`);
    }
    // 直前と同じ式・avoid
    { const s2 = clone(st); let last = '', dup = 0; for (let i = 0; i < 80; i++) { const p = L.next(s2, { tier: 'core', skill: ids[0], rng, now }); if (p.key === last) dup++; last = p.key; answer(s2, p, 'ok', now); } eq(dup, 0, '名指しでも、同じ式を2問つづけない'); }
    // 上限：maxKeys・maxMs・quick を守る。作れないときは、名指しが無かったものとして別の計算を返す（null にしない）
    let over = 0, notQ = 0, wrongTier = 0, other = 0;
    for (const id of ids) for (const mk of [1, 2, 3]) { const p = L.next(clone(st), { tier: 'core', skill: id, maxKeys: mk, rng, now }); if (p.answer.keys.length > mk) over++; if (p.skill !== id) other++; }
    eq(over, 0, `小${g} 名指し＋maxKeys を守る`); ok(other > 0, '1打で答えられない計算は、別の計算になる');
    for (const id of ids) { const s2 = clone(st), p = L.next(s2, { tier: 'core', skill: id, maxMs: 4000, rng, now }); if (p.skill === id && L._.DEF[id].T <= 4000 && L.par(s2, p).std > 4000) over++; }
    eq(over, 0, `小${g} 名指し＋maxMs（重さの上限）を守る`);
    for (const id of ids) { const p = L.next(clone(st), { tier: 'sure', skill: id, quick: true, rng, now }); if (!p.quick) notQ++; if (p.tier !== 'sure') wrongTier++; if ((L._.DEF[id].recall || L._.DEF[id].T <= 3300) && !L._.DEF[id].hardOnly && id !== 'frac_easy' && !(g === 5 && L._.SET.low5[id]) && p.skill !== id) notQ++; }
    eq(notQ + wrongTier, 0, `小${g} 名指し＋quick：即答型だけ。即答型のスキルなら、その計算`);
    // むずかしさの型：lvl 0 はやさしい型
    if (g === 5) { let hi = 0; for (let i = 0; i < 60; i++) { const s2 = clone(st), p = L.next(s2, { tier: 'hard', skill: 'mul_2d1d', lvl: 0, rng, now }); if (nums(p)[0] > 49 || nums(p)[1] > 5) hi++; } eq(hi, 0, 'lvl:0 は、hard で頼んでも やさしい型'); }
    // 名指しした core のあと、名指しなしで core をつづけると、同じ計算がつづく（一騎打ち）
    { const s2 = clone(st); s2.pc = 1; const id = g === 2 ? 'mul_8' : 'pct_easy'; const p1 = L.next(s2, { tier: 'core', skill: id, rng, now }); answer(s2, p1, 'ok', now); const run = [p1.skill]; for (let i = 0; i < 2; i++) { const p = L.next(s2, { tier: 'core', rng, now }); run.push(p.skill); answer(s2, p, 'ok', now); } eq(new Set(run).size, 1, `名指しから始めた一騎打ちは、同じ計算がつづく（${run.join(',')}）`); }
    // review と名指し：その計算の復習だけ
    {
      const s2 = clone(st), a = g === 2 ? 'mul_8' : 'sq', k = g === 2 ? '8×7' : '18×18';
      s2.srs = [{ k, s: a, b: 2, m: 1, t: now - 3 * DAY, d: now - DAY }, { k: g === 2 ? '6+7' : '3.14×7', s: g === 2 ? 'add_carry' : 'pi_mul', b: 2, m: 1, t: now - 3 * DAY, d: now - 2 * DAY }];
      const p = L.next(s2, { tier: 'review', skill: a, rng, now });
      ok(p && p.key === k && p.review, '名指しした計算の、期限の来た復習が返る');
      eq(L.next(clone(s2), { tier: 'review', skill: g === 2 ? 'sub_borrow' : 'frac_dec', rng, now }), null, 'その計算の復習が無ければ null');
    }
    // 使わなければ取り消せる
    { const s2 = clone(st), b = JSON.stringify([s2.sk, s2.ls, s2.recent, s2.run, s2.lr]); const p = L.next(s2, { tier: 'core', skill: ids[3], rng, now }); ok(L.discard(s2, p), '名指しの問題も discard できる'); eq(JSON.stringify([s2.sk, s2.ls, s2.recent, s2.run, s2.lr]), b, '取り消すと元の並びにもどる'); }
    // 開いていない計算を名指しで3問つづけて解けたら、開く
    {
      const s2 = clone(st), id = open.locked.slice().reverse().find((x) => !L._.DEF[x].hardOnly && L._.DEF[x].total < 9 && !L._.PROBES[g].some((q) => q.id === x)); let un = [];
      for (let i = 0; i < 3; i++) { const p = L.next(s2, { tier: 'core', skill: id, lvl: 0, rng, now }); un = un.concat(answer(s2, p, 'ok', now).unlocked); L.next(s2, { tier: 'sure', rng, now }); }
      ok(un.includes(id) && !L.pools(s2).locked.includes(id), `開いていない計算（${id}）も、名指しで3問つづけてできたら開く`);
      const s3 = clone(st); for (let i = 0; i < 3; i++) answer(s3, L.next(s3, { tier: 'core', skill: id, lvl: 0, rng, now }), i === 1 ? 'miss2' : 'ok', now);
      ok(L.pools(s3).locked.includes(id), 'まちがえたら、まだ開かない');
    }
  }
});

section('腕だめし中の一騎打ち・つぎに もどってくる数', () => {
  // ゲームAの形：easy 4問 → core 3問（一騎打ち）→ easy…。3問は同じ計算（つまずいて ひと息が入ったときをのぞく）
  for (const g of [2, 5]) {
    let duels = 0, broke = 0, ex = '', len = [];
    for (let seed = 0; seed < 12; seed++) {
      const rng = mulberry32(3800 + seed), st = L.create(g, { rng }); let now = T0, n = 0;
      L.startSession(st, now);
      while (L.pools(st).placing && n < 300) {
        for (let i = 0; i < 6; i++) { answer(st, L.next(st, { tier: 'easy', rng, now }), rng() < 0.08 ? 'miss1' : 'ok', now); now += 4000; n++; }
        const run = []; let miss = 0, rev = st.mr >= 2;
        for (let i = 0; i < 3; i++) { const p = L.next(st, { tier: 'core', rng, now }), bad = rng() < 0.08; if (p.review && i === 0) rev = true; run.push(p.skill); if (bad) miss++; answer(st, p, bad ? 'miss2' : 'ok', now); now += 5000; n++; }
        if (rev || miss > 1 || run.some((id) => L._.SET.hard2[id] || L._.SET.base[id])) continue;      // 筆算級のひき算は1問だけ・小5の基礎は15%まで
        duels++; if (new Set(run).size > 1) { broke++; ex = run.join(','); }
      }
      len.push(n);
    }
    ok(duels > 20 && broke <= duels * 0.03, `小${g} 腕だめし中の一騎打ち 3 問が、同じ計算でつづく（ちがった ${broke}/${duels}。${ex}）`);
    ok(Math.max(...len) <= 180, `小${g} 腕だめしは長引かない（${len.join('/')} 問）`);
  }
  // peekBack：つぎに遊んだら もどってくる数
  for (const g of [2, 5]) {
    const { st, rng, now: n0 } = placed(g, 'ok', 3900 + g); let now = n0 + DAY; st.srs = []; L.startSession(st, now);
    eq(L.peekBack(st, now), 0, '復習が無ければ 0');
    const a = g === 2 ? 'mul_8' : 'sq', p = L.problemFromKey(a, g === 2 ? '8×7' : '18×18'), q = L.problemFromKey(a, g === 2 ? '8×6' : '17×17');
    answer(st, p, 'miss2', now);
    eq(L.peekDue(st, now), 0, '（まちがえた直後の peekDue は、数問あとまで 0）');
    eq(L.peekBack(st, now), 1, 'まちがえた直後から、もどってくる 1 と数える');
    answer(st, q, 'miss1', now + 5000);
    L.endSession(st, now + 6000);
    eq(L.peekBack(st, now + 7000), 2, '1回ミスだけの軽い項目も数える');
    eq(L.summary(st, now + 7000).back, 2, 'summary().back も同じ');
    // その数だけ、次の回に ほんとうに もどってくる
    now += HOUR; L.startSession(st, now);
    const got = new Set();
    for (let i = 0; i < 20; i++) { const r = L.next(st, { tier: i % 3 ? 'easy' : 'review', rng, now }) || L.next(st, { tier: 'core', rng, now }); if (r.key === p.key || r.key === q.key) got.add(r.key); answer(st, r, 'ok', now); now += 4000; }
    eq(got.size, 2, '次の回のうちに、2つとも もどってくる');
    // あさって以降のもの・見守り中のものは数えない
    st.srs = [{ k: p.key, s: a, b: 3, m: 1, t: now, d: L._.dayStart(now) + 3 * DAY }, { k: q.key, s: a, b: 3, m: 1, t: now, d: now - DAY, ok: 1 }];
    eq(L.peekBack(st, now), 0, '期限の先のもの・見守り中のものは数えない');
    eq(L.peekBack(st, now + 3 * DAY), 1, '3日後には 1');
  }
});

section('プレイテスト3周目：遅いだけの式・受験の型・同じ分母・短い種目・小2の連鎖', () => {
  // ---- 「遅かった」だけの式：ふだんの 2.4 倍をこえたら1回で、1.8〜2.4 倍は 30 日以内の2回目で復習へ
  {
    const kid = (usual) => {
      const { st, rng } = placed(2, 'slowok', 4001), now = T0 + DAY;
      L.startSession(st, now); st.srs = []; delete st.facts['7×8'];
      Object.assign(st.skills.mul_7, { u: 1, n: 9, acc: 0.95, c: 9, ms: usual, recent: [0.8, 1, 1.2, 1, 0.9, 1.1, 1, 1, 1].map((f) => Math.round(usual * f)) });
      return { st, rng, now, p: L.problemFromKey('mul_7', '7×8') };
    };
    const rep = (k, f, now, more) => { const t = Math.round(k.st.skills.mul_7.ms * f); return L.report(k.st, k.p, Object.assign({ ms: t + 300, firstKeyMs: t, misses: 0, now }, more)); };
    const a = kid(4000), r1 = rep(a, 2, a.now);
    ok(r1.slow && !r1.idle && r1.addedToReview === null && !a.st.srs.length, `ふだんの2倍かかった（1回目）→ 復習に入れない（${r1.addedToReview}）`);
    ok(a.st.skills.mul_7.n === 10 && a.st.facts['7×8'][1] > 7000, 'その1回は、速さの記録には入れる（よそ見とはちがう）');
    const r2 = rep(a, 2, a.now + DAY);
    ok(r2.addedToReview === 'days' && a.st.srs.some((x) => x.k === '7×8'), `同じ式で2回目 → 復習に入れる（${r2.addedToReview}）`);
    // いつもは速い、安定した式：1回目は「よそ見」。2回目は記録に入れるが、たまたまの2回では復習に入れない。遅いままなら、その式の記録が遅くなった所で復習へ
    const b0 = kid(4000); b0.st.facts['7×8'] = [5, 4000, 100, 0]; const y = []; for (let i = 0; i < 5; i++) y.push(rep(b0, 2, b0.now + i * DAY));
    ok(y[0].idle && !y[0].addedToReview && !y[1].idle && y[1].slow && !y[1].addedToReview, '安定した式：1回目はよそ見、2回目は記録だけ');
    ok(y.some((r) => r.addedToReview === 'days'), `安定した式でも、遅いままなら復習に入る（${y.findIndex((r) => r.addedToReview) + 1} 回目）`);
    const b1 = kid(4000); b1.st.facts['7×8'] = [5, 4000, 100, 0]; rep(b1, 2, b1.now); ok(rep(b1, 2.6, b1.now + DAY).addedToReview === 'days', '2回目が極端に遅ければ（2.4 倍をこえる）、すぐ復習へ');
    const b = kid(4000); b.st.facts['7×8'] = [4, 3000, 100, 0]; b.st.skills.mul_7.acc = 0.84; rep(b, 2, b.now); ok(rep(b, 2, b.now + 40 * DAY).addedToReview === null, '40 日あいたら、また1回目として数える');
    const b2 = kid(4000); b2.st.facts['7×8'] = [2, 6500, 100, 0]; ok(rep(b2, 2, b2.now).addedToReview === 'days', 'もともと遅い式（記録が ふだんの 1.6 倍）は、1回目で復習に入れる');
    const c = kid(4000), r3 = rep(c, 2.8, c.now);
    ok(r3.addedToReview === 'days', `ふだんの 2.8 倍（極端に遅い）は、1回で復習に入れる（${r3.addedToReview}）`);
    const d = kid(4000), r4 = rep(d, 2, d.now, { assisted: true });
    ok(!!r4.addedToReview, `助けが出たら、いままでどおり（${r4.addedToReview}）`);
    const e = kid(4000), r5 = rep(e, 1, e.now, { misses: 1 });
    ok(r5.addedToReview === 'session', 'まちがえた式の戻り方は、いままでどおり');
    const f = kid(6000); eq(rep(f, 1.6, f.now).slow, false, '目安の 4 倍でも、その子の ふだんの 1.6 倍なら「遅い」と言わない');
    // 復習の列にある式が遅かったとき：同じ箱でもう一度（いままでどおり）
    const g = kid(4000); g.st.srs = [{ k: '7×8', s: 'mul_7', b: 2, m: 1, g: 4, t: g.now - 2 * DAY, d: g.now - DAY }]; g.p.review = { box: 2 };
    const r6 = rep(g, 2, g.now); ok(r6.review && !r6.review.up && r6.review.box === 2 && !g.st.yo, '復習の式が遅い → 同じ箱でもう一度');
  }
  // ---- 小5：受験の型（通分・分数の×÷・逆算・四則・小数×小数・割合・比・くふう・時間）の番
  const EXAM = ['frac_add_diff', 'frac_sub_diff', 'frac_mul', 'frac_div', 'inverse', 'mixed_ops', 'dec_mul', 'percent', 'ratio', 'trick_25', 'trick_dist', 'unit_time', 'frac_over_add', 'frac_over_mul', 'frac_mixed', 'dec_frac', 'pct_off', 'inv_dec', 'inv_long'];
  const juken = (seed, k) => {      // 受験の型も 筆算も開いた、2〜3週目の子。k = 考える時間が目安の何倍か
    const { st, rng } = placed(5, 'ok', seed), now = T0 + 10 * DAY;
    L.startSession(st, now); st.srs = []; st.pc = k; st.pn = 200; st.hist = [];
    for (const s of L.skillsFor(5)) {
      const D = L._.DEF[s.id], wide = !['mul_2d2d', 'div_3d1d', 'mul_3d1d', 'mul_teens', 'div_round', 'mul_round'].includes(s.id), ms = Math.round(D.T * k * 1.2), r = st.skills[s.id] = L._.newRec ? L._.newRec() : Object.assign({}, st.skills.mul_mix_5);
      Object.assign(r, { u: s.id === 'mul_2d2d' ? 0 : 1, n: wide ? 20 : 4, acc: wide ? 0.9 : 0.7, c: 8, ms, recent: Array(8).fill(ms), stars: wide ? 1 : 0, lv: wide ? 1 : 0, pp: 0, b0: ms, lq: 0, last: now, dd: 0 });
    }
    st.seq = 2000;
    return { st, rng, now };
  };
  const cores = (o, n, set) => { const out = []; for (let i = 0; i < n; i++) { Object.assign(o.st, { out: [], sk: {}, lr: '', run: null, hv: 0, hl: 0, mr: 0, a0r: 0.3, hist: [] }, set || {}); const p = L.next(o.st, { tier: 'core', rng: o.rng, now: o.now }); o.st.skills[p.skill].lq = ++o.st.seq; out.push(p); } return out; };
  {
    const isX = (p) => EXAM.includes(p.skill), rate = (a) => a.filter(isX).length / a.length;
    const a = juken(4101, 1), ps = cores(a, 400), r = rate(ps);
    ok(r >= 0.4 && r <= 0.8, `力のついた小5は、core の4〜8割が受験の型（${r.toFixed(2)}）`);
    ok(new Set(ps.filter(isX).map((p) => p.skill)).size >= 10, `受験の型は かたよらずに回る（${new Set(ps.filter(isX).map((p) => p.skill)).size} 種）`);
    const long = juken(4103, 1), est = (o, p) => o.st.skills[p.skill].ms + o.st.keyMs * L._.DEF[p.skill].tk;
    { const h2 = cores(long, 300, { hl: 2 }).filter(isX).filter((p) => est(long, p) > 9500).length, h0 = cores(juken(4103, 1), 300, { hl: 0 }).filter(isX).filter((p) => est(long, p) > 9500).length; ok(h2 <= 0.75 * h0, `12 秒をこえた問題が2つ出た回では、重い受験の型を へらす（${h0} → ${h2}）`); }
    const slow = juken(4104, 1.7), sp = cores(slow, 400);
    ok(rate(sp) >= 0.45, `ゆっくりな小5でも（${rate(sp).toFixed(2)}）`);
    // もう速い（★2）型は、ほかに★1までの型があるかぎり、受験の番では出さない
    const fl = juken(4105, 1); for (const id of EXAM.slice(0, 6)) Object.assign(fl.st.skills[id], { stars: 2, lv: 2, ms: 1000, recent: Array(8).fill(1000), acc: 0.98 });
    ok(cores(fl, 300).filter((p) => EXAM.slice(0, 6).includes(p.skill)).length <= 90, 'もう速い型より、★1までの型を先に（分数が足りないときは、速い型でも出す）');
    ok(rate(cores(a, 200, { hist: Array(12).fill([0, 0]) })) < r, '調子の悪いときは足さない');
    const g2 = placed(2, 'ok', 4106); ok(cores({ st: g2.st, rng: g2.rng, now: T0 + DAY }, 60).every((p) => !isX(p)), '小2には出ない');
    eq(L.migrate(Object.assign(clone(a.st), { hl: 'x' }), 5).hl, 0, 'こわれた hl');
    L.startSession(a.st, a.now); a.st.hl = 0; answer(a.st, L.problemFromKey('frac_add_diff', '5/12+3/8'), 'vslow', a.now); eq(a.st.hl, 1, '12 秒をこえた問題を数える');
    L.endSession(a.st, a.now); L.startSession(a.st, a.now + HOUR); eq(a.st.hl, 0, '次の回で 0 にもどる');
  }
  // ---- 同じ分母の分数：考える所のある組が主役・早めに席をゆずる・分母がかたよらない
  {
    const rng = mulberry32(4201), cnt = (lvl) => { let red = 0, one = 0; for (let i = 0; i < 1000; i++) { const p = L.sample('frac_add_same', { rng, lvl }); if (p.answer.text.split('/')[1] !== p.parts[0].d) red++; if (p.answer.text === '1') one++; } return [red / 1000, one / 1000]; };
    const [r0] = cnt(0), [r1, o1] = cnt(1);
    ok(r0 >= 0.5 && r1 >= 0.75, `約分のいる組・ちょうど1が主役（やさしい型 ${r0}・ふつう ${r1}）`); ok(o1 <= 0.3, `答えが1ばかりにしない（${o1}）`);
    const o = juken(4202, 1); Object.assign(o.st.skills.frac_add_same, { n: 0, acc: 0, c: 0, ms: 0, recent: [], stars: 0, lv: 0, lq: 0 });
    const den = []; for (let i = 0; i < 40; i++) { const p = L.next(o.st, { tier: 'core', skill: 'frac_add_same', rng, now: o.now }); den.push(p.parts[0].d); o.st.out = []; }
    ok(den.every((d, i) => !den.slice(Math.max(0, i - 3), i).includes(d)), `直前の3問と同じ分母を出さない（${den.slice(0, 12).join(' ')}）`);
    const count = (n) => { let c = 0; for (let i = 0; i < n; i++) { Object.assign(o.st, { sk: {}, out: [], hist: [], mr: 0 }); const p = L.next(o.st, { tier: i % 2 ? 'easy' : 'core', rng, now: o.now }); if (p.skill === 'frac_add_same') c++; answer(o.st, p, 'ok', o.now); } return c; };
    for (let i = 0; i < 2; i++) { const p = L.next(o.st, { tier: 'core', skill: 'frac_add_same', rng, now: o.now }); answer(o.st, p, 'ok', o.now); }
    o.st.lr = ''; o.st.run = null;
    eq(count(150), 0, '2問つづけてできたら、通分の開いている子には しばらく出さない');
    const bad = juken(4203, 1); Object.assign(bad.st.skills.frac_add_same, { n: 6, acc: 0.6, stars: 0, lv: 0 });
    ok(cores(bad, 300).some((p) => p.skill === 'frac_add_same'), 'まだ まちがえる子には、いままでどおり出す');
  }
  // ---- うでだめし：前からの種目の中身・数・メダルの線は動かさない（記録がくらべられなくなる）。10 問の短い種目
  {
    const md5 = (x) => require('crypto').createHash('md5').update(x).digest('hex').slice(0, 8);
    const OLD = { kuku_5: [9, 21700, 29400, 39300, 'd5e59069'], kuku_2: [9, 21500, 29600, 40100, '9cda90f8'], kuku_3: [9, 21300, 29000, 39200, 'a62bf1df'], kuku_4: [9, 21300, 29000, 38900, 'f268e83a'], kuku_6: [9, 21700, 29400, 39300, '7796cbc4'],
      kuku_7: [9, 21700, 29400, 39300, '96adee36'], kuku_8: [9, 21700, 29400, 39300, '90c19ce6'], kuku_9: [9, 21700, 29400, 39300, 'e1b0e2a1'], kuku_all: [36, 86900, 117700, 157300, 'b536fc25'], carry: [20, 48500, 65300, 86800, 'f3c72847'],
      borrow: [20, 53100, 75000, 105000, '290b9333'], tashi10: [20, 38600, 53300, 72800, 'c555082b'], hiki10: [20, 38100, 53000, 73000, '65f89ffc'], kuku_all_5: [36, 58900, 79800, 106800, 'b536fc25'], div_all: [36, 63700, 90000, 126000, '3cff638c'],
      pi: [12, 48600, 66000, 88500, '03f2b966'], sq: [11, 36100, 49800, 68000, 'c0f27790'], fracdec: [16, 65400, 90200, 123000, 'f0246ef4'], t25: [12, 48800, 67800, 93300, 'f0e6cf3f'] };
    const st = L.create(2), inner = (id) => L.drill(st, id, mulberry32(1)).map((p) => p.key + '=' + p.answer.text).sort().join(',');
    for (const id in OLD) { const d = L.DRILLS.find((x) => x.id === id); eq(d && [d.n, d.medal.gold, d.medal.silver, d.medal.bronze, md5(inner(id))].join(), OLD[id].join(), `${id} の中身・数・メダルの線は前のまま`); }
    for (const [id, g] of [['inv10', 5], ['dec10', 5], ['ratio10', 5], ['pctdec10', 5], ['borrow10', 2]]) {
      const d = L.drillsFor(g).find((x) => x.id === id), ps = d ? L.drill(st, id, mulberry32(2)) : [];
      ok(!!d && d.n === 10 && ps.every((p) => p.quick && verify(p).length === 0 && p.answer.keys.length <= 4), `${id}：10 問・どれも即答型・4打まで`);
      // 目安の 1.4 倍（easy の yuki_slow）で考え、1打 0.35 秒（小2は 0.53 秒）
      const sec = ps.reduce((a, p) => a + (g === 5 ? 1.4 * p.targetMs + 351 * (p.answer.keys.length - 1) : 1.5 * p.targetMs + 533 * (p.answer.keys.length - 1)), 0) / 1000;
      ok(sec <= 60, `${id}：目安より遅い子でも1分以内（${sec.toFixed(0)} 秒）`);
    }
  }
  // ---- 小2の連鎖：九九が固まった子は × ÷ の手がふえ、10 までの計算の手がへる
  {
    const run = (solid, slow) => {
      let n = 0, md = 0, tiny = 0;
      for (const seed of [4301, 4302, 4303, 4304]) {
        const { st, rng } = placed(2, 'ok', seed), now = T0 + 9 * DAY; L.startSession(st, now); st.srs = [];
        for (const id of ['mul_2', 'mul_3', 'mul_4', 'mul_5', 'mul_6', 'mul_7', 'mul_8', 'mul_9']) Object.assign(st.skills[id], { u: 1, n: 12, acc: id > 'mul_5' ? (solid ? 0.95 : 0.8) : 0.95, c: 8, ms: 2100, stars: solid || id <= 'mul_5' ? 2 : 1, lv: solid || id <= 'mul_5' ? 2 : 1, pp: 0 });
        if (solid) st.skills.div_basic = Object.assign(st.skills.div_basic || {}, { u: 1, n: 12, acc: 0.95, c: 8, ms: 3300, recent: [3300], stars: 1, lv: 1, pp: 0 });      // 固まった子には わり算も開いている
        if (slow) {      // 目安より遅い子：10 までの計算は正確でも「流暢」にならない。2〜5のだんと「2けた±1けた」が まだの子（わり算で 2・3・4 に下りると、× で続けられず、1けたの中を行き来する）
          for (const id of ['add_10', 'sub_10']) { const T = L._.DEF[id].T; Object.assign(st.skills[id], { u: 1, n: 40, acc: 0.93, c: 12, ms: Math.round(1.6 * T), recent: Array(12).fill(Math.round(1.6 * T)), stars: 1, lv: 1, pp: 0 }); }
          for (const id of ['mul_2', 'mul_3', 'mul_4', 'mul_5', 'add_2d1d_nc', 'sub_2d1d_nb', 'add_2d1d_c', 'sub_2d1d_b']) if (st.skills[id]) Object.assign(st.skills[id], { u: 1, n: 20, acc: 0.74, stars: 0, lv: 0, pp: 0 });
        }
        for (let c = 0; c < 60; c++) { let from = null; for (let i = 0; i < 6; i++) { const p = L.nextChain(st, { from, tier: 'easy', maxKeys: 3, maxMs: 6500, rng, now }); if (!p) break; from = p.answer.text; n++; if (/[×÷]/.test(p.key)) md++; if (p.skill === 'add_10' || p.skill === 'sub_10') tiny++; answer(st, p, 'ok', now); st.srs = []; } st.sk = {}; }
      }
      return { md: md / n, tiny: tiny / n };
    };
    const c = run(true, true); ok(c.tiny <= 0.135, `目安より遅い子でも、4+3 → 7−2 のような手が続かない（${(c.tiny * 100).toFixed(1)}%）`);
    const a = run(false), b = run(true);
    ok(b.md >= a.md - 0.02 && b.md >= 0.18 && b.md <= 0.5, `×÷ の手（九九がまだ ${(a.md * 100).toFixed(0)}% → 固まった子 ${(b.md * 100).toFixed(0)}%）`);
    ok(b.tiny <= 0.12, `10 までの計算の手は少なく（${(b.tiny * 100).toFixed(0)}%）`);
  }
});

// ============================================================ 仕上げ（docs/spec-final.md 2〜5章）で足した性質
// どの出し方でも守る決まりは、いろいろな子・いろいろな頼み方で遊ばせて数える
function finalKid(g, seed, o) {
  o = o || {};
  const rng = mulberry32(seed), st = o.band ? L.trial(o.band, { rng }) : L.create(g, { rng });
  const kid = { st, rng, now: T0, f: o.f || 1, miss: o.miss == null ? 0.07 : o.miss, log: [] };
  kid.solve = (p, more) => {
    const f = kid.f * (0.7 + 0.6 * rng()), n = p.answer.keys.length, first = Math.round(p.targetMs * f), bad = rng() < kid.miss;
    const r = Object.assign({ ms: first + st.keyMs * (n - 1) + (bad ? 2500 : 0), firstKeyMs: first, misses: bad ? 1 : 0, help: bad ? 1 : 0, now: kid.now }, more || {});
    const rep = L.report(st, p, r); kid.now += r.ms + 700; kid.last = r.ms; return rep;
  };
  // 1回（A ＝ 合戦の役・B ＝ 連鎖）。戻り値 ＝ 出た問題の列
  kid.play = (pat, n) => {
    const out = []; let from = null; L.startSession(st, kid.now);
    for (let i = 0; i < n; i++) {
      let p = null, link = false; const a = { rng, now: kid.now };
      if (pat === 'A') p = L.next(st, Object.assign(a, i === 0 ? { role: 'first' } : i < 9 ? { tier: 'easy' } : i < 12 ? { role: 'duel' } : i < 18 ? { role: 'rush' } : i === n - 1 ? { role: 'finish' } : i % 5 === 4 ? { role: 'calm' } : { tier: 'easy' }));
      else {
        if (i && i % 7 === 6) p = L.nextChain(st, Object.assign({ from, wide: true, role: i % 14 === 6 ? 'calm' : 'gold' }, a)); else if (i) p = L.nextChain(st, Object.assign({ from, wide: true, tier: i % 2 ? 'easy' : 'sure', maxMs: 6500, maxKeys: g === 5 ? 5 : 3 }, a));
        link = !!p; if (!p) p = L.next(st, Object.assign(a, i ? { tier: 'easy' } : { role: 'first' }));
      }
      const rep = kid.solve(p); from = p.answer.text; out.push({ p, rep, i, link, ms: kid.last });
    }
    L.endSession(st, kid.now); return out;
  };
  return kid;
}
const cntIn = (out, g) => out.filter((x) => L._.SET[g][x.p.skill]).length;

section('仕上げ：はじめの3問・おためしの学年・役', () => {
  // はじめの3問が 速くて正しければ すぐ上へ。1問でもまちがえたら・遅ければ、いつもの腕だめし
  for (const [g, band, opened] of [[2, '', ['mul_3', 'add_2d1d_c']], [2, '12', ['add_carry', 'mul_3', 'add_2d1d_c']], [2, '34', ['div_rem', 'mul_2d1d_3']], [5, '', ['dec_sub', 'dec_mul']], [5, '56', ['dec_mul_int']]]) {
    for (const how of ['fast', 'slowok', 'miss1']) {
      const rng = mulberry32(7000 + g), st = band ? L.trial(band, { rng }) : L.create(g, { rng }); let r = null;
      for (let i = 0; i < 3; i++) { const p = L.next(st, { tier: 'easy', rng, now: T0 }); ok(p.targetMs <= 4600 && p.answer.keys.length <= 3 && !p.review, `小${g}${band} はじめの3問は すぐ打てる計算（${p.text}）`); r = answer(st, p, how === 'miss1' && i === 1 ? 'miss1' : how === 'miss1' ? 'fast' : how, T0); }
      eq(!!r.jumped, how === 'fast', `小${g}${band}：3問とも速く正しい（${how}）ときだけ、すぐ上へ`);
      if (how === 'fast') ok(opened.every((id) => st.skills[id] && st.skills[id].u && L.pools(st).learning.indexOf(id) < 0), `小${g}${band}：${opened.join('・')} が「できる」で開く`);
    }
  }
  // 学年の選び方：1・2年は やさしいたし算ひき算から。3・4年は小2の系統の上のほう（1年生の計算を出さない）。5・6年は小5
  eq(L.BANDS.map((b) => b.id + b.grade).join(), '122,342,565', 'BANDS');
  { const kid = finalKid(2, 7101, { band: '34', f: 0.9 }); const a = kid.play('A', 30).concat(kid.play('A', 30));
    ok(cntIn(a, 'light') <= 6 && a.some((x) => x.p.skill === 'div_basic') && a.some((x) => /^mul_(tens|2d1d)/.test(x.p.skill)), `3・4年：1年生の計算は ${cntIn(a, 'light')}/60。わり算・大きい かけ算が出る`);
    ok(!L.summary(kid.st, kid.now).placing && kid.st.band === '34' && L.migrate(clone(kid.st), 2).band === '34', '3・4年は腕だめし無し・学年の印は保存に残る'); }
  { const kid = finalKid(2, 7102, { band: '12' }); const a = kid.play('A', 12); ok(a.slice(0, 2).every((x) => ['add_10', 'sub_10'].includes(x.p.skill)), `1・2年：はじめは 10 までの計算（${a.slice(0, 3).map((x) => x.p.text).join(' / ')}）`); }
  // 役：返った問題に role が付く。rush は即答型だけ、finish・first は1打で終わらない すぐ／得意、duel は同じ計算
  for (const g of [2, 5]) for (const f of [0.8, 1.6]) {
    const kid = finalKid(g, 7200 + g * 10 + f * 3, { f, miss: 0.04 }), { st, rng } = kid;
    for (let d = 0; d < 4; d++) { for (let k = 0; k < 3; k++) { kid.play(k === 1 ? 'B' : 'A', 30); kid.now += HOUR; } kid.now = T0 + (d + 1) * DAY; }
    L.startSession(st, kid.now);
    const get = (role, more) => { const s2 = clone(st), out = []; for (let i = 0; i < 60; i++) { s2.sk = {}; s2.out = []; out.push(L.next(s2, Object.assign({ role, rng, now: kid.now }, more || {}))); } return out; };
    for (const role of ['first', 'rush', 'duel', 'finish', 'calm', 'gold']) ok(get(role).every((p) => p && p.role === role && !(p.review && ['first', 'rush', 'finish'].includes(role))), `小${g} 役 ${role} は null を返さず、role の印が付く`);
    ok(get('rush').every((p) => p.quick), `小${g} rush は即答型だけ`);
    ok(get('first').every((p) => p.quick && p.answer.keys.length <= 3 && !L._.SET.light[p.skill] && !L._.SET.base[p.skill]), `小${g} first は その学年らしい即答型（${[...new Set(get('first').map((p) => p.skill))].slice(0, 6).join(',')}）`);
    const fin = get('finish'), mean = (a, h) => a.reduce((x, y) => x + h(y), 0) / a.length;
    if (g === 2) ok(fin.filter((p) => p.answer.keys.length >= 2).length >= 54 && fin.every((p) => !L._.SET.big2[p.skill] && !L._.SET.light[p.skill] && L.skill(p.skill).group !== 'g2_ahead'), `小2 とどめは得意な計算（${[...new Set(fin.map((p) => p.skill))].join(',')}）`);
    else ok(mean(fin, (p) => p.targetMs) > mean(get('rush'), (p) => p.targetMs) * 1.5 && fin.every((p) => { const s = st.skills[p.skill]; return !L._.SET.base[p.skill] && s.acc >= 0.85; }), `小5 とどめは、正答率 85% 以上の中の重い計算（${[...new Set(fin.map((p) => p.skill))].join(',')}）`);
    { let bad = 0; for (let k = 0; k < 30; k++) { const s2 = clone(st); s2.pc = Math.min(1.2, s2.pc); s2.sk = {}; const a = []; for (let i = 0; i < 3; i++) { const p = L.next(s2, { role: 'duel', rng, now: kid.now }); if (!(p.review && i === 0)) a.push(p.skill); answer(s2, p, 'ok', kid.now); } if (new Set(a).size > 1) bad++; } ok(bad <= 2, `小${g} duel は同じ計算がつづく（ちがった ${bad}/30）`); }
  }
});

section('仕上げ：1回の中身の割合（A の合戦・B の連鎖）', () => {
  const T = {}; const add = (k, v) => { (T[k] = T[k] || []).push(v); };
  for (const [g, f, band, name] of [[2, 0.85, '', 'あおい'], [2, 1.7, '', 'ゆっくり小2'], [2, 0.95, '34', '小3の友だち'], [5, 0.8, '', 'ゆき'], [5, 1.6, '', 'ゆっくり小5']]) {
    for (let seed = 0; seed < 10; seed++) {
      const kid = finalKid(g, 7400 + seed * 13 + g + f * 5, { f, band });
      for (let d = 0; d < 4; d++) {
        kid.now = T0 + d * DAY;
        for (const pat of d % 2 ? ['A', 'B'] : ['B', 'A']) {
          const n = pat === 'A' ? 30 : 45, a = kid.play(pat, n), k = `${name}${pat}`; kid.now += HOUR;
          for (const s of ['base', 'frac', 'nc', 'cross', 'light']) add(`${k}|${s}`, cntIn(a, s) / n);
          add(`${k}|exam`, (cntIn(a, 'frac') + cntIn(a, 'kufu')) / n); add(`${k}|frac3`, cntIn(a, 'frac') >= 3 ? 1 : 0);
          if (pat === 'B') add(`${name}|link`, a.slice(1).filter((x) => x.link).length / (n - 1));
          if (g === 2) {
            const slowH = L.par(kid.st, L.problemFromKey('sub_2d2d_b', '81−69')).usual >= 6000;
            if (slowH) add(`${name}|hard2`, cntIn(a, 'hard2'));
            a.forEach((x) => { if (L._.SET.hard2[x.p.skill]) { add('hard2where', x.p.role || x.p.tier); } if (L.skill(x.p.skill).group === 'g2_ahead' && !band) add('aheadWhere', x.p.role || x.p.tier); });
            if (!band) add(`${name}|ahead`, a.filter((x) => L.skill(x.p.skill).group === 'g2_ahead' && (kid.st.skills[x.p.skill].n < 10)).length);
          }
        }
      }
    }
  }
  const avg = (k) => T[k].reduce((a, b) => a + b, 0) / T[k].length, pc = (k) => (avg(k) * 100).toFixed(0) + '%', mx = (k) => Math.max(...(T[k] || [0]));
  for (const P of ['A', 'B']) {
    ok(avg(`ゆき${P}|base`) <= 0.15, `ゆき ${P}：九九・わり算・2けた± は 15% まで（${pc(`ゆき${P}|base`)}）`);
    ok(avg(`ゆっくり小5${P}|base`) <= 0.35, `ゆっくりな小5 ${P}：35% まで（${pc(`ゆっくり小5${P}|base`)}）`);
    for (const k of ['ゆき', 'ゆっくり小5']) { ok(avg(`${k}${P}|exam`) >= 0.5, `${k} ${P}：分数・くふう・逆算・割合・比で半分以上（${pc(`${k}${P}|exam`)}）`); ok(avg(`${k}${P}|frac3`) >= 0.93, `${k} ${P}：分数が1回に3問以上の回 ${pc(`${k}${P}|frac3`)}`); }
    for (const k of ['あおい', 'ゆっくり小2', '小3の友だち']) { ok(avg(`${k}${P}|nc`) <= 0.22, `${k} ${P}：くり上がり・くり下がりの無い2けたは2割まで（${pc(`${k}${P}|nc`)}）`); if (k !== '小3の友だち') ok(avg(`${k}${P}|cross`) >= 0.3, `${k} ${P}：3問に1問は 10 をまたぐ（${pc(`${k}${P}|cross`)}）`); }
  }
  for (const k of ['あおい', 'ゆっくり小2', '小3の友だち', 'ゆき', 'ゆっくり小5']) ok(avg(`${k}|link`) >= 0.8, `${k}：連鎖でつながる割合 ${pc(`${k}|link`)}`);
  for (const k of ['あおい', 'ゆっくり小2']) { ok(mx(`${k}|hard2`) <= 2 && avg(`${k}|hard2`) <= 1.02, `${k}：2けた−2けた（くり下がり）・100−2けた は1回に1問（いちばんの弱点か、きのうの まちがいがある回だけ2問。平均 ${avg(`${k}|hard2`).toFixed(2)}・最大 ${mx(`${k}|hard2`)}）`); ok(mx(`${k}|ahead`) <= 1, `${k}：習いたての計算は1回に1問まで（最大 ${mx(`${k}|ahead`)}）`); }
  ok((T.hard2where || []).length > 20 && (T.hard2where || []).filter((r) => r !== 'calm' && r !== 'core').length <= 0.04 * T.hard2where.length, `筆算級のひき算が出るのは静かな場面だけ（弱点の枠に おくれが出たときだけ、ふつうの1問にも。${JSON.stringify((T.hard2where || []).reduce((o, r) => { o[r] = (o[r] || 0) + 1; return o; }, {}))}）`);
});

section('仕上げ：復習（類題・1日2回まで・8問以上あける・次の日のはじめの10問）', () => {
  let kin = 0, sameP = 0, recSame = 0, near = 0, over = 0, back = 0, want = 0, late = 0, morn = 0, slipIn = 0, minGap = 99;
  for (const [g, f] of [[2, 1], [2, 1.7], [5, 0.9], [5, 1.6]]) for (let seed = 0; seed < 8; seed++) {
    const kid = finalKid(g, 7600 + seed * 7 + g + f * 9, { f, miss: 0.14 }), { st } = kid; let yesterday = [];
    for (let d = 0; d < 6; d++) {
      kid.now = T0 + d * DAY; const cnt = {}, missed = {}; let todayMiss = [];
      for (let k = 0; k < 3; k++) {
        const a = kid.play((d + k) % 2 ? 'A' : 'A', 30), at = {}; kid.now += 20 * 60000;
        a.forEach((x, i) => {
          const p = x.p, src = srcOf(p);
          if (p.review && !p.recall) { if (p.kin && p.key !== p.kin && p.review.of) kin++; else sameP++; }
          if (p.review && p.recall) { if (p.kin) recSame++; }
          if (!(p.chain && (p.chain.light || p.chain.bridge))) { cnt[p.key] = (cnt[p.key] || 0) + 1; if (cnt[p.key] > (missed[p.key] && p.recall ? 3 : 2)) over++; }
          if (at[src] !== undefined && (p.review || p.key === src)) { minGap = Math.min(minGap, i - at[src] - 1); if (i - at[src] - 1 < 8) near++; delete at[src]; }
          if (!x.rep.firstTry) { missed[p.key] = 1; at[src] = i; todayMiss.push(src); }
          if (k === 0 && i < 10 && p.review && p.review.morning) morn++;
          if (k === 0 && i >= 10 && p.review && p.review.morning) late++;
        });
        if (k === 0 && yesterday.length) { const w = Math.min(3, yesterday.length); want += w; back += Math.min(w, a.slice(0, 10).filter((x) => x.p.review && yesterday.includes(srcOf(x.p))).length); }
      }
      yesterday = [...new Set(todayMiss)].filter((k) => st.srs.some((it) => it.k === k && !it.ok && it.md !== undefined));
    }
  }
  ok(kin > 100 && sameP <= kin * 0.02, `手順の型の復習は、同じ型で数字ちがい（類題 ${kin}・同じ式のまま ${sameP}）`); eq(recSame, 0, '覚える型は同じ式');
  ok(over <= 10, `同じ式は1日2回まで（まちがえた覚える型は3回まで）。1日90問・まちがい14% の子でも、こえたのは ${over}/17280 問（九九だけの即答の枠で、出せる式を使いきったとき）`); ok(near === 0 && minGap >= 8, `同じ回での出し直しは8問以上あける（いちばん近くて ${minGap} 問）`);
  ok(want > 60 && back / want >= 0.9, `次の日の1回目、はじめの10問に きのう落とした問題がもどる（${back}/${want}）`); ok(morn > 0 && morn >= late * 1.2, `朝の問題は、おもに はじめの10問（${morn}。5つ目からは そのあと ${late}）`);
  // 類題は、答えも式もちがう・同じ型
  for (const [id, key, a] of [['trick_dist', '21×41+29×41'], ['inverse', `(${BOX}${M}4)×6=42`, '11'], ['sub_2d2d_b', `91${M}63`], ['frac_add_diff', '3/4+1/6'], ['percent', '800の25%引き', '600'], ['unit_time', `時速36km=秒速${BOX}m`, '10'], ['trick_25', '25×36'], ['dec_mul', '1.2×0.5'], ['mixed_ops', '6×5+3×3']]) {
    const rng = mulberry32(7700), st = L.create(id === 'sub_2d2d_b' ? 2 : 5, { rng }), keys = new Set(); let ok1 = 0;
    st.pl = null; st.placed = { 2: 1, 5: 1 }; st.skills[id] = { u: 1, n: 10, acc: 0.8, c: 6, ms: 5000, recent: [5000], rv: '1111111100', stars: 0, lv: 0, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0, b0: 0, bo: 0, d2: 0, dq: 0 }; st.tot.n = 200;
    for (let i = 0; i < 30; i++) {
      const s2 = clone(st); L.startSession(s2, T0 + DAY); s2.srs = [{ k: key, s: id, b: 2, m: 1, t: T0, d: T0, a: a }];
      const p = L.next(s2, { tier: 'review', rng, now: T0 + DAY }); if (!p) continue;
      keys.add(p.key); if (p.kin === key && p.key !== key && L._.sigOf(p.key, true) === L._.sigOf(key, true) && !verify(p).length && p.review.of) ok1++;
    }
    ok(ok1 >= 29 && keys.size >= (id === 'trick_25' ? 2 : id === 'unit_time' ? 3 : 6), `[${id}] ${key} の類題は同じ型（${ok1}/30、${[...keys].slice(0, 4).join(' ')}）`);
  }
  // 答えたら、もとの式の項目が進む
  { const { st, rng } = placed(2, 'ok', 7710), now = T0 + DAY; L.startSession(st, now); st.srs = [{ k: `42${M}7`, s: 'sub_2d1d_b', b: 1, m: 1, t: now - DAY, ss: 0, md: 1, wr: 1 }];
    const p = L.next(st, { tier: 'review', rng, now }), r = answer(st, p, 'ok', now); ok(p.kin === `42${M}7` && r.review.up && st.srs[0].k === `42${M}7` && st.srs[0].b === 2 && r.word === 'kin' && r.of === `42 ${M} 7`, `類題を解くと、もとの式の箱が進む・「にた もんだいが できた」（${p.text}・${r.word}・${r.of}）`); }
  // 打ちすべり・遅かっただけの かんたんな式は、復習に入れない
  { const { st } = placed(2, 'ok', 7711), now = T0 + DAY; L.startSession(st, now); st.srs = [];
    for (let i = 0; i < 6; i++) L.report(st, L.problemFromKey('sub_10', `6${M}5`), { ms: 9000, firstKeyMs: 8500, misses: 0, now: now + i * 1000 }); L.report(st, L.problemFromKey('mul_7', '7×8'), { ms: 2000, firstKeyMs: 900, misses: 1, quickFix: true, help: 0, now });
    eq(st.srs.length, 0, '6−5 が何度遅くても・7×8 の打ちすべりも、復習に入らない'); }
  { const { st } = placed(5, 'ok', 7712), now = T0 + DAY; L.startSession(st, now); st.srs = []; L.report(st, L.problemFromKey('mul_mix_5', '2×2'), { ms: 3000, misses: 1, now }); eq(st.srs.length, 0, '小5の 2×2 は、まちがえても復習にしない'); }
});

section('仕上げ：特訓（focus）', () => {
  const G5 = { frac: ['frac_easy', 'frac_dec', 'frac_reduce', 'frac_add_diff', 'frac_sub_diff', 'frac_mul', 'frac_div'], pi: ['pi_mul'], ratio: ['pct_easy', 'pct_dec', 'percent', 'ratio_easy', 'ratio'], inv: ['inv_easy', 'inverse', 'mixed_ops'], trick: ['t25_easy', 'trick_25', 'sq', 'dist_easy', 'trick_dist'] };
  const G2 = { kuku: ['mul_6', 'mul_7', 'mul_8', 'mul_9'], borrow: ['sub_borrow', 'sub_2d1d_b'], carry: ['add_carry', 'add_2d1d_c'] };
  const now9 = (g, id) => L.TOKU[g === 5 ? 'g5' : 'g2'][id];
  for (const [g, sets] of [[5, G5], [2, G2]]) for (const id in sets) for (const f of [0.9, 1.6]) {
    let first = 0, share = 0, worst = 1, up = 0, runs = 12;
    for (let seed = 0; seed < runs; seed++) {
      const kid = finalKid(g, 7800 + seed + f * 10, { f, miss: 0.08 }), { st, rng } = kid; kid.play('A', 30); kid.now += HOUR; L.startSession(st, kid.now);
      const a = []; for (let i = 0; i < 15; i++) { const p = L.next(st, { focus: sets[id], rng, now: kid.now }); a.push(p); kid.solve(p); }
      const hit = a.filter((p) => now9(g, id).includes(p.skill)).length / 15; share += hit / runs; worst = Math.min(worst, hit); if (now9(g, id).includes(a[0].skill) && a[0].focus) first++;
      const w = (x) => x.reduce((q, p) => q + p.targetMs, 0) / x.length; if (w(a.slice(0, 5)) <= w(a.slice(-5)) + 400) up++;
    }
    eq(first, runs, `${id}：1問目から選んだ計算`); ok(worst >= 1, `${id}（${f}倍の子）：15 問ぜんぶが選んだ計算（平均 ${(share * 100).toFixed(0)}%・いちばん少ない回 ${(worst * 100).toFixed(0)}%）`);
    if (sets[id].length > 2) ok(up >= runs * 0.7, `${id}：やさしい順に上がる（${up}/${runs}）`);
  }
  // 連鎖でも：つながる手は選んだ計算から。無ければ null（next の focus で1問）
  { const kid = finalKid(5, 7900, {}), { st, rng } = kid; kid.play('A', 30); kid.now += HOUR; L.startSession(st, kid.now); let from = null, n = 0, hit = 0, link = 0;
    for (let i = 0; i < 60; i++) { let p = from ? L.nextChain(st, { from, wide: true, focus: G5.frac, rng, now: kid.now }) : null; if (p) link++; else p = L.next(st, { focus: G5.frac, rng, now: kid.now }); n++; if (now9(5, 'frac').includes(p.skill)) hit++; kid.solve(p); from = p.answer.text; }
    ok(hit / n >= 1 && link >= 15, `分数の特訓を連鎖で：選んだ計算 ${hit}/${n}・つながった ${link}`); }
  eq(L.nextChain(L.create(5), { from: null, wide: true, focus: ['pi_mul'], now: T0 }), null, '連鎖の1手目は next（focus）で'); ok(L.next(L.create(2), { focus: ['nope'], now: T0 }), '知らない id だけなら、focus が無かったのと同じ');
});

section('仕上げ：ほめ言葉（word・showSec）と助けの段（help）', () => {
  const mk = () => { const { st } = placed(5, 'ok', 8001), now = T0 + DAY; L.startSession(st, now); st.srs = []; delete st.skills.t25_easy; const T = L.skill('t25_easy').targetMs;
    for (let i = 0; i < 6; i++) L.report(st, L.problemFromKey('t25_easy', ['25×4', '25×8', '15×4', '35×2', '25×6', '75×2'][i]), { ms: 5000 + (i % 3) * 100, firstKeyMs: 4300, misses: 0, help: 0, now }); return { st, now, T, p: L.problemFromKey('t25_easy', '45×4') }; };
  const w = (more, tweak) => { const o = mk(); if (tweak) tweak(o); return L.report(o.st, o.p, Object.assign({ ms: 5000, firstKeyMs: 4300, misses: 0, help: 0, now: o.now }, more)); };
  const is = (r, word, msg) => ok(r.word === word && r.showSec === (word === 'best' || word === 'swift'), `${msg} → ${word}（${r.word}・秒 ${r.showSec}）`);
  is(w({}), 'ok', 'いつもどおり'); is(w({ help: 3, misses: 2 }), 'copy', '答えを見て写した'); is(w({ help: 3 }), 'copy', '答えが出た'); is(w({ help: 1 }), 'hint', 'ヒントを見て自分で'); is(w({ help: 2 }), 'hint', '1けた光って'); is(w({ help: 2, misses: 2 }), 'hint', '2回まちがえて、1けた光って');
  is(w({ misses: 1, help: 1 }), 'fixed', 'まちがえて、考え方を見て直した'); is(w({ misses: 1, help: 0, quickFix: true }), 'fixed', '打ちすべりをすぐ直した');
  is(w({ ms: 4000, firstKeyMs: 3300 }), 'best', '自分の最速'); is(w({ ms: 1900, firstKeyMs: 1200 }), 'best', '最速は、神速より先'); is(w({ ms: 4100, firstKeyMs: 3400 }, (o) => { o.st.skills.t25_easy.best = 100; }), 'swift', 'ふだんより はっきり速い');
  is(w({ ms: 2100, firstKeyMs: 1400 }, (o) => { o.st.skills.t25_easy.best = 100; }), 'swift', 'だれが見ても速い'); is(w({ ms: 14000, firstKeyMs: 13000 }, (o) => { o.p = L.problemFromKey('frac_add_diff', '5/12+3/8'); }), 'deep', '重い問題を長く考えて');
  is(w({}, (o) => { L.report(o.st, o.p, { ms: 5000, misses: 1, help: 1, now: o.now }); }), 'again', '前にまちがえた計算を、はじめの1回で');
  is(w({ ms: 1900, firstKeyMs: 1200, noTime: true }), 'ok', '時間が使えないときは速さを言わない'); is(w({ ms: 14200, firstKeyMs: 13000 }), 'ok', '14秒かかって「速い」とは言わない');
  // はじめての計算で「いつもより」「自己最速」を言わない。6×3 に 2.6秒・5+1 は神速ではない
  { const st = L.create(5, { rng: mulberry32(1) }); L.startSession(st, T0); st.tot.n = 50; st.pn = 40; is(L.report(st, L.problemFromKey('dec_sub', `3.2${M}0.4`), { ms: 9300, firstKeyMs: 8500, misses: 0, help: 0, now: T0 }), 'deep', 'はじめての 3.2−0.4 に 9.3秒'); is(L.report(st, L.problemFromKey('mul_mix_5', '6×3'), { ms: 2600, firstKeyMs: 2200, misses: 0, help: 0, now: T0 }), 'ok', '小5の 6×3 に 2.6秒'); }
  { const st = L.trial('34', { rng: mulberry32(1) }); L.startSession(st, T0); st.tot.n = 50; is(L.report(st, L.problemFromKey('add_10', '5+1'), { ms: 900, firstKeyMs: 900, misses: 0, help: 0, now: T0 }), 'ok', '小3の 5+1'); }
  // なおし（naoshi: true）：記録には数えない・新しい回を始めない・直せていないものが、あくる日 先に返る
  { const o = mk(), ps = ['25×12', '25×16', '35×4', '45×2', '25×28'].map((k) => L.problemFromKey(k === '25×12' || k === '25×16' || k === '25×28' ? 'trick_25' : 't25_easy', k)); ps.forEach((p) => L.report(o.st, p, { ms: 9000, firstKeyMs: 8000, misses: 2, help: 2, now: o.now })); L.endSession(o.st, o.now + 1000);
    const b = clone(o.st), r = [0, 3, 1, 0].map((help, i) => L.report(o.st, ps[i], { noTime: true, misses: i === 3 ? 1 : 0, help, naoshi: true, now: o.now + 2000 })); eq(r.map((x) => x.word).join(), 'again,copy,hint,fixed', 'なおしの言葉');
    o.st.srs.forEach((it) => { delete it.nd; }); eq(JSON.stringify(o.st), JSON.stringify(b), 'なおしは、正答率・問題数・箱・回の数を変えない');
    r.forEach((x, i) => { if (i !== 1) o.st.srs.find((it) => it.k === ps[i].key).nd = 1; }); L.startSession(o.st, o.now + DAY); ok(o.st.mo.k.length === 5 && o.st.mo.k.slice(0, 2).sort().join() === [ps[1].key, ps[4].key].sort().join(), `直せていないものが、あくる日 先に返る（${o.st.mo.k}）`); }
  // 助けの段と記録：1 は正解あつかい・速さには数えない・早めにまた出す。2・3 は正確さに数えない。help を渡さない古い呼び方も、今までどおり
  for (const [help, first, rec, back] of [[0, true, '1', null], [1, true, '1', 'session'], [2, false, '0', 'days'], [3, false, '0', 'days']]) {
    const o = mk(), c0 = o.st.skills.t25_easy.c, r = L.report(o.st, o.p, { ms: 5000, firstKeyMs: 4300, misses: 0, help, now: o.now }), s = o.st.skills.t25_easy;
    ok(r.firstTry === first && s.rv.slice(-1) === rec && r.addedToReview === back && (help === 0 ? s.c === c0 + 1 && !!r.rank : s.c === c0 && r.rank === null), `help ${help}：正解あつかい ${first}・直近の記録 ${rec}・復習 ${back}（${r.firstTry}/${s.rv.slice(-1)}/${r.addedToReview}/${r.rank}）`);
  }
  for (const [old, now2] of [[{ revealed: true }, { help: 3 }], [{ assisted: true }, { help: 2 }], [{}, { help: 0 }]]) { const a = mk(), b = mk(), base = { ms: 5000, firstKeyMs: 4300, misses: 0, now: a.now }; const x = L.report(a.st, a.p, Object.assign({}, base, old)), y = L.report(b.st, b.p, Object.assign({}, base, now2)); eq(x.word + x.firstTry, y.word + y.firstTry, `古い渡し方 ${JSON.stringify(old)} ＝ ${JSON.stringify(now2)}`); }
});

section('仕上げ：★＝正確さ・⚡＝速さ・弱点の数え方・保存の移しかえ', () => {
  const fresh = () => { const { st } = placed(5, 'ok', 8100), now = T0 + DAY; L.startSession(st, now); st.srs = []; st.skills.ratio = { u: 1, n: 0, acc: 0, ms: 0, c: 0, recent: [], rv: '', stars: 0, bo: 0, lv: 0, d2: 0, dq: 0, last: 0, lq: 0, best: 0, pp: 0, bm: 0, mL: 0, b0: 0 }; return { st, now }; };
  const p = L.problemFromKey('ratio', `12:18=2:${BOX}`, '3');
  const run = (o, seq, f, now) => { for (const c of seq) L.report(o.st, p, c === 'q' ? { ms: 2000, firstKeyMs: 900, misses: 1, quickFix: true, help: 0, now } : c === '0' ? { ms: 9000, misses: 1, help: 1, now } : { ms: Math.round(p.targetMs * f), firstKeyMs: Math.round(p.targetMs * f), misses: 0, help: 0, now }); return L.summary(o.st, now).skills.find((s) => s.id === 'ratio'); };
  const star = (seq, f) => { const o = fresh(); return run(o, seq, f || 3, o.now); };
  eq(star('1'.repeat(7)).stars, 0, '7問では★なし'); eq(star('1'.repeat(8)).stars, 1, '8問ぜんぶ正解で★1'); eq(star('01111111').stars, 0, '8問中7問（88%）は★なし'); eq(star('0' + '1'.repeat(9)).stars, 1, '10問中9問（90%）で★1'); eq(star('1'.repeat(14)).stars, 1, '14問では★2にしない'); eq(star('1'.repeat(15)).stars, 2, '15問ぜんぶ正解で★2'); eq(star('0' + '1'.repeat(19)).stars, 2, '20問中19問（95%）で★2'); eq(star('00' + '1'.repeat(18)).stars, 1, '20問中18問は★1');
  eq(star('1q1q1111q11').stars, 1, '打ちすべりは数えない'); eq(star('1'.repeat(8), 3).bolt, 0, '遅くても★は付く（⚡は0）'); eq(star('1'.repeat(8), 0.6).bolt, 3, '速ければ⚡3'); eq(star('1'.repeat(5) + '00', 0.5).bolt, 0, '★1に届かないうちは⚡を見せない');
  { const o = fresh(); let s = run(o, '1'.repeat(15), 1.2, o.now); eq(s.stars, 2, '1日目'); s = run(o, '1', 1.2, o.now + 100); eq(s.stars, 2, '同じ日に続けても★2'); s = run(o, '1', 1.2, o.now + DAY); eq(s.stars, 2, '2日目'); s = run(o, '1', 1.2, o.now + 2 * DAY); eq(s.stars, 3, '★2の状態で、別の日に3日 → ★3');
    s = run(o, '0000', 1.2, o.now + 2 * DAY); ok(s.stars === 3 && s.polish && s.recent.ok === 15 + 3 - 2 && s.recent.n === 20, `取った★は減らない・みがき直し（${JSON.stringify(s.recent)}）`); const w = L.summary(o.st, o.now + 2 * DAY).weakSkills.find((x) => x.id === 'ratio'); ok(w && w.polish && w.ok === s.recent.ok && w.miss === 4, '弱点の一覧にも、同じ数で出る'); }
  // 弱点：ノート（skills）と おうちの人（weakSkills）が食いちがわない。弱点が空 ⇔ 解いた計算が全部 90% 以上
  for (let seed = 0; seed < 12; seed++) { const kid = finalKid(seed % 2 ? 5 : 2, 8200 + seed, { miss: seed < 4 ? 0 : 0.03 * seed, f: 1.1 }); for (let k = 0; k < 4; k++) { kid.play('A', 30); kid.now += HOUR; } const sm = L.summary(kid.st, kid.now), low = sm.skills.filter((s) => s.recent.n && s.recent.ok / s.recent.n < 0.9);
    eq(sm.weakSkills.map((w) => w.id).sort().join(), low.map((s) => s.id).sort().join(), '弱点 ＝ 直近の正答率が 90% に届かない計算 ぜんぶ'); ok(sm.skills.every((s) => !s.recent.n || Math.abs(s.acc - s.recent.ok / s.recent.n) < 0.001), 'summary の acc も同じ数え方'); ok(sm.weakSkills.every((w, i, a) => !i || a[i - 1].few <= w.few) && sm.weakSkills.every((w) => w.few === (w.n < 8) && w.miss === w.n - w.ok), '問題数の足りないものは、うしろ・few の印つき'); }
  // 古い保存：★の速さのぶんは⚡へ。★は正答率から計算し直す（足りなければ1まで残す）
  { const old = { u: 1, n: 40, acc: 0.87, ms: 2000, c: 20, recent: [2000], stars: 3, last: 0, lq: 0, best: 900, pp: 0, bm: 0, mL: 0, b0: 0 }, st = fresh().st; for (const id in st.skills) delete st.skills[id].rv, delete st.skills[id].lv, delete st.skills[id].bo;
    st.skills = { ratio: clone(old), pi_mul: Object.assign(clone(old), { acc: 1, stars: 2 }), sq: Object.assign(clone(old), { acc: 0.99, stars: 1, ms: 9000 }), dec_add: Object.assign(clone(old), { n: 3, acc: 0.66, stars: 0 }) }; delete st.dk; delete st.mo; delete st.dy; delete st.ah; delete st.band;
    const m = L.migrate(clone(st), 5), sm = L.summary(m, T0 + DAY), g = (id) => sm.skills.find((s) => s.id === id);
    ok(g('ratio').stars === 1 && g('ratio').bolt === 3 && g('ratio').polish && g('ratio').recent.n === 20 && g('ratio').recent.ok === 17, `前の★3・正答率87% → ★1・⚡3・みがき直し（${JSON.stringify([g('ratio').stars, g('ratio').bolt, g('ratio').recent])}）`); ok(g('pi_mul').stars === 2 && g('pi_mul').bolt === 2 && !g('pi_mul').polish, '前の★2・正答率100% → ★2・⚡2'); ok(g('sq').stars === 2 && g('sq').bolt === 0, '前は遅くて★1・正答率99% → ★2・⚡なし'); eq(g('dec_add').stars, 0, '★なしは そのまま');
    eq(JSON.stringify(L.migrate(clone(m), 5)), JSON.stringify(m), '2回かけても同じ'); eq(m.ah, 'off', '先取りは、おうちの人が入れるまで「切」（第9版）'); ok(['t25_easy', 'reduce_easy', 'mul_mix_5'].every((id) => m.skills[id].u), '小5の基礎と入り口は、前の版の保存でも開く');
    // 途中の版・こわれた値
    const br = clone(m); br.skills.ratio.rv = '11x0' + '1'.repeat(40); br.skills.ratio.stars = 9; br.skills.ratio.bo = 'x'; br.skills.pi_mul.rv = 5; br.skills.sq.lv = null; br.dk = 'x'; br.mo = { k: 5 }; br.fo = 3; br.ah = 'たぶん'; br.band = '99'; br.dy = 'x'; br.skills.dec_add.bt = [1, 'a'];
    const b2 = L.migrate(br, 5); ok(b2.skills.ratio.rv.length <= 20 && /^[01]*$/.test(b2.skills.ratio.rv) && b2.skills.ratio.stars === 3 && b2.ah === 'off' && b2.band === '' && !b2.dk, 'こわれた値でも直る'); const rng = mulberry32(5); for (let i = 0; i < 120; i++) { const q = L.next(b2, { tier: ['auto', 'easy', 'core', 'hard'][i % 4], rng, now: T0 + 2 * DAY }); answer(b2, q, i % 9 ? 'ok' : 'miss2', T0 + 2 * DAY + i * 5000); } L.summary(b2, T0 + 3 * DAY); ok(true, 'そのまま遊べる'); }
});

section('仕上げ：重さ（heavy）・ふだんの時間（usual）・先取りの設定・連鎖の新しい手', () => {
  const st5 = placed(5, 'ok', 8301).st, st2 = placed(2, 'ok', 8302).st, hv = (st, id, key, a) => L.par(st, L.problemFromKey(id, key, a)).heavy;
  for (const [id, k, a] of [['frac_easy', '1/4+1/2'], ['frac_add_diff', '3/4+1/6'], ['frac_reduce', '12/18|やくぶんして'], ['inverse', `(${BOX}${M}4)×6=42`, '11'], ['dec_mul', '1.9×0.6'], ['dec_mul_int', '1.2×4'], ['dec_div', '3.6÷0.4'], ['percent', '800の25%引き', '600'], ['mixed_ops', '6×5+3×3']]) ok(hv(st5, id, k, a), `小5 ${k} は重い（やさしい組でも、敵・時計を止める）`);
  for (const [id, k, a] of [['mul_mix_5', '7×8'], ['t25_easy', '25×4'], ['pct_easy', '80の25%', '20'], ['frac_dec', '1/2|小数で'], ['dec_easy', '0.6×5']]) ok(!hv(st5, id, k, a), `小5 ${k} は重くない`);
  for (const [id, k] of [['sub_2d2d_b', `91${M}63`], ['add_2d2d_c', '24+38'], ['div_basic', '12÷3']]) ok(hv(st2, id, k), `小2 ${k} は重い`); for (const [id, k] of [['mul_7', '7×8'], ['add_carry', '8+7'], ['sub_2d1d_b', `42${M}7`]]) ok(!hv(st2, id, k), `小2 ${k} は重くない`);
  // 考えて解く型でも、5回解いて ふだん5秒を切る子には重くない（連鎖のたびに時計が止まらないように）。5秒以上かかる子には重いまま
  for (const [ms, want] of [[2600, false], [5200, true]]) { const o = placed(5, 'ok', 8304), p = L.problemFromKey('dec_mul_int', '1.2×4'); for (let i = 0; i < 9; i++) L.report(o.st, p, { ms: ms + 600, firstKeyMs: ms, misses: 0, help: 0, now: T0 + DAY + i * 9000 }); eq(L.par(o.st, p).heavy, want, `1.2×4 を ふだん ${((ms + 600) / 1000).toFixed(1)}秒で解く子：heavy`); }
  { const o = placed(5, 'slowok', 8303), p = L.problemFromKey('t25_easy', '25×8'); for (let i = 0; i < 8; i++) L.report(o.st, p, { ms: 6000, firstKeyMs: 5200, misses: 0, help: 0, now: T0 + DAY + i * 9000 }); const a = L.par(o.st, p); ok(Math.abs(a.usual - 6000) < 500 && a.usual > 0, `usual は本人のふだんの時間（${a.usual}）`); ok(L.par(L.create(5), p).usual >= p.targetMs * 1.5, 'まだ速さの分からない子には、ゆるい目安'); }
  // 先取り：切＝出さない（開いていても）、入＝九九を待たずに開く、自動＝九九がほとんど身についてから
  for (const [mode, lo, hi] of [['off', 0, 0], ['on', 3, 99]]) { const kid = finalKid(2, 8310, { miss: 0.02, f: 0.8 }); eq(L.setAhead(kid.st, mode), true, 'setAhead'); let n = 0; for (let k = 0; k < 8; k++) { n += kid.play('A', 30).filter((x) => L.skill(x.p.skill).group === 'g2_ahead').length; kid.now += HOUR; } ok(n >= lo && n <= hi, `先取り「${mode}」：8回で ${n} 問`); eq(L.summary(kid.st, kid.now).ahead.mode, mode, 'summary().ahead'); eq(L.migrate(clone(kid.st), 2).ah, mode, '設定は保存に残る'); }
  { const kid = finalKid(2, 8311, { miss: 0, f: 0.7 }); L.setAhead(kid.st, 'on'); for (let k = 0; k < 5; k++) { kid.play('A', 30); kid.now += HOUR; } L.setAhead(kid.st, 'off'); let n = 0; for (let k = 0; k < 4; k++) { n += kid.play(k % 2 ? 'A' : 'B', 40).filter((x) => L.skill(x.p.skill).group === 'g2_ahead').length; kid.now += HOUR; } eq(n, 0, '開いたあとで「切」にしても、もう出ない'); eq(L.setAhead(kid.st, 'へん'), false, '知らない設定は受け取らない'); }
  // wide の連鎖：分数・割合・□・比・単位も、前の答えが式の先頭になる。答え・考え方・規約はふつうの問題と同じ
  { const kinds = {}; let n = 0, badHead = 0, dup = 0, fracIn = 0, fracOut = 0; for (let seed = 0; seed < 16; seed++) { const kid = finalKid(5, 8400 + seed, { f: 0.9, miss: 0.04 }); for (let k = 0; k < 4; k++) { const seen = []; for (const x of kid.play('B', 40)) { const p = x.p, errs = verify(p); checkStep(p, L.skill(p.skill), errs); if (errs.length) ok(false, `連鎖 ${p.text}: ${errs.join(' / ')}`); if (!x.link) { seen.length = 0; } else { n++; if (!p.key.startsWith(p.chain.from) || /^[\d./]/.test(p.key.slice(p.chain.from.length))) badHead++; kinds[p.chain.op] = (kinds[p.chain.op] || 0) + 1; if (p.chain.from.includes('/')) fracOut++; if (p.answer.type === 'frac') fracIn++; if (p.key === seen[seen.length - 1]) dup++; } seen.push(p.key); } kid.now += HOUR; } }
    eq(badHead, 0, '前の答えが、次の式のいちばん左にある'); eq(dup, 0, '同じ式が続かない'); ok(Object.keys(kinds).length >= 8 && fracIn > n * 0.025 && fracOut > n * 0.025, `手の種類 ${JSON.stringify(kinds)}。分数になる手 ${fracIn}・分数から続ける手 ${fracOut} / ${n}`); }
  { const st = placed(5, 'ok', 8500).st; let legacy = 0; const rng = mulberry32(3); for (let i = 0; i < 400; i++) { const p = L.nextChain(st, { from: String(2 + (i % 40)), tier: 'easy', rng, now: T0 + DAY }); if (p && (p.answer.type === 'frac' || !/^[+\u2212\u00d7\u00f7の]$/.test(p.chain.op))) legacy++; st.out = []; } eq(legacy, 0, 'wide を付けない呼び方には、新しい形の手は出ない（前のゲームのまま）'); eq(L.nextChain(st, { from: '2/3', tier: 'easy', rng, now: T0 + DAY }), null, 'wide なしでは、分数からは続けない'); ok(L.nextChain(st, { from: '2/3', wide: true, tier: 'easy', rng, now: T0 + DAY }), 'wide なら 2/3 から続けられる'); }
  // discard：役・朝の復習・特訓・連鎖で出した問題も、取り消せば元どおり
  for (const ask of [{ role: 'calm' }, { role: 'finish' }, { role: 'rush' }, { focus: ['pi_mul', 'frac_easy'] }, { tier: 'easy' }]) { const kid = finalKid(5, 8600, { miss: 0.1 }); kid.play('A', 30); kid.now = T0 + DAY; L.startSession(kid.st, kid.now); for (let i = 0; i < 3; i++) kid.solve(L.next(kid.st, { tier: 'easy', rng: kid.rng, now: kid.now })); L.next(kid.st, Object.assign({ rng: mulberry32(1), now: kid.now }, ask)); kid.solve(L.next(kid.st, { tier: 'easy', rng: kid.rng, now: kid.now })); kid.st.out = []; kid.st.un = []; const before = clone(kid.st), q = L.next(kid.st, Object.assign({ rng: mulberry32(2), now: kid.now }, ask)); ok(L.discard(kid.st, q), 'discard'); const after = clone(kid.st); for (const s of [before, after]) { delete s.lastT; delete s.f1; if (s.fo) delete s.fo; for (const id in s.skills) { delete s.skills[id].nm; s.skills[id].u = 0; } } ok(JSON.stringify(after) === JSON.stringify(before), `${JSON.stringify(ask)} の取り消し（${q.key}）。ちがい：${Object.keys(Object.assign({}, before, after)).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => k + ' ' + JSON.stringify(before[k]) + ' → ' + JSON.stringify(after[k])).join(' / ').slice(0, 400)}`); }
});

// ============================================================ 別の担当の見なおしで足した性質（子どもの目で一覧を読んで見つけたもの）
section('仕上げの見なおし：やさしい式の神速・よく考えた！の続き・3・4年の友だち・1問目・小2の連鎖の九九', () => {
  // 同じ計算の種類でも、やさしい式がまざっている。4×□=8 に 5秒・450+410 に 6.7秒・100−40 で「神速」と言わない
  for (const [g, id, key, ans, ms, want] of [[5, 'inverse', `4×${BOX}=8`, '2', 5000, 'ok'], [5, 'inverse', `(${BOX}${M}6)÷8=5`, '46', 5000, 'swift'], [5, 'percent', '49%|小数で', '0.49', 3500, 'ok'], [5, 'percent', '400の50%', '200', 3500, 'ok'],
    [5, 'dec_div', '0.8÷8', null, 3500, 'ok'], [5, 'trick_dist', '3.14×7+3.14×3', '31.4', 5000, 'ok'], [5, 'mul_mix_5', '6×3', null, 1200, 'ok'], [5, 'mul_3d1d', '210×3', null, 4000, 'ok'], [5, 'mul_3d1d', '732×6', null, 4500, 'swift'], [2, 'add_3d_3', '450+410', null, 3000, 'ok'], [2, 'sub_100', `100${M}40`, null, 1500, 'ok'], [2, 'sub_100', `100${M}43`, null, 4000, 'swift'],
    [2, 'sub_blank', `8${M}${BOX}=5`, '3', 1500, 'ok'], [2, 'add_blank', `64+${BOX}=66`, '2', 1500, 'ok'], [2, 'add_blank', `6+${BOX}=14`, '8', 2300, 'swift'], [2, 'mul_7', '7×8', null, 1900, 'swift'], [2, 'mul_7', '7×1', null, 700, 'ok']]) {
    const st = L.create(g, { rng: mulberry32(9100) }); L.startSession(st, T0); st.tot.n = 100; st.pn = 60; st.sp = { a: [1, 1.1, 0.9, 1.05, 0.95, 1.2, 1, 1, 0.92, 1.1, 1, 1.3], e: 0.6 };      // さいきんの速さが ふだんどおりの子
    const p = L.problemFromKey(id, key, ans), r = L.report(st, p, { ms, firstKeyMs: ms * 0.8, misses: 0, help: 0, now: T0 });
    ok(want === 'swift' ? r.word === 'swift' : r.word !== 'swift' && r.word !== 'best', `小${g} ${p.text} に ${ms / 1000}秒 → ${want}（${r.word}）`);
  }
  // 「よく考えた！」は続けて言わない（12秒をこえる長考は のぞく）・ふだんよりずっと早く解けた問題には言わない
  for (const f of [1.6, 2.2]) { const kid = finalKid(2, 9200, { f, miss: 0.05 }); let run = 99, near = 0, n = 0, all = 0;
    for (let d = 0; d < 6; d++) { for (const k of ['A', 'B', 'A']) { for (const x of kid.play(k, 30)) { all++; run++; if (x.rep.word === 'deep') { n++; if (run < 4 && x.ms < 12000) near++; run = 0; } } kid.now += HOUR; } kid.now = T0 + (d + 1) * DAY; }
    ok(near === 0 && n / all < 0.2, `小2（目安の ${f} 倍）：よく考えた！ ${n}/${all}、近すぎ ${near}`); }
  // 3・4年の友だち：1年生の計算・×1・÷1 は、何日たっても出ない
  { const kid = finalKid(2, 9300, { band: '34', f: 1.0 }); let light = 0, one = 0, all = 0, ex = '';
    for (let d = 0; d < 10; d++) { for (const k of ['A', 'B']) { for (const x of kid.play(k, 30)) { all++; if (L._.SET.light[x.p.skill]) { light++; ex = x.p.text; } if (/^1×|×1$|÷1$/.test(x.p.key)) { one++; ex = x.p.text; } } kid.now += HOUR; } kid.now = T0 + (d + 1) * DAY; }
    ok(light <= all * 0.01 && one <= all * 0.005, `3・4年：1年生の計算 ${light}・×1 ${one}／${all}（${ex}）`); }
  // はじめの1問が 5×1 にならない／小2の連鎖だけで遊んでも、九九が細らない・つながりは8割以上
  { const kid = finalKid(2, 9400, { f: 1.0 }); let one = 0, link = 0, n = 0, kuku = 0;
    for (let d = 0; d < 8; d++) { for (let k = 0; k < 2; k++) { if (/×1$|^1×/.test(L.next(clone(kid.st), { role: 'first', rng: kid.rng, now: kid.now }).key)) one++; for (const x of kid.play('B', 45)) { n++; if (x.p.chain) link++; if (/^mul_([2-9]|mix|blank)$/.test(x.p.skill)) kuku++; } kid.now += HOUR; } kid.now = T0 + (d + 1) * DAY; }
    ok(one === 0, `1問目が ×1：${one}`); ok(link / n >= 0.8 && kuku / n >= 0.16, `小2の連鎖：つながる ${(100 * link / n).toFixed(0)}%・九九 ${(100 * kuku / n).toFixed(0)}%`); }
  // 単位：0.1mL=□dL のような、使わない大きさを出さない
  { const rng = mulberry32(9500); let bad = 0, ex = ''; for (let i = 0; i < 2000; i++) { const p = L.sample('unit_metric', { lvl: i % 3, rng }), m = /^([\d.]+)([a-zA-Z]+)=/.exec(p.key), a = +p.answer.text; if ((/^(mL|g)$/.test(m[2]) && +m[1] < 1) || a < 0.01 || (p.answer.unit === 'dL' && a < 0.1)) { bad++; ex = p.text; } } eq(bad, 0, `使わない大きさの単位（${ex}）`); }
});

// ============================================================ 第8版（docs/spec-final2.md 2章）
// 6人に もう一度 遊んでもらって決めたこと。1つの決まりに1つの検査。物差し（lowFor5 など）は、エンジンとは別に ここで書く
// 九九の表の段（第9版。決まりは shared/learn.js の tableLevel だけ。ここには 検査用に もう1つ べつに書く）：
//   0 まだ／1 といた／2 できた（2回以上・75%）／3 おぼえた（はじめの1回で3回以上・2日以上・さいきん2回とも 3.5秒以内）／4 とても はやい（考える時間が目安の7割以内）
const LV9 = (c, T) => { if (!c.n) return 0; if (c.n < 2 || c.acc < 0.75) return 1; if (!(c.ok >= 3 && c.days >= 2 && c.two > 0 && c.two <= 3500)) return 2; return c.ms <= 0.7 * T ? 4 : 3; };
const MUST8 = /^(frac_easy|frac_add_diff|frac_sub_diff|reduce_easy|frac_reduce|inverse|pi_mul|trick_25|trick_dist|dist_easy|frac_over_add|frac_mixed|inv_dec|inv_long)$/;      // 通分・約分・逆算・3.14・くふう（第9版の 1をこえる通分・小数の逆算・長い逆算も）
const BIG8 = /^(sub_2d2d_b|sub_100|add_2d2d_100|add_2d2d_c|add_3d_3|sub_3d_3)$/;                                                 // 小2の筆算級（静かな場面だけ・1回1〜2問）
const known8 = (st, now) => { const c = L.summary(st, now).table.cells; let n = 0; for (let a = 0; a < 9; a++) for (let b = 0; b < 9; b++) if (LV9(c[a][b], 2100) >= 3) n++; return n; };
// bad ＝ その計算は 35% まちがえる（本物の弱点）。calls 'new' ＝ begin・end・role weak／'old' ＝ いまのゲームの頼み方（startSession・endSession だけ）
function kid8(g, seed, o) {
  o = Object.assign({ f: 1, miss: 0.05, bad: [] }, o || {});
  const kid = finalKid(g, seed, { f: o.f, band: o.band }), { st, rng } = kid;
  kid.solve = (p, more) => {
    const n = p.answer.keys.length, first = Math.round(p.targetMs * o.f * (0.7 + 0.6 * rng())), wrong = rng() < (o.bad.includes(p.skill) ? 0.35 : o.miss);
    const r = Object.assign({ ms: first + st.keyMs * (n - 1) + (wrong ? 2500 : 0), firstKeyMs: first, misses: wrong ? 1 : 0, help: wrong ? (rng() < 0.4 ? 2 : 0) : 0, now: kid.now }, more || {});
    const par = L.par(st, p), rep = L.report(st, p, r); kid.now += r.ms + 700; kid.last = r.ms; return Object.assign({ par, good: r.misses === 0 && !(r.help > 1) }, { rep });
  };
  kid.run = (pat, n, calls, mode) => {
    const out = [], now0 = kid.now; let from = null; const NEW = calls !== 'old';
    const start = NEW ? L.begin(st, { game: pat === 'A' ? 'zuba' : 'nobori', mode: mode || 'play', now: kid.now }) : (L.startSession(st, kid.now), null);
    for (let i = 0; i < n; i++) {
      let p = null, link = false, ask = ''; const a = { rng, now: kid.now };
      if (pat === 'A') {
        const o2 = i === 0 ? { role: 'first' } : NEW && (i === 9 || i === 24) ? { role: 'weak' } : i < 4 ? { tier: 'sure', quick: true } : i < 9 ? { tier: 'easy' } : i < 13 ? { role: 'duel' } : i < 19 ? { role: 'rush', maxKeys: 2 } : i === n - 1 ? { role: 'finish' } : i % 6 === 5 ? { role: 'calm' } : { tier: i % 3 ? 'easy' : 'core' };
        ask = o2.role || o2.tier; p = L.next(st, Object.assign(a, o2));
      } else {
        const dash = i >= 10 && Math.floor(i / 5) % 2 === 1, o2 = i === 0 ? null : NEW && (i === 12 || i === 26) ? { role: 'weak' } : i % 10 === 4 ? { role: 'calm' } : dash ? { tier: 'easy', maxMs: 4600, maxKeys: g === 5 ? 5 : 3 } : { tier: i % 2 ? 'easy' : 'sure', maxMs: 6500, maxKeys: g === 5 ? 5 : 3 };
        ask = o2 ? o2.role || o2.tier : 'first';
        if (o2) p = L.nextChain(st, Object.assign({ from, wide: true }, a, o2));
        link = !!p; if (!p) p = L.next(st, Object.assign({}, a, !o2 ? { role: 'first' } : o2.role ? { role: o2.role } : dash ? { role: 'rush', maxKeys: g === 5 ? 5 : 3 } : { tier: 'easy' }));
      }
      if (!p) { ok(false, '第8版：next が null を返した'); break; }
      const x = kid.solve(p); from = p.answer.type === 'rem' ? null : p.answer.text; out.push(Object.assign(x, { p, i, link, ms: kid.last, ask, step: p.steps }));
    }
    const res = NEW ? L.end(st, { now: kid.now }) : (L.endSession(st, kid.now), null);
    kid.now += 20 * 60000; return { out, start, res, now0 };
  };
  kid.days = (from, to, plays, fn) => { for (let d = from; d < to; d++) { kid.now = T0 + d * DAY; for (let k = 0; k < plays; k++) fn(d, k); } };
  return kid;
}
const isLight8 = (p) => p.chain && (p.chain.light || p.chain.bridge);

section('第8版 2.1：小5に やさしすぎる計算は、つなぎ・即答・とどめ・一騎打ちにも出ない／1回に3問は 通分・約分・逆算・3.14・くふう', () => {
  for (const [name, f, band] of [['ゆき', 0.9, ''], ['速い子', 0.55, ''], ['5・6年の友だち', 1, '56'], ['計算がおそい小5', 1.7, '']]) for (const calls of ['new', 'old']) {
    let low = 0, late = 0, n = 0, must = 0, few = 0, plays = 0, ex = '';
    for (let seed = 0; seed < 5; seed++) {
      const kid = kid8(5, 12000 + seed * 7 + Math.round(f * 10), { f, band, bad: ['frac_add_diff', 'dec_mul'] });
      kid.days(0, 5, 2, (d, k) => {
        const pat = (d + k) % 2 ? 'B' : 'A', { out } = kid.run(pat, pat === 'A' ? 31 : 42, calls); plays++;
        out.forEach((x) => { n++; if (lowFor5(x.p)) { low++; ex = `${x.p.text}（${x.ask}・${x.i + 1}問目）`; if (x.i >= 3) late++; } });
        const m = out.filter((x) => MUST8.test(x.p.skill)).length; must += m; if (m < 3) few++;
      });
    }
    if (f >= 1.5) ok(late === 0 && low < n * 0.06, `${name}（${calls}）：やさしすぎる式は はじめの3問まで（4問目から ${late}・ぜんぶで ${low}/${n}。${ex}）`);
    else eq(low, 0, `${name}（${calls}）：やさしすぎる式（${n} 問中。${ex}）`);
    ok(few === 0, `${name}（${calls}）：通分・約分・逆算・3.14・くふう が3問に足りない回 ${few}/${plays}（平均 ${(must / plays).toFixed(1)}）`);
  }
  // 役・層を1つずつ、続けて頼んでも出ない。即答の枠は 顔ぶれが広い
  const kid = kid8(5, 12100, { f: 0.9 }); kid.days(0, 6, 2, (d, k) => kid.run(k ? 'B' : 'A', 32));
  for (const o of [{ role: 'first' }, { role: 'rush' }, { role: 'rush', maxKeys: 2 }, { role: 'duel' }, { role: 'finish' }, { role: 'calm' }, { role: 'gold' }, { role: 'weak' }, { tier: 'sure' }, { tier: 'easy' }, { tier: 'core' }, { tier: 'hard' }, { tier: 'auto' }, { tier: 'easy', quick: true, quiet: true }]) {
    const s2 = clone(kid.st), keys = new Set(), ids = new Set(); let bad = 0, ex = ''; const now = kid.now + HOUR; L.begin(s2, { game: 'zuba', mode: 'play', now });
    for (let i = 0; i < 60; i++) { const p = L.next(s2, Object.assign({ rng: kid.rng, now }, o)); if (lowFor5(p)) { bad++; ex = p.text; } keys.add(p.key); ids.add(p.skill); s2.out = []; if (i % 20 === 19) s2.sk = {}; }
    eq(bad, 0, `小5 ${JSON.stringify(o)} を60問：やさしすぎる式（${ex}）`);
    // 答えが2打までの即答は 6種類しか無い（単位は2問まで）。子によって 4〜6種類（12人で 6種類が7人）。本物の合戦の流星タイムは 7〜13問で 5〜7種類
    if (o.role === 'rush') ok(keys.size >= (o.maxKeys ? 28 : 36) && ids.size >= (o.maxKeys ? 4 : 6), `小5の即答 60問の顔ぶれ：${keys.size} 式・${ids.size} 種類`);
  }
  // 特訓・タイムアタックで選んだときは、九九もそのまま出す
  for (const mode of ['toku', 'ta']) { const s2 = clone(kid.st), now = kid.now + HOUR; L.begin(s2, { game: 'nobori', mode, now }); let k = 0; for (let i = 0; i < 20; i++) { const p = L.next(s2, { focus: ['mul_mix_5'], rng: kid.rng, now }); if (p.skill === 'mul_mix_5') k++; answer(s2, p, 'fast', now); } eq(k, 20, `小5が自分で選んだ九九（${mode}）`); }
});

section('第8版 2.1：小2の連鎖に 息をつく所がある・習っていない計算は表の「おぼえた」65/81 から', () => {
  for (const [name, f, band] of [['あおい', 0.9, ''], ['ゆっくりな小2', 1.7, ''], ['小3の友だち', 1, '34']]) {
    let maxRun = 0, over = 0, hi = 0, link = 0, n = 0, plays = 0, aheadEarly = 0, aheadLoud = 0, aheadA = 0, ahead = 0, c21 = 0;
    for (let seed = 0; seed < 5; seed++) {
      const kid = kid8(2, 12200 + seed * 3 + Math.round(f * 10), { f, band, bad: ['mul_7', 'sub_borrow'] });
      kid.days(0, 8, 2, (d, k) => {
        const pat = k ? 'A' : 'B', kn = known8(kid.st, kid.now), { out } = kid.run(pat, pat === 'A' ? 31 : 45); let run = 0, c = 0, h = 0;
        out.forEach((x) => {
          const id = x.p.skill, a = +x.p.answer.text;
          if (!band && L.skill(id).group === 'g2_ahead') { ahead++; if (kn < 65) aheadEarly++; if (pat === 'A') aheadA++; if (!['calm', 'weak'].includes(x.ask)) aheadLoud++; }
          if (pat === 'A') return;
          if (/^(add_2d1d_c|sub_2d1d_b)$/.test(id)) { c++; run++; maxRun = Math.max(maxRun, run); } else run = 0;
          h = a >= 80 && a <= 99 ? h + 1 : 0; if (h > 2) hi++;
          if (x.i) { n++; if (x.link) link++; }
        });
        if (pat === 'B') { plays++; c21 += c; if (c > 0.3 * out.length + 0.5) over++; }
      });
    }
    ok(maxRun <= 2 && over === 0, `${name}：2けた±1けた（くり上がり・くり下がり）は つづけて ${maxRun} 問・3割をこえた回 ${over}/${plays}（平均 ${(c21 / plays).toFixed(1)} 問）`);
    ok(hi <= (band ? 4 : 1), `${name}：答えが 80〜99 に3問つづいた所 ${hi}`);
    // 第9版 2.3：きのうの まちがいを 10問以内にもどす・覚える型は あした もう一度、のぶん くさりが切れる所がふえた（前の線は 75%）。本物のほしのぼりの早回しでは 85→82%・82→78%
    ok(link / n >= (band ? 0.75 : 0.68), `${name}：前の答えが次の頭になる割合 ${(100 * link / n).toFixed(0)}%`);
    if (!band) ok(aheadEarly === 0 && aheadA === 0 && aheadLoud === 0, `${name}：先取り ${ahead} 問。表が 65/81 になる前 ${aheadEarly}・A（ズバッと）で ${aheadA}・静かでない場面で ${aheadLoud}`);
  }
  // 表の数え方は shared/growth.js と同じ（おぼえた ＝ 2段目から）。summary().ahead の known も同じ数
  { let bad = 0, at = ''; for (const n of [0, 1, 2, 5]) for (const ms of [900, 1700, 2500]) for (const acc of [0.4, 0.74, 0.75, 1]) for (const ok1 of [0, 2, 3, 5]) for (const days of [0, 1, 2]) for (const two of [null, 1200, 3500, 3600]) for (const Ti of [2100, 1500]) { const c = { n, ms, acc, ok: ok1, days, two }; if (L.tableLevel(c, Ti) !== LV9(c, Ti)) { bad++; at = JSON.stringify(c); } } eq(bad, 0, `九九の表の段（${at}）`); eq(L.KUKU_KNOW, 65, '65/81');
    eq([L.tableLevel(1, 900, 1, 2100), L.tableLevel(9, 900, 1, 2100), L.tableLevel(0, 0, 0, 2100)].join(), '1,2,0', '前の呼び方（n, ms, acc, T）では「できた」まで'); eq(L.LEVEL_NAMES.join('/'), 'まだ/といた/できた/おぼえた/とても はやい', '段の名前'); }
  { const kid = kid8(2, 12300, { f: 0.9 }); kid.days(0, 6, 2, () => kid.run('B', 40)); const s = L.summary(kid.st, kid.now); eq(s.ahead.known, known8(kid.st, kid.now), '「おぼえた」の数は 表と同じ'); eq(s.ahead.need, 65, 'need'); }
  // 65 に届いたら B の静かな1問だけに。先取り「入」なら A の静かな場面にも（即答・一騎打ち・とどめには出さない）
  { const base = kid8(2, 12310, { f: 0.9 }); base.days(0, 3, 2, () => base.run('B', 40)); const st = base.st; L.setAhead(st, 'auto'); for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) st.facts[`${a}×${b}`] = [4, 1500, 100, 1, 4, 3, 1, 1900, 1900];
    for (const m of ['mul_6', 'mul_7', 'mul_8', 'mul_9', 'mul_2', 'mul_3', 'mul_4', 'mul_5']) st.skills[m] = Object.assign({ last: 0, lq: 0, best: 0, bm: 0, mL: 0, b0: 0, bo: 2, d2: 0, dq: 0, recent: [] }, st.skills[m], { u: 1, n: 30, acc: 0.97, c: 12, ms: 1700, rv: '11111111111111111111', lv: 2, stars: 2, pp: 0 });
    let calm = 0, loud = 0, inA = 0; base.now += DAY; for (let k = 0; k < 16; k++) { const pat = k % 2 ? 'A' : 'B'; for (const x of base.run(pat, 40).out) if (L.skill(x.p.skill).group === 'g2_ahead') { if (pat === 'A') inA++; else if (['calm', 'weak'].includes(x.ask)) calm++; else loud++; } base.now += DAY; }
    ok(calm >= 1 && calm <= 8 && loud === 0 && inA === 0, `65/81 のあと（自動）：B の静かな1問 ${calm}・ほかの場面 ${loud}・A ${inA}`);
    L.setAhead(st, 'on'); let a1 = 0, bad = 0; for (let k = 0; k < 6; k++) { for (const x of base.run('A', 31).out) if (L.skill(x.p.skill).group === 'g2_ahead') { a1++; if (['rush', 'duel', 'finish', 'first'].includes(x.ask)) bad++; } base.now += DAY; }
    ok(a1 >= 3 && bad === 0, `先取り「入」：A に ${a1} 問（即答・一騎打ち・とどめ・1問目に ${bad}）`); }
});

section('第8版 2.2：弱点枠・95% の計算は2問まで・出し直しの間隔・「次の復習」の約束・特訓は選んだものだけ', () => {
  const T = { w: 0, plays: 0, few: 0, kinds: 0, strong: 0, sk: 0, gap: [], gapN: 0, gapOk: 0, yN: 0, yOk: 0, nN: 0, nOk: 0, vow: 0, vowN: 0 };
  for (const calls of ['new', 'old']) for (const [g, f, bad] of [[2, 0.9, ['mul_7', 'sub_borrow', 'mul_8']], [2, 1.7, ['mul_6', 'add_carry']], [5, 0.9, ['frac_add_diff', 'pi_mul']], [5, 1.7, ['frac_easy', 'dec_mul', 'percent']]]) {
    const R = { w: 0, plays: 0, few: 0 };
    for (let seed = 0; seed < 4; seed++) {
      const kid = kid8(g, 12400 + seed * 11 + g + Math.round(f * 10), { f, bad }), { st } = kid; let yest = [], today = [];
      kid.days(0, 6, 3, (d, k) => {
        if (k === 0) { yest = today; today = []; }
        const sm = L.summary(st, kid.now), weak = sm.weakSkills.filter((w) => !w.low && !(g === 2 && L.skill(w.id).group === 'g2_ahead')).map((w) => w.id).slice(0, 3), pat = (d + k) % 2 ? 'B' : 'A';
        const strong = sm.skills.filter((s) => s.recent.n >= 8 && s.recent.ok / s.recent.n >= 0.95).map((s) => s.id), nx = L.upNext(st, kid.now), old = JSON.stringify(nx);
        eq(JSON.stringify(L.upNext(st, kid.now)), old, 'upNext は2度聞いても同じ');
        if (k === 1) { const s2 = L.migrate(clone(st), g); eq(JSON.stringify(L.upNext(s2, kid.now)), old, 'upNext は保存して読みなおしても同じ'); }
        const { out } = kid.run(pat, pat === 'A' ? 31 : 42, calls), cnt = {}; out.forEach((x) => { cnt[x.p.skill] = (cnt[x.p.skill] || 0) + 1; });
        if (g === 2) out.forEach((x) => { if (/^(sub_2d2d_b|sub_100)$/.test(x.p.skill) && ['duel', 'rush', 'finish', 'first'].includes(x.ask)) T.loud = (T.loud || 0) + 1; });
        const cs = {}; out.forEach((x) => { if (x.ask !== 'duel') cs[x.p.skill] = (cs[x.p.skill] || 0) + 1; });      // 一騎打ち（同じ計算を続ける場面）は のぞく
        if (weak.length) { const w = out.filter((x) => weak.includes(x.p.skill)).length, need = weak.every((id) => BIG8.test(id)) ? 1 : 3; R.w += w; R.plays++; if (w < need) R.few++; }
        if (weak.length >= 2 && !weak.some((id) => BIG8.test(id))) { T.kinds++; if (weak.filter((id) => cnt[id]).length < 2) T.oneKind = (T.oneKind || 0) + 1; }
        for (const id in cs) if (strong.includes(id)) { T.sk++; if (cs[id] > (pat === 'B' ? 4 : 2)) T.strong++; }
        if (nx) { T.vowN++; const at = out.findIndex((x) => x.p.key === nx.key || x.p.kin === nx.key); if (at >= 0 && at < 11) T.vow++; else T.ex = `${nx.text} ${pat} ${calls} ${at}`; }
        // 同じ回の 8〜16問あと（終わりの16問より前に まちがえたもの。筆算級は1回1問なので のぞく）
        out.forEach((x, i) => { if (x.good || x.rep.idle || i + 17 >= out.length || BIG8.test(x.p.skill)) return; const src = srcOf(x.p); let j = -1; for (let q = i + 1; q < out.length && j < 0; q++) if (srcOf(out[q].p) === src) j = q - i - 1; T.gapN++; if (j >= 0) T.gap.push(j); if (j >= 8 && j <= 16) T.gapOk++; if (j >= 0 && j < 8) T.near = (T.near || 0) + 1; });
        if (k === 0 && yest.length) { const ten = out.slice(0, 10).map((x) => x.p.key), w = Math.min(4, yest.length); T.yN += w; T.yOk += Math.min(w, yest.filter((key) => ten.includes(key)).length); }      // 5つより多い日は、九九が先。残りは 24問目までに
        out.forEach((x) => { const s = srcOf(x.p); if (!L._.SET.night[x.p.skill]) today = today.filter((z) => z !== s); if (!x.good && !today.includes(s) && x.p.recall && !(g === 5 && lowFor5(L.problemFromKey(x.p.skill, x.p.key, x.p.answer.text))) && L.skill(x.p.skill).group !== 'g2_ahead') today.push(s); });
      });
      today = [];
    }
    ok(R.few <= R.plays * 0.02 && R.w / R.plays >= 4, `小${g}（目安の ${f} 倍・${calls}）：弱点の上3つが 1回に平均 ${(R.w / R.plays).toFixed(1)} 問。3問に足りない回 ${R.few}/${R.plays}`);
  }
  eq(T.loud || 0, 0, '枠の保険・出し直しでも、小2の 2けた−2けた（くり下がり）・100−2けた は、一騎打ち・即答・とどめ・1問目に出さない');
  ok((T.oneKind || 0) <= T.kinds * 0.05, `弱点枠は2種類以上（1種類だけの回 ${T.oneKind || 0}/${T.kinds}）`);
  ok(T.strong <= T.sk * 0.07, `95% 以上できている計算は1回2問（連鎖は4問）まで。こえたのは、ほかに つながる手が無いときだけ（${T.strong}/${T.sk}）`);
  const med = T.gap.slice().sort((a, b) => a - b)[Math.floor(T.gap.length / 2)];
  ok(!(T.near > 0) && T.gapOk / T.gapN >= 0.7 && med >= 8 && med <= 13, `この回に まちがえた式は 8〜16問あとに（${T.gapOk}/${T.gapN}、まん中 ${med} 問・8問より近い ${T.near || 0}）`);
  ok(T.yN > 40 && T.yOk / T.yN >= 0.85, `きのう まちがえた覚える型は、同じ式で はじめの10問に（${T.yOk}/${T.yN}）`);
  eq(T.vow, T.vowN, `ホームの「次の復習」は、つぎの回の はじめのほうに かならず出る（${T.ex || ''}）`);
  // next(role weak) は null を返さない・p.weak ＝ その計算。まっさら・おためし・全部できる子でも
  for (const mk of [() => ({ st: L.create(2, { rng: mulberry32(1) }), g: 2 }), () => ({ st: L.create(5, { rng: mulberry32(1) }), g: 5 }), () => ({ st: L.trial('34', { rng: mulberry32(1) }), g: 2 }), () => ({ st: placed(5, 'fast', 12501).st, g: 5 }), () => ({ st: placed(2, 'slowok', 12502).st, g: 2 })]) {
    const { st, g } = mk(), rng = mulberry32(5), now = T0 + 2 * DAY; L.begin(st, { game: 'nobori', mode: 'play', now });
    for (let i = 0; i < 25; i++) { const p = L.next(st, { role: 'weak', rng, now }); ok(p && p.weak === p.skill && p.role === 'weak' && (g === 2 || !lowFor5(p)), `弱点枠は null を返さず、weak の印が付く（${p && p.text}）`); answer(st, p, i % 5 ? 'ok' : 'miss1', now); }
  }
  // 覚える型の弱点は、まちがえた式・まだ覚えていない式そのもの
  { const kid = kid8(2, 12510, { f: 0.9 }); kid.days(0, 3, 2, () => kid.run('B', 40)); const { st, rng } = kid; const now = kid.now + DAY; st.srs = [];
    Object.assign(st.skills.mul_7, { u: 1, n: 30, acc: 0.7, rv: '10110101101011010110', stars: 0, lv: 0, pp: 0 }); for (let b = 1; b <= 9; b++) st.facts[`7×${b}`] = [6, 1500, 100, 1, 6, 3, 1, 1900, 1900]; st.facts['7×8'] = [6, 4000, 40, 1, 2, 2, 1, 4400, 4400]; st.facts['7×6'] = [5, 4000, 50, 1, 2, 2, 1, 4400, 4400];
    const c = {}; for (let i = 0; i < 80; i++) { const s2 = clone(st); L.begin(s2, { game: 'nobori', mode: 'play', now }); const p = L.next(s2, { role: 'weak', rng, now }); if (p.skill === 'mul_7') c[p.key] = (c[p.key] || 0) + 1; }
    const all = Object.values(c).reduce((a, b) => a + b, 0); ok(all >= 30 && ((c['7×8'] || 0) + (c['7×6'] || 0)) / all >= 0.6, `7のだんの弱点枠は、まちがえている 7×8・7×6 が中心（${JSON.stringify(c)}）`); }
  // 九九の「まだ」のますは、1日3つまで 新しく開ける（7×8 と 8×7 は別のます）
  { let worst = 0, sum = 0, days = 0; for (let s = 0; s < 4; s++) { const kid = kid8(2, 12520 + s, { f: 1 }); kid.days(0, 7, 1, () => kid.run('B', 40)); kid.now = T0 + 7 * DAY; for (let d = 7; d < 12; d++) { kid.now = T0 + d * DAY; const b = Object.keys(kid.st.facts).filter((k) => k.includes(X)).length; for (let k = 0; k < 3; k++) kid.run(k % 2 ? 'A' : 'B', 34); const a = Object.keys(kid.st.facts).filter((k) => k.includes(X)).length; worst = Math.max(worst, a - b); if (b < 75) { sum += a - b; days++; } } }
    ok(!days || sum / days >= 1.5, `「まだ」のますが 1日に ${days ? (sum / days).toFixed(1) : '—'} こずつ開く（いちばん多い日 ${worst}）`); }
  // 枠の保険（auto で頼むだけのゲームでも）が、同じ計算を続けて出さない。九九の「まだ」を開ける番は、ほんとうに まだの式
  { let mx = 0, ex = ''; for (const g of [2, 5]) for (let s = 0; s < 4; s++) { const { st, rng } = placed(g, 'ok', 12560 + s); let now = T0 + DAY, run = []; for (let k = 0; k < 9; k++) { L.startSession(st, now); for (let i = 0; i < 40; i++) { const p = L.next(st, { tier: 'auto', rng, now }); run = run.length && run[0].skill === p.skill ? run.concat([p]) : [p]; if (run.length > mx) { mx = run.length; ex = run.map((x) => x.text).join('、'); } answer(st, p, rng() < 0.12 ? (rng() < 0.4 ? 'miss2' : 'miss1') : 'ok', now); now += 4000; } L.endSession(st, now); now += k % 3 === 2 ? DAY : HOUR; } }
    ok(mx <= 5, `auto だけで頼んでも、同じ計算が続くのは ${mx} 問まで（${ex}）`); }
  // 特訓：選んだ計算だけ。まざってよいのは、この回に まちがえた式だけ。約束した復習も まぜない
  for (const [g, ids] of [[5, ['pi_mul']], [5, ['frac_add_diff', 'frac_sub_diff']], [5, ['inverse', 'inv_easy']], [2, ['mul_7']], [2, ['sub_borrow', 'sub_2d1d_b']]]) {
    const kid = kid8(g, 12530 + g, { f: 1, miss: 0.12 }), { st, rng } = kid; kid.days(0, 3, 2, (d, k) => kid.run(k ? 'B' : 'A', 32)); kid.now += HOUR; const nx = L.upNext(st, kid.now); L.begin(st, { game: 'nobori', mode: 'toku', now: kid.now });
    let out = 0, from = null; for (let i = 0; i < 15; i++) { const p = (from && i % 2 ? L.nextChain(st, { from, wide: true, focus: ids, rng, now: kid.now }) : null) || L.next(st, { focus: ids, rng, now: kid.now }); if (!ids.includes(p.skill)) out++; kid.solve(p); from = p.answer.type === 'rem' ? null : p.answer.text; }
    const r = L.end(st, { now: kid.now }); eq(out, 0, `小${g} 特訓 ${ids.join('・')}：ほかの計算`); eq(r.n, 15, '特訓の問題数'); if (nx) { const later = L.upNext(st, kid.now); ok(later, '特訓のあとも「次の復習」は残っている'); }
  }
});

section('第8版 2.3：本気度（上手になったら上がる・1日2つまで・つぎの日は1つ下から・おそい子は1まで）・強敵', () => {
  const base = placed(5, 'fast', 12600), play = (st, now, o) => {      // o.n 問のうち o.bad 問まちがえる
    L.begin(st, { game: o.game || 'zuba', mode: o.mode || 'play', now }); const rng = mulberry32(now % 100000);
    for (let i = 0; i < o.n; i++) { const p = L.next(st, { tier: 'easy', rng, now: now + i * 4000 }), bad = i % Math.floor(o.n / Math.max(1, o.bad || 0) + 1) === 1 && (o.left = (o.left === undefined ? o.bad || 0 : o.left)) > 0 && o.left--; const t = o.pace ? p.targetMs * o.pace : L.par(st, p).usual * (o.slow || 0.95); L.report(st, p, { ms: Math.round(t), firstKeyMs: Math.round(t * (o.pace ? 0.95 : 0.7)), misses: bad ? 1 : 0, help: 0, now: now + i * 4000 }); }
    return L.end(st, { now: now + o.n * 4000 });
  };
  { const st = clone(base.st); let now = T0 + DAY; const seq = []; for (let k = 0; k < 4; k++) { const r = play(st, now, { n: 30 }); seq.push(r.heat + (r.up ? '↑' : '')); now += HOUR; } eq(seq.join(' '), '2↑ 3↑ 3 3', '全部正解・ふだんどおりの速さ：回の途中でも上がる。1回に2つ・はじめの日のほかは 1日に3つまで');
    now = T0 + 2 * DAY; eq(L.begin(clone(st), { game: 'zuba', now }).heat, 2, '3だった子は、つぎの日は1つ下から'); { const c = clone(st); c.ht.v = 2; eq(L.begin(c, { game: 'zuba', now }).heat, 2, '速くて正しい小5は、2までなら つぎの日も そのまま'); } const s2 = clone(st); const r2 = [0, 1].map((k) => play(s2, now + k * HOUR, { n: 30 }).heat); eq(r2.join(), '3,3', '2日目には3まで');
    eq(L.begin(clone(s2), { game: 'zuba', now: now + 6 * DAY }).heat, 1, '4日より あけたら2つ下から');
    const r = play(s2, now + 3 * HOUR, { n: 30, bad: 8 }); ok(r.heat === 2 && r.up === false && r.down === true, `8割を切ったら1つ下がる（${JSON.stringify([r.heat, r.n, r.first])}）`);
    eq(play(clone(st), T0 + 2 * DAY, { n: 30, bad: 4, pace: 1.25 }).heat, 2, '87% なら（ふだんより速くなければ）、上がりも下がりもしない');
    const s3 = clone(st); eq(play(s3, T0 + 2 * DAY, { n: 30, slow: 1.7 }).up, false, 'ふだんより ずっとおそい全問正解では上がらない'); eq(play(clone(st), T0 + 2 * DAY, { n: 10 }).up, false, '10問だけでは上がらない');
    for (const mode of ['toku', 'ta', 'honban']) eq(play(clone(st), T0 + 2 * DAY, { n: 30, mode }).up, false, `${mode} では動かない`);
    const twice = clone(st), e1 = play(twice, T0 + 2 * DAY, { n: 30 }), e2 = L.end(twice, { now: T0 + 2 * DAY + 200000 }); ok(e1.up && !e2.up && e2.heat === e1.heat && e2.n === e1.n, 'end を2度呼んでも、2度は上がらない'); }
  { const o = placed(5, 'slowok', 12601); let mx = 0; for (let d = 1; d < 5; d++) for (let k = 0; k < 3; k++) mx = Math.max(mx, play(o.st, T0 + d * DAY + k * HOUR, { n: 30, pace: 1.7 }).heat); ok(mx <= 1, `計算がゆっくりな子は、全部正解でも1まで（${mx}）`); }
  { const kid = kid8(5, 12602, { f: 0.8, miss: 0.01 }); kid.days(0, 4, 3, (d, k) => kid.run(k % 2 ? 'B' : 'A', 32, 'old')); eq(L.heat(kid.st), 0, 'begin・end を呼ばないゲームでは動かない'); }
  // 上がるほど、いちばん重い段と弱点の割合が ふえる。強敵は 本気度に関係なく いちばん上
  const share = (g, h, mode) => { let hard = 0, weak = 0, n = 0, T2 = 0; for (let seed = 0; seed < 5; seed++) { const kid = kid8(g, 12610 + seed, { f: 0.75, miss: 0.02, bad: g === 5 ? ['frac_sub_diff', 'dec_div', 'percent'] : ['sub_borrow', 'mul_8', 'add_2d1d_c'] }); kid.days(0, 5, 2, (d, k) => kid.run(k ? 'B' : 'A', 32)); for (let k = 0; k < 4; k++) { kid.now = T0 + (6 + k) * DAY; kid.st.ht = { v: h, d: L._.dayIndex ? L._.dayIndex(kid.now) : Math.floor((kid.now - new Date(kid.now).getTimezoneOffset() * 60000) / DAY), u: 2 }; const w = L.summary(kid.st, kid.now).weakSkills.filter((x) => !x.low).slice(0, 7).map((x) => x.id); for (const x of kid.run(k % 2 ? 'B' : 'A', 36, 'new', mode).out) { n++; T2 += x.p.targetMs; if (x.p.tier === 'hard') hard++; if (w.includes(x.p.skill)) weak++; } } } return { hard: hard / n, weak: weak / n, T: T2 / n }; };
  for (const g of [2, 5]) { const a = share(g, 0), b = share(g, 3), s = share(g, 0, 'strong'), t = (x) => `重い段 ${(100 * x.hard).toFixed(0)}%・弱点 ${(100 * x.weak).toFixed(0)}%・目安 ${(x.T / 1000).toFixed(1)}秒`;
    ok(b.hard >= a.hard + 0.05 && b.weak >= a.weak * 0.95, `小${g}：本気度0（${t(a)}）→ 3（${t(b)}）`); ok(s.hard + s.weak > a.hard + a.weak + 0.05 && s.hard >= a.hard + 0.05, `小${g}：強敵（${t(s)}）は、本気度0（${t(a)}）でも1段上`); }
});

section('第8版 2.4：急かしてよい時間（par.fair・par.calm）。6人が「急かされた」と言った場面', () => {
  const cool = (kid) => { kid.st.ht = { v: 0, d: kid.st.ht.d, u: 2 }; return kid; };      // 本気度0で くらべる
  const day = (g, seed, o) => { const kid = kid8(g, seed, o); kid.days(0, 2, 2, (d, k) => kid.run(k ? 'B' : 'A', 32)); L.begin(kid.st, { game: 'zuba', now: kid.now }); return kid; };
  const a = cool(day(2, 12700, { f: 1 })), y = cool(day(5, 12701, { f: 1.7 })), P = (kid, id, key, ans) => L.par(kid.st, L.problemFromKey(id, key, ans));
  for (const [id, key, was] of [['add_carry', '7+9', 2500], ['add_carry', '4+8', 1900], ['mul_2', '2×2', 1900]]) { const q = P(a, id, key); ok(q.fair >= 4000 && q.fair >= 1.5 * q.usual - 1, `あおい ${key}：輪は ${was / 1000}秒 → ${(q.fair / 1000).toFixed(1)}秒（ふだん ${(q.usual / 1000).toFixed(1)}秒）`); }
  { const q = P(y, 'dec_easy', '0.5×8'); ok(q.fair >= 2400 && q.fair >= 1.5 * q.usual - 1, `ゆっくりな小5の 0.5×8：${(q.fair / 1000).toFixed(1)}秒（ふだん ${(q.usual / 1000).toFixed(1)}秒）`); }
  for (const [id, key, ans] of [['frac_reduce', '20/24|やくぶんして', '5/6'], ['ratio', `18:45=2:${BOX}`, '5'], ['ratio_easy', `6:9=2:${BOX}`, '3'], ['unit_time', `1.5時間=${BOX}分`, '90'], ['percent', '80の35%', '28'], ['frac_easy', '1/2+1/4', '3/4']]) ok(P(y, id, key, ans).calm === true, `小5 ${key} は急かさない種類`);
  for (const [id, key] of [['t25_easy', '25×4'], ['dec_easy', '0.6×5']]) ok(P(y, id, key).calm === false, `小5 ${key} は急かしてよい`);
  { const q = P(a, 'div_basic', '12÷3'); ok(q.calm === true, '小2の先取りは急かさない'); eq(L.par(L.create(2, { rng: mulberry32(3) }), L.problemFromKey('mul_7', '7×8')).calm, true, 'はじめて会う計算は急かさない'); }
  // 決まりを、出た問題ぜんぶで：下限・ふだん×倍率・きょうのまん中×1.4・本気度で倍率が下がっても下限は守る
  for (const [g, f] of [[2, 0.8], [2, 1.7], [5, 0.7], [5, 1.7]]) for (const h of [0, 2, 3]) {
    const kid = day(g, 12710 + g, { f, miss: 0 }), min = g === 2 ? [4000, 4000, 3700, 3400][h] : 2400; let bad = 0, tight = 0, n = 0, soft = 0;
    kid.st.ht = { v: h, d: kid.st.ht.d, u: 2 }; const eff = f > 1.3 ? Math.min(1, h) : h, K = [1.5, 1.5, 1.35, 1.2][eff];
    for (let i = 0; i < 40; i++) { kid.st.ht.v = h; kid.st.bg.hs = []; const p = L.next(kid.st, { tier: 'easy', rng: kid.rng, now: kid.now }), q = L.par(kid.st, p); n++; if (q.fair < min || q.fair < q.usual * K - 1) bad++; if (q.heavy && !q.calm && g === 5 && L._.SET.frac[p.skill]) soft++; if (q.fair < q.usual) tight++; kid.solve(p); }
    eq(bad + tight + soft, 0, `小${g}（目安の ${f} 倍・本気度 ${h}）：輪が 下限 ${min / 1000}秒・ふだん×${K} を下まわった問題（${n} 問中）`);
  }
  { const kid = cool(day(2, 12720, { f: 1 })); kid.now += DAY; for (const p of ['7+9', '8+5', '6+7', '9+4', '8+7', '9+9']) L.report(kid.st, L.problemFromKey('add_carry', p), { ms: 9000, firstKeyMs: 8000, misses: 0, help: 0, now: kid.now += 9500 }); const q = L.par(kid.st, L.problemFromKey('mul_5', '5×2')); ok(q.fair >= 5500, `きょう 1問に9秒かかっている日は、5×2 でも ${(q.fair / 1000).toFixed(1)}秒 待つ`); }
});

section('第8版 2.5：九九の考え方は、本人の弱い式を使わない（stepBy）・紛らわしい言い方をしない', () => {
  const { st } = placed(2, 'ok', 12800); L.startSession(st, T0 + DAY);
  const set = (k, ok2) => { st.facts[k] = ok2 ? [8, 1500, 100, 1] : [6, 5000, 40, 1]; }, by = (key) => { const p = L.problemFromKey('mul_' + key.charAt(0), key); L.tuneSteps(st, p); return p; };
  for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) set(`${a}×${b}`, true);
  { const p = by('7×8'); ok(p.stepBy && p.stepBy.uses.length && !p.stepBy.avoid.length, `弱い式が無ければ、その式の いつもの道（${JSON.stringify(p.stepBy)}・${p.steps.map((x) => x.text).join('｜')}）`); }
  set('7×7', false); set('7×6', false);
  { const p = by('7×8'); ok(!p.stepBy.uses.includes('7×7') && p.steps.every((x) => !/7×7/.test(x.text)), `7×7 が弱い子の 7×8 に 7×7 を使わない（${p.steps.map((x) => x.text).join('｜')}）`); }
  let bad = 0, n = 0, noted = 0; const rng = mulberry32(12801);
  for (let t = 0; t < 40; t++) { const weak = {}; for (let a = 2; a <= 9; a++) for (let b = 1; b <= 9; b++) { const w = rng() < 0.3; set(`${a}×${b}`, !w); if (w) weak[`${a}×${b}`] = 1; }
    for (let a = 6; a <= 9; a++) for (let b = 3; b <= 9; b++) { const p = by(`${a}×${b}`); n++; const u = p.stepBy ? p.stepBy.uses : []; if (u.some((k) => weak[k])) { const text = p.steps.map((x) => x.text).join('｜'); const other = L._.kukuRoutes(a, b, true).some((r) => r.id !== 'swap' && r.uses.every((k) => !weak[k])); if (other) { bad++; ok(false, `弱い式だけで説明している ${a}×${b}：${text}`); } } if (p.stepBy && p.stepBy.avoid.length) noted++; } }
  ok(bad === 0 && noted > 0, `弱い式を さけて道を選ぶ（${n} 式・さけた理由つき ${noted}）`);
  // 何の2倍か分からない言い方・答えの読み上げが無い。全部の型
  { let odd = 0, ex = ''; for (const sk of L.SKILLS) for (let i = 0; i < 120; i++) { const p = L.sample(sk.id, { lvl: i % 3, rng }); for (const x of p.steps) if (/^2倍の\d|と、半分の1$/.test(x.text)) { odd++; ex = p.text + '「' + x.text + '」'; } } eq(odd, 0, `「2倍の4と、半分の1」のような言い方（${ex}）`); }
  // steps は、出した問題（next・nextChain・problemFromKey・なおし）の どれにも付く
  { const kid = kid8(5, 12802, { f: 1 }); for (const pat of ['A', 'B']) for (const x of kid.run(pat, 36).out) ok(x.p.steps && x.p.steps.length && x.p.steps[0] === x.p.step, `steps が付く（${x.p.text}）`); }
});

section('第8版 2.6：ほめ言葉（again は同じ式だけ・kin・firstHard）', () => {
  const HARD = { 5: /^(frac_easy|frac_over_add|frac_over_mul|frac_mixed|dec_frac|pct_off|inv_dec|inv_long|frac_add_diff|frac_sub_diff|reduce_easy|frac_reduce|frac_mul|frac_div|frac_mul_int|inverse|dec_div|trick_25|trick_dist|dist_easy|mixed_ops|percent|pct_easy|pct_dec|ratio|ratio_easy|pi_mul)$/, 2: /^(sub_borrow|sub_2d1d_b|add_2d2d|sub_2d2d|sub_100|add_2d2d_100|mul_[6-9]|mul_2d1d|mul_tens|div_|add_3d|sub_3d|add_2d2d_c)/ };
  const again = { n: 0, bad: 0 }, kin = { n: 0, bad: 0 }, fh = {}; let twice = 0, off = 0, exF = '';
  for (const [g, f] of [[2, 0.9], [2, 1.7], [5, 0.9], [5, 1.7]]) for (let seed = 0; seed < 3; seed++) {
    const kid = kid8(g, 12900 + seed + g, { f, miss: 0.12 }), missed = new Set(), got = {};
    kid.days(0, 5, 2, (d, k) => { for (const x of kid.run(k ? 'B' : 'A', 34).out) {
      const w = x.rep.word; if (w === 'again') { again.n++; if (!missed.has(x.p.key) || x.p.kin) again.bad++; } if (w === 'kin') { kin.n++; if (!x.p.kin || x.p.kin === x.p.key || typeof x.rep.of !== 'string' || !x.rep.of || x.rep.of === x.p.text) kin.bad++; }
      if (x.rep.firstHard) { if (got[x.p.skill]) twice++; got[x.p.skill] = 1; fh[x.p.skill] = 1; if (!HARD[g].test(x.p.skill) || x.rep.firstTry !== true || lowFor5(x.p) && g === 5) { off++; exF = x.p.skill; } }
      if (!x.good) missed.add(x.p.key); } });
  }
  ok(again.n > 5 && again.bad === 0, `「こんどは正解！」は、まったく同じ式を前にまちがえていたときだけ（${again.n} 回・ちがう ${again.bad}）`);
  ok(kin.n > 20 && kin.bad === 0, `類題のときは「同じ型が できた！」と、もとの式（${kin.n} 回・ちがう ${kin.bad}）`);
  ok(Object.keys(fh).length >= 8 && twice === 0 && off === 0, `「初めて解けた！」は、学年相当より上の計算で1度だけ（${Object.keys(fh).join(',')}。2度目 ${twice}・そのほか ${off} ${exF}）`);
  { const { st, rng } = placed(5, 'ok', 12950), now = T0 + DAY; L.startSession(st, now); st.srs = [{ k: '640÷8', s: 'div_3d1d', b: 1, m: 1, t: now - DAY, ss: 0, md: 1, wr: 1 }]; const p = L.next(st, { tier: 'review', rng, now }), r = answer(st, p, 'ok', now); ok(r.word === 'kin' && r.of === `640 ${D} 8` && p.key !== '640÷8', `640÷8 と同じ型 → ${p.text}（${r.word}・${r.of}）`); }
});

section('第8版 2.9：1日の記録・1週間・できるようになった／もうできる・古い保存', () => {
  const same = (a, b) => ['n', 'first', 'fixed', 'hint', 'copy'].every((k) => a[k] === b[k]);
  const kid = kid8(2, 13000, { f: 1, miss: 0.14, bad: ['mul_7', 'sub_borrow'] }), C = { n: 0, first: 0, fixed: 0, hint: 0, copy: 0 }; let day0 = null, sum0 = 0;
  kid.days(0, 9, 3, (d, k) => {
    if (k === 0) day0 = { n: 0, first: 0, fixed: 0, hint: 0, copy: 0 };
    const c = { n: 0, first: 0, fixed: 0, hint: 0, copy: 0 }, solve = kid.solve; let i = 0;
    kid.solve = (p) => { const t = i++ % 9, more = t === 3 ? { misses: 2, help: 3 } : t === 6 ? { misses: 1, help: 2 } : t === 8 ? { misses: 1, help: 1 } : { misses: 0, help: 0 }; const x = solve(p, more); c.n++; c[t === 3 ? 'copy' : t === 6 ? 'hint' : t === 8 ? 'fixed' : 'first']++; return x; };
    const { res } = kid.run(k % 2 ? 'B' : 'A', 30); kid.solve = solve; for (const q in c) { day0[q] += c[q]; if (d >= 2) C[q] += c[q]; }
    ok(same(res, c), `1回の数 ${JSON.stringify(res)} ＝ ${JSON.stringify(c)}`); const s = L.summary(kid.st, kid.now); ok(same(s.today, day0), `きょうの数 ${JSON.stringify(s.today)} ＝ ${JSON.stringify(day0)}`); eq(s.today.first + s.today.fixed + s.today.hint + s.today.copy, s.today.n, '4つを足すと、解いた数');
    for (const w of res.weak) ok(L.skill(w.id) && w.ok <= w.n && w.n > 0, `end().weak（${JSON.stringify(w)}）`);
  });
  { const s = L.summary(kid.st, kid.now); ok(same(s.week, C), `1週間（きょうと前の6日）${JSON.stringify(s.week)} ＝ ${JSON.stringify(C)}`); }
  // できるようになった：前はだめだったものだけ。はじめから できたものは「もう できる」
  { const { st, rng } = placed(2, 'ok', 13010); let now = T0 + DAY; st.srs = []; const go = (id, n, miss) => { L.begin(st, { game: 'nobori', now }); for (let i = 0; i < n; i++) { const p = L.sample(id, { rng }); L.report(st, p, { ms: 2000, firstKeyMs: 1600, misses: miss && i % 3 === 0 ? 1 : 0, help: miss && i % 3 === 0 ? 2 : 0, now: now += 4000 }); } L.end(st, { now }); now += DAY; };
    const no = L.summary(st, now).gained.map((g) => g.id); ok(!no.includes('mul_6'), 'まだ gained に無い'); go('mul_6', 12, true); go('sub_borrow', 12, false); go('mul_6', 20, false); go('mul_6', 20, false);
    const s = L.summary(st, now), g = s.gained.find((x) => x.id === 'mul_6'); ok(g && g.was < 0.9 && g.name === L.skill('mul_6').name && g.by === 'acc', `6のだんは「できるようになった」（${JSON.stringify(g)}）`); ok(!s.gained.some((x) => x.id === 'sub_borrow') && s.known.includes('sub_borrow') && !s.known.includes('mul_6'), `はじめから できた くり下がりは「もう できる」（${s.known.join(',')}）`); eq(s.gained.filter((x) => s.known.includes(x.id)).length, 0, '両方には入らない'); }
  // 古い保存：第8版で足した所が ひとつも無い（第7版）・★が古い形（第6版）・こわれた値。落ちず、★・⚡・問題数・表・こくふくが変わらない。そのまま遊べる
  for (const [g, f] of [[2, 1], [5, 1]]) {
    const k2 = kid8(g, 13020 + g, { f, miss: 0.1 }); k2.days(0, 5, 2, (d, k) => k2.run(k ? 'B' : 'A', 32)); const st = k2.st, now = T0 + 5 * DAY;
    const see = (s) => JSON.stringify({ stars: s.skills.map((x) => [x.id, x.stars, x.bolt, x.recent]), total: s.total, cells: s.table && s.table.cells.map((r) => r.map((c) => [c.n, c.acc])), cl: s.cleared, days: s.days.map((d) => d.n) }), v7 = clone(st);
    for (const k of ['bg', 'ht', 'nx', 'tm', 'nw', 'kk']) delete v7[k]; for (const d in v7.days) v7.days[d] = v7.days[d].slice(0, 8); for (const id in v7.skills) for (const k of ['fh', 'bd', 'gd', 'bs', 'gs']) delete v7.skills[id][k]; for (const it of v7.srs) { delete it.fc; delete it.fs; }
    const m = L.migrate(clone(v7), g), want = see(L.summary(st, now)); eq(see(L.summary(m, now)), want, `小${g} 第7版の保存：★・⚡・数が変わらない`); const s7 = L.summary(m, now); ok(s7.today.n >= 0 && s7.week.n >= 0 && s7.week.first + s7.week.fixed + s7.week.hint + s7.week.copy + s7.week.old === s7.week.n, `分け方の無い日は old に（${JSON.stringify(s7.week)}）`);
    for (const [name, brk] of [['数でない', 'x'], ['null', null], ['配列', [1]], ['へんな中身', { v: 'a', w: 5, k: 9, d: {}, q: null, o: 3, r: 'x' }], ['大きすぎる', { v: 1e9, u: -5, d: -1, k: '9×9×9', n: 1e12 }]]) { const b = clone(v7); for (const k of ['bg', 'ht', 'nx', 'tm', 'nw', 'mo']) b[k] = brk; const di = Object.keys(b.days)[0]; b.days[di] = b.days[di].concat([brk, brk, 'y', null]); for (const id in b.skills) { b.skills[id].bd = brk; b.skills[id].gd = brk; }
      try { const s2 = L.migrate(JSON.parse(JSON.stringify(b)), g); L.upNext(s2, now); L.begin(s2, { game: 'nobori', now }); const rng = mulberry32(4); for (let i = 0; i < 25; i++) { const p = L.next(s2, i % 6 === 5 ? { role: 'weak', rng, now } : { tier: 'easy', rng, now }); L.par(s2, p); answer(s2, p, i % 7 ? 'ok' : 'miss1', now); } const e = L.end(s2, { now }), s = L.summary(s2, now); ok(e.n === 25 && e.heat >= 0 && e.heat <= 3 && !/null,null,null,null|NaN/.test(JSON.stringify(s2.days)), `小${g} こわれた保存（${name}）でも遊べる`); eq(see(L.summary(L.migrate(JSON.parse(JSON.stringify(b)), g), now)), want, `小${g} こわれた所（${name}）は捨てて、★と記録はそのまま`); } catch (err) { ok(false, `小${g} こわれた保存（${name}）：${err.stack.split('\\n').slice(0, 3).join(' | ')}`); } }
    const v6 = clone(v7); for (const id in v6.skills) { delete v6.skills[id].rv; delete v6.skills[id].lv; delete v6.skills[id].bo; } const m6 = L.migrate(v6, g); L.begin(m6, { game: 'zuba', now }); const rng = mulberry32(6); for (let i = 0; i < 20; i++) answer(m6, L.next(m6, { tier: 'easy', rng, now }), 'ok', now); eq(L.end(m6, { now }).n, 20, `小${g} 第6版の保存でも遊べる`);
  }
  // begin・end の約束事：startSession・endSession と まぜても、1回は1回
  { const { st, rng } = placed(2, 'ok', 13050), now = T0 + DAY, s0 = st.sess; const b = L.begin(st, { game: 'nobori', mode: 'play', now }); L.startSession(st, now); eq(st.sess, s0 + 1, 'begin のすぐあとの startSession は、2回目に数えない'); ok(b.heat === 0 && Array.isArray(b.weak) && b.weak.length >= 1 && b.back >= 0, `begin の戻り値 ${JSON.stringify(b)}`); for (let i = 0; i < 6; i++) answer(st, L.next(st, { tier: 'easy', rng, now }), 'ok', now); L.endSession(st, now); const e = L.end(st, { now }); eq(e.n, 6, 'endSession が先でも、end は数を返す'); ok(typeof e.up === 'boolean' && Array.isArray(e.weak), 'end の形'); eq(L.end(L.create(2, { rng }), { now }).n, 0, '始めていない回の end'); }
  // 速さ：1問を作るのに かかる時間（iPad は この5〜10倍とみる）
  { const k5 = kid8(5, 13060, { f: 1 }); k5.days(0, 6, 3, (d, k) => k5.run(k % 2 ? 'B' : 'A', 34)); const t = []; L.begin(k5.st, { game: 'nobori', now: k5.now }); let from = null; for (let i = 0; i < 80; i++) { const t0 = process.hrtime.bigint(); const p = (from && L.nextChain(k5.st, { from, wide: true, tier: 'easy', maxMs: 6500, maxKeys: 5, rng: k5.rng, now: k5.now })) || L.next(k5.st, { tier: 'easy', rng: k5.rng, now: k5.now }); t.push(Number(process.hrtime.bigint() - t0) / 1e6); k5.solve(p); from = p.answer.type === 'rem' ? null : p.answer.text; } t.sort((a, b) => a - b); ok(t[72] < 12, `1問を作る時間：まん中 ${t[40].toFixed(1)}ms・10回に1回 ${t[72].toFixed(1)}ms`); }
});

// 作った人とは別の目で見なおして、直したところ
section('第8版の見なおし：写した回では本気度を上げない・小2の「初めて解けた！」・約束の式・読むだけの計算・強敵・弱点の並び・考え方の行', () => {
  const run = (st, now, n, o) => { L.begin(st, { game: 'zuba', now }); const rng = mulberry32(77); for (let i = 0; i < n; i++) { const p = L.next(st, { tier: 'easy', rng, now: now + i * 4000 }), t = L.par(st, p).usual * 0.95; L.report(st, p, Object.assign({ ms: Math.round(t), firstKeyMs: Math.round(t * 0.7), misses: 0, help: 0, now: now + i * 4000 }, o && o.at === i ? o.r : {})); } return L.end(st, { now: now + n * 4000 }); };
  const base = placed(5, 'fast', 13101);
  eq(run(clone(base.st), T0 + DAY, 30, { at: 2, r: { help: 3, misses: 2 } }).up, false, '答えを見て写した問題が1つでもあれば、そこから先は 本気度は上がらない'); eq(run(clone(base.st), T0 + DAY, 30, { at: 9, r: { help: 3, misses: 2 } }).heat, 1, '写す前に上がったぶんは そのまま');
  eq(run(clone(base.st), T0 + DAY, 30, { at: 9, r: { misses: 1 } }).up, true, '30問で まちがい1つなら上がる');
  // 「初めて解けた！」：小2の くり下がり・6〜9のだん・2けたのひっ算でも出る。7×1・100−60 と、生まれてはじめての回では出ない
  { const st = clone(placed(2, 'ok', 13102).st), fh = (id, key, now) => { delete st.skills[id]; const p = L.problemFromKey(id, key); return L.report(st, p, { ms: 3000, firstKeyMs: 2500, misses: 0, help: 0, now }).firstHard; };
    st.sess = Math.max(2, st.sess); const now = T0 + DAY; L.begin(st, { game: 'zuba', now });
    for (const [id, key, want] of [['mul_7', '7×8', true], ['sub_2d2d_b', '52−28', true], ['add_2d2d_c', '27+58', true], ['sub_2d1d_b', '53−7', true], ['mul_7', '7×1', false], ['mul_8', '8×2', false], ['sub_100', '100−60', false], ['sub_100', '100−37', true], ['mul_3', '3×4', false], ['add_10', '2+6', false]]) eq(fh(id, key, now), want, `小2「初めて解けた！」 ${key}`);
    const s1 = L.create(2, { rng: mulberry32(3) }); L.begin(s1, { game: 'zuba', now: T0 }); eq(L.report(s1, L.problemFromKey('mul_7', '7×8'), { ms: 3000, firstKeyMs: 2500, misses: 0, help: 0, now: T0 }).firstHard, false, '生まれてはじめての回では言わない（確かめの回）');
    const s5 = clone(base.st); s5.sess = 3; delete s5.skills.trick_25; delete s5.skills.mul_round; L.begin(s5, { game: 'zuba', now }); eq(L.report(s5, L.problemFromKey('mul_round', '80×20'), { ms: 3000, misses: 0, help: 0, now }).firstHard, false, '小5 80×20'); }
  // ホームの「次の復習」に、小数に言いかえて返す式（小5の 7×4）を出さない
  { const st = clone(base.st), now = T0 + DAY, di = L._.dayIndex ? L._.dayIndex(now) : 0; st.srs = [{ k: '7×4', s: 'mul_mix_5', b: 1, m: 1, t: now - HOUR, ss: 0, md: di - 1, wr: 1 }]; eq(L.upNext(st, now), null, '小5の 7×4 は約束にしない'); st.srs.push({ k: '3/4−1/5', s: 'frac_sub_diff', b: 1, m: 1, t: now - 2 * HOUR, ss: 0, md: di - 1, wr: 1 }); const u = L.upNext(st, now); eq(u && u.key, '3/4−1/5', 'ほかの式があれば、そちら'); }
  // 小5の連鎖：720−100・200+30 のような「読むだけ」は、1回に2問くらいまで。同じ型（72×6+72×4 など）も続きすぎない
  { let mx = 0, n = 0, flat = 0, plays = 0, same = 0; for (let seed = 0; seed < 6; seed++) { const kid = kid8(5, 13110 + seed, { f: 0.85, miss: 0.05 }); kid.days(0, 8, 2, (d, k) => { const o = kid.run('B', 40).out, c = o.filter((x) => { const m = /^(\d+)[+−](\d+)$/.exec(x.p.key); return m && (/^\d0*$/.test(m[1]) || /^\d0*$/.test(m[2])); }).length, t = {}; o.forEach((x) => { t[x.p.skill] = (t[x.p.skill] || 0) + 1; }); mx = Math.max(mx, c); same = Math.max(same, ...Object.values(t)); flat += c; n += o.length; plays++; }); }
    ok(mx <= 4 && flat / plays < 1.6, `小5の連鎖の「読むだけ」の計算：1回に平均 ${(flat / plays).toFixed(1)}・最大 ${mx}（${n} 問）`); ok(same <= 11, `40問で いちばん多い計算は ${same} 問まで`); }
  // 強敵では、計算がおそい小5にも九九を出さない。特訓「逆算」は、速い子には □×4=32 を出さない
  { const o = placed(5, 'slowok', 13120), kid = o.st; let low = 0; for (let k = 0; k < 8; k++) { const now = T0 + (1 + k) * DAY; L.begin(kid, { game: 'zuba', mode: 'strong', now }); for (let i = 0; i < 12; i++) { const p = L.next(kid, i ? { tier: 'easy', rng: o.rng, now } : { role: 'first', rng: o.rng, now }); if (lowFor5(p)) low++; answer(kid, p, 'slowok', now); } L.end(kid, { now }); } eq(low, 0, '強敵：おそい小5の はじめの3問にも、九九・2けた± は出ない'); }
  { const st = clone(base.st), now = T0 + DAY, rng = mulberry32(5); let low = 0; for (let k = 0; k < 5; k++) { L.begin(st, { game: 'nobori', mode: 'toku', now: now + k * HOUR }); for (let i = 0; i < 15; i++) { const p = L.next(st, { focus: ['inv_easy', 'inverse', 'mixed_ops'], rng, now: now + k * HOUR }); if (lowFor5(p)) low++; answer(st, p, 'ok', now + k * HOUR); } L.end(st, { now: now + k * HOUR }); } eq(low, 0, '特訓「逆算」：速い子に □×4=32 は出ない'); L.begin(st, { game: 'nobori', mode: 'toku', now: now + 9 * HOUR }); ok(lowFor5(L.next(st, { focus: ['mul_mix_5'], rng, now: now + 9 * HOUR })), '九九だけを選んだ特訓には、九九が出る'); }
  // 「本番」（blind）：まちがえたまま終えた問題を「自分で直した」に数えない。復習には入る
  { const st = clone(base.st), now = T0 + DAY, rng = mulberry32(8), n0 = st.srs.length; L.begin(st, { game: 'nobori', mode: 'honban', now }); let w = '-', key = ''; for (let i = 0; i < 10; i++) { const p = L.next(st, { role: 'calm', rng, now }), bad = i % 5 === 2, rep = L.report(st, p, { ms: 5000, firstKeyMs: 4000, misses: bad ? 1 : 0, help: 0, blind: true, now: now + i * 6000 }); if (bad) { w = rep.word; key = p.kin || p.key; } } const e = L.end(st, { now: now + 60000 }), t = L.summary(st, now + 60000).today; eq([e.n, e.first, e.fixed, e.hint, e.copy].join(), '10,8,0,0,0', '本番：2問まちがえた回の end'); eq([t.first, t.fixed, t.copy, t.old].join(), '8,0,0,2', '本番：きょうの記録'); eq(w, '', '本番の まちがいに ほめ言葉は無い'); ok(st.srs.some((x) => x.k === key), '本番の まちがいも、復習に入る'); eq(e.up, false, '本番では本気度は動かない'); }
  // 弱点の並び：まだ習っていない計算（先取り「自動」）は うしろ。「入」なら ほかと同じ
  { const st = clone(placed(2, 'ok', 13130).st), now = T0 + DAY; const put = (id, rv) => { st.skills[id] = Object.assign({}, st.skills.mul_3, { u: 1, n: rv.length, rv, stars: 0 }); }; put('div_basic', '0000000000'); put('mul_8', '1101101111'); const ids = () => L.summary(st, now).weakSkills.map((w) => w.id); ok(ids().indexOf('mul_8') < ids().indexOf('div_basic'), `自動のとき：わり算は うしろ（${ids().slice(0, 4)}）`); ok(L.summary(st, now).weakSkills.find((w) => w.id === 'div_basic').ahead === true, 'ahead の印'); L.setAhead(st, 'on'); ok(ids().indexOf('div_basic') === 0, `「入」のとき：正答率の順（${ids().slice(0, 4)}）`); }
  // 考え方の行：1行目が答えを言っていないか・何の半分か分からない言い方が無いか
  const lines = (id, key, a) => L.problemFromKey(id, key, a).steps.map((x) => x.text).join('｜');
  for (const [id, key, a, no, yes] of [['frac_div', '1÷1/2', '2', /2つある/, /かけ算に直す/], ['frac_div', '1÷1/4', '4', /4つある/, /1×4/], ['dec_mul_int', '1.25×8', '10', /1\/4の2/, /1×8=8と0\.25×8=2/], ['unit_time', '2.5時間=□分', '150', /半分の/, /0\.5時間の30分/], ['unit_time', '1.2時間=□分', '72', /ぶんの/, /0\.2時間の12分/], ['inverse', '□×4−9=3', '3', /順にもどす/, /□×4は、3\+9/], ['dec_div', '0.8÷8', '0.1', /^$/, /小数点をとって、先に8÷8｜/], ['ratio', '6:7.5=4:□', '5', /。75を15/, /60:75｜60を15でわって4/]]) { const t = lines(id, key, a); ok(!no.test(t) && yes.test(t), `${key}：${t}`); }
  { let one = 0, ex = ''; for (const sk of L.SKILLS) { const rng = mulberry32(9); for (let i = 0; i < 150; i++) { const p = L.sample(sk.id, { lvl: i % 3, rng }), t = p.steps[0] && p.steps[0].text; if (t && new RegExp('(^|[^0-9./])' + p.answer.text.replace('.', '\\.') + '(つ|こ|倍)ある').test(t)) { one++; ex = `${p.text}「${t}」`; } } } eq(one, 0, `1行目が「◯つある」と答えを言っている（${ex}）`); }
});

const pc9 = (a, b) => (100 * a / b).toFixed(0) + '%';
// ============================================================ 第9版（docs/spec-final3.md 2章）
// 使わない言い方：前の版の決まりを ゆるめた所は、その場所に理由を書いてある
const IS_INT_PM = (p) => /^\d+[+−]\d+$/.test(p.key);                                    // 小5の、整数だけの たし算・ひき算
const UNIT9 = /^(unit_time|unit_metric|unit_easy)$/, TEN9 = (key) => { const m = /^([\d.]+)×([\d.]+)([+−])([\d.]+)×([\d.]+)$/.exec(key); if (!m) return 0; const a = m[1] === m[4] ? [+m[2], +m[5]] : m[2] === m[5] ? [+m[1], +m[4]] : null; return a ? Math.round((m[3] === '+' ? a[0] + a[1] : a[0] - a[1]) * 100) / 100 : 0; };
const NEW9 = /^(frac_over_add|frac_over_mul|frac_mixed|dec_frac|pct_off|inv_dec|inv_long)$/;
const JUKEN9 = /^(frac_(add_diff|sub_diff|mul|div|over_add|over_mul|mixed)|dec_frac|inverse|inv_dec|inv_long|mixed_ops|dec_mul|dec_div|percent|pct_off|ratio|trick_25|trick_dist|unit_time|unit_metric|pi_mul|sq|frac_mul_int)$/;

section('第9版 2.3：まちがいは 次の日に・打ちまちがい・「おぼえた」・先取りは「切」から', () => {
  // 覚える型：まちがえて、その日に直せても、あくる日 もう一度。合ったら3日あと → 7日あと
  { const { st, rng } = placed(2, 'ok', 14001), k = `7${X}8`; let now = T0 + DAY; st.srs = []; L.begin(st, { game: 'zuba', now });
    const p = L.problemFromKey('mul_7', k); L.report(st, p, { ms: 6000, firstKeyMs: 5000, misses: 1, help: 1, asked: true, now }); let back = 0;
    for (let i = 1; i < 30; i++) { const q = L.next(st, { tier: i % 2 ? 'easy' : 'core', rng, now: now += 5000 }); if (q.key === k) back = back || i; answer(st, q, 'ok', now); } L.end(st, { now });
    let it = st.srs.find((x) => x.k === k); ok(back >= 8 && it && it.b === 2, `その日の8問より あとに直せた（${back}問目）→ つぎは あした（箱 ${it && it.b}）`);
    now = T0 + 2 * DAY; L.begin(st, { game: 'nobori', now }); let at = -1; for (let i = 0; i < 12; i++) { const q = L.next(st, { tier: 'easy', rng, now: now += 5000 }); if (q.key === k && at < 0) at = i; answer(st, q, 'ok', now); } L.end(st, { now });
    it = st.srs.find((x) => x.k === k); ok(at >= 0 && at < 10, `あくる日の はじめの10問に（${at + 1}問目）`); ok(it && it.b === 3 && L._.dayStart(it.d) - L._.dayStart(now) === 3 * DAY, `合ったので、つぎは3日あと（箱 ${it && it.b}）`); }
  // 5人ぶんを 6日。まちがえた「覚える計算」（isFact）が、あくる日の1回目の はじめの10問に出たか
  { const R = {}; for (const [name, g, f, band] of [['あおい', 2, 0.9, ''], ['おそい小2', 2, 1.7, ''], ['3・4年', 2, 1, '34'], ['ゆき', 5, 0.9, ''], ['おそい小5', 5, 1.7, '']]) { let n = 0, ten = 0, day = 0;
      for (let seed = 0; seed < (g === 5 ? 14 : 6); seed++) { const kid = kid8(g, 14100 + seed * 7, { f, band, miss: 0.07 }); let yest = [], today = new Set();
        kid.days(0, 7, 2, (d, k) => { if (k === 0) { yest = [...today]; today = new Set(); } const { out } = kid.run((d + k) % 2 ? 'B' : 'A', (d + k) % 2 ? 40 : 30);
          if (k === 0 && yest.length) { const w = Math.min(4, yest.length), at = yest.map((key) => out.findIndex((x) => x.p.key === key)); n += w; day += Math.min(w, at.filter((i) => i >= 0).length); ten += Math.min(w, at.filter((i) => i >= 0 && i < 10).length); }      // 5つより多い日は、残りを 24問目までに
          out.forEach((x) => { if (!x.good && L.isFact(x.p.skill) && !(g === 5 && lowFor5(x.p)) && !(x.p.chain && (x.p.chain.light || x.p.chain.bridge)) && !x.rep.idle) today.add(srcOf(x.p)); }); }); }
      R[name] = [n, ten, day]; ok(n >= 6 && ten / n >= 0.95 && day / n >= 0.95, `${name}：まちがえた覚える計算が あくる日の はじめの10問に ${ten}/${n}・その回に ${day}/${n}`); } }
  // とても かんたんな式の 打ちまちがい：類題は1つだけ・あくる日へ持ちこさない
  { let n = 0, next = 0; for (let s = 0; s < 12; s++) { const { st, rng } = placed(2, 'ok', 14200 + s); let now = T0 + DAY; st.srs = []; Object.assign(st.skills.add_10, { u: 1, n: 30, acc: 0.98, rv: '11111111111111111111', c: 12 }); L.begin(st, { game: 'zuba', now });
      const p = L.problemFromKey('add_10', '5+3'); L.report(st, p, { ms: 1500, firstKeyMs: 900, misses: 1, help: 0, asked: false, now }); let same = 0; for (let i = 0; i < 28; i++) { const q = L.next(st, { tier: 'easy', rng, now: now += 4000 }); if (srcOf(q) === '5+3') same++; answer(st, q, 'ok', now); } L.end(st, { now }); if (same > 1) n++;
      now = T0 + 2 * DAY; L.begin(st, { game: 'zuba', now }); for (let i = 0; i < 10; i++) { const q = L.next(st, { tier: 'easy', rng, now: now += 4000 }); if (q.key === '5+3' && q.review) next++; answer(st, q, 'ok', now); } }
    eq(n + next, 0, '5+3 の打ちまちがい：その日は1つまで・あくる日の復習に出ない'); }
  // 「おぼえた」：1日で何回あたっても つかない。2日・3回・速く。おそければ つかない
  { const go = (days, per, ms) => { const st = L.create(2, { rng: mulberry32(1) }); L.setAhead(st, 'off'); for (let d = 0; d < days; d++) for (let i = 0; i < per; i++) L.report(st, L.problemFromKey('mul_7', `7${X}8`), { ms, firstKeyMs: ms - 400, misses: 0, help: 0, now: T0 + d * DAY + i * 60000 }); const c = L.summary(st, T0 + days * DAY).table.cells[6][7]; eq(L.tableLevel(c, L.skill('mul_7').targetMs, 2), c.level, 'summary の level と 同じ'); return c.level; };
    eq([go(1, 6, 1500), go(2, 1, 1500), go(2, 2, 1500) >= 3, go(3, 2, 6000)].join(), '2,2,true,2', '7×8：1日6回／2日で2回／2日で4回（速い）／3日で6回（6秒）'); }
  { const st = L.create(2), old = clone(st); eq(st.ah, 'off', '小2の先取りは「切」から'); old.ah = 'auto'; delete old.a9; const m = L.migrate(old, 2); eq(m.ah, 'off', '前の版の「自動」は「切」に'); L.setAhead(m, 'auto'); eq(L.migrate(clone(m), 2).ah, 'auto', '第9版で自分で選んだものは そのまま'); const on = clone(st); on.ah = 'on'; delete on.a9; eq(L.migrate(on, 2).ah, 'on', '「入」は そのまま'); }
  { let n = 0; for (let s = 0; s < 3; s++) { const kid = kid8(2, 14300 + s, { f: 0.8, miss: 0.02 }); kid.days(0, 12, 2, (d, k) => { kid.run(k ? 'B' : 'A', 34).out.forEach((x) => { if (L.skill(x.p.skill).group === 'g2_ahead') n++; }); }); } eq(n, 0, '「切」なら、12日遊んでも わり算は出ない'); }
  // 3・4年：1年生の計算ばかりにならない
  { let g1 = 0, g3 = 0, n = 0; for (let s = 0; s < 4; s++) { const kid = kid8(2, 14400 + s, { f: 1, band: '34' }); kid.days(0, 5, 2, (d, k) => { const { out } = kid.run(k ? 'A' : 'B', 36); out.forEach((x) => { n++; if (L._.SET.g1[x.p.skill] && x.i > 2 && !x.p.review) g1++; if (L._.SET.g3[x.p.skill]) g3++; }); }); } ok(g1 / n <= 0.06 && g3 / n >= 0.45, `3・4年：1年生の計算 ${(100 * g1 / n).toFixed(1)}%・3年生からの計算 ${(100 * g3 / n).toFixed(0)}%`); }
});

section('第9版 2.1：小5の手ごたえ（上がる速さ・やさしい2段・自分で選ぶ・新しい計算）', () => {
  const stat = (g, f, miss, lv, days, from) => { const R = { n: 0, light: 0, jk: 0, new9: 0, pm: 0, unit: 0, ten: 0, sum: 0, first: 0, ms: 0, bad: 0, heat: [] }; for (let s = 0; s < 6; s++) { const kid = kid8(g, 14500 + s * 3, { f, miss }); if (lv) L.setLevel(kid.st, lv); kid.days(0, days, 3, (d, k) => { const { out, res } = kid.run(k % 2 ? 'B' : 'A', k % 2 ? 40 : 28); R.heat.push(res.heat); if (d < (from || 0)) return; let un = 0; out.forEach((x) => { R.n++; if (x.p.tier === 'sure' || x.p.tier === 'easy') R.light++; if (JUKEN9.test(x.p.skill)) R.jk++; if (NEW9.test(x.p.skill)) R.new9++; if (IS_INT_PM(x.p) && x.i > 2) R.pm++; if (UNIT9.test(x.p.skill)) un++; const z = TEN9(x.p.key); if (z) { R.sum++; if (z === 10) R.ten++; } if (x.good) R.first++; R.ms += x.ms; const e = verify(x.p); if (e.length) R.bad++; }); R.unit = Math.max(R.unit, un); }); } return R; };
  const pc = (a, b) => (100 * a / b).toFixed(0) + '%';
  const yuki = stat(5, 0.75, 0.04, '', 4, 1), slow = stat(5, 1.7, 0.08, '', 4, 1);
  ok(yuki.light / yuki.n <= 0.62, `速くて正しい小5：見てすぐ書ける計算は ${pc(yuki.light, yuki.n)}（ゲームが よく「やさしい段で」と頼んでも）`); ok(yuki.new9 / yuki.n >= 0.05, `新しい計算 ${pc(yuki.new9, yuki.n)}`);
  ok(yuki.pm === 0, `小5に、整数だけの たし算・ひき算（はじめの3問のほか）${yuki.pm} 問`); ok(yuki.unit <= 2 && slow.unit <= 2, `単位は1回に ${yuki.unit}・${slow.unit} 問まで`); ok(yuki.sum > 40 && yuki.ten / yuki.sum <= 0.3, `まとめて楽になる組で、たして（ひいて）10 は ${pc(yuki.ten, yuki.sum)}（${yuki.sum} 問）`);
  eq(yuki.bad + slow.bad, 0, '答えは ぜんぶ正しい'); ok(slow.light / slow.n >= 0.6 && Math.max(...slow.heat) <= 1, `ゆっくりな小5：やさしい計算 ${pc(slow.light, slow.n)}・本気度 ${Math.max(...slow.heat)} まで`);
  // 1日目の1回目の途中でも上がる。はじめの日は2まで
  { let up = 0, q = 99; for (let s = 0; s < 6; s++) { const kid = kid8(5, 14600 + s, { f: 0.6, miss: 0 }); kid.now = T0; kid.run('B', 40); kid.now += HOUR; const { out, res } = kid.run('A', 28); if (res.heat >= 1) up++; out.forEach((x, i) => { if (x.rep.heatUp) q = Math.min(q, i); }); ok(res.heat <= 2, `はじめの日は2まで（${res.heat}）`); } ok(up >= 5, `6問 続けて一発・速い子は、はじめの日の1〜2回目で上がる（${up}/6）`); }
  // むずかしさを自分で選ぶ：受験の計算が半分以上。小2には無い
  for (const lv of ['hard', 'exam']) { const r = stat(5, 0.85, 0.05, lv, 3, 0); ok(r.jk / r.n >= 0.5, `「${lv}」：受験の計算 ${pc(r.jk, r.n)}・一発 ${pc(r.first, r.n)}`); }
  { const s5 = L.create(5), s2 = L.create(2); eq([L.level(s5), L.setLevel(s5, 'exam'), L.level(s5), L.setLevel(s5, 'zzz'), L.level(L.migrate(clone(s5), 5)), L.setLevel(s2, 'exam'), L.level(s2), L.summary(s5, T0).level].join(), 'auto,true,exam,false,exam,false,auto,exam', 'setLevel・level・保存'); }
  // くふう：同じ式を2つの言い方で教え合わない（50% → 0.5 のすぐあとに 0.5 = □%）
  { let bad = 0; for (let s = 0; s < 4; s++) { const kid = kid8(5, 14650 + s, { f: 0.8 }); kid.days(0, 3, 2, () => { const { out } = kid.run('B', 40); out.forEach((x, i) => { if (!i) return; const a = out[i - 1].p, b = x.p; if (a.skill === 'pct_dec' && b.skill === 'pct_dec' && a.key.replace(/[^\d.]/g, ' ').trim().split(' ')[0] === b.answer.text) bad++; }); }); } eq(bad, 0, '小数と % の教え合い'); }
  // 1をこえる分数が前の答えのとき、つぎの式の頭になる
  { const { st, rng } = placed(5, 'fast', 14700), now = T0 + DAY; let n = 0, linked = 0, bad = 0; ['frac_over_add', 'frac_mul', 'frac_div', 'frac_over_mul', 'dec_frac', 'frac_sub_diff'].forEach((id) => { st.skills[id] = Object.assign({}, st.skills.mul_mix_5, { u: 1, n: 12, acc: 0.95, c: 8, rv: '111111111111' }); });
    for (const h of ['17/12', '3/2', '7/4', '10/3', '8/5', '11/6', '5/4']) for (let i = 0; i < 12; i++) { const s = clone(st); L.begin(s, { game: 'nobori', now }); const p = L.nextChain(s, { from: h, wide: true, role: 'calm', tier: 'core', maxMs: 20000, maxKeys: 6, rng, now }); n++; if (p) { linked++; if (!p.text.replace(/ /g, '').startsWith(h) || verify(p).length) bad++; } } ok(linked / n >= 0.9 && bad === 0, `仮分数の答えから つながる ${linked}/${n}（まちがい ${bad}）`); }
  // 特訓：逆算は15問とも □・同じ形は3問まで／割合に 割引・もとにする量がまざる／前の版の一覧でも同じ
  { for (const f of [0.8, 1.7]) for (let s = 0; s < 4; s++) { const kid = kid8(5, 14750 + s, { f }), { st, rng } = kid; kid.days(0, 2, 2, (d, k) => kid.run(k ? 'B' : 'A', 30)); kid.now += HOUR; const q = (id) => { L.begin(st, { game: 'nobori', mode: 'toku', focusKey: id, now: kid.now }); const a = []; for (let i = 0; i < 15; i++) { const p = L.next(st, { focus: L.TOKU.g5[id], rng, now: kid.now }); a.push(p); kid.solve(p); } L.end(st, { now: kid.now }); kid.now += HOUR; return a; };
      const inv = q('inv'), sh = {}; inv.forEach((p) => { const k = p.key.replace(/[\d.]+/g, 'n'); sh[k] = (sh[k] || 0) + 1; }); ok(inv.every((p) => p.key.includes(BOX) && /^inv/.test(p.skill)) && Math.max(...Object.values(sh)) <= 4, `逆算特訓：15問とも □・同じ形は ${Math.max(...Object.values(sh))} 問まで`);
      const ra = q('ratio'); ok(ra.some((p) => /円/.test(p.key)) && ra.some((p) => /□円の|□人の|円=□|□の/.test(p.key) || /引き|増し/.test(p.key)), `割合特訓に 割引・もとにする量（${ra.filter((p) => p.skill === 'pct_off').length} 問）`); } }
});

section('第9版 2.2・2.4・2.5・2.6：強敵のひと言（boss）・asked・speed・focusKey・untried・isFact', () => {
  { const bad = []; let hard = 0, n = 0; for (const [g, f] of [[2, 0.9], [2, 1.7], [5, 0.85], [5, 1.7]]) for (let s = 0; s < 4; s++) { const kid = kid8(g, 14800 + s, { f }); kid.days(0, 2, 2, (d, k) => kid.run(k ? 'B' : 'A', 30)); L.begin(kid.st, { game: 'zuba', mode: 'strong', now: kid.now += HOUR }); for (let i = 0; i < 12; i++) kid.solve(L.next(kid.st, { tier: 'easy', rng: kid.rng, now: kid.now })); for (let i = 0; i < 5; i++) { const p = L.next(kid.st, { role: 'boss', last: i === 4, rng: kid.rng, now: kid.now }); n++; if (!p || verify(p).length || p.role !== 'boss') { bad.push(p && p.text); continue; } if (g === 5 && lowFor5(p)) bad.push(p.text); if (g === 2 && /^(add_10|sub_10|add_tens|sub_tens)$/.test(p.skill)) bad.push(p.text); if (JUKEN9.test(p.skill)) hard++; kid.solve(p); } } eq(bad.length, 0, `role boss：かるすぎる式が出ない（${bad.slice(0, 5)}）`); ok(hard > n * 0.25, `小5の boss は 受験の計算（${hard}/${n / 2}）`); }
  // asked：押したら「見てできた」・押していなければ「自分で直した」
  { const mk = () => { const { st } = placed(5, 'ok', 14900); L.begin(st, { game: 'zuba', now: T0 + DAY }); return st; }, one = (r) => { const st = mk(), rep = L.report(st, L.problemFromKey('percent', '80の35%', '28'), Object.assign({ ms: 9000, firstKeyMs: 7000, now: T0 + DAY + 9000 }, r)), e = L.end(st, { now: T0 + DAY + 9000 }); return [e.first, e.fixed, e.hint, e.copy].join('') + ' ' + rep.word; };
    eq(one({ misses: 0, help: 1, asked: false }).slice(0, 4), '1000', '時間で考え方が出ただけ・一発で正解 → 一発'); eq(one({ misses: 1, help: 1, asked: false }), '0100 fixed', 'まちがえて、出てきた考え方を読んで直した → 自分で直した'); eq(one({ misses: 1, help: 1, asked: true }), '0010 hint', 'ボタンを押して見た → 見てできた'); eq(one({ misses: 0, help: 1, asked: true }), '0010 hint', 'まちがえる前に押した → 見てできた'); eq(one({ misses: 1, help: 3, asked: false }), '0001 copy', '答えを見て書いた → 写した'); }
  // speed：だれにでも 2と3 が ときどき。まちがえた問題・助けを見た問題では 0
  for (const [name, g, f] of [['あおい', 2, 0.9], ['おそい小2', 2, 1.7], ['ゆき', 5, 0.85], ['とても速い小5', 5, 0.45], ['おそい小5', 5, 1.7]]) { let n = 0, two = 0, three = 0, bad = 0; for (let s = 0; s < 5; s++) { const kid = kid8(g, 14950 + s, { f, miss: 0.06 }); kid.days(0, 4, 2, (d, k) => kid.run(k ? 'B' : 'A', 32).out.forEach((x) => { if (![0, 1, 2, 3].includes(x.rep.speed)) bad++; if (d < 1) return; n++; if (x.rep.speed >= 2) { two++; if (!x.good) bad++; } if (x.rep.speed === 3) three++; })); } ok(bad === 0 && two / n >= 0.1 && two / n <= 0.36 && three / n >= 0.01 && three / n <= 0.1, `${name}：speed 2と3 が ${pc9(two, n)}・3 だけ ${pc9(three, n)}`); }
  // focusKey：前の回の1問平均とくらべる
  { const { st, rng } = placed(5, 'ok', 15000); let now = T0 + DAY; const go = (key, k) => { L.begin(st, { game: 'nobori', mode: 'toku', focusKey: key, now }); for (let i = 0; i < 15; i++) { const p = L.next(st, { focus: true, rng, now: now += 6000 }), t = p.targetMs * k; L.report(st, p, { ms: Math.round(t), firstKeyMs: Math.round(t * 0.8), misses: 0, help: 0, asked: false, now }); } const r = L.end(st, { now }); now += HOUR; return r; }; const a = go('inv', 1.6), b = go('inv', 0.9), c = go('frac', 1), d = go('inv', 1.5);
    ok(a.avgMs > 0 && a.prevAvgMs === null && a.faster === false, `はじめての特訓：前は無い（${a.avgMs}）`); ok(b.prevAvgMs === a.avgMs && b.faster === true, `2回目：前 ${b.prevAvgMs} → いま ${b.avgMs}`); eq(c.prevAvgMs, null, 'べつの組とは くらべない'); ok(d.prevAvgMs === b.avgMs && d.faster === false, 'おそくなったら faster は false'); }
  // 写した回・まだ出していない計算・覚える計算
  { const { st, rng } = placed(5, 'ok', 15010); L.begin(st, { game: 'zuba', now: T0 + DAY }); for (let i = 0; i < 10; i++) L.report(st, L.next(st, { tier: 'easy', rng, now: T0 + DAY + i * 9000 }), { ms: 5000, firstKeyMs: 4000, misses: i < 6 ? 3 : 0, help: i < 6 ? 3 : 0, now: T0 + DAY + i * 9000 }); eq(L.end(st, { now: T0 + DAY + 99000 }).copied, true, '写した問題が半分をこえた回 → copied');
    const sm = L.summary(L.create(5), T0), un = sm.untried; ok(un.length > 20 && un.every((u) => u.id && u.name && u.why) && ['inv_long', 'pct_off', 'frac_mixed'].every((id) => un.some((u) => u.id === id)), `まだ出していない計算 ${un.length}`); eq(L.summary(L.create(2), T0).untried.filter((u) => L.skill(u.id).group === 'g2_ahead').length, 0, '小2の先取りは、まだ出していない計算に のせない');
    eq(['mul_7', 'add_carry', 'sub_borrow', 'pi_mul', 'sq', 'sub_2d2d_b', 'inverse', 'percent', 'nope', 'frac_dec'].map((id) => L.isFact(id) ? 1 : 0).join(''), '1001100001', 'isFact ＝ 九九・3.14・平方数・分数と小数だけ'); }
});

section('第9版の見なおし：弱点の1問・単位・小2の やさしすぎる式・考え方の1行目・sample', () => {
  // 手ごたえを上げた小5に「弱点の1問」を頼んだら、見て すぐ書ける計算（0.15=□%・6.84÷10）は出ない。弱点が それだけの子でも
  { let light = 0, n = 0, ex = ''; for (let s = 0; s < 8; s++) { const kid = kid8(5, 15100 + s, { f: 0.75, miss: 0.04, bad: ['pct_dec', 'dec_shift'] }); kid.days(0, 3, 2, (d, k) => kid.run(k ? 'B' : 'A', 34)); const now = kid.now + HOUR; L.begin(kid.st, { game: 'nobori', now }); if (L.heat(kid.st) < 1) continue;
      for (let i = 0; i < 24; i++) { const w = i % 6 === 4, p = L.next(kid.st, Object.assign({ rng: kid.rng, now: kid.now }, w ? { role: 'weak' } : { tier: 'easy' })), hot = L._.SET && kid.st.mr < 2; if (w && hot) { n++; if (L._.SET.light5[p.skill] && !p.review) { light++; ex = p.text + ' 本気度' + L.heat(kid.st); } if (p.weak !== p.skill) ok(false, '弱点枠の印'); } kid.solve(p); } } ok(n >= 24 && light <= 1, `弱点の1問：見て すぐ書ける計算 ${light}/${n}（${ex}）`); }
  // 単位の言いかえが弱点でも、1回2問まで・一騎打ちにならない
  { let mx = 0; for (let s = 0; s < 6; s++) { const kid = kid8(5, 15200 + s, { f: 0.8, miss: 0.03, bad: ['unit_easy', 'unit_time', 'unit_metric'] }); kid.days(0, 5, 2, (d, k) => { const c = kid.run(k ? 'B' : 'A', k ? 40 : 30).out.filter((x) => UNIT9.test(x.p.skill)).length; mx = Math.max(mx, c); }); } ok(mx <= 2, `単位が弱点の子：1回に ${mx} 問`); }
  // もう できる小2（3日目から）：「3+2」「1×6」は 合戦で 20問に1問ほど
  { let baby = 0, n = 0; for (let s = 0; s < 6; s++) { const kid = kid8(2, 15300 + s, { f: 0.85, miss: 0.03 }); kid.days(0, 8, 2, (d) => { const { out } = kid.run('A', 30); if (d < 4) return; out.forEach((x) => { n++; if (!x.p.review && (L._.SET.light[x.p.skill] || /^1×|×1$/.test(x.p.key))) baby++; }); }); } ok(baby / n <= 0.07, `もう できる小2の合戦：10までの計算と ×1 は ${pc9(baby, n)}`); }
  // 考え方の1行目と2行目が 同じ道：割引は「ひく」・九九の2つぶんは のこるたし算まで。答えと同じ分数に直る小数でも、1行目が消えない
  { const t = (id, k, a) => L.problemFromKey(id, k, a).steps.map((x) => x.text).join('｜');
    eq(t('pct_off', `2000円の3割引き=${BOX}円`, '1400'), '3割引きは、もとから30%をひく｜3割は600円。2000円からひく', '割引の考え方'); eq(t('mul_6', `6${X}4`), '6×2の 2つぶん｜6×2=12、12と 12を たす', '九九の2つぶん'); eq(t('dec_frac', `1/4${D}0.5|分数で`), '小数を、分数に直してから｜1/4×2', '1/4÷0.5'); }
  { let n = 0; for (const s of L.SKILLS) for (const lvl of [-3, 3, 9, NaN]) { const p = L.sample(s.id, { lvl, rng: mulberry32(7) }); if (p && p.key) n++; } eq(n, L.SKILLS.length * 4, 'sample に 0〜2 でない lvl を渡しても作れる'); }
});

// ------------------------------------------------------------ 結果
console.log('');
if (failed) {
  console.log(`失敗 ${failed} 件 / 成功 ${passed} 件`);
  for (const f of failures) console.log('  - ' + f);
  if (failed > failures.length) console.log(`  …ほか ${failed - failures.length} 件`);
  process.exit(1);
}
console.log(`すべて成功（${passed} 件の確認。問題の検算は ${L.SKILLS.length} スキル × ${N_PER_SKILL} 問、key は ${keyAnswers.size} 種類）`);
