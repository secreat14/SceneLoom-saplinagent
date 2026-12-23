// HUD：左上段落进度条（按这一集的教学结构模板，默认 问题/概念/例子/误解/总结）+ 右上本季进度点。每集一样。
import * as THREE from 'three';
import { SERIES } from '../style/tokens.js';
import { hudify, setScale } from '../engine/build.js';
import { pop } from '../engine/anim.js';
import { SegmentBar, createDots } from '../assets/props.js';

export function createHud(hud, timeline, frame = { halfW: 4.76, halfH: 2.68 }) {
  const group = new THREE.Group();
  // 英文分集（脚本 lang: 'en'）用段落的英文名
  const bar = new SegmentBar(timeline.segments.map((s) => (timeline.lang === 'en' && s.labelEn) || s.label));
  // 竖屏：手机上看，HUD 放大 1.7 倍，并离顶部多留一点（避开手机状态栏和平台按钮）
  const k = frame.aspect && frame.aspect < 1 ? 1.7 : 1;
  const x = frame.halfW - 0.3, y = frame.halfH - 0.35 * k - (k > 1 ? 0.6 : 0);
  bar.group.scale.setScalar(k);
  bar.group.position.set(-x, y, 0);
  const dots = createDots(timeline.episode - 1, SERIES.total, 0.15);
  dots.scale.setScalar(k);
  dots.position.set(x - dots.userData.w * k / 2, y, 0);
  group.add(bar.group, dots);
  hudify(group);
  hud.add(group);
  const starts = timeline.segments.map((s) => s.start);
  return {
    update(t) {
      setScale(group, pop(t, starts[0] + 0.1, 0.5));
      const si = starts.findLastIndex((s0) => t >= s0);
      bar.set(si, t, si >= 0 ? starts[si] : 0);
    }
  };
}
