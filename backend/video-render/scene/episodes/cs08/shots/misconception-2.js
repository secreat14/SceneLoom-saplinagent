// 镜头 misconception-2（m3–m4）：你以为人工智能说的都是对的？其实它会答错，而且说得很像真的
// 规则牌“头像和名字，都可能是假的”跨整个误解段，在外壳；这里放规则牌下面一句一换的标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-2', lines: ['m3', 'm4'] };

export function build({ scene, L }) {
  const pills = [
    ['人工智能说的都是对的？', PALETTE.purple, L('m3').start, L('m4').start],
    ['它会答错，而且说得很像真的', PALETTE.red, L('m4').start, L('m5').start]
  ].map(([text, color, a, b]) => {
    const p = createPill(text, color, 0.44);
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
