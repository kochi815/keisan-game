/*
 * ズバッと！ほしがえし — はたが のこり1本（いちばんの山場）と、0本の「さいごの しょうぶ」。docs/spec-final2.md 3.2
 *   1本になった（B.pinch）… 空・曲・はたの光が変わる。はたの上に灯が3つ。つづけて3問 一発で解くと たおれた はたが1本 立ち直る（ぎゃくてん！）。
 *                  守りきって勝ったら「あぶなかった！」（B.wasPinch）。急かす物は何も足さない（来るぞ・1歩の決まりは そのまま）
 *   0本 … いまの1問を解き終えたら、すぐ「さいごの しょうぶ！」（幕 'last'）：tune.last.n 問・時間なし・「来るぞ」なし。
 *                  一発正解が need（小2 3・小5 4）に届いた所で勝ち：はたが1本 立って、もとの幕の つづきへ。もう届かなくなった所で終わり：とりでに にげこまれる。
 *                  1合戦に1回だけ。2回目に0本になったら、その問題で終わる
 *   さわらない子は、さいごの しょうぶの1問目で待つ（時間では何も起きない。自動の ひとやすみは KG.Help）
 * 相手は、その場に武将がいれば その相手。いなければ、この合戦の総大将が先に出てくる。よろいは へらない（もとの幕の つづきは そのまま）。
 * B.last = { on, used, n: 解いた数, ok: 一発の数, need, total, marks: [1|0…], own: この しょうぶのために出てきた相手か, phase: もとの幕, arena } 。絵は render-hud.js（灯）と render-war.js（空と はた）
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Tune = ZB.Tune, F = ZB.Field, Fx = ZB.Fx, Sfx = ZB.Sfx, T = ZB.T, W = ZB.War;
  var L = (ZB.Last = {}), G, X;
  function label(text, style) { return ZB.Art.label(text, style); }

  L.link = function (game) { G = game; X = game.X; };
  L.begin = function (B) {
    B.last = { on: false, used: false, n: 0, ok: 0, need: Tune.last.need[G.gradeKey()], total: Tune.last.n, marks: [], own: false, phase: '', arena: false };
    B.lastDue = false; B.pinch = false; B.wasPinch = false; B.rev = 0; B.revs = 0;
    F.pinch(0, 0);
  };
  function pinch(on) {
    var B = X.B;
    if (B.pinch === on) return;
    B.pinch = on; B.rev = 0;
    if (on) B.wasPinch = true;
    F.pinch(on ? 1 : 0, 0);
    Sfx.pinch(on);
    G.log('pinch', { on: on, flags: B.flags });
  }

  // はたが1本たおれた（war.js の land）
  L.flagDown = function (kind) {
    var B = X.B, n = B.flags, why = kind === 'step' ? 'flagStep' : '';
    if (n === 1 && B.maxFlags > 1) { pinch(true); Fx.setBanner(label(T('pinch'), 'bannerGold'), label(T('pinchSub', Tune.last.back), 'sub'), 1.9); }
    else if (n > 1) Fx.setBanner(label(T('flagDown'), 'banner'), label(T('flagLeft', n), 'sub'), 1.1);
    else { pinch(false); B.lastDue = true; F.pinch(1, 0); Fx.setBanner(label(T('flagNone'), 'banner'), null, 1.2); }
    B.rev = 0;
    return why;
  };

  // 1問 解き終わるたび（game.js の correct）。戻り値 true ＝ いま「ぎゃくてん！」
  L.solve = function (right) {
    var B = X.B;
    if (!B.pinch || B.flags !== 1) return false;
    B.rev = right ? B.rev + 1 : 0;
    F.pinch(1, B.rev);
    if (B.rev < Tune.last.back) { if (B.rev) Sfx.lamp(B.rev); return false; }
    B.revs++;
    W.flagUp();
    pinch(false);
    Sfx.reverse();
    G.log('reverse', { flags: B.flags });
    return true;
  };

  // ------------------------------------------------------------ さいごの しょうぶ
  // acts.js の advance から：いまの1問が終わった。0本なら はじめる。戻り値：つぎの問題までの ms。−1 ＝ もう終わり（2回目の0本）
  L.enter = function (now) {
    var B = X.B, q = B.last, b = F.boss, alive = !!b && b.dying < 0 && b.flee < 0 && b.kind !== 'nige';
    B.lastDue = false;
    if (q.used) return -1;
    q.used = q.on = true; q.n = q.ok = 0; q.marks = []; q.phase = B.phase; q.arena = F.arena; q.own = !alive;
    q.woke = alive && !!b.stun; if (q.woke) b.stun = false;      // 目を回していた総大将が 目をさまして 立ちはだかる（気絶したままの相手と「さいごの しょうぶ」に しない）
    B.phase = 'last'; B.step = 0; B.rally = 0;
    W.calm(); X.ui.waza(false);
    Fx.hush();
    F.arena = true;
    if (q.own) F.bossEnter('gen', '★', 1, 0, ZB.Stages.lookOf(X.stage));
    F.lastStand(true);
    Fx.setBanner(label(T('last'), 'bannerGold'), label(T('lastSub', q.total, q.need), 'sub'), 1.9);
    Sfx.bgmMode('last'); Sfx.lastIn();
    G.softSave();
    G.log('last', { state: 'in', phase: q.phase, need: q.need, total: q.total });
    return Tune.last.hold;
  };
  // 1問 解いた。戻り値 { win, lose, delay }
  L.count = function (right, now) {
    var B = X.B, q = B.last, end;
    q.n++; q.marks.push(right ? 1 : 0); if (right) q.ok++;
    Sfx.lamp(right ? q.ok + 1 : 0);
    end = q.ok >= q.need ? 'win' : q.ok + q.total - q.n < q.need ? 'lose' : '';
    G.log('last', { state: end || 'one', n: q.n, ok: q.ok });
    if (!end) return { win: false, lose: false, delay: Tune.nextDelay };
    q.on = false;
    F.lastStand(false);
    if (end === 'lose') return { win: false, lose: true, delay: 0 };
    // 勝った：はたが1本 立つ。もとの幕の つづきへ
    if (q.own) ZB.Strike.lastWin(true); else ZB.Strike.lastWin(false);
    B.phase = q.phase; F.arena = q.arena;
    if (q.woke && F.boss && F.boss.dying < 0) F.bossStun();       // もとの幕（とどめの1問）へ：また 目を回す
    B.flags = 0; W.flagUp();
    pinch(true);
    B.front = Tune.front0; B.after = false; B.gap = Math.max(B.gap, 3); B.calmQ = true;
    Fx.setBanner(label(T('lastWin'), 'bannerGold'), label(T('lastWinSub'), 'sub'), 1.5);
    Sfx.lastWin();
    Sfx.bgmMode(q.phase === 'saki' || q.phase === 'van' ? 'battle' : q.phase === 'gen' ? (B.gen.step === B.gen.combo ? 'calm' : 'gen') : q.phase);
    return { win: true, lose: false, delay: Tune.last.back2 };
  };
})();
