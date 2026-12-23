import test from 'node:test';
import assert from 'node:assert/strict';
import { attachSpeakerHaptics } from '../tools/haptic-designer/haptic-video.js';

// 動画要素と音声出力の代役。鳴らした波形を、開始時刻(ms)とともに記録する。
function stage() {
  const sources = [], contexts = [], frames = [];
  let now = 0;
  const win = Object.assign(new EventTarget(), {
    performance: { now: () => now },
    requestAnimationFrame(fn) { frames.push(fn); return frames.length; },
    cancelAnimationFrame() { frames.length = 0; },
    AudioContext: class {
      constructor() {
        contexts.push(this);
        this.state = 'running';
        this.sampleRate = 48000;
        this.destination = {};
        this.resumes = 0;
      }
      get currentTime() { return now / 1000; }
      resume() { this.resumes++; return Promise.resolve(); }
      close() { this.state = 'closed'; return Promise.resolve(); }
      createBuffer(channels, length) {
        const data = new Float32Array(length);
        return { length, getChannelData: () => data };
      }
      createGain() {
        return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} };
      }
      createBufferSource() {
        const source = {
          connect() {},
          start(when) { source.at = Math.round((when || now / 1000) * 1000); sources.push(source); },
          stop() { source.stopped = true; },
        };
        return source;
      }
    },
  });
  const video = Object.assign(new EventTarget(), { currentTime: 0, playbackRate: 1, paused: true, seeking: false });
  return {
    win, video, sources, contexts,
    tap() { win.dispatchEvent(new Event('touchend')); },
    play(at) { video.currentTime = at; video.paused = false; video.dispatchEvent(new Event('playing')); },
    // 動画と音声の時計を同じだけ進めて、1フレーム描画する。
    step(ms) {
      now += ms;
      if (!video.paused) video.currentTime += ms / 1000 * video.playbackRate;
      const fn = frames.shift();
      if (fn) fn();
    },
  };
}

const DESIGN = { beats: [[1, .6], [1.05, .4], [2, .3], [5, 1]] };

test('利用者が操作するまで音声出力を開かず、操作の中で1つだけ開く', () => {
  const t = stage();
  const haptics = attachSpeakerHaptics(t.video, DESIGN, { win: t.win });
  t.play(.9);
  t.step(16);
  assert.equal(t.contexts.length, 0);
  t.tap();
  t.tap();
  assert.equal(t.contexts.length, 1);
  haptics.dispose();
  assert.equal(t.contexts[0].state, 'closed');
});

test('再生位置の0.2秒先までの打点を、動画の時刻どおりに予約する', () => {
  const t = stage();
  const haptics = attachSpeakerHaptics(t.video, DESIGN, { win: t.win });
  t.tap();
  t.play(.5);
  t.step(0);
  assert.equal(t.sources.length, 0);
  t.step(350);
  // 0.85秒の時点で、1.0秒の連打を150ms後に予約する。近い2打は1本の波形。
  assert.deepEqual(t.sources.map(s => s.at), [500]);
  for (let i = 0; i < 60; i++) t.step(20);
  assert.deepEqual(t.sources.map(s => s.at), [500, 1500]);
  haptics.dispose();
});

test('頭出しでは鳴っている音を止め、新しい位置から先の打点だけを鳴らす', () => {
  const t = stage();
  const haptics = attachSpeakerHaptics(t.video, DESIGN, { win: t.win });
  t.tap();
  t.play(.9);
  t.step(16);
  assert.equal(t.sources.length, 1);
  t.video.seeking = true;
  t.video.dispatchEvent(new Event('seeking'));
  assert.equal(t.sources[0].stopped, true);
  t.video.currentTime = 4.9;
  t.video.seeking = false;
  t.video.dispatchEvent(new Event('seeked'));
  t.step(0);
  assert.equal(t.sources.length, 2);
  assert.equal(t.sources[1].at - t.win.performance.now(), 100);
  haptics.dispose();
});

test('一時停止で止め、間に合わなかった打点は後から鳴らさない', () => {
  const t = stage();
  const haptics = attachSpeakerHaptics(t.video, DESIGN, { win: t.win });
  t.tap();
  t.play(.9);
  t.step(16);
  t.video.paused = true;
  t.video.dispatchEvent(new Event('pause'));
  assert.equal(t.sources[0].stopped, true);
  // 描画が1.5秒止まった後に再開しても、過ぎた2.0秒の打点は鳴らさない。
  t.play(1.9);
  t.video.currentTime = 3.4;
  t.step(0);
  assert.equal(t.sources.length, 1);
  haptics.dispose();
});

test('タイミング補正の分だけ打点をずらす', () => {
  // 0.92秒から再生する。補正なしなら1.0秒の打点は80ms後。
  for (const [offsetMs, expected] of [[100, 180], [-80, 0]]) {
    const t = stage();
    const haptics = attachSpeakerHaptics(t.video, { ...DESIGN, offsetMs }, { win: t.win });
    t.tap();
    t.play(.92);
    t.step(0);
    assert.deepEqual(t.sources.map(s => s.at), [expected]);
    haptics.dispose();
  }
});

test('揺れを切っている間は鳴らさず、デザインの差し替えはその先の打点に反映する', () => {
  const t = stage();
  const haptics = attachSpeakerHaptics(t.video, DESIGN, { win: t.win });
  t.tap();
  haptics.setEnabled(false);
  t.play(.9);
  t.step(16);
  assert.equal(t.sources.length, 0);
  haptics.setEnabled(true);
  haptics.setDesign({ beats: [[1.6, 1]], tone: { hz: 80, drive: 0 } });
  assert.deepEqual(haptics.design.tone, { hz: 80, drive: 0 });
  for (let i = 0; i < 30; i++) t.step(20);
  // 動画の0.9秒が時計の0msなので、1.6秒の打点は700msに鳴る。
  assert.deepEqual(t.sources.map(s => s.at), [700]);
  haptics.dispose();
});

test('試し打ちは再生していなくてもすぐ鳴らす', () => {
  const t = stage();
  const haptics = attachSpeakerHaptics(t.video, DESIGN, { win: t.win });
  assert.equal(haptics.fire(.6), true);
  assert.equal(t.contexts.length, 1);
  assert.equal(t.sources.length, 1);
  haptics.dispose();
  t.tap();
  assert.equal(t.contexts.length, 1);
});

test('再生ごとに、予約できた数・捨てた数・余裕・描画の間隔を記録する', () => {
  const t = stage();
  const haptics = attachSpeakerHaptics(t.video, DESIGN, { win: t.win });
  assert.equal(haptics.stats, null);
  assert.equal(haptics.audio, null);
  t.tap();
  assert.deepEqual(haptics.audio, { state: 'running', sampleRate: 48000, baseLatency: null, outputLatency: null });
  t.play(.5);
  t.step(0);
  t.step(350);   // 0.85秒。1.0秒の連打を0.15秒の余裕で予約する。
  assert.deepEqual(haptics.stats, { from: .5, scheduled: 1, held: 0, skipped: 0, lead: haptics.stats.lead, gap: 350 });
  assert.ok(Math.abs(haptics.stats.lead - .15) < 1e-9);
  // 描画が1.3秒止まると、2.0秒の打点は間に合わず捨てる。
  t.step(1300);
  assert.equal(haptics.stats.scheduled, 1);
  assert.equal(haptics.stats.skipped, 1);
  assert.equal(haptics.stats.gap, 1300);
  // 止めた後も、直前の再生の記録は読める。次の再生で数え直す。
  t.video.paused = true;
  t.video.dispatchEvent(new Event('pause'));
  assert.equal(haptics.stats.skipped, 1);
  t.play(4.9);
  t.step(0);
  assert.deepEqual({ ...haptics.stats, lead: 0 }, { from: 4.9, scheduled: 1, held: 0, skipped: 0, lead: 0, gap: 0 });
  haptics.dispose();
});

test('音声出力が止まっているときに渡した打点は、鳴らせた数に入れない', () => {
  const t = stage();
  const haptics = attachSpeakerHaptics(t.video, DESIGN, { win: t.win });
  t.tap();
  t.contexts[0].state = 'suspended';
  t.play(.9);
  t.step(0);
  assert.equal(haptics.stats.scheduled, 0);
  assert.equal(haptics.stats.held, 1);
  assert.equal(haptics.audio.state, 'suspended');
  haptics.dispose();
});
