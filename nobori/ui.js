/*
 * ほしのぼり — DOM の部分（式バーとすべり込み・つぎの予告・ひとこと・光の筋・結果・タイトル・一時停止）。
 * 空の中のエフェクトは render.js に頼む。game.js / frame.js からは NB.UI.xxx() の形で呼ばれる。
 *
 * 式バーの式そのものは KG.ProblemView に描かせ、その要素を動かして「すべり込み」「入れ替え」を見せる
 * （分数・□・あまり・薄い答え・カーソルは ProblemView のまま使える）。式は出した瞬間から最終位置にあり、
 * 動きは transform だけ（120ms）。入力は止めない。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var $ = function (id) { return document.getElementById(id); };

  var app, view, pad, tx, T, R, profile;
  var msgTimer = 0, unredTimer = 0, shownSeq = 0;
  var chips = [];
  var count = null;            // 結果の高度のカウントアップ { from, to, t, dur, last }
  var fracLeft = 0;            // 分数の打ち方の案内を出す残り回数（はじめての子だけ）

  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }

  // 演算＋数 を入れる（「−」はただの文字 U+2212。同梱フォントに字形がある）
  function fillChip(el, it) {
    el.textContent = it && it.p.chain ? it.p.chain.op + it.p.chain.operand : '';
  }

  function setPreview(item) {
    var pv = item.preview || [], on = pv.length > 0 && !!pv[0].p.chain;
    $('barNext').classList.toggle('nb-on', on);
    fillChip(chips[0], on ? pv[0] : null);
    fillChip(chips[1], on && pv[1] ? pv[1] : null);
    $('nextArrow').classList.toggle('nb-off', !(on && pv[1]));
  }

  function rectOf(el) { return el ? el.getBoundingClientRect() : null; }

  // 前の答えが左へすべって「いまの数」になり、予告の「演算＋数」が定位置へ拡大して入る
  function slideIn(oldAns, oldChip) {
    var row = view.el.querySelector('.kg-problem-row');
    if (!row) return;
    var kids = row.children, from = kids[0], i, r, dx, dy, s;
    var ease = 'cubic-bezier(0.2, 0.85, 0.25, 1)', ms = T.SLIDE_MS;
    if (from && oldAns) {
      r = from.getBoundingClientRect();
      dx = oldAns.left + oldAns.width / 2 - (r.left + r.width / 2);
      dy = oldAns.top + oldAns.height / 2 - (r.top + r.height / 2);
      anim(from, [
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(1.12)', color: '#ffffff', textShadow: '0 0 18px #ffffff' },
        { transform: 'translate(0,0) scale(1)', color: '#ffe78f', textShadow: '0 0 0 rgba(255,255,255,0)' },
      ], { duration: ms, easing: ease });
      anim(from, [{ color: '#ffe78f' }, { color: '#ffffff' }], { duration: 260, delay: ms, easing: 'ease-out' });
    }
    for (i = 1; i <= 2; i++) {
      if (!kids[i] || !oldChip || kids[i].classList.contains('kg-problem-hint')) continue;
      r = kids[i].getBoundingClientRect();
      s = Math.max(0.3, oldChip.height / Math.max(r.height, 1) * 0.8);
      dx = oldChip.left + oldChip.width * (i === 1 ? 0.3 : 0.7) - (r.left + r.width / 2);
      dy = oldChip.top + oldChip.height / 2 - (r.top + r.height / 2);
      anim(kids[i], [{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')', opacity: 0.6 }, { transform: 'translate(0,0) scale(1)', opacity: 1 }], { duration: ms, easing: ease });
    }
    // （考え方の1行 .kg-problem-hint は reveal まで見せない。ここで濃さを動かすと、答えが一瞬見えてしまう）
    for (i = 3; i < kids.length; i++) {
      if (kids[i].classList.contains('kg-problem-hint')) continue;
      anim(kids[i], [{ opacity: 0.25 }, { opacity: 1 }], { duration: ms, easing: 'ease-out' });
    }
    // 予告は1つずつ前へつめる
    anim(chips[0], [{ transform: 'translateX(' + (oldChip ? oldChip.width * 0.6 : 20) + 'px)', opacity: 0.3 }, { transform: 'translateX(0)', opacity: 1 }], { duration: ms, easing: ease });
    anim(chips[1], [{ opacity: 0 }, { opacity: 1 }], { duration: ms });
  }

  // 新しい式が来た：式バーの式がくるっと入れ替わる（「つながった」とは別の動き）
  function swapIn() {
    var row = view.el.querySelector('.kg-problem-row');
    anim(row, [{ transform: 'perspective(600px) rotateX(-78deg)', opacity: 0.35 }, { transform: 'perspective(600px) rotateX(0deg)', opacity: 1 }],
      { duration: T.SLIDE_MS, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.25)' });
    anim($('barNext'), [{ opacity: 0 }, { opacity: 1 }], { duration: T.SLIDE_MS });
  }

  // 日ごとの秒数の小さな線（左＝はじめの日、右＝きょう。下へ行くほど はやい。点は1日に1つ）
  function spark(cv, pts) {
    var g = cv.getContext('2d'), w = cv.width, h = cv.height, lo = Math.min.apply(null, pts), hi = Math.max.apply(null, pts), i, n = pts.length;
    var mid = (lo + hi) / 2, half = Math.max((hi - lo) / 2, mid * 0.08);          // 小さなゆれを、大きな山に見せない
    function x(k) { return 12 + (w - 26) * k / (n - 1); }
    function y(v) { return h / 2 - (v - mid) / half * (h / 2 - 11); }
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 4; g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    for (i = 0; i < n; i++) if (i) g.lineTo(x(i), y(pts[i])); else g.moveTo(x(i), y(pts[i]));
    g.stroke();
    for (i = 0; i < n; i++) { g.fillStyle = i === n - 1 ? '#ffe066' : '#ffffff'; g.beginPath(); g.arc(x(i), y(pts[i]), i === n - 1 ? 9 : 5.5, 0, 6.3); g.fill(); }
  }

  // 長い計算の名前（「くり下がりのひっ算 きょうの いちばん 9.8びょう」）でも、カードのはばに おさめる
  function fitRow(row) {
    row.style.fontSize = '';
    if (!row.firstChild) return;
    var card = row.parentNode, st = getComputedStyle(card), max = parseFloat(st.maxWidth) - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
    if (!(max > 0)) return;
    requestAnimationFrame(function () {
      var w = row.scrollWidth;
      if (w > max) row.style.fontSize = (parseFloat(getComputedStyle(row).fontSize) * max / w * 0.98).toFixed(1) + 'px';
    });
  }

  // 主役の1行（大きい字と小さい字）を、カードのはばに おさめる
  function fitHead() {
    var tx1 = $('resHeadB').parentNode, card = $('resHead').parentNode, st = getComputedStyle(card), max = parseFloat(st.maxWidth) - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) - $('resHeadPic').offsetWidth - 26;
    tx1.style.fontSize = '';
    if (max > 0 && tx1.scrollWidth > max) tx1.style.fontSize = (parseFloat(getComputedStyle(tx1).fontSize) * max / tx1.scrollWidth * 0.98).toFixed(1) + 'px';
  }

  var UI = {
    init: function (o) {
      app = $('app');
      tx = o.tx; T = NB.Tune; R = NB.Render; profile = o.profile; pad = o.pad;
      view = KG.ProblemView.mount($('barMain'));
      chips = [$('chip0'), $('chip1')];
      $('nextTag').textContent = tx.next;
      $('logoText').textContent = tx.title;
      $('logoSub').textContent = tx.sub;
      $('btnStart').textContent = tx.tapStart;
      $('btnQuit2').textContent = tx.quit;
      $('btnResume').textContent = tx.resume;
      $('pauseTitle').textContent = tx.pause;
      $('btnPause').setAttribute('aria-label', tx.pause);
      $('resLabel').textContent = tx.resAlt;
      $('balloon').textContent = tx.readyHint;
      $('btnTitleBack').textContent = tx.back;
      // 吹き出し・式バーは押せそうに見える。押されたら、どこで答えるのかを見せる（game.js の poke）
      ['balloon', 'bar'].forEach(function (id) { KG.Platform.onTap($(id), function () { NB.Game.poke(); }, { sound: false }); });
      // 空のキャラクターのまわりも同じ
      KG.Platform.onTap($('sky'), function (e) {
        var c = R.charPoint(), dx = e.clientX - c.x, dy = e.clientY - c.y, r = 120 * R.geo.u;
        if (dx * dx + dy * dy < r * r) NB.Game.poke();
      }, { sound: false });
      // 止めている間のテンキー（onKey が来ない）をたたいていることだけ、ゲームに伝える
      $('padbox').addEventListener('pointerdown', function () { NB.Game.padTap(); }, true);
      fracLeft = profile.settings && profile.settings.fracIntro ? 0 : 3;
      UI.setRank(o.save ? o.save.rank : 0);
    },
    view: function () { return view; },

    setScene: function (name) {
      var card = $('result').classList.contains('nb-on');
      app.setAttribute('data-scene', name);
      // 下の入口は、待機の間と、結果のカードが出てから（ラストジャンプの間は出さない）
      app.setAttribute('data-hub', name === 'ready' || (name === 'result' && card) ? '1' : '0');
      KG.Platform.tapGuard(300);
      if (name === 'ready') $('balloon').textContent = tx.readyHint;
      // 入口の先の画面からもどった：吹き出しの言葉をもどす
      if (name === 'result' && card) { $('balloon').textContent = tx.againHint; $('balloon').classList.add('nb-on'); }
      if (name !== 'result') $('balloon').classList.remove('nb-on');
    },
    // そらランクの印（タイトルと結果に付く。0 のうちは出さない）
    setRank: function (rank) {
      var el = $('titleRank');
      el.textContent = rank > 0 ? tx.rankTag(rank) : '';
      el.classList.toggle('nb-on', rank > 0);
    },
    // この回の相手とゾーンが決まった（描くのは hud.js が NB.Game.S から読む）
    setRun: function () {},
    // ラストジャンプの間：テンキーは止まっているが、灰色にせず、空の光で照らす（style.css の data-ending）
    setEnding: function (on) {
      app.setAttribute('data-ending', on ? '1' : '0');
      if (on) anim($('padGlow'), [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0.85, offset: 0.6 }, { opacity: 0 }], { duration: T.LAST_JUMP_MS, easing: 'ease-out' });
    },
    // タイトルの絵を押した：スタートのボタンが1回はずむ
    pokeStart: function () { anim($('btnStart'), [{ transform: 'scale(1)' }, { transform: 'scale(1.1)' }, { transform: 'scale(0.97)' }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' }); NB.Sfx.tap(); },
    // 図鑑・なかま・月の知らせ／そらランクのお祝い／くもり星が届いた
    toast: function (r, delay) { return NB.Home.toast(r, delay); },
    celebrate: function (ru) { NB.Home.celebrate(ru); R.celebrate(); },
    cloudy: function () { R.cloudy(); },

    // ---- 式バー
    showProblem: function (item, mode) {
      shownSeq++;
      var oldAns = mode === 'slide' ? view.answerRect() : null;
      var oldChip = mode === 'slide' && chips[0].firstChild ? rectOf(chips[0]) : null;
      view.show(item.p, { animate: false });
      pad.hint(null);
      setPreview(item);
      $('bar').setAttribute('data-kind', item.kind === 'step' ? 'step' : item.kind);
      clearTimeout(unredTimer);
      // はじめて分数の答えが出る子には、最初の3問だけ打ち方を出しておく
      // （前の問題のひとことは、新しい式に持ちこさない）
      if (fracLeft > 0 && item.p.answer.type === 'frac') UI.msg(tx.form, 'soft', 0);
      else UI.msg('');
      if (mode === 'slide') slideIn(oldAns, oldChip);
      else if (mode === 'swap') swapIn();
    },
    clearProblem: function () {
      shownSeq++;
      view.clear();
      pad.hint(null);
      $('barNext').classList.remove('nb-on');
      UI.msg('');
    },
    // 1プレイの終わり：出ていた式に、答えを薄く入れて残す（次の回の1問目が出るまで。打つキーは光らせない）
    lastAnswer: function () {
      shownSeq++;
      view.reveal();
      pad.hint(null);
      $('barNext').classList.remove('nb-on');
      UI.msg('');
    },
    // 受け付けない間は、テンキーごと止める（沈まない・光らない）
    padOn: function (on) { pad.setEnabled(on); },
    // 「数字を押してね」：答えの枠がはずみ、テンキーが上から下へ1回だけ波のように光る
    poke: function () {
      var box = view.el.querySelector('.kg-ans') || view.el, keys = pad.el.querySelectorAll('.kg-key');
      anim(box, [{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(0.95)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
      // キーの数字は読めるまま（色でぬりつぶさない）。上の段から順に、ふくらんで明るくなる
      Array.prototype.forEach.call(keys, function (k, i) {
        anim(k, [{ transform: 'scale(1)', filter: 'brightness(1)' }, { transform: 'scale(1.09)', filter: 'brightness(1.18) saturate(1.4)' }, { transform: 'scale(1)', filter: 'brightness(1)' }],
          { duration: 300, delay: 70 * Math.floor(i / 3) + 20 * (i % 3), easing: 'ease-out' });
      });
      anim($('padGlow'), [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], { duration: 700, easing: 'ease-out' });
      NB.Sfx.tap();
      UI.msg(tx.tapPad, 'soft', 1400);
    },
    pauseInfo: function (alt) { $('pauseNote').textContent = alt != null ? tx.halfNote(alt) : ''; },
    typed: function (judge) { view.setTyped(judge.count); },
    unreduced: function (entered) {
      view.setTyped(entered);
      var seq = shownSeq;
      clearTimeout(unredTimer);
      unredTimer = setTimeout(function () { if (seq === shownSeq && view.problem && view.typed === entered.length) view.setTyped(0); }, 600);
    },
    // 次に打つキーを光らせる。key は文字・null・judge.assist() の戻り値（{ key, cleared }）のどれでもよい。null で消える
    hint: function (key) { pad.hint(key == null ? null : key); },
    reveal: function () { view.reveal(); },

    // ひとこと。ms = 0 で次の問題まで出しっぱなし
    msg: function (text, kind, ms) {
      var el = $('barMsg');
      clearTimeout(msgTimer);
      el.textContent = text || '';
      el.setAttribute('data-kind', kind || '');
      el.setAttribute('data-sticky', ms === 0 ? '1' : '');
      el.classList.toggle('nb-on', !!text);
      if (text && ms !== 0) msgTimer = setTimeout(function () { el.classList.remove('nb-on'); }, ms || 1300);
    },

    setGrace: function (frac) {
      var g = $('grace');
      if (frac == null) { g.classList.remove('nb-on'); return; }
      g.classList.add('nb-on');
      g.classList.toggle('nb-low', frac < 0.35);
      $('graceFill').style.transform = 'scaleX(' + frac.toFixed(3) + ')';
    },

    // ---- 正解の瞬間
    // 押したキーから光の筋がキャラクターへ走る（80ms。指と世界を因果でつなぐ）
    streak: function (key) {
      var kr = pad.rectOf(key), el = $('streak');
      if (!kr) return;
      var ar = app.getBoundingClientRect(), c = R.charPoint();
      var x0 = kr.left + kr.width / 2 - ar.left, y0 = kr.top + kr.height / 2 - ar.top;
      var dx = c.x - ar.left - x0, dy = c.y - ar.top - y0, len = Math.sqrt(dx * dx + dy * dy);
      el.style.width = len + 'px';
      el.style.transform = 'translate(' + x0 + 'px,' + y0 + 'px) rotate(' + Math.atan2(dy, dx) + 'rad)';
      el.style.visibility = 'visible';
      anim(el.firstChild, [
        { transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1, offset: 0.4 }, { transform: 'scaleX(1)', opacity: 0 },
      ], { duration: 200, easing: 'linear' });
      anim(el.lastChild, [
        { transform: 'translateX(0) scale(0.7)', opacity: 1 }, { transform: 'translateX(' + len + 'px) scale(1.1)', opacity: 1, offset: 0.4 }, { transform: 'translateX(' + len + 'px) scale(2)', opacity: 0 },
      ], { duration: 200, easing: 'linear' });
    },
    correct: function (o) {
      if (o.item.p.answer.type === 'frac' && fracLeft > 0 && o.clean) {
        fracLeft--;
        if (fracLeft === 0) { profile.settings.fracIntro = 1; KG.Store.saveSoon(profile); }
      }
      R.correct(o);
      if (o.grains > 0.25) NB.Sfx.gauge(0.3);      // 粒がゲージに届く「チン」
      if (o.spring) {
        // ばね雲：テンキーのふちまで色が照り返す（キーの数字にはかけない。ふちの光だけ）
        anim($('padGlow'), [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 480, easing: 'ease-out' });
      }
    },
    landed: function (type) {
      R.landed(type);
      // 着地で「いまの数」がポンとふくらむ（式の上には何も重ねない。数そのものが動く）
      var row = view.el.querySelector('.kg-problem-row'), first = row ? row.querySelector('.kg-p-n') : null;
      anim(first, [{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
    },
    stalled: function () { R.stalled(); },
    gearUp: function (g, label) { R.gearUp(g, label); },
    // ギアと延長フライトは、式バーの列のふちの色にも出す（式の上には何も重ねない）
    setGear: function (g) { if (app) app.setAttribute('data-gear', String(g)); },
    setOver: function (on) { if (app) app.setAttribute('data-over', on ? '1' : '0'); },
    setSpurt: function (on) { if (app) app.setAttribute('data-spurt', on ? '1' : '0'); },
    // さいごの1問：式バーが金色に脈打つ（時計は止まっている）
    setFinal: function (on) { if (app) app.setAttribute('data-final', on ? '1' : '0'); },
    star: function (con, r) { R.star(con, r); },
    starShow: function (con) { R.starShow(con); },
    dashEnd: function (hit, clean, big) { R.dashEnd(hit, clean, big); },
    passAgain: function () { NB.Hud.pop('ghost'); },
    found: function (id) { R.found(id); },
    banner: function (label, kind) { R.banner(label, kind); },
    lastJump: function (label, m, best, dest) { R.lastJump(label, m > 0 ? tx.toTabi(m, dest) : '', best); },      // dest＝たびの行き先（月に着いた子は 火星・木星…）

    // ---- ミス：テンキーが横に小さく揺れる（赤い点滅や落下はなし）
    miss: function (key) {
      view.setTyped(0);
      view.miss();
      pad.flash(key, 'ng');
      anim($('padbox'), [
        { transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' },
        { transform: 'translateX(-4px)' }, { transform: 'translateX(2px)' }, { transform: 'translateX(0)' },
      ], { duration: 260, easing: 'ease-out' });
    },

    // 延長フライトを終わらせたミス：押したキーが分かるだけ（ゆれ・「おしい」は出さない）
    missEnd: function (key) { pad.flash(key, 'ng'); },

    // ---- 結果（6 秒以内に次へ行ける。式バーには次の回の1問目がもう出ている）。言うことは3つまで（なにを言うかは news.js）
    //   高度のカウントアップ → 主役の1つ（大きく）→ この回に解いた計算の秒数を1行 → あと少し を1つ。カードの下に、図鑑に ふえたものの札（あれば1つ）
    showResult: function (r) {
      $('resAlt').textContent = '0';
      // そらランクの印（上がったことのある子だけ。見出しの左に小さく）
      $('resRankTag').textContent = r.rank > 0 ? tx.rankTag(r.rank) : '';
      $('resRankTag').classList.toggle('nb-on', r.rank > 0);
      count = { from: 0, to: r.alt, t: 0, dur: Math.min(1.1, 0.4 + r.alt / 900), last: -1 };
      // 主役：絵（メダル・星・なかま）＋ 小さい字 ＋ 大きい字
      var hd = $('resHead'), h = r.head ? tx.head(r.head, tx) : null, pic = $('resHeadPic'), k = r.head ? r.head.kind : '', H = NB.Home;
      hd.classList.toggle('nb-on', !!h);
      hd.classList.toggle('nb-press', k === 'chara');
      hd.setAttribute('data-kind', k);
      if (k === 'chara') hd.setAttribute('data-kg-act', 'new-chara'); else hd.removeAttribute('data-kg-act');
      pic.textContent = '';
      if (h) {
        // メダルを取った回は、主役がほかの知らせでも、メダルの丸だけは付ける（ことばは足さない）
        if (k === 'chara') pic.appendChild(H.charaIcon(r.head.id, 64, false));
        else if (k === 'moon') pic.appendChild(H.icon(NB.Art.dest(r.head.id), 56));
        else if ((r.medals || []).length) r.medals.forEach(function (m) { pic.appendChild(H.medal(m, true)); });
        else if (/^(best|clear|usualUp|polish)$/.test(k)) pic.appendChild(H.icon(NB.Art.spr.star, 44));
        $('resHeadS').textContent = h.s;
        $('resHeadB').textContent = h.b;
      }
      // 秒数の行：いま のばしている計算（とっくんを選んでいれば、その組の正解数と秒数）。この回に1問も解いていなければ、行ごと出さない
      //   速くなっている回＝いまの秒数＋日ごとの線＋「はじめ」／遅く見える回＝「きょうの いちばん」だけ／どちらも言えない回＝正解数だけ
      var fo = r.focus, sp = $('resSpark'), row = $('resRow'), big = '', name = '', was = '';
      if (fo && fo.toku && k === 'toku') {
        // とっくんの正解数を 主役が言っている回：この行は秒数だけ（言えない回は、行ごと出さない）
        if (fo.id && fo.mode !== 'n') { name = fo.name || tx.resEach; big = tx.resPrev(fo.was, fo.ms); } else fo = null;
      } else if (fo && fo.toku) {
        // とっくん：組の名前 → 正解数（大きく）→ いちばん多く解いた計算の秒数（前に見せた値より速ければ「6.1 → 5.6びょう」）。
        // 主役が秒数を言っている回は、正解数だけ（「くり下がり2けた 9.6 → 8.3」の下に「くり下がり 4.4 → 4.3」とならんで、どちらの話か分からなかった）
        name = tx.toku[fo.toku];
        big = tx.resOk(fo.tokuOk);
        if (fo.id && fo.mode !== 'n' && !/^(low|grew)$/.test(k)) was = (fo.name && fo.name !== name ? fo.name + ' ' : '') + tx.resPrev(fo.was, fo.ms);
      } else if (fo) {
        name = fo.name || tx.focus69;
        if (fo.mode === 'n') big = tx.resOk(fo.ok);
        else if (fo.mode === 'best') { name += '  ' + tx.resToday; big = tx.secs(fo.best); }
        else { big = tx.secs(fo.ms); was = fo.was ? tx.resWas(fo.was) : ''; }
        // 主役が同じ計算の ★ を言っている：名前は くり返さない
        if (r.head && r.head.skill === fo.id && fo.mode !== 'best') name = fo.mode === 'n' ? '' : tx.resNow;
      }
      row.classList.toggle('nb-on', !!fo);
      $('resPerLabel').textContent = name;
      $('resPer').textContent = big;
      sp.classList.toggle('nb-on', !!fo && fo.pts.length >= 2);
      if (fo && fo.pts.length >= 2) spark(sp, fo.pts);
      $('resWas').textContent = was;
      $('resWas').classList.toggle('nb-up', !!fo && !!fo.was);
      $('resNear').textContent = r.near ? tx.near(r.near, tx) : '';
      $('resNear').setAttribute('data-kind', r.near ? r.near.kind : '');
      // そらランクが上がった回：知らせは空のまん中のお祝い（home.js の celebrate）と、カードの左上の札が受け持つ
      if (r.rankUp) UI.setRank(r.rankUp.rank);
      $('result').classList.add('nb-on');
      app.setAttribute('data-hub', '1');
      fitHead();
      fitRow(row);
      fitRow($('resNear'));
      $('balloon').textContent = tx.againHint;
      $('balloon').classList.add('nb-on');
      anim($('result'), [{ transform: 'translateY(24px) scale(0.94)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' });
      // 主役は、高度が決まったころに ポンと出る（目が行く順番をつくる）
      if (h) anim(hd, [{ transform: 'scale(0.5)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 300, delay: 260, fill: 'backwards', easing: 'ease-out' });
    },
    hideResult: function () {
      $('result').classList.remove('nb-on');
      $('balloon').classList.remove('nb-on');
      $('cele').classList.remove('nb-on');
      count = null;
      R.restart();
    },

    // 毎フレーム（結果のカウントアップ）
    tick: function (dt) {
      if (!count) return;
      count.t += dt;
      var u = Math.min(1, count.t / count.dur), v = Math.round(count.from + (count.to - count.from) * (1 - (1 - u) * (1 - u)));
      if (v !== count.last) {
        count.last = v;
        $('resAlt').textContent = tx.meters(v);
        if ((count.n = (count.n || 0) + 1) % 4 === 0) NB.Sfx.count(count.n / 4);
      }
      if (u >= 1) count = null;
    },
  };

  NB.UI = UI;
})();
