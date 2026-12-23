// 発走灯の寄り（参考 0222–0236）。看板の右端の真下に下がる箱型の灯を、右下から見上げる。
// 原作の 0226 からカメラ（lampCamera）を逆算し、コマの上で読んだ頂点(px)と奥行き(m)から立体に起こす。
// 色も消灯(0226)と点灯(0232)のコマから読んだ値で、頂点ごとに2色を持ち、灯の明るさで混ぜる
import * as THREE from 'three';
import { painting } from './scene-kit.js';
import { LAMP_FACE, LAMP_PLATE } from './lamp-art.js';
import { RACE_LAYOUT, lampCamera } from './race-layout.js';

// ---------- 原作の画面(588×1280)の点 → 空間の点 ----------
const pose = lampCamera(.4);                          // 0226
const eye = new THREE.Vector3(pose.px, pose.py, pose.pz);
const ahead = new THREE.Vector3(pose.lx, pose.ly, pose.lz).sub(eye).normalize();
const right = new THREE.Vector3().crossVectors(ahead, new THREE.Vector3(0, 1, 0)).normalize();
const up = new THREE.Vector3().crossVectors(right, ahead);
const FOCAL = 640 / Math.tan(pose.fov * Math.PI / 360);
const ray = (x, y) => ahead.clone().addScaledVector(right, (x - 294) / FOCAL).addScaledVector(up, (640 - y) / FOCAL);
// z: ゲートの手前の柱の面からの奥行き(m)
const at = (x, y, z) => { const r = ray(x, y); return eye.clone().addScaledVector(r, (RACE_LAYOUT.gateZ + z - eye.z) / r.z); };
// 画面と平行な面の上の点。画面の座標で描いた絵を、ゆがませずに貼るときに使う
const facing = (x, y, depth) => eye.clone().addScaledVector(ray(x, y), depth);

// ---------- 面の寄せ集め ----------
// 奥から順に積んで塗り重ねる（深度は使わない）。色は [消灯, 点灯] か、点灯しても変わらない1色
const css = ([r, g, b]) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
class Panels {
  constructor() { this.position = []; this.color = []; this.lit = []; this.index = []; }
  // points: [x, y] の凸多角形 / z: 奥行き（頂点ごとでもよい） / colors: 1色、または頂点ごと
  add(points, z, colors, lit = colors) {
    const base = this.position.length / 3, pick = (value, i) => css(Array.isArray(value[0]) ? value[i] : value);
    points.forEach(([x, y], i) => {
      this.position.push(...at(x, y, Array.isArray(z) ? z[i] : z).toArray());
      this.color.push(...pick(colors, i).toArray()); this.lit.push(...pick(lit, i).toArray());
      if (i > 1) this.index.push(base, base + i - 1, base + i);
    });
    return this;
  }
  // 縦横の格子。rows: [[[x, y], 色, 点灯色?], …]（上の行から）
  grid(rows, z) {
    for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c + 1 < rows[r].length; c++) {
      const cell = [rows[r][c], rows[r][c + 1], rows[r + 1][c + 1], rows[r + 1][c]];
      this.add(cell.map((v) => v[0]), z, cell.map((v) => v[1]), cell.map((v) => v[2] ?? v[1]));
    }
    return this;
  }
  mesh(glow, order) {
    const geometry = new THREE.BufferGeometry();
    for (const [name, array] of [['position', this.position], ['color', this.color], ['aLit', this.lit]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(array, 3));
    geometry.setIndex(this.index);
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      // 重ねる順は renderOrder だけで決める（半透明の面と同じ列に並べる）
      uniforms: { glow }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 color; attribute vec3 aLit; uniform float glow; varying vec3 vColor; void main() { vColor = mix(color, aLit, min(glow, 1.)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec3 vColor; void main() { gl_FragColor = vec4(vColor, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    }));
    mesh.renderOrder = order; mesh.frustumCulled = false;
    return mesh;
  }
}
// 画面の座標で描いた絵を貼る面。outline を渡すと、その形に切り抜く
function sheet([x0, y0, x1, y1], depth, material, order, outline = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]]) {
  const geometry = new THREE.BufferGeometry(), index = [];
  outline.forEach((_, i) => { if (i > 1) index.push(0, i - 1, i); });
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(outline.flatMap(([x, y]) => facing(x, y, depth).toArray()), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(outline.flatMap(([x, y]) => [(x - x0) / (x1 - x0), 1 - (y - y0) / (y1 - y0)]), 2));
  geometry.setAttribute('aAt', new THREE.Float32BufferAttribute(outline.flat(), 2));
  geometry.setIndex(index);
  Object.assign(material, { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = order; mesh.frustumCulled = false;
  return mesh;
}

// ---------- 背景と骨組み ----------
// 左右は 9:16 の画面でも足りるよう、原作の画面の外まで延ばす
const [L, , R] = LAMP_PLATE;
function buildSurround(p) {
  // 空。下ほど、右ほど白っぽい
  p.grid([
    [[[L, 280], [73, 120, 248]], [[294, 280], [74, 121, 248]], [[R, 280], [77, 125, 249]]],
    [[[L, 480], [77, 134, 249]], [[294, 480], [84, 142, 249]], [[R, 480], [103, 158, 250]]],
    [[[L, 700], [84, 146, 249]], [[294, 700], [98, 158, 250]], [[R, 700], [130, 182, 251]]],
    [[[L, 900], [90, 157, 249]], [[294, 900], [112, 170, 250]], [[R, 900], [146, 196, 251]]],
    [[[L, 1060], [100, 164, 251]], [[294, 1060], [126, 182, 251]], [[R, 1060], [160, 206, 252]]],
  ], -6);
  // 左下のすき間: 雲、生け垣、奥の骨組み
  p.add([[L, 1052], [6, 1062], [34, 1070], [60, 1092], [40, 1110], [L, 1110]], -6, [[120, 180, 251], [150, 208, 252], [184, 234, 253], [176, 230, 252], [180, 232, 252], [150, 206, 252]]);
  p.add([[L, 1096], [0, 1095], [8, 1090], [20, 1093], [30, 1096], [38, 1091], [44, 1084], [52, 1084], [62, 1092], [120, 1160], [L, 1180]], -5.8,
    [[62, 158, 128], [62, 160, 128], [66, 164, 140], [64, 162, 130], [62, 160, 124], [66, 164, 140], [76, 172, 158], [76, 172, 160], [70, 164, 140], [60, 140, 90], [54, 130, 90]]);
  p.add([[L, 1158], [40, 1150], [70, 1138], [140, 1140], [110, 1166], [L, 1168]], -5.6, [[52, 128, 78], [60, 142, 74], [78, 160, 78], [58, 132, 84], [60, 140, 80], [52, 126, 80]]);
  p.grid([
    [[[L, 1190], [56, 118, 90]], [[120, 1190], [60, 122, 94]], [[260, 1190], [66, 124, 100]]],
    [[[L, 1246], [70, 126, 104]], [[120, 1246], [74, 129, 108]], [[260, 1246], [80, 136, 116]]],
    [[[L, 1310], [96, 152, 130]], [[120, 1310], [96, 152, 131]], [[260, 1310], [104, 160, 140]]],
  ], -5.4);
  p.add([[L, 1163], [0, 1163], [93, 1160], [93, 1197], [62, 1197], [0, 1266], [L, 1350]], REAR, [[118, 118, 118], [116, 116, 116], [58, 58, 57], [50, 50, 49], [100, 100, 101], [112, 114, 113], [116, 118, 117]]);
  p.add([[60, 1196], [94, 1196], [94, 1200], [64, 1200], [4, 1268], [-3, 1262]], REAR, [32, 38, 35]);
  p.add([[L, 1165], [64, 1101], [91, 1128], [0, 1164], [L, 1198]], REAR, [[5, 42, 17], [3, 46, 19], [2, 40, 16], [4, 34, 14], [4, 34, 14]]);
  p.add([[93, 1148], [103, 1138], [190, 1221], [98, 1221], [93, 1213]], REAR, [[12, 50, 24], [10, 48, 22], [12, 38, 17], [11, 34, 15], [12, 38, 17]]);
  // 右下のすき間
  p.grid([
    [[[420, 1090], [70, 128, 100]], [[R, 1000], [96, 160, 120]]],
    [[[420, 1200], [92, 150, 126]], [[R, 1200], [90, 150, 120]]],
    [[[420, 1310], [150, 208, 178]], [[R, 1310], [140, 196, 168]]],
  ], -5.4);
  p.add([[470, 1262], [505, 1254], [560, 1262], [560, 1272], [500, 1280], [470, 1276]], -5.2, [128, 206, 140]);
  p.add([[492, 1222], [540, 1176], [R, 1176], [R, 1330], [600, 1330]], REAR, [[136, 140, 141], [138, 140, 142], [140, 142, 144], [150, 152, 153], [148, 149, 151]]);
  p.add([[556, 1146], [592, 1104], [R, 1030], [R, 1192], [572, 1192]], REAR, [[45, 98, 66], [48, 103, 70], [50, 108, 74], [38, 66, 52], [40, 68, 53]]);
  p.add([[581, 1190], [596, 1190], [600, 1330], [586, 1330]], REAR, [[44, 58, 54], [50, 62, 58], [58, 66, 64], [54, 62, 60]]);
  // 看板の後ろを右へ抜ける上弦材
  p.grid([
    [[[530, 98], [68, 126, 83]], [[R, 98], [70, 128, 86]]],
    [[[530, 182], [56, 112, 68]], [[R, 182], [60, 118, 74]]],
    [[[530, 212], [48, 92, 55]], [[R, 220], [50, 98, 60]]],
    [[[530, 275], [40, 88, 53]], [[R, 300], [42, 92, 56]]],
  ], -.05);
  p.add([[554, 186], [592, 183], [R, 178], [R, 226], [592, 212], [560, 206]], -.05, [47, 74, 52]);
  p.add([[530, 274], [R, 300], [R, 345], [588, 325], [518, 308]], -.05, [[38, 66, 42], [38, 64, 42], [34, 58, 39], [34, 58, 39], [36, 61, 40]]);
  // 左の斜材（前の面と、陰になる下の面）
  p.add([[L, 300], [172, 300], [0, 382], [L, 422]], -.03, [[34, 86, 48], [40, 85, 49], [32, 86, 47], [32, 86, 47]]);
  p.add([[172, 300], [248, 300], [0, 420], [L, 460], [L, 422], [0, 382]], -.03, [[34, 58, 40], [36, 59, 42], [30, 52, 33], [30, 52, 33], [31, 54, 34], [31, 55, 36]]);
  // 右の斜材: 柱の陰になる面と、右の縁
  p.add([[372, 300], [404, 300], [440, 430], [512, 720], [541, 866], [500, 866], [374, 440]], -.02, [[36, 61, 42], [34, 60, 42], [29, 52, 33], [60, 91, 80], [62, 90, 90], [54, 82, 70], [30, 54, 35]]);
  p.add([[400, 300], [417, 300], [452, 425], [586, 866], [541, 866], [512, 720], [430, 420]], -.02, [[40, 80, 58], [44, 92, 78], [29, 86, 82], [62, 92, 104], [60, 89, 76], [59, 92, 84], [30, 81, 52]]);
  // 看板を下げる柱
  p.grid([
    [[[257, 300], [40, 95, 72]], [[266, 300], [36, 92, 54]], [[374, 300], [39, 93, 54]], [[381, 300], [35, 86, 50]]],
    [[[257, 370], [36, 92, 62]], [[266, 370], [32, 87, 49]], [[374, 370], [35, 89, 50]], [[382, 370], [33, 86, 49]]],
    [[[256, 440], [32, 86, 70]], [[265, 440], [31, 86, 47]], [[376, 440], [32, 87, 48]], [[383, 440], [31, 84, 46]]],
    [[[252, 830], [33, 78, 104]], [[264, 830], [36, 78, 56]], [[380, 830], [45, 92, 62]], [[391, 830], [44, 95, 65]]],
    [[[252, 884], [35, 81, 112]], [[264, 884], [37, 80, 58]], [[380, 884], [47, 93, 63]], [[392, 884], [46, 96, 66]]],
  ], 0);
  p.add([[391, 830], [405, 830], [405, 884], [392, 884]], 0, [[46, 66, 80], [50, 66, 96], [50, 68, 96], [46, 66, 78]]);
  // 看板: 下の面・右の側面・緑の額・桃色の面・金の渦の端
  p.add([[L, 256], [530, 262], [541, 300], [540, 308], [L, 299]], .1, [[38, 62, 41], [36, 62, 38], [38, 68, 42], [38, 64, 41], [36, 58, 39]]);
  p.grid([
    [[[569, -24], [92, 134, 100]], [[590, -24], [94, 135, 102]]],
    [[[560, 60], [76, 119, 84]], [[578, 60], [78, 121, 86]]],
    [[[550, 135], [60, 101, 66]], [[566, 135], [62, 104, 70]]],
    [[[540, 205], [50, 88, 56]], [[554, 205], [51, 88, 57]]],
    [[[530, 262], [41, 84, 49]], [[543, 300], [41, 84, 48]]],
  ], .1);
  p.grid([
    [[[L, -24], [88, 134, 98]], [[260, -24], [96, 142, 106]], [[569, -24], [106, 151, 116]]],
    [[[L, 60], [70, 122, 82]], [[260, 60], [78, 132, 90]], [[560, 60], [86, 139, 97]]],
    [[[L, 135], [57, 112, 70]], [[260, 135], [63, 125, 76]], [[550, 135], [66, 130, 76]]],
    [[[L, 200], [50, 107, 63]], [[260, 200], [55, 119, 66]], [[541, 200], [53, 122, 65]]],
    [[[L, 257], [45, 104, 58]], [[260, 260], [48, 113, 59]], [[530, 263], [49, 121, 60]]],
  ], .17);
  p.add([[563, -24], [569, -24], [530, 262], [525, 262]], .17, [[104, 150, 114], [98, 146, 110], [44, 104, 52], [50, 124, 62]]);
  p.add([[L, 128], [408, 125], [413, 124], [409, 131], [L, 134]], .15, [[176, 118, 124], [170, 108, 116], [92, 124, 80], [96, 122, 78], [98, 118, 76]]);
  p.add([[406, 126], [434, -24], [441, -24], [413, 126]], .15, [[196, 112, 128], [206, 150, 152], [114, 146, 114], [90, 128, 82]]);
  p.grid([
    [[[L, -24], [252, 205, 226]], [[100, -24], [250, 196, 228]], [[200, -24], [251, 188, 238]], [[320, -24], [248, 174, 216]], [[438, -24], [247, 160, 202]]],
    [[[L, 20], [248, 180, 206]], [[100, 20], [248, 166, 208]], [[190, 20], [250, 177, 233]], [[310, 20], [247, 163, 205]], [[430, 20], [246, 150, 194]]],
    [[[L, 72], [244, 140, 188]], [[100, 72], [246, 148, 197]], [[190, 72], [246, 150, 198]], [[300, 72], [246, 140, 189]], [[419, 72], [245, 126, 179]]],
    [[[L, 130], [243, 110, 172]], [[100, 129], [244, 111, 170]], [[190, 129], [244, 113, 171]], [[300, 128], [243, 106, 166]], [[408, 127], [242, 98, 160]]],
  ], .15);
  p.add([[L, 100], [0, 60], [44, 42], [96, 22], [140, 2], [160, -24], [146, -24], [118, 4], [60, 28], [L, 92]], .15, [[246, 176, 170], [250, 190, 160], [250, 192, 168], [250, 196, 176], [250, 200, 180], [250, 206, 190], [255, 246, 150], [255, 246, 150], [255, 244, 146], [254, 236, 140]]);
  p.add([[L, 88], [0, 54], [60, 28], [110, 8], [146, -24], [L, -24]], .15, [[253, 246, 146], [254, 252, 150], [255, 250, 150], [255, 250, 152], [254, 252, 168], [250, 254, 176]]);
}
const REAR = -3.24;

// 鋼板の下半分を分ける溝と、右下の縁の折り返し
function buildSeam(p) {
  p.grid([878, 1000, 1120, 1300].map((y, i) => {
    const k = i / 3, w = ([r, g, b]) => [r - k * 7, g - k * 7, b - k * 5], x = (v) => v + (v - 320) * k * .06 + k * 2;
    return [[[x(300), y], w([126, 128, 127])], [[x(306), y], w([107, 109, 108])], [[x(312), y], w([94, 96, 95])], [[x(321), y], w([89, 91, 90])], [[x(330), y], w([94, 96, 95])], [[x(335), y], w([106, 108, 107])], [[x(340), y], w([126, 128, 128])]];
  }), .007);
  p.add([[425, 1280], [588, 1094], [R, 1000], [R, 1014], [588, 1108], [440, 1279], [396, 1330], [382, 1330]], .003, [[104, 113, 111], [128, 133, 130], [136, 140, 138], [92, 100, 98], [88, 96, 92], [84, 92, 90], [80, 90, 88], [100, 110, 108]]);
}

// ---------- 灯の箱 ----------
// 正面の縁は上が手前へせり出し、わずかに下を向く
const FRONT = { tl: [70, 459, .3], tr: [471, 424, .3], br: [495, 786, .21], bl: [88, 806, .225] };
const MOUTH = { tl: [82, 471, .3], tr: [458, 436, .3], br: [481, 772, .213], bl: [100, 795, .228] };
const BACK = { tr: [501, 520, .11], br: [512, 826, .06], bl: [135, 845, .06] };
const corners = (list) => [list.map(([x, y]) => [x, y]), list.map((v) => v[2])];
function buildInside(p) {
  p.add(...corners([FRONT.tl, FRONT.tr, FRONT.br, FRONT.bl]), [34, 34, 37], [96, 26, 32]);
  // 天井の裏と、左の内壁
  p.add([[82, 471], [458, 436], [464, 500], [300, 500], [120, 520]], .2, [[24, 27, 25], [34, 35, 37], [44, 40, 44], [44, 42, 46], [30, 30, 32]], [[62, 24, 25], [97, 32, 38], [126, 36, 44], [130, 33, 42], [100, 24, 29]]);
  p.add([[82, 471], [120, 520], [124, 640], [124, 800], [100, 795], [91, 640]], .2, [[34, 36, 34], [27, 27, 27], [30, 24, 26], [30, 22, 25], [22, 22, 28], [33, 32, 36]], [[84, 30, 35], [100, 22, 28], [126, 18, 26], [130, 16, 25], [92, 17, 24], [97, 24, 31]]);
}
function buildHood(p) {
  const edge = (a, b, c, d, colors, lit) => p.add(...corners([a, b, c, d]), colors, lit);
  // 右の側面と下の面
  edge(FRONT.tr, BACK.tr, BACK.br, FRONT.br, [[74, 77, 114], [66, 70, 98], [74, 74, 100], [82, 82, 90]], [[142, 80, 102], [122, 68, 86], [98, 64, 88], [130, 80, 90]]);
  edge(FRONT.bl, FRONT.br, BACK.br, BACK.bl, [[18, 18, 40], [60, 64, 68], [58, 60, 78], [18, 17, 34]], [[70, 18, 30], [98, 62, 66], [84, 56, 66], [62, 15, 24]]);
  // 縁の4辺。光を受ける右と下がわずかに明るい
  edge(FRONT.tl, FRONT.tr, MOUTH.tr, MOUTH.tl, [[68, 70, 98], [84, 88, 112], [70, 74, 76], [54, 58, 62]], [[108, 66, 84], [136, 78, 90], [118, 66, 72], [116, 54, 62]]);
  edge(MOUTH.tr, FRONT.tr, FRONT.br, MOUTH.br, [[76, 80, 80], [84, 88, 100], [92, 94, 101], [84, 86, 90]], [[150, 72, 82], [138, 79, 90], [168, 88, 98], [206, 80, 92]]);
  edge(MOUTH.bl, MOUTH.br, FRONT.br, FRONT.bl, [[58, 52, 58], [96, 96, 102], [88, 90, 96], [52, 50, 70]], [[166, 50, 62], [206, 84, 98], [172, 84, 94], [120, 42, 60]]);
  edge(FRONT.tl, MOUTH.tl, MOUTH.bl, FRONT.bl, [[68, 68, 100], [58, 60, 70], [54, 50, 62], [52, 48, 84]], [[96, 64, 84], [92, 44, 56], [120, 40, 56], [106, 40, 66]]);
  // 縁の内側の角に走る、細い照り
  p.add([[457, 437], [460, 437], [483, 773], [480, 771]], .26, [[96, 100, 104], [98, 102, 108], [112, 114, 120], [108, 110, 116]], [[190, 96, 106], [196, 100, 112], [236, 118, 130], [240, 112, 124]]);
}

// ---------- 組み立て ----------
const PLATE_EDGE = [[L, 893], [0, 889], [230, 879], [588, 863], [R, 859], [R, 1002], [588, 1096], [425, 1281], [382, 1330], [276, 1330], [230, 1281], [0, 1025], [L, 932]];    // 鋼板の輪郭
export function buildLampCloseup(W) {
  const group = new THREE.Group(), glow = { value: 0 };
  const surround = new Panels(), seam = new Panels(), inside = new Panels(), hood = new Panels();
  buildSurround(surround); buildSeam(seam); buildInside(inside); buildHood(hood);
  group.add(surround.mesh(glow, 1), sheet(LAMP_PLATE, 1.7, new THREE.MeshBasicMaterial({ map: painting('lampPlate') }), 2, PLATE_EDGE), seam.mesh(glow, 3));
  // 灯の赤が、まわりの空や柱ににじむ。箱の輪郭からの距離で弱まる
  const halo = new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending,
    uniforms: { glow, hull: { value: [FRONT.tl, FRONT.tr, BACK.br, BACK.bl].map(([x, y]) => new THREE.Vector2(x, y)) } },
    vertexShader: 'attribute vec2 aAt; varying vec2 vAt; void main() { vAt = aAt; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      varying vec2 vAt; uniform float glow; uniform vec2 hull[4];
      float gap(vec2 p, vec2 a, vec2 b) { vec2 e = b - a; return length(p - a - e * clamp(dot(p - a, e) / dot(e, e), 0., 1.)); }
      void main() {
        float d = min(min(gap(vAt, hull[0], hull[1]), gap(vAt, hull[1], hull[2])), min(gap(vAt, hull[2], hull[3]), gap(vAt, hull[3], hull[0])));
        gl_FragColor = vec4(vec3(1., .02, .07) * glow * (.19 * exp(-d / 21.) + .02 * exp(-d / 60.)), 1.);
      }`,
  });
  group.add(sheet([-60, 330, 640, 980], 1.6, halo, 4), inside.mesh(glow, 5));
  const face = new THREE.ShaderMaterial({
    uniforms: { glow, off: { value: painting('lampOff') }, on: { value: painting('lampOn') } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      varying vec2 vUv; uniform float glow; uniform sampler2D off; uniform sampler2D on;
      void main() {
        gl_FragColor = mix(texture2D(off, vUv), texture2D(on, vUv), min(glow, 1.));
        gl_FragColor.rgb *= 1. + max(0., glow - 1.) * .6;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  group.add(sheet(LAMP_FACE, 1.61, face, 6, [[98, 800], [488, 780], [463, 432], [80, 466]]), hood.mesh(glow, 7));
  // 0 = 消灯 / 1 = 点灯。1を超えると、点いた瞬間のまばゆさになる
  W.lightLamp = (amount) => { glow.value = amount; };
  W.lampG = group;
  return group;
}
