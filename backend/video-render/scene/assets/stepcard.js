// 资产：步骤卡（左边序号圆，右边这一步做什么；有待做/进行中/完成/出错四种状态）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 5 集（成片内容/course-video/assets/program.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { mesh, rbox, blobShadow } from '../engine/build.js';
import { PALETTE, FONT } from '../style/tokens.js';

/** 步骤卡：左边是序号，右边是这一步要做什么 */
export class StepCard {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(2.5, 1.0, 0.14, 0.14), PALETTE.shell, 0, 0.7, 0));
    this.canvas = document.createElement('canvas');
    this.canvas.width = 640;
    this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.86), new THREE.MeshBasicMaterial({ map: this.tex }));
    scr.position.set(0, 0.7, 0.075);
    g.add(scr);
    g.add(blobShadow(2.8, 0.9));
    this.animate(0, {});
  }
  /** index: 序号；text: 这一步做什么（约 6 个汉字以内）；state: idle 待做 / active 正在做 / done 做完了 / bad 出错了 */
  animate(t, { index = 1, text = '', state = 'idle' } = {}) {
    const { ctx, canvas: c } = this;
    ctx.fillStyle = state === 'active' ? PALETTE.yellow : PALETTE.white;
    ctx.fillRect(0, 0, c.width, c.height);
    const color = state === 'bad' ? PALETTE.red : state === 'done' ? PALETTE.green : PALETTE.teal;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(92, c.height / 2, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.white;
    ctx.font = '700 84px ' + FONT.family;
    ctx.fillText(String(index), 92, c.height / 2 + 6);
    ctx.fillStyle = PALETTE.ink;
    ctx.textAlign = 'left';
    ctx.font = '700 64px ' + FONT.family;
    ctx.fillText(text, 190, c.height / 2 + 4);
    this.tex.needsUpdate = true;
  }
}
