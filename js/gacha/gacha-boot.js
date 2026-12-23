// 年賀状ガチャ・ブート
// 「タップして裏面を見る」の初回タップを横取りして、ウマ娘パロディのガチャ演出を挟み、
// 排出結果（SSR確定）として年賀状の裏面を届けるジョーク演出。
// 演出の本体は gacha-engine.js。リンクで開かれたときは index.html の先頭から先に組み立てが始まっていて、ここではその続きを受け取る
import { createCardTracker, setActiveGacha } from '../card-analytics.js';
import { createGachaImpacts } from './gacha-impacts.js';
import { sharedCard } from './shared-card.js';

let started = false;      // このロードで一度でも再生したか
let engine = null;        // 開演できる状態になった演出の本体

const qs = new URLSearchParams(location.search);
const DEBUG_PHASE = qs.get('gphase');

const loadEngine = async (card, options) => {
  const { prepare } = await import('./gacha-engine.js');
  return (engine = await prepare(card, options));
};

// ---------- ロード中インジケータ ----------
// 組み立てが終わる前にタップされたときに出す。CSS側の遅延フェードインにより、すぐ開演できる場合は視認されない。
function showLoading() {
  if (document.getElementById('gc-loading')) return;
  const el = document.createElement('div');
  el.id = 'gc-loading';
  el.innerHTML = '<div class="gc-load-box"><i class="gc-load-spin"></i><span>ロード中…</span></div>';
  document.body.appendChild(el);
}
function hideLoading() {
  document.getElementById('gc-loading')?.remove();
}

// ---------- トリガー配線 ----------
window.addEventListener('DOMContentLoaded', () => {
  const container = document.getElementById('card-container');
  const card = document.getElementById('card');
  if (!container || !card) return;

  const isEditorOpen = () => document.documentElement.classList.contains('editing-open');
  const shared = qs.has('nogacha') ? null : sharedCard();
  if (shared) loadEngine(shared).catch(() => { });      // 失敗したら、タップされたときにもう一度試す

  const flipToBack = () => {
    card.classList.add('flipped', 'tap-hint-dismissed');
    card.setAttribute('aria-pressed', 'true');
  };

  const intercept = async (e) => {
    if (started) return;                        // 2回目以降は通常のフリップ
    if (isEditorOpen()) return;                 // 編集中は邪魔しない
    if (card.classList.contains('flipped')) return;
    const data = sharedCard();
    if (!data || qs.has('nogacha')) return;     // 共有リンク以外は通常動作
    // ここからジョーク: フリップさせずにガチャへ
    e.stopImmediatePropagation();
    // label の既定動作（スイッチへの転送）は止めない。
    if (!e.target.classList.contains('haptic-target')) e.preventDefault();
    started = true;
    container.removeEventListener('click', intercept, true);
    showLoading();
    const tTap = performance.now();
    const tracker = createCardTracker();
    setActiveGacha(() => ({ phase: 'loading' }));   // 開演を待つあいだに閉じられたことも分かるようにする
    const preloaded = !!engine;                 // タップ時点で組み立てが終わっていたか
    // 初回操作からの経過時間を測る。先読みや ?gphase からは起動しない。
    const feedback = e.isTrusted ? createGachaImpacts() : null;
    try {
      const eng = await loadEngine(data, { urgent: true });
      window.__gacha = eng;                     // デバッグ/検証用フック
      hideLoading();
      await eng.play({ waitMs: Math.round(performance.now() - tTap), preloaded, tracker, onActive: setActiveGacha, feedback });
    } catch (err) {
      setActiveGacha(null);
      hideLoading();
      console.error('gacha failed, falling back to flip', err);
      tracker('gacha_error', { error_code: 'gacha_failed', error_message: String(err?.message ?? err) });
    } finally {
      feedback?.dispose();
    }
    flipToBack();
  };
  container.addEventListener('click', intercept, true);

  // デバッグ: ?gphase=名前 で、その場面から即開演
  if (DEBUG_PHASE && shared) {
    loadEngine(shared).then(async (eng) => {
      await Promise.all(['race', 'reveal'].map(eng.world.whenReady));
      window.__gacha = eng;
      started = true;
      await eng.play({ tracker: createCardTracker(), onActive: setActiveGacha, from: DEBUG_PHASE });
      flipToBack();
    }).catch(() => { });
  }
});
