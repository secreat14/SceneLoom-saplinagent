// 镜头 example-4（e7–e8）：每做完一步标成绿色；四步都做完，一杯茶就泡好了
// 步骤卡依次变绿在外壳；这里放“四步做完，茶泡好了”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-4', lines: ['e7', 'e8'] };

export function build({ scene, k }) {
  const donePill = createPill('四步做完，茶泡好了', PALETTE.green, 0.46);
  // 旧作放在 (0, 4.2)：例子机位更近，标签贴着画面顶边，左端压住 HUD 的“总结”标签；稍往下、往右挪开
  donePill.position.set(0.6, 4.0, 0.4);
  scene.add(donePill);
  return {
    update(t) {
      setScale(donePill, show(t, k.tAllDone, k.outE, 0.35, 0.28));
    }
  };
}
