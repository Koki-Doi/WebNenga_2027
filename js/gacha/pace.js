// 裏で進める仕事の歩調。数msごとに手を止めて、カードの動きやタップに番を返す
//   aside:   開演前。カードが舞い降りているあいだは休む
//   awaited: 開演や次の場面を待たせている。手を止めるのは最小限にする
//   onstage: 上演中。1コマにつき1回だけ、描いた後の空き時間に短く進める
const SLICE = { aside: 8, awaited: 40, onstage: 4 };      // 続けて使う長さ(ms)
let mode = 'aside', since = 0, restUntil = 0;

// rest: 切り替えてから、手を出さずにいる長さ(ms)
export function setPace(next, rest = 0) { mode = next; restUntil = performance.now() + rest; }

const card = (condition) => !!document.querySelector(`#card${condition}`);
const resting = () => (mode === 'aside' ? card('.is-dropping') : performance.now() < restUntil);

const { port1, port2 } = new MessageChannel(), waiting = [];
port1.onmessage = () => waiting.shift()();
const nextTurn = () => new Promise((resolve) => { waiting.push(resolve); port2.postMessage(0); });
const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });

export async function breathe() {
  if (performance.now() - since < SLICE[mode] && !resting()) return;
  do {
    while (resting()) await nextFrame();
    if (mode === 'onstage') await nextFrame();
    await nextTurn();
  } while (resting());                         // 番を待つあいだに開演したら、もう一度休む
  since = performance.now();
}

// 組み立ての手順（yield で区切った関数）を、区切りごとに手を止めながら進める
export async function inSteps(steps) {
  for (;;) {
    const { done, value } = steps.next();
    await breathe();
    if (done) return value;
  }
}

// GPU に重い仕事（シェーダーの組み立て・大きな絵の転送・初めての描画）の前に待つ。
// 頼むのは一瞬でも GPU では1つに10ms 前後かかり、まとめて頼むと、その合計だけ画面が止まる。
// 上演中は1コマに1つずつ頼む。開演前は caughtUp（GPU が追いつくのを待つ関数）で、溜めずに進める
export async function heavy(caughtUp) {
  if (mode === 'aside') await caughtUp?.();
  if (mode === 'onstage') since = 0;
  await breathe();
}

// HTML を読み終えたら（ページのスタイルシートも、そこまでに届いている）
export const pageRead = new Promise((resolve) => {
  if (document.readyState !== 'loading') resolve();
  else document.addEventListener('DOMContentLoaded', () => { setTimeout(resolve); }, { once: true });
});
// ページの最初の画が出たら。それより前に 3D の画面を頼むと、GPU につながるまでの0.1秒ほど、ページごと止まる
export const firstPaint = Promise.race([pageRead, new Promise((resolve) => {
  new PerformanceObserver(resolve).observe({ type: 'paint', buffered: true });
})]);
// 急がない仕事は、カードが舞い降りて落ち着いてから始める。上演が始まったら待たない
export async function landed() {
  await pageRead;
  while (mode === 'aside' && card(':not(.is-landed)')) await nextFrame();
}
