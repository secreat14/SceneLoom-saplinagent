// 镜头 summary-2（s4–s5）：下一集预告——它是怎么学习的？
// 外壳负责机器人挥手告别；这里放预告卡和两个编号小包。
import * as THREE from 'three';
import { show } from '../../../engine/anim.js';
import { setScale, slab, createBoard } from '../../../engine/build.js';
import { makeAssets, createPill } from '../../../assets/index.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'summary-2', lines: ['s4', 's5'] };

export function build({ scene, k }) {
  const next = new THREE.Group();
  next.position.set(0, 3.3, 0.3);
  scene.add(next);
  next.add(slab(7.8, 2.3, 0.18, 0.45, PALETTE.white));
  const nextTag = createPill('下一集', PALETTE.purple, 0.36);
  nextTag.position.set(-2.8, 1.15, 0.13);
  const nextText = createBoard({ lines: [{ text: '它是怎么学习的？', size: 1 }], size: 0.56, pad: [0.3, 0.2] });
  nextText.position.set(0, -0.15, 0.13);
  next.add(nextTag, nextText);
  const teaser = makeAssets(['parcel']).parcel;
  teaser.group.position.set(-0.6, 0, 1.3);
  const teaser2 = makeAssets(['parcel']).parcel;
  teaser2.group.position.set(0.6, 0, 1.3);
  scene.add(teaser.group, teaser2.group);
  return {
    update(t) {
      setScale(next, show(t, k.tNext + 0.15, k.END + 1));
      setScale(teaser.group, show(t, k.tNext + 0.4, k.END + 1));
      setScale(teaser2.group, show(t, k.tNext + 0.55, k.END + 1));
      teaser.animate(t, { num: 1 });
      teaser2.animate(t, { num: 2 });
    }
  };
}
