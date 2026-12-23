// ハプティックデザインツールを、このPCと同じWi-Fiの端末へ配信する。外部のパッケージは使わない。
//
// 使い方: node tools/haptic-designer/serve.mjs [PCのIPv4アドレス] [動画フォルダ]
//   アドレスを省くと、このPCのブラウザーだけで開ける。
//   iPhoneで試すときは、Wi-Fiにつながっているアドレス（例 192.168.1.6）を渡す。
//   動画フォルダを省くと、リポジトリの movie フォルダを使う。
//   ポートは環境変数 HAPTIC_PORT で変えられる（既定 8062）。
//   URLの合言葉は起動のたびに変わる。起動し直しても同じURLを使い続けたいときは、
//   環境変数 HAPTIC_TOKEN に前回の合言葉を渡す。
import { createHash, randomInt } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { normalizeDesign, serialize } from './haptic-track.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const PAGE = '/tools/haptic-designer/';
const API = PAGE + 'api/';
// 配信するファイルはこの6つだけ。リポジトリのほかのファイルには届かない。
const FILES = new Map([
  [PAGE, 'tools/haptic-designer/index.html'],
  [PAGE + 'designer.css', 'tools/haptic-designer/designer.css'],
  [PAGE + 'designer.js', 'tools/haptic-designer/designer.js'],
  [PAGE + 'haptic-track.js', 'tools/haptic-designer/haptic-track.js'],
  [PAGE + 'haptic-video.js', 'tools/haptic-designer/haptic-video.js'],
  ['/js/speaker-haptics.js', 'js/speaker-haptics.js'],
]);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
};
const VIDEO = /\.(mp4|m4v|mov|webm)$/i;
const MAX_DESIGN = 512 * 1024;
const MAX_REPORT = 2048;
const REPORTS_PER_MINUTE = 120;
const LIFETIME = 12 * 3600 * 1000;
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; media-src 'self' blob:; connect-src 'self'; "
  + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const bits = ip => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) ? ip.split('.').reduce((n, part) => (n << 8) | Number(part), 0) : NaN;
export function sameSubnet(a, b, mask) {
  return !Number.isNaN(bits(a)) && !Number.isNaN(bits(b)) && (bits(a) & bits(mask)) === (bits(b) & bits(mask));
}

// 自分で決める合言葉は、当てずっぽうで当たらない長さに限る。
export const validToken = text => typeof text === 'string' && /^[a-z0-9]{10,64}$/.test(text);

// 保存されているデザインの版。内容から求めるので、同じ内容なら同じ版になる。
const tagOf = data => '"' + createHash('sha256').update(data).digest('hex').slice(0, 16) + '"';

// 記録に出す文字列から、行を分ける文字と、文字の向きを変える文字を除く。
// JSONにした文字列では、改行などはすでに逆斜線つきの表記に変わっている。残るのは U+007F〜U+009F、U+2028〜U+202E、U+2066〜U+2069。
const hidden = code => (code >= 0x7f && code <= 0x9f) || (code >= 0x2028 && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069);
const oneLine = text => Array.from(text).filter(letter => !hidden(letter.codePointAt(0))).join('');

// 本文を上限つきで読む。上限を超えたら null。
async function bodyOf(req, limit) {
  if (Number(req.headers['content-length']) > limit) return null;
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

// 要求された範囲。指定がなければ null、満たせない範囲なら false。
function rangeOf(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : false;
}

// host はこのPCのIPv4アドレス、netmask はそのサブネットマスク、token はURLに入れる合言葉。
export function createDesignerServer({ host, netmask, token, mediaDir, log = () => {} }) {
  const prefix = '/' + token;
  const refuse = (res, status = 404) => void res.writeHead(status).end();

  async function videos() {
    try {
      const entries = await readdir(mediaDir, { withFileTypes: true });
      return entries.filter(entry => entry.isFile() && VIDEO.test(entry.name)).map(entry => entry.name).sort();
    } catch {
      return [];
    }
  }
  async function sendVideo(req, res, name) {
    const file = join(mediaDir, name), { size } = await stat(file);
    const range = rangeOf(req.headers.range, size);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', TYPES[extname(name).toLowerCase()]);
    if (range === false) return void res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    const { start, end } = range ?? { start: 0, end: size - 1 };
    res.setHeader('Content-Length', end - start + 1);
    if (range) res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    res.writeHead(range ? 206 : 200);
    if (req.method === 'HEAD' || !size) return void res.end();
    // iPhoneは範囲を細かく取り直し、途中で切断する。読み込みもそこで止める。
    pipeline(createReadStream(file, { start, end }), res, () => {});
  }
  async function saveDesign(req, res, file, name, origin) {
    // ほかのサイトのページから書き換えられないようにする。
    if (req.headers.origin && req.headers.origin !== 'http://' + origin) return refuse(res, 403);
    const body = await bodyOf(req, MAX_DESIGN);
    if (body === null) return refuse(res, 413);
    let design;
    try {
      design = normalizeDesign(JSON.parse(body));
    } catch {
      return refuse(res, 400);
    }
    // 画面が読み込んだ後にほかの端末が保存していたら、上書きせずにいまの版を知らせる。
    const current = await readFile(file).then(tagOf, () => null);
    if ((req.headers['if-match'] ?? null) !== current) return void res.writeHead(412, current ? { ETag: current } : {}).end();
    // 検証して整えた内容だけを書く。書きかけのファイルを残さないよう、別名で書いてから置き換える。
    const text = serialize({ ...design, video: name });
    await writeFile(file + '.tmp', text);
    await rename(file + '.tmp', file);
    res.writeHead(204, { ETag: tagOf(text) }).end();
  }
  // 画面から届いた動作の報告を、PCの画面に1行で出す。iPhoneで起きたことをPCで確かめるためのもので、
  // ファイルには残さない。送り元ごとに1分あたりの件数を限り、記録があふれないようにする。
  const reported = new Map();
  async function takeReport(req, res, remote, origin) {
    if (req.headers.origin && req.headers.origin !== 'http://' + origin) return refuse(res, 403);
    const minute = Math.floor(Date.now() / 60000), seen = reported.get(remote);
    const count = seen?.minute === minute ? seen.count + 1 : 1;
    reported.set(remote, { minute, count });
    if (count > REPORTS_PER_MINUTE) return refuse(res, 429);
    const body = await bodyOf(req, MAX_REPORT);
    if (body === null) return refuse(res, 413);
    let line;
    try {
      const { event, detail } = JSON.parse(body);
      if (typeof event !== 'string' || !/^[a-z][a-z-]{0,23}$/.test(event)) throw new TypeError('event');
      line = event + ' ' + oneLine(JSON.stringify(detail ?? {})).slice(0, 800);
    } catch {
      return refuse(res, 400);
    }
    log((remote === host ? 'このPC' : '端末') + 'の報告 ' + line);
    res.writeHead(204).end();
  }
  async function handle(req, res) {
    const remote = req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? '';
    const origin = host + ':' + server.address().port;
    const url = req.url ?? '';
    // 別のネットワークからの要求、名前を偽った要求、合言葉のない要求には、何があるかも明かさない。
    if (!sameSubnet(remote, host, netmask) || req.headers.host !== origin
      || !(url === prefix || url.startsWith(prefix + '/'))) return refuse(res);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const path = url.slice(prefix.length).split('?')[0];
    const reading = req.method === 'GET' || req.method === 'HEAD';
    if (path === '' || path === '/') return void res.writeHead(reading ? 302 : 404, { Location: prefix + PAGE }).end();

    const file = FILES.get(path);
    if (file) {
      if (!reading) return refuse(res);
      const data = await readFile(join(REPO, file));
      res.writeHead(200, {
        'Content-Type': TYPES[extname(file)],
        'Content-Length': data.length,
        'Content-Security-Policy': CSP,
      });
      if (path === PAGE) log(remote === host ? 'このPCがページを開きました。' : '同じWi-Fiの端末がページを開きました。');
      return void res.end(req.method === 'HEAD' ? undefined : data);
    }
    if (!path.startsWith(API)) return refuse(res);

    const [kind, encoded, ...rest] = path.slice(API.length).split('/');
    if (kind === 'media' && encoded === undefined) {
      if (!reading) return refuse(res);
      const list = await Promise.all((await videos()).map(async name => ({ name, size: (await stat(join(mediaDir, name))).size })));
      return void res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ videos: list }));
    }
    if (kind === 'report' && encoded === undefined) {
      return req.method === 'POST' ? takeReport(req, res, remote, origin) : refuse(res);
    }
    // 名前は動画フォルダの一覧と照合する。一覧にない名前では、ファイルに一切触れない。
    let name = '';
    try { name = decodeURIComponent(encoded ?? ''); } catch { /* 壊れた符号 */ }
    if (rest.length || !(await videos()).includes(name)) return refuse(res);
    if (kind === 'media' && reading) return sendVideo(req, res, name);
    if (kind !== 'design') return refuse(res);
    const design = join(mediaDir, name + '.haptic.json');
    if (req.method === 'PUT') return saveDesign(req, res, design, name, origin);
    if (!reading) return refuse(res);
    let text;
    // まだ保存していない動画は誤りではないので、「内容なし」で答える。
    try { text = await readFile(design); } catch { return refuse(res, 204); }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': text.length, ETag: tagOf(text) })
      .end(req.method === 'HEAD' ? undefined : text);
  }

  const server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (res.headersSent) res.destroy();
      else refuse(res, 500);
    });
  });
  return server;
}

const isPrivate = ip => /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

// このファイルを直接実行したときだけ配信を始める。テストからは createDesignerServer を使う。
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const host = /^\d+(\.\d+){3}$/.test(args[0] ?? '') ? args.shift() : '127.0.0.1';
  const mediaDir = resolve(args[0] ?? join(REPO, 'movie'));
  const nics = Object.values(networkInterfaces()).flat().filter(nic => nic.family === 'IPv4');
  const nic = nics.find(candidate => candidate.address === host);
  const lan = nics.filter(candidate => !candidate.internal && isPrivate(candidate.address)).map(candidate => candidate.address);
  if (!nic || !isPrivate(host)) {
    console.error(`${host} は、このPCの家庭内・社内ネットワーク用のアドレスではありません。使えるアドレス: ${lan.join(', ') || 'なし'}`);
    process.exit(1);
  }
  const port = Number(process.env.HAPTIC_PORT ?? 8062);
  const fixed = process.env.HAPTIC_TOKEN;
  if (fixed !== undefined && !validToken(fixed)) {
    console.error('HAPTIC_TOKEN は、英小文字と数字で10文字以上64文字以下にしてください。');
    process.exit(1);
  }
  // 読み間違えやすい文字（0とo、1とlとi）を除いた10文字。
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const token = fixed ?? Array.from({ length: 10 }, () => letters[randomInt(letters.length)]).join('');
  const stamp = text => console.log(new Date().toLocaleTimeString('ja-JP') + ' ' + text);
  const server = createDesignerServer({ host, netmask: nic.netmask, token, mediaDir, log: stamp });
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE'
      ? `ポート ${port} は使用中です。環境変数 HAPTIC_PORT で別の番号を指定してください。`
      : error.message);
    process.exit(1);
  });
  server.listen(port, host, async () => {
    let count = 0;
    try { count = (await readdir(mediaDir)).filter(name => VIDEO.test(name)).length; } catch { /* フォルダがない */ }
    console.log(`ハプティックデザインツール
  開くURL      http://${host}:${port}/${token}/
  動画フォルダ ${mediaDir}（動画 ${count}本）
  終了         Ctrl+C（12時間たつと自動で終了します）`);
    console.log(host === '127.0.0.1'
      ? `  このURLは、このPCでだけ開けます。iPhoneで試すときは、Wi-Fiのアドレスを付けて起動し直してください。\n  例: node tools/haptic-designer/serve.mjs ${lan[0] ?? '192.168.x.x'}`
      : '  同じWi-Fiにつないだ iPhone の Safari でも、同じURLを開けます。');
  });
  setTimeout(() => {
    stamp('12時間たったので終了します。');
    server.close();
    server.closeAllConnections();
  }, LIFETIME).unref();
}
