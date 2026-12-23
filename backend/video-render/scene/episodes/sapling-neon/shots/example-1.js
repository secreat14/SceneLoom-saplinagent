// 镜头 example-1（e1–e2）：推近屏幕；终端一条命令安装，文件逐个检查。屏幕内容由外壳绘制，这里只放屏幕上方的标签。
import { show } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-1', lines: ['e1', 'e2'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const one = createBoard({ lines: [{ text: 'ONE COMMAND', color: P.bgBottom, size: 1, weight: 900 }], size: 0.22, bg: P.teal, radius: 1.2, pad: [0.7, 0.35] });
  const chk = createBoard({ lines: [{ text: 'EVERY FILE CHECKED', color: P.bgBottom, size: 1, weight: 900 }], size: 0.22, bg: P.green, radius: 1.2, pad: [0.7, 0.35] });
  one.position.set(0, 3.75, 0.9);
  chk.position.set(0, 3.75, 0.9);
  scene.add(one, chk);
  return {
    update(t) {
      setScale(one, show(t, k.e1.start, k.e2.start - 0.05));
      setScale(chk, show(t, k.e2.start, k.e3.start - 0.15));
    }
  };
}
