// 镜头 concept-5（c12–c14）：指令要写得清清楚楚；程序可短可长；写好交给计算机，它就照着做
// 这里放“程序可短可长”“交给计算机，它照着做”两个标签（c12 期间外壳的“bug”标签还在）。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-5', lines: ['c12', 'c13', 'c14'] };

export function build({ scene, k }) {
  const shortPill = createPill('程序可短可长', PALETTE.purple, 0.44);
  shortPill.position.set(0, 4.2, 0.4);
  const handPill = createPill('交给计算机，它照着做', PALETTE.teal, 0.44);
  handPill.position.set(0, 4.2, 0.4);
  scene.add(shortPill, handPill);
  return {
    update(t) {
      setScale(shortPill, show(t, k.tShortLong, k.tHand, 0.35, 0.28));
      setScale(handPill, show(t, k.tHand, k.outC, 0.35, 0.28));
    }
  };
}
