// 整集配乐页（剪辑页左侧“配乐”分页）：全局配乐库（所有分集共用，可拖入导入）、当前曲目与选段、整集铺底试听、提示词与 AI 生成。
// 配乐只按整集管理：铺底长度 = 成片长度。长曲子由用户选从第几秒开始（from），短曲子交叉淡化循环，片尾淡出。
// 全局配乐库：data/video-studio/music/（contracts/video-bgm.mjs 的 MUSIC_LIB）；分集自己的 bgm/ 是旧写法，仍可用。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, execFile } from 'node:child_process';
import crypto from 'node:crypto';
import { ServiceError } from '../../../contracts/video-service.mjs';
import { BGM_CONFIG, BGM_BED, MUSIC_LIB, readBgm, bgmKey, readPlan, isSingle, trackPath } from '../../../contracts/video-bgm.mjs';
import { episodeDir, readJson, writeJson, rel, DATA_ROOT, EPISODES_ROOT } from './episodes.mjs';
import { peerJob } from './pipeline.mjs';
import { loadBoard } from './storyboard.mjs';

const AUDIO = /\.(mp3|wav|m4a|aac|ogg|flac)$/i;
const PROMPT_FILE = 'bgm/prompt.json';
const DEFAULTS = { crossfade: 2, bed_lufs: -33, intro_lift_db: 6, fade_out: 1.5 };
export const LIB = path.join(DATA_ROOT, MUSIC_LIB);
const MAX_UPLOAD = 300 * 1024 * 1024;
const libUrl = (name, mtime) => '/api/video/music/files/' + encodeURIComponent(name) + (mtime ? '?v=' + Math.round(mtime) : '');
const fileUrl = (id, p, mtime) => '/api/video/episodes/' + encodeURIComponent(id) + '/files/' + p.split('/').map(encodeURIComponent).join('/') + (mtime ? '?v=' + Math.round(mtime) : '');

const durCache = new Map();
function durationOf(file) {
  const st = fs.statSync(file);
  const k = file + ':' + st.size + ':' + st.mtimeMs;
  if (!durCache.has(k)) {
    let d = null;
    try { d = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8', timeout: 15000 }).trim()) || null; } catch { d = null; }
    durCache.set(k, d);
  }
  return durCache.get(k);
}

function rawConfig(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, BGM_CONFIG), 'utf8')); } catch { return null; }
}

/**
 * 第一次用全局配乐库时：把各集 bgm/ 里的曲目复制进来（原文件保留），
 * 各集 bgm.json 里指向 bgm/X 且库里有同样文件的曲目改成 music/X（循环点、选段跟着走）。
 */
export function ensureLibrary() {
  if (fs.existsSync(LIB)) return;
  fs.mkdirSync(LIB, { recursive: true });
  const eps = fs.existsSync(EPISODES_ROOT) ? fs.readdirSync(EPISODES_ROOT).filter((e) => fs.existsSync(path.join(EPISODES_ROOT, e, 'bgm'))) : [];
  for (const e of eps) {
    const bd = path.join(EPISODES_ROOT, e, 'bgm');
    for (const f of fs.readdirSync(bd).filter((x) => AUDIO.test(x))) if (!fs.existsSync(path.join(LIB, f))) fs.copyFileSync(path.join(bd, f), path.join(LIB, f));
  }
  for (const e of eps) {
    const dir = path.join(EPISODES_ROOT, e);
    const raw = rawConfig(dir);
    const f = raw?.track?.file;
    const m = typeof f === 'string' && /^bgm\/([^/]+)$/.exec(f);
    if (!m) continue;
    const a = path.join(dir, f), b = path.join(LIB, m[1]);
    if (!fs.existsSync(a) || !fs.existsSync(b) || fs.statSync(a).size !== fs.statSync(b).size) continue;
    const trims = {};
    for (const [k, v] of Object.entries(raw.trims || {})) trims[k.replace(/^bgm\//, MUSIC_LIB + '/')] = v;
    writeJson(path.join(dir, BGM_CONFIG), { ...raw, track: { ...raw.track, file: MUSIC_LIB + '/' + m[1] }, ...(raw.trims ? { trims } : {}) });
  }
}

function trackItem(abs, file, url, current) {
  const st = fs.statSync(abs);
  const name = path.basename(file).replace(AUDIO, '');
  return { file, name, duration: durationOf(abs), size: st.size, at: st.mtime.toISOString(), url, current: file === current, generated: /^theme-/.test(name), source: file.startsWith(MUSIC_LIB + '/') ? 'library' : 'episode' };
}

/** 全局配乐库曲目（新导入的在前）。withUsage：带上用到这首曲子的分集（素材库“音乐”页用） */
export function listLibrary(current = null, withUsage = false) {
  ensureLibrary();
  const used = withUsage ? libraryUsage() : null;
  return fs.readdirSync(LIB).filter((f) => AUDIO.test(f) && !f.startsWith('.')).map((f) => {
    const abs = path.join(LIB, f);
    const item = trackItem(abs, MUSIC_LIB + '/' + f, libUrl(f, fs.statSync(abs).mtimeMs), current);
    return used ? { ...item, usedBy: used.get(MUSIC_LIB + '/' + f) || [] } : item;
  }).sort((a, b) => b.at.localeCompare(a.at) || a.name.localeCompare(b.name));
}

// ---------- 素材库“音乐”页（2026-12-17，TASK-20261217-001）：看哪些分集在用、删除到回收站 ----------
const MUSIC_TRASH = 'trash/music';
/** 各分集配乐设置（bgm.json、分段配乐 bgm.chain.json）里引用的库曲目 → 分集 id 列表 */
export function libraryUsage() {
  const map = new Map();
  if (!fs.existsSync(EPISODES_ROOT)) return map;
  for (const id of fs.readdirSync(EPISODES_ROOT)) {
    for (const f of [BGM_CONFIG, 'bgm.chain.json']) {
      let text = '';
      try { text = fs.readFileSync(path.join(EPISODES_ROOT, id, f), 'utf8'); } catch { continue; }
      for (const m of text.matchAll(new RegExp('"(' + MUSIC_LIB + '/[^"]+)"', 'g'))) {
        const list = map.get(m[1]) || [];
        if (!list.includes(id)) list.push(id);
        map.set(m[1], list);
      }
    }
  }
  return map;
}
/** 删除库里的曲目：还有分集在用时拒绝；否则移到 data/video-studio/trash/music/（不是永久删除） */
export function trashTrack(name) {
  const abs = libraryFile(name);
  if (!fs.existsSync(abs)) throw new ServiceError('FILE_NOT_FOUND', '配乐库里没有这首：' + name, 404);
  const users = libraryUsage().get(MUSIC_LIB + '/' + path.basename(abs)) || [];
  if (users.length) throw new ServiceError('MUSIC_IN_USE', '还有 ' + users.length + ' 集在用这首配乐：' + users.join('、') + '。先在 02 分镜处理的配乐页换掉再删', 409, { usedBy: users });
  const dir = path.join(DATA_ROOT, MUSIC_TRASH);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, new Date().toISOString().replace(/[:.]/g, '-') + '-' + path.basename(abs));
  fs.renameSync(abs, target);
  return { deleted: MUSIC_LIB + '/' + path.basename(abs), trash: 'data/video-studio/' + MUSIC_TRASH + '/' + path.basename(target) };
}

/** 配乐库文件的绝对路径（拒绝越界） */
export function libraryFile(name) {
  const abs = path.resolve(LIB, String(name || ''));
  if (!abs.startsWith(LIB + path.sep) || !AUDIO.test(abs)) throw new ServiceError('INVALID_PATH', '配乐文件名不对', 400);
  return abs;
}

/** 配乐页视图 */
export async function getMusic(id) {
  ensureLibrary();
  const { ctx } = await loadBoard(id);
  const dir = episodeDir(id);
  const cfg = readBgm(dir);
  const raw = rawConfig(dir);
  const current = cfg && isSingle(cfg) ? cfg.track.file : null;
  const tracks = listLibrary(current);
  // 当前用的是这一集 bgm/ 里的旧文件：也列出来
  if (current && !current.startsWith(MUSIC_LIB + '/')) {
    const abs = trackPath(dir, current);
    if (abs && fs.existsSync(abs)) tracks.unshift(trackItem(abs, current, fileUrl(id, current, fs.statSync(abs).mtimeMs), current));
  }
  let key = null;
  try { key = bgmKey(dir, ctx.tl); } catch { key = null; }
  const plan = readPlan(dir);
  const bedAbs = path.join(dir, BGM_BED);
  const bedReady = !!key && plan?.key === key && fs.existsSync(bedAbs);
  const p = readJson(path.join(dir, PROMPT_FILE), null);
  return {
    episode: id,
    videoDuration: ctx.tl?.duration ?? null,
    mode: cfg ? (isSingle(cfg) ? 'single' : 'chain') : 'none',
    track: current,
    trim: current ? { from: cfg.track.from ?? 0, to: cfg.track.to ?? null, loopFrom: cfg.track.loop_from ?? null } : null,
    settings: { crossfade: raw?.crossfade ?? DEFAULTS.crossfade, bedLufs: raw?.bed_lufs ?? DEFAULTS.bed_lufs, fadeOut: raw?.fade_out ?? DEFAULTS.fade_out },
    library: MUSIC_LIB,
    tracks,
    bed: bedReady ? { url: fileUrl(id, BGM_BED, fs.statSync(bedAbs).mtimeMs), duration: plan.duration, passes: plan.mode === 'single' ? plan.segments.length : null, seams: plan.segments.slice(1).map((s) => [s.start, +(s.start + (plan.crossfade || 0)).toFixed(2)]) } : null,
    prompt: p?.prompt || '',
    model: p?.model || 'music-3.0',
    lastGenerate: p?.last || null
  };
}

/** 导入一首配乐到全局库：请求体是文件本身，name 是原文件名；重名时加 -2、-3 */
export async function uploadTrack(req, name) {
  ensureLibrary();
  const base = path.basename(String(name || '')).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim();
  if (!base || base.startsWith('.') || !AUDIO.test(base)) throw new ServiceError('UNSUPPORTED_AUDIO', '只能导入 mp3、wav、m4a、aac、ogg、flac 音频', 400);
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > MAX_UPLOAD) throw new ServiceError('BODY_TOO_LARGE', '配乐文件超过 300 MB', 413);
  const tmp = path.join(LIB, '.upload-' + crypto.randomUUID());
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(tmp);
    let size = 0, failed = false;
    req.on('data', (c) => { size += c.length; if (size > MAX_UPLOAD && !failed) { failed = true; req.destroy(); out.destroy(); reject(new ServiceError('BODY_TOO_LARGE', '配乐文件超过 300 MB', 413)); } });
    req.on('error', (e) => { if (!failed) { failed = true; reject(e); } });
    out.on('error', (e) => { if (!failed) { failed = true; reject(e); } });
    out.on('finish', () => { if (!failed) resolve(); });
    req.pipe(out);
  }).catch((e) => { fs.rmSync(tmp, { force: true }); throw e; });
  const d = durationOf(tmp);
  if (!d || d < 1) { fs.rmSync(tmp, { force: true }); throw new ServiceError('INVALID_AUDIO', '读不出这个文件的音频（可能已损坏或格式不对）', 400); }
  const ext = path.extname(base), stem = base.slice(0, -ext.length);
  let final = base;
  for (let n = 2; fs.existsSync(path.join(LIB, final)); n++) final = stem + '-' + n + ext;
  fs.renameSync(tmp, path.join(LIB, final));
  const abs = path.join(LIB, final);
  return trackItem(abs, MUSIC_LIB + '/' + final, libUrl(final, fs.statSync(abs).mtimeMs), null);
}

const peakCache = new Map();
/** 波形（选段用）：把曲子分成 n 格，每格的峰值 0–1 */
export async function peaks(id, file, n = 800) {
  const dir = episodeDir(id);
  const abs = trackPath(dir, file);
  if (!abs || !AUDIO.test(abs) || !fs.existsSync(abs)) throw new ServiceError('BGM_MISSING', '曲目不存在：' + file, 404);
  const st = fs.statSync(abs);
  const k = abs + ':' + st.size + ':' + st.mtimeMs + ':' + n;
  if (!peakCache.has(k)) {
    const buf = await new Promise((resolve, reject) => execFile('ffmpeg', ['-v', 'error', '-i', abs, '-ac', '1', '-ar', '2000', '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 128 * 1024 * 1024, timeout: 60000 }, (e, out) => e ? reject(new ServiceError('PEAKS_FAILED', '读取波形失败：' + e.message, 500)) : resolve(out)));
    const samples = Math.floor(buf.length / 2);
    const per = Math.max(1, Math.floor(samples / n));
    const out = [];
    let max = 1;
    for (let i = 0; i < n && i * per < samples; i++) {
      let m = 0;
      for (let j = i * per; j < Math.min(samples, (i + 1) * per); j++) { const v = Math.abs(buf.readInt16LE(j * 2)); if (v > m) m = v; }
      out.push(m); if (m > max) max = m;
    }
    peakCache.set(k, { file, duration: samples / 2000, peaks: out.map((v) => +(v / max).toFixed(3)) });
  }
  return peakCache.get(k);
}

/** 换曲目：bgm.json 改为全集一首；track 为 null 表示不用配乐。from 是从曲子第几秒开始用（长曲子选段） */
export async function setTrack(id, body) {
  const dir = episodeDir(id);
  const raw = rawConfig(dir) || { ...DEFAULTS };
  const file = body?.track ?? null;
  let abs = null;
  if (file !== null) {
    abs = typeof file === 'string' && /^(bgm|music)\/[^/]+$/.test(file) && AUDIO.test(file) ? trackPath(dir, file) : null;
    if (!abs || !fs.existsSync(abs)) throw new ServiceError('BGM_MISSING', '曲目不存在：' + file, 400);
  }
  let from = null;
  if (file !== null && body?.from != null) {
    from = Number(body.from);
    const d = durationOf(abs);
    if (!Number.isFinite(from) || from < 0 || (d && from > d - 5)) throw new ServiceError('INVALID_FROM', '开始时间要在 0 到曲长减 5 秒之间', 400);
    from = Math.round(from * 10) / 10;
  }
  // 每首曲目的选段和循环点（from / to / loop_from）记在 trims 里，换走再换回来时恢复
  const KEYS = ['from', 'to', 'loop_from'];
  const pickTrim = (t) => Object.fromEntries(KEYS.filter((k) => t?.[k] != null && !(k === 'from' && !t[k])).map((k) => [k, t[k]]));
  const trims = { ...(raw.trims || {}) };
  if (raw.track?.file && Object.keys(pickTrim(raw.track)).length) trims[raw.track.file] = pickTrim(raw.track);
  const next = { ...DEFAULTS, ...raw };
  delete next.segments;
  if (file === null) next.track = null;
  else {
    const t = { file, ...(raw.track?.file === file ? pickTrim(raw.track) : trims[file] || {}) };
    if (from != null) {
      // 选了开始时间：长曲子选段后不再需要第 1 遍截止点；循环点早于开始时间时作废
      if (from > 0) t.from = from; else delete t.from;
      delete t.to;
      if (t.loop_from != null && t.loop_from <= from) delete t.loop_from;
    }
    next.track = t;
    if (Object.keys(pickTrim(t)).length) trims[file] = pickTrim(t); else delete trims[file];
  }
  if (Object.keys(trims).length) next.trims = trims; else delete next.trims;
  next.note = file === null ? '这一集不用配乐。' : '全集统一配乐：整集只用这一首（可选从第几秒开始），不够长就首尾交叉淡化循环，片尾淡出，长度与成片一致。';
  if (raw.segments && !fs.existsSync(path.join(dir, 'bgm.chain.json'))) writeJson(path.join(dir, 'bgm.chain.json'), raw);
  writeJson(path.join(dir, BGM_CONFIG), next);
  return getMusic(id);
}

export function checkPrompt(body) {
  const prompt = String(body?.prompt || '').trim();
  if (!prompt || prompt.length > 2000) throw new ServiceError('INVALID_PROMPT', '配乐提示词必填，最多 2000 字', 400);
  const model = body?.model === 'music-2.6' ? 'music-2.6' : 'music-3.0';
  return { prompt, model };
}

/** 任务：按提示词请 video-voice 生成一首纯音乐（会扣费，只请求一次）。成功后放进全局配乐库，use=true 时直接换成这首 */
export async function generateJob(id, { prompt, model, use }, ctx) {
  const dir = episodeDir(id);
  const pf = path.join(dir, PROMPT_FILE);
  fs.mkdirSync(path.dirname(pf), { recursive: true });
  writeJson(pf, { prompt, model, at: new Date().toISOString(), last: readJson(pf, null)?.last || null });
  try {
    const r = await peerJob('video-voice', '/jobs/music', { episodeDir: rel(dir), prompt, model }, ctx, '生成配乐');
    // video-voice 存在这一集的 bgm/，移到全局配乐库，所有分集都能用
    ensureLibrary();
    const src = path.join(dir, r.file);
    if (fs.existsSync(src)) { const name = path.basename(r.file); fs.renameSync(src, path.join(LIB, name)); r.file = MUSIC_LIB + '/' + name; ctx.log('已放进配乐库 ' + r.file); }
    writeJson(pf, { ...readJson(pf, {}), last: { ok: true, file: r.file, duration: r.duration, at: new Date().toISOString() } });
    if (use) { await setTrack(id, { track: r.file }); ctx.log('已换成 ' + r.file); }
    return r;
  } catch (error) {
    writeJson(pf, { ...readJson(pf, {}), last: { ok: false, code: error.code || null, message: error.message, at: new Date().toISOString() } });
    throw error;
  }
}
