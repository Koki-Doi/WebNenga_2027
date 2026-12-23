// 紙吹雪（参考 0113–0252）。四角・反った帯・細い三日月の3種が、縁から光をにじませて舞う。
// 位置も回転も GPU で決めるので、毎フレーム送るのは時刻だけ（1 draw call）。
import * as THREE from 'three';
import { rng } from './paint-kit.js';
import { TAU } from './scene-kit.js';

// 芯の色と、縁からにじむ光の色
const INKS = [
  ['#fbffb0', '#e4ff3c'], ['#ff62f4', '#f02cf0'], ['#9dfff0', '#38f0cf'],
  ['#c9fff6', '#46ecdc'], ['#f4ffff', '#8ff4ff'], ['#ffa6d6', '#ff5aa8'],
];
const PLAIN = [['#e8f588', '#e8f588'], ['#f19bee', '#f19bee'], ['#74ecd8', '#74ecd8']];
// 走路の空に舞う色の割合。水色と白が大半で、黄・桃は差し色
const MIX = [3, 4, 3, 2, 3, 4, 0, 3, 5, 3, 4, 2, 0, 3, 1, 4];

export class Confetti {
  // plain: 芯まで1色の紙だけにする（発走の引きの画。参考 0249・0668）
  constructor(count, { seed = 88, plain = false } = {}) {
    const random = rng(seed);
    const geometry = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2);
    geometry.setAttribute('position', plane.attributes.position); geometry.setIndex(plane.index);
    const drop = new Float32Array(count * 4), look = new Float32Array(count * 4), core = new Float32Array(count * 3), halo = new Float32Array(count * 3);
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      drop.set([random(), random(), random(), .5 + random() * .8], i * 4);
      const kind = random();
      look.set([random(), kind < .6 ? 0 : kind < .8 ? 1 : 2, random() * TAU, random() < .5 ? -1 : 1], i * 4);
      // 観客席では濃い3色、走路では淡い色も混ざる（後半の番号ほど淡い）
      const ink = plain ? PLAIN[i % 3] : INKS[i < count * .12 ? i % 3 : MIX[Math.floor(random() * MIX.length)]];
      core.set(color.set(ink[0]).toArray(), i * 3); halo.set(color.set(ink[1]).toArray(), i * 3);
    }
    for (const [name, array, size] of [['aDrop', drop, 4], ['aLook', look, 4], ['aCore', core, 3], ['aHalo', halo, 3]]) {
      geometry.setAttribute(name, new THREE.InstancedBufferAttribute(array, size));
    }
    geometry.instanceCount = count;
    this.count = count;
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { time: { value: 0 }, center: { value: new THREE.Vector3() }, size: { value: new THREE.Vector3(1, 1, 1) },
        scale: { value: new THREE.Vector2(.08, .3) }, near: { value: .9 }, level: { value: 1 }, halo: { value: 1 }, follow: { value: 0 } },
      vertexShader: `
        attribute vec4 aDrop; attribute vec4 aLook; attribute vec3 aCore; attribute vec3 aHalo;
        uniform float time; uniform vec3 center; uniform vec3 size; uniform vec2 scale; uniform float near; uniform float halo; uniform float follow;
        varying vec2 vPos; varying vec2 vHalf; varying float vKind; varying vec3 vCore; varying vec3 vHalo;
        mat3 turn(vec3 a) { vec3 c = cos(a), s = sin(a);
          return mat3(c.y*c.z, c.y*s.z, -s.y, s.x*s.y*c.z-c.x*s.z, s.x*s.y*s.z+c.x*c.z, s.x*c.y, c.x*s.y*c.z+s.x*s.z, c.x*s.y*s.z-s.x*c.z, c.x*c.y); }
        void main() {
          float phase = aLook.z;
          vec3 cell = aDrop.xyz;
          cell.y = fract(cell.y - time * aDrop.w * 1.1 / (size.y * 2.));
          vec3 p = center + (cell - .5) * 2. * size;
          p.x += sin(time * 1.3 + phase) * .5; p.z += cos(time * 1.1 + phase * 1.7) * .4;
          // follow: 止まって舞う紙吹雪の中をカメラが駆け抜ける。範囲から出た紙は反対側へ回り込む
          float rim = 1.;
          if (follow > .5) {
            vec2 middle = cameraPosition.xz + center.xz;
            p.xz = middle + mod(p.xz - middle + size.xz, size.xz * 2.) - size.xz;
            vec2 far = abs(p.xz - middle) / size.xz; rim = smoothstep(1., .8, max(far.x, far.y));
          }
          // 大半は小さく、少しだけ大きい。レンズのすぐ前へ来たものは縮めて消す
          float grow = rim * mix(scale.x, scale.y, pow(aLook.x, 6.)) * smoothstep(near, near * 2.6, distance(p, cameraPosition));
          float kind = aLook.y;
          vec2 half_ = kind < .5 ? vec2(.5, .36) : kind < 1.5 ? vec2(.62, .2) : vec2(.7, .1);
          float spin = time * (.7 + aDrop.w) * aLook.w;
          mat3 r = turn(vec3(phase * 3. + spin, phase * 5. + spin * .7, phase + spin * .35));
          vec2 quad = position.xy * (half_ + .34 * halo);
          vec4 view = viewMatrix * vec4(p + r * vec3(quad * grow, 0.), 1.);
          gl_Position = projectionMatrix * view;
          vPos = quad; vHalf = half_; vKind = kind; vCore = aCore; vHalo = aHalo;
        }`,
      fragmentShader: `
        uniform float level; uniform float halo; varying vec2 vPos; varying vec2 vHalf; varying float vKind; varying vec3 vCore; varying vec3 vHalo;
        void main() {
          vec2 p = vPos;
          float taper = 1.;
          // 帯と三日月は弓なりに反らせ、三日月は両端を細らせる
          if (vKind > .5) { float u = p.x / vHalf.x; p.y -= (u * u - .4) * (vKind > 1.5 ? -.2 : .16); taper = vKind > 1.5 ? max(0., 1. - u * u) : 1.; }
          vec2 q = abs(p) - vec2(vHalf.x, vHalf.y * taper);
          float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
          float body = 1. - smoothstep(-.02, .035, d);
          float glow = exp(-max(d, 0.) * 11. / halo) * (1. - smoothstep(.2 * halo, .33 * halo, d));
          vec3 color = mix(vHalo, vCore, smoothstep(.02, -.14, d)) * body + vHalo * glow * .75 * (1. - body);
          gl_FragColor = vec4(color * level, body * .96);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.set(false);
  }
  set(active) { this.active = active; this.mesh.visible = active; }
  // 舞う範囲（中心と半分の大きさ）、枚数、大きさの幅(m)、これより近いものを消す距離、明るさ、縁からにじむ光の広さ。
  // follow: 範囲がカメラについていく（center はカメラからのずれ）
  place(center, size, { count = this.count, scale = [.08, .3], near = .9, level = 1, halo = 1, follow = false } = {}) {
    const u = this.material.uniforms; u.level.value = level; u.halo.value = halo; u.follow.value = follow ? 1 : 0;
    u.center.value.copy(center); u.size.value.copy(size); u.scale.value.set(...scale); u.near.value = near;
    this.placed = this.mesh.geometry.instanceCount = Math.min(count, this.count);
  }
  // 置いた枚数の ratio(0–1) だけを残す
  thin(ratio) { this.mesh.geometry.instanceCount = Math.round(this.placed * ratio); }
  update(_, time) { this.material.uniforms.time.value = time; }
}
