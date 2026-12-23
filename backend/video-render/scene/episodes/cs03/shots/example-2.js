// 镜头 example-2（e5–e7）：计数器从 0 开始一拍加 1，越跳越快；把结果接到第三个开关上，就能算三位数
// 时钟、计数器和两位主角欢呼在外壳；这里只放“10 + 1 = 11”牌子。
import { show } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-2', lines: ['e5', 'e6', 'e7'] };

export function build({ scene, k }) {
  const threeBoard = createBoard({ lines: [{ text: '10 + 1 = 11', size: 1 }], size: 0.62, bg: PALETTE.white, radius: 0.6, pad: [0.6, 0.35] });
  threeBoard.position.set(0, 2.7, 0.4);
  scene.add(threeBoard);
  return {
    update(t) {
      setScale(threeBoard, show(t, k.tThree - 0.2, k.outE, 0.35, 0.28));
    }
  };
}
