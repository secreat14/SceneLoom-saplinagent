// 剪辑页的镜头工具：配音页签（逐句设置、只重配一句、上传录音）、全集/角色音色、时间线条、
// 画面代码同步提醒、审阅批注（截帧）。接口见 backend/video-studio/CONTRACT.md。
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, VideoApiError, type Job, type VoicePlan, type VoiceSetting } from './api';
import { fmt } from './i18n';
import { PromptBox } from './PromptBox';
import { SaveTag, useAutosave, useDraft } from './autosave';
import { errText, usePT } from './shared';
import { CostTag, VoicePicker, isCloneVoice, lineVoiceId, useVoiceOptions, voiceName } from './VoicePicker';
import { RevoicePanel, type RevoiceReq } from './RevoicePanel';
import { LEVELS, type Level, type Shot, type ShotLine, type ShotNote, type Storyboard } from './storyboard';

type SB = ReturnType<typeof usePT>['sb'];
type ED = SB['ed'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 镜头整体状态：有需重做的优先，其次最高已通过的级别 */
export function shotState(s: Shot): string {
  if (LEVELS.some((l) => s.levels[l].state === 'stale')) return 'stale';
  if (LEVELS.some((l) => s.levels[l].state === 'rendering')) return 'rendering';
  if (s.levels.final.state === 'approved') return 'done';
  if (LEVELS.some((l) => s.levels[l].state === 'ready')) return 'ready';
  if (s.levels.stills.state === 'approved') return 'approved';
  return 'todo';
}
export const openNotes = (s: Shot) => (s.notes || []).filter((n) => !n.done).length;
/** “只看需重做”：需重做或还有未处理批注 */
export const needsRedo = (s: Shot) => shotState(s) === 'stale' || openNotes(s) > 0;

export async function waitJob(j: Job): Promise<Job> {
  while (j.state === 'running') { await sleep(1500); j = await api.job(j.id); }
  if (j.state !== 'done') throw new VideoApiError(j.error?.code || 'JOB_' + j.state.toUpperCase(), j.error?.message || j.state);
  return j;
}

/** 从视频当前帧或图片截一张 JPEG（最长边 960） */
export function captureFrame(el: HTMLVideoElement | HTMLImageElement): string | null {
  const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
  const h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
  if (!w || !h) return null;
  const k = Math.min(1, 960 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  try { c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82); } catch { return null; }
}

// ---------- 时间线条 ----------
export function TimelineStrip({ S, sb, sel, onSelect }: { S: SB; sb: Storyboard; sel: string; onSelect: (id: string) => void }) {
  const total = sb.shots.length ? Math.max(...sb.shots.map((s) => s.end)) : 0;
  if (!total) return null;
  return <div className="tv-sb-tl" role="group" aria-label={S.ed.timeline}>
    <div className="tv-sb-tlshots">{sb.shots.map((s, i) => {
      const n = openNotes(s);
      return <button type="button" key={s.id} style={{ flexGrow: Math.max(0.3, s.end - s.start) }}
        className={'is-' + shotState(s) + (s.id === sel ? ' is-active' : '')}
        title={(i + 1) + '. ' + s.title + ' · ' + fmt(S.time, { a: s.start.toFixed(1), b: s.end.toFixed(1) }) + (n ? ' · ' + fmt(S.ed.notesOpen, { n }) : '')}
        onClick={() => onSelect(s.id)}>{n ? <i>{n}</i> : null}</button>;
    })}</div>
    <small className="tv-muted tv-sb-tltotal">{total.toFixed(1)} s</small>
  </div>;
}

// ---------- 画面代码同步提醒 ----------
export function CodeSyncBanner({ S, sb, onDismiss }: { S: SB; sb: Storyboard; onDismiss: () => void }) {
  const [prompt, setPrompt] = useState<string | null>(null);
  const cs = sb.codeSync;
  if (!cs) return null;
  const what = (cs.kinds || [cs.kind]).map((k) => S.ed.codeSync[k] || k).join(S.ed.sep);
  // 页面上用第几个镜头，给 AI 的要求用镜头 id（和画面代码的文件名一致）
  const removed = cs.removed || [];
  const shown = [...cs.shots.map((x) => fmt(S.ed.shotNo, { n: sb.shots.findIndex((s) => s.id === x) + 1 })), ...(removed.length ? [fmt(S.ed.removedShots, { n: removed.length })] : [])].join(S.ed.sep) || '—';
  const shots = [...cs.shots, ...removed.map((x) => fmt(S.ed.removedShot, { id: x }))].join(S.ed.sep) || '—';
  const list = sb.shots.map((s) => '- ' + s.id + '（' + s.title + '）：' + s.lines.map((l) => l.id).join(', ')).join('\n');
  return <div className="tv-notice tv-sb-codesync">
    <span>{fmt(S.ed.codeSyncMsg, { what, shots: shown })}</span>
    <span className="tv-row">
      <button type="button" className="is-primary" onClick={() => setPrompt(fmt(S.ed.promptCodeSync, { ep: sb.episode, what, shots, list }))}>{S.ed.codeSyncAi}</button>
      <button type="button" onClick={onDismiss}>{S.ed.codeSyncDone}</button>
    </span>
    {prompt !== null ? <PromptBox key={prompt} text={prompt} onClose={() => setPrompt(null)} /> : null}
  </div>;
}

// ---------- 配音页签 ----------
let emotionsCache: string[] | null = null;
function useEmotions() {
  const [list, setList] = useState<string[]>(emotionsCache || []);
  useEffect(() => { if (!emotionsCache) api.voiceConfig().then((c) => { emotionsCache = c.emotions; setList(c.emotions); }).catch(() => {}); }, []);
  return list;
}
type Draft = { speaker: string; speed: string; emotion: string };
const draftOf = (l: ShotLine): Draft => ({ speaker: l.speaker || '', speed: l.speed == null ? '' : String(l.speed), emotion: l.emotion || '' });

/** 这一集下次渲染要配音的句子：克隆（免费）和 MiniMax（扣费）各几句。设置或配音一变就重新问 video-voice（不调用付费接口） */
function useVoicePlan(sb: Storyboard): VoicePlan | null {
  const [plan, setPlan] = useState<VoicePlan | null>(null);
  const sig = JSON.stringify([sb.voice, sb.voices, sb.shots.map((s) => s.lines.map((l) => [l.id, l.tts, l.voice_id, l.speaker, l.speed, l.emotion, l.audio, l.source]))]);
  useEffect(() => {
    let off = false;
    api.voicePlan(sb.episode).then((p) => { if (!off) setPlan(p); }).catch(() => { if (!off) setPlan(null); });
    return () => { off = true; };
  }, [sb.episode, sig]);
  return plan;
}

/** 自动保存：排队执行，ack 在页面换上新分镜之前调用 */
type SaveBoard = (fn: () => Promise<Storyboard>, ack?: () => void) => Promise<void>;
/** 语速：空着跟随，填了要在 0.5–2 之间 */
const speedOk = (v: string) => v === '' || (Number(v) >= 0.5 && Number(v) <= 2);

export function VoiceTab({ S, sb, shot, busy, speakers, onBoard, onSaveBoard, onManageVoices }: {
  S: SB; sb: Storyboard; shot: Shot; busy: boolean; speakers: { name: string; label: string }[]; onBoard: (b: Storyboard) => void; onSaveBoard: SaveBoard;
  /** 打开素材库 → 音色素材（2026-12-17 起声音克隆在素材库里） */
  onManageVoices?: () => void;
}) {
  const E = S.ed;
  const V = usePT().vp;
  const emotions = useEmotions();
  const vo = useVoiceOptions();
  const plan = useVoicePlan(sb);
  const [epOpen, setEpOpen] = useState(false);
  const [qmsg, setQmsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [allV, setAllV] = useState('');
  const R = usePT().rv;
  // 重配方案与进度面板（2026-12-17，TASK-20261217-004）：anchor 为 top（配音页签上方）或句子编号（显示在那句下面）
  const [rv, setRv] = useState<{ req: RevoiceReq; anchor: string; job?: Job | null; n: number } | null>(null);
  const [rvBusy, setRvBusy] = useState(false);
  const openRv = (req: RevoiceReq, anchor = 'top') => setRv((o) => ({ req, anchor, n: (o?.n || 0) + 1 }));
  // 换镜头或刷新页面后接上正在跑的重配
  useEffect(() => {
    let off = false;
    api.jobs(sb.episode, 5).then((r) => {
      const j = r.jobs.find((x) => x.state === 'running' && x.kind === 'storyboard' && Array.isArray(x.input?.revoice));
      if (!off && j) setRv((o) => o || { req: { title: R.titleResume }, anchor: 'top', job: j, n: 1 });
    }).catch(() => {});
    return () => { off = true; };
  }, [sb.episode]);
  const off = busy || rvBusy;
  const panel = (anchor: string) => rv && rv.anchor === anchor ? <RevoicePanel key={rv.n} sb={sb} req={rv.req} job={rv.job} onClose={() => setRv(null)} onBoard={onBoard} onRunning={setRvBusy} /> : null;
  const v = sb.voice;
  const cost = (id: string) => (isCloneVoice(id) ? V.costFree : V.costPaid);
  // 快速换全集音色：只改 voice_id，语速、情绪和角色音色不动；单独设了音色的句子不变
  const quick = async (id: string) => {
    if (!id.trim() || id === v?.voice_id) return;
    const name = voiceName(id, vo);
    if (!window.confirm(fmt(V.confirm, { v: name, cost: cost(id) }))) return;
    setQmsg(null);
    try {
      onBoard(await api.sbEpisodeVoice(sb.episode, { voice: { voice_id: id.trim(), speed: v?.speed ?? null, emotion: v?.emotion ?? null } })); setQmsg({ ok: true, text: fmt(V.changed, { v: name }) });
      openRv({ title: R.titlePending });
    }
    catch (e) { setQmsg({ ok: false, text: errText(e) }); }
  };
  // 一键全部切换（2026-12-17，TASK-20261217-003）：本镜头的句子，或整集每一句（含单独设了音色的句子和角色音色）
  const epLines = new Set(sb.shots.flatMap((s) => s.lines.map((l) => l.id))).size;
  // 2026-12-17（TASK-20261217-004）：先列重配方案（哪些句子、免费还是扣费、要多久），确认后换音色并马上配音，显示逐句进度
  const applyAll = (scope: 'shot' | 'ep') => {
    const id = allV.trim();
    if (!id) return;
    const name = voiceName(id, vo);
    openRv(scope === 'shot' ? { voice_id: id, lines: shot.lines.map((l) => l.id), title: fmt(R.titleShot, { n: shot.lines.length, v: name }) } : { voice_id: id, title: fmt(R.titleEp, { v: name }) });
  };
  const paidN = plan ? plan.paid ?? plan.todo : 0;
  const cloneN = plan ? plan.clone ?? 0 : 0;
  return <div className="tv-stack">
    <div className="tv-row tv-sb-quickvoice">
      <label><b>{V.quick}</b> <VoicePicker lazy value={v?.voice_id || ''} disabled={off} label={V.quick} onChange={(id) => { void quick(id); }} /></label>
      <CostTag id={v?.voice_id} />
      {onManageVoices ? <button type="button" className="tv-link" onClick={onManageVoices}>{V.manage} →</button> : null}
      {qmsg ? <small className={qmsg.ok ? 'tv-ok' : 'tv-warn-text'}>{qmsg.text}</small> : null}
    </div>
    <small className="tv-muted">{v?.voice_id ? (isCloneVoice(v.voice_id) ? V.hintClone : V.hintPaid) : ''}</small>
    <div className="tv-row tv-sb-allvoice">
      <b>{V.all}</b>
      <VoicePicker lazy value={allV} placeholder={V.pick} disabled={off} label={V.all} onChange={setAllV} />
      <CostTag id={allV} />
      <button type="button" disabled={!allV || off} onClick={() => applyAll('shot')}>{fmt(V.allShot, { n: shot.lines.length })}</button>
      <button type="button" disabled={!allV || off} onClick={() => applyAll('ep')}>{fmt(V.allEp, { n: epLines })}</button>
      <small className="tv-muted">{V.allHint}</small>
    </div>
    {plan ? <div className={'tv-row tv-sb-voiceplan' + (paidN ? ' is-paid' : '')}>
      <span>{plan.todo ? <>{fmt(V.plan, { n: plan.todo })}{[cloneN ? fmt(V.planClone, { n: cloneN }) : '', paidN ? fmt(V.planPaid, { n: paidN, c: plan.paidChars ?? plan.chars }) : ''].filter(Boolean).join(' · ')}
        {paidN && !plan.configured ? <span className="tv-warn-text"> · {V.planNoKey}</span> : null}</> : V.planNone}</span>
      {plan.todo ? <button type="button" disabled={off} onClick={() => openRv({ title: R.titlePending })}>{fmt(V.voiceNow, { n: plan.todo })}</button> : null}
    </div> : null}
    {panel('top')}
    <div className="tv-row tv-between tv-sb-epvoice">
      {/* 音色已经在上面的选择框里；这里只列语速、情绪和单独设了音色的角色 */}
      <small className="tv-muted">{[v?.speed != null ? E.speed + ' ' + v.speed : '', v?.emotion ? E.emotion + ' ' + v.emotion : '',
        ...Object.keys(sb.voices || {}).map((k) => (speakers.find((x) => x.name === k)?.label || k) + '：' + (voiceName(sb.voices?.[k]?.voice_id, vo) || E.inherit))].filter(Boolean).join(' · ') || E.none}</small>
      <button type="button" className="tv-link" onClick={() => setEpOpen(!epOpen)}>{epOpen ? S.hideOutput : E.epVoiceEdit}</button>
    </div>
    {epOpen ? <EpisodeVoiceForm S={S} sb={sb} speakers={speakers} emotions={emotions} busy={off} onSaveBoard={onSaveBoard} onSaved={() => openRv({ title: R.titlePending })} /> : null}
    <small className="tv-muted">{E.settingsHint} {E.recHint}</small>
    <ol className="tv-sb-voice">{shot.lines.map((l) => <VoiceLine key={l.id} S={S} sb={sb} line={l} busy={off} speakers={speakers} emotions={emotions} onBoard={onBoard} onSaveBoard={onSaveBoard}
      onRevoice={(force) => openRv({ lines: [l.id], force, title: fmt(R.titleLine, { id: l.id }) }, l.id)} panel={panel(l.id)} />)}</ol>
  </div>;
}

function VoiceLine({ S, sb, line: l, busy, speakers, emotions, onBoard, onSaveBoard, onRevoice, panel }: {
  S: SB; sb: Storyboard; line: ShotLine; busy: boolean; speakers: { name: string; label: string }[]; emotions: string[]; onBoard: (b: Storyboard) => void; onSaveBoard: SaveBoard;
  /** 打开这句的重配方案（force：设置没变也重配）；panel 是显示在这句下面的方案与进度 */
  onRevoice: (force: boolean) => void; panel: ReactNode;
}) {
  const E = S.ed;
  const P = usePT();
  const V = P.vp, A = P.auto;
  const vo = useVoiceOptions();
  const [open, setOpen] = useState(false);
  const { d, setD, dirty, ack, changed, undo } = useDraft<Draft>(draftOf(l));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [work, setWork] = useState<'' | 'voice' | 'upload' | 'ai'>('');
  const file = useRef<HTMLInputElement>(null);
  const auto = useAutosave({
    stamp: JSON.stringify(d), dirty, hold: !speedOk(d.speed) ? A.speedRange : busy || work ? A.busy : '',
    save: async () => {
      const x = d;
      await onSaveBoard(() => api.sbLineVoice(sb.episode, l.id, { speaker: x.speaker || null, speed: x.speed === '' ? null : Number(x.speed), emotion: x.emotion || null }), () => ack(x));
      onRevoice(false);
    }
  });
  // 这句没单独设音色时跟随的音色（按已保存的说话角色）；实际用的音色决定扣不扣费
  const inhVoice = (l.speaker && sb.voices?.[l.speaker]?.voice_id) || sb.voice?.voice_id || '';
  const eff = lineVoiceId(sb, l);
  // 表单里不填的项显示继承来的值（按表单里选的说话角色）
  const sp = (d.speaker && sb.voices?.[d.speaker]) || {};
  const inh = { speed: sp.speed ?? sb.voice?.speed ?? 1, emotion: sp.emotion || sb.voice?.emotion || '' };
  const reload = async () => onBoard(await api.storyboard(sb.episode));
  const run = async (k: typeof work, fn: () => Promise<string>) => {
    setWork(k); setMsg(null);
    try { setMsg({ ok: true, text: await fn() }); } catch (e) { setMsg({ ok: false, text: errText(e) }); await reload().catch(() => {}); } finally { setWork(''); }
  };
  // 选了就生效：只改这句的 voice_id（空 = 跟随角色或全集），说话角色、语速、情绪不动；改完马上列出这句的重配方案
  const setVoice = (x: string) => {
    if (x === (l.voice_id || '')) return;
    void run('voice', async () => { onBoard(await api.sbLineVoice(sb.episode, l.id, { voice_id: x || null })); onRevoice(false); return x ? fmt(V.lineChanged, { v: voiceName(x, vo) }) : V.lineFollow; });
  };
  const upload = (f: File) => run('upload', async () => { const r = await api.sbUploadRecording(sb.episode, l.id, f); await reload(); return fmt(E.uploaded, { s: r.dur.toFixed(1) }); });
  const useAi = () => {
    if (!window.confirm(E.confirmUseAi)) return;
    void run('ai', async () => { const r = await api.sbDeleteRecording(sb.episode, l.id); await reload(); return r.restored ? E.restored : E.restoredNone; });
  };
  const off = busy || !!work;
  const custom = !!(l.speaker || l.speed != null || l.emotion);
  return <li className={l.source === 'recording' ? 'is-recording' : ''}>
    <div className="tv-row tv-between">
      <span><code>{l.id}</code> {l.source ? <span className={'tv-tag' + (l.source === 'recording' ? ' is-rec' : '')}>{l.source === 'recording' ? E.srcRec : E.srcAi}</span> : null} {l.tts}</span>
      <small className="tv-muted">{l.start != null && l.dur ? fmt(S.time, { a: l.start.toFixed(1), b: (l.start + l.dur).toFixed(1) }) : ''}</small>
    </div>
    <div className="tv-row tv-sb-linevoice">
      <VoicePicker lazy value={l.voice_id || ''} inherit={inhVoice} disabled={off} label={V.line + ' ' + l.id} onChange={setVoice} />
      {l.source !== 'recording' ? <CostTag id={eff} /> : null}
      <button type="button" className={'tv-link' + (custom ? ' is-on' : '')} onClick={() => setOpen(!open)}>{V.more}{custom ? ' •' : ''}</button>
    </div>
    <div className="tv-row">
      {l.audio ? <audio controls preload="none" src={l.audio} /> : <small className="tv-warn-text">{S.voiceNotYet}</small>}
      {l.source !== 'recording' ? <button type="button" disabled={off} onClick={() => onRevoice(true)}>{E.revoice}</button> : null}
      <button type="button" disabled={off} onClick={() => file.current?.click()}>{work === 'upload' ? E.uploading : E.upload}</button>
      <input ref={file} type="file" hidden accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
      {l.source === 'recording' ? <button type="button" disabled={off} onClick={useAi}>{E.useAi}</button> : null}
      {msg ? <small className={msg.ok ? 'tv-ok' : 'tv-warn-text'}>{msg.text}</small> : null}
    </div>
    {open ? <div className="tv-sb-voiceform is-line">
      <label>{E.speaker}<select value={d.speaker} onChange={(e) => setD({ ...d, speaker: e.target.value })}>
        <option value="">{E.narrator}</option>{speakers.map((s) => <option key={s.name} value={s.name}>{s.label}</option>)}</select></label>
      <label>{E.speed}<input type="number" min={0.5} max={2} step={0.05} value={d.speed} placeholder={String(inh.speed)} onChange={(e) => setD({ ...d, speed: e.target.value })} /></label>
      <label>{E.emotion}<select value={d.emotion} onChange={(e) => setD({ ...d, emotion: e.target.value })}>
        <option value="">{E.inherit}{inh.emotion ? '（' + inh.emotion + '）' : ''}</option>{emotions.map((x) => <option key={x}>{x}</option>)}</select></label>
      <div className="tv-row"><SaveTag a={auto} saved={E.lineSaved} />
        {changed ? <button type="button" title={A.undoHint} onClick={undo}>{A.undo}</button> : null}</div>
    </div> : null}
    {panel}
  </li>;
}

type VDraft = { voice_id: string; speed: string; emotion: string };
const vd = (v?: VoiceSetting | { voice_id?: string; speed?: number; emotion?: string } | null): VDraft => ({ voice_id: v?.voice_id || '', speed: v?.speed == null ? '' : String(v.speed), emotion: v?.emotion || '' });
const vs = (d: VDraft): VoiceSetting => ({ voice_id: d.voice_id.trim() || null, speed: d.speed === '' ? null : Number(d.speed), emotion: d.emotion || null });

function EpisodeVoiceForm({ S, sb, speakers, emotions, busy, onSaveBoard, onSaved }: { S: SB; sb: Storyboard; speakers: { name: string; label: string }[]; emotions: string[]; busy: boolean; onSaveBoard: SaveBoard; onSaved?: () => void }) {
  const E = S.ed;
  const A = usePT().auto;
  const { d, setD, dirty, ack, changed, undo } = useDraft({ voice: vd(sb.voice), voices: Object.fromEntries(speakers.map((s) => [s.name, vd(sb.voices?.[s.name])])) as Record<string, VDraft> });
  const auto = useAutosave({
    stamp: JSON.stringify(d), dirty,
    hold: !d.voice.voice_id.trim() ? A.needVoice : ![d.voice, ...Object.values(d.voices)].every((v) => speedOk(v.speed)) ? A.speedRange : busy ? A.busy : '',
    save: async () => {
      const x = d;
      await onSaveBoard(() => api.sbEpisodeVoice(sb.episode, { voice: vs(x.voice), voices: Object.fromEntries(Object.entries(x.voices).map(([k, v]) => [k, vs(v)])) }), () => ack(x));
      onSaved?.();
    }
  });
  const row = (key: string, label: string, v: VDraft, set: (v: VDraft) => void, ph?: VDraft) => <div key={key} className="tv-sb-voiceform">
    <b>{label}</b>
    <label>{E.voiceId}<VoicePicker value={v.voice_id} inherit={ph ? ph.voice_id : undefined} label={E.voiceId} onChange={(x) => set({ ...v, voice_id: x })} /></label>
    <label>{E.speed}<input type="number" min={0.5} max={2} step={0.05} value={v.speed} placeholder={ph?.speed || '1'} onChange={(e) => set({ ...v, speed: e.target.value })} /></label>
    <label>{E.emotion}<select value={v.emotion} onChange={(e) => set({ ...v, emotion: e.target.value })}><option value="">{ph ? E.inherit : E.none}</option>{emotions.map((x) => <option key={x}>{x}</option>)}</select></label>
  </div>;
  return <form className="tv-stack tv-sb-epvoiceform" onSubmit={(e) => { e.preventDefault(); void auto.flush(); }}>
    {row('_ep', E.epVoice, d.voice, (v) => setD({ ...d, voice: v }))}
    <small className="tv-muted">{E.roleVoices}</small>
    {speakers.map((s) => row(s.name, s.label, d.voices[s.name] || vd(sb.voices?.[s.name]), (v) => setD({ ...d, voices: { ...d.voices, [s.name]: v } }), d.voice))}
    <div className="tv-row"><SaveTag a={auto} saved={E.voicesSaved} />
      {changed ? <button type="button" title={A.undoHint} onClick={undo}>{A.undo}</button> : null}</div>
  </form>;
}

// ---------- 审阅批注 ----------
export type NoteDraft = { level: Level; t: number | null; image: string | null };

export function NotesSection({ S, sb, shot, draft, setDraft, onBoard }: {
  S: SB; sb: Storyboard; shot: Shot; draft: NoteDraft | null; setDraft: (d: NoteDraft | null) => void; onBoard: (b: Storyboard) => void;
}) {
  const E = S.ed;
  const notes = shot.notes || [];
  const open = notes.filter((n) => !n.done);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const [prompt, setPrompt] = useState<string | null>(null);
  const lastLevel = ([...LEVELS].reverse().find((l) => shot.levels[l].output) || 'stills') as Level;
  const [level, setLevel] = useState<Level>(lastLevel);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (draft) { setLevel(draft.level); setAdding(true); setTimeout(() => box.current?.focus(), 0); } }, [draft]);
  const act = async (fn: () => Promise<Storyboard>) => { setErr(''); try { onBoard(await fn()); return true; } catch (e) { setErr(errText(e)); return false; } };
  const cancel = () => { setAdding(false); setText(''); setDraft(null); };
  const label = (n: Pick<ShotNote, 'level' | 't'>) => n.t != null ? fmt(E.noteAt, { level: S.level[n.level], t: n.t.toFixed(1) }) : S.level[n.level];
  const send = () => setPrompt(fmt(E.promptNotes, {
    ep: sb.episode, shot: shot.id, title: shot.title, level: S.level[open.some((n) => n.level === 'final') ? 'final' : open.some((n) => n.level === 'preview') ? 'preview' : 'stills'],
    list: open.map((n, i) => (i + 1) + '. [' + label(n) + '] ' + n.text + (n.imageFile ? '（截图：data/video-studio/episodes/' + sb.episode + '/' + n.imageFile + '）' : '')).join('\n')
  }));
  return <div className="tv-sb-notes">
    <div className="tv-row tv-between">
      <b>{E.notes} {open.length ? <small className="tv-sb-stalebadge">{fmt(E.notesOpen, { n: open.length })}</small> : null}</b>
      <span className="tv-row">
        {open.length ? <button type="button" className="is-primary" onClick={send}>{fmt(E.noteSend, { n: open.length })}</button> : null}
        {!adding ? <button type="button" onClick={() => setAdding(true)}>{E.noteAdd}</button> : null}
      </span>
    </div>
    {adding ? <form className="tv-sb-noteform" onSubmit={async (e) => {
      e.preventDefault();
      if (await act(() => api.sbAddNote(sb.episode, shot.id, { level, t: draft?.t ?? null, text: text.trim(), image: draft?.image ?? null }))) cancel();
    }}>
      {draft?.image ? <img alt="" src={draft.image} /> : null}
      <div className="tv-stack tv-grow">
        <div className="tv-row">
          <select value={level} onChange={(e) => setLevel(e.target.value as Level)}>{LEVELS.map((l) => <option key={l} value={l}>{S.level[l]}</option>)}</select>
          {draft?.t != null ? <small className="tv-muted">{fmt(E.noteAt, { level: S.level[level], t: draft.t.toFixed(1) })}</small> : null}
        </div>
        <textarea ref={box} rows={2} maxLength={1000} placeholder={E.notePh} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="tv-row"><button type="submit" className="is-primary" disabled={!text.trim()}>{E.noteSave}</button><button type="button" onClick={cancel}>{E.noteCancel}</button></div>
      </div>
    </form> : null}
    {err ? <small className="tv-warn-text">{err}</small> : null}
    {!notes.length && !adding ? <small className="tv-muted">{E.noNotes}</small> : null}
    {notes.length ? <ul className="tv-sb-notelist">{[...open, ...notes.filter((n) => n.done)].map((n) => <li key={n.id} className={n.done ? 'is-done' : ''}>
      {n.image ? <a href={n.image} target="_blank" rel="noreferrer"><img alt="" src={n.image} /></a> : null}
      <div className="tv-grow"><small className="tv-muted">{label(n)} · {new Date(n.at).toLocaleString()}</small><p>{n.text}</p></div>
      <label className="tv-check"><input type="checkbox" checked={n.done} onChange={(e) => { void act(() => api.sbPatchNote(sb.episode, shot.id, n.id, { done: e.target.checked })); }} />{E.noteDone}</label>
      <button type="button" className="tv-link" title={E.noteDel} onClick={() => { void act(() => api.sbDeleteNote(sb.episode, shot.id, n.id)); }}>×</button>
    </li>)}</ul> : null}
    {prompt !== null ? <PromptBox key={prompt} text={prompt} onClose={() => setPrompt(null)} /> : null}
  </div>;
}

