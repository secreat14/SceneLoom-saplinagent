// 镜头 misconception-2（m3–m4）：下载的就是审核过的那一版，上架后不会被换掉；装之前看看应用说明。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createPill, createBubble } from '../../../assets/index.js';

export const shot = { id: 'misconception-2', lines: ['m3', 'm4'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const same = createPill('The exact version we reviewed', P.teal, 0.3);
  const swap = createPill("Can't be swapped", P.blue, 0.3);
  const read = createBubble([{ text: 'Read the app page first', size: 1 }], { size: 0.32, icon: { name: 'check', size: 0.9 }, tail: { side: 'right', at: 0.3 } });
  same.position.set(-0.4, 4.0, 1.0);
  swap.position.set(-2.95, 3.25, 1.6);
  read.position.set(2.65, 3.15, 1.6);
  scene.add(same, swap, read);
  return {
    update(t) {
      setScale(same, show(t, k.m3.start + 0.1, k.tS - 0.1));
      setScale(swap, show(t, k.tSwap, k.tS - 0.1));
      setScale(read, show(t, k.m4.start, k.tS - 0.1));
    }
  };
}
