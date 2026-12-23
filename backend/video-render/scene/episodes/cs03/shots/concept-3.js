// 镜头 concept-3（c7–c8）：除了加一加，还有比一比、选一选
// 外壳负责芯片和孩子指点的动作；这里放“加一加”“比一比”“选一选”三个标签，讲到哪个哪个跳一下。
import { show, bump } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-3', lines: ['c7', 'c8'] };

export function build({ scene, L, k }) {
  const opPills = [['加一加', PALETTE.blue], ['比一比', PALETTE.orange], ['选一选', PALETTE.green]].map(([text, color], i) => {
    const p = createPill(text, color, 0.5);
    p.position.set((i - 1) * 2.6, 3.3, 0.4);
    scene.add(p);
    return p;
  });
  const tCmp = L.at('c8', '比一比'), tSel = L.at('c8', '选一选');
  return {
    update(t) {
      opPills.forEach((p, i) => setScale(p, show(t, k.tOps[i], k.c9.start, 0.35, 0.28) * (1 + 0.22 * bump(t, k.tOps[i] + 0.2, 0.5) + (i === 1 ? 0.18 * bump(t, tCmp, 0.5) : i === 2 ? 0.18 * bump(t, tSel, 0.5) : 0))));
    }
  };
}
