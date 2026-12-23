import { createTimedHaptic } from '../haptics.js';

// 最短の連打（虹の62ms）より短い間隔へ圧縮されすぎた要求を抑える。
const MIN_GAP_MS = 50;

// [場面の打点からの遅延ms, 強さ]。
// 標準スイッチの強さは固定なので、間隔と回数で区別する。
const impacts = {
  fan:     [[0, .6]],
  door:    [[0, .9], [82, .4]],
  gate:    [[0, .32]],
  rainbow: [[0, .65], [62, .48]],
  lamp:    [[0, .52]],
  launch:  [[0, 1], [98, .6], [170, .4]],
  reveal:  [[0, .75], [93, .4]],
  star:    [[0, .3]],
};

// 宛名面をタップしたときに開始。発火の基準は開演時刻ではなく実際に描画される各場面。
export function createGachaImpacts({ win = window } = {}) {
  const haptic = createTimedHaptic(win);
  if (!haptic) return null;
  const { document } = win;
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  const timers = new Set();
  let lastStar = -Infinity;
  let disposed = false;
  const active = () => !disposed && !motion.matches && !document.hidden;
  function clearPending() {
    for (const timer of timers) win.clearTimeout(timer);
    timers.clear();
  }
  function stop() {
    clearPending();
    lastStar = -Infinity;
    haptic.stop?.();
  }
  function fire(strength) {
    if (!active()) return;
    try {
      const result = haptic.fire(strength);
      result?.catch?.(() => {});
    } catch { /* 端末が要求を拒否してもガチャは進める */ }
  }
  function play(name) {
    if (!active() || !Object.hasOwn(impacts, name)) return;
    const start = win.performance.now();
    // フレーム落ちで星の onStart がまとめて呼ばれる場合がある。
    if (name === 'star' && start - lastStar < MIN_GAP_MS) return;
    lastStar = name === 'star' ? start : -Infinity;
    clearPending();
    const beats = impacts[name];
    if (haptic.playPattern) {
      try { haptic.playPattern(beats); } catch { /* 端末が振動を許可しない場合 */ }
      return;
    }
    function step(index) {
      if (!active()) return;
      const [offset, strength] = beats[index];
      const now = win.performance.now();
      const next = beats[index + 1];
      // 遅れが小さい場合は次の打点を最大25msだけずらし、50msの間隔を確保する。
      // それでも重なる場合は今の打点を省いて、最後の打点を設計時刻に残す。
      const playNow = now - start - offset < 65 && (!next || start + next[0] - now >= MIN_GAP_MS / 2);
      if (playNow) fire(strength);
      if (!next || !active()) return;
      const due = Math.max(start + next[0], playNow ? now + MIN_GAP_MS : now);
      const timer = win.setTimeout(() => {
        timers.delete(timer);
        step(index + 1);
      }, Math.ceil(due - win.performance.now()));
      timers.add(timer);
    }
    step(0);
  }
  document.addEventListener('visibilitychange', stop);
  motion.addEventListener('change', stop);
  win.addEventListener('pagehide', stop);
  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    haptic.dispose?.();
    document.removeEventListener('visibilitychange', stop);
    motion.removeEventListener('change', stop);
    win.removeEventListener('pagehide', stop);
  }
  return {
    play, stop, dispose,
    afterTap() { if (active()) haptic.afterTap?.(); },
  };
}
