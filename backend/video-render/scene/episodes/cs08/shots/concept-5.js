// 镜头 concept-5（c11–c13）：三把锁和三步能挡住大部分骗术；三把锁一起用；陌生人发来的链接先不要点
// 三把锁和三步标签在外壳（三把锁在 c12 时依次鼓一下也在外壳）；这里放右边的盾牌（外壳创建，经 ctx.A 传入，保持创建顺序）和三句说明标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-5', lines: ['c11', 'c12', 'c13'] };

export function build({ scene, A, k }) {
  const { shield } = A;
  // 外壳把手机从 1.2 挪到 2.1（给锁下的标签让位），盾牌相应从 3.8 右移到 4.0，免得和手机贴在一起（离机器人仍有空隙）
  shield.group.position.set(4.0, 0, 0.5);
  scene.add(shield.group);
  const pills = [
    ['三把锁和三步，能挡住大部分的骗术', PALETTE.green, k.tShield, k.tAll],
    ['三把锁一起用，账号就安全多了', PALETTE.teal, k.tAll, k.tStranger],
    ['陌生的人发来的链接，先不要点', PALETTE.red, k.tStranger, k.outC]
  ].map(([text, color, a, b]) => {
    const p = createPill(text, color, 0.44);
    p.position.set(0, 2.7, 0.4);
    scene.add(p);
    return { p, a, b };
  });
  return {
    update(t) {
      setScale(shield.group, show(t, k.tShield, k.outC));
      shield.animate(t, { on: show(t, k.tShield + 0.45, k.outC, 0.4, 0.28) });
      pills.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));
    }
  };
}
