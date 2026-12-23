// 镜头 summary-1（s1–s3）：带走一句话——所有信息，都是 0 和 1 的组合
// 外壳负责两位主角欢呼；这里放“带走一句话”卡片和“断开 = 0”“接通 = 1”两个标签。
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
  const takeText = createBoard({ lines: [{ text: '所有信息，', size: 1 }, { text: '都是 0 和 1 的组合。', size: 1, color: PALETTE.teal }], size: 0.6, pad: [0.3, 0.2] });
  takeText.position.set(0, -0.2, 0.13);
  take.add(takeTag, takeText);
  const sumPills = [['断开 = 0', PALETTE.blue], ['接通 = 1', PALETTE.green]].map(([text, color], i) => {
    const p = createPill(text, color, 0.4);
    p.position.set((i - 0.5) * 2.6, 0.72, 0.3);
    scene.add(p);
    return p;
  });
  return {
    update(t) {
      setScale(take, show(t, k.tTake, k.tNext));
      sumPills.forEach((p, i) => setScale(p, show(t, L.at('s2', i === 0 ? '断开' : '接通'), k.tNext, 0.35, 0.28)));
    }
  };
}
