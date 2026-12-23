import test from 'node:test';
import assert from 'node:assert/strict';
import { corridorShot, CORRIDOR_SPACE, CORRIDOR_TIMING } from '../js/gacha/corridor-camera.js';
import { track } from '../js/gacha/keyframes.js';

const at = (frame) => corridorShot((frame - 80) / 10);
const CARD = { width: 1, height: 1.48 };
const DOOR_TOP = 2.4 * CORRIDOR_SPACE.scale;
// 原作の画面(588×1280)へ投影する
function project({ camera: c }, [x, y, z]) {
  const f = [c.lx - c.px, c.ly - c.py, c.lz - c.pz], length = Math.hypot(...f);
  const [fx, fy, fz] = f.map((v) => v / length);
  const flat = Math.hypot(fx, fz), right = [-fz / flat, 0, fx / flat];
  const up = [right[1] * fz - right[2] * fy, right[2] * fx - right[0] * fz, right[0] * fy - right[1] * fx];
  const d = [x - c.px, y - c.py, z - c.pz], dot = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  const k = 640 / Math.tan(c.fov * Math.PI / 360), depth = dot([fx, fy, fz]);
  return { x: 294 + k * dot(right) / depth, y: 640 - k * dot(up) / depth, depth };
}

test('補間は折れ点を通り、折れ点の間で行き過ぎない', () => {
  const sample = track([[0, 0, 5], [1, 1, 5], [2, 1, 2], [4, 3, 8]]);
  assert.deepEqual(sample(1), [1, 5]);
  assert.deepEqual(sample(-1), [0, 5]);
  assert.deepEqual(sample(9), [3, 8]);
  for (let t = 1; t <= 2; t += .01) assert.ok(Math.abs(sample(t)[0] - 1) < 1e-9, '値が同じ区間は平らなまま');
  for (let t = 0; t <= 4; t += .01) assert.ok(sample(t)[1] >= 2 - 1e-9 && sample(t)[1] <= 8 + 1e-9);
});

test('扉の合わせ目・上端・床が、原作の画面で読み取った位置に写る', () => {
  for (const [frame, seamX, top, floor] of [[90, 187, 279, 755], [94, 222, 331, 895], [98, 276, 343, 1031], [102, 293, 318, 1190]]) {
    const shot = at(frame);
    const head = project(shot, [0, DOOR_TOP, CORRIDOR_SPACE.doorZ]), foot = project(shot, [0, 0, CORRIDOR_SPACE.doorZ]);
    assert.ok(Math.abs(head.x - seamX) < 14, `${frame}: 合わせ目 ${head.x.toFixed(0)} / 原作 ${seamX}`);
    assert.ok(Math.abs(head.y - top) < 14, `${frame}: 上端 ${head.y.toFixed(0)} / 原作 ${top}`);
    assert.ok(Math.abs(foot.y - floor) < 14, `${frame}: 床 ${foot.y.toFixed(0)} / 原作 ${floor}`);
  }
});

test('カメラは止まらず、場面の境目でも途切れずに扉へ寄る', () => {
  const step = .01, end = CORRIDOR_TIMING.chase + CORRIDOR_TIMING.door;
  let previous = corridorShot(0);
  for (let t = step; t <= end + 1e-9; t += step) {
    const shot = corridorShot(t);
    assert.ok(Object.values(shot.camera).every(Number.isFinite));
    if (t < CORRIDOR_TIMING.chase + .5) assert.ok(shot.camera.pz < previous.camera.pz, `${t.toFixed(2)}秒で止まらない`);
    assert.ok(previous.camera.pz - shot.camera.pz < .09, '飛ばない');
    assert.ok(shot.camera.pz > CORRIDOR_SPACE.doorZ + 1.5, '扉を突き抜けない');
    assert.ok(Math.abs(shot.camera.px) < CORRIDOR_SPACE.halfWidth * CORRIDOR_SPACE.scale - .5, '壁の内側にいる');
    previous = shot;
  }
});

test('年賀状は常にカメラの先にいて、扉へ沈まない', () => {
  for (let frame = 80; frame <= 107; frame += .1) {
    const { camera, card, door } = at(frame);
    assert.ok(camera.pz - card.z > 3.7, `${frame.toFixed(1)}: 前後の距離`);
    // 開いた右の扉の面より手前にある（傾いた扉の、年賀状の左端の位置で比べる）
    const hinge = 1.052 * CORRIDOR_SPACE.scale, along = hinge - (card.x - CARD.width / 2);
    const leaf = CORRIDOR_SPACE.doorZ + Math.max(0, Math.min(hinge, along)) * Math.tan(Math.min(door.right, 1.2));
    if (frame < 106.5) assert.ok(card.z > leaf - .12, `${frame.toFixed(1)}: 扉の面 ${leaf.toFixed(2)} / 年賀状 ${card.z.toFixed(2)}`);
  }
  assert.ok(at(100).card.z < CORRIDOR_SPACE.doorZ + 1.2, '100枚目には扉の前へ着く');
});

test('右の扉から先に引き、開いた隙間を年賀状が隠さない', () => {
  assert.deepEqual([at(100).door.left, at(100).door.right], [0, 0]);
  for (const frame of [104, 105, 106]) assert.ok(at(frame).door.right > at(frame).door.left, `${frame}: 右が先`);
  for (let frame = 104.5; frame <= 107; frame += .1) {
    const shot = at(frame), seam = project(shot, [0, 2, CORRIDOR_SPACE.doorZ]).x;
    const edge = project(shot, [shot.card.x - CARD.width / 2, shot.card.y, shot.card.z]).x;
    assert.ok(edge > seam + 40, `${frame.toFixed(1)}: 年賀状の左端 ${edge.toFixed(0)} / 合わせ目 ${seam.toFixed(0)}`);
  }
  assert.equal(at(108).door.white < .2, true, '108枚目はまだ扉の縁が見える');
  assert.equal(at(109).door.white, 1, '109枚目で真っ白');
  assert.ok(Math.abs(CORRIDOR_TIMING.chase + CORRIDOR_TIMING.impact - 2.6) < 1e-9, '打点は扉が開く106枚目');
});
