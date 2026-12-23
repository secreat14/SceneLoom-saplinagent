// 资产：仓库（硬盘：离得远一点，慢一些，但断电还在）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 4 集（成片内容/course-video/assets/storage.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { GU, mesh, rbox, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 仓库（硬盘）：三层货架摆着彩色箱子，顶上一盏指示灯 */
export class Warehouse {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(2.6, 2.4, 0.24, 0.1), PALETTE.shell, 0, 1.2, -0.5));          // 背板
    for (const x of [-1.22, 1.22]) g.add(mesh(rbox(0.16, 2.4, 1.1, 0.06), PALETTE.shell, x, 1.2, 0));   // 侧板
    g.add(mesh(rbox(2.6, 0.14, 1.1, 0.06), PALETTE.shell, 0, 2.33, 0));          // 顶板
    g.add(mesh(rbox(2.6, 0.14, 1.1, 0.06), PALETTE.shell, 0, 0.07, 0));          // 底板
    const colors = [PALETTE.orange, PALETTE.teal, PALETTE.yellow, PALETTE.blue];
    for (let i = 0; i < 3; i++) {
      const y = 0.35 + i * 0.72;
      g.add(mesh(rbox(2.3, 0.08, 1.0, 0.03), PALETTE.shellShade, 0, y, 0.02));
      for (let k = 0; k < 3; k++) {
        if ((i + k) % 4 === 3) continue;
        g.add(mesh(rbox(0.55, 0.42, 0.7, 0.06), colors[(i * 3 + k) % 4], (k - 1) * 0.72, y + 0.25, 0.05));
      }
    }
    this.led = mesh(sphere(0.06), GU(PALETTE.green, 1), 1.05, 2.33, 0.56);
    g.add(this.led);
    g.add(blobShadow(3.2, 1.8));
  }
  /** active: 0..1 读写时指示灯常亮（否则缓慢呼吸） */
  animate(t, { active = 0 } = {}) {
    this.led.material.opacity = 0.35 + 0.65 * Math.max(active, 0.5 + 0.5 * Math.sin(t * 5));
  }
}
