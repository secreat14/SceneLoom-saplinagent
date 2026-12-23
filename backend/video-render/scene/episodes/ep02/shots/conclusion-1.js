// 镜头 conclusion-1（c1–c2）：筷子没断，这是光的折射。
import { show } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createPill } from '../../../assets/index.js';

export const shot = { id: 'conclusion-1', lines: ['c1', 'c2'] };

export function build({ scene, k }) {
  const stamp = createBoard({
    lines: [{ text: '折射', color: PALETTE.white, size: 1.15 }],
    size: 0.72,
    bg: PALETTE.orange,
    radius: 0.28,
    pad: [0.7, 0.48],
    border: PALETTE.red,
    borderWidth: 0.1
  });
  const card = createPill('方向变了', PALETTE.teal, 0.5);
  stamp.position.set(k.cupAt[0], 2.45, 0.55);
  card.position.set(1.65, 2.15, 0.3);
  scene.add(stamp, card);
  return {
    update(t) {
      setScale(stamp, show(t, k.tName, k.END + 1));
      setScale(card, show(t, k.tCross, k.END + 1));
    }
  };
}
