// 资产：照片卡（一张画着猫或狗的照片 + 底部标签；机器学习里“带标签的例子”）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 7 集（成片内容/course-video/assets/learning.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { mesh, rbox, blobShadow } from '../engine/build.js';
import { PALETTE, FONT } from '../style/tokens.js';

/** 照片卡：一张照片 + 底部的标签 */
export class PhotoCard {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(rbox(1.3, 1.6, 0.1, 0.08), PALETTE.white, 0, 0.95, 0));
    this.canvas = document.createElement('canvas');
    this.canvas.width = 384;
    this.canvas.height = 448;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 1.44), new THREE.MeshBasicMaterial({ map: this.tex }));
    pic.position.set(0, 0.95, 0.055);
    g.add(pic);
    g.add(blobShadow(1.6, 0.8));
    this.animate(0, {});
  }
  /** kind: cat 猫 / dog 狗；tag: 底部标签文字（如“猫”“狗”“?”） */
  animate(t, { kind = 'cat', tag = '' } = {}) {
    const { ctx, canvas: c } = this;
    const w = c.width, h = c.height;
    const cx = w / 2, cy = h * 0.44, r = w * 0.26;
    ctx.fillStyle = kind === 'cat' ? PALETTE.bgTop : PALETTE.bgBottom;
    ctx.fillRect(0, 0, w, h);
    if (kind === 'cat') {
      ctx.fillStyle = PALETTE.orange;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + s * r * 0.95, cy - r * 0.35);
        ctx.lineTo(cx + s * r * 0.72, cy - r * 1.35);
        ctx.lineTo(cx + s * r * 0.2, cy - r * 0.8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PALETTE.ink;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * r * 0.38, cy - r * 0.1, r * 0.1, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = PALETTE.pink;
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.18, r * 0.09, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 5; ctx.lineCap = 'round';
      for (const s of [-1, 1]) {
        for (const d of [-0.16, 0.02, 0.2]) {
          ctx.beginPath();
          ctx.moveTo(cx + s * r * 0.28, cy + r * 0.24);
          ctx.lineTo(cx + s * r * 0.95, cy + r * (0.24 + d));
          ctx.stroke();
        }
      }
    } else {
      ctx.fillStyle = PALETTE.hair;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(cx + s * r * 0.95, cy + r * 0.05, r * 0.3, r * 0.62, s * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = PALETTE.yellow;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PALETTE.ink;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * r * 0.36, cy - r * 0.16, r * 0.1, 0, Math.PI * 2); ctx.fill(); }
      ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.26, r * 0.2, r * 0.14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.36, r * 0.26, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    }
    if (tag) {
      ctx.fillStyle = PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 60px ' + FONT.family;
      ctx.fillText(tag, w / 2, h - 44);
    }
    this.tex.needsUpdate = true;
  }
}
