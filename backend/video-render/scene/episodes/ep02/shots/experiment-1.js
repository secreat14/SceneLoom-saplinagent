// 镜头 experiment-1（t1–t2）：小手把筷子插入清水，水面处看起来折了一下。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createPill } from '../../../assets/index.js';

export const shot = { id: 'experiment-1', lines: ['t1', 't2'] };

export function build({ scene, k }) {
  const tag = createPill('清水', PALETTE.blue, 0.46);
  tag.position.set(k.cupAt[0], k.surfaceY + 1.15, k.cupAt[2]);
  scene.add(tag);
  return {
    update(t) {
      setScale(tag, show(t, k.tX, k.tP - 0.1));
    }
  };
}
