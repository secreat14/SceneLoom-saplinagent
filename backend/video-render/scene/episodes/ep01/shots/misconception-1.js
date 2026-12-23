// 镜头 misconception-1（m1–m3）：你以为它像人一样思考？——盖上“不是”的印章。
// 外壳负责主角动作和后面的“规则”卡、步骤；这里放思考气泡和印章。
import * as THREE from 'three';
import { prog, easeOut, show, wobble } from '../../../engine/anim.js';
import { setScale, mesh, sphere, M } from '../../../engine/build.js';
import { createBubble, createStamp } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'misconception-1', lines: ['m1', 'm2', 'm3'] };

export function build({ scene, k }) {
  const think = new THREE.Group();
  think.position.set(-1.7, 3.3, 0.3);
  scene.add(think);
  think.add(createBubble([{ text: '它像人一样思考？', size: 1 }], { size: 0.46, icon: { name: 'brain', size: 1.7 }, align: 'left' }));
  [[-2.0, -0.75, 0.17], [-2.3, -1.1, 0.12], [-2.5, -1.4, 0.08]].forEach(([x, y, r]) => think.add(mesh(sphere(r, 20, 14), M(PALETTE.white), x, y, 0)));
  const stamp = createStamp(1.2);
  stamp.position.set(3.3, 0.05, 0.06);
  stamp.rotation.z = -0.22;
  think.add(stamp);
  return {
    update(t) {
      const w = wobble(t, k.tStamp, 0.5);
      setScale(think, show(t, k.m1.start + 0.2, k.tRule - 0.05) * (1 + 0.04 * w));
      think.rotation.z = 0.05 * w;
      setScale(stamp, t < k.tStamp ? 0 : 2.4 - 1.4 * easeOut(prog(t, k.tStamp, 0.18)));
    }
  };
}
