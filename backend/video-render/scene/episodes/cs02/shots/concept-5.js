// 镜头 concept-5（c11–c12）：它认识的是 0 和 1——这叫二进制
// 这里放“0 和 1”“二进制”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-5', lines: ['c11', 'c12'] };

export function build({ scene, k }) {
  const bitsPill = createPill('0 和 1', PALETTE.teal, 0.62);
  bitsPill.position.set(-1.6, 3.2, 0.4);
  const binPill = createPill('二进制', PALETTE.purple, 0.62);
  binPill.position.set(1.6, 3.2, 0.4);
  scene.add(bitsPill, binPill);
  return {
    update(t) {
      setScale(bitsPill, show(t, k.tBits, k.outC, 0.35, 0.28));
      setScale(binPill, show(t, k.tBin, k.outC, 0.35, 0.28));
    }
  };
}
