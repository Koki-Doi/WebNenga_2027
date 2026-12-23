// ガチャ演出の共有状態（WebNenga 統合版）
export const state = {
  phase: 'idle',
  bloom: 0.35,         // 毎フレーム composer に反映
  radial: 0,           // RadialBlur strength
  whiteFlat: 0,        // 画面全体が均一に白む量 (0–1)
  skyWhite: 0,         // 地平線より上だけが白く飛ぶ量 (0–1)。芝は残る
  horizonAt: .43,      // skyWhite の境目（画面UVのy。下が0）
  glare: 0,            // その境目から芝へこぼれる光の強さ (0–1)
  blurAt: [.5, .5],    // 放射ブラーの中心（画面UV）。画面外へ置くと一方向の流しブラーになる
  shake: 0,            // カメラ揺れ強度
  frame: null,         // フェーズごとの毎フレームフック (dt, t) => {}
  // 追加FX（resetFx が毎フェーズ初期値へ戻す）
  gateLight: null,     // ゲートごとの発光 (ゲート配列の添字) => { glow, spark }
  trail: 0,            // 年賀状のきらめき軌跡（毎秒の放出数）
  cardShadow: 0,       // 年賀状の接地影の濃さ (0–1)
  flare: null,         // 全景のレンズフレア [明るさ, 流れた割合]
  dazzle: null,        // 看板の上で弾ける光 [全体の眩しさ, 白い芯の大きさ]
  // 計測用: セリフをタップで送った回数/自動で進んだ回数、結果画面の終わり方(tap/timeout)
  speechTaps: 0,
  speechAuto: 0,
  revealExit: null,
};

// 単発の年賀状ガチャ: 排出はゲート10番の★3（虹）で確定。
// 1・7番の金(★2)はゲートパンの装飾として原作準拠のまま残す。
export const GACHA = {
  ssrGate: 10,
  srGates: [1, 7],
  // 年賀状データ（gacha-boot が URL の data から流し込む）
  card: {
    a: '宛名 太郎', h: '様', s: '差出人',
    m: 'あけましておめでとうございます。',
    bgurl: './images/background_sample1.png',
    pv: 1, mbg: 1,
  },
  epithet: '[2027年 年賀状]',   // 名前の帯で、差出人の上に付く二つ名
  speech: ['新年あけまして', 'おめでとうございます！'],
};
