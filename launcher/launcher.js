/*
 * ランチャー「ほしぞら けいさん」の本体。仕様は docs/spec-launcher.md。
 *   場面（__KG.state().scene）: who（だれが あそぶ？）/ warmup（ゆびならし）/ home / growth（せいちょうノート）/ parent（おうちの人へ）
 *   押せるもの（data-kg-act）: player-aoi / player-yuki / player-guest / guest-grade-2 / guest-grade-5 / hint-close / parent /
 *                              game-zuba / game-nobori / growth / switch / skip / back / confirm-yes / confirm-no
 *
 * ここで決めたこと:
 * - 起動したら「だれが あそぶ？」。ゲームから帰ってきたとき（このタブから きょうゲームへ出かけた印が sessionStorage にある、
 *   または URL に #home か ?player= がある）は、えらび直さずにその人のホームを出す。
 * - プレイヤーのカードは指を離したときに決まる（iOS が音を鳴らしてよいと認めるのは指を離した瞬間から）。
 *   音は KG.Audio.ready を見ずに頼む（解錠と同じタップで鳴る）。
 * - ゆびならし：3けた・3けた・4けたの数（10打。0〜9 が1回ずつ）。画面の数字をそのまま打つ。判定は本物の KG.Judge（まちがえたら最初から）。
 *   数字の台とテンキーは、ズバッとの式・テンキーと同じ場所・同じ大きさ（ほしのぼりとも 15px まで）。指に おぼえさせた場所が、次の画面でずれない。
 *   2つ目からの「キーとキーの間隔」の中央値を profile.learn.keyMs に入れる（1つ目はキーの場所を光らせて教えるので測らない）。
 *   すんだ印は profile.games.launcher.warm。もう記録のある人（10問以上）には出さない。
 * - 「だれが あそぶ？」のカードに数字は出さない（きょうだいを並べて比べさせない）。きょう遊んだ人に小さな星のしるしが付くだけ。
 * - ホームのカードは「きょうの手がら」と「つぎの めあて」を出す所：
 *     2行目 … はじめての子には説明、遊んだことのある子には つぎの めあて（KG.LauncherGames.next。「つぎは くさはら・二の とりで」「きのうの じぶん 517mを こえよう」）。
 *             ほしのぼりの なかまが遠い日は、たびの進みを細い棒で添える。
 *     札1   … 自己ベスト（KG.Growth.gameRecord）。きょう こえた日は金色の「しんきろく！」が1日残る。
 *             きょうの いちばんが自己ベストの8割以上なら「じこベスト ◯こ　あと ◯こで こえる！」（数はゲームの結果の画面と同じ）。低い回の数は出さない（ホームを「負けを見せる所」にしない）。
 *     札2   … きょう まだ遊んでいなければ「きのう ◯こ」（その日の いちばん。自己ベストと同じ数なら出さない）。
 *             きょう遊んで、新記録も「あと ◯で こえる！」も出ないときは、きょう本当にあったことを1つ（KG.LauncherDay.facts。「7×8を とりかえした！」「わり算に ほしが ついた！」）。
 *             ていねいに解いた子ほど高さがのびず、増えた問題数のほかは何も変わらない回が、その日の1回目の3〜5割あった。何も無い日は出さない（無理にほめない）。
 *     札3   … きょうの復習。数はゲームの地図・待機画面と同じ（KG.Growth.model().review ＝ KG.Learn.peekBack）。朝は、かならず もどってくる式の名前も言う
 *             （「きょう もどってくる 7×8丸 ほか 2人」）。「あと ◯人」は、その日いちばん少なくなったときだけ。0になったら「みんな もどった！ あしたは ◯人」。
 *             一度も遊んでいないゲームには出さない（だれが もどってくるのか、まだ知らない）。復習は2本のゲームで共通。
 *   見出し絵には、ゲーム本体の主人公・キャラクターが、いまの着がえで出る（KG.LauncherGames.look）。
 * - 名前の横は、きょうの問題数。朝は「きのう：2のだん 3.2 → 2.6びょう！」（きのうの みてみてカードの1行。良い知らせの無い日だけ問題数）。
 * - 「せいちょうノート」のボタンは、きょうの良い知らせのカードができて まだ見ていないあいだ「きょうの カード：◯◯」。
 * - 開いたまま置いた iPad：さいごに さわってから20分以上たつか日付が変わったら「だれが あそぶ？」から（姉妹が代わっても、前の子のまま遊ばない）。
 *   決まりは launcher/away.js の1か所（2本のゲームでも同じ）。それより短ければ、ホームを今の数で描き直す。おうちの人のページは、そのまま（控えの貼り付けの途中で戻さない）。
 * - ゲームへ行く前に、そのページがあるかを確かめる（無いときは「じゅんびちゅう」と出して、行き止まりのページへ行かない）。
 */
(function () {
  'use strict';
  var KG = window.KG, P = KG.Platform, S = KG.Store, L = KG.Learn, A = KG.Audio, Art = KG.LauncherArt, TX = KG.LauncherText, Games = KG.LauncherGames, Day = KG.LauncherDay;
  var doc = document;
  var app = doc.getElementById('app');
  var $ = function (id) { return doc.getElementById(id); };

  P.init({ orientation: 'landscape' });

  // ------------------------------------------------------------ 小道具
  function h(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  function btn(cls, actName, text) {
    var b = h('button', cls, text);
    b.type = 'button';
    if (actName) b.setAttribute('data-kg-act', actName);
    return b;
  }
  function ico(name, color, cls) { var c = h('canvas', cls || ''); Art.icon(c, name, color); return c; }
  function comma(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function now() { return performance.now(); }
  function safe(fn) { try { return fn(); } catch (e) { return null; } }
  function grade() { return profile ? profile.grade : 2; }
  function t(key, vars) { return TX.t(key, grade(), vars); }

  // ------------------------------------------------------------ 状態
  var scene = 'who';
  var profile = null;
  var events = [];
  var stats = { n: 0, ok: 0, miss: 0, combo: 0, score: 0 };
  var warm = null;                       // ゆびならしの状態
  var note = null;                       // せいちょうノート（KG.Growth.render の戻り値）
  var parentFrom = 'who';
  var sky = null;
  var artJobs = [];                      // 大きさが変わったら描き直す絵
  var PREF_KEY = 'kg1:launcher', BACK_KEY = KG.Away.OUT_KEY;
  var prefs = safe(function () { return JSON.parse(localStorage.getItem(PREF_KEY)); }) || {};
  function savePrefs() { safe(function () { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); }); }

  function log(type, extra) {
    var e = extra || {};
    e.t = now();
    e.type = type;
    events.push(e);
    if (events.length > 2000) events.splice(0, 200);
  }

  window.__KG = {
    game: 'launcher',
    state: function () {
      var pr = null, w = warm;
      if (scene === 'warmup' && w && w.problem) {
        pr = { key: w.problem.key, text: w.problem.text, keys: w.problem.answer.keys.slice(), tier: 'sure', review: false,
          skill: 'warmup', revealed: false, shownAt: w.shownAt, timed: false };
      }
      return {
        scene: scene,
        player: profile ? profile.id : null,
        problem: pr,
        typed: pr && w.judge ? w.judge.count : 0,
        accepting: !!pr && w.accepting && !P.paused && now() >= w.judge.ignoreUntil,
        stats: { n: stats.n, ok: stats.ok, miss: stats.miss, combo: stats.combo, score: stats.score },
      };
    },
    events: events,
    perf: P.perf,
  };

  // ------------------------------------------------------------ 音（ready を見ない。鳴らせないときはエンジンが黙って捨てる）
  var sfx = {
    tap: function () { A.ui('tap'); },
    select: function () { A.ui('select'); },
    back: function () { A.ui('back'); },
    ok: function () { A.ui('ok'); },
    ng: function () { A.ui('ng'); },
    // プレイヤーごとに少しちがう「きらーん」
    player: function (id) {
      var notes = id === 'yuki' ? ['D5', 'F#5', 'A5', 'D6', 'F#6'] : id === 'guest' ? ['E5', 'G5', 'B5', 'E6'] : ['C5', 'E5', 'G5', 'C6', 'E6'];
      A.arp(notes, 0.055, { preset: 'bell', vol: 0.26, reverb: 0.25 });
      A.noise({ dur: 0.02, release: 0.3, vol: 0.07, filter: { type: 'bandpass', freq: 2500, q: 1.5, slideTo: 9000 } });
    },
    whoosh: function () { A.noise({ color: 'pink', dur: 0.03, attack: 0.02, release: 0.2, vol: 0.1, filter: { type: 'bandpass', freq: 600, q: 1.2, slideTo: 3600 } }); },
    go: function () {
      A.hit({ kind: 'pop', power: 0.8, combo: 5 });
      A.run('C5', 7, 0.04, { preset: 'bell', vol: 0.2, cresc: 0.5, delay: 0.04 });
    },
    key: function (i) { A.key(i); },
    numDone: function (k) { A.hit({ kind: 'chime', power: 0.45 + k * 0.1, combo: k * 2 }); },
    warmDone: function () { A.phrase('C5 E5 G5 C6 | E6+G6+C7! - - .', { bpm: 168, div: 2, inst: 'bell', vol: 0.9 }); },
    miss: function () { A.miss({ vol: 0.8 }); },
    open: function () { A.arp(['G4', 'C5', 'E5'], 0.05, { preset: 'marimba', vol: 0.24 }); },
  };
  Object.keys(sfx).forEach(function (k) {
    var f = sfx[k];
    sfx[k] = function (a) { try { f(a); } catch (e) { /* 音が出なくても続行 */ } };
  });
  P.setTapSound(sfx.tap);

  // 小さく流れるオルゴール（最初のタップで鳴りはじめる）
  var bgm = safe(function () {
    return A.seq({
      bpm: 76, div: 2, vol: 0.5,
      tracks: {
        pad: { inst: { preset: 'pad', vol: 0.1 }, stride: 8, reverb: 0.3, notes: 'C4+E4+G4 A3+C4+E4 F3+A3+C4 G3+B3+D4' },
        box: { inst: { preset: 'bell', vol: 0.085 }, reverb: 0.4,
          notes: 'E5 G5 C6 G5 E5 G5 C6 . | E5 A5 C6 A5 E5 A5 C6 . | F5 A5 C6 A5 F5 A5 C6 . | D5 G5 B5 G5 D5 G5 B5 D6' },
        low: { inst: { preset: 'epiano', vol: 0.085 }, stride: 4, notes: 'C3 G3 | A2 E3 | F2 C3 | G2 D3' },
      },
    });
  });
  function applyVolume() {
    var s = profile ? profile.settings : { sfx: 1, bgm: 1 };
    safe(function () { A.setVolume({ sfx: s.sfx, bgm: s.bgm }); });
  }
  P.onPause(function () { safe(function () { A.pauseAll(); }); });
  P.onResume(function () { safe(function () { A.resumeAll(); }); comeBack(); });
  KG.Away.watch(longAway);

  // ------------------------------------------------------------ 場面の切り替え
  var SECTION = { who: 'who', home: 'home', warmup: 'warm', growth: 'growth', parent: 'parent' };
  function setScene(name) {
    if (scene === name && app.getAttribute('data-scene') === name) return;
    scene = name;
    app.setAttribute('data-scene', name);
    var sec = $(SECTION[name]);
    sec.classList.remove('lc-enter');
    void sec.offsetWidth;                  // アニメーションをかけ直す
    sec.classList.add('lc-enter');
    P.tapGuard(300);                       // 切り替え直後に、同じ場所へ出たボタンを押してしまわないように
    if (sky) sky.setActive(true);
    log('scene', { scene: name });
    requestAnimationFrame(redrawArt);
  }

  function redrawArt() {
    artJobs = artJobs.filter(function (j) { return j.el.isConnected !== false; });
    artJobs.forEach(function (j) {
      var r = j.el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;                    // 見えていない場面の絵は後で
      var key = Math.round(r.width) + 'x' + Math.round(r.height) + '@' + (window.devicePixelRatio || 1) + (j.rev || 0);
      if (j.key === key) return;
      j.key = key;
      j.draw(j.el);
    });
  }
  function art(el, draw) { artJobs.push({ el: el, draw: draw, key: '' }); return el; }
  window.addEventListener('resize', function () { requestAnimationFrame(redrawArt); });

  // 押した所から星がはじける
  function burstAt(el, o) {
    if (!sky || !el) return;
    var r = el.getBoundingClientRect();
    sky.burst(r.left + r.width / 2, r.top + r.height * (o && o.y != null ? o.y : 0.5), o);
  }

  var toastTimer = 0;
  function toast(text, ms) {
    var el = $('toast');
    el.textContent = text;
    el.classList.add('lc-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('lc-show'); }, ms || 2200);
  }

  // 確認（はい／やめる）。→ Promise<boolean>
  function confirmBox(o) {
    return new Promise(function (resolve) {
      var m = h('div', 'lc-modal'), d = h('div', 'lc-dialog'), row = h('div');
      var no = btn('kg-btn kg-btn-sub kg-btn-small', 'confirm-no', o.no || TX.t('no'));
      var yes = btn('kg-btn kg-btn-small' + (o.danger ? ' lc-danger' : ''), 'confirm-yes', o.yes || TX.t('yes'));
      function done(v) { if (m.parentNode) m.parentNode.removeChild(m); P.tapGuard(250); resolve(v); }
      P.onTap(no, function () { sfx.back(); done(false); }, { sound: false });
      P.onTap(yes, function () { done(true); }, { on: 'up' });
      P.onTap(m, function () {}, { sound: false });              // 後ろの画面を押させない
      add(m, add(d, h('h3', '', o.title), o.body ? h('p', '', o.body) : null, add(row, no, yes)));
      app.appendChild(m);
      P.tapGuard(300);
    });
  }

  // 「おうちの人へ」：1.5 秒の長押しで開く（子どもがまちがって開かないように）
  function parentLink(from) {
    var el = h('div', 'lc-plink'), timer = 0, pid = null;
    el.setAttribute('data-kg-act', 'parent');
    add(el, h('span', '', TX.t('parentLink')), h('small', '', TX.t('parentHold')), h('i'));
    function cancel(showHint) {
      if (!timer) return;
      clearTimeout(timer);
      timer = 0;
      pid = null;
      el.classList.remove('lc-hold');
      if (showHint) toast(TX.t('parentHint'), 1600);
    }
    el.addEventListener('pointerdown', function (e) {
      if (timer || (e.pointerType === 'mouse' && e.button !== 0)) return;
      pid = e.pointerId;
      el.classList.add('lc-hold');
      timer = setTimeout(function () {
        timer = 0;
        el.classList.remove('lc-hold');
        sfx.open();
        openParent(from);
      }, 1500);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
      el.addEventListener(type, function (e) { if (e.pointerId === pid) cancel(type === 'pointerup'); });
    });
    P.onPause(function () { cancel(false); });
    return el;
  }

  // ------------------------------------------------------------ だれが あそぶ？
  var guestGrade = 2;

  function buildWho() {
    var root = $('who');
    root.textContent = '';
    var logo = h('div', 'lc-logo'), lc = h('canvas');
    add(logo, art(lc, Art.logoStar), h('span', '', TX.t('app')));
    var players = h('div', 'lc-players');
    ['aoi', 'yuki'].forEach(function (id) {
      var pl = S.player(id), p = safe(function () { return S.load(id); });
      var sm = p ? safe(function () { return L.summary(p.learn, Date.now()); }) : null;
      var card = btn('lc-player', 'player-' + id), em = h('canvas', 'lc-emblem');
      card.setAttribute('data-p', id);
      art(em, function (c) { Art.emblem(c, id); });
      add(card, em, h('div', 'lc-pname', pl.name));
      // きょう遊んだ人に、小さな星のしるし（数字は出さない。数字は、えらんだあとのホームとノートにだけ）
      if (sm && sm.today.n > 0) {
        var mark = h('canvas', 'lc-today');
        card.appendChild(art(mark, function (c) {
          var q = Art.prep(c);
          Art.star(q.c, q.w / 2, q.h / 2, q.w * 0.47, '#ffffff', 0.18);
          Art.star(q.c, q.w / 2, q.h / 2, q.w * 0.35, '#ffd34d', 0.18);
        }));
      }
      P.onTap(card, function () { choose(id, card); }, { on: 'up', sound: false });
      players.appendChild(card);
    });

    // おためし（学年をえらべる）
    var gp = safe(function () { return S.load('guest'); });
    guestGrade = gp && gp.grade >= 5 ? 5 : 2;
    var guest = h('div', 'lc-guest'), gb = btn('kg-btn kg-btn-small', 'player-guest', TX.t('guest')), seg = h('div', 'lc-seg'), segs = {};
    [2, 5].forEach(function (g) {
      var b = btn(g === guestGrade ? 'lc-on' : '', 'guest-grade-' + g, TX.t('grade' + g));
      segs[g] = b;
      P.onTap(b, function () {
        guestGrade = g;
        segs[2].classList.toggle('lc-on', g === 2);
        segs[5].classList.toggle('lc-on', g === 5);
      });
      seg.appendChild(b);
    });
    P.onTap(gb, function () { choose('guest', gb); }, { on: 'up', sound: false });
    add(guest, gb, seg);

    add(root, logo, h('div', 'lc-ask', TX.t('who')), players, guest, parentLink('who'));

    // 記録が残せない設定のときは、いちばん上で知らせる（理由と直し方は おうちの人へ のページ）
    if (!S.canSave()) root.appendChild(h('div', 'lc-hint lc-warn', TX.t('noSave')));
    // ホーム画面から開いていないときの、ひとこと（消せる。くわしくは おうちの人へ）
    else if (!P.isStandalone() && !prefs.hint) {
      var hint = h('div', 'lc-hint'), x = btn('lc-x', 'hint-close');
      x.appendChild(ico('close', '#fff'));
      P.onTap(x, function () { prefs.hint = 1; savePrefs(); if (hint.parentNode) hint.parentNode.removeChild(hint); });
      root.appendChild(add(hint, h('span', '', TX.t('a2hs')), x));
    }
  }

  function choose(id, el) {
    if (scene !== 'who') return;
    safe(function () { A.unlock(); });
    sfx.player(id);
    burstAt(el, { n: 26, color: id === 'yuki' ? 'violet' : id === 'guest' ? 'mint' : 'blue', power: 1.25, y: 0.35 });
    S.setCurrentId(id);
    profile = S.load(id);
    if (id === 'guest' && profile.grade !== guestGrade) { S.setGrade(profile, guestGrade); S.save(profile); }
    log('player', { player: id, grade: profile.grade });
    afterChoose();
  }

  function launcherData() { return S.game(profile, 'launcher', { warm: 0 }); }
  function dayOf(ms) { return KG.Growth.util.dayKey(ms); }

  // 長く はなれていた（launcher/away.js）：だれが遊ぶかを聞き直す。おうちの人のページと、もう出ている「だれが あそぶ？」は そのまま
  function longAway() {
    if (launching || scene === 'parent' || scene === 'who') return false;
    closeNote(); closeWarmup(); switchPlayer();
    return true;
  }
  // 画面を隠して もどってきた：数と「きょう遊んだ」の星を、いまのものに描き直す
  function comeBack() {
    if (launching) return;
    if (scene === 'who') buildWho(); else if (scene === 'home') enterHome();
  }

  function afterChoose() {
    app.setAttribute('data-p', profile.id);
    applyVolume();
    var d = launcherData(), n = safe(function () { return KG.Learn.summary(profile.learn, Date.now()).totals.n; }) || 0;
    if (P.query('warm') === '1' || (!d.warm && n < 10)) startWarmup();
    else enterHome();
  }

  // ------------------------------------------------------------ ホーム
  var CARDS = [
    { id: 'zuba', cls: 'a', title: 'gameA', sub: 'gameASub', art: Art.gameA, url: 'zuba/' },
    { id: 'nobori', cls: 'b', title: 'gameB', sub: 'gameBSub', art: Art.gameB, url: 'nobori/' }
  ];

  // 1行に入りきらない文は、字を少し小さくする（「つぎは こなゆきの ゆうなぎの うみ・二の とりで」）。全角 max 文字まで そのまま（size ＝ いつもの字の大きさ）
  function fitLine(el, max, size) {
    var n = Day.widthOf(el.textContent);
    if (n > max) el.style.fontSize = 'calc(var(--u) * ' + Math.max(15, size * max / n).toFixed(1) + ')';
    return el;
  }

  function gameCard(q, rec, rv, m, now, facts) {
    var X = q.cls.toUpperCase(), look = Games.look(q.id, profile), gold = null, played = rec.plays > 0 || rec.best > 0;
    var card = btn('lc-game lc-game-' + q.cls, 'game-' + q.id), artBox = h('div', 'lc-game-art'), cv = h('canvas');
    var info = h('div', 'lc-game-info'), meta = h('div', 'lc-game-meta'), go = h('div', 'lc-game-go');
    art(cv, function (c) { q.art(c, look); });
    go.appendChild(ico('play', '#7a3d00'));
    function chip(label, val, cls) { var sp = h('span', cls || '', label); if (val != null) sp.appendChild(h('b', '', val)); meta.appendChild(sp); return sp; }
    function amount(n) { return t('best' + X, { n: comma(n) }); }
    if (rec.isNew || rec.first) {
      gold = chip(t(rec.isNew ? 'bestNew' : 'bestFirst'), amount(rec.best), 'lc-new');
      gold.insertBefore(ico('star', '#d26a00'), gold.firstChild);
    } else if (rec.best > 0) {
      var bc = chip(t('best'), amount(rec.best));
      if (Day.isNear(rec)) bc.appendChild(h('i', '', t('near' + X, { n: comma(rec.best - rec.today + 1) })));
    } else chip(t('noBest'));
    if (!rec.today && rec.last && rec.last.score < rec.best) chip(t(rec.last.ago === 1 ? 'lastYesterday' : 'lastBefore'), amount(rec.last.score));
    if (facts[q.id]) meta.appendChild(add(h('span', 'lc-fact'), ico('star', '#ffcf3a'), doc.createTextNode(facts[q.id])));
    var due = played ? Day.due(X, rv, m.today.n > 0, grade(), /とりかえした|とり返した|みがいた/.test(facts[q.id] || '')) : null, next = Games.next(q.id, profile, now);
    if (due) chip(due.text, null, due.done ? 'lc-done' : 'lc-due');
    if (next.lap) meta.insertBefore(h('span', 'lc-lap', next.lap), meta.firstChild);
    var sub = h('div', 'lc-game-sub' + (next.text ? ' lc-goal' : ''), next.text || t(q.sub));
    if (next.text) fitLine(sub, 21, 19);
    add(info, go, h('div', 'lc-game-title', t(q.title)), sub);
    if (next.tabi) {
      var bar = h('div', 'lc-tabi'), fill = h('i');
      fill.style.width = (3 + 97 * next.tabi.frac) + '%';
      add(info, add(bar, add(h('span'), fill), h('small', '', next.tabi.text)));
    }
    add(info, meta);
    add(card, add(artBox, cv), info);
    P.onTap(card, function () { launch(q.url, card, q.cls); }, { sound: false });
    return { el: card, gold: rec.isNew ? gold : null, score: rec.best };
  }

  function enterHome() {
    var root = $('home'), now = Date.now(), d = launcherData(), key = dayOf(now), G = KG.Growth;
    if (!d.base || d.base.k !== key) { d.base = { k: key, v: Games.base(profile) }; S.saveSoon(profile); }    // 日付の無い数（おうかん）の朝の控え
    if (d.due) delete d.due;                                                     // 前の版の、復習の控え（いまは KG.Growth が持つ）
    if (safe(function () { return G.snapshot(profile, now); })) S.saveSoon(profile);
    var m = G.model(profile, now), kanji = m.kanji, cards = (profile.games.growth || {}).cards || [];
    root.textContent = '';
    root.setAttribute('data-p', profile.id);

    var bar = h('div', 'lc-hbar'), me = h('div', 'lc-me'), em = h('canvas');
    art(em, function (c) { Art.emblem(c, profile.id); });
    add(me, em, h('b', '', profile.name));
    var sw = btn('kg-btn kg-btn-sub kg-btn-small', 'switch');
    add(sw, ico('people', '#2a3063', 'lc-btn-ico'), h('span', '', t('switchPlayer')));
    P.onTap(sw, function () { sfx.back(); switchPlayer(); }, { sound: false });
    add(bar, me, fitLine(h('span', 'lc-chip', Day.head(m, cards, now)), 21, 21), sw);

    var games = h('div', 'lc-games'), party = [], recs = {};
    CARDS.forEach(function (q) { recs[q.id] = G.gameRecord(profile, q.id, now); });
    var facts = safe(function () { return Day.facts(profile, recs, m, now, d.base.v); }) || {};
    d.cele = d.cele || {};
    CARDS.forEach(function (q) {
      var g = gameCard(q, recs[q.id], m.review, m, now, facts);
      games.appendChild(g.el);
      // しんきろくの札は、はじめて見せる1回だけ、星がはじける
      if (g.gold && d.cele[q.id] !== g.score) { d.cele[q.id] = g.score; party.push(g.gold); S.saveSoon(profile); }
    });

    var foot = h('div', 'lc-hfoot'), nb = btn('kg-btn lc-note', 'growth'), label = h('span', '', t('growth'));
    // きょうの良い知らせのカードができていて、まだ見ていなければ、その1行を出す（遊んだことが、ノートにつながって見える。毎日ちがう文になる）
    var top = cards[0], mark = top && top.d === key ? JSON.stringify(top) : '', fresh = !!mark && d.card !== mark;
    label.appendChild(h('small', fresh ? 'lc-fresh' : '', fresh ? t('growthNew', { s: Day.cardLine(top, kanji) }) : t('growthSub')));
    add(nb, ico('note', '#e2620a'), label);
    P.onTap(nb, function () { sfx.open(); if (fresh) { d.card = mark; S.saveSoon(profile); } openGrowth(); }, { sound: false });
    add(foot, nb, parentLink('home'));

    add(root, bar, games, foot);
    setScene('home');
    if (party.length) setTimeout(function () {
      if (scene === 'home') party.forEach(function (e) { e.classList.add('lc-pop'); burstAt(e, { n: 34, color: 'gold', power: 1.3 }); });
    }, 450);
  }

  function switchPlayer() {
    KG.Away.forget();
    S.flush();
    buildWho();
    setScene('who');
  }

  var launching = false;
  function launch(url, card, kind) {
    if (launching) return;
    launching = true;
    sfx.go();
    burstAt(card, { n: 30, color: kind === 'a' ? 'gold' : 'blue', power: 1.4, y: 0.4 });
    card.classList.add('lc-launch');
    log('launch', { url: url });
    var animDone = false, exists = null;
    function settle() {
      if (!animDone || exists === null) return;
      if (exists) {
        safe(function () { sessionStorage.setItem(BACK_KEY, String(Date.now())); });
        P.go(url);
        setTimeout(function () { launching = false; card.classList.remove('lc-launch'); }, 2000);
      } else {
        launching = false;
        card.classList.remove('lc-launch');
        sfx.ng();
        toast(t('notReady'));
      }
    }
    setTimeout(function () { animDone = true; settle(); }, 380);
    // ページが無い（作りかけ・置きわすれ）ときに、行き止まりへ行かない。オフラインのときは sw.js がキャッシュから答える
    // （確かめる先は、このあと実際に開くのと同じ URL。sw.js が先に控えているのもこの URL）
    var timer = setTimeout(function () { if (exists === null) { exists = false; settle(); } }, 4000);
    safe(function () {
      fetch(url, { method: 'GET', cache: 'no-cache' }).then(function (r) { clearTimeout(timer); exists = !!r.ok; settle(); },
        function () { clearTimeout(timer); exists = false; settle(); });
    });
  }

  // ------------------------------------------------------------ ゆびならし
  // 3けた・3けた・4けたの3つ。0〜9 が ちょうど1回ずつ出る（同じ数の中に同じ数字は無い）。0 から始めない
  var WARM = [3, 3, 4];
  function warmNumbers() {
    var ds = '0123456789'.split(''), i, j, x;
    for (i = ds.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); x = ds[i]; ds[i] = ds[j]; ds[j] = x; }
    return WARM.map(function (n) {
      var g = ds.splice(0, n);
      if (g[0] === '0') { g[0] = g[1]; g[1] = '0'; }
      return g.join('');
    });
  }

  function startWarmup() {
    var root = $('warm');
    root.textContent = '';
    root.setAttribute('data-side', profile.settings.padSide === 'left' ? 'left' : 'right');
    var main = h('div', 'lc-wmain'), panel = h('div', 'lc-wpanel'), msg = h('div', 'lc-wmsg'), prog = h('div', 'lc-wprog');
    var side = h('div', 'lc-wside'), padBox = h('div', 'lc-wpad'), padIn = h('div', 'lc-wpad-in'), skip = btn('kg-btn kg-btn-sub kg-btn-small lc-wskip', 'skip', t('skip'));
    WARM.forEach(function (n) { var g = h('span'); for (var i = 0; i < n; i++) g.appendChild(h('i')); prog.appendChild(g); });
    add(main, h('div', 'lc-wtitle', t('warmTitle')), h('div', 'lc-wsub', t('warmSub')), prog, msg, skip);
    add(root, main, add(side, panel, add(padBox, padIn)));
    stats = { n: 0, ok: 0, miss: 0, combo: 0, score: 0 };
    warm = { nums: warmNumbers(), i: -1, problem: null, judge: null, accepting: false, shownAt: 0, lastKeyAt: 0, gaps: [],
      panel: panel, msg: msg, prog: prog, tiles: [], pad: null, token: 0, pausedAt: 0 };
    setScene('warmup');
    warm.pad = KG.Pad.mount(padIn, { layout: profile.settings.padLayout, symbols: KG.Pad.symbolsFor(profile) });
    warm.pad.onKey(onWarmKey);
    P.onTap(skip, function () { sfx.back(); endWarmup(true); }, { sound: false });
    showWarm(0);
  }

  function showWarm(i) {
    var w = warm, s = w.nums[i];
    w.i = i;
    w.problem = { key: 'warm' + i + ':' + s, text: s, skill: 'warmup', tier: 'sure', answer: { type: 'int', keys: s.split(''), text: s, unit: '' } };
    w.judge = KG.Judge.create(w.problem);
    w.panel.textContent = '';
    w.panel.setAttribute('data-n', s.length);
    w.tiles = s.split('').map(function (d) { var tile = h('div', 'lc-wd', d); w.panel.appendChild(tile); return tile; });
    w.tiles[0].classList.add('lc-next');
    w.lastKeyAt = 0;
    w.shownAt = now();
    w.accepting = true;
    w.token++;
    w.pad.hint(i === 0 ? w.judge.expected : null);                // 1つ目だけ、キーの場所を光らせて教える
    log('problem', { key: w.problem.key, text: s, tier: 'sure', skill: 'warmup' });
  }

  function warmTiles(count, ng) {
    var w = warm;
    w.tiles.forEach(function (tile, j) {
      tile.className = 'lc-wd' + (j < count ? ' lc-done' : j === count ? ' lc-next' : '') + (ng ? ' lc-ng' : '');
    });
    for (var j = 0; j < w.tiles.length; j++) w.prog.children[w.i].children[j].classList.toggle('lc-on', j < count);
    if (ng) setTimeout(function () { if (warm === w) w.tiles.forEach(function (tile) { tile.classList.remove('lc-ng'); }); }, 260);
  }

  function onWarmKey(key) {
    var w = warm;
    if (scene !== 'warmup' || !w || !w.accepting || P.paused) { log('key', { key: key, accepted: false }); return; }
    var tm = now(), r = w.judge.press(key, tm);
    log('key', { key: key, accepted: r.status === 'ok' });
    if (r.status === 'ok') {
      warmTiles(w.judge.count, false);
      sfx.key(w.judge.count - 1);
      burstAt(w.tiles[w.judge.count - 1], { n: 5, color: 'gold', power: 0.6, size: 0.8 });
      if (w.lastKeyAt && w.i > 0) w.gaps.push(tm - w.lastKeyAt);
      w.lastKeyAt = tm;
      w.msg.textContent = '';
      if (w.i === 0) w.pad.hint(r.done ? null : w.judge.expected);
      if (r.done) warmCorrect(tm);
    } else if (r.status === 'miss') {
      stats.miss++;
      stats.combo = 0;
      w.lastKeyAt = 0;
      warmTiles(0, true);
      w.pad.flash(key, 'ng');
      sfx.miss();
      w.msg.textContent = t('warmMiss');
      if (w.i === 0) w.pad.hint(w.judge.expected);
      log('miss', { key: key, problemKey: w.problem.key, expected: r.expected, misses: w.judge.misses });
    } else if (r.status === 'order') {
      w.lastKeyAt = 0;
      warmTiles(0, false);
      w.msg.textContent = t('warmOrder');
      log('order', { key: key });
    } else if (r.status === 'ignored') log('ignored', { key: key });
  }

  function warmCorrect(tm) {
    var w = warm, clean = w.judge.misses === 0;
    w.accepting = false;
    stats.n++;
    if (clean) { stats.ok++; stats.combo++; } else stats.combo = 0;
    sfx.numDone(w.i);
    burstAt(w.panel, { n: 14, color: 'gold', power: 1 });
    var last = w.i >= WARM.length - 1;
    w.msg.textContent = last ? t('warmDone') : t('warmGood');
    log('correct', { key: w.problem.key, ms: Math.round(tm - w.shownAt), rank: null, misses: w.judge.misses });
    var token = w.token;
    if (!last) setTimeout(function () { if (warm === w && w.token === token && scene === 'warmup') showWarm(w.i + 1); }, 120);
    else {
      w.problem = null;
      sfx.warmDone();
      burstAt(w.prog, { n: 40, color: 'gold', power: 1.6 });
      setTimeout(function () { if (warm === w) endWarmup(false); }, 850);
    }
  }

  function closeWarmup() {
    var w = warm;
    warm = null;
    if (w && w.pad) safe(function () { w.pad.destroy(); });
    return w;
  }
  function endWarmup(skipped) {
    var d = launcherData(), w = closeWarmup();
    if (!w) return;
    d.warm = 1;
    if (!skipped && w.gaps.length >= 3) {
      var g = w.gaps.slice().sort(function (a, b) { return a - b; }), med = g[g.length >> 1];
      var keyMs = Math.round(clamp(med, 150, 900));
      profile.learn.keyMs = keyMs;
      d.keyMs = keyMs;
      log('warmup', { keyMs: keyMs, samples: g.length });
    } else log('warmup', { skipped: !!skipped, samples: w.gaps.length });
    S.save(profile);
    enterHome();
  }

  // 一時停止をまたいだ間隔は測らない
  P.onResume(function () { if (warm) { warm.lastKeyAt = 0; warm.shownAt = now(); } });

  // ------------------------------------------------------------ せいちょうノート
  function closeNote() { if (note) { note.destroy(); note = null; } }
  function openGrowth(tab) {
    var root = $('growth');
    closeNote();
    root.textContent = '';
    var box = h('div');
    root.appendChild(box);
    setScene('growth');
    note = KG.Growth.render(box, profile, {
      tab: tab || 'mite',
      onBack: function () { closeNote(); enterHome(); },
      sound: function (kind) { (sfx[kind] || sfx.tap)(); },
    });
  }

  // ------------------------------------------------------------ おうちの人へ
  function openParent(from) {
    parentFrom = from === 'home' && profile ? 'home' : 'who';
    var root = $('parent');
    root.textContent = '';
    setScene('parent');
    KG.LauncherParent.open(root, {
      profile: profile,
      toast: toast,
      confirm: confirmBox,
      sfx: sfx,
      close: function (dirty) {
        root.textContent = '';
        if (dirty) {
          // 記録を読み込んだ・消したあとは、古い内容を持ったまま続けない
          KG.Away.forget();
          profile = null;
          buildWho();
          setScene('who');
          return;
        }
        if (parentFrom === 'home') { applyVolume(); enterHome(); } else { buildWho(); setScene('who'); }
      },
    });
  }

  // ------------------------------------------------------------ はじまり
  sky = Art.sky($('sky'), $('fx'));
  buildWho();
  P.loadFonts(['KG Round', 'KG Pop', 'KG Impact'], 2500).then(function () {
    artJobs.forEach(function (j) { j.rev = (j.rev || 0) + 1; });   // 文字の入った絵を、書体が入ってから描き直す
    redrawArt();
  });
  requestAnimationFrame(redrawArt);
  setTimeout(Games.prepare, 1200);
  if (bgm) safe(function () { bgm.start({ fadeIn: 1.5 }); });

  // 画面のどこをさわっても、小さな星がこぼれる（ボタンは自分の音と星を出す）
  doc.addEventListener('pointerdown', function (e) {
    if (!sky || scene === 'parent' || scene === 'growth') return;
    sky.burst(e.clientX, e.clientY, { n: 4, color: 'white', power: 0.45, size: 0.7 });
  }, true);

  (function start() {
    var cur = S.getCurrentId();
    // ゲームへ出かけたのが きょうなら、その人のホームへ。前の日に出かけたまま（ゲームを開いたまま 置いてあった）・長く置いてあった間に読み直された（KG.Away.stale）なら、えらび直す
    var back = safe(function () { return dayOf(+sessionStorage.getItem(BACK_KEY)) === dayOf(Date.now()); }) || location.hash === '#home' ||
      /[?&]player=/.test(location.search) || !!P.query('scene');
    if (!cur || !back || KG.Away.stale) { log('scene', { scene: 'who' }); return; }
    profile = S.load(cur);
    app.setAttribute('data-p', profile.id);
    applyVolume();
    var want = P.query('scene');
    if (P.query('warm') === '1') startWarmup();
    else if (want === 'growth') { enterHome(); openGrowth(P.query('tab')); }
    else if (want === 'parent') { enterHome(); openParent('home'); }
    else enterHome();
  })();

  // ------------------------------------------------------------ ホーム画面に追加したときのオフライン対応
  // 開発サーバ（localhost）では登録しない（テストを古いキャッシュで狂わせないため）
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) &&
      !/^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/.test(location.hostname)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* 登録できなくても遊べる */ });
    });
  }
})();
