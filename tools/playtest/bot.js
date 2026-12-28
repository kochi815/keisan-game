'use strict';
/*
 * プレイテスト用ボットのライブラリ（入口）。
 * 「あおい役」「ゆき役」が iPad の画面サイズで実際に画面をタッチして遊び、その記録と画像を残す。
 * ゲーム側に求めるのは docs/ARCHITECTURE.md「7. テスト用のフック」の契約だけ。
 *
 *   const bot = require('./tools/playtest/bot');
 *   const s = await bot.launch({ viewport: 'ipad', out: '/tmp/x', video: true, player: 'aoi' });
 *   await s.goto('http://127.0.0.1:8103/dev/stub-game.html');
 *   const aoi = bot.persona('aoi', { seed: 1 });
 *   await bot.tapAct(s.page, 'start', { wait: 3000 });
 *   await bot.playProblems(s.page, aoi, { until: { ms: 30000 } });   // 本物のタッチで解く（ゲームの関数は呼ばない）
 *   const run = await s.finish({ persona: bot.describe(aoi) });
 *   console.log(bot.report(run).text);
 *
 * いつ終わるかを決めるなら s.stopAfter({ ms, plays })：ms たつか、ゲームの result イベントが plays 回に届いたら、
 * playProblems / playDefault が戻る（残りは s.timeLeft()）。ペルソナは aoi / yuki / aoi_slow / yuki_slow / fast / slow / copy / careless / mash / idle。
 * 第8版：copy ＝ 答えを写すだけの子、careless ＝ うっかりの子。「本番」（problem.blind）は、最後まで打って「決定」を押す。分かれ道（state().fork）は launch の fork（run.js の --fork hard|easy|mix）で選ぶ。
 * 助けの段（KG.Help）：aoi_slow / yuki_slow は、手が止まると ときどきヒントボタンを押す（割合は persona の overrides.hint.press、run.js の --hint）。
 * 分数の打ちまちがいは、どの役も答えのわくを たたいて消す。見た段は run.problems[].help / helpBy、要約の「助けの段」に出る。
 * bot.playerOf('yuki_slow') は、そのペルソナが既定で使うプレイヤー（'yuki'）。
 *
 * 中身は lib/ に分けてある：
 *   personas.js … 子どもの時間と正答率のモデル（純粋なロジック）
 *   session.js  … ブラウザの起動・見張り・記録・撮影
 *   play.js     … 本物のタッチで解く／メニューを進める
 *   report.js   … 集計と要約
 *   sheets.js   … ffmpeg で一覧画像（コンタクトシート）
 *   inpage.js   … ページの中で動く観測用スクリプト
 */
const personas = require('./lib/personas');
const session = require('./lib/session');
const play = require('./lib/play');
const rep = require('./lib/report');
const sheets = require('./lib/sheets');

/** レポートに載せるペルソナの説明 */
function describe(p) {
  return { id: p.id, label: p.label, seed: p.seed, kind: p.kind, grade: p.grade, def: p.def, memory: p.memory };
}

module.exports = {
  // 起動と記録
  launch: session.launch,
  sessionOf: (page) => session.Session.of(page),
  VIEWPORTS: session.VIEWPORTS,
  BURST_OFFSETS: session.BURST_OFFSETS,
  // ペルソナ
  persona: personas.persona,
  PERSONAS: personas.DEFS,
  /** --player を省いたときのプレイヤー（aoi_slow → aoi、yuki_slow → yuki、fast などは guest） */
  playerOf: personas.playerOf,
  describe,
  // 遊ぶ
  playProblems: play.playProblems,
  playDefault: play.playDefault,
  tapAct: play.tapAct,
  visibleActs: play.visibleActs,
  waitScene: play.waitScene,
  /** いまの state()（読めなければ null）。スクリプトで場面を見て分岐するとき用 */
  state: async (page) => (await session.Session.of(page).poll()).st || null,
  // 撮影（セッションのメソッドを page から呼べるようにしたもの）
  shot: (page, name, opts) => session.Session.of(page).shot(name, opts),
  burst: (page, label, meta) => session.Session.of(page).burst(label, meta),
  // 一覧画像
  contactSheet: sheets.contactSheet,
  momentSheet: sheets.momentSheet,
  sheetFromImages: sheets.sheetFromImages,
  // 集計
  report: rep.report,
  analyze: rep.analyze,
  playsTable: rep.playsTable,
  HINTS: rep.HINTS,
  sleep: session.sleep,
};
