// 镜头 example-4（e7–e8）：所以写完一段就要存一次；存过的在仓库，没存过的只在工作台
// 工作台和书包在外壳；这里放“写完一段，存一次”和“存过的在仓库，没存过的在工作台”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-4', lines: ['e7', 'e8'] };

export function build({ scene, k }) {
  const savePill = createPill('写完一段，存一次', PALETTE.green, 0.46);
  savePill.position.set(0, 3.3, 0.4);
  const splitPill = createPill('存过的在仓库，没存过的在工作台', PALETTE.teal, 0.4);
  splitPill.position.set(0, 3.3, 0.4);
  scene.add(savePill, splitPill);
  return {
    update(t) {
      setScale(savePill, show(t, k.tSavePill, k.tSplit, 0.35, 0.28));
      setScale(splitPill, show(t, k.tSplit, k.outE, 0.35, 0.28));
    }
  };
}
