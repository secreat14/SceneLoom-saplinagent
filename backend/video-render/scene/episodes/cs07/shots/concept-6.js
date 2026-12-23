// 镜头 concept-6（c13–c15）：例子越少越容易出错，所以例子越多越好；这和人类的学习有一点点像
// 这里放三个依次替换的标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-6', lines: ['c13', 'c14', 'c15'] };

export function build({ scene, k }) {
  // [文字, 颜色, 出现, 收起]，同一位置一句一换（写法同外壳的 mkPills）
  const pills = [
    ['例子太少 → 容易出错', PALETTE.red, k.tFew, k.tMore],
    ['例子越多越好', PALETTE.green, k.tMore, k.tHuman],
    ['和人类的学习有一点像', PALETTE.purple, k.tHuman, k.outC]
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
