// video-compose：配乐铺底、成片合成与成片校验（ffmpeg）。接口见 CONTRACT.md。
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startService, createJobs, createLogger, readJson, servicePort, ServiceError, APP_ROOT } from '../../contracts/video-service.mjs';
import { FORMATS, EPISODE_ID } from '../../contracts/video-episode.mjs';
import { compose } from './lib/compose.mjs';
import { verify } from './lib/verify.mjs';
import { makeBed } from './lib/bgm.mjs';
import fs from 'node:fs';
import { BGM_BED, readPlan } from '../../contracts/video-bgm.mjs';

const NAME = 'video-compose';
const logger = createLogger(NAME);
const jobs = createJobs(logger);
const DATA = path.join(APP_ROOT, 'data', 'video-studio');
const EPISODES = path.join(DATA, 'episodes');
function ffmpegInfo() {
  try {
    const v = execFileSync('ffmpeg', ['-hide_banner', '-version'], { encoding: 'utf8' }).split('\n')[0];
    const enc = execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' });
    return { available: true, version: v, libx264: / libx264 /.test(enc), aac: / aac /.test(enc) };
  } catch { return { available: false }; }
}
const FF = ffmpegInfo();

function input(b) {
  const dir = path.resolve(path.join(APP_ROOT, 'data', 'video-studio'), String(b.episodeDir || ''));
  if (!dir.startsWith(EPISODES + path.sep)) throw new ServiceError('INVALID_PATH', 'episodeDir 必须位于 data/video-studio/episodes/ 内', 400);
  if (!EPISODE_ID.test(b.episode || '')) throw new ServiceError('INVALID_EPISODE_ID', 'episode 无效', 400);
  if (!FORMATS[b.format]) throw new ServiceError('INVALID_FORMAT', '未知画幅：' + b.format, 400);
  if (!FF.available || !FF.libx264) throw new ServiceError('FFMPEG_UNAVAILABLE', '需要带 libx264 的 ffmpeg（macOS 可用 Homebrew 安装：brew install ffmpeg）', 503);
  // renderDir：画面分段登记表所在目录（相对分集目录）。默认 render/<format>；分镜合成用 shots/compose/<format>
  let renderDir = null;
  if (b.renderDir != null) {
    renderDir = path.resolve(dir, String(b.renderDir));
    if (!renderDir.startsWith(dir + path.sep)) throw new ServiceError('INVALID_PATH', 'renderDir 必须位于分集目录内', 400);
  }
  // subtitlePrimary：字幕文字颜色（#RRGGBB，校验烧录像素用，可选）
  const subtitlePrimary = /^#[0-9a-fA-F]{6}$/.test(b.subtitlePrimary || '') ? b.subtitlePrimary : null;
  return { dir, episode: b.episode, format: b.format, renderDir, subtitlePrimary };
}

/** 只要分集目录（配乐铺底用） */
function episodeOnly(b) {
  const dir = path.resolve(DATA, String(b.episodeDir || ''));
  if (!dir.startsWith(EPISODES + path.sep)) throw new ServiceError('INVALID_PATH', 'episodeDir 必须位于 data/video-studio/episodes/ 内', 400);
  if (!FF.available) throw new ServiceError('FFMPEG_UNAVAILABLE', '需要 ffmpeg（macOS 可用 Homebrew 安装：brew install ffmpeg）', 503);
  const tf = path.join(dir, 'timeline.json');
  if (!fs.existsSync(tf)) throw new ServiceError('TIMELINE_MISSING', '这一集还没有时间线', 409);
  return { dir, timeline: JSON.parse(fs.readFileSync(tf, 'utf8')) };
}

startService({
  name: NAME,
  port: servicePort(4540),
  logger,
  routes: [
    ['GET', '/health', () => ({ ready: true, service: NAME })],
    ['GET', '/info', () => ({ ffmpeg: FF })],
    ['POST', '/jobs/compose', async (req) => { const i = input(await readJson(req)); return jobs.start('compose', i, (ctx) => compose({ ...i, log: ctx.log })); }],
    // 配乐铺底：生成（或沿用）整集铺底和摆放，供分镜试听片段混音。同步返回，首次约数秒
    ['POST', '/bed', async (req) => {
      const { dir, timeline } = episodeOnly(await readJson(req));
      const lines = [];
      const file = await makeBed({ dir, timeline, outFile: path.join(dir, BGM_BED), tmpDir: path.join(dir, 'out', '.bed-tmp'), log: (m) => lines.push(m) });
      fs.rmSync(path.join(dir, 'out', '.bed-tmp'), { recursive: true, force: true });
      return { file: file ? BGM_BED : null, plan: file ? readPlan(dir) : null, log: lines };
    }],
    ['POST', '/jobs/verify', async (req) => { const i = input(await readJson(req)); return jobs.start('verify', i, (ctx) => verify({ ...i, log: ctx.log })); }],
    ['GET', /^\/jobs\/([0-9a-f-]{36})$/, (req, res, m) => jobs.get(m[1])],
    ['POST', /^\/jobs\/([0-9a-f-]{36})\/cancel$/, (req, res, m) => jobs.cancel(m[1])]
  ]
});
