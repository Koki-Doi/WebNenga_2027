// 共有リンクに入っている年賀状の内容。リンク以外で開いたときと、演出を使わない指定（g: 0）のときは null
import { parseHash, decodeData } from '../utils.js';

export function sharedCard() {
  const link = parseHash(location.hash), card = link && decodeData(link.data);
  return card && card.g !== 0 ? card : null;
}
