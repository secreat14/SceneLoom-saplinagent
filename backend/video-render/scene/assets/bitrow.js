// 资产：八位开关（一排小开关，每位 0/1）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 2 集（成片内容/course-video/assets/logic.js），2026-12-11 导入，造型未改。
// 两位开关 bitpair.js 继承这个类（位数为 2）。
import * as THREE from 'three';
import { MU, mesh, rbox, cyl, blobShadow, createBoard } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 一排小开关：每一位只有 0 和 1 两种状态 */
export class BitRow {
  constructor(n = 8) {
    const g = (this.group = new THREE.Group());
    this.tiles = [];
    for (let i = 0; i < n; i++) {
      const tile = new THREE.Group();
      tile.position.set((i - (n - 1) / 2) * 0.95, 0, 0);
      tile.add(mesh(rbox(0.86, 0.5, 0.14, 0.1), PALETTE.shell, 0, 0.3, 0));
      tile.add(mesh(rbox(0.62, 0.24, 0.06, 0.12), PALETTE.ink, 0, 0.3, 0.06));
      const knobMat = MU(PALETTE.shellShade);
      const knob = mesh(cyl(0.13, 0.13, 0.1, 24), knobMat, -0.19, 0.3, 0.1);
      knob.rotation.x = Math.PI / 2;
      tile.add(knob);
      const zero = createBoard({ lines: [{ text: '0', size: 1 }], size: 0.34 });
      zero.position.set(0, 0.88, 0.08);
      const one = createBoard({ lines: [{ text: '1', size: 1, color: PALETTE.orange }], size: 0.34 });
      one.position.set(0, 0.88, 0.08);
      tile.add(zero, one);
      g.add(tile);
      this.tiles.push({ tile, knob, knobMat, zero, one });
    }
    g.add(blobShadow(n * 1.0, 0.9));
  }
  /** bits: 长度 n 的数组，每位 0..1（可以是小数，表示正在拨过去） */
  animate(t, { bits = null } = {}) {
    this.tiles.forEach(({ knob, knobMat, zero, one }, i) => {
      const b = bits ? bits[i] : 0;
      knob.position.x = -0.19 + 0.38 * b;
      knobMat.color.set(b > 0.5 ? PALETTE.green : PALETTE.shellShade);
      one.visible = b > 0.5;
      zero.visible = b <= 0.5;
    });
  }
}
