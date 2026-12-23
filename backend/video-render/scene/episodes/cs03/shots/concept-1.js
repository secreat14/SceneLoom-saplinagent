// 镜头 concept-1（c1–c3）：芯片里是一排排很小的开关，只有 0 和 1；计算就是按规则拨开关
// 芯片和八位开关在外壳（后面的镜头还要用）；这里只放“只有 0 和 1”“计算 = 按规则拨开关”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-1', lines: ['c1', 'c2', 'c3'] };

export function build({ scene, k }) {
  const bitsPill = createPill('只有 0 和 1', PALETTE.teal, 0.46);
  bitsPill.position.set(-2.2, 3.3, 0.4);
  const rulePill = createPill('计算 = 按规则拨开关', PALETTE.orange, 0.46);
  rulePill.position.set(2.0, 3.3, 0.4);
  scene.add(bitsPill, rulePill);
  return {
    update(t) {
      setScale(bitsPill, show(t, k.tBitsPill, k.c4.start, 0.35, 0.28));
      setScale(rulePill, show(t, k.tRulePill, k.c4.start, 0.35, 0.28));
    }
  };
}
