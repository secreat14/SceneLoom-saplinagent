// video-library：风格库与素材库服务。接口见 CONTRACT.md。
// 由 Saplingagent 运行时自动发现，监听 127.0.0.1:$PORT，提供 /health。前端经 video-studio 的 /library/* 转发访问。
import path from 'node:path';
import { startService, createJobs, createLogger, readJson, servicePort, ServiceError, serveFile } from '../../contracts/video-service.mjs';
import { DEFAULT_STYLE_ID } from '../../contracts/video-style.mjs';
import * as styles from './lib/styles.mjs';
import * as assets from './lib/assets.mjs';
import * as snaps from './lib/asset-snaps.mjs';
import { insideLib } from './lib/store.mjs';

const NAME = 'video-library';
const logger = createLogger(NAME);
const jobs = createJobs(logger);

// 自动保存（2026-12-11 起按资产）：启动后与每 5 分钟检查一次，哪个资产的源码变了就给它另存一份 auto 快照。
// 每个资产最多保留 10 份。整包快照不再自动保存（已有的整包快照保留在磁盘上，接口仍可用）。
const AUTOSAVE_MS = 5 * 60 * 1000;
async function autosave(reason) {
  try {
    const r = await snaps.autosaveAll(reason);
    if (r.saved.length) logger.info('已自动保存素材快照', { assets: r.saved });
  } catch (e) { logger.warn('自动保存失败（稍后重试）', { code: e.code, message: e.message }); }
}
setTimeout(() => autosave('启动时自动保存'), 15000).unref();
setInterval(() => autosave('定时自动保存'), AUTOSAVE_MS).unref();

startService({
  name: NAME,
  port: servicePort(4550),
  logger,
  routes: [
    ['GET', '/health', () => ({ ready: true, service: NAME })],
    // ---------- 风格库 ----------
    ['GET', '/styles', () => styles.list()],
    ['GET', /^\/styles\/([a-z][a-z0-9-]{1,39})$/, async (req, res, m) => ({ style: styles.getDef(m[1]), resolved: await styles.resolve(m[1]) })],
    ['GET', /^\/styles\/([a-z][a-z0-9-]{1,39})\/resolved$/, async (req, res, m) => ({ id: m[1], name: styles.getDef(m[1]).name, style: await styles.resolve(m[1]) })],
    ['PUT', /^\/styles\/([a-z][a-z0-9-]{1,39})$/, async (req, res, m) => styles.save(m[1], await readJson(req))],
    ['POST', /^\/styles\/([a-z][a-z0-9-]{1,39})\/duplicate$/, async (req, res, m) => ({ __status: 201, ...await styles.duplicate(m[1], await readJson(req)) })],
    ['DELETE', /^\/styles\/([a-z][a-z0-9-]{1,39})$/, (req, res, m) => styles.remove(m[1])],
    // ---------- 素材库 ----------
    ['GET', '/assets', (req, res, m, url) => assets.catalog(url.searchParams.get('style') || DEFAULT_STYLE_ID)],
    ['POST', '/jobs/thumbnails', async (req) => {
      const b = await readJson(req);
      const input = { style: b.style || DEFAULT_STYLE_ID, names: Array.isArray(b.names) ? b.names : null };
      styles.getDef(input.style);
      const busy = jobs.running('thumbnails').find((j) => j.input.style === input.style);
      return busy || jobs.start('thumbnails', input, (ctx) => assets.thumbnails(input, ctx));
    }],
    // 素材快照：每个资产单独存档，最多 10 份（2026-12-11）
    ['GET', /^\/assets\/([a-z][a-z0-9_]{0,30})\/snapshots$/, (req, res, m) => snaps.list(m[1])],
    ['POST', /^\/assets\/([a-z][a-z0-9_]{0,30})\/snapshots$/, async (req, res, m) => {
      const b = await readJson(req);
      const kind = b.kind === 'before-ai' ? 'before-ai' : 'manual';
      return { __status: 201, ...await snaps.save(m[1], { note: b.note, kind }) };
    }],
    ['GET', /^\/assets\/([a-z][a-z0-9_]{0,30})\/snapshots\/([0-9a-z-]+)$/, (req, res, m) => snaps.get(m[1], m[2])],
    ['POST', /^\/assets\/([a-z][a-z0-9_]{0,30})\/snapshots\/([0-9a-z-]+)\/restore$/, (req, res, m) => snaps.restore(m[1], m[2])],
    ['DELETE', /^\/assets\/([a-z][a-z0-9_]{0,30})\/snapshots\/([0-9a-z-]+)$/, (req, res, m) => snaps.remove(m[1], m[2])],
    // 整包快照（旧）：页面不再使用，保留接口与已有数据
    ['GET', '/snapshots', () => assets.listSnapshots()],
    ['POST', '/snapshots', async (req) => { const b = await readJson(req); return { __status: 201, ...await assets.snapshot({ note: b.note, kind: 'manual' }) }; }],
    ['GET', /^\/snapshots\/([0-9a-z-]+)$/, (req, res, m) => assets.snapshotDetail(m[1])],
    ['GET', /^\/snapshots\/([0-9a-z-]+)\/source\/(.+)$/, (req, res, m) => assets.snapshotFile(m[1], decodeURIComponent(m[2]))],
    ['POST', /^\/snapshots\/([0-9a-z-]+)\/restore$/, async (req, res, m) => { const b = await readJson(req); return assets.restore(m[1], { groups: Array.isArray(b.groups) ? b.groups : null }); }],
    ['DELETE', /^\/snapshots\/([0-9a-z-]+)$/, (req, res, m) => assets.removeSnapshot(m[1])],
    // 缩略图等库内文件（只开放 png/json）
    ['GET', /^\/files\/(.+)$/, (req, res, m, url) => {
      const abs = insideLib(decodeURIComponent(m[1]));
      if (!abs || !/\.(png|json)$/.test(abs) || abs.includes(path.sep + 'trash' + path.sep)) throw new ServiceError('INVALID_PATH', '路径越界或类型不支持', 400);
      return serveFile(req, res, abs, { download: url.searchParams.get('download') === '1' });
    }],
    ['GET', /^\/jobs\/([0-9a-f-]{36})$/, (req, res, m) => jobs.get(m[1])],
    ['POST', /^\/jobs\/([0-9a-f-]{36})\/cancel$/, (req, res, m) => jobs.cancel(m[1])]
  ]
});
