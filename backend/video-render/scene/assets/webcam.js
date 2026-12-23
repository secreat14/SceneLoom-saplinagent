// 资产：摄像头。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { G, GU, mesh, rbox, cyl, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

export class Webcam {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(0.5, 0.08, 0.34, 0.04), PALETTE.shellShade, 0, 0.04, 0));
    g.add(mesh(cyl(0.04, 0.04, 0.3, 12), PALETTE.shellShade, 0, 0.2, 0));
    this.head = new THREE.Group();
    this.head.position.y = 0.52;
    g.add(this.head);
    const ball = mesh(sphere(0.27), PALETTE.shell, 0, 0, 0);
    ball.scale.set(1, 0.92, 0.9);
    this.head.add(ball);
    const lens = mesh(cyl(0.12, 0.12, 0.08, 32), PALETTE.ink, 0, 0, 0.22);
    lens.rotation.x = Math.PI / 2;
    this.head.add(lens);
    this.head.add(mesh(sphere(0.04), G(PALETTE.blue), 0.04, 0.04, 0.265));
    this.led = mesh(sphere(0.03), GU(PALETTE.green, 0.4), 0.17, 0.13, 0.2);
    this.head.add(this.led);
    g.add(blobShadow(0.9, 0.8));
  }
  animate(t, { active = 0 } = {}) {
    this.head.scale.setScalar(1 + 0.12 * active * Math.abs(Math.sin(t * 10)));
    this.led.material.opacity = 0.3 + 0.7 * Math.max(active, 0.5 + 0.5 * Math.sin(t * 6));
  }
}
