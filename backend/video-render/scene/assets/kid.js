// 孩子（主角之二）：负责提问。圆润积木风，和机器人同一套比例与配色。
import * as THREE from 'three';
import { M, G, mesh, rbox, capsule, sphere, blobShadow } from '../engine/build.js';
import { PALETTE } from '../style/tokens.js';
import { blink } from '../engine/anim.js';

export class Kid {
  constructor() {
    const g = (this.group = new THREE.Group());
    for (const sx of [-1, 1]) {
      g.add(mesh(capsule(0.115, 0.26), PALETTE.ink, sx * 0.16, 0.3, 0));
      g.add(mesh(rbox(0.24, 0.15, 0.36, 0.07), PALETTE.white, sx * 0.16, 0.075, 0.05));
    }
    this.body = new THREE.Group();
    this.body.position.y = 0.46;
    g.add(this.body);
    this.body.add(mesh(capsule(0.31, 0.3), PALETTE.orange, 0, 0.36, 0));
    this.body.add(mesh(rbox(0.3, 0.16, 0.08, 0.06), PALETTE.yellow, 0, 0.3, 0.27));

    this.head = new THREE.Group();
    this.head.position.set(0, 0.74, 0);
    this.body.add(this.head);
    const face = mesh(sphere(0.41), PALETTE.skin, 0, 0.38, 0);
    face.scale.set(1, 0.96, 0.96);
    this.head.add(face);
    const hair = mesh(new THREE.SphereGeometry(0.44, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), PALETTE.hair, 0, 0.4, -0.02);
    hair.rotation.x = -0.42;
    this.head.add(hair);
    this.head.add(mesh(sphere(0.1), PALETTE.hair, 0.02, 0.83, 0.06));
    for (const sx of [-1, 1]) {
      this.head.add(mesh(sphere(0.07), PALETTE.skin, sx * 0.4, 0.36, 0));
      const cheek = mesh(sphere(0.06), G(PALETTE.pink), sx * 0.25, 0.27, 0.3);
      cheek.scale.set(1, 0.7, 0.3);
      this.head.add(cheek);
    }
    this.eyes = [-1, 1].map((sx) => {
      const e = mesh(sphere(0.048), G(PALETTE.ink), sx * 0.145, 0.4, 0.375);
      e.scale.set(1, 1.15, 0.5);
      this.head.add(e);
      return e;
    });
    this.mouth = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 8, 20, Math.PI), G(PALETTE.ink));
    this.mouth.rotation.z = Math.PI;
    this.mouth.position.set(0, 0.31, 0.385);
    this.head.add(this.mouth);

    this.armL = this._arm(-1);
    this.armR = this._arm(1);
    g.add(blobShadow(1.5, 1.2));
  }

  _arm(sx) {
    const p = new THREE.Group();
    p.position.set(sx * 0.34, 0.56, 0);
    p.add(mesh(capsule(0.09, 0.28), PALETTE.orange, 0, -0.2, 0));
    p.add(mesh(sphere(0.095), PALETTE.skin, 0, -0.42, 0));
    this.body.add(p);
    return p;
  }

  /** pose 与 Robot 相同 */
  animate(t, pose = {}) {
    const p = { armL: 0, armR: 0, fwdL: 0, fwdR: 0, tilt: 0, yaw: 0, bob: 0, happy: 0, talk: 0, ...pose };
    this.body.position.y = 0.46 + Math.sin(t * 2.0 + 1) * 0.01 + Math.abs(Math.sin(t * 7)) * 0.16 * p.bob;
    this.body.scale.set(1 - 0.03 * p.bob, 1 + 0.03 * p.bob, 1 - 0.03 * p.bob);
    this.head.rotation.z = p.tilt + Math.sin(t * 1.1 + 2) * 0.025;
    this.head.rotation.y = p.yaw;
    const b = blink(t, 3.1, 1.9);
    for (const e of this.eyes) e.scale.y = 1.15 * (0.12 + 0.88 * b) * (1 - 0.5 * p.happy);
    this.mouth.scale.setScalar(1 + 0.35 * p.happy + 0.2 * Math.sin(t * 9) * p.talk);
    this.armL.rotation.set(-p.fwdL, 0, -0.16 - p.armL);
    this.armR.rotation.set(-p.fwdR, 0, 0.16 + p.armR);
  }
}
