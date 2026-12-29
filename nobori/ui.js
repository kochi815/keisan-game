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
  var ring = null;             // のびていく 正かくさの輪 { r, t }
  var recT = 0;                // 記録をこえた光を けす時刻
  var restMe = null;           // 小2の結果：右に大きく立つ、いっしょに とんだ子（NB.Puppet）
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
    var fresh = !!item.fresh && !!tx.fresh && item.kind !== 'hard' && NB.Game._.tell('fresh') && NB.Game.S.scene === 'play';       // 前の答えとつながらない式：「あたらしい くさり」と見せる
    // ★ きのう まちがえた式が もどってきた：「きのうの もんだい」と小さく（なぜ出たかが分かる。直せているか たしかめる楽しみにもなる）
    var back = !!item.p.review && !!item.p.review.morning && !!tx.morning && NB.Game.S.scene === 'play' && item.p.review.ago !== 0;
    $('barNext').classList.toggle('nb-on', on || fresh || back);
    $('barNext').classList.toggle('nb-back', back);
    $('freshTag').textContent = back ? tx.morning : fresh ? tx.fresh : '';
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

  // 1行の字を、箱のはばに おさめる（結果のカード。はばを はかるので、カードを出したあとに呼ぶ）
  function fitRow(row, k) {
    row.style.fontSize = '';
    if (!row.firstChild) return;
    var max = row.parentNode.clientWidth * (k || 1), st = getComputedStyle(row.parentNode), w;
    max -= parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
    if (!(max > 0)) return;
    w = 0; Array.prototype.forEach.call(row.children, function (c) { w = Math.max(w, c.offsetWidth); });      // 中身の いちばん広いもの（折りかえす行は、1つずつ）
    if (row.id === 'resGoal' || row.id === 'restGoal') w = row.scrollWidth + parseFloat(getComputedStyle(row).paddingRight); else if (row.id !== 'resMini') w = Math.max(w, row.scrollWidth);
    if (w > max) row.style.fontSize = (parseFloat(getComputedStyle(row).fontSize) * max / w * 0.985).toFixed(1) + 'px';
  }
  function fitCard() { ['resHeadB', 'resHeadS', 'resMini'].forEach(function (id) { fitRow($(id)); }); fitRow($('resGoal').firstChild ? $('resGoal') : $('resMini')); }

  // 正かくさの輪：一発（金）・自分で直した（みどり）・ヒントで解けた（水色）。k ＝ 0〜1（のびていく）
  var RING = { first: '#ffd23e', fixed: '#6fe3a0', hint: '#7fc8ff' };
  function drawRing(r, k) {
    var c = $('resRing'), g = c.getContext('2d'), n = Math.max(1, r.n), a0 = -Math.PI / 2, all = Math.PI * 2 * k, at = a0, full = r.perfect && r.first1 >= r.n;
    g.clearRect(0, 0, 280, 280); g.lineCap = 'butt';
    g.strokeStyle = 'rgba(12,16,66,0.9)'; g.lineWidth = 42; g.beginPath(); g.arc(140, 140, 108, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 30; g.beginPath(); g.arc(140, 140, 108, 0, 7); g.stroke();
    [['first', r.first1], ['fixed', r.fixed], ['hint', r.hint]].forEach(function (q) {
      var d = Math.min(1, q[1] / n) * all; if (!(d > 0)) return;
      g.strokeStyle = RING[q[0]]; g.lineWidth = 30; g.beginPath(); g.arc(140, 140, 108, at, at + d); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 7; g.beginPath(); g.arc(140, 140, 116, at, at + d); g.stroke();
      at += d;
    });
    if (full && k >= 1) for (var i = 0; i < 10; i++) { var a = i * Math.PI / 5 - Math.PI / 2; g.drawImage(NB.Art.spr.star, 140 + Math.cos(a) * 108 - 19, 140 + Math.sin(a) * 108 - 19, 38, 38); }
  }

  var UI = {
    init: function (o) {
      app = $('app');
      tx = o.tx; T = NB.Tune; R = NB.Render; profile = o.profile; pad = o.pad;
      view = KG.ProblemView.mount($('barMain'));
      chips = [$('chip0')];
      // 助けの段（考え方 → 1けた → 答え）：式の下の行・ヒントのボタン・約分の続き・わくの消しかたは、ぜんぶ KG.Help が出す
      //   「時計 ストップ」は、はじめの3回だけ ヒントのボタンに添う（押すと時計が止まることを知らせる）
      UI.help = KG.Help.create({ view: view, pad: pad, grade: profile.grade, root: $('barFoot'), stop: { text: tx.helpStop, profile: profile, key: 'nobori' }, side: profile.settings && profile.settings.padSide === 'left' ? 'left' : 'right',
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
      KG.Platform.onTap($('btnAgain'), function () { NB.Game.again(); }, { on: 'up', sound: false });
      KG.Platform.onTap($('btnFix'), function () { UI.openNaoshi(); }, { on: 'up', sound: false });
      KG.Platform.onTap($('btnWay'), function () { NB.Game.cycleWay(); }, { on: 'up', sound: false });
      Array.prototype.forEach.call($('playSel').children, function (b) {
        var m = b.getAttribute('data-play');
        b.children[0].textContent = tx.play[m]; b.children[1].textContent = tx.playSub[m];
        KG.Platform.onTap(b, function () { NB.Game.setPlay(m); }, { on: 'up', sound: false });
      });
      if (tx.lv) {
        $('lvTitle').textContent = tx.lvTitle;
        Array.prototype.forEach.call($('lvSel').querySelectorAll('button'), function (b) {
          var v = b.getAttribute('data-lv');
          b.textContent = tx.lv[v];
          KG.Platform.onTap(b, function () { NB.Game.setLevel(v); }, { on: 'up', sound: false });
        });
      }
      NB.Fork.init({ tx: tx, onPick: function (kind) { NB.Game.chooseFork(kind); } });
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
      if (name === 'result' && card && NB.Game.resting()) UI.rest(NB.Game.S.result);      // 図鑑・かざりから もどった（着がえているかもしれない）
    },
    // 吹き出し：とっくんを選んでいる間は、つぎに始まるのが とっくんだと言う
    // 遊び方（時計あり／じっくり）：2回目から。とっくんを選んでいる間は出さない
    setPlay: function (bump) {
      var S = NB.Game.S, el = $('playSel'), on = profile.grade >= 4 && NB.Game._.jikuOpen() && !S.nextToku;      // 小2は「あそびかた」の中（home.js の sheetMore）
      el.classList.toggle('nb-on', on);
      Array.prototype.forEach.call(el.children, function (b) { var cur = b.getAttribute('data-play') === S.nextMode; b.classList.toggle('nb-cur', cur); if (cur && bump) anim(b, [{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' }); });
    },
    // むずかしさ（小5の待機。1回とんでから。特訓を選んでいる間は出さない）。say ＝ 選びなおした：どうなるかを 吹き出しで ひとこと
    setLevel: function (say) {
      var S = NB.Game.S, el = $('lvSel'), cur;
      if (!tx.lv) return;
      cur = KG.Learn.level(S.profile.learn);
      el.classList.toggle('nb-on', NB.Meta.runs(S.save) + (S.save.tokuRuns || 0) > 0 && !S.nextToku);
      Array.prototype.forEach.call(el.querySelectorAll('button'), function (b) { var on = b.getAttribute('data-lv') === cur; b.classList.toggle('nb-cur', on); if (on && say) anim(b, [{ transform: 'scale(1)' }, { transform: 'scale(1.1)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' }); });
      if (say) { $('balloon').textContent = tx.lvSay[cur]; anim($('balloon'), [{ transform: 'scale(0.7)', opacity: 0.2 }, { transform: 'scale(1.04)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 240, easing: 'ease-out' }); }
    },
    // ★ 小2の結果：右の列は お休み。いっしょに とんだ子を大きく（身につけた物も見える）・つぎに もらえる物を1つ。r が null なら しまう
    rest: function (r) {
      var box = $('rest'), cv = $('restCv');
      if (!box) return;
      app.setAttribute('data-rest', r ? '1' : '0');
      box.classList.toggle('nb-on', !!r);
      if (restMe) { restMe.off(); restMe = null; }
      if (!r) return;
 
      // 地の色は、着いた空と同じ（この回の つづきに見える）
      var z = NB.Game.S.zones, q = z && z.sky[NB.Game.S.skyIdx], c = q && (q.look.sky || NB.Art._.SKY[q.id]);
      box.style.background = c ? 'linear-gradient(180deg,' + c[0] + ' 0%,' + c[1] + ' 55%,' + c[2] + ' 100%)' : '';
      UI.resultGoal(r, $('restGoal'), 72);
      restMe = NB.Puppet.create(cv, R.charaId(), { plat: true, foot: 0.8, k: Math.min(cv.clientHeight / 205, cv.clientWidth / 185) || 1.6, wear: true, trail: true, flip: profile.settings && profile.settings.padSide === 'left' });
      restMe.joy();
    },
    balloonText: function () { var t = NB.Game.S.nextToku; return t ? tx.tokuHint(tx.toku[t.id]) : tx.readyHint; },
    // つぎの道の絵ボタン（待機・結果）。1回目は出さない（はじめの道は決まっている）。bump＝選びなおした
    setWay: function (id, bump) {
      var b = $('btnWay'), S = NB.Game.S, on = (NB.Meta.runs(S.save) > 0 || (S.save.tokuRuns || 0) > 0) && !!NB.Ways;
      b.classList.toggle('nb-on', on);
      $('balloon').textContent = UI.balloonText();
      UI.setPlay();
      UI.setLevel();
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
    // そらランクのお祝い
    celebrate: function (ru) { NB.Home.celebrate(ru); R.celebrate(); },

    // ---- 分かれ道（fork.js）：f があれば開く、無ければ閉じる（kind ＝ 選んだほう）
    fork: function (f, first, kind) {
      if (app) app.setAttribute('data-fork', f ? '1' : '0');
      if (f) NB.Fork.open(f, first); else NB.Fork.close(kind);
      if (f) $('barNext').classList.remove('nb-on');
      if (f) NB.Fx.labels.forEach(function (l) { l.x = R.geo.left + R.geo.vis / 2; l.y = Math.max(l.y, R.geo.h * 0.86); l.vy = 0; });      // 直前の正解のひとこと（じぶん さいこう！）が、雲のうしろに かくれないように 下へ
    },
    forkHot: function () { NB.Fork.hot(); },
    forkPoke: function () { NB.Fork.poke(); },
    forkAt: function () { return NB.Fork.at(); },
    forkX: function () { return NB.Fork.centerX(); },

    // ---- 式バー
    showProblem: function (item, mode) {
      var oldAns = mode === 'slide' ? view.answerRect() : null;
      var oldChip = mode === 'slide' && chips[0].firstChild ? rectOf(chips[0]) : null;
      view.show(item.p, item.blind ? { animate: false, blind: true } : { animate: false });
      setPreview(item);
      $('bar').setAttribute('data-kind', item.star && item.kind !== 'toku' ? 'step' : item.kind);
      if (mode === 'slide') slideIn(oldAns, oldChip);
      else if (mode === 'swap') swapIn();
    },
    // 「本番」（drill.js）：テンキーに「けす」「決定」／打った字だけを出す／「決定」で白く光る（合っているかは言わない）／とちゅうで「決定」を押した／打ち方の1行
    setBlind: function (on, symbols) { pad.setBlind(on, on ? { symbols: symbols } : undefined); app.setAttribute('data-blind', on ? '1' : '0'); },
    blindTyped: function (list) { view.setTyped(list); },
    blindSent: function () { view.sent(); },
    blindHalf: function () { view.half(); NB.Sfx.soft(); },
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
      if (o.big || o.x3) {
        // 大ジャンプ：テンキーのふちまで色が照り返す（キーの数字にはかけない。ふちの光だけ）
        anim($('padGlow'), [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 480, easing: 'ease-out' });
      }
    },
    landed: function (type) {
      R.landed(type);
      // 着地で「いまの数」がポンとふくらむ（式の上には何も重ねない。数そのものが動く）
      var row = view.el.querySelector('.kg-problem-row'), first = row ? row.querySelector('.kg-p-n') : null;
      anim(first, [{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
    },
    // はらはら（thrill.js）：ずり落ちた（m＝減った高さ、n＝この問題で何回目）・よけるものが横を通りすぎた・足場を1段とばした・雲の海をつきぬけた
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
    passAgain: function () { R.passed(); },
    // ◆ 自分の記録を こえた：空は金色に（render.js）、式の列は ふちだけ金色に光る（式とテンキーの上には何も重ねない）
    record: function (base) {
      R.record(base);
      anim($('padGlow'), [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 0.9, offset: 0.55 }, { opacity: 0 }], { duration: 1200, easing: 'ease-out' });
      app.setAttribute('data-rec', '1');
      clearTimeout(recT); recT = setTimeout(function () { app.removeAttribute('data-rec'); }, 1200);
    },
    found: function (id) { R.found(id); },
    passer: function (id) { R.passer(id); },
    banner: function (label, kind) { R.banner(label, kind); },
    lastJump: function (label, sub, best, kind) { R.lastJump(label, sub, best, kind); },
    think: function () { R.think(); },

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

    // ---- 結果（6 秒以内に次へ行ける。式バーには次の回の1問目がもう出ている）。なにを言うかは news.js・collect.js（cardGoal）
    //   見出し（着いた空・全問正解・新記録）→ 正かくさの輪と高さ → 計算の話を1行 → つぎの めあて1つ → 「もう1回！」。カードの前に、もらったものは画面いっぱいで（present.js）
    showResult: function (r) {
      var card = $('resCard'), toku = r.mode === 'toku';
      card.setAttribute('data-perfect', r.perfect ? '1' : '0');
      card.setAttribute('data-mode', r.mode);
      app.setAttribute('data-first', (NB.Game.S.save.plays || 0) <= 1 ? '1' : '0');      // はじめての回：道のボタンと、小さい知らせは まだ出さない（1つずつ）
      count = null;
      $('resAlt').textContent = '0';
      $('resPlus').textContent = '';
      $('btnAgain').firstChild.textContent = tx.again;
      $('btnAgain').lastChild.textContent = NB.Game.resting() ? '' : tx.againSub;
      UI.resultHead(r);
      UI.resultLines(r);
      drawRing(r, 0); ring = { r: r, t: -0.25 };
      if (r.rankUp) UI.setRank(r.rankUp.rank);          // 知らせは空のまん中のお祝い（home.js の celebrate）が受け持つ
      $('result').classList.add('nb-on');
      app.setAttribute('data-hub', '1');
      UI.rest(NB.Game.resting() ? r : null);
      fitCard();
      anim($('resCard'), [{ transform: 'translateY(-26px) scale(0.95)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' });
      anim($('resHeadB'), [{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 340, delay: 90, fill: 'backwards', easing: 'ease-out' });
      anim($('resGoal'), [{ transform: 'translateX(-40px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 260, delay: 520, fill: 'backwards', easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' });
      anim($('btnAgain'), [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'scale(1.06)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 300, delay: 300, fill: 'backwards', easing: 'ease-out' });
      // 高さは、見出しが出たあとに 数えあがる（目が行く順番をつくる）。全問正解の分は、さいごに「金の わ +」で足して見せる
      var to = r.alt - (r.perfect ? r.plus : 0);
      count = toku ? null : { from: 0, to: to, t: -0.3, dur: Math.min(1.0, 0.4 + to / 900), last: -1, then: r.perfect && r.plus > 0 ? { m: r.plus, text: tx.ring(r.plus) } : null };
    },
    resultHead: function (r) {
      var o = r.head, h = o ? tx.head(o, tx) : null, place = r.way ? tx.head({ kind: 'arrive', way: r.way, z: r.tier }, tx).b : '';
      $('resHead').setAttribute('data-kind', o ? o.kind : '');
      $('resHeadS').textContent = o && /^(perfect|best|jiku)$/.test(o.kind) ? place : '';       // 全問正解・新記録の回も、どこまで いったかは言う
      $('resHeadB').textContent = r.mode === 'toku' ? tx.tokuHead(tx.toku[r.toku.id]) : h ? h.b : '';
    },
    // 輪の中の数・色の説明・自己ベスト・計算の話・なおし・めあて
    resultLines: function (r) {
      var lg = $('resCount'), box = $('resNao'), list = null, left = UI.naoLeft(r).length, all = r.nao && (r.nao.count() > 0 || left > 0 || r.naoAll), hi = profile.grade >= 4, e;
      $('resOk').textContent = r.perfect ? r.n : r.first1;      // ヒントを見て解けた問題があっても、全問正解は 全問（「17／18なのに ぜんぶ せいかい？」にしない。内わけは 色と右の字で分かる）
      $('resOf').textContent = tx.ringOf(r.n);
      lg.textContent = '';
      ['first', 'fixed', 'hint'].forEach(function (k) { var n = k === 'first' ? r.first1 : r[k]; if (!(n > 0) && k !== 'first') return; e = document.createElement('span'); e.innerHTML = '<i></i>'; e.firstChild.style.background = RING[k]; e.appendChild(document.createTextNode(tx.legend[k] + ' ' + n)); lg.appendChild(e); });
      // 特訓（小5）：前の回より速くなったときだけ「1問平均 9.5 → 8.9秒」（おそくなった・はじめての回は、なにも言わない）
      if (r.avg && tx.tokuAvg) { e = document.createElement('span'); e.className = 'nb-avg'; e.textContent = tx.tokuAvg(r.avg.was, r.avg.ms); lg.insertBefore(e, lg.firstChild); }
      // めったに出ない「極」が この回に何回 出たか（小5だけ）
      if (tx.kiwami && r.words && r.words.kiwami > 0) { e = document.createElement('span'); e.className = 'nb-kiwami'; e.innerHTML = '<i></i>'; e.firstChild.style.background = '#ff7ad9'; e.appendChild(document.createTextNode(tx.kiwami + ' ' + r.words.kiwami)); lg.appendChild(e); }
      $('resCmp').textContent = r.cmp && r.mode !== 'toku' ? (r.cmp.kind === 'was' && r.head && r.head.kind === 'perfect' ? tx.head({ kind: 'best' }, tx).b + ' ' : '') + tx.cmp(r.cmp, tx) : '';      // 全問正解が見出しの回でも、新記録なら言う
      $('resCmp').setAttribute('data-kind', r.cmp && r.mode !== 'toku' ? r.cmp.kind : '');
      $('resCmp').classList.toggle('nb-long', $('resCmp').textContent.length > 17);
      UI.resultMini(r);
      // なおし：小5は 式の一覧（答えは かくす）、小2は「なおす」のボタンだけ。全部直したら「ぜんぶ なおした！」
      box.textContent = '';
      if (hi && all && KG.Naoshi) list = KG.Naoshi.list(r.nao.items, { grade: profile.grade, onStart: UI.openNaoshi, sound: false });
      if (list) box.appendChild(list);
      box.classList.toggle('nb-on', !!list);
      $('resCard').setAttribute('data-nao', list ? '1' : '0');
      e = $('btnFix');
      e.classList.toggle('nb-on', !hi && !!all && !!KG.Naoshi && (left > 0 || !!r.naoAll));
      e.classList.toggle('nb-done', !left);
      app.setAttribute('data-fix', e.classList.contains('nb-on') ? '1' : '0');
      e.disabled = !left;
      e.textContent = left ? tx.fix(Math.min(left, 3)) : tx.fixed;
      UI.resultGoal(r);
    },
    // 小さい1行：本当に できた計算（news.js の mini）と、ずかんに ふえたもの（画面いっぱいで見せなかった分）
    resultMini: function (r) {
      var box = $('resMini'), o = r.mini, h, s, more = r.more || [], c = r.collect || {}, st = r.star && (r.star.first || r.star.up) ? r.star : null;
      box.textContent = '';
      function add(cls) { s = document.createElement('span'); s.className = cls; box.appendChild(s); return s; }
      // 本気度が上がった（全問正解に近く、速かった）：つぎが手ごわくなることを、ここで言う
      if (r.heatUp && r.mode !== 'toku') { add('nb-mini-ok'); s.appendChild(NB.Home.flames(r.heat)); s.appendChild(document.createTextNode(' ' + tx.heatRes)); }
      else if (o && o.kind === 'learned') add('nb-mini-ok').textContent = tx.learned(o.p.slice(0, 2).map(NB.Text.whole));
      else if (o && (h = tx.head(o, tx))) { add('nb-mini-ok'); if (h.eq) s.appendChild(KG.ProblemView.equation(h.eq)); else if (h.s) s.appendChild(document.createTextNode(h.s + ' ')); var b = document.createElement('b'); b.textContent = h.b; s.appendChild(b); }
      if (more.length) { add('nb-mini-new'); more.slice(0, 2).forEach(function (m) { s.appendChild(m.kind === 'deco' ? NB.Home.icon(NB.Deco.icon(m.id), 30) : m.kind === 'chara' ? NB.Home.charaIcon(m.id, 30, false) : NB.Home.icon(m.kind === 'moon' ? NB.Art.dest(m.id) : NB.Art.zoo[m.id], 30)); }); s.appendChild(document.createTextNode(more.length > 1 ? (more.every(function (m) { return m.kind === 'zoo'; }) ? tx.zooNewN(more.length).replace('\n', ' ') : tx.moreGot(more.length)) : NB.Present.nameOf(more[0]) + ' ' + tx.got[more[0].kind])); }
      else if (c.medalStar) add('nb-mini-new').textContent = tx.medalStar(c.medalStar).replace('\n', ' ');
      else if (st && !o && !(profile.grade >= 4 && r.nao && r.nao.count())) { add('nb-mini-new'); s.appendChild(NB.SkyShow.icon(st.id, 40, 30, st.gold)); s.appendChild(document.createTextNode(tx.starFound(tx.star(st.id)))); }
      box.classList.toggle('nb-on', !!box.firstChild);
      if (box.firstChild) fitRow(box);
    },
    // つぎの めあて（1つだけ）：絵と1行
    resultGoal: function (r, into, big) {
      var o = r.goal, box = into || $('resGoal'), px = big || 44, H = NB.Home, A = NB.Art, s;
      box.textContent = '';
      box.setAttribute('data-kind', o ? o.kind : '');
      if (!o) return;
      box.appendChild(o.kind === 'deco' ? H.icon(NB.Deco.icon(o.id), px) : o.kind === 'chara' || o.kind === 'charaFar' ? H.charaIcon(o.id, px, false) : o.kind === 'zone' ? UI.zonePic(o) : o.kind === 'tabi' ? H.icon(A.dest(o.id), px) : o.kind === 'zoo' ? H.icon(A.shade(A.zoo[o.id], '#cfd8ff'), px - 4) : H.icon(A.spr.star, px - 4));
      // 2行：なにが（小さく）・あと どれだけ（大きく）
      var g2 = tx.goal2(o, tx), b2;
      s = document.createElement('span'); if (g2.s) { b2 = document.createElement('small'); b2.textContent = g2.s; s.appendChild(b2); } b2 = document.createElement('b'); b2.textContent = g2.b; s.appendChild(b2); box.appendChild(s);
      fitRow(box, 1);
      if (into) { px = parseFloat(getComputedStyle(box).fontSize); for (var t = 0; t < 6 && box.scrollWidth > box.clientWidth + 1; t++) box.style.fontSize = (px *= 0.95) + 'px'; }      // 絵と余白は ちぢまないので、入るまで少しずつ
    },
    // なおす式：ふだんは nao.left()（小2は 写した式だけ）。写してばかりの回で「3もん なおすと もらえる！」と言ったときは、5問に足りるまで 直した式も足す
    naoLeft: function (r) { var a = r.nao ? r.owe ? r.nao.left(5) : r.nao.left() : []; return r.owe && profile.grade < 4 ? a.slice(0, 3) : a; },      // 小2は、ボタンの「なおす 3もん」と 同じ数だけ ならべる
    // つぎの空の小さな絵（空の色と、そこにある大きなもの）
    zonePic: function (o) {
      var w = NB.Ways.get(o.way), id = o.z < 6 ? w.tiers[o.z] : w.far[o.z - 6], l = w.looks[id], c = document.createElement('canvas'), g, A = NB.Art, p = l.put && l.put[0] && l.put[0][0] !== 'tower' ? A.need(l.put[0][0]) : o.z === 5 ? A.need(w.goal) || A.spr[w.goal] : null, k;
      c.width = 116; c.height = 88; c.className = 'nb-ico nb-zonepic'; g = c.getContext('2d'); g.drawImage(A.sky[id], 0, 0, 4, 256, 0, 0, 116, 88);
      if (l.dark) { g.fillStyle = 'rgba(255,255,255,0.8)'; for (k = 0; k < 14; k++) g.fillRect((k * 37) % 113, (k * 23) % 85, 2, 2); }
      if (p) { k = Math.min(94 / p.w, 74 / p.h) * (o.z === 5 ? 1 : 0.95); g.drawImage(p, 58 - p.w * k / 2, 44 - p.h * k / 2, p.w * k, p.h * k); } else g.drawImage(A.spr.star, 38, 24, 40, 40);
      return c;
    },

    // ---- なおし：まちがえた問題を、その場で1問ずつ（shared/naoshi.js）。左に、いっしょに とんだ子が立って、直すたびに よろこぶ
    // hb ＝ 「本番」の結果から（{ nao, done }。高さの話は しない）
    openNaoshi: function (hb) {
      var S = NB.Game.S, r = hb && hb.nao ? hb : S.result, set = S.profile.settings || {}, ctl, cv, items;
      if (!r || !r.nao || (r !== hb && (S.scene !== 'result' || S.ending > 0 || S.gift)) || !(items = r === hb ? r.nao.left() : UI.naoLeft(r)).length) return;
      NB.Sfx.start();
      stand = null;
      ctl = KG.Naoshi.open({
        host: app, learn: S.profile.learn, items: items, max: 5, grade: profile.grade,
        padSide: set.padSide === 'left' ? 'left' : 'right', padLayout: set.padLayout === 'calc' ? 'calc' : 'phone', symbols: KG.Pad.symbolsFor(S.profile),
        sfx: { key: function (i) { NB.Sfx.key(i); }, ok: function (k, n) { NB.Sfx.naoOk(k, n); }, miss: function () { NB.Sfx.miss(); if (stand) stand.think(true); }, hint: function (lv) { if (lv >= 3) NB.Sfx.reveal(); else NB.Sfx.assist(); }, copy: function () { NB.Sfx.soft(); }, soft: function () { NB.Sfx.soft(); }, done: function (x) { if (x.solved) NB.Sfx.naoDone(x.solved); }, stamp: function () { NB.Sfx.naoAll(); } },
        onSolve: function () { if (stand) { stand.think(false); stand.joy(); } },
        onDone: function (x) { if (stand) stand.off(); stand = null; $('side').style.visibility = ''; if (r === hb) hb.done(x); else UI.naoshiDone(x); },
      });
      $('side').style.visibility = 'hidden';      // 下に かくれている うちのテンキー（なおしの画面が 自分のテンキーを出す）
      cv = document.createElement('canvas');
      cv.className = 'nb-nao-chara';
      ctl.stage.appendChild(cv);
      stand = NB.Puppet.create(cv, R.charaId(), { plat: true, foot: 0.78, k: R.geo.u * 1.45, shy: true, wear: true, flip: set.padSide === 'left' });
      KG.Platform.onTap(cv, function () { NB.Sfx.poke(R.charaId(), stand ? stand.poke() : 0); }, { sound: false });
      NB.Game._.ev('naoshiopen', { n: items.length });
    },
    // なおしから もどった：直した分だけ 高さがのびる
    naoshiDone: function (x) {
      var r = NB.Game.S.result, was = r.alt, d = NB.Game._.naoshiDone(x.solved, !!x.all);
      if (d.newBest) UI.resultHead(r);
      UI.resultLines(r);
      fitCard();
      ring = { r: r, t: 1 };
      if (d.m > 0 && r.mode === 'fly') {
        count = { from: was, to: r.alt, t: -0.15, dur: 0.6, last: -1 };
        $('resPlus').textContent = tx.naoPlus(d.m);
        anim($('resPlus'), [{ transform: 'translateY(14px) scale(0.6)', opacity: 0 }, { transform: 'translateY(0) scale(1.15)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 340, delay: 260, fill: 'backwards', easing: 'ease-out' });
      }
      if (d.newBest) { anim($('resHeadB'), [{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1.16)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 360, easing: 'ease-out' }); NB.Sfx.result(true, 'gold'); R.celebrate(); }
      if (x.solved) { R.joy(0.2); if (restMe) restMe.joy(); }
      if (NB.Game.resting()) UI.resultGoal(r, $('restGoal'), 72);
      if (d.deco) NB.Game._.giftNow(d.deco, function () { UI.resultLines(r); fitCard(); if (NB.Game.resting()) UI.rest(r); });      // 3問 直したので、もらえた
    },
    hideResult: function () {
      $('result').classList.remove('nb-on');
      $('cele').classList.remove('nb-on');
      UI.rest(null);
      count = null; ring = null;
      R.restart();
    },

    // 毎フレーム（結果のカウントアップ）
    tick: function (dt) {
      if (ring) { ring.t += dt; if (ring.t >= 0) { var rk = Math.min(1, ring.t / 0.7); drawRing(ring.r, 1 - (1 - rk) * (1 - rk)); if (rk >= 1) ring = null; } }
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
