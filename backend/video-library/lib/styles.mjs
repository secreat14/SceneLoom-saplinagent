// 风格库：内置风格（随应用发布，只读）+ 用户风格（data/video-studio/library/styles/，可编辑）。
// 风格是对 classroom-warm（= 渲染服务的默认 tokens）的叠加覆盖，可以层层继承（base）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ServiceError, callPeer } from '../../../contracts/video-service.mjs';
import { STYLE_ID, DEFAULT_STYLE_ID, validateStyle, mergeStyle, PALETTE_KEYS } from '../../../contracts/video-style.mjs';
import { LIB_ROOT, writeJsonAtomic, readJsonFile, moveToTrash } from './store.mjs';

const PRESETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'presets');
export const STYLES_DIR = path.join(LIB_ROOT, 'styles');

let defaultCache = null;
/** 默认风格的真实取值来自渲染服务（scene/style/tokens.js），保证"默认风格"与画面代码一致 */
export async function defaultStyle() {
  if (!defaultCache) defaultCache = (await callPeer('video-render', 'GET', '/style/default')).style;
  return defaultCache;
}

function builtins() {
  const out = { [DEFAULT_STYLE_ID]: { id: DEFAULT_STYLE_ID, name: '暖色课堂', description: '奶油暖底、圆润配色（第 1 集使用的默认风格）。', builtin: true } };
  for (const f of fs.readdirSync(PRESETS).filter((f) => f.endsWith('.json'))) {
    const s = readJsonFile(path.join(PRESETS, f), null);
    if (s && STYLE_ID.test(s.id)) out[s.id] = { ...s, builtin: true };
  }
  return out;
}
function userStyles() {
  if (!fs.existsSync(STYLES_DIR)) return {};
  const out = {};
  for (const f of fs.readdirSync(STYLES_DIR).filter((f) => f.endsWith('.json'))) {
    const s = readJsonFile(path.join(STYLES_DIR, f), null);
    if (s && STYLE_ID.test(s.id) && f === s.id + '.json') out[s.id] = { ...s, builtin: false };
  }
  return out;
}
const all = () => ({ ...userStyles(), ...builtins() });   // 内置优先，用户不能覆盖内置 id

export function getDef(id) {
  if (!STYLE_ID.test(id || '')) throw new ServiceError('INVALID_STYLE_ID', '风格 id 无效：' + id, 400);
  const s = all()[id];
  if (!s) throw new ServiceError('STYLE_NOT_FOUND', '风格不存在：' + id, 404);
  return s;
}

/** 解析出完整风格（逐层套 base，最多 6 层，防止循环） */
export async function resolve(id, depth = 0) {
  if (depth > 6) throw new ServiceError('STYLE_CYCLE', '风格继承层数过多或存在循环：' + id, 400);
  const def = getDef(id);
  if (id === DEFAULT_STYLE_ID) return mergeStyle(await defaultStyle(), {});
  const base = await resolve(def.base || DEFAULT_STYLE_ID, depth + 1);
  return mergeStyle(base, def);
}

export async function list() {
  const out = [];
  for (const s of Object.values(all())) {
    let swatch = [];
    try { const r = await resolve(s.id); swatch = ['bgTop', 'floor', 'ink', 'teal', 'orange', 'yellow', 'pink', 'blue'].map((k) => r.palette[k]); } catch { /* 解析失败时不给色块 */ }
    out.push({ id: s.id, name: s.name, description: s.description || '', base: s.id === DEFAULT_STYLE_ID ? null : s.base || DEFAULT_STYLE_ID, builtin: s.builtin, updatedAt: s.updatedAt || null, swatch });
  }
  out.sort((a, b) => (a.builtin === b.builtin ? a.name.localeCompare(b.name, 'zh') : a.builtin ? -1 : 1));
  return { styles: out, defaultId: DEFAULT_STYLE_ID, paletteKeys: PALETTE_KEYS };
}

/** 保存用户风格（新建或覆盖）；内置风格只读 */
export async function save(id, body) {
  if (!STYLE_ID.test(id || '')) throw new ServiceError('INVALID_STYLE_ID', '风格 id 只能是小写字母开头的字母、数字和 -（2–40 位）', 400);
  if (builtins()[id]) throw new ServiceError('STYLE_READONLY', '内置风格不能修改，请先复制一份', 403);
  const s = { ...body, id };
  delete s.builtin; delete s.updatedAt;
  const errors = validateStyle(s);
  if (!s.name) errors.push('需要 name');
  if (errors.length) throw new ServiceError('INVALID_STYLE', '风格有 ' + errors.length + ' 处问题', 400, { errors });
  const base = s.base || DEFAULT_STYLE_ID;
  if (base === id) throw new ServiceError('STYLE_CYCLE', '风格不能以自己为基础', 400);
  getDef(base);
  const stored = { ...s, base, updatedAt: new Date().toISOString() };
  fs.mkdirSync(STYLES_DIR, { recursive: true });
  writeJsonAtomic(path.join(STYLES_DIR, id + '.json'), stored);
  try { await resolve(id); }
  catch (e) { fs.rmSync(path.join(STYLES_DIR, id + '.json'), { force: true }); throw e; }
  return { style: { ...stored, builtin: false }, resolved: await resolve(id) };
}

/** 复制任意风格为一个新的用户风格（把解析后的完整取值写进去，之后与原风格脱钩） */
export async function duplicate(id, { id: newId, name }) {
  const src = getDef(id);
  if (all()[newId]) throw new ServiceError('STYLE_EXISTS', '风格已存在：' + newId, 409);
  const resolved = await resolve(id);
  return save(newId, { name: name || src.name + ' 副本', description: src.description || '', base: DEFAULT_STYLE_ID, ...resolved });
}

/** 删除用户风格：移到回收目录，不直接删除 */
export function remove(id) {
  const def = getDef(id);
  if (def.builtin) throw new ServiceError('STYLE_READONLY', '内置风格不能删除', 403);
  const dependents = Object.values(userStyles()).filter((s) => s.base === id).map((s) => s.id);
  if (dependents.length) throw new ServiceError('STYLE_IN_USE', '以下风格以它为基础，请先修改它们：' + dependents.join(', '), 409, { dependents });
  const trashed = moveToTrash(path.join(STYLES_DIR, id + '.json'), 'styles');
  return { deleted: id, trashed };
}
