// 分镜工作流的数据结构与数据源接口。
// 前端阶段用 storyboard-demo.ts 的本地演示数据源；后端阶段换成调用 /api/video/storyboards 的实现，页面不用改。

export const LEVELS = ['stills', 'preview', 'final'] as const;
export type Level = typeof LEVELS[number];
/** todo 未做 · rendering 渲染中 · ready 已出待审 · approved 已通过 · stale 内容改了需要重做 */
export type LevelState = 'todo' | 'rendering' | 'ready' | 'approved' | 'stale';

/** start：整集时间（秒）；audio：这句配音的地址（还没配音时没有） */
/** speed/emotion/voice_id/speaker：这句自己的配音设置（null 跟随角色或全集）；source：现在的配音是 AI 还是用户录音 */
export interface ShotLine {
  id: string; tts: string; sub: string; sub2?: string; dur?: number; start?: number; audio?: string;
  speed?: number | null; emotion?: string | null; voice_id?: string | null; speaker?: string | null;
  source?: 'ai' | 'recording' | null; hasAiBackup?: boolean;
}
/** 审阅批注：t 是镜头内秒数，image 是截下来的那一帧 */
export interface ShotNote { id: string; level: Level; t: number | null; text: string; at: string; done: boolean; image: string | null; imageFile?: string | null }
/** 镜头里响的一段配乐：start/end 是整集时间（截到镜头内），offset 是镜头里这一刻在原曲里的位置；fadeIn/fadeOut：这段在镜头里淡入/淡出（交叉淡化） */
/** library：素材库已有；new：需要新建（AI 建模后进入素材库） */
/** media：本集的外部素材，name 是文件名；名称、备注看外部素材列表 */
export interface ShotAsset { name: string; label: string; state: 'library' | 'new' | 'media' }

export type LevelOutput =
  | { kind: 'stills'; files: string[] }
  | { kind: 'video'; url: string; start: number; end: number; width: number; height: number; fps: number; music?: 'current' | 'old' | 'none' };

/** prev：重渲之前的那一版，用来对比 */
export interface ShotLevel { state: LevelState; at?: string; output?: LevelOutput; reason?: string; prev?: { at?: string; output: LevelOutput } }

export interface Shot {
  id: string;
  title: string;
  lines: ShotLine[];
  /** 画面描述：这个镜头里发生什么 */
  visual: string;
  camera: string;
  /** 出场角色：素材名；还没做出来的角色是它的名字 */
  cast: string[];
  assets: ShotAsset[];
  /** 镜头里响的配乐段（没有配乐时为空） */
  levels: Record<Level, ShotLevel>;
  notes?: ShotNote[];
  /** false：这个镜头还没有画面代码 */
  hasCode?: boolean;
  /** true：空白镜头，台词还是占位句、没写画面、没出过结果 */
  blank?: boolean;
  /** 每次保存加 1 */
  revision: number;
  /** 在整集中的时间（秒），由配音时长决定 */
  start: number;
  end: number;
}

/** 字幕设置：burn 烧进画面；size 字号倍数；position 位置；outline 描边；box 半透明底条；bilingual 双语（第二行是 sub2） */
export interface SubtitleSettings { burn: boolean; size: number; position: 'bottom' | 'raised' | 'top'; outline: 'none' | 'thin' | 'normal' | 'thick'; box: boolean; bilingual: boolean }

/** minutes 为 0 表示不限时长；cast：本集角色，新镜头默认用它们 */
export interface Brief { topic: string; audience: string; minutes: number; notes: string; cast: string[] }
/** 片头显示什么：系列名称、第几集、本季集数（0 不画进度点）、片头秒数（0 没有片头），加上句间停顿秒数 */
export interface Intro { name: string; total: number; episode: number; seconds: number; gap: number }
export type BriefPatch = Partial<Brief> & { intro?: Partial<Intro> };

export interface Storyboard {
  episode: string;
  title: string;
  brief: Brief;
  intro: Intro;
  style: string;
  revision: number;
  /** 分镜现在按哪种画幅工作；formats：两种画幅各自的进度 */
  format?: 'landscape' | 'portrait';
  formats?: Record<'landscape' | 'portrait', { approved: number; stills: number; composed: LevelState | null }>;
  subtitles?: SubtitleSettings;
  shots: Shot[];
  composed: { state: LevelState; at?: string; url?: string; reason?: string; verify?: { ok: boolean; passed: number; total: number } } | null;
  /** 配乐：configured 有没有配乐；approx 摆放是估算（铺底还没按当前配乐生成）；outdated 还是旧配乐的试听片段数 */
  /** mode：single 全集一首（track 曲名，passes 循环遍数）· chain 多段接力（cues 段数） */
  music?: { configured: boolean; approx: boolean; mode: 'single' | 'chain' | null; track: string | null; passes: number | null; cues: number; crossfade: number | null; outdated: number };
  voice?: { voice_id: string; speed?: number; emotion?: string } | null;
  voices?: Record<string, { voice_id?: string; speed?: number; emotion?: string }>;
  /** 拆分/合并/移动/增加/删除过镜头，画面代码还没跟上：提示让 AI 更新。kinds：累计做过哪几种；removed：已经没有了的镜头 */
  codeSync?: { at: string; shots: string[]; removed?: string[]; kind: string; kinds?: string[] } | null;
  /** 脚本改过、时间线还没重排：镜头时间是上次的 */
  timelineStale?: boolean;
  /** true：演示数据，渲染结果不是真实按镜头生成的 */
  demo: boolean;
}

export interface ShotRef { episode: string; title: string; shot: string; /** 第几个镜头 */ no: number; shotTitle: string; levels: Record<Level, LevelState> }

/** 保存镜头时只带改过的字段；lines 只带改过的句子 */
export interface ShotPatch { title?: string; visual?: string; camera?: string; cast?: string[]; assets?: ShotAsset[]; lines?: { id: string; tts: string; sub: string; sub2?: string }[] }

export interface StoryboardSource {
  load(episode: string): Promise<Storyboard>;
  saveBrief(episode: string, brief: BriefPatch): Promise<Storyboard>;
  /** 保存一个镜头里改过的字段；改了内容的级别会变成 stale，改回原样会恢复 */
  saveShot(episode: string, shot: string, patch: ShotPatch): Promise<Storyboard>;
  /** 渲染一个镜头的一个级别 */
  renderShot(episode: string, shot: string, level: Level): Promise<Storyboard>;
  /** 渲染这一级里所有可渲染、尚未出结果或已过期的镜头 */
  renderLevel(episode: string, level: Level, onProgress?: (done: number, total: number, step?: string) => void): Promise<Storyboard>;
  approve(episode: string, shot: string, level: Level): Promise<Storyboard>;
  approveLevel(episode: string, level: Level): Promise<Storyboard>;
  compose(episode: string): Promise<Storyboard>;
  /** 配乐换了：只给试听片段重新混音（不重渲画面，审核状态不变） */
  remix(episode: string): Promise<Storyboard>;
  /** 镜头代码（只读查看） */
  shotCode(episode: string, shot: string): Promise<{ path: string; code: string }>;
  /** 哪些分集、哪些镜头用到了这个素材 */
  assetImpact(asset: string): Promise<ShotRef[]>;
  /** 重新生成分镜（演示：按规则从脚本重建） */
  reset(episode: string): Promise<Storyboard>;
}

/** 这一级能不能渲染：静帧随时可以；预览要静帧通过；正式要预览通过 */
export function canRender(shot: Shot, level: Level): boolean {
  if (shot.levels[level].state === 'rendering') return false;
  if (level === 'stills') return true;
  const prev: Level = level === 'preview' ? 'stills' : 'preview';
  return shot.levels[prev].state === 'approved';
}

export function needsWork(s: LevelState) { return s === 'todo' || s === 'stale'; }

export function levelSummary(sb: Storyboard, level: Level) {
  const c = { todo: 0, rendering: 0, ready: 0, approved: 0, stale: 0 } as Record<LevelState, number>;
  for (const s of sb.shots) c[s.levels[level].state]++;
  return { ...c, total: sb.shots.length };
}

export function canCompose(sb: Storyboard) {
  return sb.shots.length > 0 && sb.shots.every((s) => s.levels.final.state === 'approved');
}

/** 改镜头内容时，已出的结果都要重做 */
export function staleLevels(shot: Shot, reason: string): Shot {
  const levels = { ...shot.levels };
  for (const l of LEVELS) if (levels[l].state !== 'todo') levels[l] = { ...levels[l], state: 'stale', reason };
  return { ...shot, levels };
}
