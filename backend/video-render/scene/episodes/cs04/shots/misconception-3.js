// 镜头 misconception-3（m6–m9）：它不是记不住，是要分地方放；关机前存一下是好习惯
// 规则牌在外壳；这里放“不是记不住，是分地方放”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-3', lines: ['m6', 'm7', 'm8', 'm9'] };

export function build({ scene, k }) {
  const notPill = createPill('不是记不住，是分地方放', PALETTE.teal, 0.46);
  // 旧作放在 y = 3.3，和规则牌同一位置、被规则牌挡住，成片里从没出现过；放到规则牌下方（m4、m5 两个标签的位置，它们此时已收起）
  notPill.position.set(0, 1.9, 0.4);
  scene.add(notPill);
  return {
    update(t) {
      setScale(notPill, show(t, k.tNotPill, k.tS - 0.2, 0.35, 0.28));
    }
  };
}
