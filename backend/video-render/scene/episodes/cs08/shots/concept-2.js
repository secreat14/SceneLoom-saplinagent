// 镜头 concept-2（c3–c4）：第二把锁，是验证码；验证码是发给手机的临时密码，别人要走了就能登进你的账号
// 三把锁、名字标签、手机都跨镜头，在外壳；这里放顶部红色提醒标签“别人拿走验证码，就能登进你的账号”。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-2', lines: ['c3', 'c4'] };

export function build({ scene, k }) {
  const pill = createPill('别人拿走验证码，就能登进你的账号', PALETTE.red, 0.44);
  pill.position.set(0, 3.6, 0.4);
  scene.add(pill);
  return {
    update(t) {
      // 旧作这个标签一直留到 c7“停一下”，c5–c6 讲“不乱点链接、陌生的二维码”时顶上还写着验证码；
      // 改成和第一把锁的标签一样，下一把锁（c5 开头）出现时收起
      setScale(pill, show(t, k.tWarn, k.tL3, 0.35, 0.28));
    }
  };
}
