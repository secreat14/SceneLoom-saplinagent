// 资产：工作台（内存：手边的地方，快，但断电就清空）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 4 集（成片内容/course-video/assets/storage.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { MU, mesh, rbox, cyl, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 工作台（内存）：手边的地方，快，但断电就清空 */
export class Desk {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(3.4, 0.16, 1.9, 0.07), PALETTE.shell, 0, 1.05, 0));
    g.add(mesh(rbox(3.2, 0.1, 1.7, 0.05), PALETTE.white, 0, 1.14, 0));
    for (const [x, z] of [[-1.5, -0.75], [1.5, -0.75], [-1.5, 0.75], [1.5, 0.75]]) {
      g.add(mesh(cyl(0.09, 0.09, 1.0, 16), PALETTE.shellShade, x, 0.5, z));
    }
    this.led = mesh(sphere(0.07), MU(PALETTE.green), 1.45, 1.12, 0.9);
    g.add(this.led);
    g.add(blobShadow(4.0, 2.4));
  }
  /** power: 1 通电；0 断电（指示灯变灰）。桌面高度约 1.19，可在上面摆作文本等道具 */
  animate(t, { power = 1 } = {}) {
    this.led.material.color.set(power > 0.5 ? PALETTE.green : PALETTE.shellShade);
  }
}
