// 镜头 example-3（e5–e6）：步骤卡上亮起红色的小虫子；把顺序改回来，茶又泡好了
// 步骤卡变红/换回、茶杯和水壶在外壳（跨镜头）；这里只放小虫子（资产在外壳的 A 里创建，保持创建顺序）。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';

export const shot = { id: 'example-3', lines: ['e5', 'e6'] };

export function build({ scene, A, k }) {
  const { bug } = A;
  bug.group.position.set(0, 2.9, 0.7);
  scene.add(bug.group);
  return {
    update(t) {
      bug.group.position.set(0, 2.9, 0.7);
      setScale(bug.group, show(t, k.tBug, k.tFix + 0.4, 0.3, 0.3));
      bug.animate(t, { on: show(t, k.tBug, k.tFix + 0.4, 0.3, 0.3) });
    }
  };
}
