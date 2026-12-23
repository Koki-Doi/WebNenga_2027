// 手動調査用。node tests/check-safari-haptics.mjs （Node.js 24、ネット接続が必要）
// 公開データのみを読み、取得したコードは実行しない。調査不能時は終了コードを 1 にする。
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

const core = 'https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WebCore/';
const listURL = core + 'DerivedSources-input.xcfilelist';
const cssURL = core + 'css/CSSProperties.json';
const mdnURL = 'https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/Navigator.json';
const apple = 'https://developer.apple.com/tutorials/data/documentation/safari-release-notes';
const keyword = /haptic|vibrat|rumble|taptic|\b(?:ahap|hapt|hjif|hmpg)\b/i;
const candidates = [];
const blocked = new Set();
const retried = new Set();

async function read(url, json = false, allowMissing = false) {
  try {
    const host = new URL(url).hostname;
    if (blocked.has(host)) throw new Error('HTTP 429 が続いたため同じ配信元への取得を中止');
    const request = () => fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
    if (host === 'raw.githubusercontent.com') await wait(1000);
    let response = await request();
    if (response.status === 429 && !retried.has(host)) {
      retried.add(host);
      const header = response.headers.get('retry-after')?.trim() || '60';
      const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
      if (Number.isFinite(delay) && delay <= 120000) {
        await response.body?.cancel();
        console.log(`${host} の取得制限。待機後に1回再試行します。`);
        await wait(Math.max(1000, delay));
        response = await request();
      }
    }
    if (response.status === 429) blocked.add(host);
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await (json ? response.json() : response.text());
  } catch (error) {
    throw new Error(`${url}  ${error.message}`);
  }
}

async function checkIDL() {
  const paths = (await read(listURL)).split(/\r?\n/)
    .filter(line => line.endsWith('.idl')).map(line => line.replace(/^\$\(PROJECT_DIR\)\//, ''));
  assert(paths.includes('page/Navigator.idl') && paths.some(p => p.includes('Navigator+'))
    && paths.some(p => p.endsWith('/GamepadHapticActuator.idl')), 'IDL 一覧を確認できません');
  const targets = paths.filter(p => /navigator|gamepad/i.test(p) || keyword.test(p));
  const gamepad = [];
  const obsolete = [];
  // 取得制限時に後続リクエストを止められるよう、1件ずつ確認する。
  for (const path of targets) {
    assert(/^[\w+/-]+\.idl$/.test(path), 'IDL パス形式が変わりました');
    // Xcode 一覧に残る移動・削除済みの旧パス。新規の404や通信失敗は常にエラー。
    const oldPath = ['Modules/WebGPU/WebExposedAPI/NavigatorGPU.idl', 'page/NavigatorStorageManager.idl'].includes(path);
    const source = await read(core + path, false, oldPath);
    if (source === null) {
      obsolete.push(path);
      continue;
    }
    const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert(/\b(interface|enum|dictionary|includes|typedef)\b/.test(code), `IDL 本文を確認できません ${path}`);
    if (!keyword.test(path) && !keyword.test(code)) continue;
    if (/gamepad/i.test(path)) gamepad.push(path.split('/').pop());
    else candidates.push(core + path);
  }
  if (obsolete.length) {
    const cmake = await read(core + 'CMakeLists.txt');
    assert(cmake.includes('page/Navigator.idl') && obsolete.every(p => !cmake.includes(p)),
      '旧パスと現行ビルド定義の突合に失敗しました');
    console.log(`旧パス除外（404・CMake未登録） ${obsolete.sort().join(', ')}  ${core}CMakeLists.txt`);
  }
  console.log(`一覧${paths.length}件、Navigator・振動・Gamepad関連の本文 ${targets.length - obsolete.length}/${targets.length}件を確認`);
  console.log(`Gamepad関連の一致（本体と区別） ${gamepad.length}件  ${gamepad.sort().join(', ')}`);
}

async function checkCSS() {
  const { properties, descriptors } = await read(cssURL, true);
  assert(properties?.color && descriptors?.['@font-face'], 'CSS 定義を確認できません');
  const names = [...Object.keys(properties), ...Object.keys(descriptors)];
  const hits = names.filter(name => keyword.test(name));
  console.log(`プロパティ名・規則名 ${names.length}件中 ${hits.length}件が一致`);
  for (const name of hits) candidates.push(`CSS ${name}`);
  // 現案の haptic プロパティに加え、旧案の @haptic に相当する構文も確認する。
  const parser = core + 'css/parser/CSSAtRuleID.cpp';
  const rules = [...(await read(parser)).matchAll(/\{\s*"([\w-]+)"_s,\s*CSSAtRule\w+/g)].map(m => m[1]);
  assert(rules.includes('media') && rules.includes('container'), 'CSSアットルール一覧を確認できません');
  console.log(`CSSパーサーのアットルール ${rules.length}件を確認`);
  for (const rule of rules) if (keyword.test(rule)) candidates.push(`CSS @${rule}  ${parser}`);
}

// 標準部品が直接システム触覚を呼ぶ場合は Navigator に新しいAPIが現れない。
async function checkControls() {
  const ui = 'https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WebKit/UIProcess/ios/';
  const sources = [
    [core + 'html/RangeInputType.cpp', 'RangeInputType::setValue'],
    [core + 'html/shadow/SliderThumbElement.cpp', 'SliderThumbElement::setPositionFromValue'],
    [core + 'html/HTMLSelectElement.cpp', 'HTMLSelectElement::optionSelectedByUser'],
    [core + 'platform/ScrollAnimator.cpp', 'ScrollAnimator::updateActiveScrollSnapIndexForOffset'],
    [core + 'platform/ScrollingEffectsController.cpp', 'ScrollingEffectsController::animationCallback'],
    [ui + 'WKScrollView.mm', '@implementation WKScrollView'],
    [ui + 'forms/WKFormSelectPicker.mm', '@implementation WKSelectPicker'],
    [ui + 'forms/WKDateTimeInputControl.mm', '@implementation WKDateTimeInputControl'],
  ];
  for (const [url, marker] of sources) {
    const source = await read(url);
    assert(source.includes(marker), `実装を確認できません ${url}`);
    if (keyword.test(source) || /FeedbackGenerator|impactOccurred|sensoryFeedback/i.test(source)) candidates.push(url);
  }
  const switchUrl = core + 'html/CheckboxSwitch.cpp';
  const code = await read(switchUrl);
  assert(code.includes('CheckboxSwitch::'), 'スイッチの実装を確認できません');
  const triggers = [...code.matchAll(/performSwitchVisuallyOnAnimation\(SwitchTrigger::(\w+)\)/g)].map(m => m[1]).sort();
  if (triggers.join(',') !== 'Click,PointerTracking') candidates.push(`スイッチの発火条件を再確認  ${switchUrl}`);
  console.log(`スクロール・フォーム関連の実装 ${sources.length}件、スイッチの発火元 ${triggers.join(', ')}`);
}

// メディア再生とWeb Audioの入出力は別経路なので、両方の実装を見る。
async function checkMedia() {
  const av = 'platform/graphics/avfoundation/objc/';
  const sources = [
    ['html/HTMLMediaElement.idl', 'VideoTrackList'],
    [av + 'AVAssetMIMETypeCache.mm', 'AVAssetMIMETypeCache::isUnsupportedContainerType'],
    [av + 'MediaPlayerPrivateAVFoundationObjC.mm', 'AVMediaTypeVideo'],
    [av + 'MediaPlayerPrivateMediaSourceAVFObjC.mm', 'MediaPlayerPrivateMediaSourceAVFObjC::'],
    [av + 'SourceBufferParserAVFObjC.mm', 'AVMediaTypeAudio'],
    ['platform/graphics/avfoundation/MediaSelectionGroupAVFObjC.mm', 'MediaSelectionGroupAVFObjC::'],
    ['platform/mediastream/libwebrtc/LibWebRTCProvider.cpp', 'LibWebRTCProvider::receiverCapabilities'],
    ['Modules/mediastream/RTCPeerConnection.cpp', 'RTCPeerConnection::addTransceiver'],
    ['platform/audio/cocoa/AudioFileReaderCocoa.mm', 'AudioFileReader::createBus'],
    ['platform/audio/cocoa/AudioDestinationCocoa.cpp', 'AudioDestinationCocoa::startRendering'],
    ['platform/audio/ios/AudioOutputUnitAdaptorIOS.cpp', 'AudioOutputUnitAdaptor::configure'],
    ['platform/audio/ios/AudioSessionIOS.mm', 'AudioSessionIOS::setCategory'],
  ];
  for (const [path, marker] of sources) {
    const code = await read(core + path);
    assert(code.includes(marker), `実装を確認できません ${path}`);
    const hits = code.split('\n').flatMap((line, i) =>
      keyword.test(line) || /tactile/i.test(line) ? [i + 1] : []);
    if (hits.length) candidates.push(`${core}${path}  行 ${hits.join(', ')}`);
  }
  console.log(`AVFoundation・WebRTC・Web Audio関連の実装 ${sources.length}件を確認`);
}

async function checkMDN() {
  const nav = (await read(mdnURL, true)).api?.Navigator;
  assert(nav?.vibrate?.__compat, 'MDN Navigator の既知の項目を確認できません');
  for (const key of ['vibrate', 'playHaptics']) {
    if (!nav[key]) {
      console.log(`${key}  MDNに項目なし`);
      continue;
    }
    const support = nav[key].__compat.support;
    const mirror = support.safari_ios === 'mirror';
    const data = mirror ? support.safari : support.safari_ios;
    const entries = Array.isArray(data) ? data : [data];
    assert(entries.length && entries.every(e => e?.version_added != null), `${key} の対応状況が不明です`);
    console.log(`${key}  safari_ios${mirror ? ' → safari' : ''}  ${JSON.stringify(data)}`);
    if (entries.some(e => e.version_added !== false)) candidates.push(`MDN navigator.${key}`);
  }
}

async function checkApple() {
  const index = await read(apple + '.json', true);
  const ids = index.topicSections.flatMap(group => group.identifiers)
    .map(id => id.split('/').pop()).filter(id => /^safari-\d+(?:_\d+)*-release-notes$/.test(id));
  assert(ids.length >= 6, 'Safari リリースノート一覧を確認できません');
  const versions = [];
  for (const id of ids.slice(0, 6)) {
    const url = apple + '/' + id + '.json';
    const doc = await read(url, true);
    assert(doc.metadata?.title?.startsWith('Safari ') && doc.primaryContentSections?.some(s => s.content?.length),
      `リリースノート本文を確認できません ${url}`);
    versions.push(doc.metadata.title.replace(/^Safari | Release Notes$/g, ''));
    if (keyword.test(JSON.stringify(doc.primaryContentSections))) candidates.push(url);
  }
  console.log(`掲載順の直近${versions.length}件の本文を確認  ${versions.join(', ')}`);
}

console.log('調査日（UTC）', new Date().toISOString().slice(0, 10));
for (const [url, check] of [[listURL, checkIDL], [cssURL, checkCSS], [core, checkControls], [core, checkMedia], [mdnURL, checkMDN], [apple + '.json', checkApple]]) {
  console.log('\n' + url);
  try {
    await check();
  } catch (error) {
    console.error('確認不能  ' + error.message);
    process.exitCode = 1;
  }
}
console.log(`\n${process.exitCode ? '調査未完了。確認できた範囲の' : ''}要確認候補 ${candidates.length}件（実機未確認）`);
for (const candidate of candidates.sort()) console.log('  ' + candidate);
console.log('候補の有無だけでは iPhone 本体での任意時刻の振動可否を判定できません。');
