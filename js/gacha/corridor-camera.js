// 廊下のカメラ・年賀状・扉の動き（参考 movie/frames 0080–0112、10fps）
// 原作のカメラは、画に写る扉・柱・壁付け灯の位置からフレームごとに割り出した（単位 m、扉の面が z=0）。
// 進行は「0080 からの秒数」1本。カメラ、年賀状、扉、光を同じ時計で決めるので、場面の境目でも途切れない。
import { track } from './keyframes.js';

// 廊下は原寸(m)で組み、年賀状(1.0×1.48)に合わせて 1.6 倍で置く
export const CORRIDOR_SPACE = Object.freeze({ scale: 1.6, doorZ: -13, fov: 40, halfWidth: 1.43 });
export const CORRIDOR_REFERENCE_FRAMES = Object.freeze({ entry: 80, door: 104, open: 106, white: 109, crowd: 112 });
const framesToSeconds = (start, end) => (end - start) / 10;
export const CORRIDOR_TIMING = Object.freeze({
  chase: framesToSeconds(CORRIDOR_REFERENCE_FRAMES.entry, CORRIDOR_REFERENCE_FRAMES.door),
  door: framesToSeconds(CORRIDOR_REFERENCE_FRAMES.door, CORRIDOR_REFERENCE_FRAMES.crowd),
  impact: framesToSeconds(CORRIDOR_REFERENCE_FRAMES.door, CORRIDOR_REFERENCE_FRAMES.open),
});
const frameAt = (seconds) => CORRIDOR_REFERENCE_FRAMES.entry + seconds * 10;
const RAD = Math.PI / 180;

// [フレーム, x, y, z, 向き(右が正,度), 仰角(度)]
// 右の壁の灯りを横目に下がり、歩き出しで床を見下ろし、走りながら腰の高さまで降りて扉を見上げる
const cameraPath = track([
  [80, .02, 1.60, 12.62, 15.9, -3.6], [81, 0, 1.65, 12.34, 13.8, -4.5], [82, -.02, 1.70, 12.02, 11.5, -5.5],
  [84, -.04, 1.70, 11.22, 8.5, -7.8], [86, -.06, 1.69, 10.5, 6.2, -8.6], [88, -.06, 1.69, 9.84, 4.9, -8.2],
  [90, -.04, 1.62, 9.04, 3.9, -6.6], [92, .02, 1.40, 8.28, 2.7, -3.5], [94, .05, 1.18, 7.54, 1.9, -.7],
  [96, -.02, 1.07, 6.83, 1.6, 1.5], [98, -.1, 1.05, 6.14, 1.65, 2.8], [100, -.16, 1.14, 5.55, 1.8, 3.05],
  [102, -.19, 1.22, 4.85, 2.1, 3.2], [104, -.19, 1.28, 4.15, 2.25, 3.5], [105, -.175, 1.305, 3.74, 2.2, 3.65],
  [106, -.16, 1.35, 3.33, 2.1, 3.8], [108, -.14, 1.43, 2.52, 3.5, 4], [110, -.12, 1.5, 1.95, 4, 4.1], [112, -.1, 1.55, 1.7, 4, 4.1],
]);

// 年賀状の画面上の位置: [フレーム, 横(原作の画面幅588pxのうち), カメラからの距離(m), 高さ(m), 左右の傾き, 前後の傾き, しなり]
// 手招きで一礼 → 向き直って跳ねながら走る → 右の取っ手に寄り、後ろへ体重をかけて扉ごと右へ退く
const cardPath = track([
  [80, 268, 2.42, 1.06, .06, -.02, .1], [81.4, 252, 2.72, 1.03, -.05, .16, -.22], [83, 226, 2.95, 1.02, .07, -.05, .16],
  [84.6, 214, 3.1, 1.02, -.04, .15, -.22], [86, 216, 3.22, 1.02, .04, -.02, .1], [88, 242, 3.42, 1.0, -.03, -.08, .16],
  [90, 284, 3.7, .98, -.04, -.12, .2], [92, 318, 4.02, .96, -.02, -.12, .2], [94, 352, 4.38, .96, .02, -.1, .2],
  [96, 386, 4.76, .97, .03, -.08, .18], [98, 424, 5.08, .98, .02, -.04, .12], [100, 450, 4.98, .99, .04, 0, 0],
  [102, 480, 4.5, 1.0, -.03, .02, .04], [103, 500, 4.18, 1.0, -.1, .03, .1], [104, 532, 3.86, 1.0, -.15, .04, .16], [105, 606, 3.4, .99, -.2, .05, .18],
  [106, 712, 2.94, .97, -.25, .05, .18], [107, 850, 2.5, .95, -.3, .05, .16], [108, 1060, 2.1, .93, -.34, .05, .1],
]);
const strideAmount = track([[86.5, 0], [89, 1], [97.5, 1], [100, 0]]);
const STRIDES_PER_SECOND = 2.9;

// 扉: [フレーム, 左の開き(rad), 右の開き(rad), 隙間の光の幅(m), 光条, 真っ白になる量]
const doorPath = track([
  [102.6, 0, 0, 0, 0, 0], [104, 0, .113, 0, 0, 0], [105, .161, .335, .09, .3, 0], [106, .359, .485, .31, .85, 0],
  [107, .52, .62, .7, 1, 0], [108, .74, .84, 1.5, .9, .06], [109, .92, 1, 3.4, .4, 1], [110, 1.05, 1.1, 5, 0, 1],
]);
// 扉へ近づくにつれ、頭上の灯りに照らされた壁が橙に輝く（参考0098→0104）
const warmth = track([[98, 0], [104, 1]]);

const K = 640 / Math.tan(CORRIDOR_SPACE.fov / 2 * RAD);   // 原作の画面(588×1280)での焦点距離(px)
const world = (x, y, z) => ({ x: x * CORRIDOR_SPACE.scale, y: y * CORRIDOR_SPACE.scale, z: CORRIDOR_SPACE.doorZ + z * CORRIDOR_SPACE.scale });

export function corridorShot(seconds) {
  const frame = frameAt(seconds);
  const [x, y, z, yaw, pitch] = cameraPath(frame);
  const cy = Math.cos(yaw * RAD), sy = Math.sin(yaw * RAD), cp = Math.cos(pitch * RAD), sp = Math.sin(pitch * RAD);
  const eye = world(x, y, z), target = world(x + sy * cp * 5, y + sp * 5, z - cy * cp * 5);
  const camera = { px: eye.x, py: eye.y, pz: eye.z, lx: target.x, ly: target.y, lz: target.z, fov: CORRIDOR_SPACE.fov, roll: 0 };

  const [screenX, distance, height, lean, nod, bend] = cardPath(frame);
  const side = (screenX - 294) / K * distance;          // 視線の右手方向へずらす量(m)
  const stride = strideAmount(frame)[0], beat = seconds * STRIDES_PER_SECOND * Math.PI;
  const hop = stride * Math.abs(Math.sin(beat));
  const position = world(x + sy * distance + cy * side, height + hop * .11, z - cy * distance + sy * side);
  const card = {
    ...position, hop,
    lean: lean + stride * Math.sin(beat) * .1,
    nod: nod - stride * Math.cos(beat * 2) * .05,
    bend: bend + stride * Math.cos(beat * 2) * .14,
  };
  const [left, right, beam, rays, white] = doorPath(frame);
  return { camera, card, door: { left, right, beam, rays, white, warm: warmth(frame)[0] } };
}
