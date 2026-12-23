// アプリ内ブラウザが独自の UA を使う場合も端末情報から判定する。
export function isIPhone(navigator) {
  return navigator.platform === 'iPhone' || /iPhone/i.test(navigator.userAgent);
}

// 通常のタップには WebKit のスイッチのシステム触覚を使う。
export function initHaptics(win = window) {
  const { document, navigator } = win;
  const pulse = document.getElementById('tap-haptic');
  if (!pulse?.switch || !isIPhone(navigator)) return;

  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  function apply() {
    pulse.disabled = motion.matches;
    document.documentElement.classList.toggle('haptics-on', !motion.matches);
  }
  motion.addEventListener('change', apply);
  apply();
}

// API の有無と、端末から実際に返ってくる振動は別々に確認する。
export function timedHapticMethod(win) {
  const { navigator, document } = win;
  if (!isIPhone(navigator)) return null;
  if (typeof navigator.playHaptics === 'function') return 'playHaptics';
  if (typeof navigator.vibrate === 'function') return 'vibrate';
  if (!document.getElementById('tap-haptic')?.switch) return null;
  // iOS 26以降は UA の OS が18系で固定されるため Safari の Version を優先する。
  const ua = navigator.userAgent;
  const version = ua.match(/\bVersion\/(\d+)\.(\d+)\b/);
  const legacy = version ? version[1] === '18' && Number(version[2]) <= 3
    : /\biPhone OS 18_[0-3](?:_\d+)?\b/.test(ua);
  const afterTapOnly = version && ((version[1] === '18' && Number(version[2]) >= 4)
    || (version[1] === '26' && Number(version[2]) <= 4));
  if (legacy) return 'legacy';
  return afterTapOnly ? 'afterTap' : null;
}

// Vibration API は振動時間と休止時間を交互に受け取る。シーン内の連打を
// 一度に渡すと、描画処理で次のタイマーが遅れても打点の間隔を保てる。
function vibrationPattern(beats) {
  const pattern = [];
  let end = 0;
  for (const [offset, strength] of beats) {
    if (pattern.length) pattern.push(Math.max(0, offset - end));
    const duration = Math.round(8 + 20 * strength);
    pattern.push(duration);
    end = offset + duration;
  }
  return pattern;
}

export function createTimedHaptic(win) {
  const { navigator, document } = win;
  const method = timedHapticMethod(win);
  if (!method) return null;
  if (method === 'playHaptics') {
    return { fire: strength => navigator.playHaptics('tick', strength) };
  }
  if (method === 'vibrate') {
    let playingUntil = 0;
    function playPattern(beats) {
      const pattern = vibrationPattern(beats);
      const accepted = navigator.vibrate(pattern);
      if (accepted) playingUntil = win.performance.now() + pattern.reduce((a, b) => a + b, 0);
      return accepted;
    }
    return {
      playPattern,
      fire: strength => playPattern([[0, strength]]),
      stop() {
        if (playingUntil <= win.performance.now()) return;
        playingUntil = 0;
        try { navigator.vibrate(0); } catch { /* ページが非アクティブな場合 */ }
      },
    };
  }
  const pulse = document.getElementById('tap-haptic');
  // カードや SKIP の label は使わず、画面遷移・計測とは分離する。
  const label = document.createElement('label');
  label.hidden = true;
  label.htmlFor = pulse.id;
  document.body.appendChild(label);
  function tick() { if (!pulse.disabled && !document.hidden) label.click(); }
  if (method === 'legacy') return { fire: tick, dispose() { label.remove(); } };

  // Safari 18.4〜26.4 ではタップから約1秒以内のタイマーだけが候補。
  // 扇子や星の描画が間に合った場合に限り、次のタイマーで1回要求する。
  // https://github.com/samdenty/ios-vibrator-pro-max#limitations
  let timer, until, pending;
  function stop() {
    win.clearTimeout(timer);
    timer = pending = undefined;
  }
  function flush() {
    const now = win.performance.now();
    if (now >= until || document.hidden || pulse.disabled) return stop();
    if (pending != null && now - pending < 65) tick();
    pending = undefined;
    timer = win.setTimeout(flush, 20);
  }
  function afterTap() {
    stop();
    until = win.performance.now() + 950;
    timer = win.setTimeout(flush, 20);
  }
  afterTap();
  return {
    fire() { if (timer != null) pending = win.performance.now(); },
    afterTap, stop,
    dispose() { stop(); label.remove(); },
  };
}
