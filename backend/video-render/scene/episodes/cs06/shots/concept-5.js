// 镜头 concept-5（c13–c14）：家里的电脑、手机都是这张网上的一个点；小包到了以后，服务器会回一条“收到了”
// 电脑、路由器、服务器、云在外壳；这里放“网上的一个点”和“回一条收到了”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-5', lines: ['c13', 'c14'] };

export function build({ scene, k }) {
  const pointPill = createPill('电脑、手机都是网上的一个点', PALETTE.teal, 0.42);
  pointPill.position.set(0, 3.4, 0.4);
  const backPill = createPill('服务器会回一条“收到了”', PALETTE.green, 0.42);
  backPill.position.set(0, 3.4, 0.4);
  scene.add(pointPill, backPill);
  return {
    update(t) {
      setScale(pointPill, show(t, k.tPoint, k.tBack, 0.35, 0.28));
      setScale(backPill, show(t, k.tBack, k.outC, 0.35, 0.28));
    }
  };
}
