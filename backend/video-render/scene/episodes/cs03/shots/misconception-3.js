// 镜头 misconception-3（m6–m8）：它不是在想，它是在拨；算得再快也只是把规则用得更熟
// 规则牌和开关在外壳（从前面镜头留下来）；这里只放“不是在想，是在拨”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-3', lines: ['m6', 'm7', 'm8'] };

export function build({ scene, k }) {
  const notPill = createPill('不是在想，是在拨', PALETTE.teal, 0.5);
  // 旧作放在 y = 3.3，和规则牌同一位置，被规则牌整块挡住，成片里从没出现过；
  // 这里放到规则牌下方，接替 misconception-2 的“2 + 3 = 5”牌子
  notPill.position.set(0, 1.75, 0.4);
  scene.add(notPill);
  return {
    update(t) {
      setScale(notPill, show(t, k.tNot, k.tS - 0.2, 0.35, 0.28));
    }
  };
}
