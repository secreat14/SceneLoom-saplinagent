// 镜头 concept-2（c4–c6）：加法规则 0+0、0+1、1+0、1+1 = 10——这就是二进制，逢二进一
// 两位开关和算式牌在外壳（例子段还要用）；这里只放“二进制：逢二进一”标签。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'concept-2', lines: ['c4', 'c5', 'c6'] };

export function build({ scene, k }) {
  const binPill = createPill('二进制：逢二进一', PALETTE.purple, 0.5);
  binPill.position.set(0, 3.9, 0.4); // 抬高一点，别压住下面的算式牌
  scene.add(binPill);
  return {
    update(t) {
      setScale(binPill, show(t, k.tBin, k.c7.start, 0.35, 0.28));
    }
  };
}
