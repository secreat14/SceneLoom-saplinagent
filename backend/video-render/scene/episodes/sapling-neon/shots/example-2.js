// 镜头 example-2（e3）：屏幕上是 Concert，AI 栏收到“蓝紫色、快一倍”，特效随即变化（外壳绘制屏幕）。
import { show } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-2', lines: ['e3'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const name = createBoard({ lines: [{ text: 'CONCERT · macOS', color: P.white, size: 1, weight: 900 }], size: 0.22, bg: P.purple, radius: 1.2, pad: [0.7, 0.35] });
  name.position.set(0, 3.75, 0.9);
  scene.add(name);
  return {
    update(t) {
      setScale(name, show(t, k.e3.start, k.tM - 0.2));
    }
  };
}
