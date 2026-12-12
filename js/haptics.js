// iPhone の Safari では switch に結びついた label を直接タップしたときの
// システム触覚を使う。JS の click() やタイマーで振動を合成しない。
const PREFERENCE = 'webnenga.haptics';

export function initHaptics(win = window) {
  const { document, navigator } = win;
  const setting = document.getElementById('haptic-setting');
  const toggle = document.getElementById('haptic-enabled');
  const pulse = document.getElementById('tap-haptic');
  if (!setting || !toggle || !pulse?.switch || !/iPhone/i.test(navigator.userAgent)) return;

  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  let preference = null;
  try {
    const saved = win.localStorage.getItem(PREFERENCE);
    if (saved === 'on' || saved === 'off') preference = saved === 'on';
  } catch { /* 保存できない環境でもこのページでは切替可能 */ }

  function apply() {
    const enabled = preference ?? !motion.matches;
    toggle.checked = enabled;
    pulse.disabled = !enabled;
    document.documentElement.classList.toggle('haptics-on', enabled);
  }
  toggle.addEventListener('change', () => {
    preference = toggle.checked;
    apply();
    try { win.localStorage.setItem(PREFERENCE, preference ? 'on' : 'off'); } catch {}
  });
  motion.addEventListener('change', apply);
  apply();
  setting.hidden = false;
}
