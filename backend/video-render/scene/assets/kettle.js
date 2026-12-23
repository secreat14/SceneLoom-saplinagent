// 资产：水壶（可以倾斜倒水）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 5 集（成片内容/course-video/assets/program.js），2026-12-11 导入，造型未改。
import * as THREE from 'three';
import { M, GU, mesh, cyl, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';

/** 水壶：倾斜倒水 */
export class Kettle {
  constructor() {
    const g = (this.group = new THREE.Group());
    this.body = new THREE.Group();
    this.body.position.set(0, 0.75, 0);
    g.add(this.body);
    this.body.add(mesh(sphere(0.55, 32, 20), PALETTE.teal, 0, 0, 0));
    const spout = mesh(cyl(0.08, 0.13, 0.5, 16), PALETTE.teal, 0.6, 0.15, 0);
    spout.rotation.z = -0.9;
    this.body.add(spout);
    this.body.add(mesh(cyl(0.2, 0.24, 0.1, 24), PALETTE.shellShade, 0, 0.55, 0));
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 10, 24, Math.PI), M(PALETTE.shellShade));
    handle.position.set(-0.1, 0.35, 0);
    this.body.add(handle);
    this.stream = mesh(cyl(0.035, 0.035, 0.9, 10), GU(PALETTE.blue, 0.75), 0.95, 0.3, 0);
    this.stream.visible = false;
    g.add(this.stream);
    g.add(blobShadow(1.7, 1.3));
  }
  /** tilt: 0..1 倾斜；pour: 0..1 水流长度（壶嘴在 +x 一侧，倒进杯子时把杯子放在壶右边约 1 个单位） */
  animate(t, { tilt = 0, pour = 0 } = {}) {
    this.body.rotation.z = -0.7 * tilt;
    this.body.position.x = 0.25 * tilt;
    this.stream.visible = pour > 0.02;
    this.stream.scale.set(1, Math.max(0.05, pour), 1);
  }
}
