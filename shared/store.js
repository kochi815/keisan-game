/*
 * KG.Store — 人ごとの保存（localStorage）。仕様は docs/ARCHITECTURE.md の 3。
 *
 * 契約に書かれていない細部（ここで決めたこと）:
 * - load(id) は同じページ内では同じオブジェクトを返す（2か所で別々に読んで上書きし合う事故を防ぐ）。
 *   読み直したいときは load(id, { fresh: true })。
 * - :bak（1世代前）は「このページで最初に保存する直前の内容」。以後は10分に1回だけ更新する。
 *   毎回コピーすると main とほぼ同じ内容になり、壊れたデータで上書きされやすいため。
 *   コピー前に main が正しい形かを確かめる（壊れた main で :bak をつぶさない）。
 * - main も :bak も壊れていたら新しく作る。読めなかった生データは kg1:p:<id>:bad に1つだけ残す（救出用）。
 * - 容量超過時の縮退の順番: sessions を 100→50→20 件に削る → :bad を全部消す → 自分の :bak を消す
 *   → 他の人の :bak を消す → おためしのデータを消す。それでもだめなら false を返す（メモリ上には残る）。
 * - save()/saveSoon()/flush() は成功なら true。失敗の理由は KG.Store.lastError。
 * - exportAll() は JSON 文字列、importAll() は { ok, imported:[id…], error } を返す（例外は投げない）。
 *   取り込みでは今のデータを :bak に退避してから置き換える。
 * - reset(id, { grade }) は新しいプロフィールを返す。消す前の内容は :bak に退避する。
 * - setGrade(profile, grade) は学年を変える（おためし用）。記録は残したまま、KG.Learn.setGrade があればそれも呼ぶ。
 * - settings には padSide:'right'（テンキーを左右どちらに置くか。きき手）も入れてある。
 * - learn は KG.Learn があるときだけ作る・補う。無いときは {} のままにして、KG.Learn が読み込まれた
 *   ページで load したときに初めて KG.Learn.create(grade) する（遅延参照）。
 * - localStorage が使えない環境（Node など）ではメモリに保存する（KG.Store.persistent === false）。
 *
 * 2つのページが同じ人のデータを持ったときの上書き事故（ランチャーとゲーム、2つのタブ、「戻る」で復元されたページ）:
 *   方針は「ページを表示するたびに読み直す。古い内容では書かない」。
 *   1. ページは表示のたびに作り直す前提（移動は KG.Platform.go。bfcache から復元されたページは KG.Platform が読み込み直す）。
 *   2. このページが最後に読んだ・書いた内容を覚えておき、書く前に保存先と比べる。ほかのページが書きかえていたら
 *      書かずに false を返す（lastError.message === 'stale'）。古い内容で新しい記録を消さない。
 *      保存先から消えていた・壊れていたときは「書きかえ」と見なさず、手元の内容で書き直す。
 *   3. 書きかえに気づいたら（storage イベント・表示に戻ったとき・書こうとしたとき）onExternalChange(cb) の cb([id…]) を呼ぶ。
 *      KG.Platform.init() はこれを受けてページを読み込み直す。自分で読み直すなら load(id, { fresh: true })
 *      （それまで持っていた古いオブジェクトは、以後 save しても書かれない）。isStale(id) で今の状態がわかる。
 *
 * 保存先が使えない・書けない環境（Cookie をすべてブロック、容量ゼロ）でも遊べるようにするための決めごと:
 *   - 今のプレイヤー id はメモリにも持つ（setCurrentId は書けなくても、このページの中では有効。戻り値は「保存できたか」）。
 *   - getCurrentId() は保存先に無ければ URL の ?player= を見る。次のページへは KG.Platform.go() が
 *     volatileCurrent()（保存先に残せていない id）を ?player= に付けて引き継ぐ。
 *   - canSave() は「いま実際に書けるか」を試して返す（おうちの人メニューや注意書き用）。
 *
 * 1日の控え（第8版。docs/spec-final2.md 2.9。友だちや妹が、まちがえて姉の名前で遊んだとき用）:
 *   - snapDay(profile, now)  その日はじめて問題を解く前に呼ぶ（KG.Learn.begin のすぐ前）。保存先にある内容を、別のキー
 *     （kg1:p:<id>:day）に1つだけ控える。その日の2回目からは何もしない（どのゲーム・ページから呼んでもよい）。→ 控えがあれば true。
 *     1日の境目は KG.Learn と同じ、朝の3時。控えられなくても（容量・書けない設定）本体の保存には何も起きない。
 *   - canUndo(id, now)       きょうの分を戻せるなら { at（控えた時刻）, day }、戻せないなら null（控えが無い・きのうの控え・控えてから何も変わっていない）。
 *   - undoDay(id, now)       きょうの分を なかったことにして、戻した profile を返す（戻せないとき・書けないときは null。そのときは何も変わらない）。
 *     学習・ゲームの進み・履歴が控えた時のものになる。設定（音・テンキーの並び・先取り など settings）は、いまのまま残す。
 *     戻す直前の内容は :bak に残る。控えは消える（つぎに問題を解く前に、また控える）。
 *     ほかのタブ・ページが持っている古い内容は「古い」と見なされ、以後 書かれない（上の 2）。戻したページは、返ってきた profile を使うか、読み込み直す。
 *   - 容量が足りないときは、履歴を削るより先に、この控えを消す（自分以外 → 自分）。
 *   - main も :bak も壊れていたときは、この控えからも復旧する（from: 'day'）。
 */
(function () {
  'use strict';
  var KG = (globalThis.KG = globalThis.KG || {});

  var PREFIX = 'kg1:';
  var K_CURRENT = PREFIX + 'current';
  var VERSION = 1;
  var MAX_SESSIONS = 200;
  var MAX_CHARS = 300 * 1024;        // 1人分の JSON の上限（文字数。localStorage は UTF-16 なので実サイズは約2倍）
  var SAVE_DELAY = 1000;
  var BAK_INTERVAL = 10 * 60 * 1000;
  var DAY_FROM = 3 * 3600000;        // 1日の境目は朝の3時（KG.Learn と同じ）

  var PLAYERS = [
    { id: 'aoi', name: 'あおい', grade: 2 },
    { id: 'yuki', name: 'ゆき', grade: 5 },
    { id: 'guest', name: 'おためし', grade: 2 },
  ];

  var DEFAULT_SETTINGS = { sfx: 1, bgm: 1, padLayout: 'phone', padSide: 'right' };

  if (KG.Store && KG.Store.VERSION) {          // 二重に読み込まれても状態を作り直さない
    if (typeof module !== 'undefined') module.exports = KG.Store;
    return;
  }
  var Store = (KG.Store = {});
  Store.PLAYERS = PLAYERS;
  Store.VERSION = VERSION;
  Store.MAX_SESSIONS = MAX_SESSIONS;
  Store.lastError = null;
  Store.lastRecovery = null;         // { id, from:'bak'|'day'|'salvage'|'new', at } 復旧が起きたときだけ入る

  // ---------------------------------------------------------------- 保存先

  function memoryStorage() {
    var m = Object.create(null);
    return {
      getItem: function (k) { return k in m ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; },
      _memory: true,
    };
  }

  var backend = null;
  function storage() {
    if (backend) return backend;
    try {
      // 読めるかどうかだけで判断する。書き込みで試すと、容量がいっぱいのときに
      // 「使えない」と誤判定して既存のデータを見失う
      var ls = globalThis.localStorage;
      if (ls && typeof ls.getItem === 'function') {
        ls.getItem(K_CURRENT);
        backend = ls;
      }
    } catch (e) { /* 使えない環境 */ }
    if (!backend) backend = memoryStorage();
    Store.persistent = !backend._memory;
    return backend;
  }

  function rawGet(key) {
    try { return storage().getItem(key); } catch (e) { return null; }
  }
  function rawSet(key, value) { storage().setItem(key, value); }   // 例外は呼び出し側で受ける
  function rawDel(key) {
    try { storage().removeItem(key); } catch (e) { /* 消せなくても続行 */ }
  }

  function keyOf(id) { return PREFIX + 'p:' + id; }

  // ---------------------------------------------------------------- 小道具

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function isEmptyObj(x) { return !isObj(x) || Object.keys(x).length === 0; }
  function clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function clamp01(x, d) { return typeof x === 'number' && x >= 0 && x <= 1 ? x : d; }
  function warn() {
    if (typeof console !== 'undefined' && console.warn) console.warn.apply(console, arguments);
  }

  function playerOf(id) {
    for (var i = 0; i < PLAYERS.length; i++) if (PLAYERS[i].id === id) return PLAYERS[i];
    return null;
  }

  // 足りないキーだけを defaults から補う（すでにある値は変えない）
  function fill(target, defaults) {
    if (!isObj(defaults)) return target;
    Object.keys(defaults).forEach(function (k) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      var d = defaults[k];
      if (target[k] === undefined || target[k] === null) target[k] = clone(d);
      else if (isObj(d) && isObj(target[k])) fill(target[k], d);
    });
    return target;
  }

  // ---------------------------------------------------------------- プロフィールの形

  // learn は空で作り、ensureLearn が KG.Learn のあるページで中身を入れる
  function newProfile(id, grade) {
    var pl = playerOf(id);
    return {
      v: VERSION, id: id, name: pl.name, grade: validGrade(grade) ? grade : pl.grade, createdAt: Date.now(),
      learn: {}, games: {}, settings: clone(DEFAULT_SETTINGS), sessions: [],
    };
  }

  function validGrade(g) { return typeof g === 'number' && g >= 1 && g <= 6 && Math.floor(g) === g; }

  // 「壊れていない」と言える最低限の形（v が無い・古いだけなら移行で直せるので壊れた扱いにしない）
  function isValid(p, id) {
    return isObj(p) && p.id === id && isObj(p.learn);
  }

  // 古い v からの移行。MIGRATIONS[n] は v=n のデータを v=n+1 にする
  var MIGRATIONS = {
    // v0（v の無い試作データ）→ v1：形の補完だけ。normalize がやる
    0: function () {},
  };

  function migrate(p) {
    var v = typeof p.v === 'number' && p.v >= 0 ? Math.floor(p.v) : 0;
    while (v < VERSION) {
      if (MIGRATIONS[v]) MIGRATIONS[v](p);
      v++;
    }
    p.v = v;   // 新しい版のアプリが書いたデータ（v > VERSION）はそのまま残す
  }

  // 足りない・おかしい項目を直す。学習データ（learn / games）の中身には触らない
  function normalize(p, id) {
    var pl = playerOf(id);
    migrate(p);
    p.id = id;
    if (typeof p.name !== 'string' || !p.name) p.name = pl.name;
    if (!validGrade(p.grade)) p.grade = pl.grade;
    if (typeof p.createdAt !== 'number') p.createdAt = Date.now();
    if (!isObj(p.learn)) p.learn = {};
    if (!isObj(p.games)) p.games = {};
    if (!isObj(p.settings)) p.settings = {};
    fill(p.settings, DEFAULT_SETTINGS);
    p.settings.sfx = clamp01(p.settings.sfx, DEFAULT_SETTINGS.sfx);
    p.settings.bgm = clamp01(p.settings.bgm, DEFAULT_SETTINGS.bgm);
    if (p.settings.padLayout !== 'phone' && p.settings.padLayout !== 'calc') p.settings.padLayout = 'phone';
    if (p.settings.padSide !== 'left' && p.settings.padSide !== 'right') p.settings.padSide = 'right';
    if (!Array.isArray(p.sessions)) p.sessions = [];
    if (p.sessions.length > MAX_SESSIONS) p.sessions = p.sessions.slice(p.sessions.length - MAX_SESSIONS);
    return p;
  }

  // KG.Learn があるページでだけ、learn を作る・補う
  var learnEnsured = Object.create(null);
  function ensureLearn(p) {
    var L = KG.Learn;
    if (!L || learnEnsured[p.id] === p) return;
    try {
      if (isEmptyObj(p.learn)) {
        if (typeof L.create === 'function') {
          var s = L.create(p.grade);
          if (isObj(s)) p.learn = s;
        }
      } else if (typeof L.migrate === 'function') {
        var r = L.migrate(p.learn, p.grade);   // その場で直す実装でも、新しい状態を返す実装でもよい
        if (isObj(r)) p.learn = r;
      }
      learnEnsured[p.id] = p;
    } catch (e) { warn('[KG.Store] KG.Learn の準備に失敗', e); }
  }

  function parse(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- 現在のプレイヤー

  Store.player = playerOf;

  // 保存先に書けなかったときの控え。undefined = このページではまだ決めていない
  var memCurrent;

  function urlPlayer() {
    try {
      var m = /[?&]player=([^&#]*)/.exec(globalThis.location ? String(globalThis.location.search) : '');
      var id = m ? decodeURIComponent(m[1]) : null;
      return playerOf(id) ? id : null;
    } catch (e) { return null; }
  }

  Store.getCurrentId = function () {
    var raw = rawGet(K_CURRENT);
    if (raw != null) return playerOf(raw) ? raw : null;
    if (memCurrent !== undefined) return memCurrent;
    return urlPlayer();              // 前のページが保存先に残せなかった id（KG.Platform.go が付ける）
  };

  Store.setCurrentId = function (id) {
    if (id != null && !playerOf(id)) return false;
    memCurrent = id == null ? null : id;
    try {
      if (id == null) rawDel(K_CURRENT);
      else rawSet(K_CURRENT, id);
      return true;
    } catch (e) {
      Store.lastError = e;
      return false;                  // 保存はできなかったが、このページの中では memCurrent で通る
    }
  };

  // 保存先に残せていない「今のプレイヤー」（残せているか、未選択なら null）
  Store.volatileCurrent = function () {
    var id = Store.getCurrentId();
    return id && (!Store.persistent || rawGet(K_CURRENT) !== id) ? id : null;
  };

  // いま実際に書けるか（メモリにしか保存できない環境、容量ゼロ、書き込み禁止なら false）
  Store.canSave = function () {
    if (!Store.persistent) return false;
    try {
      rawSet(PREFIX + 'probe', '1');
      rawDel(PREFIX + 'probe');
      return true;
    } catch (e) { return false; }
  };

  // ---------------------------------------------------------------- 読み込み

  var cache = Object.create(null);
  var lastRaw = Object.create(null);   // id -> このページが最後に読んだ・書いた main の中身（文字列か null）
  var stale = Object.create(null);     // id -> true: ほかのページが書きかえた（手元の内容は古い）
  var retired = typeof WeakSet === 'function' ? new WeakSet() : null;   // 読み直しで置きかえられた古いオブジェクト
  var changeCbs = [];

  // ほかのページが、このページの知らない内容を書いたか
  function changedElsewhere(id) {
    if (stale[id]) return true;
    if (!(id in lastRaw)) return false;
    var cur = rawGet(keyOf(id));
    if (cur === lastRaw[id]) return false;
    // 消えていた・壊れていたのは「書きかえ」ではない（手元の内容で書き直してよい）
    return cur != null && isValid(parse(cur), id);
  }

  function markStale(ids) {
    ids = ids.filter(function (id) { return !stale[id]; });
    if (!ids.length) return;
    ids.forEach(function (id) {
      stale[id] = true;
      delete pending[id];              // 古い内容の書き残しは捨てる
    });
    warn('[KG.Store] ほかのページが書きかえたので、このページの内容は古い: ' + ids.join(', '));
    changeCbs.slice().forEach(function (cb) {
      try { cb(ids.slice()); } catch (e) { warn('[KG.Store] onExternalChange のコールバックで例外', e); }
    });
  }

  // 読み込み済みの全員について確かめる。古くなっていた id の配列を返す
  function checkExternal() {
    var ids = Object.keys(cache).filter(function (id) { return !stale[id] && changedElsewhere(id); });
    markStale(ids);
    return ids;
  }

  Store.isStale = function (id) {
    if (id == null) return Object.keys(cache).some(function (k) { return changedElsewhere(k); });
    return !!cache[id] && changedElsewhere(id);
  };

  Store.onExternalChange = function (cb) {
    changeCbs.push(cb);
    return function () {
      var i = changeCbs.indexOf(cb);
      if (i >= 0) changeCbs.splice(i, 1);
    };
  };

  Store.current = function () {
    var id = Store.getCurrentId();
    return id ? Store.load(id) : null;
  };

  Store.load = function (id, opts) {
    if (!playerOf(id)) throw new Error('KG.Store.load: 知らないプレイヤー ' + id);
    if (cache[id] && !(opts && opts.fresh)) {
      ensureLearn(cache[id]);
      return cache[id];
    }
    if (pending[id]) writeNow(pending[id]);   // 読み直す前に、書き残しを先に書く
    // 古くなったオブジェクトを読み直しで置きかえる。古いほうは以後 save されても書かない
    if (cache[id] && stale[id] && retired) retired.add(cache[id]);
    delete stale[id];

    var key = keyOf(id);
    var mainRaw = rawGet(key);
    lastRaw[id] = mainRaw;
    var bakRaw = rawGet(key + ':bak');
    var main = parse(mainRaw);
    var p = null;
    var recovered = false;

    if (isValid(main, id)) {
      p = main;
    } else if (mainRaw != null || bakRaw != null) {
      var bak = parse(bakRaw);
      var from;
      var snap = isValid(bak, id) ? null : readSnap(id);
      if (isValid(bak, id)) { p = bak; from = 'bak'; }
      else if (snap) { p = snap.profile; from = 'day'; }          // 1日の控え（きょう・さいごに遊んだ日の、はじめの内容）
      // どちらも正しい形でないが JSON としては読める → 残っている部分だけでも使う
      else if (isObj(main) && (main.id === id || main.id === undefined)) { p = main; from = 'salvage'; }
      else if (isObj(bak) && (bak.id === id || bak.id === undefined)) { p = bak; from = 'salvage'; }
      else from = 'new';
      if (mainRaw != null && from !== 'salvage') {
        try { rawSet(key + ':bad', mainRaw); } catch (e) { /* 入らなければあきらめる */ }
      }
      recovered = true;
      Store.lastRecovery = { id: id, from: from, at: Date.now() };
      warn('[KG.Store] ' + id + ' のデータが読めなかったので復旧: ' + from);
    }

    var created = !p;
    if (!p) p = newProfile(id);
    normalize(p, id);
    ensureLearn(p);
    cache[id] = p;
    // 新規・復旧のときはすぐ書いて main を正しい状態にしておく
    if (created || recovered) writeNow(p);
    return p;
  };

  // ---------------------------------------------------------------- 書き込み

  var pending = Object.create(null);   // id -> profile（saveSoon 待ち）
  var timer = null;
  var bakAt = Object.create(null);     // id -> 最後に :bak を更新した時刻

  function trimSessions(p, n) {
    if (Array.isArray(p.sessions) && p.sessions.length > n) {
      p.sessions = p.sessions.slice(p.sessions.length - n);
      return true;
    }
    return false;
  }

  function rotateBackup(id) {
    var now = Date.now();
    if (bakAt[id] && now - bakAt[id] < BAK_INTERVAL) return;
    bakAt[id] = now;
    var key = keyOf(id);
    var cur = rawGet(key);
    if (cur && isValid(parse(cur), id)) {
      try { rawSet(key + ':bak', cur); } catch (e) { /* 容量が足りなければバックアップはあきらめる */ }
    }
  }

  function writeNow(p) {
    delete pending[p.id];
    var key = keyOf(p.id);
    var json;
    // ほかのページが書きかえたあとの古い内容では上書きしない（ヘッダの「上書き事故」を参照）
    if ((retired && retired.has(p)) || changedElsewhere(p.id)) {
      Store.lastError = new Error('stale');
      if (!(retired && retired.has(p))) markStale([p.id]);
      return false;
    }
    try {
      if (Array.isArray(p.sessions)) trimSessions(p, MAX_SESSIONS);
      json = JSON.stringify(p);
      // 大きくなりすぎたら履歴から削る（SRS などの上限は KG.Learn 側の責任）
      var keep = 100;
      while (json.length > MAX_CHARS && keep >= 25 && trimSessions(p, keep)) {
        json = JSON.stringify(p);
        keep = Math.floor(keep / 2);
      }
      if (json.length > MAX_CHARS) warn('[KG.Store] ' + p.id + ' のデータが大きい: ' + json.length + ' 文字');
    } catch (e) {
      Store.lastError = e;
      warn('[KG.Store] JSON にできない', e);
      return false;
    }

    rotateBackup(p.id);

    // 容量超過時の縮退。上から順に試し、書けたところで終わる
    var others = PLAYERS.filter(function (pl) { return pl.id !== p.id; });
    var steps = [
      null,
      function () { return dropSnaps(others); },              // 1日の控えは、履歴より先に あきらめる
      function () { return dropSnaps([{ id: p.id }]); },
      function () { return trimSessions(p, 100); },
      function () { return trimSessions(p, 50); },
      function () { return trimSessions(p, 20); },
      function () { PLAYERS.forEach(function (pl) { rawDel(keyOf(pl.id) + ':bad'); }); return true; },
      function () { rawDel(key + ':bak'); return true; },
      function () { others.forEach(function (pl) { rawDel(keyOf(pl.id) + ':bak'); }); return true; },
      function () {
        if (p.id === 'guest') return false;
        rawDel(keyOf('guest'));
        rawDel(dayKeyOf('guest'));
        delete cache.guest;
        delete pending.guest;
        delete lastRaw.guest;
        delete stale.guest;
        return true;
      },
    ];
    var err = null;
    for (var i = 0; i < steps.length; i++) {
      if (steps[i]) {
        if (!steps[i]()) continue;
        try { json = JSON.stringify(p); } catch (e) { err = e; break; }
      }
      try {
        rawSet(key, json);
        lastRaw[p.id] = json;
        if (i > 0) warn('[KG.Store] 容量が足りないので縮退して保存した（段階 ' + i + '）');
        Store.lastError = null;
        return true;
      } catch (e) { err = e; }
    }
    Store.lastError = err;
    warn('[KG.Store] 保存できなかった', err);
    return false;
  }

  Store.save = function (profile) {
    if (!isObj(profile) || !playerOf(profile.id)) return false;
    if (retired && retired.has(profile)) { Store.lastError = new Error('stale'); return false; }
    if (!stale[profile.id]) cache[profile.id] = profile;   // 最後に保存したものを正とする
    return writeNow(profile);
  };

  Store.saveSoon = function (profile) {
    if (!isObj(profile) || !playerOf(profile.id)) return false;
    if (stale[profile.id] || (retired && retired.has(profile))) { Store.lastError = new Error('stale'); return false; }
    pending[profile.id] = profile;
    // 最初の呼び出しから1秒後に書く（呼ばれるたびに延ばすと、遊んでいる間ずっと書かれない）
    if (!timer) {
      timer = setTimeout(function () { timer = null; Store.flush(); }, SAVE_DELAY);
      if (timer && typeof timer.unref === 'function') timer.unref();   // Node でプロセスを引き止めない
    }
    return true;
  };

  Store.flush = function () {
    if (timer) { clearTimeout(timer); timer = null; }
    var ok = true;
    Object.keys(pending).forEach(function (id) {
      if (!writeNow(pending[id])) ok = false;
    });
    return ok;
  };

  // ---------------------------------------------------------------- ゲームごとの進行・履歴

  Store.game = function (profile, gameId, defaults) {
    if (!isObj(profile.games)) profile.games = {};
    if (!isObj(profile.games[gameId])) profile.games[gameId] = {};
    return fill(profile.games[gameId], defaults);
  };

  Store.logSession = function (profile, entry) {
    if (!Array.isArray(profile.sessions)) profile.sessions = [];
    var e = fill({}, entry || {});
    if (typeof e.t !== 'number') e.t = Date.now();
    profile.sessions.push(e);
    trimSessions(profile, MAX_SESSIONS);
    Store.saveSoon(profile);
    return e;
  };

  // ---------------------------------------------------------------- バックアップ・リセット

  Store.exportAll = function () {
    Store.flush();
    var out = {
      app: 'keisan-game', kind: 'backup', v: VERSION,
      exportedAt: Date.now(), current: Store.getCurrentId(), profiles: {},
    };
    checkExternal();
    PLAYERS.forEach(function (pl) {
      // ほかのページが書きかえていたら、手元の古い内容ではなく保存先の内容を出す
      var p = (!stale[pl.id] && cache[pl.id]) || parse(rawGet(keyOf(pl.id)));
      if (isValid(p, pl.id)) out.profiles[pl.id] = p;
    });
    return JSON.stringify(out);
  };

  Store.importAll = function (json) {
    var data = typeof json === 'string' ? parse(json.trim()) : json;
    if (!isObj(data) || data.app !== 'keisan-game' || !isObj(data.profiles)) {
      return { ok: false, imported: [], error: 'このアプリのバックアップではありません' };
    }
    Store.flush();
    var imported = [];
    var failed = [];
    PLAYERS.forEach(function (pl) {
      var src = data.profiles[pl.id];
      if (!isObj(src) || (src.id !== undefined && src.id !== pl.id) || !isObj(src.learn)) return;
      var p = normalize(clone(src), pl.id);
      // 今のデータを :bak に退避してから置き換える
      bakAt[pl.id] = 0;
      if (cache[pl.id] && retired) retired.add(cache[pl.id]);   // 取りこむ前のオブジェクトで上書きさせない
      delete cache[pl.id];
      delete learnEnsured[pl.id];
      delete lastRaw[pl.id];                // わざと置きかえるので、書きかえの確認はしない
      delete stale[pl.id];
      rawDel(dayKeyOf(pl.id));              // 取りこんだあとで、取りこむ前の「きょう」には戻さない
      if (writeNow(p)) imported.push(pl.id); else failed.push(pl.id);
    });
    if (!imported.length) {
      return { ok: false, imported: [], error: failed.length ? '保存できませんでした' : '取りこめるデータがありません' };
    }
    if (playerOf(data.current) && imported.indexOf(data.current) >= 0 && !Store.getCurrentId()) {
      Store.setCurrentId(data.current);
    }
    return { ok: failed.length === 0, imported: imported, error: failed.length ? '一部を保存できませんでした' : null };
  };

  Store.reset = function (id, opts) {
    if (!playerOf(id)) throw new Error('KG.Store.reset: 知らないプレイヤー ' + id);
    if (pending[id]) writeNow(pending[id]);
    bakAt[id] = 0;                      // 消す前の内容を必ず :bak に退避させる
    delete learnEnsured[id];
    if (cache[id] && retired) retired.add(cache[id]);
    delete lastRaw[id];                 // わざと置きかえるので、書きかえの確認はしない
    delete stale[id];
    rawDel(dayKeyOf(id));               // まっさらにしたあとで、「きょうの分を戻す」で生き返らせない
    var p = newProfile(id, opts && opts.grade);
    cache[id] = p;
    ensureLearn(p);
    writeNow(p);
    return p;
  };

  // ---------------------------------------------------------------- 1日の控え（くわしくは冒頭）
  // 中身は「日|控えた時刻|main の文字列そのまま」。JSON の中に JSON を入れると、記号のぶん大きくなるため

  function dayKeyOf(id) { return keyOf(id) + ':day'; }

  function dayOf(now) {
    var d = new Date((typeof now === 'number' ? now : Date.now()) - DAY_FROM), m = d.getMonth() + 1, x = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (x < 10 ? '0' : '') + x;
  }

  // 控えを読む → { day, at, raw, profile } か null（無い・壊れている）
  function readSnap(id, headOnly) {
    var s = rawGet(dayKeyOf(id));
    var m = typeof s === 'string' ? /^(\d{4}-\d\d-\d\d)\|(\d+)\|/.exec(s) : null;
    if (!m) return null;
    var out = { day: m[1], at: Number(m[2]), raw: s.slice(m[0].length), profile: null };
    if (headOnly) return out;
    out.profile = parse(out.raw);
    return isValid(out.profile, id) ? out : null;
  }

  // 控えを消して場所を空ける（1つでも消したら true）
  function dropSnaps(list) {
    var any = false;
    list.forEach(function (pl) {
      if (rawGet(dayKeyOf(pl.id)) != null) { rawDel(dayKeyOf(pl.id)); any = true; }
    });
    return any;
  }

  Store.snapDay = function (profile, now) {
    var id = isObj(profile) ? profile.id : profile;
    if (!playerOf(id)) return false;
    var t = typeof now === 'number' ? now : Date.now(), day = dayOf(t), old = readSnap(id, true);
    if (old && old.day === day) return true;             // きょうは もう控えてある（どのページから呼ばれても1日1回）
    var raw = rawGet(keyOf(id));                          // 手元の profile でなく、保存先の内容（ゲームが もう書きかえ始めていても、その前のもの）
    if (!isValid(parse(raw), id)) return false;
    try {
      rawSet(dayKeyOf(id), day + '|' + t + '|' + raw);
      return true;
    } catch (e) {
      // 入らない：きのうの控えを消して、もう一度だけ。それでも入らなければ あきらめる（本体の保存には触らない）
      rawDel(dayKeyOf(id));
      try { rawSet(dayKeyOf(id), day + '|' + t + '|' + raw); return true; } catch (e2) { rawDel(dayKeyOf(id)); return false; }
    }
  };

  Store.canUndo = function (id, now) {
    if (!playerOf(id)) return null;
    var s = readSnap(id);
    if (!s || s.day !== dayOf(now)) return null;
    if (pending[id]) writeNow(pending[id]);               // 書き残しがあれば、くらべる前に書く
    return rawGet(keyOf(id)) === s.raw ? null : { at: s.at, day: s.day };
  };

  Store.undoDay = function (id, now) {
    if (!Store.canUndo(id, now)) return null;
    var s = readSnap(id), key = keyOf(id), cur = rawGet(key), was = parse(cur), p = s.profile, json, bak = rawGet(key + ':bak');
    if (isValid(was, id) && isObj(was.settings)) p.settings = was.settings;      // 設定は、いまのまま
    // 控えた時とまったく同じ文字列にはしない：その時のままの内容を持っている ほかのタブにも、「書きかわった」と分かるように
    p.undone = typeof now === 'number' ? now : Date.now();
    normalize(p, id);
    json = JSON.stringify(p);
    if (isValid(was, id)) { try { rawSet(key + ':bak', cur); } catch (e) { /* 控えられなくても続ける */ } }
    try { rawSet(key, json); } catch (e) {
      // 入らない：控えの場所を空けて、もう一度だけ。だめなら元のまま
      rawDel(dayKeyOf(id));
      try { rawSet(key, json); } catch (e2) {
        if (cur != null && rawGet(key) !== cur) { try { rawSet(key, cur); } catch (e3) { /* これ以上できることが無い */ } }
        if (bak != null) { try { rawSet(key + ':bak', bak); } catch (e4) { /* 同上 */ } }
        Store.lastError = e2;
        return null;
      }
    }
    rawDel(dayKeyOf(id));
    delete pending[id];
    if (cache[id] && retired) retired.add(cache[id]);     // 戻す前のオブジェクトは、以後 save されても書かない
    delete cache[id];
    delete learnEnsured[id];
    delete stale[id];
    bakAt[id] = Date.now();                               // :bak（戻す直前の内容）を、すぐには上書きしない
    lastRaw[id] = json;
    cache[id] = p;
    ensureLearn(p);
    return p;
  };

  // 学年を変える（おためし用）。記録は消さない
  Store.setGrade = function (profile, grade) {
    if (!isObj(profile) || !validGrade(grade)) return false;
    profile.grade = grade;
    var L = KG.Learn;
    if (L && typeof L.setGrade === 'function' && !isEmptyObj(profile.learn)) {
      try {
        var r = L.setGrade(profile.learn, grade);
        if (isObj(r)) profile.learn = r;
      } catch (e) { warn('[KG.Store] KG.Learn.setGrade に失敗', e); }
    }
    Store.saveSoon(profile);
    return true;
  };

  // 保存サイズ（文字数）。おうちの人メニューやテスト用
  Store.sizeOf = function (profile) {
    try { return JSON.stringify(profile).length; } catch (e) { return -1; }
  };

  // ---------------------------------------------------------------- テスト用

  // 保存先を差し替える（容量超過などの再現用）。null で既定に戻す
  Store._useStorage = function (s) {
    Store.flush();
    backend = s || null;
    cache = Object.create(null);
    pending = Object.create(null);
    bakAt = Object.create(null);
    learnEnsured = Object.create(null);
    lastRaw = Object.create(null);
    stale = Object.create(null);
    memCurrent = undefined;
    Store.lastError = null;
    Store.lastRecovery = null;
    storage();
    Store.persistent = !backend._memory;
  };
  Store._memoryStorage = memoryStorage;
  Store._forgetCache = function () {      // ページを開き直したのと同じ状態にする
    Store.flush();
    cache = Object.create(null);
    bakAt = Object.create(null);
    learnEnsured = Object.create(null);
    lastRaw = Object.create(null);
    stale = Object.create(null);
    memCurrent = undefined;
  };
  Store._checkExternal = checkExternal;   // 「表示に戻った」ときと同じ確認をその場で行う

  // ---------------------------------------------------------------- ページを離れるときに書き切る

  if (typeof document !== 'undefined' && typeof addEventListener === 'function') {
    addEventListener('pagehide', function () { Store.flush(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') Store.flush();
      else checkExternal();            // 見えない間に、ほかのタブが書きかえたかもしれない
    });
    addEventListener('pageshow', function () { checkExternal(); });
    // ほかのタブ・窓が書いた（自分の書き込みでは起きないイベント）。e.key === null は全消去
    addEventListener('storage', function (e) {
      if (e.key == null || e.key.indexOf(PREFIX + 'p:') === 0) checkExternal();
    });
  }

  storage();

  if (typeof module !== 'undefined') module.exports = Store;
})();
