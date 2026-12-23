// 外部素材（2026-12-17，TASK-20261217-001）：02 分镜处理左侧“外部素材”分页。
// 导入实拍视频、照片、录音或任何其他文件，存在 data/video-studio/episodes/<分集>/media/；可以预览、写名称和备注、删除（移到回收站）。
// 镜头的“道具和其他素材”也能选这里的文件，或者直接导入（2026-12-21，TASK-20261221-005），上传和列表两边共用。
// 照片可以由 AI 写进画面代码；视频和录音还不能进画面，怎么用由用户和 AI 商量（“交给 AI 商量怎么用”）。
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { api, type MediaItem, type MediaList } from './api';
import { fmt } from './i18n';
import { PromptBox } from './PromptBox';
import { errText, usePT } from './shared';
import { SaveTag, useAutosave, useDraft } from './autosave';

const mmss = (s: number | null) => { if (s == null) return '–'; const t = Math.round(s); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
export const bytes = (n: number) => n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const ICON: Record<string, string> = { video: '▶', image: '▣', audio: '♫', other: '◇' };

/** 本集外部素材列表；左侧列表和右侧面板共用 */
export function useEpisodeMedia(ep: string) {
  const [list, setList] = useState<MediaList | null>(null);
  const [err, setErr] = useState('');
  const cur = useRef(ep);
  cur.current = ep;
  const reload = useCallback(async () => {
    if (!ep) { setList(null); return null; }
    // 换了分集以后，上一集的结果不要
    try { const r = await api.media(ep); if (cur.current === ep) { setList(r); setErr(''); } return r; } catch (e) { if (cur.current === ep) setErr(errText(e)); return null; }
  }, [ep]);
  useEffect(() => { setList(null); setMsg(null); void reload(); }, [reload]);

  const [up, setUp] = useState<Up | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const stop = useRef(false), working = useRef(false);
  const M = usePT().media;
  // 一个一个传：大视频走 XMLHttpRequest 拿进度；取消后剩下的也不传了。返回导入成功的文件名
  const upload = async (files: File[]): Promise<string[]> => {
    if (!files.length || working.current || !ep) return [];
    working.current = true; stop.current = false; setMsg(null);
    const done: MediaItem[] = [];
    for (const f of files) {
      if (stop.current) break;
      const t = api.mediaUpload(ep, f, (loaded, total) => setUp((u) => (u ? { ...u, loaded, total } : u)));
      setUp({ name: f.name, loaded: 0, total: f.size, abort: () => { stop.current = true; t.abort(); } });
      try { done.push(await t.promise); }
      catch (e) { setMsg({ ok: false, text: f.name + '：' + errText(e) }); break; }
    }
    working.current = false;
    setUp(null);
    await reload();
    if (done.length && cur.current === ep) setMsg((m) => m && !m.ok ? m : { ok: true, text: fmt(M.uploaded, { name: done.map((x) => x.label || x.name).join('、') }) });
    return done.map((x) => x.name);
  };
  return { list, err, reload, up, msg, setMsg, upload };
}
export type EpisodeMedia = ReturnType<typeof useEpisodeMedia>;
type Up = { name: string; loaded: number; total: number; abort: () => void };

/** 缩略图；没有或打不开时显示类型图标 */
export function MediaThumb({ item }: { item?: MediaItem }) {
  const [bad, setBad] = useState('');
  return item?.thumb && bad !== item.thumb ? <img alt="" loading="lazy" className="tv-media-thumb" src={item.thumb} onError={() => setBad(item.thumb || '')} />
    : <i className={'tv-media-ico is-' + (item?.kind || 'other')} aria-hidden="true">{ICON[item?.kind || 'other']}</i>;
}

/** 导入按钮 */
export function MediaImport({ m, onFiles, primary }: { m: EpisodeMedia; onFiles: (files: File[]) => void; primary?: boolean }) {
  const M = usePT().media;
  const input = useRef<HTMLInputElement>(null);
  return <>
    <button type="button" className={primary ? 'is-primary' : ''} disabled={!!m.up} onClick={() => input.current?.click()}>{M.upload}</button>
    <input ref={input} type="file" multiple hidden onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ''; onFiles(fs); }} />
  </>;
}
/** 上传进度和结果 */
export function MediaProgress({ m }: { m: EpisodeMedia }) {
  const M = usePT().media;
  return <>
    {m.up ? <div className="tv-media-up">
      <small>{fmt(M.uploading, { name: m.up.name, p: m.up.total ? Math.floor((m.up.loaded / m.up.total) * 100) : 0 })}</small>
      <progress max={m.up.total || 1} value={m.up.loaded} />
      <button type="button" onClick={m.up.abort}>{M.cancel}</button>
    </div> : null}
    {m.err ? <p className="tv-warn-text">{m.err}</p> : null}
    {m.msg ? <p role="status" className={m.msg.ok ? 'tv-ok' : 'tv-warn-text'}>{m.msg.text}</p> : null}
  </>;
}
/** 把文件拖进来导入 */
export function useFileDrop(onFiles: (files: File[]) => void) {
  const [drag, setDrag] = useState(false);
  return { drag, props: {
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true); } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false); },
    onDrop: (e: DragEvent) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); setDrag(false); onFiles([...e.dataTransfer.files]); }
  } };
}

export function MediaSummary({ list, sel, onSelect }: { list: MediaList | null; sel: string; onSelect: (name: string) => void }) {
  const M = usePT().media;
  if (!list) return <p className="tv-muted tv-sb-musicsum">…</p>;
  return <div className="tv-sb-media">
    <p className="tv-muted tv-sb-musicsum">{list.items.length ? fmt(M.count, { n: list.items.length, size: bytes(list.totalBytes) }) : M.empty}</p>
    {list.items.map((m) => <button type="button" key={m.name} className={'tv-sb-shot tv-sb-mediaitem' + (m.name === sel ? ' is-active' : '')} onClick={() => onSelect(m.name)}>
      <span className="tv-sb-shot-title"><span className={'tv-media-ico is-' + m.kind} aria-hidden="true">{ICON[m.kind]}</span>{m.label || m.name}
        <small>{M.kind[m.kind]} · {bytes(m.size)}{m.duration != null ? ' · ' + mmss(m.duration) : ''}{m.width ? ' · ' + m.width + '×' + m.height : ''}{m.note ? ' · ✎' : ''}</small></span>
    </button>)}
  </div>;
}

export function MediaPanel({ ep, title, m, sel, onSelect, uses }: {
  ep: string; title: string; m: EpisodeMedia; sel: string; onSelect: (name: string) => void; /** 每个文件用在第几个镜头 */ uses: Record<string, number[]>;
}) {
  const M = usePT().media;
  const { list, reload, setMsg } = m;
  const item = list?.items.find((x) => x.name === sel) || null;
  const add = async (files: File[]) => { const names = await m.upload(files); if (names.length) onSelect(names[names.length - 1]); };
  const drop = useFileDrop((f) => { void add(f); });

  return <div className={'tv-media' + (drop.drag ? ' is-drag' : '')} {...drop.props}>
    <div className="tv-row tv-between">
      <h3>{M.title}</h3>
      <span className="tv-row"><MediaImport m={m} primary onFiles={(f) => { void add(f); }} /></span>
    </div>
    <p className="tv-muted">{M.hint}</p>
    <p className="tv-media-drop">{fmt(M.drop, { gb: list ? Math.round(list.maxBytes / 1073741824) : 8 })}</p>
    <MediaProgress m={m} />
    {!list ? null : !list.items.length ? <p className="tv-muted">{M.empty}</p>
      : item ? <MediaDetail key={item.name} ep={ep} title={title} item={item} uses={uses[item.name] || []} reload={reload}
        onDeleted={(text) => { setMsg({ ok: true, text }); onSelect(''); }} />
        : <p className="tv-muted">{M.pick}</p>}
  </div>;
}

function MediaDetail({ ep, title, item: m, uses, reload, onDeleted }: { ep: string; title: string; item: MediaItem; uses: number[]; reload: () => Promise<MediaList | null>; onDeleted: (text: string) => void }) {
  const M = usePT().media;
  const A = usePT().auto;
  const used = uses.join(M.sep);
  const { d, setD, dirty, ack, changed, undo } = useDraft({ label: m.label, note: m.note });
  const { label, note } = d;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [work, setWork] = useState(false);
  const [ask, setAsk] = useState('');
  const [prompt, setPrompt] = useState<string | null>(null);
  const auto = useAutosave({ stamp: JSON.stringify(d), dirty, save: async () => { const x = d; await api.mediaUpdate(ep, m.name, { label: x.label.trim(), note: x.note }); ack(x); await reload(); } });
  const del = async () => {
    if (!window.confirm(fmt(uses.length ? M.confirmDeleteUsed : M.confirmDelete, { name: m.label || m.name, shots: used }))) return;
    setWork(true); setMsg(null);
    try { const r = await api.mediaDelete(ep, m.name); auto.cancel(); await reload(); onDeleted(fmt(M.deleted, { trash: r.trash })); }
    catch (e) { setMsg({ ok: false, text: errText(e) }); setWork(false); }
  };
  const meta = [m.duration != null ? M.duration + ' ' + mmss(m.duration) : '', m.width ? M.resolution + ' ' + m.width + '×' + m.height : '', bytes(m.size)].filter(Boolean).join('，');
  const buildPrompt = () => fmt(M.prompt, {
    ep, title, label: label.trim() || m.name, kind: M.kind[m.kind], meta: meta ? '（' + meta + '）' : '', path: m.path, note: note.trim() || '—', instruction: ask.trim(),
  }).replace(/\n{3,}/g, '\n\n');

  return <div className="tv-stack tv-media-detail">
    <div className="tv-media-preview">
      {!m.inline ? <>{m.thumb ? <img src={m.thumb} alt={m.label || m.name} /> : null}{!m.thumb || m.kind === 'video' ? <p className="tv-muted">{M.noPreview}</p> : null}</>
        : m.kind === 'video' ? <video controls preload="metadata" src={m.url} />
        : m.kind === 'image' ? <img src={m.url} alt={m.label || m.name} />
        : m.kind === 'audio' ? <audio controls preload="metadata" src={m.url} />
        : <p className="tv-muted">{M.noPreview}</p>}
    </div>
    <div className="tv-row">
      {m.inline ? <a className="tv-link" href={m.url} target="_blank" rel="noreferrer">{M.open}</a> : null}
      <a className="tv-link" href={m.url} download={m.name}>{M.download}</a>
      <button type="button" className="is-danger" disabled={work} onClick={() => { void del(); }}>{M.delete}</button>
    </div>
    <dl className="tv-as-facts">
      <dt>{M.size}</dt><dd>{bytes(m.size)}</dd>
      {m.duration != null ? <><dt>{M.duration}</dt><dd>{mmss(m.duration)}</dd></> : null}
      {m.width ? <><dt>{M.resolution}</dt><dd>{m.width}×{m.height}{m.videoCodec ? ' · ' + m.videoCodec : ''}{m.audioCodec ? ' · ' + m.audioCodec : ''}</dd></> : null}
      <dt>{M.usedIn}</dt><dd>{uses.length ? fmt(M.shots, { shots: used }) : M.unused}</dd>
      <dt>{M.added}</dt><dd>{new Date(m.addedAt).toLocaleString()}</dd>
      {m.original && m.original !== m.name ? <><dt>{M.original}</dt><dd>{m.original}</dd></> : null}
      <dt>{M.path}</dt><dd><code>{m.path}</code></dd>
    </dl>
    <form className="tv-stack" onSubmit={(e) => { e.preventDefault(); void auto.flush(); }}>
      <label>{M.label}<input value={label} maxLength={60} placeholder={m.name} onChange={(e) => setD({ ...d, label: e.target.value.replace(/[\r\n]/g, '') })} /></label>
      <label>{M.note}<textarea rows={3} maxLength={2000} value={note} placeholder={M.notePh} onChange={(e) => setD({ ...d, note: e.target.value })} /></label>
      <div className="tv-row"><SaveTag a={auto} />
        {changed ? <button type="button" title={A.undoHint} onClick={undo}>{A.undo}</button> : null}
        {msg ? <small className={msg.ok ? 'tv-ok' : 'tv-warn-text'}>{msg.text}</small> : null}</div>
    </form>
    <div className="tv-stack tv-media-ask">
      <label>{M.askAi}<textarea rows={2} maxLength={1000} value={ask} placeholder={M.askPh} onChange={(e) => setAsk(e.target.value)} /></label>
      <div className="tv-row"><button type="button" className="is-primary" onClick={() => setPrompt(buildPrompt())}>✦ {M.askAi}</button></div>
      {prompt != null ? <PromptBox key={prompt} text={prompt} onClose={() => setPrompt(null)} /> : null}
    </div>
  </div>;
}
