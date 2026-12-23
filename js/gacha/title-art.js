// セリフと★3の名前の帯に載せる文字・星・札を canvas に描く（THREE には依存しない）。
// 座標は原作の画面の px（588×1280）
import { linear, surface, release } from './paint-kit.js';

export const TITLE_FONT = '"M PLUS Rounded 1c"';
const FAMILY = `${TITLE_FONT}, "Hiragino Maru Gothic ProN", "Noto Sans JP", sans-serif`;
const font = (size) => `900 ${size}px ${FAMILY}`;
const ruler = document.createElement('canvas').getContext('2d');
// 1文字ずつの位置を決める（canvas の字間の指定は Safari で使えないため）。at は文字の左端、size に対する割合
function measure(text, spacing = 0) {
  ruler.font = font(100);
  let at = 0;
  const glyphs = [...text].map((ch) => {
    const width = ruler.measureText(ch).width / 100, glyph = { ch, at, width };
    at += width + spacing;
    return glyph;
  });
  return { glyphs, width: Math.max(.01, at - spacing) };
}
// 桃 → 紫 → 青 → 水色 → 緑 → 黄緑。文字を縁取る光は、左から右へこの順に移る
const RAINBOW = [[0, '#f060ee'], [.14, '#e56cf6'], [.27, '#bd8af7'], [.38, '#8fa6fa'], [.49, '#6cc8fa'], [.6, '#64e6f2'], [.7, '#5ffad0'], [.8, '#66ffaa'], [.9, '#86f884'], [1, '#aaf060']];

// draw が描いた形をぼかして、fill の色で置く。ぼかしは影を使う（canvas の filter は Safari で使えない）
function halo(g, density, { blur, times = 1, fill, box: [x0, y0, x1, y1] }, draw) {
  const canvas = surface(Math.ceil((x1 - x0) * density), Math.ceil((y1 - y0) * density));
  const c = canvas.getContext('2d'), away = canvas.width + 200;
  c.scale(density, density); c.translate(-x0 - away / density, -y0);
  c.shadowColor = '#fff'; c.shadowBlur = blur * density; c.shadowOffsetX = away; c.fillStyle = c.strokeStyle = '#fff'; c.lineJoin = 'round';
  for (let i = 0; i < times; i++) draw(c);
  c.shadowColor = 'transparent';
  c.setTransform(density, 0, 0, density, -x0 * density, -y0 * density);
  c.globalCompositeOperation = 'source-in'; c.fillStyle = fill; c.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.drawImage(canvas, x0, y0, canvas.width / density, canvas.height / density);
  release(canvas);
}

// ---------- セリフ ----------
const SPEECH = { cx: 294, cy: 640, size: 35.5, pitch: 1.2, spacing: .1, wide: 510 };
function layoutSpeech(lines) {
  const rows = lines.map((line) => measure(line, SPEECH.spacing)), widest = Math.max(...rows.map((r) => r.width));
  const size = Math.min(SPEECH.size, SPEECH.wide / widest), pitch = size * SPEECH.pitch;
  return { size, half: widest * size / 2, rows: rows.map((row, i) => ({ ...row, x: SPEECH.cx - row.width * size / 2, y: SPEECH.cy + (i - (rows.length - 1) / 2) * pitch })), tall: rows.length * pitch };
}
export function speechBox(lines) {
  const { half, tall } = layoutSpeech(lines), w = Math.ceil(half + 54), h = Math.ceil(tall / 2 + 48);
  return [SPEECH.cx - w, SPEECH.cy - h, SPEECH.cx + w, SPEECH.cy + h];
}
function drawSpeech(g, lines, each) {
  const { rows, size } = layoutSpeech(lines);
  g.font = font(size); g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  for (const row of rows) for (const { ch, at, width } of row.glyphs) {
    const x = row.x + at * size;
    if (ch !== '！') { each(ch, x, row.y); continue; }
    // 感嘆符だけは、右へ傾ける
    g.save(); g.translate(x + width * size / 2, row.y); g.transform(1, 0, -.24, 1, 0, 0); each(ch, -width * size / 2, 0); g.restore();
  }
}
export function paintSpeechGlow(g, density, lines) {
  const { half } = layoutSpeech(lines), box = speechBox(lines);
  const fill = linear(g, SPEECH.cx - half - 8, 0, SPEECH.cx + half + 8, 0, RAINBOW);
  halo(g, density, { blur: 30, times: 1, fill, box }, (c) => { c.lineWidth = 22; drawSpeech(c, lines, (ch, x, y) => c.strokeText(ch, x, y)); });
  halo(g, density, { blur: 15, times: 1, fill, box }, (c) => { c.lineWidth = 13; drawSpeech(c, lines, (ch, x, y) => c.strokeText(ch, x, y)); });
}
export function paintSpeechText(g, density, lines) {
  g.shadowColor = 'rgba(70,50,130,.42)'; g.shadowBlur = 4 * density; g.shadowOffsetY = 1.6 * density;
  g.fillStyle = '#fff';
  drawSpeech(g, lines, (ch, x, y) => g.fillText(ch, x, y));
}
// 閃光の中に浮かぶ紋章（淡い桃色の冠）
export function paintCrest(g) {
  const x = 294, y = 640;
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(255,214,238,.62)';
  for (const [cx, w, h, lean] of [[-72, 40, 104, -.42], [72, 40, 104, .42], [-36, 34, 122, -.2], [36, 34, 122, .2], [0, 32, 132, 0]]) {
    g.save(); g.translate(cx * .72, 34); g.rotate(lean);
    g.beginPath(); g.moveTo(-w * .5, 0); g.bezierCurveTo(-w * 1.15, -h * .5, -w * .7, -h, 0, -h); g.bezierCurveTo(w * .7, -h, w * 1.15, -h * .5, w * .5, 0); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 4; g.stroke(); g.restore();
  }
  g.fillStyle = 'rgba(255,196,230,.8)'; g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(-88, 30); g.quadraticCurveTo(0, 58, 88, 30); g.lineTo(82, 70); g.quadraticCurveTo(0, 98, -82, 70); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.95)';
  for (const px of [-60, -30, 0, 30, 60]) { g.beginPath(); g.ellipse(px, 68 - px * px * .0036, 6, 8, 0, 0, 7); g.fill(); }
  g.beginPath(); g.arc(0, -110, 11, 0, 7); g.fill(); g.fillRect(-3, -140, 6, 26); g.fillRect(-11, -132, 22, 6);
  g.restore();
}

// ---------- 名前の帯に載る文字 ----------
// 帯は左手前から右奥へ延びる。文字も右へ行くほど小さく、少しずつ上がる
const depth = (x) => 1 - .2 * x / 588;
export const TITLE_SHIFT = 38;          // 年賀状の全体が見えるよう、原作より下げる
const NAME = { cx: 294, mid: 1036, slope: -.108, size: 94, wide: 580, lean: .167 };
const EPITHET = { cx: 296, mid: 969, slope: -.126, size: 38, wide: 500, lean: .15 };
export const NAME_BOX = [-62, 880, 650, 1160], EPITHET_BOX = [10, 850, 590, 1040];
// 縦長の書体に見せるために横を詰める。長い名前はさらに詰め、それでも収まらなければ小さくする
function layoutTitle(text, { cx, mid, slope, size, wide, lean }, squeeze) {
  const { glyphs, width } = measure(text, .02);
  let sx = squeeze, em = size;
  const total = () => width * em * sx * depth(cx);
  if (total() > wide) sx = Math.max(squeeze * .74, sx * wide / total());
  if (total() > wide) em *= wide / total();
  let x = cx - total() / 2;
  return glyphs.map(({ ch, width: w }) => {
    const s = em * depth(x), glyph = { ch, matrix: [s * sx, slope * s * sx, -lean * s, s, x, mid + TITLE_SHIFT + slope * x] };
    x += (w + .02) * s * sx;
    return glyph;
  });
}
function drawTitle(g, glyphs, each) {
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  for (const { ch, matrix } of glyphs) { g.save(); g.transform(...matrix); g.scale(.01, .01); g.font = font(100); each(ch); g.restore(); }
}
const nameGlyphs = (name) => layoutTitle(name, NAME, .9);
// 名前を縁取る光。左は紫、中央は青、右は黄緑
export function paintNameGlow(g, density, name) {
  const glyphs = nameGlyphs(name), from = glyphs[0].matrix[4], to = glyphs.at(-1).matrix[4] + 60;
  const fill = linear(g, from, 0, to, 0, [[0, '#a838f0'], [.2, '#8a58f6'], [.4, '#4f86f6'], [.58, '#2fc4f0'], [.72, '#24e6b0'], [.86, '#3cf078'], [1, '#6ef03c']]);
  halo(g, density, { blur: 30, times: 2, fill, box: NAME_BOX }, (c) => drawTitle(c, glyphs, (ch) => { c.lineWidth = 17; c.strokeText(ch, 0, 0); }));
  halo(g, density, { blur: 9, times: 1, fill, box: NAME_BOX }, (c) => drawTitle(c, glyphs, (ch) => { c.lineWidth = 9; c.strokeText(ch, 0, 0); }));
}
export function paintName(g, density, name) {
  const glyphs = nameGlyphs(name);
  // 光の中でも字形が読めるよう、白い字のすぐ外側だけを暗く落とす
  halo(g, density, { blur: 5, fill: 'rgba(24,44,120,.62)', box: NAME_BOX }, (c) => drawTitle(c, glyphs, (ch) => { c.lineWidth = 5; c.strokeText(ch, 0, 0); }));
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  drawTitle(g, glyphs, (ch) => g.fillText(ch, 0, 0));
}
export function paintEpithet(g, density, text) {
  const glyphs = layoutTitle(text, EPITHET, .94);
  g.shadowColor = 'rgba(10,80,70,.35)'; g.shadowBlur = 5 * density; g.shadowOffsetY = 2 * density;
  drawTitle(g, glyphs, (ch) => { g.strokeStyle = '#33b98a'; g.lineWidth = 34; g.strokeText(ch, 0, 0); });
  g.shadowColor = 'transparent';
  drawTitle(g, glyphs, (ch) => { g.fillStyle = '#fff'; g.fillText(ch, 0, 0); });
}

// ---------- 札・星・おまけ ----------
export const NEW_BOX = [-66, 850, 190, 1000];
export function paintNew(g, density) {
  const dy = TITLE_SHIFT, x0 = -34;
  g.save(); g.translate(x0, dy); g.scale(1.06, 1.06); g.translate(0, -52);
  g.shadowColor = 'rgba(120,10,60,.45)'; g.shadowBlur = 6 * density; g.shadowOffsetY = 3 * density;
  g.beginPath(); g.moveTo(-6, 872); g.lineTo(196, 841); g.lineTo(192, 872); g.lineTo(96, 902); g.lineTo(52, 936); g.lineTo(37, 914); g.closePath();
  g.fillStyle = linear(g, 0, 850, 190, 900, [[0, '#e02a68'], [.5, '#ee3f80'], [1, '#f2558f']]); g.fill();
  g.shadowColor = 'transparent';
  g.lineJoin = 'round'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  let x = 22;
  for (const [ch, size, y] of [['N', 84, 910], ['E', 50, 901], ['W', 50, 895], ['!', 58, 888]]) {
    g.font = font(size);
    const w = g.measureText(ch).width;
    g.save(); g.transform(.92, -.112, -.16, 1, x, y);
    g.strokeStyle = '#d81c60'; g.lineWidth = 11; g.strokeText(ch, 0, 0);
    g.fillStyle = linear(g, 0, -size * .74, 0, 0, [[0, '#ffffff'], [.55, '#fff6fa'], [1, '#ffd6e6']]); g.fillText(ch, 0, 0);
    g.restore();
    x += w * .92;
  }
  g.restore();
}
export const STAR_AT = [[413, 1091], [499, 1078], [585, 1066]].map(([x, y]) => [x, y + TITLE_SHIFT]);
export const STAR_BOX = [-58, -58, 58, 58];      // 中心を原点に描く
export function paintStar(g, density) {
  const R = 38, r = 18.5;
  const at = (i) => { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r : R; return [Math.cos(a) * k, Math.sin(a) * k]; };
  const outline = () => { g.beginPath(); for (let i = 0; i < 10; i++) g.lineTo(...at(i)); g.closePath(); };
  g.save(); g.transform(1, -.14, .02, 1, 0, 2);
  g.lineJoin = 'round';
  g.shadowColor = 'rgba(40,20,0,.5)'; g.shadowBlur = 7 * density; g.shadowOffsetY = 2 * density;
  outline(); g.strokeStyle = '#fff'; g.lineWidth = 14; g.stroke();
  g.shadowColor = 'transparent';
  outline(); g.strokeStyle = '#5d4517'; g.lineWidth = 8; g.stroke();
  // 稜線で10枚の面に分かれた、金属の星
  const tone = ['#ecb92a', '#fbd348', '#d29a18', '#d49c1a', '#e4b028', '#ffe062', '#e8b52e', '#fbd044', '#d0970f', '#ffe46c'];
  for (let i = 0; i < 10; i++) {
    g.beginPath(); g.moveTo(0, 0); g.lineTo(...at(i)); g.lineTo(...at((i + 1) % 10)); g.closePath();
    g.fillStyle = tone[i]; g.fill(); g.strokeStyle = tone[i]; g.lineWidth = .6; g.stroke();
  }
  g.strokeStyle = 'rgba(255,240,170,.55)'; g.lineWidth = 1.2;
  for (let i = 0; i < 10; i += 2) { g.beginPath(); g.moveTo(0, 0); g.lineTo(...at(i)); g.stroke(); }
  g.restore();
}
export const ITEM_BOX = [366, 846, 654, 950];
export function paintItems(g, density) {
  g.save(); g.translate(-24, TITLE_SHIFT); g.lineJoin = 'round';
  // おまけの札
  g.fillStyle = '#ee4a86'; g.shadowColor = 'rgba(120,10,60,.4)'; g.shadowBlur = 4 * density; g.shadowOffsetY = 2 * density;
  g.beginPath(); g.moveTo(405, 833); g.lineTo(477, 826); g.lineTo(474, 854); g.lineTo(402, 861); g.closePath(); g.fill();
  g.shadowColor = 'transparent';
  g.save(); g.transform(1, -.09, -.1, 1, 439, 844); g.font = font(21); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('おまけ', 0, 1); g.restore();
  // 金の蹄鉄
  g.save(); g.translate(478, 848); g.scale(2.1, 2.1); g.lineCap = 'round';
  const shoe = new Path2D('M5.2 21 C3.7 15.8 4.1 9 8 5.4 C10.4 3.3 13.6 3.3 16 5.4 C19.9 9 20.3 15.8 18.8 21');
  g.shadowColor = 'rgba(40,20,0,.45)'; g.shadowBlur = 5 * density; g.shadowOffsetY = 2 * density;
  g.strokeStyle = '#fff'; g.lineWidth = 7.4; g.stroke(shoe); g.shadowColor = 'transparent';
  g.strokeStyle = '#7a5310'; g.lineWidth = 5.8; g.stroke(shoe);
  g.strokeStyle = linear(g, 4, 3, 20, 22, [[0, '#ffe98a'], [.45, '#f2bd3a'], [1, '#c98a14']]); g.lineWidth = 4.2; g.stroke(shoe);
  g.fillStyle = '#7a4a08';
  for (const [x, y] of [[5.5, 17.8], [5.7, 12.8], [7.2, 8.4], [10.2, 5.5], [13.8, 5.5], [16.8, 8.4], [18.3, 12.8], [18.5, 17.8]]) { g.beginPath(); g.arc(x, y, .8, 0, 7); g.fill(); }
  g.restore();
  g.save(); g.transform(1, -.06, -.12, 1, 530, 880); g.font = font(42); g.textBaseline = 'middle'; g.textAlign = 'left';
  g.shadowColor = 'rgba(60,30,0,.5)'; g.shadowBlur = 5 * density; g.shadowOffsetY = 2 * density;
  g.strokeStyle = '#7c5208'; g.lineWidth = 9; g.strokeText('×2027', 0, 0); g.shadowColor = 'transparent';
  g.fillStyle = linear(g, 0, -18, 0, 18, [[0, '#fff7c4'], [.5, '#ffe27a'], [.56, '#f4bd3c'], [1, '#e8a01c']]); g.fillText('×2027', 0, 0);
  g.restore(); g.restore();
}
