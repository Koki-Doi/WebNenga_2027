// ゲート全景で太陽から左下へ並ぶレンズフレア（参考 0138–0156）。
// カメラではなく画面に貼り付くので、位置は原作の画面座標(588×1280)で持ち、全部を1枚のメッシュで描く
import * as THREE from 'three';

// [形, 始めの中心, 終わりの中心, 半径, 足す光(linear)]。形: 0 = 円盤 / 1 = 細い輪 / 2 = にじみ
const GHOSTS = [
  [0, [443, 262], [430, 280], 70, [.066, .098, .014]],
  [1, [462, 239], [446, 257], 61, [.042, .055, .024]],
  [0, [399, 335], [388, 350], 82, [.034, .05, .012]],
  [1, [378, 357], [365, 371], 22, [.05, .065, .03]],
  [0, [327, 429], [308, 451], 25, [.01, .125, .034]],
  [2, [302, 462], [296, 470], 105, [.012, .1, .03]],
];
export class LensFlare {
  constructor() {
    const corner = [], from = [], look = [], light = [], index = [];
    GHOSTS.forEach(([kind, start, end, radius, color], i) => {
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        corner.push(x, y, 0); from.push(...start, ...end); look.push(kind, radius); light.push(...color);
      }
      index.push(...[0, 1, 2, 0, 2, 3].map((v) => v + i * 4));
    });
    const geometry = new THREE.BufferGeometry();
    for (const [name, array, size] of [['position', corner, 3], ['aFrom', from, 4], ['aLook', look, 2], ['aLight', light, 3]]) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(array, size));
    }
    geometry.setIndex(index);
    this.uniforms = { amount: { value: 0 }, progress: { value: 0 } };
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: this.uniforms,
      vertexShader: `
        attribute vec4 aFrom; attribute vec2 aLook; attribute vec3 aLight; uniform float progress;
        varying vec2 vAt; varying vec3 vLight; varying float vKind; varying float vRadius;
        void main() {
          vec2 p = mix(aFrom.xy, aFrom.zw, progress) + position.xy * aLook.y * 1.06;
          // 原作の画面の幅は、こちらの 9:16 の画面の中央 81.6%
          gl_Position = vec4((p.x - 294.) / 360., (640. - p.y) / 640., 0., 1.);
          vAt = position.xy * 1.06; vLight = aLight; vKind = aLook.x; vRadius = aLook.y;
        }`,
      fragmentShader: `
        uniform float amount; varying vec2 vAt; varying vec3 vLight; varying float vKind; varying float vRadius;
        void main() {
          float d = length(vAt), soft = 1.4 / vRadius;
          float disc = (1. - smoothstep(1. - soft, 1. + soft, d)) * mix(.82, 1., d * d);
          float ring = exp(-pow((d - .96) * vRadius / 1.3, 2.));
          float haze = pow(max(0., 1. - d), 1.6);
          float k = vKind < .5 ? disc : vKind < 1.5 ? ring : haze;
          gl_FragColor = vec4(vLight * k * amount, 1.);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.visible = false;
  }
  // amount: 明るさ（1 = 白が引いた後の落ち着いた状態）, progress: 流れた割合(0–1)
  set(amount = 0, progress = 0) {
    this.mesh.visible = amount > .01;
    this.uniforms.amount.value = amount; this.uniforms.progress.value = progress;
  }
}
