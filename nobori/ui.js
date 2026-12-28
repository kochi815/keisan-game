/*
 * ほしのぼり — DOM の部分（式バーとすべり込み・つぎの予告・ひとこと・光の筋・結果・タイトル・一時停止）。
 * 空の中のエフェクトは render.js に頼む。game.js / frame.js からは NB.UI.xxx() の形で呼ばれる。
 *
 * 式バーの式そのものは KG.ProblemView に、式の下の行（考え方・ひとこと・ヒントのボタン）は KG.Help に描かせる。式は、その要素を動かして「すべり込み」「入れ替え」を見せる
 * （分数・□・あまり・薄い答え・カーソルは ProblemView のまま使える）。式は出した瞬間から最終位置にあり、
 * 動きは transform だけ（120ms）。入力は止めない。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var $ = function (id) { return document.getElementById(id); };

  var app, view, pad, tx, T, R, profile;
  var chips = [];
  var count = null;            // 結果の高度のカウントアップ { from, to, t, dur, last }
  var pokes = 0;               // 待機の画面で、つづけて つついた数
  var stand = null;            // なおしの画面に立つ1人（NB.Puppet）
  var fracLeft = 0;            // 分数の打ち方の案内を出す残り回数（はじめての子だけ）

  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }

  // 演算＋数 を入れる（「−」はただの文字 U+2212。同梱フォントに字形がある）
  function fillChip(el, it) {
    el.textContent = it && it.p.chain ? it.p.chain.op + it.p.chain.operand : '';
  }

  // つぎの予告は1つだけ（はじめての回は出さない）。計算の種類で書きかたがちがうので（の40%・=□分 など）、演算と数だけの短いもの
  function setPreview(item) {
    var pv = item.preview || [], on = pv.length > 0 && !!pv[0].p.chain && NB.Game.shows('next') && /^[+\-−×÷]$/.test(pv[0].p.chain.op);
    var fresh = !!item.fresh && NB.Game._.tell('fresh') && NB.Game.S.scene === 'play';       // 前の答えとつながらない式：「あたらしい くさり」と見せる
    $('barNext').classList.toggle('nb-on', on || fresh);
    $('freshTag').textContent = fresh ? tx.fresh : '';
    $('nextTag').style.display = chips[0].style.display = on ? '' : 'none';
    fillChip(chips[0], on ? pv[0] : null);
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
    anim(chips[0], [{ transform: 'translateX(20px)', opacity: 0.3 }, { transform: 'translateX(0)', opacity: 1 }], { duration: ms, easing: ease });
  }

  // 新しい くさり：式バーの式がくるっと入れ替わる（「つながった」とは別の動き）
  function swapIn() {
    var row = view.el.querySelector('.kg-problem-row');
    anim(row, [{ transform: 'perspective(600px) rotateX(-78deg)', opacity: 0.35 }, { transform: 'perspective(600px) rotateX(0deg)', opacity: 1 }],
      { duration: T.SLIDE_MS, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.25)' });
    anim($('barNext'), [{ opacity: 0 }, { opacity: 1 }], { duration: T.SLIDE_MS });
  }

  // 結果のカードの、中に字を書ける いちばん広い はば（px）。なおしの一覧があるカードは、横にのびない
  function innerMax() {
    var c = $('resCard'), st = getComputedStyle(c), w = c.getAttribute('data-nao') === '1' ? $('result').clientWidth : parseFloat(st.maxWidth);
    return w - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
  }
  // 1行の字を、カードのはばに おさめる
  function fitRow(row) {
    row.style.fontSize = '';
    if (!row.firstChild) return;
    var max = innerMax();
    if (!(max > 0)) return;
    requestAnimationFrame(function () { var w = row.scrollWidth; if (w > max) row.style.fontSize = (parseFloat(getComputedStyle(row).fontSize) * max / w * 0.98).toFixed(1) + 'px'; });
  }

  // 主役の1行（大きい字と小さい字）と、下の1行ずつを、カードのはばに おさめる（はばを はかるので、カードを出したあとに呼ぶ）
  function fitCard() {
    ['resCount', 'resCmp', 'resGoal'].forEach(function (id) { fitRow($(id)); });
    var hd = $('resHead'), tx1 = $('resHeadB').parentNode, cs = getComputedStyle(hd), max;
    tx1.style.fontSize = '';
    max = innerMax() - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - ($('resHeadPic').firstChild ? $('resHeadPic').offsetWidth + 12 * R.geo.u : 0);      // 押せる札（みつけた！）は、札の余白の分も せまい
    if (max > 0 && tx1.scrollWidth > max) tx1.style.fontSize = (parseFloat(getComputedStyle(tx1).fontSize) * max / tx1.scrollWidth * 0.98).toFixed(1) + 'px';
  }

  var UI = {
    init: function (o) {
      app = $('app');
      tx = o.tx; T = NB.Tune; R = NB.Render; profile = o.profile; pad = o.pad;
      view = KG.ProblemView.mount($('barMain'));
      chips = [$('chip0')];
      // 助けの段（考え方 → 1けた → 答え）：式の下の行・ヒントのボタン・約分の続き・わくの消しかたは、ぜんぶ KG.Help が出す
      UI.help = KG.Help.create({ view: view, pad: pad, grade: profile.grade, root: $('barFoot'), side: profile.settings && profile.settings.padSide === 'left' ? 'left' : 'right',
        onChange: function (level, info) { NB.Game.onHelp(level, info); }, onErase: function (r) { NB.Game.onErase(r); } });
      $('nextTag').textContent = tx.next;
      $('logoText').textContent = tx.title;
      $('logoSub').textContent = tx.sub;
      $('btnStart').textContent = tx.tapStart;
      $('btnQuit2').textContent = tx.quit;
      $('btnResume').textContent = tx.resume;
      $('pauseTitle').textContent = tx.pause;
      $('btnPause').setAttribute('aria-label', tx.pause);
      $('balloon').textContent = tx.readyHint;
      $('btnTitleBack').textContent = tx.back;
      // 吹き出し・式バーは押せそうに見える。押されたら、どこで答えるのかを見せる（game.js の poke）
      ['balloon', 'bar'].forEach(function (id) { KG.Platform.onTap($(id), function () { NB.Game.poke(); }, { sound: false }); });
      // 空のキャラクターを つつくと、その子が こたえる（計算も時計も止めない・答えのキーは光らせない）。待機で3回つづけて つついた子には、どこで答えるのかも見せる
      KG.Platform.onTap($('sky'), function (e) {
        var s = NB.Game.S.scene;
        if (s === 'pause' || (s === 'result' && NB.Game.S.ending > 0) || !R.onChara(e.clientX, e.clientY)) return;
        NB.Sfx.poke(R.charaId(), R.pokeChara());
        NB.Game._.ev('pokechara', { id: R.charaId() });
        pokes = s === 'ready' || s === 'drill' ? pokes + 1 : 0;
        if (pokes >= 3) { pokes = 0; NB.Game.poke(); }
      }, { sound: false });
      // 止めている間のテンキー（onKey が来ない）をたたいていることだけ、ゲームに伝える
      $('padbox').addEventListener('pointerdown', function () { NB.Game.padTap(); }, true);
      fracLeft = profile.settings && profile.settings.fracIntro ? 0 : 3;
      KG.Platform.onTap($('btnWay'), function () { NB.Game.cycleWay(); }, { on: 'up', sound: false });
      UI.setRank(o.save ? o.save.rank : 0);
    },
    view: function () { return view; },

    setScene: function (name) {
      var card = $('result').classList.contains('nb-on');
      app.setAttribute('data-scene', name);
      // 下の入口は、待機の間と、結果のカードが出てから（ラストジャンプの間は出さない）
      app.setAttribute('data-hub', name === 'ready' || (name === 'result' && card) ? '1' : '0');
      KG.Platform.tapGuard(300);
      if (name === 'ready') $('balloon').textContent = UI.balloonText();
      // 入口の先の画面からもどった：吹き出しの言葉をもどす
      if (name === 'result' && card) { $('balloon').textContent = UI.balloonText(); $('balloon').classList.add('nb-on'); }
      if (name !== 'result') $('balloon').classList.remove('nb-on');
    },
    // 吹き出し：とっくんを選んでいる間は、つぎに始まるのが とっくんだと言う
    balloonText: function () { var t = NB.Game.S.nextToku; return t ? tx.tokuHint(tx.toku[t.id]) : NB.Game.S.scene === 'result' || $('result').classList.contains('nb-on') ? tx.againHint : tx.readyHint; },
    // つぎの道の絵ボタン（待機・結果）。1回目は出さない（はじめの道は決まっている）。bump＝選びなおした
    setWay: function (id, bump) {
      var b = $('btnWay'), S = NB.Game.S, on = ((S.save.flights || 0) > 0 || (S.save.tokuRuns || 0) > 0) && !!NB.Ways;
      b.classList.toggle('nb-on', on);
      $('balloon').textContent = UI.balloonText();
      if (!on) return;
      $('wayTag').textContent = tx.way;
      $('wayName').textContent = tx.ways[id];
      R.wayPic($('wayPic'), id);
      if (bump) anim(b, [{ transform: 'scale(1)' }, { transform: 'scale(1.1)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
    },
    // はじめて分数の答えが出る子には、最初の3問だけ打ち方を置いておく
    fracNote: function (p) { return fracLeft > 0 && p.answer.type === 'frac' ? tx.form : null; },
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
      if (on) anim($('padGlow'), [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0.85, offset: 0.6 }, { opacity: 0 }], { duration: NB.Game.S.ending || T.LAST_JUMP_MS, easing: 'ease-out' });
    },
    // タイトルの絵を押した：スタートのボタンが1回はずむ
    pokeStart: function () { if (app.getAttribute('data-pick') === '1') { Array.prototype.forEach.call($('pickRow').children, function (b, i) { anim(b, [{ transform: 'translateY(0)' }, { transform: 'translateY(-12px)' }, { transform: 'translateY(0)' }], { duration: 320, delay: 70 * i, easing: 'ease-out' }); }); NB.Sfx.tap(); return; } anim($('btnStart'), [{ transform: 'scale(1)' }, { transform: 'scale(1.1)' }, { transform: 'scale(0.97)' }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' }); NB.Sfx.tap(); },
    // 図鑑・なかま・月の知らせ／そらランクのお祝い／くもり星が届いた
    toast: function (r, delay) { return NB.Home.toast(r, delay); },
    celebrate: function (ru) { NB.Home.celebrate(ru); R.celebrate(); },

    // ---- 式バー
    showProblem: function (item, mode) {
      var oldAns = mode === 'slide' ? view.answerRect() : null;
      var oldChip = mode === 'slide' && chips[0].firstChild ? rectOf(chips[0]) : null;
      view.show(item.p, { animate: false });
      setPreview(item);
      $('bar').setAttribute('data-kind', item.star && item.kind !== 'toku' ? 'step' : item.kind);
      if (mode === 'slide') slideIn(oldAns, oldChip);
      else if (mode === 'swap') swapIn();
    },
    clearProblem: function () {
      UI.help.stop();
      view.clear();
      $('barNext').classList.remove('nb-on');
    },
    // 1プレイの終わり：出ていた式に、答えを薄く入れて残す（次の回の1問目が出るまで。打つキーは光らせない）
    lastAnswer: function () {
      UI.help.stop();
      view.reveal();
      $('barNext').classList.remove('nb-on');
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
      UI.help.say(tx.tapPad, { ms: 1400, big: false });
    },
    pauseInfo: function (alt) { $('pauseNote').textContent = alt != null ? tx.halfNote(alt) : ''; },
    // 正しい字を1つ打った：キャラクターに力がたまる（render.js）
    typedOk: function (n) { R.typed(n); },
    charge: function (n) { R.charge(n); },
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
        if (fracLeft === 0 && profile.settings) { profile.settings.fracIntro = 1; KG.Store.saveSoon(profile); }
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
    // はらはら（thrill.js）：ずり落ちた（m＝減った高さ、n＝この問題で何回目。0＝雲がしずみきった）・よけるものが横を通りすぎた・足場を1段とばした・雲の海をつきぬけた
    slip: function (m, n) { R.slip(m, n); },
    hazardPass: function () { R.hazardPass(); },
    passStep: function (k) { R.passStep(k); },
    burstCloud: function () { R.burstCloud(); },
    gearUp: function (g, label) { R.gearUp(g, label); },
    // いきおいと延長フライトは、式バーの列のふちの色にも出す（式の上には何も重ねない）
    setGear: function (g) { if (app) app.setAttribute('data-gear', String(g)); },
    setOver: function (on) { if (app) app.setAttribute('data-over', on ? '1' : '0'); },
    setSpurt: function (on) { if (app) app.setAttribute('data-spurt', on ? '1' : '0'); },
    // さいごの1問：式バーが金色に脈打つ（時計は止まっている）
    setFinal: function (on) { if (app) app.setAttribute('data-final', on ? '1' : '0'); },
    star: function (con, r) { R.star(con, r); },
    starShow: function (con) { R.starShow(con); },
    dashEnd: function (hit, clean, big) { R.dashEnd(hit, clean, big); },
    passAgain: function () { R.passed(); },
    found: function (id) { R.found(id); },
    banner: function (label, kind) { R.banner(label, kind); },
    lastJump: function (label, m, best, dest, kind) { R.lastJump(label, m > 0 ? tx.toTabi(m, dest) : '', best, kind); },      // dest＝たびの行き先（月に着いた子は 火星・木星…）

    // ---- まちがい：テンキーが横に小さく揺れる（式の赤いわく・残す字は KG.Help が出す）
    miss: function (key) {
      pad.flash(key, 'ng');
      anim($('padbox'), [
        { transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' },
        { transform: 'translateX(-4px)' }, { transform: 'translateX(2px)' }, { transform: 'translateX(0)' },
      ], { duration: 260, easing: 'ease-out' });
    },

    // 延長フライトを終わらせたミス：押したキーが分かるだけ（ゆれ・「おしい」は出さない）
    missEnd: function (key) { pad.flash(key, 'ng'); },

    // ---- 結果（6 秒以内に次へ行ける。式バーには次の回の1問目がもう出ている）。なにを言うかは news.js
    //   上から：主役の1つ（いちばん大きい字。先に出る）→ 高さ（数えあがる）→ 正解の数・さいこう → まちがえた問題と「なおす」（無い回は つぎの めあて）。カードの下に、なかま・図鑑の札（あれば1つ）
    showResult: function (r) {
      var card = $('resCard'), toku = r.mode === 'toku';
      card.setAttribute('data-perfect', r.perfect ? '1' : '0');
      card.setAttribute('data-mode', r.mode);
      count = null;
      $('resAlt').textContent = '0';
      $('resUnit').textContent = toku ? tx.countUnit(r.n) : 'm';
      $('resPlus').textContent = '';
      UI.resultHead(r);
      UI.resultLines(r);
      // そらランクが上がった回：知らせは空のまん中のお祝い（home.js の celebrate）が受け持つ
      if (r.rankUp) UI.setRank(r.rankUp.rank);
      $('result').classList.add('nb-on');
      app.setAttribute('data-hub', '1');
      fitCard();
      $('balloon').textContent = UI.balloonText();
      $('balloon').classList.add('nb-on');
      anim($('result'), [{ transform: 'translateY(24px) scale(0.94)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' });
      anim($('resHead'), [{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1.14)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 340, delay: 90, fill: 'backwards', easing: 'ease-out' });
      // 高さは、主役が出たあとに 数えあがる（目が行く順番をつくる）。全問正解の分は、さいごに「金の わ +」で足して見せる
      var to = toku ? r.ok : r.alt - (r.perfect ? r.plus : 0);
      count = { from: 0, to: to, t: -0.3, dur: Math.min(1.0, 0.4 + to / 900), last: -1, then: r.perfect && r.plus > 0 && !toku ? { m: r.plus, text: tx.ring(r.plus) } : null };
    },
    // 主役の1つ：絵（メダル・金の輪・なかま）＋ 小さい字（または 式そのもの）＋ 大きい字
    resultHead: function (r) {
      var hd = $('resHead'), o = r.head, h = o ? tx.head(o, tx) : null, pic = $('resHeadPic'), s = $('resHeadS'), k = o ? o.kind : '', H = NB.Home, press = k === 'met';
      hd.classList.toggle('nb-on', !!h);
      hd.classList.toggle('nb-press', press);
      hd.setAttribute('data-kind', k);
      if (press) hd.setAttribute('data-kg-act', 'new-zukan'); else hd.removeAttribute('data-kg-act');
      pic.textContent = ''; s.textContent = '';
      if (!h) return;
      if (k === 'perfect') pic.appendChild(H.ring());
      else if (k === 'moon') pic.appendChild(H.icon(NB.Art.dest(o.id), 60));
      else if (k === 'met') pic.appendChild(H.icon(NB.Art.zoo[o.id], 64));
      else if ((r.medals || []).length) pic.appendChild(H.medal(r.medals[r.medals.length - 1], true));
      else if (/^(over|usualUp|clear|first|again)$/.test(k)) pic.appendChild(H.icon(NB.Art.spr.star, 46));
      if (h.eq) s.appendChild(KG.ProblemView.equation(h.eq));      // 式そのものを見せる（「小数のわり算」より、自分が解いた式のほうが分かる）
      else s.textContent = h.s;
      $('resHeadB').textContent = h.b;
    },
    // 高さの下：正解の数（全問正解の回は 主役が言っている）・さいこう と くらべた1行 → なおし か、つぎの めあて
    resultLines: function (r) {
      var k = r.head ? r.head.kind : '', cnt = $('resCount'), cmp = $('resCmp'), box = $('resNao'), list;
      cnt.textContent = r.mode === 'toku' || k === 'perfect' || !(r.n > 0) ? '' : tx.count(r.ok, r.n);
      cmp.textContent = r.cmp ? tx.cmp(r.cmp, tx) : '';
      cmp.setAttribute('data-kind', r.cmp ? r.cmp.kind : '');
      box.textContent = '';
      list = r.nao && KG.Naoshi ? KG.Naoshi.list(r.nao.items, { max: 3, grade: profile.grade, onStart: UI.openNaoshi, sound: false }) : null;
      if (list) box.appendChild(list);
      box.classList.toggle('nb-on', !!list);
      $('resCard').setAttribute('data-nao', list ? '1' : '0');
      UI.resultGoal(r);
    },
    // つぎの めあて：まちがいの無い回・もう ぜんぶ直した回だけ。「つぎの1回で なかまに なる」は、いつでも言う（あしたも開く理由）。つぎの道を替えたときも、ここを呼ぶ
    resultGoal: function (r) {
      var goal = r.goal, list = $('resCard').getAttribute('data-nao') === '1';
      if (list && !(goal && goal.kind === 'chara') && (r.nao.left().length || r.nao.items.length > 1)) goal = null;
      $('resGoal').textContent = goal ? tx.goal(goal, tx) : '';
      $('resGoal').setAttribute('data-kind', goal ? goal.kind : '');
      fitRow($('resGoal'));
    },

    // ---- なおし：まちがえた問題を、その場で1問ずつ（shared/naoshi.js）。左に、いっしょに とんだ子が立って、直すたびに よろこぶ
    openNaoshi: function () {
      var S = NB.Game.S, r = S.result, set = S.profile.settings || {}, ctl, cv;
      if (!r || !r.nao || S.scene !== 'result' || S.ending > 0 || !r.nao.left().length) return;
      NB.Sfx.start();
      stand = null;
      ctl = KG.Naoshi.open({
        host: app, learn: S.profile.learn, items: r.nao.left(), max: 3, grade: profile.grade,
        padSide: set.padSide === 'left' ? 'left' : 'right', padLayout: set.padLayout === 'calc' ? 'calc' : 'phone', symbols: KG.Pad.symbolsFor(S.profile),
        sfx: { key: function (i) { NB.Sfx.key(i); }, ok: function (k, n) { NB.Sfx.naoOk(k, n); }, miss: function () { NB.Sfx.miss(); if (stand) stand.think(true); }, hint: function (lv) { if (lv >= 3) NB.Sfx.reveal(); else NB.Sfx.assist(); }, copy: function () { NB.Sfx.soft(); }, soft: function () { NB.Sfx.soft(); }, done: function (x) { if (x.solved) NB.Sfx.naoDone(x.solved); } },
        onSolve: function () { if (stand) { stand.think(false); stand.joy(); } },
        onDone: function (x) { if (stand) stand.off(); stand = null; $('side').style.visibility = ''; UI.naoshiDone(x); },
      });
      $('side').style.visibility = 'hidden';      // 下に かくれている うちのテンキー（なおしの画面が 自分のテンキーを出す）
      cv = document.createElement('canvas');
      cv.className = 'nb-nao-chara';
      ctl.stage.appendChild(cv);
      stand = NB.Puppet.create(cv, R.charaId(), { plat: true, foot: 0.78, k: R.geo.u * 1.45, shy: true, flip: set.padSide === 'left' });
      KG.Platform.onTap(cv, function () { NB.Sfx.poke(R.charaId(), stand ? stand.poke() : 0); }, { sound: false });
      NB.Game._.ev('naoshiopen', { n: r.nao.left().length });
    },
    // なおしから もどった：直した分だけ 高さがのびる
    naoshiDone: function (x) {
      var r = NB.Game.S.result, was = r.alt, d = NB.Game._.naoshiDone(x.solved);
      if (d.newBest) UI.resultHead(r);
      UI.resultLines(r);
      fitCard();
      if (d.m > 0 && r.mode !== 'toku') {
        count = { from: was, to: r.alt, t: -0.15, dur: 0.6, last: -1 };
        $('resPlus').textContent = tx.naoPlus(d.m);
        anim($('resPlus'), [{ transform: 'translateY(14px) scale(0.6)', opacity: 0 }, { transform: 'translateY(0) scale(1.15)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 340, delay: 260, fill: 'backwards', easing: 'ease-out' });
      }
      if (d.newBest) { anim($('resHead'), [{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1.16)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 360, easing: 'ease-out' }); NB.Sfx.result(true, 'gold'); R.celebrate(); }
      if (x.solved) R.joy(0.2);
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
      var u = Math.max(0, Math.min(1, count.t / count.dur)), v = Math.round(count.from + (count.to - count.from) * (1 - (1 - u) * (1 - u)));
      if (count.t < 0) return;
      if (v !== count.last) {
        count.last = v;
        $('resAlt').textContent = tx.meters(v);
        if ((count.n = (count.n || 0) + 1) % 4 === 0) NB.Sfx.count(count.n / 4);
      }
      if (u >= 1) {
        var th = count.then;
        count = null;
        // 金の輪の分：いちど止まってから、足して見せる
        if (th) {
          count = { from: v, to: v + th.m, t: -0.35, dur: 0.5, last: v };
          $('resPlus').textContent = th.text;
          anim($('resPlus'), [{ transform: 'translateY(14px) scale(0.6)', opacity: 0 }, { transform: 'scale(1.18)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 340, easing: 'ease-out' });
        }
      }
    },
  };

  NB.UI = UI;
})();
