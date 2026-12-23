import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPEECH_TIMING, speechShot, spreadAt } from '../js/gacha/speech-layout.js';
import { STAR_LAND, ENTRANCE_SECONDS, CARD_BOX, resultShot } from '../js/gacha/result-layout.js';

const finite = (value) => (Array.isArray(value) ? value.every(finite) : typeof value === 'object' && value !== null ? Object.values(value).every(finite) : typeof value === 'boolean' || Number.isFinite(value));

test('セリフ・登場・星の時刻は、触覚の設計データ(docs/gacha.ahap)の打点と揃う', () => {
  const { Pattern } = JSON.parse(readFileSync(new URL('../docs/gacha.ahap', import.meta.url), 'utf8'));
  const times = Pattern.filter(({ Event }) => Event?.EventType === 'HapticTransient').map(({ Event }) => Event.Time);
  // 終わりの5打が、確定（2連打）と★3つ
  const [reveal, , ...stars] = times.slice(-5), launch = times.filter((t) => t < reveal - 2).at(-1);
  assert.ok(reveal - launch > SPEECH_TIMING.tap + SPEECH_TIMING.exit + ENTRANCE_SECONDS, 'セリフと登場は、発走と確定の間に収まる');
  assert.ok(Math.abs(SPEECH_TIMING.tap + SPEECH_TIMING.exit + ENTRANCE_SECONDS - 3) < 1e-9, '自動で進むときの長さは3秒');
  stars.forEach((time, i) => assert.ok(Math.abs(time - reveal - STAR_LAND[i]) < 1e-6, `${i + 1}つ目の星: ${time}`));
});

test('セリフの光り物は中央から弾け、文字は 0.5 秒で読めるようになって出口まで残る', () => {
  for (let t = 0; t <= 8; t += .02) assert.ok(finite(speechShot(t)), `${t.toFixed(2)}`);
  for (let t = .02; t < 6; t += .02) assert.ok(spreadAt(t) > spreadAt(t - .02), '戻らずに広がり続ける');
  assert.equal(speechShot(.1).text[0], 0);
  for (let t = .5; t <= 6; t += .1) assert.equal(speechShot(t).text[0], 1, `${t.toFixed(1)}秒`);
  assert.ok(speechShot(2, .5).text[0] > .9, '舞い上がる間も読める');
  const last = speechShot(2.6, 1);
  assert.equal(last.white, 1, '真っ白で終わり、次の場面の白へつながる'); assert.equal(last.text[0], 0);
  for (let e = .01; e <= 1; e += .01) assert.ok(speechShot(2, e).white >= speechShot(2, e - .01).white - 1e-9, '白は戻らない');
});

test('星は1つずつ、触覚の瞬間に着地点へ重なり、そのまま動かない', () => {
  STAR_LAND.forEach((land, i) => {
    const [alpha, , heat, dx, dy] = resultShot(land).stars[i].star;
    assert.deepEqual([alpha, dx, dy], [1, 0, 0]); assert.ok(heat > .8, '着地した瞬間に白く光る');
    assert.equal(resultShot(land - .3).stars[i].star[0], 0, '着地の前に出しゃばらない');
    assert.deepEqual(resultShot(3).stars[i].star, [1, 1, 0, 0, 0, 1]);
  });
});

test('確定画面は最後に静止し、名前と年賀状は隠れない', () => {
  for (let t = -.1; t <= 5; t += .01) assert.ok(finite(resultShot(t)), `${t.toFixed(2)}`);
  const end = resultShot(3);
  assert.deepEqual(end, resultShot(30), '3秒後には動きが終わっている');
  assert.equal(end.white, 0); assert.equal(end.scale, 1); assert.deepEqual(end.band, [1, 1, 0, 0]); assert.deepEqual(end.name, [1, 1, 0, 1]);
  assert.ok(CARD_BOX.top >= 40 && CARD_BOX.bottom < 957 + 38, '帯の上のふちより上に、年賀状の下端がある');
  assert.ok((CARD_BOX.bottom - CARD_BOX.top) / 1.48 <= 600, '左右も画面に収まる');
});

test('動きを減らす設定では、閃光・拡大・飛び込みを使わず、同じ内容が静かに現れる', () => {
  for (const t of [0, .1, .3, 1, 2]) {
    const speech = speechShot(t, 0, true), result = resultShot(t, true);
    assert.ok(finite(speech) && finite(result));
    assert.deepEqual([speech.streak[0], speech.burst[0], speech.veil, speech.lift, speech.rise[0], speech.text[1]], [0, 0, 0, 0, 0, 1]);
    assert.ok(result.white === 0 && result.name[1] === 1 && result.scale === 1);
    assert.ok(result.stars.every(({ star }) => star[1] === 1 && star[3] === 0 && star[4] === 0));
  }
  assert.ok(resultShot(1.2, true).stars.every(({ star }) => star[0] === 1));
});
