/*
 * ズバッと！ほしがえし — 強敵（自分で えらぶ、負けることのある相手）。docs/spec-final2.md 3.4
 * 純粋な計算だけ（DOM・絵・音に触らない）。国ごとに1人。その国の城が戦場（B.strong = true。問題は出題エンジンの mode 'strong'）。
 *   決まり：はた2本／大技は2連続／8割 正解／そして「体力」：合戦の全部の一撃が、強敵の体力を そのまま けずる。とどめのあとに のこっていたら にげられる。
 *   体力＝その子の さいきんの星から（S.hpOf）。だから、速い子にも ゆっくりな子にも「いつもの自分より すこし強い」相手になる。
 *     とても速い子は 99% 合うので、8割と はた2本だけでは 1度も負けない（早回し）。輪は par.fair より短くできない。だから物差しを「さいきんの自分」にした。
 *     負けると「前の体力 × ease」と「その回の星」の まん中へ下がり、勝った国の つぎの強敵は また いまの自分から。同じ相手に ずっと勝てない、は作らない
 *   会えるようになる：はじめて ★3で勝ったあと（save.strongOn）。★3を取った国と、取った国に いる
 *   勝つと：その国に金の印（save.strong[国].win）と、強敵からしか もらえない品（ZB.Tune.strong.gifts。持ち物 own に 今と同じ形で足す）
 * 保存：save.strongOn（合戦の番号）・save.strong = { 国id: { win: 時刻 | 0, best: いちばん多い星, n: いどんだ回数, hp: いまの体力（負けたあと。勝つと消える） } }
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var S = (ZB.Strong = {}), Tune = ZB.Tune;

  function of(save, kuni) { return (save.strong && save.strong[kuni]) || null; }
  S.won = function (save, kuni) { var q = of(save, kuni); return !!q && q.win > 0; };
  S.count = function (save) { return Object.keys(save.strong || {}).filter(function (k) { return save.strong[k].win > 0; }).length; };
  // その国の強敵に いどめるか
  S.open = function (save, kuni) {
    if (!(save.strongOn > 0)) return false;
    if (save.took[kuni] > 0 || of(save, kuni)) return true;
    return [1, 2, 3].some(function (n) { return save.star3[ZB.Stages.of(kuni, n, save.lap || 1).id] >= 3; });
  };
  // もらえる品。もう もらっていれば ''
  S.gift = function (save, kuni) { var k = Tune.strong.gifts[kuni]; return k && !(save.own && save.own[k]) ? k : ''; };
  // 強敵の体力：さいきんの5幕の合戦（ふつうの回）と 強敵の回の星の まん中 × tune.strong.hp。負けた相手は、前より少しだけ下がる
  // fast = とても速い子か（きょうの速さが tune.paceFast より速い）
  S.hpOf = function (save, kuni, fast) {
    var a = (save.recent || []).filter(function (x) { return x.f === 'full' && x.s > 0; }).slice(-Tune.strong.of).map(function (x) { return x.s; }), b = (save.strongLog || []).slice(-Tune.strong.of), q = of(save, kuni), m, hp, i = fast ? 1 : 0;
    // まん中と、さいごの1回の9割の 大きいほう（急に うまくなった子に、前の自分の体力の相手を出さない）
    function mid(v) { return Math.max(ZB.Score.median(v), v[v.length - 1] * 0.9); }
    if (b.length >= 2) m = mid(b); else if (a.length) m = mid(a) * Tune.strong.fromPlay[i]; else m = Tune.strong.min;
    hp = Math.max(Tune.strong.min, Math.round(m * Tune.strong.hp[i] / 10) * 10);
    return q && q.hp > 0 ? q.hp : hp;             // いちど負けた相手は、その続き（下の apply が 決めた体力）
  };
  // 合戦のあと。r = { kuni, stars, won, hp }。戻り値 { won, first: はじめて勝ったか, gift: もらった品の鍵か '' }
  S.apply = function (save, r, now) {
    var q, first, key, out;
    if (!save.strong || typeof save.strong !== 'object') save.strong = {};
    q = save.strong[r.kuni] || (save.strong[r.kuni] = { win: 0, best: 0, n: 0 });
    q.n++; q.best = Math.max(q.best | 0, r.stars | 0);
    save.strongLog = (save.strongLog || []).concat([r.stars | 0]).slice(-5);
    first = r.won && !(q.win > 0); key = r.won ? S.gift(save, r.kuni) : '';
    if (r.won) { if (!q.win) q.win = now; delete q.hp; } else q.hp = Math.max(Tune.strong.min, Math.round(Math.max(r.hp * 0.8, (r.hp * Tune.strong.ease + r.stars * 1.03) / 2) / 10) * 10);      // 負けたら、いまの自分の力のほうへ 半分よせる
    out = { won: r.won, first: first, gift: key };
    if (key) take(save, key);
    return out;
  };
  function take(save, key) { var p = key.split(':'); save.own[key] = 1; save.fresh.push(key); save.wear[p[0]] = p[1]; save.got = Object.keys(save.own).length; }
  // なおしの星で 体力に届いた：勝ちにする
  S.takeAfter = function (save, kuni, now) {
    var q = of(save, kuni), key;
    if (!q) return null;
    key = S.gift(save, kuni);
    if (key) take(save, key);
    var first = !(q.win > 0); if (first) q.win = now; delete q.hp;
    return { won: true, first: first, gift: key };
  };
  // 保存を直す（meta.js の load から）
  S.tidy = function (s) {
    if (!s.strong || typeof s.strong !== 'object' || Array.isArray(s.strong)) s.strong = {};
    Object.keys(s.strong).forEach(function (k) { var q = s.strong[k]; if (!q || typeof q !== 'object') { delete s.strong[k]; return; } ['win', 'best', 'n', 'hp'].forEach(function (f) { q[f] = q[f] > 0 && isFinite(q[f]) ? Math.floor(q[f]) : 0; }); if (!q.hp) delete q.hp; });
    s.strongLog = (Array.isArray(s.strongLog) ? s.strongLog : []).filter(function (v) { return v > 0 && isFinite(v); }).slice(-5);
    s.strongOn = s.strongOn > 0 ? Math.floor(s.strongOn) : 0;
  };
})();
