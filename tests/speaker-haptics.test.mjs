import test from 'node:test';
import assert from 'node:assert/strict';
import { TONE, render, createSpeakerHaptic } from '../js/speaker-haptics.js';

const RATE = 48000;
const LAUNCH = [[0, 1], [98, .6], [170, .4]];
const at = ms => Math.round(ms / 1000 * RATE);
const lengthMs = data => Math.round(data.length / RATE * 1000);
const energy = data => data.reduce((sum, v) => sum + v * v, 0);
function peak(data, from = 0, to = data.length) {
  let max = 0;
  for (let n = from; n < to; n++) max = Math.max(max, Math.abs(data[n]));
  return max;
}

test('波形は無音から始まり無音で終わり、弱い場面でも最大振幅で鳴る', () => {
  for (const strength of [.3, .65, 1]) {
    for (const drive of [0, 2, 8]) {
      const data = render(RATE, [[0, strength]], { hz: 120, drive });
      assert.equal(data[0], 0);
      assert.ok(Math.abs(data.at(-1)) < .001, `強さ${strength}の末尾`);
      assert.ok(peak(data) <= 1 + 1e-6 && peak(data) > .99, `強さ${strength}の振幅`);
    }
  }
});

test('強い場面ほど長く鳴り、手に伝わるエネルギーが大きい', () => {
  const [star, fan, launch] = [[[0, .3]], [[0, .6]], LAUNCH].map(beats => render(RATE, beats));
  assert.deepEqual([star, fan, launch].map(lengthMs), [130, 235, 545]);
  assert.ok(energy(star) < energy(fan) && energy(fan) < energy(launch));
});

test('連打は打点ごとに最大まで立ち上がり、次の打点の直前は無振動になる', () => {
  const data = render(RATE, LAUNCH);
  for (const [offset] of LAUNCH) assert.ok(peak(data, at(offset + 5), at(offset + 30)) > .99, `${offset}msの打点`);
  for (const [offset] of LAUNCH.slice(1)) assert.ok(peak(data, at(offset - 9), at(offset)) < 1e-6, `${offset}msの手前`);
});

test('離れた打点は次の打点まで鳴らし続けず、それぞれの余韻で終わる', () => {
  const data = render(RATE, [[0, .3], [600, .3]]);
  assert.ok(peak(data, at(140), at(600)) < 1e-6);
  assert.equal(lengthMs(data), 730);
});

test('波の周期は指定した高さに一致する', () => {
  for (const hz of [60, 100, TONE.hz, 160, 200]) {
    const data = render(RATE, [[0, .6]], { hz, drive: 2 });
    let cycles = 0;
    for (let n = 1; n < data.length; n++) if (data[n - 1] < 0 && data[n] >= 0) cycles++;
    assert.ok(Math.abs(cycles - hz * .235) <= 1, `${hz}Hzで${cycles}周期`);
  }
});

test('角を立てた波は同じ最大振幅のまま基本波が大きくなる', () => {
  // 100Hzでは、振幅を保つ区間（5〜195ms）がちょうど19周期になる。
  function fundamental(drive) {
    const data = render(RATE, [[0, 1]], { hz: 100, drive });
    let sum = 0;
    for (let n = at(5); n < at(195); n++) sum += data[n] * Math.sin(2 * Math.PI * 100 * n / RATE);
    return 2 * sum / (at(195) - at(5));
  }
  assert.ok(Math.abs(fundamental(0) - 1) < .01);
  assert.ok(Math.abs(fundamental(2) - 1.16) < .01);
  assert.ok(fundamental(8) > 1.25 && fundamental(8) < 4 / Math.PI);
});

function speaker({ state = 'running' } = {}) {
  const sources = [];
  let now = 0, context, release;
  class AudioContext {
    constructor() {
      context = this;
      this.state = state;
      this.sampleRate = RATE;
      this.destination = {};
      this.resumes = 0;
    }
    get currentTime() { return now / 1000; }
    resume() {
      this.resumes++;
      return new Promise(resolve => { release = () => { this.state = 'running'; resolve(); }; });
    }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createBuffer(channels, length) {
      const data = new Float32Array(length);
      return { length, getChannelData: () => data };
    }
    createGain() {
      const node = {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime(value, time) { node.fade = [value, Math.round(time * 1000)]; },
        },
        connect(output) { node.output = output; },
      };
      return node;
    }
    createBufferSource() {
      const source = {
        connect(node) { source.output = node; },
        start(when) { source.at = Math.round((when || now / 1000) * 1000); sources.push(source); },
        stop(time) { source.stopAt = Math.round(time * 1000); },
      };
      return source;
    }
  }
  const win = { AudioContext, performance: { now: () => now } };
  return {
    win, sources,
    get context() { return context; },
    advance(ms) { now += ms; },
    async release() { release(); await Promise.resolve(); await Promise.resolve(); },
  };
}

test('音声出力のない環境では何も作らない', () => {
  assert.equal(createSpeakerHaptic({ performance }), null);
  assert.equal(createSpeakerHaptic({ AudioContext: class { constructor() { throw new Error('blocked'); } } }), null);
});

test('場面の連打は1本の波形にまとめてすぐ鳴らし、同じ場面では波形を使い回す', () => {
  const t = speaker();
  const driver = createSpeakerHaptic(t.win);
  t.advance(17330);
  assert.equal(driver.playPattern(LAUNCH), true);
  assert.deepEqual(t.sources.map(s => s.at), [17330]);
  assert.deepEqual(t.sources[0].buffer.getChannelData(0), render(RATE, LAUNCH));
  assert.equal(t.sources[0].output.output, t.context.destination);
  driver.playPattern(LAUNCH);
  assert.equal(t.sources[1].buffer, t.sources[0].buffer);
  driver.fire(1);
  assert.deepEqual(t.sources[2].buffer.getChannelData(0), render(RATE, [[0, 1]]));
  driver.dispose();
});

test('実機に合わせて高さと波の形を差し替えられる', () => {
  const t = speaker();
  const tone = { hz: 80, drive: 0 };
  const driver = createSpeakerHaptic(t.win, tone);
  driver.fire(.6);
  assert.deepEqual(t.sources[0].buffer.getChannelData(0), render(RATE, [[0, .6]], tone));
  assert.notDeepEqual(t.sources[0].buffer.getChannelData(0), render(RATE, [[0, .6]]));
  driver.dispose();
});

test('少し先の時刻に予約でき、次の場面に届く余韻だけ切った波形を使う', () => {
  const t = speaker();
  const driver = createSpeakerHaptic(t.win);
  t.advance(1000);
  driver.playPattern([[0, 1]], { delay: .15, until: 200 });
  driver.playPattern([[0, 1]], { delay: .15, until: 5000 });
  driver.playPattern([[0, 1]]);
  assert.deepEqual(t.sources.map(s => s.at), [1150, 1150, 1000]);
  assert.deepEqual(t.sources[0].buffer.getChannelData(0), render(RATE, [[0, 1]], TONE, 200));
  assert.equal(t.sources[1].buffer, t.sources[2].buffer);
  driver.dispose();
});

test('鳴らしている途中でも高さと波の形を差し替えられる', () => {
  const t = speaker();
  const driver = createSpeakerHaptic(t.win);
  const tone = { hz: 80, drive: 0 };
  driver.fire(.6);
  driver.setTone(tone);
  driver.fire(.6);
  assert.deepEqual(t.sources[0].buffer.getChannelData(0), render(RATE, [[0, .6]]));
  assert.deepEqual(t.sources[1].buffer.getChannelData(0), render(RATE, [[0, .6]], tone));
  driver.dispose();
});

test('停止は鳴っている音を30msで絞って止め、終了後は鳴らさない', () => {
  const t = speaker();
  const driver = createSpeakerHaptic(t.win);
  driver.playPattern([[0, .3]]);
  driver.playPattern(LAUNCH);
  t.sources[0].onended();
  t.advance(100);
  driver.stop();
  assert.deepEqual(t.sources.map(s => s.stopAt), [undefined, 130]);
  assert.deepEqual(t.sources[1].output.fade, [0, 130]);
  driver.dispose();
  assert.equal(t.context.state, 'closed');
  assert.equal(driver.playPattern([[0, 1]]), false);
  assert.equal(t.sources.length, 2);
});

test('止まっている出力には渡さず、すぐ再開できたときだけ鳴らす', async () => {
  const t = speaker({ state: 'suspended' });
  const driver = createSpeakerHaptic(t.win);
  assert.equal(driver.playPattern([[0, .6]]), false);
  assert.equal(t.sources.length, 0);
  t.advance(40);
  await t.release();
  assert.deepEqual(t.sources.map(s => s.at), [40]);
  driver.dispose();
});

test('再開が遅れた場面は捨て、次の操作の中で再開を試みる', async () => {
  const t = speaker({ state: 'interrupted' });
  const driver = createSpeakerHaptic(t.win);
  driver.playPattern([[0, 1]]);
  t.advance(900);
  const before = t.context.resumes;
  driver.afterTap();
  assert.equal(t.context.resumes, before + 1);
  await t.release();
  assert.equal(t.sources.length, 0);
  driver.playPattern([[0, 1]]);
  assert.deepEqual(t.sources.map(s => s.at), [900]);
  driver.dispose();
});

test('実機で確かめられるよう、音声出力の状態を返す', () => {
  const t = speaker();
  const driver = createSpeakerHaptic(t.win);
  assert.deepEqual(driver.info(), { state: t.context.state, sampleRate: RATE, baseLatency: null, outputLatency: null });
  t.context.baseLatency = .005;
  t.context.outputLatency = .012;
  assert.deepEqual(driver.info(), { state: t.context.state, sampleRate: RATE, baseLatency: .005, outputLatency: .012 });
  driver.dispose();
  assert.equal(driver.info().state, 'closed');
});
