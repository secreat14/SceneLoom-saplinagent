// voice-clone 引擎的安装与状态（TASK-20261216-001）。
// 引擎 = 项目内 Python 虚拟环境（backend/voice-clone/.venv/）+ VoxCPM2 模型权重（data/voice-clone/models/VoxCPM2/）。
// 只从 PyPI 与 Hugging Face 官方仓库 openbmb/VoxCPM2 下载；下载缓存放在项目内 .cache/voice-clone/。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { APP_ROOT, ServiceError } from '../../../contracts/video-service.mjs';

const WIN = process.platform === 'win32';
export const SERVICE_DIR = path.join(APP_ROOT, 'backend', 'voice-clone');
export const ENGINE_DIR = path.join(SERVICE_DIR, 'engine');
export const REQUIREMENTS = path.join(ENGINE_DIR, 'requirements.txt');
export const VENV = path.join(SERVICE_DIR, '.venv');
export const PY = WIN ? path.join(VENV, 'Scripts', 'python.exe') : path.join(VENV, 'bin', 'python');
export const DATA = path.join(APP_ROOT, 'data', 'voice-clone');
export const MODEL_REPO = 'openbmb/VoxCPM2';
export const MODEL_DIR = path.join(DATA, 'models', 'VoxCPM2');
export const CACHE = path.join(APP_ROOT, '.cache', 'voice-clone');
/** download_model.py 下载完整后才写这个标记（含仓库版本号）；没有标记就算没下载好 */
const MARKER = path.join(MODEL_DIR, '.voice-clone-model.json');

/** 引擎子进程的环境：缓存都在项目内，不读写用户主目录下的全局缓存 */
export function engineEnv(extra = {}) {
  return {
    ...process.env,
    UV_CACHE_DIR: path.join(CACHE, 'uv'),
    PIP_CACHE_DIR: path.join(CACHE, 'pip'),
    HF_HOME: path.join(CACHE, 'hf'),
    MODELSCOPE_CACHE: path.join(CACHE, 'modelscope'),
    HF_HUB_DISABLE_TELEMETRY: '1',
    PYTHONUNBUFFERED: '1',
    PYTHONIOENCODING: 'utf-8',
    ...extra
  };
}

function sitePackages() {
  if (WIN) return [path.join(VENV, 'Lib', 'site-packages')];
  try { return fs.readdirSync(path.join(VENV, 'lib')).filter((d) => /^python3\.\d+$/.test(d)).map((d) => path.join(VENV, 'lib', d, 'site-packages')); } catch { return []; }
}
/** 读已安装包的版本（看 site-packages 里的 *.dist-info 目录名，不启动 Python） */
function distVersion(name) {
  const want = name.toLowerCase().replace(/-/g, '_') + '-';
  for (const sp of sitePackages()) {
    try {
      const d = fs.readdirSync(sp).find((f) => f.toLowerCase().startsWith(want) && f.endsWith('.dist-info'));
      if (d) return d.slice(want.length, -'.dist-info'.length);
    } catch { /* 目录还不存在 */ }
  }
  return null;
}

export function engineStatus() {
  const python = fs.existsSync(PY);
  const voxcpm = python ? distVersion('voxcpm') : null;
  const torch = python ? distVersion('torch') : null;
  let marker = null;
  try { marker = JSON.parse(fs.readFileSync(MARKER, 'utf8')); } catch { /* 没下载完 */ }
  const weights = fs.existsSync(path.join(MODEL_DIR, 'model.safetensors'));
  const installed = !!(python && voxcpm && torch);
  const modelReady = !!(marker && weights);
  return {
    installed,
    packages: { voxcpm, torch },
    model: { repo: MODEL_REPO, ready: modelReady, revision: marker?.revision || null, bytes: marker?.bytes || null, dir: path.relative(APP_ROOT, MODEL_DIR).split(path.sep).join('/') },
    ready: installed && modelReady
  };
}

function which(name) {
  for (const d of String(process.env.PATH || '').split(path.delimiter)) {
    if (!d) continue;
    const f = path.join(d, WIN ? name + '.exe' : name);
    try { fs.accessSync(f, fs.constants.X_OK); return f; } catch { /* 下一个 */ }
  }
  return null;
}
function pyVersion(exe) {
  try { return execFileSync(exe, ['-c', 'import sys;print(sys.version_info[0], sys.version_info[1])'], { encoding: 'utf8', timeout: 15000 }).trim().split(/\s+/).map(Number); } catch { return null; }
}
const pyOk = (v) => !!v && v[0] === 3 && v[1] >= 10 && v[1] <= 12;

/** 找安装要用的程序：uv（可选，快）和 Python 3.10–3.12（voxcpm 2.0.3 要求） */
export function findTools() {
  const home = os.homedir();
  const uv = which('uv') || [path.join(home, '.local', 'bin', 'uv'), path.join(home, '.cargo', 'bin', 'uv')].find((f) => fs.existsSync(f)) || null;
  const candidates = [process.env.VOICE_CLONE_PYTHON, which('python3.12'), which('python3.11'), which('python3.10'), which('python3'), which('python')].filter(Boolean);
  let python = candidates.find((c) => pyOk(pyVersion(c))) || null;
  if (!python && uv) {
    try {
      const f = execFileSync(uv, ['python', 'find', '>=3.10,<3.13'], { encoding: 'utf8', timeout: 20000, env: engineEnv() }).trim();
      if (f && pyOk(pyVersion(f))) python = f;
    } catch { /* uv 也没找到 */ }
  }
  return { uv, python };
}

function dirBytes(dir) {
  let n = 0;
  const walk = (d) => {
    let list;
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else { try { n += fs.statSync(f).size; } catch { /* 正在改名 */ } }
    }
  };
  walk(dir);
  return n;
}

// 进度条行（tqdm、pip 下载进度）不进任务日志
const NOISE = /(\d+%\|)|(\r)|(it\/s\])|(B\/s\])|^\s*$/;

/** 跑一个安装命令：日志按行进任务；可取消；退出码不是 0 就报错并带上最后几行输出 */
function run(ctx, argv, label, { onLine, logger } = {}) {
  return new Promise((resolve, reject) => {
    ctx.log(label + '…');
    logger?.info('安装步骤开始', { step: label });
    const child = spawn(argv[0], argv.slice(1), { cwd: SERVICE_DIR, env: engineEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    const tail = [];
    const take = (buf) => {
      for (const raw of String(buf).split(/\n/)) {
        const line = raw.split('\r').at(-1).trim();
        if (!line) continue;
        if (onLine && onLine(line)) continue;
        if (NOISE.test(raw) || NOISE.test(line)) continue;
        tail.push(line); if (tail.length > 12) tail.shift();
        ctx.log('  ' + line.slice(0, 300));
      }
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    const abort = () => child.kill('SIGTERM');
    ctx.signal.addEventListener('abort', abort, { once: true });
    child.on('error', (e) => { ctx.signal.removeEventListener('abort', abort); reject(new ServiceError('INSTALL_FAILED', label + '失败：' + e.message, 500)); });
    child.on('close', (code) => {
      ctx.signal.removeEventListener('abort', abort);
      if (ctx.signal.aborted) return reject(Object.assign(new Error('已取消'), { code: 'CANCELLED' }));
      if (code === 0) { logger?.info('安装步骤完成', { step: label }); return resolve(); }
      logger?.warn('安装步骤失败', { step: label, code });
      reject(new ServiceError('INSTALL_FAILED', label + '失败（退出码 ' + code + '）' + (tail.length ? '：' + tail.slice(-3).join(' / ') : ''), 500));
    });
  });
}

/** 安装引擎：缺什么装什么（已装好的步骤直接跳过），可以重复点 */
export async function installEngine(ctx, logger) {
  const before = engineStatus();
  if (!before.installed) {
    const { uv, python } = findTools();
    if (!python) throw new ServiceError('PYTHON_MISSING', '没有找到 Python 3.10–3.12。请先安装（macOS：brew install python@3.12），再点“安装引擎”', 409);
    ctx.log('使用 Python：' + python + (uv ? '（用 uv 安装）' : '（用 pip 安装）'));
    ctx.progress({ step: 'venv', done: 0, total: 3 });
    if (!fs.existsSync(PY)) await run(ctx, uv ? [uv, 'venv', '--python', python, VENV] : [python, '-m', 'venv', VENV], '创建项目内 Python 环境', { logger });
    ctx.progress({ step: 'packages', done: 1, total: 3 });
    await run(ctx, uv ? [uv, 'pip', 'install', '--python', PY, '-r', REQUIREMENTS] : [PY, '-m', 'pip', 'install', '-r', REQUIREMENTS], '安装 Python 包（PyTorch、voxcpm 等，约 2 GB）', { logger });
  } else {
    ctx.log('Python 环境已就绪：voxcpm ' + before.packages.voxcpm + '，torch ' + before.packages.torch);
  }
  if (!engineStatus().model.ready) {
    let total = null;
    const timer = setInterval(() => ctx.progress({ step: 'model', done: 2, total: 3, bytes: dirBytes(MODEL_DIR), totalBytes: total }), 3000);
    try {
      await run(ctx, [PY, '-I', path.join(ENGINE_DIR, 'download_model.py'), MODEL_DIR, MODEL_REPO], '下载模型 ' + MODEL_REPO + '（约 5 GB，Hugging Face 官方仓库）', {
        logger,
        onLine: (line) => {
          if (!line.startsWith('{')) return false;
          try {
            const ev = JSON.parse(line);
            if (ev.event === 'plan') { total = ev.bytes; ctx.log('  模型版本 ' + String(ev.revision).slice(0, 12) + '，共 ' + (ev.bytes / 1e9).toFixed(2) + ' GB'); }
            if (ev.event === 'done') ctx.log('  模型已保存到 ' + path.relative(APP_ROOT, MODEL_DIR));
            return true;
          } catch { return false; }
        }
      });
    } finally { clearInterval(timer); }
  } else {
    ctx.log('模型已就绪（' + MODEL_REPO + '）');
  }
  const after = engineStatus();
  if (!after.ready) throw new ServiceError('INSTALL_INCOMPLETE', '安装没有完成：' + (!after.installed ? 'Python 包缺失' : '模型没有下载完整') + '，请重试', 500);
  ctx.progress({ step: 'done', done: 3, total: 3 });
  return after;
}
