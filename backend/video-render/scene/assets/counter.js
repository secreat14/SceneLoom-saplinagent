// 资产：计数器（一块屏幕显示一个数字，左侧可带小字）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 3 集（成片内容/course-video/assets/logic.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { mesh, rbox, blobShadow } from '../engine/build.js';
import { PALETTE, FONT } from '../style/tokens.js';

/** 计数器：一块屏幕显示一个数字 */
export class Counter {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(2.4, 1.0, 0.3, 0.12), PALETTE.shell, 0, 0.75, 0));
    this.canvas = document.createElement('canvas');
    this.canvas.width = 640;
    this.canvas.height = 224;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.74), new THREE.MeshBasicMaterial({ map: this.tex }));
    scr.position.set(0, 0.75, 0.155);
    g.add(scr);
    g.add(mesh(rbox(2.6, 0.16, 0.5, 0.06), PALETTE.shellShade, 0, 0.08, 0));
    g.add(blobShadow(2.9, 1.1));
    this.animate(0, {});
  }
  /** value: 显示的数字；label: 左侧的小字 */
  animate(t, { value = 0, label = '' } = {}) {
    const { ctx, canvas: c } = this;
    ctx.fillStyle = PALETTE.screen;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.textBaseline = 'middle';
    if (label) {
      ctx.fillStyle = PALETTE.white;
      ctx.textAlign = 'left';
      ctx.font = '700 56px ' + FONT.family;
      ctx.fillText(label, 34, c.height / 2 + 4);
    }
    ctx.fillStyle = PALETTE.screenGlow;
    ctx.textAlign = 'right';
    ctx.font = '700 150px ' + FONT.family;
    ctx.fillText(String(value), c.width - 36, c.height / 2 + 8);
    this.tex.needsUpdate = true;
  }
}
