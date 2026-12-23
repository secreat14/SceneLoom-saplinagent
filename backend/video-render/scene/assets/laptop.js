// 资产：笔记本电脑（底座 + 键盘 + 可开合的屏幕，屏幕内容可每帧重画）。一个资产一个文件，素材快照按资产保存。
// 2026-12-11 TASK-20261211-011 新建。
import * as THREE from 'three';
import { mesh, rbox, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 笔记本电脑：屏幕用法同 monitor（draw(fn)），另可开合 */
export class Laptop {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(2.4, 0.12, 1.6, 0.08), PALETTE.shell, 0, 0.06, 0));
    g.add(mesh(rbox(2.06, 0.02, 0.8, 0.03), PALETTE.shellShade, 0, 0.125, -0.12));   // 键盘区
    for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) g.add(mesh(rbox(0.13, 0.03, 0.13, 0.02), PALETTE.shell, -0.9 + c * 0.164, 0.14, -0.43 + r * 0.17));
    g.add(mesh(rbox(0.7, 0.02, 0.38, 0.04), PALETTE.shellShade, 0, 0.125, 0.5));    // 触控板
    // 屏幕（绕后边铰链转动）
    this.hinge = new THREE.Group();
    this.hinge.position.set(0, 0.12, -0.78);
    this.hinge.add(mesh(rbox(2.4, 1.5, 0.08, 0.08), PALETTE.shellShade, 0, 0.75, 0));
    this.canvas = document.createElement('canvas');
    this.canvas.width = 704;
    this.canvas.height = 424;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.16, 1.3), new THREE.MeshBasicMaterial({ map: this.tex }));
    scr.position.set(0, 0.77, 0.045);
    this.hinge.add(scr);
    g.add(this.hinge);
    g.add(blobShadow(3.0, 2.0));
    this.draw(() => {});
    this.animate(0);
  }

  /** 重画屏幕内容：fn(ctx, w, h)。每帧调用，内容必须是 t 的纯函数 */
  draw(fn) {
    const { ctx, canvas: c } = this;
    ctx.fillStyle = PALETTE.screen;
    ctx.fillRect(0, 0, c.width, c.height);
    fn(ctx, c.width, c.height);
    this.tex.needsUpdate = true;
  }

  /** open 0..1：0 合上，1 打开（屏幕后仰约 105°） */
  animate(t, { open = 1 } = {}) {
    this.hinge.rotation.x = (Math.PI / 2) * (1 - open) - 0.25 * open;
  }
}
