// 镜头 example-1（e1–e3）：按下一个键，屏幕上出现一个字——先快放一遍（e1），再慢放（e2–e3）。
// 外壳负责键盘、芯片、屏幕和芯片到屏幕的光点；这里放手、按键弹出的“字”、键盘到芯片的光点。
import { prog, easeOut, easeInOut, show, span } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { createDot } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-1', lines: ['e1', 'e2', 'e3'] };

export function build({ scene, A, k }) {
  const { hand } = A;
  const keyTop = [-3.0, 0.3, 0.82];
  const dot1 = createDot([keyTop, [-2.5, 0.36, 0.7], [-1.85, 0.16, 0.55], [-1.4, 0.34, 0.3], [-0.74, 0.98, 0]]);
  const keyPop = createBoard({ lines: [{ text: '字', color: PALETTE.white, size: 1 }], size: 0.42, bg: PALETTE.orange, radius: 0.5, pad: [0.4, 0.3] });
  scene.add(hand.group, dot1.mesh, keyPop);
  return {
    update(t) {
      const fast = t < k.tReplay;
      const pT = fast ? k.tPress : k.tPress2;
      const handOn = fast ? span(t, k.tPress - 0.75, k.tPress + 1.15, 0.35, 0.3) : span(t, k.tPress2 - 0.75, k.tPress2 + 1.6, 0.35, 0.3);
      const handDown = easeInOut(prog(t, pT - 0.3, 0.3));
      const handUp = easeInOut(prog(t, pT + 0.32, 0.4));
      hand.group.position.set(keyTop[0], keyTop[1] + (1 - handDown) * 1.1 + handUp * 1.3, keyTop[2]);
      hand.group.rotation.z = 0.5;
      setScale(hand.group, handOn);
      keyPop.position.set(keyTop[0], keyTop[1] + 0.8 + 0.5 * easeOut(prog(t, pT, 0.8)), keyTop[2] + 0.2);
      setScale(keyPop, show(t, pT, pT + 1.5, 0.3, 0.3));
      if (fast) dot1.update(t, k.tPress + 0.08, k.tChip);
      else dot1.update(t, k.tMsg, k.tChip2 + 0.2);
    }
  };
}
