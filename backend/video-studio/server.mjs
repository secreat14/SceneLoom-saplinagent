// video-studio：教学视频工作台的对外服务。管理分集脚本与数据目录、排时间线、编排出片流水线、提供预览文件。
// 浏览器经 agent-runtime 的 /api/video/* 同源代理访问本服务（代理去掉 /api/video 前缀）。接口见 CONTRACT.md。
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { startService, createJobs, createLogger, readJson, servicePort, callPeer, peerUrl, ServiceError, serveFile as sendFile } from '../../contracts/video-service.mjs';
import { FORMATS, LAYOUT } from '../../contracts/video-episode.mjs';
import { seedSamples, listEpisodes, readScript, saveScript, createEpisode, status, episodeFile, episodeDir, needId, rel, DATA_ROOT, renameEpisode, trashEpisodeData, restoreEpisodeData, recordDeleted } from './lib/episodes.mjs';
import { runPipeline, makeTimeline, styleFor, STEPS } from './lib/pipeline.mjs';
import * as SB from './lib/storyboard.mjs';
import * as MU from './lib/music.mjs';
import * as GR from './lib/groups.mjs';
import * as MD from './lib/media.mjs';
import { getVoiceDefault, setVoiceDefault } from './lib/episodes.mjs';

const PEERS = ['video-render', 'video-compose', 'video-library', 'video-voice', 'voice-clone'];

/** 把 /library/* 原样转发给 video-library（含图片等二进制、Range） */
function forwardRaw(req, res, name, route) {
  let base;
  try { base = new URL(peerUrl(name)); } catch (e) { throw e; }
  return new Promise((resolve) => {
    const headers = {};
    for (const k of ['content-type', 'content-length', 'range', 'accept']) if (req.headers[k]) headers[k] = req.headers[k];
    const up = http.request({ host: '127.0.0.1', port: base.port, method: req.method, path: route, headers, timeout: 120000 }, (r) => {
      const out = {};
      for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control', 'content-disposition', 'x-content-type-options']) if (r.headers[k]) out[k] = r.headers[k];
      res.writeHead(r.statusCode || 502, out);
      r.pipe(res);
      r.on('end', resolve);
    });
    up.on('timeout', () => up.destroy(new Error('timeout')));
    up.on('error', (e) => {
      if (!res.headersSent) { res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: { service: NAME, code: 'PEER_UNREACHABLE', message: name + ' 无法连接：' + e.message } })); }
      else res.destroy();
      resolve();
    });
    req.pipe(up);
  });
}

const NAME = 'video-studio';
const logger = createLogger(NAME);
// 任务记录落盘：服务重启后还能看到被中断的任务并重新开始
const jobs = createJobs(logger, 80, { file: path.join(DATA_ROOT, 'jobs.json') });
seedSamples(logger);
// 重做旧视频（2026-12-11）：一次只跑一个，按分集依次处理；正在处理的那一集算“忙”
let redoing = null;
let redoAgain = null;
const sbBusy = (id) => jobs.running('storyboard').some((j) => j.input.id === id) || jobs.running('pipeline').some((j) => j.input.id === id) || redoing === id;
SB.setBusyCheck(sbBusy);
// 改名、删除分集时（2026-12-11，TASK-20261211-008）：渲染、出片、生成配乐都算忙
const epBusy = (id) => sbBusy(id) || jobs.running('music').some((j) => j.input.id === id);
const cancelled = () => Object.assign(new Error('已取消'), { code: 'CANCELLED' });
/** 素材改了以后重做旧视频：每一集先复查，画面变了的按原级别重渲并沿用审核状态，原来合成过的重新合成 */
function startAssetRedo(asset) {
  const run = jobs.running('asset-redo')[0];
  if (run) {
    (redoAgain ||= new Set()).add(asset);
    // 记在正在跑的任务上，排队的素材在自己的页面上也能看到这个任务
    const raw = jobs.raw(run.id);
    if (raw.input.asset !== asset) raw.input = { ...raw.input, also: [...new Set([...(raw.input.also || []), asset])] };
    return { ...jobs.get(run.id), queued: true };
  }
  return jobs.start('asset-redo', { asset }, async (ctx) => {
    const done = [];
    let pass = new Set([asset]);
    let round = 0;
    while (pass) {
      round++;
      const ids = SB.allBoardIds();
      ctx.log('重做旧视频（素材 ' + [...pass].join('、') + '）：' + ids.length + ' 集');
      for (let i = 0; i < ids.length; i++) {
        if (ctx.signal.aborted) throw cancelled();
        const id = ids[i];
        if (jobs.running('storyboard').some((j) => j.input.id === id) || jobs.running('pipeline').some((j) => j.input.id === id)) {
          ctx.log('[' + id + '] 正在渲染或出片，跳过（之后在剪辑页点“复查画面”）');
          done.push({ id, round, busy: true });
          continue;
        }
        redoing = id;
        const sub = { signal: ctx.signal, log: (l) => ctx.log('[' + id + '] ' + l), progress: (p) => ctx.progress({ ...p, episode: id, episodeIndex: i, episodes: ids.length }) };
        try {
          const r = await SB.redoJob(id, sub, { asset: [...pass].join(',') });
          done.push({ id, round, same: r.same.length, redone: r.redone.length, skipped: r.skipped.length, composed: r.composed });
          ctx.log('[' + id + '] 完成：' + r.same.length + ' 个没变，' + r.redone.length + ' 个已重做' + (r.skipped.length ? '，' + r.skipped.length + ' 个跳过' : '') + (r.composed ? '，已重新合成' : ''));
        } catch (error) {
          if (error?.code === 'CANCELLED') throw error;
          done.push({ id, round, error: { code: error.code || 'REDO_FAILED', message: String(error.message).slice(0, 300) } });
          ctx.log('[' + id + '] 出错：' + error.message);
          // 渲染服务连不上、找不到 ffmpeg：后面的分集也一样会失败，整个任务停下并报出原因（之后可重试）
          if (SB.isEnvError(error)) { redoAgain = null; throw error; }
        } finally { redoing = null; }
      }
      pass = redoAgain; redoAgain = null;
    }
    return { asset, episodes: done };
  });
}
function startPipeline(id, b) {
  const busy = jobs.running('pipeline').find((j) => j.input.id === id);
  if (busy) throw new ServiceError('EPISODE_BUSY', '这一集正在出片中，请等待或先取消', 409, { jobId: busy.id });
  const input = { id, steps: Array.isArray(b.steps) && b.steps.length ? b.steps : STEPS, format: b.format || 'landscape', segmentSeconds: Number(b.segmentSeconds) || 15 };
  return jobs.start('pipeline', input, (ctx) => runPipeline(id, input, ctx));
}
/** 重新开始一个中断/失败/取消的任务：按原来的输入再发一次（AI 生成配乐会扣费，不支持） */
async function retryJob(old) {
  if (old.state === 'running') throw new ServiceError('JOB_RUNNING', '任务还在运行', 409);
  const i = old.input || {};
  const id = needId(i.id);
  if (old.kind === 'pipeline') return startPipeline(id, i);
  if (old.kind === 'storyboard') {
    if (i.compose) { await SB.checkCompose(id); return startSb(id, { compose: true }, (ctx) => SB.composeJob(id, ctx)); }
    if (i.remix) return startSb(id, { remix: true }, (ctx) => SB.remixJob(id, ctx));
    if (i.recheck) return startSb(id, { recheck: true }, (ctx) => SB.recheckJob(id, ctx));
    if (i.shot) return startSb(id, { shot: i.shot, level: i.level }, (ctx) => SB.renderShotJob(id, SB.needShotId(i.shot), SB.needLevel(i.level), ctx));
    if (i.level) return startSb(id, { level: i.level }, (ctx) => SB.renderLevelJob(id, SB.needLevel(i.level), ctx));
  }
  if (old.kind === 'asset-redo') return startAssetRedo(SB.needAssetName(i.asset?.split(',')[0]));
  throw new ServiceError('RETRY_UNSUPPORTED', '这类任务不能直接重新开始，请在页面上重新操作', 400);
}
/** 同一集同一时刻只允许一个分镜任务或出片任务 */
function startSb(id, input, run) {
  const busy = jobs.running('storyboard').find((j) => j.input.id === id) || jobs.running('pipeline').find((j) => j.input.id === id) || (redoing === id ? jobs.running('asset-redo')[0] : null);
  if (busy) throw new ServiceError('EPISODE_BUSY', '这一集正在渲染或出片，请等待或先取消', 409, { jobId: busy.id });
  return jobs.start('storyboard', { id, ...input }, run);
}

const peerOk = async (name, route = '/health') => { try { return await callPeer(name, 'GET', route, null, 3000); } catch (e) { return { error: { code: e.code, message: e.message } }; } };
const codeIds = async () => { const info = await peerOk('video-render', '/info'); return info.episodes ? new Set(info.episodes) : null; };

const TYPES = { '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json; charset=utf-8', '.srt': 'text/plain; charset=utf-8', '.vtt': 'text/vtt; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac' };

/** 分集目录内文件下载，支持 Range（视频拖动播放） */
function serveFile(req, res, abs) {
  const type = TYPES[path.extname(abs).toLowerCase()];
  if (!type) throw new ServiceError('UNSUPPORTED_FILE', '不提供此类文件', 400);
  let st;
  try { st = fs.statSync(abs); } catch { throw new ServiceError('FILE_NOT_FOUND', '文件不存在', 404); }
  if (!st.isFile()) throw new ServiceError('FILE_NOT_FOUND', '文件不存在', 404);
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (new URL(req.url, 'http://x').searchParams.get('download') === '1') headers['content-disposition'] = 'attachment; filename="' + encodeURIComponent(path.basename(abs)) + '"';
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : st.size - Number(m[2]);
    let end = m[1] && m[2] ? Number(m[2]) : st.size - 1;
    start = Math.max(0, start); end = Math.min(st.size - 1, end);
    if (start > end) { res.writeHead(416, { 'content-range': 'bytes */' + st.size }); res.end(); return; }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': end - start + 1 });
    fs.createReadStream(abs, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { ...headers, 'content-length': st.size });
    fs.createReadStream(abs).pipe(res);
  }
}

startService({
  name: NAME,
  port: servicePort(4510),
  logger,
  routes: [
    ['GET', '/health', () => ({ ready: true, service: NAME })],
    ['GET', '/overview', async () => {
      const [render, voice, compose, library] = await Promise.all([peerOk('video-render', '/info'), peerOk('video-voice', '/config'), peerOk('video-compose', '/info'), peerOk('video-library', '/styles')]);
      const ids = render.episodes ? new Set(render.episodes) : null;
      return { episodes: listEpisodes(ids), formats: Object.values(FORMATS), steps: STEPS, styles: library.styles || [], services: { render, voice, compose, library: library.error ? library : { ok: true } }, jobs: jobs.running(), episodeGroups: GR.listGroups() };
    }],
    // 新建分集：shots 个空白镜头（默认 5）；集数不给时自动取没用过的最小号（2026-12-21）
    ['POST', '/episodes', async (req) => {
      const b = await readJson(req);
      createEpisode(b);
      await SB.startBoard(b.id, b);
      return status(b.id);
    }],
    // 输入框的候选项：已有分集里用过的角色、机位、观众、音色、系列名称（2026-12-21，TASK-20261221-004）
    ['GET', '/options', () => SB.options()],
    // 分集分组（2026-12-11，TASK-20261211-006）：用户自建，只用于列表定位；一个分集最多属于一个分组
    ['GET', '/episode-groups', () => GR.listGroups()],
    ['POST', '/episode-groups', async (req) => ({ __status: 201, ...GR.createGroup(await readJson(req, 64 * 1024)) })],
    ['PUT', '/episode-groups/assign', async (req) => GR.assignEpisodes(await readJson(req, 64 * 1024))],
    // 拖动排序（同日追加）：分集放到某个位置；分组整体重排
    ['PUT', '/episode-groups/move', async (req) => GR.moveEpisodes(await readJson(req, 64 * 1024))],
    ['PUT', '/episode-groups/order', async (req) => GR.orderGroups(await readJson(req, 64 * 1024))],
    ['PATCH', /^\/episode-groups\/([^/]+)$/, async (req, res, m) => GR.renameGroup(decodeURIComponent(m[1]), await readJson(req, 64 * 1024))],
    ['DELETE', /^\/episode-groups\/([^/]+)$/, (req, res, m) => GR.deleteGroup(decodeURIComponent(m[1]))],
    ['GET', /^\/episodes\/([^/]+)$/, async (req, res, m) => ({ script: readScript(m[1]), status: status(m[1], await codeIds()) })],
    // 分集改名、删除（2026-12-11，TASK-20261211-008）：改名只改标题；删除是整集移到回收站，可以手动找回
    ['PATCH', /^\/episodes\/([^/]+)$/, async (req, res, m) => {
      const id = needId(m[1]);
      const body = await readJson(req, 16 * 1024);
      if (epBusy(id)) throw new ServiceError('EPISODE_BUSY', '这一集正在渲染、出片或生成配乐，等它结束再改名', 409);
      const st = renameEpisode(id, body);
      logger.info('分集改名', { id, title: st.title });
      return st;
    }],
    ['DELETE', /^\/episodes\/([^/]+)$/, async (req, res, m) => {
      const id = needId(m[1]);
      readScript(id);
      if (epBusy(id)) throw new ServiceError('EPISODE_BUSY', '这一集正在渲染、出片或生成配乐，等它结束再删', 409);
      // 先移数据目录，再请 video-render 移场景代码；后一步失败就把数据目录放回去，整集保持原样
      const t = trashEpisodeData(id);
      let scene;
      try { scene = await callPeer('video-render', 'POST', '/episodes/' + id + '/trash', { to: t.rel + '/scene' }, 15000); }
      catch (e) {
        try { restoreEpisodeData(t); }
        catch (re) {
          logger.error('删除分集失败且没能放回', { id, trash: t.rel, error: re.message });
          throw new ServiceError('DELETE_INCOMPLETE', '删除没完成，分集目录还在回收站 data/video-studio/' + t.rel + '/data，请手动移回 data/video-studio/episodes/' + id, 500, { trash: 'data/video-studio/' + t.rel });
        }
        throw e;
      }
      const entry = recordDeleted(t, scene.moved);
      const groups = GR.forgetEpisode(id);
      logger.info('分集已移到回收站', { id, trash: entry.trash, scene: entry.scene.length });
      return { deleted: id, title: entry.title, trash: entry.trash, scene: entry.scene, episodeGroups: groups };
    }],
    ['PUT', /^\/episodes\/([^/]+)\/script$/, async (req, res, m) => saveScript(needId(m[1]), await readJson(req))],
    // 选择分集使用的风格（风格库里的 id）；换风格后下次渲染会自动重做分段
    ['PUT', /^\/episodes\/([^/]+)\/style$/, async (req, res, m) => {
      const id = needId(m[1]);
      const { style } = await readJson(req);
      await callPeer('video-library', 'GET', '/styles/' + encodeURIComponent(String(style || '')));
      const script = readScript(id);
      return saveScript(id, { ...script, style });
    }],
    ['POST', /^\/episodes\/([^/]+)\/timeline$/, (req, res, m) => {
      const tl = makeTimeline(needId(m[1]));
      return { duration: tl.duration, frames: tl.frames, segments: tl.segments, subtitles: tl.subtitles.length };
    }],
    ['GET', /^\/episodes\/([^/]+)\/timeline$/, (req, res, m) => {
      const f = episodeFile(m[1], LAYOUT.timeline);
      if (!fs.existsSync(f)) throw new ServiceError('TIMELINE_MISSING', '还没有时间线', 404);
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    }],
    // 出片：steps 任选（按固定顺序执行），format 为 landscape / portrait
    ['POST', /^\/episodes\/([^/]+)\/run$/, async (req, res, m) => {
      const id = needId(m[1]);
      const b = await readJson(req);
      readScript(id);
      return startPipeline(id, b);
    }],
    // 抽帧预览（视觉审阅用）。出完自动保存：每个画幅一份索引 stills/preview-<画幅>.json（video-render 写），
    // 带生成时的指纹，GET 时据此判断是否过时（2026-12-11，TASK-20261211-010）
    ['POST', /^\/episodes\/([^/]+)\/stills$/, async (req, res, m) => {
      const id = needId(m[1]);
      const b = await readJson(req);
      const fmt = b.format || 'landscape';
      if (!FORMATS[fmt]) throw new ServiceError('INVALID_FORMAT', '未知画幅：' + fmt, 400);
      const dir = episodeDir(id);
      if (!fs.existsSync(path.join(dir, LAYOUT.timeline))) makeTimeline(id);
      const st = await styleFor(id);
      const basis = await SB.previewBasis(id);
      const job = await callPeer('video-render', 'POST', '/jobs/stills', { episode: id, timelineFile: rel(path.join(dir, LAYOUT.timeline)), outDir: rel(path.join(dir, LAYOUT.stills)), format: fmt, times: b.times, scale: b.scale, style: st.style, index: 'preview-' + fmt + '.json', meta: { basis } });
      return { ...job, peer: 'video-render' };
    }],
    // 上次保存的抽帧预览：{format, files, times, width, height, at, stale}；没有时 files 为空、at 为 null。
    // stale：timeline / style / subtitles / code（生成后哪一项变了），没变为 null
    ['GET', /^\/episodes\/([^/]+)\/stills$/, async (req, res, m, url) => {
      const id = needId(m[1]);
      const fmt = url.searchParams.get('format') || 'landscape';
      if (!FORMATS[fmt]) throw new ServiceError('INVALID_FORMAT', '未知画幅：' + fmt, 400);
      readScript(id);
      const dir = path.join(episodeDir(id), LAYOUT.stills);
      let saved = null;
      try { saved = JSON.parse(fs.readFileSync(path.join(dir, 'preview-' + fmt + '.json'), 'utf8')); } catch { saved = null; }
      if (!saved || !Array.isArray(saved.files)) return { format: fmt, files: [], times: [], width: null, height: null, at: null, stale: null };
      const files = saved.files.filter((f) => typeof f === 'string' && !f.includes('/') && fs.existsSync(path.join(dir, f)));
      let stale = null;
      try { stale = SB.previewStale(saved.basis, await SB.previewBasis(id)); } catch { stale = null; }
      return { format: fmt, files, times: saved.times || [], width: saved.width ?? null, height: saved.height ?? null, at: saved.at || null, stale };
    }],
    ['POST', /^\/episodes\/([^/]+)\/lint$/, async (req, res, m) => callPeer('video-render', 'POST', '/lint', { episode: needId(m[1]) }, 60000)],
    ['GET', /^\/episodes\/([^/]+)\/files\/(.+)$/, (req, res, m) => { serveFile(req, res, episodeFile(m[1], decodeURIComponent(m[2]))); }],
    // 外部素材（2026-12-17，TASK-20261217-001）：实拍视频、照片、录音或其他任何文件，存在分集的 media/ 下
    ['GET', /^\/episodes\/([^/]+)\/media$/, async (req, res, m) => {
      const id = needId(m[1]);
      const r = await MD.listMedia(id);
      const use = SB.mediaUse(id);
      return { ...r, items: r.items.map((x) => ({ ...x, usedBy: use[x.name] || [] })) };
    }],
    ['POST', /^\/episodes\/([^/]+)\/media$/, async (req, res, m) => { const q = new URL(req.url, 'http://x').searchParams; return { __status: 201, ...await MD.uploadMedia(needId(m[1]), req, q.get('name'), q.get('label')) }; }],
    ['GET', /^\/episodes\/([^/]+)\/media\/([^/]+)\/file$/, (req, res, m) => MD.serveMedia(req, res, needId(m[1]), decodeURIComponent(m[2]))],
    ['GET', /^\/episodes\/([^/]+)\/media\/([^/]+)\/thumb$/, (req, res, m) => MD.serveThumb(res, needId(m[1]), decodeURIComponent(m[2]))],
    ['PATCH', /^\/episodes\/([^/]+)\/media\/([^/]+)$/, async (req, res, m) => MD.updateMedia(needId(m[1]), decodeURIComponent(m[2]), await readJson(req, 64 * 1024))],
    ['DELETE', /^\/episodes\/([^/]+)\/media\/([^/]+)$/, (req, res, m) => MD.trashMedia(needId(m[1]), decodeURIComponent(m[2]))],
    ['GET', /^\/jobs\/([0-9a-f-]{36})$/, async (req, res, m, url) => {
      const peer = url.searchParams.get('peer');
      if (peer && PEERS.includes(peer)) return callPeer(peer, 'GET', '/jobs/' + m[1]);
      if (peer) throw new ServiceError('INVALID_PEER', '未知服务：' + peer, 400);
      return jobs.get(m[1]);
    }],
    // 这一集最近的任务（含服务重启前被中断的），供页面显示“上次中断，重新开始”
    ['GET', '/jobs', (req, res, m, url) => {
      const ep = url.searchParams.get('episode');
      const limit = Math.min(50, Number(url.searchParams.get('limit')) || 10);
      return { jobs: jobs.recent((j) => !ep || j.input?.id === ep, limit).map((j) => ({ ...j, log: j.log.slice(-5) })) };
    }],
    ['POST', /^\/jobs\/([0-9a-f-]{36})\/retry$/, async (req, res, m) => ({ __status: 202, ...await retryJob(jobs.raw(m[1])) })],
    ['POST', /^\/jobs\/([0-9a-f-]{36})\/dismiss$/, (req, res, m) => jobs.dismiss(m[1])],
    ['POST', /^\/jobs\/([0-9a-f-]{36})\/cancel$/, (req, res, m, url) => {
      const peer = url.searchParams.get('peer');
      if (peer && PEERS.includes(peer)) return callPeer(peer, 'POST', '/jobs/' + m[1] + '/cancel');
      return jobs.cancel(m[1]);
    }],
    // ---------- 分镜（剪辑页） ----------
    ['GET', /^\/storyboards\/([^/]+)$/, (req, res, m) => SB.getStoryboard(needId(m[1]))],
    ['POST', /^\/storyboards\/([^/]+)\/reset$/, (req, res, m) => { const id = needId(m[1]); if (sbBusy(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染', 409); return SB.resetStoryboard(id); }],
    ['PUT', /^\/storyboards\/([^/]+)\/brief$/, async (req, res, m) => SB.saveBrief(needId(m[1]), await readJson(req))],
    ['POST', /^\/storyboards\/([^/]+)\/cast\/apply$/, (req, res, m) => SB.applyCast(needId(m[1]))],
    ['PUT', /^\/storyboards\/([^/]+)\/shots$/, async (req, res, m) => SB.saveShots(needId(m[1]), (await readJson(req, 1 << 20)).shots)],
    ['PUT', /^\/storyboards\/([^/]+)\/shots\/([^/]+)$/, async (req, res, m) => SB.saveShot(needId(m[1]), SB.needShotId(m[2]), await readJson(req, 1 << 20))],
    ['GET', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/code$/, (req, res, m) => SB.shotCode(needId(m[1]), SB.needShotId(m[2]))],
    ['POST', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/render$/, async (req, res, m) => {
      const id = needId(m[1]), shot = SB.needShotId(m[2]);
      const level = SB.needLevel((await readJson(req)).level);
      return startSb(id, { shot, level }, (ctx) => SB.renderShotJob(id, shot, level, ctx));
    }],
    // 镜头编辑（2026-12-09）：拆分、合并、移动、加/删台词
    // 增加、删除镜头，改镜头数（2026-12-21，TASK-20261221-001）
    ['POST', /^\/storyboards\/([^/]+)\/shots$/, async (req, res, m) => SB.addShots(needId(m[1]), await readJson(req))],
    ['POST', /^\/storyboards\/([^/]+)\/shots\/delete$/, async (req, res, m) => { const id = needId(m[1]); const r = await SB.deleteShots(id, (await readJson(req)).shots); logger.info('删除镜头', { id, ...r.deleted }); return r; }],
    ['PUT', /^\/storyboards\/([^/]+)\/shot-count$/, async (req, res, m) => { const id = needId(m[1]); const r = await SB.setShotCount(id, await readJson(req)); logger.info('改镜头数', { id, shots: r.shots.length, ...(r.deleted ? { deleted: r.deleted.shots, trash: r.deleted.trash } : {}) }); return r; }],
    ['POST', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/split$/, async (req, res, m) => SB.splitShot(needId(m[1]), SB.needShotId(m[2]), String((await readJson(req)).at || ''))],
    ['POST', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/merge$/, (req, res, m) => SB.mergeShot(needId(m[1]), SB.needShotId(m[2]))],
    ['POST', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/move$/, async (req, res, m) => SB.moveShot(needId(m[1]), SB.needShotId(m[2]), Number((await readJson(req)).dir) < 0 ? -1 : 1)],
    ['POST', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/lines$/, async (req, res, m) => SB.addLine(needId(m[1]), SB.needShotId(m[2]), await readJson(req))],
    ['DELETE', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/lines\/([^/]+)$/, (req, res, m) => SB.deleteLine(needId(m[1]), SB.needShotId(m[2]), decodeURIComponent(m[3]))],
    // 画幅（横屏/竖屏）与字幕设置（2026-12-10）
    ['POST', /^\/storyboards\/([^/]+)\/recheck$/, (req, res, m) => { const id = needId(m[1]); return startSb(id, { recheck: true }, (ctx) => SB.recheckJob(id, ctx)); }],
    ['PUT', /^\/storyboards\/([^/]+)\/format$/, async (req, res, m) => SB.setFormat(needId(m[1]), String((await readJson(req)).format || ''))],
    ['PUT', /^\/storyboards\/([^/]+)\/subtitles$/, async (req, res, m) => SB.setSubtitles(needId(m[1]), await readJson(req))],
    ['POST', /^\/storyboards\/([^/]+)\/code-sync\/dismiss$/, (req, res, m) => SB.dismissCodeSync(needId(m[1]))],
    // 审阅批注
    ['POST', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/notes$/, async (req, res, m) => SB.addNote(needId(m[1]), SB.needShotId(m[2]), await readJson(req, 5 * 1024 * 1024))],
    ['PATCH', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/notes\/([0-9a-f]{8})$/, async (req, res, m) => SB.patchNote(needId(m[1]), SB.needShotId(m[2]), m[3], await readJson(req))],
    ['DELETE', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/notes\/([0-9a-f]{8})$/, (req, res, m) => SB.deleteNote(needId(m[1]), SB.needShotId(m[2]), m[3])],
    // 配音设置：一句的语速/情绪/音色/说话角色；全集和各角色音色；只重配几句（会扣费）；用自己的录音
    ['PUT', /^\/storyboards\/([^/]+)\/lines\/([^/]+)\/voice$/, async (req, res, m) => SB.setLineVoice(needId(m[1]), decodeURIComponent(m[2]), await readJson(req))],
    ['PUT', /^\/storyboards\/([^/]+)\/voice$/, async (req, res, m) => SB.setEpisodeVoice(needId(m[1]), await readJson(req))],
    // 一键切换音色（2026-12-17，TASK-20261217-003）：整集或指定句子，只改设置不配音
    ['POST', /^\/storyboards\/([^/]+)\/voice\/apply$/, async (req, res, m) => SB.applyVoice(needId(m[1]), await readJson(req))],
    // 重配方案与带逐句进度的重配（2026-12-17，TASK-20261217-004）：先给方案（只读），确认后按方案配音；旧的 {lines} 写法仍是“只重配这几句”
    ['POST', /^\/storyboards\/([^/]+)\/revoice\/plan$/, async (req, res, m) => SB.revoicePlan(needId(m[1]), await readJson(req))],
    ['POST', /^\/storyboards\/([^/]+)\/revoice$/, async (req, res, m) => {
      const id = needId(m[1]);
      const b = await readJson(req);
      const plan = await SB.revoicePlan(id, b);
      if (plan.paid.lines && !plan.paid.configured) throw new ServiceError('TTS_NOT_CONFIGURED', '有 ' + plan.paid.lines + ' 句要用 MiniMax 配音，但还没配置 API Key：请先在配音设置里填写，或改用克隆音色', 409);
      if (plan.clone.lines && plan.engine?.installed === false) throw new ServiceError('ENGINE_NOT_INSTALLED', '声音克隆引擎还没安装好：请在“素材库 → 音色素材”里点“安装引擎”', 409);
      const busy = jobs.running('storyboard').find((j) => j.input.id === id) || jobs.running('pipeline').find((j) => j.input.id === id);
      if (busy || sbBusy(id)) throw new ServiceError('EPISODE_BUSY', '这一集正在渲染或出片，请等待或先取消', 409, busy ? { jobId: busy.id } : undefined);
      if (plan.voice_id) await SB.applyVoice(id, { voice_id: plan.voice_id, ...(plan.scope === 'lines' ? { lines: b.lines } : {}) });
      return startSb(id, { revoice: plan.items.map((x) => x.id), voice_id: plan.voice_id, force: plan.force, clone: plan.clone.lines, paid: plan.paid.lines }, (ctx) => SB.revoiceJob(id, plan, ctx));
    }],
    ['POST', /^\/storyboards\/([^/]+)\/lines\/([^/]+)\/recording$/, async (req, res, m, url) => {
      const id = needId(m[1]);
      if (sbBusy(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再换录音', 409);
      const q = new URLSearchParams({ episodeDir: rel(episodeDir(id)), line: decodeURIComponent(m[2]), name: url.searchParams.get('name') || '' });
      return forwardRaw(req, res, 'video-voice', '/recording?' + q).then(() => undefined);
    }],
    ['DELETE', /^\/storyboards\/([^/]+)\/lines\/([^/]+)\/recording$/, async (req, res, m) => {
      const id = needId(m[1]);
      const q = new URLSearchParams({ episodeDir: rel(episodeDir(id)), line: decodeURIComponent(m[2]) });
      return callPeer('video-voice', 'DELETE', '/recording?' + q);
    }],
    ['POST', /^\/storyboards\/([^/]+)\/shots\/([^/]+)\/approve$/, async (req, res, m) => SB.approve(needId(m[1]), SB.needShotId(m[2]), SB.needLevel((await readJson(req)).level))],
    ['POST', /^\/storyboards\/([^/]+)\/render$/, async (req, res, m) => {
      const id = needId(m[1]);
      const level = SB.needLevel((await readJson(req)).level);
      return startSb(id, { level }, (ctx) => SB.renderLevelJob(id, level, ctx));
    }],
    ['POST', /^\/storyboards\/([^/]+)\/approve$/, async (req, res, m) => SB.approve(needId(m[1]), null, SB.needLevel((await readJson(req)).level))],
    ['POST', /^\/storyboards\/([^/]+)\/remix$/, async (req, res, m) => {
      const id = needId(m[1]);
      return startSb(id, { remix: true }, (ctx) => SB.remixJob(id, ctx));
    }],
    // 整集配乐页：曲目、铺底试听、提示词；换曲目后由调用方再发 remix
    // 全局配乐库（所有分集共用）：列表、导入（请求体是音频文件本身，?name=原文件名）、文件下载
    // usedBy（2026-12-17）：用到这首曲子的分集，素材库“音乐”页用
    ['GET', '/music/library', () => ({ library: 'music', tracks: MU.listLibrary(null, true) })],
    ['DELETE', /^\/music\/library\/([^/]+)$/, (req, res, m) => MU.trashTrack(decodeURIComponent(m[1]))],
    ['POST', '/music/library', async (req) => ({ __status: 201, ...await MU.uploadTrack(req, new URL(req.url, 'http://x').searchParams.get('name')) })],
    ['GET', /^\/music\/files\/([^/]+)$/, (req, res, m) => { serveFile(req, res, MU.libraryFile(decodeURIComponent(m[1]))); }],
    ['GET', /^\/storyboards\/([^/]+)\/music\/peaks$/, (req, res, m) => MU.peaks(needId(m[1]), new URL(req.url, 'http://x').searchParams.get('file'))],
    ['GET', /^\/storyboards\/([^/]+)\/music$/, (req, res, m) => MU.getMusic(needId(m[1]))],
    ['PUT', /^\/storyboards\/([^/]+)\/music$/, async (req, res, m) => {
      const id = needId(m[1]);
      if (sbBusy(id)) throw new ServiceError('EPISODE_BUSY', '这一集正在渲染或出片，稍后再换配乐', 409);
      return MU.setTrack(id, await readJson(req));
    }],
    ['POST', /^\/storyboards\/([^/]+)\/music\/generate$/, async (req, res, m) => {
      const id = needId(m[1]);
      const b = await readJson(req, 16 * 1024);
      const input = MU.checkPrompt(b);
      const busy = jobs.running('music').find((j) => j.input.id === id);
      if (busy) throw new ServiceError('MUSIC_BUSY', '这一集正在生成配乐', 409, { jobId: busy.id });
      return jobs.start('music', { id, model: input.model }, (ctx) => MU.generateJob(id, { ...input, use: !!b.use }, ctx));
    }],
    ['POST', /^\/storyboards\/([^/]+)\/compose$/, async (req, res, m) => {
      const id = needId(m[1]);
      await SB.checkCompose(id);
      return startSb(id, { compose: true }, (ctx) => SB.composeJob(id, ctx));
    }],
    ['GET', /^\/asset-impact\/([^/]+)$/, (req, res, m) => SB.assetImpact(decodeURIComponent(m[1]))],
    ['POST', /^\/asset-impact\/([^/]+)\/mark$/, (req, res, m) => SB.markAssetChanged(decodeURIComponent(m[1]))],
    // 重做旧视频（2026-12-11）：AI 改完素材后调用；GET 给素材库页看最近一次重做的进度和结果
    ['POST', /^\/asset-impact\/([^/]+)\/redo$/, (req, res, m) => ({ __status: 202, ...startAssetRedo(SB.needAssetName(decodeURIComponent(m[1]))) })],
    ['GET', /^\/asset-impact\/([^/]+)\/redo$/, (req, res, m) => {
      const name = SB.needAssetName(decodeURIComponent(m[1]));
      const assetsOf = (j) => [...String(j.input?.asset || '').split(','), ...(j.input?.also || [])];
      const run = jobs.running('asset-redo')[0];
      const last = jobs.recent((j) => j.kind === 'asset-redo' && !j.dismissed && assetsOf(j).includes(name), 1)[0] || null;
      return { asset: name, job: last, running: run ? { id: run.id, asset: assetsOf(run).join(','), progress: run.progress } : null };
    }],
    // ---------- 风格库 / 素材库：转发给 video-library ----------
    ['GET', /^\/library\/(.*)$/, (req, res, m, url) => forwardRaw(req, res, 'video-library', '/' + m[1] + url.search).then(() => undefined)],
    ['POST', /^\/library\/(.*)$/, (req, res, m, url) => forwardRaw(req, res, 'video-library', '/' + m[1] + url.search).then(() => undefined)],
    ['PUT', /^\/library\/(.*)$/, (req, res, m, url) => forwardRaw(req, res, 'video-library', '/' + m[1] + url.search).then(() => undefined)],
    ['DELETE', /^\/library\/(.*)$/, (req, res, m, url) => forwardRaw(req, res, 'video-library', '/' + m[1] + url.search).then(() => undefined)],
    // 声音克隆（2026-12-16，TASK-20261216-001）：/voice-clone/* 原样转发给 voice-clone（含参考音上传、试听音频）
    ['GET', /^\/voice-clone\/(.*)$/, (req, res, m, url) => forwardRaw(req, res, 'voice-clone', '/' + m[1] + url.search).then(() => undefined)],
    ['POST', /^\/voice-clone\/(.*)$/, (req, res, m, url) => forwardRaw(req, res, 'voice-clone', '/' + m[1] + url.search).then(() => undefined)],
    ['PATCH', /^\/voice-clone\/(.*)$/, (req, res, m, url) => forwardRaw(req, res, 'voice-clone', '/' + m[1] + url.search).then(() => undefined)],
    ['DELETE', /^\/voice-clone\/(.*)$/, (req, res, m, url) => forwardRaw(req, res, 'voice-clone', '/' + m[1] + url.search).then(() => undefined)],
    // 一致性校验（渲染服务执行）
    ['POST', '/check', async (req) => ({ ...(await callPeer('video-render', 'POST', '/jobs/check', await readJson(req))), peer: 'video-render' })],
    // 配音服务配置：只转发，不经手密钥以外的内容；密钥由 video-voice 写入 local-secrets/
    // 默认音色（2026-12-17）：新建分集用的旁白音色；{voice:null} 恢复内置
    ['GET', '/voice/default', () => getVoiceDefault()],
    ['PUT', '/voice/default', async (req) => setVoiceDefault(await readJson(req, 16 * 1024))],
    ['GET', '/voice/config', () => callPeer('video-voice', 'GET', '/config')],
    ['PUT', '/voice/config', async (req) => callPeer('video-voice', 'PUT', '/config', await readJson(req, 16 * 1024))],
    ['DELETE', '/voice/config', () => callPeer('video-voice', 'DELETE', '/config')],
    // 配音用量（本月与最近记录）；某一集还要配音几句、多少字（不调用付费接口）
    ['GET', '/voice/usage', () => callPeer('video-voice', 'GET', '/usage')],
    ['GET', /^\/episodes\/([^/]+)\/voice-plan$/, (req, res, m) => callPeer('video-voice', 'POST', '/plan', { episodeDir: rel(episodeDir(needId(m[1]))) })]
  ]
});
