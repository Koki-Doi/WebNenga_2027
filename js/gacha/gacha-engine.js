// 演出の本体。世界（gacha-world.js）を裏で組み立てておき、タップされたら上演する。
// 年賀状のリンクで開かれると、index.html の先頭から prepare() が呼ばれ、カードの表示と並行して組み立てが進む
import { gsap } from 'gsap';
import * as world from './gacha-world.js';
import { makePhases } from './gacha-phases.js';
import { UI } from './gacha-ui.js';
import { state, GACHA } from './gacha-state.js';
import { createFrameStats } from './frame-stats.js';
import { setPace, breathe, firstPaint, pageRead } from './pace.js';
import { sharedCard } from './shared-card.js';

const { W } = world;

// 開演できるところまで組み立てる。2回目からは、進行中か完成済みの同じ物を返す。urgent: 観客を待たせている
let engine = null;
export function prepare(card = sharedCard(), { urgent = false } = {}) {
  if (!card) return Promise.resolve(null);
  if (urgent) setPace('awaited');
  engine ??= build(card).catch((error) => {
    console.error('gacha init failed', error);
    engine = null;
    throw error;
  });
  return engine;
}

// ---------- オーバーレイ DOM ----------
function buildOverlay(canvas) {
  const root = document.createElement('div');
  root.id = 'gacha-overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '年賀状ガチャ');
  root.tabIndex = -1;
  root.innerHTML = `
    <div id="gc-stage">
      <div id="gc-ui">
        <p id="gc-read" role="status"></p>
        <div id="gc-tap-hint" class="gc-ov" aria-hidden="true">TAP ▼</div>
        <div id="gc-flash" class="gc-ov"></div>
        <label id="gc-tap" class="haptic-target" for="tap-haptic" aria-hidden="true" hidden></label>
        <div id="gc-hud">
          <button id="gc-skip" type="button" aria-label="スキップ"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 5v14l8-7zM11.5 5v14l8-7zM19.5 5h2.2v14h-2.2z"/></svg></button>
          <label class="haptic-target" for="tap-haptic" aria-hidden="true"></label>
        </div>
      </div>
    </div>`;
  root.querySelector('#gc-stage').prepend(canvas);
  document.body.appendChild(root);
  // 初めて表示するときの文字組み（丸ゴシックの初回処理）は数十msかかる。
  // タップ後に払うと開演が遅れるので、見えない状態で一度だけレイアウトさせて先に済ませる
  root.style.visibility = 'hidden';
  root.classList.add('show');
  void root.offsetWidth;
  root.classList.remove('show');
  root.style.visibility = '';
  return root;
}

async function build(card) {
  await firstPaint;
  await breathe();                            // カードが舞い降りている途中なら、終わるのを待つ
  const since = performance.now();
  Object.assign(GACHA.card, card);
  // canvas はページに置く前から描けるので、HTML を読み終えるのを待たずに始める
  const canvas = document.createElement('canvas');
  canvas.id = 'gc-three';
  await Promise.all([world.initWorld(canvas), pageRead]);
  await breathe();
  const overlay = buildOverlay(canvas);
  const stageEl = overlay.querySelector('#gc-stage');
  const tapLabel = overlay.querySelector('#gc-tap');

  // ---- キャンセルトークン / ランナー（gacha-demo main.js と同型） ----
  const PHASES = makePhases();
  let token = null;
  let impacts = null;
  let endTap = null;                          // 入力待ちを終わらせる（待っていないときは null）
  const phaseIndex = (name) => PHASES.findIndex((p) => p.name === name);
  function mkToken() {
    const tk = {
      cancelled: false,
      _tweens: new Set(),
      _cleanups: new Set(),
      impact(name) {
        if (!tk.cancelled) impacts?.play(name);
      },
      cancel() {
        if (tk.cancelled) return;
        tk.cancelled = true;
        impacts?.stop();
        for (const t of tk._tweens) t.kill();
        tk._tweens.clear();
        for (const f of tk._cleanups) f();
        tk._cleanups.clear();
      },
      tw(target, vars) {
        return new Promise((res) => {
          if (tk.cancelled) return res();
          const t = gsap.to(target, {
            ...vars,
            onComplete: () => { tk._tweens.delete(t); vars.onComplete?.(); res(); },
            onInterrupt: () => res(),
          });
          tk._tweens.add(t);
        });
      },
      wait(s) { return tk.tw({ v: 0 }, { v: 1, duration: s }); },
      tap(timeout) {
        return new Promise((res) => {
          if (tk.cancelled) return res();
          // 触覚用の label は指を離して click が届くまで残す。それ以外は従来の押下時に進める。
          const tap = (e) => {
            if (e?.isTrusted) impacts?.afterTap();
            finish('tap');
          };
          const cancel = () => finish('cancelled');
          const press = (e) => { if (e.target !== tapLabel) tap(); };
          const key = (e) => { if (e.target === overlay && ['Enter', ' '].includes(e.key)) { e.preventDefault(); tap(); } };
          function finish(reason) {
            // 古い画面のタイムアウトで新しい画面の label を消さない。
            if (!tk._cleanups.delete(cancel)) return;
            endTap = null;
            tapLabel.hidden = true;
            tapLabel.removeEventListener('click', tap);
            stageEl.removeEventListener('pointerdown', press);
            overlay.removeEventListener('keydown', key);
            res(reason);
          }
          tk._cleanups.add(cancel);
          tapLabel.hidden = false;
          endTap = tap;
          tapLabel.addEventListener('click', tap);
          stageEl.addEventListener('pointerdown', press);
          overlay.addEventListener('keydown', key);
          tk.wait(timeout).then(() => finish('timeout'));
        });
      },
    };
    return tk;
  }
  let doneResolver = null;
  let trackGacha = () => {};
  const reportCaptureError = (e) => {
    console.warn('[gacha] face capture failed', e);
    trackGacha('gacha_error', { error_code: 'capture_failed', error_message: String(e?.message ?? e) });
  };
  world.onCardCaptureError(reportCaptureError);
  let skipped = false;
  let phaseFailed = false;
  // 組み立ての途中でその場面まで来たら（すぐタップした・SKIP した）、白い光の中で待つ。扉からあふれた光がそのまま続く
  async function standBy(stage, tk) {
    state.frame = null;
    state.whiteFlat = 1;
    setPace('awaited');
    await world.whenReady(stage);
    if (!tk.cancelled) setPace('onstage');
  }
  async function runFrom(idx) {
    token?.cancel();
    const tk = (token = mkToken());
    let lost = null;                          // 組み立てに失敗した段。その場面は飛ばして、年賀状へ進む
    for (const { name, stage, enter } of PHASES.slice(idx)) {
      if (tk.cancelled) return;
      if (stage === lost) continue;
      state.phase = name;
      // 自動進行中はタップの触覚だけ。セリフ・結果では入力待ちの間だけ有効にする。
      tapLabel.hidden = name === 'speech' || name === 'reveal';
      try {
        if (!world.isReady(stage)) await standBy(stage, tk);
        if (tk.cancelled) return;
        await enter(tk);
      } catch (e) {
        if (tk.cancelled) return;
        console.error(`[gacha:${name}]`, e);
        phaseFailed = true;
        if (!world.isReady(stage)) lost = stage;
        trackGacha('gacha_error', { error_code: 'phase_failed', phase: name, error_message: String(e?.message ?? e) });
      }
    }
    if (!tk.cancelled) doneResolver?.();
  }
  function jumpTo(name) {
    const i = phaseIndex(name);
    if (i < 0) return;
    UI.hideAllOverlays();
    gsap.killTweensOf('#gc-flash');
    document.getElementById('gc-flash').classList.remove('show');
    runFrom(i);
  }

  // ---- メインループ ----
  let running = false;
  let frameId = 0;
  let manualMode = false;
  let gsapT = 0;
  let simT = 0;
  let lastT = 0;
  const perf = createFrameStats();
  function frame(dt) {
    simT += dt;
    const t = simT;
    if (manualMode) gsap.updateRoot(gsapT += dt);
    state.frame?.(dt, t);
    W.confetti?.update(dt, t);
    W.launchConfetti?.update(dt, t);
    world.applyCamera(t);
    world.updateWorldFx(dt, t);
    world.renderFrame();
  }
  function tick(now) {
    if (!running) return;
    frameId = requestAnimationFrame(tick);
    if (manualMode) return;
    const rawDt = (now - lastT) / 1000;
    const dt = Math.min(rawDt || 0, .05);
    lastT = now;
    perf.add(rawDt, state.phase);
    frame(dt);
  }
  function startLoop() {
    if (running) return;
    running = true;
    lastT = performance.now();
    frameId = requestAnimationFrame(tick);
  }
  function stopLoop() { running = false; cancelAnimationFrame(frameId); }

  // HUD操作をセリフ送りとして拾わない。
  overlay.querySelector('#gc-hud').addEventListener('pointerdown', (e) => e.stopPropagation());

  // ---- HUD ----
  overlay.querySelector('#gc-hud').addEventListener('click', (e) => {
    e.stopPropagation();
    // 確定画面では飛ばす先が無いので、画面のタップと同じく年賀状へ進む
    if (state.phase === 'reveal') { endTap?.(e); return; }
    skipped = true;
    trackGacha('gacha_skip', { phase: state.phase });
    jumpTo('reveal');
    if (e.isTrusted) impacts?.afterTap();
  });
  return {
    overlay, state, W, jumpTo, runFrom, frame, world,
    initMs: Math.round(performance.now() - since),      // 計測用: 組み立てにかかった時間
    setManual(v) {
      if (v && !manualMode) {
        manualMode = true;
        gsap.ticker.remove(gsap.updateRoot);
        gsap.ticker.lagSmoothing(0);
        gsapT = gsap.ticker.time || 0;
      }
      return manualMode;
    },
    step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) frame(dt); return `t=${simT.toFixed(2)} phase=${state.phase}`; },
    // tracker: 計測の送り先 / onActive: 再生中の状態を伝える先 / feedback: 触覚 / from: 途中の場面から始める（検証用）
    async play({ waitMs, preloaded, tracker = () => {}, onActive = () => {}, feedback = null, from = null } = {}) {
      const t0 = performance.now();
      impacts = feedback;
      trackGacha = tracker;
      setPace('onstage', 900);                // 始まってすぐの扇子のカットには、裏の仕事を重ねない
      world.fitStage();
      skipped = false;
      phaseFailed = false;
      state.speechTaps = 0;
      state.speechAuto = 0;
      state.revealExit = null;
      perf.reset();
      // 再生中に閉じられたら、card_leave にその場面と描画性能を付けられるようにする。
      onActive(() => ({ phase: state.phase, ...perf.summary() }));
      const previousFocus = document.activeElement;
      try {
        trackGacha('gacha_start', {
          ...(waitMs != null ? { wait_ms: waitMs, init_ms: this.initMs } : {}),
          ...(preloaded != null ? { preloaded: preloaded ? 'yes' : 'no' } : {}),
        });
        overlay.classList.add('show');
        overlay.focus({ preventScroll: true });
        // 宛名面は画面の実レイアウトを測ってその場で描く（数ms。オーバーレイの裏で行う）。
        // 挨拶面は大きな絵の転送を伴い、開演直後に走らせると扇子カットが止まるため、
        // 3Dの動きが無いセリフ画面まで遅らせる（gacha-phases の speech / reveal が呼ぶ）
        world.resetCardCapture();
        try { await world.refreshHagakiFront(); } catch (e) { reportCaptureError(e); }
        startLoop();
        const done = new Promise((res) => { doneResolver = res; });
        // タップ直後は虹バースト等を挟まず、即「激熱ッ！」へ
        runFrom(Math.max(0, phaseIndex(from)));
        await done;
        trackGacha('gacha_complete', {
          duration_sec: Math.round((performance.now() - t0) / 1000),
          completion_reason: phaseFailed ? 'error' : skipped ? 'skipped' : 'completed',
          ...perf.summary(),
          speech_taps: state.speechTaps,
          speech_auto: state.speechAuto,
          ...(state.revealExit ? { reveal_exit: state.revealExit } : {}),
        });
      } finally {
        onActive(null);
        setPace('aside');
        tapLabel.hidden = true;
        token?.cancel();
        impacts = null;
        stopLoop();
        await new Promise((res) => {
          overlay.style.transition = 'opacity .45s ease';
          overlay.style.opacity = '0';
          setTimeout(res, 470);
        });
        overlay.classList.remove('show');
        overlay.style.opacity = '';
        overlay.style.transition = '';
        previousFocus?.focus?.({ preventScroll: true });
      }
    },
  };
}
