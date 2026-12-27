/*
 * ズバッと！ほしがえし — 点数の計算（純粋な関数だけ。DOM・絵・音・時計に触らない）
 * ゲーム本体（game.js / acts.js / result.js）と、早回しの道具（tools/sim-zuba.js）が同じものを使う。
 * 決まり（ARCHITECTURE 12.1）：かえした星＝記録に残る数字は「絶対基準」。重みは par().w（その子の記録で動かない）。
 * 速さの倍率だけが本人基準（report() の rank）。レベルや遊んだ回数は威力に影響しない。
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var Tune = ZB.Tune;
  var S = (ZB.Score = {});

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // 連続正解 → いきおい（0〜4）
  S.ikioiLevel = function (streak) {
    var lv = 0, a = Tune.ikioiAt;
    while (lv < a.length && streak >= a[lv]) lv++;
    return lv;
  };
  // いきおいが lv のとき、連続正解は少なくともいくつか（ミスで1段さがったあとの数え直し用）
  S.streakAt = function (lv) { return lv > 0 ? Tune.ikioiAt[lv - 1] : 0; };

  // 1問の正解で倒す数（＝かえした星）。
  // o = { w: par().w, rank: 'S'|'A'|'B'|null, ikioi: 0〜4, revealed, rush: 流星タイム中か, rushStep: 流星タイムの何発目か（0〜）,
  //       comboStep: 総大将の連撃の何発目か（無ければ null）,
  //       first: 合戦の1問目か, loose: 生まれて初めての合戦か }
  S.kill = function (o) {
    if (o.revealed) return Tune.killRevealed;
    // 生まれて初めての合戦は、目安がまだゆるく S が出やすい。速さの倍率を一定にして、1合戦目だけ高く出ないようにする
    var sp = o.loose ? Tune.looseMul : o.rank ? Tune.speedMul[o.rank] : 1;
    var n = Tune.killBase * clamp(o.w || 1, 0.6, 3) * sp * Tune.ikioiMul[clamp(o.ikioi | 0, 0, 4)];
    if (o.rush) n = clamp(n * Tune.rushMul * (1 + Tune.rushStep * (o.rushStep | 0)), Tune.killRush[0], Tune.killRush[1]);   // 流星は1発ごとに大きく
    if (o.comboStep != null) n *= 1 + Tune.comboStep * o.comboStep;       // 連撃は1発ごとに大きく
    n = Math.max(Tune.killMin, Math.round(n));
    if (o.first) n = Math.max(n, Tune.killFirst);                          // 最初の1問は必ず「中」
    return n;
  };
  // 総大将の連撃が標準（tune.genCombo）より多い城では、1発の星を「標準の数 ÷ その城の数」にする（絵の段は変えない）。
  // そうしないと、早打ちの城（雲の上は6連発）だけ記録が2割高く出て、そのあとの合戦では抜けない
  S.comboFair = function (n, combo, std) { return combo > std ? Math.max(1, Math.round(n * std / combo)) : n; };

  // 倒す数 → 段（0 小 / 1 中 / 2 大 / 3 特大）と、なめらかな強さ 0〜1
  // gk = 学年の鍵（2 | 5）。境目は tune.tierAt
  S.tierOf = function (n, gk) { var a = Tune.tierAt[gk] || Tune.tierAt[2]; return n >= a[2] ? 3 : n >= a[1] ? 2 : n >= a[0] ? 1 : 0; };
  S.powOf = function (n) { return clamp((n - Tune.killMin) / (Tune.powFull - Tune.killMin), 0, 1); };

  // スタンプの言葉と絵。run = 同じランクが続いた回数（1〜）。同じ言葉・同じ絵が3回続かないようにする。
  // ms = かかった時間（省けば 0）。6秒以上かかった「はやい」は、言葉と秒が食いちがって見えるので、ほかのほめ言葉にして秒を出さない（ランクと星の数は同じ）
  // 戻り値 { key: text.js の鍵, n: 言葉に入れる数（無ければ 0）, style: 絵の種類, fancy: 節目か, noSec: 秒を出さないか }
  var S_MILE = { 3: 'runS3', 5: 'runS5', 7: 'runS7', 10: 'runS10', 15: 'runS15', 20: 'runS20' };
  var B_WORDS = ['rankB', 'rankB2', 'rankB3'];
  var A_SLOW = ['rankA2', 'rankA3'];
  S.stamp = function (rank, run, ms) {
    run = Math.max(1, run | 0);
    if (rank === 'S') {
      if (run <= 2) return { key: 'rankS', n: 0, style: run === 1 ? 'stampS' : 'stampS2', fancy: false };
      if (S_MILE[run]) return { key: S_MILE[run], n: run, style: 'stampS3', fancy: true };
      return { key: 'runS', n: run, style: run % 2 ? 'stampS2' : 'stampS', fancy: false };
    }
    if (rank === 'A') {
      if (ms >= Tune.stampSlow) return { key: A_SLOW[run % 2], n: 0, style: run % 2 ? 'stampA' : 'stampA2', fancy: false, noSec: true };
      if (run <= 2) return { key: 'rankA', n: 0, style: run === 1 ? 'stampA' : 'stampA2', fancy: false };
      return { key: 'runA', n: run, style: run % 2 ? 'stampA' : 'stampA2', fancy: false };
    }
    return { key: B_WORDS[(run - 1) % 3], n: 0, style: 'stampB', fancy: false };
  };

  // 合戦の★3つ：勝ち／正答率／しんそく率（境目は tune の star3Acc・star3S）。d = { n: 解いた数, ok: きれいな正解, s: しんそくの数 }
  // needOk / needS = あといくつで届いたか（届いていれば 0）
  S.stars3 = function (d) {
    var n = Math.max(1, d.n | 0), needOk = Math.max(0, Math.ceil(Tune.star3Acc * n) - (d.ok | 0)), needS = Math.max(0, Math.ceil(Tune.star3S * n) - (d.s | 0));
    return { count: 1 + (needOk === 0 ? 1 : 0) + (needS === 0 ? 1 : 0), acc: needOk === 0, speed: needS === 0, needOk: needOk, needS: needS };
  };

  // レベル（経験値＝かえした星の合計。開くのは見た目だけで、威力には影響しない）。
  // 戻り値 { lv, have: いまのレベルに入ってからの星, need: 次のレベルまでに要る星, left: あと何 %（1〜100）}
  S.level = function (total) {
    var lv = 1, rest = Math.max(0, total | 0), need = Tune.levelBase;
    while (rest >= need && lv < 999) { rest -= need; lv++; need = Tune.levelBase + Tune.levelStep * (lv - 1); }
    return { lv: lv, have: rest, need: need, left: clamp(Math.ceil((need - rest) / need * 100), 1, 100) };
  };

  // レベル lv に届くまでに要る星の合計
  S.levelAt = function (lv) { var n = Math.max(0, (lv | 0) - 1); return Tune.levelBase * n + Tune.levelStep * n * (n - 1) / 2; };

  // 結果の画面の「あと少し」を1つだけ選ぶ：いちばん近いもの。ただし★3つを取った合戦では、いつも おうかんの話（何が足りなかったかが1行で分かるように）
  // d = { stars, prevBest（この合戦の今までの自己ベスト。無ければ 0）, crown: おうかんの線（こえれば もらえる。まだ無ければ 0）, crowned: もらったか,
  //       star: stars3 の戻り値, n: 解いた数, total: 星の合計（この合戦を足したあと）,
  //       unlock: つぎに開くもの { left: あと何この星か, k, id }（無ければ null）, shiro: つぎの合戦が城で、勝てば国を取れるか }
  // 戻り値 { kind: 'crown'|'best'|'starS'|'starOk'|'unlock'|'kuni'|'level', n, to, k, id }（何も無ければ null）。距離は「あと何割か」でそろえて比べる
  S.near = function (d) {
    var c = [], st = d.star, n = Math.max(1, d.n | 0), lv, cr = d.crown > 0 && !d.crowned ? { kind: 'crown', n: d.crown - d.stars + 1, dist: (d.crown - d.stars + 1) / d.crown } : null;
    if (cr && st && st.count >= 3) return cr;
    if (cr) c.push(cr);
    else if (d.prevBest > 0 && d.stars <= d.prevBest) c.push({ kind: 'best', n: d.prevBest - d.stars + 1, dist: (d.prevBest - d.stars + 1) / d.prevBest });
    if (st && st.count < 3) {
      // ★が1つ足りないときだけ「あと◯で ★3つ」と言える。2つ足りないときは、近いほうで「★2つ」
      if (st.needS > 0 && (st.needOk === 0 || st.needS <= st.needOk)) c.push({ kind: 'starS', n: st.needS, to: st.count + 1, dist: st.needS / n + 0.02 });
      else if (st.needOk > 0) c.push({ kind: 'starOk', n: st.needOk, to: st.count + 1, dist: st.needOk / n + 0.02 });
    }
    // つぎの解放まで：この合戦の星の何割ぶんか（次の1合戦で届きそうなら近い）。ぜんぶ開いたあとは、つぎのレベルまで
    if (d.unlock) c.push({ kind: 'unlock', n: d.unlock.left, k: d.unlock.k, id: d.unlock.id, dist: d.unlock.left / Math.max(1, d.stars) * 0.4 + 0.04 });
    else { lv = S.level(d.total | 0); c.push({ kind: 'level', n: lv.left, to: lv.lv + 1, dist: lv.left / 100 + 0.04 }); }
    if (d.shiro) c.push({ kind: 'kuni', n: 1, dist: 0.1 });
    c.sort(function (a, b) { return a.dist - b.dist; });
    return c.length ? c[0] : null;
  };

  // にげ武将の旗：0 なし / 1 銅 / 2 銀 / 3 金。box = 復習の箱（勝ったあとの箱）、left = なかまになるまで あと何回勝てばよいか（エンジンの review.left・weakAll[].left）。
  // あと1回＝金、あと2回＝銀。相手によって なかまになるまでの回数がちがう（2〜5回）ので、箱の番号では決めない
  S.flag = function (box, left) { return !(box >= 1) ? 0 : left > 0 ? (left <= 1 ? 3 : left === 2 ? 2 : 1) : box >= 5 ? 3 : box >= 3 ? 2 : 1; };

  S.median = function (a) {
    if (!a || !a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
})();
