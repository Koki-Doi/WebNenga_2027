// 観客席（参考 0113–0134）。原作のカメラの軌跡と手すりの見え方から逆算した実寸(m)で組む。
// 断面は d（1層目の手すりの面が0、奥が正）と h（同じ手すりの上端が0）、
// 長さ方向は s（カメラが進む向きが正）で表し、場所は RACE_LAYOUT.stand で決める。
import * as THREE from 'three';
import { painting, quadMesh, PaintedBoxes } from './scene-kit.js';
import { rng } from './paint-kit.js';
import { STAND_BAY as BAY, VOMITORY_WIDTH } from './stadium-art.js';
import { Crowd } from './crowd.js';
import { RACE_LAYOUT } from './race-layout.js';

const SEAM = BAY / 2;                 // 手すりの継ぎ目（柱の間隔の半分）
const PILLAR = 4.32;                  // 最初の柱の位置
const DETAIL_TO = 130;                // これより先は1画素に満たないので、継ぎ目などの細部を省く
// 手すり帯の断面と、その層の客席・奥の壁・天井
const TIERS = [
  { top: [0, 0], foot: [1.07, -1.54], deck: [[.6, -.5], [4.7, 2.05]], wall: 5.6, ceiling: 5.52, tone: .4 },
  { top: [.22, 7.09], foot: [1.3, 5.56], deck: [[.85, 6.6], [4.9, 9.1]], wall: 5.9, ceiling: 12.42, tone: .33 },
  { top: [.4, 13.99], foot: [1.47, 12.46], deck: [[1, 13.5], [5.1, 16]], wall: 6.1, ceiling: 21.05, tone: .29 },
  { top: [.61, 22.63], foot: [1.67, 21.1], deck: [[1.2, 22.1], [5.3, 24.6]], wall: 6.3, ceiling: 27.5, tone: .27 },
];
const BOWL = { front: [-38.7, -15.9], slope: .218, back: 8, wall: 8.9, ceiling: -.72 };
const bowlFloor = (d) => BOWL.front[1] + BOWL.slope * (d - BOWL.front[0]);
// 1階席へ出る通路の開口。同じ形が等間隔に並ぶ
const VOMITORY = { first: 5.07, width: VOMITORY_WIDTH, pitch: SEAM * 12, back: -7.2, front: -24, landing: -25.6, stairs: 2.7, curb: .3 };
const ROOF = { beam: [[-10.5, 24.84], [-10.9, 29.4]], inner: [-29.9, 30.1], tip: [-32.5, 31.06] };

const { x: X0, y: Y0, z: Z0, from: FROM, to: TO } = RACE_LAYOUT.stand;
const at = ([d, h], s) => [X0 + d, Y0 + h, Z0 + s];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const srgb = (...c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');

// 断面の a（画面で下）→ b（画面で上）を、s 方向へ引き伸ばした面
const strip = (boxes, a, b, s0, s1, low, high = low) =>
  boxes.quad([at(a, s0), at(a, s1), at(b, s1), at(b, s0)], [low, low, high, high]);
// 走路の手前側（-Z）を向く、断面そのものの面。points は画面で左下から反時計回り
const endFace = (boxes, points, s, colors) => boxes.quad(points.map((p) => at(p, s)), colors);
const vomitories = (from, to) => {
  const list = [];
  for (let s = VOMITORY.first; s < to; s += VOMITORY.pitch) if (s + VOMITORY.width > from) list.push(s);
  return list;
};

function buildBands(boxes) {
  const face = ['#4f4b4b', '#5e5959', '#625e5d', '#857e7b'];
  for (const { top, foot } of TIERS) {
    const p = (t) => mix(foot, top, t);
    strip(boxes, foot, p(.14), FROM, TO, face[0], face[1]);
    strip(boxes, p(.14), p(.93), FROM, TO, face[1], face[2]);
    strip(boxes, p(.93), top, FROM, TO, face[3], face[3]);
    // 手すりの上面。すぐ後ろに最前列が立つ
    strip(boxes, top, [top[0] + .4, top[1]], FROM, TO, '#6b6564', '#3b3535');
    // 継ぎ目は濃い緑の溝と、その左の細い反射
    for (let s = FROM + 1.6; s < DETAIL_TO; s += SEAM) {
      const lift = ([d, h]) => [d - .012, h];
      strip(boxes, lift(foot), lift(top), s, s + .075, '#17332c');
      strip(boxes, lift(foot), lift(top), s - .06, s - .012, '#8b8481', '#a49d99');
    }
  }
}

function buildUndersides(boxes) {
  // 1階席の天井は手すりの足元より一段高い。上の層は、上の手すりの足元からそのまま奥へ続く
  const [d0, h0] = TIERS[0].foot;
  strip(boxes, [d0 + .5, h0], [d0, h0], FROM, TO, '#0f2a24', '#1b4a40');
  strip(boxes, [BOWL.wall, BOWL.ceiling], [d0 + .5, BOWL.ceiling], FROM, TO, '#0b201c', '#17443b');
  TIERS.slice(0, 3).forEach((tier, i) => {
    const front = TIERS[i + 1].foot, back = [tier.wall, front[1]], middle = mix(back, front, .55);
    strip(boxes, back, middle, FROM, TO, '#0a1a17', '#123028');
    strip(boxes, middle, front, FROM, TO, '#123028', '#1f5247');
    for (let s = FROM + 1.6; s < DETAIL_TO; s += SEAM) {
      strip(boxes, [back[0], back[1] - .01], [front[0], front[1] - .01], s, s + .05, '#07120f', '#0e2822');
    }
  });
  // 最上層の上: 厚い梁の下端から奥へ続く暗い天井と、梁そのもの
  const [beamFoot, beamTop] = ROOF.beam;
  strip(boxes, [6.3, beamFoot[1]], mix([6.3, beamFoot[1]], beamFoot, .6), FROM, TO, '#04130f', '#0b2a23');
  strip(boxes, mix([6.3, beamFoot[1]], beamFoot, .6), beamFoot, FROM, TO, '#0b2a23', '#1d4238');
  strip(boxes, beamFoot, mix(beamFoot, beamTop, .1), FROM, TO, '#4e4746', '#625a59');
  strip(boxes, mix(beamFoot, beamTop, .1), beamTop, FROM, TO, '#625a59', '#776e6c');
  // 軒先は空の色を受けて紫がかる
  strip(boxes, ROOF.inner, mix(ROOF.inner, ROOF.tip, .6), FROM, TO, '#14232a', '#252b58');
  strip(boxes, mix(ROOF.inner, ROOF.tip, .6), ROOF.tip, FROM, TO, '#2f2f80', '#5a4fb8');
}

function buildDecks(boxes) {
  for (const { deck: [front, back], tone } of TIERS) {
    strip(boxes, [front[0] + .1, front[1]], [back[0] + 1.2, back[1]], FROM, TO, srgb(.32 * tone, .22 * tone, .2 * tone), '#0c0a0b');
  }
  // 1階席の床。人の隙間に見えるだけなので、奥ほど暗い赤茶で塗る。開口の部分は抜く
  const holes = vomitories(FROM, TO), front = -39, edge = [front, bowlFloor(front)];
  const tone = (d) => srgb(...[.3, .21, .19].map((v) => v * (1 - .72 * (d - front) / 47)));
  const sheet = (d0, d1, s0, s1) => strip(boxes, [d0, bowlFloor(d0)], [d1, bowlFloor(d1)], s0, s1, tone(d0), tone(d1));
  sheet(front, VOMITORY.front, FROM, TO);
  sheet(VOMITORY.back, BOWL.wall, FROM, TO);
  let from = FROM;
  for (const s of [...holes, TO]) {
    const next = Math.min(s - VOMITORY.stairs, TO);
    if (next > from) sheet(VOMITORY.front, VOMITORY.back, from, next);
    from = s + VOMITORY.width + VOMITORY.curb + VOMITORY.stairs;
  }
  strip(boxes, [front, edge[1] - .7], edge, FROM, TO, '#4b443c', '#6d655a');
}

function buildVomitories(boxes, windows) {
  const { width, back, front } = VOMITORY, pit = bowlFloor(front) - .1, cap = bowlFloor(back);
  const slope = (d, drop) => [d, bowlFloor(d) - drop];
  for (const s of vomitories(FROM, TO)) {
    const e = s + width;
    // 奥の壁の上の明るい帯
    strip(boxes, [back, cap - 1.42], [back, cap - 1.1], s, e, '#3d5b52', '#6f7571');
    strip(boxes, [back, cap - 1.1], [back, cap - .5], s, e, '#6f7571', '#837d7b');
    strip(boxes, [back, cap - .5], [back, cap - .07], s, e, '#837d7b', '#8b8583');
    strip(boxes, [back, cap - .07], [back, cap], s, e, '#aaa3a0');
    windows.push({ points: [at([back, pit], s), at([back, pit], e), at([back, cap - 1.42], e), at([back, cap - 1.42], s)] });
    strip(boxes, [front, pit], [back, pit], s, e, '#2a3a36', '#1a2a27');
    // 両脇の壁は客席の傾きに沿って下りる。上の帯が明るく、下は青緑の陰
    for (const [side, inner] of [[s, true], [e, false]]) {
      // カメラは手前（-Z側）にいるので、左の壁は外側、右の壁は内側の面が見える
      const face = (a, b, c, d2, colors) => endFace(boxes, [a, b, c, d2], side, colors);
      const low = inner ? 2.6 : 9;
      face(slope(back, .1), slope(back, 1.05), slope(front, 1.05), slope(front, .1), ['#8e8886', '#817b79', '#8a8482', '#979190']);
      const under = (d) => (inner ? slope(d, low) : [d, Math.min(pit, bowlFloor(d) - 1.05)]);
      face(slope(back, 1.05), under(back), under(front), slope(front, 1.05), ['#2c4640', '#243c37', '#3c544e', '#40574f']);
    }
    // 右の壁の厚み。すぐ外側が階段になる
    boxes.quad([at(slope(front, .1), e), at(slope(front, .1), e + VOMITORY.curb), at(slope(back, .1), e + VOMITORY.curb), at(slope(back, .1), e)], '#a39c99');
    // 両脇の階段
    for (const [from, drop] of [[s - VOMITORY.stairs, 1.1], [e + VOMITORY.curb, .15]]) {
      strip(boxes, [back, cap - drop - .3], [back, cap], from - (from > s ? VOMITORY.curb : 0), from + VOMITORY.stairs, '#2a2422', '#3a3230');   // 階段を上りきった先の蹴上げ
      for (let d = front; d < back; d += .82) {
        const y = bowlFloor(d) - drop, to = from + VOMITORY.stairs;
        strip(boxes, [d, y - .3], [d, y], from, to, '#3e4746', '#59625f');
        strip(boxes, [d, y], [d + .5, y], from, to, '#98a09e', '#7f8886');
      }
    }
  }
}

function buildEnds(boxes) {
  // 端の階段棟
  const [d0, d1] = [-.9, 7.4], [h0, h1] = [-7, 21.6], s1 = TO + 9;
  strip(boxes, [d0, h0], [d0, h1], TO, s1, '#4d6379', '#5a738c');
  endFace(boxes, [[d1, h0], [d0, h0], [d0, h1], [d1, h1]], TO, ['#33464f', '#4b6275', '#54708a', '#3c5262']);
  // 屋根と梁の小口
  endFace(boxes, [ROOF.tip, ROOF.inner, ROOF.beam[1], [ROOF.beam[1][0], ROOF.tip[1] + .4]], TO, '#4340a0');
}

// 1列ぶんの客を並べる。front から順に作り、手前の人から描く
function crowdSpots(random) {
  const spots = [], near = 62;
  const row = (d, h, kind, tint, step, s0, s1, skip) => {
    for (let s = s0 + random() * step; s < s1; s += step * (.94 + random() * .12)) {
      if (skip?.(s)) continue;
      const k = .92 + random() * .16;
      spots.push({ x: X0 + d + (random() - .5) * .16, y: Y0 + h + (random() - .5) * .1, z: Z0 + s, kind, tint: tint.map((v) => v * k) });
    }
  };
  const nearest = (s) => Math.abs(((s - PILLAR) % BAY + BAY * 1.5) % BAY - BAY / 2);   // いちばん近い柱までの距離
  const inPit = (d) => (s) => {
    if (d < VOMITORY.landing || d > VOMITORY.back + .1) return d > BOWL.back - 5.5 && nearest(s) < 1.75;
    const local = ((s - VOMITORY.first) % VOMITORY.pitch + VOMITORY.pitch) % VOMITORY.pitch;
    const side = d > VOMITORY.front ? VOMITORY.stairs + .9 : 0;
    return local < VOMITORY.width + side || local > VOMITORY.pitch - side;
  };
  for (const [s0, s1, pitch, step] of [[FROM, near, 1.55, 2.24], [near, TO, 1.9, 2.4]]) {
    // 走路に面した最前列は、日なたに全身が見える
    row(-38.7, -15.9, 'standing', [1.16, 1.12, 1.08], step * .92, s0, s1);
    // 開口の縁（後ろの壁の上）に列をそろえ、そこから前後へ等間隔に並べる
    for (let d = VOMITORY.back + .3 - Math.floor(30.4 / pitch) * pitch; d < BOWL.back; d += pitch) {
      const t = (d + 38) / 46, light = .34 + .52 * (1 - t) ** 1.7 + .2 * (1 - t) ** 6;
      const sunk = d > VOMITORY.back && d < VOMITORY.back + 1.9 ? .55 : .1;   // 開口の縁では、縁の上に肩から上だけを出す
      row(d, bowlFloor(d) - sunk, 'packed', [light * 1.04, light, light * .98], step, s0, s1, inPit(d));
    }
    // 通路の両脇の階段にも、立ったまま身を乗り出す人がいる
    for (const s of vomitories(s0, s1)) if (s >= s0) for (const [center, drop] of [[s - VOMITORY.stairs / 2 - .6, 1.1], [s + VOMITORY.width + VOMITORY.curb + 1, .15]]) {
      for (let d = VOMITORY.front; d < VOMITORY.back + 2; d += 1.7 + random() * 1.4) {
        const k = .5 + random() * .16;
        spots.push({ x: X0 + d, y: Y0 + bowlFloor(d) - drop, z: Z0 + center, kind: 'standing', tint: [k, k * .97, k * .95] });
      }
    }
    for (const { deck: [front, back], tone } of TIERS) {
      const rows = s0 < near ? 5 : 3;
      for (let i = 0; i <= rows; i++) {
        const [d, h] = mix(front, back, i / rows), light = tone * (i ? .92 - .24 * i / rows : 1.02);
        row(d, h + .45, i ? 'packed' : 'rail', [light * 1.03, light, light], step, s0, s1,
          i ? (s) => nearest(s) < 1.5 : null);
      }
    }
  }
  return spots;
}

// 屋根裏の骨組み。柱と同じ間隔で並ぶ。絵だけでは斜めから見たときに溶けるので、立体の側で引く
function buildRafters(boxes) {
  const top = ROOF.beam[1], eave = ROOF.inner, point = (t) => { const [d, h] = mix(top, eave, t); return [d, h - .06]; };
  const black = '#050f0d', shade = '#0a1916', pale = '#5d7264';
  strip(boxes, point(.47), point(.53), FROM, TO, black, shade);
  for (let s = Math.ceil(FROM / BAY) * BAY; s < TO; s += BAY) {
    const bar = (t0, t1, shift, half, color) => boxes.quad([at(point(t0), s + shift - half), at(point(t0), s + shift + half), at(point(t1), s + shift + half), at(point(t1), s + shift - half)], color);
    bar(0, .5, 0, .42, black);
    // 区画の角は丸く受ける
    for (const side of [-1, 1]) for (const [t0, t1, a, b] of [[.36, .42, .42, .75], [.42, .455, .75, 1.35], [.455, .475, 1.35, 2.4]]) {
      boxes.quad([at(point(t0), s), at(point(t0), s + side * a), at(point(t1), s + side * b), at(point(t1), s)], black);
      boxes.quad([at(point(t1), s), at(point(t1), s + side * b), at(point(.475), s + side * b), at(point(.475), s)], black);
    }
    // 軒側は、細い梁が2本ひと組
    for (const shift of [-.5, .5]) { bar(.53, .97, shift, .2, shade); bar(.53, .97, shift + .17, .1, pale); }
  }
}

export function* buildStadium(W) {
  const group = new THREE.Group();
  const boxes = new PaintedBoxes(), windows = [];
  for (const build of [buildBands, buildUndersides, buildDecks, buildVomitories, buildEnds, buildRafters]) { build(boxes, windows); yield; }
  const structure = boxes.mesh({ side: THREE.DoubleSide });
  structure.frustumCulled = false;
  group.add(structure);
  yield;

  const bays = (TO - PILLAR) / BAY, first = (FROM - PILLAR) / BAY;
  const walls = [[BOWL.wall, bowlFloor(BOWL.wall) - .4, BOWL.ceiling], ...TIERS.map(({ wall, deck, ceiling }) => [wall, deck[1][1] - .6, ceiling + .1])];
  group.add(quadMesh(walls.map(([d, low, high]) => ({
    points: [at([d, low], FROM), at([d, low], TO), at([d, high], TO), at([d, high], FROM)], u: [first, bays],
  })), new THREE.MeshBasicMaterial({ map: painting('standWall', { repeat: 'x', anisotropy: 8 }) })));

  group.add(quadMesh(windows, new THREE.MeshBasicMaterial({ map: painting('vomitory') })));

  W.standRoof = quadMesh([{ points: [at(ROOF.beam[1], FROM), at(ROOF.beam[1], TO), at(ROOF.inner, TO), at(ROOF.inner, FROM)],
    u: [0, (TO - FROM) / BAY], v: [1, 0] }], new THREE.MeshBasicMaterial({ map: painting('standRoof', { repeat: 'x', anisotropy: 12 }) }));
  group.add(W.standRoof);
  yield;

  // 奥に続く別棟
  const annex = new PaintedBoxes(), a0 = TO + 26, a1 = TO + 150;
  const roofFoot = 14.8, roofTop = 25.6;
  annex.quad([[7, roofFoot], [-27.8, roofFoot + .6], [-27.8, roofFoot + 1.6], [7, roofTop]].map((p) => at(p, a0)).reverse(), ['#465e7c', '#5a7394', '#506988', '#465e7c']);
  strip(annex, [-18, roofFoot - .1], [-27.8, roofFoot + .6], a0, a1, '#2f4460', '#3d5474');
  strip(annex, [-18, -10], [-18, roofFoot], a0, a1, '#3f6f7a', '#5d8c9a');
  for (let floor = 0; floor < 4; floor++) strip(annex, [-18.05, -8 + floor * 6.2], [-18.05, -5.6 + floor * 6.2], a0, a1, '#5f7f92', '#7596aa');
  group.add(annex.mesh({ side: THREE.DoubleSide }));
  group.add(quadMesh([{ points: [at([4, -12], a0), at([-18, -12], a0), at([-18, roofFoot], a0), at([4, roofFoot], a0)], u: [0, 1] }],
    new THREE.MeshBasicMaterial({ map: painting('annex'), side: THREE.DoubleSide })));

  yield;
  const spots = crowdSpots(rng(412));
  yield;
  const crowd = new Crowd(spots);
  group.add(crowd.mesh);
  W.crowd = crowd;
  return group;
}
