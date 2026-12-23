// 资产：盾牌（青色盾面，中间一个白色对勾）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 8 集（成片内容/course-video/assets/safety.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { M, blobShadow, createBoard, setScale } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 盾牌 */
export class Shield {
  constructor() {
    const g = (this.group = new THREE.Group());
    const s = new THREE.Shape();
    s.moveTo(0, 1.9);
    s.lineTo(0.95, 1.55);
    s.lineTo(0.95, 0.8);
    s.quadraticCurveTo(0.9, 0.1, 0, -0.2);
    s.quadraticCurveTo(-0.9, 0.1, -0.95, 0.8);
    s.lineTo(-0.95, 1.55);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3, curveSegments: 20 });
    geo.translate(0, 0.2, -0.1);
    g.add(new THREE.Mesh(geo, M(PALETTE.teal)));
    this.check = createBoard({ lines: [], size: 0.5, pad: [0.1, 0.1], icon: { name: 'check', size: 2.2, color: PALETTE.white } });
    this.check.position.set(0, 1.1, 0.16);
    g.add(this.check);
    g.add(blobShadow(2.2, 0.9));
  }
  /** on: 0..1 对勾出现的程度 */
  animate(t, { on = 1 } = {}) {
    setScale(this.check, Math.max(0.001, on));
  }
}
