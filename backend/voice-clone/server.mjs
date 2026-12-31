// voice-clone：本机声音克隆（VoxCPM2，Apache-2.0）。管理音色档案（文字 + 照着读的录音，生成后固定），按需启动 Python 引擎合成。
// 前端经 video-studio 的 /voice-clone/* 转发访问；video-voice 配音时遇到 clone:<音色> 调 POST /synthesize。接口见 CONTRACT.md。
// TASK-20261216-001。不联网合成；一键下载时只从 PyPI 和 OpenBMB 的官方模型仓库（Hugging Face、ModelScope）下载。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { startService, createJobs, createLogger, readJson, servicePort, ServiceError, serveFile } from '../../contracts/video-service.mjs';
import { SPEAK_TEXT_MAX, SPEED_MIN, SPEED_MAX } from '../../contracts/voice-clone.mjs';
import { DATA, engineStatus, installEngine, findTools } from './lib/setup.mjs';
import { createEngine } from './lib/engine.mjs';
import * as PR from './lib/profiles.mjs';

const NAME = 'voice-clone';
const logger = createLogger(NAME);
const jobs = createJobs(logger, 60, { file: path.join(DATA, 'jobs.json') });
const OUT_DIR = path.join(DATA, 'outputs');
const OUT_KEEP = 40;
const idleMinutes = Math.max(0, Number(process.env.VOICE_CLONE_IDLE_MINUTES ?? 15)) || 0;
const engine = createEngine(logger, { idleMinutes });
// 合成参数（VoxCPM2 默认值）：cfg 越大越贴近参考音，steps 越多越细但越慢
const CFG = 2.0;
const STEPS = 10;

const probe = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8', timeout: 30000 }).trim());

function needText(v) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!s) throw new ServiceError('INVALID_TEXT', '要合成的文字不能为空', 400);
  if (s.length > SPEAK_TEXT_MAX) throw new ServiceError('INVALID_TEXT', '一次最多合成 ' + SPEAK_TEXT_MAX + ' 字', 400);
  return s;
}
function needSpeed(v) {
  if (v == null || v === '') return 1;
  const n = Number(v);
  if (!Number.isFinite(n) || n < SPEED_MIN || n > SPEED_MAX) throw new ServiceError('INVALID_SPEED', '语速要在 ' + SPEED_MIN + '–' + SPEED_MAX + ' 之间', 400);
  return Math.round(n * 100) / 100;
}

/** 只留最近 OUT_KEEP 个试听文件 */
function trimOutputs() {
  try {
    const files = fs.readdirSync(OUT_DIR).filter((f) => f.endsWith('.wav')).map((f) => ({ f, t: fs.statSync(path.join(OUT_DIR, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const x of files.slice(OUT_KEEP)) fs.rmSync(path.join(OUT_DIR, x.f), { force: true });
  } catch { /* 目录还没有 */ }
}

/** 用一个已生成的音色合成一段文字，返回 outputs/ 里的 WAV。只用“极致克隆”：录音 + 一字不差的文字，接着往下说（2026-12-23） */
async function speak(profileId, text, speed, signal) {
  const p = PR.readFixed(profileId);
  const st = engineStatus();
  if (!st.ready) throw new ServiceError('ENGINE_NOT_INSTALLED', '声音克隆模型还没下载：请在“素材库 → 音色素材”里点“一键下载”', 409);
  const ref = PR.referenceFile(p.id);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const base = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-') + '-' + p.id + '-' + crypto.randomBytes(3).toString('hex');
  const raw = path.join(OUT_DIR, '.' + base + '.raw.wav');
  const final = path.join(OUT_DIR, base + '.wav');
  const r = await engine.synth({ text, out: raw, reference_wav: ref, prompt_wav: ref, prompt_text: p.text, cfg: CFG, steps: STEPS }, signal);
  try {
    if (speed !== 1) execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-af', 'atempo=' + speed, '-c:a', 'pcm_s16le', final], { timeout: 120000 });
    else fs.renameSync(raw, final);
  } finally { fs.rmSync(raw, { force: true }); }
  if (signal?.aborted) { fs.rmSync(final, { force: true }); throw Object.assign(new Error('已取消'), { code: 'CANCELLED' }); }
  const dur = Math.round(probe(final) * 1000) / 1000;
  trimOutputs();
  logger.info('合成完成', { profile: p.id, chars: [...text].length, dur, seconds: r.seconds, mode: 'ultimate' });
  return { abs: final, name: path.basename(final), dur, seconds: r.seconds, mode: 'ultimate', speed, profile: p.id };
}

function publicStatus() {
  const st = engineStatus();
  const install = jobs.running('install')[0] || null;
  const tools = st.installed ? null : findTools();
  return {
    engine: { name: 'VoxCPM2', license: 'Apache-2.0', ...st, tools: tools ? { python: !!tools.python, uv: !!tools.uv } : null },
    worker: engine.status(),
    install,
    limits: { textMax: SPEAK_TEXT_MAX, speedMin: SPEED_MIN, speedMax: SPEED_MAX }
  };
}

startService({
  name: NAME,
  port: servicePort(4540),
  logger,
  routes: [
    ['GET', '/health', () => ({ ready: true, service: NAME })],
    ['GET', '/status', () => publicStatus()],
    // 安装引擎：缺什么装什么，可以重复点；同一时间只跑一个安装
    ['POST', '/engine/install', () => jobs.running('install')[0] || jobs.start('install', {}, (ctx) => installEngine(ctx, logger))],
    // 预先加载模型（第一次合成也会自动加载）
    ['POST', '/engine/start', () => jobs.running('load')[0] || jobs.start('load', {}, async (ctx) => {
      ctx.log('加载 VoxCPM2 模型（第一次可能要 1–2 分钟）…');
      const s = await engine.start();
      ctx.log('已就绪：' + (s.device || '?') + '，' + (s.sampleRate || '?') + ' Hz，用时 ' + (s.loadSeconds ?? '?') + ' 秒');
      return s;
    })],
    ['POST', '/engine/stop', () => ({ worker: engine.stop('页面停止') })],
    ['GET', '/profiles', () => ({ profiles: PR.listProfiles() })],
    ['POST', '/profiles', async (req) => PR.createProfile(await readJson(req, 16 * 1024))],
    ['GET', /^\/profiles\/([^/]+)$/, (req, res, m) => PR.getProfile(m[1])],
    ['PATCH', /^\/profiles\/([^/]+)$/, async (req, res, m) => PR.updateProfile(m[1], await readJson(req, 64 * 1024))],
    ['DELETE', /^\/profiles\/([^/]+)$/, (req, res, m) => PR.deleteProfile(m[1])],
    // 录音：请求体就是音频文件本身（浏览器录音或上传的文件）。要先保存文字；生成以后不能再换
    ['POST', /^\/profiles\/([^/]+)\/reference$/, async (req, res, m, url) => PR.saveReference(PR.needProfileId(m[1]), req, url.searchParams.get('name') || '', logger)],
    ['GET', /^\/profiles\/([^/]+)\/reference$/, (req, res, m) => { PR.readProfile(m[1]); return serveFile(req, res, PR.referenceFile(m[1])); }],
    // 生成：文字和录音定为固定版本，以后不再修改
    ['POST', /^\/profiles\/([^/]+)\/generate$/, (req, res, m) => PR.generateProfile(m[1], logger)],
    // 页面试听：异步任务，结果是 outputs/ 里的文件名
    ['POST', '/jobs/speak', async (req) => {
      const b = await readJson(req, 64 * 1024);
      const profile = PR.needProfileId(b.profile);
      const text = needText(b.text);
      const speed = needSpeed(b.speed);
      // 能马上判断的问题直接报错，不开任务
      PR.readFixed(profile);
      if (!engineStatus().ready) throw new ServiceError('ENGINE_NOT_INSTALLED', '声音克隆模型还没下载：请先点“一键下载”', 409);
      return jobs.start('speak', { profile, chars: [...text].length, speed }, async (ctx) => {
        if (engine.status().state !== 'ready' && engine.status().state !== 'busy') ctx.log('加载模型（第一次可能要 1–2 分钟）…');
        ctx.log('合成 ' + [...text].length + ' 字');
        const r = await speak(profile, text, speed, ctx.signal);
        ctx.log('完成：' + r.dur.toFixed(2) + ' 秒音频，用时 ' + (r.seconds ?? '?') + ' 秒');
        return { file: r.name, dur: r.dur, seconds: r.seconds, mode: r.mode, speed: r.speed, profile };
      });
    }],
    ['GET', /^\/outputs\/([A-Za-z0-9_.-]+\.wav)$/, (req, res, m) => serveFile(req, res, path.join(OUT_DIR, m[1]))],
    // 给其他服务（video-voice）用：同步合成一句，响应体就是 WAV。调用方断开连接就取消还没开始的合成
    ['POST', '/synthesize', async (req, res) => {
      const b = await readJson(req, 64 * 1024);
      const profile = PR.needProfileId(b.profile);
      const text = needText(b.text);
      const speed = needSpeed(b.speed);
      const ac = new AbortController();
      res.on('close', () => { if (!res.writableFinished) ac.abort(); });
      const r = await speak(profile, text, speed, ac.signal);
      const size = fs.statSync(r.abs).size;
      res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': size, 'cache-control': 'no-store', 'x-voice-clone-duration': String(r.dur), 'x-voice-clone-mode': r.mode });
      const stream = fs.createReadStream(r.abs);
      stream.pipe(res);
      stream.on('close', () => fs.rmSync(r.abs, { force: true }));
      return undefined;
    }],
    ['GET', /^\/jobs\/([0-9a-f-]{36})$/, (req, res, m) => jobs.get(m[1])],
    ['POST', /^\/jobs\/([0-9a-f-]{36})\/cancel$/, (req, res, m) => jobs.cancel(m[1])]
  ]
});
