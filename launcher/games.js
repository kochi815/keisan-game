/*
 * ランチャーから見た2本のゲーム（ホームのカードの「つぎは ◯◯」・その日のできごと・見出し絵の中身）。読むだけで、ゲームの保存には書かない。
 *   KG.LauncherGames.next(id, profile, now)   つぎの めあて → { text（1行。まだ遊んでいない・分からないときは ''）,
 *       best（めあての相手が自己ベスト ＝ 数がもう書いてある）, tabi: null | { frac（0〜1）, pic(c, x, y, r) }（ほしのぼり：つぎの なかまが 遠い日に添える、たびの進み。
 *       pic は つぎの なかま（いなければ 月）の絵。名前は書かない）}
 *   KG.LauncherGames.facts(id, profile, now, base)   そのゲームで きょうあったこと → [{ k, … }]（大事な順。文は launcher/text.js の fact*）
 *       zuba   → 'kuni'（国をとった s）・'crown'（おうかん n こ）
 *       nobori → 'chara'（なかま s）・'beat'（m: bronze|silver, far）・'zoo'（ずかん s）・'con'（見つけた星座 s。often: true ＝ ほとんど毎回あるので、ほかの話と かわりばんこに）
 *   KG.LauncherGames.base(profile)            朝の控え（日付の無い数だけ：おうかんの数・たおした にげぶしょうの数）。facts・won の base にわたす
 *   KG.LauncherGames.won(profile, base)       きょう ズバッとで たおした にげぶしょうの数（結果の画面の「◯人 たおした」の合計）
 *   KG.LauncherGames.toku(grade)              ほしのぼりの とっくんの組 → [{ id（nobori/tune.js の id のまま）, name, skills }]。小5のホームと成長ノートの近道
 *   KG.LauncherGames.tokuOf(skill, grade)     その計算が入っている組の id（無ければ ''）
 *   KG.LauncherGames.renew(profile)           ゲームの版が上がって保存の形が変わったとき、ゲーム本体の直し（meta.js の load / open）を先に済ませる → 変わったら true。
 *       ランチャーがホームを開く前に呼ぶ（そのゲームを まだ開いていない間、ホームの高さだけ新しい物差し・ノートの高さは古い物差し になっていた）
 *   KG.LauncherGames.charaName(profile)       ほしのぼりで いっしょに飛んでいる子の名前（無ければ ''）
 *   KG.LauncherGames.day(profile, key)        その日の絵日記の材料（launcher/diary.js が1日1まいの記録にする）→ { z, b, ev } か、遊んでいなければ null
 *       z ＝ ズバッと { s: さいごの合戦の ばしょ（ステージの id）, k: 国の id, h: 主人公, w: 着がえ }／b ＝ ほしのぼり { z: 届いた空 0〜5, c: 飛んだ子, r: 道すじ（あれば） }
 *       ev ＝ その日のできごと [[種類, 名前の id]]：kuni 国をとった・chara なかま・zoo ずかん・con 星座・perfect ぜんぶ せいかい・clear できるように なった・medal メダル・nige にげた てきが なかまに
 *   KG.LauncherGames.friendPic(i)             ともだちの学年えらびの絵に出す子（はじめから えらべる子だけ）を描く関数 | null
 *   KG.LauncherGames.label(kind, id, grade)   ev の名前（「くさはら」「ペンギン」…）
 *   KG.LauncherGames.prepare()                見出し絵の部品を先に作っておく（1回だけ。ひまな間に呼ぶ）
 *   KG.LauncherGames.look(id, profile, on)    見出し絵に入れるもの。on ＝ 絵日記の1まい { w: その日の着がえ, h: その日の主人公 }（ズバッとだけ。省くと いまの着がえ）
 *       zuba   → { hero(c, x, y, k, かたむき), mob(c, x, y, k, かたむき), flags, gold }（いまの着がえの主人公・モクモクを描く関数。とった国の数 0〜8・そのうち 金の国の番号）
 *       nobori → { chara(c, x, y, k, かたむき), zone, news(c, x, y, r) | null }（えらんだキャラクターを描く関数。届いたことのある いちばん上の空 0〜5。
 *                 いちばん新しく会った なかま・ずかん・星座を、半径 r の丸の中に描く関数）
 *       x, y は足もと（news は まん中）、k は倍率
 *
 * ここで決めたこと:
 * - 地図の道順・ゾーンの境目・文言・主人公の絵は、ゲーム本体のファイル（DOM にさわらない tune.js / stages.js / meta.js / text.js と、
 *   絵の art.js / art-chars.js / artsky.js / artchara.js / art2.js）をそのまま使う。ランチャーに写しを持つと、ゲームを直したときに話や絵がずれるため。
 * - ゲームの meta.js は保存を開くときに古い形を直すので、写しをわたす（ランチャーが、ゲームの保存を書きかえない）。例外は renew だけ（版が上がったとき、ゲームを開いたのと同じ直しを1回）。
 * - ゲームのファイルが読めない・形が変わったときは、何も返さない（カードは、説明の文と背景だけの絵になる。ホームは止まらない）。
 * - ほしのぼりの めあては、1〜3回で届くものだけを出す（近い順：つぎの1回で なかまになる → もう少しの はじめての空 → もうすぐの なかま → あと1日で ふえる ずかん → つぎの相手）。
 *   なかままでの高さは 13〜17 回ぶん先の日が多く（5日目から）、15,322m が 14,800m に減っても近づいた気がしない。遠い日は細い棒で添えるだけにする。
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
  function prepare() { if (!artDone) { artDone = true; window.NB.Art.init('#ff5d6c'); } }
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
    return Math.max(50, a.length >= 3 ? a[a.length >> 1] : save.best * 0.65);
  }

  // ズバッとの主人公：ゲームの中で えらんだ子（profile.games.zuba.hero）。まだなら、あおい＝女の子・ゆき＝もう1つの絵（絵が まだ1つしか無い版では、同じ絵になる）
  function heroOf(profile, save) { return (save && typeof save.hero === 'string' && save.hero) || (profile.id === 'yuki' || profile.grade >= 5 ? 'boy' : 'girl'); }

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
        return { text: ZB.T('contNext', season + name), best: false, tabi: null };
      },
      base: function (save) { return { crown: sumOf(save.crown), nige: save.nigeWon | 0 }; },
      // 控えが無い・控えに この数が無い（古い形）ときは 0。朝は まだズバッとを遊んだことが無かった子の控えは 空（＝ぜんぶ きょうのぶん）
      won: function (save, base) { return !base || (base.crown != null && base.nige == null) ? 0 : Math.max(0, (save.nigeWon | 0) - (base.nige | 0)); },
      facts: function (save, grade, now, base) {
        var ZB = window.ZB, day = dayOf(now), out = [], id, n;
        ZB.Text.use(grade);
        for (id in save.took) if (save.took[id] > 1e12 && dayOf(save.took[id]) === day) out.push({ k: 'kuni', s: ZB.Text.kuniName(id), t: save.took[id] });
        out.sort(function (a, b) { return b.t - a.t; });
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
        return {
          id: who,
          flags: save ? ZB.Meta.kuniCount(save) : 0,
          gold: save ? safe(function () {                          // 3つとも おうかんの国（どの しゅうでも）
            return ZB.Stages.KUNI.map(function (k) { for (var L = 1; L <= (save.lap || 1); L++) if (ZB.Meta.kuni(save, k.id, L).gold) return true; return false; });
          }, []) : [],
          mob: function (c, x, y, k, rot, v) { c.save(); c.translate(x, y); c.rotate(rot || 0); A.put(c, A.mobs[(v || 0) % A.mobs.length], 0, 28 * k, k); c.restore(); },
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
      open: function (profile) { var p = copyOf(profile, 'nobori'); return p ? window.NB.Meta.open(p) : null; },
      next: function (save, grade, now) {
        if (!(save.flights > 0)) return null;
        var NB = window.NB, C = NB.Collect, tx = NB.Text.get(grade), list = NB.Meta.zones(save, grade).list, per = usual(save), day = dayOf(now), out = { text: '', best: false, tabi: null };
        var r = C.nearReward(save, grade), name = r.id ? tx.charas[r.id] : '';     // だれが なかまになるかは、ゲームの結果の画面と同じ名前で言う
        // たびの進み：前の ごほうび（さいごに なかまになった高さ）から、つぎの ごほうびまで。1つ前の ごほうびが無い・月に着いたあとは 0 から
        var t = C.tabi(save, grade), at = r.id || !t.lap ? t.total : t.into, from = 0;
        if (r.id || !t.lap) t.marks.forEach(function (m) { if (m.open && m.at <= at) from = Math.max(from, m.at); });
        var frac = Math.max(0, Math.min(1, (at - from) / Math.max(1, at - from + r.left)));
        // はじめての空まで：自己ベストを出した日と あくる日か、ふつうの回が その空の近くまで のびているときだけ。いつも言うと、一度だけ高く
        // とんだ子に「月まで あと 44m」が何日も出たまま止まる（その日の回で かなったのは 9〜24%。相手・ずかんは 53〜97%）
        var up = list[reached(save, list) + 1], hot = save.bestRun && save.bestRun.t > 0 && (dayOf(save.bestRun.t) === day || dayOf(save.bestRun.t) === dayOf(now - 86400000));
        var gap = up && up.from > save.best && (hot || up.from <= per * ZONE_REACH) ? up.from - save.best : Infinity;
        var zone = function () { return TX.t('nextZone', grade, { z: tx.zones[up.id], n: comma(gap) }); };
        var chara = function () { return TX.t(r.id ? 'nextChara' : 'nextMoon', grade, { c: name, n: comma(r.left) }); };
        // 1) つぎの1回で なかまになる
        if (r.id && r.left <= per) { out.text = chara(); return out; }
        // 2) もう少しで はじめて届く空
        if (gap <= save.best * 0.1) out.text = zone();
        // 3) もうすぐの なかま・たびの ゴール
        else if (r.left <= per * NEAR_PLAYS) { out.text = chara(); return out; }
        out.tabi = { frac: frac, pic: function (c, x, y, q) {
          var A = NB.Art;
          if (r.id) { if (!A.chara[r.id]) A.initChara('#ff5d6c'); inside(A.chara[r.id].poses.float)(c, x, y, q * 1.12); return; }
          c.fillStyle = '#fff3c4'; c.beginPath(); c.arc(x, y, q * 0.8, 0, 7); c.fill();
          c.fillStyle = 'rgba(214,190,130,.55)'; [[-0.25, -0.2, 0.17], [0.25, 0.1, 0.22], [-0.1, 0.38, 0.12]].forEach(function (k) { c.beginPath(); c.arc(x + k[0] * q, y + k[1] * q, k[2] * q, 0, 7); c.fill(); });
        } };
        if (out.text) return out;
        // 4) ずかん：あと1日 とどけば ふえる。きょう もう とどいた空なら、あした
        var zoo = C.zooList(save).filter(function (z) {
          var at2 = list.filter(function (q) { return q.id === z.zone; })[0];
          return !z.open && z.kind === 'days' && z.left === 1 && !!at2 && at2.from <= per;
        })[0], zd = zoo && save.zoneDays[zoo.zone];
        if (zoo) { out.text = TX.t(zd && zd.d === day ? 'nextZooTom' : 'nextZoo', grade, { z: tx.zones[zoo.zone] }); return out; }
        // 5) つぎの相手（ゲームの待機画面に出るのと同じ相手・同じ高さ。日ごとに変わる）→ きのうの相手に ぜんぶ勝ったあとは、はじめての空
        var opp = NB.Meta.opponent(save, now);
        if (opp && opp.alt > 0 && (!/^(last|usual)$/.test(opp.kind) || gap > save.best * 0.25)) { out.best = Math.round(opp.alt) >= Math.round(save.best); out.text = TX.t('nextRival', grade, { g: tx.ghostName(opp.kind, opp.far, opp.old), n: comma(opp.alt) }); }
        else out.text = gap <= save.best * 0.25 ? zone() : chara();
        return out;
      },
      base: function () { return {}; },
      facts: function (save, grade, now) {
        var NB = window.NB, tx = NB.Text.get(grade), day = dayOf(now), out = [], k, td = save.today;
        for (k in save.charas) if (save.charas[k] === day) out.push({ k: 'chara', s: tx.charas[k] });
        if (td && td.date === day && td.medals.length) {           // 勝った相手（いちばん上の段）。自己ベストの段は、ホームの金の札が言う
          k = td.medals.indexOf('silver') >= 0 ? 'silver' : td.medals.indexOf('bronze') >= 0 ? 'bronze' : '';
          if (k) out.push({ k: 'beat', m: k, far: !!save.day && dayOf(now - 86400000) !== save.day });
        }
        for (k in save.zoo) if (save.zoo[k] === day && tx.zoo[k]) out.push({ k: 'zoo', s: tx.zoo[k] });
        var con = Object.keys(save.stars || {}).filter(function (id) { return save.stars[id].d === day && starOf(id); }).pop();
        if (con) out.push({ k: 'con', s: grade >= 5 ? starOf(con).kanji : starOf(con).kana, often: true });
        return out;
      },
      look: function (save, profile) {
        // えらんだキャラクター（まだなら、ゲームと同じ はじめの1人。nobori/main.js）
        var NB = window.NB, A = NB.Art, id = save && NB.Collect.charaOpen(save, save.chara) ? save.chara : profile.grade >= 4 ? 'hoshi' : 'usagi';
        if (!A.chara[id]) A.initChara('#ff5d6c');
        var a = A.chara[id];
        return {
          zone: save && save.best > 0 ? reached(save, NB.Meta.zones(save, profile.grade).list) : 0,
          news: save ? safe(function () { return newest(save, id); }, null) : null,
          chara: function (c, x, y, k, rot) {
            var sc = A.spr.scarf, up = a.poses.up;
            c.save(); c.translate(x, y); c.rotate(rot || 0); c.scale(k, k);
            if (a.ear) a.earAt.forEach(function (e, i) {
              c.save(); c.translate(e[0] - a.ax, e[1] - a.ay); c.rotate(i ? 0.17 : -0.17);
              c.drawImage(a.ear, -a.ear.w / 2, -a.ear.h * 0.9, a.ear.w, a.ear.h); c.restore();
            });
            c.drawImage(up, -a.ax, -a.ay, up.w, up.h);
            if (!a.noScarf && !a.tilt) c.drawImage(sc, a.neck[0] - a.ax - sc.w / 2, a.neck[1] - a.ay - sc.h / 2, sc.w, sc.h);
            c.restore();
          }
        };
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
      (save.nakama || []).filter(function (x) { return x && x.t > 1e12 && dayOf(x.t) === key; }).slice(0, 1).forEach(function () { add('nige'); });
    });
    if (br.length) safe(function () {
      var NB = window.NB, save = GAMES.nobori.open(profile), top = 0, last = br[br.length - 1], id, zone;
      br.forEach(function (s) { top = Math.max(top, +s.score || 0); });
      zone = br.reduce(function (a, s) { return typeof s.zone === 'number' ? Math.max(a, s.zone) : a; }, -1);
      if (zone < 0) zone = top > 0 ? NB.Meta.zoneOf(NB.Meta.zones(save, profile.grade).list, top) : 0;
      out.b = { z: Math.max(0, Math.min(5, zone | 0)), c: String(last.chara || (NB.Collect.charaOpen(save, save.chara) ? save.chara : profile.grade >= 4 ? 'hoshi' : 'usagi')) };
      // とんだ道すじ：遊んだ記録に way があれば それ。無ければ、きょうのぶんだけ、さいごに とんだ道の控えから
      if (typeof last.way === 'string' && last.way) out.b.r = last.way;
      else if (key === dayOf(Date.now()) && save.way && Array.isArray(save.way.last) && typeof save.way.last[save.way.last.length - 1] === 'string') out.b.r = save.way.last[save.way.last.length - 1];
      for (id in save.charas) if (save.charas[id] === key) { add('chara', id); out.b.c = id; }
      for (id in save.zoo) if (save.zoo[id] === key) add('zoo', id);
      Object.keys(save.stars || {}).filter(function (k) { return save.stars[k] && save.stars[k].d === key && starOf(k); }).slice(-1).forEach(function (k) { add('con', k); });
    });
    if (runs.some(function (s) { return (!s.mode || s.mode === 'toku') && s.n >= 10 && s.ok === s.n; })) add('perfect');
    return out;
  }
  function label(kind, id, grade) {
    return safe(function () {
      var NB = window.NB, tx = NB.Text.get(grade);
      if (kind === 'kuni') { window.ZB.Text.use(grade); return window.ZB.Text.kuniName(id); }
      if (kind === 'chara') return tx.charas[id];
      if (kind === 'zoo') return tx.zoo[id];
      if (kind === 'place') return tx.places[id[0]][id[1]];            // 道すじと段 → 「わたあめの くも」
      if (kind === 'zone') return tx.zones[['town', 'cloud', 'sunset', 'stars', 'aurora', 'moon'][id]];
      if (kind === 'con') return grade >= 5 ? starOf(id).kanji : starOf(id).kana;
      return '';
    }, '');
  }

  // ------------------------------------------------------------ とっくんの組（ほしのぼりの本物の一覧から。id が変わっても近道が切れない）
  function toku(grade) {
    return safe(function () {
      var NB = window.NB, g5 = grade >= 5, tx = NB.Text.get(grade).toku || {}, list = g5 ? NB.Tune.TOKU.g5 : NB.Tune.TOKU.g2;
      return list.map(function (g) {
        // 名前は ホームの近道の言葉で（中の計算から見分ける）。ゲームの名前より短い
        var k = g.skills.indexOf('pi_mul') >= 0 ? 'pi' : g.skills.indexOf('frac_add_diff') >= 0 ? 'frac' : g.skills.indexOf('percent') >= 0 ? 'ratio' : g.skills.indexOf('inverse') >= 0 ? 'rev' : g.skills.indexOf('trick_25') >= 0 ? 'trick' : '';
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

  function open(id, profile, fn, def) { return safe(function () { var s = GAMES[id].open(profile); return s ? fn(GAMES[id], s) : def; }, def); }
  KG.LauncherGames = {
    next: function (id, profile, now) { return open(id, profile, function (g, s) { return g.next(s, profile.grade, now || Date.now()); }, null) || { text: '', best: false, tabi: null }; },
    won: function (profile, base) { return open('zuba', profile, function (g, s) { return g.won(s, base && base.zuba); }, 0); },
    facts: function (id, profile, now, base) { return open(id, profile, function (g, s) { return g.facts(s, profile.grade, now || Date.now(), base && base[id]); }, []); },
    base: function (profile) { var o = {}; Object.keys(GAMES).forEach(function (id) { o[id] = open(id, profile, function (g, s) { return g.base(s); }, {}); }); return o; },
    toku: toku, tokuOf: tokuOf, label: label,
    friendPic: function (i) { return safe(function () { var pic = KG.LauncherScenes.chara(['usagi', 'neko', 'hikouki'][i]); return pic && inside(pic); }, null); },
    renew: function (profile) {
      var done = false;
      Object.keys(GAMES).forEach(function (id) { safe(function () {
        var g = profile.games[id], c = GAMES[id].open(profile);     // 写しを開いてみて、版の数が変わるときだけ
        if (c && c.v !== g.v) { if (id === 'zuba') window.ZB.Meta.load(profile); else window.NB.Meta.open(profile); done = true; }
      }); });
      return done;
    },
    day: function (profile, key) { return safe(function () { return dayPage(profile, key); }, null); },
    charaName: function (profile) { return safe(function () { var s = GAMES.nobori.open(profile), id = s && window.NB.Collect.charaOpen(s, s.chara) ? s.chara : profile.grade >= 4 ? 'hoshi' : 'usagi'; return window.NB.Text.get(profile.grade).charas[id]; }, ''); },
    inside: inside, constellation: function (id) { return safe(function () { return constellation(starOf(id)); }, null); },
    prepare: function () { safe(prepare); },
    look: function (id, profile, on) { var g = GAMES[id]; return safe(function () { return g.look(g.open(profile), profile, on); }, null); }
  };
})();
