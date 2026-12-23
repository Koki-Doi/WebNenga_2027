// ガチャ演出の描画性能を計測用に要約する（平均FPS、最も重かった1秒間のFPS、最も長く止まったコマとその場面）。
const round1 = (v) => Math.round(v * 10) / 10;

export function createFrameStats() {
  let frames = 0, total = 0, winFrames = 0, winTime = 0, minFps = Infinity, longest = 0, longestIn;
  return {
    reset() {
      frames = total = winFrames = winTime = 0;
      minFps = Infinity;
      longest = 0;
      longestIn = undefined;
    },
    // dt: 前フレームからの実経過秒。タブ非表示などで1秒を超える間隔は描画負荷ではないので除外する。
    // phase: そのコマが映っていた場面
    add(dt, phase) {
      if (!(dt > 0) || dt > 1) return;
      if (dt > longest) { longest = dt; longestIn = phase; }
      frames++;
      total += dt;
      winFrames++;
      winTime += dt;
      if (winTime >= 1) {
        minFps = Math.min(minFps, winFrames / winTime);
        winFrames = 0;
        winTime = 0;
      }
    },
    summary() {
      if (!frames) return {};
      const avg = frames / total;
      return {
        avg_fps: round1(avg), min_fps: round1(Math.min(avg, minFps)),
        max_frame_ms: Math.round(longest * 1000), ...(longestIn ? { slow_phase: longestIn } : {}),
      };
    },
  };
}
