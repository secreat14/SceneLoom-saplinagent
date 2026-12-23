// 镜头 concept-1（c1–c3）：一个开关断开/接通 = 0/1；一个开关 2 种，两个开关 4 种
// 这里放一个开关、两位开关和前两个数量标签；八位开关和“256 种”标签从 c4 起（外壳 / concept-2）。
import { prog, easeInOut, show, span } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-1', lines: ['c1', 'c2', 'c3'] };

export function build({ scene, A, k }) {
  const { switch: sw, bitpair } = A;
  sw.group.position.set(0, 0, 0.6);
  bitpair.group.position.set(0, 0, 0.8);
  scene.add(sw.group, bitpair.group);
  const countPills = [
    ['1 个开关 = 2 种', PALETTE.blue, k.tOne1, k.tTwo],
    ['2 个开关 = 4 种', PALETTE.teal, k.tTwo, k.tEight]
  ].map(([text, color, tin, tout]) => {
    const p = createPill(text, color, 0.46);
    p.position.set(0, 3.2, 0.4);
    scene.add(p);
    return { p, tin, tout };
  });
  return {
    update(t) {
      setScale(sw.group, span(t, k.c1.start - 0.2, k.tOne1, 0.3, 0.3));
      const swOn = t < k.tOn ? 0 : t < k.tZero ? 1 : t < k.tOne ? 0 : 1;
      sw.animate(t, { on: easeInOut(prog(t, swOn ? k.tOn : k.tOff, 0.3)) * (t < k.tZero ? 1 : 0) + easeInOut(prog(t, k.tOne, 0.3)) });
      setScale(bitpair.group, span(t, k.tOne1, k.tEight, 0.3, 0.3));
      bitpair.animate(t, { bits: [easeInOut(prog(t, k.tTwo + 0.2, 0.3)), easeInOut(prog(t, k.tTwo + 0.6, 0.3))] });
      countPills.forEach(({ p, tin, tout }) => setScale(p, show(t, tin, tout, 0.35, 0.28)));
    }
  };
}
