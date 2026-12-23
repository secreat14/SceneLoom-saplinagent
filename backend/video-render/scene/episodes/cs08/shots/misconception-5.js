// 镜头 misconception-5（m9–m11）：真正的老师和家人不会要验证码；不着急，是保护自己的第一步；这三步什么时候都管用
// 规则牌“头像和名字，都可能是假的”跨整个误解段，在外壳；这里放规则牌下面一句一换的标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-5', lines: ['m9', 'm10', 'm11'] };

export function build({ scene, L, k }) {
  const pills = [
    ['真正的老师和家人，不会要验证码', PALETTE.teal, L('m9').start, L('m10').start],
    ['不着急，是保护自己的第一步', PALETTE.green, L('m10').start, L('m11').start],
    ['这三步，什么时候都管用', PALETTE.purple, L('m11').start, k.tS - 0.2]
  ].map(([text, color, a, b]) => {
    // 误解段机位近，主角站在 ±3.9：旧作 0.44 的字号下，“真正的老师和家人，不会要验证码”（15 个字）两端压到孩子和机器人的头；这个镜头的标签缩到 0.4
    const p = createPill(text, color, 0.4);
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
