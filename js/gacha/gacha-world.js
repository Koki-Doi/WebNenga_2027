// Three.js ワールド構築: 廊下 / 競馬場+ゲート / セリフと確定の画 / 年賀ハガキ3D
// （年賀状2027/gacha-demo の world.js を WebNenga 向けに移植。VRMの代わりに年賀ハガキを主役にする）
// ページを開いた瞬間から裏で組み立てるので、カードの表示を止めないよう細切れに進める（initWorld）
import * as THREE from 'three';
import { state, GACHA } from './gacha-state.js';
import { fanSectorGeometry } from './model-geometry.js';
import { TAU, ct, ctAfter, M, rbox } from './scene-kit.js';
import { radial, surface } from './paint-kit.js';
import { buildCorridor, setDoor } from './corridor-model.js';
import { buildFanHand } from './fan-hand.js';
import { buildStadium } from './stadium-model.js';
import { buildRaceGround } from './race-ground.js';
import { buildGate } from './gate-model.js';
import { buildLampCloseup } from './lamp-model.js';
import { LensFlare } from './lens-flare.js';
import { Confetti } from './confetti.js';
import { SparkTrail } from './gacha-fx.js';
import { buildSpeech } from './speech-scene.js';
import { buildResult } from './result-scene.js';
import { CARD_BOX } from './result-layout.js';
import { TITLE_FONT } from './title-art.js';
import { SCREEN } from './flat-kit.js';
import { buildPostEffects } from './post-effects.js';
import { rehearse } from './rehearse.js';
import { breathe, heavy, inSteps, landed, pageRead } from './pace.js';

export const W = {};

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
// ページのフォントは、スタイルシートが届いて初めて取りに行ける。HTML を読み終えた後なら届いている
const loadFont = (font, words) => pageRead.then(() => document.fonts.load(font, words)).catch(() => { });

const TEX = {};
function buildTextures() {
  // 年賀状の接地影
  TEX.blob = ct(128, 128, (g, w, h) => {
    g.fillStyle = radial(g, 64, 64, 62, [[0, 'rgba(0,0,0,.6)'], [.5, 'rgba(0,0,0,.32)'], [1, 'rgba(0,0,0,0)']]);
    g.fillRect(0, 0, w, h);
  });
  TEX.cross = ct(256, 256, (g, w, h) => {
    g.translate(128, 128);
    g.fillStyle = 'rgba(255,255,255,.95)';
    for (let i = 0; i < 4; i++) {
      g.beginPath(); g.moveTo(0, -120); g.quadraticCurveTo(10, -14, 0, 0); g.quadraticCurveTo(-10, -14, 0, -120); g.fill();
      g.rotate(Math.PI / 2);
    }
    g.fillStyle = radial(g, 0, 0, 46, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
    g.beginPath(); g.arc(0, 0, 46, 0, TAU); g.fill();
  });
}

// ---------- 年賀ハガキ 3D（VRM の代役 = この演出の主役） ----------
// 画像を、すぐ描ける状態（展開済み）にして返す。読めない・遅すぎるときは null
function loadImg(src, timeout = 1500) {
  if (!src) return null;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  return Promise.race([img.decode().then(() => img), wait(timeout).then(() => null)]).catch(() => null);
}
function wrapLines(g, text, maxW) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const ch of para) {
      if (g.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; }
      else line += ch;
    }
    out.push(line);
  }
  return out;
}
// 表: 宛名面（切手 + 郵便番号枠 + 縦書き宛名 + 差出人）
async function drawHagakiFront(data) {
  const kitte = await loadImg('./images/kitte.png');
  const c = surface(512, 758), g = c.getContext('2d');
  g.fillStyle = '#fffdf6'; g.fillRect(0, 0, 512, 758);
  // 紙の質感
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(180,160,120,${Math.random() * .05})`; g.fillRect(Math.random() * 512, Math.random() * 758, 2, 2); }
  // 上端の「年賀」帯風ライン
  g.fillStyle = '#d8404a'; g.fillRect(0, 0, 512, 6);
  // 切手（画像があれば使用）
  if (kitte) g.drawImage(kitte, 28, 30, 96, 118);
  else {
    g.fillStyle = '#e8b94f'; g.fillRect(28, 30, 96, 118);
    g.strokeStyle = '#a87820'; g.lineWidth = 4; g.strokeRect(28, 30, 96, 118);
  }
  g.strokeStyle = 'rgba(200,60,70,.65)'; g.lineWidth = 2;
  g.strokeRect(24, 26, 104, 126);
  // 郵便番号枠（右上: 3桁 + 4桁）
  g.strokeStyle = '#d8404a'; g.lineWidth = 3;
  g.font = '700 26px "Noto Sans JP", sans-serif'; g.fillStyle = '#d8404a';
  g.fillText('〒', 200, 66);
  for (let i = 0; i < 3; i++) g.strokeRect(232 + i * 40, 34, 32, 42);
  for (let i = 0; i < 4; i++) g.strokeRect(232 + 3 * 40 + 10 + i * 34, 38, 27, 38);
  // 消印風スタンプ（2027 元旦）
  g.save();
  g.translate(150, 92); g.rotate(-.12);
  g.strokeStyle = 'rgba(120,110,100,.7)'; g.lineWidth = 3;
  g.beginPath(); g.arc(0, 0, 44, 0, TAU); g.stroke();
  g.beginPath(); g.arc(0, 0, 34, 0, TAU); g.stroke();
  g.fillStyle = 'rgba(120,110,100,.85)';
  g.font = '700 15px "Noto Sans JP", sans-serif'; g.textAlign = 'center';
  g.fillText('2027', 0, -8);
  g.fillText('1.1', 0, 12);
  g.restore();
  // 縦書き宛名（中央）
  const name = `${data.a ?? ''}${data.h ? ' ' + data.h : ''}`.trim() || '宛名 太郎 様';
  const chars = [...name.replace(/\s+/g, ' ')];
  const fs = Math.min(58, Math.floor(520 / Math.max(1, chars.length)));
  g.font = `700 ${fs}px "Noto Sans JP", serif`;
  g.fillStyle = '#20242c'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let y = 200 + fs * .5;
  for (const ch of chars) {
    if (ch === ' ') { y += fs * .5; continue; }
    g.fillText(ch, 288, y);
    y += fs * 1.08;
  }
  // 差出人（左下・小さめ縦書き）
  const sender = (data.s ?? '').trim();
  if (sender) {
    g.font = '500 30px "Noto Sans JP", serif';
    let sy = 470;
    for (const ch of [...sender.replace(/\s+/g, ' ')]) {
      if (ch === ' ') { sy += 16; continue; }
      g.fillText(ch, 96, sy);
      sy += 34;
    }
  }
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  return tx;
}
// 裏: 挨拶面（背景画像 + 謹賀新年 + 挨拶文パネル）
async function drawHagakiBack(data) {
  const [bg, kin] = await Promise.all([loadImg(data.bgurl), loadImg(data.pv !== 0 && './images/kingasinnen.png')]);
  const c = surface(512, 758), g = c.getContext('2d');
  // 背景（共有データの bgurl。読めなければ和風グラデ）
  if (bg) {
    const s = Math.max(512 / bg.width, 758 / bg.height);
    const dw = bg.width * s, dh = bg.height * s;
    try { g.drawImage(bg, (512 - dw) / 2, (758 - dh) / 2, dw, dh); }
    catch (e) { g.fillStyle = '#f6ead8'; g.fillRect(0, 0, 512, 758); }
  } else {
    const grd = g.createLinearGradient(0, 0, 0, 758);
    grd.addColorStop(0, '#fdeee0'); grd.addColorStop(.55, '#f8dfc8'); grd.addColorStop(1, '#f3cfae');
    g.fillStyle = grd; g.fillRect(0, 0, 512, 758);
    g.fillStyle = 'rgba(216,64,74,.85)';
    g.beginPath(); g.arc(420, 96, 54, 0, TAU); g.fill(); // 初日の出
  }
  // 謹賀新年（画像があれば右上に縦配置）
  if (data.pv !== 0) {
    if (kin) {
      const kw = 120, kh = kw * kin.height / kin.width;
      try { g.drawImage(kin, 512 - kw - 26, 26, kw, Math.min(kh, 420)); } catch (e) { }
    } else {
      g.font = '900 64px "Noto Sans JP", serif';
      g.fillStyle = '#b8332e'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const t = '謹賀新年';
      [...t].forEach((ch, i) => g.fillText(ch, 448, 80 + i * 70));
    }
  }
  // 挨拶文パネル
  const msg = (data.m ?? '').trim() || '新年 あけましておめでとうございます!';
  g.font = '500 27px "Noto Sans JP", sans-serif';
  const lines = wrapLines(g, msg, 380);
  const lh = 40, panelH = lines.length * lh + 48;
  const py = 758 - panelH - 56;
  if (data.mbg !== 0) {
    g.fillStyle = 'rgba(255,255,255,.82)';
    g.beginPath(); g.roundRect(36, py, 440, panelH, 18); g.fill();
  }
  g.fillStyle = '#3a3630'; g.textAlign = 'left'; g.textBaseline = 'top';
  lines.forEach((ln, i) => g.fillText(ln, 60, py + 26 + i * lh));
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  return tx;
}
// 紙のしなり。x=上下の端が手前へ反る量、y=左右の端が手前へ反る量。0 なら平らで、色も変わらない
const paperBend = { value: new THREE.Vector2(0, 0) };
export function setHagakiBend(x = 0, y = 0) { paperBend.value.set(x, y); }
// 日向と日陰の境目（紙の対角線に沿った位置。-1 以下なら全体が日向）と、日陰の色の倍率(linear)
const paperSun = { value: new THREE.Vector4(-9, 1, 1, 1) };
export function setHagakiSun(edge = -9, [r, g, b] = [1, 1, 1]) { paperSun.value.set(edge, r, g, b); }
function paperMaterial(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bend = paperBend; shader.uniforms.sun = paperSun;
    shader.vertexShader = `uniform vec2 bend; varying float vFold; varying vec2 vPaper;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.z += bend.x * (position.y * position.y - .18) + bend.y * (position.x * position.x - .08);
      vFold = bend.x * position.y + bend.y * position.x; vPaper = position.xy;`);
    // 反って上を向いた側は明るく、下を向いた側は陰らせる
    shader.fragmentShader = `uniform vec4 sun; varying float vFold; varying vec2 vPaper;\n${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= 1.0 - .62 * vFold;
      diffuseColor.rgb *= mix(sun.yzw, vec3(1.), smoothstep(-.012, .012, vPaper.y * .92 + vPaper.x * .5 - sun.x));`);
  };
  material.customProgramCacheKey = () => 'hagaki-paper';
  return material;
}
// ハガキ本体（表裏板ポリ + 薄い厚み）。W.hagaki(位置) > W.hagakiPivot(回転/はためき)
// 絵は、白紙の仮テクスチャ → 実カードから作った本番。本番を作れないときは、手描きの予備（useSpareFace）
function buildHagaki() {
  const HW = 1.0, HH = 1.48;
  const blank = () => ct(4, 4, (g, w, h) => { g.fillStyle = '#fffdf6'; g.fillRect(0, 0, w, h); });
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  // 宛名面はガチャ演出中のブルームを拾いすぎない紙色にし、文字のコントラストを保つ。
  // 挨拶面はDOMキャプチャの色をそのまま使い、表示画面とリザルトの色味を揃える。
  const FRONT_PAPER = 0xf1ede4;
  const BACK_PAPER = 0xffffff;
  const fmat = paperMaterial(new THREE.MeshBasicMaterial({ map: blank(), color: FRONT_PAPER, fog: false, toneMapped: true }));
  const bmat = paperMaterial(new THREE.MeshBasicMaterial({ map: blank(), color: BACK_PAPER, fog: false, toneMapped: false }));
  const emat = paperMaterial(M.std({ color: 0xd6d0c0, roughness: .88, metalness: 0, fog: false }));
  // 表裏の面を厚みメッシュから明確に離し、回転中のZ-fightingによる明滅を防ぐ。
  const front = new THREE.Mesh(new THREE.PlaneGeometry(HW, HH, 8, 14).translate(0, 0, .0085), fmat);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(HW, HH, 8, 14).rotateY(Math.PI).translate(0, 0, -.0085), bmat);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(HW + .008, HH + .008, .012, 8, 14, 1), emat);
  front.renderOrder = 2;
  back.renderOrder = 2;
  pivot.add(edge, front, back);
  g.add(pivot);
  g.visible = false;
  W.scene.add(g);
  W.hagaki = g;
  W.hagakiPivot = pivot;
  W.hagakiMats = [fmat, bmat, emat];
  W.hagakiReal = [false, false];
}
// 本番の絵を作れない・間に合わないときだけ、予備を描いて貼る（0: 宛名面 / 1: 挨拶面）
export async function useSpareFace(index) {
  if (W.hagakiReal[index]) return;
  const texture = await [drawHagakiFront, drawHagakiBack][index](GACHA.card);
  if (!W.hagakiReal[index]) swapHagakiMap(index, texture);
}
function swapHagakiMap(index, texture) {
  const material = W.hagakiMats[index];
  material.map?.dispose();
  material.map = texture;
  W.renderer.initTexture(texture);   // 表示される瞬間ではなく、今のうちにGPUへ送る
}
function setHagakiFace(index, canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  W.hagakiReal[index] = true;
  swapHagakiMap(index, texture);
}
// 実カード（画面表示そのもの）からテクスチャを作る。手描きの予備はレイアウトが実表示と一致しないため、
// 成功したら必ずこちらを使う。
// html2canvas は使わない（複製した文書を組み直すので、縦書きや折り返し位置が画面と変わることがある）。
// 宛名面: 画面の実レイアウトを測って描く（数ms）。開演の直前に呼ぶ
export async function refreshHagakiFront() {
  try {
    const { renderAddressFaceCanvas } = await import('../print.js');
    setHagakiFace(0, renderAddressFaceCanvas());
  } catch (error) { await useSpareFace(0); throw error; }
}
// 挨拶面: 同じく実レイアウトを測って描く（背景画像の読み込みを待つので非同期）。
// 大きなテクスチャの転送が扇子カットに重ならないよう、3Dの動きが無いセリフ画面で始め、
// 確定画面はこの完了を待ってからカードを出す。描くのと GPU へ送るのは、別のコマに分ける
let backCapture = null;
let captureErrorHandler = null;
export function onCardCaptureError(handler) { captureErrorHandler = handler; }
export function resetCardCapture() { backCapture = null; }
export function ensureHagakiBack() {
  backCapture ??= import('../print.js')
    .then(({ renderGreetingFaceCanvas }) => renderGreetingFaceCanvas())
    .then(async (canvas) => { await heavy(); setHagakiFace(1, canvas); return true; })
    .catch(async (error) => { captureErrorHandler?.(error); await useSpareFace(1); return false; });
  return backCapture;
}
export function showHagaki(v) { if (W.hagaki) W.hagaki.visible = v; }
export function resetHagakiPose() {
  if (!W.hagaki) return;
  W.hagaki.position.set(0, 0, 0);
  W.hagaki.rotation.set(0, 0, 0);
  W.hagaki.scale.setScalar(1);
  W.hagakiPivot.rotation.set(0, 0, 0);
  W.hagakiPivot.position.set(0, 0, 0);
  W.hagakiPivot.scale.setScalar(1);
  setHagakiBend(); setHagakiSun();
}

// ---------- 3D扇子 + 手（「激熱ッ！」カットイン用） ----------
// 蛇腹に折れた扇面（アニュラーセクタ。放射ラインごとに z を交互に振って折り目を作る）
// 扇面テクスチャ（青海波 + 小紋 + 筆文字「激熱ッ！」）。展開図: x=角度方向, y=半径方向(上=外周)
function fanPaperTexture() {
  const label = '\u6fc0\u71b1\u30c3!!';
  const draw = (g, w, h) => {
    const paper = g.createLinearGradient(0, 0, 0, h);
    paper.addColorStop(0, '#edf8fb');
    paper.addColorStop(.34, '#fbfdfc');
    paper.addColorStop(.72, '#f4f9fa');
    paper.addColorStop(1, '#e2f0f4');
    g.fillStyle = paper; g.fillRect(0, 0, w, h);
    // 28枚の扇面を白青の細い陰影で分ける。
    for (let i = 0; i < 28; i++) {
      g.fillStyle = i % 2 ? 'rgba(88,155,188,.105)' : 'rgba(255,255,255,.2)';
      g.fillRect((w / 28) * i, 0, w / 28, h);
      g.fillStyle = 'rgba(75,127,157,.07)';
      g.fillRect((w / 28) * i, 0, 2, h);
    }
    // 原作の外周は白地に細い二重線だけ。青緑の装飾は要側へ集める。
    for (const [yy, width, col] of [
      [h * .035, 4, '#bfdbe4'],
      [h * .075, 3, '#94bfce'],
    ]) {
      g.strokeStyle = col; g.lineWidth = width;
      g.beginPath(); g.moveTo(0, yy); g.lineTo(w, yy); g.stroke();
    }

    // 要側の入れ子状の羽根文様。白縁→青緑→青紫の順で細く収束させる。
    const cellW = w / 27;
    g.strokeStyle = '#75c8c4'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(0, h * .665); g.lineTo(w, h * .665); g.stroke();
    for (let i = 0; i < 27; i++) {
      const x = (i + .5) * cellW;
      const half = cellW * .49;
      // 白い花弁状の縁
      g.fillStyle = '#eef9f7';
      g.strokeStyle = '#72cbc6'; g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x - half, h * .70);
      g.quadraticCurveTo(x - half * .62, h * .635, x, h * .655);
      g.quadraticCurveTo(x + half * .62, h * .635, x + half, h * .70);
      g.lineTo(x + half * .72, h * .79);
      g.lineTo(x - half * .72, h * .79);
      g.closePath(); g.fill(); g.stroke();

      // 原作に近い低彩度の青緑パネル
      const feather = g.createLinearGradient(x, h * .69, x, h * .94);
      feather.addColorStop(0, '#83d6cf');
      feather.addColorStop(.58, '#4da9bd');
      feather.addColorStop(1, '#477da9');
      g.fillStyle = feather;
      g.beginPath();
      g.moveTo(x - half * .88, h * .715);
      g.lineTo(x, h * .675);
      g.lineTo(x + half * .88, h * .715);
      g.lineTo(x + half * .58, h * .89);
      g.lineTo(x, h * .94);
      g.lineTo(x - half * .58, h * .89);
      g.closePath(); g.fill();

      // 白い菱と、その下の藍紫の雫
      g.fillStyle = 'rgba(246,252,250,.93)';
      g.beginPath();
      g.moveTo(x, h * .70);
      g.lineTo(x + half * .24, h * .75);
      g.lineTo(x, h * .80);
      g.lineTo(x - half * .24, h * .75);
      g.closePath(); g.fill();
      g.fillStyle = i % 2 ? '#4d5c9b' : '#536eaa';
      g.beginPath();
      g.moveTo(x, h * .80);
      g.quadraticCurveTo(x + half * .43, h * .86, x, h * .975);
      g.quadraticCurveTo(x - half * .43, h * .86, x, h * .80);
      g.fill();
    }
    // 原作の黒い筆文字。
    g.save();
    g.translate(w / 2, h * .52);
    g.rotate(-.025);
    g.fillStyle = '#11131a';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 194;
    do {
      g.font = `900 ${fs}px "Yuji Boku", "Noto Sans JP", serif`;
      fs -= 4;
    } while (g.measureText(label).width > w - 72 && fs > 126);
    g.fillText(label, 0, 0);
    g.restore();
    // 小さな朱印。
    g.fillStyle = 'rgba(204,66,68,.88)';
    g.fillRect(w * .88, h * .61, 46, 46);
    g.fillStyle = '#fff8ed';
    g.font = '700 26px "Noto Sans JP", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('\u65b0\u6625', w * .88 + 23, h * .61 + 24);
  };
  // 筆文字フォントは長く待たない（遅い回線ではゴシックで描き、届いた時点で描き直す）
  const brush = loadFont('200px "Yuji Boku"', label);
  const texture = ctAfter(Promise.race([brush, pageRead.then(() => wait(900))]), 1024, 512, draw);
  brush.then(() => { if (texture.image) { draw(texture.image.getContext('2d'), 1024, 512); texture.needsUpdate = true; } });
  return texture;
}
function buildFan3D() {
  const R = .52, RI = .13, FOLDS = 28;
  const A1 = Math.PI * (20 / 180), A2 = Math.PI * (160 / 180);
  // outer(位置+カメラ正対) > inner(傾き/扇ぎアニメ) の2層
  const outer = new THREE.Group();
  const group = new THREE.Group();
  outer.add(group);

  // 扇面（両面・折り目付き）
  const paper = new THREE.Mesh(
    fanSectorGeometry(RI, R, A1, A2, FOLDS, .012),
    // 生成りの和紙色を固定し、ブルーム閾値を越える純白にはしない。
    new THREE.MeshLambertMaterial({ map: fanPaperTexture(), color: 0xf0f2ef, emissive: 0x343838, side: THREE.DoubleSide, fog: false })
  );
  group.add(paper);
  // 要の隙間から背景色が透けて虹色に見えないよう、藍色の地板で塞ぐ。
  const innerLeaf = new THREE.Mesh(
    new THREE.CircleGeometry(RI + .008, 32, A1, A2 - A1),
    M.basic({ color: 0xdcebed, side: THREE.DoubleSide, fog: false })
  );
  innerLeaf.position.z = -.016;
  group.add(innerLeaf);

  // 骨（中骨24本 + 太い親骨2本）と要
  const ribMat = M.basic({ color: 0xb7cbd5, fog: false });
  for (let i = 0; i <= FOLDS; i += 2) {
    const a = A1 + (A2 - A1) * (i / FOLDS);
    const rib = rbox(.008, R - .02, .007, .002, ribMat, 0, 0, 0);
    rib.position.set(Math.cos(a) * (R - .02) / 2, Math.sin(a) * (R - .02) / 2, -.012);
    rib.rotation.z = a - Math.PI / 2;
    group.add(rib);
  }
  const guardMat = M.std({ color: 0x5b6080, emissive: 0x000000, metalness: 0, roughness: .64 });
  for (const a of [A1, A2]) {
    const guard = rbox(.024, R + .01, .014, .004, guardMat, 0, 0, 0);
    guard.position.set(Math.cos(a) * R / 2, Math.sin(a) * R / 2, .002);
    guard.rotation.z = a - Math.PI / 2;
    group.add(guard);
  }
  const pinMat = M.std({ color: 0x68a8b1, emissive: 0x000000, metalness: .08, roughness: .55 });
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .05, 20), pinMat);
  pin.rotation.x = Math.PI / 2;
  group.add(pin);
  // 手元の柄（握り）
  group.add(rbox(.034, .13, .022, .004, guardMat, 0, -.085, 0));

  group.add(buildFanHand());

  outer.visible = false;
  W.scene.add(outer);
  W.fan3d = outer;
  W.fan3dInner = group;
}

// ---------- 環境切替 ----------
// いまの環境の物だけを映す。走路と発走灯は、廊下の上演中に後から加わることもある（openRace）
function showView() {
  const { view, corridorG, raceG, lampG } = W;
  corridorG.visible = view === 'corridor';
  if (raceG) { raceG.visible = view === 'race'; lampG.visible = view === 'lamp'; }
}
export function setEnv(name) {
  const { scene, amb, key, rim } = W;
  W.view = name;
  showView();
  // 絵は原作の画面の色で塗ってあるので、色の仕上げは廊下にだけ薄くかける
  W.finish.grade.value = name === 'corridor' ? .25 : 0;
  if (name === 'corridor') {
    scene.background = new THREE.Color(0x4a2922);
    scene.fog = new THREE.Fog(0xb57f62, 6, 62);
    // 光源が当たるのは扇子と手だけ（廊下は描き込みの陰影、年賀状は無照明）
    amb.color.set(0xfff3e4); amb.intensity = 1.9;
    key.color.set(0xffefdc); key.intensity = 1.7; key.position.set(2, 4, 5);
    rim.color.set(0xffb47d); rim.intensity = .5; rim.position.set(0, 3, -7);
  } else if (name === 'race') {
    scene.background = new THREE.Color(0x9ad8fb);
    scene.fog = new THREE.Fog(0x86b6e2, 200, 2400);
    amb.color.set(0xffffff); amb.intensity = .68;
    key.color.set(0xfff6e0); key.intensity = 1.05; key.position.set(40, 70, 40);
    rim.color.set(0x9cc8ff); rim.intensity = .34; rim.position.set(0, 10, -30);
  } else if (name === 'lamp') {
    scene.background = new THREE.Color(0x4a79f8);
    scene.fog = null;
  } else if (name === 'reveal' || name === 'speech') {
    // 背景も帯も平らな画なので、仕上げを通さず画面へ直接描く（renderFrame）
    scene.background = null;
    scene.fog = null;
    amb.color.set(0xffffff); amb.intensity = .9;
    key.color.set(0xffffff); key.intensity = .6; key.position.set(.5, 2.5, 5);
    rim.intensity = 0;
  } else {
    scene.background = new THREE.Color(0x000000);
    scene.fog = null;
  }
}

// 発走と登場のカットでは、ゲートを向いた画面の左にスタンドが来る（参考 0250–0252・0930–0932）。
// 走路の反対側へ鏡写しに移す。axis: 折り返す x（null で元の側）
export function mirrorStand(axis = null) {
  for (const part of [W.standG, W.raceRails]) { part.scale.x = axis === null ? 1 : -1; part.position.x = axis === null ? 0 : axis * 2; }
}

// ---------- FXリセット（フェーズ直接ジャンプ対応） ----------
const BLUR_AT_DEFAULT = Object.freeze([.5, .5]);
export function resetFx() {
  state.bloom = .18; state.radial = 0; state.shake = 0;
  state.frame = null;
  // 追加FX（扉の光 / きらめき軌跡 / 接地影 / レンズフレア）
  state.gateLight = null; state.trail = 0; state.cardShadow = 0; state.flare = null; state.dazzle = null;
  state.whiteFlat = 0; state.skyWhite = 0; state.horizonAt = .43; state.glare = 0; state.blurAt = BLUR_AT_DEFAULT;
  W.trail.clear();
  setDoor(W);
  if (W.raceG) resetRace();
  resetHagakiPose();
  W.fan3d.visible = false;
}
function resetRace() {
  W.setRaceLook('gate');
  mirrorStand();
  W.resetGate();
  W.lightLamp(0);
  W.confetti.set(false);
  W.launchConfetti.set(false);
}

// ---------- 組み立て ----------
// 開演に要る廊下、走路、セリフと確定画面の3段に分け、この順に裏で組み立てる。
// 1段は、模型を組み、裏で描いた絵を貼り、ひととおり描いてみる（rehearse）ところまで。済めば、引っかからずに映せる
let stages = {};
const ready = new Set();
export const isReady = (stage) => ready.has(stage);
export const whenReady = (stage) => stages[stage];
// 廊下が整ったら終わる（残りの段は裏で続く）
export function initWorld(canvas) {
  for (const key of Object.keys(W)) delete W[key];       // 途中で失敗した組み立ての残りを捨てる
  ready.clear();
  stages = {};
  const open = (stage, after, build) => {
    stages[stage] = after.then(build).then(() => { ready.add(stage); });
    stages[stage].catch(() => { });                      // 失敗は、その段を待った場面が受け取る（gacha-engine.js の runFrom）
  };
  open('corridor', Promise.resolve(), () => openCorridor(canvas));
  open('race', stages.corridor, openRace);
  // 走路が失敗しても、確定画面は見せる
  open('reveal', stages.corridor.then(() => stages.race.catch(() => { })).then(landed), openReveal);
  return stages.corridor;
}

async function openCorridor(canvas) {
  buildTextures();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // 組み立ての失敗を1本ずつ GPU へ尋ねさせない（返事が来るまでページが止まる）。失敗は tests/model-geometry.html で確かめる
  renderer.debug.checkShaderErrors = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.LinearToneMapping;
  renderer.capabilities.getMaxAnisotropy();              // GPU への問い合わせは、仕事を積む前に済ませる（後だと、その全部が終わるまで返らない）
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 9 / 16, .05, 1200);
  Object.assign(W, { renderer, scene, camera, camState: { px: 0, py: 1.3, pz: 3, lx: 0, ly: 1.2, lz: 0, fov: 50, roll: 0 } });

  // 等倍表示（PC）は格子や手すりの縁が目立つのでMSAAをかける。高DPIの端末は負荷を優先して掛けない
  const gl = renderer.getContext();
  const canMultisample = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  W.samples = renderer.getPixelRatio() < 1.75 && canMultisample ? Math.min(4, renderer.capabilities.maxSamples ?? 0) : 0;
  Object.assign(W, buildPostEffects(renderer, scene, camera, W.samples));
  await breathe();

  // ライト
  W.amb = new THREE.AmbientLight(0xffffff, .8);
  W.key = new THREE.DirectionalLight(0xffffff, 1.2);
  W.rim = new THREE.DirectionalLight(0x88aaff, .5);
  scene.add(W.amb, W.key, W.rim, W.key.target);

  W.corridorG = buildCorridor(W); scene.add(W.corridorG);
  await breathe();
  buildHagaki();
  buildFan3D();
  // 年賀状のきらめき軌跡と接地影
  W.trail = new SparkTrail(TEX.cross, 110, .15);
  scene.add(W.trail.points);
  W.cardShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.0),
    new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  W.cardShadow.rotation.x = -Math.PI / 2;
  W.cardShadow.visible = false;
  scene.add(W.cardShadow);
  await breathe();

  // 稽古では、本番と同じ形式の小さな面へ描く
  W.tryout = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: W.samples });
  await rehearse(renderer, camera, [W.corridorG, W.fan3d, W.hagaki, W.trail.points, W.cardShadow], { target: W.tryout, fog: true });
  await W.compiled;
  window.addEventListener('resize', fitStage);
  fitStage();
  resetFx();
  setEnv('none');
  // 仕上げも、全段を通して1コマ描いておく
  await breathe();
  Object.assign(state, { radial: .05, bloom: .3 });
  updateWorldFx();
  W.composer.render();
  resetFx();
}

async function openRace() {
  const { scene, renderer, camera } = W, group = new THREE.Group();
  group.add(await inSteps(buildRaceGround(W)));
  W.standG = await inSteps(buildStadium(W));   // カットが変わっても動かさない。+Zを見ると画面左に続く
  group.add(W.standG);
  if (W.samples) W.crowd.smoothEdges();
  group.add(await inSteps(buildGate(W)));
  const lamp = buildLampCloseup(W);
  await breathe();
  W.confetti = new Confetti(800);
  W.launchConfetti = new Confetti(640, { seed: 91, plain: true });   // 発走の引きの画だけに舞う
  W.flare = new LensFlare();                                         // 全景のレンズフレア（画面に固定）
  group.add(W.confetti.mesh, W.launchConfetti.mesh, W.flare.mesh);
  W.raceG = group;
  showView();
  scene.add(group, lamp);
  resetRace();
  await breathe();
  await rehearse(renderer, camera, [group], { target: W.tryout, fog: true });
  await rehearse(renderer, camera, [W.lampG], { target: W.tryout });
  W.tryout.dispose();
}

async function openReveal() {
  const { renderer, camera } = W;
  W.speech = await inSteps(buildSpeech());
  W.result = await inSteps(buildResult());
  // 丸ゴシックは、使う文字のぶんだけ届く。遅い回線では待たず、画面に入るときに描き直す
  const words = `${GACHA.speech.join('')}${GACHA.card.s ?? ''}${GACHA.epithet}差出人NEW!おまけ×2027`;
  await Promise.race([loadFont(`900 40px ${TITLE_FONT}`, words), wait(3000)]);
  await breathe();
  await inSteps(paintTitles());
  // どちらの画も、画面へ直接描く
  const { speech: { layer }, result: { under, over } } = W;
  for (const { scene, camera: flat } of [layer, under, over]) await rehearse(renderer, flat, [scene], { lights: false });
  await rehearse(renderer, camera, [W.hagaki]);
}

// 9:16 のステージを画面に収める（WebNenga 側と衝突しないよう --g* 変数に出す）
export function fitStage() {
  const vw = window.innerWidth, vh = window.innerHeight;
  let sh = vh, sw = sh * 9 / 16;
  if (sw > vw) { sw = vw; sh = sw * 16 / 9; }
  sw = Math.max(1, Math.round(sw)); sh = Math.max(1, Math.round(sh));
  if (W.fitted === `${sw}x${sh}`) return;                // 描く面を作り直すと重いので、大きさが変わったときだけ
  W.fitted = `${sw}x${sh}`;
  document.documentElement.style.setProperty('--gsw', sw + 'px');
  document.documentElement.style.setProperty('--gsh', sh + 'px');
  document.documentElement.style.setProperty('--gsu', (sh / 100) + 'px');
  W.renderer.setSize(sw, sh, false);
  W.composer.setSize(sw, sh);
  W.camera.aspect = sw / sh;
  W.camera.updateProjectionMatrix();
}

// ---------- 描画 ----------
// 廊下・走路は仕上げ（post-effects.js）を通して描く。セリフと確定画面は、平らな画と年賀状を画面へ直接重ねる
export function renderFrame() {
  const { renderer, composer, scene, camera, view, speech, result } = W;
  if (view !== 'speech' && view !== 'reveal') { composer.render(); return; }
  renderer.setRenderTarget(null);
  renderer.autoClear = false;
  renderer.clear();
  if (view === 'speech') speech.layer.render(renderer);
  else {
    result.under.render(renderer);
    if (W.hagaki?.visible) renderer.render(scene, camera);
    result.over.render(renderer);
  }
  renderer.autoClear = true;
}
// 確定画面のカメラ。年賀状が CARD_BOX にぴったり収まる距離から、まっすぐ見る（歪ませない）
export function resultCamera(cardY) {
  const { top, bottom, fov } = CARD_BOX, tall = 1.48 * SCREEN.height / (bottom - top);
  const y = cardY - ((SCREEN.height - top - bottom) / 2 / SCREEN.height) * tall, distance = tall / 2 / Math.tan(fov * Math.PI / 360);
  return { px: 0, py: y, pz: distance, lx: 0, ly: y, lz: 0, fov, roll: 0 };
}
// セリフと名前の帯の文字を、いまの画面の細かさで描いておく
function* paintTitles() {
  const density = W.renderer.domElement.height / SCREEN.height;
  yield* W.speech.prepare(GACHA.speech, density);
  yield* W.result.prepare({ name: (GACHA.card.s || '').trim() || '差出人', epithet: GACHA.epithet }, density);
}
export function prepareTitles() { Array.from(paintTitles()); }

// ---------- 毎フレーム適用 ----------
export function applyCamera(t) {
  const cs = W.camState, cam = W.camera;
  let sx = 0, sy = 0;
  if (state.shake > 0.0001) {
    sx = (Math.sin(t * 67) + Math.sin(t * 41 + 1.7)) * .5 * state.shake;
    sy = (Math.sin(t * 53 + .9) + Math.sin(t * 79)) * .5 * state.shake;
  }
  cam.position.set(cs.px + sx, cs.py + sy, cs.pz);
  cam.lookAt(cs.lx, cs.ly, cs.lz);
  if (cs.roll) cam.rotateZ(cs.roll);
  if (Math.abs(cam.fov - cs.fov) > .01) { cam.fov = cs.fov; cam.updateProjectionMatrix(); }
}

export function updateWorldFx(dt = 0, t = 0) {
  const { finish } = W;
  finish.flatAmount.value = state.whiteFlat;
  finish.sky.value = state.skyWhite;
  finish.horizon.value = state.horizonAt;
  finish.glare.value = state.glare;
  finish.dazzle.value.set(...(state.dazzle ?? [0, 0]));
  W.bloomPass.strength = state.bloom;
  const rd = state.radial;
  W.radialPass.enabled = rd > .0008;
  if (W.radialPass.enabled) {
    W.radialPass.uniforms['strength'].value = rd;
    W.radialPass.uniforms['center'].value.set(state.blurAt[0], state.blurAt[1]);
  }

  const cam = W.camera, onTrack = !!W.raceG?.visible;
  if (onTrack) {
    W.raceSky.position.copy(cam.position);      // 空はいつも無限遠
    W.crowd.update(t);
    W.grass.material.uniforms.time.value = t;
    // 点の大きさは画面の高さに対する比で決まるので、画角へ合わせる
    W.lightGate(dt, t, state.gateLight, W.renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)));
    W.flare.set(...(state.flare ?? []));
  }
  // 年賀状のきらめき軌跡と接地影
  const card = W.hagaki, cardOn = card.visible;
  if (cardOn && state.trail > 0) W.trail.emit(dt, card.position, state.trail);
  W.trail.update(dt);
  const shadow = W.cardShadow, shaded = cardOn && state.cardShadow > .01;
  shadow.visible = shaded && !onTrack;               // 走路では、芝のシェーダーが影を受ける
  if (shaded) {
    const height = Math.max(0, card.position.y - .74);         // カード下端の高さ
    const spread = 1 + height * .35, depth = state.cardShadow / (1 + height * .9);
    shadow.position.set(card.position.x, .03, card.position.z - .05);
    shadow.rotation.z = card.rotation.y;
    shadow.scale.set(spread * card.scale.x, spread * .8, 1);
    shadow.material.opacity = depth;
    if (onTrack) W.setGroundSpot(card.position.x, card.position.z, .66 * spread * card.scale.x, Math.min(1, depth));
  } else if (onTrack) W.setGroundSpot(0, 0, 1, 0);
}
