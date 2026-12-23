// 镜头 summary-1（s1–s3）：带走一句话——网络把信息切成小包，写上地址，送到服务器
// 外壳负责两位主角欢呼；这里放“带走一句话”卡片和“路由器：负责指路”“服务器：负责拼好”两个标签。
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
  take.add(slab(8.0, 3.0, 0.18, 0.45, PALETTE.white));
  const takeTag = createPill('带走一句话', PALETTE.orange, 0.36);
  takeTag.position.set(-2.6, 1.5, 0.13);
  const takeText = createBoard({ lines: [{ text: '网络把信息切成小包，', size: 0.9 }, { text: '写上地址，送到服务器。', size: 0.9, color: PALETTE.teal }], size: 0.54, pad: [0.3, 0.2] });
  takeText.position.set(0, -0.2, 0.13);
  take.add(takeTag, takeText);
  const sumPills = [['路由器：负责指路', PALETTE.purple], ['服务器：负责拼好', PALETTE.orange]].map(([text, color], i) => {
    const p = createPill(text, color, 0.36);
    p.position.set((i - 0.5) * 3.8, 0.72, 0.3);   // 两个标签都 8 个字，间距要拉开才不会互相压住
    scene.add(p);
    return p;
  });
  return {
    update(t) {
      setScale(take, show(t, k.tTake, k.tNext));
      sumPills.forEach((p, i) => setScale(p, show(t, L.at('s2', i === 0 ? '路由器' : '服务器'), k.tNext, 0.35, 0.28)));
    }
  };
}
