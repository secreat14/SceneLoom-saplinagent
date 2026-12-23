// 镜头 concept-2（c3–c4）：在例子里找规律——比如猫的耳朵更尖，狗的鼻子更大
// 这里放“在例子里找规律”标签；“猫：耳朵更尖”“狗：鼻子更大”两个标签留到 c5 才收（跨 concept-3），放在外壳。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-2', lines: ['c3', 'c4'] };

export function build({ scene, k }) {
  // [文字, 颜色, 出现, 收起]（写法同外壳的 mkPills）
  const pills = [
    ['在例子里找规律', PALETTE.teal, k.tFind, k.tCat]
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
