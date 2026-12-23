// 赤い絨毯の廊下と両開きの扉（参考 movie/frames 0080–0110）
// 寸法は原作の画から割り出した実寸(m)。扉の面を z=0、手前を +z に取り、まとめて 1.6 倍で置く。
// 光源は置かない。原作と同じく陰影を描き込んだ絵を貼るので、照明計算なしで同じ明るさになる。
import * as THREE from 'three';
import { painting, box, cutout, quadMesh, PaintedBoxes, M } from './scene-kit.js';
import { CORRIDOR_SPACE } from './corridor-camera.js';
import { CARPET, DOOR, DOOR_HEADER, PANEL_WALL, BAY, FRAMED_PANEL, LIGHT_PITCH } from './corridor-art.js';

const WALL_X = CORRIDOR_SPACE.halfWidth, NICHE_X = 2.31;   // 柱より手前の壁 / 扉前の広間の壁
const COLUMN = { x: 1.3, z: 3.62, count: 4 };              // 柱は 3.58m おき
const FAR = COLUMN.z + BAY.length * COLUMN.count;
const SOFFIT = { y: DOOR.height + DOOR_HEADER.height, depth: .685 };                  // 扉の真上の低い天井
const SLAB_Y = 2.86;                                       // 梁の下端
const PANEL = { x: DOOR_HEADER.width / 2, z: .36 };        // 扉の両脇の飾り壁
const columnZ = (k) => COLUMN.z + BAY.length * k;

// 壁の四角形。side=1 は右の壁(-x向き)、-1 は左の壁(+x向き)。絵の u=0 が扉側
const wallQuad = (side, x, [z0, z1], [y0, y1], u = [0, 1]) => (side > 0
  ? { points: [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]], u }
  : { points: [[-x, y0, z1], [-x, y0, z0], [-x, y1, z0], [-x, y1, z1]], u: [u[1], u[0]] });
const flatQuad = ([x0, x1], y, [z0, z1], uv = {}) => ({ points: [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], ...uv });
const ceilingQuad = ([x0, x1], y, [z0, z1], uv = {}) => ({ points: [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], ...uv });

function buildShell(g) {
  const both = [-1, 1], bays = Array.from({ length: COLUMN.count }, (_, k) => k);
  const boxes = new PaintedBoxes();

  // ---- 床: 絨毯の両脇に生成りの石 ----
  boxes.quad([[-NICHE_X, 0, FAR], [NICHE_X, 0, FAR], [NICHE_X, 0, 0], [-NICHE_X, 0, 0]], ['#a4856d', '#a4856d', '#8a6a5a', '#8a6a5a']);
  // 敷居の段
  for (const [z0, z1, y, near, far] of [[0, .1, .012, '#5c3a30', '#472019'], [.1, .2, .02, '#8d6f58', '#6a4c3f'], [.2, .3, .014, '#7a5a48', '#94755c'], [.3, .42, .02, '#a07c62', '#84644f']]) {
    boxes.quad([[-PANEL.x, y, z1], [PANEL.x, y, z1], [PANEL.x, y, z0], [-PANEL.x, y, z0]], [near, near, far, far]);
  }
  const carpetZ = [.42, FAR], tile = (z) => (z - 1.03) / CARPET.period;
  const carpet = quadMesh([flatQuad([-CARPET.width / 2, CARPET.width / 2], .012, carpetZ, { v: [tile(carpetZ[1]), tile(carpetZ[0])] })],
    M.basic({ map: painting('carpet', { repeat: 'xy', anisotropy: 8 }) }));
  g.add(carpet);
  // 折り上げ天井の真下だけ明るい灯りだまり
  const poolAt = (z) => (z - columnZ(0)) / BAY.length;
  const pool = quadMesh([flatQuad([-1.3, 1.3], .016, carpetZ, { v: [poolAt(carpetZ[1]), poolAt(carpetZ[0])] })],
    M.add({ map: painting('floorPool', { repeat: 'xy' }), color: new THREE.Color(.64, .43, .31) }));
  g.add(pool);

  // ---- 側面の壁: 壁紙・腰壁・額装 ----
  const walls = (make) => bays.flatMap((k) => both.map((side) => make(side, columnZ(k), columnZ(k + 1))));
  g.add(quadMesh(walls((side, z0, z1) => wallQuad(side, WALL_X, [z0, z1], BAY.wallY)), M.basic({ map: painting('wallpaper') })));
  g.add(quadMesh([...walls((side, z0, z1) => wallQuad(side, WALL_X - .03, [z0, z1], [0, .96])),
    ...both.map((side) => wallQuad(side, NICHE_X, [PANEL.z, COLUMN.z], [0, .96]))], M.basic({ map: painting('wainscot') })));
  g.add(quadMesh(walls((side, z0) => wallQuad(side, WALL_X - .035, [z0 + .88, z0 + .88 + FRAMED_PANEL.width], FRAMED_PANEL.y)),
    M.basic({ map: painting('framedPanel', { anisotropy: 8 }) })));
  for (const side of both) {
    const s = (a, b) => (side > 0 ? [a, b] : [-b, -a]);
    boxes.box(s(NICHE_X, NICHE_X + .05), [.96, 3], [PANEL.z, COLUMN.z], { left: '#6b4433', right: '#6b4433' });
    for (const k of bays) {
      const z0 = columnZ(k), z1 = columnZ(k + 1);
      // 腰壁の笠木と天井ぎわの見切り
      boxes.box(s(WALL_X - .075, WALL_X), [.93, .985], [z0, z1], { left: '#6a4030', right: '#6a4030', top: '#8a5a42', bottom: '#2c1510' });
      boxes.box(s(WALL_X - .07, WALL_X), [2.76, SLAB_Y], [z0, z1], { left: ['#5f3d31', '#74493a'], right: ['#5f3d31', '#74493a'], bottom: '#3f261e' });
      // 柱の台座
      boxes.box(s(COLUMN.x - .17, WALL_X), [0, 1.0], [z0 - .17, z0 + .17], { front: ['#3f251d', '#5f392c'], left: ['#2b1913', '#40271f'], right: ['#2b1913', '#40271f'], top: '#6f4736' });
      boxes.box(s(COLUMN.x - .19, WALL_X), [.96, 1.02], [z0 - .19, z0 + .19], { front: '#694030', left: '#472b22', right: '#472b22', top: '#7d523f', bottom: '#26150f' });
      boxes.box(s(COLUMN.x - .19, WALL_X), [0, .12], [z0 - .19, z0 + .19], { front: '#3c231b', left: '#2b1913', right: '#2b1913', top: '#4c2f26' });
    }
  }

  // ---- 天井: 梁で囲った折り上げと、奥で光る面 ----
  const glows = [];
  const coffer = (halfX, [z0, z1], slabY, lipY, topY) => {
    const cove = .12, x = halfX, lx = halfX - cove, lz0 = z0 + cove, lz1 = z1 - cove;
    // 斜めの回り縁
    boxes.quad([[-x, slabY, z0], [x, slabY, z0], [lx, lipY, lz0], [-lx, lipY, lz0]], ['#7c4836', '#7c4836', '#a4593b', '#a4593b']);
    boxes.quad([[x, slabY, z0], [x, slabY, z1], [lx, lipY, lz1], [lx, lipY, lz0]], ['#7a4837', '#7a4837', '#96543f', '#96543f']);
    boxes.quad([[-x, slabY, z1], [-x, slabY, z0], [-lx, lipY, lz0], [-lx, lipY, lz1]], ['#7a4837', '#7a4837', '#96543f', '#96543f']);
    // 折り上げの立ち上がり: 光を受けて橙に照る
    const glowLow = '#c9694a', glowHigh = '#ef9566';
    boxes.quad([[-lx, lipY, lz0], [lx, lipY, lz0], [lx, topY, lz0], [-lx, topY, lz0]], [glowLow, glowLow, glowHigh, glowHigh]);
    boxes.quad([[lx, lipY, lz0], [lx, lipY, lz1], [lx, topY, lz1], [lx, topY, lz0]], [glowLow, glowLow, glowHigh, glowHigh]);
    boxes.quad([[-lx, lipY, lz1], [-lx, lipY, lz0], [-lx, topY, lz0], [-lx, topY, lz1]], [glowLow, glowLow, glowHigh, glowHigh]);
    glows.push(ceilingQuad([-lx, lx], topY, [lz0, lz1]));
    // 梁の下端（折り上げの外側の額縁）
    return { x, z0, z1 };
  };
  const slab = ([x0, x1], y, [z0, z1], far, near) => boxes.quad([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [far, far, near, near]);
  for (const k of bays) {
    const z0 = columnZ(k) + .2, z1 = columnZ(k + 1) - .2;
    coffer(1.24, [z0, z1], SLAB_Y, 2.97, 3.07);
    for (const side of both) slab(side > 0 ? [1.24, WALL_X] : [-WALL_X, -1.24], SLAB_Y, [z0, z1], '#6a4234', '#6f4636');
    // 柱の上を渡る太い梁
    for (const side of both) boxes.box(side > 0 ? [COLUMN.x - .185, WALL_X] : [-WALL_X, -COLUMN.x + .185], [2.79, SLAB_Y - .03], [columnZ(k) - .185, columnZ(k) + .185],
      { front: ['#5c392e', '#75483a'], left: '#4a2e25', right: '#4a2e25', bottom: '#33201a' });
    boxes.box([-WALL_X, WALL_X], [SLAB_Y - .035, 3], [columnZ(k) - .2, columnZ(k) + .2], { front: ['#6b4236', '#7d4c3d'], bottom: ['#55352b', '#61402f'] });
  }
  // 扉前の広間は一段高く、折り上げも広い
  const hall = { y: 3.0, z0: SOFFIT.depth, z1: columnZ(0) - .2 };
  coffer(1.62, [hall.z0 + .3, hall.z1 - .1], hall.y, 3.07, 3.2);
  slab([-NICHE_X, NICHE_X], hall.y, [hall.z0, hall.z0 + .3], '#5a372c', '#6d4233');
  slab([-NICHE_X, NICHE_X], hall.y, [hall.z1 - .1, hall.z1], '#5a372c', '#5a372c');
  for (const side of both) slab(side > 0 ? [1.62, NICHE_X] : [-NICHE_X, -1.62], hall.y, [hall.z0 + .3, hall.z1 - .1], '#6a4132', '#6a4132');
  // 低い天井の見付け: 下端に細い光の線
  boxes.box([-NICHE_X, NICHE_X], [SOFFIT.y, hall.y], [SOFFIT.depth - .01, SOFFIT.depth], { front: ['#7a4632', '#84493a'] });
  boxes.box([-NICHE_X, NICHE_X], [SOFFIT.y - .004, SOFFIT.y + .012], [SOFFIT.depth, SOFFIT.depth + .004], { front: '#9d6248' });
  g.add(quadMesh(glows, M.basic({ map: painting('ceilingGlow'), color: new THREE.Color(1.12, 1.1, 1.06), fog: false })));

  // ---- 扉の両脇の飾り壁 ----
  g.add(quadMesh(both.map((side) => {
    const x = side > 0 ? [PANEL.x, PANEL.x + PANEL_WALL.width] : [-PANEL.x - PANEL_WALL.width, -PANEL.x];
    return { points: [[x[0], 0, PANEL.z], [x[1], 0, PANEL.z], [x[1], PANEL_WALL.height, PANEL.z], [x[0], PANEL_WALL.height, PANEL.z]], u: side > 0 ? [0, 1] : [1, 0] };
  }), M.basic({ map: painting('panelWall', { anisotropy: 8 }) })));
  for (const side of both) {
    const s = (a, b) => (side > 0 ? [a, b] : [-b, -a]);
    const inward = side > 0 ? 'left' : 'right';
    // 扉側の小口: 細い縦額
    boxes.box(s(PANEL.x, PANEL.x + .01), [0, SOFFIT.y], [0, PANEL.z], { [inward]: ['#5a3427', '#7a4a34'] });
    boxes.box(s(PANEL.x - .004, PANEL.x), [1.13, 2.6], [.07, .3], { [inward]: ['#c79f74', '#a88268'] });
    boxes.box(s(PANEL.x - .007, PANEL.x), [1.13, 2.6], [.3, .322], { [inward]: '#ecd2ac' });
    boxes.box(s(PANEL.x - .007, PANEL.x), [1.13, 2.6], [.05, .07], { [inward]: '#d9b184' });
    // 柱頭の段。手前と扉側へ少しずつ張り出す
    for (const [y0, y1, out, face, light] of [[2.83, 2.866, .075, '#9a5a3c', '#c98a5c'], [2.785, 2.83, .055, '#b7774e', '#e0ac7c'], [2.735, 2.785, .035, '#a5653f', '#dba26a']]) {
      boxes.box(s(PANEL.x - out, PANEL.x + PANEL_WALL.width), [y0, y1], [0, PANEL.z + out], { front: [face, light], [inward]: [face, light], bottom: '#5a3324' });
    }
    // 腰の見切り
    for (const [y0, y1, out, face, light] of [[1.06, 1.115, .05, '#b57a42', '#e6b87c'], [.995, 1.06, .03, '#8f5630', '#c99055']]) {
      boxes.box(s(PANEL.x - out, PANEL.x + PANEL_WALL.width), [y0, y1], [0, PANEL.z + out], { front: [face, light], [inward]: [face, light], top: '#f0c88c', bottom: '#4a2a1c' });
    }
  }

  // ---- 扉の上の壁と、灯りを埋め込んだ低い天井 ----
  const header = quadMesh([{ points: [[-PANEL.x, DOOR.height, 0], [PANEL.x, DOOR.height, 0], [PANEL.x, SOFFIT.y, 0], [-PANEL.x, SOFFIT.y, 0]] }],
    M.basic({ map: painting('doorHeader') }));
  g.add(header);
  const half = NICHE_X / LIGHT_PITCH;
  const soffit = quadMesh([ceilingQuad([-NICHE_X, NICHE_X], SOFFIT.y, [0, SOFFIT.depth], { u: [.5 - half, .5 + half] })],
    M.basic({ map: painting('soffit', { repeat: 'xy' }) }));
  g.add(soffit);
  boxes.box([-PANEL.x, -DOOR.half], [0, DOOR.height], [-.06, .004], { front: '#4a1d18', right: '#2c0f0d' });
  boxes.box([DOOR.half, PANEL.x], [0, DOOR.height], [-.06, .004], { front: '#4a1d18', left: '#2c0f0d' });
  const lights = new THREE.InstancedMesh(new THREE.CircleGeometry(.088, 20).rotateX(Math.PI / 2),
    M.basic({ color: new THREE.Color(1.06, 1.04, .6), fog: false }), 5);
  const place = new THREE.Matrix4();
  for (let i = 0; i < 5; i++) lights.setMatrixAt(i, place.makeTranslation((i - 2) * LIGHT_PITCH, SOFFIT.y - .004, .304));
  g.add(lights);
  g.add(boxes.mesh());
  return [header.material, soffit.material];
}

// 縦溝の柱。台座の上から立ち、柱頭が梁の下まで広がる: [半径, 高さ, 明るさ]
function buildColumns(g) {
  const profile = [[.15, 1.02, .8], [.156, 1.05, 1.2], [.138, 1.075, .7], [.144, 1.1, 1.15], [.124, 1.13, .8], [.12, 1.3, 1],
    [.112, 2.4, 1.05], [.126, 2.42, 1.4], [.114, 2.45, .7], [.116, 2.56, .95], [.134, 2.59, 1.5], [.128, 2.62, .8], [.138, 2.69, 1],
    [.168, 2.74, 1.3], [.176, 2.76, .7], [.176, 2.8, .9]];
  const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  const shade = [], { uv, normal } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    const row = i % profile.length;
    // 丸みは、手前を向いた面ほど明るくして描き込む
    const tone = profile[row][2] * (.6 + .46 * Math.max(0, normal.getZ(i)));
    shade.push(tone, tone, tone);
    uv.setY(i, (profile[row][1] - 1) / 1.82);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  const columns = new THREE.InstancedMesh(geometry, M.basic({ map: painting('column'), vertexColors: true }), COLUMN.count * 2);
  const at = new THREE.Matrix4();
  for (let i = 0; i < columns.count; i++) columns.setMatrixAt(i, at.makeTranslation(i % 2 ? COLUMN.x : -COLUMN.x, 0, columnZ(i >> 1)));
  g.add(columns);
}

// 壁付け灯: 乳白色のシェード、真鍮の燭台、壁の座金
function buildSconces(g) {
  const count = COLUMN.count * 2;
  const brassTone = (geometry, base) => {
    // 真鍮は左上からの照り返しを頂点カラーで描き込む
    const normal = geometry.attributes.normal, colors = [], tint = new THREE.Color();
    for (let i = 0; i < normal.count; i++) {
      const lit = Math.max(0, normal.getX(i) * -.45 + normal.getY(i) * .7 + normal.getZ(i) * .5);
      tint.set(base).lerp(new THREE.Color('#ffe48a'), Math.min(1, lit ** 2 * 1.1)).multiplyScalar(.55 + lit * .6);
      colors.push(tint.r, tint.g, tint.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return geometry;
  };
  const brass = M.basic({ vertexColors: true });
  const lathe = (points) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 14);
  const candle = brassTone(lathe([[.002, -.33], [.008, -.315], [.004, -.29], [.012, -.25], [.007, -.235], [.013, -.21], [.022, -.195], [.028, -.17],
    [.034, -.16], [.034, -.15], [.02, -.145], [.02, -.09]]), '#b67a1e');
  const arm = brassTone(new THREE.CylinderGeometry(.007, .009, .17, 8).rotateZ(Math.PI / 2), '#b67a1e');
  const plate = brassTone(new THREE.CylinderGeometry(.034, .042, .02, 16).rotateZ(Math.PI / 2), '#a86d1c');
  const shade = new THREE.CylinderGeometry(.05, .1, .2, 20, 1, true);
  const parts = [[candle, brass, 0, 0], [arm, brass, .095, -.165], [plate, brass, .165, -.165],
    [shade, M.basic({ color: new THREE.Color(1.3, 1.26, 1.06), side: THREE.DoubleSide, fog: false }), 0, 0]];
  const at = new THREE.Matrix4();
  for (const [geometry, material, dx, dy] of parts) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      mesh.setMatrixAt(i, at.makeTranslation(side * (1.254 + dx), 2.035 + dy, columnZ(i >> 1) + 1.635));
    }
    g.add(mesh);
  }
}

function buildDoor(g, W, litWalls) {
  const grip = M.basic({ map: painting('handle') });
  const leaf = (side) => {
    const pivot = new THREE.Group();
    pivot.position.x = side * DOOR.half;                         // 蝶番は外側の縁
    const inner = side > 0 ? [-DOOR.half, 0] : [0, DOOR.half];
    pivot.add(quadMesh([{ points: [[inner[0], 0, 0], [inner[1], 0, 0], [inner[1], DOOR.height, 0], [inner[0], DOOR.height, 0]] }],
      M.basic({ map: painting(side > 0 ? 'doorRight' : 'doorLeft', { anisotropy: 8 }) })));
    // 厚み（開いたときに見える合わせ目側と上の小口）と、取っ手の座
    const solid = new PaintedBoxes();
    solid.box(inner, [0, DOOR.height], [-DOOR.thick, 0], { [side > 0 ? 'left' : 'right']: ['#5a2a24', '#7c3a30'], top: '#8a4a3c', bottom: '#2c0f0d' });
    const x = -side * (DOOR.half - DOOR.handleX);
    for (const y of [.8, 1.46]) {
      solid.box([x - .045, x + .045], [y - .045, y + .045], [0, .045], { front: ['#a99a78', '#cfc6a2'], left: '#c9c09c', right: '#8f7d60', top: '#dcd4b4', bottom: '#6f5c44' });
      solid.box([x - .026, x + .026], [y - .026, y + .026], [.045, .05], { front: '#b9ad8a' });
    }
    pivot.add(solid.mesh());
    const [y0, y1] = DOOR.handleY;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(.0285, .0285, y1 - y0, 20), grip);
    bar.position.set(x, (y0 + y1) / 2, .085);
    pivot.add(bar);
    g.add(pivot);
    return pivot;
  };
  W.doorL = leaf(-1);
  W.doorR = leaf(1);

  // 扉の向こうの白い光の間。閉じている間は合わせ目から漏れないよう隠す
  const beyond = box(3, 2.42, .02, M.basic({ color: new THREE.Color(1.7, 1.66, 1.6), fog: false }), 0, 1.2, -.6);
  g.add(beyond);
  // 隙間を埋める光の柱・扉の面をなでる光条・真上の壁の照り返し
  const column = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, -.5, 0),
    cutout(painting('lightColumn', { premultiply: true }), { depthTest: false }));
  column.position.set(0, DOOR.height + .03, .5);
  const rays = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 3.8),
    M.add({ map: painting('doorRays'), depthTest: false, color: 0xffb4a4, opacity: 0 }));
  rays.position.set(0, 1.32, .45);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, .62),
    M.add({ map: painting('doorHalo'), color: 0xffa83a, opacity: 0 }));
  halo.position.set(0, 2.6, .012);
  rays.renderOrder = 4; column.renderOrder = 5;
  g.add(rays, column, halo);
  W.doorFx = { beyond, column, rays, halo, litWalls };
}

// 扉の開き具合と光をまとめて反映する（corridorShot().door をそのまま渡す）
const WARM_LIGHT = new THREE.Color(1.75, 1.4, .45);
export function setDoor(W, { left = 0, right = 0, beam = 0, rays = 0, warm = 0 } = {}) {
  W.doorL.rotation.y = -left;
  W.doorR.rotation.y = right;
  const fx = W.doorFx, open = left + right > .001;
  fx.beyond.visible = open;
  fx.column.visible = beam > .001;
  // 初めは扉の上端で切れ、幅が画面いっぱいに近づくにつれて上へもあふれる
  const over = Math.max(0, beam - .35);
  fx.column.scale.set(Math.max(.001, beam), 2.35 + over * .7, 1);
  fx.column.position.y = 2.27 + over * .62;
  fx.rays.visible = fx.halo.visible = rays > .001;
  fx.rays.material.opacity = rays;
  fx.rays.scale.setScalar(.8 + .35 * Math.min(1.4, beam + rays * .4));
  fx.halo.material.opacity = Math.min(1, rays * 1.1);
  fx.halo.scale.x = .5 + beam * 1.2;
  for (const material of fx.litWalls) material.color.setRGB(1, 1, 1).lerp(WARM_LIGHT, warm);
}

export function buildCorridor(W) {
  const g = new THREE.Group();
  g.scale.setScalar(CORRIDOR_SPACE.scale);
  g.position.z = CORRIDOR_SPACE.doorZ;
  const litWalls = buildShell(g);
  buildColumns(g);
  buildSconces(g);
  buildDoor(g, W, litWalls);
  setDoor(W);
  g.visible = false;
  return g;
}
