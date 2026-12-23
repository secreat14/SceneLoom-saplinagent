// 资产：茶杯（茶水多少、茶叶放没放、浮没浮、泡没泡开）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 5 集（成片内容/course-video/assets/program.js），2026-12-11 导入，造型未改。
// 旧作里注册名是 cup；本项目的 cup 已是透明水杯（ep02 折射实验），所以改名 teacup / TeaCup。
import * as THREE from 'three';
import { M, MU, mesh, cyl, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 茶杯：茶水的多少、茶叶浮不浮在水面 */
export class TeaCup {
  constructor() {
    const g = (this.group = new THREE.Group());
    g.add(mesh(cyl(0.5, 0.4, 0.8, 40), PALETTE.white, 0, 0.4, 0));
    this.teaMat = MU(PALETTE.orange);
    this.tea = mesh(cyl(0.42, 0.42, 0.02, 40), this.teaMat, 0, 0.815, 0);
    g.add(this.tea);
    this.leaf = mesh(sphere(0.09), PALETTE.green, 0, 0.87, 0);
    g.add(this.leaf);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.045, 10, 24, Math.PI), M(PALETTE.white));
    handle.rotation.z = -Math.PI / 2;
    handle.position.set(0.5, 0.42, 0);
    g.add(handle);
    g.add(mesh(cyl(0.62, 0.62, 0.06, 40), PALETTE.shell, 0, 0.03, 0));
    g.add(blobShadow(1.5, 1.2));
    this.animate(0, {});
  }
  /** tea: 0..1 茶水多少；leaf: 0..1 茶叶是否放进去；float: 0..1 茶叶浮在水面；good: 1 泡好了 / 0 没泡开 */
  animate(t, { tea = 0, leaf = 0, float: fl = 0, good = 1 } = {}) {
    this.tea.visible = tea > 0.01;
    this.tea.scale.set(0.25 + 0.75 * tea, 1, 0.25 + 0.75 * tea);
    this.teaMat.color.set(good > 0.5 ? PALETTE.orange : PALETTE.yellow);
    this.leaf.visible = leaf > 0.01 && fl > 0.05;
    this.leaf.position.set(0.1, 0.87 + 0.02 * Math.sin(t * 3), 0.05);
    this.leaf.scale.setScalar(0.5 + 0.5 * fl);
  }
}
