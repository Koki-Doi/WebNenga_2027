// 年賀状ガチャのフェーズ定義（ウマ娘ガチャのパロディ / 主役は年賀ハガキ）
// タイムラインは 年賀状2027/gacha-demo の原作準拠実装を単発ガチャ向けに短縮したもの
import { state, GACHA } from './gacha-state.js';
import {
  W, setEnv, resetFx, mirrorStand, isReady, ensureHagakiBack, useSpareFace, prepareTitles, resultCamera,
  showHagaki, resetHagakiPose, setHagakiBend, setHagakiSun,
} from './gacha-world.js';
import { UI } from './gacha-ui.js';
import { setDoor } from './corridor-model.js';
import { corridorShot, CORRIDOR_TIMING } from './corridor-camera.js';
import {
  sweepCamera, entryWhite, whipAmount, skyDazzle, WHIP_TOWARD, gateWideCamera, gateWideLight, RUSH_TOWARD,
  gatePassCamera, sampleGatePass, lampCamera, launchShot, entranceShot, LAUNCH_AFTER, gateX, RACE_CAMERA_TIMING, GATE_PASS_TIMING, REFERENCE_FRAMES,
} from './race-layout.js';
import { SPEECH_TIMING } from './speech-layout.js';
import { ENTRANCE_SECONDS, STAR_LAND } from './result-layout.js';

const cs = () => W.camState;
const SSR_X = gateX(GACHA.ssrGate);

function setCam(px, py, pz, lx, ly, lz, fov = 50, roll = 0) {
  Object.assign(cs(), { px, py, pz, lx, ly, lz, fov, roll });
}
// その場面を映すのに要る、世界の段（gacha-world.js の initWorld）。書いていない場面は走路
const STAGE = { fan: 'corridor', dash: 'corridor', doorOpen: 'corridor', speech: 'reveal', reveal: 'reveal' };
export function makePhases() {
  const phases = [];
  const P = (name, enter) => phases.push({ name, stage: STAGE[name] ?? 'race', enter });

  // ---- 0. 扇子カットイン「激熱ッ！」（廊下を背景に、3Dの紙扇+手を掲げる） ----
  P('fan', async (tk) => {
    resetFx();
    setEnv('corridor');
    state.bloom = .12;
    showHagaki(false);
    setCam(0, 1.6, 2.4, 0, 2.25, -13, 48);
    const f = W.fan3d, fi = W.fan3dInner;
    f.visible = true;
    // 最終位置（視線中心の高さ）でカメラへ正対させてから、開始位置=画面下へ
    f.position.set(.05, 1.42, 1.02);
    f.lookAt(0, 1.6, 2.4);
    f.position.y = .5;
    fi.rotation.set(0, 0, -.42);
    await tk.tw(f.position, { y: 1.42, duration: .33, ease: 'back.out(1.4)' });
    if (tk.cancelled) return;
    // 見得切り: 起こしてから小刻みに扇ぐ。決めの瞬間だけ画面を小さく揺らす
    state.shake = .012;
    tk.impact('fan');
    tk.tw(state, { shake: 0, duration: .3 });
    tk.tw(fi.rotation, { z: -.07, duration: .22, ease: 'power2.out' });
    await tk.tw(fi.rotation, { x: .06, duration: .12, yoyo: true, repeat: 2, ease: 'sine.inOut' });
    if (tk.cancelled) return;
    await tk.wait(.16);
    if (tk.cancelled) return;
    // 下へ振り抜けて退場
    await tk.tw(f.position, { y: .25, x: -.2, duration: .18, ease: 'power2.in' });
    f.visible = false;
  });

  // ---- 1–2. 廊下 → 扉（参考 0080–0112）----
  // カメラ・年賀状・扉・光は corridor-camera.js の「0080 からの秒数」の関数で決まる。
  // 2つのフェーズは同じひと続きの動きを時間で区切っているだけなので、設定はこの関数にまとめる
  function corridorSetup() {
    resetFx();
    setEnv('corridor');
    state.bloom = .24;
    state.cardShadow = .55;   // 絨毯に落ちる影で、跳ねて走る高さを読ませる
    showHagaki(true);
  }
  function corridorFrame(seconds) {
    const { camera, card, door } = corridorShot(seconds);
    Object.assign(cs(), camera);
    W.hagaki.position.set(card.x, card.y, card.z);
    // ※ ヨー回転は「振り向き」に見えるため入れない。左右と前後の傾きだけで走らせる
    W.hagakiPivot.rotation.set(card.nod, 0, card.lean);
    setHagakiBend(card.bend);
    setDoor(W, door);
    state.whiteFlat = door.white;
  }
  async function corridorRun(tk, from, to) {
    const clock = { seconds: from };
    state.frame = () => corridorFrame(clock.seconds);
    state.frame();
    await tk.tw(clock, { seconds: to, duration: to - from, ease: 'none' });
    if (!tk.cancelled) corridorFrame(to);
  }

  // 手招きしてから扉へ走り、カメラは後ろから追う
  P('dash', async (tk) => {
    corridorSetup();
    state.trail = 30;
    await corridorRun(tk, 0, CORRIDOR_TIMING.chase);
  });

  // 右の取っ手を引いて扉を開け、隙間からあふれた光が画面を埋める
  P('doorOpen', async (tk) => {
    corridorSetup();
    state.trail = 20;
    tk.wait(CORRIDOR_TIMING.impact).then(() => { if (!tk.cancelled) tk.impact('door'); });
    await corridorRun(tk, CORRIDOR_TIMING.chase, CORRIDOR_TIMING.chase + CORRIDOR_TIMING.door);
  });

  // ---- 3–4. 観客席 → 振り向き → 走路（参考 0113–0134）----
  // カメラ・白・ブラーは race-layout.js の「0112 からの秒数」の関数で決まる。2つのフェーズは同じ
  // ひと続きの動きを時間で区切っているだけなので、設定はこの関数にまとめる
  const CROWD_END = RACE_CAMERA_TIMING.crowd;
  const COURSE_END = CROWD_END + RACE_CAMERA_TIMING.course;
  function sweepShot(seconds) {
    Object.assign(cs(), sweepCamera(seconds));
    state.whiteFlat = entryWhite(seconds);
    state.blurAt = WHIP_TOWARD;
    state.radial = .046 * whipAmount(seconds);
    // 空へ向いた直後は、空と、その光を受ける屋根裏だけが眩しい
    const dazzle = skyDazzle(seconds);
    W.setSkyDazzle(dazzle * .72);
    W.standRoof.material.color.setScalar(1 + dazzle * 1.3);
  }
  function sweepSetup() {
    resetFx();
    setEnv('race');
    W.setRaceLook('course');
    showHagaki(false);
    state.bloom = .16;
    W.confetti.set(true);
  }
  async function sweepRun(tk, from, to) {
    const clock = { seconds: from };
    state.frame = () => sweepShot(clock.seconds);
    state.frame();
    await tk.tw(clock, { seconds: to, duration: to - from, ease: 'none' });
    if (!tk.cancelled) sweepShot(to);   // トゥイーン完了と描画の順序に依らず、終点の画を確定させる
  }

  // 観客席を正面から捉え、右へ速く横移動する。紙吹雪は客席の手前に、少なく大きく
  P('crowd', async (tk) => {
    sweepSetup();
    W.confetti.place({ x: 47, y: 9, z: 66 }, { x: 5, y: 9, z: 26 }, { count: 96, scale: [.34, .82] });
    await sweepRun(tk, 0, CROWD_END);
  });

  // 右へ振り向いて走路を見通す（フェーズ名は従来の 'sky' のまま）
  P('sky', async (tk) => {
    sweepSetup();
    // 紙吹雪の置き直しは、振り向きのブラーが最も強い瞬間に重なる
    W.confetti.place({ x: 0, y: 8.5, z: 90 }, { x: 8, y: 8.5, z: 18 }, { count: 520, scale: [.045, .25], near: 1.6 });
    await sweepRun(tk, CROWD_END, COURSE_END);
  });

  // ---- 5–6. 白い光の中をゲートへ突っ込み、逆光のスタートゲート全景で止まる（参考 0135–0158）----
  function wideShot(seconds) {
    Object.assign(cs(), gateWideCamera(seconds));
    const { veil, edge, spill, glow, gain, core, blur, ghost, sun, drift } = gateWideLight(seconds);
    state.skyWhite = veil; state.horizonAt = edge; state.glare = spill;
    state.dazzle = [gain, core];
    state.flare = [ghost, drift];
    state.radial = blur;
    W.setSkyDazzle(glow, [1, 1, 1]);
    W.setSunshine(sun);
    // 突っ込むあいだの芝は、地平までかすまず、枯れた色のむらが流れる
    W.setTurf(glow > .5 ? { mist: 1e6, dry: 1 } : { dry: .12 });
  }
  function wideSetup() {
    resetFx();
    setEnv('race');
    W.setRaceLook('wide');
    W.setGateHaze(1);
    showHagaki(false);
    // 全景ではまだ正体を見せない。全房とも鉄色で、色が付くのは横パンで光った瞬間
    for (const go of W.gateObjs) W.revealGate(go, false);
    W.signGlints.mesh.visible = true;
    state.blurAt = RUSH_TOWARD;
    state.bloom = .12;
  }
  async function wideRun(tk, from, to) {
    const clock = { seconds: from };
    state.frame = () => wideShot(clock.seconds);
    state.frame();
    await tk.tw(clock, { seconds: to, duration: to - from, ease: 'none' });
    if (!tk.cancelled) wideShot(to);
  }
  P('whiteflash', async (tk) => {
    wideSetup();
    await wideRun(tk, 0, RACE_CAMERA_TIMING.rush);
  });
  P('gateWide', async (tk) => {
    wideSetup();
    W.confetti.place({ x: 0, y: 5.5, z: 1.2 }, { x: 8, y: 6.4, z: 5.2 }, { count: 280, scale: [.06, .24], near: .9 });
    W.confetti.set(true);
    await wideRun(tk, RACE_CAMERA_TIMING.rush, RACE_CAMERA_TIMING.rush + RACE_CAMERA_TIMING.wide);
  });

  // ---- 7. 扉の前を横切る（参考 0158–0221: 右の1番=金 → 左の10番=虹） ----
  P('gatePass', async (tk) => {
    resetFx();
    setEnv('race');
    showHagaki(false);
    // 冒頭は全房とも鉄色。扉が光った瞬間に、金・虹の正体が現れる
    for (const go of W.gateObjs) W.revealGate(go, false);
    W.signGlints.mesh.visible = true;
    state.bloom = .26;
    W.confetti.place({ x: 0, y: 4.6, z: -2.9 }, { x: 10, y: 3.2, z: 1.7 }, { count: 260, scale: [.07, .16], near: 1.1, level: 1.35, halo: 2.6 });
    W.confetti.set(true);
    // カメラ、発光、触覚は同じ時計で進め、描画負荷で1番だけが遅れないようにする。
    const clock = { seconds: 0 };
    let previous = 0;
    state.frame = () => {
      const { revealed, impact, flashOf } = sampleGatePass(previous, clock.seconds);
      previous = clock.seconds;
      Object.assign(cs(), gatePassCamera(clock.seconds));
      state.gateLight = (index) => flashOf(W.gateObjs[index].n, W.gateObjs[index].kind);
      // 紙吹雪は横切り始めに多く、2番を過ぎるころにはまばらになる
      W.confetti.thin(clock.seconds < 1.1 ? 1 : Math.max(.16, 1 - (clock.seconds - 1.1) * .9));
      for (const go of W.gateObjs) {
        if (!go.revealed && go.n <= revealed) W.revealGate(go);
        if (go.n === impact) tk.impact(go.isSSR ? 'rainbow' : 'gate');
      }
    };
    state.frame();
    const duration = GATE_PASS_TIMING.settle + GATE_PASS_TIMING.pan;
    await tk.tw(clock, { seconds: duration, duration, ease: 'none' });
  });

  // ---- 8. 発走灯が赤く点く（参考 0222–0236） ----
  // 点くのは一瞬。カメラは動かさず、画角だけをゆっくり狭める
  const LAMP_LIT = (REFERENCE_FRAMES.lampLit - REFERENCE_FRAMES.lamp) / 10;
  const LAMP_END = (REFERENCE_FRAMES.goldGate - REFERENCE_FRAMES.lamp) / 10;
  P('lamp', async (tk) => {
    resetFx();
    setEnv('lamp');
    showHagaki(false);
    state.bloom = .1;
    const clock = { seconds: 0 };
    state.frame = () => {
      Object.assign(cs(), lampCamera(clock.seconds));
      const age = clock.seconds - LAMP_LIT;
      W.lightLamp(age < 0 ? 0 : 1 + .5 * Math.max(0, 1 - age / .16));
    };
    state.frame();
    tk.wait(LAMP_LIT).then(() => { if (!tk.cancelled) tk.impact('lamp'); });
    await tk.tw(clock, { seconds: LAMP_END, duration: LAMP_END, ease: 'none' });
  });

  // ---- 9–10. 虹ゲートの寄り → 発走（参考 0237–0253）----
  // カメラ・年賀状・扉・光は race-layout.js の「0237 からの秒数」の関数で決まる。2つのフェーズは同じ
  // ひと続きの動きを時間で区切っているだけなので、設定はこの関数にまとめる
  const LAUNCH_END = 1.1;
  function launchSetup() {
    resetFx();
    setEnv('race');
    W.setRaceLook('launch');
    mirrorStand(SSR_X);
    W.setGateClose(true);
    showHagaki(true);
    // 房に合わせた大きさ。上の窓と下のアーチの両方から、影の輪郭が読める
    W.hagaki.scale.setScalar(1.06);
    // 実物の年賀状を影にするので、この房に置いた待機用の影絵は外す
    W.gateObjs.find((o) => o.isSSR).shadow.visible = false;
    W.launchConfetti.place({ x: 1.2, y: 2.3, z: -2.8 }, { x: 4.2, y: 2.5, z: 4.6 }, { scale: [.05, .11], near: 1.6, halo: .8, follow: true });
    W.launchConfetti.set(true);
    state.bloom = .16;
    state.cardShadow = 1.5;
  }
  function launchFrame(seconds) {
    const { camera, card, far, door, sun, shade, blur, toward, dazzle, turf, confetti } = launchShot(seconds, SSR_X);
    Object.assign(cs(), camera);
    W.hagaki.position.set(card.x, card.y, card.z);
    // 年賀状はいつもカメラへ正対する。向きが変わって見えるのは背景だけ
    W.hagaki.rotation.y = card.turn;
    // 待つあいだは、呼吸ほどに揺れる
    const calm = Math.max(0, 1 - Math.max(0, seconds - LAUNCH_AFTER + .2) / .2);
    W.hagakiPivot.rotation.set(card.nod, 0, card.lean + Math.sin(seconds * 5.2) * .016 * calm);
    setHagakiBend(card.bend);
    setHagakiSun(sun, shade);
    const go = W.gateObjs.find((o) => o.isSSR);
    go.doors[0].rotation.y = -Math.PI / 2 * door; go.doors[1].rotation.y = Math.PI / 2 * door;
    W.setGateClose(true, far);
    state.radial = blur; state.blurAt = toward;
    // 日陰の房を写しているあいだは、窓の外の空が眩しい
    W.setSkyDazzle(dazzle, [.11, .42, .03]);
    W.setLaunchTurf(turf, far);
    W.launchConfetti.thin(confetti);
  }
  async function launchRun(tk, from, to) {
    const clock = { seconds: from };
    state.frame = () => launchFrame(clock.seconds);
    state.frame();
    await tk.tw(clock, { seconds: to, duration: to - from, ease: 'none' });
  }

  // 閉じた扉の向こうに、出走を待つ影が見える
  P('goldGate', async (tk) => {
    launchSetup();
    await launchRun(tk, 0, LAUNCH_AFTER);
  });

  // 扉が開いて発走！ 房の中から飛び出し、引いた画を駆け抜けて、レンズへ飛び込む
  P('run', async (tk) => {
    launchSetup();
    tk.impact('launch');
    await launchRun(tk, LAUNCH_AFTER, LAUNCH_AFTER + LAUNCH_END);
    if (tk.cancelled) return;
    // 白く飛ぶあいだも、動きは止めない
    launchRun(tk, LAUNCH_AFTER + LAUNCH_END, LAUNCH_AFTER + LAUNCH_END + .16);
    await UI.flash(.14, .16);     // 白が明けてすぐ、セリフ画面の閃光が走る
  });

  // ---- 11. セリフ（参考 0728–0798） ----
  // 虹色の地に閃光が走り、文字が焼き付く。タップ（または時間切れ）で、光り物が舞い上がって白く飛ぶ
  P('speech', async (tk) => {
    resetFx();
    setEnv('speech');
    showHagaki(false);
    prepareTitles();
    const clock = { seconds: 0, exit: 0 };
    state.frame = (dt) => { clock.seconds += dt; W.speech.update(clock.seconds, clock.exit); };
    state.frame(0);
    UI.showSpeech();
    // 挨拶面の撮影は主スレッドを使う。文字が焼き付いて動きが緩んでから始める（確定画面はこの完了を待つ）
    tk.wait(.9).then(() => { if (!tk.cancelled) ensureHagakiBack(); });
    const how = await tk.tap(SPEECH_TIMING.tap);
    if (tk.cancelled) return;
    if (how === 'tap') state.speechTaps++; else state.speechAuto++;
    UI.hint(false);
    await tk.tw(clock, { exit: 1, duration: SPEECH_TIMING.exit, ease: 'none' });
  });

  // ---- 12. ★3確定（参考 0929–0938・0903–0926） ----
  // 年賀状の挨拶面が芝の上へ跳んできて、カメラの前で止まる。その瞬間、閃光とともに虹色の名前の帯が走る
  P('reveal', async (tk) => {
    resetFx();
    // 挨拶面の画像ができるまではカードを出さない（SKIP直後など、まだ撮れていない場合がある）。
    // 予備の手描きを一瞬見せてから差し替わると、レイアウトが跳ねて見えるため
    showHagaki(false);
    setEnv('reveal');
    prepareTitles();
    const clock = { seconds: -9, time: 0 };
    const still = (dt = 0) => { clock.time += dt; W.result.update(clock.seconds, clock.time); };
    state.frame = still;
    still();
    await Promise.race([ensureHagakiBack(), tk.wait(4).then(() => tk.cancelled || useSpareFace(1))]);
    if (tk.cancelled) return;

    // 挨拶面をカメラへ向ける。裏返しなので、前後と左右の傾きも逆になる
    const pose = ({ x, y, z, turn, lean, nod, bend }) => {
      W.hagaki.position.set(x, y, z);
      W.hagaki.rotation.y = turn + Math.PI;
      W.hagakiPivot.rotation.set(-nod, 0, -lean);
      setHagakiBend(-bend);
    };
    const enter = { seconds: 0 }, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isReady('race') && !calm) {
      launchSetup();
      W.setGateClose(true, 1); W.setLaunchTurf(1, 1);
      W.hagaki.scale.setScalar(1);
      for (const [i, door] of W.gateObjs.find((o) => o.isSSR).doors.entries()) door.rotation.y = Math.PI / 2 * (i ? 1 : -1);
      state.bloom = .04;
      state.frame = () => {
        const { camera, card, blur, toward, white } = entranceShot(enter.seconds, SSR_X);
        Object.assign(cs(), camera);
        pose(card);
        state.radial = blur; state.blurAt = toward; state.whiteFlat = white;
      };
    } else {
      // 走路の準備が済む前に SKIP されたら、確定画面の背景の前へ直接飛び込む（動きを減らす設定では、飛び込みも省く）
      showHagaki(!calm);
      Object.assign(cs(), resultCamera(1.5));
      state.frame = (dt) => {
        const { card } = entranceShot(enter.seconds, 0), far = 1 - enter.seconds / ENTRANCE_SECONDS;
        pose({ ...card, x: 0, y: card.y - .1, z: -7 * far * far, turn: 0, nod: 0 });
        still(dt);
      };
    }
    state.frame(0);
    await tk.tw(enter, { seconds: ENTRANCE_SECONDS, duration: ENTRANCE_SECONDS, ease: 'none' });
    if (tk.cancelled) return;

    // 閃光に隠して、背景を静かな画へ切り替える。年賀状は止めておく（細い線がちらつかないように）
    resetFx();
    setEnv('reveal');
    resetHagakiPose();
    showHagaki(true);
    pose({ x: 0, y: 1.5, z: 0, turn: 0, lean: 0, nod: 0, bend: 0 });
    Object.assign(cs(), resultCamera(1.5));
    clock.seconds = 0;
    state.frame = (dt) => {
      clock.seconds += dt;
      clock.time += dt;
      W.hagaki.scale.setScalar(W.result.update(clock.seconds, clock.time).scale);
    };
    state.frame(0);
    tk.impact('reveal');
    for (const at of STAR_LAND) tk.wait(at).then(() => { if (!tk.cancelled && !state.revealExit) tk.impact('star'); });
    UI.showReveal();
    // タップで実物の年賀状へ（長めの保険タイムアウト付き）
    const exit = await tk.tap(30);
    if (tk.cancelled) return;
    state.revealExit = exit;
    await UI.flash(.16, .65, .1);
    UI.hint(false);
  });

  return phases;
}
