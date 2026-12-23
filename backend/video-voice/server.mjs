// video-voice：逐句配音并实测时长。提供商：MiniMax（用户自己的 API Key）；音色写 clone:<音色> 的句子交给本机 voice-clone 服务（2026-12-16）。接口见 CONTRACT.md。
// 密钥只保存在 local-secrets/api-keys/tts-minimax.json（权限 600），任何接口都不返回密钥本身。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { startService, createJobs, createLogger, readJson, servicePort, peerUrl, ServiceError, APP_ROOT } from '../../contracts/video-service.mjs';
import { LAYOUT, silentLine } from '../../contracts/video-episode.mjs';
import { isCloneVoice, cloneProfileId } from '../../contracts/voice-clone.mjs';
import { synthesize, REGIONS, MODELS, EMOTIONS } from './lib/minimax.mjs';
import { generateMusic, MUSIC_MODELS } from './lib/music.mjs';

const NAME = 'video-voice';
const logger = createLogger(NAME);
const jobs = createJobs(logger);
const DATA_ROOT = path.join(APP_ROOT, 'data', 'video-studio');
const KEY_FILE = path.join(APP_ROOT, 'local-secrets', 'api-keys', 'tts-minimax.json');
const SETTINGS_FILE = path.join(APP_ROOT, 'config', 'video-voice.json');
// 用量记录（只记次数、字数、秒数，不记文本和密钥）：data/video-voice/usage.json
const USAGE_FILE = path.join(APP_ROOT, 'data', 'video-voice', 'usage.json');
function readUsage() { try { return JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8')); } catch { return { months: {}, recent: [] }; } }
function recordUsage(kind, { chars = 0, seconds = 0, episode = null } = {}) {
  try {
    const u = readUsage();
    const ym = new Date().toISOString().slice(0, 7);
    const m = u.months[ym] || (u.months[ym] = { ttsCalls: 0, ttsChars: 0, ttsSeconds: 0, musicCalls: 0, musicSeconds: 0 });
    if (kind === 'tts') { m.ttsCalls++; m.ttsChars += chars; m.ttsSeconds = +(m.ttsSeconds + seconds).toFixed(2); }
    else { m.musicCalls++; m.musicSeconds = +(m.musicSeconds + seconds).toFixed(2); }
    u.recent = [{ at: new Date().toISOString(), kind, chars, seconds: +seconds.toFixed(2), episode }, ...(u.recent || [])].slice(0, 30);
    fs.mkdirSync(path.dirname(USAGE_FILE), { recursive: true });
    fs.writeFileSync(USAGE_FILE, JSON.stringify(u, null, 2) + '\n');
  } catch (e) { logger.warn('用量记录写入失败', { message: e.message }); }
}
/** 这一集还要配音哪些句子（和 synthesizeEpisode 用同一套判断；不调用付费接口） */
// 音色优先级：句子自己的设置 > 说话角色（script.voices[speaker]）> 全集（script.voice）
// 用户上传的录音（manifest provider 'recording'）一直有效，直到用户删除或要求 AI 重配（force）
// voice_id（2026-12-17，只用于 /plan 估算）：假设 only 里的句子（没有 only 时是整集）改用这个音色
function voicePlan(dir, { only = null, force = [], voice_id = null } = {}) {
  const script = readJsonFile(path.join(dir, LAYOUT.script), null);
  if (!script) throw new ServiceError('SCRIPT_MISSING', '分集脚本不存在', 404);
  const manifest = readJsonFile(path.join(dir, LAYOUT.manifest), {});
  const voice = script.voice || {};
  // 无旁白句（hold，2026-12-11）不配音：不进计划，也不会被合成或扣费
  const lines = script.segments.flatMap((s) => s.lines).filter((l) => !silentLine(l));
  const v = (l) => {
    const sp = (l.speaker && script.voices?.[l.speaker]) || {};
    const id = voice_id && (!only || only.includes(l.id)) ? voice_id : l.voice_id || sp.voice_id || voice.voice_id;
    return { voice_id: id, speed: l.speed ?? sp.speed ?? voice.speed ?? 1, emotion: l.emotion ?? sp.emotion ?? voice.emotion ?? null };
  };
  // 为什么要配：null 表示不用配（已是最新，或是用户录音）
  const why = (m, l) => {
    if (!m) return 'new';
    if (!fs.existsSync(path.join(dir, m.file))) return 'missing';
    if (m.provider === 'recording') return null;
    const cur = v(l);
    if (m.tts !== l.tts) return 'text';
    if (m.voice_id !== cur.voice_id) return 'voice';
    if (m.speed !== cur.speed) return 'speed';
    if ((m.emotion ?? null) !== cur.emotion) return 'emotion';
    return null;
  };
  const same = (m, l) => why(m, l) === null;
  const scope = lines.filter((l) => !only || only.includes(l.id));
  const todo = scope.filter((l) => force.includes(l.id) || !same(manifest[l.id], l));
  const reasonOf = (l) => why(manifest[l.id], l) || (force.includes(l.id) ? 'forced' : null);
  return { lines, scope, todo, v, same, reasonOf, manifest, script };
}

const readJsonFile = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const lineIds = (x) => Array.isArray(x) ? x.filter((i) => typeof i === 'string' && /^[a-z0-9_-]{1,40}$/i.test(i)).slice(0, 500) : null;
const settings = () => ({ provider: 'minimax', region: 'intl', model: 'speech-2.6-hd', ...readJsonFile(SETTINGS_FILE, {}) });
const apiKey = () => readJsonFile(KEY_FILE, {})?.api_key || '';

// 本地凭据总账（规则 05）：只登记相对路径与用途，不写密钥值
const LEDGER = path.join(APP_ROOT, 'local-secrets', 'notes', 'project-secrets.json');
function updateLedger(present) {
  try {
    const exists = fs.existsSync(LEDGER);
    const ledger = exists ? readJsonFile(LEDGER, null) : { schema_version: 1, project: {}, credentials: [] };
    if (!ledger) { logger.warn('凭据总账无法解析，未修改'); return; }
    ledger.credentials = (ledger.credentials || []).filter((c) => c.id !== 'tts-minimax');
    if (present) ledger.credentials.push({ id: 'tts-minimax', category: 'api-key', service: 'video-voice', environment: 'local', purpose: '教学视频配音（MiniMax T2A，用户自填）', credential_file: '../api-keys/tts-minimax.json', rotation_or_expiry: 'NOT_APPLICABLE', notes: '由配音设置页面写入；删除密钥时同步移除本条' });
    ledger.project = { ...(ledger.project || {}), last_updated: new Date().toISOString().slice(0, 10) };
    fs.mkdirSync(path.dirname(LEDGER), { recursive: true, mode: 0o700 });
    const tmp = LEDGER + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(ledger, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, LEDGER);
  } catch (error) { logger.warn('凭据总账更新失败', { error: error.message }); }
}

function publicConfig() {
  const s = settings();
  return { provider: s.provider, region: s.region, model: s.model, configured: !!apiKey(), regions: REGIONS, models: MODELS, emotions: EMOTIONS };
}

function saveConfig(b) {
  const s = settings();
  if (b.region != null) { if (!REGIONS[b.region]) throw new ServiceError('INVALID_REGION', '未知区域：' + b.region, 400); s.region = b.region; }
  if (b.model != null) { if (typeof b.model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/.test(b.model)) throw new ServiceError('INVALID_MODEL', '模型名只能是字母、数字、点、横线和下划线（≤60）', 400); s.model = b.model; }
  fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ provider: 'minimax', region: s.region, model: s.model }, null, 2) + '\n');
  if (b.apiKey != null) {
    const key = String(b.apiKey).trim();
    if (key.length < 16 || key.length > 4096 || /\s/.test(key)) throw new ServiceError('INVALID_KEY', 'API Key 格式不对（应为一整段不含空格的字符串）', 400);
    fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true, mode: 0o700 });
    fs.chmodSync(path.dirname(KEY_FILE), 0o700);
    const tmp = KEY_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ provider: 'minimax', api_key: key, saved_at: new Date().toISOString() }, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, KEY_FILE);
    fs.chmodSync(KEY_FILE, 0o600);
    updateLedger(true);
    logger.info('配音 API Key 已更新');   // 不记录密钥内容
  }
  return publicConfig();
}

function recordingTarget(url) {
  const dir = path.resolve(DATA_ROOT, String(url.searchParams.get('episodeDir') || ''));
  if (!dir.startsWith(path.join(DATA_ROOT, 'episodes') + path.sep)) throw new ServiceError('INVALID_PATH', 'episodeDir 必须位于 data/video-studio/episodes/ 内', 400);
  const line = String(url.searchParams.get('line') || '');
  if (!/^[a-z0-9_-]{1,40}$/i.test(line)) throw new ServiceError('INVALID_LINE', '句子编号不对', 400);
  const script = readJsonFile(path.join(dir, LAYOUT.script), null);
  if (!script?.segments.some((s) => s.lines.some((l) => l.id === line))) throw new ServiceError('INVALID_LINE', '脚本里没有这句：' + line, 404);
  return { dir, line };
}
const probe = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 本机克隆音色（2026-12-16，TASK-20261216-001）：音色写成 clone:<音色> 的句子交给 voice-clone 服务合成，
 * 不用 MiniMax Key、不扣费、不计入用量。返回 WAV 原始字节；一句可能要几十秒（第一次还要加载模型）。
 */
async function cloneSynthesize({ profile, text, speed }, signal) {
  let base;
  try { base = peerUrl('voice-clone'); } catch { throw new ServiceError('CLONE_UNAVAILABLE', '声音克隆服务没有启动：请在设置里重启应用后再配音', 503); }
  let res;
  try {
    res = await fetch(base + '/synthesize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile, text, speed }), signal: AbortSignal.any([signal, AbortSignal.timeout(20 * 60 * 1000)]) });
  } catch (error) {
    if (signal.aborted) throw Object.assign(new Error('已取消'), { code: 'CANCELLED' });
    throw new ServiceError('CLONE_UNREACHABLE', 'voice-clone POST /synthesize 无法连接：' + error.message, 502);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ServiceError(data.error?.code || 'CLONE_FAILED', 'voice-clone：' + (data.error?.message || 'HTTP ' + res.status), res.status >= 500 ? 502 : res.status);
  }
  return Buffer.from(await res.arrayBuffer());
}

/** voice-clone 的 JSON 接口（状态、预加载模型、查任务） */
async function cloneCall(method, route, body, signal) {
  const base = peerUrl('voice-clone');
  const res = await fetch(base + route, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ServiceError(data.error?.code || 'CLONE_FAILED', 'voice-clone ' + method + ' ' + route + '：' + (data.error?.message || 'HTTP ' + res.status), res.status >= 500 ? 502 : res.status);
  return data;
}
const cancelled = () => Object.assign(new Error('已取消'), { code: 'CANCELLED' });

/**
 * 第一句克隆音色之前（2026-12-17，TASK-20261217-004）：模型没加载就先加载，页面能看到“正在加载模型”这一步和用时。
 * 读不到 voice-clone 状态时跳过，第一次合成时由 voice-clone 自己加载。
 */
async function ensureCloneModel(ctx, onLoading) {
  let st;
  try { st = await cloneCall('GET', '/status', null, ctx.signal); }
  catch (error) { if (ctx.signal.aborted) throw cancelled(); ctx.log('  读不到声音克隆服务的状态（' + error.message + '），第一次合成时再加载模型'); return; }
  const w = st.worker || {};
  if (w.state === 'ready' || w.state === 'busy') { ctx.log('  克隆模型已加载，直接合成'); return; }
  if (st.engine && st.engine.ready === false) throw new ServiceError('ENGINE_NOT_INSTALLED', '声音克隆引擎还没安装好：请在“素材库 → 音色素材”里点“安装引擎”', 409);
  onLoading();
  ctx.log('  加载克隆模型 VoxCPM2' + (w.loadSeconds ? '（上次用时 ' + w.loadSeconds + ' 秒）' : '（第一次可能要 1–2 分钟）') + '…');
  const t0 = Date.now();
  let job = await cloneCall('POST', '/engine/start', {}, ctx.signal);
  while (job.state === 'running') {
    await sleep(1000);
    if (ctx.signal.aborted) throw cancelled();
    job = await cloneCall('GET', '/jobs/' + job.id, null, ctx.signal);
  }
  if (job.state !== 'done') throw new ServiceError(job.error?.code || 'CLONE_FAILED', '加载克隆模型失败：' + (job.error?.message || job.state), job.error?.code === 'ENGINE_NOT_INSTALLED' ? 409 : 502);
  ctx.log('  模型已就绪，用时 ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒');
}

/** 只为“没配过 / 文本或音色变了 / 文件丢了”的句子重新配音 */
async function synthesizeEpisode(dir, ctx, opt = {}) {
  const manifestFile = path.join(dir, LAYOUT.manifest);
  const { lines, todo, v, manifest } = voicePlan(dir, opt);
  ctx.log('共 ' + lines.length + ' 句，需要配音 ' + todo.length + ' 句');
  if (!todo.length) return { lines: lines.length, synthesized: 0 };
  // 只有要用 MiniMax 的句子才需要 Key；全是克隆音色（clone:<音色>）时不读密钥
  const needKey = todo.some((l) => !isCloneVoice(v(l).voice_id));
  const key = needKey ? apiKey() : '';
  if (needKey && !key) throw new ServiceError('TTS_NOT_CONFIGURED', '还没有配置配音 API Key：请在“配音设置”里填写你自己的 MiniMax API Key', 409);
  const s = settings();
  fs.mkdirSync(path.join(dir, LAYOUT.audio), { recursive: true });
  let n = 0;
  let cloneReady = false;
  // 逐句进度（2026-12-17）：stage loading = 加载克隆模型，synth = 合成 current 这句；finished 是已完成的句子
  const finished = [];
  let stage = 'synth', current = null, provider = null;
  const report = () => ctx.progress({ done: n, total: todo.length, stage, current, provider, finished });
  const doneOne = (id, dur, prov) => { n++; finished.push({ id, dur, provider: prov }); current = null; report(); };
  report();
  for (const l of todo) {
    if (ctx.signal.aborted) throw cancelled();
    const voiceOf = v(l);
    if (!voiceOf.voice_id) throw new ServiceError('VOICE_ID_MISSING', '脚本没有设置音色（voice.voice_id）', 400);
    if (isCloneVoice(voiceOf.voice_id)) {
      // 本机克隆：WAV 转成和其他配音一样的单声道 32 kHz mp3；情绪设置对克隆音色不起作用
      const profile = cloneProfileId(voiceOf.voice_id);
      if (!cloneReady) {
        ctx.log('  用本机克隆音色 ' + voiceOf.voice_id + ' 合成（不扣费）');
        await ensureCloneModel(ctx, () => { stage = 'loading'; current = null; provider = 'clone'; report(); });
        cloneReady = true;
      }
      stage = 'synth'; current = l.id; provider = 'clone'; report();
      const wav = await cloneSynthesize({ profile, text: l.tts, speed: voiceOf.speed }, ctx.signal);
      const relFile = LAYOUT.audio + '/' + l.id + '.mp3';
      const tmp = path.join(dir, LAYOUT.audio, '.clone-' + crypto.randomUUID() + '.wav');
      fs.writeFileSync(tmp, wav);
      try { execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', tmp, '-ac', '1', '-ar', '32000', '-b:a', '128k', path.join(dir, relFile)], { timeout: 120000 }); }
      catch { throw new ServiceError('CLONE_FAILED', '克隆音频转码失败：' + l.id, 500); }
      finally { fs.rmSync(tmp, { force: true }); }
      const dur = Math.round(probe(path.join(dir, relFile)) * 1000) / 1000;
      manifest[l.id] = { tts: l.tts, voice_id: voiceOf.voice_id, speed: voiceOf.speed, emotion: voiceOf.emotion, file: relFile, dur, provider: 'voice-clone', model: 'VoxCPM2' };
      fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
      doneOne(l.id, dur, 'clone');
      ctx.log('  ' + l.id + ' ' + dur.toFixed(2) + 's（克隆）');
      continue;
    }
    if (voiceOf.emotion && !EMOTIONS.includes(voiceOf.emotion)) throw new ServiceError('INVALID_EMOTION', '不支持的情绪：' + voiceOf.emotion, 400);
    stage = 'synth'; current = l.id; provider = 'minimax'; report();
    let out;
    for (let attempt = 0; ; attempt++) {
      try { out = await synthesize({ apiKey: key, region: s.region, model: s.model, text: l.tts, voice: voiceOf }); break; }
      catch (error) {
        if (!error.retry || attempt >= 3) throw error;
        ctx.log('  ' + l.id + ' 重试（' + error.code + '）');
        await sleep(2000 * (attempt + 1));
      }
    }
    const relFile = LAYOUT.audio + '/' + l.id + '.mp3';
    fs.writeFileSync(path.join(dir, relFile), out.audio);
    const dur = Math.round(probe(path.join(dir, relFile)) * 1000) / 1000;
    manifest[l.id] = { tts: l.tts, voice_id: voiceOf.voice_id, speed: voiceOf.speed, emotion: voiceOf.emotion, file: relFile, dur, provider: 'minimax', model: s.model };
    recordUsage('tts', { chars: [...l.tts].length, seconds: dur, episode: path.basename(dir) });
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');   // 逐句落盘，中断后不重复计费
    doneOne(l.id, dur, 'minimax');
    ctx.log('  ' + l.id + ' ' + dur.toFixed(2) + 's');
  }
  return { lines: lines.length, synthesized: n };
}

startService({
  name: NAME,
  port: servicePort(4530),
  logger,
  routes: [
    ['GET', '/health', () => ({ ready: true, service: NAME })],
    ['GET', '/config', () => publicConfig()],
    ['PUT', '/config', async (req) => saveConfig(await readJson(req, 16 * 1024))],
    // 用量：本月和最近 30 次（只记次数、字数、秒数）
    ['GET', '/usage', () => { const u = readUsage(); const ym = new Date().toISOString().slice(0, 7); return { month: ym, current: u.months[ym] || { ttsCalls: 0, ttsChars: 0, ttsSeconds: 0, musicCalls: 0, musicSeconds: 0 }, months: u.months, recent: u.recent || [] }; }],
    // 预估：这一集还要配音几句、多少字（不调用付费接口）
    ['POST', '/plan', async (req) => {
      const b = await readJson(req);
      const dir = path.resolve(DATA_ROOT, String(b.episodeDir || ''));
      if (!dir.startsWith(path.join(DATA_ROOT, 'episodes') + path.sep)) throw new ServiceError('INVALID_PATH', 'episodeDir 必须位于 data/video-studio/episodes/ 内', 400);
      // 2026-12-17：only / force 生效；voice_id 假设换音色；detail 返回逐句明细
      const voiceId = b.voice_id == null || b.voice_id === '' ? null : String(b.voice_id).trim();
      if (voiceId !== null && (!voiceId || voiceId.length > 100)) throw new ServiceError('INVALID_VOICE', 'voice_id 要 1–100 字', 400);
      const { lines, scope, todo, v, manifest, reasonOf } = voicePlan(dir, { only: lineIds(b.only), force: lineIds(b.force) || [], voice_id: voiceId });
      // 2026-12-16：clone 为用本机克隆音色的句子（免费）；paid / paidChars 为要用 MiniMax 扣费的句子和字数
      const paid = todo.filter((l) => !isCloneVoice(v(l).voice_id));
      const out = { lines: lines.length, todo: todo.length, chars: todo.reduce((a, l) => a + [...l.tts].length, 0), ids: todo.map((l) => l.id), configured: !!apiKey(), provider: 'minimax', clone: todo.length - paid.length, paid: paid.length, paidChars: paid.reduce((a, l) => a + [...l.tts].length, 0) };
      if (b.detail === true) {
        const inTodo = new Set(todo.map((l) => l.id));
        out.items = todo.map((l) => { const x = v(l); return { id: l.id, text: l.tts, chars: [...l.tts].length, voice_id: x.voice_id || null, speed: x.speed, emotion: x.emotion, provider: isCloneVoice(x.voice_id) ? 'clone' : 'minimax', reason: reasonOf(l) }; });
        const rest = scope.filter((l) => !inTodo.has(l.id));
        out.skipped = { recording: rest.filter((l) => manifest[l.id]?.provider === 'recording').length, same: rest.filter((l) => manifest[l.id]?.provider !== 'recording').length };
      }
      return out;
    }],
    ['DELETE', '/config', () => { fs.rmSync(KEY_FILE, { force: true }); updateLedger(false); logger.info('配音 API Key 已删除'); return publicConfig(); }],
    // 生成一首纯音乐背景曲，存到 <分集>/bgm/theme-<时间>.mp3；不改 bgm.json（试听确认后再换）。会扣费：只请求一次
    ['POST', '/jobs/music', async (req) => {
      const b = await readJson(req);
      const dir = path.resolve(DATA_ROOT, String(b.episodeDir || ''));
      if (!dir.startsWith(path.join(DATA_ROOT, 'episodes') + path.sep)) throw new ServiceError('INVALID_PATH', 'episodeDir 必须位于 data/video-studio/episodes/ 内', 400);
      const prompt = String(b.prompt || '').trim();
      if (!prompt || prompt.length > 2000) throw new ServiceError('INVALID_PROMPT', '音乐描述必填，最多 2000 字', 400);
      const model = MUSIC_MODELS.includes(b.model) ? b.model : 'music-3.0';
      const key = apiKey();
      if (!key) throw new ServiceError('TTS_NOT_CONFIGURED', '还没有配置 MiniMax API Key', 409);
      const s = settings();
      return jobs.start('music', { episodeDir: path.relative(DATA_ROOT, dir), model, region: s.region }, async (ctx) => {
        ctx.log('请求 MiniMax 音乐生成（' + model + '，纯音乐，' + s.region + '）');
        const r = await generateMusic({ apiKey: key, region: s.region, model, prompt });
        const name = 'theme-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '.mp3';
        fs.mkdirSync(path.join(dir, 'bgm'), { recursive: true });
        fs.writeFileSync(path.join(dir, 'bgm', name), r.audio);
        let duration = r.durationMs != null ? r.durationMs / 1000 : null;
        try { duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(dir, 'bgm', name)], { encoding: 'utf8' }).trim()) || duration; } catch {}
        recordUsage('music', { seconds: duration || 0, episode: path.basename(dir) });
        ctx.log('已保存 bgm/' + name + '（' + (duration ? duration.toFixed(1) + ' 秒' : '时长未知') + '）');
        return { file: 'bgm/' + name, duration, model, traceId: r.traceId };
      });
    }],
    ['POST', '/jobs/synthesize', async (req) => {
      const b = await readJson(req);
      const dir = path.resolve(DATA_ROOT, String(b.episodeDir || ''));
      if (!dir.startsWith(path.join(DATA_ROOT, 'episodes') + path.sep)) throw new ServiceError('INVALID_PATH', 'episodeDir 必须位于 data/video-studio/episodes/ 内', 400);
      const busy = jobs.running('synthesize').find((j) => j.input.dir === dir);
      if (busy) return busy;
      // only：只看这些句子；force：这些句子即使没变也重新配音（“只重配这一句”）
      const opt = { only: lineIds(b.only), force: lineIds(b.force) || [] };
      return jobs.start('synthesize', { dir, ...opt }, (ctx) => synthesizeEpisode(dir, ctx, opt));
    }],
    // 用户自己的录音代替 AI 配音：请求体是音频文件本身。转成 mp3 存到 audio/<句子>.mp3，原来的 AI 配音备份为 audio/<句子>.ai.mp3
    ['POST', '/recording', async (req, res, m, url) => {
      const { dir, line } = recordingTarget(url);
      const ext = path.extname(String(url.searchParams.get('name') || '')).toLowerCase();
      if (!/^\.(mp3|wav|m4a|aac|ogg|flac|webm)$/.test(ext)) throw new ServiceError('UNSUPPORTED_AUDIO', '只能上传 mp3、wav、m4a、aac、ogg、flac、webm 录音', 400);
      const tmp = path.join(dir, LAYOUT.audio, '.rec-' + crypto.randomUUID() + ext);
      fs.mkdirSync(path.dirname(tmp), { recursive: true });
      await new Promise((resolve, reject) => {
        let size = 0;
        const out = fs.createWriteStream(tmp);
        req.on('data', (c) => { size += c.length; if (size > 50 * 1024 * 1024) { req.destroy(); out.destroy(); reject(new ServiceError('BODY_TOO_LARGE', '录音超过 50 MB', 413)); } });
        req.on('error', reject); out.on('error', reject); out.on('finish', resolve);
        req.pipe(out);
      }).catch((e) => { fs.rmSync(tmp, { force: true }); throw e; });
      const manifestFile = path.join(dir, LAYOUT.manifest);
      const manifest = readJsonFile(manifestFile, {});
      const relFile = LAYOUT.audio + '/' + line + '.mp3';
      const abs = path.join(dir, relFile);
      const conv = abs + '.tmp.mp3';
      try { execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', tmp, '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse', '-ac', '1', '-ar', '32000', '-b:a', '128k', conv], { timeout: 120000 }); }
      catch { fs.rmSync(tmp, { force: true }); fs.rmSync(conv, { force: true }); throw new ServiceError('INVALID_AUDIO', '读不出这个录音（可能已损坏或格式不对）', 400); }
      fs.rmSync(tmp, { force: true });
      const old = manifest[line];
      if (old && old.provider !== 'recording' && fs.existsSync(abs)) { fs.renameSync(abs, path.join(dir, LAYOUT.audio, line + '.ai.mp3')); }
      fs.renameSync(conv, abs);
      const dur = Math.round(probe(abs) * 1000) / 1000;
      if (!dur || dur < 0.2) throw new ServiceError('INVALID_AUDIO', '录音太短', 400);
      manifest[line] = { tts: old?.tts ?? null, file: relFile, dur, provider: 'recording', at: new Date().toISOString(), ai: old && old.provider !== 'recording' ? { ...old, file: LAYOUT.audio + '/' + line + '.ai.mp3' } : old?.ai || null };
      fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
      logger.info('录音已替换配音', { line, dur });
      return { line, dur, provider: 'recording' };
    }],
    // 删除录音：有备份的 AI 配音就换回来，没有就下次渲染时重新配音
    ['DELETE', '/recording', (req, res, m, url) => {
      const { dir, line } = recordingTarget(url);
      const manifestFile = path.join(dir, LAYOUT.manifest);
      const manifest = readJsonFile(manifestFile, {});
      const cur = manifest[line];
      if (!cur || cur.provider !== 'recording') throw new ServiceError('NO_RECORDING', '这句没有录音', 404);
      const abs = path.join(dir, cur.file);
      fs.rmSync(abs, { force: true });
      if (cur.ai && fs.existsSync(path.join(dir, cur.ai.file))) { fs.renameSync(path.join(dir, cur.ai.file), abs); manifest[line] = { ...cur.ai, file: cur.file }; }
      else delete manifest[line];
      fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
      return { line, restored: !!manifest[line] };
    }],
    ['GET', /^\/jobs\/([0-9a-f-]{36})$/, (req, res, m) => jobs.get(m[1])],
    ['POST', /^\/jobs\/([0-9a-f-]{36})\/cancel$/, (req, res, m) => jobs.cancel(m[1])]
  ]
});
