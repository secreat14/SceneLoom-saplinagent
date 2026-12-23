// 时间函数：全部是 t 的纯函数。
// 画面状态只由 t 决定，不依赖上一帧 —— 所以任意一帧都能单独渲染、结果完全一致（可断点续渲、可校验）。
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, p) => a + (b - a) * p;
export const prog = (t, start, dur) => clamp((t - start) / dur);

export const easeOut = (x) => 1 - Math.pow(1 - x, 3);
export const easeIn = (x) => x * x * x;
export const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const easeOutBack = (x, s = 1.70158) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);

/** 弹出：0 → 1（带一点回弹） */
export const pop = (t, start, dur = 0.45) => (t < start ? 0 : easeOutBack(prog(t, start, dur)));
/** 收起：1 → 0 */
export const hide = (t, start, dur = 0.28) => (t < start ? 1 : 1 - easeIn(prog(t, start, dur)));
/** 在 [inAt, outAt] 之间可见 */
export const show = (t, inAt, outAt = Infinity, inDur = 0.45, outDur = 0.28) => Math.min(pop(t, inAt, inDur), hide(t, outAt, outDur));
/** 一次性的鼓一下：0 → 1 → 0 */
export const bump = (t, start, dur = 0.5) => {
  const p = (t - start) / dur;
  return p <= 0 || p >= 1 ? 0 : Math.sin(Math.PI * p) * (1 - 0.35 * p);
};
/** 左右晃一下后归零 */
export const wobble = (t, start, dur = 0.6) => {
  const p = (t - start) / dur;
  return p <= 0 || p >= 1 ? 0 : Math.sin(p * Math.PI * 5) * (1 - p);
};
/** 区间窗口：inAt 淡入、outAt 淡出 */
export const span = (t, inAt, outAt, fadeIn = 0.25, fadeOut = 0.3) =>
  Math.min(clamp((t - inAt) / fadeIn), clamp((outAt - t) / fadeOut));

/** 保持-过渡关键帧：keys = [[时刻, 值], ...]，到达每个时刻后用 dur 秒从上一个值过渡到新值 */
export const kf = (t, keys, dur = 0.8, ease = easeInOut) => {
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1][0] <= t) i++;
  const cur = keys[i][1];
  if (i === 0) return cur;
  const p = ease(prog(t, keys[i][0], dur));
  if (p >= 1) return cur;
  const prev = keys[i - 1][1];
  return Array.isArray(cur) ? cur.map((c, k) => lerp(prev[k], c, p)) : lerp(prev, cur, p);
};

/** 眨眼：返回眼睛张开程度 0..1 */
export const blink = (t, period = 3.4, offset = 0) => {
  const p = (((t + offset) % period) + period) % period;
  return p < 0.16 ? 1 - Math.sin((Math.PI * p) / 0.16) : 1;
};
