/*
 * ほしのぼり — タイトルの絵（画面いっぱいの1まい絵。1回だけ描く。画面の大きさが変わったら描きなおす）。
 * つぎに とぶ道（ways.js）の出発の場所の空・地面・足場と、とぶキャラクター・星の道、その先に「めざす月」。開くたびに ちがう景色になる
 * （どの日も、だれが開いても 昼の町だと、小5には「小さい子のゲーム」・2週間後には「また同じ」に見えた）。ゲームの中と同じ部品（art*.js）で描くので、
 * タイトルと本編の絵柄がそろう。ロゴは DOM（style.css の .nb-logo）。1文字ずつ分けて、はずませる。
 * いっしょに とぶ子だけは、上に重ねた小さな canvas で動く（renderchara.js の NB.Puppet）。
 *   NB.RenderTitle.draw(canvas, charaId) / redraw() / frame(dt) / poke(ことば3つ, say)
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var cv = null, charaId = 'usagi', logoDone = false;

  function hash(a, b) { var x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); }

  // ロゴを1文字ずつに分ける（ふちどりの層と、色の層をかさねる）。「ほし」は星の色、「のぼり」は白
  function logo() {
    var el = document.getElementById('logoText');
    if (!el || logoDone || !el.textContent) return;
    var text = el.textContent, cut = text.indexOf('の'), i, s, a, b;
    logoDone = true;
    el.setAttribute('aria-label', text);
    el.textContent = '';
    for (i = 0; i < text.length; i++) {
      s = document.createElement('span');
      s.className = 'nb-l' + (cut > 0 && i < cut ? ' nb-l-star' : '');
      s.style.setProperty('--i', String(i));
      a = document.createElement('i'); a.className = 'nb-l-out'; a.textContent = text.charAt(i);
      b = document.createElement('i'); b.className = 'nb-l-in'; b.textContent = text.charAt(i);
      s.appendChild(a); s.appendChild(b);
      el.appendChild(s);
    }
  }

  function redraw() {
    var app = document.getElementById('app');
    if (!cv || !app || app.getAttribute('data-scene') !== 'title' || !NB.Art.spr.town) return;
    var Art = NB.Art, sp = Art.spr;
    var W = app.clientWidth, H = app.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), i;
    if (!W || !H) return;
    logo();
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    var g = cv.getContext('2d'), u = Math.min(W / 1024, H / 768);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var way = NB.Game.S.way || NB.Ways.get('machi'), look = way.looks[way.tiers[0]], set = look.cloud || (look.dark ? 'night' : 'day');
    Art.wayReady(way);                                       // 地面の絵（はじめの1まい）。ほかの大きな絵は、待機の画面で少しずつ
    // 空（夜の道は、星をしきつめる）
    g.drawImage(Art.sky[way.tiers[0]], 0, 0, 4, 256, 0, 0, W, H);
    if (look.dark) { g.globalAlpha = 0.9; g.fillStyle = g.createPattern(sp.starTile, 'repeat'); g.fillRect(0, 0, W, H * 0.86); g.globalAlpha = 1; }
    // 太陽（左上）
    var sx = W * 0.1, sy = H * 0.14, s = sp.sunRays.w * u * 1.5;
    if (look.sun === 'day') {
      g.save(); g.translate(sx, sy); g.rotate(0.2); g.globalAlpha = 0.7; g.drawImage(sp.sunRays, -s / 2, -s / 2, s, s); g.restore();
      s = sp.sun.w * u * 1.25;
      g.globalAlpha = 1; g.drawImage(sp.sun, sx - s / 2, sy - s / 2, s, s);
    }
    // 遠くの雲
    var far = sp.cloudFar[set], pos = [[0.02, 0.36, 1.5, 0], [0.7, 0.44, 1.7, 1], [0.3, 0.58, 1.3, 2], [0.86, 0.66, 1.2, 3], [-0.06, 0.7, 1.4, 1]];
    for (i = 0; i < pos.length; i++) {
      var c = far[pos[i][3]], cw = c.w * u * pos[i][2];
      g.globalAlpha = look.dark ? 0.6 : 0.9;
      g.drawImage(c, W * pos[i][0], H * pos[i][1] - cw * 0.25, cw, cw * c.h / c.w);
    }
    g.globalAlpha = 1;
    // めざす月（右上）
    var mx = W * 0.885, my = H * 0.17, ms = 190 * u;
    g.globalAlpha = 0.6; g.drawImage(sp.glow, mx - ms * 0.85, my - ms * 0.85, ms * 1.7, ms * 1.7);
    g.globalAlpha = 0.96; g.drawImage(sp.moonBig, mx - ms / 2, my - ms / 2, ms, ms);
    g.globalAlpha = 1;

    // キャラクターの立ち位置：ロゴの下と、下の札・ボタンの上の、まん中
    var lr = document.querySelector('.nb-logo'), todo = document.getElementById('titleTodo'), btn = document.getElementById('btnStart');
    var ar = app.getBoundingClientRect(), top = lr ? lr.getBoundingClientRect().bottom - ar.top : H * 0.32;
    var low = todo && todo.classList.contains('nb-on') ? todo : btn, bot = low ? low.getBoundingClientRect().top - ar.top : H * 0.72;
    // 足場の雲は、下の札（またはボタン）のすぐ上。キャラクターは、そこからとび上がった所
    var cx = W * 0.5, k = Math.min(1.45, Math.max(0.9, (bot - top - 70 * u) / (150 * u))), feet = bot - 52 * u;

    // 出発の場所（いちばん下）と、手前の雲
    var t = Art.ground[way.ground], tw = Math.max(W, t.w * u), th = tw * t.h / t.w;
    g.drawImage(t, (W - tw) / 2, H - th * (way.ground === 'town' ? 0.78 : 0.94), tw, th);
    if (way.ground !== 'town') { g.fillStyle = NB.Sky.base(way.ground); g.fillRect(0, H - th * 0.94 + th - 2, W, th * 0.1); }
    var near = sp.cloud[set], np = [[-0.08, 0.9, 1.9, 1], [0.78, 0.93, 2.1, 0], [0.34, 1.0, 1.5, 2]];
    for (i = 0; i < np.length; i++) {
      var n2 = near[np[i][3]], nw = n2.w * u * np[i][2];
      g.drawImage(n2, W * np[i][0], H * np[i][1] - nw * 0.3, nw, nw * n2.h / n2.w);
    }
    // 気球（図鑑の なかまなので、会うまでは出さない）
    var met = NB.Game.S.save && NB.Game.S.save.zoo && NB.Game.S.save.zoo.balloon;
    if (met) {
    var bl = sp.balloonA, bw = bl.w * u * 1.5;
    g.drawImage(bl, W * 0.12, H * 0.5, bw, bw * bl.h / bl.w);
    bl = sp.balloonB; bw = bl.w * u * 1.0;
    g.drawImage(bl, W * 0.9, H * 0.52, bw, bw * bl.h / bl.w);
    }

    if (app.getAttribute('data-pick') === '1') return;          // はじめの「だれと とぶ？」：4人の札が出るので、足場と星の道は描かない
    // 星の道：キャラクターから月へ、だんだん小さくなる星（ロゴの右下をまわって、月の下へ）
    var n = 8, x0 = cx + 170 * u, y0 = feet - 110 * u, x1 = mx - ms * 0.12, y1 = my + ms * 0.62;
    for (i = 0; i < n; i++) {
      var f = (i + 0.4) / n, px = x0 + (x1 - x0) * f + Math.sin(f * Math.PI) * 46 * u, py = y0 + (y1 - y0) * f * f;
      var ss = (30 - 16 * f) * u * (0.85 + 0.3 * hash(i, 3));
      g.save(); g.translate(px, py); g.rotate((hash(i, 7) - 0.5) * 0.9);
      g.globalAlpha = 0.5; g.drawImage(sp.glowWarm, -ss * 1.3, -ss * 1.3, ss * 2.6, ss * 2.6);
      g.globalAlpha = 1; g.drawImage(i % 3 === 1 ? sp.starSmall : sp.star, -ss / 2, -ss / 2, ss, ss);
      g.restore();
    }
    // 足場の雲と、ふみきりの輪・こぼれる光
    var pc = sp[NB.Render.platOf(way, look)], pw = pc.w * u * 1.5, ph = pc.h * u * 1.5;
    g.drawImage(pc, cx - pw / 2, feet - ph * 0.3, pw, ph);
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 5 * u;
    g.beginPath(); g.ellipse(cx, feet - 4 * u, 150 * u, 30 * u, 0, 0, Math.PI * 2); g.stroke();
    for (i = 0; i < 12; i++) {
      var dx = (hash(i, 11) - 0.5) * 230 * u, dy = -hash(i, 13) * 74 * u, ds = (8 + 13 * hash(i, 17)) * u;
      g.globalAlpha = 0.9;
      g.drawImage(i % 3 ? sp.dotMe : sp.spark, cx + dx - ds, feet - 8 * u + dy - ds, ds * 2, ds * 2);
    }
    g.globalAlpha = 1;

    // いっしょに とぶ子は、この絵の上の小さな canvas（動く。つつける）に描く
    place(cx, feet, k * u);
  }

  // ------------------------------------------------------------------ タイトルに立つ1人（動く。つつくと こたえる）
  var pup = null, box = null;
  function place(x, feet, k) {
    var c = document.getElementById('titleChara'), s = 300 * k;
    if (!c) return;
    c.style.width = s + 'px'; c.style.height = s + 'px';
    c.style.left = x - s / 2 + 'px'; c.style.top = feet - s * 0.9 + 'px';
    if (!pup) pup = NB.Puppet.create(c, charaId, { foot: 0.86, k: k * 1.12, wear: true });
    pup.o.k = k * 1.12; pup.id = charaId;
    box = { x: x + s * 0.3, y: feet - s * 0.5 };       // 吹き出しは、顔の右ななめ上（ロゴには かけない）
  }
  // つつかれた：しぐさと、吹き出しの ひとこと。say(k) で音を鳴らす（k ＝ 何番目の しぐさか）
  var sayT = 0;
  function poke(words, say) {
    var k = pup ? pup.poke() : 0, el = document.getElementById('titleSay');
    say(k);
    if (!el || !box) return;
    el.textContent = words[k];
    el.style.left = box.x + 'px'; el.style.top = box.y + 'px';
    el.classList.add('nb-on');
    clearTimeout(sayT);
    sayT = setTimeout(function () { el.classList.remove('nb-on'); }, 1100);
  }

  // 入口の先の画面（図鑑・星空・キャラクター・タイムアタックの種目）の背景：本編と同じ星と雲の海を、CSS の絵として渡す。
  // 絵にするのは1回だけ（タイトルを描いたあとの、ひまな時に）
  var bgDone = false;
  function sheetBg() {
    var app = document.getElementById('app'), sp = NB.Art.spr;
    if (bgDone || !app || !sp.starTile || !sp.seaFar) return;
    bgDone = true;
    try {
      app.style.setProperty('--nb-bg-stars', 'url(' + sp.starTile.toDataURL('image/png') + ')');
      var c = document.createElement('canvas'), g;
      c.width = 640; c.height = 200;                 // よこにつながる絵（そのまま repeat-x でならべる）
      g = c.getContext('2d');
      g.globalAlpha = 0.7;
      g.drawImage(sp.seaFar.night, 0, 18, 640, 150);
      g.globalAlpha = 1;                              // 手前の雲は、星をかくす（すけると、雲の中に星が見えてしまう）
      g.drawImage(sp.sea.night, 0, 66, 640, 134);
      app.style.setProperty('--nb-bg-sea', 'url(' + c.toDataURL('image/png') + ')');
    } catch (e) { /* 絵にできなくても、色だけで出る */ }
  }

  NB.RenderTitle = {
    draw: function (canvas, id) { cv = canvas; charaId = id; redraw(); if (!bgDone) setTimeout(sheetBg, 900); },
    redraw: redraw,
    frame: function () { /* 動くのは NB.Puppet だけ（main.js の tick） */ },
    poke: poke,
  };
})();
