/*
 * ズバッと！ほしがえし — ホーム（国とり地図と本陣）・旗ちょう・きがえ・タイトルの「つづき」。docs/spec-zuba.md §8
 * 押せるものは DOM（data-kg-act）。絵は art-map.js が Canvas に1回だけ描く（毎フレームは何もしない。光や ゆれは CSS）。
 * 中身の計算は meta.js（地図の進み・レベルと解放・きょうのぶん）。ここは「見せる」と「えらぶ」だけ。
 *   2しゅうめ からは、地図の空の色が季節で変わる。右上のボタンで、前の しゅう の地図にもどって おうかんを取りに行ける
 *   画面が替わった直後の2度押し（トントンと押すくせ）で、同じ場所にある別のボタンが押されないように：シートをとじてから backGuard の間は「もどる」、
 *     地図に来てから pickGuard の間は国と合戦えらびを受けない（「しゅつじん！」は待たせない）
 *   地図：つぎに行く所が光る／取った国は その子の色＋旗／きのう取った国に しるし。国をタップ → 右の列でその国の合戦をえらぶ → 「しゅつじん！」
 *   右の列（指のある側）：本陣（なかまが ならぶ）・レベルと「つぎは ◯◯　あと◯こ」・きょう もどってくる にげ武将・きょうの合戦・しゅつじん
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var T = ZB.T, Meta = ZB.Meta, Stages = ZB.Stages, Art = ZB.Art, MapArt = ZB.MapArt, Score = ZB.Score, Tune = ZB.Tune;
  var H = (ZB.Home = {});
  var $ = function (id) { return document.getElementById(id); };

  var hd = null, profile = null, built = false, seq = 0;
  var sel = { kuni: '', stage: '', lap: 1 };    // 地図でえらんでいる国と合戦・見ている しゅう
  var closedAt = -1e9, shownAt = -1e9, backGuard = 1000, pickGuard = 700;
  var kuniEls = [], nameEls = [], hereEl = null, tagEl = null, splashEl = null, msgTimer = 0;

  function clock() { return performance.now(); }
  function G() { return ZB.Game; }
  function save() { return G().X.save; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function dprOf() { return Math.min(2, window.devicePixelRatio || 1); }
  // スプライトを小さな Canvas の絵にする（旗・なかま・武器）。px = 見た目の高さ
  function icon(spr, px, cls) {
    var c = document.createElement('canvas'), d = dprOf(), k = px / spr.h, g;
    c.width = Math.ceil(spr.w * k * d); c.height = Math.ceil(px * d);
    c.style.width = Math.ceil(spr.w * k) + 'px'; c.style.height = px + 'px';
    if (cls) c.className = cls;
    g = c.getContext('2d'); g.drawImage(spr.c, 0, 0, c.width, c.height);
    return c;
  }
  // 1行の字が箱に入らないときだけ、字を小さくする
  function fit(node) {
    node.style.fontSize = '';
    var w = node.clientWidth, t = node.scrollWidth;
    if (t > w && w > 0) node.style.fontSize = Math.floor(parseFloat(getComputedStyle(node).fontSize) * w / t * 98) / 100 + 'px';
  }
  function pips(node, n, goal) {
    var i;
    while (node.firstChild) node.removeChild(node.firstChild);
    for (i = 0; i < Math.max(goal, Math.min(n, goal + 2)); i++) node.appendChild(el('i', i < n ? 'zb-on' : ''));
  }

  // handlers = { go(stageId)：しゅつじん, back()：ランチャーへ, picked(stage)：合戦をえらんだ（絵の準備）}
  H.init = function (prof, handlers) {
    profile = prof; hd = handlers;
    var P = KG.Platform, layer = $('mapLayer');
    Stages.KUNI.forEach(function (k) {
      var b = el('button', 'zb-kuni'), n = el('div', 'zb-kuni-name');
      b.type = 'button'; b.setAttribute('data-kg-act', 'kuni'); b.setAttribute('data-kuni', k.id);
      layer.appendChild(b); layer.appendChild(n);
      kuniEls.push(b); nameEls.push(n);
      P.onTap(b, function () { pickKuni(k.id); }, { sound: false });
    });
    tagEl = el('div', 'zb-took-tag'); layer.appendChild(tagEl);
    splashEl = el('div', 'zb-splash'); layer.appendChild(splashEl);
    hereEl = el('div', 'zb-here');
    hereEl.appendChild(el('i', 'zb-here-ring'));
    hereEl.appendChild(document.createElement('canvas'));
    hereEl.appendChild(el('b', '', T('hereNext')));
    layer.appendChild(hereEl);
    $('mapTitle').textContent = T('mapTitle');
    $('backL').textContent = T('back'); $('sheetBackL').textContent = T('toMap');      // シートの左上は「ちずへ」：ゲームの外に出る「もどる」と、行き先がちがう
    $('toFlags').textContent = T('flags');
    $('goMain').textContent = T('go');
    P.onTap($('go'), function () { hd.go(sel.stage); }, { sound: false });
    P.onTap($('back'), function () { if (clock() - closedAt >= backGuard) hd.back(); });
    P.onTap($('lapBtn'), function () { ZB.Sfx.page(); showLap(sel.lap > 1 ? sel.lap - 1 : save().lap); }, { sound: false });
    P.onTap($('toFlags'), function () { H.open('flags'); }, { sound: false });
    P.onTap($('toDress'), function () { H.open('dress'); }, { sound: false });
    if (ZB.Lap) ZB.Lap.init(function () { var s = save(); s.lapSeen = s.lap; G().softSave(); shownAt = -1e9; var n = Meta.next(s); sel.lap = s.lap; sel.kuni = n.kuni; sel.stage = n.id; H.refresh(null); });
    P.onTap($('sheetBack'), function () { H.close(); }, { sound: false });
    window.addEventListener('resize', function () { clearTimeout(H._rz); H._rz = setTimeout(function () { var s = G().scene; if (s === 'home') H.refresh(); else if (s === 'dress') drawPortrait(); }, 120); });
    built = true;
  };

  // ------------------------------------------------------------ タイトルの「つづき」（2日目からの最初の画面）
  H.title = function () {
    var c = Meta.cont(save(), profile.learn, Date.now()), box = $('cont');
    $('title').classList.toggle('zb-has-cont', c.has);
    if (!c.has) { box.style.display = 'none'; return c; }
    box.style.display = '';
    $('contHead').textContent = (c.ago === 0 ? T('contToday') : c.ago === 1 ? T('contYest') : c.ago > 1 && c.ago <= 30 ? T('contAgo', c.ago) : T('contLong')) + (c.next.lap > 1 ? '　' + T('lapN', c.next.lap) : '');
    $('contNext').textContent = T('contNext', ZB.Text.stageName(c.next));
    $('contDue').textContent = c.due > 0 ? T('dueLabel') + '　' + T('dueToday', c.due) : '';
    $('contDailyL').textContent = c.left > 0 ? T('daily') : T('dailyDone');
    pips($('contPips'), c.today, Tune.dailyGoal);
    $('start').textContent = T('startCont');
    return c;
  };

  // ------------------------------------------------------------ 地図を出す
  // news = 直前の合戦の知らせ（meta.js の apply）。国を取った直後なら、塗りかわる所を見せる
  // brought = 合戦を途中でやめて持って帰った星（meta.js の bring）
  H.show = function (news, brought) {
    var next = Meta.next(save()), my = ++seq, tookId = news && news.took;
    // 8つめの国を取った直後は、まず いまの しゅう の地図で 塗りかわる所を見せてから、つぎの しゅう の場面へ
    var fresh = save().lap > save().lapSeen, showOld = fresh && tookId;
    shownAt = clock();
    if (showOld) { sel.lap = next.lap - 1; sel.kuni = tookId; sel.stage = Stages.of(tookId, 3, sel.lap).id; } else { sel.lap = next.lap; sel.kuni = next.kuni; sel.stage = next.id; }
    H.refresh(tookId ? { pre: tookId } : null);
    if (fresh && ZB.Lap) { if (showOld) KG.Platform.tapGuard(4200); setTimeout(function () { if (my === seq && G().scene === 'home') ZB.Lap.show(save(), Art.color); }, showOld ? 3300 : 250); }
    if (brought && brought.stars > 0) {            // 計算したぶんは むだにならない（レベルの棒も のびている）
      lvBar('home', Meta.level(save()), Meta.nextUnlock(save()), brought.stars);
      msg(T('brought', brought.stars), 2600, true);
      if (brought.unlocks.length) { Art.setWear(Meta.wear(save())); setTimeout(function () { if (my === seq && G().scene === 'home') { msg(T('unlocked', ZB.Text.wearLong(brought.unlocks[0].k, brought.unlocks[0].id)), 2600, true); ZB.Sfx.unlock(); } }, 2700); }
    }
    if (!tookId) return;
    setTimeout(function () {                       // 国とり：その子の色が ひろがって、旗が立つ
      if (my !== seq || G().scene !== 'home') return;
      var L = H._L, i = Stages.kuni(tookId).i, k = L.kuni[i];
      splashEl.style.left = k.x + 'px'; splashEl.style.top = k.y + 'px';
      splashEl.style.width = splashEl.style.height = L.R * 2.3 + 'px';
      splashEl.style.background = Art.color.main;
      splashEl.classList.remove('zb-go'); void splashEl.offsetWidth; splashEl.classList.add('zb-go');
      ZB.Sfx.took(!!news.all);
      msg(news.all ? T('tookAll') : T('took', ZB.Text.kuniName(tookId)), 2600, true);
      setTimeout(function () { if (my === seq && G().scene === 'home') H.refresh(null); }, 240);
    }, 520);
  };

  // o.pre = 取る直前の姿で描く国（塗りかわる前）
  H.refresh = function (o) {
    if (!built) return;
    var s = save(), map = $('map'), w = map.clientWidth, h = map.clientHeight, now = Date.now(), pre = o && o.pre ? Stages.kuni(o.pre) : null;
    if (!w || !h) return;
    var lap = sel.lap || s.lap, season = Stages.seasonOf(lap);
    var kunis = Stages.KUNI.map(function (k) { return Meta.kuni(s, k.id, lap); });
    if (pre) {
      kunis[pre.i].state = 'open';
      if (kunis[pre.i + 1]) { kunis[pre.i + 1].state = 'lock'; kunis[pre.i + 1].cur = -1; }
    }
    var L = (H._L = MapArt.draw($('mapCv'), w, h, dprOf(), { kunis: kunis, col: Art.color, season: season ? season.id : '' })), R = L.R, next = Meta.next(s), tag = null, here = next.lap === lap;
    kunis.forEach(function (k, i) {
      var p = L.kuni[i], b = kuniEls[i], n = nameEls[i];
      b.style.left = p.x - R * 0.92 + 'px'; b.style.top = p.y - R * 0.78 + 'px'; b.style.width = R * 1.84 + 'px'; b.style.height = R * 1.5 + 'px';
      b.className = 'zb-kuni zb-' + k.state + (sel.kuni === k.id ? ' zb-sel' : '');
      n.style.left = p.x + 'px'; n.style.top = p.y + R * 0.84 + 'px'; n.style.fontSize = Math.max(13, R * 0.2) + 'px';
      n.className = 'zb-kuni-name zb-' + k.state;
      n.textContent = ZB.Text.kuniName(k.id);
      // きのう・きょう取った国の しるし（いちばん新しい1つ）
      var at = s.took && s.took[k.id], ago = at > 1 ? Meta.daysAgo(Meta.dayKey(at), now) : -1;
      if (k.state === 'done' && (ago === 0 || ago === 1) && (!tag || at > tag.at)) tag = { at: at, p: p, text: T(ago === 0 ? 'tookToday' : 'tookYest') };
    });
    // しるしは島の肩に（上の国の名前や「つぎは ここ！」と重ならない側）
    if (tag && !pre && !(here && tag.p === L.kuni[next.ki])) {  // つぎに行く国と同じなら出さない（「つぎは ここ！」と重なる。旗は立っている）
      var nx = L.kuni[next.ki].x, sideK = nx > tag.p.x + 1 ? -0.62 : nx < tag.p.x - 1 ? 0.62 : (tag.p.x > w * 0.5 ? -0.62 : 0.62);    // つぎの国と反対の側
      tagEl.textContent = tag.text; tagEl.style.display = '';
      // ふだの半分の幅ぶんは画面のはしから離す（文字は画面に合わせて大きくなる。決め打ちの 74px だと、大きい画面で左はしが切れた）
      var half = Math.max(74, tagEl.offsetWidth / 2 + 10);
      tagEl.style.left = Math.max(half, Math.min(w - half, tag.p.x + sideK * R)) + 'px'; tagEl.style.top = tag.p.y - R * 0.5 + 'px';
    }
    else tagEl.style.display = 'none';
    // つぎに行く所：光の輪と主人公
    var np = L.kuni[next.ki].nodes[next.n - 1], hc = hereEl.querySelector('canvas'), hs = Math.round(R * 0.66), d = dprOf(), g, lab = hereEl.querySelector('b');
    hereEl.style.display = pre || !here ? 'none' : '';
    hereEl.style.left = np.x + 'px'; hereEl.style.top = np.y + 'px';
    hereEl.style.setProperty('--zb-r', R * 0.33 + 'px');
    hc.width = hs * d; hc.height = hs * d; hc.style.width = hc.style.height = hs + 'px';
    hc.style.left = -hs * 0.5 + 'px'; hc.style.bottom = R * 0.2 + 'px';
    g = hc.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, hs, hs);
    MapArt.heroTo(g, hs * 0.4, hs * 0.99, hs * 0.72 / 150);
    lab.style.fontSize = Math.max(14, R * 0.2) + 'px'; lab.style.bottom = R * 0.2 + hs + 'px';
    // ふだが画面のはしで切れないように（右はしの国の しろ が次のとき）：はみ出すぶんだけ内がわへ
    var lh = lab.offsetWidth / 2 + 8;
    lab.style.left = Math.max(lh, Math.min(w - lh, np.x)) - np.x + 'px';
    var crowns = Meta.crownCount(s, lap);
    $('mapTitle').textContent = season ? T('season_' + season.id) : T('mapTitle');
    $('mapCount').textContent = (s.lap > 1 ? T('lapN', lap) : profile.name) + '　' + T('kuniCount', Meta.kuniCount(s, lap), Stages.KUNI.length) + (crowns > 0 ? '　' + T('crownN', crowns, Stages.N) : '');
    $('lapBtn').style.display = s.lap > 1 && s.lapSeen > 1 ? '' : 'none';
    $('lapBtn').textContent = T('lapSee', lap > 1 ? lap - 1 : s.lap);
    side(now);
    pickPanel();
  };

  // 右の列：本陣・レベル・きょうのこと
  function side(now) {
    var s = save(), sum = null, camp, lv = Meta.level(s), nu = Meta.nextUnlock(s), c, cv = $('campCv'), box = cv.parentNode;
    try { sum = KG.Learn.summary(profile.learn, now); } catch (e) { sum = null; }
    camp = Meta.camp(s, sum);
    MapArt.camp(cv, box.clientWidth, box.clientHeight, dprOf(), { seats: camp.seats, slots: Tune.campSlots, col: Art.color });
    $('campN').textContent = camp.nakama > 0 ? T('nakamaN', camp.nakama) : camp.nige > 0 ? T('nigeN', camp.nige) : '';
    var near = Meta.nearFriend(sum);                // あと1回 勝てば なかまになる相手を1人だけ：あしたの楽しみ
    $('campHint').textContent = near ? T('nearFriend', near) : camp.nige > 0 && camp.nakama === 0 ? T('campHint') : '';     // いなければ、まだ なかまがいない間だけ しくみを書く
    fit($('campHint'));
    lvBar('home', lv, nu);
    var fresh = Meta.unlocked(s) > (s.seen | 0);
    $('toDress').textContent = T('dress');
    $('toDress').classList.toggle('zb-new', fresh);
    c = Meta.cont(s, profile.learn, now);
    $('todayDue').textContent = c.due > 0 ? T('dueLabel') + '　' + T('dueToday', c.due) : '';
    $('todayDue').style.visibility = c.due > 0 ? '' : 'hidden';
    fit($('todayDue'));
    $('dailyL').textContent = T('daily');
    pips($('dailyPips'), c.today, Tune.dailyGoal);
    $('dailyR').textContent = c.left > 0 ? T('dailyLeft', c.left) : T('dailyMore');
    $('daily').classList.toggle('zb-done', c.left === 0);
  }
  // レベルの棒と「つぎに ひらく」。where = 'home' | 'res'、gained = この合戦でふえた星（結果の画面。ふえたぶんが のびる）
  // 棒は「前に開いたもの → つぎに開くもの」の進み：棒がいっぱいになると、下に書いてあるものが本当に開く。
  // （レベルの進みにすると、棒は満タンに近いのに「あと1335こ」となり、いっぱいになっても何も開かないことがあった）
  function lvPart(lv, nu, back) {
    if (!nu) return Math.max(0, Math.min(1, (lv.have - back) / lv.need));        // ぜんぶ開いたあとは、レベルの進み
    var at = Score.levelAt(nu.item.lv), total = at - nu.left, p0 = nu.i > 0 ? Score.levelAt(Tune.unlocks[nu.i - 1].lv) : 0;
    if (p0 > total) p0 = 0;                        // さいしょの1つは、星がたりなくても2合戦目に開く
    return Math.max(0, Math.min(1, (total - back - p0) / (at - p0)));
  }
  function lvBar(where, lv, nu, gained) {
    var bar = $(where + 'LvBar'), nx = $(where + 'LvNext'), to = Math.round(lvPart(lv, nu, 0) * 100), from = gained > 0 ? Math.round(lvPart(lv, nu, gained) * 100) : null;
    $(where + 'LvN').textContent = T('lv', lv.lv);
    if (from != null && bar.animate) {
      try { bar.animate([{ width: from + '%' }, { width: to + '%' }], { duration: 700, easing: 'ease-out', delay: 500, fill: 'backwards' }); } catch (e) { /* 動かなくてもよい */ }
    }
    bar.style.width = to + '%';
    while (nx.firstChild) nx.removeChild(nx.firstChild);
    nx.appendChild(el('span', '', nu ? T('unlockNext') + ' ' + ZB.Text.wearLong(nu.item.k, nu.item.id) : T('unlockAll')));
    if (nu) nx.appendChild(el('i', '', nu.wait <= 1 ? T('unlockSoon') : T('unlockLeft', nu.left)));      // 前に開いてから間があいたら、星が足りなくても つぎの合戦で開く
  }
  H.lvBar = lvBar;

  // えらんでいる国の3つの合戦
  function pickPanel() {
    var s = save(), k = Stages.kuni(sel.kuni), row = $('pickRow'), line, st1 = Stages.get(sel.stage), od;
    $('pickName').textContent = ZB.Text.kuniName(k.id);
    while (row.firstChild) row.removeChild(row.firstChild);
    [1, 2, 3].forEach(function (n) {
      var st = Stages.of(k.id, n, sel.lap);
      var open = Meta.open(s, st.id), b = el('button', 'zb-stage' + (st.id === sel.stage ? ' zb-on' : '') + (open ? '' : ' zb-off') + (st.kind === 'shiro' ? ' zb-shiro' : '')), i, stars = el('span', 'zb-stage-stars');
      b.type = 'button'; b.setAttribute('data-kg-act', 'stage'); b.setAttribute('data-stage', st.id);
      b.appendChild(el('span', 'zb-stage-name', ZB.Ti('stageKind', st.n - 1)));
      for (i = 0; i < 3; i++) stars.appendChild(el('i', i < (s.star3[st.id] | 0) ? 'zb-on' : ''));
      if (s.crown[st.id] > 0) stars.appendChild(el('u', 'zb-crown zb-got'));
      if (s.odai[st.id] > 0) stars.appendChild(el('u', 'zb-odai zb-got'));
      b.appendChild(stars);
      row.appendChild(b);
      KG.Platform.onTap(b, function () { pickStage(st.id); }, { sound: false });
    });
    // おだい（2しゅうめ から）と、おうかんの線：この合戦で なにをねらうかを、出陣の前に
    line = Meta.crownLine(s, st1); od = Meta.odaiLine(s, st1);
    var pb = $('pickBest');
    while (pb.firstChild) pb.removeChild(pb.firstChild);
    if (od) { pb.appendChild(el('u', 'zb-odai zb-got')); pb.appendChild(el('span', 'zb-pick-odai', T('odai') + '　' + ZB.Text.odai(od))); }
    if (line > 0) { pb.appendChild(el('u', 'zb-crown zb-got')); pb.appendChild(el('span', '', od ? T('crownFromS', line) : T('crownFrom', line))); }
    else if (!od) pb.appendChild(el('span', '', T(s.battles > 0 ? 'crownLater' : 'noBest')));
    $('goSub').textContent = T('nextTo', ZB.Text.stageName(st1).split('・').pop());      // どの合戦に行くのかを、押すボタンにも書く
    kuniEls.forEach(function (b, i) { b.classList.toggle('zb-sel', Stages.KUNI[i].id === sel.kuni); });
    if (hd && hd.picked) hd.picked(Stages.get(sel.stage));       // 絵の準備（その国の背景）
  }
  // 前の しゅう の地図を見る・もどる
  function showLap(lap) {
    var s = save(), n = Meta.next(s), i, k;
    sel.lap = lap;
    if (n.lap === lap) { sel.kuni = n.kuni; sel.stage = n.id; }
    else {                                         // おうかんの まだ無い所を先に
      for (i = 0; i < Stages.N; i++) { k = Stages.at(i, lap); if (!(s.crown[k.id] > 0)) break; }
      k = Stages.at(i % Stages.N, lap); sel.kuni = k.kuni; sel.stage = k.id;
    }
    H.refresh(null);
  }
  function pickKuni(id) {
    if (clock() - shownAt < pickGuard) return;
    var s = save(), ks = Meta.kuni(s, id, sel.lap), k = Stages.kuni(id), i, best = 0, score;
    if (ks.state === 'lock') { ZB.Sfx.locked(); msg(T('kuniLocked'), 1600); shake(kuniEls[k.i]); return; }
    sel.kuni = id;
    if (ks.cur >= 0) sel.stage = Stages.of(id, ks.cur + 1, sel.lap).id;            // まだ とっていない合戦があれば、そこ
    else { score = function (j) { return ks.stars[j] + (ks.crowns[j] > 0 ? 1 : 0); }; for (i = 1; i < 3; i++) if (score(i) < score(best)) best = i; sel.stage = Stages.of(id, best + 1, sel.lap).id; }   // 取った国は、★と おうかんの少ない合戦
    ZB.Sfx.pick();
    pickPanel();
  }
  function pickStage(id) {
    if (clock() - shownAt < pickGuard) return;
    if (!Meta.open(save(), id)) { ZB.Sfx.locked(); msg(T('stageLocked'), 1600); return; }
    sel.stage = id;
    ZB.Sfx.pick();
    pickPanel();
  }
  function shake(node) { if (node && node.animate) { try { node.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(0)' }], { duration: 220 }); } catch (e) { /* なくてもよい */ } } }
  function msg(text, ms, gold) {
    var m = $('mapMsg');
    clearTimeout(msgTimer);
    m.textContent = text; m.className = 'zb-map-msg zb-on' + (gold ? ' zb-gold' : '');
    msgTimer = setTimeout(function () { m.className = 'zb-map-msg'; }, ms || 1600);
  }
  H.selected = function () { return sel.stage; };

  // ------------------------------------------------------------ 旗ちょう・きがえ（地図の上に重ねる1枚）
  H.open = function (name) {
    ZB.Sfx.page();
    $('sheetTitle').textContent = T(name === 'dress' ? 'dressTitle' : 'flags');
    var body = $('sheetBody');
    while (body.firstChild) body.removeChild(body.firstChild);
    body.className = 'zb-sheet-body zb-' + name + (name === 'flags' ? ' kg-scroll' : '');
    body.scrollTop = 0;
    G().setScene(name);
    KG.Platform.tapGuard(250);
    if (name === 'dress') buildDress(body); else buildFlags(body);
  };
  H.close = function () {
    ZB.Sfx.page();
    closedAt = clock();
    G().setScene('home');
    KG.Platform.tapGuard(250);
    H.refresh(null);
  };

  function section(body, title, cls) {
    var sec = el('div', 'zb-sec ' + (cls || ''));
    sec.appendChild(el('h3', '', title));
    body.appendChild(sec);
    return sec;
  }
  function buildFlags(body) {
    var s = save(), sum = null, sec, grid, i;
    try { sum = KG.Learn.summary(profile.learn, Date.now()); } catch (e) { sum = null; }
    var skills = (sum && sum.skills) || [], weak = ((sum && sum.weakAll) || []).slice().sort(function (a, b) { return (a.left - b.left) || (b.box - a.box); });     // もうすぐ なかまになる順
    // わざの旗（スキルの星 1/2/3 ＝ 銅/銀/金）
    sec = section(body, T('secSkill'), 'zb-sec-skill');
    sec.appendChild(el('p', 'zb-legend', T('flagLegend')));
    grid = el('div', 'zb-grid'); sec.appendChild(grid);
    skills.forEach(function (sk) {
      var st = Math.max(0, Math.min(3, sk.stars | 0)), c = el('div', 'zb-chip zb-f' + st);
      c.appendChild(icon(Art.flags[st], 34));
      c.appendChild(el('span', '', sk.short || sk.name));
      if (!ZB.Text.kid && sk.ms) c.appendChild(el('em', '', ZB.sec(sk.ms + (sum.keyMs || 300) * (sk.tk > 0 ? sk.tk : 1.8))));
      grid.appendChild(c);
    });
    // にげ武将（復習待ち）：旗と、あと何回で なかまか
    sec = section(body, weak.length ? T('nigeN', weak.length) + ((sum.back | 0) > 0 ? '　　' + T('dueToday', sum.back | 0) : '') : T('secNige'), 'zb-sec-nige');
    if (!weak.length) sec.appendChild(el('p', 'zb-empty', T('nigeEmpty')));
    grid = el('div', 'zb-grid'); sec.appendChild(grid);
    // 名前も旗も同じ相手（手順型は式でなくスキルの名前になる）は 1枚にまとめて「◯人」と書く。まとめないと「ぎゃくさん丸」が 6枚ならぶ
    var groups = [], seen = {};
    weak.forEach(function (w) {
      var name = Meta.nigeName(w), k = name + '|' + Score.flag(w.box, w.left) + '|' + w.left;
      if (seen[k]) seen[k].n++; else groups.push(seen[k] = { name: name, box: w.box | 0, left: w.left, n: 1 });
    });
    groups.slice(0, 30).forEach(function (w) {
      var f = Score.flag(w.box, w.left), c = el('div', 'zb-chip zb-nige zb-f' + f);
      c.appendChild(icon(Art.nigeMob, 34));
      c.appendChild(el('span', '', w.name + (w.n > 1 ? ' ' + T('nin', w.n) : '')));
      c.appendChild(icon(Art.flags[f], 28, 'zb-mini'));
      c.appendChild(el('em', '', T('nigeLeft', w.left)));
      grid.appendChild(c);
    });
    // なかま（卒業した にげ武将）
    sec = section(body, s.nakama.length ? T('nakamaN', s.nakama.length) : T('secNakama'), 'zb-sec-nakama');
    if (!s.nakama.length) sec.appendChild(el('p', 'zb-empty', T('nakamaEmpty')));
    grid = el('div', 'zb-grid'); sec.appendChild(grid);
    for (i = s.nakama.length - 1; i >= 0 && i >= s.nakama.length - 40; i--) {
      var c2 = el('div', 'zb-chip zb-f3');
      c2.appendChild(icon(Art.friend, 34));
      c2.appendChild(el('span', '', s.nakama[i].n));
      grid.appendChild(c2);
    }
    // きろく
    sec = section(body, T('secRec'), 'zb-sec-rec');
    grid = el('div', 'zb-recs'); sec.appendChild(grid);
    [[T('recKuni'), Meta.kuniCount(s, s.lap) + ' / ' + Stages.KUNI.length + (s.lap > 1 ? '（' + T('lapN', s.lap) + '）' : '')], [T('recStar3'), T('ko', Meta.starCount(s))], [T('recCrown'), T('ko', Meta.crownCount(s))], [T('recOdai'), s.lap > 1 ? T('ko', Meta.odaiCount(s)) : '-'],
      [T('recRush'), T('resQ', s.bestRush | 0)], [T('recIkioi'), T('dan', s.maxIkioi | 0)],
      [T('recBattles'), T('times', s.battles | 0)], [T('recStars'), T('ko', s.totalStars | 0)]].forEach(function (r) {
      var row = el('div', 'zb-rec');
      row.appendChild(el('span', '', r[0])); row.appendChild(el('b', '', r[1]));
      grid.appendChild(row);
    });
  }

  // きがえ：開いている武器・マフラー・かぶと飾り・わざの光をえらぶ（強さは変わらない）
  var portrait = null;
  function drawPortrait() { if (portrait) MapArt.portrait(portrait, portrait.parentNode.clientWidth, portrait.parentNode.clientHeight, dprOf()); }
  function buildDress(body) {
    var s = save(), left = el('div', 'zb-dress-me'), right = el('div', 'zb-dress-list kg-scroll'), seen = s.seen | 0, lvOf = {}, idx = {};
    Tune.unlocks.forEach(function (u, i) { lvOf[u.k + ':' + u.id] = u.lv; idx[u.k + ':' + u.id] = i; });
    portrait = document.createElement('canvas');
    left.appendChild(portrait);
    left.appendChild(el('div', 'zb-dress-lv', T('lv', Meta.level(s).lv)));
    body.appendChild(left); body.appendChild(right);
    ['w', 's', 'h', 't'].forEach(function (k) {
      var ids = Array.isArray(ZB.Wear[k]) ? ZB.Wear[k] : Object.keys(ZB.Wear[k]), sec = el('div', 'zb-wear-sec'), row = el('div', 'zb-wear-row');
      sec.appendChild(el('h3', '', T('wearKind')[k]));
      ids.forEach(function (id) {
        var has = Meta.has(s, k, id), key = k + ':' + id, b = el('button', 'zb-wear' + (has ? '' : ' zb-off') + (Meta.wear(s)[k] === id ? ' zb-on' : '')), sw, col;
        b.type = 'button'; b.setAttribute('data-kg-act', 'wear'); b.setAttribute('data-wear', key);
        if (k === 'w' || k === 'h') b.appendChild(icon(Art.wearIcon(k, id, Art.color), k === 'w' ? (id === 'uchiwa' ? 44 : 24) : 40, 'zb-wear-pic'));
        else {
          col = k === 's' ? (ZB.Wear.s[id] || Art.color.scarf) : (ZB.Wear.t[id] || Art.color).main;
          sw = el('i', 'zb-swatch' + (k === 't' ? ' zb-swatch-t' : '')); sw.style.background = col; b.appendChild(sw);
        }
        b.appendChild(el('span', '', ZB.Text.wearName(k, id)));
        if (k === 'w') b.appendChild(el('em', '', T('wearHint_w_' + id)));
        if (!has) b.appendChild(el('em', 'zb-lock', T('lockLv', lvOf[key] || 1)));
        else if (idx[key] != null && idx[key] >= seen) b.appendChild(el('em', 'zb-newtag', T('isNew')));
        row.appendChild(b);
        KG.Platform.onTap(b, function () {
          if (!Meta.setWear(save(), k, id)) { ZB.Sfx.locked(); shake(b); return; }
          Art.setWear(Meta.wear(save()));
          ZB.Sfx.wear();
          Array.prototype.forEach.call(row.children, function (x) { x.classList.toggle('zb-on', x === b); });
          drawPortrait();
          G().softSave();
        }, { sound: false, on: 'up' });            // 一覧を指で送るときに、まちがって えらばない（離したときに決まる）
      });
      sec.appendChild(row); right.appendChild(sec);
    });
    drawPortrait();
    if ((s.seen | 0) !== Meta.unlocked(s)) { s.seen = Meta.unlocked(s); G().softSave(); }      // 見たので「あたらしい」の印を消す
  }
})();
