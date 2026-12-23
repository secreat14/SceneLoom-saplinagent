// 镜头 example-2（e3–e4）：Concert；孩子请 AI 栏把特效改成蓝紫色、快一倍。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createPill, createBubble } from '../../../assets/index.js';

export const shot = { id: 'example-2', lines: ['e3', 'e4'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const name = createPill('Concert · macOS', P.ink, 0.34);
  const ask = createBubble([{ text: 'Blue & violet,', size: 1 }, { text: 'twice as fast!', size: 1 }], { size: 0.32, tail: { side: 'left', at: 0.25 } });
  name.position.set(1.4, 3.8, 1.0);
  ask.position.set(-2.7, 3.45, 1.6);
  scene.add(name, ask);
  return {
    update(t) {
      setScale(name, show(t, k.e3.start + 0.2, k.tM - 0.1));
      setScale(ask, show(t, k.e4.start, k.tM - 0.1));
    }
  };
}
