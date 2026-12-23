// 素材快照（2026-12-11）：每个资产单独存档，只保存它自己的源文件，每个资产最多保留 10 份。
// 一个资产一个文件（scene/assets/<资产>.js），恢复一个资产不会影响别的资产。
// 存放：data/video-studio/library/asset-snapshots/<资产>/<id>.json（含源码全文），<id>.png（当时的缩略图，有才存）。
import fs from 'node:fs';
import path from 'node:path';
import { ServiceError, callPeer } from '../../../contracts/video-service.mjs';
import { DEFAULT_STYLE_ID } from '../../../contracts/video-style.mjs';
import { LIB_ROOT, writeJsonAtomic, readJsonFile, moveToTrash } from './store.mjs';
import { THUMB_DIR } from './assets.mjs';

export const ASNAP_DIR = path.join(LIB_ROOT, 'asset-snapshots');
export const KEEP = 10;
export const KINDS = ['auto', 'before-ai', 'backup', 'manual'];
const NAME = /^[a-z][a-z0-9_]{0,30}$/;
const SNAP_ID = /^\d{8}-\d{6}-[a-z0-9]{4}$/;
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const rand = () => Math.random().toString(36).slice(2, 6).padEnd(4, '0');

const needName = (n) => { if (!NAME.test(n || '')) throw new ServiceError('INVALID_ASSET', '素材名无效：' + n, 400); return n; };
const dirOf = (name) => path.join(ASNAP_DIR, needName(name));
const source = (name) => callPeer('video-render', 'GET', '/assets/' + name + '/source', undefined, 15000);
const meta = ({ content, ...m }) => m; // eslint-disable-line no-unused-vars

/** 这个资产的快照（新的在前，不含源码），以及哪一份和现在的源码相同 */
export function listRaw(name) {
  const dir = dirOf(name);
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || !SNAP_ID.test(f.slice(0, -5))) continue;
    const s = readJsonFile(path.join(dir, f), null);
    if (s && s.id) out.push(meta(s));
  }
  return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : a.id < b.id ? 1 : -1));
}

export async function list(name) {
  const snaps = listRaw(name);
  let cur = null;
  try { cur = await source(name); } catch (e) { if (e.code === 'ASSET_NOT_FOUND') throw new ServiceError('ASSET_NOT_FOUND', '没有这个素材：' + name, 404); }
  return {
    asset: name, keep: KEEP,
    current: cur ? { file: cur.file, sha256: cur.sha256, bytes: cur.bytes, shared: cur.shared } : null,
    snapshots: snaps.map((s) => ({ ...s, thumb: s.thumb ? 'asset-snapshots/' + name + '/' + s.id + '.png' : null, same: !!cur && s.sha256 === cur.sha256 }))
  };
}

/**
 * 存一份快照。和最近一份内容相同就不重复存（返回 skipped）。超过 10 份删掉最旧的。
 * kind：auto 源码变了自动存 / before-ai 交给 AI 修改前 / backup 恢复前备份 / manual 手动（MCP）。
 */
export async function save(name, { note = '', kind = 'manual', packHash = null } = {}) {
  needName(name);
  if (!KINDS.includes(kind)) throw new ServiceError('INVALID_KIND', 'kind 只能是 ' + KINDS.join(' / '), 400);
  let cur;
  try { cur = await source(name); } catch (e) { throw new ServiceError(e.code === 'ASSET_NOT_FOUND' ? 'ASSET_NOT_FOUND' : 'SOURCE_UNAVAILABLE', e.message, e.code === 'ASSET_NOT_FOUND' ? 404 : 502); }
  const last = listRaw(name)[0];
  if (last && last.sha256 === cur.sha256) {
    // 交给 AI 修改前：内容和最近一份相同就不另存，但把那一份标成“AI 修改前”并记下要求，列表里好找
    if (kind === 'before-ai' && last.kind !== 'before-ai') {
      const file = path.join(dirOf(name), last.id + '.json');
      const full = readJsonFile(file, null);
      if (full) { const upd = { ...full, kind, note: String(note || '').slice(0, 200) || full.note }; writeJsonAtomic(file, upd); return { skipped: true, reason: '和最近的快照相同，已标为 AI 修改前', snapshot: meta(upd) }; }
    }
    return { skipped: true, reason: '和最近的快照相同', snapshot: last };
  }
  const dir = dirOf(name);
  const id = stamp() + '-' + rand();
  const s = { id, asset: name, label: cur.label, file: cur.file, sha256: cur.sha256, bytes: cur.bytes, lock: cur.lock, shared: cur.shared, kind, note: String(note || '').slice(0, 200), createdAt: new Date().toISOString(), thumb: false };
  // 默认风格的缩略图是当前源码画的，就顺带存一张，列表里能看出当时的样子
  try {
    const th = readJsonFile(path.join(THUMB_DIR, DEFAULT_STYLE_ID, 'thumbs.json'), null);
    const ph = packHash || (await callPeer('video-render', 'GET', '/pack', undefined, 30000)).packHash;
    const item = th?.packHash === ph ? th.thumbs.find((t) => t.name === name) : null;
    if (item && fs.existsSync(path.join(THUMB_DIR, DEFAULT_STYLE_ID, item.file))) {
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(path.join(THUMB_DIR, DEFAULT_STYLE_ID, item.file), path.join(dir, id + '.png'));
      s.thumb = true;
    }
  } catch { /* 没有缩略图不影响存档 */ }
  writeJsonAtomic(path.join(dir, id + '.json'), { ...s, content: cur.content });
  prune(name);
  return { skipped: false, snapshot: s };
}

/** 每个资产只留最新的 10 份 */
function prune(name) {
  const dir = dirOf(name);
  for (const s of listRaw(name).slice(KEEP)) {
    fs.rmSync(path.join(dir, s.id + '.json'), { force: true });
    fs.rmSync(path.join(dir, s.id + '.png'), { force: true });
  }
}

function needSnap(name, id) {
  if (!SNAP_ID.test(id || '')) throw new ServiceError('INVALID_SNAPSHOT_ID', '快照 id 无效：' + id, 400);
  const file = path.join(dirOf(name), id + '.json');
  const s = readJsonFile(file, null);
  if (!s || typeof s.content !== 'string') throw new ServiceError('SNAPSHOT_NOT_FOUND', '快照不存在：' + name + ' / ' + id, 404);
  return { file, s };
}

/** 一份快照：信息 + 源码全文 + 是否和现在相同 */
export async function get(name, id) {
  const { s } = needSnap(name, id);
  let cur = null;
  try { cur = await source(name); } catch { cur = null; }
  return { snapshot: { ...meta(s), thumb: s.thumb ? 'asset-snapshots/' + name + '/' + s.id + '.png' : null }, content: s.content, same: !!cur && cur.sha256 === s.sha256, current: cur ? { file: cur.file, sha256: cur.sha256, shared: cur.shared } : null };
}

/** 恢复：先把现在的源码存一份 backup（和最近一份相同就不重复存），再写回这个资产的源文件 */
export async function restore(name, id) {
  const { s } = needSnap(name, id);
  const backup = await save(name, { kind: 'backup', note: '恢复到 ' + id + ' 之前的自动备份' });
  const r = await callPeer('video-render', 'PUT', '/assets/' + name + '/source', { file: s.file, content: s.content, lock: s.lock || null }, 90000);
  return { asset: name, restoredFrom: id, backup: backup.snapshot.id, backupSkipped: backup.skipped, sha256: r.sha256 };
}

export function remove(name, id) {
  const { file, s } = needSnap(name, id);
  const trashed = moveToTrash(file, 'asset-snapshots');
  fs.rmSync(path.join(dirOf(name), s.id + '.png'), { force: true });
  return { deleted: id, asset: name, trashed };
}

/** 自动存档：源码和这个资产最近一份快照不同（或还没有快照）就存一份 auto */
export async function autosaveAll(note) {
  const [src, pack] = await Promise.all([callPeer('video-render', 'GET', '/assets/sources', undefined, 15000), callPeer('video-render', 'GET', '/pack', undefined, 30000)]);
  const saved = [];
  for (const [name, cur] of Object.entries(src.assets)) {
    const last = listRaw(name)[0];
    if (last && last.sha256 === cur.sha256) continue;
    const r = await save(name, { kind: 'auto', note, packHash: pack.packHash });
    if (!r.skipped) saved.push(name);
  }
  return { saved };
}
