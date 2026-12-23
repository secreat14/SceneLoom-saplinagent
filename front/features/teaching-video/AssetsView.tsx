// 素材库页：全部建模素材的预览、交给 AI 修改、每个素材自己的快照与恢复。
// 布局（2026-12-10 精简）：顶部一行标题和工具；下面左边是紧凑列表，右边是选中素材的详情。
// 2026-12-11：快照按素材保存（一个素材一个源文件，每个最多 10 份），整包快照页去掉；
// 去掉“先存快照 / 标为需重做”按钮，改为“自动重做旧视频”勾选项。
import { useCallback, useEffect, useState } from 'react';
import { api, type AssetCatalog, type AssetItem, type AssetRedo, type AssetSnap, type AssetSnapList, type StyleSummary } from './api';
import { fmt } from './i18n';
import { PromptBox } from './PromptBox';
import { errText, useJob, usePT, useT } from './shared';
import { LEVELS, type ShotRef } from './storyboard';
import { storyboardSource } from './storyboard-source';

const REDO_KEY = 'tv-as-redo';
const kb = (n: number | null | undefined) => (n ? (n / 1024).toFixed(1) + ' KB' : '');
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function AssetsView() {
  const P = usePT(); const t = useT();
  const A = P.as2;
  const [styles, setStyles] = useState<StyleSummary[]>([]);
  const [style, setStyle] = useState('classroom-warm');
  const [cat, setCat] = useState<AssetCatalog | null>(null);
  const [sel, setSel] = useState('');
  const [err, setErr] = useState('');
  const [bust, setBust] = useState(0);
  const load = useCallback(async () => {
    try { setCat(await api.assets(style)); setErr(''); } catch (e) { setErr(errText(e)); }
  }, [style]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { api.styles().then((r) => setStyles(r.styles)).catch(() => {}); }, []);
  const job = useJob((j) => { if (j.state !== 'done') setErr(j.error?.message || j.state); setBust(Date.now()); void load(); });
  const running = job.job?.state === 'running';
  const stale = !!(cat?.thumbs.stale && Object.keys(cat.thumbs.items).length);
  const asset = cat?.assets.find((a) => a.name === sel) || cat?.assets[0] || null;
  const thumbOf = (a: AssetItem) => { const th = cat?.thumbs.items[a.name]; return th ? api.libraryFile(th.file) + '?v=' + (th.sha256 || '').slice(0, 8) + bust : null; };

  return <section className="tv-card tv-as">
    <div className="tv-as-head">
      <h2 className="tv-as-title">{P.assetsTitle} <small>{cat?.assets.length ?? ''}</small></h2>
      <div className="tv-row tv-as-tools">
        <select aria-label={P.previewStyle} title={P.previewStyle} value={style} onChange={(e) => setStyle(e.target.value)}>
          {(styles.length ? styles : [{ id: 'classroom-warm', name: 'classroom-warm' } as StyleSummary]).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button type="button" className={stale ? 'is-primary' : ''} disabled={running} onClick={async () => { setErr(''); try { job.track(await api.thumbnails(style), 'video-library'); } catch (e) { setErr(errText(e)); } }}>{running ? t.running : P.makeThumbs}</button>
      </div>
    </div>
    <p className="tv-muted tv-as-hint">{P.assetsHint}{stale ? <span className="tv-warn-text"> {P.thumbsStale}</span> : null}</p>
    {err ? <pre className="tv-error">{err}</pre> : null}
    {job.job && running ? <pre className="tv-log">{job.job.log.slice(-3).join('\n')}</pre> : null}

    <div className="tv-as-body">
      <div>
        <div className="tv-as-grid" role="listbox" aria-label={P.assetsTitle}>{cat?.assets.map((a) => {
          const src = thumbOf(a);
          return <button type="button" role="option" aria-selected={asset?.name === a.name} key={a.name} title={a.name}
            className={'tv-as-tile' + (asset?.name === a.name ? ' is-active' : '')} onClick={() => {
              setSel(a.name);
              // 窄屏时详情在列表下面：滚到能看见
              requestAnimationFrame(() => { const d = document.querySelector('.tv-as-detail'); if (d && d.getBoundingClientRect().top > window.innerHeight - 80) d.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
            }}>
            <span className="tv-as-thumb">{src ? <img alt="" src={src} /> : <i>{a.label.slice(0, 1)}</i>}</span>
            <span className="tv-as-name">{a.label}</span>
          </button>;
        })}</div>
        {cat?.files.some((f) => !f.registered) ? <p className="tv-muted tv-as-foot">{P.unregistered}: {cat.files.filter((f) => !f.registered).map((f) => f.file).join(', ')}</p> : null}
      </div>
      <aside className="tv-as-detail">{asset ? <AssetDetail key={asset.name} asset={asset} thumb={thumbOf(asset)} onChanged={() => void load()} /> : <p className="tv-muted">{A.pickAsset}</p>}</aside>
    </div>
  </section>;
}

/** 选中素材的详情：基本信息、用到它的镜头、交给 AI 修改（可选自动重做旧视频）、它自己的快照 */
function AssetDetail({ asset, thumb, onChanged }: { asset: AssetItem; thumb: string | null; onChanged: () => void }) {
  const P = usePT();
  const S = P.sb; const A = P.as2;
  const [refs, setRefs] = useState<ShotRef[] | null>(null);
  const [snaps, setSnaps] = useState<AssetSnapList | null>(null);
  const [ask, setAsk] = useState('');
  const [redo, setRedoRaw] = useState(() => localStorage.getItem(REDO_KEY) === '1');
  const setRedo = (v: boolean) => { localStorage.setItem(REDO_KEY, v ? '1' : '0'); setRedoRaw(v); };
  const [prompt, setPrompt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kick, setKick] = useState(0);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const loadSnaps = useCallback(async () => { try { setSnaps(await api.assetSnaps(asset.name)); } catch (e) { setErr(errText(e)); } }, [asset.name]);
  useEffect(() => { storyboardSource.assetImpact(asset.name).then(setRefs).catch((e) => setErr(errText(e))); void loadSnaps(); }, [asset.name, loadSnaps]);
  const episodes = refs ? [...new Set(refs.map((r) => r.episode))] : [];
  const shared = snaps?.current?.shared || [];

  // 交给 AI 之前先给这个素材存一份快照（内容和最近一份相同就不重复存）
  const askAi = async () => {
    setBusy(true); setErr(''); setMsg('');
    let saved = true;
    try { await api.saveAssetSnap(asset.name, ask.trim().slice(0, 200), 'before-ai'); await loadSnaps(); }
    catch (e) { saved = false; setErr(fmt(A.snapFailed, { msg: errText(e) })); }
    setBusy(false);
    setPrompt(fmt(S.promptAsset, {
      asset: asset.name, label: asset.label, file: 'backend/video-render/scene/' + (asset.file || 'assets/'), instruction: ask.trim(), n: refs?.length || 0,
      list: refs?.length ? refs.map((r) => '- ' + r.episode + ' / ' + r.shot + '（' + r.shotTitle + '）').join('\n') : '—',
      snap: saved ? S.promptSnapSaved : S.promptSnapSave,
      after: fmt(redo ? S.promptRedoOn : S.promptRedoOff, { asset: asset.name })
    }));
  };

  return <div className="tv-as-panel">
    <div className="tv-as-hero">{thumb ? <img alt={asset.label} src={thumb} /> : <i>{asset.label.slice(0, 1)}</i>}</div>
    <h3>{asset.label} <small className="tv-muted">{asset.name} · {asset.className}</small></h3>
    <dl className="tv-as-facts">
      <dt>{P.source}</dt><dd><code>{asset.file || '—'}</code>{asset.bytes ? ' · ' + kb(asset.bytes) : ''}</dd>
      <dt>{A.usedIn}</dt><dd>{!refs ? '…' : refs.length ? episodes.map((ep) => { const rs = refs.filter((r) => r.episode === ep); return <details key={ep} className="tv-as-uses"><summary><b>{ep}</b> {fmt(A.shotsN, { n: rs.length })}</summary>{rs.map((r) => <span key={r.shot} className="tv-tag" title={r.shotTitle + ' · ' + LEVELS.map((l) => S.level[l] + ' ' + S.state[r.levels[l]]).join(' · ')}>{fmt(S.ed.shotNo, { n: r.no })}</span>)}</details>; }) : <span className="tv-muted">{S.noImpact}</span>}</dd>
    </dl>
    {shared.length ? <p className="tv-warn-text tv-as-meta">{fmt(A.sharedWarn, { list: shared.join(', ') })}</p> : null}
    {err ? <pre className="tv-error">{err}</pre> : null}

    <b className="tv-as-sub">✎ {S.assetEdit}</b>
    <textarea rows={2} placeholder={S.assetInstruction} maxLength={1000} value={ask} onChange={(e) => setAsk(e.target.value)} />
    <label className="tv-check tv-as-redo"><input type="checkbox" checked={redo} onChange={(e) => setRedo(e.target.checked)} />{A.redoLabel}</label>
    {redo ? <small className="tv-muted tv-as-meta">{A.redoHint}</small> : null}
    <div className="tv-row tv-as-actions">
      <button type="button" className="is-primary" disabled={!ask.trim() || busy} onClick={() => void askAi()}>✦ {A.askAi}</button>
    </div>
    {msg ? <p className="tv-ok">{msg}</p> : null}
    {prompt !== null ? <PromptBox key={prompt} text={prompt} onClose={() => setPrompt(null)} /> : null}
    <RedoStatus name={asset.name} kick={kick} />

    <SnapList asset={asset} list={snaps} reload={loadSnaps} setErr={setErr} setMsg={setMsg} onRestored={async () => {
      onChanged();
      if (!redo) { setMsg(A.restored); return; }
      await api.startAssetRedo(asset.name);
      setMsg(A.restoredRedo); setKick((k) => k + 1);
    }} />
  </div>;
}

/** 重做旧视频的进度和上一次的结果。AI 在右侧对话里改素材时也会触发，所以空闲时也慢慢刷新 */
function RedoStatus({ name, kick }: { name: string; kick: number }) {
  const A = usePT().as2;
  const [r, setR] = useState<AssetRedo | null>(null);
  useEffect(() => {
    let stop = false; let timer = 0;
    const tick = async () => {
      let next = 10000;
      try { const x = await api.assetRedo(name); if (stop) return; setR(x); if (x.running) next = 3000; } catch { /* 下次再试 */ }
      if (!stop) timer = window.setTimeout(tick, next);
    };
    void tick();
    return () => { stop = true; window.clearTimeout(timer); };
  }, [name, kick]);
  if (!r) return null;
  if (r.running) {
    const p = r.running.progress;
    const mine = r.running.asset.split(',').includes(name);
    return <p className="tv-as-redostate is-running">⟳ {mine ? fmt(A.redoRunning, { ep: p?.episode || '…', i: (p?.episodeIndex ?? 0) + 1, n: p?.episodes ?? '…' }) + (p?.total ? ' · ' + (p.done ?? 0) + '/' + p.total : '') : fmt(A.redoRunningOther, { asset: r.running.asset })}</p>;
  }
  const j = r.job;
  if (!j || j.state === 'cancelled') return null;
  if (j.state !== 'done') return <p className="tv-warn-text tv-as-redostate">{fmt(A.redoFailed, { msg: j.error?.message || j.state })}</p>;
  const eps: { id: string; redone?: number; same?: number; skipped?: number; composed?: boolean; error?: { message?: string } }[] = j.result?.episodes || [];
  const sum = (k: 'redone' | 'same' | 'skipped') => eps.reduce((a, e) => a + (e[k] || 0), 0);
  const composed = new Set(eps.filter((e) => e.composed).map((e) => e.id)).size;
  const bad = eps.filter((e) => e.error);
  return <p className={(bad.length ? 'tv-warn-text' : 'tv-muted') + ' tv-as-redostate'}>{fmt(A.redoDone, { when: when(j.finishedAt || j.createdAt || ''), eps: new Set(eps.map((e) => e.id)).size, redone: sum('redone'), same: sum('same') })}
    {composed ? fmt(A.redoComposed, { n: composed }) : ''}{sum('skipped') ? fmt(A.redoSkipped, { n: sum('skipped') }) : ''}
    {bad.length ? fmt(A.redoErrors, { n: new Set(bad.map((e) => e.id)).size, msg: bad[bad.length - 1].error?.message || '' }) : ''}</p>;
}

/** 这个素材自己的快照：单行列表（最多 10 份），点开一行可以恢复、看源码、删除 */
function SnapList({ asset, list, reload, setErr, setMsg, onRestored }: {
  asset: AssetItem; list: AssetSnapList | null; reload: () => Promise<void>;
  setErr: (s: string) => void; setMsg: (s: string) => void; onRestored: () => Promise<void>;
}) {
  const P = usePT(); const A = P.as2;
  const [open, setOpen] = useState<string | null>(null);
  const [src, setSrc] = useState<{ id: string; content: string } | null>(null);
  const snaps = list?.snapshots || [];
  const keep = list?.keep ?? 10;
  const act = async (fn: () => Promise<unknown>) => { setErr(''); setMsg(''); try { await fn(); } catch (e) { setErr(errText(e)); } await reload(); };
  const noteOf = (x: AssetSnap) => (x.kind === 'before-ai' || x.kind === 'manual' ? x.note : '');
  return <div className="tv-as-snapbox">
    <div className="tv-row tv-between tv-as-listhead"><b className="tv-as-sub">{A.snapsTitle}</b><small className="tv-muted">{fmt(A.snapsCount, { n: snaps.length, keep })}</small></div>
    <small className="tv-muted tv-as-meta">{fmt(A.snapsHint, { keep })}</small>
    {!list ? null : !snaps.length ? <p className="tv-muted tv-as-meta">{A.noSnaps}</p> : <ul className="tv-as-snaps">{snaps.map((x) => <li key={x.id}>
      <button type="button" className={open === x.id ? 'is-active' : ''} aria-expanded={open === x.id} title={x.id + (x.note ? ' · ' + x.note : '')}
        onClick={() => { setOpen(open === x.id ? null : x.id); setSrc(null); }}>
        {x.thumb ? <span className="tv-as-snapimg"><img alt="" src={api.libraryFile(x.thumb)} /></span> : null}
        <span className="tv-as-when">{when(x.createdAt)}</span>
        <span className={'tv-tag is-' + x.kind}>{A.kind[x.kind] || x.kind}</span>
        {x.same ? <span className="tv-tag is-current" title={A.sameAsNow}>{A.current}</span> : null}
        <span className="tv-as-note">{noteOf(x)}</span>
      </button>
      {open === x.id ? <div className="tv-as-snapmore">
        {noteOf(x) ? <p className="tv-as-meta">{noteOf(x)}</p> : null}
        <div className="tv-row">
          <button type="button" className="is-primary" disabled={x.same} title={x.same ? A.sameAsNow : ''} onClick={() => {
            if (window.confirm(fmt(A.confirmRestore, { label: asset.label, when: when(x.createdAt) }))) void act(async () => { await api.restoreAssetSnap(asset.name, x.id); await onRestored(); });
          }}>{A.restoreThis}</button>
          <button type="button" aria-pressed={src?.id === x.id} onClick={() => void act(async () => setSrc(src?.id === x.id ? null : { id: x.id, content: (await api.assetSnap(asset.name, x.id)).content }))}>{A.viewSrc}</button>
          <button type="button" className="tv-link tv-as-del" onClick={() => { if (window.confirm(P.confirmDelete)) void act(async () => { await api.deleteAssetSnap(asset.name, x.id); setOpen(null); }); }}>{A.deleteSnap}</button>
        </div>
        {src?.id === x.id ? <pre className="tv-code">{src.content}</pre> : null}
      </div> : null}
    </li>)}</ul>}
  </div>;
}
