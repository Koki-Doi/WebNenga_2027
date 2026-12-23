// 動画に合わせた触覚デザインのデータと、音声からの打点の検出。画面や音声出力には依存しない。
import { TONE, render } from '../../js/speaker-haptics.js';

export const FORMAT = 'speaker-haptics/1';

const FLAM = 120;     // これより近い(ms)打点は一続きの連打として、1本の波形にまとめる。
const STEP = .005;    // 音声を調べる刻み。
const LOW_HZ = 160;   // 衝撃として体に響く低い帯域の上限。
const WIDE = .6;      // 全帯域の立ち上がりは控えめに数え、ハイハットのような細かい音を拾いすぎない。

// 読み込んだデータを検証して整える。壊れた値はここで止め、鳴らす側へ渡さない。
export function normalizeDesign(input = {}) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new TypeError('デザインの形式が違います。');
  if (input.beats !== undefined && !Array.isArray(input.beats)) throw new TypeError('打点が並びになっていません。');
  const byTime = new Map();
  for (const beat of input.beats ?? []) {
    const [time, strength] = Array.isArray(beat) ? beat : [];
    if (!Number.isFinite(time) || !Number.isFinite(strength) || time < 0) throw new TypeError('打点の時刻か強さが数値ではありません。');
    byTime.set(Math.round(time * 1000), Math.round(Math.min(1, Math.max(.05, strength)) * 100) / 100);
  }
  const hz = Number(input.tone?.hz), drive = Number(input.tone?.drive);
  return {
    format: FORMAT,
    video: typeof input.video === 'string' ? input.video.slice(0, 200) : '',
    duration: Number.isFinite(input.duration) && input.duration > 0 ? input.duration : 0,
    tone: { hz: hz >= 40 && hz <= 400 ? hz : TONE.hz, drive: drive >= 0 && drive <= 12 ? drive : TONE.drive },
    offsetMs: Math.min(500, Math.max(-500, Math.round(Number(input.offsetMs) || 0))),
    beats: [...byTime].sort((a, b) => a[0] - b[0]).map(([ms, strength]) => [ms / 1000, strength]),
  };
}

// 保存用の文字列。打点を1行ずつに並べ、差分を読みやすくする。
export function serialize(design) {
  const lines = design.beats.map(beat => '    ' + JSON.stringify(beat)).join(',\n');
  return JSON.stringify({ ...design, beats: [] }, null, 2)
    .replace('"beats": []', lines ? '"beats": [\n' + lines + '\n  ]' : '"beats": []') + '\n';
}

// 打点を鳴らす単位にまとめる。近い打点は連打として1つにし、次のまとまりの開始(until, ms)を添える。
export function planOf(beats) {
  const plan = [];
  let last = -Infinity;
  for (const [time, strength] of beats) {
    const group = plan[plan.length - 1];
    // 秒の引き算は誤差が出るので、msに丸めてから比べる。
    if (group && Math.round((time - last) * 1000) < FLAM) group.beats.push([Math.round((time - group.time) * 1000), strength]);
    else plan.push({ time, beats: [[0, strength]], until: Infinity });
    last = time;
  }
  plan.forEach((group, i) => {
    if (plan[i + 1]) group.until = Math.round((plan[i + 1].time - group.time) * 1000);
  });
  return plan;
}

// デザイン全体を1本の波形にする。動画編集ソフトで音声に重ねるための書き出し用。
export function renderTrack(sampleRate, { beats, tone, duration }) {
  const plan = planOf(beats);
  const end = plan.length ? plan[plan.length - 1].time + 1 : 0;
  const track = new Float32Array(Math.ceil(Math.max(duration, end) * sampleRate));
  for (const group of plan) {
    const data = render(sampleRate, group.beats, tone, group.until);
    const at = Math.round(group.time * sampleRate);
    for (let n = 0; n < data.length && at + n < track.length; n++) track[at + n] += data[n];
  }
  return track;
}

// 音声を5msごとに区切り、波形表示用の最大値と、低い帯域・全帯域のエネルギーを求める。
// 解析後は元の音声を手放せるよう、打点の検出に必要な値だけを残す。
export function analyze(channels, sampleRate) {
  const hop = Math.round(sampleRate * STEP);
  const frames = Math.floor(channels[0].length / hop);
  const peaks = new Float32Array(frames), low = new Float32Array(frames), wide = new Float32Array(frames);
  // 2次のローパスを2段重ねる。
  const w = 2 * Math.PI * LOW_HZ / sampleRate, cos = Math.cos(w), alpha = Math.sin(w) / Math.SQRT2;
  const b0 = (1 - cos) / 2 / (1 + alpha), b1 = 2 * b0, a1 = -2 * cos / (1 + alpha), a2 = (1 - alpha) / (1 + alpha);
  let s1 = 0, s2 = 0, s3 = 0, s4 = 0;
  for (let f = 0, n = 0; f < frames; f++) {
    let peak = 0, eLow = 0, eWide = 0;
    for (const end = n + hop; n < end; n++) {
      let x = 0;
      for (const channel of channels) {
        const v = channel[n];
        x += v;
        if (v > peak) peak = v; else if (-v > peak) peak = -v;
      }
      x /= channels.length;
      const y1 = b0 * x + s1; s1 = b1 * x - a1 * y1 + s2; s2 = b0 * x - a2 * y1;
      const y2 = b0 * y1 + s3; s3 = b1 * y1 - a1 * y2 + s4; s4 = b0 * y1 - a2 * y2;
      eLow += y2 * y2;
      eWide += x * x;
    }
    peaks[f] = peak;
    low[f] = eLow / hop;
    wide[f] = eWide / hop;
  }
  return { step: hop / sampleRate, peaks, low, wide };
}

// 直前80msの平均に対して、直近10msのエネルギーが何dB上がったか。
function riseOf(band, step) {
  const frames = band.length, before = Math.round(.08 / step);
  const sum = new Float64Array(frames + 1);
  let top = 0;
  for (let f = 0; f < frames; f++) {
    sum[f + 1] = sum[f] + band[f];
    if (band[f] > top) top = band[f];
  }
  // 無音からの立ち上がりを過大に数えないよう、最大値の-40dBを床にする。
  const floor = top * 1e-4 + 1e-12;
  const rise = new Float32Array(frames);
  for (let f = 1; f < frames; f++) {
    const from = Math.max(0, f - before), to = Math.min(frames, f + 2);
    const short = (sum[to] - sum[f]) / (to - f), prev = (sum[f] - sum[from]) / (f - from);
    rise[f] = Math.max(0, 10 * Math.log10((short + floor) / (prev + floor)));
  }
  return { rise, top: top + 1e-12 };
}

// 音が急に立ち上がった位置を打点の候補にする。sensitivity は0〜1で、大きいほど小さな立ち上がりも拾う。
export function pickBeats({ step, low, wide }, { sensitivity = .5, minGap = .15 } = {}) {
  const frames = low.length;
  const lows = riseOf(low, step), wides = riseOf(wide, step);
  const rise = lows.rise.map((value, f) => Math.max(value, WIDE * wides.rise[f]));
  // 必要な立ち上がりは14dB〜4dB。音量をそろえてある音声（ゲームの録画など）では、14dBを超える
  // 立ち上がりはほぼ現れない。114秒のゲーム録画では、13dBで3個、11dBで16個、9dBで約80個、4dBで378個だった。
  const need = 14 - 10 * Math.min(1, Math.max(0, sensitivity));
  const around = Math.round(.03 / step);
  const found = [];
  for (let f = 1; f < frames; f++) {
    if (rise[f] < need) continue;
    let isPeak = true;
    for (let k = 1; k <= around && isPeak; k++) {
      if (rise[f - k] >= rise[f] || (f + k < frames && rise[f + k] > rise[f])) isPeak = false;
    }
    if (isPeak) found.push(f);
  }
  // 近すぎる候補は、立ち上がりの大きいほうを残す。
  const kept = [];
  for (const f of [...found].sort((a, b) => rise[b] - rise[a])) {
    if (kept.every(other => Math.abs(other - f) * step >= minGap)) kept.push(f);
  }
  kept.sort((a, b) => a - b);
  // 立ち上がりから50msの大きさを強さにする。拾った打点のうち最も大きいものを1とし、
  // そこから24dB下までを0.3〜1に割り当てる。
  const loud = kept.map(f => {
    let peak = 0;
    for (let k = f; k < Math.min(frames, f + Math.round(.05 / step)); k++) {
      peak = Math.max(peak, low[k] / lows.top, .5 * wide[k] / wides.top);
    }
    return peak;
  });
  const loudest = Math.max(1e-12, ...loud);
  return kept.map((f, i) => {
    const x = Math.min(1, Math.max(0, (10 * Math.log10(loud[i] / loudest + 1e-9) + 24) / 24));
    return [Math.round(f * step * 1000) / 1000, Math.round((.3 + .7 * x) * 20) / 20];
  });
}

// Appleの触覚パターン形式。アプリ側の実装や既存の設計データとやり取りするために使う。
export function toAhap({ beats }) {
  return {
    Version: 1,
    Pattern: beats.map(([time, strength]) => ({ Event: {
      Time: time,
      EventType: 'HapticTransient',
      EventParameters: [
        { ParameterID: 'HapticIntensity', ParameterValue: strength },
        { ParameterID: 'HapticSharpness', ParameterValue: .5 },
      ],
    } })),
  };
}
export function beatsFromAhap(ahap) {
  if (!Array.isArray(ahap?.Pattern)) throw new TypeError('AHAPの Pattern が見つかりません。');
  return ahap.Pattern
    .filter(item => typeof item?.Event?.EventType === 'string' && item.Event.EventType.startsWith('Haptic'))
    .map(({ Event }) => [
      Event.Time,
      Event.EventParameters?.find(p => p.ParameterID === 'HapticIntensity')?.ParameterValue ?? 1,
    ]);
}

// 16ビット・モノラルのWAV。
export function encodeWav(samples, sampleRate) {
  const bytes = new Uint8Array(44 + samples.length * 2), view = new DataView(bytes.buffer);
  const text = (at, value) => { for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i); };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  }
  return bytes;
}
