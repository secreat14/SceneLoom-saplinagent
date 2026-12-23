// 镜头 summary-1（s1–s3）：带走一句话——内存像工作台，硬盘像仓库；关机前想一想存了没有
// 外壳负责两位主角欢呼；这里放“带走一句话”卡片。
import * as THREE from 'three';
import { show } from '../../../engine/anim.js';
import { setScale, slab, createBoard } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'summary-1', lines: ['s1', 's2', 's3'] };

export function build({ scene, k }) {
  const take = new THREE.Group();
  take.position.set(0, 2.75, 0.3);
  scene.add(take);
  take.add(slab(8.2, 3.2, 0.18, 0.45, PALETTE.white));
  const takeTag = createPill('带走一句话', PALETTE.orange, 0.36);
  takeTag.position.set(-2.7, 1.6, 0.13);
  const takeText = createBoard({ lines: [{ text: '内存像工作台：快，但断电就清空。', size: 0.8 }, { text: '硬盘像仓库：慢一点，但断电还在。', size: 0.8, color: PALETTE.teal }], size: 0.5, pad: [0.3, 0.2] });
  takeText.position.set(0, -0.2, 0.13);
  take.add(takeTag, takeText);
  return {
    update(t) {
      setScale(take, show(t, k.tTake2, k.tNext));
    }
  };
}
