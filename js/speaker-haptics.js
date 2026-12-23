// iPhone のスピーカーを振動子の代わりに使う。
// Safari から本体のモーターを動かせるのは、指が触れている間の標準スイッチに限られる。
// 音声は一度の操作で再生を許可されれば、指を離した後も任意の時刻に鳴らせる。

// 振動体感は知覚特性と機器の特性の両方で決まる（昆陽『HapticDesign』第1回 24ページ）。
// スピーカーが本体を揺らす力は振動モーターよりはるかに小さいため、振幅は常に最大にして、
// 実機で最も手に響いた低い帯域を鳴らす。drive は波の角の立て方で、0 が正弦波、
// 大きいほど矩形波に近づく。同じ最大振幅のまま基本波が最大1.27倍になり、音も大きくなる。
export const TONE = { hz: 120, drive: 2 };

const ATTACK = .005;  // 立ち上がり。打点の鋭さを残しつつ破裂音を避ける。
const CUT = .03;      // 次の打点のこれだけ手前から絞り始める。
const FALL = .02;     // 絞りきるまでの時間。残りの10msが無振動の谷になる。
const FADE = .03;     // 途中で止めるときの減衰。
// 再生の再開が遅れた場面は捨てる。映像とずれた衝撃は体感を損なう。
const LATE_MS = 150;

const rise = x => Math.sin(Math.PI / 2 * x) ** 2;
const fall = x => Math.cos(Math.PI / 2 * Math.min(1, x)) ** 2;
function wave(phase, drive) {
  const s = Math.sin(phase);
  return drive ? Math.tanh(drive * s) / Math.tanh(drive) : s;
}

// 場面ひとつぶんの波形。beats は [場面の先頭からの遅延ms, 強さ] の並び。
// 皮膚は振動が長く続くほど強く感じるので、強さは振幅ではなく長さで表す。
// 打点ごとに鋭く立ち上げ、次の打点の直前で切って連打を際立たせる。
// 最後の打点の後ろに、場面で最も強い打点に応じた長さの余韻を伸ばす。
// until は次の場面が始まる時刻(ms)。余韻がそこに届く場合は、連打と同じ切り方で手前で止める。
export function render(sampleRate, beats, { hz, drive } = TONE, until = Infinity) {
  const peak = Math.min(1, Math.max(0, ...beats.map(([, strength]) => strength)));
  const hold = Math.max(.02, .2 * peak - .01), release = .03 + .15 * peak;
  const last = beats[beats.length - 1][0] / 1000;
  const stop = until / 1000 - CUT;
  const total = Math.min(last + ATTACK + hold + release, stop + FALL);
  const data = new Float32Array(Math.max(1, Math.ceil(total * sampleRate)));
  beats.forEach(([offset], i) => {
    const start = offset / 1000;
    const cut = i + 1 < beats.length ? beats[i + 1][0] / 1000 - CUT : stop;
    const end = Math.min(start + ATTACK + hold + release, cut + FALL);
    for (let n = Math.ceil(start * sampleRate); n < end * sampleRate && n < data.length; n++) {
      const at = n / sampleRate, t = at - start;
      const body = t < ATTACK ? rise(t / ATTACK) : t < ATTACK + hold ? 1 : fall((t - ATTACK - hold) / release);
      data[n] = Math.max(data[n], body * (at < cut ? 1 : fall((at - cut) / FALL)));
    }
  });
  for (let n = 0; n < data.length; n++) data[n] *= wave(2 * Math.PI * hz * n / sampleRate, drive);
  return data;
}

// 利用者の操作の中で呼ぶ。操作の外で作った AudioContext は iOS では鳴らない。
export function createSpeakerHaptic(win, tone = TONE) {
  const AudioContext = win.AudioContext ?? win.webkitAudioContext;
  if (!AudioContext) return null;
  let ctx;
  try { ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return null; }
  const buffers = new Map();
  const playing = new Map();

  function resume() {
    if (ctx.state === 'running' || ctx.state === 'closed') return Promise.resolve();
    return ctx.resume().catch(() => {});
  }
  function cached(key, beats, until) {
    let buffer = buffers.get(key);
    if (!buffer) {
      const data = render(ctx.sampleRate, beats, tone, until);
      buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buffer.getChannelData(0).set(data);
      // 長い動画では切り方の違う波形が増え続けるので、溜まったら作り直す。
      if (buffers.size >= 256) buffers.clear();
      buffers.set(key, buffer);
    }
    return buffer;
  }
  function bufferFor(beats, until) {
    const key = beats.join('|');
    const whole = cached(key, beats);
    // 余韻が次の場面に届かなければ、切らない波形をそのまま使う。
    if (whole.length <= (until / 1000 - CUT) * ctx.sampleRate) return whole;
    return cached(key + '<' + Math.round(until), beats, until);
  }
  function start(beats, delay, until) {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = bufferFor(beats, until);
    source.connect(gain);
    gain.connect(ctx.destination);
    source.onended = () => playing.delete(source);
    source.start(delay > 0 ? ctx.currentTime + delay : 0);
    playing.set(source, gain);
  }
  // 場面の連打は1本の波形にして渡す。描画が詰まっても打点の間隔は崩れない。
  // delay は鳴らし始めるまでの秒数。動画に合わせるときは、音声の時計に少し先の打点を予約する。
  function playPattern(beats, { delay = 0, until = Infinity } = {}) {
    if (ctx.state === 'closed') return false;
    if (ctx.state === 'running') {
      start(beats, delay, until);
      return true;
    }
    // 止まっている出力に渡すと、再開した瞬間に古い場面が鳴る。
    const asked = win.performance.now();
    resume().then(() => {
      if (ctx.state === 'running' && win.performance.now() - asked < LATE_MS) start(beats, delay, until);
    });
    return false;
  }
  // 波の途中で切ると破裂音になるため、短く絞ってから止める。
  function stop() {
    const now = ctx.currentTime;
    for (const [source, gain] of playing) {
      try {
        gain.gain.setValueAtTime(1, now);
        gain.gain.linearRampToValueAtTime(0, now + FADE);
        source.stop(now + FADE);
      } catch { /* 出力を閉じた後 */ }
    }
    playing.clear();
  }
  resume();
  return {
    playPattern,
    fire: strength => playPattern([[0, strength]]),
    // 着信などで止まった音声は、次の操作の中でだけ再開できる。
    afterTap() { resume(); },
    // 高さと波の形を差し替える。作り置きの波形は次に鳴らすときに作り直す。
    setTone(next) {
      tone = { ...next };
      buffers.clear();
    },
    stop,
    // 実機で確かめるための、音声出力の状態。遅れは秒。端末が値を出さないときは null。
    info: () => ({
      state: ctx.state,
      sampleRate: ctx.sampleRate,
      baseLatency: ctx.baseLatency ?? null,
      outputLatency: ctx.outputLatency ?? null,
    }),
    dispose() {
      stop();
      if (ctx.state !== 'closed') ctx.close().catch(() => {});
    },
  };
}
