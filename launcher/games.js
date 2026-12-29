/*
 * ランチャーから見た2本のゲーム（ホームのカードの「つぎは ◯◯」・その日のできごと・見出し絵の中身）。読むだけで、ゲームの保存には書かない。
 *   KG.LauncherGames.next(id, profile, now)   つぎの めあて → { text（1行。まだ遊んでいない・分からないときは ''）,
 *       tabi: null | { frac（0〜1）, pic(c, x, y, r) | null }（text と 同じ めあての 進みの棒。右はしに、その めあての絵。棒が無い めあてのときは null）}
 *   KG.LauncherGames.facts(id, profile, now, base)   そのゲームで きょうあったこと → [{ k, … }]（大事な順。文は launcher/text.js の fact*）
 *       zuba   → 'tsuyo'（強敵に勝った s）・'kuni'（国をとった s）・'crown'（おうかん n こ）
 *       nobori → 'chara'（なかま s）・'deco'（もらった かざり s）・'beat'（m: bronze|silver, far）・'zoo'（ずかん s）・'con'（見つけた星座 s。often: true ＝ ほとんど毎回あるので、ほかの話と かわりばんこに）
 *   KG.LauncherGames.base(profile)            朝の控え（日付の無い数だけ：おうかんの数・たおした にげぶしょうの数）。facts・won の base にわたす
 *   KG.LauncherGames.won(profile, base)       きょう ズバッとで たおした にげぶしょうの数（結果の画面の「◯人 たおした」の合計）
 *   KG.LauncherGames.foe(profile)             さいごに負けた強敵（games.zuba.strongLast ＝ { id: 国, left: のこりの体力, at }）→ { id, name（「かみなり大王」）, left, at（負けた時刻）, frac（のこりの割合 0〜1）, draw(c, x, y, k) } か null。勝つと消える。地図の2択も同じ数を読む
 *   KG.LauncherGames.near(profile)            タイムアタックの いちばん惜しい種目（NB.Drill.near。無ければ null）→ { id, name, best（ms）, left（ms）, medal }
 *   KG.LauncherGames.toku(grade)              特訓の組 → [{ id, name, skills }]（id と中身は KG.Learn.TOKU。無ければ nobori/tune.js の一覧）。小5のホームと成長ノートの近道
 *   KG.LauncherGames.tokuOf(skill, grade)     その計算が入っている組の id（無ければ ''）
 *   KG.LauncherGames.renew(profile)           ゲームの版が上がって保存の形が変わったとき、ゲーム本体の直し（meta.js の load / open）を先に済ませる → 変わったら true。
 *       ランチャーがホームを開く前に呼ぶ（そのゲームを まだ開いていない間、ホームの高さだけ新しい物差し・ノートの高さは古い物差し になっていた）
 *   KG.LauncherGames.flyer(profile)           ほしのぼりで いっしょに飛んでいる子の id（まだ えらんでいなければ、ゲームが先に出しておく子）
 *   KG.LauncherGames.charaName(profile)       ほしのぼりで いっしょに飛んでいる子の名前（無ければ ''）
 *   KG.LauncherGames.day(profile, key)        その日の絵日記の材料（launcher/diary.js が1日1まいの記録にする）→ { z, b, ev } か、遊んでいなければ null
 *       z ＝ ズバッと { s: さいごの合戦の ばしょ（ステージの id）, k: 国の id, h: 主人公, w: 着がえ, l: 1 ＝ その日は1回も取れなかった }／b ＝ ほしのぼり { z: 届いた空 0〜9（6 からは 月の先）, c: 飛んだ子, r: 道すじ（あれば）, d: つけていた かざり（あれば） }
 *       ev ＝ その日のできごと [[種類, 名前の id]]：kuni 国をとった・tsuyo 強敵に勝った・chara なかま・deco かざりを もらった・zoo ずかん・con 星座・clear できるように なった・medal メダル・nige にげた てきが なかまに・
 *             nao なおしを ぜんぶ した・perfect [種類, 全問正解だった回の数, その日の回の数]（回の話として書く。1回あっただけの日に「もんだいは ぜんぶ せいかい！」と うそを書いていた）
 *   KG.LauncherGames.friendPic(i)             ともだちの学年えらびの絵に出す子（はじめから えらべる子だけ）を描く関数 | null
 *   KG.LauncherGames.label(kind, id, grade)   ev の名前（「くさはら」「ペンギン」…）
 *   KG.LauncherGames.zukan(profile, learn)    成長ノートの「自分の図鑑」の中身 → { kuni, mate, zoo, item }。どれも [{ id, name, on（もう持っている）, strong（強敵に勝った国）, draw(c, w, h) }]（遊んでいないゲームの分は、ぜんぶ on: false）
 *   KG.LauncherGames.prepare()                見出し絵の部品を先に作っておく（1回だけ。ひまな間に呼ぶ）
 *   KG.LauncherGames.look(id, profile, on)    見出し絵に入れるもの。on ＝ 絵日記の1まい { w: その日の着がえ, h: その日の主人公 }（ズバッと）／{ d: その日の かざり }（ほしのぼり）。省くと いまのもの
 *       どちらも tall() ＝ 足もとから いちばん上（ぼうし・かぶりものの先）までの高さ（倍率1）
 *       zuba   → { hero(c, x, y, k, かたむき), pet(c, x, y, k) | null（相棒）, mob(c, x, y, k, かたむき), flags, gold, strong }（いまの着がえの主人公・モクモクを描く関数。とった国の数 0〜8・そのうち 金の国の番号・強敵に勝った国の数）
 *       nobori → { chara(c, x, y, k, かたむき), zone, news(c, x, y, r) | null }（えらんだキャラクターを描く関数。届いたことのある いちばん上の空 0〜5。
 *                 いちばん新しく会った なかま・ずかん・星座を、半径 r の丸の中に描く関数）
 *       x, y は足もと（news は まん中）、k は倍率
 *
 * ここで決めたこと:
 * - 地図の道順・ゾーンの境目・文言・主人公の絵は、ゲーム本体のファイル（DOM にさわらない tune.js / stages.js / meta.js / text.js と、
 *   絵の art.js / art-chars.js / artsky.js / artchara.js / art2.js）をそのまま使う。ランチャーに写しを持つと、ゲームを直したときに話や絵がずれるため。
 * - ゲームの meta.js は保存を開くときに古い形を直すので、写しをわたす（ランチャーが、ゲームの保存を書きかえない）。例外は renew だけ（版が上がったとき、ゲームを開いたのと同じ直しを1回）。
 * - ゲームのファイルが読めない・形が変わったときは、何も返さない（カードは、説明の文と背景だけの絵になる。ホームは止まらない）。
 * - ほしのぼりの めあては、行き先か もらえるもので言う（近い順：つぎの1回で なかまになる → つぎの1回で もらえる かざり → もう少しの はじめての空 → もうすぐの なかま → あと2〜3回の かざり → つぎに とぶ所）。
 *   「さっきの じぶん 642mを こえよう」は言わない：届かなかった回のたびに めあてが 694 → 642 → 602m と さがっていき、「れんしゅうしたのに ひくくなる」と言われた。高さの話は、
 *   新記録の札（day.js の new・near）だけがする。だから めあては下がらない。
 * - 棒は、すぐ上の文と 同じ めあての進みだけ（「宇宙まで あと 41m」の下に、なかままでの 19% の棒が出ていた）。同じ話の棒が作れない めあてには、棒を付けない。
 */
(function () {
  'use strict';
  var KG = window.KG, TX = KG.LauncherText;

  function safe(fn, def) { try { var v = fn(); return v == null ? def : v; } catch (e) { return def; } }
  function comma(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  // ゲームの保存だけを写した、仮のプロフィール。まだ遊んでいなければ null
  function copyOf(profile, id) {
    var g = profile && profile.games && profile.games[id];
    if (!g || typeof g !== 'object') return null;
    var p = { id: profile.id, grade: profile.grade, games: {} };
    p.games[id] = JSON.parse(JSON.stringify(g));
    return p;
  }

  // ほしのぼりで、届いたことのある いちばん上の空（0〜5）。空の境目は その子の力に合わせて動くので、自己ベストの高さだけで決めると、
  // きょう オーロラに届いた子に「オーロラまで あと 96m」と言ってしまう。ゲームの控え（zoneDays ＝ 届いた日の数）を先に見る
  function reached(save, list) {
    var k = window.NB.Meta.zoneOf(list, save.best), days = save.zoneDays || {};
    list.forEach(function (z, i) { if (i > k && days[z.id] && days[z.id].n > 0) k = i; });
    return k;
  }

  // 見出し絵の丸い しるし：いちばん新しく会ったもの（同じ日なら、なかまになった子 → ずかん → 見つけた星座）を描く関数。まだ1つも無ければ null
  var artDone = false;
  // 図鑑の絵は、雲・星などの部品から作られる（1回だけ・80ms ほど）。名前を押した瞬間に重ならないように、「だれが あそぶ？」の間に済ませる（launcher.js）
  function prepare() { if (!artDone) { artDone = true; window.NB.Art.init(ink || INK.guest); } }
  // ほしのぼりの子のマフラー・ロケットの色は、人の色（nobori/main.js の COLORS と同じ）。人が替わったら、その色で描き直す（絵は使うときに1まいずつ作られる）
  var INK = { aoi: '#ff6b9a', yuki: '#ffc93c', guest: '#7be08a' }, ink = '';
  function dye(profile) { var c = INK[profile.id] || INK.guest; if (c !== ink) { ink = c; safe(function () { window.NB.Art.initChara(c); }); } }
  function newest(save, me) {
    var NB = window.NB, A = NB.Art, day = '', best = null;
    function see(d, make) { if (typeof d === 'string' && d > day) { day = d; best = make; } }
    Object.keys(save.charas || {}).forEach(function (k) { if (k !== me && A.chara[k]) see(save.charas[k], function () { return inside(A.chara[k].poses.float); }); });
    NB.Collect.ZOO.slice().reverse().forEach(function (e) { see(save.zoo[e.id], function () {
      return function (c, x, y, r) {                               // 描くときに用意する（ホームが出るのを待たせない）
        prepare();
        var zone = e.zone || ['town', 'cloud', 'sunset', 'stars', 'aurora', 'moon'][e.tier];
        if (zone === 'sunset') ground(c, x, y, r, '#ff9a7c', '#ffe6b4'); else if (zone !== 'town' && zone !== 'cloud') ground(c, x, y, r, '#141d58', '#3c4cab');     // 地は、会った空の色（図鑑の画面と同じ）
        if (A.zoo[e.id]) inside(A.zoo[e.id])(c, x, y, r);
      };
    }); });
    Object.keys(save.stars || {}).reverse().forEach(function (id) { see(save.stars[id].d, function () { return constellation(starOf(id)); }); });
    return best && best();
  }
  function ground(c, x, y, r, top, low) { var g = c.createLinearGradient(0, y - r, 0, y + r); g.addColorStop(0, top); g.addColorStop(1, low); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
  // 半径 r の丸に入る大きさで描く
  function inside(pic) {
    var w = pic.w || pic.width, h = pic.h || pic.height;
    return function (c, x, y, r) { var s = 1.72 * r / Math.max(w, h); c.drawImage(pic, x - w * s / 2, y - h * s / 2, w * s, h * s); };
  }
  // 足もとから、絵のいちばん上までの高さ（倍率1で draw(g, x, 足もとの y) と描いたとき）。ぼうし・かぶりものの先が 見出し絵のふちで切れないように、大きさや場所を決めるのに使う
  function topOf(draw, big) {
    var W = big ? 520 : 320, F = big ? 560 : 340, cv = document.createElement('canvas'), g, d, i;
    cv.width = W; cv.height = F; g = cv.getContext('2d'); draw(g, W / 2, F);
    d = g.getImageData(0, 0, W, F).data;
    for (i = 3; i < d.length; i += 4) if (d[i] > 30) return F - Math.floor(i / (W * 4));
    return 0;
  }
  // 星座：夜の色の上に、線と星（形は nobori/stars.js の本物の並び）
  function starOf(id) { var S = window.NB.Stars; return S && S.get(id); }
  function constellation(q) {
    return q && function (c, x, y, r) {
      var s = 1.42 * r;
      function P(i) { return [x + q.pts[i].x * s, y + q.pts[i].y * s]; }
      ground(c, x, y, r, '#141d58', '#2a3886');
      c.strokeStyle = 'rgba(170,205,255,.9)'; c.lineWidth = r * 0.05; c.lineCap = 'round';
      c.beginPath(); q.edges.forEach(function (e) { var a = P(e[0]), b = P(e[1]); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }); c.stroke();
      q.pts.forEach(function (_, i) { var a = P(i); KG.LauncherArt.star(c, a[0], a[1], r * 0.105, '#fff0a8', 0); });
    };
  }

  var ZONE_REACH = 1.2;                  // 「◯◯まで あと ◯m」を出すのは、ふつうの回の高さが、その空の高さの この割合に入る所まで のびているとき
  var NEAR_PLAYS = 3;                    // 「あと ◯m」で出すのは、この回数ぶんまで
  function dayOf(ms) { return KG.Growth.util.dayKey(ms); }
  function sumOf(map) { var n = 0, k; for (k in map || {}) n += map[k] | 0; return n; }
  // ふつうの回の高さ（さいきんの回の まん中。無ければ自己ベストの 65%）
  function usual(save) {
    var a = (save.hist && save.hist.length ? save.hist : save.refSamples || []).slice().sort(function (x, y) { return x - y; });
    return Math.max(50, a.length >= 3 ? a[a.length >> 1] : (save.best > 0 ? save.best : save.jikuBest || 0) * 0.65);
  }

  // 強敵（profile.games.zuba.strong ＝ { 国: { win: 時刻, best } }）に その日はじめて勝った国・その日にもらった かざり（profile.games.nobori.deco ＝ { own: { id: 時刻 }, on: { neck, head, tail } }）
  function strongDays(save, key) { return Object.keys((save && save.strong) || {}).filter(function (k) { var x = save.strong[k]; return x && x.win > 1e12 && dayOf(x.win) === key; }); }
  function decoDays(save, key) { var own = (save && save.deco && save.deco.own) || {}; return Object.keys(own).filter(function (id) { return own[id] > 1e12 && dayOf(own[id]) === key; }).sort(function (a, b) { return own[a] - own[b]; }); }
  // 小5の乗り物（ロケット・紙ひこうき）は、同じ id でも名前と見た目が変わる（NB.Deco.name(id, chara, grade)）。chara ＝ いっしょに とぶ子
  function decoName(id, grade, chara) {
    return safe(function () {
      var D = window.NB.Deco, tx = window.NB.Text.get(grade), e = (D.LIST || []).filter(function (x) { return x.id === id; })[0], n;
      if (typeof D.name === 'function') return D.name.length >= 3 ? D.name(id, chara || rider || '', grade) : D.name(id, grade);
      if (tx.deco && typeof tx.deco[id] === 'string') return tx.deco[id];
      n = e && e.name;
      return Array.isArray(n) ? n[grade >= 5 ? 1 : 0] : n && typeof n === 'object' ? n[grade >= 5 ? 'g5' : 'g2'] : n || '';
    }, '');
  }
  // かざりを描く。絵は nobori/artdeco.js の NB.Deco（無ければ・描けなければ、だまって描かない）。
  // 呼び方：NB.Deco.draw(c, chara, on, { x, y, k, layer })。(x, y) ＝ キャラの足もと（nobori/artchara.js の ax・ay の点。c の単位は poses.up と同じ）、layer ＝ 'back'（体の うしろ）| 'front'（体の まえ）。
  // 1まいの絵（シール・図鑑）は NB.Deco.icon(id, 大きさ, chara)（{ w, h } の付いた Canvas か Image）
  function decoDraw(c, chara, on, x, y, layer) {
    if (!on || typeof on !== 'object') return;
    safe(function () { c.save(); try { window.NB.Deco.draw(c, chara, on, { x: x, y: y, k: 1, layer: layer }); } finally { c.restore(); } });
  }
  function decoPic(id, chara) { return safe(function () { var D = window.NB.Deco; return D.icon ? D.icon(id, undefined, chara || rider || undefined) : null; }, null); }
  var rider = '';                        // いま見ている人の、いっしょに とぶ子（nobori の open で控える）
  function wornOf(save) { var on = save && save.deco && save.deco.on; return on && typeof on === 'object' ? on : null; }

  // ズバッとの主人公：ゲームの中で えらんだ子（profile.games.zuba.hero）。まだなら、あおい＝女の子・ゆき＝もう1つの絵（絵が まだ1つしか無い版では、同じ絵になる）
  function heroOf(profile, save) { return (save && typeof save.hero === 'string' && save.hero) || (profile.id === 'yuki' || profile.grade >= 5 ? 'boy' : 'girl'); }

  // ほしのぼりで とぶ子：えらんだ子。まだなら、ゲームが先に出しておく子と同じ（nobori/main.js・frame.js）
  // さいごに遊んだ回で、写した問題が半分をこえたか（2本のゲームと同じ条件）。つぎの かざりの数え方が進んでいない間は「じぶんで とくと もらえる！」と言う
  function copied(profile, save) {
    var h = save && (save.hold != null ? save.hold : save.deco && save.deco.hold), a, x;
    if (h != null) return h === true || h > 0;                        // ゲームが控えを持っていれば、それが正
    a = ((profile && profile.sessions) || []).filter(function (s) { return s && s.game === 'nobori' && typeof s.copy === 'number' && s.mode !== 'honban' && s.mode !== 'drill'; }); x = a[a.length - 1];
    return !!x && x.n > 0 && x.copy * 2 > x.n;
  }
  function flyer(save, grade) { var C = window.NB.Collect; return save && C.charaOpen(save, save.chara) ? save.chara : C.starters(grade)[0]; }

  // ちび竜の火（zuba/art.js の build が作る部品。ランチャーは build を呼ばないので、無ければ同じ形で作る。無いと ちび竜の絵が まるごと抜けた）
  function flame(A) {
    if (!A.flameR) A.flameR = A.tools.sprite(48, 64, 24, 62, function (g) {
      [[1, '#ff6a3c'], [0.58, '#ffd24a']].forEach(function (q) { var k = q[0]; g.fillStyle = q[1]; g.beginPath(); g.moveTo(24, 62); g.bezierCurveTo(24 - 22 * k, 62 - 6 * k, 24 - 17 * k, 62 - 30 * k, 24 - 2 * k, 62 - 58 * k); g.bezierCurveTo(24 + 4 * k, 62 - 42 * k, 24 + 20 * k, 62 - 32 * k, 24 + 17 * k, 62 - 14 * k); g.quadraticCurveTo(24 + 14 * k, 62, 24, 62); g.fill(); });
    });
  }

  var GAMES = {
    zuba: {
      open: function (profile) { var p = copyOf(profile, 'zuba'); return p ? window.ZB.Meta.load(p) : null; },
      // 2しゅうめ からは、季節の名前を付ける（「さくらの くさはら・一の とりで」。はじめの日と同じ文にもどらないように）
      next: function (save, grade) {
        var ZB = window.ZB, st, name, season;
        if (!(save.battles > 0)) return null;
        ZB.Text.use(grade);
        st = ZB.Meta.next(save);
        name = ZB.Text.stageName(st);
        season = st && st.season ? ZB.T('seasonOf_' + st.season) : '';
        return { text: ZB.T('contNext', season + name), tabi: null };
      },
      base: function (save) { return { crown: sumOf(save.crown), nige: save.nigeWon | 0 }; },
      // 控えが無い・控えに この数が無い（古い形）ときは 0。朝は まだズバッとを遊んだことが無かった子の控えは 空（＝ぜんぶ きょうのぶん）
      won: function (save, base) { return !base || (base.crown != null && base.nige == null) ? 0 : Math.max(0, (save.nigeWon | 0) - (base.nige | 0)); },
      facts: function (save, grade, now, base) {
        var ZB = window.ZB, day = dayOf(now), out = [], id, n;
        ZB.Text.use(grade);
        for (id in save.took) if (save.took[id] > 1e12 && dayOf(save.took[id]) === day) out.push({ k: 'kuni', s: ZB.Text.kuniName(id), t: save.took[id] });
        out.sort(function (a, b) { return b.t - a.t; });
        strongDays(save, day).forEach(function (k) { out.unshift({ k: 'tsuyo', s: ZB.Text.kuniName(k) }); });
        n = base ? sumOf(save.crown) - (base.crown | 0) : 0;
        if (n > 0) out.push({ k: 'crown', n: n });
        return out;
      },
      look: function (save, profile, on) {                         // on ＝ その日の着がえと主人公（絵日記の前の日。{ w, h }）
        var ZB = window.ZB, A = ZB.Art, wear = on && on.w && typeof on.w === 'object' ? on.w : save ? ZB.Meta.wear(save) : ZB.Wear.first, who = (on && on.h) || heroOf(profile, save);
        var col = ZB.Colors[profile.id] || ZB.Colors.guest, scarf = ZB.Wear.s[wear.s] || col.scarf;
        A.setMobs('kusa');
        A.buildChars();
        A.buildHero(col, scarf, wear, who);
        var tall = 0;
        return {
          id: who, tall: function () { return tall || (tall = safe(function () { return topOf(function (g, x, y) { A.put(g, A.hero, x, y, 1); }, true); }, 0) || 160); },
          strong: save && save.strong ? Object.keys(save.strong).filter(function (k) { return save.strong[k] && save.strong[k].win; }).length : 0,
          flags: save ? ZB.Meta.kuniCount(save) : 0,
          gold: save ? safe(function () {                          // 3つとも おうかんの国（どの しゅうでも）
            return ZB.Stages.KUNI.map(function (k) { for (var L = 1; L <= (save.lap || 1); L++) if (ZB.Meta.kuni(save, k.id, L).gold) return true; return false; });
          }, []) : [],
          mob: function (c, x, y, k, rot, v) { c.save(); c.translate(x, y); c.rotate(rot || 0); A.put(c, A.mobs[(v || 0) % A.mobs.length], 0, 28 * k, k); c.restore(); },
          // 相棒（つけていれば）。x, y は足もと。空中を ついてくる子は 少し上に
          pet: wear.p && wear.p !== 'none' ? function (c, x, y, k) { safe(function () { flame(A); A.petTo(c, wear.p, true, x, y - (A.petFly && A.petFly[wear.p] ? 20 * k : 0), k); }); } : null,
          // 合戦の絵と同じ重ね順：マフラー → 体 → そで → 武器（zuba/render.js の drawHero）
          hero: function (c, x, y, k, ang) {
            var pts = [], i, hx = x + A.heroHand.x * k, hy = y + A.heroHand.y * k;
            for (i = 0; i < 9; i++) pts.push({ x: x + (A.heroNeck.x + i * 9.5) * k, y: y + (A.heroNeck.y - i * 1.6 + Math.sin(i * 0.85) * 6) * k });
            c.lineCap = c.lineJoin = 'round';
            A.ribbon(c, pts, k, scarf);
            A.put(c, A.hero, x, y, k);
            A.sleeve(c, x + A.heroShoulder.x * k, y + A.heroShoulder.y * k, hx + Math.cos(ang) * 40 * k, hy + Math.sin(ang) * 40 * k, k, col);
            c.save(); c.translate(hx, hy); c.rotate(ang); A.put(c, A.brush, 0, 0, k); c.restore();
          }
        };
      }
    },
    nobori: {
      open: function (profile) { dye(profile); rider = ''; var p = copyOf(profile, 'nobori'), g = p ? window.NB.Meta.open(p) : null; rider = safe(function () { return flyer(g, profile.grade); }, ''); return g; },
      next: function (save, grade, now, profile) {
        if (!(save.flights > 0) && !(save.jikuN > 0) && !decoAll(save).length) return null;     // jikuN ＝ じっくり（時計なし）だけで遊んでいる子。かざりは、特訓だけの子も もらえる
        var NB = window.NB, C = NB.Collect, tx = NB.Text.get(grade), per = usual(save), day = dayOf(now), out = { text: '', tabi: null };
        // 棒の右はしの絵：つぎの なかま（いなければ 月）
        function pic(id) { return function (c, x, y, q) {
          var A = NB.Art;
          if (id) { inside(A.chara[id].poses.float)(c, x, y, q * 1.12); return; }
          c.fillStyle = '#fff3c4'; c.beginPath(); c.arc(x, y, q * 0.8, 0, 7); c.fill();
          c.fillStyle = 'rgba(214,190,130,.55)'; [[-0.25, -0.2, 0.17], [0.25, 0.1, 0.22], [-0.1, 0.38, 0.12]].forEach(function (k) { c.beginPath(); c.arc(x + k[0] * q, y + k[1] * q, k[2] * q, 0, 7); c.fill(); });
        }; }
        function say(key, vars, frac, art) { out.text = TX.t(key, grade, vars); if (frac != null) out.tabi = { frac: Math.max(0, Math.min(1, frac)), pic: art || null }; return out; }

        // つぎの なかま（いなければ たびの ゴール）：前の ごほうびから どこまで来たか
        var r = safe(function () { return C.nearReward(save, grade); }, null), name = r && r.id ? tx.charas[r.id] : '', plays = r ? Math.max(1, Math.ceil(r.left / per)) : 99, walked = null;
        if (r) walked = safe(function () {
          var t = C.tabi(save, grade), at = r.id || !t.lap ? t.total : t.into, from = 0;
          if (r.id || !t.lap) t.marks.forEach(function (m) { if (m.open && m.at <= at) from = Math.max(from, m.at); });
          return (at - from) / Math.max(1, at - from + r.left);
        }, null);
        function chara(far) { return say(far ? r.id ? 'nextCharaFar' : 'nextMoonFar' : r.id ? 'nextChara' : 'nextMoon', { c: name, n: far ? plays : comma(r.left) }, walked, pic(r.id)); }
        var deco = safe(function () { var d = NB.Deco.next(save, grade); return d && d.name && d.left > 0 ? d : null; }, null);
        // はじめての空：自己ベストを出した日と あくる日か、ふつうの回が その空の近くまで のびているときだけ（一度だけ高く とんだ子に、同じ文が何日も止まって出ないように）
        var gap = safe(function () {
          var list = NB.Meta.zones(save, grade).list, up = list[reached(save, list) + 1], hot = save.bestRun && save.bestRun.t > 0 && (dayOf(save.bestRun.t) === day || dayOf(save.bestRun.t) === dayOf(now - 86400000));
          return up && up.from > save.best && up.from - save.best <= save.best * 0.1 && (hot || up.from <= per * ZONE_REACH) ? { id: up.id, m: up.from - save.best, frac: save.best / up.from } : null;
        }, null);
        var way = safe(function () { return tx.ways[NB.Ways.next(save, grade, now)]; }, '');

        if (r && r.id && plays <= 1) return chara();
        // 答えを写してばかりだった子に「つぎの1回で もらえる」と言わない（写した問題が半分をこえた回は、数え方が進まない。ゲームの結果の画面と同じ決まり）
        if (deco && deco.left <= 1) return copied(profile, save) ? say('nextDecoFix', { s: deco.name }) : say('nextDeco1', { s: deco.name });
        if (gap) return say('nextZone', { z: tx.zones[gap.id], n: comma(gap.m) }, gap.frac);
        if (r && plays <= NEAR_PLAYS) return chara();
        if (deco && deco.left <= NEAR_PLAYS) return say('nextDeco', { s: deco.name, n: deco.left });
        if (way) return say('nextWay', { w: way });
        return r ? chara(true) : out;
      },
      base: function () { return {}; },
      facts: function (save, grade, now) {
        var NB = window.NB, tx = NB.Text.get(grade), day = dayOf(now), out = [], k, td = save.today;
        for (k in save.charas) if (save.charas[k] === day) out.push({ k: 'chara', s: tx.charas[k] });
        decoDays(save, day).slice(-1).forEach(function (id) { var n = decoName(id, grade); if (n) out.push({ k: 'deco', s: n }); });
        if (td && td.date === day && td.medals.length) {           // 勝った相手（いちばん上の段）。自己ベストの段は、ホームの金の札が言う
          k = td.medals.indexOf('silver') >= 0 ? 'silver' : td.medals.indexOf('bronze') >= 0 ? 'bronze' : '';
          if (k) out.push({ k: 'beat', m: k, far: !!save.day && dayOf(now - 86400000) !== save.day });
        }
        for (k in save.zoo) if (save.zoo[k] === day && tx.zoo[k]) out.push({ k: 'zoo', s: tx.zoo[k] });
        var con = Object.keys(save.stars || {}).filter(function (id) { return save.stars[id].d === day && starOf(id); }).pop();
        if (con) out.push({ k: 'con', s: grade >= 5 ? starOf(con).kanji : starOf(con).kana, often: true });
        return out;
      },
      look: function (save, profile, dayOn) {
        // えらんだキャラクター（まだなら、ゲームと同じ はじめの1人。nobori/main.js）
        var NB = window.NB, A = NB.Art, id = flyer(save, profile.grade);
        var a = A.chara[id], on = dayOn ? dayOn.d : wornOf(save), tall = 0;
        return {
          tall: function () { return tall || (tall = safe(function () { return topOf(function (g, x, y) { paint(g, x, y, 1, 0); }); }, 0) || 150); },
          zone: save && save.best > 0 ? reached(save, NB.Meta.zones(save, profile.grade).list) : 0,
          news: save ? safe(function () { return newest(save, id); }, null) : null,
          chara: paint
        };
        function paint(c, x, y, k, rot) {
          var sc = A.spr.scarf, up = a.poses.up;
          c.save(); c.translate(x, y); c.rotate(rot || 0); c.scale(k, k);
          decoDraw(c, id, on, 0, 0, 'back');
          if (a.ear) a.earAt.forEach(function (e, i) {
            c.save(); c.translate(e[0] - a.ax, e[1] - a.ay); c.rotate(i ? 0.17 : -0.17);
            c.drawImage(a.ear, -a.ear.w / 2, -a.ear.h * 0.9, a.ear.w, a.ear.h); c.restore();
          });
          c.drawImage(up, -a.ax, -a.ay, up.w, up.h);
          if (!a.noScarf && !a.tilt && !(on && on.neck)) c.drawImage(sc, a.neck[0] - a.ax - sc.w / 2, a.neck[1] - a.ay - sc.h / 2, sc.w, sc.h);
          decoDraw(c, id, on, 0, 0, 'front');
          c.restore();
        }
      }
    }
  };

  // ------------------------------------------------------------ 絵日記の材料（その日に あったこと）
  // 日付のある記録だけを使う：遊んだ記録（sessions）・国をとった時刻・なかま／ずかん／星座の日付・こくふくの日付・タイムアタックの記録。
  // 前の日のぶんも作れるので、この しくみの前から遊んでいる子にも、はじめから何枚も にっきがある
  function dayPage(profile, key) {
    var runs = (Array.isArray(profile.sessions) ? profile.sessions : []).filter(function (s) { return s && s.t > 0 && dayOf(s.t) === key; });
    if (!runs.length) return null;
    var out = { ev: [] }, zr = runs.filter(function (s) { return s.game === 'zuba' && s.mode !== 'drill'; }), br = runs.filter(function (s) { return s.game === 'nobori' && s.mode !== 'drill'; });
    function add(k, id) { out.ev.push(id == null ? [k] : [k, id]); }
    if (zr.length) safe(function () {
      var ZB = window.ZB, save = GAMES.zuba.open(profile), last = zr[zr.length - 1], best = zr.slice().sort(function (a, b) { return (b.score | 0) - (a.score | 0); })[0], st = ZB.Stages.get(String((last.stage && last.stage.id) || last.stage || best.stage || '')), id;
      out.z = { s: st ? st.id : '', k: st ? st.kuni : 'kusa', h: String(last.hero || heroOf(profile, save)), w: ZB.Meta.wear(save) };
      for (id in save.took) if (save.took[id] > 1e12 && dayOf(save.took[id]) === key) { add('kuni', id); out.z.k = id; out.z.s = (ZB.Stages.get(id + '3') || { id: out.z.s }).id; }
      strongDays(save, key).forEach(function (k) { add('tsuyo', k); });
      if (zr.every(function (s) { return s.lost; })) out.z.l = 1;       // 1回も取れなかった日
      (save.nakama || []).filter(function (x) { return x && x.t > 1e12 && dayOf(x.t) === key; }).slice(0, 1).forEach(function () { add('nige'); });
    });
    if (br.length) safe(function () {
      var NB = window.NB, save = GAMES.nobori.open(profile), top = 0, last = br[br.length - 1], id, zone;
      br.forEach(function (s) { top = Math.max(top, +s.score || 0); });
      zone = br.reduce(function (a, s) { return Math.max(a, tierOf(s.zone)); }, -1);
      if (zone < 0) zone = top > 0 ? NB.Meta.zoneOf(NB.Meta.zones(save, profile.grade).list, top) : 0;
      out.b = { z: Math.max(0, Math.min(9, zone | 0)), c: String(last.chara || flyer(save, profile.grade)) };
      // とんだ道すじ：遊んだ記録に way があれば それ。無ければ、きょうのぶんだけ、さいごに とんだ道の控えから
      if (typeof last.way === 'string' && last.way) out.b.r = last.way;
      else if (key === dayOf(Date.now()) && save.way && Array.isArray(save.way.last) && typeof save.way.last[save.way.last.length - 1] === 'string') out.b.r = save.way.last[save.way.last.length - 1];
      if (!out.b.r) out.b.z = Math.min(5, out.b.z);                   // 月の先（6〜9）の景色は、道すじが分からないと描けない
      // かざり：その日の控えに あれば それ。無ければ、きょうのぶんだけ、いま つけているもの
      var worn = last.deco && typeof last.deco === 'object' ? last.deco.on || last.deco : key === dayOf(Date.now()) ? wornOf(save) : null;
      if (worn) out.b.d = JSON.parse(JSON.stringify(worn));
      for (id in save.charas) if (save.charas[id] === key) { add('chara', id); out.b.c = id; }
      decoDays(save, key).forEach(function (d) { add('deco', d); });
      for (id in save.zoo) if (save.zoo[id] === key) add('zoo', id);
      Object.keys(save.stars || {}).filter(function (k) { return save.stars[k] && save.stars[k].d === key && starOf(k); }).slice(-1).forEach(function (k) { add('con', k); });
    });
    if (runs.some(function (s) { return s.nao === true; })) add('nao');
    var full = runs.filter(function (s) { return s.n > 0 && s.mode !== 'drill' && s.mode !== 'half'; }), all = full.filter(function (s) { return s.n >= 10 && !KG.Growth.missed(s); }).length;
    if (all) out.ev.push(['perfect', all, full.length]);
    return out;
  }
  // 着いた空：0〜9 の数か、段の名前（nobori の zoneId）
  function tierOf(z) { return typeof z === 'number' ? z : typeof z === 'string' ? ['town', 'cloud', 'sunset', 'stars', 'aurora', 'moon'].indexOf(z) : -1; }
  function label(kind, id, grade) {
    return safe(function () {
      var NB = window.NB, tx = NB.Text.get(grade);
      if (kind === 'kuni') { window.ZB.Text.use(grade); return window.ZB.Text.kuniName(id); }
      if (kind === 'chara') return tx.charas[id];
      if (kind === 'deco') return decoName(id, grade);
      if (kind === 'tsuyo') { window.ZB.Text.use(grade); return window.ZB.Text.kuniName(id); }
      if (kind === 'zoo') return tx.zoo[id];
      if (kind === 'place') return tx.place(id[0], id[1]);              // 道すじと段（6〜9 ＝ 月の先）→ 「わたあめの くも」「土星の わ」
      if (kind === 'zone') return tx.zones[['town', 'cloud', 'sunset', 'stars', 'aurora', 'moon'][id]];
      if (kind === 'con') return grade >= 5 ? starOf(id).kanji : starOf(id).kana;
      return '';
    }, '');
  }

  // ------------------------------------------------------------ 自分の図鑑（成長ノートの1ページ目）
  var SHADE = '#c9c3b4';
  // 絵を影にして描く（まだ持っていないもの）
  function shadow(c, w, h, draw) {
    var cv = document.createElement('canvas'), k = Math.min(window.devicePixelRatio || 1, 2), g;
    cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k); g = cv.getContext('2d'); g.scale(k, k);
    draw(g, w, h); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = SHADE; g.fillRect(0, 0, cv.width, cv.height);
    c.drawImage(cv, 0, 0, w, h);
  }
  function fitPic(c, w, h, pic, m) { var pw = pic.w || pic.width, ph = pic.h || pic.height, s = (m || 0.94) * Math.min(w / pw, h / ph); c.drawImage(pic, (w - pw * s) / 2, (h - ph * s) / 2, pw * s, ph * s); }
  function zukan(profile, learn) {
    var grade = profile.grade, out = { kuni: [], mate: [], zoo: [], item: [] };
    function add(list, id, name, on, draw, more) {
      var e = { id: id, name: name, on: !!on, draw: function (c, w, h) { safe(function () { if (on) draw(c, w, h); else shadow(c, w, h, draw); }); } }, k;
      for (k in more) e[k] = more[k];
      list.push(e);
    }
    safe(function () {
      var ZB = window.ZB, A = ZB.Art, save = GAMES.zuba.open(profile) || { took: {}, own: {}, strong: {}, foe: {}, nakama: [], star3: {}, lap: 1 }, col = ZB.Colors[profile.id] || ZB.Colors.guest, sum = null, mates, big = [], small = [];
      ZB.Text.use(grade);
      ZB.Stages.KUNI.forEach(function (k) {
        var st = !!(save.strong && save.strong[k.id] && save.strong[k.id].win);
        var on = save.took[k.id] > 0 || save.lap > 1;
        add(out.kuni, k.id, ZB.Text.kuniName(k.id), true, function (c, w, h) {
          fitPic(c, w, h, KG.LauncherScenes.badge(k.id, st), 0.92);
          if (!on) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(222,216,200,.86)'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over'; }      // まだの国：しるしが うすく見える（丸い影だけだと、どれも同じ）
        }, { strong: st, on: on });
      });
      // なかま：助けに来る12人（★がふえると 姿が育つ）
      if (learn) { try { sum = KG.Learn.summary(learn, Date.now()); } catch (e) { sum = null; } }
      mates = {}; ZB.Meta.friends(save).forEach(function (id) { mates[id] = 1; });
      safe(function () { ZB.Foes.list.forEach(function (id) {
        var stage = safe(function () { return ZB.Meta.friendStage(save, id, sum); }, 0) | 0;      // zuba/zukan.js の stage と同じ（集計を1回で済ませる）
        add(out.mate, id, ZB.Text.foe(id), mates[id], function (c, w, h) { A.foeTo(c, id, 'joy', w / 2, h * 0.95, Math.min(w / 216, h / 236), null, stage); });
      }); });
      // もらった物：形の変わるもの（服・かぶりもの・武器・相棒）→ 小さい品と色（おび・くつ・髪の色・マフラー・斬撃）。はじめから持っているものは入れない
      Object.keys(save.own || {}).forEach(function (key) {
        var k = key.split(':')[0], id = key.split(':')[1];
        if (!id || !/^[whcpstokr]$/.test(k)) return;
        (/^[whcp]$/.test(k) ? big : small).push([key, k, id]);
      });
      big.concat(small).forEach(function (q) {
        add(out.item, q[0], ZB.Text.wearName(q[1], q[2]) || '', true, function (c, w, h) {
          flame(A);
          var p = A.prizeIcon(q[1], q[2], col), s = 0.92 * Math.min(w / p.w, h / p.h);
          c.drawImage(p.c || p, (w - p.w * s) / 2, (h - p.h * s) / 2, p.w * s, p.h * s);
        });
      });
    });
    safe(function () {
      var NB = window.NB, A = NB.Art, save = GAMES.nobori.open(profile) || { charas: {}, zoo: {}, total: 0 }, tx = NB.Text.get(grade), first = [];
      safe(function () {
        var base = NB.Collect.starters ? NB.Collect.charaList({ charas: {}, total: 0, ref: 0, tabiGoal: 0 }, grade).filter(function (q) { return q.open; }).map(function (q) { return q.id; }) : [];
        first = NB.Collect.charaList(save, grade).filter(function (q) { return base.indexOf(q.id) < 0; });      // はじめから えらべる子は「仲間になった」に数えない
        first.forEach(function (q) { add(out.mate, q.id, tx.charas[q.id], q.open, function (c, w, h) { var pic = KG.LauncherScenes.chara(q.id); if (pic) fitPic(c, w, h, pic, 1.06); }); });
      });
      NB.Collect.ZOO.forEach(function (e) {
        add(out.zoo, e.id, tx.zoo[e.id], save.zoo[e.id], function (c, w, h) {
          prepare();
          var pic = A.zoo[e.id], r = Math.min(w, h) / 2;
          c.save(); c.beginPath(); c.arc(w / 2, h / 2, r, 0, 7); c.clip();
          if (save.zoo[e.id]) { ground(c, w / 2, h / 2, r, e.tier < 2 ? '#7cc0ff' : e.tier < 3 ? '#ff9a7c' : '#141d58', e.tier < 2 ? '#dff2ff' : e.tier < 3 ? '#ffe6b4' : '#3c4cab'); }
          if (pic) inside(pic)(c, w / 2, h / 2, r);
          c.restore();
        });
      });
      var on = flyer(save, grade);
      decoAll(save).forEach(function (id) { add(out.item, 'd:' + id, decoName(id, grade), true, function (c, w, h) { var p = decoPic(id, on); if (p) fitPic(c, w, h, p); }); });
    });
    return out;
  }
  function decoAll(save) { return Object.keys((save && save.deco && save.deco.own) || {}); }

  // ------------------------------------------------------------ とっくんの組（ほしのぼりの本物の一覧から。id が変わっても近道が切れない）
  function toku(grade) {
    return safe(function () {
      var NB = window.NB, g5 = grade >= 5, tx = NB.Text.get(grade).toku || {}, all = KG.Learn.TOKU && KG.Learn.TOKU[g5 ? 'g5' : 'g2'];
      var list = all ? Object.keys(all).map(function (id) { return { id: id, skills: all[id] }; }) : g5 ? NB.Tune.TOKU.g5 : NB.Tune.TOKU.g2;
      return list.map(function (g) {
        // 名前は ホームの近道の言葉で（中の計算から見分ける）。ゲームの名前より短い
        var k = g.skills.indexOf('pi_mul') >= 0 ? 'pi' : g.skills.indexOf('frac_add_diff') >= 0 ? 'frac' : g.skills.indexOf('percent') >= 0 ? 'ratio' : g.skills.indexOf('inverse') >= 0 ? 'rev' : g.skills.indexOf('trick_dist') >= 0 || g.skills.indexOf('trick_25') >= 0 ? 'trick' : g.skills.indexOf('dec_div') >= 0 || g.skills.indexOf('dec_mul') >= 0 ? 'dec' : '';
        return { id: g.id, name: k ? TX.t('toku.' + k, grade) : String(tx[g.id] || ''), skills: g.skills.slice() };
      }).filter(function (g) { return g.name; });
    }, []);
  }
  // 一覧に無くても、同じ仲間の組へ（「約分（かんたん）」→ 分数の組）
  function tokuOf(skill, grade) {
    var list = toku(grade);
    function find(id) { return list.filter(function (x) { return x.skills.indexOf(id) >= 0; })[0]; }
    var g = find(skill) || (/^(frac_|reduce_easy)/.test(skill) ? find('frac_add_diff') : null);
    return g ? g.id : '';
  }

  // ------------------------------------------------------------ 強敵の「あと◯」・タイムアタックの「あと◯秒」（どちらも、無ければ だまって出さない）
  function foe(profile) {
    return safe(function () {
      var ZB = window.ZB, raw = profile.games.zuba.strongLast, save = GAMES.zuba.open(profile), q, hp, name;
      if (!raw || !(raw.left > 0) || !ZB.Stages.kuni(raw.id)) return null;
      ZB.Text.use(profile.grade);
      name = ZB.Text.lordName(raw.id); q = save.strong && save.strong[raw.id]; hp = q && q.best > 0 ? q.best + raw.left : raw.left * 3;
      return { id: raw.id, name: name, left: Math.round(raw.left), at: raw.at > 0 ? raw.at : 0, frac: Math.max(0.03, Math.min(0.9, raw.left / hp)), draw: function (c, x, y, k) { safe(function () { ZB.Art.bossTo(c, 'gen', 'lord_' + raw.id, x, y, k); }); } };
    }, null);
  }
  function near(profile) {
    return safe(function () {
      var n = window.NB.Drill.near(profile), k;
      if (!n || !(n.left > 0) || !(n.best > 0) || !n.name || !n.medal) return null;
      k = n.best < 600 ? 1000 : 1;                                   // 秒で来ても ms にそろえる
      return { id: n.id, name: TX.tidy(n.name, profile.grade).replace(/（.*$/, ''), best: n.best * k, left: n.left * k, medal: n.medal };
    }, null);
  }

  function open(id, profile, fn, def) { return safe(function () { var s = GAMES[id].open(profile); return s ? fn(GAMES[id], s) : def; }, def); }
  KG.LauncherGames = {
    next: function (id, profile, now) { return open(id, profile, function (g, s) { return g.next(s, profile.grade, now || Date.now(), profile); }, null) || { text: '', tabi: null }; },
    won: function (profile, base) { return open('zuba', profile, function (g, s) { return g.won(s, base && base.zuba); }, 0); },
    facts: function (id, profile, now, base) { return open(id, profile, function (g, s) { return g.facts(s, profile.grade, now || Date.now(), base && base[id]); }, []); },
    base: function (profile) { var o = {}; Object.keys(GAMES).forEach(function (id) { o[id] = open(id, profile, function (g, s) { return g.base(s); }, {}); }); return o; },
    foe: foe, near: near, toku: toku, tokuOf: tokuOf, label: label, deco: decoDraw, decoPic: decoPic, decoName: decoName,
    friendPic: function (i) { return safe(function () { var pic = KG.LauncherScenes.chara(['usagi', 'neko', 'hikouki'][i]); return pic && inside(pic); }, null); },
    renew: function (profile) {
      var done = false;
      Object.keys(GAMES).forEach(function (id) { safe(function () {
        var g = profile.games[id], c = GAMES[id].open(profile);     // 写しを開いてみて、版の数が変わるときだけ
        if (c && c.v !== g.v) { if (id === 'zuba') window.ZB.Meta.load(profile); else window.NB.Meta.open(profile); done = true; }
      }); });
      return done;
    },
    zukan: function (profile, learn) { return zukan(profile, learn || profile.learn); },
    day: function (profile, key) { return safe(function () { return dayPage(profile, key); }, null); },
    flyer: function (profile) { return safe(function () { return flyer(GAMES.nobori.open(profile), profile.grade); }, 'usagi'); },
    charaName: function (profile) { return safe(function () { return window.NB.Text.get(profile.grade).charas[flyer(GAMES.nobori.open(profile), profile.grade)]; }, ''); },
    inside: inside, constellation: function (id) { return safe(function () { return constellation(starOf(id)); }, null); },
    prepare: function () { safe(prepare); },
    look: function (id, profile, on) { var g = GAMES[id]; return safe(function () { return g.look(g.open(profile), profile, on); }, null); }
  };
})();
