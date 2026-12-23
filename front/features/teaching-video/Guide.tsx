// 剪辑页的引导与提醒：下一步引导条、上次被中断的任务、配音扣费确认、成片覆盖确认、新建分集。
import { useEffect, useState } from 'react';
import { api, type EpisodeStatus, type Job } from './api';
import { fmt } from './i18n';
import { errText, nextEpNumber, usePT } from './shared';
import { LikeSelect } from './Pick';
import { SHOT_MAX } from './ShotList';
import { LEVELS, canCompose, canRender, levelSummary, needsWork, type Level, type Storyboard } from './storyboard';

type PT = ReturnType<typeof usePT>;

/** 渲染或出片前：还要配音的句子会扣费，先问一下。配音没配置时不拦（任务会报“还没配置”） */
export async function confirmVoiceCost(P: PT, episode: string): Promise<boolean> {
  try {
    const plan = await api.voicePlan(episode);
    // 用本机克隆音色（clone:<音色>）的句子不扣费，只问要走 MiniMax 的句子（2026-12-16）
    const n = plan.paid ?? plan.todo;
    if (!n || !plan.configured) return true;
    return window.confirm(fmt(P.cost.confirm, { n, c: plan.paidChars ?? plan.chars }));
  } catch { return true; }
}

/** 两条流程写同一个成片文件：要覆盖另一条流程的成片时先问 */
export async function confirmOverwrite(P: PT, episode: string, by: 'pipeline' | 'storyboard', format: 'landscape' | 'portrait' = 'landscape'): Promise<boolean> {
  try {
    const st = (await api.episode(episode)).status;
    const src = st.formats[format]?.video?.source;
    if (!src || src === by) return true;
    return window.confirm(by === 'pipeline' ? P.overwriteFromEdit : P.overwriteFromProduce);
  } catch { return true; }
}

export function jobLabel(P: PT, j: Job, shotName?: (id: string) => string): string {
  const K = P.jobsUi.kind;
  const i = j.input || {};
  const lv = (l: string) => (P.sb.level as Record<string, string>)[l] || l;
  if (j.kind === 'pipeline') return K.pipeline;
  if (j.kind === 'storyboard') {
    if (i.compose) return K.compose;
    if (Array.isArray(i.revoice)) return fmt(K.revoice, { n: i.revoice.length });
    if (i.remix) return K.remix;
    if (i.recheck) return P.b3.recheckBtn;
    if (i.shot) return fmt(K.shot, { shot: shotName?.(i.shot) || i.shot, level: lv(i.level) });
    if (i.level) return fmt(K.level, { level: lv(i.level) });
  }
  if (j.kind === 'music') return K.music;
  return K.other;
}

/** 上次被服务重启打断的任务：提示并可以按原来的设置重新开始 */
export function InterruptedNotice({ episode, kinds, shotName, onRetried, refreshKey }: { episode: string; kinds: string[]; shotName?: (id: string) => string; onRetried?: (j: Job) => void; refreshKey?: unknown }) {
  const P = usePT();
  const [job, setJob] = useState<Job | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    api.jobs(episode, 10).then((r) => {
      if (!live) return;
      const mine = r.jobs.filter((j) => kinds.includes(j.kind));
      // 只看最近一个任务：之后又做过别的就不再提示
      const last = mine[0];
      setJob(last && last.state === 'interrupted' && !last.dismissed ? last : null);
    }).catch(() => {});
    return () => { live = false; };
  }, [episode, kinds.join(','), refreshKey]);
  if (!job) return null;
  const at = new Date(job.finishedAt || job.createdAt || Date.now()).toLocaleString();
  return <div className="tv-warn tv-notice">
    <span>{fmt(P.jobsUi.interrupted, { what: jobLabel(P, job, shotName), at })}</span>
    <span className="tv-row">
      {job.kind !== 'music' ? <button type="button" className="is-primary" onClick={async () => {
        setErr('');
        try { const n = await api.retryJob(job.id); await api.dismissJob(job.id).catch(() => {}); setJob(null); onRetried?.(n); } catch (e) { setErr(errText(e)); }
      }}>{P.jobsUi.retry}</button> : null}
      <button type="button" onClick={async () => { await api.dismissJob(job.id).catch(() => {}); setJob(null); }}>{P.jobsUi.dismiss}</button>
    </span>
    {err ? <small className="tv-warn-text">{err}</small> : null}
  </div>;
}

type Step = { key: string; text: string; action?: { label: string; run: () => void; primary?: boolean } };

/** 下一步引导：按分镜的状态算出现在该做什么，给一个主按钮 */
export function NextStep({ sb, ep, busy, onBrief, onOutline, onRenderLevel, onApproveLevel, onCompose, onExport }: {
  sb: Storyboard; ep: EpisodeStatus | null; busy: boolean;
  onBrief: () => void; onOutline: () => void; onRenderLevel: (l: Level) => void; onApproveLevel: (l: Level) => void; onCompose: () => void; onExport: () => void;
}) {
  const P = usePT();
  const G = P.guide;
  const [hidden, setHidden] = useState(() => localStorage.getItem('tv-guide') === 'off');
  const toggle = () => setHidden((h) => { localStorage.setItem('tv-guide', h ? 'on' : 'off'); return !h; });
  const keys = ['brief', 'outline', ...LEVELS, 'compose', 'done'];
  let step: Step;
  if (!sb.brief.topic?.trim()) step = { key: 'brief', text: G.brief, action: { label: G.briefBtn, run: onBrief, primary: true } };
  else if (!sb.shots.length || ep?.hasCode === false) step = { key: 'outline', text: !sb.shots.length ? G.outline : G.outlineNoCode, action: { label: G.outlineBtn, run: onOutline, primary: true } };
  else {
    step = null as unknown as Step;
    for (const l of LEVELS) {
      const c = levelSummary(sb, l);
      if (c.approved >= c.total) continue;
      const name = (P.sb.level as Record<string, string>)[l];
      const todoN = sb.shots.filter((s) => needsWork(s.levels[l].state) && canRender(s, l)).length;
      if (c.rendering) step = { key: l, text: G.rendering };
      else if (todoN) step = { key: l, text: fmt(G.render, { n: todoN, level: name }), action: { label: fmt(G.renderBtn, { level: name }), run: () => onRenderLevel(l), primary: true } };
      else if (c.ready) step = { key: l, text: fmt(G.review, { n: c.ready, level: name }), action: { label: fmt(G.reviewBtn, { n: c.ready }), run: () => onApproveLevel(l), primary: true } };
      else step = { key: l, text: fmt(G.blocked, { level: name }) };
      break;
    }
    if (!step) {
      const comp = sb.composed;
      if (comp?.state === 'rendering') step = { key: 'compose', text: G.rendering };
      else if (!comp || comp.state !== 'ready') step = { key: 'compose', text: comp ? G.recompose : G.compose, action: canCompose(sb) ? { label: G.composeBtn, run: onCompose, primary: true } : undefined };
      else step = { key: 'done', text: fmt(G.done, { v: comp.verify ? fmt(G.verified, { p: comp.verify.passed, t: comp.verify.total }) : '' }), action: { label: G.doneBtn, run: onExport } };
    }
  }
  const k = keys.indexOf(step.key);
  if (hidden) return <div className="tv-guide is-hidden"><button type="button" className="tv-link" onClick={toggle}>{G.show} · {fmt(G.step, { k: k + 1, n: keys.length })} {G.names[k]}</button></div>;
  return <section className={'tv-guide' + (step.key === 'done' ? ' is-done' : '')}>
    <ol className="tv-guide-steps">{keys.map((x, i) => <li key={x} className={i < k ? 'is-done' : i === k ? 'is-on' : ''}><i>{i < k ? '✓' : i + 1}</i>{G.names[i]}</li>)}</ol>
    <div className="tv-row tv-between">
      <div><b>{G.title} · {fmt(G.step, { k: k + 1, n: keys.length })}</b> <span>{step.text}</span></div>
      <span className="tv-row">
        {step.action ? <button type="button" className={step.action.primary ? 'is-primary' : ''} disabled={busy && step.key !== 'done' && step.key !== 'brief' && step.key !== 'outline'} onClick={step.action.run}>{step.action.label}</button> : null}
        <button type="button" className="tv-link" onClick={toggle}>{G.hide}</button>
      </span>
    </div>
  </section>;
}

/** 分镜处理页的新建分集：标题、镜头数；片头上的“第几集”自动排，编号自动生成（可改）（2026-12-21） */
export function NewEpisode({ episodes, onCreated }: { episodes: EpisodeStatus[]; onCreated: (id: string) => void }) {
  const P = usePT();
  const N = P.newEp;
  const num = nextEpNumber(episodes);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [shots, setShots] = useState('5');
  const [like, setLike] = useState('');
  const [id, setId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const count = Number(shots);
  const countOk = Number.isInteger(count) && count >= 1 && count <= SHOT_MAX;
  // 编号默认 ep<两位集号>，已被占用时加 -2、-3
  const taken = new Set(episodes.map((e) => e.id));
  let autoId = 'ep' + String(num).padStart(2, '0');
  for (let k = 2; taken.has(autoId); k++) autoId = 'ep' + String(num).padStart(2, '0') + '-' + k;
  if (!open) return <button type="button" onClick={() => { setShots('5'); setId(null); setTitle(''); setLike(''); setErr(''); setOpen(true); }}>{N.btn}</button>;
  return <form className="tv-row tv-newep" onSubmit={async (e) => {
    e.preventDefault();
    setErr('');
    const eid = id ?? autoId;
    try { await api.create({ id: eid, title: title.trim(), episode: num, shots: count, lang: P.b3.en ? 'en' : 'zh', like: like || undefined }); setOpen(false); onCreated(eid); } catch (er) { setErr(errText(er)); }
  }}>
    <label>{N.title}<input required maxLength={40} value={title} autoFocus onChange={(e) => setTitle(e.target.value)} /></label>
    <label>{N.shots}<input type="number" min={1} max={SHOT_MAX} required value={shots} onChange={(e) => setShots(e.target.value)} style={{ width: 70 }} /></label>
    <LikeSelect episodes={episodes} value={like} onChange={setLike} />
    <label title={N.hint}>{N.id}<input required pattern="[a-z][a-z0-9_\-]{0,39}" value={id ?? autoId} onChange={(e) => setId(e.target.value)} style={{ width: 90 }} /></label>
    <button type="submit" className="is-primary">{N.create}</button>
    <button type="button" onClick={() => setOpen(false)}>{N.cancel}</button>
    {countOk ? <small className="tv-muted tv-newep-plan">{fmt(N.plan, { n: count })} {fmt(N.planNum, { n: num })}</small> : null}
    {err ? <small className="tv-warn-text">{err}</small> : null}
  </form>;
}

/** 配音用量（整集出片页的配音设置里） */
export function UsageLine() {
  const P = usePT();
  const [u, setU] = useState<Awaited<ReturnType<typeof api.voiceUsage>> | null>(null);
  useEffect(() => { api.voiceUsage().then(setU).catch(() => {}); }, []);
  if (!u) return null;
  const c = u.current;
  return <p className="tv-muted">{c.ttsCalls ? fmt(P.cost.usage, { calls: c.ttsCalls, chars: c.ttsChars, secs: c.ttsSeconds.toFixed(0) }) : P.cost.usageNone}{c.musicCalls ? fmt(P.cost.usageMusic, { n: c.musicCalls }) : ''} <small>{P.cost.usageHint}</small></p>;
}
