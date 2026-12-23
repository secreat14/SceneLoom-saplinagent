// 资产：透明水杯（折射实验）。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { M, glass, mesh, cyl, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 透明水杯。原点在杯底中心，水面在 surfaceY。 */
export class Cup {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(cyl(0.62, 0.52, 1.28, 28), glass(PALETTE.shell, 0.42), 0, 0.7, 0));
    g.add(mesh(cyl(0.48, 0.42, 0.76, 28), glass(PALETTE.blue, 0.55), 0, 0.48, 0));
    g.add(mesh(cyl(0.5, 0.5, 0.035, 28), glass(PALETTE.teal, 0.7), 0, 0.88, 0));
    g.add(mesh(cyl(0.66, 0.66, 0.05, 28), M(PALETTE.shellShade), 0, 1.34, 0));
    g.add(mesh(cyl(0.54, 0.58, 0.08, 28), M(PALETTE.shellShade), 0, 0.05, 0));
    g.add(blobShadow(1.5, 1.5));
    this.surfaceY = 0.88;
  }
}
