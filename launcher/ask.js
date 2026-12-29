/*
 * 人ちがいの確認「あおいで あそぶよ！」（大きな絵と名前。「ちがう」で「だれが あそぶ？」へ）。
 * 聞くのは、前の人のホームが そのまま開いていたときだけ：名前を押して入ってきた子には聞かない（「さっき押したじゃん」と、3人が いやがった）。
 *   KG.LauncherAsk.sure(id)                    いま遊ぶのは この子と分かった（名前を押した・「あそぶ！」を押した）
 *   KG.LauncherAsk.unsure()                    分からなくなった（開き直し・10分以上 だれも さわらなかった・きょうの分を なかったことに した）
 *   KG.LauncherAsk.fromGame(now)               このページは、たったいま ゲームから もどってきて開いたか（launcher/away.js の印。1回読んだら消す）
 *   KG.LauncherAsk.need(profile)               いま聞くか
 *   KG.LauncherAsk.open(host, profile, { yes, no })   画面いっぱいに出す
 *
 * ここで決めたこと:
 * - 分かっている間 ＝ 名前を押してから、だれも さわらない時間が 10 分に届くまで。ゲームへ行って もどってきても続く（もどってきた印は、ゲームのページを出るときに away.js が付ける。ゲームの中で10分以上 さわらなかった回には付かない）。
 *   印が無いのに その人のホームから始まったとき（iPadOS が読み直した・控えのURLから開いた）は「開き直し」なので聞く。
 * - 友だちに かすときは、ホームの「ともだちに かす」（学年えらびへ）。ともだちは聞かない（かすとき・日が変わったときに 学年えらびが出る）。
 * - 聞くのは名前を押した所でなく、ゲームに入る所：ホームや ノートを見るだけなら、だれの記録も かわらない。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});
  var A = (KG.LauncherAsk = {}), IDLE = 10 * 60000, FROM = 'kg1:launcher:from', FRESH = 30000;      // FROM は launcher/away.js と同じ名前（sessionStorage）
  var who = '', last = Date.now();

  A.sure = function (id) { who = id; last = Date.now(); };
  A.unsure = function () { who = ''; };
  A.need = function (profile) { return !!profile && profile.id !== 'guest' && who !== profile.id; };
  A.fromGame = function (now) {
    var t = 0;
    try { t = +sessionStorage.getItem(FROM); sessionStorage.removeItem(FROM); } catch (e) { /* 使えない設定：毎回 聞くことになる */ }
    return t > 0 && now - t >= 0 && now - t < FRESH;
  };
  // 10分以上 さわらなかった：つぎにゲームへ入るときに聞く（その1回目のタッチが ゲームのカードでも、先にここを通る）
  window.addEventListener('pointerdown', function () { var now = Date.now(); if (now - last >= IDLE || now < last - 60000) A.unsure(); last = now; }, true);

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
    offs.push(P.onTap(yes, function () { A.sure(profile.id); close(); o.yes(); }, { sound: false }));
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
