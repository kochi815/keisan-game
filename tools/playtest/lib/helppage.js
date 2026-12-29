'use strict';
/*
 * KG.Help（助けの段）と KG.Naoshi（なおし）を単体で動かす、検査用の1ページ。
 * tools/check-platform.js（ONLY=help,naoshi）と selftest.js（--only help）が、サーバの /__help.html として配る（リポジトリにはページを置かない）。
 *
 * ゲーム側の組み込みの見本でもある：下の onKey / tick は、KG.Help の作者がすすめる呼び方そのもの。
 *
 * URL の指定：
 *   grade=2|5          学年（文とテンキー）          side=left      テンキーを左に
 *   panel=zuba|nobori  式のパネルの大きさ（2本のゲームと同じ寸法）   root=1  助けの行を、式の要素の外（パネルの下の台）に置く
 *   set=<名前>         問題の組（下の SETS）。set=learn なら KG.Learn の出題       n=6  1回の問題数      seed=1
 *   usual=3000         本人のふだんの時間（省略すると KG.Learn.par か、問題の目安）
 *   auto=0 / button=0  help.opts                    keep=0         まちがえたとき、合っていた字も消す
 *   toku=1             とっくん（help.opts({ toku: true })）   stop=<文言>    ヒントのボタンに添える「時計 ストップ」（1 なら学年の言葉で。控えは G.profile.settings.helpStop）
 *   blind=1            「本番」：KG.Judge { blind: true }・KG.Pad の「けす」「決定」・最後に見くらべ（ゲームへの組み込みの見本。下の onBlind）
 *   fork=<n>           n 問ごとに分かれ道（state().fork。雲を2つ出して、押したほうを events の fork に積む。ボットの確認用）
 *   nostep=1           problem.step・steps を外す          old=1          KG.Help を使わない（いまのゲームと同じ assistAt / revealAt のやり方）
 *   still=1            待機の間（help.opts({ still: true })）。HP.help.opts({ still: false }) で遊びはじめ        first=0  1問目の扱い（15 秒）を切る
 *   echo=0             直した式（help.echo）を出さない（ふだんは、まちがえて直した・写した問題のあとに出す）
 *   skip=1             KG.Naoshi.collect({ skipFixed: true })（grade=2 では はじめから）            scene=1  なおしを、ゲームの場面の上で（open({ scene: true })）
 *   fast=<倍>          help の時計だけを速く進める（段の進み方を短い時間で見るため）
 */

function pageMain() {
  /* global KG */
  var q = new URLSearchParams(location.search);
  var $ = function (id) { return document.getElementById(id); };
  var grade = Number(q.get('grade') || 5), side = q.get('side') === 'left' ? 'left' : 'right';
  var n = function (v) { return { t: 'n', v: String(v) }; }, op = function (v) { return { t: 'op', v: v }; }, f = function (a, b) { return { t: 'f', n: String(a), d: String(b) }; };
  var x = function (v) { return { t: 'x', v: v }; }, b = { t: 'b' };
  function P(key, parts, keys, more) {
    var i = keys.indexOf('/');
    return Object.assign({
      key: key, skill: 'demo', text: key, parts: parts, symbols: [], note: '', hint: '', targetMs: 3000, recall: false, tier: 'core', review: null, chain: null,
      answer: { type: i > 0 ? 'frac' : 'int', keys: keys, text: i > 0 ? keys.slice(i + 1).join('') + '/' + keys.slice(0, i).join('') : keys.join(''), unit: '' },
      step: null, why: '',
    }, more);
  }
  var S = function (text, parts) { return parts ? { text: text, parts: parts } : { text: text }; };
  var A = {
    kuku: P('7×8', [n(7), op('×'), n(8)], ['5', '6'], { recall: true, targetMs: 2000, step: { text: '7×7=49 に 7を たす' }, why: 'しちは 56' }),
    kuku1: P('3×2', [n(3), op('×'), n(2)], ['6'], { recall: true, targetMs: 1800, step: { text: '3が 2つ' }, why: 'さんに 6' }),
    add: P('38+24', [n(38), op('+'), n(24)], ['6', '2'], { targetMs: 4200, step: { text: '30+20=50、8+4=12' }, why: '50+12=62' }),
    sub: P('42−7', [n(42), op('−'), n(7)], ['3', '5'], { targetMs: 4000, step: { text: '42から 2を ひいて 40。あと 5' }, why: '42−2=40、40−5=35' }),
    twin: P('20+24', [n(20), op('+'), n(24)], ['4', '4'], { targetMs: 3000, step: { text: '20+20と、4' }, why: '20+20=40、40+4=44' }),
    div: P('17÷5|あまり', [n(17), op('÷'), n(5)], ['3', '2'], { targetMs: 5000, step: { text: '5×□ が 17を こえない ところ' }, why: '5×3=15、17−15=2' }),
    fadd: P('1/3+2/15', [f(1, 3), op('+'), f(2, 15)], ['1', '5', '/', '7'], { targetMs: 9000, step: { text: '分母を15にそろえる。1/3=5/15', parts: [x('分母を'), n(15), x('にそろえる。'), f(1, 3), op('='), f(5, 15)] }, why: '5/15+2/15=7/15' }),
    fred: P('1/4+1/4', [f(1, 4), op('+'), f(1, 4)], ['2', '/', '1'], { targetMs: 5000, step: { text: '分母はそのまま。1+1' }, why: '2/4 を約分' }),
    ftall: P('5/6÷10/9×4/3', [f(5, 6), op('÷'), f(10, 9), op('×'), f(4, 3)], ['1'], { targetMs: 12000, step: { text: 'わる数をひっくり返す。5/6×9/10×4/3' }, why: '5/6×9/10=3/4、3/4×4/3=1' }),
    fmid: P('□+1/3=1/2', [b, op('+'), f(1, 3), op('='), f(1, 2)], ['6', '/', '1'], { targetMs: 8000, step: { text: '1/2−1/3 を計算' }, why: '3/6−2/6=1/6' }),
    fdec: P('0.875|分数で', [n('0.875')], ['8', '/', '7'], { note: '分数で', targetMs: 4000, recall: true, step: { text: '1/8=0.125 の何こ分？' }, why: '0.125×7=0.875' }),
    fd3: P('0.3|分数で', [n('0.3')], ['1', '0', '/', '3'], { note: '分数で', targetMs: 4000, step: { text: '0.1が3つ分' }, why: '0.1=1/10' }),
    long: P('3.14×19+3.14×11', [n('3.14'), op('×'), n(19), op('+'), n('3.14'), op('×'), n(11)], ['9', '4', '.', '2'], { targetMs: 11000, step: { text: '3.14でまとめる。3.14×(19+11)' }, why: '3.14×30=94.2' }),
    inv: P('(□−3)×5=10', [{ t: 'p', v: '(' }, b, op('−'), n(3), { t: 'p', v: ')' }, op('×'), n(5), op('='), n(10)], ['5'], { targetMs: 9000, step: { text: 'まず (□−3) は 10÷5' }, why: '10÷5=2、2+3=5' }),
    // 考え方が2〜3行に分かれている問題（problem.steps。KG.Learn が作るものの形）
    sub3: P('7/8−1/2', [f(7, 8), op('−'), f(1, 2)], ['8', '/', '3'], { targetMs: 9000, steps: [S('8と2、どちらの倍数でもある数は？'), S('分母を8に：1/2＝4/8', [x('分母を'), n(8), x('に：'), f(1, 2), op('='), f(4, 8)]), S('7/8−4/8', [f(7, 8), op('−'), f(4, 8)])], why: '7/8−4/8=3/8' }),
    inv2: P('57−□×9=21', [n(57), op('−'), b, op('×'), n(9), op('='), n(21)], ['4'], { targetMs: 9000, steps: [S('□×9 を ひとかたまりに見る'), S('□×9＝57−21')], why: '57−21=36、36÷9=4' }),
    carry: P('7+8', [n(7), op('+'), n(8)], ['1', '5'], { targetMs: 3500, steps: [S('7を 2と5に わける。8と2で 10'), S('10と、のこりの 5')], why: '10+5=15' }),
    k78: P('7×8*', [n(7), op('×'), n(8)], ['5', '6'], { recall: true, targetMs: 2000, steps: [S('7×5＝35 と 7×3＝21')], why: 'しちは 56' }),
    k67: P('6×7', [n(6), op('×'), n(7)], ['4', '2'], { recall: true, targetMs: 2000, steps: [S('7を 5と 2に わける'), S('6×5=30 と 6×2=12')], why: 'ろくしち 42' }),
    lstep: P('2.5×2', [n('2.5'), op('×'), n(2)], ['5'], { targetMs: 4000, steps: [S('2.5を 25と見て、25×2。0.1が何こあるかで考える'), S('25×2=50 だから、0.1が 50こ'), S('0.1が 10こで 1。50こでは いくつ？')], why: '0.1が50こで 5' }),
    // 「本番」で答えの形を確かめる問題
    rem: P('17÷5|あまり ', [n(17), op('÷'), n(5)], ['3', '2'], { targetMs: 5000, step: S('5×□ が 17を こえない ところ'), why: '5×3=15、17−15=2' }),
    imp: P('3/4+7/4', [f(3, 4), op('+'), f(7, 4)], ['2', '/', '5'], { targetMs: 6000, step: S('分母はそのまま。3+7'), why: '10/4を約分' }),
    pi: P('3.14×8', [n('3.14'), op('×'), n(8)], ['2', '5', '.', '1', '2'], { targetMs: 6000, step: S('3×8 と 0.14×8'), why: '24+1.12=25.12' }),
    mix: P('2と1/3+1/6', [{ t: 'f', n: '1', d: '3', w: '2' }, op('+'), f(1, 6)], ['2', '/', '5'], { targetMs: 9000, step: S('分母を6に'), why: '2と3/6=5/2' }),
    mix1: P('1と1/2-3/4', [{ t: 'f', n: '1', d: '2', w: '1' }, op('−'), f(3, 4)], ['4', '/', '3'], { targetMs: 9000, steps: [S('1と1/2を 仮分数に：3/2'), S('分母を4に：6/4−3/4')], why: '6/4−3/4=3/4' }),
    mix2: P('2と1/4÷1と1/2', [{ t: 'f', n: '1', d: '4', w: '2' }, op('÷'), { t: 'f', n: '1', d: '2', w: '1' }], ['2', '/', '3'], { note: '仮分数で', targetMs: 12000, steps: [S('仮分数に：2と1/4＝9/4、1と1/2＝3/2'), S('9/4×2/3。ななめの9と3、2と4を先に約分')], why: '3/2' }),
    imp2: P('2/3+3/4', [f(2, 3), op('+'), f(3, 4)], ['1', '2', '/', '1', '7'], { note: '仮分数で', targetMs: 9000, steps: [S('分母を12に'), S('8/12+9/12')], why: '8/12+9/12=17/12' }),
    dfrac: P('0.75×2/3', [n('0.75'), op('×'), f(2, 3)], ['2', '/', '1'], { note: '分数で', targetMs: 9000, steps: [S('0.75を分数に'), S('3/4×2/3')], why: '3/4×2/3=1/2' }),
    lwhy: P('15+37', [n(15), op('+'), n(37)], ['5', '2'], { targetMs: 4000, step: { text: '十の位どうし 10+30、一の位どうし 5+7 に分けて、あとでたす' }, why: '10+30=40、5+7=12、40+12=52。くり上がりに気をつけて、一の位から見直す' }),
  };
  A.div.answer.split = A.rem.answer.split = 1;
  A.div.answer.type = A.rem.answer.type = 'rem';
  var SETS = {
    steps: ['sub3', 'inv2', 'carry', 'lstep', 'k78'], honban: ['add', 'pi', 'sub3', 'rem', 'imp', 'inv2', 'fred', 'fdec', 'long', 'ftall'], plain: ['add', 'pi', 'sub3', 'fred', 'fdec', 'long', 'ftall', 'inv2'],
    kid: ['kuku', 'add', 'sub', 'kuku1', 'twin', 'div'], big: ['fadd', 'long', 'fdec', 'inv', 'fred', 'ftall'],
    mixed: ['mix1', 'mix2', 'imp2', 'dfrac'],
    frac: ['fadd', 'fred', 'fdec', 'fd3', 'fmid'],
  };
  var learn = KG.Learn ? KG.Learn.create(grade) : null;
  var app = $('app');
  app.setAttribute('data-side', side);
  app.className = 'kg-app hp hp-' + (q.get('panel') || 'zuba');
  KG.Platform.init({ orientation: 'landscape' });
  var pad = KG.Pad.mount($('pad'), { symbols: grade > 3 ? ['.', '/'] : [] });
  var view = KG.ProblemView.mount($('eq'));
  var useHelp = q.get('old') !== '1', speed = Number(q.get('fast') || 1);
  var ev = [], log = function (type, o) { ev.push(Object.assign({ t: performance.now(), type: type }, o)); };
  var profile = { id: 'guest', grade: grade, settings: { helpStop: q.get('stopped') ? { help: Number(q.get('stopped')) } : undefined }, learn: {} };
  var stopText = q.get('stop') === '1' ? (grade > 3 ? '時計 ストップ' : 'とけい ストップ') : q.get('stop');
  var help = useHelp ? KG.Help.create({ view: view, pad: pad, grade: grade, stop: stopText ? { text: stopText, profile: profile, key: 'help' } : null, root: q.get('root') === '1' ? $('foot') : null, onChange: function (lv, info) { G.changes.push([lv, info.by]); G.lines.push([lv, info.line, info.by]); } }) : null;
  if (help) help.opts({ auto: q.get('auto') !== '0', button: q.get('button') !== '0', toku: q.get('toku') === '1', still: q.get('still') === '1' });
  var blind = q.get('blind') === '1', answers = [];
  if (q.get('root') === '1') app.classList.add('hp-foot');

  var list = [], cur = null, stats = { n: 0, ok: 0, miss: 0, combo: 0 }, scene = 'play', skip = q.get('skip') ? q.get('skip') === '1' : false, nao = KG.Naoshi ? KG.Naoshi.collect({ skipFixed: skip }) : null, per = Number(q.get('n') || 6), clock = 0;
  function make(name) { var p = Object.assign({}, A[name]); if (q.get('nostep') === '1') p.step = p.steps = null; return p; }
  function fill() {
    var set = q.get('set') || (grade > 3 ? 'big' : 'kid'), i;
    list = [];
    if (set === 'learn') { for (i = 0; i < per; i++) list.push(null); return; }
    var names = SETS[set] || set.split(',');
    for (i = 0; i < per; i++) list.push(make(names[i % names.length]));
    // ---- 組み込みの見本：「本番」のテンキーは、1回の問題がそろったところで1度だけ決める（とちゅうで出し入れしない）
    if (blind) pad.setBlind(true, { symbols: KG.Pad.symbolsOf(list, grade > 3 ? ['.', '/'] : []) });
  }
  // 分かれ道：問題は出さず、2つの雲を出して待つ。state().fork の x・y は、画面の中の雲のまん中（CSS px）
  var forkEvery = Number(q.get('fork') || 0), forkNow = null, sinceFork = 0;
  function showFork() {
    cur = null; view.clear();
    forkNow = ['hard', 'easy'].map(function (kind, i) {
      var e = document.createElement('button');
      e.type = 'button'; e.className = 'kg-btn hp-fork'; e.textContent = kind === 'hard' ? 'むずかしい みち' : 'やさしい みち';
      e.style.left = (i ? 34 : 6) + '%';
      e.setAttribute('data-kg-act', 'fork-' + kind);
      app.appendChild(e);
      KG.Platform.onTap(e, function () { if (!forkNow) return; log('fork', { kind: kind }); forkNow.forEach(function (f) { app.removeChild(f.el); }); forkNow = null; sinceFork = 0; next(); });
      return { el: e, id: 'f' + i, kind: kind };
    });
  }
  function next() {
    if (forkEvery && list.length && sinceFork >= forkEvery) { showFork(); return; }
    sinceFork++;
    if (!list.length) { result(); return; }
    var p = list.shift() || KG.Learn.next(learn, { tier: 'auto' });
    // ---- 組み込みの見本：出題
    var par = learn && KG.Learn.SKILLS.some(function (s) { return s.id === p.skill; }) ? KG.Learn.par(learn, p) : { T: p.targetMs + 800, assistAt: 6000, revealAt: 9000 };
    if (q.get('usual')) par = Object.assign({}, par, { usual: Number(q.get('usual')) });
    var now = performance.now();
    cur = { p: p, par: par, judge: KG.Judge.create(p, blind ? { blind: true } : { keep: q.get('keep') !== '0', tail: 700 }), shownAt: now, firstAt: null, idleFrom: now, revealed: false, assisted: false };
    view.show(p, { blind: blind });
    if (help) help.start(p, cur.judge, par, clock, q.get('first') === '0' ? { first: false } : null);
    log('problem', { key: p.key });
  }
  // ---- 組み込みの見本：「本番」。打った字を出すだけ。「決定」で判定し、合っていたかは言わずに すぐ次へ
  function onBlind(key) {
    var now = performance.now(), c = cur, r = c.judge.press(key, now);       // 'back'（けす）・'enter'（決定）も、そのまま渡してよい
    log('key', { key: key, status: r.status, reason: r.reason || null });
    if (r.status === 'ignored') { if (r.reason === 'half') view.half(); if (r.reason !== 'bounce') log('ignored', { key: key, reason: r.reason }); return; }
    if (c.firstAt == null) c.firstAt = now;
    if (r.status === 'typed') { view.setTyped(r.typed); return; }
    view.sent();
    stats.n++;
    if (r.ok) stats.ok++; else { stats.miss++; nao.add(c.p, { misses: 1 }); }
    if (learn && c.p.skill !== 'demo') KG.Learn.report(learn, c.p, { ms: now - c.shownAt, firstKeyMs: c.firstAt - c.shownAt, misses: r.ok ? 0 : 1, wrong: [], quickFix: false, help: 0, blind: true, now: Date.now() });
    answers.push({ p: c.p, typed: r.typed, text: r.text, ok: r.ok, reason: r.reason, edits: r.edits, saved: r.saved, ms: Math.round(now - c.shownAt) });
    log('commit', { key: c.p.key, ok: r.ok, reason: r.reason, text: r.text, edits: r.edits, saved: r.saved, ms: Math.round(now - c.shownAt) });
    next();
  }
  function onKey(key) {
    if (scene !== 'play' || !cur || cur.judge.done || KG.Platform.paused) return;
    if (blind) { onBlind(key); return; }
    var now = performance.now(), j = cur.judge, r = j.press(key, now);
    log('key', { key: key, status: r.status });
    if (r.status !== 'ignored' && cur.firstAt == null) cur.firstAt = now;
    if (help) help.press(r, key, clock);
    else {
      if (r.status === 'ok') { view.setTyped(j.count); cur.idleFrom = now; pad.hint(cur.revealed && !r.done ? j.assist(now) : null); }
      else if (r.status === 'miss') { view.setTyped(j.count); view.miss(); cur.idleFrom = now; if (j.misses >= 2 && !cur.revealed) reveal(now); }
      else if (r.status === 'form') { view.setTyped(j.count); pad.hint(r.light); }
    }
    if (r.status === 'miss') { stats.miss++; stats.combo = 0; log('miss', { key: key, problemKey: cur.p.key, misses: j.misses }); pad.flash(key, 'ng'); }
    else if (r.status === 'form' || r.status === 'order' || r.status === 'unreduced') log(r.status, { key: cur.p.key });
    else if (r.status === 'ignored') log('ignored', { key: key });
    else { pad.flash(key, 'ok'); if (r.done) solved(now); }
  }
  function reveal(now) { cur.revealed = true; view.reveal(); pad.hint(cur.judge.assist(now)); log('reveal', { key: cur.p.key }); }
  function solved(now) {
    var c = cur, j = c.judge, lv = help ? help.level : c.revealed ? 3 : c.assisted ? 2 : 0;
    // ---- 組み込みの見本：数え方は KG.Help.howOf に1本化。直した式・写した式は、次の式の下に 1.5 秒残す
    var asked = !!help && help.asked, how = KG.Help.howOf({ misses: j.misses, help: lv, asked: asked, slip: j.quickFix });
    if (help && q.get('echo') !== '0' && ((j.misses > 0 && !j.quickFix) || lv >= 3)) help.echo(c.p, { kind: lv >= 3 ? 'copied' : 'fixed' });
    stats.n++;
    if (j.misses === 0 && lv < 2) { stats.ok++; stats.combo++; }
    if (nao) nao.done(c.p, { misses: j.misses, help: lv, slip: j.quickFix });
    if (learn && c.p.skill !== 'demo') KG.Learn.report(learn, c.p, { ms: now - c.shownAt, firstKeyMs: c.firstAt - c.shownAt, misses: j.misses, wrong: j.wrong, quickFix: j.quickFix, revealed: lv >= 3, assisted: lv === 2, help: lv, asked: asked, now: Date.now() });
    log('correct', { key: c.p.key, ms: Math.round(now - c.shownAt), rank: 'A', help: lv, asked: asked, how: how, misses: j.misses });
    G.last = { key: c.p.key, help: lv, asked: asked, how: how, misses: j.misses, quickFix: j.quickFix };
    next();
  }
  function result() {
    cur = null; scene = 'result';
    view.clear();
    log('result', { n: stats.n, ok: stats.ok, miss: stats.miss, score: stats.ok * 10 });
    app.setAttribute('data-scene', 'result');
    drawResult();
  }
  function drawResult() {
    var box = $('res');
    box.textContent = '';
    if (blind) {
      // ---- 組み込みの見本：終わってから、本人の答えと正しい答えを並べる
      var h = document.createElement('div'), ok = answers.filter(function (a) { return a.ok; }).length, sv = answers.filter(function (a) { return a.saved; }).length;
      h.className = 'hp-blind'; h.innerHTML = '<b>一発で ' + ok + '/' + answers.length + '</b>' + (sv ? '<span>見直しで ' + sv + '問 すくった！</span>' : '');
      answers.forEach(function (a) {
        if (a.ok) return;
        var r = document.createElement('div');
        r.appendChild(KG.ProblemView.equation(a.p, { typed: a.typed }));
        r.appendChild(document.createTextNode(a.reason === 'unreduced' ? '　約分！→ ' : '　→ '));
        r.appendChild(KG.ProblemView.answer(a.p));
        h.appendChild(r);
      });
      box.appendChild(h);
    }
    var l = KG.Naoshi && KG.Naoshi.list(nao.items, { max: q.get('max') ? Number(q.get('max')) : grade > 3 ? 3 : 0, grade: grade, onStart: naoshi });
    if (l) box.appendChild(l);
  }
  function naoshi() {
    KG.Naoshi.open({ host: app, learn: learn, items: nao.left(q.get('max') ? Number(q.get('max')) : 0), max: q.get('max') ? Number(q.get('max')) : 0, grade: grade, scene: q.get('scene') === '1', onAsk: function (x) { G.asks.push([x.i, x.n, x.again]); }, onSolve: function (x) { G.solves.push([x.i, x.n, x.last, x.how]); }, padSide: side, symbols: grade > 3 ? ['.', '/'] : [],
      sfx: { ok: function (k) { G.sfx.push('ok' + k); }, miss: function () { G.sfx.push('miss'); }, key: function () { G.sfx.push('key'); }, done: function () { G.sfx.push('done'); }, stamp: function () { G.sfx.push('stamp'); } },
      onDone: function (r) { G.done = r; log('naoshidone', {}); drawResult(); } });
  }
  KG.Platform.onTap($('again'), function () { scene = 'play'; app.setAttribute('data-scene', 'play'); stats = { n: 0, ok: 0, miss: 0, combo: 0 }; nao = KG.Naoshi.collect({ skipFixed: skip }); answers = []; fill(); next(); });

  var G = window.HP = { changes: [], lines: [], sfx: [], asks: [], solves: [], profile: profile, answers: function () { return answers; }, done: null, last: null, help: help, view: view, pad: pad, problems: A, cur: function () { return cur; }, nao: function () { return nao; }, naoshi: naoshi, learn: learn, asleepAt: null, log: log };
  window.__KG = {
    game: 'help', events: ev, perf: KG.Platform.perf,
    state: function () {
      var s = KG.Naoshi && KG.Naoshi.state();
      if (s) return Object.assign({ player: 'guest', stats: stats }, s);
      return { scene: scene, player: 'guest', still: help ? help.state().still : false, echo: help ? help.state().echo : '', typed: cur ? cur.judge.count : 0, fork: forkNow ? forkNow.map(function (f) { var r = f.el.getBoundingClientRect(); return { id: f.id, kind: f.kind, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }) : null, accepting: scene === 'play' && !!cur && !KG.Platform.paused && performance.now() >= cur.judge.ignoreUntil, stats: stats,
        problem: cur ? { key: cur.p.key, text: cur.p.text, keys: cur.judge.keys.slice(), blind: blind, line: help ? help.line : 0, lines: help ? help.lines : 0, tier: cur.p.tier, review: false, skill: cur.p.skill, revealed: help ? help.level >= 3 : cur.revealed, shownAt: cur.shownAt, timed: false, help: help ? help.level : undefined, asked: help ? help.asked : undefined } : null };
    },
  };
  pad.onKey(onKey);
  KG.Platform.loop(function (dt, now) {
    clock += dt * 1000 * speed;
    if (!cur || scene !== 'play') return;
    // ---- 組み込みの見本：毎フレーム
    if (help) {
      help.tick(clock);
      if (help.asleep && G.asleepAt == null) { G.asleepAt = help.state().t; log('asleep', {}); }
    } else {
      var idle = now - cur.idleFrom;
      if (!cur.assisted && !cur.revealed && idle >= cur.par.assistAt) { cur.assisted = true; pad.hint(cur.judge.assist(now)); log('assist', {}); }
      if (!cur.revealed && idle >= cur.par.revealAt) reveal(now);
    }
  });
  KG.Platform.loadFonts(['KG Round', 'KG Pop'], 3000).then(function () { fill(); next(); G.ready = true; });
}

const CSS = `
.hp { background: linear-gradient(180deg, #f59a4e 0%, #d6569a 55%, #54307f 100%); }
.hp.hp-nobori { background: linear-gradient(180deg, #2f8de8 0%, #9fd6ff 100%); }
.hp-side { position: absolute; top: 0; right: 0; display: flex; flex-direction: column; height: 100%; }
.hp[data-side="left"] .hp-side { right: auto; left: 0; }
.hp-panel { position: relative; flex: none; }
.hp-eq { position: absolute; }
.hp-padbox { position: relative; flex: 1 1 0; min-height: 0; }
.hp-foot-box { display: none; position: absolute; left: 12px; right: 12px; bottom: 4px; height: var(--kg-help-h); }
/* ゲームA（zuba/style.css）と同じ寸法 */
.hp-zuba .hp-side { width: clamp(384px, 39%, 520px); background: linear-gradient(180deg, #252d78 0%, #1b2160 55%, #141a4a 100%); }
.hp-zuba .hp-panel { height: max(27%, 200px); margin: 8px 8px 0 16px; border-radius: 20px; background: #2b3384; box-shadow: inset 0 0 0 3px #4a54b8, 0 5px 0 #0c1034; }
.hp-zuba .hp-eq { left: 12px; right: 12px; top: 6px; bottom: 4px; --kg-problem-size: calc(var(--kg-u) * 62); --kg-slot-ink: #ffe45c; --kg-caret: #ffe45c; }
.hp-zuba .hp-pad { position: absolute; left: 18px; right: 10px; top: 6px; bottom: 4px; }
/* ゲームB（nobori/style.css）と同じ寸法 */
.hp-nobori .hp-side { width: 41%; padding: 10px 12px 24px 14px; border-radius: 30px 0 0 30px; background: linear-gradient(180deg, #27308a 0%, #1c2266 100%); }
.hp-nobori .hp-panel { height: max(calc(var(--kg-vh) * 0.28), 228px); border-radius: 22px; background: linear-gradient(180deg, #3d47b4 0%, #2b3392 100%); box-shadow: inset 0 0 0 3px rgba(255,255,255,.2), 0 6px 0 rgba(8,11,48,.55); }
.hp-nobori .hp-eq { left: 14px; right: 14px; top: 6px; bottom: 4px; --kg-problem-size: calc(var(--kg-u) * 68); }
.hp-nobori .hp-pad { position: absolute; left: 0; right: 0; top: 8px; bottom: 0; }
.hp.hp-foot .hp-foot-box { display: block; }
.hp.hp-foot .hp-eq { bottom: calc(var(--kg-help-h) + 4px); }
.hp-fork { position: absolute; top: 40%; z-index: 5; }
.hp-blind { margin-bottom: 14px; padding: 12px 18px; border-radius: 16px; background: rgba(10,14,60,.6); color: #fff; font-size: 24px; line-height: 1.6; }
.hp-blind > b { font-size: 34px; color: #ffe78f; } .hp-blind > span { margin-left: 16px; color: #9dffb8; }
.hp-res { position: absolute; left: 24px; top: 90px; width: 52%; display: none; }
.hp[data-side="left"] .hp-res { left: auto; right: 24px; }
.hp[data-scene="result"] .hp-res { display: block; }
.hp-again { position: absolute; left: 24px; bottom: 24px; display: none; }
.hp[data-scene="result"] .hp-again { display: block; }
`;

const HTML = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"><title>help</title>
<link rel="stylesheet" href="shared/core.css"><style>${CSS}</style></head><body>
<div id="app" data-scene="play"><div class="hp-res" id="res"></div>
<div class="hp-again"><button class="kg-btn kg-btn-big" type="button" id="again" data-kg-act="retry">もう1回</button></div>
<div class="hp-side"><div class="hp-panel" id="panel"><div class="hp-eq" id="eq"></div><div class="hp-foot-box" id="foot"></div></div><div class="hp-padbox"><div class="hp-pad" id="pad"></div></div></div></div>
<script src="shared/store.js"></script><script src="shared/platform.js"></script><script src="shared/learn.js"></script><script src="shared/pad.js"></script><script src="shared/help.js"></script><script src="shared/naoshi.js"></script>
<script>(${pageMain.toString()})();</script></body></html>`;

/** Playwright の page に、このページを /__help.html として見せる（サーバには手を入れない） */
async function install(page, base) {
  await page.route((url) => url.pathname.endsWith('/__help.html'), (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: HTML }));
  return base.replace(/\/$/, '') + '/__help.html';
}

module.exports = { HTML, install };
