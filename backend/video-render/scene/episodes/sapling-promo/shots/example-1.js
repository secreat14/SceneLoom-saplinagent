// 镜头 example-1（e1–e2）：复制一条命令，装在自己的电脑上，装之前检查每个文件。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createPill } from '../../../assets/index.js';

export const shot = { id: 'example-1', lines: ['e1', 'e2'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const one = createPill('One command', P.orange, 0.34);
  const own = createPill('On your own computer', P.teal, 0.3);
  const chk = createPill('Every file checked', P.green, 0.3);
  one.position.set(0, 3.8, 1.0);
  own.position.set(-2.8, 3.25, 1.6);
  chk.position.set(2.8, 3.25, 1.6);
  scene.add(one, own, chk);
  return {
    update(t) {
      setScale(one, show(t, k.tCopy, k.e3.start - 0.1));
      setScale(own, show(t, k.tOwn, k.e3.start - 0.1));
      setScale(chk, show(t, k.tCheck, k.e3.start - 0.1));
    }
  };
}
