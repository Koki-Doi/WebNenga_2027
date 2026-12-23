// canvas 2D の描画で共通に使う道具（THREE には依存しない）

// 毎回同じ絵になる決定的な乱数
export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
export function linear(g, x0, y0, x1, y1, stops) {
  const grad = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) grad.addColorStop(o, c);
  return grad;
}
export function radial(g, x, y, r, stops) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, c] of stops) grad.addColorStop(o, c);
  return grad;
}
// 絵を描く面。Worker の中には document が無いので OffscreenCanvas を使う。
// GPU には置かず CPU で描かせる（willReadFrequently）。どれも1度描いて画素を渡すだけなので、GPU を画面と取り合わずに済む。
// iPhone の Safari が、多数の OffscreenCanvas を GPU に置くと落ちる不具合（WebKit 254974）も避けられる
export function surface(width, height) {
  const canvas = typeof document === 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
  canvas.getContext('2d', { willReadFrequently: true });
  return canvas;
}
// 使い終えた面のメモリをすぐに返す（Safari はごみ集めを待つと、canvas の合計の上限に届くことがある）
export function release(canvas) { canvas.width = canvas.height = 0; }
// draw が描いた絵を、およそ radius px ぼかして重ねる。
// Safari は canvas の filter に対応していないので、縮小した面に描き、2倍ずつ滑らかに引き伸ばしてぼかす
export function soften(g, w, h, radius, draw) {
  let scale = 1;
  while (scale * 1.5 < radius) scale *= 2;
  let canvas = surface(Math.max(2, Math.ceil(w / scale)), Math.max(2, Math.ceil(h / scale)));
  const c = canvas.getContext('2d');
  c.scale(canvas.width / w, canvas.height / h);
  draw(c);
  while (canvas.width * 2 < w || canvas.height * 2 < h) {
    const next = surface(Math.min(w, canvas.width * 2), Math.min(h, canvas.height * 2)), n = next.getContext('2d');
    n.imageSmoothingEnabled = true;
    n.drawImage(canvas, 0, 0, next.width, next.height);
    release(canvas);
    canvas = next;
  }
  g.imageSmoothingEnabled = true;
  g.drawImage(canvas, 0, 0, w, h);
  release(canvas);
}
