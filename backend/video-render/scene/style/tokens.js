// 全季唯一的风格来源。
// 分集文件（episodes/*.js）禁止出现颜色字面量、材质、灯光与相机参数，
// 只能引用这里与 assets/ 里的东西 —— 这是"8 集看起来是同一套"的第一道保障。
// 帧率、画幅、五段结构、片头时长来自共享契约 contracts/video-episode.mjs（全局唯一）
import { FPS, FORMATS, SEGMENTS, INTRO_SECONDS } from '../../../../contracts/video-episode.mjs';
export { FORMATS, SEGMENTS };
import { pickStyle, mergeStyle } from '../../../../contracts/video-style.mjs';

export const RENDER = { width: 1920, height: 1080, fps: FPS };

// 画幅：横屏 16:9 为基准构图；竖屏 9:16 保持与横屏相同的水平视野，上下自然多出天空与地面。
export const BASE_ASPECT = 16 / 9;

export const SERIES = { name: '计算机素养课', total: 8, intro: INTRO_SECONDS };

export const PALETTE = {
  bgTop: '#FFF7EC', bgBottom: '#F6E7D2',
  floor: '#F1E2C8',
  ink: '#26324A', white: '#FFFFFF',
  shell: '#F4F7FA', shellShade: '#D9E2EA',
  teal: '#2BB3A3', orange: '#FF8A3D', yellow: '#FFD166',
  pink: '#FF7A9C', blue: '#4C8DF6', purple: '#8E7CF0', green: '#58C97A', red: '#F25F5C',
  skin: '#FFD8B5', hair: '#3B2F2A',
  screen: '#1E2942', screenGlow: '#7CF3E6'
};

export const FONT = {
  family: '"Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
  canvasPx: 128
};

export const CAMERA = { fov: 30, near: 0.1, far: 200 };

// 竖屏机位（2026-12-10）：在横屏机位的基础上把相机往前推（dolly < 1 放大）、抬高（lift，俯视更多地面，
// 让横向排开的场景在竖直方向占更多画面），视线点下移 lookDrop。横屏不受影响。
export const PORTRAIT_CAMERA = { dolly: 0.96, lift: 4.5, lookDrop: 0.4 };

export const LIGHT = {
  hemi: { sky: '#FFFFFF', ground: '#F1DFC4', intensity: 2.1 },
  key: { color: '#FFF3DC', intensity: 1.5, position: [7, 12, 9] },
  fill: { color: '#DCEBFF', intensity: 0.45, position: [-9, 6, 7] }
};

// 字幕在渲染页里直接画进画面（不依赖 ffmpeg 的 libass）。尺寸按画面短边的比例换算。
// baseline：字幕最后一行基线距画面顶部的比例；maxWidth：单行最大宽度占画面宽度的比例；scale：字号倍数。
export const SUBTITLE = {
  font: 'Noto Sans CJK SC', size: 56, primary: '#FFFFFF', outline: '#26324A', outlineWidth: 4.5, marginV: 58,
  layout: { landscape: { baseline: 0.946, maxWidth: 0.86, scale: 1 }, portrait: { baseline: 0.80, maxWidth: 0.86, scale: 1.3 } }
};


// ---------- 风格库接入 ----------
// 上面的值就是默认风格（风格库里的 classroom-warm）。渲染服务在建场景前调用 applyStyle(风格)，
// 把颜色、灯光、字体、字幕外观换掉；造型、尺寸、机位不变，所以换风格后仍是同一套角色。
// 材质缓存按颜色值作键，替换调色板后新建的材质自然取新颜色。
export const DEFAULT_STYLE = JSON.parse(JSON.stringify(pickStyle({ palette: PALETTE, light: LIGHT, font: FONT, subtitle: SUBTITLE })));
export function applyStyle(style) {
  const s = mergeStyle(DEFAULT_STYLE, style || {});
  Object.assign(PALETTE, s.palette);
  for (const k of ['hemi', 'key', 'fill']) Object.assign(LIGHT[k], s.light[k] || {});
  if (s.font.family) FONT.family = s.font.family;
  Object.assign(SUBTITLE, s.subtitle);
  return s;
}
