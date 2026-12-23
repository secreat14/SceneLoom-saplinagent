// 资产：作文本（平放的小本子，写了几行由 written 决定）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 4 集（成片内容/course-video/assets/storage.js），2026-12-11 导入，造型未改。
// 很薄很小（约 1.0×0.15×1.3），通常放在工作台上或从书包里飞出，用近机位看。
import * as THREE from 'three';
import { mesh, rbox } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 作文本：写了多少行由 written 决定 */
export class Book {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(1.0, 0.1, 1.3, 0.03), PALETTE.orange, 0, 0.05, 0));
    g.add(mesh(rbox(0.92, 0.08, 1.22, 0.02), PALETTE.white, 0.02, 0.1, 0));
    this.lines = [];
    for (let i = 0; i < 5; i++) {
      const l = mesh(rbox(0.7, 0.02, 0.06, 0.01, 1), PALETTE.shellShade, 0.02, 0.145, -0.42 + i * 0.2);
      g.add(l);
      this.lines.push(l);
    }
    g.add(mesh(rbox(0.1, 0.12, 1.32, 0.03), PALETTE.ink, -0.46, 0.06, 0));
  }
  /** written: 0..1 已经写了几行 */
  animate(t, { written = 0 } = {}) {
    this.lines.forEach((l, i) => { l.visible = written > i / this.lines.length; });
  }
}
