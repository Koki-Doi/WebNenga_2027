// 発走灯の寄りで貼る絵（canvas 2D のみ。参考 0226・0232）。座標は原作の画面(588×1280)の px
import { linear, radial, soften } from './paint-kit.js';

// ---------- 灯の面 ----------
// 灯の面: 8段の粒が互い違いに並び、中央がふくらんだ面に沿って段が弓なりになる
export const LAMP_FACE = [96, 440, 500, 812];
const ROWS = [[492, .00098], [525, .0009], [560, .00084], [598, .0008], [635, .00076], [672, .00072], [709, .00068], [749, .00064]];
const COLUMNS = [[165, 195, 228, 265, 304, 343, 383, 418], [153, 177, 211, 246, 285, 324, 364, 403, 436]];
function onFace(g, w, h, draw) {
  const [x0, y0, x1, y1] = LAMP_FACE, k = w / (x1 - x0);
  const place = (c) => { c.scale(k, h / (y1 - y0)); c.translate(-x0, -y0); };
  g.save(); place(g); draw(); g.restore();
  // 面の縁は箱の内側の陰へやわらかく沈む
  g.globalCompositeOperation = 'destination-in';
  soften(g, w, h, 9 * k, (c) => {
    place(c);
    c.beginPath(); c.moveTo(131, 510); c.quadraticCurveTo(320, 436, 540, 490); c.lineTo(560, 880); c.lineTo(119, 880); c.quadraticCurveTo(123, 640, 131, 510); c.fill();
  });
}
export const paintLampOff = (g, w, h) => onFace(g, w, h, () => {
  g.fillStyle = linear(g, 0, 470, 0, 800, [[0, '#2c2427'], [.2, '#3e2a30'], [.38, '#5e3741'], [.56, '#7a4a57'], [.76, '#744751'], [.9, '#5a3435'], [1, '#4c2a2b']]); g.fillRect(90, 430, 420, 400);
  g.fillStyle = linear(g, 110, 0, 250, 0, [[0, 'rgba(44,14,18,.72)'], [1, 'rgba(44,14,18,0)']]); g.fillRect(90, 430, 420, 400);
  g.fillStyle = radial(g, 330, 668, 120, [[0, 'rgba(150,96,112,.36)'], [1, 'rgba(150,96,112,0)']]); g.fillRect(90, 430, 420, 400);
});
export const paintLampOn = (g, w, h) => onFace(g, w, h, () => {
  g.fillStyle = '#ec1123'; g.fillRect(90, 430, 420, 400);
  g.fillStyle = radial(g, 330, 660, 230, [[0, 'rgba(242,76,92,.95)'], [.5, 'rgba(240,58,74,.72)'], [1, 'rgba(236,30,46,0)']]); g.fillRect(90, 430, 420, 400);
  ROWS.forEach(([base, bend], row) => {
    const spread = (row - 3.5) * 1.3;
    for (const column of COLUMNS[row % 2]) {
      // 左の端ほど面が回り込み、粒が詰まって細く見える
      const x = column + (column - 300) / 135 * spread, y = base + bend * (x - 330) ** 2, narrow = Math.min(1, .5 + (x - 140) / 190), near = 1 - Math.min(1, Math.hypot(x - 340, y - 670) / 300);
      g.save(); g.translate(x, y); g.scale(narrow, .82);
      g.fillStyle = radial(g, 0, 0, 17, [[0, `rgba(250,${Math.round(92 + near * 34)},${Math.round(102 + near * 34)},.62)`], [.42, `rgba(248,${Math.round(82 + near * 30)},${Math.round(94 + near * 30)},.4)`], [1, 'rgba(242,66,80,0)']]);
      g.fillRect(-17, -17, 34, 34); g.restore();
    }
  });
});

// ---------- 鋼板 ----------
export const LAMP_PLATE = [-84, 850, 672, 1330];
export function paintLampPlate(g, w, h) {
  const [x0, y0, x1, y1] = LAMP_PLATE;
  g.scale(w / (x1 - x0), h / (y1 - y0)); g.translate(-x0, -y0);
  g.fillStyle = linear(g, 0, 860, 0, 1300, [[0, '#aeacb2'], [.12, '#adadad'], [.4, '#b1b2b2'], [1, '#b6b7b9']]); g.fillRect(x0, y0, 320 - x0, y1 - y0);
  g.fillStyle = linear(g, 0, 860, 0, 1300, [[0, '#a2a5a6'], [.3, '#acafb0'], [.6, '#bec0c1'], [1, '#c4c6c8']]); g.fillRect(320, y0, x1 - 320, y1 - y0);
  g.fillStyle = linear(g, 180, 0, 320, 0, [[0, 'rgba(140,142,142,0)'], [1, 'rgba(140,142,142,.3)']]); g.fillRect(180, y0, 140, y1 - y0);
  g.save(); g.beginPath(); g.rect(x0, y0, 320 - x0, y1 - y0); g.clip();
  g.fillStyle = radial(g, 112, 1140, 190, [[0, 'rgba(236,236,235,.95)'], [.3, 'rgba(230,230,229,.72)'], [.7, 'rgba(212,213,213,.24)'], [1, 'rgba(200,202,202,0)']]); g.fillRect(x0, y0, 420, 480); g.restore();
  g.save(); g.beginPath(); g.rect(320, y0, x1 - 320, y1 - y0); g.clip();
  g.fillStyle = radial(g, 548, 1080, 250, [[0, 'rgba(246,248,250,1)'], [.4, 'rgba(238,241,243,.78)'], [.75, 'rgba(214,219,222,.3)'], [1, 'rgba(200,205,208,0)']]); g.fillRect(320, y0, 360, 480); g.restore();
}
