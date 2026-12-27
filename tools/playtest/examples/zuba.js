'use strict';
/*
 * ゲームA「ズバッと！ほしがえし」（zuba/）の進め方。
 *   node tools/playtest/run.js --url http://127.0.0.1:8080/zuba/ --persona aoi --player aoi --seconds 200 --video \
 *        --script tools/playtest/examples/zuba.js [--look 3500] [--map-every 2] [--visit flags,dress]
 *
 * 画面の流れ（zuba/index.html の頭のコメントも見る）：
 *   タイトル（start）→ はじめての子は そのまま最初の合戦／2回目からは 地図（home）→「しゅつじん！」（battle）→ 合戦（play）→ 結果（result）
 *   結果の大きいボタン（指のあるテンキーの位置）：ふだんは retry（「つぎへ！」「もう1回！」「おいかける！」）。
 *   国を取った合戦（城に はじめて勝った）のあとだけ、大きいボタンが map（「ちずを みる！」）に入れかわり、retry は小さいボタンになる。
 *   小さいボタン：map（「ちずへ」）・again（「おなじ かっせん」。つぎへ進めるときだけ出る）
 *
 * 既定の進め方（--script なし）との違い：
 *   - 結果の画面を子どもが眺める時間（--look ms。既定 3500）だけ待ってから、大きいボタンを押す（＝子どもが押すボタン。
 *     国を取ったあとは地図へ行き、塗りかわる所を見てから「しゅつじん！」）。既定のボットは いつも retry を押すので、地図を通らない
 *   - --map-every N：N 回に 1 回は、結果から「ちずへ」（map）で地図にもどってから次の合戦へ進む
 *   - --visit flags,dress：地図に来たとき、旗ちょう（flags）・きがえ（dress）を1回ずつ のぞいて、もどる（back）
 *   - 画面を撮る：shots/result-N.jpg（出た直後）・result-N-after.jpg（押す直前）・home-N.jpg（地図に来て 0.9 秒後）・
 *     home-N-after.jpg（押す直前）・title.jpg・flags.jpg・dress.jpg
 *
 * 確かめてある名前：
 *   scene  title / home / flags / dress / play / pause / result
 *   act    start / battle / retry / again / map / pause / resume / quit（合戦をやめて地図へ。ここでは押さない）/
 *          back（旗ちょう・きがえ → 地図。地図とタイトルでは ランチャーへ戻るので、押さない）/ kuni / stage / flags / dress / wear /
 *          lap（2しゅうめ から：前の しゅう の地図を見る。押さない）/ next（つぎの しゅう が始まる場面の「うけて たつ！」）
 * 2しゅうめ のステージは kusa1_2 のように「_しゅう」が付く（?stage=kusa1_2 でも開ける）。8国を取り終えた保存は tools/seed-profile.js --days 8 以上で作れる。
 * 結果のボタンは、出てすぐは押せない（0.5秒。国とり・自己ベスト・おうかん・なかま・全問正解・開いたものがある回は 0.9秒。0.4秒より短い間でたたき続けている間は、
 * 指が 0.75秒 止まるまで。長くても 5秒）。--look を 1000 より短くすると、押しても反応しないことがある（不具合ではない）。
 * 合戦は5幕（① 先陣 → ② 一騎打ち → ③ 流星タイム → ④ 大乱戦 → ⑤ 総大将）。草原の とりで2つ（kusa1・kusa2）だけ ④ の無い短い合戦。
 * 長さの目安：あおい役・ゆき役で 105〜135 秒（短い合戦は 75〜105 秒）、ゆっくりな子の役で 170 秒まで。
 * 1回の実行は 215 秒まで（slot.sh の決まり）なので、何合戦も続けて見るときは --profile-dir で保存を持ち越して、何回かに分ける。
 * 「次の日」は --day-offset 1（タイトルに「きのうの つづき」と「きょう もどってくる：n人」が出る）。
 * ステージを固定するなら URL に ?stage=kusa3 など（zuba/stages.js。地図を通らず、タイトル → その合戦 → 結果 → もう1回）。
 * 進み具合はゲームのイベントで分かる：battle { n, stage } / result { stage, stars, star3, best, perfect, quick, head（いちばん大きく出したこと）, sub, grew, wait（つぎの解放まで あと何合戦）, lv, took, unlock, daily, next, total } /
 *   kuni { id } / unlock { n, lv } / lap { lap }・lapshow（つぎの しゅう）/ danger・pushback（あぶない → おしかえした）/ crown（おうかんの線を こえた）/ odai / unstick（分数の行き止まりを消した）/ boss { state: in|turn|stun|todome|down } / rush / melee / nige / shrink { a, b }（同じ式の まえ → いま）/
 *   idle { power }（考えている間の「ため」）/ retype（分数の打ち直し）/ quit { stars }。stats.phase は van / duel / rush / melee / gen / fin。
 * 名前が合わなくなると、同じ所で 0.3 秒おきに空回りして時間切れになる（summary.txt の「押したボタン」と「場面ごとの時間」で分かる）。
 */
module.exports = async ({ page, bot, persona, log, session, timeLeft, args }) => {
  const look = args.look != null ? Number(args.look) : 3500;
  const mapEvery = Number(args.mapEvery || 0);
  const visit = String(args.visit || '').split(',').filter(Boolean);
  let battles = 0, homes = 0, titleShot = false;
  const lapShow = () => page.evaluate(() => { const el = document.getElementById('lapShow'); return !!el && el.classList.contains('zb-on'); });
  const bigAct = () => page.evaluate(() => { const el = document.getElementById('retry'); return el ? el.getAttribute('data-kg-act') : 'retry'; });
  while (timeLeft() > 500) {
    const st = await bot.state(page);
    const scene = st ? st.scene : null;
    if (st && st.problem && st.accepting) {
      // 合戦：結果の画面になるまで解く
      const r = await bot.playProblems(page, persona, { until: { ms: timeLeft(), scene: 'result' } });
      log(`合戦 ${battles + 1}: ${r.reason}（${r.solved} 問）`);
      if (r.reason === 'stalled') await bot.tapAct(page, r.acts[0]);        // 合戦の途中で止まって、押せるボタンが出ている
      if (r.reason === 'stuck') await bot.sleep(Math.min(2000, timeLeft()));  // 進めない問題：入れ替わるのを待つ
      continue;
    }
    if (scene === 'result') {
      battles++;
      await session.shot(`result-${battles}`);
      await bot.sleep(Math.min(look, timeLeft()));
      if (timeLeft() < 300) break;
      await session.shot(`result-${battles}-after`);
      // 子どもは大きいボタンを押す（国を取ったあとは「ちずを みる！」）。--map-every の回は「ちずへ」
      const big = await bigAct();
      const viaMap = big === 'map' || (mapEvery > 0 && battles % mapEvery === 0);
      log(`結果 ${battles}: ${viaMap ? 'ちずへ' : 'つぎの合戦へ'}（大きいボタン＝${big}）`);
      if (!(await bot.tapAct(page, viaMap ? 'map' : 'retry'))) await bot.tapAct(page, viaMap ? 'retry' : 'map');
      await bot.sleep(300);
      continue;
    }
    if (scene === 'home') {
      // 8つの国を取り終えたあと：つぎの しゅう が始まる場面（地図の上に重なる。ボタンは約 4.6 秒後に出る）。見てから「うけて たつ！」を押す
      if (await lapShow()) {
        await bot.sleep(Math.min(1500, timeLeft()));
        await session.shot(`lap-${homes}-a`);
        await bot.sleep(Math.min(4600, timeLeft()));
        await session.shot(`lap-${homes}-b`);
        if (await bot.tapAct(page, 'next', { wait: 3000 })) log('つぎの しゅう へ');
        await bot.sleep(Math.min(900, timeLeft()));
      }
      homes++;
      await bot.sleep(Math.min(900, timeLeft()));
      await session.shot(`home-${homes}`);
      // 地図を見る時間（国とりの塗りかわりは 3 秒ほど）
      await bot.sleep(Math.min(Math.max(persona.menuDelay(), 2600), timeLeft()));
      for (const v of visit.splice(0, visit.length)) {
        if (timeLeft() < 4000 || !(await bot.tapAct(page, v))) continue;
        await bot.sleep(Math.min(1500, timeLeft()));
        await session.shot(v);
        await bot.tapAct(page, 'back');
        await bot.sleep(Math.min(600, timeLeft()));
      }
      if (timeLeft() < 300) break;
      if (await lapShow()) continue;                      // 8つめの国の塗りかわりを見ているうちに、場面が始まった
      await session.shot(`home-${homes}-after`);
      if (!(await bot.tapAct(page, 'battle'))) await bot.sleep(300);
      await bot.sleep(300);
      continue;
    }
    if (scene === 'flags' || scene === 'dress') {       // のぞいたまま残っていたら、もどる
      if (!(await bot.tapAct(page, 'back'))) await bot.sleep(300);
      continue;
    }
    // タイトル・一時停止：子どもがボタンを見つけて押す
    if (scene === 'title' && !titleShot) { titleShot = true; await bot.sleep(Math.min(600, timeLeft())); await session.shot('title'); }
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    let pressed = false;
    for (const name of ['resume', 'start']) {
      if (await bot.tapAct(page, name)) { pressed = true; break; }
    }
    if (!pressed) await bot.sleep(300);
  }
  log(`合戦 ${battles} 回・地図 ${homes} 回`);
};
