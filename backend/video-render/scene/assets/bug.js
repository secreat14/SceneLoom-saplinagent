// 资产：小虫子（程序出错 bug 的标记）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 5 集（成片内容/course-video/assets/program.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { mesh, rbox, sphere } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 小虫子：程序出错的标记 */
export class Bug {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(sphere(0.3, 24, 16), PALETTE.red, 0, 0.3, 0));
    g.add(mesh(sphere(0.16, 20, 14), PALETTE.ink, 0, 0.42, 0.26));
    for (const x of [-0.12, 0.12]) g.add(mesh(sphere(0.05), PALETTE.ink, x, 0.5, 0.12));
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const leg = mesh(rbox(0.3, 0.04, 0.04, 0.01, 1), PALETTE.ink, s * 0.36, 0.2, (i - 1) * 0.16);
        leg.rotation.z = s * 0.5;
        g.add(leg);
      }
    }
    for (const [x, y, z] of [[-0.1, 0.52, -0.05], [0.12, 0.5, -0.02], [0, 0.42, -0.2]]) {
      g.add(mesh(sphere(0.05), PALETTE.ink, x, y, z));
    }
  }
  /** on: 0..1 出现程度（会缩放整个组：要另外缩放时把它放进一个外层组） */
  animate(t, { on = 1 } = {}) {
    this.group.scale.setScalar(Math.max(0.001, on));
    this.group.rotation.y = 0.3 * Math.sin(t * 6) * on;
  }
}
