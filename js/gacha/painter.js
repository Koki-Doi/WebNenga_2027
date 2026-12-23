// 絵（paintings.js）の注文を受けて届ける係。ふだんは裏の Worker が描くので、そのあいだも画面は止まらない。
// Worker が使えない・途中で倒れた端末では、届いていない絵をこちらで1枚ずつ描く
const PATIENCE = { start: 15000, next: 5000 };         // 最初の1枚まで（通信を含む）と、次の1枚までに待つ長さ(ms)
const orders = new Map();                              // 名前 → { promise, resolve, reject, done }
let worker = null, watch = 0, failed = null;

function order(name) {
  if (!orders.has(name)) {
    const slot = { done: false };
    slot.promise = new Promise((resolve, reject) => { slot.resolve = resolve; slot.reject = reject; });
    slot.promise.catch(() => { });                     // 注文されないまま失敗しても、警告を出さない
    orders.set(name, slot);
  }
  return orders.get(name);
}
function hand(name, image) { const slot = order(name); slot.done = true; slot.resolve(image); }

// こちらで描く。names を省くと、まだ届いていない絵のすべて
async function paintHere(names) {
  try {
    const [{ PAINTINGS }, { surface }] = await Promise.all([import('./paintings.js'), import('./paint-kit.js')]);
    for (const name of names ?? Object.keys(PAINTINGS)) {
      if (order(name).done) continue;
      const [width, height, paint] = PAINTINGS[name], canvas = surface(width, height);
      paint(canvas.getContext('2d'), width, height);
      hand(name, canvas);
      await new Promise((resolve) => { setTimeout(resolve); });      // 1枚ごとに画面へ番を返す
    }
  } catch (error) {
    failed = error;
    for (const slot of orders.values()) if (!slot.done) slot.reject(error);
  }
}
function giveUp() {
  if (!worker) return;
  clearTimeout(watch);
  worker.terminate(); worker = null;
  paintHere();
}

// 描きはじめる。何度呼んでも1回だけ
let started = false;
export function startPainting() {
  if (started) return;
  started = true;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') { paintHere(); return; }
  try { worker = new Worker(new URL('./paint-worker.js', import.meta.url), { type: 'module' }); }
  catch { paintHere(); return; }
  watch = setTimeout(giveUp, PATIENCE.start);
  worker.addEventListener('error', giveUp);
  worker.addEventListener('message', ({ data: { name, width, height, pixels, error, end } }) => {
    clearTimeout(watch);
    if (end) { worker = null; return; }
    watch = setTimeout(giveUp, PATIENCE.next);
    if (error) paintHere([name]);
    else hand(name, new ImageData(new Uint8ClampedArray(pixels), width, height));
  });
}
// 絵が描き上がったら届く（ImageData か canvas。どちらもそのままテクスチャの image になる）
export function deliver(name) {
  startPainting();
  if (failed && !order(name).done) return Promise.reject(failed);
  return order(name).promise;
}
