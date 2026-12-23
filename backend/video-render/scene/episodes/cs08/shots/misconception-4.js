// 镜头 misconception-4（m7–m8）：骗子会装作很着急的样子；越催你，你越要停一下
// 规则牌“头像和名字，都可能是假的”跨整个误解段，在外壳；这里放规则牌下面一句一换的标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-4', lines: ['m7', 'm8'] };

export function build({ scene, L }) {
  const pills = [
    ['骗子会装作很着急的样子', PALETTE.red, L('m7').start, L('m8').start],
    ['越催你，你越要停一下', PALETTE.blue, L('m8').start, L('m9').start]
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
