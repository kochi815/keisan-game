/*
 * ランチャーから見た2本のゲーム（ホームのカードの「つぎは ◯◯」と、見出し絵の中身）。読むだけで、ゲームの保存には書かない。
 *   KG.LauncherGames.next(id, profile)   つぎの めあて（1行。まだ遊んでいない・分からないときは ''）
 *   KG.LauncherGames.look(id, profile)   見出し絵に入れるもの
 *       zuba   → { hero(c, x, y, k, かたむき), mob(c, x, y, k, かたむき), flags }（いまの着がえの主人公・モクモクを描く関数。とった国の数 0〜8）
 *       nobori → { chara(c, x, y, k, かたむき), zone }（えらんだキャラクターを描く関数。届いたことのある いちばん上の空 0〜5）
 *       x, y は足もと、k は倍率
 *
 * ここで決めたこと:
 * - 地図の道順・ゾーンの境目・文言・主人公の絵は、ゲーム本体のファイル（DOM にさわらない tune.js / stages.js / meta.js / text.js と、
 *   絵の art.js / art-chars.js / artchara.js）をそのまま使う。ランチャーに写しを持つと、ゲームを直したときに話や絵がずれるため。
 * - ゲームの meta.js は保存を開くときに古い形を直すので、必ず写しをわたす（ランチャーが、ゲームの保存を書きかえない）。
 * - ゲームのファイルが読めない・形が変わったときは、何も返さない（カードは、説明の文と背景だけの絵になる。ホームは止まらない）。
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

  var GAMES = {
    zuba: {
      open: function (profile) { var p = copyOf(profile, 'zuba'); return p ? window.ZB.Meta.load(p) : null; },
      next: function (save, grade) {
        if (!(save.battles > 0)) return '';
        window.ZB.Text.use(grade);
        return window.ZB.T('contNext', window.ZB.Text.stageName(window.ZB.Meta.next(save)));
      },
      look: function (save, profile) {
        var ZB = window.ZB, A = ZB.Art, wear = save ? ZB.Meta.wear(save) : ZB.Wear.first;
        var col = ZB.Colors[profile.id] || ZB.Colors.guest, scarf = ZB.Wear.s[wear.s] || col.scarf;
        A.setMobs('kusa');
        A.buildChars();
        A.buildHero(col, scarf, wear);
        return {
          flags: save ? ZB.Meta.kuniCount(save) : 0,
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
      // はじめて届く空が近ければ それを、遠ければ、とぶたびに進む「つきまでの たび」（つぎの なかま → たびの ゴール）を出す
      next: function (save, grade) {
        var NB = window.NB;
        if (!(save.flights > 0)) return '';
        var list = NB.Meta.zones(save, grade).list, up = list[reached(save, list) + 1];
        if (up && up.from > save.best && up.from - save.best <= save.best * 0.25) return TX.t('nextZone', grade, { z: NB.Text.get(grade).zones[up.id], n: comma(up.from - save.best) });
        var r = NB.Collect.nearReward(save, grade);                  // だれが なかまになるかは、ゲームの結果の画面と同じ名前で言う
        return r.id ? TX.t('nextChara', grade, { c: NB.Text.get(grade).charas[r.id], n: comma(r.left) }) : TX.t('nextMoon', grade, { n: comma(r.left) });
      },
      look: function (save, profile) {
        // えらんだキャラクター（まだなら、ゲームと同じ はじめの1人。nobori/main.js）
        var NB = window.NB, A = NB.Art, id = save && NB.Collect.charaOpen(save, save.chara) ? save.chara : profile.grade >= 4 ? 'hoshi' : 'usagi';
        if (!A.chara[id]) A.initChara('#ff5d6c');
        var a = A.chara[id];
        return {
          zone: save && save.best > 0 ? reached(save, NB.Meta.zones(save, profile.grade).list) : 0,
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

  KG.LauncherGames = {
    next: function (id, profile) { var g = GAMES[id]; return safe(function () { var s = g.open(profile); return s ? g.next(s, profile.grade) : ''; }, ''); },
    look: function (id, profile) { var g = GAMES[id]; return safe(function () { return g.look(g.open(profile), profile); }, null); }
  };
})();
