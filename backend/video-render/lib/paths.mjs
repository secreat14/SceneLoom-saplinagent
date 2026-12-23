// 路径约定：本服务只读写 scene/（分集与资产源码）、自身缓存，以及 video-studio 交给它的分集数据目录。
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SERVICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APP_ROOT = path.resolve(SERVICE, '..', '..');
export const SCENE = path.join(SERVICE, 'scene');
export const CACHE = path.join(APP_ROOT, '.cache', 'video-render');
// 分集数据根目录（共享契约：由 video-studio 管理，见 backend/video-studio/CONTRACT.md）
export const DATA_ROOT = path.join(APP_ROOT, 'data', 'video-studio');
export const LOG_DIR = path.join(APP_ROOT, 'logs', 'video-render');

/** 只接受 data/video-studio/ 之内的路径，防止接口被用来读写任意文件 */
export function insideData(p) {
  if (typeof p !== 'string' || !p) return null;
  const abs = path.resolve(DATA_ROOT, p);
  return abs === DATA_ROOT || abs.startsWith(DATA_ROOT + path.sep) ? abs : null;
}
