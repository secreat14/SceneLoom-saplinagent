// 镜头 example-2（e5–e8）：你问人工智能 1 加 1 等于几，它说等于 3——它答错了，重要的答案要再核对
// 这里放“你问 / 它答”两块牌子和四个说明标签。
import { show } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { createPill, createBubble } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-2', lines: ['e5', 'e6', 'e7', 'e8'] };

export function build({ scene, k }) {
  const ask = createBubble([{ text: '你问：1 + 1 = ？', size: 1 }], { size: 0.44 });
  ask.position.set(-2.0, 3.5, 0.4);
  const ans = createBoard({ lines: [{ text: '它答：1 + 1 = 3', size: 1 }], size: 0.44, bg: PALETTE.white, radius: 0.7, pad: [0.7, 0.5], border: PALETTE.red, borderWidth: 0.08 });
  ans.position.set(2.0, 3.5, 0.4);
  scene.add(ask, ans);
  // 旧作第二句（20 个字）也用 0.44 放在 1.8：标签宽约 9.6，左右两端压住两位主角的头，上沿还压住“它答错了”。
  // 现在这句缩到 0.36、下移到 1.6，宽约 7.9，和主角、上面的标签都隔开
  const pills = [
    ['它答错了', PALETTE.red, k.tE6, k.tE7, 2.5],
    ['重要的答案，要再找一本书，或者问一位大人', PALETTE.teal, k.tE6 + 0.8, k.tE7, 1.6, 0.36],
    ['问过大人以后，再决定要不要点开', PALETTE.blue, k.tE7, k.tE8, 2.2],
    ['人工智能说的话，要再核对一遍', PALETTE.purple, k.tE8, k.outE, 2.2]
  ].map(([text, color, a, b, y, size = 0.44]) => {
    const p = createPill(text, color, size);
    p.position.set(0, y, 0.4);
    scene.add(p);
    return { p, a, b };
  });
  return {
    update(t) {
      setScale(ask, show(t, k.tE5, k.outE, 0.4, 0.28));
      setScale(ans, show(t, k.tAns, k.outE, 0.4, 0.28));
      pills.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));
    }
  };
}
