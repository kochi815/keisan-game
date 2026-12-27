/*
 * ズバッと！ほしがえし — DOM の画面（式のパネル・テンキー・タイトル・結果・ひとやすみ）
 * ボタンとテンキーは DOM（Canvas に描かない）。押せるものには data-kg-act。
 * 毎フレームの DOM 操作はしない（速さの線は Web Animations に任せる）。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var KG = window.KG;
  var T = ZB.T;
  var UI = (ZB.UI = {});
  var $ = function (id) { return document.getElementById(id); };

  var app, panel, eq, bar, ring, msgEl, pad, view;
  var barAnim = null, ringAnim = null, popAnim = null;
  var msgTimer = 0, orderTimer = 0, sticky = '', resTimers = [], wrongEl = null, wrongTimer = 0;
  var swapped = false;           // 結果の画面で、大きいボタンが「ちずを みる！」になっているか（国を取った合戦のあと）

  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }
  function cancel(a) { if (a) { try { a.cancel(); } catch (e) { /* もう終わっている */ } } return null; }

  // h = { start, retry（大きいボタン：つぎへ・もう1回）, again（同じ合戦）, map（ちずへ）, pause, resume, quit, key, leave（タイトルからランチャーへ）, retype（答えの枠をさわった）}
  UI.init = function (profile, h) {
    app = $('app'); panel = $('panel'); eq = $('problem'); bar = $('bar'); ring = $('ring'); msgEl = $('msg');
    var set = profile.settings || {};
    var side = KG.Platform.query('side') || set.padSide;
    app.setAttribute('data-side', side === 'left' ? 'left' : 'right');
    app.setAttribute('data-grade', ZB.Text.kid ? 'kid' : 'big');
    pad = KG.Pad.mount($('pad'), { layout: set.padLayout === 'calc' ? 'calc' : 'phone', symbols: KG.Pad.symbolsFor(profile) });
    view = KG.ProblemView.mount(eq);
    pad.onKey(h.key);
    UI.pad = pad; UI.view = view;

    $('start').textContent = T('start');
    $('titleSub').textContent = T('sub');
    $('who').textContent = T('whose', profile.name);
    app.style.setProperty('--zb-me', (ZB.Colors[profile.id] || ZB.Colors.guest).main);
    $('titleBackL').textContent = T('back');
    $('again').textContent = T('again');
    $('resPerL').textContent = T('resPer');
    $('resAccL').textContent = T('resAcc');
    $('pauseTitle').textContent = T('pause');
    $('resume').textContent = T('resume');
    $('quit').textContent = T('quit');

    // 最初のタップ（指を離した瞬間）で音が解錠される。画面のどこを押してもよい
    KG.Platform.onTap($('title'), h.start, { on: 'up', sound: false });
    KG.Platform.onTap($('start'), h.start, { on: 'up', sound: false });
    KG.Platform.onTap($('titleBack'), h.leave, { on: 'up' });     // 内側のボタンだけが反応する（「どこでもスタート」と両立する）
    KG.Platform.onTap(panel, h.retype, { sound: false });
    // 結果のボタン：大きいほう（#retry）は指の位置。国を取った合戦のあとだけ、大きいほうが「ちずを みる！」に入れかわる
    KG.Platform.onTap($('retry'), function () { (swapped ? h.map : h.retry)(); }, { sound: false });
    KG.Platform.onTap($('toMap'), function () { (swapped ? h.retry : h.map)(); }, { sound: false });
    KG.Platform.onTap($('again'), h.again, { sound: false });
    KG.Platform.onTap(document.querySelector('[data-kg-act="pause"]'), h.pause);
    KG.Platform.onTap($('resume'), h.resume);
    KG.Platform.onTap($('quit'), h.quit);
  };

  UI.setScene = function (name) {
    app.setAttribute('data-scene', name);
    if (name !== 'result') { resTimers.forEach(clearTimeout); resTimers.length = 0; }
  };

  // ------------------------------------------------------------ 式のパネル
  // o = { T: しんそくの目安 ms, timed: 時間の圧をかけてよい問題か, note: 式の下に出しておく案内 }
  UI.showProblem = function (p, o) {
    popAnim = cancel(popAnim);
    panel.classList.remove('zb-pop', 'zb-pop-S', 'zb-pop-A', 'zb-pop-B');
    pad.hint(null);
    wrongOff();
    view.show(p);
    sticky = o.note || '';
    clearTimeout(msgTimer);
    msgEl.textContent = sticky;
    msgEl.classList.remove('zb-msg-big');
    UI.blink(false);
    barAnim = cancel(barAnim); ringAnim = cancel(ringAnim);
    panel.classList.toggle('zb-calm', !o.timed);
    if (o.timed) {
      barAnim = anim(bar, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: o.T, easing: 'linear', fill: 'forwards' });
      ringAnim = anim(ring, [{ opacity: 0.9 }, { opacity: 0 }], { duration: o.T, easing: 'ease-in', fill: 'forwards' });
    }
  };
  // 式を片づける。fin = とどめのあと：答えは金色のまま残し、テンキーは「もう打たなくてよい」見た目（うすく）にする
  UI.clearProblem = function (fin) {
    barAnim = cancel(barAnim); ringAnim = cancel(ringAnim);
    panel.classList.add('zb-calm');
    if (!fin) { panel.classList.remove('zb-pop', 'zb-pop-S', 'zb-pop-A', 'zb-pop-B'); view.clear(); }
    pad.hint(null);
    pad.setEnabled(!fin);
    clearTimeout(msgTimer);
    sticky = ''; msgEl.textContent = ''; msgEl.classList.remove('zb-msg-big');
  };
  UI.calm = function () {
    barAnim = cancel(barAnim); ringAnim = cancel(ringAnim);
    panel.classList.add('zb-calm');
  };
  UI.typed = function (n) { wrongOff(); view.setTyped(n); };          // n = 打てた数か、打った字の配列
  // 答えの枠をゆっくり点滅させる（分数の打ちかけで止まった：「わくを おすと けせるよ」と いっしょに）
  UI.blink = function (on) { panel.classList.toggle('zb-blink', !!on); };
  UI.flash = function (key, kind) { pad.flash(key, kind); };
  UI.hint = function (key) { pad.hint(key == null ? null : key); };
  // まちがえた：枠がゆれて、押した数字（key）が、つぎに入るはずだったマスに赤く出て すぐ消える（枠ぜんぶは赤くしない。合っていた前の字は金のまま）。
  // key が無ければ（答えを見せたあと）ゆれるだけ
  UI.miss = function (key) {
    var ch = eq.querySelector('.kg-ans-ch.kg-next');
    view.miss();
    wrongOff();
    if (key == null || !ch || !/^[0-9.]$/.test(key)) return;
    wrongEl = document.createElement('i'); wrongEl.className = 'zb-wrong'; wrongEl.textContent = key;
    ch.appendChild(wrongEl);
    panel.classList.add('zb-oops');
    wrongTimer = setTimeout(wrongOff, ZB.Tune.missShow);
  };
  function wrongOff() {
    clearTimeout(wrongTimer);
    if (wrongEl && wrongEl.parentNode) wrongEl.parentNode.removeChild(wrongEl);
    wrongEl = null; panel.classList.remove('zb-oops');
  }
  // 一の位から打った：打った数字（＝答えのいちばん右の数字と同じ）を右のマスに少しだけ うすく見せて、左のマスをはずませる
  UI.order = function () {
    var box = eq.querySelector('.kg-ans-box'), ch = box ? box.querySelectorAll('.kg-ans-ch') : [], last = ch[ch.length - 1], first = ch[0];
    if (!last || last === first) return;
    clearTimeout(orderTimer);
    last.classList.add('zb-ghost'); first.classList.add('zb-here1');
    anim(last, [{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
    orderTimer = setTimeout(function () { last.classList.remove('zb-ghost'); first.classList.remove('zb-here1'); }, 750);
  };
  // 答えを見せる。考え方の1行（「21×(9+11)」など）は、長い式ほど いっしょに縮んで読めなくなるので、パネルのあいている所まで大きくする（式は動かさない）
  UI.reveal = function () {
    view.reveal();
    var h = eq.querySelector('.kg-problem-hint'), row = view.el.firstChild;
    if (!h || !row || !(h.offsetWidth > 0)) return;
    var px = parseFloat(getComputedStyle(h).fontSize), top = h.getBoundingClientRect().top, room = eq.getBoundingClientRect().bottom - top;
    var to = Math.min(app.clientHeight * 0.029, px * eq.clientWidth / h.offsetWidth, room / 1.2);
    if (to > px) h.style.fontSize = Math.floor(to * 10) / 10 + 'px';
  };

  // 正解の瞬間：式が金色に光って 118% にポップ（パネルの中だけ）
  UI.pop = function (rank) {
    barAnim = cancel(barAnim); ringAnim = cancel(ringAnim);
    pad.hint(null);
    panel.classList.add('zb-pop', 'zb-pop-' + rank);
    // 長い式は 118% にするとパネルからはみ出すので、収まる倍率までにする
    var row = view.el.firstChild, rw = row ? row.offsetWidth : 0, s = rw > 0 ? Math.min(1.18, (panel.clientWidth - 28) / rw) : 1.18;
    s = Math.max(1, Math.min(s, (panel.clientHeight - 30) / Math.max(1, row ? row.offsetHeight : 1)));
    if (eq.querySelector('.kg-revealed') || eq.classList.contains('kg-revealed')) s = Math.min(s, 1.03);       // 答えを見せた問題：下の考え方の1行が、案内の文に重ならないように
    popAnim = anim(eq, [{ transform: 'scale(1)' }, { transform: 'scale(' + s + ')', offset: 0.5 }, { transform: 'scale(' + (1 + (s - 1) * 0.85) + ')' }],
      { duration: 100, easing: 'ease-out', fill: 'forwards' });
  };

  // 式の下の1行（「8/22 を やくぶん！」など）。ms = 0 なら次の問題まで出したまま。big = 大きい字（いま直すことを伝える文）
  UI.msg = function (text, ms, big) {
    clearTimeout(msgTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('zb-msg-big', !!big);       // 大きい字のうしろでは、速さの線をかくす（style.css）
    anim(msgEl, [{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
    if (ms > 0) msgTimer = setTimeout(function () { msgEl.textContent = sticky; msgEl.classList.remove('zb-msg-big'); }, ms);
  };

  // 一時停止の間は、速さの線も止める
  UI.freeze = function (on) {
    [barAnim, ringAnim].forEach(function (a) {
      if (!a) return;
      try { if (on) a.pause(); else a.play(); } catch (e) { /* 終わっている */ }
    });
  };

  // ------------------------------------------------------------ 結果（docs/spec-zuba.md §7）
  // 見せるのは、かえした星・★・いちばん大きいこと1つ（d.head）・小さい1行（d.sub）・うすい表（小2は「27 / 28もん」だけ、小5は 九九1問の秒と正答率）・つぎに開くもの・ボタン。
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
  // 結果のボタン。ふだん：大「つぎへ！／もう1回！／おいかける！」＋小「ちずへ」「おなじ かっせん」。国を取ったあと：大「ちずを みる！」＋小「つぎへ！」
  function resultButtons(d, news) {
    var big = $('retry'), small = $('toMap'), name = ZB.Text.stageName(d.target || d.stage);
    var goMain = T(d.chase ? 'chase' : d.advance ? 'next' : 'retry');
    swapped = !!news.took;
    big.setAttribute('data-kg-act', swapped ? 'map' : 'retry');
    small.setAttribute('data-kg-act', swapped ? 'retry' : 'map');
    $('retryMain').textContent = swapped ? T('toMapBig') : goMain;
    big.style.setProperty('--kg-btn-size', swapped ? 'calc(var(--kg-u) * 47)' : '');       // 「ちずを みる！」は字が多い（4:3 の画面で ふちに くっつく）
    // 「おいかける！」のときは、だれを追うのか（にげた人数）も言う。国の名前は省く
    $('retrySub').textContent = swapped ? '' : d.chase ? T('chaseTo', d.nigeFled, name.split('・').pop()) : d.advance ? T('nextTo', name) : T('sameTo', name);
    small.textContent = swapped ? goMain : T('toMap');
    small.style.display = news.lap ? 'none' : '';              // つぎの しゅう が始まる：地図の場面を とばさせない
    $('again').style.display = d.advance ? '' : 'none';
  }
  // とどめのとき左の戦場で回った合計が、右の数字の場所へ飛んできて そのまま収まる（もう見た数を 0 から数え直さない）
  function flyStars(node) {
    var f = $('cv').getBoundingClientRect(), r = node.getBoundingClientRect(), x = f.left + f.width * (ZB.Render.mirror ? 0.53 : 0.47) - (r.left + r.width / 2), y = f.top + f.height * 0.4 - (r.top + r.height / 2);
    ZB.Fx.texts.forEach(function (t) { if (t.kind === 'roll') t.t = t.d; });
    return anim(node, [{ transform: 'translate(' + x + 'px,' + y + 'px) scale(1.05)' }, { transform: 'translate(0,0) scale(1)', easing: 'ease-out' }], { duration: 260, easing: 'cubic-bezier(0.5, 0, 0.6, 1)', fill: 'backwards' });
  }
  UI.showResult = function (d) {
    var Sfx = ZB.Sfx, news = d.news, h = d.head, hd = $('resHead'), s3 = $('resS3'), ln = $('resLine'), words = T.apply(null, [(h.k.indexOf('near_') === 0 ? '' : 'hd_') + h.k].concat(h.args)), i, per = !ZB.Text.kid && d.quick > 0 && h.k !== 'quick';
    function at(ms, fn) { resTimers.push(setTimeout(fn, ms)); }
    resTimers.forEach(clearTimeout); resTimers.length = 0;
    view.clear();
    // ★3つのとなりに おうかん（線がある合戦だけ）と、おだいの 花まる（2しゅうめ から）
    s3.className = 'zb-res-s3'; s3.setAttribute('data-n', String(d.star3 ? d.star3.count : 0));
    $('resCrown').style.display = d.crownLine > 0 ? '' : 'none'; $('resCrown').classList.toggle('zb-got', !!d.crown);
    $('resOdai').style.display = d.odai ? '' : 'none'; $('resOdai').classList.toggle('zb-got', !!(d.odai && d.odai.done));
    $('resStage').textContent = ZB.Text.stageName(d.stage);
    $('resStars').textContent = String(d.stars);
    resultButtons(d, news);
    // いちばん大きいこと1つ
    hd.className = 'zb-res-head zb-tone-' + h.tone + (words[0] ? '' : ' zb-one');
    $('resHeadS').textContent = words[0]; $('resHeadB').textContent = words[1];
    UI.fit($('resHeadS')); UI.fit($('resHeadB'));
    ln.className = 'zb-res-line' + (d.sub ? ' zb-res-' + d.sub.tone : ''); ln.textContent = d.sub ? d.sub.text : '';
    UI.fit(ln);
    // うすい表：小2は「せいかい 27 / 28もん」だけ、小5は「九九・わり算 1問　はじめ 2.2 → 1.4秒」と正答率
    $('resPerRow').style.display = per ? '' : 'none';
    if (per) $('resPer').textContent = d.quick0 > 0 ? T('resFrom', (d.quick0 / 1000).toFixed(1), (d.quick / 1000).toFixed(1)) : ZB.sec(d.quick);
    $('resPerRow').className = d.quick0 > 0 ? 'zb-up' : '';
    $('resAcc').textContent = d.n ? T('resAccV', d.ok, d.n) : '-';
    if (ZB.Home) ZB.Home.nextBar($('resNext'), ZB.Game.X.save, true);
    // 数字が飛んできて（0.26秒）収まる → 見出し → ★ → 小さい1行
    flyStars($('resStars').parentNode);
    for (i = 0; i < 5; i++) at(i * 50, Sfx.count.bind(Sfx, i * 2, false));
    at(270, function () {
      Sfx.count(12, true);
      anim($('resStars').parentNode, [{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' });
      hd.classList.add('zb-on');
    });
    at(430, function () {
      s3.className = 'zb-res-s3 zb-on';            // ★が左から順に ともる
      if (h.k === 'crown') Sfx.crown(); else if (h.tone === 'gold') Sfx.best(); else if (h.tone === 'win' && h.k !== 'unlock') Sfx.odai(); else if (d.crown) Sfx.crown();      // 開いたものの音は、左の戦場で絵が落ちてきたとき（strike.js の S.prize）
      else if (!news.unlocks.length && news.dailyDone) Sfx.daily();
      ln.classList.add('zb-on');
    });
  };
})();
