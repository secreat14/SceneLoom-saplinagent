// 镜头 concept-6（c12–c14）：工作台越大能同时做的事越多；仓库也有容量；它们都靠 0 和 1 记东西
// 工作台、仓库鼓一下由外壳做（它们跨镜头）；这里只放“都是靠 0 和 1 记东西”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-6', lines: ['c12', 'c13', 'c14'] };

export function build({ scene, k }) {
  const bitsPill = createPill('都是靠 0 和 1 记东西', PALETTE.teal, 0.46);
  // 外壳里“正在做的/想留住的”两个标签挪到了 y = 3.05，会一直留到这里；这条标签相应抬高，免得和它们叠在一起
  bitsPill.position.set(0, 4.05, 0.4);
  scene.add(bitsPill);
  return {
    update(t) {
      setScale(bitsPill, show(t, k.tBits, k.outC, 0.35, 0.28));
    }
  };
}
