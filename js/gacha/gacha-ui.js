// 画面に重ねる DOM（白いフラッシュ・「TAP」の案内・読み上げ用の文字）。ID は gc- プレフィックス。
// セリフと名前の帯の見た目は speech-scene.js / result-scene.js が canvas へ描く
import { gsap } from 'gsap';
import { GACHA } from './gacha-state.js';

const $ = (id) => document.getElementById(id);
export const UI = {};

// ---------- 白いフラッシュ ----------
UI.flash = (inDur = .12, outDur = .5, hold = 0) => new Promise((res) => {
  const el = $('gc-flash');
  el.classList.add('show');
  gsap.killTweensOf(el);
  gsap.fromTo(el, { opacity: 0 }, {
    opacity: 1, duration: inDur, ease: 'power2.in', onComplete: () => {
      res(); // ピーク時点で次のフェーズへ（カット切替を覆う）
      gsap.to(el, { opacity: 0, duration: outDur, delay: hold, ease: 'power2.out', onComplete: () => el.classList.remove('show') });
    }
  });
});

// ---------- セリフ・確定画面 ----------
// 文字は絵の中にあるので、同じ内容を読み上げ用に置く
const read = (text) => { $('gc-read').textContent = text; };
UI.hint = (on) => $('gc-tap-hint').classList.toggle('show', on);
UI.showSpeech = () => { read(GACHA.speech.join('')); UI.hint(true); };
UI.showReveal = () => { read(`★3 ${GACHA.epithet} ${(GACHA.card.s || '').trim() || '差出人'}`); UI.hint(true); };
UI.hideAllOverlays = () => { read(''); UI.hint(false); };
