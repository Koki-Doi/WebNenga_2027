// 本番前の稽古。シェーダーの組み立て・絵の転送・最初の描画は、その物が初めて映るコマでまとめて走り、
// 放っておくと場面の変わり目で画面が数百ms止まる。映す前に、裏で細切れに済ませておく
import * as THREE from 'three';
import { paintingsReady } from './scene-kit.js';
import { breathe, heavy } from './pace.js';

// GPU が、渡した仕事に追いつくのを待つ。待たずに結果を尋ねると、追いつくまでページごと止まる
async function caughtUp(gl) {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  do await new Promise((resolve) => { setTimeout(resolve, 2); }); while (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.UNSIGNALED);
  gl.deleteSync(sync);
}

// GPU 側の最後の組み立ては、シェーダー・混ぜ方・頂点の並びの組み合わせごとに、初めて描くときに走る
const performed = new Set();
const lookOf = (renderer, { material, geometry }) => [renderer.properties.get(material).currentProgram.id,
  material.transparent, material.blending, material.blendSrc, material.blendDst, ...Object.keys(geometry.attributes)].join();

// シェーダーの種類は、光源の数・霧の有無・描く先の形式で決まる。本番の場面には触らず、そこだけを揃えた仮の舞台を使う。
// lights: 場面に光源（環境光1・平行光2）があるか / fog: 霧があるか / target: 描く先（null は画面）
export async function rehearse(renderer, camera, roots, { target = null, lights = true, fog = false } = {}) {
  const stage = new THREE.Scene(), cast = new Map();
  if (lights) stage.add(new THREE.AmbientLight(), new THREE.DirectionalLight(), new THREE.DirectionalLight());
  if (fog) stage.fog = new THREE.Fog(0xffffff, 1, 10);
  // 形と素材の組み合わせが同じ物は、1つで済ませる
  for (const root of roots) root.traverse((object) => { if (object.material) cast.set(`${object.geometry.id}:${object.material.id}`, object); });
  const parts = [...cast.values()];
  const onTarget = (work) => {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try { return work(); } finally { renderer.setRenderTarget(before); }
  };

  // 組み立てを先にすべて頼み、並行して進むあいだに絵を待つ
  const { programs } = renderer.info;
  for (const part of parts) {
    const known = programs.length;
    onTarget(() => renderer.compile(part, camera, stage));
    await (programs.length > known ? heavy() : breathe());
  }
  const company = new THREE.Group();
  company.children = parts;                            // 親子関係は変えずに、まとめて数えさせる
  const compiled = onTarget(() => renderer.compileAsync(company, camera, stage));
  const textures = new Set(await paintingsReady());    // 空の絵のように、場面ごとに貼り替える物もここに含まれる
  for (const { material } of parts) {
    for (const value of [...Object.values(material), ...Object.values(material.uniforms ?? {}).map((uniform) => uniform.value)]) if (value?.isTexture) textures.add(value);
  }
  const gl = renderer.getContext(), drained = () => caughtUp(gl);
  let sent = 0, pixels = 0;
  for (const texture of textures) {
    const size = texture.image?.width * texture.image?.height || 0;
    if ((sent += size) > 1e6) { await heavy(); sent = size; } else await breathe();
    renderer.initTexture(texture);
    if ((pixels += size) > 4e6) { await drained(); pixels = 0; }
  }
  await compiled;
  await drained();

  // 1つずつ描いてみる（形の転送と、GPU 側の最後の組み立ては、描いて初めて走る）
  for (const part of parts) {
    const look = lookOf(renderer, part);
    await (performed.has(look) ? breathe() : heavy(drained));
    performed.add(look);
    const { visible, frustumCulled, geometry } = part, empty = geometry.instanceCount === 0;
    part.visible = true; part.frustumCulled = false;
    if (empty) geometry.instanceCount = 1;               // 粒がまだ1つも無いと、描くこと自体が省かれる
    stage.children.push(part);
    onTarget(() => renderer.render(stage, camera));
    stage.children.pop();
    if (empty) geometry.instanceCount = 0;
    part.visible = visible; part.frustumCulled = frustumCulled;
  }
  await drained();                                       // 頼んだ仕事を GPU に残したまま開演すると、最初の画が遅れる
}
