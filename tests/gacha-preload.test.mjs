import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PAINTINGS } from '../js/gacha/paintings.js';
import { encodeData } from '../js/utils.js';

const root = new URL('../', import.meta.url), read = (path) => readFileSync(new URL(path, root), 'utf8');
const html = read('index.html'), map = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1];
const early = /<script>\s*(if \(\/\[#&\]data=[\s\S]*?)<\/script>/.exec(html)[1];
const settle = () => new Promise((resolve) => { setTimeout(resolve); });

// index.html の先頭のスクリプトを、頼んだ物だけを記録する偽のページで動かす
async function open({ hash = '#id=a&data=b', search = '', ahead = true } = {}) {
  const links = [], imports = [], started = [];
  const document = {
    head: { append: (link) => links.push(link) },
    createElement: () => ({ relList: { supports: () => ahead } }),
    querySelector: () => ({ textContent: map }),
  };
  const load = async (href) => { imports.push(href); return { startPainting: () => started.push('絵'), prepare: () => started.push('組み立て') }; };
  new Function('location', 'document', 'load', early.replaceAll('import(', 'load('))({ hash, search }, document, load);
  await settle();
  return { links, imports, started };
}
// 静的な import をたどる
function graph(...entries) {
  const files = new Set(), packages = new Set();
  const visit = (path) => {
    if (files.has(path)) return;
    files.add(path);
    for (const [, name] of read(path).matchAll(/^(?:import|export)\s(?:[^'";]*?\sfrom\s*)?'([^']+)'/gm)) {
      if (name.startsWith('.')) visit(new URL(name, new URL(path, root)).href.slice(root.href.length)); else packages.add(name);
    }
  };
  entries.forEach(visit);
  return { files: [...files], packages: [...packages] };
}

test('年賀状のリンクで開いた瞬間に、絵と組み立てを裏で始める。それ以外では何も読み込まない', async () => {
  const start = ['./js/gacha/painter.js', './js/gacha/gacha-engine.js'];
  const now = await open();
  assert.deepEqual(now.started, ['絵', '組み立て']);
  assert.deepEqual(now.imports, start);
  assert.ok(now.links.length && now.links.every(({ rel, fetchPriority }) => rel === 'modulepreload' && fetchPriority === 'low'), 'カードの表示に要る物を先に通す');
  // modulepreload の無い iOS 16
  const old = await open({ ahead: false });
  assert.equal(old.links.length, 0);
  assert.deepEqual(old.imports.slice(-2), start);
  assert.deepEqual(old.imports.slice(0, -2), now.links.map(({ href }) => href));
  for (const page of [{ hash: '' }, { hash: '#id=a' }, { search: '?nogacha' }]) {
    const { links, imports } = await open(page);
    assert.equal(links.length + imports.length, 0, JSON.stringify(page));
  }
  // スタイルシートより後ろに置くと、その到着まで動き出さない
  assert.ok(html.indexOf('type="importmap"') < html.indexOf(early) && html.indexOf(early) < html.indexOf('rel="stylesheet"'));
});

test('編集画面の見本は、開くまで読み込まない（先読みとカードの表示に回線を空ける）', () => {
  const samples = html.match(/<img[^>]*background_sample[^>]*>/g);
  assert.ok(samples.length && samples.every((tag) => tag.includes('loading="lazy"')));
});

test('先読みの一覧は、演出が使う部品と過不足がない', async () => {
  const listed = (await open()).links.map(({ href }) => href), { imports } = JSON.parse(map);
  assert.equal(new Set(listed).size, listed.length, '重複');
  const { files, packages } = graph('js/gacha/gacha-engine.js', 'js/gacha/painter.js', 'js/gacha/paintings.js');
  assert.deepEqual(listed.filter((href) => href.startsWith('./')).sort(), files.map((path) => `./${path}`).sort());
  for (const name of packages) {
    const url = imports[name] ?? name.replace('three/addons/', imports['three/addons/']);
    assert.ok(listed.includes(url), name);
  }
});

test('裏で描く絵は、画面の無い Worker でも読み込め、どれも模型に貼られる', () => {
  const models = readdirSync(new URL('js/gacha/', root)).filter((name) => name.endsWith('.js') && name !== 'paintings.js').map((name) => read(`js/gacha/${name}`)).join('\n');
  for (const [name, [width, height, paint]] of Object.entries(PAINTINGS)) {
    assert.ok([width, height].every((size) => Number.isInteger(size) && size > 0 && size <= 4096), `${name}: ${width}×${height}`);
    assert.equal(typeof paint, 'function', name);
    assert.ok(models.includes(`'${name}'`), `${name} は使われていない`);
  }
});

test('Worker が使えない・途中で倒れたときは、残りの絵をこちらで描いて届ける', async () => {
  // 何を頼まれても受け流す、偽の canvas
  const context = new Proxy(() => {}, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : /^(get|create)ImageData$/.test(key) ? (...size) => ({ data: new Uint8ClampedArray(size.at(-2) * size.at(-1) * 4) }) : context),
    set: () => true, apply: () => context,
  });
  const before = { OffscreenCanvas: globalThis.OffscreenCanvas, Path2D: globalThis.Path2D, Worker: globalThis.Worker, ImageData: globalThis.ImageData };
  globalThis.Path2D = class { constructor() { return context; } };
  globalThis.OffscreenCanvas = class { constructor(width, height) { Object.assign(this, { width, height }); } getContext() { return context; } };
  globalThis.ImageData = class { constructor(data, width, height) { Object.assign(this, { data, width, height, worker: true }); } };
  const names = Object.keys(PAINTINGS);
  const collect = async (painter) => Promise.all(names.map(async (name) => {
    const image = await painter.deliver(name);
    assert.deepEqual([image.width, image.height], PAINTINGS[name].slice(0, 2), name);
    return !!image.worker;
  }));
  try {
    delete globalThis.Worker;
    assert.ok((await collect(await import('../js/gacha/painter.js?worker=none'))).every((worker) => !worker));

    globalThis.Worker = class {
      constructor() { this.on = {}; setTimeout(() => this.run()); }
      addEventListener(type, handler) { this.on[type] = handler; }
      terminate() { this.stopped = true; }
      run() {
        const send = (name) => { const [width, height] = PAINTINGS[name]; this.on.message({ data: { name, width, height, pixels: new ArrayBuffer(width * height * 4) } }); };
        names.slice(0, 5).forEach(send);
        this.on.message({ data: { name: names[5], error: '試験' } });
        send(names[6]);
        this.on.error();
      }
    };
    const painter = await import('../js/gacha/painter.js?worker=dies');
    painter.startPainting(); painter.startPainting();
    assert.deepEqual(await collect(painter), names.map((_, i) => i < 5 || i === 6));
  } finally {
    for (const [key, value] of Object.entries(before)) if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
});

test('裏の仕事は、カードが舞い降りるあいだ休み、タップで待たせたらすぐに再開する', async () => {
  const before = { document: globalThis.document, requestAnimationFrame: globalThis.requestAnimationFrame, MessageChannel: globalThis.MessageChannel };
  let state = '';                             // カードの目印: '' → is-dropping → is-landed
  globalThis.document = { readyState: 'interactive', querySelector: (query) => (query.includes(':not') ? state !== 'is-landed' : query.endsWith(state) && !!state) || null };
  let frames = 0;
  globalThis.requestAnimationFrame = (callback) => setTimeout(() => { frames++; callback(); }, 2);
  globalThis.MessageChannel = class { constructor() { this.port1 = {}; this.port2 = { postMessage: () => setTimeout(() => this.port1.onmessage()) }; } };
  const done = (promise, ms = 3000) => Promise.race([promise.then(() => true), new Promise((resolve) => { setTimeout(resolve, ms, false).unref(); })]);
  const idle = async (promise) => !await done(promise, 30);
  try {
    const { breathe, heavy, inSteps, landed, setPace } = await import('../js/gacha/pace.js');
    assert.ok(await done(breathe()), 'カードが動き出す前は進める');
    state = 'is-dropping';
    const held = breathe(), later = landed();
    assert.ok(await idle(held), '舞い降りているあいだは休む');
    setPace('awaited');
    assert.ok(await done(held) && await done(later), 'タップされたら、すぐに続ける');
    setPace('aside');
    const calm = landed();
    assert.ok(await idle(calm));
    state = 'is-landed';
    assert.ok(await done(calm), '落ち着いたら、残りを始める');
    setPace('onstage', 400);
    const scene = breathe();
    assert.ok(await idle(scene), '開演直後は手を出さない');
    assert.ok(await done(scene));
    // 上演中の重い仕事は、続けて頼まれても1コマに1つずつ。組み立ても、区切りごとに番を返せる
    const from = frames;
    let asked = 0;
    for (let i = 0; i < 5; i++) await heavy(() => { asked++; });
    assert.ok(frames - from >= 5, `${frames - from}コマで5つ`);
    assert.equal(asked, 0, '上演中は、GPU が追いつくのを待たない（次のコマが、その役をする）');
    assert.equal(await inSteps((function* build() { yield; yield; return '組み上がり'; })()), '組み上がり');
    setPace('aside');
    await heavy(() => { asked++; });
    assert.equal(asked, 1, '開演前は、溜めずに進める');
    await new Promise((resolve) => { setTimeout(resolve, 12); });
    const turn = breathe();
    setPace('onstage', 400);
    assert.ok(await idle(turn), '番を待つあいだに開演したら、もう一度休む');
    assert.ok(await done(turn));
  } finally {
    for (const [key, value] of Object.entries(before)) if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
});

test('上演中に組み上がった走路と発走灯は、今の場面に合わせて隠してから加える', () => {
  const race = /async function openRace\(\) \{[\s\S]*?\n\}/.exec(read('js/gacha/gacha-world.js'))[0];
  assert.ok(race.includes('showView();') && race.indexOf('showView();') < race.indexOf('scene.add('));
  assert.ok(race.indexOf('W.raceG = group;') < race.indexOf('showView();'), '加える物が揃ってから隠す');
});

test('演出を使うのは、年賀状のリンクで開いたときだけ', async () => {
  const before = globalThis.location, { sharedCard } = await import('../js/gacha/shared-card.js');
  try {
    const at = (hash) => { globalThis.location = { hash }; return sharedCard(); };
    assert.equal(at(''), null); assert.equal(at('#id=a'), null);
    assert.equal(at(`#id=a&data=${encodeData({ a: '宛名', g: 0 })}`), null);
    assert.deepEqual(at(`#id=a&data=${encodeData({ a: '宛名' })}`), { a: '宛名' });
  } finally { if (before === undefined) delete globalThis.location; else globalThis.location = before; }
});
