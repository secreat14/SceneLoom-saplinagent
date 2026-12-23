// 音色档案（TASK-20261216-001）：data/voice-clone/profiles/<编号>/profile.json + reference.wav。
// 删除不是永久删除：整个档案目录移到 data/voice-clone/trash/<时间>-<编号>/。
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

/** 返回给前端的样子：多一个 voiceId（脚本里填的音色）和 mode（有逐字稿=极致克隆，没有=普通克隆） */
function publicProfile(p) {
  return { ...p, voiceId: cloneVoiceId(p.id), mode: p.reference ? (p.text ? 'ultimate' : 'reference') : null };
}

export function readProfile(id) {
  needProfileId(id);
  try { return JSON.parse(fs.readFileSync(fileOf(id), 'utf8')); } catch { throw new ServiceError('PROFILE_NOT_FOUND', '没有这个音色：' + id + '（可能已删除，请在“声音克隆”页重新选择）', 404); }
}
export const getProfile = (id) => publicProfile(readProfile(id));

export function listProfiles() {
  let ids = [];
  try { ids = fs.readdirSync(PROFILES).filter((d) => PROFILE_ID.test(d) && fs.existsSync(fileOf(d))); } catch { /* 还没有音色 */ }
  return ids.map((id) => { try { return publicProfile(JSON.parse(fs.readFileSync(fileOf(id), 'utf8'))); } catch { return null; } })
    .filter(Boolean).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

function cleanName(v) {
  const s = String(v ?? '').trim();
  if (!s || s.length > PROFILE_NAME_MAX || /[\r\n]/.test(s)) throw new ServiceError('INVALID_NAME', '音色名称 1–' + PROFILE_NAME_MAX + ' 字，不能换行', 400);
  return s;
}
function cleanText(v) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (s.length > TEXT_MAX) throw new ServiceError('INVALID_TEXT', '逐字稿最多 ' + TEXT_MAX + ' 字', 400);
  return s;
}

export function createProfile(body = {}) {
  const name = cleanName(body.name);
  let id = body.id != null && body.id !== '' ? needProfileId(body.id) : null;
  if (id && fs.existsSync(dirOf(id))) throw new ServiceError('PROFILE_EXISTS', '音色编号已存在：' + id, 409);
  while (!id) { const c = 'v' + crypto.randomBytes(3).toString('hex'); if (!fs.existsSync(dirOf(c))) id = c; }
  const p = { id, name, note: String(body.note ?? '').trim().slice(0, 200), text: '', reference: null, createdAt: now(), updatedAt: now() };
  writeProfile(p);
  return publicProfile(p);
}

export function updateProfile(id, body = {}) {
  const p = readProfile(id);
  if ('name' in body) p.name = cleanName(body.name);
  if ('note' in body) p.note = String(body.note ?? '').trim().slice(0, 200);
  if ('text' in body) p.text = cleanText(body.text);
  p.updatedAt = now();
  writeProfile(p);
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

/** 上传或录下的参考音：转成单声道 48 kHz WAV，去掉首尾静音，时长要在 3–60 秒 */
export async function saveReference(id, req, name, logger) {
  const p = readProfile(id);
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
  if (!(dur >= REFERENCE_MIN_SEC)) { fs.rmSync(conv, { force: true }); throw new ServiceError('REFERENCE_TOO_SHORT', '参考音去掉首尾静音后只有 ' + dur + ' 秒，至少要 ' + REFERENCE_MIN_SEC + ' 秒（建议 10–20 秒）', 400); }
  if (dur > REFERENCE_MAX_SEC) { fs.rmSync(conv, { force: true }); throw new ServiceError('REFERENCE_TOO_LONG', '参考音 ' + dur + ' 秒，最长 ' + REFERENCE_MAX_SEC + ' 秒（建议剪成 10–20 秒最干净的一段）', 400); }
  fs.renameSync(conv, referenceFile(id));
  // 换了参考音，旧逐字稿就对不上了（逐字稿必须和参考音一字不差），清空让用户重填
  const textCleared = !!(p.reference && p.text);
  if (textCleared) p.text = '';
  p.reference = { file: 'reference.wav', dur, originalName: path.basename(String(name)).slice(0, 120), at: now() };
  p.updatedAt = now();
  writeProfile(p);
  logger?.info('参考音已更新', { profile: id, dur });
  return { ...publicProfile(p), textCleared };
}
