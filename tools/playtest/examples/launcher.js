'use strict';
/*
 * ランチャー「ほしぞら けいさん」用の進め方：プレイヤーを選ぶ →（ともだちは 学年を えらぶ）→ ホーム → 寄り道。
 *   node tools/playtest/run.js --url http://127.0.0.1:8080/ --persona aoi --player aoi --seconds 60 \
 *        --script tools/playtest/examples/launcher.js [--tour 1] [--then zuba|nobori] [--legs zuba:1,note,nobori:1] [--look 1500]
 *
 *   --legs a,b,c   子どもの1日の流れ。左から順に行い、そのつどホームへ もどる（子どもが使う道で：地図の「もどる」・「おわる」）。
 *                    zuba:N / nobori:N  そのゲームを N プレイ（結果を眺めて「もう1回」）
 *                    drill:<種目>       ほしのぼりのタイムアタックを1種目（例 drill:kuku_5）
 *                    toku:<組>          ほしのぼりの待機の画面で「とっくん」の組（kuku / pi / ratio …）を選んでから 1プレイ（例 toku:ratio）
 *                    note               ノートを開いて、全部のタブを見る（撮る）。小2は 絵にっき（シールを1まい はる・前の日へ めくる・九九）、小5は 成長ノート
 *                    quick:<id>         小5のホームの特訓（pi / frac / ratio / rev / trick / dec。honban ＝ 本番 10問、ta ＝ タイムアタックの一覧。惜しい種目が出ている日は、その種目の「よーい」）を押して、入った先で遊び始められるか（例 quick:pi）
 *                                       うしろに :end を付けると、終わりまで遊んで（本番は まちがいの なおしも）、子どもが使うボタンで ホームへ もどる（例 quick:honban:end,quick:rev:end）
 *                    dan:<段>           小2の 九九の表で だんの数字を押し、「この だんを やる！」→ ほしのぼりの15問 → 終わりのボタンで表へ もどり、光った ますの数を記録に残す（例 dan:7）
 *                    switch:<人>        「ひとを かえる」で aoi / yuki に代わる。代わったあとは、その子のペルソナが遊ぶ（_slow は _slow どうし）。
 *                                       左右・並び・音量が人ごとに替わったかも記録する（例 zuba:1,switch:yuki,nobori:1,switch:aoi,note）
 *                    away:<所>:<分>     その所（home / zuba / nobori）を開いたまま iPad を置き、<分> たってから もどる。20 分からは「だれが あそぶ？」に
 *                                       もどっていれば合格。もどっていなければ ! を記録に残す（例 away:home:25,away:nobori:1200）
 *                                       うしろに :reload を付けると、置いてあった間に iPadOS がページを読み直した場合（例 away:nobori:60:reload）
 *                  ホームに着くたびに、書いてあること（札・つぎの めあて）を記録に残す
 *                    lend[:34]      ホームの「ともだちに かす」→ 学年えらび（ともだちのカードがあった所を 0.35 秒おきに押して、何も始まらないかも見る）→ ともだちのホーム
 *                    give:aoi       貸した iPad を返す（「あおいに かえす」→「だれが あそぶ？」→ その人）
 *                    level:exam     小5の むずかしさ（auto / hard / exam）を押す
 *   「あおいで あそぶよ！」（人ちがいの確認）は、名前を押して入ったときには出ない。開き直したとき・10分以上さわらなかったときだけ。出たら「あそぶ！」を押す。--ask no を付けると、はじめの1回だけ「ちがう」を押して えらび直す
 *   --band 12|34|56  ともだちの学年（省くと --grade 2 → 12・5 → 56。どちらも無ければ 34）
 *   --tour 1       ホームのあとノートを開き、全部のタブを順に見て もどる（--legs note と同じ）
 *   --then zuba    そのあとゲームA（game-zuba）へ入り、残り時間は既定の進め方で遊ぶ（nobori ならゲームB）
 *   --look 1500    各画面を眺める時間（ms）
 *   何も付けなければ、ホームに着いたところで少し眺めて終わる（起動 → ホームの速さの確認用）。
 *
 * 既定の進め方（--script なし）との違い：
 *   - プレイヤーを --player（無ければ --persona）で選ぶ。ともだち（guest）は、出てきた学年えらびの画面で --band（--grade）の学年を押す
 *   - 起動から「ホームに着くまで」の時間とタップ数を記録に残す（log と session.shot）
 *   - ホームで勝手にゲームへ進まない（既定のボットは、4 秒進まないと見えているボタンを試す）
 *
 * 前提にしているのは launcher/launcher.js・2本のゲームの index.html の名前：
 *   scene  who / band（ともだちの学年えらび）/ home / growth / parent
 *   act    player-aoi / player-yuki / player-guest / band-12 / band-34 / band-56 / band-keep / game-zuba / game-nobori / toku-<id> / honban-go / drill-go / ask-yes / ask-no /
 *          level-auto / level-hard / level-exam / lend / growth（1回あそんでから出る）/ switch / back / 小2 tab-nikki・tab-table・dan-<段>・dan-go・page-old・stick-<シール>・小5 tab-me・tab-skill・tab-weak・tab-speed・tab-table・tab-drill（記録があるときだけ）・tab-log
 *   ゲーム start / battle / retry / map / back（ズバッと）、drills / drill-<種目> / back / quit（ほしのぼり）
 * 「おうちの人へ」（parent）は 1.5 秒の長押しで開く。子どもの役のボットは開かない。
 */
module.exports = async ({ page, bot, persona, log, session, timeLeft, playDefault, args }) => {
  const str = (v, d) => (v != null && v !== true && v !== '' ? String(v) : d);
  const personaName = str(args.persona, 'aoi');
  // --player を省いたら、ペルソナの子（aoi_slow → aoi、yuki_slow → yuki。fast などは guest）
  const player = str(args.player, bot.playerOf(personaName));
  const look = args.look != null ? Number(args.look) : 1500;
  const then = str(args.then, null);
  const cast = { [player]: persona };                        // 人ごとの遊び手（switch で代わる）
  const other = (id) => cast[id] || (cast[id] = bot.persona(((id === 'guest' ? (band === '56' ? 'yuki' : 'aoi') : id) + (/_slow$/.test(personaName) ? '_slow' : '')), { seed: 100 + Number(args.seed || 1) }));
  let me = persona;
  const legs = (str(args.legs, null) || (args.tour ? 'note' : '')).split(',').filter(Boolean);
  const t0 = Date.now();
  const at = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
  const text = (sel) => page.evaluate((q) => { const e = document.querySelector(q); return e ? e.innerText.replace(/\s*\n\s*/g, ' | ') : ''; }, sel).catch(() => '');
  const gameOf = () => page.evaluate(() => (window.__KG ? window.__KG.game : null)).catch(() => null);
  let taps = 0, shots = 3;
  const tap = async (name, o) => { const ok = await bot.tapAct(page, name, o); if (ok) taps++; else log(`${name} のボタンが無い @${at()}`); return ok; };
  const shot = (name) => session.shot(String(++shots).padStart(2, '0') + '-' + name);
  // ゲームへ入るボタンを押す。人ちがいの確認が出たら答える（--ask no なら、はじめの1回だけ「ちがう」→ もう一度 名前をえらんで やり直し）
  let sayNo = str(args.ask, '') === 'no';
  async function enter(name, o) {
    if (!(await tap(name, o))) return false;
    await bot.sleep(700);
    if (!(await page.locator('.lc-ask-box').count().catch(() => 0))) return true;
    await shot('ask');
    log(`人ちがいの確認: ${await text('.lc-ask-card')}`);
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    if (!sayNo) return tap('ask-yes', { wait: 1500 });
    sayNo = false;
    await tap('ask-no', { wait: 1500 });
    const s = await bot.waitScene(page, 'who', 4000);
    log(`${s && s.scene === 'who' ? '' : '! '}「ちがう」→ ${s && s.scene}`);
    await bot.sleep(500);
    await tap('player-' + player, { wait: 3000 });
    await bot.waitScene(page, 'home', 5000);
    await bot.sleep(700);
    return enter(name, o);
  }

  // ともだちの学年えらび（はじめて・日が変わったとき）。前の つづきがあれば、それも押せる
  const band = str(args.band, args.grade ? (Number(args.grade) >= 5 ? '56' : '12') : '34');
  async function pickBand() {
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    await shot('band');
    await tap('band-' + band, { wait: 3000 });
    return bot.waitScene(page, 'home', 5000);
  }

  // ---- だれが あそぶ？
  await bot.waitScene(page, ['who', 'home', 'band'], 8000);
  let st = await bot.state(page);
  if (st && st.scene === 'who') {
    await session.shot('01-who');
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    if (!(await bot.tapAct(page, 'player-' + player, { wait: 3000 }))) throw new Error('player-' + player + ' のボタンが無い');
    taps++;
    st = await bot.waitScene(page, ['band', 'home'], 5000);
    if (st && st.scene === 'band') st = await pickBand();
  }

  log(`ホームまで ${Date.now() - t0}ms・メニューのタップ ${taps} 回`);
  await bot.sleep(Math.min(600, timeLeft()));
  await session.shot('02-home');
  log(`ホーム :: ${await text('#home')}`);
  await bot.sleep(Math.min(look, timeLeft()));

  // ---- ノートを見て回る（小2＝絵にっき、小5＝成長ノート）
  async function note() {
    if (!(await tap('growth'))) return;
    await bot.waitScene(page, 'growth', 4000);
    await bot.sleep(700);
    if (await page.locator('.nk').count()) {
      await shot('nikki');
      log(`絵にっき ${(await text('.nk-left')).slice(0, 200)} ／ シール ${await page.locator('.nk-stick').count()} まい`);
      const free = page.locator('.nk-slot .nk-stick').first();
      if (await free.count()) { const b = await free.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await bot.sleep(600); await shot('nikki-seal'); log(`シールを はった ${await page.locator('.nk-left .nk-stick').count()} まい`); }
      if (await bot.tapAct(page, 'page-old', { wait: 300 })) { await bot.sleep(700); await shot('nikki-old'); }
      if (await bot.tapAct(page, 'tab-table', { wait: 1000 })) { await bot.sleep(500); await shot('nikki-table'); }
    } else for (const tab of ['me', 'skill', 'weak', 'speed', 'table', 'drill', 'log']) {
      if (timeLeft() < 1500) break;
      // 「腕だめし」のタブは、記録が1つも無いあいだは出ない（KG.Growth）
      if (!(await bot.tapAct(page, 'tab-' + tab, { wait: tab === 'drill' ? 300 : 2000 }))) continue;
      await bot.sleep(Math.min(Math.max(500, look), timeLeft()));
      await shot('note-' + tab);
      log(`ノート[${tab}] ${(await text('.gr-body')).slice(0, 400)}`);
    }
    await tap('back');
    await bot.waitScene(page, 'home', 4000);
    await bot.sleep(Math.min(500, timeLeft()));
  }

  // ---- 小5のホームの近道：押して、入った先で 1問目（または一覧）が出るまで
  async function quick(id, toEnd) {
    const act = id === 'ta' ? 'drill-go' : id === 'honban' ? 'honban-go' : 'toku-' + (id === 'rev' ? 'inv' : id);      // 逆算の組の id は inv
    if (!(await enter(act))) return;
    const q0 = Date.now();
    for (const end = Date.now() + 8000; Date.now() < end && (await gameOf()) !== 'nobori';) await bot.sleep(60);
    await bot.sleep(1500);
    const s = await bot.state(page);
    await shot('quick-' + id);
    log(`近道 ${id} → ${await gameOf()} scene=${s && s.scene} 問題=${s && s.problem ? s.problem.text : 'なし'} @${((Date.now() - q0) / 1000).toFixed(1)}s url=${page.url().replace(/^.*\/\/[^/]*/, '')}`);
    if (!toEnd) return;
    if (id === 'honban') {
      const r = await bot.playProblems(page, me, { until: { ms: timeLeft() - 12000, fn: (x) => !!x && x.scene === 'drillend' } });
      await bot.sleep(Math.max(2500, look));
      await shot('honban-end');
      log(`本番: ${r.reason} ${r.solved} 問 @${at()} :: ${(await text('#honbanEnd')).slice(0, 300)}`);
      if (await bot.tapAct(page, 'naoshi', { wait: 300 })) {
        await bot.sleep(700);
        const q = await bot.playProblems(page, me, { until: { ms: Math.min(60000, timeLeft() - 8000), fn: (x) => !!x && x.scene !== 'naoshi' } });
        log(`直す: ${q.reason}（${q.solved} 問）`);
        await bot.sleep(1500);
        await shot('honban-naoshi');
      }
    } else await plays('nobori', 1, q0);
    await goHome(id);
  }
  // ほしのぼりの どの画面からでも、子どもが使うボタン（もどる → おわる）で ホームへ
  async function goHome(id) {
    const n0 = taps;
    for (let i = 0; i < 4 && (await gameOf()) === 'nobori'; i++) { for (const act of ['back', 'quit']) if (await bot.tapAct(page, act, { wait: 1200 })) { taps++; break; } await bot.sleep(1300); }
    for (const end = Date.now() + 6000; Date.now() < end && (await gameOf()) !== 'launcher';) await bot.sleep(80);
    await bot.sleep(900);
    await shot('home-after-' + id);
    const s = await bot.state(page);
    log(`${s && s.scene === 'home' ? '' : '! '}ホームへ もどる: ${taps - n0} タップ・scene=${s && s.scene} @${at()} :: ${await text('#home')}`);
  }

  // ---- 九九の表の「この だんを やる！」→ 15問 → 表へ もどる
  const known = () => page.evaluate(() => { const e = document.querySelector('.gr-goldbox b'); return e ? e.textContent.replace(/\s+/g, '') : ''; }).catch(() => '');
  async function dan(n) {
    if (!(await tap('growth'))) return;
    await bot.waitScene(page, 'growth', 4000);
    await bot.sleep(500);
    await tap('tab-table', { wait: 2000 });
    await bot.sleep(500);
    const was = await known();
    await tap('dan-' + n);
    await bot.sleep(500);
    await shot('dan-' + n);
    if (!(await enter('dan-go'))) return;
    const d0 = Date.now();
    for (const end = Date.now() + 8000; Date.now() < end && (await gameOf()) !== 'nobori';) await bot.sleep(60);
    await plays('nobori', 1, d0);
    for (const act of ['back', 'quit']) if ((await gameOf()) === 'nobori') { await bot.tapAct(page, act, { wait: 1500 }); await bot.sleep(1200); }
    for (const end = Date.now() + 8000; Date.now() < end && (await gameOf()) !== 'launcher';) await bot.sleep(80);
    await bot.sleep(600);
    await shot('dan-back');
    await bot.sleep(3200);
    await shot('dan-lit');
    const s = await bot.state(page);
    log(`${s && s.scene === 'growth' ? '' : '! '}九九の表へ もどった scene=${s && s.scene} できた ${was} → ${await known()} :: ${await text('.gr-detail')}`);
    await tap('back');
    await bot.sleep(700);
  }

  // ---- 「だれが あそぶ？」で人をえらぶ
  async function choose(id) {
    if (!(await tap('player-' + id, { wait: 3000 }))) return false;
    me = other(id);
    const s = await bot.waitScene(page, ['band', 'home'], 5000);
    if (s && s.scene === 'band') await pickBand();
    await bot.sleep(700);
    const st2 = await bot.state(page);
    const set = await page.evaluate((k) => { const q = JSON.parse(localStorage.getItem('kg1:p:' + k) || '{}').settings || {}; return `左右=${q.padSide} 並び=${q.padLayout} 音量=${q.sfx}/${q.bgm}`; }, id).catch(() => '');
    log(`${st2 && st2.player === id ? '' : '! '}${id} に代わった scene=${st2 && st2.scene} player=${st2 && st2.player} ${set} :: ${await text('#home')}`);
    await shot('home-' + id);
    return true;
  }
  async function change(id) {
    if (!(await tap('switch', { wait: 3000 }))) return;
    await bot.waitScene(page, 'who', 4000);
    await bot.sleep(500);
    await shot('who');
    await choose(id);
  }

  // ---- ともだちに かす・かえしてもらう
  const lent = () => page.evaluate(() => sessionStorage.getItem('kg1:launcher:lend')).catch(() => null);
  async function lend(b) {
    const from = ((await bot.state(page)) || {}).player, keep = await page.evaluate((k) => localStorage.getItem('kg1:p:' + k), from).catch(() => '');
    if (!(await tap('lend'))) return;
    await bot.waitScene(page, 'band', 4000);
    const card = await page.evaluate(() => { const e = document.querySelector('.lc-bandme'), r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    for (let i = 0; i < 5; i++) { await page.touchscreen.tap(card[0], card[1]); await bot.sleep(350); }
    const s = await bot.state(page);
    await shot('lend-band');
    log(`${s && s.scene === 'band' ? '' : '! '}かした（${from} → ${await lent()}）。ともだちの場所を5回 押しても scene=${s && s.scene}`);
    await tap('band-' + (b || band), { wait: 3000 });
    await bot.waitScene(page, 'home', 5000);
    me = other('guest');
    await bot.sleep(700);
    await shot('lend-home');
    const same = keep === await page.evaluate((k) => localStorage.getItem('kg1:p:' + k), from).catch(() => null);
    log(`${same ? '' : '! '}ともだちのホーム（${from} の保存は${same ? 'かわっていない' : 'かわった'}） :: ${await text('#home')}`);
  }

  // ---- iPad を置いて、min 分たってから もどる
  async function away(where, min, reload) {
    if (where !== 'home') {
      if (!(await enter('game-' + where))) return;
      for (const end = Date.now() + 8000; Date.now() < end && (await gameOf()) !== where;) await bot.sleep(60);
      await bot.sleep(1200);
      await bot.tapAct(page, 'start');
      await bot.sleep(1300);
    }
    const from = await bot.state(page);
    if (reload) {
      // さわった時刻の控え（launcher/away.js の SEEN_KEY）だけを昔にして、同じページを開き直す
      await page.evaluate((ms) => sessionStorage.setItem('kg1:launcher:seen', String(Date.now() - ms)), min * 60000);
      await page.reload();
    } else await page.evaluate((ms) => {
      const show = (v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => v === 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); };
      show('hidden');
      setTimeout(() => {
        // 時計を進める（このページの中だけ。ページが替わると もとの時刻にもどる）
        const D = window.Date, S = function Date() { const a = arguments; if (!(this instanceof S)) return new D(D.now() + ms).toString(); return a.length ? new (Function.prototype.bind.apply(D, [null].concat([].slice.call(a))))() : new D(D.now() + ms); };
        S.prototype = D.prototype; S.now = () => D.now() + ms; S.parse = D.parse; S.UTC = D.UTC; window.Date = S;
        show('visible');
      }, 400);
    }, min * 60000);
    await bot.sleep(2600);
    const s = await bot.state(page), g = await gameOf(), back = g === 'launcher' && !!s && s.scene === 'who';
    await shot(`away-${where}-${min}`);
    log(`${back === (min >= 20) ? '' : '! '}${where}（${from && from.scene}）で ${min} 分 置いた${reload ? '（読み直し）' : ''} → ${g} の ${s && s.scene}`);
    if (back) { await choose(from.player); return; }
    if (g !== 'launcher') { if (where === 'zuba' || !(await bot.tapAct(page, 'quit'))) await tap('back'); for (const end = Date.now() + 8000; Date.now() < end && (await gameOf()) !== 'launcher';) await bot.sleep(80); await bot.sleep(700); }
  }

  // ---- ゲームを N プレイ
  // 終わった回は、「もらった！」（scene 'present'。結果の前か後）→ 結果 の順。どちらが先でも数える
  async function plays(game, n, g0) {
    let done = 0, first = true, played = false, solved = 0;
    while (timeLeft() > 6000 && done < n) {
      const s = await bot.state(page);
      if (!s) { await bot.sleep(100); continue; }
      if (s.scene === 'present') {
        await bot.sleep(1200);
        await shot(game + '-present');
        await bot.tapAct(page, 'present-ok', { wait: 2500 });
        await bot.sleep(700);
        continue;
      }
      if (s.scene === 'result' && played) {
        await bot.sleep(Math.max(2500, look));
        if (((await bot.state(page)) || {}).scene === 'present') continue;
        played = false; done++;
        await shot(game + '-result');
        log(`${game} ${done} プレイめ: ${solved} 問 @${at()} :: ${(await text('#result')).slice(0, 300)}`);
        if (done < n && !(await bot.tapAct(page, 'retry', { wait: 800 }))) await bot.tapAct(page, 'again', { wait: 800 });
        continue;
      }
      if (s.problem && s.accepting) {
        if (first) { log(`${game}: 最初の問題まで ${((Date.now() - g0) / 1000).toFixed(1)} 秒（ホームでのタップから）`); first = false; }
        let left = false;                                      // 小5の ほしのぼりは結果の画面に次の1問目が出ている：答えて始まったあとの結果まで
        const r = await bot.playProblems(page, me, { until: { ms: timeLeft() - 5000, fn: (x) => { if (x && x.scene !== 'result' && x.scene !== 'present') left = true; return left && !!x && (x.scene === 'result' || x.scene === 'present'); } } });
        solved = r.solved;
        const e = await bot.state(page);
        if (e && (e.scene === 'result' || e.scene === 'present')) played = true;
        else if (r.reason === 'stalled') await bot.tapAct(page, r.acts[0]);
        continue;
      }
      if (s.scene === 'result' || s.problem) { await bot.sleep(100); continue; }
      if (s.scene === 'pick') {                                // ズバッとの主人公えらび（はじめの1回）
        await bot.sleep(persona.menuDelay());
        await shot(game + '-pick');
        await bot.tapAct(page, 'hero-' + str(args.hero, me === cast.aoi ? 'girl' : me === cast.yuki ? 'kage' : 'boy'));
        await bot.sleep(300);
        continue;
      }
      await bot.sleep(persona.menuDelay());
      if (!(await bot.tapAct(page, 'start')) && !(await bot.tapAct(page, 'resume')) && !(await bot.tapAct(page, 'battle'))) await bot.sleep(200);
    }
  }
  // ---- タイムアタックを1種目
  async function drill(id) {
    for (let i = 0; i < 20 && timeLeft() > 9000; i++) {
      const s = await bot.state(page);
      if (s && (s.scene === 'ready' || s.scene === 'result')) break;
      await bot.sleep(persona.menuDelay());
      await bot.tapAct(page, 'start');
    }
    await bot.sleep(800);
    if (!(await tap('drills'))) return;
    await bot.sleep(1200);
    if (await tap('drill-' + id)) {
      let ran = false;
      const r = await bot.playProblems(page, me, { until: { ms: timeLeft() - 6000, fn: (x) => { if (x && x.stats && x.stats.drill && x.stats.drill.running) ran = true; return ran && !!x && x.scene !== 'drill'; } } });
      log(`タイムアタック ${id}: ${r.reason} ${r.solved} 問 @${at()}`);
      await bot.sleep(2500);
      await shot('drillend');
      await tap('back');
      await bot.sleep(600);
    }
    await tap('back');
    await bot.sleep(600);
  }

  // ---- 「とっくん」の組を選ぶ（選ぶと、すぐ待機の画面へもどる）
  async function toku(id) {
    for (let i = 0; i < 20 && timeLeft() > 9000; i++) {
      const s = await bot.state(page);
      if (s && s.scene === 'ready') break;
      await bot.sleep(persona.menuDelay());
      await bot.tapAct(page, 'start');
    }
    await bot.sleep(800);
    if (!(await tap('toku'))) return;
    await bot.sleep(1200);
    await shot('toku');
    log((await tap('toku-' + id)) ? `とっくん ${id} を選んだ` : `! toku-${id} のボタンが無い`);
    await bot.sleep(900);
  }

  for (const leg of legs) {
    if (timeLeft() < 4000) { log('時間切れ: ' + leg + ' は していない'); break; }
    const [kind, arg, arg2, arg3] = leg.split(':');
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    if (kind === 'note') { await note(); continue; }
    if (kind === 'quick') { await quick(arg || 'pi', arg2 === 'end'); if (arg2 === 'end') continue; break; }
    if (kind === 'dan') { await dan(Number(arg || 7)); continue; }
    if (kind === 'switch' || kind === 'give') { await change(arg); if (kind === 'give' && await lent()) log('! 返したのに、貸した印が残っている'); continue; }
    if (kind === 'lend') { await lend(arg); continue; }
    if (kind === 'level') {
      await tap('level-' + (arg || 'exam'));
      await bot.sleep(600);
      await shot('level');
      const lv = await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('kg1:p:' + localStorage.getItem('kg1:current'))); return p.learn.lvl || 'auto'; }).catch(() => '?');
      log(`${lv === (arg || 'exam') ? '' : '! '}むずかしさ → ${lv}（${await text('#toast')}）`);
      continue;
    }
    if (kind === 'away') { await away(arg || 'home', Number(arg2 || 25), arg3 === 'reload'); continue; }
    const game = kind === 'drill' || kind === 'toku' ? 'nobori' : kind;
    if (!(await enter('game-' + game))) continue;
    const g0 = Date.now();
    for (const end = Date.now() + 8000; Date.now() < end && (await gameOf()) !== game;) await bot.sleep(60);
    await bot.sleep(900);
    if (kind === 'toku') await toku(arg);
    if (kind === 'drill') await drill(arg); else await plays(game, kind === 'toku' ? 1 : Number(arg || 1), g0);
    // ホームへ、子どもが使う道で もどる
    const n0 = taps;
    if (game === 'zuba') { await tap('map', { wait: 3000 }); await bot.waitScene(page, 'home', 6000); await bot.sleep(1500); await tap('back'); } else await tap('quit', { wait: 3000 });
    for (const end = Date.now() + 8000; Date.now() < end && (await gameOf()) !== 'launcher';) await bot.sleep(80);
    await bot.sleep(700);
    await shot('home-after-' + kind);
    const s2 = await bot.state(page);
    log(`ホームへ もどる: ${taps - n0} タップ・scene=${s2 && s2.scene} @${at()} :: ${await text('#home')}`);
    await bot.sleep(Math.min(look, timeLeft()));
  }

  // ---- ゲームへ
  if (then && timeLeft() > 3000) {
    await bot.sleep(Math.min(persona.menuDelay(), timeLeft()));
    if (await enter('game-' + then)) {
      log('ゲームへ: ' + then);
      await bot.sleep(1200);
      await playDefault();
    } else log('game-' + then + ' のボタンが無い');
    return;
  }
  // ホームで終わる：残りは何もしない（既定のボットに任せると、見えているボタンを押してゲームへ行ってしまう）
  await bot.sleep(Math.min(1000, timeLeft()));
};
