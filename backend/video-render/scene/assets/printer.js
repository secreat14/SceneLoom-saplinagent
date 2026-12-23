// 资产：打印机。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { GU, mesh, rbox, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

export class Printer {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(1.1, 0.5, 0.74, 0.12), PALETTE.shell, 0, 0.27, 0));
    g.add(mesh(rbox(0.96, 0.1, 0.62, 0.05), PALETTE.shellShade, 0, 0.55, 0));
    g.add(mesh(rbox(0.74, 0.05, 0.1, 0.02), PALETTE.ink, 0, 0.52, 0.3));
    g.add(mesh(sphere(0.035), GU(PALETTE.green, 1), 0.4, 0.3, 0.375));
    this.paper = new THREE.Group();
    this.paper.position.set(0, 0.5, 0.12);
    g.add(this.paper);
    this.paper.add(mesh(rbox(0.66, 0.78, 0.02, 0.008, 1), PALETTE.white, 0, 0.39, 0));
    [[0.62, 0.44, 0], [0.5, 0.44, 0], [0.38, 0.44, 0], [0.26, 0.24, -0.1]].forEach(([y, w, x]) => {
      this.paper.add(mesh(rbox(w, 0.05, 0.012, 0.004, 1), PALETTE.shellShade, x, y, 0.012));
    });
    g.add(blobShadow(1.6, 1.1));
  }
  /** out: 0..1 纸升起来的程度 */
  animate(t, { out = 0 } = {}) {
    this.paper.position.y = 0.5 - 0.74 * (1 - out);
    this.paper.visible = out > 0.01;
  }
}
