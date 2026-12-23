// 镜头 misconception-4（m10–m11）：改程序时先找到出错的那一步；一步一步检查就不会漏掉
// 这里放“先找到出错的那一步”标签（m10 开头外壳的“一步一步检查”标签刚收掉）。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-4', lines: ['m10', 'm11'] };

export function build({ scene, k }) {
  const findPill = createPill('先找到出错的那一步', PALETTE.orange, 0.46);
  findPill.position.set(0, 1.85, 0.4);
  scene.add(findPill);
  return {
    update(t) {
      setScale(findPill, show(t, k.tFind, k.tS - 0.2, 0.35, 0.28));
    }
  };
}
