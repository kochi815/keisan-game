/*
 * ほしのぼり — キャラクターの動き（飛び方・着地・考えるしぐさ・よろこび・つつかれたとき）。1人ずつ ちがう。
 * 絵の見せ方だけ：高さ・着地の時刻・入力には関係しない（ここを直しても、遊びの数字は変わらない）。DOM に依存しない。
 *
 *   NB.Moves.of(id, q) → m
 *     q ＝ { t（秒）, mode:'stand'|'up'|'fall'|'hover'|'end', ft（ふみきってからの秒）, p（その区間の進み 0〜1）, typed（打っている度合い 0〜1）, think（考えている度合い 0〜1）,
 *            land・slip・joy・poke（それぞれ、起きてからの秒。起きていなければ 99）, pk（つつき方の番号 0〜2）, gear, beat（拍 0〜1）, blink }
 *     m ＝ { pose, x, y（1024×768 基準の px。y は上が＋）, rot, sx, sy, mid（true ＝ 体のまん中を軸に回す）, ear:[左, 右]（うさぎ）, twins（分身の はなれ具合 px）, parts（artchara.js の back / front に渡す） }
 *   NB.Moves.LAND ＝ 着地のしぐさの長さ（秒）
 *
 *   うさぎ    ぴょーん → 空中で もう1回 はねる。着地は ぴょん ぴょん と2回。考えるときは 片耳が おれる
 *   ねこ      びよーんと のびて、くるりんと丸まって、ムササビみたいに ひらいて おりる。着地は 音もなく ぺたん。考えるときは 顔を あらう
 *   ペンギン  弾丸みたいに つっこむ → 落ちそうで はねを ばたばた。着地は おなかで すべる。考えるときは 左右に ゆれる
 *   きつね    青い きつね火になって うずを まく → 葉っぱの かさで ゆらゆら おりる。しっぽが「？」に。よろこぶと 分身する
 *   ドラゴン  はばたき2回。おりるときは つばさを ひろげる。着地は ずしん。よろこぶと 星の ほのお（render.js）
 *   ながれ星  くるくる まわりっぱなし。着地は 角で こまのように 立つ
 *   紙ひこうき 宙返り → かたむきながら すべるように おりる。考えるときは 8の字
 *   ロケット  まっすぐ。打つたびに ふるえて（カウントダウン）、おりるときは 足を出して ふんしゃ
 *   グライダー きりもみ → つばさを ひらいて とまる
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var PI = Math.PI, TAU = PI * 2, sin = Math.sin, cos = Math.cos, abs = Math.abs;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ease(x) { x = clamp(x, 0, 1); return 1 - (1 - x) * (1 - x); }
  function smooth(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function hump(t, d) { return t > 0 && t < d ? sin(PI * t / d) : 0; }             // 0 → 1 → 0
  function fade(t, d) { return t < d ? 1 - t / d : 0; }                            // 1 → 0

  function base(q) { return { pose: q.blink ? 'blink' : 'stand', x: 0, y: 0, rot: 0, sx: 1, sy: 1, mid: false, ear: null, twins: 0, parts: { tail: 0, wing: 0, arm: 0, legs: 1, flame: 0, sweep: 0, leaf: 0, t: q.t } }; }

  var M = {
    usagi: {
      up: function (m, q) { m.pose = 'up'; var k = hump(q.ft - 0.4, 0.42); m.y = 26 * k; m.sy = 1 + 0.13 * k - 0.16 * hump(q.ft - 0.32, 0.12); m.rot = 0.05 * sin(q.ft * 9); m.ear = [0.5 - 0.9 * k, -0.5 + 0.9 * k]; },
      fall: function (m, q) { m.pose = 'fall'; m.rot = 0.1 * sin(q.t * 5); var f = 0.5 * sin(q.t * 16); m.ear = [-0.55 - f * 0.3, 0.55 + f * 0.3]; },
      hover: function (m, q) { m.pose = 'float'; m.rot = 0.05 * sin(q.t * 1.7); m.ear = [0.05 * sin(q.t * 2), 0.95 * smooth((sin(q.t * 0.9) + 0.75) * 1.4) * q.think]; },
      land: function (m, q, k) { m.y = 15 * abs(sin(q.land * 13)) * k; m.sy = 1 - 0.14 * abs(cos(q.land * 13)) * k; m.ear = [0.45 * k * sin(q.land * 26), -0.45 * k * sin(q.land * 26)]; },
      think: function (m, q, k) { m.pose = 'think'; m.rot = -0.09 * k; m.ear = [0.06 * sin(q.t * 3), 1.05 * k * (0.75 + 0.25 * sin(q.t * 2.2))]; },
      joy: function (m, q, k) { m.pose = 'joy'; m.y = 34 * abs(sin(q.joy * 7.2)) * k; m.sx = 1; m.rot = 0.16 * sin(q.joy * 14.4) * k; m.ear = [0.6 * sin(q.joy * 20) * k, 0.6 * sin(q.joy * 20 + 1) * k]; },
      poke: [function (m, q, k) { m.pose = 'joy'; m.y = 30 * hump(q.poke, 0.5); m.ear = [-0.8 * k, 0.8 * k]; },
        function (m, q, k) { m.pose = 'blink'; m.sy = 1 - 0.14 * hump(q.poke, 0.9); m.ear = [-1.5 * hump(q.poke, 0.9), 1.5 * hump(q.poke, 0.9)]; m.rot = 0.08 * sin(q.poke * 22) * k; },
        function (m, q) { m.pose = 'joy'; m.y = 24 * abs(sin(clamp(q.poke, 0, 0.9) / 0.9 * TAU)); m.ear = [0.4, -0.4]; }],
    },
    neko: {
      up: function (m, q) {
        if (q.ft < 0.34) { var s = hump(q.ft, 0.5); m.pose = 'up'; m.sy = 1 + 0.42 * s; m.sx = 1 - 0.16 * s; m.parts.tail = 0.3 * sin(q.ft * 20); }
        else if (q.ft < 0.86) { m.pose = 'joy'; m.mid = true; m.rot = -TAU * smooth((q.ft - 0.34) / 0.52); }
        else { m.pose = 'fall'; m.rot = 0.09 * sin(q.t * 4); m.parts.tail = 0.4 * sin(q.t * 6); }
      },
      fall: function (m, q) { m.pose = 'fall'; m.rot = 0.13 * sin(q.t * 3.4); m.x = 7 * sin(q.t * 3.4); m.sy = 1 + 0.03 * sin(q.t * 12); m.parts.tail = 0.5 * sin(q.t * 5); },
      hover: function (m, q) { m.pose = sin(q.t * 0.8) > 0.86 ? 'blink' : 'float'; if (m.pose === 'blink') m.pose = 'float'; m.sy = 1 + 0.025 * sin(q.t * 2.4); m.parts.tail = 0.75 * sin(q.t * 1.5) + 0.2 * sin(q.t * 4.1); },
      land: function (m, q, k) { if (q.land < 0.34) { m.pose = 'float'; m.sy = 1 - 0.24 * hump(q.land + 0.06, 0.4); m.sx = 1 + 0.14 * hump(q.land + 0.06, 0.4); } m.parts.tail = 0.7 * k; },
      stand: function (m, q) { m.parts.tail = 0.55 * sin(q.t * 1.9) + 0.18 * sin(q.t * 5.3); },
      think: function (m, q, k) { m.pose = 'think'; m.parts.arm = 0.5 + 0.5 * sin(q.t * 7); m.rot = 0.05 * sin(q.t * 7) * k; m.parts.tail = 0.4 * sin(q.t * 1.4); },
      joy: function (m, q, k) { m.pose = 'joy'; m.mid = true; m.rot = -TAU * 2 * smooth(q.joy / 1.2); m.y = 26 * hump(q.joy, 1.2); m.x = -34 * sin(q.joy / 1.2 * TAU) * (k > 0 ? 1 : 0); },
      poke: [function (m, q) { m.pose = 'think'; m.parts.arm = 0.5 + 0.5 * sin(q.poke * 26); m.parts.tail = 0.8 * sin(q.poke * 14); },
        function (m, q) { m.pose = 'up'; m.sy = 1 + 0.4 * hump(q.poke, 0.9); m.sx = 1 - 0.14 * hump(q.poke, 0.9); },
        function (m, q) { m.pose = 'joy'; m.mid = true; m.rot = -TAU * smooth(q.poke / 0.85); m.y = 14 * hump(q.poke, 0.85); }],
    },
    penguin: {
      up: function (m, q) {
        if (q.ft < 0.62) { m.pose = 'up'; m.sy = 1 + 0.14 * fade(q.ft, 0.5); m.x = 3.5 * sin(q.ft * 46); m.sx = 1 - 0.12 * abs(sin(q.ft * 11)); }
        else { m.pose = 'fall'; m.parts.wing = 0.5 + 0.5 * sin(q.t * 30); m.y = 5 * sin(q.t * 15); m.rot = 0.07 * sin(q.t * 8); }
      },
      fall: function (m, q) { m.pose = 'fall'; m.parts.wing = 0.5 + 0.5 * sin(q.t * 36); m.y = 4 * sin(q.t * 18); m.rot = 0.13 * sin(q.t * 9); },
      hover: function (m, q) { m.pose = 'float'; m.rot = -0.04 + 0.05 * sin(q.t * 1.8); m.x = 5 * sin(q.t * 1.1); m.parts.wing = 0.6 * sin(q.t * 2.2); },
      land: function (m, q) { if (q.land < 0.42) { m.pose = 'float'; m.x = -26 * (1 - ease(q.land / 0.42)) + 6; m.sy = 1 - 0.18 * hump(q.land, 0.2); } else { m.rot = 0.1 * sin(q.land * 24) * fade(q.land - 0.42, 0.3); m.parts.wing = 0.4 * fade(q.land - 0.42, 0.3); } },
      stand: function (m, q) { m.rot = 0.035 * sin(q.t * 2.6); m.parts.wing = 0.06 + 0.06 * sin(q.t * 2.6); },
      think: function (m, q, k) { m.pose = 'think'; m.rot = 0.13 * sin(q.t * 2.5) * k; m.x = 4 * sin(q.t * 2.5) * k; m.parts.arm = sin(q.t * 5); },
      joy: function (m, q, k) { m.pose = 'joy'; m.parts.wing = 0.55 + 0.45 * sin(q.joy * 34); m.rot = 0.24 * sin(q.joy * 13) * k; m.y = 13 * abs(sin(q.joy * 13)) * k; m.x = 10 * sin(q.joy * 6.5) * k; },
      poke: [function (m, q, k) { m.pose = 'joy'; m.parts.wing = 0.5 + 0.5 * sin(q.poke * 40); m.y = 18 * hump(q.poke, 0.6); m.rot = 0.1 * sin(q.poke * 24) * k; },
        function (m, q) { m.pose = 'float'; m.x = 26 * sin(clamp(q.poke / 0.9, 0, 1) * TAU); },
        function (m, q, k) { m.pose = 'think'; m.rot = 0.22 * sin(q.poke * 16) * k; m.parts.arm = 1; }],
    },
    kitsune: {
      up: function (m, q) {
        if (q.ft < 0.6) { m.pose = 'up'; m.x = 17 * sin(q.ft * 15) * (1 - q.ft); m.sy = 1 + 0.12 * sin(q.ft * 40); m.sx = 1 - 0.06 * sin(q.ft * 40); }
        else { m.pose = 'fall'; var k = hump(q.ft - 0.6, 0.3); m.sx = m.sy = 1 + 0.2 * k; m.rot = 0.2 * sin(q.t * 3); m.parts.tail = 0.5 * sin(q.t * 4); }
      },
      fall: function (m, q) { m.pose = 'fall'; m.rot = 0.26 * sin(q.t * 2.7); m.x = 13 * sin(q.t * 2.7); m.parts.tail = 0.6 * sin(q.t * 2.7 - 0.7); },
      hover: function (m, q) { m.pose = 'float'; m.y = 3 * sin(q.t * 1.8); m.parts.tail = 0.35 * sin(q.t * 1.6); m.parts.leaf = 0.5 + 0.5 * sin(q.t * 1.3); },
      land: function (m, q, k) { m.y = 8 * k; m.sy = 1 - 0.07 * hump(q.land, 0.35); m.parts.tail = 1.1 * k; m.parts.leaf = k; },
      stand: function (m, q) { m.parts.tail = 0.35 * sin(q.t * 1.7); m.parts.leaf = 0.12 * sin(q.t * 2.3); },
      think: function (m, q, k) { m.pose = 'think'; m.rot = 0.07 * k; m.parts.arm = sin(q.t * 3.5); m.parts.tail = 0.3 * sin(q.t * 2.2); m.parts.leaf = 0.3 * sin(q.t * 2.2); },
      joy: function (m, q, k) { m.pose = 'joy'; m.twins = 74 * hump(q.joy, 1.25); m.y = 16 * abs(sin(q.joy * 10)) * k; m.parts.tail = sin(q.joy * 18); m.parts.leaf = abs(sin(q.joy * 10)); },
      poke: [function (m, q) { if (q.poke < 0.5) { m.pose = 'up'; m.sx = m.sy = 0.8 + 0.25 * hump(q.poke, 0.5); } else { m.pose = 'joy'; m.sx = m.sy = 1 + 0.16 * hump(q.poke - 0.5, 0.3); } },
        function (m, q) { m.pose = 'joy'; m.twins = 60 * hump(q.poke, 0.95); },
        function (m, q) { m.pose = 'blink'; m.parts.leaf = 2.4 * hump(q.poke, 0.7); m.parts.tail = sin(q.poke * 20); }],
    },
    doragon: {
      up: function (m, q) { m.pose = 'up'; m.parts.wing = cos(q.ft * 14); m.y = -9 * cos(q.ft * 14) * fade(q.ft, 1.1); m.parts.tail = 0.5 * sin(q.ft * 7); m.rot = 0.04 * sin(q.ft * 7); },
      fall: function (m, q) { m.pose = 'fall'; m.parts.wing = 0.85 + 0.12 * sin(q.t * 9); m.rot = 0.09 * sin(q.t * 2.6); m.parts.tail = 0.5 * sin(q.t * 3); },
      hover: function (m, q) { m.pose = 'float'; m.parts.wing = 0.15 + 0.45 * sin(q.t * 3.2); m.y = 4 * sin(q.t * 3.2 + 1.2); m.parts.tail = 0.5 * sin(q.t * 1.5); },
      land: function (m, q, k) { m.sy = 1 - 0.22 * hump(q.land, 0.26); m.sx = 1 + 0.16 * hump(q.land, 0.26); m.x = 4 * sin(q.land * 60) * fade(q.land, 0.3); m.parts.wing = 0.8 * k; m.parts.tail = 0.7 * k; },
      stand: function (m, q) { m.parts.wing = -0.35 + 0.12 * sin(q.t * 2.2); m.parts.tail = 0.5 * sin(q.t * 1.6); m.sy = 1 + 0.015 * sin(q.t * 2.2); },
      think: function (m, q, k) { m.pose = 'think'; m.parts.wing = -0.45; m.parts.arm = sin(q.t * 3); m.parts.tail = 0.8 * sin(q.t * 3.6); m.rot = -0.06 * k; },
      joy: function (m, q, k) { m.pose = 'joy'; m.parts.wing = cos(q.joy * 20); m.y = 20 * abs(sin(q.joy * 5)) * k; m.rot = -0.1 * k; m.parts.tail = sin(q.joy * 12); },
      poke: [function (m, q) { m.pose = 'joy'; m.parts.wing = cos(q.poke * 26); m.y = 20 * hump(q.poke, 0.7); },
        function (m, q, k) { m.pose = 'joy'; m.sx = 1 + 0.12 * hump(q.poke, 0.4); m.rot = -0.12 * k; m.parts.wing = 0.8; },
        function (m, q, k) { m.pose = 'blink'; m.rot = 0.14 * sin(q.poke * 18) * k; m.parts.tail = 1.2 * sin(q.poke * 24); }],
    },
    hoshi: {
      up: function (m, q) { m.pose = 'up'; m.mid = true; m.rot = TAU * 2 * ease(q.ft / 1.2); },
      fall: function (m, q) { m.pose = 'fall'; m.mid = true; m.rot = 0.35 * sin(q.t * 4); },
      hover: function (m, q) { m.pose = 'float'; m.mid = true; m.rot = 0.16 * sin(q.t * 1.4); m.sx = m.sy = 1 + 0.05 * sin(q.t * 3.4) * q.think; },
      land: function (m, q, k) { m.mid = true; m.rot = TAU * 0.4 * k * k * sin(3 + q.land * 9); m.sx = 1 - 0.3 * abs(sin(q.land * 11)) * k; },
      think: function (m, q, k) { m.pose = 'think'; m.rot = 0.2 * sin(q.t * 1.8) * k; m.sx = m.sy = 1 + 0.035 * sin(q.t * 6) * k; },
      joy: function (m, q) { m.pose = 'joy'; m.mid = true; m.rot = TAU * 3 * smooth(q.joy / 1.25); m.y = 30 * hump(q.joy, 1.25); },
      poke: [function (m, q) { m.pose = 'joy'; m.mid = true; m.rot = TAU * smooth(q.poke / 0.7); m.y = 16 * hump(q.poke, 0.7); },
        function (m, q) { m.pose = 'joy'; m.sx = m.sy = 1 + 0.32 * hump(q.poke, 0.6); },
        function (m, q, k) { m.pose = 'blink'; m.rot = 0.3 * sin(q.poke * 26) * k; }],
    },
    hikouki: {
      up: function (m, q) {
        var a = smooth((q.ft - 0.12) / 0.72) * TAU;                                                 // 宙返り（輪の上を1周）
        m.mid = true; m.rot = -0.5 * ease(q.ft / 0.2) * (q.ft < 0.95 ? 1 : fade(q.ft - 0.95, 0.5)) - a; m.x = -34 * sin(a); m.y = 34 * (1 - cos(a));
      },
      fall: function (m, q) { var s = sin(q.t * 2.3); m.mid = true; m.rot = 0.2 + 0.12 * s; m.x = 20 * s; m.y = 6 * abs(s); m.sy = 0.72 + 0.28 * abs(cos(q.t * 2.3)); },
      hover: function (m, q) { m.mid = true; m.x = 26 * sin(q.t * 1.5); m.y = 9 * sin(q.t * 3); m.rot = -0.08 + 0.16 * cos(q.t * 1.5); m.sy = 0.7 + 0.3 * abs(cos(q.t * 1.5)); },
      land: function (m, q, k) { m.rot = -0.34 * k; m.x = -14 * k; m.y = 6 * k; },
      stand: function (m, q) { m.rot = -0.04 + 0.025 * sin(q.t * 2); },
      think: function (m, q, k) { m.y = 12 * k + 4 * sin(q.t * 2.6) * k; m.rot = 0.1 * sin(q.t * 1.9) * k; m.sy = 1 - 0.25 * abs(sin(q.t * 1.9)) * k; },
      joy: function (m, q) { var a = smooth(q.joy / 1.2) * TAU * 2; m.mid = true; m.rot = -a; m.x = -26 * sin(a); m.y = 26 * (1 - cos(a)); },
      poke: [function (m, q) { var a = smooth(q.poke / 0.8) * TAU; m.mid = true; m.rot = -a; m.x = -20 * sin(a); m.y = 20 * (1 - cos(a)); },
        function (m, q, k) { m.rot = 0.28 * sin(q.poke * 20) * k; m.y = 8 * hump(q.poke, 0.8); },
        function (m, q) { m.mid = true; m.sy = cos(TAU * smooth(q.poke / 0.8)); m.y = 14 * hump(q.poke, 0.8); }],
    },
    rocket: {
      up: function (m, q) { m.parts.legs = fade(q.ft, 0.18); m.parts.flame = 1.25 + 0.3 * sin(q.t * 33) + 0.12 * q.gear; m.x = 2.4 * sin(q.ft * 70) * fade(q.ft, 0.5); m.rot = 0.02 * sin(q.t * 6); m.sy = 1 + 0.08 * fade(q.ft, 0.35); },
      fall: function (m, q) { m.parts.legs = smooth(q.p * 3); m.parts.flame = 0.35 + 0.22 * sin(q.t * 26) + 0.3 * q.p; m.rot = 0.05 * sin(q.t * 3.2); m.x = 5 * sin(q.t * 3.2); },
      hover: function (m, q) { m.parts.legs = 0; m.parts.flame = 0.32 + 0.14 * sin(q.t * 18) + 0.2 * q.think; m.rot = 0.09 * sin(q.t * 1.3); m.y = 3 * sin(q.t * 2.6); },
      land: function (m, q, k) { m.parts.legs = 1; m.y = -3 * hump(q.land, 0.2); m.sy = 1 - 0.07 * hump(q.land, 0.22); m.parts.flame = 0.6 * fade(q.land, 0.2); m.rot = 0.03 * sin(q.land * 30) * k; },
      stand: function (m, q) { m.x = 2.2 * sin(q.t * 62) * q.typed; m.parts.flame = 0.6 * q.typed; },
      think: function (m, q, k) { m.parts.flame = (0.18 + 0.12 * sin(q.t * 14)) * k; m.y = 1.5 * abs(sin(q.t * 9)) * k; },
      joy: function (m, q, k) { m.parts.legs = 0; m.parts.flame = 1.1; m.sx = cos(TAU * 2 * smooth(q.joy / 1.2)); m.y = 40 * hump(q.joy, 1.2); m.rot = 0.12 * sin(q.joy * 10) * k; },
      poke: [function (m, q) { m.parts.legs = 1 - hump(q.poke, 0.8); m.parts.flame = 1.1 * hump(q.poke, 0.8); m.y = 26 * hump(q.poke, 0.8); },
        function (m, q, k) { m.x = 4 * sin(q.poke * 60) * k; m.parts.flame = 0.5 * k; },
        function (m, q) { m.sx = cos(TAU * smooth(q.poke / 0.8)); m.y = 12 * hump(q.poke, 0.8); }],
    },
    glider: {
      up: function (m, q) { var r = smooth(q.ft / 0.85); m.sx = cos(TAU * 1.5 * r) * (q.ft < 0.85 ? 1 : -1) || 0.02; if (q.ft >= 0.85) m.sx = 1; m.parts.sweep = 1 - smooth((q.ft - 0.8) / 0.4); m.parts.flame = 1.2 * fade(q.ft, 1.2) + 0.4; m.x = 8 * sin(q.ft * 9) * fade(q.ft, 0.9); },
      fall: function (m, q) { m.parts.sweep = 0; m.parts.flame = 0.3 + 0.1 * sin(q.t * 20); m.rot = 0.16 * sin(q.t * 2.2); m.x = 15 * sin(q.t * 2.2); m.sx = 1 - 0.12 * abs(sin(q.t * 2.2)); },
      hover: function (m, q) { m.parts.sweep = 0.12 + 0.12 * sin(q.t * 1.5); m.parts.flame = 0.35 + 0.15 * sin(q.t * 16) * q.think; m.rot = 0.1 * sin(q.t * 1.5); m.x = 8 * sin(q.t * 1.5); },
      land: function (m, q, k) { m.parts.sweep = 0.6 * smooth(q.land / 0.4); m.y = 9 * k; m.parts.flame = 0.5 * k; },
      stand: function (m, q) { m.parts.sweep = 0.6 - 0.25 * q.typed; m.parts.flame = 0.12 + 0.06 * sin(q.t * 5) + 0.5 * q.typed; },
      think: function (m, q, k) { m.parts.sweep = 0.6 - 0.4 * k * (0.5 + 0.5 * sin(q.t * 2.4)); m.y = 7 * k + 2.5 * sin(q.t * 2.4) * k; m.parts.flame = 0.25; },
      joy: function (m, q, k) { m.sx = cos(TAU * 3 * smooth(q.joy / 1.2)); m.parts.sweep = 0.5 + 0.5 * k; m.parts.flame = 1.2; m.y = 36 * hump(q.joy, 1.2); },
      poke: [function (m, q) { m.parts.sweep = 0.6 - 0.6 * hump(q.poke, 0.4) - 0.6 * hump(q.poke - 0.4, 0.4); m.y = 14 * hump(q.poke, 0.8); },
        function (m, q) { m.sx = cos(TAU * smooth(q.poke / 0.8)); m.parts.sweep = 0.9; },
        function (m, q, k) { m.rot = 0.2 * sin(q.poke * 18) * k; m.parts.flame = 0.7 * k; }],
    },
  };
  var LAND = 0.62, JOY = 1.25, POKE = 0.95;

  function of(id, q) {
    var c = M[id] || M.usagi, m = base(q), k;
    if (q.mode === 'end') { c.up(m, { t: q.t, ft: q.ft, p: q.p, gear: q.gear, typed: 0, think: 0 }); return m; }
    if (q.slip < 0.6) {                                  // ずり落ちた：あわてる（どの子も、落ちるときの しせいで じたばた）
      c.fall(m, { t: q.t * 1.6, p: 0.5, gear: 1, typed: 0, think: 0, ft: 0.5 });
      m.rot += 0.3 * sin(q.slip * 22) * (1 - q.slip / 0.6);
      return m;
    }
    if (q.poke < POKE && !(q.mode === 'up' && q.ft < 0.42)) { k = fade(q.poke, POKE); c.poke[q.pk % 3](m, q, k); return m; }
    if (q.mode === 'up') { c.up(m, q); return m; }
    if (q.mode === 'fall') { c.fall(m, q); return m; }
    if (q.joy < JOY) { k = fade(q.joy, JOY); c.joy(m, q, k); return m; }
    if (q.mode === 'hover') { c.hover(m, q); return m; }
    if (q.land < LAND) { if (c.stand) c.stand(m, q); c.land(m, q, fade(q.land, LAND)); return m; }
    if (c.stand) c.stand(m, q);
    if (q.think > 0.15) c.think(m, q, q.think);
    return m;
  }

  NB.Moves = { of: of, LAND: LAND, JOY: JOY, POKE: POKE, IDS: Object.keys(M) };
  if (typeof module !== 'undefined' && module.exports) module.exports = NB.Moves;
})();
