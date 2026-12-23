// 镜头 misconception-3（m6–m9）：它不是懂了，是练出来的；不知道何时会错，要人来把关、来判断
// 外壳负责规则牌和机器人的动作；这里放规则牌下方四个依次替换的标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-3', lines: ['m6', 'm7', 'm8', 'm9'] };

export function build({ scene, L, k }) {
  // [文字, 颜色, 出现, 收起]，同一位置一句一换（写法同外壳的 mkPills）
  const pills = [
    ['不是懂了，是练出来的', PALETTE.purple, L('m6').start, L('m7').start],
    ['它不知道何时会错，要人来把关', PALETTE.blue, L('m7').start, L('m8').start],
    ['人也会认错，所以互相提醒', PALETTE.orange, L('m8').start, L('m9').start],
    ['训练得好不好，要靠人来判断', PALETTE.green, L('m9').start, k.tS - 0.2]
  ].map(([text, color, a, b]) => {
    const p = createPill(text, color, 0.44);
    p.position.set(0, 1.85, 0.4);
    scene.add(p);
    return { p, a, b };
  });
  return {
    update(t) {
      pills.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));
    }
  };
}
