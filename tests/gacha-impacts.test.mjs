import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGachaImpacts } from '../js/gacha/gacha-impacts.js';
import { GATE_REVEAL_SECONDS, sampleGatePass } from '../js/gacha/race-layout.js';

function device(version = '27.2') {
  const motion = Object.assign(new EventTarget(), { matches: false });
  const labels = new Set(), ticks = [], timers = new Map();
  const doc = new EventTarget();
  const pulse = { id: 'tap-haptic', switch: true, disabled: false };
  doc.getElementById = id => id === pulse.id ? pulse : null;
  let now = 0;
  doc.createElement = () => ({
    click() { ticks.push([now, this.htmlFor]); },
    remove() { labels.delete(this); },
  });
  doc.body = { appendChild: label => labels.add(label) };
  const win = Object.assign(new EventTarget(), {
    document: doc,
    matchMedia: () => motion,
    navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Version/' + version + ' Mobile Safari' },
    performance: { now: () => now },
    setTimeout(fn, ms) { timers.set(fn, now + ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  });
  function advance(ms, busy = false) {
    const end = now + ms;
    while (timers.size) {
      const [fn, due] = [...timers].sort((a, b) => a[1] - b[1])[0];
      if (due > end) break;
      timers.delete(fn);
      now = busy ? end : due;
      fn();
    }
    now = end;
  }
  return { win, doc, motion, labels, pulse, ticks, timers, advance };
}

// 開演を0msとした自動進行時の全18場面。
const SCENES = [
  [330, 'fan'], [3630, 'door'],
  ...GATE_REVEAL_SECONDS.map((s, i) => [8930 + Math.ceil(s * 1000), i === 9 ? 'rainbow' : 'gate']),
  [15830, 'lamp'], [17330, 'launch'], [21570, 'reveal'],
  [21990, 'star'], [22160, 'star'], [22330, 'star'],
];
function designedBeats() {
  const { Pattern } = JSON.parse(readFileSync(new URL('../docs/gacha.ahap', import.meta.url), 'utf8'));
  return Pattern.map(({ Event }) => {
    assert.equal(Event.EventType, 'HapticTransient');
    const intensity = Event.EventParameters.find(p => p.ParameterID === 'HapticIntensity');
    return [Math.round(Event.Time * 1000), intensity.ParameterValue];
  });
}
test('現行SafariはOS表記が18系でも、音声出力・自動クリック・タイマーを作らない', () => {
  for (const version of ['17.6', '26.5', '26.6', '27.2']) {
    const { win, labels, timers } = device(version);
    let audioCount = 0;
    win.AudioContext = win.webkitAudioContext = class { constructor() { audioCount++; } };
    assert.equal(createGachaImpacts({ win }), null);
    assert.equal(audioCount, 0);
    assert.equal(labels.size, 0);
    assert.equal(timers.size, 0);
  }
});

test('旧Safari 18.0〜18.3 は指を離して時間が経っても専用ラベルだけを操作する', () => {
  for (const version of ['18.0', '18.3.2']) {
    const { win, labels, ticks, pulse, advance } = device(version);
    const controller = createGachaImpacts({ win });
    advance(5000);
    controller.play('door');
    advance(100);
    pulse.disabled = true;
    controller.play('gate');
    controller.dispose();
    assert.equal(labels.size, 0);
    assert.deepEqual(ticks, [[5000, 'tap-haptic'], [5082, 'tap-haptic']]);
  }
});

test('Safari 18.4〜26.4 はタップ直後の打点だけを要求し、以降の演出を先取りしない', () => {
  for (const version of ['18.4', '18.7', '26.0', '26.4.1']) {
    const { win, labels, ticks, timers, advance } = device(version);
    const controller = createGachaImpacts({ win });
    advance(470);
    controller.play('fan');
    advance(20);
    assert.deepEqual(ticks, [[480, 'tap-haptic']]);
    advance(455);
    controller.play('gate');
    advance(1800);
    assert.equal(timers.size, 0);
    controller.play('door');
    advance(300);
    assert.equal(ticks.length, 1);
    controller.afterTap();
    controller.play('star');
    advance(30);
    assert.equal(ticks.length, 2);
    controller.play('gate');
    controller.stop();
    assert.equal(timers.size, 0);
    controller.dispose();
    assert.equal(labels.size, 0);
  }
});

test('Web Haptics が提供された場合は、場面の遅延と強さに従い、拒否されても映像を止めない', () => {
  const { win, ticks, labels, advance } = device('18.3');
  win.navigator.playHaptics = (type, strength) => ticks.push([win.performance.now(), type, strength]);
  const controller = createGachaImpacts({ win });
  advance(12000);
  controller.play('launch');
  advance(500);
  assert.equal(labels.size, 0);
  assert.deepEqual(ticks, [[12000, 'tick', 1], [12098, 'tick', .6], [12170, 'tick', .4]]);
  win.navigator.playHaptics = () => { throw new Error('unavailable'); };
  controller.play('lamp');
  win.navigator.playHaptics = () => Promise.reject(new Error('unavailable'));
  controller.play('lamp');
  controller.dispose();
});

test('自動進行時の全18か所の打点間隔と強さが無音の設計データ23打と一致する', () => {
  const expected = designedBeats();
  assert.equal(expected.length, 23);
  const { win, ticks, advance } = device();
  win.navigator.playHaptics = (type, strength) => ticks.push([win.performance.now(), strength]);
  const controller = createGachaImpacts({ win });
  for (const [time, scene] of SCENES) {
    advance(time - win.performance.now());
    controller.play(scene);
  }
  advance(500);
  controller.dispose();
  assert.deepEqual(ticks, expected);
});

test('8〜120fpsで各ゲートの色と発光と打点が一致し、虹のみ2打を送る', () => {
  for (const fps of [8, 10, 15, 30, 60, 120]) {
    const { win, ticks, advance } = device();
    win.navigator.playHaptics = (_, strength) => ticks.push(strength);
    const controller = createGachaImpacts({ win });
    const hits = [];
    for (let frame = 1; frame <= 6.3 * fps; frame++) {
      const t = frame / fps;
      advance(t * 1000 - win.performance.now());
      const { impact, revealed, amountOf } = sampleGatePass((frame - 1) / fps, t);
      if (!impact) continue;
      assert.equal(impact, revealed);
      assert.ok(amountOf(impact) >= .5, `${fps}fpsの${impact}番`);
      hits.push(impact);
      controller.play(impact === 10 ? 'rainbow' : 'gate');
    }
    assert.deepEqual(hits, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(ticks, [...Array(9).fill(.32), .65, .48]);
    controller.dispose();
  }
});

test('発走の2打目が125msに遅れても3打目を5msだけずらし、連打を保つ', () => {
  const { win, ticks, advance } = device();
  win.navigator.playHaptics = () => ticks.push(win.performance.now());
  const controller = createGachaImpacts({ win });
  controller.play('launch');
  advance(125, true);
  advance(100);
  assert.deepEqual(ticks, [0, 125, 175]);
  controller.dispose();
});

test('発走の2打目が160msまで遅れたら省き、3打目を170msに保つ', () => {
  const { win, ticks, advance } = device();
  win.navigator.playHaptics = () => ticks.push(win.performance.now());
  const controller = createGachaImpacts({ win });
  controller.play('launch');
  advance(160, true);
  advance(10);
  assert.deepEqual(ticks, [0, 170]);
  controller.dispose();
});

test('星が1フレームに重なったとき、個別要求と振動パターンの両方で重複を抑える', () => {
  for (const method of ['playHaptics', 'vibrate']) {
    const { win, ticks, advance } = device();
    win.navigator[method] = () => { ticks.push(win.performance.now()); return true; };
    const controller = createGachaImpacts({ win });
    controller.play('star');
    controller.play('star');
    advance(170);
    controller.play('star');
    assert.deepEqual(ticks, [0, 170]);
    controller.dispose();
  }
});

test('振動APIは連打を一度に渡す。発走は98ms後と170ms後に次の打点を置く', () => {
  const { win, ticks, timers } = device();
  win.navigator.vibrate = pattern => { ticks.push(pattern); return true; };
  const controller = createGachaImpacts({ win });
  controller.play('gate');
  controller.play('rainbow');
  controller.play('launch');
  assert.deepEqual(ticks, [[14], [21, 41, 18], [28, 70, 20, 52, 16]]);
  assert.equal(timers.size, 0);
  controller.stop();
  controller.dispose();
  assert.equal(ticks.length, 4);
  assert.equal(ticks.at(-1), 0);
});

test('振動が拒否された場合は停止を送らない。送信先が消えても演出を続ける', () => {
  const { win, ticks, doc } = device();
  win.navigator.vibrate = pattern => { ticks.push(pattern); return false; };
  const controller = createGachaImpacts({ win });
  controller.play('gate');
  controller.stop();
  assert.deepEqual(ticks, [[14]]);
  win.navigator.vibrate = () => true;
  controller.play('launch');
  win.navigator.vibrate = () => { throw new Error('unavailable'); };
  doc.dispatchEvent(new Event('visibilitychange'));
  controller.play('gate');
  controller.dispose();
});

test('発走から186ms後には振動パターンが終了し、後続処理の振動を停止しない', () => {
  for (const delay of [185, 186, 2000]) {
    const { win, ticks, advance } = device();
    win.navigator.vibrate = pattern => { ticks.push(pattern); return true; };
    const controller = createGachaImpacts({ win });
    controller.play('launch');
    advance(delay);
    controller.dispose();
    assert.equal(ticks.includes(0), delay < 186);
  }
});

test('Web Haptics の個別出力では処理が遅れた場合に古い打点をまとめて送らない', () => {
  const { win, ticks, advance } = device();
  win.navigator.playHaptics = (kind, value) => ticks.push(value);
  const controller = createGachaImpacts({ win });
  controller.play('launch');
  advance(400, true);
  assert.deepEqual(ticks, [1]);
  controller.dispose();
});

test('SKIP、非表示、動きの軽減、終了時には連打を中断し、残りを持ち越さない', () => {
  for (const cancel of [
    t => t.controller.stop(),
    t => { t.doc.hidden = true; t.doc.dispatchEvent(new Event('visibilitychange')); },
    t => t.win.dispatchEvent(new Event('pagehide')),
    t => { t.motion.matches = true; t.motion.dispatchEvent(new Event('change')); },
    t => t.controller.dispose(),
  ]) {
    const t = device('18.2');
    t.controller = createGachaImpacts(t);
    t.controller.play('launch');
    cancel(t);
    assert.equal(t.timers.size, 0);
    t.advance(200);
    t.controller.dispose();
    t.controller.play('gate');
    assert.equal(t.ticks.length, 1);
  }
});
