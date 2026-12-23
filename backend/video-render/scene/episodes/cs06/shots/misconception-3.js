// 镜头 misconception-3（m5–m6）：云也不是飘在天上的云朵；它不是一条线，是一张网
// 规则牌和“不是一条线，是一张网”标签（留到 m7）在外壳；这里只放“云不在天上，在机房里”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-3', lines: ['m5', 'm6'] };

export function build({ scene, k }) {
  const cloudM = createPill('云不在天上，在机房里', PALETTE.teal, 0.44);
  cloudM.position.set(0, 1.85, 0.4);
  scene.add(cloudM);
  return {
    update(t) {
      setScale(cloudM, show(t, k.tCloudM, k.tNet, 0.35, 0.28));
    }
  };
}
