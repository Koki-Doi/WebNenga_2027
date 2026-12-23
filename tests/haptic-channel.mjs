// Apple CAF 仕様の chan チャンクを使った実機試験。モーターへの経路は未確認。
// https://developer.apple.com/library/archive/documentation/MusicAudio/Reference/CAFSpec/CAF_spec/CAF_spec.html
export const halfSeconds = 6;
export const duration = halfSeconds * 2;
const rate = 48000;

// 1打、2打、3打。タップ直後と区間の境目には信号を入れない。
export function beats(secondHalf) {
  const offset = secondHalf ? halfSeconds : 0;
  return [1.5, 3, 3.2, 4.5, 4.7, 4.9].map(t => t + offset);
}

// 'stereo' と 'center' は無信号の読み込み比較用。どの構成でも左右は全サンプル0。
export function buildCaf(layout, secondHalf = false) {
  const labels = { stereo: [1, 2], center: [1, 2, 3], haptic: [1, 2, 45] }[layout];
  if (!Array.isArray(labels)) throw new RangeError('Unknown CAF layout');
  const frameBytes = labels.length * 2;
  const chanSize = 12 + labels.length * 20;
  const sampleBytes = duration * rate * frameBytes;
  const data = new ArrayBuffer(8 + 12 + 32 + 12 + chanSize + 12 + 4 + sampleBytes);
  const view = new DataView(data);
  let pos = 0;
  function tag(s) { for (const c of s) view.setUint8(pos++, c.charCodeAt(0)); }
  function u32(value) { view.setUint32(pos, value); pos += 4; }
  function chunk(name, size) { tag(name); u32(0); u32(size); }
  tag('caff');
  u32(0x00010000); // version 1, flags 0
  chunk('desc', 32);
  view.setFloat64(pos, rate); pos += 8;
  tag('lpcm');
  u32(2); // kCAFLinearPCMFormatFlagIsLittleEndian
  u32(frameBytes); u32(1); u32(labels.length); u32(16);
  chunk('chan', chanSize);
  u32(0); u32(0); u32(labels.length); // UseChannelDescriptions
  for (const label of labels) {
    u32(label);
    pos += 16; // flags, xyz = 0
  }
  chunk('data', 4 + sampleBytes);
  u32(0); // edit count
  if (layout === 'haptic') {
    // 触覚ラベルのチャンネルにだけ80msの包絡つき信号を格納する。
    // 通常の音声に混ぜるデコーダーを考慮し、再生要素は必ずミュートする。
    const length = Math.round(rate * .08);
    for (const time of beats(secondHalf)) {
      const start = Math.round(time * rate);
      for (let i = 0; i < length; i++) {
        const env = Math.sin(Math.PI * i / (length - 1)) ** 2;
        const sample = Math.round(16000 * env * Math.sin(2 * Math.PI * 175 * i / rate));
        view.setInt16(pos + (start + i) * frameBytes + 4, sample, true);
      }
    }
  }
  return data;
}
