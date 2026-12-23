// 演出の絵（paintings.js）を、画面の裏で順に描いて届ける Worker
import { PAINTINGS } from './paintings.js';
import { surface } from './paint-kit.js';

const canvas = surface(1, 1), g = canvas.getContext('2d');
for (const [name, [width, height, paint]] of Object.entries(PAINTINGS)) {
  try {
    canvas.width = width; canvas.height = height;      // 大きさを入れ直すと、前の絵も設定も白紙に戻る
    paint(g, width, height);
    const { data } = g.getImageData(0, 0, width, height);
    // メモリが足りないと、例外を出さずに白紙のまま返ることがある
    if (!new Uint32Array(data.buffer).some(Boolean)) throw new Error('白紙');
    postMessage({ name, width, height, pixels: data.buffer }, [data.buffer]);
  } catch (error) { postMessage({ name, error: String(error) }); }
}
canvas.width = canvas.height = 0;
postMessage({ end: true });
close();
