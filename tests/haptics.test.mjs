import test from 'node:test';
import assert from 'node:assert/strict';
import { createTimedHaptic, initHaptics, timedHapticMethod } from '../js/haptics.js';

test('自動振動APIはスイッチの有無と独立に判定し、iPhone以外には適用しない', () => {
  const document = { getElementById: () => null };
  const navigator = { userAgent: 'iPhone Version/27.4' };
  const method = () => timedHapticMethod({ document, navigator });
  assert.equal(method(), null);
  navigator.vibrate = () => true;
  assert.equal(method(), 'vibrate');
  navigator.playHaptics = () => {};
  assert.equal(method(), 'playHaptics');
  navigator.userAgent = 'Android';
  assert.equal(method(), null);
});

test('振動APIが使えないiPhoneでも、代わりに音声出力を開かない', () => {
  const pulse = { switch: true };
  let audioCount = 0;
  const win = {
    document: { getElementById: () => pulse },
    navigator: { userAgent: 'iPhone Version/27.2 Safari' },
    AudioContext: class { constructor() { audioCount++; } },
  };
  win.webkitAudioContext = win.AudioContext;
  for (const supportsSwitch of [true, false]) {
    pulse.switch = supportsSwitch;
    assert.equal(timedHapticMethod(win), null);
    assert.equal(createTimedHaptic(win), null);
  }
  const calls = [];
  win.navigator.playHaptics = (...args) => calls.push(args);
  assert.equal(timedHapticMethod(win), 'playHaptics');
  createTimedHaptic(win).fire(.8);
  assert.deepEqual(calls, [['tick', .8]]);
  delete win.navigator.playHaptics;
  assert.equal(createTimedHaptic(win), null);
  assert.equal(audioCount, 0);
});

function setup({ ua = 'Mozilla/5.0 (iPhone) Safari', platform = '', supported = true, reduced = false } = {}) {
  const pulse = { switch: supported, disabled: true };
  const motion = Object.assign(new EventTarget(), { matches: reduced });
  const classes = new Set();
  initHaptics({
    document: {
      getElementById: id => id === 'tap-haptic' ? pulse : null,
      documentElement: { classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) } },
    },
    navigator: { userAgent: ua, platform },
    matchMedia: () => motion,
  });
  return {
    check(on) {
      assert.equal(pulse.disabled, !on);
      assert.equal(classes.has('haptics-on'), on);
    },
    reduce(on) { motion.matches = on; motion.dispatchEvent(new Event('change')); },
  };
}

test('iPhone の switch 対応環境だけで触覚を有効化する', () => {
  setup().check(true);
  for (const opts of [{ ua: 'Android' }, { ua: 'Macintosh' }, { ua: 'iPad' }, { supported: false }]) {
    setup(opts).check(false);
  }
});

test('端末の「視差効果を減らす」に追従する', () => {
  const t = setup({ reduced: true });
  t.check(false);
  t.reduce(false);
  t.check(true);
  t.reduce(true);
  t.check(false);
});

test('アプリ内ブラウザでも iPhone と switch の両方を確認して有効にする', () => {
  for (const browser of [
    { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/15.0.0' },
    { ua: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0' },
    { ua: 'CustomApp/1.0', platform: 'iPhone' },
  ]) {
    setup(browser).check(true);
    setup({ ...browser, supported: false }).check(false);
  }
  setup({ ua: 'CustomApp/1.0', platform: 'iPad' }).check(false);
});
