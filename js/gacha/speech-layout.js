// セリフ画面（参考 0728–0798）の時刻から決まる動き。THREE には依存しない純粋な関数
// 横一文字の閃光 → 光がふくらむ → 文字が焼き付く → ゆっくり漂う → 舞い上がって白く飛ぶ
import { track } from './keyframes.js';

// tap: 自動で進むまでの待ち時間 / exit: 白く飛ぶまで。合わせて 2.6 秒（続く登場の .4 秒とで計 3 秒。触覚の時刻と揃っている）
export const SPEECH_TIMING = Object.freeze({ tap: 2.1, exit: .5 });

// 秒, 閃光の濃さ, 半分の長さ(px), 半分の厚み
const streak = track([[0, 0, 150, 6], [.05, .75, 230, 14], [.1, 1, 268, 24], [.15, 1, 250, 40], [.2, .5, 236, 60], [.28, 0, 230, 66]]);
// 秒, 光の塊の濃さ, 大きさ
const burst = track([[.11, 0, .55], [.16, .8, .9], [.2, 1, 1], [.24, .8, 1.02], [.32, 0, 1.05]]);
// 秒, 泡の濃さ, 半径(px)
const bubble = track([[.12, 0, 120], [.18, .85, 222], [.22, .8, 248], [.3, .34, 267], [.4, .16, 278], [.65, 0, 290]]);
// 秒, 紋章の濃さ, 大きさ
const crest = track([[0, 0, .2], [.06, .7, .24], [.1, .95, .3], [.16, .7, .8], [.2, .42, 1.04], [.3, .09, 1.2], [.5, .03, 1.28], [.8, 0, 1.32]]);
// 秒, 文字の濃さ, 大きさ, 文字を縁取る虹の光
const text = track([[.2, 0, 1.12, 0], [.25, .7, 1.04, .5], [.3, .96, .97, 1], [.4, 1, .925, 1], [.5, 1, .948, 1], [.6, 1, .995, 1], [.75, 1, 1.001, 1],
  [1.4, 1, 1.012, 1], [2.7, 1, 1.032, 1], [6, 1, 1.072, 1]]);
// 秒, 残像の濃さ, 大きさ
const ghost = track([[.2, 0, 1.8], [.26, .36, 2.06], [.31, .27, 2.2], [.42, 0, 2.42]]);
// 光の帯・大きな泡の濃さ
const scenery = track([[.1, 0, 0], [.4, .35, .06], [.7, .7, .3], [1.2, 1, .75], [2, 1, 1]]);
// 舞い上がる量（px）と、白く飛ぶ量。0 が SKIP・時間切れの瞬間、1 で真っ白。白は右下から広がる（濃さ・芯の半径・裾の半径）
const leave = track([
  // 進み, 左右, 上下, 光の筋, 全体の白み, 白の濃さ, 芯, 裾, 文字の光, 文字
  [0, 0, 0, 0, 0, 0, 0, 200, 1, 1], [.13, -6, -15, .25, 0, 0, 0, 200, 1, 1], [.27, -27, -57, .55, 0, 0, 0, 200, 1, 1], [.4, -59, -130, .8, 0, 0, 0, 220, 1, 1],
  [.53, -98, -220, 1, 0, 0, 0, 260, .96, 1], [.66, -140, -314, 1, 0, .1, 40, 340, .84, .97], [.78, -175, -389, .7, .04, .68, 250, 530, .5, .85],
  [.89, -200, -449, .3, .25, 1, 480, 900, .1, .4], [1, -218, -500, 0, 1, 1, 1200, 1500, 0, 0],
]);

// 光り物は画面の中央から弾けるように広がり、すぐに緩んで漂う（0755 の位置を 1 とした割合）
export const spreadAt = (seconds) => 1 + .0145 * (seconds - 2.7) - .439 * Math.exp(-seconds / .405);

// seconds: 画面に入ってからの秒数 / exit: 出ていく進み（0–1）/ calm: 動きを減らす設定
export function speechShot(seconds, exit = 0, calm = false) {
  const [away, lift, threads, white, rise, core, skirt, glowLeft, textLeft] = leave(exit);
  const [ribbons, orbs] = scenery(seconds);
  if (calm) {
    const alpha = Math.min(1, seconds / .3);
    return { calm, veil: 0, streak: [0, 1, 1], burst: [0, 1], bubble: [0, 1], crest: [0, 1], ghost: [0, 1],
      text: [alpha, 1], glow: alpha, spread: 1, time: 0, ribbons: 1, orbs: 1, away: 0, lift: 0, threads: 0, white: exit, rise: [0, 0, 1] };
  }
  const [textAlpha, textScale, glow] = text(seconds);
  return {
    calm, veil: Math.max(0, .34 * (1 - seconds / .12)),
    streak: streak(seconds), burst: burst(seconds), bubble: bubble(seconds), crest: crest(seconds), ghost: ghost(seconds),
    text: [textAlpha * textLeft, textScale], glow: glow * glowLeft,
    spread: spreadAt(seconds), time: seconds, ribbons, orbs, away, lift, threads, white, rise: [rise, core, skirt],
  };
}
