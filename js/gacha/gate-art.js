// スタートゲートの手描きテクスチャ（canvas 2D のみ。THREE には依存しない純粋な描画関数）
// 参考: movie/frames 0155（全景）・0190（紋章）・0208（看板）・0214 / 0597（銀の扉）・0220 / 0240（金の扉）
// 座標の単位は m。原作のコマからカメラを逆算し、正面から見た図に直してなぞった値をそのまま使う
import { rng, linear, radial, soften } from './paint-kit.js';
const TAU = Math.PI * 2;

// Catmull-Rom で点を滑らかに結ぶ。3番目以降の値（太さ）も一緒に補間する
function curve(points, samples = 10, closed = false) {
  const n = points.length, out = [], at = (i) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    for (let k = 0; k < samples; k++) {
      const t = k / samples, t2 = t * t, t3 = t2 * t;
      out.push(b.map((_, j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)));
    }
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}
function polygon(points) {
  const path = new Path2D();
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  return path;
}
// 太さの変わる帯の輪郭。points: [x, y, 太さ]
function band(points, samples = 10) {
  const spine = curve(points, samples), left = [], right = [], last = spine.length - 1;
  spine.forEach(([x, y, w], i) => {
    const a = spine[Math.max(0, i - 1)], b = spine[Math.min(last, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, half = Math.max(.001, w) / 2;
    left.push([x - dy / len * half, y + dx / len * half]); right.push([x + dy / len * half, y - dx / len * half]);
  });
  return polygon([...left, ...right.reverse()]);
}

// 鋳物の浮き彫り。上から光が当たり、上の縁が明るく、下の縁が陰る。size: 丸みの幅
// 丸みは [線の太さ, ずらす量, 濃さ] を重ねて作る。画面いっぱいに写る扉では、段が見えないよう細かく刻む
const ROUND = [[.95, .22, .26], [.55, .16, .34], [.24, .07, .62]];
const ROUND_FINE = Array.from({ length: 9 }, (_, i) => [.98 - i * .102, .225 - i * .021, .09 + i * .02]);
function relief(g, path, { base, light, dark, shadow, fine }, size) {
  if (shadow) {
    g.save(); g.globalCompositeOperation = 'source-atop'; g.translate(size * .12, size * .34); g.fillStyle = shadow; g.fill(path); g.restore();
  }
  g.fillStyle = base; g.fill(path);
  g.save(); g.clip(path); g.lineJoin = 'round';
  for (const [color, sign] of [[dark, -1], [light, 1]]) {
    g.strokeStyle = color;
    for (const [width, offset, alpha] of fine ? ROUND_FINE : ROUND) {
      g.save(); g.globalAlpha = alpha; g.translate(sign * size * offset * .3, sign * size * offset); g.lineWidth = size * width; g.stroke(path); g.restore();
    }
  }
  g.restore();
}

// ---------- 扉 ----------
// 右の扉1枚。u は合わせ目(0)から蝶番(1)、h は柱の座からの高さ。左の扉は UV を反転して使う
// bottom・top は絵の中の高さ、foot・peak はそれを立てる高さ（柱の座から）。fold は合わせ目が手前へ出る量
export const GATE_LEAF = Object.freeze({ length: .93, bottom: .1, top: 2.5, foot: -.02, peak: 2.44, half: .665, fold: .65 });
const STEEL = {
  body: [[0, '#9fa1ad'], [.24, '#8b8d97'], [.36, '#76797e'], [.56, '#6b6f72'], [.8, '#5b5f61'], [1, '#54585b']],
  light: '#bcc3bf', dark: '#373c3f', shadow: 'rgba(18,34,28,.55)', panel: ['#41684f', '#3d6550', '#375d48'],
  wire: '#878a90', wireLight: '#b2b5ba', wireDark: '#55595e', edge: '#2c2e33', shine: '#b4b9b4',
};
const PALETTES = {
  silver: STEEL,
  gold: {
    body: [[0, '#dccb26'], [.3, '#c6b51c'], [.52, '#b6a516'], [.8, '#a29212'], [1, '#958510']],
    light: '#f6ee68', dark: '#5f4c06', shadow: 'rgba(16,30,24,.6)', panel: ['#527557', '#4b6d53', '#41624b'],
    wire: '#a08f1a', wireLight: '#d8ca3e', wireDark: '#62560a', edge: '#443b07', shine: '#f8ee60',
  },
  // 色は後から付けるので、明るさだけを持つ灰色で描く（鏡板は彩度で見分ける）
  rainbow: { ...STEEL, body: [[0, '#a4a4a4'], [.5, '#989898'], [1, '#8c8c8c']], light: '#f4f4f4', dark: '#4e4e4e', shadow: 'rgba(12,26,22,.6)', panel: ['#42625f', '#3c5a56', '#334d47'],
    wire: '#8e8e8e', wireLight: '#d8d8d8', wireDark: '#525252', edge: '#343434', shine: '#f0f0f0' },
};
// 虹の扉の地の色。上端から下端へ並べた帯で、灰色で描いた扉への色付けは gate-model のシェーダーがする
const RAINBOW = [[0, '#b43ce8'], [.12, '#8f5cf6'], [.24, '#3ea2ff'], [.37, '#1fd8f0'], [.5, '#22d88a'], [.62, '#b4e63c'], [.72, '#ffd02a'], [.84, '#ff7e30'], [1, '#ff3a60']];
export function paintGildInk(g, w, h) { g.fillStyle = linear(g, 0, 0, 0, h, RAINBOW); g.fillRect(0, 0, w, h); }

export function paintGateLeaf(g, w, h, kind = 'silver') {
  const { length, bottom, top } = GATE_LEAF, pal = PALETTES[kind], S = w / length;
  g.clearRect(0, 0, w, h);
  g.save(); g.scale(S, h / (top - bottom));
  const L = ([u, y, width]) => (width === undefined ? [u * length, top - y] : [u * length, top - y, width]);
  const body = linear(g, 0, 0, 0, top - bottom, pal.body);
  const cast = { base: body, light: pal.light, dark: pal.dark, shadow: pal.shadow, fine: kind === 'rainbow' };
  const shape = (points, size, samples = 8) => relief(g, polygon(curve(points.map(L), samples, true)), cast, size);
  const ribbon = (points, size) => relief(g, band(points.map(L)), cast, size ?? Math.max(...points.map((p) => p[2])));
  const X = (u) => u * length, Y = (y) => top - y;

  // 深緑の鏡板: 上は山形の帯、下は丸いアーチの内側まで
  const panel = polygon([[0, 1.53], [.25, 1.52], [.5, 1.48], [.7, 1.41], [.95, 1.37], [.95, .58], [.76, .6], [.68, .68], [.6, .78], [.47, .88], [.3, .95], [.12, .99], [0, 1]].map(L));
  g.fillStyle = linear(g, 0, Y(1.53), 0, Y(.58), [[0, pal.panel[0]], [.55, pal.panel[1]], [1, pal.panel[2]]]); g.fill(panel);
  g.save(); g.clip(panel);
  g.fillStyle = linear(g, X(.84), 0, X(.95), 0, [[0, 'rgba(14,30,22,0)'], [1, 'rgba(14,30,22,.55)']]); g.fillRect(X(.84), 0, X(.11), top);
  g.fillStyle = linear(g, 0, Y(1.53), 0, Y(1.4), [[0, 'rgba(14,30,22,.5)'], [1, 'rgba(14,30,22,0)']]); g.fillRect(0, 0, length, Y(1.4));
  g.restore();

  // 金網: 縦横とも同じ格子。上段・丸アーチの内側・裾の3か所に抜けて見える
  const PITCH = [.0815, .0612];
  const mesh = (points) => {
    g.save(); g.clip(polygon(points.map(L)));
    for (const [shift, color, scale] of [[.0035, pal.wireDark, 1.1], [0, pal.wire, 1], [-.0035, pal.wireLight, .34]]) {
      g.fillStyle = color;
      for (let k = 0; k * PITCH[1] < 2.6; k++) g.fillRect(0, Y(.0179 + k * PITCH[1]) - .0075 * scale + shift, length, .015 * scale);
      for (let k = 0; k < 13; k++) g.fillRect(X(.0305 + k * PITCH[0]) - .0085 * scale + shift * .8, 0, .017 * scale, top);
    }
    g.restore();
  };
  mesh([[0, 2.17], [.3, 2.17], [.55, 2.12], [.75, 2.07], [.95, 2.02], [.95, 1.37], [.7, 1.41], [.5, 1.48], [.25, 1.52], [0, 1.53]]);
  g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = linear(g, 0, Y(2.2), 0, Y(1.5), [[0, 'rgba(214,212,230,.42)'], [1, 'rgba(206,206,220,.2)']]); g.fillRect(0, Y(2.2), length, .7); g.restore();
  mesh([[0, 1], [.12, .99], [.3, .95], [.45, .87], [.6, .76], [.72, .62], [.9, .56], [.95, .36], [0, .36]]);
  mesh([[0, .36], [.95, .36], [.95, .15], [0, .15]]);

  // 上の山形の縁: 二段の弓なりの帯の間に、窓を2つ残した板と、蝶番の際の渦
  shape([[.24, 2.44], [.44, 2.42], [.455, 2.34], [.43, 2.27], [.47, 2.2], [.24, 2.2]], .06, 3);
  shape([[0, 2.44], [.085, 2.44], [.085, 2.2], [0, 2.2]], .05, 2);
  ribbon([[0, 2.425, .115], [.15, 2.42, .114], [.32, 2.4, .11], [.48, 2.375, .1], [.62, 2.335, .08], [.76, 2.29, .064], [.9, 2.235, .056], [.98, 2.2, .05]], .08);
  ribbon([[.455, 2.36, .07], [.5, 2.33, .064], [.54, 2.3, .05], [.545, 2.265, .03], [.515, 2.25, .012]], .045);
  ribbon([[.72, 2.225, .02], [.765, 2.21, .05], [.8, 2.17, .056], [.845, 2.125, .058], [.905, 2.125, .056], [.945, 2.17, .052], [.93, 2.215, .046], [.885, 2.225, .04]], .05);
  ribbon([[0, 2.15, .135], [.12, 2.175, .128], [.24, 2.19, .118], [.38, 2.178, .11], [.5, 2.155, .104], [.64, 2.122, .096], [.78, 2.085, .092], [.9, 2.045, .09], [.98, 2.015, .09]], .09);

  // 鏡板の上の山形の帯（二重）
  ribbon([[0, 1.645, .09], [.14, 1.648, .088], [.27, 1.635, .076], [.38, 1.598, .06], [.5, 1.548, .048], [.65, 1.49, .042], [.8, 1.43, .04], [.94, 1.4, .044]], .06);
  ribbon([[0, 1.527, .054], [.14, 1.526, .054], [.27, 1.512, .056], [.4, 1.493, .055], [.52, 1.473, .048], [.62, 1.443, .042], [.7, 1.41, .042], [.8, 1.383, .042], [.95, 1.355, .07]], .05);

  // 鏡板の唐草: 左右から向き合う竪琴・舟形の葉・大きな C 字・裾の S 字
  shape([[.02, 1.49], [.1, 1.482], [.15, 1.46], [.185, 1.42], [.2, 1.375], [.2, 1.32], [.188, 1.275], [.16, 1.23], [.105, 1.19], [.03, 1.155],
    [.045, 1.175], [.09, 1.205], [.124, 1.24], [.135, 1.285], [.131, 1.33], [.112, 1.372], [.082, 1.4], [.02, 1.402]], .06);
  shape([[.015, 1.15], [.1, 1.15], [.15, 1.135], [.2, 1.127], [.25, 1.13], [.305, 1.139], [.27, 1.106], [.22, 1.074], [.18, 1.054], [.14, 1.054], [.1, 1.08], [.055, 1.115]], .05);
  ribbon([[.36, 1.345, .006], [.33, 1.33, .02], [.312, 1.295, .024], [.317, 1.25, .022], [.345, 1.212, .012]]);
  ribbon([[.425, 1.345, .012], [.405, 1.372, .042], [.36, 1.388, .054], [.31, 1.393, .046], [.262, 1.378, .042], [.236, 1.345, .044], [.234, 1.305, .044], [.252, 1.262, .042], [.29, 1.22, .038],
    [.345, 1.185, .032], [.415, 1.165, .025], [.49, 1.157, .021], [.57, 1.158, .02], [.64, 1.172, .02], [.69, 1.202, .019], [.72, 1.25, .019], [.73, 1.305, .021], [.722, 1.36, .024], [.7, 1.41, .02]], .036);
  ribbon([[.9, 1.375, .1], [.868, 1.32, .066], [.82, 1.27, .046], [.76, 1.228, .026], [.68, 1.19, .008]], .046);
  ribbon([[.51, 1.16, .012], [.525, 1.12, .03], [.532, 1.085, .026], [.52, 1.043, .004]]);
  ribbon([[.775, 1.02, .02], [.785, .96, .018], [.768, .905, .016], [.72, .88, .014], [.66, .876, .012], [.6, .905, .008]], .018);
  ribbon([[.565, 1.143, .006], [.65, 1.115, .018], [.73, 1.07, .034], [.795, 1.01, .05], [.838, .945, .054], [.848, .885, .058], [.82, .838, .058], [.755, .812, .046], [.68, .803, .034], [.61, .81, .034], [.53, .87, .05]], .048);
  ribbon([[.754, .745, .004], [.768, .69, .018], [.8, .652, .024], [.85, .635, .03], [.905, .668, .004]], .026);

  // 下の丸いアーチ。肩に渦の頭が付き、裾は右下の小さな葉先へつながる
  shape([[0, 1.05], [.06, 1.045], [.12, 1.033], [.2, 1.01], [.28, .976], [.36, .94], [.43, .908], [.456, .908], [.468, .938], [.492, .966], [.53, .982], [.572, .972], [.6, .94], [.605, .905],
    [.585, .905], [.57, .885], [.575, .85], [.6, .815], [.64, .765], [.68, .712], [.725, .66], [.78, .628], [.84, .612], [.8, .595], [.74, .59], [.69, .6],
    [.65, .645], [.6, .69], [.55, .73], [.5, .77], [.44, .81], [.36, .855], [.27, .89], [.2, .91], [.12, .928], [0, .937]], .055, 5);

  // 腰板と、両脇の渦・蹄形
  g.save(); g.beginPath(); g.rect(0, Y(.62), length, .3); g.clip();
  ribbon([[.63, .53, .02], [.7, .572, .034], [.78, .572, .038], [.855, .545, .044], [.895, .49, .05], [.89, .43, .05], [.855, .392, .04], [.8, .375, .03]], .04);
  ribbon([[.7, .475, .004], [.715, .44, .022], [.745, .412, .034], [.785, .408, .034], [.815, .435, .022], [.83, .482, .004]], .028);
  g.restore();
  const board = polygon([[0, .456], [.335, .456], [.352, .425], [.38, .392], [.42, .374], [.95, .374], [.95, .332], [0, .332]].map(L));
  relief(g, board, cast, .03);
  g.save(); g.clip(board);
  g.fillStyle = radial(g, X(.2), Y(.42), .17, [[0, pal.light], [1, 'rgba(0,0,0,0)']]); g.globalAlpha = .3; g.fillRect(0, 0, length, top); g.restore();
  ribbon([[.445, .487, .03], [.415, .497, .034], [.375, .485, .042], [.352, .45, .044], [.365, .413, .034], [.41, .388, .026], [.47, .385, .022], [.53, .41, .02], [.585, .462, .022], [.635, .52, .022], [.7, .565, .02]], .034);
  ribbon([[.44, .45, .034], [.425, .465, .036], [.4, .455, .04], [.405, .43, .03]], .03);

  // 裾の桟と、合わせ目寄りの台形の板
  const bar = (y0, y1, u0 = 0, u1 = .95) => relief(g, polygon([[u0, y1], [u1, y1], [u1, y0], [u0, y0]].map(L)), cast, (y1 - y0) * .8);
  g.save(); g.fillStyle = pal.edge; g.globalAlpha = .55; g.fillRect(X(.86), Y(.33), X(.09), .2); g.restore();
  bar(.262, .292);
  relief(g, polygon([[.08, .15], [.15, .216], [.34, .216], [.4, .15]].map(L)), cast, .03);
  bar(.135, .176);
  relief(g, polygon([[.835, .33], [.865, .33], [.865, .15], [.835, .15]].map(L)), cast, .02);

  // 合わせ目と蝶番の框
  const post = (u0, u1, y0, y1, stops) => { g.fillStyle = linear(g, X(u0), 0, X(u1), 0, stops); g.fillRect(X(u0), Y(y1), X(u1 - u0), y1 - y0); };
  post(0, .052, bottom, 2.485, [[0, pal.wireDark], [.12, pal.dark], [.24, pal.wire], [.4, pal.shine], [.56, pal.wire], [.84, pal.wireDark], [1, pal.dark]]);
  post(.925, 1, .13, 2.22, [[0, pal.edge], [.14, pal.wireDark], [.42, pal.wire], [.62, pal.shine], [.76, pal.wire], [1, pal.wireDark]]);
  g.restore();
}

// ---------- 番号プレート（0.45 × 0.46m） ----------
// 原作の数字は角を丸めた太い線の書体なので、フォントを使わず線で描く。x は中央から、y は下端から
export const GATE_PLATE = Object.freeze({ width: .45, height: .44 });
const loop = (x0, x1, y0, y1, r) => [[x0 + r, y1], ['a', x1, y1, x1, y0, r], ['a', x1, y0, x0, y0, r], ['a', x0, y0, x0, y1, r], ['a', x0, y1, x1, y1, r], ['z']];
const DIGITS = {
  0: [loop(-.078, .078, .085, .375, .055)],
  1: [[[0, .4], [0, .06]]],
  2: [[[-.105, .285], ['a', -.105, .375, .105, .375, .06], ['a', .105, .375, .105, .25, .06], ['a', .105, .25, -.1, .1, .05], [-.09, .085], [.125, .085]]],
  3: [[[-.105, .3], ['a', -.105, .375, .1, .375, .055], ['a', .1, .375, .1, .236, .055], ['a', .1, .236, -.03, .236, .05], [-.03, .236]],
    [[-.03, .236], ['a', .108, .236, .108, .085, .055], ['a', .108, .085, -.108, .085, .06], ['a', -.108, .085, -.108, .165, .055], [-.108, .165]]],
  4: [[[.03, .375], [-.115, .148], [.135, .148]], [[.055, .4], [.055, .055]]],
  5: [[[.11, .375], [-.09, .375], [-.1, .235], ['a', .108, .25, .108, .085, .06], ['a', .108, .085, -.108, .085, .06], ['a', -.108, .085, -.108, .15, .055], [-.108, .15]]],
  6: [[[.1, .3], ['a', .1, .375, -.105, .375, .055], ['a', -.105, .375, -.105, .085, .06], ['a', -.105, .085, .105, .085, .06], ['a', .105, .085, .105, .245, .06], ['a', .105, .245, -.105, .245, .055], [-.095, .235]]],
  7: [[[-.115, .375], [.105, .375], [-.005, .06]]],
  8: [loop(-.092, .092, .24, .378, .05), loop(-.105, .105, .084, .24, .055)],
  9: [[[-.1, .16], ['a', -.1, .085, .105, .085, .055], ['a', .105, .085, .105, .375, .06], ['a', .105, .375, -.105, .375, .06], ['a', -.105, .375, -.105, .215, .06], ['a', -.105, .215, .105, .215, .055], [.095, .225]]],
};
function paintGatePlate(g, w, h, num) {
  const { width, height } = GATE_PLATE;
  g.save(); g.scale(w / width, h / height);
  g.fillStyle = linear(g, 0, 0, width, height, [[0, '#a58e31'], [.5, '#9b862b'], [1, '#928026']]); g.fillRect(0, 0, width, height);
  g.fillStyle = radial(g, width * .5, height * .5, .26, [[0, 'rgba(172,146,40,.6)'], [1, 'rgba(172,146,40,0)']]); g.fillRect(0, 0, width, height);
  g.strokeStyle = 'rgba(204,184,96,.8)'; g.lineWidth = .012; g.strokeRect(.006, .006, width - .012, height - .012);
  g.strokeStyle = '#2b1b0c'; g.lineCap = 'butt'; g.lineJoin = 'miter';
  const glyphs = [...String(num)], place = glyphs.length > 1 ? [-.142, .05] : [0];
  glyphs.forEach((digit, i) => {
    g.save(); g.translate(width / 2 + place[i], height); g.translate(0, -.229); g.scale(1.29, -1.234); g.translate(0, -.23); g.lineWidth = .0455;
    for (const part of DIGITS[digit]) {
      g.beginPath();
      part.forEach((p, k) => {
        if (p[0] === 'z') g.closePath();
        else if (p[0] === 'a') g.arcTo(p[1], p[2], p[3], p[4], p[5]);
        else if (k) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]);
      });
      g.stroke();
    }
    g.restore();
  });
  g.restore();
}
// 1枚の絵に、10番から1番までを左から並べる
export function paintGatePlates(g, w, h) {
  for (let n = 10; n > 0; n--) { g.save(); g.translate((10 - n) * w / 10, 0); paintGatePlate(g, w / 10, h, n); g.restore(); }
}

// ---------- 看板（桃色の地。帯の反りは立体側で付ける） ----------
// 横は中央からの距離。縦は帯の下端(0)から上端(1)まで
export const GATE_SIGN = Object.freeze({ half: [4.44, 4.56], height: .63, bow: .0121 });
// 語ごとの左端と右端（原作の文字の位置に合わせる）。看板の文字は当たりで変わり、★3の回だけが
// 「The Favorite Star」になる（参考 0560–0641。それ以外は「A Long Shot Star」）。この年賀状ガチャは必ず★3
const SIGN_WORDS = [['The', -2.2, -1.34], ['Favorite', -1.1, .87], ['Star', 1.12, 2.08]];
export function paintGateSign(g, w, h) {
  const reach = GATE_SIGN.half[1], S = w / (reach * 2), V = h / GATE_SIGN.height;
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#ee8494'], [.12, '#f4899c'], [.5, '#f0749a'], [.8, '#f04a82'], [1, '#e0386e']]); g.fillRect(0, 0, w, h);
  g.save(); g.scale(S, V); g.translate(reach, 0);
  // 金の渦。反りのない帯の上の座標（下端が0）で描き、右側は左右を返す
  const lift = (x) => 4.1 - GATE_SIGN.bow * x * x;
  const at = ([x, y, width]) => [x, GATE_SIGN.height - (y - lift(x)), width];
  const gold = { base: linear(g, 0, .06, 0, .58, [[0, '#ffd66c'], [.45, '#f3a63c'], [1, '#ec6e2c']]), light: '#fff0a0', dark: '#d8602a', shadow: 'rgba(196,40,84,.4)' };
  const strokes = [
    [[-3.79, 4.395, .05], [-3.75, 4.35, .036], [-3.6, 4.33, .026], [-3.45, 4.345, .024], [-3.3, 4.39, .03], [-3.15, 4.455, .038], [-3, 4.515, .044], [-2.88, 4.535, .034], [-2.77, 4.515, .004]],
    [[-4.215, 4.44, .008], [-4.205, 4.31, .03], [-4.13, 4.21, .042], [-4, 4.145, .05], [-3.85, 4.135, .048], [-3.65, 4.165, .036], [-3.45, 4.225, .028], [-3.3, 4.3, .024], [-3.15, 4.375, .024], [-2.95, 4.415, .024], [-2.75, 4.415, .024], [-2.6, 4.37, .022], [-2.49, 4.285, .02], [-2.44, 4.19, .012]],
    [[-4.09, 4.405, .07], [-4.1, 4.445, .05], [-4.18, 4.455, .036], [-4.27, 4.415, .04], [-4.345, 4.31, .06], [-4.352, 4.19, .076], [-4.28, 4.08, .082], [-4.15, 4.01, .072], [-4, 3.985, .06], [-3.85, 3.995, .054], [-3.65, 4.045, .042], [-3.5, 4.12, .036], [-3.35, 4.215, .036], [-3.2, 4.325, .042], [-3.05, 4.405, .046], [-2.9, 4.455, .046], [-2.75, 4.475, .046], [-2.6, 4.462, .052], [-2.45, 4.395, .06], [-2.365, 4.285, .066], [-2.36, 4.18, .078], [-2.42, 4.115, .05], [-2.52, 4.115, .003]],
  ];
  for (const side of [1, -1]) {
    g.save(); g.scale(side, 1);
    for (const points of strokes) relief(g, band(points.map(at)), gold, .045);
    for (const [x, y, r] of [[-4.085, 4.405, .046], [-3.75, 4.415, .05], [-2.77, 4.255, .068], [-3.025, 4.19, .05], [-3.255, 4.065, .04]]) {
      const [cx, cy] = at([x, y]), dot = new Path2D(); dot.ellipse(cx, cy, r, r, 0, 0, TAU); relief(g, dot, gold, .04);
    }
    g.restore();
  }
  g.restore();
  // 白く光る文字。字の大きさは画素で指定し、語の幅だけを合わせる
  const words = (c, color) => {
    c.font = `700 ${.5 * V}px Georgia, "Times New Roman", serif`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = color;
    for (const [word, left, right] of SIGN_WORDS) {
      c.save(); c.translate((reach + (left + right) / 2) * S, h - .15 * V); c.scale((right - left) * S / c.measureText(word).width, 1); c.fillText(word, 0, 0); c.restore();
    }
  };
  for (const [blur, alpha, color] of [[.11, .7, '#ffcdf0'], [.045, .85, '#ffffff']]) {
    g.save(); g.globalAlpha = alpha; soften(g, w, h, blur * S, (c) => words(c, color)); g.restore();
  }
  words(g, '#ffffff');
}

// ---------- 鋳鉄の飾り（左半分を描き、右は UV を反転して使う） ----------
// x・y は絵の中の座標、place はそれを貼る位置(m)
const IRON = { light: '#4a8a6c', dark: '#10302a', shadow: null };
export const CREST_WAVE = Object.freeze({ x: [-7.75, -4.55], y: [3.84, 5.16], place: { x: [-7.8, -4.536], y: [3.755, 5.046] } });    // 両端の大波
export function paintCrestWave(g, w, h) {
  const { x, y } = CREST_WAVE;
  g.clearRect(0, 0, w, h); g.save(); g.scale(w / (x[1] - x[0]), h / (y[1] - y[0])); g.translate(-x[0], y[1]); g.scale(1, -1);
  const iron = { ...IRON, base: linear(g, 0, 3.9, 0, 5.1, [[0, '#1e5630'], [.3, '#2a593e'], [.7, '#38624f'], [1, '#41695a']]) };
  // relief は上を y の小さい側とみなすので、明暗を入れ替えて渡す
  const flipped = { base: iron.base, light: iron.dark, dark: iron.light, shadow: null };
  const cast = (points, size, samples = 8) => relief(g, polygon(curve(points, samples, true)), flipped, size);
  const ribbon = (points, size) => relief(g, band(points), flipped, size);
  // 左端の2枚の葉と小さな渦
  ribbon([[-7.55, 4.13, .02], [-7.54, 4.1, .075], [-7.46, 4.035, .09], [-7.34, 3.985, .1], [-7.2, 3.955, .1]], .06);
  ribbon([[-7.655, 4.47, .03], [-7.635, 4.42, .1], [-7.55, 4.3, .12], [-7.44, 4.18, .11], [-7.31, 4.075, .11], [-7.15, 4, .12]], .08);
  ribbon([[-6.985, 4.175, .02], [-7.01, 4.21, .06], [-7.09, 4.225, .075], [-7.165, 4.19, .09], [-7.16, 4.12, .11], [-7.12, 4.03, .17]], .06);
  // 大きな渦（奥）と中くらいの渦（手前）
  ribbon([[-5.79, 4.87, .02], [-5.79, 4.94, .11], [-5.87, 5.03, .15], [-5.99, 5.04, .17], [-6.09, 4.95, .2], [-6.1, 4.8, .24], [-6.05, 4.65, .25], [-5.96, 4.5, .24], [-5.84, 4.4, .16], [-5.66, 4.335, .09], [-5.45, 4.31, .06]], .13);
  ribbon([[-6.4, 4.47, .02], [-6.445, 4.55, .09], [-6.43, 4.65, .13], [-6.35, 4.7, .14], [-6.26, 4.65, .13], [-6.225, 4.52, .12], [-6.225, 4.38, .12], [-6.27, 4.24, .11], [-6.37, 4.12, .1], [-6.52, 4.03, .1], [-6.72, 3.965, .1]], .1);
  ribbon([[-5.365, 4.5, .02], [-5.385, 4.545, .055], [-5.44, 4.545, .065], [-5.47, 4.48, .085], [-5.45, 4.4, .1], [-5.4, 4.32, .15]], .06);
  // 渦の足元: 輪と、そこから梁へ渡る細い蔓
  const ring = Array.from({ length: 15 }, (_, i) => [-5.98 + Math.cos(i / 14 * TAU) * .128, 4.21 + Math.sin(i / 14 * TAU) * .135, .055]);
  ribbon([[-6.31, 4.06, .05], [-6.2, 4.17, .06], [-6.13, 4.31, .06], [-6.1, 4.5, .1]], .05);
  ribbon([[-5.88, 4.44, .07], [-5.83, 4.3, .055], [-5.76, 4.17, .05], [-5.64, 4.13, .06]], .05);
  ribbon([[-5.77, 4.33, .05], [-5.68, 4.22, .045], [-5.57, 4.19, .05], [-5.45, 4.24, .05]], .045);
  ribbon([[-6.45, 4.03, .03], [-6.35, 4.1, .035], [-6.22, 4.08, .04], [-6.1, 4.1, .04]], .035);
  ribbon(ring, .055);
  // 屋根の梁: 左は平ら、右へ向かって持ち上がる
  relief(g, polygon([...curve([[-7.7, 3.97], [-7.3, 3.99], [-6.95, 4], [-6.7, 4.03], [-6.4, 4.09], [-6.1, 4.14], [-5.8, 4.2], [-5.5, 4.27], [-5.2, 4.32], [-4.9, 4.335], [-4.5, 4.36]]), ...curve([[-4.5, 4.215], [-4.9, 4.17], [-5.3, 4.1], [-5.7, 4.03], [-6.1, 3.955], [-6.5, 3.885], [-6.9, 3.84], [-7.7, 3.84]])]), flipped, .07);
  // 看板の陰に入る根元は暗い
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = linear(g, -5.5, 0, -4.7, 0, [[0, 'rgba(8,34,34,0)'], [1, 'rgba(8,34,34,.6)']]); g.fillRect(-5.5, 3.8, 1, .7);
  g.restore();
}
export const CREST_TOP = Object.freeze({ x: [-4.12, -.8], y: [4.72, 5.72], place: { x: [-4.013, -.915], y: [4.661, 5.569] } });      // 看板の上の葉
export function paintCrestTop(g, w, h) {
  const { x, y } = CREST_TOP;
  g.clearRect(0, 0, w, h); g.save(); g.scale(w / (x[1] - x[0]), h / (y[1] - y[0])); g.translate(-x[0], y[1]); g.scale(1, -1);
  const tone = (a, b, from, to) => ({ base: linear(g, 0, from, 0, to, [[0, a], [1, b]]), light: '#123427', dark: '#74c79c', shadow: null });
  const cast = (points, look, size, samples = 8) => relief(g, polygon(curve(points, samples, true)), look, size);
  // 左端の渦: 内側に細い葉を抱く
  cast([[-3.8, 5.02], [-3.72, 5.01], [-3.66, 4.93], [-3.64, 4.8], [-3.69, 4.8], [-3.72, 4.9], [-3.78, 4.96]], tone('#2a5a40', '#3f7556', 4.8, 5.05), .04);
  cast([[-3.56, 4.76], [-3.5, 4.9], [-3.47, 5.02], [-3.51, 5.13], [-3.59, 5.23], [-3.7, 5.295], [-3.82, 5.31], [-3.93, 5.285], [-4.02, 5.2], [-4.07, 5.08], [-4.065, 4.95], [-4.01, 4.855], [-3.93, 4.815], [-3.84, 4.815], [-3.8, 4.85],
    [-3.84, 4.885], [-3.885, 4.95], [-3.88, 5.03], [-3.83, 5.075], [-3.75, 5.082], [-3.67, 5.055], [-3.61, 4.99], [-3.58, 4.9], [-3.59, 4.76]], tone('#2f5c44', '#44705a', 4.8, 5.3), .11);
  // 寝た葉（下に細い葉を1枚添える）
  cast([[-3.2, 4.8], [-3.16, 4.9], [-3.05, 4.965], [-2.85, 5.005], [-2.6, 5], [-2.4, 4.95], [-2.6, 4.955], [-2.85, 4.945], [-3, 4.905], [-3.1, 4.83], [-3.12, 4.79]], tone('#2b6040', '#3c7a55', 4.8, 5), .05);
  cast([[-3.49, 4.76], [-3.475, 4.95], [-3.42, 5.05], [-3.3, 5.125], [-3.12, 5.162], [-2.9, 5.17], [-2.7, 5.145], [-2.5, 5.095], [-2.3, 5.035], [-2.1, 4.965], [-1.92, 4.88], [-2.2, 4.89], [-2.45, 4.94], [-2.7, 5], [-2.95, 5.02], [-3.12, 5.01], [-3.22, 4.965], [-3.26, 4.89], [-3.26, 4.76]], tone('#285a3a', '#3f6a55', 4.85, 5.17), .1);
  // こぶと大きな葉
  cast([[-1.68, 4.82], [-1.665, 4.95], [-1.62, 5.02], [-1.565, 5.035], [-1.51, 5.01], [-1.475, 4.94], [-1.47, 4.82]], tone('#2c6a3e', '#3f8054', 4.85, 5.03), .07);
  cast([[-2.32, 4.82], [-2.3, 5.02], [-2.265, 5.16], [-2.19, 5.255], [-2.08, 5.325], [-1.93, 5.345], [-1.75, 5.32], [-1.5, 5.24], [-1.25, 5.115], [-1, 4.97], [-.85, 4.85], [-1.15, 4.86], [-1.3, 4.945], [-1.45, 5.02], [-1.6, 5.07], [-1.75, 5.085], [-1.86, 5.07], [-1.94, 5.02], [-1.985, 4.93], [-1.99, 4.82]], tone('#2f5f40', '#56806a', 4.88, 5.34), .13);
  g.restore();
}

// ---------- 中央の紋章 ----------
export const EMBLEM = Object.freeze({ x: [-1.2, 1.2], y: [4.86, 6.16], place: { x: [-1.122, 1.122], y: [4.617, 5.805] } });
export function paintGateEmblem(g, w, h) {
  const { x, y } = EMBLEM;
  g.clearRect(0, 0, w, h); g.save(); g.scale(w / (x[1] - x[0]), h / (y[1] - y[0])); g.translate(-x[0], y[1]); g.scale(1, -1);
  const green = { base: linear(g, 0, 4.9, 0, 5.75, [[0, '#23562f'], [.4, '#1d4a37'], [1, '#17413b']]), light: '#0c2820', dark: '#3b7a5a', shadow: null };
  const cast = (points, look, size, samples = 8) => relief(g, polygon(curve(points, samples, true)), look, size);
  const gold = { base: linear(g, 0, 4.98, 0, 5.93, [[0, '#a9641a'], [.1, '#cf8527'], [.24, '#efae3a'], [.34, '#c98428'], [.5, '#e6a234'], [.7, '#f8cc44'], [.88, '#ffe46a'], [1, '#fff4b0']]), light: '#8c4d12', dark: '#ffeb9a', shadow: null };
  for (const s of [1, -1]) {
    g.save(); g.scale(s, 1);
    // 背の葉: 大きな丸い葉と、蹄鉄の脇の尖った葉
    cast([[-.4, 4.86], [-.8, 4.9], [-1, 5.06], [-1.1, 5.24], [-1.11, 5.42], [-1.05, 5.56], [-.93, 5.66], [-.78, 5.69], [-.62, 5.66], [-.48, 5.57], [-.38, 5.44], [-.3, 5.2]], green, .1);
    cast([[-.25, 5.4], [-.42, 5.55], [-.475, 5.7], [-.45, 5.87], [-.38, 5.79], [-.26, 5.75]], green, .05, 4);
    g.restore();
  }
  // 蹄鉄の上にのぞく葉
  cast([[-.26, 5.8], [-.24, 5.9], [-.16, 5.91], [-.1, 5.98], [-.04, 5.95], [0, 6.02], [.04, 5.95], [.1, 5.98], [.16, 5.91], [.24, 5.9], [.26, 5.8]], { ...green, base: '#2f7a48' }, .03, 3);
  // 蹄鉄の内側: 上は星の地、下は鍵穴の形
  g.fillStyle = '#45502a'; g.beginPath(); g.ellipse(0, 5.48, .17, .22, 0, 0, TAU); g.fill();
  g.fillStyle = linear(g, 0, 4.9, 0, 5.35, [[0, '#1c4a30'], [1, '#15382c']]); g.fill(polygon([[-.13, 5.36], [.13, 5.36], [.1, 5.08], [.14, 4.9], [-.14, 4.9], [-.1, 5.08]]));
  for (const s of [1, -1]) {
    g.save(); g.scale(s, 1);
    // 足元の平たい葉
    cast([[-.6, 5.03], [-.5, 5.1], [-.36, 5.12], [-.24, 5.06], [-.3, 4.99], [-.45, 4.99]], { ...gold, base: linear(g, 0, 4.99, 0, 5.12, [[0, '#8c4f14'], [.5, '#c98230'], [1, '#e9a946']]) }, .05, 5);
    // 月桂樹: 枝と、付け根から先へ向かう葉 [付け根, 葉先, 幅]。葉脈を境に、空を向いた側が明るい
    g.strokeStyle = '#8f5420'; g.lineWidth = .032; g.lineCap = 'round'; g.beginPath(); g.moveTo(-.4, 5.14); g.bezierCurveTo(-.6, 5.3, -.8, 5.42, -.88, 5.86); g.stroke();
    for (const [bx, by, tx, ty, width] of [[-.45, 5.13, -.76, 5.19, .14], [-.3, 5.2, -.375, 5.46, .125], [-.46, 5.2, -.5, 5.47, .125], [-.57, 5.24, -.94, 5.33, .125], [-.64, 5.34, -.61, 5.59, .125], [-.7, 5.42, -1.01, 5.57, .13],
      [-.77, 5.5, -.695, 5.76, .125], [-.82, 5.57, -1.03, 5.77, .135], [-.845, 5.68, -.755, 5.9, .125], [-.87, 5.74, -1.01, 5.95, .13], [-.88, 5.8, -.88, 6.1, .135]]) {
      const dx = tx - bx, dy = ty - by, len = Math.hypot(dx, dy), up = dx < 0 ? -1 : 1, nx = -dy / len * up, ny = dx / len * up;
      const side = (t, k) => [bx + dx * t + nx * width * k, by + dy * t + ny * width * k];
      const lit = Math.max(0, Math.min(1, (ty - 5.45) / .4)), outline = polygon(curve([[bx, by], side(.3, .4), side(.62, .4), [tx, ty], side(.62, -.4), side(.3, -.4)], 5, true));
      const tone = (dull, bright) => `rgb(${dull.map((v, i) => Math.round(v + (bright[i] - v) * lit)).join(',')})`, [ax, ay] = side(.5, -.42), [cx, cy] = side(.5, .42);
      g.fillStyle = linear(g, ax, ay, cx, cy, [[0, tone([142, 78, 24], [206, 132, 40])], [.44, tone([198, 126, 44], [246, 190, 70])], [.52, tone([222, 158, 66], [255, 222, 110])], [1, tone([244, 196, 108], [255, 246, 176])]]); g.fill(outline);
      g.strokeStyle = 'rgba(120,62,16,.55)'; g.lineWidth = .009; g.stroke(outline);
    }
    g.restore();
  }
  // 蹄鉄: 上が太く、足は外へ反る
  const shoe = [[0, 5.935], [.12, 5.915], [.22, 5.85], [.29, 5.74], [.315, 5.6], [.3, 5.45], [.262, 5.34], [.3, 5.262], [.4, 5.25], [.478, 5.2], [.45, 5.11], [.35, 5.035], [.24, 5.02], [.14, 5.08], [.085, 5.19], [.095, 5.3], [.145, 5.42], [.15, 5.54], [.11, 5.63], [0, 5.665]];
  cast([...shoe, ...shoe.slice(1, -1).reverse().map(([x, y]) => [-x, y])], gold, .11);
  for (const s of [-1, 1]) {
    // 足の甲の照りと、足首の陰
    g.fillStyle = radial(g, s * .34, 5.215, .16, [[0, 'rgba(255,232,130,.85)'], [1, 'rgba(255,232,130,0)']]); g.save(); g.clip(polygon(curve([[.12 * s, 5.1], [.24 * s, 5.26], [.4 * s, 5.255], [.47 * s, 5.2], [.36 * s, 5.13]], 5, true))); g.fillRect(-.6, 5, 1.2, .4); g.restore();
  }
  g.fillStyle = 'rgba(170,98,26,.9)';
  for (const [nx, ny, r] of [[0, 5.82, .046], [-.19, 5.73, .034], [.19, 5.73, .034]]) { g.beginPath(); g.ellipse(nx, ny, r, r * .82, 0, 0, TAU); g.fill(); }
  // 星: 辺ごとに明暗を分けた立体
  const cx = 0, cy = 5.47, R = .135, r = .058, tip = (k) => { const a = Math.PI / 2 + k * TAU / 10; return [cx + Math.cos(a) * (k % 2 ? r : R), cy + Math.sin(a) * (k % 2 ? r : R)]; };
  for (let k = 0; k < 10; k++) { g.fillStyle = ['#ffe878', '#e8a53a', '#d18a2c', '#f0b648', '#c67c26', '#f2c050', '#e0983a', '#d08a2c', '#ffe07a', '#fff0a0'][k]; g.fill(polygon([[cx, cy], tip(k), tip(k + 1)])); }
  // 空の光を受けて白く光る、葉先と蹄鉄の肩
  for (const [gx, gy, r, a] of [[-.9, 6, .19, .85], [.9, 6, .19, .85], [-.27, 5.74, .14, .8], [.29, 5.72, .17, .95], [.05, 5.93, .15, .7]]) {
    g.fillStyle = radial(g, gx, gy, r, [[0, `rgba(255,252,214,${a})`], [.35, `rgba(255,246,170,${a * .5})`], [1, 'rgba(255,240,150,0)']]); g.fillRect(gx - r, gy - r, r * 2, r * 2);
  }
  g.restore();
}

// ---------- 房に立つ年賀状の影 ----------
export function paintCardShade(g, w, h) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#1d1c26'], [.3, '#14141b'], [1, '#101014']]); g.beginPath(); g.roundRect(2, 2, w - 4, h - 4, w * .03); g.fill();
  // 上の辺だけ、奥の空の光を拾う
  g.fillStyle = 'rgba(150,180,230,.5)'; g.fillRect(w * .04, 3, w * .92, h * .006);
}

// ---------- 全景で、地面に落ちるゲートの影 ----------
// 濃さの絵。奥はなだらかに、手前の縁ははっきり切れる
export function paintGateShadow(g, w, h) {
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#000'], [.2, '#3a3a3a'], [.62, '#9a9a9a'], [.8, '#b4b4b4'], [.95, '#b4b4b4'], [1, '#000']]); g.fillRect(0, 0, w, h);
  for (const [x0, x1] of [[0, 5], [w, w - 5]]) { g.fillStyle = linear(g, x0, 0, x1, 0, [[0, '#000'], [1, 'rgba(0,0,0,0)']]); g.fillRect(Math.min(x0, x1), 0, 5, h); }
}

// ---------- 扉の寄りで、芝に落ちるゲートの影 ----------
// 原作（0237–0241）の芝の色を、影の無い芝の色で割った倍率。[手前の柱の面からの距離(m), r, g, b]（linear）。
// 影の中は緑だけが強く沈み、手前へ来るほど空の光で白茶ける
export const CLOSE_SHADE = Object.freeze({ from: -7.2, to: 3.2, gain: 1.5, keys: [
  [-7.2, .78, .75, .68], [-6.1, .87, .76, .75], [-5.3, .9, .86, .83], [-4.3, .97, .95, .93], [-3.6, 1.06, .94, .97], [-3.15, 1.1, .84, .98], [-2.9, 1.12, .68, 1], [-2.65, 1.02, .5, 1],
  [-2.42, .74, .3, .86], [-2.24, .6, .205, .72], [-2, .66, .22, .8], [-1.5, .67, .24, .92], [-.9, .73, .24, .97], [-.4, .86, .27, 1.12], [.1, 1.04, .36, 1.38], [.6, 1.2, .43, 1.44],
  [1.3, 1.12, .62, 1.26], [2.2, 1.04, .86, 1.08], [3.2, 1, 1, 1],
] });
export function paintCloseShade(g, w, h) {
  const { from, to, gain, keys } = CLOSE_SHADE, code = (v) => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
  g.fillStyle = linear(g, 0, 0, 0, h, keys.map(([z, ...rgb]) => [(z - from) / (to - from), `rgb(${rgb.map((v) => code(v / gain)).join(',')})`])); g.fillRect(0, 0, w, h);
}

// ---------- 正体が明かされる瞬間の、扉の形の光 ----------
// 色ではなく濃さを持つ絵。赤 = 縁だけがやわらかい扉の形、緑 = そのまわりに散る玉ぼけ
export const DOOR_GLOW = Object.freeze({ width: 1.9, bottom: -.12, top: 2.78 });
export function paintDoorGlow(g, w, h) {
  const random = rng(11), { width, bottom, top } = DOOR_GLOW, X = (x) => (x / width + .5) * w, Y = (y) => (top - y) / (top - bottom) * h;
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  // 扉の外へも、弱い光がふわりとにじむ
  for (const [radius, tone] of [[.09, '#560000'], [.035, '#f00']]) soften(g, w, h, w * radius, (c) => {
    c.fillStyle = tone; c.beginPath();
    c.moveTo(X(-.64), Y(-.04)); c.lineTo(X(-.62), Y(2.1)); c.quadraticCurveTo(X(-.42), Y(2.36), X(0), Y(2.55)); c.quadraticCurveTo(X(.42), Y(2.36), X(.62), Y(2.1)); c.lineTo(X(.64), Y(-.04)); c.closePath(); c.fill();
  });
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 40; i++) {
    const edge = random() < .5, side = random() < .5 ? -1 : 1, x = X(edge ? side * (.46 + random() * .3) : (random() - .5) * 1.1), y = Y(.05 + random() ** 1.1 * 2.4), r = w * (.016 + random() ** 1.6 * .05), v = Math.round(90 + random() * 150);
    g.fillStyle = radial(g, x, y, r, [[0, `rgba(0,${v},0,1)`], [.62, `rgba(0,${v},0,.72)`], [1, `rgba(0,${v},0,0)`]]); g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalCompositeOperation = 'source-over';
}
