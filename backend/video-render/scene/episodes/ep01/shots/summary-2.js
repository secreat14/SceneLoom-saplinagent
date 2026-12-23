// 镜头 summary-2（s4–s5）：下一集预告——它为什么只认识 0 和 1？两个开关一开一关。
// 外壳负责主角挥手；这里放预告卡和两个开关。
import * as THREE from 'three';
import { prog, easeInOut, show } from '../../../engine/anim.js';
import { setScale, slab, createBoard } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'summary-2', lines: ['s4', 's5'] };

export function build({ scene, sw, k }) {
  const next = new THREE.Group();
  next.position.set(0, 3.3, 0.3);
  scene.add(next);
  next.add(slab(7.8, 2.3, 0.18, 0.45, PALETTE.white));
  const nextTag = createPill('下一集', PALETTE.purple, 0.36);
  nextTag.position.set(-2.8, 1.15, 0.13);
  const nextText = createBoard({ lines: [{ text: '它为什么只认识 0 和 1？', size: 1 }], size: 0.56, pad: [0.3, 0.2] });
  nextText.position.set(0, -0.15, 0.13);
  next.add(nextTag, nextText);
  sw[0].group.position.set(-1.4, 0, 1.3);
  sw[1].group.position.set(1.4, 0, 1.3);
  scene.add(sw[0].group, sw[1].group);
  return {
    update(t) {
      setScale(next, show(t, k.tNext + 0.15, k.END + 1));
      sw[0].animate(t, { on: easeInOut(prog(t, k.s4.start + 1.4, 0.3)) });
      sw[1].animate(t, { on: 1 - easeInOut(prog(t, k.s4.start + 2.0, 0.3)) });
      setScale(sw[0].group, show(t, k.tNext + 0.4, k.END + 1));
      setScale(sw[1].group, show(t, k.tNext + 0.55, k.END + 1));
    }
  };
}
