// 镜头 concept-1（c1）：扫描光再划过一次，SAPLING STORE 与标语“Good apps, built by you.”点亮。
import { show, prog, easeOut } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-1', lines: ['c1'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const title = createBoard({ lines: [{ text: 'SAPLING STORE', color: P.white, size: 1, weight: 900 }], size: 1.05, pad: [0.1, 0.1] });
  const tag = createBoard({ lines: [{ text: 'Good apps, built by you.', color: P.teal, size: 1, weight: 800 }], size: 0.5, pad: [0.1, 0.1] });
  const bar = createBoard({ lines: [], size: 1, fixed: [0.08, 3.4], bg: P.pink, radius: 0.03 });
  title.position.set(0, 2.75, 0.6);
  tag.position.set(0, 1.6, 0.6);
  bar.position.set(0, 2.2, 0.9);
  scene.add(title, tag, bar);
  return {
    update(t) {
      setScale(title, show(t, k.c1.start, k.c2.start - 0.1, 0.4, 0.3));
      setScale(tag, show(t, k.c1.start + 1.3, k.c2.start - 0.1, 0.4, 0.3));
      const p = easeOut(prog(t, k.c1.start - 0.1, 1.0));
      bar.position.x = -6 + 12 * p;
      setScale(bar, p > 0 && p < 1 ? 1 : 0);
    }
  };
}
