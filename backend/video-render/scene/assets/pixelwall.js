// 资产：像素墙（n×n 个小方格，每格只有亮/不亮）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 2 集（成片内容/course-video/assets/logic.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { GU, mesh, rbox, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';
import { clamp } from '../engine/anim.js';

/** 像素墙：n×n 个小方格，每个只有亮和不亮两种状态 */
export class PixelWall {
  constructor(n = 8, cell = 0.34) {
    const g = (this.group = new THREE.Group());
    const size = n * cell + 0.36;
    const cy = size / 2 + 0.1;
    g.add(mesh(rbox(size, size, 0.18, 0.12), PALETTE.shell, 0, cy, 0));
    g.add(mesh(rbox(size - 0.16, size - 0.16, 0.06, 0.06), PALETTE.white, 0, cy, 0.08));
    this.n = n;
    this.cells = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(cell * 0.84, cell * 0.84), GU(PALETTE.ink, 0));
        m.position.set((c - (n - 1) / 2) * cell, cy + ((n - 1) / 2 - r) * cell, 0.115);
        g.add(m);
        this.cells.push(m);
      }
    }
    g.add(blobShadow(size * 1.15, 0.9));
  }
  /** bits: 长度 n*n 的 0/1 数组（行优先）；fill: 0..1 已经点亮的比例；dim: 未点亮格子的可见度 */
  animate(t, { bits = null, fill = 1, dim = 0.16 } = {}) {
    const total = this.n * this.n;
    const shown = fill * total;
    for (let k = 0; k < total; k++) {
      const on = bits ? bits[k] : 0;
      this.cells[k].material.opacity = on ? clamp(shown - k) : dim;
    }
  }
}
