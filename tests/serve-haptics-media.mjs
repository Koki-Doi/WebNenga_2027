// 実機試験専用。引数なしではこのPCからだけアクセスできる。
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

const host = process.argv[2] || '127.0.0.1';
const nic = Object.values(networkInterfaces()).flat().find(n => n.family === 'IPv4' && n.address === host);
if (!nic || !/^(127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(host))
  throw new Error('このPCのLAN用IPv4アドレスを指定してください。');
// 試験の再開時は、前回のポートとパスを指定すると同じQRコードを使える。
const port = Number(process.env.HAPTICS_PORT ?? 0);
const token = process.env.HAPTICS_TOKEN ?? randomBytes(12).toString('hex');
const hours = Number(process.env.HAPTICS_HOURS ?? 12);
if (!Number.isInteger(port) || port < 0 || port > 65535 || !/^[a-f0-9]{12,64}$/.test(token)
    || !Number.isInteger(hours) || hours < 1 || hours > 24)
  throw new Error('ポート、試験用のパス、配信時間を確認してください。');
const prefix = '/' + token;
const trial = process.env.HAPTICS_TRIAL ?? 'mp4';
const html = 'text/html; charset=utf-8';
const trials = {
  menu: [['/tests/ios-haptics-menu.html', html]],
  selection: [['/tests/ios-haptics-selection.html', html]],
  caf: [
    ['/tests/ios-haptics-caf.html', html],
    ['/tests/haptic-channel.mjs', 'text/javascript; charset=utf-8'],
  ],
  mp4: [
    ['/tests/ios-haptics-media.html', html],
    ['/tests/ios-haptics.mp4', 'video/mp4'],
    ['/docs/gacha.ahap', 'application/octet-stream'],
  ],
};
if (!Object.hasOwn(trials, trial)) throw new Error('HAPTICS_TRIAL の候補 ' + Object.keys(trials).join(', '));
const routes = trials[trial];
const files = new Map(routes.map(([path, type]) => [prefix + path, { type, data: readFileSync(new URL('..' + path, import.meta.url)) }]));
const address = ip => ip.split('.').reduce((n, b) => (n << 8) | Number(b), 0);
const subnet = ip => address(ip) & address(nic.netmask);
const server = createServer((req, res) => {
  if (!['GET', 'HEAD'].includes(req.method) || subnet(req.socket.remoteAddress) !== subnet(host)
    || req.headers.host !== host + ':' + server.address().port) return res.writeHead(404).end();
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.url === prefix || req.url === prefix + '/')
    return res.writeHead(302, { Location: prefix + routes[0][0] }).end();
  const file = files.get(req.url);
  if (!file) return res.writeHead(404).end();
  if (req.socket.remoteAddress !== host)
    res.on('finish', () => console.log('LAN', req.method, file.type, res.statusCode));
  res.setHeader('Content-Type', file.type);
  res.setHeader('Accept-Ranges', 'bytes');
  const sources = trial === 'caf' ? "media-src blob:; script-src 'self' 'unsafe-inline'"
    : trial === 'mp4' ? "media-src 'self'; script-src 'unsafe-inline'" : "script-src 'unsafe-inline'";
  res.setHeader('Content-Security-Policy', `default-src 'none'; ${sources}; style-src 'unsafe-inline'; frame-ancestors 'none'`);
  let { data } = file;
  if (req.headers.range) {
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    if (range) {
      const start = Number(range[1]);
      const end = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
      if (start > end) return res.writeHead(416, { 'Content-Range': 'bytes */' + data.length }).end();
      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${data.length}`);
      data = data.subarray(start, end + 1);
    }
  }
  res.setHeader('Content-Length', data.length);
  res.end(data);
});
server.listen(port, host, () => {
  console.log(`http://${host}:${server.address().port}${prefix}/`);
  console.log(`試験用の${files.size}ファイルだけを配信します。${hours}時間後に終了します。`);
});
setTimeout(() => server.close(), hours * 3600000).unref();
