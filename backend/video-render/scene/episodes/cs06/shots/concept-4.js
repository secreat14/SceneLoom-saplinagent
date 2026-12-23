// 镜头 concept-4（c11–c12）：发消息其实是：切包、写地址、选路、拼回来；小包不大，路上不容易堵
// 电脑、路由器、服务器、云和“包小，路上不容易堵”标签（留到 c13）在外壳；这里只放四个步骤标签。
import { show, bump } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-4', lines: ['c11', 'c12'] };

export function build({ scene, k }) {
  const fourPills = [['切包', PALETTE.blue], ['写地址', PALETTE.teal], ['选路', PALETTE.purple], ['拼回来', PALETTE.orange]].map(([text, color], i) => {
    const p = createPill(text, color, 0.44);
    p.position.set((i - 1.5) * 2.5, 3.4, 0.4);
    scene.add(p);
    return p;
  });
  return {
    update(t) {
      fourPills.forEach((p, i) => setScale(p, show(t, k.tFour[i], k.tSmall, 0.35, 0.28) * (1 + 0.18 * bump(t, k.tFour[i] + 0.2, 0.5))));
    }
  };
}
