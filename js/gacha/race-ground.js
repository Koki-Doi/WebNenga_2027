// 競馬場の空・芝・柵（参考 0126–0252）。
// 空は「どのカットでも無限遠」に見えるよう、カメラと一緒に動く。雲と並木は、そのカットの画面に
// 合わせて描いた背景画を、カメラへ正対する板に貼る（板の向きは原作のカメラの向き）。
import * as THREE from 'three';
import { painting, quadMesh, PaintedBoxes, TAU } from './scene-kit.js';
import { rng } from './paint-kit.js';
import { COURSE_SKY, WIDE_SKY, PASS_SKY, LAUNCH_BELT } from './sky-art.js';
import { CLOSE_SHADE } from './gate-art.js';
import { RACE_LAYOUT, GATE_WIDE, GATE_PASS } from './race-layout.js';

const DOME = 400;          // 空の板を置く距離。描く順だけで奥に回すので、実際の遠さは要らない
const RAD = Math.PI / 180;
// 奥行きを使わず、最初に描く。transparent にすると不透明の物より後に描かれてしまうので、混色だけを指定する
const behind = (o = {}) => new THREE.MeshBasicMaterial({ fog: false, depthTest: false, depthWrite: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  // 画面の不透明度は1のまま保つ（下げると、薄く重ねた所が仕上げの段で灰色に濁る）
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, ...o });

// 原作の画面座標(588×1280)の範囲 view を、向き(yaw, pitch)・画角 fov のカメラに正対させて置く
function matte(texture, view, { yaw = 0, pitch, fov }, order) {
  const focal = 640 / Math.tan(fov * RAD / 2), unit = DOME / focal;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(view.width * unit, view.height * unit),
    behind({ map: texture }));
  mesh.position.set((view.x + view.width / 2 - 294) * unit, (640 - view.y - view.height / 2) * unit, -DOME);
  mesh.renderOrder = order;
  const frame = new THREE.Group();
  // yaw: 0 = -Z（ゲートの奥）、90° = -X、180° = +Z（走路の先）
  frame.rotation.set(pitch * RAD, yaw * RAD, 0, 'YXZ');
  frame.add(mesh);
  return frame;
}

// カメラを囲む円筒に、横へつながる帯を貼る（発走のカットは大きく振り向くので、板では足りない）
function beltMesh(texture, order) {
  const { span, low, high } = LAUNCH_BELT, SEGMENTS = 72, position = [], uv = [], index = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    // 方位は -Z（ゲートの奥）を0として、右回り
    const a = (i / SEGMENTS * 2 - 1) * Math.PI, u = a / RAD / span + .5;
    for (const [y, v] of [[low, 0], [high, 1]]) { position.push(Math.sin(a) * DOME, y * DOME, -Math.cos(a) * DOME); uv.push(u, v); }
    if (i < SEGMENTS) { const k = i * 2; index.push(k, k + 2, k + 3, k, k + 3, k + 1); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, behind({ map: texture, side: THREE.DoubleSide, blendSrc: THREE.OneFactor }));
  mesh.renderOrder = order; mesh.frustumCulled = false;
  return mesh;
}

// カットごとの空の地色・背景画・芝。mist は遠くの芝が溶ける霧の色と [濃くなる距離(m), 立ち上がりの急さ]。
// fiber: 葉の筋と黄土色のむらの濃さ / close: 芝を近くで見るカット（短く細い葉を密に生やす）
const LOOKS = {
  course: { dome: 'course', mattes: ['course'], turf: ['#518c22', '#6b9b3c'], grain: .8, grass: 0, mist: ['#ffffff', 1e6, 2] },
  wide: { dome: 'wide', mattes: ['wide'], turf: ['#419a1c', '#4b9f2e'], grain: .62, grass: 1, mist: ['#e4f2e8', 19.6, 2.7], fiber: .4 },
  gate: { dome: 'gate', mattes: ['gate'], turf: ['#6fa63a', '#7fb04a'], grain: .7, grass: 1, mist: ['#ffffff', 14.5, 3] },
  launch: { dome: 'launch', mattes: ['launch'], turf: ['#459326', '#3d9f2b'], grain: .5, grass: 1, mist: ['#ffffff', 1e6, 2], close: 1 },
};

// 近くで見る芝が受ける影。芝の板と、そこに立つ葉の両方に同じ計算で掛ける（板を重ねると、葉の根元だけ二重に暗くなる）
const SHADE_UNIFORMS = `uniform vec3 gateShade; uniform sampler2D shadeMap; uniform vec4 spot;
      vec3 shadeAt(vec2 at) {
        vec3 light = vec3(1.);
        if (gateShade.z > .01) light = mix(light, texture2D(shadeMap, vec2(.5, 1. - clamp((at.y - gateShade.x) / (gateShade.y - gateShade.x), 0., 1.))).rgb * ${CLOSE_SHADE.gain.toFixed(2)}, gateShade.z);
        if (spot.w > .01) light *= mix(vec3(1.), vec3(.4, .36, .62), spot.w * (1. - smoothstep(.2, 1., length((at - spot.xy) * vec2(1., 1.25)) / spot.z)));
        return light;
      }`;
function buildTurf() {
  // 明暗の葉を描いた倍率の絵（128 = 等倍）。3つの大きさで重ね、タイルの繰り返しを目立たせない
  const map = painting('turf', { repeat: 'xy', anisotropy: 8, raw: true });
  const material = new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: map }, tint: { value: new THREE.Color() },
      far: { value: new THREE.Color() }, grain: { value: .4 }, level: { value: 1 },
      mist: { value: new THREE.Color() }, mistRange: { value: new THREE.Vector2(1e6, 2) }, dry: { value: 0 }, fiber: { value: 0 },
      // gateShade・shadeMap: ゲートの影の [奥の縁 z, 手前の縁 z, 効き] と、その倍率の絵 / spot: 年賀状の影の [x, z, 半径, 濃さ]
      gateShade: { value: new THREE.Vector3(RACE_LAYOUT.gateZ + CLOSE_SHADE.from, RACE_LAYOUT.gateZ + CLOSE_SHADE.to, 0) }, shadeMap: { value: painting('closeShade') }, spot: { value: new THREE.Vector4(0, 0, 1, 0) } },
    vertexShader: `
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.)).xyz;
        vec4 mvPosition = viewMatrix * vec4(vWorld, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform vec3 tint; uniform vec3 far; uniform float grain; uniform float level; uniform vec3 mist; uniform vec2 mistRange; uniform float dry; uniform float fiber; varying vec3 vWorld;
      ${SHADE_UNIFORMS}
      #include <fog_pars_fragment>
      void main() {
        vec2 p = vWorld.xz;
        float away = distance(vWorld, cameraPosition);
        vec3 leaf = texture2D(map, p / 2.9).rgb, tuft = texture2D(map, p.yx / 9. + .31).rgb, patchy = texture2D(map, p / 47. + .63).rgb;
        // 葉のまとまりが影を落とした、暗い斑
        float clump = smoothstep(.47, .4, texture2D(map, p / 6.3 + .17).g) * smoothstep(120., 14., away);
        vec3 detail = 1. + ((leaf - .5) * 1.3 + (tuft - .5) * 1.2 + (patchy - .5) * 1.1) * grain - clump * .3 * grain;
        // 奥行き方向へ引き伸ばした細い筋。低い視点では、立った葉に見える
        if (fiber > .001) {
          vec3 blade = texture2D(map, vec2(p.x / 1.4, p.y / 8.)).rgb - .5, weed = texture2D(map, vec2(p.x / 2.3 + .37, p.y / 13. + .11)).rgb - .5;
          detail += (blade * .9 + weed * .8) * fiber * smoothstep(40., 6., away);
          // 茎の色がのぞく、黄土がかった浅いむら
          float bare = smoothstep(.485, .56, texture2D(map, p / 4.3 + .23, 3.).r), lush = smoothstep(.5, .44, texture2D(map, p / 5.7 + .71, 3.).r);
          detail *= mix(vec3(1.), vec3(1.75, .9, 1.5), bare * .62 * fiber) * mix(vec3(1.), vec3(.66, .8, .74), lush * .7 * fiber);
        }
        vec3 color = mix(tint, far, smoothstep(20., 420., away)) * max(detail, .25);
        color *= shadeAt(p);
        // 踏まれて茶色がかったむら
        if (dry > .001) color *= mix(vec3(1.), vec3(2., .74, 1.15), dry * smoothstep(.4, .6, texture2D(map, p / 21. + .7).b + (patchy.r - .5) * .5));
        // 霧は画面の色のまま混ぜる（linear で混ぜると手前まで白くなる）
        float veil = 1. - exp(-pow(away / mistRange.x, mistRange.y));
        color = pow(mix(pow(color, vec3(.4545)), pow(mist, vec3(.4545)), veil), vec3(2.2));
        gl_FragColor = vec4(color * level, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  // 手前（ゲートのまわり）は広く、走路の先は柵のあいだだけに敷く
  const [near, away] = RACE_LAYOUT.railX, sheets = [[-260, 260, -420, 40], [away - .6, near + .2, 40, 724]];
  const position = [], index = [];
  sheets.forEach(([x0, x1, z0, z1], i) => {
    position.push(x0, 0, z1, x1, 0, z1, x1, 0, z0, x0, 0, z0);
    index.push(...[0, 1, 2, 0, 2, 3].map((v) => v + i * 4));
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

// カメラの前だけに生やす立った葉。カメラが動くと、視界から外れた葉が前方へ回り込む
const BLADES = [7600, 12000];                        // 引いたカット / 芝を近くで見るカット の葉の数
function buildGrass(turf) {
  const COUNT = BLADES[1], random = rng(77);
  const geometry = new THREE.InstancedBufferGeometry();
  //                 x: 幅方向, y: 高さ, z: 反り
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -.8, .5, .22, .8, .5, .22, 0, 1, 1], 3));
  geometry.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 4]);
  const seed = new Float32Array(COUNT * 4), look = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    seed.set([random(), random(), random() < .46 ? 0 : 1, random() * TAU], i * 4);
    look.set([.6 + random() * .8, (random() - .5) * 2, random(), random()], i * 4);
  }
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4));
  geometry.instanceCount = COUNT;
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { tint: { value: new THREE.Color() }, time: { value: 0 }, level: { value: 1 }, mist: turf.mist, mistRange: turf.mistRange, close: { value: 0 },
      // 葉を生やす範囲 [幅, 奥行き, カメラから中心までの距離]。手前は濃く、奥はまばらに
      near: { value: new THREE.Vector3() }, beyond: { value: new THREE.Vector3() },
      blade: { value: new THREE.Vector2(.17, .006) },      // 葉の高さと、幅の半分(m)
      gateShade: turf.gateShade, shadeMap: turf.shadeMap, spot: turf.spot },
    vertexShader: `
      attribute vec4 aSeed; attribute vec4 aLook; uniform float time; uniform float close; uniform vec3 near; uniform vec3 beyond; uniform vec2 blade;
      varying float vTip; varying float vTone; varying float vAway; varying vec2 vRoot;
      void main() {
        vec2 ahead = -normalize(vec2(viewMatrix[0][2], viewMatrix[2][2]));
        vec3 area = aSeed.z < .5 ? near : beyond;
        vec2 center = cameraPosition.xz + ahead * area.z;
        vec2 offset = mod(aSeed.xy * area.xy - center, area.xy) - area.xy * .5;
        vec2 rim = abs(offset) / (area.xy * .5);
        float grow = smoothstep(1., .72, max(rim.x, rim.y)) * aLook.x;
        vec3 right = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
        vec3 wide = right * cos(aSeed.w * .35) + vec3(ahead.x, 0., ahead.y) * sin(aSeed.w * .35);
        float sway = (aLook.y * .44 + sin(time * 1.9 + aSeed.w + center.x * .4) * .07) * blade.x;
        vec3 p = vec3(center.x + offset.x, 0., center.y + offset.y);
        p += wide * (position.x * blade.y * (1. + .8 * aLook.z) + position.z * sway) * (.4 + grow * .6);
        p.y += position.y * blade.x * grow;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        vTip = position.y; vTone = aLook.w; vAway = distance(p, cameraPosition);
        vRoot = center + offset;
      }`,
    fragmentShader: `
      uniform vec3 tint; uniform float level; uniform float close; uniform vec3 mist; uniform vec2 mistRange; 
      varying float vTip; varying float vTone; varying float vAway; varying vec2 vRoot;
      ${SHADE_UNIFORMS}
      void main() {
        // MSAA では細い葉の縁で補間値が範囲の外へ飛び出し、負の数の pow が NaN になる。
        // 1画素の NaN はブルームが画面いっぱいに広げて真っ黒にするので、ここで必ず範囲へ戻す
        float away = clamp(vAway, 0., 1e4), tone = clamp(vTone, 0., 1.), height = clamp(vTip, 0., 1.);
        vec3 tip = tint * mix(mix(vec3(1.2, 1.15, 1.2), vec3(2.5, 1.75, 2.6), tone * tone * smoothstep(13., 5., away)),
          mix(vec3(1.45, 1.12, 1.4), vec3(3.3, 1.62, 3.1), tone), close);
        vec3 color = mix(tint, tip, smoothstep(.1, 1., height));
        color *= shadeAt(vRoot);
        float veil = 1. - exp(-pow(away / mistRange.x, mistRange.y));
        color = pow(mix(pow(color, vec3(.4545)), pow(mist, vec3(.4545)), veil), vec3(2.2));
        gl_FragColor = vec4(color * level, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

// ラチ（柵）・観客席前の通路・内側のダート
function buildSides() {
  const boxes = new PaintedBoxes(), { stand } = RACE_LAYOUT, [near, away] = RACE_LAYOUT.railX;
  const rail = (x, lean, z0, z1, top, side, post) => {
    boxes.quad([[x, .84, z0], [x, .84, z1], [x, .98, z1], [x, .98, z0]], side);
    boxes.quad([[x - .1, .98, z0], [x - .1, .98, z1], [x + .1, .98, z1], [x + .1, .98, z0]], top);
    for (let z = z0; z < z1; z += 6) {
      const w = .07;
      boxes.quad([[x - lean - w, 0, z], [x - lean + w, 0, z], [x + w, .86, z], [x - w, .86, z]], post);
      boxes.quad([[x - lean, 0, z - w], [x - lean, 0, z + w], [x, .86, z + w], [x, .86, z - w]], post);
    }
  };
  rail(near, .3, 44, 700, '#a9a996', '#8b8c78', '#2f5c39');
  rail(away, -.3, 44, 720, '#8d8268', '#7a6f57', '#4d5133');
  const sheet = (x0, x1, z0, z1, colors, y0 = .015, y1 = y0) => boxes.quad([[x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x1, y1, z0]], colors);
  // 観客席の前: 舗装路 → 芝の広場 → 舗装路
  const front = stand.x - 39, lift = .85;
  sheet(near, front, stand.z - 40, stand.z + 122, ['#6b6458', '#6b6458', '#7a7263', '#7a7263'], .015, lift);
  sheet(near, front, stand.z + 122, stand.z + 285, ['#2b6e39', '#2f7a42', '#22693a', '#1f6336'], .015, lift);
  sheet(near, front, stand.z + 285, stand.z + 640, ['#75735f', '#75735f', '#7b7866', '#7b7866'], .015, lift);
  // 内馬場側: 砂の走路と、その先の芝
  sheet(-62, away, 40, 760, ['#86705a', '#958a78', '#8b8068', '#7d6a50']);
  sheet(-240, -62, 40, 760, ['#4a7c4e', '#64866a', '#6d8a6c', '#4f7c4a']);
  const mesh = boxes.mesh({ side: THREE.DoubleSide });
  mesh.frustumCulled = false;
  return mesh;
}

export function* buildRaceGround(W) {
  const group = new THREE.Group();
  const sky = new THREE.Group();
  const courseView = { yaw: 180.2, pitch: 6.4, fov: 55 };
  const domes = { course: painting('domeCourse'), wide: painting('domeWide'), gate: painting('domeGate'), launch: painting('domeLaunch') };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME * 1.1, 24, 48), behind({ map: domes.course, side: THREE.BackSide }));
  dome.renderOrder = -20;
  sky.add(dome);
  const mattes = {
    course: [
      matte(painting('clouds'), COURSE_SKY.view, courseView, -18),
      matte(painting('horizon'), COURSE_SKY.horizon.view, courseView, -15),
    ],
    wide: ['wideSky', 'wideSun'].map((name, i) => matte(painting(name), WIDE_SKY.view, GATE_WIDE, -18 + i)),
    gate: [matte(painting('passSky'), PASS_SKY.view, GATE_PASS, -18)],
    launch: [new THREE.Group().add(beltMesh(painting('launchBelt', { premultiply: true, repeat: 'x' }), -15))],
  };
  for (const frames of Object.values(mattes)) sky.add(...frames);
  group.add(sky);
  yield;
  const turf = buildTurf();
  yield;
  const grass = buildGrass(turf.material.uniforms);
  yield;
  const sides = buildSides();
  group.add(turf, grass, sides);
  yield;
  // 駆け込みのカットだけに置く、走路の左の生け垣
  const hedge = quadMesh([{ points: [[-21, 0, 100], [-21, 0, -56], [-21, 1.12, -56], [-21, 1.12, 100]], u: [0, 26] }], new THREE.MeshBasicMaterial({ map: painting('hedge', { repeat: 'x' }), fog: false }));
  group.add(hedge);
  W.raceSky = sky; W.grass = grass; W.raceRails = sides;
  // 暗い観客席から空へ振り向いた直後の、目が慣れるまでの明るさ。空だけに光を足す
  const dazzle = new THREE.Mesh(dome.geometry, new THREE.MeshBasicMaterial({ fog: false, depthTest: false, depthWrite: false,
    side: THREE.BackSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  dazzle.renderOrder = -16; dazzle.visible = false;
  sky.add(dazzle);
  W.setSkyDazzle = (amount, [r, g, b] = [.24, .5, .04]) => {
    dazzle.visible = amount > .002;
    dazzle.material.color.setRGB(r * amount, g * amount, b * amount, THREE.LinearSRGBColorSpace);
  };
  // 突入カットの芝だけ、カットの途中で霧の深さと枯れ色のむらを変える
  W.setTurf = ({ mist, dry }) => {
    turf.material.uniforms.mistRange.value.x = mist ?? LOOKS.wide.mist[1];
    turf.material.uniforms.dry.value = dry;
  };
  // 発走カットは、ゲートの寄りの明るい芝から、引いた画の落ち着いた芝へ移る（0 → 1）
  const near = new THREE.Color('#54ca3c'), open = new THREE.Color(LOOKS.launch.turf[0]);
  // far: 引いた割合。金ゲートの寄りは望遠なので、葉を短く細くして原作のきめに合わせる
  W.setLaunchTurf = (amount, far) => {
    turf.material.uniforms.tint.value.lerpColors(near, open, amount);
    grass.material.uniforms.blade.value.set(.034 + .072 * far, .0013 + .0027 * far);
    turf.material.uniforms.fiber.value = .35 + .65 * far;
    grass.material.uniforms.tint.value.copy(turf.material.uniforms.tint.value);
  };
  W.setGateShade = (amount) => { turf.material.uniforms.gateShade.value.z = amount; };
  W.setGroundSpot = (x, z, radius, amount) => { turf.material.uniforms.spot.value.set(x, z, radius, amount); };
  W.setSunshine = (amount) => { mattes.wide[1].visible = amount > .01; mattes.wide[1].children[0].material.opacity = amount; };
  W.setRaceLook = (name, level = 1) => {
    W.setSkyDazzle(0);
    const look = LOOKS[name];
    dome.material.map = domes[look.dome];
    for (const [key, frames] of Object.entries(mattes)) for (const frame of frames) {
      frame.visible = look.mattes.includes(key);
      frame.children[0].material.color.setScalar(level);
    }
    dome.material.color.setScalar(level);
    turf.material.uniforms.tint.value.set(look.turf[0]); turf.material.uniforms.far.value.set(look.turf[1]);
    turf.material.uniforms.grain.value = look.grain; turf.material.uniforms.level.value = level;
    turf.material.uniforms.dry.value = 0;
    turf.material.uniforms.mist.value.set(look.mist[0]); turf.material.uniforms.mistRange.value.set(look.mist[1], look.mist[2]);
    grass.material.uniforms.tint.value.set(look.turf[0]); grass.material.uniforms.level.value = level;
    grass.visible = look.grass > 0;
    hedge.visible = name === 'launch';
    const close = look.close ?? 0;
    turf.material.uniforms.fiber.value = look.fiber ?? close; grass.material.uniforms.close.value = close;
    grass.geometry.instanceCount = BLADES[close];
    grass.material.uniforms.blade.value.set(.17, .006);
    turf.material.uniforms.spot.value.w = 0;
    grass.material.uniforms.near.value.set(...(close ? [4.6, 8, 7.4] : [7, 7, 2.94]));
    grass.material.uniforms.beyond.value.set(...(close ? [9, 9, 12] : [22, 22, 9.24]));
  };
  W.setRaceLook('course');
  return group;
}
