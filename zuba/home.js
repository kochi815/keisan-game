/*
 * ズバッと！ほしがえし — ホーム（国とり地図と本陣）・きがえ・タイトルの「つづき」。図鑑の中身は zukan.js。docs/spec-zuba.md §8
 * 押せるものは DOM（data-kg-act）。絵は art-map.js が Canvas に1回だけ描く（毎フレームは何もしない。光や ゆれは CSS）。
 * 中身の計算は meta.js（地図の進み・レベルと解放・きょうのぶん）。ここは「見せる」と「えらぶ」だけ。
 *   2しゅうめ からは、地図の空の色が季節で変わる。右上のボタンで、前の しゅう の地図にもどって おうかんを取りに行ける
 *   画面が替わった直後の2度押し（トントンと押すくせ）で、同じ場所にある別のボタンが押されないように：シートをとじてから backGuard の間は「もどる」、
 *     地図に来てから pickGuard の間は国と合戦えらびを受けない（「しゅつじん！」は待たせない）
 *   地図：つぎに行く所が光る／取った国は その子の色＋旗／きのう取った国に しるし。国をタップ → 右の列でその国の合戦をえらぶ → 「しゅつじん！」
 *   右の列（指のある側）：本陣（なかまが ならぶ）・つぎに もらえるもの（絵と、あと何合戦かの丸ポチ）・図鑑／きがえ・きょうの合戦・合戦えらび・しゅつじん。
 *     小2の子は「つぎは ここ！」の光と大きいボタンだけで動ける。読まなくてよい文は置かない（はじめの日は、つぎに開くもの・合戦えらび・しゅつじん だけ）
 */
(function () {
  'use strict';
  var ZB = window.ZB, KG = window.KG;
  var T = ZB.T, Meta = ZB.Meta, Stages = ZB.Stages, Art = ZB.Art, MapArt = ZB.MapArt, Score = ZB.Score, Tune = ZB.Tune;
  var H = (ZB.Home = {});
  var $ = function (id) { return document.getElementById(id); };

  var hd = null, profile = null, built = false, seq = 0;
  var sel = { kuni: '', stage: '', lap: 1, strong: false };    // 地図でえらんでいる国と合戦・見ている しゅう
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
  function fit(node) { ZB.UI.fit(node); }        // 1行の字が箱に入らないときだけ、字を小さくする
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
      b.appendChild(el('span', 'zb-sfoe')); b.firstChild.appendChild(icon(Art.flameR, 27));      // まだ たおしていない強敵が いる国の しるし（炎）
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
    P.onTap($('go'), function () { if (sel.strong) hd.dare(sel.kuni, sel.lap); else hd.go(sel.stage); }, { sound: false });
    P.onTap($('back'), function () { if (clock() - closedAt >= backGuard) hd.back(); });
    P.onTap($('lapBtn'), function () { ZB.Sfx.page(); showLap(sel.lap > 1 ? sel.lap - 1 : save().lap); }, { sound: false });
    P.onTap($('campCv'), function () { side(Date.now(), 'joy'); ZB.Sfx.poke('friend'); hop($('campCv')); clearTimeout(H._cp); H._cp = setTimeout(function () { if (G().scene === 'home') side(Date.now()); }, 900); }, { sound: false });      // 本陣を つつく：みんなで はねる
    P.onTap($('toFlags'), function () { H.open('flags'); }, { sound: false });
    P.onTap($('toDress'), function () { H.open('dress'); }, { sound: false });
    if (ZB.Lap) ZB.Lap.init(function () { var s = save(); s.lapSeen = s.lap; G().softSave(); shownAt = -1e9; var n = Meta.next(s); sel.lap = s.lap; sel.kuni = n.kuni; sel.stage = n.id; H.refresh(null); });
    P.onTap($('sheetBack'), function () { H.close(); }, { sound: false });
    window.addEventListener('resize', function () { clearTimeout(H._rz); H._rz = setTimeout(function () { var s = G().scene; if (s === 'home') H.refresh(); else if (s === 'dress') drawPortrait(); }, 120); });
    built = true;
  };

  // ------------------------------------------------------------ タイトルの「つづき」（2日目からの最初の画面）。行き先だけ（きょうの数・もどってくる相手は、つぎの地図に出る）
  H.title = function () {
    var c = Meta.cont(save(), profile.learn, Date.now()), box = $('cont');
    $('title').classList.toggle('zb-has-cont', c.has);
    if (!c.has) { box.style.display = 'none'; return c; }
    box.style.display = '';
    $('contHead').textContent = (c.ago === 0 ? T('contToday') : c.ago === 1 ? T('contYest') : c.ago > 1 && c.ago <= 30 ? T('contAgo', c.ago) : T('contLong')) + (c.next.lap > 1 ? '　' + T('lapN', c.next.lap) : '');
    $('contNext').textContent = T('contNext', ZB.Text.stageName(c.next));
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
    if (brought && brought.stars > 0) {            // 計算したぶんは むだにならない
      msg(T('brought', brought.stars), 2600, true);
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
      b.className = 'zb-kuni zb-' + k.state + (sel.kuni === k.id ? ' zb-sel' : '') + (ZB.Strong.won(s, k.id) ? ' zb-smark' : k.state !== 'lock' && s.took[k.id] > 0 && !pre && ZB.Strong.open(s, k.id) ? ' zb-swait' : '');      // 強敵に勝った国：金の印／強敵が まっている国：炎（地図を開いただけで、いどむ相手が いると分かる）
      n.style.left = p.x + 'px'; n.style.top = p.y + R * 0.84 + 'px'; n.style.fontSize = Math.max(13, R * 0.2) + 'px';
      n.className = 'zb-kuni-name zb-' + k.state;
      n.textContent = ZB.Text.kuniName(k.id);
      // きのう・きょう取った国の しるし（いちばん新しい1つ）
      var at = s.took && s.took[k.id], ago = at > 1 ? Meta.daysAgo(Meta.dayKey(at), now) : -1;
      if (k.state === 'done' && (ago === 0 || ago === 1) && (!tag || at > tag.at)) tag = { at: at, p: p, b: b, text: T(ago === 0 ? 'tookToday' : 'tookYest') };
    });
    // しるしは島の肩に（上の国の名前や「つぎは ここ！」と重ならない側）
    if (tag && !pre && !(here && tag.p === L.kuni[next.ki])) {  // つぎに行く国と同じなら出さない（「つぎは ここ！」と重なる。旗は立っている）
      var nx = L.kuni[next.ki].x, sideK = nx > tag.p.x + 1 ? -0.62 : nx < tag.p.x - 1 ? 0.62 : (tag.p.x > w * 0.5 ? -0.62 : 0.62);    // つぎの国と反対の側
      tagEl.textContent = tag.text; tagEl.style.display = '';
      tag.b.classList.toggle('zb-sl', sideK > 0);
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
    $('mapCount').textContent = (s.lap > 1 ? T('lapN', lap) : profile.name) + '　' + T('kuniCount', Meta.kuniCount(s, lap), Stages.KUNI.length) + (crowns > 0 && s.lap === 1 ? '　' + T('crownN', crowns, Stages.N) : '');      // 2しゅうめ からは 右上のボタンと重なるので、おうかんの数は 右の列と 図鑑に
    $('lapBtn').style.display = s.lap > 1 && s.lapSeen > 1 ? '' : 'none';
    $('lapBtn').textContent = T('lapSee', lap > 1 ? lap - 1 : s.lap);
    // 2しゅうめ に入ると、まだ行けない国の強敵が この地図では見えない：前の しゅう の地図に いることを、ボタンに炎で
    if (lap > 1 && Stages.KUNI.some(function (k) { return s.took[k.id] > 0 && ZB.Strong.open(s, k.id) && !ZB.Strong.won(s, k.id); })) $('lapBtn').appendChild(icon(Art.flameR, 24, 'zb-lap-foe'));
    side(now);
    pickPanel();
  };

  // 右の列：本陣・つぎに開くもの・きょうのこと
  function hop(node) { if (node.animate) try { node.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-12px)', offset: 0.35 }, { transform: 'translateY(0)', offset: 0.6 }, { transform: 'translateY(-6px)', offset: 0.8 }, { transform: 'translateY(0)' }], { duration: 520, easing: 'ease-out' }); } catch (e) { /* 動かなくてもよい */ } }
  // pose = 主人公の姿勢（つついたとき 'joy'）
  function side(now, pose) {
    var s = save(), sum = null, camp, c, cv = $('campCv'), box = cv.parentNode;
    try { sum = KG.Learn.summary(profile.learn, now); } catch (e) { sum = null; }
    camp = Meta.camp(s, sum);
    Art.grow = Meta.growAll(s, sum);                  // なかまの姿（★で そだつ）
    MapArt.camp(cv, box.clientWidth, box.clientHeight, dprOf(), { seats: camp.seats, slots: Tune.campSlots, col: Art.color, pose: pose });
    $('campN').textContent = camp.nakama > 0 ? T('nakamaN', camp.nakama) : '';
    var near = Meta.nearFriend(s, sum);             // もうすぐ なかまになる子を1人だけ：あしたの楽しみ
    $('campHint').textContent = near ? T('nearFriend', near.name, near.today) : '';
    fit($('campHint'));
    nextBar($('homeNext'), s, false);
    $('camp').classList.toggle('zb-early', s.battles < 1);      // まだ1回も遊んでいない子（途中でやめた）には、見るものの無い ボタンや数は出さない
    $('toFlags').style.display = s.battles >= 2 ? '' : 'none';        // 部品は1つずつ ふやす：図鑑は2合戦目のあとから
    var fresh = s.fresh.length > 0;
    $('toDress').textContent = T('dress');
    $('toDress').classList.toggle('zb-new', fresh);
    c = Meta.cont(s, profile.learn, now);
    $('todayDue').textContent = c.due > 0 && s.battles >= 3 ? T('dueToday', c.due) : '';
    $('dailyL').textContent = T('daily');
    pips($('dailyPips'), c.today, Tune.dailyGoal);
    $('dailyR').textContent = c.left > 0 ? '' : T('dailyMore');
    $('daily').classList.toggle('zb-done', c.left === 0);
    fit($('todayDue'));
  }
  // つぎに開くもの：絵・名前・あと何合戦（丸ポチ。1合戦ごとに1つ ともる）。res = 結果の画面（いま ともった丸が はずむ・レベルは出さない）。
  // 数は meta.js の nextUnlock（地図でも結果でも同じ。言った数より おそくはならない）。ぜんぶ開いたあとは「◯◯を 金の 国に」：3つとも おうかんになる国を めざす
  var iconOf = {};
  function boxIcon(key, make, tilt) {              // 52×52 の箱に入る絵（やり・大うちわのような長いものは、ななめにして先のほうだけ）。make = 絵を作る関数（同じものなら作り直さない）
    if (iconOf[key]) return iconOf[key];
    var spr = make(), c = document.createElement('canvas'), d = dprOf(), n = 52, k = tilt ? 0.42 : Math.min(n / spr.w, n / spr.h), g;
    c.width = c.height = n * d; c.style.width = c.style.height = n + 'px';
    g = c.getContext('2d'); g.scale(d, d); g.translate(n / 2, n / 2); if (tilt) g.rotate(-0.72);
    if (spr.arc) {                                 // わざの光：その色の三日月（絵の白い芯だけだと、小さくすると どれも同じ白い月に見える）
      g.rotate(-0.5); g.lineJoin = 'round';
      g.beginPath(); g.arc(2, 0, 17, 0.95, 5.33); g.arc(9.5, 0, 14.6, 4.68, 1.6, true); g.closePath(); g.strokeStyle = ZB.Ink; g.lineWidth = 5; g.stroke(); g.fillStyle = spr.arc.main; g.fill();
      g.beginPath(); g.arc(2, 0, 13.4, 2.1, 4.2); g.strokeStyle = spr.arc.hi; g.lineWidth = 3; g.lineCap = 'round'; g.stroke();
    } else g.drawImage(spr.c, tilt ? 30 - spr.w * k : -spr.w * k / 2, -spr.h * k / 2, spr.w * k, spr.h * k);      // 長いものは、先のほうを大きく（ぜんぶ入れると細い線に見える）
    iconOf = {}; iconOf[key] = c;                  // 1つだけ覚えておく（つぎに開くものは いつも1つ）
    return c;
  }
  function nextBar(node, s, res) {
    var nu = Meta.nextUnlock(s), gold = nu ? null : Meta.goldNext(s), body = el('div', 'zb-next-body'), name = el('div', 'zb-next-name'), row = el('div', 'zb-next-row'), dots = el('span', 'zb-pips'), i, n = 0, of = 0;
    while (node.firstChild) node.removeChild(node.firstChild);
    if (nu) {
      name.textContent = (res ? '' : T('unlockNext') + ' ') + ZB.Text.wearLong(nu.item.k, nu.item.id); n = nu.done; of = nu.of;
      node.appendChild(boxIcon(nu.item.k + nu.item.id + dprOf(), function () { return nu.item.k === 't' ? { arc: ZB.Wear.t[nu.item.id] || Art.color, w: 40, h: 40 } : Art.prizeIcon(nu.item.k, nu.item.id, Art.color); }, nu.item.k === 'w'));
    } else {
      name.textContent = gold.kuni ? T('goldNext', ZB.Text.kuniName(gold.kuni)) : T('goldAll'); n = gold.got; of = 3;
      node.appendChild(boxIcon('crown' + dprOf(), function () { return Art.crowns[1]; }, false));
    }
    for (i = 0; i < of; i++) dots.appendChild(el('i', i < n ? 'zb-on' + (res && i === n - 1 ? ' zb-lit' : '') : ''));
    row.appendChild(dots);
    row.appendChild(el('span', '', nu ? (nu.n <= 1 ? T('unlockSoon') : T('unlockLeft', nu.n)) : gold.kuni ? T('goldLeft', gold.left) : ''));
    body.appendChild(name); body.appendChild(row); node.appendChild(body);
    fit(name);
  }
  H.nextBar = nextBar;

  // 炎1〜3：いまの本気度（上手になると ふえる。出題エンジンの heat）
  function flames(n) { var f = el('span', 'zb-heat'), i; for (i = 0; i < n; i++) f.appendChild(icon(Art.flameR, 28)); return f; }
  // 強敵の札（いどめる国だけ。おうかんの線の かわりに出る）：えらぶと「しゅっぱつ！」が「強敵に挑む！」に替わる。もらえる品は、まだなら かげ絵
  function strongCard(s, k) {
    var gift = ZB.Strong.gift(s, k.id) || Tune.strong.gifts[k.id], got = !ZB.Strong.gift(s, k.id), won = ZB.Strong.won(s, k.id), q = gift.split(':'), b = el('button', 'zb-strong' + (sel.strong ? ' zb-on' : '') + (won ? ' zb-won' : '')), pic = icon(Art.prizeIcon(q[0], q[1], Art.color), 34, 'zb-strong-pic' + (got ? '' : ' zb-kage'));
    b.type = 'button'; b.setAttribute('data-kg-act', 'strong'); b.setAttribute('data-kuni', k.id);
    b.appendChild(flames(3)); b.appendChild(el('b', '', T('strongName')));
    b.appendChild(el('span', '', won ? T('strongWon') : ZB.Text.wearLong(q[0], q[1]))); b.appendChild(pic);
    KG.Platform.onTap(b, function () { if (clock() - shownAt < pickGuard) return; sel.strong = !sel.strong; ZB.Sfx.pick(); pickPanel(); }, { sound: false });
    return b;
  }
  // えらんでいる国の3つの合戦
  function pickPanel() {
    var heat = 0, strong = ZB.Strong.open(save(), sel.kuni);
    try { heat = KG.Learn.heat(profile.learn); } catch (e) { heat = 0; }
    if (!strong) sel.strong = false;
    var s = save(), k = Stages.kuni(sel.kuni), row = $('pickRow'), line, st1 = Stages.get(sel.stage), od;
    while (row.firstChild) row.removeChild(row.firstChild);
    [1, 2, 3].forEach(function (n) {
      var st = Stages.of(k.id, n, sel.lap);
      var open = Meta.open(s, st.id), b = el('button', 'zb-stage' + (st.id === sel.stage && !sel.strong ? ' zb-on' : '') + (open ? '' : ' zb-off') + (st.kind === 'shiro' ? ' zb-shiro' : '')), i, stars = el('span', 'zb-stage-stars');
      b.type = 'button'; b.setAttribute('data-kg-act', 'stage'); b.setAttribute('data-stage', st.id);
      b.appendChild(el('span', 'zb-stage-name', ZB.Ti('stageKind', st.n - 1)));
      for (i = 0; i < 3; i++) stars.appendChild(el('i', i < (s.star3[st.id] | 0) ? 'zb-on' : ''));
      if (s.crown[st.id] > 0) stars.appendChild(el('u', 'zb-crown zb-got'));
      if (s.odai[st.id] > 0) stars.appendChild(el('u', 'zb-odai zb-got'));
      b.appendChild(stars);
      if (heat > 0 && st.id === sel.stage && !sel.strong) b.appendChild(flames(heat));
      row.appendChild(b);
      KG.Platform.onTap(b, function () { pickStage(st.id); }, { sound: false });
    });
    // この合戦で なにをねらうか：おだい（2しゅうめ から）。無い合戦は、おうかんの線（取れるようになってから。合戦中と結果にも出る）
    line = Meta.crownLine(s, st1); od = Meta.odaiLine(s, st1);
    var pb = $('pickBest');
    while (pb.firstChild) pb.removeChild(pb.firstChild);
    $('goMain').textContent = T(sel.strong ? 'strongGo' : 'go'); $('go').classList.toggle('zb-dare', sel.strong); ZB.UI.fit($('goMain'));
    if (strong) pb.appendChild(strongCard(s, k));
    else if (od) { pb.appendChild(el('u', 'zb-odai zb-got')); pb.appendChild(el('span', 'zb-pick-odai', T('odai') + '　' + ZB.Text.odai(od))); }
    else if (line > 0) { pb.appendChild(el('u', 'zb-crown zb-got')); pb.appendChild(el('span', '', T('crownFrom', line))); }
    fit(pb);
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
    sel.kuni = id; sel.strong = false;
    if (ks.cur >= 0) sel.stage = Stages.of(id, ks.cur + 1, sel.lap).id;            // まだ とっていない合戦があれば、そこ
    else { score = function (j) { return ks.stars[j] + (ks.crowns[j] > 0 ? 1 : 0); }; for (i = 1; i < 3; i++) if (score(i) < score(best)) best = i; sel.stage = Stages.of(id, best + 1, sel.lap).id; }   // 取った国は、★と おうかんの少ない合戦
    ZB.Sfx.pick();
    pickPanel();
  }
  function pickStage(id) {
    if (clock() - shownAt < pickGuard) return;
    if (!Meta.open(save(), id)) { ZB.Sfx.locked(); msg(T('stageLocked'), 1600); return; }
    sel.stage = id; sel.strong = false;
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

  // ------------------------------------------------------------ 図鑑・きがえ（地図の上に重ねる1枚）
  H.open = function (name) {
    ZB.Sfx.page();
    $('sheetTitle').textContent = T(name === 'dress' ? 'dressTitle' : 'flags');
    var body = $('sheetBody');
    while (body.firstChild) body.removeChild(body.firstChild);
    body.className = 'zb-sheet-body zb-' + name;
    G().setScene(name);
    KG.Platform.tapGuard(250);
    if (name === 'dress') buildDress(body); else ZB.Zukan.build(body, save(), profile.learn);
  };
  H.close = function () {
    ZB.Sfx.page();
    closedAt = clock();
    G().setScene('home');
    KG.Platform.tapGuard(250);
    H.refresh(null);
  };

  // きがえ：いちばん上に主人公（いつでも かえられる）。その下に ふく・あたま・相棒・武器・マフラー・わざの光。まだ もらっていないものは 右の列に「影＋あと◯回」で4つと、強敵の品（docs/spec-final2.md 3.7）
  var portrait = null, posing = 0, poseTimer = 0;
  function drawPortrait() { if (portrait) MapArt.portrait(portrait, portrait.parentNode.clientWidth, portrait.parentNode.clientHeight, dprOf(), posing ? 'joy' : 'stand'); }
  // 着がえた・つついた：よろこんで はねる
  function cheer(quiet) {
    clearTimeout(poseTimer); posing = 1; drawPortrait();
    if (!quiet) ZB.Sfx.poke('hero');
    if (portrait.animate) try { portrait.animate([{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(6px) scale(1.05,0.93)', offset: 0.18 }, { transform: 'translateY(-30px) scale(0.97,1.03)', offset: 0.5 }, { transform: 'translateY(0) scale(1,1)' }], { duration: 460, easing: 'ease-out' }); } catch (e) { /* 動かなくてもよい */ }
    poseTimer = setTimeout(function () { posing = 0; if (G().scene === 'dress') drawPortrait(); }, 900);
  }
  // 影だけの絵（まだ もらっていないもの）：形は分かる・中身は お楽しみ
  function kage(spr, px, col) {
    var c = icon(spr, px), g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height);
    return c;
  }
  // 右の列：これから もらえるもの（近い順に4つ。1つ目は大きく）と、強敵からしか もらえないもの
  function comingPanel(s) {
    var box = el('div', 'zb-coming'), list = Meta.coming(s, 4), rest = Stages.KUNI.map(function (k) { return ZB.Strong.gift(s, k.id); }).filter(Boolean), line, row;
    if (!list.length && !(rest.length && s.battles >= Tune.strong.from)) return null;
    if (list.length) box.appendChild(el('h3', '', T('comingTitle')));
    list.forEach(function (q, i) {
      var c = el('div', 'zb-come' + (i ? '' : ' zb-first')), pic = el('span', 'zb-come-pic'), t = el('span', 'zb-come-t'), spr = q.k === 'w' ? Art.wearIcon(q.k, q.id, Art.color) : Art.prizeIcon(q.k, q.id, Art.color), px = q.k === 'w' ? (q.id === 'uchiwa' ? 40 : 19) : i ? 58 : 76;
      pic.appendChild(i ? kage(spr, px, '#0f1440') : icon(spr, px)); c.appendChild(pic);
      t.appendChild(el('b', '', ZB.Text.wearLong(q.k, q.id))); t.appendChild(el('i', '', q.n <= 1 ? T('unlockSoon') : T('unlockLeft', q.n))); c.appendChild(t);
      box.appendChild(c);
    });
    if (rest.length && s.battles >= Tune.strong.from) {
      line = el('div', 'zb-come-strong'); line.appendChild(el('b', '', T('strongFrom'))); row = el('div', 'zb-come-row');
      rest.slice(0, 4).forEach(function (key) { var p = key.split(':'); row.appendChild(kage(Art.prizeIcon(p[0], p[1], Art.color), 46, '#3a0c1c')); });
      line.appendChild(row); box.appendChild(line);
    }
    return box;
  }
  function buildDress(body) {
    var s = save(), left = el('div', 'zb-dress-me'), mid = el('div', 'zb-dress-mid'), right = el('div', 'zb-dress-list kg-scroll'), more = el('div', 'zb-more', T('moreBelow')), come = comingPanel(s), fresh = s.fresh.slice(), heroSec = el('div', 'zb-wear-sec'), heroRow = el('div', 'zb-wear-row zb-wear-heroes');
    function seeMore() { more.classList.toggle('zb-on', right.scrollHeight - right.scrollTop - right.clientHeight > 24); }      // 下に続きがあるときだけ 出る
    portrait = document.createElement('canvas');
    left.appendChild(portrait); mid.appendChild(right); mid.appendChild(more);
    body.appendChild(left); body.appendChild(mid); if (come) body.appendChild(come);
    right.addEventListener('scroll', seeMore, { passive: true });
    KG.Platform.onTap(portrait, function () { cheer(false); }, { sound: false });
    heroSec.appendChild(el('h3', '', T('heroKind'))); heroSec.appendChild(heroRow); right.appendChild(heroSec);
    Art.HEROES.forEach(function (id) {
      var b = el('button', 'zb-wear zb-wear-hero' + (Art.heroId === id ? ' zb-on' : '')), cv = document.createElement('canvas');
      b.type = 'button'; b.setAttribute('data-kg-act', 'hero-' + id); b.setAttribute('data-hero', id);
      cv.style.width = '66px'; cv.style.height = '66px';
      b.appendChild(cv); b.appendChild(el('span', '', ZB.Text.heroName(id)));
      heroRow.appendChild(b);
      ZB.Pick.draw(cv, id, 'stand', 66, 66, { w: '', s: 'base', h: 'none', c: 'none' });
      KG.Platform.onTap(b, function () {
        if (Art.heroId === id) { cheer(false); return; }
        save().hero = id; Art.setWear(Meta.wear(save()), id); ZB.Sfx.hero();
        on(heroRow, b); cheer(true); G().softSave();
      }, { sound: false, on: 'up' });
    });
    function on(row, b) { Array.prototype.forEach.call(row.children, function (x) { x.classList.toggle('zb-on', x === b); }); }
    ['c', 'h', 'p', 'w', 's', 't'].forEach(function (k) {
      var ids = Array.isArray(ZB.Wear[k]) ? ZB.Wear[k] : Object.keys(ZB.Wear[k]), sec = el('div', 'zb-wear-sec'), row = el('div', 'zb-wear-row');
      ids = ids.filter(function (id) { return Meta.has(s, k, id); });      // まだのものは 右の列に
      if (ids.length < 2) return;                    // まだ「なし」しか無い棚は出さない
      sec.appendChild(el('h3', '', T('wearKind')[k]));
      ids.forEach(function (id) {
        var has = Meta.has(s, k, id), key = k + ':' + id, b = el('button', 'zb-wear' + (has ? '' : ' zb-off') + (Meta.wear(s)[k] === id ? ' zb-on' : '')), sw, col;
        b.type = 'button'; b.setAttribute('data-kg-act', 'wear'); b.setAttribute('data-wear', key);
        if (k === 's' || k === 't') {
          col = k === 's' ? (ZB.Wear.s[id] || Art.color.scarf) : (ZB.Wear.t[id] || Art.color).main;
          sw = el('i', 'zb-swatch' + (k === 't' ? ' zb-swatch-t' : '')); sw.style.background = col; b.appendChild(sw);
        } else b.appendChild(icon(k === 'p' ? Art.petIcon(id) : Art.wearIcon(k, id, Art.color), k === 'w' ? (id === 'uchiwa' ? 34 : 18) : 46, 'zb-wear-pic'));
        b.appendChild(el('span', '', ZB.Text.wearName(k, id)));
        if (k === 'w') b.appendChild(el('em', '', T('wearHint_w_' + id)));
        if (fresh.indexOf(key) >= 0) b.appendChild(el('em', 'zb-newtag', T('isNew')));
        row.appendChild(b);
        KG.Platform.onTap(b, function () {
          if (!Meta.setWear(save(), k, id)) { ZB.Sfx.locked(); shake(b); return; }
          Art.setWear(Meta.wear(save()));
          ZB.Sfx.wear();
          on(row, b); cheer(true);
          G().softSave();
        }, { sound: false, on: 'up' });            // 一覧を指で送るときに、まちがって えらばない（離したときに決まる）
      });
      sec.appendChild(row); right.appendChild(sec);
    });
    posing = 0; drawPortrait(); seeMore();
    if (s.fresh.length) { s.fresh = []; G().softSave(); }      // 見たので「あたらしい」の印を消す
  }
})();
