// 镜头 concept-1（c1–c4）：消息不整条送，先切成很多小包，每个包写着收件地址和编号；小包出发，经过路由器
// 电脑、路由器、小包、“北京”标签都跨镜头，在外壳；这里只放“每个包：地址 + 编号”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-1', lines: ['c1', 'c2', 'c3', 'c4'] };

export function build({ scene, k }) {
  const addrPill = createPill('每个包：地址 + 编号', PALETTE.teal, 0.42);
  addrPill.position.set(0, 3.4, 0.4);
  scene.add(addrPill);
  return {
    update(t) {
      setScale(addrPill, show(t, k.tAddr, k.tRouter, 0.35, 0.28));
    }
  };
}
