// 出片流水线：配音 → 时间线 → 渲染 → 合成 → 校验。每步调用对应服务的异步任务接口并轮询进度。
// 每一步的产物都落在分集目录里，所以中断后重跑会跳过已完成部分（渲染按分段续渲）。
import path from 'node:path';
import fs from 'node:fs';
import { callPeer, ServiceError } from '../../../contracts/video-service.mjs';
import { FORMATS, LAYOUT, silentLine } from '../../../contracts/video-episode.mjs';
import { DEFAULT_STYLE_ID } from '../../../contracts/video-style.mjs';
import { buildTimeline } from './timeline.mjs';
import { episodeDir, readScript, readJson, writeJson, rel, writeComposeSource } from './episodes.mjs';

export const STEPS = ['voice', 'timeline', 'render', 'compose', 'verify'];
const LABEL = { voice: '配音', timeline: '时间线', render: '渲染', compose: '合成', verify: '成片校验' };
const sleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('已取消'), { code: 'CANCELLED' })); }, { once: true });
});

/** 启动对方服务的异步任务并等它结束，把进度转给本任务 */
export async function peerJob(service, route, body, ctx, label, { pollMs = 1500 } = {}) {
  let job = await callPeer(service, 'POST', route, body);
  ctx.log(label + '：已提交给 ' + service);
  // 对方只返回最近 40 行日志：记住上次看到的最后一行，只转发其后的新行
  let last = null;
  const forward = () => {
    const at = last ? job.log.lastIndexOf(last) : -1;
    for (const line of job.log.slice(at + 1)) ctx.log('  ' + line);
    if (job.log.length) last = job.log[job.log.length - 1];
  };
  try {
    while (job.state === 'running') {
      await sleep(pollMs, ctx.signal);
      job = await callPeer(service, 'GET', '/jobs/' + job.id);
      ctx.progress({ step: label, ...(job.progress || {}) });
      forward();
    }
    forward();
  } catch (error) {
    if (error.code === 'CANCELLED') await callPeer(service, 'POST', '/jobs/' + job.id + '/cancel').catch(() => {});
    throw error;
  }
  if (job.state !== 'done') throw new ServiceError(job.error?.code || 'STEP_FAILED', label + '失败（' + service + '）：' + (job.error?.message || job.state), 502);
  return job.result;
}

/** 取分集使用的风格（风格库解析好的完整取值）；默认风格在风格库不可用时退回渲染服务内置默认值 */
export async function styleFor(id) {
  const name = readScript(id).style || DEFAULT_STYLE_ID;
  try { return { styleName: name, style: (await callPeer('video-library', 'GET', '/styles/' + name + '/resolved')).style }; }
  catch (error) {
    if (name === DEFAULT_STYLE_ID && ['PEER_UNAVAILABLE', 'PEER_UNREACHABLE'].includes(error.code)) return { styleName: name, style: null };
    throw error;
  }
}

export function makeTimeline(id) {
  const dir = episodeDir(id);
  const script = readScript(id);
  const manifest = readJson(path.join(dir, LAYOUT.manifest), {});
  const tl = buildTimeline(script, manifest);
  writeJson(path.join(dir, LAYOUT.timeline), tl);
  return tl;
}

/**
 * 静帧用的草稿时间线（2026-12-17，TASK-20261217-004）：静帧只是画面草稿，不配音、不画字幕。
 * 已配音且文本没变的句子用实测时长，其余按字数估算；字幕为空。写到 episodes/<id>/timeline-stills.json。
 */
export const STILLS_TIMELINE = 'timeline-stills.json';
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/g;
/** 估算一句的朗读秒数：中文每秒约 4.5 字，英文每秒约 2.6 词，标点各停 0.15 秒，再除以语速 */
export function estimateDur(text, speed = 1) {
  const s = String(text || '');
  const cjk = (s.match(CJK) || []).length;
  const words = (s.replace(CJK, ' ').match(/[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*/g) || []).length;
  const pauses = (s.match(/[，。？！；：、,.?!;:]/g) || []).length;
  const sec = cjk / 4.5 + words / 2.6 + pauses * 0.15;
  return Math.round(Math.max(0.8, sec / (speed > 0 ? speed : 1)) * 1000) / 1000;
}
export function makeStillsTimeline(id) {
  const dir = episodeDir(id);
  const script = readScript(id);
  const manifest = readJson(path.join(dir, LAYOUT.manifest), {});
  const voice = script.voice || {};
  const draft = {};
  const estimated = [];
  for (const seg of script.segments) for (const l of seg.lines) {
    if (silentLine(l)) continue;
    const m = manifest[l.id];
    if (m && m.file && m.dur > 0 && (m.provider === 'recording' || m.tts === l.tts) && fs.existsSync(path.join(dir, m.file))) { draft[l.id] = m; continue; }
    const sp = (l.speaker && script.voices?.[l.speaker]) || {};
    draft[l.id] = { tts: l.tts, dur: estimateDur(l.tts, l.speed ?? sp.speed ?? voice.speed ?? 1), file: null };
    estimated.push(l.id);
  }
  const tl = { ...buildTimeline(script, draft), subtitles: [], draft: true, estimated };
  writeJson(path.join(dir, STILLS_TIMELINE), tl);
  return tl;
}

export async function runPipeline(id, { steps, format, segmentSeconds }, ctx) {
  if (!FORMATS[format]) throw new ServiceError('INVALID_FORMAT', '未知画幅：' + format, 400);
  const todo = STEPS.filter((s) => steps.includes(s));
  if (!todo.length) throw new ServiceError('INVALID_STEPS', 'steps 至少包含一个：' + STEPS.join(', '), 400);
  const dir = episodeDir(id);
  const results = {};
  for (const step of todo) {
    ctx.progress({ step: LABEL[step] });
    ctx.log('▶ ' + LABEL[step]);
    if (step === 'voice') {
      results.voice = await peerJob('video-voice', '/jobs/synthesize', { episodeDir: rel(dir) }, ctx, LABEL.voice);
    } else if (step === 'timeline') {
      const tl = makeTimeline(id);
      results.timeline = { duration: tl.duration, frames: tl.frames, subtitles: tl.subtitles.length };
      ctx.log('  时长 ' + tl.duration + ' 秒，' + tl.frames + ' 帧，字幕 ' + tl.subtitles.length + ' 条');
    } else if (step === 'render') {
      if (!fs.existsSync(path.join(dir, LAYOUT.timeline))) throw new ServiceError('TIMELINE_MISSING', '请先生成时间线', 409);
      const st = await styleFor(id);
      ctx.log('  风格：' + st.styleName);
      results.render = await peerJob('video-render', '/jobs/render', { episode: id, timelineFile: rel(path.join(dir, LAYOUT.timeline)), outDir: rel(path.join(dir, LAYOUT.render, format)), format, segmentSeconds, ...st }, ctx, LABEL.render);
    } else if (step === 'compose') {
      results.compose = await peerJob('video-compose', '/jobs/compose', { episodeDir: rel(dir), episode: id, format }, ctx, LABEL.compose);
      writeComposeSource(id, format, 'pipeline');
    } else if (step === 'verify') {
      const sp = (await styleFor(id).catch(() => null))?.style?.subtitle?.primary || null;
      results.verify = await peerJob('video-compose', '/jobs/verify', { episodeDir: rel(dir), episode: id, format, subtitlePrimary: sp }, ctx, LABEL.verify);
      ctx.log('  校验 ' + results.verify.passed + '/' + results.verify.total + (results.verify.ok ? ' 全部通过' : ' 有未通过项'));
    }
    ctx.log('✔ ' + LABEL[step]);
  }
  return results;
}
