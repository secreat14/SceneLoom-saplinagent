// 镜头 summary-2（s4–s5）：下一集预告——它怎么听懂我们的话？
// 外壳负责机器人挥手告别；这里放预告卡。
import * as THREE from 'three';
import { show } from '../../../engine/anim.js';
import { setScale, slab, createBoard } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'summary-2', lines: ['s4', 's5'] };

export function build({ scene, k }) {
  const next = new THREE.Group();
  next.position.set(0, 3.3, 0.3);
  scene.add(next);
  next.add(slab(7.8, 2.3, 0.18, 0.45, PALETTE.white));
  const nextTag = createPill('下一集', PALETTE.purple, 0.36);
  nextTag.position.set(-2.8, 1.15, 0.13);
  const nextText = createBoard({ lines: [{ text: '它怎么听懂我们的话？', size: 1 }], size: 0.56, pad: [0.3, 0.2] });
  nextText.position.set(0, -0.15, 0.13);
  next.add(nextTag, nextText);
  return {
    update(t) {
      setScale(next, show(t, k.tNext + 0.15, k.END + 1));
    }
  };
}
