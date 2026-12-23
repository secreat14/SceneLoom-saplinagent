// 资产：时钟（指针一拍走一格，表示时钟节拍）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 3 集（成片内容/course-video/assets/logic.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { GU, mesh, rbox, cyl, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 时钟：指针一拍走一格 */
export class Clock {
  constructor() {
    const g = (this.group = new THREE.Group());
    const face = mesh(cyl(0.78, 0.78, 0.14, 48), PALETTE.shell, 0, 1.0, 0);
    face.rotation.x = Math.PI / 2;
    g.add(face);
    const dial = mesh(cyl(0.66, 0.66, 0.06, 48), PALETTE.white, 0, 1.0, 0.06);
    dial.rotation.x = Math.PI / 2;
    g.add(dial);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tick = mesh(rbox(0.05, 0.14, 0.03, 0.01, 1), PALETTE.shellShade, Math.sin(a) * 0.54, 1.0 + Math.cos(a) * 0.54, 0.1);
      tick.rotation.z = -a;
      g.add(tick);
    }
    this.hand = new THREE.Group();
    this.hand.position.set(0, 1.0, 0.13);
    this.hand.add(mesh(rbox(0.07, 0.5, 0.04, 0.02, 1), PALETTE.orange, 0, 0.22, 0));
    g.add(this.hand);
    g.add(mesh(sphere(0.08), PALETTE.ink, 0, 1.0, 0.14));
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.04, 8, 48), GU(PALETTE.orange, 0));
    this.ring.position.set(0, 1.0, 0.02);
    g.add(this.ring);
    g.add(mesh(rbox(0.5, 0.2, 0.4, 0.06), PALETTE.shellShade, 0, 0.1, 0));
    g.add(blobShadow(2.0, 1.0));
  }
  /** beats: 已经过了多少拍（可以是小数）；每拍指针走一格，拍点上外圈闪一下 */
  animate(t, { beats = 0 } = {}) {
    const whole = Math.floor(beats);
    const frac = beats - whole;
    const step = whole + (frac > 0.75 ? (frac - 0.75) * 4 : 0);
    this.hand.rotation.z = -step * (Math.PI / 6);
    const glow = Math.max(0, 1 - frac * 2.2);
    this.ring.material.opacity = glow * 0.9;
    this.ring.scale.setScalar(1 + 0.06 * glow);
  }
}
