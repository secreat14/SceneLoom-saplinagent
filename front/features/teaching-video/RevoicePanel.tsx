// 重配方案与进度（2026-12-17，TASK-20261217-004）：一键切换并重配、只重配一句、改了单句设置后，
// 先列出方案（哪些句子、免费还是扣费、要不要加载模型、预计多久、之后哪些镜头要重做），确认后显示逐句进度。
// 接口：POST /storyboards/:id/revoice/plan 与 /revoice（backend/video-studio/CONTRACT.md）。
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type Job, type RevoiceBody, type RevoicePlan } from './api';
import { fmt } from './i18n';
import { errText, usePT } from './shared';
import { CostTag, useVoiceOptions, voiceName } from './VoicePicker';
import type { Storyboard } from './storyboard';

export type RevoiceReq = RevoiceBody & { title: string };
type Step = 'apply' | 'load' | 'synth' | 'timeline';
type StepState = 'todo' | 'skip' | 'doing' | 'done' | 'fail';

const now = () => Date.now();

/** 方案 → 确认 → 进度。job 有值时直接接上正在跑的重配（换镜头或刷新页面后） */
export function RevoicePanel({ sb, req, job: resume, onClose, onBoard, onRunning }: {
  sb: Storyboard; req: RevoiceReq; job?: Job | null;
  onClose: () => void; onBoard: (b: Storyboard) => void; onRunning?: (on: boolean) => void;
}) {
  const P = usePT();
  const R = P.rv;
  const vo = useVoiceOptions();
  const box = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [plan, setPlan] = useState<RevoicePlan | null>(null);
  const [err, setErr] = useState('');
  const [job, setJob] = useState<Job | null>(resume || null);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [applied, setApplied] = useState('');
  const [, tick] = useState(0);
  // 客户端记下各阶段、每句开始和结束的时刻（轮询间隔 1 秒，误差在 1 秒内）
  const marks = useRef<{ start: number; phase: Record<string, number>; phaseEnd: Record<string, number>; line: Record<string, number>; lastDone: number; seen: number }>({ start: 0, phase: {}, phaseEnd: {}, line: {}, lastDone: 0, seen: 0 });

  const dur = (sec: number) => { const s = Math.max(0, Math.round(sec)); return s < 60 ? fmt(R.sec, { s }) : fmt(R.min, { m: Math.floor(s / 60), s: String(s % 60).padStart(2, '0') }); };
  const body: RevoiceBody = { ...(req.lines ? { lines: req.lines } : {}), ...(req.voice_id ? { voice_id: req.voice_id } : {}), ...(req.force != null ? { force: req.force } : {}) };

  const loadPlan = () => {
    setErr(''); setPlan(null); setJob(null); setApplied('');
    api.sbRevoicePlan(sb.episode, body).then(setPlan).catch((e) => setErr(errText(e)));
  };
  useEffect(() => { if (!resume) loadPlan(); box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []);

  const running = job?.state === 'running';
  useEffect(() => { onRunning?.(running); }, [running]);
  useEffect(() => () => onRunning?.(false), []);
  // 运行中每秒读一次任务，同时刷新“已用 / 还要”
  useEffect(() => {
    if (!job || job.state !== 'running') return;
    if (!marks.current.start) marks.current.start = Date.parse(job.createdAt || '') || now();
    let off = false;
    const t = setInterval(() => {
      tick((x) => x + 1);
      api.job(job.id).then((j) => {
        if (off) return;
        setJob(j);
        if (j.state !== 'running') api.storyboard(sb.episode).then((b) => onBoard(b)).catch(() => {});
      }).catch(() => {});
    }, 1000);
    return () => { off = true; clearInterval(t); };
  }, [job?.id, job?.state]);

  const pr = job?.progress || null;
  const phase = (job?.state === 'done' ? 'done' : pr?.phase) || (running ? 'synth' : '');
  const finished = pr?.finished || [];
  // 记录阶段切换和每句的开始、结束
  const m = marks.current;
  if (job && phase && !m.phase[phase]) {
    m.phase[phase] = now();
    for (const k of ['load', 'synth', 'timeline']) if (k !== phase && m.phase[k] && !m.phaseEnd[k]) m.phaseEnd[k] = now();
  }
  if (pr?.current && !m.line[pr.current]) m.line[pr.current] = now();
  if (finished.length > m.seen) { m.seen = finished.length; m.lastDone = now(); }
  // 自动把正在合成的那句滚到列表中间
  useEffect(() => {
    const c = list.current;
    const el = pr?.current ? c?.querySelector<HTMLElement>('[data-line="' + pr.current + '"]') : null;
    if (c && el) c.scrollTop = Math.max(0, el.offsetTop - c.clientHeight / 2);
  }, [pr?.current]);

  // 逐句列表：方案里的句子；接上的任务没有方案时用任务里的编号
  const lineInfo = useMemo(() => new Map(sb.shots.flatMap((s) => s.lines.map((l) => [l.id, { text: l.tts, shot: s.id }] as const))), [sb]);
  const items = plan?.items || ((job?.input?.revoice as string[] | undefined) || []).map((id) => ({ id, shot: lineInfo.get(id)?.shot || null, text: lineInfo.get(id)?.text || '', chars: 0, voice_id: null, provider: (finished.find((f) => f.id === id)?.provider || 'clone') as 'clone' | 'minimax', reason: '', est: 0 }));
  const doneSet = new Map(finished.map((f) => [f.id, f]));
  const total = pr?.total ?? items.length;
  const doneN = pr?.done ?? finished.length;
  const elapsed = m.start ? (now() - m.start) / 1000 : 0;

  // 剩余时间：按已完成句子的实际用时和方案估计的比例换算；还没有完成的句子时用方案估计
  const remain = (() => {
    const left = items.filter((x) => !doneSet.has(x.id));
    const planLeft = left.reduce((a, x) => a + (x.est || 0), 0);
    if (!finished.length || !m.phase.synth) return plan ? planLeft + (phase === 'load' ? Math.max(0, (plan.steps.find((s) => s.key === 'load')?.est || 0) - (now() - (m.phase.load || now())) / 1000) : 0) : null;
    const spent = (m.lastDone - m.phase.synth) / 1000;
    const planDone = items.filter((x) => doneSet.has(x.id)).reduce((a, x) => a + (x.est || 0), 0);
    const ratio = planDone > 0 ? spent / planDone : 0;
    const est = ratio > 0 && planLeft > 0 ? ratio * planLeft : (spent / finished.length) * left.length;
    return Math.max(0, est - (now() - m.lastDone) / 1000);
  })();

  const vName = (id?: string | null) => (id ? voiceName(id, vo) || id : '');
  const stepOf = (k: Step): StepState => {
    const planned = plan?.steps.find((s) => s.key === k);
    if (!job) return planned?.state === 'todo' ? 'todo' : 'skip';
    const order: Record<string, number> = { load: 1, synth: 2, timeline: 3, done: 4 };
    const failed = job.state === 'failed' || job.state === 'cancelled' || job.state === 'interrupted';
    if (k === 'apply') return planned?.state === 'skip' || (!plan && !job.input?.voice_id) ? 'skip' : 'done';
    const seenIt = !!m.phase[k];
    // 没看到加载阶段：已经过了加载（接上的任务、加载不到 1 秒）按方案算完成或跳过
    if (k === 'load' && !seenIt) return (order[phase] || 0) > 1 || job.state === 'done' ? (planned?.state === 'todo' ? 'done' : 'skip') : (planned?.state === 'todo' ? (failed ? 'fail' : 'todo') : 'skip');
    if (k === 'timeline' && !total) return 'skip';
    if (phase === k) return failed ? 'fail' : job.state === 'done' ? 'done' : 'doing';
    if ((order[phase] || 0) > order[k]) return 'done';
    return failed ? 'fail' : 'todo';
  };

  const engine = plan?.engine;
  const blocked = !!plan && ((plan.clone.lines > 0 && engine?.installed === false) || (plan.paid.lines > 0 && !plan.paid.configured));
  const start = async () => {
    setErr(''); setStarting(true);
    try { const j = await api.sbRevoice(sb.episode, body); marks.current = { start: now(), phase: {}, phaseEnd: {}, line: {}, lastDone: 0, seen: 0 }; setJob(j); }
    catch (e) { setErr(errText(e)); }
    finally { setStarting(false); }
  };
  const applyOnly = async () => {
    if (!req.voice_id) return;
    setErr(''); setStarting(true);
    try { onBoard(await api.sbApplyVoice(sb.episode, req.lines ? { voice_id: req.voice_id, lines: req.lines } : { voice_id: req.voice_id })); setApplied(fmt(plan?.total ? R.appliedLater : R.applied, { v: vName(req.voice_id), n: plan?.total || 0 })); }
    catch (e) { setErr(errText(e)); }
    finally { setStarting(false); }
  };
  const stop = async () => { if (!job) return; setStopping(true); try { setJob(await api.cancel(job.id)); } catch (e) { setErr(errText(e)); } finally { setStopping(false); } };

  const stepTime = (k: Step, st: StepState) => {
    if (st === 'doing' && m.phase[k]) return k === 'load' ? fmt(R.loadingNow, { t: dur((now() - m.phase[k]) / 1000) }) : '';
    if (st === 'done' && m.phase[k]) return fmt(R.took, { t: dur(((m.phaseEnd[k] || now()) - m.phase[k]) / 1000) });
    return '';
  };
  const stepNote = (k: Step, st: StepState): string => {
    if (k === 'apply') return req.voice_id ? (req.lines ? fmt(R.applyNote, { n: req.lines.length, v: vName(req.voice_id) }) : fmt(R.applyNoteEp, { v: vName(req.voice_id) })) : '';
    if (k === 'load') {
      if (st === 'doing' || (job && st === 'done')) return stepTime(k, st);
      if (!plan?.clone.lines) return '';
      if (engine?.installed === false) return R.noEngine;
      if (engine?.loaded) return R.loaded;
      if (engine && engine.installed === null) return R.engineUnknown;
      const est = plan.steps.find((s) => s.key === 'load')?.est || 20;
      return fmt(engine?.loadSeconds ? R.loadEst : R.loadFirst, { t: dur(est) });
    }
    if (k === 'synth') {
      if (job && (st === 'doing' || st === 'done' || st === 'fail')) return remain != null && st === 'doing' && finished.length ? fmt(R.synthRun, { d: doneN, n: total, e: dur(elapsed), r: dur(remain) }) : fmt(R.synthRunFirst, { d: doneN, n: total, e: dur(elapsed) });
      const est = plan?.steps.find((s) => s.key === 'synth')?.est;
      return est ? fmt(R.synthEst, { t: dur(est) }) : '';
    }
    if (k === 'timeline') return st === 'done' ? stepTime(k, st) || R.timelineNote : R.timelineNote;
    return '';
  };
  const icon = (st: StepState, i: number) => st === 'done' ? '✓' : st === 'skip' ? '–' : st === 'fail' ? '✕' : st === 'doing' ? '●' : String(i);

  const impact = plan?.impact.shots || [];
  const res = job?.state === 'done' ? job.result : null;
  const pct = total ? Math.round((doneN / total) * 100) : job?.state === 'done' ? 100 : 0;
  const stepsList: Step[] = ['apply', 'load', 'synth', 'timeline'];

  return <section ref={box} className={'tv-revoice' + (running ? ' is-running' : '')} aria-live="polite">
    <div className="tv-row tv-between">
      <b>{req.title}</b>
      <span className="tv-row">
        {running ? <small className="tv-muted">{fmt(R.running, { e: dur(elapsed) })}</small> : null}
        {!running ? <button type="button" className="tv-link" onClick={onClose}>{job ? R.close : R.cancel}</button> : null}
      </span>
    </div>
    {err ? <p className="tv-warn-text">{err}</p> : null}
    {!plan && !job && !err ? <p className="tv-muted">{R.planning}</p> : null}
    {applied ? <p className="tv-ok">{applied}</p> : null}
    {plan || job ? <>
      {plan ? <p className="tv-revoice-sum">
        <b>{fmt(R.summary, { n: plan.total })}</b>
        {[plan.clone.lines ? fmt(R.sumClone, { n: plan.clone.lines }) : '', plan.paid.lines ? fmt(R.sumPaid, { n: plan.paid.lines, c: plan.paid.chars }) : '',
          plan.skipped.same ? fmt(R.skipSame, { n: plan.skipped.same }) : '', plan.skipped.recording ? fmt(R.skipRec, { n: plan.skipped.recording }) : ''].filter(Boolean).map((t) => <span key={t}> · {t}</span>)}
      </p> : null}
      {plan && !plan.total && !job ? <p className="tv-muted">{plan.voice_id ? R.nothingVoice : R.nothing}</p> : null}
      {plan?.paid.lines && !plan.paid.configured ? <p className="tv-warn-text">{R.noKey}</p> : null}
      {plan?.total || job ? <ol className="tv-revoice-steps">
        {stepsList.filter((k) => k !== 'apply' || stepOf(k) !== 'skip').map((k, i) => {
          const st = stepOf(k);
          const note = stepNote(k, st);
          return <li key={k} className={'is-' + st + (k === 'load' && engine?.installed === false ? ' is-blocked' : '')}>
            <i>{icon(st, i + 1)}</i><span>{fmt(R.steps[k], { n: total })}</span>{note ? <small>{note}</small> : null}
          </li>;
        })}
        <li className="is-after"><i>→</i><span>{R.steps.after}</span>
          <small>{plan ? (impact.length ? fmt(R.afterImpact, { list: impact.map((x) => fmt(P.sb.ed.shotNo, { n: sb.shots.findIndex((s) => s.id === x.id) + 1 }) + '（' + x.levels.map((l) => R.levels[l]).join(' / ') + '）').join('、') }) : R.afterNone) + ' ' : ''}{R.stillsSafe}</small></li>
      </ol> : null}
      {job && total ? <div className="tv-revoice-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div> : null}
      {items.length ? <ol ref={list} className="tv-revoice-lines">
        {items.map((it, i) => {
          const f = doneSet.get(it.id);
          const on = running && pr?.current === it.id;
          const failedHere = !running && job && job.state !== 'done' && !f && (pr?.current === it.id);
          const state = f ? '✓ ' + fmt(R.sec, { s: f.dur.toFixed(1) })
            : on ? fmt(R.doing, { t: dur((now() - (m.line[it.id] || now())) / 1000) })
            : failedHere ? R.fail : job ? R.wait : it.est ? fmt(R.estLine, { t: dur(it.est) }) : '';
          return <li key={it.id} data-line={it.id} className={f ? 'is-done' : on ? 'is-on' : failedHere ? 'is-fail' : ''}>
            <small className="tv-muted">{i + 1}</small>
            <code>{it.id}</code>
            <span className="tv-revoice-text" title={it.text}>{it.text}</span>
            {it.voice_id ? <small className="tv-muted">{vName(it.voice_id)}</small> : null}
            {it.voice_id ? <CostTag id={it.voice_id} /> : null}
            {it.reason ? <small className="tv-muted">{R.reason[it.reason] || it.reason}</small> : null}
            <small className="tv-revoice-state">{state}</small>
          </li>;
        })}
      </ol> : null}
      {job && job.state === 'done' && res ? <p className="tv-ok">{fmt(R.done, { n: res.synthesized ?? doneN, t: dur(((Date.parse(job.finishedAt || '') || now()) - (Date.parse(job.createdAt || '') || m.start || now())) / 1000) })}
        {res.timeline ? ' ' + fmt(R.doneTl, { d: dur(Number(res.timeline.duration) || 0) }) : ''}{res.pending ? ' ' + fmt(R.donePending, { p: res.pending }) : ''}{res.impact?.shots?.length ? ' ' + R.doneRedo : ''}</p> : null}
      {job && job.state === 'cancelled' ? <p className="tv-warn-text">{fmt(R.cancelled, { d: doneN })}</p> : null}
      {job && (job.state === 'failed' || job.state === 'interrupted') ? <p className="tv-warn-text">{fmt(R.failed, { e: job.error?.message || job.state })}</p> : null}
      {job?.log?.length ? <details className="tv-revoice-log"><summary>{R.log}</summary><pre>{job.log.slice(-30).join('\n')}</pre></details> : null}
      <div className="tv-row">
        {!job && plan && plan.total ? <button type="button" className="is-primary" disabled={starting || blocked || !!applied} onClick={() => { void start(); }}>
          {plan.paid.lines ? fmt(R.startPaid, { c: plan.paid.chars }) : R.startFree}</button> : null}
        {!job && plan && req.voice_id && !applied ? <button type="button" disabled={starting} className={plan.total ? '' : 'is-primary'} onClick={() => { void applyOnly(); }}>{plan.total ? R.onlyApply : R.applyOnly}</button> : null}
        {running ? <button type="button" disabled={stopping} onClick={() => { void stop(); }}>{stopping ? R.stopping : R.stop}</button> : null}
        {job && !running && job.state !== 'done' ? <button type="button" onClick={loadPlan}>{R.retry}</button> : null}
      </div>
    </> : null}
  </section>;
}
