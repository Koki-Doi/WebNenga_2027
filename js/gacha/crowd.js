// 観客席を埋める人の群れ（参考 0114–0134）。
// 7〜8人をひとまとまりに描いた絵を、段ごとに並べた板へ貼る。板は常に画面へ正対し、全員で1 draw call。
import * as THREE from 'three';
import { rng } from './paint-kit.js';
import { painting } from './scene-kit.js';
import { CROWD_CELL } from './crowd-art.js';

const KINDS = { packed: [0, CROWD_CELL.rail], rail: [CROWD_CELL.rail, CROWD_CELL.standing], standing: [CROWD_CELL.standing, CROWD_CELL.count] };
// spots: { x, y, z, tint:[r,g,b] (画面の色の倍率), kind } の並び。y は板の下端。手前から順に並べると重なりの塗りを省ける
export class Crowd {
  constructor(spots, seed = 7) {
    const random = rng(seed), count = spots.length;
    const place = new Float32Array(count * 3), look = new Float32Array(count * 4), tint = new Float32Array(count * 3);
    const color = new THREE.Color();
    spots.forEach((spot, i) => {
      const [first, end] = KINDS[spot.kind ?? 'packed'], cell = first + Math.floor(random() * (end - first));
      place.set([spot.x, spot.y, spot.z], i * 3);
      look.set([(cell % CROWD_CELL.cols) / CROWD_CELL.cols, 1 - (Math.floor(cell / CROWD_CELL.cols) + 1) / CROWD_CELL.rows,
        random() < .5 ? -1 : 1, random()], i * 4);
      color.setRGB(...spot.tint, THREE.SRGBColorSpace); tint.set([color.r, color.g, color.b], i * 3);
    });
    const plane = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', plane.attributes.position); geometry.setAttribute('uv', plane.attributes.uv);
    geometry.setIndex(plane.index);
    geometry.setAttribute('aPlace', new THREE.InstancedBufferAttribute(place, 3));
    geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4));
    geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
    geometry.instanceCount = count;
    this.texture = painting('crowd', { anisotropy: 2 });
    this.material = new THREE.ShaderMaterial({
      fog: true, side: THREE.DoubleSide,      // 鏡写しのカットでも消えないように
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: this.texture }, time: { value: 0 },
        size: { value: new THREE.Vector2(CROWD_CELL.width, CROWD_CELL.height) },
        cell: { value: new THREE.Vector2(1 / CROWD_CELL.cols, 1 / CROWD_CELL.rows) }, atlas: { value: new THREE.Vector2(2048, 1024) } },
      vertexShader: `
        attribute vec3 aPlace; attribute vec4 aLook; attribute vec3 aTint;
        uniform float time; uniform vec2 size; uniform vec2 cell;
        varying vec2 vUv; varying vec3 vTint;
        #include <fog_pars_vertex>
        void main() {
          // 画面の右方向だけに合わせて回し、背筋は常に鉛直に保つ
          vec3 right = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
          float beat = sin(time * 5.6 + aLook.w * 6.283);
          vec3 p = (modelMatrix * vec4(aPlace, 1.)).xyz + right * (position.x * size.x + sin(time * 2.3 + aLook.w * 21.) * .035 * position.y);
          p.y += position.y * size.y + max(0., beat) * .075;
          vec4 mvPosition = viewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * mvPosition;
          vUv = aLook.xy + vec2(aLook.z > 0. ? uv.x : 1. - uv.x, uv.y) * cell;
          vTint = aTint;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec2 atlas; varying vec2 vUv; varying vec3 vTint;
        #include <fog_pars_fragment>
        void main() {
          vec4 texel = texture2D(map, vUv);
          // 遠くの縮小版では輪郭が薄まって人が消えるので、縮小の段数に応じて太らせる
          vec2 dx = dFdx(vUv * atlas), dy = dFdy(vUv * atlas);
          float mip = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy))));
          float alpha = texel.a * (1. + mip * .3);
          #ifdef SMOOTH_EDGE
          alpha = clamp((alpha - .5) / max(fwidth(alpha), .001) + .5, 0., 1.);
          if (alpha <= 0.) discard;
          #else
          if (alpha < .5) discard;
          alpha = 1.;
          #endif
          gl_FragColor = vec4(texel.rgb * vTint, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
  }
  // 描画先がマルチサンプルのときは、切り抜きの縁も滑らかにする
  smoothEdges() { this.material.defines.SMOOTH_EDGE = 1; this.material.alphaToCoverage = true; }
  update(time) { this.material.uniforms.time.value = time; }
}
