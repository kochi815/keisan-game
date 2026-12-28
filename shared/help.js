/*
 * KG.Help — 助けの進行役。「考え方（答えはふせる）→ 自分で解き直す → さいごに答え」。
 * 仕様は docs/spec-final.md 2 章と docs/spec-final2.md 2.5（食いちがうときは後のほう）。見た目は shared/core.css の .kg-help / .kg-ans-x。shared/pad.js のあとに読む。
 *
 * 段（help.level。この問題で見せた、いちばん上の段）
 *   0 なし。数秒たつと「ヒント」ボタンが、式の下の行の はしに静かに出る
 *   1 考え方   式の下の行に出す。答えの数字は入っていない。problem.steps（1〜3行）を1行ずつ。前に出た行は、小さくうすく残る
 *              （入りきらない せまい画面では、今の1行だけ）。steps が無ければ problem.step を1行として使う。
 *              何行目まで出したかは help.line（1〜help.lines）。行が進んでも、段は 1 のまま（onChange は行ごとに呼ばれる。info.line）
 *   2 1けた    次に打つキーが光る
 *   3 答え     うすい答え ＋ problem.why（次のキーが光りつづける）
 *
 * 段が上がるとき（by）
 *   'button'  ボタンを押した。1回で1行・1段。答えが1キーの問題は、2段目が答えそのものなので 1 → 3（ボタンの字も「こたえ」になる）
 *   'miss'    1回目のまちがい → 1行目（MISS_WAIT たってから。すぐ打ち直した指すべりには出さない）
 *             2回目 → 覚える型は 3。手順の型は、まだ行があれば 次の行、無ければ 2（答えが1キーなら 1 のまま）
 *             3回目から → まだ行があれば 次の行、無ければ 2（1行だけの問題では 3）→ 3
 *   'auto'    小2だけ：手が止まって、本人のふだんの約2倍（6〜10秒）で 1行目
 *   'safety'  さわっていない子の保険：小2は、次の行（10〜20秒）→ 20 秒ごとに 1段ずつ。小5は 30 秒で 1行目、次の行（15〜30秒）、そのあと 30 秒で 3
 *             （重い問題は、本人のふだんの時間に合わせて もっと待つ）
 *   step の無い問題は、段1 をとばす。そのぶん長く待ち、1回目のまちがいではボタンが明るくなるだけ。
 *
 * とっくん（opts({ toku: true })）：時間だけで答えを出さない。小5は、時間では何も上げない。小2は考え方の行まで。
 *   60 秒 手が止まったら、ボタンが「いっしょに やる？」に変わる（押すと、ふつうに1段・1行 進む）。だれも さわっていない と見なすのは 150 秒から。
 *
 * 分数を上の数から打った（judge の 'form'、reason:'swap'）：「分母が先」とだけ言う。答えの数字のキーは光らせない（もう1けた・答えを見せたあとは別）。
 *
 * ボタンの「時計 ストップ」：create({ stop: { text: '時計 ストップ', profile: profile, key: 'nobori' } }) と渡すと、はじめの3回だけ、ボタンの下の段に小さく添える。
 *   3回＝その字が 2 秒以上 見えていた（か、押した）問題の数。数えるのも控えるのも この部品（profile.settings.helpStop[key]。KG.Store.saveSoon を呼ぶ）。
 *   押しても時計が止まらない所（タイムアタック）では opts({ stop: false })。とっくん（時計が無い）では出さない。
 *
 * 時計：KG.Help は、tick が呼ばれた間の時間だけを自分で数える。一時停止・画面を離れた間は進まない（1回の tick は 1 秒で頭打ち）。
 *   tick(now, idleMs) の idleMs は省略できる。渡したときは、自分の時計と小さいほうを使う。
 *   手が止まった時間を 0 にもどすのは、受理されたキー・まちがい・約分わすれ・わくをたたいた・ボタンだけ（form・ignored・order では戻さない）。
 *
 * 使い方（ゲーム側。くわしくは docs/spec-final.md 2.2 と、この部品を作った担当の報告）
 *   var help = KG.Help.create({ view: view, pad: pad, grade: 2, onChange: function (level, info) { 音と演出だけ。info.line＝考え方の何行目か } });
 *   help.start(p, judge, par, now);                     // view.show(p) のあと
 *   var r = judge.press(key, now); help.press(r, key, now);   // 打った字・光るキー・案内の文・約分の続き・段 を まとめて
 *   help.tick(now, idleMs);                             // 毎フレーム
 *   help.stop();                                        // 正解・切りかえ（正解は press が自分で呼ぶ）
 *   help.press を使わないなら、契約どおり help.typed(now)（受理）と help.miss(now)（まちがい）を呼ぶ。
 *
 * 行を置く所：root を省くと view（KG.ProblemView）の中の下の端に置き、式は残りの高さの まん中に収まる。
 *   root に位置の決まった要素を渡すと、その中いっぱい（下の端・高さ --kg-help-h）に置く。どちらも、式・テンキーと重ならない。
 *
 * DOM が無い所（Node の早回し）でも、段の進み方だけは同じに動く（view・pad を渡さなければ何も描かない）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});

  var TUNE = {
    MISS_WAIT: 700,        // 1回目のまちがいから、考え方を出すまで（指すべりを自分で直した子には出さない。KG.Judge.QUICK_MS と同じ）
    BTN_IDLE: 900,         // 打っている最中には、ボタンを新しく出さない（最後のキーから、この時間）
    // ボタンが出る時刻：本人のふだん × 倍率（下限・上限 ms）。早回し（8日 × 30問 × 6人）で、目安より速い子は4問に1問、遅い子は3問に1問で出る。
    // 出てすぐ（0.5秒未満）消えるのは 4% 前後。早く出しすぎると（0.7倍・3.6秒から）、速い子でも半分の問題で出て、目のはしで ちらちらした
    BTN_RECALL: [1.6, 4500, 9000],      // 覚える型
    BTN_STEP: [1.2, 5000, 9000],        // 手順の型
    WARM: [2, 7000, 14000],             // ボタンがふわっと明るくなる（手が止まってから）
    AUTO: [2, 6000, 10000],             // 小2：考え方を自動で
    KID_NEXT: 20000,       // 小2の保険：つぎの段まで
    KID_LINE: [2, 10000, 20000],        // 小2の保険：考え方の つぎの行まで
    BIG_FIRST: [2.2, 30000, 75000],     // 小5の保険：1段目まで
    BIG_NEXT: [1.5, 30000, 60000],      // 小5の保険：1段目のあと、3段目まで
    BIG_LINE: [1, 15000, 30000],        // 小5の保険：考え方の つぎの行まで
    ASK: 60000,            // とっくん：手が止まってから、ボタンが「いっしょに やる？」になるまで
    SLEEP_TOKU: 150000,    // とっくん：自動の一時停止をしてよくなるまで（紙に書いて考えている子を止めない）
    STOP_TIMES: 3,         // 「時計 ストップ」を添える回数
    STOP_SEEN: 2000,       // これだけ見えていたら1回と数える
    SLEEP: 20000,          // 保険の答えが出てから、自動の一時停止をしてよくなるまで
    SLEEP_PLAIN: 60000,    // 保険を切っているとき（タイムアタック・なおし）
    X_IDLE: 700,           // 分数の打ちかけに ✕ を出すまで
    TELL_IDLE: 1500,       // 行き止まりの分母で止まったとき「わくを おすと けせるよ」を出すまで
    AFTER_KEY: 260,        // 打った直後に ボタンに当たった指は、上の段のキーの打ちそこない
    AFTER_STEP: 550,       // 段が上がった直後の2度押し（トトン）で、もう1段 進まない
    LIMIT: 1000,           // 1回の tick で進める時間の上限
  };

  // 小2は、小2までの漢字とひらがな。g・n・d は約分の「何でわるか・分子・分母」
  var TEXT = {
    kid: {
      hint: 'ヒント', more: 'もっと', answer: 'こたえ',
      erase: 'わくを おすと けせるよ',
      unreduced: 'あってる！ あと やくぶんだけ',
      reduce: function (n, d, g) { return n + 'も ' + d + 'も ' + g + 'で われる'; },
      reduceIt: function (n, d) { return n + '/' + d + 'を やくぶん！'; },
      reduce0: '上と 下を 同じ 数で わる',
      form: '下の 数 →「分の」→ 上の 数',
      swap: '下の 数が 先！',
      ask: 'いっしょに やる？',
      decimal: '分数で 書くよ：下の 数 →「分の」',
      order: '左の 数字から！',
    },
    big: {
      hint: 'ヒント', more: 'もっと', answer: '答え',
      erase: 'わくを押すと消せる',
      unreduced: '合ってる！ あと約分だけ',
      reduce: function (n, d, g) { return n + 'も' + d + 'も' + g + 'でわれる'; },
      reduceIt: function (n, d) { return n + '/' + d + 'を約分！'; },
      reduce0: '分母と分子を、同じ数でわる',
      form: '下の数 →「分の」→ 上の数',
      swap: '分母が先！',
      ask: 'いっしょに やる？',
      decimal: '分数で：下の数 →「分の」→ 上の数',
      order: '左の数字から！',
    },
  };

  var BULB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.2a7 7 0 0 0-4.3 12.5c.8.65 1.2 1.3 1.35 2.1h5.9c.15-.8.55-1.45 1.35-2.1A7 7 0 0 0 12 2.2z"/><rect x="9" y="18" width="6" height="1.9" rx=".95" fill="currentColor"/><rect x="10" y="20.7" width="4" height="1.7" rx=".85" fill="currentColor"/></svg>';

  function wall() { return (typeof performance !== 'undefined' ? performance : Date).now(); }
  function clampK(usual, k) { return Math.max(k[1], Math.min(k[2], usual * k[0])); }
  function gcd(a, b) { while (b) { var r = a % b; a = b; b = r; } return a; }

  // 考え方 → { text, parts }。文字だけのときは、横書きの分数を上下の分数にする
  function lineOf(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'string') return { text: v, parts: null };
    if (!v.text && !(v.parts && v.parts.length)) return null;
    return { text: v.text || '', parts: v.parts && v.parts.length ? v.parts : null };
  }

  // 考え方の行（1〜3行）。problem.steps が無ければ problem.step を1行として使う
  function linesOf(p, opt) {
    var list = opt.steps !== undefined ? opt.steps : opt.step !== undefined ? [opt.step] : p.steps && p.steps.length ? p.steps : [p.step];
    return (Array.isArray(list) ? list : [list]).map(lineOf).filter(Boolean).slice(0, 4);
  }

  function create(o) {
    o = o || {};
    var view = o.view || null;
    var pad = o.pad || null;
    var P = KG.Platform || null;
    var kid = !(o.grade > 3);
    var words = {};
    var base = kid ? TEXT.kid : TEXT.big;
    var w;
    for (w in base) words[w] = o.text && o.text[w] != null ? o.text[w] : base[w];

    var cur = null;            // いまの問題
    var last = null;           // 前の tick の時刻
    var set = { auto: true, button: true, miss: true, soon: false, toku: false, stop: true };
    var stopN = 0;             // 「時計 ストップ」を見せた回数（profile を渡さないときの控え）
    var dom = typeof document !== 'undefined' && !!view;
    var row = null, textEl = null, btn = null, label = null, stopEl = null, host = null;
    var offs = [];
    var btnAt = -Infinity;     // ボタンを出した時刻
    var stepAt = -Infinity;    // 段が上がった時刻
    var keyAt = -Infinity;     // 最後にキーを打った時刻

    // ------------------------------------------------------------ 描く

    function build() {
      host = o.root || view.el;
      row = document.createElement('div');
      row.className = 'kg-help';
      textEl = document.createElement('div');
      textEl.className = 'kg-help-text';
      btn = document.createElement('button');
      btn.type = 'button';
      btn.tabIndex = -1;
      btn.className = 'kg-help-btn';
      btn.setAttribute('data-kg-act', 'hint');
      btn.innerHTML = '<span class="kg-help-pill">' + BULB + '<span></span><small></small></span>';
      label = btn.querySelector('span span');
      stopEl = btn.querySelector('small');
      label.textContent = words.hint;
      row.appendChild(textEl);
      row.appendChild(btn);
      host.appendChild(row);
      view.setHelped(true, !o.root);
      view.onErase(function (to) { help.erase(to); });
      side();
      if (P) {
        offs.push(P.onTap(btn, function () { push(wall()); }, { sound: false }));
        // 再開＝だれかが さわった。眠っていたなら数え直す（再開した瞬間に、また一時停止しないように）
        offs.push(P.onResume(function () { last = null; if (help.asleep) cur.idle = 0; }));
      } else btn.addEventListener('pointerdown', function () { push(wall()); });
      window.addEventListener('resize', layoutText);
      offs.push(function () { window.removeEventListener('resize', layoutText); });
    }

    // ボタンは、テンキーを打つ手の側の はしに
    function side() {
      if (!row) return;
      var s = o.side;
      if (!s && host.closest) { var box = host.closest('[data-side]'); s = box ? box.getAttribute('data-side') : ''; }
      row.setAttribute('data-side', s === 'left' ? 'left' : 'right');
    }

    // いま行に出す文：ひとこと（say）→ 答えの考え方 → 考え方（出した行ぜんぶ）→ 置いてある案内（note）。rows のさいごが、今の1行
    function current() {
      if (!cur) return null;
      if (cur.say) return { rows: [cur.say.line], big: cur.say.big };
      if (help.level >= 3) return cur.why ? { rows: [cur.why], big: false } : null;
      if (help.level >= 1 && help.line > 0) return { rows: cur.steps.slice(0, help.line), big: false };
      return cur.note ? { rows: [cur.note], big: false } : null;
    }
    function lastText() { var c = current(); return c ? c.rows[c.rows.length - 1].text : ''; }

    function keyOf(line) { return line.text + '|' + (line.parts ? JSON.stringify(line.parts) : ''); }

    function drawText() {
      if (!row) return;
      var c = current();
      var keys = c ? c.rows.map(keyOf) : [], key = (c && c.big ? '!' : '') + keys.join('\n');
      host.setAttribute('data-kg-help', String(help.level));
      host.classList.toggle('kg-help-busy', !!c);
      if (textEl._key === key) return;
      textEl._key = key;
      textEl.textContent = '';
      if (!c) return;
      var PV = KG.ProblemView, line = null;
      // 前に出た行には kg-help-prev、今の行には kg-help-line（1画面に1つだけ）
      c.rows.forEach(function (r, i) {
        var now = i === c.rows.length - 1, e = PV.inline(r.parts || PV.textParts(r.text));
        e.classList.add(now ? 'kg-help-line' : 'kg-help-prev');
        if (now && c.big) e.classList.add('kg-help-big');
        textEl.appendChild(e);
        if (now) line = e;
      });
      textEl._big = !!c.big;
      layoutText();
      if (typeof line.animate === 'function') {
        try { line.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 180, easing: 'ease-out' }); } catch (e) { /* 飾り */ }
      }
    }

    // 字の大きさ：1行で大きく出せるならそうし、長い文は2行にして、箱に入るいちばん大きい字にする。
    // 前に出た行は 0.82 倍で上に残す。今の行が読みにくいほど小さくなるなら、古い行から しまう（さいごは今の1行だけ）
    function layoutText() {
      var kids = textEl ? Array.prototype.slice.call(textEl.children) : [], line = kids[kids.length - 1];
      if (!line) return;
      var W = textEl.clientWidth - 8, H = textEl.clientHeight - 2;
      textEl._late = !(W > 0 && H > 0);      // まだ画面に出ていない：出てから（tick で）測り直す
      if (textEl._late) return;
      var u = Math.max(1, Math.min(1.34, (parseFloat(getComputedStyle(row).getPropertyValue('--kg-help-scale')) || H / 72)));
      var top = Math.round((textEl._big ? 27 : 24) * u), low = Math.round(19 * u), px, from, i, mode, lo;
      // mode 0 どの行も折らない／1 「、。：」の切れ目でだけ折る／2 どこでも折る（CSS の data-wrap）
      function put(size) {
        for (i = from; i < kids.length; i++) kids[i].style.fontSize = kids[i] === line ? '' : Math.max(14, Math.round(size * 0.82)) + 'px';
        textEl.style.fontSize = size + 'px';
        var h = 0;
        for (i = from; i < kids.length; i++) {
          if (Math.max(kids[i].offsetWidth, kids[i].scrollWidth - 1) > W) return false;
          h += kids[i].offsetHeight;
        }
        return h <= H;
      }
      // 1つの組（from 行目から さいごまで）を、入るいちばん大きい字で置く。least より小さくなるなら false
      function fit(least) {
        var alone = from === kids.length - 1;
        for (i = 0; i < kids.length; i++) kids[i].style.display = i < from ? 'none' : '';
        for (mode = 0; mode < (alone ? 3 : 2); mode++) {
          textEl.setAttribute('data-wrap', String(mode));
          lo = Math.max(least, !mode ? low : mode === 1 ? Math.round(17 * u) : 13);
          for (px = mode ? Math.min(top, Math.round(23 * u)) : top; px >= lo; px--) if (put(px)) return true;
        }
        return false;
      }
      from = kids.length - 1;
      fit(0);
      if (!from) return;
      // 前の行も残す：今の行が、1つだけのときより目立って小さくならなければ（ならば、古い行から しまう）
      var solo = px;
      for (from = 0; from < kids.length - 1; from++) if (fit(Math.max(Math.round(17 * u), Math.min(low, solo - Math.round(4 * u))))) return;
      fit(0);
    }

    // ボタンの字：hint ヒント／more もっと／answer こたえ／ask いっしょに やる？
    function labelNow() {
      var n = cur ? nextLevel() : 0;
      return !n ? '' : cur.ask ? 'ask' : n >= 3 ? 'answer' : help.level > 0 ? 'more' : 'hint';
    }

    function drawBtn() {
      if (!row) { if (cur && cur.btn) markStop(); return; }
      var n = cur ? nextLevel() : 0;
      var on = !!cur && cur.btn && n > 0;
      if (on) {
        label.textContent = words[labelNow()];
        markStop();
        stopEl.textContent = cur.mark && help.level === 0 && !cur.ask ? o.stop.text : '';
      }
      row.classList.toggle('kg-help-two', on && (cur.ask || !!stopEl.textContent));
      row.classList.toggle('kg-help-asks', on && cur.ask);
      if (on && !row.classList.contains('kg-on')) btnAt = wall();
      row.classList.toggle('kg-on', on);
      row.classList.toggle('kg-warm', on && cur.warm);
      btn.style.display = cur && help.level >= 3 ? 'none' : '';      // 答えの考え方には、行ぜんぶを使う
      host.classList.toggle('kg-help-ask', on);
    }

    // ---- 「時計 ストップ」の印（はじめの3回だけ）
    function stopBox() {
      var p = o.stop && o.stop.profile;
      if (!p) return null;
      if (!p.settings || typeof p.settings !== 'object') p.settings = {};
      if (!p.settings.helpStop || typeof p.settings.helpStop !== 'object') p.settings.helpStop = {};
      return p.settings.helpStop;
    }
    function stopCount(add) {
      var box = stopBox(), k = (o.stop && o.stop.key) || 'all';
      if (add) { stopN++; if (box) { box[k] = (box[k] | 0) + 1; if (KG.Store && KG.Store.saveSoon) { try { KG.Store.saveSoon(o.stop.profile); } catch (e) { /* 控えられなくても続ける */ } } } }
      return box ? box[k] | 0 : stopN;
    }
    // この問題で添えるかは、ボタンが出たときに決める（とちゅうで消したり出したりしない）
    function markStop() {
      if (cur.mark != null) return;
      cur.mark = !!(o.stop && o.stop.text && set.stop && !set.toku && stopCount() < (o.stop.times || TUNE.STOP_TIMES));
    }
    function sawStop() { if (cur.mark && !cur.markSaw) { cur.markSaw = true; stopCount(true); } }

    function light(now) {
      var k = cur.judge && !cur.judge.done ? cur.judge.assist(now).key : null;
      if (pad) pad.hint(k);
      return k;
    }

    function note(type, extra) {
      // テスト用のフック（ARCHITECTURE 7）へ、段の動きを積む。ゲームは自分で積まなくてよい
      var K = typeof window !== 'undefined' ? window.__KG : null;
      if (o.log === false || !K || !Array.isArray(K.events)) return;
      var e = { t: wall(), type: type, key: cur ? cur.p.key : null };
      for (var x in extra) e[x] = extra[x];
      K.events.push(e);
    }

    // ------------------------------------------------------------ 段

    // ボタンを押したら、どの段になるか（0 ＝ もう先が無い）
    function nextLevel() {
      var lv = help.level, one = cur.keys.length === 1;
      if (lv >= 3) return 0;
      if (lv <= 1 && help.line < cur.steps.length) return 1;
      return lv >= 2 || one ? 3 : 2;
    }

    // 段を level に。level 1 のときは、考え方を line 行目まで（省略すると、つぎの行）
    function raise(level, by, now, line) {
      if (!cur || level < help.level || (level === help.level && level !== 1)) return;
      var from = help.level, fromLine = help.line, k = null, L = cur.steps.length;
      line = level >= 2 ? L : Math.min(L, line || help.line + 1);
      if (level === from && line <= help.line) return;
      help.level = level;
      help.line = line;
      cur.by = by;
      cur.levelAt = cur.t;
      cur.pend = null;
      cur.warm = cur.ask = false;
      cur.btn = cur.btn || by !== 'safety';
      stepAt = now;
      cur.say = null;                 // ゲームのひとこと（「おまもりが 守った！」など）より、考え方が先
      if (level >= 3) {
        if (cur.judge) cur.judge.strict = true;
        if (view) view.reveal();
        if (view) view.showX(0);
      }
      if (level >= 2) { cur.nudged = true; cur.told = false; k = light(now); }
      drawBtn();
      drawText();
      note('help', { level: level, by: by, from: from, line: line, lines: L, at: Math.round(cur.t) });
      if (typeof o.onChange === 'function') o.onChange(level, { by: by, from: from, line: line, lines: L, fromLine: fromLine, key: k, problem: cur.p, text: level >= 3 ? (cur.why ? cur.why.text : '') : L ? cur.steps[line - 1].text : '' });
    }

    function push(now) {
      if (!cur || !cur.btn || !set.button || (P && P.paused)) return;
      if (now - keyAt < TUNE.AFTER_KEY || now - stepAt < TUNE.AFTER_STEP || now - btnAt < 200) return;
      var n = nextLevel();
      if (!n) return;
      cur.idle = 0;
      sawStop();
      raise(n, 'button', now);
    }

    function say(text, opt) {
      if (!cur) return;
      var line = lineOf(text);
      cur.say = line ? { line: line, big: !(opt && opt.big === false), until: opt && opt.ms > 0 ? cur.t + opt.ms : Infinity, tell: !!(opt && opt.tell) } : null;
      drawText();
    }

    var help = {
      level: 0,
      line: 0,           // 考え方を何行目まで出したか（0 ＝ まだ）
      lines: 0,          // 考え方の行の数

      /** 問題が出たとき（view.show(p) のあと）。同じ問題の途中で判定だけ作り直したときも呼べる（段はそのまま） */
      start: function (problem, judge, par, now, opt) {
        if (judge && judge.blind) { help.stop(); help.level = help.line = help.lines = 0; return; }      // 「本番」：助けは出さない
        if (cur && cur.p === problem) { cur.judge = judge; return; }
        par = par || {};
        opt = opt || {};
        var usual = par.usual > 0 ? par.usual : par.T > 0 ? par.T : 5000;
        help.level = help.line = 0;
        cur = {
          p: problem, judge: judge, keys: ((problem.answer && problem.answer.keys) || []).map(String), recall: !!problem.recall, usual: usual,
          steps: linesOf(problem, opt), why: lineOf(problem.why || problem.hint), note: lineOf(opt.note), say: null,
          t: 0, idle: 0, levelAt: 0, miss: 0, pend: null, btn: false, warm: false, nudged: false, told: false, by: null, ask: false, mark: null, markT: 0, markSaw: false, swaps: 0,
        };
        help.lines = cur.steps.length;
        cur.frac = cur.keys.indexOf('/') > 0;
        cur.btnFrom = set.soon ? 0 : clampK(usual, cur.recall ? TUNE.BTN_RECALL : TUNE.BTN_STEP);
        cur.warmFrom = clampK(usual, TUNE.WARM);
        last = typeof now === 'number' ? now : null;
        keyAt = stepAt = -Infinity;
        side();
        drawBtn();
        drawText();
      },

      /** 毎フレーム */
      tick: function (now, idleMs) {
        if (!cur || (cur.judge && cur.judge.done)) return;
        if (P && P.paused) { last = null; return; }
        var dt = last == null ? 0 : Math.max(0, Math.min(TUNE.LIMIT, now - last));
        last = now;
        cur.t += dt;
        cur.idle += dt;
        var idle = typeof idleMs === 'number' ? Math.min(idleMs, cur.idle) : cur.idle;
        var j = cur.judge, lv = help.level, k;
        var since = Math.min(idle, cur.t - cur.levelAt);        // 前の段から、手が止まったままの時間
        help.idle = idle;

        if (textEl && textEl._late) layoutText();
        if (cur.say && cur.t >= cur.say.until) { cur.say = null; drawText(); }
        if (cur.pend != null && cur.t >= cur.pend) { cur.pend = null; raise(1, 'miss', now, 1); lv = help.level; }

        // 分数の打ちかけ：分母を打って止まったら「分の」を光らせる／行き止まりなら、わくを たたけば消せることを教える
        if (cur.frac && j && j.count > 0 && lv < 3) {
          if (!cur.nudged && lv < 2) { k = j.nudge(now); if (k) { cur.nudged = true; if (pad) pad.hint(k); } }
          if (view && idle >= TUNE.X_IDLE) view.showX(cur.told ? 2 : 1);
          if (!cur.told && idle >= TUNE.TELL_IDLE && j.stuck()) {
            cur.told = true;
            if (view) view.showX(2);
            say(words.erase, { tell: true });
            note('tell', {});
          }
        }

        // ボタン
        if (set.button && !cur.btn && cur.t >= cur.btnFrom && idle >= TUNE.BTN_IDLE) { cur.btn = true; drawBtn(); }
        if (cur.btn && !cur.warm && lv < 3 && idle >= cur.warmFrom && cur.t - cur.levelAt >= (lv ? cur.warmFrom : 0)) { cur.warm = true; drawBtn(); }

        if (cur.mark && !cur.markSaw && cur.btn && lv === 0 && !cur.ask && (cur.markT += dt) >= TUNE.STOP_SEEN) sawStop();
        // とっくん：時間では答えに近づけず、ボタンの字だけが変わる
        if (set.toku && set.button && lv < 3 && !cur.ask && since >= TUNE.ASK) { cur.ask = cur.btn = cur.warm = true; drawBtn(); note('ask', {}); }

        if (!set.auto || lv >= 3) return;
        var L = cur.steps.length, more = lv <= 1 && help.line < L;         // まだ出していない考え方の行がある
        if (kid) {
          var auto = clampK(cur.usual, TUNE.AUTO);
          if (lv === 0) {
            if (L && cur.pend == null && idle >= auto) raise(1, 'auto', now, 1);
            else if (!L && !set.toku && idle >= auto + TUNE.KID_NEXT) raise(cur.keys.length === 1 ? 3 : 2, 'safety', now);
          } else if (more) { if (since >= clampK(cur.usual, TUNE.KID_LINE)) raise(1, 'safety', now); }
          else if (!set.toku && since >= TUNE.KID_NEXT) raise(lv === 1 && cur.keys.length > 1 ? 2 : 3, 'safety', now);
        } else if (!set.toku) {
          var first = clampK(cur.usual, TUNE.BIG_FIRST), next = clampK(cur.usual, TUNE.BIG_NEXT);
          if (lv === 0) {
            if (L && idle >= first) raise(1, 'safety', now, 1);
            else if (!L && idle >= first + next) raise(3, 'safety', now);
          } else if (more) { if (since >= clampK(cur.usual, TUNE.BIG_LINE)) raise(1, 'safety', now); }
          else if (since >= next) raise(3, 'safety', now);
        }
      },

      /** まちがい1回（judge.press が 'miss' を返したあと） */
      miss: function (now) {
        if (!cur) return;
        keyAt = now;
        cur.idle = 0;
        cur.miss++;
        cur.pend = null;
        cur.told = false;
        if (cur.say) cur.say = null;
        var to = 0, line = 0, one = cur.keys.length === 1, L = cur.steps.length, n = cur.miss, lv = help.level;
        if (set.miss) {
          if (n === 1) { if (L && lv < 1) cur.pend = cur.t + TUNE.MISS_WAIT; }
          else if (cur.recall) to = 3;
          else if (lv <= 1 && help.line < L && (L > 1 || n === 2 && one)) { to = 1; line = Math.max(help.line + 1, Math.min(n, L)); }      // まちがい1回に1行ずつ
          else if (L > 1) to = lv >= 2 || one ? 3 : 2;
          else to = n > 2 ? 3 : one ? (L ? 1 : 3) : 2;
        }
        if (set.button && help.level < 3) { cur.btn = true; cur.warm = true; }
        if (to > lv || line > help.line) raise(to, 'miss', now, line);
        else {
          if (help.level >= 2) light(now);
          drawBtn();
          drawText();
        }
      },

      /** 正しいキーを受理したとき（最後の1字では呼ばなくてよい。stop を呼ぶ） */
      typed: function (now) {
        if (!cur) return;
        keyAt = now;
        cur.idle = 0;
        cur.pend = null;
        cur.nudged = false;
        cur.told = false;
        if (view) view.showX(0);
        if (cur.say) { cur.say = null; drawText(); }
        if (cur.warm || cur.ask) { cur.warm = cur.ask = false; drawBtn(); }
        if (help.level >= 3) light(now);
        else if (pad) pad.hint(null);          // 光らせたキーは、次に受理されたキーで消す
      },

      /** 判定の結果をまとめて画面に出す。使うときは typed・miss を自分で呼ばない。→ r をそのまま返す */
      press: function (r, key, now) {
        if (!cur || !r) return r;
        var j = cur.judge;
        switch (r.status) {
          case 'ok':
            if (view) view.setTyped(j.count);
            if (r.done) help.stop(); else help.typed(now);
            break;
          case 'miss':
            if (view) { view.setTyped(j.count); view.miss(help.level >= 3 ? null : key); }
            help.miss(now);
            break;
          case 'form':                          // 打ち方のまちがい：案内の文と、光らせてよいキーだけ
            keyAt = now;
            if (view) view.setTyped(j.count);
            cur.nudged = true;
            // 上の数から打った：順番だけを言う。計算した証拠があっても、答えの数字のキーは光らせない（「分の」は数字ではないので光らせる）
            if (help.level >= 2) light(now); else if (pad) pad.hint(r.reason === 'slash' ? r.light : null);
            if (r.reason === 'swap' && ++cur.swaps < 3) say(words.swap, { ms: 2600 });
            else say(r.reason === 'decimal' ? words.decimal : words.form, { ms: 2600, big: false });
            break;
          case 'unreduced': help.unreduced(r, now); break;
          case 'order':
            keyAt = now;
            if (view) view.setTyped(0);
            say(words.order, { ms: 1800 });
            break;
          default: break;
        }
        return r;
      },

      /** 約分わすれ（半分正解）：打った分数を式に残して、続きの約分だけを打つ */
      unreduced: function (r, now) {
        if (!cur) return;
        keyAt = now;
        cur.idle = 0;
        cur.nudged = false;
        cur.told = false;
        cur.pend = null;
        var f = r.partial || (cur.judge && cur.judge.partial);
        if (f) {
          var kept = view ? view.setPartial(f) : true;
          if (view) { view.showX(0); view.setTyped(0); }
          // ここからの考え方は「何でわるか」。その数が答えに出てくるときは、数を言わない
          var g = gcd(f.num, f.den), n = f.num / g, d = f.den / g;
          cur.steps = [lineOf(g > 1 && g !== n && g !== d ? words.reduce(f.num, f.den, g) : words.reduce0)];
          help.lines = 1;
          help.line = help.level > 0 ? 1 : 0;
          say(kept ? words.unreduced : words.reduceIt(f.num, f.den));      // 答えの □ が式の途中にあるときは、式には残さず下の行に出す
        } else say(words.unreduced);
        if (help.level >= 2) light(now); else if (pad) pad.hint(null);
        if (set.button && help.level < 3) cur.btn = true;
        drawBtn();
      },

      /** 答えのわくを たたいた（view から自動で呼ばれる）。to = 残す字の数。まちがいに数えない */
      erase: function (to, now) {
        if (!cur || !cur.judge || (P && P.paused)) return 0;
        now = typeof now === 'number' ? now : wall();
        var r = cur.judge.erase(to || 0, now);
        if (!r.cleared) return 0;
        cur.idle = 0;
        cur.nudged = cur.told = false;
        keyAt = now;
        if (view) { view.setTyped(cur.judge.count); view.showX(0); }
        if (cur.say && cur.say.tell) cur.say = null;
        if (help.level >= 2) light(now); else if (pad) pad.hint(null);
        drawText();
        note('erase', { n: r.cleared, left: r.count });
        if (typeof o.onErase === 'function') o.onErase(r);
        return r.cleared;
      },

      /** 式の下の行に、ゲームからひとこと。opt = { ms: 出しておく時間（省略すると、次に受理されたキーまで）, big: false で小さい字 }。null で消す */
      say: say,
      /** 何も出ていないときに置いておく案内（はじめての分数の打ち方など）。null で消す */
      note: function (text) { if (cur) { cur.note = lineOf(text); drawText(); } },

      /** 正解・切りかえのとき。ボタンも文も すぐ消す。help.level は、次の start まで残る（report に渡せる） */
      stop: function () {
        if (!cur) return;
        cur = null;
        if (view) view.showX(0);
        if (pad) pad.hint(null);
        drawBtn();
        drawText();
      },

      /** { auto: 時間で段を上げるか, button: ボタンを出すか, miss: まちがいで段を上げるか, soon: ボタンを はじめから出しておくか（なおし用）,
       *   toku: 時間の無い とっくん（時間だけで答えを出さない。冒頭）, stop: 「時計 ストップ」を添えてよいか }。変えるまで続く */
      opts: function (x) {
        for (var k in x) if (k in set) set[k] = !!x[k];
        if (cur && !set.button) { cur.btn = false; drawBtn(); }
        return help;
      },

      /** ヒントボタンを押したのと同じ（ボタンが出ている間だけ効く）。ゲームのほかの場所（キャラクターなど）を押してもヒントにしたいとき */
      push: function (now) { push(typeof now === 'number' ? now : wall()); },

      setSide: function (s) { o.side = s; side(); },

      /** いまの様子（テスト・ボット用）。label ＝ ボタンの字の名前（hint / more / answer / ask）、rows ＝ いま行に出している文ぜんぶ */
      state: function () {
        return { level: help.level, line: help.line, lines: help.lines, label: cur ? labelNow() : '', stop: !!(cur && cur.mark && help.level === 0 && !cur.ask), rows: (function () { var c = current(); return c ? c.rows.map(function (r) { return r.text; }) : []; })(), by: cur ? cur.by : null, button: !!(cur && cur.btn && set.button && nextLevel()), next: cur ? nextLevel() : 0, warm: !!(cur && cur.warm), text: lastText(), idle: cur ? Math.round(cur.idle) : 0, t: cur ? Math.round(cur.t) : 0 };
      },

      destroy: function () {
        help.stop();
        offs.forEach(function (f) { f(); });
        offs = [];
        if (view && view.onErase) { view.onErase(null); view.setHelped(false); }
        if (row && row.parentNode) row.parentNode.removeChild(row);
        if (host) { host.classList.remove('kg-help-busy', 'kg-help-ask'); host.removeAttribute('data-kg-help'); }
        row = null;
      },
    };

    /** だれも さわっていない：自動の一時停止をしてよい（保険の答えが出て、それを読む時間もすぎたあと） */
    Object.defineProperty(help, 'asleep', {
      enumerable: true,
      get: function () {
        if (!cur) return false;
        if (set.toku) return cur.idle >= TUNE.SLEEP_TOKU;
        if (!set.auto) return cur.idle >= TUNE.SLEEP_PLAIN;
        return help.level >= 3 && Math.min(cur.idle, cur.t - cur.levelAt) >= TUNE.SLEEP;
      },
    });

    if (dom) build();
    return help;
  }

  KG.Help = { create: create, TEXT: TEXT, TUNE: TUNE };
  if (typeof module !== 'undefined') module.exports = KG.Help;
})();
