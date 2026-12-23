// 镜头 misconception-3（m7–m9）：它不会偷懒，也不会跳步；程序对不对，要一步一步检查；检查的人是程序员
// 规则牌（m7 开头轻轻一跳）在外壳；“一步一步检查”标签从 m8 留到 m10（跨到 misconception-4），也放外壳。
// 这里只放“不偷懒，不跳步”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-3', lines: ['m7', 'm8', 'm9'] };

export function build({ scene, k }) {
  const noSkipPill = createPill('不偷懒，不跳步', PALETTE.teal, 0.46);
  noSkipPill.position.set(0, 1.85, 0.4);
  scene.add(noSkipPill);
  return {
    update(t) {
      setScale(noSkipPill, show(t, k.tNoSkip, k.tCheck, 0.35, 0.28));
    }
  };
}
