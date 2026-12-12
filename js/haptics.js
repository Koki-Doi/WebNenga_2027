// iPhone の Safari では switch に結びついた label を直接タップしたときの
// システム触覚を使う。JS の click() やタイマーで振動を合成しない。
export function initHaptics(win = window) {
  const { document, navigator } = win;
  const pulse = document.getElementById('tap-haptic');
  if (!pulse?.switch || !/iPhone/i.test(navigator.userAgent)) return;

  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  function apply() {
    pulse.disabled = motion.matches;
    document.documentElement.classList.toggle('haptics-on', !motion.matches);
  }
  motion.addEventListener('change', apply);
  apply();
}

// 自動演出中のタップは場面を送らず、指先に一瞬だけ光を返す。
// スイッチの切替は label の既定動作に任せる。連打しても光は一つだけ再利用する。
export function initGachaCheer(label) {
  const hint = label.querySelector('span');
  const spark = label.querySelector('i');
  let flash;
  label.addEventListener('click', (event) => {
    if (!event.isTrusted || label.hidden) return;
    hint.hidden = true;
    spark.style.left = event.offsetX + 'px';
    spark.style.top = event.offsetY + 'px';
    flash?.cancel();
    flash = spark.animate([
      { opacity: 1, transform: 'scale(.33) rotate(0deg)' },
      { opacity: .85, transform: 'scale(.77) rotate(10deg)', offset: .36 },
      { opacity: 0, transform: 'scale(1) rotate(18deg)' },
    ], { duration: 320, easing: 'ease-out' });
  });

  return function setPhase(phase) {
    // セリフ・結果ではそれぞれのタップ待ちに操作を渡す。
    label.hidden = !phase || phase === 'speech' || phase === 'reveal';
    if (label.hidden) flash?.cancel();
    else label.dataset.phase = phase;
  };
}
