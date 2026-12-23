// 异步调用外部命令（ffmpeg / ffprobe）：不阻塞服务的事件循环，长时间合成期间仍能响应 /health 与任务查询。
import { spawn } from 'node:child_process';

function exec(cmd, args, { cwd, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], signal });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; if (out.length > 1 << 24) out = out.slice(-(1 << 23)); });
    child.stderr.on('data', (d) => { err += d; if (err.length > 1 << 24) err = err.slice(-(1 << 23)); });
    child.on('error', (e) => reject(Object.assign(new Error(cmd + ' 无法启动：' + e.message + (e.code === 'ENOENT' ? '（请安装 ffmpeg）' : '')), { code: e.name === 'AbortError' ? 'CANCELLED' : 'FFMPEG_UNAVAILABLE' })));
    child.on('close', (code) => resolve({ code, out, err }));
  });
}

/** 失败（非 0 退出码）时抛错，返回 stdout */
export async function run(cmd, args, opt) {
  const r = await exec(cmd, args, opt);
  if (r.code !== 0) throw Object.assign(new Error(cmd + ' 失败（退出码 ' + r.code + '）：' + r.err.trim().slice(-400)), { code: 'FFMPEG_FAILED' });
  return r.out;
}

/** 返回 stderr（ebur128 等滤镜把结果写在 stderr） */
export async function runStderr(cmd, args, opt) {
  return (await exec(cmd, args, opt)).err;
}
