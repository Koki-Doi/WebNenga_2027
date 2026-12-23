// ハプティックデザインツールの画面。動画を読み込み、打点を置き、動画と一緒に鳴らして確かめる。
import { TONE } from '../../js/speaker-haptics.js';
import {
  analyze, beatsFromAhap, encodeWav, normalizeDesign, pickBeats, renderTrack, serialize, toAhap,
} from './haptic-track.js';
import { attachSpeakerHaptics } from './haptic-video.js';

const $ = id => document.getElementById(id);
const video = $('video'), strip = $('strip'), pen = strip.getContext('2d');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
// これより大きい動画や長い動画は、音声の解析で端末のメモリーを使い切るおそれがある。
const MAX_BYTES = 200 * 1024 * 1024, MAX_SECONDS = 15 * 60;
const HIT = 18;   // タイムライン上で打点をつかめる距離(px)。
const INK = '#221d1a', SEAL = '#97251d', WAVE = '#9a8c7c', MUTED = '#5c5148';

let design = normalizeDesign({ tone: TONE });
let analysis = null;   // 音声の解析結果。波形の表示と打点の検出に使う。
let proposal = [];     // いまの「拾う細かさ」で置かれる打点。
let selected = -1;
let view = { start: 0, span: 0 };
let drag = null;       // タイムラインをなぞっている間の状態。
let undoStack = [];
let strength = .6;     // 新しく置く打点の強さ。最後に触った強さを引き継ぐ。
let hasVideo = false;  // 動画を選んだか。長さが分かる前でも再生は押せるようにする。
let objectUrl = '';
let painting = 0, loadId = 0;

let shelfName = '';    // PCから配信された動画の名前。端末内のファイルでは空。
let revision = null;   // PCに保存されているデザインの版。ほかの端末の変更を上書きしないために送る。
let theirs = null;     // 保存を断られたときの、PC側の版。
let unsaved = false;
let saveTimer = 0, saving = Promise.resolve();

const haptics = attachSpeakerHaptics(video, design);
// このツールの音は、どれも利用者がボタンを押して鳴らす。iPhoneの消音モードでも鳴らし、
// 動画の再生中（消音モードでも鳴る）と停止中で挙動をそろえる。
if (navigator.audioSession) navigator.audioSession.type = 'playback';

// ---- PCへの動作の報告 ----

// iPhoneで起きたことをPCで確かめられるよう、再生・試し打ち・音声出力の状態・エラーを、配信しているPCへ知らせる。
// PCのツールから配信されているかが分かるまでは溜めておき、静的に配信されているときは送らない。
let served = null;
const outbox = [];
function report(event, detail = {}) {
  if (served === false) return;
  if (served === null) return void (outbox.length < 20 && outbox.push([event, detail]));
  fetch('./api/report', { method: 'POST', body: JSON.stringify({ event, detail }), keepalive: true }).catch(() => {});
}
// 音声出力の状態を短い文字列にする。遅れは「処理の分＋出力の分」。
function audioNow() {
  const audio = haptics.audio;
  if (!audio) return '未開始';
  const ms = seconds => seconds === null ? '?' : Math.round(seconds * 1000);
  return `${audio.state} ${audio.sampleRate}Hz 遅れ${ms(audio.baseLatency)}+${ms(audio.outputLatency)}ms`;
}
window.addEventListener('error', event => {
  report('error', { message: String(event.message), at: String(event.filename ?? '').split('/').pop() + ':' + event.lineno });
});
window.addEventListener('unhandledrejection', event => {
  report('error', { message: String(event.reason?.message ?? event.reason) });
});
report('open', {
  ua: navigator.userAgent,
  view: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
  touch: navigator.maxTouchPoints,
  audioSession: navigator.audioSession ? navigator.audioSession.type : 'なし',
});

const duration = () => Number.isFinite(video.duration) ? video.duration : 0;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
// forPc は、PCへ知らせる文面。端末内のファイルの名前を含む文面は、名前を除いたものを渡す。
function say(text, forPc = text) {
  if ($('status').textContent !== text) report('status', { text: forPc });
  $('status').textContent = text;
}
function clock(seconds, digits = 2) {
  const minutes = Math.floor(seconds / 60);
  return minutes + ':' + (seconds - minutes * 60).toFixed(digits).padStart(digits ? digits + 3 : 2, '0');
}

// ---- デザインの更新 ----

function apply(change) {
  design = normalizeDesign({ ...design, ...change });
  haptics.setDesign(design);
  refresh();
  if (!shelfName) return;
  unsaved = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveToShelf, 600);
}
function setBeats(beats) {
  undoStack.push(design.beats);
  if (undoStack.length > 100) undoStack.shift();
  apply({ beats });
}
const indexAt = ms => design.beats.findIndex(([time]) => Math.round(time * 1000) === ms);
function moveSelected(time, power = design.beats[selected][1]) {
  const ms = Math.round(clamp(time, 0, duration()) * 1000);
  setBeats([...design.beats.filter((_, i) => i !== selected), [ms / 1000, power]]);
  select(indexAt(ms));
}

// ---- 一覧と選んだ打点 ----

function select(index, seek = false) {
  selected = index;
  const beat = design.beats[index], list = $('list');
  $('editor').disabled = !beat;
  [...list.children].forEach((item, i) => {
    item.firstChild.setAttribute('aria-pressed', i === index);
    // ページ全体は動かさず、一覧の中だけを送る。
    if (i === index) list.scrollTop = item.offsetTop - list.clientHeight / 2;
  });
  if (beat) {
    strength = beat[1];
    $('beatTime').value = beat[0].toFixed(2);
    $('beatStrength').value = beat[1];
    $('beatStrengthOut').textContent = beat[1].toFixed(2);
    if (seek) seekTo(beat[0]);
  } else {
    $('beatTime').value = $('beatStrengthOut').textContent = '';
  }
  draw();
}
function refresh() {
  const ready = duration() > 0, count = design.beats.length;
  $('play').disabled = !hasVideo;
  for (const id of ['mark', 'seek', 'saveJson', 'saveAhap', 'saveWav']) $(id).disabled = !ready;
  $('seek').max = duration();
  $('count').textContent = count ? count + '個' : '';
  $('listEmpty').hidden = count > 0;
  $('undo').disabled = !undoStack.length;
  $('clear').disabled = !count;
  $('list').replaceChildren(...design.beats.map(([time, power], i) => {
    const item = document.createElement('li'), button = document.createElement('button');
    const at = document.createElement('span'), how = document.createElement('span');
    button.type = 'button';
    at.textContent = clock(time);
    how.textContent = '強さ ' + power.toFixed(2);
    button.append(at, how);
    button.addEventListener('click', () => select(i, true));
    item.append(button);
    return item;
  }));
  showZoom();
  select(selected < count ? selected : -1);
}
function propose() {
  const value = Number($('sensitivity').value);
  $('sensitivityOut').textContent = value <= .25 ? '大きな音だけ' : value >= .75 ? '小さな音まで' : '標準';
  proposal = analysis ? pickBeats(analysis, { sensitivity: value }) : [];
  $('detect').disabled = !analysis;
  $('detect').textContent = analysis ? `音から打点を置く（${proposal.length}個）` : '音から打点を置く';
}

// ---- タイムライン ----

function fit() {
  const ratio = window.devicePixelRatio || 1, box = strip.getBoundingClientRect();
  strip.width = Math.round(box.width * ratio);
  strip.height = Math.round(box.height * ratio);
  draw();
}
function draw() {
  const ratio = window.devicePixelRatio || 1, width = strip.width / ratio, height = strip.height / ratio;
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  pen.clearRect(0, 0, width, height);
  if (!duration() || !view.span) return;
  const x = time => (time - view.start) / view.span * width;
  const floor = height - 24, top = 14;
  if (analysis) {
    pen.fillStyle = WAVE;
    const middle = (top + floor) / 2, perPixel = view.span / width / analysis.step;
    for (let px = 0; px < width; px++) {
      const from = Math.max(0, Math.floor((view.start + px / width * view.span) / analysis.step));
      let peak = 0;
      for (let f = from; f < from + Math.max(1, perPixel) && f < analysis.peaks.length; f++) peak = Math.max(peak, analysis.peaks[f]);
      const bar = Math.max(1, peak * (floor - top));
      pen.fillRect(px, middle - bar / 2, 1, bar);
    }
  }
  // 目盛りは64px以上あけて置く。
  const unit = [.1, .5, 1, 5, 10, 30, 60, 300].find(step => step / view.span * width >= 64) ?? 600;
  pen.fillStyle = pen.strokeStyle = MUTED;
  pen.lineWidth = 1;
  pen.font = '14px system-ui, sans-serif';
  pen.textBaseline = 'top';
  pen.beginPath();
  pen.moveTo(0, floor + .5);
  pen.lineTo(width, floor + .5);
  for (let time = Math.ceil(view.start / unit) * unit; time <= view.start + view.span; time += unit) {
    pen.moveTo(Math.round(x(time)) + .5, floor);
    pen.lineTo(Math.round(x(time)) + .5, floor + 5);
    pen.fillText(clock(time, unit < 1 ? 1 : 0), x(time) + 3, floor + 6);
  }
  pen.stroke();
  // 打点は朱の印。強いほど高く、大きく押す。
  const now = video.currentTime;
  design.beats.forEach(([time, power], i) => {
    if (drag?.moved && i === selected) time = drag.time;
    const at = x(time);
    if (at < -20 || at > width + 20) return;
    const head = floor - 12 - power * (floor - top - 24), radius = 5 + 4 * power;
    pen.strokeStyle = pen.fillStyle = SEAL;
    pen.lineWidth = 2;
    pen.beginPath();
    pen.moveTo(at, floor);
    pen.lineTo(at, head);
    pen.stroke();
    pen.beginPath();
    pen.arc(at, head, radius, 0, Math.PI * 2);
    pen.fill();
    // 鳴った瞬間の印に輪を重ねる。動きを減らす設定では出さない。
    const firing = !video.paused && !reduceMotion.matches && now >= time && now - time < .12;
    if (i === selected || firing) {
      pen.strokeStyle = i === selected ? INK : SEAL;
      pen.lineWidth = i === selected ? 3 : 2;
      pen.beginPath();
      pen.arc(at, head, radius + 4, 0, Math.PI * 2);
      pen.stroke();
    }
  });
  pen.fillStyle = INK;
  pen.fillRect(Math.round(x(now)) - 1, 0, 2, floor);
  pen.beginPath();
  pen.moveTo(x(now) - 6, 0);
  pen.lineTo(x(now) + 6, 0);
  pen.lineTo(x(now), 9);
  pen.fill();
}
// 再生位置が見えている範囲から出たら、範囲のほうを送る。
function keepVisible(time) {
  if (time >= view.start && time <= view.start + view.span * .95) return;
  view.start = clamp(time - view.span * .1, 0, Math.max(0, duration() - view.span));
}
function showZoom() {
  const total = duration();
  $('wider').disabled = !total || view.span >= total;
  $('closer').disabled = !total || view.span <= Math.min(2, total);
  $('span').textContent = total ? '表示している長さ ' + view.span.toFixed(view.span < 10 ? 1 : 0) + '秒' : '';
}
function zoom(factor) {
  const total = duration(), now = video.currentTime;
  const span = clamp(view.span * factor, Math.min(2, total), total);
  const anchor = clamp((now - view.start) / view.span, 0, 1);
  view = { span, start: clamp(now - span * anchor, 0, total - span) };
  showZoom();
  draw();
}
function locate(event) {
  const box = strip.getBoundingClientRect(), px = event.clientX - box.left;
  return { px, width: box.width, time: clamp(view.start + px / box.width * view.span, 0, duration()) };
}
strip.addEventListener('pointerdown', event => {
  if (!duration() || !event.isPrimary || event.button > 0) return;
  const { px, width, time } = locate(event);
  let index = -1, nearest = HIT;
  design.beats.forEach(([at], i) => {
    const distance = Math.abs((at - view.start) / view.span * width - px);
    if (distance < nearest) { index = i; nearest = distance; }
  });
  strip.setPointerCapture(event.pointerId);
  // 印のない所は再生位置の移動で、押したままなぞると映像を送れる。印の上は、その打点を選んで動かす。
  drag = index < 0
    ? { id: event.pointerId, scrub: true, from: px, time, waiting: true }
    : { id: event.pointerId, index, from: px, time: design.beats[index][0], moved: false, waiting: true };
  // 指では、ページを縦に送ろうとして触れただけのこともある。横になぞるか離すまで、何も動かさない。
  if (event.pointerType !== 'touch') engage();
});
// 押した場所に応じた最初の反応。1回のなぞりで1度だけ行う。
function engage() {
  if (!drag.waiting) return;
  drag.waiting = false;
  if (drag.scrub) {
    select(-1);
    seekTo(drag.time);
  } else {
    select(drag.index, video.paused);
  }
}
strip.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.id) return;
  const { px, time } = locate(event);
  if (drag.waiting) {
    if (Math.abs(px - drag.from) < 5) return;
    engage();
  }
  if (drag.scrub) return seekTo(time);
  if (!drag.moved && Math.abs(px - drag.from) < 5) return;
  drag.moved = true;
  drag.time = time;
  // 止めているときは映像も一緒に動かし、衝撃のコマに合わせられるようにする。
  if (video.paused) video.currentTime = time;
  draw();
});
function drop(event) {
  if (!drag || event.pointerId !== drag.id) return;
  // 動かさずに指を離したら、その場所を押したものとして扱う。縦に送り始めて取り消されたときは何もしない。
  if (event.type === 'pointerup') engage();
  const { moved, time } = drag;
  drag = null;
  if (moved && event.type === 'pointerup') moveSelected(time);
  else showTime();
}
strip.addEventListener('pointerup', drop);
strip.addEventListener('pointercancel', drop);
new ResizeObserver(fit).observe(strip);

// ---- 再生 ----

function seekTo(time) {
  video.currentTime = clamp(time, 0, duration());
}
function showTime() {
  const now = video.currentTime;
  if (!drag) keepVisible(now);
  $('seek').value = now;
  $('clock').textContent = clock(now) + ' / ' + clock(duration());
  draw();
}
function paint() {
  painting = requestAnimationFrame(paint);
  showTime();
}
function toggle() {
  haptics.unlock();
  if (!video.paused) return video.pause();
  video.play().catch(() => say('再生を始められませんでした。もう一度押してください。'));
}
function mark() {
  const ms = Math.round(video.currentTime * 1000);
  setBeats([...design.beats, [ms / 1000, strength]]);
  select(indexAt(ms));
  haptics.fire(strength);
}
function removeSelected() {
  if (selected < 0) return;
  setBeats(design.beats.filter((_, i) => i !== selected));
  select(-1);
}
function undo() {
  if (!undoStack.length) return;
  const beats = undoStack.pop();
  selected = -1;
  apply({ beats });
}
// 1打だけ鳴らして確かめる。鳴らせたかどうかと、そのときの設定をPCへ知らせる。
function tryTone(power = 1) {
  const sounded = haptics.fire(power);
  report('try', { ...design.tone, strength: power, sounded, audio: audioNow() });
}
let reportedPlay = true;   // 一時停止と再生の終わりは続けて届くので、1回の再生につき1度だけ知らせる。
function reportPlay(why) {
  const stats = haptics.stats;
  if (reportedPlay || !stats) return;
  reportedPlay = true;
  report('play', {
    why,
    from: Number(stats.from.toFixed(2)),
    to: Number(video.currentTime.toFixed(2)),
    scheduled: stats.scheduled,
    held: stats.held,
    skipped: stats.skipped,
    leadMs: stats.lead === null ? null : Math.round(stats.lead * 1000),
    gapMs: Math.round(stats.gap),
    enabled: $('enabled').checked,
    tone: design.tone,
    offsetMs: design.offsetMs,
    audio: audioNow(),
  });
}
video.addEventListener('play', () => {
  $('play').textContent = '一時停止';
  cancelAnimationFrame(painting);
  paint();
  reportedPlay = false;
});
for (const type of ['pause', 'ended']) {
  video.addEventListener(type, () => {
    $('play').textContent = '再生';
    cancelAnimationFrame(painting);
    showTime();
    reportPlay(type);
  });
}
for (const type of ['seeked', 'timeupdate']) video.addEventListener(type, () => { if (video.paused) showTime(); });
$('play').addEventListener('click', toggle);
$('mark').addEventListener('click', mark);
$('seek').addEventListener('input', event => seekTo(Number(event.target.value)));
$('wider').addEventListener('click', () => zoom(2));
$('closer').addEventListener('click', () => zoom(.5));

$('beatTime').addEventListener('change', event => {
  const time = Number(event.target.value);
  if (Number.isFinite(time) && selected >= 0) moveSelected(time);
});
for (const [id, step] of [['earlier', -.01], ['later', .01]]) {
  $(id).addEventListener('click', () => {
    moveSelected(design.beats[selected][0] + step);
    if (video.paused) seekTo(design.beats[selected][0]);
  });
}
$('beatStrength').addEventListener('input', event => {
  $('beatStrengthOut').textContent = Number(event.target.value).toFixed(2);
});
$('beatStrength').addEventListener('change', event => moveSelected(design.beats[selected][0], Number(event.target.value)));
$('tryBeat').addEventListener('click', () => tryTone(Number($('beatStrength').value)));
$('remove').addEventListener('click', removeSelected);
$('undo').addEventListener('click', undo);
$('clear').addEventListener('click', () => { selected = -1; setBeats([]); });

// 部品にフォーカスがあるときは、その部品の操作を優先する。
document.addEventListener('keydown', event => {
  if (event.target.closest?.('input, select, textarea, button, a') || !duration()) return;
  const step = event.shiftKey ? .1 : .01;
  if ((event.ctrlKey || event.metaKey) && event.key === 'z') undo();
  else if (event.ctrlKey || event.metaKey || event.altKey) return;
  else if (event.key === ' ') toggle();
  else if (event.key === 'b' || event.key === 'B') mark();
  else if ((event.key === 'Delete' || event.key === 'Backspace') && selected >= 0) removeSelected();
  else if (event.key === 'ArrowLeft' && selected >= 0) moveSelected(design.beats[selected][0] - step);
  else if (event.key === 'ArrowRight' && selected >= 0) moveSelected(design.beats[selected][0] + step);
  else return;
  event.preventDefault();
});

// ---- 音から打点を置く ----

$('sensitivity').addEventListener('input', propose);
$('detect').addEventListener('click', () => {
  selected = -1;
  setBeats(proposal);
  say(proposal.length ? `音から${proposal.length}個の打点を置きました。` : '打点にできる音の立ち上がりが見つかりませんでした。拾う細かさを上げてください。');
});

// ---- 鳴らし方 ----

// 比べ打ちの高さ。どれも同じ長さの1打なので、手への響き方を高さだけで比べられる。
const PITCHES = [60, 80, 100, 120, 160, 200, 250, 320, 400];
$('pitches').replaceChildren(...PITCHES.map(hz => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = hz;
  button.addEventListener('click', () => {
    apply({ tone: { ...design.tone, hz } });
    showTone();
    tryTone();
  });
  return button;
}));
function showTone() {
  $('hz').value = design.tone.hz;
  $('hzOut').textContent = design.tone.hz + ' Hz';
  [...$('pitches').children].forEach((button, i) => button.setAttribute('aria-pressed', PITCHES[i] === design.tone.hz));
  for (const radio of document.getElementsByName('drive')) radio.checked = Number(radio.value) === design.tone.drive;
  $('offset').value = design.offsetMs;
  $('offsetOut').textContent = (design.offsetMs > 0 ? '+' : '') + design.offsetMs + ' ミリ秒';
}
$('enabled').addEventListener('change', event => haptics.setEnabled(event.target.checked));
$('hz').addEventListener('input', event => {
  apply({ tone: { ...design.tone, hz: Number(event.target.value) } });
  showTone();
});
// つまみを離したら、その高さで1打鳴らす。
$('hz').addEventListener('change', () => tryTone());
for (const radio of document.getElementsByName('drive')) {
  radio.addEventListener('change', () => {
    apply({ tone: { ...design.tone, drive: Number(radio.value) } });
    tryTone();
  });
}
$('offset').addEventListener('input', event => {
  apply({ offsetMs: Number(event.target.value) });
  showTone();
});
$('tryTone').addEventListener('click', () => tryTone());
// 感じたことの記録。押したときの設定と、動画を再生していたかを添えてPCへ知らせる。
const SHAPES = { 0: 'なめらか', 2: '中間', 8: '角ばった' };
for (const button of document.querySelectorAll('#feel button')) {
  button.addEventListener('click', () => {
    const about = button.parentElement.dataset.about, feel = button.dataset.feel, { hz, drive } = design.tone;
    report('feel', { about, feel, hz, drive, withVideo: !video.paused, audio: audioNow() });
    $('feelOut').textContent = `${about}「${feel}」を記録しました（${hz} Hz・${SHAPES[drive] ?? '形 ' + drive}${video.paused ? '' : '・動画を再生中'}）。`;
  });
}

// ---- 動画の読み込み ----

async function decode(bytes) {
  const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
  // 解析には低い帯域と音量の変化だけを使うので、標本化周波数を下げてメモリーを節約する。
  // 低い周波数を受け付けないブラウザーでは、標準の44.1kHzで読む。
  let context;
  try { context = new Offline(1, 1, 22050); } catch { context = new Offline(1, 1, 44100); }
  const audio = await new Promise((resolve, reject) => {
    context.decodeAudioData(bytes, resolve, reject)?.catch(reject);
  });
  const channels = [];
  for (let c = 0; c < audio.numberOfChannels; c++) channels.push(audio.getChannelData(c));
  return analyze(channels, audio.sampleRate);
}
// source は { name, url, size, bytes() }。saved は一緒に読み込む保存済みのデザイン。
async function loadVideo(source, saved) {
  const id = ++loadId;
  video.pause();
  URL.revokeObjectURL(objectUrl);
  objectUrl = source.url.startsWith('blob:') ? source.url : '';
  analysis = null;
  undoStack = [];
  selected = -1;
  hasVideo = true;
  design = normalizeDesign({ ...(saved ?? { tone: design.tone, offsetMs: design.offsetMs }), video: source.name });
  haptics.setDesign(design);
  say('動画を読み込んでいます。');
  $('empty').hidden = true;
  const waiting = new AbortController();
  const loaded = new Promise((resolve, reject) => {
    video.addEventListener('loadedmetadata', resolve, { signal: waiting.signal });
    video.addEventListener('error', reject, { signal: waiting.signal });
  });
  // 位置を指定して、iPhoneでも再生する前に最初のコマを表示させる。
  video.src = source.url + '#t=0.001';
  video.load();
  showTone();
  propose();
  refresh();
  try {
    await loaded;
  } catch {
    if (id !== loadId) return;
    hasVideo = false;
    refresh();
    return say('この動画は再生できません。別のファイルを選んでください。');
  } finally {
    waiting.abort();
  }
  if (id !== loadId) return;
  design = normalizeDesign({ ...design, duration: duration() });
  haptics.setDesign(design);
  view = { start: 0, span: Math.min(duration(), 30) };
  refresh();
  showTime();
  // 端末内のファイルの名前はPCへ送らない。
  const about = { name: shelfName || '（端末内のファイル）', seconds: Number(duration().toFixed(2)), bytes: source.size, beats: design.beats.length };
  if (source.size > MAX_BYTES || duration() > MAX_SECONDS) {
    report('video', { ...about, analysis: '省略' });
    return say('動画が大きいため、音声の解析を省きました。打点は手で置けます。');
  }
  say('音声を調べています。');
  const began = performance.now();
  try {
    const result = await decode(await source.bytes());
    if (id !== loadId) return;
    analysis = result;
    say(design.beats.length ? '準備ができました。' : '準備ができました。「音から打点を置く」で候補を置けます。');
  } catch (error) {
    if (id !== loadId) return;
    report('video', { ...about, analysis: '失敗: ' + String(error?.message ?? error), ms: Math.round(performance.now() - began) });
    say('この動画の音声を読み取れませんでした。打点は手で置くか、PCで置いたデザインを読み込んでください。');
  }
  propose();
  draw();
  if (analysis) report('video', { ...about, analysis: '成功', found: proposal.length, ms: Math.round(performance.now() - began) });
}
$('file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  await saveToShelf();
  shelfName = '';
  unsaved = false;
  $('shelf').value = '';
  $('reload').hidden = $('overwrite').hidden = true;
  $('saved').textContent = '';
  loadVideo({ name: file.name, url: URL.createObjectURL(file), size: file.size, bytes: () => file.arrayBuffer() });
});

// ---- PCから配信された動画と、そのデザインの保存 ----

const shelfUrl = (kind, name) => `./api/${kind}/` + encodeURIComponent(name);
async function fetchSaved(name) {
  const response = await fetch(shelfUrl('design', name), { cache: 'no-store' });
  if (response.status !== 200) return { revision: null };
  const found = response.headers.get('etag');
  try {
    return { revision: found, design: normalizeDesign(await response.json()) };
  } catch {
    return { revision: found };
  }
}
async function saveNow() {
  clearTimeout(saveTimer);
  if (!unsaved) return;
  unsaved = false;
  const name = shelfName;
  let response = null;
  try {
    response = await fetch(shelfUrl('design', name), {
      method: 'PUT',
      body: serialize(design),
      headers: revision ? { 'If-Match': revision } : {},
      keepalive: document.hidden,  // 画面を閉じる途中でも届くようにする。
    });
  } catch { /* PCに届かない */ }
  if (name !== shelfName) return;
  if (response?.ok) {
    revision = response.headers.get('etag');
    $('overwrite').hidden = true;
    $('saved').textContent = `PCに保存しました（${new Date().toLocaleTimeString('ja-JP')}）。`;
    return;
  }
  unsaved = true;
  if (response?.status === 412) {
    theirs = response.headers.get('etag');
    $('overwrite').hidden = false;
    $('saved').textContent = 'ほかの端末がこのデザインを変更したため、保存を止めています。PCの最新を読み込むか、この画面の内容で上書きしてください。';
  } else {
    $('saved').textContent = 'PCに保存できませんでした。PCでツールが動いているか確かめてください。変更はこの画面に残っています。';
  }
}
// 保存は1つずつ順に行う。前の保存で版が変わる前に次を送ると、自分の変更を衝突と見誤る。
function saveToShelf() {
  return saving = saving.then(saveNow);
}
// PCに保存されている最新のデザインを取り込む。asked は利用者がボタンで求めたとき。
async function pull(asked) {
  const name = shelfName;
  await saving;
  const saved = await fetchSaved(name).catch(() => null);
  if (name !== shelfName || !saved) return;
  if (!saved.design) {
    if (asked) $('saved').textContent = 'PCに保存されたデザインがまだありません。';
    return;
  }
  if (!asked && (unsaved || saved.revision === revision)) return;
  clearTimeout(saveTimer);
  unsaved = false;
  revision = saved.revision;
  $('overwrite').hidden = true;
  undoStack.push(design.beats);
  selected = -1;
  design = normalizeDesign({ ...saved.design, video: name, duration: duration() });
  haptics.setDesign(design);
  showTone();
  refresh();
  $('saved').textContent = 'PCに保存された最新のデザインを読み込みました。';
}
$('shelf').addEventListener('change', async event => {
  const option = event.target.selectedOptions[0], name = option.value;
  if (!name) return;
  await saveToShelf();
  shelfName = name;
  unsaved = false;
  $('reload').hidden = false;
  $('overwrite').hidden = true;
  $('saved').textContent = 'このデザインは、変更するたびにPCへ保存されます。';
  const url = shelfUrl('media', name);
  const saved = await fetchSaved(name).catch(() => ({ revision: null }));
  if (name !== shelfName) return;
  revision = saved.revision;
  loadVideo({ name, url, size: Number(option.dataset.size), bytes: () => fetch(url).then(response => response.arrayBuffer()) }, saved.design);
});
$('reload').addEventListener('click', () => pull(true));
$('overwrite').addEventListener('click', () => {
  revision = theirs;
  saveToShelf();
});
// 画面を離れるときは保存し、戻ったときはPCで進めた変更を取り込む。
document.addEventListener('visibilitychange', () => {
  if (!shelfName) return;
  if (document.hidden) saveToShelf();
  else pull(false);
});
// 静的に配信されているときはPCの動画一覧がないので、欄を出さない。
fetch('./api/media').then(response => response.ok ? response.json() : null).then(result => {
  served = !!result;
  if (!served) return;
  $('reporting').hidden = $('feel').hidden = false;
  for (const [event, detail] of outbox.splice(0)) report(event, detail);
  if (!result.videos?.length) return;
  $('shelf').replaceChildren(new Option('選んでください', ''), ...result.videos.map(({ name, size }) => {
    const option = new Option(name, name);
    option.dataset.size = size;
    return option;
  }));
  $('shelfRow').hidden = false;
}).catch(() => { served = false; });

// ---- 保存と書き出し ----

function download(name, part, type) {
  const url = URL.createObjectURL(new Blob([part], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const baseName = () => (design.video || 'haptics').replace(/\.[^.]+$/, '');
$('saveJson').addEventListener('click', () => download(baseName() + '.haptic.json', serialize(design), 'application/json'));
$('saveAhap').addEventListener('click', () => download(baseName() + '.ahap', JSON.stringify(toAhap(design), null, 2), 'application/json'));
$('saveWav').addEventListener('click', () => download(baseName() + '.haptic.wav', encodeWav(renderTrack(44100, design), 44100), 'audio/wav'));
$('open').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    // AHAPは打点だけを持つ。高さや波の形はいまの設定を保つ。
    const loaded = normalizeDesign(data.Pattern ? { beats: beatsFromAhap(data), tone: design.tone, offsetMs: design.offsetMs } : data);
    undoStack.push(design.beats);
    selected = -1;
    apply({ beats: loaded.beats, tone: loaded.tone, offsetMs: loaded.offsetMs });
    showTone();
    say(`${file.name} から${loaded.beats.length}個の打点を読み込みました。`, `デザインのファイルから${loaded.beats.length}個の打点を読み込みました。`);
  } catch {
    say(`${file.name} を読み込めませんでした。このツールで保存したデザインか、AHAPを選んでください。`, 'デザインのファイルを読み込めませんでした。');
  }
});

showTone();
propose();
refresh();
