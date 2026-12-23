// 素材库 · 音乐素材（2026-12-17，TASK-20261217-001）：全局配乐库（data/video-studio/music/，所有分集共用）。
// 试听、看哪些分集在用、导入（按钮或拖进来）、删除到回收站（还有分集在用时不能删）。给分集选曲在 02 分镜处理 → 配乐。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, type MusicTrack } from './api';
import { fmt } from './i18n';
import { errText, usePT } from './shared';

const mmss = (s: number | null) => { if (s == null) return '–'; const t = Math.round(s); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const mb = (n: number) => (n / 1048576).toFixed(1) + ' MB';
const baseName = (file: string) => file.split('/').pop() || file;

export function MusicLibraryView() {
  const P = usePT();
  const M = P.ml;
  const [tracks, setTracks] = useState<MusicTrack[] | null>(null);
  const [sel, setSel] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    try { const r = await api.musicLibrary(); setTracks(r.tracks); setSel((s) => (s && r.tracks.some((t) => t.file === s) ? s : r.tracks[0]?.file || '')); } catch (e) { setErr(errText(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const importFiles = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true); setErr(''); setMsg('');
    let last = '';
    for (const f of files) {
      try { const t = await api.musicUpload(f); last = t.file; setMsg(fmt(M.uploaded, { name: t.name })); } catch (e) { setErr(f.name + '：' + errText(e)); }
    }
    setBusy(false);
    await load();
    if (last) setSel(last);
  };
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (tracks || []).filter((t) => words.every((w) => (t.name + ' ' + t.file).toLowerCase().includes(w)));
  }, [tracks, q]);
  const cur = tracks?.find((t) => t.file === sel) || null;

  return <div className={'tv-layout tv-ml' + (drag ? ' is-drag' : '')}
    onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true); } }}
    onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
    onDrop={(e) => { e.preventDefault(); setDrag(false); void importFiles([...e.dataTransfer.files]); }}>
    <aside className="tv-list">
      <div className="tv-list-head">
        <h2>{M.title} <small className="tv-muted">{tracks ? fmt(M.count, { n: tracks.length }) : ''}</small></h2>
        <input type="search" value={q} placeholder={M.search} aria-label={M.search} onChange={(e) => setQ(e.target.value)} />
      </div>
      {tracks && !tracks.length ? <p className="tv-muted">{M.empty}</p> : null}
      {tracks?.length && !shown.length ? <p className="tv-muted">{M.none}</p> : null}
      <ul>{shown.map((t) => <li key={t.file}><button type="button" className={t.file === sel ? 'is-active' : ''} onClick={() => setSel(t.file)}>
        <b>{t.name}</b>
        <small>{mmss(t.duration)}{t.usedBy?.length ? ' · ' + fmt(M.usedN, { n: t.usedBy.length }) : ''}{t.generated ? ' · ' + M.generated : ''}</small>
      </button></li>)}</ul>
      <button type="button" className="tv-add" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? M.uploading : '＋ ' + M.upload}</button>
      <input ref={fileRef} type="file" hidden multiple accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ''; void importFiles(fs); }} />
      <p className="tv-muted tv-ml-drop">{M.drop}</p>
    </aside>
    <div className="tv-main">
      <p className="tv-muted">{P.lib.hints.music} {M.hint}</p>
      {msg ? <p className="tv-note">{msg}</p> : null}
      {err ? <pre className="tv-error">{err}</pre> : null}
      {cur ? <TrackDetail key={cur.file} track={cur} onDeleted={(m) => { setMsg(m); void load(); }} onError={setErr} /> : tracks?.length ? <p className="tv-muted">{M.pick}</p> : null}
    </div>
  </div>;
}

function TrackDetail({ track: t, onDeleted, onError }: { track: MusicTrack; onDeleted: (msg: string) => void; onError: (e: string) => void }) {
  const M = usePT().ml;
  const used = t.usedBy || [];
  return <div className="tv-card tv-ml-detail">
    <div className="tv-card-head"><h2>{t.name}</h2>{t.generated ? <span className="tv-tag">{M.generated}</span> : null}</div>
    <audio controls preload="metadata" src={t.url} />
    <dl className="tv-as-facts">
      <dt>{M.file}</dt><dd><code>{t.file}</code></dd>
      <dt>{M.duration}</dt><dd>{mmss(t.duration)}</dd>
      <dt>{M.size}</dt><dd>{mb(t.size)}</dd>
      <dt>{M.imported}</dt><dd>{new Date(t.at).toLocaleString()}</dd>
      <dt>{M.usedBy}</dt><dd>{used.length ? used.map((id) => <span key={id} className="tv-tag">{id}</span>) : <span className="tv-muted">{M.unused}</span>}</dd>
    </dl>
    <div className="tv-row">
      <button type="button" className="is-danger" disabled={used.length > 0} title={used.length ? M.deleteBlocked : ''} onClick={async () => {
        if (!window.confirm(fmt(M.confirmDelete, { name: t.name }))) return;
        try { const r = await api.musicDelete(baseName(t.file)); onDeleted(fmt(M.deleted, { trash: r.trash })); } catch (e) { onError(errText(e)); }
      }}>{M.delete}</button>
      {used.length ? <small className="tv-muted">{M.deleteBlocked}</small> : null}
    </div>
  </div>;
}
