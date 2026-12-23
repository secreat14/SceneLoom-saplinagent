// 镜头 question-1（q1–q3）：孩子觉得应用不顺手、缺点什么；机器人问“怎么办”。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createBubble } from '../../../assets/index.js';

export const shot = { id: 'question-1', lines: ['q1', 'q2', 'q3'] };

export function build({ scene, k }) {
  const b1 = createBubble([{ text: 'Not quite right…', size: 1 }], { size: 0.36, tail: { side: 'left', at: 0.25 } });
  const b2 = createBubble([{ text: "Something's missing", size: 1 }], { size: 0.36, tail: { side: 'left', at: 0.25 } });
  const b3 = createBubble([{ text: 'What can you do?', size: 1 }], { size: 0.36, tail: { side: 'right', at: 0.25 } });
  b1.position.set(-2.7, 3.55, 1.4);
  b2.position.set(-2.7, 3.55, 1.4);
  b3.position.set(2.6, 3.55, 1.4);
  scene.add(b1, b2, b3);
  return {
    update(t) {
      setScale(b1, show(t, k.q1.start + 0.1, k.q2.start - 0.05));
      setScale(b2, show(t, k.q2.start, k.q3.start - 0.05));
      setScale(b3, show(t, k.q3.start, k.tC - 0.1));
    }
  };
}
