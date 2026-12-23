// 整集配乐页：当前曲目与选段、整集铺底试听、全局配乐库（拖入导入）、提示词 + AI 生成（保留，接口可用后继续用）。
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type EpisodeMusic, type Job, type MusicTrack } from './api';
import { fmt } from './i18n';
import { errText, usePT } from './shared';
import { SaveTag, useAutosave, useDraft } from './autosave';
import type { Storyboard } from './storyboard';

type SB = ReturnType<typeof usePT>['sb'];
const errMsg = (S: SB, e: unknown) => { const m = errText(e); return S.errors[m] || m; };
const secs = (n: number | null | undefined) => n == null ? '–' : n.toFixed(1);
/** 秒 → m:ss（长曲子选段时更好读） */
export const clock = (n: number | null | undefined) => {
  if (n == null || !Number.isFinite(n)) return '–';
  const m = Math.floor(n / 60), s = n - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
};
const AUDIO = /\.(mp3|wav|m4a|aac|ogg|flac)$/i;
const mb = (n: number) => (n / 1024 / 1024).toFixed(1) + ' MB';

export function MusicPanel({ S, sb, busy, remixing, onRemix, onChanged }: { S: SB; sb: Storyboard; busy: boolean; remixing: boolean; onRemix: () => void; /** 重新读分镜：看哪些镜头的配乐旧了 */ onChanged: () => Promise<unknown> }) {
  const M = S.mu;
  const ep = sb.episode;
  const [mu, setMu] = useState<EpisodeMusic | null>(null);
  const [err, setErr] = useState('');
  const [text, setText] = useState<string | null>(null);
  const [useNow, setUseNow] = useState(true);
  const [gen, setGen] = useState<Job | null>(null);
  const [switched, setSwitched] = useState(false);
  const [notes, setNotes] = useState<{ text: string; bad?: boolean }[]>([]);
  const [uploading, setUploading] = useState('');
  const load = useCallback(() => api.music(ep).then((m) => { setMu(m); setText((t) => t ?? m.prompt); }).catch((e) => setErr(errMsg(S, e))), [ep, S]);
  useEffect(() => { void load(); }, [load, sb.music?.track, sb.music?.outdated, remixing]);
  useEffect(() => {
    if (!gen || gen.state !== 'running') return;
    const t = setInterval(async () => {
      const j = await api.job(gen.id).catch(() => null);
      if (!j) return;
      setGen(j);
      if (j.state !== 'running') { void load(); if (j.state === 'done' && useNow) { setSwitched(true); onRemix(); } }
    }, 2000);
    return () => clearInterval(t);
  }, [gen?.id, gen?.state]);
  const pick = async (file: string | null, name: string) => {
    if (!window.confirm(file ? fmt(M.confirmSwitch, { t: name }) : M.confirmNone)) return;
    setErr('');
    try { setMu(await api.musicSetTrack(ep, file)); setSwitched(true); onRemix(); } catch (e) { setErr(errMsg(S, e)); }
  };
  // 选段自动保存；换进已出的镜头要点“更新配乐”，免得每拖一下就重做一遍
  const saveFrom = async (file: string, from: number, ack: () => void) => { const m = await api.musicSetTrack(ep, file, from); ack(); setMu(m); setSwitched(true); await onChanged(); };
  const generate = async () => {
    if (!text?.trim() || !window.confirm(M.confirmGen)) return;
    setErr('');
    try { setGen(await api.musicGenerate(ep, text.trim(), useNow)); } catch (e) { setErr(errMsg(S, e)); }
  };
  const importFiles = async (list: FileList | File[]) => {
    const files = Array.from(list);
    if (!files.length || uploading) return;
    const out: { text: string; bad?: boolean }[] = [];
    for (const f of files) {
      if (!AUDIO.test(f.name)) { out.push({ text: fmt(M.badType, { n: f.name }), bad: true }); continue; }
      setUploading(f.name);
      try { const t = await api.musicUpload(f); out.push({ text: fmt(M.uploaded, { n: t.name, s: clock(t.duration) }) }); }
      catch (e) { out.push({ text: fmt(M.uploadFail, { n: f.name, msg: errMsg(S, e) }), bad: true }); }
    }
    setUploading('');
    setNotes(out);
    void load();
  };
  const generating = gen?.state === 'running';
  const cur = mu?.tracks.find((t) => t.current);
  const D = mu?.videoDuration ?? null;
  return <section className="tv-card tv-sb-shotcard tv-sb-music">
    <div className="tv-sb-shothead"><div className="tv-grow">
      <h2>♪ {M.title}</h2>
      <p className="tv-muted">{M.hint}</p>
    </div></div>
    {err ? <pre className="tv-error">{err}</pre> : null}
    {!mu ? <p className="tv-muted">…</p> : <div className="tv-stack">
      <div className="tv-sb-level">
        <div className="tv-row tv-between">
          <div><b>{M.current}</b> <span className="tv-sb-state is-approved">{cur ? cur.name : mu.mode === 'chain' ? fmt(S.musicSummary, { n: sb.music?.cues ?? 0, x: mu.settings.crossfade }) : M.none}</span>
            <small className="tv-muted"> {cur ? fmt(M.len, { s: clock(cur.duration) }) + ' · ' : ''}{fmt(M.video, { s: clock(D) })}</small></div>
          <div className="tv-row">
            {sb.music?.outdated ? <><small className="tv-warn-text">{fmt(S.musicOutdated, { n: sb.music.outdated })}</small><button type="button" disabled={busy} onClick={onRemix}>{remixing ? S.remixing : S.remix}</button></> : null}
            {mu.track ? <button type="button" disabled={busy} onClick={() => pick(null, '')}>{M.none}</button> : null}
          </div>
        </div>
        {mu.trim && (mu.trim.to != null || mu.trim.loopFrom != null) && !(cur?.duration && D && cur.duration - (mu.trim.from || 0) >= D) ? <small className="tv-muted">{fmt(M.trim, { to: secs(mu.trim.to ?? cur?.duration), from: secs(mu.trim.loopFrom ?? 0) })}</small> : null}
        {mu.bed ? <div className="tv-sb-bed">
          <small className="tv-muted">{fmt(M.bed, { s: clock(mu.bed.duration) })}{mu.bed.passes && mu.bed.passes > 1 ? ' · ' + fmt(M.bedPasses, { n: mu.bed.passes, at: mu.bed.seams.map((x) => x[0].toFixed(0) + '–' + x[1].toFixed(0)).join('、') }) : ''}</small>
          <audio controls preload="none" src={mu.bed.url} />
        </div> : mu.track || mu.mode === 'chain' ? <p className="tv-muted">{M.bedMissing} {!sb.music?.outdated ? <button type="button" disabled={busy} onClick={onRemix}>{remixing ? S.remixing : S.remix}</button> : null}</p> : null}
        {switched && sb.composed && sb.composed.state !== 'rendering' ? <p className="tv-warn-text">{M.composeAgain}</p> : null}
      </div>

      {cur && D ? <SegmentPicker key={ep + ':' + cur.file} S={S} ep={ep} track={cur} video={D} from={mu.trim?.from ?? 0} busy={busy} outdated={!!sb.music?.outdated} onSave={(f, ack) => saveFrom(cur.file, f, ack)} /> : null}

      <Library S={S} mu={mu} video={D} busy={busy} uploading={uploading} notes={notes} onImport={importFiles} onPick={pick} />

      <div className="tv-sb-level">
        <b>{M.prompt}</b>
        <textarea rows={3} maxLength={2000} placeholder={M.promptPh} value={text ?? ''} onChange={(e) => setText(e.target.value)} />
        <div className="tv-row">
          <button type="button" className="is-primary" disabled={!text?.trim() || generating || busy} onClick={generate}>{generating ? M.generating : M.generate}</button>
          <label className="tv-check"><input type="checkbox" checked={useNow} onChange={(e) => setUseNow(e.target.checked)} />{M.useAfter}</label>
        </div>
        <small className="tv-muted">{M.genHint}</small>
        {gen && gen.state !== 'done' && gen.state !== 'running' && gen.error ? <pre className="tv-error">{gen.error.message}</pre> : null}
        {generating && gen?.log.length ? <small className="tv-muted">{gen.log[gen.log.length - 1]}</small> : null}
        {!generating && mu.lastGenerate ? <small className={mu.lastGenerate.ok ? 'tv-ok' : 'tv-warn-text'}>{mu.lastGenerate.ok ? fmt(M.lastOk, { file: mu.lastGenerate.file || '', s: secs(mu.lastGenerate.duration) }) : fmt(M.lastFail, { msg: mu.lastGenerate.message || mu.lastGenerate.code || '' })}</small> : null}
      </div>
    </div>}
  </section>;
}

/** 选段：波形上一个和成片一样长的高亮框，拖动选从第几秒开始；可以只试听这一段 */
function SegmentPicker({ S, ep, track, video, from: saved, busy, outdated, onSave }: { S: SB; ep: string; track: MusicTrack; video: number; from: number; busy: boolean; outdated: boolean; onSave: (from: number, ack: () => void) => Promise<void> }) {
  const M = S.mu;
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [dur, setDur] = useState(track.duration ?? 0);
  const A = usePT().auto;
  const { d, setD, dirty, ack, changed, undo } = useDraft({ from: saved });
  const from = d.from;
  const setFrom = (v: number) => setD({ from: v });
  const auto = useAutosave({ stamp: String(from), dirty, hold: busy ? A.busy : '', save: () => onSave(from, () => ack({ from })) });
  const [playing, setPlaying] = useState(false);
  const [head, setHead] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const dragRef = useRef<number | null>(null);
  useEffect(() => { api.musicPeaks(ep, track.file).then((p) => { setPeaks(p.peaks); if (p.duration) setDur(p.duration); }).catch((e) => setErr(errMsg(S, e))); }, [ep, track.file]);
  const long = dur > video + 0.5;
  const maxFrom = Math.max(0, Math.floor((dur - video) * 10) / 10);
  const clamp = (v: number) => Math.round(Math.min(maxFrom, Math.max(0, v)) * 10) / 10;

  useEffect(() => {
    const c = canvas.current;
    if (!c || !peaks || !dur) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    const css = getComputedStyle(c);
    const fg = css.getPropertyValue('--tv-wave').trim() || '#8a94a6';
    const on = css.getPropertyValue('--tv-wave-on').trim() || '#2f6fed';
    const x0 = (from / dur) * w, x1 = (Math.min(dur, from + video) / dur) * w;
    g.clearRect(0, 0, w, h);
    g.fillStyle = on; g.globalAlpha = 0.12; g.fillRect(x0, 0, x1 - x0, h); g.globalAlpha = 1;
    const bw = w / peaks.length;
    peaks.forEach((p, i) => {
      const x = i * bw, bh = Math.max(1, p * (h - 6));
      g.fillStyle = x + bw / 2 >= x0 && x + bw / 2 <= x1 ? on : fg;
      g.fillRect(x, (h - bh) / 2, Math.max(1, bw - 0.5), bh);
    });
    g.strokeStyle = on; g.lineWidth = 2; g.strokeRect(x0 + 1, 1, Math.max(2, x1 - x0 - 2), h - 2);
    if (head != null) { g.fillStyle = '#e5484d'; g.fillRect((head / dur) * w - 1, 0, 2, h); }
  }, [peaks, dur, from, video, head]);

  const timeAt = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * dur; };
  const down = (e: React.PointerEvent) => {
    if (!long || busy) return;
    const t = timeAt(e);
    if (t >= from && t <= from + video) dragRef.current = t - from;
    else { dragRef.current = video / 2; setFrom(clamp(t - video / 2)); }
    canvas.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => { if (dragRef.current != null) setFrom(clamp(timeAt(e) - dragRef.current)); };
  const up = () => { dragRef.current = null; };

  const play = () => {
    const a = audio.current;
    if (!a) return;
    if (playing) { a.pause(); return; }
    a.currentTime = long ? from : 0;
    void a.play();
  };
  const tick = () => {
    const a = audio.current;
    if (!a) return;
    setHead(a.currentTime);
    if (long && a.currentTime >= from + video) a.pause();
  };

  return <div className="tv-sb-level tv-sb-seg">
    <div className="tv-row tv-between">
      <b>{M.segTitle}</b>
      <small className="tv-muted">{long ? fmt(M.segRange, { a: clock(from), b: clock(from + video), d: clock(video) }) : ''}</small>
    </div>
    <small className="tv-muted">{long ? fmt(M.segHint, { d: clock(video), t: clock(dur) }) : fmt(M.segShort, { a: clock(dur), b: clock(video) })}</small>
    {err ? <small className="tv-warn-text">{err}</small> : null}
    <canvas ref={canvas} className={'tv-sb-wave' + (long ? ' is-long' : '')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label={M.segTitle} />
    <audio ref={audio} preload="metadata" src={track.url} onPlay={() => setPlaying(true)} onPause={() => { setPlaying(false); setHead(null); }} onEnded={() => setPlaying(false)} onTimeUpdate={tick} hidden />
    <div className="tv-row">
      {long ? <label className="tv-row">{M.segFrom}
        <input type="number" min={0} max={maxFrom} step={0.5} value={from} disabled={busy} onChange={(e) => setFrom(clamp(Number(e.target.value) || 0))} style={{ width: 90 }} />
        <small className="tv-muted">{M.segSec}</small></label> : null}
      <button type="button" onClick={play}>{playing ? M.segStop : long ? M.segPlay : M.segPlayAll}</button>
      {long ? <>
        <SaveTag a={auto} saved={outdated ? A.musicSaved : A.saved} />
        {changed ? <button type="button" title={A.undoHint} onClick={undo}>{A.undo}</button> : null}
      </> : null}
    </div>
  </div>;
}

/** 配乐库：一行导入条（可拖入）+ 搜索 + 紧凑列表（固定高度滚动），所有曲目共用一个试听播放器 */
function Library({ S, mu, video, busy, uploading, notes, onImport, onPick }: {
  S: SB; mu: EpisodeMusic; video: number | null; busy: boolean; uploading: string; notes: { text: string; bad?: boolean }[];
  onImport: (f: FileList | File[]) => void; onPick: (file: string, name: string) => void;
}) {
  const M = S.mu;
  const [drag, setDrag] = useState(false);
  const [q, setQ] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const [pos, setPos] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLAudioElement>(null);
  const shown = mu.tracks
    .filter((t) => !q.trim() || t.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((x, y) => Number(y.current) - Number(x.current));
  const toggle = (t: MusicTrack) => {
    const a = player.current;
    if (!a) return;
    if (playing === t.file) { a.pause(); return; }
    a.src = t.url; a.currentTime = 0; void a.play(); setPlaying(t.file); setPos(0);
  };
  const seek = (t: MusicTrack, e: React.MouseEvent<HTMLDivElement>) => {
    const a = player.current;
    if (!a || playing !== t.file || !t.duration) return;
    const r = e.currentTarget.getBoundingClientRect();
    a.currentTime = ((e.clientX - r.left) / r.width) * t.duration;
  };
  const dropProps = {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setDrag(true); },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setDrag(false); onImport(e.dataTransfer.files); }
  };
  return <div className={'tv-sb-level tv-sb-lib' + (drag ? ' is-over' : '')} {...dropProps}>
    <div className="tv-row tv-between">
      <h3 className="tv-sb-subhead">{M.library} <small className="tv-muted">{fmt(M.libCount, { n: mu.tracks.length })}</small></h3>
      {mu.tracks.length > 5 ? <input type="search" className="tv-sb-libsearch" placeholder={M.search} value={q} onChange={(e) => setQ(e.target.value)} /> : null}
    </div>
    <div className={'tv-sb-drop' + (uploading ? ' is-busy' : '')} role="button" tabIndex={0} title={fmt(M.libHint, { dir: 'data/video-studio/' + mu.library + '/' })}
      onClick={() => fileInput.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInput.current?.click(); }}>
      <b>{uploading ? fmt(M.uploading, { n: uploading }) : '＋ ' + M.drop}</b>
      <small className="tv-muted">{M.dropTypes}</small>
      <input ref={fileInput} type="file" accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*" multiple hidden onChange={(e) => { if (e.target.files) onImport(e.target.files); e.target.value = ''; }} />
    </div>
    {notes.map((n, i) => <small key={i} className={n.bad ? 'tv-warn-text' : 'tv-ok'}>{n.text}</small>)}
    <audio ref={player} preload="none" hidden onPause={() => setPlaying(null)} onEnded={() => setPlaying(null)} onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)} />
    {!mu.tracks.length ? <p className="tv-muted">{M.noTracks}</p> : !shown.length ? <p className="tv-muted">{M.noMatch}</p> :
      <ul className="tv-sb-libl">{shown.map((t) => {
        const on = playing === t.file;
        return <li key={t.file} className={(t.current ? 'is-current' : '') + (on ? ' is-playing' : '')}>
          <button type="button" className="tv-sb-play" aria-label={on ? M.segStop : M.segPlayAll} onClick={() => toggle(t)}>{on ? '❚❚' : '▶'}</button>
          <div className="tv-sb-libmain">
            <div className="tv-sb-libname"><b title={t.file}>{t.name}</b>
              {t.generated ? <span className="tv-tag">{M.aiTag}</span> : null}{t.source === 'episode' ? <span className="tv-tag">{M.episodeTag}</span> : null}
              {video && t.duration && t.duration > video ? <span className="tv-tag is-soft">{M.longShort}</span> : null}</div>
            {on && t.duration ? <div className="tv-sb-libbar" onClick={(e) => seek(t, e)}><i style={{ width: Math.min(100, (pos / t.duration) * 100) + '%' }} /></div>
              : <small className="tv-muted">{clock(t.duration)} · {mb(t.size)}</small>}
          </div>
          {t.current ? <span className="tv-sb-state is-approved">{M.inUse}</span> : <button type="button" disabled={busy} onClick={() => onPick(t.file, t.name)}>{M.use}</button>}
        </li>;
      })}</ul>}
  </div>;
}
