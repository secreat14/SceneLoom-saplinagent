// 镜头 concept-3（c5–c7）：规律记成一组数字，里面有一条分界线，一边算猫、另一边算狗
// 外壳负责照片卡和分界线（分界线一直用到例子段）；这里放“规律 = 一组数字”“左边算猫，右边算狗”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-3', lines: ['c5', 'c6', 'c7'] };

export function build({ scene, k }) {
  // [文字, 颜色, 出现, 收起]，同一位置一句一换（写法同外壳的 mkPills）
  const pills = [
    ['规律 = 一组数字：0.9  0.2  -0.4', PALETTE.purple, k.tNum, k.tDiv],
    ['左边算猫，右边算狗', PALETTE.blue, k.tSide, k.tWrong]
  ].map(([text, color, a, b]) => {
    const p = createPill(text, color, 0.44);
    p.position.set(0, 3.5, 0.4);
    scene.add(p);
    return { p, a, b };
  });
  return {
    update(t) {
      pills.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));
    }
  };
}
