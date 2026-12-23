// 镜头 concept-5（c12–c13）：十几个开关连起来，就能算更大的数；开关越多，能算的数越大
// 八位开关在外壳（误解段还要用）；这里只放“8 位 → 0 到 255”牌子，讲到“开关越多”时跳一下。
import { show, bump } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-5', lines: ['c12', 'c13'] };

export function build({ scene, k }) {
  const bigBoard = createBoard({ lines: [{ text: '8 位 → 0 到 255', size: 1 }], size: 0.5, bg: PALETTE.white, radius: 0.6, pad: [0.6, 0.35] });
  bigBoard.position.set(0, 3.2, 0.4);
  scene.add(bigBoard);
  return {
    update(t) {
      setScale(bigBoard, show(t, k.tBig, k.outC, 0.35, 0.28) * (1 + 0.1 * bump(t, k.c13.start, 0.5)));
    }
  };
}
