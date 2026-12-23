// 分集存储：data/video-studio/episodes/<id>/ 下的脚本、状态汇总、示例分集初始化。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_ROOT, ServiceError } from '../../../contracts/video-service.mjs';
import { EPISODE_ID, EPISODE_TITLE_MAX, EPISODE_TRASH_DIR, FLAT_TEMPLATE, FORMATS, LAYOUT, SHOT_COUNT_MAX, flatSegments, isFlat, placeholderText, timelineKey, validateScript, silentLine } from '../../../contracts/video-episode.mjs';
import { DEFAULT_STYLE_ID } from '../../../contracts/video-style.mjs';

const SERVICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_ROOT = path.join(APP_ROOT, 'data', 'video-studio');
export const EPISODES_ROOT = path.join(DATA_ROOT, 'episodes');
const SAMPLES = path.join(SERVICE, 'samples');
/** 删过的分集记录（2026-12-11，TASK-20261211-008）：示例分集据此不再自动放回；也是回收站的清单 */
const DELETED_FILE = path.join(DATA_ROOT, 'deleted-episodes.json');
const deletedList = () => { const d = readJson(DELETED_FILE, null)?.deleted; return Array.isArray(d) ? d : []; };

export const needId = (id) => {
  if (!EPISODE_ID.test(id || '')) throw new ServiceError('INVALID_EPISODE_ID', '分集 id 只能是小写字母开头的字母、数字、-、_（≤40）', 400);
  return id;
};
export const episodeDir = (id) => path.join(EPISODES_ROOT, needId(id));
/** 传给其他服务的路径：相对 data/video-studio/（共享契约） */
export const rel = (abs) => path.relative(DATA_ROOT, abs).split(path.sep).join('/');

const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(v, null, 2) + '\n'); fs.renameSync(tmp, f); };

/** 首次启动时把随应用提供的示例分集复制到数据目录（已存在则不覆盖；用户删过的不再放回来） */
export function seedSamples(logger) {
  if (!fs.existsSync(SAMPLES)) return;
  const deleted = new Set(deletedList().map((d) => d?.id));
  for (const id of fs.readdirSync(SAMPLES)) {
    const dst = path.join(EPISODES_ROOT, id);
    if (!EPISODE_ID.test(id) || fs.existsSync(dst) || deleted.has(id)) continue;
    fs.mkdirSync(EPISODES_ROOT, { recursive: true });
    fs.cpSync(path.join(SAMPLES, id), dst, { recursive: true });
    logger.info('已初始化示例分集', { id });
  }
}

export function listEpisodes(codeIds = null) {
  if (!fs.existsSync(EPISODES_ROOT)) return [];
  return fs.readdirSync(EPISODES_ROOT).filter((id) => EPISODE_ID.test(id) && fs.existsSync(path.join(EPISODES_ROOT, id, LAYOUT.script))).sort().map((id) => status(id, codeIds));
}

export function readScript(id) {
  const f = path.join(episodeDir(id), LAYOUT.script);
  if (!fs.existsSync(f)) throw new ServiceError('EPISODE_NOT_FOUND', '分集不存在：' + id, 404);
  return readJson(f, null);
}

/** 每集现有时间线对应的脚本内容（只在内存里；重启后丢了也只是多排一次时间线） */
const timelineScript = new Map();

export function saveScript(id, script) {
  // 只有镜头的分集保存后仍是只有镜头：漏写 template 时补上，免得被当成老的五段式
  if (script && typeof script === 'object' && isFlat(readJson(path.join(episodeDir(id), LAYOUT.script), null))) script = { ...script, template: FLAT_TEMPLATE };
  const errors = validateScript(script);
  if (errors.length) throw new ServiceError('INVALID_SCRIPT', '脚本有 ' + errors.length + ' 处问题', 400, { errors });
  // 内容没变就不写盘，免得时间线因为文件时间变新而显示过期（2026-12-21，自动保存）
  const file = path.join(episodeDir(id), LAYOUT.script);
  const before = JSON.stringify(readJson(file, null)), after = JSON.stringify(script);
  if (before !== after) {
    // 改过又改回排时间线时的内容：时间线仍然对得上，把它的文件时间更新到现在
    const tl = path.join(episodeDir(id), LAYOUT.timeline);
    const has = fs.existsSync(tl);
    if (has && fs.existsSync(file) && fs.statSync(file).mtimeMs <= fs.statSync(tl).mtimeMs) timelineScript.set(id, before);
    writeJson(file, script);
    if (has && timelineScript.get(id) === after) { const t = new Date(Date.now() + 5); fs.utimesSync(tl, t, t); }
  }
  return status(id);
}

// ---------- 默认音色（2026-12-17，TASK-20261217-001） ----------
// 新建分集的旁白音色。用户在素材库“音色”里把某个克隆音色设为默认（也可以是任意 MiniMax 音色 id）；
// 没设过时用内置音色。只影响以后新建的分集，已有分集的音色不变（在 02 分镜处理的配音页里改）。
const VOICE_DEFAULT_FILE = path.join(DATA_ROOT, 'voice-default.json');
export const BUILTIN_VOICE = Object.freeze({ voice_id: 'Chinese (Mandarin)_Straightforward_Boy', speed: 1.0, emotion: 'happy' });
export function getVoiceDefault() {
  const saved = readJson(VOICE_DEFAULT_FILE, null);
  const v = saved?.voice;
  const ok = v && typeof v.voice_id === 'string' && v.voice_id.trim();
  return { voice: ok ? { voice_id: v.voice_id, speed: v.speed ?? 1.0, ...(v.emotion ? { emotion: v.emotion } : {}) } : { ...BUILTIN_VOICE }, builtin: { ...BUILTIN_VOICE }, custom: !!ok, label: ok ? saved.label || null : null, at: ok ? saved.at || null : null };
}
/** body: {voice:{voice_id, speed?, emotion?}, label?} 设为默认；{voice:null} 恢复内置 */
export function setVoiceDefault(body) {
  const b = body || {};
  if (b.voice === null) { fs.rmSync(VOICE_DEFAULT_FILE, { force: true }); return getVoiceDefault(); }
  const v = b.voice || {};
  const errors = [];
  if (typeof v.voice_id !== 'string' || !v.voice_id.trim() || v.voice_id.length > 100 || /[\x00-\x1f\x7f]/.test(v.voice_id)) errors.push('voice_id 必须是 1–100 个字符');
  if (v.speed != null && !(typeof v.speed === 'number' && v.speed >= 0.5 && v.speed <= 2)) errors.push('speed 在 0.5–2 之间');
  if (v.emotion != null && (typeof v.emotion !== 'string' || v.emotion.length > 20)) errors.push('emotion 不对');
  if (b.label != null && (typeof b.label !== 'string' || [...b.label].length > 40)) errors.push('label 最多 40 个字');
  if (errors.length) throw new ServiceError('INVALID_VOICE', errors.join('；'), 400, { errors });
  writeJson(VOICE_DEFAULT_FILE, { voice: { voice_id: v.voice_id.trim(), speed: v.speed ?? 1.0, ...(v.emotion ? { emotion: v.emotion } : {}) }, ...(b.label ? { label: b.label } : {}), at: new Date().toISOString() });
  return getVoiceDefault();
}

/** 自动集数（片头圆牌上的数字）：没用过的最小正整数。90 多号留给宣传片之类时，正片仍接着 1、2、3 往下排 */
export function nextEpisodeNumber() {
  const used = new Set(fs.existsSync(EPISODES_ROOT) ? fs.readdirSync(EPISODES_ROOT).filter((id) => EPISODE_ID.test(id)).map((id) => readJson(path.join(EPISODES_ROOT, id, LAYOUT.script), null)?.episode) : []);
  let n = 1;
  while (used.has(n)) n++;
  return Math.min(n, 999);
}

/** 镜头数检查（新建分集、改镜头数共用） */
export function needShotCount(n) {
  if (!Number.isInteger(n) || n < 1 || n > SHOT_COUNT_MAX) throw new ServiceError('INVALID_SHOT_COUNT', '镜头数要是 1–' + SHOT_COUNT_MAX + ' 的整数', 400);
  return n;
}

/** 新建分集：shots 个空白镜头（默认 5），每个镜头一句占位旁白，不分段落 */
/**
 * 新建分集。like：沿用哪一集的风格、片头、停顿、字幕设置和语言；不给就是空白的（片头不写系列名称、不画进度点）。
 * 音色始终用默认音色。
 */
export function createEpisode({ id, title, episode, lang, shots, like }) {
  needId(id);
  const from = like ? readScript(like) : null;
  const n = needShotCount(shots ?? 5);
  if (fs.existsSync(path.join(episodeDir(id), LAYOUT.script))) throw new ServiceError('EPISODE_EXISTS', '分集已存在：' + id, 409);
  const en = (from ? from.lang : lang) === 'en';
  const text = placeholderText(en ? 'en' : 'zh');
  return saveScript(id, {
    episode: Number.isInteger(episode) ? episode : nextEpisodeNumber(),
    title: String(title || '').trim() || (en ? 'New episode' : '新的一集'),
    template: FLAT_TEMPLATE,
    ...(en ? { lang: 'en' } : {}),
    voice: getVoiceDefault().voice,
    gap: from?.gap ?? 0.35,
    ...(from ? Object.fromEntries(['style', 'series', 'intro', 'subtitles'].filter((k) => from[k] != null).map((k) => [k, from[k]])) : { series: { name: '', total: 0 } }),
    segments: flatSegments(Array.from({ length: n }, (_, i) => ({ id: 's' + (i + 1), tts: text, sub: text })))
  });
}

const stat = (f) => { try { const s = fs.statSync(f); return { bytes: s.size, mtime: s.mtimeMs }; } catch { return null; } };

// ---------- 改名与删除（2026-12-11，TASK-20261211-008） ----------
/**
 * 改名：只改脚本里的 title，分集 id、集数、台词都不变。
 * 时间线原来是新的（脚本没在它之后改过）就顺带把时间线里的 title 一起改掉，片头下次渲染就用新名字，
 * 也不会因为改名把时间线标成过期；原来就过期的时间线不动，免得盖住真正要重排的提示。
 */
export function renameEpisode(id, body) {
  const script = readScript(id);
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > EPISODE_TITLE_MAX || /[\u0000-\u001f\u007f]/.test(title)) throw new ServiceError('INVALID_TITLE', '标题要 1–' + EPISODE_TITLE_MAX + ' 个字，不能有换行', 400);
  if (title === script.title) return status(id);
  const dir = episodeDir(id);
  const tlFile = path.join(dir, LAYOUT.timeline);
  const before = stat(path.join(dir, LAYOUT.script)), tlBefore = stat(tlFile);
  const tlFresh = !!(before && tlBefore && before.mtime <= tlBefore.mtime);
  saveScript(id, { ...script, title });
  if (tlFresh) { const tl = readJson(tlFile, null); if (tl && typeof tl === 'object') writeJson(tlFile, { ...tl, title }); }
  return status(id);
}

/** 同盘直接改名；跨盘时复制后删除 */
function moveAway(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try { fs.renameSync(src, dest); }
  catch (e) { if (e.code !== 'EXDEV') throw e; fs.cpSync(src, dest, { recursive: true }); fs.rmSync(src, { recursive: true, force: true }); }
}

/** 删除第一步：把分集目录移到回收站 <EPISODE_TRASH_DIR>/<时间>-<id>/data。返回回收站位置，失败时用它放回原处 */
export function trashEpisodeData(id) {
  const script = readScript(id);
  const relDir = EPISODE_TRASH_DIR + '/' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + id;
  const abs = path.join(DATA_ROOT, ...relDir.split('/'));
  if (fs.existsSync(abs)) throw new ServiceError('EPISODE_BUSY', '这一集刚刚在删除，稍后再试', 409);
  moveAway(episodeDir(id), path.join(abs, 'data'));
  return { id, title: script?.title || id, rel: relDir, abs };
}

/** 后面的步骤失败时把分集目录放回去，什么都不变 */
export function restoreEpisodeData(t) {
  moveAway(path.join(t.abs, 'data'), episodeDir(t.id));
  try { fs.rmdirSync(t.abs); } catch { /* 不是空目录就留着 */ }
}

/** 删除完成：回收站里写一份说明（怎么放回去），并记进删过的分集清单 */
export function recordDeleted(t, scene) {
  const entry = {
    id: t.id, title: t.title, deletedAt: new Date().toISOString(),
    trash: 'data/video-studio/' + t.rel,
    scene: scene || [],
    restore: {
      data: '把 ' + 'data/video-studio/' + t.rel + '/data 移回 data/video-studio/episodes/' + t.id,
      scene: (scene || []).length ? '把 ' + 'data/video-studio/' + t.rel + '/scene/ 里的内容移回 backend/video-render/scene/episodes/' : null
    }
  };
  writeJson(path.join(t.abs, 'deleted.json'), entry);
  writeJson(DELETED_FILE, { version: 1, deleted: [...deletedList(), entry].slice(-500) });
  return entry;
}

/** 分集状态：每一步是否已完成、是否过期（上游比下游新）。codeIds：video-render /info 返回的已编排分集 */
export function status(id, codeIds = null) {
  const dir = episodeDir(id);
  const script = readJson(path.join(dir, LAYOUT.script), null);
  const manifest = readJson(path.join(dir, LAYOUT.manifest), {});
  const lines = script ? script.segments.flatMap((s) => s.lines) : [];
  // 无旁白句（hold）不需要配音，算作已就绪；silent 是这类句子的数量
  const silent = lines.filter(silentLine).length;
  const voiced = silent + lines.filter((l) => !silentLine(l) && manifest[l.id] && (manifest[l.id].provider === 'recording' || manifest[l.id].tts === l.tts) && fs.existsSync(path.join(dir, manifest[l.id].file))).length;
  const tl = readJson(path.join(dir, LAYOUT.timeline), null);
  const tlStat = stat(path.join(dir, LAYOUT.timeline));
  const scriptStat = stat(path.join(dir, LAYOUT.script));
  const formats = {};
  const style = script?.style || DEFAULT_STYLE_ID;
  for (const f of Object.keys(FORMATS)) {
    const reg = readJson(path.join(dir, LAYOUT.render, f, 'segments.json'), null);
    const renderedFrames = reg ? reg.segments.reduce((a, s) => a + Math.round((s.to - s.from) * reg.fps), 0) : 0;
    const final = path.join(dir, LAYOUT.out, f, id + '_' + f + '.mp4');
    const verify = readJson(path.join(dir, LAYOUT.out, f, 'verify.json'), null);
    formats[f] = {
      renderedFrames,
      frames: tl?.frames || 0,
      renderedStyle: reg ? reg.styleName || DEFAULT_STYLE_ID : null,
      renderStale: !!(reg && tl && (reg.frames !== tl.frames || (reg.timeline && reg.timeline !== timelineKey(tl)) || (reg.styleName || DEFAULT_STYLE_ID) !== style)),
      video: stat(final) ? { file: rel(final), ...stat(final), source: readJson(path.join(dir, LAYOUT.out, f, 'compose-source.json'), null)?.source || null } : null,
      verify: verify ? { ok: verify.ok, at: verify.at, passed: verify.passed, total: verify.total } : null
    };
  }
  return {
    id,
    episode: script?.episode ?? null,
    title: script?.title ?? id,
    lines: lines.length,
    voiced,
    silent,
    style,
    hasCode: codeIds ? codeIds.has(id) : null,
    timeline: tl ? { duration: tl.duration, frames: tl.frames, segments: tl.segments, stale: !!(scriptStat && tlStat && scriptStat.mtime > tlStat.mtime) || voiced < lines.length } : null,
    formats
  };
}

/** 成片是哪条流程合成的：out/<画幅>/compose-source.json {source:'pipeline'|'storyboard', at}。两条流程写同一个成片文件，覆盖前提示用 */
export function writeComposeSource(id, format, source) {
  writeJson(path.join(episodeDir(id), LAYOUT.out, format, 'compose-source.json'), { source, at: new Date().toISOString() });
}

/** 分集目录内文件的绝对路径（拒绝越界） */
export function episodeFile(id, relPath) {
  const dir = episodeDir(id);
  const abs = path.resolve(dir, relPath);
  if (!abs.startsWith(dir + path.sep)) throw new ServiceError('INVALID_PATH', '路径越界', 400);
  return abs;
}

export { readJson, writeJson };
