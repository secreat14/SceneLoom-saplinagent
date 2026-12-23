// 镜头 guess-1（g1–g2）：水压弯了，或者光拐了弯。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createPill } from '../../../assets/index.js';

export const shot = { id: 'guess-1', lines: ['g1', 'g2'] };

export function build({ scene, k }) {
  const press = createPill('水压弯了', PALETTE.orange, 0.55);
  const bend = createPill('光拐了弯', PALETTE.teal, 0.55);
  press.position.set(-1.55, 2.65, 0.1);
  bend.position.set(1.55, 2.65, 0.1);
  scene.add(press, bend);
  return {
    update(t) {
      setScale(press, show(t, k.tPress, k.tX - 0.1));
      setScale(bend, show(t, k.tBendGuess, k.tX - 0.1));
    }
  };
}
