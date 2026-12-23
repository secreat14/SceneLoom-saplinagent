// 分镜处理页左侧的镜头列表（2026-12-21）：一集就是一串镜头，不分段落。改镜头数、加镜头、删镜头、改名、上移下移。
// 每个镜头至少有一句台词，所以新镜头带一句占位旁白；删掉的镜头由后端移到回收站。
import { useEffect, useRef, useState } from 'react';
import { api, VideoApiError } from './api';
import { fmt } from './i18n';
import { NameInput } from './autosave';
import { needsRedo, openNotes } from './ShotTools';
import type { usePT } from './shared';
import { LEVELS, type Shot, type Storyboard } from './storyboard';

type SB = ReturnType<typeof usePT>['sb'];
export const SHOT_MAX = 200;

export function ShotList({ S, sb, sel, onSelect, busy, onlyRedo, onEdit }: {
  S: SB; sb: Storyboard; sel: string; onSelect: (id: string) => void;
  /** 在渲染：不能增删 */
  busy: boolean;
  onlyRedo: boolean;
  /** 会先把右侧没存的修改存掉。after：成功后拿到新分镜，用来决定选中哪个镜头；返回有没有成功 */
  onEdit: (fn: () => Promise<Storyboard>, after?: (next: Storyboard) => void) => Promise<boolean>;
}) {
  const E = S.ed;
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState('');
  const [renaming, setRenaming] = useState('');
  const [count, setCount] = useState(String(sb.shots.length));
  const menuRef = useRef<HTMLDivElement>(null);
  const off = busy || saving;
  const offTitle = busy ? E.busyFirst : undefined;

  useEffect(() => { setCount(String(sb.shots.length)); }, [sb.episode, sb.shots.length]);
  useEffect(() => { setMenu(''); setRenaming(''); }, [sb.episode]);
  // 点菜单外面或按 Esc 收起
  useEffect(() => {
    if (!menu) return;
    const down = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(''); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(''); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [menu]);

  const edit = async (fn: () => Promise<Storyboard>, after?: (next: Storyboard) => void) => {
    setMenu(''); setSaving(true);
    try { return await onEdit(fn, after); } finally { setSaving(false); }
  };
  const add = (where: { after?: string }) => {
    const had = new Set(sb.shots.map((s) => s.id));
    void edit(() => api.sbAddShots(sb.episode, where), (next) => { const n = next.shots.find((s) => !had.has(s.id)); if (n) onSelect(n.id); });
  };
  // 当前镜头被删掉时，选中原位置上的下一个镜头
  const keepSel = (next: Storyboard) => {
    if (next.shots.some((s) => s.id === sel)) return;
    const i = sb.shots.findIndex((s) => s.id === sel), left = new Set(next.shots.map((s) => s.id));
    const near = sb.shots.slice(i + 1).find((s) => left.has(s.id)) || [...sb.shots.slice(0, Math.max(i, 0))].reverse().find((s) => left.has(s.id));
    onSelect(near?.id || next.shots[0]?.id || '');
  };
  const remove = (s: Shot) => {
    setMenu('');
    // 空白镜头没有内容，直接删；其他先问
    if (!s.blank && !window.confirm(fmt(E.confirmDelShot, { no: sb.shots.indexOf(s) + 1, title: s.title, n: s.lines.length }))) return;
    void edit(() => api.sbDeleteShots(sb.episode, [s.id]), keepSel);
  };
  const n = Number(count);
  const countOk = Number.isInteger(n) && n >= 1 && n <= SHOT_MAX;
  const applyCount = () => {
    if (!countOk || n === sb.shots.length || off) return;
    void edit(async () => {
      try { return await api.sbShotCount(sb.episode, n); }
      catch (e) {
        // 要删掉有内容的镜头：列出来让用户确认，确认的就是这几个
        if (!(e instanceof VideoApiError) || e.code !== 'SHOTS_HAVE_CONTENT') throw e;
        const hit = (e.detail?.shots || []) as { id: string; no: number; title: string; blank: boolean }[];
        const list = hit.map((s) => s.no + '. ' + s.title + (s.blank ? ' — ' + E.blank : '')).join('\n');
        if (!window.confirm(fmt(E.confirmCount, { n, k: hit.length, list }))) { setCount(String(sb.shots.length)); return api.storyboard(sb.episode); }
        return api.sbShotCount(sb.episode, n, hit.map((s) => s.id));
      }
    }, keepSel);
  };
  const row = (s: Shot, i: number) => {
    const stale = LEVELS.some((l) => s.levels[l].state === 'stale');
    if (renaming === s.id) return <div key={s.id} className="tv-sb-rename">
      <NameInput value={s.title} max={60} label={E.rename + ' · ' + fmt(E.shotNo, { n: i + 1 })} onCancel={() => setRenaming('')}
        onSave={(title) => edit(() => api.storyboardShot(sb.episode, s.id, { title }), () => setRenaming(''))} />
    </div>;
    const last = sb.shots.length < 2;
    return <div key={s.id} className="tv-sb-shotrow" ref={menu === s.id ? menuRef : undefined}>
      <div className="tv-sb-shotline">
        <button type="button" className={'tv-sb-shot' + (s.id === sel ? ' is-active' : '') + (stale ? ' is-stale' : '')} onClick={() => onSelect(s.id)}>
          <b className="tv-sb-no">{i + 1}</b>
          <span className="tv-sb-shot-title">{s.title}<small>{s.end > s.start ? fmt(S.time, { a: s.start.toFixed(1), b: s.end.toFixed(1) }) : E.noTime}{openNotes(s) ? ' · ' + fmt(E.notesOpen, { n: openNotes(s) }) : ''}</small></span>
          {s.blank ? <small className="tv-sb-blank" title={E.blankHint}>{E.blank}</small>
            : <span className="tv-dots">{LEVELS.map((l) => { const label = S.level[l] + '：' + S.state[s.levels[l].state]; return <span key={l} className={'tv-dot is-' + s.levels[l].state} title={label}>{label.slice(0, 1)}</span>; })}</span>}
        </button>
        <button type="button" className="tv-eb-more" aria-haspopup="menu" aria-expanded={menu === s.id} title={fmt(E.more, { title: s.title })} aria-label={fmt(E.more, { title: s.title })}
          onClick={() => setMenu(menu === s.id ? '' : s.id)}>⋯</button>
      </div>
      {menu === s.id ? <div className="tv-eb-menu" role="menu">
        {offTitle ? <small className="tv-muted">{offTitle}</small> : null}
        <button type="button" role="menuitem" className="is-new" disabled={off || sb.shots.length >= SHOT_MAX} onClick={() => add({ after: s.id })}>＋ {E.addAfter}</button>
        {i > 0 ? <button type="button" role="menuitem" disabled={off} onClick={() => { void edit(() => api.sbMove(sb.episode, s.id, -1)); }}>↑ {E.up}</button> : null}
        {i < sb.shots.length - 1 ? <button type="button" role="menuitem" disabled={off} onClick={() => { void edit(() => api.sbMove(sb.episode, s.id, 1)); }}>↓ {E.down}</button> : null}
        <button type="button" role="menuitem" disabled={off} onClick={() => { setMenu(''); setRenaming(s.id); }}>✎ {E.rename}</button>
        <hr />
        <button type="button" role="menuitem" className="is-danger" disabled={off || last} title={last ? E.lastShot : undefined} onClick={() => remove(s)}>🗑 {E.delShot}</button>
      </div> : null}
    </div>;
  };

  return <>
    <form className="tv-sb-count" onSubmit={(e) => { e.preventDefault(); applyCount(); }}>
      <label title={E.countHint}>{E.count}<input type="number" min={1} max={SHOT_MAX} required value={count} disabled={off} onChange={(e) => setCount(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') setCount(String(sb.shots.length)); }} /></label>
      {countOk && n !== sb.shots.length ? <button type="submit" className="is-primary" disabled={off}>{fmt(E.countApply, { n })}</button>
        : <button type="button" disabled={off || sb.shots.length >= SHOT_MAX} title={offTitle || E.addShotHint} onClick={() => add(sel ? { after: sel } : {})}>＋ {E.addShot}</button>}
    </form>
    {onlyRedo && !sb.shots.some(needsRedo) ? <p className="tv-muted">{E.noneRedo}</p> : null}
    <div className="tv-sb-shots">{sb.shots.map((s, i) => onlyRedo && !needsRedo(s) ? null : row(s, i))}</div>
  </>;
}
