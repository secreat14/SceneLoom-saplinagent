// 镜头 question-1（q1–q2）：筷子像断了，拿出来却是直的。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createPill } from '../../../assets/index.js';

export const shot = { id: 'question-1', lines: ['q1', 'q2'] };

export function build({ scene, k }) {
  const broken = createPill('像断了', PALETTE.red, 0.52);
  const straight = createPill('其实是直的', PALETTE.green, 0.52);
  broken.position.set(-0.15, 2.55, 0.45);
  straight.position.set(-0.15, 2.55, 0.45);
  scene.add(broken, straight);
  return {
    update(t) {
      setScale(broken, show(t, k.tSnap, k.q2.start - 0.05));
      setScale(straight, show(t, k.tStraight, k.tG - 0.12));
    }
  };
}
