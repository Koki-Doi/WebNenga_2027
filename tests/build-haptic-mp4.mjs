// 再生成用。node tests/build-haptic-mp4.mjs [ffmpeg のパス]
// MP4RA の hapt / ahap を使う実験。AHAP 全体を1サンプルとして格納するのは
// この試験の仮定で、Apple の公式多重化手順や Safari の対応を示すものではない。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const u32 = (...numbers) => {
  const buf = Buffer.alloc(4 * numbers.length);
  numbers.forEach((n, i) => buf.writeUInt32BE(n, i * 4));
  return buf;
};
const bytes = s => Buffer.from(s, 'ascii');
function box(tag, ...parts) {
  const content = Buffer.concat(parts);
  return Buffer.concat([u32(content.length + 8), bytes(tag), content]);
}
const full = (tag, flags, ...data) => box(tag, u32(flags), ...data);

function hapticTrack(duration, offset, length) {
  const matrix = u32(65536, 0, 0, 0, 65536, 0, 0, 0, 1 << 30);
  const header = full('tkhd', 3, u32(0, 0, 2, 0, duration, 0, 0, 0, 0), matrix, u32(0, 0));
  const timing = full('mdhd', 0, u32(0, 0, 1000, duration, 0x55c40000)); // und
  const handler = full('hdlr', 0, u32(0), bytes('hapt'), u32(0, 0, 0), bytes('Haptics\0'));
  const data = box('dinf', full('dref', 0, u32(1), full('url ', 1)));
  const table = box('stbl',
    full('stsd', 0, u32(1), box('ahap', u32(0, 1))),
    full('stts', 0, u32(1, 1, duration)),
    full('stsc', 0, u32(1, 1, 1, 1)),
    full('stsz', 0, u32(length, 1)),
    full('stco', 0, u32(1, offset)));
  const media = box('mdia', timing, handler, box('minf', full('nmhd', 0), data, table));
  return box('trak', header, media);
}

const dir = mkdtempSync(join(tmpdir(), 'gacha-haptic-'));
const source = join(dir, 'base.mp4');
try {
  // 一定色の静止映像。振動の時刻を明滅で知らせない。音声トラックなし。
  execFileSync(process.argv[2] || 'ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x97251d:s=256x12:d=24:r=1',
    '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', 'baseline',
    '-level', '3.0', '-g', '4', '-bf', '0', '-crf', '24', '-movie_timescale', '1000', source,
  ], { windowsHide: true });
  const video = readFileSync(source);
  const design = JSON.parse(readFileSync(new URL('../docs/gacha.ahap', import.meta.url), 'utf8'));
  assert(design.Pattern.every(({ Event }) => Event.EventType === 'HapticTransient' && Event.Time < 24));
  const pattern = Buffer.from(JSON.stringify(design));
  // 末尾の moov の直前に触覚データを追加し、既存映像のオフセットを維持する。
  let start = 0;
  while (video.toString('ascii', start + 4, start + 8) !== 'moov') {
    const size = video.readUInt32BE(start);
    assert(size >= 8);
    start += size;
  }
  assert.equal(start + video.readUInt32BE(start), video.length);
  const movie = video.subarray(start + 8);
  assert.equal(movie.toString('ascii', 4, 8), 'mvhd');
  assert.equal(movie.readUInt32BE(20), 1000);
  assert.equal(movie.readUInt32BE(24), 24000);
  movie.writeUInt32BE(3, movie.readUInt32BE(0) - 4); // next_track_ID
  const track = hapticTrack(24000, start + 8, pattern.length);
  const result = Buffer.concat([video.subarray(0, start), box('mdat', pattern), box('moov', movie, track)]);
  writeFileSync(new URL('ios-haptics.mp4', import.meta.url), result);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
