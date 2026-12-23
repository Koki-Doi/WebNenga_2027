// スタートゲート（参考 0135–0252）。原作のコマからカメラを逆算し、正面図に直して測った実寸(m)で組む。
// 高さは柱の座の上端が0で、地面はその gateLift 下。奥行きは手前の柱の面が0、手前が正。
// 照明は使わず、原作の画面で読んだ面ごとの色を直接塗る（全景だけにかかる空気の青みは hazy が足す）
import * as THREE from 'three';
import { ct, painting, cutout, quadMesh, flipU, PaintedBoxes, TAU } from './scene-kit.js';
import { GATE_LEAF, GATE_PLATE, GATE_SIGN, CREST_WAVE, CREST_TOP, EMBLEM, DOOR_GLOW, paintGateSign } from './gate-art.js';
import { GateBursts, SignGlints } from './gacha-fx.js';
import { RACE_LAYOUT, gateX } from './race-layout.js';
import { GACHA } from './gacha-state.js';

const { gatePitch: PITCH, gateLift: LIFT } = RACE_LAYOUT;
const REAR = -3.24;                                  // 奥にもう1組ある骨組みの位置
const POSTS = Array.from({ length: 11 }, (_, k) => (k - 5) * PITCH);
const END = POSTS[10];
// 斜材の向き。10番から1番の順で、1 = 右上がり
const BRACES = [1, 1, 0, 1, 0, 1, 0, 1, 0, 1];
const PLATE_Y = 3.47;                                // 番号札の中心の高さ
const FOLD = Math.atan2(GATE_LEAF.fold, GATE_LEAF.half);   // 扉は合わせ目が手前へ出る「く」の字

// ---------- 全景の空気の青み ----------
// 遠い全景でだけかかる。原作では部位ごとに濃さが違い、上の飾りは空の青に溶け、札や金の紋章はほぼ地の色で残る。
// from: 濃さが変わる高さの範囲(m) / amount: その下と上での濃さ / color: 下と上の色
const WAITING = { height: 3.1, y: .6 };              // 房で待つ年賀状の影絵の高さと中心(m)
const hazeAmount = { value: 0 };
const rearShade = { value: 1 };                      // 奥の骨組みの明るさ。扉の寄りでは影に沈み、窓の外だけが明るい
const softness = { value: 0 };                       // 扉・札・看板の絵のぼけ。発走の引きの画では、遠いゲートのピントが外れる
const AIR = {
  frame: { from: [3.1, 4.4], amount: [.1, .25], color: ['#a8d0ea', '#4ab4e4'] },
  door: { from: [1, 3.5], amount: [.36, .4], color: ['#5f8d9c', '#9ec6dc'] },
  crest: { from: [4.75, 5.6], amount: [.42, .8], color: ['#4fb2d2', '#2fabec'] },
  sign: { from: [0, 1], amount: [.3, .3], color: ['#ffffff', '#ffffff'] },
  plate: { from: [0, 1], amount: [.08, .08], color: ['#a8d0ea', '#a8d0ea'] },
  emblem: { from: [5.6, 7], amount: [0, .1], color: ['#a8d0ea', '#d8f4ff'] },
  waiting: { from: [1, 2.6], amount: [.55, .4], color: ['#78ad90', '#9ec6dc'] },
};
// 灰色で描いた扉を、磨いた虹色の金属にする。陰は濃い地の色、明るい所は白く抜ける色へ置き換える。
// 照り返し(glint)は合わせ目の近くの桟に集まり、蝶番の側は沈む（参考 0240 の金の扉の光り方）。
// 絵のほうに色を付けると、画素の読み出しで読み込みが止まるので、描くときに計算する
const GILD = `
  uniform sampler2D gildInk;
  float bump(float at, float size) { at /= size; return exp(-at * at); }
  vec4 gild(vec4 leaf, vec2 at) {
    if (leaf.a < .01) return leaf;
    vec3 seen = pow(leaf.rgb / leaf.a, vec3(.4545)), ink = texture2D(gildInk, vec2(.5, at.y)).rgb;
    float high = max(seen.r, max(seen.g, seen.b)), low = min(seen.r, min(seen.g, seen.b)), y = mix(${GATE_LEAF.bottom.toFixed(3)}, ${GATE_LEAF.top.toFixed(3)}, at.y);
    float metal = 1. - clamp(((high - low) / (high + .004) - .06) * 5., 0., 1.);      // 緑の鏡板は、鮮やかさで見分ける
    float glint = bump(y - 2.36, .1) + bump(y - 2.18, .07) + bump(y - 1.64, .1) + bump(y - 1.44, .07) + bump(y - 1.02, .07) + bump(y - .41, .06) + bump(y - .19, .05);
    float tone = high * (.8 + bump(at.x - .06, .245) * (.12 + .55 * glint));
    vec3 lit = mix(ink * pow(min(1., tone / .6), 1.3), vec3(1.), pow(clamp((tone - .6) / .4, 0., 1.), 1.25) * .7);
    return vec4(pow(mix(mix(seen, ink, .1), lit, metal), vec3(2.2)) * leaf.a, leaf.a);
  }`;
function hazy(material, kind = 'frame') {
  const { from, amount, color } = AIR[kind], uniforms = {
    hazeAmount, rearShade, softness, hazeFrom: { value: new THREE.Vector2(...from) }, hazeRange: { value: new THREE.Vector2(...amount) },
    hazeLow: { value: new THREE.Color(color[0]) }, hazeHigh: { value: new THREE.Color(color[1]) },
  };
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHazeY; varying float vDepth;')
      .replace('#include <project_vertex>', `#include <project_vertex>\nvec4 hazeAt = modelMatrix * vec4(transformed, 1.); vHazeY = hazeAt.y; vDepth = hazeAt.z - (${RACE_LAYOUT.gateZ.toFixed(2)});`);
    // 原作の画面の色どうしを混ぜて測った割合なので、sRGB に直してから混ぜる
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float hazeAmount; uniform vec2 hazeFrom; uniform vec2 hazeRange; uniform vec3 hazeLow; uniform vec3 hazeHigh; uniform float rearShade; uniform float softness; varying float vHazeY; varying float vDepth;' + (material.defines?.GILDED ? GILD : ''))
      .replace('#include <map_fragment>', `
        #ifdef USE_MAP
          vec4 painted = texture2D(map, vMapUv, softness);
          #ifdef GILDED
            painted = gild(painted, vMapUv);
          #endif
          diffuseColor *= painted;
        #endif`)
      .replace('#include <opaque_fragment>', `
        outgoingLight *= mix(rearShade, 1., smoothstep(-.7, -.3, vDepth));
        float rise = smoothstep(hazeFrom.x, hazeFrom.y, vHazeY), air = hazeAmount * mix(hazeRange.x, hazeRange.y, rise);
        if (air > .001) {
          float solid = max(diffuseColor.a, .001);
          vec3 seen = pow(max(outgoingLight / solid, 0.), vec3(.4545));
          outgoingLight = pow(mix(seen, pow(mix(hazeLow, hazeHigh, rise), vec3(.4545)), air), vec3(2.2)) * solid;
        }
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'gate-haze';
  return material;
}

// ---------- 骨組み ----------
const FRONT = {
  chord: ['#123c38', '#15424a'], under: '#0d2850', upper: '#2a5a52', post: ['#103636', '#133a50'], side: '#11304e', brace: ['#11343a', '#153c4e'],
  steel: ['#83858f', '#9294a0'], steelSide: ['#6b7888', '#7d8a9c'], seam: '#46454e', gusset: ['#92929b', '#87888f'], rim: '#2b4a70',
  flange: ['#74787b', '#8f949c'], channel: ['#27282c', '#363c44'], channelSide: '#4a5c6c', foot: ['#2a2f33', '#434a4e'],
  pedestal: ['#0d3524', '#0f4034'], strap: ['#0f4a2b', '#175836'], pedestalUnder: '#0e3a60',
};
const BACK = {
  chord: ['#1a5480', '#20639e'], under: '#184684', upper: '#3a7cae', post: ['#1a5c70', '#22668f'], side: '#256a98', brace: ['#1f5f84', '#296f9c'],
  steel: ['#9fb0c2', '#c4d2e2'], steelSide: ['#8a9db2', '#a4b6ca'], seam: '#7e90a4', gusset: ['#cfdbe8', '#b9c7d8'], rim: '#8fb4d4',
  flange: ['#7f92a4', '#95a8bc'], channel: ['#5b6f80', '#76899c'], channelSide: '#6a8296', foot: ['#44525c', '#5a6a76'],
  pedestal: ['#1f625c', '#2c7a72'], strap: ['#2f8078', '#3c9288'], pedestalUnder: '#1f5c7a',
};
const lowHigh = new THREE.Color(), lowHighB = new THREE.Color();
const between = ([a, b], t) => lowHigh.set(a).lerp(lowHighB.set(b), t).clone();
// 正面から見た凸多角形（反時計回り）に厚みを付ける。front は [下の色, 上の色]
function extrude(boxes, points, [z0, z1], { front, under, upper, side }) {
  const ys = points.map((p) => p[1]), low = Math.min(...ys), span = Math.max(...ys) - low || 1;
  const color = Array.isArray(front) ? points.map((p) => between(front, (p[1] - low) / span)) : points.map(() => front);
  for (let i = 1; i < points.length - 1; i++) {
    boxes.quad([0, i, i + 1, i + 1].map((k) => [...points[k], z1]), [0, i, i + 1, i + 1].map((k) => color[k]));
  }
  points.forEach(([x0, y0], i) => {
    const [x1, y1] = points[(i + 1) % points.length], tilt = (x0 - x1) / Math.hypot(x1 - x0, y1 - y0);
    const face = tilt < -.4 ? under : tilt > .4 ? upper : side;
    if (face) boxes.quad([[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]], face);
  });
}
const bar = (boxes, [x0, y0], [x1, y1], width, z, look) => {
  const nx = -(y1 - y0), ny = x1 - x0, k = width / 2 / Math.hypot(nx, ny);
  extrude(boxes, [[x0 - nx * k, y0 - ny * k], [x1 - nx * k, y1 - ny * k], [x1 + nx * k, y1 + ny * k], [x0 + nx * k, y0 + ny * k]], z, look);
};
function buildFrame(boxes, z, c) {
  const deep = [z - .1, z];
  boxes.box([-END - .05, END + .05], [3.717, 3.821], deep, { front: c.chord, bottom: c.under, top: c.upper });
  POSTS.forEach((x, k) => {
    // トラスの縦桟と斜材
    boxes.box([x - .058, x + .058], [3.19, 3.72], deep, { front: c.post, left: c.side, right: c.side });
    if (k < 10) {
      const y0 = BRACES[k] ? 3.22 : 3.72, y1 = BRACES[k] ? 3.72 : 3.22;
      bar(boxes, [x + .03, y0], [x + PITCH - .03, y1], .08, [z - .09, z - .012], { front: c.brace, under: c.under, upper: c.upper, side: c.side });
      boxes.box([x + .3, x + PITCH - .3], [3.109, 3.18], [z - .06, z - .02], { front: c.gusset[1], bottom: c.steelSide[0] });
    }
    // 柱: 上は明るい鋼板、下は両縁だけ明るい溝形
    boxes.box([x - .055, x + .055], [2.22, 3.15], [z - .12, z], { front: c.steel, left: c.steelSide, right: c.steelSide });
    for (const [a, b] of [[-.0775, -.044], [.044, .0775]]) boxes.box([x + a, x + b], [0, 2.26], deep, { front: c.flange, left: c.channelSide, right: c.channelSide, top: c.steel[1] });
    boxes.box([x - .044, x + .044], [0, 2.26], [z - .1, z - .02], { front: c.channel });
    boxes.box([x - .1, x + .1], [-.075, 0], [z - .13, z + .025], { front: c.foot, left: c.foot[0], right: c.foot[0], top: c.foot[1] });
    // 持ち送り: 柱から左右へ開く鋼板と、下の縁を走る濃い線
    extrude(boxes, [[x - .055, 2.903], [x + .055, 2.903], [x + .27, 3.109], [x + .36, 3.109], [x + .36, 3.193], [x - .36, 3.193], [x - .36, 3.109], [x - .27, 3.109]], [z - .05, z + .004],
      { front: c.gusset, under: c.steelSide[0], upper: c.steel[1], side: c.steelSide[1] });
    for (const s of [-1, 1]) {
      bar(boxes, [x + s * .055, 2.901], [x + s * .272, 3.108], .02, [z - .04, z + .01], { front: c.rim });
      bar(boxes, [x + s * .27, 3.1], [x + s * .37, 3.1], .02, [z - .04, z + .01], { front: c.rim });
    }
    boxes.box([x - .009, x + .009], [2.2, 3.193], [z, z + .007], { front: c.seam });
  });
}
function buildStalls(boxes) {
  for (let i = 0; i < 10; i++) {
    const x = POSTS[i] + PITCH / 2;
    for (const [z, c] of [[0, FRONT], [REAR, BACK]]) {
      // 番号札の受け台（明るい帯金が2本）
      boxes.box([x - .36, x + .36], [3.082, 3.213], [z - .07, z + .1], { front: c.pedestal, bottom: c.pedestalUnder, left: c.side, right: c.side, top: c.upper });
      for (const s of [-1, 1]) boxes.box([x + s * .14 - .045, x + s * .14 + .045], [3.079, 3.217], [z + .1, z + .112], { front: c.strap, bottom: c.pedestalUnder });
    }
    // 番号札の厚み
    boxes.box([x - .228, x + .228], [PLATE_Y - .223, PLATE_Y + .223], [.02, .066], { front: '#8a6a1c', left: '#6f5414', right: '#6f5414', bottom: '#5c4510' });
    // 房の奥の扉: 金網の下半分から見える、濃い板
    boxes.box([x - .6, x + .6], [-.14, 1.3], [REAR - .06, REAR + .02], { front: ['#38504f', '#4a6664'], top: '#8a9ba0', bottom: '#26383a' });
  }
  for (const x of POSTS) {
    // 前後の骨組みをつなぐ梁と、房を仕切る腰板
    for (const [y0, y1, side, under] of [[3.717, 3.821, ['#134064', '#1a4a5c'], '#123266'], [3.15, 3.25, ['#123c34', '#174a40'], '#0f3340']]) {
      boxes.box([x - .045, x + .045], [y0, y1], [REAR, -.1], { left: side, right: side, bottom: under, top: '#2f6a70' });
    }
    boxes.box([x - .028, x + .028], [.08, 1.34], [REAR + .1, -.12], { left: ['#46545c', '#66767e'], right: ['#46545c', '#66767e'], top: '#93a3ac', bottom: '#2a343a' });
  }
}

// ---------- 両端: 斜材の箱・操作盤・踏み台と車輪 ----------
function drum(boxes, [x, y, z], radius, half, axis, wall, cap) {
  const N = 20, at = (a, side, r = radius) => (axis === 'y' ? [x + Math.sin(a) * r, y + side * half, z + Math.cos(a) * r] : [x + side * half, y + Math.cos(a) * r, z + Math.sin(a) * r]);
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU, b = (i + 1) / N * TAU, m = (a + b) / 2, light = axis === 'y' ? .5 + .5 * Math.cos(m - .5) : .5 + .5 * Math.cos(m);
    boxes.quad([at(a, -1), at(b, -1), at(b, 1), at(a, 1)], between(wall, light));
    for (const s of [-1, 1]) {
      const ring = s > 0 ? [a, b] : [b, a];
      boxes.quad([at(0, s, 0), at(ring[0], s), at(ring[1], s), at(ring[1], s)], cap[0]);
      if (cap[1]) boxes.quad([at(0, s * 1.02, 0), at(ring[0], s * 1.02, radius * .55), at(ring[1], s * 1.02, radius * .55), at(ring[1], s * 1.02, radius * .55)], cap[1]);
    }
  }
}
function buildEnds(boxes) {
  const steel = { front: ['#a4a9b8', '#8e92a2'], under: '#5d6a7c', upper: '#b4bccb', side: '#7f879a' }, green = { front: FRONT.post, under: FRONT.under, upper: FRONT.upper, side: FRONT.side };
  for (const s of [-1, 1]) {
    const span = (a, b) => (s > 0 ? [a, b] : [-b, -a]), put = (a, b) => [s * a, b];
    const poly = (points) => (s > 0 ? points : [...points].reverse()).map(([a, b]) => put(a, b));
    for (const z of [0, -.62]) {
      boxes.box(span(7.59, 7.687), [3.19, 3.8], [z - .09, z], { front: FRONT.post, left: FRONT.side, right: FRONT.side });
      boxes.box(span(END, 7.687), [3.19, 3.285], [z - .09, z], { front: FRONT.chord, bottom: FRONT.under });
      boxes.box(span(END, 7.687), [3.717, 3.821], [z - .09, z], { front: FRONT.chord, bottom: FRONT.under });
    }
    // 斜材は手前が右下がり。奥は右端だけ逆向きで、重なって×に見える
    bar(boxes, [s > 0 ? 7.3 : -7.6, 3.75], [s > 0 ? 7.6 : -7.3, 3.25], .06, [-.07, -.01], green);
    bar(boxes, [s > 0 ? 7.6 : -7.6, 3.75], [s > 0 ? 7.3 : -7.3, 3.25], .06, [-.69, -.63], { ...green, front: ['#133f4a', '#17504f'] });
    bar(boxes, put(7.62, 3.21), put(7.3, 2.82), .07, [-.5, -.42], { ...green, front: ['#16505a', '#154838'] });
    // 外側の細い柱・斜めの支え・横桟
    extrude(boxes, poly([[7.6, 1.1], [7.69, 1.1], [7.67, 3.21], [7.6, 3.21]]), [-.09, 0], steel);
    bar(boxes, put(7.315, 2.4), put(7.6, 3.18), .075, [-.3, -.22], steel);
    boxes.box(span(7.3, 7.64), [2.15, 2.235], [-.09, -.01], { front: ['#77868e', '#8c9aa2'], bottom: '#55646c' });
    // 操作盤
    extrude(boxes, poly([[7.29, .57], [7.735, .57], [7.7, 1.19], [7.29, 1.19]]), [-.42, 0], { front: ['#2b3136', '#3c474c'], upper: '#dfe6ec', side: '#363f45' });
    const plate = (a, b, y0, y1, z, front) => boxes.box(span(a, b), [y0, y1], [0, z], { front });
    plate(7.37, 7.625, 1.055, 1.11, .003, '#1a2023'); plate(7.385, 7.61, .72, 1.03, .003, '#4c585c'); plate(7.4, 7.595, .735, 1.015, .006, ['#373f43', '#414c50']);
    plate(7.4, 7.595, .995, 1.015, .008, '#20282b'); plate(7.48, 7.518, .932, .962, .01, '#74303c'); plate(7.46, 7.5, .88, .905, .009, '#2d3639'); plate(7.385, 7.61, .6, .7, .003, '#23282c');
    // 踏み台（手前へ張り出し、わずかに外へ開く）
    const deck = [[7.28, 0], [7.745, 0], [7.93, 1.4], [7.47, 1.4]].map(([a, z]) => [s * a, .585, z]), drop = (p, d) => [p[0], p[1] - d, p[2]];
    const face = (points, colors) => boxes.quad(s > 0 ? points : [...points].reverse(), colors);
    face([deck[3], deck[2], deck[1], deck[0]], '#5d6165');
    face([drop(deck[0], .09), drop(deck[3], .09), deck[3], deck[0]], '#1b1f22'); face([drop(deck[3], .05), drop(deck[2], .05), deck[2], deck[3]], '#4b5054');
    face([drop(deck[2], .06), drop(deck[1], .06), deck[1], deck[2]], '#3c4144'); face([drop(deck[0], .09), drop(deck[1], .09), drop(deck[2], .06), drop(deck[3], .09)], '#1e2326');
    boxes.box(span(7.47, 7.56), [-LIFT, .53], [1.02, 1.1], { front: '#14171a', left: '#1c2125', right: '#1c2125' });
    drum(boxes, [s * 7.735, .02, 1.12], .165, .5, 'y', ['#2c3437', '#5b686b'], ['#3a4446']);
    for (const [x, z] of [[7.42, -.9], [7.48, -2.45]]) drum(boxes, [s * x, -LIFT + .42, z], .42, .11, 'x', ['#1c2429', '#4a565e'], ['#2b353b', '#59666e']);
  }
}

// ---------- 看板の額縁・発走灯・波の土台 ----------
const bow = (x) => -.0105 * x * x;
const FACE = { bottom: 3.968, top: 4.573 };
function buildSignFrame(boxes) {
  const N = 26, HALF = 4.6;
  const along = (y0, y1, z, front, { under, back = -.06, half = HALF } = {}) => {
    for (let i = 0; i < N; i++) {
      const a = (i / N * 2 - 1) * half, b = ((i + 1) / N * 2 - 1) * half;
      const p = (x, y, depth = z) => [x, y + bow(x), depth];
      boxes.quad([p(a, y0), p(b, y0), p(b, y1), p(a, y1)], [front[0], front[0], front[1], front[1]]);
      if (under) boxes.quad([p(a, y0, back), p(b, y0, back), p(b, y0), p(a, y0)], under);
    }
  };
  along(FACE.bottom - .127, FACE.bottom + .004, .17, ['#1c4a33', '#255c38'], { under: '#0e2a44', back: .12, half: 4.52 });
  along(FACE.bottom, FACE.bottom + .008, .172, ['#3f8054', '#3f8054'], { half: 4.46 });
  along(FACE.top - .004, FACE.top + .03, .14, ['#3a1f26', '#26382a'], { half: 4.6 });
  along(FACE.top + .025, FACE.top + .065, .19, ['#234c34', '#305c40'], { under: '#1b3a28', back: .1, half: 4.68 });
  along(FACE.top + .06, FACE.top + .145, .25, ['#1d5430', '#26683a'], { under: '#183f2a', back: .19, half: 4.735 });
  for (const s of [-1, 1]) {
    const poly = (points) => (s > 0 ? points : [...points].reverse()).map(([a, b]) => [s * a, b]);
    extrude(boxes, poly([[4.42, 3.64], [4.575, 3.635], [4.745, 4.38], [4.58, 4.4], [4.44, 3.74]]), [-.06, .175], { front: ['#1c5530', '#1f4f34'], under: '#10324c', upper: '#2d6a48', side: '#17404a' });
    extrude(boxes, poly([[4.56, 4.36], [4.775, 4.395], [4.775, 4.482], [4.56, 4.503]]), [-.06, .255], { front: ['#23623a', '#2f8246'], under: '#17402c', upper: '#3a9054', side: '#1a4c3c' });
    // 端の飾りが載る桟。左右の端では上弦材の上にもう一段重なる
    boxes.box(s > 0 ? [5.9, 7.71] : [-7.71, -5.9], [3.795, 3.872], [-.12, .1], { front: ['#1a4f2c', '#246338'], bottom: '#123f3c', left: '#174a38', right: '#174a38' });
    // 発走灯（全景とパンで見える大きさのもの。寄りのカットは lamp-model が受け持つ）
    const x = s * 4.35;
    boxes.box([x - .15, x + .15], [3.175, 3.51], [.02, .16], { front: '#241d22', left: '#2b2830', right: '#2b2830', bottom: '#1a1619', top: '#3c3a42' });
    boxes.box([x - .118, x + .118], [3.205, 3.465], [.16, .166], { front: ['#5a262c', '#3c1b22'] });
  }
}
function buildSignFace(texture) {
  const [low, high] = GATE_SIGN.half, N = 40, position = [], uv = [], index = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N * 2 - 1;
    for (const [half, y, v] of [[low, FACE.bottom, 0], [high, FACE.top, 1]]) {
      const x = t * half; position.push(x, y + bow(x), .12); uv.push(.5 + x / (high * 2), v);
    }
    if (i < N) { const a = i * 2; index.push(a, a + 2, a + 3, a, a + 3, a + 1); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(index);
  return new THREE.Mesh(geometry, hazy(new THREE.MeshBasicMaterial({ map: texture, fog: false }), 'sign'));
}
// 左半分の飾りを右へも返して貼る。back を奥へずらして重ね、鋳物の厚みに見せる
function crest(texture, { place: { x: [x0, x1], y: [y0, y1] } }, z, order) {
  const quads = (depth) => [1, -1].map((s) => ({ points: s > 0 ? [[x0, y0, depth], [x1, y0, depth], [x1, y1, depth], [x0, y1, depth]] : [[-x1, y0, depth], [-x0, y0, depth], [-x0, y1, depth], [-x1, y1, depth]], u: s > 0 ? [0, 1] : [1, 0] }));
  const back = quadMesh(quads(z - .09), hazy(cutout(texture, { color: 0x4f6a72 }), 'crest')), front = quadMesh(quads(z), hazy(cutout(texture), 'crest'));
  back.renderOrder = order; front.renderOrder = order + .1;
  return [back, front];
}

// ---------- 正体が明かされる瞬間の光 ----------
// 10房ぶんの板を1枚のメッシュにまとめ、房ごとの強さを uniform で渡す（1 draw call）
const RAINBOW = `
  vec3 rainbow(float t) {
    vec3 c = mix(vec3(1., .3, .5), vec3(1., .82, .32), smoothstep(0., .26, t));
    c = mix(c, vec3(.42, .98, .52), smoothstep(.26, .42, t));
    c = mix(c, vec3(.22, .92, 1.), smoothstep(.42, .62, t));
    return mix(c, vec3(.9, .5, 1.), smoothstep(.7, 1., t));
  }`;
class DoorGlow {
  constructor(gates) {
    const { width, bottom, top } = DOOR_GLOW, mask = painting('doorGlow', { raw: true });
    this.mesh = quadMesh(gates.map(({ x }) => ({ points: [[x - width / 2, bottom, .5], [x + width / 2, bottom, .5], [x + width / 2, top, .5], [x - width / 2, top, .5]] })), null);
    this.mesh.geometry.setAttribute('aGate', new THREE.Float32BufferAttribute(gates.flatMap((_, i) => [i, i, i, i]), 1));
    this.levels = gates.map(() => new THREE.Vector2());
    this.mesh.material = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { map: { value: mask }, level: { value: this.levels }, kind: { value: gates.map(({ kind }) => ({ silver: 0, gold: 1, rainbow: 2 }[kind])) } },
      vertexShader: `
        attribute float aGate; uniform vec2 level[10]; uniform float kind[10]; varying vec2 vUv; varying vec2 vLevel; varying float vKind;
        void main() {
          int i = int(aGate + .5); vUv = uv; vLevel = level[i]; vKind = kind[i];
          gl_Position = vLevel.x + vLevel.y > .003 ? projectionMatrix * modelViewMatrix * vec4(position, 1.) : vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: `
        uniform sampler2D map; varying vec2 vUv; varying vec2 vLevel; varying float vKind;
        ${RAINBOW}
        void main() {
          vec2 m = texture2D(map, vUv).rg;
          // 銀は最も明るい瞬間でも扉の柄がうっすら透ける。金は真っ白に焼けてから、黄色い膜になって残る（裾ほど橙に寄る）
          float body = m.r * vLevel.x * mix(.84, 1.03, vUv.y) * (vKind < .5 ? .5 : 1.), spot = m.g * vLevel.y;
          vec3 film = mix(vec3(1., .6, .035), vec3(1., .78, .06), smoothstep(.3, .8, vUv.y));
          vec3 gold = mix(mix(film, vec3(1., .95, .22), smoothstep(.25, .8, body)), mix(vec3(1., .5, .03), vec3(1., .9, .16), smoothstep(.05, .4, spot)), spot / (spot + body + .01));
          vec3 tint = vKind < .5 ? vec3(.9, .95, .96) : vKind < 1.5 ? gold : rainbow(vUv.y);
          // 強いうちは芯が白く、縁にだけ色が残る。弱まると扉の上に色の膜として重なる
          float core = smoothstep(.55, .98, body) * mix(.93, .68, step(.5, vKind) * step(vKind, 1.5));
          vec3 color = mix(tint, vec3(1.), max(core, spot * .75));
          float alpha = 1. - (1. - min(1., body * 1.12)) * (1. - spot);
          // 半分は足し算で重ね、弱い光でも扉がくすまず明るく透ける
          gl_FragColor = vec4(color * alpha * 1.2, alpha * .74);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh.renderOrder = 5; this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  // levels: 房の添字 → { glow: 扉の形の光, spark: 玉ぼけ }
  set(levels) {
    let any = false;
    this.levels.forEach((v, i) => { const { glow = 0, spark = 0 } = levels?.(i) ?? {}; v.set(glow, spark); any ||= glow + spark > .003; });
    this.mesh.visible = any;
  }
}

// ---------- 組み立て ----------
export function* buildGate(W) {
  const gate = new THREE.Group();
  gate.position.set(0, LIFT, RACE_LAYOUT.gateZ);
  const boxes = new PaintedBoxes();
  buildFrame(boxes, REAR, BACK); buildStalls(boxes);
  yield;
  buildFrame(boxes, 0, FRONT); buildSignFrame(boxes);
  yield;
  const frame = boxes.mesh({ fog: false, side: THREE.DoubleSide });
  hazy(frame.material);
  // 両端の車輪や操作盤は、10番の扉へ寄るカットだけ外す（画面の隅を塞ぐため）
  const edges = new PaintedBoxes(); buildEnds(edges);
  const ends = edges.mesh({ side: THREE.DoubleSide }); ends.material = frame.material;
  gate.add(frame, ends);
  yield;

  const gates = Array.from({ length: 10 }, (_, i) => {
    const n = 10 - i, isSSR = n === GACHA.ssrGate, isSR = GACHA.srGates.includes(n);
    return { n, x: gateX(n), isSSR, isSR, kind: isSSR ? 'rainbow' : isSR ? 'gold' : 'silver' };
  });
  // 番号札は、10個並べた1枚の絵から切り出す
  const plateMaterial = hazy(new THREE.MeshBasicMaterial({ fog: false }), 'plate');
  plateMaterial.map = painting('gatePlates', { anisotropy: 8 });
  const [pw, ph] = [GATE_PLATE.width / 2, GATE_PLATE.height / 2];
  gate.add(quadMesh(gates.map(({ x }, i) => ({ points: [[x - pw, PLATE_Y - ph, .068], [x + pw, PLATE_Y - ph, .068], [x + pw, PLATE_Y + ph, .068], [x - pw, PLATE_Y + ph, .068]], u: [i / 10 + .0006, (i + 1) / 10 - .0006] })),
    plateMaterial));
  yield;

  // 看板の文字は Georgia で書く。Worker でも同じ字形になるとは限らないので、ここで描く
  gate.add(buildSignFace(ct(2048, 141, paintGateSign, { anisotropy: 8 })));
  yield;
  gate.add(...crest(painting('crestWave', { premultiply: true }), CREST_WAVE, .03, 1));
  gate.add(...crest(painting('crestTop', { premultiply: true }), CREST_TOP, .1, 1));
  const { x: [ex0, ex1], y: [ey0, ey1] } = EMBLEM.place;
  const emblem = quadMesh([{ points: [[ex0, ey0, .2], [ex1, ey0, .2], [ex1, ey1, .2], [ex0, ey1, .2]] }], hazy(cutout(painting('emblem', { premultiply: true })), 'emblem'));
  emblem.renderOrder = 2;
  gate.add(emblem);
  W.signGlints = new SignGlints({ half: 4.6, y: [3.98, 4.74], bow: -.0105, z: .3 });
  gate.add(W.signGlints.mesh);

  // 地面に落ちる帯状の影
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(17.6, 4.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, color: 0x1a3f22,
    alphaMap: painting('gateShadow') }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, -LIFT + .012, -1.35); shadow.renderOrder = 1;
  gate.add(shadow);
  yield;

  // 扉は房ごとに2枚。色は3種の絵を貼り替える
  const leaf = (name) => hazy(cutout(painting(name, { premultiply: true, anisotropy: 8 })), 'door');
  W.gateLeafMats = { silver: leaf('leafSilver'), gold: leaf('leafGold'), rainbow: leaf('leafRainbow') };
  W.gateLeafMats.rainbow.defines = { GILDED: 1 };
  W.gateLeafMats.rainbow.userData.uniforms.gildInk = { value: painting('gildInk', { raw: true }) };
  const height = GATE_LEAF.peak - GATE_LEAF.foot, right = new THREE.PlaneGeometry(GATE_LEAF.length, height), left = flipU(right.clone());
  const shade = hazy(cutout(painting('cardShade', { premultiply: true })), 'waiting'), card = new THREE.PlaneGeometry(1, 1);
  W.gateObjs = gates.map((info, i) => {
    const group = new THREE.Group();
    group.position.x = info.x;
    const leaves = [];
    const doors = [-1, 1].map((s) => {
      const hinge = new THREE.Group(), fold = new THREE.Group();
      hinge.position.set(s * GATE_LEAF.half, 0, .05); fold.rotation.y = s * FOLD;
      const mesh = new THREE.Mesh(s > 0 ? right : left, W.gateLeafMats.silver);
      mesh.position.set(-s * GATE_LEAF.length / 2, GATE_LEAF.foot + height / 2, 0);
      mesh.renderOrder = 4; leaves.push(mesh);
      fold.add(mesh); hinge.add(fold); group.add(hinge);
      return hinge;
    });
    // 房の中で出番を待つ年賀状の影
    const shadowCard = new THREE.Mesh(card, shade);
    // 斜めに構えて待つ。金網の幅いっぱいにはならず、左右に奥の光が残る。下の端は扉の下から少しのぞく
    // （原作は、扉の下に出走を待つ足が並んで見える）
    shadowCard.scale.set(1.12, WAITING.height, 1); shadowCard.position.set((i % 2 ? 1 : -1) * .07, WAITING.y, -.62); shadowCard.rotation.y = (i % 2 ? 1 : -1) * (.78 + (i * 7 % 5) * .05); shadowCard.renderOrder = 3;
    group.add(shadowCard);
    gate.add(group);
    return { ...info, group, doors, leaves, shadow: shadowCard, revealed: false };
  });
  yield;

  W.gateGlow = new DoorGlow(gates);
  gate.add(W.gateGlow.mesh);
  const inks = { silver: ['#ffffff', '#f2f8ff', '#e6f0ff'], gold: ['#fff2a8', '#ffe46a', '#fff9dc'], rainbow: ['#ff8ae0', '#ffe66e', '#7dffc0', '#7ae8ff', '#ff7a6a', '#ffffff', '#c79bff'] };
  W.gateBursts = new GateBursts(gates.map(({ x, kind }) => ({ x, colors: inks[kind].map((hex) => new THREE.Color(hex)) })), { z: .72, yMin: .05, yMax: 2.5, halfWidth: .84 });
  gate.add(W.gateBursts.points);
  // 全景では全房とも鉄色で、横パンで光った瞬間にはじめて金・虹へ変わる（参考 0148→0159, 0590→0594）
  W.revealGate = (go, shown = true) => {
    go.revealed = shown;
    for (const mesh of go.leaves) mesh.material = W.gateLeafMats[shown ? go.kind : 'silver'];
  };
  // 遠い全景では、番号札だけが日を受けて明るく浮く
  W.setGateHaze = (amount) => { hazeAmount.value = amount; plateMaterial.color.setScalar(1 + amount * .7); };
  // 扉の寄りと発走（参考 0237–0252）では日が手前から差す。房の奥は影に沈み、地面の影の色も変わる
  // far: 引いた割合(0–1)。遠ざかるほど影は芝に溶け、扉の絵はぼける
  W.setGateClose = (close, far = 0) => {
    rearShade.value = close ? .16 + far * .5 : 1; softness.value = close ? far * 1.6 : 0; ends.visible = !close || far > .5;
    // 影の板は遠目の全景と横パンだけ。寄りの影は、芝と立った葉のシェーダーが自分で受ける
    shadow.visible = !close; W.setGateShade(close ? 1 - far * .9 : 0);
  };
  // light: 房の添字 → { glow: 扉の形の光, spark: 散る光の粒 }。px は 1m 先の 1m が画面で占める画素数
  W.lightGate = (dt, t, light, px) => {
    W.signGlints.material.uniforms.time.value = t;
    W.gateGlow.set(light);
    W.gateBursts.material.uniforms.uPx.value = px;
    W.gateBursts.update(dt, t, light ? (i) => light(i)?.spark ?? 0 : null);
    // 出番を待つ年賀状は、房ごとに拍をずらしてそわそわと浮き沈みする
    W.gateObjs.forEach(({ shadow: waiting }, i) => {
      waiting.position.y = WAITING.y + Math.sin(t * 3.7 + i * 2.4) * .07;
      waiting.rotation.z = Math.sin(t * 2.9 + i * 1.7) * .035;
    });
  };
  W.resetGate = () => {
    W.setGateHaze(0); gate.visible = true; W.setGateClose(false);
    for (const go of W.gateObjs) {
      W.revealGate(go); go.shadow.visible = true;
      for (const door of go.doors) door.rotation.y = 0;
    }
    W.gateGlow.set(null); W.gateBursts.reset(); W.signGlints.mesh.visible = false;
  };
  W.gatesG = gate;
  return gate;
}
