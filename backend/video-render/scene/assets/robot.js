// 机器人（主角之一）：圆角积木风。全身由基本体拼成，姿态由 animate(t, pose) 给出。
import * as THREE from 'three';
import { M, G, mesh, rbox, capsule, cyl, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';
import { blink } from '../engine/anim.js';

export class Robot {
  constructor() {
    const g = (this.group = new THREE.Group());
    this.body = new THREE.Group();
    g.add(this.body);
    for (const sx of [-1, 1]) g.add(mesh(rbox(0.36, 0.2, 0.46, 0.09), PALETTE.ink, sx * 0.25, 0.1, 0.04));
    this.body.add(mesh(rbox(0.94, 0.8, 0.7, 0.22), PALETTE.teal, 0, 0.64, 0));
    this.body.add(mesh(rbox(0.46, 0.32, 0.08, 0.07), PALETTE.white, 0, 0.66, 0.33));
    this.body.add(mesh(rbox(0.2, 0.14, 0.06, 0.04), G(PALETTE.orange), 0, 0.66, 0.37));

    this.head = new THREE.Group();
    this.head.position.set(0, 1.06, 0);
    this.body.add(this.head);
    this.head.add(mesh(rbox(1.1, 0.78, 0.82, 0.28), PALETTE.white, 0, 0.45, 0));
    this.head.add(mesh(rbox(0.86, 0.46, 0.1, 0.13), PALETTE.screen, 0, 0.45, 0.38));
    this.eyes = [-1, 1].map((sx) => {
      const e = mesh(sphere(0.078), G(PALETTE.screenGlow), sx * 0.21, 0.48, 0.435);
      e.scale.set(1, 1, 0.45);
      this.head.add(e);
      return e;
    });
    this.mouth = mesh(rbox(0.18, 0.05, 0.04, 0.022), G(PALETTE.screenGlow), 0, 0.33, 0.435);
    this.head.add(this.mouth);
    for (const sx of [-1, 1]) {
      const ear = mesh(cyl(0.12, 0.12, 0.1, 24), PALETTE.orange, sx * 0.58, 0.45, 0);
      ear.rotation.z = Math.PI / 2;
      this.head.add(ear);
    }
    this.antenna = new THREE.Group();
    this.antenna.position.set(0, 0.84, 0);
    this.head.add(this.antenna);
    this.antenna.add(mesh(cyl(0.028, 0.028, 0.3, 12), PALETTE.shellShade, 0, 0.15, 0));
    this.bulb = mesh(sphere(0.09), G(PALETTE.orange), 0, 0.34, 0);
    this.antenna.add(this.bulb);

    this.armL = this._arm(-1);
    this.armR = this._arm(1);
    g.add(blobShadow(1.9, 1.5));
  }

  _arm(sx) {
    const p = new THREE.Group();
    p.position.set(sx * 0.54, 0.86, 0);
    p.add(mesh(capsule(0.085, 0.32), PALETTE.shell, 0, -0.24, 0));
    p.add(mesh(sphere(0.125), PALETTE.teal, 0, -0.5, 0));
    this.body.add(p);
    return p;
  }

  /** pose: { armL, armR（向外抬起弧度）, fwdL, fwdR（向前抬）, tilt（歪头）, yaw（转头）, bob（蹦跳 0..1）, happy, talk } */
  animate(t, pose = {}) {
    const p = { armL: 0, armR: 0, fwdL: 0, fwdR: 0, tilt: 0, yaw: 0, bob: 0, happy: 0, talk: 0, ...pose };
    this.body.position.y = Math.sin(t * 2.3) * 0.012 + Math.abs(Math.sin(t * 7)) * 0.16 * p.bob;
    this.body.scale.set(1 - 0.04 * p.bob, 1 + 0.04 * p.bob, 1 - 0.04 * p.bob);
    this.head.rotation.z = p.tilt + Math.sin(t * 1.3) * 0.02;
    this.head.rotation.y = p.yaw;
    this.antenna.rotation.z = Math.sin(t * 3.1) * 0.08 - p.tilt * 0.6;
    this.bulb.scale.setScalar(1 + 0.14 * Math.sin(t * 5.2));
    const b = blink(t, 3.6, 0.7);
    for (const e of this.eyes) e.scale.y = (0.12 + 0.88 * b) * (1 - 0.45 * p.happy);
    this.mouth.scale.x = 1 + 0.5 * p.happy + 0.25 * Math.sin(t * 9) * p.talk;
    this.armL.rotation.set(-p.fwdL, 0, -0.14 - p.armL);
    this.armR.rotation.set(-p.fwdR, 0, 0.14 + p.armR);
  }
}
