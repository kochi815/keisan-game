'use strict';
/*
 * ゲーム別の進め方スクリプトの見本（dev/stub-game.html 用）。
 *   node tools/playtest/run.js --url http://127.0.0.1:8103/dev/stub-game.html --seconds 40 --script tools/playtest/examples/stub-nav.js
 *
 * 受け取るもの：
 *   page      Playwright の Page（ボタンは bot.tapAct で押す。page.evaluate でゲームの関数を呼ばない）
 *   bot       tools/playtest/bot.js
 *   persona   --persona で選んだ子
 *   log(msg)  進行の記録（summary には出ない。run.json の log に残る）
 *   session   撮影（session.shot）や異常の記録（session.anomaly）
 *   timeLeft()     残り時間（ms）
 *   playDefault()  残り時間いっぱい、既定の進め方で遊ぶ
 */
module.exports = async ({ page, bot, persona, log, session, timeLeft, playDefault }) => {
  await bot.waitScene(page, 'title', 5000);
  await session.shot('01-title');
  await bot.sleep(persona.menuDelay());
  await bot.tapAct(page, 'start');

  // 3問解いたら、いったん「ひとやすみ」を押してみる
  const r = await bot.playProblems(page, persona, { until: { problems: 3, ms: Math.min(25000, timeLeft()) } });
  log(`最初の区切り: ${r.reason}（${r.solved} 問）`);
  if (r.reason === 'problems' && await bot.tapAct(page, 'pause')) {
    await bot.waitScene(page, 'pause', 3000);
    await session.shot('02-pause');
    await bot.sleep(1200);
    await bot.tapAct(page, 'continue');
  }

  // あとは既定の進め方に任せる
  await playDefault();
};
