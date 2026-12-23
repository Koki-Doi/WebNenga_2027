import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RACE_LAYOUT, REFERENCE_FRAMES, RACE_CAMERA_TIMING, GATE_PASS_TIMING, GATE_REVEAL_SECONDS, LAUNCH_AFTER,
  gateX, sweepCamera, entryWhite, whipAmount, gateWideCamera, gateWideLight, gatePassCamera, gateFlash, sampleGatePass,
  lampCamera, launchShot, entranceShot,
} from '../js/gacha/race-layout.js';
import { CARD_BOX, ENTRANCE_SECONDS } from '../js/gacha/result-layout.js';

const DEG = Math.PI / 180;
const { gateZ } = RACE_LAYOUT;
// カメラの向き。-Z（ゲートの正面）が 0 で、左が正
const yawOf = (c) => Math.atan2(c.px - c.lx, c.pz - c.lz) / DEG;
// 原作の画面(588×1280)へ投影する
function project(c, [x, y, z]) {
  const f = [c.lx - c.px, c.ly - c.py, c.lz - c.pz], length = Math.hypot(...f), [fx, fy, fz] = f.map((v) => v / length);
  const flat = Math.hypot(fx, fz), right = [-fz / flat, 0, fx / flat];
  const up = [right[1] * fz - right[2] * fy, right[2] * fx - right[0] * fz, right[0] * fy - right[1] * fx];
  const d = [x - c.px, y - c.py, z - c.pz], dot = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  const k = 640 / Math.tan(c.fov * DEG / 2), depth = dot([fx, fy, fz]);
  return { x: 294 + k * dot(right) / depth, y: 640 - k * dot(up) / depth, depth };
}
// 年賀状の四隅。左右の傾き・前への傾き・向きの順に回す
function corners({ x, y, z, turn, lean, nod }, scale = 1) {
  return [[-.5, .74], [.5, .74], [.5, -.74], [-.5, -.74]].map(([a, b]) => {
    const u = (a * Math.cos(lean) - b * Math.sin(lean)) * scale, v = (a * Math.sin(lean) + b * Math.cos(lean)) * scale;
    const h = v * Math.cos(nod), w = v * Math.sin(nod);
    return [x + u * Math.cos(turn) + w * Math.sin(turn), y + h, z - u * Math.sin(turn) + w * Math.cos(turn)];
  });
}
const cut = RACE_CAMERA_TIMING.crowd + RACE_CAMERA_TIMING.course;      // 走路の先から、白い光へ切り替わる時刻

test('観客席から走路まで、位置・向き・画角が途切れず、観客席にもゲートにも入らない', () => {
  const step = 1 / 240;
  let previous = sweepCamera(0);
  for (let t = step; t <= cut + 1e-9; t += step) {
    const pose = sweepCamera(t);
    assert.ok(Object.values(pose).every(Number.isFinite));
    assert.ok(Math.hypot(pose.px - previous.px, pose.py - previous.py, pose.pz - previous.pz) < 40 * step, `${t.toFixed(2)}秒で飛ばない`);
    assert.ok(Math.abs(pose.fov - previous.fov) < 140 * step, `${t.toFixed(2)}秒で画角が跳ねない`);
    assert.ok(pose.py > 4 && pose.py < 7 && pose.px < RACE_LAYOUT.railX[0] - 5, '柵の内側、目線より高い所を通る');
    // ゲートはいつもカメラの後ろ
    assert.ok((pose.lx - pose.px) * -pose.px + (pose.lz - pose.pz) * (gateZ - pose.pz) < 0, `${t.toFixed(2)}秒でゲートが写らない`);
    previous = pose;
  }
});

test('観客席は正対に近いまま横へ流し、0123–0126 で一気に走路の先へ振り向く', () => {
  const at = (frame) => (frame - REFERENCE_FRAMES.crowd) / 10, turned = (frame) => { const c = sweepCamera(at(frame)); return Math.atan2(c.lz - c.pz, c.lx - c.px) / DEG; };
  assert.ok(turned(120) < 9, '0120 までは観客席に向いたまま');
  assert.ok(sweepCamera(at(120)).pz - sweepCamera(at(113)).pz > 20, '客席が流れて見える速さで横へ動く');
  assert.ok(turned(126) - turned(122) > 50, '4コマで大きく振り向く');
  assert.ok(Math.abs(turned(131) - 90) < 2, '0131 には走路の先を向いている');
  assert.ok(sweepCamera(at(131)).fov > sweepCamera(0).fov * 3, '望遠から広角へ引く');
  let peak = 0;
  for (let t = 0; t < cut; t += .005) if (whipAmount(t) > whipAmount(peak)) peak = t;
  assert.ok(peak >= at(123) && peak <= at(126), `横へ流れるのは振り向いている間だけ（最大 ${peak.toFixed(2)}秒）`);
  assert.equal(whipAmount(at(120)), 0); assert.equal(whipAmount(at(129)), 0);
});

test('扉からの白は一度も戻らず、ゲート前の白は芝を残して空だけを覆う', () => {
  assert.equal(entryWhite(0), 1); assert.equal(entryWhite(RACE_CAMERA_TIMING.crowd), 0);
  for (let t = .01; t <= RACE_CAMERA_TIMING.crowd; t += .01) assert.ok(entryWhite(t) <= entryWhite(t - .01));
  for (const t of [.1, .15, .2]) assert.ok(gateWideLight(t).veil > .9 && gateWideLight(t).edge < .45, '切り替わる間、空とゲートは白く、芝は見えている');
  assert.ok(gateWideLight(.4).veil < .01, '白が引いて全景が見える');
});

test('ゲートへは一気に寄り、全景ではほとんど止まって見せる', () => {
  const distance = (t) => gateWideCamera(t).pz - gateZ, { rush, wide } = RACE_CAMERA_TIMING;
  for (let t = .01; t <= rush + wide; t += .01) assert.ok(distance(t) <= distance(t - .01) + 1e-9, '後ろへは下がらない');
  assert.ok((distance(0) - distance(rush)) / rush > 50, '白い光の中は速い');
  assert.ok((distance(rush + .2) - distance(rush + wide)) / (wide - .2) < 1.5, '全景は静かに寄る');
  // 左右の端の房まで、画面に収まる
  for (const n of [1, 10]) { const { x } = project(gateWideCamera(rush + .5), [gateX(n), 2, gateZ]); assert.ok(x > -20 && x < 608, `${n}番: ${x.toFixed(0)}`); }
});

test('場面の長さは、10fpsで抽出した参考フレームの番号どおり', () => {
  const near = (value, from, to) => assert.ok(Math.abs(value - (to - from) / 10) < 1e-9, `${from}〜${to}: ${value}`);
  const { crowd, turn, white, gate, gatePan, lamp, goldGate, launch } = REFERENCE_FRAMES;
  near(RACE_CAMERA_TIMING.crowd, crowd, turn); near(RACE_CAMERA_TIMING.course, turn, white);
  near(RACE_CAMERA_TIMING.rush, white, gate); near(RACE_CAMERA_TIMING.wide, gate, gatePan);
  near(GATE_PASS_TIMING.settle + GATE_PASS_TIMING.pan, gatePan, lamp); near(LAUNCH_AFTER, goldGate, launch);
});

test('各ゲートは、扉がまるごと画面に入っているときに1番から順に光る', () => {
  GATE_REVEAL_SECONDS.forEach((seconds, i) => {
    const edge = (side) => project(gatePassCamera(seconds), [gateX(i + 1) + side * .5, 2.5, gateZ]).x;
    assert.ok(edge(-1) > 0 && edge(1) < 588, `${i + 1}番が光るときの扉の左右 ${edge(-1).toFixed(0)}〜${edge(1).toFixed(0)}`);
    if (i) assert.ok(seconds - GATE_REVEAL_SECONDS[i - 1] > .5, '前の房の光が引いてから光る');
  });
  assert.ok(GATE_REVEAL_SECONDS[9] < GATE_PASS_TIMING.settle + GATE_PASS_TIMING.pan - .3, '最後の虹も、ランプへ切り替わる前に見える');
  const step = GATE_REVEAL_SECONDS[2] - GATE_REVEAL_SECONDS[1];
  for (const kind of ['silver', 'gold', 'rainbow']) {
    assert.ok(gateFlash(0, kind).glow >= .5 && gateFlash(.06, kind).glow > .9 && gateFlash(.125, kind).glow >= .5, `${kind}: 8fps でも打点と光が揃う`);
    assert.ok(gateFlash(step, kind).glow < .1, `${kind}: 次の房へ光を持ち越さない`);
    assert.deepEqual(gateFlash(-.01, kind), { glow: 0, spark: 0 });
  }
});

test('虹ゲートの発光区間を110msの描画停止で飛び越えても合図は一度だけ出す', () => {
  const last = GATE_REVEAL_SECONDS[9], sample = sampleGatePass(last - .01, last + .1);
  assert.equal(sample.impact, 10); assert.equal(sample.revealed, 10); assert.ok(sample.amountOf(10) >= .5);
  assert.equal(sampleGatePass(last + .1, last + .1).impact, 0);
});

test('長い停止から復帰したら通過した房の色だけを確定し、過去の打点を再送しない', () => {
  const recent = sampleGatePass(.1, GATE_REVEAL_SECONDS[6] + .02);
  assert.equal(recent.revealed, 7); assert.equal(recent.impact, 7);
  const late = sampleGatePass(.1, GATE_REVEAL_SECONDS[9] + .2);
  assert.equal(late.revealed, 10); assert.equal(late.impact, 0);
});

test('発走灯の寄りは、カメラを止めたまま画角だけを狭める', () => {
  const from = lampCamera(0), to = lampCamera(1.5);
  for (const key of ['px', 'py', 'pz', 'lx', 'ly', 'lz']) assert.equal(from[key], to[key], key);
  assert.ok(to.fov < from.fov && to.fov > from.fov * .9);
});

test('発走では年賀状が扉を破って駆け抜け、カメラは左へ回り込む', () => {
  const step = 1 / 240;
  let previous = launchShot(0);
  for (let t = step; t <= LAUNCH_AFTER + 1.26; t += step) {
    const { camera, card } = launchShot(t), { camera: before } = previous, label = `${(t - LAUNCH_AFTER).toFixed(2)}秒`;
    assert.ok([...Object.values(camera), ...Object.values(card)].every(Number.isFinite));
    assert.ok(Math.hypot(camera.px - before.px, camera.py - before.py, camera.pz - before.pz) < 180 * step, `${label}: カメラが飛ばない`);
    assert.ok(Math.abs(camera.fov - before.fov) < 60 * step, `${label}: 画角が跳ねない`);
    assert.ok(Math.abs(yawOf(camera) - card.turn / DEG) < 1e-6, `${label}: 年賀状は常にカメラへ正対する`);
    assert.ok(project(camera, [card.x, card.y, card.z]).depth > 1.5, `${label}: カメラを突き抜けない`);
    assert.ok(corners(card).every(([, y]) => y > .02), `${label}: 地面へめり込まない`);
    if (t < LAUNCH_AFTER) assert.ok(card.z < gateZ - .4, `${label}: 閉じた扉の奥で待つ`);
    previous = { camera, card };
  }
  assert.equal(launchShot(LAUNCH_AFTER - .01).door, 0); assert.ok(launchShot(LAUNCH_AFTER + .3).door > .97);
  assert.ok(yawOf(launchShot(LAUNCH_AFTER + 1).camera) - yawOf(launchShot(LAUNCH_AFTER + .6).camera) > 25, '左へ振る');
});

test('登場した年賀状は画面の中に収まったまま寄り、確定画面の年賀状にぴったり重なって止まる', () => {
  for (let t = 0; t <= ENTRANCE_SECONDS + 1e-9; t += .01) {
    const { camera, card } = entranceShot(t);
    for (const point of corners(card)) {
      const { x, y } = project(camera, point);
      assert.ok(x > -66 && x < 654 && y > 0 && y < 1280, `${t.toFixed(2)}秒: ${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
  }
  const { camera, card, white, blur } = entranceShot(ENTRANCE_SECONDS), half = (CARD_BOX.bottom - CARD_BOX.top) / 1.48 / 2;
  const box = [[CARD_BOX.cx - half, CARD_BOX.top], [CARD_BOX.cx + half, CARD_BOX.top], [CARD_BOX.cx + half, CARD_BOX.bottom], [CARD_BOX.cx - half, CARD_BOX.bottom]];
  corners(card).map((point) => project(camera, point)).forEach(({ x, y }, i) => {
    assert.ok(Math.hypot(x - box[i][0], y - box[i][1]) < 6, `角${i}: ${x.toFixed(1)}, ${y.toFixed(1)} / ${box[i].map(Math.round)}`);
  });
  assert.equal(white, 0); assert.equal(blur, 0);
  assert.equal(entranceShot(0).white, 1);
});
