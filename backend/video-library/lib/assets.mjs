// 素材库：资产目录 + 缩略图 + 模型包快照（保存 / 自动保存 / 对比 / 恢复）。
// 所有建模素材（资产、全季共用模块、风格参数、分集编排、指纹基线）以"模型包"为单位存档，
// 当前源码一有变化就自动另存一份，手动保存的快照永不自动清理。
import fs from 'node:fs';
import path from 'node:path';
import { ServiceError, callPeer, waitPeerJob } from '../../../contracts/video-service.mjs';
import { STYLE_ID, DEFAULT_STYLE_ID } from '../../../contracts/video-style.mjs';
import { LIB_ROOT, writeJsonAtomic, readJsonFile, moveToTrash } from './store.mjs';
import { resolve as resolveStyle } from './styles.mjs';

export const SNAP_DIR = path.join(LIB_ROOT, 'snapshots');
export const THUMB_DIR = path.join(LIB_ROOT, 'thumbs');
const SNAP_ID = /^\d{8}-\d{6}-[a-z0-9]{4}$/;
const MAX_AUTO = 50;

const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const rand = () => Math.random().toString(36).slice(2, 6).padEnd(4, '0');

function thumbsInfo(styleId) {
  const meta = readJsonFile(path.join(THUMB_DIR, styleId, 'thumbs.json'), null);
  return meta ? { style: styleId, updatedAt: meta.updatedAt, packHash: meta.packHash, items: Object.fromEntries(meta.thumbs.map((t) => [t.name, { file: 'thumbs/' + styleId + '/' + t.file, sha256: t.sha256 }])) } : { style: styleId, updatedAt: null, packHash: null, items: {} };
}

/** 资产目录：渲染服务的注册表 + 本地缩略图 + 最近快照 */
export async function catalog(styleId = DEFAULT_STYLE_ID) {
  if (!STYLE_ID.test(styleId)) throw new ServiceError('INVALID_STYLE_ID', '风格 id 无效', 400);
  const [cat, pack] = await Promise.all([callPeer('video-render', 'GET', '/assets'), callPeer('video-render', 'GET', '/pack', undefined, 30000)]);
  const thumbs = thumbsInfo(styleId);
  const snaps = listSnapshots().snapshots;
  return {
    ...cat,
    thumbs: { ...thumbs, stale: thumbs.packHash !== pack.packHash },
    packHash: pack.packHash,
    latestSnapshot: snaps[0] || null,
    savedCurrent: snaps.some((s) => s.packHash === pack.packHash)
  };
}

/** 生成缩略图（任务）：可套用风格，便于在风格库里预览换色后的角色 */
export async function thumbnails({ style: styleId = DEFAULT_STYLE_ID, names = null }, ctx) {
  const style = await resolveStyle(styleId);
  const outDir = path.join(THUMB_DIR, styleId);
  const pack = await callPeer('video-render', 'GET', '/pack', undefined, 30000);
  const job = await callPeer('video-render', 'POST', '/jobs/thumbnails', { outDir, style, size: 320, names });
  ctx.log('缩略图：已提交给 video-render（风格 ' + styleId + '）');
  const result = await waitPeerJob('video-render', job, ctx, { prefix: '  ' });
  const prev = readJsonFile(path.join(outDir, 'thumbs.json'), { thumbs: [] });
  const merged = names?.length ? [...prev.thumbs.filter((t) => !names.includes(t.name)), ...result.thumbs] : result.thumbs;
  writeJsonAtomic(path.join(outDir, 'thumbs.json'), { style: styleId, updatedAt: new Date().toISOString(), packHash: pack.packHash, thumbs: merged });
  return { style: styleId, count: result.thumbs.length };
}

// ---------- 快照 ----------
export function listSnapshots() {
  if (!fs.existsSync(SNAP_DIR)) return { snapshots: [] };
  const out = [];
  for (const id of fs.readdirSync(SNAP_DIR).filter((d) => SNAP_ID.test(d))) {
    const meta = readJsonFile(path.join(SNAP_DIR, id, 'meta.json'), null);
    if (meta) out.push(meta);
  }
  out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return { snapshots: out };
}
function needSnap(id) {
  if (!SNAP_ID.test(id || '')) throw new ServiceError('INVALID_SNAPSHOT_ID', '快照 id 无效：' + id, 400);
  const dir = path.join(SNAP_DIR, id);
  const meta = readJsonFile(path.join(dir, 'meta.json'), null);
  if (!meta) throw new ServiceError('SNAPSHOT_NOT_FOUND', '快照不存在：' + id, 404);
  return { dir, meta };
}

/** 保存当前全部建模素材为一个快照。kind：manual 手动 / auto 自动 / backup 恢复前备份 */
export async function snapshot({ note = '', kind = 'manual' } = {}) {
  const pack = await callPeer('video-render', 'GET', '/pack', undefined, 30000);
  const last = listSnapshots().snapshots[0];
  if (kind === 'auto' && last && last.packHash === pack.packHash) return { skipped: true, reason: '与最近的快照相同', snapshot: last };
  const id = stamp() + '-' + rand();
  const dir = path.join(SNAP_DIR, id);
  const files = Object.entries(pack.hashes).map(([f, h]) => ({ path: f, sha256: h, bytes: Buffer.byteLength(pack.groups[f.split('/')[0]][f.split('/').slice(1).join('/')]) }));
  const meta = { id, kind, note: String(note || '').slice(0, 200), createdAt: new Date().toISOString(), packHash: pack.packHash, files: files.length, bytes: files.reduce((a, f) => a + f.bytes, 0) };
  writeJsonAtomic(path.join(dir, 'pack.json'), pack);
  // 同时存一份默认风格的缩略图，日后在列表里能直接看出当时的样子
  const thumbs = path.join(THUMB_DIR, DEFAULT_STYLE_ID);
  if (fs.existsSync(path.join(thumbs, 'thumbs.json')) && readJsonFile(path.join(thumbs, 'thumbs.json'), {}).packHash === pack.packHash) {
    fs.cpSync(thumbs, path.join(dir, 'thumbs'), { recursive: true });
    meta.thumbs = true;
  }
  writeJsonAtomic(path.join(dir, 'meta.json'), meta);
  if (kind === 'auto') pruneAuto();
  return { skipped: false, snapshot: meta };
}

function pruneAuto() {
  const autos = listSnapshots().snapshots.filter((s) => s.kind === 'auto');
  for (const s of autos.slice(MAX_AUTO)) fs.rmSync(path.join(SNAP_DIR, s.id), { recursive: true, force: true });
}

/** 快照详情：文件清单，以及与当前源码相比哪些文件不同 */
export async function snapshotDetail(id) {
  const { dir, meta } = needSnap(id);
  const pack = readJsonFile(path.join(dir, 'pack.json'), null);
  if (!pack) throw new ServiceError('SNAPSHOT_CORRUPT', '快照文件损坏：' + id, 500);
  const cur = await callPeer('video-render', 'GET', '/pack', undefined, 30000);
  const keys = new Set([...Object.keys(pack.hashes), ...Object.keys(cur.hashes)]);
  const diff = [];
  for (const k of [...keys].sort()) {
    const a = pack.hashes[k], b = cur.hashes[k];
    if (a !== b) diff.push({ path: k, change: !a ? 'added-since' : !b ? 'removed-since' : 'modified' });
  }
  const files = Object.entries(pack.hashes).map(([p, h]) => ({ path: p, sha256: h }));
  return { snapshot: meta, files, diffFromCurrent: diff, identical: diff.length === 0 };
}

export function snapshotFile(id, rel) {
  const { dir } = needSnap(id);
  const pack = readJsonFile(path.join(dir, 'pack.json'), null);
  const [g, ...rest] = String(rel).split('/');
  const content = pack?.groups?.[g]?.[rest.join('/')];
  if (typeof content !== 'string') throw new ServiceError('FILE_NOT_FOUND', '快照中没有这个文件：' + rel, 404);
  return { path: rel, content };
}

/** 恢复快照：先把当前状态另存为 backup 快照，再写回指定分组 */
export async function restore(id, { groups = null } = {}) {
  const { dir } = needSnap(id);
  const pack = readJsonFile(path.join(dir, 'pack.json'), null);
  if (!pack) throw new ServiceError('SNAPSHOT_CORRUPT', '快照文件损坏：' + id, 500);
  const backup = await snapshot({ note: '恢复 ' + id + ' 之前的自动备份', kind: 'backup' });
  const result = await callPeer('video-render', 'PUT', '/pack', { pack, groups }, 60000);
  return { restoredFrom: id, backup: backup.snapshot.id, ...result };
}

export function removeSnapshot(id) {
  const { dir } = needSnap(id);
  return { deleted: id, trashed: moveToTrash(dir, 'snapshots') };
}
