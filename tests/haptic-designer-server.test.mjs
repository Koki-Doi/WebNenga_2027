import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizeDesign, serialize } from '../tools/haptic-designer/haptic-track.js';
import { createDesignerServer, sameSubnet, validToken } from '../tools/haptic-designer/serve.mjs';

const TOKEN = 'testtoken23';
const PAGE = `/${TOKEN}/tools/haptic-designer/`;
const CLIP = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);

// 一時フォルダに動画の代わりのファイルを置き、このPCだけに配信する。
async function serve(t) {
  const mediaDir = await mkdtemp(join(tmpdir(), 'haptic-designer-'));
  await writeFile(join(mediaDir, 'clip.mp4'), CLIP);
  await writeFile(join(mediaDir, '年賀 2027.MOV'), CLIP.subarray(0, 10));
  await writeFile(join(mediaDir, 'notes.txt'), 'x');
  await writeFile(join(mediaDir, 'other.mp4.haptic.json'), '{}');
  await mkdir(join(mediaDir, 'folder.mp4'));
  const opened = [];
  const server = createDesignerServer({ host: '127.0.0.1', netmask: '255.0.0.0', token: TOKEN, mediaDir, log: line => opened.push(line) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(mediaDir, { recursive: true, force: true });
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  // fetch はパスの .. を送る前に畳むので、生のパスや偽の Host は http.request で送る。
  const raw = (path, headers = {}) => new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port: server.address().port, path, headers }, res => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject).end();
  });
  return { mediaDir, opened, base, raw, get: (path, init) => fetch(base + path, { redirect: 'manual', ...init }) };
}

test('同じネットワークの端末だけを通す', () => {
  assert.equal(sameSubnet('192.168.1.77', '192.168.1.6', '255.255.255.0'), true);
  assert.equal(sameSubnet('192.168.2.77', '192.168.1.6', '255.255.255.0'), false);
  assert.equal(sameSubnet('203.0.113.9', '192.168.1.6', '255.255.255.0'), false);
  assert.equal(sameSubnet('127.0.0.1', '127.0.0.1', '255.0.0.0'), true);
  for (const odd of ['', '::1', 'fe80::1', '192.168.1', 'localhost']) {
    assert.equal(sameSubnet(odd, '192.168.1.6', '255.255.255.0'), false, odd);
  }
});

test('ページと5つの部品だけを配信し、ページを開いた端末を記録する', async t => {
  const s = await serve(t);
  const page = await s.get(PAGE);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /^text\/html/);
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'.*script-src 'self'/);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.match(await page.text(), /ハプティックデザインツール/);
  assert.deepEqual(s.opened, ['このPCがページを開きました。']);
  for (const [path, type] of [
    [PAGE + 'designer.css', /^text\/css/], [PAGE + 'designer.js', /^text\/javascript/],
    [PAGE + 'haptic-track.js', /^text\/javascript/], [PAGE + 'haptic-video.js', /^text\/javascript/],
    [`/${TOKEN}/js/speaker-haptics.js`, /^text\/javascript/],
  ]) {
    const response = await s.get(path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), type);
  }
  for (const path of ['/' + TOKEN, `/${TOKEN}/`]) {
    const short = await s.get(path);
    assert.equal(short.status, 302);
    assert.equal(short.headers.get('location'), PAGE);
  }
});

test('合言葉のないURLと、一覧にないファイルは404にする', async t => {
  const s = await serve(t);
  for (const path of [
    '/', '/wrong/tools/haptic-designer/', '/tools/haptic-designer/', `/${TOKEN}x/tools/haptic-designer/`,
    `/${TOKEN}/package.json`, `/${TOKEN}/README.md`, `/${TOKEN}/js/haptics.js`, PAGE + 'serve.mjs', PAGE + 'README.md',
    PAGE + '../../README.md', PAGE + '..%2f..%2fREADME.md', `/${TOKEN}/js/../README.md`, PAGE + 'api/', PAGE + 'api/other',
  ]) {
    assert.equal(await s.raw(path), 404, path);
  }
  assert.equal((await s.get(PAGE, { method: 'POST' })).status, 404);
});

test('URLの名前を偽った要求は断る', async t => {
  const s = await serve(t);
  assert.equal(await s.raw(PAGE), 200);
  assert.equal(await s.raw(PAGE, { Host: 'attacker.example' }), 404);
  assert.equal(await s.raw(PAGE, { Host: '127.0.0.1' }), 404);
  assert.equal(await s.raw(PAGE, { Host: 'localhost:' + new URL(s.base).port }), 404);
});

test('動画フォルダの動画だけを一覧にする', async t => {
  const s = await serve(t);
  const response = await s.get(PAGE + 'api/media');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { videos: [{ name: 'clip.mp4', size: 1000 }, { name: '年賀 2027.MOV', size: 10 }] });
});

test('動画は範囲を指定して取り出せる', async t => {
  const s = await serve(t);
  const url = PAGE + 'api/media/clip.mp4';
  const whole = await s.get(url);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('accept-ranges'), 'bytes');
  assert.equal(whole.headers.get('content-type'), 'video/mp4');
  assert.deepEqual(new Uint8Array(await whole.arrayBuffer()), CLIP);
  for (const [range, start, end] of [['bytes=100-199', 100, 199], ['bytes=990-', 990, 999], ['bytes=-5', 995, 999], ['bytes=0-0', 0, 0], ['bytes=900-5000', 900, 999]]) {
    const part = await s.get(url, { headers: { Range: range } });
    assert.equal(part.status, 206, range);
    assert.equal(part.headers.get('content-range'), `bytes ${start}-${end}/1000`);
    assert.equal(part.headers.get('content-length'), String(end - start + 1));
    assert.deepEqual(new Uint8Array(await part.arrayBuffer()), CLIP.subarray(start, end + 1));
  }
  for (const range of ['bytes=1000-', 'bytes=5-2', 'bytes=-0']) {
    const beyond = await s.get(url, { headers: { Range: range } });
    assert.equal(beyond.status, 416, range);
    assert.equal(beyond.headers.get('content-range'), 'bytes */1000');
  }
  const head = await s.get(url, { method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), '1000');
  const named = await s.get(PAGE + 'api/media/' + encodeURIComponent('年賀 2027.MOV'));
  assert.equal(named.headers.get('content-type'), 'video/quicktime');
  assert.equal((await named.arrayBuffer()).byteLength, 10);
});

test('動画フォルダの一覧にない名前では、動画もデザインも読み書きできない', async t => {
  const s = await serve(t);
  for (const name of ['notes.txt', 'missing.mp4', 'folder.mp4', 'other.mp4.haptic.json', '..%2Fclip.mp4', '%2e%2e%2f%2e%2e%2fpackage.json', 'clip.mp4/extra', '%E0%A4%A']) {
    assert.equal(await s.raw(PAGE + 'api/media/' + name), 404, name);
    assert.equal(await s.raw(PAGE + 'api/design/' + name), 404, name);
    assert.equal((await s.get(PAGE + 'api/design/' + name, { method: 'PUT', body: '{}' })).status, 404, name);
  }
  assert.equal((await s.get(PAGE + 'api/media/clip.mp4', { method: 'PUT', body: 'x' })).status, 404);
  assert.equal((await s.get(PAGE + 'api/design/clip.mp4', { method: 'DELETE' })).status, 404);
  // 一覧にある動画でまだ保存していないデザインは、誤りではなく「内容なし」。
  const none = await s.get(PAGE + 'api/design/clip.mp4');
  assert.equal(none.status, 204);
  assert.equal(await none.text(), '');
});

test('デザインは検証して整えた内容だけを、動画の隣に保存する', async t => {
  const s = await serve(t);
  const url = PAGE + 'api/design/clip.mp4', file = join(s.mediaDir, 'clip.mp4.haptic.json');
  const input = { video: 'ほかの名前.mp4', duration: 12, tone: { hz: 80, drive: 0 }, offsetMs: -40, beats: [[2, .5], [.3334, 3]], extra: 'x' };
  const first = await s.get(url, { method: 'PUT', body: JSON.stringify(input) });
  assert.equal(first.status, 204);
  const expected = serialize(normalizeDesign({ ...input, video: 'clip.mp4' }));
  assert.equal(await readFile(file, 'utf8'), expected);
  assert.doesNotMatch(expected, /extra/);
  const saved = await s.get(url);
  assert.equal(saved.status, 200);
  const version = saved.headers.get('etag');
  assert.match(version, /^"[0-9a-f]{16}"$/);
  assert.equal(first.headers.get('etag'), version);
  assert.deepEqual(await saved.json(), JSON.parse(expected));

  // 壊れた内容、大きすぎる内容、ほかのサイトからの要求では、保存済みのファイルを変えない。
  for (const [body, status, headers] of [
    ['{', 400], ['{"beats":"x"}', 400], ['[]', 400], [JSON.stringify({ beats: [[-1, 1]] }), 400],
    [' '.repeat(513 * 1024), 413], ['{}', 403, { Origin: 'http://attacker.example' }],
  ]) {
    const response = await s.get(url, { method: 'PUT', body, headers: { 'If-Match': version, ...headers } });
    assert.equal(response.status, status, body.slice(0, 20));
    assert.equal(await readFile(file, 'utf8'), expected);
  }
  const next = await s.get(url, { method: 'PUT', body: '{"beats":[[1,1]]}', headers: { Origin: s.base, 'If-Match': version } });
  assert.equal(next.status, 204);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).beats, [[1, 1]]);
  assert.notEqual(next.headers.get('etag'), version);
});

test('ほかの端末が先に保存していたら上書きせず、いまの版を知らせる', async t => {
  const s = await serve(t);
  const url = PAGE + 'api/design/clip.mp4', file = join(s.mediaDir, 'clip.mp4.haptic.json');
  const put = (beats, version) => s.get(url, { method: 'PUT', body: JSON.stringify({ beats }), headers: version ? { 'If-Match': version } : {} });
  // PCとiPhoneが、どちらもデザインのない状態から始める。
  const pc = await put([[1, 1]]);
  assert.equal(pc.status, 204);
  const phone = await put([[9, .3]]);
  assert.equal(phone.status, 412);
  assert.equal(phone.headers.get('etag'), pc.headers.get('etag'));
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).beats, [[1, 1]]);
  // PCがさらに進めた後、iPhoneが古い版のまま保存しようとする。
  const pcAgain = await put([[1, 1], [2, 1]], pc.headers.get('etag'));
  assert.equal(pcAgain.status, 204);
  assert.equal((await put([[9, .3]], pc.headers.get('etag'))).status, 412);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).beats, [[1, 1], [2, 1]]);
  // 最新の版を受け取ってからなら保存できる。上書きを選んだときも、知らされた版を付けて送る。
  assert.equal((await put([[9, .3]], pcAgain.headers.get('etag'))).status, 204);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).beats, [[9, .3]]);
  // ファイルを消した後は、版を付けた保存を断り、版なしの保存を受け付ける。
  await rm(file);
  const gone = await put([[3, 1]], pcAgain.headers.get('etag'));
  assert.equal(gone.status, 412);
  assert.equal(gone.headers.get('etag'), null);
  assert.equal((await put([[3, 1]])).status, 204);
});

test('自分で決める合言葉は、英小文字と数字の10文字以上だけを受け付ける', () => {
  for (const good of ['4hqt563bzv', 'a'.repeat(64), '0123456789']) assert.equal(validToken(good), true, good);
  for (const bad of ['', 'short', 'a'.repeat(65), 'UPPERCASE12', 'with space1', 'slash/1234567', '../../etc12', undefined, 1234567890]) {
    assert.equal(validToken(bad), false, String(bad));
  }
});

test('画面からの動作報告は、PCの記録に1行で出す', async t => {
  const s = await serve(t);
  const api = PAGE + 'api/report';
  const send = (body, headers = {}) => s.get(api, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers });

  assert.equal((await send({ event: 'play', detail: { scheduled: 12, skipped: 0, text: '準備ができました。' } })).status, 204);
  assert.deepEqual(s.opened, ['このPCの報告 play {"scheduled":12,"skipped":0,"text":"準備ができました。"}']);

  // 改行や向きを変える文字で、記録の行を偽れない。
  s.opened.length = 0;
  assert.equal((await send({ event: 'status', detail: { text: 'a\n9:00:00 端末がページを開きました。\u202e\u2028b' } })).status, 204);
  assert.equal(s.opened.length, 1);
  assert.equal(/[\n\r\u2028\u202e]/.test(s.opened[0]), false);
  assert.match(s.opened[0], /^このPCの報告 status \{"text":"a\\n9:00:00/);

  // 長い報告は切り詰める。
  s.opened.length = 0;
  assert.equal((await send({ event: 'error', detail: { message: 'x'.repeat(1500) } })).status, 204);
  assert.ok(s.opened[0].length < 850, String(s.opened[0].length));

  s.opened.length = 0;
  assert.equal((await send({ event: 'Play', detail: {} })).status, 400, '大文字の名前');
  assert.equal((await send({ event: 'a b', detail: {} })).status, 400, '空白のある名前');
  assert.equal((await send({ detail: {} })).status, 400, '名前なし');
  assert.equal((await send('{')).status, 400, '壊れたJSON');
  assert.equal((await send({ event: 'big', detail: { text: 'x'.repeat(3000) } })).status, 413);
  assert.equal((await send({ event: 'play' }, { Origin: 'http://evil.example' })).status, 403);
  assert.equal((await s.get(api)).status, 404, '読み出しはできない');
  assert.equal((await s.get(api + '/x', { method: 'POST', body: '{}' })).status, 404);
  assert.deepEqual(s.opened, []);
});

test('動作報告は、送り元ごとに1分あたり120件までに限る', async t => {
  const s = await serve(t);
  const send = () => s.get(PAGE + 'api/report', { method: 'POST', body: '{"event":"tick"}' });
  const statuses = [];
  for (let i = 0; i < 125; i++) statuses.push((await send()).status);
  // 分の境目をまたぐと数え直すので、断られた件数は0件か5件になる。
  const refused = statuses.filter(status => status === 429).length;
  assert.ok(refused === 5 || refused === 0, String(refused));
  assert.equal(statuses.filter(status => status === 204).length, 125 - refused);
  assert.equal(s.opened.length, 125 - refused);
});
