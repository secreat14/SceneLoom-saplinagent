// 资产：分界线（一根竖杆，把照片分成两边，可以挪动和转动）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 7 集（成片内容/course-video/assets/learning.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { mesh, rbox, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 分界线：把照片分成两边，可以挪动和转动 */
export class Divider {
  constructor() {
    const g = (this.group = new THREE.Group());
    this.pivot = new THREE.Group();
    this.pivot.position.set(0, 0.05, 0);
    g.add(this.pivot);
    this.pivot.add(mesh(rbox(0.14, 3.4, 0.1, 0.06), PALETTE.purple, 0, 1.7, 0));
    this.pivot.add(mesh(sphere(0.16), PALETTE.purple, 0, 3.4, 0.06));
    g.add(blobShadow(0.9, 0.7));
  }
  /** x: 左右位置（会直接改 group.position.x；要整体平移时把它放进一个外层组）；angle: 倾斜角度（弧度） */
  animate(t, { x = 0, angle = 0 } = {}) {
    this.group.position.x = x;
    this.pivot.rotation.z = angle;
  }
}
