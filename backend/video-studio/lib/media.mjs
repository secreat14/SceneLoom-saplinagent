// 外部素材（2026-12-17，TASK-20261217-001）：用户导入的实拍视频、照片、录音或其他文件，作为本集素材。
// 存在 data/video-studio/episodes/<id>/media/（文件原样保存，任何类型都允许），名称和备注写在 media/index.json。
// 删除时移到 data/video-studio/trash/media/<时间>-<分集>-<文件名>（同名 .json 记原位置和备注），不是永久删除。
// 这里只负责导入、存放、预览和备注。备注会给 AI 看，用来说明这段素材拍的是什么、打算怎么用。
// 镜头的“道具和其他素材”按文件名引用它们（2026-12-21，TASK-20261221-005，见 storyboard.mjs）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { APP_ROOT, ServiceError } from '../../../contracts/video-service.mjs';
import { LAYOUT, MEDIA_DIR, MEDIA_TRASH_DIR, MEDIA_MAX_BYTES, MEDIA_NAME_MAX, MEDIA_LABEL_MAX, MEDIA_NOTE_MAX, mediaKind } from '../../../contracts/video-episode.mjs';
import { episodeDir, DATA_ROOT } from './episodes.mjs';

const INDEX = 'index.json';
const GB = 1024 * 1024 * 1024;

/** 浏览器里可以直接打开的类型；其他类型一律按附件下载（避免 svg/html 之类在应用的网址下执行脚本） */
const INLINE = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac',
  pdf: 'application/pdf', txt: 'text/plain; charset=utf-8'
};

function mediaDir(id) {
  const dir = episodeDir(id);
  if (!fs.existsSync(path.join(dir, LAYOUT.script))) throw new ServiceError('EPISODE_NOT_FOUND', '分集不存在：' + id, 404);
  return path.join(dir, MEDIA_DIR);
}
const readIndex = (dir) => { try { const v = JSON.parse(fs.readFileSync(path.join(dir, INDEX), 'utf8')); return v && typeof v.items === 'object' && v.items ? v : { version: 1, items: {} }; } catch { return { version: 1, items: {} }; } };
const writeIndex = (dir, v) => { fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, INDEX); const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(v, null, 2) + '\n'); fs.renameSync(tmp, f); };

/** 文件名：去掉路径和不能用的字符，保留中文；不能以点开头（隐藏文件和 index.json 留给服务自己） */
function cleanName(raw) {
  let base = path.basename(String(raw || '').replace(/\\/g, '/')).replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '_').trim();
  if (!base || base.startsWith('.') || base === INDEX) throw new ServiceError('INVALID_MEDIA_NAME', '文件名不能为空，也不能以点开头', 400);
  if ([...base].length > MEDIA_NAME_MAX) {
    const ext = path.extname(base).slice(0, 12);
    base = [...base.slice(0, base.length - ext.length)].slice(0, MEDIA_NAME_MAX - ext.length).join('') + ext;
  }
  return base;
}

/** 能当素材文件名的：不越界、不是隐藏文件和 index.json */
export const isMediaName = (n) => typeof n === 'string' && !!n && n.length <= 255 && !n.startsWith('.') && n !== INDEX && !/[\\/\x00-\x1f\x7f]/.test(n);
/** 已有文件的绝对路径 */
function mediaFile(id, name) {
  const dir = mediaDir(id);
  const n = String(name || '');
  if (!isMediaName(n)) throw new ServiceError('INVALID_MEDIA_NAME', '素材文件名不对', 400);
  const abs = path.resolve(dir, n);
  if (path.dirname(abs) !== dir) throw new ServiceError('INVALID_MEDIA_NAME', '素材文件名不对', 400);
  let st;
  try { st = fs.statSync(abs); } catch { throw new ServiceError('MEDIA_NOT_FOUND', '没有这个外部素材：' + n, 404); }
  if (!st.isFile()) throw new ServiceError('MEDIA_NOT_FOUND', '没有这个外部素材：' + n, 404);
  return { dir, abs, name: n, st };
}

/** 用 ffprobe 读时长和画面尺寸（读不出时返回空值，不影响导入） */
function probe(abs, kind) {
  if (kind === 'other') return Promise.resolve({});
  return new Promise((resolve) => {
    execFile('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height', '-of', 'json', abs], { timeout: 30000, maxBuffer: 1 << 20 }, (err, out) => {
      if (err) { resolve({}); return; }
      try {
        const j = JSON.parse(out);
        const v = (j.streams || []).find((s) => s.codec_type === 'video' && s.width);
        const a = (j.streams || []).find((s) => s.codec_type === 'audio');
        const d = Number(j.format?.duration);
        resolve({
          duration: kind === 'image' || !Number.isFinite(d) || d <= 0 ? null : Math.round(d * 1000) / 1000,
          width: v?.width ?? null, height: v?.height ?? null,
          videoCodec: v?.codec_name ?? null, audioCodec: a?.codec_name ?? null
        });
      } catch { resolve({}); }
    });
  });
}

function itemOf(id, name, st, meta) {
  const ext = path.extname(name).slice(1).toLowerCase();
  const kind = mediaKind(name);
  return {
    name, file: MEDIA_DIR + '/' + name, kind, ext, size: st.size,
    label: meta?.label || name.replace(/\.[^.]+$/, ''), note: meta?.note || '',
    original: meta?.original || name, addedAt: meta?.addedAt || st.mtime.toISOString(), updatedAt: meta?.updatedAt || null,
    duration: meta?.probe?.duration ?? null, width: meta?.probe?.width ?? null, height: meta?.probe?.height ?? null,
    videoCodec: meta?.probe?.videoCodec ?? null, audioCodec: meta?.probe?.audioCodec ?? null,
    inline: !!INLINE[ext],
    thumb: hasThumb(kind, ext) ? '/api/video/episodes/' + encodeURIComponent(id) + '/media/' + encodeURIComponent(name) + '/thumb?v=' + Math.round(st.mtimeMs) : null,
    url: '/api/video/episodes/' + encodeURIComponent(id) + '/media/' + encodeURIComponent(name) + '/file?v=' + Math.round(st.mtimeMs),
    path: 'data/video-studio/episodes/' + id + '/' + MEDIA_DIR + '/' + name
  };
}

/** 镜头引用外部素材时用：文件名 → 名称、类型、备注、项目内路径（不读时长，很快） */
export function mediaRefs(id) {
  const dir = mediaDir(id);
  const out = new Map();
  if (!fs.existsSync(dir)) return out;
  const idx = readIndex(dir);
  for (const n of fs.readdirSync(dir)) {
    if (!isMediaName(n)) continue;
    const st = fs.statSync(path.join(dir, n));
    if (!st.isFile()) continue;
    const { name, label, kind, note, path: file } = itemOf(id, n, st, idx.items[n]);
    out.set(n, { name, label, kind, note, path: file });
  }
  return out;
}

/** 本集的外部素材（新导入的在前）。手动放进 media/ 的文件也会列出来，第一次列出时补读时长和尺寸 */
export async function listMedia(id) {
  const dir = mediaDir(id);
  const idx = readIndex(dir);
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => !f.startsWith('.') && f !== INDEX && fs.statSync(path.join(dir, f)).isFile()) : [];
  let changed = false;
  const items = [];
  for (const n of names) {
    const st = fs.statSync(path.join(dir, n));
    let meta = idx.items[n];
    if (!meta || !meta.probe || meta.probe.size !== st.size) {
      meta = { ...(meta || { original: n, addedAt: st.mtime.toISOString() }), probe: { size: st.size, ...(await probe(path.join(dir, n), mediaKind(n))) } };
      idx.items[n] = meta; changed = true;
    }
    items.push(itemOf(id, n, st, meta));
  }
  for (const n of Object.keys(idx.items)) if (!names.includes(n)) { delete idx.items[n]; changed = true; }
  if (changed && fs.existsSync(dir)) writeIndex(dir, idx);
  items.sort((a, b) => b.addedAt.localeCompare(a.addedAt) || a.name.localeCompare(b.name));
  return { episode: id, items, maxBytes: MEDIA_MAX_BYTES, totalBytes: items.reduce((s, x) => s + x.size, 0) };
}

/** 导入一个文件：请求体就是文件本身（任何类型），同名时自动加 -2、-3 */
export async function uploadMedia(id, req, rawName, label) {
  const dir = mediaDir(id);
  const base = cleanName(rawName);
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > MEDIA_MAX_BYTES) throw new ServiceError('BODY_TOO_LARGE', '文件超过 ' + MEDIA_MAX_BYTES / GB + ' GB', 413);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, '.upload-' + crypto.randomUUID());
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(tmp);
    let size = 0, failed = false;
    const fail = (e) => { if (!failed) { failed = true; reject(e); } };
    req.on('data', (c) => { size += c.length; if (size > MEDIA_MAX_BYTES && !failed) { req.destroy(); out.destroy(); fail(new ServiceError('BODY_TOO_LARGE', '文件超过 ' + MEDIA_MAX_BYTES / GB + ' GB', 413)); } });
    req.on('aborted', () => fail(new ServiceError('UPLOAD_ABORTED', '上传中断了', 400)));
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => { if (!failed) resolve(); });
    req.pipe(out);
  }).catch((e) => { fs.rmSync(tmp, { force: true }); throw e; });
  if (!fs.statSync(tmp).size) { fs.rmSync(tmp, { force: true }); throw new ServiceError('EMPTY_FILE', '文件是空的', 400); }
  const ext = path.extname(base), stem = base.slice(0, base.length - ext.length);
  let final = base;
  for (let n = 2; fs.existsSync(path.join(dir, final)); n++) final = stem + '-' + n + ext;
  fs.renameSync(tmp, path.join(dir, final));
  const st = fs.statSync(path.join(dir, final));
  const idx = readIndex(dir);
  const lab = typeof label === 'string' && label.trim() ? [...label.trim()].slice(0, MEDIA_LABEL_MAX).join('') : '';
  idx.items[final] = { original: path.basename(String(rawName || final)), addedAt: new Date().toISOString(), ...(lab ? { label: lab } : {}), probe: { size: st.size, ...(await probe(path.join(dir, final), mediaKind(final))) } };
  writeIndex(dir, idx);
  return itemOf(id, final, st, idx.items[final]);
}

/** 改显示名称和备注（文件名不变，免得以后画面代码里的引用失效） */
export function updateMedia(id, name, body) {
  const { dir, st } = mediaFile(id, name);
  const b = body || {};
  const errors = [];
  if (b.label != null && (typeof b.label !== 'string' || [...b.label.trim()].length > MEDIA_LABEL_MAX || /[\x00-\x1f\x7f]/.test(b.label))) errors.push('名称最多 ' + MEDIA_LABEL_MAX + ' 个字，不能换行');
  if (b.note != null && (typeof b.note !== 'string' || b.note.length > MEDIA_NOTE_MAX)) errors.push('备注最多 ' + MEDIA_NOTE_MAX + ' 个字');
  if (b.label == null && b.note == null) errors.push('至少给 label 或 note');
  if (errors.length) throw new ServiceError('INVALID_MEDIA_UPDATE', errors.join('；'), 400, { errors });
  const idx = readIndex(dir);
  const meta = { ...(idx.items[name] || { original: name, addedAt: st.mtime.toISOString() }) };
  if (b.label != null) { if (b.label.trim()) meta.label = b.label.trim(); else delete meta.label; }
  if (b.note != null) meta.note = b.note.trim();
  meta.updatedAt = new Date().toISOString();
  idx.items[name] = meta;
  writeIndex(dir, idx);
  return itemOf(id, name, st, meta);
}

/** 删除：移到回收站（同名 .json 记原位置和备注，方便手动放回） */
export function trashMedia(id, name) {
  const { dir, abs, st } = mediaFile(id, name);
  const idx = readIndex(dir);
  const meta = idx.items[name] || null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const trashDir = path.join(DATA_ROOT, MEDIA_TRASH_DIR);
  fs.mkdirSync(trashDir, { recursive: true });
  const target = path.join(trashDir, stamp + '-' + id + '-' + name);
  fs.renameSync(abs, target);
  fs.writeFileSync(target + '.json', JSON.stringify({ episode: id, name, from: 'data/video-studio/episodes/' + id + '/' + MEDIA_DIR + '/' + name, deletedAt: new Date().toISOString(), size: st.size, meta, restore: '把这个文件移回 from 所在的文件夹即可重新出现在“外部素材”里' }, null, 2) + '\n');
  delete idx.items[name];
  writeIndex(dir, idx);
  for (const f of thumbFiles(abs, st)) fs.rmSync(f, { force: true });
  return { deleted: name, trash: 'data/video-studio/' + MEDIA_TRASH_DIR + '/' + path.basename(target) };
}

// ---------- 缩略图（2026-12-21）：照片（含 HEIC、SVG）和视频的一帧，最长边 640，存在 .cache/，丢了会重新生成 ----------
const SIPS = process.platform === 'darwin' ? '/usr/bin/sips' : null;
const THUMB_DIR = path.join(APP_ROOT, '.cache', 'video-studio', 'media-thumbs');
const THUMB_MAX = 640;
const PHOTO = ['jpg', 'jpeg', 'heic', 'heif', 'tif', 'tiff'];
// svg、heic 要靠系统自带的 sips；ffmpeg 读 heic 只会取到其中一块
const NEED_SIPS = ['svg', 'heic', 'heif'];
function hasThumb(kind, ext) { return NEED_SIPS.includes(ext) ? !!SIPS : kind === 'image' || kind === 'video'; }
function thumbFiles(abs, st) {
  const key = crypto.createHash('sha256').update(JSON.stringify([abs, st.size, Math.round(st.mtimeMs)])).digest('hex').slice(0, 24);
  return ['.jpg', '.png'].map((x) => path.join(THUMB_DIR, key + x));
}
const run = (cmd, args) => new Promise((resolve) => { execFile(cmd, args, { timeout: 60000, maxBuffer: 1 << 20 }, (err) => resolve(!err)); });
const made = (f) => { try { return fs.statSync(f).size > 0; } catch { return false; } };
async function makeThumb(abs, name, out) {
  const ext = path.extname(name).slice(1).toLowerCase();
  fs.mkdirSync(THUMB_DIR, { recursive: true });
  const tmp = out.slice(0, -4) + '.' + crypto.randomUUID().slice(0, 8) + path.extname(out);
  const scale = "scale='min(" + THUMB_MAX + ",iw)':'min(" + THUMB_MAX + ",ih)':force_original_aspect_ratio=decrease";
  const grab = (at) => run('ffmpeg', ['-y', '-v', 'error', ...(at ? ['-ss', String(at)] : []), '-i', abs, '-frames:v', '1', '-update', '1', '-vf', scale, tmp]);
  try {
    if (mediaKind(name) === 'video') { await grab(1); if (!made(tmp)) await grab(0); }   // 不到 1 秒的视频取第一帧
    else {
      if (SIPS) await run(SIPS, ['-s', 'format', out.endsWith('.png') ? 'png' : 'jpeg', '-Z', String(THUMB_MAX), abs, '--out', tmp]);
      if (!made(tmp) && !NEED_SIPS.includes(ext)) await grab(0);
    }
    if (!made(tmp)) return false;
    fs.renameSync(tmp, out);
    return true;
  } finally { fs.rmSync(tmp, { force: true }); }
}
// 一次最多做 3 张；同一张同时要几次只做一次
const making = new Map();
let slots = 3;
const line = [];
async function inSlot(fn) {
  if (slots > 0) slots--; else await new Promise((r) => line.push(r));
  try { return await fn(); } finally { const next = line.shift(); if (next) next(); else slots++; }
}
export async function serveThumb(res, id, name) {
  const { abs, st } = mediaFile(id, name);
  const ext = path.extname(name).slice(1).toLowerCase();
  const none = () => new ServiceError('MEDIA_NO_THUMB', '这个文件没有缩略图：' + name, 404);
  if (!hasThumb(mediaKind(name), ext)) throw none();
  const [jpg, png] = thumbFiles(abs, st);
  const out = PHOTO.includes(ext) || mediaKind(name) === 'video' ? jpg : png;   // 可能带透明的存 png
  if (!made(out)) {
    if (!making.has(out)) making.set(out, inSlot(() => makeThumb(abs, name, out)).finally(() => making.delete(out)));
    if (!(await making.get(out))) throw none();
  }
  const body = fs.readFileSync(out);
  // 网址里带修改时间，文件换了网址就变
  res.writeHead(200, { 'content-type': out.endsWith('.png') ? 'image/png' : 'image/jpeg', 'content-length': body.length, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' });
  res.end(body);
  return undefined;
}

/** 发送素材文件（支持 Range）。能在浏览器里直接看的按原类型发，其他一律按附件下载 */
export function serveMedia(req, res, id, name) {
  const { abs, st } = mediaFile(id, name);
  const ext = path.extname(name).slice(1).toLowerCase();
  const download = new URL(req.url, 'http://x').searchParams.get('download') === '1' || !INLINE[ext];
  const headers = { 'content-type': INLINE[ext] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (download) headers['content-disposition'] = "attachment; filename*=UTF-8''" + encodeURIComponent(name);
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    let a = m[1] ? Number(m[1]) : st.size - Number(m[2]);
    let b = m[1] && m[2] ? Number(m[2]) : st.size - 1;
    if (a < 0) a = 0;
    if (a >= st.size || b < a) { res.writeHead(416, { 'content-range': 'bytes */' + st.size }); res.end(); return undefined; }
    b = Math.min(b, st.size - 1);
    res.writeHead(206, { ...headers, 'content-range': 'bytes ' + a + '-' + b + '/' + st.size, 'content-length': b - a + 1 });
    fs.createReadStream(abs, { start: a, end: b }).pipe(res);
  } else {
    res.writeHead(200, { ...headers, 'content-length': st.size });
    fs.createReadStream(abs).pipe(res);
  }
  return undefined;
}
