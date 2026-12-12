import test from 'node:test';
import assert from 'node:assert/strict';
import { initHaptics, initGachaCheer } from '../js/haptics.js';

function setup({ ua = 'iPhone', supported = true, reduced = false } = {}) {
  const pulse = { switch: supported, disabled: true };
  const motion = Object.assign(new EventTarget(), { matches: reduced });
  const classes = new Set();
  initHaptics({
    document: {
      getElementById: id => id === 'tap-haptic' ? pulse : null,
      documentElement: { classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) } },
    },
    navigator: { userAgent: 'Mozilla/5.0 (' + ua + ') Safari' },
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

test('全11場面で連続して応援でき、セリフ・確定画面・終了後は応援が残らない', () => {
  let click, flashes = 0, active = false;
  const hint = { hidden: false };
  const spark = {
    style: {},
    animate() {
      assert.equal(active, false, '連打で光を重ねない');
      flashes++;
      active = true;
      return { cancel() { active = false; } };
    },
  };
  const label = {
    dataset: {}, hidden: true,
    querySelector: selector => selector === 'span' ? hint : spark,
    addEventListener(type, handler) { assert.equal(type, 'click'); click = handler; },
  };
  const setPhase = initGachaCheer(label);
  const tap = { isTrusted: true, offsetX: 140, offsetY: 375 };
  const scenes = ['fan', 'dash', 'doorOpen', 'crowd', 'sky', 'whiteflash',
    'gateWide', 'gatePass', 'lamp', 'goldGate', 'run'];
  for (const phase of scenes) {
    setPhase(phase);
    assert.equal(label.hidden, false);
    assert.equal(label.dataset.phase, phase);
    click({ isTrusted: false });
    click(tap);
    click(tap);
  }
  assert.equal(hint.hidden, true);
  assert.deepEqual(spark.style, { left: '140px', top: '375px' });
  for (const phase of ['speech', 'reveal', null]) {
    setPhase(phase);
    assert.equal(label.hidden, true);
    assert.equal(active, false);
    click(tap);
  }
  assert.equal(flashes, scenes.length * 2);
});
