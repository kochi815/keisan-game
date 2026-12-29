/*
 * ランチャー「ほしぞら けいさん」の本体。仕様は docs/spec-final3.md 5章（正）・docs/spec-final2.md 5章・docs/spec-launcher.md。
 *   場面（__KG.state().scene）: who（だれが あそぶ？）/ band（ともだちの学年えらび）/ home / growth（小2まで＝絵にっき・小5＝成長ノート）/ parent（おうちの人へ）
 *   押せるもの（data-kg-act）: player-aoi / player-yuki / player-guest / hint-close / parent /
 *                              band-12 / band-34 / band-56 / band-keep / band（学年を かえる）/
 *                              game-zuba / game-nobori / toku-<id> / honban-go / drill-go（小5の特訓と力だめし）/ level-auto / level-hard / level-exam（小5の むずかしさ）/ growth / switch / lend（ともだちに かす）/ back / ask-yes / ask-no（人ちがいの確認）/ dan-go（九九の表の「この だんを やる！」）/ confirm-yes / confirm-no
 *
 * ここで決めたこと:
 * - 起動したら「だれが あそぶ？」。ゲームから帰ってきたとき（このタブから きょうゲームへ出かけた印が sessionStorage にある、
 *   または URL に #home か ?player= がある）は、えらび直さずにその人のホームを出す。
 * - 名前を押したら、すぐホーム（ゆびならしは やめた：6人中4人が、ここで「べんきょうだ」と気づいた。指の速さは、ゲームの1問目から KG.Learn が測る）。
 * - プレイヤーのカードは指を離したときに決まる（iOS が音を鳴らしてよいと認めるのは指を離した瞬間から）。
 *   音は KG.Audio.ready を見ずに頼む（解錠と同じタップで鳴る）。
 * - カードは3枚：あおい・ゆき・ともだち（保存は今までの guest）。ともだちは はじめに1回だけ、学年を絵のボタンでえらぶ（KG.Learn.trial）。
 *   同じ日のうちは つづきから、日が変わったら「まえの つづき」と学年えらびを出す（別の友だちかもしれない）。学年を えらぶと、いつも まっさらから始まる。
 *   学年えらびは、出てから 0.9 秒は押せない（カードが うすく、そのあと ぱっと明るくなる）。「ともだち」のカードと同じ場所には、押しても進まない わっかの星を置く（つづけて押した3年生が 5・6年に入っていた）。
 * - 「ともだちに かす」（あおい・ゆきのホームの左下）：押すと学年えらびへ。ともだちのホームでは「ひとを かえる」が「あおいに かえす」に変わり、押すと「だれが あそぶ？」へ。
 *   貸さずに そのまま渡すと、姉妹の名前のまま遊んで、主人公と記録が変わっていた。
 * - 「だれが あそぶ？」のカードに数字は出さない（きょうだいを並べて比べさせない）。きょう遊んだ人に小さな星のしるしが付くだけ。
 * - ホームのいちばん上に、だれの画面か（しるしと名前）と「ひとを かえる」を ならべる（友だちが まちがえて姉妹の名前を押しても、すぐ気づいて もどれる）。
 * - ホームのカードは「きょうの手がら」と「つぎの めあて」を出す所。何を言うかは launcher/day.js（1枚に めあて1行と札1つ。ズバッとだけ復習の札）：
 *     2行目 … はじめての子には説明、遊んだことのある子には つぎの めあて（KG.LauncherGames.next）。棒は、その行と同じ めあての進みだけ。
 *     札   … きょう 自己ベストを こえた日は、金色の「しんきろく！」が1日残る。低い回の数は出さない（ホームを「負けを見せる所」にしない）。
 *   見出し絵には、ゲーム本体の主人公・キャラクターが、いまの着がえで出る（KG.LauncherGames.look）。うしろの空と見出し絵は、小2＝さくらの朝、小5＝天の川の夜。
 * - 小5のホームには、はじめの日から「じっくり特訓（時計なし・15問）」と「力だめし」（launcher/toku.js。nobori/index.html?go=toku:<id>・?go=honban・?go=ta。受けるのは ほしのぼり）。
 * - ゲームへ入る所は launch() の1か所：名前を押さずに開いていたホームなら 人ちがいの確認（launcher/ask.js）→ その日の控え（KG.Store.snapDay。おうちの人ページの「きょうの分を なかったことに する」で戻す所）→ 移動。
 *   URL に from=launcher を付ける（ゲームは「タップして スタート」を はさまない）。
 * - 九九の表の「この だんを やる！」は、いまの表の色を控えてから ?go=toku:kuku7&back=table へ。ゲームは ?open=table で もどしてくるので、表を開いて、光った ますを見せる（openTable）。
 * - 小2のホームには、秒・正答率・計算の名前を出さない（day.js）。
 * - 名前を1回おしただけでゲームまで進まない：ホームの絵を描き終えてから、もう一度 入力を止める（重い画面では、同じタップの click が
 *   1〜2秒おくれて届き、同じ場所に出たゲームのカードを押したことになっていた。P.tapGuard は「いまの時刻」から数えるので、描いている間に切れる）。
 * - ノートのボタンは、1回あそんでから出す（はじめの日に押すと、空のページばかりだった）。小2は「絵にっき」（まだ はっていないシールがあれば「あたらしい シール 3まい！」）、
 *   小5は「成長ノート」（いちばん ちぢんだ計算「通分 9.5→7.8秒！」。day.js の noteLine）。
 * - 小5のホームは、いつも同じ数のものを出す：足したら、同じ数だけ引く（第9版で足した むずかしさ・強敵の「あと◯」・特訓の級のかわりに、名前の横の1行・次の復習・赤い弱点3つ・丸10こ・力だめしの見出しを やめた）。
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
  function now() { return performance.now(); }
  function safe(fn) { try { return fn(); } catch (e) { return null; } }
  function grade() { return profile ? profile.grade : 2; }
  function t(key, vars) { return TX.t(key, grade(), vars); }

  // ------------------------------------------------------------ 状態
  var scene = 'who';
  var profile = null;
  var events = [];
  var stats = { n: 0, ok: 0, miss: 0, combo: 0, score: 0 };
  var note = null;                       // 絵にっき（KG.Diary.open）か 成長ノート（KG.Growth.render）の戻り値
  var parentFrom = 'who';
  var sky = null;
  var artJobs = [];                      // 大きさが変わったら描き直す絵
  var PREF_KEY = 'kg1:launcher', BACK_KEY = KG.Away.OUT_KEY, LEND_KEY = 'kg1:launcher:lend';      // LEND ＝ iPad を貸した人の id（sessionStorage。返すと消える）
  function lender() { var id = safe(function () { return sessionStorage.getItem(LEND_KEY); }); return id === 'aoi' || id === 'yuki' ? id : ''; }
  function setLender(id) { safe(function () { if (id) sessionStorage.setItem(LEND_KEY, id); else sessionStorage.removeItem(LEND_KEY); }); }
  function readPrefs() { return safe(function () { return JSON.parse(localStorage.getItem(PREF_KEY)); }) || {}; }
  var prefs = readPrefs();
  function savePref(k, v) { safe(function () { prefs = readPrefs(); prefs[k] = v; localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); }); }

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
      return {
        scene: scene,
        player: profile ? profile.id : null,
        problem: null,
        typed: 0,
        accepting: false,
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
    // 絵にっき：シールを はがす・はる、ページを めくる、さわると はねる
    peel: function () { A.noise({ dur: 0.05, release: 0.05, vol: 0.07, filter: { type: 'highpass', freq: 2600, q: 0.8, slideTo: 5200 } }); },
    stick: function () { A.hit({ kind: 'pop', power: 0.7, combo: 6 }); A.arp(['E6', 'A6'], 0.05, { preset: 'bell', vol: 0.16 }); },
    page: function () { A.noise({ color: 'pink', dur: 0.05, attack: 0.02, release: 0.16, vol: 0.12, filter: { type: 'bandpass', freq: 1500, q: 0.8, slideTo: 3800 } }); },
    boing: function () { A.arp(['C5', 'G5', 'E5'], 0.045, { preset: 'marimba', vol: 0.24 }); },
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
  var SECTION = { who: 'who', band: 'band', home: 'home', growth: 'growth', parent: 'parent' };
  function setScene(name) {
    if (scene === name && app.getAttribute('data-scene') === name) return;
    if (scene !== name) hush();
    scene = name;
    app.setAttribute('data-scene', name);
    var sec = $(SECTION[name]);
    sec.classList.remove('lc-enter');
    void sec.offsetWidth;                  // アニメーションをかけ直す
    sec.classList.add('lc-enter');
    P.tapGuard(300);                       // 切り替え直後に、同じ場所へ出たボタンを押してしまわないように
    if (sky) { sky.setActive(true); sky.mood(name === 'who' || name === 'band' || name === 'parent' || !profile ? 'who' : profile.grade >= 5 ? 'yoru' : 'asa'); }
    app.setAttribute('data-mood', name === 'home' || name === 'growth' ? grade() >= 5 ? 'yoru' : 'asa' : 'who');
    log('scene', { scene: name });
    requestAnimationFrame(function () { redrawArt(); P.tapGuard(300); });      // 絵を描くのに時間がかかっても、描き終わりから数える
  }

  // ホームの2枚のカードの、題と ▶ の高さをそろえる（札が1段と2段のカードが ならぶと、片方の題だけ下がって見えた）。絵の大きさが決まる前に呼ぶ
  function level() {
    var list = [].slice.call($('home').querySelectorAll('.lc-game-info')), top = 0;
    list.forEach(function (e) { e.style.minHeight = ''; });
    // 小5：札の右の棒が 入りきらずに下の段へ落ちるときは、棒をやめて「絵と 91%」だけに。それも入らなければ出さない（1段ふえると、カードの絵が低くなって 主人公が切れる）
    [].slice.call($('home').querySelectorAll('.lc-tabi-in')).forEach(function (b) {
      var chip = b.parentNode.firstChild;
      function fell() { return b.offsetTop >= chip.offsetTop + chip.offsetHeight; }
      b.classList.remove('lc-tabi-min', 'lc-tabi-no');
      if (chip !== b && fell()) { b.classList.add('lc-tabi-min'); if (fell()) b.classList.add('lc-tabi-no'); }
    });
    list.forEach(function (e) { top = Math.max(top, e.offsetHeight); });
    if (top) list.forEach(function (e) { e.style.minHeight = top + 'px'; });
  }
  function redrawArt() {
    level();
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
  function hush() { clearTimeout(toastTimer); $('toast').classList.remove('lc-show'); }      // 画面が替わったら、前の画面のひとことは消す
  function toast(text, ms, at) {                                   // at ＝ 出す所：'lc-top' 名前の横のボタンのすぐ下（むずかしさ）・'lc-up' 特訓の段のすぐ上（級が上がった）・なし（下のまん中）
    var el = $('toast');
    el.textContent = text;
    el.className = 'lc-toast' + (typeof at === 'string' ? ' ' + at : '');
    void el.offsetWidth;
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
  function buildWho() {
    var root = $('who');
    root.textContent = '';
    var logo = h('div', 'lc-logo'), lc = h('canvas');
    add(logo, art(lc, Art.logoStar), h('span', '', TX.t('app')));
    var players = h('div', 'lc-players');
    ['aoi', 'yuki', 'guest'].forEach(function (id) {
      var p = id === 'guest' ? null : safe(function () { return S.load(id); });
      var sm = p ? safe(function () { return L.summary(p.learn, Date.now()); }) : null;
      var card = btn('lc-player', 'player-' + id), em = h('canvas', 'lc-emblem');
      card.setAttribute('data-p', id);
      art(em, function (c) { Art.emblem(c, id); });
      add(card, em, h('div', 'lc-pname', KG.Away.nameOf(S.player(id))), id === 'guest' ? h('div', 'lc-psub', TX.t('guestSub')) : null);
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

    add(root, logo, h('div', 'lc-ask', TX.t('who')), players, parentLink('who'));

    // 記録が残せない設定のときは、いちばん上で知らせる（理由と直し方は おうちの人へ のページ）
    if (!S.canSave()) root.appendChild(h('div', 'lc-hint lc-warn', TX.t('noSave')));
    // ホーム画面から開いていないときの、ひとこと（消せる。くわしくは おうちの人へ）
    else if (!P.isStandalone() && !prefs.hint) {
      var hint = h('div', 'lc-hint'), x = btn('lc-x', 'hint-close');
      x.appendChild(ico('close', '#fff'));
      P.onTap(x, function () { savePref('hint', 1); if (hint.parentNode) hint.parentNode.removeChild(hint); });
      root.appendChild(add(hint, h('span', '', TX.t('a2hs')), x));
    }
  }

  function choose(id, el) {
    if (scene !== 'who') return;
    safe(function () { A.unlock(); });
    sfx.player(id);
    burstAt(el, { n: 26, color: id === 'yuki' ? 'violet' : id === 'guest' ? 'mint' : 'blue', power: 1.25, y: 0.35 });
    become(id);
    setLender('');
    KG.LauncherAsk.sure(id);                                       // 自分の名前を押した：ゲームに入るとき、もう一度は聞かない
    if (id === 'guest' && !sameFriend()) openBand(); else enterHome();
  }

  function become(id) {
    S.setCurrentId(id);
    profile = S.load(id);
    log('player', { player: id, grade: profile.grade });
    app.setAttribute('data-p', id);
    applyVolume();
  }

  // ------------------------------------------------------------ ともだち：学年えらび
  // iPad を貸す：いまの人の保存を書いて、ともだちに替わる。学年は いつも聞く（前に借りた子とは かぎらない）
  function lend() {
    var from = profile.id;
    log('lend', { from: from });
    S.flush();
    become('guest');
    setLender(from);
    openBand('lend');
  }
  function solved() { return safe(function () { return L.summary(profile.learn, Date.now()).totals.n; }) || 0; }
  function sameFriend() { var a = profile.sessions || [], last = a[a.length - 1]; return !!last && solved() > 0 && dayOf(last.t) === dayOf(Date.now()); }
  function bandName() { var b = L.BANDS.filter(function (x) { return x.id === (profile.learn && profile.learn.band); })[0]; return b ? b.name : profile.grade >= 5 ? L.BANDS[2].name : ''; }
  var BAND_WAIT = 900;                                              // 出てから この間は押せない（ともだちのカードを つづけて押した指を受けない）
  function openBand(via) {                                         // via ＝ 'lend'（かした所から）| 'home'（ともだちのホームの「学年を かえる」）| なし
    var root = $('band'), wrap = h('div', 'lc-bandrow lc-wait'), row = h('div', 'lc-bands'), n = solved(), top = h('div', 'lc-bandtop'), back = btn('kg-btn kg-btn-sub kg-btn-small', 'back', TX.t('back'));
    root.textContent = '';
    P.onTap(back, function () { var id = via === 'lend' && lender(); sfx.back(); if (id) { setLender(''); become(id); enterHome(); } else if (via === 'home') enterHome(); else switchPlayer(); }, { sound: false });
    L.BANDS.forEach(function (b, i) {
      var card = btn('lc-band lc-band-' + b.id, 'band-' + b.id), cv = h('canvas');
      art(cv, function (c) { Art.band(c, i, Games.friendPic(i)); });
      add(card, cv, h('b', '', b.name));
      P.onTap(card, function () { sfx.player('guest'); burstAt(card, { n: 26, color: 'mint', power: 1.2, y: 0.4 }); startBand(b); }, { on: 'up', sound: false });
      row.appendChild(card);
    });
    // 「だれが あそぶ？」の ともだちのカードと同じ場所：わっかの星が立っているだけ（さわると はねる）
    var me = h('div', 'lc-bandme'), em = h('canvas'), say = h('div', 'lc-bandsay');
    art(em, function (c) { Art.emblem(c, 'guest'); });
    [0, 1].forEach(function (i) { say.appendChild(h('span', '', TX.t(n ? 'bandNew' : 'bandNote', i ? 5 : 2))); });
    add(me, say, em);
    me.addEventListener('pointerdown', function () { em.classList.remove('lc-hop'); void em.offsetWidth; em.classList.add('lc-hop'); });
    add(top, back, h('div', 'lc-ask', TX.t('band')));
    add(root, top, add(wrap, row, me));
    if (n) {
      var keep = btn('kg-btn lc-keep', 'band-keep', TX.t('bandKeep', 2, { b: bandName() || TX.t('guest') }));
      P.onTap(keep, function () { sfx.select(); enterHome(); }, { sound: false });
      root.appendChild(keep);
    }
    setScene('band');
    requestAnimationFrame(function () {
      P.tapGuard(BAND_WAIT);
      setTimeout(function () { wrap.classList.remove('lc-wait'); }, BAND_WAIT - 60);
    });
  }
  // 学年を えらんだ：いつも まっさらから（前の友だちの記録と混ざらない）。音量・テンキーの左右は そのまま
  function startBand(b) {
    var set = profile.settings;
    profile = solved() > 0 ? S.reset('guest', { grade: b.grade }) : profile;
    profile.settings = set;
    profile.grade = b.grade;
    profile.learn = L.trial(b.id);
    S.save(profile);
    log('band', { band: b.id });
    enterHome();
  }

  function launcherData() { return S.game(profile, 'launcher', {}); }
  function dayOf(ms) { return KG.Growth.util.dayKey(ms); }

  // 長く はなれていた（launcher/away.js）：だれが遊ぶかを聞き直す。おうちの人のページと、もう出ている「だれが あそぶ？」は そのまま
  function longAway() {
    if (launching || scene === 'parent' || scene === 'who') return false;
    if (asking) { asking.close(); asking = null; }
    closeNote(); switchPlayer();
    return true;
  }
  // 画面を隠して もどってきた：数と「きょう遊んだ」の星を、いまのものに描き直す
  function comeBack() {
    if (launching || asking) return;
    if (scene === 'who') buildWho(); else if (scene === 'home') enterHome();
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

  function gameCard(q, say, foe) {
    var look = Games.look(q.id, profile), gold = null;
    if (look && foe && q.id === 'zuba') look.foe = foe;               // さいごに負けた強敵が、絵の中で待っている
    var card = btn('lc-game lc-game-' + q.cls, 'game-' + q.id), artBox = h('div', 'lc-game-art'), cv = h('canvas');
    var info = h('div', 'lc-game-info'), meta = h('div', 'lc-game-meta'), go = h('div', 'lc-game-go');
    art(cv, function (c) { q.art(c, look, grade(), dayOf(Date.now())); });
    go.appendChild(ico('play', '#7a3d00'));
    say.chips.forEach(function (x) {
      var sp = h('span', 'lc-k-' + x.kind, x.text);
      if (x.val) sp.appendChild(h('b', '', x.val));
      if (x.star) sp.insertBefore(ico('star', x.kind === 'new' ? '#d26a00' : '#ffcf3a'), sp.firstChild);
      if (x.kind === 'new') gold = sp;
      fitLine(sp, x.star ? 18 : 20, x.kind === 'new' || x.kind === 'foe' ? 21 : grade() >= 5 ? 17.5 : 19);
      meta.appendChild(sp);
    });
    add(info, go, h('div', 'lc-game-title', t(q.title)), say.goal ? fitLine(h('div', 'lc-game-sub lc-goal', say.goal), 17.5, 23) : h('div', 'lc-game-sub', t(q.sub)));
    if (say.tabi) {
      var bar = h('div', 'lc-tabi'), fill = h('i'), pic = h('canvas');
      fill.style.width = (3 + 97 * say.tabi.frac) + '%';
      if (say.tabi.pic) art(pic, function (c) { var p = Art.prep(c); say.tabi.pic(p.c, p.w / 2, p.h / 2, p.w / 2); });
      add(bar, add(h('span'), fill), say.tabi.pic ? pic : null, grade() >= 5 ? h('small', '', Math.floor(say.tabi.frac * 100) + '%') : null);
      // 小5は、札と同じ段の右に（1段ふやすと、カードの絵が半分の高さになって 主人公が切れていた）
      if (grade() >= 5 && meta.firstChild) { bar.className += ' lc-tabi-in'; meta.appendChild(bar); } else info.appendChild(bar);
    }
    if (meta.firstChild) info.appendChild(meta);
    add(card, add(artBox, cv), info);
    P.onTap(card, function () { launch(q.url, card, q.cls); }, { sound: false });
    return { el: card, gold: say.isNew ? gold : null, score: say.best };
  }

  function growthOpts() { return { events: Day.events(profile) }; }

  function enterHome() {
    var root = $('home'), now = Date.now(), d = launcherData(), key = dayOf(now), G = KG.Growth;
    if (Games.renew(profile)) S.saveSoon(profile);                               // ゲームの版が上がった：保存の直しを先に（数の物差しを そろえる）
    if (!d.base || d.base.k !== key) { d.base = { k: key, v: Games.base(profile) }; S.saveSoon(profile); }    // 日付の無い数（おうかん・たおした人数）の朝の控え
    if (d.due) delete d.due;                                                     // 前の版の、復習の控え（いまは KG.Growth が持つ）
    if (safe(function () { return G.snapshot(profile, now, growthOpts()); })) S.saveSoon(profile);
    var kid = profile.grade < 5, played = false;
    if (kid && safe(function () { return KG.Diary.keep(profile, now); })) S.saveSoon(profile);
    if (!kid && safe(function () { return KG.LauncherToku.keep(profile); })) S.saveSoon(profile);
    var m = G.model(profile, now, growthOpts()), say = Day.home(profile, m, now, d.base.v);
    played = m.totals.n > 0;
    root.textContent = '';
    root.setAttribute('data-p', profile.id);
    root.setAttribute('data-kid', kid ? 'small' : 'big');

    var bar = h('div', 'lc-hbar'), me = h('div', 'lc-me'), em = h('canvas');
    art(em, function (c) { Art.emblem(c, profile.id); });
    add(me, em, h('b', '', KG.Away.nameOf(profile)));
    var sw = btn('kg-btn kg-btn-sub kg-btn-small', 'switch'), from = profile.id === 'guest' ? lender() : '';
    if (from) sw.className += ' lc-giveback';                         // 貸している間：「あおいに かえす」
    add(sw, ico('people', '#2a3063', 'lc-btn-ico'), h('span', '', from ? t('lendBack', { n: KG.Away.nameOf(S.player(from)) }) : t('switchPlayer')));
    P.onTap(sw, function () { sfx.back(); switchPlayer(); }, { sound: false });
    add(bar, me, sw);
    if (profile.id === 'guest') {
      var bc = btn('kg-btn kg-btn-sub kg-btn-small lc-bandchange', 'band', (bandName() ? bandName() + '　' : '') + TX.t('bandChange'));
      P.onTap(bc, function () { sfx.select(); openBand('home'); }, { sound: false });
      bar.appendChild(bc);
    } else if (!kid) bar.appendChild(levelBox());
    else if (say.head) bar.appendChild(fitLine(h('span', 'lc-chip', say.head), 21, 21));

    var games = h('div', 'lc-games'), party = [];
    d.cele = d.cele || {};
    CARDS.forEach(function (q) {
      var g = gameCard(q, say.cards[q.id], say.foe);
      games.appendChild(g.el);
      // しんきろくの札は、はじめて見せる1回だけ、星がはじける
      if (g.gold && d.cele[q.id] !== g.score) { d.cele[q.id] = g.score; party.push(g.gold); S.saveSoon(profile); }
    });

    // 小5：はじめの日から、じっくり特訓と力だめし（本番・タイムアタック）
    var quick = kid ? null : safe(function () { return KG.LauncherToku.panel(profile, m, now, function (url, el) { launch(url, el, 'b'); }); });

    var foot = h('div', 'lc-hfoot');
    if (profile.id !== 'guest') {
      var ld = btn('lc-lend', 'lend');
      art(add(ld, h('canvas'), h('span', '', t('lend'))).firstChild, function (c) { Art.emblem(c, 'guest'); });
      P.onTap(ld, function () { sfx.select(); lend(); }, { sound: false });
      foot.appendChild(ld);
    }
    if (played) {
      var nb = btn('kg-btn lc-note', 'growth'), label = h('span', '', t('growth')), page = kid ? KG.Diary.pages(profile)[0] : null, line;
      // 小2：いちばん新しい1まいの、はっていないシールの数（まだ1まいも無ければ「1回 あそぶと 絵が できるよ」）。小5：day.js の noteLine
      var seals = page ? KG.Diary.fresh(page) : 0;
      if (!kid) { line = Day.noteLine(m); label.appendChild(h('small', line.fresh ? 'lc-fresh' : line.up ? 'lc-up' : '', line.text)); }
      else if (!page) label.appendChild(h('small', '', t('growthYet')));
      else if (seals) label.appendChild(h('small', 'lc-fresh', t('growthSeal', { n: seals })));
      else if (m.totals.days <= 1) label.appendChild(h('small', '', t('growthSub')));
      add(nb, ico('note', kid ? '#e8528c' : '#e2620a'), label);
      P.onTap(nb, function () { sfx.open(); openGrowth(); }, { sound: false });
      foot.appendChild(nb);
    }
    foot.appendChild(parentLink('home'));

    add(root, bar, games, quick, foot);
    setScene('home');
    if (party.length) setTimeout(function () {
      if (scene === 'home') party.forEach(function (e) { e.classList.add('lc-pop'); burstAt(e, { n: 34, color: 'gold', power: 1.3 }); });
    }, 450);
    // 特訓の級が上がった：もどってきた1回だけ
    var up = kid ? '' : safe(function () { return KG.LauncherToku.rankUp(profile); });
    if (up) setTimeout(function () {
      var e = root.querySelector('.lc-tk-rank');
      if (scene !== 'home' || !e) return;
      e.classList.add('lc-pop'); burstAt(e, { n: 40, color: 'gold', power: 1.4 }); sfx.player('yuki'); toast(t('rankUp', { r: up }), 3200, 'lc-up');
    }, 700);
  }

  // むずかしさ（小5）：押したら すぐ決まる。何が変わるかは、下に1行で
  function levelBox() {
    var box = h('div', 'lc-level'), cur = L.level(profile.learn), list = {};
    box.appendChild(h('span', '', t('levelT')));
    ['auto', 'hard', 'exam'].forEach(function (v) {
      var b = list[v] = btn('lc-lv lc-lv-' + v + (v === cur ? ' lc-on' : ''), 'level-' + v, t('level.' + v));
      P.onTap(b, function () {
        if (!L.setLevel(profile.learn, v)) return;
        for (var k in list) list[k].classList.toggle('lc-on', k === v);
        S.save(profile);
        log('level', { level: v });
        sfx.select(); burstAt(b, { n: v === 'exam' ? 26 : 14, color: v === 'auto' ? 'blue' : 'gold', power: 1 });
        toast(t('levelSay.' + v), 3200, 'lc-top');
      }, { sound: false });
      box.appendChild(b);
    });
    return box;
  }

  function switchPlayer() {
    KG.Away.forget();
    S.flush();
    setLender(''); KG.LauncherAsk.unsure();
    profile = null;
    buildWho();
    setScene('who');
  }

  var launching = false, asking = null;
  function launch(url, card, kind) {
    if (launching || asking) return;
    if (KG.LauncherAsk.need(profile)) {
      sfx.select();
      log('ask', { player: profile.id });
      asking = KG.LauncherAsk.open(app, profile, {
        yes: function () { asking = null; log('ask-yes', { player: profile.id }); launch(url, card, kind); },
        no: function () { asking = null; log('ask-no', { player: profile.id }); sfx.back(); closeNote(); switchPlayer(); }
      });
      return;
    }
    if (url.indexOf('from=') < 0) url += (url.indexOf('?') < 0 ? '?' : '&') + 'from=launcher';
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
        safe(function () { S.flush(); S.snapDay(profile); });        // きょう はじめて遊ぶ前の保存を1つ控える（その日の2回目からは何もしない）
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

  // ------------------------------------------------------------ 絵にっき（小2まで）・成長ノート（小5）
  function closeNote() { if (note) { note.destroy(); note = null; } }
  // 九九の表の色（81ます。だん → かける数）
  function tableNow() { return safe(function () { return G9().rows.map(function (r) { return r.map(function (c) { return c.level; }).join(''); }).join(''); }) || ''; }
  function G9() { return KG.Growth.model(profile, Date.now(), {}).tables.filter(function (x) { return x.id === 'mul9'; })[0]; }
  function goDan(dan, el) {
    launcherData().tb = { t: Date.now(), dan: dan, lv: tableNow() };
    S.save(profile);
    launch('nobori/index.html?go=toku:kuku' + dan + '&back=table', el, 'b');
  }
  // ?open=table：その段の15問から もどった。行く前の色と くらべて、上がった ますを光らせる
  function openTable() {
    var d = launcherData(), b = d.tb, was = b && typeof b.lv === 'string' && b.lv.length === 81 && Date.now() - b.t < 6 * 3600000 ? b.lv : '', is = tableNow(), i, ups = [];
    if (was && is.length === 81) for (i = 0; i < 81; i++) if (+is.charAt(i) > +was.charAt(i)) ups.push([(i / 9 | 0) + 1, i % 9 + 1, +was.charAt(i), +is.charAt(i)]);
    if (b) { delete d.tb; S.saveSoon(profile); }
    log('table', { dan: b ? b.dan : 0, ups: ups.length });
    // その段の15問を さいごまで やってきたか（2回つづけて やったら、さいごの回）：1回で できた数
    var run = b ? (profile.sessions || []).filter(function (s) { return s && s.mode === 'toku' && s.toku === 'kuku' + b.dan && s.t >= b.t; }).pop() : null;
    openGrowth('table', was && b.dan >= 1 ? { dan: b.dan, ups: ups, ok: run ? run.n - KG.Growth.missed(run) : 0 } : null);
  }
  function openGrowth(tab, lit) {
    var root = $('growth'), box = h('div');
    closeNote();
    root.textContent = '';
    root.appendChild(box);
    setScene('growth');
    function sound(kind) { (sfx[kind] || sfx.tap)(); }
    function back() { closeNote(); enterHome(); }
    if (profile.grade < 5) {
      note = KG.Diary.open(box, profile, { tab: tab, lit: lit, onDan: goDan, onBack: back, sound: sound, save: function () { S.saveSoon(profile); }, burst: function (x, y) { if (sky) sky.burst(x, y, { n: 10, color: 'gold', power: 0.7 }); } });
      return;
    }
    note = KG.Growth.render(box, profile, {
      tab: tab || 'me',
      events: growthOpts().events,
      onBack: back,
      sound: sound,
      onToku: function (id, el) { launch('nobori/index.html?go=toku:' + id, el, 'b'); },
      onDrill: function (el) { launch('nobori/index.html?go=ta', el, 'b'); },
      onHonban: function (el) { launch('nobori/index.html?go=honban', el, 'b'); },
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
  setTimeout(function () { Games.prepare(); if (scene === 'who') safe(function () { Games.near(S.load('yuki')); }); }, 1200);      // 名前を押した瞬間に重ならないように、時間のかかる用意を先に
  if (bgm) safe(function () { bgm.start({ fadeIn: 1.5 }); });

  // 画面のどこをさわっても、小さな星がこぼれる（ボタンは自分の音と星を出す）
  doc.addEventListener('pointerdown', function (e) {
    if (!sky || scene === 'parent' || scene === 'growth') return;
    sky.burst(e.clientX, e.clientY, { n: 4, color: 'white', power: 0.45, size: 0.7 });
  }, true);

  (function start() {
    var cur = S.getCurrentId(), fromGame = KG.LauncherAsk.fromGame(Date.now());
    // ゲームへ出かけたのが きょうなら、その人のホームへ。前の日に出かけたまま（ゲームを開いたまま 置いてあった）・長く置いてあった間に読み直された（KG.Away.stale）なら、えらび直す
    var back = safe(function () { return dayOf(+sessionStorage.getItem(BACK_KEY)) === dayOf(Date.now()); }) || location.hash === '#home' ||
      /[?&]player=/.test(location.search) || !!P.query('scene');
    if (!cur || !back || KG.Away.stale) { log('scene', { scene: 'who' }); return; }
    profile = S.load(cur);
    if (fromGame) KG.LauncherAsk.sure(cur);                       // ゲームから もどってきた：同じ子の つづき。そうでなければ（開き直し）、ゲームに入るときに名前を確かめる
    app.setAttribute('data-p', profile.id);
    applyVolume();
    var want = P.query('scene');
    if (want === 'growth') { enterHome(); openGrowth(P.query('tab')); }
    else if (want === 'parent') { enterHome(); openParent('home'); }
    else if (want === 'band' && cur === 'guest') openBand();
    else if (P.query('open') === 'table') {                          // ほしのぼりの「この だんの 15問」から もどった
      enterHome();
      if (profile.grade < 5) openTable(); else openGrowth('table');
      safe(function () { history.replaceState(null, '', location.href.replace(/[?#].*$/, '') + '#home'); });      // 読み直しで もう1度 光らせない
    }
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
