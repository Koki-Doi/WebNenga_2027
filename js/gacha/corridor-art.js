// 廊下の手描きテクスチャ（canvas 2D のみ。THREE には依存しない純粋な描画関数）
// 参考: movie/frames 0082–0106。寸法の単位は m で、原作の画から割り出した実寸に合わせる
import { rng, linear, radial, soften } from './paint-kit.js';
const TAU = Math.PI * 2;

// ---------- 赤い絨毯 ----------
// 1タイル = 幅2.2m × 奥行2.036m。中央に大きな花形（蹄鉄を4つ組んだ輪）、継ぎ目に小花と月桂樹の輪が来る。
export const CARPET = Object.freeze({ width: 2.2, period: 2.036, field: .775, cream: .833, trim: 1.02, half: 1.08 });
export function paintCarpet(g, w, h) {
  const X = w / CARPET.width, Y = h / CARPET.period;
  const random = rng(97);
  const RED = '#ac2b29', GOLD = '#dd7630', DEEP = '#b04a28';
  g.fillStyle = RED; g.fillRect(0, 0, w, h);
  // 織り目
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = random() < .5 ? 'rgba(255,190,150,.05)' : 'rgba(70,0,0,.05)';
    g.fillRect(random() * w, random() * h, 2 + random() * 3, 1);
  }
  const at = (cx, cy, draw) => {
    g.save(); g.translate(w / 2 + cx * X, h / 2 + cy * Y); g.scale(X, Y); draw(); g.restore();
  };
  // 付け根が細く先の丸い、肉厚の葉。angle は葉先の向き（0=上、時計回り）
  const leaf = (x, y, angle, length, width, color = GOLD) => {
    g.save(); g.translate(x, y); g.rotate(angle);
    g.fillStyle = color; g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(-width * .7, -length * .3, -width * .62, -length * .82, 0, -length);
    g.bezierCurveTo(width * .62, -length * .82, width * .7, -length * .3, 0, 0);
    g.fill(); g.restore();
  };
  const quadrants = (draw) => {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { g.save(); g.scale(sx, sy); draw(); g.restore(); }
  };
  const DOWN = Math.PI, OUT = Math.PI / 2;

  // 大きな花形。蹄鉄を寝かせた輪を四隅に、麦穂を上下左右に伸ばす
  const medallion = () => {
    g.lineCap = 'butt'; g.lineJoin = 'round';
    quadrants(() => {
      const loop = new Path2D('M .036 .158 C .072 .158 .092 .182 .106 .23 C .124 .30 .128 .392 .196 .398 C .27 .402 .308 .338 .306 .268 C .304 .198 .27 .15 .226 .128 C .176 .104 .132 .098 .128 .016');
      g.strokeStyle = GOLD; g.lineWidth = .043; g.stroke(loop);
      g.fillStyle = DEEP;
      for (const [x, y] of [[.078, .172], [.11, .245], [.126, .32], [.162, .386], [.225, .393], [.28, .35], [.302, .282], [.288, .2], [.236, .137], [.176, .108], [.138, .06]]) {
        g.beginPath(); g.ellipse(x, y, .0062, .0074, 0, 0, TAU); g.fill();
      }
      // 上下の麦穂: 山形の葉を重ね、先へ行くほど外へ開く
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        leaf(.004 + t * .012, .2 + t * .245, DOWN - (.42 + t * .3), .098 + t * .02, .052 - t * .006);
      }
      leaf(.06, .5, DOWN - .95, .1, .036); leaf(.03, .5, DOWN - .5, .085, .036);
      // 左右の麦穂: 付け根が丸く、外へ扇のように広がる
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        leaf(.15 + t * .17, .004 + t * .012, OUT + .62 - t * .1, .088 + t * .034, .05 - t * .008);
      }
      leaf(.36, .055, OUT + .75, .11, .032); leaf(.335, .09, OUT + 1.05, .085, .03);
      // 外周に散る小葉
      for (const [x, y, angle, length] of [[.43, .175, 2.2, .07], [.415, .285, 2.75, .062], [.375, .36, 2.5, .06], [.345, .455, 2.0, .06],
        [.27, .468, 2.7, .055], [.2, .468, 3.3, .05], [.49, .24, 2.9, .042], [.35, .53, 2.4, .045]]) leaf(x, y, angle, length, .038);
      // 中央の飾り
      for (const [x, y, angle, length] of [[.03, .02, DOWN - .16, .135], [.062, .012, DOWN - .3, .13], [.064, .05, DOWN - .7, .1], [.05, .012, OUT + .5, .078], [.05, .004, OUT + .12, .07]]) leaf(x, y, angle, length, .036);
    });
    for (const s of [-1, 1]) {
      // 左右の先の百合形と、上下の芯
      leaf(s * .44, 0, s * OUT, .14, .03);
      leaf(s * .47, .006, s * (OUT + .55), .09, .026); leaf(s * .47, -.006, s * (OUT - .55), .09, .026);
      g.strokeStyle = GOLD; g.lineWidth = .013;
      g.beginPath(); g.ellipse(0, s * .042, .03, .034, 0, 0, TAU); g.stroke();
      leaf(0, s * .1, s > 0 ? DOWN : 0, .09, .03);
    }
    g.fillStyle = GOLD;
    for (const y of [-.042, 0, .042]) { g.beginPath(); g.ellipse(0, y, .0095, .011, 0, 0, TAU); g.fill(); }
  };

  // 継ぎ目の小花と、両脇で向き合う月桂樹の枝
  const wreath = () => {
    for (let i = 0; i < 8; i++) leaf(0, 0, i / 8 * TAU, i % 2 ? .088 : .1, .07);
    g.fillStyle = DEEP;
    for (let i = 0; i < 8; i++) { g.save(); g.rotate((i + .5) / 8 * TAU); g.beginPath(); g.ellipse(0, -.048, .006, .024, 0, 0, TAU); g.fill(); g.restore(); }
    g.beginPath(); g.ellipse(0, 0, .02, .02, 0, 0, TAU); g.fill();
    for (const s of [-1, 1]) {
      leaf(s * .08, 0, s * OUT, .1, .02);
      for (const [y, length] of [[.115, .07], [.185, .062], [.255, .07], [.33, .075]]) {
        // 逆さの心臓形を鎖のようにつなぐ
        leaf(0, s * y, s > 0 ? DOWN : 0, length, .05);
      }
      // 枝: 外側の葉と内側の葉を軸に沿って重ねる
      const spine = (t) => [s * (.585 - .165 * Math.abs(t) ** 2.4), .47 * t];
      for (let i = 0; i < 19; i++) {
        const t = -1 + i / 9, dir = t < 0 ? -1 : 1;
        const [x, y] = spine(t), [nx, ny] = spine(t + .02 * dir);
        const along = Math.atan2(nx - x, -(ny - y));
        const size = .088 * (1 - .25 * Math.abs(t));
        leaf(x, y, along + .52, size, .036); leaf(x, y, along - .52, size, .036);
      }
      // 枝の外側の冠
      for (const a of [-.95, -.35, .35, .95]) leaf(s * .6, a * .03, s * OUT + a, .1, .034);
      leaf(s * .69, 0, s * OUT, .05, .03);
    }
  };
  at(0, 0, medallion);
  for (const y of [-CARPET.period / 2, CARPET.period / 2]) at(0, y, wreath);

  // 縁: 橙の細帯 → 生成りの帯 → 橙の細帯
  for (const s of [-1, 1]) {
    const band = (from, to, fill) => {
      const a = w / 2 + s * from * X, b = w / 2 + s * to * X;
      g.fillStyle = fill; g.fillRect(Math.min(a, b), 0, Math.abs(b - a) + .5, h);
    };
    band(CARPET.field, CARPET.cream, '#de6f35'); band(.79, .803, '#9c2822');
    band(CARPET.cream, CARPET.trim, '#d9c6a6');
    for (let i = 0; i < 260; i++) {
      const x = w / 2 + s * (CARPET.cream + .012 + random() * (CARPET.trim - CARPET.cream - .024)) * X;
      g.save(); g.translate(x, random() * h); g.rotate(random() * TAU);
      g.fillStyle = random() < .6 ? 'rgba(138,122,88,.42)' : 'rgba(255,250,232,.5)';
      g.beginPath(); g.ellipse(0, 0, 3 + random() * 7, 1.6 + random() * 2, 0, 0, TAU); g.fill(); g.restore();
    }
    band(CARPET.trim, CARPET.half, '#d86631'); band(1.036, 1.05, '#8f2620');
    band(CARPET.half, 1.12, '#4a2a22');
  }
}

// ---------- 赤褐色の扉 ----------
// 横 = 合わせ目からの距離(0–1.05m) / 縦 = 2.4m。side: 右扉 1、左扉 -1（配置だけを反転し、光の向きは揃える）
export const DOOR = Object.freeze({
  half: 1.05, height: 2.4, thick: .07,
  handleX: .141, handleY: [.705, 1.557],
  recess: Object.freeze([Object.freeze([.284, .448]), Object.freeze([.59, .943])]), recessY: Object.freeze([.163, 2.245]),
});
export function paintDoorLeaf(g, w, h, side = 1) {
  const S = w / DOOR.half, V = h / DOOR.height;
  const random = rng(side > 0 ? 5 : 6);
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#6a251f'], [.12, '#66211c'], [.3, '#671f1b'], [.6, '#531d1b'], [1, '#431c18']]);
  g.fillRect(0, 0, w, h);
  // 木目
  for (let i = 0; i < 260; i++) {
    const x = random() * w, tone = random() < .55;
    g.strokeStyle = tone ? `rgba(30,6,6,${.05 + random() * .09})` : `rgba(190,80,66,${.03 + random() * .06})`;
    g.lineWidth = 1 + random() * 1.4;
    g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 5 * random(), h * .3, x - 5 * random(), h * .7, x + 2, h); g.stroke();
  }
  for (const [near, far] of DOOR.recess) {
    const x0 = (side > 0 ? near : DOOR.half - far) * S, x1 = (side > 0 ? far : DOOR.half - near) * S;
    const y0 = (DOOR.height - DOOR.recessY[1]) * V, y1 = (DOOR.height - DOOR.recessY[0]) * V;
    const width = x1 - x0, height = y1 - y0;
    // 面取りの明るい縁
    g.strokeStyle = 'rgba(158,72,60,.62)'; g.lineWidth = 7; g.strokeRect(x0 - 3.5, y0 - 3.5, width + 7, height + 7);
    g.strokeStyle = 'rgba(52,12,12,.55)'; g.lineWidth = 2; g.strokeRect(x0 - 8, y0 - 8, width + 16, height + 16);
    // 溝（左と上が深い影）
    g.fillStyle = linear(g, 0, y0, 0, y1, [[0, '#3a0e0c'], [.2, '#43100e'], [1, '#2c100e']]); g.fillRect(x0, y0, width, height);
    // 一段浮いた鏡板
    const inL = Math.min(26, width * .24), inR = Math.min(14, width * .13), inT = 34, inB = 20;
    const px = x0 + inL, py = y0 + inT, pw = width - inL - inR, ph = height - inT - inB;
    g.fillStyle = linear(g, 0, py, 0, py + ph, [[0, '#5a1a16'], [.18, '#752520'], [.45, '#681f1c'], [1, '#481a18']]);
    g.fillRect(px, py, pw, ph);
    g.fillStyle = linear(g, px, 0, px + pw, 0, [[0, 'rgba(24,4,4,.42)'], [.3, 'rgba(24,4,4,0)'], [1, 'rgba(255,150,120,.1)']]);
    g.fillRect(px, py, pw, ph);
    g.fillStyle = 'rgba(150,66,54,.5)'; g.fillRect(x1 - 5, y0 + 8, 5, height - 8); g.fillRect(x0 + 6, y1 - 6, width - 6, 6);
  }
  // 合わせ目の際の細い影
  const seam = side > 0 ? 0 : w - 5;
  g.fillStyle = 'rgba(24,6,6,.7)'; g.fillRect(seam, 0, 5, h);
  g.fillStyle = linear(g, 0, h * .93, 0, h, [[0, 'rgba(20,6,4,0)'], [1, 'rgba(20,6,4,.5)']]); g.fillRect(0, h * .93, w, h * .07);
}

// ---------- 扉の上の壁（ダウンライトが描く釣鐘形の光） ----------
export const LIGHT_PITCH = .428, DOOR_HEADER = Object.freeze({ width: 2.216, height: .466 });
export function paintDoorHeader(g, w, h) {
  const { width, height } = DOOR_HEADER, X = w / width, Y = h / height;
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#7d472a'], [.5, '#80482b'], [1, '#6b3a24']]); g.fillRect(0, 0, w, h);
  const count = Math.ceil(width / LIGHT_PITCH / 2);
  soften(g, w, h, .034 * X, (c) => {
    for (let k = -count; k <= count; k++) {
      const cx = w / 2 + k * LIGHT_PITCH * X;
      // 釣鐘形: 上が細く、下へ広がって消える
      for (const [half, alpha, from, to] of [[.142, .5, .34, .015], [.112, .55, .32, .045], [.078, .6, .3, .08]]) {
        const top = h - from * 1.12 * Y, bottom = h - to * Y, mid = bottom - (bottom - top) * .5;
        c.beginPath();
        c.moveTo(cx - half * X, bottom);
        c.bezierCurveTo(cx - half * X, mid, cx - half * .62 * X, top, cx, top);
        c.bezierCurveTo(cx + half * .62 * X, top, cx + half * X, mid, cx + half * X, bottom);
        c.closePath();
        c.fillStyle = linear(c, 0, top, 0, bottom, [[0, `rgba(226,134,66,${alpha * .4})`], [.42, `rgba(236,148,76,${alpha})`], [.68, `rgba(224,128,68,${alpha * .8})`], [1, 'rgba(190,100,56,0)']]);
        c.fill();
      }
    }
  });
}
// 軒裏: 1タイル = 灯り1つぶん
export function paintSoffit(g, w, h) {
  g.fillStyle = '#6a3a28'; g.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h * .56;
  g.save(); g.translate(cx, cy); g.scale(1, h / w * (LIGHT_PITCH / .685));
  g.fillStyle = radial(g, 0, 0, w * .62, [[0, 'rgba(255,176,92,.95)'], [.3, 'rgba(236,132,58,.62)'], [.62, 'rgba(178,90,42,.28)'], [1, 'rgba(120,64,40,0)']]);
  g.fillRect(-w, -w, w * 2, w * 2);
  g.restore();
}

// ---------- 扉の両脇の飾り壁（入れ子の金縁 + 腰壁） ----------
// 横 1.2m × 縦 2.866m（床から軒裏まで）
export const PANEL_WALL = Object.freeze({ width: 1.2, height: 2.866 });
export function paintPanelWall(g, w, h) {
  const S = w / PANEL_WALL.width, V = h / PANEL_WALL.height;
  const y = (m) => h - m * V;
  // 金の框の内側の淡い藤色の壁
  g.fillStyle = '#74452f'; g.fillRect(0, 0, w, h);
  const gold = (x0, y0, x1, y1, t) => {
    // 上と左が明るい金、下と右が陰の金
    g.fillStyle = linear(g, 0, y(y1), 0, y(y0), [[0, '#e8c196'], [.4, '#d79a55'], [1, '#c48a44']]);
    g.fillRect(x0 * S, y(y1), (x1 - x0) * S, t); g.fillRect(x0 * S, y(y0) - t, (x1 - x0) * S, t);
    g.fillRect(x0 * S, y(y1), t, (y1 - y0) * V); g.fillRect(x1 * S - t, y(y1), t, (y1 - y0) * V);
    g.fillStyle = 'rgba(92,48,24,.8)';
    g.fillRect(x0 * S + t, y(y1) + t, (x1 - x0) * S - t * 2, 3); g.fillRect(x0 * S + t, y(y1) + t, 3, (y1 - y0) * V - t * 2);
    g.fillStyle = 'rgba(255,240,206,.75)';
    g.fillRect(x0 * S, y(y1), (x1 - x0) * S, 2); g.fillRect(x0 * S, y(y1), 2, (y1 - y0) * V);
  };
  const face = (x0, y0, x1, y1, top, bottom) => {
    g.fillStyle = linear(g, 0, y(y1), 0, y(y0), [[0, top], [1, bottom]]); g.fillRect(x0 * S, y(y1), (x1 - x0) * S, (y1 - y0) * V);
  };
  face(.186, 1.13, 1.2, 2.67, '#a2715f', '#cf9a63');
  g.fillStyle = radial(g, .7 * S, y(1.85), .75 * S, [[0, 'rgba(230,172,118,.5)'], [1, 'rgba(230,172,118,0)']]); g.fillRect(.186 * S, y(2.67), w, 1.54 * V);
  gold(.186, 1.13, 1.34, 2.67, 11);
  gold(.42, 1.31, 1.11, 2.49, 10);
  face(.6, 1.5, .93, 2.31, '#b98a68', '#d8a56a'); gold(.6, 1.5, .93, 2.31, 9);
  // 上の段状の飾り（柱頭）: 明暗の帯
  const steps = [[2.866, '#8b4a30'], [2.83, '#b4703f'], [2.8, '#8a4b2e'], [2.775, '#d6a06c'], [2.75, '#a05e38'], [2.725, '#744630']];
  steps.forEach(([top, color], i) => {
    const bottom = steps[i + 1]?.[0] ?? 2.69;
    g.fillStyle = color; g.fillRect(0, y(top), w, (top - bottom) * V + 1);
    g.fillStyle = 'rgba(255,232,196,.5)'; g.fillRect(0, y(top), w, 2);
  });
  // 腰の見切り: 金の段
  for (const [top, bottom, color] of [[1.12, 1.095, '#d6a168'], [1.095, 1.065, '#a8662f'], [1.065, 1.035, '#c98e4c'], [1.035, .995, '#8a4d28']]) {
    g.fillStyle = color; g.fillRect(0, y(top), w, (top - bottom) * V + 1);
    g.fillStyle = 'rgba(255,236,196,.6)'; g.fillRect(0, y(top), w, 2);
  }
  // 腰壁
  g.fillStyle = linear(g, 0, y(.995), 0, h, [[0, '#5a3224'], [.12, '#6e3e2c'], [1, '#5a3126']]); g.fillRect(0, y(.995), w, .995 * V);
  for (const [x0, x1] of [[.1, .56], [.64, 1.1]]) woodPanel(g, x0 * S, y(.86), (x1 - x0) * S, .7 * V, '#7a4632', '#6a3a2a');
  g.fillStyle = '#4a261c'; g.fillRect(0, y(.085), w, .085 * V);
}
// 面取りした腰板
function woodPanel(g, x, y, w, h, light, dark) {
  g.fillStyle = 'rgba(30,12,8,.55)'; g.fillRect(x - 5, y - 5, w + 10, h + 10);
  g.fillStyle = 'rgba(176,108,78,.6)'; g.fillRect(x - 5, y + h, w + 10, 5); g.fillRect(x + w, y - 5, 5, h + 10);
  g.fillStyle = linear(g, 0, y, 0, y + h, [[0, light], [1, dark]]); g.fillRect(x, y, w, h);
  g.strokeStyle = 'rgba(40,16,10,.5)'; g.lineWidth = 3; g.strokeRect(x + 9, y + 9, w - 18, h - 18);
  g.strokeStyle = 'rgba(190,124,92,.35)'; g.lineWidth = 2; g.strokeRect(x + 12, y + 12, w - 24, h - 24);
}

// ---------- 側面の壁（1区画 = 柱と柱の間 3.58m） ----------
export const BAY = Object.freeze({ length: 3.58, wallY: Object.freeze([.96, 2.8]) });
// 壁紙: 上は灯りで橙に、下は灰みの生成り。lampAt: 灯りの位置(区画内の割合)
export function paintWallpaper(g, w, h, lampAt = .42) {
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#8a5836'], [.18, '#b0703d'], [.45, '#a97c52'], [.72, '#9f775e'], [1, '#8d6650']]);
  g.fillRect(0, 0, w, h);
  const random = rng(44);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = random() < .5 ? 'rgba(255,220,170,.045)' : 'rgba(80,40,20,.05)';
    g.fillRect(random() * w, random() * h, 1.5, 14 + random() * 40);
  }
  // 壁付け灯のにじみ
  g.save(); g.translate(lampAt * w, h * .42); g.scale(1, h / (w / BAY.length * 1.84));
  const r = w / BAY.length * .95;
  g.fillStyle = radial(g, 0, 0, r, [[0, 'rgba(255,232,150,.72)'], [.35, 'rgba(250,190,104,.36)'], [1, 'rgba(230,150,80,0)']]);
  g.fillRect(-r, -r, r * 2, r * 2); g.restore();
  // 柱の際の陰
  for (const [from, to] of [[0, w * .2], [w, w * .8]]) {
    g.fillStyle = linear(g, from, 0, to, 0, [[0, 'rgba(48,22,14,.66)'], [.4, 'rgba(48,22,14,.3)'], [1, 'rgba(48,22,14,0)']]); g.fillRect(Math.min(from, to), 0, w * .2, h);
  }
}
export function paintWainscot(g, w, h) {
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#4a2a1f'], [.5, '#3f221a'], [1, '#2a1510']]); g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4; i++) woodPanel(g, (i + .12) * w / 4, h * .16, w / 4 * .76, h * .66, '#573124', '#3a1f18');
  g.fillStyle = '#25120d'; g.fillRect(0, h * .92, w, h * .08);
}
// 壁の額装（横1.105m × 縦1.351m）: 外枠 → 灰茶の台紙 → 内枠 → 灯りを映すガラス。
// u=0 が扉側。壁付け灯は u=.68, 高さ .55 にあり、枠は灯りに近い縁と下辺だけが金色に光る
export const FRAMED_PANEL = Object.freeze({ width: 1.105, y: Object.freeze([1.292, 2.643]) });
export function paintFramedPanel(g, w, h) {
  const lampX = w * .68, lampY = h * .42;
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#6d5242'], [.5, '#8a6a52'], [.86, '#6b5a4c'], [1, '#5f5045']]); g.fillRect(0, 0, w, h);
  const ring = (inset, t) => {
    // 上が陰、下が灯りを受けた金、左右は灯りの高さだけ赤橙に照る
    const x0 = inset, y0 = inset, x1 = w - inset, y1 = h - inset;
    const sideTone = linear(g, 0, 0, 0, h, [[0, '#43281e'], [.26, '#6b3f25'], [.42, '#c4703a'], [.6, '#8a5228'], [1, '#5b361f']]);
    g.fillStyle = sideTone; g.fillRect(x0, y0, t, y1 - y0); g.fillRect(x1 - t, y0, t, y1 - y0);
    g.fillStyle = '#4a2d20'; g.fillRect(x0, y0, x1 - x0, t);
    g.fillStyle = linear(g, x0, 0, x1, 0, [[0, '#6b4023'], [.35, '#c98a3e'], [.55, '#f0bf62'], [.8, '#b4722f'], [1, '#6b4023']]); g.fillRect(x0, y1 - t, x1 - x0, t);
    g.fillStyle = 'rgba(28,12,8,.75)';
    g.fillRect(x0 + t * .42, y0 + t * .42, t * .16, y1 - y0 - t * .84); g.fillRect(x1 - t * .58, y0 + t * .42, t * .16, y1 - y0 - t * .84);
    g.fillRect(x0 + t * .42, y0 + t * .42, x1 - x0 - t * .84, t * .16); g.fillRect(x0 + t * .42, y1 - t * .58, x1 - x0 - t * .84, t * .16);
    g.fillStyle = 'rgba(20,8,6,.5)'; g.fillRect(x0 + t, y0 + t, x1 - x0 - t * 2, 5); g.fillRect(x0 + t, y0 + t, 5, y1 - y0 - t * 2);
  };
  ring(0, w * .075);
  const inset = w * .17, t = w * .062, gx = inset + t, gy = inset + t, gw = w - gx * 2, gh = h - gy * 2;
  g.fillStyle = linear(g, 0, gy, 0, gy + gh, [[0, '#8d7a54'], [.2, '#bfb27a'], [.42, '#e3dc97'], [.68, '#b3a071'], [1, '#75604a']]); g.fillRect(gx, gy, gw, gh);
  g.save(); g.beginPath(); g.rect(gx, gy, gw, gh); g.clip();
  g.fillStyle = radial(g, lampX, lampY, w * .62, [[0, 'rgba(255,255,214,1)'], [.3, 'rgba(255,253,176,.86)'], [.62, 'rgba(244,232,140,.3)'], [1, 'rgba(240,220,120,0)']]); g.fillRect(gx, gy, gw, gh);
  g.restore();
  ring(inset, t);
}
// 焦茶の柱（横に巻いて使う）。縦溝は胴(下から77%)だけで、柱頭と座は無地
export function paintColumn(g, w, h) {
  const flutes = 16, top = h * .23;
  g.fillStyle = '#5c3a2f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < flutes; i++) {
    const x = i * w / flutes, cw = w / flutes;
    g.fillStyle = linear(g, x, 0, x + cw, 0, [[0, '#482b22'], [.3, '#5e3c30'], [.6, '#6a4437'], [.85, '#54342a'], [1, '#482b22']]);
    g.fillRect(x, top, cw + 1, h - top);
  }
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, 'rgba(150,92,66,.35)'], [.23, 'rgba(60,30,20,0)'], [.5, 'rgba(0,0,0,0)'], [1, 'rgba(20,8,4,.45)']]); g.fillRect(0, 0, w, h);
}
// 折り上げ天井の光る面: 中央が生成り、縁へ黄→橙
export function paintCeilingGlow(g, w, h) {
  g.fillStyle = '#fef8d6'; g.fillRect(0, 0, w, h);
  const edge = Math.min(w, h) * .3;
  for (const [x0, y0, x1, y1] of [[0, 0, edge, 0], [w, 0, w - edge, 0], [0, 0, 0, edge], [0, h, 0, h - edge]]) {
    g.fillStyle = linear(g, x0, y0, x1, y1, [[0, 'rgba(250,200,110,.95)'], [.35, 'rgba(253,240,146,.75)'], [1, 'rgba(254,246,190,0)']]); g.fillRect(0, 0, w, h);
  }
}
// 絨毯に落ちる灯りだまり（加算で重ねる）。縦1周期 = 折り上げ天井1区画
export function paintFloorPool(g, w, h) {
  g.clearRect(0, 0, w, h);
  for (let y = 0; y < h; y++) {
    const u = y / h, bright = Math.max(0, Math.cos((u - .5) * TAU) * .5 + .5) ** 1.9;
    g.fillStyle = linear(g, 0, 0, w, 0, [[0, `rgba(255,255,255,${bright * .1})`], [.25, `rgba(255,255,255,${bright * .5})`],
      [.5, `rgba(255,255,255,${bright})`], [.75, `rgba(255,255,255,${bright * .5})`], [1, `rgba(255,255,255,${bright * .1})`]]);
    g.fillRect(0, y, w, 1);
  }
}

// ---------- 扉の隙間からあふれる光 ----------
// 柔らかい光の束。中心(0.5, 0.52)から斜め上下へ広がり、輪郭を持たせない（参考0106）
export function paintDoorRays(g, w, h) {
  g.clearRect(0, 0, w, h);
  const random = rng(12), cx = w / 2, cy = h * .52;
  soften(g, w, h, w * .018, (c) => {
    for (let i = 0; i < 34; i++) {
      const side = i % 2 ? 1 : -1, up = random() < .6;
      // 縦の隙間から漏れる光なので、上下へ寄せて束ねる。横へ向かう筋はごく短く弱い
      const lean = i < 26 ? .1 + random() * .52 : .7 + random() * .6;
      const angle = (up ? -Math.PI / 2 : Math.PI / 2) + side * lean * (up ? 1 : -1);
      const strong = i < 26, reach = h * (strong ? .3 + random() * .22 : .14 + random() * .1);
      const spread = .012 + random() * .04, alpha = (strong ? .2 : .1) + random() * .26;
      c.fillStyle = radial(c, cx, cy, reach, [[0, `rgba(255,226,214,${alpha * 1.15})`], [.35, `rgba(255,158,140,${alpha})`], [1, 'rgba(255,96,80,0)']]);
      c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, reach, angle - spread, angle + spread); c.closePath(); c.fill();
    }
  });
}

// 真上の壁の照り返し。中心から外へ消えていく丸い光
export function paintDoorHalo(g, w, h) {
  g.fillStyle = radial(g, w / 2, h / 2, w / 2, [[0, 1], [.3, .62], [.65, .2], [1, 0]].map(([at, alpha]) => [at, `rgba(255,255,255,${alpha})`])); g.fillRect(0, 0, w, h);
}
// 取っ手の丸棒に巻く陰影（u=0 が手前の正面）
export function paintHandle(g, w, h) {
  g.fillStyle = linear(g, 0, 0, w, 0, [[0, '#e6dfcf'], [.07, '#dad3b8'], [.14, '#bcab88'], [.25, '#8d7458'], [.75, '#8d7458'], [.86, '#c7b29a'], [.93, '#f0e8da'], [1, '#e6dfcf']]);
  g.fillRect(0, 0, w, h);
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, 'rgba(190,196,140,.5)'], [.1, 'rgba(190,196,140,0)'], [.8, 'rgba(120,100,60,0)'], [1, 'rgba(120,100,60,.5)']]); g.fillRect(0, 0, w, h);
}
// 開いた扉の間を埋める光の柱。白い芯の両脇が、桃色→黄に波打ちながら消える（参考0107–0108）
export function paintLightColumn(g, w, h) {
  g.clearRect(0, 0, w, h);
  const wave = (side, y, amp) => side * amp * (Math.sin(y * 9.3 + side) * .5 + Math.sin(y * 17.1 + side * 2.4) * .3 + Math.sin(y * 4.1) * .4);
  const layer = (half, amp, blur, color) => soften(g, w, h, blur, (c) => {
    c.fillStyle = color; c.beginPath();
    for (let i = 0; i <= 40; i++) { const y = i / 40; c.lineTo(w * (.5 - half) + w * wave(-1, y, amp), y * h * 1.1 - h * .05); }
    for (let i = 40; i >= 0; i--) { const y = i / 40; c.lineTo(w * (.5 + half) + w * wave(1, y, amp), y * h * 1.1 - h * .05); }
    c.closePath(); c.fill();
  });
  layer(.37, .045, w * .07, 'rgba(255,120,104,.34)');
  layer(.3, .05, w * .05, 'rgba(255,176,156,.5)');
  layer(.24, .045, w * .03, 'rgba(255,238,206,.8)');
  layer(.2, .035, w * .015, 'rgba(255,255,255,1)');
  // 上へ向かうほど黄を帯びる
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, 'rgba(255,214,120,.42)'], [.22, 'rgba(255,226,150,0)']]); g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
}
