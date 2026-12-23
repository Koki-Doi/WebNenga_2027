import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCaf } from './haptic-channel.mjs';

// CAF のチャンク長から独立にレイアウトとPCMの先頭を求める。
function inspect(layout, second, labels) {
  const file = Buffer.from(buildCaf(layout, second));
  assert.equal(file.toString('ascii', 0, 4), 'caff');
  assert.equal(file.readUInt32BE(4), 0x10000);
  const chunks = {};
  let offset = 8;
  while (offset < file.length) {
    const type = file.toString('ascii', offset, offset + 4);
    const size = Number(file.readBigUInt64BE(offset + 4));
    offset += 12;
    chunks[type] = file.subarray(offset, offset + size);
    offset += size;
  }
  assert.equal(offset, file.length);
  const { desc, chan, data } = chunks;
  assert.equal(desc.readDoubleBE(), 48000);
  assert.equal(desc.toString('ascii', 8, 12), 'lpcm');
  assert.deepEqual([12, 16, 20, 24, 28].map(i => desc.readUInt32BE(i)),
    [2, 2 * labels.length, 1, labels.length, 16]);
  assert.equal(chan.length, 12 + 20 * labels.length);
  assert.equal(chan.readBigUInt64BE(), 0n);
  assert.equal(chan.readUInt32BE(8), labels.length);
  assert.deepEqual(labels.map((_, i) => chan.readUInt32BE(12 + i * 20)), labels);
  assert.equal(data.readUInt32BE(), 0);
  assert.equal(data.length, 4 + 48000 * 12 * labels.length * 2);
  return data.subarray(4);
}

test('比較用CAFは左右のみ、左右と中央のどちらも全サンプル無信号', () => {
  for (const [layout, labels] of [['stereo', [1, 2]], ['center', [1, 2, 3]]]) {
    const pcm = inspect(layout, false, labels);
    assert(pcm.equals(Buffer.alloc(pcm.length)));
  }
});

for (const second of [false, true]) {
  test('左右の信号は全て0で、触覚ラベル45の' + (second ? '後半' : '前半') + 'にだけ6打入る', () => {
    const pcm = inspect('haptic', second, [1, 2, 45]);
    const peaks = [];
    for (let ms = 0; ms < 12000; ms++) {
      let peak = 0;
      for (let i = ms * 48; i < (ms + 1) * 48; i++) {
        if (pcm.readUInt32LE(i * 6) !== 0) assert.fail('左右に信号あり: frame ' + i);
        peak = Math.max(peak, Math.abs(pcm.readInt16LE(i * 6 + 4)));
      }
      peaks.push(peak);
    }
    const expected = [1500, 3000, 3200, 4500, 4700, 4900].map(ms => ms + (second ? 6000 : 0));
    const starts = peaks.flatMap((peak, i) => peak && !peaks[i - 1] ? [i] : []);
    assert.deepEqual(starts, expected);
    assert.equal(peaks.filter(Boolean).length, 6 * 80);
    assert(Math.max(...peaks) <= 16000);
  });
}
