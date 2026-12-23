import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// この試験用の小さなMP4に限定。ボックスの位置とサンプル表からペイロードを読む。
function boxes(data, name) {
  const found = [];
  for (let offset = 0; offset < data.length;) {
    const size = data.readUInt32BE(offset);
    assert(size >= 8 && offset + size <= data.length);
    if (data.toString('ascii', offset + 4, offset + 8) === name)
      found.push(data.subarray(offset + 8, offset + size));
    offset += size;
  }
  return found;
}
function one(data, name) {
  const matches = boxes(data, name);
  assert.equal(matches.length, 1, name);
  return matches[0];
}

test('触覚試験用MP4には映像と触覚だけが入り、サンプル表からガチャの無音23打を復元できる', () => {
  const file = readFileSync(new URL('ios-haptics.mp4', import.meta.url));
  const design = JSON.parse(readFileSync(new URL('../docs/gacha.ahap', import.meta.url), 'utf8'));
  const tracks = boxes(one(file, 'moov'), 'trak');
  const media = tracks.map(track => one(track, 'mdia'));
  assert.deepEqual(media.map(m => one(m, 'hdlr').toString('ascii', 8, 12)), ['vide', 'hapt']);
  assert.equal(one(tracks[1], 'tkhd').readUInt32BE(0) & 3, 3);
  const header = one(media[1], 'mdhd');
  assert.equal(header.readUInt32BE(12), 1000);
  assert.equal(header.readUInt32BE(16), 24000);
  const table = one(one(media[1], 'minf'), 'stbl');
  assert.equal(one(one(table, 'stsd').subarray(8), 'ahap').readUInt16BE(6), 1);
  const time = one(table, 'stts');
  assert.equal(time.readUInt32BE(8), 1);
  assert.equal(time.readUInt32BE(12), 24000);
  const offset = one(table, 'stco').readUInt32BE(8);
  const size = one(table, 'stsz').readUInt32BE(4);
  const sample = file.subarray(offset, offset + size);
  assert(boxes(file, 'mdat').some(data => data.equals(sample)));
  const embedded = JSON.parse(sample.toString('utf8'));
  assert.deepEqual(embedded, design);
  assert.equal(embedded.Pattern.length, 23);
  assert(embedded.Pattern.every(({ Event }) => Event.EventType === 'HapticTransient'));
  assert.equal(embedded.Pattern.at(-1).Event.Time, 22.33);
});
