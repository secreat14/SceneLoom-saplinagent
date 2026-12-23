// 镜头 question-1（q1–q2）：有人要我的验证码，能给吗？计算机和人工智能，会不会骗我们？
// 外壳负责两位主角和手机（手机在概念段、例子段还要用）；这里放前两个提问气泡。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createBubble } from '../../../assets/index.js';

export const shot = { id: 'question-1', lines: ['q1', 'q2'] };

export function build({ scene, k }) {
  const bubbles = [
    ['有人要我的验证码，能给吗？', k.q1.start - 0.15, k.q2.start - 0.1, -0.9],
    ['计算机和人工智能，会不会骗我们？', k.q2.start + 0.1, k.q3.start - 0.1, 0]
  ].map(([text, a, b, x]) => {
    const bub = createBubble([{ text, size: 1 }], { size: 0.44, tail: x < 0 ? { side: 'left', at: 0.14 } : null });
    bub.position.set(x, 3.4, 0.3);
    scene.add(bub);
    return { bub, a, b };
  });
  return {
    update(t) {
      bubbles.forEach(({ bub, a, b }) => setScale(bub, show(t, a, b)));
    }
  };
}
