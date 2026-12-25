'use strict';
/*
 * ゲームB「ほしのぼり」用の進め方。
 *   node tools/playtest/run.js --url http://127.0.0.1:8080/nobori/ --persona yuki --player yuki --minutes 3 --video \
 *        --script tools/playtest/examples/nobori.js [--look 3500] [--drill-every 3]
 *
 * 既定の進め方（--script なし）との違い：
 *   このゲームは、結果の画面に次の回の1問目がもう出ている。既定のボットは問題が出ていれば解くので、結果を1秒も見ずに
 *   次の回を始めてしまう。この進め方は、結果の画面を --look ms（既定 3500）だけ眺めてから答える。
 *   結果の画面は、出た直後（ラストジャンプ中）と答える直前（結果のカードが出ている）の 2 回撮る。
 *   --drill-every N で、N 回に 1 回は結果の画面から「タイムアタック」（drills → 最初の drill-…）を1種目やる。
 *
 * 核の試作（nobori/）で確かめた名前：
 *   scene  title / ready / play / pause / result（ready・result では problem が非 null。result はラストジャンプの間だけ打てない）
 *   act    start / pause / resume / quit / chara
 *   1プレイは時計 60 秒＋ふみきり星で止まっている時間（合計 24 秒をこえたら、その回はもう出ない）＋延長フライト（最大 8 問）で、
 *   実時間は 75〜110 秒。ふみきり星は着地しない（とんでいる間に星がむかえに来る）ので、land は雲に下りたときだけ出る。
 *   1回の実行（4分以内）に入るのは 1〜2 プレイ。回をまたいで測るときは --profile-dir で同じプロフィールを使う。
 * まだ無いもの（次の段階）：drills / drill / back（タイムアタック）。--drill-every を付けても、ボタンが無ければ何もしない。
 * dev/stub-game.html?flow=nobori（title / ready / play / result）でも動くので、ボットの動作確認に使える。
 */
module.exports = async ({ page, bot, persona, log, session, timeLeft, args }) => {
  const look = args.look != null ? Number(args.look) : 3500;
  const drillEvery = Number(args.drillEvery || 0);
  let flights = 0;

  // 結果の画面を出てから、次に結果の画面になるまで解く（呼んだ時点で結果の画面にいてもよい）
  async function flyUntilResult() {
    let left = false;
    return bot.playProblems(page, persona, {
      until: { ms: timeLeft(), fn: (st) => { if (st && st.scene !== 'result') left = true; return left && !!st && st.scene === 'result'; } },
    });
  }

  let looked = false;   // いまの結果の画面を、もう眺めたか
  while (timeLeft() > 500) {
    const st = await bot.state(page);
    const scene = st ? st.scene : null;
    if (scene === 'result' && !looked) {
      looked = true;
      flights++;
      await session.shot(`result-${flights}`);
      await bot.sleep(Math.min(look, timeLeft()));
      if (timeLeft() < 300) break;
      await session.shot(`result-${flights}-after`);
      if (drillEvery > 0 && flights % drillEvery === 0 && await bot.tapAct(page, 'drills')) {
        // タイムアタック：最初の種目を1回。終わったら（drill の場面を出たら）もどる
        await bot.sleep(persona.menuDelay());
        const d = (await bot.visibleActs(page)).find((a) => /^drill-/.test(a.name));
        if (d && await bot.tapAct(page, d.name)) {
          const r = await bot.playProblems(page, persona, { until: { ms: timeLeft(), fn: (s) => !!s && s.scene !== 'drill' && s.scene !== 'drills' } });
          log(`タイムアタック ${d.name}: ${r.reason}`);
          await session.shot(`drill-${flights}`);
        }
        await bot.sleep(Math.min(1500, timeLeft()));
        await bot.tapAct(page, 'back');
      }
      continue;
    }
    if (st && st.problem && st.accepting) {
      const r = await flyUntilResult();
      looked = false;
      log(`${flights + 1} 回目: ${r.reason}（${r.solved} 問）`);
      if (r.reason === 'stalled') await bot.tapAct(page, r.acts[0]);
      if (r.reason === 'stuck') await bot.sleep(Math.min(2000, timeLeft()));
      continue;
    }
    if (st && st.problem) { await bot.sleep(50); continue; }   // 問題は出ているが、まだ打てない（演出中）
    // タイトル・一時停止・行き止まり
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    let pressed = false;
    for (const name of ['resume', 'start', 'back']) {
      if (await bot.tapAct(page, name)) { pressed = true; break; }
    }
    if (!pressed) await bot.sleep(300);
  }
  log(`${flights} 回とんだ`);
};
