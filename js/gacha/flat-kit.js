// 画面に貼り付く2Dの画（セリフ・★3の名前の帯）の道具。
// 座標は原作の画面の px（588×1280）をそのまま使い、y は下向き。こちらの画面は 9:16 なので左右に 66px ずつ広い。
// 色は計算せず、塗った色がそのまま画面に出る（後処理もかけない）
import * as THREE from 'three';
import { surface } from './paint-kit.js';

export const SCREEN = Object.freeze({ left: -66, right: 654, top: 0, bottom: 1280, width: 720, height: 1280, cx: 294, cy: 640 });

// 乗算済みアルファで重ねる。add を 1 にすると、下の画を隠さず光だけを足す
const PAINT = {
  transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
};
const FLAT_VERTEX = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
export function flatMaterial(uniforms, fragmentShader, vertexShader = FLAT_VERTEX) {
  return new THREE.ShaderMaterial({ ...PAINT, uniforms, vertexShader, fragmentShader });
}
export const ink = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// ---------- 層 ----------
// 足した順に重なる
export class FlatLayer {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(SCREEN.left, SCREEN.right, SCREEN.top, SCREEN.bottom, -10, 10);
    this.order = 0;
  }
  add(...items) {
    for (const item of items) {
      const mesh = item.mesh ?? item;
      mesh.renderOrder = this.order++;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    }
    return items[0];
  }
  render(renderer) { renderer.render(this.scene, this.camera); }
}
// 画面の範囲を覆う四角。uv は左上が (0, 0)
export function flatQuad([x0, y0, x1, y1], material) {
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.attributes.uv.array.set([0, 1, 1, 1, 0, 0, 1, 0]);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
  mesh.scale.set(x1 - x0, y1 - y0, 1);
  return mesh;
}

// ---------- canvas に描いた絵 ----------
// 画面の範囲 [左, 上, 右, 下] を、1px あたり density 画素で描く。draw は画面の px のまま描ける
export function picture(box, density, draw) {
  const [x0, y0, x1, y1] = box, canvas = surface(Math.ceil((x1 - x0) * density), Math.ceil((y1 - y0) * density));
  const g = canvas.getContext('2d');
  g.scale(density, density); g.translate(-x0, -y0);
  draw(g, density);
  const texture = new THREE.CanvasTexture(canvas);
  texture.premultiplyAlpha = true;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return { box, texture, width: canvas.width / density, height: canvas.height / density };
}
const QUAD = new THREE.PlaneGeometry(1, 1).scale(1, -1, 1);
export class FlatSprite {
  // pivot: 拡大・回転の中心（画面の px）。省くと絵の中心
  constructor(pic, { pivot } = {}) {
    this.mesh = new THREE.Mesh(QUAD, flatMaterial(
      { map: { value: null }, tint: { value: new THREE.Vector4(1, 1, 1, 1) }, add: { value: 0 }, heat: { value: 0 }, shine: { value: -1 } }, `
      uniform sampler2D map; uniform vec4 tint; uniform float add; uniform float heat; uniform float shine; varying vec2 vUv;
      void main() {
        vec4 c = texture2D(map, vUv);
        // heat: 白く灼けた状態。0 で元の色
        // shine: 斜めに走る光沢の位置（左端 0 → 右端 1）
        float gleam = shine < -.5 ? 0. : smoothstep(.16, .05, abs(vUv.x + (vUv.y - .5) * .22 - shine)) * .92;
        c.rgb = mix(c.rgb * tint.rgb, vec3(c.a), max(heat, gleam));
        gl_FragColor = vec4(c.rgb, c.a * (1. - add)) * tint.a;
      }`));
    this.uniforms = this.mesh.material.uniforms;
    this.pivot = pivot;
    if (pic) this.use(pic);
    this.show(0);
  }
  use(pic) {
    this.uniforms.map.value?.dispose();
    this.uniforms.map.value = pic.texture;
    this.pic = pic;
    const [x0, y0] = pic.box;
    this.home = this.pivot ?? [x0 + pic.width / 2, y0 + pic.height / 2];
    this.offset = [x0 + pic.width / 2 - this.home[0], y0 + pic.height / 2 - this.home[1]];
    return this.place();
  }
  // 元の位置からのずれ・拡大率・回転
  place(dx = 0, dy = 0, scale = 1, turn = 0, scaleY = scale) {
    const c = Math.cos(turn), s = Math.sin(turn), x = this.offset[0] * scale, y = this.offset[1] * scaleY;
    this.mesh.position.set(this.home[0] + dx + x * c - y * s, this.home[1] + dy + x * s + y * c, 0);
    this.mesh.rotation.z = turn;
    this.mesh.scale.set(this.pic.width * scale, this.pic.height * scaleY, 1);
    return this;
  }
  show(alpha, { heat = 0, add = 0 } = {}) {
    this.mesh.visible = alpha > .003;
    this.uniforms.tint.value.w = alpha; this.uniforms.heat.value = heat; this.uniforms.add.value = add;
    return this;
  }
  // 光沢を走らせる。範囲の外の値で消える
  sweep(at) { this.uniforms.shine.value = at; return this; }
  dim(level) { const t = this.uniforms.tint.value; t.set(level, level, level, t.w); return this; }
  paint(hex) { const [r, g, b] = ink(hex), t = this.uniforms.tint.value; t.set(r, g, b, t.w); return this; }
}

// ---------- 小さな光り物 ----------
// 形はすべて式で描くので、どの大きさでも縁が崩れない（まとめて 1 draw call）
const KINDS = ['dot', 'spark', 'shoe', 'bubble', 'ring', 'star', 'paper', 'ray', 'lens'];
const KIND = Object.fromEntries(KINDS.map((name, i) => [name, i]));
export class Glitter {
  constructor(max) {
    const geometry = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2);
    geometry.setAttribute('position', plane.attributes.position); geometry.setIndex(plane.index);
    this.max = max;
    this.data = {};
    for (const [name, size] of [['aPlace', 4], ['aLook', 4], ['aBody', 3], ['aGlow', 3]]) {
      const attribute = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
      this.data[name] = attribute;
    }
    this.mesh = new THREE.Mesh(geometry, flatMaterial({}, `
      varying vec2 vPos; varying vec4 vLook; varying vec3 vBody; varying vec3 vGlow;
      // 馬蹄。外側の半径が1で、口は下。足の先は外へ張り出す
      float horseshoe(vec2 p) {
        p.x = abs(p.x);
        vec2 e = vec2(.6, -.8), m = vec2(-.8, -.6);
        float arc = max(abs(length(p) - .75) - .25, dot(p, m));
        vec2 q = abs(vec2(dot(p, e) - .83, dot(p, m) + .14)) - vec2(.34, .15);
        return min(arc, length(max(q, 0.)) + min(max(q.x, q.y), 0.));
      }
      void main() {
        vec2 p = vec2(vPos.x, -vPos.y), a = abs(p);
        float kind = vLook.x, r = length(p), body = 0., glow = 0.;
        if (kind < .5) {                  // dot: にじむ点
          body = smoothstep(.36, .16, r); glow = pow(max(0., 1. - r), 2.2) * .6;
        } else if (kind < 1.5) {          // spark: 細く長い十字の光
          vec2 fade = max(vec2(0.), 1. - a);
          float arm = exp(-a.x * 30.) * fade.y * fade.y + exp(-a.y * 30.) * fade.x * fade.x;
          body = min(1., arm * 1.5 + exp(-r * r * 90.)); glow = exp(-r * r * 15.) * (1. - smoothstep(.55, 1., r)) * .45;
        } else if (kind < 2.5) {          // shoe
          float d = horseshoe(p * 1.6), w = fwidth(d);
          body = 1. - smoothstep(-w, w, d); glow = exp(-max(d, 0.) * 5.5) * .62 * (1. - smoothstep(.8, 1., max(a.x, a.y)));
        } else if (kind < 3.5) {          // bubble: 光の当たる側（上）ほど濃い円盤と、明るい縁
          float w = fwidth(r), lit = smoothstep(-.9, .95, p.y), inside = 1. - smoothstep(1. - w * 2., 1., r);
          body = inside * (mix(.03, .3, r * r * r) + .07 * smoothstep(.93, .985, r)) * mix(.2, 1., lit);
        } else if (kind < 4.5) {          // ring: 光の輪
          float w = fwidth(r);
          body = (1. - smoothstep(1. - w * 2., 1., r)) * (.06 + .62 * pow(smoothstep(.62, .97, r), 2.));
        } else if (kind < 5.5) {          // star: 内へ反った四つ角
          vec2 q = pow(a + 1e-4, vec2(.52));
          float d = q.x + q.y - 1., w = fwidth(d);
          body = 1. - smoothstep(-w, w, d); glow = pow(max(0., 1. - r), 3.) * .7;
        } else if (kind < 6.5) {          // paper
          vec2 w = fwidth(p), q = 1. - smoothstep(1. - w * 1.5, vec2(1.), a);
          body = q.x * q.y;
        } else if (kind < 7.5) {          // ray: 左が太く、右へ細る線
          float u = p.x * .5 + .5, half_ = 1. - u, w = fwidth(p.y);
          body = (1. - smoothstep(half_ - w, half_ + w, a.y)) * smoothstep(0., .02, half_);
        } else {                          // lens: 縁のくっきりした光の玉
          float w = fwidth(r);
          body = (1. - smoothstep(1. - w * 3., 1., r)) * (.5 + .22 * smoothstep(.7, .98, r) + .16 * p.y);
        }
        vec3 tone = kind > 6.5 && kind < 7.5 ? mix(vBody, vGlow, p.x * .5 + .5) : vBody;
        float under = kind > 6.5 && kind < 7.5 ? 0. : glow * (1. - body);
        gl_FragColor = vec4(tone * body + vGlow * under, (body + under) * (1. - vLook.w)) * vLook.z;
      }`, `
      attribute vec4 aPlace; attribute vec4 aLook; attribute vec3 aBody; attribute vec3 aGlow;
      varying vec2 vPos; varying vec4 vLook; varying vec3 vBody; varying vec3 vGlow;
      void main() {
        float c = cos(aLook.y), s = sin(aLook.y);
        vec2 q = position.xy * aPlace.zw;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(aPlace.xy + vec2(q.x * c - q.y * s, q.x * s + q.y * c), 0., 1.);
        vPos = position.xy; vLook = aLook; vBody = aBody; vGlow = aGlow;
      }`));
    this.mesh.frustumCulled = false;
    this.begin().end();
  }
  begin() { this.count = 0; return this; }
  // x, y: 中心 / w, h: 半分の幅と高さ / turn: 回転 / add: 1 なら光だけを足す
  put(kind, x, y, w, h, { turn = 0, alpha = 1, add = 0, body = WHITE, glow = body } = {}) {
    if (alpha < .004 || this.count >= this.max) return this;
    const i = this.count++;
    this.data.aPlace.array.set([x, y, w, h], i * 4);
    this.data.aLook.array.set([KIND[kind], turn, alpha, add], i * 4);
    this.data.aBody.array.set(body, i * 3);
    this.data.aGlow.array.set(glow, i * 3);
    return this;
  }
  end() {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    for (const attribute of Object.values(this.data)) attribute.needsUpdate = true;
    return this;
  }
}
const WHITE = [1, 1, 1];
