// 声音克隆页（2026-12-16，TASK-20261216-001）：本机 VoxCPM2 引擎（安装、加载、释放）、我的音色、试听。
// 2026-12-17（TASK-20261217-001）：放进素材库的“音色素材”分页；去掉“④ 用于视频配音”（改在 02 分镜处理 → 配音里选音色），
// 加“设为默认音色”（新建分集用它配旁白）。
// 2026-12-23（TASK-20261223-001）：只有极致克隆。写要朗读的文字并保存 → 录音 → 生成（固定，不再改）→ 最下面试听。
// 2026-12-31（TASK-20261231-001）：模型不随安装包带，在引擎卡片里一键下载（名称、官方地址、进度、暂停后接着下）。
// 接口见 backend/voice-clone/CONTRACT.md，经 video-studio 的 /voice-clone/* 转发；默认音色是 video-studio 的 /voice/default。
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type CloneProfile, type CloneStatus, type Job, type VoiceDefault } from './api';
import { fmt } from './i18n';
import { errText, useJob, usePT, useT } from './shared';
import { NameInput } from './autosave';
import { invalidateVoiceOptions } from './VoicePicker';

const PEER = 'voice-clone';

/** 页面上显示的引擎状态：未下载 / 下载中 / 已下载未加载 / 加载中 / 就绪 / 合成中 / 出错 */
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
          <small>{p.stage === 'fixed' && p.reference ? fmt(V.stage.fixed, { s: p.reference.dur.toFixed(1) }) : V.stage[p.stage]}</small>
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

type VC = ReturnType<typeof usePT>['vc'];
type DownloadProgress = NonNullable<Job['progress']> & { step?: string; bytes?: number; totalBytes?: number; speed?: number | null; source?: string | null };
/** Python 环境要下载的大小（PyPI 上的 PyTorch 等），安装包里已经带了就不用 */
const PACKAGES_BYTES = 2e9;
const needGB = (e: CloneStatus['engine']) => { const n = ((e.installed ? 0 : PACKAGES_BYTES) + e.model.bytes - e.model.downloaded) / 1e9; return n < 1 ? n.toFixed(1) : String(Math.round(n)); };
function downloadText(V: VC, p: DownloadProgress | null): string {
  if (!p) return V.dl.start;
  if (p.step === 'venv' || p.step === 'packages') return V.dl.packages;
  if (p.step === 'verify') return V.dl.verify;
  if (!p.totalBytes) return V.dl.start;
  const left = p.speed ? (p.totalBytes - (p.bytes || 0)) / p.speed : null;
  return [
    fmt(V.dl.size, { a: ((p.bytes || 0) / 1e9).toFixed(2), b: (p.totalBytes / 1e9).toFixed(2), p: Math.floor((100 * (p.bytes || 0)) / p.totalBytes) }),
    p.speed ? fmt(V.dl.speed, { s: (p.speed / 1e6).toFixed(1) }) : '',
    left != null ? (left < 90 ? V.dl.soon : left > 5400 ? fmt(V.dl.hours, { h: (left / 3600).toFixed(1) }) : fmt(V.dl.minutes, { m: Math.round(left / 60) })) : '',
    p.source ? fmt(V.dl.from, { s: p.source }) : ''
  ].filter(Boolean).join(' · ');
}

/** 模型的名称、官方地址、大小和保存位置 */
function ModelInfo({ engine }: { engine: CloneStatus['engine'] }) {
  const V = usePT().vc;
  const m = engine.model;
  return <dl className="tv-vc-model">
    <dt>{V.modelName}</dt><dd><code>{m.repo}</code></dd>
    <dt>{V.modelUrl}</dt><dd>{m.sources.map((s) => <a key={s.id} href={s.page} target="_blank" rel="noreferrer">{s.page}</a>)}</dd>
    {!m.ready ? <><dt>{V.modelSize}</dt><dd>{fmt(V.modelSizeV, { g: (m.bytes / 1e9).toFixed(1), dir: m.dir })}{engine.installed ? '' : ' ' + V.packagesToo}</dd></> : null}
  </dl>;
}

function EngineCard({ status, onChanged }: { status: CloneStatus | null; onChanged: () => void }) {
  const V = usePT().vc;
  const t = useT();
  const [err, setErr] = useState('');
  const job = useJob((j) => { if (j.state !== 'done' && j.state !== 'cancelled' && j.error) setErr(j.error.message); onChanged(); });
  // 打开页面时下载已经在跑：接上它的进度
  const installId = status?.install?.id;
  const track = job.track;
  const tracking = job.job?.id;
  useEffect(() => { if (status?.install && tracking !== status.install.id) track(status.install, PEER); }, [installId]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = engineState(status);
  const w = status?.worker;
  const running = job.job?.state === 'running';
  const run = async (fn: () => Promise<Job>) => { setErr(''); try { job.track(await fn(), PEER); onChanged(); } catch (e) { setErr(errText(e)); } };
  const p = running ? (job.job?.progress as DownloadProgress | null) : null;
  const pct = p?.totalBytes ? Math.min(100, Math.floor((100 * (p.bytes || 0)) / p.totalBytes)) : null;
  const installing = !!status?.install || (running && job.job?.kind === 'install');
  const [stopping, setStopping] = useState(false);
  const pause = async () => {
    const id = job.job?.id || status?.install?.id;
    if (!id) return;
    setStopping(true);
    try { await api.cancel(id, PEER); } catch (e) { setErr(errText(e)); }
  };
  useEffect(() => { if (!installing) setStopping(false); }, [installing]);
  const ok = st === 'ready' || st === 'busy';
  return <div className="tv-card tv-vc-engine">
    <div className="tv-card-head">
      <h2>{V.engine}</h2>
      <span className={'tv-chip ' + (ok ? 'is-ok' : st === 'error' || st === 'notInstalled' ? 'is-bad' : '')}><i />{V.st[st] || st}{ok && w?.device ? <b>{w.device}</b> : null}</span>
    </div>
    <p className="tv-muted">{V.engineDesc} {fmt(V.engineMem, { m: w?.idleMinutes ?? 15 })}</p>
    {status ? <ModelInfo engine={status.engine} /> : null}
    {status && !status.engine.ready && !installing && status.engine.tools && !status.engine.tools.python && !status.engine.installed ? <p className="tv-note">{V.noPython}</p> : null}
    {installing ? <div className="tv-vc-dl" role="status">
      <div className="tv-bar"><i style={{ width: (pct ?? 0) + '%' }} /></div>
      <div className="tv-row tv-between">
        <small>{downloadText(V, p)}</small>
        <button type="button" disabled={stopping} onClick={pause}>{stopping ? V.pausing : V.pause}</button>
      </div>
    </div> : null}
    <div className="tv-row">
      {status && !status.engine.ready && !installing ? <>
        <button type="button" className="tv-primary" onClick={() => run(api.cloneInstall)}>{fmt(status.engine.model.downloaded > 0 ? V.resume : V.download, { g: needGB(status.engine) })}</button>
        <small className="tv-muted">{status.engine.model.downloaded > 0 ? fmt(V.partHint, { p: Math.floor((100 * status.engine.model.downloaded) / status.engine.model.bytes) }) : V.downloadHint}</small>
      </> : null}
      {status?.engine.ready && (st === 'stopped' || st === 'error') ? <button type="button" disabled={running} onClick={() => run(api.cloneLoad)}>{V.load}</button> : null}
      {status?.engine.ready && (st === 'ready' || st === 'busy' || st === 'loading') ? <button type="button" onClick={async () => { try { await api.cloneUnload(); onChanged(); } catch (e) { setErr(errText(e)); } }}>{V.unload}</button> : null}
      {ok && w?.device && w.loadSeconds != null ? <small className="tv-muted">{fmt(V.device, { d: w.device, r: w.sampleRate ?? '?', s: w.loadSeconds })}</small> : null}
      {status?.engine.ready ? <small className="tv-muted">voxcpm {status.engine.packages.voxcpm} · torch {status.engine.packages.torch}</small> : null}
    </div>
    {st === 'error' && w?.lastError ? <pre className="tv-error">{w.lastError.message}</pre> : null}
    {err ? <pre className="tv-error">{err}</pre> : null}
    {job.job?.log.length ? <details className="tv-log"><summary>{t.log}</summary><pre>{job.job.log.join('\n')}</pre></details> : null}
  </div>;
}

function ProfileEditor({ profile, status, def, onDef, onProfile, onStatus, onDeleted }: { profile: CloneProfile; status: CloneStatus | null; def: VoiceDefault | null; onDef: (d: VoiceDefault) => void; onProfile: (p: CloneProfile) => void; onStatus: () => void; onDeleted: () => Promise<void> }) {
  const P = usePT();
  const V = P.vc;
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const isDefault = !!def?.custom && def.voice.voice_id === profile.voiceId;
  const [rename, setRename] = useState(false);
  // 正在录音或处理录音：这时不能改文字
  const [recording, setRecording] = useState(false);
  const fixed = profile.stage === 'fixed';
  return <div className="tv-card tv-vc-profile">
    <div className="tv-card-head">
      {!rename ? <h2>{profile.name}</h2> : <NameInput value={profile.name} max={40} label={V.rename} onCancel={() => setRename(false)} onSave={async (name) => {
        setErr('');
        try { onProfile(await api.cloneUpdate(profile.id, { name })); setRename(false); return true; } catch (e) { setErr(errText(e)); return false; }
      }} />}
      <div className="tv-row">
        {fixed ? <><code className="tv-vc-id">{profile.voiceId}</code><CopyButton text={profile.voiceId} /></> : null}
        {fixed && def ? <button type="button" className={isDefault ? '' : 'is-primary'} disabled={isDefault} title={isDefault ? V.isDefault : V.defaultHint} onClick={async () => {
          setErr(''); setNote('');
          try { onDef(await api.setVoiceDefault({ voice_id: profile.voiceId, speed: 1 }, profile.name)); setNote(V.defaultSet); } catch (e) { setErr(errText(e)); }
        }}>{isDefault ? '★ ' + V.isDefault : '☆ ' + V.setDefault}</button> : null}
        {!rename ? <button type="button" onClick={() => setRename(true)}>{V.rename}</button> : null}
        <button type="button" onClick={async () => {
          if (!window.confirm(fmt(fixed ? V.confirmDelete : V.confirmDeleteDraft, { name: profile.name }))) return;
          try { await api.cloneDelete(profile.id); await onDeleted(); } catch (e) { setErr(errText(e)); }
        }}>{V.deleteVoice}</button>
      </div>
    </div>
    {err ? <pre className="tv-error">{err}</pre> : null}
    {note ? <p className="tv-note">{note}</p> : null}
    {fixed ? <FixedBlock profile={profile} /> : <>
      <ScriptStep profile={profile} locked={recording} onProfile={onProfile} />
      <RecordStep profile={profile} onBusy={setRecording} onProfile={onProfile} />
      <GenerateStep profile={profile} busy={recording} onProfile={onProfile} />
    </>}
    <TryBlock profile={profile} ready={!!status?.engine.ready} onStatus={onStatus} />
  </div>;
}

/** 已生成的音色：文字和录音只能看和听 */
function FixedBlock({ profile }: { profile: CloneProfile }) {
  const V = usePT().vc;
  return <section className="tv-vc-step">
    <h3><span className="tv-tag is-fixed">{V.fixedTag}</span></h3>
    <p className="tv-muted">{V.fixedHint}</p>
    <div className="tv-vc-prompt"><p>{profile.text}</p></div>
    {profile.reference ? <audio controls preload="metadata" src={api.cloneReferenceUrl(profile.id, profile.reference.at)} /> : null}
  </section>;
}

/** 写了还没保存的文字：切到别的音色再回来还在 */
const drafts = new Map<string, string>();
/** 大约要读几秒：中文每秒 4.2 字，英文每秒 2.6 个词 */
const readSecs = (text: string) => Math.round((text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length || 0) / 4.2 + (text.match(/[A-Za-z0-9\u00c0-\u024f'’]+/g)?.length || 0) / 2.6);

/** 第 1 步：写好要朗读的内容，点保存 */
function ScriptStep({ profile, locked, onProfile }: { profile: CloneProfile; locked: boolean; onProfile: (p: CloneProfile) => void }) {
  const V = usePT().vc;
  const [text, setTextNow] = useState(drafts.get(profile.id) ?? profile.text);
  const [editing, setEditing] = useState(!profile.text || drafts.has(profile.id));
  const [pi, setPi] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const setText = (v: string) => { drafts.set(profile.id, v); setTextNow(v); };
  const close = () => { drafts.delete(profile.id); setEditing(false); setErr(''); };
  const secs = readSecs(text);
  return <section className="tv-vc-step">
    <h3>{V.scriptTitle}</h3>
    {!editing ? <div className="tv-vc-prompt">
      <p>{profile.text}</p>
      {!locked ? <button type="button" onClick={() => { setTextNow(profile.text); setEditing(true); }}>{V.editScript}</button> : null}
    </div> : <form onSubmit={async (ev) => {
      ev.preventDefault();
      if (!text.trim()) { setErr(V.scriptEmpty); return; }
      setBusy(true); setErr('');
      try { onProfile(await api.cloneUpdate(profile.id, { text })); close(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
    }}>
      <p className="tv-muted">{V.scriptHint}</p>
      <textarea value={text} maxLength={1000} aria-label={V.scriptTitle} placeholder={V.scriptPh} onChange={(e) => setText(e.target.value)} />
      <div className="tv-row">
        <button type="submit" className="tv-primary" disabled={busy}>{V.saveScript}</button>
        {profile.text ? <button type="button" onClick={close}>{V.cancel}</button> : null}
        <button type="button" onClick={() => { setText(V.prompts[pi % V.prompts.length]); setPi(pi + 1); setErr(''); }}>{V.sample}</button>
        {secs ? <small className={secs > 60 ? 'tv-vc-warn' : 'tv-muted'}>{fmt(secs > 60 ? V.scriptLong : V.scriptSecs, { s: secs })}</small> : null}
      </div>
      {profile.reference ? <small className="tv-muted">{V.scriptRedo}</small> : null}
    </form>}
    {err ? <pre className="tv-error">{err}</pre> : null}
  </section>;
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

/** 第 2 步：照着保存好的文字录音（也可以上传照着它录好的文件）。生成前可以重录 */
function RecordStep({ profile, onBusy, onProfile }: { profile: CloneProfile; onBusy: (b: boolean) => void; onProfile: (p: CloneProfile) => void }) {
  const V = usePT().vc;
  const [rec, setRec] = useState<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; start: number } | null>(null);
  const [secs, setSecs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const recRef = useRef(rec);
  recRef.current = rec;
  useEffect(() => { if (!rec) return; const i = setInterval(() => setSecs(Math.floor((Date.now() - rec.start) / 1000)), 250); return () => clearInterval(i); }, [rec]);
  useEffect(() => { onBusy(!!rec || busy); }, [rec, busy, onBusy]);
  // 离开页面或换音色时关掉麦克风
  useEffect(() => () => { const r = recRef.current; if (r) { try { r.mr.stop(); } catch { /* 已停止 */ } r.stream.getTracks().forEach((x) => x.stop()); } }, []);

  const save = async (file: File) => {
    setBusy(true); setErr('');
    try { onProfile(await api.cloneUploadReference(profile.id, file)); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  const start = async () => {
    setErr('');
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
    setBusy(true);
    r.mr.onstop = () => {
      r.stream.getTracks().forEach((x) => x.stop());
      const type = r.mr.mimeType || 'audio/webm';
      void save(new File([new Blob(r.chunks, { type })], 'recording' + extOf(type), { type }));
    };
    r.mr.stop();
    setRec(null);
  };
  const ref = profile.reference;
  return <section className="tv-vc-step">
    <h3>{V.recTitle}</h3>
    {!profile.text ? <p className="tv-muted">{V.needScript}</p> : <>
      <p className="tv-muted">{V.recHint}</p>
      <ul className="tv-vc-tips">{V.tips.map((x) => <li key={x}>{x}</li>)}</ul>
      {ref && profile.stage === 'record' && !rec && !busy ? <p className="tv-note">{V.recStale}</p> : null}
      <div className="tv-row">
        {rec ? <button type="button" className="tv-primary tv-vc-rec" onClick={stop}>{V.stop}</button>
          : !busy ? <button type="button" className={ref && profile.stage === 'generate' ? '' : 'tv-primary'} onClick={start}>{ref ? V.recordAgain : V.record}</button> : null}
        {rec ? <span className={secs > 60 ? 'tv-vc-warn' : 'tv-state is-running'}>{fmt(secs > 60 ? V.recLong : V.recording, { s: secs })}</span> : null}
        {!rec && !busy ? <label className="tv-vc-file">
          <input type="file" accept="audio/*,.m4a,.webm,.caf,.aiff" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void save(f); }} />
          <span>{V.upload}</span>
        </label> : null}
        {busy ? <span className="tv-state is-running">{V.uploading}</span> : null}
      </div>
      {ref && profile.stage === 'generate' && !rec && !busy ? <div className="tv-row">
        <audio controls preload="metadata" src={api.cloneReferenceUrl(profile.id, ref.at)} />
        <small className="tv-muted">{fmt(V.current, { s: ref.dur.toFixed(1) })}</small>
      </div> : null}
    </>}
    {err ? <pre className="tv-error">{err}</pre> : null}
  </section>;
}

/** 第 3 步：生成。文字和录音从此固定 */
function GenerateStep({ profile, busy, onProfile }: { profile: CloneProfile; busy: boolean; onProfile: (p: CloneProfile) => void }) {
  const V = usePT().vc;
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  return <section className="tv-vc-step">
    <h3>{V.genTitle}</h3>
    {profile.stage !== 'generate' || busy ? <p className="tv-muted">{V.needRec}</p> : <>
      <p className="tv-muted">{V.genHint}</p>
      <button type="button" className="tv-primary" disabled={saving} onClick={async () => {
        setSaving(true); setErr('');
        try { onProfile(await api.cloneGenerate(profile.id)); drafts.delete(profile.id); } catch (e) { setErr(errText(e)); setSaving(false); }
      }}>{V.gen}</button>
    </>}
    {err ? <pre className="tv-error">{err}</pre> : null}
  </section>;
}

function TryBlock({ profile, ready, onStatus }: { profile: CloneProfile; ready: boolean; onStatus: () => void }) {
  const V = usePT().vc;
  const [text, setText] = useState(V.tryText);
  const [speed, setSpeed] = useState(1);
  const [results, setResults] = useState<{ file: string; dur: number; seconds: number | null; text: string }[]>([]);
  const [err, setErr] = useState('');
  const asked = useRef('');
  const job = useJob((j) => {
    onStatus();
    if (j.state === 'done' && j.result) setResults((r) => [{ ...j.result, text: asked.current }, ...r].slice(0, 5));
    else if (j.error) setErr(j.error.message);
  });
  const running = job.job?.state === 'running';
  if (profile.stage !== 'fixed' || !ready) return <section className="tv-vc-step">
    <h3>{V.tryTitle}</h3>
    <p className="tv-muted">{profile.stage !== 'fixed' ? V.needFixed : V.needEngine}</p>
  </section>;
  return <section className="tv-vc-step">
    <h3>{V.tryTitle}</h3>
    <p className="tv-muted">{V.tryHint}</p>
    <textarea value={text} maxLength={2000} aria-label={V.tryTitle} onChange={(e) => setText(e.target.value)} />
    <div className="tv-row">
      <label className="tv-vc-speed">{fmt(V.speed, { s: speed.toFixed(2) })}<input type="range" min={0.5} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} /></label>
      <button type="button" className="tv-primary" disabled={running || !text.trim()} onClick={async () => {
        setErr('');
        asked.current = text.trim();
        try { job.track(await api.cloneSpeak({ profile: profile.id, text: text.trim(), speed }), PEER); onStatus(); } catch (e) { setErr(errText(e)); }
      }}>{running ? V.generating : V.generate}</button>
      {running ? <small className="tv-muted">{job.job?.log.at(-1)}</small> : <small className="tv-muted">{V.firstLoad}</small>}
    </div>
    {err ? <pre className="tv-error">{err}</pre> : null}
    {results.length ? <ul className="tv-vc-results">{results.map((r, i) => <li key={r.file}>
      <audio controls autoPlay={i === 0} preload="metadata" src={api.cloneOutputUrl(r.file)} />
      <small className="tv-muted">{fmt(V.result, { d: r.dur.toFixed(2), s: r.seconds ?? '?' })} · {r.text.slice(0, 40)}{r.text.length > 40 ? '…' : ''}</small>
    </li>)}</ul> : null}
  </section>;
}
