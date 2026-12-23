// 镜头 summary-1（s1–s2）：GitHub 登录送 100 积分；收尾标版：SAPLING STORE、标语、网址，外圈光环展开。
import { show, prog, easeOut } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'summary-1', lines: ['s1', 's2'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const pts = createBoard({ lines: [{ text: '100', color: P.yellow, size: 2.2, weight: 900 }, { text: 'FREE POINTS', color: P.white, size: 0.8, weight: 900 }, { text: 'Sign in with GitHub', color: P.teal, size: 0.6, weight: 700, gap: 0.2 }], size: 0.6, pad: [0.2, 0.2] });
  pts.position.set(0, 2.3, 0.6);
  const title = createBoard({ lines: [{ text: 'SAPLING STORE', color: P.white, size: 1, weight: 900 }], size: 0.95, pad: [0.1, 0.1] });
  const tag = createBoard({ lines: [{ text: 'Not quite right? Ask AI to change it.', color: P.teal, size: 1, weight: 800 }], size: 0.42, pad: [0.1, 0.1] });
  const url = createBoard({ lines: [{ text: 'clawtask.xin', color: P.bgBottom, size: 1, weight: 900 }], size: 0.42, bg: P.pink, radius: 1.2, pad: [0.8, 0.35] });
  title.position.set(0, 3.15, 0.6);
  tag.position.set(0, 2.2, 0.6);
  url.position.set(0, 1.25, 0.6);
  const halo = createBoard({
    lines: [], size: 1, fixed: [9, 9], custom: (c) => {
      const W = c.canvas.width;
      c.strokeStyle = P.teal; c.lineWidth = W * 0.004; c.globalAlpha = 0.6;
      c.beginPath(); c.arc(W / 2, W / 2, W * 0.46, 0, 6.283); c.stroke();
      c.strokeStyle = P.pink; c.globalAlpha = 0.4;
      c.beginPath(); c.arc(W / 2, W / 2, W * 0.4, 0, 6.283); c.stroke();
      c.globalAlpha = 1;
    }
  });
  halo.position.set(0, 2.2, -0.4);
  scene.add(halo, pts, title, tag, url);
  return {
    update(t) {
      setScale(pts, show(t, k.s1.start, k.s2.start - 0.1, 0.45, 0.3));
      setScale(title, show(t, k.s2.start, k.END + 1));
      setScale(tag, show(t, k.s2.start + 1.2, k.END + 1));
      setScale(url, show(t, k.s2.start + 2.2, k.END + 1));
      setScale(halo, 0.2 + 0.8 * easeOut(prog(t, k.s2.start - 0.2, 1.2)) * (t > k.s2.start - 0.2 ? 1 : 0));
      halo.rotation.z = -t * 0.3;
    }
  };
}
