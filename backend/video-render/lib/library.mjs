// 素材库支撑：资产目录、资产缩略图（可套风格）、"模型包"的导出与恢复。
// 模型包 = 场景里所有建模相关源码（资产、全季共用模块、风格、分集编排、资产指纹基线），
// 由 video-library 保存为快照，保证所有建模素材都能存档、回看与恢复。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SCENE } from './paths.mjs';
import { bundle } from './bundle.mjs';
import { openPage, dataUrlBytes } from './browser.mjs';

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const FILE = /^[A-Za-z0-9_-]+\.(js|json)$/;
// 分集目录可以有子目录（镜头文件：ep01/index.js、ep01/shots/question-1.js），最多三层
const NESTED = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+){0,2}\.(js|json)$/;
const okName = (def, f) => (def.nested ? NESTED : FILE).test(f);
const MAX_FILE = 512 * 1024;

/** 模型包分组：目录分组只收 .js/.json 源码文件 */
export const PACK_GROUPS = {
  assets: { dir: 'assets', label: '资产（角色与道具）' },
  series: { dir: 'series', label: '全季共用（主角、机位、片头、HUD）' },
  style: { dir: 'style', label: '风格参数（tokens）' },
  episodes: { dir: 'episodes', label: '分集画面编排', nested: true },
  lock: { file: 'assets.lock.json', label: '资产指纹基线' }
};

/** 资产目录：从注册表源码解析名字、中文名、类名和源文件 */
export function assetCatalog() {
  const src = fs.readFileSync(path.join(SCENE, 'assets', 'index.js'), 'utf8');
  const fileOf = {};
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*'\.\/([\w-]+\.js)'/g)) for (const c of m[1].split(',')) fileOf[c.trim()] = m[2];
  const block = src.slice(src.indexOf('export const ASSETS'), src.indexOf('};', src.indexOf('export const ASSETS')));
  const items = [];
  for (const m of block.matchAll(/^\s*([A-Za-z_][\w]*)\s*:\s*\{\s*label:\s*'([^']*)'\s*,\s*create:\s*\(\)\s*=>\s*new\s+(\w+)\(/gm)) {
    const file = fileOf[m[3]] || null;
    const abs = file ? path.join(SCENE, 'assets', file) : null;
    items.push({ name: m[1], label: m[2], className: m[3], file: file ? 'assets/' + file : null, bytes: abs && fs.existsSync(abs) ? fs.statSync(abs).size : null });
  }
  // 注册表直接 import 的文件（资产文件和通用构件 props.js）都算已登记
  const files = fs.readdirSync(path.join(SCENE, 'assets')).filter((f) => FILE.test(f)).map((f) => ({ file: 'assets/' + f, bytes: fs.statSync(path.join(SCENE, 'assets', f)).size, registered: items.some((i) => i.file === 'assets/' + f) || f === 'index.js' || src.includes("'./" + f + "'") }));
  return { assets: items, files };
}

// ---------- 单个资产的源码（素材快照按资产保存，2026-12-11） ----------
const ASSET_NAME = /^[a-z][a-z0-9_]{0,30}$/;
const LOCK = () => path.join(SCENE, 'assets.lock.json');
const readLock = () => { try { return JSON.parse(fs.readFileSync(LOCK(), 'utf8')); } catch { return null; } };
const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });
function assetEntry(name, cat = assetCatalog()) {
  if (!ASSET_NAME.test(name || '')) throw err('INVALID_ASSET', '素材名无效：' + name);
  const a = cat.assets.find((x) => x.name === name);
  if (!a) throw err('ASSET_NOT_FOUND', '没有这个素材：' + name);
  if (!a.file || !fs.existsSync(path.join(SCENE, a.file))) throw err('ASSET_FILE_MISSING', '找不到素材的源文件：' + name);
  return a;
}
const sharedWith = (a, cat) => cat.assets.filter((b) => b.file === a.file && b.name !== a.name).map((b) => b.name);

/** 每个资产源文件的指纹（不含内容），用于判断哪些资产改过 */
export function assetSources() {
  const cat = assetCatalog();
  const lock = readLock()?.assets || {};
  const out = {};
  for (const a of cat.assets) {
    if (!a.file || !fs.existsSync(path.join(SCENE, a.file))) continue;
    const c = fs.readFileSync(path.join(SCENE, a.file), 'utf8');
    out[a.name] = { file: a.file, sha256: sha(c), bytes: Buffer.byteLength(c), lock: lock[a.name] || null, shared: sharedWith(a, cat) };
  }
  return { assets: out };
}

/** 一个资产的源文件全文、指纹、指纹基线里的渲染指纹，以及同一文件里的其他资产 */
export function assetSource(name) {
  const cat = assetCatalog();
  const a = assetEntry(name, cat);
  const content = fs.readFileSync(path.join(SCENE, a.file), 'utf8');
  return { name, label: a.label, file: a.file, content, sha256: sha(content), bytes: Buffer.byteLength(content), lock: readLock()?.assets?.[name] ?? null, shared: sharedWith(a, cat) };
}

/**
 * 写回一个资产的源文件（素材快照恢复用）。file 必须是它现在的源文件；lock 给出时同时写回指纹基线里这个资产的一项。
 * 写完必须能打包，否则撤回。
 */
export async function writeAssetSource(name, { file, content, lock } = {}, onLog = () => {}) {
  const a = assetEntry(name);
  if (typeof content !== 'string' || !content.trim() || content.length > MAX_FILE) throw err('INVALID_SOURCE', '源码为空或过大');
  if (file && file !== a.file) throw err('ASSET_FILE_MOVED', '素材现在的源文件是 ' + a.file + '，快照里是 ' + file + '，不能直接恢复');
  const abs = path.join(SCENE, a.file);
  const before = fs.readFileSync(abs, 'utf8');
  const lockBefore = fs.existsSync(LOCK()) ? fs.readFileSync(LOCK(), 'utf8') : null;
  const write = (f, c) => { const tmp = path.join(path.dirname(f), '.' + path.basename(f) + '.tmp'); fs.writeFileSync(tmp, c); fs.renameSync(tmp, f); };
  write(abs, content);
  if (typeof lock === 'string' && /^[0-9a-f]{64}$/.test(lock) && lockBefore) {
    const lk = JSON.parse(lockBefore);
    if (lk.assets && lk.assets[name] !== lock) { lk.assets[name] = lock; write(LOCK(), JSON.stringify(lk, null, 2) + '\n'); }
  }
  try { await bundle(); }
  catch (error) {
    write(abs, before);
    if (lockBefore !== null) write(LOCK(), lockBefore);
    throw err('RESTORE_BROKEN', '恢复后的源码无法打包，已撤回：' + String(error.message).slice(0, 300));
  }
  onLog('已恢复素材 ' + name + '（' + a.file + '）');
  return { name, file: a.file, sha256: sha(content) };
}

function readGroup(g) {
  const def = PACK_GROUPS[g];
  if (def.file) {
    const abs = path.join(SCENE, def.file);
    return fs.existsSync(abs) ? { [def.file]: fs.readFileSync(abs, 'utf8') } : {};
  }
  const dir = path.join(SCENE, def.dir);
  const out = {};
  for (const f of listFiles(def).sort()) {
    if (def.dir === 'engine' && f === 'episodes.gen.js') continue;
    out[f] = fs.readFileSync(path.join(dir, f), 'utf8');
  }
  return out;
}

/** 分组目录里的源码文件（相对路径，用 / 分隔） */
function listFiles(def) {
  const root = path.join(SCENE, def.dir);
  const out = [];
  const walk = (dir, rel, depth) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory() && def.nested && depth < 2) walk(path.join(dir, e.name), r, depth + 1);
      else if (e.isFile() && okName(def, r)) out.push(r);
    }
  };
  walk(root, '', 0);
  return out;
}

/** 导出当前模型包 */
export function exportPack() {
  const groups = {};
  const hashes = {};
  for (const g of Object.keys(PACK_GROUPS)) {
    groups[g] = readGroup(g);
    for (const [f, c] of Object.entries(groups[g])) hashes[g + '/' + f] = sha(c);
  }
  return { schemaVersion: 1, createdAt: new Date().toISOString(), groups, hashes, packHash: sha(JSON.stringify(hashes)) };
}

/** 校验一个模型包的结构与文件名，返回错误列表 */
export function validatePack(pack, only) {
  const errors = [];
  if (!pack || pack.schemaVersion !== 1 || typeof pack.groups !== 'object') return ['不是有效的模型包（schemaVersion 1）'];
  for (const g of only) {
    const files = pack.groups[g];
    if (!files || typeof files !== 'object') { errors.push('模型包缺少分组：' + g); continue; }
    for (const [f, c] of Object.entries(files)) {
      if (PACK_GROUPS[g].file ? f !== PACK_GROUPS[g].file : !okName(PACK_GROUPS[g], f)) errors.push('非法文件名：' + g + '/' + f);
      if (typeof c !== 'string' || c.length > MAX_FILE) errors.push('文件内容无效或过大：' + g + '/' + f);
    }
  }
  if (only.includes('assets') && !pack.groups.assets?.['index.js']) errors.push('资产分组缺少 index.js（注册表）');
  return errors;
}

function writeGroup(g, files) {
  const def = PACK_GROUPS[g];
  if (def.file) { fs.writeFileSync(path.join(SCENE, def.file), files[def.file]); return; }
  const dir = path.join(SCENE, def.dir);
  // 目录分组做镜像：快照里没有的源码文件移除（调用方在恢复前已自动备份当前版本）
  for (const f of listFiles(def)) if (!(f in files)) fs.rmSync(path.join(dir, f));
  for (const [f, c] of Object.entries(files)) {
    const abs = path.join(dir, f);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    const tmp = path.join(path.dirname(abs), '.' + path.basename(f) + '.tmp');
    fs.writeFileSync(tmp, c);
    fs.renameSync(tmp, abs);
  }
  // 清掉镜像后变空的子目录（例如恢复到拆分镜头文件之前的快照）
  if (def.nested) {
    const prune = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) prune(path.join(d, e.name));
      if (d !== dir && fs.readdirSync(d).length === 0) fs.rmdirSync(d);
    };
    prune(dir);
  }
}

/** 恢复模型包中的指定分组；恢复后必须能打包，否则自动回到恢复前的状态 */
export async function importPack(pack, groups, onLog = () => {}) {
  const only = groups?.length ? groups : Object.keys(PACK_GROUPS);
  for (const g of only) if (!PACK_GROUPS[g]) throw Object.assign(new Error('未知分组：' + g), { code: 'INVALID_GROUP' });
  const errors = validatePack(pack, only);
  if (errors.length) throw Object.assign(new Error('模型包无效：' + errors.join('；')), { code: 'INVALID_PACK', detail: { errors } });
  const before = exportPack();
  for (const g of only) { writeGroup(g, pack.groups[g]); onLog('已恢复：' + PACK_GROUPS[g].label); }
  try { await bundle(); }
  catch (error) {
    for (const g of only) writeGroup(g, before.groups[g]);
    throw Object.assign(new Error('恢复后的源码无法打包，已撤回本次恢复：' + String(error.message).slice(0, 300)), { code: 'RESTORE_BROKEN' });
  }
  return { restored: only, packHash: exportPack().packHash };
}

/** 资产缩略图：每个资产一张 3/4 视角 PNG，可套用风格 */
export async function renderThumbs({ outDir, style = null, size = 320, names = null, onLog = () => {}, onProgress = () => {} }) {
  const src = await bundle();
  fs.mkdirSync(outDir, { recursive: true });
  const { browser, page } = await openPage(src, size, size, onLog);
  try {
    await page.evaluate((st) => window.__applyStyle(st), style);
    const all = await page.evaluate(() => window.__assetNames());
    const list = names?.length ? all.filter((n) => names.includes(n)) : all;
    const out = [];
    for (const [i, n] of list.entries()) {
      const buf = dataUrlBytes(await page.evaluate(([n, s]) => window.__assetView(n, s, s, {}), [n, size]));
      const file = n + '.png';
      fs.writeFileSync(path.join(outDir, file), buf);
      out.push({ name: n, file, sha256: sha(buf) });
      onProgress({ done: i + 1, total: list.length });
    }
    return { outDir, size, thumbs: out };
  } finally {
    await browser.close().catch(() => {});
  }
}
