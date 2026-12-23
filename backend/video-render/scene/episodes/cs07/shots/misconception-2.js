// 镜头 misconception-2（m3–m5）：没见过的照片也可能认错，它自己不知道，所以重要的地方要人来检查
// 外壳负责规则牌（从 m2 留到 m9）；这里放规则牌下方三个依次替换的标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-2', lines: ['m3', 'm4', 'm5'] };

export function build({ scene, L, k }) {
  // [文字, 颜色, 出现, 收起]，同一位置一句一换（写法同外壳的 mkPills）
  const pills = [
    ['没见过的照片，也可能认错', PALETTE.orange, L('m3').start, L('m4').start],
    ['它不知道自己认错了', PALETTE.red, L('m4').start, L('m5').start],
    ['重要的地方，要人来检查', PALETTE.teal, L('m5').start, L('m6').start]
  ].map(([text, color, a, b]) => {
    const p = createPill(text, color, 0.44);
    p.position.set(0, 1.85, 0.4);
    scene.add(p);
    return { p, a, b };
  });
  return {
    update(t) {
      pills.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));
    }
  };
}
