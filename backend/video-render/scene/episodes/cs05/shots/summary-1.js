// 镜头 summary-1（s1–s3）：带走一句话——程序，就是一串按顺序执行的指令
// 外壳负责两位主角欢呼；这里放“带走一句话”卡片和“每一步要具体”“顺序不能乱”两个标签。
import * as THREE from 'three';
import { show } from '../../../engine/anim.js';
import { setScale, slab, createBoard } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'summary-1', lines: ['s1', 's2', 's3'] };

export function build({ scene, L, k }) {
  const take = new THREE.Group();
  take.position.set(0, 2.75, 0.3);
  scene.add(take);
  take.add(slab(7.8, 3.0, 0.18, 0.45, PALETTE.white));
  const takeTag = createPill('带走一句话', PALETTE.orange, 0.36);
  takeTag.position.set(-2.5, 1.5, 0.13);
  const takeText = createBoard({ lines: [{ text: '程序，', size: 1 }, { text: '就是一串按顺序执行的指令。', size: 1, color: PALETTE.teal }], size: 0.56, pad: [0.3, 0.2] });
  takeText.position.set(0, -0.2, 0.13);
  take.add(takeTag, takeText);
  const sumPills = [['每一步要具体', PALETTE.blue], ['顺序不能乱', PALETTE.orange]].map(([text, color], i) => {
    const p = createPill(text, color, 0.4);
    p.position.set((i - 0.5) * 3.0, 0.72, 0.3);
    scene.add(p);
    return p;
  });
  return {
    update(t) {
      setScale(take, show(t, k.tTake, k.tNext));
      sumPills.forEach((p, i) => setScale(p, show(t, L.at('s2', i === 0 ? '每一步都要具体' : '顺序不能乱'), k.tNext, 0.35, 0.28)));
    }
  };
}
