// 资产：书包（包盖可以掀开）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 4 集（成片内容/course-video/assets/storage.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { mesh, rbox, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 书包 */
export class Bag {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(1.5, 1.7, 0.8, 0.2), PALETTE.teal, 0, 0.9, 0));
    g.add(mesh(rbox(1.1, 0.8, 0.2, 0.08), PALETTE.shell, 0, 0.75, 0.42));
    this.flap = new THREE.Group();
    this.flap.position.set(0, 1.72, 0.38);
    this.flap.add(mesh(rbox(1.5, 0.5, 0.16, 0.08), PALETTE.orange, 0, -0.22, 0));
    g.add(this.flap);
    for (const x of [-0.45, 0.45]) g.add(mesh(rbox(0.18, 1.3, 0.1, 0.05), PALETTE.shellShade, x, 1.0, -0.42));
    g.add(mesh(rbox(0.5, 0.12, 0.12, 0.05), PALETTE.shellShade, 0, 1.82, 0));
    g.add(blobShadow(2.0, 1.3));
  }
  /** open: 0..1 掀开包盖 */
  animate(t, { open = 0 } = {}) {
    this.flap.rotation.x = -1.1 * open;
  }
}
