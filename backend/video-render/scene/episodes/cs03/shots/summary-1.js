// 镜头 summary-1（s1–s3）：带走一句话——计算，就是按规则拨动开关；加一加、比一比、选一选
// 外壳负责两位主角欢呼；这里放“带走一句话”卡片和“加一加”“比一比”“选一选”三个标签。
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
  const takeText = createBoard({ lines: [{ text: '计算，', size: 1 }, { text: '就是按规则拨动开关。', size: 1, color: PALETTE.teal }], size: 0.6, pad: [0.3, 0.2] });
  takeText.position.set(0, -0.2, 0.13);
  take.add(takeTag, takeText);
  const sumPills = [['加一加', PALETTE.blue], ['比一比', PALETTE.orange], ['选一选', PALETTE.green]].map(([text, color], i) => {
    const p = createPill(text, color, 0.4);
    p.position.set((i - 1) * 2.3, 0.72, 0.3);
    scene.add(p);
    return p;
  });
  return {
    update(t) {
      setScale(take, show(t, k.tTake, k.tNext));
      sumPills.forEach((p, i) => setScale(p, show(t, L.at('s2', ['加一加', '比一比', '选一选'][i]), k.tNext, 0.35, 0.28)));
    }
  };
}
