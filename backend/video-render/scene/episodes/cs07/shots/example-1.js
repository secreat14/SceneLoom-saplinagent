// 镜头 example-1（e1–e3）：看一次训练：左边是猫、右边是狗；一开始分界线歪歪的，一只猫被分到了狗那边
// 外壳负责照片卡、分界线和“这只猫分错了”（它留到 e4 分界线挪完才收，跨 example-2）；这里放“左边是猫，右边是狗”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-1', lines: ['e1', 'e2', 'e3'] };

export function build({ scene, k }) {
  // [文字, 颜色, 出现, 收起]（写法同外壳的 mkPills）
  const pills = [
    ['左边是猫，右边是狗', PALETTE.blue, k.tLeft, k.tSkew]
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
