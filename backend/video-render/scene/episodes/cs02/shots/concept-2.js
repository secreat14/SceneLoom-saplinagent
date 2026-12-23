// 镜头 concept-2（c4–c5）：八个开关排成一排 = 8 位 = 256 种组合
// 八位开关在外壳（例子段还要用）；这里只放“8 位 = 256 种组合”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-2', lines: ['c4', 'c5'] };

export function build({ scene, k }) {
  const pill = createPill('8 位 = 256 种组合', PALETTE.orange, 0.46);
  pill.position.set(0, 3.2, 0.4);
  scene.add(pill);
  return {
    update(t) {
      setScale(pill, show(t, k.t256, k.c6.start, 0.35, 0.28));
    }
  };
}
