// voice-clone 引擎的安装与状态（TASK-20261216-001）。
// 引擎 = 项目内 Python 虚拟环境（backend/voice-clone/.venv/）+ VoxCPM2 模型权重（data/voice-clone/models/VoxCPM2/）。
// Python 包只从 PyPI 下载；模型只从 OpenBMB 的官方仓库下载（Hugging Face 或 ModelScope，自动选快的），
// 名称、地址和每个文件的校验值都在 engine/model.json（TASK-20261231-001）。下载缓存放在项目内 .cache/voice-clone/。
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
export const MODEL = JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, 'model.json'), 'utf8'));
export const MODEL_DIR = path.join(DATA, 'models', MODEL.name);
export const CACHE = path.join(APP_ROOT, '.cache', 'voice-clone');
/** download_model.py 全部下载并核对后才写这个标记（含仓库版本号）；没有标记就算没下载好 */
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

const sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
/** 已经下载了多少字节（下完的文件 + 没下完的部分），暂停后接着下时显示用 */
function downloadedBytes() {
  return MODEL.files.reduce((n, f) => {
    const got = sizeOf(path.join(MODEL_DIR, f.path)) === f.size ? f.size : sizeOf(path.join(MODEL_DIR, '.download', f.path + '.part'));
    return n + Math.min(got, f.size);
  }, 0);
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
    model: {
      name: MODEL.name, repo: MODEL.repo, sources: MODEL.sources.map(({ id, label, page }) => ({ id, label, page })),
      ready: modelReady, revision: marker?.revision || null, bytes: MODEL.bytes, downloaded: modelReady ? MODEL.bytes : downloadedBytes(),
      dir: path.relative(APP_ROOT, MODEL_DIR).split(path.sep).join('/')
    },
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
    if (!python) throw new ServiceError('PYTHON_MISSING', '没有找到 Python 3.10–3.12。请先安装（macOS：brew install python@3.12），再点“一键下载”', 409);
    ctx.log('使用 Python：' + python + (uv ? '（用 uv 安装）' : '（用 pip 安装）'));
    ctx.progress({ step: 'venv', done: 0, total: 3 });
    if (!fs.existsSync(PY)) await run(ctx, uv ? [uv, 'venv', '--python', python, VENV] : [python, '-m', 'venv', VENV], '创建项目内 Python 环境', { logger });
    ctx.progress({ step: 'packages', done: 1, total: 3 });
    await run(ctx, uv ? [uv, 'pip', 'install', '--python', PY, '-r', REQUIREMENTS] : [PY, '-m', 'pip', 'install', '-r', REQUIREMENTS], '安装 Python 包（PyTorch、voxcpm 等，约 2 GB）', { logger });
  } else {
    ctx.log('Python 环境已就绪：voxcpm ' + before.packages.voxcpm + '，torch ' + before.packages.torch);
  }
  if (!engineStatus().model.ready) {
    const label = Object.fromEntries(MODEL.sources.map((x) => [x.id, x.label]));
    let failed = null;
    try {
      await run(ctx, [PY, '-I', path.join(ENGINE_DIR, 'download_model.py'), MODEL_DIR], '下载模型 ' + MODEL.repo + '（约 ' + Math.round(MODEL.bytes / 1e9) + ' GB）', {
        logger,
        onLine: (line) => {
          if (!line.startsWith('{')) return false;
          let ev;
          try { ev = JSON.parse(line); } catch { return false; }
          if (ev.event === 'plan') ctx.log('  共 ' + (ev.bytes / 1e9).toFixed(2) + ' GB，还要下载 ' + (ev.left / 1e9).toFixed(2) + ' GB');
          else if (ev.event === 'source') ctx.log('  ' + ({ start: '从 ', slow: '太慢，换到 ', error: '连接中断，换到 ' }[ev.reason] || '从 ') + ev.label + ' 下载');
          else if (ev.event === 'progress') ctx.progress({ step: 'model', done: 2, total: 3, bytes: ev.bytes, totalBytes: ev.total, speed: ev.speed, source: label[ev.source] || null });
          else if (ev.event === 'verify') { ctx.log('  核对 ' + ev.name); ctx.progress({ step: 'verify', done: 2, total: 3 }); }
          else if (ev.event === 'done') ctx.log('  模型已保存到 ' + path.relative(APP_ROOT, MODEL_DIR));
          else if (ev.event === 'error') failed = ev;
          return true;
        }
      });
    } catch (e) {
      if (failed && e.code !== 'CANCELLED') throw new ServiceError(failed.code, failed.message, 500);
      throw e;
    }
  } else {
    ctx.log('模型已就绪（' + MODEL.repo + '）');
  }
  const after = engineStatus();
  if (!after.ready) throw new ServiceError('INSTALL_INCOMPLETE', '安装没有完成：' + (!after.installed ? 'Python 包缺失' : '模型没有下载完整') + '，请重试', 500);
  ctx.progress({ step: 'done', done: 3, total: 3 });
  return after;
}
