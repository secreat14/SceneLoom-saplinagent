// 镜头 misconception-2（m3–m5）：它不会累，对就是对、错就是错；它算得准，却不知道 2 + 3 = 5 是什么意思
// 外壳负责规则牌和下面拨动的开关（都留到误解段结束）；这里放“对就是对，错就是错”和“2 + 3 = 5”两块牌子。
// 旧作两块牌子上下叠着一直留到段尾：“2 + 3 = 5”（y = 0.75）压住下面开关的 0/1 数字，m6 的“不是在想，是在拨”也没地方放。
// 这里改成同一位置（规则牌和开关之间）依次替换：m4 对就是对 → m5 2 + 3 = 5 → m6 起换成 misconception-3 的标签。
import { show } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-2', lines: ['m3', 'm4', 'm5'] };

export function build({ scene, k }) {
  const rightBoard = createBoard({ lines: [{ text: '对就是对，错就是错', size: 1 }], size: 0.42, bg: PALETTE.white, radius: 0.6, pad: [0.5, 0.3] });
  rightBoard.position.set(0, 1.75, 0.4);
  const sumBoard = createBoard({ lines: [{ text: '2 + 3 = 5', size: 1 }], size: 0.5, bg: PALETTE.white, radius: 0.6, pad: [0.6, 0.3] });
  sumBoard.position.set(0, 1.75, 0.4);
  scene.add(rightBoard, sumBoard);
  return {
    update(t) {
      setScale(rightBoard, show(t, k.tRight, k.tSum - 0.3, 0.35, 0.28));
      setScale(sumBoard, show(t, k.tSum, k.tNot - 0.3, 0.35, 0.28));
    }
  };
}
