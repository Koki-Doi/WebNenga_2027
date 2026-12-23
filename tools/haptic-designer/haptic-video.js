// 動画の再生位置に合わせて、スピーカーで打点を鳴らす。
// 動画の音声には手を加えない。打点の低い音と動画の音は端末の出力で重なる。
import { createSpeakerHaptic } from '../../js/speaker-haptics.js';
import { normalizeDesign, planOf } from './haptic-track.js';

const AHEAD = .2;   // この先0.2秒ぶんの打点を、音声の時計に予約しておく。
const LATE = .06;   // これより遅れた打点は捨てる。映像とずれた衝撃は体感を損なう。
// 音声出力を開ける操作。指を置いた瞬間(pointerdown)は、iPhoneでは操作として数えられない。
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'];

// video は再生に使う要素、design は normalizeDesign が受け付ける形。
export function attachSpeakerHaptics(video, design, { win = window } = {}) {
  let current = normalizeDesign(design), plan = planOf(current.beats);
  let driver = null, next = 0, frame = 0, enabled = true;
  // 直近の再生の記録。実機で、打点を間に合うように予約できたかを確かめるのに使う。
  let stats = null, ticked = -1;   // ticked は直前の描画の時刻。まだなければ負。
  const clock = () => win.performance?.now() ?? 0;

  // offsetMs が正なら、打点を動画より遅らせて鳴らす。
  const position = () => video.currentTime - current.offsetMs / 1000;
  const rate = () => video.playbackRate || 1;
  function reindex(from) {
    next = plan.findIndex(group => group.time >= from);
    if (next < 0) next = plan.length;
  }
  function tick() {
    frame = win.requestAnimationFrame(tick);
    const stamp = clock();
    if (stats && ticked >= 0) stats.gap = Math.max(stats.gap, stamp - ticked);
    ticked = stamp;
    if (!driver || !enabled || video.paused || video.seeking) return;
    const now = position();
    while (next < plan.length && plan[next].time <= now + AHEAD * rate()) {
      const group = plan[next++];
      const delay = (group.time - now) / rate();
      if (delay < -LATE) {
        if (stats) stats.skipped++;
        continue;
      }
      // 止まっている出力に渡した打点は鳴らないことがあるので、鳴らせた数と分けて数える。
      const sounded = driver.playPattern(group.beats, { delay: Math.max(0, delay), until: group.until / rate() });
      if (!stats) continue;
      stats[sounded ? 'scheduled' : 'held']++;
      stats.lead = Math.min(stats.lead ?? Infinity, delay);
    }
  }
  function start() {
    driver?.stop();
    stats = { from: position(), scheduled: 0, held: 0, skipped: 0, lead: null, gap: 0 };
    ticked = -1;
    reindex(position() - LATE);
    win.cancelAnimationFrame(frame);
    frame = win.requestAnimationFrame(tick);
  }
  function halt() {
    win.cancelAnimationFrame(frame);
    frame = 0;
    driver?.stop();
  }
  // 音声出力は利用者の操作の中でしか開けない。標準の再生ボタンでも動くよう、操作を待ち受ける。
  function unlock() {
    if (driver) driver.afterTap();
    else driver = createSpeakerHaptic(win, current.tone);
  }
  const whileSeeking = () => driver?.stop();
  const afterSeek = () => { if (frame) start(); };

  for (const type of GESTURES) win.addEventListener(type, unlock, { capture: true, passive: true });
  video.addEventListener('playing', start);
  for (const type of ['pause', 'ended', 'waiting', 'emptied']) video.addEventListener(type, halt);
  video.addEventListener('seeking', whileSeeking);
  for (const type of ['seeked', 'ratechange']) video.addEventListener(type, afterSeek);

  return {
    unlock,
    get design() { return current; },
    // 直近の再生で、予約できた打点のまとまり(scheduled)、出力が止まっていて渡しただけのもの(held)、
    // 遅れて捨てたもの(skipped)、予約から鳴るまでの最短の余裕(lead 秒)、描画の最長の間隔(gap ミリ秒)。
    get stats() { return stats && { ...stats }; },
    // 音声出力の状態。まだ開いていなければ null。
    get audio() { return driver?.info() ?? null; },
    // 再生中に差し替えたときは、予約済みの打点はそのまま鳴らし、その先から新しいデザインに従う。
    setDesign(nextDesign) {
      const { hz, drive } = current.tone;
      current = normalizeDesign(nextDesign);
      plan = planOf(current.beats);
      if (hz !== current.tone.hz || drive !== current.tone.drive) driver?.setTone(current.tone);
      if (frame) reindex(position() + AHEAD * rate());
    },
    setEnabled(on) {
      enabled = !!on;
      if (!enabled) driver?.stop();
      else if (frame) reindex(position() - LATE);
    },
    // 1打だけすぐ鳴らす。打点を置いた手応えや、強さの試し打ちに使う。
    fire(strength) {
      unlock();
      return driver ? driver.fire(strength) : false;
    },
    dispose() {
      halt();
      for (const type of GESTURES) win.removeEventListener(type, unlock, { capture: true });
      video.removeEventListener('playing', start);
      for (const type of ['pause', 'ended', 'waiting', 'emptied']) video.removeEventListener(type, halt);
      video.removeEventListener('seeking', whileSeeking);
      for (const type of ['seeked', 'ratechange']) video.removeEventListener(type, afterSeek);
      driver?.dispose();
      driver = null;
    },
  };
}
