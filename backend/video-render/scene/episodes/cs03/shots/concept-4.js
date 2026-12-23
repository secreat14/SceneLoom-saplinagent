// 镜头 concept-4（c9–c11）：芯片里的时钟一拍一拍地响，一秒钟几十亿拍；不是它聪明，是它拨得快
// 时钟和计数器在外壳（例子段还要用）；这里放“1 秒 = 几十亿拍”和“不是聪明，是拨得快”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-4', lines: ['c9', 'c10', 'c11'] };

export function build({ scene, k }) {
  const fastPill = createPill('1 秒 = 几十亿拍', PALETTE.teal, 0.46);
  fastPill.position.set(0, 3.3, 0.4);
  const smartPill = createPill('不是聪明，是拨得快', PALETTE.orange, 0.46);
  smartPill.position.set(0, 3.3, 0.4);
  scene.add(fastPill, smartPill);
  return {
    update(t) {
      setScale(fastPill, show(t, k.tFast, k.c11.start, 0.35, 0.28));
      // 旧作这个标签一直留到概念段结束，和 c12 的“8 位 → 0 到 255”牌子同一位置，把牌子整块挡住；这里在 c12 开始前收掉
      setScale(smartPill, show(t, k.tNotSmart, k.c12.start - 0.1, 0.35, 0.28));
    }
  };
}
