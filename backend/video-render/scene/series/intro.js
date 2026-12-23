// 片头卡：系列名 + 集数徽章 + 本集标题 + 本季进度点。每集同一张卡，只换文字。
import * as THREE from 'three';
import { PALETTE, SERIES } from '../style/tokens.js';
import { slab, mesh, sphere, G, M, createBoard, setScale } from '../engine/build.js';
import { show } from '../engine/anim.js';

export function createIntro(timeline, tOut) {
  const group = new THREE.Group();
  const card = new THREE.Group();
  card.position.set(0, 2.35, 0.6);
  group.add(card);
  card.add(slab(8.6, 4.0, 0.18, 0.5, PALETTE.white));
  const badge = createBoard({ lines: [{ text: String(timeline.episode), color: PALETTE.white, size: 1.5 }], size: 0.62, bg: PALETTE.orange, radius: 2, pad: [0.3, 0.3], fixed: [1.75, 1.75] });
  badge.position.set(-2.85, 0.25, 0.13);
  const sName = createBoard({ lines: [{ text: SERIES.name, color: PALETTE.teal, size: 1 }], size: 0.42, align: 'left', pad: [0, 0.2] });
  sName.position.set(-1.6 + sName.userData.w / 2, 0.95, 0.13);
  const sTitle = createBoard({ lines: [{ text: timeline.title, color: PALETTE.ink, size: 1 }], size: 0.74, align: 'left', pad: [0, 0.2] });
  // 标题太长时等比缩小，保证不超出卡片右边缘（全季标题长度不一；取自旧作《计算机素养课》同名文件，2026-12-11）
  const TITLE_MAX_W = 5.5;
  const titleK = Math.min(1, TITLE_MAX_W / sTitle.userData.w);
  sTitle.scale.setScalar(titleK);
  sTitle.position.set(-1.6 + (sTitle.userData.w * titleK) / 2, -0.05, 0.13);
  card.add(badge, sName, sTitle);
  for (let i = 0; i < SERIES.total; i++) {
    const cur = i === timeline.episode - 1;
    card.add(mesh(sphere(cur ? 0.15 : 0.1, 24, 16), cur ? G(PALETTE.orange) : M(PALETTE.shellShade), (i - (SERIES.total - 1) / 2) * 0.44, -1.35, 0.14));
  }
  return {
    group,
    update(t) { setScale(group, show(t, 0.15, tOut, 0.5, 0.3)); }
  };
}
