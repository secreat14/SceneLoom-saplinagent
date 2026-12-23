// 资产：键盘。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { MU, mesh, rbox, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

export class Keyboard {
  constructor() {
    const g = (this.group = new THREE.Group());
    this.tilt = new THREE.Group();
    this.tilt.rotation.x = 0.3;
    this.tilt.position.y = 0.17;
    g.add(this.tilt);
    this.tilt.add(mesh(rbox(2.0, 0.1, 0.78, 0.05), PALETTE.shell, 0, 0, 0));
    this.keys = [];
    const kg = rbox(0.15, 0.07, 0.15, 0.03, 2);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 10; c++) {
        if (r === 1 && (c === 4 || c === 5)) continue;
        const k = mesh(kg, PALETTE.white, (c - 4.5) * 0.18, 0.07, (r - 1) * 0.21);
        this.tilt.add(k);
        this.keys.push(k);
      }
    }
    this.key = mesh(rbox(0.34, 0.07, 0.15, 0.03, 2), MU(PALETTE.orange), 0, 0.07, 0);
    this.tilt.add(this.key);
    g.add(blobShadow(2.6, 1.2));
  }

  /** press: 0..1 按下中间那枚键；ripple: 0..1 按键波浪 */
  animate(t, { press = 0, ripple = 0 } = {}) {
    this.key.position.y = 0.07 - 0.045 * press;
    this.keys.forEach((k, i) => {
      const col = i % 10, row = Math.floor(i / 10);
      k.position.y = 0.07 + 0.04 * ripple * Math.max(0, Math.sin(t * 9 - col * 0.7 - row * 0.4));
    });
  }
}
