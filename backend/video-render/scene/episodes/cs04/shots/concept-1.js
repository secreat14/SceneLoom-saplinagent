// 镜头 concept-1（c1–c3）：计算机里有两种记东西的地方；内存像工作台，拿放都很快
// 工作台和“内存 = 工作台”标签一直留到 c6（跨镜头），在外壳；这里只放“快”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-1', lines: ['c1', 'c2', 'c3'] };

export function build({ scene, k }) {
  const fastPill = createPill('快', PALETTE.teal, 0.4);
  fastPill.position.set(-1.3, 2.0, 0.6);
  scene.add(fastPill);
  return {
    update(t) {
      setScale(fastPill, show(t, k.tFast, k.c4.start, 0.35, 0.28));
    }
  };
}
