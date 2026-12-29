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

  // 連続正解 → いきおい（0〜4）。weapon = 武器（大ふで は いきおいが早くたまる：tune.weapon）、gk = 学年の鍵（2 | 5）
  function steps(weapon, gk) { var w = Tune.weapon[weapon]; return ((w && w.ikioi) || Tune.ikioiAt)[gk] || Tune.ikioiAt[2]; }
  S.ikioiLevel = function (streak, weapon, gk) {
    var lv = 0, a = steps(weapon, gk);
    while (lv < a.length && streak >= a[lv]) lv++;
    return lv;
  };
  // いきおいが lv のとき、連続正解は少なくともいくつか（1段さがったあとの数え直し用）
  S.streakAt = function (lv, weapon, gk) { return lv > 0 ? steps(weapon, gk)[lv - 1] : 0; };

  // 1問の正解で倒す数（＝かえした星）。
  // o = { w: par().w, rank: 'S'|'A'|'B'|null, ikioi: 0〜4, revealed, rush: 流星タイム中か, rushStep: 流星タイムの何発目か（0〜）,
  //       comboStep: 総大将の連撃の何発目か（0〜。「じっくり」は連撃の次の段。無ければ null）,
  //       first: 合戦の1問目か, loose: 生まれて初めての合戦か, weapon: 武器, boss: 武将・総大将が相手か（武器の得意な相手だと、少し多い）}
  S.kill = function (o) {
    if (o.revealed) return Tune.killRevealed;
    // 生まれて初めての合戦は、目安がまだゆるく S が出やすい。速さの倍率を一定にして、1合戦目だけ高く出ないようにする
    var sp = o.loose ? Tune.looseMul : o.rank ? Tune.speedMul[o.rank] : 1;
    var n = Tune.killBase * clamp(o.w || 1, 0.6, 3) * sp * Tune.ikioiMul[clamp(o.ikioi | 0, 0, 4)];
    if (o.rush) n = clamp(n * Tune.rushMul * (1 + Tune.rushStep * (o.rushStep | 0)), Tune.killRush[0], Tune.killRush[1]);   // 流星は1発ごとに大きく
    if (o.comboStep != null) n *= 1 + Tune.comboStep * o.comboStep;       // 連撃は1発ごとに大きく
    var wp = Tune.weapon[o.weapon];
    if (wp && !o.rush) n *= (o.boss ? wp.boss : wp.horde) || 1;            // 得意な相手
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

  // スタンプの言葉と絵。言葉は出題エンジンの word だけで決める（docs/spec-final.md 3章）。run = れんぞく正解の数・i = この合戦の何問目か（ふつうの正解の言いかえに使う）
  //   best・again・kin・fixed・hint・deep は、いつでも その言葉。ふつうの正解（ok・fast）と swift は、れんぞくの節目（5・10・15・20・25…）なら「10れんぞく！」
  // 戻り値 { key: text.js の鍵, n: 言葉に入れる数（無ければ 0）, style: 絵の種類, fancy: 節目か }
  //   kiwa（極。rep.speed 3：その子の さいきんの中で いちばん速い 3〜8%）は いつでも。copy（答えを写した）は「つぎは じぶんで！」と小さく。fast（少し速い）は 字の色だけ
  var W_STYLE = { kiwa: 'stampK', copy: 'stampB', best: 'stampS3', swift: 'stampS', fast: 'stampF', again: 'stampG', kin: 'stampG', fixed: 'stampG', hint: 'stampG', deep: 'stampG' };
  var OK_WORDS = 4;
  S.stamp = function (word, run, i) {
    var mile = run >= 5 && run % 5 === 0;
    if (mile && (word === 'ok' || word === 'fast' || word === 'swift')) return { key: 'run', n: run, style: run >= 25 ? 'stampS3' : run % 10 === 0 ? 'stampS2' : 'stampA2', fancy: run % 10 === 0 || run === 25 };
    if (word === 'ok') return { key: 'w_ok' + (i | 0) % OK_WORDS, n: 0, style: 'stampB', fancy: false };
    return { key: 'w_' + word, n: 0, style: word === 'swift' && run % 2 ? 'stampS2' : W_STYLE[word] || 'stampB', fancy: word === 'best' || word === 'kiwa' };
  };

  // 合戦の★3つ（正確さだけ。速さと量は おうかん。docs/spec-final3.md 3.1）：★1 とりでを取った ／ ★2 点（一発 1・自分で直した 0.5・写した 0）が 88% 以上か、まちがい1つまで ／
  //   ★3 まちがいなし（star3One 問以上なら 1つまで）。問題の少ない ゆっくりな子にも、同じ「1つ」で決まる。
  // d = { n: 解いた数, ok: はじめの1回で正解した数, own: 自分で解けた数（直したものも入る。省くと ok）, won: とりでを取ったか }。
  // needOk = つぎの★まで あと何問 一発で解ければ よかったか（★3なら 0）。next / may = つぎの★の数と、★3は まちがいが いくつまで だったか
  S.stars3 = function (d) {
    var n = Math.max(1, d.n | 0), ok = d.ok | 0, own = Math.max(ok, d.own == null ? ok : d.own | 0), miss = n - ok, pts = ok + (own - ok) * Tune.half, may = n >= Tune.star3One ? 1 : 0, line = Tune.star2Rate * n - 1e-9;
    var c = d.won === false ? 0 : miss <= may ? 3 : miss <= 1 || pts >= line ? 2 : 1, need = 0, copy = n - own;
    if (c === 2) need = miss - may;
    else if (c < 2) while (pts < line && need < miss - 1) { need++; pts += copy-- > 0 ? 1 : 1 - Tune.half; }      // 写した問題が一発に かわると 1点、直した問題なら 0.5点
    return { count: c, gold: c === 3 && ok >= n, needOk: c === 3 ? 0 : Math.max(1, need), next: c === 3 || c === 0 ? 0 : c + 1, may: may };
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

  // 結果の画面の「あと少し」を1つだけ選ぶ：本当に近い（tune.nearK まで。おうかんは線の85%から＝tune.nearCrown）もののうち、いちばん近いもの。遠いものは言わない
  // （「あと 2079」が毎回出ると、足りない話ばかりになる。遠い日は、結果の画面が自分の伸びのほうを見せる）。つぎに開くものは、下の丸ポチが言う
  // d = { stars, prevBest（同じ形の合戦の今までの自己ベスト。無ければ 0）, crown: おうかんの線（こえれば もらえる。まだ無ければ 0）, crowned: もらったか,
  //       star: stars3 の戻り値, n: 解いた数, shiro: つぎの合戦が城で、勝てば国を取れるか }
  // 戻り値 { kind: 'crown'|'best'|'starOk'|'kuni', n, to }（何も無ければ null）。距離は「あと何割か」でそろえて比べる
  S.near = function (d) {
    var c = [], st = d.star, n = Math.max(1, d.n | 0), line = d.crown > 0 && !d.crowned ? d.crown : d.crown > 0 ? 0 : d.prevBest;
    if (line > 0 && d.stars <= line) c.push({ kind: d.crown > 0 ? 'crown' : 'best', n: line - d.stars + 1, dist: (line - d.stars + 1) / line });
    if (st && st.count > 0 && st.count < 3) c.push({ kind: 'starOk', n: st.needOk, to: st.count + 1, dist: st.needOk / n });
    if (d.shiro) c.push({ kind: 'kuni', n: 1, dist: 0.1 });
    c = c.filter(function (x) { return x.dist <= (x.kind === 'crown' ? Tune.nearCrown : Tune.nearK); }).sort(function (x, y) { return (x.kind === 'starOk' ? 1 : 0) - (y.kind === 'starOk' ? 1 : 0) || x.dist - y.dist; });      // ★の条件は いつも★の下に書いてあるので、おうかん・自己ベストが先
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
