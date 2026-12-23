// 资产：手机（深色机身，屏幕显示标题和验证码，可变成警示色）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 8 集（成片内容/course-video/assets/safety.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { mesh, rbox, blobShadow } from '../engine/build.js';
import { PALETTE, FONT } from '../style/tokens.js';

/** 手机：屏幕显示验证码 */
export class Phone {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(1.0, 1.9, 0.14, 0.14), PALETTE.ink, 0, 1.0, 0));
    this.canvas = document.createElement('canvas');
    this.canvas.width = 320;
    this.canvas.height = 600;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.7), new THREE.MeshBasicMaterial({ map: this.tex }));
    scr.position.set(0, 1.0, 0.075);
    g.add(scr);
    g.add(blobShadow(1.3, 0.8));
    this.animate(0, {});
  }
  /** title: 屏幕上方的小字（约 5 个汉字以内）；code: 验证码；warn: 0..1 验证码变成警示红色 */
  animate(t, { title = '', code = '', warn = 0 } = {}) {
    const { ctx, canvas: c } = this;
    ctx.fillStyle = PALETTE.screen;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (title) {
      ctx.fillStyle = PALETTE.white;
      ctx.font = '700 44px ' + FONT.family;
      ctx.fillText(title, c.width / 2, 130);
    }
    if (code) {
      ctx.fillStyle = warn > 0.5 ? PALETTE.red : PALETTE.screenGlow;
      ctx.font = '700 92px ' + FONT.family;
      ctx.fillText(code, c.width / 2, 330);
    }
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = PALETTE.shellShade;
      ctx.beginPath();
      ctx.arc(c.width / 2 + (i - 1) * 46, 470, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    this.tex.needsUpdate = true;
  }
}
