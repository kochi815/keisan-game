/*
 * 置いた iPad を、つぎに さわった子が「前の子のまま」遊ばないようにする決まり（1か所）。ランチャーと2本のゲームで使う。
 *   決まり：さいごに さわってから 20 分以上たった、または日付（境目は午前3時）が変わったら、「だれが あそぶ？」から始める。
 *
 *   KG.Away.watch(fn)      長く はなれていたら fn() を呼ぶ（画面が もどったとき・出たままの画面に また さわったとき。その1回のタッチは画面に届けない）。
 *                          fn が false を返したら、何もしなかったことにする（タッチもそのまま届く）
 *   KG.Away.isLong(from, now)   その間は「長く はなれていた」か
 *   KG.Away.stale          このページを開いたとき、さいごに さわってから長く たっていたか（iPadOS は、うらに置いたページを 自分で読み直すことがある。
 *                          そのときは「画面が もどった」合図が来ず、ゲームのタイトルや その子のホームから始まってしまう）
 *   KG.Away.forget()       「この子が 出かけている」印を消す（つぎにランチャーを開くと「だれが あそぶ？」）
 *   KG.Away.tag(profile)   名前の小さな札（あおい＝青い星、ゆき＝紫の月）の要素を返す
 *   KG.Away.nameOf(profile)   画面に出す名前（おためしの保存は「ともだち」）
 *   KG.Away.note(profile, problem, { misses, slip, help } | { fixed: true })   まちがえた式の控えを1つ進める（下の keepWrongs が呼ぶ）
 *
 * ゲームのページでは、main.js のあとに1行書けば動く（ほかに要るファイルは自分で読む）：
 *   <script src="../launcher/away.js"></script>
 *   ・合戦・飛行の外（タイトル・地図・待機・結果・入口の先の画面・タイムアタック）では、そのまま「だれが あそぶ？」へもどる。
 *   ・合戦・飛行の途中（ひとやすみ）では、「あおいの つづき」と「ひとを かえる」を出す。ひとを かえると、ゲームの「おわる」と同じ決まりで
 *     そこまでの記録を残してから もどる（ZB.Game.quitBattle ／ NB.Game.quit）。
 *   ・まちがえた式を控える（下の keepWrongs）：成長ノートの「まちがえた式」と おうちの人ページが読む。ゲームは何もしなくてよい
 *     （KG.Naoshi.collect() の done と、KG.Naoshi.open の解き直しを、この行が うしろから聞く。保存は、ゲームが回の終わりにする保存にのる）。
 *   ・名前の出ていない画面（ほしのぼりのタイトル・待機・結果・ひとやすみ、ズバッとの結果・ひとやすみ）に、名前の札を出す。ゲームが自分で名前を出すようになったら TAG_AT から外す。
 *
 * これが無いと：ほしのぼりは「答えたら もう1回！」とテンキーが出たまま終わるので、そこで iPad を閉じ、次に別の子が開くと、
 * 名前を見ないまま前の子の回が始まり、秒数・にがて・自己ベストに もう1人の答えがまざる（あとから分けられない）。
 */
(function () {
  'use strict';
  var KG = window.KG, doc = document, A = (KG.Away = {});
  var MS = 20 * 60000, OUT_KEY = 'kg1:launcher:out', SEEN_KEY = 'kg1:launcher:seen';   // どちらも sessionStorage（読み直しでは残り、アプリを閉じると消える）
  var ASK_MS = 10 * 60000;                                         // launcher/ask.js の IDLE と同じ
  var FROM_KEY = 'kg1:launcher:from';                              // ゲームのページを出た時刻（ランチャーが「いま ゲームから もどってきた」と分かる印。launcher/ask.js）
  var SRC = (doc.currentScript && doc.currentScript.src || '').replace(/away\.js.*$/, '');
  // 名前の札を出す場面と場所：side＝戦場・空の側の上のすみ（テンキーの左右で替わる）、right＝右上（左上に「もどる」がある画面）、low＝side の1段下（いちばん上に時計のゲージがある画面）、mid＝まん中の上のほう（ひとやすみの見出しの上）
  var TAG_AT = { nobori: { title: 'right', ready: 'low', result: 'side', pause: 'mid' }, zuba: { result: 'side', pause: 'mid' } };
  var MID = { play: 1, pause: 1 };                                  // 途中の場面（だまって終わらせない）

  function day(t) { return new Date(t - 3 * 3600000).toDateString(); }
  A.OUT_KEY = OUT_KEY;
  A.isLong = function (from, now) { return now - from >= MS || day(from) !== day(now); };
  A.forget = function () { try { sessionStorage.removeItem(OUT_KEY); } catch (e) { /* 使えない設定 */ } };

  // さいごに さわった時刻の控え（書くのは 5 秒に1回まで）
  var wrote = 0;
  function seen(t) { if (Math.abs(t - wrote) < 5000) return; wrote = t; try { sessionStorage.setItem(SEEN_KEY, String(t)); } catch (e) { /* 使えない設定 */ } }
  A.stale = (function () { try { var t = +sessionStorage.getItem(SEEN_KEY); return t > 0 && A.isLong(t, Date.now()); } catch (e) { return false; } })();

  // 「さいごに さわった時刻」だけを見る。画面が隠れたか・ロックされたか・出たままだったかで分けない
  A.watch = function (fn) {
    var last = Date.now();
    seen(last);
    function check() {
      var from = last, now = last = Date.now();
      seen(now);
      return A.isLong(from, now) && fn(from) !== false;
    }
    function shown() { if (doc.visibilityState !== 'hidden') check(); }
    doc.addEventListener('visibilitychange', shown);
    window.addEventListener('pageshow', shown);
    window.addEventListener('pointerdown', function (e) { if (check()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  };

  // ------------------------------------------------------------ まちがえた式の控え（profile.games.growth.miss）
  // 1行 ＝ [式のキー, スキル, 式の文, 答え, さいごに まちがえた日, 直した日 | '', まちがえた回数]。古いものが先。直しても消さない（MISS_KEEP をこえたら、直したものの古い順に落とす）。
  // 「まちがえた」の決め方は、正答率・弱点（KG.Learn の直近20問）と同じ：打ちすべりは入れない・1けたや答えを見た問題は入れる（弱点に「3問中1問」と出ているのに、
  // 一覧に その1問が無い、をなくす）。直した＝あとで同じ式か 類題（problem.kin）を、
  // まちがえず・1けたも見ずに解いた、または なおしで解いた
  var MISS_KEEP = 150;
  function dayKey(t) { var d = new Date(t - 3 * 3600000), m = d.getMonth() + 1, x = d.getDate(); return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (x < 10 ? '0' : '') + x; }
  A.note = function (profile, p, o, now) {                          // o = { misses, slip, help }（1問終わるたび）／{ fixed: true }（なおしで解けた）
    if (!profile || !p || typeof p.key !== 'string' || !p.answer) return;
    var g = KG.Store.game(profile, 'growth', {}), list = Array.isArray(g.miss) ? g.miss : (g.miss = []), day = dayKey(now || Date.now()), i, e = null;
    o = o || {};
    if (!o.fixed && ((o.misses > 0 && !o.slip) || o.help >= 2)) {
      for (i = 0; i < list.length; i++) if (list[i] && list[i][0] === p.key) { e = list.splice(i, 1)[0]; break; }
      list.push([p.key, p.skill || '', String(p.text || '').slice(0, 60), p.answer.text, day, '', (e ? e[6] | 0 : 0) + 1]);
      while (list.length > MISS_KEEP) { for (i = 0; i < list.length - 1 && !(list[i] && list[i][5]); i++) { /* 直したものを探す */ } list.splice(i < list.length - 1 ? i : 0, 1); }
      return;
    }
    if (!o.fixed && (o.misses > 0 || o.help >= 2)) return;
    for (i = 0; i < list.length; i++) if (list[i] && !list[i][5] && (list[i][0] === p.key || (p.kin && list[i][0] === p.kin))) list[i][5] = day;
  };
  function keepWrongs(id) {
    var N = KG.Naoshi;
    if (!N || !N.collect || N.kept) return;
    N.kept = true;
    function note(p, o) { try { A.note(KG.Store.load(id), p, o); } catch (e) { console.warn('まちがえた式の控え', e); } }
    var collect = N.collect, open = N.open;
    N.collect = function () {
      var c = collect.apply(N, arguments), done = c.done;
      c.done = function (p, o) { note(p, o); return done.apply(c, arguments); };
      return c;
    };
    N.open = function (o) {
      var solve = o && o.onSolve;
      if (o) o.onSolve = function (x) { if (x && x.problem) note(x.problem, { fixed: true }); if (solve) solve.apply(this, arguments); };
      return open.apply(N, arguments);
    };
  }

  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function css() {
    if (doc.getElementById('kg-away-css')) return;
    var s = el('style'); s.id = 'kg-away-css';
    s.textContent =
      '.kg-tag{display:inline-flex;align-items:center;gap:.18em;padding:.1em .7em .14em .2em;border-radius:999px;font-family:var(--kg-font,sans-serif);font-size:max(15px,calc(var(--kg-u,1px)*17));line-height:1.2;color:#fff;white-space:nowrap;background:linear-gradient(180deg,var(--c1),var(--c2));box-shadow:inset 0 1.5px 0 rgba(255,255,255,.5),0 2px 6px rgba(5,6,40,.35)}' +
      '.kg-tag[data-p="aoi"]{--c1:#3f9bff;--c2:#2371e6}.kg-tag[data-p="yuki"]{--c1:#a17cff;--c2:#7a4fe8}.kg-tag[data-p="guest"]{--c1:#35c7a8;--c2:#1fa487}' +
      '.kg-tag canvas{display:block;width:1.5em;height:1.5em}' +
      '.kg-tag-at{position:fixed;z-index:31;pointer-events:none;top:calc(var(--kg-safe-t,0px) + var(--kg-u,1px)*8);left:calc(var(--kg-safe-l,0px) + var(--kg-u,1px)*8)}' +
      '.kg-tag-at[data-at="right"]{left:auto;right:calc(var(--kg-safe-r,0px) + var(--kg-u,1px)*8)}' +
      '.kg-tag-at[data-at="mid"]{top:17%;left:50%;transform:translateX(-50%);font-size:calc(var(--kg-u,1px)*26)}' +
      '.kg-away{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147482000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--kg-u,1px)*26);background:rgba(10,13,52,.94)}' +
      '.kg-away .kg-tag{font-family:var(--kg-font-pop,var(--kg-font,sans-serif));font-size:calc(var(--kg-u,1px)*44)}' +
      '.kg-away .kg-btn{min-width:calc(var(--kg-u,1px)*300);min-height:72px}';
    doc.head.appendChild(s);
  }

  // しるしの絵は launcher/art.js のもの（ゲームのページでは、要るときに読む）
  function emblem(cv, id) {
    function draw() { if (cv.isConnected) try { KG.LauncherArt.emblem(cv, id); } catch (e) { /* 絵が無くても名前は出る */ } }
    if (KG.LauncherArt) { requestAnimationFrame(draw); return; }
    var s = el('script'); s.src = SRC + 'art.js'; s.onload = draw; doc.head.appendChild(s);
  }
  // 画面に出す名前。保存の中の名前は「おためし」のまま（書き出した控えと くいちがわないように）、子どもの画面では「ともだち」
  A.nameOf = function (profile) { return profile.id === 'guest' ? 'ともだち' : profile.name; };
  A.tag = function (profile) {
    css();
    var t = el('span', 'kg-tag'), cv = el('canvas');
    t.setAttribute('data-p', profile.id);
    t.appendChild(cv); t.appendChild(doc.createTextNode(A.nameOf(profile)));
    t.paint = function () { emblem(cv, profile.id); };               // 絵は、画面に置いてから描く（大きさが決まってから）
    t.paint();
    return t;
  };

  // ------------------------------------------------------------ ゲームのページ
  function game(which) {
    var P = KG.Platform, id = KG.Store.getCurrentId(), profile = id && KG.Store.load(id), box = null, shown = '';
    if (!profile) return;
    keepWrongs(id);
    // ランチャーへ「いま もどってきた」の印。ゲームの中で10分以上 だれも さわらなかったときは付けない（代わった子かもしれない。つぎにゲームへ入るときに名前を確かめる）
    var last = Date.now(), gap = false;
    function idle() { var now = Date.now(); if (now - last >= ASK_MS) gap = true; last = now; }
    window.addEventListener('pointerdown', idle, true);
    window.addEventListener('pagehide', function () { idle(); try { if (gap) sessionStorage.removeItem(FROM_KEY); else sessionStorage.setItem(FROM_KEY, String(last)); } catch (e) { /* 使えない設定 */ } });
    if (A.stale) { A.forget(); P.go('../index.html'); return; }       // 置いてあった間に、iPadOS がこのページを読み直した
    function scene() { try { return window.__KG.state().scene; } catch (e) { return ''; } }
    function api() { return which === 'zuba' ? window.ZB && window.ZB.Game : window.NB && window.NB.Game; }
    // ゲームの「おわる」で、答えていない問題の取り消し・途中までの記録・保存をしてから出る
    function leave(mid) {
      A.forget();
      try { if (which === 'nobori') api().quit(); else if (mid) api().quitBattle(); } catch (e) { /* 移動は止めない */ }
      P.go('../index.html');
    }
    function close() { if (box && box.parentNode) box.parentNode.removeChild(box); box = null; }
    function ask() {
      if (box) return;
      css();
      P.pause('away');                                              // 出したまま さわった場合も、ゲームの「ひとやすみ」に入る
      var kid = profile.grade < 5;
      box = el('div', 'kg-away');
      var go = el('button', 'kg-btn kg-btn-big', A.nameOf(profile) + (kid ? 'の つづき' : 'の続き')), sw = el('button', 'kg-btn kg-btn-small kg-btn-sub', kid ? 'ひとを かえる' : '人を かえる');
      go.type = sw.type = 'button';
      go.setAttribute('data-kg-act', 'away-go'); sw.setAttribute('data-kg-act', 'away-switch');
      P.onTap(go, function () { close(); P.resume('away'); try { api().resume(); } catch (e) { /* ひとやすみの画面が残る */ } }, { on: 'up' });
      P.onTap(sw, function () { P.resume('away'); leave(true); }, { on: 'up' });
      box.appendChild(A.tag(profile)); box.appendChild(go); box.appendChild(sw);
      doc.body.appendChild(box);
      P.tapGuard(400);
    }
    A.watch(function () { if (MID[scene()]) ask(); else leave(false); return true; });

    // 名前の札
    var tag = A.tag(profile);
    tag.className += ' kg-tag-at';
    var left = profile.settings.padSide === 'left';
    function place() {
      var s = scene(), at = TAG_AT[which][s];
      if (s === shown) return;
      shown = s;
      if (!at) { if (tag.parentNode) tag.parentNode.removeChild(tag); return; }
      tag.setAttribute('data-at', at === 'side' || at === 'low' ? (left ? 'right' : 'left') : at);
      tag.style.top = at === 'low' ? 'calc(var(--kg-safe-t,0px) + var(--kg-u,1px)*' + (left ? 104 : 56) + ')' : '';      // テンキーが左のときは、高さの数字（右上）の下
      doc.body.appendChild(tag);
      tag.paint();
    }
    setInterval(place, 250);
    place();
  }
  function start() { var g = window.__KG && window.__KG.game; if (g === 'zuba' || g === 'nobori') game(g); }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
