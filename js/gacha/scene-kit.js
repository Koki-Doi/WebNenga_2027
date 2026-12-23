// 3D場面づくりの共通部品: canvas テクスチャ・マテリアル・箱と板
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { sharedGeometry } from './model-geometry.js';
import { deliver } from './painter.js';
import { surface } from './paint-kit.js';

export const TAU = Math.PI * 2;
export const rand = (a, b) => a + Math.random() * (b - a);

// ---------- canvas に描いた絵のテクスチャ ----------
// repeat: 'x' は横へ、'xy' は縦横へ並べる / raw: 色ではなく倍率や濃さの絵
function dress(texture, { anisotropy = 4, premultiply = false, repeat = '', raw = false } = {}) {
  texture.colorSpace = raw ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  // 透過の縁が黒ずまないよう、切り抜き用は乗算済みアルファで持つ（cutout マテリアルと対）
  texture.premultiplyAlpha = premultiply;
  if (repeat) texture.wrapS = THREE.RepeatWrapping;
  if (repeat === 'xy') texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
function painted(w, h, draw) {
  const canvas = surface(w, h);
  draw(canvas.getContext('2d'), w, h);
  return canvas;
}
// その場で描く（文字を含む絵と、ごく小さな絵）
export const ct = (w, h, draw, options) => dress(new THREE.CanvasTexture(painted(w, h, draw)), options);
// 絵が後から届くテクスチャ。届くまでは空のままなので、組み立てを先に進められる
const awaited = [];
function later(arrival, options) {
  const texture = dress(new THREE.Texture(), options);
  awaited.push(arrival.then((image) => { texture.image = image; texture.needsUpdate = true; return texture; }));
  return texture;
}
// 裏で描いて届けてもらう（paintings.js の一覧）
export const painting = (name, options) => later(deliver(name), options);
// when を待ってから、その場で描く（ページのフォントで文字を書く絵）
export const ctAfter = (when, w, h, draw, options) => later(when.then(() => painted(w, h, draw)), options);
// 前に呼んでから頼んだ絵が、すべて貼られるのを待つ。貼ったテクスチャを返す
export const paintingsReady = () => Promise.all(awaited.splice(0));

// ---------- マテリアル ----------
// 三段階のセル影。補間を切り、ゲーム内モデルらしい明快な陰影にする。
let toonGradient = null;
function toonMaterial(o = {}) {
  if (!toonGradient) {
    toonGradient = new THREE.DataTexture(new Uint8Array([72, 158, 255]), 3, 1, THREE.RedFormat, THREE.UnsignedByteType);
    toonGradient.minFilter = THREE.NearestFilter;
    toonGradient.magFilter = THREE.NearestFilter;
    toonGradient.generateMipmaps = false;
    toonGradient.needsUpdate = true;
  }
  const { roughness, metalness, envMapIntensity, ...toonOpts } = o;
  return new THREE.MeshToonMaterial({ gradientMap: toonGradient, ...toonOpts });
}
export const M = {
  basic: (o) => new THREE.MeshBasicMaterial(o),
  std: (o) => toonMaterial(o),
  add: (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, ...o }),
};
// 乗算済みアルファの切り抜き板（ゲート扉・雲・鋳鉄飾り）。遠景でも格子が滑らかに薄まる。
// 色は tint で乗算できるが、opacity は効かない（アルファを別に落とすと縁が光るため）
export function cutout(map, o = {}) {
  return new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...o,
  });
}

// ---------- メッシュ ----------
export function flipU(geometry) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  return geometry;
}
export function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(sharedGeometry(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d)), mat);
  m.position.set(x, y, z);
  return m;
}
export function rbox(w, h, d, radius, mat, x = 0, y = 0, z = 0) {
  const safeRadius = Math.min(radius, w * .22, h * .22, d * .45);
  const m = new THREE.Mesh(sharedGeometry(`rounded:${w}:${h}:${d}:${safeRadius}`, () => new RoundedBoxGeometry(w, h, d, 2, safeRadius)), mat);
  m.position.set(x, y, z);
  return m;
}

// 同じ絵を貼る四角形を1枚のメッシュにまとめる（1 draw call）。points は左下・右下・右上・左上の順
export function quadMesh(quads, material) {
  const position = [], uv = [], index = [];
  quads.forEach(({ points, u = [0, 1], v = [0, 1] }, i) => {
    for (const p of points) position.push(...p);
    uv.push(u[0], v[0], u[1], v[0], u[1], v[1], u[0], v[1]);
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

// ---------- 面ごとに色を持つ箱の寄せ集め ----------
// 照明計算をせず、面の向きごとに塗り分けた色を頂点カラーで持たせる（1 draw call）。
// 原作の画は陰影を描き込んだ背景なので、光源ではなく「どの面が明るいか」を直接決める。
export class PaintedBoxes {
  constructor() { this.position = []; this.color = []; this.index = []; this.tint = new THREE.Color(); }
  // 4点（反時計回り）の面を足す。colors は1色、または4頂点ぶん
  quad(points, colors) {
    const base = this.position.length / 3;
    points.forEach((p, i) => {
      this.position.push(p[0], p[1], p[2]);
      const c = this.tint.set(Array.isArray(colors) ? colors[i] : colors);
      this.color.push(c.r, c.g, c.b);
    });
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }
  // faces: { front(+z), back(-z), left(-x), right(+x), top, bottom }。値は1色か [下の色, 上の色]
  box([x0, x1], [y0, y1], [z0, z1], faces) {
    const v = (value, order) => (Array.isArray(value) ? order.map((i) => value[i]) : value);
    const { front, back, left, right, top, bottom } = faces;
    if (front) this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], v(front, [0, 0, 1, 1]));
    if (back) this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], v(back, [0, 0, 1, 1]));
    if (right) this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], v(right, [0, 0, 1, 1]));
    if (left) this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], v(left, [0, 0, 1, 1]));
    if (top) this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], v(top, [0, 0, 1, 1]));
    if (bottom) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], v(bottom, [0, 0, 1, 1]));
    return this;
  }
  mesh(options = {}) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    geometry.setIndex(this.index);
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, ...options }));
  }
}
