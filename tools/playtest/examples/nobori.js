'use strict';
/*
 * ゲームB「ほしのぼり」用の進め方。
 *   node tools/playtest/run.js --url http://127.0.0.1:8080/nobori/ --persona yuki --player yuki --minutes 3 --video \
 *        --script tools/playtest/examples/nobori.js [--look 3500] [--drill-every 3] [--drill kuku_7] [--drill-again] [--peek zukan,chara] [--toku pi] [--play jiku] [--fork hard] [--naoshi 1] [--again 0.5] [--fly 1] [--later 1] [--pick neko] [--poke 1]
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
 *   もらったもの（かざり・なかま・図鑑の新しい絵）がある回は、結果のカードの前に 画面いっぱいの「もらった！」（scene 'present'）が出る。撮って、--gaze ms（既定 1100）眺めて、「つぎへ」（act present-ok）を押す。
 *   --fly 1 で、なかまになった子の「この子で とぶ」（act present-fly）を押す。--later 1 で、小5の かざりの「あとで」（act present-later。前のかざりのまま）を押す。
 *   --again 0〜1（既定 0.5）で、結果の「もう1回！」のボタン（act again。待機の画面へ）を押す割合。押さない回は、出ている1問目に そのまま答えて始める。
 *   はじめての子には、タイトルに「だれと とぶ？」（4人の絵）が出る。start を押すと1人め。--pick neko|hoshi|hikouki|rocket… で選ぶ子を決める。
 *   --poke 1 で、結果の画面を眺める間に、キャラクターを1回 つつく（events の pokechara）。
 *   --toku kuku|borrow|carry|div（小2）／pi|frac|ratio|inv|trick（小5）で、はじめの待機の画面（まだ選べなければ、選べるようになった結果の画面）で「とっくん」を選ぶ
 *     （時計なし 15 問。小5は はじめから選べる）。ランチャーからと同じ入り方は、URL に ?go=toku:pi ／ ?go=ta を付ける。
 *   --play jiku|fly で、遊び方（時計なし＝じっくり 15もん／時計あり）を選ぶ（2回目から選べる。小2の速い子は3回目から。選んだものは保存に残る）。省略すると、ゲームの初期値のまま
 *     （計算がゆっくりな子（aoi_slow / yuki_slow）は、2回目から じっくりが先に選ばれている。時計ありどうしを くらべるときは --play fly。はじめての回の小5で ゆっくりな子は、4〜7問目に 時計なしへ切りかわる ＝ events の slowswitch）。
 *   分かれ道（2回目に見本を1つ、3回目から 1回に2〜4つ。そのうち1つは 延長で2問とんだあと）は、ボットが雲を押す（run.js の --fork hard|easy|mix）。
 *   「本番 10問」は、URL に ?go=honban を付けるか、--drill honban（小5。最後まで打って「決定」。README の「本番」）。
 *   道を決めて見るときは URL に ?way=okashi|umi|yuki|mori|yoru|uchuu|machi を付ける（その1回目から。2回目の結果からは、ふつうに選ばれる）。
 *
 *   ★ 小2の結果の画面は、テンキーと式が お休み（problem は null。「もう1回！」＝ act again を押すと 待機の画面に1問目が出る）。待機の とけい・とっくん・タイムアタックは「あそびかた」（act more → scene more）の中。
 *     小5の待機には、むずかしさ（act level-auto・level-hard・level-exam）。
 *
 * ゲーム（nobori/）で確かめた名前：
 *   scene  title / ready / play / pause / result（ready・result では problem が非 null。result はラストジャンプの間だけ打てない）/
 *          present（「もらった！」。ラストジャンプ中の result → present → result。problem は null）/
 *          naoshi（なおし。結果の画面の「なおす」から。problem は まちがえた問題）
 *          toku（とっくんを選ぶ画面）/ drills（種目の一覧）/ zukan（図鑑・たび）/ chara（キャラクター）/ deco（かざり） … problem は null
 *          play の間でも、分かれ道が出ている間は problem が null で fork: [{ id, kind:'hard'|'easy', x, y }]
 *          drill（「よーい」の1問が出ている → 答えた瞬間から計る。stats.drill.running）/
 *          drillend（結果。ゴールの 0.85 秒後に、カードといっしょに「よーい」の1問が出る。ゴールから 1.7 秒は打てない。たたき続けると 3.3 秒まで延びる）
 *   act    start / pause / resume / quit（タイトルの左上・一時停止・下の入口）/ toku / drills / zukan（下の入口。通算のプレイ回数で1つずつ出る）/
 *          again（結果の「もう1回！」）/ present-ok（つぎへ。小5の かざりでは「付ける！」）・present-later（小5の「あとで」）・present-fly（もらった！）/ chara・deco（図鑑の中の見出し）/ deco-<かざりの id>・deco-none-<head|neck|tail>（付ける・はずす）/ toku-<組の id>（toku-auto で おまかせ）/ naoshi（結果の「なおす」）・naoshi-quit /
 *          pick-<キャラクターの id>（はじめの「だれと とぶ？」。1人めは start）/
 *          back（入口の先の画面・タイムアタックから1つもどる）/ drill-<種目の id> / chara-<キャラクターの id>
 *          hint（ヒントのボタン。KG.Help）/ erase（分数の答えのわく）/ way（つぎの道を順に替える。待機・結果の左下）/ play-jiku・play-fly（遊び方）/ fork-hard・fork-easy（分かれ道の雲）/ honban-again（本番の結果の「もう1回」）
 *   1プレイは時計（小2 50秒・小5 24秒。考えている間は止まる：重い問題は はじめから、ほかは ふだんの時間の 1.2 倍をすぎたら）＋延長フライト（まちがえるか 持ち時間が切れるまで。15 問で特別な終わり）で、実時間は 80〜130 秒（中央 85〜105 秒）。じっくりは 15 問。
 *   1回の実行（4分以内）に入るのは 2 プレイまで。回をまたいで測るときは --profile-dir で同じプロフィールを使う
 *   （むかしの自分・メダルは 2 回目から、基準高度は 4 回目から。「きのうの じぶん」は --day-offset で日をまたぐと出る）。
 *   タイムアタックは 9〜36 問（小2の「九九 ぜんぶ」・小5の「九九・わり算 ぜんぶ」は 36 問で 1〜3 分かかる）。
 *   events launch{ghost,ref,way,mode,toku,heat} / problem{kind,star,linked,heavy,timed,weak,review,usual} / correct{rank,word,sec,help,gain,mult,streak,big,steps,w,star,linked,weak} / airjump / bigjump{n,m}（5・10・15…れんぞくの大ジャンプ）/ stepjump（重い問題を決めた）/
 *          forkopen{hard,skill,easy}・fork{kind,ms}・forkhot（分かれ道）/ treasure{n,x3}（星のかけら）/ clockstop{at}（考え中で時計が止まった）/ heatup（本気度が上がった）/ trait{id}（キャラの得意を使った）/ play{mode}（遊び方を選んだ）/
 *          land / miss / help{level,by} / tell / erase / slip{m,n,floor}（ずり落ちた。自分で直せば もどる）/
 *          guest{id,pal}（考えている間の お客さんが来た）/ pierce{first}（大ジャンプで 雲のかべを つきぬけた。first ＝ いちばん最初の1ジャンプ）/ record{base,alt}（自分の記録を こえた瞬間）/ rival{kind,alt}・rivalfall{kind}・future{alt}（相手が替わった：ghost むかしの自分 → best 自己ベスト → future みらいの自分）/ decolater{id}（もらった かざりを「あとで」）/
 *          hazard{kind,ms} / dodge / hazardpass・hazardcalm（よけるもの）/ ropepass（record と同じ瞬間）/ streak{n,stage}（10・25・50 れんぞく）/
 *          gear{gear,mult,up,why}（倍率）/ fever / feverend{why} / zone{zone,way}（空の段）/ sky{id}（空の絵）/ found{id}（なかまに はじめて会った）/ way{id}（道を選んだ）/
 *          rush{phase:'spurt'|'over'} / pass{last}・passmini（むかしの自分を追いぬいた）/ star{id,gold} / final{why}（さいごの1問）/ perfect{plus}（全問正解の +20%）/
 *          bounce・ignored（捨てたキー）/ poke / halfrun{alt,n,total}（途中でやめた回を累計に足した）/ pick{id}・pokechara{id}（選んだ・つついた）/ naoshiopen{n}・naoshi{asked,solved,all,quit}・naoshidone{solved,plus,alt,newBest}（なおし）/ toku{id}（とっくんを選んだ）/
 *          finisher{why:'final'|'timeout'|'clear'|'toku',jump} / polish / medal / rankup / celebrate / present{kind,id}（もらった！）/ card{head,goal}（結果のカードが出た）/ again / deco{id,slot}（かざりを付けた）/
 *          result{alt,n,ok,miss,own,copy,overN,overBest,why,perfect,plus,way,tier,met,mode,toku,stoppedMs,thinkMs,forkMs,clockMs,forks,hards,bigs,kakera,gains（1問ごとの +m）,first,fixed,hint,heat,heatUp,weak,overWhy,slips,dodges,words,flow（出題の数え方。linked・fresh＝くさり）,ghost,medal,zone,newBest,…}/
 *          drill{id,n,best} / drillstart / correct{kind:'drill',i,t,diff} / floor / half / spurt{kind:'drill'} / pass{kind:'drill'} / drillend{id,ms,n,misses,reveals,medal,best,prevBest} / drillabort{why}
 *          （タイムアタックでは result イベントは出ない。プレイの数え方は変わらない）
 *   stats  score(=alt) / gear / mult（倍率）/ streak / heat / timeLeft（じっくり・とっくんでは null）/ clockStopped / stopWhy（'star'|'think'|'fork'）/ overtime / overN / air / gear5Sec / zone（空の絵の id）/ way / mode / ghost / flights（通算のプレイ回数）/
 *          rec（drills の画面で、おすすめの種目の id）/ drill{id,i,n,running,ms,misses,runs}（タイムアタックの間）
 * dev/stub-game.html?flow=nobori（title / ready / play / result）でも動くので、ボットの動作確認に使える。
 */
module.exports = async ({ page, bot, persona, log, session, timeLeft, args }) => {
  const look = args.look != null ? Number(args.look) : 3500;
  const drillEvery = args.drillEvery != null ? Number(args.drillEvery) : 3;
  const peek = args.peek && args.peek !== true ? String(args.peek).split(',').filter(Boolean) : [];
  const gaze = args.gaze != null ? Number(args.gaze) : 1100, againRate = args.again != null ? (args.again === true ? 1 : Number(args.again)) : 0.5;
  const naoshi = args.naoshi != null ? (args.naoshi === true ? 1 : Number(args.naoshi)) : 0;
  let flights = 0, toku = args.toku && args.toku !== true ? String(args.toku) : '', play = args.play && args.play !== true ? String(args.play) : '';

  // 遊び方を選ぶ（まだ選べない回なら、つぎの結果の画面で もう一度）
  // （小2は「あそびかた」（act more）の中。押すと すぐ もとの画面へ もどる）
  async function pickPlay() {
    if (!play) return;
    if ((await bot.visibleActs(page)).some((a) => a.name === 'more') && await bot.tapAct(page, 'more')) { await bot.sleep(Math.min(700, timeLeft())); await session.shot('sheet-more'); if (!(await bot.tapAct(page, 'play-' + play))) { await bot.tapAct(page, 'back'); return; } }
    else if (!(await bot.tapAct(page, 'play-' + play))) return;
    log(`遊び方: ${play}`); play = '';
    await bot.sleep(Math.min(400, timeLeft()));
  }

  // とっくんを選ぶ：toku → toku-<id>（選ぶと、すぐ もとの画面へもどる）
  async function pickToku() {
    if (!toku) return;
    if ((await bot.visibleActs(page)).some((a) => a.name === 'more') && await bot.tapAct(page, 'more')) await bot.sleep(Math.min(700, timeLeft()));
    if (!(await bot.tapAct(page, 'toku'))) { await bot.tapAct(page, 'back'); return; }
    await bot.sleep(Math.min(persona.menuDelay() + 500, timeLeft()));
    await session.shot('sheet-toku');
    if (await bot.tapAct(page, 'toku-' + toku)) { log(`とっくん: ${toku}`); toku = ''; }
    else await bot.tapAct(page, 'back');
    await bot.sleep(Math.min(600, timeLeft()));
  }

  // 「もらった！」：ラストジャンプのあと、出れば眺めて「つぎへ」（または「この子で とぶ」）
  async function seePresent() {
    for (let t = 0; t < 40 && timeLeft() > 400; t++) {
      const st = await bot.state(page);
      if (!st) return;
      if (st.scene === 'present') {
        await bot.sleep(Math.min(700, timeLeft()));
        await session.shot(`present-${flights}`);
        await bot.sleep(Math.min(gaze, timeLeft()));
        if (!(args.fly && await bot.tapAct(page, 'present-fly')) && !(args.later && await bot.tapAct(page, 'present-later'))) await bot.tapAct(page, 'present-ok');
        await bot.sleep(Math.min(500, timeLeft()));
        return;
      }
      if (st.scene !== 'result' || st.accepting) return;
      await bot.sleep(100);
    }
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
    if ((await bot.visibleActs(page)).some((a) => a.name === 'more') && await bot.tapAct(page, 'more')) await bot.sleep(Math.min(700, timeLeft()));      // 小2は「あそびかた」の中
    if (!(await bot.tapAct(page, 'drills'))) { const s0 = await bot.state(page); if (s0 && s0.scene === 'more') await bot.tapAct(page, 'back'); return false; }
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

  // URL の ?go=honban・?go=ta で始まった回：その場の種目を終わりまで → 結果を眺める →（本番は 直す）→ もう1回
  async function drillHere(k) {
    const r = await bot.playProblems(page, persona, { until: { ms: timeLeft(), fn: (s) => !!s && s.scene === 'drillend' && (!s.problem || !s.problem.blind && !!(s.stats && s.stats.drill && s.stats.drill.id !== 'honban')) } });
    const end = await bot.state(page), d = end && end.stats ? end.stats.drill : null;
    log(`${d ? d.id : '種目'} ${k} 回目: ${r.reason}（${r.solved} 問）${d ? ' ' + (d.ms / 1000).toFixed(2) + ' 秒' : ''}`);
    await bot.sleep(Math.min(1500 + look, timeLeft()));
    await session.shot(`drillend-${k}`);
    if (naoshi > 0 && timeLeft() > 10000 && await bot.tapAct(page, 'naoshi')) {
      await bot.sleep(700);
      const q = await bot.playProblems(page, persona, { until: { ms: Math.min(60000, timeLeft()), fn: (x) => !!x && x.scene !== 'naoshi' } });
      log(`直す: ${q.reason}（${q.solved} 問）`);
      await bot.sleep(Math.min(1200, timeLeft()));
      await session.shot(`drillend-${k}-naoshi`);
    }
    if (timeLeft() < 15000 || !(await bot.tapAct(page, 'honban-again'))) return false;
    await bot.sleep(Math.min(600, timeLeft()));
    return true;
  }
  if (/[?&]go=(honban|ta)\b/.test(page.url())) {
    await bot.sleep(Math.min(1000, timeLeft()));
    for (let k = 1; timeLeft() > 5000 && await drillHere(k); k++) { /* もう1回 */ }
  }

  let looked = false;   // いまの結果の画面を、もう眺めたか
  while (timeLeft() > 500) {
    const st = await bot.state(page);
    const scene = st ? st.scene : null;
    if (scene === 'result' && !looked) {
      looked = true;
      flights++;
      await session.shot(`result-${flights}`);
      await seePresent();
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
          if (name === 'chara' || name === 'deco') { if (!(await bot.tapAct(page, 'zukan'))) continue; await bot.sleep(Math.min(persona.menuDelay() + 500, timeLeft())); }
          if (!(await bot.tapAct(page, name))) continue;
          await bot.sleep(Math.min(persona.menuDelay() + 900, timeLeft()));
          await session.shot(`sheet-${name}`);
          await bot.tapAct(page, 'back');
          await bot.sleep(Math.min(500, timeLeft()));
        }
      }
      await pickToku();
      await pickPlay();
      const now = await bot.state(page);
      const total = now && now.stats && now.stats.flights ? now.stats.flights : flights;
      if (drillEvery > 0 && total % drillEvery === 0 && timeLeft() > 45000) await timeAttack(String(total));
      if (Math.random() < againRate && await bot.tapAct(page, 'again')) await bot.sleep(Math.min(500, timeLeft()));
      continue;
    }
    if (st && st.problem && st.accepting && (scene === 'drill' || scene === 'drillend')) {
      // タイムアタックの途中で時間切れになった回のつづき・行きがかり：もとの画面へもどる
      await bot.tapAct(page, 'back');
      await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
      continue;
    }
    if (scene === 'ready' && st.accepting) await pickPlay();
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
    for (const name of [args.pick && args.pick !== true ? 'pick-' + args.pick : 'resume', 'again', 'resume', 'present-ok', 'start', 'back']) {
      if (await bot.tapAct(page, name)) { pressed = true; break; }
    }
    if (!pressed) await bot.sleep(300);
  }
  log(`${flights} 回とんだ`);
};
