// iPhone の WebKit では switch に結びついた label を直接タップしたときの
// システム触覚を使う。JS の click() やタイマーで振動を合成しない。
export function initHaptics(win = window) {
  const { document, navigator } = win;
  const pulse = document.getElementById('tap-haptic');
  // アプリ内ブラウザが独自の UA を使う場合も端末情報から判定する。
  const isIPhone = navigator.platform === 'iPhone' || /iPhone/i.test(navigator.userAgent);
  if (!pulse?.switch || !isIPhone) return;

  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  function apply() {
    pulse.disabled = motion.matches;
    document.documentElement.classList.toggle('haptics-on', !motion.matches);
  }
  motion.addEventListener('change', apply);
  apply();
}

