// 镜头 question-2（q3–q4）：屏幕对面的人，一定是好人吗？我们学三把锁
// 外壳负责两位主角和手机；这里放第三个提问气泡和“三把锁”时依次弹出的三把锁。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { makeAssets, createBubble } from '../../../assets/index.js';

export const shot = { id: 'question-2', lines: ['q3', 'q4'] };

export function build({ scene, L, k }) {
  const bub = createBubble([{ text: '屏幕对面的人，一定是好人吗？', size: 1 }], { size: 0.44, tail: null });
  bub.position.set(0, 3.4, 0.3);
  scene.add(bub);
  const qLocks = [0, 1, 2].map((i) => {
    const lk = makeAssets(['padlock']).padlock;
    lk.group.position.set((i - 1) * 1.6, 0, 0.5);
    scene.add(lk.group);
    return lk;
  });
  const tQL = L.at('q4', '三把锁');
  return {
    update(t) {
      setScale(bub, show(t, k.q3.start + 0.1, k.q4.start - 0.2));
      qLocks.forEach((lk, i) => {
        setScale(lk.group, show(t, tQL + i * 0.18, k.tC - 0.35));
        lk.animate(t, { open: 0 });
      });
    }
  };
}
