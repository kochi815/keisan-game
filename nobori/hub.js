/*
 * ほしのぼり — 待機・結果の画面からの寄り道（spec §8・§9・§10）。場面の切りかえだけを受け持つ。
 *   待機（ready）／結果（result）＝「もとの画面」。式バーには次の回の1問目が出たまま。
 *     → drills（タイムアタックの種目）→ drill / drillend（タイムアタック。drill.js）
 *     → zukan（図鑑と つきまでの たび）／ hoshi（わたしの星空）／ chara（キャラクター）
 *   どこからでも back で1つもどる。もとの画面にもどったら、答えるとそのまま発射できる。
 * 絵（DOM）は home.js、あつめるものの決まりは collect.js。
 *
 * 出題の後始末：タイムアタックを始めるとき、出しておいた次の回の1問目（とランチ連鎖の残り）を取り消す
 * （KG.Learn.discard は 13 問より前に出した問題を取り消せないので、タイムアタックの前に済ませる）。
 * もどったときに、次の回を用意しなおす。図鑑・星空・キャラクターを見るだけなら、1問目は出したままにする。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var I, S, C, L, Home, Drill, Sfx, UI, tx;
  var SHEETS = { drills: 1, zukan: 1, hoshi: 1, chara: 1 };
  var from = 'ready';            // もとの画面（ready か result）
  var info = null;               // きょうの やること（さいごに作ったもの）
  var rec = null;                // おすすめの種目（種目の一覧を作ったとき）

  function isHome(scene) { return scene === 'ready' || (scene === 'result' && !(S.ending > 0)); }

  // きょうの やること・入口を作りなおす（次の回の用意ができたとき・もとの画面にもどったとき）
  function refresh() {
    info = C.today(S.save, S.profile.learn, S.profile.grade, Date.now(), S.nextGhost);
    Home.todo(info, S.scene, S.scene === 'result' ? S.lastM : 0);
    S.lastM = 0;                       // 金色の「+43m」は、結果に入ったときの1回だけ
    Home.dock(info);
    return info;
  }

  function drillSheet() {
    var list = C.drillList(S.profile.learn, S.save, Date.now());
    rec = null;
    list.forEach(function (d) { if (d.rec) rec = d.id; });
    Home.sheetDrills(list);
  }

  function open(name) {
    if (!SHEETS[name] || !isHome(S.scene)) return;
    var inv = name === 'drills' && info && info.invite;
    from = S.scene;
    C.markSeen(S.save, name, name === 'hoshi' ? L.summary(S.profile.learn, Date.now()).cleared.length : 0);
    KG.Store.saveSoon(S.profile);
    if (name === 'drills') drillSheet();
    else if (name === 'zukan') Home.sheetZukan(C.zooList(S.save), C.tabi(S.save, S.profile.grade), S.save);
    else if (name === 'hoshi') Home.sheetHoshi(L.summary(S.profile.learn, Date.now()), L.peekBack(S.profile.learn, Date.now()));
    else Home.sheetChara(C.charaList(S.save, S.profile.grade), NB.Render.charaId(), C.tabi(S.save, S.profile.grade));
    I.setScene(name);
    Sfx.tap();
    if (inv) startDrill(inv.id);       // 金色のボタン（さそい）は、その種目へまっすぐ行く（「もどる」で種目の一覧）
  }

  // もとの画面にもどる。次の回の1問目が無ければ（タイムアタックのあと）、用意しなおす
  function home(now) {
    I.setScene(from);
    if (!S.item) {
      if (S.sessionOpen) { try { L.endSession(S.profile.learn, Date.now()); } catch (e) { /* つづける */ } S.sessionOpen = false; }
      I.prepare(now);
      if (from === 'result') UI.nextRun({ ghost: S.nextGhost, save: S.save });
    } else refresh();
    S.guardUntil = Math.max(S.guardUntil, now + 350);
    Sfx.startBgm(1);
    Sfx.calm();
  }

  function back() {
    var now = performance.now();
    if (S.scene === 'drill' || S.scene === 'drillend') {
      // タイムアタックをやめる → 種目の一覧へ（計っている途中なら、その回は無かったことになる）
      Drill.close();
      Home.drillEnd(null);
      drillSheet();
      I.setScene('drills');
      Sfx.calm();
    } else if (SHEETS[S.scene]) home(now);
  }

  function startDrill(id) {
    if (S.scene !== 'drills') return;
    var now = performance.now();
    // 出しておいた次の回の1問目と、ランチ連鎖の残りを取り消す
    try { if (S.flow) S.flow.end(S.item); } catch (e) { /* つづける */ }
    S.item = null;
    S.judge = null;
    UI.clearProblem();
    I.setScene('drill');
    if (!Drill.open(id, now)) { I.setScene('drills'); return; }
  }

  function pickChara(id) {
    if (S.scene !== 'chara' || !C.charaOpen(S.save, id)) return;
    NB.Render.setChara(id);
    S.save.chara = id;
    KG.Store.saveSoon(S.profile);
    Sfx.start();
    home(performance.now());
  }

  NB.Hub = {
    init: function () {
      I = NB.Game._; S = I.S; C = NB.Collect; L = KG.Learn; Home = NB.Home; Drill = NB.Drill; Sfx = NB.Sfx; UI = NB.UI;
      tx = NB.Text.get(S.profile.grade);
    },
    refresh: refresh, open: open, back: back, startDrill: startDrill, pickChara: pickChara,
    info: function () { return info; },
    rec: function () { return rec; },
    isSheet: function (scene) { return !!SHEETS[scene]; },
    // タイトルの画面：2日目からの「きのうの続き・きょうやること」（相手は、まだ決めない。見るだけ）
    titleInfo: function () {
      var now = Date.now();
      return C.today(S.save, S.profile.learn, S.profile.grade, now, NB.Meta.opponent(S.save, now));
    },
    _tx: function () { return tx; },
  };
})();
