/*
 * ほしのぼり — 出題の組み立て。DOM に依存しない（Node からも require できる）。
 *
 * 決まり（仕上げの版。docs/spec-final.md 8.4）：
 *   ・1プレイは、ずっと1本の「くさり」。前の答えが、つぎの式の頭になる（KG.Learn.nextChain の wide。小5は分数・割合・比・□もつながる）。
 *     つなげられないとき（null）だけ next で仕切り直し、「新しい くさり」と見せる（item.fresh）。選び直しはしない。
 *   ・見せ場の組は、くさりの上にのせるだけ（出題は切らない）：打ち上げ LAUNCH_LEN 問 →（ばね雲の組・流星の組）を かわるがわる。組のあいだに じっくり1問（role:'calm'）。
 *   ・きのう落とした問題（KG.Learn.morning）は 4・6・9 問目に。同じ日の復習は じっくりの席で、1プレイ REVIEW_MAX 問まで。
 *   ・何を出すか（受験の計算・先取り・くり上がり・軽い計算のわりあい）は、ぜんぶエンジンが決める。ここで名指しはしない。
 *   ・時計を止めた合計が STOP_SOFT_MS をこえたら、重い問題（par.heavy）は出さない（1プレイの長さを守る。出ている問題は、解き終わるまで止まったまま）。
 *   ・とっくん（mode 'toku'）：TOKU_N 問。1問目から選んだ計算（next / nextChain の focus）。
 *
 *   var flow = NB.Flow.create({ learn, L: KG.Learn, tune: NB.Tune, rng, now, memo, toku });     // toku = 選んだ組 { id, skills } か null
 *   var item = flow.begin();                 // 待機・結果の画面に出す1問目
 *   item = flow.next({ phase:'main'|'spurt'|'over', misses, help, stoppedMs, clockMs });       // 直前の問題の結果を渡して、つぎの1問。とっくんが終わったら null
 *   flow.end(shown);                         // その回の終わり・やめるとき。使わなかった問題を取り消す（shown ＝ 出ていて答えなかった1問）
 *   flow.setToku(group);                     // とっくんを選びなおした（このあと begin を呼ぶ）
 *   item = { p, par, kind:'launch'|'chain'|'dash'|'step'|'over'|'toku', star（星に乗って考える＝時計が止まる）, timed, light, linked（前の答えとつながっている）, fresh（新しい くさりの はじめ）,
 *            last（決めると ばね雲）, pos, len, no（何問目か。0 から）, preview:[つぎの item] , dash:{ i, n }, dashEnd:{ hit, clean } , ahead（はじめて会う先取りの計算） }
 *
 * つぎの1問（予告と、足場の絵のため）は、1つだけ先に作っておく。場面が変わった・2回まちがえた ときは取り消して作り直す（KG.Learn.discard）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});

  function create(o) {
    var L = o.L, st = o.learn, T = o.tune, rng = o.rng || Math.random;
    var clock = o.now || function () { return Date.now(); };
    var g5 = st.grade >= 5, keys = g5 ? T.MAX_KEYS.g5 : T.MAX_KEYS.g2;
    var toku = o.toku || null;
    var made = 0, from = null;             // 作った数・つぎの式の頭になる答え
    var group = null;                      // いまの組 { kind, n, len, hit, clean }
    var turn = 0;                          // 何組目か（ばね雲の組と流星の組を かわるがわる）
    var ahead = null;                      // 先に作った1問
    var calmDue = false, reviews = 0, badRun = 0, phase = 'main', stopped = 0;
    var known = {};                        // もう会ったことのある計算（先取りに はじめて会ったかを見る）
    var counts = { linked: 0, fresh: 0, calm: 0, review: 0, morning: 0, discard: 0, toku: 0, breath: 0, heavySkip: 0 };

    function ri(a, b) { return a + Math.floor(rng() * (b - a + 1)); }
    function drop(p) { if (p && L.discard(st, p)) counts.discard++; }
    function ask(x) { x.now = clock(); if (o.rng) x.rng = o.rng; return x; }

    function wrap(p, kind, linked) {
      var par = L.par(st, p), star = kind !== 'over' && (kind === 'step' || !!par.heavy);
      return {
        p: p, par: par, kind: kind, star: star || kind === 'toku',
        // 時間の圧（足場がしずむ）をかけてよい問題：即答型で、復習でも重い問題でもないもの
        timed: !star && kind !== 'toku' && !!p.quick && !p.review && (p.tier === 'sure' || p.tier === 'easy') && par.T <= T.DASH_MAX_T,
        light: !!(p.chain && (p.chain.bridge || p.chain.light)),
        linked: !!linked, fresh: !linked && made > 0, last: false, pos: 0, len: 1, no: made, preview: [],
        ahead: !g5 && T.AHEAD_SKILLS.indexOf(p.skill) >= 0 && !known[p.skill],
      };
    }

    // つなげて1問。だめなら新しいくさり。もう止めすぎた回・時計が止まらない場面では、重い問題をさける
    function pull(kind, chainAsk, freshAsk, noHeavy) {
      var p = from != null ? L.nextChain(st, ask(Object.assign({ from: from, wide: true }, chainAsk))) : null, linked = !!p;
      if (p && noHeavy && L.par(st, p).heavy) {
        // その子には重い手だった：もっと軽い手で、1度だけ つなぎなおす。それでも重ければ くさりを切る
        drop(p); counts.heavySkip++;
        p = L.nextChain(st, ask(Object.assign({ from: from, wide: true }, chainAsk, { maxMs: (chainAsk.maxMs || 5000) * 0.6 })));
        if (p && L.par(st, p).heavy) { drop(p); p = null; }
        linked = !!p;
      }
      if (!p) p = L.next(st, ask(noHeavy ? { role: 'rush', maxKeys: keys.dash } : freshAsk));
      return wrap(p, kind, linked);
    }

    function newGroup() {
      var dash = turn++ % 2 === 1;
      group = { kind: dash ? 'dash' : 'chain', n: 0, len: dash ? ri(T.DASH_LEN[0], T.DASH_LEN[1]) : ri(T.CHAIN_LEN[0], T.CHAIN_LEN[1]), hit: 0, clean: true };
    }

    function make() {
      var it, p, spare = T.STOP_SOFT_MS - stopped, tired = spare <= 0, wall = clock();
      if (toku) {
        if (made >= T.TOKU_N) return null;
        p = from != null ? L.nextChain(st, ask({ from: from, wide: true, focus: toku.skills })) : null;
        it = wrap(p || L.next(st, ask({ focus: toku.skills })), 'toku', !!p);
        it.len = T.TOKU_N; it.pos = made;
        if (it.p.focus || toku.skills.indexOf(it.p.skill) >= 0) counts.toku++;
      } else if (phase === 'over') {
        // 延長：すぐ打てる手だけ（時計は止まらない）
        it = pull('over', { tier: 'sure', maxMs: T.CHAIN_MAX_MS.over, maxKeys: keys.over }, null, true);
      } else if (badRun >= 2) {
        // 2問つづけて つまずいた：エンジンの「ひと息」にまかせる（くさりは切れる）
        counts.breath++;
        it = wrap(L.next(st, ask({ tier: 'easy' })), 'chain', false);
      } else if (phase === 'spurt') {
        it = pull('dash', { tier: 'easy', maxMs: T.CHAIN_MAX_MS.spurt, maxKeys: keys.dash }, null, true);
      } else if (made < T.LAUNCH_LEN) {
        it = pull('launch', { tier: 'sure', maxMs: T.CHAIN_MAX_MS.launch, maxKeys: keys.chain }, { role: 'rush', maxKeys: keys.dash }, true);
        it.pos = made; it.len = T.LAUNCH_LEN;
      } else {
        // きのう落とした問題（つぎの日の1回目の、はじめの10問以内）
        if (T.MORNING_AT.indexOf(made) >= 0 && L.morning(st, wall) > 0 && (p = L.next(st, ask({ tier: 'review' })))) { counts.morning++; it = wrap(p, 'step', false); }
        else if (calmDue && !tired) {
          // じっくり1問：期限の来た復習（1プレイ REVIEW_MAX 問まで）→ のばしたい計算（つながったまま）
          calmDue = false;
          if (reviews < T.REVIEW_MAX && (reviews === 0 || rng() < 0.5) && (p = L.next(st, ask({ tier: 'review' })))) { reviews++; counts.review++; it = wrap(p, 'step', false); }
          else it = pull('step', { role: 'calm' }, { role: 'calm' });
          counts.calm++;
        } else {
          if (!group || group.n >= group.len) newGroup();
          // ばね雲の組の さいご（決めると大ジャンプ）は、その子がいま伸ばしている重さの1問
          var top = group.kind === 'chain' && group.n >= group.len - 1 && !tired;
          it = group.kind === 'dash'
            ? pull('dash', { tier: 'easy', maxMs: T.CHAIN_MAX_MS.dash, maxKeys: keys.dash }, { role: 'rush', maxKeys: keys.dash }, true)
            : top ? pull('chain', { tier: 'core' }, { tier: 'core' })
              : pull('chain', { tier: 'easy', maxMs: T.CHAIN_MAX_MS.main, maxKeys: keys.main }, { tier: 'easy' }, tired);
          it.group = group; it.pos = group.n; it.len = group.len;
          group.n++;
          if (group.kind === 'dash') it.dash = { i: it.pos, n: group.len };
          else it.last = group.n >= group.len;
          if (group.n >= group.len) calmDue = true;
        }
      }
      if (it.linked) counts.linked++; else if (made > 0) counts.fresh++;
      it.no = made++;
      from = it.p.answer.type === 'rem' ? null : it.p.answer.text;
      return it;
    }
    // 作った1問を なかったことにする（番号も頭も もどす。組の数え方は、もどさなくても つぎの組が短くなるだけ）
    function undo(it, head) {
      drop(it.p);
      made--;
      from = head;
      if (it.group && it.group === group) { group.n--; if (it.last || (it.dash && it.dash.i === it.dash.n - 1)) calmDue = false; }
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
        made = 0; from = null; group = null; turn = 0; ahead = null; calmDue = false; reviews = 0; badRun = 0; phase = 'main'; stopped = 0; known = {};
        try { L.summary(st, clock()).skills.forEach(function (s) { if (s.n > 0) known[s.id] = 1; }); } catch (e) { /* 無くても出せる */ }
        if (toku) cur = make();
        else { cur = wrap(L.next(st, ask({ role: 'first' })), 'launch', false); cur.len = T.LAUNCH_LEN; made = 1; from = answerOf(cur); }
        cur.fresh = false;
        peekNext();
        return cur;
      },

      setToku: function (g) { toku = g || null; },

      next: function (info) {
        info = info || {};
        var was = cur, bad = info.misses > 0 || info.help >= 2, ph = info.phase || 'main', g = was.group;
        badRun = bad ? badRun + 1 : 0;
        stopped = info.stoppedMs || 0;
        known[was.p.skill] = 1;
        if (g) { if (bad) g.clean = false; else g.hit++; }
        // 先に作った1問が、いまの場面に合わなければ作り直す
        if (ahead && (ph !== phase || (badRun >= 2 && !toku) || (!toku && ahead.star && ph !== 'main'))) { undo(ahead, answerOf(was)); ahead = null; }
        phase = ph;
        cur = ahead || make();
        ahead = null;
        if (!cur) return null;
        // 流星の組が、この1問の前で終わった
        if (g && g.kind === 'dash' && cur.group !== g && !g.told) { g.told = true; cur.dashEnd = { hit: g.hit, clean: g.clean }; }
        peekNext();
        return cur;
      },

      end: function (shown) {
        if (ahead) { drop(ahead.p); ahead = null; }
        if (shown && shown.p) drop(shown.p);
        group = null;
      },

      // 目安の時間は解くたびに変わるので、出す直前に計算し直す（重いかどうかは、作ったときのまま。絵と時計がくいちがわない）
      refresh: function (it) { it.par = L.par(st, it.p); return it; },
    };
  }

  NB.Flow = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Flow;
})();
