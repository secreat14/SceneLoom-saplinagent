// 风格库共享契约：风格 = 一组可替换的视觉参数（调色板、灯光、字体、字幕外观）。
// 纯 ESM、无 Node 依赖：video-library 校验与合并用它，渲染页（scene/style/tokens.js 的 applyStyle）也用它，保证规则唯一。
// 风格只改"颜色、光、字"，不改造型与机位，所以换风格后角色仍是同一套模型。

export const STYLE_ID = /^[a-z][a-z0-9-]{1,39}$/;
export const DEFAULT_STYLE_ID = 'classroom-warm';
const HEX = /^#[0-9a-fA-F]{6}$/;

/** 调色板键：与 scene/style/tokens.js 的 PALETTE 一一对应（分集与资产只能通过这些名字取色） */
export const PALETTE_KEYS = ['bgTop', 'bgBottom', 'floor', 'ink', 'white', 'shell', 'shellShade', 'teal', 'orange', 'yellow', 'pink', 'blue', 'purple', 'green', 'red', 'skin', 'hair', 'screen', 'screenGlow'];
export const PALETTE_LABELS = {
  bgTop: '背景上', bgBottom: '背景下', floor: '地面', ink: '墨色/文字', white: '白', shell: '外壳', shellShade: '外壳阴影',
  teal: '青', orange: '橙', yellow: '黄', pink: '粉', blue: '蓝', purple: '紫', green: '绿', red: '红',
  skin: '肤色', hair: '发色', screen: '屏幕', screenGlow: '屏幕光'
};

/** 数值参数的允许范围 */
const RANGES = {
  'light.hemi.intensity': [0, 5], 'light.key.intensity': [0, 5], 'light.fill.intensity': [0, 5],
  'subtitle.size': [24, 120], 'subtitle.outlineWidth': [0, 12]
};
const COLORS = ['light.hemi.sky', 'light.hemi.ground', 'light.key.color', 'light.fill.color', 'subtitle.primary', 'subtitle.outline'];

const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
function set(o, p, v) { const ks = p.split('.'); let a = o; for (const k of ks.slice(0, -1)) a = a[k] ??= {}; a[ks.at(-1)] = v; }
const clone = (o) => JSON.parse(JSON.stringify(o));

/**
 * 校验一份风格（可以是只写了部分字段的覆盖）。返回错误列表，空数组表示通过。
 * 只认识下列字段，其他字段报错，防止拼写错误被静默忽略。
 */
export function validateStyle(s, { partial = true } = {}) {
  const errors = [];
  if (!s || typeof s !== 'object' || Array.isArray(s)) return ['风格必须是对象'];
  const allowedTop = ['id', 'name', 'description', 'base', 'palette', 'light', 'font', 'subtitle', 'builtin', 'updatedAt'];
  for (const k of Object.keys(s)) if (!allowedTop.includes(k)) errors.push('未知字段：' + k);
  if (s.id !== undefined && !STYLE_ID.test(s.id)) errors.push('id 只能是小写字母开头的字母、数字和 -（2–40 位）');
  if (s.name !== undefined && (typeof s.name !== 'string' || !s.name.trim() || s.name.length > 40)) errors.push('name 需要 1–40 个字符');
  if (s.description !== undefined && (typeof s.description !== 'string' || s.description.length > 200)) errors.push('description 最多 200 个字符');
  if (s.palette !== undefined) {
    if (typeof s.palette !== 'object' || Array.isArray(s.palette)) errors.push('palette 必须是对象');
    else for (const [k, v] of Object.entries(s.palette)) {
      if (!PALETTE_KEYS.includes(k)) errors.push('未知颜色：palette.' + k);
      else if (!HEX.test(v)) errors.push('palette.' + k + ' 必须是 #RRGGBB');
    }
    if (!partial) for (const k of PALETTE_KEYS) if (!s.palette?.[k]) errors.push('缺少颜色：palette.' + k);
  }
  for (const p of COLORS) { const v = get(s, p); if (v !== undefined && !HEX.test(v)) errors.push(p + ' 必须是 #RRGGBB'); }
  for (const [p, [lo, hi]] of Object.entries(RANGES)) {
    const v = get(s, p);
    if (v !== undefined && !(typeof v === 'number' && v >= lo && v <= hi)) errors.push(p + ' 必须在 ' + lo + '–' + hi + ' 之间');
  }
  const fam = get(s, 'font.family');
  if (fam !== undefined && (typeof fam !== 'string' || fam.length > 300 || /[;{}<>]/.test(fam))) errors.push('font.family 不是合法的字体列表');
  for (const [group, keys] of Object.entries({ light: ['hemi', 'key', 'fill'], font: ['family'], subtitle: ['size', 'primary', 'outline', 'outlineWidth'] })) {
    const g = s[group];
    if (g === undefined) continue;
    if (typeof g !== 'object' || Array.isArray(g)) { errors.push(group + ' 必须是对象'); continue; }
    for (const k of Object.keys(g)) if (!keys.includes(k)) errors.push('未知字段：' + group + '.' + k);
    if (group === 'light') for (const k of keys) if (g[k] !== undefined) for (const kk of Object.keys(g[k])) if (!['sky', 'ground', 'intensity', 'color'].includes(kk)) errors.push('未知字段：light.' + k + '.' + kk);
  }
  return errors;
}

/** 只保留风格可控的字段（从 tokens 默认值里抽出"默认风格"用） */
export function pickStyle(src) {
  const out = { palette: {}, light: {}, font: {}, subtitle: {} };
  for (const k of PALETTE_KEYS) if (src.palette?.[k]) out.palette[k] = src.palette[k];
  for (const k of ['hemi', 'key', 'fill']) if (src.light?.[k]) {
    out.light[k] = {};
    for (const kk of ['sky', 'ground', 'color', 'intensity']) if (src.light[k][kk] !== undefined) out.light[k][kk] = src.light[k][kk];
  }
  if (src.font?.family) out.font.family = src.font.family;
  for (const k of ['size', 'primary', 'outline', 'outlineWidth']) if (src.subtitle?.[k] !== undefined) out.subtitle[k] = src.subtitle[k];
  return out;
}

/** 在基础风格上叠加覆盖（深合并，只合并已知字段） */
export function mergeStyle(base, over = {}) {
  const out = clone(pickStyle(base));
  const o = pickStyle(over);
  Object.assign(out.palette, o.palette);
  for (const k of Object.keys(o.light)) out.light[k] = { ...(out.light[k] || {}), ...o.light[k] };
  Object.assign(out.font, o.font);
  Object.assign(out.subtitle, o.subtitle);
  return out;
}

/** 风格指纹：同一风格得到同一字符串，用于判断渲染分段是否需要重做 */
export function styleKey(style) {
  const s = pickStyle(style || {});
  const keys = (o) => (o && typeof o === 'object' ? Object.keys(o).sort().map((k) => [k, keys(o[k])]) : o);
  return JSON.stringify(keys(s));
}
