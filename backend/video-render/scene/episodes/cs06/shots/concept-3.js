// 镜头 concept-3（c8–c10）：服务器按编号排好、拼成完整的消息；云就是别人管理的服务器机房
// 服务器、云和“云 = 别人的服务器机房”标签（一直留到 c11）在外壳；这里只放“服务器：按编号拼好”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-3', lines: ['c8', 'c9', 'c10'] };

export function build({ scene, k }) {
  const sortPill = createPill('服务器：按编号拼好', PALETTE.orange, 0.42);
  sortPill.position.set(0, 3.4, 0.4);
  scene.add(sortPill);
  return {
    update(t) {
      setScale(sortPill, show(t, k.tSort, k.tCloud, 0.35, 0.28));
    }
  };
}
