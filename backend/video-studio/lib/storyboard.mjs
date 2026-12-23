// 分镜：episodes/<id>/storyboard.json 保存镜头划分、画面说明、素材和各级渲染状态；台词仍以 script.json 为准。
// 镜头时间来自时间线（配音实测时长）。镜头画面来自场景代码在该时间段里的帧：拆成镜头文件的分集，每个镜头有自己的文件 scene/episodes/<集>/shots/<镜头>.js。
// 每一级结果带指纹（场景代码、风格、镜头时间段、台词、镜头修订号），任一项变化就标为需重做。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { callPeer, ServiceError } from '../../../contracts/video-service.mjs';
import { FPS, LAYOUT, EPISODE_ID, SHOT_COUNT_MAX, SHOT_TRASH_DIR, ACTOR_MAX, INTRO_SECONDS, MINUTES_MAX, introSeconds, isActorName, segmentsOf, subtitleKey, subtitleSettings, validateSubtitles, placeholderText, isPlaceholder, silentLine } from '../../../contracts/video-episode.mjs';
import { DATA_ROOT, EPISODES_ROOT, episodeDir, needShotCount, readScript, saveScript, status, readJson, writeJson, rel, writeComposeSource } from './episodes.mjs';
import { makeTimeline, makeStillsTimeline, STILLS_TIMELINE, styleFor, peerJob } from './pipeline.mjs';
import { bgmKey, readPlan, estimatePlan } from '../../../contracts/video-bgm.mjs';
import { DEFAULT_STYLE_ID } from '../../../contracts/video-style.mjs';
import { isMediaName, mediaRefs } from './media.mjs';

export const LEVELS = ['stills', 'preview', 'final'];
const FILE = 'storyboard.json';
const BOARD_VERSION = 3;   // 2：镜头名称不带段落名，没起名的存空字符串；3：去掉自动填的画面说明（2026-12-21）
const SHOT_ID = /^[a-z][a-z0-9-]{0,39}$/;
const ASSET_NAME = /^[a-z][a-z0-9_]{0,30}$/;
const now = () => new Date().toISOString();
const hash = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const todo = () => ({ stills: { state: 'todo' }, preview: { state: 'todo' }, final: { state: 'todo' } });
const fileOf = (id) => path.join(episodeDir(id), FILE);
const shotDir = (id, shot) => path.join(episodeDir(id), 'shots', shot);
// 画幅（2026-12-10）：分镜一次按一种画幅工作（board.format，默认横屏）。横屏结果在 shots/<镜头>/，竖屏在 shots/<镜头>/portrait/。
// 切换画幅时把当前画幅的各级状态和成片存进 board.alt[画幅]，换出另一种画幅的；镜头划分、台词、批注两种画幅共用。
export const BOARD_FORMATS = ['landscape', 'portrait'];
const fmtOf = (board) => BOARD_FORMATS.includes(board?.format) ? board.format : 'landscape';
const outDirOf = (id, shot, fmt) => fmt === 'portrait' ? path.join(shotDir(id, shot), 'portrait') : shotDir(id, shot);
const outRel = (shot, fmt) => 'shots/' + shot + (fmt === 'portrait' ? '/portrait' : '') + '/';
const fileUrl = (id, p, mtime) => '/api/video/episodes/' + encodeURIComponent(id) + '/files/' + p.split('/').map(encodeURIComponent).join('/') + (mtime ? '?v=' + Math.round(mtime) : '');

export const needShotId = (s) => { if (!SHOT_ID.test(s || '')) throw new ServiceError('INVALID_SHOT_ID', '镜头 id 只能是小写字母开头的字母、数字、-（≤40）', 400); return s; };
export const needLevel = (l) => { if (!LEVELS.includes(l)) throw new ServiceError('INVALID_LEVEL', 'level 只能是 ' + LEVELS.join(' / '), 400); return l; };

/** 每段按 2–3 句一组（避免最后剩 1 句） */
function chunk(xs) {
  const out = []; let i = 0;
  while (i < xs.length) { const left = xs.length - i; const n = left === 4 ? 2 : Math.min(3, left); out.push(xs.slice(i, i + n)); i += n; }
  return out;
}

/** 以前新镜头自动填的画面说明。现在新镜头不预填画面、机位和角色（2026-12-21，TASK-20261221-004），留着它只为认出旧的空白镜头 */
const OLD_VISUAL = '机器人和孩子在教室里；配合台词做动作，关键词用字卡强调。';

async function libraryAssets() {
  try { return (await callPeer('video-library', 'GET', '/assets', null, 45000)).assets || []; } catch { return []; }
}

/** 镜头名称：没起名的用第一句台词的开头；还是占位句时叫“新镜头”（2026-12-21） */
function shotTitle(s, lines, lang) {
  if (s.title) return s.title;
  const l = lines[s.lineIds[0]], en = lang === 'en';
  if (!l || isPlaceholder(l.tts)) return en ? 'New shot' : '新镜头';
  return [...String(l.sub || l.tts)].slice(0, en ? 32 : 14).join('').trim() || s.id;
}
/** 要存的名称：和现在显示的一样就保持原值，没起过名的以后仍跟着台词变 */
function keepTitle(input, old, lines, lang) {
  const t = String(input ?? '').trim().slice(0, 60);
  return !t || t === shotTitle(old, lines, lang) ? old.title : t;
}
/** 以前自动起的名称带段落名（“问题 1：今天……”），现在不分段，去掉前半截 */
function bareTitle(title, seg) {
  for (const label of [seg?.label, seg?.labelEn]) {
    const m = label && title.startsWith(label + ' ') ? /^ \d+(?: ·\d+)*(?:[：:]\s*([\s\S]*))?$/.exec(title.slice(label.length)) : null;
    if (m) return (m[1] || '').trim();
  }
  return title;
}
/** 这个镜头两种画幅、三级都没出过结果 */
const noResult = (board, s) => [s.levels, ...Object.values(board.alt || {}).map((a) => a?.levels?.[s.id])].every((lv) => LEVELS.every((l) => (lv?.[l]?.state || 'todo') === 'todo'));
/** 旧分镜文件升级（只做一次）：镜头名称去掉段落名；没出过结果的镜头去掉自动填的画面说明。改了返回 true */
function upgradeBoard(board, script) {
  const from = board.version || 1;
  if (from >= BOARD_VERSION) return false;
  if (from < 2) upgradeTitles(board, script);
  for (const s of board.shots) if (s.visual === OLD_VISUAL && noResult(board, s)) s.visual = '';
  board.version = BOARD_VERSION;
  return true;
}
function upgradeTitles(board, script) {
  const seg = Object.fromEntries(segmentsOf(script).map((s) => [s.id, s]));
  const by = linesById(script);
  for (const s of board.shots) {
    const old = s.title || '', t = bareTitle(old, seg[s.segment]), l = by[s.lineIds[0]];
    // 去掉前缀后只剩台词开头的，本来就是自动名称：存空，以后跟着台词变
    s.title = t !== old && l && String(l.sub ?? l.tts).startsWith(t) ? '' : t;
  }
}

/** 本集角色：用户在大纲里定的；没定过就是各镜头用到的角色 */
const episodeCast = (board) => board.brief?.cast || [...new Set(board.shots.flatMap((s) => s.cast || []))];
/** 所有分集里当过角色的素材（用来分清台词里提到的是角色还是道具） */
const knownActors = () => new Set(allBoardIds().flatMap((x) => { const b = readBoard(x); return b ? [...(b.brief?.cast || []), ...b.shots.flatMap((s) => s.cast || [])] : []; }));

/** 按脚本生成初始分镜：每 2–3 句一个镜头，台词里提到的素材库素材自动挂上。画面、机位不预填，角色用大纲里定的 */
async function generate(id, brief = null) {
  const script = readScript(id);
  const lib = await libraryAssets();
  const actors = knownActors(), main = cleanCast(brief?.cast);
  const shots = [];
  for (const seg of script.segments) {
    // 占位旁白一句就是一个镜头，写好的台词 2–3 句一组
    const groups = []; let run = [];
    const flush = () => { groups.push(...chunk(run)); run = []; };
    for (const l of seg.lines) { if (isPlaceholder(l.tts)) { flush(); groups.push([l]); } else run.push(l); }
    flush();
    groups.forEach((lines, gi) => {
      const text = lines.map((l) => l.tts).join('');
      const found = lib.filter((a) => a.label && text.includes(a.label));
      const assets = found.filter((a) => !actors.has(a.name) && !main.includes(a.name)).map((a) => ({ name: a.name, label: a.label, state: 'library' }));
      shots.push({
        id: seg.id + '-' + (gi + 1),
        title: '',
        segment: seg.id,
        lineIds: lines.map((l) => l.id),
        visual: '',
        camera: '',
        cast: [...new Set([...main, ...found.filter((a) => actors.has(a.name)).map((a) => a.name)])],
        assets,
        revision: 1,
        levels: todo()
      });
    });
  }
  return { version: BOARD_VERSION, episode: id, brief: { topic: script.title, audience: '', minutes: 0, notes: '', ...(brief || {}) }, revision: 1, shots, composed: null };
}

const readBoard = (id) => readJson(fileOf(id), null);
const writeBoard = (id, b) => { writeJson(fileOf(id), b); return b; };

/** 当前时间线（如果和脚本一致）；不一致时返回 null，镜头时间按上次时间线估计 */
function timelineOf(id) { return readJson(path.join(episodeDir(id), LAYOUT.timeline), null); }

/** 镜头时间段：第一个镜头从 0（含片头）开始，每段第一个镜头从段落开始，最后一个镜头到片尾；首尾相接 */
function ranges(board, tl) {
  const out = {};
  if (!tl) { for (const s of board.shots) out[s.id] = { f0: 0, f1: 0 }; return out; }
  const segStart = Object.fromEntries(tl.segments.map((s) => [s.id, s.start]));
  const starts = board.shots.map((s, i) => {
    if (i === 0) return 0;
    const prev = board.shots[i - 1];
    if (prev.segment !== s.segment && segStart[s.segment] != null) return segStart[s.segment];
    return tl.lines[s.lineIds[0]]?.start ?? null;
  });
  // 刚加的镜头还不在时间线里：先算作长度 0、排在下一个镜头开头，前后镜头的时间段不受影响（2026-12-21）
  const known = starts.map((x) => x != null);
  const frame = starts.map((x) => (x == null ? null : Math.round(x * FPS)));
  for (let i = frame.length - 1; i >= 0; i--) if (frame[i] == null) frame[i] = i + 1 < frame.length ? frame[i + 1] : tl.frames;
  board.shots.forEach((s, i) => {
    const last = i + 1 >= frame.length;
    out[s.id] = { f0: frame[i], f1: last ? tl.frames : frame[i + 1], unknown: !known[i] || (!last && !known[i + 1]) };
  });
  return out;
}

/** 指纹的各个组成部分（分开存，便于说明为什么需要重做） */
function basisOf(shot, level, ctx) {
  // 静帧是画面草稿（2026-12-17，TASK-20261217-004）：不配音、不画字幕，指纹不看配音、时间线和字幕
  // 片头设过系列名称、集数才进指纹（没设过的老结果不受影响）。系列名称只出现在片头，也就是第一个镜头；进度点每个镜头都有
  const s = ctx.script.series;
  const intro = s ? { intro: hash([s.total, ctx.script.episode, ...(ctx.order?.[0] === shot.id ? [s.name] : [])]) } : {};
  if (level === 'stills') return { level, format: ctx.format || 'landscape', scene: sceneOf(shot.id, ctx), style: ctx.style, revision: shot.revision, draft: true, ...intro };
  const r = ctx.ranges[shot.id];
  const lines = shot.lineIds.map((lid) => { const l = ctx.tl?.lines?.[lid]; return { id: lid, tts: ctx.lines[lid]?.tts, sub: ctx.lines[lid]?.sub, ...(ctx.lines[lid]?.sub2 ? { sub2: ctx.lines[lid].sub2 } : {}), start: l ? +(l.start - r.f0 / FPS).toFixed(3) : null, dur: l?.dur ?? null }; });
  const b = { level, format: ctx.format || 'landscape', scene: sceneOf(shot.id, ctx), style: ctx.style, range: [r.f0, r.f1], lines: hash(lines), revision: shot.revision, ...intro };
  // 字幕设置不是默认值时才进指纹（老结果不会因为加了字幕设置而过期）
  if (ctx.subs) b.subs = hash(ctx.subs);
  return b;
}
/**
 * 镜头的场景指纹。拆成镜头文件的分集：外壳与共用源码（base）+ 本镜头文件 + 前后相邻镜头文件
 * （镜头组在交界处前后各多显示 0.5 秒）。改一个镜头文件只让它和相邻镜头需要重做。
 * 单文件分集或没有对应镜头文件的镜头：整个场景源码的指纹。
 */
function sceneOf(shotId, ctx) {
  const ep = ctx.sceneShots;
  if (!ep || !ep.shots[shotId]) return ctx.scene;
  const i = ctx.order.indexOf(shotId);
  const near = [ctx.order[i - 1], shotId, ctx.order[i + 1]].map((x) => (x && ep.shots[x]) || '-');
  return 'shots:' + ep.base + ':' + near.join('.');
}
const REASON = { scene: 'code', style: 'style', intro: 'intro', range: 'timeline', lines: 'timeline', revision: 'edited', subs: 'subtitles' };
const STILL_KEYS = ['revision', 'style', 'intro', 'scene'];
function whyStale(old, cur) {
  if (!old) return null;
  for (const k of cur.level === 'stills' ? STILL_KEYS : ['revision', 'lines', 'range', 'style', 'intro', 'subs', 'scene']) if (JSON.stringify(old[k]) !== JSON.stringify(cur[k])) return REASON[k];
  return null;
}
/**
 * 内容、时间、字幕或风格改过又改回原样的结果可以恢复原状态（2026-12-21，自动保存后误改一下就存了，改回来不该白白重做）。
 * 只看这几种原因；上一级重做过（upstream）、渲染被打断的不恢复，代码变了的走“复查画面”。
 */
const BACK = ['edited', 'timeline', 'subtitles', 'style', 'intro'];
const backOk = (lv) => BACK.includes(lv.reason) && (lv.was === 'ready' || lv.was === 'approved') && lv.output && lv.basis;

async function context(id) {
  const script = readScript(id);
  const tl = timelineOf(id);
  const lines = Object.fromEntries(script.segments.flatMap((s) => s.lines).map((l) => [l.id, { tts: l.tts, sub: l.sub ?? l.tts, sub2: l.sub2 ?? '', speed: l.speed ?? null, emotion: l.emotion ?? null, voice_id: l.voice_id ?? null, speaker: l.speaker ?? null, ...(l.hold != null ? { hold: l.hold } : {}) }]));
  let scene = null, style = null, sceneShots = null, hasCode = null, series = null;
  try { const info = await callPeer('video-render', 'GET', '/info', null, 5000); scene = info.sceneHash || null; series = info.series || null; sceneShots = info.sceneHashes?.[id] || null; hasCode = Array.isArray(info.episodes) ? info.episodes.includes(id) : null; } catch { scene = null; }
  try { const st = await styleFor(id); style = st.styleName + ':' + hash(st.style); } catch { style = script.style || DEFAULT_STYLE_ID; }
  return { script, tl, lines, scene, sceneShots, hasCode, style, subs: subtitleKey(script), seriesDefault: series };
}

/**
 * 整集抽帧预览的指纹（2026-12-11，TASK-20261211-010）：时间线、风格、字幕设置、场景代码。
 * 场景代码：拆成镜头文件的分集取本集（外壳、共用源码、全部镜头文件），否则取全部场景源码；渲染服务不可达时为 null（不判过时）。
 */
export async function previewBasis(id) {
  const c = await context(id);
  return { timeline: c.tl ? hash(c.tl) : null, style: c.style, subs: c.subs ? hash(c.subs) : null, scene: c.scene ? (c.sceneShots ? 'shots:' + hash(c.sceneShots) : c.scene) : null };
}
/** 保存的预览为什么过时：timeline / style / subtitles / code；没变或无法判断返回 null */
export function previewStale(old, cur) {
  if (!old || !cur) return null;
  for (const [k, why] of [['timeline', 'timeline'], ['style', 'style'], ['subs', 'subtitles'], ['scene', 'code']]) {
    if (k === 'scene' && (!old.scene || !cur.scene)) continue;
    if (JSON.stringify(old[k] ?? null) !== JSON.stringify(cur[k] ?? null)) return why;
  }
  return null;
}

/** 有正在运行的分镜任务的分集（由 server 注入，用于把被打断的“渲染中”还原） */
let busyOf = () => false;
export function setBusyCheck(fn) { busyOf = fn; }

/** 读分镜并刷新派生内容：镜头时间、台词、过期状态。会把状态变化写回文件 */
export async function loadBoard(id, opt = {}) {
  if (!readBoard(id)) { const fresh = await generate(id); if (!readBoard(id)) writeBoard(id, fresh); }
  const ctx = opt.ctx || await context(id);
  // 所有等待结束后再读文件：从这里到调用方写回之间没有 await，渲染任务的并发写入不会被覆盖
  const board = readBoard(id);
  ctx.ranges = ranges(board, ctx.tl);
  ctx.order = board.shots.map((s) => s.id);
  ctx.format = fmtOf(board);
  let changed = upgradeBoard(board, ctx.script);
  const busy = busyOf(id);
  for (const s of board.shots) {
    for (const l of LEVELS) {
      const lv = s.levels[l];
      if (lv.state === 'rendering' && !busy) { s.levels[l] = { ...lv, state: lv.output ? 'stale' : 'todo', reason: 'interrupted' }; changed = true; continue; }
      if (lv.state === 'stale' && ctx.scene && backOk(lv)) {
        const why = whyStale(lv.basis, basisOf(s, l, ctx));
        if (!why) { const { reason, was, ...rest } = lv; s.levels[l] = { ...rest, state: was }; changed = true; }
        // 内容改回来了，但还有别的变化（如画面代码）：说明换成真正的原因
        else if (lv.reason === 'edited' && why !== 'edited') { s.levels[l] = { ...lv, reason: why }; changed = true; }
        continue;
      }
      if ((lv.state === 'ready' || lv.state === 'approved') && lv.basis && ctx.scene) {
        const why = whyStale(lv.basis, basisOf(s, l, ctx));
        // was：过期前的状态，“复查画面”确认画面没变时用来恢复
        if (why) { s.levels[l] = { ...lv, state: 'stale', reason: why, was: lv.state }; changed = true; }
      }
    }
  }
  if (board.composed?.state === 'rendering' && !busy) { board.composed = { ...board.composed, state: 'stale', reason: 'interrupted' }; changed = true; }
  if (board.composed && board.composed.state !== 'stale' && board.composed.state !== 'rendering' && board.shots.some((s) => s.levels.final.state !== 'approved' || s.levels.final.at > board.composed.at)) {
    board.composed = { ...board.composed, state: 'stale', reason: 'upstream', was: board.composed.state }; changed = true;
  }
  // 成片用的正式版都恢复了（改过又改回来），成片也恢复；增删、移动过镜头的没有 was，不会走到这里
  if (board.composed?.state === 'stale' && board.composed.reason === 'upstream' && board.composed.was === 'ready' && ctx.scene && board.shots.every((s) => s.levels.final.state === 'approved' && !(s.levels.final.at > board.composed.at))) {
    const { reason, was, ...rest } = board.composed;
    board.composed = { ...rest, state: 'ready' }; changed = true;
  }
  // 镜头划分改过之后，AI 改了画面代码（场景指纹变了）就不再提示“画面代码要跟上”
  if (board.codeSync && ctx.scene && ctx.scene !== board.codeSync.scene) { delete board.codeSync; changed = true; }
  if (changed) writeBoard(id, board);
  return { board, ctx };
}

/** 这一集的配乐：当前指纹和摆放（铺底还没按当前配乐生成时用估算摆放） */
function musicOf(id, ctx) {
  const dir = episodeDir(id);
  let key = null;
  try { key = bgmKey(dir, ctx.tl); } catch { key = null; }
  if (!key) return { key: null, plan: null };
  const p = readPlan(dir);
  return { key, plan: p?.key === key ? p : estimatePlan(dir, ctx.tl?.duration ?? null) };
}
/** 配乐铺底：请 video-compose 生成或沿用整集铺底，返回 { file（分集目录内相对路径）| null, plan } */
async function ensureBed(id, ctx) {
  const res = await callPeer('video-compose', 'POST', '/bed', { episodeDir: rel(episodeDir(id)) }, 180000);
  for (const m of res.log || []) ctx.log(m);
  return res;
}

/** 给页面和 MCP 的完整视图：合并台词、时间、输出地址 */
export function view(id, board, ctx) {
  const st = status(id);
  const manifest = readJson(path.join(episodeDir(id), LAYOUT.manifest), {});
  const music = musicOf(id, ctx);
  let outdated = 0;
  const files = board.shots.some((s) => s.assets.some(isMedia)) ? mediaRefs(id) : new Map();
  return {
    episode: id,
    title: ctx.script.title,
    brief: { ...board.brief, cast: episodeCast(board) },
    intro: introOf(ctx.script, ctx.seriesDefault),
    style: ctx.script.style || DEFAULT_STYLE_ID,
    revision: board.revision,
    format: ctx.format,
    formats: Object.fromEntries(BOARD_FORMATS.map((f) => {
      const levelsOf = (s) => f === ctx.format ? s.levels : board.alt?.[f]?.levels?.[s.id] || todo();
      // 另一种画幅的结果只在切过去时才逐个判断过期；这里先按当前指纹核对，免得镜头改过之后仍显示“全部通过”
      const fresh = (s, l) => { const lv = levelsOf(s)[l]; return f === ctx.format || !lv.basis || !ctx.scene || !whyStale(lv.basis, basisOf(s, l, { ...ctx, format: f })); };
      const approved = board.shots.filter((s) => levelsOf(s).final.state === 'approved' && fresh(s, 'final')).length;
      const comp = f === ctx.format ? board.composed : board.alt?.[f]?.composed || null;
      const compState = comp ? (f !== ctx.format && comp.state === 'ready' && approved < board.shots.length ? 'stale' : comp.state) : null;
      return [f, { approved, stills: board.shots.filter((s) => levelsOf(s).stills.state !== 'todo').length, composed: compState }];
    })),
    subtitles: subtitleSettings(ctx.script),
    timelineStale: !!st.timeline?.stale || !ctx.tl,
    shots: board.shots.map((s) => {
      const r = ctx.ranges[s.id];
      const own = s.assets.filter(isMedia);
      return {
        id: s.id, title: shotTitle(s, ctx.lines, ctx.script.lang), visual: s.visual, camera: s.camera, cast: s.cast, assets: s.assets, revision: s.revision,
        // 挂着的外部素材：名称、备注、文件在哪（只读，按 assets 里的文件名对上）
        ...(own.length ? { media: own.map((a) => files.get(a.name) || { name: a.name, missing: true }) } : {}),
        notes: (s.notes || []).map((n) => ({ ...n, image: n.image ? fileUrl(id, n.image) : null, imageFile: n.image || null })),
        hasCode: !ctx.sceneShots || !!ctx.sceneShots.shots?.[s.id],
        blank: isBlankShot(board, s, ctx.lines),
        lines: s.lineIds.map((lid) => {
          const tl = ctx.tl?.lines?.[lid];
          const L = ctx.lines[lid] || {};
          const m = manifest[lid];
          const audioFile = m?.file && fs.existsSync(path.join(episodeDir(id), m.file)) ? m.file : tl?.audio && fs.existsSync(path.join(episodeDir(id), tl.audio)) ? tl.audio : null;
          return { id: lid, tts: L.tts ?? '', sub: L.sub ?? '', sub2: L.sub2 ?? '', dur: tl?.dur ?? m?.dur, start: tl ? +tl.start.toFixed(2) : undefined,
            audio: audioFile ? fileUrl(id, audioFile, Date.parse(m?.at || '') || (m?.dur ? Math.round(m.dur * 1000) : 0)) : undefined,
            speed: L.speed, emotion: L.emotion, voice_id: L.voice_id, speaker: L.speaker,
            source: m ? (m.provider === 'recording' ? 'recording' : 'ai') : null, hasAiBackup: !!m?.ai,
            ...(L.hold != null ? { hold: L.hold } : {}) };   // 无旁白句：不配音，时长取 hold 秒
        }),
        start: +(r.f0 / FPS).toFixed(2), end: +(r.f1 / FPS).toFixed(2), frames: [r.f0, r.f1],
        levels: Object.fromEntries(LEVELS.map((l) => {
          const lv = s.levels[l];
          const out = { state: lv.state, at: lv.at, reason: lv.reason };
          // 上一版结果（重渲之前的），用于对比
          if (lv.prev?.output) out.prev = { at: lv.prev.at, output: lv.prev.output.kind === 'stills' ? { kind: 'stills', files: lv.prev.output.files } : { ...lv.prev.output, url: fileUrl(id, lv.prev.output.file, Date.parse(lv.prev.at || '') || 0), start: 0, end: lv.prev.output.duration } };
          if (lv.output && lv.state !== 'todo') {
            if (lv.output.kind === 'stills') out.output = { kind: 'stills', files: lv.output.files };
            else {
              // 试听片段里的配乐：current 是现在的配乐，old 是换配乐之前混的，none 是没有配乐
              const m = !lv.output.music ? (music.key ? 'old' : 'none') : lv.output.music === music.key ? 'current' : 'old';
              if (m === 'old') outdated++;
              out.output = { ...lv.output, music: m, url: fileUrl(id, lv.output.file, Date.parse(lv.output.mixedAt || lv.at || '') || 0), start: 0, end: lv.output.duration };
            }
          }
          return [l, out];
        }))
      };
    }),
    get music() {
      const p = music.plan;
      const single = p?.mode === 'single';
      return { configured: !!music.key, approx: !!p?.approx, mode: p ? (single ? 'single' : 'chain') : null, track: single ? path.basename(p.segments[0]?.file || '').replace(/\.[a-z0-9]+$/i, '') : null,
        passes: single && !p.approx ? p.segments.length : null, cues: p?.segments?.length || 0, crossfade: p?.crossfade ?? null, outdated };
    },
    voice: ctx.script.voice || null,
    voices: ctx.script.voices || {},
    codeSync: board.codeSync && (!ctx.scene || ctx.scene === board.codeSync.scene) ? { at: board.codeSync.at, shots: board.codeSync.shots, removed: board.codeSync.removed || [], kind: board.codeSync.kind, kinds: board.codeSync.kinds || [board.codeSync.kind] } : null,
    composed: board.composed ? { ...board.composed, url: board.composed.file ? fileUrl(id, board.composed.file, Date.parse(board.composed.at || '') || 0) : undefined } : null,
    demo: false
  };
}

export async function getStoryboard(id) { const { board, ctx } = await loadBoard(id); return view(id, board, ctx); }

export async function resetStoryboard(id) {
  // 修订号接着往上走：页面靠它分辨哪一份更新（2026-12-21）
  // 大纲是用户写的，重新生成镜头时保留（2026-12-21）
  const fresh = await generate(id, readBoard(id)?.brief), old = readBoard(id);
  writeBoard(id, { ...fresh, revision: (old?.revision || 0) + 1 });
  return getStoryboard(id);
}

export async function saveBrief(id, b) {
  const { board, ctx } = await loadBoard(id);
  const before = episodeCast(board);
  const brief = cleanBrief(b, board.brief);
  // 片头、停顿写在脚本里；先改脚本，不合规时整个不保存
  if (b?.intro !== undefined) saveIntro(id, b.intro, board, ctx);
  // 空白镜头跟着本集角色走，写过内容的镜头不动
  if (brief.cast && b?.cast !== undefined) for (const s of board.shots) if (isBlankShot(board, s, ctx.lines) && (!s.cast.length || same(s.cast, before))) s.cast = [...brief.cast];
  writeBoard(id, { ...board, brief, revision: board.revision + 1 });
  return getStoryboard(id);
}
/** 大纲：没给的字段保持原样；minutes 为 0 表示不限时长 */
function cleanBrief(b, old = {}) {
  const text = (k, n) => (b?.[k] === undefined ? old[k] ?? '' : String(b[k] ?? '').slice(0, n));
  const cast = b?.cast === undefined ? old.cast : cleanCast(b.cast);
  return {
    topic: text('topic', 80), audience: text('audience', 40),
    minutes: b?.minutes === undefined ? old.minutes ?? 0 : Math.min(MINUTES_MAX, Math.max(0, Math.round(Number(b.minutes) || 0))),
    notes: text('notes', 1000), ...(cast ? { cast } : {})
  };
}

// ---------- 片头与停顿（2026-12-21，TASK-20261221-004） ----------
/** 片头现在显示什么：系列名称、第几集、本季集数、时长，加上句间停顿。脚本没写的用默认值 */
function introOf(script, def) {
  const s = script.series || def || { name: '', total: 0 };
  return { name: s.name, total: s.total, episode: script.episode, seconds: introSeconds(script), gap: script.gap ?? 0.35 };
}
function saveIntro(id, v, board, ctx) {
  if (!v || typeof v !== 'object') throw new ServiceError('INVALID_INTRO', 'intro 必须是对象', 400);
  const script = readScript(id), cur = introOf(script, ctx.seriesDefault);
  const next = { ...cur, ...Object.fromEntries(['name', 'total', 'episode', 'seconds', 'gap'].filter((k) => v[k] !== undefined).map((k) => [k, v[k]])) };
  if (typeof next.name === 'string') next.name = next.name.trim();
  if (same(next, cur)) return;
  if (busyOf(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再改', 409);
  const shown = (x) => [x.name, x.total, x.episode];
  if (!same(shown(next), shown(cur))) {
    // 第一次设：记下原来片头上是什么。改回那个样子时去掉设置，以前出的结果随之恢复
    if (!script.series) board.introBase = shown(cur);
    if (board.introBase && same(shown(next), board.introBase)) delete script.series;
    else script.series = { name: next.name, total: next.total };
    script.episode = next.episode;
  }
  if (next.seconds !== cur.seconds) { if (next.seconds === INTRO_SECONDS) delete script.intro; else script.intro = next.seconds; }
  if (next.gap !== cur.gap) script.gap = next.gap;
  const had = !!ctx.tl;
  saveScript(id, script);
  if (had) try { makeTimeline(id); } catch { /* 还有句子没配音：下次渲染前会先配音再排 */ }
}

/** 新建分集后写好分镜和大纲。like：沿用哪一集的观众、时长和角色 */
export async function startBoard(id, { like, brief } = {}) {
  const from = like ? readBoard(like) : null;
  const base = from ? { audience: from.brief?.audience || '', minutes: from.brief?.minutes || 0, cast: episodeCast(from) } : {};
  const topic = readScript(id).title;
  writeBoard(id, await generate(id, cleanBrief({ ...base, ...(brief || {}) }, { topic })));
}

/** 本集角色用到全部镜头：角色变了的镜头，已出的结果需重做 */
export async function applyCast(id) {
  if (busyOf(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再改', 409);
  const { board, ctx } = await loadBoard(id);
  const cast = episodeCast(board);
  let n = 0;
  board.shots.forEach((old, i) => { if (!same(old.cast, cast)) { commitShot(board, i, { ...old, cast: [...cast] }, ctx.lines, ctx.lines); n++; } });
  if (n) writeBoard(id, board);
  return getStoryboard(id);
}

/**
 * 各输入框的候选项：都来自已有分集里用过的内容，用得多的排前面。页面不写死可选项，也都允许另外填。
 */
export function options() {
  const count = { cast: new Map(), cameras: new Map(), audiences: new Map(), voices: new Map(), series: new Map() };
  const add = (k, v) => { if (v) count[k].set(v, (count[k].get(v) || 0) + 1); };
  for (const id of allBoardIds()) {
    const b = readBoard(id), s = readJson(path.join(episodeDir(id), LAYOUT.script), null);
    for (const x of b?.shots || []) { for (const c of x.cast || []) add('cast', c); add('cameras', x.camera); }
    for (const c of b?.brief?.cast || []) add('cast', c);
    add('audiences', b?.brief?.audience);
    add('series', s?.series?.name);
    for (const v of new Set([s?.voice, ...Object.values(s?.voices || {}), ...(s?.segments || []).flatMap((x) => x.lines || [])].map((x) => x?.voice_id))) add('voices', v);
  }
  return Object.fromEntries(Object.entries(count).map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1]).map(([v]) => v).slice(0, 40)]));
}

// 镜头素材有三种（2026-12-21，TASK-20261221-005）：library 建模素材、new 待新建、media 本集的外部素材（name 是 media/ 里的文件名）
const isMedia = (a) => a?.state === 'media';
const assetKey = (a) => (isMedia(a) ? 'media/' : '') + a.name;
/** before：这一集镜头原来就挂着的素材。外部素材必须真的在，已经挂着、后来文件被删的可以留着 */
function cleanAssets(list, id, before) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  // 还没建模的可以先用名字（如“望远镜”），建好后按名字对上素材
  const out = list.filter((a) => a && (isMedia(a) ? isMediaName(a.name) : ASSET_NAME.test(a.name || '') || (a.state === 'new' && isActorName(a.name))) && !seen.has(assetKey(a)) && seen.add(assetKey(a))).slice(0, 40)
    // 外部素材的名称可以随时改，这里只记文件名，改名不影响已出的结果
    .map((a) => isMedia(a) ? { name: a.name, label: a.name, state: 'media' } : { name: a.name, label: String(a.label || a.name).slice(0, 20), state: a.state === 'new' ? 'new' : 'library' });
  const kept = new Set(before.filter(isMedia).map((a) => a.name));
  const have = out.some(isMedia) ? mediaRefs(id) : null;
  const lost = out.find((a) => isMedia(a) && !kept.has(a.name) && !have.has(a.name));
  if (lost) throw new ServiceError('MEDIA_NOT_FOUND', '这一集没有这个外部素材：' + lost.name, 404);
  return out;
}
/** 每个外部素材用在哪些镜头：{文件名: [镜头 id]} */
export function mediaUse(id) {
  const use = {};
  for (const s of readBoard(id)?.shots || []) for (const a of s.assets || []) if (isMedia(a)) (use[a.name] ||= []).push(s.id);
  return use;
}
/** 出场角色：素材名，或者还没做出来的角色名（如“老师”） */
const cleanCast = (c) => Array.isArray(c) ? [...new Set(c.map((x) => String(x ?? '').trim()).filter(isActorName))].slice(0, 20) : [];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const contentKey = (s) => JSON.stringify([s.title, s.segment, s.lineIds, s.visual, s.camera, s.cast, s.assets]);

// ---------- 改回原样时认得出来（2026-12-21，自动保存） ----------
// 每次改动修订号加一，已出的结果因此需重做。shot.seen 记着“有结果的那几个修订号当时是什么内容”，
// 内容改回其中一版时修订号也回到那一版，结果和审核状态随之恢复。
const editKey = (s, lines) => hash([s.lineIds.map((x) => [x, lines[x]?.tts ?? '', lines[x]?.sub ?? '', lines[x]?.sub2 || '']), s.segment, s.visual, s.camera, s.cast, s.assets]);
/** 新修订号比记着的都大，不会和某一版旧结果撞上 */
const nextRevision = (s) => 1 + Math.max(s.revision || 1, ...(s.seen || []).map((x) => x.revision));
/** 两种画幅里已有结果用的修订号 */
function usedRevisions(board, s) {
  const sets = [s.levels, ...Object.values(board.alt || {}).map((a) => a?.levels?.[s.id])];
  return new Set(sets.flatMap((lv) => LEVELS.map((l) => lv?.[l]?.basis?.revision)).filter((x) => x != null));
}
/** 改了内容：已出的结果标为需重做，记下原来的状态 */
function markEdited(lv) {
  if (lv.state === 'todo') return lv;
  const { was, ...rest } = lv;
  const keep = lv.state === 'ready' || lv.state === 'approved' ? lv.state : BACK.includes(lv.reason) || codeLike(lv.reason) ? was : null;
  return { ...rest, state: 'stale', reason: 'edited', ...(keep ? { was: keep } : {}) };
}
const composedEdited = (c) => ({ ...c, state: 'stale', reason: 'upstream', ...(c.state === 'ready' ? { was: 'ready' } : {}) });
/** 镜头增删、移动、重新划分之后，成片一定要重新合成 */
const composedStale = (c) => { const { was, ...rest } = c; return { ...rest, state: 'stale', reason: 'upstream' }; };

/** 保存一个镜头：画面说明、机位、角色、素材，以及它的台词（写回 script.json）。只传要改的字段即可 */
export async function saveShot(id, shotId, body) {
  const { board, ctx } = await loadBoard(id);
  const i = board.shots.findIndex((s) => s.id === shotId);
  if (i < 0) throw new ServiceError('SHOT_NOT_FOUND', '镜头不存在：' + shotId, 404);
  if (busyOf(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再保存', 409);
  const old = board.shots[i];
  const next = {
    ...old,
    title: keepTitle(body?.title, old, ctx.lines, ctx.script.lang),
    visual: String(body?.visual ?? old.visual).slice(0, 2000),
    camera: String(body?.camera ?? old.camera).trim().slice(0, 40),
    cast: body?.cast ? cleanCast(body.cast) : old.cast,
    assets: body?.assets ? cleanAssets(body.assets, id, old.assets) : old.assets
  };
  // 台词：只能改这个镜头自己的句子
  let scriptChanged = false;
  const newLines = { ...ctx.lines };
  if (Array.isArray(body?.lines)) {
    const script = readScript(id);
    const byId = new Map(script.segments.flatMap((s) => s.lines).map((l) => [l.id, l]));
    for (const l of body.lines) {
      if (!old.lineIds.includes(l?.id)) throw new ServiceError('INVALID_LINE', '台词 ' + l?.id + ' 不属于镜头 ' + shotId, 400);
      const cur = byId.get(l.id);
      const tts = String(l.tts ?? cur.tts), sub = String(l.sub ?? cur.sub ?? tts);
      if (tts !== cur.tts || sub !== (cur.sub ?? cur.tts)) { cur.tts = tts; cur.sub = sub; scriptChanged = true; }
      // 第二语言字幕（双语字幕用），空字符串表示去掉
      if (l.sub2 !== undefined && String(l.sub2 || '') !== String(cur.sub2 || '')) { if (l.sub2) cur.sub2 = String(l.sub2).slice(0, 300); else delete cur.sub2; scriptChanged = true; }
      newLines[l.id] = { ...ctx.lines[l.id], tts: cur.tts, sub: cur.sub ?? cur.tts, sub2: cur.sub2 ?? '' };
    }
    if (scriptChanged) saveScript(id, script);
  }
  const changed = scriptChanged || contentKey(next) !== contentKey(old);
  // 只改了镜头名称：不影响画面和声音，已出的结果和审核状态都保留（2026-12-21）
  if (changed && !scriptChanged && contentKey({ ...next, title: '' }) === contentKey({ ...old, title: '' })) {
    board.shots[i] = next;
    board.revision += 1;
    writeBoard(id, board);
  } else if (changed) {
    commitShot(board, i, next, ctx.lines, newLines);
    writeBoard(id, board);
  }
  return getStoryboard(id);
}
/** 换上改过内容的镜头：修订号往前走（改回某一版时用回那一版的），已出的结果标为需重做 */
function commitShot(board, i, next, before, after) {
  const old = board.shots[i];
  const used = usedRevisions(board, old);
  const seen = (old.seen || []).filter((x) => used.has(x.revision) && x.revision !== old.revision);
  if (used.has(old.revision)) seen.push({ revision: old.revision, key: editKey(old, before) });
  const key = editKey(next, after);
  next.revision = seen.find((x) => x.key === key)?.revision ?? nextRevision({ ...old, seen });
  if (seen.length) next.seen = seen; else delete next.seen;
  next.levels = Object.fromEntries(LEVELS.map((l) => [l, markEdited(old.levels[l])]));
  board.shots[i] = next;
  board.revision += 1;
  if (board.composed) board.composed = composedEdited(board.composed);
}

/** 整体替换镜头划分（AI 生成分镜大纲后用）。lineIds 必须按顺序不重不漏覆盖脚本全部台词 */
export async function saveShots(id, list) {
  if (!Array.isArray(list) || !list.length) throw new ServiceError('INVALID_SHOTS', 'shots 至少需要一个镜头', 400);
  if (busyOf(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再保存', 409);
  const { board, ctx } = await loadBoard(id);
  const script = readScript(id);
  const order = script.segments.flatMap((s) => s.lines.map((l) => ({ id: l.id, segment: s.id })));
  const errors = [];
  const flat = list.flatMap((s) => Array.isArray(s?.lineIds) ? s.lineIds : []);
  if (JSON.stringify(flat) !== JSON.stringify(order.map((x) => x.id))) errors.push('全部镜头的 lineIds 依次拼起来必须正好是脚本台词顺序：' + order.map((x) => x.id).join(', '));
  const ids = new Set();
  const prev = new Map(board.shots.map((s) => [s.id, s]));
  const shots = list.map((s, k) => {
    const sid = s?.id || 'shot-' + (k + 1);
    if (!SHOT_ID.test(sid)) errors.push('镜头 id 无效：' + sid);
    if (ids.has(sid)) errors.push('镜头 id 重复：' + sid);
    ids.add(sid);
    const lineIds = Array.isArray(s?.lineIds) ? s.lineIds : [];
    if (!lineIds.length) errors.push('镜头 ' + sid + ' 至少需要一句台词');
    const segs = new Set(lineIds.map((lid) => order.find((x) => x.id === lid)?.segment));
    if (segs.size > 1) errors.push('镜头 ' + sid + ' 的台词跨了 ' + [...segs].join('、') + '：这是老分集，画面代码按这些段落取时刻，一个镜头不能同时用两段的台词');
    const segment = [...segs][0];
    const old = prev.get(sid);
    const shot = {
      id: sid, segment, lineIds,
      title: keepTitle(s?.title, old || { id: sid, title: '', lineIds }, ctx.lines, script.lang), visual: String(s?.visual || '').slice(0, 2000),
      // 没给机位、角色：已有的镜头保持原样，新镜头用本集角色；没给素材：用户挂的外部素材留着
      camera: String(s?.camera ?? old?.camera ?? '').trim().slice(0, 40), cast: s?.cast ? cleanCast(s.cast) : [...(old?.cast || board.brief?.cast || [])], assets: s?.assets ? cleanAssets(s.assets, id, board.shots.flatMap((x) => x.assets)) : (old?.assets || []).filter(isMedia),
      revision: 1, levels: todo()
    };
    if (old) {
      shot.revision = contentKey(old) === contentKey(shot) ? old.revision : nextRevision(old);
      if (old.seen) shot.seen = old.seen;
      shot.levels = old.levels;
      shot.notes = old.notes || [];
    }
    return shot;
  });
  if (errors.length) throw new ServiceError('INVALID_SHOTS', '分镜有 ' + errors.length + ' 处问题', 400, { errors });
  writeBoard(id, { ...board, shots, revision: board.revision + 1, composed: board.composed ? composedStale(board.composed) : null });
  return getStoryboard(id);
}

export async function approve(id, shotId, level) {
  const { board } = await loadBoard(id);
  const shots = shotId ? board.shots.filter((s) => s.id === shotId) : board.shots;
  if (shotId && !shots.length) throw new ServiceError('SHOT_NOT_FOUND', '镜头不存在：' + shotId, 404);
  let n = 0;
  for (const s of shots) if (s.levels[level].state === 'ready') { s.levels[level] = { ...s.levels[level], state: 'approved', at: now() }; n++; }
  if (shotId && !n) throw new ServiceError('NOT_READY', '这一级还没有可审核的结果', 409);
  writeBoard(id, board);
  return getStoryboard(id);
}

const canRender = (s, level) => s.levels[level].state !== 'rendering' && (level === 'stills' || s.levels[level === 'preview' ? 'stills' : 'preview'].state === 'approved');
const needsWork = (st) => st === 'todo' || st === 'stale';

/**
 * 渲染前准备。静帧（2026-12-17）：不配音，只写草稿时间线（估算时长、没有字幕）。
 * 预览、正式：缺配音的句子先配音，再按脚本重排时间线。
 */
async function prepare(id, ctx, level) {
  if (level === 'stills') {
    const tl = makeStillsTimeline(id);
    ctx.log('静帧是画面草稿：不配音、不带字幕' + (tl.estimated.length ? '；' + tl.estimated.length + ' 句还没有可用的配音，时长按字数估算' : ''));
    return;
  }
  // 用 video-voice 的判断（含语速、情绪、音色、角色和录音），不只看文字
  let todoN;
  try { todoN = (await callPeer('video-voice', 'POST', '/plan', { episodeDir: rel(episodeDir(id)) })).todo; } catch { const st = status(id); todoN = st.lines - st.voiced; }
  if (todoN > 0) { ctx.log('有 ' + todoN + ' 句台词需要配音'); await peerJob('video-voice', '/jobs/synthesize', { episodeDir: rel(episodeDir(id)) }, ctx, '配音'); }
  const after = status(id);
  if (!after.timeline || after.timeline.stale) { const tl = makeTimeline(id); ctx.log('时间线已更新：' + tl.duration + ' 秒'); }
}

function setLevel(id, shotId, level, patch) {
  const board = readBoard(id);
  const s = board.shots.find((x) => x.id === shotId);
  if (!s) return;
  s.levels[level] = { ...s.levels[level], ...patch };
  writeBoard(id, board);
}

/** 重渲前把这一级现在的结果留一份（shots/<镜头>/prev/<级别>/），页面可以对比上一版 */
function keepPrev(id, shotId, level) {
  const board = readBoard(id);
  const s = board.shots.find((x) => x.id === shotId);
  const lv = s?.levels[level];
  if (!lv?.output) return;
  const dir = episodeDir(id);
  const pdir = path.join(outDirOf(id, shotId, fmtOf(board)), 'prev', level);
  try {
    fs.rmSync(pdir, { recursive: true, force: true });
    fs.mkdirSync(pdir, { recursive: true });
    let output;
    if (lv.output.kind === 'stills') {
      const files = lv.output.files.filter((f) => fs.existsSync(path.join(dir, f))).map((f) => { const to = path.join(pdir, path.basename(f)); fs.copyFileSync(path.join(dir, f), to); return path.relative(dir, to).split(path.sep).join('/'); });
      output = { kind: 'stills', files };
    } else {
      if (!fs.existsSync(path.join(dir, lv.output.file))) return;
      const to = path.join(pdir, path.basename(lv.output.file));
      fs.copyFileSync(path.join(dir, lv.output.file), to);
      output = { ...lv.output, file: path.relative(dir, to).split(path.sep).join('/'), video: undefined };
    }
    s.levels[level] = { ...lv, prev: { at: lv.at, output } };
    writeBoard(id, board);
  } catch { /* 留不下上一版也不影响渲染 */ }
}

async function renderOne(id, shotId, level, ctx) {
  const { board, ctx: c } = await loadBoard(id);
  const shot = board.shots.find((s) => s.id === shotId);
  if (!shot) throw new ServiceError('SHOT_NOT_FOUND', '镜头不存在：' + shotId, 404);
  const dir = episodeDir(id);
  // 静帧用草稿时间线（prepare 刚写好；单独调用时现做一份）
  const stillsTl = level === 'stills' ? readJson(path.join(dir, STILLS_TIMELINE), null) || makeStillsTimeline(id) : null;
  const r = stillsTl ? ranges(board, stillsTl)[shotId] : c.ranges[shotId];
  if (r.unknown || r.f1 <= r.f0) throw new ServiceError('SHOT_RANGE_UNKNOWN', '镜头 ' + shotId + ' 的时间段算不出来（时间线缺这些台词）', 409);
  const basis = basisOf(shot, level, c);
  const timelineFile = rel(path.join(dir, stillsTl ? STILLS_TIMELINE : LAYOUT.timeline));
  const st = await styleFor(id);
  keepPrev(id, shotId, level);
  setLevel(id, shotId, level, { state: 'rendering' });
  ctx.log('▶ ' + shotId + ' · ' + level + '（' + (r.f0 / FPS).toFixed(2) + '–' + (r.f1 / FPS).toFixed(2) + ' 秒）');
  try {
    let output;
    if (level === 'stills') {
      const fmt = c.format;
      const out = path.join(outDirOf(id, shotId, fmt), 'stills');
      fs.rmSync(out, { recursive: true, force: true });
      const a = r.f0 / FPS, b = r.f1 / FPS;
      const times = [a + Math.min(0.4, (b - a) / 4), (a + b) / 2, b - Math.min(0.4, (b - a) / 4)].map((t) => +t.toFixed(2));
      const res = await peerJob('video-render', '/jobs/stills', { episode: id, timelineFile, outDir: rel(out), format: fmt, times, scale: fmt === 'portrait' ? 0.3 : 0.4, style: st.style }, ctx, '静帧');
      output = { kind: 'stills', files: res.files.map((f) => outRel(shotId, fmt) + 'stills/' + f) };
    } else {
      const fmt = c.format;
      const out = outDirOf(id, shotId, fmt);
      const bed = await ensureBed(id, ctx);
      const res = await peerJob('video-render', '/jobs/clip', { episode: id, timelineFile, outDir: rel(out), format: fmt, level, from: r.f0, to: r.f1, style: st.style, bedFile: bed.file ? rel(path.join(dir, bed.file)) : null }, ctx, level === 'preview' ? '预览' : '正式');
      output = { kind: 'video', file: outRel(shotId, fmt) + res.review, video: outRel(shotId, fmt) + res.video, width: res.width, height: res.height, fps: res.fps, duration: +(res.end - res.start).toFixed(3), music: bed.plan?.key || null };
    }
    // 重做一级：后面已出的级别依赖它，标为需重做；成片也过期
    const b2 = readBoard(id);
    const s2 = b2.shots.find((x) => x.id === shotId);
    s2.levels[level] = { state: 'ready', at: now(), output, basis, ...(s2.levels[level].prev ? { prev: s2.levels[level].prev } : {}) };
    for (const l of LEVELS.slice(LEVELS.indexOf(level) + 1)) if (s2.levels[l].state !== 'todo') s2.levels[l] = { ...s2.levels[l], state: 'stale', reason: 'upstream' };
    if (b2.composed) b2.composed = composedStale(b2.composed);
    writeBoard(id, b2);
  } catch (error) {
    setLevel(id, shotId, level, { state: shot.levels[level].output ? 'stale' : 'todo', reason: error.code === 'CANCELLED' ? 'interrupted' : 'failed' });
    throw error;
  }
}

/** 任务：一个镜头的一级 */
export async function renderShotJob(id, shotId, level, ctx) {
  const pre = await getStoryboard(id);
  const s = pre.shots.find((x) => x.id === shotId);
  if (!s) throw new ServiceError('SHOT_NOT_FOUND', '镜头不存在：' + shotId, 404);
  if (!canRender(s, level)) throw new ServiceError(level === 'preview' ? 'STILLS_NOT_APPROVED' : 'PREVIEW_NOT_APPROVED', level === 'preview' ? '静帧还没通过' : '预览还没通过', 409);
  await prepare(id, ctx, level);
  ctx.progress({ done: 0, total: 1 });
  await renderOne(id, shotId, level, ctx);
  ctx.progress({ done: 1, total: 1 });
  return { shots: [shotId], level };
}

/** 任务：整级渲染所有可渲染且未出结果或已过期的镜头 */
export async function renderLevelJob(id, level, ctx) {
  const pre = await getStoryboard(id);
  const ids = pre.shots.filter((s) => needsWork(s.levels[level].state) && canRender(s, level)).map((s) => s.id);
  if (!ids.length) return { shots: [], level };
  await prepare(id, ctx, level);
  for (let i = 0; i < ids.length; i++) {
    ctx.progress({ done: i, total: ids.length, shot: ids[i] });
    await renderOne(id, ids[i], level, ctx);
  }
  ctx.progress({ done: ids.length, total: ids.length });
  return { shots: ids, level };
}

/**
 * 任务：配乐换了以后，只给预览和正式的试听片段重新混音（画面不重渲，审核状态不变）。
 * 只处理配乐不是当前配乐的片段。
 */
export async function remixJob(id, ctx) {
  const { board, ctx: c } = await loadBoard(id);
  const dir = episodeDir(id);
  const key = musicOf(id, c).key;
  const todo = [];
  for (const s of board.shots) for (const l of ['preview', 'final']) {
    const lv = s.levels[l];
    if (lv.output?.kind === 'video' && lv.state !== 'rendering' && (lv.output.music || null) !== key) todo.push([s.id, l]);
  }
  // 铺底总是先生成（配乐页的整集试听要用），再只给旧配乐的片段混音
  const bed = await ensureBed(id, ctx);
  if (!todo.length) return { remixed: [] };
  const timelineFile = rel(path.join(dir, LAYOUT.timeline));
  const st = await styleFor(id);
  for (let i = 0; i < todo.length; i++) {
    const [sid, l] = todo[i];
    ctx.progress({ done: i, total: todo.length, shot: sid });
    const r = c.ranges[sid];
    const lv = board.shots.find((x) => x.id === sid).levels[l];
    // 片段的帧范围以出片时为准（时间段变了的片段本来就需要重做，不在这里处理）
    const [f0, f1] = lv.basis?.range || [r.f0, r.f1];
    await peerJob('video-render', '/jobs/clip', { episode: id, timelineFile, outDir: rel(outDirOf(id, sid, c.format)), format: c.format, level: l, from: f0, to: f1, style: st.style, bedFile: bed.file ? rel(path.join(dir, bed.file)) : null, audioOnly: true }, ctx, '重新混音');
    const b2 = readBoard(id);
    const o = b2.shots.find((x) => x.id === sid)?.levels[l]?.output;
    if (o) { o.music = bed.plan?.key || null; o.mixedAt = now(); writeBoard(id, b2); }
  }
  ctx.progress({ done: todo.length, total: todo.length });
  return { remixed: todo.map(([s, l]) => s + '/' + l) };
}

/** 因共享代码变化而过期（含旧版“把受影响的镜头标为需重做”留下的 asset:<名字>） */
const codeLike = (reason) => reason === 'code' || String(reason || '').startsWith('asset:');
/**
 * 环境类错误（2026-12-11）：渲染服务连不上、找不到 ffmpeg 或浏览器。这时每个结果都会失败，
 * 复查 / 重做应当立刻停下并报出原因，而不是把所有结果都当成“画面有变化”。
 */
const ENV_ERRORS = new Set(['PEER_UNREACHABLE', 'PEER_UNAVAILABLE', 'FFMPEG_UNAVAILABLE', 'BROWSER_UNAVAILABLE']);
export const isEnvError = (error) => ENV_ERRORS.has(error?.code);
/** 过期前的状态。旧版标记没有记下来：更高一级出过结果（或已合成）说明这一级当时已通过 */
function wasOf(board, s, l) {
  const lv = s.levels[l];
  if (lv.was) return lv.was;
  const next = LEVELS[LEVELS.indexOf(l) + 1];
  if (next) return s.levels[next].output ? 'approved' : 'ready';
  return board.composed?.file ? 'approved' : 'ready';
}
const composedWasReady = (c) => !!c && ((c.reason === 'upstream' && c.was === 'ready') || (String(c.reason || '').startsWith('asset:') && !!c.file));

/**
 * 任务：复查画面（2026-12-10）。共享代码（引擎、全季模块、素材）改了以后，所有结果都会因为“代码变了”过期，
 * 但很多改动其实不影响这个镜头的画面。这里按原来的时刻 / 帧范围重新渲染到临时目录，和已有结果逐帧比对：
 * 完全一样就恢复过期前的状态（已通过的仍是已通过），不一样的保持“需重做”。只处理原因是 code 的结果。
 */
export async function recheckJob(id, ctx) {
  const { board, ctx: c } = await loadBoard(id);
  const dir = episodeDir(id);
  const fmt = c.format;
  const timelineFile = rel(path.join(dir, LAYOUT.timeline));
  const st = await styleFor(id);
  const todoL = [];
  for (const s of board.shots) for (const l of LEVELS) {
    const lv = s.levels[l];
    if (lv.state === 'stale' && codeLike(lv.reason) && lv.output && lv.basis) todoL.push([s.id, l]);
  }
  if (!todoL.length) return { same: [], changed: [], unknown: [] };
  // 静帧按草稿时间线复查（2026-12-17）
  const stillsFile = todoL.some(([, l]) => l === 'stills') ? (makeStillsTimeline(id), rel(path.join(dir, STILLS_TIMELINE))) : null;
  const same = [], changed = [], unknown = [];
  for (let i = 0; i < todoL.length; i++) {
    const [sid, l] = todoL[i];
    ctx.progress({ done: i, total: todoL.length, shot: sid });
    const lv = readBoard(id).shots.find((x) => x.id === sid)?.levels[l];
    const shot = board.shots.find((x) => x.id === sid);
    const cur = basisOf(shot, l, c);
    // 只有代码指纹变了才复查（时间段、台词、风格、字幕也变了的，本来就需要重做）
    const others = (l === 'stills' ? ['revision', 'style'] : ['revision', 'lines', 'range', 'style', 'subs']).some((k) => JSON.stringify(lv.basis[k]) !== JSON.stringify(cur[k]));
    if (others) { changed.push(sid + '/' + l); continue; }
    const tmp = path.join(outDirOf(id, sid, fmt), 'recheck');
    fs.rmSync(tmp, { recursive: true, force: true });
    let identical = false;
    try {
      if (lv.output.kind === 'stills') {
        const times = lv.output.files.map((f) => Number(/_t(\d+\.\d+)\.jpg$/.exec(f)?.[1]));
        const sc = await stillScale(dir, lv.output.files[0], fmt);
        const res = await peerJob('video-render', '/jobs/stills', { episode: id, timelineFile: stillsFile, outDir: rel(tmp), format: fmt, times, scale: sc, style: st.style }, ctx, '复查静帧');
        identical = res.files.length === lv.output.files.length && res.files.every((f, k) => sameFile(path.join(tmp, f), path.join(dir, lv.output.files[k])));
      } else {
        const [f0, f1] = lv.basis.range;
        const res = await peerJob('video-render', '/jobs/clip', { episode: id, timelineFile, outDir: rel(tmp), format: fmt, level: l, from: f0, to: f1, style: st.style, bedFile: null }, ctx, '复查片段');
        identical = (await frameHash(path.join(tmp, res.video))) === (await frameHash(path.join(dir, lv.output.video)));
      }
    } catch (error) {
      // 取消、环境类错误（渲染服务连不上、没有 ffmpeg）就停，结果保持需重做；
      // 其他错误（如原文件丢了）只算这一个结果“无法比对，需要重做”，继续复查后面的
      if (error?.code === 'CANCELLED' || isEnvError(error)) { fs.rmSync(tmp, { recursive: true, force: true }); throw error; }
      ctx.log('复查 ' + sid + ' · ' + l + ' 无法比对：' + (error?.message || error));
      unknown.push(sid + '/' + l);
      identical = null;
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    const b2 = readBoard(id);
    const s2 = b2.shots.find((x) => x.id === sid);
    if (identical && s2 && s2.levels[l].state === 'stale') {
      const was = wasOf(b2, s2, l);
      const { was: _w, reason, ...rest } = s2.levels[l]; // eslint-disable-line no-unused-vars
      s2.levels[l] = { ...rest, state: was === 'approved' ? 'approved' : 'ready', basis: cur };
      writeBoard(id, b2);
      same.push(sid + '/' + l);
      ctx.log('✔ ' + sid + ' · ' + l + ' 画面没变，恢复为' + (was === 'approved' ? '已通过' : '待审'));
    } else { changed.push(sid + '/' + l); if (identical === false) ctx.log('✘ ' + sid + ' · ' + l + ' 画面有变化，需要重做'); }
  }
  // 所有正式版都恢复为已通过，且成片是用这些正式版合成的：成片也恢复
  const b3 = readBoard(id);
  if (b3.composed?.state === 'stale' && composedWasReady(b3.composed) && b3.shots.every((s) => s.levels.final.state === 'approved' && !(s.levels.final.at > b3.composed.at))) {
    const { was, reason, ...rest } = b3.composed;
    b3.composed = { ...rest, state: 'ready' };
    writeBoard(id, b3);
    ctx.log('✔ 成片用的正式版都没变，成片恢复为可用');
  }
  ctx.progress({ done: todoL.length, total: todoL.length });
  return { same, changed, unknown };
}

/**
 * 任务：重做旧视频（2026-12-11）。用户在素材库勾选了“AI 改完后自动重做旧视频”，AI 改完素材后调用：
 * 1) 先复查（见 recheckJob）：画面没变的结果恢复原来的状态；
 * 2) 画面确实变了的结果按原来的级别真正重新渲染（同一镜头按 静帧 → 预览 → 正式 的顺序），
 *    沿用原来的审核状态（用户事先同意了自动重做），并记下 redo: { at, asset } 方便回看；
 * 3) 原来合成过成片、现在所有正式版都已通过：重新合成。
 * 只处理因为“代码变了”而过期的结果；时间段、台词、风格、字幕也变了的不动（要按正常流程处理，可能涉及配音）。
 * 只处理当前画幅；另一个画幅的结果切换过去后再复查。不会配音，也不会生成配乐。
 */
export async function redoJob(id, ctx, { asset = null } = {}) {
  const start = readBoard(id);
  if (!start) return { same: [], redone: [], skipped: [], composed: false };
  // 开始时因为代码变了而过期的结果，以及它们过期前的状态
  const targets = new Map();
  { const { board } = await loadBoard(id); for (const s of board.shots) for (const l of LEVELS) { const lv = s.levels[l]; if (lv.state === 'stale' && codeLike(lv.reason) && lv.output && lv.basis) targets.set(s.id + '/' + l, wasOf(board, s, l)); } }
  const composedBefore = (() => { const c = readBoard(id).composed; return !!c && (c.state === 'ready' || (c.state === 'stale' && composedWasReady(c))); })();
  if (!targets.size) return { same: [], redone: [], skipped: [], composed: false };
  ctx.log('复查 ' + targets.size + ' 个因代码变化而过期的结果');
  const re = await recheckJob(id, ctx);
  const redone = [], skipped = [];
  const { board, ctx: c } = await loadBoard(id);
  const work = [];
  for (const s of board.shots) for (const l of LEVELS) if (targets.has(s.id + '/' + l)) work.push([s.id, l]);
  for (let i = 0; i < work.length; i++) {
    const [sid, l] = work[i];
    const b = readBoard(id);
    const s = b.shots.find((x) => x.id === sid);
    const lv = s?.levels[l];
    if (!lv || lv.state !== 'stale' || !lv.output || !lv.basis || !(codeLike(lv.reason) || lv.reason === 'upstream')) continue;
    const cur = basisOf(s, l, c);
    if ((l === 'stills' ? ['revision', 'style'] : ['revision', 'lines', 'range', 'style', 'subs']).some((k) => JSON.stringify(lv.basis[k]) !== JSON.stringify(cur[k]))) { skipped.push(sid + '/' + l); ctx.log('跳过 ' + sid + ' · ' + l + '：除了代码还有别的变化，请在分镜页按正常流程处理'); continue; }
    if (!canRender(s, l)) { skipped.push(sid + '/' + l); ctx.log('跳过 ' + sid + ' · ' + l + '：上一级还没通过'); continue; }
    ctx.progress({ done: i, total: work.length, shot: sid, phase: 'redo' });
    // 更高级别里已经确认画面没变的结果：重渲这一级后不要被连带标成需重做
    const keep = Object.fromEntries(LEVELS.slice(LEVELS.indexOf(l) + 1).map((h) => [h, s.levels[h]]));
    try { await renderOne(id, sid, l, ctx); }
    catch (error) {
      // 重渲失败：仍标为“代码变了需重做”（保留原状态 was），环境修好后再点重做或复查会接着处理
      const bf = readBoard(id);
      const sf = bf.shots.find((x) => x.id === sid);
      if (sf && sf.levels[l].state === 'stale') { sf.levels[l] = { ...sf.levels[l], reason: 'code', was: targets.get(sid + '/' + l) }; writeBoard(id, bf); }
      throw error;
    }
    const b2 = readBoard(id);
    const s2 = b2.shots.find((x) => x.id === sid);
    const was = targets.get(sid + '/' + l);
    s2.levels[l] = { ...s2.levels[l], state: was === 'approved' ? 'approved' : 'ready', redo: { at: now(), asset } };
    for (const [h, old] of Object.entries(keep)) {
      if ((old.state === 'approved' || old.state === 'ready') && old.basis && JSON.stringify(old.basis) === JSON.stringify(basisOf(s2, h, c))) s2.levels[h] = old;
    }
    writeBoard(id, b2);
    redone.push(sid + '/' + l);
    ctx.log('↻ ' + sid + ' · ' + l + ' 已重做，' + (was === 'approved' ? '沿用已通过' : '待审'));
  }
  let composed = false;
  const after = await getStoryboard(id);
  if (composedBefore && after.composed?.state !== 'ready' && after.shots.length && after.shots.every((s) => s.levels.final.state === 'approved')) {
    ctx.log('所有正式版都已通过，重新合成成片');
    await composeJob(id, ctx);
    composed = true;
  }
  ctx.progress({ done: work.length, total: work.length });
  return { same: re.same, redone, skipped, composed };
}

const sameFile = (a, b) => { try { return fs.readFileSync(a).equals(fs.readFileSync(b)); } catch { return false; } };
/** 原静帧的缩放比例（按图片宽度反推） */
async function stillScale(dir, file, fmt) {
  try {
    const { execFileSync } = await import('node:child_process');
    const w = Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width', '-of', 'csv=p=0', path.join(dir, file)]).toString().trim());
    return +(w / (fmt === 'portrait' ? 1080 : 1920)).toFixed(4);
  } catch { return fmt === 'portrait' ? 0.3 : 0.4; }
}
/** 视频所有帧的像素指纹（与编码参数无关） */
async function frameHash(file) {
  const { execFileSync } = await import('node:child_process');
  let out;
  try { out = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-map', '0:v', '-f', 'framemd5', '-'], { maxBuffer: 64 << 20 }).toString(); }
  catch (e) { if (e.code === 'ENOENT') throw Object.assign(new Error('找不到 ffmpeg，无法比对视频（macOS 可用 Homebrew 安装：brew install ffmpeg）'), { code: 'FFMPEG_UNAVAILABLE' }); throw e; }
  return crypto.createHash('sha256').update(out.split('\n').filter((x) => x && !x.startsWith('#')).map((x) => x.split(',').pop().trim()).join('\n')).digest('hex');
}

/** 检查能否合成：所有镜头的正式版都已通过且没有过期 */
export async function checkCompose(id) {
  const pre = await getStoryboard(id);
  if (!pre.shots.length || !pre.shots.every((s) => s.levels.final.state === 'approved')) throw new ServiceError('FINAL_NOT_APPROVED', '还有镜头的正式版没通过', 409);
  return pre;
}

/** 任务：把各镜头正式版按顺序拼成整集画面，再混旁白和配乐、校验 */
export async function composeJob(id, ctx) {
  const { board, ctx: c } = await loadBoard(id);
  const dir = episodeDir(id);
  const FORMAT = c.format;
  const regDir = path.join(dir, 'shots', 'compose', FORMAT);
  fs.mkdirSync(regDir, { recursive: true });
  const segments = board.shots.map((s) => {
    const r = c.ranges[s.id];
    const v = s.levels.final.output?.video;
    if (!v || !fs.existsSync(path.join(dir, v))) throw new ServiceError('SHOT_FINAL_MISSING', '镜头 ' + s.id + ' 的正式版文件不存在，请重新渲染', 409);
    if (s.levels.final.basis && JSON.stringify(s.levels.final.basis.range) !== JSON.stringify([r.f0, r.f1])) throw new ServiceError('SHOT_RANGE_CHANGED', '镜头 ' + s.id + ' 的时间段变了，请重新渲染正式版', 409);
    return { from: r.f0 / FPS, to: r.f1 / FPS, file: path.relative(regDir, path.join(dir, v)).split(path.sep).join('/') };
  });
  writeJson(path.join(regDir, 'segments.json'), { fps: FPS, frames: c.tl.frames, duration: c.tl.duration, source: 'storyboard', segments });
  const b0 = readBoard(id);
  writeBoard(id, { ...b0, composed: { state: 'rendering', at: now(), format: FORMAT } });
  try {
    const res = await peerJob('video-compose', '/jobs/compose', { episodeDir: rel(dir), episode: id, format: FORMAT, renderDir: path.relative(dir, regDir).split(path.sep).join('/') }, ctx, '合成');
    writeComposeSource(id, FORMAT, 'storyboard');
    const sp = (await styleFor(id).catch(() => null))?.style?.subtitle?.primary || null;
    const ver = await peerJob('video-compose', '/jobs/verify', { episodeDir: rel(dir), episode: id, format: FORMAT, subtitlePrimary: sp }, ctx, '成片校验');
    const b1 = readBoard(id);
    writeBoard(id, { ...b1, composed: { state: ver.ok ? 'ready' : 'stale', reason: ver.ok ? undefined : 'verify', at: now(), format: FORMAT, file: res.file.split(path.sep).join('/'), verify: { ok: ver.ok, passed: ver.passed, total: ver.total } } });
    return { file: res.file, verify: { ok: ver.ok, passed: ver.passed, total: ver.total } };
  } catch (error) {
    const b1 = readBoard(id);
    writeBoard(id, { ...b1, composed: null });
    throw error;
  }
}

/**
 * 镜头代码。拆成镜头文件的分集：直接给出这个镜头的文件（shots/<镜头 id>.js）全文。
 * 单文件分集（或没有对应镜头文件）：给出文件位置和引用了本镜头台词的代码行。
 */
export async function shotCode(id, shotId) {
  const { board, ctx } = await loadBoard(id);
  const s = board.shots.find((x) => x.id === shotId);
  if (!s) throw new ServiceError('SHOT_NOT_FOUND', '镜头不存在：' + shotId, 404);
  const r = ctx.ranges[shotId];
  let src;
  try { src = await callPeer('video-render', 'GET', '/episodes/' + encodeURIComponent(id) + '/code?shot=' + encodeURIComponent(shotId)); }
  catch (e) { if (e.code === 'EPISODE_NOT_FOUND') return { path: 'backend/video-render/scene/episodes/' + id + '/index.js', code: '// 这一集还没有场景代码', lines: [], kind: 'none' }; throw e; }
  if (src.shot === shotId) {
    const head = '// 镜头文件 ' + src.path + '\n// 时间：' + (r.f0 / FPS).toFixed(2) + '–' + (r.f1 / FPS).toFixed(2) + ' 秒（第 ' + r.f0 + '–' + r.f1 + ' 帧）；外壳 ' + src.entry + ' 提供主角、机位、屏幕等跨镜头的画面\n// 改这个文件只会让这个镜头和前后相邻的镜头需要重做\n\n';
    return { path: src.path, code: head + src.code, lines: [], kind: 'shot', entry: src.entry };
  }
  const lines = src.code.split('\n');
  const re = new RegExp("['\"](" + s.lineIds.map((x) => x.replace(/[^a-z0-9_]/g, '')).join('|') + ")['\"]");
  const hits = [];
  lines.forEach((t, i) => { if (re.test(t)) hits.push(i); });
  const shown = new Set();
  for (const i of hits) for (let k = Math.max(0, i - 1); k <= Math.min(lines.length - 1, i + 1); k++) shown.add(k);
  let out = '// 镜头 ' + shotId + ' = 整集场景 ' + path.basename(src.path) + ' 在 ' + (r.f0 / FPS).toFixed(2) + '–' + (r.f1 / FPS).toFixed(2) + ' 秒（第 ' + r.f0 + '–' + r.f1 + ' 帧）的画面\n';
  out += '// 下面是引用本镜头台词（' + s.lineIds.join('、') + '）的代码行；主持人、机位、片头、字幕由全季共用模块提供\n\n';
  let last = -2;
  for (const k of [...shown].sort((a, b) => a - b)) { if (k !== last + 1) out += (last >= 0 ? '  …\n' : ''); out += String(k + 1).padStart(4) + '  ' + lines[k] + '\n'; last = k; }
  if (!hits.length) out += '// （代码里没有直接引用这些台词的时刻，画面由所在段落的通用编排决定）\n';
  return { path: src.path, code: out, lines: hits.map((i) => i + 1), kind: 'excerpt', entry: src.entry || src.path };
}

export function allBoardIds() {
  if (!fs.existsSync(EPISODES_ROOT)) return [];
  return fs.readdirSync(EPISODES_ROOT).filter((id) => EPISODE_ID.test(id) && fs.existsSync(path.join(EPISODES_ROOT, id, FILE))).sort();
}
const usesAsset = (s, name) => s.cast.includes(name) || s.assets.some((a) => !isMedia(a) && a.name === name);

export const needAssetName = (name) => { if (!ASSET_NAME.test(name || '')) throw new ServiceError('INVALID_ASSET', '素材名无效', 400); return name; };

/** 素材影响范围：哪些分集、哪些镜头用到了它 */
export function assetImpact(name) {
  if (!ASSET_NAME.test(name || '')) throw new ServiceError('INVALID_ASSET', '素材名无效', 400);
  const refs = [];
  for (const id of allBoardIds()) {
    const b = readBoard(id);
    let title = id, lines = {}, lang = 'zh';
    try { const script = readScript(id); title = script.title; lines = linesById(script); lang = script.lang; upgradeBoard(b, script); } catch { /* 脚本缺失时用 id */ }
    for (const [i, s] of b.shots.entries()) if (usesAsset(s, name)) refs.push({ episode: id, title, shot: s.id, no: i + 1, shotTitle: shotTitle(s, lines, lang), levels: Object.fromEntries(LEVELS.map((l) => [l, s.levels[l].state])) });
  }
  return { asset: name, refs };
}

/** 素材改了：用到它的镜头已出的结果都标为需重做 */
export function markAssetChanged(name) {
  if (!ASSET_NAME.test(name || '')) throw new ServiceError('INVALID_ASSET', '素材名无效', 400);
  let marked = 0;
  for (const id of allBoardIds()) {
    if (busyOf(id)) continue;
    const b = readBoard(id);
    let hit = false;
    for (const s of b.shots) {
      if (!usesAsset(s, name)) continue;
      hit = true; marked++;
      for (const l of LEVELS) if (s.levels[l].state !== 'todo') s.levels[l] = { ...s.levels[l], state: 'stale', reason: 'asset:' + name, ...(s.levels[l].state === 'approved' || s.levels[l].state === 'ready' ? { was: s.levels[l].state } : {}) };
    }
    if (hit) { b.revision += 1; if (b.composed) b.composed = { ...b.composed, state: 'stale', reason: 'asset:' + name, ...(b.composed.state === 'ready' ? { was: 'ready' } : {}) }; writeBoard(id, b); }
  }
  return { asset: name, marked };
}

/** 字幕设置（写进 script.subtitles）：和默认值一样的项不写。下次排时间线后生效，已出的结果标为需重做 */
export async function setSubtitles(id, body) {
  if (busyOf(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再改', 409);
  const v = body && typeof body === 'object' ? body : {};
  const errors = validateSubtitles(v);
  if (errors.length) throw new ServiceError('INVALID_SUBTITLES', errors.join('；'), 400, { errors });
  const script = readScript(id);
  const merged = subtitleSettings({ subtitles: { ...(script.subtitles || {}), ...v } });
  const def = subtitleSettings({});
  const diff = Object.fromEntries(Object.entries(merged).filter(([k, x]) => x !== def[k]));
  if (Object.keys(diff).length) script.subtitles = diff; else delete script.subtitles;
  saveScript(id, script);
  // 字幕设置写进时间线，所以马上重排（台词和配音没变时不需要配音）
  try { makeTimeline(id); } catch { /* 还有句子没配音：下次渲染前会先配音再排 */ }
  return getStoryboard(id);
}

/** 切换分镜的画幅：当前画幅的各级状态、成片收进 alt，换出另一种画幅的（没出过的就是待做） */
export async function setFormat(id, format) {
  if (!BOARD_FORMATS.includes(format)) throw new ServiceError('INVALID_FORMAT', 'format 只能是 ' + BOARD_FORMATS.join(' / '), 400);
  if (busyOf(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再切换画幅', 409);
  const { board } = await loadBoard(id);
  const cur = fmtOf(board);
  if (cur === format) return getStoryboard(id);
  const alt = board.alt || {};
  alt[cur] = { composed: board.composed || null, levels: Object.fromEntries(board.shots.map((s) => [s.id, s.levels])) };
  const next = alt[format] || { composed: null, levels: {} };
  for (const s of board.shots) s.levels = next.levels?.[s.id] || todo();
  board.composed = next.composed || null;
  delete alt[format];
  board.alt = alt;
  board.format = format;
  writeBoard(id, board);
  return getStoryboard(id);
}

// ---------- 镜头编辑：拆分、合并、移动、加/删台词（2026-12-09） ----------
// 改的是分镜和 script.json。镜头文件（scene/episodes/<集>/shots/*.js）的划分不会自动跟着变：
// 记下 codeSync，页面提示让 AI 更新画面代码；AI 改了代码（场景指纹变了）提示自动消失。

const LINE_ID_RE = /^[a-z][a-z0-9_]{0,15}$/;
function editedShot(s) {
  s.revision = nextRevision(s);
  for (const l of LEVELS) if (s.levels[l].state !== 'todo') s.levels[l] = { ...s.levels[l], state: 'stale', reason: 'edited' };
}
async function editBoard(id, fn, kind, done = null) {
  if (busyOf(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再改', 409);
  const { board, ctx } = await loadBoard(id);
  const script = readScript(id);
  const touched = fn(board, script, ctx) || [];
  validateOrder(board, script);
  // 合并或删掉的镜头：另一种画幅里它的旧结果也删掉，免得以后同名的新镜头接上旧结果
  for (const alt of Object.values(board.alt || {})) for (const sid of Object.keys(alt?.levels || {})) if (!board.shots.some((s) => s.id === sid)) delete alt.levels[sid];
  saveScript(id, script);
  board.revision += 1;
  if (board.composed) board.composed = composedStale(board.composed);
  // 还没有画面代码的分集不用提示“画面代码要跟上”（2026-12-21）
  if (kind && ctx.hasCode !== false) {
    const old = board.codeSync, all = [...new Set([...(old?.shots || []), ...(old?.removed || []), ...touched])];
    const exists = (x) => board.shots.some((s) => s.id === x);
    board.codeSync = { at: now(), kind, kinds: [...new Set([...(old ? old.kinds || [old.kind] : []), kind])], scene: ctx.scene, shots: all.filter(exists), removed: all.filter((x) => !exists(x)) };
  }
  writeBoard(id, board);
  done?.();
  return getStoryboard(id);
}
/** 镜头的台词按顺序正好覆盖脚本（每段内） */
function validateOrder(board, script) {
  const order = script.segments.flatMap((s) => s.lines.map((l) => l.id));
  const flat = board.shots.flatMap((s) => s.lineIds);
  if (JSON.stringify(order) !== JSON.stringify(flat)) throw new ServiceError('INVALID_SHOTS', '镜头和脚本台词顺序对不上', 500);
}
function findShot(board, shotId) {
  const i = board.shots.findIndex((s) => s.id === shotId);
  if (i < 0) throw new ServiceError('SHOT_NOT_FOUND', '镜头不存在：' + shotId, 404);
  return i;
}
/** taken：另外不能用的编号（删掉的镜头可能还留着画面代码文件，新镜头不能接上它） */
function freeShotId(board, segment, taken = []) {
  const used = new Set([...board.shots.map((s) => s.id), ...taken]);
  let n = 1 + Math.max(0, ...board.shots.filter((s) => s.segment === segment).map((s) => Number(/-(\d+)$/.exec(s.id)?.[1] || 0)));
  while (used.has(segment + '-' + n)) n++;
  return segment + '-' + n;
}
/** 没用过的台词编号；配音清单里还留着的也算用过（删掉的句子可能有录音，新句子不能接上它）（2026-12-21） */
function freeLineId(id, script, prefix) {
  const used = new Set([...script.segments.flatMap((s) => s.lines.map((l) => l.id)), ...Object.keys(readJson(path.join(episodeDir(id), LAYOUT.manifest), {}))]);
  let n = 1 + Math.max(0, ...script.segments.flatMap((s) => s.lines).map((l) => (l.id.startsWith(prefix) ? Number(/^\d+$/.exec(l.id.slice(prefix.length))?.[0] || 0) : 0)));
  while (used.has(prefix + n)) n++;
  return prefix + n;
}
const linesById = (script) => Object.fromEntries(script.segments.flatMap((s) => s.lines).map((l) => [l.id, l]));
/**
 * 按镜头顺序重排脚本里的台词。老分集的脚本仍分段（画面代码按段落取时刻），镜头的 segment 记着它在哪一段；
 * 一个镜头都没有的段落从脚本里去掉，返回去掉的段落。
 */
function syncScript(script, board) {
  const by = linesById(script);
  for (const seg of script.segments) seg.lines = board.shots.filter((s) => s.segment === seg.id).flatMap((s) => s.lineIds).map((x) => by[x]).filter(Boolean);
  const empty = script.segments.filter((s) => !s.lines.length).map(({ lines, ...s }) => s);
  script.segments = script.segments.filter((s) => s.lines.length);
  return empty;
}

/** 从 at 这句起拆成一个新镜头（新镜头在后面，沿用画面说明、机位、角色和素材） */
export function splitShot(id, shotId, at) {
  return editBoard(id, (board) => {
    const i = findShot(board, shotId);
    const old = board.shots[i];
    const k = old.lineIds.indexOf(at);
    if (k <= 0) throw new ServiceError('INVALID_SPLIT', '只能从镜头的第 2 句及以后拆分', 400);
    const nid = freeShotId(board, old.segment);
    const neu = { ...structuredClone(old), id: nid, title: old.title && (old.title + ' ·2').slice(0, 60), lineIds: old.lineIds.slice(k), revision: 1, levels: todo(), notes: [] };
    delete neu.seen;
    old.lineIds = old.lineIds.slice(0, k);
    editedShot(old);
    board.shots.splice(i + 1, 0, neu);
    return [old.id, nid];
  }, 'split');
}
/** 和后一个镜头合并 */
export function mergeShot(id, shotId) {
  return editBoard(id, (board, script) => {
    const i = findShot(board, shotId);
    const a = board.shots[i], b = board.shots[i + 1];
    if (!b) throw new ServiceError('INVALID_MERGE', '后面没有镜头可以合并', 400);
    a.lineIds = [...a.lineIds, ...b.lineIds];
    a.notes = [...(a.notes || []), ...(b.notes || [])];
    for (const x of b.assets || []) if (!a.assets.some((y) => assetKey(y) === assetKey(x))) a.assets.push(x);
    a.cast = [...new Set([...(a.cast || []), ...(b.cast || [])])];
    editedShot(a);
    board.shots.splice(i + 1, 1);
    syncScript(script, board);
    return [a.id, b.id];
  }, 'merge');
}
/** 和前/后一个镜头换位置（脚本里的台词顺序跟着变） */
export function moveShot(id, shotId, dir) {
  return editBoard(id, (board, script) => {
    const i = findShot(board, shotId);
    const j = i + (dir < 0 ? -1 : 1);
    const a = board.shots[i], b = board.shots[j];
    if (!b) throw new ServiceError('INVALID_MOVE', dir < 0 ? '已经是第一个镜头' : '已经是最后一个镜头', 400);
    board.shots[i] = b; board.shots[j] = a;
    // 老分集：段落跟着位置走，不会因为换位置少掉一段
    [a.segment, b.segment] = [b.segment, a.segment];
    editedShot(a); editedShot(b);
    syncScript(script, board);
    return [a.id, b.id];
  }, 'move');
}
/** 在镜头里加一句台词（after 之后；不给时加在镜头最后） */
export function addLine(id, shotId, body) {
  const tts = String(body?.tts ?? '').trim();
  if (!tts || tts.length > 300) throw new ServiceError('INVALID_LINE', '台词 1–300 字', 400);
  return editBoard(id, (board, script) => {
    const i = findShot(board, shotId);
    const shot = board.shots[i];
    const after = body?.after && shot.lineIds.includes(body.after) ? body.after : shot.lineIds[shot.lineIds.length - 1];
    const prefix = /^[a-z]+/.exec(shot.lineIds[0])?.[0] || 'l';
    const lid = freeLineId(id, script, prefix);
    if (!LINE_ID_RE.test(lid)) throw new ServiceError('INVALID_LINE', '生成的句子编号不合规：' + lid, 500);
    const seg = script.segments.find((x) => x.id === shot.segment);
    seg.lines.splice(seg.lines.findIndex((l) => l.id === after) + 1, 0, { id: lid, tts, sub: String(body?.sub ?? tts).slice(0, 300) });
    shot.lineIds.splice(shot.lineIds.indexOf(after) + 1, 0, lid);
    editedShot(shot);
    return [];
  }, null);
}
/** 删掉镜头里的一句（镜头至少留一句） */
export function deleteLine(id, shotId, lineId) {
  return editBoard(id, (board, script) => {
    const shot = board.shots[findShot(board, shotId)];
    if (!shot.lineIds.includes(lineId)) throw new ServiceError('INVALID_LINE', '台词 ' + lineId + ' 不属于镜头 ' + shotId, 400);
    if (shot.lineIds.length < 2) throw new ServiceError('LAST_LINE', '镜头至少要留一句台词；要去掉整个镜头请先和相邻镜头合并', 400);
    shot.lineIds = shot.lineIds.filter((x) => x !== lineId);
    const seg = script.segments.find((x) => x.id === shot.segment);
    seg.lines = seg.lines.filter((l) => l.id !== lineId);
    editedShot(shot);
    return [];
  }, null);
}
// ---------- 增加、删除镜头，改镜头数（2026-12-21） ----------
// 每个镜头至少有一句台词，所以新镜头带一句占位旁白。

/** 空白镜头：台词还是占位句，画面说明没写过，没有批注，也没出过任何结果 */
function isBlankShot(board, s, lines) {
  return s.lineIds.every((x) => isPlaceholder(lines[x]?.tts)) && ['', OLD_VISUAL].includes((s.visual || '').trim()) && !s.notes?.length && noResult(board, s);
}
/** 在 board.shots 的第 at 个位置插入一个空白镜头；near 是相邻镜头，出场角色和机位跟着它。返回新镜头 id */
function insertBlank(id, ctx, board, script, near, at, text = null, title = null) {
  const segment = near.segment;
  const sid = freeShotId(board, segment, Object.keys(ctx.sceneShots?.shots || {}));
  const tts = text || placeholderText(script.lang);
  const line = { id: freeLineId(id, script, /^[a-z]+/.exec(near.lineIds[0])?.[0] || 's'), tts, sub: tts };
  // 整集都没有旁白的片子（每句写 hold 秒数）：新镜头也不配音，先占 2 秒
  if (script.segments.every((s) => s.lines.every(silentLine))) line.hold = 2;
  script.segments.find((s) => s.id === segment).lines.push(line);
  const cast = [...(near.cast?.length ? near.cast : board.brief?.cast || [])];
  board.shots.splice(at, 0, {
    id: sid, title: (title || '').slice(0, 60), segment, lineIds: [line.id],
    visual: '', camera: near.camera || '', cast, assets: [], revision: 1, levels: todo(), notes: []
  });
  syncScript(script, board);
  return sid;
}
const countLimit = (n) => { if (n > SHOT_COUNT_MAX) throw new ServiceError('INVALID_SHOT_COUNT', '一集最多 ' + SHOT_COUNT_MAX + ' 个镜头', 400); };

/** 加空白镜头：after / before 某个镜头，都不给就放最后。count 1–20；title、tts 只在加 1 个时用 */
export function addShots(id, body) {
  const b = body || {};
  const count = b.count ?? 1;
  if (!Number.isInteger(count) || count < 1 || count > 20) throw new ServiceError('INVALID_SHOT_COUNT', '一次加 1–20 个镜头', 400);
  if (b.after != null && b.before != null) throw new ServiceError('INVALID_SHOTS', 'after、before 只能给一个', 400);
  const tts = b.tts == null ? null : String(b.tts).trim();
  if (tts !== null && (!tts || tts.length > 300)) throw new ServiceError('INVALID_LINE', '台词 1–300 字', 400);
  const title = b.title == null ? null : String(b.title).trim();
  return editBoard(id, (board, script, ctx) => {
    countLimit(board.shots.length + count);
    const i = b.after != null || b.before != null ? findShot(board, String(b.after ?? b.before)) : board.shots.length - 1;
    const near = board.shots[i], at = b.before != null ? i : i + 1;
    return Array.from({ length: count }, (_, k) => insertBlank(id, ctx, board, script, near, at + k, count === 1 ? tts : null, count === 1 ? title : null));
  }, 'add');
}

/** 从 board 和 script 里去掉这些镜头，返回留底记录 */
function takeShots(board, script, ids) {
  const by = linesById(script);
  const taken = ids.map((x) => { const i = findShot(board, x); return { index: i, blank: isBlankShot(board, board.shots[i], by), shot: board.shots[i], lines: board.shots[i].lineIds.map((l) => by[l]).filter(Boolean) }; }).sort((a, b) => a.index - b.index);
  const drop = new Set(ids);
  board.shots = board.shots.filter((s) => !drop.has(s.id));
  return { taken, segments: syncScript(script, board) };
}
/** 删掉的镜头留底：说明、台词写进 deleted.json，渲染结果目录移过去。同名新镜头不会接上旧文件 */
function trashShots(id, { taken, segments }) {
  const relDir = SHOT_TRASH_DIR + '/' + now().replace(/[:.]/g, '-') + '-' + id;
  const abs = path.join(DATA_ROOT, ...relDir.split('/'));
  const dirs = taken.map(({ shot }) => shot.id).filter((x) => fs.existsSync(shotDir(id, x)));
  // 空白镜头没有内容可留
  if (!dirs.length && taken.every((t) => t.blank)) return null;
  fs.mkdirSync(abs, { recursive: true });
  // 分镜和脚本已经改好：某个文件夹移不走时留在原处，不让整个操作报错
  const files = dirs.filter((x) => { try { fs.renameSync(shotDir(id, x), path.join(abs, x)); return true; } catch { return false; } });
  writeJson(path.join(abs, 'deleted.json'), { episode: id, deletedAt: now(), shots: taken, segments, files, restore: '在分镜处理页加一个镜头，再把这里的台词和画面说明抄回去；files 里的文件夹是原来的渲染结果' });
  return 'data/video-studio/' + relDir;
}

/** 删除镜头（连同台词）。至少留一个镜头 */
export async function deleteShots(id, list) {
  const ids = [...new Set((Array.isArray(list) ? list : []).map(String))];
  if (!ids.length) throw new ServiceError('INVALID_SHOTS', 'shots 至少需要一个镜头 id', 400);
  let removed = null, trash = null;
  const board = await editBoard(id, (b, script) => {
    ids.forEach((x) => findShot(b, x));
    if (ids.length >= b.shots.length) throw new ServiceError('LAST_SHOT', '一集至少要留一个镜头', 409);
    removed = takeShots(b, script, ids);
    return ids;
  }, 'delete', () => { trash = trashShots(id, removed); });
  return { ...board, deleted: { shots: ids, trash } };
}

/**
 * 把镜头数改成 count。变多：在最后加空白镜头。变少：先从后往前去掉空白镜头，不够再从最后去掉；
 * 要动到已有内容的镜头时返回 409 SHOTS_HAVE_CONTENT 并列出会删哪些（detail.shots），
 * 调用方确认后把这些 id 原样放进 confirm 再调一次
 */
export async function setShotCount(id, body) {
  const count = needShotCount(body?.count);
  const { board: cur, ctx } = await loadBoard(id);
  const diff = count - cur.shots.length;
  if (!diff) return view(id, cur, ctx);
  if (diff > 0) return editBoard(id, (board, script, c) => Array.from({ length: count - board.shots.length }, () => insertBlank(id, c, board, script, board.shots.at(-1), board.shots.length)), 'add');
  const plan = cur.shots.map((s, i) => ({ id: s.id, no: i + 1, title: shotTitle(s, ctx.lines, ctx.script.lang), blank: isBlankShot(cur, s, ctx.lines) }));
  const back = [...plan].reverse();
  const ids = [...back.filter((s) => s.blank), ...back.filter((s) => !s.blank)].slice(0, -diff).map((s) => s.id);
  const hit = plan.filter((s) => ids.includes(s.id));
  const confirmed = Array.isArray(body?.confirm) && JSON.stringify([...body.confirm].map(String).sort()) === JSON.stringify([...ids].sort());
  if (hit.some((s) => !s.blank) && !confirmed) throw new ServiceError('SHOTS_HAVE_CONTENT', '要减到 ' + count + ' 个，会删掉 ' + hit.length + ' 个镜头，其中有已经写好内容的：' + hit.map((s) => s.no + ' ' + s.title).join('、'), 409, { shots: hit });
  return deleteShots(id, ids);
}

export async function dismissCodeSync(id) {
  const { board } = await loadBoard(id);
  delete board.codeSync;
  writeBoard(id, board);
  return getStoryboard(id);
}

// ---------- 配音设置（2026-12-09） ----------
const EMOTION_RE = /^[a-z]{2,20}$/;
function cleanVoice(v, partial = true) {
  const out = {};
  if (v?.voice_id != null && v.voice_id !== '') { if (typeof v.voice_id !== 'string' || v.voice_id.length > 100) throw new ServiceError('INVALID_VOICE', 'voice_id 不超过 100 字', 400); out.voice_id = v.voice_id.trim(); }
  if (v?.speed != null && v.speed !== '') { const n = Number(v.speed); if (!(n >= 0.5 && n <= 2)) throw new ServiceError('INVALID_VOICE', '语速要在 0.5–2 之间', 400); out.speed = Math.round(n * 100) / 100; }
  if (v?.emotion != null && v.emotion !== '') { if (!EMOTION_RE.test(v.emotion)) throw new ServiceError('INVALID_VOICE', '情绪不对：' + v.emotion, 400); out.emotion = v.emotion; }
  if (!partial && !out.voice_id) throw new ServiceError('INVALID_VOICE', '全集音色必须有 voice_id', 400);
  return out;
}
/** 一句台词的配音设置：speed / emotion / voice_id / speaker，空字符串或 null 表示跟随角色或全集 */
export async function setLineVoice(id, lineId, body) {
  if (busyOf(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再改', 409);
  const script = readScript(id);
  const line = script.segments.flatMap((s) => s.lines).find((l) => l.id === lineId);
  if (!line) throw new ServiceError('INVALID_LINE', '脚本里没有这句：' + lineId, 404);
  const v = cleanVoice(body);
  for (const k of ['voice_id', 'speed', 'emotion']) { if (k in (body || {})) { if (v[k] == null) delete line[k]; else line[k] = v[k]; } }
  if ('speaker' in (body || {})) { if (!body.speaker) delete line.speaker; else if (isActorName(body.speaker)) line.speaker = body.speaker; else throw new ServiceError('INVALID_VOICE', '说话角色要 1–' + ACTOR_MAX + ' 个字，不含引号和括号', 400); }
  saveScript(id, script);
  return getStoryboard(id);
}
/** 全集音色（voice）和各角色音色（voices） */
export async function setEpisodeVoice(id, body) {
  if (busyOf(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再改', 409);
  const script = readScript(id);
  if (body?.voice) script.voice = cleanVoice(body.voice, false);
  if (body?.voices && typeof body.voices === 'object') {
    const voices = {};
    for (const [k, v] of Object.entries(body.voices)) { if (!isActorName(k)) throw new ServiceError('INVALID_VOICE', '角色名不对：' + k, 400); const c = cleanVoice(v); if (Object.keys(c).length) voices[k] = c; }
    if (Object.keys(voices).length) script.voices = voices; else delete script.voices;
  }
  saveScript(id, script);
  return getStoryboard(id);
}
/**
 * 一键切换音色（2026-12-17，TASK-20261217-003）：只改设置，不配音、不扣费。
 * 不给 lines：整集每句都用这个音色（全集 voice_id 换掉，删每句和各角色的 voice_id，语速情绪保留）。
 * 给 lines：这几句用这个音色；和本来跟随的音色（角色 > 全集）相同时删掉这句的 voice_id，继续跟随。
 */
export async function applyVoice(id, body) {
  if (busyOf(id)) throw new ServiceError('STORYBOARD_BUSY', '这一集正在渲染，请等它结束再改', 409);
  const voiceId = typeof body?.voice_id === 'string' ? body.voice_id.trim() : '';
  if (!voiceId || voiceId.length > 100) throw new ServiceError('INVALID_VOICE', 'voice_id 必填，不超过 100 字', 400);
  const script = readScript(id);
  const all = script.segments.flatMap((s) => s.lines);
  if (body?.lines == null) {
    script.voice = { ...(script.voice || {}), voice_id: voiceId };
    for (const l of all) delete l.voice_id;
    if (script.voices && typeof script.voices === 'object') {
      const voices = {};
      for (const [k, v] of Object.entries(script.voices)) { const { voice_id, ...rest } = v || {}; if (Object.keys(rest).length) voices[k] = rest; }
      if (Object.keys(voices).length) script.voices = voices; else delete script.voices;
    }
  } else {
    const ids = Array.isArray(body.lines) ? [...new Set(body.lines.filter((x) => typeof x === 'string'))] : [];
    if (!ids.length || ids.length > 500 || ids.length !== body.lines.length) throw new ServiceError('INVALID_LINE', 'lines 要是 1–500 个不重复的句子编号', 400);
    const byId = new Map(all.map((l) => [l.id, l]));
    const missing = ids.filter((x) => !byId.has(x));
    if (missing.length) throw new ServiceError('INVALID_LINE', '脚本里没有这些句子：' + missing.join('、'), 404, { missing });
    for (const lid of ids) {
      const l = byId.get(lid);
      const inherited = (l.speaker && script.voices?.[l.speaker]?.voice_id) || script.voice?.voice_id;
      if (voiceId === inherited) delete l.voice_id; else l.voice_id = voiceId;
    }
  }
  saveScript(id, script);
  return getStoryboard(id);
}
// ---------- 重配方案与进度（2026-12-17，TASK-20261217-004） ----------
// 预计秒数：克隆按本机实测（每句约 2.5 秒 + 每字约 0.13 秒，40 字以后每字约 0.03 秒）；MiniMax 每句约 1.5 秒 + 每字 0.02 秒
const estLine = (it) => +(it.provider === 'clone' ? 2.5 + 0.13 * Math.min(it.chars, 40) + 0.03 * Math.max(0, it.chars - 40) : 1.5 + 0.02 * it.chars).toFixed(1);

/** 重配方案：要配哪些句子、走克隆还是 MiniMax、要不要加载模型、预计用时、配完后哪些镜头要重做。只读，不扣费 */
export async function revoicePlan(id, body) {
  const script = readScript(id);
  const all = script.segments.flatMap((s) => s.lines);
  let lines = null;
  if (body?.lines != null) {
    const ids = Array.isArray(body.lines) ? [...new Set(body.lines.filter((x) => typeof x === 'string'))] : [];
    if (!ids.length || ids.length > 500 || ids.length !== body.lines.length) throw new ServiceError('INVALID_LINE', 'lines 要是 1–500 个不重复的句子编号', 400);
    const known = new Set(all.map((l) => l.id));
    const missing = ids.filter((x) => !known.has(x));
    if (missing.length) throw new ServiceError('INVALID_LINE', '脚本里没有这些句子：' + missing.join('、'), 404, { missing });
    lines = ids;
  }
  let voiceId = null;
  if (body?.voice_id != null && body.voice_id !== '') {
    voiceId = typeof body.voice_id === 'string' ? body.voice_id.trim() : '';
    if (!voiceId || voiceId.length > 100) throw new ServiceError('INVALID_VOICE', 'voice_id 要 1–100 字', 400);
  }
  if (body?.force != null && typeof body.force !== 'boolean') throw new ServiceError('INVALID_FORCE', 'force 只能是 true 或 false', 400);
  const force = body?.force ?? (!!lines && !voiceId);
  if (force && !lines) throw new ServiceError('INVALID_FORCE', '整集只配需要配的句子；要全部重配请列出 lines', 400);
  const vp = await callPeer('video-voice', 'POST', '/plan', { episodeDir: rel(episodeDir(id)), only: lines, force: force ? lines : [], voice_id: voiceId, detail: true });
  const board = readBoard(id);
  const shotOf = new Map((board?.shots || []).flatMap((s) => s.lineIds.map((lid) => [lid, s.id])));
  const items = (vp.items || []).map((it) => ({ id: it.id, shot: shotOf.get(it.id) || null, text: it.text, chars: it.chars, voice_id: it.voice_id, provider: it.provider, reason: it.reason, est: estLine(it) }));
  const clone = items.filter((x) => x.provider === 'clone');
  const paid = items.filter((x) => x.provider === 'minimax');
  let engine = null;
  if (clone.length) {
    try {
      const st = await callPeer('voice-clone', 'GET', '/status', null, 5000);
      const w = st.worker || {};
      engine = { installed: st.engine ? !!st.engine.ready : null, loaded: w.state === 'ready' || w.state === 'busy', state: w.state || null, loadSeconds: w.loadSeconds ?? null };
    } catch { engine = { installed: null, loaded: false, state: null, loadSeconds: null }; }
  }
  const loadEst = engine && !engine.loaded ? Math.round(engine.loadSeconds || 20) : 0;
  const synthEst = +items.reduce((a, x) => a + x.est, 0).toFixed(1);
  // 配完后要重做：这些句子所在、已经出过预览或正式的镜头（静帧是草稿，不受配音影响）
  const touched = new Set(items.map((x) => x.shot).filter(Boolean));
  const impact = { shots: (board?.shots || []).filter((s) => touched.has(s.id)).map((s) => ({ id: s.id, levels: ['preview', 'final'].filter((l) => s.levels?.[l] && s.levels[l].state !== 'todo') })).filter((x) => x.levels.length), stills: false };
  return {
    episode: id, scope: lines ? 'lines' : 'episode', voice_id: voiceId, force,
    items, total: items.length,
    clone: { lines: clone.length, chars: clone.reduce((a, x) => a + x.chars, 0) },
    paid: { lines: paid.length, chars: paid.reduce((a, x) => a + x.chars, 0), configured: !!vp.configured },
    skipped: vp.skipped || { recording: 0, same: 0 },
    engine,
    steps: [
      { key: 'apply', state: voiceId ? 'todo' : 'skip', est: 0 },
      { key: 'load', state: loadEst ? 'todo' : 'skip', est: loadEst },
      { key: 'synth', state: items.length ? 'todo' : 'skip', est: synthEst, n: items.length },
      { key: 'timeline', state: items.length ? 'todo' : 'skip', est: items.length ? 1 : 0 }
    ],
    impact,
    est: Math.round(loadEst + synthEst + (items.length ? 1 : 0))
  };
}

/**
 * 任务：按方案重配，然后重排时间线。进度 phase：load（加载克隆模型）/ synth（逐句合成，current 为正在合成的句子）/ timeline。
 * 这一集还有别的句子没配音时不排正式时间线（渲染预览时会先配音再排），任务不算失败。
 */
export async function revoiceJob(id, plan, ctx) {
  const ids = plan.items.map((x) => x.id);
  const total = ids.length;
  // 方案里要加载模型时先显示“加载”，配音服务发现模型已在就会直接报 synth
  let last = { phase: plan.steps.find((x) => x.key === 'load')?.state === 'todo' ? 'load' : 'synth', done: 0, total, current: null, finished: [] };
  const report = (p) => { last = { ...last, ...p }; ctx.progress(last); };
  ctx.log('重配方案：' + total + ' 句' + (plan.clone.lines ? '，克隆音色 ' + plan.clone.lines + ' 句（本机，免费）' : '') + (plan.paid.lines ? '，MiniMax ' + plan.paid.lines + ' 句（约 ' + plan.paid.chars + ' 字，扣费）' : '')
    + (plan.skipped.same ? '；' + plan.skipped.same + ' 句已是最新，跳过' : '') + (plan.skipped.recording ? '；保留 ' + plan.skipped.recording + ' 句录音' : '') + (plan.voice_id ? '；音色已换成 ' + plan.voice_id : ''));
  let synthesized = 0;
  if (total) {
    report({});
    const sub = { ...ctx, progress: (p) => { if (p?.stage) report({ phase: p.stage === 'loading' ? 'load' : 'synth', done: p.done ?? 0, total: p.total ?? total, current: p.current ?? null, finished: p.finished || last.finished }); } };
    // 逐句进度要跟得上：比普通渲染轮询得勤一些
    const r = await peerJob('video-voice', '/jobs/synthesize', { episodeDir: rel(episodeDir(id)), only: ids, force: plan.force ? ids : [] }, sub, '配音', { pollMs: 700 });
    synthesized = r?.synthesized ?? 0;
  }
  let timeline = null, pending = 0;
  if (total) {
    report({ phase: 'timeline', current: null, done: synthesized });
    try { const tl = makeTimeline(id); timeline = { duration: tl.duration }; ctx.log('时间线已更新：' + tl.duration + ' 秒'); }
    catch (error) {
      if (error.code !== 'VOICE_MISSING') throw error;
      pending = error.detail?.missing?.length || 0;
      ctx.log('还有 ' + pending + ' 句没配音，正式时间线等渲染预览时再排（静帧不受影响）');
    }
  }
  report({ phase: 'done', current: null });
  return { lines: ids, synthesized, timeline, pending, impact: plan.impact };
}

// ---------- 审阅批注（2026-12-09） ----------
// 批注挂在镜头上：{ id, level, t（镜头内秒数）, text, at, done, image（shots/<镜头>/notes/<id>.jpg） }
export async function addNote(id, shotId, body) {
  const { board } = await loadBoard(id);
  const shot = board.shots[findShot(board, shotId)];
  const text = String(body?.text ?? '').trim();
  if (!text || text.length > 1000) throw new ServiceError('INVALID_NOTE', '批注 1–1000 字', 400);
  const level = LEVELS.includes(body?.level) ? body.level : 'preview';
  const t = body?.t != null && body.t !== '' && Number.isFinite(Number(body.t)) ? Math.max(0, Math.round(Number(body.t) * 100) / 100) : null;
  const nid = crypto.randomUUID().slice(0, 8);
  let image = null;
  const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(body?.image || ''));
  if (m) {
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 3 * 1024 * 1024) throw new ServiceError('INVALID_NOTE', '截图超过 3 MB', 413);
    const f = path.join(shotDir(id, shotId), 'notes', nid + (m[1] === 'png' ? '.png' : '.jpg'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
    image = path.relative(episodeDir(id), f).split(path.sep).join('/');
  }
  shot.notes = [...(shot.notes || []), { id: nid, level, t, text, at: now(), done: false, image }];
  writeBoard(id, board);
  return getStoryboard(id);
}
export async function patchNote(id, shotId, noteId, body) {
  const { board } = await loadBoard(id);
  const shot = board.shots[findShot(board, shotId)];
  const n = (shot.notes || []).find((x) => x.id === noteId);
  if (!n) throw new ServiceError('NOTE_NOT_FOUND', '批注不存在：' + noteId, 404);
  if (typeof body?.done === 'boolean') n.done = body.done;
  if (typeof body?.text === 'string' && body.text.trim()) n.text = body.text.trim().slice(0, 1000);
  writeBoard(id, board);
  return getStoryboard(id);
}
export async function deleteNote(id, shotId, noteId) {
  const { board } = await loadBoard(id);
  const shot = board.shots[findShot(board, shotId)];
  const n = (shot.notes || []).find((x) => x.id === noteId);
  if (!n) throw new ServiceError('NOTE_NOT_FOUND', '批注不存在：' + noteId, 404);
  if (n.image) fs.rmSync(path.join(episodeDir(id), n.image), { force: true });
  shot.notes = shot.notes.filter((x) => x.id !== noteId);
  writeBoard(id, board);
  return getStoryboard(id);
}
