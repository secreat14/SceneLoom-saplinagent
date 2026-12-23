// 镜头 misconception-2（m4–m6）：输入进来、按规则处理、再输出——它是在算，不是在想。
// 外壳负责“规则”卡和 1→2→3 步骤；这里放步骤下面的输入/处理/输出小标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-2', lines: ['m4', 'm5', 'm6'] };

export function build({ scene, k }) {
  const STEPS = [['输入', PALETTE.blue], ['处理', PALETTE.orange], ['输出', PALETTE.green]];
  const rulePills = STEPS.map(([text, color], i) => {
    const p = createPill(text, color, 0.3);
    p.position.set(0.2 + (i - 1) * 1.1, 1.2, 0.3);
    scene.add(p);
    return p;
  });
  return {
    update(t) {
      rulePills.forEach((p, i) => setScale(p, show(t, k.tM4[i], k.tS - 0.15, 0.35, 0.28)));
    }
  };
}
