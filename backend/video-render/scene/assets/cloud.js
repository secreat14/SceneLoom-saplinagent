// 资产：云（“云”其实就是别人的服务器机房；正面有“云”字牌）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 6 集（成片内容/course-video/assets/network.js），2026-12-11 导入，造型未改。
// 注意：字牌写死中文“云”，英文分集里可以盖一个 createPill 标签，或不要让字牌入镜。
import * as THREE from 'three';
import { mesh, rbox, sphere, blobShadow, createBoard } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 云：其实就是别人的服务器机房 */
export class Cloud {
  constructor() {
    const g = (this.group = new THREE.Group());
    for (const [x, y, r] of [[0, 0.9, 0.7], [-0.7, 0.7, 0.5], [0.7, 0.72, 0.55], [-0.25, 1.25, 0.5], [0.35, 1.3, 0.55]]) {
      g.add(mesh(sphere(r, 32, 20), PALETTE.white, x, y, 0));
    }
    g.add(mesh(rbox(2.3, 0.5, 0.9, 0.24), PALETTE.white, 0, 0.5, 0));
    const tag = createBoard({ lines: [{ text: '云', color: PALETTE.ink, size: 1 }], size: 0.4 });
    tag.position.set(0, 0.78, 0.72);
    g.add(tag);
    g.add(blobShadow(2.6, 1.2));
  }
}
