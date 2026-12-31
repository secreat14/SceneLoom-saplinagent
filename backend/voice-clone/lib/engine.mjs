// voice-clone 的 Python 引擎进程（TASK-20261216-001）：按需启动 engine/worker.py，模型常驻内存，一次只合成一句。
// 协议：每行一个 JSON。Node → worker：{id, op:'synthesize', ...}；worker → Node：{type:'ready'|'result'|'error'|'fatal', ...}。
// 空闲一段时间（默认 15 分钟）自动退出，释放内存；服务退出时一起结束。
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { ServiceError } from '../../../contracts/video-service.mjs';
import { PY, ENGINE_DIR, MODEL_DIR, DATA, engineEnv, engineStatus } from './setup.mjs';

const WORKER = path.join(ENGINE_DIR, 'worker.py');
const LOAD_TIMEOUT_MS = 10 * 60 * 1000;
const SPEAK_TIMEOUT_MS = 15 * 60 * 1000;
const NOISE = /(\d+%\|)|(it\/s\])|(s\/it\])/;

export function createEngine(logger, { idleMinutes = 15 } = {}) {
  let child = null;
  let state = 'stopped';            // stopped | loading | ready | busy | error
  let info = { device: null, sampleRate: null, loadSeconds: null, loadedAt: null };
  let lastError = null;
  let loading = null;               // Promise：正在加载模型
  let idleTimer = null;
  const waiting = new Map();        // id → {resolve, reject, timer}
  const queue = [];                 // 还没发给 worker 的请求
  let current = null;
  const stderrTail = [];

  const status = () => ({ state, ...info, lastError, queued: queue.length + (current ? 1 : 0), idleMinutes });

  function failAll(err) {
    for (const [, w] of waiting) { clearTimeout(w.timer); w.reject(err); }
    waiting.clear();
    for (const q of queue.splice(0)) q.reject(err);
    current = null;
  }

  function armIdle() {
    clearTimeout(idleTimer);
    if (!idleMinutes || queue.length || current) return;
    idleTimer = setTimeout(() => { if (state === 'ready' && !queue.length && !current) stop('空闲 ' + idleMinutes + ' 分钟，自动释放内存'); }, idleMinutes * 60000);
    idleTimer.unref?.();
  }

  function onMessage(msg) {
    if (msg.type === 'ready') {
      info = { device: msg.device || null, sampleRate: msg.sample_rate || null, loadSeconds: msg.load_seconds ?? null, loadedAt: new Date().toISOString() };
      state = 'ready';
      logger.info('引擎已就绪', { device: info.device, sampleRate: info.sampleRate, loadSeconds: info.loadSeconds });
      const w = waiting.get('__load'); if (w) { waiting.delete('__load'); clearTimeout(w.timer); w.resolve(); }
      pump();
      return;
    }
    if (msg.type === 'fatal') {
      lastError = { code: msg.code || 'ENGINE_FAILED', message: msg.message || '引擎启动失败' };
      logger.error('引擎启动失败', lastError);
      return;   // 进程随后退出，由 exit 处理
    }
    const w = waiting.get(msg.id);
    if (!w) return;
    waiting.delete(msg.id);
    clearTimeout(w.timer);
    current = null;
    state = 'ready';
    if (msg.type === 'result') w.resolve({ out: msg.out, duration: msg.duration, seconds: msg.seconds });
    else w.reject(new ServiceError(msg.code || 'SPEAK_FAILED', '合成失败：' + (msg.message || '未知错误'), 500));
    pump();
    armIdle();
  }

  function start() {
    if (state === 'ready' || state === 'busy') return Promise.resolve(status());
    if (loading) return loading;
    const st = engineStatus();
    if (!st.ready) return Promise.reject(new ServiceError('ENGINE_NOT_INSTALLED', '声音克隆模型还没下载：请在“素材库 → 音色素材”里点“一键下载”', 409));
    if (!fs.existsSync(WORKER)) return Promise.reject(new ServiceError('ENGINE_MISSING', '缺少引擎脚本 engine/worker.py', 500));
    state = 'loading';
    lastError = null;
    stderrTail.length = 0;
    fs.mkdirSync(DATA, { recursive: true });
    logger.info('启动引擎', { model: path.basename(MODEL_DIR) });
    child = spawn(PY, ['-I', '-u', WORKER, '--model', MODEL_DIR], {
      cwd: DATA,
      // 运行时不联网：模型只从本地目录读；MPS 不支持的算子回退到 CPU
      env: engineEnv({ HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', PYTORCH_ENABLE_MPS_FALLBACK: '1', TOKENIZERS_PARALLELISM: 'false' }),
      stdio: ['pipe', 'pipe', 'pipe']
    });
    const proc = child;
    readline.createInterface({ input: proc.stdout }).on('line', (line) => {
      if (!line.startsWith('{')) return;
      try { onMessage(JSON.parse(line)); } catch (e) { logger.warn('引擎输出无法解析', { message: e.message }); }
    });
    readline.createInterface({ input: proc.stderr }).on('line', (raw) => {
      const line = raw.split('\r').at(-1).trim();
      if (!line || NOISE.test(line)) return;
      stderrTail.push(line.slice(0, 400)); if (stderrTail.length > 20) stderrTail.shift();
    });
    proc.on('error', (e) => { lastError = { code: 'ENGINE_SPAWN_FAILED', message: e.message }; });
    proc.on('exit', (code, signal) => {
      if (child !== proc) return;
      child = null;
      const expected = state === 'stopping';
      state = expected ? 'stopped' : 'error';
      if (!expected) {
        lastError = lastError || { code: 'ENGINE_CRASHED', message: '引擎意外退出（' + (signal || 'code ' + code) + '）' + (stderrTail.length ? '：' + stderrTail.slice(-3).join(' / ') : '') };
        logger.error('引擎退出', { code, signal, tail: stderrTail.slice(-5) });
      } else logger.info('引擎已停止');
      info = { device: null, sampleRate: null, loadSeconds: null, loadedAt: null };
      failAll(new ServiceError(lastError?.code || 'ENGINE_STOPPED', lastError?.message || '引擎已停止', expected ? 409 : 500));
      loading = null;
    });
    loading = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { reject(new ServiceError('ENGINE_LOAD_TIMEOUT', '模型加载超过 10 分钟', 504)); stop('加载超时'); }, LOAD_TIMEOUT_MS);
      waiting.set('__load', { resolve, reject, timer });
    }).then(() => { loading = null; armIdle(); return status(); }, (e) => { loading = null; throw e; });
    return loading;
  }

  function stop(reason = '手动停止') {
    clearTimeout(idleTimer);
    if (!child) { if (state !== 'error') state = 'stopped'; return status(); }
    logger.info('停止引擎', { reason });
    state = 'stopping';
    try { child.stdin.write(JSON.stringify({ op: 'shutdown' }) + '\n'); } catch { /* 已经关了 */ }
    const proc = child;
    setTimeout(() => { if (proc.exitCode == null) proc.kill('SIGTERM'); }, 3000).unref?.();
    setTimeout(() => { if (proc.exitCode == null) proc.kill('SIGKILL'); }, 10000).unref?.();
    return status();
  }

  function pump() {
    if (state !== 'ready' || current || !queue.length || !child) return;
    const q = queue.shift();
    if (q.signal?.aborted) { q.reject(Object.assign(new Error('已取消'), { code: 'CANCELLED' })); return pump(); }
    current = q;
    state = 'busy';
    const timer = setTimeout(() => {
      waiting.delete(q.id);
      q.reject(new ServiceError('SPEAK_TIMEOUT', '一句合成超过 15 分钟，已停止引擎', 504));
      stop('合成超时');
    }, SPEAK_TIMEOUT_MS);
    waiting.set(q.id, { resolve: q.resolve, reject: q.reject, timer });
    child.stdin.write(JSON.stringify({ id: q.id, op: 'synthesize', ...q.req }) + '\n');
  }

  /** 合成一句。req：{text, out, prompt_wav?, prompt_text?, reference_wav?, cfg?, steps?}。signal 取消时：还没开始的直接取消，正在合成的等它算完再丢弃 */
  async function synth(req, signal) {
    clearTimeout(idleTimer);
    await start();
    return new Promise((resolve, reject) => {
      const q = { id: randomUUID(), req, signal, resolve, reject };
      if (signal) signal.addEventListener('abort', () => {
        const i = queue.indexOf(q);
        if (i >= 0) { queue.splice(i, 1); reject(Object.assign(new Error('已取消'), { code: 'CANCELLED' })); }
      }, { once: true });
      queue.push(q);
      pump();
    });
  }

  process.on('exit', () => { try { child?.kill('SIGKILL'); } catch { /* 忽略 */ } });
  return { status, start, stop, synth };
}
