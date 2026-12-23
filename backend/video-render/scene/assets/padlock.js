// 资产：锁（橙色锁身 + 可以打开的锁梁）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 8 集（成片内容/course-video/assets/safety.js），2026-12-11 导入，造型未改。
// 旧作里注册名是 lock、类名 Lock；本项目里 lock 指资产指纹基线（assets.lock.json），为免混淆改名 padlock / Padlock。
import * as THREE from 'three';
import { M, mesh, rbox, cyl, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 锁 */
export class Padlock {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(1.3, 1.0, 0.5, 0.14), PALETTE.orange, 0, 0.55, 0));
    this.shackle = new THREE.Group();
    this.shackle.position.set(0, 1.05, 0);
    this.shackle.add(new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.09, 12, 28, Math.PI), M(PALETTE.shellShade)));
    for (const x of [-0.38, 0.38]) this.shackle.add(mesh(cyl(0.09, 0.09, 0.3, 12), PALETTE.shellShade, x, -0.15, 0));
    g.add(this.shackle);
    const hole = mesh(cyl(0.12, 0.12, 0.1, 20), PALETTE.ink, 0, 0.6, 0.26);
    hole.rotation.x = Math.PI / 2;
    g.add(hole);
    g.add(mesh(rbox(0.08, 0.3, 0.1, 0.02, 1), PALETTE.ink, 0, 0.42, 0.26));
    g.add(blobShadow(1.7, 1.0));
  }
  /** open: 0..1 打开程度 */
  animate(t, { open = 0 } = {}) {
    this.shackle.position.y = 1.05 + 0.3 * open;
    this.shackle.rotation.z = 0.35 * open;
  }
}
