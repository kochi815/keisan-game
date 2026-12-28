/*
 * KG.Help — 助けの進行役。「考え方（答えはふせる）→ 自分で解き直す → さいごに答え」。
 * 仕様は docs/spec-final.md 2 章。見た目は shared/core.css の .kg-help / .kg-ans-x。shared/pad.js のあとに読む。
 *
 * 段（help.level。この問題で見せた、いちばん上の段）
 *   0 なし。数秒たつと「ヒント」ボタンが、式の下の行の はしに静かに出る
 *   1 考え方   problem.step（途中の1手。答えの数字は入っていない）を、式の下の行に出す
 *   2 1けた    次に打つキーが光る
 *   3 答え     うすい答え ＋ problem.why（次のキーが光りつづける）
 *
 * 段が上がるとき（by）
 *   'button'  ボタンを押した。1回で1段。答えが1キーの問題は、2段目が答えそのものなので 1 → 3（ボタンの字も「こたえ」になる）
 *   'miss'    1回目のまちがい → 1（MISS_WAIT たってから。すぐ打ち直した指すべりには出さない）
 *             2回目 → 覚える型は 3、手順の型は 2（答えが1キーなら 1 のまま）。3回目 → 3
 *   'auto'    小2だけ：手が止まって、本人のふだんの約2倍（6〜10秒）で 1
 *   'safety'  さわっていない子の保険：小2は 1 のあと 20 秒ごとに 1段ずつ。小5は 30 秒で 1、そのあと 30 秒で 3
 *             （重い問題は、本人のふだんの時間に合わせて もっと待つ）
 *   step の無い問題は、段1 をとばす。そのぶん長く待ち、1回目のまちがいではボタンが明るくなるだけ。
 *
 * 時計：KG.Help は、tick が呼ばれた間の時間だけを自分で数える。一時停止・画面を離れた間は進まない（1回の tick は 1 秒で頭打ち）。
 *   tick(now, idleMs) の idleMs は省略できる。渡したときは、自分の時計と小さいほうを使う。
 *   手が止まった時間を 0 にもどすのは、受理されたキー・まちがい・約分わすれ・わくをたたいた・ボタンだけ（form・ignored・order では戻さない）。
 *
 * 使い方（ゲーム側。くわしくは docs/spec-final.md 2.2 と、この部品を作った担当の報告）
 *   var help = KG.Help.create({ view: view, pad: pad, grade: 2, onChange: function (level, info) { 音と演出だけ } });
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
    BIG_FIRST: [2.2, 30000, 75000],     // 小5の保険：1段目まで
    BIG_NEXT: [1.5, 30000, 60000],      // 小5の保険：1段目のあと、3段目まで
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
    var set = { auto: true, button: true, miss: true, soon: false };
    var dom = typeof document !== 'undefined' && !!view;
    var row = null, textEl = null, btn = null, label = null, host = null;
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
      btn.innerHTML = '<span class="kg-help-pill">' + BULB + '<span></span></span>';
      label = btn.querySelector('span span');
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

    // いま行に出す文：ひとこと（say）→ 答えの考え方 → 考え方 → 置いてある案内（note）
    function current() {
      if (!cur) return null;
      if (cur.say) return cur.say;
      if (help.level >= 3) return cur.why ? { line: cur.why, big: false } : null;
      if (help.level >= 1 && cur.step) return { line: cur.step, big: false };
      return cur.note ? { line: cur.note, big: false } : null;
    }

    function drawText() {
      if (!row) return;
      var c = current();
      var key = c ? (c.big ? '!' : '') + c.line.text + '|' + (c.line.parts ? JSON.stringify(c.line.parts) : '') : '';
      host.setAttribute('data-kg-help', String(help.level));
      host.classList.toggle('kg-help-busy', !!c);
      if (textEl._key === key) return;
      textEl._key = key;
      textEl.textContent = '';
      if (!c) return;
      var PV = KG.ProblemView;
      var line = PV.inline(c.line.parts || PV.textParts(c.line.text));
      line.classList.add('kg-help-line');
      if (c.big) line.classList.add('kg-help-big');
      textEl._big = !!c.big;
      textEl.appendChild(line);
      layoutText();
      if (typeof line.animate === 'function') {
        try { line.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 180, easing: 'ease-out' }); } catch (e) { /* 飾り */ }
      }
    }

    // 字の大きさ：1行で大きく出せるならそうし、長い文は2行にして、箱に入るいちばん大きい字にする
    function layoutText() {
      var line = textEl && textEl.firstChild;
      if (!line) return;
      var W = textEl.clientWidth - 8, H = textEl.clientHeight - 2;
      textEl._late = !(W > 0 && H > 0);      // まだ画面に出ていない：出てから（tick で）測り直す
      if (textEl._late) return;
      var u = Math.max(1, Math.min(1.34, (parseFloat(getComputedStyle(row).getPropertyValue('--kg-help-scale')) || H / 72)));
      var top = Math.round((textEl._big ? 27 : 24) * u), low = Math.round(19 * u), px;
      line.style.whiteSpace = 'nowrap';
      line.style.maxWidth = 'none';
      for (px = top; px >= low; px--) {
        textEl.style.fontSize = px + 'px';
        if (line.offsetWidth <= W && line.offsetHeight <= H) return;
      }
      line.style.whiteSpace = 'normal';
      line.style.maxWidth = '';
      for (px = Math.min(top, Math.round(23 * u)); px >= 13; px--) {
        textEl.style.fontSize = px + 'px';
        if (line.scrollWidth <= W + 1 && line.offsetHeight <= H) return;
      }
    }

    function drawBtn() {
      if (!row) return;
      var n = cur ? nextLevel() : 0;
      var on = !!cur && cur.btn && n > 0;
      if (on) label.textContent = n >= 3 ? words.answer : n === 2 && help.level > 0 ? words.more : words.hint;
      if (on && !row.classList.contains('kg-on')) btnAt = wall();
      row.classList.toggle('kg-on', on);
      row.classList.toggle('kg-warm', on && cur.warm);
      btn.style.display = cur && help.level >= 3 ? 'none' : '';      // 答えの考え方には、行ぜんぶを使う
      host.classList.toggle('kg-help-ask', on);
    }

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
      if (lv === 0 && cur.step) return 1;
      return lv >= 2 || one ? 3 : 2;
    }

    function raise(level, by, now) {
      if (!cur || level <= help.level) return;
      var from = help.level, k = null;
      help.level = level;
      cur.by = by;
      cur.levelAt = cur.t;
      cur.pend = null;
      cur.warm = false;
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
      note('help', { level: level, by: by, from: from, at: Math.round(cur.t) });
      if (typeof o.onChange === 'function') o.onChange(level, { by: by, from: from, key: k, problem: cur.p, text: level >= 3 ? (cur.why ? cur.why.text : '') : cur.step ? cur.step.text : '' });
    }

    function push(now) {
      if (!cur || !cur.btn || !set.button || (P && P.paused)) return;
      if (now - keyAt < TUNE.AFTER_KEY || now - stepAt < TUNE.AFTER_STEP || now - btnAt < 200) return;
      var n = nextLevel();
      if (!n) return;
      cur.idle = 0;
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

      /** 問題が出たとき（view.show(p) のあと）。同じ問題の途中で判定だけ作り直したときも呼べる（段はそのまま） */
      start: function (problem, judge, par, now, opt) {
        if (cur && cur.p === problem) { cur.judge = judge; return; }
        par = par || {};
        opt = opt || {};
        var usual = par.usual > 0 ? par.usual : par.T > 0 ? par.T : 5000;
        help.level = 0;
        cur = {
          p: problem, judge: judge, keys: ((problem.answer && problem.answer.keys) || []).map(String), recall: !!problem.recall, usual: usual,
          step: lineOf(opt.step !== undefined ? opt.step : problem.step), why: lineOf(problem.why || problem.hint), note: lineOf(opt.note), say: null,
          t: 0, idle: 0, levelAt: 0, miss: 0, pend: null, btn: false, warm: false, nudged: false, told: false, by: null,
        };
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
        if (cur.pend != null && cur.t >= cur.pend) { cur.pend = null; raise(1, 'miss', now); lv = help.level; }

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

        if (!set.auto || lv >= 3) return;
        var auto = clampK(cur.usual, TUNE.AUTO);
        if (kid) {
          if (lv === 0) {
            if (cur.step && cur.pend == null && idle >= auto) raise(1, 'auto', now);
            else if (!cur.step && idle >= auto + TUNE.KID_NEXT) raise(cur.keys.length === 1 ? 3 : 2, 'safety', now);
          } else if (since >= TUNE.KID_NEXT) raise(lv === 1 && cur.keys.length > 1 ? 2 : 3, 'safety', now);
        } else {
          var first = clampK(cur.usual, TUNE.BIG_FIRST), next = clampK(cur.usual, TUNE.BIG_NEXT);
          if (lv === 0) {
            if (cur.step && idle >= first) raise(1, 'safety', now);
            else if (!cur.step && idle >= first + next) raise(3, 'safety', now);
          } else if (since >= next) raise(3, 'safety', now);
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
        var to = 0, one = cur.keys.length === 1;
        if (set.miss) {
          if (cur.miss === 1) { if (cur.step && help.level < 1) cur.pend = cur.t + TUNE.MISS_WAIT; }
          else if (cur.miss === 2) to = cur.recall ? 3 : one ? (cur.step ? 1 : 3) : 2;
          else to = 3;
        }
        if (set.button && help.level < 3) { cur.btn = true; cur.warm = true; }
        if (to > help.level) raise(to, 'miss', now);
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
        if (cur.warm) { cur.warm = false; drawBtn(); }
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
            if (help.level >= 2 && r.light == null) light(now); else if (pad) pad.hint(r.light);
            say(r.reason === 'decimal' ? words.decimal : words.form, { ms: 2600, big: false });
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
          cur.step = lineOf(g > 1 && g !== n && g !== d ? words.reduce(f.num, f.den, g) : words.reduce0);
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

      /** { auto: 時間で段を上げるか, button: ボタンを出すか, miss: まちがいで段を上げるか, soon: ボタンを はじめから出しておくか（なおし用）}。変えるまで続く */
      opts: function (x) {
        for (var k in x) if (k in set) set[k] = !!x[k];
        if (cur && !set.button) { cur.btn = false; drawBtn(); }
        return help;
      },

      setSide: function (s) { o.side = s; side(); },

      /** いまの様子（テスト・ボット用） */
      state: function () {
        return { level: help.level, by: cur ? cur.by : null, button: !!(cur && cur.btn && set.button && nextLevel()), next: cur ? nextLevel() : 0, warm: !!(cur && cur.warm), text: (function () { var c = current(); return c ? c.line.text : ''; })(), idle: cur ? Math.round(cur.idle) : 0, t: cur ? Math.round(cur.t) : 0 };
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
