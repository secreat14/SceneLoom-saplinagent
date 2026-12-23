// 镜头 question-2（q4–q5）：孩子猜了三次——记数字？记文字？记颜色？
// 外壳负责孩子和机器人的动作、提问气泡（q5 时再出现）；这里只放三个猜测气泡。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createBubble } from '../../../assets/index.js';

export const shot = { id: 'question-2', lines: ['q4', 'q5'] };

export function build({ scene, k }) {
  const guesses = [['数字？', -1.75, 3.0], ['文字？', 0, 3.5], ['颜色？', 1.75, 3.0]].map(([text, x, y]) => {
    const b = createBubble([{ text, size: 1 }], { size: 0.42 });
    b.position.set(x, y, 0.3);
    scene.add(b);
    return b;
  });
  return {
    update(t) {
      guesses.forEach((b, i) => setScale(b, show(t, k.tG[i], k.q5.start - 0.25)));
    }
  };
}
