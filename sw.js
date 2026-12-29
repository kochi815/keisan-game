/*
 * ほしぞら けいさん — Service Worker（ホーム画面に追加したとき、オフラインでも動くようにする）。
 * 方針は「ネットワーク優先・失敗したらキャッシュ」：つながっていれば必ず最新を取り、取れたものを控えておく。
 * 対象は同じオリジンの GET だけ。登録するのは index.html（launcher/launcher.js）。localhost では登録しない。
 *
 * ここで決めたこと:
 * - 控えのキーは「オリジン＋パス」（?player= や ?seed= などの問い合わせ部分は見ない）。
 * - インストール時に、ランチャー・共通部品・フォント・アイコンと、2本のゲームの入口のページ、
 *   そのページが読み込む js / css を先に控える（1つ失敗しても止めない）。ほかは開いたときに控える。
 *   入口のページの src / href は「?v=3」のような問い合わせつきでも拾う（控えのキーはパスだけ）。
 *   ゲームに js / css が足されても、入口のページに書いてあれば自動で控えに入る。入口のページに書かずに
 *   スクリプトから読み込むファイル（いまは無い）を足したときは、下の EXTRA に書く。
 * - ページの移動で 4 秒たってもネットワークが答えないとき（つながっているようで、つながっていない）は、控えがあればそれを返す。
 * - VERSION を上げると、古い版の控えを activate で消す（ファイルを消した・名前を変えたときに上げる）。
 */
'use strict';
var VERSION = 'v9';
var CACHE = 'kg-cache-' + VERSION;
var NAV_TIMEOUT = 4000;
var CORE = [
  './', 'index.html', 'manifest.webmanifest',
  'shared/core.css', 'shared/platform.js', 'shared/store.js', 'shared/learn.js', 'shared/pad.js', 'shared/help.js', 'shared/naoshi.js', 'shared/audio.js', 'shared/growth.js',
  'shared/fonts/MPLUSRounded1c-ExtraBold.woff2', 'shared/fonts/DelaGothicOne.woff2', 'shared/fonts/MochiyPopOne.woff2',
  'launcher/launcher.css', 'launcher/home.css', 'launcher/diary.css', 'launcher/note.css', 'launcher/me.css', 'launcher/parent.css',
  'launcher/text.js', 'launcher/art.js', 'launcher/away.js', 'launcher/games.js', 'launcher/day.js', 'launcher/scenes.js', 'launcher/diary.js', 'launcher/ask.js', 'launcher/toku.js', 'launcher/note.js', 'launcher/note-me.js', 'launcher/note-pages.js', 'launcher/note-speed.js',
  'launcher/parent.js', 'launcher/launcher.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];
var GAMES = ['zuba/', 'nobori/'];
var EXTRA = [];                         // 入口のページに書かれていないが要るファイル（スクリプトから読み込むもの）
var LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/.test(self.location.hostname);

function keyOf(url) { return url.origin + url.pathname; }

function put(cache, url, res) {
  if (!res || res.status !== 200 || res.type !== 'basic') return Promise.resolve();
  return cache.put(keyOf(url), res).catch(function () { /* 容量が足りなければ控えない */ });
}

function precacheOne(cache, path) {
  var url = new URL(path, self.registration.scope);
  return fetch(url.href, { cache: 'no-cache' }).then(function (res) {
    if (!res || res.status !== 200) return null;
    var copy = res.clone();
    return put(cache, url, res).then(function () { return { url: url, res: copy }; });
  }).catch(function () { return null; });
}

// ゲームの入口のページが読み込む js / css も控える
function precacheGame(cache, dir) {
  return precacheOne(cache, dir).then(function (got) {
    if (!got) return null;
    // 「zuba/」でも「zuba/index.html」でも同じページが出るように、両方の名前で控える
    var same = put(cache, new URL(dir + 'index.html', self.registration.scope), got.res.clone());
    return same.then(function () { return got.res.text(); }).then(function (html) {
      var list = [], re = /(?:src|href)\s*=\s*["']([^"'#?]+\.(?:js|css))(?:\?[^"'#]*)?(?:#[^"']*)?["']/g, m;
      while ((m = re.exec(html))) list.push(new URL(m[1], got.url).href);
      return Promise.all(list.filter(function (u) { return u.indexOf(self.location.origin) === 0; }).map(function (u) { return precacheOne(cache, u); }));
    });
  }).catch(function () { return null; });
}

self.addEventListener('install', function (e) {
  if (LOCAL) { self.skipWaiting(); return; }
  e.waitUntil(caches.open(CACHE).then(function (cache) {
    return Promise.all(CORE.concat(EXTRA).map(function (p) { return precacheOne(cache, p); }).concat(GAMES.map(function (g) { return precacheGame(cache, g); })));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('kg-cache-') === 0 && (k !== CACHE || LOCAL); }).map(function (k) { return caches.delete(k); }));
  }).then(function () {
    // 開発サーバに古い登録が残っていたら、自分で外れる（テストを古い控えで狂わせない）
    if (LOCAL) return self.registration.unregister();
    return self.clients.claim();
  }));
});

function fromCache(req, url) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(keyOf(url)).then(function (hit) {
      if (hit || req.mode !== 'navigate') return hit;
      // 知らないページへの移動は、ランチャーを返す（行き止まりにしない）
      return cache.match(keyOf(new URL('index.html', self.registration.scope)));
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (LOCAL || req.method !== 'GET' || req.headers.has('range')) return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  e.respondWith(new Promise(function (resolve, reject) {
    var done = false, timer = 0;
    function fallback(err) {
      return fromCache(req, url).then(function (hit) {
        if (done) return;
        if (hit) { done = true; resolve(hit); } else if (err) { done = true; reject(err); }
      });
    }
    if (req.mode === 'navigate') timer = setTimeout(function () { fallback(null); }, NAV_TIMEOUT);
    fetch(req).then(function (res) {
      clearTimeout(timer);
      if (res && res.status === 200 && res.type === 'basic') {
        var copy = res.clone();
        e.waitUntil(caches.open(CACHE).then(function (cache) { return put(cache, url, copy); }));
      }
      if (!done) { done = true; resolve(res); }
    }, function (err) {
      clearTimeout(timer);
      fallback(err || new TypeError('offline'));
    });
  }));
});
