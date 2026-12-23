// 镜头 concept-4（c9–c11）：顺序也不能乱；步骤或顺序错了，做出来就不对；这种错误叫 bug
// 这里放“顺序不能乱”标签；“bug = 步骤错了”从 c11 留到 c13（跨到 concept-5），放外壳。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-4', lines: ['c9', 'c10', 'c11'] };

export function build({ scene, k }) {
  const orderPill = createPill('顺序不能乱', PALETTE.orange, 0.46);
  orderPill.position.set(0, 4.2, 0.4);
  scene.add(orderPill);
  return {
    update(t) {
      setScale(orderPill, show(t, k.tOrder, k.tBugWord, 0.35, 0.28));
    }
  };
}
