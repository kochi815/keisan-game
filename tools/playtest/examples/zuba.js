'use strict';
/*
 * ゲームA「ズバッと！ほしがえし」（zuba/）の進め方。
 *   node tools/playtest/run.js --url http://127.0.0.1:8080/zuba/ --persona aoi --player aoi --seconds 100 --video \
 *        --script tools/playtest/examples/zuba.js [--look 3500] [--map-every 3]
 *
 * 既定の進め方（--script なし）との違い：
 *   - 結果の画面を子どもが眺める時間（--look ms。既定 3500）だけ待ってから「もう1回！」を押す。
 *     既定のボットは 1〜2 秒で押すので、結果の画面の演出（星のカウントアップ）を見るには短い
 *   - 結果の画面を、出た直後と押す直前の 2 回撮る（shots/result-N.jpg, result-N-after.jpg）
 *   - --map-every N で、N 回に 1 回は「ちずへ」（map）から次の合戦へ進む（map がまだ無い間は retry を押す）
 *
 * いまのゲーム（核の試作：タイトル → 合戦 → 結果）で確かめてある名前：
 *   scene  title / play / pause / result
 *   act    start（タイトル） / retry（結果の「もう1回！」） / pause / resume / quit（一時停止の「やめる」。ここでは押さない）
 * 1合戦は あおい役で 80 秒前後、ゆき役で 110 秒前後。結果の画面まで見るなら --seconds は 100 / 130 以上にする。
 * home / map / battle は、地図と本陣が出来たときのために残してある（無ければ何も起きない）。
 * 名前が合わなくなると、同じ所で 0.3 秒おきに空回りして時間切れになる
 * （summary.txt の「押したボタン」と「場面ごとの時間」で分かる）。
 * dev/stub-game.html（title / play / result、start / retry）でも動くので、ボットの動作確認に使える。
 */
module.exports = async ({ page, bot, persona, log, session, timeLeft, args }) => {
  const look = args.look != null ? Number(args.look) : 3500;
  const mapEvery = Number(args.mapEvery || 0);
  let battles = 0;
  while (timeLeft() > 500) {
    const st = await bot.state(page);
    if (st && st.problem && st.accepting) {
      // 合戦：結果の画面になるまで解く
      const r = await bot.playProblems(page, persona, { until: { ms: timeLeft(), scene: 'result' } });
      log(`合戦 ${battles + 1}: ${r.reason}（${r.solved} 問）`);
      if (r.reason === 'stalled') await bot.tapAct(page, r.acts[0]);        // 合戦の途中で止まって、押せるボタンが出ている
      if (r.reason === 'stuck') await bot.sleep(Math.min(2000, timeLeft()));  // 進めない問題：入れ替わるのを待つ
      continue;
    }
    if (st && st.scene === 'result') {
      battles++;
      await session.shot(`result-${battles}`);
      await bot.sleep(Math.min(look, timeLeft()));
      if (timeLeft() < 300) break;
      await session.shot(`result-${battles}-after`);
      const viaMap = mapEvery > 0 && battles % mapEvery === 0;
      if (!(viaMap && await bot.tapAct(page, 'map'))) await bot.tapAct(page, 'retry');
      await bot.sleep(300);
      continue;
    }
    // タイトル・ホーム・地図・一時停止：子どもがボタンを見つけて押す
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    let pressed = false;
    for (const name of ['resume', 'battle', 'start']) {
      if (await bot.tapAct(page, name)) { pressed = true; break; }
    }
    if (!pressed) await bot.sleep(300);
  }
  log(`合戦 ${battles} 回`);
};
