// 资产：包裹（一个小包，正面贴着编号；网络数据包的比喻）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 6 集（成片内容/course-video/assets/network.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { mesh, rbox, blobShadow } from '../engine/build.js';
import { PALETTE, FONT } from '../style/tokens.js';

/** 包裹：一个小包，贴着编号 */
export class Parcel {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(0.7, 0.6, 0.7, 0.06), PALETTE.orange, 0, 0.3, 0));
    g.add(mesh(rbox(0.72, 0.1, 0.72, 0.02), PALETTE.yellow, 0, 0.62, 0));
    this.canvas = document.createElement('canvas');
    this.canvas.width = 128;
    this.canvas.height = 128;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({ map: this.tex }));
    tag.position.set(0, 0.3, 0.36);
    g.add(tag);
    g.add(blobShadow(1.0, 0.9));
    this.animate(0, {});
  }
  /** num: 包裹编号（一两位数字或一个字） */
  animate(t, { num = 1 } = {}) {
    const { ctx, canvas: c } = this;
    ctx.fillStyle = PALETTE.white;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = PALETTE.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 96px ' + FONT.family;
    ctx.fillText(String(num), c.width / 2, c.height / 2 + 6);
    this.tex.needsUpdate = true;
  }
}
