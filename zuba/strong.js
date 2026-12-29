/*
 * ズバッと！ほしがえし — 強敵（自分で えらぶ、負けることのある相手）。docs/spec-final2.md 3.4・docs/spec-final3.md 3.4
 * 純粋な計算だけ（DOM・絵・音に触らない）。国ごとに1人（その国の大王）。その国の城が戦場（B.strong = true。問題は出題エンジンの mode 'strong'）。
 *   決まり：はた2本／大技は2連続／8割 正解／そして「体力」：合戦の全部の一撃が、強敵の体力を そのまま けずる。とどめのあとに のこっていたら にげられる。
 *   体力＝その子の さいきんの星から（S.hpOf）。だから、速い子にも ゆっくりな子にも「いつもの自分より すこし強い」相手になる。
 *     とても速い子は 99% 合うので、8割と はた2本だけでは 1度も負けない（早回し）。輪は par.fair より短くできない。だから物差しを「さいきんの自分」にした。
 *     負けると「前の体力 × ease」と「その回の星」の まん中へ下がり、勝った国の つぎの強敵は また いまの自分から。同じ相手に ずっと勝てない、は作らない
 *   会えるようになる（save.strongOn）：小5は はじめての合戦が★2以上なら その日から。小2は3合戦目からの★3で。会えるのは、★の足りた国と、取った国
 *   勝つと：その国に金の印（save.strong[国].win）と、強敵からしか もらえない品（ZB.Tune.strong.gifts。持ち物 own に 今と同じ形で足す）。
 *     同じ国の強敵は つぎに「レベル2」「レベル3」…で もどってくる（lv。体力は いまの自分の力 ×(1 + lvK×(lv−1))、上限 lvMax）。勝った数＝S.wins
 * 保存：save.strongOn（合戦の番号）
 *   save.strong = { 国id: { win: はじめて勝った時刻 | 0, best: いちばん多い星, n: いどんだ回数, hp: いまの体力（負けたあと。勝つと消える）, lv: いま いどめるレベル（1〜。勝つたびに +1） } }
 *   save.strongLast = { id: 国, left: のこりの体力, at: 時刻 }（さいごに けずりきれずに負けた相手。同じ相手に勝つと消える。ランチャーのホームも読む）
 */
(function () {
  'use strict';
  var ZB = (window.ZB = window.ZB || {});
  var S = (ZB.Strong = {}), Tune = ZB.Tune;

  function of(save, kuni) { return (save.strong && save.strong[kuni]) || null; }
  function gk(save) { return save.kid === 0 ? 5 : 2; }
  S.won = function (save, kuni) { var q = of(save, kuni); return !!q && q.win > 0; };
  S.count = function (save) { return Object.keys(save.strong || {}).filter(function (k) { return save.strong[k].win > 0; }).length; };
  // いま いどめるレベル（1〜）・勝った数
  S.lv = function (save, kuni) { var q = of(save, kuni); return q ? (q.lv > 0 ? q.lv : q.win > 0 ? 2 : 1) : 1; };
  S.wins = function (save, kuni) { return S.lv(save, kuni) - 1; };
  // 会えるようになる合戦の番号・要る★の数（学年べつ）
  S.from = function (save) { return Tune.strong.from[gk(save)]; };
  S.star = function (save) { return Tune.strong.star[gk(save)]; };
  // その国の強敵に いどめるか
  S.open = function (save, kuni) {
    if (!kuni || !(save.strongOn > 0)) return false;
    if (save.took[kuni] > 0 || of(save, kuni)) return true;
    return [1, 2, 3].some(function (n) { return save.star3[ZB.Stages.of(kuni, n, save.lap || 1).id] >= S.star(save); });
  };
  // 地図の2択に出す強敵：えらんでいる国に いれば その相手。いなければ、さいごに負けた相手 → まだ勝っていない相手 → レベルの低い相手。だれにも会えなければ ''
  S.target = function (save, kuni) {
    var list, last = save.strongLast;
    if (S.open(save, kuni)) return kuni;
    list = ZB.Stages.KUNI.map(function (k) { return k.id; }).filter(function (id) { return S.open(save, id); });
    if (!list.length) return '';
    if (last && list.indexOf(last.id) >= 0) return last.id;
    return list.sort(function (a, b) { return S.lv(save, a) - S.lv(save, b); })[0];
  };
  // もらえる品。もう もらっていれば ''
  S.gift = function (save, kuni) { var k = Tune.strong.gifts[kuni]; return k && !(save.own && save.own[k]) ? k : ''; };
  // 強敵の体力：さいきんの5幕の合戦（ふつうの回）と 強敵の回の星の まん中 × tune.strong.hp。負けた相手は、前より少しだけ下がる
  // pace = その子の速さ（目安の何倍か。省くと ふつう）。tune.paceFast より速い子は 体力を高く、tune.slowPace からの子は 短い合戦からの見積もりを低く
  S.hpOf = function (save, kuni, pace) {
    var fast = pace > 0 && pace < Tune.paceFast, slow = pace >= Tune.slowPace, K = Tune.strong, a = recent(save, 'full'), b = (save.strongLog || []).slice(-K.of), c, q = of(save, kuni), m, hp, i = fast ? 1 : 0;
    // まん中と、さいごの1回の9割の 大きいほう（急に うまくなった子に、前の自分の体力の相手を出さない）
    function mid(v) { return Math.max(ZB.Score.median(v), v[v.length - 1] * 0.9); }
    if (b.length >= 2) m = mid(b); else if (a.length) m = mid(a) * K.fromPlay[i]; else if ((c = recent(save, 'short')).length) m = mid(c) * K.fromShort[slow ? 'slow' : fast ? 'fast' : 'mid']; else m = K.min;
    hp = Math.max(K.min, Math.round(m * K.hp[gk(save)][i] * Math.min(K.lvMax, 1 + K.lvK * (S.lv(save, kuni) - 1)) / 10) * 10);
    return q && q.hp > 0 ? q.hp : hp;             // いちど負けた相手は、その続き（下の apply が 決めた体力）
  };
  function recent(save, form) { return (save.recent || []).filter(function (x) { return x.f === form && x.s > 0; }).slice(-Tune.strong.of).map(function (x) { return x.s; }); }
  // さいごに負けた のこりを覚える（left が 0 なら、同じ相手の前の記録を消すだけ）
  S.lastLost = function (save, kuni, left, now) {
    if (left > 0) save.strongLast = { id: kuni, left: Math.round(left), at: now };
    else if (save.strongLast && save.strongLast.id === kuni) delete save.strongLast;
  };
  function win(save, kuni, q, now) { var first = !(q.win > 0); q.lv = S.lv(save, kuni) + 1; if (first) q.win = now; delete q.hp; S.lastLost(save, kuni, 0, now); return first; }
  // 合戦のあと。r = { kuni, stars, won, hp }。戻り値 { won, first: はじめて勝ったか, gift: もらった品の鍵か '', lv: いま戦った相手のレベル }
  S.apply = function (save, r, now) {
    var q, first = false, key, lv;
    if (!save.strong || typeof save.strong !== 'object') save.strong = {};
    lv = S.lv(save, r.kuni);
    q = save.strong[r.kuni] || (save.strong[r.kuni] = { win: 0, best: 0, n: 0, lv: 1 });
    q.n++; q.best = Math.max(q.best | 0, r.stars | 0);
    save.strongLog = (save.strongLog || []).concat([r.stars | 0]).slice(-5);
    key = r.won ? S.gift(save, r.kuni) : '';
    if (r.won) first = win(save, r.kuni, q, now);
    else { q.hp = Math.max(Tune.strong.min, Math.round(Math.max(r.hp * 0.8, (r.hp * Tune.strong.ease + r.stars * 1.03) / 2) / 10) * 10); S.lastLost(save, r.kuni, r.hp - r.stars, now); }      // 負けたら、いまの自分の力のほうへ 半分よせる
    if (key) take(save, key);
    return { won: r.won, first: first, gift: key, lv: lv, prev: prevOf };
  };
  var prevOf = '';                                // さいごに もらった品の前に、同じ場所に身につけていたもの（「もとに もどす」用）
  function take(save, key) { var p = key.split(':'); prevOf = save.wear[p[0]] || ''; save.own[key] = 1; save.fresh.push(key); save.wear[p[0]] = p[1]; save.got = Object.keys(save.own).length; }
  // なおしの星で 体力に届いた：勝ちにする
  S.takeAfter = function (save, kuni, now) {
    var q = of(save, kuni), key, lv = S.lv(save, kuni);
    if (!q) return null;
    key = S.gift(save, kuni);
    if (key) take(save, key);
    return { won: true, first: win(save, kuni, q, now), gift: key, lv: lv, prev: prevOf };
  };
  // 保存を直す（meta.js の load から）
  S.tidy = function (s) {
    var L = s.strongLast;
    if (!s.strong || typeof s.strong !== 'object' || Array.isArray(s.strong)) s.strong = {};
    Object.keys(s.strong).forEach(function (k) {
      var q = s.strong[k];
      if (!q || typeof q !== 'object' || !ZB.Stages.kuni(k)) { delete s.strong[k]; return; }
      ['win', 'best', 'n', 'hp', 'lv'].forEach(function (f) { q[f] = q[f] > 0 && isFinite(q[f]) ? Math.floor(q[f]) : 0; });
      if (!q.hp) delete q.hp;
      q.lv = Math.min(999, q.lv || (q.win ? 2 : 1));      // レベルが無かったころの保存：勝っていれば つぎは レベル2
    });
    if (s.strongLast !== undefined && !(L && typeof L === 'object' && ZB.Stages.kuni(L.id) && L.left > 0 && isFinite(L.left))) delete s.strongLast;
    s.strongLog = (Array.isArray(s.strongLog) ? s.strongLog : []).filter(function (v) { return v > 0 && isFinite(v); }).slice(-5);
    s.strongOn = s.strongOn > 0 ? Math.floor(s.strongOn) : 0;
    // 小5：★2で会えるようになる前からの保存。もう★2を取っていれば、つぎに開いたときから会える
    if (!s.strongOn && s.battles >= S.from(s) && s.kid === 0 && Object.keys(s.star3).some(function (id) { return s.star3[id] >= S.star(s); })) s.strongOn = Math.max(1, s.battles);
  };
})();
