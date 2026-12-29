/*
 * ズバッと！ほしがえし — DOM の画面（式のパネル・テンキー・タイトル・結果・ひとやすみ）
 * ボタンとテンキーは DOM（Canvas に描かない）。押せるものには data-kg-act。
 * 打った字・光るキー・式の下の文（考え方・答え・案内）・ヒントボタンは shared/help.js（KG.Help）が出す。
 * 毎フレームの DOM 操作はしない（「来るぞ」の線は Web Animations に任せる）。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var KG = window.KG;
  var T = ZB.T;
  var UI = (ZB.UI = {});
  var $ = function (id) { return document.getElementById(id); };

  var app, panel, eq, bar, pad, view, help;
  var barAnim = null, popAnim = null;
  var resTimers = [];
  var role = { retry: 'next', toMap: 'map', again: 'again', dareBig: 'dare' }, handlers = null, shown = null;      // 結果のボタンの役（next / again / aim / map / take）・いま出している中身

  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }
  function cancel(a) { if (a) { try { a.cancel(); } catch (e) { /* もう終わっている */ } } return null; }

  // h = { start, retry（大きいボタン：つぎへ・もう1回）, again（同じ合戦）, map（ちずへ）, pause, resume, quit, key, help・erase（KG.Help の onChange・onErase）, waza（必殺技）, leave（タイトルからランチャーへ）}
  UI.init = function (profile, h) {
    app = $('app'); panel = $('panel'); eq = $('problem'); bar = $('bar');
    var set = profile.settings || {};
    var side = KG.Platform.query('side') || set.padSide;
    app.setAttribute('data-side', side === 'left' ? 'left' : 'right');
    app.setAttribute('data-grade', ZB.Text.kid ? 'kid' : 'big');
    pad = KG.Pad.mount($('pad'), { layout: set.padLayout === 'calc' ? 'calc' : 'phone', symbols: KG.Pad.symbolsFor(profile) });
    view = KG.ProblemView.mount(eq);
    pad.onKey(h.key);
    help = KG.Help.create({ view: view, pad: pad, grade: profile.grade, side: side === 'left' ? 'left' : 'right', onChange: h.help, onErase: h.erase,
      stop: { text: T('foeStop'), profile: profile, key: 'zuba' } });      // ヒントを押すと 敵が止まる（はじめの3回だけ ボタンに添える）
    UI.pad = pad; UI.view = view; UI.help = help;
    $('wazaL').textContent = T('waza');

    $('start').textContent = T('start');
    $('titleSub').textContent = T('sub');
    $('who').textContent = T('whose', profile.name);
    app.style.setProperty('--zb-me', (ZB.Colors[profile.id] || ZB.Colors.guest).main);
    $('titleBackL').textContent = T('back');
    $('pauseTitle').textContent = T('pause');
    $('resume').textContent = T('resume');
    $('quit').textContent = T('quit');

    // 最初のタップ（指を離した瞬間）で音が解錠される。画面のどこを押してもよい
    KG.Platform.onTap($('title'), h.start, { on: 'up', sound: false });
    KG.Platform.onTap($('start'), h.start, { on: 'up', sound: false });
    KG.Platform.onTap($('titleBack'), h.leave, { on: 'up' });     // 内側のボタンだけが反応する（「どこでもスタート」と両立する）
    KG.Platform.onTap($('waza'), h.waza, { sound: false });
    // 結果のボタン：役は回によって入れかわる（role）。大きいほう（#retry）は指の位置
    handlers = h;
    ['retry', 'toMap', 'again', 'dareBig'].forEach(function (id) { KG.Platform.onTap($(id), function () { var r = role[id]; if (r === 'take') openNaoshi(); else h[r === 'aim' ? 'again' : r](); }, { sound: false }); });
    KG.Platform.onTap(document.querySelector('[data-kg-act="pause"]'), h.pause);
    KG.Platform.onTap($('resume'), h.resume);
    KG.Platform.onTap($('quit'), h.quit);
  };

  UI.setScene = function (name) {
    app.setAttribute('data-scene', name);
    if (name !== 'result') { resTimers.forEach(clearTimeout); resTimers.length = 0; clearTimeout(rollT); }
  };

  // ------------------------------------------------------------ 式のパネル
  UI.showProblem = function (p) {
    popAnim = cancel(popAnim);
    panel.classList.remove('zb-pop', 'zb-pop-S', 'zb-pop-A', 'zb-pop-B');
    view.show(p);
  };
  // 「来るぞ」の間だけ、式の上に出る赤い線（ms かけて短くなり、なくなったら 本当に来る）。0 = 消す、-1 = 止める（ヒントを押した：敵も待っている）。
  // ふだんは出さない：いつも出ていた黄色い線は、意味が分からないうえに、考えている子を急かすだけだった
  UI.threat = function (ms) {
    if (ms < 0) { if (barAnim) try { barAnim.pause(); } catch (e) { /* 終わっている */ } panel.classList.remove('zb-threat'); panel.classList.add('zb-hold'); return; }      // 赤いふちを消して、線は青く
    barAnim = cancel(barAnim);
    panel.classList.toggle('zb-threat', ms > 0); panel.classList.remove('zb-hold');
    if (ms > 0) barAnim = anim(bar, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: ms, easing: 'linear', fill: 'forwards' });
  };
  // ------------------------------------------------------------ 「どっちを 切る？」（choice.js）：式の札を2まい。q = { a: 重い式, b: 軽い式 }（null で しまう）、cb(which)
  var pickCb = null, pickReady = false;
  function pickIcon(cv, big) {
    var d = Math.min(2, window.devicePixelRatio || 1), n = 64, A = ZB.Art, g;
    cv.width = cv.height = n * d; g = cv.getContext('2d'); g.scale(d, d);
    if (big) A.put(g, A.guards[0], n / 2, n - 3, 0.82); else [[15, 44, 0.52], [49, 46, 0.52], [32, 61, 0.62]].forEach(function (q, i) { A.put(g, A.mobs[i % 3], q[0], q[1], q[2]); });
  }
  UI.showPicks = function (q, cb) {
    var box = $('picks'), row;
    pickCb = cb || null;
    panel.classList.toggle('zb-picking', !!q);
    if (!q) return;
    if (!pickReady) {
      pickReady = true;
      $('pickGain').textContent = T('pickGain');
      ['a', 'b'].forEach(function (w) { KG.Platform.onTap(box.querySelector('.zb-pick-' + w), function () { if (pickCb) pickCb(w); }, { sound: false }); });
    }
    ['a', 'b'].forEach(function (w) {
      var b = box.querySelector('.zb-pick-' + w), s = b.querySelector('span'), eq2, px;
      pickIcon(b.querySelector('canvas'), w === 'a');
      while (s.firstChild) s.removeChild(s.firstChild);
      eq2 = KG.ProblemView.equation(q[w], { answer: false }); s.appendChild(eq2);
      if (q[w].note) { px = document.createElement('i'); px.textContent = q[w].note === 'やくぶんして' ? '約分して' : q[w].note; s.appendChild(px); }      // 答え方の指定（約分して・小数で）も、選ぶ前に見せる
      // 札に1行で入る いちばん大きい字に
      s.style.fontSize = '';
      for (px = parseFloat(getComputedStyle(s).fontSize); px > 14 && (Math.max(eq2.scrollWidth, s.scrollWidth) > s.clientWidth || eq2.offsetHeight > s.clientHeight + 4); px -= 1.5) s.style.fontSize = px + 'px';
      anim(b, [{ transform: 'translateX(' + (w === 'a' ? 60 : 90) + 'px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: w === 'a' ? 170 : 230, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' });
    });
  };
  // どちらの1字目でもない字を打った：まちがいではない。札が2まいとも 小さく はずむ
  UI.pickMiss = function () { ['a', 'b'].forEach(function (w) { anim($('picks').querySelector('.zb-pick-' + w), [{ transform: 'scale(1)' }, { transform: 'scale(1.05)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 260 }); }); ZB.Fx.text('num', ZB.Art.label(T('pickHow'), 'name'), ZB.Field.W * 0.5, ZB.Field.H * 0.3, { k: 1.2, d: 1.2 }); };
  // 必殺技のボタン（いきおいが満タンで出る）
  UI.waza = function (on) { app.classList.toggle('zb-waza-on', !!on); };
  // 式を片づける。fin = とどめのあと：答えは金色のまま残し、テンキーは「もう打たなくてよい」見た目（うすく）にする
  UI.clearProblem = function (fin) {
    UI.threat(0); UI.waza(false);
    help.stop();
    if (!fin) { panel.classList.remove('zb-pop', 'zb-pop-S', 'zb-pop-A', 'zb-pop-B'); view.clear(); }
    pad.hint(null);
    pad.setEnabled(!fin);
  };
  UI.flash = function (key, kind) { pad.flash(key, kind); };
  // 正解の瞬間：式が金色に光って 118% にポップ（パネルの中だけ）
  UI.pop = function (rank) {
    panel.classList.add('zb-pop', 'zb-pop-' + rank);
    // 長い式は 118% にするとパネルからはみ出すので、収まる倍率までにする
    var row = view.el.firstChild, rw = row ? row.offsetWidth : 0, s = rw > 0 ? Math.min(1.18, (panel.clientWidth - 28) / rw) : 1.18;
    s = Math.max(1, Math.min(s, (panel.clientHeight - 30) / Math.max(1, row ? row.offsetHeight : 1)));
    s = Math.min(s, 1.12);
    popAnim = anim(eq, [{ transform: 'scale(1)' }, { transform: 'scale(' + s + ')', offset: 0.5 }, { transform: 'scale(' + (1 + (s - 1) * 0.85) + ')' }],
      { duration: 100, easing: 'ease-out', fill: 'forwards' });
  };

  // 一時停止の間は、速さの線も止める
  UI.freeze = function (on) {
    if (!barAnim || panel.classList.contains('zb-hold')) return;
    try { if (on) barAnim.pause(); else barAnim.play(); } catch (e) { /* 終わっている */ }
  };

  // ------------------------------------------------------------ 結果（docs/spec-final.md 7.6）
  // 見せるのは、かえした星と★・いちばん大きいこと1つ（d.head）・小さい1行（d.sub。無い回もある）・つぎに もらえるもの・ボタン。まちがえた問題は 左の戦場の下に「きょうの なおし」。
  // d の中身は result.js（R.show）。押せるボタンは最初から出ている（押せるようになる時刻は R.guard）。お世辞は言わない
  UI.resultReady = function (on) { $('resBtns').classList.toggle('zb-wait', !on); };
  // まだ押せない間に押した：ボタンが小さく ゆれて、木の音がする
  UI.resultWait = function () {
    anim($('resBtns'), [{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 160 });
    ZB.Sfx.keyOff();
  };
  // 1行の字が箱に入らないときだけ、字を小さくする
  UI.fit = function (node) {
    node.style.fontSize = '';
    var w = node.clientWidth, t = node.scrollWidth;
    if (t > w && w > 0) node.style.fontSize = Math.floor(parseFloat(getComputedStyle(node).fontSize) * w / t * 98) / 100 + 'px';
  };
  // ボタンの役 → data-kg-act・字
  var ACT = { next: 'retry', again: 'again', aim: 'again', map: 'map', take: 'naoshi', dare: 'strong' }, WORD = { next: 'next', again: 'retry', aim: 'aim', map: 'toMapBig', take: 'take', dare: 'strongAgain' }, SMALL = { next: 'nextS', again: 'again', map: 'toMap', dare: 'strongBtn', aim: 'aim' };
  function resultButtons(d) {
    var m = d.main, name = ZB.Text.stageName(d.target || d.stage), word = T(m === 'aim' && d.near && d.near.kind === 'crown' ? 'aimCrown' : m === 'take' && d.strong ? 'takeS' : WORD[m]), nc = d.near && d.near.kind === 'crown' && d.rec, small = m === 'map' ? [nc ? 'aim' : 'next'] : m === 'next' ? ['map', 'again'] : m === 'aim' && d.advance ? ['next', 'map'] : m === 'take' ? ['map', d.strong ? 'dare' : 'again'] : ['map'];
    // 強敵：はじめて会えるようになった回は、大きいボタンが2つ（「強敵に挑む！」と「つぎへ」）。もう知っている子には、小さいボタンの1つ（赤い）
    var two = d.dare === 'new' && m !== 'take' && !d.strong && !d.news.lap, foe = d.strong ? d.strong.kuni : d.dareAt, face;
    if (two) { small = m === 'map' ? [] : ['map']; if (m === 'next' || m === 'map') word = T(SMALL[m]); }
    else if (d.dare && m !== 'take' && !d.strong) small = [small[0] || 'map', 'dare'];
    if (d.news.lap) small = [];                                // つぎの しゅう が始まる：地図の場面を とばさせない
    $('dareBig').style.display = two ? '' : 'none'; $('result').classList.toggle('zb-two', two);
    if (two) UI.foeButton($('dareBig'), $('dareMain'), $('dareSub'), foe, d.stage);
    $('retry').classList.toggle('zb-foe-btn', m === 'dare'); face = $('retryFace'); face.style.display = m === 'dare' ? '' : 'none';
    if (m === 'dare') UI.foeFace(face, foe, d.stage, d.strong.left > 0 && d.strong.left <= d.strong.hp * 0.1 ? 'worry' : '', 84);
    role.retry = m;
    $('retry').setAttribute('data-kg-act', ACT[m]); $('retryMain').textContent = word;
    $('retry').style.setProperty('--kg-btn-size', 'calc(var(--kg-u) * ' + Math.min(54, Math.round((two ? 176 : m === 'dare' ? 300 : 366) / Math.max(two ? 3 : 4, word.length))) + ')');
    $('retrySub').textContent = two ? '' : m === 'next' ? T('nextTo', name) : m === 'aim' ? T('aimSub') : m === 'take' ? T(d.strong ? 'takeSubS' : 'takeSub', ZB.Result.todo(d).length) : m === 'dare' ? ZB.Text.lordName(foe) + '　' + T('strongHp', ZB.Strong.hpOf(ZB.Game.X.save, foe)) : (m === 'again' && !d.gate) ? ZB.Text.stageName(d.stage) : '';
    ['toMap', 'again'].forEach(function (id, i) {
      var r = small[i], b = $(id);
      b.classList.toggle('zb-dare', r === 'dare');
      b.style.display = r ? '' : 'none';
      if (!r) return;
      role[id] = r; b.setAttribute('data-kg-act', ACT[r]); b.textContent = T(SMALL[r]); b.classList.toggle('zb-aims', r === 'aim');
    });
  }
  // 強敵の顔（ボタンの中）・強敵のボタン（顔・「強敵に挑む！」・名前とレベル。さいごに負けた相手なら「あと126！」）。stageId = 季節を決めるステージ（省くと いまの しゅう）
  UI.foeFace = function (cv, kuni, stageId, mood, px) {
    var dp = Math.min(2, window.devicePixelRatio || 1), st = ZB.Stages.of(kuni, 3, stageId ? (ZB.Stages.get(stageId) || {}).lap : ZB.Game.X.save.lap), g;
    cv.width = cv.height = px * dp; g = cv.getContext('2d'); g.scale(dp * px / 132, dp * px / 132); ZB.Art.put(g, ZB.Art.bossFace(ZB.Stages.lookOf(st), mood), 66, 66, 1);
  };
  UI.foeButton = function (b, main, sub, kuni, stageId) {
    var s = ZB.Game.X.save, q = s.strong[kuni], last = s.strongLast && s.strongLast.id === kuni ? s.strongLast : null, lv = ZB.Strong.lv(s, kuni);
    UI.foeFace(b.querySelector('canvas'), kuni, stageId, last && q && last.left <= q.hp * 0.12 ? 'worry' : '', 104);
    main.textContent = T(q && q.n > 0 && !(q.win > 0) ? 'strongAgainS' : 'strongGoBig');
    b.style.setProperty('--kg-btn-size', 'calc(var(--kg-u) * ' + Math.min(36, Math.floor(158 / main.textContent.length)) + ')');
    sub.textContent = last ? T('strongLeftS', T('fmt', last.left)) : (lv > 1 ? T('strongLv', lv) + '　' : '') + ZB.Text.lordName(kuni);
    sub.classList.toggle('zb-left', !!last);
  };
  function gatePic(ajar) { var c = $('resGate'), dp = Math.min(2, window.devicePixelRatio || 1), g; c.width = c.height = 84 * dp; g = c.getContext('2d'); g.scale(dp, dp); ZB.Render.gateIcon(g, 42, 44, 1.72, ajar); }
  // 左の戦場の下：きょうの なおし（最大3つ）。取れなかった合戦では、大きいボタンが「なおして とる！」なので、一覧には ボタンを付けない
  function naoList(d) {
    var box = $('resNao'), list = null;
    while (box.firstChild) box.removeChild(box.firstChild);
    box.className = 'zb-nao';
    if (d.main === 'take') return false;           // 「なおして とる！」：門と大将の絵のまま。式の ならんだ紙は出さない（なおしの画面で 1つずつ出て、とったあとに ぜんぶ ならぶ）
    // 負けた回（大きいボタンが もう1回）：大将の顔が かくれないように 3つまで
    if (d.nao && d.nao.count()) list = KG.Naoshi.list(d.nao.items, { max: ZB.Show.standing() ? 3 : 0, grade: ZB.Game.X.profile.grade, onStart: openNaoshi });
    if (list) box.appendChild(list);
    return !!list;
  }
  function openNaoshi() {
    var d = shown;
    if (!d || ZB.Game.scene !== 'result' || !ZB.Result.todo(d).length) return;
    ZB.Sfx.page();
    // 終わったら結果へ。直して もらえたものがあれば、先に「もらった！」
    ZB.Nao.open(d, function (o) {
      if (!o || ZB.Game.scene !== 'result') return;
      if (o.gift && ZB.Game.onGift) ZB.Game.onGift(o.d, function () { UI.showResult(o.d, o); }); else UI.showResult(o.d, o);
    });
  }
  UI.openNaoshi = openNaoshi;
  // とどめのとき左の戦場で回った合計が、右の数字の場所へ飛んできて そのまま収まる（もう見た数を 0 から数え直さない）
  function flyStars(node) {
    var f = $('cv').getBoundingClientRect(), r = node.getBoundingClientRect(), x = f.left + f.width * (ZB.Render.mirror ? 0.53 : 0.47) - (r.left + r.width / 2), y = f.top + f.height * 0.4 - (r.top + r.height / 2);
    ZB.Fx.texts.forEach(function (t) { if (t.kind === 'roll') t.t = t.d; });
    return anim(node, [{ transform: 'translate(' + x + 'px,' + y + 'px) scale(1.05)' }, { transform: 'translate(0,0) scale(1)', easing: 'ease-out' }], { duration: 260, easing: 'cubic-bezier(0.5, 0, 0.6, 1)', fill: 'backwards' });
  }
  // 星の数・★3つ・おうかん・花まるが1行に入らないとき（小さい画面で5けた）は、数字を小さくする（右の おうかんが 画面の外に出ていた）
  function fitStars(s3, best) {
    var n = $('resStars').parentNode, w, over;
    n.style.fontSize = '';
    if (best) {                                    // 「前 3,903 ▶ ★ 7,860」が 枠に1行で入る大きさに
      w = 0; Array.prototype.forEach.call(n.children, function (x) { w += x.offsetWidth; }); w += 0.3 * parseFloat(getComputedStyle(n).fontSize); over = w - n.clientWidth;
      if (over > 0) n.style.fontSize = Math.floor(parseFloat(getComputedStyle(n).fontSize) * (w - over) / w) + 'px';
      return;
    }
    w = n.offsetWidth; over = w + s3.offsetWidth + 22 - n.parentNode.clientWidth;
    if (w > 0 && over > 0) n.style.fontSize = Math.floor(parseFloat(getComputedStyle(n).fontSize) * (w - over) / w) + 'px';
  }
  // 自己ベスト：星の数の所が 金の枠になって、「前 3,903 → 7,860」と数が回る（どの見出しの回でも。1.1 秒）。回り終わったら はずんで、左の戦場に星
  var rollT = 0;
  function bestRoll(d) {
    var n = $('resStars'), from = d.prevBest | 0, to = d.stars, t0 = performance.now(), i = 0;
    function step() {
      var k = Math.min(1, (performance.now() - t0) / 1100), e = 1 - Math.pow(1 - k, 2.4), was = n.textContent;
      n.textContent = T('fmt', Math.round(from + (to - from) * e));
      if (k < 1) { if (was !== n.textContent && i++ % 4 === 0) ZB.Sfx.count(Math.min(11, Math.round(k * 12)), false); rollT = setTimeout(step, 33); return; }
      ZB.Sfx.count(12, true); ZB.Sfx.best();
      anim(n, [{ transform: 'scale(1)' }, { transform: 'scale(1.34)', offset: 0.3 }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
      anim($('resBestTag'), [{ transform: 'rotate(-3deg) scale(1)' }, { transform: 'rotate(3deg) scale(1.25)', offset: 0.35 }, { transform: 'rotate(-3deg) scale(1)' }], { duration: 460, easing: 'ease-out' });
      ZB.Fx.sparks(ZB.Field.W * 0.5, ZB.Field.H * 0.3, ZB.Field.u, 34, 1.8, ZB.Art.star); ZB.Strike.shoot(2);
    }
    clearTimeout(rollT); step();
  }
  // back = なおしから もどってきた（result.js の R.solved の戻り値 { add, crown, took }）：数字は飛んでこない。足したぶんだけ はずむ
  UI.showResult = function (d, back) {
    var Sfx = ZB.Sfx, news = d.news, h = d.head, hd = $('resHead'), s3 = $('resS3'), ln = $('resLine'), words = T.apply(null, [(h.k.indexOf('near_') === 0 ? '' : 'hd_') + h.k].concat(h.args)), i, quiet = back && !back.add && !back.took, late = back ? 0 : 900, roll = d.best && d.prevBest > 0 && (!back || back.best), box = d.best && d.prevBest > 0;
    function at(ms, fn) { resTimers.push(setTimeout(fn, ms)); }
    resTimers.forEach(clearTimeout); resTimers.length = 0; clearTimeout(rollT);
    shown = d;
    view.clear();
    // ★3つのとなりに おうかん（線がある合戦だけ）と、おだいの 花まる（2しゅうめ から）
    s3.className = 'zb-res-s3'; s3.setAttribute('data-n', String(d.star3 ? d.star3.count : 0)); s3.setAttribute('data-gold', d.star3 && d.star3.gold ? '1' : '');      // 全問正解は 金の★3
    $('resCrown').style.display = d.crownLine > 0 ? '' : 'none'; $('resCrown').classList.toggle('zb-got', !!d.crown);
    $('resOdai').style.display = d.odai ? '' : 'none'; $('resOdai').classList.toggle('zb-got', !!(d.odai && d.odai.done));
    $('resStage').parentNode.style.display = ZB.Text.kid && !d.strong ? 'none' : '';      // 小2は 文字を へらす（場所は 大きいボタンの下にも書いてある）
    $('resStage').textContent = d.strong ? ZB.Text.strongStage(d.stage) : ZB.Text.stageName(d.stage);
    $('resAcc').textContent = d.n ? T('resAcc', d.run) : '';
    if (d.kiwa > 0) { i = document.createElement('em'); i.className = 'zb-res-kiwa'; i.textContent = T('resKiwa', d.kiwa); $('resAcc').appendChild(i); }      // 極が出た回だけ：何回 出たか
    UI.fit($('resAcc'));
    // つぎの★の条件（★3なら出さない）
    $('resMay').textContent = d.star3 && d.star3.next ? T('starMay', d.star3.next, d.star3.may, d.star3.needOk) : '';
    // 自己ベストの枠（回り終わったあとの大きさで 入るか見てから、前の数にもどす）
    $('resStars').parentNode.parentNode.classList.toggle('zb-best', box); $('resBestTag').textContent = box ? T('bestTag') : ''; $('resPrev').textContent = box ? T('bestPrev') + ' ' + T('fmt', d.prevBest) : '';
    $('resStars').textContent = T('fmt', d.stars);
    fitStars(s3, box);
    if (roll) $('resStars').textContent = T('fmt', d.prevBest);
    resultButtons(d);
    // いちばん大きいこと1つ
    hd.className = 'zb-res-head zb-tone-' + h.tone + (words[0] ? '' : ' zb-one') + (d.gate ? ' zb-gated' : '');
    if (d.gate) gatePic(d.gate === 'near');           // 取れなかった回：門の絵（あと少しなら すきまから光）
    $('resHeadS').textContent = words[0]; $('resHeadB').textContent = words[1];
    UI.fit($('resHeadS')); UI.fit($('resHeadB'));
    ln.className = 'zb-res-line' + (d.sub ? ' zb-res-' + d.sub.tone : ''); ln.textContent = d.sub ? d.sub.text : '';
    UI.fit(ln);
    if (ZB.Home) ZB.Home.nextBar($('resNext'), ZB.Game.X.save, true);
    // 本気度が上がった・もっと強いのが来た：下の1行のかわりに（だまって難しくしない）
    if (d.dare === 'new' || (d.heatUp && !d.sub)) { ln.className = 'zb-res-line zb-res-heat'; ln.textContent = T(d.dare === 'new' ? 'strongCome' : 'heatRes'); UI.fit(ln); }
    // なおしの一覧（もらったものがある回は、「もらった！」を閉じてから ここへ来る：重ならない）
    if (naoList(d)) at(late, function () { $('resNao').classList.add('zb-on'); });
    // 数字が飛んできて（0.26秒）収まる → 見出し → ★ → 小さい1行
    if (roll) at(back ? 260 : 460, function () { bestRoll(d); });
    if (!back && !roll) { flyStars($('resStars').parentNode); for (i = 0; i < 5; i++) at(i * 50, Sfx.count.bind(Sfx, i * 2, false)); }
    at(back ? 60 : 270, function () {
      if (!quiet && !roll) Sfx.count(12, true);
      if (!quiet && !roll) anim($('resStars').parentNode, [{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' });
      hd.classList.add('zb-on');
    });
    at(back ? 200 : 430, function () {
      s3.className = 'zb-res-s3 zb-on';            // ★が左から順に ともる
      ln.classList.add('zb-on');
      if (quiet) return;
      if (back) { if (back.took) Sfx.took(false); else if (back.crown) Sfx.crown(); return; }
      if (h.k === 'crown') Sfx.crown(); else if (h.tone === 'gold' && !roll) Sfx.best(); else if (h.tone === 'win') Sfx.odai(); else if (d.crown) Sfx.crown();
      else if (!roll && news.dailyDone) Sfx.daily();
    });
    if (back && (back.took || back.crown)) { ZB.Field.hero.victory = 1; ZB.Fx.sparks(ZB.Field.W * 0.5, ZB.Field.H * 0.4, ZB.Field.u, 40, 1.8, ZB.Art.star); if (back.took) { ZB.Field.dawnT = 1; ZB.Field.party = 0.6; ZB.Strike.shoot(4); } }
  };
})();
