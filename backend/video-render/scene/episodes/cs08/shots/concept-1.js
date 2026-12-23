// 镜头 concept-1（c1–c2）：第一把锁，是密码；密码只有你自己知道
// 三把锁、锁下的名字标签都留到 c7（跨镜头），在外壳；这里只放顶部标签“密码只有你自己知道，不要告诉别人”。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-1', lines: ['c1', 'c2'] };

export function build({ scene, k }) {
  const pill = createPill('密码只有你自己知道，不要告诉别人', PALETTE.teal, 0.44);
  pill.position.set(0, 3.6, 0.4);
  scene.add(pill);
  return {
    update(t) {
      setScale(pill, show(t, k.tOnly, k.tL2, 0.35, 0.28));
    }
  };
}
