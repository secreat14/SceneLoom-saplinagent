// 资产：话筒。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { mesh, capsule, cyl, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

export class Microphone {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(cyl(0.3, 0.34, 0.08, 32), PALETTE.shellShade, 0, 0.04, 0));
    g.add(mesh(cyl(0.035, 0.035, 0.6, 12), PALETTE.shellShade, 0, 0.36, 0));
    this.head = new THREE.Group();
    this.head.position.y = 0.72;
    g.add(this.head);
    this.head.add(mesh(capsule(0.19, 0.2), PALETTE.shell, 0, 0.2, 0));
    this.head.add(mesh(cyl(0.2, 0.2, 0.07, 32), PALETTE.pink, 0, 0.06, 0));
    g.add(blobShadow(1.0, 0.9));
  }
  animate(t, { active = 0 } = {}) {
    this.head.scale.setScalar(1 + 0.12 * active * Math.abs(Math.sin(t * 10)));
  }
}
