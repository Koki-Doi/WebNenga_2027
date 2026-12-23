// 模型室（model-preview.html）: 演出の模型とカメラワークを、止めたり回したりして確かめるページ。
// カメラ・光・紙吹雪は本編（gacha-phases.js）の場面をそのまま借り、時計だけをスライダーで動かす。
// ここ専用の再現は持たないので、本編を直せば模型室の画も揃う
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  W, initWorld, whenReady, setEnv, resetFx, showHagaki, useSpareFace, prepareTitles, resultCamera, applyCamera, updateWorldFx, renderFrame,
} from './gacha-world.js';
import { GACHA, state } from './gacha-state.js';
import { makePhases } from './gacha-phases.js';
import { setDoor } from './corridor-model.js';
import { SPEECH_TIMING } from './speech-layout.js';
import { TITLE_FONT } from './title-art.js';

const $ = (id) => document.getElementById(id);
const canvas = $('model-canvas'), status = $('model-status'), opening = $('opening'), travel = $('travel'), play = $('play-sequence');

// eye/target: 自由に回して眺める模型 / phases: 本編の場面（at は最初に見せる位置 0–1） / flat: 平らに描いた画
const scenes = {
  fan: { title: '迎春の扇', description: '折り目、親骨、要。光と角度で確かめる。', eye: [0, .12, 1.6], target: [0, .09, 0], show: () => { W.fan3d.visible = true; } },
  corridor: { title: '迎賓の扉', description: '栗色の扉と金の唐草、壁の灯り。扉の隙間から光があふれる。', phases: ['doorOpen'], at: 0, bare: true, doors: true },
  race: { title: 'スタートゲート', description: '緑の鋳鉄、銀の格子。金と虹の扉の位置もここで分かる。', phases: ['gateWide'], at: 1, revealed: true, doors: true },
  crowd: { title: 'スタンドの歓声', description: '観客席を正面から望遠で。右へ流れ、終わり際に走路へ振り向きはじめる。', phases: ['crowd'], at: .5 },
  course: { title: '空へひらくコース', description: '観客席から振り向いて、芝と空へ。視点のつながりを確認。', phases: ['sky'], at: 1 },
  card: { title: '一枚の年賀状', description: '表から裏へ。想いを届ける、一枚の紙。', eye: [.35, .25, 2.6], target: [0, 0, 0], show: () => showHagaki(true) },
  sequence: { title: '観客席からゲートへ', description: '観客席 → 旋回 → 白い光 → ゲート全景。', phases: ['crowd', 'sky', 'whiteflash', 'gateWide'], at: .12 },
  dash: { title: '扉へ向かう年賀状', description: 'カメラは追い越さず、年賀状が先に扉へ。距離と速度を確認。', phases: ['dash', 'doorOpen'], at: .35 },
  gatePan: { title: 'ゲートを横切る視線', description: '1番から10番まで。扉が光った瞬間に、銀・金・虹の正体が現れる。', phases: ['gatePass'], at: .5 },
  lamp: { title: '発走灯', description: '看板の下の灯りが、消灯から赤へ。', phases: ['lamp'], at: 1 },
  launch: { title: '虹の扉から発走', description: '扉の向こうで待つ影 → 扉を破って、レンズへ駆け込むまで。', phases: ['goldGate', 'run'], at: .3 },
  speech: { title: '新年のセリフ', description: '閃光が走り、文字が焼き付く。最後は光り物が舞い上がる。', at: .5, flat: {
    env: 'speech', seconds: SPEECH_TIMING.tap + SPEECH_TIMING.exit,
    seek: (t) => W.speech.update(Math.min(t, SPEECH_TIMING.tap), Math.max(0, (t - SPEECH_TIMING.tap) / SPEECH_TIMING.exit)),
  } },
  result: { title: '名前の帯と三つの星', description: '閃光とともに虹色の帯が走り、星が一つずつ着地する。', at: 1, flat: {
    env: 'reveal', seconds: 2,
    seek: (t) => {
      showHagaki(true);
      W.hagaki.position.y = 1.5; W.hagaki.rotation.y = Math.PI; W.hagaki.scale.setScalar(W.result.update(t, t).scale);
      Object.assign(W.camState, resultCamera(1.5));
    },
  } },
};
const names = Object.keys(scenes);

try {
  // 専用プレビューは実際のカードや共有URLを読み込まず、サンプルだけを表示。
  await initWorld(canvas);
  await Promise.all(['race', 'reveal'].map(whenReady));
  await Promise.all([0, 1].map(useSpareFace));      // ここには実物のカードが無い
  W.renderer.info.autoReset = false;        // 後処理の各段も含めて、1フレームぶんを数える
  const controls = new OrbitControls(W.camera, canvas);
  controls.minDistance = .4;
  const phases = makePhases();
  let current = 'fan', reel = [], shown = null, playing = null;

  // 本編の場面のうち、準備（同期の部分）だけを走らせて時計を受け取る。時間は勝手に進まない
  function borrow(name) {
    const never = new Promise(() => { });
    let take = null;
    const tw = (clock, { seconds, duration }) => {
      const from = clock.seconds;
      take = { name, duration, at: -1, seek(t) { this.at = t; clock.seconds = from + (seconds - from) * t / duration; state.frame(0, t); } };
      return never;
    };
    phases.find((phase) => phase.name === name).enter({ cancelled: false, impact() { }, wait: () => never, tap: () => never, tw });
    return take;
  }
  const total = () => scenes[current].flat?.seconds ?? reel.reduce((sum, { duration }) => sum + duration, 0);
  const progress = () => Number(travel.value) / 100;

  // スライダーの位置の画にする。場面をまたぐときと、時間を戻すときは、場面の準備からやり直す
  function seek() {
    const scene = scenes[current], seconds = progress() * total();
    if (scene.flat) { prepareTitles(); scene.flat.seek(seconds); }
    else {
      let index = 0, local = seconds;
      while (index < reel.length - 1 && local >= reel[index].duration) local -= reel[index++].duration;
      if (shown?.name !== reel[index].name || local < shown.at) shown = borrow(reel[index].name);
      shown.seek(Math.min(local, shown.duration));
      if (scene.bare) { showHagaki(false); state.trail = 0; }
      if (scene.revealed) for (const gate of W.gateObjs) W.revealGate(gate);
      if (scene.doors && Number(opening.value)) openDoors();
    }
    applyCamera(0);
    controls.target.set(W.camState.lx, W.camState.ly, W.camState.lz);
    $('travel-value').textContent = `${seconds.toFixed(2)} / ${total().toFixed(2)}秒`;
  }
  function openDoors() {
    const angle = Number(opening.value) / 100 * Math.PI * .48;
    if (current === 'corridor') setDoor(W, { left: angle, right: angle });
    else for (const { doors: [left, right] } of W.gateObjs) { left.rotation.y = -angle; right.rotation.y = angle; }
  }
  function resetView() {
    const { eye, target } = scenes[current];
    if (!eye) { seek(); return; }
    W.camera.fov = 50; W.camera.updateProjectionMatrix();
    controls.target.set(...target);
    const offset = new THREE.Vector3(...eye).sub(controls.target).multiplyScalar(Math.max(1, .85 / W.camera.aspect));
    W.camera.position.copy(controls.target).add(offset);
  }
  function stop() { playing = null; play.textContent = '本編の速さで再生 ▶'; }

  function resize() {
    const { width, height } = canvas.parentElement.getBoundingClientRect();
    const portrait = $('portrait').checked || !!scenes[current].flat;      // 平らな画は縦長の画面に合わせて描いてある
    const sw = portrait ? Math.min(width, height * 9 / 16) : width, sh = portrait ? sw * 16 / 9 : height;
    Object.assign(canvas.style, { width: `${sw}px`, height: `${sh}px`, left: `${(width - sw) / 2}px`, top: `${(height - sh) / 2}px` });
    W.renderer.setSize(sw, sh, false);
    W.composer.setSize(sw, sh);
    W.camera.aspect = sw / sh;
    W.camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas.parentElement);
  // initWorld の縦長ステージ用 resize 後にプレビューのアスペクトへ戻す。
  window.addEventListener('resize', resize);

  function selectScene(name) {
    current = name;
    const scene = scenes[name], timed = !scene.eye;
    stop();
    shown = null;
    reel = (scene.phases ?? []).map(borrow);
    resetFx();
    setEnv(scene.flat?.env ?? 'none');
    showHagaki(false);
    if (scene.eye) {
      // 模型だけを、無地の台の上で、色を変えずに見る
      W.scene.background = new THREE.Color(0xe7ece5);
      state.bloom = 0;
      W.key.color.set(0xffffff); W.key.position.set(-2, 3, 4); W.key.intensity = 1.2;
      W.amb.color.set(0xffffff); W.amb.intensity = .85;
      scene.show();
    }
    controls.enabled = !scene.flat;
    controls.enableDamping = !timed;
    controls.maxDistance = timed ? 200 : 40;
    $('scene-title').textContent = scene.title;
    $('scene-number').textContent = `${String(names.indexOf(name) + 1).padStart(2, '0')} / ${names.length}`;
    $('scene-description').textContent = scene.description;
    for (const button of document.querySelectorAll('[data-scene]')) button.setAttribute('aria-pressed', String(button.dataset.scene === name));
    opening.disabled = !scene.doors;
    opening.value = 0;
    $('opening-value').textContent = '0%';
    $('travel-controls').hidden = play.hidden = !timed;
    travel.value = (scene.at ?? 0) * 100;
    resize();
    resetView();
  }

  for (const button of document.querySelectorAll('[data-scene]')) button.addEventListener('click', () => selectScene(button.dataset.scene));
  opening.addEventListener('input', () => { stop(); openDoors(); $('opening-value').textContent = `${opening.value}%`; });
  travel.addEventListener('input', () => { stop(); seek(); });
  play.addEventListener('click', () => {
    if (playing) { stop(); return; }
    if (progress() >= 1) travel.value = 0;
    playing = { since: performance.now(), from: progress() };
    play.textContent = '止める ■';
  });
  // 手で回しはじめたら、レンズの光やブラー（決まった視点のための効果）は外して模型を見せる
  controls.addEventListener('start', () => {
    stop();
    Object.assign(state, { flare: null, dazzle: null, radial: 0, whiteFlat: 0, skyWhite: 0, glare: 0 });
  });
  const wireframes = new Map();
  $('wireframe').addEventListener('change', ({ target }) => {
    W.scene.traverse(({ material }) => { for (const m of [].concat(material ?? [])) if ('wireframe' in m && !wireframes.has(m)) wireframes.set(m, m.wireframe); });
    for (const [material, original] of wireframes) material.wireframe = target.checked || original;
  });
  $('reset-view').addEventListener('click', () => { stop(); resetView(); });
  $('portrait').addEventListener('change', () => { resize(); resetView(); });

  selectScene('fan');
  // 丸ゴシックが届いたら、文字の画を描き直す
  document.fonts.load(`900 40px ${TITLE_FONT}`, `${GACHA.speech.join('')}${GACHA.epithet}${GACHA.card.s}`).then(() => { if (scenes[current].flat && !playing) seek(); }).catch(() => { });

  let frames = 0, last = performance.now();
  W.renderer.setAnimationLoop((now) => {
    if (document.hidden) { last = now; return; }
    const dt = Math.min(.05, (now - last) / 1000), t = now / 1000;
    last = now;
    if (playing) {
      travel.value = Math.min(100, (playing.from + (now - playing.since) / 1000 / total()) * 100);
      seek();
      if (progress() >= 1) stop();
    }
    if (controls.enabled) controls.update();
    W.confetti.update(dt, t); W.launchConfetti.update(dt, t);
    W.renderer.info.reset();
    updateWorldFx(dt, t);
    renderFrame();
    if (++frames % 30 === 1) {
      const { calls, triangles } = W.renderer.info.render;
      status.textContent = `表示中: ${calls.toLocaleString()} draw calls / ${triangles.toLocaleString()} triangles（後処理を含む）`;
    }
  });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    W.renderer.setAnimationLoop(null);
    status.textContent = '描画が中断しました。ページを再読み込みしてください。';
  });
} catch (error) {
  console.error('[model-preview]', error);
  status.textContent = 'モデルを読み込めませんでした。ネット接続とWebGL対応をご確認のうえ、再読み込みしてください。';
}
