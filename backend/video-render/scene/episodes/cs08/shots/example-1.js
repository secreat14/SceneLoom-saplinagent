// 镜头 example-1（e1–e4）：有人自称老师要验证码——停一下、想一想、核对一下，三步走一遍
// 外壳负责手机（变警告色）和两位主角（核对完高兴）；这里放红框消息、手机旁的锁（外壳创建，经 ctx.A 传入，保持创建顺序）、三步标签和每一步的说明。
import { show } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-1', lines: ['e1', 'e2', 'e3', 'e4'] };

export function build({ scene, A, L, k }) {
  const { eLock } = A;
  eLock.group.position.set(1.7, 0, 0.8);
  scene.add(eLock.group);
  const msg = createBoard({ lines: [{ text: '“我是老师，把验证码发给我”', size: 1 }], size: 0.42, bg: PALETTE.white, radius: 0.7, pad: [0.7, 0.5], border: PALETTE.red, borderWidth: 0.08 });
  msg.position.set(0, 3.55, 0.4);
  scene.add(msg);
  const mk = (list, y) => list.map(([text, color, a, b, x = 0]) => {
    const p = createPill(text, color, 0.44);
    p.position.set(x, y, 0.4);
    scene.add(p);
    return { p, a, b };
  });
  const chips = mk([
    ['停一下', PALETTE.blue, k.tE2, k.tE5, -2.4],
    ['想一想', PALETTE.orange, k.tE3, k.tE5, 0],
    ['核对一下', PALETTE.teal, k.tE4, k.tE5, 2.4]
  ], 3.55);
  const detail = mk([
    ['验证码是第二把锁，不能给别人', PALETTE.red, L.at('e2', '第二把锁'), k.tE3],
    ['真正的老师，不会这样要验证码', PALETTE.purple, k.tE3 + 0.5, k.tE4],
    ['去问一问爸爸妈妈，或者直接找老师', PALETTE.teal, k.tE4 + 0.5, k.tE5]
  ], 2.6);
  return {
    update(t) {
      setScale(msg, show(t, k.e1.start + 0.3, k.tE2 - 0.1, 0.4, 0.28));
      setScale(eLock.group, show(t, k.tE2, k.tE5 - 0.1));
      eLock.animate(t, { open: 0 });
      chips.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));
      detail.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));
    }
  };
}
