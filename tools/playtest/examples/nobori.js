'use strict';
/*
 * ゲームB「ほしのぼり」用の進め方。
 *   node tools/playtest/run.js --url http://127.0.0.1:8080/nobori/ --persona yuki --player yuki --minutes 3 --video \
 *        --script tools/playtest/examples/nobori.js [--look 3500] [--drill-every 3] [--drill kuku_7] [--drill-again] [--peek zukan,hoshi] [--toku pi]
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
 *   --peek zukan,hoshi,chara で、1回目の結果のあとに その入口をのぞく（開く → 撮る → back。hoshi と chara は「ずかん」の中の見出し）。
 *   --toku kuku|borrow|carry|div（小2）／pi|frac|ratio|inv|trick（小5）で、はじめの待機の画面（まだ選べなければ、選べるようになった結果の画面）で「とっくん」を選ぶ。
 *
 * ゲーム（nobori/）で確かめた名前：
 *   scene  title / ready / play / pause / result（ready・result では problem が非 null。result はラストジャンプの間だけ打てない）
 *          toku（とっくんを選ぶ画面）/ drills（種目の一覧）/ zukan（図鑑・たび）/ hoshi（にがての星空）/ chara（キャラクター） … problem は null
 *          drill（「よーい」の1問が出ている → 答えた瞬間から計る。stats.drill.running）/
 *          drillend（結果。ゴールの 0.85 秒後に、カードといっしょに「よーい」の1問が出る。ゴールから 1.7 秒は打てない。たたき続けると 3.3 秒まで延びる）
 *   act    start / pause / resume / quit（タイトルの左上・一時停止・下の入口）/ toku / drills / zukan（下の入口。通算のプレイ回数で1つずつ出る）/
 *          chara / hoshi（図鑑の中の見出し）/ toku-<組の id>（toku-auto で おまかせ）/ new-chara・new-zukan（結果の知らせ。押すと その場所へ）/
 *          back（入口の先の画面・タイムアタックから1つもどる）/ drill-<種目の id> / chara-<キャラクターの id>
 *   1プレイは時計 60 秒＋ふみきり星で止まっている時間（合計 24 秒をこえそうなら、その回はもう出ない）＋延長フライト（最大 8 問）で、
 *   実時間は 85〜115 秒。ふみきり星は着地しない（とんでいる間に星がむかえに来る）ので、land は雲に下りたときだけ出る。
 *   1回の実行（4分以内）に入るのは 2 プレイまで。回をまたいで測るときは --profile-dir で同じプロフィールを使う
 *   （ゴースト・メダル・基準高度は 2 回目から出る。「きのうの じぶん」は --day-offset で日をまたぐと出る）。
 *   タイムアタックは 9〜36 問（小2の「九九 ぜんぶ」・小5の「九九・わり算 ぜんぶ」は 36 問で 1〜3 分かかる）。
 *   events launch{ghost,ref} / correct{rank,gain,w,…} / airjump / spring / stepjump / land / miss / reveal / gear{to,why} /
 *          fever / feverend{why,gain} / zone{id} / sky{id:'twilight'|'galaxy'}（夕やけの後半・星空の後半。空の絵だけ）/ found{id}（図鑑のなかまに はじめて会った）/ charm /
 *          rush{phase:'spurt'|'over'} / pass{last}（ゴーストをぬいた。大きな合図は 時計 20 秒から先の1回＋延長での逆転だけ）/ passmini（それ以外。印がはねるだけ）/
 *          star{id,gold}（星座が つながったのを大きく見せた。見せ場と重なると、次の正解まで待つ）/ toku{id}（とっくんを選んだ）/ dashend{hit,clean}（流星ダッシュの しめ）/ final{why}（さいごの1問。延長の猶予が切れた・まちがえた）/
 *          bounce（指のはね返りとして捨てたキー）/ poke（吹き出し・キャラクター・式を押した）/ halfrun{alt,n,total}（途中でやめた回を累計に足した）/
 *          finisher{why:'final'|'max'|'timeout',jump}（ラストジャンプ。jump m は たびに足す分）/
 *          cloudy（くもり星が来た）/ polish{toSky}（みがいた。toSky＝星座になった）/
 *          result{alt,n,overN,ghost{kind,win,diff},medal,zone,newBest,rankUp,ref,rank,sec,polished,clouded,zoo,charas,moon,total,jump,star,head,near,focus,grew,usualUp,toku}（なにを言ったか＝news.js）/
 *          medal / rankup / celebrate（そらランクのお祝い）/ toast{kind}（図鑑に増えた・なかまになった・月に着いた）/
 *          drill{id,n,best} / drillstart / correct{kind:'drill',i,t,diff} / floor（5 段ごと）/ half / spurt{kind:'drill'} / pass{kind:'drill'}（1回だけ）/
 *          drillend{id,ms,n,misses,reveals,medal,best,prevBest} / drillabort{why}
 *          （タイムアタックでは result イベントは出ない。プレイの数え方は変わらない）
 *   stats  score(=alt) / gear / timeLeft / clockStopped / overtime / chainLen / air / gear5Sec / zone / ghost / flights（通算のプレイ回数）/
 *          rec（drills の画面で、おすすめの種目の id）/ drill{id,i,n,running,ms,misses,runs}（タイムアタックの間）
 * dev/stub-game.html?flow=nobori（title / ready / play / result）でも動くので、ボットの動作確認に使える。
 */
module.exports = async ({ page, bot, persona, log, session, timeLeft, args }) => {
  const look = args.look != null ? Number(args.look) : 3500;
  const drillEvery = args.drillEvery != null ? Number(args.drillEvery) : 3;
  const peek = args.peek && args.peek !== true ? String(args.peek).split(',').filter(Boolean) : [];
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
      // 入口をのぞく（1回目の結果のあとだけ）
      if (flights === 1) {
        for (const name of peek) {
          if (timeLeft() < 6000) continue;
          if (/^(hoshi|chara)$/.test(name)) { if (!(await bot.tapAct(page, 'zukan'))) continue; await bot.sleep(Math.min(persona.menuDelay() + 500, timeLeft())); }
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
    for (const name of ['resume', 'start', 'back']) {
      if (await bot.tapAct(page, name)) { pressed = true; break; }
    }
    if (!pressed) await bot.sleep(300);
  }
  log(`${flights} 回とんだ`);
};
