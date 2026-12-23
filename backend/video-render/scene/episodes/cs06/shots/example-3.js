// 镜头 example-3（e5–e7）：服务器按 1 到 4 的顺序拼起来，朋友看到原来那张照片；有一个包丢了，就请对方再送一次
// 外壳负责发送端电脑、路由器、服务器、小包（含 3 号包丢了重送）和大家欢呼；这里放接收端电脑（逐块拼出照片）和“包丢了，就再送一次”标签。
// 画照片的函数 k.drawPhoto 与外壳的发送端电脑共用。
import { show, span } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { makeAssets, createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'example-3', lines: ['e5', 'e6', 'e7'] };

export function build({ scene, k }) {
  const receiver = makeAssets(['monitor']).monitor;
  receiver.group.position.set(3.6, 0, 0.2);
  scene.add(receiver.group);
  const resendPill = createPill('包丢了，就再送一次', PALETTE.red, 0.44);
  resendPill.position.set(0, 3.4, 0.4);
  scene.add(resendPill);
  return {
    update(t) {
      setScale(receiver.group, span(t, k.tJoin - 0.2, k.outE, 0.3, 0.3));
      receiver.draw((ctx, w, h) => {
        const reveal = t < k.tJoin ? 0 : Math.min(4, 1 + Math.floor((t - k.tJoin) / 0.45));
        k.drawPhoto(ctx, w, h, reveal);
      });
      setScale(resendPill, show(t, k.tLost, k.outE, 0.35, 0.28));
    }
  };
}
