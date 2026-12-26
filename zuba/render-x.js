/*
 * ズバッと！ほしがえし — 武器ごとの技の絵（render.js の drawSlashes の続き）。解放で開く「大うちわ」の たつまき。
 * 毎フレームやるのは drawImage だけ（事前に描いた輪と光のスプライトを重ねる）。
 */
(function () {
  'use strict';
  var ZB = window.ZB;
  var Art = ZB.Art, R = ZB.Render;

  // o = 斬撃の1件（fx.js）、k = 進み 0〜1、e = なめらかにした進み、a = 濃さ、u = 画面の単位
  R.slashX = function (ctx, o, k, e, a, u) {
    var i, f, x, y, rx, n, hgt, sw;
    if (o.k !== 'twister') return;
    // たつまき：地面から上へ、だんだん広がる輪を重ねる。左へ進みながら、うねる
    x = o.x0 + (o.x1 - o.x0) * e;
    hgt = o.h * u * Math.min(1, k * 5);
    n = 7;
    for (i = 0; i < n; i++) {
      f = i / (n - 1);
      sw = Math.sin(o.t * 19 + i * 0.95);
      rx = (0.2 + 0.8 * f) * o.w * u * (1 + 0.1 * Math.sin(o.t * 27 + i * 1.7));
      y = o.y - hgt * f;
      ctx.globalAlpha = a * (o.a || 1) * (1 - 0.3 * f);
      Art.putX(ctx, Art.ring, x + sw * o.w * u * 0.2 * f, y, rx / 108, rx / 108 * 0.36);
      Art.putX(ctx, Art.ring, x + sw * o.w * u * 0.2 * f, y - hgt * 0.035, rx / 124, rx / 124 * 0.34);     // 二重の輪で、線を太く
    }
    ctx.globalAlpha = a * 0.5 * (o.a || 1);
    Art.putX(ctx, Art.glowP, x, o.y - hgt * 0.45, o.w * u / 36, hgt / 52);
    ctx.globalAlpha = 1;
  };
})();
