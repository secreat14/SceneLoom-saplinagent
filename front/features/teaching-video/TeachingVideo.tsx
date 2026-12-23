// 教学视频工作台：01 全局预览（分集、流水线、横竖屏、预览、脚本、配音、校验）+ 02 分镜处理 + 素材库（模型 / 音乐 / 音色 / 风格）。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, type EpisodeGroups, type EpisodeStatus, type FormatId, type Overview, type SavedStills, type Step, type StyleSummary, type VoiceConfig } from './api';
import { fmt, type T } from './i18n';
import { errText, useJob, useT, usePT } from './shared';
import { StoryboardView } from './StoryboardView';
import { LibraryView, type LibTab } from './LibraryView';
import { InterruptedNotice, UsageLine, confirmOverwrite, confirmVoiceCost } from './Guide';
import { EpisodeBrowser } from './EpisodeGroups';
import { Combo, LikeSelect } from './Pick';
import { SHOT_MAX } from './ShotList';
import { SaveTag, useAutosave } from './autosave';
import './teaching-video.css';

const STEPS: Step[] = ['voice', 'timeline', 'render', 'compose', 'verify'];
type Tab = 'studio' | 'edit' | 'assets';
// 2026-12-17：01 全局预览、02 分镜处理、素材库；声音克隆和风格并入素材库的二级分页。记住上次打开的页
const TABS: Tab[] = ['studio', 'edit', 'assets'];
/** 旧版记住的页（声音克隆、风格库）转到素材库里对应的二级分页 */
function initialTab(): Tab {
  const v = localStorage.getItem('tv-tab');
  if (v === 'voice' || v === 'styles') { localStorage.setItem('tv-lib-tab', v); localStorage.setItem('tv-tab', 'assets'); return 'assets'; }
  return TABS.includes(v as Tab) ? (v as Tab) : 'edit';
}

function Chip({ ok, label, value }: { ok: boolean | null; label: string; value: string }) {
  return <span className={'tv-chip ' + (ok ? 'is-ok' : ok === false ? 'is-bad' : '')}><i />{label}<b>{value}</b></span>;
}

export function TeachingVideo() {
  const t = useT();
  const P = usePT();
  const [tab, setTabRaw] = useState<Tab>(initialTab);
  const setTab = (k: Tab) => { localStorage.setItem('tv-tab', k); setTabRaw(k); };
  // 从别的页跳到素材库的某个二级分页（比如配音页的“管理音色”）
  const [libTab, setLibTab] = useState<LibTab | null>(null);
  const openLibrary = useCallback((k: LibTab) => { setLibTab(k); localStorage.setItem('tv-lib-tab', k); localStorage.setItem('tv-tab', 'assets'); setTabRaw('assets'); }, []);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string>('');
  // 记住上次选的分集：刷新、重启应用或一键生成跑完回来，仍停在这一集
  const [selected, setSelectedRaw] = useState<string>(() => localStorage.getItem('tv-ep') || '');
  const setSelected = useCallback((id: string) => { if (id) localStorage.setItem('tv-ep', id); setSelectedRaw(id); }, []);
  const [format, setFormat] = useState<FormatId>('landscape');

  const refresh = useCallback(async () => {
    try { const o = await api.overview(); setOverview(o); setError(''); setSelectedRaw((s) => (s && o.episodes.some((e) => e.id === s) ? s : o.episodes[0]?.id || '')); }
    catch (e) { setError(errText(e)); }
  }, []);
  useEffect(() => { void refresh(); const i = setInterval(() => { void refresh(); }, 10000); return () => clearInterval(i); }, [refresh]);

  const ep = overview?.episodes.find((e) => e.id === selected) || null;
  const s = overview?.services;
  return <section className="tv-root" data-page-region="teaching-video">
    <header className="tv-header">
      <div><h1>{t.title}</h1><p>{t.subtitle}</p></div>
      <div className="tv-chips">
        <Chip ok={s ? !s.render?.error : null} label={t.browser} value={s?.render?.browser ? (s.render.browser.channel === 'chrome' ? 'Chrome' : 'Chromium') + (s.render.browser.gpu ? ' · GPU' : '') : t.serviceDown} />
        <Chip ok={s ? !!s.compose?.ffmpeg?.libx264 : null} label={t.ffmpeg} value={s?.compose?.ffmpeg?.libx264 ? t.serviceOk : t.serviceDown} />
        <Chip ok={s ? !!s.voice?.configured : null} label={t.voice} value={s?.voice?.error ? t.serviceDown : s?.voice?.configured ? t.configured : t.notConfigured} />
      </div>
    </header>
    <nav className="tv-tabs" role="tablist">{TABS.map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>{P.tabNo[k] ? <span className="tv-tab-no">{P.tabNo[k]}</span> : null}{P.tabs[k]}</button>)}</nav>
    {error ? <pre className="tv-error">{error}</pre> : null}
    {tab === 'edit' ? <StoryboardView initialEp={selected} onEpisode={setSelected} onGoExport={() => setTab('studio')} onOpenLibrary={openLibrary} /> : tab === 'assets' ? <LibraryView key={libTab || ''} initial={libTab} /> : <div className="tv-layout">
      <EpisodeList t={t} overview={overview} selected={selected} onSelect={setSelected} onCreated={async (id) => { await refresh(); setSelected(id); setTab('edit'); }}
        onGroups={(g) => setOverview((o) => (o ? { ...o, episodeGroups: g } : o))} onEpisodesChanged={() => { void refresh(); }} />
      <div className="tv-main">
        <p className="tv-muted tv-studio-hint">{P.studioHint}</p>
        {ep ? <EpisodePanel key={ep.id} t={t} ep={ep} format={format} setFormat={setFormat} refresh={refresh} styles={overview?.styles || []} /> : <p className="tv-muted">{t.empty}</p>}
        <VoiceSettings t={t} onChange={refresh} />
        <ConsistencyCheck t={t} />
      </div>
    </div>}
  </section>;
}

function EpisodeList({ t, overview, selected, onSelect, onCreated, onGroups, onEpisodesChanged }: { t: T; overview: Overview | null; selected: string; onSelect: (id: string) => void; onCreated: (id: string) => void; onGroups: (g: EpisodeGroups) => void; onEpisodesChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ id: '', title: '', shots: 5, like: '' });
  const { b3 } = usePT();
  const [err, setErr] = useState('');
  return <aside className="tv-list">
    <h2>{t.episodes}</h2>
    {/* 检索 + 用户自建分组（2026-12-11）；没有分组时就是原来的平铺列表 */}
    <EpisodeBrowser episodes={overview?.episodes || []} groups={overview?.episodeGroups} selected={selected} onSelect={onSelect} onGroups={onGroups} onEpisodesChanged={onEpisodesChanged} />
    {open ? <form className="tv-new" onSubmit={async (ev) => {
      ev.preventDefault();
      try { await api.create({ ...form, like: form.like || undefined, lang: b3.en ? 'en' : 'zh' }); setOpen(false); setErr(''); onCreated(form.id); } catch (e) { setErr(errText(e)); }
    }}>
      <label>{t.epId}<input required pattern="[a-z][a-z0-9_\-]{0,39}" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} /></label>
      <label>{t.epTitle}<input required maxLength={40} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label>{t.epShots}<input type="number" required min={1} max={SHOT_MAX} value={form.shots || ''} onChange={(e) => setForm({ ...form, shots: Number(e.target.value) })} /><small>{t.epShotsHint}</small></label>
      <LikeSelect episodes={overview?.episodes || []} value={form.like} onChange={(v) => setForm({ ...form, like: v })} />
      {err ? <pre className="tv-error">{err}</pre> : null}
      <div className="tv-row"><button type="submit" className="tv-primary">{t.create}</button><button type="button" onClick={() => setOpen(false)}>{t.cancel}</button></div>
    </form> : <button type="button" className="tv-add" onClick={() => setOpen(true)}>＋ {t.newEpisode}</button>}
  </aside>;
}

function stepState(ep: EpisodeStatus, f: FormatId, step: Step | 'code'): 'done' | 'stale' | 'todo' {
  const fs = ep.formats[f];
  if (step === 'code') return ep.hasCode ? 'done' : 'todo';
  if (step === 'voice') return ep.voiced >= ep.lines && ep.lines > 0 ? 'done' : ep.voiced ? 'stale' : 'todo';
  if (step === 'timeline') return ep.timeline ? (ep.timeline.stale ? 'stale' : 'done') : 'todo';
  if (step === 'render') return fs.frames && fs.renderedFrames >= fs.frames && !fs.renderStale ? 'done' : fs.renderedFrames ? 'stale' : 'todo';
  if (step === 'compose') return fs.video ? 'done' : 'todo';
  return fs.verify ? (fs.verify.ok ? 'done' : 'stale') : 'todo';
}

function EpisodePanel({ t, ep, format, setFormat, refresh, styles }: { t: T; ep: EpisodeStatus; format: FormatId; setFormat: (f: FormatId) => void; refresh: () => Promise<void>; styles: StyleSummary[] }) {
  const P = usePT();
  const [err, setErr] = useState('');
  const run = useJob(() => { void refresh(); });
  const fs = ep.formats[format];
  const busy = run.job?.state === 'running';
  const start = async (steps: Step[]) => {
    setErr('');
    try {
      if (!ep.hasCode && steps.includes('render')) throw new Error(fmt(t.codeMissing, { id: ep.id }));
      if (steps.includes('voice') && !(await confirmVoiceCost(P, ep.id))) return;
      if (steps.includes('compose') && !(await confirmOverwrite(P, ep.id, 'pipeline', format))) return;
      run.track(await api.run(ep.id, format, steps));
    } catch (e) { setErr(errText(e)); }
  };
  const p = run.job?.progress;
  const pct = p?.frames ? Math.round((100 * (p.frame || 0)) / p.frames) : p?.total ? Math.round((100 * (p.done || 0)) / p.total) : null;
  const eta = p?.frames && p.msPerFrame ? Math.ceil(((p.frames - (p.frame || 0)) * p.msPerFrame) / 60000) : null;
  const detail: Record<string, string> = {
    script: fmt(t.lines, { a: ep.lines, b: ep.lines }),
    voice: fmt(t.lines, { a: ep.voiced, b: ep.lines }),
    timeline: ep.timeline ? fmt(t.duration, { s: ep.timeline.duration.toFixed(1) }) : '–',
    render: fs.frames ? fmt(t.frames, { a: fs.renderedFrames, b: fs.frames }) : '–',
    compose: fs.video ? (fs.video.bytes / 1048576).toFixed(1) + ' MB' : '–',
    verify: fs.verify ? fs.verify.passed + '/' + fs.verify.total : '–',
    code: ep.hasCode ? '✓' : '–'
  };
  return <div className="tv-card">
    <div className="tv-card-head">
      <h2><span className="tv-ep-num">{ep.episode}</span>{ep.title}</h2>
      <div className="tv-seg">{(['landscape', 'portrait'] as FormatId[]).map((f) => <button type="button" key={f} disabled={busy} className={f === format ? 'is-on' : ''} onClick={() => setFormat(f)}>{t[f]}</button>)}</div>
    </div>
    <ol className="tv-steps">
      {(['script', 'code', ...STEPS] as const).map((step) => {
        const st = step === 'script' ? 'done' : stepState(ep, format, step);
        return <li key={step} className={'is-' + st}>
          <span>{t.steps[step]}</span><small>{st === 'stale' ? t.stale : detail[step]}</small>
          {STEPS.includes(step as Step) ? <button type="button" disabled={busy} title={t.runStep} onClick={() => start([step as Step])}>▶</button> : null}
        </li>;
      })}
    </ol>
    <div className="tv-row tv-style-pick">
      <label>{P.style} <select value={ep.style} disabled={busy} onChange={async (e) => { setErr(''); try { await api.setStyle(ep.id, e.target.value); await refresh(); } catch (er) { setErr(errText(er)); } }}>
        {(styles.some((x) => x.id === ep.style) ? styles : [...styles, { id: ep.style, name: ep.style, swatch: [] } as unknown as StyleSummary]).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select></label>
      <span className="tv-swatch">{styles.find((x) => x.id === ep.style)?.swatch.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
      <small className="tv-muted">{fs.renderedStyle && fs.renderedStyle !== ep.style ? '⚠ ' + fs.renderedStyle + ' → ' + ep.style + ' · ' : ''}{P.styleHint}</small>
    </div>
    <InterruptedNotice episode={ep.id} kinds={['pipeline']} refreshKey={run.job?.state} onRetried={(j) => run.track(j)} />
    {ep.hasCode === false ? <p className="tv-note">{fmt(t.codeMissing, { id: ep.id })}</p> : null}
    <div className="tv-row">
      <button type="button" className="tv-primary" disabled={busy} onClick={() => start(STEPS)}>{t.runAll}</button>
      {busy ? <button type="button" onClick={async () => { if (run.job) run.track(await api.cancel(run.job.id)); }}>{t.stop}</button> : null}
      {run.job ? <span className={'tv-state is-' + run.job.state}>{p?.step ? p.step + ' · ' : ''}{run.job.state === 'running' ? t.running : run.job.state === 'done' ? t.done : t.failed}{pct != null && busy ? ' · ' + pct + '%' : ''}{eta != null && busy ? ' · ' + fmt(t.eta, { m: eta }) : ''}</span> : null}
    </div>
    {busy && pct != null ? <div className="tv-bar"><i style={{ width: pct + '%' }} /></div> : null}
    {err ? <pre className="tv-error">{err}</pre> : null}
    {run.job?.error ? <pre className="tv-error">{run.job.error.message}</pre> : null}
    {run.job?.log.length ? <details className="tv-log" open={busy}><summary>{t.log}</summary><pre>{run.job.log.join('\n')}</pre></details> : null}
    <VideoBlock t={t} ep={ep} format={format} />
    <Stills t={t} ep={ep} format={format} />
    <ScriptEditor key={ep.id} t={t} ep={ep} onSaved={refresh} />
  </div>;
}

function VideoBlock({ t, ep, format }: { t: T; ep: EpisodeStatus; format: FormatId }) {
  const P = usePT();
  const fs = ep.formats[format];
  if (!fs.video) return <p className="tv-muted">{t.noVideo}</p>;
  // 服务返回的是相对数据目录的路径（episodes/<id>/out/...），文件接口要的是分集内的路径
  const rel = fs.video.file.replace(/^episodes\/[^/]+\//, '');
  const srt = rel.replace(/\.mp4$/, '.srt');
  return <div className="tv-video">
    <video key={fs.video.file + fs.video.mtime} className={'is-' + format} controls preload="metadata" src={api.fileUrl(ep.id, rel) + '?v=' + Math.round(fs.video.mtime)} />
    <div className="tv-row">
      <a className="tv-primary" href={api.fileUrl(ep.id, rel, true)}>{t.download}</a>
      <a href={api.fileUrl(ep.id, srt, true)}>{t.srt}</a>
      <a href={api.fileUrl(ep.id, rel.replace(/\.mp4$/, '.vtt'), true)}>{t.vtt}</a>
      {fs.video.source ? <small className="tv-muted">{fmt(P.sourceLabel, { s: P.composeSource[fs.video.source] || fs.video.source })} · {new Date(fs.video.mtime).toLocaleString()}</small> : null}
      {fs.verify ? <span className={'tv-state is-' + (fs.verify.ok ? 'done' : 'failed')}>{fmt(fs.verify.ok ? t.verifyOk : t.verifyBad, { p: fs.verify.passed, t: fs.verify.total })}</span> : null}
    </div>
  </div>;
}

// 抽帧预览：出完由服务自动保存（每个画幅一份），打开页面直接显示上次的结果，并提示生成后是否有改动
function Stills({ t, ep, format }: { t: T; ep: EpisodeStatus; format: FormatId }) {
  const [saved, setSaved] = useState<SavedStills | null>(null);
  const [err, setErr] = useState('');
  const key = useRef('');
  key.current = ep.id + '/' + format;
  const load = useCallback(async () => {
    const k = ep.id + '/' + format;
    try { const r = await api.savedStills(ep.id, format); if (key.current === k) setSaved(r); } catch { if (key.current === k) setSaved(null); }
  }, [ep.id, format]);
  useEffect(() => { setSaved(null); setErr(''); void load(); }, [load]);
  const job = useJob((j) => { if (j.state === 'done') void load(); else setErr(j.error?.message || ''); });
  // 片头一帧，正片均匀取 5 帧
  const times = useMemo(() => { const tl = ep.timeline; if (!tl) return [1.5]; const t0 = tl.segments[0]?.start ?? 0; return [1.5, ...Array.from({ length: 5 }, (_, i) => t0 + (tl.duration - t0) * (i + 0.5) / 5)]; }, [ep.timeline]);
  const files = saved?.files || [];
  const running = job.job?.state === 'running';
  return <details className="tv-sub" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) void load(); }}>
    <summary>{t.preview}{files.length && saved?.at ? <small className="tv-muted"> · {fmt(t.stillsSaved, { n: files.length, time: new Date(saved.at).toLocaleString() })}</small> : null}</summary>
    <div className="tv-row"><button type="button" disabled={running} onClick={async () => { setErr(''); try { job.track(await api.stills(ep.id, format, times), 'video-render'); } catch (e) { setErr(errText(e)); } }}>{running ? t.running : files.length ? t.remakeStills : t.makeStills}</button></div>
    {saved?.stale && files.length ? <p className="tv-warn-text">{fmt(t.stillsStale, { why: t.stillsWhy[saved.stale] })}</p> : null}
    {err ? <pre className="tv-error">{err}</pre> : null}
    <div className={'tv-stills is-' + format}>{files.map((f) => <img key={f} alt={f} src={api.fileUrl(ep.id, 'stills/' + f) + '?v=' + encodeURIComponent(saved?.at || '')} />)}</div>
  </details>;
}

function ScriptEditor({ t, ep, onSaved }: { t: T; ep: EpisodeStatus; onSaved: () => Promise<void> }) {
  const A = usePT().auto;
  const [text, setText] = useState('');
  /** 上次读到或存好的内容：保存前先核对，别处改过就不覆盖 */
  const [base, setBase] = useState('');
  const [msg, setMsg] = useState('');
  const [lint, setLint] = useState<{ ok: boolean; results: { name: string; ok: boolean; detail: string }[] } | null>(null);
  const load = () => api.episode(ep.id).then((r) => { const s = JSON.stringify(r.script, null, 2); setText(s); setBase(s); setMsg(''); }).catch((e) => setMsg(errText(e)));
  useEffect(() => { void load(); }, [ep.id]);
  const flat = (s: string) => { try { return JSON.stringify(JSON.parse(s)); } catch { return ''; } };
  const now = useMemo(() => flat(text), [text]);
  const auto = useAutosave({
    stamp: now, dirty: !!base && text !== base && now !== flat(base), hold: now ? '' : A.badJson,
    save: async () => {
      const sent = text;
      if (JSON.stringify((await api.episode(ep.id)).script) !== flat(base)) throw new Error(A.scriptElsewhere);
      setMsg('');
      try { await api.saveScript(ep.id, JSON.parse(sent)); } catch (e) { setMsg(t.invalid + '\n' + errText(e)); throw e; }
      setBase(sent); await onSaved();
    }
  });
  return <details className="tv-sub">
    <summary>{t.script}</summary>
    <p className="tv-muted">{t.scriptHint}</p>
    <textarea className="tv-script" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
    <div className="tv-row">
      <SaveTag a={auto} />
      {auto.state === 'error' || auto.state === 'held' ? <button type="button" onClick={() => { void load(); }}>{A.reloadScript}</button> : null}
      <button type="button" disabled={!ep.hasCode} onClick={async () => { try { await auto.flush(); setLint(await api.lint(ep.id)); } catch (e) { setMsg(errText(e)); } }}>{t.lint}</button>
      {msg ? <span className="tv-muted">{msg.split('\n')[0]}</span> : null}
    </div>
    {msg.includes('\n') ? <pre className="tv-error">{msg}</pre> : null}
    {lint ? <ul className="tv-results">{lint.results.map((r) => <li key={r.name} className={r.ok ? 'is-ok' : 'is-bad'}>{r.ok ? '✔' : '✘'} {r.name}{r.detail ? ' — ' + r.detail : ''}</li>)}</ul> : null}
  </details>;
}

function VoiceSettings({ t, onChange }: { t: T; onChange: () => Promise<void> }) {
  const [cfg, setCfg] = useState<VoiceConfig | null>(null);
  const [key, setKey] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { api.voiceConfig().then(setCfg).catch((e) => setMsg(errText(e))); }, []);
  if (!cfg) return msg ? <pre className="tv-error">{msg}</pre> : null;
  const save = async (b: { region?: string; model?: string; apiKey?: string }) => {
    try { const next = await api.saveVoice(b); setCfg(next); setKey(''); setMsg(t.saved); await onChange(); } catch (e) { setMsg(errText(e)); }
  };
  return <details className="tv-card tv-sub" open={!cfg.configured}>
    <summary>{t.voiceSettings} · <span className={cfg.configured ? 'tv-ok' : 'tv-bad'}>{cfg.configured ? t.configured : t.notConfigured}</span></summary>
    <p className="tv-muted">{t.voiceHint}</p>
    {cfg.configured ? <UsageLine /> : null}
    <div className="tv-form">
      <label>{t.region}<select value={cfg.region} onChange={(e) => save({ region: e.target.value })}>{Object.entries(cfg.regions).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}</select></label>
      <label>{t.model}<Combo lazy label={t.model} maxLength={60} options={cfg.models} value={cfg.model} onChange={(v) => { void save({ model: v }); }} /></label>
      <label>{t.apiKey}<input type="password" autoComplete="off" value={key} placeholder={t.keyPlaceholder} onChange={(e) => setKey(e.target.value)} /></label>
    </div>
    <div className="tv-row">
      <button type="button" className="tv-primary" disabled={!key} onClick={() => save({ apiKey: key })}>{t.save}</button>
      {cfg.configured ? <button type="button" onClick={async () => { try { setCfg(await api.deleteVoiceKey()); await onChange(); } catch (e) { setMsg(errText(e)); } }}>{t.deleteKey}</button> : null}
      {msg ? <span className="tv-muted">{msg}</span> : null}
    </div>
  </details>;
}

function ConsistencyCheck({ t }: { t: T }) {
  const [err, setErr] = useState('');
  const job = useJob(() => {});
  const r = job.job?.state === 'done' ? job.job.result : null;
  const go = async (updateLock: boolean) => { setErr(''); try { job.track(await api.check(updateLock), 'video-render'); } catch (e) { setErr(errText(e)); } };
  return <details className="tv-card tv-sub">
    <summary>{t.check}{r ? ' · ' + r.passed + '/' + r.total : ''}</summary>
    <p className="tv-muted">{t.checkHint}</p>
    <div className="tv-row">
      <button type="button" className="tv-primary" disabled={job.job?.state === 'running'} onClick={() => go(false)}>{job.job?.state === 'running' ? t.running : t.runCheck}</button>
      {r && !r.ok ? <button type="button" onClick={() => go(true)}>{t.updateLock}</button> : null}
    </div>
    {err ? <pre className="tv-error">{err}</pre> : null}
    {job.job?.error ? <pre className="tv-error">{job.job.error.message}</pre> : null}
    {r ? <ul className="tv-results">{r.results.map((x: { name: string; ok: boolean; detail: string }, i: number) => <li key={i} className={x.ok ? 'is-ok' : 'is-bad'}>{x.ok ? '✔' : '✘'} {x.name}{x.detail ? ' — ' + x.detail : ''}</li>)}</ul> : job.job?.state === 'running' ? <pre className="tv-log-inline">{job.job.log.slice(-6).join('\n')}</pre> : null}
  </details>;
}
