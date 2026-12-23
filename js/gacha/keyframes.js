// 折れ点を滑らかにつなぐ補間（THREE に依存しない純粋な関数）
// 原作の録画から読み取った「この時刻にこの値」を並べ、カメラや扉の動きを1つの関数にする。
// 各点の傾きは前後の区間から求め、増減の向きが変わる点では水平にする（折れ点の間で値が行き過ぎない）
function slopeAt(keys, i, c) {
  const step = (a, b) => (keys[b][c] - keys[a][c]) / (keys[b][0] - keys[a][0]);
  if (i === 0) return step(0, 1);
  if (i === keys.length - 1) return step(i - 1, i);
  const before = step(i - 1, i), after = step(i, i + 1);
  if (before * after <= 0) return 0;
  const h0 = keys[i][0] - keys[i - 1][0], h1 = keys[i + 1][0] - keys[i][0];
  const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
  return (w0 + w1) / (w0 / before + w1 / after);
}

// keys: [[時刻, 値1, 値2, …], …]（時刻は昇順、2点以上）。返り値: 時刻 → [値1, 値2, …]
// 範囲の外では端の値のまま止まる
export function track(keys) {
  const size = keys[0].length - 1;
  const slopes = keys.map((_, i) => Array.from({ length: size }, (_, c) => slopeAt(keys, i, c + 1)));
  const last = keys.length - 1;
  return (time) => {
    if (!(time > keys[0][0])) return keys[0].slice(1);
    if (time >= keys[last][0]) return keys[last].slice(1);
    let i = 0;
    while (time >= keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], s = (time - keys[i][0]) / h, s2 = s * s, s3 = s2 * s;
    return Array.from({ length: size }, (_, c) => (2 * s3 - 3 * s2 + 1) * keys[i][c + 1]
      + (s3 - 2 * s2 + s) * h * slopes[i][c]
      + (3 * s2 - 2 * s3) * keys[i + 1][c + 1]
      + (s3 - s2) * h * slopes[i + 1][c]);
  };
}
