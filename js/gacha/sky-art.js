// 競馬場の空の背景画（canvas 2D のみ）。雲は原作のカットの画面座標(588×1280)のまま描き、
// そのカットのカメラへ正対する板に貼る。形は骨組みの円と線で決め、縁だけをノイズでほぐす。
import { rng, linear, radial, soften, surface, release } from './paint-kit.js';

const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// 細かいほど弱い3段重ねのノイズ（およそ -.5〜.5）
function cloudNoise(seed) {
  const random = rng(seed), table = Float32Array.from({ length: 4096 }, () => random());
  const layer = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
    const sx = u * u * (3 - 2 * u), sy = v * v * (3 - 2 * v);
    const left = Math.imul(xi, 374761393), right = Math.imul(xi + 1, 374761393), upper = Math.imul(yi, 668265263), lower = Math.imul(yi + 1, 668265263);
    const a = table[(left ^ upper) >>> 11 & 4095], b = table[(left ^ lower) >>> 11 & 4095];
    const top = a + (table[(right ^ upper) >>> 11 & 4095] - a) * sx;
    return top + (b + (table[(right ^ lower) >>> 11 & 4095] - b) * sx - top) * sy;
  };
  return (x, y) => layer(x, y) * .56 + layer(x * 2.13 + 9, y * 2.13 + 4) * .28 + layer(x * 4.4 + 3, y * 4.4 + 7) * .16 - .5;
}
// 形の影響が届く画素だけをたどる。area: { left, top, width, height, scale }（左上の座標・画素数・1画素の大きさ）
function eachPixel({ left, top, width, height, scale }, [x0, y0, x1, y1], visit) {
  const i0 = Math.max(0, Math.floor((x0 - left) / scale)), i1 = Math.min(width, Math.ceil((x1 - left) / scale));
  const j0 = Math.max(0, Math.floor((y0 - top) / scale)), j1 = Math.min(height, Math.ceil((y1 - top) / scale));
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) visit(j * width + i, left + (i + .5) * scale, top + (j + .5) * scale);
}
// 先細りの線（[x, y, 太さ] の折れ線）の縁からの深さ(px)。内側が正で、reach より外は求めない
function strokeDepths(strokes, reach, area) {
  const out = new Float32Array(area.width * area.height).fill(-1e9);
  for (const points of strokes) for (let k = 0; k < points.length - 1; k++) {
    const [ax, ay, ar] = points[k], [bx, by, br] = points[k + 1], dx = bx - ax, dy = by - ay, square = dx * dx + dy * dy, far = Math.max(ar, br) + reach;
    eachPixel(area, [Math.min(ax, bx) - far, Math.min(ay, by) - far, Math.max(ax, bx) + far, Math.max(ay, by) + far], (at, x, y) => {
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / square), ex = x - ax - dx * t, ey = y - ay - dy * t;
      const depth = ar + (br - ar) * t - Math.sqrt(ex * ex + ey * ey);
      if (depth > out[at]) out[at] = depth;
    });
  }
  return out;
}
// 積雲の骨組みの円に、上側の縁へ小さなこぶを足す
function billows(puffs, seed) {
  const random = rng(seed * 31 + 7), out = [];
  for (const [x, y, r] of puffs) {
    out.push([x, y, r]);
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (1.02 + (i + random() * .8) / 7 * .96), size = r * (.26 + random() * .3);
      out.push([x + Math.cos(a) * r * .92, y + Math.sin(a) * r * .92, size]);
    }
  }
  return out;
}
// 円どうしが滑らかに溶け合う塊の濃さ（0で外、1を超えると芯）。[dx, dy] だけずらして求められる
function heapDensities(puffs, [dx, dy], area) {
  const out = new Float32Array(area.width * area.height);
  for (const [cx, cy, r] of puffs) {
    const px = cx + dx, py = cy + dy, square = r * r * 1.7, far = Math.sqrt(square);
    eachPixel(area, [px - far, py - far, px + far, py + far], (at, x, y) => {
      const q = 1 - ((x - px) * (x - px) + (y - py) * (y - py)) / square;
      if (q > 0) out[at] += q * q;
    });
  }
  return out;
}

// view: { x, y, width, height } 原作の画面座標での範囲。glows: [x, y, 半径, 色] の明るみ。clouds の種類:
//   strokes: 刷毛で引いた雲。線の束と slant（流れの傾き）、feather（縁のほつれ幅 px）
//   puffs:   積雲。円の集まりと foot（この高さでかすみに溶ける）
export function paintClouds(g, w, h, { view, clouds, glows = [] }) {
  const scale = view.width / w, image = g.createImageData(w, h), data = image.data;
  for (const [index, cloud] of clouds.entries()) {
    const noise = cloudNoise(cloud.seed ?? 11 + index * 17), feather = cloud.feather ?? 30, reach = feather * 1.3;
    const puffs = cloud.puffs && billows(cloud.puffs, cloud.seed ?? index);
    const all = cloud.strokes ? cloud.strokes.flat() : puffs, margin = cloud.strokes ? reach : 0;
    const edge = (axis, sign) => sign * Math.max(...all.map((p) => sign * p[axis] + p[2] * (cloud.strokes ? 1 : 1.5) + margin));
    const x0 = Math.max(0, Math.floor((edge(0, -1) - view.x) / scale)), x1 = Math.min(w, Math.ceil((edge(0, 1) - view.x) / scale));
    const y0 = Math.max(0, Math.floor((edge(1, -1) - view.y) / scale)), y1 = Math.min(h, Math.ceil((edge(1, 1) - view.y) / scale));
    if (x1 <= x0 || y1 <= y0) continue;
    const area = { left: view.x + x0 * scale, top: view.y + y0 * scale, width: x1 - x0, height: y1 - y0, scale };
    // body: 線の深さ、または積雲の濃さ / above: 光の来る側へ少しずらした積雲の濃さ
    const body = cloud.strokes ? strokeDepths(cloud.strokes, reach, area) : heapDensities(puffs, [0, 0], area);
    const above = puffs && heapDensities(puffs, [4, 10], area);
    const cos = Math.cos(cloud.slant ?? 0), sin = Math.sin(cloud.slant ?? 0), strength = cloud.strength ?? 1;
    const [sr, sg, sb] = cloud.shade ?? [128, 188, 246];
    for (let j = y0, at = 0; j < y1; j++) for (let i = x0; i < x1; i++, at++) {
      const x = view.x + (i + .5) * scale, y = view.y + (j + .5) * scale;
      let alpha, light;
      if (cloud.strokes) {
        const depth = body[at];
        if (depth < -reach) continue;
        // 流れに沿って長く、直角方向に細かいノイズで筋を作る
        const along = x * cos + y * sin, across = y * cos - x * sin, drift = noise(along / 120, across / 70) * 30;
        const density = depth / feather * 1.25 + noise(along / 80, (across + drift) / 13) * 1.35 + noise(along / 60 + 7, (across - drift) / 34) * 1.5;
        alpha = smooth(-.4, .8, density); light = clamp(.35 + density * .6);
      } else {
        const heap = body[at];
        if (heap < .05) continue;
        const billow = noise(x / 22, y / 20) * .5 + noise(x / 9 + 5, y / 8) * .2;
        const density = heap + billow * .8;
        alpha = smooth(.12, .62, density) * (1 - smooth(cloud.foot - 34, cloud.foot + 4, y));
        // 上から光が当たり、こぶの下側とくぼみがうっすら青い
        const relief = Math.min(1.6, heap) - Math.min(1.6, above[at]);
        light = clamp(.84 + relief * .3 + billow * .55 - .1 * smooth(.6, 2.2, heap));
      }
      alpha *= strength;
      if (alpha < .004) continue;
      const p = (j * w + i) * 4, below = data[p + 3] / 255 * (1 - alpha), out = alpha + below;
      data[p] = ((sr + (254 - sr) * light) * alpha + data[p] * below) / out;
      data[p + 1] = ((sg + (254 - sg) * light) * alpha + data[p + 1] * below) / out;
      data[p + 2] = ((sb + (254 - sb) * light) * alpha + data[p + 2] * below) / out;
      data[p + 3] = out * 255;
    }
  }
  g.putImageData(image, 0, 0);
  // 雲の後ろの空の明るみ
  g.save(); g.globalCompositeOperation = 'destination-over'; g.scale(1 / scale, 1 / scale); g.translate(-view.x, -view.y);
  for (const [x, y, r, color] of glows) {
    g.fillStyle = radial(g, x, y, r, [[0, `rgba(${color},.9)`], [.35, `rgba(${color},.5)`], [1, `rgba(${color},0)`]]);
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.restore();
}

// 走路を見通すカット（参考 0127–0134）
export const COURSE_SKY = Object.freeze({
  view: { x: -330, y: -40, width: 1030, height: 830 },
  horizon: { view: { x: -330, y: 716, width: 1030, height: 80 } },
  // 仰角(度) → 空の色
  dome: [[90, '#2f7ff0'], [40, '#3f8df6'], [26, '#4a99f8'], [17, '#529ffa'], [12.8, '#61b2fa'], [8, '#7cccfb'], [4, '#9ae9fc'], [1.4, '#aae6f8'], [-1, '#a9dff0']],
  glows: [[240, 700, 230, '168,252,250'], [560, 60, 320, '120,206,250']],
  clouds: [
    { slant: .17, seed: 5, feather: 30, strokes: [
      [[-330, 40, 150], [-60, 34, 92], [70, 56, 46], [200, 82, 22], [330, 104, -8]],
      [[-330, 170, 80], [-60, 158, 52], [30, 158, 30], [140, 164, -10]],
      [[60, 112, 8], [200, 124, 0]],
    ] },
    { slant: -.16, strength: .62, seed: 21, feather: 30, strokes: [[[272, 192, -8], [326, 172, 8], [368, 150, -8]]] },
    { slant: -.2, strength: .3, seed: 31, feather: 40, strokes: [[[20, 306, -4], [90, 296, 12], [170, 296, -4]], [[350, 214, -6], [420, 208, 4]], [[260, 440, -8], [380, 420, 2]]] },
    { slant: -.24, strength: .8, seed: 41, feather: 44, strokes: [[[520, 178, -14], [600, 142, 26], [700, 110, 46]], [[540, 60, -20], [640, 30, 20]]] },
    { shade: [160, 190, 246], strength: .74, seed: 8, foot: 372, puffs: [[512, 346, 11], [538, 334, 17], [568, 326, 22], [606, 330, 26], [650, 326, 30]] },
    { shade: [186, 226, 251], strength: .88, seed: 17, foot: 780, puffs: [[398, 758, 12], [424, 748, 17], [452, 742, 20], [486, 730, 24], [508, 708, 20], [530, 684, 22], [560, 676, 24], [594, 682, 28], [520, 744, 30], [560, 724, 34], [602, 736, 40], [644, 700, 38]] },
    { shade: [196, 240, 251], strength: .8, seed: 29, foot: 776, puffs: [[212, 744, 13], [228, 724, 15], [246, 714, 15], [262, 728, 13], [242, 744, 20]] },
  ],
});

// 空の地色。canvas の上端が真上、下端が真下
export function paintDome(g, w, h, stops) {
  g.fillStyle = linear(g, 0, 0, 0, h, stops.map(([elevation, color]) => [(90 - elevation) / 180, color]));
  g.fillRect(0, 0, w, h);
}

// 走路の先の並木・照明塔・生け垣（参考 0133 の画面座標）
export function paintCourseHorizon(g, w, h, view) {
  const random = rng(60), s = w / view.width;
  g.save(); g.scale(s, s); g.translate(-view.x, -view.y);
  const { x: left, width } = view, right = left + width;
  // 樹冠は、陰の塊に光の当たった葉の塊を重ねて描く。奥の並木ほど空の色に溶ける
  const blob = (x, y, rx, ry, color) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
  const grove = (base, height, [shade, body, light], step, wave) => {
    for (let x = left; x < right; x += step * (.7 + random() * .6)) {
      const r = step * (.62 + random() * .3), top = base - height * (.7 + .22 * Math.sin(x * wave + base) + random() * .2);
      g.fillStyle = shade; g.fillRect(x - r * 1.1, top + r * .7, r * 2.2, base - top);
      blob(x, top + r * .75, r * 1.1, r * .95, shade);
      for (let i = 0; i < 6; i++) {
        const a = random() * Math.PI * 2, d = random() * r * .7;
        blob(x + Math.cos(a) * d, top + r * .6 + Math.sin(a) * d * .7, r * (.3 + random() * .28), r * (.26 + random() * .2), body);
      }
      for (let i = 0; i < 4; i++) blob(x - r * .15 + (random() - .5) * r, top + r * (.1 + random() * .4), r * (.2 + random() * .2), r * (.14 + random() * .14), light);
    }
  };
  grove(780, 27, ['#5a9fa6', '#6db3b4', '#8bcfc8'], 11, .021);
  grove(781, 21, ['#47867c', '#5ca291', '#7fc6ab'], 9, .034);
  // 太陽の側は、光がにじんで明るい
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = radial(g, 268, 734, 120, [[0, 'rgba(176,250,240,.5)'], [1, 'rgba(176,250,240,0)']]); g.fillRect(left, 700, width, 100);
  g.fillStyle = linear(g, 0, 758, 0, 780, [[0, 'rgba(74,132,104,0)'], [1, 'rgba(74,132,96,.62)']]); g.fillRect(left, 758, width, 24);
  g.globalCompositeOperation = 'source-over';
  // 照明塔
  const pole = (x, top, width, head) => {
    g.fillStyle = '#5f8fae'; g.fillRect(x - .9, top, 1.8, 778 - top);
    g.fillStyle = head; g.fillRect(x - width / 2, top - 2, width, 15);
  };
  pole(264, 727, 4.4, '#4e62a8'); pole(295, 746, 6, '#8d7fc0'); pole(326, 748, 6.4, '#8a74bb'); pole(577, 749, 4.6, '#5b67b4');
  g.fillStyle = '#6aa3b6'; g.fillRect(293.6, 752, 2.4, 24); g.fillRect(324.6, 754, 2.4, 22);
  // 生け垣と、その向こうの内馬場
  g.fillStyle = linear(g, 0, 774, 0, 792, [[0, '#5b9c7e'], [.4, '#4a8a66'], [1, '#478551']]);
  g.fillRect(left, 776, width, 18);
  g.fillStyle = '#6cb38c'; g.fillRect(279, 775, 100, 4); g.fillStyle = '#549a6c'; g.fillRect(279, 779, 100, 8);
  g.fillStyle = '#3a6a78'; g.fillRect(474, 778.6, 48, 2);
  g.fillStyle = linear(g, 0, 784, 0, 792, [[0, '#7d9378'], [1, '#8d8a74']]); g.fillRect(372, 785, right - 372, 9);
  g.restore();
}

// ---------- ゲートの空 ----------
// 原作のコマから格子状に採った色を滑らかにつないで塗る。rows: [画面のy, [左端から右端まで等間隔の色]]
function paintField(g, w, h, { view, rows }) {
  const columns = rows[0][1].length, lines = Math.ceil(view.height / 8), random = rng(4);
  const canvas = surface(columns * 8, lines);
  const c = canvas.getContext('2d'), image = c.createImageData(canvas.width, lines);
  for (let j = 0; j < lines; j++) {
    const y = view.y + (j + .5) * 8;
    let k = 0; while (k < rows.length - 2 && rows[k + 1][0] < y) k++;
    const t = smooth(0, 1, (y - rows[k][0]) / (rows[k + 1][0] - rows[k][0])) * .5 + clamp((y - rows[k][0]) / (rows[k + 1][0] - rows[k][0])) * .5;
    for (let i = 0; i < canvas.width; i++) {
      const x = clamp((i + .5) / canvas.width) * (columns - 1), n = Math.min(columns - 2, Math.floor(x)), u = x - n, at = (j * canvas.width + i) * 4;
      for (let q = 0; q < 3; q++) {
        const mix = (row) => row[1][n][q] + (row[1][n + 1][q] - row[1][n][q]) * u;
        image.data[at + q] = mix(rows[k]) + (mix(rows[k + 1]) - mix(rows[k])) * t + random() * .9;
      }
      image.data[at + 3] = 255;
    }
  }
  c.putImageData(image, 0, 0);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, 0, 0, w, h);
  release(canvas);
}

// 全景（参考 0138–0156）。右上の太陽から左下へ光の筋が伸び、ゲートの向こうは白くかすむ
export const WIDE_SKY = Object.freeze({
  view: { x: -76, y: -20, width: 740, height: 760 },
  sun: [541, 130],
  dome: [[90, '#2584f8'], [56, '#38a4f8'], [40, '#4fd0fa'], [24, '#68d6fb'], [10, '#76b2f8'], [4, '#eaf4f9'], [0, '#f0faf5']],
  rows: [
    [0, [[31, 132, 250], [38, 147, 248], [45, 160, 249], [72, 189, 250], [103, 221, 252], [116, 235, 252]]],
    [100, [[36, 142, 248], [43, 155, 249], [60, 183, 249], [90, 213, 250], [130, 240, 252], [160, 250, 253]]],
    [200, [[48, 165, 248], [58, 182, 249], [72, 200, 249], [98, 223, 250], [130, 245, 252], [142, 247, 252]]],
    [300, [[60, 186, 248], [68, 196, 249], [80, 214, 250], [99, 229, 251], [112, 236, 250], [108, 238, 251]]],
    [400, [[78, 204, 250], [83, 210, 251], [89, 220, 251], [97, 234, 250], [101, 231, 251], [114, 237, 251]]],
    [470, [[90, 209, 251], [94, 214, 251], [100, 221, 250], [105, 230, 251], [110, 232, 252], [115, 236, 250]]],
    [515, [[98, 204, 251], [100, 206, 251], [104, 206, 250], [110, 212, 251], [112, 220, 251], [116, 226, 250]]],
    [555, [[104, 184, 250], [106, 180, 250], [108, 176, 250], [110, 178, 250], [112, 186, 250], [114, 194, 250]]],
    [595, [[118, 184, 248], [118, 180, 248], [118, 178, 248], [120, 180, 248], [124, 186, 249], [126, 192, 249]]],
    [625, [[148, 204, 246], [148, 200, 246], [148, 198, 245], [150, 200, 245], [154, 204, 246], [156, 208, 246]]],
    [648, [[196, 224, 245], [196, 222, 245], [196, 222, 244], [198, 223, 244], [200, 225, 245], [202, 227, 245]]],
    [675, [[236, 246, 249], [236, 246, 249], [237, 246, 249], [237, 246, 249], [238, 247, 249], [238, 247, 249]]],
    [740, [[240, 250, 245], [240, 250, 245], [240, 250, 245], [240, 250, 245], [240, 250, 245], [240, 250, 245]]],
  ],
  clouds: [
    { slant: .16, seed: 5, feather: 27, strokes: [
      [[-90, 112, 64], [0, 114, 52], [56, 127, 29], [130, 139, 18], [200, 149, 11], [256, 160, 3], [304, 172, -8]],
      [[-90, 144, 50], [0, 144, 44], [50, 152, 26], [96, 162, 12], [140, 170, -4]],
      [[-90, 172, 58], [0, 170, 42], [60, 174, 17], [120, 181, 7], [200, 187, -4]],
      [[-90, 214, 28], [0, 212, 23], [60, 211, 13], [120, 216, 3], [152, 219, -6]],
    ] },
    { slant: .1, seed: 19, strength: .4, feather: 20, strokes: [[[178, 46, -2], [200, 44, 8], [226, 52, 9], [240, 60, -2]], [[186, 74, -2], [204, 78, 8], [222, 84, -2]]] },
    { slant: -.16, seed: 23, strength: .62, feather: 24, strokes: [[[436, 238, -8], [480, 227, 8], [540, 217, 11], [600, 217, 15], [680, 220, 18]]] },
    { shade: [150, 222, 250], strength: .92, seed: 37, foot: 374, puffs: [[432, 366, 7], [450, 360, 10], [472, 352, 13], [496, 346, 15], [518, 344, 13], [540, 350, 11], [562, 355, 8], [584, 360, 6]] },
    { slant: -.12, seed: 38, strength: .7, feather: 16, strokes: [[[420, 368, -4], [470, 364, 8], [540, 358, 8], [606, 352, -5]]] },
    { slant: .1, seed: 43, strength: .96, feather: 16, strokes: [[[-90, 392, 20], [-10, 396, 17], [30, 402, 8], [84, 409, -6]]] },
    { slant: .06, seed: 51, strength: .42, feather: 26, strokes: [[[-90, 262, 26], [8, 262, 13], [40, 264, -6]]] },
    { shade: [176, 214, 250], strength: .9, seed: 63, foot: 660, puffs: [[-20, 640, 20], [6, 630, 16], [30, 640, 12], [436, 640, 9], [462, 626, 16], [492, 622, 15], [520, 632, 15], [548, 636, 12]] },
  ],
});
export function paintWideSky(g, w, h) {
  paintField(g, w, h, WIDE_SKY);
  // 雲の輪郭は柔らかいので、半分の細かさで描いて滑らかに引き伸ばす
  const clouds = surface(w >> 1, h >> 1);
  paintClouds(clouds.getContext('2d'), clouds.width, clouds.height, WIDE_SKY);
  g.drawImage(clouds, 0, 0, w, h);
  release(clouds);
}
// 太陽と光の筋だけの重ね絵。白飛びが引いた後に浮かび上がるので、空とは別に持つ
export function paintWideSun(g, w, h) {
  const { view, sun: [sx, sy] } = WIDE_SKY, s = w / view.width, random = rng(12);
  const place = (c) => { c.scale(s, s); c.translate(-view.x, -view.y); };
  // 光の筋: 太陽から左下へ細く伸び、途中でいちど明るく膨らんでから、広がって消える
  const band = (c, points, color) => {
    const left = [], right = [];
    points.forEach(([x, y, half], i) => {
      const [ax, ay] = points[Math.max(0, i - 1)], [bx, by] = points[Math.min(points.length - 1, i + 1)], k = half / Math.hypot(bx - ax, by - ay);
      left.push([x - (by - ay) * k, y + (bx - ax) * k]); right.unshift([x + (by - ay) * k, y - (bx - ax) * k]);
    });
    c.fillStyle = color; c.beginPath(); for (const [x, y] of [...left, ...right]) c.lineTo(x, y); c.closePath(); c.fill();
  };
  soften(g, w, h, 9 * s, (c) => {
    place(c);
    band(c, [[sx - 20, sy + 10, 34], [430, 184, 17], [345, 215, 13], [285, 240, 17], [190, 288, 20], [70, 340, 24]],
      linear(c, sx, sy, 70, 340, [[0, 'rgba(214,255,255,.5)'], [.3, 'rgba(190,250,255,.5)'], [.52, 'rgba(178,246,255,.52)'], [.72, 'rgba(150,232,255,.24)'], [1, 'rgba(150,232,255,0)']]));
  });
  soften(g, w, h, 3 * s, (c) => {
    place(c);
    band(c, [[sx - 40, sy + 16, 13], [430, 183, 6], [350, 213, 5], [305, 230, 8], [262, 250, 5], [200, 280, 1]],
      linear(c, sx, sy, 200, 280, [[0, 'rgba(255,255,255,.75)'], [.4, 'rgba(226,255,255,.42)'], [.66, 'rgba(236,255,255,.62)'], [1, 'rgba(220,252,255,0)']]));
  });
  // 太陽: 広いにじみ・小さな芯・左上へ長く伸びる不ぞろいの光条
  g.save(); place(g);
  g.fillStyle = radial(g, sx, sy, 190, [[0, 'rgba(232,255,255,.95)'], [.14, 'rgba(214,255,255,.7)'], [.4, 'rgba(172,250,255,.3)'], [1, 'rgba(160,248,255,0)']]); g.fillRect(sx - 190, sy - 190, 380, 380);
  g.restore();
  soften(g, w, h, 1.6 * s, (c) => {
    place(c);
    for (let i = 0; i < 17; i++) {
      const a = i / 17 * Math.PI * 2 + (random() - .5) * .34, up = Math.max(0, Math.cos(a + 2.2)), length = 34 + random() * 40 + up * 62, half = .03 + random() * .045;
      c.fillStyle = radial(c, sx, sy, length, [[0, 'rgba(255,255,255,1)'], [.45, 'rgba(250,255,255,.6)'], [1, 'rgba(230,255,255,0)']]);
      c.beginPath(); c.moveTo(sx + Math.cos(a) * length, sy + Math.sin(a) * length); c.lineTo(sx + Math.cos(a + half * 4) * 15, sy + Math.sin(a + half * 4) * 15); c.lineTo(sx + Math.cos(a - half * 4) * 15, sy + Math.sin(a - half * 4) * 15); c.closePath(); c.fill();
    }
  });
  g.save(); place(g);
  g.fillStyle = radial(g, sx, sy, 40, [[0, '#ffffff'], [.3, 'rgba(255,255,255,.96)'], [.6, 'rgba(250,255,255,.5)'], [1, 'rgba(240,255,255,0)']]); g.fillRect(sx - 40, sy - 40, 80, 80);
  g.restore();
}

// 扉の前を横切るカット（参考 0158–0221）。右ほど明るい青で、扉の高さから下は白い霧に溶ける。
// カメラの向きが動くぶん、画面の左右より広く描く
export const PASS_SKY = Object.freeze({
  view: { x: -170, y: -30, width: 940, height: 780 },
  dome: [[90, '#4a6cf4'], [44, '#6892fa'], [30, '#6fa0fa'], [20, '#7cb4fa'], [16, '#b7f1fb'], [13, '#f1f4fc'], [0, '#f1f4fc']],
  rows: [
    [0, [[92, 134, 248], [84, 124, 248], [96, 138, 249], [114, 158, 250], [136, 184, 250], [156, 208, 252]]],
    [60, [[86, 124, 247], [75, 110, 247], [82, 122, 248], [98, 142, 250], [116, 164, 250], [138, 188, 251]]],
    [150, [[84, 122, 247], [73, 108, 247], [78, 118, 248], [92, 136, 249], [108, 156, 250], [128, 180, 251]]],
    [240, [[88, 126, 248], [80, 118, 248], [86, 126, 249], [94, 136, 249], [106, 152, 250], [122, 172, 250]]],
    [320, [[94, 132, 248], [90, 127, 248], [93, 131, 249], [97, 135, 249], [104, 145, 250], [114, 160, 250]]],
    [400, [[100, 134, 248], [98, 133, 248], [99, 134, 249], [101, 136, 249], [105, 141, 249], [110, 150, 250]]],
    [460, [[108, 143, 249], [107, 141, 249], [107, 141, 249], [108, 142, 249], [111, 146, 249], [116, 154, 250]]],
    [510, [[122, 165, 250], [122, 164, 250], [122, 164, 250], [123, 165, 250], [124, 167, 250], [128, 173, 251]]],
    [555, [[142, 195, 251], [142, 195, 251], [142, 195, 251], [142, 195, 251], [143, 196, 251], [147, 203, 252]]],
    [600, [[172, 221, 252], [172, 221, 252], [172, 221, 252], [172, 221, 252], [173, 222, 252], [176, 225, 253]]],
    [640, [[196, 236, 253], [196, 236, 253], [196, 236, 253], [196, 236, 253], [196, 236, 253], [199, 238, 253]]],
    [690, [[230, 240, 252], [230, 240, 252], [230, 240, 252], [230, 240, 252], [230, 240, 252], [231, 241, 252]]],
    [750, [[241, 244, 252], [241, 244, 252], [241, 244, 252], [241, 244, 252], [241, 244, 252], [241, 244, 252]]],
  ],
});
// 横へ長く引き伸ばした薄い筋雲。引き伸ばした粒の細かい濃淡を重ね、濃いところほど白くする
function paintCirrus(g, w, h, { view }) {
  const W = Math.round(view.width / 2), H = 150, random = rng(31), SIZE = 64, grid = Float64Array.from({ length: SIZE * SIZE }, () => random());
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j), at = (a, b) => grid[(b & SIZE - 1) * SIZE + (a & SIZE - 1)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const canvas = surface(W, H), c = canvas.getContext('2d'), image = c.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // 右上がりの流れに沿って引き伸ばし、別の濃淡で少し波打たせる
    const along = (x - y * .2) / 74, across = (y + x * .13) / 19 + noise(x / 52, y / 34 + 9) * 1.1;
    let sum = 0, gain = .5;
    for (let k = 0, f = 1; k < 5; k++, f *= 2.03, gain *= .5) sum += noise(along * f + k * 7.3, across * f + k * 3.1) * gain;
    const dense = smooth(.3, .8, sum + (noise(x / 80 + 4, y / 48 + 2) - .5) * .5) * smooth(0, 1, (H - y) / (H * .5)), at = (y * W + x) * 4;
    image.data[at] = 136 + dense * 50; image.data[at + 1] = 200 + dense * 46; image.data[at + 2] = 253; image.data[at + 3] = dense * 225;
  }
  c.putImageData(image, 0, 0);
  g.drawImage(canvas, 0, 0, w, h * (H * 2) / view.height);
  release(canvas);
}
export const paintPassSky = (g, w, h) => { paintField(g, w, h, PASS_SKY); paintCirrus(g, w, h, PASS_SKY); };

// ---------- 発走の遠景（参考 0240・0243–0252）----------
// ゲートの向こうの並木・塔・生け垣・雲を、横につながる帯に描く。帯はカメラを囲む円筒に貼り、60度ごとに繰り返す。
// 横は1度 = width / 60 px、縦は tan(仰角) に比例させる（円筒に貼ると、どの方向でも直線がまっすぐに見える）
export const LAUNCH_BELT = Object.freeze({ width: 2048, span: 60, low: -.02, high: .25 });
export const LAUNCH_SKY = Object.freeze([[90, '#5fa4f8'], [40, '#74b4fa'], [16, '#86c3fc'], [8, '#84c6fb'], [2, '#80c9f8'], [0, '#7cc4e8']]);
const beltScale = LAUNCH_BELT.width / (LAUNCH_BELT.span * Math.PI / 180);
export const launchBeltHeight = Math.round((LAUNCH_BELT.high - LAUNCH_BELT.low) * beltScale);
export function paintLaunchBelt(g, w, h) {
  const random = rng(2027), pick = (a, b) => a + random() * (b - a);
  const X = (degrees) => ((degrees / LAUNCH_BELT.span + 1.5) % 1) * w, Y = (tangent) => (LAUNCH_BELT.high - tangent) * beltScale;
  // 左右の端をまたぐ絵は、反対側にも描く
  const wrap = (c, x, reach, draw) => { for (const dx of [-w, 0, w]) if (x + dx + reach > 0 && x + dx - reach < w) { c.save(); c.translate(x + dx, 0); draw(c); c.restore(); } };
  // 積雲: 並木の上にわき立つ、輪郭の柔らかい雲
  const sky = surface(w >> 1, h >> 1);
  const heap = (degrees, foot, size, shade, strength, seed) => {
    const noise = rng(seed), x = X(degrees), y = Y(foot), puffs = [];
    for (let i = 0; i < 6; i++) { const u = i / 5 * 2 - 1; puffs.push([x + u * size, y - size * .06, size * (.3 + noise() * .1)]); }
    for (let i = 0; i < 6; i++) { const u = i / 5 * 2 - 1; puffs.push([x + u * size * .72 + size * (noise() - .5) * .16, y - size * (.34 + (1 - u * u) * .34 + noise() * .16), size * (.22 + noise() * .12) * (1 - u * u * .3)]); }
    return { puffs, foot: y + size * .1, shade, strength, seed };
  };
  paintClouds(sky.getContext('2d'), sky.width, sky.height, { view: { x: 0, y: 0, width: w, height: h }, clouds: [
    heap(12, .07, 120, [168, 200, 250], .86, 71), heap(-13, .08, 92, [168, 202, 250], .8, 72), heap(-27, .074, 150, [164, 198, 250], .86, 78), heap(24, .074, 104, [172, 204, 250], .76, 74),
  ] });
  g.drawImage(sky, 0, 0, w, h);
  release(sky);
  // 並木の高さ（tan 仰角）。左は高く、塔の間は空が抜けるほど低い
  const crownAt = (degrees) => {
    const wave = .079 + .011 * Math.sin(degrees * .73 + 1.1) + .008 * Math.sin(degrees * 1.9 + .4);
    const dip = Math.exp(-(((degrees + 1.6) / 2.5) ** 2)) * .034 + Math.exp(-(((degrees - 2.4) / 2) ** 2)) * .022;
    return wave - dip;
  };
  // 塔: 二本脚の鉄骨の上に、赤茶の小屋が載る
  const tower = (c, degrees, top, size) => wrap(c, X(degrees), size * 2, (d) => {
    const y = Y(top), foot = Y(.012), half = size * .4;
    d.strokeStyle = '#9fb4c4'; d.lineWidth = size * .055;
    for (const s of [-1, 1]) { d.beginPath(); d.moveTo(s * half * .82, y + size * 1.1); d.lineTo(s * half * .82, foot); d.moveTo(s * half * .3, y + size * 1.1); d.lineTo(s * half * .3, foot); d.stroke(); }
    d.lineWidth = size * .035;
    for (let k = 0; k < 9; k++) for (const s of [-1, 1]) {
      const a = y + size * (1.1 + k * .42); if (a > foot) break;
      d.beginPath(); d.moveTo(s * half * .82, a); d.lineTo(s * half * .3, a + size * .42); d.moveTo(s * half * .3, a); d.lineTo(s * half * .82, a + size * .42); d.stroke();
    }
    d.fillStyle = '#8b6f86'; d.fillRect(-half * .86, y + size * .72, half * 1.72, size * .42);
    d.fillStyle = linear(d, 0, y + size * .1, 0, y + size * .84, [[0, '#a4656f'], [1, '#8a5a68']]); d.fillRect(-half, y + size * .1, half * 2, size * .74);
    d.fillStyle = '#5b8fc4'; d.fillRect(-half * .28, y + size * .2, half * 1.02, size * .52); d.fillStyle = '#86b6dc'; d.fillRect(-half * .2, y + size * .24, half * .36, size * .42);
    d.fillStyle = '#c98a94'; d.fillRect(-half * 1.2, y, half * 2.4, size * .14);
  });
  // 並木: 小さな葉の房を積み上げて、縁のでこぼこした樹冠を作る。上は日を受けて明るく、下ほど濃く沈む
  const ramp = (tones, t) => {
    const k = clamp(t) * (tones.length - 1), i = Math.min(tones.length - 2, Math.floor(k)), u = k - i;
    return tones[i].map((v, q) => Math.round(v + (tones[i + 1][q] - v) * u)).join(',');
  };
  const grove = (c, lift, step, tones) => {
    const leaf = Array.from({ length: 33 }, (_, i) => `rgba(${ramp(tones, i / 32)},.8)`);
    for (let x = 0; x < w; x += step * pick(.5, .86)) {
      const degrees = (x / w - .5) * LAUNCH_BELT.span, half = step * pick(.5, .74), top = Y(crownAt(degrees) * lift + pick(-.007, .007)), foot = Y(.026), tall = Math.min(foot - top, half * pick(1.5, 1.9));
      const dabs = [];
      for (let i = 0; i < 96; i++) {
        const a = random() * Math.PI * 2, d = Math.sqrt(random()), u = Math.cos(a) * d, v = Math.sin(a) * d;
        dabs.push([u * half * .86, top + tall * (.5 + v * .46), half * pick(.13, .27), clamp(.46 + v * .54 + u * .1 + pick(-.17, .17))]);
      }
      dabs.sort((p, q) => q[1] - p[1] + (random() - .5) * half * .5);
      wrap(c, x, half * 1.4, (d) => {
        d.fillStyle = linear(d, 0, top + tall * .3, 0, foot, [[0, `rgb(${ramp(tones, .55)})`], [1, `rgb(${ramp(tones, 1)})`]]);
        d.beginPath(); d.ellipse(0, top + tall * .56, half * .84, tall * .46, 0, 0, Math.PI * 2); d.fill(); d.fillRect(-half * .84, top + tall * .56, half * 1.68, foot - top);
        for (const [dx, dy, r, t] of dabs) {
          d.fillStyle = leaf[Math.round(t * 32)]; d.beginPath(); d.arc(dx, dy, r, 0, Math.PI * 2); d.fill();
        }
      });
    }
  };
  soften(g, w, h, 3.1, (c) => grove(c, 1.06, 92, [[128, 204, 184], [98, 180, 158], [72, 154, 130], [50, 126, 102]]));
  soften(g, w, h, 1.6, (c) => { tower(c, -4.1, .1, 36); tower(c, 1.35, .089, 35); tower(c, 21, .1, 34); });
  soften(g, w, h, 3.1, (c) => grove(c, .84, 80, [[104, 192, 142], [70, 158, 112], [42, 124, 84], [26, 92, 62]]));
  // 並木の根元の茂み
  g.fillStyle = linear(g, 0, Y(.05), 0, Y(.03), [[0, 'rgba(20,78,52,0)'], [1, 'rgba(20,78,52,.85)']]); g.fillRect(0, Y(.05), w, Y(.03) - Y(.05) + 1);
  // 生け垣: 角の丸い長い箱。上の縁に日が当たり、葉のざらつきがある
  const hedge = (top, bottom, segments, [lit, face, deep]) => {
    for (const [from, to] of segments) {
      const x0 = X(from), span = (to - from) / LAUNCH_BELT.span * w;
      wrap(g, x0 + span / 2, span / 2 + 8, (d) => {
        d.fillStyle = linear(d, 0, Y(top), 0, Y(bottom), [[0, lit], [.16, face], [.7, face], [1, deep]]);
        d.beginPath(); d.roundRect(-span / 2, Y(top), span, Y(bottom) - Y(top) + 3, [7, 7, 0, 0]); d.fill();
      });
    }
  };
  hedge(.037, .013, [[-31, -19], [-18.6, -7.6], [-7.2, 5.4], [5.8, 15.6], [16, 31]], ['#6fbf78', '#3f8f56', '#1c5a3a']);
  hedge(.018, .004, [[-31, 31]], ['#5cae66', '#377f4c', '#1d5a3b']);
  // ざらつきは短い帯に描いて、横へ並べる（端をまたぐ粒は反対側にも描く）
  const grain = surface(w >> 2, Math.ceil(Y(.002) - Y(.038))), leaves = grain.getContext('2d'), top = Y(.038);
  for (let i = 0; i < 1300; i++) {
    const x = random() * grain.width, y = Y(pick(.004, .036)) - top, up = random() < .5;
    leaves.fillStyle = up ? `rgba(130,206,132,${pick(.1, .34).toFixed(2)})` : `rgba(18,74,46,${pick(.1, .36).toFixed(2)})`;
    const rx = pick(1, 2.6), ry = pick(.7, 1.5), turn = pick(-.6, .6);
    for (const dx of x < 3 ? [0, grain.width] : x > grain.width - 3 ? [0, -grain.width] : [0]) { leaves.beginPath(); leaves.ellipse(x + dx, y, rx, ry, turn, 0, Math.PI * 2); leaves.fill(); }
  }
  for (let x = 0; x < w; x += grain.width) g.drawImage(grain, x, top);
  release(grain);
  // 白い柵と、その手前の土の通路
  g.fillStyle = 'rgba(206,232,214,.8)'; g.fillRect(0, Y(.0086), w, 1.6);
  g.fillStyle = linear(g, 0, Y(.004), 0, Y(-.004), [[0, '#7c8f66'], [.4, '#8f9a72'], [1, '#6f9a52']]); g.fillRect(0, Y(.004), w, h - Y(.004));
}

// 駆け込みのカットで、走路の左に連なる生け垣と、その手前の白い柵（参考 0252・0932）
export function paintHedge(g, w, h) {
  const random = rng(93), pick = (a, b) => a + random() * (b - a);
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#4a8a3c'], [.1, '#2c6f30'], [.22, '#186022'], [.44, '#155b20'], [.75, '#1b5e24'], [1, '#22642a']]); g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const x = random() * w, y = random() * h, lit = y < h * .16 ? random() < .7 : random() < .42, r = pick(1.6, 4.6);
    g.fillStyle = lit ? `rgba(74,140,62,${pick(.08, .34).toFixed(2)})` : `rgba(8,58,22,${pick(.1, .4).toFixed(2)})`;
    for (const dx of [-w, 0, w]) { g.beginPath(); g.ellipse(x + dx, y, r, r * .62, random() * 3, 0, 7); g.fill(); }
  }
  g.fillStyle = '#7f987a'; g.fillRect(0, h * .47, w, h * .035);
  g.fillStyle = '#3e6340'; g.fillRect(0, h * .505, w, h * .02);
}

// ---------- 走路の芝 ----------
// 明暗の葉を描いた倍率の絵（128 = 等倍）。上下左右の端がつながる
export function paintTurf(g, w, h) {
  const random = rng(20270101);
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const x = random() * w, y = random() * h, r = w * (.04 + random() * .1), up = random() < .5;
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      g.fillStyle = radial(g, x + ox, y + oy, r, [[0, up ? 'rgba(160,152,132,.34)' : 'rgba(92,102,104,.34)'], [1, 'rgba(128,128,128,0)']]); g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  const tones = ['168,160,132', '96,104,104', '190,178,140', '84,94,98', '150,146,130', '108,114,110'];
  g.lineCap = 'round';
  for (let i = 0; i < 9000; i++) {
    const x = random() * w, y = random() * h, length = 9 + random() * 22, lean = (random() - .5) * 14;
    g.strokeStyle = `rgba(${tones[Math.floor(random() * tones.length)]},${(.35 + random() * .5).toFixed(2)})`;
    g.lineWidth = 1.4 + random() * 2;
    for (const oy of y - length < 0 ? [0, h] : [0]) for (const ox of x < 14 ? [0, w] : x > w - 14 ? [0, -w] : [0]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + lean * .2, y + oy - length * .6, x + ox + lean, y + oy - length); g.stroke();
    }
  }
}
