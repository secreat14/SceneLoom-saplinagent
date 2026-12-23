// 镜头 example-2（e4–e6）：发现错误，把分界线往右挪；又看了几百张照片，挪了又挪；猫在一边、狗在另一边
// 外壳负责照片卡（几百张照片时一起鼓一下）和分界线的挪动；这里放三个依次替换的标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-2', lines: ['e4', 'e5', 'e6'] };

export function build({ scene, k }) {
  // [文字, 颜色, 出现, 收起]，同一位置一句一换（写法同外壳的 mkPills）
  const pills = [
    ['把分界线往右挪一点', PALETTE.purple, k.tFix, k.tMore2],
    ['又看了几百张照片', PALETTE.teal, k.tMore2, k.tClear],
    ['猫在一边，狗在另一边', PALETTE.green, k.tClear, k.tAdjust]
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
