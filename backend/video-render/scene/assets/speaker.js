// 资产：音箱。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { GU, mesh, rbox, cyl, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

export class Speaker {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(0.8, 1.2, 0.62, 0.14), PALETTE.shell, 0, 0.6, 0));
    for (const [y, r] of [[0.4, 0.25], [0.9, 0.13]]) {
      const c = mesh(cyl(r, r, 0.06, 40), PALETTE.ink, 0, y, 0.3);
      c.rotation.x = Math.PI / 2;
      g.add(c);
      const d = mesh(cyl(r * 0.45, r * 0.45, 0.07, 24), PALETTE.shellShade, 0, y, 0.31);
      d.rotation.x = Math.PI / 2;
      g.add(d);
    }
    this.waves = [];
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 8, 32, Math.PI * 0.7), GU(PALETTE.orange, 0));
      w.rotation.z = Math.PI * 0.15;
      w.position.set(0, 1.3, 0.2);
      g.add(w);
      this.waves.push(w);
    }
    g.add(blobShadow(1.3, 1.0));
  }
  animate(t, { active = 0 } = {}) {
    this.waves.forEach((w, i) => {
      const p = (((t * 1.6 + i / 3) % 1) + 1) % 1;
      w.scale.setScalar(0.6 + p * 1.5);
      w.material.opacity = active * (1 - p) * 0.9;
      w.visible = active > 0.01;
    });
  }
}
