// 镜头 misconception-2（m3–m5）：不是记性差；也不是全放仓库——那样太慢；重要的东西要记得保存
// 规则牌在外壳（从 m2 留到误解段结束）；这里放“全放仓库：太慢”“重要的东西，记得保存”两个标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-2', lines: ['m3', 'm4', 'm5'] };

export function build({ scene, k }) {
  const slowPill2 = createPill('全放仓库：太慢', PALETTE.purple, 0.44);
  slowPill2.position.set(0, 1.9, 0.4);
  const saveTip = createPill('重要的东西，记得保存', PALETTE.green, 0.46);
  saveTip.position.set(0, 1.9, 0.4);
  scene.add(slowPill2, saveTip);
  return {
    update(t) {
      setScale(slowPill2, show(t, k.tSlowPill, k.tSaveTip, 0.35, 0.28));
      setScale(saveTip, show(t, k.tSaveTip, k.tNotPill, 0.35, 0.28));
    }
  };
}
