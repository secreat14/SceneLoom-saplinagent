// 资产：0/1 开关。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { MU, mesh, rbox, cyl, blobShadow, createBoard } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 0/1 开关（下一集预告用） */
export class Switch {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(1.9, 0.9, 0.16, 0.12), PALETTE.shell, 0, 0.5, 0));
    g.add(mesh(rbox(1.3, 0.42, 0.08, 0.2), PALETTE.ink, 0, 0.5, 0.07));
    this.knobMat = MU(PALETTE.shellShade);
    this.knob = mesh(cyl(0.2, 0.2, 0.14, 32), this.knobMat, -0.42, 0.5, 0.12);
    this.knob.rotation.x = Math.PI / 2;
    g.add(this.knob);
    for (const [txt, x] of [['0', -0.78], ['1', 0.78]]) {
      const b = createBoard({ lines: [{ text: txt, size: 1 }], size: 0.3 });
      b.position.set(x, 0.5, 0.09);
      g.add(b);
    }
    g.add(blobShadow(2.2, 0.9));
  }
  /** on: 0..1 */
  animate(t, { on = 0 } = {}) {
    this.knob.position.x = -0.42 + 0.84 * on;
    this.knobMat.color.set(on > 0.5 ? PALETTE.green : PALETTE.shellShade);
  }
}
