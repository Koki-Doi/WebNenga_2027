// ★3の名前の帯（参考 0903–0926）の時刻から決まる動き。THREE には依存しない純粋な関数。
// 時刻は、閃光とともに帯が走り出す瞬間（0903 = 触覚 reveal の打点）が 0
import { track } from './keyframes.js';

// 星が着地する時刻。触覚の打点（docs/gacha.ahap）と揃っているので、変えるときは一緒に直す
export const STAR_LAND = Object.freeze([.42, .59, .76]);
// 登場してから閃光までの長さ（0929–0932 の 4コマ）
export const ENTRANCE_SECONDS = .4;
// 確定画面での年賀状の範囲（画面の px）。名前の帯に隠れない高さに収める
export const CARD_BOX = Object.freeze({ cx: 294, top: 60, bottom: 934, fov: 30 });

// 秒, 帯の開き具合（左端・右端）, 白く灼けた度合い, 水色の下地の強さ
const band = track([[0, .1, -.12, .25, 1], [.05, .16, .02, .4, 1], [.1, .31, .16, .55, 1], [.2, .56, .42, .62, .75], [.26, .9, .82, .6, .3], [.3, 1, 1, .52, .05], [.4, 1, 1, .3, 0], [.5, 1, 1, .06, 0], [.6, 1, 1, 0, 0]]);
// 秒, 名前の濃さ, 大きさ, 白さ, 縁の光の強さ
const name = track([[.04, 0, .8, 1, 0], [.09, .85, .87, 1, 1], [.15, 1, 1.12, 1, 1], [.2, 1, 1.23, .9, 1], [.26, 1, 1.06, .4, 1], [.3, 1, 1, .1, 1], [.4, 1, 1, 0, 1]]);
// 秒, 二つ名の濃さ, 大きさ, 上へのずれ
const epithet = track([[.05, 0, 2.7, -58], [.09, .85, 2.3, -46], [.13, .95, 1.6, -22], [.18, 1, 1.04, -2], [.24, 1, 1, 0]]);
// 秒, NEW! の濃さ, 大きさ, 白さ
const fresh = track([[0, .55, 1.12, 1], [.05, .85, 1.05, .9], [.12, 1, 1, .35], [.2, 1, 1, 0]]);
// 秒, 画面全体の白み, 左上からの日差し
const flash = track([[-.06, 0, 0], [0, .62, 1], [.1, .46, .95], [.2, .24, .7], [.3, .06, .5], [.42, 0, .4], [1.2, 0, .34]]);
// 秒, 光の輪の濃さ, 半径
const ring = track([[.05, 0, 40], [.1, 1, 78], [.2, .85, 136], [.28, .3, 168], [.36, 0, 186]]);
// 着地の前後（秒）, 濃さ, 大きさ, 白さ, 着地点からの横・縦のずれ, 暗さ
const star = track([[-.24, 0, 1.7, 0, -232, 44, .5], [-.17, .22, 2, 0, -176, 34, .55], [-.09, .8, 2.45, 0, -88, 17, .72], [-.04, 1, 2, .35, -34, 7, .9], [0, 1, 1.32, .92, 0, 0, 1],
  [.05, 1, .82, .95, 0, 0, 1], [.12, 1, .94, .5, 0, 0, 1], [.2, 1, 1.03, .08, 0, 0, 1], [.27, 1, 1, 0, 0, 0, 1]]);
// 着地の後に広がって消える残像
const echo = track([[.02, 0, 1], [.06, .5, 1.5], [.14, .26, 2], [.24, 0, 2.3]]);
// 秒, おまけの濃さ, 大きさ, 白さ, 暗さ
const items = track([[.94, 0, 2.7, 0, .6], [1, .6, 2.3, 0, .62], [1.06, 1, 1.4, .5, 1], [1.12, 1, .96, .6, 1], [1.2, 1, 1, .1, 1], [1.3, 1, 1, 0, 1]]);
// 登場の終わりから閃光の後まで、年賀状がわずかに寄る
const settle = track([[-.1, .955], [0, .965], [.18, .985], [.6, 1], [.9, 1]]);
// 帯が走り出す瞬間に、先端で光る星
const head = track([[-.02, 0, 430, 20], [.01, .9, 470, 34], [.05, .8, 520, 30], [.1, 0, 610, 16]]);

export function resultShot(seconds, calm = false) {
  if (calm && seconds < 1.3) {          // 動きを減らす設定: 飛び込みも閃光も使わず、静かに現れる
    const shown = resultShot(1.3), alpha = Math.max(0, Math.min(1, seconds / .3));
    return { ...shown, name: [alpha, 1, 0, 1], epithet: [alpha, 1, 0], fresh: [alpha, 1, 0], items: [alpha, 1, 0, 1], bandAlpha: alpha,
      stars: STAR_LAND.map((land) => ({ star: [Math.max(0, Math.min(1, (seconds - land) / .15 + 1)), 1, 0, 0, 0, 1], echo: [0, 1] })), scale: 1 };
  }
  const [white, sun] = flash(seconds);
  return {
    band: band(seconds), bandAlpha: seconds < 0 ? 0 : 1, name: name(seconds), epithet: epithet(seconds), fresh: seconds < 0 ? [0, 1, 0] : fresh(seconds),
    white, sun, ring: ring(seconds), head: head(seconds), items: items(seconds), scale: settle(seconds)[0],
    stars: STAR_LAND.map((land) => ({ star: star(seconds - land), echo: echo(seconds - land) })),
  };
}
