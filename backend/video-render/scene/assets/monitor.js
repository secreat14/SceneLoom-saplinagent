// 资产：屏幕。一个资产一个文件，素材快照按资产保存。
import * as THREE from 'three';
import { mesh, rbox, cyl, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

export class Monitor {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(cyl(0.46, 0.5, 0.08, 40), PALETTE.shellShade, 0, 0.04, 0));
    g.add(mesh(rbox(0.18, 0.5, 0.1, 0.04), PALETTE.shellShade, 0, 0.3, -0.04));
    g.add(mesh(rbox(2.1, 1.36, 0.14, 0.1), PALETTE.shell, 0, 1.2, 0));
    this.canvas = document.createElement('canvas');
    this.canvas.width = 704;
    this.canvas.height = 424;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.84, 1.108), new THREE.MeshBasicMaterial({ map: this.tex }));
    scr.position.set(0, 1.2, 0.072);
    g.add(scr);
    g.add(blobShadow(2.5, 1.3));
    this.draw(() => {});
  }

  /** 重画屏幕内容：fn(ctx, w, h)。每帧调用，内容必须是 t 的纯函数 */
  draw(fn) {
    const { ctx, canvas: c } = this;
    ctx.fillStyle = PALETTE.screen;
    ctx.fillRect(0, 0, c.width, c.height);
    fn(ctx, c.width, c.height);
    this.tex.needsUpdate = true;
  }
}
