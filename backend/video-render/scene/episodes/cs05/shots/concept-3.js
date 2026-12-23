// 镜头 concept-3（c6–c8）：四步写在一起就是一个程序；计算机从第一步开始一条一条做；每一条都很具体
// 步骤卡（依次闪亮）在外壳；这里放“泡一杯茶 = 四步”“每一步都要具体”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-3', lines: ['c6', 'c7', 'c8'] };

export function build({ scene, k }) {
  const progPill = createPill('泡一杯茶 = 四步', PALETTE.teal, 0.46);
  progPill.position.set(0, 4.2, 0.4);
  const clearPill = createPill('每一步都要具体', PALETTE.blue, 0.44);
  clearPill.position.set(0, 4.2, 0.4);
  scene.add(progPill, clearPill);
  return {
    update(t) {
      setScale(progPill, show(t, k.tProg, k.tClear, 0.35, 0.28));
      setScale(clearPill, show(t, k.tClear, k.tOrder, 0.35, 0.28));
    }
  };
}
