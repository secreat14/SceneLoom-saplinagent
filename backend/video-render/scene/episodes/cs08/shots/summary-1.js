// 镜头 summary-1（s1–s2）：三把锁——密码、验证码、不乱点链接；三步——停一下、想一想、核对一下
// 外壳负责两位主角欢呼；这里放“带走一句话”卡片和从左到右依次弹出的三步标签。
import * as THREE from 'three';
import { show } from '../../../engine/anim.js';
import { setScale, slab, createBoard } from '../../../engine/build.js';
import { createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'summary-1', lines: ['s1', 's2'] };

export function build({ scene, L, k }) {
  const take = new THREE.Group();
  take.position.set(0, 2.75, 0.3);
  scene.add(take);
  take.add(slab(8.0, 3.0, 0.18, 0.45, PALETTE.white));
  const takeTag = createPill('带走一句话', PALETTE.orange, 0.36);
  takeTag.position.set(-2.6, 1.5, 0.13);
  const takeText = createBoard({ lines: [{ text: '三把锁：', size: 0.9 }, { text: '密码、验证码、不乱点链接。', size: 0.9, color: PALETTE.teal }], size: 0.52, pad: [0.3, 0.2] });
  takeText.position.set(0, -0.2, 0.13);
  take.add(takeTag, takeText);
  const sumPills = [['停一下', PALETTE.blue, L.at('s2', '停一下')], ['想一想', PALETTE.orange, L.at('s2', '想一想')], ['核对一下', PALETTE.teal, L.at('s2', '核对一下')]].map(([text, color, a], i) => {
    const p = createPill(text, color, 0.36);
    p.position.set((i - 1) * 2.3, 0.72, 0.3);
    scene.add(p);
    return { p, a };
  });
  return {
    update(t) {
      setScale(take, show(t, k.tTake, k.tNext));
      sumPills.forEach(({ p, a }) => setScale(p, show(t, a, k.tNext, 0.35, 0.28)));
    }
  };
}
