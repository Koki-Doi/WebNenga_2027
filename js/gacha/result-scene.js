// ★3の確定画面（参考 0903–0938）。走路を背にした年賀状の手前を、虹色の名前の帯が横切る。
// under: 年賀状の後ろ（背景・紙吹雪・影）/ over: 年賀状の手前（帯・文字・星・きらめき）
import { FlatLayer, FlatSprite, Glitter, flatMaterial, flatQuad, picture, ink, SCREEN } from './flat-kit.js';
import { linear, radial, rng, soften } from './paint-kit.js';
import {
  TITLE_SHIFT, NAME_BOX, EPITHET_BOX, NEW_BOX, STAR_BOX, STAR_AT, ITEM_BOX, TITLE_FONT,
  paintName, paintNameGlow, paintEpithet, paintNew, paintStar, paintItems,
} from './title-art.js';
import { resultShot, CARD_BOX } from './result-layout.js';

const { left, right, top, bottom, width, height } = SCREEN;
const FULL = [left, top, right, bottom];
const TAU = Math.PI * 2;

// ---------- 背景: ピントの外れた走路（空・スタンド・並木・生け垣・芝） ----------
function paintBackdrop(g) {
  const random = rng(27), between = (a, b) => a + random() * (b - a);
  const blob = (c, x, y, r, color, squash = 1) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, r, r * squash, 0, 0, TAU); c.fill(); };
  const layer = (radius, draw) => { g.save(); g.translate(left, top); soften(g, width, height, radius, (c) => { c.translate(-left, -top); draw(c); }); g.restore(); };
  g.fillStyle = linear(g, 0, 0, 0, 830, [[0, '#6cadfa'], [.45, '#8fc6fd'], [.8, '#b9e2fd'], [1, '#d9f1f8']]); g.fillRect(left, 0, width, 840);
  layer(12, (c) => {
    for (const [x, y, r] of [[560, 520, 70], [610, 470, 60], [650, 540, 90], [500, 570, 60], [-20, 610, 70], [60, 640, 60]]) {
      c.fillStyle = radial(c, x, y, r * 1.5, [[0, 'rgba(255,255,255,.92)'], [.6, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]); c.fillRect(left, 0, width, 900);
    }
  });
  layer(7, (c) => {
    // スタンドの屋根と客席棟
    c.fillStyle = '#b4c3cf'; c.fillRect(left - 20, 240, 62, 640);
    for (let y = 270; y < 800; y += 46) { c.fillStyle = '#8597ab'; c.fillRect(left - 20, y, 50, 22); }
    c.fillStyle = '#96a6a8'; c.beginPath(); c.moveTo(left - 20, 40); c.lineTo(66, 168); c.lineTo(66, 186); c.lineTo(left - 20, 96); c.fill();
    c.fillStyle = '#4c5f60'; c.beginPath(); c.moveTo(left - 20, 92); c.lineTo(66, 184); c.lineTo(66, 206); c.lineTo(left - 20, 262); c.fill();
    // 並木
    for (let i = 0; i < 90; i++) { const x = between(left - 20, right + 20), far = between(0, 1); blob(c, x, 728 + far * 62 + Math.sin(x * .02) * 16, between(26, 48), ['#4f9e58', '#3f8d4c', '#357f43', '#63b062'][Math.floor(random() * 4)], .82); }
    c.fillStyle = '#2f7a3c'; c.fillRect(left, 790, width, 40);
  });
  layer(3.4, (c) => {
    for (let i = 0; i < 420; i++) blob(c, between(left, right), between(806, 838), between(2.6, 5), ['#c4705c', '#e0b48e', '#f2e6da', '#8f5a52', '#d9849a', '#7fa0c8'][Math.floor(random() * 6)]);
  });
  layer(5, (c) => {
    c.fillStyle = linear(c, 0, 834, 0, 906, [[0, '#5aa83e'], [.16, '#377f2f'], [1, '#256a26']]); c.fillRect(left, 836, width, 72);
    c.fillStyle = 'rgba(240,250,240,.85)'; c.fillRect(left, 868, width, 4);
    c.fillStyle = linear(c, 0, 904, 0, 1280, [[0, '#58b530'], [.35, '#4cab26'], [1, '#2f8d16']]); c.fillRect(left, 904, width, 400);
  });
  layer(4, (c) => {
    for (let i = 0; i < 700; i++) {
      const near = random() ** .6, y = 910 + near * 380;
      c.strokeStyle = random() < .5 ? `rgba(120,214,70,${.12 + near * .2})` : `rgba(26,110,14,${.1 + near * .2})`; c.lineWidth = 1.4 + near * 3.4;
      const x = between(left, right); c.beginPath(); c.moveTo(x, y); c.lineTo(x + between(-7, 7) * near, y - 8 - near * 26); c.stroke();
    }
  });
}
// 年賀状の落とす柔らかな影
const SHADE_BOX = [left, 0, right, 1120];
function paintShade(g, density) {
  const { cx, top: y0, bottom: y1 } = CARD_BOX, half = (y1 - y0) / 1.48 / 2;
  g.shadowColor = 'rgba(18,42,66,.55)'; g.shadowBlur = 46 * density; g.shadowOffsetX = 2000 * density; g.shadowOffsetY = 16 * density;
  g.fillRect(cx - half - 2000, y0, half * 2, y1 - y0);
}

// ---------- 名前の帯 ----------
// 上のふちは緩く、下のふちは強く傾く。左手前が太く、右奥が細い
const S = TITLE_SHIFT;
const BAND_BOX = [left, 880 + S, right, 1170 + S];
const bandMaterial = () => flatMaterial({ open: { value: { x: 0, y: 0 } }, heat: { value: 0 }, cool: { value: 0 }, time: { value: 0 }, level: { value: 1 } }, `
  uniform vec2 open; uniform float heat; uniform float cool; uniform float time; uniform float level; varying vec2 vUv;
  vec3 palette(float x) {
    vec3 c = mix(vec3(.886, .212, .973), vec3(.788, .322, .969), smoothstep(-20., 95., x));
    c = mix(c, vec3(.655, .435, .973), smoothstep(80., 155., x)); c = mix(c, vec3(.541, .561, .973), smoothstep(145., 215., x));
    c = mix(c, vec3(.424, .68, .98), smoothstep(205., 275., x)); c = mix(c, vec3(.36, .79, .98), smoothstep(265., 335., x));
    c = mix(c, vec3(.345, .87, .94), smoothstep(325., 395., x)); c = mix(c, vec3(.325, .98, .784), smoothstep(385., 455., x));
    return mix(c, vec3(.43, 1., .7), smoothstep(445., 540., x));
  }
  float line(float v, float at, float half_) { return smoothstep(half_ + .004, half_ - .001, abs(v - at)); }
  void main() {
    vec2 p = vec2(${left}. + vUv.x * ${width}., ${BAND_BOX[1]}. + vUv.y * ${BAND_BOX[3] - BAND_BOX[1]}.);
    float x = p.x, y = p.y - ${S}.;
    float up = 946. - .074 * x, low = 1137. - .2058 * x, bodyUp = 957. - .093 * x, bodyLow = 1115. - .17 * x;
    float w = fwidth(y) * .8;
    // 中央の線から上下へ開く
    float gap = clamp(mix(open.x, open.y, vUv.x), 0., 1.), mid = mix(up, low, .54);
    float shown = smoothstep(-w, w, y - mix(mid, up, gap)) * smoothstep(w, -w, y - mix(mid, low, gap)) * step(.001, gap);
    float v = (y - bodyUp) / (bodyLow - bodyUp), body = smoothstep(-w, w, y - bodyUp) * smoothstep(w, -w, y - bodyLow);
    vec3 color = palette(x - 62. * (v - .5));
    // 帯に沿って流れる淡い光の筋
    float flow = 0.;
    for (int i = 0; i < 7; i++) {
      float k = float(i), at = fract(k * .381 + .13), run = fract(time * (.05 + .02 * fract(k * .73)) + k * .29);
      float span = smoothstep(.36, 0., abs(vUv.x - (run * 1.7 - .35)));
      flow += line(v + (vUv.x - .5) * (.05 - .1 * fract(k * .57)), at, .004 + .008 * fract(k * .61)) * span * (.16 + .16 * fract(k * .47));
    }
    color += vec3(flow) * body;
    // 上下のふちに重なる青紫の細い帯
    float inUp = clamp((y - up) / max(1., bodyUp - up), 0., 1.), inLow = clamp((y - bodyLow) / max(1., low - bodyLow), 0., 1.);
    vec3 edge = mix(vec3(.66, .5, .98), vec3(.56, .62, .98), .5 + .5 * sin(inLow * 9. + inUp * 6. - time * 1.3));
    edge = mix(edge, palette(x + 40.), smoothstep(120., 420., x));
    edge = mix(edge, vec3(.8, .27, .94), line(inLow, .3 + .06 * sin(time * .8), .07) * smoothstep(420., 60., x));
    color = mix(edge, color, body);
    // 出だしは水色の光、そこから白く灼けて、色が落ち着く
    color = mix(color, vec3(.49, .95, .96), cool * smoothstep(-40., 160., x) * smoothstep(760., 420., x));
    color = mix(color, vec3(1.), clamp(heat * (1.12 - .35 * vUv.x), 0., 1.));
    gl_FragColor = vec4(color, 1.) * shown * level;
  }`);
// 帯の上下へ走る光の線: x=0 での高さ・傾き・左端の太さ・届く位置・走り出す秒・先端の星・色（左 → 右）
const RAYS = [
  [1168, -.226, 17, 326, .85, 9, '#b76cff', '#a08cff'], [1150, -.212, 8, 262, 1.35, 8, '#c25cf2', '#b49cff'], [1143, -.208, 4, 420, .55, 0, '#8fa2ff', '#7fe4e8'],
  [940, -.1, 9, 250, .7, 0, '#a986ff', '#9aa6ff'], [911, -.07, 12, 384, 1.15, 10, '#a77cf6', '#b9b4ff'], [879, -.046, 10, 350, 1.6, 8, '#8f9cff', '#c4ccff'],
].map(([y, slope, thick, reach, start, tip, from, to]) => ({ y, slope, thick, reach, start, tip, body: ink(from), glow: ink(to) }));

// ---------- きらめき・泡・紙吹雪 ----------
// 年賀状の面には重ねない固定の配置: 位置・大きさ・傾き
const SPARKS = [
  [-22, 58, 62, .75], [30, 30, 30, .5], [-46, 168, 30, .8], [622, 52, 56, .72], [642, 158, 30, .4], [586, 26, 26, .8], [-42, 372, 24, .1], [638, 318, 30, .75],
  [168, 1226, 66, .74], [-30, 1214, 50, .7], [404, 1240, 34, .8], [500, 1190, 52, .78], [70, 1190, 26, .2], [292, 1206, 24, .7], [636, 1016, 34, .7], [-48, 700, 24, .6],
].map(([x, y, r, turn], i) => ({ x, y, r, turn, beat: 2.1 + (i * .43) % 1.7, phase: i * 1.9 }));
const GLINTS = (() => {
  const random = rng(19);
  return Array.from({ length: 16 }, () => ({ x: left + random() * width, y: 1000 + random() * 250, r: 8 + random() * 9, life: .8 + random() * .9, phase: random() * 3, drift: 14 + random() * 26 }));
})();
const LENSES = [
  [82, 1246, 104, '#d8e6a0', .3], [308, 1262, 72, '#d9b8f0', .34], [-34, 1176, 62, '#a8e6e0', .26], [228, 1276, 46, '#c8b0f0', .3], [628, 1064, 58, '#fff2d2', .3], [560, 1270, 60, '#bff0c8', .26],
  [-40, 206, 70, '#fff0b8', .34], [-14, 300, 44, '#ffe6b0', .28], [634, 126, 50, '#e8f6ff', .3], [20, 118, 30, '#fff6d8', .3],
].map(([x, y, r, body, alpha], i) => ({ x, y, r, alpha, phase: i * 1.3, body: ink(body) }));
const PAPERS = (() => {
  const random = rng(33), colors = ['#f7a4ee', '#eef48a', '#8ff2e4', '#c9fff4', '#ffc2de'].map(ink);
  return Array.from({ length: 46 }, (_, i) => ({ x: random(), y: random(), w: 5 + random() * 7, h: 3.6 + random() * 5, fall: 70 + random() * 90, spin: 1.6 + random() * 3, phase: random() * TAU, body: colors[i % 5] }));
})();
const SPARK_INK = { body: ink('#ffffff'), glow: ink('#fff2c0') };

export function* buildResult() {
  const under = new FlatLayer(), over = new FlatLayer();
  const backdrop = new FlatSprite(picture(FULL, .5, paintBackdrop));
  yield;
  const shade = new FlatSprite(picture(SHADE_BOX, .25, paintShade)), papers = new Glitter(PAPERS.length);
  under.add(backdrop, papers, shade);
  // 左上からの日差し
  const sun = new FlatSprite(picture([left, 0, right, 900], .12, (g) => {
    g.fillStyle = radial(g, left - 20, -30, 820, [[0, 'rgba(255,244,190,1)'], [.3, 'rgba(255,232,160,.62)'], [.66, 'rgba(255,226,150,.18)'], [1, 'rgba(255,224,150,0)']]); g.fillRect(left, 0, width, 900);
  }));
  yield;
  const veil = flatQuad(FULL, flatMaterial({ level: { value: 0 } }, 'uniform float level; void main() { gl_FragColor = vec4(level); }'));
  const band = flatQuad(BAND_BOX, bandMaterial()), lenses = new Glitter(LENSES.length), rays = new Glitter(RAYS.length), flashes = new Glitter(16);
  yield;
  const nameGlow = new FlatSprite(null, { pivot: [294, 1004 + S] }), name = new FlatSprite(null, { pivot: [294, 1004 + S] }), hot = new FlatSprite(null, { pivot: [294, 1004 + S] });
  const epithet = new FlatSprite(null, { pivot: [296, 932 + S] }), fresh = new FlatSprite(null, { pivot: [60, 890 + S] }), items = new FlatSprite(null, { pivot: [530, 880 + S] });
  const stars = STAR_AT.map((at) => ({ at, echo: new FlatSprite(null, { pivot: [0, 0] }), star: new FlatSprite(null, { pivot: [0, 0] }) }));
  const glitter = new Glitter(SPARKS.length + GLINTS.length + 8);
  over.add(sun, veil, lenses, rays, band, flashes, hot, nameGlow, name, epithet, fresh, items, ...stars.flatMap((s) => [s.echo, s.star]), glitter);
  const calmly = matchMedia('(prefers-reduced-motion: reduce)');
  let painted = '';
  return {
    under, over,
    *prepare(title, density) {
      const text = title.name + title.epithet;
      const key = `${text}:${density}:${document.fonts.check(`900 40px ${TITLE_FONT}`, `${text}NEW!おまけ×2027`)}`;
      if (key === painted) return;
      const glow = picture(NAME_BOX, density * .6, (g, d) => paintNameGlow(g, d, title.name));
      nameGlow.use(glow); hot.use(glow);
      yield;
      name.use(picture(NAME_BOX, density, (g, d) => paintName(g, d, title.name)));
      yield;
      epithet.use(picture(EPITHET_BOX, density, (g, d) => paintEpithet(g, d, title.epithet)));
      yield;
      fresh.use(picture(NEW_BOX, density, paintNew));
      items.use(picture(ITEM_BOX, density, paintItems));
      yield;
      const star = picture(STAR_BOX, density * 1.2, paintStar);
      for (const s of stars) { s.star.use(star); s.echo.use(star); }
      painted = key;
      yield;
    },
    textures() { return [backdrop, shade, sun, nameGlow, name, epithet, fresh, items, stars[0].star].map((s) => s.uniforms.map.value).filter(Boolean); },
    // seconds: 閃光の瞬間を 0 とした秒数 / time: 漂うものの時刻
    update(seconds, time) {
      const s = resultShot(seconds, calmly.matches), calm = calmly.matches ? 0 : 1, clock = time * calm;
      backdrop.show(1); shade.show(seconds > -.12 ? .8 : 0);
      papers.begin();
      for (const p of PAPERS) {
        const turn = Math.cos(clock * p.spin + p.phase);
        papers.put('paper', left + ((p.x * width + Math.sin(clock * .8 + p.phase) * 26 + width) % width), (p.y * (height + 40) + clock * p.fall) % (height + 40) - 20,
          p.w, Math.max(.8, p.h * Math.abs(turn)), { turn: p.phase + Math.sin(clock * p.spin * .5 + p.phase) * .9, body: p.body, alpha: .92 });
      }
      papers.end();
      sun.show(s.sun, { add: 1 });
      veil.material.uniforms.level.value = s.white; veil.visible = s.white > .003;
      const settled = Math.max(0, Math.min(1, (seconds + .02) / .12));
      lenses.begin();
      for (const l of LENSES) lenses.put('lens', l.x, l.y + Math.sin(clock * .5 + l.phase) * 7, l.r, l.r, { alpha: l.alpha * settled * (.82 + .18 * Math.sin(clock * .9 + l.phase)), body: l.body, add: .55 });
      lenses.end();
      const b = band.material.uniforms;
      band.visible = s.bandAlpha > 0; b.level.value = s.bandAlpha;
      [b.open.value.x, b.open.value.y, b.heat.value, b.cool.value] = s.band; b.time.value = clock;
      // 線は左端から走り出し、だんだん緩む
      rays.begin();
      for (const r of RAYS) {
        const age = seconds - r.start; if (age < 0) continue;
        const reach = left + (r.reach - left) * (1 - .82 * Math.exp(-age / .16) - .18 * Math.exp(-age / 1.1)) + Math.sin(clock * .4 + r.start * 9) * 5, half_ = (reach - left) / 2;
        const breathe = .78 + .22 * Math.sin(clock * .9 + r.start * 7);
        rays.put('ray', left + half_, r.y + S + r.slope * (left + half_), half_ * Math.hypot(1, r.slope), r.thick / 2, { turn: Math.atan(r.slope), body: r.body, glow: r.glow, alpha: .95 * breathe });
      }
      rays.end();
      name.place(0, 0, s.name[1]).show(s.name[0], { heat: s.name[2] });
      nameGlow.place(0, 0, s.name[1]).show(s.name[0] * s.name[3]);
      hot.place(0, 0, s.name[1] * 1.04).show(s.name[0] * s.name[2], { add: .85, heat: .35 });
      epithet.place(0, s.epithet[2], s.epithet[1]).show(s.epithet[0]);
      const loop = seconds < 1.4 ? -1 : ((seconds - 1.4) % 3.6) / .42;
      fresh.place(0, 0, s.fresh[1]).show(s.fresh[0], { heat: s.fresh[2] }).sweep(calm && loop < 1 ? loop * 1.5 - .25 : -1);
      items.place(0, 0, s.items[1]).show(s.items[0], { heat: s.items[2] }).dim(s.items[3]);
      stars.forEach(({ at, star, echo }, i) => {
        const [alpha, scale, heat, dx, dy, dim] = s.stars[i].star, shine = seconds - .96 - i * .1, again = seconds < 2.2 ? shine / .3 : ((seconds - 2.2 - i * .12) % 3.6) / .34;
        star.place(at[0] + dx, at[1] + dy, scale).show(alpha, { heat }).dim(dim).sweep(calm && again > 0 && again < 1 ? again * 1.5 - .25 : -1);
        echo.place(at[0], at[1], s.stars[i].echo[1]).show(s.stars[i].echo[0] * .5, { heat: .75, add: .5 });
      });
      // 光の輪・走り出しの星・飛び散る光・着地の光
      flashes.begin();
      if (calm) {
        const [ringAlpha, radius] = s.ring, [headAlpha, headX, headR] = s.head;
        flashes.put('ring', 300, 1006 + S, radius, radius, { alpha: ringAlpha, body: WARM });
        flashes.put('star', headX, 1031 - .1064 * headX + S - 6, headR, headR, { alpha: headAlpha, turn: .5, body: PEARL });
        const spray = (seconds - .04) / .2;
        if (spray > 0 && spray < 1) {
          const a = Math.sin(spray * Math.PI);
          flashes.put('dot', 110 - spray * 120, 1140 + spray * 60 + S, 150, 34, { turn: -.42, alpha: a * .8, body: ICE, add: .4 });
          flashes.put('dot', 470 + spray * 160, 1070 + spray * 90 + S, 110, 15, { turn: .5, alpha: a, body: PEARL, add: .3 });
          flashes.put('dot', 250 - spray * 60, 1150 + spray * 90 + S, 60, 9, { turn: -1, alpha: a * .7, body: PEARL, add: .4 });
        }
      }
      flashes.end();
      glitter.begin();
      if (seconds > -.02) {
        for (const p of SPARKS) {
          const beat = calm ? .5 + .5 * Math.sin(clock * p.beat + p.phase) : .7, size = p.r * (.55 + .45 * beat), burst = 1 + .5 * Math.max(0, 1 - seconds / .3) * calm;
          glitter.put('spark', p.x, p.y, size * burst, size * burst, { turn: p.turn, alpha: (.2 + .8 * beat) * settled, ...SPARK_INK, add: .3 });
        }
        for (const p of GLINTS) {
          const beat = (clock / p.life + p.phase) % 1, turn = Math.floor(clock / p.life + p.phase);
          glitter.put('spark', left + ((p.x - left + turn * 173) % width), p.y - beat * p.drift, p.r, p.r, { turn: .2, alpha: Math.sin(beat * Math.PI) * settled * calm, ...SPARK_INK });
        }
        if (calm) for (const r of RAYS) {
          const age = seconds - r.start; if (!r.tip || age < .02) continue;
          const reach = left + (r.reach - left) * (1 - .82 * Math.exp(-age / .16) - .18 * Math.exp(-age / 1.1)), twinkle = .5 + .5 * Math.sin(clock * 3.1 + r.start * 11);
          glitter.put('star', reach, r.y + S + r.slope * reach, r.tip * (.7 + .5 * twinkle), r.tip * (.7 + .5 * twinkle), { turn: -.1, alpha: Math.max(0, 1 - age / 2.2) * .95, body: PEARL });
        }
        stars.forEach(({ at }, i) => { const heat = s.stars[i].star[2]; if (heat > .3 && s.stars[i].star[0] > .9) glitter.put('dot', at[0], at[1], 86, 86, { alpha: (heat - .3) * .8, body: GOLD, add: .9 }); });
      }
      glitter.end();
      return s;
    },
  };
}
const WARM = ink('#fffbe8'), PEARL = ink('#f4fbff'), ICE = ink('#c8fff4'), GOLD = ink('#fff2a0');
