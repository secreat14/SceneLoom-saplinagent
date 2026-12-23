// 02 分镜处理（原“剪辑”页，2026-12-17 改名）：大纲 → 分镜 → 逐个镜头修改 → 静帧/预览/正式逐级渲染 → 合成成片。
// 左侧分页：镜头 / 配乐 / 字幕 / 外部素材。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, type EpisodeGroups, type EpisodeStatus, type StyleSummary } from './api';
import { fmt } from './i18n';
import { MusicPanel } from './MusicPanel';
import { InterruptedNotice, NewEpisode, NextStep, confirmOverwrite, confirmVoiceCost } from './Guide';
import { PromptBox } from './PromptBox';
import { AutoEpisode, AutoProgress, FormatSwitch, RecheckBanner, SubtitlePanel } from './LessonTools';
import { CodeSyncBanner, NotesSection, TimelineStrip, VoiceTab, captureFrame, openNotes, shotState, type NoteDraft } from './ShotTools';
import { errText, usePT } from './shared';
import { LEVELS, canCompose, canRender, levelSummary, needsWork, type Level, type LevelOutput, type LevelState, type BriefPatch, type Shot, type ShotPatch, type Storyboard } from './storyboard';
import { storyboardSource as source } from './storyboard-source';
import { EpisodePicker } from './EpisodeGroups';
import { ShotList } from './ShotList';
import { SaveTag, flushAll, inOrder, settled, useAutosave, useDraft } from './autosave';
import { applyPatch, diffShot, keepOrigin, onLaterSaved, rebaseShot, sameContent, saveLater, takeLater } from './shotDraft';
import { MediaPanel, MediaSummary, useEpisodeMedia, type EpisodeMedia } from './MediaTab';
import type { LibTab } from './LibraryView';
import { CastField, Combo, NumInput, PropField, assetLabel, findAsset, isMedia, useBriefText, withMedia, type LibItem } from './Pick';
import { refreshOptions, useOptions } from './options';
type SB = ReturnType<typeof usePT>['sb'];

const errMsg = (S: SB, e: unknown) => { const m = errText(e); return S.errors[m] || m; };
const reasonText = (S: SB, r?: string) => !r ? '' : r.startsWith('asset:') ? fmt(S.reason.asset, { name: r.slice(6) }) : (S.reason as Record<string, string>)[r] || r;

type Tab = 'content' | 'lines' | 'sound' | 'assets' | 'render' | 'code';

export function StoryboardView({ initialEp, onEpisode, onGoExport, onOpenLibrary }: { initialEp?: string; onEpisode?: (id: string) => void; onGoExport?: () => void; onOpenLibrary?: (k: LibTab) => void } = {}) {
  const P = usePT();
  const S = P.sb;
  const [episodes, setEpisodes] = useState<EpisodeStatus[]>([]);
  const [groups, setGroups] = useState<EpisodeGroups | null>(null);
  const [ep, setEp] = useState(initialEp || '');
  const [jobsKey, setJobsKey] = useState(0);
  const [sb, setSb] = useState<Storyboard | null>(null);
  const [sel, setSel] = useState('');
  const [err, setErr] = useState('');
  const [prompt, setPrompt] = useState<string | null>(null);
  const [lib, setLib] = useState<LibItem[]>([]);
  const [progress, setProgress] = useState<{ level: Level; done: number; total: number; step?: string } | null>(null);
  const [listOpen, setListOpen] = useState(() => localStorage.getItem('tv-sb-list') !== 'rail');
  const [tab, setTab] = useState<Tab>('content');
  const [briefOpen, setBriefOpen] = useState(false);
  const [onlyRedo, setOnlyRedo] = useState(false);
  // 左侧分页：镜头 / 整集配乐 / 字幕 / 外部素材
  type ListTab = 'shots' | 'music' | 'subs' | 'media';
  const [listTab, setListTabRaw] = useState<ListTab>(() => { const v = localStorage.getItem('tv-sb-listtab'); return v === 'music' || v === 'subs' || v === 'media' ? v : 'shots'; });
  const media = useEpisodeMedia(ep);
  const [mediaSel, setMediaSel] = useState('');
  useEffect(() => { setMediaSel(''); }, [ep]);
  const setListTab = (t: ListTab) => { localStorage.setItem('tv-sb-listtab', t); setListTabRaw(t); };
  const toggleList = () => setListOpen((o) => { localStorage.setItem('tv-sb-list', o ? 'rail' : 'open'); return !o; });

  const loadEpisodes = useCallback(() => api.overview().then((o) => { setEpisodes(o.episodes); setGroups(o.episodeGroups || null); setEp((x) => x && o.episodes.some((e) => e.id === x) ? x : o.episodes[0]?.id || ''); }).catch((e) => setErr(errText(e))), []);
  useEffect(() => { if (ep) onEpisode?.(ep); }, [ep]);
  useEffect(() => {
    void loadEpisodes();
    api.assets('classroom-warm').then((c) => setLib(c.assets.map((a) => { const th = c.thumbs.items[a.name]; return th ? { ...a, thumb: api.libraryFile(th.file) + '?v=' + th.sha256.slice(0, 8) } : a; }))).catch(() => {});
  }, []);
  const epRef = useRef(ep);
  epRef.current = ep;
  /** 换上新的分镜。reread：只是重新读了一遍，比手上的旧就不要（先发出的读取可能比保存后到） */
  const putBoard = useCallback((b: Storyboard, reread = false) => setSb((cur) => b.episode !== epRef.current || (reread && cur?.episode === b.episode && b.revision < cur.revision) ? cur : b), []);
  const reload = useCallback(() => source.load(epRef.current).then((b) => putBoard(b, true)).catch(() => {}), [putBoard]);
  useEffect(() => onLaterSaved(putBoard), [putBoard]);
  useEffect(() => {
    if (!ep) return;
    setSb(null); setErr('');
    // 刚离开的页面可能还在保存，存完再读
    settled().then(() => source.load(ep)).then((b) => { putBoard(b); if (b.episode === epRef.current) setSel((s) => b.shots.some((x) => x.id === s) ? s : b.shots[0]?.id || ''); }).catch((e) => setErr(errMsg(S, e)));
  }, [ep]);

  const act = useCallback(async (fn: () => Promise<Storyboard>, after?: (next: Storyboard) => void) => {
    setErr('');
    try { const next = await fn(); putBoard(next); after?.(next); return true; } catch (e) { setErr(errMsg(S, e)); if (ep) await reload(); return false; }
  }, [ep, S]);
  /** 自动保存：排队执行；ack 在换上新分镜之前调用；失败会抛出，由保存状态显示 */
  const saveBoard = useCallback((fn: () => Promise<Storyboard>, ack?: () => void) => inOrder(async () => { const next = await fn(); ack?.(); putBoard(next); }), [putBoard]);
  /** 增删、移动、拆分：先把还没存的修改存掉，再按顺序执行 */
  const edit = useCallback(async (fn: () => Promise<Storyboard>, after?: (next: Storyboard) => void) => { await flushAll(); return inOrder(() => act(fn, after)); }, [act]);
  /** 渲染、合成、审核前：修改都存好了才继续 */
  const ready = useCallback(async () => { const why = await flushAll(); setErr(why); return !why; }, []);

  const shot = sb?.shots.find((s) => s.id === sel) || null;
  // 每个外部素材用在第几个镜头
  const mediaUses: Record<string, number[]> = {};
  sb?.shots.forEach((s, i) => s.assets.filter(isMedia).forEach((x) => { (mediaUses[x.name] ||= []).push(i + 1); }));
  // 选中的镜头没有了（在别处删掉、AI 重新划分）：回到第一个
  useEffect(() => { if (sb?.shots.length && !sb.shots.some((s) => s.id === sel)) setSel(sb.shots[0].id); }, [sb, sel]);
  // 页面上用“镜头 3 名称”，不显示内部编号
  const shotName = (id: string) => { const i = sb?.shots.findIndex((s) => s.id === id) ?? -1; return sb && i >= 0 ? (i + 1) + ' ' + sb.shots[i].title : ''; };
  const serverRendering = !!sb?.shots.some((s) => LEVELS.some((l) => s.levels[l].state === 'rendering')) || sb?.composed?.state === 'rendering';
  const [remixing, setRemixing] = useState(false);
  const anyRendering = !!progress || serverRendering || remixing;
  const onRemix = () => { if (sb) void act(async () => { setRemixing(true); try { return await source.remix(sb.episode); } finally { setRemixing(false); } }); };
  // 预览、正式渲染前先看要不要配音（会扣费）；静帧是画面草稿，不配音（2026-12-17）；合成前看会不会覆盖“整集出片”的成片
  const renderLevel = async (l: Level) => {
    if (!sb || !(await ready()) || (l !== 'stills' && !(await confirmVoiceCost(P, sb.episode)))) return;
    void act(async () => {
      setProgress({ level: l, done: 0, total: 0 });
      try { return await source.renderLevel(sb.episode, l, (done, total, step) => { setProgress({ level: l, done, total, step }); void reload(); }); }
      finally { setProgress(null); setJobsKey((k) => k + 1); }
    });
  };
  const compose = async () => {
    if (!sb || !(await ready()) || !(await confirmOverwrite(P, sb.episode, 'storyboard', sb.format || 'landscape'))) return;
    void act(async () => { setSb((b) => b && { ...b, composed: { state: 'rendering' } }); try { return await source.compose(sb.episode); } finally { void loadEpisodes(); } });
  };
  const curEp = episodes.find((e) => e.id === ep) || null;
  const say = useBriefText(lib);
  const outline = (b: Storyboard['brief']) => { if (sb) setPrompt(fmt(S.promptOutline, { ep: sb.episode, title: sb.title, topic: b.topic || sb.title, audience: say.audience(b.audience), minutes: say.minutes(b.minutes), cast: say.cast(b.cast), notes: b.notes || '—', shots: sb.shots.length })); };
  // 换了分集：候选项里带上刚用过的内容
  useEffect(() => { void refreshOptions(); }, [ep]);
  // 别处（AI 对话、MCP、刷新前的任务）在渲染时，定时读回进度
  useEffect(() => {
    if (!serverRendering || !ep) return;
    const t = setInterval(() => { void reload(); }, 3000);
    return () => clearInterval(t);
  }, [serverRendering, ep]);

  return <div className="tv-stack">
    {sb?.demo ? <p className="tv-warn tv-demo"><b>{S.demoTag}</b> {S.demo}</p> : null}
    {err ? <pre className="tv-error">{err}</pre> : null}

    <section className="tv-card tv-sb-briefcard">
      <div className="tv-row tv-between">
        <div className="tv-row">
          {/* 分集选择：带检索和用户自建分组的弹层（2026-12-11） */}
          <EpisodePicker episodes={episodes} groups={groups} value={ep} onChange={setEp} onGroups={setGroups} onEpisodesChanged={() => { void loadEpisodes(); }} />
          <NewEpisode episodes={episodes} onCreated={(id) => { void loadEpisodes().then(() => { setEp(id); setBriefOpen(true); }); }} />
          <AutoEpisode episodes={episodes} lib={lib} onCreated={(id) => { void loadEpisodes().then(() => setEp(id)); }} />
          {sb ? <FormatSwitch sb={sb} busy={anyRendering} onBoard={putBoard} /> : null}
          {sb ? <span className="tv-muted tv-sb-briefsum">{[sb.brief.topic, sb.brief.audience, sb.brief.minutes ? fmt(S.minutesShort, { n: sb.brief.minutes }) : ''].filter(Boolean).join(' · ')} · {fmt(S.revision, { n: sb.revision })}</span> : null}
        </div>
        <button type="button" onClick={() => setBriefOpen(!briefOpen)}>{briefOpen ? S.hideBrief : S.editBrief}</button>
      </div>
      {briefOpen ? <p className="tv-muted">{S.briefHint}</p> : null}
      {sb && briefOpen ? <BriefForm key={sb.episode} S={S} sb={sb} lib={lib} disabled={anyRendering}
        onSave={(b, ack) => saveBoard(() => source.saveBrief(sb.episode, b), ack)}
        onAi={outline}
        onStyle={(id) => { void edit(() => api.setStyle(sb.episode, id).then(() => source.load(sb.episode))); }}
        onApplyCast={() => { if (window.confirm(P.pick.confirmApply)) void edit(() => api.sbApplyCast(sb.episode)); }}
        onReset={() => { if (window.confirm(S.confirmRegenerate)) void edit(() => source.reset(sb.episode)); }} /> : null}
      {prompt !== null ? <PromptBox key={prompt} text={prompt} onClose={() => setPrompt(null)} /> : null}
    </section>

    {ep ? <InterruptedNotice episode={ep} kinds={['storyboard']} shotName={shotName} refreshKey={jobsKey} onRetried={() => { void reload(); }} /> : null}
    {sb ? <AutoProgress key={sb.episode} sb={sb} ep={curEp} onRefresh={() => { void reload(); void loadEpisodes(); }} /> : null}
    {sb ? <NextStep sb={sb} ep={curEp} busy={anyRendering}
      onBrief={() => setBriefOpen(true)}
      onOutline={() => { setBriefOpen(true); outline(sb.brief); }}
      onRenderLevel={(l) => { void renderLevel(l); }}
      onApproveLevel={(l) => { void edit(() => source.approveLevel(sb.episode, l)); }}
      onCompose={() => { void compose(); }}
      onExport={() => onGoExport?.()} /> : null}

    {/* 画面代码还没跟上镜头改动时先不提示复查（2026-12-21） */}
    {sb && !sb.codeSync ? <RecheckBanner key={sb.episode + (sb.format || '')} sb={sb} busy={anyRendering} onDone={() => { void reload(); }} /> : null}
    {sb?.codeSync ? <CodeSyncBanner S={S} sb={sb} onDismiss={() => act(() => api.sbDismissCodeSync(sb.episode))} /> : null}
    {sb && sb.shots.length ? <TimelineStrip S={S} sb={sb} sel={listTab === 'shots' ? sel : ''} onSelect={(id) => { setSel(id); setListTab('shots'); }} /> : null}
    {sb && !sb.shots.length ? <p className="tv-muted">{S.noShots}</p> : null}
    {sb && sb.shots.length ? <div className={'tv-sb' + (listOpen ? '' : ' is-rail')}>
      {!listOpen ? <aside className="tv-sb-rail">
        <button type="button" className="tv-sb-railtoggle" title={S.expandList} aria-label={S.expandList} onClick={toggleList}>»</button>
        <button type="button" title={S.listTab.music} aria-label={S.listTab.music} className={'tv-sb-railshot tv-sb-railmusic' + (listTab === 'music' ? ' is-active' : '')} onClick={() => setListTab('music')}>♪</button>
        <button type="button" title={P.b3.subTab} aria-label={P.b3.subTab} className={'tv-sb-railshot tv-sb-railmusic' + (listTab === 'subs' ? ' is-active' : '')} onClick={() => setListTab('subs')}>{P.b3.en ? 'CC' : '字'}</button>
        <button type="button" title={P.media.tab} aria-label={P.media.tab} className={'tv-sb-railshot tv-sb-railmusic' + (listTab === 'media' ? ' is-active' : '')} onClick={() => setListTab('media')}>{P.b3.en ? 'EX' : '外'}</button>
        {sb.shots.map((s, i) => <button type="button" key={s.id} title={(i + 1) + '. ' + s.title}
          className={'tv-sb-railshot is-' + shotState(s) + (listTab === 'shots' && s.id === sel ? ' is-active' : '')} onClick={() => { setSel(s.id); setListTab('shots'); }}>{i + 1}</button>)}
      </aside> : <aside className="tv-sb-list">
        <div className="tv-row tv-between tv-sb-listhead">
          <div className="tv-sb-listtabs" role="tablist">
            <button type="button" role="tab" aria-selected={listTab === 'shots'} className={listTab === 'shots' ? 'is-active' : ''} onClick={() => setListTab('shots')}>{S.listTab.shots} <small>{sb.shots.length}</small></button>
            <button type="button" role="tab" aria-selected={listTab === 'music'} className={listTab === 'music' ? 'is-active' : ''} onClick={() => setListTab('music')}>♪ {S.listTab.music}{sb.music?.outdated ? <small className="is-warn">!</small> : null}</button>
            <button type="button" role="tab" aria-selected={listTab === 'subs'} className={listTab === 'subs' ? 'is-active' : ''} onClick={() => setListTab('subs')}>{P.b3.subTab}</button>
            <button type="button" role="tab" aria-selected={listTab === 'media'} className={listTab === 'media' ? 'is-active' : ''} onClick={() => setListTab('media')}>{P.media.tab}{media.list?.items.length ? <small>{media.list.items.length}</small> : null}</button>
          </div>
          <span className="tv-row">
            {listTab === 'shots' ? <label className="tv-check" title={S.ed.onlyRedoHint}><input type="checkbox" checked={onlyRedo} onChange={(e) => setOnlyRedo(e.target.checked)} />{S.ed.onlyRedo}</label> : null}
            <button type="button" className="tv-sb-railtoggle" title={S.collapseList} aria-label={S.collapseList} onClick={toggleList}>«</button>
          </span>
        </div>
        {listTab === 'media' ? <MediaSummary list={media.list} sel={mediaSel} onSelect={setMediaSel} /> : listTab === 'subs' ? <p className="tv-muted tv-sb-musicsum">{P.b3.subHint}</p> : listTab === 'music' ? <MusicSummary S={S} sb={sb} />
          : <ShotList S={S} sb={sb} sel={sel} onSelect={setSel} busy={anyRendering} onlyRedo={onlyRedo} onEdit={edit} />}
      </aside>}
      <div className="tv-sb-main">
        {listTab === 'media' ? <MediaPanel ep={sb.episode} title={episodes.find((e) => e.id === sb.episode)?.title || sb.brief.topic} m={media} uses={mediaUses} sel={mediaSel} onSelect={setMediaSel} />
          : listTab === 'subs' ? <SubtitlePanel key={sb.episode + ':' + (sb.format || '')} sb={sb} busy={anyRendering} onSave={saveBoard} /> : listTab === 'music' ? <MusicPanel S={S} sb={sb} busy={anyRendering} remixing={remixing} onRemix={onRemix} onChanged={reload} /> : shot ? <ShotPanel key={sb.episode + '/' + shot.id} S={S} sb={sb} shot={shot} lib={lib} media={media} busy={anyRendering} tab={tab} setTab={setTab}
          onOpenMedia={(name) => { if (!media.up) media.setMsg(null); setMediaSel(name); setListTab('media'); }}
          onSaveBoard={saveBoard} onEdit={edit} onReady={ready} onBoard={putBoard} onManageVoices={onOpenLibrary ? () => onOpenLibrary('voice') : undefined}
          onRender={async (l) => { if (l === 'stills' || await confirmVoiceCost(P, sb.episode)) void act(() => source.renderShot(sb.episode, shot.id, l)); else void reload(); }}
          onApprove={(l) => { void edit(() => source.approve(sb.episode, shot.id, l)); }}
          setRendering={(l) => setSb((b) => b && { ...b, shots: b.shots.map((x) => x.id === shot.id ? { ...x, levels: { ...x.levels, [l]: { ...x.levels[l], state: 'rendering' } } } : x) })} /> : null}
      </div>
    </div> : null}

    {sb && sb.shots.length ? <LevelsBar S={S} sb={sb} progress={progress} busy={anyRendering}
      onRenderLevel={(l) => { void renderLevel(l); }}
      onApproveLevel={(l) => { void edit(() => source.approveLevel(sb.episode, l)); }}
      onCompose={() => { void compose(); }}
      onRemix={onRemix} remixing={remixing} onOpenMusic={() => { setListTab('music'); if (!listOpen) toggleList(); window.scrollTo({ top: 0, behavior: 'smooth' }); }} /> : null}
  </div>;
}

function BriefForm({ S, sb, lib, disabled, onSave, onAi, onReset, onStyle, onApplyCast }: {
  S: SB; sb: Storyboard; lib: LibItem[]; disabled: boolean; onSave: (b: BriefPatch, ack: () => void) => Promise<void>; onAi: (b: Storyboard['brief']) => void; onReset: () => void; onStyle: (id: string) => void; onApplyCast: () => void;
}) {
  const P = usePT();
  const A = P.auto, K = P.pick;
  const used = useOptions();
  const { d, setD, dirty, ack, changed, undo } = useDraft({ ...sb.brief, ...sb.intro });
  const { topic, audience, minutes, notes, cast, ...intro } = d;
  const brief = { topic, audience, minutes, notes, cast };
  const introDirty = JSON.stringify(intro) !== JSON.stringify(sb.intro);
  // 只存改过的项；片头和停顿会改时间线，渲染时先等着
  const patch = Object.fromEntries((Object.keys(brief) as (keyof typeof brief)[]).filter((k) => JSON.stringify(brief[k]) !== JSON.stringify(sb.brief[k])).map((k) => [k, brief[k]])) as BriefPatch;
  const auto = useAutosave({ stamp: JSON.stringify(d), dirty, hold: disabled && introDirty ? A.busy : '', save: () => onSave({ ...patch, ...(introDirty ? { intro } : {}) }, () => ack(d)) });
  const [styles, setStyles] = useState<StyleSummary[]>([]);
  useEffect(() => { api.styles().then((r) => setStyles(r.styles)).catch(() => {}); }, []);
  const styleList = styles.some((x) => x.id === sb.style) ? styles : [...styles, { id: sb.style, name: sb.style } as StyleSummary];
  const spread = sb.shots.some((x) => JSON.stringify(x.cast) !== JSON.stringify(sb.brief.cast));
  return <form className="tv-sb-brief" onSubmit={(e) => { e.preventDefault(); void auto.flush(); }}>
    <label>{S.topic}<input value={topic} maxLength={80} onChange={(e) => setD({ ...d, topic: e.target.value })} /></label>
    <label>{S.audience}<Combo label={S.audience} maxLength={40} placeholder={K.audiencePh} options={used.audiences} value={audience} onChange={(v) => setD({ ...d, audience: v })} /></label>
    <label>{S.minutes}<NumInput label={S.minutes} min={0} max={120} empty={K.minutesPh} value={minutes} onChange={(v) => setD({ ...d, minutes: v })} /></label>
    <div className="tv-sb-field tv-sb-wide"><span>{K.epCast} <small>{K.epCastHint}</small></span>
      <CastField lib={lib} value={cast} empty={K.castAuto} onChange={(v) => setD({ ...d, cast: v })} />
      {spread && !dirty ? <span><button type="button" className="tv-link tv-sb-castall" disabled={disabled} onClick={onApplyCast}>{K.applyCast}</button></span> : null}</div>
    <label className="tv-sb-wide">{S.notes}<textarea rows={2} maxLength={1000} value={notes} onChange={(e) => setD({ ...d, notes: e.target.value })} /></label>
    <details className="tv-sb-wide tv-sb-intro"><summary>{K.introTitle} <small className="tv-muted">{fmt(intro.seconds ? K.introSum : K.introOff, { n: intro.episode, name: intro.name || K.noSeries, s: intro.seconds })}</small></summary>
      <div className="tv-sb-brief">
        <label>{K.seriesName}<Combo label={K.seriesName} maxLength={20} placeholder={K.seriesPh} options={used.series} value={intro.name} onChange={(v) => setD({ ...d, name: v })} /></label>
        <label>{K.epNo}<NumInput label={K.epNo} min={0} max={999} value={intro.episode} onChange={(v) => setD({ ...d, episode: v })} /></label>
        <label>{K.epTotal}<NumInput label={K.epTotal} min={0} max={60} empty={K.epTotalPh} value={intro.total} onChange={(v) => setD({ ...d, total: v })} /></label>
        <label>{K.introSecs}<NumInput label={K.introSecs} min={0} max={30} step={0.1} value={intro.seconds} onChange={(v) => setD({ ...d, seconds: v })} /></label>
        <label>{K.gap}<NumInput label={K.gap} min={0} max={10} step={0.05} value={intro.gap} onChange={(v) => setD({ ...d, gap: v })} /></label>
        <label>{K.style}<select value={sb.style} disabled={disabled} onChange={(e) => onStyle(e.target.value)}>{styleList.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <small className="tv-muted tv-sb-wide">{K.introHint}</small>
      </div>
    </details>
    <div className="tv-row tv-sb-wide">
      <button type="button" className="is-primary" onClick={() => onAi(brief)}>✦ {S.aiOutline}</button>
      {changed ? <button type="button" title={A.undoHint} onClick={undo}>{A.undo}</button> : null}
      <button type="button" disabled={disabled} onClick={onReset}>{S.regenerate}</button>
      <SaveTag a={auto} />
    </div>
  </form>;
}

function ShotPanel({ S, sb, shot, lib, media, onOpenMedia, busy, tab, setTab, onSaveBoard, onEdit, onReady, onBoard, onRender, onApprove, setRendering, onManageVoices }: {
  S: SB; sb: Storyboard; shot: Shot; lib: LibItem[]; media: EpisodeMedia; onOpenMedia: (name: string) => void; busy: boolean; tab: Tab; setTab: (t: Tab) => void; onManageVoices?: () => void;
  /** 自动保存：ack 在页面换上新分镜之前调用 */
  onSaveBoard: (fn: () => Promise<Storyboard>, ack?: () => void) => Promise<void>;
  /** 增删移动：会先把没存的修改存掉；返回有没有成功 */
  onEdit: (fn: () => Promise<Storyboard>) => Promise<boolean>;
  /** 渲染前确认修改都存好了 */
  onReady: () => Promise<boolean>; onBoard: (b: Storyboard) => void;
  onRender: (l: Level) => Promise<void>; onApprove: (l: Level) => void; setRendering: (l: Level) => void;
}) {
  const E = S.ed;
  const P = usePT();
  const X3 = P.b3, A = P.auto;
  const [noteDraft, setNoteDraft] = useState<NoteDraft | null>(null);
  const [newLine, setNewLine] = useState('');
  const idx = sb.shots.findIndex((s) => s.id === shot.id);
  const before = sb.shots[idx - 1], after = sb.shots[idx + 1];
  const used = useOptions();
  const say = useBriefText(lib, media.list);
  // 说话角色：这一集里出场的和已经设过的
  const speakers = [...new Set([...shot.cast, ...sb.brief.cast, ...sb.shots.flatMap((s) => [...s.cast, ...s.lines.map((l) => l.speaker || '')]), ...Object.keys(sb.voices || {})])].filter(Boolean).map((n) => ({ name: n, label: assetLabel(lib, n) }));
  const capture = (level: Level) => (t: number, image: string | null) => { setNoteDraft({ level, t, image }); };
  // 渲染时改过又切走的，接着那份草稿
  const [d, setD] = useState<Shot>(() => { const p = takeLater(sb.episode, shot.id); return p ? applyPatch(shot, p) : shot; });
  const [aiOpen, setAiOpen] = useState(false);
  const [ask, setAsk] = useState('');
  const [prompt, setPrompt] = useState<string | null>(null);
  const [code, setCode] = useState<{ path: string; code: string } | null>(null);
  const [subOpen, setSubOpen] = useState<Set<string>>(new Set());
  const now = useRef(d), server = useRef(shot), origin = useRef(shot), sent = useRef<ShotPatch | null>(null), busyNow = useRef(busy);
  now.current = d; busyNow.current = busy;
  const patch = diffShot(d, server.current);
  const empty = d.lines.some((l) => !l.tts.trim());
  const auto = useAutosave({
    stamp: JSON.stringify(patch), dirty: !!patch, hold: busy ? A.busy : '', note: empty ? A.emptyNote : '',
    save: async () => { const p = diffShot(now.current, server.current); if (p) await onSaveBoard(() => source.saveShot(sb.episode, shot.id, p), () => { sent.current = p; }); }
  });
  // 渲染时不能存：切走后先记着，渲染结束再补存
  useEffect(() => () => { const p = diffShot(now.current, server.current); if (p && busyNow.current) saveLater(sb.episode, shot.id, p); }, []);
  // 保存回来了，或者别处改了：没在改的内容跟上，正在改的保留
  useEffect(() => {
    const prev = server.current;
    if (prev === shot) return;
    const mine = sent.current;
    sent.current = null;
    server.current = shot;
    origin.current = keepOrigin(origin.current, prev, shot, mine);
    setD((c) => rebaseShot(c, mine ? applyPatch(prev, mine) : prev, shot));
  }, [shot]);
  const undo = () => setD((c) => ({ ...c, title: origin.current.title, visual: origin.current.visual, camera: origin.current.camera, cast: origin.current.cast, assets: origin.current.assets, lines: origin.current.lines }));
  useEffect(() => { if (tab === 'code' && !code) source.shotCode(sb.episode, shot.id).then(setCode).catch(() => {}); }, [tab]);
  const bilingual = !!sb.subtitles?.bilingual;
  // 字幕和配音一样时，改配音字幕一起变
  const patchLine = (i: number, k: 'tts' | 'sub' | 'sub2', v: string) => setD({ ...d, lines: d.lines.map((l, j) => j === i ? { ...l, ...(k === 'tts' && l.sub === l.tts && !subOpen.has(l.id) ? { sub: v } : {}), [k]: v } : l) });
  // 空着的句子直接删；有字的先问
  const removeLine = (id: string, tts: string) => { if (!tts.trim() || window.confirm(fmt(E.confirmDelLine, { id, t: tts }))) void onEdit(() => api.sbDeleteLine(sb.episode, shot.id, id)); };
  // 素材库里还没有的角色和道具
  const newN = lib.length ? d.cast.filter((c) => !findAsset(lib, c)).length + d.assets.filter((a) => !isMedia(a) && !findAsset(lib, a.name) && !findAsset(lib, a.label)).length : 0;
  // 已经当道具用了的建模素材，角色里不再列
  const props = d.assets.filter((a) => !isMedia(a)).map((a) => a.name);
  // 导入并挂到这个镜头。传完时可能已经切到别的镜头：直接存进原来那个镜头
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const importMedia = async (files: File[]) => {
    const names = await media.upload(files);
    if (!names.length) return;
    if (here.current) { setD((c) => ({ ...c, assets: withMedia(c.assets, names) })); return; }
    await onSaveBoard(async () => {
      const s = (await source.load(sb.episode)).shots.find((x) => x.id === shot.id);
      return source.saveShot(sb.episode, shot.id, { assets: withMedia(s?.assets || shot.assets, names) });
    }).catch((e) => media.setMsg({ ok: false, text: errText(e) }));
  };
  const staleAny = LEVELS.some((l) => shot.levels[l].state === 'stale');
  // 结果默认只展开最靠后的、已有结果的一级
  const lastOut = [...LEVELS].reverse().find((l) => shot.levels[l].output && shot.levels[l].state !== 'todo');

  const tabs: [Tab, string, string?][] = [
    ['content', S.tab.content],
    ['lines', S.tab.lines, String(d.lines.length)],
    ['sound', S.tab.sound, String(shot.lines.filter((l) => l.audio).length)],
    ['assets', S.tab.assets, newN ? fmt(S.newCount, { n: newN }) : String(d.cast.length + d.assets.length)],
    ['render', S.tab.render, staleAny ? '!' : openNotes(shot) ? String(openNotes(shot)) : undefined],
    ['code', S.tab.code],
  ];

  return <section className="tv-card tv-sb-shotcard">
    <div className="tv-sb-shothead">
      <div className="tv-grow">
        <h2>{d.title || fmt(E.shotNo, { n: idx + 1 })}{shot.hasCode === false ? <span className="tv-tag is-backup">{E.noCode}</span> : null}</h2>
        <p className="tv-muted">{fmt(E.shotNo, { n: idx + 1 })} · {shot.end > shot.start ? fmt(S.time, { a: shot.start.toFixed(1), b: shot.end.toFixed(1) }) : E.noTime} · {d.camera ? d.camera + ' · ' : ''}{fmt(S.revision, { n: shot.revision })}</p>
        <SoundStrip S={S} shot={shot} onOpen={() => setTab('sound')} />
      </div>
      <div className="tv-sb-pipe" role="group" aria-label={S.levels}>
        {LEVELS.map((l, i) => <button type="button" key={l} className={'tv-sb-pipestep is-' + shot.levels[l].state} title={S.level[l] + '：' + S.state[shot.levels[l].state]} onClick={() => setTab('render')}>
          {i ? <i aria-hidden="true">›</i> : null}{S.level[l]}<small>{S.state[shot.levels[l].state]}</small>
        </button>)}
      </div>
    </div>
    <div className="tv-row tv-between tv-sb-actions">
      <div className="tv-row">
        <button type="button" className={aiOpen ? 'is-active' : ''} onClick={() => setAiOpen(!aiOpen)}>✦ {S.aiShort}</button>
        <button type="button" disabled={busy || !before} title={E.up} aria-label={E.up} onClick={() => onEdit(() => api.sbMove(sb.episode, shot.id, -1))}>↑</button>
        <button type="button" disabled={busy || !after} title={E.down} aria-label={E.down} onClick={() => onEdit(() => api.sbMove(sb.episode, shot.id, 1))}>↓</button>
        <button type="button" disabled={busy || !after} onClick={() => { if (after && window.confirm(fmt(E.confirmMerge, { next: (idx + 2) + ' ' + after.title }))) void onEdit(() => api.sbMerge(sb.episode, shot.id)); }}>{E.merge}</button>
      </div>
    </div>
    {aiOpen ? <div className="tv-sb-ai">
      <div className="tv-row">
        <input className="tv-grow" autoFocus placeholder={S.aiInstruction} maxLength={1000} value={ask} onChange={(e) => setAsk(e.target.value)} />
        <button type="button" className="is-primary" disabled={!ask.trim()} onClick={() => setPrompt(fmt(S.promptShot, {
          ep: sb.episode, shot: shot.id, title: d.title, instruction: ask.trim(), visual: d.visual || '—', camera: d.camera || '—', cast: say.shotCast(d.cast),
          lines: d.lines.map((l) => '- ' + l.id + '：' + l.tts).join('\n'),
          assets: say.props(d.assets)
        }))}>{S.aiRedo}</button>
      </div>
      {prompt !== null ? <PromptBox key={prompt} text={prompt} onClose={() => setPrompt(null)} /> : null}
    </div> : null}

    <div className="tv-sb-tabline">
      <div className="tv-sb-tabs" role="tablist">{tabs.map(([k, label, badge]) => <button type="button" role="tab" key={k} aria-selected={tab === k} className={tab === k ? 'is-active' : ''} onClick={() => setTab(k)}>
        {label}{badge ? <small className={badge === '!' ? 'is-warn' : ''}>{badge}</small> : null}
      </button>)}</div>
      <span className="tv-sb-save">
        <SaveTag a={auto} note={empty ? A.emptyTag : ''} />
        {!sameContent(d, origin.current) ? <button type="button" className="tv-link" title={A.undoHint} onClick={undo}>{A.undo}</button> : null}
      </span>
    </div>

    <div className="tv-sb-tabbody" role="tabpanel">
      {tab === 'content' ? <div className="tv-sb-fields">
        <label className="tv-sb-wide">{S.title}<input value={d.title} maxLength={60} onChange={(e) => setD({ ...d, title: e.target.value })} onBlur={() => { if (!d.title.trim()) setD({ ...d, title: server.current.title }); }} /></label>
        <label>{S.camera}<Combo label={S.camera} maxLength={40} placeholder={P.pick.cameraPh} options={[...used.cameras, ...P.pick.cameraIdeas]} value={d.camera} onChange={(v) => setD({ ...d, camera: v })} /></label>
        <div className="tv-sb-field tv-sb-span2"><span>{S.cast}</span><CastField lib={lib} value={d.cast} taken={props} onChange={(v) => setD({ ...d, cast: v })} /></div>
        <label className="tv-sb-wide">{S.visual}<textarea rows={4} maxLength={2000} placeholder={P.pick.visualPh} value={d.visual} onChange={(e) => setD({ ...d, visual: e.target.value })} /></label>
      </div> : null}

      {tab === 'lines' && busy ? <p className="tv-warn-text">{A.busyLines}</p> : null}
      {tab === 'lines' ? <ol className="tv-sb-lines">{d.lines.map((l, i) => {
        const same = l.sub === l.tts;
        const showSub = !same || subOpen.has(l.id);
        return <li key={l.id}>
          <div className="tv-sb-linehead"><code>{l.id}</code>{l.dur ? <small className="tv-muted">{fmt(S.dur, { s: l.dur.toFixed(1) })}</small> : null}
            <span className="tv-grow" />
            {i > 0 && l.tts.trim() ? <button type="button" className="tv-link" disabled={busy} title={busy ? A.busyLines : ''} onClick={() => { void onEdit(() => api.sbSplit(sb.episode, shot.id, l.id)); }}>{E.split}</button> : null}
            {d.lines.length > 1 ? <button type="button" className="tv-link" disabled={busy} title={busy ? A.busyLines : ''} onClick={() => removeLine(l.id, l.tts)}>{E.delLine}</button> : null}</div>
          <input aria-label={S.tts} placeholder={S.tts} value={l.tts} maxLength={300} onChange={(e) => patchLine(i, 'tts', e.target.value)} />
          {!l.tts.trim() ? <small className="tv-warn-text">{d.lines.length > 1 ? A.emptyLine : A.emptyOnly}</small> : null}
          {showSub ? <div className="tv-row tv-sb-subrow">
            <small className="tv-muted">{S.sub}</small>
            <input className="tv-grow" aria-label={S.sub} value={l.sub} maxLength={300} onChange={(e) => patchLine(i, 'sub', e.target.value)} />
            {!same ? <button type="button" className="tv-link" onClick={() => patchLine(i, 'sub', l.tts)}>{S.subUnify}</button> : null}
          </div> : <small className="tv-muted">{S.subSame} · <button type="button" className="tv-link" onClick={() => setSubOpen(new Set([...subOpen, l.id]))}>{S.subEdit}</button></small>}
          {bilingual ? <div className="tv-row tv-sb-subrow">
            <small className="tv-muted">{X3.sub2}</small>
            <input className="tv-grow" aria-label={X3.sub2} placeholder={X3.sub2Ph} value={l.sub2 || ''} maxLength={300} onChange={(e) => patchLine(i, 'sub2', e.target.value)} />
          </div> : null}
        </li>;
      })}
        <li className="tv-sb-addline"><form className="tv-row" onSubmit={(e) => { e.preventDefault(); const t = newLine.trim(); if (!t) return; void onEdit(() => api.sbAddLine(sb.episode, shot.id, { tts: t })).then((ok) => { if (ok) setNewLine(''); }); }}>
          <input className="tv-grow" placeholder={E.addLinePh} maxLength={300} value={newLine} onChange={(e) => setNewLine(e.target.value)} />
          <button type="submit" disabled={busy || !newLine.trim()}>{E.addBtn}</button>
        </form></li>
      </ol> : null}

      {tab === 'sound' ? <VoiceTab S={S} sb={sb} shot={shot} busy={busy} speakers={speakers} onBoard={onBoard} onSaveBoard={onSaveBoard} onManageVoices={onManageVoices} /> : null}

      {tab === 'assets' ? <div className="tv-stack">
        <div className="tv-sb-field"><span>{S.cast}</span><CastField lib={lib} value={d.cast} taken={props} onChange={(v) => setD({ ...d, cast: v })} /></div>
        <div className="tv-sb-field"><span>{P.pick.props}</span><PropField lib={lib} value={d.assets} taken={d.cast} onChange={(v) => setD({ ...d, assets: v })} media={media} onImport={(f) => { void importMedia(f); }} onOpenMedia={onOpenMedia} /></div>
        {newN ? <small className="tv-muted">{P.pick.newHint}</small> : null}
      </div> : null}

      {tab === 'render' ? <div>
        {LEVELS.map((l) => <LevelRow key={l} S={S} ep={sb.episode} portrait={sb.format === 'portrait'} shot={shot} level={l} busy={busy} defaultOpen={l === lastOut}
          onRender={() => { void onReady().then((ok) => { if (ok) { setRendering(l); void onRender(l); } }); }} onApprove={() => onApprove(l)} onCapture={capture(l)} />)}
        <NotesSection S={S} sb={sb} shot={shot} draft={noteDraft} setDraft={setNoteDraft} onBoard={onBoard} />
      </div> : null}

      {tab === 'code' ? (code ? <><code className="tv-muted">{code.path}</code><pre className="tv-code">{code.code}</pre></> : <p className="tv-muted">…</p>) : null}
    </div>
  </section>;
}

function LevelRow({ S, ep, portrait, shot, level, busy, defaultOpen, onRender, onApprove, onCapture }: { S: SB; ep: string; portrait?: boolean; shot: Shot; level: Level; busy: boolean; defaultOpen: boolean; onRender: () => void; onApprove: () => void; onCapture: (t: number, image: string | null) => void }) {
  const [cmp, setCmp] = useState(false);
  const when = (at?: string) => at ? new Date(at).toLocaleString() : '—';
  const lv = shot.levels[level];
  const ok = canRender(shot, level);
  const block = level === 'preview' ? S.needStills : level === 'final' ? S.needPreview : '';
  const hasOut = !!lv.output && lv.state !== 'todo';
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen]);
  return <div className={'tv-sb-level is-' + lv.state}>
    <div className="tv-row tv-between">
      <div><b>{S.level[level]}</b> <span className={'tv-sb-state is-' + lv.state}>{S.state[lv.state]}</span>
        <small className="tv-muted"> {lv.state === 'stale' && lv.reason ? reasonText(S, lv.reason) : S.levelHint[level]}</small></div>
      <div className="tv-row">
        {!ok && lv.state !== 'rendering' ? <small className="tv-muted">{block}</small> : null}
        {hasOut ? <button type="button" className="tv-link" onClick={() => setOpen(!open)}>{open ? S.hideOutput : S.showOutput}</button> : null}
        {hasOut && lv.prev ? <button type="button" className="tv-link" onClick={() => { setCmp(!cmp); setOpen(true); }}>{cmp ? S.ed.compareHide : S.ed.compare}</button> : null}
        <button type="button" disabled={!ok || busy} onClick={onRender}>{lv.state === 'rendering' ? S.state.rendering : needsWork(lv.state) ? S.render : S.rerender}</button>
        <button type="button" className="is-primary" disabled={lv.state !== 'ready'} onClick={onApprove}>{S.approve}</button>
      </div>
    </div>
    {hasOut && open && lv.output ? (cmp && lv.prev ? <div className="tv-sb-compare">
      <div><small className="tv-muted">{fmt(S.ed.prevAt, { at: when(lv.prev.at) })}</small><Output S={S} ep={ep} portrait={portrait} out={lv.prev.output} /></div>
      <div><small className="tv-muted">{fmt(S.ed.nowAt, { at: when(lv.at) })}</small><Output S={S} ep={ep} portrait={portrait} out={lv.output} onCapture={onCapture} shotStart={shot.start} /></div>
    </div> : <Output S={S} ep={ep} portrait={portrait} out={lv.output} onCapture={onCapture} shotStart={shot.start} />) : null}
  </div>;
}

function Output({ S, ep, portrait, out, onCapture, shotStart = 0 }: { S: SB; ep: string; portrait?: boolean; out: LevelOutput; onCapture?: (t: number, image: string | null) => void; shotStart?: number }) {
  if (out.kind === 'stills') return <div className={'tv-stills ' + (portrait ? 'is-portrait' : 'is-landscape')}>{out.files.map((f) => <figure key={f} className="tv-sb-still">
    <img alt={f} src={api.fileUrl(ep, f.includes('/') ? f : 'stills/' + f)} />
    {onCapture ? <button type="button" className="tv-sb-stillnote" title={S.ed.noteFrame} onClick={(e) => { const img = (e.currentTarget.parentElement?.querySelector('img')) as HTMLImageElement | null; onCapture(Math.max(0, Math.round((stillTime(f) - shotStart) * 100) / 100), img ? captureFrame(img) : null); }}>✎</button> : null}
  </figure>)}</div>;
  return <Clip S={S} out={out} onCapture={onCapture} portrait={portrait} />;
}
// 静帧文件名里带着整集时间（landscape_t0005.67.jpg）
function stillTime(f: string): number { const m = /(\d+(?:\.\d+)?)\.(?:png|jpe?g)$/i.exec(f); return m ? Number(m[1]) : 0; }

function Clip({ S, out, onCapture, portrait }: { S: SB; out: Extract<LevelOutput, { kind: 'video' }>; onCapture?: (t: number, image: string | null) => void; portrait?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const src = useMemo(() => out.url + '#t=' + out.start.toFixed(2) + ',' + out.end.toFixed(2), [out]);
  return <figure className={'tv-sb-clip' + (portrait ? ' is-portrait' : '')}>
    <video ref={ref} controls preload="metadata" src={src}
      onPlay={() => { const v = ref.current; if (v && (v.currentTime < out.start - 0.1 || v.currentTime >= out.end - 0.05)) v.currentTime = out.start; }}
      onTimeUpdate={() => { const v = ref.current; if (v && v.currentTime >= out.end) v.pause(); }} />
    <figcaption className="tv-muted">{fmt(S.clipInfo, { w: out.width, h: out.height, fps: out.fps, s: (out.end - out.start).toFixed(1) })}
      {out.music ? <> · <span className={out.music === 'old' ? 'tv-warn-text' : ''}>{S.clipMusic[out.music]}</span></> : null}
      {onCapture ? <> · <button type="button" className="tv-link" onClick={() => { const v = ref.current; if (!v) return; v.pause(); onCapture(Math.max(0, Math.round((v.currentTime - out.start) * 100) / 100), captureFrame(v)); }}>✎ {S.ed.noteFrame}</button></> : null}</figcaption>
  </figure>;
}

function LevelsBar({ S, sb, progress, busy, onRenderLevel, onApproveLevel, onCompose, onRemix, remixing, onOpenMusic }: {
  S: SB; sb: Storyboard; progress: { level: Level; done: number; total: number; step?: string } | null; busy: boolean;
  onRenderLevel: (l: Level) => void; onApproveLevel: (l: Level) => void; onCompose: () => void; onRemix: () => void; remixing: boolean; onOpenMusic: () => void;
}) {
  const mu = sb.music;
  const ready = canCompose(sb);
  return <section className="tv-card">
    <div className="tv-panel-head"><div><h2>{S.levels}</h2><p className="tv-muted">{S.levelsHint}</p></div></div>
    <div className="tv-sb-bars">{LEVELS.map((l) => {
      const c = levelSummary(sb, l);
      const todoN = sb.shots.filter((s) => needsWork(s.levels[l].state) && canRender(s, l)).length;
      return <div key={l} className="tv-sb-bar">
        <div className="tv-row tv-between"><b>{S.level[l]}</b><small className="tv-muted">{c.approved}/{c.total}</small></div>
        <div className="tv-sb-meter">{(['approved', 'ready', 'rendering', 'stale'] as LevelState[]).map((k) => c[k] ? <i key={k} className={'is-' + k} style={{ width: (c[k] / c.total * 100) + '%' }} title={S.state[k] + ' ' + c[k]} /> : null)}</div>
        <small className="tv-muted">{(['ready', 'stale', 'todo'] as LevelState[]).filter((k) => c[k]).map((k) => S.state[k] + ' ' + c[k]).join(' · ') || S.state.approved}</small>
        {progress?.level === l ? <small>{progress.step === '配音' ? fmt(S.voicingProgress, { d: progress.done, n: progress.total }) : progress.total ? fmt(S.shotProgress, { d: progress.done, n: progress.total }) : S.preparing}</small> : null}
        <div className="tv-row">
          <button type="button" disabled={busy || !todoN} onClick={() => onRenderLevel(l)}>{fmt(S.renderLevel, { n: todoN })}</button>
          <button type="button" disabled={!c.ready} onClick={() => onApproveLevel(l)}>{fmt(S.approveLevel, { n: c.ready })}</button>
        </div>
      </div>;
    })}
      <div className="tv-sb-bar">
        <div className="tv-row tv-between"><b>{S.composed}</b>{sb.composed ? <span className={'tv-sb-state is-' + (sb.composed.state === 'ready' ? 'approved' : sb.composed.state)}>{sb.composed.state === 'ready' ? S.composedDone : S.state[sb.composed.state]}</span> : null}</div>
        <small className="tv-muted">{sb.composed?.verify ? fmt(sb.composed.verify.ok ? S.verifyOk : S.verifyBad, { p: sb.composed.verify.passed, t: sb.composed.verify.total }) : sb.composed?.state === 'stale' && sb.composed.reason ? reasonText(S, sb.composed.reason) : S.composeHint}</small>
        <div className="tv-row"><button type="button" className="is-primary" disabled={!ready || busy || sb.composed?.state === 'rendering'} onClick={onCompose}>{S.compose}</button></div>
      </div>
    </div>
    <div className="tv-row tv-between tv-sb-musicbar">
      <span>♪ <b>{S.music}</b> <small className="tv-muted">{!mu?.configured ? S.musicNone
        : (mu.mode === 'single' ? fmt(S.musicSingle, { t: mu.track || '' }) + (mu.passes && mu.passes > 1 ? ' · ' + fmt(S.musicPasses, { n: mu.passes }) : '') : fmt(S.musicSummary, { n: mu.cues, x: mu.crossfade ?? 0 })) + (mu.approx ? ' · ' + S.musicApprox : '')}</small></span>
      <span className="tv-row">{mu?.outdated ? <><small className="tv-warn-text">{fmt(S.musicOutdated, { n: mu.outdated })}</small>
        <button type="button" disabled={busy} onClick={onRemix}>{remixing ? S.remixing : S.remix}</button></> : mu?.configured ? <small className="tv-muted">{S.musicInClips}</small> : null}
        <button type="button" className="tv-link" onClick={onOpenMusic}>{S.musicOpen}</button></span>
    </div>
    {sb.composed?.url && sb.composed.state !== 'rendering' ? <video className={'tv-sb-final' + (sb.format === 'portrait' ? ' is-portrait' : '')} controls preload="metadata" src={sb.composed.url} /> : null}
  </section>;
}

/** 镜头头部的配音概要：几句、多长（配乐按整集管理，在左侧“配乐”分页） */
function SoundStrip({ S, shot, onOpen }: { S: SB; shot: Shot; onOpen: () => void }) {
  const voiced = shot.lines.filter((l) => l.audio);
  const secs = voiced.reduce((a, l) => a + (l.dur || 0), 0);
  const missing = shot.lines.length - voiced.length;
  return <button type="button" className="tv-sb-sound" onClick={onOpen} title={S.tab.sound}>
    <span>🎙 {fmt(S.voiceSummary, { n: voiced.length, s: secs.toFixed(1) })}{missing ? <small className="tv-warn-text"> · {fmt(S.voiceMissing, { n: missing })}</small> : null}</span>
  </button>;
}

/** 左侧“配乐”分页的概要 */
function MusicSummary({ S, sb }: { S: SB; sb: Storyboard }) {
  const mu = sb.music;
  return <div className="tv-sb-musicsum">
    <p><b>♪ {!mu?.configured ? S.mu.none : mu.mode === 'single' ? mu.track : fmt(S.musicSummary, { n: mu.cues, x: mu.crossfade ?? 0 })}</b></p>
    {mu?.passes && mu.passes > 1 ? <p className="tv-muted">{fmt(S.musicPasses, { n: mu.passes })}</p> : null}
    {mu?.outdated ? <p className="tv-warn-text">{fmt(S.musicOutdated, { n: mu.outdated })}</p> : null}
    <p className="tv-muted">{S.mu.hint}</p>
  </div>;
}


