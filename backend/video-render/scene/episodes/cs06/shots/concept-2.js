// 镜头 concept-2（c5–c7）：路由器像路口的指示牌；路不止一条，小包分头走，最后都到了服务器
// 路由器、服务器、小包在外壳；这里只放“路由器 = 路口的指示牌”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-2', lines: ['c5', 'c6', 'c7'] };

export function build({ scene, k }) {
  const routerPill = createPill('路由器 = 路口的指示牌', PALETTE.purple, 0.42);
  routerPill.position.set(0, 3.4, 0.4);
  scene.add(routerPill);
  return {
    update(t) {
      setScale(routerPill, show(t, k.tSign, k.tServer, 0.35, 0.28));
    }
  };
}
