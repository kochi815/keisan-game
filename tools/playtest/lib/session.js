'use strict';
/*
 * セッション＝1回のプレイテスト。iPad 相当のブラウザを開き、ページの状態を見張って記録する。
 *
 * 時計の扱い：
 * - ボット側の時刻 T は「セッション開始からの ms」（Node の performance 時計）
 * - ページ側の時刻は performance.timeOrigin + performance.now()。ページ移動をまたいでも連続する
 * - 2つの時計のずれは poll のたびに測り、往復がいちばん短かった測定を採用する（NTP と同じ考え方）
 * これで「問題が出た時刻（ページの時計）＋考える時間」にタップを届ける、という予定が立てられる。
 *
 * 終わり方（ページをまたぐ実行でも、時間切れ・集計・後始末が確実に動くように）：
 * - stopAt：この時刻（T）を過ぎたら、遊ぶのをやめる（play.js の playProblems / playDefault が見る）。
 *   stopAfter({ ms, plays }) で決める。plays は「ゲームの result イベントがこの回数に届いたら、少し眺めて（linger）終わる」
 * - ページへの問い合わせ（状態の読み取り・タッチ・撮影）は、返事が来ないまま待ち続けない（within()）。
 *   ページの移動や再読み込みの最中は、ブラウザが返事をしないことがある。そのときは「読めなかった／送れなかった」として先へ進む
 * - finish() の各段も時間を区切る。どこかが止まっても、そこまでの記録で run を返す
 */
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const inpage = require('./inpage');
const sheets = require('./sheets');

const VIEWPORTS = {
  'ipad': { width: 1180, height: 820 },          // 10.9型（ホーム画面アプリ・全画面）
  'ipad-old': { width: 1024, height: 768 },      // 9.7型
  'ipad-safari': { width: 1180, height: 700 },   // Safari のタブバーで縦が削られた状態
  'ipad-pro': { width: 1366, height: 1024 },     // 12.9型
  'ipad-mini': { width: 1133, height: 744 },
};
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

const nowAbs = () => performance.timeOrigin + performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const tick = () => new Promise((r) => setImmediate(r));

const sessions = new WeakMap();
const POLL_FN = (q) => (window.__kgBot ? window.__kgBot.poll(q) : null);

const POLL_TIMEOUT = 4000;    // 状態の読み取りの返事を待つ上限
const TOUCH_TIMEOUT = 3000;   // タッチの送信の返事を待つ上限
const SHOT_TIMEOUT = 6000;    // 撮影の返事を待つ上限
const LINGER_MS = 2500;       // --plays の回数に届いてから、結果の画面を眺めて終わるまで

// 約束が ms 以内に片づかなければ reject する（もとの約束は放っておく。あとで片づいても何も起きない）
function within(promise, ms, what) {
  let timer = null;
  const guard = new Promise((_, reject) => { timer = setTimeout(() => { const e = new Error(`${what} の返事が ${ms}ms 来ない`); e.timedOut = true; reject(e); }, ms); });
  return Promise.race([Promise.resolve(promise), guard]).finally(() => clearTimeout(timer));
}

// 既定で連写する場面：最初の数回と、その後は一定回数ごと
const BURST_PLAN = {
  correct: { first: 3, every: 12 },
  miss: { first: 2, every: 10 },
  other: { first: 2, every: 0 },    // levelup / result / reveal など、ゲームが積んだその他のイベント
};
// correct と miss はボットがタップした瞬間に撮る。入力が無視されたという知らせ（xkey など）は、撮っても見る所が無い
const BURST_SKIP = { key: 1, problem: 1, scene: 1, correct: 1, miss: 1, xkey: 1, ignored: 1, guarded: 1, cheat: 1 };
// 1枚目（0ms）は「できるだけ早く」。実際に撮れるのはタップの約 20ms 後で、ラベルには実際の時刻を書く。
// 手ごたえの演出（一拍の静止 → 吹き飛び → 余韻）の山を取りこぼさないよう、最初の 0.2 秒は 50ms おき、あとは 1 秒まで
const BURST_OFFSETS = [0, 50, 100, 150, 200, 300, 400, 550, 750, 1000];
// 撮影を頼んでから、実際に写る画面までの遅れ（ms）。stub の時刻表示（clock=1）と突き合わせた実測値
const SHOT_LAG = 16;        // 等倍
const SHOT_LAG_HI = 30;     // dpr 2 以上（実解像度で撮るので1枚に 100ms ほどかかる）
// 合図の検出時刻の偏り（秒）。stub の時刻表示と突き合わせて決めた補正値
const VIDEO_SYNC_BIAS = 0.064;

function resolveViewport(v) {
  if (!v) return { name: 'ipad', size: VIEWPORTS.ipad };
  if (typeof v === 'string') {
    if (VIEWPORTS[v]) return { name: v, size: VIEWPORTS[v] };
    const m = /^(\d+)x(\d+)$/.exec(v);
    if (m) return { name: v, size: { width: Number(m[1]), height: Number(m[2]) } };
    throw new Error(`知らない viewport: ${v}（${Object.keys(VIEWPORTS).join(' / ')} か 1180x820 の形）`);
  }
  return { name: `${v.width}x${v.height}`, size: { width: v.width, height: v.height } };
}

class Touch {
  /*
   * タップの出し方は2通り：
   * - 既定：page.touchscreen.tap（touchStart → すぐ touchEnd）
   * - 押している時間つき：CDP の Input.dispatchTouchEvent を直接使う（touchscreen.tap が中で使っているのと同じ経路）。
   *   CDP の制約で、指は「全部まとめて」しか離せない。2本目は touchMove に点を足すと押したことになる
   */
  constructor(S) {
    this.S = S;
    this.active = [];
    this.nextId = 1;
    this.chain = Promise.resolve();
    this.releaseAt = 0;
    this.releaseTimer = null;
    this.count = 0;
    this.rollovers = 0;
  }

  _send(type, points) {
    return this._guard(this.S.cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), id: p.id })),
    }), type);
  }

  // タッチの送信は、ページが受け取った返事を待つ。ページの移動と重なると返事が来ないことがあるので、待つ時間を区切る。
  // 返事が来なかったら、押しっぱなしの指は無かったことにして例外を投げる（呼び出し側が、次の周で状況を見直す）
  _guard(promise, what) {
    const S = this.S;
    S.op = { what: 'touch ' + what, T: S.T() };
    return within(promise, TOUCH_TIMEOUT, 'タッチ（' + what + '）').then((v) => { S.op = null; return v; }, (e) => {
      S.op = null;
      if (e && e.timedOut) { this.active = []; S.stall('touch', what); }
      throw e;
    });
  }

  _queue(fn) {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => {});
    return run;
  }

  /** 押す。holdMs>0 なら押したまま戻り、時間が来たら離す。→ { callT, x, y, hold } */
  press(x, y, holdMs) {
    const S = this.S;
    return this._queue(async () => {
      this.count++;
      const px = Math.round(x);
      const py = Math.round(y);
      const hold = holdMs > 0 || this.active.length > 0;
      const callT = S.T();
      if (!hold) {
        await this._guard(S.page.touchscreen.tap(px, py), 'tap');
        return { callT, x: px, y: py, hold: 0, rollover: false };
      }
      const rollover = this.active.length > 0;
      if (rollover) this.rollovers++;
      const pt = { x: px, y: py, id: this.nextId++ };
      this.active.push(pt);
      await this._send(rollover ? 'touchMove' : 'touchStart', this.active);
      this._scheduleRelease(S.T() + Math.max(20, holdMs || 40));
      return { callT, x: px, y: py, hold: holdMs || 40, rollover };
    });
  }

  /** 2本指で同時に押す（でたらめ連打用） */
  pressTwo(a, b, holdMs) {
    const S = this.S;
    return this._queue(async () => {
      this.count += 2;
      const callT = S.T();
      const had = this.active.length > 0;
      this.active.push({ x: Math.round(a.x), y: Math.round(a.y), id: this.nextId++ });
      this.active.push({ x: Math.round(b.x), y: Math.round(b.y), id: this.nextId++ });
      await this._send(had ? 'touchMove' : 'touchStart', this.active);
      this._scheduleRelease(S.T() + Math.max(20, holdMs || 50));
      return { callT };
    });
  }

  /** なぞる（スクロール・跳ね返りが起きないかの確認用） */
  swipe(x0, y0, x1, y1, ms) {
    const S = this.S;
    return this._queue(async () => {
      await this._releaseNow();
      this.count++;
      const id = this.nextId++;
      const steps = Math.max(4, Math.round((ms || 160) / 16));
      await this._send('touchStart', [{ x: x0, y: y0, id }]);
      this.active = [{ x: x0, y: y0, id }];
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        await this._send('touchMove', [{ x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, id }]);
        await sleep((ms || 160) / steps);
      }
      await this._releaseNow();
    });
  }

  _scheduleRelease(at) {
    if (at <= this.releaseAt && this.releaseTimer) return;
    this.releaseAt = at;
    if (this.releaseTimer) clearTimeout(this.releaseTimer);
    this.releaseTimer = setTimeout(() => {
      this.releaseTimer = null;
      this._queue(() => this._releaseNow());
    }, Math.max(0, at - this.S.T()));
  }

  async _releaseNow() {
    if (this.releaseTimer) { clearTimeout(this.releaseTimer); this.releaseTimer = null; }
    this.releaseAt = 0;
    if (!this.active.length) return;
    this.active = [];
    try { await this._send('touchEnd', []); } catch (e) { /* ページ移動中などは無視 */ }
  }

  /** 押しっぱなしの指を離し終えるまで待つ */
  async idle() {
    await this._queue(() => this._releaseNow());
  }
}

class Session {
  constructor(o) {
    Object.assign(this, o);   // browser, context, page, cdp, opts, viewport, viewportName, out
    this.t0 = nowAbs();
    this.t0Epoch = Date.now();
    this.closed = false;
    this.clock = { origin: null, samples: [], off: 0, rtt: 0, rttSum: 0, rttN: 0 };
    // タップを出してからページに届くまでの見積もり（ms）。実測で更新する。
    // rAF で動いているページでは、タッチは次のフレームの頭で配られるので 3〜17ms ほどかかる（実機でも同じ性質）
    this.tapLat = 10;
    this.tapLatN = 0;
    this.lastPollT = -1e9;
    this.last = null;           // 直近の poll 結果
    this.lastIngestT = -1;
    this.skillMap = null;
    this.skillAskedT = -1e9;
    this.touch = new Touch(this);
    this.obs = { scene: null, sceneFrom: 0, id: null, cur: null, seq: 0, open: null, openFrom: 0, combo: null, totals: {}, lastStats: {} };
    this.tapBuf = [];
    this.tapBySeq = new Map();
    this.burstCount = {};
    this.bursting = false;
    this.pending = new Set();
    this.stopAt = Infinity;     // この時刻（T）を過ぎたら、遊ぶのをやめる
    this.limit = { plays: 0, lingerMs: LINGER_MS };
    this.playCount = 0;         // ゲームの result イベントの数（＝終わったプレイの数）
    this.playsReached = false;  // --plays の回数に届いたか（届いたら、play.js はもう打たない・押さない）
    this.op = null;             // いま返事を待っているページへの問い合わせ（時間切れのとき、どこで止まったかを残す）
    this.stalls = {};           // 返事が来なかった回数（種類ごと）
    this.rec = {
      events: [], eventCounts: {}, evLost: 0, forks: [],
      taps: [], problems: [], observed: [], scenes: [], inputs: [], samples: [],
      errors: [], anomalies: [], acts: [], shots: [], bursts: [], timing: [], late: [],
      hook: {}, audits: {}, combo: { max: 0, streaks: [], series: [] }, log: [], tapLat: [],
      pressProbe: { n: 0, before: 0, after: 0 }, inputLat: [], longFrames: [],
    };
    this._wire();
    this._startTicker();
  }

  static of(page) {
    const s = sessions.get(page);
    if (!s) throw new Error('このページは bot.launch() で開いたものではありません');
    return s;
  }

  T() { return nowAbs() - this.t0; }
  /** ページの performance.now() の値 → ボットの時刻 T */
  pT(perfMs) { return this.clock.origin + perfMs + this.clock.off - this.t0; }
  /** ボットの時刻 T → いまのページの performance.now() の値 */
  toPerf(T) { return T + this.t0 - this.clock.off - this.clock.origin; }

  log(msg) {
    const line = `[${(this.T() / 1000).toFixed(1).padStart(6)}s] ${msg}`;
    if (this.rec.log.length < 2000) this.rec.log.push(line);
    if (this.opts.verbose) console.log(line);
  }

  anomaly(type, data) {
    const a = Object.assign({ T: Math.round(this.T()), type, scene: this.obs.scene }, data || {});
    if (this.rec.anomalies.length < 500) this.rec.anomalies.push(a);
    this.log(`! ${type} ${data ? JSON.stringify(data) : ''}`);
    return a;
  }

  hookIssue(msg) {
    this.rec.hook[msg] = (this.rec.hook[msg] || 0) + 1;
  }

  /**
   * いつ終わるかを決める。ms：いまから何 ms 遊ぶか。plays：ゲームの result イベントがこの回数に届いたら終わる（どちらか早いほう）。
   * lingerMs：回数に届いてから、結果の画面を眺めて終わるまで（既定 2500）
   */
  stopAfter(o) {
    const c = o || {};
    if (c.ms != null) this.stopAt = this.T() + c.ms;
    if (c.plays != null) this.limit.plays = Math.max(0, Math.round(c.plays));
    if (c.lingerMs != null) this.limit.lingerMs = c.lingerMs;
    return this;
  }

  /** 残り時間（ms）。stopAfter() していなければ Infinity */
  timeLeft() { return Math.max(0, this.stopAt - this.T()); }

  // ページへの問い合わせの返事が来なかった（数えておく。最初の1回だけ記録に残す）
  stall(kind, what) {
    this.stalls[kind] = (this.stalls[kind] || 0) + 1;
    if (this.stalls[kind] === 1) this.log(`! ページから返事が来ない（${kind}${what ? ' ' + what : ''}）。読めなかった／送れなかったものとして先へ進む`);
  }

  _wire() {
    const page = this.page;
    const push = (kind, text, extra) => {
      if (this.rec.errors.length >= 300) return;
      this.rec.errors.push(Object.assign({ T: Math.round(this.T()), kind, text: String(text).slice(0, 600), scene: this.obs.scene }, extra || {}));
      this.log(`✗ ${kind}: ${String(text).slice(0, 200)}`);
    };
    page.on('console', (m) => {
      const t = m.type();
      if (t === 'error') push('console.error', m.text(), { at: locOf(m) });
      else if (t === 'warning') push('console.warn', m.text(), { at: locOf(m) });
    });
    page.on('pageerror', (e) => push('例外', e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
    page.on('requestfailed', (r) => push('読み込み失敗', `${r.url()} ${r.failure() ? r.failure().errorText : ''}`));
    page.on('response', (r) => { if (r.status() >= 400) push('HTTP ' + r.status(), r.url()); });
    page.on('crash', () => { push('クラッシュ', 'ページが落ちた'); this.crashed = true; });
    // alert は閉じる。confirm / prompt は「いいえ」（勝手に「はい」と答えると、データを消す確認などを通してしまう）
    page.on('dialog', (d) => { push('ダイアログ', `${d.type()}: ${d.message()}`); (d.type() === 'alert' ? d.accept() : d.dismiss()).catch(() => {}); });
    page.on('close', () => { this.pageClosed = true; });
  }

  _startTicker() {
    let lastSample = 0;
    let lastShot = 0;
    const every = (this.opts.shotEvery == null ? 10 : this.opts.shotEvery) * 1000;
    this.ticker = setInterval(() => {
      if (this.closed || this.pageClosed) return;
      const T = this.T();
      if (T - lastSample >= 5000) {
        lastSample = T;
        this._track(this.sample());
      } else if (T - this.lastPollT > 90) {
        this._track(this.poll());
      }
      if (every > 0 && this.out && T - lastShot >= every && this.clock.origin != null) {
        lastShot = T;
        this._track(this.shot(null));
      }
      this._maybeAudit(T);
    }, 100);
    if (this.ticker.unref) this.ticker.unref();
  }

  _track(p) {
    const q = Promise.resolve(p).catch(() => {});
    this.pending.add(q);
    q.then(() => this.pending.delete(q));
    return q;
  }

  async goto(url, opts) {
    this.url = url;
    this.log(`goto ${url}`);
    await this.page.goto(url, Object.assign({ waitUntil: 'load' }, opts || {}));
    // 最初の数回の撮影は遅い（80ms 前後かかる）。本番の連写が遅れないよう、ここで空撮りして温めておく
    if (this.out && !this._warmed) {
      this._warmed = true;
      for (let i = 0; i < 3; i++) await within(this.cdpShot.send('Page.captureScreenshot', { format: 'jpeg', quality: 50, optimizeForSpeed: true }), SHOT_TIMEOUT, '撮影').catch(() => {});
    }
    await this.poll();
  }

  /** ページの状態を1回読む。q はついでに調べるもの（inpage.js の poll を参照） */
  async poll(q) {
    if (this.closed || this.pageClosed) return { st: null, T: this.T(), failed: true };
    const a = nowAbs();
    let r = null;
    try {
      this.op = { what: 'poll', T: this.T() };
      r = await within(this.page.evaluate(POLL_FN, q || null), POLL_TIMEOUT, '状態の読み取り');
      this.op = null;
    } catch (e) {
      // ページ移動の最中は評価に失敗する（返事が来ないまま、のこともある）。次の poll で読めればよい
      this.op = null;
      if (e && e.timedOut) this.stall('poll');
      return { st: null, T: this.T(), failed: true };
    }
    const b = nowAbs();
    this.lastPollT = b - this.t0;
    if (!r) return { st: null, T: this.T(), failed: true };
    this._ingest(r, a, b);
    // 撮影のついでの読み取りと行きちがいになって、古い読み取りがあとから届いた：いまの状態としては、いちばん新しい読み取りの状態を返す。
    // （そのまま返すと、どの問題かの印 pid が付いていないので、ボットが「別の問題に入れ替わった」と数えて、同じ問題を2回・3回と記録していた）
    if (r.pid === undefined && this.last) { r.st = this.last.st; r.pid = this.last.pid; r.stale = true; }      // q で調べた分（キーの位置など）は、そのまま使う
    return r;
  }

  _ingest(r, a, b) {
    const C = this.clock;
    const rtt = b - a;
    if (C.origin !== r.origin) {
      // 新しい文書（ページ移動・再読み込み）
      C.origin = r.origin;
      C.samples = [];
      this.skillMap = null;
      this.skillAskedT = -1e9;
      this.docT = b - this.t0;
    }
    C.samples.push({ off: (a + b) / 2 - (r.origin + r.now), rtt });
    if (C.samples.length > 40) C.samples.shift();
    let best = C.samples[0];
    for (const s of C.samples) if (s.rtt < best.rtt) best = s;
    C.off = best.off;
    C.rttSum += rtt; C.rttN++;
    C.rttEma = C.rttEma == null ? rtt : C.rttEma * 0.8 + rtt * 0.2;   // 直近の読み取り往復（押す準備に入る時刻を決めるのに使う）
    r.T = this.pT(r.now);

    if (r.taps) {
      for (const t of r.taps) {
        const rec = { seq: t.seq, T: this.pT(t.t), x: t.x, y: t.y, key: t.key, act: t.act, el: t.el, scene: t.scene, snd: null };
        this.tapBuf.push(rec);
        this.tapBySeq.set(t.seq, rec);
        if (this.rec.taps.length < 20000) this.rec.taps.push(rec);
      }
      if (this.tapBuf.length > 60) this.tapBuf.splice(0, this.tapBuf.length - 60);
      if (this.tapBySeq.size > 400) { const k = this.tapBySeq.keys().next().value; this.tapBySeq.delete(k); }
    }
    if (r.snd) for (const [seq, ms] of r.snd) { const t = this.tapBySeq.get(seq); if (t) t.snd = ms; }
    if (r.skills) this.skillMap = r.skills;
    if (r.stErr) this.hookIssue(r.stErr);
    if (r.evErr) this.hookIssue(r.evErr);
    if (r.evLost) this.rec.evLost++;

    if (r.ev) {
      for (const e of r.ev) {
        if (!e || typeof e !== 'object') { this.hookIssue('events に オブジェクトでないものがある'); continue; }
        const ev = Object.assign({}, e);
        ev._T = Math.round(r.T);
        ev._t = this._eventT(e.t, r);
        const type = typeof e.type === 'string' ? e.type : '(type なし)';
        this.rec.eventCounts[type] = (this.rec.eventCounts[type] || 0) + 1;
        if (this.rec.events.length < 20000) this.rec.events.push(ev);
        if (type === 'problem') this.obs.seq++;
        if (type === 'result') this._onResult();
        if (type === 'key' && ev._t != null) this._matchKeyEvent(ev);
        if (!BURST_SKIP[type]) this.maybeBurst(type, { T0: ev._t != null ? ev._t : r.T });
      }
    }

    if (!this.url) return;                // ゲームを開く前（録画の合図を入れている間）は場面として数えない
    if (r.T < this.lastIngestT) return;   // 古い読み取りが後から届いた：状態の追跡には使わない
    this.lastIngestT = r.T;
    this.last = r;
    this._observe(r);
  }

  // ゲームが result イベントを積んだ（＝1プレイ終わった）。決めた回数に届いたら、結果の画面を少し眺めて終わる
  _onResult() {
    this.playCount++;
    const L = this.limit;
    if (L.plays > 0 && this.playCount >= L.plays && !this.playsReached) {
      this.playsReached = true;
      this.stopAt = Math.min(this.stopAt, this.T() + L.lingerMs);
      this.log(`${this.playCount} プレイ終わった（--plays ${L.plays}）：あと ${(L.lingerMs / 1000).toFixed(1)} 秒で終わる`);
    }
  }

  // イベントの t（ゲームの好きな時計）→ ボットの時刻。時計が分からなければ null
  _eventT(t, r) {
    if (typeof t !== 'number' || !isFinite(t)) return null;
    if (Math.abs(t - r.now) < 3.6e6 && t <= r.now + 50) return Math.round(this.pT(t) * 10) / 10;
    if (Math.abs(t - r.dateNow) < 3.6e6) return Math.round((r.T - (r.dateNow - t)) * 10) / 10;
    return null;
  }

  // 「指が触れた時刻」と「ゲームがキーを処理した時刻」の差（入力の遅れ）
  _matchKeyEvent(ev) {
    for (let i = this.tapBuf.length - 1; i >= 0; i--) {
      const t = this.tapBuf[i];
      if (t.key == null || t.evMatched) continue;
      if (ev.key != null && String(ev.key) !== t.key) continue;
      const d = ev._t - t.T;
      if (d >= -2 && d < 1000) { t.evMatched = true; if (this.rec.inputLat.length < 5000) this.rec.inputLat.push(Math.round(d * 10) / 10); return; }
      if (d < -2) continue;
      return;
    }
  }

  shownT(pr, r) {
    const v = pr.shownAt;
    if (typeof v !== 'number' || !isFinite(v)) return null;
    if (Math.abs(v - r.now) < 3.6e6 && v <= r.now + 50) return this.pT(v);
    if (Math.abs(v - r.dateNow) < 3.6e6) return r.T - (r.dateNow - v);
    return null;
  }

  problemId(pr) {
    return pr.key + '@' + (typeof pr.shownAt === 'number' ? pr.shownAt : '#' + this.obs.seq);
  }

  _observe(r) {
    const O = this.obs;
    const st = r.st || null;
    const T = r.T;
    const scene = st ? String(st.scene) : (r.hasKG ? '(state なし)' : '(フックなし)');

    if (r.hasKG && st) this._lint(r, st);

    if (scene !== O.scene) {
      if (O.scene != null) this.rec.scenes.push({ scene: O.scene, from: Math.round(O.sceneFrom), to: Math.round(T) });
      this.log(`scene ${O.scene} → ${scene}`);
      O.scene = scene;
      O.sceneFrom = T;
      O.sceneSeenT = T;
    }

    // 問題の入れ替わり
    const pr = st && st.problem ? st.problem : null;
    if (!pr && O.id != null) O.seq++;
    const id = pr ? this.problemId(pr) : null;
    r.pid = id;
    if (id !== O.id) {
      if (O.cur) { O.cur.goneT = Math.round(T); O.cur = null; }
      O.id = id;
      if (pr) {
        const shown = this.shownT(pr, r);
        if (shown == null) this.hookIssue('problem.shownAt が無い、または時計が分からない（ボットが最初に見た時刻で代用）');
        O.cur = {
          key: pr.key, text: pr.text, tier: pr.tier, skill: pr.skill, review: !!pr.review,
          nKeys: Array.isArray(pr.keys) ? pr.keys.length : 0, timed: pr.timed === true, kin: pr.kin || null, weak: pr.weak || null, blind: pr.blind === true,
          shownT: Math.round(shown == null ? T : shown), seenT: Math.round(T), goneT: null, scene,
        };
        if (this.rec.observed.length < 20000) this.rec.observed.push(O.cur);
      }
    }

    // 入力の状態：open＝問題があって打てる／blocked＝問題はあるが打てない／gap＝問題が出ていない。
    // どの場面が「遊んでいる場面」かは後から決める（問題が出たことのある場面。report.js）ので、ここでは全部記録する
    const open = !st ? null : pr ? (st.accepting ? 'open' : 'blocked') : 'gap';
    if (open !== O.open || scene !== O.openScene) {
      if (O.open && this.rec.inputs.length < 40000) this.rec.inputs.push({ from: Math.round(O.openFrom), to: Math.round(T), scene: O.openScene, state: O.open });
      O.open = open;
      O.openScene = scene;
      O.openFrom = T;
    }

    // コンボと累計（stats はプレイごとに 0 に戻るので、差分を足していく）
    const stats = st && st.stats && typeof st.stats === 'object' ? st.stats : null;
    if (stats) {
      if (typeof stats.combo === 'number') {
        const c = stats.combo;
        const C = this.rec.combo;
        if (O.combo != null && c < O.combo && O.combo > 0) C.streaks.push(O.combo);
        if (c !== O.combo && C.series.length < 20000) C.series.push([Math.round(T), c]);
        if (c > C.max) C.max = c;
        O.combo = c;
      }
      for (const k of ['n', 'ok', 'miss', 'score']) {
        const v = stats[k];
        if (typeof v !== 'number') continue;
        const last = O.lastStats[k];
        O.totals[k] = (O.totals[k] || 0) + (last == null || v < last ? v : v - last);
        O.lastStats[k] = v;
      }
    }
  }

  // フックの契約（ARCHITECTURE.md 7章）に合っているかの簡単な検査
  _lint(r, st) {
    if (r.game == null) this.hookIssue('__KG.game が文字列でない');
    if (typeof st.scene !== 'string') this.hookIssue('state().scene が文字列でない');
    if (typeof st.accepting !== 'boolean') this.hookIssue('state().accepting が boolean でない');
    if (typeof st.typed !== 'number') this.hookIssue('state().typed が数でない');
    if (r.perf == null) this.hookIssue('__KG.perf が無い');
    const p = st.problem;
    if (p) {
      if (typeof p.key !== 'string') this.hookIssue('problem.key が文字列でない');
      if (!Array.isArray(p.keys) || !p.keys.length || p.keys.some((k) => typeof k !== 'string' || k.length !== 1)) this.hookIssue('problem.keys が「1文字ずつの配列」でない');
      else if (p.keys.some((k) => (p.blind ? '0123456789./rw' : '0123456789./').indexOf(k) < 0)) this.hookIssue(`problem.keys に テンキーに無い文字がある: ${p.keys.join('')}`);
      if (st.fork != null && !Array.isArray(st.fork)) this.hookIssue('state().fork が配列でない（[{ id, kind, x, y }]）');
      if (['sure', 'easy', 'core', 'hard', 'review'].indexOf(p.tier) < 0) this.hookIssue(`problem.tier が想定外: ${p.tier}`);
      if (typeof p.skill !== 'string') this.hookIssue('problem.skill が文字列でない');
      if (p.timed != null && typeof p.timed !== 'boolean') this.hookIssue('problem.timed が boolean でない');
    }
  }

  /** 5秒ごとの記録（stats・fps・拡大やスクロールの有無・音） */
  async sample() {
    const r = await this.poll({ frames: true, env: true, audio: true });
    if (!r || r.failed) return null;
    const f = r.frames;
    const env = r.env;
    const s = {
      T: Math.round(r.T), scene: this.obs.scene,
      stats: r.st ? r.st.stats : null,
      perf: r.perf || null,
      frames: f && f.n ? { fps: Math.round(f.n * 10000 / f.sum) / 10, worstMs: Math.round(f.max * 10) / 10, long: f.long, over: f.over, n: f.n } : null,
      scale: env ? env.scale : null, scroll: env ? Math.max(Math.abs(env.sx), Math.abs(env.sy), Math.abs(env.st), Math.abs(env.sl), Math.abs(env.vvTop), Math.abs(env.vvLeft)) : null,
      audio: r.audio || null,
    };
    this.rec.samples.push(s);
    if (f && f.longs) for (const x of f.longs) if (this.rec.longFrames.length < 5000) this.rec.longFrames.push({ T: Math.round(this.pT(x[0])), ms: x[1] });
    if (env) {
      this.env = env;
      if (Math.abs(env.scale - 1) > 0.01 && !this._zoomed) { this._zoomed = true; this.anomaly('zoomed', { scale: env.scale }); }
      if (s.scroll > 1 && !this._scrolled) { this._scrolled = true; this.anomaly('scrolled', { px: s.scroll }); }
      if ((env.docW > env.iw + 1 || env.docH > env.ih + 1) && !this._overflow) { this._overflow = true; this.anomaly('overflow', { doc: `${env.docW}x${env.docH}`, view: `${env.iw}x${env.ih}` }); }
      if (env.sel > 0 && !this._selected) { this._selected = true; this.anomaly('text-selected', { chars: env.sel }); }
    }
    return s;
  }

  /** スキル表（id → { targetMs, grade }）。ページに KG.Learn.SKILLS が無ければ null */
  async skills() {
    if (this.skillMap) return this.skillMap;
    if (this.T() - this.skillAskedT < 2000) return null;
    this.skillAskedT = this.T();
    await this.poll({ skills: true });
    return this.skillMap;
  }

  // 場面ごとに、押せるものの大きさ・テンキーのすき間を測る。
  // 問題が出る場面では、テンキーが出ている（＝問題が出ている）ときに測り直す
  _maybeAudit(T) {
    const scene = this.obs.scene;
    if (!scene || scene[0] === '(' || this._auditing) return;
    if (T - (this.obs.sceneSeenT || 0) < 700) return;
    const hasProblem = !!(this.last && this.last.st && this.last.st.problem);
    const done = this.rec.audits[scene];
    if (done && (done.keys || !hasProblem)) return;
    this._auditing = true;
    this._track(this.audit().then((a) => { if (a && this.obs.scene === scene) this.rec.audits[scene] = a; this._auditing = false; }, () => { this._auditing = false; }));
  }

  async audit() {
    const r = await this.poll({ keys: true, acts: true, padDead: true });
    if (!r || r.failed) return null;
    const keys = (r.keys || []).filter((k) => k.visible);
    const acts = (r.acts || []).filter((k) => k.visible);
    const out = { T: Math.round(r.T), keys: null, acts: [], issues: [] };
    if (keys.length) {
      let minW = Infinity, minH = Infinity, minGap = Infinity;
      for (const k of keys) { minW = Math.min(minW, k.w); minH = Math.min(minH, k.h); }
      for (let i = 0; i < keys.length; i++) {
        for (let j = i + 1; j < keys.length; j++) {
          const a = keys[i], b = keys[j];
          const dx = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
          const dy = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
          // 横に並ぶ（縦に重なる）なら横のすき間、縦に並ぶなら縦のすき間
          const gap = dy < 0 && dx >= -0.5 ? dx : dx < 0 && dy >= -0.5 ? dy : dx < 0 && dy < 0 ? Math.max(dx, dy) : null;
          if (gap != null) minGap = Math.min(minGap, gap);
        }
      }
      const r1 = (v) => Math.round(v * 10) / 10;
      const box = { x0: Math.min(...keys.map((k) => k.x)), y0: Math.min(...keys.map((k) => k.y)), x1: Math.max(...keys.map((k) => k.x + k.w)), y1: Math.max(...keys.map((k) => k.y + k.h)) };
      out.keys = { n: keys.length, minW: r1(minW), minH: r1(minH), minGap: isFinite(minGap) ? r1(minGap) : null, list: keys.map((k) => k.key).join(''), box: { x: r1(box.x0), y: r1(box.y0), w: r1(box.x1 - box.x0), h: r1(box.y1 - box.y0) } };
      if (minW < 72 || minH < 72) out.issues.push(`キーが小さい（最小 ${r1(minW)}×${r1(minH)}px。契約は 72px 以上）`);
      // 契約：キーの間に「押しても反応しないすき間」を作らない
      const d = r.padDead;
      if (d && d.total) {
        out.keys.deadPct = Math.round(d.dead / d.total * 1000) / 10;
        if (d.dead / d.total > 0.005) out.issues.push(`テンキーの中に、押しても反応しない所がある（面積の ${out.keys.deadPct}%。例 ${d.examples.map((e) => `(${e.x},${e.y})→${e.el}`).join(' ')}）`);
      }
      for (const k of keys) {
        if (k.covered) out.issues.push(`キー「${k.key}」が他の要素（${k.coveredBy}）に覆われている`);
        if (k.clipped) out.issues.push(`キー「${k.key}」が画面からはみ出している`);
      }
      // ほかのキーは見えているのに、見えていないキー（画面の外・非表示）。数字は 0〜9 がそろっているはず
      const seen = {};
      for (const k of keys) seen[k.key] = 1;
      const hidden = (r.keys || []).filter((k) => !k.visible && !seen[k.key]).map((k) => k.key);
      const absent = '0123456789'.split('').filter((d) => !seen[d] && hidden.indexOf(d) < 0);
      out.keys.hidden = hidden.concat(absent).join('');
      if (hidden.length) out.issues.push(`キー「${hidden.join(' ')}」が見えていない（画面の外か、非表示）`);
      if (absent.length) out.issues.push(`数字のキー「${absent.join(' ')}」が無い`);
    }
    for (const a of acts) {
      out.acts.push({ name: a.name, w: Math.round(a.w), h: Math.round(a.h), x: Math.round(a.x), y: Math.round(a.y), covered: a.covered, text: a.text });
      if (a.w < 44 || a.h < 44) out.issues.push(`ボタン「${a.name}」が小さい（${Math.round(a.w)}×${Math.round(a.h)}px。目安は 44px 以上、子ども向けは 60px 以上）`);
      if (a.clipped) out.issues.push(`ボタン「${a.name}」が画面からはみ出している`);
    }
    return out;
  }

  /** 指定の時刻（ボットの T）まで待つ。最後の数 ms は空回りして合わせる */
  async sleepUntil(T) {
    for (;;) {
      const rem = T - this.T();
      if (rem <= 0) return;
      if (rem > 6) await sleep(rem - 5);
      else await tick();
    }
  }

  // ボットが出したタップに対応する、ページ側の pointerdown の記録を探す
  findTap(call) {
    for (let i = this.tapBuf.length - 1; i >= 0; i--) {
      const t = this.tapBuf[i];
      if (t.used) continue;
      if (Math.abs(t.x - call.x) <= 1.5 && Math.abs(t.y - call.y) <= 1.5 && t.T >= call.callT - 8) { t.used = true; return t; }
    }
    return null;
  }

  shotLag() { return (this.opts.dpr || 1) > 1 ? SHOT_LAG_HI : SHOT_LAG; }

  /** 撮影。name を省くと「時刻-場面」。→ ファイルのパス（撮れなければ null） */
  async shot(name, opts) {
    if (!this.out || this.closed || this.pageClosed) return null;
    const o = opts || {};
    const T = this.T();
    const fmt = o.format === 'png' ? 'png' : 'jpeg';
    const base = name ? String(name).replace(/[^\w.+-]+/g, '_') : `t${String(Math.round(T / 1000)).padStart(4, '0')}s-${String(this.obs.scene || 'none').replace(/[^\w-]+/g, '_')}`;
    const dir = path.join(this.out, o.dir || 'shots');
    const file = path.join(dir, `${base}.${fmt === 'png' ? 'png' : 'jpg'}`);
    try {
      const params = fmt === 'png' ? { format: 'png' } : { format: 'jpeg', quality: o.quality || 85 };
      params.optimizeForSpeed = true;
      // clip を付けないと、dpr 2 でも等倍（CSS px）の画像になる（速い）。dpr を上げたときは見せる用なので、実解像度で撮る
      const dpr = this.opts.dpr || 1;
      if (dpr > 1) params.clip = { x: 0, y: 0, width: this.viewport.width, height: this.viewport.height, scale: dpr };
      const r = await within(this.cdpShot.send('Page.captureScreenshot', params), SHOT_TIMEOUT, '撮影');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
      if (!o.quiet) this.rec.shots.push({ T: Math.round(T + this.shotLag()), file: path.relative(this.out, file), scene: this.obs.scene });
      return file;
    } catch (e) {
      if (e && e.timedOut) this.stall('shot');
      return null;
    }
  }

  /** 連写するかどうかを決めて、するなら裏で撮り始める（呼び出し側は待たない） */
  maybeBurst(type, meta) {
    if (!this.out || this.opts.bursts === false || this.bursting) return false;
    const n = (this.burstCount[type] = (this.burstCount[type] || 0) + 1);
    const plan = (this.opts.burstPlan && this.opts.burstPlan[type]) || BURST_PLAN[type] || BURST_PLAN.other;
    const take = n <= plan.first || (plan.every > 0 && (n - plan.first) % plan.every === 0);
    if (!take || this.rec.bursts.length >= (this.opts.maxBursts == null ? 24 : this.opts.maxBursts)) return false;
    this._track(this.burst(type, meta));
    return true;
  }

  /**
   * ある瞬間（meta.T0。省略時は今）から 0/60/120/250/500ms 後を連写する。
   * 戻り値の b.T0 / b.label / b.note は、撮り終わる前なら書き換えてよい（タップの実際の到達時刻が後から分かるため）。
   */
  async burst(label, meta) {
    if (this.bursting || !this.out) return null;
    this.bursting = true;
    const m = meta || {};
    const idx = this.rec.bursts.length + 1;
    const b = { n: idx, label, T0: m.T0 != null ? m.T0 : this.T(), note: m.note || null, frames: [], sheet: null };
    this.rec.bursts.push(b);
    if (m.ref) m.ref.burst = b;
    try {
      for (const off of (m.offsets || BURST_OFFSETS)) {
        if (this.closed || this.pageClosed || b.cancelled) break;
        const lag = this.shotLag();
        await this.sleepUntil(b.T0 + off - lag);
        const a = this.T();
        const file = await this.shot(`b${String(idx).padStart(2, '0')}-${String(off).padStart(3, '0')}`, { dir: 'bursts', quiet: true, quality: 88 });
        if (file) b.frames.push({ file: path.relative(this.out, file), want: off, T: a + lag });
      }
    } finally {
      this.bursting = false;
    }
    return b;
  }

  /** 終了：最後の記録をとり、ブラウザを閉じ、録画と一覧画像を仕上げて、結果（run）を返す */
  async finish(extra) {
    if (this.closed) return this.run;
    const endT = this.T();
    // どの段も時間を区切る：ページが返事をしなくなっていても、ここまでの記録で集計まで進む
    const step = async (what, ms, fn) => {
      try { return await within(Promise.resolve().then(fn), ms, '終了処理（' + what + '）'); } catch (e) { if (e && e.timedOut) this.stall('finish', what); return null; }
    };
    await step('最後の記録', 6000, () => this.sample());
    let storage = null;
    await step('保存データの読み取り', 6000, async () => { const r = await this.poll({ storage: true }); storage = r && r.storage ? r.storage : null; });
    await step('監査', 6000, () => this.audit().then((a) => { if (a && this.obs.scene && !this.rec.audits[this.obs.scene]) this.rec.audits[this.obs.scene] = a; }));
    if (this.out && !this.pageClosed) await step('最後の撮影', SHOT_TIMEOUT + 1000, () => this.shot('final'));
    clearInterval(this.ticker);
    await step('撮影・連写の残り', 12000, () => Promise.all(Array.from(this.pending)));
    await step('指を離す', TOUCH_TIMEOUT + 1000, () => this.touch.idle());
    const O = this.obs;
    const T = this.T();
    if (O.scene != null) this.rec.scenes.push({ scene: O.scene, from: Math.round(O.sceneFrom), to: Math.round(T) });
    if (O.open) this.rec.inputs.push({ from: Math.round(O.openFrom), to: Math.round(T), scene: O.openScene, state: O.open });
    if (O.combo > 0) this.rec.combo.streaks.push(O.combo);
    if (O.cur) O.cur.open = true;
    this.closed = true;
    this.rec.bursts = this.rec.bursts.filter((b) => !b.cancelled && b.frames.length);
    this.rec.bursts.forEach((b, i) => {
      // 正解のつもりで撮り始めたが、実際は違った（ミス・取りこぼし・入れ替わり）：ラベルは実際に起きたことにする
      if (b.got) { b.expected = b.label; b.label = b.got; }
      b.n = i + 1;
      b.T0 = Math.round(b.T0);
      for (const f of b.frames) { f.ms = Math.round(f.T - b.T0); f.T = Math.round(f.T); }
    });

    const video = this.page.video ? this.page.video() : null;
    await step('ページを閉じる', 15000, () => this.context.close().catch(() => {}));
    let videoFile = null;
    let videoMeta = null;
    if (video && this.out) {
      try {
        const src = await within(video.path(), 20000, '録画の取り出し');
        videoFile = path.join(this.out, 'video.webm');
        fs.renameSync(src, videoFile);
        fs.rmSync(path.join(this.out, '.video-tmp'), { recursive: true, force: true });
        videoMeta = await sheets.videoInfo(videoFile);
        this.videoSync = await this._syncVideo(videoFile, videoMeta);
      } catch (e) {
        this.log(`録画を取り出せなかった: ${e.message}`);
        videoFile = null;
      }
    }
    await step('ブラウザを閉じる', 15000, () => this.browser.close().catch(() => {}));

    const C = this.clock;
    this.run = Object.assign({
      url: this.url, game: this.last ? this.last.game : null,
      player: this.opts.player || (this.last && this.last.st ? this.last.st.player : null),
      viewport: Object.assign({ name: this.viewportName, dpr: this.opts.dpr || 1 }, this.viewport),
      startedAt: new Date(this.t0Epoch).toISOString(), durationMs: Math.round(endT),
      dayOffset: this.opts.dayOffset || 0,
      out: this.out || null,
      video: videoFile ? { file: 'video.webm', duration: videoMeta && videoMeta.duration, sync: this.videoSync || null } : null,
      storage, env: this.env || null, totals: O.totals,
      bot: { tapLatMs: Math.round(this.tapLat * 10) / 10, pollRttMs: C.rttN ? Math.round(C.rttSum / C.rttN * 100) / 100 : null, taps: this.touch.count, rollovers: this.touch.rollovers, t0: this.t0, clockOff: C.off, stalls: this.stalls },
      plays: this.playCount, limit: { plays: this.limit.plays || null },
      crashed: !!this.crashed,
    }, this.rec, extra || {});
    if (this.out) await this._makeSheets(this.run, videoFile, videoMeta);
    return this.run;
  }

  /*
   * 録画の時刻合わせ用の合図（映画のカチンコ）。ゲームを開く前の空のページを 黒→白→黒→白→黒 と切り替え、
   * その時刻を覚えておく。録画ファイルの時刻 0 は「最初のフレームが届いた時」で、外からは分からないため、
   * あとで録画の中からこの切り替わりを探して、ボットの時刻と録画の時刻を対応づける。
   */
  async _clap() {
    const page = this.page;
    const flip = (c) => page.evaluate((col) => new Promise((res) => requestAnimationFrame(() => {
      document.documentElement.style.background = col;
      if (document.body) document.body.style.background = col;
      res(performance.now());
    })), c);
    this.claps = [];
    try {
      for (let i = 0; i < 4; i++) await this.poll();   // 時計合わせ
      await flip('#000');
      await sleep(360);
      // 間隔をばらつかせる：録画の 40ms きざみに対して、切り替わりの位相がいろいろになるように
      const seq = [['#fff', 170], ['#000', 215], ['#fff', 190], ['#000', 240], ['#fff', 205], ['#000', 180]];
      for (const [col, wait] of seq) {
        const t = await flip(col);
        this.claps.push({ T: this.pT(t), to: col === '#fff' ? 'white' : 'black' });
        await sleep(wait);
      }
    } catch (e) {
      this.log(`録画の合図を入れられなかった: ${e.message}`);
    }
  }

  // 録画の中から合図を探し、「録画の秒 = T/1000 + offset」の offset を求める
  async _syncVideo(videoFile, videoMeta) {
    const sync = { offset: null, method: null, n: 0, spreadMs: null };
    if (this.claps && this.claps.length) {
      const y = await sheets.lumaSeries(videoFile, 6);
      const found = [];
      let i = 0;
      while (i < y.length && y[i] > 60) i++;                // 最初の黒
      for (const c of this.claps) {
        const bright = c.to === 'white';
        while (i < y.length && (bright ? y[i] < 190 : y[i] > 60)) i++;
        if (i >= y.length) break;
        found.push(i / 25 - c.T / 1000);
      }
      if (found.length >= 2) {
        // 録画は 40ms きざみ。「i 枚目で切り替わっていた」は「本当の切り替わりは直前の 40ms のどこか」を意味するので、
        // 合図ごとに offset の範囲 (found−0.04, found] が決まる。全部の範囲の重なりを取ると、数 ms まで絞れる。
        // 1回だけ外れた合図に引きずられないよう、5回以上あるときは両端から2番目を使う
        const lo = found.map((x) => x - 0.04).sort((a, b) => b - a);
        const hi = found.slice().sort((a, b) => a - b);
        const k = found.length >= 5 ? 1 : 0;
        sync.offset = (lo[k] + hi[k]) / 2 + VIDEO_SYNC_BIAS;
        sync.widthMs = Math.round((hi[k] - lo[k]) * 1000);
        sync.method = 'clap';
        sync.n = found.length;
        sync.spreadMs = Math.round((Math.max.apply(null, found) - Math.min.apply(null, found)) * 1000);
        sync.found = found.map((x) => Math.round(x * 1000) / 1000);
      }
    }
    if (sync.offset == null && videoMeta && videoMeta.creationMs) {
      // 合図が見つからないとき：録画開始時刻から推定（最初のフレームが届くまでの分だけ不正確）
      sync.offset = (this.t0Epoch - videoMeta.creationMs) / 1000 - 0.1;
      sync.method = 'creation_time（±0.2秒）';
    }
    return sync;
  }

  /** ボットの時刻 T → 録画の中の秒。対応が分からなければ null */
  videoSec(T) {
    return this.videoSync && this.videoSync.offset != null ? T / 1000 + this.videoSync.offset : null;
  }

  async _makeSheets(run, videoFile, videoMeta) {
    run.sheets = [];
    const dir = path.join(this.out, 'sheets');
    const sceneAt = (T) => { for (const s of run.scenes) if (T >= s.from && T < s.to) return s.scene; return ''; };
    const add = (file, what) => { if (file) run.sheets.push({ file: path.relative(this.out, file), what }); };
    // 連写の一覧（1つの瞬間＝横1列）
    for (const b of run.bursts) {
      if (b.frames.length < 2) continue;
      // 各コマに「何の瞬間から何 ms 後か」と、その時刻を書く（1枚だけ切り出して見ても分かるように）
      const f = await sheets.sheetFromImages(b.frames.map((x) => path.join(this.out, x.file)), path.join(dir, `burst-${String(b.n).padStart(2, '0')}-${b.label}.png`), {
        cols: Math.min(5, b.frames.length), tileW: 420, labels: b.frames.map((x) => `${b.label} +${x.ms}ms   t=${(x.T / 1000).toFixed(2)}s`),
        title: `${b.label} #${b.n}  t=${(b.T0 / 1000).toFixed(2)}s  ${run.game || ''}/${sceneAt(b.T0)}${b.note ? '  ' + b.note : ''}`,
      });
      if (f) { b.sheet = path.relative(this.out, f); add(f, `連写: ${b.label}`); }
    }
    if (!videoFile || !videoMeta || !videoMeta.duration) return;
    const off = this.videoSync && this.videoSync.offset != null ? this.videoSync.offset : 0;
    const toT = (sec) => (sec - off) * 1000;
    // 一覧の各コマ：時刻・場面と、1つ前のコマからここまでに起きたこと（正解・ミスの数と、その他のイベント名）
    const QUIET = { key: 1, problem: 1, scene: 1, xkey: 1, ignored: 1, guarded: 1 };
    const between = (a, b) => {
      const c = {};
      for (const e of run.events) { const t = e._t != null ? e._t : e._T; if (t >= a && t < b && !QUIET[e.type]) c[e.type] = (c[e.type] || 0) + 1; }
      const head = [c.correct ? `正解${c.correct}` : '', c.miss ? `ミス${c.miss}` : ''].filter(Boolean);
      const rest = Object.keys(c).filter((k) => k !== 'correct' && k !== 'miss').map((k) => (c[k] > 1 ? `${k}×${c[k]}` : k));
      return head.concat(rest).join(' ');
    };
    const tileLabel = (sec, prev) => `${sheets.fmtTime(Math.max(0, toT(sec) / 1000))} ${sceneAt(toT(sec))}  ${between(toT(prev), toT(sec))}`;
    // 全体の流れ（4×3）
    add(await sheets.contactSheet(videoFile, path.join(dir, 'overview.png'), {
      cols: 4, rows: 3, title: `overview  ${run.game || ''}  ${run.viewport.width}x${run.viewport.height}  （各コマ: 時刻 場面  前のコマからここまでに起きたこと）`,
      labelOf: tileLabel,
    }), '全体の流れ（録画から等間隔に12枚）');
    // 長い録画は1分ごとの一覧も作る（5秒おきの12枚）
    if (videoMeta.duration > 90) {
      for (let i = 0; i * 60 < videoMeta.duration - 5 && i < 10; i++) {
        add(await sheets.contactSheet(videoFile, path.join(dir, `minute-${String(i + 1).padStart(2, '0')}.png`), {
          cols: 4, rows: 3, from: i * 60, to: Math.min(videoMeta.duration, (i + 1) * 60), title: `minute ${i + 1}  ${run.game || ''}`,
          labelOf: tileLabel,
        }), `${i + 1} 分目（録画から5秒おきに12枚）`);
      }
    }
    // 録画から切り出す「その瞬間」：連写した瞬間のうち、種類ごとに最初の2つ
    if (this.videoSync && this.videoSync.method === 'clap' && this.opts.momentSheets !== false) {
      const seen = {};
      for (const b of run.bursts) {
        seen[b.label] = (seen[b.label] || 0) + 1;
        if (seen[b.label] > 2) continue;
        const at = this.videoSec(b.T0);
        if (at == null || at < 0 || at > videoMeta.duration) continue;
        const f = await sheets.momentSheet(videoFile, path.join(dir, `moment-${String(b.n).padStart(2, '0')}-${b.label}.png`), {
          at, title: `${b.label} #${b.n}  t=${(b.T0 / 1000).toFixed(2)}s (video ${at.toFixed(2)}s)  ${run.game || ''}/${sceneAt(b.T0)}${b.note ? '  ' + b.note : ''}  （録画から。時刻の精度は ±40ms）`,
          labelOf: (ms) => `${b.label} ${ms >= 0 ? '+' : ''}${ms}ms   t=${((b.T0 + ms) / 1000).toFixed(2)}s`,
        });
        add(f, `録画から: ${b.label} の前後`);
      }
    }
  }
}

function locOf(m) {
  try { const l = m.location(); return l && l.url ? `${l.url.split('/').slice(-2).join('/')}:${l.lineNumber}` : null; } catch (e) { return null; }
}

/**
 * iPad 相当のブラウザを開く。
 * @param {object} [o]
 *   viewport/device: 'ipad' | 'ipad-old' | 'ipad-safari' | 'ipad-pro' | 'ipad-mini' | '1180x820' | {width,height}
 *   dpr: 1（速度優先。見せる用の撮影は 2）
 *   out: 出力先フォルダ（撮影・録画・一覧画像を置く）
 *   video: true で録画（out が必要）
 *   player: 'aoi' | 'yuki' | 'guest'（localStorage の kg1:current に入れる）
 *   storage: 復元する localStorage（{ key: value }）
 *   dayOffset: ページの Date を何日ずらすか
 *   shotEvery: 定期撮影の間隔（秒。0 でなし。既定 10）
 *   bursts: false で連写なし
 *   verbose: 進行を標準出力へ
 */
async function launch(o) {
  const opts = Object.assign({}, o || {});
  const { chromium } = require('playwright');
  const vp = resolveViewport(opts.viewport || opts.device);
  if (opts.out) fs.mkdirSync(opts.out, { recursive: true });
  if (opts.video && !opts.out) throw new Error('video には out（出力先）が必要です');
  const browser = await chromium.launch(opts.headless === false ? { headless: false } : undefined);
  const ctxOpts = {
    viewport: vp.size, screen: vp.size,
    deviceScaleFactor: opts.dpr || 1,
    isMobile: true, hasTouch: true,
    userAgent: opts.userAgent || IPAD_UA,
    locale: 'ja-JP', timezoneId: 'Asia/Tokyo',
  };
  // 録画は既定だと 800px に縮むので、画面と同じ大きさを指定する
  if (opts.video) ctxOpts.recordVideo = { dir: path.join(opts.out, '.video-tmp'), size: vp.size };
  const context = await browser.newContext(ctxOpts);
  await context.addInitScript(inpage, {
    player: opts.player || null,
    storage: opts.storage || null,
    dayOffsetMs: opts.dayOffset ? Math.round(opts.dayOffset * 86400000) : 0,
    audioProbe: opts.audioProbe !== false,
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const cdpShot = await context.newCDPSession(page);   // 撮影は別の接続で（タッチの送信を待たせない）
  const S = new Session({ browser, context, page, cdp, cdpShot, opts, viewport: vp.size, viewportName: vp.name, out: opts.out || null });
  sessions.set(page, S);
  if (opts.video) await S._clap();
  return S;
}

module.exports = { launch, Session, VIEWPORTS, IPAD_UA, sleep, BURST_OFFSETS, within };
