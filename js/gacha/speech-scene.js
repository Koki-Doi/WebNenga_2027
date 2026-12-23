// セリフ画面（参考 0728–0798）。虹色の斜めの地に、光の帯・泡・馬蹄・星が漂い、中央に白い文字が焼き付く
import * as THREE from 'three';
import { FlatLayer, FlatSprite, Glitter, flatMaterial, flatQuad, picture, ink, SCREEN } from './flat-kit.js';
import { linear, radial, rng, soften } from './paint-kit.js';
import { paintSpeechGlow, paintSpeechText, speechBox, paintCrest } from './title-art.js';
import { speechShot } from './speech-layout.js';

const { left, right, top, bottom, width, height, cx, cy } = SCREEN;
const FULL = [left, top, right, bottom];
// 地の色。y + .36x が同じ所は同じ色になる斜めの並び（原作から採色）
const GROUND = [
  [0, '#ecff97'], [60, '#e5ff96'], [120, '#d4ff97'], [180, '#c1ff99'], [240, '#afff9c'], [300, '#a1ffa1'], [360, '#96ffa7'], [420, '#96ffb1'],
  [480, '#97febf'], [540, '#97f2cf'], [600, '#96e6de'], [660, '#96d9ec'], [720, '#98d0f7'], [780, '#99c3f9'], [840, '#9fb7fa'], [900, '#a8abf9'],
  [960, '#b39df9'], [1020, '#bf92f8'], [1080, '#c989f8'], [1140, '#d282f9'], [1200, '#d880f1'], [1260, '#e080e4'], [1320, '#e681d6'],
  [1380, '#eb81c7'], [1440, '#f07fb9'], [1520, '#f47dae'],
];
function paintGround(g) {
  const k = .36, s0 = -30, s1 = 1520, n = 1 + k * k;    // 色の並ぶ向きは (k, 1)
  g.fillStyle = linear(g, k * s0 / n, s0 / n, k * s1 / n, s1 / n, GROUND.map(([s, c]) => [(s - s0) / (s1 - s0), c]));
  g.fillRect(left, top, width, height);
}
// 横一文字の閃光。上のふちは黄緑、下のふちは水色ににじむ
const STREAK_BOX = [cx - 300, cy - 80, cx + 300, cy + 80];
function paintStreak(g) {
  const glow = (dy, h, w, stops) => {
    g.save(); g.translate(cx, cy + dy); g.scale(w, h);
    g.fillStyle = radial(g, 0, 0, 1, stops); g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
  };
  glow(-12, 50, 300, [[0, 'rgba(236,255,190,.75)'], [.5, 'rgba(226,255,190,.4)'], [1, 'rgba(226,255,190,0)']]);
  glow(12, 50, 300, [[0, 'rgba(176,250,255,.8)'], [.5, 'rgba(170,246,255,.4)'], [1, 'rgba(170,240,255,0)']]);
  glow(0, 34, 290, [[0, '#ffffff'], [.62, 'rgba(255,255,255,.96)'], [.84, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']]);
}
// 閃光がふくらんだ光の塊
const BURST_BOX = [left, cy - 230, right, cy + 230];
function paintBurst(g, density) {
  g.save(); g.translate(cx, cy); g.scale(440, 230);
  g.fillStyle = radial(g, 0, 0, 1, [[0, 'rgba(206,255,255,1)'], [.42, 'rgba(202,255,255,.96)'], [.66, 'rgba(198,253,255,.62)'], [.84, 'rgba(196,250,255,.22)'], [1, 'rgba(196,250,255,0)']]);
  g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
  // 芯は、ふちのにじんだ白い横帯
  g.save(); g.translate(left, cy - 230);
  soften(g, width, 460, 9, (c) => { c.fillStyle = '#fff'; c.fillRect(cx - 218 - left, 177, 436, 106); });
  g.restore();
  g.shadowColor = 'rgba(255,255,255,.9)'; g.shadowBlur = 40 * density; g.fillStyle = '#fff';
  g.fillRect(cx - 200, cy - 34, 400, 68);
  g.shadowBlur = 0;
}
// 去り際に足元から広がる、絡み合った淡い光の筋
function paintThreads(g) {
  const random = rng(41);
  g.save(); g.translate(left, 0);
  soften(g, width, height, 4, (c) => {
    c.translate(-left, 0); c.lineCap = 'round';
    for (let i = 0; i < 40; i++) {
      const turn = -Math.PI * (.02 + random() * .96), long = 180 + random() * 520, x = 210 + random() * 240, y = 1130 + random() * 130;
      const ex = x + Math.cos(turn) * long, ey = y + Math.sin(turn) * long * .92, bend = (random() - .5) * 190;
      const fade = c.createLinearGradient(x, y, ex, ey), a = .05 + random() * .13;
      fade.addColorStop(0, `rgba(255,255,255,${a})`); fade.addColorStop(.55, `rgba(255,250,240,${a * .7})`); fade.addColorStop(1, 'rgba(255,255,255,0)');
      c.strokeStyle = fade; c.lineWidth = 3 + random() ** 2 * 22;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + ex) / 2 - Math.sin(turn) * bend, (y + ey) / 2 + Math.cos(turn) * bend, ex, ey); c.stroke();
    }
  });
  g.restore();
}

// 光の帯。2本の曲線に挟まれた所が明るい。曲線は u = (x - 294) / 360 の多項式（低い次数から）
const curve = ([a, b, c, d = 0]) => `(${a.toFixed(2)} + u * (${b.toFixed(2)} + u * (${c.toFixed(2)} + u * ${d.toFixed(2)})))`;
const EDGE = { a: [526.94, 63.07, -37.19, 26.59], b: [530.71, 29.61, -45.14, 16.46], c: [569.22, -7.55, -41.86], d: [751.97, -34.65, -40.39],
  e: [777.02, -61.54, -37.23], f: [765.14, 53, -60.3, 27.27] };
const RIBBON_BOX = [left, 380, right, 830];
const ribbonMaterial = () => flatMaterial({ level: { value: 0 }, time: { value: 0 } }, `
  uniform float level; uniform float time; varying vec2 vUv;
  void main() {
    vec2 p = vec2(${left}. + vUv.x * ${width}., 380. + vUv.y * 450.);
    float u = (p.x - 294.) / 360.;
    // 帯はゆっくりうねる
    float s1 = sin(time * .7 + u * 1.4) * 3., s2 = sin(time * .55 + 2. - u * 1.1) * 4., s3 = sin(time * .8 + 4. + u) * 3.;
    float a = ${curve(EDGE.a)} + s1, b = ${curve(EDGE.b)} + s2 * .7, c = ${curve(EDGE.c)} + s3;
    float d = ${curve(EDGE.d)} + s2, e = ${curve(EDGE.e)} - s1, f = ${curve(EDGE.f)} + s3;
    // 2本の曲線の間。ふちに近いほど明るい薄布
    #define VEIL(m, n) (smoothstep(-.9, .9, p.y - min(m, n)) * smoothstep(.9, -.9, p.y - max(m, n)) * (.72 + .62 * exp(-abs(p.y - (m)) / 13.) + .5 * exp(-abs(p.y - (n)) / 13.)))
    float light = VEIL(a, c) * .2 + VEIL(b, c) * .14 + VEIL(d, e) * .13 + VEIL(e, f) * .1;
    // 文字の後ろの広い帯は、下のふちがいちばん明るく、上へ薄れる
    light += smoothstep(.9, -.9, p.y - d) * (.42 * exp((p.y - d) / 34.) + .2 * smoothstep(190., 0., d - p.y));
    gl_FragColor = vec4(1.) * min(.8, light) * level;
  }`);
// 右下から広がる白（0795–0797）。ふちは大きくにじむ
const riseMaterial = () => flatMaterial({ rise: { value: new THREE.Vector3(0, 0, 1) }, level: { value: 0 } }, `
  uniform vec3 rise; uniform float level; varying vec2 vUv;
  void main() {
    vec2 p = vec2(${left}. + vUv.x * ${width}., vUv.y * ${height}.);
    float white = rise.x * smoothstep(rise.z, rise.y, distance(p, vec2(420., 1010.)));
    float a = level + (1. - level) * white;
    // にじむ所は淡い桃色
    gl_FragColor = vec4(mix(vec3(1., .94, 1.), vec3(1.), a) * a, a);
  }`);

// 馬蹄: 位置(0755)・半径・向き・回る速さ・芯の色・にじむ光・濃さ
const AQUA = ['#d2fff8', '#a4fff6'], MINT = ['#ccffe6', '#bfffe0'], LILAC = ['#ece4ff', '#e6dcff'], PINK = ['#ffb2fa', '#ff9cf8'], ROSE = ['#ffd0ec', '#ffc0ee'], LIME = ['#eaffd6', '#eeffd0'];
const SHOES = [
  [181, 53, 17, -.3, .1, ROSE, .5], [466, 204, 28, .1, -.05, MINT, .6], [592, 474, 23, 1.2, .25, AQUA, .95], [271, 544, 16, .6, .2, AQUA, .85],
  [57, 606, 18, 2.2, .12, AQUA, .5], [32, 739, 25, 2.6, -.1, AQUA, .55], [382, 784, 13, -.4, -.15, LILAC, .55], [35, 902, 24, .3, .12, LILAC, .85],
  [372, 908, 17, 2.1, .3, ROSE, .75], [372, 1045, 28, .35, .12, PINK, .85], [311, 1155, 15, -.2, .1, PINK, .55], [271, 1217, 26, .2, .16, PINK, .85],
  [538, 627, 22, 1.7, .1, LIME, .4], [-34, 432, 20, .9, .1, MINT, .5], [636, 868, 23, -.5, -.14, LILAC, .6], [606, 1082, 19, .7, .12, PINK, .65],
  [-26, 1126, 22, -.6, .1, PINK, .5], [622, 292, 17, -.9, .12, AQUA, .5],
].map(([x, y, r, turn, spin, [body, glow], alpha]) => ({ x: x - cx, y: y - cy, r, turn, spin, body: ink(body), glow: ink(glow), alpha }));
// 細い十字の星: 位置(0755)・腕の長さ・傾き
const SPARKS = [
  [169, 175, 27, .1], [368, 136, 17, .7], [182, 413, 32, .72], [421, 308, 25, .5], [410, 330, 19, .2], [470, 287, 20, .15], [283, 326, 19, .1],
  [14, 682, 30, .6], [470, 706, 27, .75], [80, 943, 26, .12], [217, 958, 28, .7], [145, 1155, 28, .1], [315, 1119, 22, .05], [354, 1107, 27, .5],
  [612, 176, 24, .3], [-38, 262, 22, .6], [604, 1000, 25, .15], [-30, 1016, 22, .5], [560, 1190, 24, .7], [596, 640, 20, .3],
].map(([x, y, r, turn], i) => ({ x: x - cx, y: y - cy, r, turn, beat: 1.9 + (i * .37) % 1.3, phase: i * 2.4 }));
const DOTS = (() => {
  const random = rng(7);
  return Array.from({ length: 74 }, () => ({ x: (random() - .5) * 760, y: (random() - .5) * 1330, r: 6.5 + random() ** 2.4 * 11, alpha: .45 + random() * .55, beat: 1 + random() * 2.4, phase: random() * 7 }));
})();
// 大きな泡: 中心・半径・光の当たる向き・濃さ
const ORBS = [[383, 116, 249, 3.75, .95], [226, -52, 152, 3.1, .7], [30, 837, 146, .75, .85], [620, 932, 120, -1.2, 1], [232, 1284, 266, .1, 1], [-20, 330, 96, 1.9, .5]];
const SPARK_INK = { body: ink('#ffffff'), glow: ink('#fff1c4') };

export function* buildSpeech() {
  const layer = new FlatLayer();
  const mist = ink('#f6fff8');
  const ground = new FlatSprite(picture(FULL, .25, paintGround)), ribbons = flatQuad(RIBBON_BOX, ribbonMaterial());
  yield;
  const orbs = new Glitter(ORBS.length + 1), lights = new Glitter(SHOES.length + SPARKS.length + DOTS.length);
  yield;
  const streak = new FlatSprite(picture(STREAK_BOX, .5, paintStreak));
  yield;
  const burst = new FlatSprite(picture(BURST_BOX, .5, paintBurst));
  yield;
  const crest = new FlatSprite(picture([cx - 150, cy - 150, cx + 150, cy + 150], .5, paintCrest));
  yield;
  const threads = new FlatSprite(picture(FULL, .4, paintThreads));
  yield;
  const glow = new FlatSprite(null, { pivot: [cx, cy] }), ghost = new FlatSprite(null, { pivot: [cx, cy] }), text = new FlatSprite(null, { pivot: [cx, cy] });
  const white = flatQuad(FULL, riseMaterial());
  layer.add(ground, orbs, ribbons, threads, lights, burst, streak, crest, ghost, glow, text, white);
  const calmly = matchMedia('(prefers-reduced-motion: reduce)');
  let painted = '';
  return {
    layer,
    // 文字を画面の解像度で描く。書体が届いた後や、画面の大きさが変わった後は描き直す（1枚ごとに手を止められる）
    *prepare(lines, density) {
      const key = `${lines.join('/')}:${density}:${document.fonts.check('900 40px "M PLUS Rounded 1c"', lines.join(''))}`;
      if (key === painted) return;
      const box = speechBox(lines);
      glow.use(picture(box, density * .5, (g, d) => paintSpeechGlow(g, d, lines)));
      yield;
      const glyphs = picture(box, density * 1.05, (g, d) => paintSpeechText(g, d, lines));
      text.use(glyphs); ghost.use(glyphs);
      painted = key;
      yield;
    },
    textures() { return [ground, streak, burst, threads, glow, text, crest].map((s) => s.uniforms.map.value).filter(Boolean); },
    update(seconds, exit = 0) {
      const s = speechShot(seconds, exit, calmly.matches), wobble = s.time, gone = -s.lift / 500;
      ground.show(1, { heat: s.veil });
      ribbons.material.uniforms.level.value = s.ribbons * (1 - exit * .3); ribbons.material.uniforms.time.value = wobble;
      threads.place(s.away * .4, 40 + s.lift * .3).show(s.threads);
      streak.place(0, 0, s.streak[1] / 290, 0, s.streak[2] / 34).show(s.streak[0]);
      burst.place(0, 0, s.burst[1]).show(s.burst[0]);
      crest.place(0, 0, s.crest[1] * 1.2, 0, s.crest[1]).show(s.crest[0]);
      text.place(0, 0, s.text[1]).show(s.text[0]);
      glow.place(0, 0, s.text[1]).show(s.glow);
      ghost.place(0, 0, s.ghost[1] * s.text[1]).show(s.ghost[0], { add: .3 }).paint('#c8f4ff');
      const w = white.material.uniforms; w.level.value = s.white; w.rise.value.set(...s.rise); white.visible = s.white > 0 || s.rise[0] > 0;
      // 中央で弾ける泡と、周りの大きな泡
      orbs.begin();
      if (s.bubble[0] > 0) orbs.put('lens', cx, cy, s.bubble[1], s.bubble[1], { alpha: s.bubble[0] * .7, body: BUBBLE });
      ORBS.forEach(([x, y, r, turn, alpha], i) => {
        const sway = Math.sin(wobble * .5 + i * 1.7) * 6, near = .22 + .02 * i;
        orbs.put('bubble', x + s.away * near, y + sway - wobble * 3 + s.lift * near, r * (.94 + s.orbs * .06), r * (.94 + s.orbs * .06), { turn, alpha: alpha * s.orbs });
      });
      orbs.end();
      lights.begin();
      const fade = s.calm ? 1 : Math.min(1, Math.max(0, (seconds - .08) / .16)), first = s.calm ? 1 : Math.min(1, seconds / .1), drift = s.spread;
      for (const d of DOTS) lights.put('dot', cx + d.x * drift + s.away * .55, cy + d.y * drift + s.lift * .55, d.r, d.r, { alpha: d.alpha * (.68 + .32 * Math.sin(wobble * d.beat + d.phase)) * first });
      // 馬蹄は、舞い上がりながら大きく白くなる
      for (const p of SHOES) {
        const grow = drift ** 1.4 * p.r * 1.6 * (1 + gone * .45), pale = (c) => c.map((v, i) => v + (mist[i] - v) * Math.min(1, gone * 1.15));
        lights.put('shoe', cx + p.x * drift + s.away, cy + p.y * drift + s.lift, grow, grow, { turn: p.turn + p.spin * wobble + s.lift * .0035 * Math.sign(p.spin), alpha: p.alpha * fade * (1 - gone * .3), body: pale(p.body), glow: pale(p.glow) });
      }
      for (const p of SPARKS) {
        const beat = .5 + .5 * Math.sin(wobble * p.beat + p.phase), size = p.r * (.86 + .3 * beat) * (.6 + .4 * drift);
        lights.put('spark', cx + p.x * drift + s.away, cy + p.y * drift + s.lift, size, size, { turn: p.turn, alpha: (.5 + .5 * beat) * fade, ...SPARK_INK });
      }
      lights.end();
    },
  };
}
const BUBBLE = ink('#eaffff');
