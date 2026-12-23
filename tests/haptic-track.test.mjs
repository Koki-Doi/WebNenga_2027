import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TONE, render } from '../js/speaker-haptics.js';
import {
  FORMAT, analyze, beatsFromAhap, encodeWav, normalizeDesign, pickBeats, planOf, renderTrack, serialize, toAhap,
} from '../tools/haptic-designer/haptic-track.js';

const RATE = 44100;
const gacha = () => JSON.parse(readFileSync(new URL('../docs/gacha.ahap', import.meta.url), 'utf8'));

test('デザインは時刻順に並べ、同じ時刻の重複と範囲外の値を整える', () => {
  const design = normalizeDesign({
    video: 'clip.mp4', duration: 12.5, tone: { hz: 80, drive: 0 }, offsetMs: 40,
    beats: [[2, .5], [.3334, 3], [2.0004, .9], [1, 0]],
  });
  assert.deepEqual(design, {
    format: FORMAT, video: 'clip.mp4', duration: 12.5, tone: { hz: 80, drive: 0 }, offsetMs: 40,
    beats: [[.333, 1], [1, .05], [2, .9]],
  });
  assert.deepEqual(normalizeDesign().beats, []);
  assert.deepEqual(normalizeDesign({ tone: { hz: 5, drive: 99 } }).tone, TONE);
  assert.equal(normalizeDesign({ offsetMs: 9000 }).offsetMs, 500);
});

test('壊れたデザインは受け付けない', () => {
  for (const broken of [null, [], { beats: 'x' }, { beats: [[1]] }, { beats: [['1', .5]] }, { beats: [[-1, .5]] }, { beats: [[NaN, 1]] }]) {
    assert.throws(() => normalizeDesign(broken), TypeError);
  }
});

test('保存用の文字列は打点を1行ずつに並べ、読み戻すと同じデザインになる', () => {
  const design = normalizeDesign({ video: 'a "beats": [] b.mp4', duration: 3, offsetMs: -20, beats: [[.5, 1], [2, .3]] });
  const text = serialize(design);
  assert.deepEqual(normalizeDesign(JSON.parse(text)), design);
  assert.match(text, /"beats": \[\n {4}\[0\.5,1\],\n {4}\[2,0\.3\]\n {2}\]\n\}\n$/);
  const empty = normalizeDesign({ video: 'x.mp4' });
  assert.deepEqual(normalizeDesign(JSON.parse(serialize(empty))), empty);
});

test('120ms未満の打点は連打にまとめ、次のまとまりの開始を添える', () => {
  assert.deepEqual(planOf([[1, .9], [1.082, .4], [1.3, .3], [5, 1]]), [
    { time: 1, beats: [[0, .9], [82, .4]], until: 300 },
    { time: 1.3, beats: [[0, .3]], until: 3700 },
    { time: 5, beats: [[0, 1]], until: Infinity },
  ]);
  assert.deepEqual(planOf([]), []);
  // ちょうど120ms離れた打点は別のまとまり。5.02 - 4.9 は計算上0.12をわずかに下回る。
  assert.equal(planOf([[4.9, 1], [5.02, .6]]).length, 2);
  assert.equal(planOf([[4.9, 1], [5.019, .6]]).length, 1);
});

test('ガチャの設計データを読み込むと18のまとまり・23打になり、書き出しても時刻と強さが変わらない', () => {
  const beats = normalizeDesign({ beats: beatsFromAhap(gacha()) }).beats;
  assert.equal(beats.length, 23);
  const plan = planOf(beats);
  assert.equal(plan.length, 18);
  assert.deepEqual(plan.find(group => group.time === 17.33).beats, [[0, 1], [98, .6], [170, .4]]);
  assert.deepEqual(normalizeDesign({ beats: beatsFromAhap(toAhap({ beats })) }).beats, beats);
  assert.throws(() => beatsFromAhap({}), TypeError);
});

test('書き出す波形は動画と同じ長さで、近い打点の余韻を次の打点の手前で切る', () => {
  const design = normalizeDesign({ duration: 3, beats: [[.5, 1], [.7, .3], [2, .3]] });
  const track = renderTrack(RATE, design);
  assert.equal(track.length, 3 * RATE);
  const peak = (from, to) => {
    let max = 0;
    for (let n = Math.round(from * RATE); n < Math.round(to * RATE); n++) max = Math.max(max, Math.abs(track[n]));
    return max;
  };
  assert.equal(peak(0, .5), 0);
  assert.ok(peak(.51, .6) > .99);
  // 1打目の余韻は本来0.875秒まで続く。0.7秒の打点の10ms前には止まっている。
  assert.ok(peak(.691, .7) < 1e-6);
  assert.ok(peak(.705, .75) > .99);
  assert.ok(peak(.84, 2) < 1e-6);
  assert.ok(peak(2.01, 2.05) > .99);
  assert.ok(peak(0, 3) <= 1 + 1e-6);
});

// 低い衝撃音を、弱い雑音の上に置いた音声。
function soundtrack(hits, seconds = 8) {
  const data = new Float32Array(seconds * RATE);
  let seed = 1;
  for (let n = 0; n < data.length; n++) {
    seed = (seed * 16807) % 2147483647;
    data[n] = (seed / 2147483647 - .5) * .01;
  }
  for (const [time, level] of hits) {
    for (let n = 0; n < .25 * RATE; n++) {
      data[Math.round(time * RATE) + n] += level * Math.exp(-n / (.05 * RATE)) * Math.sin(2 * Math.PI * 70 * n / RATE);
    }
  }
  return data;
}

test('音声の解析は5ms刻みで、波形の最大値を残す', () => {
  const data = soundtrack([[1, .8]], 2);
  const analysis = analyze([data, data], RATE);
  assert.ok(Math.abs(analysis.step - .005) < 1e-4);
  assert.equal(analysis.peaks.length, Math.floor(data.length / Math.round(RATE * .005)));
  const top = analysis.peaks.reduce((max, v) => Math.max(max, v), 0);
  assert.ok(top > .7 && top <= .81);
  assert.ok(analysis.peaks[10] < .01);
});

test('衝撃音の位置を10ms以内で打点にし、大きい音ほど強くする', () => {
  const hits = [[1, .8], [2.5, .8], [2.9, .2], [4, .02], [6, .5]];
  const analysis = analyze([soundtrack(hits)], RATE);
  const beats = pickBeats(analysis);
  assert.equal(beats.length, 4);
  beats.forEach(([time], i) => {
    const expected = [1, 2.5, 2.9, 6][i];
    assert.ok(Math.abs(time - expected) <= .01, `${expected}秒の打点が${time}秒`);
  });
  const [strong, , weak, middle] = beats.map(([, strength]) => strength);
  assert.equal(strong, 1);
  assert.ok(weak < middle && middle < strong);
  assert.ok(weak >= .3);
});

test('感度を上げると小さな音も拾い、下げると大きな音だけを残す', () => {
  const analysis = analyze([soundtrack([[1, .8], [2.5, .8], [2.9, .2], [4, .02], [6, .5]])], RATE);
  const count = sensitivity => pickBeats(analysis, { sensitivity }).length;
  assert.ok(count(0) <= count(.5) && count(.5) <= count(1));
  assert.ok(pickBeats(analysis, { sensitivity: 1 }).some(([time]) => Math.abs(time - 4) <= .01));
  assert.ok(count(0) >= 2);
});

test('近すぎる候補は立ち上がりの大きいほうだけを残す', () => {
  const analysis = analyze([soundtrack([[1, .3], [1.08, .8], [3, .8]])], RATE);
  const beats = pickBeats(analysis, { minGap: .15 });
  assert.equal(beats.length, 2);
  for (let i = 1; i < beats.length; i++) assert.ok(beats[i][0] - beats[i - 1][0] >= .15);
});

test('WAVは16ビットのモノラルで、範囲外の値を丸める', () => {
  const bytes = encodeWav(new Float32Array([0, .5, -1, 2]), RATE);
  const view = new DataView(bytes.buffer);
  const text = (at, length) => String.fromCharCode(...bytes.subarray(at, at + length));
  assert.equal(text(0, 4) + text(8, 8) + text(36, 4), 'RIFFWAVEfmt data');
  assert.equal(bytes.length, 44 + 8);
  assert.deepEqual([view.getUint16(22, true), view.getUint32(24, true), view.getUint16(34, true)], [1, RATE, 16]);
  assert.deepEqual([0, 1, 2, 3].map(i => view.getInt16(44 + i * 2, true)), [0, 16384, -32767, 32767]);
});

test('エンジンは次のまとまりに届く余韻だけを切り、届かない波形は変えない', () => {
  const beats = [[0, 1]];
  const whole = render(48000, beats);
  assert.deepEqual(render(48000, beats, undefined, 2000), whole);
  const cut = render(48000, beats, undefined, 200);
  // 200ms後の打点の30ms前から絞り、10ms前に止まる。
  assert.ok(Math.abs(cut.length - .19 * 48000) <= 1);
  assert.deepEqual(cut.subarray(0, Math.floor(.17 * 48000)), whole.subarray(0, Math.floor(.17 * 48000)));
  assert.ok(Math.abs(cut.at(-1)) < 1e-3);
});
