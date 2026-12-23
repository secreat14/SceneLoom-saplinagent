// 渲染：three.js 场景 → 无头浏览器逐帧出图 → ffmpeg(x264) 分段视频。
// 画面是帧号的纯函数，所以可以分段渲染、断点续渲，结果逐帧可复现。
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { bundle } from './bundle.mjs';
import { openPage, dataUrlBytes } from './browser.mjs';
import { FORMATS, RENDER } from '../scene/style/tokens.js';
import { styleKey } from '../../../contracts/video-style.mjs';
import { timelineKey } from '../../../contracts/video-episode.mjs';

export function formatOf(id) {
  const f = FORMATS[id];
  if (!f) { const e = new Error('未知画幅：' + id); e.code = 'INVALID_FORMAT'; throw e; }
  return f;
}

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

/**
 * 启动 ffmpeg（2026-12-11）。启动失败（没装、PATH 里找不到）只让这一个任务失败，错误码 FFMPEG_UNAVAILABLE；
 * 之前没有处理 error 事件，找不到 ffmpeg 会把整个渲染服务带崩。done：退出码；启动失败时 reject。
 */
function startFfmpeg(args, stdio) {
  const ff = spawn('ffmpeg', args, { stdio });
  let err = '';
  let failed = null;
  ff.stderr?.on('data', (d) => { err += d; });
  ff.stdin?.on('error', () => {}); // 进程已退出时写入会 EPIPE，统一由 done 报错
  const done = new Promise((resolve, reject) => {
    ff.once('error', (e) => { failed = Object.assign(new Error('无法启动 ffmpeg：' + e.message + (e.code === 'ENOENT' ? '（找不到 ffmpeg，macOS 可用 Homebrew 安装：brew install ffmpeg）' : '')), { code: 'FFMPEG_UNAVAILABLE' }); reject(failed); });
    ff.once('close', (code) => resolve(code));
  });
  done.catch(() => {});
  return { ff, done, stderr: () => err, failed: () => failed };
}

/** 分段登记表：每段渲完立刻写盘，中断后重跑会跳过已完成分段 */
function register(dir, info, item) {
  const reg = path.join(dir, 'segments.json');
  const prev = fs.existsSync(reg) ? readJson(reg) : null;
  const list = prev && Array.isArray(prev.segments) ? prev.segments : [];
  const at = list.findIndex((s) => s.file === item.file);
  if (at >= 0) list[at] = item; else list.push(item);
  list.sort((a, b) => a.from - b.from);
  fs.writeFileSync(reg, JSON.stringify({ fps: info.fps, frames: info.frames, duration: info.duration, style: info.style, styleName: info.styleName, ...(info.timeline ? { timeline: info.timeline } : {}), segments: list }, null, 2) + '\n');
}

async function encodeSegment({ src, episode, timeline, style, fmt, f0, f1, out, signal, onFrame, onLog, step = 1, crf = 12 }) {
  const { browser, page } = await openPage(src, fmt.width, fmt.height, onLog);
  const tmp = out + '.part.mp4';
  let ff;
  try {
    const info = await page.evaluate(([e, w, h, tl, st]) => window.__init(e, w, h, tl, { style: st }), [episode, fmt.width, fmt.height, timeline, style || null]);
    const enc = startFfmpeg([
      '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(info.fps / step), '-c:v', 'mjpeg', '-i', '-',
      '-vf', 'scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf),
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-f', 'mp4', tmp
    ], ['pipe', 'ignore', 'pipe']);
    ff = enc.ff;
    for (let i = f0; i < f1; i += step) {
      if (signal?.aborted) throw Object.assign(new Error('已取消'), { code: 'CANCELLED' });
      if (enc.failed()) throw enc.failed();
      const buf = dataUrlBytes(await page.evaluate((i) => window.__frameData(i, 'image/jpeg', 0.95), i));
      if (!ff.stdin.write(buf)) await Promise.race([once(ff.stdin, 'drain'), enc.done]);
      onFrame?.(i);
    }
    ff.stdin.end();
    const code = await enc.done;
    if (code !== 0) throw Object.assign(new Error('ffmpeg 编码失败（退出码 ' + code + '）：' + enc.stderr().trim().slice(0, 300)), { code: 'ENCODE_FAILED' });
    fs.renameSync(tmp, out);
    return info;
  } finally {
    if (ff && ff.exitCode === null) ff.kill('SIGKILL');
    fs.rmSync(tmp, { force: true });
    await browser.close().catch(() => {});
  }
}

/**
 * 整集分段渲染（可续渲）。
 * @param {object} o episode 分集 id；timelineFile 时间线；outDir 输出目录；format 画幅；segmentSeconds 每段秒数
 */
export async function renderEpisode({ episode, timelineFile, outDir, format, style = null, styleName = null, segmentSeconds = 15, signal, onProgress = () => {}, onLog = () => {} }) {
  const fmt = formatOf(format);
  const timeline = readJson(timelineFile);
  const fps = RENDER.fps;
  const frames = Math.round(timeline.duration * fps);
  fs.mkdirSync(outDir, { recursive: true });
  const reg = path.join(outDir, 'segments.json');
  // 时间线变了（帧数或内容不同，例如字幕设置）或换了风格，就作废旧分段。旧登记表没有 timeline 指纹时只比帧数
  const sk = styleKey(style);
  const tk = timelineKey(timeline);
  if (fs.existsSync(reg)) {
    const prev = readJson(reg);
    const why = prev.frames !== frames || (prev.timeline && prev.timeline !== tk) ? '时间线已变化' : (prev.style ?? styleKey(null)) !== sk ? '风格已变化' : '';
    if (why) {
      for (const f of fs.readdirSync(outDir)) if (/^seg_\d+\.mp4$/.test(f) || f === 'segments.json') fs.rmSync(path.join(outDir, f));
      onLog(why + '，旧分段作废，重新渲染');
    }
  }
  const step = Math.max(1, Math.round(segmentSeconds * fps));
  const plan = [];
  for (let f0 = 0, i = 0; f0 < frames; f0 += step, i++) plan.push({ f0, f1: Math.min(frames, f0 + step), file: 'seg_' + String(i).padStart(3, '0') + '.mp4' });
  const done = () => new Set(fs.existsSync(reg) ? readJson(reg).segments.map((s) => s.file).filter((f) => fs.existsSync(path.join(outDir, f))) : []);
  let finished = plan.filter((p) => done().has(p.file)).reduce((a, p) => a + (p.f1 - p.f0), 0);
  onProgress({ frame: finished, frames, segment: 0, segments: plan.length });
  const src = await bundle();
  const t0 = Date.now();
  let rendered = 0;
  for (const [k, p] of plan.entries()) {
    if (done().has(p.file)) continue;
    let attempt = 0;
    for (;;) {
      try {
        const info = await encodeSegment({
          src, episode, timeline, style, fmt, f0: p.f0, f1: p.f1, out: path.join(outDir, p.file), signal, onLog,
          onFrame: (i) => {
            rendered++;
            const n = finished + (i - p.f0 + 1);
            if (n % 30 === 0 || i === p.f1 - 1) onProgress({ frame: n, frames, segment: k + 1, segments: plan.length, msPerFrame: Math.round((Date.now() - t0) / rendered) });
          }
        });
        register(outDir, { fps: info.fps, frames, duration: timeline.duration, style: sk, styleName, timeline: tk }, { from: p.f0 / fps, to: p.f1 / fps, file: p.file });
        finished += p.f1 - p.f0;
        break;
      } catch (error) {
        // 浏览器偶发退出：同一段最多再试 2 次
        if (error.code === 'CANCELLED' || error.code === 'FFMPEG_UNAVAILABLE' || ++attempt > 2) throw error;
        onLog('分段 ' + p.file + ' 失败，重试第 ' + attempt + ' 次：' + error.message);
      }
    }
  }
  return { outDir, segments: plan.length, frames, width: fmt.width, height: fmt.height };
}

/**
 * 抽帧：按时刻（秒）出静帧 JPEG，用于预览与视觉审阅。
 * index（可选，文件名）：全部出完后在 outDir 里写这批结果的索引 {...meta, format, times, files, width, height, at}，
 * 供调用方下次直接读出上次的预览（2026-12-11，TASK-20261211-010）。
 */
export async function renderStills({ episode, timelineFile, outDir, format, times, style = null, scale = 0.5, index = null, meta = null, onLog = () => {} }) {
  const fmt = formatOf(format);
  const w = Math.round(fmt.width * scale / 2) * 2, h = Math.round(fmt.height * scale / 2) * 2;
  const timeline = readJson(timelineFile);
  const src = await bundle();
  fs.mkdirSync(outDir, { recursive: true });
  const { browser, page } = await openPage(src, w, h, onLog);
  try {
    await page.evaluate(([e, w, h, tl, st]) => window.__init(e, w, h, tl, { style: st }), [episode, w, h, timeline, style || null]);
    const files = [];
    for (const t of times) {
      const i = Math.max(0, Math.min(Math.round(timeline.duration * RENDER.fps) - 1, Math.round(t * RENDER.fps)));
      const buf = dataUrlBytes(await page.evaluate((i) => window.__frameData(i, 'image/jpeg', 0.9), i));
      const name = format + '_t' + (i / RENDER.fps).toFixed(2).padStart(7, '0') + '.jpg';
      fs.writeFileSync(path.join(outDir, name), buf);
      files.push(name);
    }
    if (index) {
      const f = path.join(outDir, index), tmp = f + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ ...(meta || {}), format, times, files, width: w, height: h, at: new Date().toISOString() }, null, 2));
      fs.renameSync(tmp, f);
    }
    return { outDir, files, width: w, height: h };
  } finally {
    await browser.close().catch(() => {});
  }
}

/** 镜头片段的两种级别：预览低清低帧率，正式与整集渲染同规格（可直接拼接成片） */
export const CLIP_LEVELS = {
  preview: { scale: 480 / 1080, step: 2, crf: 23 },
  final: { scale: 1, step: 1, crf: 12 }
};

/** 把时间线里落在 [t0, t1) 的旁白按相对时间混成一条音轨，与画面合成审阅用文件 */
/**
 * 审阅用音轨：本段旁白（与成片一样统一响度）+ 可选的整集配乐铺底（截取同一段时间）。
 * bed：整集铺底 WAV 的绝对路径（由 video-compose 生成），没有就只有旁白。
 */
async function muxLines({ video, out, timeline, dir, t0, t1, bed = null, onLog }) {
  const lines = Object.values(timeline.lines || {}).filter((l) => l.start < t1 && l.end > t0 && l.audio);
  if (!lines.length && !bed) { fs.copyFileSync(video, out); return; }
  const dur = (t1 - t0).toFixed(3);
  const args = ['-y', '-loglevel', 'error', '-i', video, '-f', 'lavfi', '-t', dur, '-i', 'anullsrc=r=48000:cl=stereo'];
  const filters = [];
  lines.forEach((l, k) => {
    args.push('-i', path.join(dir, l.audio));
    // 跨进镜头开头的句子：从镜头开头那一刻接着播
    const delay = Math.max(0, Math.round((l.start - t0) * 1000));
    const skip = Math.max(0, t0 - l.start);
    filters.push('[' + (k + 2) + ':a]aresample=48000,aformat=channel_layouts=stereo' + (skip > 0 ? ',atrim=start=' + skip.toFixed(3) + ',asetpts=PTS-STARTPTS' : '') + ',adelay=' + delay + ':all=1[a' + k + ']');
  });
  const narr = lines.length ? '[1:a]' + lines.map((_, k) => '[a' + k + ']').join('') + 'amix=inputs=' + (lines.length + 1) + ':normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=11' : '[1:a]anull';
  if (bed) {
    args.push('-ss', t0.toFixed(3), '-t', dur, '-i', bed);
    filters.push(narr + '[narr]');
    filters.push('[' + (lines.length + 2) + ':a]aformat=sample_rates=48000:channel_layouts=stereo[bed]');
    filters.push('[narr][bed]amix=inputs=2:normalize=0:duration=first,apad=whole_dur=' + dur + '[out]');
  } else filters.push(narr + ',apad=whole_dur=' + dur + '[out]');
  args.push('-filter_complex', filters.join(';'), '-map', '0:v', '-map', '[out]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-t', dur, '-movflags', '+faststart', out + '.part.mp4');
  const mix = startFfmpeg(args, ['ignore', 'ignore', 'pipe']);
  const code = await mix.done.catch((e) => { fs.rmSync(out + '.part.mp4', { force: true }); throw e; });
  if (code !== 0) { fs.rmSync(out + '.part.mp4', { force: true }); throw Object.assign(new Error('ffmpeg 混音失败：' + mix.stderr().trim().slice(0, 300)), { code: 'ENCODE_FAILED' }); }
  fs.renameSync(out + '.part.mp4', out);
  onLog?.('混入旁白 ' + lines.length + ' 句' + (bed ? ' + 配乐' : '（无配乐）'));
}

/**
 * 镜头片段：整集场景里 [from, to) 帧这一段。
 * 产物：<outDir>/<level>.video.mp4（只有画面，正式级用于拼接成片）和 <level>.mp4（带旁白和配乐，审阅用）。
 * bedFile：整集配乐铺底（绝对路径），可选。audioOnly：画面文件已在时只重新混音（配乐换了），不重渲画面。
 */
export async function renderClip({ episode, timelineFile, outDir, format, level, from, to, style = null, bedFile = null, audioOnly = false, signal, onProgress = () => {}, onLog = () => {} }) {
  const fmt = formatOf(format);
  const lv = CLIP_LEVELS[level];
  if (!lv) throw Object.assign(new Error('未知级别：' + level), { code: 'INVALID_LEVEL' });
  const timeline = readJson(timelineFile);
  const fps = RENDER.fps;
  const frames = Math.round(timeline.duration * fps);
  const f0 = Math.max(0, Math.min(frames, from)), f1 = Math.max(f0, Math.min(frames, to));
  if (f1 <= f0) throw Object.assign(new Error('片段为空：' + from + '–' + to + ' 帧'), { code: 'INVALID_RANGE' });
  const size = { width: Math.round(fmt.width * lv.scale / 2) * 2, height: Math.round(fmt.height * lv.scale / 2) * 2 };
  fs.mkdirSync(outDir, { recursive: true });
  const videoFile = path.join(outDir, level + '.video.mp4');
  const reviewFile = path.join(outDir, level + '.mp4');
  const total = Math.ceil((f1 - f0) / lv.step);
  const done = () => ({ outDir, video: path.basename(videoFile), review: path.basename(reviewFile), width: size.width, height: size.height, fps: fps / lv.step, from: f0, to: f1, start: f0 / fps, end: f1 / fps, audioOnly });
  if (audioOnly) {
    if (!fs.existsSync(videoFile)) throw Object.assign(new Error('画面文件不存在，不能只重新混音：' + level + '.video.mp4'), { code: 'CLIP_VIDEO_MISSING' });
    await muxLines({ video: videoFile, out: reviewFile, timeline, dir: path.dirname(timelineFile), t0: f0 / fps, t1: f1 / fps, bed: bedFile, onLog });
    return done();
  }
  for (const f of [videoFile, reviewFile]) fs.rmSync(f, { force: true });
  const src = await bundle();
  const t0 = Date.now();
  let n = 0;
  onProgress({ frame: 0, frames: total });
  let attempt = 0;
  for (;;) {
    try {
      n = 0;
      await encodeSegment({
        src, episode, timeline, style, fmt: size, f0, f1, out: videoFile, signal, onLog, step: lv.step, crf: lv.crf,
        onFrame: () => { n++; if (n % 15 === 0 || n === total) onProgress({ frame: n, frames: total, msPerFrame: Math.round((Date.now() - t0) / n) }); }
      });
      break;
    } catch (error) {
      if (error.code === 'CANCELLED' || error.code === 'FFMPEG_UNAVAILABLE' || ++attempt > 2) throw error;
      onLog('片段渲染失败，重试第 ' + attempt + ' 次：' + error.message);
    }
  }
  await muxLines({ video: videoFile, out: reviewFile, timeline, dir: path.dirname(timelineFile), t0: f0 / fps, t1: f1 / fps, bed: bedFile, onLog });
  onLog(level + ' 片段 ' + size.width + '×' + size.height + ' · ' + (fps / lv.step) + 'fps · ' + total + ' 帧');
  return done();
}
