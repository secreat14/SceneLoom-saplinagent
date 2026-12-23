// 镜头 misconception-2（m3）：诚实提示卡——审核查不出所有问题，装之前先看看应用说明。
import { show } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-2', lines: ['m3'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const card = createBoard({
    lines: [{ text: "Review can't catch everything.", color: P.white, size: 1, weight: 800 }, { text: 'Read the app page before you install.', color: P.pink, size: 1, weight: 800, gap: 0.3 }],
    size: 0.36, bg: P.screen, bgOpacity: 0.9, border: P.pink, borderWidth: 0.1, radius: 0.5, pad: [1.0, 0.8]
  });
  card.position.set(0, 2.3, 0.6);
  scene.add(card);
  return {
    update(t) {
      setScale(card, show(t, k.m3.start, k.tS - 0.15, 0.45, 0.3));
    }
  };
}
