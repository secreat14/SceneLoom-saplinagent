// 浏览器入口：把"第几集 + 第几帧"变成一张图。所有渲染脚本都只调用这里。
import * as THREE from 'three';
import { createStage } from './stage.js';
import { RENDER, PALETTE, SUBTITLE, FONT, applyStyle, DEFAULT_STYLE } from '../style/tokens.js';
import { ASSETS, makeAssets } from '../assets/index.js';
import { createBoard, setScale } from './build.js';
// episodes.gen.js 由渲染服务在打包前按 scene/episodes/ 目录生成（不入库）
import { EPISODES } from './episodes.gen.js';
import { createSubtitles } from './subtitles.js';

let cur = null;

// timeline 由渲染服务注入（来自 video-studio 生成的时间线），分集代码不再静态 import 时间线文件
window.__init = (ep, w, h, timeline, opt = {}) => {
  if (!EPISODES[ep]) throw new Error('未知分集：' + ep);
  if (!timeline) throw new Error('缺少时间线：' + ep);
  applyStyle(opt.style || null);   // 风格库：先换颜色/灯光/字体，再建场景
  const stage = createStage({ width: w, height: h });
  const episode = EPISODES[ep](stage, timeline);
  // 字幕设置来自时间线（脚本里的 subtitles）；burn 为 false 时不画进画面（成片里另带可开关的字幕轨）
  const subStyle = timeline.subtitleStyle || {};
  const subs = opt.subtitles === false || subStyle.burn === false ? null : createSubtitles(w, h, timeline.subtitles || [], { SUBTITLE, FONT }, subStyle);
  cur = { stage, episode, subs };
  window.__episode = () => cur.episode;
  window.__stage = () => cur.stage;
  // 时间线里的 duration 是保留 3 位小数的值，所以这里必须四舍五入（向上取整会多出 1 帧）
  return { duration: episode.duration, fps: RENDER.fps, frames: Math.round(episode.duration * RENDER.fps) };
};

window.__frame = (i) => {
  cur.stage.update(i / RENDER.fps);
  cur.episode.update(i / RENDER.fps);
  cur.stage.render();
};

// 一帧画面：WebGL 场景 + 字幕叠加（字幕直接画进帧里）
window.__frameData = async (i, type, q) => {
  window.__frame(i);
  if (!cur.subs) return cur.stage.grab(type, q);
  return cur.subs.compose(cur.stage.renderer.domElement, i / RENDER.fps, type, q);
};
window.__episodes = () => Object.keys(EPISODES);
window.__applyStyle = (style) => { applyStyle(style || null); return true; };
window.__defaultStyle = () => DEFAULT_STYLE;

// ---- 一致性校验用：某一帧里的一块区域（按 960×540 坐标裁剪） ----
window.__frameCrop = async (i, x, y, w, h) => {
  window.__frame(i);
  const gl = cur.stage.renderer.domElement;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d', { willReadFrequently: true }).drawImage(gl, x, y, w, h, 0, 0, w, h);
  return c.toDataURL('image/png');
};

// ---- 一致性校验用：单个资产在标准机位下的画面 ----
const ASSET_CAM = { pos: [2.2, 1.9, 5.2], look: [0, 0.8, 0] };
window.__assetFrame = async (name, w, h) => {
  const stage = createStage({ width: w, height: h });
  const a = makeAssets([name])[name];
  if (a.animate) a.animate(0);
  stage.scene.add(a.group);
  stage.setCamera(ASSET_CAM.pos, ASSET_CAM.look);
  stage.render();
  return stage.grab('image/png');
};
window.__assetNames = () => Object.keys(ASSETS);

// ---- 建模检视：单个资产从任意角度渲染（角色 turnaround 用） ----
// opt: { az 方位角, el 俯仰角, dist 距离, lookY 视线高度, pose 姿态, t 时刻, wire 线框模式 }
window.__assetView = async (name, w, h, opt = {}) => {
  const { az = 0.6, el = 0.2, dist = 7.2, lookY = 1.15, pose = null, t = 0, wire = false } = opt;
  const stage = createStage({ width: w, height: h });
  const a = makeAssets([name])[name];
  if (a.animate) a.animate(t, pose || {});
  stage.scene.add(a.group);
  if (wire) {
    // 线框模式只替换这一个实例上的材质引用，不改动全局共享的材质
    const wm = new THREE.MeshBasicMaterial({ color: PALETTE.ink, wireframe: true, transparent: true, opacity: 0.55 });
    a.group.traverse((o) => { if (o.isMesh && o.material && !o.material.map) o.material = wm; });
  }
  stage.setCamera(
    [Math.sin(az) * Math.cos(el) * dist, lookY + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist],
    [0, lookY, 0]
  );
  stage.render();
  return stage.grab('image/png');
};

// ---- 资产总览图 ----
window.__modelSheet = async (w, h) => {
  const stage = createStage({ width: w, height: h });
  const names = Object.keys(ASSETS);
  const cols = 4, rows = Math.ceil(names.length / cols);
  names.forEach((name, i) => {
    const a = makeAssets([name])[name];
    if (a.animate) a.animate(0);
    const cx = ((i % cols) - (cols - 1) / 2) * 5.2;
    const cz = ((rows - 1) / 2 - Math.floor(i / cols)) * 7.5;
    a.group.position.set(cx, 0, cz);
    stage.scene.add(a.group);
    const label = createBoard({ lines: [{ text: ASSETS[name].label, size: 1, color: PALETTE.white }], size: 0.42, bg: PALETTE.ink, radius: 1, pad: [0.6, 0.3] });
    label.position.set(cx, 0.2, cz + 1.35);
    stage.scene.add(label);
  });
  stage.setCamera([0, 16, 26], [0, 0.5, -1]);
  stage.render();
  return stage.grab('image/png');
};
