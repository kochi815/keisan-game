#!/usr/bin/env node
'use strict';
/*
 * プレイテストの CLI。
 *
 *   node tools/playtest/run.js --url <ゲームのURL> --persona aoi --player aoi --minutes 3 \
 *        --viewport ipad --seed 1 --out <dir> [--video] [--script <ナビゲーション.js>] [--plays <回>]
 *
 * 詳しくは README.md。
 *
 * 終わり方：制限時間（--minutes / --seconds）か --plays の回数の早いほうで、進め方（--script・既定）が戻り、集計する。
 * 進め方が制限時間の 15 秒後になっても戻らなければ、ページを閉じて、そこまでの記録で要約を書く（終了コード 1）。
 * ページへの問い合わせと終了処理の各段にも時間切れがある（lib/session.js の冒頭）。どの場合も summary.txt と run.json は書く。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const bot = require('./bot');

const HELP = `使い方: node tools/playtest/run.js --url <URL> [オプション]

  --url <URL>          ゲームのページ（必須）
  --persona <名前>     aoi | yuki | aoi_slow | yuki_slow | aoi_wait | yuki_wait | aoi_more | yuki_more | fast | slow | copy | careless | mash | idle（既定 aoi）
                       *_wait ＝ 手が止まっても、ヒントを押さずに待つ子／*_more ＝ よくまちがえ、そのたびに「もっと」を押して考え方を全部読む子
                       copy ＝ でたらめに押して、出た答えを写す子（既定のプレイヤー aoi）／careless ＝ 速いが4回に1回まちがえ、自分で直す子（既定 yuki）
                       aoi_slow / yuki_slow は、同じ子で「流暢の目安より遅い」場合。調整は速い子・遅い子の両方で確かめる
  --player <id>        aoi | yuki | guest。localStorage の kg1:current に入れる
                       （既定：persona が aoi / aoi_slow なら aoi、yuki / yuki_slow なら yuki、ほかは guest）
  --minutes <分>       遊ぶ時間（既定 3）。--seconds でも指定できる
  --plays <回>         ゲームの result イベントがこの回数に届いたら終わる（同じ子が N プレイ。結果の画面を --linger ms 眺めてから）。
                       --minutes / --seconds と、どちらか早いほうで終わる。プレイごとの表は summary.txt の「プレイごと」と plays.txt
  --linger <ms>        --plays の回数に届いてから終わるまで（既定 2500）
  --viewport <名前>    ipad(1180x820) | ipad-old(1024x768) | ipad-safari(1180x700) | ipad-pro(1366x1024) | ipad-mini(1133x744) | 幅x高さ
  --seed <数>          ペルソナの乱数の種（既定 1）
  --out <dir>          出力先（既定は一時フォルダ <tmp>/kg-playtest/<日時>-<persona>。リポジトリの中には作らない）
  --video              録画する（video.webm と、そこから作る一覧画像。冒頭の白黒の点滅は時刻合わせの合図）
  --dpr <数>           deviceScaleFactor（既定 1。見せる用の撮影は 2）
  --prefer <a,b,…>     既定の進め方で、先に押す data-kg-act の名前（例 --prefer game-nobori,drills）
  --script <file.js>   ゲーム別の進め方。module.exports = async ({ page, bot, persona, log, session, timeLeft, playDefault, args }) => { … }
  --profile-dir <dir>  localStorage とボットの記憶を保存・復元する（何回も遊んだ子の状態を再現）
  --reset              profile-dir の中身を使わず、まっさらから始める（終了時に上書き）
  --day-offset <日>    ページの時計を何日か進める（「次の日」の再現。小数も可）
  --sessions <回>      続けて何回も遊ぶ（毎回ブラウザを開き直し、保存を持ち越す。出力は <out>/s01, s02, …）
  --day-step <日>      --sessions のとき、1回ごとに時計を何日進めるか（既定 0。1 なら毎日1回ずつ遊んだことになる）
  --level <段>         むずかしさ：auto | hard | exam（KG.Learn.setLevel で、遊ぶ前に保存へ書く。小5のプレイヤーだけ）
  --hint <0〜1>        手が止まった問題で、ヒントボタンを押す割合（aoi_slow / yuki_slow だけ。既定 0.35 / 0.4。0 で押さない）
  --fork <どちら>      分かれ道（state().fork）で選ぶほう：hard | easy | mix（既定。半々）| 0〜1（むずかしいほうの割合）
  --hold <0〜1>        押している時間つきのタップにする割合（既定 0.15。0 で全部 page.touchscreen.tap）
  --rollover <0〜1>    前のキーを離す前に次のキーを押す割合（既定 0。2本指で速く打つ子の再現）
  --shot-every <秒>    定期撮影の間隔（既定 10。0 でなし）
  --no-bursts          正解の瞬間などの連写をしない
  --headed             ブラウザを表示する
  --quiet              進行を表示しない

  node tools/playtest/run.js --report <dir>   すでにある <dir>/run.json から要約を作り直す（遊び直さない）
`;

function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const s = argv[i];
    if (!s.startsWith('--')) { a._.push(s); continue; }
    const eq = s.indexOf('=');
    const k = (eq < 0 ? s.slice(2) : s.slice(2, eq)).replace(/-([a-z])/g, (m, c) => c.toUpperCase());
    if (eq >= 0) a[k] = s.slice(eq + 1);
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) a[k] = argv[++i];
    else a[k] = true;
  }
  return a;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}

const str = (v, d) => (v == null || v === true ? d : String(v));
const numArg = (v, d) => (v == null || v === true ? d : Number(v));

let current = null;    // 実行中のセッション（中断されたとき、ここまでの結果をまとめるため）
let stopping = false;
// 進め方（--script・既定）が、制限時間を過ぎても戻ってこないときの見張り：GRACE 待ってページを閉じ、さらに ABANDON 待っても
// 戻らなければ、待つのをやめて集計へ進む（ページをまたぐ実行でも、必ず要約まで出して終わる）
const GRACE_MS = 15000;
const ABANDON_MS = 8000;

// 保存（localStorage の中身）の中の子に、むずかしさ（KG.Learn.setLevel）を書いておく。保存が無ければ、はじめての子を1人作る。
// ゲームが読む前の控えを書きかえるだけなので、「選んでから遊びに来た」のと同じ
function withLevel(storage, id, level) {
  const root = path.join(__dirname, '../..');
  const L = require(path.join(root, 'shared/learn.js')), Store = require(path.join(root, 'shared/store.js'));
  if (typeof L.setLevel !== 'function') throw new Error('--level：KG.Learn.setLevel がまだありません（shared/learn.js）');
  const out = Object.assign({}, storage || {});
  Store._useStorage({ getItem: (k) => (k in out ? out[k] : null), setItem: (k, v) => { out[k] = String(v); }, removeItem: (k) => { delete out[k]; } });
  const p = Store.load(id);
  if (!p.learn || !p.learn.skills) p.learn = L.create(p.grade);
  L.setLevel(p.learn, level);
  Store.save(p);
  Store.flush();
  return out;
}

/** 1回ぶん遊ぶ。→ { run, rep, failure } */
async function runOnce(c) {
  // 前回までの状態（保存データと、ボットが「見たことのある問題」）
  let storage = null;
  let memory = null;
  if (c.profileDir && !c.reset) {
    storage = readJson(path.join(c.profileDir, 'localStorage.json'));
    memory = readJson(path.join(c.profileDir, `bot-memory-${c.personaName}.json`));
  }
  if (c.level) storage = withLevel(storage, c.player, c.level);
  const base = bot.PERSONAS[c.personaName];
  const overrides = c.hint != null && base && base.hint ? { hint: Object.assign({}, base.hint, { press: c.hint }) } : undefined;
  const persona = bot.persona(c.personaName, { seed: c.seed, memory: memory || undefined, overrides });
  const s = await bot.launch({
    viewport: c.viewport, dpr: c.dpr, out: c.out, video: c.video, player: c.player, storage, dayOffset: c.dayOffset,
    shotEvery: c.shotEvery, bursts: c.bursts, fork: c.fork, headless: c.headless, verbose: !c.quiet,
  });
  current = s;
  const log = (m) => s.log(String(m));
  // いつ終わるか：c.ms たったら。--plays があれば、result イベントがその回数に届いたときも（どちらか早いほう）
  s.stopAfter({ ms: c.ms, plays: c.plays, lingerMs: c.linger });
  let failure = null;
  let ranOut = null;      // 決めた時間のうちに、進め方が最後まで行けなかった（ゆっくりな役で合戦が終わらない、など。失敗ではない）
  let overrun = null;     // 制限時間を過ぎても進め方が戻らなかったときの記録
  let scriptName = `既定（問題が出ていれば解く。出ていなければ ${(c.prefer || []).concat(['start', 'play', 'next', 'retry', 'ok', 'continue', 'resume', 'battle']).join(' / ')} の順に押す）`;
  const body = (async () => {
    await s.goto(c.url);
    const timeLeft = () => s.timeLeft();
    const playDefault = (o) => bot.playDefault(s.page, persona, Object.assign({ ms: timeLeft(), hold: c.hold, rollover: c.rollover, player: c.player, prefer: c.prefer }, o || {}));
    if (c.script) {
      const file = path.resolve(c.script);
      scriptName = `スクリプト ${path.relative(process.cwd(), file)}`;
      const fn = require(file);
      if (typeof fn !== 'function') throw new Error(`${file} は関数を export していません`);
      await fn({ page: s.page, bot, persona, log, session: s, timeLeft, playDefault, args: c.args, hold: c.hold, rollover: c.rollover });
    } else {
      await playDefault();
    }
  })().catch((e) => {
    if (e && e.outOfTime && !stopping && !overrun) {
      ranOut = { T: Math.round(s.T()), scene: e.scene || s.obs.scene };
      s.log(`決めた時間になったので、進め方をここで終える（場面 ${ranOut.scene}）`);
      return;
    }
    failure = e;
    if (!stopping && !overrun) s.log(`実行中のエラー: ${e && e.stack ? e.stack : e}`);
  });
  // 見張り：制限時間（plays で早まることもある）を過ぎて GRACE たっても戻らなければ、ページを閉じて集計へ進む
  let settled = false;
  body.then(() => { settled = true; });
  while (!settled) {
    await Promise.race([body, bot.sleep(250)]);
    if (settled || s.T() < s.stopAt + GRACE_MS) continue;
    overrun = { T: Math.round(s.T()), over: Math.round(s.T() - s.stopAt), scene: s.obs.scene, op: s.op ? `${s.op.what}（${Math.round(s.T() - s.op.T)}ms 前から返事待ち）` : null };
    s.log(`! 制限時間を ${(overrun.over / 1000).toFixed(1)} 秒過ぎても進め方が戻ってこない（場面 ${overrun.scene}${overrun.op ? '、' + overrun.op : ''}）。ページを閉じて集計する`);
    s.page.close().catch(() => {});
    await Promise.race([body, bot.sleep(ABANDON_MS)]);
    if (!settled) s.log('! ページを閉じても進め方が戻らない。待つのをやめて集計する');
    break;
  }

  // ゲームが保存を書き終えるのを少し待つ（saveSoon は1秒後）
  if (!s.pageClosed) await bot.sleep(1300);
  const run = await s.finish({ persona: bot.describe(persona), script: scriptName, args: { hold: c.hold, rollover: c.rollover, minutes: c.ms / 60000, plays: c.plays || null } });
  current = null;
  if (ranOut) run.outOfTime = ranOut;
  if (overrun) run.errors.push({ T: overrun.T, kind: 'ボットの時間切れ', text: `制限時間を過ぎても進め方（${scriptName}）が戻らなかったので、ページを閉じて集計した${overrun.op ? '：' + overrun.op : ''}`, scene: overrun.scene });
  else if (failure && !stopping) run.errors.push({ T: run.durationMs, kind: 'ボットの実行エラー', text: String(failure && failure.message ? failure.message : failure), scene: null });
  const rep = bot.report(run, { out: c.out });

  if (c.profileDir) {
    fs.mkdirSync(c.profileDir, { recursive: true });
    if (run.storage) fs.writeFileSync(path.join(c.profileDir, 'localStorage.json'), JSON.stringify(run.storage, null, 1));
    fs.writeFileSync(path.join(c.profileDir, `bot-memory-${c.personaName}.json`), JSON.stringify(persona.memory));
    const hist = readJson(path.join(c.profileDir, 'history.json')) || [];
    const A = rep.analysis;
    hist.push({ at: run.startedAt, dayOffset: c.dayOffset, persona: c.personaName, seed: c.seed, url: run.url, minutes: c.ms / 60000, solved: A.solved, acc: A.acc, avgMs: A.time.mean, perMin: A.perMin, comboMax: A.combo.max, out: c.out });
    fs.writeFileSync(path.join(c.profileDir, 'history.json'), JSON.stringify(hist, null, 1));
  }
  return { run, rep, failure: overrun ? new Error('時間切れ') : failure && !stopping ? failure : null };
}

// 何回も遊んだときの推移（1回1行）
function seriesTable(rows) {
  const f = (x, d) => (x == null || isNaN(x) ? '-' : Number(x).toFixed(d));
  const L = ['回  日    解いた  1分あたり  初回正答  平均秒   sure/easy/core/hard  復習  コンボ最大  入力不可  エラー  フォルダ'];
  for (const r of rows) {
    const A = r.A;
    const t = A.tiers;
    const n = (k) => (t[k] ? t[k].n : 0);
    L.push(`${String(r.i).padStart(2)}  +${f(r.dayOffset, 1).padStart(4)}  ${String(A.solved).padStart(5)}  ${f(A.perMin, 1).padStart(8)}  ${(A.acc == null ? '-' : Math.round(A.acc * 100) + '%').padStart(7)}  ${f(A.time.mean / 1000, 1).padStart(6)}   ${`${n('sure')}/${n('easy')}/${n('core')}/${n('hard')}`.padStart(18)}  ${String(A.review).padStart(4)}  ${String(A.combo.max).padStart(8)}  ${(A.playMs ? Math.round(A.blocked.total / A.playMs * 100) + '%' : '-').padStart(7)}  ${String(r.errors).padStart(5)}  ${r.dir}`);
  }
  return L.join('\n') + '\n';
}

// 何回も遊んだときの、プレイごとの表（ゲームの result イベント1つが1行。回をまたいで通し番号）
function seriesPlays(rows) {
  const all = [];
  for (const r of rows) for (const p of (r.A.plays || [])) all.push(Object.assign({ session: r.i, dayOffset: r.dayOffset }, p));
  return all.length ? '\nプレイごと（ゲームの result イベントから。回＝上の表の回）\n' + bot.playsTable(all, { session: true }) : '';
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.report && args.report !== true) {
    // 集計の作り直し：run.json はそのまま、summary.txt・problems.txt・timeline.txt を書き直す
    const dir = path.resolve(String(args.report));
    const run = readJson(path.join(dir, 'run.json'));
    if (!run) throw new Error(`${path.join(dir, 'run.json')} が読めません`);
    delete run.analysis;
    console.log(bot.report(run, { out: dir, keepStorage: true }).text);
    return;
  }
  if (args.help || !args.url || args.url === true) {
    console.log(HELP);
    process.exit(args.help ? 0 : 2);
  }
  const personaName = str(args.persona, 'aoi');
  const ms = args.seconds != null ? Number(args.seconds) * 1000 : numArg(args.minutes, 3) * 60000;
  if (!(ms > 0)) throw new Error('--minutes / --seconds が正しくありません');
  const sessions = Math.max(1, Math.round(numArg(args.sessions, 1)));
  const out = path.resolve(str(args.out, path.join(os.tmpdir(), 'kg-playtest', `${stamp()}-${personaName}`)));
  const base = {
    url: String(args.url), personaName, ms, args,
    seed: numArg(args.seed, 1),
    player: str(args.player, bot.playerOf(personaName)),
    plays: args.plays != null && args.plays !== true ? Math.max(1, Math.round(Number(args.plays))) : 0,
    linger: args.linger != null && args.linger !== true ? Number(args.linger) : undefined,
    viewport: str(args.viewport, 'ipad'), dpr: numArg(args.dpr, 1),
    video: !!args.video, script: str(args.script, null),
    prefer: args.prefer && args.prefer !== true ? String(args.prefer).split(',').map((x) => x.trim()).filter(Boolean) : [],
    // 何回も遊ぶときは保存の持ち越しが要る。指定が無ければ出力先の中に置く
    profileDir: args.profileDir && args.profileDir !== true ? path.resolve(String(args.profileDir)) : (sessions > 1 ? path.join(out, 'profile') : null),
    reset: !!args.reset, dayOffset: numArg(args.dayOffset, 0),
    fork: args.fork == null || args.fork === true ? 'mix' : isNaN(Number(args.fork)) ? String(args.fork) : Number(args.fork),
    hint: args.hint != null && args.hint !== true ? Number(args.hint) : null,
    level: args.level != null && args.level !== true ? String(args.level) : null,
    hold: args.hold != null ? Number(args.hold) : undefined, rollover: args.rollover != null ? Number(args.rollover) : undefined,
    shotEvery: numArg(args.shotEvery, 10), bursts: !args.noBursts, headless: !args.headed, quiet: !!args.quiet,
  };

  const onSignal = () => {
    if (stopping) process.exit(130);
    stopping = true;
    if (current) { current.log('中断：ここまでの結果をまとめます'); current.page.close().catch(() => {}); }
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  // 最後の砦：集計や録画の変換まで止まっても、プロセスが残り続けないようにする（ふつうは届かない）
  const hard = setTimeout(() => { console.error('プレイテストが終わらないので、強制終了します'); process.exit(3); }, sessions * (ms + 240000));
  if (hard.unref) hard.unref();

  let failed = false;
  if (sessions === 1) {
    const r = await runOnce(Object.assign({}, base, { out }));
    failed = !!r.failure;
    console.log('');
    console.log(r.rep.text);
    console.log(`出力: ${out}`);
    console.log(`  ${path.join(out, 'summary.txt')}   要約（いま表示したもの）`);
    console.log(`  ${path.join(out, 'problems.txt')}  1問1行の一覧`);
    console.log(`  ${path.join(out, 'timeline.txt')}  起きたことを時刻順に`);
    console.log(`  ${path.join(out, 'run.json')}      すべての記録`);
    if (r.rep.analysis.plays && r.rep.analysis.plays.length) console.log(`  ${path.join(out, 'plays.txt')}     プレイごとの表（result イベント ${r.rep.analysis.plays.filter((x) => x.done).length} 回）`);
  } else {
    const rows = [];
    const dayStep = numArg(args.dayStep, 0);
    for (let i = 0; i < sessions && !stopping; i++) {
      const dir = `s${String(i + 1).padStart(2, '0')}`;
      const c = Object.assign({}, base, { out: path.join(out, dir), seed: base.seed + i, dayOffset: base.dayOffset + i * dayStep, reset: base.reset && i === 0 });
      if (!base.quiet) console.log(`\n===== ${i + 1}/${sessions} 回目（+${c.dayOffset} 日、seed ${c.seed}）=====`);
      const r = await runOnce(c);
      if (r.failure) failed = true;
      rows.push({ i: i + 1, dayOffset: c.dayOffset, dir, A: r.rep.analysis, errors: r.run.errors.length + Object.keys(r.run.hook).length });
      fs.writeFileSync(path.join(out, 'series.txt'), seriesTable(rows) + seriesPlays(rows));
    }
    console.log('');
    console.log(seriesTable(rows) + seriesPlays(rows));
    console.log(`出力: ${out}`);
    console.log(`  ${path.join(out, 'series.txt')}   各回の要約は sNN/summary.txt`);
  }
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e && e.stack ? e.stack : e);
  process.exit(1);
});
