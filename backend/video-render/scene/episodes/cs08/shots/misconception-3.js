// 镜头 misconception-3（m5–m6）：不管对方是谁，重要的事都要核对；它不是全对，你也不能全信
// 规则牌“头像和名字，都可能是假的”跨整个误解段，在外壳；这里放规则牌下面一句一换的标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-3', lines: ['m5', 'm6'] };

export function build({ scene, L }) {
  const pills = [
    ['不管对方是谁，重要的事都要核对', PALETTE.teal, L('m5').start, L('m6').start],
    ['它不是全对，你也不能全信', PALETTE.orange, L('m6').start, L('m7').start]
  ].map(([text, color, a, b]) => {
    // 误解段机位近，主角站在 ±3.9：旧作 0.44 的字号下，“不管对方是谁，重要的事都要核对”（15 个字）两端压到孩子和机器人的头；这个镜头的标签缩到 0.4
    const p = createPill(text, color, 0.4);
    p.position.set(0, 1.85, 0.4);
    scene.add(p);
    return { p, a, b };
  });
  return {
    update(t) {
      pills.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));
    }
  };
}
