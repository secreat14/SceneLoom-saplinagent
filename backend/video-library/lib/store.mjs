// 素材库/风格库的本地存储：data/video-studio/library/（Git 忽略，属于用户数据）
import fs from 'node:fs';
import path from 'node:path';
import { APP_ROOT } from '../../../contracts/video-service.mjs';

export const LIB_ROOT = path.join(APP_ROOT, 'data', 'video-studio', 'library');
export const TRASH = path.join(LIB_ROOT, 'trash');

export const readJsonFile = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
export function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
}
/** 移到回收目录（保留可恢复的副本），返回相对 library 的路径 */
export function moveToTrash(abs, kind) {
  if (!fs.existsSync(abs)) return null;
  const dest = path.join(TRASH, kind, new Date().toISOString().replace(/[:.]/g, '-') + '-' + path.basename(abs));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(abs, dest);
  return path.relative(LIB_ROOT, dest);
}
/** 把 library 内的相对路径解析成绝对路径；越界返回 null */
export function insideLib(rel) {
  const abs = path.resolve(LIB_ROOT, rel);
  return abs.startsWith(LIB_ROOT + path.sep) ? abs : null;
}
