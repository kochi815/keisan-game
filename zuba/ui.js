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
  var role = { retry: 'next', toMap: 'map', again: 'again' }, handlers = null, shown = null;      // 結果のボタンの役（next / again / aim / map / take）・いま出している中身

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
    ['retry', 'toMap', 'again'].forEach(function (id) { KG.Platform.onTap($(id), function () { var r = role[id]; if (r === 'take') openNaoshi(); else h[r === 'aim' ? 'again' : r](); }, { sound: false }); });
    KG.Platform.onTap(document.querySelector('[data-kg-act="pause"]'), h.pause);
    KG.Platform.onTap($('resume'), h.resume);
    KG.Platform.onTap($('quit'), h.quit);
  };

  UI.setScene = function (name) {
    app.setAttribute('data-scene', name);
    if (name !== 'result') { resTimers.forEach(clearTimeout); resTimers.length = 0; }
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
    anim($('retry'), [{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 160 });
    ZB.Sfx.keyOff();
  };
  // 1行の字が箱に入らないときだけ、字を小さくする
  UI.fit = function (node) {
    node.style.fontSize = '';
    var w = node.clientWidth, t = node.scrollWidth;
    if (t > w && w > 0) node.style.fontSize = Math.floor(parseFloat(getComputedStyle(node).fontSize) * w / t * 98) / 100 + 'px';
  };
  // ボタンの役 → data-kg-act・字
  var ACT = { next: 'retry', again: 'again', aim: 'again', map: 'map', take: 'naoshi', dare: 'strong' }, WORD = { next: 'next', again: 'retry', aim: 'aim', map: 'toMapBig', take: 'take', dare: 'strongAgain' }, SMALL = { next: 'nextS', again: 'again', map: 'toMap', dare: 'strongBtn' };
  function resultButtons(d) {
    var m = d.main, name = ZB.Text.stageName(d.target || d.stage), word = T(m === 'aim' && d.near && d.near.kind === 'crown' ? 'aimCrown' : WORD[m]), small = m === 'map' ? ['next'] : m === 'next' ? ['map', 'again'] : m === 'aim' && d.advance ? ['next', 'map'] : m === 'take' ? ['map', d.strong ? 'dare' : 'again'] : ['map'];
    // 強敵：はじめて ★3で勝った回は、小さいボタンの1つが「強敵に挑む！」に替わる（もう1回 のかわり。光る）
    if (d.dare && m !== 'take' && !d.strong) small = [small[0] || 'map', 'dare'];
    if (d.news.lap) small = [];                                // つぎの しゅう が始まる：地図の場面を とばさせない
    role.retry = m;
    $('retry').setAttribute('data-kg-act', ACT[m]); $('retryMain').textContent = word;
    $('retry').style.setProperty('--kg-btn-size', 'calc(var(--kg-u) * ' + Math.min(54, Math.round(366 / Math.max(4, word.length))) + ')');
    $('retrySub').textContent = m === 'next' ? T('nextTo', name) : m === 'aim' ? T('aimSub') : m === 'take' && d.gate && d.nao ? T('takeSub', Math.min(5, d.nao.left().length)) : (m === 'again' && !d.gate) ? ZB.Text.stageName(d.stage) : '';
    ['toMap', 'again'].forEach(function (id, i) {
      var r = small[i], b = $(id);
      b.classList.toggle('zb-dare', r === 'dare');
      b.style.display = r ? '' : 'none';
      if (!r) return;
      role[id] = r; b.setAttribute('data-kg-act', ACT[r]); b.textContent = T(SMALL[r]);
    });
  }
  function gatePic(ajar) { var c = $('resGate'), dp = Math.min(2, window.devicePixelRatio || 1), g; c.width = c.height = 84 * dp; g = c.getContext('2d'); g.scale(dp, dp); ZB.Render.gateIcon(g, 42, 44, 1.72, ajar); }
  // 左の戦場の下：きょうの なおし（最大3つ）。取れなかった合戦では、大きいボタンが「なおして とる！」なので、一覧には ボタンを付けない
  function naoList(d) {
    var box = $('resNao'), list = null;
    while (box.firstChild) box.removeChild(box.firstChild);
    box.className = 'zb-nao';
    if (d.nao && d.nao.count()) list = KG.Naoshi.list(d.nao.items, { max: d.gate || d.main === 'take' ? 5 : 0, grade: ZB.Game.X.profile.grade, onStart: d.main === 'take' ? null : openNaoshi });
    if (list) box.appendChild(list);
    return !!list;
  }
  function openNaoshi() {
    var d = shown;
    if (!d || ZB.Game.scene !== 'result' || !d.nao || !d.nao.left().length) return;
    ZB.Sfx.page();
    ZB.Nao.open(d, function (o) { if (o && ZB.Game.scene === 'result') UI.showResult(o.d, o); });
  }
  UI.openNaoshi = openNaoshi;
  // とどめのとき左の戦場で回った合計が、右の数字の場所へ飛んできて そのまま収まる（もう見た数を 0 から数え直さない）
  function flyStars(node) {
    var f = $('cv').getBoundingClientRect(), r = node.getBoundingClientRect(), x = f.left + f.width * (ZB.Render.mirror ? 0.53 : 0.47) - (r.left + r.width / 2), y = f.top + f.height * 0.4 - (r.top + r.height / 2);
    ZB.Fx.texts.forEach(function (t) { if (t.kind === 'roll') t.t = t.d; });
    return anim(node, [{ transform: 'translate(' + x + 'px,' + y + 'px) scale(1.05)' }, { transform: 'translate(0,0) scale(1)', easing: 'ease-out' }], { duration: 260, easing: 'cubic-bezier(0.5, 0, 0.6, 1)', fill: 'backwards' });
  }
  // 星の数・★3つ・おうかん・花まるが1行に入らないとき（小さい画面で5けた）は、数字を小さくする（右の おうかんが 画面の外に出ていた）
  function fitStars(s3) {
    var n = $('resStars').parentNode, w, over;
    n.style.fontSize = '';
    w = n.offsetWidth; over = w + s3.offsetWidth + 22 - n.parentNode.clientWidth;
    if (w > 0 && over > 0) n.style.fontSize = Math.floor(parseFloat(getComputedStyle(n).fontSize) * (w - over) / w) + 'px';
  }
  // back = なおしから もどってきた（result.js の R.solved の戻り値 { add, crown, took }）：数字は飛んでこない。足したぶんだけ はずむ
  UI.showResult = function (d, back) {
    var Sfx = ZB.Sfx, news = d.news, h = d.head, hd = $('resHead'), s3 = $('resS3'), ln = $('resLine'), words = T.apply(null, [(h.k.indexOf('near_') === 0 ? '' : 'hd_') + h.k].concat(h.args)), i, quiet = back && !back.add && !back.took, late = !back && news.unlocks.length ? 3750 : back ? (back.gift ? 3750 : 0) : 900;
    function at(ms, fn) { resTimers.push(setTimeout(fn, ms)); }
    resTimers.forEach(clearTimeout); resTimers.length = 0;
    shown = d;
    view.clear();
    // ★3つのとなりに おうかん（線がある合戦だけ）と、おだいの 花まる（2しゅうめ から）
    s3.className = 'zb-res-s3'; s3.setAttribute('data-n', String(d.star3 ? d.star3.count : 0)); s3.setAttribute('data-gold', d.star3 && d.star3.gold ? '1' : '');      // 全問正解は 金の★3
    $('resCrown').style.display = d.crownLine > 0 ? '' : 'none'; $('resCrown').classList.toggle('zb-got', !!d.crown);
    $('resOdai').style.display = d.odai ? '' : 'none'; $('resOdai').classList.toggle('zb-got', !!(d.odai && d.odai.done));
    $('resStage').parentNode.style.display = ZB.Text.kid && !d.strong ? 'none' : '';      // 小2は 文字を へらす（場所は 大きいボタンの下にも書いてある）
    $('resStage').textContent = d.strong ? ZB.Text.strongStage(d.stage) : ZB.Text.stageName(d.stage);
    $('resAcc').textContent = d.n ? T('resAcc', d.run) : '';
    UI.fit($('resAcc'));
    // つぎの★の条件（★3なら出さない）
    $('resMay').textContent = d.star3 && d.star3.next ? T('starMay', d.star3.next, d.star3.may) : '';
    $('resStars').textContent = String(d.stars);
    fitStars(s3);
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
    // なおしの一覧は、もらったものの見せ場が終わってから すべりこむ
    if (naoList(d)) at(late, function () { $('resNao').classList.add('zb-on'); });
    // 数字が飛んできて（0.26秒）収まる → 見出し → ★ → 小さい1行
    if (!back) { flyStars($('resStars').parentNode); for (i = 0; i < 5; i++) at(i * 50, Sfx.count.bind(Sfx, i * 2, false)); }
    at(back ? 60 : 270, function () {
      if (!quiet) Sfx.count(12, true);
      if (!quiet) anim($('resStars').parentNode, [{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' });
      hd.classList.add('zb-on');
    });
    at(back ? 200 : 430, function () {
      s3.className = 'zb-res-s3 zb-on';            // ★が左から順に ともる
      ln.classList.add('zb-on');
      if (quiet) return;
      if (back) { if (back.took) Sfx.took(false); else if (back.crown) Sfx.crown(); return; }
      if (h.k === 'crown') Sfx.crown(); else if (h.tone === 'gold') Sfx.best(); else if (h.tone === 'win' && !news.unlocks.length) Sfx.odai(); else if (d.crown) Sfx.crown();      // もらったものの音は、左の戦場で絵が落ちてきたとき（strike.js の S.prize）
      else if (!news.unlocks.length && news.dailyDone) Sfx.daily();
    });
    if (back && (back.took || back.crown)) { ZB.Field.hero.victory = 1; ZB.Fx.sparks(ZB.Field.W * 0.5, ZB.Field.H * 0.4, ZB.Field.u, 40, 1.8, ZB.Art.star); if (back.took) { ZB.Field.dawnT = 1; ZB.Field.party = 0.6; ZB.Strike.shoot(4); } }
  };
})();
