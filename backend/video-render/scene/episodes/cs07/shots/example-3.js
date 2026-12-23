// 镜头 example-3（e7–e9）：一次又一次地调整，分界线停在刚刚好的位置；换一张没见过的照片，照样分对
// 外壳负责新照片、“认对了：猫”和两位主角欢呼；这里放三个依次替换的标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-3', lines: ['e7', 'e8', 'e9'] };

export function build({ scene, k }) {
  // [文字, 颜色, 出现, 收起]，同一位置一句一换（写法同外壳的 mkPills）
  const pills = [
    ['一次又一次地调整', PALETTE.orange, k.tAdjust, k.tJust],
    ['分界线停在一个刚刚好的位置', PALETTE.teal, k.tJust, k.tUnseen],
    ['没见过的照片，也分对了', PALETTE.green, k.tUnseen + 1.2, k.outE]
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
