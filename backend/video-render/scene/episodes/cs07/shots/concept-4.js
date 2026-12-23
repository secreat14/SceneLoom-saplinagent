// 镜头 concept-4（c8–c10）：一开始分界线是歪的，常常分错；每错一次挪一点点；例子越多，分界线越准
// 外壳负责照片卡和分界线的挪动，以及“例子越多，分界线越准”标签（它留到 c11，跨 concept-5）；这里放第 4 张照片上方的“分错了”。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-4', lines: ['c8', 'c9', 'c10'] };

export function build({ scene, k, CX }) {
  const wrongC = createPill('分错了', PALETTE.red, 0.36);
  wrongC.position.set(CX(3), 2.1, 0.6);
  scene.add(wrongC);
  return {
    update(t) {
      setScale(wrongC, show(t, k.tWrong, k.tNudge + 1.1, 0.35, 0.28));
    }
  };
}
