// 声音克隆页（2026-12-16，TASK-20261216-001）：本机 VoxCPM2 引擎（安装、加载、释放）、我的音色（参考录音 + 逐字稿）、试听。
// 2026-12-17（TASK-20261217-001）：放进素材库的“音色素材”分页；去掉“④ 用于视频配音”（改在 02 分镜处理 → 配音里选音色），
// 加“设为默认音色”（新建分集用它配旁白）。接口见 backend/voice-clone/CONTRACT.md，经 video-studio 的 /voice-clone/* 转发；默认音色是 video-studio 的 /voice/default。
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type CloneProfile, type CloneStatus, type Job, type VoiceDefault } from './api';
import { fmt } from './i18n';
import { errText, useJob, usePT, useT } from './shared';
import { NameInput, SaveTag, useAutosave, useDraft } from './autosave';
import { invalidateVoiceOptions } from './VoicePicker';

const PEER = 'voice-clone';

/** 页面上显示的引擎状态：未安装 / 安装中 / 已安装未加载 / 加载中 / 就绪 / 合成中 / 出错 */
function engineState(s: CloneStatus | null): string {
  if (!s) return 'stopped';
  if (s.install) return 'installing';
  if (!s.engine.ready) return 'notInstalled';
  return s.worker.state;
}

export function VoiceCloneView() {
  const V = usePT().vc;
  const [status, setStatus] = useState<CloneStatus | null>(null);
  const [profiles, setProfiles] = useState<CloneProfile[]>([]);
  const [sel, setSel] = useState<string>(() => localStorage.getItem('tv-vc-sel') || '');
  const select = (id: string) => { localStorage.setItem('tv-vc-sel', id); setSel(id); };
  const [err, setErr] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  const loadStatus = useCallback(async () => {
    try { setStatus(await api.cloneStatus()); setErr(''); } catch (e) { setErr(errText(e)); }
  }, []);
  const loadProfiles = useCallback(async () => {
    try {
      const r = await api.cloneProfiles();
      setProfiles(r.profiles);
      setSel((s) => (s && r.profiles.some((p) => p.id === s) ? s : r.profiles[0]?.id || ''));
    } catch (e) { setErr(errText(e)); }
  }, []);
  const [def, setDef] = useState<VoiceDefault | null>(null);
  const loadDef = useCallback(async () => { try { setDef(await api.voiceDefault()); } catch { setDef(null); } }, []);
  useEffect(() => { void loadStatus(); void loadProfiles(); void loadDef(); }, [loadStatus, loadProfiles, loadDef]);
  // 02 分镜处理的音色选择框用的是共享缓存：音色或默认音色变了就作废
  useEffect(() => { invalidateVoiceOptions(); }, [profiles, def]);
  // 安装、加载、合成时刷新得勤一些
  const active = !!status && (!!status.install || ['loading', 'busy', 'stopping'].includes(status.worker.state));
  useEffect(() => { const i = setInterval(() => { void loadStatus(); }, active ? 2500 : 15000); return () => clearInterval(i); }, [active, loadStatus]);

  const cur = profiles.find((p) => p.id === sel) || null;
  const onProfile = (p: CloneProfile) => setProfiles((list) => list.map((x) => (x.id === p.id ? p : x)));
  return <div className="tv-vc">
    <EngineCard status={status} onChanged={loadStatus} />
    <DefaultVoiceLine def={def} profiles={profiles} onDef={setDef} />
    {err ? <pre className="tv-error">{err}</pre> : null}
    <div className="tv-layout">
      <aside className="tv-list">
        <div className="tv-list-head"><h2>{V.title}</h2></div>
        <ul>{profiles.map((p) => <li key={p.id}><button type="button" className={p.id === sel ? 'is-active' : ''} onClick={() => select(p.id)}>
          <b>{p.name}{def?.custom && def.voice.voice_id === p.voiceId ? <span className="tv-tag is-default">{V.defaultBadge}</span> : null}</b>
          <small>{p.reference ? fmt(V.refSec, { s: p.reference.dur.toFixed(1) }) + ' · ' + V.mode[p.mode || 'reference'] : V.noRef}</small>
        </button></li>)}</ul>
        {creating ? <form className="tv-new" onSubmit={async (ev) => {
          ev.preventDefault();
          try { const p = await api.cloneCreate({ name }); setCreating(false); setName(''); await loadProfiles(); select(p.id); } catch (e) { setErr(errText(e)); }
        }}>
          <input required maxLength={40} autoFocus value={name} placeholder={V.namePh} onChange={(e) => setName(e.target.value)} />
          <div className="tv-row"><button type="submit" className="tv-primary">{V.create}</button><button type="button" onClick={() => setCreating(false)}>{V.cancel}</button></div>
        </form> : <button type="button" className="tv-add" onClick={() => setCreating(true)}>＋ {V.newVoice}</button>}
        <p className="tv-muted">{V.consent}</p>
      </aside>
      <div className="tv-main">
        {cur ? <ProfileEditor key={cur.id} profile={cur} status={status} def={def} onDef={setDef} onProfile={onProfile} onStatus={loadStatus} onDeleted={loadProfiles} /> : <p className="tv-note">{V.empty}</p>}
      </div>
    </div>
  </div>;
}

/** 新建分集的默认音色：显示现在是哪个，可以恢复内置 */
function DefaultVoiceLine({ def, profiles, onDef }: { def: VoiceDefault | null; profiles: CloneProfile[]; onDef: (d: VoiceDefault) => void }) {
  const V = usePT().vc;
  const [msg, setMsg] = useState('');
  if (!def) return null;
  const p = profiles.find((x) => x.voiceId === def.voice.voice_id);
  const name = def.custom ? (p?.name || def.label || def.voice.voice_id) : fmt(V.builtinV, { v: def.builtin.voice_id });
  return <div className="tv-card tv-vc-default">
    <div className="tv-row tv-between">
      <span><b>{fmt(V.defaultNow, { v: name })}</b>{def.custom ? <code className="tv-vc-id">{def.voice.voice_id}</code> : null}</span>
      {def.custom ? <button type="button" onClick={async () => { try { onDef(await api.setVoiceDefault(null)); setMsg(V.defaultReset); } catch (e) { setMsg(errText(e)); } }}>{V.resetDefault}</button> : null}
    </div>
    <small className="tv-muted">{V.defaultHint}</small>
    {msg ? <small className="tv-ok"> {msg}</small> : null}
  </div>;
}

function EngineCard({ status, onChanged }: { status: CloneStatus | null; onChanged: () => void }) {
  const V = usePT().vc;
  const t = useT();
  const [err, setErr] = useState('');
  const job = useJob((j) => { if (j.state !== 'done' && j.error) setErr(j.error.message); onChanged(); });
  // 打开页面时安装已经在跑：接上它的进度
  const installId = status?.install?.id;
  const track = job.track;
  const tracking = job.job?.id;
  useEffect(() => { if (status?.install && tracking !== status.install.id) track(status.install, PEER); }, [installId]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = engineState(status);
  const w = status?.worker;
  const running = job.job?.state === 'running';
  const run = async (fn: () => Promise<Job>) => { setErr(''); try { job.track(await fn(), PEER); onChanged(); } catch (e) { setErr(errText(e)); } };
  const p = running ? (job.job?.progress as (Job['progress'] & { bytes?: number; totalBytes?: number }) | null) : null;
  const pct = p ? (p.totalBytes ? Math.min(100, Math.round((100 * (p.bytes || 0)) / p.totalBytes)) : p.total ? Math.round((100 * (p.done || 0)) / p.total) : null) : null;
  const ok = st === 'ready' || st === 'busy';
  return <div className="tv-card tv-vc-engine">
    <div className="tv-card-head">
      <h2>{V.engine}</h2>
      <span className={'tv-chip ' + (ok ? 'is-ok' : st === 'error' || st === 'notInstalled' ? 'is-bad' : '')}><i />{V.st[st] || st}{ok && w?.device ? <b>{w.device}</b> : null}</span>
    </div>
    <p className="tv-muted">{V.engineDesc} {fmt(V.engineMem, { m: w?.idleMinutes ?? 15 })}</p>
    {status && !status.engine.ready && !status.install ? <>
      <p className="tv-muted">{V.installHint}</p>
      {status.engine.tools && !status.engine.tools.python && !status.engine.installed ? <p className="tv-note">{V.noPython}</p> : null}
    </> : null}
    <div className="tv-row">
      {status && !status.engine.ready ? <button type="button" className="tv-primary" disabled={!!status.install || running} onClick={() => run(api.cloneInstall)}>{V.install}</button> : null}
      {status?.engine.ready && (st === 'stopped' || st === 'error') ? <button type="button" disabled={running} onClick={() => run(api.cloneLoad)}>{V.load}</button> : null}
      {status?.engine.ready && (st === 'ready' || st === 'busy' || st === 'loading') ? <button type="button" onClick={async () => { try { await api.cloneUnload(); onChanged(); } catch (e) { setErr(errText(e)); } }}>{V.unload}</button> : null}
      {ok && w?.device && w.loadSeconds != null ? <small className="tv-muted">{fmt(V.device, { d: w.device, r: w.sampleRate ?? '?', s: w.loadSeconds })}</small> : null}
      {status?.engine.ready ? <small className="tv-muted">voxcpm {status.engine.packages.voxcpm} · torch {status.engine.packages.torch}</small> : null}
    </div>
    {pct != null ? <div className="tv-bar"><i style={{ width: pct + '%' }} /></div> : null}
    {st === 'error' && w?.lastError ? <pre className="tv-error">{w.lastError.message}</pre> : null}
    {err ? <pre className="tv-error">{err}</pre> : null}
    {job.job?.log.length ? <details className="tv-log" open={running}><summary>{t.log}</summary><pre>{job.job.log.join('\n')}</pre></details> : null}
  </div>;
}

function ProfileEditor({ profile, status, def, onDef, onProfile, onStatus, onDeleted }: { profile: CloneProfile; status: CloneStatus | null; def: VoiceDefault | null; onDef: (d: VoiceDefault) => void; onProfile: (p: CloneProfile) => void; onStatus: () => void; onDeleted: () => Promise<void> }) {
  const P = usePT();
  const V = P.vc;
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const isDefault = !!def?.custom && def.voice.voice_id === profile.voiceId;
  const [rename, setRename] = useState(false);
  const ready = !!status?.engine.ready;
  return <div className="tv-card tv-vc-profile">
    <div className="tv-card-head">
      {!rename ? <h2>{profile.name}</h2> : <NameInput value={profile.name} max={40} label={V.rename} onCancel={() => setRename(false)} onSave={async (name) => {
        setErr('');
        try { onProfile(await api.cloneUpdate(profile.id, { name })); setRename(false); return true; } catch (e) { setErr(errText(e)); return false; }
      }} />}
      <div className="tv-row">
        <code className="tv-vc-id">{profile.voiceId}</code>
        <CopyButton text={profile.voiceId} />
        {def ? <button type="button" className={isDefault ? '' : 'is-primary'} disabled={isDefault} title={isDefault ? V.isDefault : V.defaultHint} onClick={async () => {
          setErr(''); setNote('');
          try { onDef(await api.setVoiceDefault({ voice_id: profile.voiceId, speed: 1 }, profile.name)); setNote(V.defaultSet); } catch (e) { setErr(errText(e)); }
        }}>{isDefault ? '★ ' + V.isDefault : '☆ ' + V.setDefault}</button> : null}
        {!rename ? <button type="button" onClick={() => setRename(true)}>{V.rename}</button> : null}
        <button type="button" onClick={async () => {
          if (!window.confirm(fmt(V.confirmDelete, { name: profile.name }))) return;
          try { await api.cloneDelete(profile.id); await onDeleted(); } catch (e) { setErr(errText(e)); }
        }}>{V.deleteVoice}</button>
      </div>
    </div>
    {err ? <pre className="tv-error">{err}</pre> : null}
    {note ? <p className="tv-note">{note}</p> : null}
    <ReferenceBlock profile={profile} onProfile={onProfile} />
    <TranscriptBlock profile={profile} onProfile={onProfile} />
    <TryBlock profile={profile} ready={ready} onStatus={onStatus} />
  </div>;
}

function CopyButton({ text }: { text: string }) {
  const V = usePT().vc;
  const [done, setDone] = useState(false);
  return <button type="button" onClick={async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { window.prompt('', text); }
  }}>{done ? V.copied : V.copy}</button>;
}

/** 浏览器录音的格式：Chrome 是 webm，Safari 是 mp4（AAC） */
const extOf = (type: string) => (type.includes('webm') ? '.webm' : type.includes('ogg') ? '.ogg' : type.includes('mp4') || type.includes('aac') ? '.m4a' : type.includes('wav') ? '.wav' : '.webm');

function ReferenceBlock({ profile, onProfile }: { profile: CloneProfile; onProfile: (p: CloneProfile) => void }) {
  const V = usePT().vc;
  const [pi, setPi] = useState(0);
  const [rec, setRec] = useState<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; start: number } | null>(null);
  const [secs, setSecs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const recRef = useRef(rec);
  recRef.current = rec;
  useEffect(() => { if (!rec) return; const i = setInterval(() => setSecs(Math.floor((Date.now() - rec.start) / 1000)), 250); return () => clearInterval(i); }, [rec]);
  // 离开页面或换音色时关掉麦克风
  useEffect(() => () => { const r = recRef.current; if (r) { try { r.mr.stop(); } catch { /* 已停止 */ } r.stream.getTracks().forEach((x) => x.stop()); } }, []);
  const passage = V.prompts[pi % V.prompts.length];

  const save = async (file: File, transcript: string | null) => {
    setBusy(true); setErr(''); setNote('');
    try {
      let p = await api.cloneUploadReference(profile.id, file);
      if (transcript) { p = await api.cloneUpdate(profile.id, { text: transcript }); setNote(V.textAuto); }
      else if (p.textCleared) setNote(V.textCleared);
      onProfile(p);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  const start = async () => {
    setErr(''); setNote('');
    try {
      // 关掉浏览器的降噪、回声消除和自动增益：它们会改变音色
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      mr.start(250);
      setSecs(0);
      setRec({ mr, stream, chunks, start: Date.now() });
    } catch (e) { setErr(fmt(V.micDenied, { e: (e as Error)?.message || String(e) })); }
  };
  const stop = () => {
    const r = rec;
    if (!r) return;
    const text = passage;
    r.mr.onstop = () => {
      r.stream.getTracks().forEach((x) => x.stop());
      const type = r.mr.mimeType || 'audio/webm';
      void save(new File([new Blob(r.chunks, { type })], 'recording' + extOf(type), { type }), text);
    };
    r.mr.stop();
    setRec(null);
  };
  return <section className="tv-vc-step">
    <h3>{V.refTitle}</h3>
    <p className="tv-muted">{V.refHint}</p>
    <ul className="tv-vc-tips">{V.tips.map((x) => <li key={x}>{x}</li>)}</ul>
    <div className="tv-vc-prompt">
      <small>{V.readThis}</small>
      <p>{passage}</p>
      <button type="button" disabled={!!rec || busy} onClick={() => setPi(pi + 1)}>{V.another}</button>
    </div>
    <div className="tv-row">
      {rec ? <button type="button" className="tv-primary tv-vc-rec" onClick={stop}>{V.stop}</button>
        : <button type="button" className="tv-primary" disabled={busy} onClick={start}>{V.record}</button>}
      {rec ? <span className="tv-state is-running">{fmt(V.recording, { s: secs })}</span> : null}
      <label className={'tv-vc-file' + (busy || rec ? ' is-off' : '')}>
        <input type="file" accept="audio/*,.m4a,.webm,.caf,.aiff" disabled={busy || !!rec} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void save(f, null); }} />
        <span>{V.upload}</span>
      </label>
      {busy ? <span className="tv-state is-running">{V.uploading}</span> : null}
    </div>
    {profile.reference ? <div className="tv-row">
      <audio controls preload="metadata" src={api.cloneReferenceUrl(profile.id, profile.reference.at)} />
      <small className="tv-muted">{fmt(V.current, { s: profile.reference.dur.toFixed(1) })}</small>
    </div> : null}
    {note ? <p className="tv-note">{note}</p> : null}
    {err ? <pre className="tv-error">{err}</pre> : null}
  </section>;
}

function TranscriptBlock({ profile, onProfile }: { profile: CloneProfile; onProfile: (p: CloneProfile) => void }) {
  const P = usePT();
  const V = P.vc;
  const { d, setD, ack, changed, undo } = useDraft({ text: profile.text });
  const text = d.text;
  // 换行和连着的空格保存时会合成一个空格，不算改动
  const flat = text.replace(/\s+/g, ' ').trim();
  const auto = useAutosave({ stamp: flat, dirty: flat !== profile.text, save: async () => { const p = await api.cloneUpdate(profile.id, { text }); ack(d); onProfile(p); } });
  return <section className="tv-vc-step">
    <h3>{V.textTitle}{profile.mode ? <small className="tv-muted"> · {V.mode[profile.mode]}</small> : null}</h3>
    <p className="tv-muted">{V.textHint}</p>
    <textarea value={text} maxLength={1000} placeholder={V.textPh} onChange={(e) => setD({ text: e.target.value })} />
    <div className="tv-row">
      <SaveTag a={auto} />
      {changed ? <button type="button" title={P.auto.undoHint} onClick={undo}>{P.auto.undo}</button> : null}
    </div>
  </section>;
}

function TryBlock({ profile, ready, onStatus }: { profile: CloneProfile; ready: boolean; onStatus: () => void }) {
  const V = usePT().vc;
  const [text, setText] = useState(V.tryText);
  const [speed, setSpeed] = useState(1);
  const [results, setResults] = useState<{ file: string; dur: number; seconds: number | null; mode: string; text: string }[]>([]);
  const [err, setErr] = useState('');
  const asked = useRef('');
  const job = useJob((j) => {
    onStatus();
    if (j.state === 'done' && j.result) setResults((r) => [{ ...j.result, text: asked.current }, ...r].slice(0, 5));
    else if (j.error) setErr(j.error.message);
  });
  const running = job.job?.state === 'running';
  return <section className="tv-vc-step">
    <h3>{V.tryTitle}</h3>
    {!ready ? <p className="tv-muted">{V.needEngine}</p> : !profile.reference ? <p className="tv-muted">{V.needRef}</p> : null}
    <textarea value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
    <div className="tv-row">
      <label className="tv-vc-speed">{fmt(V.speed, { s: speed.toFixed(2) })}<input type="range" min={0.5} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} /></label>
      <button type="button" className="tv-primary" disabled={!ready || !profile.reference || running || !text.trim()} onClick={async () => {
        setErr('');
        asked.current = text.trim();
        try { job.track(await api.cloneSpeak({ profile: profile.id, text: text.trim(), speed }), PEER); onStatus(); } catch (e) { setErr(errText(e)); }
      }}>{running ? V.generating : V.generate}</button>
      {running ? <small className="tv-muted">{job.job?.log.at(-1)}</small> : <small className="tv-muted">{V.firstLoad}</small>}
    </div>
    {err ? <pre className="tv-error">{err}</pre> : null}
    {results.length ? <ul className="tv-vc-results">{results.map((r, i) => <li key={r.file}>
      <audio controls autoPlay={i === 0} preload="metadata" src={api.cloneOutputUrl(r.file)} />
      <small className="tv-muted">{fmt(V.result, { d: r.dur.toFixed(2), s: r.seconds ?? '?', mode: V.mode[r.mode] || r.mode })} · {r.text.slice(0, 40)}{r.text.length > 40 ? '…' : ''}</small>
    </li>)}</ul> : null}
  </section>;
}
