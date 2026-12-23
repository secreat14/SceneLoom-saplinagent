// 镜头 concept-5（c11–c12）：这个过程叫训练；训练好以后，拿这组数字去认新的照片
// 外壳负责新照片和“认对了：猫”（例子段 e9 还要再用）；这里放“训练 = 反复调整分界线”“新照片：用这组数字去认”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-5', lines: ['c11', 'c12'] };

export function build({ scene, k }) {
  // [文字, 颜色, 出现, 收起]，同一位置一句一换（写法同外壳的 mkPills）
  const pills = [
    ['训练 = 反复调整分界线', PALETTE.orange, k.tTrain, k.tNew],
    ['新照片：用这组数字去认', PALETTE.blue, k.tNew, k.tFew]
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
