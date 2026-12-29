/*
 * ズバッと！ほしがえし — 一騎打ちの8人の 登場・技・受けたとき・負け方（絵は art-rival.js、文は text.js の rival◯◯）
 *   r_kusa  たて     … 走りこんで きゅうブレーキ／たてを かまえて ドン／負け：ひっくり返って 足を バタバタ
 *   r_take  分身     … けむりから ドロン／にせものが まわる（一撃で1つ消える）／負け：葉っぱに ばけて にげる
 *   r_yuki  こおり   … 空から くるくる おりてくる／前に 氷のかべが のびる（一撃で くだける）／負け：小さい 雪だるまに
 *   r_umi   大波     … よこ走り／波に のって 左右へ／負け：あわを ふいて ころころ
 *   r_kazan 炎の刀   … 火柱から とび出す／刀の火が どんどん 大きくなる（一撃で ジュッ）／負け：火が消えて ぷすん
 *   r_machi 早打ち   … バック転／花火の玉を ポンポン（主人公が はじく。当たっても なにも へらない）／負け：花火になって 空へ
 *   r_kumo  空から   … 空から きゅうこうか／とび上がって、ドスン／負け：羽が ちって、ふらふら にげる
 *   r_hoshi ぜんぶ   … 月に のって おりてくる／一撃ごとに 技が かわる／負け：三日月が 空へ かえる
 * 決まり：答え方・問題の数・星は どの相手も同じ。答えを待たせない（登場や技の とちゅうでも、当たれば すぐ割れる）。入力には さわらない。
 * lords.js の L.step・hit・pose・behind・front と、field.js の stepBoss（登場・負け）、render.js の drawBoss から呼ばれる。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art, Fx = ZB.Fx, F = ZB.Field, T = Art.tools, INK = ZB.Ink;
  var V = (ZB.RivalAct = {});
  V.LOSE = 1.15;                 // 負けの絵の長さ（秒。戦場の時間）。つぎの群れは 待たせない
  V.size = { r_kusa: 208, r_take: 200, r_yuki: 210, r_umi: 186, r_kazan: 212, r_machi: 192, r_kumo: 194, r_hoshi: 202 };
  var CLONES = 3;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function out3(k) { k = 1 - k; return 1 - k * k * k; }
  function backOut(k) { var c = 1.9, q = k - 1; return 1 + (c + 1) * q * q * q + c * q * q; }

  // ------------------------------------------------------------ 小さな絵（はじめて使うときに1回）
  var pics = {};
  var DRAW = {
    leaf: [30, 44, 15, 22, function (g) { g.beginPath(); g.moveTo(15, 42); g.quadraticCurveTo(-4, 24, 15, 3); g.quadraticCurveTo(34, 24, 15, 42); T.fillStroke(g, '#6cc84e', INK, 4.4); g.fill(); T.line(g, 15, 38, 15, 12, '#3a8a34', 2.6); }],
    ice: [30, 38, 15, 19, function (g) { g.beginPath(); g.moveTo(15, 2); g.lineTo(28, 16); g.lineTo(18, 36); g.lineTo(3, 20); g.closePath(); T.fillStroke(g, '#bfeaff', INK, 3.6); g.fill(); g.beginPath(); g.moveTo(15, 4); g.lineTo(6, 19); g.lineTo(15, 26); g.closePath(); g.fillStyle = '#ffffff'; g.fill(); }],
    snow: [26, 26, 13, 13, function (g) { for (var i = 0; i < 3; i++) { var a = i * Math.PI / 3; T.line(g, 13 - Math.cos(a) * 11, 13 - Math.sin(a) * 11, 13 + Math.cos(a) * 11, 13 + Math.sin(a) * 11, '#ffffff', 3.2); } }],
    drop: [22, 30, 11, 17, function (g) { g.beginPath(); g.moveTo(11, 2); g.quadraticCurveTo(22, 18, 11, 27); g.quadraticCurveTo(0, 18, 11, 2); T.fillStroke(g, '#8fdcff', INK, 3); g.fill(); T.disc(g, 8.6, 18, 2.6, '#ffffff'); }],
    awa: [30, 30, 15, 15, function (g) { T.disc(g, 15, 15, 12, 'rgba(255,255,255,0.7)'); g.beginPath(); g.arc(15, 15, 12, 0, 6.283); g.strokeStyle = '#6cb4e8'; g.lineWidth = 3; g.stroke(); T.disc(g, 11, 11, 3.4, '#ffffff'); }],
    hane: [22, 46, 11, 23, function (g) { g.beginPath(); g.moveTo(11, 44); g.quadraticCurveTo(-3, 22, 11, 2); g.quadraticCurveTo(25, 22, 11, 44); T.fillStroke(g, '#2f5aa8', INK, 3.6); g.fill(); T.line(g, 11, 42, 11, 8, '#9cc4ff', 2.6); }],
    moku: [44, 44, 22, 22, function (g) { T.blob(g, [[22, 24, 13], [11, 27, 9], [33, 27, 9], [16, 15, 9], [28, 14, 9.4]], '#ffffff', '#a8b0dc', 2.4); }],
    kuro: [44, 44, 22, 22, function (g) { T.blob(g, [[22, 24, 13], [11, 27, 9], [33, 27, 9], [16, 15, 9], [28, 14, 9.4]], '#8a90ac', '#5a608a', 2.4); }],
    tama0: [34, 34, 17, 17, function (g) { bead(g, '#ff5aa8'); }], tama1: [34, 34, 17, 17, function (g) { bead(g, '#ffd23c'); }], tama2: [34, 34, 17, 17, function (g) { bead(g, '#4ad0e8'); }],
    kami0: [14, 14, 7, 7, function (g) { g.fillStyle = '#ff5aa8'; g.fillRect(2, 4, 10, 6); }], kami1: [14, 14, 7, 7, function (g) { g.fillStyle = '#ffd23c'; g.fillRect(2, 4, 10, 6); }], kami2: [14, 14, 7, 7, function (g) { g.fillStyle = '#4ad0e8'; g.fillRect(2, 4, 10, 6); }],
    hinoko: [20, 20, 10, 10, function (g) { T.disc(g, 10, 10, 8, '#ff5a2c'); T.disc(g, 9, 9, 4.6, '#ffd84a'); }],
    // 氷のかべ：大きな結晶が3つ
    kabe: [110, 170, 55, 164, function (g) {
      [[8, 164, 0, 110, 14, 74, 34, 96, 38, 164], [70, 164, 74, 84, 90, 56, 106, 88, 104, 164], [28, 166, 24, 60, 50, 6, 78, 56, 80, 166]].forEach(function (q, i) {
        var j; g.beginPath(); g.moveTo(q[0], q[1]); for (j = 2; j < q.length; j += 2) g.lineTo(q[j], q[j + 1]); g.closePath(); T.fillStroke(g, i > 1 ? '#a8e4ff' : '#7cc8f8', INK, 6); g.fill();
        g.beginPath(); g.moveTo(q[2] + 5, q[3] + 4); g.lineTo(q[4], q[5] + 8); g.lineTo(q[4] - 2, q[1] - 12); g.lineTo(q[2] + 9, q[1] - 12); g.closePath(); g.fillStyle = 'rgba(255,255,255,0.62)'; g.fill();
      });
    }],
    // 雪だるま（氷の おひめさまの 負けた すがた）
    daruma: [110, 130, 55, 124, function (g) {
      T.disc(g, 55, 88, 38, INK); T.disc(g, 55, 88, 33, '#ffffff'); T.disc(g, 55, 42, 29, INK); T.disc(g, 55, 42, 24.4, '#ffffff'); T.ell(g, 55, 112, 26, 7, '#cfe4ff');
      [-9, 11].forEach(function (d) { g.beginPath(); g.arc(55 + d, 42, 4.6, 1.1 * Math.PI, 1.9 * Math.PI); g.strokeStyle = INK; g.lineWidth = 3.4; g.stroke(); }); g.beginPath(); g.arc(56, 48, 5, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke(); T.ell(g, 40, 49, 5, 3, 'rgba(255,120,140,0.6)'); T.ell(g, 72, 49, 5, 3, 'rgba(255,120,140,0.6)');
      T.rrect(g, 32, 62, 46, 9, 4.5); T.fillStroke(g, '#7a6ad8', INK, 4); g.fill(); [[45, 14, 41, 2, 50, 8, 55, -4, 60, 8, 69, 2, 65, 14]].forEach(function (q) { g.beginPath(); g.moveTo(q[0], q[1] + 6); for (var j = 2; j < q.length; j += 2) g.lineTo(q[j], q[j + 1] + 6); g.closePath(); T.fillStroke(g, '#8fe0ff', INK, 4); g.fill(); });
    }],
    // 炎の刀（にぎりが下）
    katana: [40, 132, 20, 116, function (g) { g.beginPath(); g.moveTo(14, 96); g.quadraticCurveTo(10, 44, 26, 4); g.quadraticCurveTo(32, 46, 26, 96); g.closePath(); T.fillStroke(g, '#fff0d8', INK, 5); g.fill(); g.beginPath(); g.moveTo(22, 94); g.quadraticCurveTo(20, 46, 27, 14); g.strokeStyle = '#ffb45a'; g.lineWidth = 3; g.stroke(); T.ell(g, 20, 98, 15, 5, '#ffc93c', INK, 4); T.rrect(g, 15, 102, 10, 26, 4); T.fillStroke(g, '#2f3580', INK, 4); g.fill(); }],
    tsuki: [70, 70, 35, 35, function (g) { g.beginPath(); g.arc(32, 36, 28, 0.14 * Math.PI, 1.36 * Math.PI); g.arc(41, 27, 24, 1.18 * Math.PI, 0.3 * Math.PI, true); g.closePath(); T.fillStroke(g, '#ffd23c', '#fff6c4', 5); g.fill(); }],
  };
  function bead(g, c) { T.disc(g, 17, 17, 14, INK); T.disc(g, 17, 17, 11, c); T.disc(g, 13, 13, 4, '#ffffff'); }
  function pic(n) { var d = DRAW[n]; return pics[n] || (pics[n] = T.sprite(d[0], d[1], d[2], d[3], d[4])); }
  var NEED = { r_kusa: ['moku'], r_take: ['leaf', 'moku'], r_yuki: ['ice', 'snow', 'kabe', 'daruma'], r_umi: ['drop', 'awa'], r_kazan: ['katana', 'hinoko', 'kuro'], r_machi: ['tama0', 'tama1', 'tama2', 'kami0', 'kami1', 'kami2'], r_kumo: ['hane'], r_hoshi: ['kabe', 'ice', 'tsuki', 'moku'] };
  V.warm = function (id) { (NEED[id] || []).forEach(pic); };

  // 粒を まとめて：絵 name を n こ、(x, y) から
  function burst(name, n, x, y, up, w, s, life, g) { var u = F.u, i, nm; for (i = 0; i < n; i++) { nm = name === 'tama' || name === 'kami' ? name + i % 3 : name; Fx.spawn(pic(nm), x + rnd(-26, 26) * u, y + rnd(-22, 22) * u, rnd(-w, w) * u, -rnd(up * 0.4, up) * u, rnd(0.7, 1) * (life || 0.9), rnd(0.8, 1.2) * s * u, 0.6 * s * u, 1, 0.3, (g == null ? 1100 : g) * u, rnd(0.1, 6), rnd(-9, 9)); } }
  // けむり「ドロン」
  function smoke(x, y, k, n, dark) { var i, a, u = F.u; for (i = 0; i < n; i++) { a = i / n * 6.283 + rnd(0, 0.5); Fx.spawn(pic(dark ? 'kuro' : 'moku'), x + Math.cos(a) * 30 * k, y + Math.sin(a) * 34 * k, Math.cos(a) * 150 * k, Math.sin(a) * 120 * k - 30 * u, rnd(0.4, 0.62), 1.2 * k, 2.6 * k, 1, 0, -40 * u, 0, 0, 2.4); } }
  function kOf(b) { return b.size * F.u / 220; }
  function left(b) { return clamp(b.total - b.hits, 0, b.total); }
  function modeOf(b) { return b.way === 'r_hoshi' ? ['r_take', 'r_yuki', 'r_machi'][b.hits % 3] : b.way; }

  // ------------------------------------------------------------ 登場。q = 0〜1（b.inMs で1）。b.x・b.hop・b.er（かたむき）・b.es（大きさ）・b.hide を決める
  V.begin = function (b) {
    b.er = 0; b.es = 1; b.hide = false; b.step1 = 0;
    b.inMs = { r_kusa: 0.72, r_take: 0.62, r_yuki: 0.95, r_umi: 0.9, r_kazan: 0.8, r_machi: 0.85, r_kumo: 0.62, r_hoshi: 1.0 }[b.way] || 0.9;
    b.x = b.way === 'r_kusa' || b.way === 'r_umi' || b.way === 'r_machi' ? -0.22 : b.tx;
    if (b.way === 'r_take') { b.hide = true; burst('leaf', 9, b.tx * F.W, F.gy(b.z) - 70 * F.u, 420, 260, 0.9, 1, 500); }
    if (b.way === 'r_kazan') { b.hide = true; Fx.dust(b.tx * F.W, F.gy(b.z), F.u, 8, 1.2); Fx.shake(5); }
  };
  V.enter = function (b, dt) {
    var q = Math.min(1, b.t / b.inMs), u = F.u, k = kOf(b), x = b.tx * F.W, y = F.gy(b.z), i, w = b.way, e = out3(q), x0 = -0.22;
    b.es = 1; b.er = 0; b.hop = 0;
    function once(n, at, fn) { if (b.step1 < n && q >= at) { b.step1 = n; fn(); } }
    if (w === 'r_kusa') {                          // 角を下げて 走りこみ、きゅうブレーキ
      b.x = x0 + (b.tx - x0) * (q < 0.7 ? q / 0.7 * 1.1 : 1.1 - 0.1 * (q - 0.7) / 0.3); b.er = q < 0.7 ? 0.26 : 0.26 - 0.4 * Math.sin((q - 0.7) / 0.3 * 3.14) * 0.6 - 0.26 * (q - 0.7) / 0.3; b.hop = q < 0.7 ? Math.abs(Math.sin(q * 26)) * 10 * u : 0;
      if (Math.random() < dt * 40) Fx.dust(b.x * F.W - 40 * u, y, u, 1, 1.3);
      once(1, 0.7, function () { Fx.dust(x + 50 * u, y, u, 14, 1.6); Fx.shake(9); });
    } else if (w === 'r_take') {                   // 葉っぱが まって、ドロン
      b.x = b.tx; b.hide = q < 0.42; b.es = b.hide ? 0.01 : backOut(Math.min(1, (q - 0.42) / 0.4));
      once(1, 0.4, function () { smoke(x, y - 90 * k, k, 14); Fx.shake(5); });
    } else if (w === 'r_yuki') {                   // 空から くるくる
      b.x = b.tx; b.hop = (1 - e) * 430 * u; b.spin = q < 0.86 ? 1 - (q * 2.6) % 1 : 0;
      if (Math.random() < dt * 34) Fx.spawn(pic('snow'), x + rnd(-80, 80) * k, y - b.hop - rnd(20, 200) * k, rnd(-60, 60) * u, rnd(10, 60) * u, 0.9, 0.9 * u, 0.5 * u, 1, 0, 60 * u, rnd(0.1, 6), rnd(-3, 3));
      once(1, 0.9, function () { burst('snow', 14, x, y - 20 * u, 260, 300, 1, 0.8, 300); });
    } else if (w === 'r_umi') {                    // よこ走り。波しぶき
      b.x = x0 + (b.tx - x0) * q; b.hop = Math.abs(Math.sin(q * 22)) * 15 * u; b.er = Math.sin(q * 22) * 0.09;
      if (Math.random() < dt * 46) burst('drop', 1, b.x * F.W, y, 460, 200, 0.9, 0.7);
      once(1, 0.98, function () { burst('drop', 16, x, y - 10 * u, 720, 380, 1.1); Fx.shake(6); });
    } else if (w === 'r_kazan') {                  // 火柱から とび出す
      b.x = b.tx; b.hide = q < 0.3; b.es = q < 0.3 ? 0.01 : Math.min(1, 0.5 + (q - 0.3) * 1.6); b.hop = q < 0.3 ? 0 : Math.sin(Math.min(1, (q - 0.3) / 0.62) * Math.PI) * 210 * u;
      once(1, 0.24, function () { for (i = 0; i < 4; i++) { Fx.slash({ k: 'pillar', d: 0.5, delay: i * 0.03, x: x + (i - 1.5) * 40 * u, y: y, h: 380, w: 26 }); Fx.spawn(Art.flameR, x + (i - 1.5) * 44 * u, y, rnd(-20, 20) * u, -330 * u, 0.6, 3 * u, 1 * u, 1, 0, 0); } Fx.shake(9); burst('hinoko', 14, x, y - 40 * u, 760, 300, 1.2); });
      once(2, 0.92, function () { Fx.dust(x, y, u, 12, 1.6); Fx.shake(6); });
    } else if (w === 'r_machi') {                  // バック転で 2回
      b.x = x0 + (b.tx - x0) * q; b.hop = Math.abs(Math.sin(q * Math.PI * 2)) * 150 * u; b.er = q < 1 ? -q * 12.566 : 0;
      once(1, 0.5, function () { Fx.dust(b.x * F.W, y, u, 6, 1); });
      once(2, 0.98, function () { burst('kami', 26, x, y - 120 * k, 620, 420, 1.2, 1.2, 700); Fx.sparks(x + 80 * k, y - 170 * k, u, 10, 1); Fx.sparks(x - 80 * k, y - 170 * k, u, 10, 1); Fx.shake(4); });
    } else if (w === 'r_kumo') {                   // 左の空から きゅうこうか
      b.x = b.tx - (1 - q) * 0.34; b.hop = (1 - q) * 470 * u; b.er = 0.5 * (1 - q);
      if (Math.random() < dt * 30) burst('hane', 1, b.x * F.W, y - b.hop - 100 * k, 60, 120, 0.8, 1, 200);
      once(1, 0.96, function () { Fx.dust(x, y, u, 16, 1.7); Fx.shake(9); burst('hane', 9, x, y - 90 * k, 420, 360, 1, 1.4, 380); Fx.slash({ k: 'ring', ground: true, d: 0.5, x: x, y: y, r0: 40, r1: 300, flat: 0.34 }); });
    } else {                                       // 月に のって、ゆっくり 弧をえがいて
      b.x = b.tx - (1 - e) * 0.3; b.hop = (1 - e) * 400 * u + Math.sin(q * 3.14) * 40 * u; b.er = (1 - e) * -0.5;
      if (Math.random() < dt * 50) Fx.spawn(Art.star, b.x * F.W + rnd(-40, 40) * k, y - b.hop - rnd(40, 150) * k, rnd(-40, 20) * u, rnd(20, 90) * u, 0.7, 0.5 * u, 0.1 * u, 1, 0.2, 60 * u, rnd(0.1, 6), 3);
      once(1, 0.96, function () { Fx.sparks(x, y - 90 * k, u, 18, 1.4, Art.star); });
    }
    if (q >= 1) { b.x = b.tx; b.hop = 0; b.er = 0; b.es = 1; b.hide = false; b.spin = 0; return false; }
    return true;
  };

  // ------------------------------------------------------------ 考えている間の技（立っている間だけ。lords.js の L.step から）
  V.step = function (b, dt) {
    var w = b.w, u = F.u, m = modeOf(b), x = b.x * F.W, y = F.gy(b.z), k = kOf(b), i;
    w.t += dt; w.grow = Math.min(1, w.grow + dt * 2.6);
    if (w.kick > 0) w.kick = Math.max(0, w.kick - dt * 2.2);
    if (w.land > 0) w.land = Math.max(0, w.land - dt * 2.5);
    b.hop = 0;
    if (b.stun) { w.j = -1; return true; }
    w.next -= dt;
    if (m === 'r_kusa') {                          // たてを かまえて、ドンと ふみこむ
      if (w.next <= 0 && w.j < 0) w.j = 0;
      if (w.j >= 0) { w.j += dt; if (w.j - dt < 0.3 && w.j >= 0.3) { Fx.dust(x + 60 * u, y, u, 8, 1.2); Fx.shake(3.5); F.startle(0.4); if (F.onStomp) F.onStomp('duel'); } if (w.j > 0.7) { w.j = -1; w.next = rnd(2, 3); } }
    } else if (m === 'r_take') {                   // にせものと 入れかわる
      if (w.next <= 0) { w.next = rnd(2.2, 3.2); w.mode++; for (i = 0; i < clones(b); i++) { var c = clonePos(b, i); smoke(x + c.x * k, y + (c.y - 80) * k, k * 0.6, 7); } }
    } else if (m === 'r_yuki') {                   // 氷のかべが のびる
      w.ball = Math.min(1, w.ball + dt * 0.3);
      if (Math.random() < dt * 5) Fx.spawn(pic('snow'), x + rnd(-110, 130) * k, y - rnd(120, 230) * k, rnd(-20, 40) * u, rnd(20, 60) * u, 1.3, 0.6 * u, 0.5 * u, 0.9, 0, 0, rnd(0.1, 6), rnd(-2, 2));
    } else if (m === 'r_umi') {
      if (Math.random() < dt * 7) Fx.spawn(pic(Math.random() < 0.5 ? 'drop' : 'awa'), x + rnd(-90, 90) * k, y - 8 * k, rnd(-40, 40) * u, -rnd(120, 280) * u, 0.6, 0.6 * u, 0.4 * u, 1, 0.3, 560 * u, rnd(-0.4, 0.4), 0);
      if (w.next <= 0) { w.next = rnd(1.6, 2.4); w.snap = 0.3; }
    } else if (m === 'r_kazan') {                  // 刀の火が 大きくなる
      w.ball = Math.min(1, w.ball + dt * 0.24);
      if (Math.random() < dt * (4 + 12 * w.ball)) Fx.spawn(pic('hinoko'), x + rnd(60, 130) * k, y - rnd(90, 210) * k, rnd(-50, 30) * u, -rnd(60, 180) * u, 0.7, 0.8 * u, 0.2 * u, 1, 0.2, -60 * u, 0, 0);
    } else if (m === 'r_machi') {                  // ポン・ポン・ポン。主人公が 武器で はじく
      if (w.next <= 0) { w.next = rnd(2.4, 3.2); w.kick = Math.max(w.kick, 0.3); for (i = 0; i < 3; i++) shot(b, i, x, y, k); }
    } else if (m === 'r_kumo') {                   // とび上がって、ドスン
      if (w.j < 0) { if (w.next <= 0) { w.j = 0; Fx.dust(x, y, u, 7, 1.1); burst('hane', 3, x, y - 80 * k, 200, 200, 0.7, 1, 300); } else b.hop = (10 + 6 * Math.sin(w.t * 5)) * u; } else {
        w.j += dt;
        b.hop = (w.j < 0.4 ? Math.sin(w.j / 0.4 * 1.57) : w.j < 1.0 ? 1 + 0.06 * Math.sin(w.j * 14) : Math.max(0, 1 - Math.pow((w.j - 1.0) / 0.15, 2))) * 215 * u;
        if (w.j >= 1.15) { w.j = -1; w.next = rnd(2.0, 3.0); w.land = 1; b.hop = 0; Fx.dust(x, y, u, 14, 1.6); Fx.shake(6); F.startle(0.9); if (F.onStomp) F.onStomp('duel'); burst('hane', 5, x, y - 60 * k, 360, 300, 0.8, 1.2, 400); }
      }
    }
    if (b.way === 'r_hoshi' && Math.random() < dt * 6) Fx.spawn(Art.spark, x + rnd(-110, 110) * k, y - rnd(20, 230) * k, 0, -30 * u, 0.7, 0.2 * u, 0.9 * u, 1, 0, 0);
    return true;
  };
  // 花火の玉：主人公の 武器の所で はじける（ポン）。ほしの ひめは 星の玉
  function shot(b, i, x, y, k) {
    var u = F.u, h = F.hero, hx = h.x * F.W - 108 * u, hy = F.gy(h.z) - (56 + 26 * (i - 1)) * u, sg = i % 2 ? -1 : 1, st = b.way === 'r_hoshi';
    Fx.slash({ k: 'shot', d: 0.36, delay: i * 0.17, x0: x + (st ? 80 : sg * 74) * k, y0: y - (st ? 170 : 168) * k, x1: hx, y1: hy, spr: st ? Art.star : pic('tama' + i), size: st ? 0.9 : 1, arc: 60 + 20 * i,
      onStart: function (o) { Fx.sparks(o.x0, o.y0, u, 5, 0.6); },
      onEnd: function () { if (F.boss !== b || b.dying >= 0) return; h.jab = 1; Fx.sparks(hx, hy, u, 7, 0.8, st ? Art.star : null); burst('kami', 6, hx, hy, 260, 260, 0.9, 0.7, 700); } });
  }

  // ------------------------------------------------------------ 一撃を受けた（部品が1つ割れるのと同時）
  V.hit = function (b, last) {
    var w = b.w, u = F.u, x = b.x * F.W, k = kOf(b), y = F.gy(b.z) - b.hop, m = b.way, n;
    w.kick = 1; w.next = Math.max(w.next, 1.5);
    if (b.t < b.inMs) { b.t = b.inMs; b.x = b.tx; b.er = 0; b.es = 1; b.hide = false; }      // 登場の とちゅうで 当たった：その場で受ける
    if (w.j >= 0) { w.j = -1; b.hop = 0; Fx.dust(x, F.gy(b.z), u, 12, 1.5); }
    if (m === 'r_kusa') { Fx.sparks(x + 50 * k, y - 60 * k, u, 14, 1.5); }
    else if (m === 'r_take' || (m === 'r_hoshi' && (b.hits - 1) % 3 === 0)) { n = clones(b); if (n < CLONES) { var c = clonePos(b, n); smoke(x + c.x * k, y + (c.y - 80) * k, k, 10); if (m === 'r_take') burst('leaf', 5, x + c.x * k, y + (c.y - 80) * k, 420, 260, 0.8, 1.2, 500); } }
    if (m === 'r_yuki' || (m === 'r_hoshi' && (b.hits - 1) % 3 === 1)) { burst('ice', 13, x + 90 * k, y - 70 * k, 700, 420, 1.1); w.ball = 0; if (m === 'r_yuki') burst('snow', 8, x, y - 120 * k, 320, 320, 1, 1, 200); }
    else if (m === 'r_umi') { b.spin = 1; burst('drop', 18, x, y - 40 * k, 820, 380, 1.2); }
    else if (m === 'r_kazan') { w.ball = 0; smoke(x + 90 * k, y - 140 * k, k * 0.7, 8, true); burst('hinoko', 16, x, y - 120 * k, 660, 420, 1.1); }
    else if (m === 'r_machi') { burst('kami', 24, x, y - 110 * k, 640, 440, 1.3, 1.1, 800); b.spin = 1; }
    else if (m === 'r_kumo') burst('hane', 12, x, y - 100 * k, 560, 420, 1, 1.4, 420);
    if (m === 'r_hoshi') { Fx.sparks(x, y - 100 * k, u, 14, 1.4, Art.star); w.mode++; w.next = 1; }
    if (last) V.lose0(b);
  };
  function clones(b) { return b.stun ? 0 : clamp(b.way === 'r_hoshi' ? 3 - b.hits : CLONES - Math.ceil(b.hits * CLONES / Math.max(1, b.total)), 0, CLONES); }
  function clonePos(b, i) { var a = b.w.t * 1.5 + i * 6.283 / CLONES + b.w.mode * 0.9; return { x: Math.cos(a) * 168 - 6, y: -20 + Math.sin(a) * 34, s: 0.72 + 0.1 * Math.sin(a) }; }

  // ------------------------------------------------------------ 立ち方。out = { x, y, sx, sy, rot }
  V.pose = function (b, t, o) {
    var w = b.w, m = modeOf(b), k = kOf(b), q;
    if (b.dying >= 0 || b.t < b.inMs) return;
    var free = F.clashOn === 'boss' ? F.gapA : 1;  // 押し合いから はなれている間だけ、自分の動き
    if (b.way === 'r_yuki') { o.y = -(16 + 9 * Math.sin(w.t * 2)) * k; o.rot = 0.05 * Math.sin(w.t * 1.3); }
    else if (b.way === 'r_hoshi') { o.y = -(18 + 11 * Math.sin(w.t * 1.7)) * k; o.rot = 0.07 * Math.sin(w.t * 1.7 + 1) - 0.3 * Math.sin(w.kick * 9) * w.kick; }
    if (b.wind || b.stun) return;
    if (b.way === 'r_kusa' && w.j >= 0) { q = w.j < 0.3 ? -Math.sin(w.j / 0.3 * 1.57) * 0.4 : Math.sin(Math.min(1, (w.j - 0.3) / 0.4) * Math.PI); o.x = q * 52 * k * free; o.rot = 0.12 * q * free; }
    else if (b.way === 'r_umi') { o.x = Math.sin(w.t * 1.7) * 66 * k * free; o.y = -(12 + 9 * Math.sin(w.t * 3.4)) * k * free; o.rot = Math.cos(w.t * 1.7) * 0.13 * free; if (w.snap > 0) { w.snap = Math.max(0, w.snap - 0.016); o.sx = 1 + 0.12 * Math.sin(w.snap / 0.3 * 3.14); } }
    else if (b.way === 'r_kazan') { o.rot = 0.05 * Math.sin(w.t * 2.6) * free; o.sy = 1 + 0.03 * Math.sin(w.t * 8); }
    else if (b.way === 'r_machi') { o.y = -Math.abs(Math.sin(w.t * 5.4)) * 16 * k * free; o.rot = 0.06 * Math.sin(w.t * 5.4) * free; }
    else if (b.way === 'r_take') { o.y = -Math.abs(Math.sin(w.t * 3.2)) * 8 * k * free; o.rot = 0.05 * Math.sin(w.t * 3.2) * free; }
    else if (b.way === 'r_kumo') { if (w.land > 0) { o.sx = 1 + 0.2 * w.land; o.sy = 1 - 0.2 * w.land; } else if (w.j >= 0 && w.j < 1) o.rot = 0.05 * Math.sin(w.j * 20); }
    if (m === 'r_machi' && w.kick > 0) o.x = (o.x || 0) - Math.sin(w.kick * 3.14) * 12 * k;
  };

  // ------------------------------------------------------------ 体のうしろ（x, y = 足もと）
  function wings(ctx, b, x, y, k, t) {
    var s = b.art.wing, w = b.w, air = w && w.j >= 0 && w.j < 1, a = b.dying >= 0 ? 0.9 : air ? 0.1 + 0.62 * Math.sin(t * 19) : b.t < b.inMs ? -0.3 : 0.34 + 0.12 * Math.sin(t * 3.4);
    if (!s) return;
    [-1, 1].forEach(function (d) { ctx.save(); ctx.translate(x + d * 34 * k, y - 96 * k); ctx.scale(d, 1); ctx.rotate(a); ctx.drawImage(s.c, -s.ax * k, -s.ay * k, s.w * k, s.h * k); ctx.restore(); });
  }
  V.behind = function (ctx, b, x, y, k, t) {
    var w = b.w, gy = F.gy(b.z), m = modeOf(b), i, q, j, r, p = b.art;
    if (b.flee >= 0) return;
    if (b.t >= b.inMs && b.dying < 0 && m === 'r_take') {         // にせもの：いつも本物の うしろ
      for (i = 0; i < clones(b); i++) { q = clonePos(b, i); ctx.globalAlpha = 0.72; Art.put(ctx, p.base, b.x * F.W + q.x * k, gy + q.y * k, k * q.s); for (j = 0; j < p.plates.length; j++) Art.put(ctx, p.plates[j], b.x * F.W + q.x * k, gy + q.y * k, k * q.s); ctx.globalAlpha = 1; }
    }
    if ((b.way === 'r_kumo' || b.way === 'r_yuki' || b.way === 'r_hoshi') && b.hop > 4 && b.dying < 0) { r = Math.min(1, b.hop / (215 * F.u)); ctx.globalAlpha = 0.24 + 0.3 * r; ctx.fillStyle = '#12123c'; ctx.beginPath(); ctx.ellipse(b.x * F.W, gy, (70 + 70 * r) * k, (11 + 13 * r) * k, 0, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1; }
    if (b.way === 'r_kumo') wings(ctx, b, x, y, k, t);
    if (b.way === 'r_umi' && b.dying < 0) for (i = 0; i < 3; i++) { r = (70 + i * 30 + 6 * Math.sin(w.t * 4 + i)) * k; ctx.beginPath(); ctx.ellipse(x, gy - 2 * k, r, r * 0.25, 0, w.t * (5 - i) + i, w.t * (5 - i) + i + 4.4); ctx.strokeStyle = i % 2 ? '#e8faff' : '#54b8e8'; ctx.lineWidth = (11 - 2 * i) * k; ctx.lineCap = 'round'; ctx.stroke(); }
    if (b.way === 'r_hoshi' && b.dying < 0) { ctx.globalAlpha = 0.6; Art.put(ctx, Art.glow, x - 14 * k, y - 90 * k, k * 6); ctx.globalAlpha = 1; }
  };
  // ------------------------------------------------------------ 体の前
  V.front = function (ctx, b, x, y, k, t) {
    var w = b.w, gy = F.gy(b.z), m = modeOf(b), s, a, i, p;
    if (b.dying >= 0 || b.flee >= 0 || b.hide) return;
    if (m === 'r_yuki' && w.ball > 0.04 && !b.stun) {             // 氷のかべ：下から のびる
      s = k * (0.7 + 0.45 * w.ball); p = pic('kabe'); a = backOut(Math.min(1, w.ball * 2.4));
      ctx.globalAlpha = 0.9; Art.putX(ctx, p, b.x * F.W + 104 * k + Math.sin(t * 31) * 1.2 * k * b.charge, gy + 6 * k, s, s * Math.max(0.05, a)); ctx.globalAlpha = 1;
      V.iceCrack(ctx, b, b.x * F.W + 104 * k, gy + 6 * k, s);
    }
    if (b.way === 'r_umi') {                                      // 前の 波がしら
      ctx.beginPath(); ctx.moveTo(x - 118 * k, gy + 14 * k); for (i = 0; i < 5; i++) ctx.quadraticCurveTo(x + (-104 + i * 48) * k, gy - (26 + 9 * Math.sin(w.t * 5 + i)) * k, x + (-74 + i * 48) * k, gy + 2 * k); ctx.lineTo(x + 124 * k, gy + 14 * k); ctx.closePath();
      ctx.fillStyle = '#54b8e8'; ctx.strokeStyle = INK; ctx.lineWidth = 5 * k; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill(); ctx.strokeStyle = '#e8faff'; ctx.lineWidth = 4 * k; ctx.beginPath(); for (i = 0; i < 5; i++) { ctx.moveTo(x + (-102 + i * 48) * k, gy - 4 * k); ctx.quadraticCurveTo(x + (-94 + i * 48) * k, gy - 15 * k, x + (-82 + i * 48) * k, gy - 6 * k); } ctx.stroke();
    }
    if (b.way === 'r_kazan' && !b.stun) {                         // 炎の刀：火が のびていく
      a = 0.5 + Math.sin(w.t * 2.1) * 0.1 - 0.7 * b.charge + 1.25 * Math.sin(w.kick * 3.14) * w.kick; s = w.ball;
      ctx.save(); ctx.translate(x + 76 * k, y - (66 + 14 * b.charge) * k); ctx.rotate(a);
      for (i = 0; i < 6; i++) { var h = (0.18 + 0.16 * i) * 100 * k, z = k * (0.7 + 1.1 * s) * (1 - 0.06 * i) * (1 + 0.12 * Math.sin(t * 21 + i * 2)); ctx.globalAlpha = 0.95; Art.putX(ctx, Art.flameR, 6 * k + Math.sin(t * 17 + i) * 3 * k, -h - 6 * k, (i % 2 ? -z : z) * 0.95, z * (1.1 + 0.5 * s)); }
      ctx.globalAlpha = 1; Art.put(ctx, pic('katana'), 0, 0, k * 1.06); ctx.restore();
    }
  };
  // 打つたびに、氷に ひび
  V.iceCrack = function (ctx, b, x, y, s) {
    var C = [[-14, -120, 4, -90, -10, -64, 8, -34], [16, -104, 2, -80, 20, -52], [-34, -70, -20, -48, -32, -20], [30, -78, 38, -50, 28, -24]], i, j, c;
    if (!(b.crack > 0)) return;
    ctx.beginPath(); for (i = 0; i < b.crack && i < C.length; i++) { c = C[i]; ctx.moveTo(x + c[0] * s, y + c[1] * s); for (j = 2; j < c.length; j += 2) ctx.lineTo(x + c[j] * s, y + c[j + 1] * s); }
    ctx.strokeStyle = INK; ctx.lineWidth = 6 * s; ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6 * s; ctx.stroke();
  };

  // ------------------------------------------------------------ 負け方。V.lose0 = はじまり、V.loseStep（field.js の stepBoss から）、V.drawLose（render.js から）
  V.lose0 = function (b) { b.lo = 0; };
  V.loseStep = function (b, dt) {
    var q = Math.min(1, b.dying / V.LOSE), u = F.u, k = kOf(b), x = b.x * F.W, y = F.gy(b.z);
    function once(n, at, fn) { if ((b.lo | 0) < n && q >= at) { b.lo = n; fn(); } }
    b.hop = 0;
    if (b.hurry) b.dying += dt * 1.4;               // つぎの武将が もう来ている：いそいで いなくなる
    if (b.lx == null) { b.lx = b.x; b.say = false; }
    if (!b.say && ZB.Text && ZB.Text.rivalSay) { b.say = true; Fx.slash({ k: 'bubble', d: 1.1, delay: 0.34, x: x - 34 * u, y: y - 212 * k, spr: Art.label(ZB.Text.rivalSay('lose', b.way), 'sign') }); }
    if (b.way === 'r_kusa') { b.x = b.lx - 0.05 * out3(Math.min(1, q * 2.4)); b.hop = Math.sin(Math.min(1, q / 0.34) * Math.PI) * 120 * u; once(1, 0.34, function () { Fx.dust(b.x * F.W, y, u, 14, 1.6); Fx.shake(7); }); }
    else if (b.way === 'r_take') { once(1, 0.02, function () { smoke(x, y - 90 * k, k * 1.2, 16); }); b.hop = 0; }
    else if (b.way === 'r_yuki') { once(1, 0.02, function () { burst('ice', 16, x, y - 100 * k, 760, 460, 1.2); }); once(2, 0.2, function () { smoke(x, y - 60 * k, k, 10); }); }
    else if (b.way === 'r_umi') { b.x = b.lx - 0.62 * q * q; b.hop = Math.abs(Math.sin(q * 9.4)) * 34 * u; if (Math.random() < dt * 40) burst('awa', 1, b.x * F.W, y - 60 * k, 260, 160, 0.9, 1, -60); }
    else if (b.way === 'r_kazan') { b.x = b.lx - (q > 0.55 ? 0.7 * Math.pow((q - 0.55) / 0.45, 2) : 0); b.hop = q > 0.55 ? Math.abs(Math.sin((q - 0.55) * 24)) * 26 * u : 0; once(1, 0.04, function () { smoke(x, y - 190 * k, k, 12, true); }); once(2, 0.26, function () { smoke(x, y - 200 * k, k * 0.6, 6, true); }); once(3, 0.42, function () { smoke(x, y - 200 * k, k * 0.5, 5, true); }); }
    else if (b.way === 'r_machi') {
      b.hop = q < 0.12 ? 0 : Math.pow((q - 0.12) / 0.5, 1.5) * (y - F.hz * 0.34); if (q > 0.12 && q < 0.62 && Math.random() < dt * 80) burst('kami', 1, x, y - b.hop, 40, 60, 1, 0.7, 500);
      once(1, 0.1, function () { Fx.dust(x, y, u, 12, 1.6); Fx.sparks(x, y - 20 * u, u, 14, 1.2); });
      once(2, 0.62, function () { var i, j, hy = F.hz * 0.36, C = ['tama0', 'tama1', 'tama2']; for (j = 0; j < 3; j++) for (i = 0; i < 16; i++) { var a = i / 16 * 6.283 + j * 0.2, sp = (150 + 130 * j) * u; Fx.spawn(pic(C[j]), x, hy, Math.cos(a) * sp, Math.sin(a) * sp, 0.95, 0.75 * u, 0.2 * u, 1, 0, 120 * u, 0, 0, 1.6); } Fx.flash(0.14); Fx.slash({ k: 'ring', d: 0.6, x: x, y: hy, r0: 20, r1: 340, flat: 1, gold: true }); });
    }
    else if (b.way === 'r_kumo') { b.x = b.lx - (q > 0.45 ? 0.7 * Math.pow((q - 0.45) / 0.55, 1.6) : 0); b.hop = q < 0.45 ? Math.sin(q / 0.45 * Math.PI) * 130 * u : (q - 0.45) / 0.55 * 260 * u + Math.sin(q * 34) * 30 * u; once(1, 0.02, function () { burst('hane', 22, x, y - 100 * k, 620, 480, 1.1, 1.7, 320); }); once(2, 0.45, function () { Fx.dust(x, y, u, 12, 1.5); Fx.shake(5); }); if (q > 0.45 && Math.random() < dt * 14) burst('hane', 1, b.x * F.W, y - b.hop - 80 * k, 40, 60, 0.7, 1, 200); }
    else { b.x = b.lx - 0.2 * q * q; b.hop = q < 0.3 ? 0 : Math.pow((q - 0.3) / 0.7, 1.6) * (y - F.hz * 0.26); once(1, 0.02, function () { Fx.sparks(x, y - 100 * k, u, 22, 1.5, Art.star); }); once(2, 0.99, function () { Fx.sparks(b.x * F.W, F.hz * 0.26, u, 16, 1, Art.star); Fx.slash({ k: 'ring', d: 0.5, x: b.x * F.W, y: F.hz * 0.26, r0: 14, r1: 200, flat: 1, gold: true }); }); }
    return q < 1 && b.x > -0.4;
  };
  V.drawLose = function (ctx, b, t) {
    var q = Math.min(1, b.dying / V.LOSE), k = kOf(b), x = b.x * F.W, y = F.gy(b.z) - b.hop, w = b.way, p = (q > 0.05 && b.art.out) || b.art.hurt, r, s, c = 100 * k;
    function whole(rot, kx, ky, cy) { ctx.save(); ctx.translate(x, y - cy); ctx.rotate(rot); ctx.drawImage(p.c, -p.ax * kx, (-p.ay) * ky + cy, p.w * kx, p.h * ky); ctx.restore(); }
    ctx.globalAlpha = 1;
    if (w === 'r_kusa') { r = Math.min(1, q / 0.34); s = q > 0.34 ? Math.sin(t * 26) * 0.09 : 0; if (q > 0.86) ctx.globalAlpha = (1 - q) / 0.14; whole(-Math.PI * r + s, k, k, 74 * k); }      // ひっくり返って バタバタ
    else if (w === 'r_take') {                     // 葉っぱが ひらひら、小さい たぬきが すたこら
      if (q > 0.05) { ctx.save(); ctx.translate(x + Math.sin(q * 11) * 60 * k, F.gy(b.z) - (190 - 180 * Math.min(1, q * 1.2)) * k); ctx.rotate(Math.sin(q * 11) * 0.9); Art.put(ctx, pic('leaf'), 0, 0, k * 2.1); ctx.restore(); }
      if (q > 0.16) { s = (q - 0.16) / 0.84; Art.putX(ctx, b.art.base, x - s * s * (x + 120 * F.u), F.gy(b.z) - Math.abs(Math.sin(q * 34)) * 16 * F.u, -k * 0.44, k * 0.44); }
    } else if (w === 'r_yuki') { if (q < 0.2) { ctx.globalAlpha = 1 - q / 0.2; whole(0, k * (1 + q), k * (1 - 2 * q), 0); } else { r = Math.min(1, (q - 0.2) / 0.16); s = k * 1.05 * backOut(r); if (q > 0.88) ctx.globalAlpha = (1 - q) / 0.12; ctx.save(); ctx.translate(x, F.gy(b.z)); ctx.rotate(Math.sin(t * 7) * 0.1 * (1 - q)); Art.put(ctx, pic('daruma'), 0, 0, s); ctx.restore(); } }
    else if (w === 'r_umi') whole(-q * 14, k, k, 60 * k);
    else if (w === 'r_kazan') { s = q < 0.3 ? 1 - 0.7 * q : 0.79; whole(q > 0.55 ? Math.sin(t * 20) * 0.12 : Math.sin(t * 9) * 0.04, k * s, k * s * (q < 0.55 ? 1 + 0.05 * Math.sin(t * 9) : 1), 0); }
    else if (w === 'r_machi') { if (q < 0.62) whole(q > 0.12 ? q * 26 : Math.sin(t * 60) * 0.06, k * (1 - 0.5 * q), k * (1 - 0.5 * q), 90 * k); }
    else if (w === 'r_kumo') { V.behind(ctx, b, x, y, k, t); whole(q < 0.45 ? q * 14 : Math.sin(t * 13) * 0.3, k * (1 - 0.3 * q), k * (1 - 0.3 * q), 90 * k); }
    else { s = k * (1 - 0.72 * Math.max(0, (q - 0.3) / 0.7)); r = q < 0.3 ? q / 0.3 : 1; if (q < 0.66) { ctx.globalAlpha = q > 0.45 ? 1 - (q - 0.45) / 0.21 : 1; whole(-0.9 * r + Math.sin(t * 8) * 0.06, s, s, c); } if (q > 0.45) { ctx.globalAlpha = Math.min(1, (q - 0.45) / 0.2); Art.put(ctx, Art.glow, x, y - 60 * k, 5 * k); ctx.save(); ctx.translate(x, y - 60 * k); ctx.rotate(q * 9); Art.put(ctx, pic('tsuki'), 0, 0, k * 1.5); ctx.restore(); } }
    if (b.dying < 0.14) { ctx.globalAlpha = 0.9 * (1 - b.dying / 0.14); Art.put(ctx, Art.glowW, x, y - 105 * k, k * 5.2); }
    ctx.globalAlpha = 1;
  };
  // 部品が割れて飛ぶ（field.js の breakPlates から）：その部品の 絵そのものが くるくる 飛んでいく
  V.bit = function (b, i, x, y, k) { var s = b.art.bits && b.art.bits[i], u = F.u; if (s) Fx.spawn(s, x, y, rnd(-420, -120) * u, -rnd(560, 860) * u, 1.0, k, 0.8 * k, 1, 0.85, 1500 * u, 0.01, rnd(-11, -6)); };
})();
