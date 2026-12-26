/*
 * ほしのぼり — 毎フレームの進行（時計・ラストスパート・延長フライト・ながれ星モードの燃料・止まると減速・固まったときの助け・
 * ゴースト・飛ぶ／着地・カメラ・ゾーン）と、1プレイの終わり（保存 → 結果 → 次の回の用意）、一時停止。
 * 1問ごとの処理は game.js（NB.Game._ で中身を分け合う）。
 */
(function () {
  'use strict';
  var NB = (globalThis.NB = globalThis.NB || {});
  var KG = globalThis.KG;
  var I = NB.Game._, S = I.S, clamp = I.clamp, ev = I.ev;
  var T, L, tx, Sfx, Fx, UI, P, M;

  I.init = function (o) {
    T = o.T; L = o.L; tx = o.tx; Sfx = o.Sfx; Fx = o.Fx; UI = o.UI; P = o.P; M = o.M;
    P.onPause(onPause);
    P.onResume(onResume);
  };

  // ------------------------------------------------------------------ 終わり → 結果

  function endPlay(now, why) {
    var st = S.stats, prof = S.profile;
    var overN = S.over ? S.over.n : 0;
    // 延長フライトを終わらせたミス：まちがえた問題として記録する（取り消すと、まちがいが復習に入らない）。時間は記録に使わない
    var missed = why === 'miss' && S.item && S.judge && S.judge.misses > 0;
    if (missed) L.report(prof.learn, S.item.p, { ms: now - S.shownAt, misses: S.judge.misses, wrong: S.judge.wrong, revealed: false, noTime: true, now: Date.now() });
    // 出したが使わなかった問題を取り消す（連鎖の残りと、答えずに終わった1問。8 問とびきったときは残りなし）
    S.flow.end(why === 'max' || missed ? null : S.item);
    S.item = null;
    S.judge = null;
    S.over = null;
    UI.clearProblem();
    UI.setGrace(null);
    UI.setOver(false);
    I.setScene('result');
    S.ending = T.LAST_JUMP_MS;
    S.slow = 0.38;
    // ラストジャンプ：いちばん気持ちいい所で終わる
    S.camK = 3;
    I.launch(null, { big: true });
    Sfx.lastJump();
    UI.lastJump(why === 'max' ? tx.overMax : tx.lastJump);
    ev('finisher', { why: why });

    var alt = Math.round(S.alt), med = I.median(st.times), wallMs = now - st.wallStart;
    S.series.push(alt);
    var run = { alt: alt, series: S.series.slice(0, T.SERIES_MAX), t: Date.now() };
    var entry = { t: run.t, game: 'nobori', n: st.n, ok: st.ok, avgMs: med ? Math.round(med) : null, score: alt, sec: Math.round(wallMs / 1000) };
    var meta = null, zonesNow = S.zones;

    // 保存（ゴースト・自己ベスト・基準高度・メダル。学習の記録は答えるたびに profile.learn へ入っている）
    try {
      L.endSession(prof.learn, Date.now());
      S.sessionOpen = false;
      var apply = function (pr) {
        var g = M.open(pr), r = M.finish(g, pr.grade, run, S.ghost, Date.now());
        KG.Store.logSession(pr, entry);
        S.save = g;
        return r;
      };
      meta = apply(prof);
      if (KG.Store.save(prof) === false && KG.Store.lastError && KG.Store.lastError.message === 'stale') {
        // ほかのタブが同じ人のデータを書きかえていた：読み直して、この回の結果だけ足す
        var fresh = KG.Store.load(prof.id, { fresh: true });
        if (fresh) { S.profile = fresh; meta = apply(fresh); KG.Store.save(fresh); if (NB.onProfile) NB.onProfile(fresh); }
      }
    } catch (e) { console.warn('ほしのぼり: 保存に失敗', e); }
    meta = meta || { best: 0, newBest: false, first: false, ghost: null, medal: null, subbed: false, refSet: false, rankUp: null, zone: S.zoneIdx, nextZone: null };

    // きょうのメダルの段（取ったもの＋これからいどめるもの）
    var medalsToday = S.save.today ? S.save.today.medals.slice() : [], open = M.rungs(S.save).map(function (g) { return g.kind; });
    var rungs = M.RUNGS.filter(function (k) { return medalsToday.indexOf(k) >= 0 || open.indexOf(k) >= 0; });
    S.result = {
      alt: alt, n: st.n, ok: st.ok, miss: st.miss, medMs: med, sec: entry.sec, why: why, overN: overN,
      grew: st.grew, air: st.air, gear5Sec: st.gear5Ms / 1000, maxGear: st.maxGear, fevers: st.fevers,
      polished: st.polished, clouded: st.clouded, cleared: st.cleared,
      best: meta.best, newBest: meta.newBest, first: meta.first, ghost: meta.ghost, medal: meta.medal,
      rankUp: meta.rankUp, refSet: meta.refSet, rank: S.save.rank, medalsToday: medalsToday, rungs: rungs,
      zone: zonesNow.list[meta.zone].id, nextZone: meta.nextZone,
      collect: meta.collect || null,      // 図鑑に増えた・なかまになった・月に着いた（collect.js）
    };
    ev('result', { n: st.n, ok: st.ok, miss: st.miss, score: alt, alt: alt, avgMs: med, sec: entry.sec, air: st.air,
      gear5Sec: Math.round(st.gear5Ms / 100) / 10, gear3At: st.gear3At, gear5At: st.gear5At, maxGear: st.maxGear, fevers: st.fevers,
      wallMs: Math.round(wallMs), stoppedMs: Math.round(st.stoppedMs), overN: overN, why: why,
      ghost: meta.ghost ? { kind: meta.ghost.kind, win: meta.ghost.win, alt: meta.ghost.alt } : null, medal: meta.medal,
      zone: S.result.zone, newBest: meta.newBest, rankUp: !!meta.rankUp, refSet: meta.refSet, ref: S.save.ref, rank: S.save.rank,
      polished: st.polished, clouded: st.clouded, cleared: st.cleared,
      zoo: meta.collect ? meta.collect.zoo : [], charas: meta.collect ? meta.collect.charas : [], moon: meta.collect ? meta.collect.moon : 0, total: S.save.total });
    if (meta.medal) ev('medal', { kind: meta.medal });
    if (meta.rankUp) ev('rankup', { rank: meta.rankUp.rank, ref: meta.rankUp.ref, before: meta.rankUp.before });
    Sfx.calm();
  }
  I.endPlay = endPlay;

  // 「あと少し」を1行だけ（いちばん近いもの）。無理にほめない：とどいた事実か、次の目標までの距離だけを言う
  function nearest(r) {
    var cands = [];
    // 相手に負けた回は、すぐ上の行が「◯◯まで あと Nm」と言っている。同じことを2行に書かない（ここは じこベスト か 次の空）
    if (r.best > r.alt) cands.push({ d: r.best - r.alt + 1, text: tx.nearBest(r.best - r.alt + 1) });
    if (r.nextZone && r.nextZone.from > r.alt) cands.push({ d: r.nextZone.from - r.alt, text: tx.nearZone(r.nextZone.from - r.alt, tx.zones[r.nextZone.id]) });
    cands.sort(function (a, b) { return a.d - b.d; });
    return cands.length ? cands[0].text : '';
  }

  // ラストジャンプが終わったら、結果と「次の回の1問目」を出す
  function showResult(now) {
    S.slow = 1;
    var r = S.result;
    r.near = nearest(r);
    UI.showResult(r);
    Sfx.result(r.ghost ? r.ghost.win : true, r.medal);
    // そらランクが上がった瞬間のお祝い／図鑑に増えた・なかまになった・月に着いた知らせ（どれも入力は止めない）
    if (r.rankUp) { UI.celebrate(r.rankUp); Sfx.rankUp(); ev('celebrate', { rank: r.rankUp.rank }); }
    var note = UI.toast(r);
    if (note) { Sfx.unlock2(note); ev('toast', { kind: note }); }
    S.guardUntil = now + T.RESULT_GUARD_MS;
    // 結果のあいだは雲の上で待つ（高度はそのまま見せておく）。次の回の相手もここで決まり、「きょうの やること」が作りなおされる
    I.prepare(now);
  }

  // ------------------------------------------------------------------ 毎フレーム

  function update(dt, now) {
    var dms = dt * 1000, c = S.ch, i;
    S.gt += dms;
    var fdt = dt * S.slow;        // 飛び方・エフェクトの時間（スローモーション）

    if (S.scene === 'play' && S.item) {
      var it = S.item, j = S.judge, st = S.stats;
      // ---- 時計（ふみきり星の間は止まる）
      if (!S.clockStopped) {
        var before = S.clockMs;
        S.clockMs += dms;
        if (Math.floor(S.clockMs / 1000) > Math.floor(before / 1000)) S.series.push(Math.round(S.alt));
        if (S.phase === 'main' && S.clockMs >= (T.PLAY_SEC - T.SPURT_SEC) * 1000) {
          S.phase = 'spurt';
          Sfx.spurt();
          UI.banner(tx.spurt, 'spurt');
          ev('rush', { phase: 'spurt' });
        }
        if (S.phase !== 'over' && S.clockMs >= T.PLAY_SEC * 1000) {
          S.phase = 'over';
          // 時間切れの瞬間に出ていた問題は、重い手でも途中で切らない（目安 × 1.3 までは待つ）
          var g0 = Math.max(I.graceFor(it, 0), Math.min(T.OVER_CARRY_CAP_MS, it.par.T * T.OVER_CARRY) - (now - S.shownAt));
          S.over = { n: 0, total: g0, left: g0 };
          Sfx.overtime();
          UI.setOver(true);
          Fx.wave('255,170,120');
          ev('rush', { phase: 'over' });
        }
      } else {
        st.stoppedMs += dms;
        // 止めた合計が上限を大きくこえたら、ふみきり星の途中でも時計を動かす（1問に 20 秒かかった回でも、1プレイが 115 秒をこえない）
        if (st.stoppedMs >= T.STOP_HARD_MS) S.clockStopped = false;
        if (!S.clockStopped) Sfx.hush(false);           // 時計が動きだしたら、BGM の静けさも開く
      }

      // ---- ギア5「ながれ星モード」：燃料が時計といっしょに減る（ラストスパート・延長フライト・ふみきり星・ランチ連鎖の間は減らない）
      if (S.gear >= T.GEAR_MAX) {
        st.gear5Ms += dms;
        if (S.phase === 'main' && !S.clockStopped && it.kind !== 'launch') {
          S.fuel -= dms;
          if (S.fuel <= 0) {
            S.grains = T.GEAR_NEED[T.GEAR_MAX - 1] * T.FEVER_BACK;
            I.setGear(T.GEAR_MAX - 1, 'burn');
          }
        }
      }

      // ---- 延長フライトの猶予（式バーの下の細い光の線）
      if (S.over) {
        S.over.left -= dms;
        UI.setGrace(clamp(S.over.left / S.over.total, 0, 1));
        Sfx.grace(S.over.left / S.over.total);          // 猶予が残り少なくなったら、小さな「コッ コッ」
        // 打っている最中には終わらせない
        if (S.over.left <= 0 && now - S.lastKeyAt >= T.SWAP_QUIET_MS) { endPlay(now, 'timeout'); return; }
      } else if (it.timed && it.kind !== 'launch') {
        // ---- 止まると減速（時間の圧をかけてよい問題だけ）。雲に着地してからは、雲が沈み、尾が短くなっていく
        S.sink = I.drainFrac();
        if (S.gt >= S.stallGt) {
          S.grains = 0;
          S.stallGt += it.par.T * T.STALL_NEXT;
          S.drainFrom = S.gt;
          S.sink = 0;
          if (S.gear > 1) { I.setGear(S.gear - 1, 'stall'); UI.stalled(); }
        }
      } else S.sink = 0;

      // ---- 固まったときの助け（ARCHITECTURE 13.2）
      var idle = S.gt - S.idleFrom;
      if (!S.nudged && !S.revealed) {
        var k = j.nudge(now);
        if (k) { S.nudged = true; UI.hint(k); }
      }
      if (!S.assisted && !S.revealed && idle >= it.par.assistAt) {
        S.assisted = true;
        S.nudged = true;
        UI.hint(j.assist(now));
        Sfx.assist();
        ev('assist', { key: it.p.key });
      }
      if (!S.revealed && idle >= it.par.revealAt) I.reveal(now);
      // ---- 20 秒さわらなければ一時停止（記録を汚さない）。答えを見せた直後には止めない
      // （ふみきり星で 20 秒考えた子に、答えが出た 0.5 秒後に「ひとやすみ」がかぶさって、答えが読めなかった）
      if (S.gt - S.inputGt >= Math.max(T.IDLE_PAUSE_MS, it.par.revealAt + T.IDLE_AFTER_REVEAL_MS)) { NB.Game.pause('idle'); return; }

      // ---- ゴースト（時計と同じ時間で登る。時計が止まっている間はゴーストも止まる）
      if (S.ghost) {
        var gs = S.ghost.series, gi = S.clockMs / 1000, g0i = Math.floor(gi);
        S.ghostAlt = g0i >= gs.length - 1 ? gs[gs.length - 1] : gs[g0i] + (gs[g0i + 1] - gs[g0i]) * (gi - g0i);
        S.passCool -= dms;
        var ahead = S.alt > S.ghostAlt + T.GHOST_NEAR_M;
        if (ahead && !S.ghostAhead && S.passCool <= 0 && S.clockMs > 4000) {
          S.passCool = 6000;
          Sfx.passed();
          Fx.wave('190,255,220');
          UI.banner(tx.passed, 'pass');
          ev('pass', {});
        }
        S.ghostAhead = ahead;
      }
    } else S.sink = 0;

    // ---- ラストジャンプ → 結果
    if (S.ending > 0) {
      S.ending -= dms;
      if (S.ending <= 0) { S.ending = 0; showResult(now); }
    }

    // ---- 飛ぶ・着地
    if (c.mode === 'fly') {
      var t = (S.gt - c.t0);
      if (S.slow !== 1) { c.t0 += dms * (1 - S.slow); t = S.gt - c.t0; }
      var y1 = I.flightY(c, t);
      c.vy = (y1 - c.y) / Math.max(dt, 0.001);
      c.y = y1;
      // 足場から足場へ、横にも跳びうつる（弧に見える）
      var hx = clamp(t / T.HOP_MS, 0, 1);
      c.x = c.x0 + (c.xT - c.x0) * (1 - (1 - hx) * (1 - hx));
      if (c.onStar && !c.starIn && t >= T.STAR_CATCH_MS) {
        // 星が足もとに届いた（着地のかわり）
        c.starIn = true;
        c.sv -= 2.4;
        Sfx.land({ note: S.landNote });
        UI.landed('star');
        var sp = S.plats[S.plats.length - 1];
        if (sp && sp.cloudy) { UI.cloudy(); ev('cloudy', { key: S.item ? S.item.p.key : '' }); }
        ev('land', { star: true });
      }
      if (!c.hover && t >= c.landMs) I.land();
    } else { c.vy = 0; c.x = c.xT; }
    // 立って待っている間は、その場で小さくはずむ（遊んでいる間は速く、待機・結果ではゆっくり）
    if (c.mode === 'stand') {
      S.idleT = (S.idleT || 0) + dms;
      var beat = S.scene === 'play' ? (S.clockStopped ? 900 : 620) : 1100;
      if (S.idleT >= beat) { S.idleT = 0; c.sv -= S.scene === 'play' && !S.clockStopped ? 2.6 : 1.7; }
    } else S.idleT = 0;
    // つぶれ・のび（ばね）。打っている間は一段しゃがむ
    var target = 1 - 0.1 * c.crouch;
    c.sv += ((target - c.sy) * 260 - c.sv * 15) * fdt;
    c.sy = clamp(c.sy + c.sv * fdt, 0.55, 1.5);
    if (c.crouch > 0 && (!S.judge || S.judge.count === 0)) c.crouch = Math.max(0, c.crouch - dt * 6);
    if (c.spin > 0) c.spin = Math.max(0, c.spin - fdt * 2.2);

    // ---- カメラ（世界が下へ流れる量＝実際に登った m）。結果から再発射した直後は、0m まで一気に下りる
    var prev = S.camAlt;
    S.camAlt += (S.alt - S.camAlt) * (1 - Math.exp(-fdt * S.camK));
    if (Math.abs(S.alt - S.camAlt) < 0.05) { S.camAlt = S.alt; if (S.diving) { S.diving = false; S.camK = 6.5; } }
    S.scrollM = S.camAlt - prev;
    // 時間を絵にする：上がっている間は雲が下へ流れつづけ、落ちはじめると上へ流れ（＝そろそろ着地）、着地すると止まる
    var want = 0;
    if (c.mode === 'fly') {
      var vyS = S.driftVy = (S.driftVy || 0) + (c.vy - (S.driftVy || 0)) * (1 - Math.exp(-dt * 6));     // ゆれ（floatBob）はならす
      if (c.hover) want = 0;                                      // ただよって待つ間は、横へすべる（下の cruise）
      else if (vyS < -0.015) want = Math.max(-150, vyS * 700);
      else want = 26 + 12 * S.gear + Math.min(160, Math.max(0, vyS) * 420);
    } else {
      S.driftVy = 0;
    }
    S.driftV += (want - S.driftV) * (1 - Math.exp(-dt * 3));
    S.drift += S.driftV * fdt;
    // ---- はじめて遊ぶ子の、待機の画面：しばらく何も打たなければ、答えの1文字目のキーをそっと光らせる
    // （「こたえたら スタート！」が読めない・テンキーで答えると分からない子の、最初の1歩。2回目からは出さない）
    if (S.scene === 'ready' && S.item && S.judge && !S.assisted && S.save && !S.save.flights &&
        S.judge.count === 0 && now - S.shownAt >= T.READY_HINT_MS && now >= S.guardUntil) {
      S.assisted = true;
      S.nudged = true;
      UI.hint(S.judge.assist(now));
      Sfx.assist();
      ev('assist', { key: S.item.p.key, scene: 'ready' });
    }

    // 時計が止まっている・重い問題を考えている間：星にのって横へすべる（雲が横に流れつづける。高さは変えない＝うそをつかない）
    var cr = 0;
    if (S.scene === 'play' && S.item) {
      if (S.clockStopped && (c.mode === 'stand' || c.starIn)) cr = 1;
      else if (c.mode === 'fly' && c.hover && !c.onStar && S.gt - c.t0 > 500) cr = 0.75;
    }
    S.cruise += (cr - S.cruise) * (1 - Math.exp(-dt * (cr > S.cruise ? 2.2 : 5)));
    S.windX += (T.WIND_PX + S.cruise * T.CRUISE_PX) * fdt;
    for (i = 0; i < S.plats.length; i++) {
      var pl = S.plats[i];
      if (pl.dip > 0) pl.dip = Math.max(0, pl.dip - dt * 5);
      if (pl.pop > 0) pl.pop = Math.max(0, pl.pop - dt * 3);
    }
    // ---- 高度ゾーンに入った（境目は、その子の基準高度から決めたもの）
    if (S.scene === 'play' && S.zones) {
      var zi = M.zoneOf(S.zones.list, S.alt);
      if (zi > S.zoneIdx) {
        S.zoneIdx = zi;
        UI.banner(tx.zoneIn(tx.zones[S.zones.list[zi].id]), 'zone');
        // そのゾーンのしかけの名前を、つづけて出す（にじの あしば・おいかぜ・せいざの みち・ひかりの おび・ふわふわ ジャンプ）
        if (tx.zoneFx[S.zones.list[zi].id]) UI.banner(tx.zoneFx[S.zones.list[zi].id], 'zonefx');
        Fx.wave('255,255,255');
        Sfx.zone(zi);
        ev('zone', { zone: S.zones.list[zi].id, at: S.zones.list[zi].from });
      }
    }
  }
  I.update = update;

  // ------------------------------------------------------------------ 一時停止

  var pausedAt = 0;
  function onPause(reason) {
    pausedAt = performance.now();
    // タイムアタックの途中で止まったら、その回は無かったことにする（止めて考えた回を記録にしない）
    if (NB.Drill && NB.Drill.active()) NB.Drill.interrupted('pause');
    if (S.scene === 'play') {
      S.sceneBefore = 'play';
      if (reason !== 'nobori') P.pause('nobori');       // 画面が戻っても、ボタンを押すまで止めておく
      I.setScene('pause');
      Sfx.pause();
    }
    ev('pause', { reason: reason });
  }
  function onResume(reason) {
    var d = pausedAt ? performance.now() - pausedAt : 0;
    pausedAt = 0;
    // 考えた時間に入れない
    S.shownAt += d;
    if (S.firstKeyAt != null) S.firstKeyAt += d;
    if (S.lastKeyAt) S.lastKeyAt += d;
    S.guardUntil = Math.max(S.guardUntil, performance.now() + 350);
    if (S.item) S.pausedInProblem = true;
    // 止まっていた時間は、その回の長さ（遊んだ時間の記録 sec）にも入れない
    if (S.scene === 'pause' && S.stats && S.stats.wallStart) S.stats.wallStart += d;
    S.inputGt = S.gt;
    if (S.scene === 'pause') { I.setScene(S.sceneBefore || 'play'); Sfx.resume(); }
    ev('resume', { reason: reason });
  }
})();
