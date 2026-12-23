// 镜头 concept-2（c4–c5）：硬盘像仓库，离得远、搬东西慢一些，可是放得很多
// 仓库在外壳（一直用到概念段结束）；这里放“硬盘 = 仓库”“慢一点，但放得多”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-2', lines: ['c4', 'c5'] };

export function build({ scene, k }) {
  const housePill = createPill('硬盘 = 仓库', PALETTE.orange, 0.46);
  housePill.position.set(3.6, 3.3, 0.4);
  const slowPill = createPill('慢一点，但放得多', PALETTE.purple, 0.4);
  // 旧作放在 x = 1.6，标签右半截压住仓库左上角；挪到工作台和仓库中间的空地（标签约 4 个单位宽，右端要停在仓库左边 x ≈ 2.2 以内）
  slowPill.position.set(-0.2, 2.0, 0.6);
  scene.add(housePill, slowPill);
  return {
    update(t) {
      setScale(housePill, show(t, k.tHouse, k.c6.start, 0.35, 0.28));
      setScale(slowPill, show(t, k.tSlow, k.c6.start, 0.35, 0.28));
    }
  };
}
