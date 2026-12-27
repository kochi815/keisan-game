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

  // メダルの丸（色だけ。絵文字は使わない）
  function medal(kind, on) {
    var i = document.createElement('i');
    i.className = 'nb-medal' + (on ? ' nb-on' : '');
    i.setAttribute('data-kind', kind);
    return i;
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
      $('resPerLabel').textContent = tx.resPer;
      $('resGrewTag').textContent = tx.resGrewTag;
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
    // 結果の画面：次の回の相手は、カードの下の「きょうの やること」（home.js。hub.js の refresh が作る）
    nextRun: function () {},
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
    passAgain: function () { NB.Hud.pop('ghost'); },
    found: function (id) { R.found(id); },
    banner: function (label, kind) { R.banner(label, kind); },
    lastJump: function (label) { R.lastJump(label); },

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

    // ---- 結果（6 秒以内に次へ行ける。式バーには次の回の1問目がもう出ている）
    //   高度のカウントアップ → 相手との差（勝ったらメダル）→ 1問あたりの秒数（このプレイの中央値。矢印は付けない）
    //   → のびた所 → 「あと少し」を1行（新記録・そらランクのときは、その知らせ）
    showResult: function (r) {
      $('resAlt').textContent = '0';
      // そらランクの印（上がったことのある子だけ。見出しの左に小さく）
      $('resRankTag').textContent = r.rank > 0 ? tx.rankTag(r.rank) : '';
      $('resRankTag').classList.toggle('nb-on', r.rank > 0);
      count = { from: 0, to: r.alt, t: 0, dur: Math.min(1.1, 0.4 + r.alt / 900), last: -1 };
      var gh = $('resGhost');
      gh.classList.toggle('nb-on', !!r.ghost);
      gh.textContent = '';
      if (r.ghost) {
        var name = tx.ghostName(r.ghost.kind, r.ghost.far);
        gh.classList.toggle('nb-win', r.ghost.win);
        (r.medals || []).forEach(function (k) { gh.appendChild(medal(k, true)); });
        gh.appendChild(document.createTextNode(r.ghost.win ? tx.resWin(name, r.ghost.diff) : tx.resLose(name, r.ghost.diff)));
      }
      // きょうのメダル（ブロンズ → シルバー → ゴールド。取ったものに色がつく）
      var md = $('resMedals'), i;
      md.textContent = '';
      md.classList.toggle('nb-on', r.rungs.length > 0);
      for (i = 0; i < r.rungs.length; i++) md.appendChild(medal(r.rungs[i], r.medalsToday.indexOf(r.rungs[i]) >= 0));
      // 秒数：いちばん多く解いた計算の、いまの速さ（はじめより縮んでいれば「はじめ ◯びょう」も）。選べないときだけ、この回の まん中の値
      $('resPerLabel').textContent = r.per ? r.per.name : tx.resPer;
      $('resPer').textContent = r.per ? tx.secs(r.per.ms) : r.medMs ? tx.secs(r.medMs) : '-';
      $('resWas').textContent = r.per && r.per.was ? tx.resWas(r.per.was) : '';
      // 問題の数。「はじめ」も出る回は、行がカードからはみ出すので ゆずる（1024×768 の「くり上がり2けた 12.3びょう はじめ 15.4びょう」）
      $('resN').textContent = r.per && r.per.was ? '' : tx.resN(r.n);
      var grew = $('resGrew');
      grew.classList.toggle('nb-on', !!r.grew);
      if (r.grew) {
        var sk = KG.Learn.skill(r.grew.skill);
        $('resGrewText').textContent = tx.resGrew(sk ? sk.short || sk.name : '', r.grew.before, r.grew.after);
      }
      // にがてを こくふくした（せいざに なった）：いちばんほめてよい所なので、カードの中の金色の1行にする
      $('resClear').textContent = '';
      $('resClear').classList.toggle('nb-on', r.cleared > 0);
      if (r.cleared > 0) {
        $('resClear').appendChild(NB.Home.icon(NB.Art.spr.star, 28));
        $('resClear').appendChild(document.createTextNode(tx.resCleared(r.clearedText.replace(/ /g, ''), r.cleared)));
      }
      // みがいた星・新しいくもり星（あったときだけ）
      var sr = $('resStars');
      sr.textContent = '';
      sr.classList.toggle('nb-on', r.polished > 0 || r.clouded > 0);
      if (r.polished > 0) {
        // 1つの知らせ＝絵と文字をひとまとめ（せまい画面では、知らせごとに行をかえる。キャラクターの上にのびない）
        var po = document.createElement('span');
        po.appendChild(NB.Home.icon(NB.Art.spr.star, 28));
        po.appendChild(document.createTextNode(tx.resPolished(r.polished)));
        sr.appendChild(po);
      }
      if (r.clouded > 0) {
        var cl = document.createElement('em');
        cl.appendChild(NB.Home.icon(NB.Art.starLv[0], 28));
        cl.appendChild(document.createTextNode(tx.resClouded(r.clouded)));
        cl.style.display = 'inline-flex';
        cl.style.alignItems = 'center';
        cl.style.gap = '0.3em';
        if (!(r.polished > 0)) cl.style.marginLeft = '0';
        sr.appendChild(cl);
      }
      var rk = $('resRank');
      // そらランクが上がった回：知らせは空のまん中のお祝い（home.js の celebrate）と、カードの左上の札が受け持つ。
      // カードの中の行は出さない（カードが高くなって、キャラクターの頭にかかるので）
      rk.textContent = '';
      rk.classList.remove('nb-on');
      if (r.rankUp) UI.setRank(r.rankUp.rank);
      $('resNear').textContent = r.newBest ? tx.resBest : r.near || '';
      $('resNear').classList.toggle('nb-best', !!r.newBest);
      // 良い結果ほど行がふえる：3 行以上のときは、上へつめる（キャラクターの顔にかからないように）
      $('result').classList.toggle('nb-tight', (r.ghost ? 1 : 0) + (r.cleared > 0 ? 1 : 0) + (r.grew ? 1 : 0) + (r.newBest || r.near ? 1 : 0) >= 3);
      $('result').classList.add('nb-on');
      app.setAttribute('data-hub', '1');
      $('balloon').textContent = tx.againHint;
      $('balloon').classList.add('nb-on');
      anim($('result'), [{ transform: 'translateY(24px) scale(0.94)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' });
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
