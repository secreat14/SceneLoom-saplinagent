// 镜头 misconception-4（m7–m9）：网速慢先别着急：它不是坏了，是在等落后的那个包，等一等就到
// 规则牌在外壳；这里只放“网速慢，先别着急”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-4', lines: ['m7', 'm8', 'm9'] };

export function build({ scene, k }) {
  const waitPill = createPill('网速慢，先别着急', PALETTE.blue, 0.44);
  waitPill.position.set(0, 1.85, 0.4);
  scene.add(waitPill);
  return {
    update(t) {
      setScale(waitPill, show(t, k.tWait, k.tWeb, 0.35, 0.28));
    }
  };
}
