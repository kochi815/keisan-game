#!/usr/bin/env node
/*
 * KG.Store のテスト（Node）。 使い方: node tools/test-store.js
 * 保存・読込・バックアップ復旧・容量超過時の縮退・export/import、
 * 2つのページが同じ人のデータを持ったときに古い内容で上書きしないこと、保存できない環境での動き、
 * 1日の控え（snapDay / canUndo / undoDay。「きょうの分を なかったことに する」）を確かめる。
 * 失敗が1つでもあれば終了コード 1。
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const STORE_PATH = path.join(__dirname, '..', 'shared', 'store.js');
const LEARN_PATH = path.join(__dirname, '..', 'shared', 'learn.js');

// 毎回まっさらな KG.Store を読み込む
function freshStore() {
  delete require.cache[require.resolve(STORE_PATH)];
  globalThis.KG = {};
  return require(STORE_PATH);
}

// 容量に上限のある localStorage もどき（キー＋値の文字数の合計で数える）
function fakeStorage(capacity) {
  const m = new Map();
  const used = (skip) => {
    let n = 0;
    for (const [k, v] of m) if (k !== skip) n += k.length + v.length;
    return n;
  };
  return {
    writes: 0,
    capacity: capacity == null ? Infinity : capacity,
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) {
      v = String(v);
      if (used(k) + k.length + v.length > this.capacity) {
        const e = new Error('The quota has been exceeded.');
        e.name = 'QuotaExceededError';
        e.code = 22;
        throw e;
      }
      this.writes++;
      m.set(k, v);
    },
    removeItem(k) { m.delete(k); },
    used() { return used(); },
    keys() { return Array.from(m.keys()).sort(); },
    raw: m,
  };
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = (fn) => {           // わざと起こす警告で出力を汚さない
  const w = console.warn;
  console.warn = () => {};
  try { return fn(); } finally { console.warn = w; }
};

function bigSessions(n, pad) {
  const out = [];
  for (let i = 0; i < n; i++) out.push({ t: 1000 + i, game: 'a', n: 20, ok: 18, avgMs: 2100, score: i, note: 'x'.repeat(pad || 0) });
  return out;
}

// ------------------------------------------------------------------ 基本

test('Node（localStorage なし）ではメモリに保存する', () => {
  const S = freshStore();
  assert.strictEqual(S.persistent, false);
  const p = S.load('aoi');
  p.games.x = { lv: 3 };
  assert.strictEqual(S.save(p), true);
  S._forgetCache();
  assert.deepStrictEqual(S.load('aoi').games.x, { lv: 3 });
});

test('プレイヤーは固定の3人。新規プロフィールの形', () => {
  const S = freshStore();
  assert.deepStrictEqual(S.PLAYERS.map((p) => p.id), ['aoi', 'yuki', 'guest']);
  const st = fakeStorage();
  S._useStorage(st);
  const a = S.load('aoi');
  const y = S.load('yuki');
  assert.strictEqual(a.v, 1);
  assert.strictEqual(a.name, 'あおい');
  assert.strictEqual(a.grade, 2);
  assert.strictEqual(y.name, 'ゆき');
  assert.strictEqual(y.grade, 5);
  assert.strictEqual(typeof a.createdAt, 'number');
  assert.deepStrictEqual(a.games, {});
  assert.deepStrictEqual(a.sessions, []);
  assert.strictEqual(a.settings.sfx, 1);
  assert.strictEqual(a.settings.bgm, 1);
  assert.strictEqual(a.settings.padLayout, 'phone');
  assert.ok(st.getItem('kg1:p:aoi'), '作った時点で保存されている');
  assert.throws(() => S.load('nobody'));
});

test('現在のプレイヤー: get/set、知らない id は拒否', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  assert.strictEqual(S.getCurrentId(), null);
  assert.strictEqual(S.current(), null);
  assert.strictEqual(S.setCurrentId('yuki'), true);
  assert.strictEqual(st.getItem('kg1:current'), 'yuki');
  assert.strictEqual(S.getCurrentId(), 'yuki');
  assert.strictEqual(S.current().id, 'yuki');
  assert.strictEqual(S.setCurrentId('hacker'), false);
  assert.strictEqual(S.getCurrentId(), 'yuki');
  st.setItem('kg1:current', 'zzz');
  assert.strictEqual(S.getCurrentId(), null, '保存されている値がおかしければ null');
  S.setCurrentId(null);
  assert.strictEqual(st.getItem('kg1:current'), null);
});

test('保存 → ページを開き直す → 読込 で同じ内容', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('yuki');
  p.learn = { skills: { mul_7: { n: 12, acc: 0.9, ms: 2300, stars: 2, last: 5 } }, srs: [{ key: '7×8', box: 2 }] };
  S.game(p, 'musou', { level: 1 }).level = 7;
  p.settings.bgm = 0.4;
  p.settings.padLayout = 'calc';
  assert.strictEqual(S.save(p), true);
  const snapshot = JSON.parse(JSON.stringify(p));
  S._forgetCache();
  const q = S.load('yuki');
  assert.notStrictEqual(q, p);
  assert.deepStrictEqual(q, snapshot);
  assert.strictEqual(S.load('aoi').games.musou, undefined, '人ごとに分かれている');
});

test('同じページ内の load は同じオブジェクト。fresh で読み直し', () => {
  const S = freshStore();
  S._useStorage(fakeStorage());
  const a = S.load('aoi');
  assert.strictEqual(S.load('aoi'), a);
  a.games.g = { n: 1 };
  S.saveSoon(a);
  const b = S.load('aoi', { fresh: true });   // 書き残しは先に書かれる
  assert.notStrictEqual(b, a);
  assert.deepStrictEqual(b.games.g, { n: 1 });
});

test('game(): なければ defaults で作り、足りないキーだけ補う', () => {
  const S = freshStore();
  S._useStorage(fakeStorage());
  const p = S.load('aoi');
  const defaults = { level: 1, best: { score: 0, combo: 0 }, unlocked: ['a'] };
  const g = S.game(p, 'musou', defaults);
  assert.deepStrictEqual(g, defaults);
  assert.notStrictEqual(g.best, defaults.best, 'defaults を共有しない');
  g.level = 5;
  g.best.score = 999;
  g.unlocked.push('b');
  const g2 = S.game(p, 'musou', { level: 1, best: { score: 0, combo: 0, time: null }, unlocked: ['a'], stage: 1 });
  assert.strictEqual(g2, g);
  assert.strictEqual(g2.level, 5);
  assert.deepStrictEqual(g2.best, { score: 999, combo: 0, time: null });
  assert.deepStrictEqual(g2.unlocked, ['a', 'b']);
  assert.strictEqual(g2.stage, 1);
  assert.deepStrictEqual(defaults, { level: 1, best: { score: 0, combo: 0 }, unlocked: ['a'] }, 'defaults は書き換えない');
});

test('logSession(): t を付け、直近200件だけ残す', () => {
  const S = freshStore();
  S._useStorage(fakeStorage());
  const p = S.load('aoi');
  const before = Date.now();
  const e = S.logSession(p, { game: 'a', n: 10, ok: 9, avgMs: 2500, score: 100 });
  assert.ok(e.t >= before);
  for (let i = 0; i < 230; i++) S.logSession(p, { t: i, game: 'a', n: 1, ok: 1, avgMs: 1, score: i });
  assert.strictEqual(p.sessions.length, 200);
  assert.strictEqual(p.sessions[199].score, 229);
  assert.strictEqual(p.sessions[0].score, 30);
  S.flush();
  S._forgetCache();
  assert.strictEqual(S.load('aoi').sessions.length, 200);
});

test('saveSoon(): 約1秒後にまとめて1回書く。flush() で即時', async () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  const w0 = st.writes;
  for (let i = 0; i < 50; i++) { p.games.c = { i }; S.saveSoon(p); }
  assert.strictEqual(st.writes, w0, 'すぐには書かない');
  await sleep(600);
  S.saveSoon(p);            // 途中で呼んでも締め切りは延びない
  assert.strictEqual(st.writes, w0);
  await sleep(600);
  assert.ok(st.writes > w0, '1秒後に書かれた');
  assert.ok(st.writes - w0 <= 2, 'まとめて書く（main と、あれば bak）: ' + (st.writes - w0));
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.c.i, 49);

  p.games.c.i = 777;
  S.saveSoon(p);
  assert.strictEqual(S.flush(), true);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.c.i, 777);
  const w1 = st.writes;
  await sleep(1200);
  assert.strictEqual(st.writes, w1, 'flush 後に余計な書き込みをしない');
});

// ------------------------------------------------------------------ バックアップと復旧

test(':bak はページで最初の保存の直前の内容（毎回は更新しない）', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  p.games.g = { step: 1 };
  S.save(p);
  S._forgetCache();                       // ページを開き直す
  const q = S.load('aoi');
  q.games.g.step = 2;
  S.save(q);                              // ここで step:1 が :bak に入る
  q.games.g.step = 3;
  S.save(q);                              // 10分たっていないので :bak はそのまま
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.g.step, 3);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi:bak')).games.g.step, 1);
});

test('main が壊れていたら :bak から復旧する', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('yuki');
  p.games.g = { level: 9 };
  S.save(p);
  S._forgetCache();
  const q = S.load('yuki');
  q.games.g.level = 10;
  S.save(q);                              // :bak = level 9
  S._forgetCache();
  st.raw.set('kg1:p:yuki', '{"v":1,"id":"yuki","learn":{"sk');   // 途中で切れた JSON
  const r = quiet(() => S.load('yuki'));
  assert.strictEqual(r.games.g.level, 9);
  assert.strictEqual(S.lastRecovery.id, 'yuki');
  assert.strictEqual(S.lastRecovery.from, 'bak');
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:yuki')).games.g.level, 9, 'main を正しい内容に戻してある');
  assert.ok(st.getItem('kg1:p:yuki:bad').startsWith('{"v":1,"id":"yuki","learn":{"sk'), '読めなかった生データを残す');
});

test('壊れ方いろいろ: 空文字・配列・別人の id・learn なし', () => {
  for (const broken of ['', 'null', '[1,2,3]', '"text"', '{"v":1,"id":"aoi","learn":{}}', '{"v":1,"id":"yuki","games":{}}x']) {
    const S = freshStore();
    const st = fakeStorage();
    S._useStorage(st);
    const p = S.load('yuki');
    p.games.g = { level: 4 };
    S.save(p);
    S._forgetCache();
    S.save(S.load('yuki'));               // :bak を作る
    S._forgetCache();
    st.raw.set('kg1:p:yuki', broken);
    const r = quiet(() => S.load('yuki'));
    assert.strictEqual(r.id, 'yuki', broken);
    assert.strictEqual(r.games.g.level, 4, 'bak から戻る: ' + JSON.stringify(broken));
  }
});

test('壊れた main で :bak を上書きしない', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  p.games.g = { level: 2 };
  S.save(p);
  S._forgetCache();
  S.save(S.load('aoi'));                  // :bak = level 2
  const goodBak = st.getItem('kg1:p:aoi:bak');
  S._forgetCache();
  st.raw.set('kg1:p:aoi', '###');         // 開いている間に壊れた
  const mem = { v: 1, id: 'aoi', name: 'あおい', grade: 2, createdAt: 1, learn: {}, games: {}, settings: {}, sessions: [] };
  S.save(mem);                            // ページ最初の保存 → バックアップの更新を試みる
  assert.strictEqual(st.getItem('kg1:p:aoi:bak'), goodBak);
});

test('main も :bak も壊れていたら新しく作る（落ちない）', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  st.raw.set('kg1:p:aoi', '{{{');
  st.raw.set('kg1:p:aoi:bak', 'undefined');
  const p = quiet(() => S.load('aoi'));
  assert.strictEqual(p.id, 'aoi');
  assert.strictEqual(p.grade, 2);
  assert.deepStrictEqual(p.games, {});
  assert.strictEqual(S.lastRecovery.from, 'new');
  assert.strictEqual(st.getItem('kg1:p:aoi:bad'), '{{{');
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).id, 'aoi');
});

test('形が欠けているだけなら残っている部分を生かす', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  st.raw.set('kg1:p:aoi', JSON.stringify({ v: 1, id: 'aoi', games: { musou: { level: 6 } }, sessions: 'oops' }));
  const p = quiet(() => S.load('aoi'));
  assert.strictEqual(p.games.musou.level, 6);
  assert.deepStrictEqual(p.sessions, []);
  assert.deepStrictEqual(p.learn, {});
  assert.strictEqual(S.lastRecovery.from, 'salvage');
});

test('古い v（v なし）は移行する。おかしな設定値は直す', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  st.raw.set('kg1:p:yuki', JSON.stringify({
    id: 'yuki', learn: { skills: { a: 1 } }, games: { g: { level: 3 } },
    settings: { sfx: 5, bgm: 0.25, padLayout: 'weird' },
  }));
  const p = S.load('yuki');
  assert.strictEqual(S.lastRecovery, null, '移行は「復旧」ではない');
  assert.strictEqual(p.v, 1);
  assert.strictEqual(p.name, 'ゆき');
  assert.strictEqual(p.grade, 5);
  assert.deepStrictEqual(p.learn, { skills: { a: 1 } });
  assert.strictEqual(p.games.g.level, 3);
  assert.strictEqual(p.settings.sfx, 1);
  assert.strictEqual(p.settings.bgm, 0.25);
  assert.strictEqual(p.settings.padLayout, 'phone');
  assert.deepStrictEqual(p.sessions, []);

  // 新しい版が書いたデータは v を下げずに読む
  S._forgetCache();
  st.raw.set('kg1:p:yuki', JSON.stringify({ v: 7, id: 'yuki', learn: {}, future: { x: 1 } }));
  const q = S.load('yuki');
  assert.strictEqual(q.v, 7);
  assert.deepStrictEqual(q.future, { x: 1 });
});

// ------------------------------------------------------------------ 容量超過

test('1人分が300KBを超えたら履歴から削る', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  p.sessions = bigSessions(200, 3000);    // 約 600KB
  assert.ok(S.sizeOf(p) > 300 * 1024);
  assert.strictEqual(quiet(() => S.save(p)), true);
  assert.ok(st.getItem('kg1:p:aoi').length <= 300 * 1024, '保存後 ' + st.getItem('kg1:p:aoi').length);
  assert.ok(p.sessions.length < 200 && p.sessions.length >= 25);
  assert.strictEqual(p.sessions[p.sessions.length - 1].score, 199, '新しい方を残す');
});

test('容量超過: 古い sessions を削って保存する', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  p.games.g = { level: 12 };
  p.sessions = bigSessions(200, 100);     // 1件 約170文字 → 全体で約34KB
  st.capacity = st.used() + 12000;        // 200件は入らないが、50件なら入る
  assert.strictEqual(quiet(() => S.save(p)), true);
  assert.strictEqual(S.lastError, null);
  const saved = JSON.parse(st.getItem('kg1:p:aoi'));
  assert.strictEqual(saved.games.g.level, 12, '進行は守る');
  assert.ok(saved.sessions.length === 50, 'sessions = ' + saved.sessions.length);
  assert.strictEqual(saved.sessions[saved.sessions.length - 1].score, 199);
});

test('容量超過: :bad → 自分の :bak → 他人の :bak → おためし の順に空ける', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  // 3人とも main と :bak がある状態を作る
  for (const id of ['aoi', 'yuki', 'guest']) {
    const p = S.load(id);
    p.games.g = { filler: 'f'.repeat(4000), who: id };
    S.save(p);
  }
  S._forgetCache();
  for (const id of ['aoi', 'yuki', 'guest']) S.save(S.load(id));
  st.raw.set('kg1:p:yuki:bad', 'b'.repeat(3000));
  assert.deepStrictEqual(st.keys(), ['kg1:p:aoi', 'kg1:p:aoi:bak', 'kg1:p:guest', 'kg1:p:guest:bak', 'kg1:p:yuki', 'kg1:p:yuki:bak', 'kg1:p:yuki:bad'].sort());

  const p = S.load('aoi');
  const grow = (n) => { p.games.g.filler = 'f'.repeat(n); };
  st.capacity = st.used() + 100;          // ほぼ満杯

  grow(4000 + 2500);                      // :bad（3000）を消せば入る
  assert.strictEqual(quiet(() => S.save(p)), true);
  assert.ok(!st.raw.has('kg1:p:yuki:bad'));
  assert.ok(st.raw.has('kg1:p:aoi:bak'));

  grow(4000 + 2500 + 4000);               // 自分の :bak を消せば入る
  assert.strictEqual(quiet(() => S.save(p)), true);
  assert.ok(!st.raw.has('kg1:p:aoi:bak'));
  assert.ok(st.raw.has('kg1:p:yuki:bak') && st.raw.has('kg1:p:guest:bak'));

  grow(4000 + 2500 + 4000 + 8000);        // 他の人の :bak も消す
  assert.strictEqual(quiet(() => S.save(p)), true);
  assert.ok(!st.raw.has('kg1:p:yuki:bak') && !st.raw.has('kg1:p:guest:bak'));
  assert.ok(st.raw.has('kg1:p:guest'));

  grow(4000 + 2500 + 4000 + 8000 + 4000); // 最後におためしを消す
  assert.strictEqual(quiet(() => S.save(p)), true);
  assert.ok(!st.raw.has('kg1:p:guest'));
  assert.ok(st.raw.has('kg1:p:yuki'), 'もう1人の本データは絶対に消さない');
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:yuki')).games.g.who, 'yuki');
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.g.filler.length, 22500);
});

test('容量超過: どうしても入らなければ false。前の保存内容は壊さない', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('yuki');
  p.games.g = { level: 3 };
  S.save(p);
  const before = st.getItem('kg1:p:yuki');
  st.capacity = st.used() + 10;
  p.games.g.level = 4;
  p.games.huge = 'h'.repeat(50000);
  assert.strictEqual(quiet(() => S.save(p)), false);
  assert.ok(S.lastError && S.lastError.name === 'QuotaExceededError');
  assert.strictEqual(st.getItem('kg1:p:yuki'), before);
  assert.strictEqual(S.load('yuki').games.g.level, 4, 'メモリ上の内容は残る');
  // 空きができれば次は保存できる
  delete p.games.huge;
  assert.strictEqual(S.save(p), true);
  assert.strictEqual(S.lastError, null);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:yuki')).games.g.level, 4);
});

test('setItem が常に失敗する環境でも落ちない', () => {
  const S = freshStore();
  S._useStorage({
    getItem() { return null; },
    setItem() { throw new Error('SecurityError'); },
    removeItem() {},
  });
  const p = quiet(() => S.load('aoi'));
  assert.strictEqual(p.id, 'aoi');
  assert.strictEqual(quiet(() => S.save(p)), false);
  assert.strictEqual(quiet(() => S.setCurrentId('aoi')), false);
  assert.strictEqual(S.load('aoi'), p);
});

// ------------------------------------------------------------------ export / import / reset

test('exportAll → 別の端末で importAll すると同じ内容になる', () => {
  const S = freshStore();
  S._useStorage(fakeStorage());
  const a = S.load('aoi');
  a.learn = { skills: { add_1: { n: 30, acc: 0.95, ms: 1800, stars: 3, last: 9 } } };
  S.game(a, 'musou', {}).level = 4;
  S.logSession(a, { game: 'musou', n: 20, ok: 19, avgMs: 2000, score: 1234 });
  const y = S.load('yuki');
  y.learn = { skills: { frac_add: { n: 8, acc: 0.7, ms: 9000, stars: 0, last: 3 } } };
  y.settings.padLayout = 'calc';
  S.saveSoon(y);                          // 書き残しも export に入ること
  S.setCurrentId('yuki');
  const json = S.exportAll();
  assert.strictEqual(typeof json, 'string');
  const parsed = JSON.parse(json);
  assert.strictEqual(parsed.app, 'keisan-game');
  assert.deepStrictEqual(Object.keys(parsed.profiles).sort(), ['aoi', 'yuki']);

  const T = freshStore();                 // 別の端末
  const st2 = fakeStorage();
  T._useStorage(st2);
  const old = T.load('aoi');              // 取り込み先にあったデータ
  old.games.old = { keep: 'in-bak' };
  T.save(old);
  const res = T.importAll(json);
  assert.deepStrictEqual(res, { ok: true, imported: ['aoi', 'yuki'], error: null });
  assert.deepStrictEqual(T.load('aoi'), JSON.parse(JSON.stringify(a)));
  assert.deepStrictEqual(T.load('yuki'), JSON.parse(JSON.stringify(y)));
  assert.strictEqual(T.getCurrentId(), 'yuki');
  assert.strictEqual(JSON.parse(st2.getItem('kg1:p:aoi:bak')).games.old.keep, 'in-bak', '取り込み前の内容は :bak へ');
  assert.strictEqual(st2.getItem('kg1:p:guest'), null, 'バックアップに無い人は作らない');
});

test('importAll: おかしな入力は断る（例外を投げず、今のデータに触らない）', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  p.games.g = { level: 8 };
  S.save(p);
  const before = st.getItem('kg1:p:aoi');
  const bad = [
    '', 'こんにちは', '{', 'null', '[]', '{"app":"other","profiles":{}}',
    '{"app":"keisan-game"}', '{"app":"keisan-game","profiles":{}}',
    '{"app":"keisan-game","profiles":{"aoi":{"id":"yuki","learn":{}}}}',
    '{"app":"keisan-game","profiles":{"aoi":"x","nobody":{"id":"nobody","learn":{}}}}',
    '{"app":"keisan-game","profiles":{"aoi":{"id":"aoi"}}}',
    null, undefined, 42,
  ];
  for (const b of bad) {
    const r = S.importAll(b);
    assert.strictEqual(r.ok, false, String(b));
    assert.deepStrictEqual(r.imported, []);
    assert.strictEqual(typeof r.error, 'string');
  }
  assert.strictEqual(st.getItem('kg1:p:aoi'), before);
  assert.strictEqual(S.load('aoi').games.g.level, 8);
});

test('importAll: __proto__ を含むデータで他のオブジェクトを汚さない', () => {
  const S = freshStore();
  S._useStorage(fakeStorage());
  const evil = '{"app":"keisan-game","profiles":{"aoi":{"id":"aoi","learn":{},"settings":{"__proto__":{"polluted":1}},"games":{"g":{"__proto__":{"polluted":1}}}}}}';
  const r = S.importAll(evil);
  assert.strictEqual(r.ok, true);
  S.game(S.load('aoi'), 'g', { a: 1 });
  assert.strictEqual({}.polluted, undefined);
  assert.strictEqual(S.load('aoi').settings.sfx, 1);
});

test('reset(): まっさらにする。おためしは学年を変えられる。前の内容は :bak', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const g = S.load('guest');
  g.games.x = { level: 5 };
  S.logSession(g, { game: 'x', n: 5, ok: 5, avgMs: 1000, score: 1 });
  const fresh = S.reset('guest', { grade: 5 });
  assert.strictEqual(fresh.grade, 5);
  assert.deepStrictEqual(fresh.games, {});
  assert.deepStrictEqual(fresh.sessions, []);
  assert.strictEqual(S.load('guest'), fresh);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:guest')).grade, 5);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:guest:bak')).games.x.level, 5);
  assert.strictEqual(S.reset('guest').grade, 2, '学年を指定しなければ既定に戻る');
  assert.strictEqual(S.reset('guest', { grade: 99 }).grade, 2);
  assert.throws(() => S.reset('nobody'));
});

test('setGrade(): 学年だけを変える（記録は残す）。KG.Learn.setGrade があれば呼ぶ', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const g = S.load('guest');
  g.games.x = { level: 5 };
  assert.strictEqual(S.setGrade(g, 5), true);
  assert.strictEqual(g.grade, 5);
  assert.strictEqual(g.games.x.level, 5);
  assert.strictEqual(S.setGrade(g, 0), false);
  assert.strictEqual(S.setGrade(g, 2.5), false);
  assert.strictEqual(g.grade, 5);
  S.flush();
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:guest')).grade, 5);

  const calls = [];
  globalThis.KG.Learn = {
    create(grade) { return { grade }; },
    migrate() {},
    setGrade(state, grade) { calls.push(grade); state.grade = grade; },
  };
  S._forgetCache();
  const h = S.load('guest');              // learn が空なので、ここで create(5) される
  assert.deepStrictEqual(h.learn, { grade: 5 });
  S.setGrade(h, 2);
  assert.deepStrictEqual(calls, [2]);
  assert.deepStrictEqual(h.learn, { grade: 2 });
});

// ------------------------------------------------------------------ KG.Learn との連携（遅延参照）

test('KG.Learn が無いページで作ったプロフィールは、あるページで初めて learn を作る', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  assert.deepStrictEqual(S.load('yuki').learn, {});
  S._forgetCache();
  const calls = [];
  globalThis.KG.Learn = {
    create(grade) { calls.push(['create', grade]); return { grade, skills: {}, made: true }; },
    migrate(state, grade) { calls.push(['migrate', grade]); state.migrated = (state.migrated || 0) + 1; },
  };
  const p = S.load('yuki');
  assert.deepStrictEqual(calls, [['create', 5]]);
  assert.deepStrictEqual(p.learn, { grade: 5, skills: {}, made: true });
  S.load('yuki');
  assert.strictEqual(calls.length, 1, '同じページでは1回だけ');
  S.save(p);
  S._forgetCache();
  const q = S.load('yuki');
  assert.deepStrictEqual(calls[1], ['migrate', 5]);
  assert.strictEqual(q.learn.migrated, 1, 'その場で直す migrate');
  assert.strictEqual(q.learn.made, true);
});

test('KG.Learn.migrate が新しい状態を返す実装でも、例外を投げても動く', () => {
  const S = freshStore();
  S._useStorage(fakeStorage());
  globalThis.KG.Learn = {
    create(grade) { return { grade, gen: 1 }; },
    migrate(state) { return Object.assign({}, state, { gen: 2 }); },
  };
  S.save(S.load('aoi'));
  S._forgetCache();
  assert.strictEqual(S.load('aoi').learn.gen, 2);
  S.save(S.load('aoi'));
  S._forgetCache();
  globalThis.KG.Learn = { create() { throw new Error('boom'); }, migrate() { throw new Error('boom'); } };
  const p = quiet(() => S.load('aoi'));
  assert.strictEqual(p.learn.gen, 2, 'migrate が失敗しても元の状態のまま返す');
  const g = quiet(() => S.reset('guest'));
  assert.deepStrictEqual(g.learn, {});
});

test('本物の shared/learn.js と組み合わせる（あれば）', () => {
  if (!fs.existsSync(LEARN_PATH)) return 'SKIP: shared/learn.js がまだ無い';
  delete require.cache[require.resolve(STORE_PATH)];
  delete require.cache[require.resolve(LEARN_PATH)];
  globalThis.KG = {};
  require(LEARN_PATH);
  const S = require(STORE_PATH);
  const st = fakeStorage();
  S._useStorage(st);
  for (const id of ['aoi', 'yuki']) {
    const p = S.load(id);
    assert.ok(Object.keys(p.learn).length > 0, 'learn が作られている');
    assert.strictEqual(S.save(p), true);
    assert.ok(S.sizeOf(p) < 300 * 1024);
    const snap = JSON.parse(JSON.stringify(p));
    S._forgetCache();
    const q = S.load(id);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(q)).games, snap.games);
    assert.ok(Object.keys(q.learn).length > 0);
  }
});

// ------------------------------------------------------------------ 2つのページ・保存できない環境

// 同じ保存先を見る「別のページ」を作る（freshStore はモジュールを読み直すので、前のものは前のページとして生き続ける）
function twoPages(st) {
  const A = freshStore();
  A._useStorage(st);
  const B = freshStore();
  B._useStorage(st);
  return [A, B];
}

test('2つのページ: ほかのページが書きかえたあとの古い内容では上書きしない', () => {
  const st = fakeStorage();
  const [A, B] = twoPages(st);
  const a = A.load('aoi');                 // ランチャーが読んだ
  const b = B.load('aoi');                 // ゲームが読んだ
  B.game(b, 'zuba', { level: 1 }).level = 9;
  B.logSession(b, { game: 'zuba', n: 20, ok: 19 });
  assert.strictEqual(B.save(b), true);     // ゲームが進めて保存した
  const seen = [];
  A.onExternalChange((ids) => seen.push(ids.join(',')));
  assert.strictEqual(A.isStale('aoi'), true);
  assert.strictEqual(A.isStale('yuki'), false, '読んでいない人は対象外');
  a.settings.bgm = 0.2;                    // ランチャーが古い内容のまま設定を変えて保存しようとする
  assert.strictEqual(quiet(() => A.save(a)), false, '古い内容では書かない');
  assert.strictEqual(A.lastError.message, 'stale');
  assert.deepStrictEqual(seen, ['aoi'], 'onExternalChange で1回だけ知らせる');
  const stored = JSON.parse(st.getItem('kg1:p:aoi'));
  assert.strictEqual(stored.games.zuba.level, 9, 'ゲームの記録が残っている');
  assert.strictEqual(stored.sessions.length, 1);
  assert.strictEqual(A.saveSoon(a), false, 'saveSoon も受け付けない');
  assert.strictEqual(A.flush(), true);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.zuba.level, 9);
  assert.strictEqual(A.load('aoi'), a, '同じページ内では（古くても）同じオブジェクト');

  // 読み直せば、新しい内容で続けられる。それまで持っていた古いオブジェクトは以後も書かれない
  const fresh = A.load('aoi', { fresh: true });
  assert.notStrictEqual(fresh, a);
  assert.strictEqual(fresh.games.zuba.level, 9);
  assert.strictEqual(A.isStale('aoi'), false);
  fresh.settings.bgm = 0.3;
  assert.strictEqual(A.save(fresh), true);
  assert.strictEqual(A.save(a), false, '古いオブジェクトは読み直したあとも書けない');
  assert.strictEqual(A.saveSoon(a), false);
  const end = JSON.parse(st.getItem('kg1:p:aoi'));
  assert.strictEqual(end.games.zuba.level, 9);
  assert.strictEqual(end.settings.bgm, 0.3);
  assert.deepStrictEqual(seen, ['aoi']);
});

test('2つのページ: 書き残し（saveSoon）も、ページを離れるときの flush で古い内容を書かない', async () => {
  const st = fakeStorage();
  const [A, B] = twoPages(st);
  const a = A.load('yuki');
  a.games.x = { n: 1 };
  A.saveSoon(a);                           // まだ書かれていない
  const b = B.load('yuki');
  b.games.y = { n: 2 };
  assert.strictEqual(B.save(b), true);
  assert.deepStrictEqual(quiet(() => A._checkExternal()), ['yuki'], '表示に戻ったときの確認で気づく');
  assert.deepStrictEqual(A._checkExternal(), [], '2回は知らせない');
  assert.strictEqual(A.flush(), true);
  await sleep(1100);
  const stored = JSON.parse(st.getItem('kg1:p:yuki'));
  assert.deepStrictEqual(stored.games, { y: { n: 2 } }, 'あとから書かれた内容がそのまま残る');
});

test('2つのページ: 同じ内容・別の人・自分の書き込みでは「古い」と見なさない', () => {
  const st = fakeStorage();
  const [A, B] = twoPages(st);
  const a = A.load('aoi');
  B.load('aoi');
  const y = B.load('yuki');
  y.games.g = { n: 1 };
  assert.strictEqual(B.save(y), true);     // 別の人を書いた
  assert.strictEqual(A.isStale('aoi'), false);
  for (let i = 0; i < 5; i++) {            // 自分で何度書いても古くならない
    a.games.g = { n: i };
    assert.strictEqual(A.save(a), true);
    assert.strictEqual(A.isStale('aoi'), false);
  }
  A.logSession(a, { game: 'g' });
  assert.strictEqual(A.flush(), true);
  assert.strictEqual(A.isStale(), false);
  assert.strictEqual(B.isStale('aoi'), true, 'B から見れば A が書きかえた');
});

test('2つのページ: 保存先から消えた・壊れたときは、手元の内容で書き直す', () => {
  const st = fakeStorage();
  const S = freshStore();
  S._useStorage(st);
  const p = S.load('aoi');
  p.games.g = { level: 3 };
  assert.strictEqual(S.save(p), true);
  st.removeItem('kg1:p:aoi');              // Safari が保存データを消した
  assert.strictEqual(S.isStale('aoi'), false);
  p.games.g.level = 4;
  assert.strictEqual(S.save(p), true);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.g.level, 4);
  st.setItem('kg1:p:aoi', '{"id":"aoi","lea');   // 途中で切れた
  p.games.g.level = 5;
  assert.strictEqual(S.save(p), true);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.g.level, 5);
  st.setItem('kg1:p:aoi', JSON.stringify({ id: 'yuki', learn: {} }));   // 別人のデータ
  assert.strictEqual(S.save(p), true);
});

test('2つのページ: reset・importAll はわざと置きかえる。相手のページは古くなる。export は新しいほうを出す', () => {
  const st = fakeStorage();
  const [A, B] = twoPages(st);
  const a = A.load('guest');
  const b = B.load('guest');
  b.games.g = { level: 2 };
  assert.strictEqual(B.save(b), true);
  const g = A.reset('guest', { grade: 5 });          // 古くなっていても reset は通る
  assert.strictEqual(g.grade, 5);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:guest')).grade, 5);
  assert.strictEqual(A.isStale('guest'), false);
  assert.strictEqual(A.save(a), false, 'reset 前のオブジェクトは書けない');
  assert.strictEqual(B.isStale('guest'), true);
  assert.strictEqual(quiet(() => B.save(b)), false);
  // B の手元は古い。exportAll は保存先（A が reset したあと）の内容を出す
  const out = JSON.parse(quiet(() => B.exportAll()));
  assert.strictEqual(out.profiles.guest.grade, 5);
  assert.strictEqual(out.profiles.guest.games.g, undefined);
  // 古くなったページでも importAll は通る
  const res = B.importAll(JSON.stringify({ app: 'keisan-game', profiles: { guest: { id: 'guest', learn: {}, games: { z: { n: 7 } } } } }));
  assert.strictEqual(res.ok, true);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:guest')).games.z.n, 7);
  assert.strictEqual(B.isStale('guest'), false);
  assert.strictEqual(B.load('guest').games.z.n, 7);
});

test('保存できない環境: 今のプレイヤーはメモリで通り、次のページへは volatileCurrent で渡せる', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  assert.strictEqual(S.canSave(), true);
  assert.strictEqual(S.setCurrentId('aoi'), true);
  assert.strictEqual(S.volatileCurrent(), null, '保存できているなら渡す必要なし');
  assert.strictEqual(st.getItem('kg1:probe'), null, 'canSave の試し書きは残さない');

  // 読めるが書けない（容量ゼロ・書き込み禁止）
  const T = freshStore();
  T._useStorage({ getItem() { return null; }, setItem() { throw new Error('QuotaExceededError'); }, removeItem() {} });
  assert.strictEqual(T.canSave(), false);
  assert.strictEqual(T.getCurrentId(), null);
  assert.strictEqual(T.setCurrentId('yuki'), false, '戻り値は「保存できたか」');
  assert.strictEqual(T.getCurrentId(), 'yuki', 'このページの中では選んだ人で通る');
  assert.strictEqual(T.current().id, 'yuki');
  assert.strictEqual(T.volatileCurrent(), 'yuki');
  assert.strictEqual(T.setCurrentId('nobody'), false);
  assert.strictEqual(T.getCurrentId(), 'yuki');
  T.setCurrentId(null);
  assert.strictEqual(T.getCurrentId(), null);
  assert.strictEqual(T.volatileCurrent(), null);

  // メモリにしか保存できない（Cookie をすべてブロック、Node）
  const M = freshStore();
  assert.strictEqual(M.persistent, false);
  assert.strictEqual(M.canSave(), false);
  M.setCurrentId('aoi');
  assert.strictEqual(M.volatileCurrent(), 'aoi');
});

test('保存できない環境: 保存先に今のプレイヤーが無ければ URL の ?player= を見る', () => {
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'location');
  const before = globalThis.location;
  try {
    globalThis.location = { search: '?require=1&player=yuki' };
    const S = freshStore();
    const st = fakeStorage();
    S._useStorage(st);
    assert.strictEqual(S.getCurrentId(), 'yuki');
    assert.strictEqual(S.volatileCurrent(), 'yuki', '保存先には無いので、次のページへも渡す');
    S.setCurrentId('aoi');
    assert.strictEqual(S.getCurrentId(), 'aoi', '保存先にあればそちらが正');
    S.setCurrentId(null);
    assert.strictEqual(S.getCurrentId(), null, 'このページで「だれでもない」にしたら URL には戻らない');
    globalThis.location = { search: '?player=nobody' };
    S._forgetCache();
    assert.strictEqual(S.getCurrentId(), null, '知らない id は無視');
    globalThis.location = { search: '?xplayer=aoi&players=yuki' };
    assert.strictEqual(S.getCurrentId(), null);
  } finally {
    if (had) globalThis.location = before; else delete globalThis.location;
  }
});

// ------------------------------------------------------------------ 1日の控え（snapDay / canUndo / undoDay）

const DAY = 'kg1:p:aoi:day';
const T0 = new Date(2026, 11, 28, 10, 0, 0).getTime();       // ある日の朝10時
const H = 3600000;
// 1回遊んだことにする（学習・ゲーム・履歴が進む）
function playOnce(S, p, n) {
  S.game(p, 'zuba', { stars: 0 }).stars += n;
  p.learn.n = (p.learn.n || 0) + n;
  S.logSession(p, { game: 'zuba', n, ok: n, t: T0 });
  return S.flush();
}

test('1日の控え: その日はじめて問題を解く前の内容を、別のキーに1つだけ。戻すと、きょうの分だけが消える', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  playOnce(S, p, 5);                                        // きのうまでの分
  const before = st.getItem('kg1:p:aoi');
  assert.strictEqual(S.canUndo('aoi', T0), null, '控えが無ければ戻せない');
  assert.strictEqual(S.undoDay('aoi', T0), null);
  assert.strictEqual(S.snapDay(p, T0), true);
  assert.strictEqual(st.getItem('kg1:p:aoi'), before, '本体は書きかえない');
  assert.strictEqual(S.canUndo('aoi', T0), null, 'まだ何も変わっていなければ、戻すものが無い');
  playOnce(S, p, 7);
  assert.strictEqual(S.snapDay(p, T0 + H), true);           // 2回目から
  playOnce(S, p, 3);
  assert.strictEqual(S.snapDay('aoi', T0 + 2 * H), true, 'id で呼んでもよい');
  assert.ok(st.getItem(DAY).endsWith(before), '控えは、1回目の前のまま');
  assert.deepStrictEqual(S.canUndo('aoi', T0 + 3 * H), { at: T0, day: '2026-12-28' });
  p.settings.bgm = 0.3;                                     // きょう おうちの人が音を変えた
  p.settings.ahead = 'off';
  S.save(p);
  const back = S.undoDay('aoi', T0 + 3 * H);
  assert.strictEqual(back.games.zuba.stars, 5);
  assert.strictEqual(back.learn.n, 5);
  assert.strictEqual(back.sessions.length, 1);
  assert.strictEqual(back.settings.bgm, 0.3, '設定は、いまのまま');
  assert.strictEqual(back.settings.ahead, 'off');
  assert.strictEqual(S.load('aoi'), back, 'このページの load も、戻した内容になる');
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.zuba.stars, 5);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi:bak')).games.zuba.stars, 15, '戻す直前の内容は :bak に残る');
  assert.strictEqual(st.getItem(DAY), null);
  assert.strictEqual(S.canUndo('aoi', T0 + 3 * H), null, '続けて2回は戻さない');
  assert.strictEqual(S.save(p), false, '戻す前のオブジェクトは、もう書けない');
  // 戻したあとも、ふつうに続けられる。もう一度まちがえても、また戻せる
  assert.strictEqual(S.snapDay(back, T0 + 4 * H), true);
  playOnce(S, back, 2);
  assert.strictEqual(S.undoDay('aoi', T0 + 5 * H).games.zuba.stars, 5);
});

test('1日の控え: 1日の境目は朝の3時。きのうの控えでは戻せず、つぎの日に取り直す。人ごとに別', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  const night = new Date(2026, 11, 28, 23, 50).getTime(), late = new Date(2026, 11, 29, 2, 30).getTime(), next = new Date(2026, 11, 29, 3, 30).getTime();
  S.snapDay(p, night);
  playOnce(S, p, 4);
  assert.strictEqual(S.snapDay(p, late), true);
  assert.ok(S.canUndo('aoi', late), '夜中の2時半は、まだ「きょう」');
  assert.strictEqual(S.canUndo('aoi', next), null, '朝の3時をすぎたら、きのうの分は戻せない');
  assert.strictEqual(S.undoDay('aoi', next), null);
  assert.strictEqual(S.load('aoi').games.zuba.stars, 4);
  S.snapDay(p, next);                                       // つぎの日のはじめ
  playOnce(S, p, 1);
  assert.strictEqual(S.undoDay('aoi', next + H).games.zuba.stars, 4, 'きのうの分は残る');
  const y = S.load('yuki');
  S.snapDay(y, next);
  playOnce(S, y, 9);
  S.snapDay(S.load('aoi'), next);
  playOnce(S, S.load('aoi'), 9);
  S.undoDay('aoi', next);
  assert.strictEqual(S.load('yuki').games.zuba.stars, 9, 'ほかの人には関係ない');
  assert.strictEqual(S.canUndo('nobody', next), null);
  assert.strictEqual(S.snapDay({ id: 'nobody' }, next), false);
});

test('1日の控え: ランチャー・2つのゲームのどこから始めても1日1回。戻したあと、ほかのページの古い内容で上書きされない', async () => {
  const st = fakeStorage();
  const [A, B] = twoPages(st);                              // A＝ランチャー（おうちの人ページ）、B＝ゲーム
  const C = freshStore();
  C._useStorage(st);                                        // C＝朝から開いたままの、もう1つのタブ
  const a0 = A.load('aoi');
  playOnce(A, a0, 5);
  const c = C.load('aoi');
  const morning = st.getItem('kg1:p:aoi');
  const b = B.load('aoi');
  assert.strictEqual(B.snapDay(b, T0), true);
  playOnce(B, b, 6);
  const a = A.load('aoi', { fresh: true });
  assert.strictEqual(A.snapDay(a, T0 + H), true);           // もう1つのゲームから。控え直さない
  assert.ok(st.getItem(DAY).endsWith(morning));
  playOnce(A, a, 7);
  assert.strictEqual(quiet(() => B.isStale('aoi')), true);
  const b2 = B.load('aoi', { fresh: true });
  b2.games.zuba.stars += 100;
  assert.strictEqual(B.saveSoon(b2), true);                 // ゲームが、まだ書いていない書き残しを持っている
  const back = A.undoDay('aoi', T0 + 2 * H);
  assert.strictEqual(back.games.zuba.stars, 5);
  await sleep(1100);                                        // 書き残しの時刻をすぎても
  quiet(() => B.flush());
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.zuba.stars, 5, 'ゲームの書き残しで もどらない');
  assert.strictEqual(quiet(() => B.save(b2)), false);
  // 朝の内容をそのまま持っているタブも、「書きかわった」と気づく
  c.games.zuba.stars = 777;
  assert.strictEqual(quiet(() => C.save(c)), false);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.zuba.stars, 5);
  assert.strictEqual(C.load('aoi', { fresh: true }).games.zuba.stars, 5);
});

test('1日の控え: 書き残し（saveSoon）があっても、戻せるかどうか・戻す中身を まちがえない', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  S.snapDay(p, T0);
  S.game(p, 'zuba', { stars: 0 }).stars = 8;
  S.saveSoon(p);
  assert.ok(S.canUndo('aoi', T0), 'まだ書いていない分も「変わった」に入れる');
  const back = S.undoDay('aoi', T0);
  assert.strictEqual(back.games.zuba, undefined);
  S.flush();
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).games.zuba, undefined);
});

test('1日の控え: 容量が足りないときは、本体の保存が先。控えは黙って あきらめる', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  p.games.g = { filler: 'f'.repeat(4000) };
  p.sessions = bigSessions(200);
  S.save(p);
  const main = st.getItem('kg1:p:aoi');
  st.capacity = st.used() + 1000;
  assert.strictEqual(S.snapDay(p, T0), false, '入らない');
  assert.strictEqual(st.getItem(DAY), null, '半端なものを残さない');
  assert.strictEqual(st.getItem('kg1:p:aoi'), main);
  assert.strictEqual(S.canUndo('aoi', T0), null);
  assert.strictEqual(S.save(p), true);
  // 控えが入ったあとで いっぱいになったら、履歴を削るより先に、控えを消す（ほかの人の分から）
  st.capacity = Infinity;
  const y = S.load('yuki');
  assert.strictEqual(S.snapDay(y, T0), true);
  assert.strictEqual(S.snapDay(p, T0), true);
  const day2 = 'kg1:p:yuki:day';
  st.capacity = st.used() + 10;
  p.games.g.filler = 'f'.repeat(4000 + 200);
  assert.strictEqual(quiet(() => S.save(p)), true);
  assert.strictEqual(st.getItem(day2), null);
  assert.ok(st.getItem(DAY), '自分の控えは、まだある');
  st.capacity = st.used() + 10;
  p.games.g.filler = 'f'.repeat(4000 + 2000);
  assert.strictEqual(quiet(() => S.save(p)), true);
  assert.strictEqual(st.getItem(DAY), null);
  assert.strictEqual(JSON.parse(st.getItem('kg1:p:aoi')).sessions.length, 200, '履歴は削られていない');
});

test('1日の控え: 戻すときに書けなければ、何も変えない。いつも書けない・メモリだけの環境でも落ちない', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  playOnce(S, p, 5);
  S.snapDay(p, T0);
  playOnce(S, p, 6);
  const cur = st.getItem('kg1:p:aoi'), set = st.setItem;
  st.setItem = function () { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; };
  assert.strictEqual(quiet(() => S.undoDay('aoi', T0)), null);
  assert.strictEqual(st.getItem('kg1:p:aoi'), cur, '前のまま');
  assert.strictEqual(S.load('aoi').games.zuba.stars, 11);
  st.setItem = set;
  p.games.zuba.stars = 12;
  assert.strictEqual(S.save(p), true, 'そのあとも ふつうに保存できる');

  const X = freshStore();
  X._useStorage({ getItem() { return null; }, setItem() { throw new Error('SecurityError'); }, removeItem() {} });
  const q = quiet(() => X.load('aoi'));
  assert.strictEqual(X.snapDay(q, T0), false);
  assert.strictEqual(X.canUndo('aoi', T0), null);
  assert.strictEqual(X.undoDay('aoi', T0), null);
  const M = freshStore();                                   // localStorage が無い（メモリだけ）
  const m = M.load('aoi');
  assert.strictEqual(M.snapDay(m, T0), true);
  playOnce(M, m, 3);
  assert.strictEqual(M.undoDay('aoi', T0).games.zuba, undefined);
});

test('1日の控え: 壊れた控えは使わない。reset・取りこみのあとは、前の「きょう」に戻さない。main も :bak も壊れたら控えから復旧', () => {
  const S = freshStore();
  const st = fakeStorage();
  S._useStorage(st);
  const p = S.load('aoi');
  playOnce(S, p, 5);
  S.snapDay(p, T0);
  playOnce(S, p, 6);
  const good = st.getItem(DAY);
  st.raw.set(DAY, good.slice(0, good.length - 40));
  assert.strictEqual(S.canUndo('aoi', T0), null);
  assert.strictEqual(S.undoDay('aoi', T0), null);
  st.raw.set(DAY, 'xx');
  assert.strictEqual(S.snapDay(p, T0), true, '読めない控えは、取り直す');
  S.reset('aoi');
  assert.strictEqual(st.getItem(DAY), null);
  const q = S.load('aoi');
  S.snapDay(q, T0);
  playOnce(S, q, 2);
  const json = S.exportAll();
  assert.ok(json.indexOf(':day') < 0);
  S.importAll(json);
  assert.strictEqual(S.canUndo('aoi', T0), null);
  // 復旧
  const r = S.load('aoi');
  S.snapDay(r, T0);
  st.raw.set('kg1:p:aoi', '{"id":"aoi","lea');
  st.raw.set('kg1:p:aoi:bak', 'broken');
  quiet(() => S.load('aoi', { fresh: true }));
  assert.strictEqual(S.lastRecovery.from, 'day');
  assert.strictEqual(S.load('aoi').games.zuba.stars, 2);
});

// ------------------------------------------------------------------ 実行

(async () => {
  let failed = 0;
  let skipped = 0;
  for (const t of tests) {
    try {
      const r = await t.fn();
      if (typeof r === 'string' && r.startsWith('SKIP')) { skipped++; console.log('  -  ' + t.name + ' … ' + r); }
      else console.log('  ok ' + t.name);
    } catch (e) {
      failed++;
      console.log('  NG ' + t.name);
      console.log(String(e && e.stack || e).split('\n').map((l) => '       ' + l).join('\n'));
    }
  }
  console.log('\n' + (tests.length - failed - skipped) + ' passed, ' + failed + ' failed, ' + skipped + ' skipped（全 ' + tests.length + ' 件）');
  process.exit(failed ? 1 : 0);
})();
