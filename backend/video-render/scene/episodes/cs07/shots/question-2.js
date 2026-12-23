// 镜头 question-2（q3–q4）：孩子猜了三次——全靠记住？靠运气猜？靠别的办法？
// 外壳负责孩子和机器人的动作、提问气泡（q4 时再出现）；这里只放三个猜测气泡。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createBubble } from '../../../assets/index.js';

export const shot = { id: 'question-2', lines: ['q3', 'q4'] };

export function build({ scene, k }) {
  // 旧作三个气泡在 x = ±1.9、字号 0.42，五六个字的气泡互相压住，中间和右边气泡的“靠”字被挡；这里缩小一点、往两边拉开
  const guesses = [['全靠记住？', -2.6, 3.0], ['靠运气猜？', 0, 3.55], ['靠别的办法？', 2.75, 3.0]].map(([text, x, y]) => {
    const b = createBubble([{ text, size: 1 }], { size: 0.38 });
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
