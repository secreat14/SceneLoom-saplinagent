// 资产：筷子（折射实验，原点在中点，演示时只转动下半段）。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { M, mesh, capsule, sphere } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 直筷子。上半段、下半段默认连成一条直线；演示时只转动 lower。 */
export class Chopstick {
  constructor() {
    const g = (this.group = new THREE.Group());
    this.upper = new THREE.Group();
    this.lower = new THREE.Group();
    this.upper.add(mesh(capsule(0.04, 0.7, 4, 10), M(PALETTE.orange), 0, 0.42, 0));
    this.lower.add(mesh(capsule(0.04, 0.7, 4, 10), M(PALETTE.orange), 0, -0.42, 0));
    g.add(this.upper, this.lower);
    g.add(mesh(sphere(0.055, 10, 8), M(PALETTE.yellow), 0, 0.84, 0));
  }
}
