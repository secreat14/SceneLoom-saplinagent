// 教学视频各服务共用的契约与小工具：JSON HTTP 服务骨架、稳定错误码、异步任务登记、按服务按天的日志。
// 只放与业务无关的约定；各服务的业务实现仍各在 backend/<service>/ 内，互相只走 HTTP。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * 本机工具目录（2026-12-11）：从程序坞打开的应用启动服务时 PATH 往往只有系统目录，
 * 找不到 Homebrew 等装的 ffmpeg / ffprobe（各服务按名字调用它们）。这里只在末尾追加
 * 存在且缺少的常见目录，不改变已有顺序，也不安装任何东西。导入本文件时执行一次。
 */
export function ensureToolPath(env = process.env) {
  const parts = String(env.PATH || '').split(path.delimiter).filter(Boolean);
  const add = ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin'].filter((d) => !parts.includes(d) && fs.existsSync(d));
  if (add.length) env.PATH = [...parts, ...add].join(path.delimiter);
  return add;
}
ensureToolPath();

export class ServiceError extends Error {
  constructor(code, message, status = 400, detail) { super(message); this.code = code; this.status = status; this.detail = detail; }
}

/** 日志：logs/<service>/<service>-YYYY-MM-DD.log；不写入密钥或完整请求体。普通日志保留 30 天。 */
export function createLogger(service) {
  const dir = path.join(APP_ROOT, 'logs', service);
  fs.mkdirSync(dir, { recursive: true });
  const day = () => new Date().toISOString().slice(0, 10);
  let cleaned = '';
  const clean = () => {
    if (cleaned === day()) return;
    cleaned = day();
    const cutoff = Date.now() - 30 * 86400e3;
    for (const f of fs.readdirSync(dir)) {
      const m = f.match(/-(\d{4}-\d{2}-\d{2})\.log$/);
      if (m && Date.parse(m[1]) < cutoff) fs.rmSync(path.join(dir, f), { force: true });
    }
  };
  const write = (level, msg, extra) => {
    clean();
    const line = JSON.stringify({ t: new Date().toISOString(), level, service, msg, ...(extra ? { extra } : {}) });
    fs.appendFile(path.join(dir, service + '-' + day() + '.log'), line + '\n', () => {});
    if (level === 'error') console.error(line); else console.log(line);
  };
  return { info: (m, e) => write('info', m, e), warn: (m, e) => write('warn', m, e), error: (m, e) => write('error', m, e) };
}

/** 端口：由 Saplingagent 运行时分配的 PORT（或调试时的 fallback） */
export function servicePort(fallback) {
  const raw = process.env.PORT ?? (fallback != null ? String(fallback) : '');
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 必须是 1–65535 的整数，实际为：' + raw);
  return port;
}

/** 其他服务的地址：SEED_<NAME>_PORT（名称中的连字符换成下划线并大写） */
export function peerUrl(name) {
  const key = 'SEED_' + name.toUpperCase().replace(/-/g, '_') + '_PORT';
  const port = Number(process.env[key]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ServiceError('PEER_UNAVAILABLE', '服务 ' + name + ' 不可用（缺少 ' + key + '）', 503);
  return 'http://127.0.0.1:' + port;
}

/** 调用其他服务（JSON）。失败时错误里带上是哪个服务、哪个接口。 */
export async function callPeer(name, method, route, body, timeoutMs = 15000) {
  const url = peerUrl(name) + route;
  let res;
  try {
    res = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    throw new ServiceError('PEER_UNREACHABLE', name + ' ' + method + ' ' + route + ' 无法连接：' + error.message, 502);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ServiceError(data.error?.code || 'PEER_FAILED', name + ' ' + method + ' ' + route + '：' + (data.error?.message || res.status), res.status >= 500 ? 502 : res.status, data.error?.detail);
  return data;
}

/** 等对端服务上的任务结束：转发新日志行、进度，跟随取消；返回对端任务结果 */
export async function waitPeerJob(name, job, ctx, { pollMs = 1500, prefix = '' } = {}) {
  let last = null;
  const forward = (j) => {
    const lines = j.log || [];
    const at = last ? lines.lastIndexOf(last) : -1;
    for (const l of lines.slice(at + 1)) ctx.log(prefix + l);
    if (lines.length) last = lines.at(-1);
    if (j.progress) ctx.progress(j.progress);
  };
  let cur = job;
  for (;;) {
    forward(cur);
    if (cur.state !== 'running') break;
    if (ctx.signal.aborted) { await callPeer(name, 'POST', '/jobs/' + cur.id + '/cancel').catch(() => {}); throw Object.assign(new Error('已取消'), { code: 'CANCELLED' }); }
    await new Promise((r) => setTimeout(r, pollMs));
    cur = await callPeer(name, 'GET', '/jobs/' + cur.id);
  }
  if (cur.state !== 'done') throw Object.assign(new Error(cur.error?.message || name + ' 任务失败'), { code: cur.error?.code || 'PEER_JOB_FAILED' });
  return cur.result;
}

const FILE_TYPES = { '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json; charset=utf-8', '.srt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.js': 'text/plain; charset=utf-8' };
/** 发送本地文件（支持 Range，便于视频拖动）；调用方负责确认路径在允许的目录内 */
export function serveFile(req, res, abs, { download = false } = {}) {
  const type = FILE_TYPES[path.extname(abs).toLowerCase()];
  if (!type) throw new ServiceError('UNSUPPORTED_FILE', '不提供此类文件', 400);
  let st;
  try { st = fs.statSync(abs); } catch { throw new ServiceError('FILE_NOT_FOUND', '文件不存在', 404); }
  if (!st.isFile()) throw new ServiceError('FILE_NOT_FOUND', '文件不存在', 404);
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (download) headers['content-disposition'] = "attachment; filename*=UTF-8''" + encodeURIComponent(path.basename(abs));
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

export function sendJson(res, status, body) {
  if (res.headersSent || res.destroyed) return;
  const bytes = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': bytes.length, 'cache-control': 'no-store' });
  res.end(bytes);
}

export async function readJson(req, limit = 1 << 20) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new ServiceError('BODY_TOO_LARGE', '请求体超过 ' + limit + ' 字节', 413);
    chunks.push(c);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new ServiceError('INVALID_JSON', '请求体不是合法 JSON', 400); }
}

/**
 * 服务骨架。routes: [[method, pattern(RegExp|string), handler(req, res, match, url)]]
 * handler 返回对象则按 200 JSON 发送；返回 undefined 表示已自行响应。
 */
export function startService({ name, port, routes, logger }) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      for (const [method, pattern, handler] of routes) {
        if (req.method !== method) continue;
        const m = typeof pattern === 'string' ? (url.pathname === pattern ? [pattern] : null) : url.pathname.match(pattern);
        if (!m) continue;
        const out = await handler(req, res, m, url);
        if (out !== undefined) { const { __status, ...body } = out && typeof out === 'object' && !Array.isArray(out) ? out : { body: out }; sendJson(res, __status || 200, out && typeof out === 'object' && !Array.isArray(out) ? body : out); }
        return;
      }
      throw new ServiceError('NOT_FOUND', '未找到接口：' + req.method + ' ' + url.pathname, 404);
    } catch (error) {
      const status = error instanceof ServiceError ? error.status : 500;
      const code = error instanceof ServiceError ? error.code : (error.code && typeof error.code === 'string' ? error.code : 'INTERNAL_ERROR');
      if (status >= 500) logger.error(req.method + ' ' + url.pathname + ' 失败', { code, message: error.message });
      sendJson(res, status, { error: { service: name, code, message: error.message, ...(error.detail ? { detail: error.detail } : {}) } });
    }
  });
  server.listen(port, '127.0.0.1', () => logger.info(name + ' 已启动', { port }));
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  return server;
}

/** 异步任务登记（内存）。长任务（渲染一集约 1 小时）用它返回进度，调用方轮询。 */
/**
 * 任务管理。opts.file 给了时任务记录落盘（启动、结束时写，运行中最多每 2 秒写一次）：
 * 服务重启后还能查到；重启前还在运行的任务标为 interrupted（错误码 INTERRUPTED）。
 */
export function createJobs(logger, keep = 50, opts = {}) {
  const jobs = new Map();
  const file = opts.file || null;
  const publicJob = (j) => ({ id: j.id, kind: j.kind, state: j.state, progress: j.progress, log: j.log.slice(-40), result: j.result, error: j.error, createdAt: j.createdAt, finishedAt: j.finishedAt, input: j.input, dismissed: !!j.dismissed });
  let timer = null;
  const saveNow = () => {
    if (!file) return;
    timer = null;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const list = [...jobs.values()].map((j) => ({ ...publicJob(j), log: j.log.slice(-80) }));
      fs.writeFileSync(file + '.tmp', JSON.stringify({ savedAt: new Date().toISOString(), jobs: list }) + '\n');
      fs.renameSync(file + '.tmp', file);
    } catch (e) { logger.warn('任务记录写入失败', { message: e.message }); }
  };
  const save = (now = false) => { if (!file) return; if (now) { if (timer) clearTimeout(timer); saveNow(); } else if (!timer) timer = setTimeout(saveNow, 2000); };
  if (file) {
    try {
      const old = JSON.parse(fs.readFileSync(file, 'utf8'));
      let n = 0;
      for (const j of old.jobs || []) {
        if (j.state === 'running') { j.state = 'interrupted'; j.error = { code: 'INTERRUPTED', message: '服务重启时中断（已完成的部分会保留）' }; j.finishedAt = old.savedAt || new Date().toISOString(); n++; }
        jobs.set(j.id, { ...j, log: j.log || [], ac: null });
      }
      if (n) { logger.warn('上次运行中的任务被中断', { count: n }); save(true); }
    } catch { /* 第一次运行没有记录 */ }
  }
  return {
    start(kind, input, run) {
      const id = randomUUID();
      const ac = new AbortController();
      const job = { id, kind, input, state: 'running', progress: null, log: [], result: null, error: null, createdAt: new Date().toISOString(), finishedAt: null, ac };
      jobs.set(id, job);
      if (jobs.size > keep) for (const [k, j] of jobs) { if (j.state !== 'running') { jobs.delete(k); if (jobs.size <= keep) break; } }
      const ctx = {
        signal: ac.signal,
        progress: (p) => { job.progress = p; save(); },
        log: (line) => { job.log.push(new Date().toISOString().slice(11, 19) + ' ' + line); if (job.log.length > 400) job.log.shift(); save(); }
      };
      logger.info('任务开始', { id, kind });
      save(true);
      Promise.resolve().then(() => run(ctx)).then((result) => {
        job.state = 'done'; job.result = result ?? null;
      }, (error) => {
        job.state = error.code === 'CANCELLED' ? 'cancelled' : 'failed';
        job.error = { code: error.code || 'JOB_FAILED', message: error.message };
        logger.warn('任务失败', { id, kind, code: job.error.code, message: error.message });
      }).finally(() => { job.finishedAt = new Date().toISOString(); logger.info('任务结束', { id, kind, state: job.state }); save(true); });
      return publicJob(job);
    },
    get(id) { const j = jobs.get(id); if (!j) throw new ServiceError('JOB_NOT_FOUND', '任务不存在：' + id, 404); return publicJob(j); },
    raw(id) { const j = jobs.get(id); if (!j) throw new ServiceError('JOB_NOT_FOUND', '任务不存在：' + id, 404); return j; },
    cancel(id) { const j = jobs.get(id); if (!j) throw new ServiceError('JOB_NOT_FOUND', '任务不存在：' + id, 404); if (j.ac) j.ac.abort(); return publicJob(j); },
    /** 用户看过中断/失败提示后不再显示 */
    dismiss(id) { const j = jobs.get(id); if (!j) throw new ServiceError('JOB_NOT_FOUND', '任务不存在：' + id, 404); j.dismissed = true; save(true); return publicJob(j); },
    running(kind) { return [...jobs.values()].filter((j) => j.state === 'running' && (!kind || j.kind === kind)).map(publicJob); },
    /** 最近的任务（新的在前）；filter 按 job.input 过滤 */
    recent(filter = () => true, limit = 20) { return [...jobs.values()].filter(filter).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map(publicJob); }
  };
}
