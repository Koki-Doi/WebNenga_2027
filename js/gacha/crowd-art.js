// 観客席を埋める人の絵（canvas 2D のみ。参考 0114–0134）。24通りのひとまとまりを1枚に並べる
import { rng } from './paint-kit.js';

const TAU = Math.PI * 2;
// 1枚の絵 = 2.67m × 2m。上半身の密集 → 手すりに並ぶ人（rail から）→ 最前列で立つ全身（standing から）
export const CROWD_CELL = Object.freeze({ cols: 6, rows: 4, count: 24, rail: 14, standing: 19, width: 8 / 3, height: 2 });
const HAIR = ['#532d2f', '#5c402b', '#5f3034', '#40282f', '#69492d', '#643335', '#3b2c32', '#572c38', '#6b5030'];
const SKIN = ['#a98f84', '#9d857c', '#b19382', '#988780', '#a98a79'];
const DULL = ['#707274', '#7b797d', '#64696c', '#6c6767', '#827f83', '#5c6272', '#736862', '#77746f'];
const VIVID = ['#9c1f48', '#3d8542', '#7d5e94', '#a5542a', '#40419a', '#6f7a2c', '#27292f', '#a62c42', '#4b7a80', '#356343', '#8a2a5a'];

// 一人ぶん。(x, y) は首の付け根、s は肩幅の半分(px)
function person(g, random, x, y, s, { arm = 0, vivid = .4, legs = false, hang = false } = {}) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const hair = pick(HAIR), skin = pick(SKIN), cloth = random() < vivid ? pick(VIVID) : pick(DULL);
  const sleeve = random() < .45 ? cloth : skin, turn = (random() - .5) * .5;
  const limb = (points, width, color) => {
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(points[0], points[1]); g.quadraticCurveTo(points[2], points[3], points[4], points[5]); g.stroke();
  };
  if (legs) {
    g.fillStyle = pick(['#46587c', '#2f3036', '#75706c', '#3d4a66', '#8d8a86']);
    for (const side of [-1, 1]) { g.beginPath(); g.roundRect(x + side * s * .4 - s * .33, y + s * 2.0, s * .66, s * 3.1, s * .16); g.fill(); }
  }
  // 胴。立ち姿以外は、足元が前の列や手すりに隠れるまで伸ばす
  const hem = y + s * (legs ? 2.35 : 6);
  g.fillStyle = cloth;
  g.beginPath(); g.moveTo(x - s * .22, y - s * .02);
  g.bezierCurveTo(x - s * .84, y + s * .1, x - s * .98, y + s * .34, x - s * .84, y + s * 1.2);
  g.lineTo(x - s * .76, hem); g.lineTo(x + s * .76, hem); g.lineTo(x + s * .84, y + s * 1.2);
  g.bezierCurveTo(x + s * .98, y + s * .34, x + s * .84, y + s * .1, x + s * .22, y - s * .02);
  g.closePath(); g.fill();
  // 下ろした腕は胴より少し暗く、手だけ肌の色を見せる
  if (hang) for (const side of [-1, 1]) {
    const hx = x + side * s * (.5 + random() * .5), hy = y + s * (1.75 + random() * .3);
    limb([x + side * s * .84, y + s * .36, x + side * s * 1.16, y + s * 1.2, hx, hy], s * .3, sleeve);
    g.fillStyle = 'rgba(20,16,20,.22)'; g.beginPath(); g.ellipse(x + side * s * .7, y + s * 1.2, s * .1, s * .7, side * .08, 0, TAU); g.fill();
    g.fillStyle = skin; g.beginPath(); g.ellipse(hx, hy + s * .06, s * .17, s * .2, 0, 0, TAU); g.fill();
  }
  // 首から上はうつむき加減に傾ける。髪の塊 → 顔 → 前髪の順に重ね、顔は小さくのぞかせる
  const tilt = (random() - .5) * .62, long = random() < .42;
  g.fillStyle = skin;
  g.beginPath(); g.roundRect(x - s * .15, y - s * .3, s * .3, s * .44, s * .1); g.fill();
  g.save(); g.translate(x, y - s * .14); g.rotate(tilt);
  g.fillStyle = hair;
  // 長い髪は顔の両脇へ流し、あごの下では閉じない
  if (long) for (const side of [-1, 1]) { g.beginPath(); g.ellipse(side * s * .4, -s * .3, s * .19, s * (.5 + random() * .2), side * -.16, 0, TAU); g.fill(); }
  g.beginPath(); g.ellipse(0, -s * .6, s * .52, s * .5, 0, 0, TAU); g.fill();
  g.fillStyle = skin;
  g.beginPath(); g.ellipse(turn * s * .5, -s * .38, s * .3, s * .38, turn * .3, 0, TAU); g.fill();
  g.fillStyle = hair;
  const part = turn * s * .9;
  g.beginPath(); g.moveTo(-s * .5, -s * .34);
  g.quadraticCurveTo(-s * .24, -s * .5, part, -s * (.58 + random() * .14));
  g.quadraticCurveTo(s * .26, -s * .5, s * .5, -s * .28);
  g.quadraticCurveTo(s * .52, -s * 1.1, 0, -s * 1.1); g.quadraticCurveTo(-s * .52, -s * 1.1, -s * .5, -s * .5);
  g.closePath(); g.fill();
  g.restore();
  // 突き上げた腕とこぶし
  for (const side of arm === 2 ? [-1, 1] : arm === 1 ? [random() < .5 ? -1 : 1] : []) {
    const reach = 1.1 + random() * .9, lean = random() * .8 - .15, sx = x + side * s * .72, sy = y + s * .3;
    const fx = sx + side * s * lean * .5, fy = y - s * (.7 + reach);
    limb([sx, sy, sx + side * s * (.26 + lean * .5), y - s * (.4 + reach * .3), fx, fy], s * .28, sleeve);
    g.fillStyle = skin; g.beginPath(); g.ellipse(fx, fy - s * .08, s * .19, s * .23, side * .3, 0, TAU); g.fill();
  }
}

export function paintCrowdAtlas(g, w, h) {
  const random = rng(2027), cw = w / CROWD_CELL.cols, ch = h / CROWD_CELL.rows, metre = ch / CROWD_CELL.height;
  g.clearRect(0, 0, w, h);
  for (let cell = 0; cell < CROWD_CELL.count; cell++) {
    g.save();
    g.beginPath(); g.rect((cell % CROWD_CELL.cols) * cw + 2, Math.floor(cell / CROWD_CELL.cols) * ch + 2, cw - 4, ch - 4); g.clip();
    g.translate((cell % CROWD_CELL.cols) * cw, Math.floor(cell / CROWD_CELL.cols) * ch);
    const s = metre * .235;
    if (cell >= CROWD_CELL.standing) {
      // 最前列: 足元まで見えるよう、少し間を空けて立つ
      const count = 6;
      for (let i = 0; i < count; i++) {
        const x = cw * (.09 + .82 * (i + (random() - .5) * .34) / (count - 1));
        person(g, random, x, ch - s * (5.05 + random() * .35), s * .96, { arm: random() < .34 ? 1 : 0, vivid: .6, legs: true });
      }
    } else if (cell >= CROWD_CELL.rail) {
      // 上の層の手すり際: 明るい色の服で、腰から上がよく見える
      for (const [row, count] of [[0, 6], [1, 5]]) for (let i = 0; i < count; i++) {
        const x = cw * (.09 + .82 * (i + (random() - .5) * .36) / (count - 1));
        person(g, random, x, ch * (row ? .52 : .36) + (random() - .5) * ch * .07, s,
          { arm: random() < (row ? .08 : .3) ? 1 : 0, vivid: row ? .62 : .35, hang: row === 1 && random() < .8 });
      }
    } else {
      // 奥の列 → 手前の列。左右の端の人は隣の板と重なり、継ぎ目を隠す
      for (const [row, count] of [[0, 6], [1, 7]]) for (let i = 0; i < count; i++) {
        const x = cw * (.1 + .8 * (i + (random() - .5) * .5) / (count - 1));
        const y = ch * (row ? .64 : .42) + (random() - .5) * ch * .12;
        const roll = random();
        person(g, random, x, y, s * (.92 + random() * .16), { arm: roll < .05 ? 2 : roll < .38 ? 1 : 0, vivid: .42 });
      }
    }
    g.restore();
  }
}
