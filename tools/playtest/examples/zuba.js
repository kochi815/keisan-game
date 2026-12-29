'use strict';
/*
 * ゲームA「ズバッと！ほしがえし」（zuba/）の進め方。
 *   node tools/playtest/run.js --url http://127.0.0.1:8080/zuba/ --persona aoi --player aoi --seconds 200 --video \
 *        --script tools/playtest/examples/zuba.js [--look 3500] [--map-every 2] [--visit flags,dress]
 *
 * 画面の流れ（zuba/index.html の頭のコメントも見る）：
 *   タイトル（start）→ 主人公を まだ えらんでいない子だけ pick（hero-girl / hero-boy / hero-fox / hero-kage。左上の back は ランチャーへ）→ はじめての子は そのまま最初の合戦／2回目からは 地図（home）
 *   →「しゅっぱつ！」（battle）→ 合戦（play）→ 結果（result）
 *   ランチャーから来たとき（?from=launcher）はタイトルを出さず、すぐ pick か home（はじめての子は合戦）になる
 *   もらったものがある回は、結果の前に画面いっぱいの「もらった！」（scene 'present'。problem は null）。撮って、--gaze ms（既定 1500）眺めて、「つぎへ」（act present-ok）を押す（押すまで消えない）。
 *     「もとに もどす」（present-back。その場所に何か付けていたときだけ）は、--unwear 1 のときだけ押す
 *   強敵：はじめて会えるようになった回の結果は、大きいボタンが2つ（#dareBig ＝ strong と #retry）。地図でも「強敵に挑む！」（strong。押すと すぐ始まる）と「出陣！」（battle）の2択
 *   負けた回（はたが0本・点が足りない・強敵）は、門が閉まって大将が「まだまだだな！」と言ってから（約 3.4 秒）結果
 *   結果の大きいボタン（#retry。指のあるテンキーの位置）は、回によって役が変わる：retry（「つぎへ」）／again（「もう1回」「もう1回 ねらう」）／strong（強敵に負けた回の「もう1回 挑む！」）／
 *     naoshi（取れなかった回の「なおして とる！」）／map（国を取った回の「ちずを 見る！」）。小さいボタン：map・again・retry のうち、大きいボタンに無いもの
 *   まちがえた問題があると、左に「きょうの なおし」と naoshi（「なおす」）が出る。押すと場面が naoshi（問題は shared/naoshi.js が出す）になり、終わると result にもどる
 *
 * 既定の進め方（--script なし）との違い：
 *   - 結果の画面を子どもが眺める時間（--look ms。既定 3500）だけ待ってから、大きいボタンを押す（＝子どもが押すボタン。
 *     国を取ったあとは地図へ行き、塗りかわる所を見てから「しゅつじん！」）。既定のボットは いつも retry を押すので、地図を通らない
 *   - --hero fox：主人公を決める（省くと、あおい役は girl・ゆき役は kage・ほかは boy）。--nao 0〜1：「なおす」を押す割合（既定 0.5。取れなかった回の「なおして とる！」は必ず押す）
 *   - --waza flame：必殺技を、ボタンでなく 右上の「勢い」の炎を おして出す（--waza 0 で撃たない）
 *   - --strong 1：強敵に いどめるときは いどむ（結果の「強敵に挑む」strong・地図の「強敵」の札 → 出陣。負けても もう1回）
 *   - --map-every N：N 回に 1 回は、結果から「ちずへ」（map）で地図にもどってから次の合戦へ進む
 *   - --visit flags,dress：地図に来たとき、旗ちょう（flags）・きがえ（dress）を1回ずつ のぞいて、もどる（back）
 *   - --gaze ms：「もらった！」を眺める時間（既定 1500）
 *   - --pick a|b|0〜1：「どっちを 切る？」で えらぶほう（a 大物・b 群れ・数なら 大物の割合。既定 0.5）。1〜2 秒 見くらべてから、大物は札を押し、群れは そのまま答えを打つ。--level hard|exam は run.js のほう（むずかしさを自分で選んだ小5）
 *   - 画面を撮る：present-N.jpg（もらった！）・shots/result-N.jpg（出た直後）・result-N-after.jpg（押す直前）・home-N.jpg（地図に来て 0.9 秒後）・
 *     home-N-after.jpg（押す直前）・title.jpg・flags.jpg・dress.jpg
 *
 * 確かめてある名前：
 *   scene  title / pick / naoshi / home / flags / dress / play / pause / result / present（もらった！）
 *   act    start / battle / retry / again / map / strong / present-ok / present-back / tab-<c|h|k|o|r|p|w|s|t|hero>（きがえの たな）/ pause / resume / quit（合戦をやめて地図へ。ここでは押さない）/
 *          pick-a・pick-b（合戦中の「どっちを 切る？」。problem.pick が 'ask' の間だけ）/ lv-auto・lv-hard・lv-exam（地図：むずかしさ。小5だけ）/ back（図鑑・きがえ → 地図。地図とタイトルでは ランチャーへ戻るので、押さない）/ kuni / stage / flags / dress / wear /
 *          lap（2しゅうめ から：前の しゅう の地図を見る。押さない）/ next（つぎの しゅう が始まる場面の「うけて たつ！」）
 * 2しゅうめ のステージは kusa1_2 のように「_しゅう」が付く（?stage=kusa1_2 でも開ける）。8国を取り終えた保存は tools/seed-profile.js --days 8 以上で作れる。
 * 結果のボタンは、出てすぐは押せない（0.5秒。国とり・自己ベスト・おうかん・なかま・全問正解・開いたものがある回は 0.9秒。0.4秒より短い間でたたき続けている間は、
 * 指が 0.75秒 止まるまで。長くても 5秒）。--look を 1000 より短くすると、押しても反応しないことがある（不具合ではない）。
 * 合戦の幕：群れ（saki 先ぶれ・van 先陣・melee 大乱戦）・duel 一騎打ち・rush 流星タイム・gen 総大将（いつも さいご）。順番の型は毎回かわる（zuba/plan.js。battle イベントの plan・acts・odd）。
 *   草原の とりで2つ（kusa1・kusa2）だけ 大乱戦の無い短い合戦。約1割で「今日はちがう」（odd：ran 乱入・kin 金の群れ・yoru 夜の見回り）。
 * 長さの目安：あおい役・ゆき役で 105〜135 秒（短い合戦は 75〜105 秒）、ゆっくりな子の役で 170 秒まで。
 * 1回の実行は 215 秒まで（slot.sh の決まり）なので、何合戦も続けて見るときは --profile-dir で保存を持ち越して、何回かに分ける。
 * 「次の日」は --day-offset 1（タイトルに「きのうの つづき」と「きょう もどってくる：n人」が出る）。
 * ステージを固定するなら URL に ?stage=kusa3 など（zuba/stages.js。地図を通らず、タイトル → その合戦 → 結果 → もう1回）。
 * 進み具合はゲームのイベントで分かる：battle { n, stage, plan, acts, odd } / wave { kind, hits }（群れが入ってきた）/ kuzure（群れが からっぽ）/
 *   danger { n, kind: charge|front|boss, ms }（「来るぞ」：突撃・前線・大技）→ pushback（はねかえした）か flag { left, kind }（はたが1本たおれた）/ flagup（10 れんぞくで はたが もどった）/
 *   （danger の soft: true ＝ ゆっくりな子の、はじめから青い輪。ms は 0）/ pick { state: ask|a|b|none }（どっちを 切る？）/ lure（かんたんな式で止まって、敵が寄ってきた）/ hot { heat }（小5：6問つづけて一発・速いと、その合戦の中で本気度が上がる。「敵も 本気になってきた！」は1合戦に1回）/ brisk { n }（はじめての合戦の おまかせの小5：はじめの3問が一発で速いので、4問目から 軽い出し方を やめた）/ idle { kind: 'scene:attack' … }（6 秒をこえて考えている間の場面）/
 *   waza { state: ready|fire, n }（必殺技）/ step { n }（まちがえて 敵が1歩 来た）/ held（自分で直して ふみとどまった）/ hold（輪が青くなって まっている）/ pinch { on }（はたが のこり1本）/ reverse（ぎゃくてん）/ last { state: in|one|win|lose }（さいごの しょうぶ）/ boss { state: in|turn|clash|todome|down } / rush / melee / nige / kuni { id } / unlock / lap / crown / odai / take（なおして とりでを取った）/
 *   correct { word（ほめ言葉。kiwa ＝ 極）, how（一発 one・自分で直した self・考え方を見て seen・写した copy）, asked, speed 0〜3, rank, help, heavy, left（群れの のこり 0〜1）} / result { stage, stars, star3（0 ＝ まだ取れていない）, won, own, flags, threat, parry, waza, plan, odd, head, … } / quit。
 *   stats.phase は saki / van / duel / rush / melee / gen / last（さいごの しょうぶ）/ fin。stats.step・pinch・heat（本気度）・strong・left（強敵の体力）・pts（取れるかどうかの点）。stats.flags（はた）・stats.wave（群れの のこり）・stats.danger・stats.waza（ボタンが出ているか）。
 * 名前が合わなくなると、同じ所で 0.3 秒おきに空回りして時間切れになる（summary.txt の「押したボタン」と「場面ごとの時間」で分かる）。
 */
module.exports = async ({ page, bot, persona, log, session, timeLeft, args }) => {
  const look = args.look != null ? Number(args.look) : 3500;
  const mapEvery = Number(args.mapEvery || 0);
  const visit = String(args.visit || '').split(',').filter(Boolean);
  const gaze = args.gaze != null ? Number(args.gaze) : 1500;
  const pick = args.pick == null ? 0.5 : args.pick === 'a' ? 1 : args.pick === 'b' ? 0 : Number(args.pick);
  let pickOn = 0;
  let gifts = 0, battles = 0, homes = 0, titleShot = false, wazaAt = 0, naoDone = 0, naoN = 0;
  const naoRate = args.nao != null ? Number(args.nao) : 0.5;
  const lapShow = () => page.evaluate(() => { const el = document.getElementById('lapShow'); return !!el && el.classList.contains('zb-on'); });
  const bigAct = () => page.evaluate(() => { const el = document.getElementById('retry'); return el ? el.getAttribute('data-kg-act') : 'retry'; });
  while (timeLeft() > 500) {
    const st = await bot.state(page);
    const scene = st ? st.scene : null;
    if (scene === 'pick') {                             // だれで たたかう？
      await bot.sleep(Math.min(1500, timeLeft()));
      await session.shot('pick');
      const who = args.hero || (/^aoi/.test(args.player || args.persona || '') ? 'girl' : /^yuki/.test(args.player || args.persona || '') ? 'kage' : 'boy');
      if (!(await bot.tapAct(page, 'hero-' + who))) await bot.sleep(300);
      await bot.sleep(400);
      await session.shot('pick-after');
      await bot.sleep(700);
      continue;
    }
    if (scene === 'present') {                          // もらった！：「つぎへ」を押すまで消えない
      await bot.sleep(Math.min(900, timeLeft()));
      await session.shot(`present-${++gifts}`);
      await bot.sleep(Math.min(gaze, timeLeft()));
      if (!(args.unwear && await bot.tapAct(page, 'present-back'))) await bot.tapAct(page, 'present-ok', { wait: 1500 });
      await bot.sleep(250);
      continue;
    }
    if (scene === 'naoshi') {                           // きょうの なおし：1問ずつ解き直す
      if (st.problem && st.accepting) {
        if (naoN++ === 0) await session.shot(`naoshi-${battles}`);
        await bot.playProblems(page, persona, { until: { ms: timeLeft(), scene: 'result', fn: (x) => !!x && x.scene === 'present' } });
      } else await bot.sleep(120);
      continue;
    }
    if (st && st.problem && st.accepting) {
      // 合戦：結果の画面になるまで解く
      if (st.problem.pick === 'ask') {                 // どっちを 切る？：見くらべて えらぶ
        if (!pickOn) { pickOn = Math.random() < pick ? 1 : 2; await bot.sleep(1000 + Math.random() * 1100); if (Number(args.shotPick || 1)) await session.shot(`pick-${battles + 1}`); if (pickOn === 1 && (await bot.tapAct(page, 'pick-a'))) log('どっち：大物'); continue; }
      } else pickOn = 0;
      // 必殺技のボタン（いきおいが満タンで出る）が光ったら、1〜3 秒後に押す。--waza 0 で押さない（使わなかったぶんは とどめに乗る）
      if (args.waza !== '0' && st.stats && st.stats.waza) {
        if (!wazaAt) wazaAt = Date.now() + 800 + Math.random() * 1800;
        else if (Date.now() >= wazaAt) {
          wazaAt = 0;
          if (args.waza === 'flame') {                  // 右上の「勢い」の炎を おす（ボタンと同じはたらき）
            const at = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(), u = window.ZB.Field.u, left = document.getElementById('app').getAttribute('data-side') === 'left'; return { x: r.right - (left ? 170 : 110) * u, y: r.top + 32 * u }; });
            await page.touchscreen.tap(at.x, at.y); log('必殺技（炎）');
          } else if (await bot.tapAct(page, 'waza')) log('必殺技');
        }
      } else wazaAt = 0;
      const r = await bot.playProblems(page, persona, { until: { ms: timeLeft(), scene: 'result', fn: (x) => !!x && x.scene === 'present' || !!(x && x.problem && x.problem.pick === 'ask' && !pickOn) || args.waza !== '0' && !!(x && x.stats && x.stats.waza && x.problem && (!wazaAt || Date.now() >= wazaAt)) } });
      if (r.reason === 'until') continue;
      log(`合戦 ${battles + 1}: ${r.reason}（${r.solved} 問）`);
      if (r.reason === 'stalled') await bot.tapAct(page, r.acts[0]);        // 合戦の途中で止まって、押せるボタンが出ている
      if (r.reason === 'stuck') await bot.sleep(Math.min(2000, timeLeft()));  // 進めない問題：入れ替わるのを待つ
      continue;
    }
    if (scene === 'result' && naoDone === battles && battles > 0) {      // なおしから もどってきた：もう1回 ながめて、大きいボタン
      naoDone = -1; naoN = 0;
      await bot.sleep(Math.min(900, timeLeft()));
      await session.shot(`result-${battles}-nao`);
      await bot.sleep(Math.min(1200, timeLeft()));
      const b2 = await bigAct();
      log(`なおしのあと: 大きいボタン＝${b2}`);
      if (!(await bot.tapAct(page, b2))) await bot.tapAct(page, 'map');
      await bot.sleep(300);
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
      const canNao = await page.evaluate(() => !!document.querySelector('#resNao [data-kg-act="naoshi"]'));
      if (big === 'naoshi' || (canNao && Math.random() < naoRate)) {
        log(`結果 ${battles}: なおし（大きいボタン＝${big}）`);
        if (await bot.tapAct(page, 'naoshi', { wait: 4200 })) { naoDone = battles; naoN = 0; await bot.sleep(700); continue; }
      }
      if (args.strong && big !== 'strong') {              // 強敵に いどめる：小さいほうの赤いボタン
        const s = await page.evaluate(() => Array.prototype.some.call(document.querySelectorAll('#resBtns [data-kg-act="strong"]'), (e) => e.offsetParent));
        if (s && (await bot.tapAct(page, 'strong'))) { log(`結果 ${battles}: 強敵に挑む`); await bot.sleep(300); continue; }
      }
      const viaMap = big === 'map' || (mapEvery > 0 && battles % mapEvery === 0);
      log(`結果 ${battles}: ${viaMap ? 'ちずへ' : 'つぎの合戦へ'}（大きいボタン＝${big}）`);
      if (!(await bot.tapAct(page, viaMap ? 'map' : big))) await bot.tapAct(page, viaMap ? 'retry' : 'map');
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
      if (args.strong && (await page.evaluate(() => { const b = document.getElementById('goFoe'); return !!b && !!b.offsetParent; }))) { if (await bot.tapAct(page, 'strong')) { log('地図: 強敵に挑む'); await bot.sleep(300); continue; } }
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
