// 资产：小手。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { mesh, rbox, capsule, cyl } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 小手（原点在指尖） */
export class Hand {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(capsule(0.09, 0.3), PALETTE.white, -0.14, 0.25, 0.06));                 // 食指（指尖在原点）
    g.add(mesh(rbox(0.56, 0.38, 0.46, 0.16), PALETTE.white, 0.06, 0.56, 0));           // 手掌
    for (const x of [0.0, 0.15, 0.29]) g.add(mesh(capsule(0.085, 0.1), PALETTE.white, x, 0.36, 0.07)); // 蜷起的三指
    const thumb = mesh(capsule(0.085, 0.16), PALETTE.white, -0.36, 0.5, 0.06);
    thumb.rotation.z = -0.8;
    g.add(thumb);
    g.add(mesh(cyl(0.22, 0.25, 0.18, 32), PALETTE.teal, 0.06, 0.84, 0));
    g.add(mesh(rbox(0.32, 0.5, 0.28, 0.13), PALETTE.orange, 0.06, 1.16, 0));
  }
}
