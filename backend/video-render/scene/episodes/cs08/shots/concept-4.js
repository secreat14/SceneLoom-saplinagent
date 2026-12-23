// 镜头 concept-4（c7–c10）：记住三步——停一下、想一想、核对一下，每一步各说一句
// “停一下/想一想/核对一下”三个标签一直留到概念段结束（跨 concept-4 和 concept-5），在外壳；这里放三步各自的说明标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-4', lines: ['c7', 'c8', 'c9', 'c10'] };

export function build({ scene, k }) {
  const pills = [
    ['先别急着按确定', PALETTE.blue, k.tD[0], k.tD[1]],
    ['这件事有没有不对劲', PALETTE.orange, k.tD[1], k.tD[2]],
    ['找爸爸妈妈，或者找老师问一问', PALETTE.teal, k.tD[2], k.tShield]
  ].map(([text, color, a, b]) => {
    const p = createPill(text, color, 0.44);
    p.position.set(0, 2.7, 0.4);
    scene.add(p);
    return { p, a, b };
  });
  return {
    update(t) {
      pills.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));
    }
  };
}
