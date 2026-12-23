// 镜头 misconception-1（m1–m2）：“审核过就不会出问题？”——不是，审核看结构和内容。
import { show, pop } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createBubble, createStamp, createPill } from '../../../assets/index.js';

export const shot = { id: 'misconception-1', lines: ['m1', 'm2'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const q = createBubble([{ text: 'Reviewed =', size: 1 }, { text: 'never a problem?', size: 1 }], { size: 0.32, tail: { side: 'left', at: 0.25 } });
  const stamp = createStamp(0.9);
  const honest = createPill('To be honest: no', P.red, 0.32);
  q.position.set(-2.6, 3.5, 1.5);
  stamp.position.set(-0.75, 3.5, 1.7);
  honest.position.set(2.5, 3.35, 1.5);
  scene.add(q, stamp, honest);
  return {
    update(t) {
      setScale(q, show(t, k.m1.start, k.m3.start - 0.1));
      setScale(stamp, Math.min(pop(t, k.tNo, 0.35), show(t, k.tNo, k.m3.start - 0.1)));
      setScale(honest, show(t, k.tNo, k.m3.start - 0.1));
    }
  };
}
