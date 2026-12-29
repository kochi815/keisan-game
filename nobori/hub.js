/*
 * ほしのぼり — 待機・結果の画面からの寄り道（spec §8・§9・§10）。場面の切りかえだけを受け持つ。
 *   待機（ready）／結果（result）＝「もとの画面」。式バーには次の回の1問目が出たまま。
 *     → more（小2：とけいの ありなし・とっくん・タイムアタック の入口。待機のボタンを へらすため、この中に まとめた）→ toku・drills
 *     → toku（とっくん＝自分で選ぶ。選ぶと すぐもどり、1問目が 選んだ計算に替わる。toku.js）
 *     → drills（タイムアタックの種目）→ drill / drillend（タイムアタック。drill.js）
 *     → zukan（図鑑と たび）⇔ chara（キャラクター）⇔ deco（かざり）。上の見出しで行き来する
 *   どこからでも back で1つもどる。もとの画面にもどったら、答えるとそのまま発射できる。
 * 絵（DOM）は home.js、あつめるものの決まりは collect.js。
 *
 * 出題の後始末：タイムアタックを始めるとき、出しておいた次の回の1問目（とランチ連鎖の残り）を取り消す
 * （KG.Learn.discard は 13 問より前に出した問題を取り消せないので、タイムアタックの前に済ませる）。
 * もどったときに、次の回を用意しなおす。図鑑・星空・キャラクターなら、1問目は出したままにする。
 * 「本番 10問」（小5）も、タイムアタックの種目の1つとして drills から入る（drill-honban）。
 * ランチャーから直接入る入口（main.js）：?go=honban …本番の よーい が すぐ出る、?go=toku:pi / frac / ratio / rev（inv でも）/ trick …とっくんが そのまま始まる、?go=ta …タイムアタックの種目の一覧、
 *   ?go=ta:<種目の id> …その種目の よーい。★ 名前と中身が合うかは tools/playtest/entries.js が検査する（入口ぜんぶ × 保存4種類）
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var I, S, C, L, Home, Drill, Sfx, UI, tx;
  var SHEETS = { more: 1, toku: 1, drills: 1, zukan: 1, chara: 1, deco: 1 }, TABS = { zukan: 1, chara: 1, deco: 1 };
  var from = 'ready';            // もとの画面（ready か result）
  var info = null;               // きょうの やること（さいごに作ったもの）
  var rec = null;                // おすすめの種目（種目の一覧を作ったとき）

  function isHome(scene) { return scene === 'ready' || (scene === 'result' && !(S.ending > 0) && !S.gift); }

  // きょうの やること・入口を作りなおす（次の回の用意ができたとき・もとの画面にもどったとき）
  function refresh() {
    info = C.today(S.save, S.profile.learn, S.profile.grade, Date.now(), S.nextGhost);
    if (S.nextMode === 'jiku' && info.goal && info.goal.kind === 'over') info.goal = { kind: 'ring' };      // じっくりには 延長が無い
    Home.todo(info);
    Home.dock(info);
    return info;
  }

  function drillSheet() {
    var list = C.drillList(S.profile.learn, S.save, Date.now()), hb = S.save.honban;
    rec = null;
    list.forEach(function (d) { if (d.rec) rec = d.id; });
    // 小5：いちばん上に「本番 10問」（最後まで打って「決定」。一発で合った数を記録する）
    Home.sheetDrills(list, S.profile.grade >= 4 ? { best: hb && hb.best ? hb.best : null } : null);
  }

  // o.fresh：結果の知らせから開いた（ふえたものの所まで送って光らせる）、o.list：タイムアタックの さそいが出ていても、かならず種目の一覧を開く
  //   ★ 前は、その日に2回以上とんだ保存だと、ランチャーの「本番 10問」が さそいの種目（小数の九九・25と125）へ飛んでいた
  function open(name, o) {
    var tab = TABS[name] && TABS[S.scene], sub = S.scene === 'more' && (name === 'toku' || name === 'drills');
    if (!SHEETS[name] || name === S.scene || !(isHome(S.scene) || tab || sub)) return;
    var inv = name === 'drills' && !sub && !(o && o.list) && info && info.invite, now = Date.now(), news = null;
    if (!tab && !sub) from = S.scene;
    if (name === 'zukan') news = C.freshZoo(S.save, now, !!(o && o.fresh), S.result);
    C.markSeen(S.save, name);
    KG.Store.saveSoon(S.profile);
    if (name === 'drills') drillSheet();
    else if (name === 'more') Home.sheetMore(info, { jiku: I.jikuOpen(), mode: S.nextMode });
    else if (name === 'toku') Home.sheetToku(NB.Toku.list(S.save, S.profile.learn, S.profile.grade, now), info ? info.tokuNow : null);
    else if (name === 'zukan') Home.sheetZukan(C.zooList(S.save), C.tabi(S.save, S.profile.grade), S.save, news);
    else if (name === 'chara') Home.sheetChara(C.charaList(S.save, S.profile.grade), NB.Render.charaId(), C.tabi(S.save, S.profile.grade), o && o.fresh && S.result && S.result.collect ? S.result.collect.charas : []);
    if (TABS[name]) Home.tabs(C.today(S.save, S.profile.learn, S.profile.grade, now, S.nextGhost).tabs);
    I.setScene(name);
    if (name === 'deco') Home.sheetDeco(S.save, S.profile.grade);      // 立っている子の大きさを はかるので、画面に出してから
    if (news) Home.showNew();
    Sfx.tap();
    if (inv) startDrill(inv.id);       // 金色のボタン（さそい）は、その種目へまっすぐ行く（「もどる」で種目の一覧）
  }

  // とっくんを選んだ（id = 'auto' で おまかせ）：すぐ もとの画面へもどる。出ている1問目は そのまま
  function pickToku(id) {
    if (S.scene !== 'toku') return;
    NB.Toku.pick(S.save, id === 'auto' ? null : id, Date.now());
    KG.Store.saveSoon(S.profile);
    NB.Game.setToku();                 // 出しておいた1問目を、選んだ計算の1問目に入れかえる
    I.ev('toku', { id: id });
    Sfx.start();
    home(performance.now());
  }

  // もとの画面にもどる。次の回の1問目が無ければ（タイムアタックのあと）、用意しなおす
  function home(now) {
    I.setScene(from);
    if (from === 'result' && NB.Game.resting()) refresh();      // 小2の結果：盤は休ませている（つぎの1問は「もう1回！」を押してから）
    else if (!S.item) {
      if (S.sessionOpen) { S.flow = null; I.closeSession(null); }
      I.prepare(now);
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
    // 出しておいた次の回の1問目と、先に作った1問を取り消して、その1回を閉じる（タイムアタックは、始まるときに mode 'ta' で begin する。drill.js）
    I.closeSession(S.item);
    S.item = null;
    S.judge = null;
    UI.clearProblem();
    I.setScene('drill');
    if (!Drill.open(id, now)) { I.setScene('drills'); return; }
  }

  function pickChara(id) {
    if (S.scene !== 'chara' || !C.charaOpen(S.save, id)) return;
    wear(id);
    Sfx.start();
    home(performance.now());
    NB.Render.joy(0.1);
    Sfx.poke(id, 0);
  }

  // かざりを付ける・はずす（id が空なら、その所の かざりを はずす）。すぐ左の子が 身につけて よろこぶ
  function wearDeco(id, slot) {
    if (S.scene !== 'deco') return;
    if (!id) NB.Deco.off(S.save, slot); else if (S.save.deco.on[slot] !== id && !NB.Deco.wear(S.save, id)) return;
    KG.Store.saveSoon(S.profile);
    var st = Home.sheetDeco(S.save, S.profile.grade);
    if (id && st) st.joy();
    Sfx.start();
    I.ev('deco', { id: id || '', slot: slot });
  }

  // いっしょに とぶ子を決める（はじめの画面・キャラクターの画面）
  function wear(id) {
    NB.Render.setChara(id);
    S.save.chara = id;
    KG.Store.saveSoon(S.profile);
  }

  NB.Hub = {
    wear: wear,
    init: function () {
      I = NB.Game._; S = I.S; C = NB.Collect; L = KG.Learn; Home = NB.Home; Drill = NB.Drill; Sfx = NB.Sfx; UI = NB.UI;
      tx = NB.Text.get(S.profile.grade);
    },
    refresh: refresh, open: open, back: back,
    // 小2の「あそびかた」で、とけいの ありなしを選んだ：すぐ もとの画面へ
    pickPlay: function (mode) {
      if (S.scene !== 'more') return;
      if (S.nextToku) { NB.Toku.pick(S.save, null, Date.now()); NB.Game.setToku(); }      // とっくんを選んでいたら、ふつうの回に もどしてから
      home(performance.now());
      NB.Game.setPlay(mode);
    }, wearDeco: wearDeco, startDrill: startDrill, pickChara: pickChara, pickToku: pickToku,
    // 「ずかん・かざり」のボタン：ふえたものがある見出しから開く
    album: function () { var t = info ? info.tabs : {}; return t.zukan ? 'zukan' : t.chara ? 'chara' : 'deco'; },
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
