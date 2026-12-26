'use strict';
/*
 * ランチャー「ほしぞら けいさん」用の進め方：プレイヤーを選ぶ →（初めての人は）ゆびならしを打つ → ホーム。
 *   node tools/playtest/run.js --url http://127.0.0.1:8080/ --persona aoi --player aoi --seconds 60 \
 *        --script tools/playtest/examples/launcher.js [--tour 1] [--then zuba|nobori] [--look 1500]
 *
 *   --tour 1       ホームのあと「せいちょうノート」を開き、全部のタブを順に見て（撮って）もどる
 *   --then zuba    そのあとゲームA（game-zuba）へ入り、残り時間は既定の進め方で遊ぶ（nobori ならゲームB）
 *   --look 1500    各画面を眺める時間（ms）
 *   何も付けなければ、ホームに着いたところで少し眺めて終わる（起動 → ホームの速さ・ゆびならしの確認用）。
 *
 * 既定の進め方（--script なし）との違い：
 *   - プレイヤーを --player（無ければ --persona）で選ぶ。おためしなら --grade 2|5 で学年を選べる
 *   - 起動から「ホームに着くまで」の時間とタップ数を記録に残す（log と session.shot）
 *   - ホームで勝手にゲームへ進まない（既定のボットは、4 秒進まないと見えているボタンを試す）
 *
 * 前提にしているのは docs/spec-launcher.md 4章と launcher/launcher.js の名前：
 *   scene  who / warmup（problem 非 null）/ home / growth / parent
 *   act    player-aoi / player-yuki / player-guest / guest-grade-2 / guest-grade-5 / skip / game-zuba / game-nobori /
 *          growth / switch / back / tab-mite / tab-log / tab-speed / tab-skill / tab-table / tab-drill（記録があるときだけ）/ tab-weak
 * 「おうちの人へ」（parent）は 1.5 秒の長押しで開く。子どもの役のボットは開かない。
 */
module.exports = async ({ page, bot, persona, log, session, timeLeft, playDefault, args }) => {
  const str = (v, d) => (v != null && v !== true && v !== '' ? String(v) : d);
  const personaName = str(args.persona, 'aoi');
  // --player を省いたら、ペルソナの子（aoi_slow → aoi、yuki_slow → yuki。fast などは guest）
  const player = str(args.player, bot.playerOf(personaName));
  const look = args.look != null ? Number(args.look) : 1500;
  const then = str(args.then, null);
  const t0 = Date.now();
  let taps = 0;

  // ---- だれが あそぶ？
  await bot.waitScene(page, ['who', 'home', 'warmup'], 8000);
  let st = await bot.state(page);
  if (st && st.scene === 'who') {
    await session.shot('01-who');
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    if (player === 'guest' && args.grade) { if (await bot.tapAct(page, 'guest-grade-' + args.grade)) taps++; await bot.sleep(300); }
    if (!(await bot.tapAct(page, 'player-' + player, { wait: 3000 }))) throw new Error('player-' + player + ' のボタンが無い');
    taps++;
    st = await bot.waitScene(page, ['warmup', 'home'], 5000);
  }

  // ---- ゆびならし（初めての人だけ）：出た数字をそのまま打つ
  if (st && st.scene === 'warmup') {
    await session.shot('02-warmup');
    const r = await bot.playProblems(page, persona, { until: { ms: Math.min(60000, timeLeft()), scene: 'home' } });
    log(`ゆびならし: ${r.reason}（${r.solved} つ）`);
    if (r.reason !== 'scene') {
      // 打ち切れなかった（放置する子など）：とばす
      await bot.tapAct(page, 'skip');
      taps++;
    }
    st = await bot.waitScene(page, 'home', 6000);
  }
  log(`ホームまで ${Date.now() - t0}ms・メニューのタップ ${taps} 回`);
  await bot.sleep(Math.min(600, timeLeft()));
  await session.shot('03-home');
  await bot.sleep(Math.min(look, timeLeft()));

  // ---- せいちょうノートを見て回る
  if (args.tour && timeLeft() > 4000) {
    if (await bot.tapAct(page, 'growth')) {
      await bot.waitScene(page, 'growth', 4000);
      for (const tab of ['mite', 'log', 'speed', 'skill', 'table', 'drill', 'weak']) {
        if (timeLeft() < 1500) break;
        // 「うでだめし」のタブは、記録が1つも無いあいだは出ない（KG.Growth）
        if (!(await bot.tapAct(page, 'tab-' + tab, { wait: tab === 'drill' ? 300 : 2000 }))) continue;
        await bot.sleep(Math.min(Math.max(500, look), timeLeft()));
        await session.shot('10-note-' + tab);
      }
      await bot.tapAct(page, 'back');
      await bot.waitScene(page, 'home', 4000);
      await bot.sleep(Math.min(500, timeLeft()));
    }
  }

  // ---- ゲームへ
  if (then && timeLeft() > 3000) {
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    if (await bot.tapAct(page, 'game-' + then)) {
      log('ゲームへ: ' + then);
      await bot.sleep(1200);
      await playDefault();
    } else log('game-' + then + ' のボタンが無い');
    return;
  }
  // ホームで終わる：残りは何もしない（既定のボットに任せると、見えているボタンを押してゲームへ行ってしまう）
  await bot.sleep(Math.min(1000, timeLeft()));
};
