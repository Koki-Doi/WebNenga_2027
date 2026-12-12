import test from 'node:test';
import assert from 'node:assert/strict';
import { initHaptics } from '../js/haptics.js';

function setup({ ua = 'iPhone', supported = true, reduced = false, saved = null, blocked = false } = {}) {
  const setting = { hidden: true };
  const toggle = new EventTarget();
  const pulse = { switch: supported, disabled: true };
  const elements = { 'haptic-setting': setting, 'haptic-enabled': toggle, 'tap-haptic': pulse };
  const motion = Object.assign(new EventTarget(), { matches: reduced });
  const classes = new Set();
  const store = new Map([['webnenga.haptics', saved]]);
  initHaptics({
    document: {
      getElementById: id => elements[id],
      documentElement: { classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) } },
    },
    navigator: { userAgent: 'Mozilla/5.0 (' + ua + ') Safari' },
    matchMedia: () => motion,
    get localStorage() {
      if (blocked) throw new Error('storage unavailable');
      return { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) };
    },
  });
  return {
    setting, store,
    check(on) {
      assert.equal(toggle.checked, on);
      assert.equal(pulse.disabled, !on);
      assert.equal(classes.has('haptics-on'), on);
    },
    select(on) { toggle.checked = on; toggle.dispatchEvent(new Event('change')); },
    reduce(on) { motion.matches = on; motion.dispatchEvent(new Event('change')); },
  };
}

test('iPhone の switch 対応環境だけで触覚を有効化する', () => {
  const phone = setup();
  assert.equal(phone.setting.hidden, false);
  phone.check(true);
  for (const opts of [{ ua: 'Android' }, { ua: 'Macintosh' }, { ua: 'iPad' }, { supported: false }]) {
    const t = setup({ ...opts, saved: 'on' });
    assert.equal(t.setting.hidden, true);
    assert.equal(t.store.get('webnenga.haptics'), 'on');
  }
});

test('明示的な選択がない間だけ視差効果を減らす設定に追従する', () => {
  const t = setup({ reduced: true });
  t.check(false);
  t.reduce(false);
  t.check(true);
  t.select(false);
  t.check(false);
  assert.equal(t.store.get('webnenga.haptics'), 'off');
  setup({ saved: 'off' }).check(false);
  t.select(true);
  t.reduce(true);
  t.check(true);
  assert.equal(t.store.get('webnenga.haptics'), 'on');
  setup({ reduced: true, saved: 'on' }).check(true);
});

test('ストレージへのアクセスを拒否されても、このページで切り替えられる', () => {
  const t = setup({ blocked: true });
  t.check(true);
  t.select(false);
  t.check(false);
  t.select(true);
  t.check(true);
});
