'use strict';
/*
 * ゲームB「ほしのぼり」用の進め方。
 *   node tools/playtest/run.js --url http://127.0.0.1:8080/nobori/ --persona yuki --player yuki --minutes 3 --video \
 *        --script tools/playtest/examples/nobori.js [--look 3500] [--drill-every 3] [--drill kuku_7] [--drill-again] [--peek zukan,chara] [--toku pi] [--naoshi 1] [--pick neko] [--poke 1]
 *
 * 既定の進め方（--script なし）との違い：
 *   このゲームは、結果の画面に次の回の1問目がもう出ている。既定のボットは問題が出ていれば解くので、結果を1秒も見ずに
 *   次の回を始めてしまう。この進め方は、結果の画面を --look ms（既定 3500）だけ眺めてから答える。
 *   結果の画面は、出た直後（ラストジャンプ中）と答える直前（結果のカードが出ている）の 2 回撮る。
 *
 *   タイムアタック：--drill-every N（既定 3。0 で入らない）。その子の通算のプレイ回数（stats.flights）が N の倍数になった回の
 *   結果の画面から、drills →（--drill で名前を指定しなければ「おすすめ」の種目。stats.rec）→ 全問 → 結果を眺める → back → back。
 *   通算で数えるので、--profile-dir で回をまたいでも「数プレイに1回」になる（入口は通算 2 プレイ目から出る。無ければ何もしない）。
 *   --drill-again を付けると、結果の画面でもう1回（同じ種目）やる。残り時間が 45 秒を切っていたら、タイムアタックには入らない。
 *   2回目からの結果・待機では、入口のボタンが金色の「さそい」（種目の名前と あと何秒）になることがある。押すと一覧をとばして その種目へ行く。
 *   --peek zukan,chara で、1回目の結果のあとに その入口をのぞく（開く → 撮る → back。chara は「ずかん」の中の見出し）。
 *   --naoshi 0〜1（既定 0）で、まちがいのあった回の結果の画面から「なおす」を押す割合（まちがえた問題を1問ずつ解き直す。shared/naoshi.js）。
 *   はじめての子には、タイトルに「だれと とぶ？」（4人の絵）が出る。start を押すと1人め。--pick neko|hoshi|hikouki|rocket… で選ぶ子を決める。
 *   --poke 1 で、結果の画面を眺める間に、キャラクターを1回 つつく（events の pokechara）。
 *   --toku kuku|borrow|carry|div（小2）／pi|frac|ratio|inv|trick（小5）で、はじめの待機の画面（まだ選べなければ、選べるようになった結果の画面）で「とっくん」を選ぶ
 *     （時計なし 15 問。小5は はじめから選べる）。ランチャーからと同じ入り方は、URL に ?go=toku:pi ／ ?go=ta を付ける。
 *   道を決めて見るときは URL に ?way=okashi|umi|yuki|mori|yoru|uchuu|machi を付ける（その1回目から。2回目の結果からは、ふつうに選ばれる）。
 *
 * ゲーム（nobori/）で確かめた名前：
 *   scene  title / ready / play / pause / result（ready・result では problem が非 null。result はラストジャンプの間だけ打てない）/
 *          naoshi（なおし。結果の画面の「なおす」から。problem は まちがえた問題）
 *          toku（とっくんを選ぶ画面）/ drills（種目の一覧）/ zukan（図鑑・たび）/ chara（キャラクター） … problem は null
 *          drill（「よーい」の1問が出ている → 答えた瞬間から計る。stats.drill.running）/
 *          drillend（結果。ゴールの 0.85 秒後に、カードといっしょに「よーい」の1問が出る。ゴールから 1.7 秒は打てない。たたき続けると 3.3 秒まで延びる）
 *   act    start / pause / resume / quit（タイトルの左上・一時停止・下の入口）/ toku / drills / zukan（下の入口。通算のプレイ回数で1つずつ出る）/
 *          chara（図鑑の中の見出し）/ toku-<組の id>（toku-auto で おまかせ）/ new-chara・new-zukan（結果の知らせ。押すと その場所へ）/ naoshi（結果の「なおす」）・naoshi-quit /
 *          pick-<キャラクターの id>（はじめの「だれと とぶ？」。1人めは start）/
 *          back（入口の先の画面・タイムアタックから1つもどる）/ drill-<種目の id> / chara-<キャラクターの id>
 *          hint（ヒントのボタン。KG.Help）/ erase（分数の答えのわく）/ way（つぎの道を順に替える。待機・結果の左下）
 *   1プレイは時計 60 秒＋重い問題（星に乗っている間）で止まっている時間＋延長フライト（まちがえるまで。30 問で特別な終わり）で、実時間は 85〜140 秒。
 *   1回の実行（4分以内）に入るのは 2 プレイまで。回をまたいで測るときは --profile-dir で同じプロフィールを使う
 *   （むかしの自分・メダルは 2 回目から、基準高度は 4 回目から。「きのうの じぶん」は --day-offset で日をまたぐと出る）。
 *   タイムアタックは 9〜36 問（小2の「九九 ぜんぶ」・小5の「九九・わり算 ぜんぶ」は 36 問で 1〜3 分かかる）。
 *   events launch{ghost,ref,way,mode,toku} / problem{kind,star,linked,heavy,timed} / correct{rank,word,sec,help,gain,steps,w,star,linked} / airjump / spring / stepjump（重い問題を決めた）/
 *          land / miss / help{level,by} / tell / erase / slip{m,n}（ずり落ちた。自分で直せば もどる）/ crumble（雲が しずみきった）/ close（ギリギリ セーフ）/
 *          hazard{kind,ms} / dodge / hazardpass（よけるもの）/ ropepass（自己ベストの高さをこえた）/ streak{n,stage}（10・25・50 れんぞく）/
 *          gear{gear,up,why} / fever / feverend{why,gain} / zone{zone,way}（空の段）/ sky{id}（空の絵）/ found{id}（なかまに はじめて会った）/ way{id}（道を選んだ）/
 *          rush{phase:'spurt'|'over'} / pass{last}・passmini（むかしの自分を追いぬいた）/ star{id,gold} / dashend{hit,clean} / final{why}（さいごの1問）/ perfect{plus}（全問正解の +20%）/
 *          bounce・ignored（捨てたキー）/ poke / halfrun{alt,n,total}（途中でやめた回を累計に足した）/ pick{id}・pokechara{id}（選んだ・つついた）/ naoshiopen{n}・naoshi{asked,solved,all,quit}・naoshidone{solved,plus,alt,newBest}（なおし）/ toku{id}（とっくんを選んだ）/
 *          finisher{why:'final'|'timeout'|'clear'|'toku',jump} / polish / medal / rankup / celebrate / toast{kind} /
 *          result{alt,n,ok,miss,own,copy,overN,overBest,why,perfect,plus,way,tier,met,mode,toku,stoppedMs,helpMs,slips,closes,dodges,words,flow（出題の数え方。linked・fresh＝くさり）,ghost,medal,zone,newBest,…}/
 *          drill{id,n,best} / drillstart / correct{kind:'drill',i,t,diff} / floor / half / spurt{kind:'drill'} / pass{kind:'drill'} / drillend{id,ms,n,misses,reveals,medal,best,prevBest} / drillabort{why}
 *          （タイムアタックでは result イベントは出ない。プレイの数え方は変わらない）
 *   stats  score(=alt) / gear / timeLeft（とっくんでは null）/ clockStopped / overtime / overN / chainLen / air / gear5Sec / zone（空の絵の id）/ way / mode / ghost / flights（通算のプレイ回数）/
 *          rec（drills の画面で、おすすめの種目の id）/ drill{id,i,n,running,ms,misses,runs}（タイムアタックの間）
 * dev/stub-game.html?flow=nobori（title / ready / play / result）でも動くので、ボットの動作確認に使える。
 */
module.exports = async ({ page, bot, persona, log, session, timeLeft, args }) => {
  const look = args.look != null ? Number(args.look) : 3500;
  const drillEvery = args.drillEvery != null ? Number(args.drillEvery) : 3;
  const peek = args.peek && args.peek !== true ? String(args.peek).split(',').filter(Boolean) : [];
  const naoshi = args.naoshi != null ? (args.naoshi === true ? 1 : Number(args.naoshi)) : 0;
  let flights = 0, toku = args.toku && args.toku !== true ? String(args.toku) : '';

  // とっくんを選ぶ：toku → toku-<id>（選ぶと、すぐ もとの画面へもどる）
  async function pickToku() {
    if (!toku || !(await bot.tapAct(page, 'toku'))) return;
    await bot.sleep(Math.min(persona.menuDelay() + 500, timeLeft()));
    await session.shot('sheet-toku');
    if (await bot.tapAct(page, 'toku-' + toku)) { log(`とっくん: ${toku}`); toku = ''; }
    else await bot.tapAct(page, 'back');
    await bot.sleep(Math.min(600, timeLeft()));
  }

  // 結果の画面を出てから、次に結果の画面になるまで解く（呼んだ時点で結果の画面にいてもよい）
  async function flyUntilResult() {
    let left = false;
    return bot.playProblems(page, persona, {
      until: { ms: timeLeft(), fn: (st) => { if (st && st.scene !== 'result') left = true; return left && !!st && st.scene === 'result'; } },
    });
  }

  // タイムアタックを1種目：drills → 種目 →（よーいの1問に答えると計りはじめる）→ 全問 → 結果を眺める → もとの画面へ
  async function timeAttack(tag) {
    if (!(await bot.tapAct(page, 'drills'))) return false;
    await bot.sleep(Math.min(persona.menuDelay() + 600, timeLeft()));
    // 入口のボタンが金色（さそい）のときは、種目の一覧をとばして その種目へまっすぐ行く。--drill で名前を指定したときは、一覧へもどる
    const direct = await bot.state(page);
    const invited = !!direct && direct.scene === 'drill';
    if (invited && args.drill && args.drill !== true) { await bot.tapAct(page, 'back'); await bot.sleep(Math.min(700, timeLeft())); }
    await session.shot(`drills-${tag}`);
    const st = await bot.state(page);
    const list = (await bot.visibleActs(page)).filter((a) => /^drill-/.test(a.name)).map((a) => a.name);
    const want = args.drill && args.drill !== true ? 'drill-' + args.drill : st && st.stats && st.stats.rec ? 'drill-' + st.stats.rec : null;
    const go = invited && !(args.drill && args.drill !== true);
    const pick = go ? 'drill-' + (direct.stats.drill ? direct.stats.drill.id : '?') + '（さそい）' : list.indexOf(want) >= 0 ? want : list[0];
    if (go || (pick && await bot.tapAct(page, pick))) {
      const rounds = args.drillAgain ? 2 : 1;
      for (let k = 0; k < rounds && timeLeft() > 8000; k++) {
        let ran = false;
        const r = await bot.playProblems(page, persona, {
          until: { ms: timeLeft(), fn: (s) => { if (s && s.stats && s.stats.drill && s.stats.drill.running) ran = true; return ran && !!s && s.scene !== 'drill'; } },
        });
        const end = await bot.state(page);
        log(`タイムアタック ${pick}${k ? '（もう1回）' : ''}: ${r.reason}（${r.solved} 問）${end && end.stats && end.stats.drill ? ' ' + (end.stats.drill.ms / 1000).toFixed(2) + ' 秒' : ''}`);
        if (!end || end.scene !== 'drillend') break;
        await bot.sleep(Math.min(1300, timeLeft()));          // ゴールの瞬間 → 結果のカード
        await session.shot(`drillend-${tag}${k ? '-again' : ''}`);
        await bot.sleep(Math.min(look, timeLeft()));
      }
      await bot.tapAct(page, 'back');                           // 種目の一覧へ
      await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    }
    await bot.tapAct(page, 'back');                             // もとの画面（結果・待機）へ
    await bot.sleep(Math.min(500, timeLeft()));
    return true;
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
      if (args.poke) {
        const at = await page.evaluate(() => { const c = document.getElementById('sky').getBoundingClientRect(), g = window.NB && NB.Render ? NB.Render.charPoint() : null; return g && c.width ? { x: g.x, y: g.y } : null; });
        if (at) { await page.touchscreen.tap(at.x, at.y); await bot.sleep(350); await session.shot(`poke-${flights}`); await bot.sleep(Math.min(700, timeLeft())); }
      }
      // なおし：まちがえた問題を解き直す → 結果の画面へもどる
      if (naoshi > 0 && Math.random() < naoshi && timeLeft() > 15000 && await bot.tapAct(page, 'naoshi')) {
        await bot.sleep(700);
        const r = await bot.playProblems(page, persona, { until: { ms: Math.min(60000, timeLeft()), fn: (q) => !!q && q.scene !== 'naoshi' } });
        log(`なおし: ${r.reason}（${r.solved} 問）`);
        await bot.sleep(Math.min(1200, timeLeft()));
        await session.shot(`naoshi-${flights}-after`);
      }
      // 入口をのぞく（1回目の結果のあとだけ）
      if (flights === 1) {
        for (const name of peek) {
          if (timeLeft() < 6000) continue;
          if (name === 'chara') { if (!(await bot.tapAct(page, 'zukan'))) continue; await bot.sleep(Math.min(persona.menuDelay() + 500, timeLeft())); }
          if (!(await bot.tapAct(page, name))) continue;
          await bot.sleep(Math.min(persona.menuDelay() + 900, timeLeft()));
          await session.shot(`sheet-${name}`);
          await bot.tapAct(page, 'back');
          await bot.sleep(Math.min(500, timeLeft()));
        }
      }
      await pickToku();
      const now = await bot.state(page);
      const total = now && now.stats && now.stats.flights ? now.stats.flights : flights;
      if (drillEvery > 0 && total % drillEvery === 0 && timeLeft() > 45000) await timeAttack(String(total));
      continue;
    }
    if (st && st.problem && st.accepting && (scene === 'drill' || scene === 'drillend')) {
      // タイムアタックの途中で時間切れになった回のつづき・行きがかり：もとの画面へもどる
      await bot.tapAct(page, 'back');
      await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
      continue;
    }
    if (scene === 'ready' && toku && st.accepting) { const t = toku; await pickToku(); if (toku === t) toku = t; }
    if (st && st.problem && st.accepting) {
      const r = await flyUntilResult();
      looked = false;
      log(`${flights + 1} 回目: ${r.reason}（${r.solved} 問）`);
      if (r.reason === 'stalled') await bot.tapAct(page, r.acts[0]);
      if (r.reason === 'stuck') await bot.sleep(Math.min(2000, timeLeft()));
      continue;
    }
    if (st && st.problem) { await bot.sleep(50); continue; }   // 問題は出ているが、まだ打てない（演出中）
    // タイトル・一時停止・入口の先の画面・行き止まり
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    let pressed = false;
    for (const name of [args.pick && args.pick !== true ? 'pick-' + args.pick : 'resume', 'resume', 'start', 'back']) {
      if (await bot.tapAct(page, name)) { pressed = true; break; }
    }
    if (!pressed) await bot.sleep(300);
  }
  log(`${flights} 回とんだ`);
};
