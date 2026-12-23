// 演出用パーティクル（各1 draw call）: ゲート通過時の光の房 / 看板の星 / 年賀状のきらめき軌跡
import * as THREE from 'three';

const rand = (a, b) => a + Math.random() * (b - a);

// ---------- ゲート通過時、扉の前にあふれる光の粒（参考 0160–0220） ----------
// 房ごとの強さ(level)を uniform で渡し、頂点シェーダで大きさと明るさへ変換する。
export class GateBursts {
  // gates: [{ x, color: [THREE.Color...] }] / 扉の前面 z と高さ範囲はゲートのローカル座標
  constructor(gates, { perGate = 28, z = .66, yMin = .55, yMax = 2.5, halfWidth = .62 } = {}) {
    const count = gates.length * perGate;
    const position = new Float32Array(count * 3), color = new Float32Array(count * 3);
    const size = new Float32Array(count), gate = new Float32Array(count), phase = new Float32Array(count);
    gates.forEach((def, gi) => {
      for (let k = 0; k < perGate; k++) {
        const i = gi * perGate + k;
        const small = k >= perGate * .55;          // 後半は小さく鋭いきらめき
        position[i * 3] = def.x + rand(-halfWidth, halfWidth);
        position[i * 3 + 1] = rand(yMin, yMax);
        position[i * 3 + 2] = z + rand(0, .32);
        size[i] = small ? rand(.07, .2) : rand(.42, 1.15);
        gate[i] = gi;
        phase[i] = Math.random();
        const c = def.colors[Math.floor(Math.random() * def.colors.length)];
        const gain = small ? 2.4 : 1.25;           // HDR値でブルームに乗せる
        color[i * 3] = c.r * gain; color[i * 3 + 1] = c.g * gain; color[i * 3 + 2] = c.b * gain;
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('aGate', new THREE.BufferAttribute(gate, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    this.levels = new Array(gates.length).fill(0);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uLevel: { value: this.levels }, uTime: { value: 0 }, uPx: { value: 800 } },
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aGate; attribute float aPhase;
        uniform float uLevel[${gates.length}]; uniform float uTime; uniform float uPx;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          float level = uLevel[int(aGate + .5)];
          float grow = clamp(level * 1.7 - aPhase * .7, 0., 1.);
          grow = grow * grow * (3. - 2. * grow);
          vec3 p = position;
          p.y += grow * aPhase * .22;
          p.x += sin(uTime * 3. + aPhase * 40.) * .03;
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * (.3 + .7 * grow) * uPx / max(.1, -mv.z);
          vColor = aColor;
          vAlpha = grow * (.74 + .26 * sin(uTime * 9. + aPhase * 57.));
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - .5) * 2.;
          float soft = pow(max(0., 1. - d), 1.7);
          float core = smoothstep(.34, 0., d);
          float a = (soft * .5 + core * .55) * vAlpha;
          if (a < .004) discard;
          gl_FragColor = vec4(vColor, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.visible = false;
  }
  // target: 房ごとの瞬間値(0–1)。立ち上がりは即時、消え際は余韻を残す
  update(dt, t, target) {
    let any = false;
    for (let i = 0; i < this.levels.length; i++) {
      const goal = target ? target(i) : 0;
      this.levels[i] = Math.max(goal, this.levels[i] - dt * 5);
      if (this.levels[i] > .002) any = true;
    }
    this.material.uniforms.uTime.value = t;
    this.points.visible = any;
  }
  reset() { this.levels.fill(0); this.points.visible = false; }
}

// ---------- 看板にまたたく金色の星（参考 0560–0633。★3の回だけに出る合図） ----------
// 位置と瞬きは時刻だけから決まる。瞬くたびに場所を変える
export class SignGlints {
  // half: 看板の半分の幅 / y: 星が出る高さの範囲 / bow: 看板の反り
  constructor({ half, y, bow, z }, count = 26) {
    const geometry = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2);
    geometry.setAttribute('position', plane.attributes.position); geometry.setIndex(plane.index);
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => Math.random()), 4));
    geometry.instanceCount = count;
    this.material = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, area: { value: new THREE.Vector4(half, y[0], y[1], bow) }, depth: { value: z } },
      vertexShader: `
        attribute vec4 aSeed; uniform float time; uniform vec4 area; uniform float depth; varying vec2 vPos; varying float vGlow;
        void main() {
          float beat = time / (1.1 + aSeed.x * .9) + aSeed.y, turn = floor(beat), age = beat - turn;
          vec2 at = fract(sin(vec2(turn * 3.1 + aSeed.z * 57., turn * 1.7 + aSeed.w * 91.)) * 4375.85);
          float live = smoothstep(0., .12, age) * smoothstep(.62, .3, age), x = (at.x * 2. - 1.) * area.x;
          vec3 center = vec3(x, mix(area.y, area.z, at.y) + area.w * x * x, depth);
          float size = (.12 + .2 * aSeed.z * aSeed.z + .06 * at.x) * (.35 + .65 * live);
          gl_Position = live > .01 ? projectionMatrix * modelViewMatrix * vec4(center + vec3(position.xy * size * vec2(.86, 1.), 0.), 1.) : vec4(2., 2., 2., 1.);
          vPos = position.xy; vGlow = live * (.7 + .6 * aSeed.w);
        }`,
      fragmentShader: `
        varying vec2 vPos; varying float vGlow;
        void main() {
          vec2 a = abs(vPos), fade = max(vec2(0.), 1. - a);
          // 細く長い十字の光条と、白い芯、まわりのにじみ
          float arm = exp(-a.x * 26.) * fade.y * fade.y + exp(-a.y * 26.) * fade.x * fade.x, r = dot(vPos, vPos);
          float core = exp(-r * 70.), halo = exp(-r * 13.) * (1. - smoothstep(.6, 1., r));
          gl_FragColor = vec4((vec3(1., .74, .05) * (arm * 1.5 + halo * .42) + vec3(1., .96, .7) * (core * 1.3 + arm * arm * .5)) * vGlow, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.visible = false;
  }
}

// ---------- 年賀状の後ろへこぼれるきらめき ----------
export class SparkTrail {
  constructor(texture, count = 90, size = .2) {
    this.count = count;
    this.position = new Float32Array(count * 3);
    this.color = new Float32Array(count * 3);
    this.items = Array.from({ length: count }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, tint: 0 }));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.color, 3));
    this.points = new THREE.Points(geometry, new THREE.PointsMaterial({
      map: texture, size, vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false,
    }));
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.next = 0;
    this.carry = 0;
    this.palette = [[1.5, 1.3, .7], [1.5, 1.5, 1.4], [1.5, .9, 1.25], [.8, 1.4, 1.5]];
  }
  // origin から毎秒 rate 個を放出する。spread は発生位置のばらつき（カードの大きさ）
  emit(dt, origin, rate = 40, spread = { x: .45, y: .7 }) {
    this.carry += rate * dt;
    while (this.carry >= 1) {
      this.carry -= 1;
      const i = this.next;
      this.next = (this.next + 1) % this.count;
      const it = this.items[i];
      it.max = it.life = rand(.3, .62);
      it.vx = rand(-.25, .25); it.vy = rand(-.15, .5); it.vz = rand(-.2, .2);
      it.tint = Math.floor(Math.random() * this.palette.length);
      this.position[i * 3] = origin.x + rand(-spread.x, spread.x);
      this.position[i * 3 + 1] = origin.y + rand(-spread.y, spread.y);
      this.position[i * 3 + 2] = origin.z + rand(-.05, .05);
    }
  }
  update(dt) {
    let alive = false;
    for (let i = 0; i < this.count; i++) {
      const it = this.items[i];
      if (it.life <= 0) { this.color[i * 3] = this.color[i * 3 + 1] = this.color[i * 3 + 2] = 0; continue; }
      alive = true;
      it.life -= dt;
      this.position[i * 3] += it.vx * dt;
      this.position[i * 3 + 1] += it.vy * dt;
      this.position[i * 3 + 2] += it.vz * dt;
      const k = Math.max(0, it.life / it.max);
      const fade = Math.sin(Math.PI * Math.min(1, k * 1.15)) ** .8;   // ふわっと現れて消える
      const tint = this.palette[it.tint];
      this.color[i * 3] = tint[0] * fade; this.color[i * 3 + 1] = tint[1] * fade; this.color[i * 3 + 2] = tint[2] * fade;
    }
    this.points.visible = alive;
    if (!alive) return;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
  clear() {
    for (const it of this.items) it.life = 0;
    this.color.fill(0);
    this.points.geometry.attributes.color.needsUpdate = true;
    this.points.visible = false;
  }
}
