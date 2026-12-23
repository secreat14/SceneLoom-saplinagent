// 镜头 question-2（q3–q4）：孩子猜了三次——坐高铁？坐飞机？顺着电线？
// 外壳负责孩子和机器人的动作、提问气泡（q4 时再出现）；这里只放三个猜测气泡。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createBubble } from '../../../assets/index.js';

export const shot = { id: 'question-2', lines: ['q3', 'q4'] };

export function build({ scene, k }) {
  // 旧作三个气泡放在 x = ±1.9：这一集的猜测有 4–5 个字，比第 2 集宽，“坐飞机？”压住了“坐高铁？”的右边和“顺着电线？”的“顺”字；往两边拉开
  const guesses = [['坐高铁？', -2.4, 3.0], ['坐飞机？', 0, 3.5], ['顺着电线？', 2.6, 3.0]].map(([text, x, y]) => {
    const b = createBubble([{ text, size: 1 }], { size: 0.42 });
    b.position.set(x, y, 0.3);
    scene.add(b);
    return b;
  });
  return {
    update(t) {
      guesses.forEach((b, i) => setScale(b, show(t, k.tG[i], k.q4.start - 0.25)));
    }
  };
}
