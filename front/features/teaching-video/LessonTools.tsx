// 剪辑页第三批（2026-12-10）：画幅切换、字幕设置、复查画面、一键生成整集。
import { useEffect, useState } from 'react';
import { api, type EpisodeStatus, type FormatId } from './api';
import { fmt } from './i18n';
import { PromptBox } from './PromptBox';
import { waitJob } from './ShotTools';
import { SaveTag, flushAll, inOrder, useAutosave, useDraft } from './autosave';
import { isCloneVoice, useVoiceOptions, voiceName } from './VoicePicker';
import { CastField, Combo, LikeSelect, NumInput, useBriefText, type LibItem } from './Pick';
import { useOptions } from './options';
import { storyboardSource } from './storyboard-source';
import { errText, nextEpNumber, usePT } from './shared';
import { LEVELS, type Storyboard, type SubtitleSettings } from './storyboard';

type PT = ReturnType<typeof usePT>;

/** 横屏 / 竖屏切换，并显示两种画幅各自的进度 */
export function FormatSwitch({ sb, busy, onBoard }: { sb: Storyboard; busy: boolean; onBoard: (b: Storyboard) => void }) {
  const X = usePT().b3;
  const [err, setErr] = useState('');
  const cur = sb.format || 'landscape';
  const n = sb.shots.length;
  return <div className="tv-row tv-fmtswitch" title={X.formatHint}>
    <span className="tv-muted">{X.formatLabel}</span>
    <div className="tv-seg" role="group" aria-label={X.formatLabel}>
      {(['landscape', 'portrait'] as FormatId[]).map((f) => {
        const p = sb.formats?.[f];
        return <button type="button" key={f} className={f === cur ? 'is-on' : ''} disabled={busy && f !== cur}
          title={p ? fmt(X.formatProgress, { f: X.format[f], s: p.stills, a: p.approved, n }) + (p.composed === 'ready' ? X.formatComposed : '') : ''}
          onClick={async () => {
            if (f === cur || !window.confirm(fmt(X.confirmFormat, { f: X.format[f] }))) return;
            setErr('');
            // 换画幅前先把没存的修改存掉
            const why = await flushAll();
            if (why) { setErr(why); return; }
            try { onBoard(await inOrder(() => api.sbFormat(sb.episode, f))); } catch (e) { setErr(errText(e)); }
          }}>{X.format[f]}{p && f !== cur && p.stills ? <small>{p.approved}/{n}</small> : null}</button>;
      })}
    </div>
    {err ? <small className="tv-warn-text">{err}</small> : null}
  </div>;
}

/** 共享代码改动让结果过期时：复查画面，没变的恢复审核状态 */
export function RecheckBanner({ sb, busy, onDone }: { sb: Storyboard; busy: boolean; onDone: () => void }) {
  const X = usePT().b3;
  const [state, setState] = useState<'idle' | 'running' | string>('idle');
  const n = sb.shots.reduce((a, s) => a + LEVELS.filter((l) => s.levels[l].state === 'stale' && (s.levels[l].reason === 'code' || String(s.levels[l].reason || '').startsWith('asset:')) && s.levels[l].output).length, 0);
  if (!n && (state === 'idle' || state === 'running')) return null;
  return <div className="tv-warn tv-notice">
    <span>{state === 'idle' ? fmt(X.recheck, { n }) : state === 'running' ? X.rechecking : state}</span>
    {state === 'idle' ? <button type="button" className="is-primary" disabled={busy} onClick={async () => {
      setState('running');
      try {
        const j = await waitJob(await api.sbRecheck(sb.episode));
        const r = (j.result || {}) as { same?: string[]; changed?: string[] };
        setState(fmt(X.recheckDone, { a: r.same?.length || 0, b: r.changed?.length || 0 }));
      } catch (e) { setState(errText(e)); }
      onDone();
    }}>{X.recheckBtn}</button> : state !== 'running' ? <button type="button" className="tv-link" onClick={() => setState('idle')}>×</button> : null}
  </div>;
}

/** 字幕设置（左侧“字幕”分页的主区域） */
export function SubtitlePanel({ sb, busy, onSave }: { sb: Storyboard; busy: boolean; onSave: (fn: () => Promise<Storyboard>, ack?: () => void) => Promise<void> }) {
  const P = usePT();
  const X = P.b3, A = P.auto;
  const cur = sb.subtitles || { burn: true, size: 1, position: 'bottom', outline: 'normal', box: false, bilingual: false };
  const { d, setD, dirty, ack, changed, undo } = useDraft<SubtitleSettings>(cur);
  const auto = useAutosave({ stamp: JSON.stringify(d), dirty, hold: busy ? A.busy : '', save: () => { const x = d; return onSave(() => api.sbSubtitles(sb.episode, x), () => ack(x)); } });
  const fmtId = sb.format || 'landscape';
  const done = sb.composed?.state === 'ready' || sb.composed?.state === 'stale';
  const base = 'out/' + fmtId + '/' + sb.episode + '_' + fmtId;
  const set = <K extends keyof SubtitleSettings>(k: K, v: SubtitleSettings[K]) => { setD({ ...d, [k]: v }); };
  return <section className="tv-card tv-subpanel">
    <h2>{X.subTitle}</h2>
    <p className="tv-muted">{X.subHint}</p>
    <form className="tv-stack" onSubmit={(e) => { e.preventDefault(); void auto.flush(); }}>
      <label className="tv-check"><input type="radio" checked={d.burn} onChange={() => set('burn', true)} />{X.burn}</label>
      <label className="tv-check"><input type="radio" checked={!d.burn} onChange={() => set('burn', false)} />{X.burnOff}</label>
      <div className={'tv-subgrid' + (d.burn ? '' : ' is-off')}>
        <label>{X.size} <b>{Math.round(d.size * 100)}%</b><input type="range" min={0.6} max={1.6} step={0.05} disabled={!d.burn} value={d.size} onChange={(e) => set('size', Number(e.target.value))} /></label>
        <label>{X.position}<select disabled={!d.burn} value={d.position} onChange={(e) => set('position', e.target.value as SubtitleSettings['position'])}>{Object.keys(X.pos).map((k) => <option key={k} value={k}>{X.pos[k]}</option>)}</select></label>
        <label>{X.outline}<select disabled={!d.burn} value={d.outline} onChange={(e) => set('outline', e.target.value as SubtitleSettings['outline'])}>{Object.keys(X.outlines).map((k) => <option key={k} value={k}>{X.outlines[k]}</option>)}</select></label>
        <label className="tv-check"><input type="checkbox" disabled={!d.burn} checked={d.box} onChange={(e) => set('box', e.target.checked)} />{X.box}</label>
      </div>
      <label className="tv-check"><input type="checkbox" checked={d.bilingual} onChange={(e) => set('bilingual', e.target.checked)} />{X.bilingual}</label>
      {d.bilingual ? <small className="tv-muted">{X.bilingualHint}</small> : null}
      <div className="tv-row">
        <SaveTag a={auto} saved={X.subSaved} />
        {changed ? <button type="button" title={A.undoHint} onClick={undo}>{A.undo}</button> : null}
      </div>
    </form>
    <h3>{X.exports}</h3>
    {done ? <p className="tv-row">
      <a href={api.fileUrl(sb.episode, base + '.srt', true)}>SRT</a>
      <a href={api.fileUrl(sb.episode, base + '.vtt', true)}>VTT</a>
    </p> : <p className="tv-muted">{X.noExport}</p>}
  </section>;
}

/** 一键生成整集：建好分集、写好大纲，再把整套要求交给右侧 AI；下面显示进度 */
export function AutoEpisode({ episodes, lib, onCreated }: { episodes: EpisodeStatus[]; lib: LibItem[]; onCreated: (id: string) => void }) {
  const P = usePT();
  const X = P.b3, N = P.newEp, S = P.sb, K = P.pick;
  const used = useOptions();
  const say = useBriefText(lib);
  const next = nextEpNumber(episodes);
  // 新分集用默认音色（2026-12-17）：克隆音色在本机生成不扣费，MiniMax 音色按字数扣费
  const vo = useVoiceOptions();
  const defV = vo.def?.voice.voice_id || '';
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', topic: '', audience: '', minutes: 0, notes: '', cast: [] as string[], like: '' });
  const [prompt, setPrompt] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const taken = new Set(episodes.map((e) => e.id));
  let id = 'ep' + String(next).padStart(2, '0');
  for (let k = 2; taken.has(id); k++) id = 'ep' + String(next).padStart(2, '0') + '-' + k;
  if (!open) return <button type="button" onClick={() => { setErr(''); setPrompt(null); setOpen(true); }}>{X.auto}</button>;
  return <div className="tv-auto">
    <div className="tv-row tv-between"><b>{X.autoTitle}</b><button type="button" className="tv-link" onClick={() => setOpen(false)}>{N.cancel}</button></div>
    <p className="tv-muted">{X.autoHint}</p>
    {prompt === null ? <form className="tv-sb-brief" onSubmit={async (e) => {
      e.preventDefault();
      setErr('');
      try {
        // 镜头数由 AI 按内容定：先放一个空白镜头，AI 写完台词再划分
        // 没填的观众、时长、角色：选了“沿用设置”就跟那一集一样
        await api.create({ id, title: f.title.trim() || f.topic.trim().slice(0, 40), episode: next, shots: 1, lang: X.en ? 'en' : 'zh', like: f.like || undefined,
          brief: { topic: f.topic, notes: f.notes, ...(f.audience.trim() ? { audience: f.audience } : {}), ...(f.minutes ? { minutes: f.minutes } : {}), ...(f.cast.length ? { cast: f.cast } : {}) } });
        const { brief: b } = await storyboardSource.load(id);
        localStorage.setItem('tv-auto-' + id, String(Date.now()));
        setPrompt(fmt(X.promptAuto, { ep: id, title: f.title.trim() || f.topic.trim(), topic: f.topic, audience: say.audience(b.audience), minutes: say.minutes(b.minutes), cast: say.cast(b.cast), notes: f.notes || '—' }));
        onCreated(id);
      } catch (er) { setErr(errText(er)); }
    }}>
      <label>{S.topic}<input required maxLength={80} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} /></label>
      <label>{N.title}<input maxLength={40} value={f.title} placeholder={f.topic.slice(0, 40)} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <LikeSelect episodes={episodes} value={f.like} onChange={(v) => setF({ ...f, like: v })} />
      <label>{S.audience}<Combo label={S.audience} maxLength={40} placeholder={K.audiencePh} options={used.audiences} value={f.audience} onChange={(v) => setF({ ...f, audience: v })} /></label>
      <label>{S.minutes}<NumInput label={S.minutes} min={0} max={120} empty={K.minutesPh} value={f.minutes} onChange={(v) => setF({ ...f, minutes: v })} /></label>
      <div className="tv-sb-field tv-sb-wide"><span>{K.epCast}</span><CastField lib={lib} value={f.cast} empty={K.castAuto} onChange={(v) => setF({ ...f, cast: v })} /></div>
      <label className="tv-sb-wide">{S.notes}<textarea rows={2} maxLength={1000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
      <small className="tv-muted tv-sb-wide">{fmt(isCloneVoice(defV) ? X.autoCostClone : f.minutes ? X.autoCost : X.autoCostOpen, { c: Math.round(f.minutes * 220), v: voiceName(defV, vo) || '…' })} {N.id}：{id}</small>
      <div className="tv-row tv-sb-wide"><button type="submit" className="is-primary" disabled={!f.topic.trim()}>{X.autoGo}</button></div>
      {err ? <small className="tv-warn-text tv-sb-wide">{err}</small> : null}
    </form> : <PromptBox key={prompt} text={prompt} onClose={() => setOpen(false)} />}
  </div>;
}

/** 一键生成的进度：台词 → 分镜 → 画面代码 → 静帧（按分镜和分集状态推算，3 秒刷新一次）。静帧是画面草稿，不需要配音（2026-12-17） */
export function AutoProgress({ sb, ep, onRefresh }: { sb: Storyboard; ep: EpisodeStatus | null; onRefresh: () => void }) {
  const X = usePT().b3;
  const key = 'tv-auto-' + sb.episode;
  const [on, setOn] = useState(() => !!localStorage.getItem(key));
  const placeholder = sb.shots.every((s) => s.blank);
  // 脚本里的台词都分进镜头了，才算分镜做完
  const covered = !!ep && sb.shots.reduce((n, s) => n + s.lines.length, 0) >= ep.lines;
  const stills = sb.shots.filter((s) => s.levels.stills.state === 'ready' || s.levels.stills.state === 'approved').length;
  const steps: ('todo' | 'doing' | 'done')[] = [
    placeholder ? 'doing' : 'done',
    placeholder ? 'todo' : covered ? 'done' : 'doing',
    ep?.hasCode ? 'done' : placeholder ? 'todo' : 'doing',
    !ep?.hasCode ? 'todo' : stills >= sb.shots.length ? 'done' : 'doing'
  ];
  const all = steps.every((x) => x === 'done');
  useEffect(() => {
    if (!on || all) return;
    const t = setInterval(onRefresh, 3000);
    return () => clearInterval(t);
  }, [on, all]);
  if (!on) return null;
  return <section className={'tv-guide' + (all ? ' is-done' : '')}>
    <ol className="tv-guide-steps">{X.autoSteps.map((name, i) => <li key={name} className={steps[i] === 'done' ? 'is-done' : steps[i] === 'doing' ? 'is-on' : ''}><i>{steps[i] === 'done' ? '✓' : i + 1}</i>{name} <small>{X.autoStepState[steps[i]]}</small></li>)}</ol>
    <div className="tv-row tv-between"><b>{X.autoProgress}</b>
      <span className="tv-row">{all ? <span className="tv-ok">{X.autoAllDone}</span> : <small className="tv-muted">{stills}/{sb.shots.length}</small>}
        <button type="button" className="tv-link" onClick={() => { localStorage.removeItem(key); setOn(false); }}>{X.autoClose}</button></span>
    </div>
  </section>;
}
