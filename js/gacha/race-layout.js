import { track } from './keyframes.js';

// 座標規約: コースはZ方向。+Zへ走るカットでは画面左がワールド+X。
// 観客席は走路の+X側に固定し、+Zを向くカメラで左側に映す。
export const RACE_LAYOUT = Object.freeze({
  gateZ: -5,                              // 手前の柱の面
  gateLift: 1.05,                          // 地面から柱の座まで（房は浮いていて、両端の車輪で支える）
  gatePitch: 1.45,                        // 房の間隔。番号は左から 10→1
  railX: Object.freeze([15.3, -28]),      // 柵: 観客席側 / 内馬場側
  // 観客席の基準点（1層目の手すりの上端）と、そこから測った手前・奥の端
  stand: Object.freeze({ x: 60, y: 16.9, z: 60, from: -34, to: 478 }),
});

// movie/frames は10fps。境界の番号から尺を作り、0.1秒刻みの参考テンポを保つ。
export const REFERENCE_FRAMES = Object.freeze({ crowd: 112, turn: 124, white: 135, gate: 138, gatePan: 159, lamp: 222, lampLit: 228, goldGate: 237, launch: 243 });
const framesToSeconds = (start, end) => (end - start) / 10;
export const RACE_CAMERA_TIMING = Object.freeze({
  crowd: framesToSeconds(REFERENCE_FRAMES.crowd, REFERENCE_FRAMES.turn),
  course: framesToSeconds(REFERENCE_FRAMES.turn, REFERENCE_FRAMES.white),
  rush: framesToSeconds(REFERENCE_FRAMES.white, REFERENCE_FRAMES.gate),
  wide: framesToSeconds(REFERENCE_FRAMES.gate, REFERENCE_FRAMES.gatePan),
});
export const GATE_PASS_TIMING = Object.freeze({
  settle: .2,
  pan: framesToSeconds(REFERENCE_FRAMES.gatePan, REFERENCE_FRAMES.lamp) - .2,
});
const clamp = (t) => Math.max(0, Math.min(1, t));
const RAD = Math.PI / 180;
export const gateX = (n) => (5.5 - n) * RACE_LAYOUT.gatePitch;
// 位置・向き(yaw: 左が正 / pitch: 上が正)・画角 → カメラの設定。向きは -Z（ゲートの正面）が基準
function aim(px, py, pz, yaw, pitch, fov, roll = 0) {
  const flat = Math.cos(pitch * RAD) * 10;
  return { px, py, pz, lx: px - Math.sin(yaw * RAD) * flat, ly: py + Math.sin(pitch * RAD) * 10, lz: pz - Math.cos(yaw * RAD) * flat, fov, roll };
}

// ---- 観客席 → 旋回 → 走路（参考 0113–0134）----
// 原作のコマの手すり・窓・柵の位置から逆算したカメラ。時刻は 0112 からの秒数。
//   0113–0121 観客席をほぼ正面から望遠で捉え、毎秒32mで右へ横移動する
//   0122–0128 横移動を止め、右へ一気に振り向きながら画角を広げる（0123–0125 が最も速い）
//   0129–0134 走路を見通して、わずかに進む
const sweepTrack = track([
  // 秒, 観客席に沿った位置(m), 高さ(m), 向き(0=観客席に正対, 90=走路の先), 仰角, 画角
  [0, -21.8, 5.72, 6.3, 5.8, 16.6],
  [.5, -5.6, 5.75, 6.5, 5.78, 17.3],
  [.7, .9, 5.8, 7.1, 5.76, 18.1],
  [.8, 4, 5.86, 8, 5.9, 18.5],
  [.9, 6.8, 5.92, 9.4, 5.98, 19.2],
  [1, 7.6, 5.9, 16.5, 6.3, 20],
  [1.1, 7.9, 5.76, 26.8, 6.75, 21],
  [1.2, 8.1, 5.6, 44.8, 7.2, 27.6],
  [1.3, 8.3, 5.5, 60.6, 6.94, 36.4],
  [1.4, 8.5, 5.4, 71.4, 6.6, 44.6],
  [1.5, 8.7, 5.34, 78.2, 6.4, 50.3],
  [1.6, 8.9, 5.3, 83.2, 6.3, 53.8],
  [1.7, 9, 5.24, 86.2, 6.3, 55],
  [1.8, 9.2, 5.18, 88, 6.3, 55],
  [2.1, 9.8, 4.86, 89.8, 6.4, 55],
  [2.3, 10.2, 4.7, 90.1, 6.4, 55],
]);
const REACH = 70;
export function sweepCamera(seconds) {
  const [along, py, yaw, pitch, fov] = sweepTrack(seconds), pz = RACE_LAYOUT.stand.z + along;
  const flat = Math.cos(pitch * RAD) * REACH;
  return {
    px: 0, py, pz,
    lx: Math.cos(yaw * RAD) * flat, ly: py + Math.sin(pitch * RAD) * REACH, lz: pz + Math.sin(yaw * RAD) * flat,
    fov, roll: 0,
  };
}
const CROWD_END = RACE_CAMERA_TIMING.crowd;
const COURSE_END = CROWD_END + RACE_CAMERA_TIMING.course;

// 扉からの白は、画面全体が均一に引いていく（参考 0113–0122。手すりの明るさから読んだ値）
const entryTrack = track([[.08, 1], [.2, .77], [.3, .6], [.4, .46], [.5, .37], [.6, .29], [.7, .21], [.8, .14], [.9, .06], [1, 0]]);
export function entryWhite(seconds) {
  return entryTrack(seconds)[0];
}
// 振り向きに合わせて画面が横へ流れるブラーの強さ（0–1）。0123 まではくっきり、0124–0126 で大きく流れる
const whipTrack = track([[1.04, 0], [1.2, 1], [1.3, .9], [1.4, .44], [1.5, .12], [1.56, 0]]);
export function whipAmount(seconds) {
  return whipTrack(seconds)[0];
}
// 暗い観客席から空へ振り向いた直後の眩しさ（1 → 0）。空が白っぽい水色から青へ落ち着く
const dazzleTrack = track([[1.26, 0], [1.36, 1], [1.42, 1], [1.5, .74], [1.7, .4], [1.8, .24], [1.95, .1], [2.15, 0]]);
export function skyDazzle(seconds) {
  return dazzleTrack(seconds)[0];
}

// 横ブラーの向かう先（画面の外の遠い点に向けると、どこでも横へ流れる）
export const WHIP_TOWARD = Object.freeze([4, .5]);

// ---- 白い光の中をゲートへ突っ込み、全景で止まる（参考 0135–0158）----
// 看板・柱・番号札の位置から逆算したカメラ。高さ・向き・画角は変わらず、ゲートまでの距離だけが縮む。
// 0135 で走路の先へ切り替わり、空は白く飛んだまま芝の上を一気に近づく。0138 から白が引いて全景になる。
export const GATE_WIDE = Object.freeze({ x: -.25, y: 2.06, pitch: 6.3, fov: 99 });
const wideTrack = track([
  // 0135 からの秒数, ゲートまでの距離(m)
  [0, 32.8], [.1, 22], [.2, 15.1], [.3, 13.42], [.7, 13.15], [1.1, 12.85], [1.5, 12.46], [1.9, 12.1], [2.4, 11.62],
]);
export function gateWideCamera(seconds) {
  return aim(GATE_WIDE.x, GATE_WIDE.y, RACE_LAYOUT.gateZ + wideTrack(seconds)[0], 0, GATE_WIDE.pitch, GATE_WIDE.fov);
}
// 0135 からの秒数 → 光の状態（原作のコマの芝と空の明るさから読んだ値）
//   veil: ゲートを覆う白 / edge: 白と芝の境目の高さ(画面UV、下が0) / spill: 芝の上端の照り返し / glow: 空だけの白
//   gain: 弾ける光の眩しさ / core: その白い芯の大きさ / blur: 消失点へ流れるブラー / ghost: レンズフレアの明るさ / sun: 太陽と光の筋
const wideLightTrack = track([
  [0, .68, .449, .13, 1, 0, 0, .12, 0, 0], [.1, .92, .422, .62, 1, 0, 0, .2, 0, 0], [.2, .955, .391, 1, 1, 0, 0, .22, 0, 0],
  [.3, .05, .388, .26, 0, 1, 1, .17, 6, 0], [.4, 0, .388, .08, 0, .79, .5, .05, 2.6, .12], [.5, 0, .388, .03, 0, .5, .25, 0, 1.2, .5],
  [.6, 0, .388, 0, 0, .18, .1, 0, 1, .85], [.7, 0, .388, 0, 0, 0, .04, 0, 1, 1], [1.1, 0, .388, 0, 0, 0, 0, 0, 1, 1],
]);
export function gateWideLight(seconds) {
  const [veil, edge, spill, glow, gain, core, blur, ghost, sun] = wideLightTrack(seconds);
  return { veil, edge, spill, glow, gain, core, blur, ghost, sun, drift: clamp((seconds - .7) / 1.4) };
}
// 放射ブラーの中心 = 進む先の消失点（画面UV）
export const RUSH_TOWARD = Object.freeze([.5, .5 - Math.tan(GATE_WIDE.pitch * RAD) / Math.tan(GATE_WIDE.fov * RAD / 2) / 2]);

// ---- 扉の前を横切る（参考 0158–0221）----
// 左へ等速で横移動しながら、向きも右 3.5 度から左 4 度へ等速で振る（上の梁の傾きと、奥の柱のずれから逆算）。
// 触覚と揃えた1番の光が画面の中央で灯るよう、出だしだけ lag(m) 遅らせて、2番を過ぎるまでに原作の位置へ追いつく
export const GATE_PASS = Object.freeze({ y: 2.38, distance: 5.519, pitch: 12.79, fov: 54.82, from: 6.42, speed: 2.022, turnFrom: -3.49, turnSpeed: 1.19, lag: .16 });
export function gatePassCamera(seconds) {
  const { from, speed, turnFrom, turnSpeed, lag } = GATE_PASS;
  const time = Math.max(0, Math.min(GATE_PASS_TIMING.settle + GATE_PASS_TIMING.pan, seconds)), late = Math.max(0, 1 - time / 2.4);
  return aim(from - speed * time + lag * late * late, GATE_PASS.y, RACE_LAYOUT.gateZ + GATE_PASS.distance, turnFrom + turnSpeed * time, GATE_PASS.pitch, GATE_PASS.fov);
}
// ---- 発走灯の寄り（参考 0222–0236）----
// 看板の右端の真下に下がる灯を、右下から見上げる。カメラは止まったままで、画角だけがゆっくり狭まる
export function lampCamera(seconds) {
  const focal = 2109 * (1 + .0235 * (seconds - .4));
  return aim(4.6625, RACE_LAYOUT.gateLift + 2.8043, RACE_LAYOUT.gateZ + 1.6898, 11.23, 19.12, Math.atan(640 / focal) * 2 / RAD);
}

// ---- 虹ゲートの寄り → 発走（参考 0237–0253）----
// 寄り・発走・引き・駆け込みを、1台のカメラの切れ目のない動きでつなぐ。時刻は扉が開く瞬間（0243）が0。
//   寄り   : 扉・柱の位置から逆算した視点。ゲートの9m手前から望遠で捉え、わずかに寄る（0237–0242）
//   発走   : 扉を破って画面いっぱいに迫り、カメラは飛び退いてゲートが遠ざかる（0243–0248）
//   引き   : 芝と並木を背に宙を駆ける（0249）
//   駆け込み: カメラが左へ回り込み、背景が右へ流れて、レンズへ飛び込んでくる（0250–0252）
// 年賀状は常にカメラへ正対させる（背景だけが回るので「振り向き」には見えない）
export const LAUNCH_AFTER = framesToSeconds(REFERENCE_FRAMES.goldGate, REFERENCE_FRAMES.launch);
const launchCamera = track([
  // 秒, 年賀状までの距離, 画面中央から年賀状までの横のずれ, 地面からの高さ, 向き, 仰角, 画角
  [-.6, 9.593, .046, 2.159, 2.7, -4.47, 20],
  [-.3, 9.56, .046, 2.159, 2.7, -4.47, 20],
  [-.1, 9.44, .046, 2.159, 2.7, -4.5, 20],
  [0, 9.36, .046, 2.159, 2.7, -4.52, 20],
  [.1, 8.3, .03, 2.12, 2.7, -4.3, 20],
  [.2, 6.2, 0, 2, 2.65, -3.7, 20.5],
  [.3, 5.3, -.02, 1.85, 2.6, -2.6, 23],
  [.4, 5.8, -.04, 1.7, 2.5, -1.4, 26],
  [.5, 6.9, -.055, 1.58, 2.4, -.4, 28.6],
  [.6, 7.5, -.06, 1.5, 3.2, .2, 30],
  [.7, 7, -.05, 1.46, 7, .6, 30],
  [.8, 5.2, -.02, 1.44, 18, 1.6, 30.5],
  [.9, 4, .07, 1.4, 31, 3.4, 32],
  [1, 3.3, .1, 1.33, 39, 5, 34],
  [1.1, 2.4, .05, 1.29, 43, 6, 35],
  [1.26, 1.95, 0, 1.28, 45, 6.4, 35],
]);
const launchCard = track([
  // 秒, 手前の柱の面からの距離, 中心の高さ, 左右の傾き, 前への傾き, しなり
  [-.6, -.7, 2.166, 0, 0, 0],
  [-.22, -.7, 2.166, 0, 0, 0],
  [-.05, -.86, 2.1, -.03, -.14, .06],
  [0, -.7, 2.12, 0, -.06, 0],
  [.1, 1, 2.1, .03, .22, -.22],
  [.2, 6.9, 1.95, .06, .26, -.34],
  // 引いた画では、一度低く沈んでから、もう一歩大きく弾む
  [.3, 15.6, 1.62, -.05, .2, -.34],
  [.4, 25.1, 1.36, -.06, .1, -.3],
  [.5, 37, 1.26, .01, .06, -.24],
  [.6, 52.5, 1.44, .07, .14, -.26],
  [.7, 65, 1.58, .05, .18, -.27],
  [.8, 75, 1.5, -.04, .13, -.2],
  [.9, 82, 1.46, -.04, .08, -.16],
  [1, 87, 1.48, .02, .05, -.1],
  [1.1, 90, 1.5, .02, .03, -.06],
  [1.26, 92, 1.5, 0, .02, -.04],
]);
// 扉の開き（1 = 90度）。一気に開いて、当たって小さく跳ね返る
const launchDoor = track([[0, 0], [.03, .42], [.06, .74], [.1, .93], [.15, 1.03], [.22, .985], [.3, 1]]);
const launchLight = track([
  // 秒, 日向と日陰の境目(1 = 全部が影, -1 = 全部が日向), 影の色(linear), 流れるブラー, 空の眩しさ, 芝の落ち着き, 紙吹雪の量
  [0, 1.1, .008, .008, .008, 0, 1, 0, 0],
  [.04, 1.1, .008, .008, .009, .05, .96, .04, 0],
  [.12, 1.1, .03, .028, .046, .045, .8, .2, 0],
  [.18, .7, .1, .082, .13, .05, .6, .4, 0],
  [.26, -.1, .2, .16, .23, .06, .34, .7, 0],
  [.34, -.8, .36, .3, .39, .06, .14, .9, .1],
  [.46, -.7, .4, .34, .43, .05, 0, 1, .7],
  [.56, -.6, .42, .36, .45, .006, 0, 1, 1],
  [.66, -.62, .42, .36, .45, .003, 0, 1, 1],
  [.76, -.7, .42, .36, .45, .03, 0, 1, 1],
  [.88, -.8, .42, .36, .45, .024, 0, 1, 1],
  [1, -1.1, .42, .36, .45, 0, 0, 1, 1],
]);
// seconds: 0237 からの秒数 / doorX: 虹の扉のある房の中心
export function launchShot(seconds, doorX = gateX(10)) {
  const time = seconds - LAUNCH_AFTER, { gateZ } = RACE_LAYOUT;
  const [away, aside, height, yaw, pitch, fov] = launchCamera(time);
  const [z, y, lean, nod, bend] = launchCard(time);
  const [sun, r, g, b, blur, dazzle, turf, confetti] = launchLight(time);
  const card = { x: doorX - .03, y, z: gateZ + z, turn: yaw * RAD, lean, nod, bend };
  const sin = Math.sin(yaw * RAD), cos = Math.cos(yaw * RAD);
  const camera = aim(card.x + sin * away - cos * aside, height, card.z + cos * away + sin * aside, yaw, pitch, fov);
  // 流れるブラーの中心は、ゲートの奥の消失点。振り向くと画面の外へ出るので、そのまま横の流れになる
  const half = Math.tan(fov * RAD / 2);
  const toward = [.5 + Math.tan(yaw * RAD) / half * 8 / 9, .5 - Math.tan(pitch * RAD) / half / 2];
  // ゲートがどれだけ遠ざかったか（0 = 扉の寄り, 1 = 引きの画）
  const far = clamp((time - .22) / .3);
  return { camera, card, far, door: launchDoor(time)[0], sun, shade: [r, g, b], blur, toward, dazzle, turf, confetti };
}

// ---- 年賀状の登場（参考 0929–0932）----
// 白が明けると芝の上に跳んでいて、カメラが左へ回り込みながら寄り、スタンドを背に止まる。
// 低い所から見上げる年賀状は、面をカメラへまっすぐ向けて止まる。その位置と大きさは、
// 確定画面の年賀状（result-layout.js の CARD_BOX）と重なる
const entranceCamera = track([
  // 秒, 年賀状までの距離, 横のずれ, 地面からの高さ, 向き, 仰角, 画角
  [0, 7.3, .06, 1.42, 2.6, 3.4, 30], [.08, 6.6, .05, 1.36, 4.6, 3.8, 30.4], [.16, 5.1, .02, 1.16, 16, 6, 32],
  [.24, 3.86, 0, .86, 32, 10.2, 34.4], [.32, 3.36, 0, .66, 41, 12.3, 35], [.4, 3.303, 0, .62, 42.5, 12.5, 35],
]);
const entranceCard = track([
  // 秒, 手前の柱の面からの距離, 中心の高さ, 左右の傾き, 前への傾き, しなり, 流れるブラー, 画面全体の白み
  [0, 62, 1.99, -.15, .12, -.24, 0, 1], [.05, 65, 1.99, -.13, .12, -.22, .004, .12], [.1, 69, 1.97, -.08, .11, -.2, .02, 0],
  [.18, 77, 1.88, .06, .14, -.12, .06, 0], [.26, 85, 1.73, .05, .19, -.05, .045, 0], [.33, 89.4, 1.615, -.012, .216, 0, .01, 0], [.4, 90, 1.6, 0, .218, 0, 0, 0],
]);
export function entranceShot(seconds, doorX = gateX(10)) {
  const { gateZ } = RACE_LAYOUT, [away, aside, height, yaw, pitch, fov] = entranceCamera(seconds);
  const [z, y, lean, nod, bend, blur, white] = entranceCard(seconds);
  const sin = Math.sin(yaw * RAD), cos = Math.cos(yaw * RAD), half = Math.tan(fov * RAD / 2);
  const card = { x: doorX, y, z: gateZ + z, turn: yaw * RAD, lean, nod, bend };
  return {
    card, blur, white,
    camera: aim(card.x + sin * away - cos * aside, height, card.z + cos * away + sin * aside, yaw, pitch, fov),
    toward: [.5 + Math.tan(yaw * RAD) / half * 8 / 9, .5 - Math.tan(pitch * RAD) / half / 2],
  };
}

// 房ごとに正体が明かされる時刻（1番→10番）。触覚の打点（docs/gacha.ahap）と揃っているので、変えるときは一緒に直す
const FIRST_REVEAL = .2, SECOND_REVEAL = .7926857, REVEAL_STEP = .6432727;
export const GATE_REVEAL_SECONDS = Object.freeze(Array.from({ length: 10 }, (_, i) => (i ? SECOND_REVEAL + REVEAL_STEP * (i - 1) : FIRST_REVEAL)));
// 明かされてからの秒数 → 扉の形の光(glow)と、まわりに散る玉ぼけ(spark)。どちらも 1 がいちばん強い（虹だけは、さらに白く焼ける）。
// 原作の銀8枚・金3枚の明るさを測った値: 銀は .15 秒ほど白く、.3 秒で消える。金は真っ白に焼けた後、レモン色の膜が .6 秒まで残る。
// 虹は白い柱が続いてから色の粒に砕ける（0590–0597）
const FLASH = {
  silver: track([[0, .66, .6], [.055, .92, .95], [.085, 1, 1], [.11, .84, 1], [.165, .6, 1], [.19, .32, 1], [.21, .1, .95], [.265, 0, .5], [.29, 0, .15], [.38, 0, 0]]),
  gold: track([[0, .6, .5], [.04, .98, .8], [.07, .98, 1], [.11, .86, 1], [.155, .72, 1], [.2, .45, 1], [.24, .28, .85], [.3, .22, .45], [.42, .25, .16], [.5, .23, .08], [.6, .12, 0], [.7, .02, 0], [.76, 0, 0]]),
  rainbow: track([[0, .9, .1], [.03, 1.3, .1], [.17, 1.3, .3], [.24, .62, 1], [.34, .26, 1], [.46, .1, .8], [.66, .03, .36], [.95, 0, 0]]),
};
const FLASH_END = 1;
export function gateFlash(age, kind = 'silver') {
  if (!(age >= 0 && age < FLASH_END)) return { glow: 0, spark: 0 };
  const [glow, spark] = FLASH[kind](age);
  return { glow, spark };
}

// 通過済みの房はすべて色を確定する。描画が飛んだときは直近の1房だけを
// 光らせて打点を合わせ、8fpsの1フレームより古い合図は持ち越さない。
export function sampleGatePass(previous, seconds) {
  let revealed = 0;
  while (revealed < GATE_REVEAL_SECONDS.length && GATE_REVEAL_SECONDS[revealed] <= seconds) revealed++;
  const time = GATE_REVEAL_SECONDS[revealed - 1];
  const impact = revealed && previous < time && seconds - time <= 1 / 8 ? revealed : 0;
  const flashOf = (n, kind) => gateFlash(seconds - GATE_REVEAL_SECONDS[n - 1], kind);
  return { revealed, impact, flashOf, amountOf: (n) => flashOf(n).glow };
}
