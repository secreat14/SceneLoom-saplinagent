// ai视频工作台的前端 API：经 Agent 同源代理 /api/video/* 访问 video-studio（接口见 backend/video-studio/CONTRACT.md）。
export type FormatId = 'landscape' | 'portrait';
import type { SubtitleSettings } from './storyboard';
export type Step = 'voice' | 'timeline' | 'render' | 'compose' | 'verify';

export interface FormatStatus {
  renderedFrames: number; frames: number; renderStale: boolean; renderedStyle: string | null;
  video: { file: string; bytes: number; mtime: number; source: 'pipeline' | 'storyboard' | null } | null;
  verify: { ok: boolean; at: string; passed: number; total: number } | null;
}
export interface EpisodeStatus {
  id: string; episode: number | null; title: string; lines: number; voiced: number; hasCode: boolean | null; style: string;
  timeline: { duration: number; frames: number; segments: { id: string; label: string; start: number; end: number }[]; stale: boolean } | null;
  formats: Record<FormatId, FormatStatus>;
}
export interface Job {
  id: string; kind: string; state: 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted';
  progress: { step?: string; frame?: number; frames?: number; segment?: number; segments?: number; msPerFrame?: number; done?: number; total?: number;
    /** 重配任务（2026-12-17）：load 加载克隆模型 / synth 逐句合成 / timeline 重排时间线 / done */
    phase?: string; current?: string | null; finished?: { id: string; dur: number; provider: string }[] } | null;
  log: string[]; result: any; error: { code: string; message: string } | null; input: any;
  createdAt?: string; finishedAt?: string | null; dismissed?: boolean;
}
/** 上次保存的抽帧预览；stale 为生成后变了的那一项（没变为 null） */
export interface SavedStills { format: FormatId; files: string[]; times: number[]; width: number | null; height: number | null; at: string | null; stale: 'timeline' | 'style' | 'subtitles' | 'code' | null }
/** 重配方案（2026-12-17，TASK-20261217-004；POST /storyboards/:id/revoice/plan） */
export interface RevoiceItem { id: string; shot: string | null; text: string; chars: number; voice_id: string | null; provider: 'clone' | 'minimax'; reason: string; est: number }
export interface RevoicePlan {
  episode: string; scope: 'lines' | 'episode'; voice_id: string | null; force: boolean; items: RevoiceItem[]; total: number;
  clone: { lines: number; chars: number }; paid: { lines: number; chars: number; configured: boolean }; skipped: { recording: number; same: number };
  engine: { installed: boolean | null; loaded: boolean; state: string | null; loadSeconds: number | null } | null;
  steps: { key: 'apply' | 'load' | 'synth' | 'timeline'; state: 'todo' | 'skip'; est: number; n?: number }[];
  impact: { shots: { id: string; levels: ('preview' | 'final')[] }[]; stills: false }; est: number;
}
export type RevoiceBody = { lines?: string[]; voice_id?: string; force?: boolean };
export interface VoicePlan { lines: number; todo: number; chars: number; ids: string[]; configured: boolean; provider: string; clone?: number; paid?: number; paidChars?: number }
/** 声音克隆（2026-12-16，接口见 backend/voice-clone/CONTRACT.md；经 video-studio 的 /voice-clone/* 转发） */
export interface CloneProfile {
  id: string; name: string; note: string; text: string; createdAt: string; updatedAt: string;
  reference: { file: string; dur: number; originalName: string; at: string } | null;
  /** 写文字 → 录音 → 可以生成 → 已生成（文字和录音固定，不再改；只有这时能试听和配音） */
  voiceId: string; stage: 'script' | 'record' | 'generate' | 'fixed'; fixedAt: string | null; mode: 'ultimate' | null;
}
export interface CloneWorker { state: 'stopped' | 'loading' | 'ready' | 'busy' | 'error' | 'stopping'; device: string | null; sampleRate: number | null; loadSeconds: number | null; loadedAt: string | null; lastError: { code: string; message: string } | null; queued: number; idleMinutes: number }
export interface CloneStatus {
  engine: { name: string; license: string; installed: boolean; ready: boolean; packages: { voxcpm: string | null; torch: string | null }; model: { name: string; repo: string; sources: { id: string; label: string; page: string }[]; ready: boolean; revision: string | null; bytes: number; downloaded: number; dir: string }; tools: { python: boolean; uv: boolean } | null };
  worker: CloneWorker; install: Job | null; limits: { textMax: number; speedMin: number; speedMax: number };
}
export interface UsageMonth { ttsCalls: number; ttsChars: number; ttsSeconds: number; musicCalls: number; musicSeconds: number }
export interface VoiceUsage { month: string; current: UsageMonth; months: Record<string, UsageMonth>; recent: { at: string; kind: 'tts' | 'music'; chars: number; seconds: number; episode: string | null }[] }
export interface StudioOptions { cast: string[]; cameras: string[]; audiences: string[]; voices: string[]; series: string[] }
export interface VoiceConfig {
  provider: string; region: string; model: string; configured: boolean;
  regions: Record<string, { label: string; base: string; verified: boolean }>; models: string[]; emotions: string[];
}
export interface StyleSummary { id: string; name: string; description: string; base: string | null; builtin: boolean; updatedAt: string | null; swatch: string[] }
export interface StyleValues {
  palette: Record<string, string>;
  light: { hemi?: { sky?: string; ground?: string; intensity?: number }; key?: { color?: string; intensity?: number }; fill?: { color?: string; intensity?: number } };
  font: { family?: string };
  subtitle: { size?: number; primary?: string; outline?: string; outlineWidth?: number };
}
export interface StyleDef extends Partial<StyleValues> { id: string; name: string; description?: string; base?: string; builtin?: boolean; updatedAt?: string }
export interface AssetItem { name: string; label: string; className: string; file: string | null; bytes: number | null }
export interface Snapshot { id: string; kind: 'manual' | 'auto' | 'backup'; note: string; createdAt: string; packHash: string; files: number; bytes: number; thumbs?: boolean }
/** 素材快照（2026-12-11）：一个素材自己的源文件，每个素材最多保留 10 份 */
export interface AssetSnap {
  id: string; asset: string; label?: string; file: string; sha256: string; bytes: number; lock: string | null; shared: string[];
  kind: 'auto' | 'before-ai' | 'backup' | 'manual'; note: string; createdAt: string; thumb: string | null; same?: boolean;
}
export interface AssetSnapList { asset: string; keep: number; current: { file: string; sha256: string; bytes: number; shared: string[] } | null; snapshots: AssetSnap[] }
export interface AssetRedo { asset: string; job: Job | null; running: { id: string; asset: string; progress: (Job['progress'] & { episode?: string; episodeIndex?: number; episodes?: number }) | null } | null }
export interface AssetCatalog {
  assets: AssetItem[]; files: { file: string; bytes: number; registered: boolean }[]; groups: Record<string, string>;
  thumbs: { style: string; updatedAt: string | null; stale: boolean; items: Record<string, { file: string; sha256: string }> };
  packHash: string; latestSnapshot: Snapshot | null; savedCurrent: boolean;
}
export interface MusicTrack { file: string; name: string; duration: number | null; size: number; at: string; url: string; current: boolean; generated: boolean; source: 'library' | 'episode'; usedBy?: string[] }
/** 默认音色（2026-12-17）：新建分集用的旁白音色 */
export interface VoiceDefault { voice: { voice_id: string; speed?: number; emotion?: string }; builtin: { voice_id: string; speed?: number; emotion?: string }; custom: boolean; label: string | null; at: string | null }
/** 外部素材（2026-12-17）：用户导入的实拍视频、照片、录音或其他文件 */
export type MediaKind = 'video' | 'image' | 'audio' | 'other';
export interface MediaItem {
  name: string; file: string; kind: MediaKind; ext: string; size: number; label: string; note: string; original: string; addedAt: string; updatedAt: string | null;
  duration: number | null; width: number | null; height: number | null; videoCodec: string | null; audioCodec: string | null; inline: boolean; url: string; path: string;
  /** 照片和视频的缩略图；没有时为 null */
  thumb?: string | null;
}
export interface MediaList { episode: string; items: MediaItem[]; maxBytes: number; totalBytes: number }
export interface EpisodeMusic {
  episode: string; videoDuration: number | null; mode: 'single' | 'chain' | 'none'; track: string | null;
  trim: { from: number; to: number | null; loopFrom: number | null } | null; library: string; settings: { crossfade: number; bedLufs: number; fadeOut: number };
  tracks: MusicTrack[]; bed: { url: string; duration: number; passes: number | null; seams: [number, number][] } | null;
  prompt: string; model: string; lastGenerate: { ok: boolean; file?: string; duration?: number; code?: string; message?: string; at: string } | null;
}
/** 分集分组（2026-12-11）：用户自建，一个分集最多属于一个分组；不在分组里的是“未分组” */
export interface EpisodeGroup { id: string; name: string; episodes: string[]; createdAt: string | null; updatedAt: string | null }
export interface EpisodeGroups { groups: EpisodeGroup[]; ungrouped: string[] }
export interface Overview {
  episodes: EpisodeStatus[]; styles: StyleSummary[]; formats: { id: FormatId; label: string; width: number; height: number }[];
  services: { render: any; voice: any; compose: any; library: any }; jobs: Job[];
  episodeGroups?: EpisodeGroups;
}

export class VideoApiError extends Error {
  constructor(public code: string, message: string, public detail?: any) { super(message); }
}

async function call<T>(method: string, route: string, body?: unknown): Promise<T> {
  const res = await fetch('/api/video' + route, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new VideoApiError(data?.error?.code || 'HTTP_' + res.status, data?.error?.message || res.statusText, data?.error?.detail);
  return data as T;
}

/** 原样上传一个文件（请求体就是文件内容） */
async function upload<T>(route: string, file: File): Promise<T> {
  const res = await fetch('/api/video' + route, { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new VideoApiError(data?.error?.code || 'HTTP_' + res.status, data?.error?.message || res.statusText, data?.error?.detail);
  return data as T;
}
/** 大文件上传：用 XMLHttpRequest 拿到上传进度（fetch 没有上传进度）；abort 可取消 */
function uploadProgress<T>(route: string, file: File, onProgress?: (loaded: number, total: number) => void): { promise: Promise<T>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<T>((resolve, reject) => {
    xhr.open('POST', '/api/video' + route);
    xhr.setRequestHeader('content-type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded, e.total); };
    xhr.onload = () => {
      let data: any = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch { data = {}; }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as T);
      else reject(new VideoApiError(data?.error?.code || 'HTTP_' + xhr.status, data?.error?.message || xhr.statusText, data?.error?.detail));
    };
    xhr.onerror = () => reject(new VideoApiError('NETWORK', 'network error'));
    xhr.onabort = () => reject(new VideoApiError('UPLOAD_ABORTED', 'aborted'));
    xhr.send(file);
  });
  return { promise, abort: () => xhr.abort() };
}
const sbr = (id: string, rest = '') => '/storyboards/' + id + rest;
const vc = (rest: string) => '/voice-clone' + rest;
const enc = encodeURIComponent;
export interface VoiceSetting { voice_id?: string | null; speed?: number | null; emotion?: string | null }

export const api = {
  overview: () => call<Overview>('GET', '/overview'),
  episode: (id: string) => call<{ script: any; status: EpisodeStatus }>('GET', '/episodes/' + id),
  /** shots：镜头数；episode（片头上的第几集）不给时后端自动取没用过的最小号（2026-12-21） */
  /** like：沿用哪一集的风格、片头、字幕设置、观众和角色；brief：大纲里已经写好的内容 */
  create: (b: { id: string; title: string; shots?: number; episode?: number; lang?: string; like?: string; brief?: Record<string, unknown> }) => call<EpisodeStatus>('POST', '/episodes', b),
  /** 输入框的候选项：已有分集里用过的内容 */
  options: () => call<StudioOptions>('GET', '/options'),
  sbApplyCast: (id: string) => call<any>('POST', '/storyboards/' + id + '/cast/apply', {}),
  // 分集分组（接口见 CONTRACT.md“分集分组与检索”）；检索只在前端做
  groups: () => call<EpisodeGroups>('GET', '/episode-groups'),
  createGroup: (name: string, episodes?: string[]) => call<EpisodeGroups & { group: EpisodeGroup }>('POST', '/episode-groups', episodes?.length ? { name, episodes } : { name }),
  renameGroup: (id: string, name: string) => call<EpisodeGroups & { group: EpisodeGroup }>('PATCH', '/episode-groups/' + encodeURIComponent(id), { name }),
  deleteGroup: (id: string) => call<EpisodeGroups & { deleted: string }>('DELETE', '/episode-groups/' + encodeURIComponent(id)),
  assignGroup: (episodes: string[], group: string | null) => call<EpisodeGroups>('PUT', '/episode-groups/assign', { episodes, group }),
  // 拖动排序：放进 group（null 为未分组）的 before 前面，before 为空放到末尾；分组整体重排
  moveEpisodes: (episodes: string[], group: string | null, before: string | null) => call<EpisodeGroups>('PUT', '/episode-groups/move', { episodes, group, before }),
  orderGroups: (groups: string[]) => call<EpisodeGroups>('PUT', '/episode-groups/order', { groups }),
  // 分集改名（只改标题）与删除（整集移到回收站，不是永久删除）；接口见 CONTRACT.md“分集改名与删除”
  renameEpisode: (id: string, title: string) => call<EpisodeStatus>('PATCH', '/episodes/' + encodeURIComponent(id), { title }),
  deleteEpisode: (id: string) => call<{ deleted: string; title: string; trash: string; scene: string[]; episodeGroups: EpisodeGroups }>('DELETE', '/episodes/' + encodeURIComponent(id)),
  saveScript: (id: string, script: unknown) => call<EpisodeStatus>('PUT', '/episodes/' + id + '/script', script),
  run: (id: string, format: FormatId, steps: Step[]) => call<Job>('POST', '/episodes/' + id + '/run', { format, steps }),
  stills: (id: string, format: FormatId, times: number[]) => call<Job>('POST', '/episodes/' + id + '/stills', { format, times, scale: 0.4 }),
  savedStills: (id: string, format: FormatId) => call<SavedStills>('GET', '/episodes/' + id + '/stills?format=' + format),
  lint: (id: string) => call<{ ok: boolean; results: { name: string; ok: boolean; detail: string }[] }>('POST', '/episodes/' + id + '/lint'),
  job: (id: string, peer?: string) => call<Job>('GET', '/jobs/' + id + (peer ? '?peer=' + peer : '')),
  cancel: (id: string, peer?: string) => call<Job>('POST', '/jobs/' + id + '/cancel' + (peer ? '?peer=' + peer : '')),
  jobs: (episode: string, limit = 10) => call<{ jobs: Job[] }>('GET', '/jobs?episode=' + encodeURIComponent(episode) + '&limit=' + limit),
  retryJob: (id: string) => call<Job>('POST', '/jobs/' + id + '/retry'),
  dismissJob: (id: string) => call<Job>('POST', '/jobs/' + id + '/dismiss'),
  voicePlan: (id: string) => call<VoicePlan>('GET', '/episodes/' + id + '/voice-plan'),
  voiceUsage: () => call<VoiceUsage>('GET', '/voice/usage'),
  setStyle: (id: string, style: string) => call<EpisodeStatus>('PUT', '/episodes/' + id + '/style', { style }),
  // 风格库
  styles: () => call<{ styles: StyleSummary[]; defaultId: string; paletteKeys: string[] }>('GET', '/library/styles'),
  style: (id: string) => call<{ style: StyleDef; resolved: StyleValues }>('GET', '/library/styles/' + id),
  saveStyle: (id: string, def: Omit<StyleDef, 'id'>) => call<{ style: StyleDef; resolved: StyleValues }>('PUT', '/library/styles/' + id, def),
  duplicateStyle: (id: string, b: { id: string; name: string }) => call<{ style: StyleDef }>('POST', '/library/styles/' + id + '/duplicate', b),
  deleteStyle: (id: string) => call<{ deleted: string }>('DELETE', '/library/styles/' + id),
  // 素材库
  assets: (style: string) => call<AssetCatalog>('GET', '/library/assets?style=' + encodeURIComponent(style)),
  thumbnails: (style: string) => call<Job>('POST', '/library/jobs/thumbnails', { style }),
  assetSnaps: (name: string) => call<AssetSnapList>('GET', '/library/assets/' + encodeURIComponent(name) + '/snapshots'),
  saveAssetSnap: (name: string, note: string, kind: 'before-ai' | 'manual' = 'manual') => call<{ skipped: boolean; snapshot: AssetSnap }>('POST', '/library/assets/' + encodeURIComponent(name) + '/snapshots', { note, kind }),
  assetSnap: (name: string, id: string) => call<{ snapshot: AssetSnap; content: string; same: boolean }>('GET', '/library/assets/' + encodeURIComponent(name) + '/snapshots/' + id),
  restoreAssetSnap: (name: string, id: string) => call<{ restoredFrom: string; backup: string; backupSkipped: boolean }>('POST', '/library/assets/' + encodeURIComponent(name) + '/snapshots/' + id + '/restore'),
  deleteAssetSnap: (name: string, id: string) => call<{ deleted: string }>('DELETE', '/library/assets/' + encodeURIComponent(name) + '/snapshots/' + id),
  libraryFile: (rel: string) => '/api/video/library/files/' + rel.split('/').map(encodeURIComponent).join('/'),
  sourceUrl: (rel: string) => '/api/video/episodes/' + rel.split('/')[1] + '/files/' + rel.split('/').slice(2).map(encodeURIComponent).join('/'),
  check: (updateLock = false) => call<Job & { peer: string }>('POST', '/check', { updateLock }),
  voiceConfig: () => call<VoiceConfig>('GET', '/voice/config'),
  voiceDefault: () => call<VoiceDefault>('GET', '/voice/default'),
  setVoiceDefault: (voice: VoiceSetting | null, label?: string) => call<VoiceDefault>('PUT', '/voice/default', voice ? { voice, ...(label ? { label } : {}) } : { voice: null }),
  saveVoice: (b: { region?: string; model?: string; apiKey?: string }) => call<VoiceConfig>('PUT', '/voice/config', b),
  deleteVoiceKey: () => call<VoiceConfig>('DELETE', '/voice/config'),
  // 分镜（剪辑页）：数据结构见 storyboard.ts
  storyboard: (id: string) => call<any>('GET', '/storyboards/' + id),
  storyboardReset: (id: string) => call<any>('POST', '/storyboards/' + id + '/reset'),
  storyboardBrief: (id: string, b: unknown) => call<any>('PUT', '/storyboards/' + id + '/brief', b),
  storyboardShot: (id: string, shot: string, b: unknown) => call<any>('PUT', '/storyboards/' + id + '/shots/' + shot, b),
  storyboardShotCode: (id: string, shot: string) => call<{ path: string; code: string }>('GET', '/storyboards/' + id + '/shots/' + shot + '/code'),
  storyboardRenderShot: (id: string, shot: string, level: string) => call<Job>('POST', '/storyboards/' + id + '/shots/' + shot + '/render', { level }),
  storyboardRenderLevel: (id: string, level: string) => call<Job>('POST', '/storyboards/' + id + '/render', { level }),
  storyboardApprove: (id: string, shot: string | null, level: string) => call<any>('POST', '/storyboards/' + id + (shot ? '/shots/' + shot : '') + '/approve', { level }),
  storyboardCompose: (id: string) => call<Job>('POST', '/storyboards/' + id + '/compose'),
  storyboardRemix: (id: string) => call<Job>('POST', '/storyboards/' + id + '/remix'),
  // 镜头编辑：拆分、合并、调整顺序、加减台词（都写回脚本，返回新的分镜）
  // 增加、删除镜头，改镜头数（2026-12-21）。confirm：要删掉有内容的镜头时，带上后端列出的那些 id
  sbAddShots: (id: string, b: { after?: string; before?: string; count?: number }) => call<any>('POST', sbr(id, '/shots'), b),
  sbDeleteShots: (id: string, shots: string[]) => call<any>('POST', sbr(id, '/shots/delete'), { shots }),
  sbShotCount: (id: string, count: number, confirm?: string[]) => call<any>('PUT', sbr(id, '/shot-count'), { count, ...(confirm ? { confirm } : {}) }),
  sbSplit: (id: string, shot: string, at: string) => call<any>('POST', sbr(id, '/shots/' + shot + '/split'), { at }),
  sbMerge: (id: string, shot: string) => call<any>('POST', sbr(id, '/shots/' + shot + '/merge')),
  sbMove: (id: string, shot: string, dir: -1 | 1) => call<any>('POST', sbr(id, '/shots/' + shot + '/move'), { dir }),
  sbAddLine: (id: string, shot: string, b: { tts: string; sub?: string; after?: string }) => call<any>('POST', sbr(id, '/shots/' + shot + '/lines'), b),
  sbDeleteLine: (id: string, shot: string, line: string) => call<any>('DELETE', sbr(id, '/shots/' + shot + '/lines/' + enc(line))),
  sbDismissCodeSync: (id: string) => call<any>('POST', sbr(id, '/code-sync/dismiss')),
  // 画幅、字幕设置、复查画面（代码改了但画面没变的结果恢复审核状态）
  sbFormat: (id: string, format: FormatId) => call<any>('PUT', sbr(id, '/format'), { format }),
  sbSubtitles: (id: string, b: Partial<SubtitleSettings>) => call<any>('PUT', sbr(id, '/subtitles'), b),
  sbRecheck: (id: string) => call<Job>('POST', sbr(id, '/recheck')),
  // 审阅批注（image：data:image/jpeg;base64,…）
  sbAddNote: (id: string, shot: string, b: { level: string; t: number | null; text: string; image?: string | null }) => call<any>('POST', sbr(id, '/shots/' + shot + '/notes'), b),
  sbPatchNote: (id: string, shot: string, note: string, b: { done?: boolean; text?: string }) => call<any>('PATCH', sbr(id, '/shots/' + shot + '/notes/' + note), b),
  sbDeleteNote: (id: string, shot: string, note: string) => call<any>('DELETE', sbr(id, '/shots/' + shot + '/notes/' + note)),
  // 配音设置：一句、全集与各角色；只重配几句（扣费）；上传自己的录音
  sbLineVoice: (id: string, line: string, b: VoiceSetting & { speaker?: string | null }) => call<any>('PUT', sbr(id, '/lines/' + enc(line) + '/voice'), b),
  sbEpisodeVoice: (id: string, b: { voice?: VoiceSetting; voices?: Record<string, VoiceSetting> }) => call<any>('PUT', sbr(id, '/voice'), b),
  /** 一键切换音色（2026-12-17）：不给 lines 是整集（含单独设了音色的句子和角色），给 lines 是这几句；只改设置不配音 */
  sbApplyVoice: (id: string, b: { voice_id: string; lines?: string[] }) => call<any>('POST', sbr(id, '/voice/apply'), b),
  sbRevoicePlan: (id: string, b: RevoiceBody) => call<RevoicePlan>('POST', sbr(id, '/revoice/plan'), b),
  sbRevoice: (id: string, b: RevoiceBody) => call<Job>('POST', sbr(id, '/revoice'), b),
  sbUploadRecording: (id: string, line: string, file: File) => upload<{ line: string; dur: number; provider: string }>(sbr(id, '/lines/' + enc(line) + '/recording?name=' + enc(file.name)), file),
  sbDeleteRecording: (id: string, line: string) => call<{ restored: boolean }>('DELETE', sbr(id, '/lines/' + enc(line) + '/recording')),
  // 整集配乐页
  music: (id: string) => call<EpisodeMusic>('GET', '/storyboards/' + id + '/music'),
  musicSetTrack: (id: string, track: string | null, from?: number) => call<EpisodeMusic>('PUT', '/storyboards/' + id + '/music', from == null ? { track } : { track, from }),
  musicPeaks: (id: string, file: string) => call<{ file: string; duration: number; peaks: number[] }>('GET', '/storyboards/' + id + '/music/peaks?file=' + encodeURIComponent(file)),
  musicUpload: (file: File) => upload<MusicTrack>('/music/library?name=' + encodeURIComponent(file.name), file),
  musicLibrary: () => call<{ library: string; tracks: MusicTrack[] }>('GET', '/music/library'),
  musicDelete: (name: string) => call<{ deleted: string; trash: string }>('DELETE', '/music/library/' + encodeURIComponent(name)),
  musicGenerate: (id: string, prompt: string, use: boolean) => call<Job>('POST', '/storyboards/' + id + '/music/generate', { prompt, use }),
  assetImpact: (name: string) => call<{ asset: string; refs: any[] }>('GET', '/asset-impact/' + encodeURIComponent(name)),
  assetRedo: (name: string) => call<AssetRedo>('GET', '/asset-impact/' + encodeURIComponent(name) + '/redo'),
  startAssetRedo: (name: string) => call<Job & { queued?: boolean }>('POST', '/asset-impact/' + encodeURIComponent(name) + '/redo'),
  // 声音克隆：引擎状态与安装、音色档案、参考音、试听（任务在 voice-clone 上，轮询时 peer 用 'voice-clone'）
  cloneStatus: () => call<CloneStatus>('GET', vc('/status')),
  cloneInstall: () => call<Job>('POST', vc('/engine/install')),
  cloneLoad: () => call<Job>('POST', vc('/engine/start')),
  cloneUnload: () => call<{ worker: CloneWorker }>('POST', vc('/engine/stop')),
  cloneProfiles: () => call<{ profiles: CloneProfile[] }>('GET', vc('/profiles')),
  cloneCreate: (b: { name: string; note?: string }) => call<CloneProfile>('POST', vc('/profiles'), b),
  cloneUpdate: (id: string, b: { name?: string; note?: string; text?: string }) => call<CloneProfile>('PATCH', vc('/profiles/' + enc(id)), b),
  cloneGenerate: (id: string) => call<CloneProfile>('POST', vc('/profiles/' + enc(id) + '/generate')),
  cloneDelete: (id: string) => call<{ deleted: string; trash: string }>('DELETE', vc('/profiles/' + enc(id))),
  cloneUploadReference: (id: string, file: File) => upload<CloneProfile>(vc('/profiles/' + enc(id) + '/reference?name=' + enc(file.name)), file),
  cloneReferenceUrl: (id: string, v = '') => '/api/video' + vc('/profiles/' + enc(id) + '/reference') + (v ? '?v=' + enc(v) : ''),
  cloneSpeak: (b: { profile: string; text: string; speed?: number }) => call<Job>('POST', vc('/jobs/speak'), b),
  cloneOutputUrl: (file: string) => '/api/video' + vc('/outputs/' + enc(file)),
  // 外部素材（接口见 CONTRACT.md“外部素材”）
  media: (id: string) => call<MediaList>('GET', '/episodes/' + enc(id) + '/media'),
  mediaUpload: (id: string, file: File, onProgress?: (loaded: number, total: number) => void) => uploadProgress<MediaItem>('/episodes/' + enc(id) + '/media?name=' + enc(file.name), file, onProgress),
  mediaUpdate: (id: string, name: string, b: { label?: string; note?: string }) => call<MediaItem>('PATCH', '/episodes/' + enc(id) + '/media/' + enc(name), b),
  mediaDelete: (id: string, name: string) => call<{ deleted: string; trash: string }>('DELETE', '/episodes/' + enc(id) + '/media/' + enc(name)),
  fileUrl: (id: string, rel: string, download = false) => '/api/video/episodes/' + id + '/files/' + rel.split('/').map(encodeURIComponent).join('/') + (download ? '?download=1' : '')
};
