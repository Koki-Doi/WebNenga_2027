// 廊下・走路・発走灯の画にかける仕上げ: にじむ光 → 流しブラー → 色合いと白飛び。
// 最後の段が色を画面用に変えて、そのまま画面へ描く（段を分けると、iPhone では画面いっぱいの塗りが段の数だけ増える）
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const RADIAL = {
  uniforms: { tDiffuse: { value: null }, strength: { value: 0 }, center: { value: new THREE.Vector2(.5, .5) } },
  vertexShader: VERTEX,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float strength; uniform vec2 center; varying vec2 vUv;
    void main() {
      vec2 dir = vUv - center;
      vec4 col = vec4(0.); float total = 0.;
      // 標本の位置を画素ごとにずらし、縞にせず滑らかな流れに見せる
      float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      for (int i = 0; i < 16; i++) {
        float t = (float(i) + shift) / 16.;
        float w = 1. - t * .8;
        col += texture2D(tDiffuse, vUv - dir * t * strength) * w;
        total += w;
      }
      gl_FragColor = col / total;
    }`,
};
const FINISH = {
  uniforms: {
    tDiffuse: { value: null }, grade: { value: 0 },
    flatAmount: { value: 0 }, sky: { value: 0 }, horizon: { value: .43 }, glare: { value: 0 }, dazzle: { value: new THREE.Vector2() },
  },
  vertexShader: VERTEX,
  fragmentShader: `
    uniform sampler2D tDiffuse; varying vec2 vUv;
    uniform float grade; uniform float flatAmount; uniform float sky; uniform float horizon; uniform float glare; uniform vec2 dazzle;
    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      // アニメ調の仕上げ: 彩度を上げ、ほんのり暖色にし、四隅を落とす
      if (grade > 0.) {
        color = mix(vec3(dot(color, vec3(.299, .587, .114))), color, mix(1., 1.24, grade)) * mix(vec3(1.), vec3(1.02, 1., .985), grade);
        color *= 1. - smoothstep(.46, .92, distance(vUv, vec2(.5, .52))) * .16 * grade;
      }
      color = sRGBTransferOETF(vec4(clamp(color, 0., 1.), 1.)).rgb;
      // ここからは画面の色。白を重ねる（空だけ・看板の上で弾ける光・画面全体）
      // 空とゲートだけを白く飛ばす: 芝の上端を境に上を覆い、芝は上端ほど明るい黄緑に照らされる
      float above = smoothstep(horizon - .016, horizon + .01, vUv.y);
      float spill = (.82 * exp(min(0., vUv.y - horizon) / .12) + .18) * (1. - above);
      color = mix(color, vec3(1.), sky * above);
      color += vec3(.47, .49, .52) * spill * glare;
      // 看板の上で弾ける光（x: 全体の眩しさ, y: 白い芯の大きさ）。座標は原作の画面の px
      if (dazzle.x + dazzle.y > .001) {
        vec2 px = vec2(vUv.x * 720. - 66., 1280. - vUv.y * 1280.);
        color *= 1. + dazzle.x * mix(.05, .62, smoothstep(.4, .565, vUv.y));
        float core = 1. - smoothstep(60. * max(0., dazzle.y * 2. - 1.), 100. + 180. * dazzle.y, distance(px, vec2(302., 515.)));
        color = mix(color, vec3(1.), core * min(1., dazzle.y * 6.));
        // ゲートの足元から手前の芝へ、光の筋が2本伸びる
        float beam = (exp(-pow((px.x - 291.) / 13., 2.)) + exp(-pow((px.x - 343.) / 15., 2.))) * smoothstep(560., 700., px.y) * smoothstep(1010., 780., px.y);
        color += vec3(.055, .11, .13) * beam * dazzle.x;
      }
      gl_FragColor = vec4(mix(color, vec3(1.), flatAmount), 1.);
    }`,
};

// samples: 場面を描くときの MSAA の標本数（0 で掛けない）
export function buildPostEffects(renderer, scene, camera, samples) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples }));
  composer.setPixelRatio(renderer.getPixelRatio());
  // 通常の白い紙や手すりは発光させず、HDRの演出光だけをにじませる
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(540, 960), .22, .45, .94);
  // どこかの画素が NaN になっても、画面いっぱいに黒く広げない（その1画素だけで止める）
  const bright = bloomPass.materialHighPassFilter;
  bright.fragmentShader = bright.fragmentShader.replace('texture2D( tDiffuse, vUv )', 'clamp( texture2D( tDiffuse, vUv ), 0., 1000. )');
  const radialPass = new ShaderPass(RADIAL), finishPass = new ShaderPass(FINISH);
  radialPass.enabled = false;
  for (const pass of [new RenderPass(scene, camera), bloomPass, radialPass, finishPass]) composer.addPass(pass);

  // 各段のシェーダーを裏で組み立てる。描く先（途中の面か画面か）で別物になるので、本番と同じ先を指定する
  const compile = (target, materials) => {
    const quads = new THREE.Group().add(...materials.map((material) => new THREE.Mesh(new THREE.PlaneGeometry(), material))), before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try { return renderer.compileAsync(quads, camera); } finally { renderer.setRenderTarget(before); }
  };
  const compiled = Promise.all([
    compile(composer.renderTarget1, [bright, ...bloomPass.separableBlurMaterials, bloomPass.compositeMaterial, bloomPass.blendMaterial, radialPass.material]),
    compile(null, [finishPass.material]),
  ]);
  return { composer, bloomPass, radialPass, finish: finishPass.uniforms, compiled };
}
