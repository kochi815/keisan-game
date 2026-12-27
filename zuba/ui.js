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
  var msgTimer = 0, orderTimer = 0, sticky = '', countTimer = 0;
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
    $('resHead').textContent = T('resHead');
    $('resPerL').textContent = T('resPer');
    $('resAccL').textContent = T('resAcc');
    $('resRushL').textContent = T('resRush');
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
    if (name !== 'result') clearInterval(countTimer);
  };

  // ------------------------------------------------------------ 式のパネル
  // o = { T: しんそくの目安 ms, timed: 時間の圧をかけてよい問題か, note: 式の下に出しておく案内 }
  UI.showProblem = function (p, o) {
    popAnim = cancel(popAnim);
    panel.classList.remove('zb-pop', 'zb-pop-S', 'zb-pop-A', 'zb-pop-B');
    pad.hint(null);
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
  UI.typed = function (n) { view.setTyped(n); };          // n = 打てた数か、打った字の配列
  // 答えの枠をゆっくり点滅させる（分数の打ちかけで止まった：「わくを おすと けせるよ」と いっしょに）
  UI.blink = function (on) { panel.classList.toggle('zb-blink', !!on); };
  UI.flash = function (key, kind) { pad.flash(key, kind); };
  UI.hint = function (key) { pad.hint(key == null ? null : key); };
  UI.miss = function () { view.miss(); };
  // 一の位から打った：打った数字（＝答えのいちばん右の数字と同じ）を右のマスに少しだけ うすく見せて、左のマスをはずませる
  UI.order = function () {
    var box = eq.querySelector('.kg-ans-box'), ch = box ? box.querySelectorAll('.kg-ans-ch') : [], last = ch[ch.length - 1], first = ch[0];
    if (!last || last === first) return;
    clearTimeout(orderTimer);
    last.classList.add('zb-ghost'); first.classList.add('zb-here1');
    anim(last, [{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
    orderTimer = setTimeout(function () { last.classList.remove('zb-ghost'); first.classList.remove('zb-here1'); }, 750);
  };
  UI.reveal = function () { view.reveal(); };

  // 正解の瞬間：式が金色に光って 118% にポップ（パネルの中だけ）
  UI.pop = function (rank) {
    barAnim = cancel(barAnim); ringAnim = cancel(ringAnim);
    pad.hint(null);
    panel.classList.add('zb-pop', 'zb-pop-' + rank);
    // 長い式は 118% にするとパネルからはみ出すので、収まる倍率までにする
    var row = view.el.firstChild, rw = row ? row.offsetWidth : 0, s = rw > 0 ? Math.min(1.18, (panel.clientWidth - 10) / rw) : 1.18;
    s = Math.max(1, Math.min(s, (panel.clientHeight - 30) / Math.max(1, row ? row.offsetHeight : 1)));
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
  // d = { stars, best, first, near:{kind,n,to,k,id}|null, star3:{count}, quick（九九1もんの ms。出せない合戦は 0）, quick0（はじめの3合戦の ふつう。くらべて縮んでいるときだけ）, quickBest,
  //       perfect（全問正解）, shrink:{name,a,b}（同じ式の まえ → いま）, flags:{name,flag}（上がった わざの旗）, n, ok, rush, rushBest, rushPrev, grow, skills[], nigeWon, nigeFled, nakama, chase, stage,
  //       crown（おうかんを もらったか）, crownLine（その線。まだ無ければ 0）, odai:{k,n,now,done}|null, nearFriend（あと1回で なかまになる相手の名前）,
  //       level, unlock（つぎに開くもの）, news（meta.js の知らせ：国とり・解放・きょうのぶん）, advance（つぎの合戦へ進むか）, target（大きいボタンの行き先）}
  // 押せるボタンは最初から出ている（カウントアップ中でも押せる）。お世辞は言わない：祝うのは自己ベストのときだけ
  // 結果のボタンを、押せる見た目（true）／まだの見た目（false。うすく、少し下に）にする（時刻は result.js の R.guard）
  UI.resultReady = function (on) { $('resBtns').classList.toggle('zb-wait', !on); };
  function line(text, cls) { var el = document.createElement('div'); el.className = cls; el.textContent = text; return el; }
  // 結果のボタン。ふだん：大「つぎへ！／もう1回！／おいかける！」＋小「ちずへ」「おなじ かっせん」。国を取ったあと：大「ちずを みる！」＋小「つぎへ！」
  function resultButtons(d, news) {
    var big = $('retry'), small = $('toMap'), name = ZB.Text.stageName(d.target || d.stage);
    var goMain = T(d.chase ? 'chase' : d.advance ? 'next' : 'retry');
    swapped = !!news.took;
    big.setAttribute('data-kg-act', swapped ? 'map' : 'retry');
    small.setAttribute('data-kg-act', swapped ? 'retry' : 'map');
    $('retryMain').textContent = swapped ? T('toMapBig') : goMain;
    // 「おいかける！」のときは、だれを追うのか（にげた人数）も言う：上の知らせは3行までなので、「◯人 にげた」が出ていないことがある。国の名前は省く
    $('retrySub').textContent = swapped ? '' : d.chase ? T('chaseTo', d.nigeFled, name.split('・').pop()) : d.advance ? T('nextTo', name) : T('sameTo', name);
    small.textContent = swapped ? goMain : T('toMap');
    small.style.display = news.lap ? 'none' : '';              // つぎの しゅう が始まる：地図の場面を とばさせない
    $('again').style.display = d.advance ? '' : 'none';
  }
  // 知らせの行を画面に収める：長い行は字を小さく。画面が低くて（Safari のタブバーなど）ボタンと重なるときは、下の行（大事でないほう）から出さない
  function fitLines(box) {
    var w = box.clientWidth, i, el, stage = $('resStage');
    for (i = 0; i < box.children.length; i++) { el = box.children[i]; if (el.scrollWidth > w && w > 0) el.style.fontSize = (Math.floor(parseFloat(getComputedStyle(el).fontSize) * w / el.scrollWidth * 98) / 100) + 'px'; }
    stage.style.display = '';
    function over() { return box.getBoundingClientRect().bottom > $('toMap').getBoundingClientRect().top - 2; }
    if (over() && box.children.length > 2) box.removeChild(box.lastChild);
    if (over()) stage.style.display = 'none';
    if (over() && box.children.length > 1) box.removeChild(box.lastChild);
  }
  UI.showResult = function (d) {
    var Sfx = ZB.Sfx, el = $('resStars'), best = $('resBest'), s3 = $('resS3'), lines = $('resLines'), rd = $('resRushD');
    var i = 0, steps = Math.max(1, Math.min(16, d.stars)), tick = 0, k, L = [], pd = $('resPerD'), pf = $('resPerfect');
    var news = d.news || { unlocks: [] }, lv = d.level, ups = news.unlocks || [];
    view.clear();
    best.className = 'zb-res-best';
    best.textContent = '';
    s3.className = 'zb-res-s3';
    s3.setAttribute('data-n', String(d.star3 ? d.star3.count : 0));
    // ★3つのとなりに おうかん（線がある合戦だけ）と、おだいの 花まる（2しゅうめ から）
    $('resCrown').style.display = d.crownLine > 0 ? '' : 'none';
    $('resCrown').classList.toggle('zb-got', !!d.crown);
    $('resOdai').style.display = d.odai ? '' : 'none';
    $('resOdai').classList.toggle('zb-got', !!(d.odai && d.odai.done));
    $('resStage').textContent = ZB.Text.stageName(d.stage);
    resultButtons(d, news);
    // レベルの棒（この合戦でふえたぶんが のびる）と「つぎに ひらく：◯◯　あと◯こ」
    if (lv && ZB.Home) ZB.Home.lvBar('res', lv, d.unlock, d.stars);
    // 九九・1けたの計算1問の秒と、いままでの さいこう（問題数が少ない合戦は出さない）
    $('resPerRow').style.display = d.quick > 0 ? '' : 'none';
    $('resPer').textContent = d.quick > 0 ? ZB.sec(d.quick) : '';
    pd.textContent = d.quickBest ? T('resRushBest') : d.quick0 > 0 ? T('resPerFrom', (d.quick0 / 1000).toFixed(1)) + ' →' : '';
    pd.className = d.quickBest ? 'zb-is-best' : '';
    pf.textContent = d.perfect ? T('resPerfect') : '';
    pf.className = 'zb-res-perfect';
    $('resAcc').textContent = d.n ? T('resAccV', d.ok, d.n) : '-';
    $('resRush').textContent = T('resQ', d.rush);
    // 流星タイム：自己最高との差（最高のときは「さいこう！」、そうでなければ今までの最高を小さく）
    rd.textContent = d.rushBest ? T('resRushBest') : d.rushPrev > 0 ? T('resRushTo', T('resQ', d.rushPrev)) : '';
    rd.className = d.rushBest ? 'zb-is-best' : '';
    while (lines.firstChild) lines.removeChild(lines.firstChild);
    // 知らせは3行まで（大事な順）：国とり → 金の国 → なかま → 開いたもの → おだい → 同じ式の「まえ → いま」→ わざの旗 → きょうのぶん → のびた所（同じスキルどうしの比較だけ）→ もうすぐ なかま → にげ武将 → 小5はスキル別の秒
    if (news.took) L.push([news.all ? T('tookAll') : T('took', ZB.Text.kuniName(news.took)), 'zb-res-gold zb-res-took']);
    if (news.gold) L.push([T('kuniGold', ZB.Text.kuniName(ZB.Stages.get(d.stage).kuni)), 'zb-res-gold zb-res-took']);
    if (d.nakama > 0) L.push([T('resNakama', d.nakama), 'zb-res-gold']);
    ups.forEach(function (x) { L.push([T('unlocked', ZB.Text.wearLong(x.k, x.id)), 'zb-res-gold zb-res-open']); });
    if (d.odai && d.odai.done) L.push([T('resOdai', ZB.Text.odai(d.odai)), 'zb-res-gold']);
    if (d.shrink) L.push([d.shrink.wrong ? T('resFixed', d.shrink.name) : T('resShrink', d.shrink.name, (d.shrink.a / 1000).toFixed(1), (d.shrink.b / 1000).toFixed(1)), 'zb-res-grow zb-res-shrink']);
    if (d.flags) L.push([T('resFlag', d.flags.name, d.flags.flag), 'zb-res-gold']);
    if (news.dailyDone) L.push([T('dailyDone'), 'zb-res-daily']);
    if (!d.shrink && d.grow && d.grow.a - d.grow.b >= 100) L.push([T('resGrow', d.grow.name, (d.grow.a / 1000).toFixed(1), (d.grow.b / 1000).toFixed(1)), 'zb-res-grow']);
    if (d.odai && !d.odai.done) L.push([T('resOdaiMiss', ZB.Text.odai(d.odai)), 'zb-res-note']);
    if (d.nearFriend) L.push([T('nearFriend', d.nearFriend), 'zb-res-gold']);
    if (d.nigeWon > 0) L.push([T('resNigeWon', d.nigeWon), 'zb-res-gold']);
    if (d.nigeFled > 0 && swapped) L.push([T('resNigeFled', d.nigeFled), 'zb-res-note']);      // ふだんは大きいボタンに出ている（「1人 にげた！ つぎは …」）
    if (!ups.length && news.lvTo > news.lvFrom) L.push([T('lvUp', news.lvTo), 'zb-res-note']);
    if (!ZB.Text.kid && d.skills && d.skills.length) L.push([d.skills.map(function (x) { return x.name + ' ' + ZB.sec(x.ms); }).join('　'), 'zb-res-skills']);
    L.slice(0, 3).forEach(function (x) { lines.appendChild(line(x[0], x[1])); });
    fitLines(lines);
    el.textContent = '0';
    clearInterval(countTimer);
    // かえした星が、音程を上げながらカウントアップ（その間も「もう1回」は押せる）
    countTimer = setInterval(function () {
      i++;
      el.textContent = String(Math.round(d.stars * i / steps));
      Sfx.count(tick++, i >= steps);
      if (i < steps) return;
      clearInterval(countTimer);
      anim(el.parentNode, [{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.5)' });
      s3.className = 'zb-res-s3 zb-on';             // ★が左から順に ともる
      // 自己ベストのときだけ祝う。そうでなければ「あと少し」を1つだけ（いちばん近いもの）
      // 全問正解は、事実なのでいつも祝う（自己ベストと重なったら、音は1回だけ）
      if (d.perfect) pf.className = 'zb-res-perfect zb-on';
      if (d.best || d.perfect) Sfx.best(); else if (d.crown) Sfx.crown();
      if (d.crown && !d.best) { best.textContent = T('resCrown'); best.className = 'zb-res-best zb-is-best'; }
      else if (d.best) { best.textContent = T('resBest'); best.className = 'zb-res-best zb-is-best'; }
      else if (d.near && !(d.first && d.near.kind === 'level' && d.near.n > 50) && !((d.near.kind === 'unlock' || d.near.kind === 'best' || (d.near.kind === 'crown' && d.star3.count < 3)) && d.near.n > d.stars * 0.6)) {   // つぎの解放は、次の1合戦で届きそうなときだけ言う（いつもの表示はレベルの棒にある）
        k = d.near;
        best.textContent = T('near_' + k.kind, k.n, k.to, k.kind === 'unlock' ? ZB.Text.wearLong(k.k, k.id) : '');
        best.className = 'zb-res-best zb-is-near';
      } else if (d.first) best.textContent = T('resFirst');
      if (!d.best && !d.perfect && !ups.length && news.dailyDone) Sfx.daily();      // 開いたものの音は、左の戦場で絵が落ちてきたとき（strike.js の S.prize）
    }, 62);
  };
})();
