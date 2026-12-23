// 観客席の壁・通路・屋根裏・別棟の絵（canvas 2D のみ。参考 0113–0134）
import { linear } from './paint-kit.js';

// ---------- 奥の壁（柱と4枚窓が交互に並ぶ。1枚 = 柱の中心から次の柱の中心まで） ----------
export const STAND_BAY = 9.4;
export function paintStandWall(g, w, h) {
  const m = w / STAND_BAY;
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#0a1412'], [.3, '#0e2621'], [1, '#0f2c26']]);
  g.fillRect(0, 0, w, h);
  for (const x of [0, w]) {
    g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#0c1f1c'], [.18, '#112b27'], [.5, '#153f37'], [.8, '#13382f'], [1, '#0e2a25']]);
    g.fillRect(x - .82 * m, 0, 1.64 * m, h);
    g.fillStyle = linear(g, x - .82 * m, 0, x + .82 * m, 0, [[0, 'rgba(6,22,19,.55)'], [.16, 'rgba(6,22,19,0)'], [.84, 'rgba(6,22,19,0)'], [1, 'rgba(6,22,19,.55)']]);
    g.fillRect(x - .82 * m, 0, 1.64 * m, h);
  }
  const x0 = 1.42 * m, pane = (w - x0 * 2) / 4, top = h * .06, sash = h * .3;
  g.fillStyle = '#07100f'; g.fillRect(x0 - .24 * m, 0, w - x0 * 2 + .48 * m, sash + h * .025);
  g.fillStyle = '#0a1d1a'; g.fillRect(x0 - .1 * m, sash + h * .025, w - x0 * 2 + .2 * m, h);
  for (let i = 0; i < 4; i++) {
    const x = x0 + i * pane, gap = .1 * m;
    g.fillStyle = linear(g, 0, top, 0, sash, [[0, '#182c2a'], [.55, '#1c3532'], [1, '#23443f']]);
    g.fillRect(x + gap, top, pane - gap * 2, sash - top);
    g.fillStyle = linear(g, 0, sash, 0, h, [[0, '#0c211d'], [.5, '#0f2a25'], [1, '#0d2521']]);
    g.fillRect(x + gap * .6, sash + h * .06, pane - gap * 1.2, h);
  }
  g.fillStyle = '#184039';
  for (let i = 1; i < 4; i++) g.fillRect(x0 + i * pane - .05 * m, sash + h * .06, .1 * m, h);
  g.fillStyle = linear(g, 0, 0, 0, h * .16, [[0, 'rgba(3,12,11,.85)'], [1, 'rgba(3,12,11,0)']]);
  g.fillRect(0, 0, w, h * .16);
}

// ---------- 通路の開口の奥（明るい帯の下に、柱をはさんで5枚ずつの窓） ----------
export const VOMITORY_WIDTH = 18.33;
export function paintVomitory(g, w, h) {
  const m = w / VOMITORY_WIDTH;
  g.fillStyle = '#1d3e36'; g.fillRect(0, 0, w, h);
  const pane = 1.465 * m, top = h * .13, sash = h * .46;
  for (const from of [w / 2 - 1.05 * m - pane * 5, w / 2 + 1.05 * m]) for (let i = 0; i < 5; i++) {
    const x = from + i * pane, gap = .13 * m;
    g.fillStyle = linear(g, 0, top, 0, sash, [[0, '#3f7468'], [.5, '#37776a'], [1, '#2c6457']]);
    g.fillRect(x + gap, top, pane - gap * 2, sash - top);
    g.fillStyle = linear(g, 0, sash, 0, h, [[0, '#22594e'], [.5, '#1f6356'], [1, '#184a40']]);
    g.fillRect(x + gap * 1.3, sash + h * .09, pane - gap * 2.6, h);
  }
  const lit = linear(g, w / 2 - .98 * m, 0, w / 2 + .98 * m, 0, [[0, '#2f5d52'], [.12, '#587a71'], [.3, '#4a6f66'], [.86, '#45695f'], [.94, '#668880'], [1, '#2f5d52']]);
  g.fillStyle = lit; g.fillRect(w / 2 - .98 * m, 0, 1.96 * m, h);
  g.fillStyle = linear(g, 0, 0, 0, h * .3, [[0, 'rgba(8,28,24,.75)'], [1, 'rgba(8,28,24,0)']]);
  g.fillRect(0, 0, w, h * .3);
}

// ---------- 屋根裏（上端 = 奥の梁ぎわ、下端 = 軒先。1枚 = 梁の間隔ひとつぶん） ----------
export function paintStandRoof(g, w, h) {
  const split = h * .5;
  // 奥の半分: 濃い緑の区画。骨組みは buildRafters が立体で引く
  g.fillStyle = linear(g, 0, 0, 0, split, [[0, '#081e19'], [.5, '#0d2b23'], [1, '#12352b']]);
  g.fillRect(0, 0, w, split);
  // 軒側の半分: くすんだ緑灰の折板。継ぎ目は観客席に沿って走る
  g.fillStyle = linear(g, 0, split, 0, h, [[0, '#25382f'], [.35, '#2f423a'], [.8, '#33473e'], [1, '#22342e']]);
  g.fillRect(0, split, w, h - split);
  for (let i = 0; i < 8; i++) {
    const y = split + (h - split) * (i + .6) / 8;
    g.fillStyle = 'rgba(12,24,20,.42)'; g.fillRect(0, y, w, h * .0075);
    g.fillStyle = 'rgba(96,116,98,.24)'; g.fillRect(0, y + h * .0085, w, h * .011);
  }
}

// ---------- 観客席の端に続く別棟（走路側から見える面） ----------
export function paintAnnex(g, w, h) {
  g.fillStyle = '#5d7c96'; g.fillRect(0, 0, w, h);
  for (let floor = 0; floor < 4; floor++) {
    const y = h * (.04 + floor * .245);
    g.fillStyle = linear(g, 0, y, 0, y + h * .15, [[0, '#1d454d'], [1, '#2f6a72']]);
    g.fillRect(0, y, w * .56, h * .15);
    g.fillStyle = linear(g, 0, y, 0, y + h * .15, [[0, '#4b8b95'], [1, '#62a2ab']]);
    g.fillRect(w * .66, y + h * .01, w * .26, h * .13);
    g.fillStyle = 'rgba(40,66,92,.3)'; g.fillRect(0, y + h * .15, w, h * .02);
  }
  g.fillStyle = linear(g, 0, 0, w, 0, [[0, 'rgba(36,60,84,.5)'], [.56, 'rgba(36,60,84,.2)'], [.6, 'rgba(255,255,255,.16)'], [1, 'rgba(255,255,255,.05)']]);
  g.fillRect(0, 0, w, h);
}
