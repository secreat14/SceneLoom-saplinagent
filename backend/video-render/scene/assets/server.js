// 资产：服务器（深色机柜，五层指示灯；把收到的小包按编号拼好）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 6 集（成片内容/course-video/assets/network.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { GU, mesh, rbox, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 服务器：把收到的小包按编号拼好 */
export class Server {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(1.5, 2.6, 1.2, 0.12), PALETTE.ink, 0, 1.3, 0));
    this.rows = [];
    for (let i = 0; i < 5; i++) {
      const y = 0.45 + i * 0.45;
      g.add(mesh(rbox(1.25, 0.3, 0.06, 0.03), PALETTE.shellShade, 0, y, 0.6));
      const a = mesh(sphere(0.05), GU(PALETTE.screenGlow, 0.4), -0.45, y, 0.64);
      const b = mesh(sphere(0.05), GU(PALETTE.orange, 0.4), -0.28, y, 0.64);
      g.add(a, b);
      this.rows.push([a, b]);
    }
    g.add(blobShadow(2.2, 1.7));
  }
  /** active: 0..1 工作时指示灯闪烁（否则缓慢呼吸） */
  animate(t, { active = 0 } = {}) {
    this.rows.forEach(([a, b], i) => {
      a.material.opacity = 0.3 + 0.7 * Math.max(active, 0.5 + 0.5 * Math.sin(t * 7 + i));
      b.material.opacity = 0.2 + 0.8 * active * (Math.sin(t * 12 + i * 2.1) > 0.3 ? 1 : 0.1);
    });
  }
}
