/*
 * ズバッと！ほしがえし — 幕の順番の型と「今日はちがう」（毎回 同じ順番で「はいはい、次は流星タイムね」にならないように）
 * 純粋な計算だけ（DOM・絵・音に触らない。tools/sim-zuba.js が Node でそのまま回す）。
 *   P.pick(save, stage, rng) → { id: 型の名前, acts: [幕…], odd: ''|'ran'|'kin'|'yoru', lord: 乱入してくる大王の国の id }
 *   P.done(save, plan)       … 合戦が終わったとき（結果）に、出した型と「今日はちがう」の日を覚える
 * 幕：'saki' 小さな先ぶれの群れ（すぐ終わって、武将の待ちぶせ）/ 'van' 先陣 / 'duel' 一騎打ち / 'rush' 流星タイム / 'melee' 大乱戦 / 'gen' 総大将（いつも さいご）
 * 決まり：
 *   - 前の合戦と同じ型は選ばない（だから、3合戦続けて同じ順番になることは無い）
 *   - 生まれてはじめての合戦は、必ず S1（切る → 武将 → 流星 → 総大将）。やさしい順に1つずつ会う
 *   - 「今日はちがう」は tune.oddFrom 合戦目から。割合は oddRate、出ないまま oddMust 合戦たったら必ず
 *       ran  乱入     … 一騎打ちの相手が、前に取った国の大王（絵と名前だけ。問題の数は ふだんの武将と同じ）
 *       kin  金の群れ … 敵が みんな金色。総くずれの星が2倍
 *       yoru 夜の見回り … まっくらな夜から始まる。先陣の敵は ねている（攻めてこない）
 * 保存（profile.games.zuba に足したもの）：order（さいごの型）・oddAt（さいごに「今日はちがう」だった合戦の番号）・oddK（その種類）
 */
(function () {
  'use strict';
  var ZB = window.ZB, Tune = ZB.Tune;
  var P = (ZB.Plan = {});

  P.TYPES = {
    S1: ['van', 'duel', 'rush', 'gen'],                    // ④の無い短い合戦（草原の とりで2つ）
    S2: ['van', 'rush', 'duel', 'gen'],
    A: ['van', 'duel', 'rush', 'melee', 'gen'],
    B: ['van', 'rush', 'duel', 'melee', 'gen'],
    C: ['saki', 'duel', 'rush', 'melee', 'gen'],           // 待ちぶせ：武将が先にとびこんで、大群は あとから
    D: ['van', 'melee', 'duel', 'rush', 'gen'],            // 流星で空がかがやいたまま 総大将へ
  };
  var SHORT = ['S1', 'S2'], FULL = ['A', 'B', 'C', 'D'];

  P.pick = function (save, st, rng) {
    var n = save.battles | 0, list = st.melee ? FULL : SHORT, id, odd = '', lord = '', took, since;
    function one(a) { return a[Math.floor(rng() * a.length) % a.length]; }
    if (!n) id = 'S1';
    else id = one(list.filter(function (x) { return x !== save.order; }));
    since = n - Math.max(save.oddAt | 0, Tune.oddFrom - 1);
    if (n >= Tune.oddFrom && st.melee && (since >= Tune.oddMust || rng() < Tune.oddRate)) {
      took = ZB.Stages.KUNI.filter(function (k) { return save.took[k.id] > 0 && k.id !== st.kuni; });
      odd = one(['kin', 'yoru'].concat(took.length ? ['ran'] : []).filter(function (k) { return k !== save.oddK; }));
      if (odd === 'ran') lord = one(took).id;
      if (odd === 'yoru' && P.TYPES[id][0] !== 'van') id = save.order === 'A' ? 'B' : 'A';      // 見回りは、先陣から始まる型で
    }
    return { id: id, acts: P.TYPES[id].slice(), odd: odd, lord: lord };
  };
  P.done = function (save, plan) {
    save.order = plan.id;
    if (plan.odd) { save.oddAt = save.battles | 0; save.oddK = plan.odd; }
  };
})();
