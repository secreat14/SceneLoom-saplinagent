// 全季通用的六个机位：片头 + 五种段落角色（问题、概念、例子、误解、总结）。每集同一套镜头语言。
export const CAM = {
  intro: { pos: [0, 2.3, 14.5], look: [0, 2.2, 0] },
  question: { pos: [-0.2, 2.4, 11.5], look: [-0.2, 1.95, 0] },
  concept: { pos: [0, 3.4, 15.8], look: [0, 1.5, 0] },
  example: { pos: [0, 3.0, 13.2], look: [0, 1.3, 0] },
  misconception: { pos: [0, 2.4, 11.8], look: [0, 2.0, 0] },
  summary: { pos: [0, 2.5, 13.6], look: [0, 2.0, 0] }
};

/**
 * 按时间线生成机位关键帧：进入每一段时，用 1.1 秒从上一段的机位平滑移过去。
 * 段落按画面角色（role：question/concept/example/misconception/summary）取机位，任何教学结构模板都适用；
 * 老时间线没有 role 时按段落 id 取。
 */
export function cameraKeys(tl) {
  const key = (t, cam) => [t, [...cam.pos, ...cam.look]];   // 展平成 [x, y, z, lx, ly, lz]，便于在两个机位之间插值
  return [key(0, CAM.intro), ...tl.segments.map((s) => key(s.start, CAM[s.role || s.id] || CAM.concept))];
}

/** 轻微的呼吸感漂移（时间的纯函数） */
export function drift(pos, t) {
  return [pos[0] + Math.sin(t * 0.31) * 0.12, pos[1] + Math.sin(t * 0.23) * 0.05, pos[2]];
}
