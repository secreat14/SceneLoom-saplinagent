// 前端阶段的演示数据源：分镜存在浏览器 localStorage，按真实脚本 + 时间轴 + 素材库生成。
// 静帧调用真实渲染服务（按镜头中点取一帧）；预览/正式/成片借用已出成片的对应时间段，仅用于演示流程。
import { api, type AssetItem } from './api';
import {
  LEVELS, canRender, needsWork, staleLevels,
  type Brief, type Level, type Shot, type ShotAsset, type ShotLevel, type ShotRef, type Storyboard, type StoryboardSource
} from './storyboard';

const KEY = 'tv-storyboard-demo:';
/** 素材库里没有、需要新建的道具（演示“没有就自建”） */
const NEW_PROPS: [string, string, string][] = [
  ['风扇', 'fan', '风扇'], ['鼠标', 'mouse', '鼠标'], ['硬盘', 'disk', '硬盘'], ['内存', 'memory', '内存条'],
  ['规则', 'rulebook', '规则手册'], ['网络', 'network', '网线'], ['电', 'power', '电源'], ['数字', 'digits', '数字牌']
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const todo = (): Record<Level, ShotLevel> => ({ stills: { state: 'todo' }, preview: { state: 'todo' }, final: { state: 'todo' } });

function read(ep: string): Storyboard | null {
  try { const raw = localStorage.getItem(KEY + ep); return raw ? JSON.parse(raw) as Storyboard : null; } catch { return null; }
}
function write(sb: Storyboard) { localStorage.setItem(KEY + sb.episode, JSON.stringify(sb)); return sb; }
function allBoards(): Storyboard[] {
  const out: Storyboard[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith(KEY)) { const sb = read(k.slice(KEY.length)); if (sb) out.push(sb); }
  }
  return out;
}

/** 每段按 2–3 句一组切成镜头（避免最后剩 1 句） */
function chunk<T>(xs: T[]): T[][] {
  const out: T[][] = []; let i = 0;
  while (i < xs.length) { const left = xs.length - i; const n = left === 4 ? 2 : Math.min(3, left); out.push(xs.slice(i, i + n)); i += n; }
  return out;
}

async function build(ep: string): Promise<Storyboard> {
  const [{ script, status }, timeline, catalog] = await Promise.all([
    api.episode(ep),
    fetch('/api/video/episodes/' + encodeURIComponent(ep) + '/timeline').then((r) => r.ok ? r.json() : null).catch(() => null),
    api.assets('classroom-warm').catch(() => null)
  ]);
  const lib: AssetItem[] = catalog?.assets || [];
  const tl: Record<string, { start: number; end: number; dur: number }> = timeline?.lines || {};
  const segTimes: Record<string, { start: number; end: number }> = Object.fromEntries((timeline?.segments || []).map((s: any) => [s.id, s]));
  const shots: Shot[] = [];
  for (const seg of script.segments as { id: string; label: string; lines: { id: string; tts: string; sub: string }[] }[]) {
    const groups = chunk(seg.lines);
    groups.forEach((lines, gi) => {
      const text = lines.map((l) => l.tts).join('');
      const assets: ShotAsset[] = lib.filter((a) => text.includes(a.label)).map((a) => ({ name: a.name, label: a.label, state: 'library' as const }));
      for (const [word, name, label] of NEW_PROPS) if (text.includes(word) && !assets.some((a) => a.name === name)) assets.push({ name, label, state: 'new' });
      const first = tl[lines[0].id]; const next = groups[gi + 1]?.[0];
      const st = segTimes[seg.id];
      const start = gi === 0 ? st?.start ?? first?.start ?? 0 : first?.start ?? 0;
      const end = next ? tl[next.id]?.start ?? start : st?.end ?? tl[lines[lines.length - 1].id]?.end ?? start;
      shots.push({
        id: seg.id + '-' + (gi + 1),
        title: lines[0].sub.slice(0, 14),
        lines: lines.map((l) => ({ id: l.id, tts: l.tts, sub: l.sub, dur: tl[l.id]?.dur })),
        visual: '',
        camera: '',
        cast: [],
        assets,
        levels: todo(),
        revision: 1,
        start: Math.round(start * 100) / 100,
        end: Math.round(end * 100) / 100
      });
    });
  }
  return write({
    episode: ep,
    title: script.title,
    brief: { topic: script.title, audience: '', minutes: 0, notes: '', cast: [] },
    intro: { name: '', total: 0, episode: script.episode, seconds: 2.6, gap: script.gap ?? 0.35 },
    style: status.style,
    revision: 1,
    shots,
    composed: null,
    demo: true
  });
}

async function waitJob(id: string, peer: string) {
  for (;;) {
    const j = await api.job(id, peer);
    if (j.state !== 'running') return j;
    await sleep(1200);
  }
}

function setLevel(sb: Storyboard, shotId: string, level: Level, patch: Partial<ShotLevel>): Storyboard {
  return { ...sb, shots: sb.shots.map((s) => s.id === shotId ? { ...s, levels: { ...s.levels, [level]: { ...s.levels[level], ...patch } } } : s) };
}

/** 后面的级别依赖前面：重做一级时，它之后已出的级别过期 */
function invalidateAfter(sb: Storyboard, shotId: string, level: Level): Storyboard {
  let out = sb;
  for (const l of LEVELS.slice(LEVELS.indexOf(level) + 1)) {
    const s = out.shots.find((x) => x.id === shotId)!;
    if (s.levels[l].state !== 'todo') out = setLevel(out, shotId, l, { state: 'stale', reason: 'upstream' });
  }
  return out.composed ? { ...out, composed: { ...out.composed, state: 'stale' } } : out;
}

async function videoUrl(ep: string) {
  const { status } = await api.episode(ep);
  const v = status.formats.landscape?.video;
  return v ? api.sourceUrl(v.file) + '?v=' + Math.round(v.mtime) : null;
}

/** 正在渲染的分集（本页面内） */
const rendering = new Set<string>();

async function render(ep: string, shotId: string, level: Level): Promise<Storyboard> {
  rendering.add(ep);
  try { return await renderOne(ep, shotId, level); } finally { rendering.delete(ep); }
}

async function renderOne(ep: string, shotId: string, level: Level): Promise<Storyboard> {
  let sb = read(ep) || await build(ep);
  const shot = sb.shots.find((s) => s.id === shotId);
  if (!shot) throw new Error('shot not found: ' + shotId);
  if (!canRender(shot, level)) throw new Error(level === 'preview' ? 'STILLS_NOT_APPROVED' : 'PREVIEW_NOT_APPROVED');
  write(setLevel(sb, shotId, level, { state: 'rendering' }));
  try {
    let output: ShotLevel['output'];
    if (level === 'stills') {
      const mid = (shot.start + shot.end) / 2;
      const times = [shot.start + 0.4, mid, Math.max(shot.start, shot.end - 0.4)].map((t) => Math.round(t * 100) / 100);
      const job = await waitJob((await api.stills(ep, 'landscape', times)).id, 'video-render');
      if (job.state !== 'done') throw new Error(job.error?.message || job.state);
      output = { kind: 'stills', files: job.result.files };
    } else {
      await sleep(level === 'preview' ? 900 : 1600);
      const url = await videoUrl(ep);
      if (!url) throw new Error('NO_VIDEO');
      output = level === 'preview'
        ? { kind: 'video', url, start: shot.start, end: shot.end, width: 854, height: 480, fps: 15 }
        : { kind: 'video', url, start: shot.start, end: shot.end, width: 1920, height: 1080, fps: 30 };
    }
    sb = read(ep)!;
    sb = setLevel(sb, shotId, level, { state: 'ready', at: now(), output, reason: undefined });
    return write(invalidateAfter(sb, shotId, level));
  } catch (e) {
    write(setLevel(read(ep)!, shotId, level, { state: shot.levels[level].state === 'rendering' ? 'todo' : shot.levels[level].state, reason: String((e as Error).message || e) }));
    throw e;
  }
}

function shotCode(sb: Storyboard, s: Shot) {
  const assets = [...s.cast, ...s.assets.map((a) => a.name)];
  let t = 0;
  const beats = s.lines.map((l) => { const at = t; t += (l.dur || 3) + 0.35; return `  // ${at.toFixed(2)}s  ${l.sub}\n  tl.at(${at.toFixed(2)}, () => say(${JSON.stringify(l.id)}));`; }).join('\n');
  return `// 演示：后端阶段由 AI 为每个镜头生成真实代码，这里按分镜内容示意结构。
// 镜头用本地时间（从 0 开始），共享外壳负责主持人、机位、片头和字幕。
export const shot = {
  id: ${JSON.stringify(s.id)},
  camera: ${JSON.stringify(s.camera)},
  uses: ${JSON.stringify(assets)},
  revision: ${s.revision}
};

export default function build({ stage, hosts, cameras, assets, tl, say }) {
  cameras.use(${JSON.stringify(s.camera)});
${s.assets.map((a) => `  const ${a.name.replace(/\W/g, '_')} = ${a.state === 'new' ? `assets.create(${JSON.stringify(a.name)}) /* 新建素材 */` : `assets.get(${JSON.stringify(a.name)})`};`).join('\n')}
  // 画面：${s.visual}
${beats}
}
// 分集 ${sb.episode} · 修订 ${sb.revision}
`;
}

export const demoSource: StoryboardSource = {
  async load(ep) {
    const sb = read(ep);
    if (!sb) return build(ep);
    // 页面刷新会打断演示渲染：把卡住的“渲染中”还原
    if (!rendering.has(ep) && sb.shots.some((s) => LEVELS.some((l) => s.levels[l].state === 'rendering'))) {
      for (const s of sb.shots) for (const l of LEVELS) if (s.levels[l].state === 'rendering') s.levels[l] = { ...s.levels[l], state: s.levels[l].output ? 'stale' : 'todo', reason: 'interrupted' };
      if (sb.composed?.state === 'rendering') sb.composed = null;
      return write(sb);
    }
    return sb;
  },
  async reset(ep) { localStorage.removeItem(KEY + ep); return build(ep); },
  async saveBrief(ep, patch) { const sb = read(ep) || await build(ep); const { intro, ...brief } = patch; return write({ ...sb, brief: { ...sb.brief, ...brief }, intro: { ...sb.intro, ...intro }, revision: sb.revision + 1 }); },
  async saveShot(ep, shotId, patch) {
    const sb = read(ep) || await build(ep);
    const old = sb.shots.find((s) => s.id === shotId);
    if (!old) throw new Error('shot not found: ' + shotId);
    const { lines, ...rest } = patch;
    const shot: Shot = { ...old, ...rest, lines: old.lines.map((l) => ({ ...l, ...lines?.find((x) => x.id === l.id) })) };
    const changed = JSON.stringify({ ...old, levels: null, revision: null }) !== JSON.stringify({ ...shot, levels: null, revision: null });
    const next = changed ? staleLevels({ ...shot, revision: old.revision + 1 }, 'edited') : shot;
    return write({ ...sb, revision: sb.revision + (changed ? 1 : 0), shots: sb.shots.map((s) => s.id === shot.id ? next : s), composed: changed && sb.composed ? { ...sb.composed, state: 'stale' } : sb.composed });
  },
  renderShot: render,
  async renderLevel(ep, level, onProgress) {
    let sb = read(ep) || await build(ep);
    const ids = sb.shots.filter((s) => needsWork(s.levels[level].state) && canRender(s, level)).map((s) => s.id);
    // 静帧一次只出一个镜头，避免渲染服务排队过长
    for (let i = 0; i < ids.length; i++) { onProgress?.(i, ids.length); sb = await render(ep, ids[i], level); }
    onProgress?.(ids.length, ids.length);
    return sb;
  },
  async approve(ep, shotId, level) {
    const sb = read(ep)!; const s = sb.shots.find((x) => x.id === shotId);
    if (s?.levels[level].state !== 'ready') throw new Error('NOT_READY');
    return write(setLevel(sb, shotId, level, { state: 'approved', at: now() }));
  },
  async approveLevel(ep, level) {
    let sb = read(ep)!;
    for (const s of sb.shots) if (s.levels[level].state === 'ready') sb = setLevel(sb, s.id, level, { state: 'approved', at: now() });
    return write(sb);
  },
  // 演示数据没有真实音频：只重读一次
  async remix(ep) { return read(ep)!; },
  async compose(ep) {
    const sb = read(ep)!;
    if (!sb.shots.every((s) => s.levels.final.state === 'approved')) throw new Error('FINAL_NOT_APPROVED');
    write({ ...sb, composed: { state: 'rendering' } });
    rendering.add(ep);
    try { await sleep(1500); } finally { rendering.delete(ep); }
    const url = await videoUrl(ep);
    return write({ ...read(ep)!, composed: { state: 'ready', at: now(), url: url || undefined } });
  },
  async shotCode(ep, shotId) {
    const sb = read(ep) || await build(ep);
    const s = sb.shots.find((x) => x.id === shotId)!;
    return { path: `scene/episodes/${ep}/shots/${s.id}.js`, code: shotCode(sb, s) };
  },
  async assetImpact(asset) {
    const refs: ShotRef[] = [];
    for (const sb of allBoards()) for (const s of sb.shots) {
      if (s.cast.includes(asset) || s.assets.some((a) => a.name === asset)) {
        refs.push({ episode: sb.episode, title: sb.title, shot: s.id, no: sb.shots.indexOf(s) + 1, shotTitle: s.title, levels: { stills: s.levels.stills.state, preview: s.levels.preview.state, final: s.levels.final.state } });
      }
    }
    return refs;
  }
};
