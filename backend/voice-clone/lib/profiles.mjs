// 音色档案（TASK-20261216-001）：data/voice-clone/profiles/<编号>/profile.json + reference.wav。
// 删除不是永久删除：整个档案目录移到 data/voice-clone/trash/<时间>-<编号>/。
// 2026-12-23（TASK-20261223-001）：只有“极致克隆”（录音 + 一字不差的文字）。顺序固定：写好要朗读的文字 → 照着录音 → 生成。
// 生成后文字和录音不再修改，想换就新建一个音色；没生成的音色不能试听和配音。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ServiceError } from '../../../contracts/video-service.mjs';
import { PROFILE_ID, PROFILE_NAME_MAX, REFERENCE_MIN_SEC, REFERENCE_MAX_SEC, cloneVoiceId } from '../../../contracts/voice-clone.mjs';
import { DATA } from './setup.mjs';

export const PROFILES = path.join(DATA, 'profiles');
const TRASH = path.join(DATA, 'trash');
const TEXT_MAX = 1000;
const now = () => new Date().toISOString();
const dirOf = (id) => path.join(PROFILES, id);
const fileOf = (id) => path.join(dirOf(id), 'profile.json');
export const referenceFile = (id) => path.join(dirOf(id), 'reference.wav');

export function needProfileId(id) {
  const s = String(id || '');
  if (!PROFILE_ID.test(s)) throw new ServiceError('INVALID_PROFILE', '音色编号不对：' + s.slice(0, 40), 400);
  return s;
}

function writeProfile(p) {
  fs.mkdirSync(dirOf(p.id), { recursive: true });
  const f = fileOf(p.id);
  fs.writeFileSync(f + '.tmp', JSON.stringify(p, null, 2) + '\n');
  fs.renameSync(f + '.tmp', f);
}

/**
 * 旧档案（2026-12-23 以前建的，没有 fixedAt）：录音和文字都有的，当作已生成的固定版本，分集照常使用；
 * 缺文字的从写文字开始。新录音会记下当时照着读的文字（reference.text），文字改了就要重新录。
 */
function upgrade(p) {
  if (p.fixedAt === undefined) p.fixedAt = p.text && p.reference && p.reference.text === undefined ? p.updatedAt : null;
  return p;
}

/** 走到哪一步：script 写文字 / record 录音 / generate 可以生成 / fixed 已生成，不再改 */
function stageOf(p) {
  if (p.fixedAt) return 'fixed';
  if (!p.text) return 'script';
  return p.reference && p.reference.text === p.text ? 'generate' : 'record';
}

/** 返回给前端的样子：多一个 voiceId（脚本里填的音色）、stage（走到哪一步）和 mode（已生成的都是极致克隆） */
function publicProfile(p) {
  const { text: _read, ...ref } = p.reference || {};
  return { ...p, reference: p.reference ? ref : null, voiceId: cloneVoiceId(p.id), stage: stageOf(p), mode: p.fixedAt ? 'ultimate' : null };
}

function needDraft(p) {
  if (p.fixedAt) throw new ServiceError('PROFILE_FIXED', '音色“' + p.name + '”已经生成，文字和录音不能再改。想换就新建一个音色', 409);
  return p;
}
/** 试听和配音只能用已生成的音色 */
export function readFixed(id) {
  const p = readProfile(id);
  if (!p.fixedAt) throw new ServiceError('PROFILE_NOT_GENERATED', '音色“' + p.name + '”还没有生成：请先到素材库 → 音色素材，写好文字、录音，再点“生成”', 409);
  return p;
}

export function readProfile(id) {
  needProfileId(id);
  try { return upgrade(JSON.parse(fs.readFileSync(fileOf(id), 'utf8'))); } catch { throw new ServiceError('PROFILE_NOT_FOUND', '没有这个音色：' + id + '（可能已删除，请在“声音克隆”页重新选择）', 404); }
}
export const getProfile = (id) => publicProfile(readProfile(id));

export function listProfiles() {
  let ids = [];
  try { ids = fs.readdirSync(PROFILES).filter((d) => PROFILE_ID.test(d) && fs.existsSync(fileOf(d))); } catch { /* 还没有音色 */ }
  return ids.map((id) => { try { return publicProfile(upgrade(JSON.parse(fs.readFileSync(fileOf(id), 'utf8')))); } catch { return null; } })
    .filter(Boolean).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

function cleanName(v) {
  const s = String(v ?? '').trim();
  if (!s || s.length > PROFILE_NAME_MAX || /[\r\n]/.test(s)) throw new ServiceError('INVALID_NAME', '音色名称 1–' + PROFILE_NAME_MAX + ' 字，不能换行', 400);
  return s;
}
function cleanText(v) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!s) throw new ServiceError('INVALID_TEXT', '先输入要朗读的内容', 400);
  if (s.length > TEXT_MAX) throw new ServiceError('INVALID_TEXT', '要朗读的内容最多 ' + TEXT_MAX + ' 字', 400);
  return s;
}

export function createProfile(body = {}) {
  const name = cleanName(body.name);
  let id = body.id != null && body.id !== '' ? needProfileId(body.id) : null;
  if (id && fs.existsSync(dirOf(id))) throw new ServiceError('PROFILE_EXISTS', '音色编号已存在：' + id, 409);
  while (!id) { const c = 'v' + crypto.randomBytes(3).toString('hex'); if (!fs.existsSync(dirOf(c))) id = c; }
  const p = { id, name, note: String(body.note ?? '').trim().slice(0, 200), text: '', reference: null, fixedAt: null, createdAt: now(), updatedAt: now() };
  writeProfile(p);
  return publicProfile(p);
}

export function updateProfile(id, body = {}) {
  const p = readProfile(id);
  if ('name' in body) p.name = cleanName(body.name);
  if ('note' in body) p.note = String(body.note ?? '').trim().slice(0, 200);
  if ('text' in body) { needDraft(p); p.text = cleanText(body.text); }
  p.updatedAt = now();
  writeProfile(p);
  return publicProfile(p);
}

/** 生成：把现在的文字和录音定为固定版本。已经生成过的原样返回 */
export function generateProfile(id, logger) {
  const p = readProfile(id);
  const stage = stageOf(p);
  if (stage === 'fixed') return publicProfile(p);
  if (stage === 'script') throw new ServiceError('SCRIPT_REQUIRED', '先输入要朗读的内容并保存', 409);
  if (stage === 'record') throw p.reference
    ? new ServiceError('REFERENCE_STALE', '文字改过了，和之前的录音对不上，请照着新的文字重新录', 409)
    : new ServiceError('REFERENCE_MISSING', '先照着文字录一段音', 409);
  if (!fs.existsSync(referenceFile(id))) throw new ServiceError('REFERENCE_MISSING', '录音文件不见了，请重新录', 409);
  p.fixedAt = now();
  p.updatedAt = p.fixedAt;
  writeProfile(p);
  logger?.info('音色已生成', { profile: id, dur: p.reference.dur, chars: [...p.text].length });
  return publicProfile(p);
}

export function deleteProfile(id) {
  readProfile(id);
  const stamp = now().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
  const dest = path.join(TRASH, stamp + '-' + id);
  fs.mkdirSync(TRASH, { recursive: true });
  fs.renameSync(dirOf(id), dest);
  return { deleted: id, trash: path.relative(path.dirname(DATA), dest).split(path.sep).join('/') };
}

const probe = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8', timeout: 30000 }).trim());

/** 照着已保存的文字录下（或上传）的录音：转成单声道 48 kHz WAV，去掉首尾静音，时长要在 3–60 秒。生成前可以重录 */
export async function saveReference(id, req, name, logger) {
  const read = needDraft(readProfile(id)).text;
  if (!read) throw new ServiceError('SCRIPT_REQUIRED', '先输入要朗读的内容并保存，再录音', 409);
  const ext = path.extname(String(name || '')).toLowerCase();
  if (!/^\.(mp3|wav|m4a|aac|ogg|flac|webm|mp4|caf|aiff)$/.test(ext)) throw new ServiceError('UNSUPPORTED_AUDIO', '只能上传 mp3、wav、m4a、aac、ogg、flac、webm、caf、aiff 录音', 400);
  const dir = dirOf(id);
  const tmp = path.join(dir, '.upload-' + crypto.randomUUID() + ext);
  await new Promise((resolve, reject) => {
    let size = 0;
    const out = fs.createWriteStream(tmp);
    req.on('data', (c) => { size += c.length; if (size > 100 * 1024 * 1024) { req.destroy(); out.destroy(); reject(new ServiceError('BODY_TOO_LARGE', '录音超过 100 MB', 413)); } });
    req.on('error', reject); out.on('error', reject); out.on('finish', resolve);
    req.pipe(out);
  }).catch((e) => { fs.rmSync(tmp, { force: true }); throw e; });
  const conv = path.join(dir, '.reference-' + crypto.randomUUID() + '.wav');
  try {
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', tmp,
      '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse',
      '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', conv], { timeout: 180000 });
  } catch {
    fs.rmSync(conv, { force: true });
    throw new ServiceError('INVALID_AUDIO', '读不出这个录音（可能已损坏或格式不对）', 400);
  } finally { fs.rmSync(tmp, { force: true }); }
  let dur = 0;
  try { dur = Math.round(probe(conv) * 100) / 100; } catch { /* 下面报错 */ }
  if (!(dur >= REFERENCE_MIN_SEC)) { fs.rmSync(conv, { force: true }); throw new ServiceError('REFERENCE_TOO_SHORT', '录音去掉首尾静音后只有 ' + dur + ' 秒，至少要 ' + REFERENCE_MIN_SEC + ' 秒（建议 10–20 秒）', 400); }
  if (dur > REFERENCE_MAX_SEC) { fs.rmSync(conv, { force: true }); throw new ServiceError('REFERENCE_TOO_LONG', '录音 ' + dur + ' 秒，最长 ' + REFERENCE_MAX_SEC + ' 秒。请把要朗读的内容改短一些（10–20 秒最合适）再录', 400); }
  // 上传和转码要一会儿：重新读一遍，这期间已经生成或删除的不能再换录音
  let p;
  try { p = needDraft(readProfile(id)); } catch (e) { fs.rmSync(conv, { force: true }); throw e; }
  fs.renameSync(conv, referenceFile(id));
  p.reference = { file: 'reference.wav', dur, originalName: path.basename(String(name)).slice(0, 120), at: now(), text: read };
  p.updatedAt = now();
  writeProfile(p);
  logger?.info('录音已保存', { profile: id, dur });
  return publicProfile(p);
}
