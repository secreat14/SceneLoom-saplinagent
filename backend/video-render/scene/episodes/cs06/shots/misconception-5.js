// 镜头 misconception-5（m10–m11）：这张网，把很多很多电脑连在了一起；有了它，消息才能跑得这么远
// 规则牌在外壳；这里只放“这张网，把很多电脑连在一起”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-5', lines: ['m10', 'm11'] };

export function build({ scene, k }) {
  const webPill = createPill('这张网，把很多电脑连在一起', PALETTE.teal, 0.42);
  webPill.position.set(0, 1.85, 0.4);
  scene.add(webPill);
  return {
    update(t) {
      setScale(webPill, show(t, k.tWeb, k.tS - 0.2, 0.35, 0.28));
    }
  };
}
