// 资产：芯片。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { M, GU, mesh, rbox, cyl, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

export class Chip {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(cyl(0.8, 0.9, 0.36, 48), PALETTE.shellShade, 0, 0.18, 0));
    this.unit = new THREE.Group();
    this.unit.position.y = 0.36;
    g.add(this.unit);
    this.unit.add(mesh(rbox(0.34, 0.34, 0.3, 0.06), PALETTE.shell, 0, 0.17, 0));
    this.board = new THREE.Group();
    this.board.position.set(0, 1.02, 0);
    this.unit.add(this.board);
    this.board.add(mesh(rbox(1.24, 1.24, 0.18, 0.1), PALETTE.ink, 0, 0, 0));
    const pin = rbox(0.1, 0.16, 0.08, 0.02, 2);
    this.pins = [];
    for (let i = 0; i < 5; i++) {
      const o = (i - 2) * 0.22;
      for (const [x, y, rz] of [[o, 0.68, 0], [o, -0.68, 0], [0.68, o, Math.PI / 2], [-0.68, o, Math.PI / 2]]) {
        const p = mesh(pin, M(PALETTE.yellow), x, y, 0);
        p.rotation.z = rz;
        this.board.add(p);
        this.pins.push(p);
      }
    }
    this.board.add(mesh(rbox(0.62, 0.62, 0.08, 0.08), M(PALETTE.teal), 0, 0, 0.09));
    // 芯片里的小开关阵列：处理时此起彼伏地亮
    this.cells = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const cell = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.085), GU(PALETTE.screenGlow, 0.12));
        cell.position.set((c - 1.5) * 0.11, (r - 1.5) * 0.11, 0.136);
        this.board.add(cell);
        this.cells.push(cell);
      }
    }
    g.add(blobShadow(2.3, 1.7));
  }
  animate(t, { active = 0 } = {}) {
    this.board.rotation.y = Math.sin(t * 1.1) * 0.06;
    this.board.position.y = 1.02 + 0.05 * active * Math.abs(Math.sin(t * 9));
    this.cells.forEach((cell, i) => {
      const on = Math.sin(t * 18 + i * 2.4) > 0.2 ? 1 : 0;
      cell.material.opacity = 0.12 + 0.88 * active * on;
    });
    this.pins.forEach((p, i) => p.scale.setScalar(1 + 0.12 * active * (0.5 + 0.5 * Math.sin(t * 16 - i * 0.9))));
  }
}
