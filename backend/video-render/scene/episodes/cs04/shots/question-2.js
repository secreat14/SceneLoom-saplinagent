// 镜头 question-2（q3–q4）：孩子猜了三次——屏幕里？芯片里？电线里？然后“我们找一找”
// 外壳负责孩子和机器人的动作、提问气泡（q4 时再出现）；这里只放三个猜测气泡。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createBubble } from '../../../assets/index.js';

export const shot = { id: 'question-2', lines: ['q3', 'q4'] };

export function build({ scene, k }) {
  const guesses = [['屏幕里？', -1.9, 3.0], ['芯片里？', 0, 3.5], ['电线里？', 1.9, 3.0]].map(([text, x, y]) => {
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
