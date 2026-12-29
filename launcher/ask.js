/*
 * 人ちがいの確認：あおい・ゆきの名前で、その日 はじめてゲームに入る前に1回だけ「あおいで あそぶよ！」と大きな絵と名前で見せる（「ちがう」で「だれが あそぶ？」へ）。
 *   KG.LauncherAsk.need(profile, now)          いま聞くか
 *   KG.LauncherAsk.open(host, profile, { yes, no, sfx })   画面いっぱいに出す
 *   KG.LauncherAsk.forget(id)                  聞いた印を消す（おうちの人ページで きょうの分を なかったことに したあと。もう一度 聞く）
 *
 * ここで決めたこと:
 * - 友だちが かわいい星（あおい）を押して遊び、あおいの主人公と絵にっきが かわった（「あおいちゃん ですか？ って きいてほしい」）。名前を押した所でなく、ゲームに入る所で聞く：
 *   ホームや ノートを見るだけなら、だれの記録も かわらない。
 * - うるさくしない：1日1回。ただし、そのあとに「ともだち」が遊んだ日は、もう1回だけ聞く（友だちが来ている日に いちばん まちがえる）。
 * - ともだちは聞かない（日が変わると学年えらびが出る）。
 * - 印は この iPad の控え（localStorage の kg1:launcher）に置く。その子の保存には書かない（「きょうの分を なかったことに」しても残らないように）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var A = (KG.LauncherAsk = {}), PREF = 'kg1:launcher';
  function read() { try { var p = JSON.parse(localStorage.getItem(PREF)); return p && typeof p === 'object' ? p : {}; } catch (e) { return {}; } }
  function write(p) { try { localStorage.setItem(PREF, JSON.stringify(p)); } catch (e) { /* 残せない設定：毎回 聞くことになる */ } }
  function guestLast() { try { var a = KG.Store.load('guest').sessions || [], x = a[a.length - 1]; return x && x.t > 0 ? x.t : 0; } catch (e) { return 0; } }

  A.need = function (profile, now) {
    if (!profile || profile.id === 'guest') return false;
    var t = (read().ask || {})[profile.id];
    return !(t > 0) || KG.Growth.util.dayKey(t) !== KG.Growth.util.dayKey(now) || guestLast() > t;
  };
  function done(id) { var p = read(); p.ask = p.ask || {}; p.ask[id] = Date.now(); write(p); }
  A.forget = function (id) { var p = read(); if (p.ask) { delete p.ask[id]; write(p); } };

  A.open = function (host, profile, o) {
    var P = KG.Platform, Art = KG.LauncherArt, TX = KG.LauncherText, G = profile.grade, name = KG.Away.nameOf(profile), offs = [];
    function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function btn(cls, act) { var b = h('button', cls); b.type = 'button'; b.setAttribute('data-kg-act', act); return b; }
    var box = h('div', 'lc-ask-box'), card = h('div', 'lc-ask-card'), em = h('canvas', 'lc-ask-em'), row = h('div', 'lc-ask-row'), pi = h('canvas'), pl = h('canvas');
    var yes = btn('kg-btn kg-btn-big lc-ask-yes', 'ask-yes'), no = btn('kg-btn kg-btn-sub lc-ask-no', 'ask-no');
    box.setAttribute('data-p', profile.id);
    yes.appendChild(pl); yes.appendChild(h('span', '', TX.t('askYes', G)));
    no.appendChild(pi); no.appendChild(h('span', '', TX.t('askNo', G)));
    function close() { offs.forEach(function (f) { f(); }); if (box.parentNode) box.parentNode.removeChild(box); P.tapGuard(300); }
    offs.push(P.onTap(box, function () {}, { sound: false }));       // うしろの画面を押させない
    offs.push(P.onTap(yes, function () { done(profile.id); close(); o.yes(); }, { sound: false }));
    offs.push(P.onTap(no, function () { close(); o.no(); }, { sound: false }));
    row.appendChild(no); row.appendChild(yes);
    card.appendChild(em); card.appendChild(h('b', '', TX.t('ask', G, { n: name }))); card.appendChild(h('p', '', TX.t('askSub', G, { n: name }))); card.appendChild(row);
    box.appendChild(card);
    host.appendChild(box);
    Art.emblem(em, profile.id); Art.icon(pi, 'people', '#2a3063'); Art.icon(pl, 'play', '#7a3d00');
    P.tapGuard(450);                                                  // ゲームのカードを押した指の、つづきのタップを受けない
    return { close: close };
  };
})();
