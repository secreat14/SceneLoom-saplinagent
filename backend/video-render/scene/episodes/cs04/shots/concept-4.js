// 镜头 concept-4（c8–c9）：一断电，工作台上的东西全没了；仓库断电以后东西还在
// 外壳负责工作台断电变暗；这里放“断电 → 清空”“断电 → 还在”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-4', lines: ['c8', 'c9'] };

export function build({ scene, k }) {
  const offPill = createPill('断电 → 清空', PALETTE.red, 0.44);
  // 旧作 y = 2.35，“断电 → 还在”正好压在仓库顶上；两个标签一起抬到道具上方（与外壳里 c10 的两个标签同一行 y = 3.05）
  offPill.position.set(-3.3, 3.05, 0.6);
  const keepPill = createPill('断电 → 还在', PALETTE.green, 0.44);
  keepPill.position.set(3.6, 3.05, 0.6);
  scene.add(offPill, keepPill);
  return {
    update(t) {
      setScale(offPill, show(t, k.tOff, k.c10.start, 0.35, 0.28));
      setScale(keepPill, show(t, k.tKeep, k.c10.start, 0.35, 0.28));
    }
  };
}
