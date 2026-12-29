/*
 * ほしのぼり — 出題の組み立て。DOM に依存しない（Node からも require できる）。
 *
 * 決まり（第8版。docs/spec-final2.md 2章・4.4・4.7）：
 *   ・1プレイは、ずっと1本の「くさり」。前の答えが、つぎの式の頭になる（KG.Learn.nextChain の wide）。
 *     つなげられないとき（null）だけ next で仕切り直し、「新しい くさり」になる（item.fresh）。選び直しはしない。
 *   ・何を出すか（弱点・出し直し・きのうの分・約束・受験の計算・本気度）は、ぜんぶエンジンが決める（KG.Learn.begin）。ここは頼みかたの ならびだけ：
 *     はじめの LAUNCH_LEN 問は軽く → つながる計算 → CALM_EVERY 問ごとに じっくり1問（role:'calm'。時計は止まる）→ さいごの10秒と延長は、時計が止まらない手だけ。
 *   ・分かれ道：1回に3回くらい（3回目のプレイから FORK_GAP 問ごと）、2回目は見本に1つ（tune.js の FORK_*。はじめての回は出さない）。じっくり1問の番に置く（考える所を ふやさない）。
 *     ★ 小5の「むずかしい道」は、受験の計算（FORK_OK5）か、見た瞬間には書けない弱点だけ。
 *     ★ 延長にも1つ（FORK_OVER 問とんだあと）。むずかしいほうを決めれば いちばん大きく とぶ、まちがえたら そこで終わり。
 *     「むずかしい みち」＝ 弱点枠の1問（role:'weak'）、「やさしい みち」＝ つながる軽い手。看板どおりに見える組にする（heavyLook。1×7 が「むずかしい」に出ない）。2つとも先に作っておき、選ばなかったほうを取り消す（KG.Learn.discard）。
 *   ・弱点3問・（小5は）受験の5つの型3問が おくれていたら、じっくりの番を弱点枠に替え、時計が WEAK_LATE_MS をすぎたら1問おきに足す（1回が短い子でも、最低3問の約束を守る）。
 *   ・時計を止めた合計が STOP_SOFT_MS をこえたら、重い問題（par.heavy）と じっくりの番を出さない（1プレイの長さを守る。出ている問題は、解き終わるまで止まったまま）。
 *   ・延長：進むほど1段ずつ重く（OVER_TIER・小2は OVER_TIER2）。★ 5〜10問で勝負がつく（tune.js の OVER_SHRINK）。
 *   ・★ 本気度が1以上の小5には、時計の止まらない番（さいごの10秒・長く止めた回）でも 軽い計算だけにしない（flat。頼む上限が 6000ms より低いと、エンジンは「見てすぐ書ける式」しか出せない）。
 *   ・★ 波（brisk ＝ おまかせで、速くて正しい小5の「時計あり」）：重い1問 → 軽い 1〜2問 → 重い1問。軽い番は、前の答えから つながる「すぐ言えると得をする」計算（％・25×・3.14・分数と小数・まとめ算）。
 *     受験の計算を4割に保ち（多すぎれば軽い番をふやす）、くさりが切れる所で きのうの まちがい・弱点を返す。分かれ道は、どちらの道も前の答えから つづける。通分は1回に かならず1問。
 *     むずかしい・受験を えらんだ子、ゆっくりな子、友だち、とっくん・じっくりは、波なし（今までの ならび）。
 *   ・とっくん（toku）：TOKU_N 問。1問目から選んだ計算だけ（focus）。じっくり（jiku）：JIKU_N 問。ふつうの回と同じ ならびで、時計が無い。
 *
 *   var flow = NB.Flow.create({ learn, L: KG.Learn, tune: NB.Tune, rng, now, toku, jiku, run, brisk });     // toku = 選んだ組 { id, skills } か null、jiku = じっくりか、run = 何回目のプレイか、brisk = 波のある ならびで出してよいかを答える関数（game.js の briskAsk。無ければ 波なし）
 *   var item = flow.begin();                 // 待機・結果の画面に出す1問目（この前に KG.Learn.begin）
 *   item = flow.next({ phase:'main'|'spurt'|'over', misses, help, stoppedMs, clockMs, overN });       // 直前の問題の結果を渡して、つぎの1問。問数が決まった回が終わったら null
 *        → 分かれ道の番なら { fork: true, hard: item, easy: item }。選んだら item = flow.choose('hard'|'easy')
 *   flow.end(shown);                         // その回の終わり・やめるとき。使わなかった問題を取り消す（shown ＝ 出ていて答えなかった1問）
 *   item = { p, par, kind:'launch'|'chain'|'step'|'hard'|'over'|'toku', star（星に乗って考える＝時計が止まる）, timed（着地する弧で飛ぶ）, hurry（よけるものを出してよい）, light,
 *            linked（前の答えとつながっている）, fresh（新しい くさりの はじめ）, pos, len, no（何問目か。0 から）, preview:[つぎの item], ahead（はじめて会う先取りの計算） }
 *
 * つぎの1問（予告と、足場の絵のため）は、1つだけ先に作っておく。場面が変わった・2回まちがえた ときは取り消して作り直す（KG.Learn.discard）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});

  function create(o) {
    var L = o.L, st = o.learn, T = o.tune, rng = o.rng || Math.random;
    var clock = o.now || function () { return Date.now(); };
    var g5 = st.grade >= 5, keys = g5 ? T.MAX_KEYS.g5 : T.MAX_KEYS.g2, ff = g5 ? T.FORK_FIRST.g5 : T.FORK_FIRST.g2, fg = g5 ? T.FORK_GAP.g5 : T.FORK_GAP.g2;
    var toku = o.toku || null, jiku = !!o.jiku && !toku, run = o.run || 1, brisk = o.brisk || null;
    var made = 0, from = null;             // 作った数・つぎの式の頭になる答え
    var ahead = null;                      // 先に作った1問（か、分かれ道）
    var calmAt = 0, forkAt = 0, forks = 0, overForked = false, forkT = 0, hvRun = 0, hvWas = 0, peak = false, peakWas = false, tight = 0, tightWas = 0, named = 0, endN = 0;            // つぎの じっくり1問・分かれ道の番号／延長の分かれ道を もう出したか／重い式が いくつ続いているか／波：いまの式が重いか（つぎは軽い番）・考える式（WAVE_SNAP より重い）が いくつ続いているか・名指しした数・3.14と平方数を名指しした数
    var badRun = 0, phase = 'main', stopped = 0, overN = 0, clockAt = 0, lateAt = 0;
    var sk = {};                           // この回に出した数（計算ごと）
    var known = {};                        // もう会ったことのある計算（先取りに はじめて会ったかを見る）
    var counts = { linked: 0, fresh: 0, calm: 0, weak: 0, review: 0, morning: 0, must: 0, discard: 0, toku: 0, breath: 0, heavySkip: 0, fork: 0, hard: 0, juken: 0, tsu: 0 };

    function ri(a, b) { return a + Math.floor(rng() * (b - a + 1)); }
    function drop(p) { if (p && L.discard(st, p)) counts.discard++; }
    function ask(x) { x.now = clock(); if (o.rng) x.rng = o.rng; return x; }

    // flat ＝ 重くても 星に乗せない（時計は、ふだんの時間をすぎるまで動く。もう長く止めた回・さいごの10秒の、本気度1以上の小5）
    function wrap(p, kind, linked, flat) {
      var par = L.par(st, p), star = kind !== 'over' && !flat && (kind === 'step' || kind === 'hard' || !!par.heavy);
      return {
        p: p, par: par, kind: kind, star: star || kind === 'toku',
        timed: !star && kind !== 'toku' && kind !== 'over',
        // 急かしてよい問題（よけるもの）：急かさない種類・重い問題・出し直し・弱点は のぞく（2.4）
        hurry: !star && kind === 'chain' && !par.calm && !par.heavy && !p.review && !p.weak,
        light: !!(p.chain && (p.chain.bridge || p.chain.light)),
        linked: !!linked, fresh: !linked && made > 0, pos: 0, len: 1, no: made, preview: [],
        ahead: !g5 && st.band !== '34' && T.AHEAD_SKILLS.indexOf(p.skill) >= 0 && !known[p.skill],
      };
    }

    // つなげて1問。だめなら新しいくさり。時計が止まらない場面では、重い問題をさける
    function pull(kind, chainAsk, freshAsk, noHeavy, flat) {
      var p = from != null ? L.nextChain(st, ask(Object.assign({ from: from, wide: true }, chainAsk))) : null, linked = !!p;
      if (p && noHeavy && L.par(st, p).heavy) {
        // その子には重い手だった：もっと軽い手で、1度だけ つなぎなおす。それでも重ければ くさりを切る
        drop(p); counts.heavySkip++;
        p = L.nextChain(st, ask(Object.assign({ from: from, wide: true }, chainAsk, { maxMs: (chainAsk.maxMs || 5000) * 0.6 })));
        if (p && L.par(st, p).heavy) { drop(p); p = null; }
        linked = !!p;
      }
      if (!p) p = L.next(st, ask(noHeavy ? { role: 'rush', maxKeys: keys.dash } : freshAsk));
      return wrap(p, kind, linked, flat);
    }
    // 本気度1以上の小5：時計を止めずに、手ごたえのある手も まぜる（前は ここが ぜんぶ「見てすぐ書ける式」になっていた）
    function flat() { return pull('chain', { tier: 'easy', maxMs: T.CHAIN_MAX_MS.main, maxKeys: keys.main }, { tier: 'easy' }, false, true); }
    function easy() { return pull('chain', { tier: 'easy', maxMs: T.CHAIN_MAX_MS.main, maxKeys: keys.main }, { tier: 'easy' }); }

    // 看板の「むずかしい・やさしい」が、子どもの目に そのとおりに見えるか。小5は 重さ（par.std）。小2は、九九の段・くり上がり・けた数で見る（九九は どの段も std が同じなので、1×7 が「むずかしい」に出てしまう）
    function heavyLook(it) {
      if (g5) return it.par.std / 1000 + (/^frac_/.test(it.p.skill) ? 0.5 : 0);
      var m = /^(\d+)([^\d])(\d+)$/.exec(it.p.key), a, b, lo, hi, op;
      if (!m) { m = it.p.key.match(/\d+/g) || []; return /□/.test(it.p.key) ? (/×/.test(it.p.key) || m.some(function (x) { return +x > 20; }) ? 2.4 : 1.4) : 2.3; }
      a = +m[1]; b = +m[3]; op = m[2]; lo = Math.min(a, b); hi = Math.max(a, b);
      if (op === '×') return hi >= 10 ? 3 : lo === 1 ? 0.5 : lo === 2 || a === 5 || b === 5 ? 1.2 : lo >= 6 ? 2.6 : hi >= 6 ? 2.1 : 1.7;
      if (op === '÷') return 2.6;
      if (op === '+') return hi < 10 ? (a + b <= 10 ? 0.9 : 1.7) : hi >= 100 ? 1.8 : lo < 10 ? (a % 10 + b % 10 >= 10 ? 2.3 : 1.3) : a % 10 + b % 10 >= 10 || a + b > 100 ? 3 : lo % 10 && hi % 10 ? 2.2 : 1.5;
      return a <= 10 ? 0.9 : b < 10 ? (a % 10 < b ? (a < 20 ? 1.9 : 2.5) : 1.2) : a % 10 < b % 10 ? 3 : a > 100 ? 2.4 : b % 10 ? 2.1 : 1.4;
    }
    // 小5：受験の計算の名前が付いていても、ひと目で むずかしく見えない式（48÷□=12・30−3×3・400の80%・75×4・102×5・3/10×2）。「×3 むずかしい道」には出さない
    function plain5(p) {
      var k = String(p.key).split('|')[0].replace(/\s/g, ''), m;
      if (/^(□[×÷+−]\d+|\d+[×÷+−]□)=\d+$/.test(k)) return true;
      if (p.skill === 'mixed_ops') return k.indexOf('(') < 0;
      if (/^(frac_mul_int|ratio|dec_sub|dec_add)$/.test(p.skill)) return true;
      if ((m = /^3\.14×(\d+)$/.exec(k))) return +m[1] < 6;
      if ((m = /^\d+の(\d+)%$/.exec(k))) return +m[1] % 10 === 0 || +m[1] === 5 || +m[1] === 25;
      if ((m = /^(\d+)×(\d+)$/.exec(k))) return Math.min(+m[1], +m[2]) < 6 || (+m[1] === 8 || +m[2] === 8) && (+m[1] % 25 === 0 || +m[2] % 25 === 0);
      return false;
    }
    // 「むずかしい道」の看板に合うか：見た目が軽くない。小5は そのうえで、受験の計算か 弱点
    function hardOk(it) { return heavyLook(it) >= (g5 ? T.FORK_HARD_MIN.g5 : T.FORK_HARD_MIN.g2) && (!g5 || !plain5(it.p)) && (!g5 || T.FORK_OK5.indexOf(it.p.skill) >= 0 || (!!it.p.weak && heavyLook(it) >= T.FORK_HARD_MIN.g5 + 0.8)); }
    function keen() { return g5 && !!L.heat && L.heat(st) >= 1; }
    // ★ 波（おまかせで、速くて正しい小5。wave が真のときだけ）：重い1問 → 軽い1〜2問 → 重い1問。考える式は 3つ続けない。くさりは なるべく切らない
    //   （ぜんぶ重くしたら、1回が 39問 → 15問・つながりが 85% → 65% に へっていた。早く正確に計算する力には、量とテンポも要る）
    //   頼むたびに「合わなければ取り消して、その手をさけて頼みなおす」ので、数は少なく おさえてある
    function wave() { return !!brisk && !toku && !jiku && keen() && brisk(); }
    // つぎは軽い番か：重い式のすぐあと・考える式が 2つ続いた・受験の計算が もう WAVE_SHARE より多い（弱点の出し直しで重い式が かさなった回）
    function ebb() { return peak || tight > 1 || counts.juken > T.WAVE_SHARE * (made + 1) + T.WAVE_MORE; }
    function lite(it) { return it.par.std <= T.QUICK_MS && !it.par.heavy; }
    function many(p) { return (sk[p.skill] | 0) >= T.WAVE_SAME; }                        // 同じ計算は 1回に2問まで（割合ばかり 5問 ならんだ）
    // 答えから つぎが つづくか：3.14×7＝21.98・17×17＝289 からは つづかない。分数は 1/2 3/4 2/5 5/6 くらいまで（17/12 からは、分数の重い手しか無い）
    function ends(p) { return p.skill === 'pi_mul' || p.skill === 'sq'; }
    function smooth(p) { var m = /^(\d+)\/(\d+)$/.exec(p.answer.text); return !m || (+m[1] < +m[2] && /^(2|3|4|5|6|10)$/.test(m[2])); }
    // 軽い1問。turn 0 ＝ 受験の軽い計算（200の15%・25×48・比。受験の計算が WAVE_SHARE に足りないとき）→ 1 ＝ 見てすぐ書ける式 → 2 ＝ 軽ければ なんでも。どれも つながらなければ、T.WAVE_QUICK の計算から 新しい くさり
    function light(kind, k) {
      var p, no = [], i, it, turn = kind === 'over' || tight > 1 || counts.juken >= T.WAVE_SHARE * (made + 1) ? 1 : 0;
      for (i = 0; from != null && turn < 3 && i < 8; i++) {
        p = L.nextChain(st, ask({ from: from, wide: true, tier: turn === 1 ? 'sure' : 'easy', maxMs: turn ? T.QUICK_MS : T.WAVE_VALUE_MS, maxKeys: k, avoid: no.slice() }));
        if (!p || no.length > (turn ? 1 : 2)) {
          if (p) drop(p);
          if (!turn && phase === 'main' && counts.juken < T.WAVE_SHARE * (made + 1) - T.WAVE_CUT) break;      // 受験の計算が ずいぶん足りない：くさりを切ってでも 出す
          turn++; no = []; continue;
        }
        it = wrap(p, kind, true, true);
        if (turn ? lite(it) && (turn > 1 || p.review || it.par.std <= T.WAVE_SNAP && (p.skill !== 'dec_shift' && !many(p) || no.length > 0)) : it.par.std <= T.WAVE_VALUE_MS && T.WAVE_VALUE.indexOf(p.skill) >= 0 && !many(p)) return it;
        no.push(p.key); drop(p);
      }
      // くさりが切れる所で、きのうの まちがい・弱点を返す（べつの所で また切らなくてすむように）
      if (from != null) { it = wrap(L.next(st, ask({ tier: 'easy', maxKeys: k })), kind, false, true); if ((it.p.review || it.p.weak) && it.par.std <= T.WAVE_VALUE_MS) return it; drop(it.p); }
      for (i = 0; i < 5; i++) {
        it = wrap(L.next(st, ask({ tier: 'easy', skill: T.WAVE_QUICK[(run * 3 + named + i * 4) % T.WAVE_QUICK.length] })), kind, false, true);
        if (lite(it) && (smooth(it.p) && !ends(it.p) || endN < 1 && i < 2)) { named++; if (ends(it.p)) endN++; return it; }
        drop(it.p);
      }
      return wrap(L.next(st, ask({ role: 'rush', maxKeys: 4 })), kind, false, true);
    }
    // 重い1問：つながる受験の計算で、答えから つぎが つづくもの（出し直しは そのまま出す）。top ＝ 重さの上限
    function swell(kind, flatly, tier, ms, k, top) {
      var no = [], it, p, i, low = tier === 'core' ? T.WAVE_SNAP : 0;      // 重い番に、見てすぐ書ける式は出さない
      // 通分は、1回に かならず1問：つながる数なら はやめに。なければ WAVE_TSU_AT 問をすぎてから 新しい くさりで
      for (i = 0; kind !== 'over' && counts.tsu < 1 && made >= T.WAVE_TSU_AT && i < 4; i++) {
        it = wrap(L.next(st, ask({ tier: 'core', skill: T.WAVE_TSU[(run + i) % 2], avoid: no.slice() })), kind, false, flatly);
        if (tsu(it.p) && (i > 2 || smooth(it.p))) return it;
        no.push(it.p.key); drop(it.p);
      }
      no = [];
      for (i = 0; from != null && i < 4; i++) {
        p = L.nextChain(st, ask({ from: from, wide: true, tier: tier, maxMs: ms, maxKeys: k, avoid: no.slice() }));
        if (!p) break;
        it = wrap(p, kind, true, flatly);
        if (it.par.std <= top && (p.review || it.par.std > low && (i > 2 || smooth(p) && !many(p) || counts.tsu < 1 && tsu(p)))) return it;
        no.push(p.key); drop(p);
      }
      for (i = 0; ; i++) { it = wrap(L.next(st, ask({ tier: tier, maxKeys: k })), kind, false, flatly); if (i > 2 || it.par.std <= top && (it.p.review || it.par.std > low)) return it; drop(it.p); }
    }
    function tsu(p) { return T.WAVE_TSU.indexOf(p.skill) >= 0; }
    // 重い式のあとの1問：つなげられれば つなげる。だめなら T.QUICK5 の計算を名指しで（どれも だめなら、とどめ用の即答）
    function quickie() {
      var p = from != null ? L.nextChain(st, ask({ from: from, wide: true, tier: 'easy', maxMs: T.QUICK_MS, maxKeys: keys.main })) : null, linked = !!p, k3;
      if (p && L.par(st, p).std > T.QUICK_MS) { drop(p); p = null; linked = false; }
      for (k3 = 0; !p && k3 < 3; k3++) { p = L.next(st, ask({ tier: 'easy', skill: T.QUICK5[(run * 3 + made + k3 * 5) % T.QUICK5.length] })); if (L.par(st, p).std > T.QUICK_MS) { drop(p); p = null; } }
      return wrap(p || L.next(st, ask({ role: 'rush', maxKeys: 4 })), 'chain', linked, true);
    }
    // 分かれ道を置いてよいか
    function forkNow() { return !toku && phase === 'main' && run >= T.FORK_FROM && made >= forkAt && (run > T.FORK_FROM || forks < 1) && forks < T.FORK_MAX && (!forks || clock() - forkT >= T.FORK_MIN_MS) && !(jiku && made > T.JIKU_N - 4) && badRun === 0; }

    // 延長の中の分かれ道：1回に1つ、FORK_OVER 問とんだあと（3回目のプレイから。じっくり・とっくんには 延長が無い）
    function overForkNow() { return run > T.FORK_FROM && !overForked && overN >= T.FORK_OVER - 1 && badRun === 0; }
    // ★ 波の子の分かれ道は、どちらの道も 前の答えから つづける（「むずかしい道」を えらぶたびに くさりが切れていた）。つながる むずかしい手が無ければ null（弱点の1問から 新しい くさり）
    function joinHard() {
      var no = [], i, p, it;
      for (i = 0; from != null && i < 5; i++) {
        p = L.nextChain(st, ask(Object.assign({ from: from, wide: true, avoid: no.slice() }, i < 2 ? { role: 'weak' } : i < 4 ? { role: 'calm' } : { tier: 'hard' })));
        if (!p) { if (i > 3) break; i = i < 2 ? 1 : 3; continue; }
        it = wrap(p, 'hard', true);
        if (hardOk(it) && !/^(\d{1,2}÷0\.\d|[2-5]×3\.14)$/.test(String(p.key).split('|')[0].replace(/\s/g, ''))) return it;      // 5÷0.5・4×3.14 は、つながっていても「むずかしい道」に見えない
        no.push(p.key); drop(p);
      }
      return null;
    }
    // やさしいほうも同じ数から。頭に 0 をつけて頼む（同じ文字の数から続けて頼むと、エンジンは「頼みなおし」とみて、先に作った むずかしいほうを取り消す）。分数からは つなげず、すぐ書ける1問
    function joinEasy(h) {
      var p = /\//.test(from) ? null : L.nextChain(st, ask({ from: '0' + from, wide: true, tier: 'easy', maxMs: Math.min(T.QUICK_MS, h.par.std * 0.8), maxKeys: keys.main })), it;
      if (p) { it = wrap(p, 'chain', true, true); if (lite(it) && heavyLook(it) < heavyLook(h) * 0.9 && !(cur && cur.p && cur.p.chain && cur.p.chain.from === p.answer.text)) return it; drop(p); }      // 420÷1.5＝280 の すぐあとに 280×1.5 は出さない
      return wrap(L.next(st, ask({ role: 'rush', maxKeys: 4 })), 'chain', false, true);
    }
    // 分かれ道を1つ作る。over ＝ 延長の中の1つ（★ さいごの かけ：むずかしい みちを えらんで まちがえたら、そこで終わり。決めれば いちばん大きく とぶ）
    function makeFork(over) {
      // むずかしいほう（つながっていない1問として先に作る）→ やさしいほう（つながる手）
      //   やさしいほうが重く見えたら（弱点が まだ無い子の「5×3」と「6×4」など）、もっと軽い手を頼みなおす。看板と中身を合わせる
      var h = wave() ? joinHard() : null, e, k2;
      if (!h) h = wrap(L.next(st, ask({ role: 'weak' })), 'hard', false);
      // 弱点が「1×7」や「□＋2＝10」だと、「むずかしい みち」の看板に見えない：もう一度 弱点を、それでも軽ければ じっくりの1問を頼む
      var named = g5 ? T.FORK_NAMED.g5 : T.FORK_NAMED.g2;
      for (k2 = 0; k2 < 10 && !hardOk(h); k2++) { drop(h.p); h = wrap(L.next(st, ask(k2 < 1 ? { role: 'weak' } : k2 < 3 ? { role: 'calm' } : { tier: g5 ? 'core' : 'easy', skill: named[(run + forks + k2) % named.length] })), 'hard', false); }
      e = h.linked ? joinEasy(h) : easy();
      for (k2 = 0; k2 < 4 && !h.linked && (e.star || heavyLook(e) >= heavyLook(h) * 0.9); k2++) {
        drop(e.p);
        e = k2 < 2 ? pull('chain', { tier: 'sure', maxMs: Math.max(1500, Math.min(3600, h.par.std * 0.8)), maxKeys: keys.main }, { tier: 'sure' }, true) : wrap(L.next(st, ask(k2 === 2 ? { tier: 'sure' } : { tier: 'sure', maxKeys: 1 })), 'chain', false);
      }
      if (over) { e.kind = 'over'; e.star = e.timed = e.hurry = false; overForked = true; }
      // 看板に合う式が どうしても無い（まだ何も開いていない子）：分かれ道は出さず、ふつうの1問
      if (!hardOk(h)) { drop(h.p); forkAt = made + 4; return note(e); }
      forks++; counts.fork++;
      forkAt = made + ri(fg[0], fg[1]);
      calmAt = made + T.CALM_EVERY;
      return { fork: true, over: !!over, hard: h, easy: e, preview: [], from: from, no: made };
    }

    function make() {
      // もう長く止めた回：重い問題は休み。ただし、弱点3問と（小5は）受験の5つの型3問が まだなら、先に それを出す（1回に最低3問の約束）
      var it, p, tired = stopped >= T.STOP_SOFT_MS && (stopped >= (g5 && !keen() ? T.STOP_HARD0_MS : T.STOP_HARD_MS) || (counts.weak >= 3 && (!g5 || counts.must >= 3)));
      if (toku) {
        if (made >= T.TOKU_N) return null;
        p = from != null ? L.nextChain(st, ask({ from: from, wide: true, focus: toku.skills })) : null;
        it = wrap(p || L.next(st, ask({ focus: toku.skills })), 'toku', !!p);
        it.len = T.TOKU_N; it.pos = made;
        if (it.p.focus || toku.skills.indexOf(it.p.skill) >= 0) counts.toku++;
      } else if (jiku && made >= T.JIKU_N) {
        return null;
      } else if (phase === 'over' && overForkNow() && !(wave() && (peak || tight > 1))) {
        return makeFork(true);
      } else if (phase === 'over' && wave() && (peak || tight > 1)) {      // 延長では、軽い式を2つ ならべない（28×0.5・70%→0.7 の行列にしない）
        it = light('over', keys.over);
      } else if (phase === 'over') {
        // 延長：時計が止まらない手だけ。小5は、進むほど1段ずつ重くなる
        var k = (wave() ? T.OVER_TIERW : g5 ? T.OVER_TIER : T.OVER_TIER2).filter(function (q) { return overN >= q.n; }).pop();
        it = wave() ? swell('over', false, k.tier, k.ms, keys.over, overN < 3 ? k.ms * T.OVER_SOFT : T.WAVE_TOP) : pull('over', { tier: k.tier, maxMs: k.ms, maxKeys: keys.over }, { tier: k.tier, maxKeys: keys.over }, !g5);
        // はじめの3問は 重すぎる式にしない（まず 軽い手で つなぎなおす → だめなら 仕切り直し → 即答）
        for (var kx = 0; g5 && !wave() && overN < 3 && kx < 5 && it.par.std > k.ms * T.OVER_SOFT; kx++) {
          drop(it.p); p = kx < 1 && from != null ? L.nextChain(st, ask({ from: from, wide: true, tier: 'easy', maxMs: T.QUICK_MS, maxKeys: keys.over })) : null;
          it = wrap(p || L.next(st, ask(kx < 4 ? { tier: 'easy', maxKeys: keys.over } : { role: 'rush', maxKeys: 3 })), 'over', !!p);
        }
      } else if (badRun >= 2) {
        // 2問つづけて つまずいた：エンジンの「ひと息」にまかせる（くさりは切れる）
        counts.breath++;
        it = wrap(L.next(st, ask({ tier: 'easy' })), 'chain', false);
      } else if (phase === 'spurt') {
        it = wave() ? (ebb() ? light('chain', keys.dash) : swell('chain', true, 'core', T.CHAIN_MAX_MS.main, keys.main, T.WAVE_TOP)) : keen() ? flat() : pull('chain', { tier: 'easy', maxMs: T.CHAIN_MAX_MS.spurt, maxKeys: keys.dash }, null, true);
      } else if (made < T.LAUNCH_LEN) {
        it = pull('launch', { tier: 'sure', maxMs: T.CHAIN_MAX_MS.launch, maxKeys: keys.chain }, { role: 'rush', maxKeys: keys.dash }, true);
        it.pos = made; it.len = T.LAUNCH_LEN;
      } else if (forkNow() && !(wave() && tight > 1)) {
        return makeFork(false);
      } else if (wave() && ebb()) {
        it = light('chain', keys.main);
      } else if (g5 && hvRun >= T.HEAVY_RUN) {
        // 重い式のつぎは、すぐ書けるが 子どもっぽくない1問（3.14・平方数・25×・約分…）。重い → 軽い の波にする
        //   （17/15 のような答えからは 分数の重い手しか続かず、1問 15〜20秒が 4つ並んで、1回が 12問に へっていた）
        it = quickie();
      } else if (!tired && (made >= calmAt || (counts.weak < 3 && lateWeak()))) {
        // じっくりの番：弱点が おくれているときだけ、弱点枠にする（1回に最低3問の約束。エンジンの保険は問題数で数えるので、1回が短い子だと間に合わない）
        var rl = counts.weak < (made < 9 ? 1 : made < 15 ? 2 : 3) || lateWeak() && counts.weak < 3 ? 'weak' : 'calm';
        it = pull('step', { role: rl }, { role: rl });
        counts.calm++; lateAt = made + 2;
        calmAt = made + T.CALM_EVERY;
      } else if (g5 && !wave() && counts.must < 3 && made >= lateAt && made > T.LAUNCH_LEN && (tired || counts.weak >= 3 && lateWeak())) {
        // 受験の5つの型だけ足りない：その中の軽いもの（約分・3.14・1/2＋1/4・まとめ算）を名指しする。時計を長く止めない
        it = wrap(L.next(st, ask({ tier: 'easy', skill: T.MUST_LIGHT[(run + made) % T.MUST_LIGHT.length] })), 'chain', false);
        lateAt = made + 2;
      } else if (tired) {
        // もう長く止めた回：重い手が入らない頼みかたで（maxMs が 6000 未満なら、エンジンが上限を守る）
        it = wave() ? swell('chain', true, 'core', T.CHAIN_MAX_MS.main, keys.main, T.WAVE_TOP) : keen() ? flat() : pull('chain', { tier: 'easy', maxMs: T.CHAIN_MAX_MS.tired, maxKeys: keys.main }, null, true);
      } else it = wave() ? swell('chain', false, 'core', T.CHAIN_MAX_MS.main, keys.main, T.WAVE_TOP) : easy();
      return note(it);
    }
    // 弱点3問（小5は 受験の5つの型も3問）に まだ足りないか／足りないまま この回の後半に入ったか（1問おきに足す）
    function short3() { return counts.weak < 3 || (g5 && counts.must < 3); }
    function lateWeak() { return short3() && made >= lateAt && made > T.LAUNCH_LEN && (jiku ? made >= T.WEAK_LATE_N : clockAt >= (g5 ? T.WEAK_LATE_MS5 : T.WEAK_LATE_MS)); }
    // 出すと決まった1問を数える（番号・つぎの頭・じっくりの間かく）
    function note(it) {
      if (it.linked) counts.linked++; else if (made > 0) counts.fresh++;
      if (it.p.weak) counts.weak++;
      if (T.MUST5.indexOf(it.p.skill) >= 0) counts.must++;
      if (T.FORK_OK5.indexOf(it.p.skill) >= 0) counts.juken++;
      if (tsu(it.p)) counts.tsu++;
      sk[it.p.skill] = (sk[it.p.skill] | 0) + 1;
      if (it.p.review) { counts.review++; if (it.p.review.morning) counts.morning++; }
      hvWas = hvRun; hvRun = it.par.std >= T.HEAVY_STD ? hvRun + 1 : 0;
      peakWas = peak; peak = it.par.std > T.QUICK_MS;
      tightWas = tight; tight = it.par.std > T.WAVE_SNAP ? tight + 1 : 0;
      it.no = made++;
      from = it.p.answer.type === 'rem' ? null : it.p.answer.text;
      if (it.star && it.kind === 'chain') calmAt = Math.max(calmAt, made + Math.floor(T.CALM_EVERY / 2));      // エンジンが重い弱点を出したすぐあとに、もう1問 じっくりを重ねない
      return it;
    }
    // 先に作ったものを なかったことにする（番号も頭も もどす）
    function undo(it, head) {
      if (it.fork) { drop(it.easy.p); drop(it.hard.p); forks--; counts.fork--; forkAt = made; if (it.over) overForked = false; from = head; return; }
      drop(it.p);
      made--; hvRun = hvWas; peak = peakWas; tight = tightWas;
      from = head;
      if (it.p.weak) counts.weak--;
      if (T.MUST5.indexOf(it.p.skill) >= 0) counts.must--;
      if (T.FORK_OK5.indexOf(it.p.skill) >= 0) counts.juken--;
      if (tsu(it.p)) counts.tsu--;
      sk[it.p.skill]--;
      if (it.p.review) { counts.review--; if (it.p.review.morning) counts.morning--; }
      if (it.kind === 'step') { calmAt = made; counts.calm--; }
      if (it.linked) counts.linked--; else counts.fresh--;
    }

    function answerOf(it) { return it.p.answer.type === 'rem' ? null : it.p.answer.text; }
    var cur = null;
    function peekNext() {
      ahead = make();
      cur.preview = ahead && ahead.linked ? [ahead] : [];
      cur.next = ahead;
    }

    return {
      counts: counts,

      begin: function () {
        made = 0; from = null; ahead = null; badRun = 0; phase = 'main'; stopped = 0; overN = 0; known = {}; forks = 0; overForked = false; clockAt = 0; lateAt = 0; hvRun = hvWas = tight = tightWas = named = endN = 0; peak = peakWas = false; sk = {};
        calmAt = T.LAUNCH_LEN + T.CALM_FIRST; forkAt = run > T.FORK_FROM ? ri(ff[0], ff[1]) : ff[0];
        try { L.summary(st, clock()).skills.forEach(function (s) { if (s.n > 0) known[s.id] = 1; }); } catch (e) { /* 無くても出せる */ }
        if (toku) cur = make();
        else {
          var p1 = L.next(st, ask({ role: 'first' })), k1;
          // 「もう1回」の入口なので、すぐ打てる軽いものに（■ 前は 10/12 の約分や 910＋70 が出て、もう1回の前に 宿題の顔をしていた）
          for (k1 = 0; k1 < 3 && (p1.answer.type === 'frac' || p1.answer.keys.length > T.FIRST_KEYS || L.par(st, p1).heavy || L.par(st, p1).std > T.FIRST_MAX_MS); k1++) { drop(p1); p1 = L.next(st, ask(k1 < 2 ? { role: 'rush', maxKeys: 2 } : { tier: 'sure', maxKeys: 2 })); }
          cur = wrap(p1, 'launch', false); cur.len = T.LAUNCH_LEN; note(cur); }
        cur.fresh = false;
        peekNext();
        return cur;
      },

      setToku: function (g) { toku = g || null; },
      setJiku: function (on) { jiku = !!on && !toku; },         // 1問目が出ている間に、時計あり ⇔ じっくり を選びなおした（出ている問題は そのまま）
      len: function () { return toku ? T.TOKU_N : jiku ? T.JIKU_N : 0; },

      next: function (info) {
        info = info || {};
        var was = cur, bad = info.misses > 0 || info.help >= 2, ph = info.phase || 'main';
        badRun = bad ? badRun + 1 : 0;
        stopped = info.stoppedMs || 0;
        overN = info.overN || 0;
        clockAt = info.clockMs || 0;
        known[was.p.skill] = 1;
        // 先に作った1問が、いまの場面に合わなければ作り直す
        if (ahead && (ph !== phase || (badRun >= 2 && !toku) || (!toku && ph !== 'main' && (ahead.fork && !ahead.over || ahead.star)))) { undo(ahead, answerOf(was)); ahead = null; }
        phase = ph;
        cur = ahead || make();
        ahead = null;
        if (!cur || cur.fork) return cur;
        peekNext();
        return cur;
      },

      // 分かれ道で選んだ（kind ＝ 'hard' か 'easy'）。選ばなかったほうは取り消す
      choose: function (kind) {
        var f = cur;
        if (!f || !f.fork) return null;
        if (kind === 'hard') { drop(f.easy.p); cur = f.hard; counts.hard++; } else { drop(f.hard.p); cur = f.easy; }
        forkT = clock();
        note(cur);
        peekNext();
        return cur;
      },

      end: function (shown) {
        if (ahead) { if (ahead.fork) { drop(ahead.easy.p); drop(ahead.hard.p); } else drop(ahead.p); ahead = null; }
        if (cur && cur.fork) { drop(cur.easy.p); drop(cur.hard.p); cur = null; }
        else if (shown && shown.p) drop(shown.p);
      },

      // 目安の時間は解くたびに変わるので、出す直前に計算し直す（重いかどうかは、作ったときのまま。絵と時計がくいちがわない）
      refresh: function (it) { it.par = L.par(st, it.p); return it; },
    };
  }

  NB.Flow = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Flow;
})();
