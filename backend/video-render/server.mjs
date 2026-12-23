// video-render：three.js 场景确定性逐帧渲染服务。接口见 CONTRACT.md。
// 由 Saplingagent 运行时自动发现（backend/<service>/server.mjs），监听 127.0.0.1:$PORT，提供 /health。
import { startService, createJobs, createLogger, readJson, servicePort, ServiceError } from '../../contracts/video-service.mjs';
import { episodeIds, isEpisodeId, bundle } from './lib/bundle.mjs';
import fs from 'node:fs';
import { episodeFiles, readEpisodeFile, scenePath, sceneHashes, moveEpisodeCode } from './lib/episodes.mjs';
import { SERIES } from './scene/style/tokens.js';
import { renderEpisode, renderStills, renderClip, formatOf, CLIP_LEVELS } from './lib/render.mjs';
import { runCheck, lintEpisode } from './lib/check.mjs';
import { browserMode } from './lib/browser.mjs';
import { insideData } from './lib/paths.mjs';
import { FORMATS, DEFAULT_STYLE } from './scene/style/tokens.js';
import { assetCatalog, exportPack, importPack, renderThumbs, PACK_GROUPS, assetSources, assetSource, writeAssetSource } from './lib/library.mjs';
import { validateStyle } from '../../contracts/video-style.mjs';
import { EPISODE_TRASH_DIR } from '../../contracts/video-episode.mjs';

const NAME = 'video-render';
const logger = createLogger(NAME);
const jobs = createJobs(logger);

const needEpisode = (id) => {
  if (!isEpisodeId(id) || !episodeIds().includes(id)) throw new ServiceError('EPISODE_NOT_FOUND', '分集代码不存在：scene/episodes/' + id + '/index.js 或 ' + id + '.js', 404);
  return id;
};
const needPath = (p, field) => {
  const abs = insideData(p);
  if (!abs) throw new ServiceError('INVALID_PATH', field + ' 必须位于 data/video-studio/ 内', 400);
  return abs;
};
// 风格对象由 video-library 解析好再传来；这里只做结构校验
const needStyle = (st) => {
  if (st == null) return null;
  const errors = validateStyle(st);
  if (errors.length) throw new ServiceError('INVALID_STYLE', '风格无效', 400, { errors });
  return st;
};
const needFormat = (f) => { try { formatOf(f); return f; } catch (e) { throw new ServiceError('INVALID_FORMAT', e.message, 400); } };

startService({
  name: NAME,
  port: servicePort(4520),
  logger,
  routes: [
    ['GET', '/health', () => ({ ready: true, service: NAME })],
    // series：分集没设系列名称、本季集数时片头用的默认值；sceneHash：scene/ 全部源码；sceneHashes：镜头文件分集的 base + 每个镜头文件的指纹
    ['GET', '/info', () => { const h = sceneHashes(); return { episodes: episodeIds(), formats: Object.values(FORMATS), browser: browserMode(), sceneHash: h.all, sceneHashes: h.episodes, series: { name: SERIES.name, total: SERIES.total } }; }],
    // 分集场景代码（只读）。镜头文件分集：shot 参数取该镜头文件，不带则取外壳；shots 列出全部镜头文件
    ['GET', /^\/episodes\/([^/]+)\/code$/, (req, res, m) => {
      const id = needEpisode(m[1]);
      const ef = episodeFiles(id);
      const shot = new URL(req.url, 'http://x').searchParams.get('shot');
      const rel = shot && ef.shots[shot] ? ef.shots[shot] : ef.entry;
      return { path: scenePath(rel), code: readEpisodeFile(rel), kind: ef.kind, entry: scenePath(ef.entry), shot: rel === ef.entry ? null : shot, shots: Object.fromEntries(Object.entries(ef.shots).map(([k, r]) => [k, scenePath(r)])) };
    }],
    // 删除分集（2026-12-11，TASK-20261211-008）：只由 video-studio 调用，把场景代码移到它指定的回收站目录
    ['POST', /^\/episodes\/([^/]+)\/trash$/, async (req, res, m) => {
      const id = m[1];
      if (!isEpisodeId(id)) throw new ServiceError('INVALID_EPISODE_ID', '分集 id 不合规', 400);
      const to = String((await readJson(req)).to || '');
      const pre = EPISODE_TRASH_DIR + '/';
      const abs = to.startsWith(pre) && /^[A-Za-z0-9_-]+\/scene$/.test(to.slice(pre.length)) ? insideData(to) : null;
      if (!abs) throw new ServiceError('INVALID_PATH', 'to 必须是 data/video-studio/' + pre + '<目录>/scene', 400);
      if (fs.existsSync(abs)) throw new ServiceError('INVALID_PATH', '回收站目录已存在：' + to, 409);
      if (jobs.running().some((j) => j.input?.episode === id)) throw new ServiceError('EPISODE_BUSY', '这一集正在渲染，等它结束再删', 409);
      const moved = moveEpisodeCode(id, abs);
      logger.info('分集场景代码已移到回收站', { id, to, moved });
      return { episode: id, moved: moved.map(scenePath), to };
    }],
    // 只做结构关，毫秒级；编排后立即调用
    ['POST', '/lint', async (req) => {
      const { episode } = await readJson(req);
      const results = lintEpisode(needEpisode(episode));
      // 顺带确认能打包（语法错误、import 错误会在这里暴露）
      try { await bundle(); results.push({ name: '分集代码可以打包', ok: true, detail: '' }); }
      catch (e) { results.push({ name: '分集代码可以打包', ok: false, detail: String(e.message).slice(0, 500) }); }
      return { ok: results.every((r) => r.ok), results };
    }],
    ['POST', '/jobs/render', async (req) => {
      const b = await readJson(req);
      const input = { episode: needEpisode(b.episode), timelineFile: needPath(b.timelineFile, 'timelineFile'), outDir: needPath(b.outDir, 'outDir'), format: needFormat(b.format), style: needStyle(b.style), styleName: typeof b.styleName === 'string' ? b.styleName.slice(0, 40) : null, segmentSeconds: Number(b.segmentSeconds) > 0 ? Number(b.segmentSeconds) : 15 };
      const busy = jobs.running('render').find((j) => j.input.outDir === input.outDir);
      if (busy) return busy;   // 同一输出目录只允许一个渲染任务
      return jobs.start('render', input, (ctx) => renderEpisode({ ...input, signal: ctx.signal, onProgress: ctx.progress, onLog: ctx.log }));
    }],
    ['POST', '/jobs/stills', async (req) => {
      const b = await readJson(req);
      const times = Array.isArray(b.times) ? b.times.map(Number).filter((t) => Number.isFinite(t) && t >= 0).slice(0, 24) : [];
      if (!times.length) throw new ServiceError('INVALID_TIMES', 'times 需要 1–24 个非负秒数', 400);
      const input = { episode: needEpisode(b.episode), timelineFile: needPath(b.timelineFile, 'timelineFile'), outDir: needPath(b.outDir, 'outDir'), format: needFormat(b.format), style: needStyle(b.style), times, scale: Math.min(1, Math.max(0.2, Number(b.scale) || 0.5)) };
      // 可选：出完后在 outDir 写结果索引（文件名 + 调用方附带的小对象），用于保存上次的抽帧预览
      if (b.index != null) {
        if (!/^[a-z][a-z0-9-]{0,40}\.json$/.test(b.index)) throw new ServiceError('INVALID_INDEX', 'index 只能是小写字母开头的 .json 文件名', 400);
        if (b.meta != null && (typeof b.meta !== 'object' || Array.isArray(b.meta) || JSON.stringify(b.meta).length > 4096)) throw new ServiceError('INVALID_INDEX', 'meta 需要是不超过 4 KB 的对象', 400);
        Object.assign(input, { index: b.index, meta: b.meta || null });
      }
      return jobs.start('stills', input, (ctx) => renderStills({ ...input, onLog: ctx.log }));
    }],
    // 镜头片段：整集场景里 [from, to) 帧，预览级或正式级
    ['POST', '/jobs/clip', async (req) => {
      const b = await readJson(req);
      if (!CLIP_LEVELS[b.level]) throw new ServiceError('INVALID_LEVEL', 'level 只能是 ' + Object.keys(CLIP_LEVELS).join(' / '), 400);
      const from = Number(b.from), to = Number(b.to);
      if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from) throw new ServiceError('INVALID_RANGE', 'from/to 必须是整数帧号且 to > from', 400);
      const input = { episode: needEpisode(b.episode), timelineFile: needPath(b.timelineFile, 'timelineFile'), outDir: needPath(b.outDir, 'outDir'), format: needFormat(b.format), level: b.level, from, to, style: needStyle(b.style),
        bedFile: b.bedFile == null ? null : needPath(b.bedFile, 'bedFile'), audioOnly: b.audioOnly === true };
      const busy = jobs.running('clip').find((j) => j.input.outDir === input.outDir && j.input.level === input.level);
      if (busy) return busy;
      return jobs.start('clip', input, (ctx) => renderClip({ ...input, signal: ctx.signal, onProgress: ctx.progress, onLog: ctx.log }));
    }],
    ['POST', '/jobs/check', async (req) => {
      const b = await readJson(req);
      return jobs.start('check', { updateLock: b.updateLock === true }, (ctx) => runCheck({ updateLock: b.updateLock === true, onLog: ctx.log }));
    }],
    // ---------- 素材库与风格库支撑 ----------
    ['GET', '/style/default', () => ({ style: DEFAULT_STYLE })],
    ['GET', '/assets', () => ({ ...assetCatalog(), groups: Object.fromEntries(Object.entries(PACK_GROUPS).map(([k, v]) => [k, v.label])) })],
    ['GET', '/pack', () => exportPack()],
    // 单个资产的源码：素材快照按资产保存与恢复（2026-12-11）
    ['GET', '/assets/sources', () => assetSources()],
    ['GET', /^\/assets\/([a-z][a-z0-9_]{0,30})\/source$/, (req, res, m) => {
      try { return assetSource(m[1]); } catch (e) { throw new ServiceError(e.code || 'ASSET_SOURCE_FAILED', e.message, e.code === 'ASSET_NOT_FOUND' ? 404 : 400); }
    }],
    ['PUT', /^\/assets\/([a-z][a-z0-9_]{0,30})\/source$/, async (req, res, m) => {
      const b = await readJson(req, 2 << 20);
      if (['render', 'stills', 'clip', 'check', 'thumbnails'].some((k) => jobs.running(k).length)) throw new ServiceError('RENDER_BUSY', '正在渲染或校验，恢复素材会改变正在使用的源码，请等它结束', 409);
      try { return await writeAssetSource(m[1], { file: b.file, content: b.content, lock: b.lock }, (x) => logger.info(x)); }
      catch (e) { throw new ServiceError(e.code || 'RESTORE_FAILED', e.message, e.code === 'RESTORE_BROKEN' ? 422 : e.code === 'ASSET_NOT_FOUND' ? 404 : e.code === 'ASSET_FILE_MOVED' ? 409 : 400); }
    }],
    ['PUT', '/pack', async (req) => {
      const b = await readJson(req, 16 << 20);
      if (jobs.running('render').length || jobs.running('check').length) throw new ServiceError('RENDER_BUSY', '正在渲染或校验，恢复模型包会改变正在使用的源码，请等它结束', 409);
      try { return await importPack(b.pack, Array.isArray(b.groups) ? b.groups : null, (m) => logger.info(m)); }
      catch (e) { throw new ServiceError(e.code || 'RESTORE_FAILED', e.message, e.code === 'RESTORE_BROKEN' ? 422 : 400, e.detail); }
    }],
    ['POST', '/jobs/thumbnails', async (req) => {
      const b = await readJson(req);
      const input = { outDir: needPath(b.outDir, 'outDir'), style: needStyle(b.style), size: Math.min(640, Math.max(96, Number(b.size) || 320)), names: Array.isArray(b.names) ? b.names.filter((n) => typeof n === 'string').slice(0, 200) : null };
      return jobs.start('thumbnails', input, (ctx) => renderThumbs({ ...input, onLog: ctx.log, onProgress: ctx.progress }));
    }],
    ['GET', /^\/jobs\/([0-9a-f-]{36})$/, (req, res, m) => jobs.get(m[1])],
    ['POST', /^\/jobs\/([0-9a-f-]{36})\/cancel$/, (req, res, m) => jobs.cancel(m[1])]
  ]
});
