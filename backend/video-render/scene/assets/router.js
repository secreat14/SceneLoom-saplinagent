// 资产：路由器（给每个小包指路，两根天线 + 指示灯 + 箭头牌）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 6 集（成片内容/course-video/assets/network.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { GU, mesh, rbox, cyl, sphere, blobShadow, createBoard } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 路由器：给每个小包指路 */
export class Router {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(2.0, 0.4, 1.2, 0.12), PALETTE.shell, 0, 0.2, 0));
    for (const x of [-0.7, 0.7]) {
      const a = mesh(cyl(0.04, 0.04, 0.9, 12), PALETTE.shellShade, x, 0.8, -0.35);
      a.rotation.z = x > 0 ? -0.25 : 0.25;
      g.add(a);
    }
    this.leds = [0, 1, 2, 3].map((i) => mesh(sphere(0.06), GU(PALETTE.green, 0.3), -0.6 + i * 0.4, 0.24, 0.61));
    this.leds.forEach((l) => g.add(l));
    this.sign = createBoard({ lines: [{ text: '→', color: PALETTE.teal, size: 1 }], size: 0.36 });
    this.sign.position.set(0, 0.8, 0.25);
    g.add(this.sign);
    g.add(blobShadow(2.6, 1.6));
  }
  /** active: 0..1 转发时指示灯闪烁 */
  animate(t, { active = 0 } = {}) {
    this.leds.forEach((l, i) => {
      l.material.opacity = 0.25 + 0.75 * active * (Math.sin(t * 10 + i * 1.7) > 0 ? 1 : 0.15);
    });
  }
}
